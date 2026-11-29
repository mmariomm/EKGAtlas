#!/usr/bin/env node
/* Il telefono: niente testo sotto i 13px in app.css (salvo il clamp() della mappa letti), il pallino con la sua ragione anche in aria-label,
   il triage anche con una lettera (R, A, Z, V, B) e la parola intera. Senza browser. (npm run test:nodo) */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "public", "ponte");
const CSS = readFileSync(join(dir, "app.css"), "utf8"), APP = readFileSync(join(dir, "app.js"), "utf8");
const piccoli = [...CSS.matchAll(/font-size:\s*([\d.]+)px/g)].filter((m) => parseFloat(m[1]) < 13).map((m) => m[0]);
check(piccoli.length === 0, `nessun font-size in px sotto 13px (${piccoli.join(", ") || "ok"})`);
check(/\.paz \.tl \{[^}]*font-size: 13px/.test(CSS), "la lettera del triage: 13px");
const i = APP.indexOf("  const TRIAGE = {"), j = APP.indexOf("  const triLettera"), k = APP.indexOf("\n", j);
const { triLettera } = new Function(APP.slice(i, k) + "\nreturn { triLettera };")();
const att = { ROSSO: "R:rosso", ARANCIONE: "A:arancione", AZZURRO: "Z:azzurro", VERDE: "V:verde", BIANCO: "B:bianco" };
for (const [t, v] of Object.entries(att)) { const [l, p] = v.split(":"); check(triLettera(t) === `<span class="tl" role="img" aria-label="Triage ${p}">${l}</span>`, `${t}: ${l}, «Triage ${p}»`); }
check(triLettera("") === "" && triLettera(undefined) === "", "senza triage: niente lettera");
check((APP.match(/\$\{triLettera\(/g) || []).length === 2, "la lettera sta sulla riga del paziente e su quella della lista triage");
check(/class="st\$\{x\.vecchio[^`]*title="\$\{esc\(x\.titolo \|\| ""\)\}"\$\{x\.titolo \? ` role="group" aria-label="\$\{esc\(x\.titolo\)\}"` : ""\}>/.test(APP), "il pallino: aria-label con le stesse parole del title");
console.log(`\ntelefono-piccolo: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
