#!/usr/bin/env node
/*
 * (3.97.0) dist/ps-assist.zip, il pacchetto unico: tutt'e due le build in uno zip, e si sceglie da cosa si apre.
 *   - in cima solo quattro file, .cmd e .txt: «1 - Installa PC completo del medico.cmd», «2 - Installa Stampa
 *     Infermeria.cmd», «3 - Disinstalla.cmd», LEGGIMI.txt; tutto il resto in pacchetto/;
 *   - ogni .cmd: righe di Windows (CRLF); quelli in cima in ASCII, con nomi senza accenti né parentesi; tutti i percorsi
 *     fra virgolette, niente blocchi fra parentesi (un percorso con «)» li romperebbe);
 *   - i file che i tre .cmd usano ci sono nello zip; e se mancano (aperto da dentro lo zip) dicono «Prima estrai tutto lo
 *     zip, poi riapri questo file» e si fermano, prima di lanciare qualunque cosa;
 *   - le due build: il manifest di ognuna, con la sua chiave (l'ID) e il suo nome; la versione di adesso;
 *   - nessun eseguibile nuovo: solo SumatraPDF.exe, lo stesso di stampa/, nelle due copie di stampa/; niente all'avvio di
 *     Windows, nessun collegamento, nessun criterio.
 * Lo zip c'è dopo `npm run dist` (al rilascio); fra un rilascio e l'altro si guarda com'è fatto da tools/dist.mjs, sui
 * file del repository. Senza browser, senza rete. (npm run test:nodo)
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { UNICO_ZIP, UNICO_CIMA, UNICO_DENTRO, stampaNelloZip } from "../../tools/unico.mjs";
import { manifestLettura } from "../../tools/lettura.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ZIP = join(root, "dist", UNICO_ZIP);
const ID_INTERA = "jhhlgabilanhhnncahahclcjbefaofij", ID_INF = "afheakecoidbgjomgfnjmnkblgfhehbl";
const idDi = (chiave) => [...createHash("sha256").update(Buffer.from(chiave || "", "base64")).digest("hex").slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
const tutti = (base, dir = "") => readdirSync(join(base, dir)).flatMap((n) => {
  const p = dir ? `${dir}/${n}` : n;
  return statSync(join(base, p)).isDirectory() ? tutti(base, p) : [p];
});

// Lo zip: l'elenco e i file (dallo zip vero; se non c'è ancora, com'è fatto da tools/dist.mjs, dai file del repository)
const vero = existsSync(ZIP);
let elenco, leggi;
if (vero) {
  elenco = execFileSync("unzip", ["-Z1", ZIP], { encoding: "utf8" }).split("\n").filter((x) => x && !x.endsWith("/"));
  leggi = (f) => execFileSync("unzip", ["-p", ZIP, f], { maxBuffer: 64 << 20 });
} else {
  const m = new Map();
  for (const f of UNICO_CIMA) m.set(f, join(root, "unico", f));
  for (const f of tutti(join(root, "extension")).filter((x) => x !== "installata.json")) m.set(`${UNICO_DENTRO}/completo/extension/${f}`, join(root, "extension", f));
  for (const f of tutti(join(root, "extension")).filter((x) => x !== "installata.json")) m.set(`${UNICO_DENTRO}/infermeria/extension/${f}`, join(root, "extension", f));   // (il manifest si prepara sotto)
  for (const b of ["completo", "infermeria"]) for (const f of tutti(join(root, "stampa")).filter(stampaNelloZip)) m.set(`${UNICO_DENTRO}/${b}/stampa/${f}`, join(root, "stampa", f));
  for (const f of ["Installa Stampa Infermeria.cmd", "Disinstalla Stampa Infermeria.cmd", "LEGGIMI.txt"]) m.set(`${UNICO_DENTRO}/infermeria/${f}`, join(root, "infermeria", f));
  elenco = [...m.keys()];
  leggi = (f) => (f === `${UNICO_DENTRO}/infermeria/extension/manifest.json`
    ? Buffer.from(JSON.stringify(manifestLettura(JSON.parse(readFileSync(m.get(f), "utf8")))))
    : readFileSync(m.get(f)));
}
console.log(`\n${UNICO_ZIP} (${vero ? "lo zip in dist/" : "non c'è ancora: com'è fatto da tools/dist.mjs"})`);

console.log("\nin cima: solo i tre .cmd numerati e LEGGIMI.txt");
{
  const cima = elenco.filter((f) => !f.includes("/"));
  const cartelle = [...new Set(elenco.filter((f) => f.includes("/")).map((f) => f.split("/")[0]))];
  check(cima.length === 4 && cima.slice().sort().join("|") === UNICO_CIMA.slice().sort().join("|"), `quattro file, questi: ${cima.join(" · ")}`);
  check(cima.every((f) => /\.(cmd|txt)$/.test(f)) && UNICO_CIMA.filter((f) => f.endsWith(".cmd")).length === 3, "solo .cmd e .txt in cima (niente .exe: sui PC dell'ospedale sono bloccati)");
  check(cartelle.length === 1 && cartelle[0] === UNICO_DENTRO, `e una cartella sola, con tutto il resto: ${cartelle.join(", ")}/`);
  check(UNICO_CIMA.every((f) => /^[A-Za-z0-9 .-]+$/.test(f)) && /^1 - Installa PC completo del medico\.cmd$/.test(UNICO_CIMA[0]) && /^2 - Installa Stampa Infermeria\.cmd$/.test(UNICO_CIMA[1])
    && /^3 - Disinstalla\.cmd$/.test(UNICO_CIMA[2]) && UNICO_CIMA.slice().sort().join() === UNICO_CIMA.join(),
    "i nomi: numerati (si mettono in fila da soli), parole semplici, senza accenti né parentesi");
}

console.log("\nle righe dei .cmd e del LEGGIMI");
{
  const cmd = elenco.filter((f) => f.endsWith(".cmd"));
  const crlf = (b) => { const t = b.toString("latin1"); return t.split("\n").every((l, i, a) => l.endsWith("\r") || (i === a.length - 1 && l === "")) && t.endsWith("\r\n"); };
  const male = cmd.filter((f) => !crlf(leggi(f)));
  check(cmd.length >= 9 && !male.length, `ogni .cmd dello zip con le righe di Windows (CRLF): ${cmd.length} file${male.length ? `; no: ${male.join(", ")}` : ""}`);
  const cimaCmd = UNICO_CIMA.filter((f) => f.endsWith(".cmd"));
  check(cimaCmd.every((f) => /^[\x00-\x7F]*$/.test(leggi(f).toString("latin1")) && leggi(f)[0] !== 0xef), "i tre in cima in ASCII, senza BOM (cmd.exe li legge con la code page della console)");
  const le = leggi("LEGGIMI.txt");
  check(le[0] === 0xef && le[1] === 0xbb && le[2] === 0xbf && crlf(le) && le.toString("utf8").split("\n").length <= 40, "LEGGIMI.txt: corto, UTF-8 col BOM (il Blocco note), CRLF");
}

console.log("\nogni .cmd in cima: i file che usa ci sono; se no «Prima estrai tutto lo zip…», e si ferma");
const cimaTesto = Object.fromEntries(UNICO_CIMA.filter((f) => f.endsWith(".cmd")).map((f) => [f, leggi(f).toString("latin1")]));
for (const [f, t] of Object.entries(cimaTesto)) {
  const righe = t.split("\r\n").filter((l) => l && !/^(@echo off|rem\b)/i.test(l));
  const usa = [...t.matchAll(/"%~dp0([^"%]+)"/g)].map((m) => m[1].replace(/\\/g, "/"));
  check(usa.length >= 2 && usa.every((p) => p.startsWith(UNICO_DENTRO + "/") && elenco.includes(p)), `${f}: usa ${[...new Set(usa)].join(", ")} — ci sono tutti nello zip`);
  const lancio = righe.findIndex((l) => /^call |powershell\.exe/i.test(l));
  const controlli = righe.map((l, i) => [l, i]).filter(([l]) => /^if not exist "%~dp0[^"]+" goto estrai$/.test(l));
  check(lancio > 0 && controlli.length >= 1 && controlli.every(([, i]) => i < lancio) && controlli.some(([l]) => righe[lancio].includes(/"%~dp0([^"]+)"/.exec(l)[1]))
    && righe.slice(0, lancio).every((l) => /^(setlocal|if not exist "%~dp0[^"]+" goto estrai)$/.test(l)),
    `${f}: prima di lanciare, guarda che i suoi file ci siano (e niente altro prima)`);
  const fine = t.slice(t.indexOf("\r\n:estrai\r\n"));
  check(t.includes("\r\n:estrai\r\n") && /echo Prima estrai tutto lo zip, poi riapri questo file\./.test(fine) && /\r\npause\r\nexit \/b 1\r\n$/.test(fine) && (t.match(/:estrai/g) || []).length === 1,
    `${f}: senza i file (aperto da dentro lo zip): «Prima estrai tutto lo zip, poi riapri questo file», e si ferma`);
  check(!righe.some((l) => /[()]\s*$|^\s*\(|^\)/.test(l) && !/^echo /.test(l)) && !/\bif\b[^\r\n]*\($/m.test(t) && [...t.matchAll(/%~dp0/g)].every((m) => t[m.index - 1] === '"'),
    `${f}: niente blocchi fra parentesi e ogni %~dp0 fra virgolette (un percorso con spazi o con «)» non li rompe)`);
  check(!/schtasks|reg(\.exe)? add|Startup|\.lnk|WScript|CurrentVersion\\Run|New-ItemProperty|Policies|setx|mklink/i.test(t), `${f}: niente all'avvio di Windows, nessun collegamento, nessun criterio`);
}
{
  const [uno, due, tre] = UNICO_CIMA.map((f) => cimaTesto[f] || "");
  check(/^call "%~dp0pacchetto\\completo\\stampa\\installa\.cmd"$/m.test(uno), "1: l'installatore di sempre della build intera (stampa\\installa.cmd), dalla sua cartella: l'estensione va in %LOCALAPPDATA%\\PSAssist\\estensione");
  check(/^call "%~dp0pacchetto\\infermeria\\Installa Stampa Infermeria\.cmd"$/m.test(due), "2: l'installatore di sempre della Stampa Infermeria, col pacchetto accanto (non scarica niente)");
  check(/^cd \/d "%TEMP%" & "%SystemRoot%\\System32\\WindowsPowerShell\\v1\.0\\powershell\.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0pacchetto\\completo\\stampa\\installa\.ps1" -Togli & echo\. & pause & exit \/b$/m.test(tre),
    "3: installa.ps1 -Togli di questo zip (con i suoi controlli), da %TEMP%, su una riga, come disinstalla.cmd");
  const ips = leggi(`${UNICO_DENTRO}/completo/stampa/installa.ps1`).toString("utf8");
  check(/\[switch\]\$Togli/.test(ips) && /function Collegamento/.test(ips), "…e quello è l'installa.ps1 di adesso, con -Togli e i suoi controlli");
}

console.log("\nle due build: i manifest, con le loro chiavi");
{
  const v = readFileSync(join(root, "dist/VERSION.txt"), "utf8").trim(), vm = JSON.parse(readFileSync(join(root, "extension/manifest.json"), "utf8")).version;
  const mi = JSON.parse(leggi(`${UNICO_DENTRO}/completo/extension/manifest.json`).toString("utf8"));
  const mf = JSON.parse(leggi(`${UNICO_DENTRO}/infermeria/extension/manifest.json`).toString("utf8"));
  check(idDi(mi.key) === ID_INTERA && /^PS Assist\b/.test(mi.name) && !/Stampa Infermeria|Lettura/.test(mi.name), `pacchetto/completo: «${mi.name}», ID ${idDi(mi.key)} (la build intera)`);
  check(idDi(mf.key) === ID_INF && /Stampa Infermeria/.test(mf.name), `pacchetto/infermeria: «${mf.name}», ID ${idDi(mf.key)} (la Stampa Infermeria)`);
  check(mi.version === vm && mf.version === vm && (!vero || v === vm), `la versione di adesso, tutt'e due (${mi.version}, ${mf.version}${vero ? `, VERSION.txt ${v}` : ""})`);
  // (3.99.3) la Stampa Infermeria entra nel gestionale, e solo lì: un content script, un host (com'è manifestLettura).
  // (Uno zip di prima della 3.99.3, fra un rilascio e l'altro, non ce li ha ancora: lì la prova salta.)
  const sola0 = (b) => (elenco.includes(`${UNICO_DENTRO}/${b}/extension/sola-lettura.js`) ? leggi(`${UNICO_DENTRO}/${b}/extension/sola-lettura.js`).toString("utf8") : "");
  const dopo3993 = mf.version.split(".").map(Number).reduce((a, x, i) => a || (x !== [3, 99, 3][i] ? (x > [3, 99, 3][i] ? 1 : -1) : 0), 0) >= 0;
  if (dopo3993) {
    check(JSON.stringify(mf.host_permissions) === JSON.stringify(["https://smarthealth.multimedica.it/*"]) && mf.content_scripts && mf.content_scripts.length === 1
      && JSON.stringify(mf.content_scripts[0].js) === JSON.stringify(["sola-lettura.js", "content.js"]) && !mf.optional_host_permissions && !mf.web_accessible_resources
      && elenco.includes(`${UNICO_DENTRO}/infermeria/extension/content.js`) && elenco.includes(`${UNICO_DENTRO}/infermeria/extension/stazione-mappa.js`),
      "pacchetto/infermeria: un content script (sola-lettura.js + content.js) e un host, il gestionale; content.js e la pagina della mappa nel pacchetto");
    check(/PSA_INFERMERIA = true/.test(sola0("infermeria")) || !vero, "…con la bandiera PSA_INFERMERIA");
  }
  const sola = (b) => (elenco.includes(`${UNICO_DENTRO}/${b}/extension/sola-lettura.js`) ? leggi(`${UNICO_DENTRO}/${b}/extension/sola-lettura.js`).toString("utf8") : "");
  check((!vero || /PSA_SOLA_LETTURA = true/.test(sola("infermeria"))) && !/PSA_SOLA_LETTURA = true/.test(sola("completo"))
    && !elenco.some((f) => /installata\.json$/.test(f)), "la bandiera della Stampa Infermeria solo nella sua; installata.json in nessuna (lo scrive installa.ps1)");
  for (const b of ["completo", "infermeria"]) {
    check(["installa.cmd", "installa.ps1", "host.cmd", "host.ps1", "disinstalla.cmd", "SumatraPDF.exe"].every((f) => elenco.includes(`${UNICO_DENTRO}/${b}/stampa/${f}`))
      && !elenco.some((f) => f.startsWith(`${UNICO_DENTRO}/${b}/stampa/`) && /SumatraPDF-settings|it\.psassist\.stampa\.json|\/\./.test(f)),
      `pacchetto/${b}/stampa: l'aiutante e il suo installatore, accanto all'estensione (installa.ps1 la prende da lì)`);
  }
}

console.log("\nnessun eseguibile nuovo");
{
  const esegui = elenco.filter((f) => /\.(exe|dll|msi|scr|com|bat|vbs|vbe|wsf|hta|lnk|jar|appx|msix)$/i.test(f));
  const sumatra = readFileSync(join(root, "stampa/SumatraPDF.exe"));
  check(esegui.length === 2 && esegui.every((f) => /^pacchetto\/(completo|infermeria)\/stampa\/SumatraPDF\.exe$/.test(f) && Buffer.compare(leggi(f), sumatra) === 0),
    `solo SumatraPDF.exe, lo stesso di stampa/, nelle due copie di stampa/ (${esegui.join(", ")})`);
  const ps1 = elenco.filter((f) => /\.ps1$/i.test(f)).map((f) => f.split("/").pop());
  check(ps1.every((n) => ["host.ps1", "installa.ps1"].includes(n)), "gli script PowerShell sono quelli di stampa/, e basta");
}

console.log("\nil link corto del sito, /ps: allo zip di adesso, su GitHub");
{
  const sito = join(root, "..");
  const pagina = readFileSync(join(sito, "public/ps/index.html"), "utf8");
  const url = `https://github.com/mmariomm/EKGAtlas/raw/main/ps-app/dist/${UNICO_ZIP}`;
  const indirizzi = [...pagina.matchAll(/https?:\/\/[^\s"'<>]+/g)].map((m) => m[0]);
  check(pagina.includes(`<meta http-equiv="refresh" content="0; url=${url}">`) && pagina.includes(`<a href="${url}">`) && indirizzi.length === 2 && indirizzi.every((x) => x === url),
    `public/ps/index.html: subito a ${url}, e lo stesso link da toccare; nessun altro indirizzo`);
  check(!/<script|<link|<img|<iframe|<form|style=|\son\w+=/i.test(pagina) && pagina.length < 800, "…e nient'altro: niente script, niente da fuori, niente nomi");
  const vite = readFileSync(join(sito, "vite.config.ts"), "utf8");
  check(/navigateFallbackDenylist: \[\/\^\\\/ponte\\\/\/, \/\^\\\/ps\(\\\/\|\\\?\|\$\)\/\]/.test(vite) && /globIgnores: \[[^\]]*'ps\/\*\*'/.test(vite),
    "il service worker del sito lo lascia passare (come /ponte/): un telefono che ha già EKG Atlas non riceve l'atlante al suo posto");
  const wr = readFileSync(join(sito, "wrangler.jsonc"), "utf8");
  check(/"run_worker_first": \[\s*"\/ponte\/\*",\s*"\/api\/\*"\s*\]/.test(wr), "il Worker (il ripetitore) non c'entra: /ps sono file statici");
}

console.log(`\nzip-unico: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
