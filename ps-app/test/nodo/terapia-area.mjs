#!/usr/bin/env node
/*
 * La Terapia dal telefono (e da «Farmaci» sul PC) (3.98.4), senza browser:
 *  1. «SF 500cc», dose 500 · ml · EV, scritto a mano: dal telefono (apriFarmaco, le scatole e confermaFarmaco VERI di
 *     public/ponte/app.js, 3.99.4) e da «Farmaci» (le funzioni VERE di 54-tabella-esami.js) lo stesso comando, `nuovo`,
 *     descrizione «SF 500CC» com'è scritta, dose 500 nell'unità ml della pagina d'esempio; il service worker VERO lo
 *     porta così alla scheda dietro; e nel motore (85-terapia.js) un farmaco `nuovo` non arriva mai alla tendina —
 *     il «non è nella tendina» è solo della strada della tendina (il motore sulla pagina d'esempio, in Chromium:
 *     test/terapia-libera.mjs);
 *  2. il gestionale sul PC su un'altra area: la scheda dietro (terapiaAltraArea, 76-ponte-gestionale.js, la funzione
 *     VERA) lo dice solo se è certa — l'area in testa e quella del paziente, tutt'e due note e diverse —, coi nomi;
 *     se no la frase di sempre; 2b (3.99.4) i tre casi senza un pulsante da premere (senzaPulsanteTer, linkTerapia,
 *     terapiaSpenta, sulle pagine d'esempio paziente-1 e paziente-sola-lettura, nel DOM finto): un'altra area, il
 *     pulsante spento (sola lettura: mai premuto), il pulsante che non c'è — ognuno con la sua frase, e il caso nel
 *     Registro e nella traccia;
 *  3. il service worker VERO: la lettura, la ricerca e l'aggiunta fermate dall'area dicono la frase precisa coi due
 *     nomi (e `area` per il bottone del telefono); incerto: la frase di prima; un'area detta DOPO il pulsante
 *     (la pagina Terapia aperta) non vale; il numero della terapia resta aperto — lo stesso rq si rifà, da capo, e
 *     una volta sola — anche passando dalla sessione del telefono (ponteComandoOra); un altro «non confermata» no;
 *  4. il telefono: sotto la frase il bottone «Passa il PC all'area «Bassa»» e la riga per le schede del PC; il tocco
 *     manda areaApri (con `terapia`) e nient'altro; passato, niente si rimanda da sé; il «Conferma» dopo, del medico,
 *     ha lo STESSO rq; la scheda del PC (ponteAreaApri) col tocco della Terapia passa all'area anche se la sua pagina
 *     c'è; «Farmaci» sul PC: la stessa frase, senza bottone.
 * (npm run test:nodo)
 */
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { discoNuovo, swNuovo, leggi, giri } from "./chrome-finto.mjs";
import { paginaTerapie } from "../fixtures/terapie.mjs";
import { parse, pezzi } from "./dom-modulo.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const json = (x) => JSON.stringify(x);
const SRC54 = leggi("src/core/54-tabella-esami.js"), APP = leggi("../public/ponte/app.js"), S76 = leggi("src/core/76-ponte-gestionale.js"), S85 = leggi("src/core/85-terapia.js"), S10 = leggi("src/core/10-pagine.js");
const pezzo = (src, da, a) => { const i = src.indexOf(da), j = src.indexOf(a, i + da.length); if (i < 0 || j < 0) throw new Error("non trovato: " + da); return src.slice(i, j); };
const funzione = (src, testa) => { const i = src.indexOf(testa); if (i < 0) throw new Error("non trovata: " + testa); return src.slice(i, src.indexOf("\n  }\n", i) + 4); };
const riga = (src, testa) => { const i = src.indexOf(testa); if (i < 0) throw new Error("non trovata: " + testa); return src.slice(i, src.indexOf("\n", i) + 1); };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LIBERO_TEL = pezzo(APP, "  // ---- la riga della terapia: QUESTO pezzo", "  // ---- fine della riga della terapia ----");
const PURE = pezzo(SRC54, "  // ---- la scheda «Farmaci»: le parti pure", "  // dove il riquadro può esserci");
const P = new Function("esc", `${PURE}\nreturn { farmacoComando, farmaciEsito, terIniziali, terRiempiDose };`)(esc);
// le scatole della pagina Terapia d'esempio (test/fixtures/terapie.mjs), come le legge il PC (campiRigaTer, la funzione vera, nel DOM finto)
const F85 = pezzi(S85, ["normTer", "vociTer", "OPZ_TER_MAX", "TECNICI_TER", "TESTO_TER", "titoloColonnaTer", "scrittaCampoTer", "campiRigaTer"]);
const CAMPI = F85.campiRigaTer(parse(paginaTerapie({ ep: "700003", nome: "ROSSI MARIO" })).querySelector('form[name="EpisodioTerapia"]'), "1");
const OPZ = Object.fromEntries([["um", "UM"], ["via", "SOMMINISTRAZIONE_VIA"], ["dil", "TERAPIA_DILUIZIONE_ID"]].map(([a, k]) => [a, CAMPI.find((c) => c.k === k).opz]));
const ML = OPZ.um.find((o) => o.t === "ml"), EV = OPZ.via.find((o) => o.t === "ev");

