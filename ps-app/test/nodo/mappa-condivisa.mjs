#!/usr/bin/env node
/*
 * La mappa condivisa (3.99.3, stazione-sw.js «la mappa condivisa»): il service worker VERO tre volte — il PC del
 * medico, una Stampa Infermeria e un altro PC che fa da stazione — collegati col QR, sul ripetitore finto di
 * stazioni.mjs (cifrato da un capo all'altro, come sempre). Il gestionale del medico è finto ma la strada è vera:
 * ponteMappaStazione e ponteAzione di 75-ponte.js (le funzioni vere, sopra una mappa inventata); i numeri delle
 * stazioni stanno nel registro loro (stazione.mappa.aid), mai in quello del telefono. Le prove:
 *  - spenta di default: niente mandato, niente letto dal gestionale;
 *  - accesa: la stazione ha la mappa, e SOLO episodio, nome, triage, posto e la stanza;
 *  - uno spostamento sulla stazione: in coda, portato dalla risposta, fatto dal PC, l'esito col giro dopo;
 *  - lo stesso numero due volte: fatto una volta sola;
 *  - cambiato sul PC nel frattempo: «Non applicata: <motivo>», e il paziente resta dov'è sul PC;
 *  - due stazioni sullo stesso paziente: la prima vince, la seconda rifiutata col perché;
 *  - spenta, in pausa (un altro utente nel gestionale), all'ora in cui la stazione si toglie: niente più mappa;
 *  - la mappa vecchia: sulla stazione non si sposta niente; al più STA_MAPPA_CODA in coda;
 *  - dalla stazione solo `posto`: niente altro arriva a ponteAzione;
 *  - il tetto (5 ogni 20 s), il giro subito solo per esiti nuovi (niente ciclo), lo spegnimento / la revoca / l'ora
 *    di togliersi che arrivano a metà, il registro dei numeri che si pota da sé, la pausa SENZA telefono (un altro
 *    nome nella testata del gestionale), la sola lettura.
 * (npm run test:nodo)
 */
import { webcrypto } from "node:crypto";
import { discoNuovo, swNuovo, leggi, giri } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
process.on("unhandledRejection", () => {});

// ---- il ripetitore finto (come stazioni.mjs)
const ALTRO = { medico: "stazione", stazione: "medico" };
const stanze = new Map();
const stanza = (r) => { if (!stanze.has(r)) stanze.set(r, { medico: new Set(), stazione: new Set() }); return stanze.get(r); };
const avvisa = (r) => { const s = stanza(r); for (const ru of ["medico", "stazione"]) for (const w of s[ru]) setImmediate(() => w.readyState === 1 && w.onmessage?.({ data: JSON.stringify({ pari: s[ALTRO[ru]].size > 0 }) })); };
const WSdi = (chi) => class {
  constructor(url) {
    const u = new URL(url);
    Object.assign(this, { chi, r: u.searchParams.get("r"), ruolo: u.searchParams.get("ruolo"), readyState: 0, binaryType: "" });
    setImmediate(() => { if (this.readyState === 3) return; this.readyState = 1; stanza(this.r)[this.ruolo].add(this); this.onopen?.({}); avvisa(this.r); });
  }
  send(d) {
    if (this.readyState !== 1) throw new Error("chiusa");
    if (d === "ping") { setImmediate(() => this.onmessage?.({ data: "pong" })); return; }
    if (typeof d === "string") return;
    const b = new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice().buffer;
    for (const w of stanza(this.r)[ALTRO[this.ruolo]]) setImmediate(() => w.readyState === 1 && w.onmessage?.({ data: b.slice(0) }));
  }
  close() { if (this.readyState === 3) return; this.readyState = 3; stanza(this.r)[this.ruolo].delete(this); avvisa(this.r); }
};

// ---- il gestionale del medico: la mappa inventata, e le funzioni VERE di 75-ponte.js sopra
const P75 = leggi("src/core/75-ponte.js");
const da = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i + 1); if (i < 0 || j < 0) throw new Error("non trovato: " + a); return src.slice(i, j); };
const G = { posti: { "700001": "letto:obi1@ps", "700003": "letto:obi3@ps", "700106": "area:attesa@ps", "700108": "tray" }, spostamenti: 0, letture: 0 };
const PAZ = [
  { ep: "700001", name: "BIANCHI ANNA", breve: "BIANCHI A.", triage: "ARANCIONE" }, { ep: "700003", name: "VERDI LUCA", breve: "VERDI L.", triage: "AZZURRO" },
  { ep: "700106", name: "GIALLI FRANCO", breve: "GIALLI F.", triage: "ROSSO" }, { ep: "700108", name: "ROSA DARIO", breve: "ROSA D.", triage: "AZZURRO" },
];
const SALA = { letti: [{ id: "obi1", c: 0, r: 0, w: 5, h: 4, nome: "OBI 1" }, { id: "obi2", c: 5, r: 0, w: 5, h: 4, nome: "OBI 2" }, { id: "obi3", c: 10, r: 0, w: 5, h: 4, nome: "OBI 3" },
  { id: "obi4", c: 15, r: 0, w: 5, h: 4, nome: "OBI 4" }], aree: [{ id: "attesa", c: 34, r: 0, w: 6, h: 11, nome: "Sala attesa" }] };
