#!/usr/bin/env node
/*
 * Il nome delle stampanti, e quello delle stazioni (3.98.5, richiesta del medico: «fammi rinominare anche le stampanti
 * delle postazioni» — e «nella stampa il nome nuovo non esce, dice ancora Infermeria 856»).
 *   1. le regole (archivio.js): l'alias è legato alla stampante VERA (il tipo di foglio e il suo nome in Windows); vuoto,
 *      via; le regole del nome di «Rinomina» delle stazioni; nei testi l'alias prima e il nome vero tra parentesi;
 *   2. stazione-sw.js VERO, due volte (il PC del medico e una Stampa Infermeria) su un ripetitore finto: la stazione dice le
 *      sue stampanti nella risposta al saluto; «Rinomina» (stampanteRinomina) di una sua stampante e di una di questo PC;
 *      la stampante vera che cambia lascia l'alias a quella di prima; i no (un'altra stazione, la stampante cambiata intanto);
 *      il Registro col nome vero; tutto resta dopo un riavvio del service worker;
 *   3. bg.js VERO, tutto (col ponte e la stazione): gli esiti e gli errori con l'alias davanti e il nome vero tra
 *      parentesi (la striscia, il telefono), le registrazioni col nome vero; il nome della stazione rinominata
 *      DAPPERTUTTO — la scelta (pannello e telefono), gli ordini già nati, l'etichetta libera, Dispositivi — anche dopo
 *      un riavvio del service worker;
 *   4. il telefono (public/ponte/app.js): la riga con «Rinomina», il campo, la riga dopo; solo per il PC attivo collegato,
 *      mai con una scrittura in volo; un PC di prima → «Prima aggiorna PS Assist su …»; la scelta «Dove stampa» col nome
 *      nuovo, anche ricaricata l'app (la sua scelta ricordata punta alla stessa stazione).
 * Senza browser, senza rete, nomi inventati. (npm run test:nodo)
 */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { discoNuovo, swNuovo, giri, leggi } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
process.on("unhandledRejection", () => {});
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
const fra = (s, da, a) => { const i = s.indexOf(da), j = s.indexOf(a, i + 1); if (i < 0 || j < 0) throw new Error("non trovato: " + da); return s.slice(i, j); };
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const testo = (h) => String(h).replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// ------------------------------------------------------------------ 1. le regole
console.log("\nle regole: legato alla stampante vera, vuoto via, l'alias prima e il nome vero tra parentesi");
const PA = swNuovo(discoNuovo()).carica("extension/archivio.js").ev("PsaArchivio");
{
  let m = PA.stAliasMetti(null, "etichette", "Zebra ZD421", "  Sala   rossa\u0007 etichette ");
  check(PA.stAlias(m, "etichette", "Zebra ZD421") === "Sala rossa etichette", `il nome pulito come per le stazioni (spazi, caratteri di controllo): «${PA.stAlias(m, "etichette", "Zebra ZD421")}»`);
  check(PA.stAlias(m, "etichetta", "Zebra ZD421") === "Sala rossa etichette" && PA.stAlias(m, "a4", "Zebra ZD421") === "", "per tipo di foglio: l'etichetta va con le etichette, l'A4 è un'altra cosa");
  check(PA.stAlias(m, "etichette", "Zebra ZD620") === "", "un'altra stampante vera (cambiata in Windows): niente alias — la nuova ha il suo nome");
  m = PA.stAliasMetti(m, "etichette", "Zebra ZD421", "x".repeat(90));
  check(PA.stAlias(m, "etichette", "Zebra ZD421").length === 40, "al più 40 caratteri, come il nome di una stazione");
  m = PA.stAliasMetti(m, "etichette", "Zebra ZD421", "");
  check(PA.stAlias(m, "etichette", "Zebra ZD421") === "" && !m.etichette, "vuoto: via");
  m = PA.stAliasMetti(m, "a4", "HP LaserJet A4", "hp laserjet a4");
  check(!m.a4, "uguale al nome vero: niente alias");
  m = PA.stAliasMetti(PA.stAliasMetti(null, "a4", "__proto__", "Strana"), "a4", "constructor", "Altra");
  check(PA.stAlias(m, "a4", "__proto__") === "Strana" && PA.stAlias(m, "a4", "toString") === "", "un nome vero qualunque (anche «__proto__»): una chiave come le altre");
  const c = [["Zebra ZD421", "Sala rossa etichette"]];
  check(PA.stNeiTesti("la stampante «Zebra ZD421» risulta spenta o offline", c) === "la stampante «Sala rossa etichette» (Zebra ZD421) risulta spenta o offline",
    "nell'errore dell'aiutante: «la stampante «Sala rossa etichette» (Zebra ZD421) risulta spenta o offline»");
  check(PA.stNeiTesti("Stampato su Zebra ZD421 alle 14:32", c) === "Stampato su Sala rossa etichette (Zebra ZD421) alle 14:32", "«Stampato su Sala rossa etichette (Zebra ZD421)»");
  check(PA.stNeiTesti("Stampato su Sala rossa etichette (Zebra ZD421)", c) === "Stampato su Sala rossa etichette (Zebra ZD421)", "già detto: non si ripete");
  check(PA.stNeiTesti("su Zebra ZD4210", c) === "su Zebra ZD4210", "il nome intero, non dentro un altro nome");
  check(PA.stMostra("Zebra ZD421", "") === "Zebra ZD421" && PA.stMostra("Zebra ZD421", "Banco") === "Banco (Zebra ZD421)", "come si mostra: «Banco (Zebra ZD421)», o il nome vero");
}

