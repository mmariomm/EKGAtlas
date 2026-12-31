#!/usr/bin/env node
/*
 * «Disinstalla» dal telefono (3.96.9, richiesta del medico): in ⋯ → Dispositivi la riga trascinata a sinistra scopre, accanto
 * a «Dimentica», «Disinstalla»; un foglio chiede la conferma; il comando va nella sessione cifrata di sempre.
 *   1. il telefono (public/ponte/app.js VERO, le funzioni lette dal file, in un telefono finto):
 *      - dove si offre: i PC di questo telefono e le Stampe Infermeria del PC attivo collegato — mai fra gli «Altri PC», mai
 *        sulle postazioni di un PC che non è l'attivo collegato, mai su un PC intero che fa da stazione;
 *      - la conferma esplicita (niente parte senza il bottone rosso col nome); mai con un invio in corso;
 *      - il PC spento; il PC (o la stazione) di prima («Comando sconosciuto»: prima aggiornarlo);
 *      - com'è andata detto onestamente; il PC dimenticato (chiavi, copia, riga) e la riga «disinstallata dal telefono»;
 *   2. il PC (ponte-sw.js + disinstalla-sw.js + registro-sw.js VERI in una vm): solo dalla sessione cifrata del telefono
 *      associato; il sì per primo, poi registro → aiutante → dati → Chrome (uninstallSelf per ultimo); mai con un ordine
 *      che lavora; ogni passo detto al telefono;
 *   3. la stazione (stazione-sw.js VERO due volte, su un ripetitore finto): il PC del medico glielo chiede nel canale della
 *      coppia; il sì, poi i passi, la risposta coi passi, e via da Chrome per ultimo; una stazione di prima; un PC intero;
 *      spenta; un messaggio da chi non ha la chiave della coppia: niente.
 * Senza browser, senza rete, nomi inventati. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";
import { discoNuovo, swNuovo, giri as giriSw, gestioneFinta } from "./chrome-finto.mjs";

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

// ================================================================== 1. il telefono
const SORG = pezzo("  const esc = ", "  const ICO = {")
  + pezzo("  const pidOk = ", "  // Dopo il saluto `ciao`")
  + pezzo("  const DISCO_MS = 12 * 3600e3;", "  function svuota(")
  + pezzo("  // La lista delle associazioni. In memoria", "  // (3.96.4) Più PC su un telefono: al più PC_MAX")
  + pezzo("  // ------------------------------------------------------- i dispositivi", "  // ------------------------------------------------- il QR, inquadrato qui")
  + pezzo("  function dimentica(fase) {", "  async function parti(c) {");
const ESPORTA = ["vistaDispositivi", "disPulisci", "disApri", "disChiudi", "disinstallaRiga", "disEvento", "disEsitoTesto", "disLeggi", "foglioDisinstalla", "dimGiu", "dimMuovi", "dimSu",
  "discoScrivi", "fileScrivi", "salvaPcs", "DISP", "REG", "DIM_W2", "DIS_NO", "DIS_SPENTO", "DIS_SPENTA"];
function mondo() {
  const T = { avvisi: [], render: 0, chiesti: [], attiva: [], presaChiusa: 0 };
  const disco = new Map(), cassaM = new Map();
  const localStorage = { getItem: (k) => (disco.has(k) ? disco.get(k) : null), setItem: (k, v) => disco.set(k, String(v)), removeItem: (k) => disco.delete(k) };
  const S = { pcs: [], attivo: "", attivoPrima: "", pcsGrezze: [], coppia: null, canale: null, ws: null, vista: { nome: "dispositivi", ep: "" }, fase: "pronta", pari: true,
    dimAperta: "", dimVia: new Set(), dimHint: false, scollegaVia: new Set(), azzerato: new Map(), fileIdx: {}, nonSalvare: false, wsStanza: "", stanze: [], menu: false, catalogo: null, dis: null };
  const $app = { querySelectorAll: () => [], querySelector: () => null };
  const W = {
    S, P: PC, localStorage, PCS: "psassist.ponte.pcs.v1", CHIAVE: "psassist.ponte.v1", DOVE: "psassist.ponte.dove.v1", doveMem: {}, TEMPO: 30e3,
    $app, window: { scrollY: 0, scrollTo() {}, addEventListener() {}, matchMedia: () => ({ matches: false }) }, document: { addEventListener() {}, visibilityState: "visible", activeElement: null },
    location: { protocol: "https:", host: "ponte.prova" }, WebSocket: function (url) { return new W.Presa(url); }, Presa: null, setInterval, clearInterval, requestAnimationFrame: (f) => { f(); return 0; }, cancelAnimationFrame() {},
    senzaCassa: false, cassaLeggi: async (id) => (cassaM.has(id) ? cassaM.get(id) : null), cassaScrivi: async (id, v) => { cassaM.set(id, v); }, cassaTogli: async (id) => { cassaM.delete(id); },
    cassaFai: async (modo, fn) => { const r = fn({ getAllKeys: () => ({ result: [...cassaM.keys()] }) }); return r ? r.result : undefined; },
    pronto: () => !!S.canale && S.pari === true, inLinea: () => true, davantiOra: () => false, render: () => { T.render++; }, avviso: (t, tono) => T.avvisi.push([t, tono]), zitto: () => {},
    chiedi: (cmd, args, tempo, auto, o) => { T.chiesti.push({ cmd, args, rq: o && o.rq }); return W.risposta(cmd, args); }, risposta: async () => ({}),
    nuovoRq: () => "rq-" + Math.random().toString(36).slice(2, 12),
    stampaHtml: () => "", CAMBIO_NO: "Finisce l'invio in corso, poi puoi cambiare PC", scritturaInVolo: () => W.inVolo, inVolo: false,
    chiudiAttese: () => {}, chiudiPresa: () => { T.presaChiusa++; S.ws = null; }, svuota: () => { S.vista = { nome: "lista", ep: "" }; },
    attivaPc: async (id, forza) => { T.attiva.push({ id, forza }); S.coppia = S.pcs.find((p) => p.id === id) || null; S.attivo = id; S.vista = { nome: "lista", ep: "" }; S.fase = "collego"; },
    pausa: (ms) => new Promise((r) => setTimeout(r, ms)), nonSo: (cosa) => `Non so se ${cosa} è andato a buon fine`, scrivi: async () => ({}),
    rispondiSfida: () => {}, stanzeDi: (c, k) => [k], scan: null, trascino: false, rinviato: false, premuto: 0,
    // (3.97.1: la coda delle modifiche dal telefono — vuota qui; con la coda: telefono-coda.mjs)
    azAperteDi: () => [], azTogliPc: () => {}, azPerse: (n) => `${n} modifiche non salvate andranno perse`, azRinomina: () => {},
  };
  const nomi = Object.keys(W).filter((k) => !["risposta", "inVolo", "Presa"].includes(k));
  const f = new Function(...nomi, "const SCOLLEGA_MS = 8e3;\n" + SORG + `\nreturn { ${ESPORTA.join(", ")} };`)(...nomi.map((k) => W[k]));
  return { S, T, W, f, disco, cassaM, localStorage };
}
const pcDi = (id, x = {}) => ({ id, k: PC.casuale(32), dev: "dev-" + id, kind: "completo", nome: "", stanza: "a".repeat(32), ...x });
const errPc = (m, dati) => Object.assign(new Error(m), { dalPc: true, dati });
// il telefono con due PC: A (in uso, collegato), B; di ognuno la chiave, la copia su disco, un PDF aperto, la riga su disco
async function dueP(m) {
  const pcs = [pcDi("A", { nome: "Box 3", ver: "3.96.9" }), pcDi("B", { nome: "Box 7", ver: "3.96.9" })];
  for (const p of pcs) {
    m.cassaM.set(p.id, { k: "chiave-" + p.id });
    await m.f.discoScrivi({ v: 1, pc: p.id, ts: Date.now(), pazienti: [{ ep: "1", nome: "ROSSI MARIO" }], esiti: [] });
    await m.f.fileScrivi(p.id, "1", "p", "ref1", new Uint8Array([37, 80, 68, 70, 45, 49]));
    m.f.DISP.set(p.id, { stato: "su", ts: Date.now() });
  }
  Object.assign(m.S, { pcs, coppia: pcs[0], attivo: "A", canale: {}, pari: true });
  m.f.DISP.set("A", { stato: "qui", ts: Date.now(), info: { kind: "completo", nome: "Box 3", versione: "3.96.9",
    stazioni: [{ id: "S1", nome: "Infermeria", presente: true, solo: true }, { id: "S2", nome: "PC Sala 2", presente: true, solo: false }] } });
  m.f.DISP.set("B", { stato: "su", ts: Date.now(), info: { kind: "completo", nome: "Box 7", versione: "3.96.9", stazione: { nome: "Infermeria OBI", presente: true, solo: true } } });
  m.f.salvaPcs();
  return pcs;
}
const chiaviDi = (m, id) => [...m.cassaM.keys()].filter((k) => k === id || k.startsWith(`copia:${id}`) || k.startsWith(`copia.file:${id}:`));
const btn = (dk, x = {}) => ({ dataset: { dk, ...x } });
// un PC finto dall'altra parte di una presa finta: la stanza dice «pari»; il PC risponde al saluto, e al comando con `dopo(d)`
function presaFinta(kPc, { pari = true, risponde = true, dopo = (d) => [{ re: d.id, ok: true }] } = {}) {
  return class {
    constructor(url) {
      this.url = url; this.readyState = 1; presaFinta.ultima = this;
      setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify({ pari }) }), 5);
    }
    async send(f) {
      if (!risponde || typeof f === "string") return;
      const b = new Uint8Array(f), h = PC.leggiTestata(b), ch = await PC.chiaviCoppia(kPc);
      if (h.tipo === PC.TIPO.SALUTO_TEL) {
        const m = (await PC.apri(ch.salutoTel, b, PC.TIPO.SALUTO_TEL)).dati, nPc = PC.casuale(16);
        this.canale = PC.canalePc(await PC.chiaviSessione(kPc, PC.daB64u(m.n), nPc));
        this.onmessage({ data: (await PC.sigilla(ch.salutoPc, PC.TIPO.SALUTO_PC, 0, { v: 1, n: PC.b64u(nPc), eco: m.n })).buffer });
      } else if (h.tipo === PC.TIPO.DATI_TEL && this.canale) {
        const d = await this.canale.decifra(b);
        this.comando = d;
        for (const x of dopo(d)) { await attendi(5); if (this.onmessage) this.onmessage({ data: (await this.canale.cifra(x)).buffer }); }
      }
    }
    close(c) { this.chiusa = c || 1000; }
  };
}

console.log("\ndove si offre «Disinstalla»: solo dove questo telefono comanda");
{
  const m = mondo();
  await dueP(m);
  m.f.REG.l = [{ h: "h-triage", nome: "Triage", kind: "pc", fa: 1000 }, { h: "h-sta", nome: "Stazione d'altri", kind: "stazione", quando: "oggi" }];
  m.f.REG.stato = "ok";
  const h = m.f.vistaDispositivi();
  const dis = (dk) => new RegExp(`data-a="disapri" data-dk="${dk}"`).test(h);
  check(dis("pc:A") && dis("pc:B") && /aria-label="Disinstalla PS Assist da «Box 7»"/.test(h), "i PC di questo telefono: l'attivo e l'altro (lo raggiunge la sessione breve)");
  check(/class="dsw due[^"]*" data-dk="pc:B"/.test(h) && /data-a="dimvia" data-dk="pc:B"[\s\S]*?data-a="disapri" data-dk="pc:B"/.test(h),
    "la riga si apre su due bottoni: «Dimentica» e, l'ultimo a destra, «Disinstalla»");
  check(!dis("reg:h-triage") && !dis("reg:h-sta") && /data-a="dimvia" data-dk="reg:h-triage"/.test(h), "mai fra gli «Altri PC con PS Assist» (lì solo «Dimentica»)");
  check(dis("sta:A:S1") && !dis("sta:A:S2") && !/data-dk="sta:B:/.test(h),
    "le postazioni: la Stampa Infermeria del PC attivo collegato sì; un PC intero che fa da stazione no; quelle di un altro PC mai");
  m.S.pari = false;
  const h2 = m.f.vistaDispositivi();
  check(!/data-a="disapri" data-dk="sta:/.test(h2) && /data-a="disapri" data-dk="pc:A"/.test(h2), "il PC attivo che non risponde: le sue postazioni no (il comando va nella sua sessione); lui sì (dirà «È spento»)");
  m.S.pari = true;
  m.f.DISP.set("B", { stato: "altro", ts: Date.now() });
  check(!/data-a="disapri" data-dk="pc:B"/.test(m.f.vistaDispositivi()), "un PC che ormai è di un altro telefono: no");
  check(m.f.disApri(btn("reg:h-triage")) === null && m.f.disApri(btn("pc:B")) === null && m.f.disApri(btn("sta:B:")) === null && m.S.dis === null && !m.T.chiesti.length,
    "un bottone fabbricato per una riga d'altri, per quel PC, o per la postazione di un PC non attivo: niente foglio, niente mandato");
  check(/\.dsw\.due \{ --dimw: 192px; \}/.test(CSS) && m.f.DIM_W2 === 192 && /\.dsw\.due > \.dimbtn\.dis \{[^}]*background: var\(--rossop\)/.test(CSS),
    "due bottoni da 96 punti (la riga si apre di 192); «Disinstalla» rosso, «Dimentica» grigio accanto");
}
{
  // il gesto su una riga a due bottoni: si apre fino a 192, non oltre
  const m = mondo();
  const el = { dataset: { dk: "pc:B" }, cls: new Set(["due"]), style: {}, children: [] };
  el.classList = { add: (c) => el.cls.add(c), remove: (c) => el.cls.delete(c), contains: (c) => el.cls.has(c) };
  const faccia = { style: {}, closest: (s) => (s === ".dsw" ? el : null) }, b1 = { style: {} }, b2 = { style: {} };
  el.children = [faccia, b1, b2]; el.firstElementChild = faccia; el.lastElementChild = b2; el.setPointerCapture = () => {}; el.closest = () => el;
  let t = 1000;
  const ev = (x, y) => ({ target: faccia, clientX: x, clientY: y, pointerId: 3, button: 0, timeStamp: (t += 16) });
  m.f.dimGiu(ev(300, 400));
  for (let i = 1; i <= 8; i++) m.f.dimMuovi(ev(300 - 40 * i, 400));
  check(/translate3d\(-192px/.test(faccia.style.transform) && b1.style.transform === faccia.style.transform && b2.style.transform === faccia.style.transform,
    `il dito la porta fino ai due bottoni, mai oltre, e i due bottoni con lei (${faccia.style.transform})`);
  m.f.dimSu({ ...ev(-20, 400), type: "pointerup" });
  check(m.S.dimAperta === "pc:B", "alzato il dito: aperta");
}

console.log("\nla conferma: esplicita, col nome; niente parte senza");
{
  const m = mondo();
  await dueP(m);
  const x = m.f.disApri(btn("pc:B"));
  const f = m.f.foglioDisinstalla();
  check(x && x.fase === "conferma" && !m.T.chiesti.length && !presaFinta.ultima, "aperto il foglio: niente mandato a nessuno");
  check(f.includes("Disinstallo PS Assist da «Box 7»?") && f.includes("Tolgo l'estensione da Chrome e cancello i suoi dati. Le cartelle su disco solo se l'aiutante di stampa di quel PC lo sa fare: alla fine ti dico com'è andata. Non si può annullare.")
    && /<button type="button" class="grande rosso" data-a="disok">Disinstalla da «Box 7»<\/button>/.test(f) && /data-a="dischiudi">Annulla</.test(f),
    "«Disinstallo PS Assist da «Box 7»? … Non si può annullare.», il bottone rosso «Disinstalla da «Box 7»» e «Annulla»");
  m.f.disChiudi();
  // (3.97.0) la domanda promette solo quello che il PC ha detto di saper fare (il `dispositivo`: togli)
  const promessa = (togli, dk = "pc:B", x = {}) => {
    m.f.disChiudi();
    if (togli === undefined) m.f.DISP.delete("B"); else m.f.DISP.set("B", { stato: "su", info: { kind: "completo", versione: "3.97.0", togli }, ts: Date.now() });
    m.f.disApri(btn(dk, x));
    const t = /<p class="stdesc">([^<]*)<\/p>/.exec(m.f.foglioDisinstalla())?.[1] || "";
    m.f.disChiudi();
    return t;
  };
  check(promessa("tutto") === "Tolgo l'estensione da Chrome e cancello i suoi dati e la sua cartella su quel PC. Non si può annullare.", "togli «tutto»: «…i suoi dati e la sua cartella su quel PC»");
  check(promessa("aiutante") === "Tolgo l'estensione da Chrome e cancello i suoi dati e la cartella dell'aiutante di stampa. La cartella da cui Chrome la carica (uno zip estratto) resta: si cancella a mano. Non si può annullare.",
    "togli «aiutante» (la build intera da uno zip estratto): la cartella dello zip resta, detto prima");
  check(promessa("no") === "Tolgo l'estensione da Chrome e cancello i suoi dati. Le cartelle su disco restano: si cancellano a mano su quel PC. Non si può annullare.", "togli «no»: le cartelle restano, detto prima");
  check(!/le sue cartelle/.test(promessa(undefined)) && !/le sue cartelle/.test(promessa("strano")), "un PC di prima (o un valore sconosciuto): mai «cancello … le sue cartelle»");
  m.S.coppia = m.S.pcs.find((p) => p.id === "A"); m.S.canale = {};
  check(promessa(undefined, "sta:A:S1", { sta: "S1", nome: "Infermeria" }) === "Tolgo l'estensione da Chrome e cancello i suoi dati e, con l'aiutante di stampa, la sua cartella su quel PC. Non si può annullare.",
    "una Stampa Infermeria (installata sempre in LocalAppData, con l'aiutante): la sua cartella, con l'aiutante");
  m.S.coppia = null; m.S.canale = null;
  check(m.S.dis === null && !m.T.chiesti.length && m.S.pcs.length === 2, "«Annulla»: niente fatto");
  check(await m.f.disinstallaRiga() === null && !m.T.chiesti.length, "senza il foglio aperto, il bottone della conferma non fa niente");
  check(/else if \(a === "disok"\) disinstallaRiga\(\);/.test(APP) && /else if \(a === "disapri"\) disApri\(b\);/.test(APP) && !/data-a="disapri"[^`]*disinstallaRiga/.test(APP),
    "il bottone della riga apre solo il foglio; solo «Disinstalla da …» nel foglio manda il comando");
}

console.log("\nmai con un invio in corso");
{
  const m = mondo();
  await dueP(m);
  m.W.inVolo = true;
  check(m.f.disApri(btn("pc:B")) === null && m.T.avvisi.some(([t, tono]) => t === "Finisce l'invio in corso, poi puoi disinstallarlo" && tono === "warn"), "dalla riga: «Finisce l'invio in corso, poi puoi disinstallarlo»");
  m.W.inVolo = false;
  m.f.disApri(btn("pc:B"));
  m.W.inVolo = true;   // (un ordine partito col foglio aperto)
  check(/data-a="disok" disabled/.test(m.f.foglioDisinstalla()) && m.f.foglioDisinstalla().includes("Finisce l&#39;invio in corso"), "col foglio aperto: il bottone rosso spento, e il perché");
  check(await m.f.disinstallaRiga() === null && !m.T.chiesti.length && !presaFinta.ultima, "…e anche toccato: niente mandato");
}

console.log("\nil PC spento, il PC di prima");
{
  const m = mondo();
  const [, B] = await dueP(m);
  m.W.Presa = presaFinta(B.k, { pari: false });
  m.f.disApri(btn("pc:B"));
  check(await m.f.disinstallaRiga() === false && m.S.dis.fase === "errore" && m.S.dis.testo === "È spento: si può disinstallare solo quando è acceso" && m.S.pcs.length === 2,
    "un altro PC, spento: «È spento: si può disinstallare solo quando è acceso» — e resta sul telefono");
  const m2 = mondo();
  await dueP(m2);
  m2.S.pari = false;
  m2.f.disApri(btn("pc:A"));
  check(await m2.f.disinstallaRiga() === false && m2.S.dis.testo === "È spento: si può disinstallare solo quando è acceso" && !m2.T.chiesti.length, "il PC in uso che non risponde: lo stesso, niente mandato");
  const m3 = mondo();
  const [, B3] = await dueP(m3);
  m3.W.Presa = presaFinta(B3.k, { dopo: (d) => [{ re: d.id, ok: false, errore: "Comando sconosciuto" }] });
  m3.f.disApri(btn("pc:B"));
  const r3 = await m3.f.disinstallaRiga();
  check(r3 === false && presaFinta.ultima.comando.cmd === "disinstalla" && m3.S.dis.testo === "Prima aggiorna PS Assist su «Box 7»: questa versione non sa disinstallarsi dal telefono"
    && m3.S.pcs.length === 2 && chiaviDi(m3, "B").length === 3, "un PC di prima («Comando sconosciuto»): «Prima aggiorna PS Assist su «Box 7»…» — niente dimenticato");
  const m4 = mondo();
  await dueP(m4);
  m4.W.risposta = async (cmd) => { if (cmd === "disinstalla") throw errPc("Comando sconosciuto"); return {}; };
  m4.f.disApri(btn("pc:A"));
  check(await m4.f.disinstallaRiga() === false && m4.S.dis.testo === "Prima aggiorna PS Assist su «Box 3»: questa versione non sa disinstallarsi dal telefono", "…anche quello in uso");
  // una stazione di prima (lo dice il PC), e il PC di prima che non conosce nemmeno la domanda
  const m5 = mondo();
  await dueP(m5);
  m5.W.risposta = async (cmd) => { if (cmd === "stazioneDisinstalla") throw errPc("Comando sconosciuto", { chi: "stazione", vecchia: true }); return {}; };
  m5.f.disApri(btn("sta:A:S1", { sta: "S1", nome: "Infermeria" }));
  await m5.f.disinstallaRiga();
  const m6 = mondo();
  await dueP(m6);
  m6.W.risposta = async (cmd) => { if (cmd === "stazioneDisinstalla") throw errPc("Comando sconosciuto"); return {}; };
  m6.f.disApri(btn("sta:A:S1", { sta: "S1", nome: "Infermeria" }));
  await m6.f.disinstallaRiga();
  check(m5.S.dis.testo === "Prima aggiorna PS Assist su «Infermeria»: questa versione non sa disinstallarsi dal telefono"
    && m6.S.dis.testo === "Prima aggiorna PS Assist su «Box 3»: questa versione non sa disinstallarsi dal telefono",
    "una stazione di prima: «Prima aggiorna PS Assist su «Infermeria»…»; il PC di prima: «…su «Box 3»…»");
  const m7 = mondo();
  await dueP(m7);
  m7.W.risposta = async (cmd) => { if (cmd === "stazioneDisinstalla") throw errPc("«Infermeria» è spenta: si può disinstallare solo quando è accesa", { chi: "stazione", spenta: true }); return {}; };
  m7.f.disApri(btn("sta:A:S1", { sta: "S1", nome: "Infermeria" }));
  await m7.f.disinstallaRiga();
  check(m7.S.dis.testo === "È spenta: si può disinstallare solo quando è accesa", "la stazione spenta: «È spenta: si può disinstallare solo quando è accesa»");
}

console.log("\nun altro PC, disinstallato: com'è andata, e sul telefono di lui non resta niente");
{
  const m = mondo();
  const [, B] = await dueP(m);
  m.localStorage.setItem("psassist.ponte.dove.v1", JSON.stringify({ A: "qui", B: "stazione" }));
  m.W.Presa = presaFinta(B.k, { dopo: (d) => [
    { re: d.id, ok: true, dati: { ricevuto: true } },
    { evento: "disinstalla", chi: "pc", passi: { ricevuto: true, registro: true } },
    { evento: "disinstalla", chi: "pc", passi: { ricevuto: true, registro: true, disco: "no" } },
    { evento: "disinstalla", chi: "pc", passi: { ricevuto: true, registro: true, disco: "no", dati: true, pagine: 1, chrome: "ora" }, fine: true },
  ] });
  m.f.disApri(btn("pc:B"));
  const r = await m.f.disinstallaRiga();
  await giri();
  const presa = presaFinta.ultima, x = m.S.dis;
  check(r === true && presa.comando.cmd === "disinstalla" && /^rq-/.test(presa.comando.rq) && presa.chiusa === 1000, "una sessione breve nella sua stanza: «disinstalla» cifrato (col suo numero), poi la presa chiusa");
  check(x.fase === "esito" && x.testo === "Tolta da Chrome e cancellati i dati. Sul disco resta la cartella di PS Assist: si toglie con disinstalla.cmd su quel PC. Restano solo i file che avevi scaricato nella cartella Download.",
    `com'è andata, detto onestamente: «${x.testo}»`);
  check(m.S.pcs.map((p) => p.id).join() === "A" && chiaviDi(m, "B").length === 0 && chiaviDi(m, "A").length === 3 && !m.f.DISP.has("B")
    && !("B" in JSON.parse(m.localStorage.getItem("psassist.ponte.dove.v1"))) && !/Box 7/.test(m.localStorage.getItem("psassist.ponte.pcs.v1")),
    "sul telefono di lui niente: la chiave, la copia e il PDF (la cassa), la riga, dove stampava — come «Dimentica»; l'altro PC resta");
  const l = m.f.disLeggi();
  const h = m.f.vistaDispositivi();
  check(l.length === 1 && l[0].nome === "Box 7" && Object.keys(l[0]).sort().join() === "nome,quando", "ricordato per 7 giorni: solo il nome e quando");
  check(/<b>Box 7<\/b>[\s\S]*?>disinstallata<\/span><i><\/i>disinstallata dal telefono oggi alle \d\d:\d\d</.test(h) && !/data-dk="pc:B"/.test(h),
    "la riga in Dispositivi: «disinstallata» — «disinstallata dal telefono oggi alle HH:MM», niente da trascinare");
  m.localStorage.setItem("psassist.ponte.disinstallati.v1", JSON.stringify([{ nome: "Box 7", quando: Date.now() - 8 * 864e5 }]));
  check(!m.f.disLeggi().length && !/Box 7/.test(m.f.vistaDispositivi()), "dopo 7 giorni non c'è più");
}
{
  // il PC in uso: nella sua sessione; i passi arrivano come eventi; poi la presa chiusa, e si passa all'altro
  const m = mondo();
  await dueP(m);
  m.W.risposta = async (cmd) => (cmd === "disinstalla" ? { ricevuto: true } : {});
  m.f.disApri(btn("pc:A"));
  const p = m.f.disinstallaRiga();
  await giri();
  check(m.T.chiesti[0].cmd === "disinstalla" && /^rq-/.test(m.T.chiesti[0].rq) && m.S.dis.fase === "lavoro", "«disinstalla» nella sessione del PC in uso (una scrittura col suo numero); il foglio aspetta i passi");
  check(/Disinstallo da «Box 3»…/.test(m.f.foglioDisinstalla()) && !/data-a="dischiudi"/.test(m.f.foglioDisinstalla()), "mentre lavora: i passi, e il foglio non si chiude");
  m.f.disEvento({ evento: "disinstalla", passi: { ricevuto: true, registro: true, disco: "avviata" } });
  check(/<li class="ok"><span aria-hidden="true">✓<\/span>Fuori dall&#39;elenco dei PC<\/li>/.test(m.f.foglioDisinstalla()), "ogni passo, appena arriva");
  m.f.disEvento({ evento: "disinstalla", passi: { ricevuto: true, registro: true, disco: "avviata", dati: true, pagine: 0, chrome: "ora", fiorellino: "x" }, fine: true });
  await p;
  check(m.S.dis.fase === "esito" && m.S.dis.testo.startsWith("Tolta da Chrome e cancellati i dati. Cartelle su disco: l'aiutante di stampa ha controllato la cartella e ha cominciato a cancellarla; se ci è riuscito non lo so ancora. Su quel PC guarda che %LOCALAPPDATA%\\PSAssist non ci sia più (com'è andata è scritto in %TEMP%\\psassist-disinstalla.log); se c'è, la toglie disinstalla.cmd. Nel sito del gestionale restano le note del pannello")
    && !("fiorellino" in m.S.dis.passi), `«${m.S.dis.testo}»`);
  check(m.T.presaChiusa === 1 && m.S.pcs.map((q) => q.id).join() === "B" && chiaviDi(m, "A").length === 0 && m.T.attiva.length === 1 && m.T.attiva[0].id === "B" && m.S.vista.nome === "dispositivi",
    "la presa chiusa, di lui niente sul telefono, e si passa all'altro PC restando in Dispositivi");
}
{
  // il collegamento che si chiude a metà: si dice quello che si sa, e niente di più
  const m = mondo();
  const [, B] = await dueP(m);
  m.W.Presa = presaFinta(B.k, { dopo: (d) => [{ re: d.id, ok: true, dati: { ricevuto: true } }, { evento: "disinstalla", passi: { ricevuto: true, registro: true, disco: "avviata" } }] });
  m.f.disApri(btn("pc:B"));
  const p = m.f.disinstallaRiga();
  await attendi(200);
  presaFinta.ultima.onclose();
  await p;
  check(m.S.dis.testo === "Non so se si è tolta da Chrome: il collegamento si è chiuso prima. Cartelle su disco: l'aiutante di stampa ha controllato la cartella e ha cominciato a cancellarla; se ci è riuscito non lo so ancora. Su quel PC guarda che %LOCALAPPDATA%\\PSAssist non ci sia più (com'è andata è scritto in %TEMP%\\psassist-disinstalla.log); se c'è, la toglie disinstalla.cmd. Restano solo i file che avevi scaricato nella cartella Download."
    || m.S.dis.testo.startsWith("Ha ricevuto il comando"), `«${m.S.dis.testo}»`);
  check(/l'aiutante di stampa sta cancellando la sua; la cartella da cui Chrome caricava PS Assist \(uno zip estratto\) resta, e si cancella a mano\./.test(m.f.disEsitoTesto({ disco: "avviata", dati: true, chrome: "ora", installata: false }, "pc"))
    && /Restano solo i file che avevi scaricato nella cartella Download\./.test(m.f.disEsitoTesto({ disco: "avviata", dati: true, chrome: "ora", installata: false }, "pc"))
    && m.f.disEsitoTesto({ disco: "avviata", dati: true, chrome: "ora", installata: true }, "pc") === "Tolta da Chrome e cancellati i dati. Cartelle su disco: l'aiutante di stampa ha controllato la cartella e ha cominciato a cancellarla; se ci è riuscito non lo so ancora. Su quel PC guarda che %LOCALAPPDATA%\\PSAssist non ci sia più (com'è andata è scritto in %TEMP%\\psassist-disinstalla.log); se c'è, la toglie disinstalla.cmd. Restano solo i file che avevi scaricato nella cartella Download.",
    "(3.97.0) la build intera da uno zip estratto: la cartella dello zip resta, detto; e sempre i file in Download");
  check(m.f.disEsitoTesto({ ricevuto: true, registro: true, disco: "avviata", dati: true, chrome: "ora" }, "sta") === "Tolta da Chrome e cancellati i dati. Cartelle su disco: l'aiutante di stampa ha controllato la cartella e ha cominciato a cancellarla; se ci è riuscito non lo so ancora. Su quel PC guarda che %LOCALAPPDATA%\\PSAssist non ci sia più (com'è andata è scritto in %TEMP%\\psassist-disinstalla.log); se c'è, la toglie «Disinstalla Stampa Infermeria.cmd».",
    "una Stampa Infermeria tutta tolta: «Tolta da Chrome e cancellati i dati. Cartelle su disco: l'aiutante di stampa ha controllato la cartella e ha cominciato a cancellarla; se ci è riuscito non lo so ancora. Su quel PC guarda che %LOCALAPPDATA%\\PSAssist non ci sia più (com'è andata è scritto in %TEMP%\\psassist-disinstalla.log); se c'è, la toglie «Disinstalla Stampa Infermeria.cmd».»");
  {
    // (3.99.4) l'aiutante rifiuta prima di cancellare (installa.ps1 -Togli -Controlla): il perché del PC, sul telefono
    const why = "la cartella %LOCALAPPDATA%\\PSAssist non è di PS Assist (manca stampa\\installa.ps1): non la tocco";
    const q = m.f.disPulisci({ ricevuto: true, disco: "no", why: why + "\n<b>x</b>" + "y".repeat(200), dati: true, chrome: "ora" });
    const t = m.f.disEsitoTesto(q, "pc");
    check(q.why && q.why.length <= 120 && !/\n/.test(q.why) && t.includes(`l'aiutante di stampa non l'ha cancellata: «${why} <b>x</b>`) && /: si toglie con disinstalla\.cmd su quel PC\./.test(t),
      `un rifiuto dell'aiutante: il suo perché sul telefono, corto, una riga («${t.slice(0, 150)}…»)`);
    // per la strada vera: l'evento del PC (disEvento → disPulisci), poi il foglio
    const x = { fase: "lavoro", tipo: "pc", id: "X", nome: "Box 9", passi: {} };
    m.f.disEvento({ evento: "disinstalla", passi: { ricevuto: true, disco: "no", why: "<b>x</b> la cartella non è di PS Assist" }, fine: true }, x);
    x.fase = "esito"; x.testo = m.f.disEsitoTesto(x.passi, "pc");
    m.S.dis = x;
    const h = m.f.foglioDisinstalla();
    check(x.passi.why === "<b>x</b> la cartella non è di PS Assist" && /«&lt;b&gt;x&lt;\/b&gt; la cartella non è di PS Assist»/.test(h) && !/<b>x<\/b>/.test(h),
      "…dall'evento del PC al foglio: il perché c'è, e come testo, mai come HTML");
    check(!("why" in m.f.disPulisci({ disco: "avviata", why: "x" })) && !("why" in m.f.disPulisci({ disco: "no", why: 5 })), "il perché solo con «no», e solo un testo");
    m.S.dis = null;
  }
  check(/«Disinstalla Stampa Infermeria\.cmd» su quel PC/.test(m.f.disEsitoTesto({ dati: true, chrome: "ora", disco: "no" }, "sta")) && /chrome:\/\/extensions/.test(m.f.disEsitoTesto({ dati: true, chrome: false, disco: "avviata" }, "pc")),
    "quello che resta, col modo di toglierlo: lo script giusto per ogni build; non tolta da Chrome: «chrome://extensions, «Rimuovi»»");
}
{
  // una Stampa Infermeria del PC in uso: «stazioneDisinstalla» al PC, i passi come evento, l'elenco riletto
  const m = mondo();
  await dueP(m);
  m.W.risposta = async (cmd) => (cmd === "stazioneDisinstalla" ? { ricevuto: true, nome: "Infermeria" } : cmd === "dispositivo" ? { stazione: null, tolte: [{ nome: "Infermeria", tolta: { come: "telefono", fa: 1000 }, solo: true }] } : {});
  m.f.disApri(btn("sta:A:S1", { sta: "S1", nome: "Infermeria" }));
  const p = m.f.disinstallaRiga();
  await giri();
  m.f.disEvento({ evento: "disinstalla", chi: "stazione", passi: { ricevuto: true, registro: true, disco: "avviata", dati: true, chrome: "ora" }, fine: true });
  await p;
  await giri();
  check(m.T.chiesti[0].cmd === "stazioneDisinstalla" && m.T.chiesti[0].args.sta === "S1" && m.T.chiesti[0].args.nome === "Infermeria" && /^rq-/.test(m.T.chiesti[0].rq),
    "«stazioneDisinstalla» al PC in uso: il numero della stazione e il nome che il telefono ha mostrato");
  check(m.S.dis.testo === "Tolta da Chrome e cancellati i dati. Cartelle su disco: l'aiutante di stampa ha controllato la cartella e ha cominciato a cancellarla; se ci è riuscito non lo so ancora. Su quel PC guarda che %LOCALAPPDATA%\\PSAssist non ci sia più (com'è andata è scritto in %TEMP%\\psassist-disinstalla.log); se c'è, la toglie «Disinstalla Stampa Infermeria.cmd»." && m.T.chiesti.some((c) => c.cmd === "dispositivo"), `«${m.S.dis.testo}», e l'elenco riletto dal PC`);
  const h = m.f.vistaDispositivi();
  check(/Infermeria<\/b>[\s\S]*?>disinstallata<\/span><i><\/i>disinstallata dal telefono oggi alle \d\d:\d\d</.test(h), "la postazione: «disinstallata dal telefono oggi alle HH:MM» (lo dice il PC, 7 giorni)");
}

// ================================================================== 2. il PC (build intera)
console.log("\nil PC: il sì per primo, poi registro → aiutante → dati → Chrome");
function pcIntero({ ordini = [], aiutante = () => ({ ok: false, esito: "fallito", why: "domanda sconosciuta" }), schede = [{ id: 7, url: "https://smarthealth.multimedica.it/sa4pso/x" }], installata = false, sola = false } = {}) {
  const T = { passi: [], fuori: [], registro: [], nativo: [] };
  const disco = discoNuovo();
  Object.assign(disco.local, { "registro.id": "AAAAAAAAAAAAAAAAAAAAAA", "registro.ultimo": { ts: 1, firma: "x" }, "ponte.nomePc": "Box 3", "ponte.coppia": { id: "c1" }, stampa: { etichette: "Zebra" } });
  disco.session.qualcosa = 1;
  T.gestione = gestioneFinta(() => T.passi.push("uninstallSelf"));
  const ev = { addListener() {} };
  class PresaFinta { constructor() { this.readyState = 3; } send() {} close() {} addEventListener() {} }
  const sw = swNuovo(disco, {
    traccia: (op, area) => { if (op === "clear") T.passi.push(`clear ${area}`); },
    chrome: () => ({
      runtime: { id: "abc", onMessage: ev, onStartup: ev, onInstalled: ev, getURL: (p) => "chrome-extension://abc/" + p, getContexts: async () => [],
        getManifest: () => ({ version: "3.96.9", host_permissions: ["https://smarthealth.multimedica.it/*", "http://10.11.0.151/*"] }) },
      tabs: { query: async (q) => { T.query = q; return schede; }, sendMessage: async () => null, create: async () => ({}), update: async () => ({}), get: async () => null, remove: async () => {}, onRemoved: ev, onUpdated: ev },
      scripting: { executeScript: async (o) => { T.passi.push("pagine"); T.script = o; return [{ result: true }]; } },
      windows: { getLastFocused: async () => null }, alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: ev },
      management: T.gestione,
    }),
    globali: () => ({
      WebSocket: PresaFinta, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, self: sola ? { PSA_SOLA_LETTURA: true } : {}, setInterval: () => 0, clearInterval: () => {},
      PSA_CASSA: new Map(), PONTE_HOST_FISSO: "https://ripetitore.finto", indexedDB: undefined,
      ordLeggi: async () => ordini, sulGestionale: () => false, leggibileOrd: () => true,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), KEY: (id) => "ref:" + id, REF_TTL: 6e5, stampaScelte: async () => null,
      ospite: async (m) => { T.nativo.push(m); if (m.t === "togli") T.passi.push("togli"); return aiutante(m); },
      stampaPdf: async () => ({ ok: true, esito: "stampato" }), ruotaDi: () => 0, altaDi: () => "", STAMPA_PDF_MAX: 15e6,
      fetch: async (url, o = {}) => {
        if (String(url) === "chrome-extension://abc/installata.json") { T.passi.push("installata.json"); return { ok: installata, status: installata ? 200 : 404 }; }
        if (String(url) === "https://ripetitore.finto/ponte/registro") { const c = JSON.parse(o.body); T.registro.push(c); if (c.via) T.passi.push("registro via"); return { ok: true, status: 200 }; }
        throw new Error("fetch fuori dalla prova: " + url);
      },
      traccia: (x) => T.passi.push(x),
    }),
  });
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "ponte-sw.js", "registro-sw.js", "disinstalla-sw.js"]) sw.carica("extension/" + f);
  T.passi.length = 0;   // (3.99.5: caricandosi, registro-sw.js guarda installata.json per il nome dato all'installazione)
  T.sw = sw;
  return T;
}
// la sessione col telefono associato: la chiave K della coppia, i due numeri del saluto; il canale vero dalle due parti
async function sessione(T, K = PC.casuale(32)) {
  const nTel = PC.casuale(16), nPc = PC.casuale(16);
  const k = await PC.chiaveDa(K);
  const tel = PC.canaleTel(await PC.chiaviSessione(k, nTel, nPc));
  T.sw.ctx.__k = k; T.sw.ctx.__nTel = nTel; T.sw.ctx.__nPc = nPc;
  await T.sw.ev(`(async () => {
    await ponteCaricato;
    const canale = PonteCripto.canalePc(await PonteCripto.chiaviSessione(__k, __nTel, __nPc));
    const cifra = canale.cifra.bind(canale);
    canale.cifra = async (o) => { traccia(o.re != null ? "risposta " + (o.ok ? "sì" : "no") : "evento " + (o.evento || "") + (o.fine ? " fine" : "")); __fuori.push(o); return cifra(o); };
    pt.coppia = { id: "c1", usata: true, nTel: "x" };
    pt.sessione = { canale, dal: Date.now(), ultimo: Date.now(), n: 0, nTel: "x", nPc: "y" };
    pt.presa.manda = async () => true;
  })()`.replace("__fuori.push", "globalThis.__fuori = globalThis.__fuori || []; __fuori.push"));
  return { tel, K };
}
const fuori = (T) => T.sw.ev("globalThis.__fuori || []");
const prima = (T, a, b) => T.passi.indexOf(a) >= 0 && T.passi.indexOf(a) < T.passi.indexOf(b);
{
  const T = pcIntero();
  const { tel } = await sessione(T);
  await T.sw.ev("ponteDati")(await tel.cifra({ id: 9, cmd: "disinstalla", rq: "abcdefgh12" }));
  await attendi(2200); await giriSw(60);
  check(T.passi[0] === "risposta sì" && prima(T, "risposta sì", "registro via") && prima(T, "registro via", "togli") && prima(T, "togli", "clear local")
    && prima(T, "clear local", "clear session") && prima(T, "clear session", "pagine") && prima(T, "pagine", "evento disinstalla fine") && T.passi[T.passi.length - 1] === "uninstallSelf",
    `in ordine, dal telefono associato: ${T.passi.join(" → ")}`);
  check(T.gestione.opzioni && T.gestione.opzioni.showConfirmDialog === false, "via da Chrome senza dialogo (management.uninstallSelf: nessun permesso)");
  const ev = fuori(T).filter((o) => o.evento === "disinstalla");
  const fine = ev.find((o) => o.fine);
  check(ev.length >= 3 && fine && fine.passi.registro === true && fine.passi.disco === "no" && fine.passi.dati === true && fine.passi.pagine === 1 && fine.passi.chrome === "ora",
    `ogni passo detto al telefono; l'ultimo: ${JSON.stringify(fine && fine.passi)}`);
  check(T.nativo.some((m) => m.t === "togli" && Object.keys(m).length === 1) && T.registro.some((c) => c.via === true && c.id === "AAAAAAAAAAAAAAAAAAAAAA") && !T.registro.some((c) => !c.via),
    "all'aiutante {t:\"togli\"} (nella build intera dice di no: la cartella resta, e lo si dice); fuori dal registro, e nessun annuncio dopo");
  check(Object.keys(T.sw.disco.local).every((k) => k === "disinstalla.via") && !Object.keys(T.sw.disco.session).length,
    `storage.local (${Object.keys(T.sw.disco.local).join(",")}) e storage.session vuoti`);
  check(T.script && T.script.target.tabId === 7 && T.script.args[0] === "psassist:" && JSON.stringify(T.query.url) === JSON.stringify(["https://smarthealth.multimedica.it/*", "http://10.11.0.151/*"]),
    "le note del pannello nel sito del gestionale: dalle sue schede aperte (gli indirizzi che ha già), solo le chiavi «psassist:»");
}
{
  // (3.97.0) che cosa farebbe col disco, detto nel `dispositivo` (la conferma sul telefono promette solo quello): l'aiutante
  // dalla 5 per la build intera (l'ultima versione detta, senza chiedergliela), e l'estensione caricata dalla cartella installata
  for (const [v, inst, atteso] of [[undefined, true, "no"], ["4", true, "no"], ["5", false, "aiutante"], ["5", true, "tutto"], ["6", true, "tutto"]]) {
    const T = pcIntero({ installata: inst });
    if (v) T.sw.disco.local.stampaAiutante = v;
    const d = await T.sw.ev("ponteDispositivo")();
    check(d && d.togli === atteso && !T.nativo.length, `dispositivo, aiutante ${v || "mai sentito"}, ${inst ? "dalla cartella installata" : "da uno zip estratto"}: togli «${d && d.togli}» (atteso «${atteso}»), senza chiedere all'aiutante`);
  }
  // e i passi dicono da dove girava, guardato prima che l'aiutante tolga la cartella
  const T = pcIntero({ installata: true, aiutante: (m) => (m.t === "togli" ? { ok: true } : { ok: true, versione: "5" }) });
  const { tel } = await sessione(T);
  await T.sw.ev("ponteDati")(await tel.cifra({ id: 9, cmd: "disinstalla", rq: "abcdefgh1z" }));
  await attendi(2200); await giriSw(60);
  const fine = fuori(T).filter((o) => o.evento === "disinstalla").find((o) => o.fine);
  check(fine && fine.passi.installata === true && fine.passi.disco === "avviata" && prima(T, "installata.json", "togli"),
    `la build intera con l'aiutante 5, installata: «togli» accettato, e installata.json guardato prima (${JSON.stringify(fine && fine.passi)})`);
}
{
  // un ordine che lavora (o aspetta): no
  const T = pcIntero({ ordini: [{ id: "o1", stato: "corre" }] });
  const { tel } = await sessione(T);
  await T.sw.ev("ponteDati")(await tel.cifra({ id: 9, cmd: "disinstalla", rq: "abcdefgh13" }));
  await attendi(300); await giriSw(30);
  const r = fuori(T).find((o) => o.re === 9);
  check(r && r.ok === false && /ordine sta lavorando/.test(r.errore) && !T.passi.includes("uninstallSelf") && !T.passi.includes("clear local"), `con un ordine al lavoro: «${r && r.errore}», niente toccato`);
}
{
  // chi non ha la chiave di questa sessione (un altro telefono, il ripetitore, una stazione): niente
  const T = pcIntero();
  await sessione(T);
  const intruso = PC.canaleTel(await PC.chiaviSessione(await PC.chiaveDa(PC.casuale(32)), PC.casuale(16), PC.casuale(16)));
  await T.sw.ev("ponteDati")(await intruso.cifra({ id: 9, cmd: "disinstalla", rq: "abcdefgh14" }));
  await attendi(300); await giriSw(30);
  check(!T.passi.length && !fuori(T).length && Object.keys(T.sw.disco.local).includes("ponte.nomePc"), "un comando cifrato con un'altra chiave: niente risposta, niente fatto");
  // (e la stazione, che il PC del medico ascolta: da lei si accettano solo risposte — sotto, 3.)
}
{
  // (3.99.4) un PC in sola lettura: togliersi non scrive nel gestionale, e il telefono lo offre — si disinstalla (fino alla
  // 3.99.3 «Questo PC è in sola lettura», e il bottone del telefono non serviva a niente); una scrittura del gestionale no
  const T = pcIntero({ sola: true });
  const { tel } = await sessione(T);
  await T.sw.ev("ponteDati")(await tel.cifra({ id: 8, cmd: "ordina", rq: "abcdefgh16", ep: "E1", oid: "abcdefgh16", esami: ["a:1"], nato: Date.now() }));
  await attendi(200); await giriSw(30);
  const no = fuori(T).find((o) => o.re === 8);
  await T.sw.ev("ponteDati")(await tel.cifra({ id: 9, cmd: "disinstalla", rq: "abcdefgh17" }));
  await attendi(2200); await giriSw(60);
  check(no && no.ok === false && no.solaLettura === true && T.passi.filter((x) => x === "uninstallSelf").length === 1 && T.passi.includes("clear local"),
    `in sola lettura: l'ordine rifiutato («${no && no.errore}»), «Disinstalla» sì (${T.passi.join(" → ")})`);
}
{
  // rimandato (la presa caduta): lo stesso sì, una volta sola
  const T = pcIntero();
  const { tel } = await sessione(T);
  await T.sw.ev("ponteDati")(await tel.cifra({ id: 9, cmd: "disinstalla", rq: "abcdefgh15" }));
  await T.sw.ev("ponteDati")(await tel.cifra({ id: 9, cmd: "disinstalla", rq: "abcdefgh15" }));
  await attendi(2200); await giriSw(60);
  check(T.passi.filter((x) => x === "uninstallSelf").length === 1 && T.passi.filter((x) => x === "togli").length === 1, "rimandato: una volta sola");
}

// ================================================================== 3. la stazione, attraverso il PC del medico
console.log("\nuna Stampa Infermeria: il PC del medico la chiede nel canale della coppia");
const ALTRO = { medico: "stazione", stazione: "medico" };
const stanze = new Map(), spenti = new Set();
const stanza = (r) => { if (!stanze.has(r)) stanze.set(r, { medico: new Set(), stazione: new Set() }); return stanze.get(r); };
const avvisa = (r) => { const s = stanza(r); for (const ru of ["medico", "stazione"]) for (const w of s[ru]) setImmediate(() => w.readyState === 1 && w.onmessage?.({ data: JSON.stringify({ pari: s[ALTRO[ru]].size > 0 }) })); };
const WSdi = (chi) => class {
  constructor(url) {
    const u = new URL(url);
    Object.assign(this, { chi, r: u.searchParams.get("r"), ruolo: u.searchParams.get("ruolo"), readyState: 0, binaryType: "" });
    setImmediate(() => {
      if (spenti.has(chi) || this.readyState === 3) { this.readyState = 3; this.onclose?.({ code: 1006 }); return; }
      this.readyState = 1; stanza(this.r)[this.ruolo].add(this); this.onopen?.({}); avvisa(this.r);
    });
  }
  send(d) {
    if (this.readyState !== 1) throw new Error("chiusa");
    if (d === "ping") { setImmediate(() => this.onmessage?.({ data: "pong" })); return; }
    if (typeof d === "string") return;
    const b = new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice().buffer;
    for (const w of stanza(this.r)[ALTRO[this.ruolo]]) setImmediate(() => w.readyState === 1 && w.onmessage?.({ data: b.slice(0) }));
  }
  close() { if (this.readyState === 3) return; this.readyState = 3; stanza(this.r)[this.ruolo].delete(this); avvisa(this.r); }
};
const spegni = (chi) => { spenti.add(chi); for (const [, s] of stanze) for (const ru of ["medico", "stazione"]) for (const w of [...s[ru]]) if (w.chi === chi) { w.close(); w.onclose?.({ code: 1006 }); } };
const ev0 = { addListener() {} };
function pcSta(chi, { solo = false } = {}) {
  const T = { passi: [], registro: [] };
  const disco = discoNuovo();
  T.gestione = gestioneFinta(() => T.passi.push("uninstallSelf"));
  const sw = swNuovo(disco, {
    traccia: (op, area) => { if (op === "clear") T.passi.push(`clear ${area}`); },
    chrome: () => ({
      runtime: { id: "abc", onMessage: ev0, onStartup: ev0, onInstalled: ev0, getURL: (p) => "chrome-extension://abc/" + p, getManifest: () => ({ version: "3.96.9" }), getContexts: async () => [], getPlatformInfo: async () => ({}) },
      tabs: { query: async () => [], create: async () => ({}) }, alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: ev0 },
      action: { onClicked: ev0, setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} }, management: T.gestione,
    }),
    globali: () => ({
      WebSocket: WSdi(chi), crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, setInterval, clearInterval,
      self: solo ? { PSA_SOLO_STAZIONE: true, PSA_SOLA_LETTURA: true } : {}, PSA_CASSA: new Map(), PONTE_HOST_FISSO: "", indexedDB: undefined,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), ospite: async (m) => { if (m.t === "togli") T.passi.push("togli"); return { ok: true }; },
      stampaPdf: async () => ({ ok: true, esito: "stampato", stampante: chi, copie: 1 }), ruotaDi: () => "auto", altaDi: () => "", STAMPA_PDF_MAX: 15e6,
      psaGestionale: async () => true, ponteIndirizzo: async () => "https://ripetitore.finto",
      fetch: async (url, o = {}) => { const c = JSON.parse(o.body); T.registro.push(c); if (c.via) T.passi.push("registro via"); return { ok: true, status: 200 }; },
    }),
  });
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "stazione-sw.js"]) sw.carica("extension/" + f);
  if (solo) sw.carica("extension/registro-sw.js").carica("extension/disinstalla-sw.js");
  T.sw = sw;
  return T;
}
async function collega(medico, sta, nome) {
  await sta.sw.ev("staCaricato");
  await sta.sw.ev(`chrome.storage.local.set({ "stazione.nome": ${JSON.stringify(nome)}, stampa: { etichette: "E", a4: "A" }, "registro.id": "BBBBBBBBBBBBBBBBBBBBBB", "registro.ultimo": { ts: 1, firma: "x" } })`);
  await sta.sw.ev("stzOfferta()");
  const testo = sta.sw.ev("`${PonteCripto.b64u(stz.offerta.pub)}.${PonteCripto.b64u(stz.offerta.s)}.${stz.offerta.scade}`");
  const r = await medico.sw.ev("stazioneCollega")({ sta: testo, nome });
  await attendi(50);
  return r;
}
const medico = pcSta("medico");
await medico.sw.ev("staCaricato");
const inf = pcSta("inf", { solo: true }), sala = pcSta("sala"), vecchia = pcSta("vecchia", { solo: true });
check((await collega(medico, inf, "Infermeria")).ok && (await collega(medico, sala, "PC Sala 2")).ok && (await collega(medico, vecchia, "Infermeria OBI")).ok, "tre stazioni collegate al PC del medico");
const idDi = (nome) => medico.sw.ev("stmAttive()").find((c) => c.etichetta === nome)?.id;
{
  // chi si fa passare per il PC del medico senza la chiave della coppia: niente
  const prima0 = inf.passi.length;
  const falsa = await PC.chiaviCoppia(await PC.chiaveDa(PC.casuale(32)));
  await inf.sw.ev("stzRicevi")(await PC.sigilla(falsa.salutoTel, PC.TIPO.SALUTO_TEL, 0, { v: 1, n: PC.b64u(PC.casuale(16)), dev: "medico" }));
  const ch = PC.canaleTel(await PC.chiaviSessione(await PC.chiaveDa(PC.casuale(32)), PC.casuale(16), PC.casuale(16)));
  await inf.sw.ev("stzRicevi")(await ch.cifra({ id: 1, cmd: "disinstalla" }));
  await attendi(100);
  check(inf.passi.length === prima0 && !inf.gestione.tolta, "un saluto o un comando che non viene dalla chiave della coppia: la stazione non fa niente");
}
{
  // una stazione di prima (risponde «Comando sconosciuto», come stzComando prima della 3.96.9)
  vecchia.sw.codice(`{ const ora = stzComando; stzComando = (s, d) => ora(s, { ...d, cmd: d.cmd === "disinstalla" || d.cmd === "disinstallaEsito" ? "di-prima" : d.cmd }); }`);
  const r = await medico.sw.ev("stmDisinstalla")(idDi("Infermeria OBI"));
  check(r && r.ok === false && r.vecchia === true && /sconosciuto/i.test(r.errore) && !vecchia.gestione.tolta && idDi("Infermeria OBI"), `una stazione di prima: «${r && r.errore}» (vecchia), resta collegata`);
  const r2 = await medico.sw.ev("stmDisinstalla")(idDi("PC Sala 2"));
  check(r2 && r2.ok === false && /PC con PS Assist intera/.test(r2.errore) && !sala.gestione.tolta && !sala.passi.length, `un PC intero che fa da stazione: «${r2 && r2.errore}», niente toccato`);
}
{
  inf.passi.length = 0;
  // ogni frame che la stazione manda, nella traccia (il sì e la risposta coi passi)
  inf.sw.codice(`{ const m = stz.presa.manda.bind(stz.presa); stz.presa.manda = async (f) => { __traccia("manda"); return m(f); }; }`.replace("__traccia", "globalThis.__traccia"));
  inf.sw.ctx.__traccia = (x) => inf.passi.push(x);
  const id = idDi("Infermeria");
  const r = await medico.sw.ev("stmDisinstalla")(id);
  check(r && r.ok === true && r.dati.nome === "Infermeria" && typeof r.poi === "function" && inf.passi[0] === "manda" && !inf.passi.includes("uninstallSelf"),
    "la stazione dice sì (e il PC del medico lo sa) prima di qualunque passo");
  const passi = await r.poi();
  await attendi(1800); await giriSw(60);
  const i = (x) => inf.passi.indexOf(x), ultimoManda = inf.passi.lastIndexOf("manda");
  check(i("manda") < i("registro via") && i("registro via") < i("togli") && i("togli") < i("clear local") && i("clear local") < i("clear session") && i("clear session") < ultimoManda
    && ultimoManda < i("uninstallSelf") && inf.passi[inf.passi.length - 1] === "uninstallSelf", `sulla stazione, in ordine: ${inf.passi.join(" → ")}`);
  check(passi && passi.registro === true && passi.disco === "avviata" && passi.dati === true && passi.chrome === "ora", `al PC del medico, i passi: ${JSON.stringify(passi)}`);
  const tolte = await medico.sw.ev("stmTolteTel()");
  check(!idDi("Infermeria") && tolte.some((y) => y.nome === "Infermeria" && y.tolta.come === "telefono"), "dal PC del medico: via dall'elenco, ricordata «disinstallata dal telefono»");
  const r3 = await inf.sw.ev("stzStampa")({ rq: "foglio-dopo-0001", tipo: "a4", i: 0, n: 1, size: 3, b: btoa("%PDF") });
  check(r3 && r3.ok === false, "intanto la stazione non prende fogli nuovi");
}
{
  spegni("vecchia");
  await attendi(50);
  medico.sw.ev("STA_ATTESA.saluto = 800");
  const r = await medico.sw.ev("stmDisinstalla")(idDi("Infermeria OBI"));
  check(r && r.ok === false && r.spenta === true && r.errore === "«Infermeria OBI» è spenta: si può disinstallare solo quando è accesa", `spenta: «${r && r.errore}»`);
}

// ================================================================== 4. a occhio, nei sorgenti
console.log("\nnei sorgenti");
{
  const ponte = readFileSync(join(radice, "ps-app/extension/ponte-sw.js"), "utf8"), dis = readFileSync(join(radice, "ps-app/extension/disinstalla-sw.js"), "utf8");
  const man = JSON.parse(readFileSync(join(radice, "ps-app/extension/manifest.json"), "utf8"));
  check(!man.permissions.includes("management") && !man.permissions.includes("downloads") && !man.permissions.includes("browsingData"), "nessun permesso nuovo (management, downloads, browsingData: no)");
  check(/if \(d\.cmd === "disinstalla" \|\| d\.cmd === "stazioneDisinstalla"\) \{\n\s+const r = await ponteDisinstalla\(s, d\);\n\s+await rispondi\(r\.risposta\);\n\s+if \(r\.poi\) r\.poi\(\)/.test(ponte),
    "il PC: la risposta parte prima, poi i passi");
  check(!/new WebSocket/.test(dis) && (dis.match(/fetch\(/g) || []).length === 1 && /fetch\(chrome\.runtime\.getURL\("installata\.json"\)/.test(dis) && !/frame|TIPO\./.test(dis),
    "disinstalla-sw.js: nessuna presa, nessuna rete (un fetch solo: installata.json, un file dell'estensione), nessun tipo di messaggio nuovo");
  // (3.97.0) l'aiutante: «togli» dalle due build, coi due ID scritti per intero, e da nessun altro
  const host = readFileSync(join(radice, "ps-app/stampa/host.ps1"), "utf8");
  const ID_INTERA = "jhhlgabilanhhnncahahclcjbefaofij", ID_INF = "afheakecoidbgjomgfnjmnkblgfhehbl";
  const togli = host.slice(host.indexOf("    'togli' {"), host.indexOf("    default {"));
  check(/^\$STAZIONE = 'chrome-extension:\/\/afheakecoidbgjomgfnjmnkblgfhehbl\/'/m.test(host) && /^\$COMPLETA = 'chrome-extension:\/\/jhhlgabilanhhnncahahclcjbefaofij\/'/m.test(host)
    && /^\s+if \(\$ORIGINE -cne \$STAZIONE -and \$ORIGINE -cne \$COMPLETA\) \{ throw 'domanda sconosciuta' \}$/m.test(togli)
    && (host.match(/chrome-extension:\/\/[a-p]{32}\//g) || []).sort().join() === [`chrome-extension://${ID_INF}/`, `chrome-extension://${ID_INTERA}/`].sort().join()
    && (host.match(/\$STAZIONE\b/g) || []).length === 3 && /^\s+\$solo = if \(\$ORIGINE -ceq \$STAZIONE\) \{ 'infermeria' \} else \{ 'completa' \}$/m.test(togli) && (host.match(/\$COMPLETA\b/g) || []).length === 2 && !/-like|-match|-notmatch|\*/.test(togli.split("\n").find((l) => /\$ORIGINE/.test(l)) || "*"),
    "host.ps1: «togli» solo dalle due origini scritte per intero (Stampa Infermeria e build intera), confronto esatto (-cne), niente di più largo");
  check(/^\$VERSIONE = '5'/m.test(host) && /const DIS_AIUTANTE_INTERA = 5;/.test(dis), "l'aiutante dice 5: la build intera promette le cartelle solo con lui (disCartelle)");
  // installa.ps1 -Togli: i percorsi scritti per intero, prima i controlli, poi (solo se passano) si cancella
  const ips = readFileSync(join(radice, "ps-app/stampa/installa.ps1"), "utf8");
  const blocco = ips.slice(ips.indexOf("if ($Togli) {"), ips.indexOf("# ---- ripristinare"));
  const at = (re) => { const m = re.exec(blocco); return m ? m.index : -1; };
  const primoVia = Math.min(...[/Remove-Item/, /\.Delete\(/, /rd \/s|rmdir/i].map(at).filter((i) => i >= 0));
  check(/^if \(-not \(\[string\]\$env:LOCALAPPDATA\)\.Trim\(\)\) \{ .*exit 1 \}$/m.test(ips) && ips.indexOf("$env:LOCALAPPDATA).Trim()") < ips.indexOf("$CASA = Join-Path $env:LOCALAPPDATA 'PSAssist'"),
    "LOCALAPPDATA vuota: si esce prima di costruire qualunque percorso");
  check(/\$tolgo = \[IO\.Path\]::Combine\(\$base, 'PSAssist'\)/.test(blocco) && /\$tolgo -ne \$CASA/.test(blocco) && /GetFullPath\(\$tolgo\) -ne \$tolgo/.test(blocco) && /\(Split-Path -Leaf \$tolgo\) -ne 'PSAssist'/.test(blocco)
    && /\$base -match '\^\[A-Za-z\]:\\\\\[\^\\\\\]'/.test(blocco),
    "-Togli: la cartella è <LOCALAPPDATA>\\PSAssist, scritta per intero, locale, senza «..», la stessa di $CASA");
  check(/\$CHIAVI = 'HKCU:\\Software\\Google\\Chrome\\NativeMessagingHosts\\it\.psassist\.stampa', 'HKCU:\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\it\.psassist\.stampa'$/m.test(ips)
    && (blocco.match(/Remove-Item -(?:Literal)?Path \$\w+/g) || []).every((x) => /\$(k|tolgo|_|f)$/.test(x)) && /foreach \(\$k in \$CHIAVI\)/.test(blocco),
    "-Togli: del registro solo le due chiavi HKCU scritte per intero; dal disco solo $tolgo (e i psassist-* temporanei)");
  check(at(/'installa\.ps1'/) > 0 && at(/'host\.ps1'/) > 0 && at(/Collegamento \$tolgo/) > 0 && at(/if \(\$no\) \{ Fine \$false/) > at(/Collegamento \$tolgo/)
    && Math.max(at(/'installa\.ps1'/), at(/'host\.ps1'/), at(/Collegamento \$tolgo/), at(/if \(\$no\) \{ Fine \$false/)) < primoVia,
    "-Togli: il segno (stampa\\installa.ps1, stampa\\host.ps1) e i collegamenti (junction, symlink) si guardano prima di ogni Remove-Item");
  check(/function Collegamento\(\[string\]\$dir\)[\s\S]*?ReparsePoint\) \{ return \$x\.FullName \}[\s\S]*?if \(\$x\.PSIsContainer\)/.test(ips) && ips.indexOf("function Collegamento") < ips.indexOf("if ($Togli) {"),
    "Collegamento: guarda ogni cosa dentro, e in un collegamento non entra (lo trova prima)");
  check(/psassist-agg-\*'[^\n]*Via \$f/.test(blocco) && /function Via\(\[string\]\$dir\) \{[\s\S]*?\$c = Collegamento \$dir\r?\n\s+if \(\$c\) \{ throw/.test(ips) && /resta = /.test(blocco), "i resti di un aggiornamento: anche lì niente attraverso un collegamento; e il controllo di quello che resta");

}

console.log(`\ndisinstalla: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
