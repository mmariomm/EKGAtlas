#!/usr/bin/env node
/*
 * Le chip Allergie/Attenzione (src/core/49-panel-dafare.js): come si divide il testo del gestionale —
 * la prima voce (mai vuota), il resto COM'È SCRITTO, quante voci (il «(n)» di una chip tagliata).
 * Il metodo VERO, preso dal frammento. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "core", "49-panel-dafare.js"), "utf8");
const da = src.indexOf("    pezziAvviso(testo) {");
const a = src.indexOf("\n    }\n", da) + 6;
if (da < 0 || a < da) throw new Error("pezziAvviso non trovata in src/core/49-panel-dafare.js");
const P = new Function(`return class {\n${src.slice(da, a)}\n};`)();
const p = new P();

console.log("\nchip delle allergie: prima voce, resto, quante");
const casi = [
  ["amoxicillina (orticaria)", "amoxicillina (orticaria)", "", 1],
  ["penicillina, FANS; lattice", "penicillina", ", FANS; lattice", 3],
  ["penicillina · FANS", "penicillina", " · FANS", 2],
  ["amoxicillina/acido clavulanico, mezzo di contrasto", "amoxicillina/acido clavulanico", ", mezzo di contrasto", 2],
  [" , ; penicillina,, FANS,", "penicillina", ",, FANS,", 2],
  ["penicillina, FANS, mezzo di contrasto iodato; lattice, frutta a guscio, amoxicillina/acido clavulanico", "penicillina",
    ", FANS, mezzo di contrasto iodato; lattice, frutta a guscio, amoxicillina/acido clavulanico", 6],
];
for (const [t, primo, resto, n] of casi) {
  const r = p.pezziAvviso(t);
  check(r.primo === primo && r.resto === resto && r.n === n, `«${t}» → «${r.primo}» + «${r.resto}» · ${r.n} (atteso «${primo}» + «${resto}» · ${n})`);
}
// la prima voce non è mai vuota, e prima voce + resto è il testo com'è scritto (senza i separatori in testa)
const strani = ["", ",", "  ;  ", "x", "a,b", "lattice;", "·", "FANS , ,"];
check(strani.every((t) => { const r = p.pezziAvviso(t); const pulito = t.replace(/^[\s,;·]+/, "").trim(); return (r.primo === "") === (pulito === "") && r.primo + r.resto === pulito; }),
  "mai una prima voce vuota se c'è testo; prima voce + resto = il testo com'è scritto");

console.log(`\navvisi-chip: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
