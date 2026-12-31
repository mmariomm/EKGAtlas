#!/usr/bin/env node
/*
 * L'annuncio al registro dei PC (3.99.5): un PC che si usa non sparisce da Dispositivi, e un annuncio che non riesce si
 * vede e si riprova. Il codice VERO: registro-sw.js, aggiorna.js (la sveglia), stazione-sw.js e infermeria-sw.js nel
 * service worker finto (chrome-finto.mjs), il registro del ripetitore (worker/ponte-logica.js), le parole delle due
 * pagine (annuncio.js), le funzioni del telefono (public/ponte/app.js) e del pannello (42-panel-classe.js).
 * L'orologio è finto, la rete anche. Nomi inventati. (npm run test:nodo)
 */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { discoNuovo, swNuovo, giri, leggi, sveglieFinte } from "./chrome-finto.mjs";
import { Registro } from "../../../worker/ponte-logica.js";

process.env.TZ = "Europe/Rome";
let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const MIN = 60e3, ORA = 3600e3, G = 24 * ORA;
const T0 = new Date(2026, 11, 14, 8, 0, 0).getTime();

// Un PC con l'annuncio vero. `solo`: la Stampa Infermeria (con la stazione, la Tabella e la sveglia dell'aggiornamento).
// P.rete: "ok" | "giu" | un numero (lo stato HTTP che risponde); P.gestionale: una scheda aperta; P.file: installata.json.
function pc({ solo = false, disco = discoNuovo(), file = null, relay = new Registro({ leggi: () => null, scrivi: () => {}, ip: new Map() }) } = {}) {
  const P = { ora: T0, rete: "ok", gestionale: true, file, disco, relay, post: [], messaggi: [], cambi: [], note: [], errori: [] };
  P.sveglie = sveglieFinte(() => P.ora);
  class DataFinta extends Date { constructor(...a) { super(...(a.length ? a : [P.ora])); } static now() { return P.ora; } }
  class PresaFinta { constructor() { this.readyState = 3; } send() {} close() {} addEventListener() {} }
  const ev = { addListener() {} };
  const fetchFinto = async (u, o = {}) => {
    if (u === "chrome-extension://abc/installata.json") { if (!P.file) return { ok: false, status: 404 }; const t = JSON.stringify(P.file); return { ok: true, status: 200, json: async () => JSON.parse(t) }; }
    if (u !== "https://ripetitore.finto/ponte/registro") throw new Error("niente rete");
    const c = JSON.parse(o.body);
    P.post.push({ ts: P.ora, ...c });
    if (P.rete === "giu") throw new TypeError("Failed to fetch");
    if (P.rete !== "ok") return { ok: false, status: P.rete };
    const r = P.relay.annuncia(o.body, "10.0.0.1", P.ora);
    return { ok: r.stato === 200, status: r.stato };
  };
  const opz = {
    chrome: () => ({
      runtime: { id: "abc", onMessage: { addListener: (f) => P.messaggi.push(f) }, onStartup: { addListener: (f) => { P.avvio = f; } }, onInstalled: ev, getURL: (p) => "chrome-extension://abc/" + p,
        getManifest: () => ({ version: "3.99.5" }), getContexts: async () => [], getPlatformInfo: async () => ({}) },
      tabs: { query: async () => [], sendMessage: async () => null, create: async () => ({}), get: async () => null, onRemoved: ev, onUpdated: ev },
      alarms: { create: (...a) => P.sveglie.create(...a), get: (...a) => P.sveglie.get(...a), clear: (...a) => P.sveglie.clear(...a), onAlarm: { addListener: (f) => P.sveglie.onAlarm.addListener(f) } },
      action: { onClicked: ev, setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
      management: { uninstallSelf: async () => { P.tolta = true; }, getSelf: async () => ({ installType: "development" }) }, scripting: { executeScript: async () => [] },
    }),
    globali: () => ({
      Date: DataFinta, WebSocket: PresaFinta, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, AbortController, AbortSignal, setInterval: () => 0, clearInterval: () => {},
      self: solo ? { PSA_SOLO_STAZIONE: true, PSA_SOLA_LETTURA: true, PSA_INFERMERIA: true } : {}, fetch: fetchFinto, PSA_CASSA: new Map(), PONTE_HOST_FISSO: "", indexedDB: undefined, performance: { now: () => 0 },
      caches: { keys: async () => [], delete: async () => true, open: async () => ({ match: async () => null }) }, corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), b64: () => "", SA4: "https://x",
      ospite: async () => ({ ok: false }), stampaPdf: async () => ({ ok: true, esito: "stampato", stampante: "finta", copie: 1 }), ruotaDi: () => 0, altaDi: () => "", STAMPA_PDF_MAX: 15e6,
      psaGestionale: async () => P.gestionale, ponteIndirizzo: async () => "https://ripetitore.finto",
      ...(solo ? { segnaErrore: (tipo, dati) => { P.errori.push({ tipo, dati }); return Promise.resolve(); } } : { ponteNota: (t) => P.note.push(t) }),
    }),
  };
  P.accendi = async () => {
    if (P.sw) P.sw.vivo = false;
    P.messaggi.length = 0;
    P.sw = swNuovo(disco, opz);
    // (gli ascoltatori di storage: come Chrome, dopo ogni scrittura)
    const set = P.sw.ctx.chrome.storage.local.set;
    P.sw.ctx.chrome.storage.onChanged.addListener = (f) => P.cambi.push(f);
    P.cambi.length = 0;
    P.sw.ctx.chrome.storage.local.set = async (o) => { await set(o); const ch = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { newValue: v }])); for (const f of P.cambi) f(ch, "local"); };
    for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", ...(solo ? ["aggiorna.js", "stazione-sw.js", "infermeria-sw.js"] : []), "registro-sw.js"]) P.sw.carica("extension/" + f);
    await giri(40);
  };
  P.passa = async (ms, passo = 15 * MIN) => { for (const fine = P.ora + ms; P.ora < fine;) { P.ora = Math.min(fine, P.ora + passo); P.sveglie.scatta(); await giri(12); } };
  P.manda = async (msg, sender) => { let r; for (const f of P.messaggi) f(msg, sender, (x) => { r = x; }); await giri(40); return r; };
  P.gesto = () => P.manda({ t: "ponteSveglia" }, { id: "abc", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 1 } });
  P.righe = () => JSON.parse(P.relay.elencoPer("9.9.9.9", P.ora, "").corpo).pc;
  P.riusciti = () => P.post.length;
  return P;
}
const PAGINA = { id: "abc", url: "chrome-extension://abc/ponte-prova.html" };