const ponteMappe = () => ({ vista: "ps", cols: 40, rows: 24, modifica: true, mappe: [{ k: "ps", nome: "Bassa", letti: SALA.letti, aree: SALA.aree,
  posti: Object.entries(G.posti).filter(([, d]) => d !== "tray").map(([ep, d]) => { const [, tipo, id] = /^(letto|area):(.+?)@/.exec(d); return { ep, tipo, id }; }), ospiti: [] }] });
const PN = { pazModello: () => ({ info: new Map(), pazienti: PAZ }), stanzaSposta: (ep, dove) => { G.spostamenti++; if (dove === "tray") G.posti[ep] = "tray"; else G.posti[ep] = dove; } };
const gest = new Function("ponteMappe", "pannelloPonte", "pontePazienti", "triageOspiti", "TRIAGE_COLORI", "pontePaziente", "dfDi", "dfAperte", "PROM_MAX",
  `${da(P75, "  function ponteMappaStazione()", "  // (3.97.1) La coda del telefono")}\n${da(P75, "  const ponteDove = ", "    const riga = () => pontePazienti()")}\n  }\n  return { ponteMappaStazione, ponteAzione };`)(
  ponteMappe, () => PN,
  // (pontePazienti dà anche quello che il telefono vuole: età, nota, «Da fare», allergie — alla stazione non deve arrivare)
  () => PAZ.map((p) => ({ ep: p.ep, nome: p.name, breve: p.breve, triage: p.triage, eta: 77, nota: "nota segreta", df: [{ id: "x", testo: "da fare" }], allergie: { k: "ros", t: "Allergie: penicillina" }, prec: false })),
  () => [], ["ROSSO", "ARANCIONE", "AZZURRO", "VERDE", "BIANCO"], (ep) => { const p = PAZ.find((x) => x.ep === ep); return p ? { ...p, arch: false } : null; }, () => [], () => [], 5);
const azioni = [];
const ponteSuScheda = async (cmd, args) => {
  if (cmd === "mappaStazione") { G.letture++; return JSON.parse(JSON.stringify({ ok: true, dati: gest.ponteMappaStazione() })); }
  if (cmd === "azione") { azioni.push(JSON.parse(JSON.stringify(args))); return JSON.parse(JSON.stringify(gest.ponteAzione(PN, args))); }
  return { ok: false, errore: "comando inatteso " + cmd };
};

const ev = { addListener() {} };
function pc(chi, { solo = false, medico = false, disco = null, cassa = new Map() } = {}) {
  const sw = swNuovo(disco || discoNuovo(), {
    // (la cassa: le chiavi, come l'IndexedDB vero — un service worker ripartito la ritrova)
    chrome: () => ({
      runtime: { id: "abc", onMessage: ev, onStartup: ev, onInstalled: ev, getURL: (p) => "chrome-extension://abc/" + p, getManifest: () => ({ version: "3.99.3" }), getContexts: async () => [], getPlatformInfo: async () => ({}) },
      tabs: { query: async () => [], create: async () => ({}) }, alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: ev },
      action: { onClicked: ev, setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    }),
    globali: () => ({
      WebSocket: WSdi(chi), crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, setInterval: () => 0, clearInterval: () => {},
      self: solo ? { PSA_SOLO_STAZIONE: true, PSA_INFERMERIA: true } : {}, PSA_CASSA: cassa, PONTE_HOST_FISSO: "", indexedDB: undefined,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), ospite: async () => ({ ok: true }),
      stampaPdf: async () => ({ ok: true, esito: "stampato", stampante: "x", copie: 1 }), ruotaDi: () => "auto", altaDi: () => "", STAMPA_PDF_MAX: 15e6,
      psaGestionale: async () => true, ponteIndirizzo: async () => "https://ripetitore.finto",
      ...(medico ? { ponteSuScheda, ponteSolaLettura: () => !!globalThis.__sola } : {}),
    }),
  });
  sw.codice("{ const n = Date.now; Date.now = () => n() + (globalThis.__salto || 0); }");
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "stazione-sw.js"]) sw.carica("extension/" + f);
  sw.cassa = cassa;
  return sw;
}
async function collega(medico, stazione, nome) {
  await stazione.ev("staCaricato");
  await stazione.ev(`chrome.storage.local.set({ "stazione.nome": ${JSON.stringify(nome)}, stampa: { etichette: "E", a4: "A" } })`);
  await stazione.ev("stzOfferta()");
  const testo = stazione.ev("`${PonteCripto.b64u(stz.offerta.pub)}.${PonteCripto.b64u(stz.offerta.s)}.${stz.offerta.scade}`");
  return medico.ev("stazioneCollega")({ sta: testo, nome });
}
const mappaSu = async (s) => (await s.ev(`chrome.storage.session.get("stazione.mappa")`))["stazione.mappa"];
const sposta = (s, ep, dove) => s.ev("stzMappaSposta")({ ep, dove });
const giro = async (m) => { await m.ev("stmMappaGiro(true)"); await giri(40); await new Promise((r) => setTimeout(r, 30)); await m.ev("stmMappaGiro()"); await giri(20); };

