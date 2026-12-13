#!/usr/bin/env node
/*
 * La build «Stampa Infermeria» con la Tabella esami (3.99.3, PSA_INFERMERIA), e la Tabella sotto un login che non
 * ordina nella build intera. Senza browser: il manifest (tools/lettura.mjs), il service worker vero (bg.js con i
 * suoi importScripts, nel Chrome finto), e i pezzi veri del pannello (src/core) presi così come sono:
 *  1. il manifest della build Infermeria: esattamente il content script e l'host del gestionale; quello del medico
 *     uguale byte per byte a quello della 3.99.2;
 *  2. il service worker: i moduli che non servono non si caricano; un messaggio fuori dall'elenco è rifiutato;
 *  3. la porta delle richieste (infPermessa, infPorta): solo GET, solo le finestre Risultati e i referti della pagina;
 *     POST, un indirizzo che non è un risultato, una scheda, il portale: rifiutati;
 *  4. bootInfermeria: niente smartSync, niente segue, niente pannello (nessun costruttore), niente ordini; i valori
 *     all'apertura, i referti mai;
 *  5. la Tabella: monta senza i pulsanti delle richieste solo su una pagina certa (paginaPaziente), solo «Esami»;
 *     Richieste e Farmaci non si raggiungono; il perché nel Registro, con l'MVPG, in ogni caso;
 *  6. «⭳ Carica i referti»: solo quelli non salvati di questo paziente, mai il portale né il service worker che segue
 *     un indirizzo; uno di un altro paziente non si mostra;
 *  7. lo sgombero: le chiavi della pagina (sessionStorage e localStorage) e la Cache Storage, da ogni scheda.
 * (npm run test:nodo)
 */
import { execFileSync } from "node:child_process";
import { discoNuovo, giri, leggi, swNuovo } from "./chrome-finto.mjs";
import { manifestLettura, LETTURA_BANDIERA, LETTURA_HOST } from "../../tools/lettura.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
process.on("unhandledRejection", () => {});
const taglia = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i + 1); if (i < 0 || j < 0) throw new Error("non trovato: " + (i < 0 ? a : b)); return src.slice(i, j); };
const C = (f) => leggi("src/core/" + f);
const json = (x) => JSON.stringify(x);

// ------------------------------------------------------------------ 1. il manifest
console.log("\n1. il manifest");
const base = JSON.parse(leggi("extension/manifest.json"));
const m = manifestLettura(base);
const GEST = "https://smarthealth.multimedica.it/*";
check(LETTURA_HOST === GEST && json(m.host_permissions) === json([GEST]), `host_permissions: solo il gestionale (${json(m.host_permissions)})`);
check(json(m.content_scripts) === json([{ matches: [GEST], exclude_matches: ["https://smarthealth.multimedica.it/jasperserverSAN/*", "https://smarthealth.multimedica.it/UploadDownload/*"],
  js: ["sola-lettura.js", "content.js"], run_at: "document_idle", all_frames: false }]), "content_scripts: uno, il gestionale (stesso modello e stesse esclusioni della build intera), sola-lettura.js + content.js");
