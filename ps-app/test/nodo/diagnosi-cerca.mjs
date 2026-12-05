#!/usr/bin/env node
/*
 * La diagnosi ICD-10 nelle Dimissioni (78-diagnosi.js): le funzioni pure VERE, prese dal sorgente fino a «fine delle
 * funzioni pure», su un catalogo FINTO (voci inventate: nel repository non entra niente del catalogo vero). Parole
 * libere e senza accenti, il codice senza punto, le inclusioni, l'ordine dei risultati, «Le tue», il conteggio per
 * giorno, il catalogo assente, i nomi dei campi della dimissione; e tools/icd10.mjs che non tocca i testi.
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SRC = readFileSync(process.env.SRC_DIAGNOSI || join(radice, "ps-app/src/core/78-diagnosi.js"), "utf8");
const i = SRC.indexOf("// ---------------------------------------------------- le funzioni pure");
const j = SRC.indexOf("// ------------------------------------------- fine delle funzioni pure");
if (i < 0 || j < 0) throw new Error("78-diagnosi.js: i segni delle funzioni pure non ci sono");
const NOMI = ["diagParole", "diagPosizioni", "icdEvidenzia", "icdPrepara", "icdCerca", "diagGiorno", "diagAnnota", "diagChip", "diagConta", "diagTestoCopia",
  "diagCampiRiga", "DIAG_GIORNI_MAX", "ICD_MAX"];
const F = new Function(`${SRC.slice(i, j)}\nreturn { ${NOMI.join(", ")} };`)();
const { daCercacodici, catalogo } = await import(join(radice, "ps-app/tools/icd10.mjs"));

// il catalogo finto: voci INVENTATE, nel formato di tools/icd10.mjs
const CAT = catalogo([
  ["K01.0", "Gomitite acuta del pollice sinistro", "901.0"],
  ["K01.1", "Gomitite cronica del pollice", "901.1", "Gomitite recidivante\nPollice a scatto da gomitite"],
  ["K02.0", "Lussazione fantastica della spalla", "902.00", "Spalla che scivola via"],
  ["K02.1", "Distorsione immaginaria della spàlla destra", "902.10"],
  ["K75.1", "Sindrome della cuffia di prova", "927.61", "Rottura della cuffia del sovraspinato immaginario"],
  ["K75.10", "Sindrome della cuffia di prova, lato destro", "927.62"],
  ["L03.9", "Febbre inventata, non specificata", "980.9", "Febbre dell’arto di prova"],
], { versione: "prova 0.1" });
const P = F.icdPrepara(CAT);
const cod = (q, tue = {}, max) => F.icdCerca(P, q, tue, max).righe.map((r) => P.voci[r.k].c);

console.log("\ndiagnosi-cerca · il catalogo e la ricerca");
check(P && P.voci.length === 7 && P.citazione.includes("ICD-10-IM") && P.licenza === "CC BY-NC-ND 4.0", "il catalogo si prepara (con citazione e licenza)");
check(F.icdPrepara(null) === null && F.icdPrepara({ v: 2, voci: [] }) === null && F.icdPrepara({ v: 1, voci: [[1, 2]] }) === null, "un file che non è un catalogo: niente (non installato)");
check(F.icdCerca(null, "spalla", {}).righe.length === 0, "catalogo assente: nessuna riga, nessun errore");
check(cod("spalla lussazione").join() === "K02.0" && cod("LUSSAZIONE spalla").join() === "K02.0", "due parole in ordine libero: la voce giusta");
check(cod("spalla destra").join() === "K02.1", "senza accenti né maiuscole (spàlla)");
check(cod("pollice gomitite").join() === "K01.0,K01.1", "per codice dentro ogni gruppo");
check(cod("k75").join() === "K75.1,K75.10" && cod("k751").join() === "K75.1,K75.10" && cod("K75.10").join() === "K75.10", "per codice, anche senza punto (m751 → M75.1…)");
check(cod("75").length === 0, "un numero da solo non pesca i codici a metà");
check(cod("scatto").join() === "K01.1", "una parola nelle sole inclusioni trova la voce");
const r = F.icdCerca(P, "sovraspinato cuffia", {});
check(r.righe.length === 1 && r.righe[0].inc.join() === "Rottura della cuffia del sovraspinato immaginario", "…e dice quale inclusione l'ha fatta trovare");
check(F.icdCerca(P, "cuffia prova", {}).righe.every((x) => !x.inc.length), "trovata nel testo: nessuna inclusione mostrata");
const PT = F.icdPrepara(catalogo([["K09.9", "Deformità di prova", "", "Torsione di:\ngomito\nTorsione di:\nspalla\nTorsione di:\nspalla"]]));
check(F.icdCerca(PT, "spalla", {}).righe[0].inc.join("|") === "Torsione di: spalla", "una riga «…di:» va con quella dopo, e niente doppioni");
check(cod("cuffia sovraspinato").join() === "K75.1" && cod("cuffia").join() === "K75.1,K75.10", "parole tutte necessarie");
check(cod("spalla").join() === "K02.0,K02.1", "spalla: nel testo prima di… (K02.0 testo, K02.1 testo)");
check(cod("via").join() === "K02.0", "solo inclusioni");
check(cod("arto").join() === "L03.9" && cod("dell arto").join() === "L03.9", "l'apostrofo tipografico spezza come quello dritto");
const ordine = cod("spalla", { "K02.1": { c: "K02.1", d: "", n: 2, ts: 1 } });
check(ordine.join() === "K02.1,K02.0", "prima «Le tue»");
const ord2 = F.icdCerca(F.icdPrepara(catalogo([["A01", "Mal di prova", ""], ["A02", "Altro", "", "Mal di prova"], ["A03", "Mal di prova grave", ""]])), "prova", {}).righe.map((x) => x.k);
check(ord2.join() === "0,2,1", "poi le voci trovate nel testo, poi quelle trovate solo nelle inclusioni");
check(cod("e", {}).length === 0 && cod("", {}).length === 0, "niente da cercare (<2 caratteri): niente");
const tanti = catalogo(Array.from({ length: 100 }, (_, k) => [`Z${String(k).padStart(2, "0")}`, `Voce di prova numero ${k}`, ""]));
const rt = F.icdCerca(F.icdPrepara(tanti), "prova voce", {});
check(rt.righe.length === F.ICD_MAX && rt.totale === 100, `al più ${F.ICD_MAX} a schermo, e quante sono in tutto`);
check(F.icdEvidenzia("Distorsione <della> spàlla", F.diagParole("spalla")) === "Distorsione &lt;della&gt; <mark>spàlla</mark>", "l'evidenza sul testo alla lettera, sicura");

// veloce: 12.000 voci a ogni tasto
const grande = catalogo(Array.from({ length: 12031 }, (_, k) => [`X${String(k).padStart(5, "0")}`, `Malattia inventata ${k} della regione ${k % 97} con complicanza ${k % 13}`, `${k}.0`,
  k % 3 ? "" : `Inclusione di prova ${k}\nAltra riga ${k % 7}`]));
let t0 = performance.now();
const PG = F.icdPrepara(grande);
const tPrep = performance.now() - t0;
const tasti = ["ma", "mal", "mala", "malattia", "malattia re", "malattia regione 4", "malattia regione 42 compl"];
t0 = performance.now();
for (let g = 0; g < 10; g++) for (const q of tasti) F.icdCerca(PG, q, {});
const tTasto = (performance.now() - t0) / (10 * tasti.length);
check(tTasto < 25, `12.031 voci: ${tTasto.toFixed(1)} ms a tasto (preparazione una volta: ${tPrep.toFixed(0)} ms)`);

console.log("\ndiagnosi-cerca · «Le tue» e il conteggio per giorno");
const ora = new Date(2026, 11, 5, 10, 30).getTime();   // 5 dicembre 2026, ora locale
let st = { tue: {}, giorni: {} };
const copia = (c, d, t) => { st = F.diagAnnota(st.tue, st.giorni, { codice: c, desc: d }, t); };
copia("K02.0", "Lussazione fantastica della spalla", ora - 3 * 86400e3);
copia("L03.9", "Febbre inventata, non specificata", ora - 2 * 86400e3);
copia("L03.9", "Febbre inventata, non specificata", ora - 60e3);
copia("K75.1", "Sindrome della cuffia di prova", ora);
copia("K75.1", "Sindrome della cuffia di prova", ora + 1000);
copia("K01.0", "Gomitite acuta del pollice sinistro", ora - 20 * 86400e3);
check(F.diagAnnota({}, {}, { codice: "", desc: "x" }, ora) === null, "senza codice: niente");
check(F.diagChip(st.tue).map((v) => v.c).join() === "K75.1,L03.9,K02.0,K01.0", "le tue: le più usate, a parità le più recenti");
check(Object.keys(st.tue["L03.9"]).sort().join() === "c,d,n,ts", "si annota solo codice, testo, quante, quando — niente paziente né episodio");
const oggi = F.diagConta(st.giorni, ora, 1);
check(JSON.stringify(oggi.map((x) => [x.c, x.n])) === '[["K75.1",2],["L03.9",1]]', `oggi: K75.1 ×2, L03.9 ×1 (got ${JSON.stringify(oggi)})`);
check(F.diagConta(st.giorni, ora, 7).reduce((s, x) => s + x.n, 0) === 5 && F.diagConta(st.giorni, ora, 30).reduce((s, x) => s + x.n, 0) === 6, "7 giorni: 5 · 30 giorni: 6");
const vecchio = F.diagAnnota({}, { "2025-01-01": { X00: { n: 3, d: "vecchia" } }, [F.diagGiorno(ora - 100 * 86400e3)]: { Y00: { n: 1, d: "" } } }, { codice: "K01.0", desc: "x" }, ora);
check(!vecchio.giorni["2025-01-01"] && Object.keys(vecchio.giorni).length === 2, `tenuti ${F.DIAG_GIORNI_MAX} giorni: il più vecchio se ne va`);
const testo = F.diagTestoCopia(st.giorni, ora);
check(/^Diagnosi copiate .*2026-12-05\n\nOggi \(3\)\n2\tK75\.1\tSindrome/.test(testo) && /Ultimi 30 giorni \(6\)/.test(testo), "«Copia»: le stesse righe in testo");

console.log("\ndiagnosi-cerca · i campi della dimissione (solo nomi)");
const riga = F.diagCampiRiga([{ tag: "input", tipo: "text", name: "DIAGNOSI_USCITA", id: "d1", etichetta: "Diagnosi:" }, { tag: "select", tipo: "", name: "ESITO", id: "", etichetta: "" },
  { tag: "textarea", tipo: "", name: "NOTE", id: "n\"x", etichetta: "" }]);
check(riga === "input:text name=DIAGNOSI_USCITA id=d1 «Diagnosi:» · select name=ESITO · textarea name=NOTE id=n x", `una riga di nomi: ${riga}`);

console.log("\ndiagnosi-cerca · tools/icd10.mjs");
const dx = [["K01.0", "Testo  con  doppi spazi e (+ possibile)", "901.0"], ["K01.1", "Altro’testo", "901.1"]];
const dxd = [[["Inclusioni", "riga uno\nriga due"], ["Codici associati", "K01.1"]], 0];
const voci = daCercacodici(dx, dxd);
check(JSON.stringify(voci) === JSON.stringify([["K01.0", "Testo  con  doppi spazi e (+ possibile)", "901.0", "riga uno\nriga due"], ["K01.1", "Altro’testo", "901.1"]]),
  "i testi alla lettera (spazi, apostrofi, «(+ possibile)»), le inclusioni com'erano, niente altro");
let rotto = false;
try { daCercacodici([["K01.0", 3, ""]], [0]); } catch { rotto = true; }
check(rotto, "una voce che non è [codice, testo, icd9]: si ferma");

console.log(`\ndiagnosi-cerca: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
