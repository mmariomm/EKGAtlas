#!/usr/bin/env node
/*
 * La linguetta del triage nella lista smart VERA (3.98.4, «Triage non letto: nella lista smart non c'è la scheda
 * Triage» sul telefono del medico). Nella pagina registrata le linguette sono link semplici in una cella:
 *   <a class="shiny-button" href="?MVPG=PsoPazientiSmart&amp;PAZIENTI_FILTRO=TRIAGE">ETICHETTA</a>
 *   <a class="shiny-button-selected" href="?MVPG=PsoPazientiSmart&amp;PAZIENTI_FILTRO=<area>">Ambulatorio (16)</a>
 *   <a class="shiny-button" href="?MVPG=PsoPazientiSmart&amp;PAZIENTI_FILTRO=TUTTI">TUTTI (22)</a>
 * e l'etichetta del triage NON è «Triage…» (non si sa qual è; forse col conto, forse no). Fino alla 3.98.4 la si
 * cercava per nome: mai trovata, né dalla lettura del telefono né dalla rilettura della smart. Ora la si riconosce
 * dal link (PAZIENTI_FILTRO=TRIAGE, esatto), e «sono sulla linguetta del triage» lo dice la linguetta scelta, dal
 * link. Le funzioni VERE (leggiSmartPagina, triageEsame, triageSottoQui, smartSottoQui: src/core/24-segue-gestionale.js)
 * su pagine finte con quella struttura; le etichette qui NON contengono mai «triage», e c'è un'esca che sì:
 * chi tornasse a guardare il nome farebbe fallire queste prove. Nomi inventati. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SRC = readFileSync(join(radice, "ps-app/src/core/24-segue-gestionale.js"), "utf8");
const SW = readFileSync(join(radice, "ps-app/extension/ponte-sw.js"), "utf8");
const taglia = (da, a) => { const i = SRC.indexOf(da), j = SRC.indexOf(a, i + 1); if (i < 0 || j < 0) throw new Error(`${da}: non trovato`); return SRC.slice(i, j); };
const funzione = (testa) => { const i = SRC.indexOf(testa), j = SRC.indexOf("\n  }\n", i) + 4; if (i < 0 || j < i) throw new Error(testa + ": non trovata"); return SRC.slice(i, j); };
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

const CODICE = SRC.match(/  const SCHEDA_NOSTRA = [^\n]*\n/)[0] + funzione("  function leggiSmartPagina(") + funzione("  async function smartSottoQui(")
  + taglia("  // ---- il Triage letto dal PC, chiesto dal telefono", "  // ---- fine triage dal telefono");

const O = "https://smarthealth.multimedica.it", PAG = `${O}/sa4pso/restrict/menuPsoSmart.do`;
const URL_DI = (f) => `${PAG}?MVPG=PsoPazientiSmart&PAZIENTI_FILTRO=${f}`;
const AREA = "00660001P";
// La pagina della smart con la struttura vera. `sel`: il filtro della linguetta scelta; `tri`: l'etichetta del
// triage (mai «Triage»); `senzaTri`: la linguetta del triage non c'è; `finita`: la tabella dell'elenco c'è.
function smartHtml(sel, o = {}) {
  const tab = (f, testo) => `<a class="${f === sel ? "shiny-button-selected" : "shiny-button"}" href="?MVPG=PsoPazientiSmart&amp;PAZIENTI_FILTRO=${f}">${testo}</a>&nbsp;`;
  const tri = o.tri ?? "IN ATTESA DI VISITA (3)";
  return `<html><body><table class="AFCHeaderTable"><tr><td>OSPEDALE ESEMPIO</td></tr></table>
    <table><tr><td>${o.senzaTri ? "" : tab("TRIAGE", tri)}${tab(AREA, "Ambulatorio (16)")}${tab("TUTTI", "TUTTI (22)")}
      <a class="shiny-button" href="?MVPG=PsoPazientiSmart&amp;PAZIENTI_FILTRO=${AREA}&amp;s_PAZINCARICO=1">In carico a me (4)</a>
      <a class="shiny-button" href="?MVPG=PsoPazientiSmart&amp;PAZIENTI_FILTRO=TRIAGE&amp;s_PAZINCARICO=1">Triage in carico (1)</a>
      <a class="shiny-button" href="?MVPG=PsoPazientiSmart&amp;PAZIENTI_FILTRO=OBI_X">Triage OBI (9)</a>
      <a onclick="javascript:window.close();" class="shiny-button" href="?MVPG=PsoPazientiSmart&amp;PAZIENTI_FILTRO=${sel}">Chiudi</a></td></tr></table>
    <table><tr><td><a class="AFCSorterLink" href="menuPsoSmart.do?PazientiOrder=Sorter_ASSISTITO&amp;PazientiDir=ASC&amp;PAZIENTI_FILTRO=${sel}&amp;MVPG=PsoPazientiSmart">Paziente</a></td>
      <td><a class="shiny-button" href="menuPsoSmart.do?PazientiOrder=Sorter_INGRESSO&amp;PAZIENTI_FILTRO=TRIAGE&amp;MVPG=PsoPazientiSmart">Ingresso</a></td></tr></table>
    ${o.finita === false ? "" : `<table class="AFCFormTABLE"><tr><td>…</td></tr></table>`}</body></html>`;
}
// un documento finto: le <a> con classe, href, onclick e testo; le tabelle per classe
function doc(html, readyState = "complete") {
  const ancore = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => {
    const att = (n) => { const r = new RegExp(`\\b${n}="([^"]*)"`).exec(m[1]); return r ? r[1].replace(/&amp;/g, "&") : null; };
    const cls = (att("class") || "").split(/\s+/);
    return { textContent: m[2].replace(/<[^>]+>/g, ""), getAttribute: att, classList: { contains: (c) => cls.includes(c) }, cls };
  });
  return {
    readyState,
    querySelectorAll: (s) => (s === "a.shiny-button, a.shiny-button-selected" ? ancore.filter((a) => a.cls.includes("shiny-button") || a.cls.includes("shiny-button-selected")) : []),
    querySelector: (s) => (s === ".AFCHeaderTable" ? (/AFCHeaderTable/.test(html) ? {} : null) : s === "table.AFCFormTABLE" ? (/class="AFCFormTABLE"/.test(html) ? {} : null) : null),
  };
}
const RIGHE_TRI = [
  { name: "MARINI ADA", nato: "12/03/1988", eta: 38, triage: "VERDE", area: "BASSA", arrivo: 1 },
  { name: "FERRO LINO", nato: "02/07/1951", eta: 75, triage: "ARANCIONE", area: "ALTA", arrivo: 2 },
  { name: "COSTA PIA", nato: "05/05/1965", eta: 61, triage: "AZZURRO", area: "ALTA", arrivo: 3 },
];
const RIGHE_AMB = [{ name: "ROSSI MARIO", nato: "01/01/1950", eta: 76, triage: "ROSSO", area: "ALTA", arrivo: 4 }];

// una scheda (la pagina caricata, la sua memoria, il codice VERO); `pagine(url)` dà { html, righe, readyState }
function pc(pagine) {
  const mem = new Map(), ss = {}, domande = [], nav = [];
  let qui = "", d = null, righe = [];
  const store = { get: (k, x) => (mem.has(k) ? JSON.parse(mem.get(k)) : x), set: (k, v) => { mem.set(k, JSON.stringify(v)); return true; }, del: (k) => mem.delete(k) };
  const location = {};
  const carica = (u) => { qui = u; const p = pagine(u); d = doc(p.html, p.readyState); righe = p.righe; };
  Object.defineProperty(location, "href", { get: () => qui, set: (u) => { nav.push(u); carica(u); } });
  const dep = {
    store, tabStore: { get: (k, x) => (k in ss ? JSON.parse(ss[k]) : x), set: (k, v) => { ss[k] = JSON.stringify(v); }, del: (k) => { delete ss[k]; } },
    location, ask: async (m) => { domande.push(m); return m.t === "smartAvanti" ? { ok: true } : { ok: true }; },
    eSmart: () => true, classify: () => "lista", spazi: (t) => String(t || "").replace(/\s+/g, " ").trim(), righeSmart: () => righe,
    improntaNascita: (x) => String(x).replace(/\D/g, "").slice(-4), nomeCorto: (n) => n, AREE_TITOLO: { alta: "Alta", bassa: "Bassa" },
    chiaveArea: (a) => (/ALTA/.test(a) ? "alta" : /BASSA/.test(a) ? "bassa" : ""), chiaveSmart: (n) => "sm" + n.length,
    applicaSmart: (r, intera) => ({ righe: r.length, nuovi: 0, dimessi: [] }), SMART_SYNC: "smart.sync.v1", SMART_GIRO: "smart.giro.v1",
    SMART_URL: "smart.url.v1", TRIAGE_LISTA: "triage.lista.v1", motoreOvunque: () => false, staScrivendo: () => "", AREA_VAI: "area.vai.v1", AREA_VAI_MS: 45e3,
  };
  Object.defineProperty(dep, "document", { get: () => d, enumerable: true });
  const nomi = Object.keys(dep);
  const C = new Function(...nomi.map((k) => (k === "document" ? "__doc" : k)), CODICE.replace(/\bdocument\b/g, "__doc()") + "\nreturn { leggiSmartPagina, smartSottoQui, triageSottoQui, triageQui, triageEsame };")(...nomi.map((k) => (k === "document" ? () => d : dep[k])));
  return { C, mem, store, domande, nav, carica, doc: () => d };
}
// le pagine: ogni filtro la sua; `o` cambia la linguetta del triage
const sito = (o = {}) => (u) => {
  const f = new URL(u).searchParams.get("PAZIENTI_FILTRO");
  return { html: smartHtml(f, o), righe: f === "TRIAGE" ? (o.righe || RIGHE_TRI) : RIGHE_AMB, readyState: o.readyState };
};

console.log("\nLa linguetta del triage: dal link, mai dal nome");
{
  const P = pc(sito());
  P.carica(URL_DI(AREA));
  const L = P.C.leggiSmartPagina(P.doc(), URL_DI(AREA));
  check(L.ok && L.schede.map((s) => s.filtro).join() === `TRIAGE,${AREA},TUTTI,OBI_X`, `le linguette: TRIAGE, l'area, TUTTI (e l'esca «Triage OBI») — niente s_PAZINCARICO, ordinamenti, «Chiudi» (got: ${L.schede.map((s) => s.filtro).join()})`);
  const t = L.schede.filter((s) => s.triage);
  check(t.length === 1 && t[0].url === URL_DI("TRIAGE") && t[0].base === "IN ATTESA DI VISITA" && !/triage/i.test(t[0].base), `la linguetta del triage è quella col link PAZIENTI_FILTRO=TRIAGE, col suo nome qualunque («${t[0] && t[0].base}»)`);
  check(!L.schede.find((s) => s.filtro === "OBI_X").triage, "un'etichetta che dice «Triage» ma porta un altro filtro NON è la linguetta del triage");
  check(L.sel && L.sel.filtro === AREA && !L.sel.triage && L.sel.nostra, "la scelta: l'Ambulatorio (dalla classe shiny-button-selected)");
  check(L.schede.every((s) => [...new URL(s.url).searchParams.keys()].every((k) => k === "MVPG" || k === "PAZIENTI_FILTRO")), "nessuna linguetta con s_PAZINCARICO o parametri d'ordinamento");
}

console.log("\nLetta dal telefono (triageSottoQui): la struttura vera, con e senza conto");
// la scheda dietro: ogni pagina che arriva fa girare di nuovo il codice (come il content script)
const giro = async (P, f) => { for (let i = 0; i < 6; i++) { const prima = P.nav.length; await P.C[f](); await attendi(1); if (P.nav.length === prima) break; } };
const leggi = async (o, da = URL_DI("TRIAGE")) => {
  const P = pc(sito(o));
  P.carica(da);
  await giro(P, "triageSottoQui");
  return P;
};
{
  const P = await leggi({});
  const s = P.store.get("triage.sync.v1", {}), l = P.store.get("triage.lista.v1", null);
  check(s.esito === "ok" && l && l.righe.length === 3 && l.righe[0].nome === "MARINI ADA", `etichetta col conto che torna: letta (esito ${s.esito})`);
  check(JSON.stringify(s.diag) === JSON.stringify({ link: true, scelta: true, righe: 3, conto: "sì" }), `la riga del Registro: trovata dal link, scelta, 3 righe, conto sì (got: ${JSON.stringify(s.diag)})`);
  check(!/MARINI|FERRO|COSTA/.test(JSON.stringify(s.diag)), "…senza pazienti");
}
{
  const P = await leggi({ tri: "PAZIENTI IN ATTESA" });
  const s = P.store.get("triage.sync.v1", {});
  check(s.esito === "ok" && P.store.get("triage.lista.v1", null)?.righe.length === 3 && s.diag.conto === "assente", `etichetta senza conto, pagina finita: letta (conto ${s.diag.conto})`);
}
{
  const P = await leggi({ tri: "PAZIENTI IN ATTESA", finita: false });
  check(P.store.get("triage.sync.v1", {}).esito === "monca" && !P.mem.has("triage.lista.v1"), "senza conto e senza la tabella dell'elenco (pagina non finita): non tenuta, «a metà»");
  const Q = await leggi({ tri: "PAZIENTI IN ATTESA", readyState: "loading" });
  check(Q.store.get("triage.sync.v1", {}).esito === "monca" && !Q.mem.has("triage.lista.v1"), "senza conto e il documento ancora in lettura: non tenuta");
}
{
  const P = await leggi({ tri: "IN ATTESA DI VISITA (5)" });
  const s = P.store.get("triage.sync.v1", {});
  check(s.esito === "monca" && !P.mem.has("triage.lista.v1") && s.diag.conto === "no" && s.diag.righe === 3, `il conto che non torna (5 contro 3): rifiutata, col perché (esito ${s.esito}, conto ${s.diag.conto})`);
  check(/monca: "la lista del triage è arrivata a metà"/.test(SW), "…e il telefono dice «la lista del triage è arrivata a metà»");
}
{
  const P = await leggi({ senzaTri: true }, URL_DI(AREA));
  const s = P.store.get("triage.sync.v1", {});
  check(s.esito === "senza scheda" && !P.nav.length && s.diag.link === false, `nessuna linguetta col link del triage: «senza scheda», niente salto (got: ${s.esito})`);
  const m = /"senza scheda": "([^"]*)"/.exec(SW);
  check(!!m && /linguetta del triage/.test(m[1]) && /PAZIENTI_FILTRO=TRIAGE/.test(m[1]) && /non dal nome/.test(m[1]), `il messaggio dice che cosa si è cercato: «${m && m[1]}»`);
}
{
  // dalla smart col suo link: il salto va al link della linguetta del triage, e la pagina dopo è scelta
  const P = await leggi({ tri: "DA VISITARE" }, URL_DI(AREA));
  check(P.nav.join() === URL_DI("TRIAGE") && P.store.get("triage.sync.v1", {}).esito === "ok" && P.store.get("smart.triage.v1", null)?.url === URL_DI("TRIAGE"),
    `dalla smart: un salto, al link PAZIENTI_FILTRO=TRIAGE (annotato), e letta (got: ${P.nav.join()})`);
  // il gestionale rimanda altrove (la linguetta scelta non è quella del triage): ci si ferma, «non scelta»
  const Q = pc((u) => ({ html: smartHtml(AREA, {}), righe: RIGHE_AMB }));
  Q.carica(URL_DI(AREA));
  await giro(Q, "triageSottoQui");
  check(Q.nav.length === 1 && Q.store.get("triage.sync.v1", {}).esito === "non scelta" && Q.store.get("triage.sync.v1", {}).diag.scelta === false && /"non scelta": "/.test(SW),
    "atterrata su un'altra linguetta (la scelta non ha il link del triage): ci si ferma, «non scelta»");
}
{
  // la smart aperta dal medico sulla linguetta del triage
  const P = pc(sito({ tri: "ATTESA" }));
  P.carica(URL_DI("TRIAGE"));
  P.C.triageQui(P.doc(), URL_DI("TRIAGE"));
  check(P.store.get("triage.lista.v1", null)?.righe.length === 3 && P.store.get("smart.triage.v1", null)?.url === URL_DI("TRIAGE"), "la smart aperta dal medico sulla linguetta del triage: il link e le righe");
}

console.log("\nLa rilettura della smart (smartSottoQui) trova il triage anche lei");
{
  const P = pc(sito({ tri: "IN ATTESA" }));
  P.carica(URL_DI("TUTTI"));
  for (let i = 0; i < 6; i++) { const prima = P.nav.length; await P.C.smartSottoQui(); await attendi(1); if (P.nav.length === prima) break; }
  const s = P.store.get("smart.sync.v1", {});
  check(P.nav.join() === `${URL_DI(AREA)},${URL_DI("TRIAGE")}`, `da TUTTI: l'Ambulatorio, poi la linguetta del triage col suo link (got: ${P.nav.join(" → ")})`);
  check(s.esito === "ok" && P.store.get("triage.lista.v1", null)?.righe.length === 3, `il triage letto e tenuto (esito ${s.esito})`);
  check(s.triage && s.triage.esito === "ok" && s.triage.link && s.triage.scelta && s.triage.conto === "assente", `com'è andata la linguetta, senza pazienti (got: ${JSON.stringify(s.triage)})`);
}
{
  const P = pc(sito({ tri: "IN ATTESA (7)" }));
  P.carica(URL_DI(AREA));
  for (let i = 0; i < 6; i++) { const prima = P.nav.length; await P.C.smartSottoQui(); await attendi(1); if (P.nav.length === prima) break; }
  const s = P.store.get("smart.sync.v1", {});
  check(!P.mem.has("triage.lista.v1") && s.triage.esito === "monca" && s.triage.conto === "no", "la rilettura col conto che non torna: il triage non si tiene, e lo dice");
  const Q = pc(sito({ senzaTri: true }));
  Q.carica(URL_DI(AREA));
  await Q.C.smartSottoQui(); await attendi(1);
  check(!Q.nav.length && Q.store.get("smart.sync.v1", {}).triage.esito === "senza scheda", "senza la linguetta del triage: nessun salto, «senza scheda»");
}

console.log(`\n${ko ? "TRIAGE-LINGUETTA: " + ko + " NON VANNO" : "TRIAGE-LINGUETTA: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
