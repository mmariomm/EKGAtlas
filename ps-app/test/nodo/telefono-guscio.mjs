#!/usr/bin/env node
/*
 * (3.99.4) L'app del telefono che si aggiorna:
 *   1. public/ponte/sw.js VERO in una vm (cache, fetch, clients finti): il guscio a GENERAZIONI — scaricato tutto, poi
 *      una scrittura sola lo fa valere; la pagina riceve l'HTML coi suoi file segnati (`app.js?g=N`, `app.css?g=N`) e
 *      li ha da quella generazione anche quando intanto ne è arrivata un'altra: app.js nuovo con app.css vecchio (o il
 *      contrario) non si può più. Un file che non arriva: niente cambia. La rete lenta: l'app si apre lo stesso.
 *      Le pagine aperte lo sanno (`{ t: "nuova" }`).
 *   2. public/ponte/app.js VERO (i pezzi: la barra, l'ascolto del service worker): «Nuova versione pronta — tocca per
 *      aggiornare», mai un ricaricamento da sé, mai con del testo non mandato o un invio in corso; la prima installazione
 *      non è una versione nuova.
 * (npm run test:nodo)
 */
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SW = readFileSync(join(radice, "public/ponte/sw.js"), "utf8");
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
const pezzo = (da, a) => { const i = APP.indexOf(da), j = APP.indexOf(a, i); if (i < 0 || j < i) throw new Error("non trovato: " + da); return APP.slice(i, j); };
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ il sito (la rete), le casse, i client
const SCOPO = "https://ripetitore.finto/ponte/";
const HTML = `<!doctype html><link rel="stylesheet" href="app.css"><script src="cripto.js"></script><script src="etichetta.js"></script><script src="app.js"></script>`;
const sito = { v: 1, rotto: new Set(), lento: 0, chieste: [] };
const corpo = (p, v) => (p === "/ponte/" ? HTML.replace("<!doctype html>", `<!doctype html><!--v${v}-->`) : `/* ${p} v${v} */`);
async function rete(req) {
  const u = new URL(typeof req === "string" ? req : req.url);
  sito.chieste.push(u.pathname + u.search);
  if (sito.lento) await attendi(sito.lento);
  if (sito.giu) throw new TypeError("Failed to fetch");
  const v = sito.v, p = u.pathname;
  const r = sito.rotto.has(p) ? new Response("no", { status: 500 }) : new Response(corpo(p, v), { status: 200, headers: { "content-type": p.endsWith(".css") ? "text/css" : "text/plain", "content-security-policy": "default-src 'self'",
    // (come un sito vero: la lunghezza del corpo, e la compressione detta dal server)
    "content-length": String(new TextEncoder().encode(corpo(p, v)).length), "content-encoding": "gzip" } });
  Object.defineProperty(r, "type", { value: "basic" });
  return r;
}
const casse = new Map();
const chiaveDi = (k) => (typeof k === "string" ? new URL(k, SCOPO).href : k.url);
function cassa() {
  const m = new Map();
  return {
    m,
    match: async (k) => { const r = m.get(chiaveDi(k)); return r ? r.clone() : undefined; },
    put: async (k, r) => { m.set(chiaveDi(k), r.clone()); },
    keys: async () => [...m.keys()].map((u) => ({ url: u })),
    delete: async (k) => m.delete(chiaveDi(k)),
  };
}
const caches = {
  open: async (n) => { if (!casse.has(n)) casse.set(n, cassa()); return casse.get(n); },
  keys: async () => [...casse.keys()], delete: async (n) => casse.delete(n),
  match: async (k) => { for (const c of casse.values()) { const r = await c.match(k); if (r) return r; } return undefined; },
};
const messaggi = [];
function nuovoSw() {
  const asc = {};
  const self = {
    registration: { scope: SCOPO }, location: { origin: "https://ripetitore.finto" },
    addEventListener: (t, f) => { asc[t] = f; }, skipWaiting: async () => {},
    clients: { claim: async () => {}, matchAll: async () => [{ postMessage: (m) => messaggi.push(m) }] },
  };
  const ctx = vm.createContext({ self, caches, fetch: rete, Request, Response, Headers, URL, setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 300)), Promise, Uint8Array, Number, String, Error, Set });
  vm.runInContext(SW, ctx, { filename: "sw.js" });
  const evento = async (t, x = {}) => {
    const attese = [];
    let risposta = null;
    asc[t]({ ...x, waitUntil: (p) => attese.push(p), respondWith: (p) => { risposta = p; } });
    const r = risposta ? await risposta : null;
    return { r, fine: Promise.allSettled(attese) };
  };
  return { evento, apri: async () => { const { r, fine } = await evento("fetch", { request: { url: SCOPO, method: "GET", mode: "navigate" } }); return { html: r ? await r.text() : "", r, fine }; },
    file: async (p) => { const { r } = await evento("fetch", { request: { url: new URL(p, SCOPO).href, method: "GET", mode: "no-cors" } }); return r ? await r.text() : ""; } };
}
// la pagina: l'HTML che ha avuto, e i file che chiede (quelli segnati)
const segnati = (html) => Object.fromEntries([...html.matchAll(/(?:src|href)="([\w.-]+)(\?g=\d+)?"/g)].map((m) => [m[1], m[1] + (m[2] || "")]));

