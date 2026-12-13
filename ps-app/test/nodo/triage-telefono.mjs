#!/usr/bin/env node
/*
 * Il Triage letto dal PC a richiesta del telefono (richiesta del medico: «fai in modo che dal telefono io
 * possa avere il triage letto, facendolo aprire dal PC»). Le funzioni VERE, senza browser:
 *   - la scheda del medico e la scheda dietro: triageLeggiQui, triageSottoQui, triageQui (src/core/24-segue-gestionale.js);
 *   - il service worker: ponteTriageLeggi (extension/ponte-sw.js), che le mette in fila;
 *   - il telefono: triageEntra, triageLeggi, triStatoHtml (public/ponte/app.js).
 * Prove: una richiesta = una scheda dietro e una lettura della lista (una pagina col link della scheda «Triage»,
 * due col solo link della smart); l'area della sessione non si tocca (nessuna chiave d'area scritta, nessuna pagina
 * d'area aperta) e durante un passaggio d'area non si legge; i cancelli (un ordine, la coda, un carrello, il medico
 * che scrive, un'accettazione, la smart già in lettura); nessun link → il messaggio esplicito; il telefono legge da sé
 * una volta entrando nella scheda (mai a tempo, mai da un'altra scheda), il PC impegnato si riprova una volta, un
 * doppio tocco è una lettura. Nomi inventati. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const leggi = (p) => readFileSync(join(radice, p), "utf8");
const taglia = (src, da, a) => { const i = src.indexOf(da), j = src.indexOf(a, i + 1); if (i < 0 || j < 0) throw new Error(`${da}: non trovato`); return src.slice(i, j); };
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
const finche = async (f, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await attendi(5); } return false; };

const CORE = taglia(leggi("ps-app/src/core/24-segue-gestionale.js"), "  // ---- il Triage letto dal PC, chiesto dal telefono", "  // ---- fine triage dal telefono");
const SW = taglia(leggi("ps-app/extension/ponte-sw.js"), "// ---- il Triage dal telefono", "// ---- fine triage dal telefono");
const APP = leggi("public/ponte/app.js");
const TEL = taglia(APP, "  // ---- il triage letto dal PC (triageLeggi)", "  // ---- fine triage letto dal PC");

const O = "https://smarthealth.multimedica.it", DIR = `${O}/sa4pso/restrict/`;
const LINK_SMART = `${DIR}menuPsoSmart.do?MVPG=PsoPazientiSmart&PAZIENTI_FILTRO=AMB_7`;
const LINK_TRI = `${DIR}menuPsoSmart.do?MVPG=PsoPazientiSmart&PAZIENTI_FILTRO=TRIAGE`;   // (la linguetta vera: il link, non il nome — triage-linguetta.mjs)
const PAZ_URL = `${DIR}menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=910001`;
// le righe della scheda «Triage» (inventate)
const RIGHE = [
  { name: "MARINI ADA", nato: "12/03/1988", eta: 38, triage: "VERDE", area: "BASSA INTENSITA'", arrivo: 1_800_000_000_000 - 40 * 60e3 },
  { name: "FERRO LINO", nato: "02/07/1951", eta: 75, triage: "ARANCIONE", area: "ALTA INTENSITA'", arrivo: 1_800_000_000_000 - 12 * 60e3 },
];
// una pagina della smart, già letta (leggiSmartPagina): le schede coi loro link, quella scelta, le righe
const smart = (sel, o = {}) => {
  const schede = [{ base: "IN ATTESA", filtro: "TRIAGE", n: o.n ?? RIGHE.length, url: o.linkTri || LINK_TRI, triage: true, nostra: false }, { base: "Ambulatorio", filtro: "AMB_7", n: 5, url: LINK_SMART, triage: false, nostra: true }]
    .map((s) => ({ ...s, sel: s.triage === (sel === "tri") }));
  return { ok: true, schede: o.dueTriage ? [...schede, { ...schede[0], base: "IN ATTESA BIS", sel: false }] : o.senzaTriage ? schede.filter((s) => !s.triage) : schede,
    sel: schede.find((s) => s.sel), filtrata: !!o.filtrata, finita: true, righe: sel === "tri" ? RIGHE : [{ name: "ROSSI MARIO", nato: "01/01/1950", eta: 76, triage: "ROSSO", area: "ALTA INTENSITA'" }] };
};

// ================================================================== il PC: la memoria del gestionale, le schede
// Un PC: localStorage del gestionale (condiviso fra le schede), il service worker che apre la scheda dietro
// (smartSotto, `solo`), e le schede. Ogni scheda è il codice VERO con la sua location e il suo sessionStorage.
function pcNuovo(o = {}) {
  const mem = new Map(Object.entries(o.mem || {}).map(([k, v]) => [k, JSON.stringify(v)]));
  const scritte = [];
  const store = {
    get: (k, d) => (mem.has(k) ? JSON.parse(mem.get(k)) : d),
    set: (k, v) => { scritte.push(k); mem.set(k, JSON.stringify(v)); return true; },
    del: (k) => { scritte.push(k); mem.delete(k); },
  };
  const P = { mem, store, scritte, schedeDietro: [], navigazioni: [], aperte: [], domande: [], bgRisponde: o.bgRisponde || null, avanti: o.avanti || (() => ({ ok: true })),
    pagine: o.pagine || ((url) => (url === LINK_TRI ? smart("tri") : smart("amb"))), sessione: {}, motore: false, scrive: "" };
  const dep = (scheda) => ({
    store, tabStore: { get: (k, d) => (k in scheda.ss ? JSON.parse(scheda.ss[k]) : d), set: (k, v) => { scheda.ss[k] = JSON.stringify(v); }, del: (k) => { delete scheda.ss[k]; } },
    location: scheda.loc, document: {}, ask: (m) => scheda.ask(m),
    leggiSmartPagina: (doc, url) => P.pagine(url), eSmart: () => true, classify: () => "lista",
    motoreOvunque: () => P.motore, staScrivendo: () => P.scrive, AREA_VAI: "area.vai.v1", AREA_VAI_MS: 45e3,
    SMART_URL: "smart.url.v1", TRIAGE_LISTA: "triage.lista.v1",
    nomeCorto: (n) => { const [c, i] = String(n).split(" "); return `${c} ${(i || "")[0] || ""}.`; },
    AREE_TITOLO: { alta: "Alta", bassa: "Bassa" }, chiaveArea: (a) => (/ALTA/.test(a) ? "alta" : /BASSA/.test(a) ? "bassa" : ""),
    chiaveSmart: (n, nato) => "sm" + (n.length + String(nato).length).toString(36), improntaNascita: (d) => String(d).replace(/\D/g, "").slice(-4),
  });
  const codice = (scheda) => {
    const d = dep(scheda), nomi = Object.keys(d);
    return new Function(...nomi, CORE + "\nreturn { triageLeggiQui, triageSottoQui, triageQui, SMART_TRIAGE, TRIAGE_SYNC };")(...nomi.map((k) => d[k]));
  };
  // la scheda del medico, su una pagina del paziente
  const medico = { ss: {}, loc: { href: PAZ_URL } };
  medico.ask = async (m) => {
    P.domande.push(m);
    if (m.t !== "smartSotto") return { ok: false };
    if (P.bgRisponde) { const r = P.bgRisponde(m); if (r) return r; }
    // bg.js: la scheda dietro, non attiva, col link dato (e `solo`); legge e si chiude
    const id = 600 + P.schedeDietro.length;
    P.sessione["sotto:" + id] = { cosa: "smart", esito: "attesa", ts: Date.now(), ...(m.solo === "triage" ? { solo: "triage" } : {}) };
    P.schedeDietro.push({ id, url: m.url, solo: m.solo, active: false });
    setTimeout(() => dietro(id, m.url), 5);
    return { ok: true, tabId: id };
  };
  // la scheda dietro: ogni pagina che carica fa girare il codice vero (smartChi dice `solo`)
  function dietro(id, url) {
    const s = { ss: {}, loc: {} };
    let qui = url;
    Object.defineProperty(s.loc, "href", { get: () => qui, set: (u) => { P.navigazioni.push(u); qui = u; setTimeout(() => carica(), 5); } });
    s.ask = async (m) => {
      P.domande.push(m);
      if (m.t === "smartAvanti") return P.avanti();
      if (m.t === "smartFine") { P.sessione["sotto:" + id] = { ...P.sessione["sotto:" + id], esito: m.esito === "ok" ? "letto" : "altro", fine: Date.now() }; P.schedeDietro.find((x) => x.id === id).chiusa = true; return { ok: true }; }
      return { ok: false };
    };
    const carica = () => { P.aperte.push(qui); codice(s).triageSottoQui(); };
    P.aperte.push(qui);
    codice(s).triageSottoQui();
  }
  P.medico = () => codice(medico);
  return P;
}

// ================================================================== il service worker: ponteTriageLeggi vera
function swNuovo(P, o = {}) {
  const note = [], chieste = [];
  const pt = { areaRq: new Map(o.areaRq || []), accette: new Map(o.accette || []) };
  const chrome = { storage: { session: { get: async (k) => (k == null ? { ...P.sessione } : { [k]: P.sessione[k] }) } } };
  // ponteSuScheda: la scheda del medico, col codice vero (ponteEsegui: «triageLeggi» e «triage»)
  const ponteSuScheda = async (cmd) => {
    chieste.push(cmd);
    if (o.login) return { ok: false, errore: "Gestionale da riaprire: sul PC la sessione è scaduta", sessione: true };
    const C = P.medico();
    if (cmd === "triageLeggi") return C.triageLeggiQui();
    if (cmd === "triage") {
      const t = P.store.get("triage.lista.v1", null), l = P.store.get(C.TRIAGE_SYNC, null);
      return { ok: true, dati: { ts: t?.ts || 0, righe: t?.righe || [], ...(l ? { lettura: { ts: l.ts, fine: l.fine || 0, esito: l.esito, n: l.n || 0, pagine: l.pagine || 0, ...(l.diag ? { diag: l.diag } : {}) } } : {}) } };
    }
    return { ok: false, errore: "Comando sconosciuto" };
  };
  const dep = {
    chrome, pt, ponteSuScheda, ordLeggi: async () => o.ordini || [], motoreAlLavoro: (l) => l.some((x) => x.stato === "corre"), motorePronto: Promise.resolve(),
    carrelloAperto: async () => !!o.carrello, ponteNota: (t) => note.push(t), ponteScriviStato: async () => {}, ponteOra: () => Date.now(),
    attendi: (ms, v) => new Promise((r) => setTimeout(() => r(v), Math.min(ms, 20))), corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n),
  };
  const nomi = Object.keys(dep);
  const { ponteTriageLeggi } = new Function(...nomi, SW + "\nreturn { ponteTriageLeggi };")(...nomi.map((k) => dep[k]));
  return { ponteTriageLeggi, note, chieste, pt };
}

const NIENTE_AREA = (P) => P.scritte.filter((k) => !["smart.triage.v1", "triage.sync.v1", "triage.lista.v1"].includes(k));
const pagineArea = (P) => [...P.aperte, ...P.navigazioni].filter((u) => /PsoPsoImposta|PsoPazientiAmbulatorio|PsoPazientiTriage/.test(u));

console.log("\nIl telefono chiede il triage: una scheda dietro, una lettura della lista");
{
  const P = pcNuovo({ mem: { "smart.triage.v1": { url: LINK_TRI, ts: 1 }, "area.corrente.v1": { k: "alta", label: "ALTA INTENSITA'", ts: 1 } } });
  const sw = swNuovo(P);
  const r = await sw.ponteTriageLeggi({ cmd: "triageLeggi" });
  check(r.ok && r.dati.letto && r.dati.righe.length === 2 && r.dati.righe[0].nome === "MARINI ADA" && r.dati.righe[1].area === "Alta" && !("nato" in r.dati.righe[0]),
    `l'elenco del triage arriva al telefono, con l'area e senza la nascita (got: ${JSON.stringify(r.dati && r.dati.righe)})`);
  check(P.schedeDietro.length === 1 && P.schedeDietro[0].url === LINK_TRI && P.schedeDietro[0].solo === "triage" && P.schedeDietro[0].active === false,
    `UNA scheda dietro, non attiva, col link della scheda «Triage» della smart e \`solo: "triage"\` (got: ${JSON.stringify(P.schedeDietro)})`);
  check(P.aperte.length === 1 && P.aperte[0] === LINK_TRI && !P.navigazioni.length, `una pagina sola caricata sul server: la lista del triage (got: ${JSON.stringify(P.aperte)})`);
  check(P.schedeDietro[0].chiusa && P.sessione["sotto:600"].esito === "letto", "letta, la scheda dietro dice «fatto» e il service worker la chiude");
  check(sw.chieste.join() === "triageLeggi,triage", `al gestionale: una domanda per aprire, una per l'elenco letto (got: ${sw.chieste.join()})`);
  check(!NIENTE_AREA(P).length && P.store.get("area.corrente.v1").k === "alta" && !P.mem.has("area.vai.v1") && !pagineArea(P).length,
    `l'area della sessione non si tocca: nessuna chiave d'area scritta, nessuna pagina d'area (scritte: ${JSON.stringify([...new Set(P.scritte)])})`);
  check(sw.note.some((t) => t === "iPhone · triage: linguetta trovata dal link sì · scelta sì · righe 2 · conto nella linguetta sì, torna"), `una riga del Registro per la lettura: linguetta, scelta, righe, conto (got: ${JSON.stringify(sw.note)})`);
  check(sw.note.some((t) => /triage letto dietro: 2 in attesa \(una pagina\)/.test(t)) && sw.note.every((t) => !/MARINI|FERRO/.test(t)), `nel registro del ponte, senza nomi (got: ${JSON.stringify(sw.note)})`);
}

console.log("\nCol solo link della smart: la smart, e da lì il link della sua scheda «Triage» (due pagine), una volta");
{
  const P = pcNuovo({ mem: { "smart.url.v1": { url: LINK_SMART, ts: 1 } } });
  const sw = swNuovo(P);
  const r = await sw.ponteTriageLeggi({ cmd: "triageLeggi" });
  check(r.ok && r.dati.righe.length === 2, "l'elenco arriva");
  check(P.schedeDietro.length === 1 && P.schedeDietro[0].url === LINK_SMART && P.navigazioni.join() === LINK_TRI && P.aperte.join() === `${LINK_SMART},${LINK_TRI}`,
    `la smart col suo link, poi il link della scheda «Triage» della pagina (got: ${JSON.stringify(P.aperte)})`);
  check(P.domande.filter((m) => m.t === "smartAvanti").length === 1, "prima del salto, i controlli della partenza (smartAvanti), una volta");
  check(P.store.get("smart.triage.v1", null)?.url === LINK_TRI, "il link della scheda «Triage» si annota: la prossima volta, una pagina");
  check(sw.note.some((t) => /\(2 pagine\)/.test(t)), "nel registro: 2 pagine");
  check(!NIENTE_AREA(P).length && !pagineArea(P).length, "e l'area non si tocca");
  // la seconda: una pagina sola
  P.aperte.length = 0; P.navigazioni.length = 0;
  await sw.ponteTriageLeggi({ cmd: "triageLeggi" });
  check(P.aperte.join() === LINK_TRI, `la volta dopo: la sola lista del triage (got: ${JSON.stringify(P.aperte)})`);
}
{
  // atterrata non sulla scheda Triage dopo il salto (il gestionale rimanda altrove): ci si ferma, niente secondo salto
  const P = pcNuovo({ mem: { "smart.url.v1": { url: LINK_SMART, ts: 1 } }, pagine: () => smart("amb") });
  const sw = swNuovo(P);
  const r = await sw.ponteTriageLeggi({ cmd: "triageLeggi" });
  check(!r.ok && /non si è aperta/.test(r.errore) && P.navigazioni.length === 1 && !P.mem.has("triage.lista.v1"), `dopo un salto non si gira ancora: «${r.errore}»`);
}
{
  // un carrello aperto fra la smart e il salto: ci si ferma lì
  const P = pcNuovo({ mem: { "smart.url.v1": { url: LINK_SMART, ts: 1 } }, avanti: () => ({ ok: false, why: "carrello aperto" }) });
  const r = await swNuovo(P).ponteTriageLeggi({ cmd: "triageLeggi" });
  check(!r.ok && !P.navigazioni.length && /carrello/.test(r.errore), `carrello aperto prima del salto: niente salto (got: «${r.errore}»)`);
}

console.log("\nNessun link: il telefono lo dice, e niente si apre");
{
  const P = pcNuovo();
  const r = await swNuovo(P).ponteTriageLeggi({ cmd: "triageLeggi" });
  check(!r.ok && r.senzaLink && r.errore === "Sul PC apri una volta la lista dei pazienti nel gestionale: poi da qui si aggiorna da sola quando lo chiedi" && !P.schedeDietro.length,
    `«${r.errore}», nessuna scheda aperta`);
  // un link annotato che non è quello della smart (un parametro in più): come non averlo
  const Q = pcNuovo({ mem: { "smart.triage.v1": { url: LINK_TRI + "&s_ASSISTITO=ROSSI" } } });
  const q = await swNuovo(Q).ponteTriageLeggi({ cmd: "triageLeggi" });
  check(!q.ok && q.senzaLink && !Q.schedeDietro.length, "un link con un parametro in più non si apre (mai un indirizzo diverso da quello della pagina)");
}
{
  // la smart aperta dal medico, sulla scheda «Triage»: il link e le righe; un link con un filtro non si annota
  const P = pcNuovo();
  P.medico().triageQui({}, LINK_TRI);
  check(P.store.get("smart.triage.v1", null)?.url === LINK_TRI && P.store.get("triage.lista.v1", null)?.righe.length === 2, "la smart aperta dal medico sulla scheda Triage: il link si annota, e le righe che vede");
  const Q = pcNuovo({ pagine: () => smart("tri", { linkTri: LINK_TRI + "&s_ASSISTITO=X", filtrata: true }) });
  Q.medico().triageQui({}, LINK_TRI);
  check(!Q.mem.has("smart.triage.v1") && !Q.mem.has("triage.lista.v1"), "filtrata, col link filtrato: niente annotato");
}

console.log("\nI cancelli: il PC impegnato dice «impegnato» e non apre niente");
const IMP = [
  ["un ordine che manda esami (service worker)", { sw: { ordini: [{ stato: "corre" }] } }, /ordine/],
  ["un ordine in coda", { sw: { ordini: [{ stato: "coda" }] } }, /ordine/],
  ["un carrello aperto", { sw: { carrello: true } }, /carrello/],
  ["un passaggio d'area dal telefono", { sw: { areaRq: [["rq1", Promise.resolve()]] } }, /area/],
  ["un'accettazione dal triage", { sw: { accette: [[7, {}]] } }, /accettando/],
  ["la smart già in lettura", { sess: { "sotto:9": { cosa: "smart", esito: "attesa" } } }, /smart/],
  ["un motore in una scheda (la scheda del medico)", { motore: true }, /ordine/],
  ["il medico che scrive", { scrive: "un tasto premuto da poco" }, /scrivendo/],
  ["il gestionale che cambia area (Imposta)", { mem: { "area.vai.v1": { k: "bassa", ts: Date.now() } } }, /cambiando area/],
  ["il service worker: ordine partito intanto", { bg: { ok: false, why: "ordine in corso" } }, /ordine/],
  ["il service worker: carrello aperto intanto", { bg: { ok: false, why: "carrello aperto" } }, /carrello/],
];
for (const [nome, c, re] of IMP) {
  const P = pcNuovo({ mem: { "smart.triage.v1": { url: LINK_TRI }, ...(c.mem || {}) }, bgRisponde: c.bg ? () => c.bg : null });
  Object.assign(P.sessione, c.sess || {});
  P.motore = !!c.motore; P.scrive = c.scrive || "";
  const r = await swNuovo(P, c.sw || {}).ponteTriageLeggi({ cmd: "triageLeggi" });
  check(!r.ok && r.impegnato && /^Il PC sta facendo altro: /.test(r.errore) && re.test(r.errore) && !P.schedeDietro.length && !P.mem.has("triage.lista.v1"),
    `${nome}: «${r.errore}», niente aperto`);
}
{
  const P = pcNuovo({ mem: { "smart.triage.v1": { url: LINK_TRI } } });
  const r = await swNuovo(P, { login: true }).ponteTriageLeggi({ cmd: "triageLeggi" });
  check(!r.ok && r.sessione && !r.impegnato && !P.schedeDietro.length, "la pagina d'accesso: «Gestionale da riaprire», niente aperto");
  // (la pausa — un altro utente — la ferma ponteRisposta prima di tutto: triageLeggi non è fra i comandi in pausa)
  const swSrc = leggi("ps-app/extension/ponte-sw.js");
  const inPausa = /const PONTE_IN_PAUSA = new Set\(\[([^\]]*)\]/.exec(swSrc);
  check(!!inPausa && !/triageLeggi/.test(inPausa[1]) && /if \(pt\.coppia && pt\.coppia\.pausa && !PONTE_IN_PAUSA\.has\(d\.cmd\)\)/.test(swSrc)
    && swSrc.indexOf("PONTE_IN_PAUSA.has(d.cmd)") < swSrc.indexOf('if (d.cmd === "triageLeggi")'), "in pausa (un altro utente nel gestionale): rifiutato prima, come ogni comando");
}
{
  // la lista filtrata, o arrivata a metà: l'elenco di prima resta, e il telefono sa perché
  for (const [o, re] of [[{ filtrata: true }, /filtrata/], [{ n: 5 }, /a metà/]]) {
    const prima = { ts: 1_700_000_000_000, righe: [{ nome: "VECCHIO UNO" }] };
    const P = pcNuovo({ mem: { "smart.triage.v1": { url: LINK_TRI }, "triage.lista.v1": prima }, pagine: () => smart("tri", o) });
    const r = await swNuovo(P).ponteTriageLeggi({ cmd: "triageLeggi" });
    check(!r.ok && re.test(r.errore) && P.store.get("triage.lista.v1").righe[0].nome === "VECCHIO UNO" && r.dati && r.dati.ts === prima.ts, `${re.source}: non tenuta («${r.errore}»), resta quella di prima con la sua ora`);
  }
}

console.log("\nUn doppio tocco (o la stessa domanda rimandata): una lettura");
{
  const P = pcNuovo({ mem: { "smart.triage.v1": { url: LINK_TRI } } });
  const sw = swNuovo(P);
  const [a, b] = await Promise.all([sw.ponteTriageLeggi({ cmd: "triageLeggi", id: 1 }), sw.ponteTriageLeggi({ cmd: "triageLeggi", id: 2 })]);
  check(a.ok && b.ok && P.schedeDietro.length === 1 && sw.chieste.filter((c) => c === "triageLeggi").length === 1, `due domande insieme: una scheda dietro (got: ${P.schedeDietro.length})`);
}

// ================================================================== il telefono
console.log("\nIl telefono: da sé una volta entrando nella scheda, mai a tempo, mai da un'altra scheda");
function telefono(o = {}) {
  const T = { chiesti: [], render: 0, liste: 0, timer: [], ora: 1_800_000_000_000 };
  const S = { triage: o.triage === undefined ? { ts: 0, righe: [] } : o.triage, scarto: 0, vista: { nome: "lista", ep: "" }, modo: o.modo || "triage", daCopia: 0,
    tri: { stato: "", inizio: 0, fine: 0, perche: "", tRiprova: 0, riprovato: false, vecchio: false } };
  const D = class extends Date { static now() { return T.ora; } };
  const doc = { visibilityState: "visible", getElementById: () => null };
  const W = {
    S, Date: D, document: doc, esc: (s) => String(s), render: () => { T.render++; }, pronto: () => T.pronto !== false,
    modoVivo: () => (S.modo === "triage" && !S.triage ? "lista" : S.modo), aggiornaLista: async () => { T.liste++; },
    setTimeout: (f, ms) => { T.timer.push({ f, ms }); return T.timer.length; }, clearTimeout: (i) => { if (T.timer[i - 1]) T.timer[i - 1].f = null; },
    chiedi: (cmd, args, tempo, auto) => { T.chiesti.push({ cmd, auto }); return T.risposta ? T.risposta(cmd, T.chiesti.length) : Promise.resolve({ ts: T.ora, righe: [{ nome: "MARINI ADA", k: "tr1" }] }); },
  };
  const nomi = Object.keys(W);
  const f = new Function(...nomi, TEL + "\nreturn { triageEntra, triageLeggi, triageApertura, triStatoHtml, TRI_RIPROVA };")(...nomi.map((k) => W[k]));
  // i timer: scattano solo quando il test lo dice
  T.scatta = async () => { const l = T.timer.splice(0); for (const t of l) if (t.f) t.f(); await attendi(1); };
  return { ...f, S, T, doc };
}
{
  const t = telefono();
  t.triageEntra();
  await attendi(1);
  check(t.T.chiesti.length === 1 && t.T.chiesti[0].cmd === "triageLeggi", "entrando nella scheda senza elenco: una lettura");
  t.triageEntra(); t.triageEntra();
  await attendi(1);
  check(t.T.chiesti.length === 1, "di nuovo nella scheda con l'elenco appena letto: niente");
  check(!t.T.timer.length, "nessun timer dopo una lettura riuscita: niente parte a tempo");
  t.T.ora += 4 * 60e3; t.triageEntra(); await attendi(1);
  check(t.T.chiesti.length === 1, "elenco di 4 minuti: entrando, niente");
  t.T.ora += 2 * 60e3; t.triageEntra(); await attendi(1);
  check(t.T.chiesti.length === 2, "elenco di 6 minuti: entrando, una lettura");
}
{
  const t = telefono({ modo: "lista" });
  t.triageEntra(); t.triageApertura(); await attendi(1);
  check(!t.T.chiesti.length, "da un'altra scheda (Lista): mai");
  const u = telefono(); u.S.vista = { nome: "paziente", ep: "910001" };
  u.triageEntra(); await attendi(1);
  check(!u.T.chiesti.length, "sulla pagina di un paziente: mai");
  const v = telefono(); v.doc.visibilityState = "hidden";
  v.triageEntra(); await attendi(1);
  check(!v.T.chiesti.length, "con l'app dietro: mai");
  const w = telefono(); w.T.pronto = false;
  w.triageEntra(); await attendi(1);
  check(!w.T.chiesti.length, "senza rete: niente (si vede la copia, con la sua ora)");
  const x = telefono({ triage: { ts: 1_800_000_000_000 - 60 * 60e3, righe: [], rilegge: true } });
  x.triageApertura(); await attendi(1);
  check(!x.T.chiesti.length, "l'app aperta sulla scheda mentre il PC rilegge già la smart (che legge anche il Triage): niente in più");
  const y = telefono({ triage: { ts: 1_800_000_000_000 - 60 * 60e3, righe: [] } });
  y.triageApertura(); await attendi(1);
  check(y.T.chiesti.length === 1, "l'app aperta sulla scheda Triage con l'elenco di un'ora fa: una lettura");
}
{
  // nel sorgente: nessun timer che legge il triage, e l'entrata solo dal cambio di scheda
  const timerTri = [...APP.matchAll(/setInterval\(([^\n]*)/g)].map((m) => m[1]).filter((l) => /triageLeggi|triageEntra/.test(l));
  check(!timerTri.length, "nessun setInterval chiama triageLeggi o triageEntra");
  const setT = [...TEL.matchAll(/setTimeout\(/g)].length;
  check(setT === 1 && /triageLeggi\("riprova"\)/.test(TEL), "un solo setTimeout nel blocco: la riprova dopo «impegnato»");
  const modo = taglia(APP, '    else if (a === "modo") {', '    else if (a === "mappasel")');
  check(/const prima = modoVivo\(\);/.test(modo) && /if \(modoVivo\(\) === "triage" && prima !== "triage"\) triageEntra\(\);/.test(modo), "il tocco sulla scheda: triageEntra solo entrando (non stando già lì)");
}

console.log("\nIl tocco su «Aggiorna»: sempre una lettura nuova; un doppio tocco, una");
{
  const t = telefono({ triage: { ts: 1_800_000_000_000, righe: [] } });
  t.triageLeggi("tocco"); t.triageLeggi("tocco");
  await attendi(1);
  check(t.T.chiesti.length === 1 && t.T.chiesti[0].auto === false, "due tocchi di fila: una lettura (e conta come il medico)");
  t.T.ora += 1000; t.triageLeggi("tocco"); await attendi(1);
  check(t.T.chiesti.length === 1, "un altro tocco dopo un secondo: ancora no (la pausa breve)");
  t.T.ora += 3000; t.triageLeggi("tocco"); await attendi(1);
  check(t.T.chiesti.length === 2, "dopo la pausa: con l'elenco appena letto, «Aggiorna» rilegge lo stesso");
  // mentre legge: «Il PC sta aprendo il triage…» coi secondi
  let fine; t.T.risposta = () => new Promise((r) => { fine = r; });
  t.T.ora += 5000; t.triageLeggi("tocco"); t.T.ora += 7000;
  const h = t.triStatoHtml(t.T.ora);
  check(/Il PC sta aprendo il triage…/.test(h) && /id="trisec">7 s</.test(h), `in attesa: «Il PC sta aprendo il triage…» e i secondi (got: ${h.replace(/\s+/g, " ").slice(0, 160)})`);
  fine({ ts: t.T.ora, righe: [] }); await attendi(1);
  check(t.S.tri.stato === "" && t.triStatoHtml() === "", "arrivato: niente attesa");
}

console.log("\nIl PC impegnato: «riprovo tra poco», una volta; poi il prossimo tocco");
{
  const imp = () => Promise.reject(Object.assign(new Error("Il PC sta facendo altro: un ordine sta mandando esami"), { impegnato: true }));
  const t = telefono();
  t.T.risposta = imp;
  t.triageLeggi("tocco"); await attendi(1);
  const h = t.triStatoHtml();
  check(t.S.tri.stato === "riprovo" && /Il PC sta facendo altro: riprovo tra poco/.test(h) && /un ordine sta mandando esami/.test(h) && t.T.timer.length === 1 && t.T.timer[0].ms === t.TRI_RIPROVA,
    `«Il PC sta facendo altro: riprovo tra poco», col perché, e una riprova fra ${t.TRI_RIPROVA / 1000} s`);
  await t.T.scatta();
  check(t.T.chiesti.length === 2 && t.S.tri.stato === "errore" && /Riprova/.test(t.triStatoHtml()) && !t.T.timer.length, "riprovato una volta; impegnato di nuovo: il perché e «Riprova», nessun altro timer");
  await t.T.scatta();
  check(t.T.chiesti.length === 2, "e poi niente da sé");
  t.T.risposta = null; t.T.ora += 5000; t.triageLeggi("tocco"); await attendi(1);
  check(t.T.chiesti.length === 3 && t.S.tri.stato === "", "il tocco su «Riprova»: una lettura nuova");
}
{
  // impegnato, e intanto il medico va sulla Lista: la riprova non parte
  const t = telefono();
  t.T.risposta = () => Promise.reject(Object.assign(new Error("Il PC sta facendo altro: il gestionale sta cambiando area"), { impegnato: true }));
  t.triageLeggi("entra"); await attendi(1);
  t.S.modo = "lista";
  await t.T.scatta();
  check(t.T.chiesti.length === 1 && t.S.tri.stato === "", "uscito dalla scheda intanto: la riprova non parte");
}
{
  const t = telefono();
  t.T.risposta = () => Promise.reject(Object.assign(new Error("Sul PC apri una volta la lista dei pazienti nel gestionale: poi da qui si aggiorna da sola quando lo chiedi"), { senzaLink: true }));
  t.triageLeggi("tocco"); await attendi(1);
  check(t.S.tri.stato === "senzaLink" && /Sul PC apri una volta la lista dei pazienti nel gestionale: poi da qui si aggiorna da sola quando lo chiedi/.test(t.triStatoHtml()) && !t.T.timer.length,
    "nessun link sul PC: la frase esatta, nessuna riprova");
  const u = telefono();
  u.T.risposta = () => Promise.reject(Object.assign(new Error("Triage non letto: la lista del triage sul PC è filtrata: toglici il filtro"), { dati: { ts: 5, righe: [{ nome: "X" }] } }));
  u.triageLeggi("tocco"); await attendi(1);
  check(u.S.tri.stato === "errore" && /filtrata/.test(u.triStatoHtml()) && /Riprova/.test(u.triStatoHtml()) && u.S.triage.ts === 5, "un errore: il perché e «Riprova»; l'elenco di prima resta, con la sua ora");
  const v = telefono();
  v.T.risposta = () => Promise.reject(new Error("Comando sconosciuto"));
  v.triageLeggi("tocco"); await attendi(1);
  check(v.S.tri.vecchio && v.T.liste === 1, "un PC di prima (comando sconosciuto): la rilettura della smart, com'era");
}

console.log(`\n${ko ? "TRIAGE-TELEFONO: " + ko + " NON VANNO" : "TRIAGE-TELEFONO: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