// il telefono: le funzioni vere, su uno stato finto; chiedi raccoglie i comandi e risponde con `risposte`
function telefonoNuovo(risposte = {}) {
  const S = { tf: null, terapie: new Map(), terArea: new Map(), scarto: 0 };
  const mandati = [], avvisi = [];
  let n = 0;
  const chiedi = (cmd, args, tempo, auto, o) => {
    mandati.push({ cmd, ...args, ...(auto ? { auto: true } : {}), ...(o && o.rq ? { rq: o.rq } : {}) });
    const r = risposte[cmd];
    if (!r) return new Promise(() => {});
    const x = typeof r === "function" ? r(mandati[mandati.length - 1]) : r;
    return x.ok ? Promise.resolve(x.dati) : Promise.reject(t.errDa(x));
  };
  const paz = { ep: "700003", nome: "ROSSI MARIO", breve: "ROSSI M.", prec: false, eta: 77, posto: "OBI 2", allergie: { k: "nega", t: "Allergie: nega" } };
  const t = new Function("S", "chiedi", "paziente", "avvisi", "esc", `const render = () => {}, nuovoRq = () => "rq-telefono-" + (++globalThis.__nrq), terapieDalPc = () => {}, caricaTerapie = () => {}, gOffline = () => false, gMetti = () => null,
    avviso = (t) => avvisi.push(t), nonSo = () => "non so", aggiornaLista = () => Promise.resolve(), ATTESA_TERAPIA = 130e3, ATTESA_AREA = 90e3;
    const chi = (p) => [p.nome, Number.isInteger(p.eta) ? p.eta + " anni" : "", p.posto].filter(Boolean).join(" · ");
    const allergieHtml = (p) => (p && p.allergie ? "<div>" + esc(p.allergie.t) + "</div>" : "");
    const perFotogramma = (fn) => fn;
    ${LIBERO_TEL}
    ${pezzo(APP, "  const errDa = ", "  // Un comando al PC. `auto`")}
    ${funzione(APP, "  function apriFarmaco(ep) {")}\n${funzione(APP, "  async function confermaFarmaco(ep) {")}
    ${funzione(APP, "  function terAreaMetti(ep, e) {")}\n${funzione(APP, "  async function areaTerapia(ep) {")}\n${funzione(APP, "  function terAreaHtml(ep, dopo = \"\") {")}
    ${funzione(APP, "  function riepilogoHtml(p, f) {")}
    // (il medico scrive la descrizione nella sua scatola: Dose e Unità la seguono, come scriveScatola)
    const scrivi = (d) => { S.tf.val.DESCRIZIONE = d; terRiempiDose(S.terapie.get(S.tf.ep).campi, S.tf.val, S.tf.toccati); };
    return { apriFarmaco, scrivi, confermaFarmaco, terVoce, areaTerapia, terAreaHtml, riepilogoHtml, errDa };`)(S, chiedi, (ep) => (ep === paz.ep ? paz : null), avvisi, esc);
  S.terapie.set("700003", { ep: "700003", letto: 1, opz: OPZ, campi: CAMPI, righe: [{ prog: "101", descr: "PARACETAMOLO 1000 MG FL" }], pref: [] });
  t.apriFarmaco("700003");
  return { S, t, mandati, avvisi, paz };
}
globalThis.__nrq = 0;

// ------------------------------------------------------------------ 1. «SF 500cc»
console.log("1. «SF 500cc», dose 500 · ml · EV: scritto a mano, dal telefono e da «Farmaci»");
const tel1 = telefonoNuovo();
{
  const { S, t, mandati } = tel1;
  // il medico scrive «SF 500cc» nella scatola Descrizione: Dose 500, Unità ml (cc è ml), la via EV di partenza
  t.scrivi("SF 500cc");
  const x = S.tf.val;
  check(x.QUANTITA === "500" && json(x.UM) === json(ML) && json(x.SOMMINISTRAZIONE_VIA) === json(EV) && x.TERAPIA_DILUIZIONE_ID === null,
    `le scatole: Dose ${x.QUANTITA} · Unità ${x.UM && x.UM.t} · Via ${x.SOMMINISTRAZIONE_VIA && x.SOMMINISTRAZIONE_VIA.t} · Diluizione vuota — la voce «ml» della pagina d'esempio`);
  t.confermaFarmaco("700003");
  const m = mandati.find((y) => y.cmd === "terapiaAggiungi");
  check(m && m.voce.nuovo === true && m.voce.descr === "SF 500CC" && m.voce.codice === "" && m.voce.qta === "500" && json(m.voce.um) === json(ML) && json(m.voce.via) === json(EV) && m.voce.dil === null
    && json(m.voce.campi) === json({ QUANTITA: "500", UM: ML, SOMMINISTRAZIONE_VIA: EV }),
    `il comando del telefono: ${json(m && m.voce)}`);
  const pv = P.terIniziali(CAMPI);
  pv.DESCRIZIONE = "SF 500cc"; P.terRiempiDose(CAMPI, pv, new Set());
  const c = P.farmacoComando("700003", pv, { righe: [{ prog: "101" }], campi: CAMPI }, m.rq);
  check(json({ ...c }) === json({ cmd: "terapiaAggiungi", ep: m.ep, voce: m.voce, visti: m.visti, rq: m.rq }), "«Farmaci» sul PC: lo stesso comando, byte per byte");
  check(!/Nella descrizione/.test(t.riepilogoHtml(tel1.paz, S.tf)), "il riepilogo: «SF 500CC» nella descrizione e 500 ml nei campi sono la stessa dose — nessun avviso");
}
// il motore: un farmaco `nuovo` scrive la descrizione e i campi e torna; la tendina (e il suo «non è nella tendina») viene dopo
{
  const riempi = funzione(S85, "  async function riempiTerapia(form, v, inizio) {");
  const iNuovo = riempi.indexOf("if (v.nuovo) {"), iRitorno = riempi.indexOf("return { ok: true, testo: v.qta || v.um || v.via ?"), iTendina = riempi.indexOf("const voci = await tendinaTerapia(d, q);"),
    iNonC = riempi.indexOf("non è nella tendina");
  check(iNuovo > 0 && iRitorno > iNuovo && iTendina > iRitorno && iNonC > iTendina, "riempiTerapia: con `nuovo` la descrizione si scrive e si torna PRIMA della tendina; «non è nella tendina» solo dopo una ricerca");
  check(/if \(v\.nuovo\) \{\n      const x = await liberoTer\(form, n, d, v, scrive\);\n      if \(x\) return x;\n      const c = await campiTer\(form, n, v, scrive\);\n      if \(c\) return c;\n      return /.test(riempi),
    "…e ogni strada del ramo `nuovo` ritorna (liberoTer, campiTer, «controlla e premi Conferma»)");
}

// ------------------------------------------------------------------ il service worker vero (come tabella-farmaci.mjs)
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
        getManifest: () => ({ version: "3.98.4" }), getContexts: async () => [] },
      tabs: {
        query: async () => [...schede.values()].map((t) => ({ ...t })),
        get: async (id) => { if (!schede.has(id)) throw new Error("No tab with id: " + id); return { ...schede.get(id) }; },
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
  sw.daScheda = (id, msg) => new Promise((ok) => {
    const t = sw.schede.get(id);
    const r = sw.ev("ponteDaPagina")(msg, { tab: { ...t }, url: t.url }, ok);
    if (r !== true) ok(undefined);
  });
  // la scheda dietro, appena nata sulla pagina del paziente (la prima che non c'era)
  sw.dietro = async (dopo = new Set()) => {
    let id = 0;
    for (let i = 0; i < 400 && !id; i++) { await giri(5); id = [...sw.schede.keys()].find((k) => k !== 11 && !dopo.has(k) && sw.schede.get(k).url === PAZ) || 0; }
    return id;
  };
  return sw;
}
const LETTURA = { ep: "700003", letto: 1, righe: [{ prog: "101", descr: "PARACETAMOLO 1000 MG FL", qta: "1", um: "fl", via: "ev", dil: "", continua: false, bisogno: false, freq: "", ora: "08:40" }],
  opz: { um: OPZ.um, via: OPZ.via, dil: OPZ.dil } };
