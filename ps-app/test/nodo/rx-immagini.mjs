#!/usr/bin/env node
/*
 * «Perché non mi escono le rx da vedere, anche senza referto»: la fotocamera
 * «IMMAGINE» nella riga della richiesta (src/core/12: linkImmagine, immaginiModel),
 * la richiesta in attesa «eseguita» (16: richiesteInAttesa), il segno `imm` dello
 * stato (26: richiestePagina, statoEsami) fino al telefono (75: inAttesa, ponteStato)
 * e le parole del telefono (public/ponte/app.js: rxPronteHtml).
 * Senza browser: le funzioni VERE, lette dai frammenti, in una vm; la pagina è
 * test/nodo/rx-immagini.html (inventata), letta da un piccolo DOM fatto a mano qui
 * sotto — un parser vero, non risposte preparate. (npm run test:nodo)
 */
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { leggi } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const qui = dirname(fileURLToPath(import.meta.url));

// ------------------------------------------------------------ un DOM piccolo
// Quel che serve alle funzioni provate: querySelectorAll/querySelector con
// selettori «tag[attr="v"][attr]», liste con la virgola e «:scope > tag»;
// closest, getAttribute, value, textContent, innerHTML, tagName. Un selettore
// che non sa leggere lo dice (eccezione): mai una risposta a caso.
const VUOTI = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const deent = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (t, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] ?? t);
class Nodo {
  constructor(tag, attrs, src, padre) { this.tag = tag; this.attrs = attrs; this.figli = []; this.padre = padre; this.src = src; this.da = 0; this.a = 0; }
  get nodeType() { return this.tag ? 1 : 9; }
  get tagName() { return this.tag.toUpperCase(); }
  get parentElement() { return this.padre && this.padre.tag ? this.padre : null; }
  getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; }
  get value() { return this.getAttribute("value") ?? ""; }
  get textContent() { return this.figli.map((f) => (typeof f === "string" ? f : f.textContent)).join(""); }
  get innerHTML() { return this.src.slice(this.da, this.a); }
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
    const m = /^([a-z][a-z0-9]*)?((?:\[[a-zA-Z_-]+(?:="[^"]*")?\])*)$/.exec(x);
    if (!m) throw new Error(`il DOM finto non sa leggere il selettore «${sel}»`);
    const attrs = [...m[2].matchAll(/\[([a-zA-Z_-]+)(?:="([^"]*)")?\]/g)].map((a) => [a[1], a[2]]);
    return { scope, tag: m[1] || "", attrs };
  });
}
function combacia(el, s, base) {
  if (s.scope && el.padre !== base) return false;
  if (s.tag && el.tag !== s.tag) return false;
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
    if (!m[2]) continue;   // commento, doctype
    const tag = m[2].toLowerCase();
    if (m[1]) {   // chiusura: fino al suo apri (se non c'è, si ignora)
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
  const src = leggi(f), i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${f}: non trovato «${da.trim().slice(0, 50)}»`);
  return src.slice(i, j);
};
const PEZZI = [
  pezzo("src/core/05-utili.js", "  function param(", "  // --- windows-1252"),
  pezzo("src/core/14-storico-risultati.js", "  function istanteDa(", "  function risultatiModel("),
  pezzo("src/core/16-esiti-carrello.js", "  const shortLabel = ", "\n") + "\n",
  pezzo("src/core/12-modelli-stampa-referti.js", "  function refertiModel(", "  // Viewers often"),
  pezzo("src/core/16-esiti-carrello.js", "  function richiesteInAttesa(", "  // Da quanto aspetta"),
  pezzo("src/core/26-stato-esami-vitali.js", "  const TIPI_ESAME = ", "  // Allergie e Attenzione"),
  pezzo("src/core/26-stato-esami-vitali.js", "  function attesaTesto(", "  // «RX ADDOME"),
  pezzo("src/core/26-stato-esami-vitali.js", "  function statoEsami(", "  // «ROSSI MARIO»"),
  pezzo("src/core/75-ponte.js", "  function ponteStato(", "  // I parametri vitali che il PC"),
  pezzo("src/core/75-ponte.js", "  function inAttesa(", "  // Righe di testo al dialogo"),
].join("");
const BASE = "https://gestionale.esempio.invalid/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodio&EPISODIO_ID=900001";
function contesto(stato = null) {
  const ctx = vm.createContext({
    URL, location: { href: BASE }, STATO_VECCHIO: 30 * 60e3, ATTESA: {}, ATTESA_LAB: [60, 120],
    daConfermare: () => [], statoDi: () => stato, cuoreDi: () => null, vitPonte: () => null,
    segnaleLetto: () => "", dfAperte: () => [], statoTitolo: () => "", segLinea: () => null,   // (la riga di «Aggiorna da solo», 27: qui non serve)
  });
  vm.runInContext(PEZZI + `
    globalThis.F = { refertiModel, linkImmagine: typeof linkImmagine === "function" ? linkImmagine : null,
      immaginiModel: typeof immaginiModel === "function" ? immaginiModel : null,
      richiesteInAttesa, richiestePagina, statoEsami, inAttesa, ponteStato };`, ctx, { filename: "rx-immagini (frammenti)" });
  return ctx.F;
}
const F = contesto();
const pagina = parse(readFileSync(join(qui, "rx-immagini.html"), "utf8"));
const j = (x) => JSON.stringify(x);

console.log("\nimmaginiModel: la fotocamera della pagina, e nient'altro");
{
  check(typeof F.linkImmagine === "function" && typeof F.immaginiModel === "function", "in 12-modelli-stampa-referti.js: linkImmagine e immaginiModel");
  const im = F.immaginiModel ? F.immaginiModel(pagina, BASE) : [];
  const rx = im.find((x) => x.id === "00000001-3");
  check(!!rx && rx.url === "https://gestionale.esempio.invalid/sa4/restrict2/Sa4ViewerExtRedirect.do?ASSISTITO_ID=ESEMPIO00000002&REFERTO_SISTEMA=HL7RIS&REFERTO_ID=00000001-3",
    `il link della riga: l'indirizzo della pagina, risolto e com'è (${rx && rx.url})`);
  check(!!rx && rx.label === "RADIOGRAFIA IN REPARTO (6903); 69-36 RX TORACE 1 PROIEZIONE (6980)" && rx.when === "09/11 10:54",
    `con gli esami e l'ora della sua richiesta (${rx && `${rx.label} · ${rx.when}`})`);
  check(j(im.map((x) => x.id)) === j(["00000001-3", "00000000-7"]),
    `una per REFERTO_ID, e solo le vere: ${j(im.map((x) => x.id))}`);
  const ids = new Set(im.map((x) => x.id));
  check(!ids.has("00000002-1"), "un'altra origine: ignorata");
  check(!ids.has("00000003-1"), "un'altra pagina del gestionale (non Sa4ViewerExtRedirect.do): ignorata");
  check(!im.some((x) => !x.id), "senza REFERTO_ID, o vuoto: ignorata");
  check(!ids.has("00000005-1"), "REFERTO_SISTEMA che non è HL7RIS: ignorata");
  if (F.linkImmagine) {
    const a = (on) => parse(`<a title="IMMAGINE" onclick="${on}"></a>`).querySelector("a");
    const ok1 = "window.open('../../sa4/restrict2/Sa4ViewerExtRedirect.do?REFERTO_SISTEMA=HL7RIS&amp;REFERTO_ID=X1','HL7RIS')";
    check(!!F.linkImmagine(a(ok1), BASE) && !F.linkImmagine(a(ok1), "about:blank") && !F.linkImmagine(a(ok1), "file:///sa4pso/restrict/pagina.html"),
      "una pagina senza origine (about:blank, file:): nessun link");
    check(!F.linkImmagine(a("window.open('../../sa4/restrict2/Sa4ViewerExtRedirect.do?REFERTO_SISTEMA=HL7RIS&amp;REFERTO_SISTEMA=HL7LIS&amp;REFERTO_ID=X1','HL7RIS')"), BASE),
      "REFERTO_SISTEMA due volte: ignorata");
    check(!F.linkImmagine(a("window.open('http://gestionale.esempio.invalid/sa4/restrict2/Sa4ViewerExtRedirect.do?REFERTO_SISTEMA=HL7RIS&amp;REFERTO_ID=X1','HL7RIS')"), BASE),
      "lo stesso host in http (un'altra origine): ignorata");
    check(!F.linkImmagine(a("location.href='../../sa4/restrict2/Sa4ViewerExtRedirect.do?REFERTO_SISTEMA=HL7RIS&amp;REFERTO_ID=X1'"), BASE), "senza window.open: ignorata");
  }
}

console.log("\nrefertiModel: le righe «REFERTO» si leggono come prima");
{
  // l'uscita di refertiModel su esempi-gestionale/ PRIMA di questo lavoro (d188c9c), fissata qui
  const PRIMA = JSON.parse(readFileSync(join(qui, "rx-immagini.referti.json"), "utf8"));
  for (const f of ["paziente-1.html", "paziente-2.html"]) {
    const doc = parse(leggi(`esempi-gestionale/${f}`));
    const ora = F.refertiModel(doc, "https://gestionale.esempio.invalid/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodio&EPISODIO_ID=700001");
    check(ora.length > 0 && j(ora) === j(PRIMA[f]), `${f}: ${ora.length} referti, identici a prima`);
  }
  const qui1 = F.refertiModel(pagina, BASE);
  check(j(qui1.map((r) => r.id)) === j(["bbbb0001-0000-0000-0000-000000000001"]), "la pagina di prova: solo il referto vero, mai una fotocamera");
}

console.log("\nrichiesteInAttesa: «eseguita» solo la RX con la fotocamera");
{
  const att = F.richiesteInAttesa(pagina, BASE);
  const per = (s) => att.find((x) => x.esami.some((e) => e.includes(s)));
  check(att.length === 7, `sette richieste in attesa (la RX refertata no): ${att.length}`);
  check(per("RADIOGRAFIA IN REPARTO")?.eseguita === true && per("RADIOGRAFIA IN REPARTO")?.tipo === "rx", "la RX del torace con le immagini: eseguita");
  check(j(att.filter((x) => x.eseguita).map((x) => x.esami)) === j([["RADIOGRAFIA IN REPARTO", "RX TORACE 1 PROIEZIONE"]]),
    `nessun'altra: ${j(att.filter((x) => x.eseguita).map((x) => x.esami))}`);
  for (const s of ["RX BACINO", "RX CAVIGLIA", "RX GINOCCHIO", "RX SPALLA", "RX POLSO", "TROPONINA"]) check(per(s) && !("eseguita" in per(s)), `${s}: non eseguita`);
  // la stessa fotocamera in una richiesta di laboratorio: non è una radiologia «eseguita»
  const lab = parse(`<table><tr id="RICH"><td><img title="Laboratorio"></td><td title="0-10 EMOCROMO"><a title="IMMAGINE" onclick="window.open('../../sa4/restrict2/Sa4ViewerExtRedirect.do?REFERTO_SISTEMA=HL7RIS&amp;REFERTO_ID=X9','HL7RIS')"></a>
    <input name="DATA_ORD" value="2026-11-09 10:00:00.0"><input name="DESCRIZIONE_TITLE" value="0-10 EMOCROMO"></td></tr></table>`);
  const al = F.richiesteInAttesa(lab, BASE);
  check(al.length === 1 && al[0].tipo === "lab" && !("eseguita" in al[0]), "una fotocamera in una richiesta di laboratorio: non «eseguita»");
  // il PC lo scrive sulla riga in attesa (48-panel-esiti.js, rigaAttesa): parole, nessun bottone
  const riga = pezzo("src/core/48-panel-esiti.js", "      const rigaAttesa = ", "      // niente valori, solo referti");
  check(/x\.eseguita \? "immagini pronte · referto non ancora"/.test(riga) && !/IMMAGINE|window\.open|<button/.test(riga), "Esiti sul PC: «immagini pronte · referto non ancora» sulla riga in attesa, senza bottone");
  // senza l'indirizzo della pagina: quello della scheda (location.href)
  check(F.richiesteInAttesa(pagina).filter((x) => x.eseguita).length === 1, "senza baseUrl: si risolve contro la pagina aperta");
}

console.log("\nil telefono: `imm` sul pezzo RX, mai l'indirizzo");
{
  const righe = F.richiestePagina(pagina, BASE);
  check(j(righe.filter((r) => r.imm).map((r) => r.rid)) === j(["900012"]), `richiestePagina: imm solo sulla 900012 (${j(righe.filter((r) => r.imm).map((r) => r.rid))})`);
  const ora = Date.UTC(2026, 10, 9, 12, 0) + new Date(2026, 10, 9).getTimezoneOffset() * 60e3;   // le 12:00 «di muro»
  const s = { righe, letto: ora };
  const st = F.statoEsami(s, ora);
  check(st.esami.filter((e) => e.imm).length === 2 && st.esami.filter((e) => e.imm).every((e) => e.tipo === "img" && !e.fatto), "statoEsami: i due esami di quella richiesta, in attesa");
  const tel = contesto(s).ponteStato("E1", null, ora);
  const rx = tel.esami.find((x) => x.nome === "RX"), lab = tel.esami.find((x) => x.nome === "Lab");
  check(rx && rx.imm === 1 && rx.t, `ponteStato: RX ${rx && rx.t} con imm: 1 (${j(rx)})`);
  check(lab && !("imm" in lab), "il Lab non lo porta");
  const testo = j(tel);
  check(!/Sa4Viewer|REFERTO_ID|HL7RIS|00000001-3|https?:/.test(testo), "nel messaggio al telefono nessun indirizzo, nessun numero di referto");
  // un PC di prima: righe senza imm → niente imm
  const vecchio = { righe: righe.map(({ imm, ...r }) => r), letto: ora };
  check(!contesto(vecchio).ponteStato("E1", null, ora).esami.some((x) => "imm" in x), "righe senza imm (lette da una versione di prima): il telefono non riceve niente di nuovo");
  // refertata: niente imm, anche con la fotocamera
  check(!righe.find((r) => r.rid === "900010")?.imm && righe.find((r) => r.rid === "900010")?.fatto === "referto", "la RX refertata: fatta, niente imm");
}

console.log("\npublic/ponte/app.js: le parole del telefono");
{
  const APP = readFileSync(join(qui, "..", "..", "..", "public/ponte/app.js"), "utf8");
  const i = APP.indexOf("  function rxPronteHtml("), k = APP.indexOf("  function vistaEsiti(", i);
  check(i > 0 && k > i && /\$\{rxPronteHtml\(p\)\}/.test(APP.slice(k, APP.indexOf("\n  }\n", k))), "vistaEsiti mostra rxPronteHtml");
  // (immDi: i gettoni di «Vedi» dagli esiti — qui nessuno, come un PC che non li dà: test/nodo/rx-vedi.mjs)
  const rxPronteHtml = i > 0 ? new Function("esc", "immDi", "vediHtml", APP.slice(i, k) + "\nreturn rxPronteHtml;")((s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), () => [], () => "") : () => "x";
  const nuovo = rxPronteHtml({ stato: { esami: [{ nome: "Lab", t: "1h20", banda: "amb" }, { nome: "RX", t: "40′", banda: "amb", imm: 1 }] } });
  check(/RX<\/b> <i class="amb">40′<\/i> · immagini pronte · referto non ancora/.test(nuovo), `PC nuovo: «RX 40′ · immagini pronte · referto non ancora»`);
  check(rxPronteHtml({ stato: { esami: [{ nome: "Lab", t: "1h20", banda: "amb" }, { nome: "RX", t: "40′", banda: "amb" }] } }) === "", "PC di prima (niente imm): niente, come oggi");
  check(rxPronteHtml({ stato: { esami: [{ nome: "Lab", t: "1h20", banda: "amb", imm: 1 }] } }) === "", "imm su un altro tipo: niente");
  check(rxPronteHtml({}) === "" && rxPronteHtml({ stato: null }) === "" && rxPronteHtml({ stato: { esami: "RX" } }) === "", "senza stato, o storto: niente");
  check(!/https?:|window\.open|data-a=/.test(nuovo), "solo parole: nessun link, nessun bottone");
}

console.log(`\n${ko ? "RX-IMMAGINI: " + ko + " NON VANNO" : "RX-IMMAGINI: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