const medico = pc("medico", { medico: true });
await medico.ev("staCaricato");
const inf = pc("inf", { solo: true }), sala = pc("sala");
const rA = await collega(medico, inf, "Infermeria"), rB = await collega(medico, sala, "Sala");
const [idA, idB] = medico.ev("stmAttive()").map((c) => c.id);
await giri(40);
check(rA.ok && rB.ok && idA && idB, "due stazioni collegate col QR");

// chi è nel gestionale sul PC del medico (la testata delle sue pagine: ponte.operatore)
const operatore = (nome) => medico.ev(`chrome.storage.session.set({ "ponte.operatore": { nome: ${JSON.stringify(nome)}, ts: Date.now() } })`);

console.log("\nspenta di default");
await giro(medico);
check(!(await mappaSu(inf)) && !(await mappaSu(sala)) && G.letture === 0, "niente mappa sulle stazioni, e il gestionale non è stato nemmeno letto");
check(medico.ev(`stmScriviStato(), stmAttive().every((c) => c.mappa !== true)`), "nelle coppie: `mappa` non c'è (spenta)");

console.log("\naccesa per Infermeria: la mappa, e nient'altro");
const senzaChi = await medico.ev("stazioneMappa")(idA, true);
check(!senzaChi.ok && /Non so chi è nel gestionale/.test(senzaChi.why), "senza sapere chi è nel gestionale, la mappa non si accende");
await operatore("Dott. Medico Uno");
const acc = await medico.ev("stazioneMappa")(idA, true);
await giro(medico);
let M = await mappaSu(inf);
check(acc.ok && M && M.m && !(await mappaSu(sala)), "la mappa arriva a Infermeria (accesa), non a Sala (spenta)");
check(JSON.stringify(Object.keys(M.m).sort()) === '["cols","mappe","pazienti","rows"]', `la mappa: solo cols, rows, mappe, pazienti (${Object.keys(M.m).join(", ")})`);
check(M.m.pazienti.every((p) => JSON.stringify(Object.keys(p).sort()) === '["dove","ep","nome","triage"]'), "ogni paziente: solo episodio, nome, triage e posto");
check(M.m.mappe.every((x) => JSON.stringify(Object.keys(x).sort()) === '["aree","k","letti","nome"]'), "ogni mappa: solo il nome, i letti e le aree");
const testo = JSON.stringify(M);
check(!/nota segreta|penicillina|da fare|"eta"|ANNA|LUCA/.test(testo), "né note, né «Da fare», né allergie, né età, né il nome intero: il nome come lo mostra la mappa");
check(M.m.pazienti.find((p) => p.ep === "700001").nome === "BIANCHI A." && M.m.pazienti.find((p) => p.ep === "700108").dove === "tray", "il nome della mappa («BIANCHI A.»), il posto («tray»: senza posto)");
{
  const sporca = medico.ev("staMappaPulita")({ cols: 40, rows: 24, segreto: 1, mappe: [{ k: "ps", nome: "B", letti: [{ id: "a", c: 1, r: 1, w: 5, h: 4, nome: "L", paziente: "X" }], aree: [], posti: [1] }],
    pazienti: [{ ep: "1", nome: "N", triage: "ROSSO", dove: "tray", eta: 3, nota: "n", esami: ["K"] }] });
  check(JSON.stringify(sporca) === JSON.stringify({ cols: 40, rows: 24, mappe: [{ k: "ps", nome: "B", letti: [{ id: "a", c: 1, r: 1, w: 5, h: 4, nome: "L" }], aree: [] }], pazienti: [{ ep: "1", nome: "N", triage: "ROSSO", dove: "tray" }] }),
    "staMappaPulita: ogni campo in più cade (anche sulla stazione, all'arrivo)");
}

