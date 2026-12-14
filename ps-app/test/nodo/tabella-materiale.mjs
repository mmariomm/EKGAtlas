#!/usr/bin/env node
/*
 * La Tabella esami (3.99.4), con le funzioni VERE (05, 10, 12, 14, 16: carica() di tabella-completa.mjs):
 *  (6) l'identità di una riga tiene conto del MATERIALE e dell'esame: «PCR SARS-CoV-2» non è la proteina C
 *      reattiva; «Leucociti / Emoglobina / Glucosio / pH» dell'esame urine senza «U-» non sono quelli del sangue
 *      (né quelli dell'emogas); un pacchetto urine + sangue non si indovina; la troponina col nome del laboratorio;
 *  (7) presentaLab: un valore del portale va a una richiesta solo se la finestra di QUELLA richiesta ha quell'analita;
 *      se no resta nella colonna del portale (mai la troponina attribuita al POC), anche nell'anteprima.
 * Dati inventati. (npm run test:nodo)
 */
import { carica, mondo } from "./tabella-completa.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const w = { ...mondo(), richieste: [], finestre: {} };
const api = carica(w);
const R = (nome, valore, um = "", range = "", stato = "definitivo") => ({ nome, valore, um, range, stato });
const meta = (id, label, exams, when = "14/12/2026 10:00") => ({ id, url: "/r?RCS_ACCESSO_ID=" + id, label, exams, when, ts: 0, rid: "" });
const righe = (st) => { const r = api.righeTabella(st.righe), a = api.sigleAmbigue(r); return r.map((x) => ({ et: api.etichettaRiga(x, a), x })); };

console.log("\ntabella-materiale (6) · la chiave di una riga: l'analita, il materiale, l'esame");
{
  const k = api.chiaveAnalita;
  check(k("PCR SARS-CoV-2", "TAMPONE NASOFARINGEO") !== k("Proteina C reattiva", "PCR") && k("PCR SARS-CoV-2", "") !== "s:PCR", `«PCR SARS-CoV-2» non è la proteina C reattiva (${k("PCR SARS-CoV-2", "")} ≠ ${k("Proteina C reattiva", "PCR")})`);
  check(k("PCR", "TAMPONE SARS-COV-2 PCR REAL TIME") !== "s:PCR" && k("PCR", "PROTEINA C REATTIVA") === "s:PCR" && k("PCR hs", "") === "s:PCR", "«PCR» in un esame molecolare non è la PCR; «PCR», «PCR hs» della chimica sì");
  for (const n of ["Leucociti", "Emoglobina", "Glucosio", "pH"]) {
    check(k(n, "ESAME URINE COMPLETO") !== k(n, "EMOCROMO") && k(n, "ESAME URINE COMPLETO") !== k(n, "EMOGASANALISI VENOSA") && k(n, "ESAME URINE COMPLETO") !== k(n, "GLUCOSIO"),
      `${n} dell'esame urine: un'altra riga del sangue e dell'emogas (${k(n, "ESAME URINE COMPLETO")})`);
  }
  check(k("pH", "ESAME URINE COMPLETO") === k("U-pH", "ESAME URINE COMPLETO") && k("Emoglobina", "Esame urine") === k("U-Emoglobina", "ESAME URINE"), "…e la stessa del portale che scrive «U-pH», «U-Emoglobina»: una riga sola");
  check(k("Glucosio", "LIQUOR CHIMICO FISICO") !== k("Glucosio", "GLUCOSIO") && k("Proteine totali", "LIQUIDO PLEURICO") !== k("Proteine totali", "PROTIDOGRAMMA"), "il liquor, un versamento: righe loro");
  check(k("Leucociti", "EMOCROMO; ESAME URINE") !== k("Leucociti", "EMOCROMO") && k("Leucociti", "EMOCROMO; ESAME URINE") !== k("Leucociti", "ESAME URINE"), "un pacchetto urine + sangue: non si sa di quale — una riga a sé, mai quella del sangue");
  check(k("Troponina I hs", "TROPONINA") === k("Troponina T hs", "TROPONINA"), "la troponina I e la T: una riga (un ospedale, un dosaggio)");
}