// ================================================================== 1. il service worker
console.log("\nil guscio a generazioni: mai app.js di una versione con app.css di un'altra");
// (sullo stesso sito c'è anche EKG Atlas, con le sue casse; e la cassa del guscio di una versione di prima)
for (const n of ["ekg-atlas-v7", "workbox-precache-v2-https://ripetitore.finto/", "ponte-guscio-3.99.1"]) await (await caches.open(n)).put("https://ripetitore.finto/x", new Response("x"));
const w = nuovoSw();
await (await w.evento("install")).fine;
await (await w.evento("activate")).fine;
const CASSA = /const CASSA = "([^"]+)"/.exec(SW)[1];
check(casse.has("ekg-atlas-v7") && casse.has("workbox-precache-v2-https://ripetitore.finto/") && !casse.has("ponte-guscio-3.99.1") && casse.has(CASSA),
  `attivato: via solo le casse «ponte-guscio-» di prima — quelle di EKG Atlas restano (${[...casse.keys()].join(", ")})`);
let p1 = await w.apri();
await p1.fine;
const f1 = segnati(p1.html);
check(f1["app.js"] === "app.js?g=1" && f1["app.css"] === "app.css?g=1" && f1["cripto.js"] === "cripto.js?g=1" && /<!--v1-->/.test(p1.html),
  `installato: la pagina della generazione 1, coi suoi file segnati (${Object.values(f1).join(", ")})`);
check(p1.r.headers.get("content-security-policy") === "default-src 'self'" && p1.r.headers.get("content-type") === "text/plain", "l'HTML riscritto tiene le intestazioni del sito (la sua CSP, il tipo)");
check(p1.r.headers.get("content-length") === null && p1.r.headers.get("content-encoding") === null,
  "…tranne la lunghezza e la compressione: il corpo riscritto è più lungo, ed è testo semplice");
check((await w.file(f1["app.js"])).includes("v1") && (await w.file(f1["app.css"])).includes("v1"), "app.js e app.css della generazione 1");
// una versione nuova sul sito: app.js E app.css cambiano
sito.v = 2;
messaggi.length = 0;
const p2 = await w.apri();
await p2.fine;
const f2 = segnati(p2.html);
check(f2["app.js"] === "app.js?g=2" && f2["app.css"] === "app.css?g=2" && /<!--v2-->/.test(p2.html), "riaperta: la versione nuova, scaricata tutta, è la generazione 2");
check(messaggi.some((m) => m.t === "nuova" && m.g === 2), "le pagine aperte lo sanno: { t: \"nuova\" }");
check((await w.file(f1["app.css"])).includes("v1") && (await w.file(f1["app.js"])).includes("v1"),
  "la pagina aperta prima (generazione 1) chiede ancora i suoi file: li ha tutti e due della 1 — mai app.js nuovo con app.css vecchio");
check((await w.file(f2["app.css"])).includes("v2") && (await w.file(f2["app.js"])).includes("v2"), "la pagina nuova: tutti e due della 2");
// un file che non arriva (il CSS nuovo, con la rete che cade a metà): niente cambia
sito.v = 3; sito.rotto.add("/ponte/app.css");
messaggi.length = 0;
const p3 = await w.apri();
await p3.fine;
const f3 = segnati(p3.html);
check(f3["app.js"] === "app.js?g=2" && (await w.file(f3["app.js"])).includes("v2") && (await w.file(f3["app.css"])).includes("v2") && !messaggi.length,
  "app.css nuovo che non arriva: resta la generazione 2, intera (niente app.js della 3 con app.css della 2)");
sito.rotto.clear();
// la rete lenta: l'app si apre lo stesso (con quello che ha), la generazione nuova arriva dopo e lo dice
sito.lento = 600;
const t0 = Date.now();
const p4 = await w.apri();
const dt = Date.now() - t0;
check(segnati(p4.html)["app.js"] === "app.js?g=2" && dt < 600, `la rete lenta: l'app si apre con la generazione 2, senza aspettare la rete (${dt} ms)`);
await p4.fine;
check(messaggi.some((m) => m.t === "nuova" && m.g === 3) && (await w.file("app.js?g=3")).includes("v3") && (await w.file("app.css?g=3")).includes("v3"), "…poi la 3 arriva intera, e le pagine lo sanno");
sito.lento = 0;
// le generazioni vecchie se ne vanno (resta quella prima, per chi l'ha aperta)
const chiavi = [...casse.values()].flatMap((c) => [...c.m.keys()]);
check(!chiavi.some((k) => /\?g=1$/.test(k)) && chiavi.some((k) => /\?g=2$/.test(k)) && chiavi.some((k) => /\?g=3$/.test(k)), "si tengono l'ultima e quella prima");
// senza rete: la generazione di adesso
sito.giu = true;
const p5 = await w.apri();
await p5.fine;
check(segnati(p5.html)["app.js"] === "app.js?g=3" && (await w.file("app.css?g=3")).includes("v3"), "senza rete: si apre con la generazione 3");
sito.giu = false;
// uguale: nessuna generazione nuova, nessun messaggio
messaggi.length = 0;
await (await w.apri()).fine;
check(!messaggi.length && !chiavi.some((k) => /\?g=4$/.test(k)), "niente di cambiato sul sito: nessuna generazione nuova, nessuna barra");
// un service worker nuovo (riavviato): sa ancora qual è la generazione
const w2 = nuovoSw();
check(segnati((await w2.apri()).html)["app.js"] === "app.js?g=3", "il service worker ripartito: la generazione 3 (dall'interruttore nella cassa)");