const RIGA = { prog: "102", descr: "SF 500CC", qta: "500", um: "ml", via: "ev", dil: "", continua: false, bisogno: false, freq: "", ora: "11:52" };
const VOCE = tel1.mandati.find((y) => y.cmd === "terapiaAggiungi").voce;
const D = { cmd: "terapiaAggiungi", ep: "700003", voce: VOCE, visti: ["101"], rq: "rq-sf500cc-0001" };
const AREA = { k: "bassa", da: "Alta intensità", a: "Bassa" };
const PRECISA = "Sul PC è aperta l'area «Alta intensità»: questo paziente è in «Bassa». La terapia si può scrivere solo dall'area giusta.";
// la scheda dietro fa il suo giro fino in fondo (pulsante, «inviato», confermata)
async function dietroBene(sw, id) {
  await sw.ev("ponteLavoroDi")(id);
  await sw.daScheda(id, { t: "ponteTerapiaPagina" });
  sw.schede.get(id).url = TER;
  await sw.daScheda(id, { t: "ponteTerapiaInvio", prima: ["101"] });
  return sw.daScheda(id, { t: "ponteTerapiaFatto", ok: true, riga: RIGA, lettura: { ...LETTURA, righe: [...LETTURA.righe, RIGA] } });
}
// …o si ferma sulla pagina del paziente, senza il pulsante «Terapia» (prima di ogni clic)
async function dietroFerma(sw, id, esito) {
  const chi = await sw.ev("ponteLavoroDi")(id);
  await sw.daScheda(id, { t: "ponteTerapiaFatto", ok: false, ...esito });
  return chi;
}
{
  for (const come of ["telefono", "pc"]) {
    const sw = pcFinto();
    await sw.ev("ponteCaricato");
    const r = come === "telefono" ? sw.ev("ponteRisposta")({}, JSON.parse(json(D))) : sw.daScheda(11, { t: "ponteTerapiaDalPc", d: JSON.parse(json(D)) });
    const id = await sw.dietro();
    const chi = await sw.ev("ponteLavoroDi")(id);
    check(chi.ponteTerapia && chi.ponteTerapia.cosa === "aggiungi" && json(chi.ponteTerapia.voce) === json(VOCE),
      `${come}: il service worker porta «SF 500CC» alla scheda dietro così com'è, scritto a mano (${json(chi.ponteTerapia && chi.ponteTerapia.voce)})`);
    await dietroBene(sw, id);
    const x = await r;
    check(x && x.ok && x.dati.riga.descr === "SF 500CC" && x.dati.riga.qta === "500", `${come}: «Confermata», la riga «SF 500CC» 500 ml`);
  }
}

