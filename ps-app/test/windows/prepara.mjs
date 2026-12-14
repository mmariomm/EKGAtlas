#!/usr/bin/env node
/*
 * Per la prova su Windows (test/windows/prova.ps1, il lavoro «windows-prove» di .github/workflows/controlli.yml): dai
 * pacchetti appena fatti (npm run dist) lo zip di un aggiornamento finto, più nuovo, come quello che l'estensione scarica
 * (ps-assist-latest.zip): la versione 99.0.0, un file in più (nuovo-99.txt), un file in meno (qr.js), e host.ps1 col
 * segno «# prova-aggiornamento 99» in fondo. Fatto con `zip`, come i pacchetti veri.
 *   node test/windows/prepara.mjs <cartella di uscita>
 * Scrive <uscita>/ps-assist.zip (copiato da dist) e <uscita>/aggiornamento-99.zip.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, copyFileSync, mkdirSync, existsSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const out = resolve(process.argv[2] || join(root, "dist/windows"));
mkdirSync(out, { recursive: true });
copyFileSync(join(root, "dist/ps-assist.zip"), join(out, "ps-assist.zip"));
const stage = mkdtempSync(join(tmpdir(), "psa-agg-"));
execFileSync("unzip", ["-q", join(root, "dist/ps-assist-latest.zip"), "-d", stage]);
const man = join(stage, "extension/manifest.json");
const m = JSON.parse(readFileSync(man, "utf8"));
m.version = "99.0.0";
writeFileSync(man, JSON.stringify(m, null, 2) + "\n");
writeFileSync(join(stage, "extension/nuovo-99.txt"), "un file che c'è solo nella 99.0.0\n");
if (!existsSync(join(stage, "extension/qr.js"))) throw new Error("qr.js non c'è: scegline un altro da togliere");
rmSync(join(stage, "extension/qr.js"));
appendFileSync(join(stage, "stampa/host.ps1"), "\n# prova-aggiornamento 99\n");
const zip = join(out, "aggiornamento-99.zip");
rmSync(zip, { force: true });
execFileSync("zip", ["-q", "-r", "-X", zip, "."], { cwd: stage });
rmSync(stage, { recursive: true, force: true });
console.log(`pronti in ${out}: ps-assist.zip, aggiornamento-99.zip`);
