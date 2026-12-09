#!/usr/bin/env node
/*
 * «Farmaci» nella Tabella esami (src/core/54-tabella-esami.js): la Terapia del telefono, partita dal PC.
 * Senza browser:
 *  1. la scheda c'è: Esami · Richieste · Farmaci, nell'intestazione del corpo;
 *  2. il comando è QUELLO del telefono: scegliFarmaco e confermaFarmaco VERI di public/ponte/app.js e le
 *     funzioni del PC, con gli stessi farmaci e le stesse dosi, danno lo stesso oggetto (cmd, ep, voce, visti, rq);
 *  3. il service worker VERO (extension/ponte-sw.js, in una vm, sul chrome finto) fa la STESSA strada per i due:
 *     lo stesso comando arrivato dal telefono (ponteRisposta) e da «Farmaci» (ponteTerapiaDalPc) chiede le stesse
 *     cose alle schede, apre la stessa scheda dietro, le dà lo stesso lavoro, annota «inviato» prima del clic, e
 *     risponde uguale; nessun iPhone associato;
 *  4. niente parte senza un episodio certo: farmaciIncerto, il service worker (un'altra pagina, un altro episodio),
 *     e «Conferma per …» nella scheda (nessun messaggio al service worker);
 *  5. il corpo sovrapposto resta aperto mentre la terapia parte (e finché il medico non ha visto l'esito).
 * (npm run test:nodo)
 */
import { webcrypto } from "node:crypto";
import { discoNuovo, swNuovo, leggi, giri } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const json = (x) => JSON.stringify(x);
const SRC = leggi("src/core/54-tabella-esami.js"), APP = leggi("../public/ponte/app.js");
const pezzo = (src, da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + da.length);
  if (i < 0 || j < 0) throw new Error("non trovato: " + da);
  return src.slice(i, j);
};
// una funzione intera, dalla sua prima riga alla graffa che la chiude (indentata di due spazi)
const funzione = (src, testa) => { const i = src.indexOf(testa); if (i < 0) throw new Error("non trovata: " + testa); return src.slice(i, src.indexOf("\n  }\n", i) + 4); };
const PURE = pezzo(SRC, "  // ---- la scheda «Farmaci»: le parti pure", "  // dove il riquadro può esserci");
const FARMACI = pezzo(SRC, "  // ---- «Farmaci»: la Terapia del telefono, dal PC ----", "  // In fondo a ogni render() del pannello");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ------------------------------------------------------------------ 1. la scheda
console.log("1. la terza scheda");
{
  const tabellaTesta = new Function("TB", "esc", `${funzione(SRC, "  function tabellaTesta(panel, fissa) {")}\nreturn tabellaTesta;`)({ scheda: "farmaci", suggerisci: false }, esc);
  const html = tabellaTesta({ selected: new Set() }, true);
  const schede = [...html.matchAll(/data-tbtab="(\w+)" aria-selected="(\w+)">([^<]+)</g)].map((m) => [m[1], m[2], m[3]]);
  check(json(schede.map((x) => x[2])) === json(["Esami", "Richieste", "Farmaci"]), `le schede, in ordine: ${schede.map((x) => x[2]).join(" · ")}`);
  check(json(schede.map((x) => x[1])) === json(["false", "false", "true"]) && /class="tbtab on" data-tbtab="farmaci"/.test(html), "«Farmaci» accesa come le altre (stessa classe, aria-selected)");
  check(/const html = rich \? tabellaRichieste\(panel\) : farm \? tabellaFarmaci\(panel\) : esami;/.test(SRC), "il corpo di «Farmaci» è tabellaFarmaci");
  check(/if \(k === "farmaci"\) \{ const f = farmaciStato\(\); if \(!f\.tf\) farmaciLeggi\(panel, !!f\.l\); \}/.test(SRC), "aprire «Farmaci» legge, come il tocco sulla scheda Terapia del telefono");
  check(/scheda: "esami",/.test(SRC), "si parte sempre dagli Esami");
}