// ------------------------------------------------------------------ 2. stazione-sw.js vero
console.log("\nla stazione dice le sue stampanti; «Rinomina» sul PC del medico (stazione-sw.js vero)");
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
const ev = { addListener() {} };
function pc(chi, { solo = false, disco = discoNuovo(), cassa = new Map(), prima = "" } = {}) {
  const sw = swNuovo(disco, {
    chrome: () => ({
      runtime: { id: "abc", onMessage: ev, onStartup: ev, onInstalled: ev, getURL: (p) => "chrome-extension://abc/" + p, getManifest: () => ({ version: "3.98.5" }), getContexts: async () => [], getPlatformInfo: async () => ({}) },
      tabs: { query: async () => [], create: async () => ({}) }, alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: ev },
      action: { onClicked: ev, setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    }),
    globali: () => ({
      WebSocket: WSdi(chi), crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, setInterval, clearInterval,
      self: solo ? { PSA_SOLO_STAZIONE: true } : {}, PSA_CASSA: cassa, PONTE_HOST_FISSO: "", indexedDB: undefined,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), ospite: async () => ({ ok: true }),
      // (la stazione stampa sulla sua stampante vera: quella scelta nella sua pagina)
      stampaPdf: async (tipo, pdf, stampante) => ({ ok: false, esito: "fallito", stampante, why: `la stampante «${stampante}» risulta spenta o offline` }),
      ruotaDi: () => "auto", altaDi: () => "", STAMPA_PDF_MAX: 15e6, psaGestionale: async () => true, ponteIndirizzo: async () => "https://ripetitore.finto",
    }),
  });
  if (prima) sw.codice(prima);
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "stazione-sw.js"]) sw.carica("extension/" + f);
  sw.disco = disco; sw.cassa = cassa;
  return sw;
}
const PDF = btoa("%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n%%EOF\n");
const discoMedico = discoNuovo(), cassaMedico = new Map();
let medico = pc("medico", { disco: discoMedico, cassa: cassaMedico });
await medico.ev("staCaricato");
const inf = pc("inf", { solo: true, prima: "async function infFino() { return Date.now() + 12 * 3600e3; }" });
await inf.ev("staCaricato");
await inf.ev(`chrome.storage.local.set({ "stazione.nome": "Infermeria", stampa: { etichette: "Zebra ZD421", a4: "HP LaserJet A4" } })`);
await inf.ev("stzOfferta()");
const offerta = inf.ev("`${PonteCripto.b64u(stz.offerta.pub)}.${PonteCripto.b64u(stz.offerta.s)}.${stz.offerta.scade}`");
const rc = await medico.ev("stazioneCollega")({ sta: offerta, nome: "Infermeria" });
const id = medico.ev("stmAttive()")[0]?.id;
const coppia = () => medico.ev(`stmDi(${JSON.stringify(id)}).coppia`);
check(rc.ok && id && coppia().stampanti && coppia().stampanti.etichette === "Zebra ZD421" && coppia().stampanti.a4 === "HP LaserJet A4",
  `la stazione dice le sue due stampanti nella risposta al saluto (cifrata come sempre): ${JSON.stringify(coppia().stampanti)}`);
// (3.99.4) quando si toglie: le 20:30 (fino a più di 13 ore da adesso), o «resta installata» (`tieni`) — il PC del medico
// lo sa dal saluto, e lo dice in Dispositivi (stmSaluteTel) e nelle Impostazioni
{
  const saluta = () => medico.ev(`(async () => { const x = stmDi(${JSON.stringify(id)}); stmFineSessione(x); return !!(await stmSessione(x)); })()`);
  const f20 = Date.now() + 20 * 3600e3;
  inf.codice(`infFino = async () => ${f20};`);
  check(await saluta() && coppia().fino === f20 && coppia().tieni === false, "le 20:30 di domani (20 ore da adesso): il PC del medico le tiene (`fino`)");
  inf.codice("infFino = async () => Infinity;");
  check(await saluta() && coppia().tieni === true && coppia().fino == null, "«resta installata»: `tieni`, e nessun `fino` (il PC non la toglie mai dall'elenco da sé)");
  const tel = await medico.ev(`stmSaluteTel(${JSON.stringify(id)})`);
  check(tel.tieni === true && !("finoTra" in tel), `per il telefono (⋯ → Dispositivi): ${JSON.stringify(tel)}`);
  check(!medico.ev("PsaArchivio.staScaduta")(coppia(), Date.now() + 30 * 24 * 3600e3), "dopo un mese: non scaduta");
  inf.codice(`infFino = async () => ${f20};`);
  check(await saluta() && coppia().fino === f20 && coppia().tieni === false, "rilanciata con «no»: di nuovo `fino`");
  inf.codice("infFino = async () => Date.now() + 12 * 3600e3;");
  await saluta();
}
const rin = (x) => medico.ev("stampanteRinomina")(x);
let r = await rin({ sta: id, tipo: "etichette", stampante: "Zebra ZD421", nome: "Sala rossa etichette" });
check(r.ok && r.dati.alias === "Sala rossa etichette" && r.dati.mostra === "Sala rossa etichette (Zebra ZD421)" && PA.stAlias(coppia().stAlias, "etichette", "Zebra ZD421") === "Sala rossa etichette",
  `rinominata, con la stazione (stAlias della coppia, sul disco del PC del medico): «${r.dati && r.dati.mostra}»`);
