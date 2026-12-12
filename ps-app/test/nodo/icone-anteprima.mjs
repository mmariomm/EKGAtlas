#!/usr/bin/env node
/*
 * L'anteprima sulle icone del diario (src/core/55-icone-anteprima.js), senza browser:
 *  · l'icona → la sua richiesta, sulle pagine di esempi-gestionale/ (paziente-1, paziente-2): «Visualizza Risultati»
 *    → la finestra della stessa riga (RCS_ACCESSO_ID); «REFERTO» → il referto della riga (REFERTO_ID), di laboratorio
 *    se il sistema è il LIS; le immagini, «Erogata», le stampe e l'icona del tipo: niente;
 *  · solo i valori di QUELLA richiesta (le finestre risultati-1 e risultati-2 lette dal lettore vero, parseRisultati);
 *    il referto di laboratorio ritrova i valori della sua richiesta solo per numero (RICHIESTA_ID), mai per nome e ora;
 *  · il passaggio del mouse non chiede niente: né il gestionale né i lettori (al più la copia salvata, getRef);
 *  · «⭳ Leggi» passa dai lettori di sempre (leggiPrelievo; inFila + scaricaReferto);
 *  · le colonne: N valori in vista, senza scorrere, in uno schermo dato; il riquadro accanto all'icona, mai sopra;
 *  · il passaggio: fermo 300 ms, mai attraversando, mai entro 1,5 s da un tasto; si chiude fuori, con Esc;
 *  · la Tabella esami spenta: niente montato, niente ascoltato.
 * Le funzioni VERE, lette dai frammenti, in una vm; le pagine lette da un piccolo DOM fatto qui. (npm run test:nodo)
 */