console.log("\nuno spostamento dalla stazione");
let r = await sposta(inf, "700108", "letto:obi2@ps");
M = await mappaSu(inf);
check(r.ok && M.coda.length === 1 && M.coda[0].ep === "700108" && M.coda[0].base.dove === "tray", "in coda sulla stazione (si vede subito), con quello che la stazione vedeva (base: tray)");
await giro(medico);
M = await mappaSu(inf);
check(G.posti["700108"] === "letto:obi2@ps" && G.spostamenti === 1, "il PC del medico l'ha fatto, una volta (ponteAzione)");
check(M.coda.length === 0 && !M.rifiuti.length && M.m.pazienti.find((p) => p.ep === "700108").dove === "letto:obi2@ps", "l'esito è tornato col giro dopo: la coda è vuota, la mappa dice OBI 2");
check(azioni.length === 1 && azioni[0].tipo === "posto" && /^st/.test(azioni[0].aid) && !("coda" in azioni[0]), "a ponteAzione solo `posto`, col numero della stazione");
check(!medico.ev("typeof PONTE_AZ !== 'undefined'") && !!(await medico.ev(`chrome.storage.session.get("stazione.mappa.aid")`))["stazione.mappa.aid"][azioni[0].aid]
  && !(await medico.ev(`chrome.storage.local.get("ponte.azioni")`))["ponte.azioni"], "il numero sta nel registro delle stazioni, non in quello del telefono");

console.log("\nlo stesso numero due volte (la risposta persa): fatto una volta sola, e niente giro subito");
{
  const aid = azioni[0].aid, x = medico.ev("stmDi")(idA);
  const e = await medico.ev("stmMappaFai")(x, { aid, ep: "700108", dove: "letto:obi2@ps", base: { dove: "tray" }, eta: 1000 });
  check(e.ok && e.rivisto && G.spostamenti === 1 && azioni.length === 1, "rifatto con lo stesso numero: l'esito di prima, niente al gestionale, niente spostato di nuovo");
  // una stazione che rimanda all'infinito lo stesso numero: nessun giro subito (niente ciclo stretto)
  await sposta(inf, "700003", "letto:obi4@ps");
  await inf.ev(`stzMappa.coda[0].aid = ${JSON.stringify(aid)}`);   // (lo stesso numero di prima, già visto)
  const l0 = G.letture;
  await medico.ev("stmMappaManda")(x, medico.ev("staMappaPulita")(gest.ponteMappaStazione()));
  await new Promise((r) => setTimeout(r, 60)); await giri(40);
  check(G.letture === l0 && azioni.length === 1, "uno spostamento già visto, rimandato: nessun giro subito, niente al gestionale");
  await inf.ev("stzMappa.coda = []"); await inf.ev("stzMappaScrivi()");
}

console.log("\ncambiato sul PC nel frattempo: rifiutato col perché");
r = await sposta(inf, "700003", "letto:obi4@ps");
G.posti["700003"] = "area:attesa@ps";   // (il medico l'ha spostato sul PC, prima del giro)
await giro(medico);
M = await mappaSu(inf);
const rif = M.rifiuti.slice(-1)[0];
check(r.ok && rif && rif.ep === "700003" && /spostato sul PC nel frattempo/.test(rif.motivo) && G.posti["700003"] === "area:attesa@ps", `«Non applicata: ${rif && rif.motivo}», e sul PC resta dov'è`);
check(M.coda.length === 0 && M.m.pazienti.find((p) => p.ep === "700003").dove === "area:attesa@ps", "sulla stazione il paziente torna dov'è davvero");

console.log("\ndue stazioni sullo stesso paziente: la prima vince");
await medico.ev("stazioneMappa")(idB, true);
await giro(medico);
const s1 = await sposta(inf, "700001", "letto:obi4@ps"), s2 = await sposta(sala, "700001", "area:attesa@ps");
await giro(medico);
const MA = await mappaSu(inf), MB = await mappaSu(sala);
const rB2 = MB.rifiuti.slice(-1)[0];
check(s1.ok && s2.ok && G.posti["700001"] === "letto:obi4@ps", "Infermeria (la prima nel giro) l'ha messo in OBI 4");
check(rB2 && rB2.ep === "700001" && /spostato sul PC nel frattempo: ora è in OBI 4/.test(rB2.motivo) && MB.coda.length === 0, `Sala: «Non applicata: ${rB2 && rB2.motivo}»`);
check(MA.coda.length === 0 && !MA.rifiuti.some((x) => x.ep === "700001"), "Infermeria: fatta, nessun rifiuto");

