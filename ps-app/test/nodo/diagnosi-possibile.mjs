#!/usr/bin/env node
/*
 * «(+ possibile)» non si vede più (3.98, decisione del medico). Nell'Elenco sistematico ICD-10-IM è il segno
 * della croce (†, scritta «+») del sistema croce/asterisco, in coda a 3825 titoli. Le funzioni pure VERE di
 * 78-diagnosi.js, sul catalogo VERO del pacchetto (extension/icd10/icd10-im.json, letto e basta: resta alla
 * lettera): nessun titolo mostrato, cercato, copiato o annotato lo porta; i codici sono gli stessi, nello
 * stesso ordine; nessun titolo diventa uguale a un altro; «(+)» da solo resta. E le «Le tue» annotate prima
 * (col segno dentro) si mostrano e si copiano senza.
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SRC = readFileSync(join(radice, "ps-app/src/core/78-diagnosi.js"), "utf8");
const i = SRC.indexOf("// ---------------------------------------------------- le funzioni pure");
const j = SRC.indexOf("// ------------------------------------------- fine delle funzioni pure");
if (i < 0 || j < 0) throw new Error("78-diagnosi.js: i segni delle funzioni pure non ci sono");
const F = new Function(`${SRC.slice(i, j)}\nreturn { icdTitolo, icdPrepara, icdCerca, icdEvidenzia, diagAnnota, diagChip, diagConta, diagTestoCopia, diagGiorno };`)();
const testo = readFileSync(join(radice, "ps-app/extension/icd10/icd10-im.json"), "utf8");
const CAT = JSON.parse(testo);
const SEGNO = /possibile\s*\)/i;

console.log("\ndiagnosi-possibile · «(+ possibile)» fuori da quello che il medico vede");
const crudi = CAT.voci.filter((v) => /\(\+ possibile\)/.test(v[1]));
check(crudi.length > 3000, `il catalogo del pacchetto è ancora alla lettera: ${crudi.length} titoli col segno (non lo si tocca)`);
const P = F.icdPrepara(CAT);
check(P && P.voci.length === CAT.voci.length, "il catalogo si prepara, voce per voce");
check(P.voci.every((x) => !SEGNO.test(x.t)), "nessun titolo preparato porta «(+ possibile)»");
check(P.txt.every((t) => !/POSSIBILE\s*\)/.test(t)), "…nemmeno il testo su cui si cerca");
check(P.voci.map((x) => x.c).join() === CAT.voci.map((v) => v[0]).join(), "i codici sono gli stessi, nello stesso ordine");
check(P.voci.every((x, k) => x.i9 === CAT.voci[k][2] && x.segno === (CAT.voci[k][5] || 0)), "…e così l'ICD-9 e il segno del passaggio");
// nessun titolo diventa uguale a un altro (che prima si distingueva solo per il segno)
const per = new Map();
for (const x of P.voci) per.set(x.t, (per.get(x.t) || 0) + 1);
const primaPer = new Map();
for (const v of CAT.voci) { const t = String(v[1]).replace(/[\s ]+/g, " ").trim(); primaPer.set(t, (primaPer.get(t) || 0) + 1); }
const doppiPrima = [...primaPer.values()].filter((n) => n > 1).length, doppiDopo = [...per.values()].filter((n) => n > 1).length;
check(doppiDopo === doppiPrima, `nessun titolo nuovo uguale a un altro (doppi prima ${doppiPrima}, dopo ${doppiDopo}): il codice resta comunque in testa alla riga`);
const k00 = P.voci.findIndex((x) => x.c === "A00.0");
check(k00 >= 0 && P.voci[k00].t === "Colera da Vibrio cholerae 01, biotipo del colera", "A00.0: «Colera da Vibrio cholerae 01, biotipo del colera», senza coda");
const croce = CAT.voci.filter((v) => /\(\+\)/.test(v[1]));
check(croce.length > 0 && croce.every((v) => /\(\+\)/.test(P.voci.find((x) => x.c === v[0]).t)), `«(+)» da solo resta (${croce.length} voci): il medico ha chiesto solo «(+ possibile)»`);

// la ricerca: righe mostrate, evidenziate, copiate («+ testo»: codice e titolo)
for (const q of ["colera", "salmonella sepsi", "a01", "artrite", "possibile"]) {
  const r = F.icdCerca(P, q, {});
  const html = r.righe.map((x) => F.icdEvidenzia(P.voci[x.k].t, r.parole) + " " + x.inc.join(" ") + " " + x.sopra.join(" ")).join("\n");
  const copie = r.righe.map((x) => `${P.voci[x.k].c} ${P.voci[x.k].t}`).join("\n");
  check(!SEGNO.test(html) && !SEGNO.test(copie), `«${q}»: ${r.totale} voci, nessuna mostrata o copiata col segno`);
}
// la stessa ricerca col titolo com'era (il segno dentro): gli stessi codici, nello stesso ordine
const conSegno = { ...P, txt: CAT.voci.map((v) => String(v[1]).replace(/[\s\u00a0]+/g, " ").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()) };
for (const q of ["colera", "artrite reumatoide", "m05", "tubercolosi polmonare"]) {
  const dopo = F.icdCerca(P, q, {}, 1e6).righe.map((x) => P.voci[x.k].c).join(), prima = F.icdCerca(conSegno, q, {}, 1e6).righe.map((x) => P.voci[x.k].c).join();
  check(dopo && dopo === prima, `«${q}»: gli stessi codici di prima, nello stesso ordine (${dopo.split(",").length})`);
}

// annotare una copia (diagCopiata → diagAnnota): il titolo pulito; e le «Le tue» vecchie, col segno, si mostrano pulite
const ora = new Date(2026, 11, 13, 10).getTime();
const a = F.diagAnnota({}, {}, { codice: "A00.0", desc: "Colera da Vibrio cholerae 01, biotipo del colera (+ possibile)" }, ora);
check(a.tue["A00.0"].d === "Colera da Vibrio cholerae 01, biotipo del colera" && a.giorni[F.diagGiorno(ora)]["A00.0"].d === a.tue["A00.0"].d && a.tue["A00.0"].c === "A00.0",
  "una copia si annota senza il segno (codice uguale)");
const vecchie = { "A01.0": { c: "A01.0", d: "Febbre tifoide (+ possibile)", n: 3, ts: ora - 1000 } };
const giorni = { [F.diagGiorno(ora)]: { "A01.0": { n: 3, d: "Febbre tifoide (+ possibile)" } } };
const chip = F.diagChip(vecchie);
check(chip.length === 1 && chip[0].d === "Febbre tifoide" && chip[0].c === "A01.0" && chip[0].n === 3, "«Le tue» annotate prima: mostrate senza il segno, conto e codice uguali");
check(vecchie["A01.0"].d === "Febbre tifoide (+ possibile)", "…senza riscrivere la memoria (solo nel mostrarle)");
const conta = F.diagConta(giorni, ora, 1);
check(conta.length === 1 && conta[0].d === "Febbre tifoide" && conta[0].n === 3, "⋯ → Diagnosi: i conteggi senza il segno");
check(!SEGNO.test(F.diagTestoCopia(giorni, ora)) && /A01\.0\tFebbre tifoide\n|A01\.0\tFebbre tifoide$/m.test(F.diagTestoCopia(giorni, ora)), "…e il loro «Copia»");
check(F.icdTitolo("Febbre  tifoide (+ possibile)") === "Febbre tifoide" && F.icdTitolo("X (+possibile)") === "X" && F.icdTitolo("Y (+)") === "Y (+)" && F.icdTitolo(null) === "",
  "icdTitolo: spazi, NBSP e varianti di spaziatura; «(+)» resta");

console.log(`diagnosi-possibile: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
