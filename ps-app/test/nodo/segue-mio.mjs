#!/usr/bin/env node
/*
 * «Aggiorna da solo» (src/core/27-segue-esami.js): CHI SEI nella colonna Medico. Il codice della testata
 * («A+») non è il nome della colonna Medico («COGNOME NOME»): lo si impara dalla sua «Presa in carico» —
 * cliccata da lui in questa scheda, e la pagina dopo con una presa in carico nuova in cima —, o lo si sceglie a
 * mano (⋯: «Chi sei nella colonna Medico?»), e «Non sono io» lo toglie. Per codice: un altro utente non è
 * mappato, e allora niente parte (extension/segue-sw.js, decidi). Le funzioni VERE, uno stato inventato.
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
const MIN = 60e3;
const S27 = leggi("src/core/27-segue-esami.js");
await import(join(root, "extension/segue-sw.js"));
const SW = globalThis.Segue;

// ---- un PC: la memoria del gestionale (localStorage), una scheda (sessionStorage), l'orologio, le funzioni vere
function pc() {
  const mem = {}, tab = {};
  let ora = Date.UTC(2026, 11, 13, 9, 0);
  const magazzino = (m) => ({ get: (k, d) => (k in m ? JSON.parse(m[k]) : d), set: (k, v) => { m[k] = JSON.stringify(v); return true; }, del: (k) => { delete m[k]; } });
  const store = magazzino(mem), tabStore = magazzino(tab);
  const D = class extends Date { static now() { return ora; } };
  const S26 = leggi("src/core/26-stato-esami-vitali.js");
  const MEM = taglia(S26, "  function statoTutti()", "  // La pagina del paziente letta adesso.");
  const corpo = S27.replace(/^\/\/@.*\n/gm, "");
  const pazienti = [];
  const ascolta = {};
  // la pagina «di adesso»: un oggetto che risponde alle sole domande che il codice fa
  let pagina = { ep: "", lista: false, mvpg: "", prese: [], op: "M123" };
  // (la testata: «Sei connesso come Utente Medico: <codice>», letta come nel browser — un TreeWalker sui testi)
  const testata = () => ({ nextNode: (() => { let n = 0; return () => (n++ ? null : { nodeValue: `Salve! Sei connesso come Utente Medico: ${pagina.op}` }); })() });
  const doc = () => ({ body: {}, createTreeWalker: () => testata(), querySelectorAll: (sel) => (sel === 'tr[id="EPME"]' ? pagina.prese.map((p) => ({ ts: p.ts, querySelector: () => ({ value: p.nome }) })) : []) });
  const documento = { addEventListener: (t, fn) => { ascolta[t] = fn; }, querySelectorAll: (sel) => doc().querySelectorAll(sel) };
  const F = new Function("store", "tabStore", "STATO", "STATO_TTL", "PATIENTS_MAX", "Date", "tuttiPazienti", "findEpisodeId", "eListaArea", "mvpgDi",
    "istanteRiga", "hasExt", "ask", "document", "location", "PANNELLO", "NodeFilter", "now", "segnaErrore", "nomeEsame", "minDa", "hhmm", "esc", "attesaTesto",
    MEM + corpo + `
return { segImparaPresa, segScriviChi, segNomeMio, segueRiassunto, segueQui, seguePresaAscolta, segAvvista, segImpronta, segMio, setOp: (x) => { SEG_OP = x; }, op: () => SEG_OP };`)(
    store, tabStore, "stato.v1", 24 * 3600e3, 150, D, () => pazienti, () => pagina.ep, () => pagina.lista, () => pagina.mvpg,
    (tr) => ({ ts: tr.ts }), () => true, async () => ({ ok: true }), documento, { href: "https://g.invalid/x" }, null, { SHOW_TEXT: 4 }, () => "", () => {},
    (s) => s, () => 0, () => "", (s) => s, () => "");
  return { F, store, tabStore, pazienti, ascolta, avanti: (ms) => { ora += ms; }, ora: () => ora,
    pagina: (p) => { pagina = { ep: "", lista: false, mvpg: "", prese: [], op: "M123", ...p }; }, doc };
}
const PRESA = (op, ep, ts) => ({ ep, ts, op, n: 1, ultimo: Date.UTC(2026, 11, 13, 7, 0) });

console.log("\nsegue-mio (a) · la presa in carico, pura");
{
  const { F } = pc();
  const t = Date.UTC(2026, 11, 13, 9, 0), vecchia = { ts: Date.UTC(2026, 11, 13, 7, 0), nome: "BIANCHI LUCA" };
  const nuova = { ts: Date.UTC(2026, 11, 13, 9, 1), nome: "Rossi  Mario" };
  const pag = (x) => ({ ep: "700003", op: "M123", prese: [vecchia, nuova], ...x });
  check(F.segImparaPresa(PRESA("M123", "700003", t), pag(), t + 2 * MIN) === "ROSSI MARIO", "lo stesso episodio e codice, una presa nuova in cima: il suo NOMINATIVO, normalizzato");
  check(F.segImparaPresa(PRESA("M123", "700003", t), pag({ ep: "700004" }), t + 2 * MIN) === "", "un altro episodio: niente");
  check(F.segImparaPresa(PRESA("M123", "700003", t), pag({ op: "Z9" }), t + 2 * MIN) === "", "un altro codice nella testata: niente");
  check(F.segImparaPresa(PRESA("M123", "700003", t), pag(), t + 11 * MIN) === "", "più di 10 minuti dopo il clic: niente");
  check(F.segImparaPresa(PRESA("M123", "700003", t), pag({ prese: [vecchia] }), t + 2 * MIN) === "", "nessuna presa in carico nuova (il conto è quello di prima): niente");
  check(F.segImparaPresa({ ...PRESA("M123", "700003", t), n: 1, ultimo: nuova.ts }, pag({ prese: [vecchia, { ...vecchia }] }), t + 2 * MIN) === "", "una riga in più ma non più nuova dell'ultima: niente");
  check(F.segImparaPresa(PRESA("M123", "700003", t), pag({ prese: [vecchia, { ...nuova, nome: "MARIO" }] }), t + 2 * MIN) === ""
    && F.segImparaPresa(PRESA("M123", "700003", t), pag({ prese: [vecchia, { ...nuova, nome: "A B C D E" }] }), t + 2 * MIN) === "",
    "un nome di una parola, o di cinque: non è «COGNOME NOME»");
  check(F.segImparaPresa(null, pag(), t) === "", "senza il clic: niente, mai per somiglianza di nomi");
}

console.log("\nsegue-mio (b) · il giro vero: il clic in questa scheda, la pagina dopo");
{
  const x = pc();
  x.pazienti.push({ ep: "700003", url: "https://g.invalid/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=700003" });
  // la pagina del paziente, prima della presa in carico: una presa vecchia, di un altro
  const vecchia = { ts: Date.UTC(2026, 11, 13, 7, 0), nome: "BIANCHI LUCA" };
  x.pagina({ ep: "700003", prese: [vecchia] });
  x.F.setOp("M123");
  x.F.seguePresaAscolta();
  const pulsante = { closest: (s) => (/PresaCarico/.test(s) ? {} : null) };
  // (un clic non vero — uno script — non conta)
  const docQui = x.doc();
  x.ascolta.click({ isTrusted: false, target: pulsante });
  check(!x.tabStore.get("segue.presa.v1", null), "un clic non dell'utente (isTrusted falso): nessun segno");
  x.ascolta.click({ isTrusted: true, target: pulsante });
  const segno = x.tabStore.get("segue.presa.v1", null);
  check(segno && segno.ep === "700003" && segno.op === "M123" && segno.n === 1 && segno.ultimo === vecchia.ts, "il suo clic su «Presa Carico»: il segno (episodio, codice, quante prese e l'ultima)");
  // la pagina di mezzo (PsoEpisodioMedicoInserisci): il segno resta
  x.avanti(30e3);
  x.pagina({ ep: "", mvpg: "PsoEpisodioMedicoInserisci" });
  x.F.segueQui(docQui, "https://g.invalid/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioMedicoInserisci", "other");
  check(!!x.tabStore.get("segue.presa.v1", null) && !x.F.segNomeMio("M123"), "la pagina della presa in carico: si aspetta la pagina dopo");
  // la pagina del paziente dopo: una presa nuova in cima, col suo nome
  x.avanti(30e3);
  x.pagina({ ep: "700003", prese: [vecchia, { ts: Date.UTC(2026, 11, 13, 9, 1), nome: "ROSSI MARIO" }] });
  x.F.setOp("M123");
  x.F.segueQui(docQui, "https://g.invalid/p", "patient");
  check(x.F.segNomeMio("M123") === "ROSSI MARIO" && !x.tabStore.get("segue.presa.v1", null), "imparato: M123 → ROSSI MARIO, e il segno se ne va");
  const chi = x.store.get("segue.chi.v1", {});
  check(Object.keys(chi).join() === "M123" && chi.M123.via === "presa" && JSON.stringify(chi).replace(/"(M123|nome|ts|via|presa|ROSSI MARIO)"|[\d:,{}]/g, "") === "",
    "in memoria solo codice → nome (per operatore), da dove, quando");
  // un altro clic, ma poi una pagina di un altro paziente: niente, e il segno se ne va
  const y = pc();
  y.pagina({ ep: "700003", prese: [vecchia] }); y.F.setOp("M123"); y.F.seguePresaAscolta();
  y.ascolta.click({ isTrusted: true, target: pulsante });
  y.pagina({ ep: "700009", prese: [vecchia, { ts: Date.UTC(2026, 11, 13, 9, 1), nome: "VERDI ANNA" }] });
  y.F.segueQui(y.doc(), "https://g.invalid/p", "patient");
  check(!y.F.segNomeMio("M123") && !y.tabStore.get("segue.presa.v1", null), "la pagina dopo è di un altro paziente: niente imparato, il segno se ne va");
}

console.log("\nsegue-mio (c) · a mano, «Non sono io», e chi è «mio»");
{
  const x = pc();
  const url = (ep) => `https://g.invalid/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=${ep}`;
  for (const ep of ["1", "2", "3"]) x.pazienti.push({ ep, url: url(ep) });
  const ora = x.ora();
  // lo stato: 1 suo (la lista), 2 di un altro (la lista), 3: la lista dice un altro, la pagina più recente dice lui (presa in carico dopo)
  const st = {
    1: { agg: ora, seg: { prima: ora, medL: { h: x.F.segImpronta("ROSSI MARIO"), ts: ora }, r: { a: { t: "lab", st: "att", p: ora } } } },
    2: { agg: ora, seg: { prima: ora, medL: { h: x.F.segImpronta("BIANCHI LUCA"), ts: ora }, r: { a: { t: "lab", st: "att", p: ora } } } },
    3: { agg: ora, seg: { prima: ora, medL: { h: x.F.segImpronta("BIANCHI LUCA"), ts: ora - 5 * MIN }, medP: { h: x.F.segImpronta("rossi   mario"), ts: ora }, r: {} } },
  };
  x.store.set("stato.v1", st);
  x.F.setOp("M123");
  check(!x.F.segueRiassunto().mappato && !x.F.segueRiassunto().miei.length, "niente imparato: non mappato, nessun paziente «mio»");
  check(x.F.segScriviChi("M123", "Rossi Mario", "scelta") && x.F.segNomeMio() === "ROSSI MARIO", "scelto a mano fra i nomi della lista");
  const r = x.F.segueRiassunto();
  check(r.mappato && r.miei.map((m) => m.ep).sort().join() === "1,3", `i suoi: la colonna Medico (1) e l'ultima presa in carico più recente della lista (3) — ${r.miei.map((m) => m.ep).join(",")}`);
  check(r.miei.find((m) => m.ep === "1").pend === 1 && r.miei.every((m) => m.url === url(m.ep)), "con quello che aspettano, e l'indirizzo della sua pagina (dal gestionale)");
  check(!x.F.segMio(st[2].seg, x.F.segImpronta("ROSSI M.")) && !x.F.segMio(st[1].seg, x.F.segImpronta("MARIO ROSSI")), "«uguale» vuol dire uguale: niente iniziali, niente parole scambiate");
  x.F.segScriviChi("M123", "", "");
  check(!x.F.segNomeMio() && !x.F.segueRiassunto().mappato, "«Non sono io»: il nome se ne va, niente è più «mio»");
}

console.log("\nsegue-mio (d) · un altro utente nel gestionale: niente parte");
{
  const x = pc();
  x.pazienti.push({ ep: "1", url: "https://g.invalid/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=1" });
  const ora = x.ora();
  x.store.set("stato.v1", { 1: { agg: ora, seg: { prima: ora, arr: ora, medL: { h: x.F.segImpronta("ROSSI MARIO"), ts: ora }, r: { a: { t: "lab", st: "att", p: ora } } } } });
  x.F.setOp("M123");
  x.F.segScriviChi("M123", "ROSSI MARIO", "presa");
  const base = { acceso: true, schede: 1, input: ora, storia: [], lista: null };
  const d1 = SW.decidi({ ...base, ...x.F.segueRiassunto(ora) }, ora);
  check(d1.fai && d1.fai.k === "paziente", "M123, mappato: l'arrivo del suo paziente si legge");
  x.F.setOp("Z77");   // la testata dice un altro codice
  const r2 = x.F.segueRiassunto(ora), d2 = SW.decidi({ ...base, ...r2 }, ora);
  check(!r2.mappato && !r2.miei.length && !d2.fai && /non so chi sei/.test(d2.perche), `un altro codice, non mappato: niente («${d2.perche}»)`);
  x.F.setOp("");
  const d3 = SW.decidi({ ...base, ...x.F.segueRiassunto(ora) }, ora);
  check(!d3.fai && /non so chi è connesso/.test(d3.perche), "nessun codice nella testata: niente");
  x.F.setOp("M123");
  check(SW.decidi({ ...base, ...x.F.segueRiassunto(ora) }, ora).fai, "torna lui: riparte (la sua mappa è rimasta, per codice)");
}

console.log(`\nsegue-mio: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