const disco = () => discoMedico.local["stazione.coppie"][id];
check(PA.stAlias(disco().stAlias, "etichette", "Zebra ZD421") === "Sala rossa etichette" && !JSON.stringify(inf.disco.local).includes("Sala rossa"), "sul disco del PC del medico; la stazione non ne sa niente");
const pub = async () => ((await medico.ev(`chrome.storage.session.get("stazione")`)).stazione || {}).tutte || [];
check(((await pub())[0].stampanti || {}).etichette?.alias === "Sala rossa etichette", "le Impostazioni del PC (Stazione di stampa) lo vedono: `tutte[].stampanti`");
const registro = () => medico.ev("stm.registro").map((x) => x.testo).join(" | ");
check(/Zebra ZD421 \(etichette, Infermeria\) ora si chiama «Sala rossa etichette»/.test(registro()), "nel Registro: il nome vero per primo — «Zebra ZD421 (etichette, Infermeria) ora si chiama …»");
r = await rin({ sta: "ZZZZZZZZZZZZ", tipo: "etichette", stampante: "Zebra ZD421", nome: "x" });
check(!r.ok && /non è collegata a questo PC/.test(r.errore), `una stazione che non è di questo PC: «${r.errore}»`);
r = await rin({ sta: id, tipo: "a4", stampante: "Un'altra A4", nome: "x" });
check(!r.ok && r.cambiata && /è cambiata: ora è «HP LaserJet A4»/.test(r.errore) && !PA.stAlias(coppia().stAlias, "a4", "HP LaserJet A4"), `la stampante vista sul telefono non è più quella: «${r.errore}»`);
r = await rin({ sta: id, tipo: "a3", stampante: "HP", nome: "x" });
check(!r.ok, "un tipo che non c'è: no");

// il foglio che la stazione non stampa: l'esito col nome vero (il giornale delle stampe), e la stampante vera che ha usato
r = await medico.ev("stazioneStampa")("etichette", PDF, 1, "foglio1-aaaa", id, "Infermeria");
check(!r.ok && r.dove === "Zebra ZD421" && /«Zebra ZD421» risulta spenta/.test(r.why), `l'esito tiene il nome vero (il giornale delle stampe): «${r.why}» · dove ${r.dove}`);

// la stampante vera cambia sulla stazione: l'alias NON passa alla nuova
await inf.ev(`chrome.storage.local.set({ stampa: { etichette: "Zebra ZD620", a4: "HP LaserJet A4" } })`);
r = await medico.ev("stazioneStampa")("etichette", PDF, 1, "foglio2-aaaa", id, "Infermeria");
await giri(20);
const st = PA.stDiStazione(coppia());
check(coppia().stampanti.etichette === "Zebra ZD620" && st.etichette.nome === "Zebra ZD620" && !st.etichette.alias,
  `la stazione ora stampa su un'altra etichettatrice: il PC lo sa, e la nuova si mostra col suo nome («${PA.stMostra(st.etichette.nome, st.etichette.alias)}»), non «Sala rossa etichette»`);
check(PA.stAlias(coppia().stAlias, "etichette", "Zebra ZD421") === "Sala rossa etichette", "…l'alias resta legato alla Zebra ZD421 (se torna lei, torna il suo nome)");
r = await rin({ sta: id, tipo: "etichette", stampante: "Zebra ZD421", nome: "Sala rossa etichette 2" });
check(!r.ok && r.cambiata, "rinominare quella di prima, vista su un elenco vecchio: no — mai sulla nuova");
r = await rin({ sta: id, tipo: "etichette", stampante: "Zebra ZD620", nome: "Banco 2" });
r = await rin({ sta: id, tipo: "etichette", stampante: "Zebra ZD620", nome: "   " });
check(r.ok && !r.dati.alias && !PA.stAlias(coppia().stAlias, "etichette", "Zebra ZD620") && PA.stAlias(coppia().stAlias, "etichette", "Zebra ZD421") === "Sala rossa etichette",
  "vuoto: via (solo quello di questa stampante)");
await inf.ev(`chrome.storage.local.set({ stampa: { etichette: "Zebra ZD421", a4: "HP LaserJet A4" } })`);
await medico.ev("stazioneStampa")("etichette", PDF, 1, "foglio3-aaaa", id, "Infermeria");
await giri(20);
check(PA.stDiStazione(coppia()).etichette.alias === "Sala rossa etichette", "tornata la Zebra ZD421: torna «Sala rossa etichette»");