import vm from "node:vm";
import { leggi } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const j = (x) => JSON.stringify(x);
const dormi = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------ un DOM piccolo
// Selettori: «tag.classe#id[attr][attr="v"]», liste con la virgola, «:scope > …». Un selettore che non sa leggere lo dice.
const VUOTI = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const deent = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (t, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] ?? t);
class Nodo {
  constructor(tag, attrs, src, padre) { this.tag = tag; this.attrs = attrs; this.figli = []; this.padre = padre; this.src = src; this.da = 0; this.a = 0; this.rect = null; }
  get nodeType() { return this.tag ? 1 : 9; }
  get tagName() { return this.tag.toUpperCase(); }
  get isConnected() { return true; }
  getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; }
  get value() { return this.getAttribute("value") ?? ""; }
  get textContent() { return this.figli.map((f) => (typeof f === "string" ? f : f.textContent)).join(""); }
  get innerHTML() { return this.src.slice(this.da, this.a); }
  getBoundingClientRect() { const r = this.rect || { left: 0, top: 0, width: 0, height: 0 }; return { ...r, right: r.left + r.width, bottom: r.top + r.height }; }
  *discendenti() { for (const f of this.figli) if (typeof f !== "string") { yield f; yield* f.discendenti(); } }
  querySelectorAll(sel) { const p = parseSel(sel); return [...this.discendenti()].filter((el) => p.some((s) => combacia(el, s, this))); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { const p = parseSel(sel); for (let el = this; el && el.tag; el = el.padre) if (p.some((s) => combacia(el, s, null))) return el; return null; }
}
function parseSel(sel) {
  return sel.split(",").map((x) => x.trim()).map((x) => {
    let scope = false;
    const m0 = /^:scope\s*>\s*(.*)$/.exec(x);
    if (m0) { scope = true; x = m0[1]; }
    const m = /^([a-z][a-z0-9]*)?((?:\.[\w-]+|#[\w-]+)*)((?:\[[a-zA-Z_-]+(?:="[^"]*")?\])*)$/.exec(x);
    if (!m) throw new Error(`il DOM finto non sa leggere il selettore «${sel}»`);
    const classi = [...m[2].matchAll(/\.([\w-]+)/g)].map((c) => c[1]), id = (/#([\w-]+)/.exec(m[2]) || [])[1] || "";
    const attrs = [...m[3].matchAll(/\[([a-zA-Z_-]+)(?:="([^"]*)")?\]/g)].map((a) => [a[1], a[2]]);
    return { scope, tag: m[1] || "", classi, id, attrs };
  });
}
function combacia(el, s, base) {
  if (s.scope && el.padre !== base) return false;
  if (s.tag && el.tag !== s.tag) return false;
  if (s.id && el.getAttribute("id") !== s.id) return false;
  const cl = String(el.getAttribute("class") || "").split(/\s+/);
  if (!s.classi.every((c) => cl.includes(c))) return false;
  return s.attrs.every(([n, v]) => (v === undefined ? el.getAttribute(n) !== null : el.getAttribute(n) === v));
}
function parse(html) {
  const doc = new Nodo("", {}, html, null);
  let cur = doc;
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/gi;
  let last = 0, m;
  while ((m = re.exec(html))) {
    if (m.index > last) cur.figli.push(deent(html.slice(last, m.index)));
    last = re.lastIndex;
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      let x = cur;
      while (x && x.tag && x.tag !== tag) x = x.padre;
      if (x && x.tag) { x.a = m.index; cur = x.padre; }
      continue;
    }
    const attrs = {};
    for (const a of m[3].matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = deent(a[2] ?? a[3] ?? a[4] ?? "");
    const el = new Nodo(tag, attrs, html, cur);
    el.da = re.lastIndex;
    cur.figli.push(el);
    if (tag === "script" || tag === "style") {
      const fine = html.toLowerCase().indexOf(`</${tag}`, re.lastIndex);
      const f = fine < 0 ? html.length : fine;
      el.figli.push(html.slice(re.lastIndex, f)); el.a = f;
      re.lastIndex = last = html.indexOf(">", f) + 1 || html.length;
      continue;
    }
    if (!VUOTI.has(tag) && !m[4]) cur = el;
  }
  return doc;
}

// ------------------------------------------------------------ il codice vero
const pezzo = (f, da, a) => {
  const src = leggi(f), i = src.indexOf(da), k = src.indexOf(a, i + 1);
  if (i < 0 || k < 0) throw new Error(`${f}: non trovato «${da.trim().slice(0, 50)}»`);
  return src.slice(i, k);
};
const ICONE = leggi("src/core/55-icone-anteprima.js").replace(/^(?:\/\/@[^\n]*\n)+/, "");
const PEZZI = [
  pezzo("src/core/05-utili.js", "  const esc = ", "\n") + "\n",
  pezzo("src/core/05-utili.js", "  class StopError", "  // Una pagina a cui"),
  pezzo("src/core/05-utili.js", "  function param(", "  // --- windows-1252"),
  pezzo("src/core/14-storico-risultati.js", "  function istanteDa(", "  // Perché un prelievo non è diventato"),
  pezzo("src/core/14-storico-risultati.js", "  function outOfRange(", "  // One chronological list"),
  pezzo("src/core/12-modelli-stampa-referti.js", "  function refertiModel(", "  // ------------------------------------------------------------ IMMAGINI MODEL"),
  pezzo("src/core/16-esiti-carrello.js", "  function refertoTipo(", "  // Quali sistemi di referti"),
  pezzo("src/core/16-esiti-carrello.js", "  const hhmm = ", "\n") + "\n",
  pezzo("src/core/16-esiti-carrello.js", "  const shortLabel = ", "\n") + "\n",
  ICONE,
].join("");
const NOMI = ["icoRichiesta", "icoValori", "icoRighe", "icoColonne", "icoPosto", "icoPostoLab", "icoPostoPagina", "icoSpazi", "icoPuoAprire", "icoModello", "icoLeggi",
  "iconeEsami", "icoChiudi", "risultatiModel", "refertiModel", "parseRisultati", "richiestaDellaRiga", "outOfRange"];

// una memoria come magazzino() (20): get, set, keys
function memoria() {
  const m = new Map();
  return { m, get: (k, d) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => { m.set(k, JSON.stringify(v)); return true; }, keys: (p) => [...m.keys()].filter((k) => k.startsWith(p)) };
}
// un elemento della pagina che fa finta: quanto basta all'ospite (stile, classi, ombra, posizione)
function finto(conta, tag = "div") {
  const el = {
    tag, style: { cssText: "", setProperty() {} }, classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, attrs: {}, figli: [], isConnected: false, _html: "", scrollHeight: 120,
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; },
    attachShadow() { this.ombra = finto(conta, "#ombra"); this.ombra.host = this; return this.ombra; },
    addEventListener() {}, querySelector() { return finto(conta); }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, right: 360, bottom: 140, width: 360, height: 140 }; },
    insertAdjacentHTML() {}, appendChild(c) { c.isConnected = true; this.figli.push(c); conta.montati.push(c); return c; },
    remove() { this.isConnected = false; conta.tolti++; },
    set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html; },
  };
  return el;
}
const BASE = "https://gestionale.esempio.invalid/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=700003";
const EP = "700003";
function contesto({ acceso = true } = {}) {
  const conta = { chieste: [], ascolta: {}, creati: 0, montati: [], tolti: 0, fetch: 0 };
  const tab = memoria(), sto = memoria();
  const stato = { acceso };
  const ctx = vm.createContext({
    URL, Date, Math, JSON, Promise, Set, Map, setTimeout, clearTimeout, performance, console, Uint8Array, ArrayBuffer,
    location: { href: BASE }, innerWidth: 1366, innerHeight: 768, devicePixelRatio: 1,
    tabStore: tab, store: sto, NS: "psassist:", TAB_ON: "tabEsami.v1", COLORS: "",
    tabellaAccesa: () => stato.acceso, tabellaPossibile: () => true, extPersa: () => false,
    TIPO_BREVE: (e) => (refTipo(e) === "lab" ? "LAB" : /ECG|ELETTROCARDIO/.test(e.label) ? "ECG" : "DOC"),
    now: () => "12:00:00", GRAVE_ALTRO: "Errore grave: questo PDF è di un altro paziente — non mostrato",
    ask: async (m) => { conta.chieste.push(m.t); return m.t === "getRef" ? { ok: true, data: "JVBERi0=" } : { ok: false }; },
    fetchDoc: async () => { conta.fetch++; throw new Error("niente rete nelle prove"); }, fetchPdf: async () => { conta.fetch++; throw new Error("niente rete nelle prove"); },
    pdfjsPronto: async () => null, bufDaB64: () => new ArrayBuffer(4), motoreAltrove: () => false, chiTieneMotore: () => "un ordine",
    addEventListener: (t, f) => { (conta.ascolta[t] = conta.ascolta[t] || []).push(f); },
    window: { addEventListener: (t, f) => { (conta.ascolta["w:" + t] = conta.ascolta["w:" + t] || []).push(f); } },
    document: { createElement: (t) => { conta.creati++; return finto(conta, t); }, documentElement: null },
  });
  ctx.document.documentElement = finto(conta, "html");
  ctx.document.documentElement.addEventListener = (t, f) => { (conta.ascolta["html:" + t] = conta.ascolta["html:" + t] || []).push(f); };
  vm.runInContext(`(function () {\n${PEZZI}\nglobalThis.F = { ${NOMI.join(", ")}, ica: () => ICA, punto: icoPunto, salvati: icoSalvati };\n})();`, ctx, { filename: "icone-anteprima (frammenti)" });
  const refTipo = ctx.F.refertoTipo || ((e) => (/LIS/.test(e.sistema || "") ? "lab" : "altro"));
  return { F: ctx.F, conta, tab, stato, ctx };
}
// gli esiti della pagina, come esitiModel (16): i prelievi e i referti
const esitiDi = (F, doc) => [
  ...F.risultatiModel(doc, BASE).map((r) => ({ ...r, kind: "valori", label: r.exams.join(", ") })),
  ...F.refertiModel(doc, BASE).map((r) => ({ ...r, kind: "referto" })),
];
// un pannello finto: le sue memorie vere (tabStore), i suoi lettori spiati
function pannello(C, doc, { leggiRighe = [] } = {}) {
  const { F, tab } = C, chiamate = [];
  const p = {
    episodeId: EP, esiti: esitiDi(F, doc), refCache: {}, refBusy: {}, rottiTab: new Set(), refCoda: new Set(), _refreshAll: null, chiamate,
    risKey: (id) => `ris.${EP}.${id}`, vistoKey: (id) => `visto.${EP}.${id}`, txtKey: (id) => `reftxt.${EP}.${id}`,
    testoDi(e) { const t = tab.get(this.txtKey(e.id), null); return t && t.righe ? { stato: "testo", righe: t.righe, verificato: true } : t && t.altro ? { stato: "altro" } : null; },
    async leggiPrelievo(e) { chiamate.push(["leggiPrelievo", e.id]); tab.set(this.risKey(e.id), { ts: Date.now(), rows: leggiRighe, meta: { id: e.id, rid: e.rid } }); return leggiRighe; },
    async inFila(e, fn) { chiamate.push(["inFila", e.id]); return fn(); },
    async scaricaReferto(e) { chiamate.push(["scaricaReferto", e.id]); this.refCache = { ...this.refCache, [e.id]: 4 }; return { buf: new ArrayBuffer(4), salvato: true }; },
    async leggiTesto(e) { chiamate.push(["leggiTesto", e.id]); tab.set(this.txtKey(e.id), { ts: Date.now(), soloId: true }); return { soloId: true }; },
    async refreshRefCache() { chiamate.push(["refreshRefCache"]); },
    refertoRotto(e) { chiamate.push(["refertoRotto", e.id]); }, log() {}, render() { F.iconeEsami(this); },
  };
  return p;
}

const P1 = parse(leggi("esempi-gestionale/paziente-1.html")), P2 = parse(leggi("esempi-gestionale/paziente-2.html"));
const R1 = parse(leggi("esempi-gestionale/risultati-1.html")), R2 = parse(leggi("esempi-gestionale/risultati-2.html"));
const ancore = (doc, titolo) => doc.querySelectorAll(`a[title="${titolo}"]`);

console.log("l'icona → la sua richiesta (esempi-gestionale/paziente-1, paziente-2)");
{
  const { F } = contesto();
  // «Visualizza Risultati»: la finestra della stessa riga, una per una
  const ris = ancore(P2, "Visualizza Risultati");
  const accessi = F.risultatiModel(P2, BASE).map((r) => r.id);
  const mappa = ris.map((a) => F.icoRichiesta(a.querySelector("img") || a, BASE));
  check(ris.length === 6 && mappa.every((d) => d && d.tipo === "lab" && d.via === "risultati"), `paziente-2: le 6 icone «Visualizza Risultati» sono richieste di laboratorio (${mappa.filter(Boolean).length})`);
  check(j(mappa.map((d) => d && d.accesso)) === j(ris.map((a) => /RCS_ACCESSO_ID=(\d+)/.exec(a.getAttribute("onclick"))[1])) && mappa.every((d) => accessi.includes(d.accesso)),
    `ognuna la SUA finestra (RCS_ACCESSO_ID della sua riga): ${mappa.map((d) => d && d.accesso).join(", ")}`);
  check(mappa.every((d) => /^\d+\.1$/.test(d.rid)), `col numero della sua richiesta (RICHIESTA_ID.PROG della riga): ${mappa.map((d) => d.rid).join(", ")}`);
  const d0 = mappa[0];
  check(d0.esami.length === 1 && /EMOCROMOCITOMETRICO/.test(d0.esami[0]), `e i suoi esami (${d0.esami.join(", ")})`);
  // risultatiModel: il numero della richiesta, letto dalla riga, viaggia col prelievo (risMeta lo tiene)
  check(F.risultatiModel(P2, BASE).every((r) => /^\d+\.1$/.test(r.rid)), "risultatiModel: ogni prelievo col numero della sua richiesta (rid)");
  check(/rid: e\.rid \|\| ""/.test(pezzo("src/core/14-storico-risultati.js", "  const risMeta = ", "\n")), "risMeta tiene il rid nella memoria del prelievo");
  // «REFERTO»: il referto della riga
  for (const [nome, doc] of [["paziente-1", P1], ["paziente-2", P2]]) {
    const refs = F.refertiModel(doc, BASE);
    const ds = ancore(doc, "REFERTO").map((a) => F.icoRichiesta(a.querySelector("img") || a, BASE));
    check(ds.length === refs.length && ds.every((d) => d && d.via === "referto" && refs.some((r) => "ref:" + r.id === d.chiave)),
      `${nome}: ogni icona del referto → il referto della sua riga (${ds.length} su ${refs.length})`);
    const lab = ds.filter((d) => d.tipo === "lab").map((d) => refs.find((r) => "ref:" + r.id === d.chiave));
    const altri = ds.filter((d) => d.tipo === "referto").map((d) => refs.find((r) => "ref:" + r.id === d.chiave));
    check(lab.length > 0 && lab.every((r) => /LIS/.test(r.sistema)), `${nome}: di laboratorio i referti del LIS (${lab.length})`);
    check(altri.length > 0 && altri.every((r) => !/LIS/.test(r.sistema)), `${nome}: radiologia, consulenze ed ECG come pagine (${altri.map((r) => r.sistema).join(", ")})`);
  }
  // niente: le immagini, «Erogata», le stampe, l'icona del tipo
  const img = (doc, src) => doc.querySelectorAll("img").filter((x) => String(x.getAttribute("src") || "").startsWith("icona:" + src));
  for (const s of ["foto.png", "erogata.gif", "to_report", "laboratorio.png", "radiologia.png", "consulenza.png", "etichette.gif"]) {
    const xs = [...img(P1, s), ...img(P2, s)];
    check(xs.length > 0 && xs.every((x) => F.icoRichiesta(x, BASE) === null), `${s}: nessuna anteprima (${xs.length} icone)`);
  }
}

// i valori delle due finestre di esempio, letti dal lettore vero
const { F: F0 } = contesto();
const righe1 = F0.parseRisultati(R1).rows, righe2 = F0.parseRisultati(R2).rows;
const ACC1 = "20260010000001", ACC2 = "20260010000002";

console.log("\nsolo i valori di QUELLA richiesta");
{
  const C = contesto(), { F, tab } = C;
  const p = pannello(C, P2);
  const rid = (acc) => F.risultatiModel(P2, BASE).find((r) => r.id === acc).rid;
  tab.set(`ris.${EP}.${ACC1}`, { ts: Date.now() - 5 * 60e3, rows: righe1, meta: { id: ACC1, rid: rid(ACC1) } });
  tab.set(`ris.${EP}.${ACC2}`, { ts: Date.now(), rows: righe2, meta: { id: ACC2, rid: rid(ACC2) } });
  const a1 = ancore(P2, "Visualizza Risultati").find((a) => a.getAttribute("onclick").includes(ACC1));
  const a2 = ancore(P2, "Visualizza Risultati").find((a) => a.getAttribute("onclick").includes(ACC2));
  const m1 = F.icoModello(p, F.icoRichiesta(a1, BASE)), m2 = F.icoModello(p, F.icoRichiesta(a2, BASE));
  check(m1.vista === "lab" && m1.righe.length === righe1.length && righe1.length > 10, `la prima: le sue ${m1.righe.length} righe (risultati-1)`);
  check(m2.vista === "lab" && m2.righe.length === righe2.length, `la seconda: le sue ${m2.righe.length} righe (risultati-2)`);
  const nomi1 = new Set(righe1.map((r) => r.nome.replace(/\s+/g, " ").trim())), solo2 = righe2.map((r) => r.nome.replace(/\s+/g, " ").trim()).filter((n) => !nomi1.has(n));
  check(solo2.length > 0 && !m1.righe.some((r) => solo2.includes(r.nome)), `nessun valore dell'altra richiesta (${solo2.slice(0, 3).join(", ")}…)`);
  check(j(m1.righe.map((r) => r.v)) === j(righe1.filter((r) => String(r.valore).trim()).map((r) => String(r.valore).trim())), "valori com'erano letti, nello stesso ordine");
  const fuori = m1.righe.filter((r) => r.stato);
  check(fuori.length > 0 && fuori.every((r) => F.outOfRange(r.v, r.range) === r.stato), `fuori norma come la Tabella (outOfRange): ${fuori.map((r) => `${r.nome} ${r.v}${r.stato < 0 ? "↓" : "↑"}`).slice(0, 3).join(" · ")}`);
  check(typeof m1.letto === "number" && m1.letto > 0, "«letti alle»: l'ora della lettura di quella finestra");
  // una finestra non letta: «Non ancora letto», anche se l'altra c'è
  const a3 = ancore(P2, "Visualizza Risultati").find((a) => a.getAttribute("onclick").includes("20260010000101"));
  const m3 = F.icoModello(p, F.icoRichiesta(a3, BASE));
  check(m3.vista === "manca" && m3.cosa === "valori", "una finestra non letta: «Non ancora letto» (mai i valori di un'altra)");
  // il referto di laboratorio: i valori della sua richiesta solo per numero
  const riga = (rid, sis = "HL7LIS", id = "cccc0001") => parse(`<table><tr id="RICH"><td><a onclick="window.open('/sa4rcs/restrict/RcsSession.do?RICHIESTA_ID=${rid}&amp;RICHIESTA_PROG=1','x')"><img title="Laboratorio"></a></td>
    <td title="0-320 EMOCROMOCITOMETRICO URGENTE (POCT1502)"><a title="REFERTO" onclick="window.open('../../sa4/restrict2/Sa4ViewerExtRedirect.do?REFERTO_SISTEMA=${sis}&amp;REFERTO_ID=${id}','${sis}')"><img src="icona:referto.gif"></a>
    <input name="DATA_ORD" value="2026-12-12 10:42:00.0"><input name="DESCRIZIONE_TITLE" value="0-320 EMOCROMOCITOMETRICO URGENTE (POCT1502)"></td></tr></table>`);
  const docL = riga(rid(ACC1).split(".")[0]);
  const pL = pannello(C, docL);
  const dL = F.icoRichiesta(docL.querySelector('a[title="REFERTO"]'), BASE);
  const mL = F.icoModello(pL, dL);
  check(dL.tipo === "lab" && mL.vista === "lab" && mL.righe.length === righe1.length, "il referto LIS della stessa richiesta (RICHIESTA_ID): i valori letti dalla sua finestra Risultati");
  const docX = riga("990099");
  const mX = F.icoModello(pannello(C, docX), F.icoRichiesta(docX.querySelector('a[title="REFERTO"]'), BASE));
  check(mX.vista === "manca" && mX.cosa === "referto lab", "un'altra richiesta, alla stessa ora e con lo stesso esame: niente valori (mai per nome e ora)");
}

console.log("\nil passaggio non chiede niente");
async function apri(C, p, a, { dt = 200 } = {}) {
  const { F, conta } = C, P = F.punto;
  const muovi = (target, x, y, t) => conta.ascolta.mousemove.forEach((f) => f({ target, clientX: x, clientY: y, timeStamp: t, buttons: 0, composedPath: () => [target] }));
  const r = a.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  P.tasto = 0;
  const t0 = performance.now();
  muovi(P2, 10, 10, t0); muovi(P2, 30, 30, t0 + 20);   // un movimento vero, fuori
  muovi(a, cx, cy, t0 + 20 + dt);                       // sull'icona, lento
  await dormi(380);
}
const tocca = (C, a) => { const r = a.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; };
{
  const C = contesto(), { F, conta, tab } = C;
  const p = pannello(C, P2);
  F.iconeEsami(p);
  tab.set(`ris.${EP}.${ACC1}`, { ts: Date.now(), rows: righe1, meta: { id: ACC1 } });
  const a1 = ancore(P2, "Visualizza Risultati").find((a) => a.getAttribute("onclick").includes(ACC1));
  a1.rect = { left: 520, top: 300, width: 18, height: 18 };
  await apri(C, p, a1);
  const x = F.ica();
  check(!!x && x.chiave === "ris:" + ACC1, "fermo 300 ms sull'icona: il riquadro si apre, per QUELLA richiesta");
  check(conta.chieste.length === 0 && conta.fetch === 0 && p.chiamate.length === 0, `con i valori in memoria: nessuna domanda, nessuna lettura (${j(conta.chieste)} ${j(p.chiamate)})`);
  const pos = x.posto, r = a1.getBoundingClientRect();
  check(!!pos && (pos.left >= r.right + 1 || pos.left + pos.w <= r.left - 1), `accanto all'icona, mai sopra (${pos && pos.lato}, ${pos && pos.left}…${pos && pos.left + pos.w} contro ${r.left}…${r.right})`);
  check(conta.montati.length === 1 && conta.montati[0].attrs["data-psassist"] === "icone" && conta.montati[0].id === "psassist-icone", "un ospite solo, #psassist-icone, appeso a <html> (mai in un <form>)");
  // un'icona senza dati: «Non ancora letto», e nessuna lettura
  const a3 = ancore(P2, "Visualizza Risultati").find((a) => a.getAttribute("onclick").includes("20260010000101"));
  a3.rect = { left: 520, top: 360, width: 18, height: 18 };
  await apri(C, p, a3);
  check(F.ica() && F.ica().chiave === "ris:20260010000101" && F.icoModello(p, F.ica().d).vista === "manca", "un'altra icona: si apre la sua, «Non ancora letto»");
  check(conta.tolti >= 1, "e il riquadro di prima si chiude");
  check(conta.chieste.length === 0 && conta.fetch === 0 && p.chiamate.length === 0, "nessuna lettura al passaggio, anche senza dati");
  // un referto salvato: la copia di questo PC (getRef), e nient'altro
  const refs = ancore(P2, "REFERTO"), ar = refs.find((a) => /HL7RIS/.test(a.getAttribute("onclick")));
  const idR = /REFERTO_ID=([^&']+)/.exec(ar.getAttribute("onclick"))[1];
  p.refCache = { [idR]: 1000 };
  tab.set(p.txtKey(idR), { ts: Date.now(), righe: ["RX ADDOME", "Non livelli idroaerei."] });
  ar.rect = { left: 520, top: 420, width: 18, height: 18 };
  await apri(C, p, ar);
  await dormi(30);
  check(F.ica() && F.ica().chiave === "ref:" + idR, "il referto RX salvato: la sua pagina");
  check(j(conta.chieste) === j(["getRef"]) && conta.fetch === 0 && p.chiamate.length === 0, `solo la copia salvata su questo PC (getRef), nessuna lettura (${j(conta.chieste)} ${j(p.chiamate)})`);
  check(F.ica().posto && F.ica().posto.top === 8 && F.ica().posto.h === 768 - 16, `a tutta altezza: 8 px sopra e sotto (${F.ica().posto.top}, ${F.ica().posto.h})`);
  // Esc chiude
  conta.ascolta.keydown.forEach((f) => f({ key: "Escape" }));
  check(F.ica() === null, "Esc: chiuso");
  // fuori: si chiude dopo 250 ms
  await apri(C, p, a1);
  const { cx, cy } = tocca(C, a1);
  conta.ascolta.mousemove.forEach((f) => f({ target: P2, clientX: cx, clientY: cy + 200, timeStamp: performance.now(), buttons: 0, composedPath: () => [P2] }));
  await dormi(120);
  check(!!F.ica(), "fuori da 120 ms: ancora aperto");
  await dormi(220);
  check(F.ica() === null, "fuori da 250 ms: chiuso");
}

console.log("\nfermo, non di passaggio; mai subito dopo un tasto");
{
  const C = contesto(), { F, conta } = C;
  const p = pannello(C, P2);
  F.iconeEsami(p);
  const a1 = ancore(P2, "Visualizza Risultati")[0];
  a1.rect = { left: 520, top: 300, width: 18, height: 18 };
  const { cx, cy } = tocca(C, a1);
  const muovi = (target, x, y, t) => conta.ascolta.mousemove.forEach((f) => f({ target, clientX: x, clientY: y, timeStamp: t, buttons: 0, composedPath: () => [target] }));
  const t0 = performance.now();
  muovi(P2, 10, 10, t0); muovi(P2, 40, 40, t0 + 10);
  muovi(a1, cx, cy, t0 + 20); muovi(P2, cx + 60, cy, t0 + 60);   // attraversa l'icona
  await dormi(380);
  check(F.ica() === null && conta.montati.length === 0, "il puntatore che attraversa l'icona: niente");
  conta.ascolta.keydown.forEach((f) => f({ key: "a" }));
  const t1 = performance.now();
  muovi(P2, cx - 30, cy, t1); muovi(a1, cx, cy, t1 + 200);
  await dormi(380);
  check(F.ica() === null && conta.montati.length === 0, "fermo sull'icona entro 1,5 s da un tasto: niente");
  check(F.icoPuoAprire({ vero: true, tasto: Date.now() - 1600 }) && !F.icoPuoAprire({ vero: true, tasto: Date.now() - 1000 }) && !F.icoPuoAprire({ vero: false })
    && !F.icoPuoAprire({ vero: true, tasti: 1 }), "icoPuoAprire: un movimento vero, nessun tasto da 1,5 s, nessun bottone premuto");
  // dopo uno scorrimento della pagina serve di nuovo un movimento vero
  conta.ascolta.scroll.forEach((f) => f({ composedPath: () => [P2] }));
  check(F.punto.vero === false, "uno scorrimento: si riparte da capo (e un riquadro aperto si chiude)");
}

console.log("\n«⭳ Leggi»: i lettori di sempre, per QUELLA voce");
{
  const C = contesto(), { F, conta, tab } = C;
  const p = pannello(C, P2, { leggiRighe: righe1 });
  F.iconeEsami(p);
  const a1 = ancore(P2, "Visualizza Risultati").find((a) => a.getAttribute("onclick").includes(ACC1));
  a1.rect = { left: 520, top: 300, width: 18, height: 18 };
  await apri(C, p, a1);
  check(F.icoModello(p, F.ica().d).vista === "manca", "non letta: «Non ancora letto»");
  await F.icoLeggi(p, F.ica().d);
  check(j(p.chiamate) === j([["leggiPrelievo", ACC1]]), `«⭳ Leggi»: leggiPrelievo della SUA finestra, una volta (${j(p.chiamate)})`);
  check(F.icoModello(p, F.ica().d).vista === "lab" && p.refBusy[ACC1] === false, "e poi i suoi valori, nello stesso riquadro");
  check(conta.fetch === 0, "(la lettura vera è del pannello: fetchDoc dentro leggiPrelievo, col suo cancelloMotore)");
  // un referto non salvato: inFila + scaricaReferto, poi l'identità (leggiTesto)
  const ar = ancore(P2, "REFERTO").find((a) => /HL7AM/.test(a.getAttribute("onclick")));
  const idR = /REFERTO_ID=([^&']+)/.exec(ar.getAttribute("onclick"))[1];
  ar.rect = { left: 520, top: 420, width: 18, height: 18 };
  p.chiamate.length = 0;
  await apri(C, p, ar);
  check(F.ica() && F.icoModello(p, F.ica().d).vista === "manca" && p.chiamate.length === 0, "il referto non salvato: «Non ancora letto», niente letto");
  await F.icoLeggi(p, F.ica().d);
  check(j(p.chiamate.slice(0, 3)) === j([["inFila", idR], ["scaricaReferto", idR], ["leggiTesto", idR]]), `«⭳ Leggi»: la fila dei referti, scaricaReferto, poi di chi è (${j(p.chiamate.slice(0, 3))})`);
  check(F.icoModello(p, F.ica().d).vista === "pdf", "e poi la sua pagina");
  // il codice: nessuna lettura fuori da icoLeggi
  const corpo = ICONE.slice(ICONE.indexOf("  // ---- il resto"));
  const fuoriDaLeggi = corpo.replace(/async function icoLeggi[\s\S]*?\n  \}\n/, "");
  check(!/fetchDoc|fetchPdf|leggiPrelievo|scaricaReferto|inFila|caricaValori|caricaReferti|apriRefertoSotto|cacheRef/.test(fuoriDaLeggi),
    "nel frammento, solo icoLeggi chiama un lettore; il resto chiede al più la copia salvata (getRef)");
}

console.log("\nle colonne: tutto in vista, senza scorrere");
{
  const { F } = contesto();
  const icona0 = { left: 520, top: 300, right: 538, bottom: 318, width: 18, height: 18 };
  const lontana = { left: 200, top: 300, right: 218, bottom: 318, width: 18, height: 18 };
  for (const [vw, vh, icona, ns] of [[1366, 768, icona0, [1, 12, 25, 40, 60]], [1366, 768, lontana, [90]], [1920, 1080, icona0, [1, 12, 25, 40, 60, 90, 120]]]) {
    for (const n of ns) {
      const { colonne: c, posto: p } = F.icoPostoLab({ icona, n, vw, vh });
      const spazio = F.icoSpazi(icona, vw)[p.lato];
      check(!c.scorre && c.cols * c.righe >= n && p.w <= spazio && p.h <= vh - 16 && p.h >= c.h - 0.5 && p.top >= 8 && p.top + p.h <= vh - 8
        && (p.left >= icona.right || p.left + p.w <= icona.left),
        `${vw}×${vh}, icona a x=${icona.left}, ${n} valori: ${c.cols} ${c.cols === 1 ? "colonna" : "colonne"} × ${c.righe}${c.piccolo ? " (più piccoli)" : ""}, ${p.w}×${p.h} a ${p.lato}`);
    }
  }
  const icona = icona0;
  const c25 = F.icoColonne({ n: 25, largo: 800, alto: 752 });
  check(c25.cols === 2 && c25.righe === 13 && !c25.piccolo, "25 valori a 1366×768: due colonne da 13, scrittura normale");
  const stretto = F.icoColonne({ n: 50, largo: 760, alto: 600 });
  check(!stretto.scorre && stretto.piccolo, `50 valori in 760×600: il passo più piccolo, senza scorrere (${stretto.cols}×${stretto.righe})`);
  const troppi = F.icoColonne({ n: 400, largo: 700, alto: 500 });
  check(troppi.scorre && troppi.w <= 700 && troppi.h === 500, `400 valori in 700×500: solo alla fine scorre (${troppi.cols} colonne)`);
  // icona vicino al bordo destro: a sinistra
  const destra = { left: 1300, top: 300, right: 1318, bottom: 318, width: 18, height: 18 };
  const { posto: pd } = F.icoPostoLab({ icona: destra, n: 25, vw: 1366, vh: 768 });
  check(pd.lato === "sinistra" && pd.left + pd.w <= destra.left, "icona vicino al bordo destro: il riquadro a sinistra");
  // la pagina: tutta l'altezza, la larghezza dal formato
  const pg = F.icoPostoPagina({ icona, ratio: 210 / 297, testa: 34, vw: 1366, vh: 768 });
  check(pg.top === 8 && pg.h === 752 && Math.abs(pg.w - Math.round((752 - 34) * 210 / 297) - 2) <= 1, `la pagina: 8 px sopra e sotto, larga quanto il formato (${pg.w}×${pg.h})`);
}

console.log("\nla Tabella esami spenta: niente");
{
  const C = contesto({ acceso: false }), { F, conta, stato } = C;
  const p = pannello(C, P2);
  F.iconeEsami(p);
  check(!conta.ascolta.mousemove && conta.creati === 0 && conta.montati.length === 0, "spenta: nessun ascolto, niente nella pagina");
  stato.acceso = true;
  F.iconeEsami(p);
  const a1 = ancore(P2, "Visualizza Risultati")[0];
  a1.rect = { left: 520, top: 300, width: 18, height: 18 };
  await apri(C, p, a1);
  check(!!F.ica(), "accesa: il passaggio apre");
  stato.acceso = false;
  F.iconeEsami(p);
  check(F.ica() === null && conta.montati.every((h) => !h.isConnected), "spenta di nuovo: il riquadro se ne va subito");
  const prima = conta.creati;
  await apri(C, p, a1);
  check(F.ica() === null && conta.creati === prima, "e il passaggio non apre più niente");
}

console.log(`\nicone-anteprima: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