// ------------------------------------------------------------------ 2. il comando del telefono
console.log("\n2. il comando è quello del telefono (public/ponte/app.js, le sue funzioni vere)");
const P = new Function(`${PURE}\nreturn { farmacoScelto, farmacoComando, farmacoDose, farmaciChiTesto, farmaciIncerto, farmaciEsito, FARM_NON_SO };`)();
{
  check(/msg: \{ id, cmd, \.\.\.args, \.\.\.\(auto \? \{ auto: true \} : \{\}\), \.\.\.\(o\.rq \? \{ rq: o\.rq \} : \{\}\) \}/.test(APP),
    "il telefono manda { id, cmd, …args, rq } (chiediUna): il PC manda lo stesso senza `id`, che è solo della presa");
  // il telefono: scegliFarmaco e confermaFarmaco così come sono, su uno stato finto; chiedi raccoglie il messaggio
  const telefono = new Function("S", "paziente", "chiedi", `const render = () => {}, nuovoRq = () => "rq-del-numero-1", terapieDalPc = () => {}, caricaTerapie = () => {},
    avviso = () => {}, errDa = (d) => new Error(d.errore), nonSo = () => "", ATTESA_TERAPIA = 130e3;
    ${funzione(APP, "  function scegliFarmaco(v) {")}\n${funzione(APP, "  async function confermaFarmaco(ep) {")}\nreturn { scegliFarmaco, confermaFarmaco };`);
  const L = { ep: "700003", letto: 1, opz: { um: [], via: [], dil: [] }, righe: [{ prog: "101", descr: "A" }, { prog: "", descr: "B" }, { prog: "103", descr: "C" }], pref: [] };
  const um = { v: "FL", t: "FL" }, via = { v: "EV", t: "EV" }, dil = { v: "1", t: "SF 100 ML" };
  const casi = [
    ["un preferito pieno", { descr: "KETOROLAC TROMETAMINA 30 MG/1 ML FL", codice: "AIC0123", qta: "1", um, via, dil, continua: false, bisogno: true, freq: "8", durata: "1" }, () => {}],
    ["una voce della tendina, poi la dose scritta (spazi intorno, frequenza vuota)", { descr: "KETOPROFENE 160 MG FL" },
      (v) => { v.qta = " 2 "; v.um = um; v.via = via; v.freq = "   "; v.durata = ""; }],
    ["un preferito senza dose, poi «continua» e la durata", { descr: "SODIO CLORURO 0,9% 500 ML", codice: "", qta: "", um: null, via: null, dil: null, continua: false, bisogno: false, freq: "", durata: "" },
      (v) => { v.continua = true; v.durata = " 1"; v.via = via; }],
  ];
  for (const [nome, v, dose] of casi) {
    const raccolti = [];
    const S = { tf: { ep: "700003", passo: "scegli", q: "", voci: null, qVoci: "", cerca: "", errVoci: "", v: null, altro: false, rq: "", stato: "", esito: null }, terapie: new Map([["700003", L]]) };
    const chiedi = (cmd, args, tempo, auto, o) => { raccolti.push({ cmd, ...args, ...(auto ? { auto: true } : {}), ...(o.rq ? { rq: o.rq } : {}) }); return new Promise(() => {}); };
    const tel = telefono(S, () => ({ ep: "700003", nome: "ROSSI MARIO", breve: "ROSSI M.", prec: false }), chiedi);
    tel.scegliFarmaco(JSON.parse(json(v)));
    dose(S.tf.v);
    tel.confermaFarmaco("700003");
    const pc = P.farmacoScelto(JSON.parse(json(v)));
    dose(pc);
    const comando = P.farmacoComando("700003", pc, L, "rq-del-numero-1");
    check(raccolti.length === 1 && json(raccolti[0]) === json(comando), `${nome}: ${json(comando)}`);
  }
  check(P.farmacoDose({ qta: "1", um: { v: "FL", t: "FL" }, via: { t: "EV" }, dil: null, bisogno: true }) === "1 FL · EV · al bisogno", "la dose in una riga, con le parole del telefono");
  check(P.farmaciChiTesto({ nome: "ROSSI MARIO", eta: 77, posto: "OBI 2" }) === "ROSSI MARIO · 77 anni · OBI 2", "chi è, con le parole del telefono");
}