console.log("\nla mappa vecchia, la coda corta, solo `posto`");
{
  inf.ev("globalThis.__salto = 2 * 60e3");
  const v = await sposta(inf, "700106", "letto:obi3@ps");
  check(!v.ok && /non è aggiornata/.test(v.why), `mappa ferma da due minuti: niente spostamento («${v.why}»)`);
  inf.ev("globalThis.__salto = 0");
  await giro(medico);
  const tanti = [];
  for (const [ep, d] of [["700106", "letto:obi3@ps"], ["700003", "letto:obi1@ps"]]) tanti.push(await sposta(inf, ep, d));
  check(tanti.every((x) => x.ok), "spostamenti in coda");
  const doppio = await sposta(inf, "700106", "tray");
  check(!doppio.ok && /già uno spostamento/.test(doppio.why), "un secondo spostamento dello stesso paziente aspetta il primo");
  const coda = inf.ev("STA_MAPPA_CODA");
  check(coda === 5, "la coda: al più 5 spostamenti");
  // una risposta della stazione che porta altro (un «Da fare», un posto non valido): non arriva a ponteAzione
  const prima = azioni.length;
  const x = medico.ev("stmDi")(idA);
  const out = await medico.ev("stmMappaManda")(x, medico.ev("staMappaPulita")(gest.ponteMappaStazione()));
  await giri(20);
  check(out && azioni.slice(prima).every((a) => a.tipo === "posto" && Object.keys(a).every((k) => ["cmd", "aid", "tipo", "ep", "dove", "base", "stazione"].includes(k))), "a ponteAzione solo spostamenti, solo con i loro campi (e il nome della stazione, per il Registro)");
  check(medico.ev("staMossa")({ aid: "stAAAAAAAAAA", ep: "700001", tipo: "dfAggiungi", testo: "x", dove: "nulla" }) === null
    && JSON.stringify(Object.keys(medico.ev("staMossa")({ aid: "stAAAAAAAAAA", ep: "700001", tipo: "dfAggiungi", testo: "x", dove: "tray" })).sort()) === '["aid","base","dove","ep"]',
    "staMossa: un posto non valido cade; il tipo e il testo non passano mai");
  await giro(medico);
}

console.log("\nil tetto, e quello che arriva a metà del giro");
{
  const x = medico.ev("stmDi")(idA);
  const mossa = (i) => ({ aid: "stTETTO" + String(i).padStart(6, "0"), ep: "700106", dove: i % 2 ? "letto:obi3@ps" : "area:attesa@ps", base: {}, eta: 1000 });
  await medico.ev("x => { x.mappaBudget = []; }")(x);
  const es = [];
  for (let i = 0; i < 7; i++) es.push(await medico.ev("stmMappaFai")(x, mossa(i)));
  check(es.slice(0, 5).every((e) => !/troppi/.test(e.errore || "")) && es.slice(5).every((e) => !e.ok && /troppi spostamenti/.test(e.errore)), `al più 5 ogni 20 secondi: il sesto e il settimo rifiutati («${es[5].errore}»)`);
  await medico.ev("x => { x.mappaBudget = []; }")(x);
  await medico.ev("stmSalva")(x, { mappa: false });
  const spenta = await medico.ev("stmMappaFai")(x, mossa(20));
  await medico.ev("stmSalva")(x, { mappa: true });
  await medico.ev("stmSalva")(x, { revoca: Date.now() });
  const revocata = await medico.ev("stmMappaFai")(x, mossa(21));
  await medico.ev("stmSalva")(x, { revoca: undefined });
  await medico.ev("stmSalva")(x, { fino: Date.now() - 1000 });
  const togliendo = await medico.ev("stmMappaFai")(x, mossa(22));
  await medico.ev("stmSalva")(x, { fino: undefined });
  check([spenta, revocata, togliendo].every((e) => !e.ok && /non è più condivisa/.test(e.errore)), "spenta, scollegata o all'ora di togliersi a metà del giro: lo spostamento dopo è rifiutato");
  globalThis.__sola = true;
  const sola = await medico.ev("stmMappaFai")(x, mossa(23));
  globalThis.__sola = false;
  check(!sola.ok && /sola lettura/.test(sola.errore), "il cancello della sola lettura (come ponteRisposta)");
  // il registro dei numeri si pota da sé (al più 300)
  for (let i = 0; i < 310; i++) await medico.ev("stmAidSegna")("stPOTA" + String(i).padStart(8, "0"), { aid: "x", ok: true });
  const reg = (await medico.ev(`chrome.storage.session.get("stazione.mappa.aid")`))["stazione.mappa.aid"];
  check(Object.keys(reg).length === 300 && !reg.stPOTA00000000 && !!reg.stPOTA00000309, "il registro dei numeri delle stazioni: al più 300, i più vecchi fuori");
}