// le stampanti di questo PC
await medico.ev(`chrome.storage.local.set({ stampa: { etichette: "Zebra Medico", a4: "HP Medico A4" } })`);
r = await rin({ tipo: "a4", stampante: "HP Medico A4", nome: "A4 corridoio" });
check(r.ok && PA.stAlias(discoMedico.local["stampa.alias"], "a4", "HP Medico A4") === "A4 corridoio", "una stampante di QUESTO PC: in `stampa.alias`, legata al suo nome vero");
check(JSON.stringify(discoMedico.local.stampa) === JSON.stringify({ etichette: "Zebra Medico", a4: "HP Medico A4" }), "le scelte di stampa (quale stampante si usa) non cambiano");
r = await rin({ tipo: "etichette", stampante: "Zebra Medico", nome: "Etichette medico" });

// e la stazione rinominata (stazioneRinomina): il suo nome dappertutto da questa parte
await medico.ev("stazioneRinomina")(id, "Sala rossa");
check(medico.ev("stmAttive()")[0].etichetta === "Sala rossa", "la stazione rinominata «Sala rossa»");

// il riavvio del service worker: tutto resta (è sul disco)
medico = medico.riavvia();
for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "stazione-sw.js"]) medico.carica("extension/" + f);
await medico.ev("staCaricato");
const c2 = medico.ev(`stmDi(${JSON.stringify(id)}).coppia`);
check(c2 && PA.stDiStazione(c2).etichette.alias === "Sala rossa etichette" && medico.ev("stmAttive()")[0].etichetta === "Sala rossa"
  && PA.stAlias(discoMedico.local["stampa.alias"], "a4", "HP Medico A4") === "A4 corridoio", "dopo un riavvio del service worker: i nomi ci sono ancora");

// ------------------------------------------------------------------ 3. bg.js vero: dove il medico vede i nomi
console.log("\nbg.js vero: gli esiti, gli errori, la scelta, gli ordini — coi nomi del medico; il Registro e le registrazioni col nome vero");
const manifest = JSON.parse(leggi("extension/manifest.json"));
const ELENCHI = new Set(["query", "getAll", "getContexts", "getAllWindows"]);
function api(nome = "", sopra = {}) {
  const figli = new Map();
  return new Proxy(function () {}, {
    get: (_, k) => { if (k in sopra) return sopra[k]; if (k === "then" || typeof k === "symbol") return undefined; if (!figli.has(k)) figli.set(k, api(k)); return figli.get(k); },
    apply: () => Promise.resolve(ELENCHI.has(nome) ? [] : undefined),
  });
}
function bg(d) {
  const sw = swNuovo(d, {
    chrome: () => ({
      runtime: api("runtime", { id: "psassist", getManifest: () => manifest, getURL: (x = "") => "chrome-extension://psassist/" + x, lastError: undefined }),
      action: api("action"), alarms: api("alarms"), offscreen: api("offscreen"), permissions: api("permissions"), scripting: api("scripting"),
      tabs: api("tabs"), webRequest: api("webRequest"), windows: api("windows"), contextMenus: api("contextMenus"), commands: api("commands"),
    }),
    globali: () => ({
      crypto: webcrypto, TextEncoder, TextDecoder, URL, URLSearchParams, atob, btoa, setInterval, clearInterval, queueMicrotask, performance, AbortSignal, AbortController,
      Blob, Response, Request, Headers, navigator: { onLine: true, userAgent: "Chrome/120" }, WebSocket: function () { throw new Error("niente rete nella prova"); },
      fetch: async () => { throw new Error("niente rete nella prova"); }, caches: { open: async () => ({ match: async () => null, put: async () => {} }), delete: async () => true, keys: async () => [] },
      addEventListener: () => {}, removeEventListener: () => {}, clients: { matchAll: async () => [] }, PSA_CASSA: cassaMedico, indexedDB: undefined,
    }),
  });
  sw.codice("globalThis.self = globalThis;", "self");
  sw.ctx.importScripts = (...files) => { for (const f of files) sw.carica("extension/" + f); };
  sw.carica("extension/bg.js");
  return sw;
}
let b = bg(discoMedico);
await giri(40);
await b.ev("staDecidiOra()");
// un ordine per la stazione nato quando si chiamava ancora «Infermeria» (prima del nome del medico), coi suoi fogli
const ordine = (stato, fogli) => ({ id: "o1", ep: "77", paziente: "PROVA PAZIENTE", n: 2, stato, dest: "stazione", destSta: id, destNome: "Infermeria", agg: Date.now(), ts: Date.now(),
  confermata: Date.now(), stampa: { jobs: fogli.map((f) => ({ name: f.name, printer: f.tipo === "a4" ? "a4" : "etichettatrice" })), tag: "Confermata", riassunto: "2 esami" }, fogli });
const rotta = ordine("stampa", [{ name: "Etichette", tipo: "etichette", stato: "fallito", stampante: "Infermeria", stazione: true, sta: id, dove: "Zebra ZD421", why: "la stampante «Zebra ZD421» risulta spenta o offline" }]);
const l = [rotta];
b.ev("ordNomiVivi")(l);
let p = b.ev("ordPubblico")(rotta, l);
check(rotta.destNome === "Sala rossa" && rotta.fogli[0].stampante === "Sala rossa · Sala rossa etichette", `un ordine nato prima del nome: dice «Sala rossa», e il foglio la stampante col suo nome (destNome «${rotta.destNome}», il foglio «${rotta.fogli[0].stampante}»)`);
check(/«Sala rossa etichette» \(Zebra ZD421\) risulta spenta o offline/.test(p.dettaglio),
  `la striscia (e il telefono: le stesse parole, «pubblico»): «${p.titolo} · ${p.testo} · ${p.dettaglio}»`);