// ------------------------------------------------------------------ 3. il service worker: la stessa strada
console.log("\n3. il service worker vero: dal telefono e da «Farmaci», la stessa strada");
const GEST = "https://smarthealth.multimedica.it/sa4pso/";
const PAZ = `${GEST}restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=700003`;
const TER = `${GEST}restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioTerapieImposta&MODALITA=PRESCRIZIONE&EPISODIO_ID=700003`;
function pcFinto() {
  const chiamate = [], schede = new Map([[11, { id: 11, url: PAZ, active: true, windowId: 1, index: 0, status: "complete" }]]);
  let prossima = 70;
  class PresaFinta { constructor() { this.readyState = 3; } send() {} close() {} addEventListener() {} }
  const sw = swNuovo(discoNuovo(), {
    chrome: () => ({
      runtime: { id: "abc", onMessage: { addListener() {} }, onStartup: { addListener() {} }, onInstalled: { addListener() {} }, getURL: (p) => "chrome-extension://abc/" + p,
        getManifest: () => ({ version: "3.96.6" }), getContexts: async () => [] },
      tabs: {
        query: async () => [...schede.values()].map((t) => ({ ...t })),
        get: async (id) => { if (!schede.has(id)) throw new Error("No tab with id: " + id); return { ...schede.get(id) }; },
        // la scheda del medico risponde come la scheda vera (ponteEsegui: il paziente e il suo indirizzo; ponteTerapiaSporca: no)
        sendMessage: async (id, m) => {
          chiamate.push(["sendMessage", id === 11 ? "medico" : "dietro", m.t, m.cmd || "", json(m.args || {})]);
          if (m.t === "ponteEsegui") return { ok: true, dati: { url: PAZ, paziente: "ROSSI MARIO" } };
          if (m.t === "ponteTerapiaSporca") return { sporca: false };
          return { ok: true };
        },
        create: async (o) => { const id = prossima++; schede.set(id, { id, url: o.url, active: !!o.active, windowId: 1, index: 1, status: "complete" }); chiamate.push(["create", json(o)]); return { id }; },
        update: async (id, o) => { const t = schede.get(id); if (t && o.url) t.url = o.url; chiamate.push(["update", id === 11 ? "medico" : "dietro", json(o)]); return { ...t }; },
        remove: async (id) => { schede.delete(id); chiamate.push(["remove", id === 11 ? "medico" : "dietro"]); },
        onRemoved: { addListener() {} }, onUpdated: { addListener() {} }, onActivated: { addListener() {} },
      },
      windows: { getLastFocused: async () => ({ id: 1 }), onFocusChanged: { addListener() {} }, WINDOW_ID_NONE: -1 },
      alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: { addListener() {} } },
    }),
    globali: () => ({
      WebSocket: PresaFinta, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, self: {}, setInterval: () => 0, clearInterval: () => {},
      PSA_CASSA: new Map(), PONTE_HOST_FISSO: "",
      ordLeggi: async () => [], sulGestionale: (u) => String(u || "").startsWith(GEST), leggibileOrd: () => true,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), KEY: (id) => "ref:" + id, REF_TTL: 6e5, stampaScelte: async () => ({ attiva: true }),
      ospite: async () => ({ ok: true }), stampaPdf: async () => ({ ok: true, esito: "stampato" }), ruotaDi: () => 0, altaDi: () => "", STAMPA_PDF_MAX: 15e6,
      segnaErrore: (...a) => chiamate.push(["segnaErrore", json(a)]),
    }),
  });
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "ponte-sw.js"]) sw.carica("extension/" + f);
  sw.chiamate = chiamate; sw.schede = schede;
  // un messaggio di una scheda (la pagina del medico, o quella dietro) al service worker, come chrome.runtime.onMessage
  sw.daScheda = (id, msg) => new Promise((ok) => {
    const t = sw.schede.get(id);
    const r = sw.ev("ponteDaPagina")(msg, { tab: { ...t }, url: t.url }, ok);
    if (r !== true) ok(undefined);
  });
  return sw;
}
const LETTURA = { ep: "700003", letto: 1, righe: [{ prog: "101", descr: "PARACETAMOLO 1000 MG FL", qta: "1", um: "FL", via: "EV", dil: "", continua: false, bisogno: false, freq: "", ora: "08:40" }],
  opz: { um: [{ v: "FL", t: "FL" }], via: [{ v: "EV", t: "EV" }], dil: [] } };