console.log("\nla pausa senza telefono: un altro nome nella testata del gestionale");
{
  await giro(medico);
  check(!!(await mappaSu(inf)).m, "col medico che l'ha accesa nel gestionale: la mappa c'è");
  await operatore("Inf. Altro Utente");
  const l = G.letture;
  await giro(medico);
  const M2 = await mappaSu(inf);
  check(M2 && !M2.m && M2.via === "pausa" && G.letture === l, "un altro utente nel gestionale (senza iPhone associato): la mappa via dalla stazione, il gestionale non letto");
  const e = await medico.ev("stmMappaFai")(medico.ev("stmDi")(idA), { aid: "stPAUSA0000001", ep: "700001", dove: "tray", base: {}, eta: 1000 });
  check(!e.ok && /pausa/.test(e.errore), "…e nessuno spostamento applicato");
  await operatore("Dott. Medico Uno");
  await giro(medico);
  check(!!(await mappaSu(inf)).m, "tornato lui: la mappa torna");
}

console.log("\nsi ferma: spenta, in pausa, all'ora in cui la stazione si toglie");
await medico.ev("stazioneMappa")(idB, false);
await giro(medico);
M = await mappaSu(sala);
check(M && !M.m && M.via === "spenta", "spenta per Sala: la stazione la toglie (`via: spenta`), resta solo la riga che lo dice");
const letturePrima = G.letture;
medico.ev(`globalThis.pt = { coppia: { pausa: { ts: Date.now(), operatore: "ALTRO" } } }`);
await giro(medico);
M = await mappaSu(inf);
check(M && !M.m && M.via === "pausa" && G.letture === letturePrima, "un altro utente nel gestionale (pausa): la mappa via dalla stazione, il gestionale non letto");
const sp = await sposta(inf, "700001", "tray");
check(!sp.ok, "in pausa la stazione non sposta niente");
medico.ev("globalThis.pt = { coppia: {} }");
await giro(medico);
check(!!(await mappaSu(inf)).m, "finita la pausa, la mappa torna");
const xA = medico.ev("stmDi")(idA);
await medico.ev("stmSalva")(xA, { fino: Date.now() - 60e3 });
const l1 = G.letture;
await giro(medico);
check(G.letture === l1 && medico.ev("stmAttive()").some((c) => c.id === idA), "all'ora che la stazione ha detto per togliersi (`fino`, un minuto fa): niente più mappa, senza aspettare il margine");
await medico.ev("stmSalva")(xA, { fino: Date.now() - 20 * 60e3 });
const l2 = G.letture;
await giro(medico);
check(G.letture === l2 && !medico.ev("stmAttive()").some((c) => c.id === idA), "passata l'ora in cui si toglie (`fino`): non è più attiva, niente mandato");

console.log("\nscollegata: la stazione toglie la mappa");
{
  await medico.ev("stazioneMappa")(idB, true);
  await giro(medico);
  check(!!(await mappaSu(sala)).m, "Sala ha la mappa");
  await sala.ev("stzScollega()");
  await giri(40);
  check(!(await mappaSu(sala)), "«Scollega» sulla stazione: la mappa se ne va da storage.session");
}

// ------------------------------------------------------------------ Fix 3.99.3
console.log("\n(Fix 3.99.3) chi ha spostato: la stazione, col suo nome — mai «iPhone»");
{
  check(azioni.length > 0 && azioni.every((a) => a.stazione === "Infermeria" || a.stazione === "Sala"), `a ponteAzione arriva il nome della stazione (${[...new Set(azioni.map((a) => a.stazione))].join(", ")})`);
  // il `fatto` vero di ponteEsegui (75-ponte.js): il Registro del PC del medico e la striscia
  const FATTO = da(P75, "    // (Fix 3.99.3) chi l'ha chiesto", '    if (cmd === "pazienti")');
  const fattoDi = (cmd, a) => {
    const PN = { righe: [], strisce: [], striscia: null, runState: null, root: { activeElement: null }, render() {}, log(x) { this.righe.push(x); }, segnala(x, o) { this.strisce.push({ ...x, ms: o && o.ms }); } };
    return { PN, fatto: new Function("cmd", "a", "PN", "now", FATTO + "\nreturn fatto;")(cmd, a, PN, () => "10:00") };
  };
  const st = fattoDi("azione", { aid: "stAAAAAAAAAAAA", tipo: "posto", ep: "700001", dove: "tray", stazione: "Sala" });
  st.fatto({ ok: true, dati: { esito: "fatta" }, registro: "posto di BIANCHI ANNA" });
  check(st.PN.righe.length === 1 && st.PN.righe[0] === "10:00  Infermeria Sala · posto di BIANCHI ANNA", `nel Registro: «${st.PN.righe[0]}»`);
  check(st.PN.strisce.length === 1 && /^Infermeria Sala: ha spostato BIANCHI ANNA$/.test(st.PN.strisce[0].testo) && st.PN.strisce[0].ms > 0, `e si vede: la striscia «${st.PN.strisce[0] && st.PN.strisce[0].testo}», per un po'`);
  const inf1 = fattoDi("azione", { aid: "stAAAAAAAAAAAA", tipo: "posto", stazione: "Infermeria 482" });
  inf1.fatto({ ok: true, dati: { esito: "fatta" }, registro: "posto di X" });
  check(inf1.PN.righe[0] === "10:00  Infermeria 482 · posto di X", "un nome che dice già «Infermeria»: non due volte");
  const tel = fattoDi("azione", { aid: "tel-123456789", tipo: "posto", stazione: "Sala" });
  tel.fatto({ ok: true, dati: { esito: "fatta" }, registro: "posto di X" });
  check(tel.PN.righe[0] === "10:00  iPhone · posto di X" && !tel.PN.strisce.length, "dal telefono (un numero non di una stazione): «iPhone», come sempre, e niente striscia");
  const gia = fattoDi("azione", { aid: "stAAAAAAAAAAAA", tipo: "posto", stazione: "Sala" });
  gia.PN.striscia = { tag: "Ordine", testo: "in corso" };
  gia.fatto({ ok: true, dati: { esito: "fatta" }, registro: "posto di X" });
  check(gia.PN.righe.length === 1 && !gia.PN.strisce.length, "una striscia già occupata (un ordine): solo il Registro, la striscia resta all'ordine");
}

