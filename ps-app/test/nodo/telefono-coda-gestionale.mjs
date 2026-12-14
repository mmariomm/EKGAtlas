#!/usr/bin/env node
/*
 * La coda del telefono per le scritture nel gestionale e le stampe (3.98.5, decisione del medico): confermate col PC
 * irraggiungibile, partono DA SOLE solo se la sessione col loro PC torna entro 10 minuti dalla conferma; dopo, solo
 * con «Invia ora». Sempre col numero del tocco: il PC non le fa mai due volte.
 *   - il telefono: le funzioni VERE della coda (public/ponte/app.js, da «la coda delle modifiche proprie» a «fine
 *     coda»), con la cassa finta ma la crittografia vera, e l'orologio del telefono in mano alla prova;
 *   - un ripetitore che fa da ponte, qui: giù = «Senza rete», su = il messaggio cifrato col canale vero (cripto.js);
 *     a ogni sessione nuova il «ciao» col nostro orologio, come l'app;
 *   - il PC: extension/ponte-sw.js VERO (e etichetta-sw.js) in una vm, il suo orologio in mano alla prova; le schede
 *     del gestionale e le schede di sottofondo FINTE (un PC con pazienti, terapie, cartelle e triage inventati), che
 *     contano ogni scrittura e ogni stampa fatta davvero.
 * Per ogni genere (ordine, terapia, cartella, accettazione, ristampa, etichetta anagrafica, etichetta, stampa PDF,
 * stampa di un referto, «Stampa sul PC»): confermata senza PC → in coda e a schermo; il PC torna entro 10 minuti →
 * mandata una volta, da sola; torna dopo → niente, poi «Invia ora» → una volta; lo stesso numero due volte (nella
 * sessione, in una nuova, dopo un riavvio del service worker e di Chrome) → fatta una; il mondo cambiato → «Non
 * inviata» col perché, niente scritto; un dubbio ferma solo la fila di quel paziente; un PC per volta; il PC che
 * misura da sé i 10 minuti contro un telefono con l'orologio sbagliato; e quando il PC c'è, tutto come prima.
 * (3.99.4) La terapia a scatole: le scatole lette dal modulo (campiRigaTer, 85-terapia.js), «Conferma per …» VERO
 * (confermaFarmaco) senza PC → in coda; da sola entro 10 minuti, nel registro della terapia, «Chiedi al PC» → «già
 * fatta»; dopo 10 minuti «Invia ora»; l'area sbagliata e il pulsante «Terapia» spento → «Ferma: …», mai da sé.
 * Nomi inventati. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { discoNuovo, swNuovo, leggi } from "./chrome-finto.mjs";
import { parse, pezzi } from "./dom-modulo.mjs";
import { paginaTerapie } from "../fixtures/terapie.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
const SW = readFileSync(join(radice, "ps-app/extension/ponte-sw.js"), "utf8");
const pezzo = (da, a) => { const i = APP.indexOf(da), j = APP.indexOf(a, i); if (i < 0 || j < i) throw new Error("non trovato: " + da); return APP.slice(i, j); };
if (!globalThis.crypto) globalThis.crypto = webcrypto;
await import(join(radice, "public/ponte/cripto.js"));
const PC = globalThis.PonteCripto;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
const finche = async (f, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await attendi(10); } return false; };
const MIN = 60e3;
const rnd = (n) => PC.b64u(PC.casuale(n));

// ------------------------------------------------------------------ il PC finto: le schede, e il mondo
function mondo() {
  return {
    paz: { E1: { name: "ROSSI MARIO" }, E2: { name: "BIANCHI ANNA" }, E3: { name: "VERDI LUCA" } },
    triage: new Set(["E5"]), righe: { E1: ["101"], E2: ["201"] }, cartella: { E1: { ANAMNESI: "" }, E2: { ANAMNESI: "" } },
    login: false, fatte: [], incerto: new Set(), memo: [{ id: "telORD0000001l", ep: "E1" }],
  };
}
// la scheda del gestionale (ponteSuScheda) e quelle di sottofondo: quello che il PC farebbe davvero, contato in `fatte`
function schede(M) {
  const chi = (ep) => M.paz[ep];
  return {
    suScheda: async (cmd, a) => {
      if (M.login) return { ok: false, errore: "Gestionale da riaprire: sul PC la sessione è scaduta", sessione: true };
      if (cmd === "esiti") return { ok: true, dati: { ep: a.ep, referti: [] } };
      if (cmd === "accetta") return M.triage.has(a.ep) ? { ok: true, dati: { url: "https://gestionale.finto/t", ep: a.ep, k: "", nome: "NERI PIO", area: "Bassa" } } : { ok: false, errore: "Non accettato: non è più al Triage sul PC" };
      const p = chi(a.ep);
      if (!p) return { ok: false, errore: "Questo paziente non è più nell'elenco del PC", via: true };
      if (p.arch) return { ok: false, errore: "Dimesso sul PC: niente inviato", dimesso: true, via: true };
      if (cmd === "ordina") { M.fatte.push("ordina " + a.id); return { ok: true, dati: { ordini: [{ id: a.id + "l", ep: a.ep, titolo: "Parte", tono: "run", fine: false }] } }; }
      if (cmd === "ristampa" || cmd === "anagrafica") { M.fatte.push(cmd + " " + a.id); return { ok: true, dati: { ordini: [{ id: a.id, ep: a.ep, titolo: "Stampo", tono: "run", fine: false }] } }; }
      if (cmd === "terapiaAggiungi" || cmd === "cartellaSalva") return { ok: true, dati: { url: "https://gestionale.finto/p?" + a.ep, paziente: p.name } };
      return { ok: false, errore: "Comando sconosciuto" };
    },
    terapiaSotto: async (url, ep, paz, x) => {
      M.schedeTerapia = (M.schedeTerapia || 0) + 1;   // (ogni giro: una scheda dietro sulla Terapia)
      if (M.area) return { ok: false, area: M.area, testo: "il gestionale è su un'altra area" };
      // (il pulsante «Terapia» spento: la scheda si ferma prima di ogni clic — senzaPulsanteTer — e il service worker,
      // ponteTerapiaFatto, lo segna `spento` solo in quella fase; qui la risposta già segnata)
      if (M.spento) return { ok: false, spento: true, perche: "pulsante spento", testo: M.spento };
      if (x.voce && x.voce.campi) M.scatole = (M.scatole || []).concat([x.voce]);
      if (M.incerto.has("terapia")) { M.fatte.push("terapia? " + ep); return { ok: false, incerto: true, testo: "dopo «Conferma» non vista" }; }
      if (JSON.stringify(x.visti) !== JSON.stringify(M.righe[ep] || [])) return { ok: false, testo: "le terapie sul PC non sono più quelle viste sul telefono: rileggi" };
      M.fatte.push("terapia " + ep + " " + x.voce.descr);
      M.righe[ep] = [...(M.righe[ep] || []), String(100 + M.fatte.length)];
      return { ok: true, riga: { prog: M.righe[ep].at(-1), descr: x.voce.descr } };
    },
    cartellaSotto: async (url, ep, campi) => {
      const c = M.cartella[ep], nomi = Object.keys(campi);
      if (nomi.every((n) => c[n] === campi[n].dopo)) return { ok: true, gia: true, letta: { ep, campi: nomi.map((n) => ({ nome: n, v: c[n] })) } };
      const cambiati = nomi.filter((n) => c[n] !== campi[n].prima);
      if (cambiati.length) return { ok: false, cambiati, letta: { ep, campi: nomi.map((n) => ({ nome: n, v: c[n] })) } };
      for (const n of nomi) c[n] = campi[n].dopo;
      M.fatte.push("cartella " + ep);
      return { ok: true, letta: { ep, campi: nomi.map((n) => ({ nome: n, v: c[n] })) } };
    },
    accettaSotto: async (url, x) => { M.fatte.push("accetta " + x.ep); M.triage.delete(x.ep); return { ok: true, ep: x.ep, area: "Bassa" }; },
  };
}
// il service worker VERO di quel PC, sul suo disco; il suo orologio: sw.ora (Date.now, nella vm)
async function swDi(M, disco, ora = T.ora, vecchio = null) {
  const ev = { addListener() {} };
  class PresaFinta { constructor() { this.readyState = 3; } send() {} close() {} addEventListener() {} }
  const sch = schede(M);
  const sw = swNuovo(disco, {
    ora,
    chrome: () => ({
      runtime: { id: "abc", onMessage: ev, onStartup: ev, onInstalled: ev, getURL: (p) => "chrome-extension://abc/" + p, getContexts: async () => [], getManifest: () => ({ version: "3.98.5" }) },
      tabs: { query: async () => [{ id: 7, url: "https://gestionale.finto/sa4pso/x", active: true, windowId: 1 }], sendMessage: async () => null, create: async () => ({}), update: async () => ({}), get: async () => null, remove: async () => {}, onRemoved: ev, onUpdated: ev },
      windows: { getLastFocused: async () => ({ id: 1 }) }, alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: ev },
    }),
    globali: () => ({
      WebSocket: PresaFinta, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, self: {}, setInterval: () => 0, clearInterval: () => {},
      PSA_CASSA: new Map(), PONTE_HOST_FISSO: "https://ripetitore.finto", indexedDB: undefined,
      ordLeggi: async () => [], sulGestionale: () => true, leggibileOrd: () => true, corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n),
      KEY: (id) => "ref:" + id, REF_TTL: 6e5, stampaScelte: async () => ({ etichette: "Zebra" }), staDecidiOra: async () => ({ tutte: [] }),
      stampaTelVista: async () => false, ordQui: async (id) => { M.fatte.push("ordineQui " + id); return { ok: true }; },
      stampaDalTel: async (rid) => { M.fatte.push("stampa " + rid); return { ok: true }; },
      DA_CONTROLLARE: "Da controllare", NON_PARTITA: "Non partita", GUARDA: "guarda sul PC",
      segnaErrore: (...x) => { if (process.env.DBG) console.log("    [segnaErrore]", JSON.stringify(x)); },
    }),
  });
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js"]) sw.carica("extension/" + f);
  if (vecchio) vm.runInContext(vecchio, sw.ctx, { filename: "ponte-sw.js@3.99.3" }); else sw.carica("extension/ponte-sw.js");
  sw.carica("extension/etichetta-sw.js");
  sw.ctx.__sch = sch; sw.ctx.__M = M;
  sw.ev(`Date.now = () => __ora;
    globalThis.ponteSuScheda = (cmd, a) => __sch.suScheda(cmd, a);
    globalThis.ponteTerapiaSotto = (...x) => __sch.terapiaSotto(...x);
    globalThis.ponteCartellaSotto = (...x) => __sch.cartellaSotto(...x);
    globalThis.ponteAccettaSotto = (...x) => __sch.accettaSotto(...x);
    globalThis.ponteOrdiniMemo = async () => __M.memo;
    globalThis.ponteCopia = async () => "JVBERi0xLjQK";
    globalThis.etichettaStampa = async (x) => { __M.fatte.push("etichetta " + x.rid); return { ok: true, fogli: [{ d: "qui", ok: true, rid: x.rid + "-q" }], righe: 1, copie: x.copie, dove: {} }; };
    globalThis.etichettaEsito = async () => ({ fine: true, tono: "ok", titolo: "Stampata", testo: "" });`);
  return sw;
}
// una sessione nuova col telefono (la chiave della coppia, i due numeri del saluto): il canale vero dalle due parti
async function sessione(sw, K) {
  const nTel = PC.casuale(16), nPc = PC.casuale(16), k = await PC.chiaveDa(K);
  const tel = PC.canaleTel(await PC.chiaviSessione(k, nTel, nPc));
  sw.ctx.__k = k; sw.ctx.__nTel = nTel; sw.ctx.__nPc = nPc;
  await sw.ev(`(async () => {
    await ponteCaricato;
    const canale = PonteCripto.canalePc(await PonteCripto.chiaviSessione(__k, __nTel, __nPc));
    const cifra = canale.cifra.bind(canale);
    globalThis.__fuori = [];
    canale.cifra = async (o) => { globalThis.__fuori.push(o); return cifra(o); };
    pt.coppia = { id: "c1", usata: true, nTel: "x" };
    pt.sessione = { canale, dal: Date.now(), ultimo: Date.now(), n: 0, nTel: "x", nPc: "y" };
    pt.presa.manda = async () => true;
  })()`);
  return tel;
}

// ------------------------------------------------------------------ il ripetitore qui, i PC, l'orologio del telefono
const R = { su: false, id: 0, consegne: [], pcs: {}, telOra: 0 };
const T = { ora: Date.now() };   // l'ora vera, per tutti e due (il PC: sw.ora; il telefono: T.ora + R.telOra)   // telOra: quanto l'orologio del telefono è avanti (o indietro)
const ERRDA = pezzo("  const errDa = ", "  // Un comando al PC.");
const errDa = new Function(ERRDA + "\nreturn errDa;")();
async function accendi(id, vecchio = null) {
  const pc = { id, M: mondo(), K: PC.casuale(32), disco: discoNuovo() };
  pc.sw = await swDi(pc.M, pc.disco, T.ora, vecchio);
  R.pcs[id] = pc;
  await nuovaSessione(pc);
  return pc;
}
// una sessione nuova (il telefono tornato): il canale, e il «ciao» col nostro orologio (come l'app)
async function nuovaSessione(pc) {
  pc.tel = await sessione(pc.sw, pc.K);
  await consegna(pc.id, { id: ++R.id, cmd: "ciao", auto: true, ora: T.ora + R.telOra });
}
// (R.perso: il messaggio partito si perde per strada — il PC non lo vede; R.perdi: il PC lo fa, la risposta si perde)
async function consegna(pcId, msg) {
  const pc = R.pcs[pcId];
  if (R.perso && msg.cmd !== "ciao") throw Object.assign(new Error("Il PC non ha risposto in tempo"), { tempo: true, inviata: true });
  const f = await pc.tel.cifra(msg);
  await pc.sw.ev("ponteDati")(f);
  let d = null;
  await finche(() => (d = (pc.sw.ev("globalThis.__fuori") || []).find((o) => o.re === msg.id)), 4000);
  if (!d || (R.perdi && msg.cmd !== "ciao")) throw Object.assign(new Error("Il PC non ha risposto in tempo"), { tempo: true, inviata: true });
  return d;
}
// il PC riavviato: il service worker (la memoria va, il disco resta) — e Chrome (anche storage.session va)
async function riavvia(pc, chrome = false) {
  pc.sw.riavvia();
  if (chrome) pc.disco.session = {};
  pc.sw = await swDi(pc.M, pc.disco);
  await nuovaSessione(pc);
}
const avanti = (ms) => { for (const pc of Object.values(R.pcs)) pc.sw.ora += ms; T.ora += ms; };

// ------------------------------------------------------------------ il telefono: la coda VERA
const SORG = pezzo("  const DISCO_K = ", "  async function discoScrivi") + pezzo("  function scritturaInVolo() {", "  // Le domande che aspettano")
  + pezzo("  // --------------------------------- la coda delle modifiche proprie", "  // ---- fine coda")
  // (la terapia a scatole, 3.99.4: la riga della terapia, la dose in una riga, e «Conferma per …» — com'è nell'app)
  + pezzo("  const testoOpz = ", "  // ---- fine della riga della terapia ----")
  + pezzo("  async function confermaFarmaco(ep) {", "  async function caricaEsiti(");
const ESPORTA = ["azCarica", "azApplica", "azChip", "foglioCoda", "azTogliPc", "gMetti", "gInvia", "gOra", "gChiedi", "gElimina", "gStato", "gCarteDi", "gDi", "gOffline", "scritturaInVolo", "azScadute", "oraMisurata",
  "confermaFarmaco", "terIniziali", "terRiempiDose", "terMancano"];
function telefono(cassaM) {
  const X = { avvisi: [], liste: 0, ordini: 0, terapie: [], cartelle: [], visti: [] };
  const S = { pcs: [{ id: "pcA", nome: "Box 3", ver: "3.99.4" }, { id: "pcB", nome: "Box 7", ver: "3.99.4" }], coppia: null, canale: null, fase: "pronta", pari: true, scarto: 0, azioni: [],
    mappa: null, mappaPc: null, mappaVista: null, azMemo: "", pazienti: [{ ep: "E1", nome: "ROSSI MARIO", breve: "ROSSI M." }, { ep: "E2", nome: "BIANCHI ANNA", breve: "BIANCHI A." }],
    triage: null, codaFoglio: false, attese: new Map(), coda: new Map(), ordini: new Map(), cbozze: new Map(), cstato: new Map(), acc: new Map(), terArea: new Map(), terapie: new Map(), tf: null };
  const W = {
    S, P: PC, esc, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, senzaCassa: false, crypto: webcrypto, TEMPO: 30e3, document: { visibilityState: "visible", activeElement: null },
    setInterval: () => 0, Date: { now: () => T.ora + R.telOra },
    cassaLeggi: async (id) => (cassaM.has(id) ? cassaM.get(id) : null), cassaScrivi: async (id, v) => { cassaM.set(id, v); }, cassaTogli: async (id) => { cassaM.delete(id); },
    cassaFai: async (modo, fn) => { const r = fn({ getAllKeys: () => ({ result: [...cassaM.keys()] }) }); return r ? r.result : undefined; },
    render: () => {}, avviso: (t, tono) => X.avvisi.push([t, tono]), riapri: () => {},
    pronto: () => R.su && !!S.canale && S.pari === true, inLinea: () => R.su,
    nomePc: (p) => (p && p.nome) || "PC", paziente: (ep) => (S.pazienti || []).find((p) => p.ep === ep) || null,
    cognome: (p) => String(p.breve || p.nome || "").replace(/\s[A-Z]\.$/, ""), alle: (t) => `alle ${new Date(t).toTimeString().slice(0, 5)}`,
    aggiornaRiga: () => {}, aggiornaLista: async () => { X.liste++; }, aggiornaOrdini: () => { X.ordini++; },
    ordineVisto: (o) => S.ordini.set(o.id, o), terapieDalPc: (ep, d) => X.terapie.push([ep, d]), caricaTerapie: () => {}, cartellaDalPc: (ep, d) => X.cartelle.push([ep, d]),
    terAreaMetti: (ep, e) => S.terArea.set(ep, e), nuovoRq: () => rnd(12), nonSo: (cosa) => `Non so se ${cosa} è andata a buon fine`,
    PEZZO: 3000, b64: (u) => Buffer.from(u).toString("base64"), ATTESA_STAMPA: 130e3, perRete: () => 0, ATTESA_TERAPIA: 130e3, errDa,
    chiedi: async (cmd, args, tempo, auto, o = {}) => {
      if (!R.su) throw Object.assign(new Error("Senza rete: niente mandato al PC"), { nonInviata: true });
      const msg = { id: ++R.id, cmd, ...args, ...(auto ? { auto: true } : {}), ...(o.rq ? { rq: o.rq } : {}) };
      const pc = S.coppia.id;
      R.consegne.push({ pc, msg });
      const a = { msg, propria: !!o.propria };
      S.attese.set(msg.id, a);
      try {
        const d = await consegna(pc, msg);
        if (d.ok) return d.dati;
        if (process.env.DBG) console.log("    [PC]", cmd, JSON.stringify(d).slice(0, 200));
        throw errDa(d);
      } finally { S.attese.delete(msg.id); }
    },
  };
  const nomi = Object.keys(W);
  const f = new Function(...nomi, SORG + `\nreturn { ${ESPORTA.join(", ")} };`)(...nomi.map((k) => W[k]));
  return { S, X, W, f };
}
const via = (t) => { t.S.azioni = t.S.azioni.filter((a) => a.stato !== "salvata"); };
// (una sessione aperta, col suo «ciao» che ha portato al PC l'ora del telefono: oraMisurata)
const usa = (tel, id) => { const S = tel.S; S.coppia = S.pcs.find((p) => p.id === id); S.canale = {}; S.fase = "pronta"; S.nSessione = "s" + (++R.id); S.oraDi = S.nSessione; };
const fine = (tel) => finche(() => !tel.S.azioni.some((a) => a.tipo === "g" && a.stato === "invio") && !tel.S.attese.size, 6000);
const mandati = (pcId, cmd) => R.consegne.filter((c) => c.pc === pcId && c.msg.cmd === cmd);
const testo = (h) => String(h || "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// i dieci generi, come li mette in coda l'app (gli stessi argomenti dei suoi comandi dal vivo)
const VOCE = { descr: "PARACETAMOLO 1 G FL", codice: "", qta: "1", um: { v: "FL", t: "FL" }, via: { v: "EV", t: "EV" }, dil: null, continua: false, bisogno: false };
const GENERI = {
  ordina: (M) => ({ kind: "ordina", cmd: "ordina", ep: "E1", nome: "ROSSI MARIO", tempo: 60e3, cosa: "Ordine: 2 esami — dolore toracico",
    args: { ep: "E1", oid: rnd(12), esami: ["a:1", "a:2"], quesito: "dolore toracico", mio: true, nato: 0 }, fatto: (x) => M.fatte.filter((f) => f === "ordina tel" + x.args.oid).length }),
  terapia: (M) => ({ kind: "terapia", cmd: "terapiaAggiungi", ep: "E1", nome: "ROSSI MARIO", tempo: 130e3, cosa: "Terapia: PARACETAMOLO 1 G FL",
    args: { ep: "E1", voce: VOCE, visti: [...M.righe.E1] }, fatto: () => M.fatte.filter((f) => f === "terapia E1 PARACETAMOLO 1 G FL").length }),
  cartella: (M) => ({ kind: "cartella", cmd: "cartellaSalva", ep: "E2", nome: "BIANCHI ANNA", tempo: 110e3, cosa: "Cartella: Anamnesi",
    args: { ep: "E2", campi: { ANAMNESI: { prima: M.cartella.E2.ANAMNESI, dopo: M.cartella.E2.ANAMNESI + " dolore " + rnd(3) } } }, fatto: () => M.fatte.filter((f) => f === "cartella E2").length }),
  accetta: (M) => { M.triage.add("E5"); return { kind: "accetta", cmd: "accetta", ep: "E5", nome: "NERI PIO", tempo: 90e3, cosa: "Accetta in ambulatorio: NERI PIO", args: { ep: "E5" }, fatto: () => M.fatte.filter((f) => f === "accetta E5").length }; },
  ristampa: (M) => ({ kind: "ristampa", cmd: "ristampa", ep: "E1", nome: "ROSSI MARIO", tempo: 60e3, cosa: "Ristampa di etichette e foglio", dove: "sul PC",
    args: { ep: "E1", rid: "RICH0001", oid: rnd(12), nato: 0, quali: "tutto" }, fatto: (x) => M.fatte.filter((f) => f === "ristampa ris" + x.args.oid + "x").length }),
  anagrafica: (M) => ({ kind: "anagrafica", cmd: "anagrafica", ep: "E1", nome: "ROSSI MARIO", tempo: 60e3, cosa: "Etichetta anagrafica ×2", dove: "sul PC",
    args: { ep: "E1", n: 2, oid: rnd(12), nato: 0 }, fatto: (x) => M.fatte.filter((f) => f === "anagrafica ana" + x.args.oid + "x").length }),
  etichetta: (M) => ({ kind: "etichetta", cmd: "etichetta", tempo: 130e3, cosa: "Etichetta: PROVETTA URINE", dove: "sul PC",
    args: { testo: "PROVETTA URINE", copie: 1, dest: "qui", rid: rnd(9), misura: [50, 25], nato: 0 }, fatto: (x) => M.fatte.filter((f) => f === "etichetta " + x.args.rid).length }),
  stampaReferto: (M) => ({ kind: "stampaReferto", cmd: "stampaReferto", ep: "E1", nome: "ROSSI MARIO", tempo: 130e3, cosa: "Stampa referto: RX TORACE", dove: "sul PC",
    args: { ep: "E1", ref: "REF1", rid: rnd(12), dest: "qui" }, fatto: (x) => M.fatte.filter((f) => f === "stampa " + x.args.rid).length }),
  ordineQui: (M) => ({ kind: "ordineQui", cmd: "ordineQui", ep: "E1", nome: "ROSSI MARIO", tempo: 30e3, cosa: "Stampa sul PC i fogli dell'ordine", dove: "sul PC",
    args: { ord: "telORD0000001l" }, fatto: () => M.fatte.filter((f) => f === "ordineQui telORD0000001l").length }),
  stampa: (M) => ({ kind: "stampa", cmd: "stampa", tempo: 130e3, cosa: "Stampa PDF: lettera.pdf", dove: "sul PC", file: true, args: { rid: rnd(12) },
    fatto: (x) => M.fatte.filter((f) => f === "stampa " + x.args.rid).length }),
};
const PDF = new TextEncoder().encode("%PDF-1.4\n" + "x".repeat(7000) + "\n%%EOF");
// in coda come fa l'app: senza PC, col PDF cifrato nella cassa per una stampa
async function metti(tel, g) {
  const o = { ...g }; delete o.fatto;
  if (g.kind === "stampa") {
    const id = rnd(12);
    o.id = id; o.size = PDF.length;
    await tel.gFile(tel.S.coppia.id, id, PDF);
  }
  return tel.f.gMetti(o);
}

const cassaM = new Map();
const A = await accendi("pcA"), B = await accendi("pcB");
const stessaCassa = () => telefono(cassaM);
let tel = stessaCassa();
// (gFileScrivi, come la usa stampaPdf)
const conFile = (t) => { t.gFile = new Function(...Object.keys(t.W), SORG + "\nreturn gFileScrivi;")(...Object.keys(t.W).map((k) => t.W[k])); return t; };
conFile(tel);
usa(tel, "pcA");
// (prima, una sessione dal vivo: i numeri dei referti offerti — per «Stampa referto» il PC vuole che li abbia offerti, gli esiti)
const offri = (pc) => pc.sw.ev(`pt.sessione.pdf = new Set(["E1|REF1"]);`);
await offri(A);

// ================================================================== 1. senza PC: in coda e a schermo; il PC torna entro 10 minuti
console.log("\nogni genere confermato senza PC: in coda, a schermo; il PC torna entro 10 minuti → mandato una volta, da solo");
for (const [nome, fa] of Object.entries(GENERI)) {
  R.su = false;
  const g = fa(A.M), a = await metti(tel, g);
  await attendi(30);
  const carte = g.ep ? testo(tel.f.gCarteDi(g.ep)) : "";
  const salvata = cassaM.get("coda:pcA");
  check(!!a && a.stato === "attesa" && a.tipo === "g" && salvata && salvata.iv && !/ROSSI|PARACETAMOLO|PROVETTA/.test(Buffer.from(new Uint8Array(salvata.ct.buffer || salvata.ct)).toString("latin1"))
    && (!g.ep || (/In attesa di invio/.test(carte) && /Parte da sola entro 10 min, se il PC torna/.test(carte)))
    && /da inviare al gestionale/.test(tel.f.azChip()),
    `${nome}: in coda (cifrata), ${g.ep ? "«In attesa di invio · …» sul paziente, " : ""}«da inviare al gestionale» in testata`);
  avanti(4 * MIN);
  check(/Parte da sola entro 6 min/.test(tel.f.gStato(a)), `${nome}: 4 minuti dopo, «${tel.f.gStato(a)}»`);
  R.su = true;
  await offri(A);
  await tel.f.gInvia();
  await fine(tel);
  const n = g.fatto(a);
  if (process.env.DBG) console.log("    [stato]", nome, a.stato, a.motivo || "", a.errore || "");
  check(n === 1 && a.stato === "salvata" && mandati("pcA", g.cmd).filter((c) => c.msg.rq === a.id || (c.msg.rq || "").startsWith(a.id + "-")).length >= 1,
    `${nome}: il PC tornato dopo 4 minuti → mandato da solo, fatto una volta (${n}), «Inviata»`);
  // la stessa, rimandata (la risposta persa per strada): nella stessa sessione, in una nuova, dopo un riavvio del service worker e di Chrome
  const msg = mandati("pcA", g.cmd).filter((c) => c.msg.rq === a.id).at(-1);
  if (msg) {
    const d1 = await consegna("pcA", { ...msg.msg, id: ++R.id });
    await nuovaSessione(A); await offri(A);
    const d2 = await consegna("pcA", { ...msg.msg, id: ++R.id });
    await riavvia(A); await offri(A);
    const d3 = await consegna("pcA", { ...msg.msg, id: ++R.id });
    await riavvia(A, true); await offri(A);
    const d4 = await consegna("pcA", { ...msg.msg, id: ++R.id });
    check(g.fatto(a) === 1 && [d1, d2, d3, d4].every((d) => d.ok || d.incerto), `${nome}: lo stesso numero rimandato quattro volte (sessione, sessione nuova, service worker e Chrome riavviati): fatto ancora una volta sola (${[d1, d2, d3, d4].map((d) => (d.ok ? "ok" : "incerto")).join(",")})`);
  }
  via(tel);   // («Inviata» se ne andrebbe da sola dopo 4 secondi: qui subito)
}
check(!JSON.stringify(A.disco.local).match(/ROSSI|BIANCHI|NERI|PARACETAMOLO|dolore|PROVETTA/), "sul PC, in storage.local, solo numeri ed esiti: niente nomi, farmaci, testi");

// ================================================================== 2. dopo 10 minuti: ferma, poi «Invia ora»
console.log("\nil PC torna dopo 10 minuti: niente da solo; «Invia ora» → una volta");
for (const [nome, fa] of Object.entries(GENERI)) {
  R.su = false;
  const g = fa(A.M), a = await metti(tel, g), f0 = g.fatto(a);
  avanti(11 * MIN);
  R.su = true;
  await offri(A);
  const prima = R.consegne.length;
  await tel.f.gInvia();
  await fine(tel);
  const carte = g.ep ? testo(tel.f.gCarteDi(g.ep)) : testo(tel.f.foglioCoda.call(null) || "");
  tel.S.codaFoglio = true;
  const lista = testo(tel.f.foglioCoda());
  tel.S.codaFoglio = false;
  if (process.env.DBG > 1) console.log("    [11]", nome, g.fatto(a), R.consegne.length - prima, a.stato, tel.f.gStato(a), R.consegne.slice(prima).map((c) => c.msg.cmd).join(","));
  const bottone = /stampa|ristampa|anagrafica|etichetta|ordineQui|stampaReferto/i.test(g.kind) ? /Stampa ora · sul PC/ : /Invia ora/;
  check(g.fatto(a) === f0 && R.consegne.length === prima && a.stato === "attesa" && /Ferma: tocca per inviare/.test(tel.f.gStato(a)) && bottone.test(lista) && /Elimina/.test(lista) && (!g.ep || /Da inviare al gestionale/.test(carte)),
    `${nome}: 11 minuti dopo, niente mandato; «Ferma: tocca per inviare», con «${bottone.source.replace(/\\/g, "")}» ed «Elimina»`);
  tel.f.gOra(a.id);
  await finche(() => a.stato !== "attesa" && a.stato !== "invio", 6000);
  await fine(tel);
  check(g.fatto(a) === f0 + 1 && a.stato === "salvata", `${nome}: «${/stampa|anagrafica|etichetta|ordineQui/i.test(g.kind) ? "Stampa ora" : "Invia ora"}» → fatto una volta`);
  via(tel);   // («Inviata» se ne andrebbe da sola dopo 4 secondi: qui subito)
}

// ================================================================== 3. il mondo è cambiato: «Non inviata», niente scritto
console.log("\nil mondo è cambiato intanto: il PC la rifiuta col perché, e non scrive niente");
{
  const casi = [
    ["ordina", () => { delete A.M.paz.E1; }, /Non inviata: Questo paziente non è più nell'elenco del PC/, () => { A.M.paz.E1 = { name: "ROSSI MARIO" }; }],
    ["terapia", () => { A.M.righe.E1 = [...A.M.righe.E1, "999"]; }, /Non inviata: .*le terapie sul PC non sono più quelle viste/, () => {}],
    ["cartella", () => { A.M.cartella.E2.ANAMNESI = "scritto sul PC intanto"; }, /Non inviata: Cambiato sul PC: ricarica/, () => {}],
    ["accetta", () => {}, /Non inviata: non è più al Triage sul PC/, () => {}, true],
    ["ristampa", () => { A.M.paz.E1.arch = true; }, /Non inviata: Dimesso sul PC/, () => { delete A.M.paz.E1.arch; }],
  ];
  for (const [nome, cambia, re, rimetti, dopo] of casi) {
    R.su = false;
    const g = GENERI[nome](A.M), a = await metti(tel, g);
    const n0 = A.M.fatte.length;
    cambia();
    if (dopo) A.M.triage.delete("E5");
    R.su = true;
    await tel.f.gInvia(); await fine(tel);
    tel.S.codaFoglio = true;
    const lista = testo(tel.f.foglioCoda());
    tel.S.codaFoglio = false;
    check(a.stato === "no" && re.test(lista) && A.M.fatte.length === n0 && tel.X.avvisi.some(([t, tono]) => /^Non inviata: /.test(t) && tono === "err") && /OK/.test(lista),
      `${nome}: «${(lista.match(/Non inviata: [^«]*?(?= OK|$)/) || [""])[0].slice(0, 90)}», niente scritto, resta con «OK»`);
    rimetti();
    tel.f.foglioCoda();
    // «OK»: via
    tel.S.azioni.splice(tel.S.azioni.indexOf(a), 1);
  }
}

// ================================================================== 4. un dubbio ferma solo la fila di quel paziente
console.log("\nun dubbio ferma la fila di quel paziente, non le altre; mai scavalcata");
{
  R.su = false;
  const t1 = await metti(tel, GENERI.terapia(A.M));      // ROSSI: la terapia…
  const o1 = await metti(tel, GENERI.ordina(A.M));       // …poi un ordine, sempre ROSSI
  const c2 = await metti(tel, GENERI.cartella(A.M));     // BIANCHI: la cartella
  A.M.incerto.add("terapia");
  R.su = true;
  await tel.f.gInvia(); await fine(tel);
  check(t1.stato === "dubbio" && o1.stato === "attesa" && c2.stato === "salvata", `la terapia di ROSSI finita in dubbio: il suo ordine aspetta («${tel.f.gStato(o1)}»), la cartella di BIANCHI è partita`);
  const ord0 = mandati("pcA", "ordina").length;
  await tel.f.gInvia(); await fine(tel);
  check(mandati("pcA", "ordina").length === ord0 && o1.stato === "attesa", "…e resta ferma (mai scavalcata) finché il medico non decide");
  tel.S.codaFoglio = true;
  const lista = testo(tel.f.foglioCoda());
  tel.S.codaFoglio = false;
  check(/Chiedi al PC/.test(lista) && /Da controllare/.test(testo(tel.f.gCarteDi("E1"))) && /da controllare/.test(tel.f.azChip()), "in dubbio: «Da controllare», con «Chiedi al PC» ed «Elimina»; in testata «1 da controllare»");
  // «Chiedi al PC» (3.99.4): una DOMANDA — il PC guarda nel registro della terapia (qui: «non so», la conferma non vista),
  // e non manda niente: nessuna scheda dietro, nessun comando di scrittura
  A.M.incerto.delete("terapia");
  const nT = A.M.fatte.filter((f) => /^terapia/.test(f)).length, sch0 = A.M.schedeTerapia, scr0 = mandati("pcA", "terapiaAggiungi").length;
  tel.f.gOra(t1.id);   // («Invia ora» su una in dubbio: niente — non c'è il bottone, e il tocco non fa niente)
  await tel.f.gChiedi(t1.id);
  check(A.M.fatte.filter((f) => /^terapia/.test(f)).length === nT && A.M.schedeTerapia === sch0 && mandati("pcA", "terapiaAggiungi").length === scr0 && mandati("pcA", "esitoScrittura").length >= 1
    && t1.stato === "dubbio" && /Il PC non sa se è andata/.test(tel.f.gStato(t1)), `«Chiedi al PC»: una domanda (esitoScrittura), niente rimandato; «${tel.f.gStato(t1)}»`);
  tel.f.gElimina(t1.id);
  await finche(() => o1.stato === "salvata", 6000);
  check(o1.stato === "salvata" && !tel.S.azioni.includes(t1), "eliminata la terapia in dubbio: l'ordine di ROSSI parte");
  via(tel);   // («Inviata» se ne andrebbe da sola dopo 4 secondi: qui subito)
}

// ================================================================== 5. un PC per volta
console.log("\nogni scrittura va solo al suo PC; il cambio di PC non la perde e non la sposta");
{
  R.su = false;
  const a = await metti(tel, GENERI.ordina(A.M));
  check(a.pc === "pcA", "senza PC, su «Box 3»: in coda per «Box 3»");
  R.su = true;
  usa(tel, "pcB");
  const bOrd = mandati("pcB", "ordina").length;
  await tel.f.gInvia(); await fine(tel);
  check(mandati("pcB", "ordina").length === bOrd && a.stato === "attesa" && /1 in attesa di «Box 3»/.test(tel.f.azChip()) && /In attesa di «Box 3»/.test(tel.f.gStato(a)),
    `su «Box 7»: niente mandato a lui; «${tel.f.gStato(a)}» e in testata «1 in attesa di «Box 3»»`);
  usa(tel, "pcA");
  await tel.f.gInvia(); await fine(tel);
  check(a.stato === "salvata" && GENERI.ordina(A.M).fatto(a) === 1 && !B.M.fatte.length, "tornati su «Box 3»: arriva a lui, mai a «Box 7»");
  via(tel);   // («Inviata» se ne andrebbe da sola dopo 4 secondi: qui subito)
}

// ================================================================== 6. il PC misura i 10 minuti da sé
console.log("\nil PC misura i 10 minuti col suo orologio, anche contro un telefono che sbaglia l'ora");
{
  const P2 = { cmd: "ordina", ep: "E1", oid: rnd(12), esami: ["a:1"], quesito: "x", mio: true, nato: 0 };
  const manda = (coda) => consegna("pcA", { id: ++R.id, ...P2, oid: rnd(12), rq: rnd(12), coda });
  // il telefono dice «confermata adesso», ma la conferma era 20 minuti fa per il PC: il suo orologio era stato messo indietro
  // DOPO la conferma — il «ciao» di questa sessione lo misura: la conferma cade 20 minuti nel futuro → solo a mano
  R.telOra = -20 * MIN;
  await nuovaSessione(A);
  const conferma = T.ora - 5 * MIN;   // (sull'orologio del telefono di allora, giusto)
  let r = await manda({ nato: conferma, ora: T.ora + R.telOra });
  check(!r.ok && r.codaFerma && /nel futuro/.test(r.errore), `l'orologio del telefono tirato indietro dopo la conferma: «${r.errore}» — niente fatto`);
  // avanti di 20: la conferma sembra di 25 minuti fa → solo a mano
  R.telOra = +20 * MIN;
  await nuovaSessione(A);
  r = await manda({ nato: conferma, ora: T.ora + R.telOra });
  check(!r.ok && r.codaFerma && r.errore === "Più di 10 minuti dalla conferma: parte solo col tuo «Invia ora»", `l'orologio messo avanti: «${r.errore}»`);
  // l'orologio solo sbagliato (indietro di un'ora, da prima della conferma): lo scarto del «ciao» lo annulla
  R.telOra = -60 * MIN;
  await nuovaSessione(A);
  const n0 = A.M.fatte.length;
  r = await manda({ nato: T.ora + R.telOra - 3 * MIN, ora: T.ora + R.telOra });
  check(r.ok && A.M.fatte.length === n0 + 1, "un orologio indietro di un'ora, sempre lo stesso: 3 minuti sono 3 minuti — fatto");
  // un telefono che dice un'ora d'invio lontana da quella del suo «ciao» (cambiata dentro la sessione)
  r = await manda({ nato: T.ora + R.telOra, ora: T.ora + R.telOra + 30 * MIN });
  check(!r.ok && r.codaFerma && /L'orologio del telefono è cambiato/.test(r.errore), `l'ora cambiata dentro la sessione: «${r.errore}»`);
  // a mano: oltre i 10 minuti sì, oltre le 12 ore no
  r = await manda({ nato: T.ora + R.telOra - 40 * MIN, ora: T.ora + R.telOra, manuale: true });
  check(r.ok, "40 minuti, col tocco del medico («Invia ora»): fatto");
  r = await manda({ nato: T.ora + R.telOra - 13 * 3600e3, ora: T.ora + R.telOra, manuale: true });
  check(!r.ok && !r.codaFerma && /più di 12 ore fa/.test(r.errore), `13 ore, anche col tocco: «${r.errore}»`);
  // dal vivo (senza coda): i 30 secondi dell'ordine restano
  r = await consegna("pcA", { id: ++R.id, ...P2, oid: rnd(12), rq: rnd(12), nato: Date.now() - 5 * MIN });
  check(!r.ok && r.scaduto === true && r.errore === "Scaduta: non inviata", "un ordine dal vivo arrivato dopo 30 secondi: «Scaduta: non inviata», come sempre");
  // (3.99.4) `__coda` lo mette solo la porta del PC: arrivato col messaggio, non salta il controllo dei 30 secondi
  const nF = A.M.fatte.length;
  r = await consegna("pcA", { id: ++R.id, ...P2, oid: rnd(12), rq: rnd(12), nato: Date.now() - 5 * MIN, __coda: { eta: 0, aMano: true } });
  check(!r.ok && r.scaduto === true && A.M.fatte.length === nF, `un ordine vecchio con «__coda» messo dal mittente: «${r.errore}», niente fatto`);
  r = await consegna("pcA", { id: ++R.id, cmd: "etichetta", rq: rnd(12), testo: "PROVETTA", copie: 1, dest: "qui", rid: rnd(9), misura: [50, 25], nato: Date.now() - 5 * MIN, __coda: { eta: 0 } });
  check(!r.ok && A.M.fatte.length === nF, `…e una stampa d'etichetta: «${r.errore}», niente stampato`);
  R.telOra = 0;
  await nuovaSessione(A);
}

// ================================================================== 7. «non adesso»: il gestionale alla pagina d'accesso
console.log("\nil gestionale alla pagina d'accesso (o chiuso, in pausa, l'area sbagliata): «non adesso», non un errore");
{
  R.su = false;
  const a = await metti(tel, GENERI.ordina(A.M));
  A.M.login = true;
  R.su = true;
  await tel.f.gInvia(); await fine(tel);
  check(a.stato === "attesa" && /Gestionale da riaprire/.test(tel.f.gStato(a)) && /Parte da sola entro/.test(tel.f.gStato(a)), `aspetta, dentro i suoi minuti: «${tel.f.gStato(a)}»`);
  A.M.login = false;
  a.dopo = 0;
  await tel.f.gInvia(); await fine(tel);
  check(a.stato === "salvata" && GENERI.ordina(A.M).fatto(a) === 1, "il gestionale riaperto: parte (lo stesso numero, una volta — il «non adesso» non l'aveva chiuso)");
  via(tel);   // («Inviata» se ne andrebbe da sola dopo 4 secondi: qui subito)
}

// …e l'area sbagliata: la frase del PC, e sulla carta «Passa il PC all'area …»
{
  R.su = false;
  const a = await metti(tel, GENERI.terapia(A.M));
  A.M.area = { k: "ps", da: "Alta intensità", a: "Bassa" };
  R.su = true;
  const n0 = A.M.fatte.length;
  await tel.f.gInvia(); await fine(tel);
  const carta = testo(tel.f.gCarteDi("E1"));
  // (3.99.4) il PC ha guardato il gestionale e non l'ha fatta adesso: mai da sé — «Ferma: <perché>», col tocco
  check(a.stato === "attesa" && a.area && /Passa il PC all'area Bassa/.test(carta) && /Ferma: Sul PC è aperta l'area «Alta intensità»/.test(carta) && /Invia ora/.test(carta)
    && !/Parte da sola/.test(carta) && A.M.fatte.length === n0 && tel.S.terArea.has("E1"),
    `l'area sbagliata: niente premuto, «Ferma: …» con «Passa il PC all'area Bassa» e «Invia ora» (${carta.slice(0, 160)})`);
  const sch = A.M.schedeTerapia;
  for (let i = 0; i < 3; i++) { a.dopo = 0; avanti(30e3); await tel.f.gInvia(); await fine(tel); }
  check(A.M.schedeTerapia === sch && a.stato === "attesa" && A.M.fatte.length === n0, "e non si rimanda da sola: nessun'altra scheda dietro sulla Terapia (fino alla 3.99.3, una ogni 3/10/30/60 s per 10 minuti)");
  delete A.M.area;
  await tel.f.gInvia(); await fine(tel);
  check(a.stato === "attesa" && A.M.fatte.length === n0, "l'area cambiata sul PC: ancora niente da sé (fino alla 3.99.3 partiva da sola)");
  tel.f.gOra(a.id);
  await finche(() => a.stato === "salvata", 6000);
  check(a.stato === "salvata" && A.M.fatte.length === n0 + 1, "«Invia ora»: parte, col numero di prima, una volta");
  via(tel);
}

// ================================================================== 8. la cartella già salvata: «già così»
console.log("\nla cartella rimandata dopo che era riuscita (il PC non lo ricordava più): «già così», niente riscritto");
{
  R.su = true;
  const g = GENERI.cartella(A.M);
  A.M.cartella.E2.ANAMNESI = g.args.campi.ANAMNESI.dopo;   // (il PC ha già quel testo)
  const n0 = A.M.fatte.length;
  const r = await consegna("pcA", { id: ++R.id, cmd: "cartellaSalva", rq: rnd(12), ...g.args });
  check(r.ok && r.dati.gia === true && A.M.fatte.length === n0, "«già così sul PC»: ok, e niente premuto");
}

// ================================================================== 9. app riaperta; nessun dato in chiaro; scritture in volo
console.log("\nl'app riaperta: la coda è lì; niente in chiaro; il cambio di PC non aspetta la coda");
{
  R.su = false;
  const a = await metti(tel, GENERI.terapia(A.M));
  await attendi(30);
  const t2 = conFile(telefono(cassaM));
  await t2.f.azCarica();
  usa(t2, "pcA");
  const b = t2.S.azioni.find((x) => x.id === a.id);
  check(!!b && b.tipo === "g" && b.stato === "attesa" && b.cmd === "terapiaAggiungi" && b.quando === a.quando, "riaperta l'app: la terapia è in coda, col suo numero e l'ora della conferma");
  check(t2.f.scritturaInVolo() === false, "una scrittura in coda (non in volo) non ferma il cambio di PC: è del suo PC");
  t2.f.gElimina(b.id);
  tel.f.gElimina(a.id);
}

// ================================================================== 10. dal vivo: niente cambia
console.log("\ncol PC collegato: le scritture partono come prima (niente coda)");
{
  R.su = true;
  check(tel.f.gOffline() === false, "il PC c'è: gOffline() è falso, e i comandi partono dal vivo");
  for (const [fn, cmd] of [["async function ordina(ep)", "chiedi(\"ordina\""], ["async function confermaFarmaco(ep)", "chiedi(\"terapiaAggiungi\""], ["async function salvaCartella(ep)", "chiedi(\"cartellaSalva\""],
    ["async function accettaOra(id, c)", "chiedi(\"accetta\""], ["async function ristampa(ep, rid", "chiedi(\"ristampa\""], ["async function anagStampa(ep)", "chiedi(\"anagrafica\""],
    ["async function etiStampa()", "chiedi(\"etichetta\""], ["async function stampaPdf(file)", "chiedi(\"stampa\""], ["async function stampaReferto(ep, ref)", "chiedi(\"stampaReferto\""], ["async function ordQui(id)", "chiedi(\"ordineQui\""]]) {
    const i = APP.indexOf(fn), j = APP.indexOf(cmd, i), k = APP.indexOf("if (gOffline())", i);
    check(i > 0 && j > i && k > i && k < j, `${fn.replace(/^async function /, "").replace(/\(.*$/, "")}: prima «se il PC non c'è → in coda», poi il comando dal vivo di sempre`);
  }
}

// ================================================================== 11. «Chiedi al PC»: una domanda, le risposte
console.log("\n(3.99.4) «Chiedi al PC» su una «Da controllare»: risponde dai registri del PC, senza porta dei minuti, senza rifare niente");
// (`g.fatto` conta da qui: quelle fatte prima, dello stesso genere, non contano)
const inDubbio = async (g, come) => {
  const f = g.fatto, n0 = f({ args: g.args });
  g.fatto = (x) => f(x) - n0;
  R.su = false;
  const a = await metti(tel, g);
  R.su = true; R[come] = true;
  await tel.f.gInvia(); await fine(tel);
  R[come] = false;
  return a;
};
const lista = () => { tel.S.codaFoglio = true; const l = testo(tel.f.foglioCoda()); tel.S.codaFoglio = false; return l; };
{
  // a. una terapia FATTA, la risposta persa; chiesto 13 ore dopo (fino alla 3.99.3: «Confermata più di 12 ore fa» → «Non inviata»)
  const g = GENERI.terapia(A.M), a = await inDubbio(g, "perdi");
  check(a.stato === "dubbio" && g.fatto(a) === 1 && /Chiedi al PC/.test(lista()) && !/Invia ora/.test(testo(tel.f.gCarteDi("E1"))), "la terapia fatta sul PC, la risposta persa: «Da controllare», con «Chiedi al PC» e senza «Invia ora»");
  avanti(13 * 3600e3);
  await nuovaSessione(A);
  const sch = A.M.schedeTerapia;
  await tel.f.gChiedi(a.id);
  check(a.stato === "salvata" && g.fatto(a) === 1 && A.M.schedeTerapia === sch && tel.X.avvisi.some(([t]) => /era già fatta/.test(t)),
    `13 ore dopo, «Chiedi al PC»: «Inviata (era già fatta)» — fatta una volta sola, nessuna scheda aperta (${a.stato})`);
  via(tel);
}
{
  // b. un ordine fatto, la risposta persa: dal registro delle scritture (ponte.scritte) e dagli ordini nati
  const g = GENERI.ordina(A.M), a = await inDubbio(g, "perdi");
  await tel.f.gChiedi(a.id);
  check(a.stato === "salvata" && g.fatto(a) === 1, "un ordine fatto, la risposta persa: «Chiedi al PC» → fatto, niente rifatto");
  via(tel);
}
{
  // c. mai arrivata (persa per strada prima del PC): solo allora «Invia ora» — e col tocco parte, una volta
  const g = GENERI.cartella(A.M), a = await inDubbio(g, "perso");
  check(a.stato === "dubbio" && g.fatto(a) === 0, "una cartella partita e persa per strada: «Da controllare»");
  await tel.f.gChiedi(a.id);
  const l = lista();
  check(a.stato === "attesa" && /Ferma: il PC dice che non è stata fatta/.test(tel.f.gStato(a)) && /Invia ora/.test(l) && g.fatto(a) === 0,
    `«Chiedi al PC»: «${tel.f.gStato(a)}», con «Invia ora» — niente mandato da sé`);
  await tel.f.gInvia(); await fine(tel);
  check(g.fatto(a) === 0 && a.stato === "attesa", "…e non parte da sola");
  tel.f.gOra(a.id);
  await finche(() => a.stato === "salvata", 6000);
  check(a.stato === "salvata" && g.fatto(a) === 1, "«Invia ora»: fatta, una volta");
  via(tel);
}
{
  // d. il PC non lo ricorda più (i registri tengono 14 ore): «Il PC non lo sa più: controlla nel gestionale», MAI «Non inviata»
  const g = GENERI.terapia(A.M), a = await inDubbio(g, "perso");
  avanti(15 * 3600e3);
  await nuovaSessione(A);
  await tel.f.gChiedi(a.id);
  check(a.stato === "dubbio" && tel.f.gStato(a) === "Il PC non lo sa più: controlla nel gestionale" && !/Non inviata|Invia ora/.test(testo(tel.f.gCarteDi("E1"))) && g.fatto(a) === 0,
    `15 ore dopo, il registro non lo ha più: «${tel.f.gStato(a)}» — niente «Non inviata», niente «Invia ora»`);
  tel.f.gElimina(a.id);
}
{
  // e. finita senza farla, la risposta persa: il perché che il PC aveva detto
  const g = GENERI.ristampa(A.M);
  A.M.paz.E1.arch = true;
  const a = await inDubbio(g, "perdi");
  delete A.M.paz.E1.arch;
  await tel.f.gChiedi(a.id);
  check(a.stato === "no" && /Non inviata: Dimesso sul PC/.test(lista()) && g.fatto(a) === 0, `rifiutata dal PC, la risposta persa: «${(lista().match(/Non inviata: [^«]*?(?= OK|$)/) || [""])[0]}»`);
  tel.S.azioni.splice(tel.S.azioni.indexOf(a), 1);
}
{
  // f. un PC di prima (3.99.3): non conosce la domanda — «controlla nel gestionale», e niente rimandato
  let vecchio = null;
  try { vecchio = execFileSync("git", ["-C", radice, "show", "6545a76:ps-app/extension/ponte-sw.js"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { vecchio = null; }
  if (vecchio) {
    const V = await accendi("pcV", vecchio);
    tel.S.pcs.push({ id: "pcV", nome: "Box 9", ver: "3.99.3" });
    usa(tel, "pcV");
    const g = GENERI.terapia(V.M), a = await inDubbio(g, "perso");
    const n = V.M.fatte.length;
    await tel.f.gChiedi(a.id);
    check(a.stato === "dubbio" && /Questo PC non sa rispondere/.test(tel.f.gStato(a)) && V.M.fatte.length === n && !mandati("pcV", "terapiaAggiungi").some((c) => c.msg.coda && c.msg.coda.manuale),
      `un PC 3.99.3: «${tel.f.gStato(a)}» — niente rimandato`);
    tel.f.gElimina(a.id);
    usa(tel, "pcA");
  } else check(false, "(il ponte-sw.js della 3.99.3 dalla storia del repository)");
}

// ================================================================== 12. da sola solo per un intoppo di strada
console.log("\n(3.99.4) da sola si riprova solo quando il PC non si è raggiunto o era occupato; un no del PC la ferma");
{
  // un altro utente nel gestionale (il PC in pausa): ferma, col perché
  R.su = false;
  const g = GENERI.ordina(A.M), a = await metti(tel, g);
  R.su = true;
  A.sw.ev("pt").coppia.pausa = true;
  await tel.f.gInvia(); await fine(tel);
  A.sw.ev("pt").coppia.pausa = false;
  await tel.f.gInvia(); await fine(tel);
  check(a.stato === "attesa" && a.ferma && /^Ferma: /.test(tel.f.gStato(a)) && g.fatto(a) === 0, `il PC in pausa (un altro utente): «${tel.f.gStato(a)}», e non riparte da sola quando la pausa finisce`);
  tel.f.gElimina(a.id);
}
{
  // un PC di prima della 3.98.5 (non conta i 10 minuti) o di cui non si sa la versione: solo a mano
  for (const ver of ["3.98.4", undefined]) {
    R.su = false;
    const pA = tel.S.pcs.find((p) => p.id === "pcA"), v0 = pA.ver;
    if (ver) pA.ver = ver; else delete pA.ver;
    const g = GENERI.cartella(A.M), a = await metti(tel, g), f0 = g.fatto(a);
    R.su = true;
    const n0 = R.consegne.length;
    await tel.f.gInvia(); await fine(tel);
    check(a.stato === "attesa" && R.consegne.length === n0 && /Ferma: sul PC c'è PS Assist di prima/.test(tel.f.gStato(a)), `un PC ${ver || "di versione sconosciuta"}: niente da sé — «${tel.f.gStato(a)}»`);
    tel.f.gOra(a.id);
    await finche(() => a.stato === "salvata", 6000);
    check(a.stato === "salvata" && g.fatto(a) === f0 + 1, "…«Invia ora»: parte");
    pA.ver = v0;
    via(tel);
  }
}
{
  // la sessione aperta da una chiave rinnovata (senza il «ciao» di prima): niente da sé finché il PC non sa la nostra ora
  R.su = false;
  const g = GENERI.cartella(A.M), a = await metti(tel, g), f0 = g.fatto(a);
  R.su = true;
  tel.S.nSessione = "rinnovata"; tel.S.oraDi = "";
  const n0 = R.consegne.length;
  await tel.f.gInvia(); await fine(tel);
  check(a.stato === "attesa" && R.consegne.length === n0, "una sessione senza l'ora misurata (la chiave rinnovata): niente parte da sé");
  await consegna("pcA", { id: ++R.id, cmd: "ciao", auto: true, ora: T.ora + R.telOra });
  tel.f.oraMisurata("rinnovata");
  await attendi(20); await tel.f.gInvia(); await fine(tel);
  check(a.stato === "salvata" && g.fatto(a) === f0 + 1, "il «ciao» della sessione rinnovata ha risposto: parte");
  via(tel);
}
{
  // un PDF in coda scaduto (12 ore): via anche il suo file cifrato dalla cassa
  R.su = false;
  const g = GENERI.stampa(A.M), a = await metti(tel, g);
  check(cassaM.has(`codaf:pcA:${a.id}`), "(il PDF in coda: il suo file cifrato nella cassa)");
  avanti(13 * 3600e3);
  tel.f.azScadute();
  await attendi(20);
  check(a.stato === "no" && !cassaM.has(`codaf:pcA:${a.id}`), "scaduto dopo 12 ore: «non mandata», e il suo file cifrato via dalla cassa");
  tel.S.azioni.splice(tel.S.azioni.indexOf(a), 1);
  R.su = true;
  await nuovaSessione(A);
}

// ================================================================== 13. la terapia a scatole nella coda
console.log("\n(3.99.4) la terapia a scatole (i campi del modulo del gestionale) nella coda: la stessa strada, coi suoi registri");
{
  // le scatole come il PC le legge dal modulo vero (campiRigaTer, 85-terapia.js, sulla pagina Terapia d'esempio)
  const S85 = leggi("src/core/85-terapia.js");
  const F = pezzi(S85, ["normTer", "ugualeTer", "campoTer", "vociTer", "OPZ_TER_MAX", "TECNICI_TER", "TESTO_TER", "titoloColonnaTer", "scrittaCampoTer", "campiRigaTer"],
    "const terT = () => {}; class Event { constructor(type) { this.type = type; } }");
  const doc = parse(paginaTerapie({ ep: "700003", nome: "ROSSI MARIO", salvate: [{ descr: "PARACETAMOLO 1000 MG FL", qta: "1", um: "fl", via: "ev", dil: "", continua: false, bisogno: false, freq: "", durata: "1", prog: "101" }] }));
  const campi = F.campiRigaTer(doc.querySelector('form[name="EpisodioTerapia"]'), "2");
  check(campi.length >= 10 && campi.some((c) => c.k === "NOTE") && campi.some((c) => c.k === "SOMMINISTRAZIONE_VIA"), `(le scatole dal modulo: ${campi.map((c) => c.k).join(" · ")})`);
  const SPENTO = leggi("src/core/85-terapia.js").match(/const TERAPIA_SPENTA = "([^"]+)"/)[1];
  // «＋ Farmaco» e «Conferma per …» sul telefono, VERI (confermaFarmaco): il PC non risponde → nella coda
  const conferma = async (descr, toccati = {}) => {
    tel.S.terapie.set("E1", { ep: "E1", righe: A.M.righe.E1.map((p) => ({ prog: p, descr: "X" })), opz: { um: [], via: [], dil: [] }, campi, pref: [] });
    const val = tel.f.terIniziali(campi);
    val.DESCRIZIONE = descr;
    tel.f.terRiempiDose(campi, val, new Set());
    Object.assign(val, toccati);
    tel.S.tf = { ep: "E1", val, toccati: new Set(Object.keys(toccati)), rq: "", stato: "", esito: null };
    check(tel.f.terMancano(campi, val).length === 0, `(«${descr}»: niente manca nelle scatole)`);
    const n = tel.S.azioni.length;
    await tel.f.confermaFarmaco("E1");
    return tel.S.azioni.length === n + 1 ? tel.S.azioni.at(-1) : null;
  };
  const rqDi = async (id) => (await A.sw.ev("ponteTerapiaRqTutti()"))[id];
  const chiediPc = (a) => consegna("pcA", { id: ++R.id, cmd: "esitoScrittura", di: "terapiaAggiungi", numero: a.id, nato: a.quando + R.telOra });
  const quante = (d) => A.M.fatte.filter((f) => f === "terapia E1 " + d).length;

  // a. senza PC: in coda, con le scatole; il PC torna entro 10 minuti → da sola, una volta, nel registro della terapia
  R.su = false;
  const a = await conferma("furosemide 20 mg", { NOTE: "in 2 minuti" });
  check(!!a && a.kind === "terapia" && a.cmd === "terapiaAggiungi" && a.stato === "attesa" && a.args.voce.nuovo === true && a.args.voce.campi.NOTE === "in 2 minuti"
    && a.args.voce.qta === "20" && a.args.voce.um && a.args.voce.um.t === "mg" && tel.S.tf === null && tel.X.avvisi.some(([t]) => /Terapia in attesa di invio/.test(t)),
    `«Conferma» senza PC: in coda con le scatole (${JSON.stringify(a && a.args.voce.campi)}), «Terapia in attesa di invio»`);
  avanti(3 * MIN);
  R.su = true;
  await tel.f.gInvia(); await fine(tel);
  const r1 = await rqDi(a.id);
  check(a.stato === "salvata" && quante("FUROSEMIDE 20 MG") === 1 && (A.M.scatole || []).at(-1).campi.NOTE === "in 2 minuti" && (A.M.scatole || []).at(-1).nuovo === true,
    "il PC torna dopo 3 minuti: partita da sola, fatta una volta, e la scheda dietro ha avuto le scatole (NOTE compresa) — il PC le ha accettate (ponteTerapiaVoce)");
  check(r1 && r1.fase === "fatto" && r1.esito && r1.esito.ok === true, `nel registro della terapia (ponte.terapia.rq): ${JSON.stringify(r1)}`);
  const x1 = await chiediPc(a);
  check(x1.ok && x1.dati.esito === "fatto", `«Chiedi al PC» su quel numero: «fatto» (${JSON.stringify(x1.dati)})`);
  via(tel);

  // b. fatta, la risposta persa: «Da controllare»; «Chiedi al PC» → «Inviata (era già fatta)», niente rifatto
  R.su = false;
  const b = await conferma("ondansetron 4 mg");
  R.su = true; R.perdi = true;
  await tel.f.gInvia(); await fine(tel);
  R.perdi = false;
  check(b.stato === "dubbio" && quante("ONDANSETRON 4 MG") === 1, "fatta sul PC, la risposta persa per strada: «Da controllare»");
  const sch = A.M.schedeTerapia;
  await tel.f.gChiedi(b.id);
  check(b.stato === "salvata" && quante("ONDANSETRON 4 MG") === 1 && A.M.schedeTerapia === sch && tel.X.avvisi.some(([t]) => /Inviata: Terapia: ONDANSETRON 4 MG.*\(era già fatta\)/.test(t)),
    "«Chiedi al PC»: «Inviata … (era già fatta)» — dal registro, nessuna scheda dietro, niente rifatto");
  via(tel);

  // c. il PC torna dopo 10 minuti: ferma; «Invia ora» → una volta
  R.su = false;
  const c = await conferma("metoclopramide 10 mg");
  avanti(11 * MIN);
  R.su = true;
  const n0 = R.consegne.length;
  await tel.f.gInvia(); await fine(tel);
  check(c.stato === "attesa" && R.consegne.length === n0 && /^Ferma: tocca per inviare/.test(tel.f.gStato(c)) && quante("METOCLOPRAMIDE 10 MG") === 0,
    `dopo 11 minuti: niente da sola — «${tel.f.gStato(c)}»`);
  tel.f.gOra(c.id);
  await finche(() => c.stato === "salvata", 6000);
  check(c.stato === "salvata" && quante("METOCLOPRAMIDE 10 MG") === 1, "«Invia ora»: partita col numero di prima, fatta una volta");
  via(tel);

  // d. il gestionale su un'altra area, e il pulsante «Terapia» spento (paziente in sola lettura): «Ferma: …», mai da sé
  for (const [caso, metti, togli, frase] of [
    ["un'altra area", () => { A.M.area = { k: "ps", da: "Alta intensità", a: "Bassa" }; }, () => { delete A.M.area; }, /^Ferma: Sul PC è aperta l'area «Alta intensità»/],
    ["il pulsante «Terapia» spento", () => { A.M.spento = SPENTO; }, () => { delete A.M.spento; }, /^Ferma: il gestionale mostra questo paziente in sola lettura: il pulsante «Terapia» è spento/],
  ]) {
    R.su = false;
    const d = await conferma("ketorolac 30 mg");
    metti();
    R.su = true;
    const f0 = quante("KETOROLAC 30 MG");
    await tel.f.gInvia(); await fine(tel);
    const sch = A.M.schedeTerapia;
    for (let i = 0; i < 3; i++) { avanti(30e3); await tel.f.gInvia(); await fine(tel); }
    check(d.stato === "attesa" && d.ferma && frase.test(tel.f.gStato(d)) && /Invia ora/.test(testo(tel.f.gCarteDi("E1"))) && A.M.schedeTerapia === sch && quante("KETOROLAC 30 MG") === f0,
      `${caso}: «${tel.f.gStato(d).slice(0, 110)}…», con «Invia ora» — niente premuto, e non riprova da sola`);
    const r = await rqDi(d.id), x = await chiediPc(d);
    check(r && r.fase === (caso === "un'altra area" ? "area" : "spento") && !r.esito && x.ok && x.dati.esito === "mai",
      `…il numero resta aperto (registro: fase «${r && r.fase}»), e «Chiedi al PC» direbbe «mai fatta» (${x.dati && x.dati.errore})`);
    togli();
    await tel.f.gInvia(); await fine(tel);
    check(d.stato === "attesa" && quante("KETOROLAC 30 MG") === f0, "…tolto l'intoppo sul PC: ancora niente da sé");
    tel.f.gOra(d.id);
    await finche(() => d.stato === "salvata", 6000);
    check(d.stato === "salvata" && quante("KETOROLAC 30 MG") === f0 + 1, "…«Invia ora»: lo stesso numero, fatta una volta");
    via(tel);
  }
  const SWT = SW.slice(SW.indexOf('if (msg.t === "ponteTerapiaFatto"'));
  check(/else if \(!ok && esito\.perche === "pulsante spento" && w && \(w\.fase === "apro" \|\| w\.fase === "rileggo"\)\) esito\.spento = true;/.test(SWT),
    "(ponteTerapiaFatto: `spento` solo dalla scheda dietro ferma prima di ogni clic — come l'area)");
}

console.log(`\ntelefono-coda-gestionale: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
