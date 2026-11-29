#!/usr/bin/env node
/*
 * «I farmaci non me li fa aggiungere»: la voce della tendina della pagina Terapia
 * mostra item.label, e scelta mette nel campo item.value. Il preferito impara il
 * campo (DESCRIZIONE della riga confermata); se la scritta della voce dice di più
 * (una forma, una marca, un AIC), «la voce con la stessa scritta» non c'è mai.
 * Qui, con le funzioni VERE di src/core/85-terapia.js in una vm e una pagina finta
 * (la riga nuova, una tendina come jQuery UI con label ≠ value):
 *  - la scelta del medico (il SUO clic, il suo Invio) si impara: scritta della voce,
 *    quello che aveva scritto, campo e CODICE; alla Conferma il preferito li tiene;
 *  - riempire: cerca con quello che aveva scritto, sceglie la voce con quella
 *    scritta, e il campo e il CODICE devono tornare;
 *  - un preferito di prima (senza scritta): la sola voce che è il farmaco o
 *    comincia col farmaco e un separatore; due → le sceglie il medico;
 *  - un CODICE diverso dopo la scelta: si ferma, la riga resta com'è;
 *  - il medico che scrive nella pagina ferma tutto;
 *  - nel registro degli errori solo numeri. (npm run test:nodo)
 */
import vm from "node:vm";
import { leggi } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const SRC = leggi("src/core/85-terapia.js").replace(/^\/\/@.*$/gm, "");