console.log("\n(Fix 3.99.3) uno spostamento che aspetta troppo: tolto sulla stazione, rifiutato dal PC");
const m2 = pc("medico2", { medico: true });
await m2.ev("staCaricato");
const sC = pc("inf2", { solo: true });
await collega(m2, sC, "Corsia");
const id2 = m2.ev("stmAttive()")[0].id;
await giri(40);
await m2.ev(`chrome.storage.session.set({ "ponte.operatore": { nome: "Dott. Medico Uno", ts: Date.now() } })`);
await m2.ev("stazioneMappa")(id2, true);
await giro(m2);
{
  check(!!(await mappaSu(sC)).m, "una seconda coppia: la mappa c'è");
  const n0 = G.spostamenti;
  const r1 = await sposta(sC, "700106", "letto:obi1@ps");
  check(r1.ok && (await mappaSu(sC)).coda.length === 1, "uno spostamento in coda");
  // il PC del medico non risponde (nessun giro) per più di 2 minuti
  sC.ev("globalThis.__salto = 2 * 60e3 + 1000");
  const cambiata = await sC.ev("stzMappaControlla()");
  const M3 = await mappaSu(sC);
  const ultimo = M3.rifiuti.slice(-1)[0];
  check(cambiata && M3.coda.length === 0 && ultimo && ultimo.testo === "Spostamento non fatto: il PC del medico non rispondeva" && ultimo.scaduta, `sulla stazione: tolto dalla coda, e detto «${ultimo && ultimo.testo}»`);
  check(!M3.m && M3.via === "vecchia" && M3.ts > 0, "e senza una mappa nuova da 2 minuti: la mappa (i nomi) via da storage.session, resta solo l'ora dell'ultima (`via: vecchia`)");
  check(!/BIANCHI|VERDI|GIALLI|ROSA/.test(JSON.stringify(await sC.ev(`chrome.storage.session.get(null)`))), "nessun nome resta in storage.session della stazione");
  const vietato = await sposta(sC, "700108", "letto:obi2@ps");
  check(!vietato.ok && /non è aggiornata/.test(vietato.why), "e non si sposta niente finché non arriva una mappa nuova");
  await giro(m2);
  check(G.spostamenti === n0, "il PC del medico, tornato, non lo fa (non c'è più)");
  const M4 = await mappaSu(sC);
  check(!!M4.m && M4.via === "" && M4.m.pazienti.length > 0, "una mappa nuova: i nomi tornano");
  sC.ev("globalThis.__salto = 0");
  // il PC del medico rifiuta da sé uno spostamento più vecchio di 2 minuti (l'età la dice la stazione), o senza età
  const x2 = m2.ev("stmDi")(id2);
  const vecchio = await m2.ev("stmMappaFai")(x2, { aid: "stVECCHIO00001", ep: "700106", dove: "letto:obi1@ps", base: {}, eta: 3 * 60e3 });
  const senza = await m2.ev("stmMappaFai")(x2, { aid: "stSENZAETA0001", ep: "700106", dove: "letto:obi1@ps", base: {} });
  check(!vecchio.ok && vecchio.rifiutata && /troppo vecchio/.test(vecchio.errore) && !senza.ok && senza.rifiutata && /versione di prima: aggiornala/.test(senza.errore) && G.spostamenti === n0,
    `sul PC: fatto 3 minuti fa, o senza età (una stazione 3.99.2) — rifiutato («${vecchio.errore}» / «${senza.errore}»), niente spostato`);
  // l'età vera viaggia: fatto 90 secondi fa, entro i 2 minuti — sì
  const r2 = await sposta(sC, "700106", "letto:obi1@ps");
  const da90 = Date.now() - 90e3;
  await sC.ev(`stzMappa.coda = stzMappa.coda.map((a) => ({ ...a, ts: ${da90} }))`);
  await giro(m2);
  check(r2.ok && G.spostamenti === n0 + 1 && G.posti["700106"] === "letto:obi1@ps", "fatto 90 secondi fa: il PC lo fa (l'età, misurata dalla stazione, è sotto i 2 minuti)");
}