const reale = b.ev("ordPubblico")(rotta, l, true);
check(/«Zebra ZD421» risulta spenta/.test(JSON.stringify(reale)) && !/Sala rossa etichette/.test(JSON.stringify(reale)), "le registrazioni (regDopoOrdini): le parole col nome vero");
check(/ordPubblico\(r, l, true\)/.test(leggi("extension/registra.js")), "registra.js: le registrazioni chiedono le parole col nome vero");
check(rotta.fogli[0].why === "la stampante «Zebra ZD421» risulta spenta o offline" && rotta.fogli[0].dove === "Zebra ZD421", "il giornale delle stampe (i fogli dell'ordine) tiene il nome vero");
// una stampa di questo PC, finita: «Stampato su A4 corridoio (HP Medico A4)»
const qui = { id: "o2", ep: "77", paziente: "PROVA", stato: "avviso", agg: Date.now(), ts: Date.now(), stampa: { jobs: [{ name: "Lista esami", printer: "a4" }], tag: "Stampa", riassunto: "" },
  fogli: [{ name: "Lista esami", tipo: "a4", stato: "stampato", stampante: "HP Medico A4", why: "" }] };
p = b.ev("ordPubblico")(qui, [qui]);
check(/Stampato su A4 corridoio \(HP Medico A4\)/.test(p.titolo), `una stampante di questo PC: «${p.titolo}»`);
const non = { ...qui, id: "o3", fogli: [{ name: "Lista esami", tipo: "a4", stato: "fallito", stampante: "HP Medico A4", why: "la stampante «HP Medico A4» risulta spenta o offline" }], stato: "stampa" };
p = b.ev("ordPubblico")(non, [non]);
check(/«A4 corridoio» \(HP Medico A4\) risulta spenta o offline/.test(p.testo), `il suo errore: «${p.testo}»`);
// il telefono: un PDF che non è uscito (ponteStampaParole) — al telefono l'alias, nel Registro del ponte il nome vero
const pdf = { id: "pdftelx", paziente: "PDF dall'iPhone", stato: "avviso", fogli: [{ name: "PDF", tipo: "a4", stato: "fallito", stampante: "HP Medico A4", why: "la stampante «HP Medico A4» risulta spenta o offline" }], pubblico: {} };
const parole = b.ev("ponteStampaParole")(pdf);
check(/«A4 corridoio» \(HP Medico A4\)/.test(parole.testo) && /«HP Medico A4» risulta/.test(parole.nota) && !/corridoio/.test(parole.nota), `«Stampa PDF» dal telefono: «${parole.testo}»; nel Registro «${parole.nota}»`);

// la scelta di dove stampare e il catalogo del telefono: il nome della stazione come l'ha dato il medico, e le stampanti
await b.ev("stampaPubblica()");
const sc = (await b.ev(`chrome.storage.session.get("stampa.scelta")`))["stampa.scelta"];
check(sc.tutte[0].etichetta === "Sala rossa" && sc.tutte[0].stampanti.etichette.alias === "Sala rossa etichette" && sc.stampanti.a4.alias === "A4 corridoio",
  "il pannello (la stampantina e la sua scelta, `stampa.scelta`): «Sala rossa», con le sue stampanti e quelle di qui, coi loro nomi");
const cat = await b.ev("ponteStampaDove()");
check(cat.stazione === "Sala rossa" && cat.stazioneStampanti && cat.stazioneStampanti.etichette === "Sala rossa etichette (Zebra ZD421)" && cat.stampanti.a4 === "A4 corridoio (HP Medico A4)",
  `il catalogo del telefono: «${cat.stazione}» · ${JSON.stringify(cat.stazioneStampanti)} · qui ${JSON.stringify(cat.stampanti)}`);
const eti = await b.ev("etichettaDove()");
check(eti.stazione === "Sala rossa" && eti.staStampante === "Sala rossa etichette (Zebra ZD421)" && eti.quiNome === "Etichette medico (Zebra Medico)" && eti.qui === "Zebra Medico",
  `l'etichetta libera: «${eti.stazione} · Etichette: ${eti.staStampante}», «Questo PC · Etichette: ${eti.quiNome}»`);
const disp = await b.ev("ponteStampanti()");
check(disp.a4.nome === "HP Medico A4" && disp.a4.alias === "A4 corridoio" && disp.stazioni[0].nome === "Sala rossa" && disp.stazioni[0].etichette.alias === "Sala rossa etichette" && disp.stazioni[0].a4.nome === "HP LaserJet A4",
  "⋯ → Dispositivi (il comando `dispositivo`): le stampanti di qui e della stazione, coi nomi veri e quelli dati");
