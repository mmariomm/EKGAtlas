#!/usr/bin/env node
/*
 * La coda delle modifiche proprie del telefono (3.97.1, richiesta del medico: «se trascino i pazienti e internet non
 * va, l'app non mi lascia trascinare gli altri e non mostra il cambio finché la connessione non torna»).
 *   - il telefono: le funzioni VERE della coda (public/ponte/app.js, da «la coda delle modifiche proprie» a «fine
 *     coda»), la cassa (IndexedDB) e la sua chiave non estraibile finte ma con la crittografia vera;
 *   - un ripetitore che fa da ponte, qui (né rete né Worker): giù = «Senza rete», su = il messaggio cifrato col canale
 *     vero (cripto.js) arriva al PC;
 *   - il PC: extension/ponte-sw.js VERO in una vm (chrome-finto.mjs) e, nella scheda del gestionale, ponteAzione VERA
 *     (src/core/75-ponte.js) su un PC finto (pazienti, mappa e «Da fare» inventati).
 * Prove: tre trascinamenti senza rete (tutti e tre subito, la coda su disco), riaperta l'app (ancora lì), la rete
 * che torna (ognuna una volta, fuse), il PC che ne rifiuta una (detto, e si torna a quello del PC), la stessa due
 * volte (fatta una), un PC per volta (e il cambio da sé con la coda), niente in chiaro in localStorage, una
 * scrittura del gestionale lenta che non ferma niente. Nomi inventati. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { discoNuovo, swNuovo, giri } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
const CORE = readFileSync(join(radice, "ps-app/src/core/75-ponte.js"), "utf8");
const taglia = (testo, da, a) => { const i = testo.indexOf(da), j = testo.indexOf(a, i); if (i < 0 || j < i) throw new Error("non trovato: " + da); return testo.slice(i, j); };
const pezzo = (da, a) => taglia(APP, da, a);
if (!globalThis.crypto) globalThis.crypto = webcrypto;
await import(join(radice, "public/ponte/cripto.js"));
const PC = globalThis.PonteCripto;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
const finche = async (f, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await attendi(10); } return false; };

// ------------------------------------------------------------------ il PC finto (la memoria del pannello)
function pcFinto(nome) {
  const M = { nome, paz: { E1: "ROSSI MARIO", E2: "BIANCHI ANNA", E3: "VERDI LUCA", E4: "NERI PIO" },
    posti: { E1: { tipo: "letto", id: "a1" }, E2: { tipo: "letto", id: "a2" } },
    df: { E1: [{ id: "d1", testo: "ECG di controllo", t: null, fatto: null }] }, fatte: [], lenta: null };
  const geo = { k: "alta", nome: "Alta", letti: [1, 2, 3, 4].map((i) => ({ id: "a" + i, c: i * 4, r: 0, w: 4, h: 5, nome: "Letto " + i })), aree: [{ id: "obi", c: 0, r: 6, w: 16, h: 4, nome: "OBI" }] };
  const ponteMappe = () => ({ vista: "alta", cols: 20, rows: 12, modifica: true, mappe: [{ ...geo, posti: Object.entries(M.posti).map(([ep, v]) => ({ ep, tipo: v.tipo, id: v.id })), ospiti: [] }] });
  const nomeDi = (v) => (v ? (v.tipo === "letto" ? geo.letti : geo.aree).find((x) => x.id === v.id).nome : "");
  const breve = (n) => `${n.split(" ")[0]} ${n.split(" ")[1][0]}.`;
  const pontePazienti = () => Object.entries(M.paz).map(([ep, n]) => ({ ep, nome: n, breve: breve(n), posto: nomeDi(M.posti[ep]), df: (M.df[ep] || []).map((x) => ({ ...x })) }));
  const PN = {
    pazModello: () => ({ pazienti: [], info: new Map() }),
    stanzaSposta: (ep, dove) => {
      M.fatte.push(`posto ${ep} ${dove}`);
      const [, tipo, id] = /^(letto|area):(.+?)@/.exec(dove) || [];
      if (!tipo) { delete M.posti[ep]; return; }
      if (tipo === "letto") for (const [x, v] of Object.entries(M.posti)) if (v.tipo === "letto" && v.id === id) delete M.posti[x];
      M.posti[ep] = { tipo, id };
    },
  };
  const dep = {
    PN, PROM_MAX: 10, ponteMappe, pontePazienti, triageOspiti: () => [],
    pontePaziente: (ep) => (M.paz[ep] ? { ep, name: M.paz[ep] } : null),
    dfDi: (ep) => (M.df[ep] || []).map((x) => ({ ...x })), dfAperte: (ep) => (M.df[ep] || []).filter((x) => !x.fatto),
    dfAggiungi: (ep, testo, o) => { M.fatte.push(`dfAggiungi ${ep} ${o.id}`); const x = { id: o.id, testo, t: null, fatto: null }; (M.df[ep] = M.df[ep] || []).push(x); return x; },
    dfSpunta: (ep, id, si) => { M.fatte.push(`dfSpunta ${ep} ${id} ${si}`); const x = (M.df[ep] || []).find((v) => v.id === id); if (!x) return null; x.fatto = si ? Date.now() : null; return x; },
    dfTogli: (ep, id) => { M.fatte.push(`dfTogli ${ep} ${id}`); M.df[ep] = (M.df[ep] || []).filter((v) => v.id !== id); return true; },
  };
  const nomi = Object.keys(dep);
  const { ponteAzione } = new Function(...nomi, taglia(CORE, "  const ponteDove = ", "  // ---- fine ponteAzione") + "\nreturn { ponteAzione };")(...nomi.map((k) => dep[k]));
  // la scheda del gestionale: `azione` con ponteAzione VERA; `cartellaSalva` (una scrittura del gestionale) lenta quanto si vuole
  const scheda = async (m) => {
    if (m.cmd === "azione") return ponteAzione(PN, m.args);
    if (m.cmd === "cartellaSalva") { await new Promise((r) => { M.lenta = r; }); return { ok: false, errore: "finita" }; }
    return { ok: false, errore: "Comando sconosciuto" };
  };
  return { M, ponteMappe, pontePazienti, scheda };
}
// il service worker VERO di quel PC, sul suo disco, con la sessione cifrata col telefono
// (`vecchio`: il ponte-sw.js della 3.99.3, dalla storia del repository — un PC non ancora aggiornato)
async function swDi(pc, disco = discoNuovo(), vecchio = null) {
  const ev = { addListener() {} };
  class PresaFinta { constructor() { this.readyState = 3; } send() {} close() {} addEventListener() {} }
  const sw = swNuovo(disco, {
    chrome: () => ({
      runtime: { id: "abc", onMessage: ev, onStartup: ev, onInstalled: ev, getURL: (p) => "chrome-extension://abc/" + p, getContexts: async () => [], getManifest: () => ({ version: "3.97.1" }) },
      tabs: { query: async () => [{ id: 7, url: "https://gestionale.finto/sa4pso/x", active: true, windowId: 1 }], sendMessage: async (id, m) => pc.scheda(m), create: async () => ({}), update: async () => ({}), get: async () => null, remove: async () => {}, onRemoved: ev, onUpdated: ev },
      windows: { getLastFocused: async () => ({ id: 1 }) }, alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: ev },
    }),
    globali: () => ({
      WebSocket: PresaFinta, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, self: {}, setInterval: () => 0, clearInterval: () => {},
      PSA_CASSA: new Map(), PONTE_HOST_FISSO: "https://ripetitore.finto", indexedDB: undefined,
      ordLeggi: async () => [], sulGestionale: () => true, leggibileOrd: () => true, corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n),
      KEY: (id) => "ref:" + id, REF_TTL: 6e5, stampaScelte: async () => null,
    }),
  });
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js"]) sw.carica("extension/" + f);
  if (vecchio) vm.runInContext(vecchio, sw.ctx, { filename: "ponte-sw.js@3.99.3" }); else sw.carica("extension/ponte-sw.js");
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

// ------------------------------------------------------------------ il ripetitore qui (giù / su), e i due PC
const R = { su: false, consegne: [], id: 0, chiusa: false, pcs: {} };
// (3.99.4) quello che il telefono manda davvero dopo 10 secondi dal tocco: le modifiche qui sotto «aspettano» 20 secondi
const indietro = (tel, ms = 20e3) => { for (const a of tel.S.azioni) a.quando -= ms; };
async function accendiPc(id, nome, vecchio = null) {
  const pc = pcFinto(nome), K = PC.casuale(32);
  pc.disco = discoNuovo(); pc.K = K;
  pc.sw = await swDi(pc, pc.disco, vecchio);
  pc.tel = await sessione(pc.sw, K);
  R.pcs[id] = pc;
  return pc;
}
const ERRDA = pezzo("  const errDa = ", "  // Un comando al PC.");
const errDa = new Function(ERRDA + "\nreturn errDa;")();
async function consegna(pcId, msg) {
  const pc = R.pcs[pcId];
  const f = await pc.tel.cifra(msg);
  await pc.sw.ev("ponteDati")(f);
  let d = null;
  await finche(() => (d = (pc.sw.ev("globalThis.__fuori") || []).find((o) => o.re === msg.id)));
  if (!d) throw Object.assign(new Error("Il PC non ha risposto in tempo"), { tempo: true, inviata: true });
  return d;
}

// ------------------------------------------------------------------ il telefono: la coda VERA
const SORG = pezzo("  const DISCO_K = ", "  async function discoScrivi") + pezzo("  function scritturaInVolo() {", "  // Le domande che aspettano")
  + pezzo("  // --------------------------------- la coda delle modifiche proprie", "  // ---- fine coda");
const ESPORTA = ["azCarica", "azPosto", "azDf", "azApplica", "azInvia", "azChip", "azStato", "azAnnulla", "azChiudi", "azSegno", "azTogliPc", "azPerse", "azAperteDi", "scritturaInVolo", "foglioCoda"];
function telefono(cassaM) {
  const T = { avvisi: [], render: 0, liste: 0, riaperto: 0, ls: [] };
  const S = { pcs: [{ id: "pcA", nome: "Box 3" }, { id: "pcB", nome: "Box 7" }], coppia: null, canale: null, fase: "pronta", pari: true, scarto: 0, azioni: [],
    mappa: null, mappaPc: null, mappaVista: null, azMemo: "", pazienti: null, triage: null, codaFoglio: false, attese: new Map(), coda: new Map() };
  // (la memoria del telefono: chi scrive in localStorage lo si vede — la coda non deve)
  const localStorage = { getItem: () => null, setItem: (k, v) => T.ls.push([k, v]), removeItem() {} };
  const W = {
    S, P: PC, esc, localStorage, senzaCassa: false, crypto: webcrypto, TEMPO: 30e3, document: { visibilityState: "visible" }, setInterval: () => 0,
    cassaLeggi: async (id) => (cassaM.has(id) ? cassaM.get(id) : null), cassaScrivi: async (id, v) => { cassaM.set(id, v); }, cassaTogli: async (id) => { cassaM.delete(id); },
    cassaFai: async (modo, fn) => { const r = fn({ getAllKeys: () => ({ result: [...cassaM.keys()] }) }); return r ? r.result : undefined; },
    render: () => { T.render++; }, avviso: (t, tono) => T.avvisi.push([t, tono]), riapri: () => { T.riaperto++; },
    pronto: () => R.su && !!S.canale && S.pari === true, inLinea: () => R.su,
    nomePc: (p) => (p && p.nome) || "PC", paziente: (ep) => (S.pazienti || []).find((p) => p.ep === ep) || null,
    cognome: (p) => String(p.breve || p.nome || "").replace(/\s[A-Z]\.$/, ""), alle: (t) => `alle ${new Date(t).toTimeString().slice(0, 5)}`,
    aggiornaRiga: (riga) => { const i = (S.pazienti || []).findIndex((p) => p.ep === riga.ep); if (i >= 0) S.pazienti[i] = riga; },
    // (rilegge l'elenco e la mappa dal PC in uso, se c'è la rete: come aggiornaLista)
    aggiornaLista: async () => { T.liste++; const pc = S.coppia && R.pcs[S.coppia.id]; if (R.su && pc) { S.pazienti = pc.pontePazienti(); S.mappa = pc.ponteMappe(); } },
    chiedi: async (cmd, args, tempo, auto, o = {}) => {
      if (!R.su) throw Object.assign(new Error("Senza rete: niente mandato al PC"), { nonInviata: true });
      if (R.chiusa) throw Object.assign(new Error("Sessione chiusa"), { chiusa: true });
      const msg = { id: ++R.id, cmd, ...args, ...(auto ? { auto: true } : {}), ...(o.rq ? { rq: o.rq } : {}) };
      const pc = S.coppia.id;
      R.consegne.push({ pc, msg });
      const a = { msg, propria: !!o.propria };
      S.attese.set(msg.id, a);
      try {
        const d = await consegna(pc, msg);
        R.consegne.at(-1).risposta = d;
        if (d.ok) return d.dati;
        throw errDa(d);
      } finally { S.attese.delete(msg.id); }
    },
  };
  const nomi = Object.keys(W);
  const f = new Function(...nomi, SORG + `\nreturn { ${ESPORTA.join(", ")} };`)(...nomi.map((k) => W[k]));
  return { S, T, W, f };
}
const usa = (tel, id) => { const S = tel.S; S.coppia = S.pcs.find((p) => p.id === id); S.canale = {}; S.fase = "pronta"; S.mappa = null; S.pazienti = null; tel.f.azApplica(); };
const dov = (S, ep) => { for (const m of S.mappa.mappe) for (const x of [...m.posti, ...(m.ospiti || [])]) if (x.ep === ep) return `${x.tipo}:${x.id}`; return "tray"; };
const finito = (tel, pc) => finche(() => !tel.S.azioni.some((a) => a.pc === pc && (a.stato === "attesa" || a.stato === "invio")));
const solo = (pc) => R.consegne.filter((c) => c.pc === pc && c.msg.cmd === "azione");
const no0 = () => R.consegne.filter((c) => c.risposta && /Invio dalla coda non valido/.test(c.risposta.errore || ""));

const cassaM = new Map();
const A = await accendiPc("pcA", "Box 3"), B = await accendiPc("pcB", "Box 7");

// ================================================================== 1. tre trascinamenti senza rete
console.log("\nsenza rete: tre trascinamenti, tutti e tre subito, e la coda su disco");
let tel = telefono(cassaM);
usa(tel, "pcA");
tel.S.pazienti = A.pontePazienti(); tel.S.mappa = A.ponteMappe();   // (l'ultima copia del PC: vista prima che la rete cadesse)
R.su = false;
const t0 = Date.now();
const x1 = tel.f.azPosto("E1", "letto:a3@alta"), x2 = tel.f.azPosto("E2", "area:obi@alta"), x3 = tel.f.azPosto("E3", "letto:a4@alta");
tel.f.azApplica();
check(!!x1 && !!x2 && !!x3 && Date.now() - t0 < 200, "tre trascinamenti uno dopo l'altro: nessuno aspetta il PC (niente «occupato», niente rotella)");
check(dov(tel.S, "E1") === "letto:a3" && dov(tel.S, "E2") === "area:obi" && dov(tel.S, "E3") === "letto:a4", `tutti e tre a schermo subito: ${["E1", "E2", "E3"].map((e) => dov(tel.S, e)).join(", ")}`);
check(["E1", "E2", "E3"].every((e) => tel.f.azSegno(e) === "attesa"), "ognuno col suo segno «non ancora salvato»");
check(tel.S.pazienti.find((p) => p.ep === "E2").posto === "OBI" && tel.S.pazienti.find((p) => p.ep === "E1").posto === "Letto 3", "anche l'elenco dice il posto nuovo");
check(/3 in attesa di connessione/.test(tel.f.azChip()), `in testata: «${(/<span>([^<]*)</.exec(tel.f.azChip()) || [])[1]}»`);
check(!R.consegne.length && tel.T.avvisi.every(([, t]) => t !== "err"), "niente mandato, niente errori");
await attendi(50);
const cassaDopo = cassaM.get("coda:pcA");
check(!!cassaDopo && cassaDopo.iv && cassaDopo.ct && !("l" in cassaDopo), "la coda su disco: nella cassa, «coda:pcA», cifrata ({ iv, ct })");
// niente in chiaro
const byte = new Uint8Array(cassaDopo.ct.buffer || cassaDopo.ct), chiaro = Buffer.from(byte).toString("latin1");
check(!/ROSSI|BIANCHI|VERDI|Letto|OBI/.test(chiaro), "nei byte della cassa nessun nome, nessun posto");
check(tel.T.ls.length === 0, "localStorage: niente (la coda non ci scrive)");
const chiave = cassaM.get("copia.chiave");
let estraibile = true;
try { await webcrypto.subtle.exportKey("raw", chiave); } catch { estraibile = false; }
check(chiave && !chiave.extractable && !estraibile, "la chiave è quella della copia su disco: non estraibile");

// la seconda volta lo stesso paziente, e di nuovo: una sola (l'ultima)
tel.f.azPosto("E1", "letto:a4@alta");
tel.f.azPosto("E1", "area:obi@alta");
tel.f.azApplica();
const diE1 = tel.S.azioni.filter((a) => a.ep === "E1");
check(diE1.length === 1 && diE1[0].dove === "area:obi@alta" && diE1[0].base.dove === "letto:a1@alta", `E1 spostato tre volte: una modifica sola, l'ultima, da dov'era sul PC (${diE1.map((a) => a.dove).join(",")})`);
// …e chi era nel letto 4 (E3, in coda) ora è senza posto, sul telefono: E1 ci era passato — no, E1 è andato in OBI: E3 resta lì
check(dov(tel.S, "E3") === "letto:a4" && dov(tel.S, "E1") === "area:obi", "le altre restano com'erano");
// tornato dov'era prima di partire: niente
tel.f.azPosto("E4", "letto:a2@alta"); tel.f.azApplica();
check(tel.S.azioni.some((a) => a.ep === "E4") && dov(tel.S, "E2") === "area:obi", "E4 nel letto 2 (libero sul telefono: BIANCHI è in OBI)");
tel.f.azPosto("E4", "tray"); tel.f.azApplica();
check(!tel.S.azioni.some((a) => a.ep === "E4") && dov(tel.S, "E4") === "tray", "…e tolto prima di partire: nessuna modifica (tornato dov'era)");

// «Da fare» senza rete: una voce nuova, subito; e una cancellata prima di partire non parte
const n1 = tel.f.azDf("dfAggiungi", "E2", { testo: "emocromo alle 16" });
tel.f.azApplica();
const rigaE2 = tel.S.pazienti.find((p) => p.ep === "E2");
check(rigaE2.df.some((x) => x.id === n1.pid && x.testo === "emocromo alle 16") && tel.f.azSegno("E2", n1.pid) === "attesa", "«Da fare» nuova: subito nella lista, col segno");
const n2 = tel.f.azDf("dfAggiungi", "E3", { testo: "chiamare il cardiologo" });
tel.f.azApplica();
tel.f.azDf("dfTogli", "E3", { pid: n2.pid }); tel.f.azApplica();
check(!tel.S.azioni.some((a) => a.ep === "E3" && a.tipo !== "posto") && !(tel.S.pazienti.find((p) => p.ep === "E3").df || []).some((x) => x.id === n2.pid), "una voce nuova cancellata prima di partire: il PC non la vede mai");
const sp = tel.f.azDf("dfSpunta", "E1", { pid: "d1", si: true }); tel.f.azApplica();
check(sp && tel.S.pazienti.find((p) => p.ep === "E1").df.find((x) => x.id === "d1").fatto > 0, "la spunta: subito");
await attendi(30);

// ================================================================== 2. l'app riaperta
console.log("\nl'app chiusa e riaperta: la coda è ancora lì");
tel = telefono(cassaM);
await tel.f.azCarica();
usa(tel, "pcA");
tel.S.pazienti = A.pontePazienti(); tel.S.mappa = A.ponteMappe();   // (la copia su disco del PC: senza la coda sopra)
tel.f.azApplica();
const tipi = tel.S.azioni.map((a) => `${a.tipo} ${a.ep}`).join(", ");
check(tel.S.azioni.length === 5 && tel.S.azioni.every((a) => a.stato === "attesa"), `5 in attesa (${tipi})`);
check(dov(tel.S, "E1") === "area:obi" && dov(tel.S, "E2") === "area:obi" && dov(tel.S, "E3") === "letto:a4" && tel.S.pazienti.find((p) => p.ep === "E2").df.some((x) => x.testo === "emocromo alle 16"),
  "a schermo come prima di chiudere: la copia del PC con la coda sopra");
check(/5 in attesa di connessione/.test(tel.f.azChip()), "in testata: «5 in attesa di connessione»");
const lista = tel.f.foglioCoda.call(null);
tel.S.codaFoglio = true;
const fg = tel.f.foglioCoda();
check(/ROSSI → OBI/.test(fg) && /«Box 3»/.test(fg) && (fg.match(/data-a="azannulla"/g) || []).length === 5 && /In attesa di connessione/.test(fg) && /Ad app chiusa non parte niente/.test(fg),
  "la lista: che cosa, quando, per quale PC, com'è, «Annulla» su ognuna — e che ad app chiusa non parte niente");
check(lista === "", "(chiusa, la lista non c'è)");
tel.S.codaFoglio = false;

// ================================================================== 3. la rete torna
console.log("\nla rete torna: ognuna una volta, nell'ordine, fuse");
indietro(tel);   // (fatte senza rete più di 10 secondi fa: partono come «dalla coda», com'è davvero)
R.su = true;
// (nel frattempo, sul PC, BIANCHI ANNA è stata spostata nel letto 4: la sua modifica è di prima — il PC la rifiuta;
//  e la voce «ECG di controllo» se n'è andata: la spunta non si applica)
A.M.posti.E2 = { tipo: "letto", id: "a4" };
A.M.df.E1 = [];
await tel.f.azInvia();
await finito(tel, "pcA");
const az = solo("pcA").map((c) => c.msg);
check(az.length === 5 && new Set(az.map((m) => m.aid)).size === 5, `cinque comandi «azione» al PC, uno per modifica (${az.map((m) => `${m.tipo} ${m.ep}`).join(", ")})`);
check(az.map((m) => `${m.tipo} ${m.ep}`).join(",") === tipi.replace(/, /g, ","), "nell'ordine in cui il medico le ha fatte");
check(az.every((m) => m.rq === m.aid && m.base), "ognuna col suo numero (e la stessa come numero della scrittura) e con quello che il telefono aveva visto");
check(az.every((m) => m.daCoda === true && !("coda" in m) && m.auto === true), "(3.99.4) partite 20 secondi dopo il tocco: «daCoda», mai «coda» (la porta delle scritture nel gestionale non le riguarda)");
check(!no0(A.disco).length, "sul PC nessuna «Invio dalla coda non valido»");
check(A.M.fatte.filter((x) => x.startsWith("posto")).join("|") === "posto E1 area:obi@alta", `sul PC un posto, una volta (E1 spostato tre volte: una modifica); le altre due rifiutate (${A.M.fatte.join(" | ")})`);
check(A.M.posti.E1.id === "obi" && !A.M.posti.E3 && A.M.df.E2.some((x) => x.testo === "emocromo alle 16"), "il PC ha le modifiche fatte, e solo quelle");
const no = tel.S.azioni.filter((a) => a.stato === "no");
check(no.length === 3 && no.some((a) => a.ep === "E2" && /spostato sul PC nel frattempo: ora è in Letto 4/.test(a.motivo)), `BIANCHI: «Non applicata: ${(no.find((a) => a.ep === "E2") || {}).motivo}»`);
check(no.some((a) => a.tipo === "dfSpunta" && /la voce non c'è più sul PC/.test(a.motivo)), "la spunta di una voce che sul PC non c'è più: «Non applicata: la voce non c'è più sul PC»");
// VERDI nel letto 4: sul PC intanto c'è BIANCHI — un letto è di uno solo, e il telefono l'aveva visto libero
check(no.some((a) => a.ep === "E3" && /Letto 4 è stato occupato sul PC nel frattempo/.test(a.motivo)), `VERDI nel letto 4, che sul PC intanto ha preso BIANCHI: «Non applicata: ${(no.find((a) => a.ep === "E3") || {}).motivo}»`);
tel.f.azApplica();
await finche(() => tel.T.liste > 0, 2000);
tel.f.azApplica();
check(dov(tel.S, "E2") === "letto:a4" && dov(tel.S, "E3") === "tray" && tel.S.pazienti.find((p) => p.ep === "E1").df.every((x) => x.id !== "d1"), "a schermo si torna a quello che ha il PC (BIANCHI nel letto 4, la voce sparita)");
check(tel.T.avvisi.some(([t, tono]) => /^Non applicata: /.test(t) && tono === "err") && /3 non applicate/.test(tel.f.azChip()), "detto subito, e resta in testata finché non lo chiudi: «3 non applicate»");
tel.S.codaFoglio = true;
check(/Non applicata: spostato sul PC nel frattempo/.test(tel.f.foglioCoda()) && /data-a="azok"/.test(tel.f.foglioCoda()), "nella lista: «Non applicata: <perché>», con «OK»");
for (const a of [...no]) tel.f.azChiudi(a.id);
tel.S.codaFoglio = false;
check(!tel.S.azioni.some((a) => a.stato === "no"), "chiuse con «OK»: via");
check(tel.S.azioni.every((a) => a.stato === "salvata") && /Salvato/.test(tel.f.azChip()), `le altre: «Salvato», per un attimo (${tel.f.azChip().replace(/<[^>]+>/g, "").trim()})`);
await attendi(2700);
check(!tel.S.azioni.length && tel.f.azChip() === "", "poi niente: la testata torna com'era");
await attendi(30);
check(!cassaM.has("coda:pcA"), "e su disco niente più coda");

// ================================================================== 4. la stessa due volte
console.log("\nla stessa modifica arrivata due volte: fatta una");
{
  const fatte = A.M.fatte.length;
  R.su = true;
  const x = tel.f.azPosto("E4", "letto:a2@alta");
  await finito(tel, "pcA");
  const msg = solo("pcA").at(-1).msg;
  check(A.M.fatte.length === fatte + 1, "fatta una volta");
  // rimandata uguale (la risposta persa per strada): nella stessa sessione…
  const d1 = await consegna("pcA", { ...msg, id: ++R.id });
  // …in una sessione nuova (il telefono tornato dopo i 3 minuti)…
  A.tel = await sessione(A.sw, A.K);
  const d2 = await consegna("pcA", { ...msg, id: ++R.id });
  // …e dopo un riavvio del service worker (la memoria va, il disco resta)
  A.sw = await (async () => { A.sw.riavvia(); return swDi(A, A.disco); })();
  A.tel = await sessione(A.sw, A.K);
  const d3 = await consegna("pcA", { ...msg, id: ++R.id });
  check(A.M.fatte.length === fatte + 1, `rimandata tre volte (la stessa sessione, una nuova, dopo il riavvio): sul PC ancora una volta sola (${A.M.fatte.slice(fatte).join(" | ")})`);
  check(d1.ok && d2.ok && d3.ok && d2.dati.doppia && d3.dati.doppia, "ogni volta la stessa risposta: fatta (e «doppia» quando la ricorda)");
  const ricordo = A.disco.local["ponte.azioni"] || {};
  check(!!ricordo[x.id] && !/ROSSI|BIANCHI|VERDI|NERI|MARIO|ANNA|LUCA|PIO|"E[1-4]"/.test(JSON.stringify(ricordo)), "sul PC si ricorda il numero e l'esito (storage.local): mai un nome, mai l'episodio");
  // e due insieme, prima che la prima abbia finito: una sola
  const y = { id: ++R.id, cmd: "azione", aid: "aDOPPIA00000000", rq: "aDOPPIA00000000", tipo: "dfAggiungi", ep: "E4", pid: "tDOPPIA0", testo: "ecg", base: {} };
  const [r1, r2] = await Promise.all([consegna("pcA", y), consegna("pcA", { ...y, id: ++R.id })]);
  check(r1.ok && r2.ok && A.M.fatte.filter((f) => f === "dfAggiungi E4 tDOPPIA0").length === 1, "due insieme con lo stesso numero: una sola voce");
  await attendi(2700);
}

// ================================================================== 5. un PC per volta, e il cambio da sé
console.log("\nogni modifica va solo al suo PC; il cambio di PC (anche da sé) non la perde e non la sposta");
{
  R.su = false;
  const prima = R.consegne.length;
  const xa = tel.f.azPosto("E3", "letto:a1@alta");
  check(!!xa && xa.pc === "pcA", "senza rete, su «Box 3»: in coda per «Box 3»");
  // il cambio da sé (3.96.7): «Box 3» non risponde, «Box 7» sì — una modifica della coda non è «un invio in corso»
  tel.S.attese.set(99, { msg: { rq: "r" }, propria: true });
  check(tel.f.scritturaInVolo() === false, "una modifica della coda in volo non ferma il cambio di PC («Finisce l'invio in corso» è per il gestionale)");
  tel.S.attese.set(98, { msg: { rq: "o" }, propria: false });
  check(tel.f.scritturaInVolo() === true, "…un ordine in volo sì, come prima");
  tel.S.attese.clear();
  R.su = true;
  usa(tel, "pcB");
  tel.S.pazienti = B.pontePazienti(); tel.S.mappa = B.ponteMappe();
  tel.f.azApplica();
  check(dov(tel.S, "E3") === "tray", "su «Box 7» la mappa è la sua: la modifica per «Box 3» non ci va sopra");
  check(/1 in attesa di «Box 3»/.test(tel.f.azChip()) && tel.f.azStato(xa) === "In attesa di «Box 3»", `in testata e nella lista: «${tel.f.azStato(xa)}»`);
  await tel.f.azInvia();
  check(R.consegne.length === prima && !B.M.fatte.length, "niente mandato a «Box 7»");
  const xb = tel.f.azPosto("E1", "letto:a2@alta");
  await finito(tel, "pcB");
  check(solo("pcB").length === 1 && solo("pcB")[0].msg.aid === xb.id && B.M.fatte.join() === "posto E1 letto:a2@alta", "una modifica fatta su «Box 7» va a «Box 7», e solo lei");
  check(tel.S.azioni.find((a) => a.id === xa.id).stato === "attesa", "quella per «Box 3» aspetta ancora");
  // la sessione che cade mentre una va (il cambio di PC chiude le attese): resta in coda, non si perde
  usa(tel, "pcA");
  tel.S.pazienti = A.pontePazienti(); tel.S.mappa = A.ponteMappe();
  R.chiusa = true;
  await tel.f.azInvia();
  check(tel.S.azioni.find((a) => a.id === xa.id).stato === "attesa", "la sessione chiusa a metà: la modifica torna in attesa (non persa)");
  R.chiusa = false;
  tel.S.azioni.find((a) => a.id === xa.id).dopo = 0;
  await tel.f.azInvia();
  await finito(tel, "pcA");
  check(A.M.posti.E3 && A.M.posti.E3.id === "a1" && !B.M.posti.E3, "tornati su «Box 3»: arriva a «Box 3», mai a «Box 7»");
  await attendi(2700);
}

// ================================================================== 6. una scrittura del gestionale lenta non ferma niente
console.log("\nuna scrittura del gestionale lenta (la cartella) non ferma le modifiche proprie");
{
  R.su = true;
  // sul telefono: una scrittura del gestionale che aspetta (col suo numero, non della coda)
  tel.S.attese.set(500, { msg: { cmd: "cartellaSalva", rq: "rqcartella" }, propria: false });
  // sul PC: la stessa, ferma nella scheda
  const lenta = consegna("pcA", { id: ++R.id, cmd: "cartellaSalva", rq: "rqcartella1", ep: "E1", campi: { ANAMNESI: { prima: "", dopo: "dolore toracico" } } }).catch((e) => e);
  await finche(() => !!A.M.lenta, 2000);
  const t1 = Date.now();
  const x = tel.f.azPosto("E2", "letto:a3@alta");
  tel.f.azApplica();
  check(!!x && dov(tel.S, "E2") === "letto:a3", "il trascinamento si fa e si vede subito");
  await finito(tel, "pcA");
  check(A.M.posti.E2.id === "a3" && tel.S.azioni.find((a) => a.id === x.id).stato === "salvata" && Date.now() - t1 < 3000, "e il PC lo salva mentre la cartella sta ancora andando");
  check(!!A.M.lenta, "(la cartella è ancora lì che aspetta)");
  A.M.lenta(); await lenta;
  tel.S.attese.clear();
  await attendi(2700);
}

// ================================================================== 7. un PC di prima, e «Dimentica»
console.log("\nun PC di prima (non conosce «azione»): il comando di sempre; «Dimentica» con la coda");
{
  const T2 = telefono(new Map());
  usa(T2, "pcA");
  T2.S.pazienti = A.pontePazienti(); T2.S.mappa = A.ponteMappe();
  const chiesti = [];
  R.su = true;
  const W2 = { ...T2.W, chiedi: async (cmd, args, tempo, auto, o) => { chiesti.push({ cmd, args, rq: o && o.rq }); if (cmd === "azione") throw errDa({ ok: false, errore: "Comando sconosciuto" }); return A.ponteMappe(); } };
  const nomi = Object.keys(W2);
  const f2 = new Function(...nomi, SORG + `\nreturn { ${ESPORTA.join(", ")} };`)(...nomi.map((k) => W2[k]));
  const x = f2.azPosto("E4", "letto:a4@alta");
  await finche(() => T2.S.azioni.every((a) => a.stato !== "attesa" && a.stato !== "invio"));
  check(chiesti.map((c) => c.cmd).join(",") === "azione,posto" && chiesti[1].rq === x.id && chiesti[1].args.dove === "letto:a4@alta", `prima «azione» (sconosciuto), poi «posto» col numero della modifica (${chiesti.map((c) => c.cmd).join(", ")})`);
  check(T2.S.coppia.azVecchio === true && T2.S.azioni[0].stato === "salvata", "e da lì, per questo PC, il comando di sempre");
  // «Dimentica» / «Disinstalla» / «Scollega» lo dicono prima
  check(tel.f.azPerse(1) === "1 modifica non salvata andrà persa" && tel.f.azPerse(3) === "3 modifiche non salvate andranno perse", "le parole: «3 modifiche non salvate andranno perse»");
  const DIM = taglia(APP, "  async function dimenticaPc(id) {", "  // Dopo l'attivo");
  check(/azAperteDi\(id\)\.length/.test(DIM) && /tocca di nuovo «Dimentica»/.test(DIM) && /azTogliPc\(id\)/.test(taglia(APP, "  function dimTogliPc(p) {", "  // Dopo l'attivo")),
    "«Dimentica» con modifiche in coda: prima lo dice, e va toccato di nuovo; dimenticato, la sua coda va via");
  check(/azPerse\(azAperteDi\(x\.id\)\.length\)/.test(APP) && /Scollego\? \$\{S\.coppia && azAperteDi/.test(APP), "«Disinstalla» e «Scollega il PC» lo dicono nella loro conferma");
  const cm = new Map();
  const T3 = telefono(cm);
  usa(T3, "pcB"); T3.S.pazienti = B.pontePazienti(); T3.S.mappa = B.ponteMappe();
  R.su = false;
  T3.f.azPosto("E2", "letto:a3@alta");
  await attendi(30);
  check(cm.has("coda:pcB") && T3.f.azAperteDi("pcB").length === 1, "(una in coda per «Box 7»)");
  T3.f.azTogliPc("pcB");
  await attendi(30);
  check(!cm.has("coda:pcB") && !T3.S.azioni.length, "dimenticato «Box 7»: la sua coda via, anche dal disco");
  // «Annulla» su una in attesa: torna com'era, niente al PC
  T3.f.azApplica();
  const y = T3.f.azPosto("E1", "area:obi@alta"); T3.f.azApplica();
  check(dov(T3.S, "E1") === "area:obi", "(ROSSI in OBI, in attesa)");
  T3.f.azAnnulla(y.id); T3.f.azApplica();
  check(dov(T3.S, "E1") === B.ponteMappe().mappe[0].posti.find((p) => p.ep === "E1").tipo + ":" + B.ponteMappe().mappe[0].posti.find((p) => p.ep === "E1").id && !T3.S.azioni.length, "«Annulla»: si torna a quello che ha il PC, e niente parte");
}

// ================================================================== 8. dopo 10 secondi, contro un PC 3.98.5–3.99.3 e uno nuovo
console.log("\n(3.99.4) le modifiche partite dopo 10 secondi arrivano: al PC di prima (3.99.3, il suo ponte-sw.js vero) e al nuovo");
{
  // fino alla 3.99.3 il telefono mandava `coda: true` e il PC la fermava alla porta delle scritture nel gestionale —
  // «Invio dalla coda non valido: niente fatto», e il telefono riprovava per 12 ore. Il PC 3.99.3 resta così: col
  // telefono nuovo (`daCoda`) le fa.
  const radiceGit = join(radice, ".");
  let vecchio = null;
  try { vecchio = execFileSync("git", ["-C", radiceGit, "show", "6545a76:ps-app/extension/ponte-sw.js"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { vecchio = null; }
  check(!!vecchio && /ponteCodaGate/.test(vecchio) && /if \(d\.coda !== undefined\) \{ const no = ponteCodaGate/.test(vecchio), "(il ponte-sw.js della 3.99.3, dalla storia: la porta per ogni `coda`)");
  if (vecchio) {
    const V = await accendiPc("pcV", "Box 9", vecchio);
    const tv = telefono(new Map());
    tv.S.pcs.push({ id: "pcV", nome: "Box 9" });
    usa(tv, "pcV");
    tv.S.pazienti = V.pontePazienti(); tv.S.mappa = V.ponteMappe();
    R.su = false;
    const p1 = tv.f.azPosto("E3", "letto:a3@alta"), d1 = tv.f.azDf("dfSpunta", "E1", { pid: "d1", si: true });
    indietro(tv);
    R.su = true;
    await tv.f.azInvia();
    await finito(tv, "pcV");
    const mandate = solo("pcV").map((c) => c.msg);
    check(!!p1 && !!d1 && mandate.length === 2 && mandate.every((m) => m.daCoda === true && !("coda" in m)), "il telefono nuovo, 20 secondi dopo il tocco: «daCoda»");
    check(V.M.posti.E3 && V.M.posti.E3.id === "a3" && V.M.df.E1[0].fatto > 0 && tv.S.azioni.every((a) => a.stato === "salvata"),
      `il PC 3.99.3 le fa: il posto e la spunta, «Salvato» (${tv.S.azioni.map((a) => a.stato).join(",")})`);
    // …e cosa succedeva prima: lo stesso comando con `coda: true` (il telefono 3.99.3) al PC 3.99.3
    const r = await consegna("pcV", { id: ++R.id, cmd: "azione", aid: "aVECCHIO0000000", rq: "aVECCHIO0000000", tipo: "posto", ep: "E4", dove: "area:obi@alta", base: { dove: "tray", occ: "" }, coda: true, auto: true });
    check(!r.ok && /Invio dalla coda non valido/.test(r.errore), `(il difetto, sul PC 3.99.3 col telefono di prima: «${r.errore}»)`);
  }
  // il PC nuovo: anche `coda: true` (un telefono 3.98.5–3.99.3 ancora aperto) passa — la porta è solo per il gestionale
  const n0 = A.M.fatte.length;
  const r2 = await consegna("pcA", { id: ++R.id, cmd: "azione", aid: "aCODAVERA000000", rq: "aCODAVERA000000", tipo: "posto", ep: "E4", dove: "area:obi@alta", base: { dove: A.M.posti.E4 ? `letto:${A.M.posti.E4.id}@alta` : "tray", occ: "" }, coda: true, auto: true });
  check(r2.ok && A.M.fatte.length === n0 + 1 && A.M.posti.E4.id === "obi", `il PC nuovo, col telefono di prima (\`coda: true\`): fatta (${JSON.stringify(r2).slice(0, 80)})`);
  await attendi(2700);
}

console.log(`\ntelefono-coda: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