let m3 = null;
console.log("\n(Fix 3.99.3) «spenta» con la stazione assente: detto al contatto dopo, anche dopo un riavvio del PC");
{
  const coppie = async (m) => (await m.ev(`chrome.storage.local.get("stazione.coppie")`))["stazione.coppie"] || {};
  check((await coppie(m2))[id2].mappaSu === true, "il PC ricorda su disco che la stazione ha una sua mappa (`mappaSu`)");
  // la stazione si stacca (la sua presa chiusa); il medico spegne la mappa
  await sC.ev("stz.presa.ferma()");
  await giri(40);
  check(!m2.ev("stmDi")(id2).presa.pari, "la stazione non c'è");
  await m2.ev("stazioneMappa")(id2, false);
  await giro(m2);
  check(!!(await mappaSu(sC)).m, "spenta mentre la stazione è assente: lei non l'ha saputo (la mappa è ancora lì)");
  check((await coppie(m2))[id2].mappaSu === true, "…e il PC lo ricorda");
  // il service worker del PC riparte (la memoria va: mappaVista): resta il disco
  await m2.ev("for (const x of stm.stazioni.values()) x.presa.ferma()");
  m2.vivo = false;
  m3 = pc("medico3", { medico: true, disco: m2.disco, cassa: m2.cassa });
  await m3.ev("staCaricato");
  await m3.ev("stmAvvia()");
  await sC.ev("stzAssicura()");
  await giri(60); await new Promise((r) => setTimeout(r, 30)); await giri(40);
  check(!!m3.ev("stmDi")(id2).presa.pari, "la stazione torna, il PC (ripartito) la sente");
  await m3.ev("stmMappaGiro()"); await giri(60);
  const M5 = await mappaSu(sC);
  check(M5 && !M5.m && M5.via === "spenta", "al contatto dopo la stazione la toglie (`via: spenta`)");
  check((await coppie(m3))[id2].mappaSu === false, "e il PC lo segna come detto");
  const prima = G.letture;
  await m3.ev("stmMappaGiro()"); await giri(30);
  check(G.letture === prima, "poi niente più (né mandata, né detta di nuovo)");
}

console.log("\n(Fix 3.99.3) chi è nel gestionale è il medico di questo PC? (chiQuiSw: per la Tabella di una pagina in sola lettura)");
{
  // m3: nessun iPhone associato; la mappa condivisa è stata accesa da «Dott. Medico Uno» (mappaOp)
  const a = await m3.ev("chiQuiSw")("Dott. Medico Uno"), b = await m3.ev("chiQuiSw")("Inf. Rossi Anna");
  check(a.medico === true && a.via === "mappa condivisa" && b.medico === false, `senza iPhone: chi ha acceso la mappa è il medico (${JSON.stringify(a)}), un altro nome no (${JSON.stringify(b)})`);
  m3.ev(`globalThis.pt = { coppia: { operatore: "Dott. Altro Medico" } }`);
  const c = await m3.ev("chiQuiSw")("DOTT. ALTRO MEDICO"), d = await m3.ev("chiQuiSw")("Dott. Medico Uno");
  check(c.medico === true && c.via === "iPhone" && d.medico === false, "con un iPhone associato vale il suo operatore (lo stesso segnale della pausa), prima della mappa");
  m3.ev(`globalThis.pt = { coppia: { operatore: "Dott. Altro Medico", pausa: { ts: 1, operatore: "INF. ROSSI ANNA" } } }`);
  check((await m3.ev("chiQuiSw")("Inf. Rossi Anna")).medico === false, "l'iPhone in pausa per un altro utente: quell'altro non è il medico");
  const vuoto = pc("vuoto", { medico: true });
  await vuoto.ev("staCaricato");
  const e = await vuoto.ev("chiQuiSw")("Dott. Medico Uno"), f = await m3.ev("chiQuiSw")("");
  check(e.medico === null && f.medico === null, "mai un iPhone associato, mai una mappa accesa (o nessun nome nella testata): non si sa — null, e la pagina legge solo per sé");
}

await giri(5);
console.log(`\nmappa-condivisa: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
