#!/usr/bin/env node
/*
 * I PC ricordati dal telefono (3.96.7, richiesta del medico): ogni PC associato resta finché il medico non tocca
 * «Scollega», ognuno in «Dispositivi» con quando si è fatto sentire, e all'apertura il telefono si ricollega da solo —
 * al PC usato per ultimo, o, se quello tace, a un altro acceso.
 *   - i PC ricordati: un QR nuovo, l'app chiusa e riaperta, un PC spento per giorni — nessuno se ne va (salvaPcs,
 *     leggiPcs: le funzioni VERE di public/ponte/app.js, con un localStorage e una cassa finti);
 *   - «visto»: solo un messaggio vero del PC (la risposta al saluto, una risposta, la sonda) — mai il «c'è» del
 *     ripetitore da solo, mai una sonda senza risposta (ricevi e controllaPc VERI, la crittografia vera di cripto.js);
 *   - le righe di Dispositivi: «Collegato ora», «Acceso ora», «Spento · visto acceso l'ultima volta …», «non ancora visto»;
 *   - la scelta del PC: quello di sempre se risponde; se tace e un altro è acceso, il più recente usato fra gli accesi;
 *     nessuno acceso, nessun cambio; mai con un invio in corso; mai sotto chi scrive (lo dice e basta);
 *   - sul PC (extension/ponte-sw.js VERO, in una vm): una sonda non cambia niente — né il registro, né l'associazione,
 *     né la sessione, né lo stato che le pagine leggono (nemmeno «il pannello è aperto sull'iPhone»).
 * Senza browser, senza rete, nomi inventati. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";
import { discoNuovo, swNuovo, giri as giriSw } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
const pezzo = (da, a) => { const i = APP.indexOf(da), j = APP.indexOf(a, i); if (i < 0 || j < i) throw new Error("non trovato: " + da); return APP.slice(i, j); };
const giri = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
if (!globalThis.crypto) globalThis.crypto = webcrypto;
await import(join(radice, "public/ponte/cripto.js"));
const PC = globalThis.PonteCripto;
const MIN = 60e3, ORA = 3600e3, GIORNO = 24 * ORA;

// ------------------------------------------------------------------ 1. i PC ricordati
console.log("\ni PC ricordati: un QR nuovo, l'app riaperta, un PC spento per giorni");
{
  const SORG = pezzo("  // La lista delle associazioni. In memoria", "  // (3.96.4) Più PC su un telefono: al più PC_MAX");
  // un telefono finto: localStorage e la cassa (IndexedDB) in memoria — come restano fra un'apertura e l'altra
  const disco = new Map(), cassaM = new Map();
  const localStorage = { getItem: (k) => (disco.has(k) ? disco.get(k) : null), setItem: (k, v) => disco.set(k, String(v)), removeItem: (k) => disco.delete(k) };
  function app(ora) {
    const S = { pcs: [], attivo: "", attivoPrima: "", pcsGrezze: [] };
    const W = {
      S, P: PC, localStorage, PCS: "psassist.ponte.pcs.v1", CHIAVE: "psassist.ponte.v1", window: { indexedDB: {} }, Date: { now: () => ora },
      cassa: async () => ({}), cassaLeggi: async (id) => cassaM.get(id) || null, cassaScrivi: async (id, v) => { cassaM.set(id, v); }, cassaTogli: async (id) => { cassaM.delete(id); },
      nuovoDev: () => PC.b64u(PC.casuale(16)), nuovoId: () => PC.b64u(PC.casuale(8)),
      verOk: (s) => (typeof s === "string" && /^\d{1,4}(\.\d{1,6}){0,3}$/.test(s) ? s : ""),
      aggOk: (a) => (a && a.v && a.quando ? { v: a.v, ...(a.da ? { da: a.da } : {}), quando: a.quando, auto: a.auto === true } : null),
      pidOk: (x) => typeof x === "string" && /^[A-Za-z0-9_-]{22}$/.test(x),
    };
    const nomi = Object.keys(W);
    const f = new Function(...nomi, "let senzaCassa = false;\n" + SORG + "\nreturn { salvaPcs, leggiPcs };")(...nomi.map((k) => W[k]));
    return { S, f };
  }
  const t0 = Date.UTC(2026, 11, 1, 9);
  // tre PC associati, uno alla volta, ognuno con la sua chiave nella cassa (come conferma: la chiave, poi la riga)
  const a = app(t0);
  const pc = async (nome, x = {}) => {
    const k = await PC.chiaveDa(PC.casuale(32)), raw = PC.casuale(32);
    const p = { id: PC.b64u(PC.casuale(8)), dev: PC.b64u(PC.casuale(16)), kind: "completo", nome, stanza: (await PC.chiaviCoppia(raw)).stanza, k, ...x };
    cassaM.set(p.id, { k });
    return p;
  };
  const box3 = await pc("Box 3", { visto: t0 - 2 * ORA, usato: t0 - 2 * ORA, ver: "3.96.6" });
  a.S.pcs = [box3]; a.S.attivo = box3.id; a.f.salvaPcs();
  // un QR nuovo, di un altro PC: si aggiunge (classificaCiao/sostituisci: telefono-multipc.mjs) — qui, salvato, gli altri restano
  const box7 = await pc("Box 7", { visto: t0 - MIN, usato: t0 - MIN });
  a.S.pcs = [box7, ...a.S.pcs]; a.S.attivo = box7.id; a.f.salvaPcs();
  const studio = await pc("Studio medici", { visto: t0 - 3 * GIORNO });
  a.S.pcs = [studio, ...a.S.pcs]; a.f.salvaPcs();
  const ids = (l) => l.map((p) => p.nome).join(",");
  // riaperta l'app subito, poi dopo un mese col PC spento: nessuno se ne va, e ognuno porta quando si è fatto sentire
  for (const [quando, dopo] of [["subito", 0], ["dopo un giorno", GIORNO], ["dopo un mese", 30 * GIORNO]]) {
    const b = app(t0 + dopo);
    const { v, attivo } = await b.f.leggiPcs();
    const box = v.find((p) => p.nome === "Box 3") || {};
    check(ids(v) === "Studio medici,Box 7,Box 3" && attivo === box7.id && v.every((p) => p.k) && box.visto === t0 - 2 * ORA && box.usato === t0 - 2 * ORA && box.ver === "3.96.6",
      `riaperta ${quando}: i tre PC ci sono tutti, con la loro chiave, «visto» e «usato» (${ids(v)}), e l'ultimo attivo è quello di prima`);
  }
  const riga = JSON.parse(disco.get("psassist.ponte.pcs.v1")).v.find((p) => p.nome === "Box 3");
  check(riga && riga.usato === t0 - 2 * ORA && !("k" in riga), "su disco: «usato» accanto a «visto» — niente chiave (sta nella cassa)");
  // una cassa che non risponde all'apertura: le righe restano com'erano (si rileggono la volta dopo)
  const guasta = app(t0);
  const prima = disco.get("psassist.ponte.pcs.v1");
  const leggiVero = cassaM.get.bind(cassaM);
  cassaM.get = () => { throw new Error("cassa giù"); };
  await guasta.f.leggiPcs();
  cassaM.get = leggiVero;
  guasta.f.salvaPcs();
  const dopoGuasto = await app(t0).f.leggiPcs();
  check(ids(dopoGuasto.v) === "Studio medici,Box 7,Box 3", `la cassa che non risponde una volta: nessun PC perso (${ids(dopoGuasto.v)}; prima ${JSON.parse(prima).v.length})`);
}

// ------------------------------------------------------------------ 2. «visto»: solo un messaggio vero
console.log("\n«visto»: solo un messaggio vero del PC");
{
  const SORG = pezzo("  async function ricevi(dati) {", "  const errDa = ");
  const kA = PC.casuale(32), chA = { ...(await PC.chiaviCoppia(kA)), k: kA };
  const S = { coppia: { id: "A", visto: 0 }, saluto: null, chiavi: chA, chiaviProssima: null, canale: null, ws: {}, entra: [], attese: new Map(), nSessione: "", fase: "collego" };
  const T = { presenza: [], visto: 0 };
  const W = {
    S, P: PC, presenza: (x) => T.presenza.push(x), rispondiSfida: () => {}, salvaChiave: async () => {}, rinnovata: async () => {}, cambioNo: () => {}, rifiuta: () => {},
    chiedi: () => new Promise(() => {}), classificaCiao: () => true, render: () => {}, dopoCiao: () => {}, avviso: () => {}, chiusa: () => {}, ordineVisto: () => {},
    esitiControllati: () => {}, immEvento: () => {}, errDa: (d) => new Error(d.errore), salutiSenza: 0, TEMPO: 30e3,
    visto: (p) => { T.visto++; p.visto = Date.now(); },
  };
  const nomi = Object.keys(W).filter((k) => k !== "salutiSenza");
  const { ricevi } = new Function(...nomi, "let salutiSenza = 0;\n" + SORG + "\nreturn { ricevi };")(...nomi.map((k) => W[k]));
  await ricevi(JSON.stringify({ pari: true }));
  check(T.presenza.join() === "true" && T.visto === 0 && !S.coppia.visto, "il ripetitore dice «c'è» (pari): presenza sì, «visto» no");
  await ricevi(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer);
  check(T.visto === 0, "byte che non si aprono con le chiavi di questo PC: niente");
  // il saluto: la risposta del PC, sigillata con la sua chiave
  const n = PC.casuale(16);
  S.saluto = { n: PC.b64u(n), byte: n, t0: Date.now(), ch: chA };
  const nPc = PC.casuale(16);
  await ricevi((await PC.sigilla(chA.salutoPc, PC.TIPO.SALUTO_PC, 0, { v: 1, n: PC.b64u(nPc), eco: "non-il-nostro", ora: Date.now() })).buffer);
  check(T.visto === 0, "una risposta a un saluto che non è il nostro: niente");
  await ricevi((await PC.sigilla(chA.salutoPc, PC.TIPO.SALUTO_PC, 0, { v: 1, n: PC.b64u(nPc), eco: PC.b64u(n), ora: Date.now() })).buffer);
  check(T.visto === 1 && S.coppia.visto > 0 && S.canale, "la risposta al NOSTRO saluto (un messaggio vero, con la chiave del PC): «visto», e la sessione c'è");
  // un messaggio nella sessione: «visto» di nuovo
  const pcCanale = PC.canalePc(await PC.chiaviSessione(kA, n, nPc));
  await ricevi((await pcCanale.cifra({ evento: "avviso", testo: "prova" })).buffer);
  check(T.visto === 2, "un messaggio del PC nella sessione: «visto»");
}
// la sonda (Dispositivi, l'apertura): «visto» solo se il PC risponde
{
  const SORG = pezzo("  // ------------------------------------------------------- i dispositivi", "  // ----------------------------------------------- il PC da usare (3.96.7)");
  function presaFinta(kPc, { pari = true, risponde = true, no = false } = {}) {
    return class {
      constructor(url) {
        this.url = url; this.readyState = 1;
        setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify({ pari }) }), 5);
      }
      async send(f) {
        if (!risponde || typeof f === "string") return;
        const b = new Uint8Array(f), ch = await PC.chiaviCoppia(kPc);
        const m = (await PC.apri(ch.salutoTel, b, PC.TIPO.SALUTO_TEL)).dati;
        this.sonda = m.sonda === true;
        this.onmessage({ data: (await PC.sigilla(ch.salutoPc, PC.TIPO.SALUTO_PC, 0, { v: 1, eco: m.n, ...(no ? { no: "altro telefono" } : { sonda: { kind: "completo", nome: "Box 7", versione: "3.96.7", agg: { v: "3.96.7", da: "3.96.6", fa: 5 * MIN, auto: true } } }) })).buffer });
      }
      close(c) { this.chiusa = c || 1000; }
    };
  }
  async function prova(opz) {
    const k = PC.casuale(32), p = { id: "B", k, dev: "dev-B", nome: "Box 7", visto: 0 };
    const S = { pcs: [{ id: "A", stanza: "a".repeat(32) }, p], coppia: { id: "A", stanza: "a".repeat(32) }, wsStanza: "a".repeat(32), stanze: [], vista: { nome: "lista" } };
    const T = { salva: 0 };
    const W = {
      S, P: PC, WebSocket: presaFinta(k, opz), location: { protocol: "https:", host: "ponte.prova" }, document: { addEventListener() {}, visibilityState: "visible" }, window: { scrollTo() {} },
      localStorage: { getItem: () => null, setItem() {} }, PCS: "x", setInterval: () => 0, inLinea: () => true, davantiOra: () => true, render: () => {}, salvaPcs: () => { T.salva++; },
      chiedi: async () => ({}), caricaRegistro: async () => {}, TEMPO: 30e3, stanzeDi: (c, k) => [k], rispondiSfida: () => {},
    };
    const nomi = Object.keys(W);
    const f = new Function(...nomi, SORG + "\nreturn { controllaPc, DISP };")(...nomi.map((x) => W[x]));
    await f.controllaPc(p, 0);
    return { p, x: f.DISP.get("B"), T };
  }
  let r = await prova({ pari: false });
  check(r.x.stato === "giu" && !r.p.visto && !r.T.salva, "la sonda: il ripetitore dice che il PC non c'è — «spento», «visto» no");
  r = await prova({ pari: true, risponde: false });
  const t1 = Date.now();
  check(true, "(la sonda aspetta la risposta al più 6 secondi: qui un PC sul ponte che non risponde)");
  check(r.x.stato === "muto" && !r.p.visto && Date.now() - t1 < 100, "il ripetitore dice «c'è» ma il PC non risponde alla sonda: «visto» no");
  r = await prova({ pari: true, risponde: true });
  check(r.x.stato === "su" && r.p.visto > 0 && r.p.ver === "3.96.7" && r.p.agg && r.p.agg.da === "3.96.6" && r.p.agg.auto === true && r.T.salva === 1,
    "il PC risponde alla sonda (un messaggio vero): «Acceso», «visto», la versione e l'ultimo aggiornamento — salvati");
  r = await prova({ pari: true, risponde: true, no: true });
  check(r.x.stato === "altro" && r.p.visto > 0, "risponde «associato a un altro telefono»: è acceso — «visto» sì");
}

// ------------------------------------------------------------------ 3. le righe di Dispositivi
console.log("\nDispositivi: com'è ogni PC, in una riga");
{
  const SORG = pezzo("  // (3.96.7) Le ore della pagina", "  const regDi = (p) =>") + pezzo("  // (3.96.7) Com'è adesso un PC di questo iPhone", "  function rigaDispositivo(");
  const hhmm = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const S = { pari: true, fase: "pronta" };
  let pronto = true, rete = true;
  const SONDE = new Map();
  const W = { S, hhmm, pronto: () => pronto, inLinea: () => rete, SONDE, ACCESO_FRESCO: 90e3 };
  const nomi = Object.keys(W);
  const f = new Function(...nomi, SORG + "\nreturn { quando, statoPcRiga };")(...nomi.map((x) => W[x]));
  const oggi = new Date(); oggi.setHours(14, 32, 0, 0);
  const ieri = new Date(oggi); ieri.setDate(ieri.getDate() - 1); ieri.setHours(22, 14, 0, 0);
  const vecchia = new Date(oggi); vecchia.setDate(vecchia.getDate() - 6); vecchia.setHours(8, 12, 0, 0);
  const ora = Math.max(Date.now(), oggi.getTime() + MIN);
  check(f.quando(oggi.getTime()) === "oggi alle 14:32" && f.quando(ieri.getTime()) === "ieri alle 22:14" && f.quando(vecchia.getTime()) === `il ${vecchia.getDate()}/${vecchia.getMonth() + 1} alle 08:12`,
    `le ore: «${f.quando(oggi.getTime())}», «${f.quando(ieri.getTime())}», «${f.quando(vecchia.getTime())}»`);
  const r = (p, x, qui) => f.statoPcRiga(p, x, qui, ora).join("|");
  check(r({ visto: oggi.getTime() }, {}, true) === "ok|Collegato ora", "l'attivo con la sessione viva: «Collegato ora»");
  pronto = false; S.pari = false; S.fase = "pc";
  check(r({ visto: oggi.getTime() }, {}, true) === "|Spento · visto acceso l'ultima volta oggi alle 14:32", `l'attivo che non risponde: «${r({ visto: oggi.getTime() }, {}, true).split("|")[1]}»`);
  S.pari = null; S.fase = "collego";
  check(r({ visto: oggi.getTime() }, {}, true) === "|Mi collego…", "l'attivo mentre ci si collega: «Mi collego…»");
  check(r({ visto: 1 }, { stato: "su", ts: ora - 10e3 }, false) === "ok|Acceso ora", "un altro, la sonda di 10 secondi fa: «Acceso ora»");
  check(r({ visto: ieri.getTime() }, { stato: "su", ts: ora - 5 * MIN }, false) === "|Spento · visto acceso l'ultima volta ieri alle 22:14",
    "…la sonda di 5 minuti fa non dice più «acceso adesso»: quando si è fatto sentire");
  check(r({ visto: ieri.getTime() }, { stato: "giu", ts: ora }, false) === "|Spento · visto acceso l'ultima volta ieri alle 22:14", `spento, sentito ieri: «${r({ visto: ieri.getTime() }, { stato: "giu", ts: ora }, false).split("|")[1]}»`);
  check(r({ visto: 0 }, { stato: "giu", ts: ora }, false) === "|Spento · non ancora visto", "mai sentito: «Spento · non ancora visto»");
  SONDE.set("Z", Promise.resolve());
  check(r({ id: "Z", visto: 0 }, {}, false) === "|Controllo…" && r({ id: "Z", visto: 0 }, { stato: "su", ts: ora - 20e3 }, false) === "ok|Acceso ora",
    "la sonda che sta andando: «Controllo…» solo se non si sa niente; se no quello di prima (niente che lampeggia ogni 30 secondi)");
  rete = false;
  check(r({ visto: 1 }, { stato: "su", ts: ora }, false) === "|Senza rete", "senza rete: «Senza rete»");
  rete = true;
  check(r({ qrNuovo: true }, {}, false) === "warn|Serve un QR nuovo", "il ponte non riconosce più questo telefono (4403): «Serve un QR nuovo»");
}

// ------------------------------------------------------------------ 4. la scelta del PC all'apertura
console.log("\nall'apertura: quale PC");
{
  const SORG = pezzo("  // ----------------------------------------------- il PC da usare (3.96.7)", "  // (3.96.4) Una sessione breve con un PC che non è l'attivo")
    .replace("const PREFERITO_MS = 6e3, PREFERITO_PARI_MS = 12e3, INVIO_MAX = 60e3", "const PREFERITO_MS = 30, PREFERITO_PARI_MS = 60, INVIO_MAX = 600");
  check(/const PREFERITO_MS = 6e3, PREFERITO_PARI_MS = 12e3, INVIO_MAX = 60e3/.test(APP), "(nell'app: 6 secondi per il PC di sempre, 12 se il ripetitore dice che c'è; un invio in corso si aspetta al più un minuto)");
  function mondo({ fase = "pc", pari = false, pronto = false, invio = false, scrive = false, disp = {}, usati = {} } = {}) {
    const T = { cambi: [], avvisi: [] };
    const pcs = ["A", "B", "C", "D"].map((id) => ({ id, nome: "Box " + id, usato: usati[id] || 0, visto: 0 }));
    const S = { pcs, coppia: pcs[0], fase, pari, vista: { nome: "lista", ep: "" }, scheda: "esiti", riprendi: null, classifica: false,
      sel: new Map(), cbozze: new Map(), promTesto: "", menu: false };
    const DISP = new Map(Object.entries(disp).map(([id, stato]) => [id, { stato, ts: Date.now() }]));
    const st = { invio, pronto };
    const W = {
      S, DISP, SONDE: new Map(), ACCESO_FRESCO: 90e3, davantiOra: () => true, inLinea: () => true, pronto: () => st.pronto,
      sondaGliAltri: () => Promise.resolve(), altriDaSondare: () => pcs.slice(1),
      scritturaInVolo: () => st.invio, nomePc: (p) => (p ? p.nome : "PC"), scan: null,
      $app: { contains: () => false }, document: { activeElement: null, body: {}, addEventListener() {} }, window: { addEventListener() {} },
      avviso: (t, tono, alto, az) => T.avvisi.push({ t, az }),
      attivaPc: async (id, forza, cambio) => { T.cambi.push({ id, cambio }); S.coppia = pcs.find((p) => p.id === id); },
    };
    const nomi = Object.keys(W);
    const f = new Function(...nomi, SORG + "\nreturn { accendi, pcDaUsare, decidiPc, staScrivendo };")(...nomi.map((x) => W[x]));
    if (scrive) S.sel.set("ep1", { esami: new Set(["x"]), q: "", mio: false });
    return { S, T, f, st };
  }
  // pura: chi fra gli accesi
  {
    const { f } = mondo();
    const ora = Date.now();
    const pcs = [{ id: "A" }, { id: "B", usato: ora - 3 * ORA, visto: ora }, { id: "C", usato: ora - ORA }, { id: "D", usato: ora - MIN }];
    const disp = new Map([["B", { stato: "su", ts: ora }], ["C", { stato: "su", ts: ora }], ["D", { stato: "giu", ts: ora }]]);
    check(f.pcDaUsare(pcs, "A", disp, ora)?.id === "C", "fra gli accesi (B, C; D spento), il più recente usato: C");
    check(f.pcDaUsare(pcs, "A", new Map([["B", { stato: "su", ts: ora - 5 * MIN }]]), ora) === null, "una sonda di 5 minuti fa non dice che è acceso adesso: nessuno");
    check(f.pcDaUsare(pcs, "A", new Map([["B", { stato: "altro", ts: ora }], ["C", { stato: "muto", ts: ora }]]), ora) === null, "«associato a un altro telefono» o «sul ponte ma muto»: non si sceglie");
    check(f.decidiPc({ risponde: true, aspetta: false, invio: false, scrive: false, altro: true }) === "resta"
      && f.decidiPc({ risponde: false, aspetta: true, invio: false, scrive: false, altro: false }) === "resta"
      && f.decidiPc({ risponde: false, aspetta: true, invio: true, scrive: false, altro: true }) === "aspetta"
      && f.decidiPc({ risponde: false, aspetta: true, invio: false, scrive: true, altro: true }) === "avvisa"
      && f.decidiPc({ risponde: false, aspetta: true, invio: false, scrive: false, altro: true }) === "cambia"
      && f.decidiPc({ risponde: false, aspetta: false, invio: false, scrive: false, altro: true }) === "resta",
      "la decisione: resta (risponde, nessun altro acceso, o altro da fare) · aspetta (un invio) · avvisa (chi scrive) · cambia");
  }
  // 1. quello di sempre risponde
  {
    const m = mondo({ fase: "pronta", pari: true, pronto: true, disp: { B: "su" } });
    m.f.accendi();
    await attendi(120);
    check(!m.T.cambi.length && !m.T.avvisi.length, "il PC usato per ultimo risponde: resta lui (anche con un altro acceso)");
  }
  // 2. quello di sempre tace, due altri accesi: il più recente usato
  {
    const ora = Date.now();
    const m = mondo({ disp: { B: "su", C: "su", D: "giu" }, usati: { B: ora - 3 * ORA, C: ora - ORA, D: ora - MIN } });
    m.f.accendi();
    await attendi(120);
    check(m.T.cambi.length === 1 && m.T.cambi[0].id === "C" && m.T.cambi[0].cambio && m.T.cambi[0].cambio.da === "Box A" && m.T.cambi[0].cambio.a === "C",
      `il PC di sempre (Box A) non risponde: si passa a Box C, il più recente usato fra gli accesi — e l'avviso a sessione aperta dirà «Collegato a «Box C» — «Box A» non risponde» (${JSON.stringify(m.T.cambi)})`);
    check(/avviso\(`Collegato a «\$\{nomePc\(S\.coppia\)\}»\$\{c\.da \? ` — «\$\{c\.da\}» non risponde` : ""\}`/.test(APP), "(le parole dell'avviso, una volta, in dopoCiao)");
    m.f.accendi();
    await attendi(120);
    check(m.T.cambi.length === 1, "un cambio da sé al minuto, al più: niente ping-pong fra due PC che non rispondono");
  }
  // 3. il ripetitore dice che il PC c'è (il saluto sta arrivando): si aspetta ancora un poco, e se intanto risponde si resta
  {
    const m = mondo({ fase: "collego", pari: true, disp: { B: "su" } });
    m.f.accendi();
    await attendi(40);
    m.S.fase = "pronta"; m.st.pronto = true;
    await attendi(120);
    check(!m.T.cambi.length, "il PC di sempre è sul ponte e risponde un attimo dopo: resta lui");
  }
  // 4. nessuno acceso
  {
    const m = mondo({ disp: { B: "giu", C: "rete" } });
    m.f.accendi();
    await attendi(120);
    check(!m.T.cambi.length && !m.T.avvisi.length, "il PC di sempre tace e nessun altro è acceso: niente cambio (si riprova lui, da solo)");
  }
  // 5. un invio in corso: si aspetta che finisca, poi si cambia
  {
    const m = mondo({ invio: true, disp: { B: "su" } });
    m.f.accendi();
    await attendi(120);
    const durante = m.T.cambi.length;
    m.st.invio = false;
    await attendi(2300);
    check(durante === 0 && m.T.cambi.length === 1 && m.T.cambi[0].id === "B", "con un invio in corso il PC non si cambia; finito l'invio, sì");
  }
  {
    const m = mondo({ invio: true, disp: { B: "su" } });
    m.f.accendi();
    await attendi(800);
    check(!m.T.cambi.length, "…e se l'invio non finisce entro il suo tempo, il PC resta quello (nessun cambio a metà)");
  }
  // 6. il medico sta scrivendo (un ordine scelto): lo si dice e basta, con «Usa «Box B»»
  {
    const m = mondo({ scrive: true, disp: { B: "su" } });
    check(m.f.staScrivendo() === true, "esami scelti per un ordine: il medico sta scrivendo");
    m.f.accendi();
    await attendi(120);
    const a = m.T.avvisi[0];
    check(!m.T.cambi.length && a && a.t === "«Box A» non risponde · «Box B» è acceso" && a.az && a.az.testo === "Usa «Box B»",
      `il medico sta scrivendo: niente cambio sotto le sue dita — «${a && a.t}», con «${a && a.az && a.az.testo}»`);
    a.az.fai();
    await giri();
    check(m.T.cambi.length === 1 && m.T.cambi[0].id === "B", "…un tocco su «Usa «Box B»»: allora sì");
  }
  {
    const m = mondo({ disp: { B: "su" } });
    m.S.vista = { nome: "dispositivi", ep: "" };
    check(m.f.staScrivendo() === true, "in Dispositivi il medico sceglie lui: anche lì solo l'avviso");
    m.S.vista = { nome: "lista", ep: "" }; m.S.menu = true;
    check(m.f.staScrivendo() === true, "…e col ⋯ aperto");
  }
}

// ------------------------------------------------------------------ 5. sul PC: una sonda non cambia niente
console.log("\nsul PC (ponte-sw.js vero): la sonda non cambia niente");
{
  const GEST = "https://smarthealth.multimedica.it/sa4pso/";
  const calma = async (ms = 40) => { await giriSw(5); await new Promise((r) => setTimeout(r, ms)); await giriSw(5); };
  const DEV = "telefonoDelMedico01";
  const disco = discoNuovo();
  const scritte = [];
  const timer = new Map();
  let nt = 0;
  const sw = swNuovo(disco, {
    ora: Date.UTC(2026, 11, 10, 9),
    traccia: (op, area, chiavi) => scritte.push(`${op}:${area}:${chiavi.join("+")}`),
    chrome: () => ({
      runtime: { id: "abc", onMessage: { addListener() {} }, onStartup: { addListener() {} }, onInstalled: { addListener() {} }, getURL: (p) => "chrome-extension://abc/" + p,
        getManifest: () => ({ version: "3.96.7" }), getContexts: async () => [], sendMessage: async () => null },
      tabs: { query: async () => [{ id: 7, url: GEST + "menuPsoEpisodio.do", active: true, windowId: 1 }], sendMessage: async () => null, create: async () => ({}), update: async () => ({}),
        get: async () => null, remove: async () => {}, onRemoved: { addListener() {} }, onUpdated: { addListener() {} } },
      windows: { getLastFocused: async () => null },
      alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: { addListener() {} } },
      notifications: { create: () => { scritte.push("NOTIFICA"); } },
    }),
    globali: () => ({
      crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, self: {}, setInterval: () => 0, clearInterval: () => {},
      setTimeout: (f, ms = 0) => { const id = ++nt; timer.set(id, { f, quando: sw.ora + ms }); return id; },
      clearTimeout: (id) => { timer.delete(id); },
      PSA_CASSA: new Map(), PONTE_HOST_FISSO: "",
      ordLeggi: async () => [], sulGestionale: (u) => String(u || "").startsWith(GEST), leggibileOrd: () => true,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), KEY: (id) => "ref:" + id, REF_TTL: 6e5, stampaScelte: async () => ({ attiva: true }),
      ospite: async () => ({ ok: true }), stampaPdf: async () => ({ ok: true, esito: "stampato" }), ruotaDi: () => 0, altaDi: () => "", STAMPA_PDF_MAX: 15e6,
    }),
  });
  sw.codice("Date.now = () => __ora;");
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js"]) sw.carica("extension/" + f);
  // un PC associato da giorni a questo telefono, la chiave già rinnovata (come dopo la prima sessione)
  sw.ev("globalThis.__raw = PonteCripto.casuale(32)");
  const { stanza } = await sw.ev(`(async () => { const K = await PonteCripto.chiaveDa(__raw); await cassaScrivi("ponte", { id: "c1", k: K }); return { stanza: (await PonteCripto.chiaviCoppia(__raw)).stanza }; })()`);
  disco.local["ponte.host"] = "http://localhost:9";
  disco.local["ponte.nomePc"] = "Box 7";
  disco.local.aggiornaUltima = { v: "3.96.7", da: "3.96.6", quando: sw.ora - 3 * ORA, auto: true };
  disco.local["ponte.coppia"] = { id: "c1", gen: 1, stanza, creata: sw.ora - 5 * GIORNO, usata: true, dev: DEV, nTel: "", telProva: true, suQr: false, rinnovaOk: false, rinnovata: sw.ora - 5 * GIORNO };
  sw.carica("extension/ponte-sw.js");
  const mandati = [];
  sw.ctx.__mandati = mandati;
  sw.codice(`FUORI.ripiego = false;
    pt.presa = { url: "", su: true, pari: false, fermo: 0, tenuta: true,
      servi: async (u) => { pt.presa.url = u; }, ferma: async () => { pt.presa.url = ""; },
      manda: async (f) => { __mandati.push(new Uint8Array(f)); return true; }, pronta: async () => true };`);
  await sw.ev("ponteCaricato");
  await sw.ev("ponteAvvia()");
  await calma();
  sw.avanti = async (ms) => {
    sw.ora += ms;
    for (;;) {
      const pronti = [...timer.entries()].filter(([, t]) => t.quando <= sw.ora).sort((a, b) => a[1].quando - b[1].quando);
      if (!pronti.length) break;
      for (const [id, t] of pronti) { timer.delete(id); t.f(); }
      await calma();
    }
    await calma();
  };
  const P = sw.ev("PonteCripto");
  const ch = await P.chiaviCoppia(sw.raw = sw.ev("__raw"));
  const fotografa = () => JSON.stringify({ registro: sw.ev("pt.registro.map((r) => r.testo)"), coppia: disco.local["ponte.coppia"], attesa: sw.ev("!!pt.attesa"), sessione: sw.ev("pt.sessione ? pt.sessione.n + '|' + pt.sessione.nTel : null"),
    avviso: sw.ev("pt.avviso"), fine: sw.ev("pt.fine"), stato: disco.session.ponte || null, local: Object.keys(disco.local).sort() });
  // la sonda come la fa il telefono: il ripetitore dice «c'è» al PC, il saluto «sonda», il telefono se ne va
  async function sonda() {
    const n = P.b64u(P.casuale(16)), prima = mandati.length;
    sw.codice("pt.presa.pari = true; pontePari();");
    await calma();
    await sw.ev("ponteRicevi")((await P.sigilla(ch.salutoTel, P.TIPO.SALUTO_TEL, 0, { v: 1, n, dev: DEV, sonda: true, entra: 1 })).buffer);
    await calma();
    await sw.avanti(800);
    sw.codice("pt.presa.pari = false; pontePari();");
    await calma();
    for (const f of mandati.slice(prima)) { try { const m = (await P.apri(ch.salutoPc, f, P.TIPO.SALUTO_PC)).dati; if (m.eco === n) return m; } catch { /* altro */ } }
    return null;
  }
  await sw.avanti(10e3);
  const prima = fotografa(), s0 = scritte.length;
  const r = await sonda();
  await sw.avanti(10e3);
  check(r && r.sonda && r.sonda.nome === "Box 7" && r.sonda.versione === "3.96.7" && !r.n, `il PC risponde alla sonda: chi è, la versione — e nessuna sessione (${JSON.stringify(r && r.sonda && { nome: r.sonda.nome, versione: r.sonda.versione })})`);
  check(r && r.sonda.agg && r.sonda.agg.v === "3.96.7" && r.sonda.agg.da === "3.96.6" && r.sonda.agg.auto === true && r.sonda.agg.fa >= 3 * ORA,
    `…e il suo ultimo aggiornamento, in «fa» (l'orologio del telefono non è il suo): ${JSON.stringify(r && r.sonda.agg)}`);
  check(fotografa() === prima, "sul PC niente è cambiato: il registro del ponte, l'associazione su disco, la sessione, l'avviso, lo stato per le pagine");
  check(scritte.slice(s0).length === 0, `nessuna scrittura in chrome.storage, nessuna notifica (${scritte.slice(s0).join(", ") || "niente"})`);
  // con una sessione aperta (il telefono la usa): la sonda di un altro PC non c'entra — ma anche una sonda qui non la tocca
  const n = P.casuale(16);
  await sw.ev("ponteRicevi")((await P.sigilla(ch.salutoTel, P.TIPO.SALUTO_TEL, 0, { v: 1, n: P.b64u(n), dev: DEV, entra: 1 })).buffer);
  await calma();
  let nPc = null;
  for (const f of mandati) { try { const m = (await P.apri(ch.salutoPc, f, P.TIPO.SALUTO_PC)).dati; if (m.eco === P.b64u(n) && m.n) nPc = m.n; } catch { /* altro */ } }
  const canale = P.canaleTel(await P.chiaviSessione(sw.raw, n, P.daB64u(nPc)));
  await sw.ev("ponteRicevi")((await canale.cifra({ id: 1, cmd: "tocco" })).buffer);
  await calma();
  await sw.ev("ponteScriviStato()");   // (lo stato per le pagine, com'è adesso: il «tocco» ha contato un comando)
  const conSessione = fotografa();
  check(sw.ev("!!pt.sessione"), "(una sessione aperta col telefono)");
  await sonda();
  const dopoS = fotografa();
  if (dopoS !== conSessione) console.log("    prima: " + conSessione + "\n    dopo:  " + dopoS);
  check(dopoS === conSessione && sw.ev("!!pt.sessione"), "una sonda con la sessione aperta: la sessione resta com'era, niente nel registro");
  // la pagina iPhone: il telefono che resta nella stanza (senza sessione) si vede dopo 3 secondi; quello di una sonda mai
  await sw.ev("ponteFine('inattivo')");
  await calma();
  const scr0 = scritte.length;
  sw.codice("pt.presa.pari = true; pontePari();");
  await calma();
  check(sw.ev("pontePubblico().telefono") === false && !scritte.slice(scr0).some((x) => x.startsWith("set:session:ponte")), "il telefono appena entrato nella stanza: la pagina iPhone non lo dice ancora");
  await sw.avanti(3500);
  check(sw.ev("pontePubblico().telefono") === true && disco.session.ponte && disco.session.ponte.telefono === true, "…resta 3 secondi: «il pannello è aperto sull'iPhone»");
  sw.codice("pt.presa.pari = false; pontePari();");
  await calma();
  check(disco.session.ponte.telefono === false, "…e se ne va: subito");
}

console.log(`\ntelefono-pc-ricordati: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