const RIGA = { prog: "102", descr: "KETOPROFENE 160 MG FL", qta: "1", um: "FL", via: "EV", dil: "", continua: false, bisogno: false, freq: "", ora: "11:52" };
const D = { cmd: "terapiaAggiungi", ep: "700003", voce: { descr: "KETOPROFENE 160 MG FL", codice: "", qta: "1", um: { v: "FL", t: "FL" }, via: { v: "EV", t: "EV" }, dil: null, continua: false, bisogno: false },
  visti: ["101"], rq: "rq-del-numero-1" };
// la scheda dietro, come 76-ponte-gestionale.js: chi sono, il pulsante «Terapia», «inviato» prima del clic, com'è andata
async function schedaDietro(sw, dopo = 0) {
  let id = 0;
  for (let i = 0; i < 400 && !id; i++) { await giri(5); id = [...sw.schede.keys()].find((k) => k !== 11 && sw.schede.get(k).url === PAZ) || 0; }
  const chi = await sw.ev("ponteLavoroDi")(id);
  const pagina = await sw.daScheda(id, { t: "ponteTerapiaPagina" });
  sw.schede.get(id).url = TER;
  const rqPrima = json((await sw.ev("ponteTerapiaRqTutti")())[D.rq] || null);
  const invio = await sw.daScheda(id, { t: "ponteTerapiaInvio", prima: ["101"] });
  const rqDopo = (await sw.ev("ponteTerapiaRqTutti")())[D.rq] || null;
  if (dopo) await giri(dopo);
  const fatto = await sw.daScheda(id, { t: "ponteTerapiaFatto", ok: true, riga: RIGA, lettura: { ...LETTURA, righe: [...LETTURA.righe, RIGA] } });
  return { chi, pagina, rqPrima, invio, rqDopo, fatto };
}
const pulisci = (r) => JSON.parse(json(r, (k, v) => (k === "letto" || k === "ts" ? 0 : v)));
const giro = async (come) => {
  const sw = pcFinto();
  await sw.ev("ponteCaricato");
  check(!sw.ev("pt.coppia") && !sw.ev("pt.sessione"), `${come}: nessun iPhone associato né collegato`);
  const r = come === "telefono" ? sw.ev("ponteRisposta")({}, JSON.parse(json(D))) : sw.daScheda(11, { t: "ponteTerapiaDalPc", d: JSON.parse(json(D)) });
  const dietro = await schedaDietro(sw);
  const risposta = await r;
  return { sw, dietro, risposta: pulisci(risposta), chiamate: sw.chiamate.filter((c) => c[0] !== "segnaErrore"), note: sw.ev("pt.registro").map((x) => x.testo) };
};
{
  const tel = await giro("telefono"), pc = await giro("pc");
  check(json(tel.chiamate) === json(pc.chiamate), `le stesse chiamate alle schede, nello stesso ordine (${pc.chiamate.length}): ${pc.chiamate.map((c) => c.slice(0, 4).join(" ")).join(" → ")}`);
  check(pc.chiamate.some((c) => c[0] === "create" && /"active":false/.test(c[1])) && pc.chiamate.some((c) => c[0] === "update" && c[1] === "dietro"),
    "una scheda dietro (mai davanti), sulla pagina del paziente");
  check(!pc.chiamate.some((c) => (c[0] === "update" || c[0] === "remove") && c[1] === "medico"), "la scheda del medico non si muove e non si chiude");
  const { traccia, ...lavoroPc } = pc.dietro.chi.ponteTerapia;
  check(json(tel.dietro.chi.ponteTerapia) === json(lavoroPc) && traccia === D.rq && !("traccia" in tel.dietro.chi.ponteTerapia),
    "la scheda dietro riceve lo stesso lavoro (in più, da «Farmaci», il numero della traccia)");
  check(json(pc.dietro.chi.ponteTerapia.voce) === json(D.voce) && json(pc.dietro.chi.ponteTerapia.visti) === json(D.visti) && pc.dietro.chi.ponteTerapia.cosa === "aggiungi",
    "il farmaco, la dose e le terapie viste arrivano alla scheda dietro così come li ha mandati il medico");
  check(JSON.parse(pc.dietro.rqPrima || "{}").fase === "corso" && JSON.parse(pc.dietro.rqPrima || "{}").ep === "700003" && pc.dietro.rqDopo && pc.dietro.rqDopo.fase === "inviato" && pc.dietro.invio.ok,
    "il numero della richiesta: «corso», poi «inviato» annotato PRIMA del clic su «Conferma»");
  check(json(tel.risposta) === json(pc.risposta) && pc.risposta.ok && pc.risposta.dati.riga.prog === "102", `la stessa risposta: ${json(pc.risposta).slice(0, 120)}…`);
  check(/dal telefono: confermata/.test(tel.note.join(" | ")) && /da «Farmaci» sul PC: confermata/.test(pc.note.join(" | ")), "il Registro del ponte dice da dove è partita");
  // lo stesso numero rimandato: la stessa risposta, nessuna scheda nuova
  const prima = pc.sw.chiamate.length;
  const ancora = await pc.sw.daScheda(11, { t: "ponteTerapiaDalPc", d: JSON.parse(json(D)) });
  check(ancora && ancora.ok && ancora.dati.riga.prog === "102" && pc.sw.chiamate.length === prima,
    "lo stesso numero rimandato da «Farmaci»: com'è andata (la riga confermata), niente rifatto — nessuna scheda, nessun clic");
  // le letture e la ricerca passano anche loro da ponteRisposta
  const sw = pcFinto();
  await sw.ev("ponteCaricato");
  const sconosciuto = await sw.daScheda(11, { t: "ponteTerapiaDalPc", d: { cmd: "ordina", ep: "700003" } });
  check(sconosciuto && sconosciuto.ok === false && /sconosciuto/.test(sconosciuto.errore) && !sw.chiamate.length, "da «Farmaci» solo i quattro comandi della Terapia: un altro (ordina) è rifiutato, niente toccato");
}

