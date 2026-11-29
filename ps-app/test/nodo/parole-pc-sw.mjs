#!/usr/bin/env node
/* Le frasi che il service worker del PC manda al telefono: parole, mai «Incerto: controlla sul PC» né «Errore sul PC: <JS>». Senza browser. (npm run test:nodo) */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const SW = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "extension", "ponte-sw.js"), "utf8");
const i = SW.indexOf("const ponteNonSo"), j = SW.indexOf("const PONTE_TERAPIA_GRAVE");
const { ponteNonSo, PONTE_ERRORE_SW } = new Function(SW.slice(i, j) + "\nreturn { ponteNonSo, PONTE_ERRORE_SW };")();
check(ponteNonSo("la terapia", true) === "Non so se la terapia è andata a buon fine: il PC non ha risposto. Guardala sul PC prima di rifarla.", "femminile");
check(ponteNonSo("il salvataggio della cartella") === "Non so se il salvataggio della cartella è andato a buon fine: il PC non ha risposto. Guardalo sul PC prima di rifarlo.", "maschile");
check(PONTE_ERRORE_SW === "Il PC ha avuto un errore. Guarda sul PC com'è andata prima di rifarlo; se continua, ricarica la pagina del gestionale sul PC.", "errore inatteso: senza «Niente inviato»");
const senzaCommenti = SW.replace(/^\s*\/\/.*$/gm, "");
for (const v of ["Errore sul PC: ", "Incerto: controlla", "Incerto: guarda", "Non so se è salvato"]) check(!senzaCommenti.includes(v), `ponte-sw.js: niente «${v}»`);
check(/incerto: true, errore: ponteNonSo/.test(SW), "il flag `incerto` resta dov'era");
console.log(`\nparole-pc-sw: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