// ------------------------------------------------------------------ 2. la scheda dietro: l'area, solo se è certa
console.log("\n2. la scheda dietro: «un'altra area» solo se è certa (terapiaAltraArea, 76-ponte-gestionale.js)");
const altraArea = (testa, membri) => {
  const ctx = vm.createContext({
    areaInTesta: () => testa, areeLeggi: () => ({ membri }),
    titoloArea: (k, label) => ({ alta: "Alta intensità", obi: "OBI", bassa: "Bassa", minori: "Codici minori" }[k] || label || ""),
    areaVaiNome: (k) => ({ alta: "Alta intensità", obi: "OBI", bassa: "Bassa", minori: "Codici minori" }[k] || String(k).replace(/^x:/, "")),
    document: {},
  });
  vm.runInContext(funzione(S76, "  function terapiaAltraArea(ep) {") + "\nglobalThis.f = terapiaAltraArea;", ctx);
  return ctx.f("700003");
};
{
  const a = altraArea({ k: "alta", label: "AREA ALTA INTENSITA'" }, { 700003: { k: "bassa" } });
  check(a && a.testo === PRECISA && a.k === "bassa" && a.da === "Alta intensità" && a.a === "Bassa", `in testa l'Alta, il paziente nella Bassa: «${a && a.testo}»`);
  check(altraArea(null, { 700003: { k: "bassa" } }) === null, "l'area in testa non si legge: non si sa (la frase di sempre)");
  check(altraArea({ k: "alta", label: "AREA ALTA INTENSITA'" }, {}) === null, "l'area del paziente non la sa nessuna lista: non si sa");
  check(altraArea({ k: "bassa", label: "AREA MEDIA - BASSA INTENSITA'" }, { 700003: { k: "bassa" } }) === null, "la stessa area: il perché è un altro (la frase di sempre)");
}

// ------------------------------------------------------------------ 2b. nessun pulsante da premere: tre casi
console.log("\n2b. senza un pulsante «Terapia» da premere: un'altra area, spento (sola lettura), assente — sulle pagine d'esempio");
{
  const SOLA = "il gestionale mostra questo paziente in sola lettura: il pulsante «Terapia» è spento. Aprilo sul PC: se è grigio anche lì, non dipende da PS Assist.";
  // le funzioni vere (85-terapia.js e 76-ponte-gestionale.js) su una pagina d'esempio nel DOM finto; il Registro e la traccia raccolti
  const prova = (file, { testa = null, membri = {} } = {}) => {
    const document = parse(leggi("esempi-gestionale/" + file)), registro = [], traccia = [];
    const param = (u, k) => { try { return new URL(u, "https://g.invalid/").searchParams.get(k); } catch { return null; } };
    const f = new Function("document", "param", "segnaErrore", "terT", "areaInTesta", "areeLeggi", "titoloArea", "areaVaiNome",
      `${funzione(S10, "  function pulsanteAcceso(a) {")}
      ${["  const normTer = ", "  function linkTerapia(", "  function terapiaSpenta(", "  const TERAPIA_SPENTA = "].map((t) => t.includes("function") ? funzione(S85, t) : riga(S85, t)).join("\n")}
      ${funzione(S76, "  function terapiaAltraArea(ep) {")}\n${funzione(S76, "  function senzaPulsanteTer(ep, quale) {")}
      return { linkTerapia, terapiaSpenta, senzaPulsanteTer };`)(document, param, (tipo, dati) => registro.push([tipo, dati]), (...a) => traccia.push(a),
      () => testa, () => ({ membri }), (k, l) => ({ alta: "Alta intensità", bassa: "Bassa" }[k] || l), (k) => ({ alta: "Alta intensità", bassa: "Bassa" }[k] || k));
    return { f, registro, traccia, document };
  };
  // (1) il pulsante c'è, acceso: linkTerapia lo dà, niente da dire
  const ok1 = prova("paziente-1.html");
  check(!!ok1.f.linkTerapia("700001") && !ok1.f.terapiaSpenta("700001"), "paziente-1: il pulsante «Terapia» c'è, acceso (class=\"myButton\", il suo href): si preme");
  // (2) spento: la pagina in sola lettura — linkTerapia non lo dà MAI, la frase vera, il caso nel Registro e nella traccia
  const sp = prova("paziente-sola-lettura.html");
  const a = sp.document.querySelector('a[title="Apri Terapia"]');
  check(a && a.getAttribute("class") === "myButtonDisable" && a.hasAttribute("disabled") && a.getAttribute("href") === "#" && sp.document.querySelectorAll("textarea[readonly]").length >= 4,
    "paziente-sola-lettura: «Apri Terapia» c'è ma spento (myButtonDisable, disabled, href=\"#\", grigio), i campi di testo in sola lettura");
  const r2 = sp.f.senzaPulsanteTer("700001", "Terapia");
  check(sp.f.linkTerapia("700001") === null && r2.testo === SOLA && !r2.area && r2.perche === "pulsante spento", `spento: niente da premere, e la frase «${r2.testo}»`);
  check(json(sp.registro) === json([["terapia pulsante", { caso: "pulsante spento", pulsante: "Terapia" }]]) && sp.traccia.some((x) => /spento/.test(x[1]) && x[2].caso === "pulsante spento"),
    "il caso nel Registro degli errori («terapia pulsante», caso «pulsante spento») e nella traccia — niente del paziente");
  check(SOLA.length + "Non confermata: ".length <= 170 && `Non confermata: ${SOLA}`.length > 0, `la frase sta nei 160 caratteri che il service worker tiene (${SOLA.length})`);
  // un pulsante acceso col suo href ma «disabled» (non deve succedere, ma): mai premuto
  const strano = prova("paziente-1.html");
  strano.document.querySelector('a[title="Apri Terapia"]').attrs.disabled = "";
  check(strano.f.linkTerapia("700001") === null && strano.f.terapiaSpenta("700001"), "un pulsante col suo indirizzo ma «disabled»: spento, mai premuto");
  const aria = prova("paziente-1.html");
  aria.document.querySelector('a[title="Apri Terapia"]').attrs["aria-disabled"] = "true";
  check(aria.f.linkTerapia("700001") === null && aria.f.terapiaSpenta("700001"), "…o aria-disabled=\"true\": spento, mai premuto");
  check(!/spentoTer/.test(S85) && (S85.match(/pulsanteAcceso\(a\)/g) || []).length === 2,
    "acceso o spento: un solo giudizio, pulsanteAcceso (10-pagine.js) — lo stesso degli ordini e della Tabella");
  // (3) assente: la frase di sempre
  const as = prova("paziente-1.html");
  const t = as.document.querySelector('a[title="Apri Terapia"]');
  t.padre.figli = t.padre.figli.filter((x) => x !== t);
  const r3 = as.f.senzaPulsanteTer("700001", "Terapia");
  check(r3.testo === "nella pagina del paziente sul PC non c'è il pulsante «Terapia»" && r3.perche === "pulsante assente" && as.registro[0][1].caso === "pulsante assente",
    `assente: la frase di sempre («${r3.testo}»), e «pulsante assente» nel Registro`);
  // (1) un'altra area, certa: la sua frase, anche se il pulsante fosse spento
  const ar = prova("paziente-sola-lettura.html", { testa: { k: "alta", label: "AREA ALTA INTENSITA'" }, membri: { 700001: { k: "bassa" } } });
  const r1 = ar.f.senzaPulsanteTer("700001", "Terapia");
  check(r1.testo === "Sul PC è aperta l'area «Alta intensità»: questo paziente è in «Bassa». La terapia si può scrivere solo dall'area giusta." && json(r1.area) === json({ k: "bassa", da: "Alta intensità", a: "Bassa" })
    && ar.registro[0][1].caso === "altra area", "un'altra area, certa: la frase dell'area (col bottone sul telefono), «altra area» nel Registro");
  const S = funzione(S76, "  async function ponteTerapiaQui() {");
  check((S.match(/if \(!a\) return fine\(senzaPulsanteTer\(c\.ep, "(Terapia|Prescrizione)"\)\);/g) || []).length === 2,
    "ponteTerapiaQui: senza un pulsante da premere (la pagina del paziente, e la Terapia tenuta) chiede a senzaPulsanteTer, prima di ogni clic");
}