// ------------------------------------------------------------------ 4. niente senza un episodio certo
console.log("\n4. niente parte senza un episodio certo");
{
  const certo = { epPagina: "700003", epPannello: "700003", epTabella: "700003", trovato: true, pagina: true, nomePagina: "ROSSI MARIO", nomeElenco: "Rossi  Mario",
    uguale: (a, b) => a.replace(/\s+/g, " ").toUpperCase() === b.replace(/\s+/g, " ").toUpperCase() };
  check(P.farmaciIncerto(certo) === "", "episodio di pagina, pannello e riquadro uguali, paziente nell'elenco, stesso nome: certo");
  for (const [cosa, x] of [["senza episodio nell'indirizzo", { epPagina: "" }], ["il pannello ha un altro episodio", { epPannello: "700004" }], ["il riquadro è di un altro episodio", { epTabella: "700004" }],
    ["non nell'elenco del PC", { trovato: false }], ["dimesso", { dimesso: true }], ["senza l'indirizzo della sua pagina", { pagina: false }],
    ["il nome in testa non si legge", { nomePagina: "" }], ["un altro nome in testa", { nomePagina: "BIANCHI ANNA" }]]) {
    const perche = P.farmaciIncerto({ ...certo, ...x });
    check(!!perche, `${cosa}: «${perche}»`);
  }
  // il service worker: solo l'episodio della pagina che lo chiede
  const sw = pcFinto();
  await sw.ev("ponteCaricato");
  sw.schede.set(12, { id: 12, url: PAZ.replace("700003", "700099"), active: false, windowId: 1, index: 2, status: "complete" });
  const altro = await sw.daScheda(12, { t: "ponteTerapiaDalPc", d: JSON.parse(json(D)) });
  sw.schede.set(13, { id: 13, url: `${GEST}restrict/PsoPazientiAmbulatorio.do`, active: false, windowId: 1, index: 3, status: "complete" });
  const senza = await sw.daScheda(13, { t: "ponteTerapiaDalPc", d: JSON.parse(json(D)) });
  check(altro.ok === false && senza.ok === false && /episodio/.test(altro.errore) && !sw.chiamate.length && !Object.keys((await sw.ev("ponteTerapiaRqTutti")())).length,
    `il service worker rifiuta una pagina di un altro episodio, o senza episodio: «${altro.errore}» — nessuna scheda toccata, nessun numero annotato`);
}

