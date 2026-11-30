#!/usr/bin/env node
/*
 * Il telefono ha l'elenco anche quando l'unica scheda del gestionale del medico è su una pagina senza il pannello
 * della lista, del paziente o delle richieste (la dimissione, le terapie, la lista smart, la pagina che stampa).
 * Il difetto (visto dal medico): «Elenco non letto — Sul PC apri la lista del pronto soccorso o un paziente»,
 * col gestionale aperto e la sessione buona — ponteEsegui diceva `no: "pannello"` dove PANNELLO non c'era.
 *
 * Senza browser: i pezzi VERI di src/core/75-ponte.js (PONTE_RISP e pannelloPonte, ponteEsegui,
 * ponteSenzaPannello, ponteRispondiQui, pontePazienti) con uno stato inventato; il modello del pannello
 * (pazModello, nomePosto) è quello di un Panel finto, come lo usa la lista. Pazienti inventati. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const leggi = (p) => readFileSync(join(radice, p), "utf8");
const pezzo = (src, da, a, nome) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${nome}: non trovato`);
  return src.slice(i, j);
};
const S75 = leggi("ps-app/src/core/75-ponte.js"), S80 = leggi("ps-app/src/core/80-avvio.js");
const sorgente = pezzo(S75, "  let PONTE_RISP = null;", "  let PONTE_STATO", "PONTE_RISP")
  + pezzo(S75, "  function pontePazienti() {", "  // Le allergie, con le parole", "pontePazienti")
  + pezzo(S75, "  async function ponteEsegui(m) {", "  // Il risponditore delle pagine senza pannello", "ponteEsegui")
  + pezzo(S75, "  function ponteSenzaPannello() {", "  // In ogni scheda del gestionale: i comandi", "ponteSenzaPannello");

// Il modello che la lista legge (Panel.prototype): due pazienti inventati, uno in un letto
class Panel {
  pazModello() {
    const pazienti = [{ ep: "E1", name: "ROSSI MARIO", triage: "VERDE", url: "u1" }, { ep: "E2", name: "BIANCHI ANNA", triage: "GIALLO", url: "u2" }];
    const info = new Map(pazienti.map((p) => [p.ep, { p, lungo: p.name, breve: p.name.split(" ")[0], coda: "", posto: p.ep === "E1" ? { tipo: "letto", id: "l1" } : null }]));
    return { pazienti, info, df: {}, prom: {}, sala: { letti: [{ id: "l1", nome: "Letto 1" }], aree: [] } };
  }
  nomePosto(m, i) { return i.posto ? "Letto 1" : ""; }
}

function scheda({ inPso = true, ext = true, nostra = false, pannello = null, lavoro = null, menu = "https://g.invalid/sa4pso/menuPso.do?MVPG=PsoPazientiAmbulatorio" } = {}) {
  const messi = [], chiesti = [];
  const document = {
    createElement: (t) => ({ tagName: t, attachShadow: () => ({ activeElement: null, querySelector: () => null, isConnected: false }) }),
    documentElement: { appendChild: (x) => messi.push(x) },
  };
  const ask = async (m) => { chiesti.push(m.t); return m.t === "schedaNostra" ? { ok: true, nostra } : null; };
  const f = new Function("Panel", "document", "ask", "IN_PSO", "hasExt", "LAVORO", "PANNELLO_INIZIO", "MENU",
    `let PANNELLO = PANNELLO_INIZIO, PONTE_VALORI = null, PONTE_CARTELLA = null, PONTE_TERAPIA = null, PONTE_ACCETTA = null, PONTE_LISTA = null;
     const SOLA_LETTURA = false, PONTE_LETTURA_SCHEDA = new Set();
     const classify = () => "other", now = () => "12:00";
     const inOrdineTabellone = (m) => [...m.info.values()].map((i) => ({ i, area: "" }));
     const dfNota = () => null, promDi = () => [], dfDi = () => [], etaDaCf = () => null, ponteStato = () => null, ponteAllergie = () => null;
     const ponteUrlPaziente = (p) => p.url, ponteSmart = () => ({}), ponteInTriage = () => false;
     const pontePaziente = (ep) => ({ E1: { ep: "E1", name: "ROSSI MARIO", url: "u1" } })[ep] || null;
     const ponteListaChi = (p) => ({ ok: true, dati: { ep: p.ep, k: "alta", nome: p.name, nato: "x", url: MENU } });
     const ponteAccetta = () => ({ ok: true, dati: { url: MENU, nome: "ROSSI MARIO" } });
     const ponteAreaApri = () => ({ ok: true, dati: { mosso: true } });
     ${sorgente}
     return { ponteEsegui, ponteRispondiQui, stato: () => ({ PONTE_RISP, PANNELLO }) };`);
  const t = f(Panel, document, ask, inPso, () => ext, lavoro, pannello, menu);
  return { ...t, messi, chiesti };
}
const attendi = () => new Promise((r) => setTimeout(r, 5));
const esegui = (s, cmd, args = {}) => s.ponteEsegui({ cmd, args });

console.log("\nuna pagina senza pannello, dentro /sa4pso/ (la lista smart, la pagina che stampa): risponde come la lista");
{
  const s = scheda();
  check((await esegui(s, "pazienti")).no === "pannello", "(prima che il service worker dica di chi è la scheda: «no», come prima)");
  s.ponteRispondiQui();
  await attendi();
  check(s.chiesti.includes("schedaNostra") && !!s.stato().PONTE_RISP && !s.stato().PANNELLO, "del medico (schedaNostra: no): il risponditore senza interfaccia");
  check(s.messi.length === 0, "…niente in pagina: nessuna pill, nessuna finestra");
  const r = await esegui(s, "pazienti");
  check(r.ok && r.dati.length === 2 && r.dati[0].nome === "ROSSI MARIO" && r.dati[0].posto === "Letto 1", `il telefono riceve l'elenco, col posto (${JSON.stringify(r.dati && r.dati.map((x) => x.nome + "|" + x.posto))})`);
  check((await esegui(s, "areaApri", { ep: "E1" })).no === "pannello", "«Passa il PC all'area»: non muove questa scheda — la prossima (o la frase di sempre)");
  check((await esegui(s, "listaChi", { ep: "E1" })).ok, "il link della lista dal menu di questa pagina: sì, se c'è");
  const senzaMenu = scheda({ menu: "" });
  senzaMenu.ponteRispondiQui(); await attendi();
  check((await esegui(senzaMenu, "listaChi", { ep: "E1" })).no === "pannello" && (await esegui(senzaMenu, "accetta", { ep: "E1" })).no === "pannello",
    "…senza il menu in questa pagina (listaChi, accetta): la prossima scheda, mai un indirizzo vuoto");
}

console.log("\nla pagina «vista» (la dimissione): risponde il suo pannello");
{
  const vista = Object.assign(new Panel(), { root: { activeElement: null }, log() {}, render() {} });
  const s = scheda();
  s.ponteRispondiQui(vista);
  check(s.stato().PONTE_RISP === vista && !s.chiesti.length, "bootVista: il pannello della vista (già passato da schedaNostra)");
  const r = await esegui(s, "pazienti");
  check(r.ok && r.dati.length === 2, "il telefono riceve l'elenco");
}

console.log("\ndove non si risponde");
{
  let s = scheda({ inPso: false });
  s.ponteRispondiQui(); await attendi();
  check(!s.stato().PONTE_RISP && (await esegui(s, "pazienti")).no === "pannello", "fuori da /sa4pso/: com'era, «no: pannello»");
  s = scheda({ nostra: true });
  s.ponteRispondiQui(); await attendi();
  check(!s.stato().PONTE_RISP, "una scheda di sottofondo nostra (fogli, storico): niente");
  s = scheda({ lavoro: { id: "o1" } });
  s.ponteRispondiQui(); await attendi();
  check(!s.stato().PONTE_RISP && (await esegui(s, "pazienti")).no === "lavoro", "la scheda di un ordine: «lavoro», com'era");
  s = scheda({ ext: false });
  s.ponteRispondiQui(); await attendi();
  check(!s.stato().PONTE_RISP, "senza l'estensione (il bookmarklet): niente");
  const lista = Object.assign(new Panel(), { root: { activeElement: null }, log() {}, render() {} });
  s = scheda({ pannello: lista });
  s.ponteRispondiQui(); await attendi();
  check(!s.stato().PONTE_RISP && (await esegui(s, "pazienti")).ok, "la lista (PANNELLO): risponde lei, nessun risponditore in più");
}

console.log("\nnel codice vero, intorno");
check(/if \(!LAVORO && !PONTE_VALORI\) ponteRispondiQui\(\);/.test(S80) && /ponteRispondiQui\(panel\);/.test(pezzo(S80, "  function bootVista() {", "\n  }\n", "bootVista")),
  "80-avvio.js: le pagine «other» chiamano ponteRispondiQui, la vista con il suo pannello");
check(/const qui = !!PANNELLO && p\.ep === PANNELLO\.epDiQuesta\(\);/.test(S75), "pinDati legge la nascita solo dalla pagina del paziente vera (PANNELLO), mai da una pagina «vista»");
check(/const paginaDi = \(doc, url, ep\) => !!ep && classify\(doc\) === "patient"/.test(S75), "paginaFresca: solo una pagina «patient» vale come la sua pagina (non la dimissione)");

console.log(`\nponte-ogni-pagina: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
