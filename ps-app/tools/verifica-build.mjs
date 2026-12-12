#!/usr/bin/env node
/*
 * Al rilascio: la build committata è quella di adesso? Rifà la build (al suo
 * posto: extension/content.js, extension/ponte-cripto.js, il bookmarklet) e la
 * confronta con l'ultimo commit; poi guarda dentro dist/ps-assist-latest.zip:
 * ogni file dell'estensione e della cartella stampa/ dev'essere quello di
 * adesso (SumatraPDF.exe compreso, e deve essere l'ufficiale 3.6.1), le impostazioni
 * di SumatraPDF e il manifest dell'aiutante no, e le versioni devono
 * tornare. Non sta in `npm test`: fra un rilascio e l'altro la build
 * committata è vecchia per scelta (si rifà solo al rilascio).
 *   npm run verifica-build     (dopo `npm run dist` e il commit)
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, mkdtempSync, cpSync, rmSync } from "node:fs";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { leggiCore } from "./frammenti.mjs";
import { preparaLettura } from "./lettura.mjs";
import { UNICO_ZIP, UNICO_CIMA, UNICO_DENTRO, stampaNelloZip } from "./unico.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const guai = [];
execFileSync("node", ["tools/build.mjs"], { cwd: root, stdio: "ignore" });
const BUILD = ["extension/content.js", "extension/ponte-cripto.js", "extension/etichetta.js", "bookmarklet"];
try { execFileSync("git", ["diff", "--quiet", "HEAD", "--", ...BUILD], { cwd: root }); }
catch { guai.push(`la build committata è vecchia (${BUILD.join(", ")}): npm run dist, e committa anche quelli`); }

const zip = join(root, "dist/ps-assist-latest.zip");
let elenco = [];
try { elenco = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n").filter(Boolean); }
catch { guai.push("dist/ps-assist-latest.zip non si legge (manca? npm run dist)"); }
if (elenco.length) {
  const tutti = (dir) => readdirSync(join(root, dir)).flatMap((n) => {
    const p = join(dir, n);
    return statSync(join(root, p)).isDirectory() ? tutti(p) : [p];
  });
  const devono = [...tutti("extension"), ...tutti("stampa").filter((f) => !/\/(\.|SumatraPDF-settings|it\.psassist\.stampa\.json)/.test(f))];
  for (const f of devono) {
    if (!elenco.includes(f)) { guai.push(`nello zip manca ${f}`); continue; }
    const dentro = execFileSync("unzip", ["-p", zip, f], { maxBuffer: 64 << 20 });
    if (Buffer.compare(dentro, readFileSync(join(root, f))) !== 0) guai.push(`nello zip ${f} non è quello di adesso`);
  }
  for (const f of elenco.filter((x) => /^stampa\/(SumatraPDF-settings|it\.psassist\.stampa\.json)/.test(x))) guai.push(`nello zip non deve esserci ${f}`);
  // SumatraPDF.exe: quello ufficiale, lo stesso che installa.ps1 accetta
  const sha = createHash("sha256").update(readFileSync(join(root, "stampa/SumatraPDF.exe"))).digest("hex").toUpperCase();
  if (sha !== /\$EXE_SHA256 = '([0-9A-F]{64})'/.exec(readFileSync(join(root, "stampa/installa.ps1"), "utf8"))?.[1]) guai.push(`stampa/SumatraPDF.exe non è l'ufficiale 3.6.1 (${sha.slice(0, 12)}…)`);
}
// (3.97.0) dist/ps-assist.zip, il pacchetto unico: in cima solo i quattro file di unico/; in pacchetto/completo la build
// intera (extension, stampa), in pacchetto/infermeria la Stampa Infermeria (l'estensione preparata di nuovo qui, per il
// confronto), stampa, e i suoi due .cmd col LEGGIMI. Ogni file quello di adesso, e nient'altro.
{
  const zipU = join(root, "dist", UNICO_ZIP);
  let dentro = [];
  try { dentro = execFileSync("unzip", ["-Z1", zipU], { encoding: "utf8" }).split("\n").filter((x) => x && !x.endsWith("/")); }
  catch { guai.push(`dist/${UNICO_ZIP} non si legge (manca? npm run dist)`); }
  if (dentro.length) {
    const tutti = (base, dir = "") => readdirSync(join(base, dir)).flatMap((n) => {
      const p = dir ? `${dir}/${n}` : n;
      return statSync(join(base, p)).isDirectory() ? tutti(base, p) : [p];
    });
    const atteso = new Map();   // percorso nello zip → file da confrontare
    for (const f of UNICO_CIMA) atteso.set(f, join(root, "unico", f));
    for (const f of tutti(join(root, "extension")).filter((x) => x !== "installata.json")) atteso.set(`${UNICO_DENTRO}/completo/extension/${f}`, join(root, "extension", f));
    for (const b of ["completo", "infermeria"]) for (const f of tutti(join(root, "stampa")).filter((x) => stampaNelloZip(x))) atteso.set(`${UNICO_DENTRO}/${b}/stampa/${f}`, join(root, "stampa", f));
    for (const f of ["Installa Stampa Infermeria.cmd", "Disinstalla Stampa Infermeria.cmd", "LEGGIMI.txt"]) atteso.set(`${UNICO_DENTRO}/infermeria/${f}`, join(root, "infermeria", f));
    const tmp = mkdtempSync(join(tmpdir(), "psa-verifica-"));
    try {
      cpSync(join(root, "extension"), join(tmp, "extension"), { recursive: true });
      preparaLettura(join(tmp, "extension"), fs, join);
      for (const f of tutti(join(tmp, "extension"))) atteso.set(`${UNICO_DENTRO}/infermeria/extension/${f}`, join(tmp, "extension", f));
      for (const [f, src] of atteso) {
        if (!dentro.includes(f)) { guai.push(`in ${UNICO_ZIP} manca ${f}`); continue; }
        if (Buffer.compare(execFileSync("unzip", ["-p", zipU, f], { maxBuffer: 64 << 20 }), readFileSync(src)) !== 0) guai.push(`in ${UNICO_ZIP} ${f} non è quello di adesso`);
      }
    } finally { rmSync(tmp, { recursive: true, force: true }); }
    for (const f of dentro.filter((x) => !atteso.has(x))) guai.push(`in ${UNICO_ZIP} c'è ${f}, che non deve esserci`);
    const cima = [...new Set(dentro.map((x) => x.split("/")[0]))].sort();
    if (cima.join("|") !== [...UNICO_CIMA, UNICO_DENTRO].sort().join("|")) guai.push(`in cima a ${UNICO_ZIP} deve esserci solo ${UNICO_CIMA.join(", ")} e ${UNICO_DENTRO}/ (c'è ${cima.join(", ")})`);
  }
}
const manifest = JSON.parse(readFileSync(join(root, "extension/manifest.json"), "utf8"));
const core = /const VERSION = "([^"]+)"/.exec(leggiCore(root))?.[1];
const dist = readFileSync(join(root, "dist/VERSION.txt"), "utf8").trim();
if (core !== manifest.version || dist !== manifest.version) guai.push(`versioni diverse: core.js ${core}, manifest ${manifest.version}, dist/VERSION.txt ${dist}`);
if (!manifest.key) guai.push("il manifest non ha la «key»: l'ID dell'estensione cambierebbe con la cartella");

if (guai.length) {
  console.error(`VERIFICA-BUILD: ${guai.length} da sistemare\n${guai.map((g) => "  ✗ " + g).join("\n")}`);
  process.exit(1);
}
console.log(`VERIFICA-BUILD: OK — la build, gli zip e la versione ${manifest.version} sono quelli di adesso (${relative(root, zip)}, dist/${UNICO_ZIP})`);
