#!/usr/bin/env node
/*
 * Refresh dist/ps-assist-latest.zip (the fixed public download) + VERSION.txt
 * from the current build, ps-assist-lettura.zip (Stampa Infermeria) and, from 3.97.0,
 * ps-assist.zip (both builds, three numbered launchers on top). Run via `npm run dist` (which builds first).
 * The stable link served once the repo is public:
 *   https://github.com/mmariomm/EKGAtlas/raw/main/ps-app/dist/ps-assist-latest.zip
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, rmSync, mkdirSync, cpSync } from "node:fs";
import * as fs from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { preparaLettura } from "./lettura.mjs";
import { UNICO_ZIP, UNICO_CIMA, UNICO_DENTRO, stampaNelloZip } from "./unico.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const version = /"version":\s*"([^"]+)"/.exec(readFileSync(join(root, "extension/manifest.json"), "utf8"))?.[1] ?? "0.0.0";

mkdirSync(join(root, "dist"), { recursive: true });
const zip = join(root, "dist/ps-assist-latest.zip");
rmSync(zip, { force: true });
// stampa/ è l'aiutante della stampa automatica, così com'è, con SumatraPDF.exe
// (ufficiale 3.6.1, GPLv3: col suo LEGGIMI e la licenza; installa.ps1 ne
// controlla l'impronta). Le impostazioni di SumatraPDF e il manifest li crea installa.cmd sul PC.
// (E installata.json, nella copia dell'estensione: mai nello zip.)
execFileSync("zip", ["-q", "-r", "dist/ps-assist-latest.zip",
  "extension", "bookmarklet", "stampa", "README.md", "dist/dimissioni.html",
  "-x", "stampa/.*", "stampa/SumatraPDF-settings.txt", "stampa/it.psassist.stampa.json", "extension/installata.json"], { cwd: root });
writeFileSync(join(root, "dist/VERSION.txt"), version + "\n");

// --- la build «PS Assist · Stampa Infermeria» (fino alla 3.87 la mini «Lettura e stampa») ---
// Stesse sorgenti, un manifest e una bandiera a parte (tools/lettura.mjs). Lo zip ha lo
// stesso nome di prima (le mini installate scaricano quello). In cima, per chi lo apre:
// «Installa Stampa Infermeria.cmd», «Disinstalla Stampa Infermeria.cmd» e LEGGIMI.txt
// (infermeria/); poi l'estensione preparata, e l'aiutante di stampa dalla radice.
const stage = join(root, "dist/.lettura");
rmSync(stage, { recursive: true, force: true });
cpSync(join(root, "extension"), join(stage, "extension"), { recursive: true });
preparaLettura(join(stage, "extension"), fs, join);
for (const f of ["Installa Stampa Infermeria.cmd", "Disinstalla Stampa Infermeria.cmd", "LEGGIMI.txt"]) cpSync(join(root, "infermeria", f), join(stage, f));
const zipL = join(root, "dist/ps-assist-lettura.zip");
rmSync(zipL, { force: true });
execFileSync("zip", ["-q", "-r", zipL, "LEGGIMI.txt", "Installa Stampa Infermeria.cmd", "Disinstalla Stampa Infermeria.cmd", "extension"], { cwd: stage });
// (niente bookmarklet né dimissioni.html: sono per gli ordini)
execFileSync("zip", ["-q", "-r", zipL, "stampa", "README.md",
  "-x", "stampa/.*", "stampa/SumatraPDF-settings.txt", "stampa/it.psassist.stampa.json"], { cwd: root });
rmSync(stage, { recursive: true, force: true });

// --- (3.97.0) ps-assist.zip: tutt'e due le build in uno zip, si sceglie da cosa si apre ---
// Un'aggiunta: gli zip di sopra restano quelli (i PC installati si aggiornano da lì). In cima solo i tre .cmd numerati e
// LEGGIMI.txt (unico/); tutto il resto in pacchetto/: completo/ (extension + stampa, come ps-assist-latest.zip) e
// infermeria/ (come ps-assist-lettura.zip: l'estensione preparata, stampa, e i suoi due .cmd col LEGGIMI). Ognuno dei
// due ha la sua copia di stampa/ (installa.ps1 prende l'estensione accanto a sé: Split-Path $QUI). Nessun file nuovo
// che giri da solo: i .cmd chiamano gli installatori di sempre. tools/verifica-build.mjs lo guarda; test/nodo/zip-unico.mjs anche.
const stageU = join(root, "dist/.unico");
rmSync(stageU, { recursive: true, force: true });
const pac = join(stageU, UNICO_DENTRO);
const copiaStampa = (dove) => cpSync(join(root, "stampa"), dove, { recursive: true, filter: (src) => src === join(root, "stampa") || stampaNelloZip(src.slice(join(root, "stampa").length + 1).split(/[\\/]/)[0]) });
cpSync(join(root, "extension"), join(pac, "completo/extension"), { recursive: true, filter: (src) => !src.endsWith("/installata.json") });
copiaStampa(join(pac, "completo/stampa"));
cpSync(join(root, "extension"), join(pac, "infermeria/extension"), { recursive: true });
preparaLettura(join(pac, "infermeria/extension"), fs, join);
copiaStampa(join(pac, "infermeria/stampa"));
for (const f of ["Installa Stampa Infermeria.cmd", "Disinstalla Stampa Infermeria.cmd", "LEGGIMI.txt"]) cpSync(join(root, "infermeria", f), join(pac, "infermeria", f));
for (const f of UNICO_CIMA) cpSync(join(root, "unico", f), join(stageU, f));
const zipU = join(root, "dist", UNICO_ZIP);
rmSync(zipU, { force: true });
execFileSync("zip", ["-q", "-r", "-X", zipU, ...UNICO_CIMA, UNICO_DENTRO], { cwd: stageU });
rmSync(stageU, { recursive: true, force: true });
console.log(`dist refreshed: ps-assist-latest.zip + ps-assist-lettura.zip + ps-assist.zip @ v${version} — dopo il commit: npm run verifica-build`);
