#!/usr/bin/env node
/*
 * «Farmaci» nella Tabella esami (src/core/54-tabella-esami.js): la Terapia del telefono, partita dal PC.
 * Senza browser:
 *  1. la scheda c'è: Esami · Richieste · Farmaci, nell'intestazione del corpo;
 *  2. il comando è QUELLO del telefono: apriFarmaco, scegliPreferito e confermaFarmaco VERI di public/ponte/app.js e
 *     le funzioni del PC, con le stesse scatole (3.99.4), danno lo stesso oggetto (cmd, ep, voce, visti, rq);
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
// la riga della terapia: lo stesso pezzo sul telefono (test/nodo/farmaco-libero.mjs controlla che sia uguale)
const LIBERO_TEL = pezzo(APP, "  // ---- la riga della terapia: QUESTO pezzo", "  // ---- fine della riga della terapia ----");
// le scatole di una pagina Terapia con le tendine in maiuscolo (come le legge campiRigaTer: test/nodo/farmaco-libero.mjs)
const tend = (k, l, voci, val = null) => ({ k, l, tipo: "tendina", obbl: false, opz: voci.map((t) => ({ v: t, t })), vuota: true, val });
const CAMPI = [{ k: "DESCRIZIONE", l: "Descrizione", tipo: "testo", obbl: false, max: 200, val: "" }, { k: "QUANTITA", l: "Quantità", tipo: "testo", obbl: false, max: 10, val: "" },
  tend("UM", "UM", ["MG", "G", "FL"]), tend("SOMMINISTRAZIONE_VIA", "Via", ["EV", "IM", "OS"]), { ...tend("TERAPIA_DILUIZIONE_ID", "Diluizione", []), opz: [{ v: "1", t: "FISIOLOGICA 100 ML" }, { v: "2", t: "FISIOLOGICA 250 ML" }] },
  { k: "CONTINUA", l: "Continua", tipo: "spunta", obbl: false, val: false }, { k: "AL_BISOGNO", l: "Al bisogno", tipo: "spunta", obbl: false, val: false },
  { k: "FREQUENZA", l: "Frequenza", tipo: "testo", obbl: false, max: 4, val: "" }, { k: "DURATA", l: "Durata", tipo: "testo", obbl: false, max: 1, val: "1" }];
const FARMACI = pezzo(SRC, "  // ---- «Farmaci»: la Terapia del telefono, dal PC ----", "  // In fondo a ogni render() del pannello");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ------------------------------------------------------------------ 1. la scheda
console.log("1. la terza scheda");
{
  const tabellaTesta = new Function("TB", "esc", "tabellaSchede", `${funzione(SRC, "  function tabellaTesta(panel, fissa) {")}\nreturn tabellaTesta;`)({ scheda: "farmaci", suggerisci: false }, esc, () => ["esami", "richieste", "farmaci"]);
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
const P = new Function("esc", `${PURE}\nreturn { farmacoComando, farmacoDose, farmaciChiTesto, farmaciIncerto, farmaciEsito, FARM_NON_SO, terIniziali, terRiempiDose, terDaPreferito };`)(esc);
{
  check(/msg: \{ id, cmd, \.\.\.args, \.\.\.\(auto \? \{ auto: true \} : \{\}\), \.\.\.\(o\.rq \? \{ rq: o\.rq \} : \{\}\) \}/.test(APP),
    "il telefono manda { id, cmd, …args, rq } (chiediUna): il PC manda lo stesso senza `id`, che è solo della presa");
  // il telefono: apriFarmaco, scegliPreferito e confermaFarmaco così come sono, su uno stato finto; chiedi raccoglie il messaggio
  const telefono = new Function("S", "paziente", "chiedi", "esc", `const render = () => {}, nuovoRq = () => "rq-del-numero-1", terapieDalPc = () => {}, caricaTerapie = () => {}, gOffline = () => false, gMetti = () => null,
    avviso = () => {}, errDa = (d) => new Error(d.errore), nonSo = () => "", ATTESA_TERAPIA = 130e3, perFotogramma = (fn) => fn;
    ${LIBERO_TEL}
    ${funzione(APP, "  function apriFarmaco(ep) {")}\n${funzione(APP, "  function scegliPreferito(v) {")}\n${funzione(APP, "  async function confermaFarmaco(ep) {")}
    return { apriFarmaco, scegliPreferito, confermaFarmaco, terRiempiDose };`);
  const L = { ep: "700003", letto: 1, opz: {}, campi: CAMPI, righe: [{ prog: "101", descr: "A" }, { prog: "", descr: "B" }, { prog: "103", descr: "C" }], pref: [] };
  const um = { v: "FL", t: "FL" }, via = { v: "EV", t: "EV" }, im = { v: "IM", t: "IM" }, dil = { v: "1", t: "FISIOLOGICA 100 ML" };
  // [nome, preferito o testo scritto nella Descrizione, poi le scatole che il medico cambia]
  const casi = [
    ["un preferito pieno", { descr: "KETOROLAC TROMETAMINA 30 MG/1 ML FL", codice: "AIC0123", qta: "1", um, via, dil, continua: false, bisogno: true, freq: "8", durata: "1" }, () => {}],
    ["un preferito senza dose, poi «continua» e la durata", { descr: "SODIO CLORURO 0,9% 500 ML", codice: "", qta: "", um: null, via: null, dil: null, continua: false, bisogno: false, freq: "", durata: "" },
      (v) => { v.CONTINUA = true; v.DURATA = " 1"; v.SOMMINISTRAZIONE_VIA = via; }],
    ["scritto «furosemide 20mg» (la via EV di partenza)", "furosemide 20mg", () => {}],
    ["scritto «ceftriaxone 2 g ev in 100 ml sf» (la via e la diluizione restano nella descrizione)", "ceftriaxone 2 g ev in 100 ml sf", () => {}],
    ["scritto, poi la dose, la via e la frequenza cambiate nelle scatole", "furosemide 20mg", (v) => { v.QUANTITA = "40"; v.DESCRIZIONE = "  furosemide   20 mg fiale "; v.SOMMINISTRAZIONE_VIA = im; v.FREQUENZA = "8"; }],
  ];
  for (const [nome, v0, dose] of casi) {
    const raccolti = [];
    const S = { tf: null, terapie: new Map([["700003", L]]) };
    const chiedi = (cmd, args, tempo, auto, o) => { raccolti.push({ cmd, ...args, ...(auto ? { auto: true } : {}), ...(o.rq ? { rq: o.rq } : {}) }); return new Promise(() => {}); };
    const tel = telefono(S, () => ({ ep: "700003", nome: "ROSSI MARIO", breve: "ROSSI M.", prec: false }), chiedi, esc);
    tel.apriFarmaco("700003");
    let pc;
    if (typeof v0 === "string") {
      S.tf.val.DESCRIZIONE = v0; tel.terRiempiDose(CAMPI, S.tf.val, S.tf.toccati);
      pc = P.terIniziali(CAMPI); pc.DESCRIZIONE = v0; P.terRiempiDose(CAMPI, pc, new Set());
    } else { tel.scegliPreferito(JSON.parse(json(v0))); pc = P.terDaPreferito(CAMPI, JSON.parse(json(v0))).val; }
    dose(S.tf.val); dose(pc);
    tel.confermaFarmaco("700003");
    const comando = P.farmacoComando("700003", pc, L, "rq-del-numero-1");
    check(raccolti.length === 1 && json(raccolti[0]) === json(comando), `${nome}: ${json(comando)}`);
    check(comando.voce.nuovo === true && comando.voce.codice === "" && comando.voce.descr === comando.voce.descr.toUpperCase().replace(/Μ/g, "µ") && !("CODICE" in comando.voce.campi),
      `…${nome}: \`nuovo\`, senza codice (anche un preferito che l'aveva: mai la tendina dei farmaci), la descrizione in maiuscolo`);
  }
  {
    const v = P.terIniziali(CAMPI); v.DESCRIZIONE = "furosemide 20mg"; P.terRiempiDose(CAMPI, v, new Set());
    const x = P.farmacoComando("700003", v, L, "rq-1-2-3-4-5");
    check(x.voce.descr === "FUROSEMIDE 20MG" && x.voce.qta === "20" && x.voce.um.t === "MG" && x.voce.via.t === "EV" && x.voce.dil === null && json(x.voce.campi) === json({ QUANTITA: "20", UM: { v: "MG", t: "MG" }, SOMMINISTRAZIONE_VIA: via }),
      `«furosemide 20mg»: descrizione FUROSEMIDE 20MG, dose 20, unità MG, via EV (di partenza), diluizione vuota (${json(x.voce)})`);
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
  opz: { um: [{ v: "FL", t: "FL" }], via: [{ v: "EV", t: "EV" }], dil: [] }, campi: CAMPI };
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
    return { farmaciConferma, farmaciStato, farmaciTiene, farmaciInvio, tabellaTrattiene, farmacoComando, farmaciScrive, farmaciFoglio, farmaciAzione, farmaciRiepilogo, terIniziali,
      setTB: (x) => { TB = x; }, FARM: () => FARM };`;
  const f = new Function("ask", "sleep", "trTer", "nomeInPagina", "pannelloPonte", "pontePaziente", "pontePazienti", "ponteUrlPaziente", "param", "location",
    "ugualeTer", "tabellaDisegna", "copiaTesto", "hhmm", "esc", "crypto", "btoa", "document", "perFotogramma", "tabellaSchedaQui", code)(
    ask, (ms) => new Promise((r) => setTimeout(r, ms)), () => TRACCIA_FINTA, () => nomePagina, () => ({}), () => ({ ep: "700003", name: "ROSSI MARIO", url: PAZ }),
    () => [paz], (p) => p.url, (u, k) => new URL(u).searchParams.get(k), { href: PAZ },
    (a, b) => String(a).trim().toUpperCase() === String(b).trim().toUpperCase(), () => {}, async () => true, () => "11:52", esc, webcrypto, btoa, { getSelection: () => null },
    // (3.98.6) l'anteprima mentre si scrive: un «fotogramma» qui è un giro di setImmediate
    (fn) => { let t = 0; const f = () => { if (!t) t = setImmediate(() => { t = 0; fn(); }); }; f.ora = () => { clearImmediate(t); t = 0; fn(); }; return f; },
    () => true);
  const panel = { epDiQuesta: () => "700003", runState: "idle", ordini: [] };
  f.setTB({ ep: "700003", panel, host: { isConnected: true }, scheda: "farmaci", sovra, root: { activeElement: null, getSelection: () => null, contains: () => false, getElementById: () => null, querySelector: () => null } });
  const st = f.farmaciStato("700003");
  st.l = { ...LETTURA, pref: [] };
  st.tf = { ep: "700003", val: { ...f.terIniziali(CAMPI), DESCRIZIONE: "ketoprofene 160 mg fl", QUANTITA: "1", UM: { v: "FL", t: "FL" } }, toccati: new Set(), rq: "", stato: "", esito: null, copia: "", nuovo: false };
  return { f, panel, mandati, paz, rispondi: (r) => risolvi && risolvi(r) };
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
  check(d && json(d.d) === json(s.f.farmacoComando("700003", s.f.FARM().tf.val, s.f.FARM().l, d.d.rq)) && /^[\w-]{16}$/.test(d.d.rq), `il messaggio al service worker: ${json(d && d.d)}`);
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

// ------------------------------------------------------------------ 6. il farmaco scritto a mano (3.98.3)
console.log("\n6. il farmaco scritto a mano: il PC lo dice, il service worker lo porta, la scheda non chiede niente mentre si scrive");
{
  // il telefono lo manda solo a un PC che dice `libero` (un PC di prima toglieva `nuovo` e cercava nella tendina)
  const sw = pcFinto();
  await sw.ev("ponteCaricato");
  const sonda = await sw.ev("ponteRisposta")({}, { cmd: "terapie" });
  check(sonda && sonda.ok && sonda.dati && sonda.dati.libero === true && !sw.chiamate.length, `senza paziente, «terapie» dice che il PC sa inserire il farmaco scritto (${json(sonda)}), niente toccato`);
  check(!/tlibero|sceltaLiberaHtml|terapiaCerca/.test(APP) && /S\.tf = \{ ep, val: terIniziali\(l\.campi\)/.test(APP),
    "il telefono (3.99.4): niente riga «Inserisci» né tendina dei farmaci — il foglio sono le scatole della pagina (campi), la descrizione la prima");
  const voce = sw.ev("ponteTerapiaVoce");
  const lib = { descr: "FUROSEMIDE 20MG", codice: "", qta: "20", um: { v: "MG", t: "MG" }, via: { v: "EV", t: "EV" }, dil: null, continua: false, bisogno: false, nuovo: true };
  check(json(voce(lib)) === json({ descr: "FUROSEMIDE 20MG", codice: "", qta: "20", um: { v: "MG", t: "MG" }, via: { v: "EV", t: "EV" }, dil: null, continua: false, bisogno: false, nuovo: true }),
    "il service worker tiene `nuovo` (dalla 3.98.3), e il resto come prima");
  check(voce({ ...lib, codice: "AIC1" }) === null && !("nuovo" in voce({ ...lib, nuovo: "sì" })) && !("nuovo" in voce({ ...lib, nuovo: undefined })),
    "…scritto a mano con un codice: rifiutato; `nuovo` che non è true: non c'è");
  // (3.99.4) le scatole: solo nomi di campi, mai i tecnici né la descrizione, valori di forma giusta, solo scritto a mano
  const conCampi = { ...lib, campi: { QUANTITA: "20", UM: { v: "MG", t: "MG" }, TERAPIA_DILUIZIONE_ID: { v: "", t: "" }, CONTINUA: true, VELOCITA: "100" } };
  check(json(voce(conCampi).campi) === json(conCampi.campi), `il service worker tiene le scatole così come sono (${json(voce(conCampi).campi)})`);
  check(["CODICE", "TERAPIA_PROG", "PRINCIPIO_ATTIVO", "EPISODIO_ID", "ORIGINE", "DESCRIZIONE", "quantita", "X".repeat(41)].every((k) => voce({ ...lib, campi: { [k]: "1" } }) === null)
    && voce({ ...lib, nuovo: undefined, campi: { QUANTITA: "1" } }) === null && voce({ ...lib, campi: { QUANTITA: "x".repeat(201) } }) === null && voce({ ...lib, campi: ["QUANTITA"] }) === null,
    "…e rifiuta tutta la terapia con un campo tecnico (CODICE, TERAPIA_PROG…), la descrizione fra le scatole, un nome storto, un valore troppo lungo, o le scatole senza `nuovo`");
  const pul = sw.ev("ponteTerapiaPulita");
  const lunga = Array.from({ length: 450 }, (_, i) => ({ v: "u" + i, t: "unità " + i }));
  const letta = pul({ ep: "700003", righe: [], opz: { um: lunga, via: [], dil: [] }, campi: [{ k: "QUANTITA", l: "Quantità", tipo: "testo", max: 10, val: "" }, { k: "CODICE", l: "x", tipo: "testo", val: "" },
    { k: "UM", l: "UM", tipo: "tendina", opz: lunga, vuota: true, val: null }, { k: "VELOCITA", l: "Velocità ml/h", tipo: "testo", max: 6, val: "" }] });
  check(json(letta.campi.map((c) => c.k)) === json(["QUANTITA", "UM", "VELOCITA"]) && letta.campi[1].opz.length === 400 && letta.campi[1].taglio === true && letta.opz.um.length === 400,
    `la lettura per il telefono: le scatole passano (un tecnico no), le tendine fino a 400 voci (non più 60), e oltre lo dice («taglio»)`);
  // la stessa strada: il comando scritto a mano arriva alla scheda dietro con `nuovo`
  const D2 = { ...D, voce: lib, rq: "rq-scritto-a-mano-1" };
  const sw2 = pcFinto();
  await sw2.ev("ponteCaricato");
  const r2 = sw2.daScheda(11, { t: "ponteTerapiaDalPc", d: JSON.parse(json(D2)) });
  let id2 = 0;
  for (let i = 0; i < 400 && !id2; i++) { await giri(5); id2 = [...sw2.schede.keys()].find((k) => k !== 11 && sw2.schede.get(k).url === PAZ) || 0; }
  const chi2 = await sw2.ev("ponteLavoroDi")(id2);
  check(chi2 && chi2.ponteTerapia && json(chi2.ponteTerapia.voce) === json(lib), `da «Farmaci»: la scheda dietro riceve il farmaco scritto a mano così com'è (${json(chi2 && chi2.ponteTerapia && chi2.ponteTerapia.voce)})`);
  void r2;
}
{
  // la scheda «Farmaci» (3.99.4): le scatole; scrivere la descrizione non chiede niente, Dose e Unità la seguono
  const s = scheda();
  const f = s.f.FARM();
  f.tf = { ep: "700003", val: s.f.terIniziali(CAMPI), toccati: new Set(), rq: "", stato: "", esito: null, copia: "", nuovo: false };
  const scrivi = (testo) => { for (let i = 1; i <= testo.length; i++) s.f.farmaciScrive({ type: "input", target: { id: "tf_DESCRIZIONE", dataset: { tk: "DESCRIZIONE" }, value: testo.slice(0, i), type: "text", tagName: "INPUT" } }); };
  const prima = s.mandati.length;
  scrivi("furosemide 20mg");
  await new Promise((r) => setTimeout(r, 900));
  check(s.mandati.length === prima, `scritto «furosemide 20mg», lettera per lettera, e aspettato: nessuna richiesta (${s.mandati.length - prima})`);
  check(f.tf.val.QUANTITA === "20" && f.tf.val.UM.t === "MG" && f.tf.val.SOMMINISTRAZIONE_VIA.t === "EV", "Dose 20 e Unità MG dalla descrizione, la via EV di partenza");
  const html = s.f.farmaciFoglio(s.paz, f);
  const scatole = [...html.matchAll(/data-tk="(\w+)"/g)].map((m) => m[1]);
  check(json(scatole) === json(CAMPI.map((c) => c.k)) && /id="tf_DESCRIZIONE"[^>]*value="furosemide 20mg"/.test(html) && !/data-tf="(libero|cerca)"/.test(html),
    `il foglio: una scatola per campo, nell'ordine della pagina (${scatole.join(" · ")}); niente «Inserisci», niente «Cerca nella tendina»`);
  s.f.farmaciScrive({ type: "input", target: { id: "tf_QUANTITA", dataset: { tk: "QUANTITA" }, value: "25.000", type: "text", tagName: "INPUT" } });
  const no = s.f.farmaciRiepilogo(s.paz, f);
  check(/Le migliaia si scrivono senza punto: 25000/.test(no) && /data-tf="conferma" aria-disabled="true"/.test(no), "«25.000» nella Dose: detto, e «Conferma» spento");
  s.f.farmaciScrive({ type: "input", target: { id: "tf_QUANTITA", dataset: { tk: "QUANTITA" }, value: "40", type: "text", tagName: "INPUT" } });
  scrivi("furosemide 20mg fl");
  const riep = s.f.farmaciRiepilogo(s.paz, f);
  check(f.tf.val.QUANTITA === "40" && /<dt>Descrizione<\/dt><dd>FUROSEMIDE 20MG FL<\/dd><dt>Quantità<\/dt><dd>40<\/dd><dt>UM<\/dt><dd>MG<\/dd><dt>Via<\/dt><dd>EV<\/dd><dt>Diluizione<\/dt><dd>—<\/dd>/.test(riep)
    && /Nella descrizione c&#39;è 20MG, nei campi 40 MG/.test(riep) && /Allergie: nega/.test(riep) && !/aria-disabled/.test(riep),
    "la Dose toccata da lui resta 40; il riepilogo scatola per scatola, il divario detto piano (non blocca), le allergie come prima");
}

console.log(`\ntabella-farmaci: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
