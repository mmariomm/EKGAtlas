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
  try { prima = execFileSync("git", ["show", "5758fb5:ps-app/extension/manifest.json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { prima = ""; }
  const senzaVersione = (t) => t.replace(/"version": "[^"]+"/, '"version": "x"');
  check(!prima || senzaVersione(prima) === senzaVersione(leggi("extension/manifest.json")), prima ? "il manifest del medico: byte per byte quello della 3.99.2 (tranne il numero di versione)" : "(git non c'è: il confronto col manifest della 3.99.2 salta)");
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
const REF_E = "https://smarthealth.multimedica.it/sa4/restrict2/Sa4ViewerExtRedirect.do?ASSISTITO_ID=ESEMPIO&REFERTO_ID=R1";
const VIA = ["diario-icone.js", "registra.js", "ponte-sw.js", "immagine-sw.js", "segue-sw.js", "appunti-sw.js", "etichetta.js", "etichetta-sw.js", "ricetta-sw.js", "traccia.js", "traccia-sw.js"];
const QUI = ["presa.js", "fuori-sw.js", "cassa.js", "ponte-host.js", "ponte-cripto.js", "archivio.js", "stazione-sw.js", "infermeria-sw.js", "registro-sw.js", "disinstalla-sw.js", "aggiorna.js"];
{
  const I = avviaSw(true);
  await giri(20);
  check(VIA.every((f) => !I.caricati.includes(f)), `non si caricano: ${VIA.join(", ")}`);
  check(QUI.every((f) => I.caricati.includes(f)), `si caricano: ${QUI.join(", ")}`);
  check(I.sw.ev("typeof ponteIndirizzo") === "function" && I.sw.ev("typeof stzAvvia") === "function" && I.sw.ev("typeof annForse") === "function",
    "senza ponte-sw.js la stazione e il registro hanno lo stesso l'indirizzo del ripetitore (ponteIndirizzo)");
  check(await I.sw.ev("ponteIndirizzo()") === "https://ekg-atlas.whirly.workers.dev" || (await I.sw.ev("ponteIndirizzo()")).startsWith("http"), "…quello della build");
  const r1 = await I.sw.manda({ t: "ordineNuovo" }, { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  const r2 = await I.sw.manda({ t: "ponteSveglia" }, { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  const r3 = await I.sw.manda({ t: "apriRefertoSotto", url: "https://smarthealth.multimedica.it/x" }, { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  const r4 = await I.sw.manda({ t: "tabellone", cosa: "sync" }, { id: "psassist", url: "chrome-extension://psassist/tabellone.html" });
  check([r1, r2, r3, r4].every((r) => r && r.ok === false && r.infermeria === true), `un tipo fuori dall'elenco è rifiutato (ordineNuovo, ponteSveglia, apriRefertoSotto, tabellone: ${json([r1, r2, r3, r4].map((r) => r && r.why))})`);
  check(json(I.sw.ev("bgInfRifiuti")) === json(["ordineNuovo", "ponteSveglia", "apriRefertoSotto", "tabellone"]), "…e annotato (bgInfRifiuti)");
  const r5 = await I.sw.manda({ t: "cacheRef", id: "R1", url: "https://smarthealth.multimedica.it/sa4/restrict2/Sa4ViewerExtRedirect.do?REFERTO_ID=R1", ep: "1" }, { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  const r5b = await I.sw.manda({ t: "cacheRef", id: "R1", url: "https://smarthealth.multimedica.it/sa4/restrict2/Sa4ViewerExtRedirect.do?REFERTO_ID=R1", ep: "1", op: "0123456789abcdef01234567" }, { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  check(r5 && r5.ok === false && r5b && r5b.ok === false && /non è un PDF/.test(r5b.why), "cacheRef con un indirizzo (il service worker che segue il link): rifiutato, con o senza operatore");
  const tipi = I.sw.ev("[...BG_INF_TIPI]");
  check(json(tipi.sort()) === json(["cacheRef", "chiRef", "delRef", "errore", "fuoriDati", "fuoriLibero", "fuoriStato", "getRef", "infCache", "listRef", "pdfjs", "stampaProva", "stampaProvaRisposta",
    "stampaStato", "stazioneNome", "stazioneOfferta", "stazioneScollega", "stazioneSposta", "stazioneStato", "stazioneVisto"].sort()), `l'elenco esplicito: ${tipi.join(", ")}`);
  const r6 = await I.sw.manda({ t: "getRef", id: "R1", ep: "1" }, { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  check(r6 && r6.infermeria !== true, "un tipo dell'elenco passa (getRef)");
  // (Fix 3.99.3) il registro degli errori: un referto non letto (refertoRotto) — su disco niente, e niente che dica il paziente
  const gest = { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 };
  for (let i = 0; i < 3; i++) await I.sw.manda({ t: "errore", tipo: "referto", dati: { episodio: "700003", referto: "R" + i, sistema: "HL7RIS", motivo: "Il referto si apre dall'icona del gestionale", url: REF_E }, pagina: "PsoEpisodioClinicoAmbulatorio" }, gest);
  await giri(20);
  const errI = I.sw.ev("bgInfErrori").filter((e) => e.tipo !== "registro dei PC");   // (3.99.5: qui non c'è rete, e l'annuncio non riuscito si segna anche lui)
  check(!("errori.v1" in I.sw.disco.local) && Object.keys(I.sw.disco.local).every((k) => !/errori/.test(k)), "build Infermeria: tre «⭳ Carica i referti» falliti, e in storage.local nessun registro degli errori");
  check(errI.length === 3 && errI.every((e) => e.tipo === "referto" && e.dati.sistema === "HL7RIS" && !("episodio" in e.dati) && !("referto" in e.dati) && !("url" in e.dati)) && !/700003|R0|R1|ESEMPIO/.test(json(errI)),
    "…solo in memoria, senza episodio, numero del referto né indirizzo");
  // (Fix 3.99.3, punto 9) le pagine della stazione e il documento fuori schermo: nessuno dei loro messaggi è fermato dall'elenco
  const PAGINE = ["stazione.js", "stazione-mappa.js", "fuori.js", "qr.js"].map((f) => { try { return leggi("extension/" + f); } catch { return ""; } }).join("\n");
  const loro = [...new Set([...PAGINE.matchAll(/(?:chiedi|sendMessage|alSw)\(\{ t: "(\w+)"/g)].map((x) => x[1]))];
  const fermati = [];
  for (const t of loro) { const r = await I.sw.manda({ t }, { id: "psassist", url: "chrome-extension://psassist/" + (/^fuori/.test(t) ? "fuori.html" : "stazione.html") }); if (r && r.infermeria === true && /non in questa build/.test(r.why || "")) fermati.push(t); }
  check(loro.length >= 10 && !fermati.length, `i messaggi delle pagine della stazione (${loro.join(", ")}): nessuno fermato dall'elenco${fermati.length ? ` — fermati: ${fermati.join(", ")}` : ""}`);
}
{
  const F = avviaSw(false);
  await giri(20);
  check(VIA.every((f) => F.caricati.includes(f)), "la build del medico: si caricano tutti, come prima");
  await F.sw.manda({ t: "errore", tipo: "referto", dati: { episodio: "700003", referto: "R1", sistema: "HL7RIS", motivo: "x" } }, { id: "psassist", url: "https://smarthealth.multimedica.it/sa4pso/x", tab: { id: 3 }, frameId: 0 });
  await giri(20);
  const eF = F.sw.disco.local["errori.v1"];
  check(Array.isArray(eF) && eF.length === 1 && eF[0].dati.episodio === "700003", "la build del medico: il registro degli errori com'era (su disco, con l'episodio: «Dimentica i dati…» lo toglie)");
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
  check(["https://smarthealth.multimedica.it/sa4/viewer.jsp?x=1", "https://smarthealth.multimedica.it/sa4/report.do", "https://smarthealth.multimedica.it/sa4/stampaReferto.do", "https://smarthealth.multimedica.it/a/b.pdfx"]
    .every((u) => /non è un documento/.test(no({ url: u, tipo: "pdf", hop: 1 }))) && no({ url: "https://smarthealth.multimedica.it/a/b.pdf", tipo: "pdf", hop: 1 }) === "", "«viewer», «report», «stampa» non bastano; un percorso che finisce in .pdf sì");
  check(/non è un documento/.test(no({ url: "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=X", tipo: "pdf", hop: 1 })) && /troppi passi/.test(no({ url: "https://smarthealth.multimedica.it/a.pdf", tipo: "pdf", hop: 3 })), "un passo che non è un documento, o il terzo: no");
  // (Fix 3.99.3) il documento si guarda nel PERCORSO: la query non basta (solo `mimetype=application/pdf`), e mai con un MVPG
  const G0 = "https://smarthealth.multimedica.it";
  const passo = (u) => no({ url: G0 + u, tipo: "pdf", hop: 1 });
  check(/non è un documento/.test(passo("/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoRichiestaCreaRcs&EPISODIO_ID=1&r=get_pdf")), "«…menuPsoEpisodio.do?MVPG=PsoRichiestaCreaRcs&EPISODIO_ID=1&r=get_pdf»: no (get_pdf nella query, e un MVPG)");
  check(["/x/pagina.do?u=uploaddownloadservlet", "/x/pagina.do?REPORT=jasperservlet", "/x/pagina.do?f=a.pdf", "/x/pagina.do?x=refertostream"].every((u) => /non è un documento/.test(passo(u))), "le parole dei documenti nella query di una pagina qualunque: no");
  check(["/sa4/doc/uploaddownloadservlet.rra2?blobfield=1", "/jasperserverSAN/jasperservlet?PROJECT=sa4rcs&REPORT=RcsRichiesta", "/x/get_pdf?id=1", "/x/refertostream.do?id=1", "/x/b.pdf", "/x/vedi.do?mimetype=application/pdf&id=1"].every((u) => passo(u) === ""),
    "nel percorso (uploaddownloadservlet, jasperservlet, get_pdf, refertostream, .pdf) o col parametro mimetype=application/pdf: sì");
  check(/MVPG/.test(passo("/sa4/doc/uploaddownloadservlet.rra2?blobfield=1&MVPG=PsoRichiestaCreaRcs")) && /MVPG/.test(passo("/x/vedi.do?mimetype=application/pdf&mvpg=PsoEpisodioDiario")),
    "un documento che porta un MVPG (una pagina del gestionale): no, in ogni caso");
  check(/non è un documento/.test(passo("/x/vedi.do?mimetype=text/html")) && /non è un documento/.test(passo("/x/vedi.do?mimetype=application/pdf&mimetype=text/html")), "mimetype che non è application/pdf, o due: no");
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
  check(json([...INF_ASK].sort()) === json(["cacheRef", "chiRef", "delRef", "errore", "getRef", "infCache", "listRef", "pdfjs"]), `la pagina chiede solo: ${[...INF_ASK].join(", ")}`);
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
async function provaBoot({ locale = {}, pagina = { ep: "700003", tipo: "PsoEpisodioClinicoAmbulatorio" }, lista = false, login = false, operatore = "INF. ROSSI ANNA", cache = null } = {}) {
  const spie = { smartSync: 0, segueAvvia: 0, bootGestionale: 0, ask: 0, ascoltaPdf: 0, costruttore: 0, autoCarica: [], refreshRefCache: 0, tabellaEsamiAvvia: 0, tabella: 0, pulita: false };
  class Panel { constructor() { spie.costruttore++; throw new Error("il costruttore del pannello non si chiama"); } }
  Panel.prototype.autoCarica = async function (o) { spie.autoCarica.push(o); };
  Panel.prototype.refreshRefCache = async function () { spie.refreshRefCache++; };
  const ss = memoria({ "psassist:ris.700003.1": "x", "psassist-inf:psassist:tabEsami.fissa.v1": "true", "altro:x": "1" }), ls = memoria({ "altro:y": "1" });
  const ascolti = [];
  const chrome = { storage: { local: { get: async () => locale }, onChanged: { addListener: (f) => ascolti.push(f) } } };
  const doc = { getElementById: () => null, createElement: () => ({ attachShadow: () => ({ querySelector: () => null }) }) };
  const mem = () => ({ m: new Map() });
  const INF_MEM = { s: mem(), t: mem() };
  spie.chiesti = [];
  const f = new Function("INFERMERIA", "INF_NS", "NS", "sessionStorage", "localStorage", "self", "caches", "Panel", "findEpisodeId", "document", "location", "esitiModel",
    "tabellaEsami", "chrome", "INF_TAB_ON", "SA4PSO", "IN_PSO", "tabellaTogli", "classify", "paginaPaziente", "eListaArea", "tabellaEsamiAvvia", "TABELLONE",
    "bootTabellone", "smartSync", "segueAvvia", "bootGestionale", "ask", "ascoltaPdf", "haStorico", "console", "operatoreInPagina", "INF_MEM", "window", "crypto", "TextEncoder",
    `let INF_TAB_ACCESA = false, PANNELLO = null, INF_OP = "", INF_EP = "", infSalvaT = 0;\n${BOOT}\nreturn { boot, stato: () => ({ INF_TAB_ACCESA, PANNELLO, INF_OP, INF_EP }), infSalva };`)(
    true, "psassist-inf:", "psassist:", ss, ls, {}, undefined, Panel, () => "700003", doc, { href: PG }, () => [],
    () => { spie.tabella++; }, chrome, "infermeria.tabella", true, true, () => {}, () => (login ? "login" : "patient"), () => pagina, () => lista,
    (p) => { spie.tabellaEsamiAvvia++; p.render(); }, false, () => {}, () => { spie.smartSync++; }, () => { spie.segueAvvia++; }, () => { spie.bootGestionale++; },
    async (m) => { spie.chiesti.push(m); if (m.t !== "infCache") spie.ask++; return m.cosa === "leggi" ? { ok: true, kv: cache } : { ok: true }; }, () => { spie.ascoltaPdf++; }, () => false, { info() {} },
    () => operatore, INF_MEM, { addEventListener() {} }, globalThis.crypto, TextEncoder);
  f.boot();
  await giri(10);
  await new Promise((r) => setTimeout(r, 20)); await giri(10);
  return { spie, get stato() { return f.stato(); }, ss, ls, ascolti, INF_MEM, f };
}
{
  const a = await provaBoot({ locale: { "infermeria.tabella": true } });
  const p = a.stato.PANNELLO;
  check(a.spie.smartSync === 0 && a.spie.segueAvvia === 0 && a.spie.bootGestionale === 0 && a.spie.ask === 0 && a.spie.ascoltaPdf === 0,
    "niente smartSync, niente segue, niente bootGestionale (ordini, conferme, stampe, telefono), e al service worker solo infCache");
  check(/^[0-9a-f]{24}$/.test(a.stato.INF_OP) && a.stato.INF_EP === "700003" && json(a.spie.chiesti.map((m) => [m.t, m.cosa, m.ep])) === json([["infCache", "leggi", "700003"]]) && !JSON.stringify(a.spie.chiesti).includes("ROSSI"),
    "chi è nel gestionale: un'impronta (mai il nome); quello che il service worker tiene per lui e per questo episodio, chiesto una volta");
  check(a.spie.costruttore === 0 && p && Object.getPrototypeOf(p).autoCarica && p.soloEsami && p.soloEsami.ep === "700003" && json(p.entry) === json({ labUrl: null, radioUrl: null }),
    "il modello del pannello senza il suo costruttore (nessun ospite, nessun tasto), l'episodio da paginaPaziente, mai i pulsanti delle richieste");
  check(a.spie.tabellaEsamiAvvia === 1 && a.spie.tabella >= 1 && p.render.toString().includes("tabellaEsami"), "il suo render è la Tabella, e basta");
  check(json(a.spie.autoCarica) === json([{ referti: false, apertura: true }]) && a.spie.refreshRefCache === 1, "all'apertura: i valori (autoCarica, referti: false) e quali referti sono già salvati qui");
}
{
  const c = await provaBoot({ locale: { "infermeria.tabella": true }, cache: { s: { "psassist:x": "1" }, t: { "psassist:ris.700003.R1": "{\"rows\":[1]}", "altro": "no" } } });
  check(c.INF_MEM.t.m.get("psassist:ris.700003.R1") && !c.INF_MEM.t.m.has("altro") && c.INF_MEM.s.m.get("psassist:x") === "1", "quello che il service worker teneva torna in memoria (solo le chiavi di PS Assist)");
  c.INF_MEM.t.m.set("psassist:log.700003", "{}");
  c.f.infSalva();
  const sc = c.spie.chiesti.find((m) => m.cosa === "scrivi");
  check(sc && sc.ep === "700003" && sc.kv.t["psassist:log.700003"] === "{}" && sc.kv.s["psassist:x"] === "1", "e torna al service worker: i due magazzini, per episodio (l'operatore lo aggiunge ask)");
  check(c.ss.m.size === 3 && c.ls.m.size === 1, "nella pagina (sessionStorage, localStorage) niente di nuovo");
  const n = await provaBoot({ locale: { "infermeria.tabella": true }, operatore: "" });
  check(!!n.stato.PANNELLO && n.stato.INF_OP === "" && n.spie.chiesti.length === 0, "senza sapere chi è nel gestionale: la Tabella c'è, ma niente si chiede né si tiene");
  n.f.infSalva();
  check(n.spie.chiesti.length === 0, "…e niente si salva");
}
{
  const a = await provaBoot({ locale: {} });
  check(!a.stato.PANNELLO && a.spie.tabella === 0 && a.spie.autoCarica.length === 0, "interruttore spento (la pagina della stazione): niente, nemmeno una lettura");
  a.ascolti.forEach((f) => f({ "infermeria.tabella": { newValue: true } }, "local"));
  await new Promise((r) => setTimeout(r, 20)); await giri(10);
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
{
  // i due magazzini della build Infermeria: in memoria, MAI nel sito del gestionale
  const M20 = C("20-magazzino-cancello.js");
  const ls = memoria(), ss = memoria();
  let salvati = 0;
  const z = new Function("INFERMERIA", "TABELLONE", "NS", "localStorage", "sessionStorage", "MEM", "inoltra", "specchia", "setTimeout", "clearTimeout", "infSalva",
    `${taglia(M20, "  const magazzino = ", "  // ------------------------------------------------ IL TABELLONE IN UNA SCHEDA")}\n${taglia(M20, "  const INF_NS = ", "  // il presidio del giro")}
    const tabStore = ${/const tabStore = (.*);/.exec(M20)[1]};\nreturn { store, tabStore, INF_MEM };`)(true, false, "psassist:", ls, ss, null, null, null, (f) => { f(); return 1; }, () => {}, () => { salvati++; });
  z.store.set("autoCarica.v1", { "700003": { lab: "F" } }); z.tabStore.set("ris.700003.R1", { rows: [{ nome: "K", valore: "3.2" }] }); z.tabStore.set("log.700003", { lines: ["x"] });
  check(ls.m.size === 0 && ss.m.size === 0, "dopo una lettura intera: niente nel localStorage né nel sessionStorage del gestionale");
  check(z.INF_MEM.s.m.has("psassist:autoCarica.v1") && z.INF_MEM.t.m.has("psassist:ris.700003.R1") && z.INF_MEM.t.m.has("psassist:log.700003") && salvati === 3, "…tutto in memoria (i valori, il Registro), e ogni scrittura va al service worker (infSalva)");
}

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
  querySelectorAll: (sel) => (/input\[name="EPISODIO_ID"\]/.test(sel) ? [...html.matchAll(/<input\b[^>]*name="EPISODIO_ID"[^>]*>/g)]
    : [...html.matchAll(/<(\w+)\b[^>]*(?:href|action|onclick)="[^"]*EPISODIO_ID=[^"]*"[^>]*>/g)]).map((m) => ({ getAttribute: (k) => attr(m[0], k) })),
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
  for (const f of ["paziente-1.html", "paziente-2.html", "paziente-attesa.html", "paziente-presa-carico.html"]) {
    const h = readEs(f), ep = /EPISODIO_ID=(\d+)/.exec(h)[1];
    const x = paginaPaziente(docDa(h), `https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=${ep}`);
    check(x.ep === ep, `${f}: certa (i link, gli onclick e i campi del diario dicono lo stesso episodio)`);
  }
  const conOnclick = senza.replace("</body>", `<a href="#" onclick="window.open('menuPsoEpisodio.do?MVPG=PsoEpisodioDiario&amp;EPISODIO_ID=700777','x')">x</a></body>`);
  const f1 = paginaPaziente(docDa(conOnclick), "https://smarthealth.multimedica.it/sa4pso/x.do?EPISODIO_ID=700001");
  check(!f1.ep && /più di un episodio/.test(f1.motivo), "un onclick (window.open) con un altro episodio: non certa");
  const conCampo = senza.replace("</body>", `<input type="hidden" name="EPISODIO_ID" value="700778"></body>`);
  const f2 = paginaPaziente(docDa(conCampo), "https://smarthealth.multimedica.it/sa4pso/x.do?EPISODIO_ID=700001");
  check(!f2.ep && /campo EPISODIO_ID/.test(f2.motivo), "un campo nascosto EPISODIO_ID con un altro episodio: non certa");
  const e = paginaPaziente(docDa("<html><body>Triage</body></html>"), "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoTriage&EPISODIO_ID=700001");
  check(!e.ep && /PsoEpisodioClinicoTriage/.test(e.motivo), `un'altra pagina dell'episodio (il Triage, la cui struttura non conosciamo): no, col suo nome («${e.motivo}»)`);
}
// tabellaPerche e tabellaSchede, nelle due build
const PERCHE = taglia(T54, "  function tabellaPerche(panel) {", "  const tabellaPossibile = ");
const schedeDi = ({ inf = false, sola = false, terapia = false } = {}) => new Function("hasExt", "SOLA_LETTURA", "INFERMERIA", "TABELLONE", "LAVORO", "PONTE_VALORI", "param", "location", "paginaPaziente", "document", "infRifiuta", "StopError",
  `${PERCHE}\nreturn { tabellaPerche, tabellaSchede, tabellaSchedaQui, tabellaMontataNota };`)(() => true, sola || inf, inf, false, null, null, param,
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
  check(json(fullT.tabellaSchede(senza)) === json(["esami"]), "…e niente Farmaci, nemmeno se la pagina ha il suo «Terapia» (non farebbe niente)");
  const incerta = pan({ entry: { labUrl: null, radioUrl: null }, soloEsami: null, soloEsamiPerche: "pagina «X»: la pagina nomina più di un episodio" });
  const pi = full.tabellaPerche(incerta);
  check(/pagina coi pulsanti delle richieste assenti/.test(pi) && /più di un episodio/.test(pi), `senza i pulsanti e non certa: non monta, e il Registro dice perché («${pi}»)`);
  const spentiIncerta = full.tabellaPerche({ ...incerta, entry: { labUrl: null, radioUrl: null, spente: true } });
  check(/pulsanti delle richieste spenti/.test(spentiIncerta), `coi pulsanti spenti e non certa: lo stesso, e dice «spenti» («${spentiIncerta}»)`);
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
  // (Fix 3.99.3) il Registro quando la Tabella si monta: le schede, chi legge, la pagina — la funzione vera, tabellaMontataNota
  const chi = (chiQui, via = "") => ({ chiQui, chiQuiVia: via, medicoQui() { return !!this.soloEsami && this.chiQui === true; } });
  const notaSp = (c) => full.tabellaMontataNota({ ...senza, soloEsami: { ...senza.soloEsami, spente: true }, entry: { labUrl: null, radioUrl: null, spente: true }, ...c });
  check(full.tabellaMontataNota(pan({ medicoQui: () => false })) === "pagina «PsoEpisodioClinicoAmbulatorio»", "il Registro, pagina che ordina: «montata — pagina «MVPG» · …» (come prima)");
  check(/^pagina coi pulsanti delle richieste spenti \(sola lettura\): solo Esami · il medico nel gestionale \(iPhone\): letture come sempre · pagina «PsoEpisodioClinicoAmbulatorio»$/.test(notaSp(chi(true, "iPhone"))),
    `…pulsanti spenti, il medico: «${notaSp(chi(true, "iPhone"))}»`);
  check(/spenti \(sola lettura\): solo Esami · nel gestionale non c'è il medico di questo PC: letto solo per questa scheda/.test(notaSp(chi(false))) && /non so se nel gestionale c'è il medico di questo PC: letto solo per questa scheda/.test(notaSp(chi(null))),
    "…un altro, o chi non si sa: «letto solo per questa scheda (niente portale, archivio, telefono)»");
  check(/^pagina coi pulsanti delle richieste assenti: solo Esami · /.test(full.tabellaMontataNota({ ...senza, ...chi(null) })) && /^build Infermeria, solo Esami \(sola lettura\) · pagina «/.test(inf.tabellaMontataNota({ ...senza, ...chi(null) })),
    "…pulsanti assenti; la build Infermeria come prima");
  check(/panel\.pageType === "patient" \|\| \/\^PsoEpisodio\/\.test\(param\(location\.href, "MVPG"\)/.test(T54), "il Registro dice perché anche su una pagina PsoEpisodio… che il pannello non riconosce");
}
// la pausa (un altro utente nel gestionale) è del telefono: la Tabella non la guarda
check(!/pausa|operatore/.test(PERCHE) && !/pausa/.test(taglia(T54, "  function tabellaEsami(panel) {", "  function tabellaTetto()")), "la pausa e l'operatore non fermano la Tabella (sono del telefono: ponteRisposta)");
// (Fix 3.99.3) QUALI SCHEDE e CHI LEGGE, separati: i metodi veri del pannello (47-panel-stanza.js), sulle pagine d'esempio
const P47 = C("47-panel-stanza.js");
const Pannello = (inf = false) => new Function("INFERMERIA", `return class { ${taglia(P47, "    epDiQuesta() {", "    // Richieste | Esiti nella fila")} };`)(inf);
{
  const pp = { ep: "700003", tipo: "PsoEpisodioClinicoAmbulatorio" };
  const fa = (o, inf = false) => Object.assign(new (Pannello(inf))(), { pageType: "patient", episodeId: "700003", ...o });
  const ordina = fa({ entry: { labUrl: "u", radioUrl: null } });
  check(ordina.epDiQuesta() === "700003" && ordina.epLettura() === "700003" && !ordina.soloQui() && !ordina.medicoQui(), "la pagina che ordina: com'era (epDiQuesta, epLettura; né soloQui né medicoQui)");
  const lista = fa({ entry: { labUrl: null, radioUrl: null } });
  check(lista.epDiQuesta() === "" && lista.epLettura() === "" && !lista.soloQui(), "la lista del PS (niente pulsanti, non certa): niente episodio, come prima");
  for (const [chiQui, nome] of [[true, "il medico di questo PC"], [false, "un altro utente"], [null, "non si sa chi"]]) {
    const x = fa({ entry: { labUrl: null, radioUrl: null, spente: true }, soloEsami: { ...pp, spente: true }, chiQui });
    const medico = chiQui === true;
    check(x.epLettura() === "700003" && x.soloQui() === !medico && x.medicoQui() === medico && x.epDiQuesta() === (medico ? "700003" : "") && x.listaPs() === !medico,
      `pulsanti spenti, nel gestionale ${nome}: ${medico ? "legge come una pagina sua (epDiQuesta: telefono, portale, archivio)" : "legge solo per questa scheda (soloQui, epDiQuesta vuoto)"}`);
  }
  const infx = fa({ entry: { labUrl: null, radioUrl: null }, soloEsami: pp, chiQui: true }, true);
  check(!infx.soloQui() && !infx.medicoQui() && infx.epDiQuesta() === "" && infx.epLettura() === "700003", "la build Infermeria: né soloQui né medicoQui (ha i suoi muri), epLettura sì");
}

// ------------------------------------------------------------------ 6. i referti: solo da «⭳ Carica i referti»
console.log("\n6. i referti");
const P50 = C("50-panel-referti.js");
// (Fix 3.99.3) i segni delle letture da sé — del medico (autoCarica.v1, autoFalliti.v1) o, soloQui, della scheda: i metodi veri
const QUI_SRC = taglia(P50, "    // (Fix 3.99.3) Il segno delle letture da sé", "    // (la Tabella esami, 54: la decisione all'apertura");
const S16 = C("16-esiti-carrello.js");
// le funzioni vere di 16 (serveLab, labLetto, segnaFallito…) sopra un `store` (il localStorage del gestionale, del medico)
const regole = (store, ora = () => Date.now()) => new Function("store", "AUTO_CARICA", "Date", "hasExt", "ask", "location",
  `${taglia(S16, "  const FALLITI = ", "  // Che cosa la pagina dice del laboratorio")}\nreturn { serveLab, riprovaDaSolo, segnaFallito, togliFallito, fallito, labLetto, RIPROVA_MS, PARZ_MS };`)(
  store, "autoCarica.v1", class extends Date { static now() { return ora(); } }, () => false, () => {}, { href: "" });
const metodiQui = (R, store, tabStore) => new Function("store", "AUTO_CARICA", "tabStore", "AUTO_QUI", "FALLITI_QUI", "PARZ_MS", "RIPROVA_MS",
  "serveLab", "riprovaDaSolo", "labLetto", "segnaFallito", "fallito", "togliFallito", `return class { ${QUI_SRC} };`)(store, "autoCarica.v1", tabStore, "autoCarica.qui.v1", "autoFalliti.qui.v1",
  R.PARZ_MS, R.RIPROVA_MS, R.serveLab, R.riprovaDaSolo, R.labLetto, R.segnaFallito, R.fallito, R.togliFallito).prototype;
const mag = () => ({ m: {}, get(k, d) { return k in this.m ? JSON.parse(this.m[k]) : d; }, set(k, v) { this.m[k] = JSON.stringify(v); return true; } });
{
  // autoCarica nella build Infermeria: i referti mai, anche se ce ne sono da salvare
  const AUTO = taglia(P50, "    async autoCarica(", "    fermaAuto()");
  const conta = { valori: 0, referti: 0 };
  const store = { m: {}, get(k, d) { return k in this.m ? this.m[k] : d; }, set(k, v) { this.m[k] = v; } };
  const metodo = new Function("hasExt", "store", "AUTO_CARICA", "Date", "firmaLab", "document", "location", "refertoTipo", "serveLab", "riprovaDaSolo", "labLetto", "segnaFallito",
    "fallito", "togliFallito", "sleep", "now", "window", "INFERMERIA", `return ({ ${AUTO} });`)(() => true, store, "auto", Date, () => "F1", {}, { href: "" }, (e) => e.tipo, () => true, () => true,
    () => {}, () => {}, () => null, () => {}, async () => {}, () => "", { addEventListener() {}, removeEventListener() {} }, true);
  Object.setPrototypeOf(metodo, metodiQui(regole(mag()), store, mag()));
  const p = Object.assign(metodo, { soloQui: () => false, esiti: [{ kind: "valori", id: "R1", tipo: "lab" }, { kind: "referto", id: "X1", tipo: "rx" }], refCache: {}, epLettura: () => "700003", finestreMancanti: () => [],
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
  Object.setPrototypeOf(f, metodiQui(regole(mag()), mag(), tab));
  const p = Object.assign(f, { soloQui: () => false, episodeId: "700003", refCache: { R1: 1 }, refBusy: {}, log() {}, render() {}, txtKey: (id) => "t." + id,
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
  const mk = (fetchPdf, { inf = true, op = "0123456789abcdef01234567", soloQui = false } = {}) => Object.assign(new Function("hasExt", "ask", "bufDaB64", "nelPortale", "fetchPdf", "segnaPortale", "StopError", "INFERMERIA", "bufB64", "INF_OP",
    `return ({ ${SCARICA.replace(/\n    \}\s*$/, "\n    }")} });`)(() => true, async (m) => { chiesti.push(m); return { ok: true, size: 9 }; }, (x) => x, () => true, fetchPdf, () => {}, StopError, inf, () => "JVBERi0", op),
    { episodeId: "700003", refCache: {}, chiavePaz: () => "cf:x", soloQui: () => soloQui, refertoDalPortale: async () => { chiesti.push({ t: "PORTALE" }); return new ArrayBuffer(1); } });
  let e1 = null;
  try { await mk(async () => { const x = new StopError("Il referto si apre nel portale", "rimanda a http://10.11.0.151:9080"); x.portale = "http://10.11.0.151:9080"; throw x; }).scaricaReferto({ id: "R9", url: REF }); } catch (e) { e1 = e; }
  check(e1 && /sta nel portale/.test(e1.head) && /icona del gestionale/.test(e1.body) && !chiesti.some((m) => m.t === "PORTALE" || (m.t === "cacheRef" && m.url)), "un referto che rimanda al portale: «Il referto sta nel portale — si apre dall'icona del gestionale», nessuna scheda, nessun service worker");
  chiesti.length = 0;
  const r = await mk(async () => ({ blob: { arrayBuffer: async () => new ArrayBuffer(4) } })).scaricaReferto({ id: "R8", url: REF });
  check(r.salvato && chiesti.length === 1 && chiesti[0].t === "cacheRef" && typeof chiesti[0].data === "string" && !chiesti[0].url && !nelPortaleUsato(), "letto dalla pagina: salvato su questo PC coi suoi byte (cacheRef con `data`, mai con `url`)");
  function nelPortaleUsato() { return chiesti.some((m) => m.t === "PORTALE"); }
  chiesti.length = 0;
  const pdfOk = async () => ({ blob: { arrayBuffer: async () => new ArrayBuffer(4) } });
  const r2 = await mk(pdfOk, { op: "" }).scaricaReferto({ id: "R6", url: REF });
  check(r2.salvato && r2.soloQui && chiesti.length === 0, "senza sapere chi è nel gestionale: letto e mostrato, mai tenuto (nessun cacheRef)");
  const r3 = await mk(pdfOk, { inf: false, soloQui: true }).scaricaReferto({ id: "R5", url: REF });
  check(r3.salvato && r3.soloQui && chiesti.length === 0, "build del medico, pagina «solo Esami»: letto e mostrato in quella scheda, nessuna copia per il PC né per il telefono");
  // un referto di un altro paziente: non si tiene e non si mostra (regola 18, leggiTesto; nella Tabella: GRAVE_ALTRO)
  const LT = taglia(P50, "    async leggiTesto(e, buf, { soloIdentita = false } = {}) {", "    // Cosa si mostra di un referto letto.");
  const tab = { m: {}, get(k, d) { return k in this.m ? this.m[k] : d; }, set(k, v) { this.m[k] = v; } };
  const det = [];
  const p = Object.assign(new Function("testoPdf", "identitaReferto", "hasExt", "ask", "tabStore", "fallito", "togliFallito", "segnaFallito", "refertoMostrato", "shortLabel", "now",
    `return ({ ${LT.replace(/\n    \}\s*$/, "\n    }")} });`)(async () => ({ righe: ["COGNOME ALTRO", "RXX"], lettore: "x" }), () => ({ esito: "altro", via: "cf" }), () => true, async (m) => { det.push(m.t); return { ok: true }; },
    tab, () => null, () => {}, () => {}, () => [], (x) => x, () => ""), { soloQui: () => false, fallitoQui() {}, togliFallitoQui() {}, fallitoDi: () => null, episodeId: "700003", refCache: { R7: 1 }, identitaPaz: () => ({}), togliRefertoDaScheda: async () => {}, erroreIdentita() { det.push("ERRORE"); },
    txtKey: (id) => "t." + id, archiviaReferto() { det.push("ARCHIVIO"); }, log() {} });
  const z = await p.leggiTesto({ id: "R7", label: "RX" }, new ArrayBuffer(3));
  check(z.altro && tab.m["t.R7"] && tab.m["t.R7"].altro && det.includes("delRef") && det.includes("ERRORE") && !("R7" in p.refCache) && !det.includes("ARCHIVIO"),
    "un referto di un altro paziente: la copia tolta (delRef), il testo mai tenuto, l'errore detto");
  check(/const concl = grave \? GRAVE_ALTRO/.test(T54), "…e nella Tabella al suo posto «Errore grave» (GRAVE_ALTRO), mai il testo");
  check(/archiviaReferto\(e, righe, verificato = false\) \{\n      if \(INFERMERIA \|\| this\.soloQui\(\)\) return;/.test(C("48-panel-esiti.js")) && /archiviaPrelievo\(e, rows, cf, scartate, letto = 0\) \{\n      if \(INFERMERIA \|\| this\.soloQui\(\)/.test(C("48-panel-esiti.js")),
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

// ------------------------------------------------------------------ 8. una pagina «solo Esami» della build del medico
console.log("\n8. la build del medico, pagina «solo Esami»: quello che legge resta nella scheda");
{
  const P50b = C("50-panel-referti.js"), P48 = C("48-panel-esiti.js");
  const conPortale = new Function("INFERMERIA", "hasExt", `return ({ ${taglia(P50b, "    conPortale() {", "\n").trim()} });`)(false, () => true);
  const pag = (soloQui) => Object.assign(Object.create(conPortale), { soloQui: () => soloQui, pageType: "patient", nomePaziente: () => "ROSSI", linkStorico: () => "https://x/clin-port" });
  check(pag(false).conPortale() === true && pag(true).conPortale() === false, "il portale in sottofondo: sì sulla pagina che ordina, no su una pagina «solo Esami»");
  const scrivi = [];
  const arch = new Function("INFERMERIA", "hasExt", "prelievoComeTabella", "risMeta", "chiaveArchivio", "segnaChiave", "mettiInScheda",
    `return ({ ${taglia(P48, "    async archiviaPrelievo(", "\n    }\n")}\n    } });`)(false, () => true, () => ({ righe: [1] }), (x) => x, () => "cf:x", () => {}, async (k) => { scrivi.push(k); });
  await Object.assign(Object.create(arch), { soloQui: () => true, episodeId: "1", cfNoto: () => "", storico: null }).archiviaPrelievo({ id: "R" }, [{ nome: "K" }], "", []);
  await Object.assign(Object.create(arch), { soloQui: () => false, episodeId: "1", cfNoto: () => "", storico: null }).archiviaPrelievo({ id: "R" }, [{ nome: "K" }], "", []);
  check(scrivi.length === 1, "i valori letti: nell'archivio del PC solo dalla pagina che ordina, mai da una «solo Esami»");
  check(/async refreshRefCache\(\) \{\n      if \(this\.soloQui\(\)\) return;/.test(P50b) && /if \(INFERMERIA \|\| this\.soloQui\(\)\) return;   \/\/ \(né la build Infermeria/.test(P50b)
    && /if \(!this\.soloQui\(\)\) segRisLetto\(/.test(C("52-panel-eo-esami.js")), "né le copie salvate dal medico, né la scheda clinica, né il segno «letta» per Aggiorna da solo e il telefono");
}

// ------------------------------------------------------------------ 8b. (Fix 3.99.3) la pagina in sola lettura: i pulsanti ci sono, spenti
console.log("\n8b. (Fix 3.99.3) la pagina in sola lettura (paziente-sola-lettura.html): quali schede, e chi legge");
{
  // un elemento finto da un tag vero della pagina: attributi, classi
  const elDi = (tag) => tag && { getAttribute: (k) => attr(tag, k), hasAttribute: (k) => new RegExp(`\\s${k}(=|\\s|>)`).test(tag), classList: { contains: (c) => (attr(tag, "class") || "").split(/\s+/).includes(c) } };
  const docBarra = (html) => ({ querySelector: (sel) => { const t = /^a\[title="([^"]+)"\]$/.exec(sel); const m = t && new RegExp(`<a\\b[^>]*title="${t[1]}"[^>]*>`).exec(html); return m ? elDi(m[0]) : null; } });
  const absUrl = (el, a, base) => { const raw = el.getAttribute(a); return raw ? new URL(raw, base).href : base; };
  const { patientModel, pulsanteAcceso } = new Function("absUrl", `${taglia(P10, "  function pulsanteAcceso(a) {", "\n  }\n\n") + "\n  }"}\n${taglia(P10, "  function patientModel(doc, baseUrl) {", "\n  }\n") + "\n  }"}\nreturn { patientModel, pulsanteAcceso };`)(absUrl);
  const SL = readEs("paziente-sola-lettura.html"), P2 = readEs("paziente-2.html");
  const URL3 = "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=700003";
  const ms = patientModel(docBarra(SL), URL3), m2 = patientModel(docBarra(P2), URL3), m0 = patientModel(docBarra("<html></html>"), URL3);
  check(ms.labUrl === null && ms.radioUrl === null && ms.spente === true, `la barra spenta (class="myButtonDisable" disabled href="#"): nessun link per ordinare, \`spente\` (${json(ms)})`);
  check(/MVPG=PsoRichiestaCreaRcs/.test(m2.labUrl) && /MVPG=PsoRichiestaCreaRcs/.test(m2.radioUrl) && !m2.spente, "la barra accesa (paziente-2): i link, come sempre");
  check(m0.labUrl === null && m0.radioUrl === null && !m0.spente, "senza barra: niente, e non «spente»");
  check(!pulsanteAcceso(elDi('<a href="#" title="x" class="myButton">')) && !pulsanteAcceso(elDi('<a href="menu.do?MVPG=X" title="x" class="myButtonDisable">'))
    && !pulsanteAcceso(elDi('<a href="menu.do?MVPG=X" title="x" class="myButton" disabled="">')) && !pulsanteAcceso(elDi('<a href="javascript:void(0)" class="myButton">'))
    && pulsanteAcceso(elDi('<a href="menu.do?MVPG=X" title="x" class="myButton">')), "pulsanteAcceso: spento con myButtonDisable, o disabled, o un href che non va da nessuna parte; acceso solo così");
  const pp = paginaPaziente(docDa(SL), URL3);
  check(pp.ep === "700003", `la pagina in sola lettura è certa (${json(pp)})`);
  // la pagina in sola lettura, nella build del medico: solo «Esami», chiunque ci sia; chi legge lo dice la testata
  const fullS = schedeDi();
  const Pn = Pannello(false);
  const pannello = (chiQui) => Object.assign(new Pn(), { pageType: "patient", episodeId: "700003", entry: ms, soloEsami: { ...pp, spente: true }, soloEsamiPerche: "", chiQui, chiQuiVia: chiQui === true ? "iPhone" : "" });
  for (const c of [true, false, null]) {
    const x = pannello(c);
    check(fullS.tabellaPerche(x) === "" && json(fullS.tabellaSchede(x)) === json(["esami"]), `chiQui ${c}: la Tabella c'è, solo «Esami» (Richieste e Farmaci non potrebbero funzionare)`);
  }
  const conPortaleSrc = taglia(P50, "    conPortale() {", "\n").trim();
  const conP = (x) => Object.assign(Object.create(Object.assign(Object.create(Object.getPrototypeOf(x)), new Function("INFERMERIA", "hasExt", `return ({ ${conPortaleSrc} });`)(false, () => true))), x, { nomePaziente: () => (x.medicoQui() ? "ROSSI" : ""), linkStorico: () => "https://x/clin-port" });
  check(conP(pannello(true)).conPortale() === true && conP(pannello(false)).conPortale() === false && conP(pannello(null)).conPortale() === false,
    "il portale in sottofondo: col medico sì (come nella 3.99.2), con un altro o senza saperlo no");
  // l'avvio della pagina (bootGestionale, 80-avvio.js): il pezzo vero che decide soloEsami e chiQui
  const RAMO = taglia(A80, "      else if (!(panel.entry.labUrl || panel.entry.radioUrl)) {", "      panel.esiti = esitiModel(");
  const avvio = (html, CHI_QUI) => {
    const panel = Object.assign(new Pn(), { pageType: "patient", episodeId: "700003", entry: patientModel(docBarra(html), URL3) });
    new Function("panel", "paginaPaziente", "document", "location", "CHI_QUI", `if (false) {}\n${RAMO}`)(panel, paginaPaziente, docDa(html), { href: URL3 }, CHI_QUI);
    return panel;
  };
  const aM = avvio(SL, { ok: true, medico: true, via: "iPhone" }), aA = avvio(SL, { ok: true, medico: false, via: "iPhone" }), aN = avvio(SL, null), a2 = avvio(P2, { ok: true, medico: false });
  check(aM.soloEsami && aM.soloEsami.spente && aM.medicoQui() && !aM.soloQui() && aM.epDiQuesta() === "700003", "all'avvio, pagina in sola lettura e il medico nel gestionale (chiQui dal service worker): solo Esami, letture come sempre");
  check(aA.soloQui() && aA.epDiQuesta() === "" && aN.soloQui() && aN.chiQui === null, "…un altro nel gestionale, o nessuna risposta (null): solo per questa scheda");
  check(!a2.soloEsami && !a2.soloQui() && a2.epDiQuesta() === "700003", "la pagina coi pulsanti accesi: com'era, chiunque sia nel gestionale (i pulsanti decidono le schede, non chi legge)");
}

// ------------------------------------------------------------------ 8c. (Fix 3.99.3) «solo Esami» di un altro: nessun segno nello stato del medico
console.log("\n8c. (Fix 3.99.3) un'infermiera apre il paziente sul PC del medico: nello stato del medico non resta niente");
{
  const AUTO = taglia(P50, "    async autoCarica(", "    fermaAuto()");
  const CV = taglia(P50, "    async caricaValori(", "    async leggiValori(");
  const store = mag();   // il localStorage del gestionale: del medico, di tutte le sue schede
  const R = regole(store);
  const ep = "700003", F = "FIRMA-LAB-1";
  const scheda = (soloQui, tabStore = mag(), { riesce = true } = {}) => {
    const conta = { valori: 0 };
    const metodo = new Function("hasExt", "store", "AUTO_CARICA", "Date", "firmaLab", "document", "location", "refertoTipo", "serveLab", "riprovaDaSolo", "labLetto", "segnaFallito",
      "fallito", "togliFallito", "sleep", "now", "window", "INFERMERIA", `return ({ ${AUTO}, ${CV.trim().replace(/\n    \}\s*$/, "\n    }")} });`)(() => true, store, "autoCarica.v1", Date, () => F, {}, { href: "" }, (e) => e.tipo,
      R.serveLab, R.riprovaDaSolo, R.labLetto, R.segnaFallito, R.fallito, R.togliFallito, async () => {}, () => "", { addEventListener() {}, removeEventListener() {} }, false);
    Object.setPrototypeOf(metodo, metodiQui(R, store, tabStore));
    return Object.assign(metodo, { soloQui: () => soloQui, pageType: "patient", episodeId: ep, esiti: [{ kind: "valori", id: "R1", tipo: "lab" }], refCache: {}, epLettura: () => ep, finestreMancanti: () => [],
      ordineInCorso: () => false, refreshRefCache: async () => {}, caricaStorico: async () => {}, conPortale: () => false, log() {}, render() {}, refertiMostrati: () => [],
      leggiValori: async () => { conta.valori++; return riesce; }, caricaReferti: async () => {}, conta, tabStore });
  };
  const inf = scheda(true);
  await inf.autoCarica({ referti: false });
  check(inf.conta.valori === 1, "l'infermiera apre il paziente: i valori si leggono (la regola di sempre)");
  check(!("autoCarica.v1" in store.m) && !("autoFalliti.v1" in store.m), "…e nel localStorage del medico niente: né la firma del laboratorio letta, né «letti alle»");
  check(inf.tabStore.get("autoCarica.qui.v1", {})[ep].lab === F && inf.autoTutti()[ep].letto > 0, "il segno sta nella scheda (sessionStorage), e la sua Tabella dice «letti alle» lì");
  await inf.caricaValori();
  check(!("autoCarica.v1" in store.m), "↻ Rileggi (caricaValori) dalla stessa scheda: lo stesso, niente nello stato del medico");
  const inf2 = scheda(true, inf.tabStore);
  await inf2.autoCarica({ referti: false });
  check(inf2.conta.valori === 0, "riaperta nella stessa scheda, la stessa firma: non rilegge (la regola, con il segno della scheda)");
  // il medico, poi, apre lo stesso paziente (un'altra scheda, o la stessa dopo l'accesso): legge da sé
  check(R.serveLab(ep, F, true, false) === true, "il medico apre lo stesso paziente: serveLab dice di leggere (la firma non è segnata come letta)");
  const med = scheda(false);
  check(!med.autoTutti()[ep], "…e la sua Tabella non dice «letti alle» con l'ora dell'infermiera");
  await med.autoCarica({ referti: false });
  check(med.conta.valori === 1 && store.get("autoCarica.v1", {})[ep].lab === F, "il medico legge da sé, e il segno è suo");
  // una lettura fallita dell'infermiera: nemmeno quella
  const store2Prima = json(store.m);
  const ko2 = scheda(true, mag(), { riesce: false });
  await ko2.autoCarica({ referti: false });
  check(json(store.m) === store2Prima && ko2.tabStore.get("autoFalliti.qui.v1", {})[ep + "|lab"].n === 1, "una lettura dell'infermiera non riuscita: il conto delle riprove nella scheda, mai in autoFalliti.v1 del medico");
  // il referto non letto: nel registro degli errori niente del paziente (build Infermeria e «solo Esami» di un altro)
  const ROTTO = taglia(P50, "    refertoRotto(e, err) {", "    // ↻ Rileggi e «⭳ Carica i valori»");
  const rotto = (inf, soloQui) => {
    const det = { errori: [], diagnosi: 0, falliti: [] };
    const o = Object.assign(new Function("segnaErrore", "shortLabel", "now", "INFERMERIA", `return ({ ${ROTTO.trim().replace(/\n    \}\s*$/, "\n    }")} });`)(
      (t, d) => det.errori.push({ t, d }), (x) => x, () => "", inf), { soloQui: () => soloQui, episodeId: ep, log() {}, segnaDiagnosi() { det.diagnosi++; }, fallitoQui: (e, id) => det.falliti.push(id) });
    o.refertoRotto({ id: "REF-9", label: "RX", sistema: "HL7RIS", url: REF }, { head: "Il referto sta nel portale", body: "rimanda a http://10.11.0.151" });
    return det;
  };
  const dI = rotto(true, false), dQ = rotto(false, true), dM = rotto(false, false);
  check([dI, dQ].every((d) => d.errori.length === 1 && !("episodio" in d.errori[0].d) && !("referto" in d.errori[0].d) && !/700003|REF-9|ESEMPIO|10\.11/.test(json(d.errori)) && d.diagnosi === 0),
    "un referto non letto (build Infermeria, o «solo Esami» di un altro): l'errore senza episodio, numero del referto, indirizzo; nessuna diagnosi con la pagina");
  check(dM.errori[0].d.episodio === ep && dM.errori[0].d.referto === "REF-9" && dM.diagnosi === 1, "il medico: com'era (l'episodio e il referto, la diagnosi)");
  // «visto»: aprire un referto da una pagina «solo Esami» di un altro non lo segna visto per il medico
  const OPEN = taglia(C("52-panel-eo-esami.js"), "    async openReferto(id) {", "      if ((this.refCache || {})[id] && hasExt()) {");
  const visti = [];
  const apri = (soloQui) => Object.assign(new Function("segnaVisti", `return ({ ${OPEN}      throw new Error("FINE"); } });`)((e, ids) => visti.push(...ids)),
    { soloQui: () => soloQui, episodeId: ep, esiti: [{ id: "REF-9" }] }).openReferto("REF-9").catch(() => {});
  await apri(true);
  check(visti.length === 0, "aprire un referto (openReferto) da «solo Esami» di un altro: nessun «visto» nello stato del medico");
  await apri(false);
  check(json(visti) === json(["REF-9"]), "…il medico sì, come prima");
}

// ------------------------------------------------------------------ 9. il service worker tiene per episodio E operatore
console.log("\n9. quello che il service worker tiene: per episodio e per chi è nel gestionale");
{
  const disco = discoNuovo();
  const sw = swNuovo(disco, {
    chrome: () => ({ runtime: { id: "abc", onMessage: { addListener() {} }, onInstalled: { addListener() {} }, onStartup: { addListener() {} }, getURL: (p) => "chrome-extension://abc/" + p }, alarms: { onAlarm: { addListener() {} } } }),
    globali: () => ({ self: { PSA_INFERMERIA: true }, fetch: async () => ({ ok: false }) }),
  });
  sw.carica("extension/infermeria-sw.js");
  const A = "aaaaaaaaaaaaaaaaaaaaaaaa", B = "bbbbbbbbbbbbbbbbbbbbbbbb", dati = (m) => sw.ev("infDati")(m);
  await dati({ t: "infCache", cosa: "scrivi", op: A, ep: "700003", kv: { s: {}, t: { "psassist:ris.700003.R1": "{\"rows\":[1]}" } } });
  const ra = await dati({ t: "infCache", cosa: "leggi", op: A, ep: "700003" }), rb = await dati({ t: "infCache", cosa: "leggi", op: B, ep: "700003" });
  check(ra.ok && ra.kv && ra.kv.t["psassist:ris.700003.R1"] && rb.ok && rb.kv === null, "i valori letti dall'operatore A non arrivano all'operatore B (stesso PC, stesso episodio): B rilegge col suo accesso");
  const senza = await dati({ t: "infCache", cosa: "leggi", ep: "700003" });
  check(!senza.ok, "senza operatore: niente");
  await dati({ t: "cacheRef", op: A, id: "R9", ep: "700003", data: "JVBERi0xLjQK", size: 9 });
  const ga = await dati({ t: "getRef", op: A, id: "R9", ep: "700003" }), gb = await dati({ t: "getRef", op: B, id: "R9", ep: "700003" }), ge = await dati({ t: "getRef", op: A, id: "R9", ep: "700004" });
  const la = await dati({ t: "listRef", op: A, ids: ["R9"], ep: "700003" }), lb = await dati({ t: "listRef", op: B, ids: ["R9"], ep: "700003" });
  check(ga.ok && ga.data && !gb.ok && !ge.ok && la.cached.R9 && !lb.cached.R9, "un referto salvato da A: ad A e solo per quell'episodio; B non lo vede nemmeno nell'elenco");
  check(Object.keys(disco.local).length === 0 && Object.keys(disco.session).some((k) => k.startsWith("inf.ref:" + A)), "tutto in storage.session del service worker; storage.local vuoto");
  for (let i = 0; i < 35; i++) await dati({ t: "cacheRef", op: A, id: "Q" + i, ep: "1", data: "JVBERi0x", size: 6 });
  check(Object.keys(disco.session).filter((k) => k.startsWith("inf.ref:")).length === 30, "i referti tenuti: al più 30");
}

// ------------------------------------------------------------------ 10. lo sgombero dopo un riavvio a metà
console.log("\n10. «Disinstalla» interrotto (il service worker riparte): le schede, storage.session, via da Chrome");
{
  const disco = discoNuovo();
  disco.local["disinstalla.via"] = { ts: 1 };
  disco.session["inf.cache:aaaaaaaaaaaaaaaaaaaaaaaa:700003"] = { s: {}, t: { x: "1" } };
  disco.session["stazione.mappa"] = { m: {} };
  const passi = [];
  const sw = swNuovo(disco, {
    chrome: () => ({ runtime: { id: "abc", getManifest: () => m, onMessage: { addListener() {} } }, tabs: { query: async () => { passi.push("schede"); return [{ id: 7 }]; } },
      scripting: { executeScript: async () => { passi.push("pagina pulita"); return [{ result: true }]; } }, management: { uninstallSelf: async () => { passi.push("via da Chrome"); } } }),
    globali: () => ({ self: { PSA_INFERMERIA: true, PSA_SOLO_STAZIONE: true }, indexedDB: undefined, caches: { keys: async () => [], delete: async () => true }, corto: (x) => String(x), annSpento: false }),
  });
  sw.carica("extension/disinstalla-sw.js");
  await sw.ev("disRipresa");
  check(passi.join(" → ") === "schede → pagina pulita → via da Chrome" && Object.keys(disco.session).length === 0, `ripartito a metà: le schede del gestionale pulite, storage.session vuoto, poi via (${passi.join(" → ")})`);
}

// ------------------------------------------------------------------ 11. fetchPdf attraverso un visualizzatore
console.log("\n11. fetchPdf, nella build Infermeria, attraverso un visualizzatore");
{
  const S16 = C("16-esiti-carrello.js"), U = C("05-utili.js");
  const FETCHPDF = taglia(S16, "  const MAX_TENTATIVI = 6;", "  // Exam page: everything the engine needs");
  const VISORE = `<html><head><meta http-equiv="refresh" content="5;URL=/sa4/restrict2/altro.do?x=1"></head><body>
    <a href="/sa4/stampa/uploaddownloadservlet.rra2?blobfield=STAMPA">Stampa</a>
    <form action="/sa4/stampaReferto/uploaddownloadservlet.rra2?go=1"><input type="submit" value="Stampa"></form>
    <script>var u = "/sa4/js/uploaddownloadservlet.rra2?blobfield=SCRIPT"; window.open('/sa4/finestra/referto.pdf');</script>
    <iframe src="/sa4/doc/uploaddownloadservlet.rra2?blobfield=DOC1"></iframe></body></html>`;
  const fakeDoc = (html) => ({
    querySelectorAll: (sel) => [...html.matchAll(/<(frame|iframe|embed|object|a|form)\b[^>]*>/gi)].filter((x) => sel.split(",").map((y) => y.trim().split("[")[0]).includes(x[1].toLowerCase()))
      .map((x) => ({ tagName: x[1].toUpperCase(), getAttribute: (k) => attr(x[0], k) })),
    querySelector: (sel) => (/meta/.test(sel) ? (() => { const x = /<meta[^>]*http-equiv="refresh"[^>]*>/i.exec(html); return x ? { getAttribute: (k) => attr(x[0], k) } : null; })() : null),
  });
  const ORIG = "https://smarthealth.multimedica.it";
  const giro = async (risposte, inizio = REF) => {
    const chieste = [];
    const fetchFinto = async (u, o) => {
      chieste.push(`${o.redirect} ${u}`);
      const r = risposte(u);
      return { ok: r.status === 200, status: r.status, type: r.type || "basic", url: u, headers: { get: () => r.ct || "" }, arrayBuffer: async () => new TextEncoder().encode(r.body || "").buffer };
    };
    const ctx = new Function("INFERMERIA", "StopError", "PANNELLO", "now", "location", "document", "risultatiModel", "refertiModel", "console", "fetch", "cancelloMotore", "TIMEOUT_MS",
      "classify", "pdfCandidates", "harvestInlinePdf", "DOMParser", "TextDecoder", "Blob", "DOMException", "AbortController", "setTimeout", "clearTimeout",
      `${PORTA}\nclass ViewerError extends StopError { constructor(u) { super("È un visualizzatore"); this.viewerUrl = u; } }\n${FETCHPDF}\nreturn { fetchPdf, INF_RIFIUTI };`)(
      true, StopError, null, () => "10:00", { href: PG, origin: ORIG }, {}, () => [], () => [{ url: REF }], { warn() {} }, fetchFinto, async () => {}, 20000,
      () => "other", () => { throw new Error("pdfCandidates non si usa"); }, () => { throw new Error("la replica non si usa"); },
      class { parseFromString(t) { return fakeDoc(t); } }, TextDecoder, Blob, DOMException, AbortController, setTimeout, clearTimeout);
    let esito = null, errore = null;
    try { esito = await ctx.fetchPdf(inizio); } catch (e) { errore = e; }
    return { chieste, esito, errore, rifiuti: ctx.INF_RIFIUTI };
  };
  // 1. il rinvio dà il visualizzatore: solo il src dell'iframe, che è il PDF
  const a = await giro((u) => (u === REF ? { status: 200, ct: "text/html", body: VISORE } : /blobfield=DOC1/.test(u) ? { status: 200, ct: "application/pdf", body: "%PDF-1.4" } : { status: 200, ct: "text/html", body: "x" }));
  check(a.esito && a.esito.blob && a.chieste.length === 2 && /blobfield=DOC1/.test(a.chieste[1]) && a.chieste.every((x) => x.startsWith("manual ")),
    `dal visualizzatore solo l'iframe (il documento), mai il link «Stampa», il modulo, lo script, il window.open: ${JSON.stringify(a.chieste)}`);
  check(!a.chieste.some((x) => /blobfield=STAMPA|go=1|SCRIPT|referto\.pdf/.test(x)), "…nessuno di quelli chiesto");
  // 2. un rinvio HTTP: non seguito, la lettura si ferma, annotato
  const b = await giro(() => ({ status: 0, type: "opaqueredirect" }));
  check(b.chieste.length === 1 && b.errore && b.errore.infermeria && /rimanda altrove/.test(b.rifiuti[0].dettaglio), "un rinvio HTTP (302): non seguito (redirect «manual»), la lettura si ferma, annotata");
  // 3. il primo passo verso qualcosa che non è un documento: ferma tutto
  const c = await giro((u) => (u === REF ? { status: 200, ct: "text/html", body: `<iframe src="/sa4pso/restrict/menuPsoEpisodio.do?MVPG=X"></iframe><iframe src="/sa4/doc/uploaddownloadservlet.rra2?blobfield=DOC2"></iframe>` } : { status: 200, ct: "application/pdf", body: "%PDF-1.4" }));
  check(c.errore && c.errore.infermeria && c.chieste.length === 1 && /non è un documento/.test(c.rifiuti[0].dettaglio), "un passo che la porta rifiuta ferma la lettura (niente dopo), annotato");
}

await giri(5);
console.log(`\ninfermeria-tabella: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