// ------------------------------------------------------------------ 3. il service worker: la frase, `area`, il numero aperto
console.log("\n3. il service worker vero: la frase precisa, il bottone, il numero che resta aperto");
{
  // la lettura
  const sw = pcFinto();
  await sw.ev("ponteCaricato");
  const r = sw.ev("ponteRisposta")({}, { cmd: "terapie", ep: "700003" });
  await dietroFerma(sw, await sw.dietro(), { testo: PRECISA, area: AREA });
  const x = await r;
  check(x && !x.ok && x.errore === PRECISA && json(x.area) === json(AREA), `la lettura: «${x && x.errore}», con l'area per il bottone`);
  // la ricerca
  const r2 = sw.ev("ponteRisposta")({}, { cmd: "terapiaCerca", ep: "700003", q: "sf 500" });
  await dietroFerma(sw, await sw.dietro(), { testo: PRECISA, area: AREA });
  const y = await r2;
  check(y && !y.ok && y.errore === PRECISA && json(y.area) === json(AREA), `la ricerca: «${y && y.errore}»`);
  // incerto: la frase di sempre, nessun bottone
  const r3 = sw.ev("ponteRisposta")({}, { cmd: "terapie", ep: "700003", rileggi: true });
  await dietroFerma(sw, await sw.dietro(), { testo: "nella pagina del paziente sul PC non c'è il pulsante «Terapia»" });
  const z = await r3;
  check(z && !z.ok && z.errore === "Terapie non lette: nella pagina del paziente sul PC non c'è il pulsante «Terapia»" && !("area" in z), `area incerta: la frase di prima («${z && z.errore}»), nessun bottone`);
  // un'area con un nome storto, o detta dopo il pulsante (la pagina Terapia già aperta): non vale
  const r4 = sw.ev("ponteRisposta")({}, { cmd: "terapie", ep: "700003", rileggi: true });
  await dietroFerma(sw, await sw.dietro(), { testo: "x", area: { k: "bassa", da: "Bassa", a: "Bassa" } });
  const w = await r4;
  check(w && !w.ok && !("area" in w) && w.errore === "Terapie non lette: x", "due nomi uguali: non è un'altra area");
  const r5 = sw.ev("ponteRisposta")({}, { cmd: "terapie", ep: "700003", rileggi: true });
  const id5 = await sw.dietro();
  await sw.ev("ponteLavoroDi")(id5);
  await sw.daScheda(id5, { t: "ponteTerapiaPagina" });
  await sw.daScheda(id5, { t: "ponteTerapiaFatto", ok: false, testo: "x", area: AREA });
  const v = await r5;
  check(v && !v.ok && !("area" in v), "un'«altra area» detta dopo il pulsante «Terapia» (fase «pagina»): il service worker non le crede");
}
{
  // l'aggiunta: la frase precisa, `riprova`; lo stesso numero si rifà, da capo, e una volta sola
  const sw = pcFinto();
  await sw.ev("ponteCaricato");
  const r = sw.ev("ponteRisposta")({}, JSON.parse(json(D)));
  const id1 = await sw.dietro();
  await dietroFerma(sw, id1, { testo: PRECISA, area: AREA });
  const x = await r;
  check(x && !x.ok && x.riprova === true && x.errore === `Non confermata. ${PRECISA}` && json(x.area) === json(AREA) && !x.incerto,
    `l'aggiunta: «${x && x.errore}», niente premuto`);
  const reg = (await sw.ev("ponteTerapiaRqTutti")())[D.rq];
  check(reg && reg.fase === "area" && !reg.esito, `il numero annotato senza esito (${json(reg)}): non è chiuso`);
  check(sw.ev("pt.registro").some((y) => /non confermata, il gestionale è sull'area Alta intensità e il paziente in Bassa/.test(y.testo)), "il Registro del ponte lo dice");
  // passato all'area (dal tocco del medico), il medico ripreme «Conferma»: lo stesso numero, il giro da capo
  const prima = new Set(sw.schede.keys());
  const r2 = sw.ev("ponteRisposta")({}, JSON.parse(json(D)));
  const id2 = await sw.dietro(prima);
  check(id2 && id2 !== id1, "lo stesso numero, di nuovo: una scheda dietro nuova, il giro da capo coi suoi controlli");
  await dietroBene(sw, id2);
  const y = await r2;
  check(y && y.ok && y.dati.riga.prog === "102", "…e questa volta «Confermata»");
  const n = sw.schede.size, c = sw.chiamate.length;
  const z = await sw.ev("ponteRisposta")({}, JSON.parse(json(D)));
  check(z && z.ok && z.dati.riga.prog === "102" && sw.schede.size === n && !sw.chiamate.slice(c).some((q) => q[0] === "create"),
    "lo stesso numero una terza volta: com'è andata (confermata), niente rifatto — una terapia sola");
}
{
  // un altro «non confermata» (la tendina non pronta) chiude il numero come sempre
  const sw = pcFinto();
  await sw.ev("ponteCaricato");
  const d2 = { ...D, rq: "rq-altro-no-0001" };
  const r = sw.ev("ponteRisposta")({}, JSON.parse(json(d2)));
  const id = await sw.dietro();
  await sw.ev("ponteLavoroDi")(id);
  await sw.daScheda(id, { t: "ponteTerapiaPagina" });
  await sw.daScheda(id, { t: "ponteTerapiaFatto", ok: false, testo: "la tendina dei farmaci della pagina non è pronta" });
  const x = await r;
  const reg = (await sw.ev("ponteTerapiaRqTutti")())[d2.rq];
  check(x && !x.ok && !x.riprova && reg && reg.esito, "un altro «Non confermata»: il numero si chiude con la sua risposta, come prima");
}
{
  // dalla sessione del telefono (ponteComandoOra: i numeri delle scritture, rqSalvo): la risposta «riprova» non si tiene
  const sw = pcFinto();
  await sw.ev("ponteCaricato");
  sw.ev(`globalThis.__usciti = []; pt.sessione = { canale: { cifra: async (o) => { __usciti.push(o); return new Uint8Array(1); } }, n: 0, ultimo: 0 };`);
  const p1 = sw.ev(`ponteComandoOra(pt.sessione, ${json({ id: 1, ...D })})`);
  await dietroFerma(sw, await sw.dietro(), { testo: PRECISA, area: AREA });
  await p1;
  const u1 = sw.ev("__usciti").find((y) => y.re === 1);
  check(u1 && !u1.ok && u1.riprova && u1.errore === `Non confermata. ${PRECISA}`, "dalla sessione del telefono: la frase precisa");
  check(!sw.ev(`(pt.sessione.rqSalvo || {})[${json(D.rq)}]`) && !sw.ev(`pt.sessione.rq && pt.sessione.rq.has(${json(D.rq)})`), "…e la sessione non tiene la risposta: il numero resta aperto");
  const prima = new Set(sw.schede.keys());
  const p2 = sw.ev(`ponteComandoOra(pt.sessione, ${json({ id: 2, ...D })})`);
  await dietroBene(sw, await sw.dietro(prima));
  await p2;
  const u2 = sw.ev("__usciti").find((y) => y.re === 2);
  check(u2 && u2.ok && u2.dati.riga.prog === "102", "il «Conferma» dopo, con lo stesso numero: rifatto da capo, «Confermata»");
  const n = sw.schede.size;
  await sw.ev(`ponteComandoOra(pt.sessione, ${json({ id: 3, ...D })})`);
  const u3 = sw.ev("__usciti").find((y) => y.re === 3);
  check(u3 && u3.ok && sw.schede.size === n, "e rimandato ancora: la risposta tenuta, niente rifatto");
}

// ------------------------------------------------------------------ 4. il telefono, il bottone, la scheda del PC, «Farmaci»
console.log("\n4. il telefono: il bottone sotto la frase, areaApri e nient'altro, lo stesso numero dopo");
{
  const RISPOSTA_AREA = { ok: false, riprova: true, area: AREA, errore: `Non confermata. ${PRECISA}` };
  let area = RISPOSTA_AREA;
  const tel = telefonoNuovo({ terapiaAggiungi: () => area, areaApri: { ok: true, dati: { ep: "700003", da: "700003", area: "Bassa" } } });
  const { S, t, mandati } = tel;
  t.scrivi("SF 500cc");
  await t.confermaFarmaco("700003");
  const primo = mandati.find((y) => y.cmd === "terapiaAggiungi");
  check(S.tf.esito && S.tf.esito.tono === "err" && S.tf.esito.testo === `Non confermata. ${PRECISA}` && S.tf.rq === primo.rq, `il telefono: «${S.tf.esito && S.tf.esito.testo}», il numero tenuto (${S.tf.rq})`);
  const html = t.riepilogoHtml(tel.paz, S.tf);
  check(/data-a="tarea" data-ep="700003"[^>]*>Passa il PC all&#39;area «Bassa»<\/button>/.test(html) && /Cambia l'area anche nelle schede del gestionale aperte sul PC/.test(html)
    && html.indexOf("Non confermata. Sul PC") < html.indexOf('data-a="tarea"') && /data-a="tconferma"/.test(html),
    "sotto la frase: «Passa il PC all'area «Bassa»», la riga per le schede del PC; «Conferma» resta");
  const n0 = mandati.length;
  await t.areaTerapia("700003");
  const dopo = mandati.slice(n0);
  check(dopo.length === 1 && dopo[0].cmd === "areaApri" && dopo[0].ep === "700003" && dopo[0].terapia === true && typeof dopo[0].rq === "string" && dopo[0].rq !== primo.rq,
    `il tocco manda areaApri (col suo numero, \`terapia\`) e nient'altro: ${json(dopo.map((y) => y.cmd))}`);
  await giri(20);
  check(mandati.length === n0 + 1 && !mandati.slice(n0).some((y) => y.cmd === "terapiaAggiungi"), "passato all'area: niente rimandato da sé");
  check(S.terArea.get("700003").fatto && S.tf.esito === null && S.tf.rq === primo.rq && tel.avvisi.some((a) => /PC ora sull'area «Bassa»/.test(a)),
    "«PC ora sull'area «Bassa»», la frase di prima tolta, il numero della terapia ancora quello");
  const html2 = t.riepilogoHtml(tel.paz, S.tf);
  check(/PC ora sull&#39;area «Bassa»: premi di nuovo «Conferma»/.test(html2) && !/data-a="tarea"/.test(html2) && /data-a="tconferma"/.test(html2), "e il riepilogo lo dice: «premi di nuovo «Conferma»»");
  area = { ok: true, dati: { ...LETTURA, righe: [...LETTURA.righe, RIGA], riga: RIGA } };
  await t.confermaFarmaco("700003");
  const secondo = mandati.filter((y) => y.cmd === "terapiaAggiungi");
  check(secondo.length === 2 && secondo[1].rq === primo.rq && json(secondo[1].voce) === json(primo.voce) && S.tf.esito.tono === "ok",
    `il «Conferma» del medico, dopo: lo stesso numero (${secondo[1] && secondo[1].rq}), «Confermata»`);
}
{
  // l'area che il PC non può aprire, o un no: la ragione di sempre, e il tocco dopo è una richiesta nuova
  const tel = telefonoNuovo({ terapiaAggiungi: { ok: false, riprova: true, area: AREA, errore: `Non confermata. ${PRECISA}` },
    areaApri: { ok: false, errore: "In Imposta il gestionale non offre l'area Bassa: niente cambiato" } });
  tel.t.scrivi("SF 500cc");
  await tel.t.confermaFarmaco("700003");
  await tel.t.areaTerapia("700003");
  const x = tel.S.terArea.get("700003"), html = tel.t.riepilogoHtml(tel.paz, tel.S.tf);
  check(x.esito.tono === "err" && /non offre l&#39;area Bassa: niente cambiato/.test(html) && /data-a="tarea"/.test(html) && !x.rq && !x.fatto,
    "l'area che questo PC non offre: la ragione di sempre, sotto il bottone; il tocco dopo è una richiesta nuova");
}
{
  // la lettura fermata: la frase e il bottone nella scheda Terapia (errDa porta `area`)
  const tel = telefonoNuovo();
  const e = tel.t.errDa({ ok: false, errore: PRECISA, area: AREA });
  check(json(e.area) === json(AREA) && tel.t.errDa({ ok: false, errore: "x", area: { k: 3 } }).area === null && tel.t.errDa({ ok: false, errore: "x" }).area === null,
    "errDa: `area` solo se ben fatta");
  check(/if \(e\.area\) terAreaMetti\(ep, e\); else if \(!auto && !\(e\.smart && e\.smart\.altra\)\) errore\(e\);/.test(APP)
    && /ar \? `<div class="vuoto">\$\{ar\.fatto \? "" : `<p class="tesito err" role="alert">\$\{esc\(ar\.testo\)\}<\/p>`\}\$\{terAreaHtml\(p\.ep, "tocca per leggere la terapia"\)\}/.test(APP)
    && !/terapiaCerca/.test(APP),
    "la lettura fermata: la frase e lo stesso bottone (nella scheda Terapia); la ricerca nella tendina dei farmaci non c'è più (3.99.4)");
  check(/else if \(a === "tarea"\) areaTerapia\(b\.dataset\.ep \|\| ep\);/.test(APP) && /const SERVE_PC = new Set\(\[[^\]]*"tarea"/.test(APP), "il bottone: areaTerapia, solo col PC collegato");
}
{
  // la scheda del PC: col tocco della Terapia passa all'area anche se la sua pagina la conosce
  const i = S76.indexOf("  const AREA_TEL_RQ = "), j = S76.indexOf("\n  }\n", S76.indexOf("  function ponteAreaApri(", i)) + 4;
  const prova = (a, ora = "alta") => {
    const mem = new Map([["area.ora", json({ k: ora })]]), aperte = [];
    const ctx = vm.createContext({
      store: { get: (k, f) => (mem.has(k) ? JSON.parse(mem.get(k)) : f), set: (k, v) => { mem.set(k, json(v)); return true; } },
      AREA_ORA: "area.ora", AREE_OPZ: "aree.opz", AREA_VAI: "area.vai", AREA_VAI_MS: 60e3,
      ponteUrlPaziente: () => PAZ, areeLeggi: () => ({ membri: { 700003: { k: "bassa" } } }), areaVaiNome: () => "Bassa",
      normNome: (s) => String(s || "").toUpperCase(), tuttiPazienti: () => [{ name: "ROSSI MARIO", nato: "n1" }],
      motoreOvunque: () => false, paginaToccata: () => false, apriArea: (...x) => { aperte.push(x); }, nav: () => {}, setTimeout: () => 0,
    });
    vm.runInContext(S76.slice(i, j) + "\nglobalThis.apri = ponteAreaApri;", ctx);
    return { r: ctx.apri({ ep: "700003", name: "ROSSI MARIO", nato: "n1" }, a), aperte };
  };
  const senza = prova({ rq: "tocco-area-0001" }), con = prova({ rq: "tocco-area-0002", terapia: true }), gia = prova({ rq: "tocco-area-0003", terapia: true }, "bassa");
  check(senza.r.ok && senza.r.dati.gia && !senza.aperte.length, "areaApri di sempre: la sua pagina c'è già — niente da passare");
  check(con.r.ok && !con.r.dati.gia && con.aperte.length === 1 && con.aperte[0][0] === "bassa" && con.r.dati.area === "Bassa",
    "areaApri col tocco della Terapia: passa il gestionale all'area «Bassa» (apriArea, Imposta → Conferma → la sua riga), coi controlli di sempre");
  check(gia.r.ok && gia.r.dati.gia && gia.r.dati.area === "Bassa" && !gia.aperte.length, "…già su quell'area: niente da passare, e il telefono lo dice");
  check(/args: \{ ep, rq, \.\.\.\(terapia \? \{ terapia: true \} : \{\}\) \}/.test(leggi("extension/ponte-sw.js")) && /return ponteAreaApriOra\(a\.ep, rq, d\.terapia === true\);/.test(leggi("extension/ponte-sw.js")),
    "il service worker porta `terapia` alla scheda, e nient'altro di nuovo");
}
{
  // «Farmaci» sul PC: la stessa frase, senza bottone
  const e = P.farmaciEsito({ ok: false, riprova: true, area: AREA, errore: `Non confermata. ${PRECISA}` });
  const FARMACI = pezzo(SRC54, "  // ---- «Farmaci»: la Terapia del telefono, dal PC ----", "  // In fondo a ogni render() del pannello");
  check(e.tono === "err" && e.testo === `Non confermata. ${PRECISA}` && e.fine === "fermo", `«Farmaci»: «${e.testo}»`);
  check(!/tarea|Passa il PC all/.test(FARMACI), "…e nessun bottone: il medico è al PC, cambia l'area lui");
}

// (3.99.4) ⋯ → Terapia del pannello (51-panel-schede.js) usa funzioni di altri frammenti: ognuna deve esserci ancora. La
// 3.99.4 aveva tolto il pezzo «farmaco scritto a mano» (farmacoTesto) e il pannello si rompeva a ogni lettera scritta.
{
  const { readdirSync } = await import("node:fs");
  const fr = readdirSync(new URL("../../src/core/", import.meta.url)).filter((f) => f.endsWith(".js")).map((f) => leggi("src/core/" + f)).join("\n");
  const S51 = leggi("src/core/51-panel-schede.js"), a = S51.indexOf("    terapiaPossibile()"), b = S51.indexOf("\n    view", S51.indexOf("    viewTerapia()") + 10);
  const pezzo = S51.slice(a, b > a ? b : a + 20000).replace(/\/\/[^\n]*/g, "");
  const chiamate = [...new Set([...pezzo.matchAll(/(?<![\w$.])([a-z][\w$]*)\(/g)].map((m) => m[1]))].filter((n) => !/^(if|for|while|switch|catch|function|return|typeof|await|esc|now)$/.test(n));
  const manca = chiamate.filter((n) => !new RegExp(`\\n\\s*(?:async\\s+)?(?:function\\s+${n}\\s*\\(|(?:const|let)\\s+${n}\\s*=)`).test(fr) && !new RegExp(`\\n\\s{4}(?:async\\s+)?${n}\\s*\\(`).test(fr));
  check(chiamate.includes("farmacoTesto") && !manca.length, `⋯ → Terapia del pannello: ogni funzione che chiama c'è in un frammento (${chiamate.length} nomi${manca.length ? `; mancano: ${manca.join(", ")}` : ""})`);
}

// (3.99.4) la scritta di una colonna (titoloColonnaTer): nella pagina vera fra due <td> della riga c'è un <input
// type="hidden"> (PRINCIPIO_ATTIVO_n), e il browser lo lascia figlio della riga — non è una colonna. Visto nel browser:
// «UM» sulla Quantità, «Via» sull'UM… Qui un DOM piccolo con quella forma.
{
  const el = (tag, attrs = {}, figli = [], testo = "") => { const e = { tagName: tag, attrs, children: figli, parentElement: null, textContent: testo || figli.map((f) => f.textContent).join(""),
    getAttribute: (k) => (k in attrs ? attrs[k] : null), closest(sel) { for (let x = this; x; x = x.parentElement) if ((sel === "td" && x.tagName === "TD") || (/^table/.test(sel) && x.tagName === "TABLE")) return x; return null; } };
    for (const f of figli) f.parentElement = e; return e; };
  const intest = ["", "Descrizione", "Quantità", "UM", "Via"].map((t) => el("TD", {}, [], t));
  const q = el("INPUT", { name: "QUANTITA_1" });
  const riga = el("TR", {}, [el("TD"), el("TD", {}, [el("INPUT", { name: "DESCRIZIONE_1" })]), el("INPUT", { type: "hidden", name: "PRINCIPIO_ATTIVO_1" }), el("TD", {}, [q]), el("TD")]);
  const testa = el("TR", {}, intest), tab = el("TABLE", { id: "TerapiaTable1" }, [testa, riga]);
  tab.rows = [testa, riga];
  const f = new Function("normTer", `${funzione(S85, "  function titoloColonnaTer(el) {")}\nreturn titoloColonnaTer;`)((x) => String(x || "").replace(/\s+/g, " ").trim());
  check(f(q) === "Quantità", `una colonna dopo un <input type="hidden"> fra le celle: la sua scritta giusta («${f(q)}»)`);
}

console.log(`\nterapia-area: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