// la scheda «Farmaci», con le sue funzioni vere: un TB finto, ask che raccoglie (e risponde quando si vuole)
const TRACCIA_FINTA = { nomiDa: (n) => (n ? [n] : []), passo: (fase, testo, dati) => ({ fase, testo, dati }), pulisci: (t) => String(t) };
function scheda({ nomePagina = "ROSSI MARIO", sovra = true } = {}) {
  const mandati = [];
  let risolvi = null;
  const ask = (m) => { mandati.push(m); if (m.t === "ponteTerapiaDalPc") return new Promise((r) => { risolvi = r; }); return Promise.resolve({ ok: true }); };
  const paz = { ep: "700003", nome: "ROSSI MARIO", breve: "ROSSI M.", omonimo: false, eta: 77, posto: "OBI 2", prec: false, allergie: { k: "nega", t: "Allergie: nega" } };
  const code = `let TB = null;\n${PURE}\n${FARMACI}\n${funzione(SRC, "  function tabellaTrattiene() {")}
    return { farmaciConferma, farmaciStato, farmaciTiene, farmaciInvio, tabellaTrattiene, farmacoComando, setTB: (x) => { TB = x; }, FARM: () => FARM };`;
  const f = new Function("ask", "sleep", "trTer", "nomeInPagina", "pannelloPonte", "pontePaziente", "pontePazienti", "ponteUrlPaziente", "param", "location",
    "ugualeTer", "tabellaDisegna", "copiaTesto", "hhmm", "esc", "crypto", "btoa", "document", code)(
    ask, (ms) => new Promise((r) => setTimeout(r, ms)), () => TRACCIA_FINTA, () => nomePagina, () => ({}), () => ({ ep: "700003", name: "ROSSI MARIO", url: PAZ }),
    () => [paz], (p) => p.url, (u, k) => new URL(u).searchParams.get(k), { href: PAZ },
    (a, b) => String(a).trim().toUpperCase() === String(b).trim().toUpperCase(), () => {}, async () => true, () => "11:52", esc, webcrypto, btoa, { getSelection: () => null });
  const panel = { epDiQuesta: () => "700003", runState: "idle", ordini: [] };
  f.setTB({ ep: "700003", panel, host: { isConnected: true }, scheda: "farmaci", sovra, root: { activeElement: null, getSelection: () => null, contains: () => false } });
  const st = f.farmaciStato("700003");
  st.l = { ...LETTURA, pref: [] };
  st.tf = { ep: "700003", passo: "dose", q: "", voci: null, qVoci: "", cerca: "", errVoci: "", v: { ...D.voce, freq: "", durata: "" }, altro: false, rq: "", stato: "", esito: null, copia: "", nuovo: false };
  return { f, panel, mandati, rispondi: (r) => risolvi && risolvi(r) };
}
{
  const s = scheda({ nomePagina: "BIANCHI ANNA" });
  await s.f.farmaciConferma(s.panel);
  check(!s.mandati.some((m) => m.t === "ponteTerapiaDalPc") && s.f.FARM().tf.esito && s.f.FARM().tf.esito.tono === "err" && /nome/.test(s.f.FARM().tf.esito.testo),
    `«Conferma per …» con un altro nome in testa alla pagina: niente al service worker, e lo dice («${s.f.FARM().tf.esito.testo}»)`);
}

