#!/usr/bin/env node
/*
 * Dopo «Conferma» (3.99.4): la scheda dietro cerca fra le confermate la riga nuova con la stessa descrizione, dose,
 * unità e via (ponteTerapiaQui, 76-ponte-gestionale.js). Prima le confrontava come le aveva scritte: se il gestionale
 * mostra «0,5» come «0.5», o cambia le maiuscole, una terapia salvata diventava «Incerto» — e il medico poteva
 * rimetterla. Qui la funzione VERA (stessaTerapiaConf, 85-terapia.js): uguali come le scrive la pagina (maiuscole,
 * spazi, la virgola o il punto dei decimali, µg/mcg/ug), mai più larga — lo stesso numero, la stessa unità, la stessa
 * via, la stessa descrizione. (npm run test:nodo)
 */
import { leggi } from "./chrome-finto.mjs";
import { pezzi } from "./dom-modulo.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const S85 = leggi("src/core/85-terapia.js"), S76 = leggi("src/core/76-ponte-gestionale.js");
const F = pezzi(S85, ["normTer", "confTer", "stessoNumeroTer", "stessaTerapiaConf"]);
const v = (descr, qta, um, via) => ({ descr, qta, um: um ? { v: um, t: um } : null, via: via ? { v: via, t: via } : null });
const r = (descr, qta, um, via) => ({ descr, qta, um, via });

console.log("la riga confermata è quella mandata?");
const SI = [
  [r("FUROSEMIDE 0.5MG", "0.5", "mg", "ev"), v("FUROSEMIDE 0,5MG", "0,5", "mg", "ev"), "«0,5» mandato, «0.5» nella pagina (anche nella descrizione)"],
  [r("furosemide 20mg", "20", "MG", "EV"), v("FUROSEMIDE 20MG", "20", "mg", "ev"), "le maiuscole"],
  [r("FUROSEMIDE  20MG ", " 20", "mg", "ev "), v("FUROSEMIDE 20MG", "20", "mg", "ev"), "gli spazi"],
  [r("CIANOCOBALAMINA 500 MCG", "500", "mcg", "im"), v("CIANOCOBALAMINA 500 µG", "500", "µg", "im"), "µg e mcg (e la µ che il maiuscolo fa Μ)"],
  [r("CIANOCOBALAMINA 500 UG", "500", "ug", "im"), v("CIANOCOBALAMINA 500 MCG", "500", "mcg", "im"), "ug e mcg"],
  [r("KETOPROFENE 2.50 MG", "2.50", "mg", "im"), v("KETOPROFENE 2,50 MG", "2,5", "mg", "im"), "2,5 e 2.50: lo stesso numero"],
  [r("SF 500CC", "", "", "ev"), v("SF 500CC", "", null, "ev"), "senza dose né unità, da tutt'e due le parti"],
];
const NO = [
  [r("EPARINA 25.000 UI", "25.000", "UI", "sc"), v("EPARINA 25000 UI", "25000", "UI", "sc"), "25.000 e 25000: non è lo stesso numero (25 o 25000?)"],
  [r("FUROSEMIDE 20MG", "2", "mg", "ev"), v("FUROSEMIDE 20MG", "20", "mg", "ev"), "un'altra dose"],
  [r("FUROSEMIDE 20MG", "20", "g", "ev"), v("FUROSEMIDE 20MG", "20", "mg", "ev"), "un'altra unità"],
  [r("FUROSEMIDE 20MG", "20", "mg", "ev lenta"), v("FUROSEMIDE 20MG", "20", "mg", "ev"), "un'altra via"],
  [r("FUROSEMIDE 40MG", "20", "mg", "ev"), v("FUROSEMIDE 20MG", "20", "mg", "ev"), "un'altra descrizione"],
  [r("FUROSEMIDE 20MG", "1/2", "mg", "ev"), v("FUROSEMIDE 20MG", "0.5", "mg", "ev"), "1/2 e 0.5: scritti diversi, non si fa il conto"],
  [r("BISOPROLOLO 1,25 MG", "1,25", "mg", "os"), v("BISOPROLOLO 1,25 MG", "125", "mg", "os"), "1,25 e 125"],
  [r("FUROSEMIDE 20MG", "20", "", "ev"), v("FUROSEMIDE 20MG", "20", "mg", "ev"), "l'unità sparita"],
];
for (const [a, b, m] of SI) check(F.stessaTerapiaConf(a, b), `uguali: ${m}`);
for (const [a, b, m] of NO) check(!F.stessaTerapiaConf(a, b), `diverse: ${m} — «Incerto», mai una seconda`);
const S = S76.slice(S76.indexOf("  async function ponteTerapiaQui() {"));
check(/lettura\.righe\.find\(\(r\) => r\.prog && !prima\.has\(r\.prog\) && stessaTerapiaConf\(r, v\)\)/.test(S), "ponteTerapiaQui, dopo «Conferma»: la riga nuova (un TERAPIA_PROG che prima non c'era) e stessaTerapiaConf");

console.log(`\nterapia-conferma: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
