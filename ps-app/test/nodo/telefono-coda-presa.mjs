#!/usr/bin/env node
/*
 * (3.99.4) La coda delle scritture nel gestionale sulla presa VERA del telefono: chiedi, chiediUna, spedisci, scaduta,
 * chiudiAttese e la coda (public/ponte/app.js, i pezzi veri), il canale cifrato vero, e il PC con extension/ponte-sw.js
 * VERO in una vm (le schede del gestionale finte, che contano ogni ordine fatto davvero).
 *   1. una scrittura partita (cifrata e messa sulla presa) che resta senza risposta quando la sessione si chiude: il PC
 *      può averla fatta — «Da controllare», MAI di nuovo «da inviare» (fino alla 3.99.3: «Sessione chiusa» senza
 *      `inviata`, e la carta tornava «Da inviare al gestionale · Invia ora»); «Chiedi al PC» dice che è fatta;
 *   2. una che la sessione chiusa ha fermato PRIMA di partire: resta in attesa e riparte da sola, niente fatto due volte;
 *   3. l'ora dell'invio (`coda.ora`) è quella in cui parte davvero: una scrittura che ha aspettato la presa 5 minuti non
 *      è fermata con «L'orologio del telefono è cambiato».
 * Nomi inventati, nessuna rete. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";
import { discoNuovo, swNuovo } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
const pezzo = (da, a) => { const i = APP.indexOf(da), j = APP.indexOf(a, i); if (i < 0 || j < i) throw new Error("non trovato: " + da); return APP.slice(i, j); };
if (!globalThis.crypto) globalThis.crypto = webcrypto;
await import(join(radice, "public/ponte/cripto.js"));
const PC = globalThis.PonteCripto;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
const finche = async (f, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await attendi(10); } return false; };
const MIN = 60e3;
const rnd = (n) => PC.b64u(PC.casuale(n));
const T = { ora: Date.now() };

// ------------------------------------------------------------------ il PC: ponte-sw.js vero, un gestionale finto
const M = { fatte: [], paz: { E1: { name: "ROSSI MARIO" } } };
const ev = { addListener() {} };
class PresaFinta { constructor() { this.readyState = 3; } send() {} close() {} addEventListener() {} }
const disco = discoNuovo();
const sw = swNuovo(disco, {
  ora: T.ora,
  chrome: () => ({
    runtime: { id: "abc", onMessage: ev, onStartup: ev, onInstalled: ev, getURL: (p) => "chrome-extension://abc/" + p, getContexts: async () => [], getManifest: () => ({ version: "3.99.4" }) },
    tabs: { query: async () => [{ id: 7, url: "https://gestionale.finto/sa4pso/x", active: true, windowId: 1 }], sendMessage: async () => null, create: async () => ({}), update: async () => ({}), get: async () => null, remove: async () => {}, onRemoved: ev, onUpdated: ev },
    windows: { getLastFocused: async () => ({ id: 1 }) }, alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: ev },
  }),
  globali: () => ({
    WebSocket: PresaFinta, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, self: {}, setInterval: () => 0, clearInterval: () => {},
    PSA_CASSA: new Map(), PONTE_HOST_FISSO: "https://ripetitore.finto", indexedDB: undefined,
    ordLeggi: async () => [], sulGestionale: () => true, leggibileOrd: () => true, corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n),
    KEY: (id) => "ref:" + id, REF_TTL: 6e5, stampaScelte: async () => ({ etichette: "Zebra" }), DA_CONTROLLARE: "Da controllare", NON_PARTITA: "Non partita", GUARDA: "guarda sul PC",
  }),
});
for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "ponte-sw.js"]) sw.carica("extension/" + f);
sw.ctx.__M = M;
sw.ev(`Date.now = () => __ora;
  globalThis.ponteSuScheda = async (cmd, a) => {
    if (cmd !== "ordina") return { ok: false, errore: "Comando sconosciuto" };
    if (!__M.paz[a.ep]) return { ok: false, errore: "Questo paziente non è più nell'elenco del PC" };
    __M.fatte.push("ordina " + a.id);
    return { ok: true, dati: { ordini: [{ id: a.id + "l", ep: a.ep, titolo: "Parte", tono: "run", fine: false }] } };
  };
  globalThis.ponteOrdiniMemo = async () => __M.fatte.map((f) => ({ id: f.slice(7) + "l", ep: "E1" }));`);

// ------------------------------------------------------------------ la presa: il canale vero, un ripetitore qui
const R = { su: true, muto: false, inviati: [] };
let tel = null, nId = 0;
async function sessione() {
  const K = PC.casuale(32), nTel = PC.casuale(16), nPc = PC.casuale(16), k = await PC.chiaveDa(K);
  tel = PC.canaleTel(await PC.chiaviSessione(k, nTel, nPc));
  sw.ctx.__k = k; sw.ctx.__nTel = nTel; sw.ctx.__nPc = nPc;
  await sw.ev(`(async () => {
    await ponteCaricato;
    const canale = PonteCripto.canalePc(await PonteCripto.chiaviSessione(__k, __nTel, __nPc));
    const cifra = canale.cifra.bind(canale);
    canale.cifra = async (o) => { (globalThis.__fuori = globalThis.__fuori || []).push(o); return cifra(o); };
    pt.coppia = { id: "c1", usata: true, nTel: "x" };
    pt.sessione = { canale, dal: Date.now(), ultimo: Date.now(), n: 0, nTel: "x", nPc: "y" };
    pt.presa.manda = async () => true;
  })()`);
  return tel;
}

// ------------------------------------------------------------------ il telefono: i pezzi veri
const SORG = pezzo("  const DISCO_K = ", "  async function discoScrivi")
  + pezzo("  function scritturaInVolo() {", "  // Passa a un altro PC della lista")
  + pezzo("  const errDa = ", "  // Un comando al PC.")
  + pezzo("  const OCCUPATO_MS", "  function scrivi(cmd")
  + pezzo("  // --------------------------------- la coda delle modifiche proprie", "  // ---- fine coda");
const ESPORTA = ["gMetti", "gInvia", "gChiedi", "gStato", "gCarteDi", "chiudiAttese", "rimanda", "oraMisurata", "chiedi"];
const cassaM = new Map();
const X = { avvisi: [] };
const S = { pcs: [{ id: "pcA", nome: "Box 3", ver: "3.99.4" }], coppia: null, canale: null, fase: "pronta", pari: true, scarto: 0, azioni: [], id: 0,
  mappa: null, mappaPc: null, mappaVista: null, azMemo: "", pazienti: [{ ep: "E1", nome: "ROSSI MARIO", breve: "ROSSI M." }], daCopia: 0,
  triage: null, codaFoglio: false, attese: new Map(), coda: new Map(), ordini: new Map(), cbozze: new Map(), cstato: new Map(), acc: new Map(), terArea: new Map() };
// manda(f): il messaggio cifrato sulla presa — al PC, che risponde; la risposta torna come fa l'app (onmessage: d.re)
const W = {
  S, P: PC, esc, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, senzaCassa: false, crypto: webcrypto, TEMPO: 30e3, TARDI_MAX: 10 * MIN,
  document: { visibilityState: "visible" }, setInterval: () => 0, Date: { now: () => T.ora },
  setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 50)), clearTimeout,
  cassaLeggi: async (id) => (cassaM.has(id) ? cassaM.get(id) : null), cassaScrivi: async (id, v) => { cassaM.set(id, v); }, cassaTogli: async (id) => { cassaM.delete(id); },
  cassaFai: async (modo, fn) => { const r = fn({ getAllKeys: () => ({ result: [...cassaM.keys()] }) }); return r ? r.result : undefined; },
  render: () => {}, avviso: (t, tono) => X.avvisi.push([t, tono]), riapri: () => {}, rifai: () => {}, collega: () => {}, vedeDati: () => true,
  pronto: () => R.su && !!S.canale && S.pari === true, inLinea: () => R.su,
  nomePc: (p) => (p && p.nome) || "PC", paziente: (ep) => (S.pazienti || []).find((p) => p.ep === ep) || null,
  cognome: (p) => String(p.breve || p.nome || "").replace(/\s[A-Z]\.$/, ""), alle: (t) => `alle ${new Date(t).toTimeString().slice(0, 5)}`,
  aggiornaRiga: () => {}, aggiornaLista: async () => {}, aggiornaOrdini: () => {}, ordineVisto: (o) => S.ordini.set(o.id, o), terapieDalPc: () => {}, caricaTerapie: () => {},
  cartellaDalPc: () => {}, terAreaMetti: () => {}, nonSo: (cosa) => `Non so se ${cosa} è andata a buon fine`, PEZZO: 3000, b64: (u) => Buffer.from(u).toString("base64"), ATTESA_STAMPA: 130e3, perRete: () => 0,
  manda: (f) => {
    R.inviati.push(f);
    (async () => {
      const prima = (sw.ev("globalThis.__fuori") || []).length;
      await sw.ev("ponteDati")(f);
      await finche(() => (sw.ev("globalThis.__fuori") || []).length > prima, 3000);
      if (R.muto) return;   // (la risposta si perde: la presa cade)
      for (const o of (sw.ev("globalThis.__fuori") || []).slice(prima)) {
        if (o.re == null) continue;
        const a = S.attese.get(o.re);
        if (!a) continue;
        S.attese.delete(o.re); clearTimeout(a.t);
        if (o.ok) a.si(o.dati); else a.no(errDa(o));
      }
    })();
    return true;
  },
};
const nomi = Object.keys(W);
const f = new Function(...nomi, SORG + `\nreturn { ${ESPORTA.join(", ")}, errDa };`)(...nomi.map((k) => W[k]));
const errDa = f.errDa;
const apri = async () => {
  await sessione();
  S.coppia = S.pcs[0]; S.canale = tel; S.fase = "pronta"; S.pari = true; S.nSessione = "s" + (++nId);
  await f.chiedi("ciao", { ora: T.ora }, 30e3, true);
  f.oraMisurata(S.nSessione);
};
const ordine = () => ({ kind: "ordina", cmd: "ordina", ep: "E1", nome: "ROSSI MARIO", tempo: 60e3, cosa: "Ordine: 1 esame — febbre", args: { ep: "E1", oid: rnd(12), esami: ["a:1"], quesito: "febbre", mio: true, nato: 0 } });
const fatte = (a) => M.fatte.filter((x) => x === "ordina tel" + a.args.oid).length;

// ================================================================== 1. partita e senza risposta, la sessione chiusa
console.log("\nuna scrittura partita, la sessione chiusa prima della risposta: «Da controllare», mai «da inviare»");
await apri();
{
  R.su = false;
  const a = f.gMetti(ordine());
  R.su = true; R.muto = true;
  f.gInvia();
  await finche(() => fatte(a) === 1, 3000);
  await attendi(30);
  check(fatte(a) === 1 && a.stato === "invio" && R.inviati.length > 0, "partita sulla presa, fatta dal PC, la risposta persa");
  f.chiudiAttese();   // (la sessione si chiude: ogni domanda che aspetta → «Sessione chiusa»)
  await finche(() => a.stato !== "invio", 2000);
  const carta = f.gCarteDi("E1").replace(/<[^>]+>/g, " ");
  check(a.stato === "dubbio" && /Da controllare/.test(carta) && /Chiedi al PC/.test(carta) && !/Invia ora|Da inviare al gestionale/.test(carta),
    `la sessione chiusa dopo che era partita: «${a.stato}» — «Da controllare» con «Chiedi al PC», niente «Invia ora»`);
  R.muto = false;
  await apri();
  await f.gChiedi(a.id);
  check(a.stato === "salvata" && fatte(a) === 1, "«Chiedi al PC»: fatta (una volta sola)");
  S.azioni.length = 0;
}

// ================================================================== 2. la sessione chiusa prima di partire
console.log("\nfermata prima di partire: «Sessione chiusa» senza «inviata» (resta da inviare: si riprova da sola)");
{
  R.su = false;
  const a = f.gMetti(ordine());
  R.su = true; S.pari = false;   // (la sessione c'è, ma il PC non risponde ancora: la scrittura aspetta la presa, non parte)
  f.gInvia();
  await attendi(30);
  S.pari = true;
  // (gOffline guarda pronto(): con la presa giù gInvia non parte — la si mette in attesa a mano, come chiediUna con rq)
  const p = f.chiedi("ordina", { ...a.args, coda: { nato: a.quando, ora: T.ora } }, 60e3, false, { rq: a.id });
  S.pari = false;
  f.chiudiAttese();
  const e = await p.catch((x) => x);
  check(e && e.chiusa === true && !e.inviata && fatte(a) === 0, "chiusa prima di partire: «Sessione chiusa», senza `inviata` — niente al PC");
  S.pari = true;
  S.azioni.length = 0;
}

// ================================================================== 3. l'ora dell'invio: quando parte davvero
console.log("\nl'ora dell'invio è quella in cui parte davvero (una scrittura che ha aspettato la presa)");
{
  await apri();
  R.su = false;
  const a = f.gMetti(ordine());
  R.su = true;
  S.pari = false;   // (il PC non risponde: chiediUna con il numero aspetta la presa, il messaggio è pronto con la sua ora)
  const p = f.chiedi("ordina", { ...a.args, coda: { nato: a.quando, ora: T.ora } }, 10 * MIN, false, { rq: a.id });
  T.ora += 5 * MIN; sw.ora += 5 * MIN;   // (5 minuti dopo, la presa torna)
  S.pari = true;
  f.rimanda();
  const r = await p.then((d) => ({ ok: true, d }), (x) => x);
  check(r.ok === true && fatte(a) === 1, `partita 5 minuti dopo: il PC la fa (${r.ok ? "fatta" : r.message}) — fino alla 3.99.3 «L'orologio del telefono è cambiato»`);
  S.azioni.length = 0;
}

console.log(`\ntelefono-coda-presa: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