// ------------------------------------------------------------------ 5. il corpo resta aperto mentre parte
console.log("\n5. il corpo sovrapposto resta aperto mentre la terapia parte");
{
  const s = scheda();
  check(!s.f.tabellaTrattiene(), "prima: niente lo trattiene (il puntatore fuori lo chiuderebbe)");
  const p = s.f.farmaciConferma(s.panel);
  await giri(3);
  const d = s.mandati.find((m) => m.t === "ponteTerapiaDalPc");
  check(d && json(d.d) === json(s.f.farmacoComando("700003", s.f.FARM().tf.v, s.f.FARM().l, d.d.rq)) && /^[\w-]{16}$/.test(d.d.rq), `il messaggio al service worker: ${json(d && d.d)}`);
  check(s.mandati.findIndex((m) => m.t === "tracciaInizia") >= 0 && s.mandati.findIndex((m) => m.t === "tracciaInizia") < s.mandati.indexOf(d), "la traccia si apre prima dell'invio, col numero della richiesta");
  check(s.f.farmaciInvio() && s.f.farmaciTiene() && s.f.tabellaTrattiene(), "mentre parte: il corpo resta aperto (puntatore fuori, clic fuori, Esc, il fuoco che esce)");
  check(/if \(TB && TB\.sovra && fuoriDaNoi\(e\) && !farmaciInvio\(\)\) tabellaChiudiSovra\(\);/.test(SRC) && /e\.key === "Escape" && TB\.sovra && fuoriDaNoi\(e\) && !farmaciInvio\(\)/.test(SRC)
    && /if \(farmaciInvio\(\)\) return;/.test(SRC) && /\(r\.bottom < 0 \|\| r\.top > innerHeight\) && !tabellaTrattiene\(\)/.test(SRC) && /!tabellaPuntoDentro\(\) && !tabellaTrattiene\(\)\) tabellaChiudiSovra/.test(SRC),
    "nel codice: il clic fuori, Esc (dentro e fuori), lo scorrimento e il fuoco che esce non chiudono mentre parte");
  s.rispondi({ ok: true, dati: { ...LETTURA, righe: [...LETTURA.righe, RIGA], riga: RIGA } });
  await p;
  const tf = s.f.FARM().tf;
  check(tf.esito.tono === "ok" && tf.esito.testo === "Confermata" && !tf.stato && s.f.FARM().l.righe.length === 2, "finita: «Confermata», e la lettura nuova con la terapia");
  check(tf.nuovo && s.f.tabellaTrattiene(), "l'esito arrivato col corpo aperto: resta aperto finché il puntatore non ci torna sopra");
  tf.nuovo = false;
  check(!s.f.tabellaTrattiene(), "visto l'esito: si chiude come sempre");
  const fine = s.mandati.find((m) => m.t === "tracciaFine");
  check(fine && fine.id === d.d.rq && fine.esito === "confermata", "la traccia finisce col suo esito");
}
{
  const s = scheda();
  const p = s.f.farmaciConferma(s.panel);
  await giri(3);
  s.rispondi({ ok: false, perso: true });
  await p;
  const tf = s.f.FARM().tf;
  check(tf.esito.tono === "warn" && tf.esito.testo === P.FARM_NON_SO && tf.rq, "nessuna risposta: «Non so se la terapia è andata…», e il numero resta (mai una seconda alla cieca)");
  check(P.farmaciEsito({ ok: false, errore: "Errore grave: la pagina delle terapie sul PC è di un altro paziente — niente confermato" }).fine === "errore"
    && P.farmaciEsito({ ok: false, errore: "Non confermata: x" }).fine === "fermo" && P.farmaciEsito({ ok: false, incerto: true, errore: "x" }).fine === "tocca al medico",
    "la fine della traccia: errore grave → errore, non confermata → fermo, non si sa → tocca al medico");
}

console.log(`\ntabella-farmaci: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