const dsta = await b.ev("ponteStazioniDi()");
check(dsta[0].nome === "Sala rossa", `⋯ → Dispositivi, le postazioni: «${dsta[0].nome}»`);
check(/ch\[PONTE_K\.stazioneCoppie\] \|\| ch\[PONTE_K\.stampaAlias\]/.test(leggi("extension/ponte-sw.js")), "un nome cambiato sul PC: il telefono collegato lo sa subito (l'evento `stampa`)");
// …e dopo un riavvio del service worker
b = b.riavvia ? bg(discoMedico) : b;
await giri(40);
await b.ev("staDecidiOra()");
const r2 = ordine("stampa", [{ name: "Etichette", tipo: "etichette", stato: "fallito", stampante: "Infermeria", stazione: true, sta: id, why: "la stampante «Zebra ZD421» risulta spenta o offline" }]);
b.ev("ordNomiVivi")([r2]);
p = b.ev("ordPubblico")(r2, [r2]);
check(r2.destNome === "Sala rossa" && /«Sala rossa etichette» \(Zebra ZD421\)/.test(JSON.stringify(p)) && (await b.ev("ponteStampaDove()")).stazione === "Sala rossa",
  "dopo un riavvio del service worker: gli stessi nomi, dappertutto");
// la stazione rinominata di nuovo, mentre un ordine c'è: l'ordine lo dice subito (ordNomiRifai)
await b.ev(`chrome.storage.session.set({ ordini: [${JSON.stringify({ ...r2, fogli: r2.fogli.map((f) => ({ ...f, nonRisponde: true, why: "Sala rossa non risponde" })) })}] })`);
await b.ev(`(async () => { const v = (await chrome.storage.local.get("stazione.coppie"))["stazione.coppie"]; v[${JSON.stringify(id)}].alias = "OBI nord"; await chrome.storage.local.set({ "stazione.coppie": v }); })()`);
await b.ev("stampaPubblica()");
await giri(40); await attendi(50);
const dopo = ((await b.ev(`chrome.storage.session.get("ordini")`)).ordini || [])[0] || {};
check(dopo.destNome === "OBI nord" && /OBI nord non risponde/.test(JSON.stringify(dopo.pubblico)), `rinominata ancora, con un ordine che c'è: lo dice subito col nome nuovo («${dopo.pubblico && dopo.pubblico.testo}»)`);

// (3.99.4, il medico: «nella stampa non mi esce il nuovo nome, mi esce Infermeria 856») — dove è stampato un foglio della
// stazione: la stazione E la stampante col nome del medico, «Stampato in OBI nord · Sala rossa etichette»
{
  const fatto = ordine("avviso", [{ name: "Etichette", tipo: "etichette", stato: "stampato", stampante: "Infermeria", stazione: true, sta: id, dove: "Zebra ZD421", why: "" }]);
  b.ev("ordNomiVivi")([fatto]);
  const pp = b.ev("ordPubblico")(fatto, [fatto]);
  check(/Stampato in OBI nord · Sala rossa etichette/.test(`${pp.titolo} ${pp.testo}`), `stampato dalla stazione: «${pp.titolo} · ${pp.testo}»`);
  // un ordine nato prima che la stampante avesse un nome, ancora da stampare (niente `dove`): la stampante che la stazione usa
  const presto = ordine("stampa", [{ name: "Lista", tipo: "a4", stato: "attesa", stampante: "Infermeria", stazione: true, sta: id, why: "" }]);
  b.ev("ordNomiVivi")([presto]);
  check(presto.fogli[0].stampante === "OBI nord", `l'A4 della stazione (HP LaserJet A4) non ha un nome: solo la stazione («${presto.fogli[0].stampante}»)`);
  // la stampante rinominata adesso: l'ordine di prima, ristampato o guardato, lo dice col nome nuovo
  await b.ev(`(async () => { const v = (await chrome.storage.local.get("stazione.coppie"))["stazione.coppie"]; v[${JSON.stringify(id)}].stAlias = PsaArchivio.stAliasMetti(v[${JSON.stringify(id)}].stAlias, "a4", "HP LaserJet A4", "A4 infermieri"); await chrome.storage.local.set({ "stazione.coppie": v }); })()`);
  await b.ev("staDecidiOra()");
  b.ev("ordNomiVivi")([presto]);
  const fatto2 = { ...presto, stato: "avviso", fogli: [{ ...presto.fogli[0], stato: "stampato", dove: "HP LaserJet A4" }] };
  b.ev("ordNomiVivi")([fatto2]);
  const p2 = b.ev("ordPubblico")(fatto2, [fatto2]);
  check(presto.fogli[0].stampante === "OBI nord · A4 infermieri" && /Stampato in OBI nord · A4 infermieri/.test(`${p2.titolo} ${p2.testo}`),
    `rinominata la stampante dopo l'ordine: «${presto.fogli[0].stampante}», «${p2.titolo} · ${p2.testo}»`);
  const muto = ordine("stampa", [{ name: "Lista", tipo: "a4", stato: "fallito", stampante: "Infermeria", stazione: true, sta: id, dove: "HP LaserJet A4", why: "OBI nord non risponde", nonRisponde: true }]);
  b.ev("ordNomiVivi")([muto]);
  const p3 = b.ev("ordPubblico")(muto, [muto]);
  check(/OBI nord non risponde/.test(JSON.stringify(p3)) && !/A4 infermieri non risponde/.test(JSON.stringify(p3)), `chi non risponde è la stazione: «${p3.titolo} · ${p3.testo}»`);
}
// (3.99.4) le tre cifre («Infermeria 856») solo fra stazioni vive: la Stampa Infermeria reinstallata è una stazione nuova, e
// quella di prima (che non si sente più) non gliele fa mettere
{
  const ORA = Date.now(), G = 24 * 3600e3;
  const c = (id, codice, x = {}) => ({ id, nome: "Infermeria", codice, dal: ORA - 3 * G, ...x });
  const nomi = (l, sentite) => PA.staNomi(l, { sentite, ora: ORA }).map((y) => y.etichetta).join(" | ");
  check(nomi([c("a", "111856"), c("b", "222123")], { a: ORA - 2 * G, b: ORA - 60e3 }) === "Infermeria 856 | Infermeria",
    `quella di ieri che non si sente da 2 giorni e quella nuova: la nuova «Infermeria», la vecchia con le cifre (${nomi([c("a", "111856"), c("b", "222123")], { a: ORA - 2 * G, b: ORA - 60e3 })})`);
  check(nomi([c("a", "111856"), c("b", "222123")], { a: ORA - 5 * 60e3, b: ORA - 60e3 }) === "Infermeria 856 | Infermeria 123", "due vive con lo stesso nome: le cifre a tutt'e due");
  check(nomi([c("a", "111856", { fino: ORA - 3600e3 }), c("b", "222123")], { b: ORA }) === "Infermeria 856 | Infermeria", "una scaduta (la sua ora è passata): non le mette alla viva");
  check(nomi([c("a", "111856", { revoca: ORA - 60e3 }), c("b", "222123")], { a: ORA, b: ORA }) === "Infermeria 856 | Infermeria", "una scollegata: nemmeno");
  check(nomi([c("a", "111856"), c("b", "222123", { dal: ORA - 60e3 })], { a: ORA - 3 * G }) === "Infermeria 856 | Infermeria", "una appena collegata (mai sentita, ma `dal` di adesso) conta come viva");
  check(nomi([c("a", "111856"), c("b", "222123")]) === "Infermeria 856 | Infermeria 123", "senza sapere chi si sente: come prima (le cifre a tutt'e due)");
  check(nomi([c("a", "111856", { alias: "OBI" }), c("b", "222123")], { a: 0, b: ORA }) === "OBI | Infermeria", "nomi diversi: niente cifre");
}

