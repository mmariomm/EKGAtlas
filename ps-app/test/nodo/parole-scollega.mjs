#!/usr/bin/env node
/* «Scollega» vuol dire una cosa sola: sul PC chiudere la sessione si dice «Chiudi la sessione», e «Scollega l'iPhone» è l'opposto del «Scollega» del telefono. Senza browser. (npm run test:nodo) */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const ps = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const L = (f) => readFileSync(join(ps, f), "utf8");
const P75 = L("src/core/75-ponte.js"), P45 = L("src/core/45-panel-viste.js"), PJ = L("extension/ponte.js"), PH = L("extension/ponte.html"), SW = L("extension/ponte-sw.js");
check(/id="ponteoff"[^>]*>Chiudi la sessione</.test(P75) && /id="solaoff"[^>]*>Chiudi la sessione</.test(P45), "la pillola sul PC: «Chiudi la sessione»");
check(/id="ponteoff"[^>]*l'iPhone resta associato/.test(P75) && /id="solaoff"[^>]*l'iPhone resta associato/.test(P45), "il suggerimento: l'iPhone resta associato");
check(!/>Scollega</.test(P75) && !/>Scollega</.test(P45), "sul PC, la pillola non dice più «Scollega»");
check(/id="scollega"[^>]*>Chiudi la sessione</.test(PH) && /id="revoca"[^>]*>Scollega l'iPhone</.test(PH), "ponte.html: i due bottoni");
check(PJ.includes('"Scollego l\'iPhone da questo PC? Servirà un nuovo QR."') && PJ.includes(': "Scollega l\'iPhone"') && !PJ.includes("Revoca l'iPhone") && !PJ.includes("Revoco?"), "ponte.js: «Scollega l'iPhone» e la sua conferma");
check(/armata !== "revoca"/.test(PJ) && /armata = "revoca"/.test(PJ), "ponte.js: i due tocchi restano");
check(SW.includes("Chiusa dal PC con «Chiudi la sessione»"), "ponte-sw.js: la frase che arriva al telefono");
console.log(`\nparole-scollega: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