// ---------------------------------------------------------------- un DOM piccolo
// (solo quello che 85-terapia.js usa: id, name, classi, attributi, discendenti, eventi in cattura e in bolla)
function semplice(sel) {
  const m = /^([a-z]+)?((?:[#.][\w-]+|\[[\w-]+(?:\^?="[^"]*")?\])*)$/i.exec(sel.trim());
  if (!m) throw new Error("selettore non previsto: " + sel);
  const parti = [...m[2].matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:(\^?)="([^"]*)")?\]/g)];
  return (el) => (!m[1] || el.tagName === m[1].toUpperCase()) && parti.every(([, id, cl, at, ini, v]) =>
    id ? el.id === id : cl ? el.classList.contains(cl) : v == null ? el.getAttribute(at) != null
      : ini ? String(el.getAttribute(at) ?? "").startsWith(v) : el.getAttribute(at) === v);
}
function corrisponde(el, sel) {
  return sel.split(",").some((s) => {
    const catena = s.trim().split(/\s+/).map(semplice);
    if (!catena.at(-1)(el)) return false;
    let k = catena.length - 2;
    for (let p = el.parent; p && k >= 0; p = p.parent) if (catena[k](p)) k--;
    return k < 0;
  });
}
class Classi {
  constructor(el) { this.el = el; this.s = new Set(); }
  contains(c) { return this.s.has(c); }
  add(...c) { const v = this.el.className; c.forEach((x) => this.s.add(x)); this.el.notifica(v); }
  remove(...c) { const v = this.el.className; c.forEach((x) => this.s.delete(x)); this.el.notifica(v); }
}
class El {
  constructor(tag, a = {}) {
    this.tagName = tag.toUpperCase(); this.children = []; this.parent = null; this.attr = {}; this.ascolta = [];
    this.classList = new Classi(this); this.style = { display: "" }; this.osservatori = [];
    this.value = ""; this.defaultValue = ""; this.checked = false; this.defaultChecked = false; this.maxLength = -1; this._testo = "";
    for (const [k, v] of Object.entries(a)) {
      if (k === "class") v.split(/\s+/).filter(Boolean).forEach((c) => this.classList.s.add(c));
      else if (k === "value") { this.value = v; this.defaultValue = v; }
      else if (["id", "name", "type"].includes(k)) this[k] = v;
      else this.attr[k] = v;
    }
    if (this.tagName === "INPUT" && !this.type) this.type = "text";
  }
  get className() { return [...this.classList.s].join(" "); }
  notifica(vecchio) { if (vecchio !== this.className) for (const o of this.osservatori) o.cb([{ oldValue: vecchio }]); }
  getAttribute(k) { return k === "id" ? this.id ?? null : k === "name" ? this.name ?? null : k === "class" ? this.className : this.attr[k] ?? null; }
  append(...l) { for (const c of l) { c.parent = this; this.children.push(c); } return this; }
  svuota() { this.children = []; }
  *tutti() { for (const c of this.children) { yield c; yield* c.tutti(); } }
  querySelectorAll(sel) { return [...this.tutti()].filter((e) => corrisponde(e, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  matches(sel) { return corrisponde(this, sel); }
  closest(sel) { for (let e = this; e; e = e.parent) if (e.matches && corrisponde(e, sel)) return e; return null; }
  get firstElementChild() { return this.children[0] || null; }
  get textContent() { return this._testo + this.children.map((c) => c.textContent).join(""); }
  set textContent(t) { this._testo = t; this.children = []; }
  get elements() { return [...this.tutti()].filter((e) => ["INPUT", "SELECT", "TEXTAREA"].includes(e.tagName)); }
  getClientRects() { for (let e = this; e; e = e.parent) if (e.style.display === "none") return []; return [{}]; }
  addEventListener(t, f, cattura = false) { this.ascolta.push({ t, f, cattura: !!cattura }); }
  focus() {}
  click() { if (this.type === "checkbox") this.checked = !this.checked; }
  dispatchEvent(ev) {
    ev.target = this;
    const giu = []; for (let e = this; e; e = e.parent) giu.unshift(e);
    for (const e of giu) for (const a of e.ascolta) if (a.cattura && a.t === ev.type) a.f(ev);
    for (const e of [...giu].reverse()) { for (const a of e.ascolta) if (!a.cattura && a.t === ev.type && (e === this || ev.bubbles)) a.f(ev); }
    return true;
  }
}
const evento = (Tipo) => class { constructor(type, o = {}) { Object.assign(this, { type, bubbles: !!o.bubbles, key: o.key, isTrusted: false, defaultPrevented: false }); } };

// ---------------------------------------------------------------- la pagina Terapia finta
// la riga nuova n=3 (due confermate prima, qui non servono), e la tendina: da 3 lettere, il termine in maiuscolo
function pagina(farmaci, { pref = [], codiceDiverso = false } = {}) {
  const doc = new El("#document");
  doc.getElementById = (id) => [...doc.tutti()].find((e) => e.id === id) || null;
  const form = new El("form", { name: "EpisodioTerapia", action: "menuPsoEpisodio.do?MVPG=PsoEpisodioTerapieImposta&MODALITA=PRESCRIZIONE&EPISODIO_ID=7" });
  const tab = new El("table", { id: "TerapiaTable7" });
  const n = "3";
  const d = new El("input", { id: "DESCRIZIONE", name: `DESCRIZIONE_${n}`, class: "AFCInput ui-autocomplete-input" });
  const cod = new El("input", { id: "CODICE", name: `CODICE_${n}`, type: "hidden" });
  const campi = ["QUANTITA", "FREQUENZA", "DURATA"].map((k) => new El("input", { name: `${k}_${n}` }));
  const spunte = ["CONTINUA", "AL_BISOGNO"].map((k) => new El("input", { name: `${k}_${n}`, type: "checkbox" }));
  tab.append(d, cod, new El("input", { name: `TERAPIA_PROG_${n}`, type: "hidden" }), ...campi, ...spunte);
  form.append(tab);
  const ul = new El("ul", { class: "ui-autocomplete ui-menu" });
  ul.style.display = "none";
  doc.append(form, ul);
  const pg = { doc, form, d, cod, ul, ricerche: [], scelte: 0 };
  let voci = [], attiva = null;
  // (la pagina: «input» fa partire la ricerca; la risposta poco dopo)
  d.addEventListener("input", () => {
    const q = d.value;
    if (q.length < 3) return;
    pg.ricerche.push(q);
    d.classList.add("ui-autocomplete-loading");
    setTimeout(() => {
      voci = farmaci.filter((f) => f.label.toUpperCase().includes(q.toUpperCase()));
      ul.svuota();
      voci.forEach((v, i) => {
        const li = new El("li", { class: "ui-menu-item" }), a = new El("a", { class: "ui-corner-all" });
        a.textContent = v.label;
        a.addEventListener("mouseover", () => { attiva = i; a.classList.add("ui-state-hover"); });
        li.append(a); ul.append(li);
      });
      ul.style.display = voci.length ? "" : "none";
      d.classList.remove("ui-autocomplete-loading");
    }, 5);
  });
  const scegli = () => {   // il «select» della pagina
    const v = voci[attiva];
    if (!v) return;
    pg.scelte++;
    d.value = v.value; cod.value = codiceDiverso ? "999" : v.id;
    ul.style.display = "none";
  };
  ul.addEventListener("click", (e) => { if (e.target.closest("li.ui-menu-item")) scegli(); });
  d.addEventListener("keydown", (e) => { if (e.key === "Enter" && ul.style.display !== "none") scegli(); });
  // il resto del frammento, finto
  const mem = new Map([["terapia.preferiti.v1", JSON.stringify(pref)]]), errori = [], win = new El("#window");
  const ctx = vm.createContext({
    document: doc, window: win, location: { href: "https://x.test/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioTerapieImposta&MODALITA=PRESCRIZIONE&EPISODIO_ID=7" },
    URL, setTimeout, clearTimeout, console,
    store: { get: (k, f) => (mem.has(k) ? JSON.parse(mem.get(k)) : f), set: (k, v) => { mem.set(k, JSON.stringify(v)); return true; }, del: (k) => mem.delete(k) },
    tabStore: { get: (k, f) => f, set: () => true, del: () => {} },
    param: (u, k) => new URL(u, "https://x.test/").searchParams.get(k),
    hasExt: () => true, ask: async () => ({}), segnaErrore: (tipo, dati) => errori.push({ tipo, dati }),
    chrome: { storage: { session: { get: async () => ({}) } } }, motoreAltrove: () => false, cancelloMotore: async () => {},
    ORDINI_VIVI: [], MOTORE_SW: null, scrittura: { tasto: 0 }, osservaScrittura: () => {},
    sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 5))),
    getComputedStyle: (el) => ({ display: el.getClientRects().length ? "block" : "none" }),
    MutationObserver: class { constructor(cb) { this.cb = cb; } observe(el) { this.el = el; el.osservatori.push(this); } disconnect() { this.el.osservatori = this.el.osservatori.filter((o) => o !== this); } },
    Event: evento("Event"), KeyboardEvent: evento("KeyboardEvent"), MouseEvent: evento("MouseEvent"),
  });
  vm.runInContext(SRC + "\nglobalThis.T = { terapiaQui, riempiTerapia, terapiaPreferiti, segnaVoceTer };", ctx, { filename: "85-terapia.js" });
  Object.assign(pg, { T: ctx.T, mem, errori, win, ctx });
  return pg;
}
const vero = (tipo, o = {}) => ({ type: tipo, bubbles: true, isTrusted: true, ...o });
const aspetta = (ms) => new Promise((r) => setTimeout(r, ms));
// il medico, a mano: scrive, la tendina risponde, sceglie col mouse (o con Invio), Conferma
async function aMano(pg, scrive, testo, { invio = false } = {}) {
  pg.d.value = scrive;
  pg.d.dispatchEvent(vero("input"));
  await aspetta(30);
  const a = pg.ul.querySelectorAll("li.ui-menu-item a").find((x) => x.textContent === testo);
  a.dispatchEvent(vero("mouseover"));
  if (invio) pg.d.dispatchEvent(vero("keydown", { key: "Enter" }));
  else a.dispatchEvent(vero("click"));
  await aspetta(20);
}
const conferma = (pg) => { for (const a of pg.win.ascolta) if (a.t === "submit") a.f({ target: pg.form, defaultPrevented: false, submitter: { name: "Update" } }); };
const preferiti = (pg) => JSON.parse(pg.mem.get("terapia.preferiti.v1"));

const TRAMADOLO = { id: "7310", label: "TRAMADOLO 100 MG/2 ML FL (CONTRAMAL) AIC 012345", value: "TRAMADOLO 100 MG/2 ML FL" };
const FARMACI = [TRAMADOLO, { id: "7311", label: "TRAMADOLO 50 MG CPS (CONTRAMAL)", value: "TRAMADOLO 50 MG CPS" },
  { id: "4471", label: "KETOROLAC 30 MG/ML FL (TORADOL)", value: "KETOROLAC 30 MG/ML FL" },
  { id: "1", label: "PARACETAMOLO 1000 MG CPR (TACHIPIRINA)", value: "PARACETAMOLO 1000 MG CPR" },
  { id: "2", label: "PARACETAMOLO 1000 MG CPR EFF (EFFERALGAN)", value: "PARACETAMOLO 1000 MG CPR" }];
const VECCHIO = (descr, codice = "") => ({ descr, codice, qta: "1", um: null, via: null, dil: null, continua: false, bisogno: false, freq: "8", durata: "1", n: 3, ts: 1 });

console.log("\nterapia: la voce si impara dalla scelta del medico, e si ritrova");
{
  // prima: un preferito imparato dal campo, la voce dice di più → mai trovato (com'era: «voce non trovata»)
  const pg = pagina(FARMACI);
  const r = await pg.T.riempiTerapia(pg.form, { ...VECCHIO("TRAMADOLO 100 MG/2 ML FL", "7310") }, Date.now());
  check(r.ok && pg.d.value === "TRAMADOLO 100 MG/2 ML FL" && pg.cod.value === "7310",
    `un preferito di prima, la voce «comincia col farmaco» ed è una sola: scelta, il campo e il CODICE tornano (${JSON.stringify(r)})`);
}
{
  const pg = pagina(FARMACI);
  await pg.T.terapiaQui();
  await aMano(pg, "tramad", TRAMADOLO.label);
  pg.form.elements.find((e) => e.name === "QUANTITA_3").value = "1";
  conferma(pg);
  const p = preferiti(pg).find((x) => x.descr === "TRAMADOLO 100 MG/2 ML FL");
  check(p && p.label === TRAMADOLO.label && p.termine === "tramad" && p.codice === "7310" && p.qta === "1",
    `scelta a mano col clic: il preferito tiene campo, CODICE, scritta della voce e termine (${JSON.stringify(p)})`);
  const chiavi = ["descr", "codice", "qta", "um", "via", "dil", "continua", "bisogno", "freq", "durata", "label", "termine", "n", "ts"];
  check(preferiti(pg).every((x) => Object.keys(x).every((k) => chiavi.includes(k))), `…e niente del paziente: solo il farmaco, la dose e come si scrive (${Object.keys(p || {}).join(", ")})`);
  // riempire, su una pagina nuova con lo stesso negozio di preferiti
  const pg2 = pagina(FARMACI, { pref: preferiti(pg) });
  const { n, ts, ...v } = preferiti(pg)[0];
  const r = await pg2.T.riempiTerapia(pg2.form, v, Date.now());
  check(r.ok && pg2.d.value === "TRAMADOLO 100 MG/2 ML FL" && pg2.cod.value === "7310" && pg2.form.elements.find((e) => e.name === "QUANTITA_3").value === "1",
    `poi la riga si riempie: farmaco, CODICE, dose (${JSON.stringify(r)})`);
  check(pg2.ricerche[0] === "tramad", `…cercato prima con quello che il medico aveva scritto (${pg2.ricerche.join(" | ")})`);
  // dal telefono il preferito arriva senza scritta né termine: si prendono dal preferito dello stesso farmaco
  const pg3 = pagina(FARMACI, { pref: preferiti(pg) });
  const r3 = await pg3.T.riempiTerapia(pg3.form, { descr: v.descr, codice: v.codice, qta: "2", um: null, via: null, dil: null, continua: false, bisogno: false }, Date.now());
  check(r3.ok && pg3.d.value === "TRAMADOLO 100 MG/2 ML FL" && pg3.ricerche[0] === "tramad", "dal telefono (farmaco e dose soli): ritrovato come lo scrive il preferito");
}
{
  // con Invio: la voce attiva della tendina
  const pg = pagina(FARMACI);
  await pg.T.terapiaQui();
  await aMano(pg, "ketor", "KETOROLAC 30 MG/ML FL (TORADOL)", { invio: true });
  conferma(pg);
  const p = preferiti(pg)[0];
  check(p && p.label === "KETOROLAC 30 MG/ML FL (TORADOL)" && p.termine === "ketor", `scelta a mano con Invio: imparata lo stesso (${JSON.stringify(p && { label: p.label, termine: p.termine })})`);
  // il medico riscrive il campo dopo la scelta: la scritta non vale più per quello che conferma
  const q = pagina(FARMACI);
  await q.T.terapiaQui();
  await aMano(q, "ketor", "KETOROLAC 30 MG/ML FL (TORADOL)");
  q.d.value = "KETOROLAC 30 MG/ML FL altro";
  q.d.dispatchEvent(vero("input"));
  await aspetta(30);
  conferma(q);
  check(preferiti(q).every((x) => !x.label), "riscritto dopo la scelta: confermato sì, la scritta della voce no");
  // la nostra scelta (non del medico) non si impara: eventi non «trusted»
  const s = pagina(FARMACI);
  await s.T.terapiaQui();
  s.d.value = "ketor"; s.d.dispatchEvent({ type: "input", bubbles: true, isTrusted: false });
  await aspetta(30);
  const a = s.ul.querySelectorAll("li.ui-menu-item a")[0];
  a.dispatchEvent({ type: "mouseover", bubbles: true, isTrusted: false });
  a.dispatchEvent({ type: "click", bubbles: true, isTrusted: false });
  await aspetta(20);
  conferma(s);
  check(preferiti(s).length === 1 && !preferiti(s)[0].label, "una scelta non sua (eventi del programma): nessuna scritta imparata");
}
{
  // un preferito senza scritta, due voci che cominciano col farmaco: nessuna scelta, la riga resta vuota
  const pg = pagina(FARMACI);
  const r = await pg.T.riempiTerapia(pg.form, VECCHIO("PARACETAMOLO 1000 MG CPR"), Date.now());
  check(r.tocca && r.perche === "voci uguali" && pg.scelte === 0 && pg.cod.value === "", `due voci «comincia col farmaco»: le sceglie il medico (${r.tocca})`);
  // «comincia col farmaco» vuol dire farmaco e poi un separatore: «TRAMADOLO 10» non è il principio di «TRAMADOLO 100 …»
  const pg2 = pagina(FARMACI);
  const r2 = await pg2.T.riempiTerapia(pg2.form, VECCHIO("TRAMADOLO 10"), Date.now());
  check(r2.tocca && r2.perche === "voce non trovata" && pg2.scelte === 0, "«TRAMADOLO 10» non è il principio di «TRAMADOLO 100 …»: nessuna voce");
  check(/Sceglilo tu nella tendina, scrivi la dose e premi Conferma: da quella volta PS Assist lo ritrova da solo/.test(r2.tocca)
    && /sceglilo tu sul PC e premi Conferma, da quella volta PS Assist lo ritrova da solo/.test(r2.breve), `il messaggio dice che cosa fare, una volta (${r2.tocca})`);
  // nel registro: solo numeri
  pg2.T.segnaVoceTer(r2, "pc");
  const e = pg2.errori[0], testo = JSON.stringify(e);
  const soloNumeri = (x) => Object.entries(x).every(([k, v]) => ["perche", "dove"].includes(k) || typeof v === "number" || typeof v === "boolean" || (Array.isArray(v) && v.every(soloNumeri)));
  check(e && e.tipo === "terapia voce" && e.dati.perche === "voce non trovata" && e.dati.ld === 12 && e.dati.label === false && e.dati.ricerche.length >= 1
    && typeof e.dati.ricerche[0].voci === "number" && soloNumeri(e.dati) && !/TRAMADOLO/i.test(testo), `nel registro solo numeri (${testo})`);
}
{
  // dopo la scelta il CODICE non è quello imparato: fermo, la riga resta com'è (niente svuotato, niente seconda voce)
  const pg = pagina(FARMACI, { codiceDiverso: true });
  const r = await pg.T.riempiTerapia(pg.form, VECCHIO("TRAMADOLO 100 MG/2 ML FL", "7310"), Date.now());
  check(r.tocca && r.perche === "voce non entrata" && /(non è entrata nella riga: sceglila tu|è entrata una voce diversa da «[^»]+»: controlla il farmaco)/.test(r.tocca) && pg.scelte === 1 && pg.cod.value === "999"
    && pg.d.value === "TRAMADOLO 100 MG/2 ML FL" && pg.form.elements.find((e) => e.name === "QUANTITA_3").value === "",
    `CODICE diverso dopo la scelta: fermo, una scelta sola, la dose non scritta (${r.tocca})`);
  // una scritta imparata: la voce con quella scritta, e il campo deve essere il farmaco
  const pg2 = pagina([{ ...TRAMADOLO, value: "TRAMADOLO 100 MG/2 ML FL GENERICO" }]);
  const r2 = await pg2.T.riempiTerapia(pg2.form, { ...VECCHIO("TRAMADOLO 100 MG/2 ML FL", "7310"), label: TRAMADOLO.label, termine: "tramad" }, Date.now());
  check(r2.tocca && r2.perche === "voce non entrata" && pg2.scelte === 1, "la voce con la scritta imparata mette nel campo un altro farmaco: fermo");
}
{
  // il medico scrive nella pagina: si ferma tutto, niente scelto
  const pg = pagina(FARMACI);
  const inizio = Date.now();
  pg.ctx.scrittura.tasto = inizio + 1;
  const r = await pg.T.riempiTerapia(pg.form, VECCHIO("TRAMADOLO 100 MG/2 ML FL", "7310"), inizio);
  check(r.stop && /stai scrivendo/.test(r.stop) && pg.scelte === 0 && pg.ricerche.length === 0, `il medico scrive: «${r.stop}», nessuna ricerca, niente scelto`);
}
{
  const src76 = leggi("src/core/76-ponte-gestionale.js");
  check(/if \(!r\.ok\) \{ segnaVoceTer\(r, "telefono"\);/.test(src76), "dal telefono (76-ponte-gestionale.js): lo stesso riempiTerapia, e nel registro gli stessi numeri");
}

console.log(`\n${ko ? "TERAPIA-VOCE: " + ko + " NON VANNO" : "TERAPIA-VOCE: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