// ------------------------------------------------------------------ 4. il telefono
console.log("\nil telefono: «Stampanti» in Dispositivi, «Rinomina», e la scelta «Dove stampa»");
function telefono({ pronta = true, volo = false, stampanti, scrivi = async () => ({}) } = {}) {
  const S = { coppia: { id: "pc1", nome: "Box 3" }, stRin: null, catalogo: null };
  const chiamate = [];
  const corpo = fra(APP, "  // Le due stampanti del PC attivo (etichette e A4)", "  // «Rinomina» una stazione del PC attivo");
  const f = new Function("S", "infoDi", "pronto", "scritturaInVolo", "esc", "nomePc", "render", "DISP", "caricaDispositivi", "chiedi", "scrivi", "nonSo", "TEMPO",
    `${corpo}\nreturn { stampantiHtml, rinominaStampante, ST_VECCHIO };`)(
    S, () => ({ stampanti }), () => pronta, () => volo, esc, (p) => p.nome, () => {}, new Map(), () => {}, async () => null,
    (cmd, args) => { chiamate.push({ cmd, args }); return scrivi(cmd, args); }, (c) => `Non so se ${c} è andato a buon fine`, 1000);
  return { S, f, chiamate };
}
const STP = { etichette: { nome: "Zebra Medico", vista: true }, a4: { nome: "HP Medico A4", alias: "A4 corridoio", vista: true }, aiutante: true,
  stazioni: [{ id: "s1", nome: "Sala rossa", etichette: { nome: "Zebra ZD421", alias: "Sala rossa etichette" }, a4: { nome: "HP LaserJet A4" } }, { id: "s2", nome: "OBI", dette: false }] };
{
  const t = telefono({ stampanti: STP });
  const h = t.f.stampantiHtml();
  check(/A4 · A4 corridoio/.test(testo(h)) && /In Windows: HP Medico A4/.test(testo(h)) && /Etichette · Zebra Medico/.test(testo(h)), "la riga: il nome dato per primo, «In Windows: …» sotto; senza nome dato, il nome vero");
  check(/in Sala rossa[\s\S]*Etichette · Sala rossa etichette[\s\S]*In Windows: Zebra ZD421[\s\S]*A4 · HP LaserJet A4/.test(testo(h)), "le stampanti di una postazione, sotto il suo nome («in Sala rossa»)");
  check(/in OBI 🖨️ Stampanti Questa postazione non le dice: aggiorna PS Assist lì/.test(testo(h)), "una postazione di prima: «non le dice: aggiorna PS Assist lì»");
  check((h.match(/data-a="strin"/g) || []).length === 4 && !/data-a="strin"[^>]*disabled/.test(h), "«Rinomina» su ognuna delle quattro (due qui, due della postazione)");
  const v = telefono({ stampanti: STP, volo: true }).f.stampantiHtml();
  check((v.match(/data-a="strin"[^>]*disabled/g) || []).length === 4 && /Finisce l'invio in corso, poi puoi rinominare le stampanti/.test(testo(v)), "con una scrittura in volo: «Rinomina» spento, e il perché");
  const n = telefono({ stampanti: STP, pronta: false }).f.stampantiHtml();
  check(!/data-a="strin"/.test(n), "il PC non collegato adesso: niente «Rinomina» (si guarda e basta)");
  // il campo, e il comando
  t.S.stRin = { k: "s1|etichette", sta: "s1", tipo: "etichette", stampante: "Zebra ZD421", testo: "Sala rossa etichette", errore: "" };
  const campo = t.f.stampantiHtml();
  check(/id="strin"[^>]*value="Sala rossa etichette"/.test(campo) && /in Windows la stampante resta «Zebra ZD421», e si stampa sempre lì/.test(testo(campo)), "il campo: il nome di adesso, e che cosa vuol dire");
  t.S.stRin.testo = "Banco 1";
  t.f.rinominaStampante();
  check(t.chiamate.length === 1 && t.chiamate[0].cmd === "stampanteRinomina" && JSON.stringify(t.chiamate[0].args) === JSON.stringify({ sta: "s1", tipo: "etichette", stampante: "Zebra ZD421", nome: "Banco 1" }),
    `un comando nuovo nella sessione cifrata: ${JSON.stringify(t.chiamate[0] && t.chiamate[0].args)}`);
  const vol = telefono({ stampanti: STP, volo: true });
  vol.S.stRin = { k: "qui|a4", sta: "", tipo: "a4", stampante: "HP Medico A4", testo: "x", errore: "" };
  vol.f.rinominaStampante();
  check(!vol.chiamate.length && /Finisce l'invio/.test(vol.S.stRin.errore), "con una scrittura in volo: niente mandato");
  const vec = telefono({ stampanti: STP, scrivi: async () => { throw new Error("Comando sconosciuto"); } });
  vec.S.stRin = { k: "qui|a4", sta: "", tipo: "a4", stampante: "HP Medico A4", testo: "x", errore: "" };
  vec.f.rinominaStampante();
  await attendi(5);
  check(vec.S.stRin.errore === "Prima aggiorna PS Assist su «Box 3»: questa versione non sa rinominare le stampanti", `un PC di prima: «${vec.S.stRin.errore}»`);
}
// la scelta «Dove stampa», col nome nuovo, anche ricaricata l'app (la scelta ricordata: la stessa stazione, per numero)
{
  const catDue = (nome) => ({ stampa: { stazione: nome, dove: "qui", doveSta: "", auto: true, anag: true, stampanti: { etichette: "Etichette medico (Zebra Medico)", a4: "A4 corridoio (HP Medico A4)" },
    stazioni: [{ id: "s1", nome, presente: true, stampanti: { etichette: "Sala rossa etichette (Zebra ZD421)", a4: "HP LaserJet A4" } }, { id: "s2", nome: "OBI", presente: true }] } });
  const ricordata = { pc1: "sta:s1" };
  const apri = (catalogo) => {
    const S = { catalogo, coppia: { id: "pc1" } };
    const ls = { getItem: () => JSON.stringify(ricordata), setItem() {} };
    return new Function("S", "localStorage", "esc", "render", "DISP", `${fra(APP, "  // La stazione di stampa collegata al PC (il suo nome) e dove vanno i fogli:", "  function ctaHtml(p) {")}
      return { staDi, doveHtml, foglioDove };`)(S, ls, esc, () => {}, new Map());
  };
  let t = apri(catDue("Infermeria 856"));
  check(t.staDi() === "Infermeria 856", "prima: «Infermeria 856»");
  t = apri(catDue("Sala rossa"));   // (l'app ricaricata: il catalogo nuovo, la scelta ricordata per numero)
  const fd = testo(t.foglioDove());
  check(t.staDi() === "Sala rossa" && /Stampa 🖨 Sala rossa/.test(testo(t.doveHtml({ ep: "1" }))) && /✓ Sala rossa/.test(fd), `dopo «Rinomina» e l'app ricaricata: la scelta ricordata è la stessa stazione, col nome nuovo («${testo(t.doveHtml({ ep: "1" }))}»)`);
  check(/PC · locale[^✓]*Etichette: Etichette medico \(Zebra Medico\) · A4: A4 corridoio \(HP Medico A4\)/.test(fd) && /Sala rossa risponde Etichette: Sala rossa etichette \(Zebra ZD421\) · A4: HP LaserJet A4/.test(fd),
    "«Dove stampa»: sotto ogni posto le sue stampanti, coi nomi dati e il nome vero tra parentesi");
}
// il pannello e le Impostazioni del PC: le stesse regole, dal sorgente
{
  const cl = leggi("src/core/42-panel-classe.js"), stp = leggi("extension/stampanti.js");
  check(/this\.stRiga\(x\.stampanti\)/.test(cl) && /this\.stNeiTesti\(esito\.why\)/.test(cl), "il pannello: la scelta con le stampanti di ogni posto, e l'errore dell'ultima stampa con l'alias");
  check(/t: "stazioneStampanteRinomina"/.test(stp) && /nomeStampante\(\{ sta: x\.id, tipo/.test(stp) && /nomeStampante\(\{ sta: "", tipo/.test(stp), "le Impostazioni del PC: «Rinomina» per le stampanti di ogni stazione e di questo PC");
  const pw = leggi("extension/ponte-sw.js");
  check(!/"stampanteRinomina"/.test(fra(pw, "const PONTE_LETTURA", "const ponteSolaLettura")), "il comando è una scrittura: sulla build di sola lettura no");
}

console.log(`\nstampanti-nome: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