// ================================================================== 2. la barra nella pagina
console.log("\nla barra «Nuova versione pronta»: mai da sé, mai sopra il testo non mandato o un invio in corso");
{
  const BARRA = pezzo("  // ---- (3.99.4) la versione nuova dell'app", "  // ------------------------------------------------------------- i comandi");
  const ASCOLTA = pezzo('  if ("serviceWorker" in navigator) {\n    const prima', "  (async function avvia()");
  const campi = [];
  const S = { nuovaVersione: false, attese: new Map(), azioni: [], cbozze: new Map(), sel: new Set(), promTesto: "", tf: null, eti: null };
  const T = { render: 0, ricarica: 0 };
  const asc = {};
  const navigator = { serviceWorker: { controller: {}, addEventListener: (t, f) => { asc[t] = f; } } };
  const document = { querySelectorAll: () => campi };
  const f = new Function("S", "scritturaInVolo", "gGiro", "azGiro", "document", "render", "navigator",
    `${BARRA}\n${ASCOLTA}\nreturn { barraNuova, puoRicaricare, nuovaVersione };`)(S, () => false, false, false, document, () => { T.render++; }, navigator);
  check(f.barraNuova() === "", "nessuna versione nuova: niente barra");
  asc.message({ data: { t: "nuova", g: 2 } });
  check(S.nuovaVersione && /Nuova versione pronta — tocca per aggiornare/.test(f.barraNuova()) && /data-a="nuovav"/.test(f.barraNuova()) && T.ricarica === 0,
    "il service worker dice «nuova»: la barra, discreta — niente ricaricato");
  S.promTesto = "11:30 tropo";
  check(f.barraNuova() === "" && !f.puoRicaricare(), "con del testo non mandato (il «+ nota»): niente barra");
  S.promTesto = "";
  campi.push({ value: "dolore toracico da" });
  check(f.barraNuova() === "", "…o scritto in un campo (la cartella, il quesito)");
  campi.length = 0;
  S.tf = { ep: "E1", val: {}, toccati: new Set(["SOMMINISTRAZIONE_VIA"]), stato: "" };
  check(f.barraNuova() === "", "…o una scatola della Terapia toccata (anche solo la tendina della via: nessun campo di testo pieno)");
  S.tf = { ep: "E1", val: {}, toccati: new Set(), stato: "" };
  check(/Nuova versione pronta/.test(f.barraNuova()), "…il foglio della Terapia aperto ma non toccato: la barra c'è");
  S.tf = null;
  S.attese.set(1, { msg: { cmd: "ordina", rq: "x" } });
  check(f.barraNuova() === "", "con un invio in corso: niente barra");
  S.attese.clear();
  S.attese.set(2, { msg: { cmd: "pazienti", auto: true } });
  check(/Nuova versione pronta/.test(f.barraNuova()), "una lettura che l'app fa da sé non la ferma: la barra torna");
  // la prima installazione (nessun controller all'apertura) non è una versione nuova
  const S2 = { nuovaVersione: false };
  const asc2 = {};
  const nav2 = { serviceWorker: { controller: null, addEventListener: (t, fn) => { asc2[t] = fn; } } };
  new Function("S", "scritturaInVolo", "gGiro", "azGiro", "document", "render", "navigator", `${BARRA}\n${ASCOLTA}`)(S2, () => false, false, false, document, () => {}, nav2);
  asc2.controllerchange();
  check(!S2.nuovaVersione, "la prima installazione del service worker: nessuna barra");
  const S3 = { nuovaVersione: false };
  const asc3 = {};
  new Function("S", "scritturaInVolo", "gGiro", "azGiro", "document", "render", "navigator", `${BARRA}\n${ASCOLTA}`)(S3, () => false, false, false, document, () => {}, { serviceWorker: { controller: {}, addEventListener: (t, fn) => { asc3[t] = fn; } } });
  asc3.controllerchange();
  check(S3.nuovaVersione === true, "un service worker nuovo che prende la pagina (controllerchange): la barra");
  check(/a === "nuovav"\) \{ if \(puoRicaricare\(\)\) location\.reload\(\); else render\(\); \}/.test(APP) && !/location\.reload\(\)/.test(BARRA + ASCOLTA),
    "si ricarica solo col tocco sulla barra (e solo se non perde niente)");
}

console.log(`\ntelefono-guscio: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
