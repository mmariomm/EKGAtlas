#!/usr/bin/env node
/*
 * «Aggiorna da solo» (3.99.4): le letture da sé con il codice VERO della pagina — fetchDoc/fetchDocVero (05),
 * classify (10), prelievoComeTabella (12), parseRisultati, cfImpronta, mettiInScheda, unisciStorico/fondiStorico
 * (14), fetchPdf, segnaErrore, riprovaDaSolo (16), lo stato (26) e tutto 27 —, il gestionale finto sotto `fetch`
 * (ogni GET contata) e la decisione vera del service worker (extension/segue-sw.js: decidi, dopo).
 *  (1) una finestra Risultati letta da sé per il paziente X mentre la scheda mostra il paziente Y: va a X, col
 *      nome di X, nella scheda di X — con e senza codice fiscale nella finestra; la scheda salvata di X si
 *      somma, mai sostituita; Y non è toccato; un dubbio d'identità (la scheda sotto quella chiave è di un altro
 *      episodio) non scrive niente, non segna la finestra letta, va nel registro degli errori, e X esce dal giro;
 *  (4) una risposta che non è la pagina attesa («Denied», l'accesso, un rinvio fuori dall'ospedale, HTTP 403)
 *      ferma tutto dopo UNA GET, finché lui non carica una pagina normale (con la testata);
 * (10) una pagina senza la testata («connesso come») non cambia niente: né chi è connesso, né il riassunto;
 *  (5) un referto letto da sé: solo il rinvio e i passi che sono documenti (mai un link, un modulo, uno script),
 *      ogni GET contata; una lettura alla volta fra le schede, e 75 secondi in tutto (qui accorciati) — la GET in
 *      volo si interrompe e niente si sovrappone;
 *  (8) un paziente che lui NON ha mai aperto, nella lista col suo nome nella colonna Medico, è seguito.
 * Dati inventati. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const leggi = (f) => readFileSync(join(root, f), "utf8");
const fr = (f) => leggi("src/core/" + f).replace(/^(?:\/\/@[^\n]*\n)+/, "");
const taglia = (src, da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${da}: non trovato`);
  return src.slice(i, j);
};
await import(join(root, "extension/segue-sw.js"));
const SW = globalThis.Segue;
const O = "https://g.invalid";
const URL_R = (a) => `${O}/sa4rcs/restrict/RcsAccessiRisultatiElenco.do?RCS_ACCESSO_ID=${a}`;
const URL_F = (id) => `${O}/sa4/restrict2/Sa4ViewerExtRedirect.do?ASSISTITO_ID=9&REFERTO_SISTEMA=HL7RIS&REFERTO_ID=${id}`;
const URL_L = `${O}/sa4pso/restrict/menuPso.do?MVPG=PsoPazientiAmbulatorio`;
const URL_P = (ep) => `${O}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=${ep}`;
const CF_X = "RSSMRA80A01H501U";

// ---- le pagine finte: solo le domande che il codice fa (querySelector/All, title, body, createTreeWalker)
function pagina({ elementi = [], righe = [], titolo = "", testo = "", testata = "" } = {}) {
  const el = elementi.map((e) => ({ tagName: e.tag.toUpperCase(), getAttribute: (k) => (e.attrs && k in e.attrs ? e.attrs[k] : null), textContent: e.text || "" }));
  const tr = righe.map((celle) => ({ querySelectorAll: (q) => (q === ":scope > td.AFCDataTD" ? celle.map((c) => ({ textContent: c })) : []) }));
  const parte = (q) => {
    q = q.trim();
    if (q === "tr") return tr;
    if (q === "td.AFCDataTD") return righe.flat().map((c) => ({ textContent: c }));
    const m = /^(\w+)(?:\[([\w-]+)(?:([*^]?=)"([^"]*)"(\s+i)?)?\])?$/.exec(q);
    if (!m) return [];
    return el.filter((e) => {
      if (e.tagName !== m[1].toUpperCase()) return false;
      if (!m[2]) return true;
      const v = e.getAttribute(m[2]);
      if (v == null) return false;
      if (!m[3]) return true;
      const a = m[5] ? String(v).toLowerCase() : String(v), b = m[5] ? m[4].toLowerCase() : m[4];
      return m[3] === "*=" ? a.includes(b) : m[3] === "^=" ? a.startsWith(b) : a === b;
    });
  };
  const tutti = (q) => q.split(",").flatMap(parte);
  return {
    title: titolo, body: { textContent: testo + " " + testata + " " + righe.flat().join(" ") }, readyState: "complete",
    querySelectorAll: tutti, querySelector: (q) => tutti(q)[0] || null, addEventListener: () => {},
    createTreeWalker: () => { const n = testata ? [{ nodeValue: testata }] : []; let i = 0; return { nextNode: () => n[i++] || null }; },
  };
}
const TESTATA = "Salve! Sei connesso come Utente Medico: A+";
const finestra = (righe, cf = "") => pagina({ titolo: "Risultati", testo: `Assistito ROSSI MARIO ${cf}`, righe: [["Assistito", "ROSSI MARIO", "", "", "", ""], ...righe] });
const RIGA = (nome, v, um = "mmol/L", range = "3.5 - 5.1", stato = "definitivo") => [nome, v, um, range, stato, "14/12/2026 10:02"];
const DENIED = pagina({ titolo: "Access Denied", testo: "Denied: you are not authorized" });
const ACCESSO = pagina({ elementi: [{ tag: "input", attrs: { type: "password", name: "j_password" } }] });

// ---- il gestionale finto, sotto fetch: url → { doc } | { pdf } | { html } | { status } | { altrove } | { mai }
const server = new Map(), chieste = [], segnali = [];
const docs = new Map();
let nDoc = 0;
globalThis.DOMParser = class { parseFromString(t) { const m = /^DOC#(\d+)/.exec(t); return m ? docs.get(m[1]) : pagina(); } };
globalThis.fetch = (u, o = {}) => {
  chieste.push(u); segnali.push(o.signal);
  const r = server.get(u) || { status: 404 };
  if (r.mai) return new Promise((_, no) => o.signal && o.signal.addEventListener("abort", () => no(new DOMException("Timeout", "TimeoutError")), { once: true }));
  if (r.altrove) return Promise.reject(new TypeError("Failed to fetch"));
  const corpo = r.doc ? (() => { const k = String(++nDoc); docs.set(k, r.doc); return new TextEncoder().encode(`DOC#${k}`); })() : r.pdf ? new TextEncoder().encode("%PDF-1.4 finto") : new Uint8Array(0);
  const tipo = r.pdf ? "application/pdf" : "text/html; charset=windows-1252";
  return Promise.resolve({ ok: !r.status || r.status < 400, status: r.status || 200, statusText: "", url: u, type: "basic",
    headers: { get: (k) => (/content-type/i.test(k) ? tipo : null) }, arrayBuffer: async () => corpo.buffer.slice(corpo.byteOffset, corpo.byteOffset + corpo.byteLength) });
};

// ---- un PC con il codice vero
const S26 = fr("26-stato-esami-vitali.js");
const MEMSTATO = taglia(S26, "  function statoTutti()", "  // La pagina del paziente letta adesso.");
const SORGENTE = [fr("05-utili.js"), fr("10-pagine.js"), fr("12-modelli-stampa-referti.js"), fr("14-storico-risultati.js"), fr("16-esiti-carrello.js"), MEMSTATO].join("\n");
function pc({ scadenza = null, nomePagina = "BIANCHI LUCA" } = {}) {
  const mem = {}, tab = {}, archivio = new Map(), errori = [], messaggi = [], salvati = new Set();
  let rev = 0;
  const magazzino = (m) => ({ get: (k, d) => (k in m ? JSON.parse(m[k]) : d), set: (k, v) => { m[k] = JSON.stringify(v); return true; }, del: (k) => { delete m[k]; return true; }, keys: (p) => Object.keys(m).filter((k) => k.startsWith(p)) });
  const store = magazzino(mem), tabStore = magazzino(tab);
  const ask = async (msg) => {
    messaggi.push(msg);
    if (msg.t === "getStorico") {
      if (msg.chiave) return archivio.has(msg.chiave) ? { ok: true, dati: JSON.parse(archivio.get(msg.chiave)) } : { ok: false };
      return { ok: true, indice: [] };
    }
    if (msg.t === "putStorico") {
      if (!msg.dati) return { ok: false };   // (come bg.js: senza dati niente)
      const prima = archivio.has(msg.chiave) ? JSON.parse(archivio.get(msg.chiave)) : null;
      if ((prima?.rev || 0) !== (msg.base || 0)) return { ok: false, conflitto: true };
      archivio.set(msg.chiave, JSON.stringify({ ...msg.dati, rev: ++rev }));
      return { ok: true };
    }
    if (msg.t === "errore") { errori.push(msg); return { ok: true }; }
    if (msg.t === "listRef") return { ok: true, cached: Object.fromEntries(msg.ids.filter((id) => salvati.has(id)).map((id) => [id, 1])) };
    if (msg.t === "cacheRef") { salvati.add(msg.id); return { ok: true }; }
    return { ok: true };
  };
  const pazienti = [];
  const chiavi = [];
  const stub = {
    store, tabStore, ask, hasExt: () => true, location: { href: URL_P("200"), origin: O }, document: pagina({ elementi: [{ tag: "form", attrs: { name: "AmbulatorioPSO" } }], testata: TESTATA }),
    nomeInPagina: () => nomePagina, impronta: (x) => "imp-" + x, TIMEOUT_MS: 20000, INFERMERIA: false, LAVORO: null, PONTE_VALORI: null, PONTE_CARTELLA: null,
    PONTE_TERAPIA: null, PONTE_ACCETTA: null, PONTE_LISTA: null, staScrivendo: () => "", motoreOvunque: () => false, cancelloMotore: async () => {},
    tuttiPazienti: () => pazienti.map((p) => ({ ...p })), segnaChiave: (ep, pk) => { chiavi.push([ep, pk]); const p = pazienti.find((x) => x.ep === ep); if (p) p.pk = pk; },
    PATIENTS_MAX: 150, STATO: "stato.v1", STATO_TTL: 24 * 3600e3, PANNELLO: null, now: () => "", testoPdf: async () => ({ righe: ["REFERTO RX TORACE", "ROSSI MARIO"] }),
    identitaReferto: () => ({ esito: "ignota" }), bufB64: () => "eA==", testoAuto: () => true, refertoMostrato: (e, r) => r, shortLabel: (s) => s, nelPortale: () => false,
    segnaPortale: () => {}, leggiStatoPagina: () => {}, areaInTesta: (d) => d.area || null, eListaArea: (d) => !!d.lista, mvpgDi: () => "", nomeEsame: (s) => s,
    minDa: () => 0, hhmm: () => "", esc: (s) => s, attesaTesto: () => "", annotaPasso: () => {},
  };
  let corpo = fr("27-segue-esami.js");
  if (scadenza) corpo = corpo.replace("SEG_SCADENZA = 75e3", `SEG_SCADENZA = ${scadenza}`);
  // (staScrivendo è di 05: qui il medico non scrive)
  const tutto = `${SORGENTE}\n${corpo}\nstaScrivendo = () => "";\nreturn { segueEsegui, segueRiassunto, segueQui, segLinea, segRaccogliLista, segScriviChi, segImpronta, statoDi, scriviStato, chiaveArchivio, presentaLab, normalizzaStorico,
    setOp: (x) => { SEG_OP = x; }, op: () => SEG_OP };`;
  const nulla = new Proxy(function () { return nulla; }, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : nulla) });
  const ambiente = new Proxy(stub, { has: (t, k) => typeof k === "string" && !(k in globalThis), get: (t, k) => (k === Symbol.unscopables ? undefined : k in t ? t[k] : nulla) });
  const F = new Function("ambiente", `with (ambiente) {\n${tutto}\n}`)(ambiente);
  F.setOp("A+");
  return { F, store, archivio, errori, messaggi, pazienti, chiavi, salvati, scheda: (k) => (archivio.has(k) ? JSON.parse(archivio.get(k)) : null) };
}
const reset = () => { server.clear(); chieste.length = 0; segnali.length = 0; };

// la scheda clinica di X com'era: il portale (due giorni), una finestra di stamattina, un referto salvato
const COL = (label, extra = {}) => ({ data: label.slice(0, 10), ora: label.slice(11), label, chiave: label + "#p1", ...extra });
const schedaX = ({ cf = "", ep = "100" } = {}) => ({
  paziente: { idMPI: "77", cognome: "ROSSI", nome: "MARIO" }, cf, ep, periodo: "Tabella esami periodo …",
  date: [COL("12/12/2026 08:00"), COL("14/12/2026 08:30")],
  righe: [{ nome: "Sodio", esame: "ELETTROLITI", codice: "", mnem: "", pos: 1, valori: [{ v: "140", stato: 0, fonte: "portale", ts: 1 }, { v: "139", stato: 0, fonte: "portale", ts: 1 }] },
    { nome: "Troponina I hs", esame: "TROPONINA", codice: "", mnem: "", pos: 2, valori: [{ v: "", stato: 0 }, { v: "12", stato: 0, fonte: "portale", ts: 1 }] }],
  referti: [{ id: "RX1", testo: "RX torace: nulla di acuto", mostrato: true, letto: 1 }], scartate: [], letto: 1,
});
const schedaY = () => ({ paziente: { idMPI: "", cognome: "", nome: "BIANCHI LUCA" }, cf: "", ep: "200", periodo: "", date: [COL("14/12/2026 07:00")],
  righe: [{ nome: "Potassio", esame: "ELETTROLITI", codice: "", mnem: "", pos: 1, valori: [{ v: "3.9", stato: 0, fonte: "portale", ts: 1 }] }], referti: [], scartate: [], letto: 1 });
const JOB_RIS = { k: "ris", ep: "100", a: "55", url: URL_R("55"), meta: { id: "55", url: URL_R("55"), label: "ELETTROLITI", exams: ["ELETTROLITI"], when: "14/12/2026 10:00", ts: 0, rid: "9001" } };

console.log("\nsegue-vere (1) · la finestra di X letta da sé, la scheda aperta su Y — col codice fiscale nella finestra");
{
  reset();
  const P = pc();
  P.pazienti.push({ ep: "100", name: "ROSSI MARIO", url: URL_P("100"), pk: "" }, { ep: "200", name: "BIANCHI LUCA", url: URL_P("200"), pk: "nome:BIANCHI LUCA" });
  const kX = "cf:imp-" + CF_X;
  P.archivio.set(kX, JSON.stringify({ ...schedaX({ cf: "imp-" + CF_X }), rev: 0 }));
  P.archivio.set("nome:BIANCHI LUCA", JSON.stringify({ ...schedaY(), rev: 0 }));
  const primaY = P.archivio.get("nome:BIANCHI LUCA");
  server.set(URL_R("55"), { doc: finestra([RIGA("Potassio", "4.1")], CF_X) });
  const r = await P.F.segueEsegui(JOB_RIS);
  const x = P.scheda(kX);
  check(r.ok && r.req === 1 && chieste.length === 1, `letta: una GET (${r.esito})`);
  check(x && x.paziente.cognome === "ROSSI" && !/BIANCHI/.test(JSON.stringify(x.paziente)), `la scheda di X porta ancora il nome di X (${JSON.stringify(x && x.paziente)})`);
  check(x && x.date.length === 3 && x.date.some((d) => d.label === "12/12/2026 08:00") && x.date.some((d) => d.id === "55"), `la scheda di X si SOMMA: il portale di due giorni resta, la finestra nuova si aggiunge (${x && x.date.map((d) => d.label).join(" | ")})`);
  check(x && (x.referti || []).some((f) => f.id === "RX1") && x.righe.some((rr) => /Troponina/.test(rr.nome)), "il referto salvato e la troponina del portale restano");
  check(P.archivio.get("nome:BIANCHI LUCA") === primaY && ![...P.archivio.keys()].some((k) => k !== kX && k !== "nome:BIANCHI LUCA"), "la scheda di Y non è toccata, e nessuna scheda nuova (niente «nome:BIANCHI LUCA» nuova, niente «nome:» della pagina)");
  check(P.chiavi.length === 1 && P.chiavi[0][0] === "100" && P.chiavi[0][1] === kX, "la chiave annotata per l'episodio di X, mai per Y");
}

console.log("\nsegue-vere (1b) · senza codice fiscale nella finestra: la chiave viene dall'episodio di X, mai «nome:» della pagina");
{
  reset();
  const P = pc();
  P.pazienti.push({ ep: "100", name: "ROSSI MARIO", url: URL_P("100"), pk: "" }, { ep: "200", name: "BIANCHI LUCA", url: URL_P("200"), pk: "nome:BIANCHI LUCA" });
  P.archivio.set("nome:BIANCHI LUCA", JSON.stringify({ ...schedaY(), rev: 0 }));
  const primaY = P.archivio.get("nome:BIANCHI LUCA");
  server.set(URL_R("55"), { doc: finestra([RIGA("Potassio", "4.1")]) });
  const r = await P.F.segueEsegui(JOB_RIS);
  const x = P.scheda("nome:ROSSI MARIO");
  check(r.ok && x && x.paziente.nome === "ROSSI MARIO" && x.epRis === "100", `nella scheda «nome:ROSSI MARIO» (il nome che la lista dà all'episodio 100), col nome di X (${r.esito})`);
  check(P.archivio.get("nome:BIANCHI LUCA") === primaY, "i valori di X NON compaiono nella Tabella di Y: la sua scheda è quella di prima");
  // e con la scheda di X già salvata (dello stesso episodio, senza codice fiscale): si somma
  P.archivio.set("nome:ROSSI MARIO", JSON.stringify({ ...schedaX(), rev: 7 }));
  P.F.scriviStato("100", (s) => ({ ...s, seg: { ...(s.seg || {}), ris: {} } }));
  server.set(URL_R("56"), { doc: finestra([RIGA("Sodio", "141")]) });
  const r2 = await P.F.segueEsegui({ ...JOB_RIS, a: "56", url: URL_R("56"), meta: { ...JOB_RIS.meta, id: "56", url: URL_R("56"), when: "14/12/2026 11:00" } });
  const x2 = P.scheda("nome:ROSSI MARIO");
  check(r2.ok && x2.date.length === 3 && (x2.referti || []).length === 1 && x2.paziente.cognome === "ROSSI", "la scheda di X dello stesso episodio: si somma (portale, referto, nome strutturato restano)");
}

console.log("\nsegue-vere (1c) · un dubbio: la scheda sotto quella chiave è di un altro episodio (un omonimo) — niente si scrive");
{
  reset();
  const P = pc();
  P.pazienti.push({ ep: "100", name: "ROSSI MARIO", url: URL_P("100"), pk: "" });
  P.archivio.set("nome:ROSSI MARIO", JSON.stringify({ ...schedaX({ ep: "999" }), rev: 3 }));
  const prima = P.archivio.get("nome:ROSSI MARIO");
  server.set(URL_R("55"), { doc: finestra([RIGA("Potassio", "4.1")]) });
  const r = await P.F.segueEsegui(JOB_RIS);
  check(!r.ok && r.altro && P.archivio.get("nome:ROSSI MARIO") === prima, `la scheda dell'omonimo (episodio 999) non è toccata — mai sostituita (${r.esito})`);
  check(!(P.F.statoDi("100")?.seg?.ris || {})["55"], "la finestra NON risulta letta («letti alle» non si rinfresca)");
  check(P.errori.some((e) => e.tipo === "identita" && e.dati.ep === "100" && !/ROSSI|BIANCHI/.test(JSON.stringify(e.dati))), "nel registro degli errori, coi soli numeri");
  const { x } = SW.dopo({ acceso: true }, { ...JOB_RIS, perche: "arrivato" }, r, Date.now(), 0);
  check(x.esclusi["100"] > 0, "e il service worker toglie X dalle letture da sé per il turno");
  // un codice fiscale nella finestra che non è quello già legato all'episodio: niente
  reset();
  const Q = pc();
  Q.pazienti.push({ ep: "100", name: "ROSSI MARIO", url: URL_P("100"), pk: "cf:imp-ALTROCF" });
  server.set(URL_R("55"), { doc: finestra([RIGA("Potassio", "4.1")], CF_X) });
  const q = await Q.F.segueEsegui(JOB_RIS);
  check(!q.ok && q.altro && Q.archivio.size === 0, `un codice fiscale diverso da quello dell'episodio: niente scritto (${q.esito})`);
  // e un episodio che l'elenco non conosce: nemmeno la GET
  reset();
  const Z = pc();
  const z = await Z.F.segueEsegui(JOB_RIS);
  check(z.req === 0 && z.scarta && chieste.length === 0 && Z.archivio.size === 0, "un episodio senza nome nell'elenco: niente chiesto, niente scritto");
}

console.log("\nsegue-vere (1d) · il testo di un referto letto da sé: nella scheda di X, mai in quella di un altro episodio");
{
  reset();
  const P = pc();
  P.pazienti.push({ ep: "100", name: "ROSSI MARIO", url: URL_P("100"), pk: "" });
  P.archivio.set("nome:ROSSI MARIO", JSON.stringify({ ...schedaX({ ep: "999" }), rev: 3 }));
  const prima = P.archivio.get("nome:ROSSI MARIO");
  server.set(URL_F("R7"), { pdf: true });
  const r = await P.F.segueEsegui({ k: "ref", ep: "100", id: "R7", url: URL_F("R7"), sistema: "HL7RIS", label: "RX TORACE", when: "" });
  check(r.ok && P.salvati.has("R7") && P.archivio.get("nome:ROSSI MARIO") === prima, "il PDF salvato su questo PC; il testo NON entra nella scheda dell'omonimo");
  check(P.errori.some((e) => e.tipo === "identita" && e.dati.referto === "R7"), "e il registro degli errori lo dice");
  reset();
  const Q = pc();
  Q.pazienti.push({ ep: "100", name: "ROSSI MARIO", url: URL_P("100"), pk: "" });
  server.set(URL_F("R8"), { pdf: true });
  await Q.F.segueEsegui({ k: "ref", ep: "100", id: "R8", url: URL_F("R8"), sistema: "HL7RIS", label: "RX TORACE", when: "" });
  const s = Q.scheda("nome:ROSSI MARIO");
  check(s && s.epRis === "100" && s.paziente.nome === "ROSSI MARIO" && s.referti[0].id === "R8", "nessuna scheda: una nuova, legata all'episodio di X e col suo nome");
}

console.log("\nsegue-vere (4) · una risposta che non è la pagina attesa: UNA GET, poi tutto fermo finché lui non carica una pagina normale");
{
  const casi = [
    ["«Denied» al posto della finestra Risultati", JOB_RIS, { doc: DENIED }],
    ["la pagina d'accesso al posto della lista", { k: "lista", url: URL_L }, { doc: ACCESSO }],
    ["«Denied» al posto della lista", { k: "lista", url: URL_L }, { doc: DENIED }],
    ["«Denied» al posto della pagina del paziente", { k: "paziente", ep: "100", url: URL_P("100"), dal: 5 }, { doc: DENIED }],
    ["HTTP 403", JOB_RIS, { status: 403 }],
    ["un rinvio fuori dall'ospedale (fetch non può leggerlo)", JOB_RIS, { altrove: true }],
  ];
  for (const [cosa, job, risposta] of casi) {
    reset();
    const P = pc();
    P.pazienti.push({ ep: "100", name: "ROSSI MARIO", url: URL_P("100"), pk: "" });
    P.store.set("segue.lista.v1", { ts: 0, url: URL_L, k: "alta", semplice: true });
    server.set(job.url, risposta);
    // il service worker: un suo paziente che aspetta, un arrivo, tre ore di lavoro
    let x = { acceso: true, schede: 1, op: "A+", mappato: true, miei: [{ ep: "100", url: URL_P("100"), pend: 1, dovuto: 1, arr: 0, letto: 0, parz: [] }], lista: { url: URL_L, ts: 0 },
      passi: job.k === "ris" ? { 100: [job] } : {} };
    if (job.k === "paziente") x.miei[0].arr = 5;
    let t = Date.UTC(2026, 11, 14, 9, 0), get = 0;
    for (let s = 0; s < 3 * 3600; s += 30) {
      x.input = t;
      const d = SW.decidi(x, t);
      if (d.fai) { const r = await P.F.segueEsegui(d.fai); get += r.req || 0; ({ x } = SW.dopo(x, d.fai, r, t, 0)); }
      t += 30e3;
    }
    check(get === 1 && x.login === true && /pagina attesa/.test(SW.decidi(x, t).perche), `${cosa}: ${get} GET in tre ore, poi fermo («${SW.decidi(x, t).perche.slice(0, 60)}…»)`);
  }
}

console.log("\nsegue-vere (10) · una pagina senza la testata non cambia niente; una con la testata sì");
{
  reset();
  const P = pc();
  P.F.segScriviChi("A+", "ROSSI MARIO SENIOR", "scelta");
  const prima = P.messaggi.length;
  P.F.segueQui(pagina({ titolo: "Risultati", righe: [RIGA("Sodio", "140")] }), URL_R("55"), "other");
  P.F.segueQui(pagina({ titolo: "Dimissione" }), `${O}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoDimissione&EPISODIO_ID=100`, "other");
  P.F.segueQui(DENIED, `${O}/x`, "other");
  check(P.F.op() === "A+" && P.messaggi.length === prima, "la finestra Risultati, la dimissione, un «Denied»: chi è connesso resta «A+», e al service worker niente (né «non so chi è connesso», né «riparto»)");
  P.F.setOp("");
  const r = await P.F.segueEsegui(JOB_RIS);
  check(r.no === "testata", "e una scheda senza testata non fa letture da sé: la prossima scheda");
  P.F.segueQui(pagina({ titolo: "Pazienti", testata: TESTATA }), `${O}/sa4pso/restrict/menuPso.do?MVPG=PsoPsoImposta`, "other");
  const m = P.messaggi.filter((x) => x.t === "segueRiassunto").pop();
  check(P.F.op() === "A+" && m && m.pagina === "ok" && m.r.op === "A+" && m.r.mappato, "una pagina normale (con la testata): «A+», e «riparto» al service worker");
}

console.log("\nsegue-vere (5) · un referto letto da sé: solo documenti, ogni GET contata, una lettura alla volta, 75 secondi in tutto");
{
  reset();
  const P = pc();
  P.pazienti.push({ ep: "100", name: "ROSSI MARIO", url: URL_P("100"), pk: "" });
  const SERV = `${O}/UploadDownload/uploaddownloadservlet.rra2?blobfield=get_pdf('X')`;
  // il visualizzatore: un link «stampa» (scriverebbe), un modulo «report» con Update, uno script con window.open, un iframe che è il PDF
  server.set(URL_F("R1"), { doc: pagina({ elementi: [
    { tag: "a", attrs: { href: `${O}/sa4/restrict2/StampaReport.do?ccsForm=Stampa&Update=1` } },
    { tag: "form", attrs: { action: `${O}/sa4/restrict2/report.do?Update=Conferma` } },
    { tag: "a", attrs: { href: `${O}/sa4/restrict2/report.pdf.do?stampa=1` } },
    // (una pagina del gestionale che nella query ha get_pdf o il mimetype: non è un documento — infDocumento, MVPG)
    { tag: "iframe", attrs: { src: `${O}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoRichiestaCreaRcs&r=get_pdf` } },
    { tag: "iframe", attrs: { src: `${O}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodio&mimetype=application/pdf` } },
    { tag: "iframe", attrs: { src: SERV } },
  ], testo: "window.open('/sa4/restrict2/stampa.do?x=1')" }) });
  server.set(new URL(SERV).href, { pdf: true });
  const r = await P.F.segueEsegui({ k: "ref", ep: "100", id: "R1", url: URL_F("R1"), sistema: "HL7RIS", label: "RX", when: "" });
  check(r.ok && r.req === 2 && chieste.length === 2 && chieste[1] === new URL(SERV).href, `il rinvio e l'iframe che è il documento: 2 GET, contate 2 (${chieste.map((u) => u.replace(O, "")).join(" → ")})`);
  check(!chieste.some((u) => /Stampa|Update|report|window|stampa\.do/i.test(u)), "mai il link, il modulo, il testo dello script");
  check(!chieste.some((u) => /MVPG=/.test(u.replace(URL_F("R1"), ""))), "mai una pagina del gestionale (un MVPG) presa per documento perché la query dice get_pdf o application/pdf");
  // una catena di pagine che rimandano ad altre pagine-documento: al più 3 GET
  reset();
  const Q = pc();
  Q.pazienti.push({ ep: "100", name: "ROSSI MARIO", url: URL_P("100"), pk: "" });
  const passo = (n) => `${O}/UploadDownload/uploaddownloadservlet.rra2?passo=${n}`;
  server.set(URL_F("R2"), { doc: pagina({ elementi: [1, 2, 3].map((n) => ({ tag: "iframe", attrs: { src: passo(n) } })) }) });
  for (const n of [1, 2, 3, 4, 5, 6]) server.set(passo(n), { doc: pagina({ elementi: [{ tag: "frame", attrs: { src: passo(n + 3) } }, { tag: "embed", attrs: { src: passo(n + 4) } }] }) });
  const q = await Q.F.segueEsegui({ k: "ref", ep: "100", id: "R2", url: URL_F("R2"), sistema: "HL7RIS", label: "RX", when: "" });
  check(!q.ok && q.req === chieste.length && chieste.length <= 3, `nessun documento in fondo: ${chieste.length} GET (al più 3), contate ${q.req}`);
  // una lettura alla volta, fra le schede: la seconda scheda non parte mentre la prima aspetta
  reset();
  const A = pc({ scadenza: 300 });
  A.pazienti.push({ ep: "100", name: "ROSSI MARIO", url: URL_P("100"), pk: "" });
  server.set(URL_R("55"), { mai: true });
  const t0 = Date.now();
  const lenta = A.F.segueEsegui(JOB_RIS);
  await new Promise((ok) => setTimeout(ok, 20));
  const seconda = await A.F.segueEsegui({ ...JOB_RIS, a: "56", url: URL_R("56") });   // (la stessa memoria del PC: un'altra scheda)
  check(seconda.no === "corre" && chieste.length === 1, "mentre una lettura aspetta, un'altra (anche da un'altra scheda) non parte");
  const fine = await lenta;
  check(!fine.ok && fine.req === 1 && segnali[0].aborted && Date.now() - t0 < 5000, `allo scadere la GET in volo si interrompe (${fine.esito})`);
  check(A.store.get("segue.corre.v1", null) === null, "…e il segno «una lettura in corso» se ne va: la prossima può partire");
  check(SW.C.RISPOSTA === 90e3 && /SEG_SCADENZA = 75e3/.test(fr("27-segue-esami.js")), "75 secondi qui, 90 nel service worker: quando lui smette di aspettare, di qui non parte più niente");
}

console.log("\nsegue-vere (8) · un paziente suo che non ha mai aperto: la lista lo dà, e lo si segue");
{
  reset();
  const P = pc();
  P.F.segScriviChi("A+", "VERDI ANNA", "scelta");
  // (chi è entrato fra i pazienti dalla sola lista dell'area: leggiAreaPagina, 22 — ts 0, mai aperto, col link della sua riga)
  P.pazienti.push({ ep: "300", name: "NERI PAOLO", url: URL_P("300"), ts: 0, lista: Date.now(), pk: "" });
  globalThis.DiarioIcone = { listaEsami: () => [{ ep: "300", medico: "VERDI ANNA", icone: [{ k: "rcs", b: "laboratorio.png", p: "300", as: "9", r: "880001", c: [], nomi: ["EMOCROMO"] }] }] };
  P.F.segRaccogliLista(pagina({ titolo: "Pazienti", testata: TESTATA }), URL_L, "pagina");
  const r = P.F.segueRiassunto(Date.now());
  check(r.mappato && r.miei.length === 1 && r.miei[0].ep === "300" && r.miei[0].url === URL_P("300") && r.miei[0].pend === 1, "NERI PAOLO, col suo nome nella colonna Medico e mai aperto: fra i suoi, con la pagina che la lista ha dato");
  delete globalThis.DiarioIcone;
}

console.log("\nsegue-vere (2) · una finestra Risultati che non si legge: 2 volte, poi «solo a mano», e il paziente torna a leggersi");
{
  reset();
  const P = pc();
  P.pazienti.push({ ep: "100", name: "ROSSI MARIO", url: URL_P("100"), pk: "" });
  // la finestra c'è (la tabella del gestionale) ma senza valori; e un'altra volta HTTP 500
  server.set(URL_R("55"), { doc: finestra([]) });
  const MIN = 60e3;
  let t = Date.UTC(2026, 11, 14, 8, 0), arr = t, x = { acceso: true, schede: 1, op: "A+", mappato: true, miei: [{ ep: "100", url: URL_P("100"), pend: 0, dovuto: 0, arr, letto: 0, parz: [] }], lista: null };
  const fatte = [];
  for (let i = 0; i < 8 * 60; i++) {
    x.input = t;
    if (i && i % 30 === 0) { arr = t; x.miei = [{ ...x.miei[0], arr }]; }   // un arrivo nuovo ogni mezz'ora
    const d = SW.decidi(x, t);
    if (d.fai) {
      // la pagina del paziente: (la sua lettura vera la provano segue-letture e (1)); qui dice che manca la finestra 55
      const r = d.fai.k === "paziente" ? { ok: true, req: 1, poi: [{ ...JOB_RIS }] } : await P.F.segueEsegui(d.fai);
      if (d.fai.k === "paziente") x.miei = [{ ...x.miei[0], letto: t }];
      fatte.push(`${Math.round((t - Date.UTC(2026, 11, 14, 8, 0)) / MIN)}′ ${d.fai.k}`);
      ({ x } = SW.dopo(x, d.fai, r, t, 0));
    }
    t += MIN;
  }
  const ris = fatte.filter((f) => /ris/.test(f)).length, paz = fatte.filter((f) => /paziente/.test(f)).length;
  check(ris === 2 && x.mano["100|ris|55"] > 0, `la finestra 55: ${ris} GET, poi «solo a mano» (${fatte.slice(0, 5).join(" · ")} …)`);
  check(paz >= 15 && paz <= 17, `e ogni arrivo nuovo rilegge la pagina del paziente, come per tutti (${paz} in 8 ore, uno ogni mezz'ora)`);
  check(!(P.F.statoDi("100")?.seg?.ris || {})["55"], "la finestra non risulta letta: ↻ Rileggi la legge a mano");
  check(/solo a mano/.test(SW.dopo({ tent: { "100|ris|55": 1 } }, { ...JOB_RIS, perche: "x" }, { ok: false, req: 1, esito: "la finestra Risultati non ha valori" }, t, 0).riga), "il Registro lo dice: «non riuscita 2 volte: solo a mano (↻ Rileggi)»");
}

console.log("\nsegue-vere (3) · un esame che resta «in attesa»: la lista si rilegge ogni 5 minuti, e solo fino al suo tempo atteso più un'ora");
{
  reset();
  const P = pc();
  const MIN = 60e3, t0 = Date.now();
  P.F.segScriviChi("A+", "VERDI ANNA", "scelta");
  P.pazienti.push({ ep: "300", name: "NERI PAOLO", url: URL_P("300"), ts: t0, pk: "" });
  P.store.set("segue.lista.v1", { ts: t0, url: URL_L, k: "alta", semplice: true });
  // una RX richiesta adesso, che non arriva mai (in ritardo, o annullata): la riga della lista resta «in attesa»
  const riga = { ep: "300", medico: "VERDI ANNA", icone: [{ k: "rcs", b: "radiologia.png", p: "300", as: "9", r: "880077", c: [], nomi: ["RX TORACE"] }] };
  globalThis.DiarioIcone = { listaEsami: () => [riga] };
  P.F.segRaccogliLista(pagina({ titolo: "Pazienti", testata: TESTATA }), URL_L, "pagina");
  const listaDoc = () => { const d = pagina({ titolo: "Pazienti", testata: TESTATA }); d.lista = true; d.area = { k: "alta", label: "ALTA" }; return d; };
  server.set(URL_L, { doc: listaDoc() });
  // (l'orologio della pagina: il tempo della richiesta indietro, come se fossero passati i minuti)
  let x = { acceso: true, schede: 1 }, liste = [];
  for (let m = 0; m < 4 * 60; m += 0.5) {
    const ora = t0 + m * MIN;
    P.F.scriviStato("300", (s) => { const r = s.seg.r["880077"]; return { ...s, seg: { ...s.seg, r: { 880077: { ...r, p: t0 - m * MIN, x: t0 - m * MIN, rp: 0 } } } }; });
    // (il riassunto vero della pagina; l'ora della lista e il «dovuto» riportati sull'orologio del giro)
    const rs = P.F.segueRiassunto(Date.now());
    x = { ...x, op: rs.op, mappato: rs.mappato, miei: rs.miei.map((q) => ({ ...q, dovuto: q.dovuto ? q.dovuto + m * MIN : 0 })), lista: { ...rs.lista, ts: x.ultimaLista || t0 }, input: ora };
    const d = SW.decidi(x, ora);
    if (d.fai && d.fai.k === "lista") {
      server.set(URL_L, { doc: listaDoc() });
      const r = await P.F.segueEsegui(d.fai);
      liste.push(m);
      ({ x } = SW.dopo(x, d.fai, r, ora, 0));
      x.ultimaLista = ora;
    }
  }
  const passi = liste.slice(1).map((m, i) => m - liste[i]);
  check(liste.length >= 10 && liste.length <= 14 && liste[0] >= 60 && liste[liste.length - 1] <= 120.5, `${liste.length} letture della lista in 4 ore (prima: 60): dalla sua ora attesa (60′) a 60′ dopo (${liste.slice(0, 3).join("′, ")}′ … ${liste[liste.length - 1]}′)`);
  check(passi.every((p) => p >= 5), `ogni 5 minuti, non 4 (${[...new Set(passi)].join(", ")})`);
  delete globalThis.DiarioIcone;
  const linea = P.F.segLinea(P.F.statoDi("300"), Date.now(), {});
  check(linea && /in attesa: RX torace \(da \d+ min, non più seguito\)/.test(linea.testo) && /non più seguito/.test(linea.html), `la riga sotto il paziente: «${linea && linea.testo}» (↻ Rileggi legge sempre)`);
}

console.log("\nsegue-vere · il tetto, in numeri: ogni GET conta, 30 l'ora al più, anche coi referti da 3 GET");
{
  let x = { acceso: true, schede: 1, op: "A+", mappato: true, miei: [], lista: null }, t = Date.UTC(2026, 11, 14, 8, 0), get = 0, perOra = 0;
  const L = [];
  for (let i = 0; i < 3 * 3600; i += 15) {
    x.input = t;
    // sempre un referto nuovo da leggere, che costa 3 GET
    x.miei = [{ ep: "1", url: URL_P("1"), pend: 0, dovuto: 0, arr: 0, letto: 0, parz: [] }];
    x.passi = { 1: [{ k: "ref", ep: "1", id: "R" + i, url: URL_F("R" + i) }] };
    const d = SW.decidi(x, t);
    if (d.fai) { ({ x } = SW.dopo(x, d.fai, { ok: true, req: 3 }, t, 0)); get += 3; L.push(t); }
    perOra = Math.max(perOra, x.storia.filter((s) => t - s < 3600e3).length);
    t += 15e3;
  }
  check(perOra <= 30 && get <= 3 * 30 + 3, `in 3 ore: ${get} GET, al più ${perOra} in un'ora qualsiasi`);
}

console.log(`\nsegue-vere: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