console.log("\nuna Stampa Infermeria che resta installata: 8 giorni accesa, la sua pagina chiusa, nessuno la usa");
{
  const P = pc({ solo: true, file: { da: "installa.cmd", quando: T0, nome: "Sala rossa", tieni: true } });
  await P.accendi();
  await P.sw.ev("annForse({ evento: true })");
  check(P.post.length === 1 && P.righe().length === 1 && P.righe()[0].nome === "Sala rossa", "installata: annunciata («Sala rossa»)");
  await P.passa(8 * G);
  check(P.righe().length === 1 && P.righe()[0].kind === "stazione" && !P.tolta, `dopo 8 giorni è ancora nel registro (prima ne usciva dopo 7) — con ${P.post.length} annunci in tutto`);
  const salti = P.post.slice(1).map((x, i) => x.ts - P.post[i].ts);
  check(P.post.length <= 17 && salti.every((x) => x >= 12 * ORA && x <= 12 * ORA + 30 * MIN), "…il segno di vita: uno ogni 12 ore, mai più spesso");
}

console.log("\n…e quando la si usa: un foglio, la Tabella, la mappa — al più ogni 30 minuti");
{
  const P = pc({ solo: true, file: { da: "installa.cmd", quando: T0, nome: "Sala rossa", tieni: true } });
  P.disco.local.stampa = { etichette: "E", a4: "A" };
  await P.accendi();
  await P.sw.ev("annForse({ evento: true })");
  const foglio = async () => { await P.sw.ev("stzStampaOra")("foglio-" + P.ora, { tipo: "a4", copie: 1 }, Buffer.from("%PDF-1.4").toString("base64")); await giri(40); };
  P.ora += 29 * MIN; await foglio();
  check(P.post.length === 1, "un foglio dopo 29 minuti: niente (il limite dei 30 minuti)");
  P.ora += 2 * MIN; await foglio();
  check(P.post.length === 2, "un foglio dopo 31: si annuncia");
  for (let i = 0; i < 20; i++) { P.ora += MIN; await foglio(); }
  check(P.post.length === 2, "venti fogli nei venti minuti dopo: nessun annuncio in più");
  P.ora += 31 * MIN;
  const r = await P.manda({ t: "infCache", op: "0123456789abcdef01234567", ep: "700003", cosa: "leggi" }, { id: "abc", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  check(r && r.ok && P.post.length === 3, "la Tabella esami che legge un paziente: si annuncia");
  P.ora += 31 * MIN;
  await P.sw.ev("stzMappaRicevi")({ cmd: "mappa", mappa: { cols: 40, rows: 24, mappe: [], pazienti: [] } }); await giri(40);
  check(P.post.length === 4 && !/700003|foglio/.test(JSON.stringify(P.post)), "un giro della mappa condivisa: si annuncia (e negli annunci niente del paziente né del foglio)");
}

console.log("\nun annuncio che non riesce non conta come fatto: si riprova, si vede, si scrive");
{
  const P = pc({ solo: true, file: { da: "installa.cmd", quando: T0, nome: "Sala rossa", tieni: true } });
  P.rete = "giu";
  await P.accendi();
  await P.sw.ev("annForse({ evento: true })");
  const p = P.disco.local["registro.prova"];
  check(P.post.length === 1 && !P.righe().length && p && p.ok === false && p.perche === "la rete non arriva al server" && !P.disco.local["registro.ultimo"], "la rete giù: l'ora e il perché restano, e non risulta annunciata");
  P.ora += 4 * MIN; await P.sw.ev("annForse()");
  check(P.post.length === 1, "4 minuti dopo: non ancora (5 minuti almeno)");
  P.rete = 503; P.ora += 2 * MIN; await P.sw.ev("annForse()");
  check(P.post.length === 2 && P.disco.local["registro.prova"].perche === "il server non è disponibile (503)", "6 minuti dopo: si riprova, e il perché è quello nuovo");
  P.rete = "ok"; await P.passa(30 * MIN);
  check(P.righe().length === 1 && P.disco.local["registro.prova"].ok === true && P.post.length === 3, "tornata la rete, nessuno la usa: la sveglia dell'aggiornamento la annuncia");
  check(P.errori.length === 2 && P.errori.every((e) => e.tipo === "registro dei PC" && Object.keys(e.dati).join() === "perche"), "nel registro degli errori della stazione: una voce per motivo, col solo perché");
}
{
  // il PC del medico: gli stessi tempi di prima, più il ritentativo
  const P = pc();
  await P.accendi();
  await P.gesto();
  check(P.post.length === 1, "PC del medico: la prima pagina del gestionale, un annuncio");
  for (let i = 0; i < 29; i++) { P.ora += MIN; await P.gesto(); }
  check(P.post.length === 1, "29 pagine in 29 minuti: nessuno in più");
  P.ora += 2 * MIN; await P.gesto();
  check(P.post.length === 2, "dopo 30 minuti, alla pagina dopo: un altro");
  P.gestionale = false; await P.passa(3 * G);
  check(P.post.length === 2, "tre giorni a gestionale chiuso: niente, mai da un orologio (il segno di vita è solo della stazione)");
  P.gestionale = true; P.rete = 429; await P.gesto();
  P.ora += 6 * MIN; P.rete = "ok"; await P.gesto();
  check(P.post.length === 4 && P.disco.local["registro.prova"].ok === true, "uno non riuscito: riprovato alla prossima pagina (dopo 5 minuti), non fra 30");
  await giri(20);
  check(P.note.length === 2 && /non riuscito: troppi annunci dalla rete dell'ospedale \(429\)/.test(P.note[0]) && /di nuovo riuscito/.test(P.note[1]), `nel Registro del ponte: «${P.note.join("» e «")}»`);
}
{
  // il service worker che muore con l'annuncio in viaggio: non è fatto
  const P = pc({ solo: false });
  await P.accendi();
  P.disco.local["registro.prova"] = { ts: P.ora, ok: false, inCorso: true, perche: "interrotto", firma: "x" };
  P.ora += 6 * MIN; await P.gesto();
  check(P.post.length === 1, "un annuncio interrotto a metà (il service worker chiuso): si rifà");
  // e uno segnato dalla 3.99.4 come non riuscito (firma vuota)
  const Q = pc({ disco: Object.assign(discoNuovo(), {}) });
  Q.disco.local["registro.ultimo"] = { ts: Q.ora - 25 * MIN, firma: "" };
  await Q.accendi(); await Q.gesto();
  check(Q.post.length === 1, "uno non riuscito della 3.99.4: si rifà alla prima pagina");
}

console.log("\nl'orologio del PC tornato indietro");
{
  const P = pc();
  P.ora = T0 + 3 * G;
  await P.accendi(); await P.gesto();
  P.ora = T0; await P.gesto();
  check(P.post.length === 2, "l'ultimo annuncio è «fra tre giorni»: vale come scaduto, e il PC si annuncia adesso");
  P.ora += 10 * MIN; await P.gesto();
  check(P.post.length === 2 && P.disco.local["registro.ultimo"].ts === T0, "…una volta: da lì di nuovo ogni 30 minuti");
}

console.log("\n«Prova la rete»: l'annuncio adesso, e com'è andato; le parole delle due pagine");
{
  const P = pc();
  P.rete = 403;
  await P.accendi();
  let r = await P.manda({ t: "registroProva" }, PAGINA);
  check(r && r.ok && r.fatto === false && /403/.test(r.perche), `non riuscito: «${r && r.perche}»`);
  P.rete = "ok"; r = await P.manda({ t: "registroProva" }, PAGINA);
  check(r && r.fatto === true && r.ts === P.ora && P.post.length === 2, "di nuovo, subito (è un gesto: non aspetta i 5 minuti): riuscito");
  r = await P.manda({ t: "registroProva" }, { id: "abc", url: "https://smarthealth.multimedica.it/x", tab: { id: 1 } });
  check(r && r.ok === false && P.post.length === 2, "da una pagina web: no");
  await P.sw.ev(`chrome.storage.local.set({ "registro.no": true })`); await giri(60);
  r = await P.manda({ t: "registroProva" }, PAGINA);
  check(!P.righe().length && r.perche === "fuori dalla lista" && P.post.length === 3 && P.post[2].via === true, "«Non comparire nella lista»: la riga se ne va, e la prova non la rimette");
  const riga = new Function("chrome", leggi("extension/annuncio.js") + "\nreturn annuncioRiga;")({});
  const alle = new Date(2026, 11, 14, 14, 32).getTime(), poi = alle + 5 * MIN;
  check(riga({ ts: alle, ok: true }, { ora: poi }).testo === "Annunciato al server alle 14:32." && riga({ ts: alle, ok: false, perche: "la rete non arriva al server" }, { ora: poi }).testo === "Annuncio non riuscito alle 14:32: la rete non arriva al server. Riprovo da solo.",
    "«Annunciato al server alle 14:32.» · «Annuncio non riuscito alle 14:32: la rete non arriva al server. Riprovo da solo.»");
  check(riga({ ts: alle, ok: true }, { ora: alle + G }).testo === "Annunciato al server il 14/12 alle 14:32." && riga(null).testo === "Non ancora annunciato al server.", "di un altro giorno: anche il giorno; mai annunciato: lo dice");
  for (const f of ["ponte.html", "stazione.html"]) check(/id="annrow"/.test(leggi("extension/" + f)) && /<script src="annuncio\.js">/.test(leggi("extension/" + f)), `(la riga è in ${f})`);
}

console.log("\nil nome dato all'installazione (installata.json), sul PC del medico");
{
  const P = pc({ file: { da: "installa.cmd", quando: T0 - ORA, nome: "  Ambulatorio \u0007 2 " } });
  await P.accendi(); await P.gesto();
  check(P.disco.local["ponte.nomePc"] === "Ambulatorio 2" && P.post[0].nome === "Ambulatorio 2", "già nel primo annuncio: «Ambulatorio 2», mai «PC AB12» prima");
  await P.sw.ev(`chrome.storage.local.set({ "ponte.nomePc": "Box 3" })`); await P.accendi();
  check(P.disco.local["ponte.nomePc"] === "Box 3", "cambiato poi nel pannello: resta quello del pannello, a ogni risveglio");
  P.file = { da: "installa.cmd", quando: T0 + ORA, nome: "Ambulatorio 2", nomeDi: T0 - ORA }; await P.accendi();
  check(P.disco.local["ponte.nomePc"] === "Box 3", "l'installazione rilanciata con Invio: niente cambia");
  P.file = { da: "installa.cmd", quando: T0 + 2 * ORA, nome: "Triage" }; await P.accendi();
  check(P.disco.local["ponte.nomePc"] === "Triage", "rilanciata con un nome: quello");
  const Q = pc({ file: { da: "installa.cmd", quando: T0 } });
  await Q.accendi(); await Q.gesto();
  check(!("ponte.nomePc" in Q.disco.local) && /^PC [A-Z0-9]{4}$/.test(Q.post[0].nome), "installato senza nome: come prima («PC » e quattro segni)");
}

console.log("\nil pannello: «Dai un nome a questo PC», una volta");
{
  const src = leggi("src/core/42-panel-classe.js"), i = src.indexOf("    seguiNomePc() {"), j = src.indexOf("    // ⋯ → Registrazioni (registra.js)", i);
  const mondo = async (disco) => {
    const ascolta = [];
    const chrome = { storage: { local: { get: async () => structuredClone(disco), set: async (o) => { Object.assign(disco, o); for (const f of ascolta) f(Object.fromEntries(Object.keys(o).map((k) => [k, {}])), "local"); } }, onChanged: { addListener: (f) => ascolta.push(f) } } };
    const p = new (new Function("chrome", `return class { ${src.slice(i, j)} };`)(chrome))();
    Object.assign(p, { view: "home", render() { p.n = (p.n || 0) + 1; }, setView(v) { p.view = v; }, ponteChiudi() {} });
    p.seguiNomePc(); await giri(5);
    return p;
  };
  const ann = { "registro.ultimo": { ts: 1, firma: "x" } };
  let d = { ...ann }, p = await mondo(d);
  check(/Dai un nome a questo PC: così lo riconosci nell'elenco dei dispositivi/.test(p.nomePcHtml()), "un PC che si annuncia senza nome: la riga c'è");
  check((await mondo({ ...ann, "ponte.nomePc": "Box 3" })).nomePcHtml() === "" && (await mondo({})).nomePcHtml() === "" && (await mondo({ ...ann, "registro.no": true })).nomePcHtml() === "",
    "con un nome, mai annunciato, o fuori dalla lista: niente");
  p.nomePcFatto(false); await giri(5);
  check(p.nomePcHtml() === "" && p.view === "home" && (await mondo(d)).nomePcHtml() === "", "✕: via, e non torna più (nemmeno riaprendo)");
  d = { ...ann }; p = await mondo(d);
  p.nomePcFatto(true); await giri(5);
  check(p.view === "iphone" && p._ponteDove === "#nome" && (await mondo(d)).nomePcHtml() === "", "un tocco: ⋯ → iPhone, sul campo del nome (ponte.html#nome)");
}

console.log("\nil telefono: che cos'è ogni riga, e un elenco vecchio che lo dice");
{
  const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
  const pezzo = (da, a) => { const i = APP.indexOf(da), j = APP.indexOf(a, i); if (i < 0 || j < i) throw new Error("non trovato: " + da); return APP.slice(i, j); };
  let ora = T0, risposta = null, linea = true, chieste = 0, disegni = 0;
  class DataFinta extends Date { constructor(...a) { super(...(a.length ? a : [ora])); } static now() { return ora; } }
  const S = { pcs: [{ id: "A", stanza: "a".repeat(32), k: "k" }], coppia: { id: "A" }, nascAperti: false, regAiuto: "" };
  const P = { chiaviCoppia: async () => ({ stanza: "a".repeat(32) }), chiaviEntra: async () => ({ tel: "e" }), provaEntra: async () => "p" };
  const f = new Function("Date", "S", "P", "impronteDi", "inLinea", "fetch", "render", "scorrevole", "verOk", "pillola0",
    pezzo("  const esc = ", "  const ICO = {") + pezzo("  function stanzeDi(c, kStanza) {", "  const stanzaOra = ") + pezzo('  const REG = {', "  async function impronta(") + pezzo("  async function caricaRegistro() {", "  // (3.96.7) Le ore della pagina")
    + pezzo("  const TIPO_REG = {", "  // l'ultimo foglio mandato alla stazione") + pezzo("  // (3.99.5) L'ultima lettura non è riuscita", "  function vistaDispositivi() {")
    + "\nreturn { REG, caricaRegistro, regRinfresca, rigaRegistro, regVecchioHtml, nomeReg };")(
    DataFinta, S, P, async () => [], () => linea, async () => { chieste++; return risposta(); }, () => { disegni++; }, (k, chi, h) => h, (v) => v || "", null);
  const si = () => ({ ok: true, status: 200, json: async () => ({ pc: [{ h: "h1", nome: "PC X7QA", kind: "pc", quando: "adesso" }, { h: "h2", nome: "Infermeria", kind: "stazione", quando: "oggi" }, { h: "h3", nome: "PC di Sala", kind: "pc", quando: "giorni" }] }) });
  risposta = si;
  await f.caricaRegistro();
  const h = f.REG.l.map(f.rigaRegistro);
  check(/<b>senza nome \(X7QA\)<\/b><span class="dtipo">PC medico</.test(h[0]) && /<b>Infermeria<\/b><span class="dtipo">Postazione infermieri</.test(h[1]) && /<b>PC di Sala<\/b>/.test(h[2]),
    "«senza nome (X7QA)» · PC medico, «Infermeria» · Postazione infermieri; un nome vero resta com'è");
  check(f.regVecchioHtml() === "", "letto adesso: nessuna riga in più");
  const n = chieste;
  ora += 2 * MIN; await f.regRinfresca();
  check(chieste === n, "dopo 2 minuti: ancora buono");
  ora += 2 * MIN; risposta = () => { throw new TypeError("Load failed"); }; await f.regRinfresca();
  check(chieste === n + 1 && f.REG.l.length === 3 && />Elenco delle 08:00 — non aggiornato: la rete non arriva al server</.test(f.regVecchioHtml()), "dopo 4 si rilegge; non riesce: l'elenco resta, «Elenco delle 08:00 — non aggiornato: la rete non arriva al server»");
  await f.regRinfresca();
  check(chieste === n + 1, "…e si riprova dopo un minuto, non a ogni giro");
  // l'orologio dell'iPhone avanti di 12 minuti: il server dice di no (403) e, nella risposta, che ora è
  ora += 2 * MIN; const vera = ora - 12 * MIN;
  risposta = () => ({ ok: false, status: 403, headers: new Headers({ date: new Date(vera).toUTCString() }) });
  await f.regRinfresca();
  check(/non aggiornato: l'orologio dell'iPhone è avanti di 12 minuti \(Impostazioni/.test(f.regVecchioHtml().replace(/&#39;/g, "'")), "l'orologio dell'iPhone è avanti: lo dice, col numero e dove si mette a posto");
  ora += 2 * MIN; linea = false; await f.regRinfresca();
  check(/l'iPhone è senza rete/.test(f.regVecchioHtml().replace(/&#39;/g, "'")), "senza rete: lo dice");
  linea = true; risposta = si; ora += 2 * MIN; const d0 = disegni; await f.regRinfresca();
  check(f.regVecchioHtml() === "" && f.REG.ts === ora && disegni > d0, "tornata: l'elenco di adesso, e la riga se ne va");
  ora += 40 * MIN; risposta = () => ({ ok: false, status: 503 }); await f.caricaRegistro();
  check(/visto alle 08:10/.test(f.rigaRegistro(f.REG.l[0])) && !/>adesso</.test(f.rigaRegistro(f.REG.l[0])), "un «adesso» di quaranta minuti fa non si dice più «adesso»: «visto alle 08:10»");
  check(/const tornati = \(\) => \{ if \(!davantiOra\(\)\) return; accendi\(\); if \(S\.vista\.nome === "dispositivi"\) caricaRegistro\(\); \};/.test(APP) && /sondaGliAltri\(PRESENZA_OGNI - 5e3\); regRinfresca\(\);/.test(APP),
    "(nell'app: tornandoci con Dispositivi davanti, e ogni 30 secondi finché resta davanti)");
}

console.log(`\nannuncio: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
