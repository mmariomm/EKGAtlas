#!/usr/bin/env node
/* La mappa fuori da Modifica: si vede solo il pezzo disegnato (pezzoPianta, src/core/32-pianta.js), senza celle
   di margine; le celle vuote FRA gli oggetti restano. Senza browser. (npm run test:nodo) */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "core", "32-pianta.js"), "utf8");
const fine = SRC.indexOf("\n", SRC.indexOf("  const pezzoPianta"));
const { PIANTA, misuraLetto, pezzoPianta, STANZA_ALTA, STANZA_PS } = new Function(SRC.slice(SRC.indexOf("  const PIANTA"), SRC.indexOf("  const MAPPE"))
  + "\nreturn { PIANTA, misuraLetto, pezzoPianta, STANZA_ALTA, STANZA_PS };")();
check(fine > 0, "pezzoPianta c'è");
const rett = (s) => [...s.letti.map((l) => ({ c: l.c, r: l.r, ...misuraLetto(l) })), ...s.aree.map((a) => ({ c: a.c, r: a.r, w: a.w, h: a.h }))];
const pz = (s) => JSON.stringify(pezzoPianta(rett(s)));
check(pz(STANZA_ALTA) === JSON.stringify({ c0: 0, r0: 0, cols: 33, rows: 17 }), `l'Alta: 33 × 17 celle, nessun margine (got: ${pz(STANZA_ALTA)})`);
check(pz(STANZA_PS) === JSON.stringify({ c0: 0, r0: 0, cols: 40, rows: 11 }), `il PS: 40 × 11 celle (got: ${pz(STANZA_PS)})`);
const spostata = { letti: [{ c: 6, r: 3 }, { c: 20, r: 9, forma: "sedia" }], aree: [] };
check(pz(spostata) === JSON.stringify({ c0: 6, r0: 3, cols: 18, rows: 9 }), `spostata in mezzo: dal primo all'ultimo oggetto, il vuoto fra i due resta (got: ${pz(spostata)})`);
check(JSON.stringify(pezzoPianta([])) === JSON.stringify({ c0: 0, r0: 0, cols: PIANTA.cols, rows: PIANTA.rows }), "niente disegnato: la pianta intera");
console.log(`\npianta-pezzo: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
