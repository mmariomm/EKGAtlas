#!/usr/bin/env node
/*
 * La «Tabella esami» nella pagina del paziente (src/core/54-tabella-esami.js), la logica pura, senza browser:
 *  · il punto: dopo la tabella dei filtri del diario (#ConsegneFiltro) e prima della tabella che la segue, nello
 *    stesso genitore, mai dentro un <form>; se la pagina non è così, niente (null);
 *  · il riassunto della barra: «6 fuori norma · 1 nuovo · 2 referti · 1 in corso», gli zeri no;
 *  · «Apri» solo su un referto già salvato da questo PC, e solo con l'estensione;
 *  · l'altezza: quella del contenuto, mai sotto quella già avuta, mai sopra il tetto;
 *  · la prima apertura senza dati: UNA crescita, quando finisce la prima lettura automatica; con i dati già in memoria, nessuna.
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "core", "54-tabella-esami.js"), "utf8");
const pezzo = (da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error("non trovato: " + da);
  return src.slice(i, j);
};
const codice = [
  pezzo("  const TAB_TETTO_PX", "\n  let TB"),
  'const TAB_ID = "psassist-tabella";',
  pezzo("  const nomeNodo = ", "  // dove il riquadro può esserci"),
].join("\n");
const memoria = {};
const store = { get: (k, d) => (k in memoria ? JSON.parse(memoria[k]) : d), set: (k, v) => { memoria[k] = JSON.stringify(v); return true; } };
const { puntoTabella, riassuntoTabella, apribileTabella, altezzaTabella, altezzaIniziale, comandoLettura, TAB_TETTO_PX, TAB_RICH_MIN, TAB_RISERVA,
  bloccoRichiesta, frasiOrdine, ordineDaRiquadroSegna, ordineDaRiquadro } = new Function("store",
  `${codice}\nreturn { puntoTabella, riassuntoTabella, apribileTabella, altezzaTabella, altezzaIniziale, comandoLettura, TAB_TETTO_PX, TAB_RICH_MIN, TAB_RISERVA, bloccoRichiesta, frasiOrdine, ordineDaRiquadroSegna, ordineDaRiquadro };`)(store);

// ---- un DOM piccolo: quanto basta a puntoTabella (tag, id, classi, attributi, testo, righe e celle)
function el(tag, { id = "", parent = null, attr = {}, testo = "" } = {}) {
  const n = { nodeType: 1, tagName: tag.toUpperCase(), id, className: attr.class || "", parentNode: null, children: [], testo, attr: { ...attr } };
  n.getAttribute = (k) => (k === "id" ? n.id || null : k in n.attr ? n.attr[k] : null);
  Object.defineProperty(n, "nextElementSibling", { get: () => { const f = n.parentNode ? n.parentNode.children : []; return f[f.indexOf(n) + 1] || null; } });
  Object.defineProperty(n, "textContent", { get: () => n.testo + n.children.map((c) => c.textContent).join(" ") });
  n.closest = (sel) => { for (let x = n; x && x.nodeType === 1; x = x.parentNode) if (x.tagName === sel.toUpperCase()) return x; return null; };
  const sotto = (x, out = []) => { for (const c of x.children) { out.push(c); sotto(c, out); } return out; };
  n.querySelector = (sel) => (sel === 'input[type="checkbox"][id$="CHK"]' ? sotto(n).find((c) => c.tagName === "INPUT" && c.attr.type === "checkbox" && /CHK$/.test(c.id)) || null : null);
  if (tag === "table") Object.defineProperty(n, "rows", { get: () => {
    const out = [], giu = (x) => { for (const c of x.children) { if (c.tagName === "TR") out.push(c); else if (["TBODY", "THEAD", "TFOOT"].includes(c.tagName)) giu(c); } };
    giu(n); return out; } });
  if (tag === "tr") Object.defineProperty(n, "cells", { get: () => n.children.filter((c) => c.tagName === "TD" || c.tagName === "TH") });
  if (tag === "td" || tag === "th") n.colSpan = Number(attr.colspan) || 1;
  if (parent) { n.parentNode = parent; parent.children.push(n); }
  return n;
}
const spunta = (parent, id) => el("input", { parent, id, attr: { type: "checkbox" } });
// la pagina: un contenitore (una cella, o un modulo), il modulo dell'anamnesi, i filtri, quello che c'è fra
// i filtri e la lista (`fra`: nella pagina vera un <link>), la lista
function pagina({ dentroForm = false, dopo = "table", altroGenitore = false, nostro = false, senzaFiltro = false, senzaAll = false, fra = [] } = {}) {
  const radice = el("body");
  const cella = el("td", { parent: radice });
  const contenitore = dentroForm ? el("form", { parent: cella, attr: { name: "AmbulatorioPSO" } }) : cella;
  if (!dentroForm) el("form", { parent: contenitore, attr: { name: "AmbulatorioPSO" } });
  const filtri = el("table", { parent: contenitore, attr: { class: "AFCFormTABLE" } });
  const f = senzaFiltro ? null : el("form", { parent: filtri, id: "ConsegneFiltro" });
  const tr = el("tr", { parent: el("tbody", { parent: filtri }) }), td = el("td", { parent: tr, testo: "Tutti" });
  const all = senzaAll ? null : spunta(td, "ALLCHK");
  const epdi = spunta(td, "EPDICHK");
  for (const x of fra) el(x.tag, { parent: contenitore, attr: x.attr || {}, id: x.id || "" });
  if (nostro) el("div", { parent: contenitore, id: "psassist-tabella" });
  const lista = altroGenitore ? el("table", { parent: el("div", { parent: radice }) }) : dopo ? el(dopo, { parent: contenitore }) : null;
  const ids = { ConsegneFiltro: f, ALLCHK: all, EPDICHK: epdi };
  return { doc: { getElementById: (id) => ids[id] || null }, filtri, lista };
}

console.log("il punto d'inserimento");
{
  const p = pagina(), r = puntoTabella(p.doc);
  check(r.filtri === p.filtri && r.dopo === p.lista, "fra la tabella dei filtri del diario e la tabella dopo (la lista)");
  check(/^filtri TABLE\.AFCFormTABLE da #ConsegneFiltro in TD, lista TABLE$/.test(r.via), `il Registro dice come, coi soli nomi (${r.via})`);
}
{
  // la pagina vera: un <link> a un foglio di stile fra le due tabelle
  const p = pagina({ fra: [{ tag: "link", attr: { rel: "stylesheet", href: "stile.css" } }] }), r = puntoTabella(p.doc);
  check(r.dopo === p.lista && /saltati LINK/.test(r.via), `un <link> fra i filtri e la lista si salta (${r.via})`);
}
{
  const p = pagina({ fra: [{ tag: "script" }, { tag: "style" }, { tag: "input", attr: { type: "hidden" } }, { tag: "link" }, { tag: "meta" }, { tag: "noscript" }, { tag: "template" }] });
  const r = puntoTabella(p.doc);
  check(r.dopo === p.lista && /saltati SCRIPT\+STYLE\+INPUT\+LINK\+META\+NOSCRIPT\+TEMPLATE/.test(r.via), "…e così uno <script>, uno <style>, un campo nascosto, <meta>, <noscript>, <template>");
}
{
  const p = pagina({ nostro: true, fra: [{ tag: "link" }] }), r = puntoTabella(p.doc);
  check(r.dopo === p.lista, "il nostro ospite già al suo posto non conta: si guarda la tabella dopo");
}
{
  const r = puntoTabella(pagina({ fra: [{ tag: "input", attr: { type: "text" } }] }).doc);
  check(!r.dopo && /dopo i filtri INPUT, non la tabella della lista/.test(r.motivo), `un campo che si vede fra le due: niente (${r.motivo})`);
}
{
  const r = puntoTabella(pagina({ fra: [{ tag: "div", id: "x" }] }).doc);
  check(!r.dopo && /dopo i filtri DIV#x/.test(r.motivo), "un DIV fra le due: niente, e il Registro dice cosa c'era");
}
{
  const p = pagina({ senzaFiltro: true }), r = puntoTabella(p.doc);
  check(r.dopo === p.lista && /da #ALLCHK \(niente #ConsegneFiltro\)/.test(r.via), `senza #ConsegneFiltro: i filtri dalla spunta «Tutti» (${r.via})`);
}
{
  const p = pagina({ senzaFiltro: true, senzaAll: true }), r = puntoTabella(p.doc);
  check(r.dopo === p.lista && /da #EPDICHK/.test(r.via), "…o da quella del Diario");
}
{
  const p = pagina({ senzaFiltro: true }); p.doc.getElementById = () => null;
  const r = puntoTabella(p.doc);
  check(!r.dopo && /niente #ConsegneFiltro, niente #ALLCHK, niente #EPDICHK/.test(r.motivo), `niente filtri: niente, e il perché (${r.motivo})`);
}
{
  const r = puntoTabella(pagina({ dentroForm: true }).doc);
  check(!r.dopo && /dentro FORM\[name=AmbulatorioPSO\]/.test(r.motivo), `dentro un <form>: niente (${r.motivo})`);
}
check(!puntoTabella(pagina({ dopo: null }).doc).dopo, "dopo i filtri non c'è niente: niente");
check(!puntoTabella(pagina({ dopo: null, altroGenitore: true }).doc).dopo, "la lista in un altro genitore: niente");
check(!/Tutti/.test(JSON.stringify([puntoTabella(pagina({ fra: [{ tag: "link" }] }).doc).via, puntoTabella(pagina({ dopo: "div" }).doc).motivo])),
  "nel Registro nessun testo della pagina: solo tag, id, classi e nomi");

console.log("il riassunto della barra");
check(riassuntoTabella({ fuori: 11, referti: 4, nuoviReferti: 2, inCorso: 1 }) === "11 fuori norma · 4 referti (2 nuovi) · 1 in corso", "«11 fuori norma · 4 referti (2 nuovi) · 1 in corso»");
check(riassuntoTabella({ fuori: 11, nuoviValori: 3, referti: 1 }) === "11 fuori norma (3 nuovi) · 1 referto", "i nuovi valori accanto ai fuori norma");
check(riassuntoTabella({ nuoviValori: 1, referti: 2, nuoviReferti: 1 }) === "1 valore nuovo · 2 referti (1 nuovo)", "niente fuori norma: «1 valore nuovo», e i plurali giusti");
check(riassuntoTabella({}) === "", "niente: niente (la barra dice «Nessun esame né referto» o «Non ancora letti»)");
check(/<b class="f">2 fuori norma<\/b> <span class="nw">\(1 nuovo\)<\/span>/.test(riassuntoTabella({ fuori: 2, nuoviValori: 1 }, true)), "in HTML: i fuori norma in rosso, i nuovi marcati");
console.log("il comando della barra, con le parole del pannello");
check(comandoLettura({ mai: true }) === "⭳ Carica i valori", "mai letti: «⭳ Carica i valori»");
check(comandoLettura({}) === "↻ Rileggi", "poi «↻ Rileggi»");
check(comandoLettura({ errore: true }) === "↻ Riprova", "dopo una lettura non riuscita: «↻ Riprova»");
check(/…$/.test(comandoLettura({ legge: true })), "mentre legge, i puntini");

console.log("«Apri» solo sul salvato");
check(apribileTabella("r1", { r1: 4096 }, true) === true, "salvato, con l'estensione: sì");
check(apribileTabella("r2", { r1: 4096 }, true) === false, "non salvato: no");
check(apribileTabella("r1", { r1: 4096 }, false) === false, "senza estensione: no");
check(apribileTabella("r1", null, true) === false, "nessuna memoria dei salvati: no");

console.log("l'altezza");
check(altezzaTabella(300, 0, 900) === 300, "quella del contenuto");
check(altezzaTabella(300, 480, 900) === 480, "mai sotto quella già avuta da questo episodio");
check(altezzaTabella(1200, 0, 900) === 900, "mai sopra il tetto (il resto scorre dentro)");
check(altezzaTabella(10, 0, 900) >= 64, "mai un corpo schiacciato");
check(TAB_TETTO_PX >= 900, "il tetto è largo (e in pagina mai oltre lo schermo meno 120 px)");

console.log("l'altezza al montaggio, poi ferma");
{
  const tetto = 648;   // (768 − 120)
  check(altezzaIniziale({ naturale: 300, conDati: true, tetto }) === 300, "con i dati in memoria: quella dei dati");
  check(altezzaIniziale({ naturale: 120, conDati: false, inArrivo: true, tetto }) === Math.min(tetto, TAB_RISERVA), "senza dati, con la lettura in arrivo: subito la riserva (min(tetto, 560))");
  check(altezzaIniziale({ naturale: 120, conDati: false, inArrivo: true, tetto: 400 }) === 400, "…mai oltre il tetto");
  check(altezzaIniziale({ naturale: 900, conDati: true, tetto }) === tetto, "tanti dati: il tetto, e dentro si scorre");
  check(altezzaIniziale({ naturale: 200, ricordata: 350, conDati: true, tetto }) === 350, "mai sotto quella già avuta dall'episodio");
  check(TAB_RISERVA === 560 && TAB_RICH_MIN === 460, "la riserva è 560, il minimo delle Richieste 460");
}

console.log("la scheda «Richieste»");
{
  const b = (o) => bloccoRichiesta({ epPagina: "700003", epPannello: "700003", epTabella: "700003", ...o });
  check(b({}) === "", "la stessa pagina, lo stesso episodio, niente in corso: la Conferma si può");
  check(/altro paziente/.test(b({ epPannello: "700009" })), "il pannello ha un altro episodio: spenta, col perché");
  check(/altro paziente/.test(b({ epTabella: "700009" })), "la Tabella è nata per un altro episodio: spenta");
  check(/Non riconosco/.test(b({ epPagina: "" })), "episodio della pagina non riconosciuto: spenta");
  check(/sta mandando gli esami di ROSSI/.test(b({ gira: true, chi: "ROSSI" })), "il pannello sta mandando gli esami: spenta, e di chi");
  check(TAB_RICH_MIN >= 400 && TAB_RICH_MIN <= TAB_TETTO_PX, "il minimo delle Richieste è comodo e sotto il tetto");
}
{
  const f = (o, g) => frasiOrdine({ n: 3, ...o }, g);
  check(f({ stato: "avvio" }).testo === "Invio 3 esami…", "«Invio 3 esami…» appena parte");
  check(/^Invio 3 esami… · esame 2 di 3$/.test(f({ stato: "corre", vista: { badge: "esame 2 di 3", tono: "run" } }).testo), "…col passo, mentre manda");
  check(f({ stato: "stampo" }).testo === "Etichette in stampa…", "«Etichette in stampa…»");
  const fatto = f({ stato: "avviso", pubblico: { titolo: "Confermata", testo: "Stampato su Zebra", tono: "ok" },
    fogli: [{ tipo: "etichette", stato: "stampato" }, { tipo: "etichette", stato: "stampato" }, { tipo: "lista", stato: "stampato" }] });
  check(fatto.testo === "Fatto: 3 esami richiesti · 2 etichette · Stampato su Zebra" && fatto.tono === "ok", `«Fatto: 3 esami richiesti · 2 etichette» (${fatto.testo})`);
  const err = f({ stato: "errore", pubblico: { titolo: "Non partita", testo: "rifai l'accesso, poi apri il carrello", tono: "err" } });
  check(err.tono === "err" && err.testo === "Non partita · rifai l'accesso, poi apri il carrello" && err.azione === "carrello", "un errore: le parole del pannello, e «Apri il carrello»");
  const pronte = f({ stato: "stampa" });
  check(pronte.azione === "stampa" && /etichette pronte/.test(pronte.testo), "le etichette pronte aspettano un tocco su «Stampa»");
  check(f({ stato: "avviso", pubblico: { titolo: "Confermata", tono: "ok" } }, { n: 5, pubblico: { titolo: "Confermata", tono: "ok" } }).testo.startsWith("Fatto: 5 esami"), "più richieste dello stesso tocco: un esito, coi loro esami");
  check(frasiOrdine(null) === null, "nessun ordine: niente");
}
{
  check(!ordineDaRiquadro("x1"), "un ordine qualunque non è «dalla pagina»");
  ordineDaRiquadroSegna("x1", "700003");
  check(ordineDaRiquadro("x1") && !ordineDaRiquadro("x2"), "segnato dalla Tabella: le sue etichette non aprono il dialogo da sole");
}

console.log(`\n${ok} ok, ${ko} rotte`);
process.exit(ko ? 1 : 0);