console.log("\ntabella-materiale (6b) · una finestra del sangue e una delle urine, senza «U-»: righe separate, ognuna col suo nome e la sua sezione");
{
  const sangue = api.prelievoComeTabella(meta("S1", "EMOCROMO", ["EMOCROMO"]), [R("Leucociti", "12.4", "x10", "4 - 10"), R("Emoglobina", "131", "g/L", "135 - 180")], "", [], 1000);
  const ega = api.prelievoComeTabella(meta("E1", "EMOGASANALISI VENOSA", ["EMOGASANALISI VENOSA"]), [R("pH", "7.36", "", "7.35 - 7.45"), R("Glucosio", "118", "mg/dL", "70 - 110")], "", [], 1000);
  const urine = api.prelievoComeTabella(meta("U1", "ESAME URINE COMPLETO", ["ESAME URINE COMPLETO"]),
    [R("Leucociti", "25", "/uL", "0 - 25"), R("Emoglobina", "0.03", "mg/dL", "0 - 0.03"), R("Glucosio", "Assente", "", ""), R("pH", "6.0", "", "5 - 8")], "", [], 1000);
  const st = api.presentaLab(api.fondiStorico(api.fondiStorico(api.normalizzaStorico(sangue), ega), urine));
  const l = righe(st);
  const di = (et) => l.find((y) => y.et === et);
  const ph = l.filter((y) => /pH/.test(y.et));
  check(ph.length === 2 && di("U·pH") && di("U·pH").x.valori.some((v) => v.v === "6.0") && !di("U·pH").x.valori.some((v) => v.v === "7.36"), `il pH delle urine è «U·pH» e non sta con il pH dell'emogas (${ph.map((y) => y.et).join(" | ")})`);
  check(di("U·GB") && di("GB") && di("GB").x.valori.every((v) => v.v !== "25") && di("U·Hb") && di("Hb") && di("U·Glu"), `U·GB, U·Hb, U·Glu accanto a GB, Hb, Glu del sangue: ${l.map((y) => y.et).join(", ")}`);
  const sez = api.raggruppaStorico(api.righeTabella(st.righe));
  const urineSez = (sez.find((g) => g.nome === "Urine e altri liquidi") || { righe: [] }).righe.map((r) => r.nome);
  check(urineSez.length === 4, `le quattro delle urine nella sezione «Urine e altri liquidi» (${urineSez.length})`);
  // il portale con «U-pH»: la stessa riga della finestra delle urine
  const por = { paziente: { idMPI: "", cognome: "ROSSI", nome: "MARIO" }, cf: "", ep: "", periodo: "", letto: 1,
    date: [{ data: "13/12/2026", ora: "08:00", label: "13/12/2026 08:00", chiave: "13/12/2026 08:00#p1" }],
    righe: [{ nome: "U-pH", esame: "ESAME URINE COMPLETO", codice: "", mnem: "UPH", pos: 1, valori: [{ v: "5.5", stato: 0, fonte: "portale", ts: 1 }] }], scartate: [] };
  const st2 = api.presentaLab(api.fondiStorico(api.normalizzaStorico(por), urine));
  const uph = righe(st2).filter((y) => /pH/.test(y.et));
  check(uph.length === 1 && uph[0].x.valori.map((v) => v.v).join() === "5.5,6.0", `«U-pH» del portale e «pH» della finestra delle urine: una riga, la tendenza (${uph.map((y) => y.et + " " + y.x.valori.map((v) => v.v).join("→")).join(" | ")})`);
  // la troponina: il nome del laboratorio
  const tr = api.prelievoComeTabella(meta("T1", "TROPONINA I HS", ["TROPONINA I HS"]), [R("Troponina I hs", "12", "ng/L", "< 34")], "", [], 1000);
  check(righe(api.presentaLab(api.normalizzaStorico(tr))).some((y) => y.et === "Troponina I hs"), "la troponina si legge «Troponina I hs», come la scrive il laboratorio");
  // la PCR molecolare
  const mol = api.prelievoComeTabella(meta("M1", "TAMPONE SARS-COV-2", ["TAMPONE SARS-COV-2"]), [R("PCR SARS-CoV-2", "Negativo", "", "")], "", [], 1000);
  const crp = api.prelievoComeTabella(meta("C1", "PCR", ["PCR"], "14/12/2026 11:00"), [R("Proteina C reattiva", "2.1", "mg/dL", "0 - 0.5")], "", [], 1000);
  const st3 = api.presentaLab(api.fondiStorico(api.normalizzaStorico(mol), crp));
  const l3 = righe(st3);
  check(l3.length === 2 && l3.some((y) => y.et === "PCR" && y.x.valori.some((v) => v.v === "2.1") && !y.x.valori.some((v) => v.v === "Negativo")) && l3.some((y) => /SARS/.test(y.et)), `«PCR SARS-CoV-2» e la proteina C reattiva: due righe (${l3.map((y) => y.et).join(" | ")})`);
}

