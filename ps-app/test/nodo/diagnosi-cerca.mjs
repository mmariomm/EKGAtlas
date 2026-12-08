#!/usr/bin/env node
/*
 * La diagnosi ICD-10 nelle Dimissioni (78-diagnosi.js): le funzioni pure VERE, prese dal sorgente fino a «fine delle
 * funzioni pure», su un catalogo FINTO (voci inventate: nel repository non entra niente del catalogo vero). Parole
 * libere e senza accenti, il codice senza punto, le inclusioni, l'ordine dei risultati, «Le tue», il conteggio per
 * giorno, il catalogo assente, i nomi dei campi della dimissione; le inclusioni dei livelli sopra, i segni
 * «dal 2027» / «fino al 2026» con la data, due ICD-9 in una cella, un titolo con a capo e NBSP.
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
  "diagCampiRiga", "DIAG_GIORNI_MAX", "ICD_MAX", "icdSegno", "icdNove", "diagCaselle", "diagDove", "diagDetto", "diagSigla"];
const F = new Function(`${SRC.slice(i, j)}\nreturn { ${NOMI.join(", ")} };`)();

// un catalogo finto nel formato di tools/icd10.py (v: 2): voci INVENTATE [codice, titolo, icd9, inclusioni, padre, segno]
const catalogo = (voci, { padri = {}, versione = "prova 0.1" } = {}) => ({
  v: 2, nome: "ICD-10-IM", versione, validita: "01/01/2027 - 31/12/2028", passaggio: "2027-01-01",
  citazioni: { elenco: "Citazione inventata dell'elenco ICD-10-IM", transcodifica: "Citazione inventata della transcodifica" },
  licenza: "CC BY-NC-ND 4.0", licenzaUrl: "https://creativecommons.org/licenses/by-nc-nd/4.0/", padri,
  voci: voci.map((v) => [v[0], v[1], v[2] ?? "", v[3] ?? "", v[4] ?? "", v[5] ?? 0]),
});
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
check(P && P.voci.length === 7 && P.citazioni.length === 2 && P.licenza === "CC BY-NC-ND 4.0", "il catalogo si prepara (con le due citazioni e la licenza)");
check(F.icdPrepara(null) === null && F.icdPrepara({ v: 2, voci: [] }) === null && F.icdPrepara({ v: 2, voci: [[1, 2]] }) === null
  && F.icdPrepara({ v: 1, voci: [["A00", "x", ""]] }) === null, "un file che non è un catalogo (o di un formato vecchio): niente (non installato)");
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

console.log("\ndiagnosi-cerca · i livelli sopra, il passaggio di versione, le celle com'erano");
// K30 (cat 3) → K30.1 (cat 4, con l'inclusione) → K30.10 / K30.11 terminali senza inclusioni
const CS = catalogo([
  ["K30.10", "Rottura di prova del gomito, chiusa", "930.0", "", "K30.1"],
  ["K30.11", "Rottura di prova del gomito, aperta", "930.1", "", "K30.1"],
  ["K31.0", "Asma di prova  misto\n con a capo ", "493.00;493.10"],
  ["K32.00", "Infarto inventato nuovo", "410.00", "", "", 1],
  ["K32.0", "Infarto inventato vecchio", "", "", "", 2],
], { padri: { "K30.1": ["Frattura dell’olecrano S.A.I.\n", "K30"], K30: ["Gomito che cede", ""] } });
const PS = F.icdPrepara(CS);
const prima = new Date(2026, 11, 31, 23, 59).getTime(), dopo = new Date(2027, 0, 1, 0, 1).getTime();
const cs = (q, ora = prima) => F.icdCerca(PS, q, {}, 40, ora).righe.map((r) => PS.voci[r.k].c);
check(cs("frattura olecrano").join() === "K30.10,K30.11", "le inclusioni del livello sopra: «frattura olecrano» trova i due terminali sotto");
check(cs("cede gomito").join() === "K30.10,K30.11", "…anche due livelli sopra");
const rs = F.icdCerca(PS, "olecrano", {}, 40, prima).righe[0];
check(rs.inc.length === 0 && rs.sopra.join() === "Frattura dell’olecrano S.A.I.", "…e lo dice: «dal livello sopra», non come inclusione sua");
check(PS.voci[2].t === "Asma di prova misto con a capo" && cs("misto asma").join() === "K31.0", "un titolo con NBSP, spazi doppi e a capo: mostrato pulito, cercabile");
check(CS.voci[2][1] === "Asma di prova  misto\n con a capo ", "(nel file resta com'era nella cella)");
check(F.icdNove(PS.voci[2].i9) === "493.00 · 493.10" && F.icdNove("820.8") === "820.8", "due ICD-9 nella stessa cella (J45.8): tutti e due, col punto");
check(cs("infarto inventato").join() === "K32.0,K32.00", "prima del 2027: la voce «dal 2027» dopo le altre, quella «fino al 2026» c'è");
const et = (ora) => F.icdCerca(PS, "infarto inventato", {}, 40, ora).righe.map((r) => `${PS.voci[r.k].c}:${r.etichetta}`).join();
check(et(prima) === "K32.0:fino al 31 dic 2026,K32.00:dal 1° gen 2027", `con le etichette (got ${et(prima)})`);
check(cs("infarto inventato", dopo).join() === "K32.00" && et(dopo) === "K32.00:", "dal 1° gennaio 2027: «fino al 2026» sparisce, «dal 2027» è una voce normale");
check(JSON.stringify(F.icdSegno(1, prima, "2027-01-01")) === '{"vedi":true,"etichetta":"dal 1° gen 2027","dopo":true}'
  && JSON.stringify(F.icdSegno(2, dopo, "2027-01-01")) === '{"vedi":false,"etichetta":"","dopo":false}'
  && F.icdSegno(2, new Date(2027, 0, 1, 0, 0).getTime(), "2027-01-01").vedi === false && F.icdSegno(0, dopo, "2027-01-01").vedi,
  "icdSegno: la data del PC decide, mezzanotte del 1° gennaio compresa");
check(F.icdSegno(2, dopo, "").vedi && F.icdSegno(1, dopo, "").etichetta, "senza data di passaggio nel catalogo: si resta «prima» (niente sparisce)");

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

console.log("\ndiagnosi-cerca · le caselle del codice nella dimissione");
const cas = F.diagCaselle([
  { name: "DIAGNOSI", valore: "", didascalia: "Diagnosi" },                         // il testo libero: mai
  { name: "DIAGNOSI_2", valore: "", didascalia: "Diagnosi Secondaria " },
  { name: "DIAGNOSI_1_DESCR", valore: "", didascalia: "" },                         // la descrizione: mai
  { name: "DIAGNOSI_1", valore: "", didascalia: "Diagnosi Principale * " },
  { name: "DIAGNOSI_ID_1", valore: "", didascalia: "" },                            // l'id: mai
  { name: "DIAGNOSI_3", valore: "", didascalia: "" },
  { name: "DIAGNOSI_1", valore: "doppio", didascalia: "x" },
]);
check(cas.map((c) => `${c.name}:${c.etichetta}`).join() === "DIAGNOSI_1:Diagnosi principale,DIAGNOSI_2:Diagnosi secondaria,DIAGNOSI_3:3ª diagnosi",
  `solo DIAGNOSI_n, in ordine, con l'etichetta della riga (senza l'asterisco) o «3ª diagnosi» (got ${cas.map((c) => c.name + ":" + c.etichetta).join()})`);
check(F.diagDove(cas) === 0, "un tocco: la prima casella vuota (la principale)");
cas[0].valore = "K02.0";
check(F.diagDove(cas) === 1, "la principale piena: la secondaria");
cas[1].valore = " K01.0 "; cas[2].valore = "X";
check(F.diagDove(cas) === -1, "tutte piene: nessuna (solo copia)");
check(F.diagDove(cas, 0) === 0 && F.diagDove(cas, 5) === -1, "il bottone «1ª»: lì anche se è piena; una casella che non c'è: nessuna");
check(F.diagDetto("I21.000", cas[0], { prima: "" }) === "✓ I21.000 in Principale", "sulla pill: dov'è finito, corto");
check(F.diagDetto("I21.9", cas[0], { prima: "R07.4" }) === "✓ I21.9 in Principale · era R07.4", "…e cosa ha sostituito");
check(F.diagDetto("K02.0", cas[0], { prima: "K02.0" }) === "✓ K02.0 in Principale", "(lo stesso codice: niente «era»)");
check(F.diagDetto("I21.000", cas[1], { prima: "R07.400" }) === "✓ I21.000 in Secondaria", "troppo lungo con «era»: senza, mai troncato");
check([["I21.000", cas[1], "R07.400"], ["L03.900", cas[2], "X"], ["I21.9", cas[0], "R07.4"]].every(([c, k, p]) => F.diagDetto(c, k, { prima: p }).length <= 36), "al più ~32–36 caratteri");
check(F.diagDetto("I21.9", cas[2], {}) === "✓ I21.9 in 3ª", "una casella senza didascalia: «3ª»");
check(F.diagDetto("K02.0", null, { piene: true }) === "Caselle piene: codice copiato" && F.diagDetto("K02.0", cas[0], { ok: false }) === "Non scritto: incolla (Ctrl+V)",
  "caselle piene, e la pagina che non l'ha preso");
check(F.diagSigla("Diagnosi principale", 1) === "Princ." && F.diagSigla("Diagnosi secondaria", 2) === "Sec." && F.diagSigla("3ª diagnosi", 3) === "3ª", "i bottoni: «Princ.», «Sec.», o «3ª»");

console.log("\ndiagnosi-cerca · la ricerca nella pagina di dimissione (79)");
const G = new Function(`${SRC.slice(i, j)}\nreturn { diagPagMontabile, diagPagTasto, diagPagNota };`)();
check(G.diagPagMontabile({ casella: true, descr: true, stessaCella: true }) === "", "casella, descrizione, stessa cella: si monta");
check(G.diagPagMontabile({ casella: true, descr: false, stessaCella: false }) === "nessuna casella della descrizione"
  && G.diagPagMontabile({ casella: true, descr: true, stessaCella: false }) === "codice e descrizione non nella stessa cella"
  && G.diagPagMontabile({ casella: false }) === "nessuna casella del codice", "altrimenti no, col motivo per il Registro");
check(JSON.stringify(G.diagPagTasto("ArrowDown", 3, 2, false)) === '{"sel":0,"azione":""}' && JSON.stringify(G.diagPagTasto("ArrowUp", 3, 0, false)) === '{"sel":2,"azione":""}',
  "↓ e ↑ scorrono in giro");
check(G.diagPagTasto("Enter", 3, 1, false).azione === "scegli" && G.diagPagTasto("Enter", 0, 0, false).azione === "", "Invio sceglie l'evidenziata (se c'è)");
check(G.diagPagTasto("Escape", 3, 1, false).azione === "svuota" && G.diagPagTasto("Escape", 3, 1, true).azione === "chiudi" && G.diagPagTasto("a", 3, 1, false).azione === "",
  "Esc svuota il campo, a campo vuoto chiude; gli altri tasti scrivono");
check(G.diagPagNota("I21.00", { ok: true, prima: "R07.4" }) === "✓ I21.00 scritto (era R07.4) — premi Salva" && G.diagPagNota("I21.00", { ok: true }) === "✓ I21.00 scritto — premi Salva",
  "la riga accanto dopo la scelta: corta, con quello che c'era");
check(G.diagPagNota("I21.00", { ok: false, copiato: true }) === "Non scritto: incolla con Ctrl+V (il codice è negli appunti)"
  && G.diagPagNota("I21.00", { ok: false, copiato: false }) === "Non scritto né copiato: scrivi I21.00 a mano", "non scritto: col codice negli appunti, o da scrivere a mano");

console.log(`\ndiagnosi-cerca: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