check(!("optional_host_permissions" in m) && !("web_accessible_resources" in m), "nessun host facoltativo, nessuna risorsa per le pagine");
check(json(m.permissions) === json(base.permissions), "gli stessi permessi di prima (nessuno in più)");
const tutti = JSON.stringify(m);
check(!/10\.11\.0\.151|crs\.lombardia|servizirl|mmeviewer|registra|diario-icone|ricetta|traccia|portale-pdf/.test(tutti), "niente portale, SISS, visualizzatore, registratore, diario delle icone, ricetta, traccia");
const gestFull = base.content_scripts.find((c) => c.js.includes("content.js"));
check(gestFull && gestFull.matches.includes(GEST) && json(gestFull.exclude_matches) === json(m.content_scripts[0].exclude_matches), "le esclusioni sono quelle della build intera");
{
  let prima = "";
  try { prima = execFileSync("git", ["show", "527037f:ps-app/extension/manifest.json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { prima = ""; }
  check(!prima || prima === leggi("extension/manifest.json"), prima ? "il manifest del medico: byte per byte quello della 3.99.2" : "(git non c'è: il confronto col manifest della 3.99.2 salta)");
}
check(/self\.PSA_INFERMERIA = false;/.test(leggi("extension/sola-lettura.js")) && /self\.PSA_SOLA_LETTURA = false;/.test(leggi("extension/sola-lettura.js")),
  "la sorgente (build del medico): PSA_INFERMERIA e PSA_SOLA_LETTURA spente");
check(/PSA_SOLA_LETTURA = true;/.test(LETTURA_BANDIERA) && /PSA_SOLO_STAZIONE = true;/.test(LETTURA_BANDIERA) && /PSA_INFERMERIA = true;/.test(LETTURA_BANDIERA), "la bandiera della build Infermeria: le tre accese");

// ------------------------------------------------------------------ 2. il service worker
console.log("\n2. il service worker");
const ELENCHI = new Set(["query", "getAll", "getContexts", "getAllWindows"]);
function api(nome = "", sopra = {}) {
  const figli = new Map();
  return new Proxy(function () {}, {
    get: (_, k) => { if (k in sopra) return sopra[k]; if (k === "then" || typeof k === "symbol") return undefined; if (!figli.has(k)) figli.set(k, api(k)); return figli.get(k); },
    apply: () => Promise.resolve(ELENCHI.has(nome) ? [] : undefined),
  });
}
function avviaSw(bandiera) {
  const ascolti = [], caricati = [];
  const onMessage = { addListener: (f) => ascolti.push(f), removeListener() {}, hasListener: () => false };
  const sw = swNuovo(discoNuovo(), {
    chrome: () => ({
      runtime: api("runtime", { id: "psassist", getManifest: () => (bandiera ? m : base), getURL: (x = "") => "chrome-extension://psassist/" + x, lastError: undefined, onMessage }),
      action: api("action"), alarms: api("alarms"), offscreen: api("offscreen"), permissions: api("permissions"), scripting: api("scripting"),
      tabs: api("tabs"), webRequest: api("webRequest"), windows: api("windows"), management: api("management"),
    }),
    globali: () => ({
      crypto, TextEncoder, TextDecoder, URL, URLSearchParams, atob, btoa, setInterval: () => 0, clearInterval: () => {}, queueMicrotask, performance, AbortSignal, AbortController,
      Blob, Response, Request, Headers, navigator: { onLine: true, userAgent: "Chrome/120" }, WebSocket: function () { throw new Error("niente rete"); },
      fetch: async () => { throw new Error("niente rete"); }, caches: { keys: async () => [], delete: async () => true }, addEventListener: () => {}, removeEventListener: () => {}, clients: { matchAll: async () => [] },
    }),
  });
  sw.codice("globalThis.self = globalThis;", "self");
  sw.ctx.importScripts = (...files) => {
    for (const f of files) {
      caricati.push(f);
      if (f === "sola-lettura.js" && bandiera) sw.codice(LETTURA_BANDIERA, "sola-lettura.js (Infermeria)"); else sw.carica("extension/" + f);
    }
  };
  sw.carica("extension/bg.js");
  // un messaggio a tutti gli ascoltatori, come Chrome: la prima risposta vale
  sw.manda = (msg, sender = { id: "psassist", url: "chrome-extension://psassist/stazione.html" }) => new Promise((ris) => {
    let detto = false;
    const reply = (r) => { if (!detto) { detto = true; ris(r); } };
    let asincroni = 0;
    for (const f of ascolti) { try { if (f(msg, sender, reply) === true) asincroni++; } catch { /* come Chrome */ } }
    setTimeout(() => reply(detto ? undefined : { nessuno: true, asincroni }), 300);
  });
  return { sw, caricati, ascolti };
}
const VIA = ["diario-icone.js", "registra.js", "ponte-sw.js", "immagine-sw.js", "segue-sw.js", "appunti-sw.js", "etichetta.js", "etichetta-sw.js", "ricetta-sw.js", "traccia.js", "traccia-sw.js"];
const QUI = ["presa.js", "fuori-sw.js", "cassa.js", "ponte-host.js", "ponte-cripto.js", "archivio.js", "stazione-sw.js", "infermeria-sw.js", "registro-sw.js", "disinstalla-sw.js", "aggiorna.js"];
{
  const I = avviaSw(true);
  await giri(20);
  check(VIA.every((f) => !I.caricati.includes(f)), `non si caricano: ${VIA.join(", ")}`);
  check(QUI.every((f) => I.caricati.includes(f)), `si caricano: ${QUI.join(", ")}`);
  const r1 = await I.sw.manda({ t: "ordineNuovo" }, { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  const r2 = await I.sw.manda({ t: "ponteSveglia" }, { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  const r3 = await I.sw.manda({ t: "apriRefertoSotto", url: "https://smarthealth.multimedica.it/x" }, { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  const r4 = await I.sw.manda({ t: "tabellone", cosa: "sync" }, { id: "psassist", url: "chrome-extension://psassist/tabellone.html" });
  check([r1, r2, r3, r4].every((r) => r && r.ok === false && r.infermeria === true), `un tipo fuori dall'elenco è rifiutato (ordineNuovo, ponteSveglia, apriRefertoSotto, tabellone: ${json([r1, r2, r3, r4].map((r) => r && r.why))})`);
  check(json(I.sw.ev("bgInfRifiuti")) === json(["ordineNuovo", "ponteSveglia", "apriRefertoSotto", "tabellone"]), "…e annotato (bgInfRifiuti)");
  const r5 = await I.sw.manda({ t: "cacheRef", id: "R1", url: "https://smarthealth.multimedica.it/sa4/restrict2/Sa4ViewerExtRedirect.do?REFERTO_ID=R1", ep: "1" }, { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  check(r5 && r5.ok === false && r5.infermeria === true, "cacheRef con un indirizzo (il service worker che segue il link): rifiutato");
  const tipi = I.sw.ev("[...BG_INF_TIPI]");
  check(json(tipi.sort()) === json(["cacheRef", "chiRef", "delRef", "errore", "fuoriDati", "fuoriLibero", "fuoriStato", "getRef", "listRef", "pdfjs", "stampaProva", "stampaProvaRisposta",
    "stampaStato", "stazioneNome", "stazioneOfferta", "stazioneScollega", "stazioneSposta", "stazioneStato", "stazioneVisto"].sort()), `l'elenco esplicito: ${tipi.join(", ")}`);
  const r6 = await I.sw.manda({ t: "getRef", id: "R1", ep: "1" }, { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  check(r6 && r6.infermeria !== true, "un tipo dell'elenco passa (getRef)");
}
{
  const F = avviaSw(false);
  await giri(20);
  check(VIA.every((f) => F.caricati.includes(f)), "la build del medico: si caricano tutti, come prima");
  const r = await F.sw.manda({ t: "ponteSveglia" }, { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  check(!(r && r.infermeria) && F.sw.ev("bgInfRifiuti.length") === 0, "la build del medico: nessun rifiuto «Infermeria»");
}

// ------------------------------------------------------------------ 3. la porta delle richieste
console.log("\n3. la porta delle richieste");
const U05 = C("05-utili.js");
const PORTA = taglia(U05, "  const INF_RIFIUTI = [];", "  async function fetchDocVero(");
class StopError extends Error { constructor(h, b) { super(h); this.head = h; this.body = b; } }
const PG = "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=700003";
const RIS = "https://smarthealth.multimedica.it/sa4rcs/restrict/RcsAccessiRisultatiElenco.do?RCS_ACCESSO_ID=20260010000001";
const REF = "https://smarthealth.multimedica.it/sa4/restrict2/Sa4ViewerExtRedirect.do?ASSISTITO_ID=ESEMPIO&REFERTO_SISTEMA=HL7RIS&REFERTO_ID=aaaa";
const porta = (inf = true) => new Function("INFERMERIA", "StopError", "PANNELLO", "now", "location", "document", "risultatiModel", "refertiModel", "console",
  `${PORTA}\nconst openTab = ${taglia(U05, "  const openTab = ", "\n").replace("  const openTab = ", "")}\nreturn { infPermessa, infPorta, infRifiuta, INF_RIFIUTI, openTab };`)(
  inf, StopError, null, () => "10:00", { href: PG, origin: "https://smarthealth.multimedica.it" }, {}, () => [{ url: RIS }], () => [{ url: REF }], { warn() {} });
{
  const P = porta();
  const pag = { risultati: [RIS], referti: [REF] };
  const no = (o) => P.infPermessa({ base: PG, pagina: pag, ...o });
  check(no({ url: RIS }) === "", "GET di una finestra Risultati che la pagina indica: sì");
  check(/metodo POST/.test(no({ url: RIS, method: "POST" })), "POST: no");
  check(/con un corpo/.test(no({ url: RIS, body: "a=1" })), "un corpo: no");
  check(/non è una finestra Risultati/.test(no({ url: "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoRichiestaCreaRcs&EPISODIO_ID=700003" })), "un indirizzo che non è un risultato (Nuova Richiesta): no");
  check(/che questa pagina non indica/.test(no({ url: RIS.replace(/0001$/, "0999") })), "una finestra Risultati che la pagina non indica: no");
  check(/fuori dal gestionale/.test(no({ url: "http://10.11.0.151:9080/clin-port/x" })) && /fuori dal gestionale/.test(no({ url: "http://10.11.0.151:9080/x.pdf", tipo: "pdf", hop: 1 })), "il portale (e ogni altro sito): no");
  check(/scrive o esce/.test(no({ url: RIS + "&ccsForm=X:Edit" })), "un modulo che scrive: no");
  check(no({ url: REF, tipo: "pdf" }) === "", "il rinvio di un referto che la pagina indica: sì");
  check(/referto che questa pagina non indica/.test(no({ url: REF.replace("aaaa", "bbbb"), tipo: "pdf" })), "il rinvio di un altro referto: no");
  check(no({ url: "https://smarthealth.multimedica.it/x/uploaddownloadservlet.rra2?blobfield=1", tipo: "pdf", hop: 1 }) === "", "il passo dopo, un documento dello stesso sito: sì");
  check(/non è un documento/.test(no({ url: "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=X", tipo: "pdf", hop: 1 })) && /troppi passi/.test(no({ url: "https://smarthealth.multimedica.it/a.pdf", tipo: "pdf", hop: 3 })), "un passo che non è un documento, o il terzo: no");
  let tiro = null;
  try { P.infPorta({ url: RIS, method: "POST", tipo: "pagina" }); } catch (e) { tiro = e; }
  check(tiro instanceof StopError && P.INF_RIFIUTI.length === 1 && /metodo POST/.test(P.INF_RIFIUTI[0].dettaglio) && !/700003|20260010000001/.test(P.INF_RIFIUTI[0].dettaglio), "infPorta: un'eccezione, annotata (senza i numeri del paziente)");
  let scheda = null;
  try { P.openTab("https://smarthealth.multimedica.it/x", "_blank"); } catch (e) { scheda = e; }
  check(scheda instanceof StopError, "una scheda (openTab, anche quella di sottofondo): no");
  const F = porta(false);
  check((() => { try { F.infPorta({ url: RIS, method: "POST" }); return true; } catch { return false; } })(), "la build del medico: la porta non fa niente");
  // le strade, nel sorgente: fetchDocVero e fetchPdf passano dalla porta; la replica del visualizzatore è chiusa
  check(/async function fetchDocVero\([^)]*\) \{\n    infPorta\(\{ url, method, body, tipo: "pagina" \}\)/.test(U05), "fetchDocVero: infPorta per prima cosa");
  check(/async function fetchPdf\([^)]*\) \{\n    infPorta\(\{ url, method: "GET", tipo: "pdf", hop \}\)/.test(C("16-esiti-carrello.js")) && /if \(INFERMERIA\) throw new ViewerError/.test(C("16-esiti-carrello.js")), "fetchPdf: infPorta per prima cosa, e niente replica del visualizzatore");
  check(/function harvestInlinePdf\([^)]*\) \{\n    if \(INFERMERIA\) return Promise\.reject/.test(C("12-modelli-stampa-referti.js")), "harvestInlinePdf: chiusa");
  // ask: il secondo muro, nella pagina
  const A41 = C("41-pannello-base.js");
  const { infAskPermesso, INF_ASK } = new Function(`${taglia(A41, "  const INF_ASK = ", "  const ask = ")}\nreturn { infAskPermesso, INF_ASK };`)();
  check(json([...INF_ASK].sort()) === json(["cacheRef", "chiRef", "delRef", "errore", "getRef", "listRef", "pdfjs"]), `la pagina chiede solo: ${[...INF_ASK].join(", ")}`);
  check(["ordineNuovo", "ordineChi", "smartChi", "ponteOperatore", "apriRefertoSotto", "tabellone", "portale", "segueStato", "schedaNostra"].every((t) => !infAskPermesso({ t }))
    && !infAskPermesso({ t: "cacheRef", url: REF }) && infAskPermesso({ t: "cacheRef", data: "JVBERi0" }), "tutto il resto no (ordini, smart, telefono, portale, schede); cacheRef solo coi byte");
}

// ------------------------------------------------------------------ 4. bootInfermeria
console.log("\n4. bootInfermeria");
const A80 = C("80-avvio.js");
const BOOT = taglia(A80, "  function infPulisciPagina() {", "  // Chi è loggato nel gestionale su questo PC");
check(A80.indexOf("if (INFERMERIA) { bootInfermeria()") < A80.indexOf("if (TABELLONE) { bootTabellone()") && A80.indexOf("if (INFERMERIA) { bootInfermeria()") < A80.indexOf("segueAvvia(pageType)")
  && A80.indexOf("if (INFERMERIA) { bootInfermeria()") < A80.indexOf("smartSync(false)"), "in boot(), la build Infermeria parte per prima: prima del tabellone, di segueAvvia e di smartSync");
function memoria(iniziale = {}) {
  const m = new Map(Object.entries(iniziale));
  const o = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
  return new Proxy(o, { ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: (t, k) => (m.has(k) ? { enumerable: true, configurable: true, value: m.get(k) } : Reflect.getOwnPropertyDescriptor(t, k)) });
}
async function provaBoot({ locale = {}, pagina = { ep: "700003", tipo: "PsoEpisodioClinicoAmbulatorio" }, lista = false, login = false } = {}) {
  const spie = { smartSync: 0, segueAvvia: 0, bootGestionale: 0, ask: 0, ascoltaPdf: 0, costruttore: 0, autoCarica: [], refreshRefCache: 0, tabellaEsamiAvvia: 0, tabella: 0, pulita: false };
  class Panel { constructor() { spie.costruttore++; throw new Error("il costruttore del pannello non si chiama"); } }
  Panel.prototype.autoCarica = async function (o) { spie.autoCarica.push(o); };
  Panel.prototype.refreshRefCache = async function () { spie.refreshRefCache++; };
  const ss = memoria({ "psassist:ris.700003.1": "x", "psassist-inf:psassist:tabEsami.fissa.v1": "true", "altro:x": "1" }), ls = memoria({ "altro:y": "1" });
  const ascolti = [];
  const chrome = { storage: { local: { get: async () => locale }, onChanged: { addListener: (f) => ascolti.push(f) } } };
  const doc = { getElementById: () => null, createElement: () => ({ attachShadow: () => ({ querySelector: () => null }) }) };
  const f = new Function("INFERMERIA", "INF_NS", "NS", "sessionStorage", "localStorage", "self", "caches", "Panel", "findEpisodeId", "document", "location", "esitiModel",
    "tabellaEsami", "chrome", "INF_TAB_ON", "SA4PSO", "IN_PSO", "tabellaTogli", "classify", "paginaPaziente", "eListaArea", "tabellaEsamiAvvia", "TABELLONE",
    "bootTabellone", "smartSync", "segueAvvia", "bootGestionale", "ask", "ascoltaPdf", "haStorico", "console",
    `let INF_TAB_ACCESA = false, PANNELLO = null;\n${BOOT}\nreturn { boot, stato: () => ({ INF_TAB_ACCESA, PANNELLO }) };`)(
    true, "psassist-inf:", "psassist:", ss, ls, {}, undefined, Panel, () => "700003", doc, { href: PG }, () => [],
    () => { spie.tabella++; }, chrome, "infermeria.tabella", true, true, () => {}, () => (login ? "login" : "patient"), () => pagina, () => lista,
    (p) => { spie.tabellaEsamiAvvia++; p.render(); }, false, () => {}, () => { spie.smartSync++; }, () => { spie.segueAvvia++; }, () => { spie.bootGestionale++; },
    () => { spie.ask++; }, () => { spie.ascoltaPdf++; }, () => false, { info() {} });
  f.boot();
  await giri(10);
  return { spie, get stato() { return f.stato(); }, ss, ls, ascolti };
}
{
  const a = await provaBoot({ locale: { "infermeria.tabella": true } });
  const p = a.stato.PANNELLO;
  check(a.spie.smartSync === 0 && a.spie.segueAvvia === 0 && a.spie.bootGestionale === 0 && a.spie.ask === 0 && a.spie.ascoltaPdf === 0, "niente smartSync, niente segue, niente bootGestionale (ordini, conferme, stampe, telefono), nessuna domanda al service worker");
  check(a.spie.costruttore === 0 && p && Object.getPrototypeOf(p).autoCarica && p.soloEsami && p.soloEsami.ep === "700003" && json(p.entry) === json({ labUrl: null, radioUrl: null }),
    "il modello del pannello senza il suo costruttore (nessun ospite, nessun tasto), l'episodio da paginaPaziente, mai i pulsanti delle richieste");
  check(a.spie.tabellaEsamiAvvia === 1 && a.spie.tabella >= 1 && p.render.toString().includes("tabellaEsami"), "il suo render è la Tabella, e basta");
  check(json(a.spie.autoCarica) === json([{ referti: false, apertura: true }]) && a.spie.refreshRefCache === 1, "all'apertura: i valori (autoCarica, referti: false) e quali referti sono già salvati qui");
}
{
  const a = await provaBoot({ locale: {} });
  check(!a.stato.PANNELLO && a.spie.tabella === 0 && a.spie.autoCarica.length === 0, "interruttore spento (la pagina della stazione): niente, nemmeno una lettura");
  a.ascolti.forEach((f) => f({ "infermeria.tabella": { newValue: true } }, "local"));
  await giri(5);
  check(!!a.stato.PANNELLO && a.spie.autoCarica.length === 1, "acceso dalla pagina della stazione: la Tabella arriva senza ricaricare");
}
{
  const a = await provaBoot({ locale: { "infermeria.tabella": true }, pagina: { motivo: "pagina «PsoEpisodioClinicoTriage» senza il modulo AmbulatorioPSO della scheda clinica: questa pagina non la conosco", tipo: "PsoEpisodioClinicoTriage" } });
  check(!a.stato.PANNELLO && a.spie.autoCarica.length === 0, "una pagina che non è certa (paginaPaziente dice di no): niente");
  const b = await provaBoot({ locale: { "infermeria.tabella": true }, lista: true });
  check(!b.stato.PANNELLO, "la lista di un'area: niente");
}
{
  const a = await provaBoot({ locale: { "infermeria.tabella": true, "infermeria.tolta": 123 } });
  check(!a.stato.PANNELLO && a.spie.autoCarica.length === 0 && !a.ss.m.has("psassist:ris.700003.1") && !a.ss.m.has("psassist-inf:psassist:tabEsami.fissa.v1") && a.ss.m.has("altro:x") && a.ls.m.has("altro:y"),
    "la stazione si sta togliendo: alla pagina dopo, prima di tutto, via le sue chiavi (solo le sue), e niente altro");
  const b = await provaBoot({ locale: { "infermeria.tabella": true } });
  b.ascolti.forEach((f) => f({ "disinstalla.via": { newValue: { ts: 1 } } }, "local"));
  check(!b.ss.m.has("psassist:ris.700003.1") && b.stato.INF_TAB_ACCESA === false, "«Disinstalla» con la pagina aperta: la Tabella via, le chiavi via");
}
check(/const store = TABELLONE \? magazzino\(MEM, inoltra\) : INFERMERIA \? magazzino\(depInfermeria\)/.test(C("20-magazzino-cancello.js")) && /sessionStorage\.setItem\(INF_NS \+ k, v\)/.test(C("20-magazzino-cancello.js")),
  "il magazzino «di PC» della build Infermeria sta nel sessionStorage della scheda (niente localStorage, niente specchio)");

// ------------------------------------------------------------------ 5. la Tabella: dove monta, quali schede
console.log("\n5. la Tabella: dove monta, quali schede");
const T54 = C("54-tabella-esami.js");
const P10 = C("10-pagine.js");
// un documento finto dalle pagine d'esempio: il modulo AmbulatorioPSO e i link con EPISODIO_ID (letti col regex)
const attr = (s, k) => { const m = new RegExp(`${k}="([^"]*)"`).exec(s); return m ? m[1].replace(/&amp;/g, "&") : null; };
const docDa = (html) => ({
  querySelector: (sel) => {
    if (sel === 'form[name="AmbulatorioPSO"]') { const m = /<form[^>]*name="AmbulatorioPSO"[^>]*>/.exec(html); return m ? { getAttribute: (k) => attr(m[0], k) } : null; }
    if (/Richieste (Laboratorio|Radiologia)/.test(sel)) return new RegExp(sel.replace(/[[\]"]/g, ".").replace(/a\./, "<a[^>]*")).test(html) ? {} : null;
    if (sel === 'a[title="Terapia"]') return /<a[^>]*title="Terapia"/.test(html) ? {} : null;
    return null;
  },
  querySelectorAll: () => [...html.matchAll(/<(a|form)\b[^>]*(?:href|action)="[^"]*EPISODIO_ID=[^"]*"[^>]*>/g)].map((m) => ({ getAttribute: (k) => attr(m[0], k) })),
});
const param = (u, k) => { try { return new URL(u, "https://x").searchParams.get(k); } catch { return null; } };
const { paginaPaziente } = new Function("param", `${taglia(P10, "  const PAGINA_SCHEDA = ", "  // Patient page: entry links")}\nreturn { paginaPaziente };`)(param);
const ES = (f) => leggi("ps-app/esempi-gestionale/".replace("ps-app/", "") + f);
const esempio = (f) => { try { return leggi("ps-app/esempi-gestionale/" + f); } catch { return readEs(f); } };
function readEs(f) { return leggi("esempi-gestionale/" + f); }
let paz1 = "";
try { paz1 = readEs("paziente-1.html"); } catch { paz1 = ""; }
{
  const senza = paz1.replace(/<a[^>]*title="Richieste (Laboratorio|Radiologia)"[^>]*>[\s\S]*?<\/a>/g, "");
  const a = paginaPaziente(docDa(senza), "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=700001");
  check(a.ep === "700001" && a.tipo === "PsoEpisodioClinicoAmbulatorio", `la pagina del paziente (paziente-1.html) senza i pulsanti delle richieste: certa (${json(a)})`);
  const b = paginaPaziente(docDa(senza), "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=700002");
  check(!b.ep && /l'episodio dell'indirizzo non è quello del modulo/.test(b.motivo), "l'indirizzo dice un altro episodio: no");
  const lista = readEs("lista-ambulatorio.html");
  const c = paginaPaziente(docDa(lista), "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoPazientiAmbulatorio");
  check(!c.ep && /PsoPazientiAmbulatorio/.test(c.motivo) && /AmbulatorioPSO/.test(c.motivo), `la lista dell'area: no, e il perché dice la pagina («${c.motivo}»)`);
  const d = paginaPaziente(docDa(senza.replace(/EPISODIO_ID=700001(?=[&"#])/, "EPISODIO_ID=700099")), "https://smarthealth.multimedica.it/sa4pso/x.do");
  check(!d.ep && /più di un episodio/.test(d.motivo), "la pagina nomina due episodi: no");
  const e = paginaPaziente(docDa("<html><body>Triage</body></html>"), "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoTriage&EPISODIO_ID=700001");
  check(!e.ep && /PsoEpisodioClinicoTriage/.test(e.motivo), `un'altra pagina dell'episodio (il Triage, la cui struttura non conosciamo): no, col suo nome («${e.motivo}»)`);
}
// tabellaPerche e tabellaSchede, nelle due build
const PERCHE = taglia(T54, "  function tabellaPerche(panel) {", "  const tabellaPossibile = ");
const schedeDi = ({ inf = false, sola = false, terapia = false } = {}) => new Function("hasExt", "SOLA_LETTURA", "INFERMERIA", "TABELLONE", "LAVORO", "PONTE_VALORI", "param", "location", "paginaPaziente", "document", "infRifiuta", "StopError",
  `${PERCHE}\nreturn { tabellaPerche, tabellaSchede, tabellaSchedaQui };`)(() => true, sola || inf, inf, false, null, null, param,
  { href: "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=700001" },
  () => ({ motivo: "pagina «X»: un motivo", tipo: "X" }), { querySelector: (s) => (s === 'a[title="Terapia"]' && terapia ? {} : null) },
  (cosa, d) => { rifiuti.push(`${cosa}: ${d}`); throw new StopError("Non in questa build", d); }, StopError);
const rifiuti = [];
const pan = (o = {}) => ({ pageType: "patient", entry: { labUrl: "u", radioUrl: null }, soloEsami: null, soloEsamiPerche: "", epLettura() { return o.ep ?? "700001"; }, ...o });
{
  const full = schedeDi(), fullT = schedeDi({ terapia: true }), inf = schedeDi({ inf: true }), mini = schedeDi({ sola: true });
  check(full.tabellaPerche(pan()) === "" && json(full.tabellaSchede(pan())) === json(["esami", "richieste", "farmaci"]), "build del medico, coi pulsanti: monta, Esami · Richieste · Farmaci (come prima)");
  const senza = pan({ entry: { labUrl: null, radioUrl: null }, soloEsami: { ep: "700001", tipo: "PsoEpisodioClinicoAmbulatorio" } });
  check(full.tabellaPerche(senza) === "" && json(full.tabellaSchede(senza)) === json(["esami"]), "build del medico, SENZA i pulsanti (un login che non ordina), pagina certa: monta, solo Esami");
  check(json(fullT.tabellaSchede(senza)) === json(["esami", "farmaci"]), "…e Farmaci solo se la pagina ha il suo «Terapia»");
  const incerta = pan({ entry: { labUrl: null, radioUrl: null }, soloEsami: null, soloEsamiPerche: "pagina «X»: la pagina nomina più di un episodio" });
  const pi = full.tabellaPerche(incerta);
  check(/pagina senza i pulsanti delle richieste/.test(pi) && /più di un episodio/.test(pi), `senza i pulsanti e non certa: non monta, e il Registro dice perché («${pi}»)`);
  const pa = full.tabellaPerche(pan({ pageType: "vista" }));
  check(/pagina «vista», non del paziente/.test(pa) && /pagina «X»/.test(pa), `una pagina che il pannello non riconosce come del paziente: il perché con la pagina («${pa}»)`);
  check(/nessun episodio della pagina \(pagina «PsoEpisodioClinicoAmbulatorio»\)/.test(full.tabellaPerche(pan({ ep: "" }))), "senza episodio: lo dice, con la pagina");
  check(mini.tabellaPerche(pan()) === "build di sola lettura", "(una sola lettura che non è la Infermeria: come prima, no)");
  check(inf.tabellaPerche(senza) === "" && json(inf.tabellaSchede(senza)) === json(["esami"]) && json(inf.tabellaSchede(pan())) === json(["esami"]), "build Infermeria: monta, e solo Esami (anche se il login avesse i pulsanti)");
  let r = null, f = null;
  try { inf.tabellaSchedaQui(senza, "richieste"); } catch (e) { r = e; }
  try { inf.tabellaSchedaQui(senza, "farmaci"); } catch (e) { f = e; }
  check(r instanceof StopError && f instanceof StopError && rifiuti.length === 2, "build Infermeria: Richieste e Farmaci non si raggiungono (un'eccezione, annotata)");
  let rf = null;
  try { full.tabellaSchedaQui(senza, "richieste"); } catch (e) { rf = e; }
  check(rf instanceof StopError, "build del medico senza i pulsanti: Richieste non si raggiunge");
  // le strade verso Richieste e Farmaci passano tutte di lì
  for (const fn of ["function tabellaRichieste(panel) {\n    tabellaSchedaQui(panel, \"richieste\");", "function tabellaFarmaci(panel) {\n    tabellaSchedaQui(panel, \"farmaci\");",
    "async function farmaciLeggi(panel, auto = false, rileggi = false) {\n    tabellaSchedaQui(panel, \"farmaci\");", "function farmaciAzione(panel, el) {\n    tabellaSchedaQui(panel, \"farmaci\");",
    "async function farmaciConferma(panel) {\n    tabellaSchedaQui(panel, \"farmaci\");"]) check(T54.includes(fn), `${fn.split("(")[0].replace(/^async /, "")}: la scheda controllata per prima cosa`);
  check(/if \(!tabellaSchede\(panel\)\.includes\(TB\.scheda\)\) TB\.scheda = "esami";/.test(T54) && /if \(!tabellaSchede\(panel\)\.includes\(k\)\) \{ try \{ tabellaSchedaQui\(panel, k\); \}/.test(T54), "un clic su una scheda che non c'è: niente; il disegno torna a Esami");
  check(/montata — \$\{INFERMERIA \? "build Infermeria, solo Esami \(sola lettura\) · "/.test(T54) && /pagina senza i pulsanti delle richieste: solo Esami/.test(T54) && /pagina «\$\{\s*param\(location\.href, "MVPG"\)/.test(T54),
    "il Registro: «montata — pagina senza i pulsanti delle richieste: solo Esami · pagina «MVPG» · …»");
  check(/panel\.pageType === "patient" \|\| \/\^PsoEpisodio\/\.test\(param\(location\.href, "MVPG"\)/.test(T54), "il Registro dice perché anche su una pagina PsoEpisodio… che il pannello non riconosce");
}
// la pausa (un altro utente nel gestionale) è del telefono: la Tabella non la guarda
check(!/pausa|operatore/.test(PERCHE) && !/pausa/.test(taglia(T54, "  function tabellaEsami(panel) {", "  function tabellaTetto()")), "la pausa e l'operatore non fermano la Tabella (sono del telefono: ponteRisposta)");
check(/epLettura\(\) \{ return this\.epDiQuesta\(\) \|\| \(this\.soloEsami/.test(C("47-panel-stanza.js")) && /epDiQuesta\(\) \{ return this\.episodeId && !this\.listaPs\(\)/.test(C("47-panel-stanza.js")),
  "epLettura per leggere; epDiQuesta (ordini, Richieste, telefono) com'era");

// ------------------------------------------------------------------ 6. i referti: solo da «⭳ Carica i referti»
console.log("\n6. i referti");
const P50 = C("50-panel-referti.js");
{
  // autoCarica nella build Infermeria: i referti mai, anche se ce ne sono da salvare
  const AUTO = taglia(P50, "    async autoCarica(", "    fermaAuto()");
  const conta = { valori: 0, referti: 0 };
  const store = { m: {}, get(k, d) { return k in this.m ? this.m[k] : d; }, set(k, v) { this.m[k] = v; } };
  const metodo = new Function("hasExt", "store", "AUTO_CARICA", "Date", "firmaLab", "document", "location", "refertoTipo", "serveLab", "riprovaDaSolo", "labLetto", "segnaFallito",
    "fallito", "togliFallito", "sleep", "now", "window", "INFERMERIA", `return ({ ${AUTO} });`)(() => true, store, "auto", Date, () => "F1", {}, { href: "" }, (e) => e.tipo, () => true, () => true,
    () => {}, () => {}, () => null, () => {}, async () => {}, () => "", { addEventListener() {}, removeEventListener() {} }, true);
  const p = Object.assign(metodo, { esiti: [{ kind: "valori", id: "R1", tipo: "lab" }, { kind: "referto", id: "X1", tipo: "rx" }], refCache: {}, epLettura: () => "700003", finestreMancanti: () => [],
    ordineInCorso: () => false, refreshRefCache: async () => {}, caricaStorico: async () => {}, conPortale: () => false, log() {}, render() {},
    refertiMostrati() { return this.esiti.filter((e) => e.kind === "referto"); }, caricaValori: async () => { conta.valori++; return true; }, caricaReferti: async () => { conta.referti++; } });
  await p.autoCarica({ apertura: false });
  check(conta.valori === 1 && conta.referti === 0, "all'apertura (build Infermeria): i valori sì, i referti no — anche con un referto non salvato");
}
{
  // «⭳ Carica i referti»: saveAllReferti, solo quelli non salvati su questo PC
  const SAVE = taglia(P50, "    async saveAllReferti(", "    // dopo i valori, i referti");
  const presi = [];
  const tab = { m: {}, get(k, d) { return k in this.m ? this.m[k] : d; }, set(k, v) { this.m[k] = v; } };
  const f = new Function("hasExt", "riprovaDaSolo", "sleep", "PAUSA_REF", "tabStore", "testoAuto", "segnaFallito", "shortLabel", "now", `return ({ ${SAVE.replace(/\n    \}\s*$/, "\n    }")} });`)(
    () => true, () => true, async () => {}, [0, 0], tab, () => true, () => {}, (x) => x, () => "");
  const p = Object.assign(f, { episodeId: "700003", refCache: { R1: 1 }, refBusy: {}, log() {}, render() {}, txtKey: (id) => "t." + id,
    refertiMostrati: () => [{ id: "R1", label: "RX TORACE" }, { id: "R2", label: "ECG" }], inFila: (e, fn) => fn(),
    scaricaReferto: async (e) => { presi.push(e.id); return { salvato: true, buf: new ArrayBuffer(1) }; }, leggiTesto: async () => ({}), refertoRotto() {} });
  await p.saveAllReferti({});
  check(json(presi) === json(["R2"]), "«⭳ Carica i referti»: solo il referto non ancora salvato su questo PC (R2), mai quello già salvato (R1)");
  check(/async function tabellaCaricaReferti\(panel\) \{\n    if \(!INFERMERIA/.test(T54) && /await panel\.caricaReferti\(\)/.test(taglia(T54, "  async function tabellaCaricaReferti(", "  // «⭳ Leggi»"))
    && /if \(t\.closest\("\[data-tbrefcar\]"\)\) return tabellaCaricaReferti\(panel\);/.test(T54), "il bottone porta a caricaReferti → saveAllReferti (il lettore di sempre, con l'identità guardata)");
  check(/if \(!INFERMERIA\) await panel\.caricaReferti\(\)/.test(T54), "«↻ Rileggi» nella build Infermeria: solo i valori");
}
{
  // scaricaReferto nella build Infermeria: il portale (una scheda dietro) no; il service worker che segue l'indirizzo no
  const SCARICA = taglia(P50, "    async scaricaReferto(e) {", "    // Il perché di un referto non letto");
  const chiesti = [];
  const mk = (fetchPdf) => Object.assign(new Function("hasExt", "ask", "bufDaB64", "nelPortale", "fetchPdf", "segnaPortale", "StopError", "INFERMERIA", "bufB64",
    `return ({ ${SCARICA.replace(/\n    \}\s*$/, "\n    }")} });`)(() => true, async (m) => { chiesti.push(m); return { ok: true, size: 9 }; }, (x) => x, () => true, fetchPdf, () => {}, StopError, true, () => "JVBERi0"),
    { episodeId: "700003", refCache: {}, chiavePaz: () => "cf:x", refertoDalPortale: async () => { chiesti.push({ t: "PORTALE" }); return new ArrayBuffer(1); } });
  let e1 = null;
  try { await mk(async () => { const x = new StopError("Il referto si apre nel portale", "rimanda a http://10.11.0.151:9080"); x.portale = "http://10.11.0.151:9080"; throw x; }).scaricaReferto({ id: "R9", url: REF }); } catch (e) { e1 = e; }
  check(e1 && /sta nel portale/.test(e1.head) && /icona del gestionale/.test(e1.body) && !chiesti.some((m) => m.t === "PORTALE" || (m.t === "cacheRef" && m.url)), "un referto che rimanda al portale: «Il referto sta nel portale — si apre dall'icona del gestionale», nessuna scheda, nessun service worker");
  chiesti.length = 0;
  const r = await mk(async () => ({ blob: { arrayBuffer: async () => new ArrayBuffer(4) } })).scaricaReferto({ id: "R8", url: REF });
  check(r.salvato && chiesti.length === 1 && chiesti[0].t === "cacheRef" && typeof chiesti[0].data === "string" && !chiesti[0].url && !nelPortaleUsato(), "letto dalla pagina: salvato su questo PC coi suoi byte (cacheRef con `data`, mai con `url`)");
  function nelPortaleUsato() { return chiesti.some((m) => m.t === "PORTALE"); }
  // un referto di un altro paziente: non si tiene e non si mostra (regola 18, leggiTesto; nella Tabella: GRAVE_ALTRO)
  const LT = taglia(P50, "    async leggiTesto(e, buf, { soloIdentita = false } = {}) {", "    // Cosa si mostra di un referto letto.");
  const tab = { m: {}, get(k, d) { return k in this.m ? this.m[k] : d; }, set(k, v) { this.m[k] = v; } };
  const det = [];
  const p = Object.assign(new Function("testoPdf", "identitaReferto", "hasExt", "ask", "tabStore", "fallito", "togliFallito", "segnaFallito", "refertoMostrato", "shortLabel", "now",
    `return ({ ${LT.replace(/\n    \}\s*$/, "\n    }")} });`)(async () => ({ righe: ["COGNOME ALTRO", "RXX"], lettore: "x" }), () => ({ esito: "altro", via: "cf" }), () => true, async (m) => { det.push(m.t); return { ok: true }; },
    tab, () => null, () => {}, () => {}, () => [], (x) => x, () => ""), { episodeId: "700003", refCache: { R7: 1 }, identitaPaz: () => ({}), togliRefertoDaScheda: async () => {}, erroreIdentita() { det.push("ERRORE"); },
    txtKey: (id) => "t." + id, archiviaReferto() { det.push("ARCHIVIO"); }, log() {} });
  const z = await p.leggiTesto({ id: "R7", label: "RX" }, new ArrayBuffer(3));
  check(z.altro && tab.m["t.R7"] && tab.m["t.R7"].altro && det.includes("delRef") && det.includes("ERRORE") && !("R7" in p.refCache) && !det.includes("ARCHIVIO"),
    "un referto di un altro paziente: la copia tolta (delRef), il testo mai tenuto, l'errore detto");
  check(/const concl = grave \? GRAVE_ALTRO/.test(T54), "…e nella Tabella al suo posto «Errore grave» (GRAVE_ALTRO), mai il testo");
  check(/archiviaReferto\(e, righe, verificato = false\) \{\n      if \(INFERMERIA\) return;/.test(C("48-panel-esiti.js")) && /archiviaPrelievo\(e, rows, cf, scartate, letto = 0\) \{\n      if \(INFERMERIA/.test(C("48-panel-esiti.js")),
    "nella build Infermeria niente scheda clinica nell'archivio dell'estensione (referti e prelievi restano nella scheda)");
  check(/stampa: INFERMERIA \? null : \(\) => this\.stampaReferto\(e, buf\)/.test(C("52-panel-eo-esami.js")) && /if \(INFERMERIA\) \{ panel\.log\(/.test(taglia(T54, "  async function tabellaApri(", "  // Lo stile del riquadro")),
    "«Apri»: il visore in sola lettura (niente «Stampa»), mai una scheda col PDF");
}

// ------------------------------------------------------------------ 7. lo sgombero
console.log("\n7. lo sgombero");
{
  const D = leggi("extension/disinstalla-sw.js");
  const PAG = taglia(D, "const DIS_NS_INF = ", "// I passi 2–5.");
  const iniettati = [];
  const pagine = [];
  const tabs = { query: async (q) => { pagine.push(q); return [{ id: 1 }, { id: 2 }]; } };
  const fai = new Function("chrome", "disEntro", "DIS_NS", `${PAG}\nreturn disPagine;`)({ runtime: { getManifest: () => m }, scripting: { executeScript: async (o) => { iniettati.push(o); return [{ result: true }]; } }, tabs },
    (p) => p, "psassist:");
  const n = await fai();
  check(n === 2 && json(pagine[0]) === json({ url: [GEST] }), "build Infermeria: ogni scheda aperta del gestionale (dal suo host), tutte e due");
  // la funzione iniettata, sulla memoria finta di una scheda
  const ls = memoria({ "psassist:x": "1", "altro": "1" }), ss = memoria({ "psassist:ris.1": "1", "psassist-inf:psassist:auto": "1", "suo": "1" });
  const cancellate = [];
  const cache = { keys: async () => ["psassist-x", "del-gestionale"], delete: async (k) => { cancellate.push(k); return true; } };
  const g = new Function("localStorage", "sessionStorage", "self", "caches", `return (${iniettati[0].func.toString()})`)(ls, ss, { caches: cache }, cache);
  await g(...iniettati[0].args);
  check(!ls.m.has("psassist:x") && ls.m.has("altro") && !ss.m.has("psassist:ris.1") && !ss.m.has("psassist-inf:psassist:auto") && ss.m.has("suo"), "nella pagina: via le chiavi del pannello e del magazzino della build Infermeria, nient'altro");
  check(json(cancellate) === json(["psassist-x"]), "…e la Cache Storage col nostro nome (quella del gestionale resta)");
  const INF = leggi("extension/infermeria-sw.js");
  const sg = taglia(INF, "async function infSgombera() {", "\nif (infVale())");
  check(sg.indexOf("disPagine()") > 0 && sg.indexOf("disPagine()") < sg.indexOf("await svuota();") && /caches\.keys\(\)/.test(sg), "le 12 ore: le schede del gestionale pulite prima di svuotare, e la Cache Storage dell'estensione");
  check(/pagine: typeof self !== "undefined" && self\.PSA_INFERMERIA === true/.test(leggi("extension/stazione-sw.js")), "«Disinstalla» dal telefono (stzDisinstalla): anche le pagine, nella build Infermeria");
  check(/await fai\(chrome\.storage\.local\.clear\(\)\)/.test(D) && /const KEY = /.test(leggi("extension/bg.js")) && /chrome\.storage\.local\.get\(KEY\(msg\.id\)\)/.test(leggi("extension/bg.js")),
    "i referti salvati stanno in chrome.storage.local (KEY): lo svuotano le 12 ore e «Disinstalla»");
  check(/if \(m\.revoca\) \{   \/\/ il PC ha scollegato questa stazione\n    await stzMappaTogli\(\);/.test(leggi("extension/stazione-sw.js")), "la mappa (storage.session) va via anche quando il PC del medico la scollega");
}

await giri(5);
console.log(`\ninfermeria-tabella: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
