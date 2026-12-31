#!/usr/bin/env node
/*
 * «Dimentica» (3.96.8, richiesta del medico): in ⋯ → Dispositivi una riga trascinata a sinistra scopre il bottone rosso
 * «Dimentica», e un tocco lì lo fa. Le funzioni VERE di public/ponte/app.js lette dal file (il gesto, la pagina, quello che
 * fa per ogni sezione, la copia su disco e la lista dei PC), cripto.js vero, un PC finto dall'altra parte di una presa finta.
 *   - il gesto: la direzione decisa una volta — un trascinamento in verticale non apre niente —; una riga aperta alla
 *     volta; il dito verso destra, un tocco altrove, la pagina che scorre la richiudono; il clic dopo un trascinamento non
 *     conta; il fuoco sul bottone (VoiceOver, la tastiera) la apre;
 *   - la pagina: niente più «Scollega» sulle righe dei PC («Usa questo» resta); un «Dimentica «…»» per ogni riga che si può
 *     dimenticare — le postazioni solo del PC attivo collegato, le stampanti mai —; «Trascina a sinistra per dimenticare»
 *     le prime 3 volte, e mai più dopo una riga aperta col dito;
 *   - un PC: la chiave, la copia su disco e i suoi file (la cassa), la sua riga su disco (con «visto» e «usato»), dove stampa
 *     il telefono con lui, quello che dicono le sonde — via tutto; gli altri PC restano com'erano; il PC lo sa («scollega»,
 *     in una sessione breve); se non risponde: «Dimenticato. Sul PC resta l'associazione…»;
 *   - mai con un invio in corso («Finisce l'invio in corso…»);
 *   - l'attivo: «scollega» nella sua sessione, la presa chiusa, e si passa al PC acceso (se no all'ultimo usato) restando in
 *     Dispositivi; l'ultimo PC: la schermata per associarne uno;
 *   - una postazione: «stazioneScollega» al PC attivo, col numero e il nome (sul PC: stazioni.mjs); un PC che non lo conosce:
 *     la riga torna, e il perché;
 *   - un altro PC del registro: nascosto qui, contato sotto l'elenco («N nascosti · Mostra») e rimesso con «Rimetti nell'elenco».
 * Senza browser, senza rete, nomi inventati. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
const CSS = readFileSync(join(radice, "public/ponte/app.css"), "utf8");
const pezzo = (da, a) => { const i = APP.indexOf(da), j = APP.indexOf(a, i); if (i < 0 || j < i) throw new Error("non trovato: " + da); return APP.slice(i, j); };
const giri = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
if (!globalThis.crypto) globalThis.crypto = webcrypto;
await import(join(radice, "public/ponte/cripto.js"));
const PC = globalThis.PonteCripto;

// ------------------------------------------------------------------ le funzioni vere, in un telefono finto
const SORG = pezzo("  const esc = ", "  const ICO = {")
  + pezzo("  const pidOk = ", "  // Dopo il saluto `ciao`")
  + pezzo("  const DISCO_MS = 12 * 3600e3;", "  function svuota(")
  + pezzo("  // La lista delle associazioni. In memoria", "  // (3.96.4) Più PC su un telefono: al più PC_MAX")
  + pezzo("  // ------------------------------------------------------- i dispositivi", "  // ------------------------------------------------- il QR, inquadrato qui")
  + pezzo("  function dimentica(fase) {", "  async function parti(c) {");
const ESPORTA = ["dimDirezione", "dimPosto", "dimFine", "dimGiu", "dimMuovi", "dimSu", "dimClic", "dimFuoco", "dimScorre", "dimSuggerisci", "dimenticaRiga", "dimenticaPc",
  "nascosta", "nascostiLeggi", "nascRimetti", "vistaDispositivi", "discoScrivi", "fileScrivi", "salvaPcs", "leggiPcs", "DISP", "REG", "DIM_W", "DIM_NO", "DIM_LONTANO", "DIM_VECCHIO", "SCOLLEGA_MS"];
function mondo({ scollegaMs = 0 } = {}) {
  const T = { avvisi: [], render: 0, chiesti: [], scritti: [], attiva: [], presaChiusa: 0, attese: 0, svuota: 0 };
  const disco = new Map(), cassaM = new Map();
  const localStorage = { getItem: (k) => (disco.has(k) ? disco.get(k) : null), setItem: (k, v) => disco.set(k, String(v)), removeItem: (k) => disco.delete(k) };
  const S = { pcs: [], attivo: "", attivoPrima: "", pcsGrezze: [], coppia: null, canale: null, ws: null, vista: { nome: "dispositivi", ep: "" }, fase: "pronta", pari: true,
    dimAperta: "", dimVia: new Set(), dimHint: false, scollegaVia: new Set(), azzerato: new Map(), fileIdx: {}, nonSalvare: false, wsStanza: "", stanze: [], menu: false, catalogo: null };
  const righe = [];
  const $app = { querySelectorAll: (sel) => (sel === ".dsw" ? righe : sel === ".dsw.peek" ? righe.filter((r) => r.cls.has("peek")) : []), querySelector: () => righe[0] || null };
  const W = {
    S, P: PC, localStorage, PCS: "psassist.ponte.pcs.v1", CHIAVE: "psassist.ponte.v1", DOVE: "psassist.ponte.dove.v1", doveMem: {}, TEMPO: 30e3,
    $app, window: { scrollY: 0, scrollTo() {}, addEventListener() {}, matchMedia: () => ({ matches: false }) }, document: { addEventListener() {}, visibilityState: "visible", activeElement: null },
    location: { protocol: "https:", host: "ponte.prova" }, WebSocket: function (url) { return new W.Presa(url); }, Presa: null, setInterval: () => 0, requestAnimationFrame: (f) => { f(); return 0; }, cancelAnimationFrame() {},
    senzaCassa: false, cassaLeggi: async (id) => (cassaM.has(id) ? cassaM.get(id) : null), cassaScrivi: async (id, v) => { cassaM.set(id, v); }, cassaTogli: async (id) => { cassaM.delete(id); },
    cassaFai: async (modo, fn) => { const r = fn({ getAllKeys: () => ({ result: [...cassaM.keys()] }) }); return r ? r.result : undefined; },
    pronto: () => !!S.canale && S.pari === true, inLinea: () => true, davantiOra: () => false, render: () => { T.render++; }, avviso: (t, tono) => T.avvisi.push([t, tono]), zitto: () => {},
    chiedi: (cmd) => { T.chiesti.push(cmd); return W.risposta(cmd); }, risposta: async () => ({}),
    scrivi: (cmd, args, tempo, si) => { T.scritti.push({ cmd, args }); return W.scriviEsito(cmd, args, si); }, scriviEsito: async () => ({}),
    stampaHtml: () => "", CAMBIO_NO: "Finisce l'invio in corso, poi puoi cambiare PC", scritturaInVolo: () => W.inVolo, inVolo: false,
    chiudiAttese: () => { T.attese++; }, chiudiPresa: () => { T.presaChiusa++; S.ws = null; }, svuota: () => { T.svuota++; S.vista = { nome: "lista", ep: "" }; },
    attivaPc: async (id, forza) => { T.attiva.push({ id, forza }); S.coppia = S.pcs.find((p) => p.id === id) || null; S.attivo = id; S.vista = { nome: "lista", ep: "" }; S.fase = "collego"; },
    pausa: (ms) => new Promise((r) => setTimeout(r, ms)), nonSo: (cosa) => `Non so se ${cosa} è andato a buon fine`,
    rispondiSfida: () => {}, stanzeDi: (c, k) => [k], scan: null, trascino: false, rinviato: false, premuto: 0,
    // (3.97.1: la coda delle modifiche dal telefono — vuota qui; con la coda: telefono-coda.mjs)
    azAperteDi: () => [], azTogliPc: () => {}, azPerse: (n) => `${n} modifiche non salvate andranno perse`, azRinomina: () => {},
  };
  const nomi = Object.keys(W).filter((k) => !["risposta", "scriviEsito", "inVolo", "Presa"].includes(k));
  // (SCOLLEGA_MS sta con «Usa questo» e i più PC, fuori da qui: come nell'app, o più corto nella prova)
  const f = new Function(...nomi, `const SCOLLEGA_MS = ${scollegaMs || 8e3};\n` + SORG + `\nreturn { ${ESPORTA.join(", ")}, get trascino() { return trascino; } };`)(...nomi.map((k) => W[k]));
  return { S, T, W, f, disco, cassaM, righe, localStorage };
}
// una riga finta di Dispositivi (.dsw): il contenuto che il dito porta, il bottone rosso sotto
function rigaFinta(m, k) {
  const el = { dataset: { dk: k }, cls: new Set(), style: {}, offsetHeight: 90, catturata: 0 };
  el.classList = { add: (c) => el.cls.add(c), remove: (c) => el.cls.delete(c), contains: (c) => el.cls.has(c) };
  el.setPointerCapture = () => { el.catturata++; };
  const faccia = { style: {}, closest: (s) => (s === ".dsw" ? el : null) };
  const btn = { dataset: { dk: k }, style: {}, closest: (s) => (s === ".dsw" ? el : /\.dimbtn/.test(s) ? btn : null) };
  el.firstElementChild = faccia; el.lastElementChild = btn; el.faccia = faccia; el.btn = btn;
  el.closest = (s) => (s === ".dsw" ? el : null);
  m.righe.push(el);
  return el;
}
const fuori = { closest: () => null };   // (un tocco fuori dalle righe: la testata, un bottone d'altro)
let tempo = 1000;
const dito = (m, el, tipo, x, y, dt = 16, target = el ? el.faccia : fuori) => { tempo += dt; m.f[{ giu: "dimGiu", muovi: "dimMuovi", su: "dimSu" }[tipo]]({ type: "pointer" + tipo, target, clientX: x, clientY: y, pointerId: 7, button: 0, timeStamp: tempo }); };
// un trascinamento: giù, `n` passi fino a (dx, dy), su
function trascina(m, el, dx, dy = 0, { n = 8, dt = 16, alza = true, x0 = 300, y0 = 400 } = {}) {
  dito(m, el, "giu", x0, y0, 0);
  for (let i = 1; i <= n; i++) dito(m, el, "muovi", x0 + (dx * i) / n, y0 + (dy * i) / n, dt);
  if (alza) dito(m, el, "su", x0 + dx, y0 + dy, dt);
}

// ------------------------------------------------------------------ 1. il gesto
console.log("\nil gesto: la direzione una volta, una riga aperta alla volta");
{
  const { f } = mondo();
  check(f.dimDirezione(4, 5) === "" && f.dimDirezione(3, 30) === "y" && f.dimDirezione(-30, 4) === "x" && f.dimDirezione(-20, -20) === "y" && f.dimDirezione(25, 2) === "x",
    "la direzione si decide dopo 10 px: in verticale (anche in diagonale) è la pagina, in orizzontale la riga");
  check(f.dimPosto(0, -40) === -40 && f.dimPosto(0, -f.DIM_W - 30) === -f.DIM_W && f.dimPosto(0, 60) <= 12 && f.dimPosto(-f.DIM_W, 30) === -f.DIM_W + 30,
    "sotto il dito: la riga segue il dito fino al bottone, mai oltre (e verso destra, chiusa, quasi niente)");
  check(f.dimFine(0, -60, 0) === true && f.dimFine(0, -30, 0) === false && f.dimFine(0, -20, -0.6) === true && f.dimFine(-f.DIM_W, 20, 0.5) === false && f.dimFine(-f.DIM_W, 30, 0) === true,
    "a dito alzato: aperta oltre la metà; un colpo deciso a sinistra apre anche corto, uno a destra chiude");
  check(f.DIM_W >= 44 && /\.dimbtn \{[^}]*min-height: 44px/.test(CSS) && /\.dsw \{[^}]*--dimw: 96px/.test(CSS) && /\.dsw\.aperta > \.dimbtn/.test(CSS),
    "il bottone rosso: si scopre per 96 px, mai sotto i 44 punti, ed entra insieme alla riga");
  check(/\.dsw > \.dsp \{[^}]*touch-action: pan-y/.test(CSS) && /\.dsw > \.dsp \{[^}]*transition: transform/.test(CSS) && /\.dsw\.tira > \.dsp \{ transition: none/.test(CSS),
    "la pagina scorre in verticale da sé (touch-action: pan-y); il dito muove solo un transform, la molla solo a dito alzato");
}
{
  const m = mondo(), A = rigaFinta(m, "pc:A"), B = rigaFinta(m, "pc:B");
  trascina(m, A, 6, 140);
  check(m.S.dimAperta === "" && !A.cls.has("aperta") && !A.faccia.style.transform && !m.f.trascino && !A.catturata,
    "un trascinamento in verticale sulla riga: la pagina scorre, la riga non si apre e non si muove");
  trascina(m, A, -24, 60);
  check(m.S.dimAperta === "" && !A.faccia.style.transform, "…anche in diagonale (più giù che di lato): niente");
  trascina(m, A, -140, 8, { alza: false });
  check(m.f.trascino === true && /translate3d\(-(9\d|1\d\d)(\.\d+)?px/.test(A.faccia.style.transform) && A.btn.style.transform === A.faccia.style.transform && A.cls.has("tira") && A.catturata === 1,
    `in orizzontale: la riga segue il dito (${A.faccia.style.transform}), il bottone rosso attaccato a lei, e niente si ridisegna sotto il dito`);
  dito(m, A, "su", 160, 408);
  check(m.S.dimAperta === "pc:A" && A.cls.has("aperta") && !A.cls.has("tira") && !A.faccia.style.transform && !A.btn.style.transform && m.f.trascino === false,
    "alzato il dito: aperta (il bottone «Dimentica» si vede), la molla la porta al suo posto");
  check(m.f.dimClic({ target: A.faccia }) === true, "il clic che segue un trascinamento non conta");
  trascina(m, B, -150, 0);
  check(m.S.dimAperta === "pc:B" && B.cls.has("aperta") && !A.cls.has("aperta"), "un'altra riga trascinata: si apre lei, e la prima si chiude — una alla volta");
  trascina(m, B, 120, 0);
  check(m.S.dimAperta === "" && !B.cls.has("aperta"), "il dito verso destra sulla riga aperta: si chiude");
  // un colpo veloce e corto a sinistra
  trascina(m, A, -36, 0, { n: 3, dt: 12 });
  check(m.S.dimAperta === "pc:A", "un colpo di dito deciso, anche corto: si apre");
  // fermo prima di alzare: nessun colpo — conta dove sta
  trascina(m, B, -30, 0, { n: 3, dt: 12, alza: false });
  check(!A.cls.has("aperta") && m.S.dimAperta === "", "il dito su un'altra riga: quella aperta si chiude subito (una alla volta)");
  dito(m, B, "su", 270, 400, 300);
  check(m.S.dimAperta === "" && !B.cls.has("aperta"), "lo stesso tratto corto, ma fermo prima di alzare il dito: la riga torna chiusa");
}
{
  // un dito di prima mai alzato qui (il mouse lasciato fuori dalla pagina): il gesto dopo non resta bloccato
  const m = mondo(), A = rigaFinta(m, "pc:A"), B = rigaFinta(m, "pc:B");
  trascina(m, A, -60, 0, { alza: false });
  trascina(m, B, -150, 0);
  check(m.S.dimAperta === "pc:B" && !A.cls.has("aperta") && !A.cls.has("tira") && !A.faccia.style.transform && m.f.trascino === false,
    "un dito che non si è mai alzato su una riga (il mouse lasciato fuori): il gesto dopo, su un'altra, va — e la prima torna al suo posto");
}
{
  const m = mondo(), A = rigaFinta(m, "pc:A"), B = rigaFinta(m, "reg:h1");
  trascina(m, A, -150);
  m.f.dimClic({ target: A.faccia });   // (il clic del trascinamento)
  dito(m, null, "giu", 20, 20, 600, fuori);
  check(m.S.dimAperta === "" && !A.cls.has("aperta"), "un tocco altrove (fuori dalle righe): la riga aperta si chiude");
  trascina(m, A, -150);
  m.f.dimClic({ target: A.faccia });
  tempo += 600;
  dito(m, B, "giu", 300, 600, 600);
  dito(m, B, "su", 300, 600);
  check(m.S.dimAperta === "" && m.f.dimClic({ target: B.faccia }) === true, "un tocco su un'altra riga: la riga aperta si chiude, e quel tocco non fa altro (niente «Usa questo» per sbaglio)");
  trascina(m, A, -150);
  await attendi(500);
  check(m.f.dimClic({ target: A.faccia }) === true && m.S.dimAperta === "", "un tocco sulla riga aperta (non sul bottone): si richiude");
  trascina(m, A, -150);
  await attendi(500);
  check(m.f.dimClic({ target: A.btn }) === false, "il tocco sul bottone «Dimentica» passa: è lui che dimentica");
  m.W.window.scrollY = 4;
  m.f.dimScorre();
  check(m.S.dimAperta === "pc:A", "la pagina che si muove appena (4 px): resta aperta");
  m.W.window.scrollY = 60;
  m.f.dimScorre();
  check(m.S.dimAperta === "" && !A.cls.has("aperta"), "la pagina che scorre: si chiude");
  m.f.dimFuoco({ target: A.btn });
  check(m.S.dimAperta === "pc:A" && A.cls.has("aperta"), "senza dito (VoiceOver, la tastiera): il fuoco sul bottone «Dimentica» apre la riga, e il bottone si vede");
}

// ------------------------------------------------------------------ 2. la pagina
console.log("\nla pagina: «Dimentica» al posto di «Scollega», per riga");
const pcDi = (id, x = {}) => ({ id, k: PC.casuale(32), dev: "dev-" + id, kind: "completo", nome: "", stanza: "a".repeat(32), ...x });
{
  const m = mondo();
  const A = pcDi("A", { nome: "Box 3", ver: "3.96.8", visto: Date.now() }), B = pcDi("B", { nome: "Studio medici", ver: "3.96.8", visto: Date.now() - 3600e3 });
  Object.assign(m.S, { pcs: [A, B], coppia: A, attivo: "A", canale: {}, pari: true });
  m.f.DISP.set("A", { stato: "qui", ts: Date.now(), info: { kind: "completo", nome: "Box 3", versione: "3.96.8", stazioni: [{ id: "S1", nome: "Sala rossa", presente: true }, { id: "S2", nome: "OBI", presente: false }],
    stampanti: { etichette: { nome: "Zebra", vista: true }, a4: { nome: "HP", vista: true } } } });
  m.f.DISP.set("B", { stato: "su", ts: Date.now(), info: { kind: "completo", nome: "Studio medici", versione: "3.96.8", stazione: { nome: "Infermeria", presente: true } } });
  m.f.REG.l = [{ h: "h-triage", nome: "Triage", kind: "pc", quando: "adesso" }, { h: "h-sala", nome: "PC sala", kind: "pc", fa: 1000 }];
  m.f.REG.stato = "ok";
  let h = m.f.vistaDispositivi();
  const righePc = h.split('class="dsw').filter((x) => /data-dk="pc:/.test(x));
  check(!/>Scollega</.test(h) && !/data-a="pcvia"/.test(h), "nessun «Scollega» sulle righe dei PC: dimenticarlo è la riga trascinata a sinistra");
  check(/data-a="pc" data-id="B"[^>]*>Usa questo</.test(h) && !/data-a="pc" data-id="A"/.test(h), "«Usa questo» resta (non per quello in uso)");
  check(righePc.length === 2 && /data-a="dimvia" data-dk="pc:A"[^>]*aria-label="Dimentica «Box 3»"/.test(h) && /data-dk="pc:B"[^>]*aria-label="Dimentica «Studio medici»"/.test(h),
    "ogni PC: il bottone «Dimentica», col suo nome per VoiceOver («Dimentica «Box 3»»)");
  check(/data-dk="sta:A:S1" data-sta="S1" data-nome="Sala rossa"/.test(h) && /data-dk="sta:A:S2"/.test(h) && !/data-dk="sta:B:/.test(h),
    "le postazioni del PC attivo, collegato: si possono dimenticare (col numero e il nome); quelle di un altro PC si guardano e basta");
  check(/data-dk="reg:h-triage"/.test(h) && /data-dk="reg:h-sala"/.test(h), "gli altri PC del registro: si possono nascondere");
  const stampanti = h.slice(h.indexOf(">Stampanti<"), h.indexOf(">Altri PC con PS Assist<"));
  check(stampanti.length > 20 && !/dsw|dimvia/.test(stampanti), "le stampanti: niente da trascinare (sono della loro postazione)");
  m.S.pari = false;
  h = m.f.vistaDispositivi();
  check(!/data-dk="sta:/.test(h), "il PC attivo che non risponde: le sue postazioni si guardano e basta (il comando va nella sua sessione)");
  // la riga «Trascina a sinistra per dimenticare»: le prime 3 aperture, e mai più dopo una riga aperta col dito
  const viste = [];
  for (let i = 0; i < 4; i++) { m.f.dimSuggerisci(); viste.push((m.f.vistaDispositivi().match(/Trascina a sinistra per dimenticare/g) || []).length); }
  check(viste.join() === "1,1,1,0", `«Trascina a sinistra per dimenticare»: una volta per pagina, le prime 3 aperture (${viste.join(", ")})`);
  const m2 = mondo(), X = rigaFinta(m2, "pc:A");
  m2.f.dimSuggerisci();
  trascina(m2, X, -150);
  m2.f.dimSuggerisci();
  check(m2.S.dimHint === false && m2.localStorage.getItem("psassist.ponte.dimentica.v1") === "3", "dopo la prima riga aperta col dito, la riga di aiuto non torna (sul telefono solo un numero)");
}

// ------------------------------------------------------------------ 3. un PC: tutto via, e il PC lo sa
console.log("\nun PC di questo iPhone: tutto quello che il telefono tiene di lui, via");
// un PC finto dall'altra parte di una presa finta: la stanza dice «pari», il PC risponde al saluto e a «scollega»
function presaFinta(kPc, { risponde = true, pari = true } = {}) {
  return class {
    constructor(url) {
      this.url = url; this.readyState = 1; this.inviati = [];
      presaFinta.ultima = this;
      setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify({ pari }) }), 5);
    }
    async send(f) {
      this.inviati.push(f);
      if (!risponde || typeof f === "string") return;
      const b = new Uint8Array(f), h = PC.leggiTestata(b), ch = await PC.chiaviCoppia(kPc);
      if (h.tipo === PC.TIPO.SALUTO_TEL) {
        const m = (await PC.apri(ch.salutoTel, b, PC.TIPO.SALUTO_TEL)).dati, nPc = PC.casuale(16);
        this.canale = PC.canalePc(await PC.chiaviSessione(kPc, PC.daB64u(m.n), nPc));
        this.saluto = m;
        this.onmessage({ data: (await PC.sigilla(ch.salutoPc, PC.TIPO.SALUTO_PC, 0, { v: 1, n: PC.b64u(nPc), eco: m.n })).buffer });
      } else if (h.tipo === PC.TIPO.DATI_TEL && this.canale) {
        const d = await this.canale.decifra(b);
        this.comando = d;
        this.onmessage({ data: (await this.canale.cifra({ re: d.id, ok: true })).buffer });
      }
    }
    close(c) { this.chiusa = c || 1000; }
  };
}
// il telefono con tre PC, e di ognuno: la chiave, la copia su disco, un PDF aperto, la riga su disco, dove stampa, le sonde
async function treP(m) {
  const pcs = ["A", "B", "C"].map((id, i) => pcDi(id, { nome: ["Box 3", "Box 7", "Studio medici"][i], ver: "3.96.8", visto: Date.now() - (i + 1) * 60e3, usato: Date.now() - (i + 1) * 3600e3 }));
  for (const p of pcs) {
    m.cassaM.set(p.id, { k: "chiave-" + p.id });
    await m.f.discoScrivi({ v: 1, pc: p.id, ts: Date.now(), pazienti: [{ ep: "1", nome: "ROSSI MARIO" }], esiti: [] });
    await m.f.fileScrivi(p.id, "1", "p", "ref1", new Uint8Array([37, 80, 68, 70, 45, 49]));
    m.f.DISP.set(p.id, { stato: "su", ts: Date.now() });
    m.S.azzerato.set(p.id, 2);
  }
  m.localStorage.setItem("psassist.ponte.dove.v1", JSON.stringify({ A: "qui", B: "stazione", C: "sta:S9" }));
  m.W.doveMem.B = "stazione";
  Object.assign(m.S, { pcs, coppia: pcs[0], attivo: "A", canale: null, pari: true });
  m.f.salvaPcs();
  return pcs;
}
const chiaviDi = (m, id) => [...m.cassaM.keys()].filter((k) => k === id || k.startsWith(`copia:${id}`) || k.startsWith(`copia.file:${id}:`));
{
  const m = mondo();
  const [, B] = await treP(m);
  m.f.REG.l = [{ h: "h-B", nome: "Box 7", kind: "pc", tel: "imp-B", fa: 1000, stas: [{ nome: "Infermeria", tag: "tag-B" }] }, { h: "h-staB", nome: "Infermeria", kind: "stazione", fa: 1000, stz: { tag: "tag-B" } },
    { h: "h-altro", nome: "Triage", kind: "pc", fa: 1000 }];
  B.impronte = ["imp-B"];
  m.W.Presa = presaFinta(B.k);
  const prima = chiaviDi(m, "B").length, primaA = chiaviDi(m, "A").length + chiaviDi(m, "C").length;
  const btn = { dataset: { dk: "pc:B" } };
  const r = await m.f.dimenticaRiga(btn);
  await giri();
  const presa = presaFinta.ultima, su = JSON.parse(m.localStorage.getItem("psassist.ponte.pcs.v1"));
  check(r === true && presa && presa.saluto && presa.saluto.dev === "dev-B" && presa.comando && presa.comando.cmd === "scollega" && presa.chiusa === 1000,
    "il PC lo sa: una sessione breve nella sua stanza (il suo dev), «scollega» cifrato, la presa chiusa subito");
  check(prima === 3 && chiaviDi(m, "B").length === 0 && chiaviDi(m, "A").length + chiaviDi(m, "C").length === primaA,
    `nella cassa (IndexedDB): via la sua chiave, la sua copia e il suo PDF (${prima} → 0); quelli degli altri PC restano (${primaA})`);
  check(!Object.keys(m.S.fileIdx).some((k) => k.includes(":B:")) && Object.keys(m.S.fileIdx).length === 2, "l'indice dei file aperti: senza i suoi");
  check(m.S.pcs.map((p) => p.id).join() === "A,C" && su.v.map((p) => p.id).join() === "A,C" && su.attivo === "A" && !/Box 7/.test(JSON.stringify(su)),
    "la lista: in memoria e su disco senza di lui (né il nome, né la versione, né «visto» e «usato»); l'attivo resta quello");
  const dove = JSON.parse(m.localStorage.getItem("psassist.ponte.dove.v1"));
  check(!("B" in dove) && dove.A === "qui" && dove.C === "sta:S9" && !("B" in m.W.doveMem) && !m.f.DISP.has("B") && !m.S.azzerato.has("B") && m.f.DISP.has("A"),
    "dove stampava il telefono con lui, le sue sonde, il suo contatore: via — degli altri, niente");
  check(m.f.nascosta(m.f.REG.l[0]) && m.f.nascosta(m.f.REG.l[1]) && !m.f.nascosta(m.f.REG.l[2]),
    "fra gli «Altri PC» non ricompare da solo (né la sua riga del registro, né le sue postazioni); gli altri sì");
  m.f.REG.stato = "ok";
  const pagB = m.f.vistaDispositivi();
  check(/>2 nascosti · Mostra</.test(pagB) && /data-dk="reg:h-altro"/.test(pagB) && !/data-dk="reg:h-(B|staB)"/.test(pagB), "(3.99.5) …ma non sparisce in silenzio: lui e la sua postazione sono contati, «2 nascosti · Mostra»");
  m.S.nascAperti = true;
  check(/Infermeria<\/b><span class="dtipo">Postazione infermieri/.test(m.f.vistaDispositivi()), "…e aperti si vede la sua postazione, che si può rimettere nell'elenco");
  m.S.nascAperti = false;
  check(m.T.avvisi.some(([t]) => t === "«Box 7» dimenticato: lo sa anche il PC") && m.S.coppia.id === "A" && !m.T.attiva.length, "««Box 7» dimenticato: lo sa anche il PC»; il PC in uso resta quello");
}
{
  // il PC non risponde (nella sua stanza nessuno): dimenticato lo stesso, e lo si dice
  const m = mondo({ scollegaMs: 300 });
  const [, , C] = await treP(m);
  m.W.Presa = presaFinta(C.k, { risponde: false });
  const t0 = Date.now();
  const r = await m.f.dimenticaRiga({ dataset: { dk: "pc:C" } });
  const nota = m.T.avvisi.find(([t]) => /^Dimenticato\./.test(t));
  check(r === false && m.S.pcs.map((p) => p.id).join() === "A,B" && chiaviDi(m, "C").length === 0 && Date.now() - t0 < 3000,
    "il PC non risponde: sul telefono dimenticato lo stesso (la chiave, la copia, la riga)");
  check(nota && nota[0] === "Dimenticato. Sul PC resta l'associazione finché non fai «Scollega l'iPhone» lì o un QR nuovo" && nota[1] === "warn",
    `…e lo si dice: «${nota && nota[0]}»`);
  check(m.f.SCOLLEGA_MS === 300 && /const SCOLLEGA_MS = 8e3;/.test(APP), "(nell'app il PC ha 8 secondi per rispondere; qui 300 ms)");
  const m2 = mondo();
  const [, , C2] = await treP(m2);
  m2.W.Presa = presaFinta(C2.k, { pari: false });
  const t1 = Date.now();
  check(await m2.f.dimenticaRiga({ dataset: { dk: "pc:C" } }) === false && Date.now() - t1 < 1000, "il ripetitore dice che il PC non c'è: subito, senza aspettare gli 8 secondi");
}
{
  // un invio in corso: niente
  const m = mondo();
  await treP(m);
  m.W.inVolo = true;
  const A = rigaFinta(m, "pc:B");
  trascina(m, A, -150);
  const r = await m.f.dimenticaRiga({ dataset: { dk: "pc:B" } });
  check(r === null && m.S.pcs.length === 3 && chiaviDi(m, "B").length === 3 && m.T.avvisi.some(([t, tono]) => t === "Finisce l'invio in corso, poi puoi dimenticarlo" && tono === "warn") && m.S.dimAperta === "",
    "con un invio in corso (un ordine, una stampa…): niente dimenticato — «Finisce l'invio in corso, poi puoi dimenticarlo», e la riga si richiude");
  const r2 = await m.f.dimenticaRiga({ dataset: { dk: "sta:A:S1", sta: "S1", nome: "Sala rossa" } });
  check(r2 === null && !m.T.scritti.length, "…nemmeno una postazione");
}

// ------------------------------------------------------------------ 4. l'attivo
console.log("\nil PC in uso, dimenticato: la sessione si chiude, e si passa a un altro");
{
  const m = mondo();
  const [A, B, C] = await treP(m);
  m.S.canale = {};
  m.f.DISP.set("B", { stato: "giu", ts: Date.now() }); m.f.DISP.set("C", { stato: "su", ts: Date.now() });   // (acceso: C)
  m.W.risposta = async (cmd) => (cmd === "scollega" ? {} : Promise.reject(new Error("no")));
  const r = await m.f.dimenticaRiga({ dataset: { dk: "pc:A" } });
  await giri();
  check(r === true && m.T.chiesti.join() === "scollega" && m.T.presaChiusa === 1 && m.T.attese === 1 && m.S.canale === null,
    "l'attivo collegato: «scollega» nella sua sessione (il PC chiude l'associazione), poi la presa chiusa pulita e le domande finite");
  check(chiaviDi(m, "A").length === 0 && m.S.pcs.map((p) => p.id).join() === "B,C", "…e di lui sul telefono non resta niente");
  check(m.T.attiva.length === 1 && m.T.attiva[0].id === "C" && m.T.attiva[0].forza === true && m.S.coppia === C,
    "si passa al PC acceso (C), come sceglie l'apertura — non al primo della lista (B, spento)");
  check(m.S.vista.nome === "dispositivi", "…restando in Dispositivi");
  check(/await attivaPc\(p\.id, true\);[\s\S]{0,140}accendi\(\);/.test(APP), "(e da lì il ricollegamento da sé della 3.96.7: accendi)");
  void A; void B;
}
{
  // nessuno acceso: l'ultimo usato
  const m = mondo();
  const [A, B, C] = await treP(m);
  B.usato = Date.now() - 60e3; C.usato = Date.now() - 7200e3;
  m.f.DISP.set("B", { stato: "giu", ts: Date.now() }); m.f.DISP.set("C", { stato: "giu", ts: Date.now() });
  const r = await m.f.dimenticaRiga({ dataset: { dk: "pc:A" } });   // (l'attivo che non risponde: niente sessione — una breve)
  check(m.T.attiva.length === 1 && m.T.attiva[0].id === "B" && m.T.presaChiusa === 1 && !m.T.chiesti.length && r === false,
    "l'attivo che non risponde, nessun altro acceso: la presa chiusa, si passa all'ultimo usato (B), e la nota dice che il PC non lo sa");
  void A;
}
{
  // l'ultimo PC: la schermata per associarne uno
  const m = mondo();
  const A = pcDi("A", { nome: "Box 3" });
  m.cassaM.set("A", { k: "chiave-A" });
  await m.f.discoScrivi({ v: 1, pc: "A", ts: Date.now(), pazienti: [], esiti: [] });
  Object.assign(m.S, { pcs: [A], coppia: A, attivo: "A", canale: {}, pari: true });
  m.f.salvaPcs();
  m.localStorage.setItem("psassist.ponte.nascosti.v1", JSON.stringify({ "h:h-x": { tel: "", ts: 1 } }));
  m.localStorage.setItem("psassist.ponte.dimentica.v1", "2");
  const r = await m.f.dimenticaRiga({ dataset: { dk: "pc:A" } });
  check(r === true && m.S.fase === "senza" && m.S.pcs.length === 0 && !m.T.attiva.length && m.cassaM.size === 0 && m.localStorage.getItem("psassist.ponte.pcs.v1") === null,
    "l'ultimo PC dimenticato: la schermata per associarne uno (Scansiona il QR), e niente resta — né chiavi, né copie, né la lista");
  check(m.localStorage.getItem("psassist.ponte.nascosti.v1") === null && m.localStorage.getItem("psassist.ponte.dimentica.v1") === null && !m.f.nascosta({ h: "h-x" }),
    "…né gli altri PC nascosti, né il conto della riga «Trascina…»: sul telefono niente di Dispositivi");
  check(m.T.avvisi.some(([t]) => t === "«Box 3» dimenticato: lo sa anche il PC"), "…con la nota di quello che è successo");
}

// ------------------------------------------------------------------ 5. una postazione
console.log("\nuna postazione infermiere: il PC attivo la scollega");
{
  const m = mondo();
  const A = pcDi("A", { nome: "Box 3" });
  Object.assign(m.S, { pcs: [A], coppia: A, attivo: "A", canale: {}, pari: true });
  m.f.DISP.set("A", { stato: "qui", ts: Date.now(), info: { stazioni: [{ id: "S1", nome: "Sala rossa", presente: true }, { id: "S2", nome: "OBI", presente: true }] } });
  const datiDispositivo = { stazione: { nome: "OBI", presente: true } };   // (dopo: una sola — il PC la dice senza numero)
  m.W.risposta = async (cmd) => (cmd === "dispositivo" ? datiDispositivo : cmd === "richieste" ? { gruppi: [] } : {});
  m.W.scriviEsito = async () => ({ nome: "Sala rossa" });
  const riga = rigaFinta(m, "sta:A:S1");
  trascina(m, riga, -150);
  const r = await m.f.dimenticaRiga({ dataset: { dk: "sta:A:S1", sta: "S1", nome: "Sala rossa" } });
  await giri();
  check(r === true && m.T.scritti.length === 1 && m.T.scritti[0].cmd === "stazioneScollega" && m.T.scritti[0].args.sta === "S1" && m.T.scritti[0].args.nome === "Sala rossa",
    "«stazioneScollega» al PC attivo, una scrittura col suo numero: la stazione (S1) e il nome che il telefono ha mostrato");
  check(riga.cls.has("va") && riga.style.height === "90px", "la riga se ne va: si chiude in altezza (dalla sua altezza a zero)");
  check(m.T.avvisi.some(([t]) => t === "«Sala rossa» dimenticata: «Box 3» non ci stampa più") && m.T.chiesti.includes("dispositivo") && m.T.chiesti.includes("richieste"),
    "««Sala rossa» dimenticata: «Box 3» non ci stampa più»; l'elenco si rilegge dal PC (e dove stampa il telefono)");
  const h = m.f.vistaDispositivi();
  check(!/Sala rossa/.test(h) && /OBI/.test(h) && !m.S.dimVia.size, "nella pagina: la postazione non c'è più, l'altra sì");
}
{
  // un PC che non conosce il comando (prima della 3.96.8): la riga torna, e il perché
  const m = mondo();
  const A = pcDi("A", { nome: "Box 3" });
  Object.assign(m.S, { pcs: [A], coppia: A, attivo: "A", canale: {}, pari: true });
  m.f.DISP.set("A", { stato: "qui", ts: Date.now(), info: { stazione: { nome: "Infermeria", presente: true } } });
  m.W.scriviEsito = async () => { throw new Error("Comando sconosciuto"); };
  const r = await m.f.dimenticaRiga({ dataset: { dk: "sta:A:", sta: "", nome: "Infermeria" } });
  check(r === false && !("sta" in m.T.scritti[0].args) && m.T.scritti[0].args.nome === "Infermeria" && /Infermeria/.test(m.f.vistaDispositivi())
    && m.T.avvisi.some(([t, tono]) => t === "Questo PC non lo sa ancora fare: aggiorna PS Assist sul PC" && tono === "err"),
    "una stazione sola (senza numero: il PC controlla il nome); un PC di prima: la riga torna, «Questo PC non lo sa ancora fare: aggiorna PS Assist sul PC»");
  m.S.pari = false;
  const r2 = await m.f.dimenticaRiga({ dataset: { dk: "sta:A:", sta: "", nome: "Infermeria" } });
  check(r2 === null && m.T.scritti.length === 1, "il PC che non risponde adesso: niente mandato, e lo si dice");
}

// ------------------------------------------------------------------ 6. un altro PC del registro
console.log("\nun altro PC con PS Assist: nascosto qui, contato, e si rimette nell'elenco");
{
  const m = mondo();
  const A = pcDi("A", { nome: "Box 3", impronte: ["imp-A"] });
  Object.assign(m.S, { pcs: [A], coppia: A, attivo: "A", canale: {}, pari: true });
  m.f.REG.l = [{ h: "h-sala", nome: "PC sala", kind: "pc", fa: 1000 }, { h: "h-tri", nome: "Triage", kind: "pc", fa: 1000, tel: "imp-altro" }, { h: "h-x", nome: "Ambulatorio", kind: "pc", quando: "oggi" }];
  m.f.REG.stato = "ok";
  for (const h of ["h-sala", "h-tri", "h-x"]) await m.f.dimenticaRiga({ dataset: { dk: "reg:" + h } });
  const pag = m.f.vistaDispositivi();
  check(!/PC sala|Triage|Ambulatorio/.test(pag) && m.T.avvisi.some(([t]) => t === "«PC sala» nascosto su questo iPhone: lo ritrovi in fondo agli «Altri PC», in «nascosti · Mostra»"),
    "tre righe d'altri, dimenticate: nascoste, e l'avviso dice dove ritrovarle (non più «torna se si associa di nuovo»: le righe d'altri non lo dicono mai)");
  // (3.99.5) contate, e si rivedono: il nome, che cosa sono, quando — ognuna con «Rimetti nell'elenco»
  check(/>3 nascosti · Mostra</.test(pag) && /oltre a quelli nascosti/.test(pag) && !/Rimetti/.test(pag), "sotto gli «Altri PC»: «3 nascosti · Mostra» (e mai «Nessun altro PC» quando ce ne sono di nascosti)");
  m.S.nascAperti = true;
  let ap = m.f.vistaDispositivi();
  check(/PC sala<\/b><span class="dtipo">PC medico/.test(ap) && /visto nelle ultime 24 ore/.test(ap) && (ap.match(/data-a="nascrimetti"/g) || []).length === 3 && /aria-expanded="true">3 nascosti · Chiudi/.test(ap),
    "aperti: il nome, il tipo e quando si sono visti, tre «Rimetti nell'elenco»");
  const primaN = m.localStorage.getItem("psassist.ponte.nascosti.v1");
  m.f.nascRimetti("h-x"); m.f.nascRimetti("h-tri");
  ap = m.f.vistaDispositivi();
  check(/data-dk="reg:h-x"/.test(ap) && /data-dk="reg:h-tri"/.test(ap) && !/data-dk="reg:h-sala"/.test(ap) && />1 nascosto · Chiudi</.test(ap) && !/h-x|h-tri/.test(m.localStorage.getItem("psassist.ponte.nascosti.v1")),
    "«Rimetti nell'elenco»: tornano fra gli «Altri PC», sul telefono non resta il segno; resta «1 nascosto»");
  m.localStorage.setItem("psassist.ponte.nascosti.v1", primaN);
  const salvato = m.localStorage.getItem("psassist.ponte.nascosti.v1");
  check(!/PC sala|Triage|Ambulatorio/.test(salvato) && /h-sala/.test(salvato), "sul telefono solo le impronte opache del registro: nessun nome");
  m.f.REG.l[0] = { ...m.f.REG.l[0], tel: "imp-nuovo" };      // PC sala: associato (a un telefono qualunque)
  m.f.REG.l[1] = { ...m.f.REG.l[1], tel: "imp-ancora-un-altro" };   // Triage: associato di nuovo, a un altro
  const m2 = mondo();
  m2.localStorage.setItem("psassist.ponte.nascosti.v1", salvato);
  const n = m2.f.nascostiLeggi();
  check(!m2.f.nascosta(m.f.REG.l[0], n) && !m2.f.nascosta(m.f.REG.l[1], n) && m2.f.nascosta(m.f.REG.l[2], n),
    "associati di nuovo (un telefono che non è quello di quando li si è nascosti): tornano; una riga d'altri che non lo dice, resta nascosta");
  check(m2.f.nascosta({ h: "h-tri", tel: "imp-altro" }, n), "…ancora lo stesso telefono di allora: resta nascosta");
}

console.log(`\ndimentica: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