console.log("\ntabella-materiale (7) · due finestre allo stesso minuto del portale: un valore va a una richiesta solo se la SUA finestra ha quell'analita");
{
  const C = (label, extra = {}) => ({ data: label.slice(0, 10), ora: label.slice(11), label, ...extra });
  const v = (x, fonte = "ris") => (x == null ? { v: "", stato: 0 } : { v: x, stato: 0, fonte, ts: 1, ...(fonte === "ris" ? { um: "", range: "", parziale: false } : {}) });
  const st = { paziente: {}, cf: "", ep: "", periodo: "", referti: [], scartate: [], letto: 1,
    date: [C("14/12/2026 10:00", { chiave: "14/12/2026 10:00#p1" }), C("14/12/2026 10:00", { id: "POC1", chiave: "14/12/2026 10:00#1", titolo: "POC" }), C("14/12/2026 10:00", { id: "LAB1", chiave: "14/12/2026 10:00#2", titolo: "LAB" })],
    righe: [
      { nome: "Leucociti", esame: "EMOCROMO", valori: [v("12.2", "portale"), v("12.4"), v(null)] },
      { nome: "Sodio", esame: "ELETTROLITI", valori: [v("139", "portale"), v(null), v("139")] },
      { nome: "Troponina I hs", esame: "TROPONINA", valori: [v("40", "portale"), v(null), v(null)] },
    ] };
  const p = api.presentaLab(st);
  const col = (id) => p.date.findIndex((d) => (id ? d.id === id : !d.id));
  const riga = (n) => p.righe.find((r) => r.nome === n);
  check(col("") >= 0 && riga("Troponina I hs").valori[col("")].v === "40" && !(riga("Troponina I hs").valori[col("POC1")] || {}).v && !(riga("Troponina I hs").valori[col("LAB1")] || {}).v,
    "la troponina, che nessuna delle due finestre ha, resta nella colonna del portale — mai attribuita al POC");
  check(riga("Leucociti").valori[col("POC1")].v === "12.4" && riga("Leucociti").valori[col("POC1")].altro?.v === "12.2" && !(riga("Leucociti").valori[col("")] || {}).v,
    "i leucociti vanno alla finestra che li ha (il POC), col valore del portale accanto");
  check(riga("Sodio").valori[col("LAB1")].v === "139" && !(riga("Sodio").valori[col("")] || {}).v, "il sodio alla finestra del laboratorio");
  // l'anteprima sulle icone: dalla copia (le colonne della finestra), la troponina non è del POC
  const ico = api.icoDaCopia(p, { accesso: "POC1", via: "risultati" });
  check(ico && !ico.rows.some((r) => /Troponina/.test(r.nome)), `l'anteprima della richiesta del POC: ${ico ? ico.rows.map((r) => r.nome).join(", ") : "niente"} — niente troponina`);
  // tutto quello che il portale ha è in una finestra: la colonna del portale sparisce (come prima)
  const st2 = { ...st, righe: st.righe.map((r) => (r.nome === "Troponina I hs" ? { ...r, valori: [v("40", "portale"), v(null), v("40")] } : r)) };
  const p2 = api.presentaLab(st2);
  check(p2.date.length === 2 && p2.date.every((d) => d.id), "quando la finestra del laboratorio ha la troponina: va lì, e la colonna del portale sparisce");
}

console.log(`\ntabella-materiale: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
