#!/usr/bin/env node
/*
 * «Aggiorna da solo»: LE LETTURE, da capo a fondo, con le funzioni vere della pagina (src/core/27-segue-esami.js:
 * segueRiassunto, segueEsegui e le sue letture; serveLab/labLetto di 16; letturaApertura di 54) e la decisione
 * vera del service worker (extension/segue-sw.js: Segue.decidi, Segue.dopo). Il gestionale è finto: un elenco di
 * pagine, e ogni GET si conta.
 *   (a) un arrivo di un suo paziente = esattamente la sua pagina, la finestra Risultati che manca, il referto
 *       nuovo — tre richieste, una al minuto —, e aprendolo dopo: nessuna (i valori, il referto, la pagina);
 *   (b) la finestra a metà: di nuovo dopo 6 minuti, poi ogni 8; basta quando è completa, quando arriva il
 *       referto del laboratorio, dopo due letture uguali, dopo 45 minuti;
 *   (c) le letture degli altri contano: la pagina aperta da lui (o dal telefono), la finestra letta da ↻ Rileggi
 *       o dall'apertura, i valori letti dal portale — niente si legge due volte;
 *   (d) ↻ Rileggi legge sempre, fuori dal tetto: la sua strada non passa dalla decisione.
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const leggi = (f) => readFileSync(join(root, f), "utf8");
const taglia = (src, da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${da}: non trovato`);
  return src.slice(i, j);
};
await import(join(root, "extension/segue-sw.js"));
const SW = globalThis.Segue;
const MIN = 60e3, T0 = Date.UTC(2026, 11, 13, 10, 0);
const O = "https://g.invalid";
const URL_P = (ep) => `${O}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=${ep}`;
const URL_R = (a) => `${O}/sa4rcs/restrict/RcsAccessiRisultatiElenco.do?RCS_ACCESSO_ID=${a}`;
const URL_F = (id) => `${O}/sa4/restrict2/Sa4ViewerExtRedirect.do?ASSISTITO_ID=9&REFERTO_SISTEMA=HL7RIS&REFERTO_ID=${id}`;
const S27 = leggi("src/core/27-segue-esami.js").replace(/^\/\/@.*\n/gm, "");
const S26 = leggi("src/core/26-stato-esami-vitali.js");
const MEMSTATO = taglia(S26, "  function statoTutti()", "  // La pagina del paziente letta adesso.");
const EC = taglia(leggi("src/core/16-esiti-carrello.js"), "  const FALLITI = ", "  // Che cosa la pagina dice del laboratorio");
const APERTURA = taglia(leggi("src/core/54-tabella-esami.js"), "  function letturaApertura(", "  // «Apri» solo su un documento");
// (3.99.4: l'identità di una lettura da sé — i nomi come li confronta la scheda clinica, le funzioni vere di 14)
const S14 = leggi("src/core/14-storico-risultati.js");
const NOMI14 = taglia(S14, "  const normNome = ", "  // La scheda di un paziente nell'archivio") + taglia(S14, "  function nomiCompatibili(", "  // Fra le schede in archivio");

// ---- un PC con il gestionale finto: `pagine` (url → doc), le richieste contate
function pc() {
  const mem = {};
  let ora = T0;
  const store = { get: (k, d) => (k in mem ? JSON.parse(mem[k]) : d), set: (k, v) => { mem[k] = JSON.stringify(v); return true; }, del: (k) => { delete mem[k]; } };
  const D = class extends Date { constructor(...a) { if (a.length) super(...a); else super(ora); } static now() { return ora; } };
  const pagine = new Map(), richieste = [], salvati = new Set(), archivio = [];
  const pazienti = [{ ep: "7", name: "ROSSI MARIO", pk: "cf:imp7", url: URL_P("7") }];
  // (la finestra Risultati del gestionale finto è una tabella AFC: td.AFCDataTD — senza, non è la pagina attesa)
  const fetchDoc = async (u) => { richieste.push(u); const d = pagine.get(u); if (!d) throw new Error("HTTP 404"); return { doc: { querySelector: (q) => (q === "td.AFCDataTD" && d.rows ? {} : null), ...d }, url: u }; };
  const fetchPdf = async (u, o = {}) => { richieste.push(u); if (o.budget) o.budget.get = (o.budget.get || 0) + 1; return { blob: { arrayBuffer: async () => new ArrayBuffer(16) } }; };
  const ask = async (m) => {
    if (m.t === "listRef") return { ok: true, cached: Object.fromEntries(m.ids.filter((id) => salvati.has(id)).map((id) => [id, 1])) };
    if (m.t === "cacheRef") { salvati.add(m.id); return { ok: true, size: m.size }; }
    return { ok: true };
  };
  // la pagina del paziente letta (26, leggiStatoPagina): il suo stato — qui dalle righe del doc finto, con la raccolta vera (segAvvista)
  const STUB = `
  function leggiStatoPagina(ep, doc) {
    return scriviStato(ep, (s) => ({ ...s, letto: Date.now(), seg: segAvvista(s.seg, { rich: doc.rich || {} }, Date.now(), "pagina").seg }));
  }`;
  const nomi = ["store", "tabStore", "STATO", "STATO_TTL", "PATIENTS_MAX", "Date", "AUTO_CARICA", "hasExt", "location", "tuttiPazienti", "fetchDoc", "fetchPdf", "ask",
    "classify", "findEpisodeId", "esitiModel", "firmaLab", "refertoTipo", "nelPortale", "segnaPortale", "parseRisultati", "cfImpronta", "prelievoComeTabella",
    "chiaveArchivio", "segnaChiave", "mettiInScheda", "testoPdf", "identitaReferto", "bufB64", "testoAuto", "LAVORO", "PONTE_VALORI", "PONTE_CARTELLA",
    "PONTE_TERAPIA", "PONTE_ACCETTA", "PONTE_LISTA", "risMeta", "document", "staScrivendo", "motoreOvunque", "segnaErrore", "PANNELLO", "now", "nomeEsame", "minDa", "hhmm", "esc", "attesaTesto"];
  const F = new Function(...nomi, NOMI14 + MEMSTATO + EC + S27 + STUB + `
return { segueRiassunto, segueEsegui, segAvvista, segImpronta, segRisLetto, segScriviChi, serveLab, labLetto, setOp: (x) => { SEG_OP = x; }, scriviStato, statoDi, leggiStatoPagina };`)(
    store, store, "stato.v1", 24 * 3600e3, 150, D, "autoCarica.v1", () => true, { href: O + "/sa4pso/restrict/menuPso.do", origin: O }, () => pazienti, fetchDoc, fetchPdf, ask,
    (d) => d.tipo || "patient", (d) => d.ep, (d) => d.esiti || [], (d) => d.firma || "", (e) => e.tipo, () => false, () => {},
    (d) => ({ rows: d.rows || [], scartate: [] }), () => "imp7", (meta) => ({ cf: "imp7", meta }), (t) => "cf:" + t.cf, () => {}, async (k, t, fondi) => { archivio.push(k); const d = fondi ? fondi(null, t) : t; if (d) archivio.push(d); return { ok: true }; },
    async () => ({ righe: ["REFERTO RX TORACE", "ROSSI MARIO"] }), () => ({ esito: "ignota" }), () => "x", () => false, null, null, null, null, null, null,
    (e) => ({ id: e.id || "", url: e.url, label: e.label || "", exams: e.exams || [], when: e.when || "", ts: e.ts || 0, rid: e.rid || "" }), { tipo: "patient" }, () => "", () => false, () => {}, null, () => "", (s) => s, () => 0, () => "", (s) => s, () => "");
  F.setOp("M123");
  F.segScriviChi("M123", "ROSSI MARIO SENIOR", "presa");
  const { letturaApertura } = new Function(`${APERTURA}\nreturn { letturaApertura };`)();
  return { F, store, pagine, richieste, salvati, archivio, letturaApertura, ora: () => ora, avanti: (ms) => { ora += ms; } };
}
// il service worker: il riassunto della pagina, la decisione, la lettura chiesta alla scheda, «dopo»
async function giro(x, P, extra = {}) {
  const ora = P.ora();
  // (lui lavora: un gesto a ogni giro)
  const st = { ...x.sw, acceso: true, schede: 1, input: ora, ...P.F.segueRiassunto(ora), ...extra };
  const d = SW.decidi(st, ora);
  if (!d.fai) { x.sw = st; return d; }
  const r = await P.F.segueEsegui(d.fai);
  x.sw = SW.dopo(st, d.fai, r, ora, 0.5).x;
  x.fatte.push({ k: d.fai.k, r });
  return d;
}
// un suo paziente, 7: un laboratorio in attesa e una RX in attesa, visti nella lista; poi la lista dice: laboratorio
// pronto (erogata) e la RX refertata (l'icona sparita, un referto nuovo)
function arriva(P) {
  const io = P.F.segImpronta("ROSSI MARIO SENIOR");
  const v0 = { rich: { 880011: { t: "lab", st: "att", nomi: ["0-297 NT PRO-BNP (2040)"] }, 880018: { t: "img", st: "att", nomi: ["69-28 RX TORACE (A701)"] } }, ref: {}, med: "ROSSI MARIO SENIOR" };
  P.F.scriviStato("7", (s) => ({ ...s, letto: P.ora() - 30 * MIN, seg: P.F.segAvvista(null, v0, P.ora() - 40 * MIN, "lista").seg }));
  const v1 = { rich: { 880011: { t: "lab", st: "ris", nomi: ["0-297 NT PRO-BNP (2040)"] } }, ref: { R1: { s: "HL7RIS", b: "ref" } }, med: "ROSSI MARIO SENIOR" };
  P.F.scriviStato("7", (s) => ({ ...s, seg: P.F.segAvvista(s.seg, v1, P.ora(), "lista").seg }));
  // la pagina del paziente com'è adesso, nel gestionale: una finestra Risultati (A1), il referto della RX (R1)
  P.pagine.set(URL_P("7"), { ep: "7", firma: "F2", rich: { 880011: { t: "lab", st: "ris" }, 880018: { t: "img", st: "ref" } },
    esiti: [{ kind: "valori", id: "A1", url: URL_R("A1"), tipo: "lab", when: "13/12/26 09:20", ts: 1, label: "NT PRO-BNP", exams: ["NT PRO-BNP"] }, { kind: "referto", id: "R1", url: URL_F("R1"), tipo: "rx", sistema: "HL7RIS", label: "RX TORACE" }] });
  P.pagine.set(URL_R("A1"), { tipo: "other", rows: [{ nome: "NT-PROBNP", valore: "180", stato: "" }] });
  return io;
}

console.log("\nsegue-letture (a) · un arrivo: esattamente tre richieste, e aprendolo nessuna");
{
  const P = pc(), x = { sw: {}, fatte: [] };
  arriva(P);
  const r0 = P.F.segueRiassunto(P.ora());
  check(r0.mappato && r0.miei.length === 1 && r0.miei[0].arr === P.ora(), "il suo paziente, con un arrivo che nessuno ha ancora letto");
  for (let i = 0; i < 12; i++) { await giro(x, P); P.avanti(70e3); }
  check(JSON.stringify(x.fatte.map((f) => f.k)) === JSON.stringify(["paziente", "ris", "ref"]), `le letture: ${x.fatte.map((f) => f.k).join(" → ")}`);
  check(P.richieste.length === 3 && P.richieste[0] === URL_P("7") && P.richieste[1] === URL_R("A1") && P.richieste[2] === URL_F("R1"),
    "tre GET in tutto: la sua pagina, la finestra Risultati che mancava, il referto nuovo — solo indirizzi della pagina");
  check(x.fatte.every((f) => f.r.ok && f.r.req === 1), "una richiesta ciascuna, tutte riuscite");
  check(P.F.serveLab("7", "F2", true, false) === false, "il laboratorio è letto con la firma della pagina (labLetto): nessuno lo rilegge da sé");
  check(P.salvati.has("R1") && P.archivio.includes("cf:imp7"), "il referto salvato su questo PC, i valori nella scheda clinica del paziente");
  check(P.archivio.some((t) => t && t.meta && t.meta.when === "13/12/26 09:20" && t.meta.id === "A1"), "con la data e il nome del prelievo che dava la pagina (la sua colonna nella tabella)");
  // lui apre il paziente: la sua pagina È la lettura del diario (la sua navigazione, non nostra)
  P.avanti(5 * MIN);
  P.F.leggiStatoPagina("7", P.pagine.get(URL_P("7")));
  const apre = P.letturaApertura({ serve: P.F.serveLab("7", "F2", true, false), labInPagina: true, conPortale: true, lettoMai: false, copiaValori: true, nuoviDopo: 0, riprova: true, firma: "F2", ora: P.ora() });
  check(!apre.leggi && apre.codice === "niente", `la Tabella all'apertura: «${apre.codice}» — niente da leggere`);
  const referti = [{ id: "R1" }].filter((e) => !P.salvati.has(e.id));
  check(!referti.length, "i referti da prendere all'apertura (quelli non salvati): nessuno");
  const prima = P.richieste.length;
  for (let i = 0; i < 6; i++) { await giro(x, P); P.avanti(70e3); }
  check(P.richieste.length === prima, "e dopo l'apertura il service worker non chiede più niente: zero richieste");
}

console.log("\nsegue-letture (b) · la finestra a metà: 6 minuti, poi ogni 8, e quando smette");
{
  // il giro dei parziali su un paziente: quante letture e quando, con `valori(n)` i valori della n-esima lettura
  async function parziale(valori, { refLabDopo = 0, max = 90 } = {}) {
    const P = pc(), x = { sw: {}, fatte: [] };
    arriva(P);
    P.pagine.get(URL_P("7")).esiti = [{ kind: "valori", id: "A1", url: URL_R("A1"), tipo: "lab" }];
    let n = 0;
    const quando = [];
    const t0 = P.ora();
    for (let s = 0; s < max * 60; s += 20) {
      // la finestra, com'è adesso
      P.pagine.set(URL_R("A1"), { tipo: "other", rows: valori(n) });
      if (refLabDopo && P.ora() - t0 >= refLabDopo) P.F.scriviStato("7", (st) => ({ ...st, seg: P.F.segAvvista(st.seg, { rich: {}, ref: { L1: { s: "HL7LIS", b: "ref" } } }, P.ora(), "lista").seg }));
      const prima = P.richieste.length;
      await giro(x, P);
      if (P.richieste.length > prima && P.richieste.at(-1) === URL_R("A1")) { n++; quando.push(Math.round((P.ora() - t0) / MIN)); }
      P.avanti(20e3);
    }
    return { quando, P };
  }
  const meta = (n) => [{ nome: "TROPONINA", valore: String(10 + n), stato: "" }, { nome: "CREATININA", valore: "", stato: "parziale" }];
  const a = await parziale(meta, { max: 60 });
  const salti = a.quando.slice(1).map((v, i) => v - a.quando[i]);
  check(a.quando.length >= 4 && salti[0] >= 6 && salti[0] <= 7 && salti.slice(1).every((g) => g >= 8 && g <= 9), `a metà, cambiando ogni volta: dopo 6 minuti, poi ogni 8 (${a.quando.join(", ")} minuti)`);
  check(Math.max(...a.quando) - a.quando[0] <= 45, "e mai oltre 45 minuti dalla prima lettura a metà");
  const completa = await parziale((n) => (n >= 2 ? [{ nome: "TROPONINA", valore: "12", stato: "" }, { nome: "CREATININA", valore: "0,9", stato: "" }] : meta(n)), { max: 60 });
  check(completa.quando.length === 3, `completa alla terza lettura: basta (${completa.quando.join(", ")})`);
  const ferma = await parziale(() => meta(0), { max: 60 });
  check(ferma.quando.length === 3, `uguale a se stessa: la prima, poi due letture uguali, e basta (${ferma.quando.join(", ")})`);
  const ref = await parziale(meta, { refLabDopo: 10 * MIN, max: 60 });
  check(ref.quando.length === 2, `arriva il referto del laboratorio (referto.gif): basta (${ref.quando.join(", ")})`);
}

console.log("\nsegue-letture (c) · le letture degli altri contano: niente due volte");
{
  // lui apre la pagina prima di noi (o il telefono la legge): niente pagina da sé
  const P = pc(), x = { sw: {}, fatte: [] };
  arriva(P);
  P.avanti(10e3);
  P.F.leggiStatoPagina("7", P.pagine.get(URL_P("7")));
  check(P.F.segueRiassunto(P.ora()).miei[0].arr === 0, "la pagina letta dopo l'arrivo (da lui, dal telefono): l'arrivo è letto");
  await giro(x, P);
  check(!P.richieste.length, "nessuna pagina da sé");
  // la finestra letta dall'apertura (o da ↻ Rileggi: 52, leggiPrelievo) prima del nostro passo
  const Q = pc(), y = { sw: {}, fatte: [] };
  arriva(Q);
  await giro(y, Q);                 // la pagina (1)
  Q.avanti(30e3);
  Q.F.segRisLetto("7", "A1", [{ nome: "NT-PROBNP", valore: "180" }], URL_R("A1"));   // l'apertura l'ha letta
  for (let i = 0; i < 6; i++) { Q.avanti(70e3); await giro(y, Q); }
  check(Q.richieste.filter((u) => u === URL_R("A1")).length === 0 && y.fatte.some((f) => f.k === "ris" && f.r.saltato && f.r.req === 0),
    "la finestra già letta da un'altra parte: saltata, nessuna richiesta");
  // i valori letti dal portale all'apertura (labLetto con la firma della pagina): nessuna finestra da leggere
  const R = pc(), z = { sw: {}, fatte: [] };
  arriva(R);
  R.F.labLetto("7", "F2");
  await giro(z, R);
  check(R.richieste.length === 1 && !(z.sw.passi && z.sw.passi["7"] || []).some((p) => p.k === "ris"), "valori già letti con questa firma (il portale, ↻ Rileggi): la pagina, e nessuna finestra Risultati");
  // il referto già salvato (un tocco, il telefono): nessun PDF
  const Q2 = pc(), w = { sw: {}, fatte: [] };
  arriva(Q2);
  Q2.salvati.add("R1");
  for (let i = 0; i < 6; i++) { await giro(w, Q2); Q2.avanti(70e3); }
  check(!Q2.richieste.includes(URL_F("R1")), "il referto già salvato: nessun PDF");
  // una pagina di un altro episodio: quel paziente fuori, una riga nel registro degli errori
  const E = pc(), e = { sw: {}, fatte: [] };
  arriva(E);
  E.pagine.get(URL_P("7")).ep = "8";
  await giro(e, E);
  check(e.fatte[0].r.altro && e.sw.esclusi["7"], "la pagina che arriva è di un altro episodio: niente scritto, il paziente tolto per il turno");
  for (let i = 0; i < 4; i++) { E.avanti(70e3); await giro(e, E); }
  check(E.richieste.length === 1, "e non si riprova");
}

console.log("\nsegue-letture (d) · ↻ Rileggi legge sempre, fuori dal tetto");
{
  const P50 = leggi("src/core/50-panel-referti.js"), P52 = leggi("src/core/52-panel-eo-esami.js");
  const rileggi = taglia(P52, "    async reloadTuttiValori(", "    // Values ready before he asks");
  const prelievo = taglia(P52, "    async leggiPrelievo(", "    // Aprire un paziente NON legge niente.");
  check(/fetchDoc\(e\.url/.test(prelievo) && !/segue(Esegui|Decidi|Riassunto)|Segue\./.test(rileggi + prelievo), "la sua strada (reloadTuttiValori → leggiPrelievo → fetchDoc) non chiede il permesso al tetto");
  check(/segRisLetto\(this\.episodeId, e\.id, rows, e\.url, risMeta\(e\)\)/.test(prelievo), "…e lascia il segno che vale per tutti: «Aggiorna da solo» non la rilegge");
  check(!/segue/i.test(taglia(P50, "    async caricaValori(", "    async leggiValori(")), "caricaValori (↻ Rileggi, ⭳ Carica i valori) come prima");
  // anche con le 30 letture dell'ora già fatte: il segno di ↻ c'è, e il tetto riguarda solo le letture da sé
  const P = pc();
  arriva(P);
  const pieno = { storia: Array.from({ length: 30 }, (_, i) => P.ora() - (i + 1) * 100e3) };
  const d = SW.decidi({ acceso: true, schede: 1, input: P.ora(), ...pieno, ...P.F.segueRiassunto(P.ora()) }, P.ora());
  P.F.segRisLetto("7", "A1", [{ nome: "X", valore: "1" }], URL_R("A1"));
  check(!d.fai && /30 richieste/.test(d.perche) && P.F.statoDi("7").seg.ris.A1, "30 richieste da sé nell'ultima ora: da sé niente, ma ↻ ha letto e segnato");
  const C = SW.C;
  check(C.GAP === 60e3 && C.JITTER === 15e3 && C.MAX_ORA === 30, "(il tetto: 60 s + 0–15 s, 30 l'ora)");
}

console.log(`\nsegue-letture: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
