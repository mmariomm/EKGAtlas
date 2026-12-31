#!/usr/bin/env node
/*
 * Come stanno gli apparecchi (3.96.7, richiesta del medico): le postazioni infermiere prima, poi i PC — la versione,
 * «aggiornata da sola il 9/12 alle 08:12 (3.96.5 → 3.96.6)», l'ultimo segno di vita, «attiva» / «silenziosa da N giorni» /
 * «non aggiornata (ferma alla 3.95.4)», e «disinstallata» SOLO con un segno esplicito.
 *   - le regole, due volte uguali: sul telefono (public/ponte/app.js, salute) e nelle Impostazioni del PC (archivio.js,
 *     PsaArchivio.salute) — le stesse parole per gli stessi casi;
 *   - «disinstallata» mai senza il segno: nemmeno dopo un mese di silenzio («spenta o disinstallata, non lo so»);
 *   - da dove viene: la stazione dice al PC del medico, nella risposta al suo saluto (cifrata come sempre), la versione,
 *     l'ultimo aggiornamento e se è la Stampa Infermeria; il PC del medico lo tiene con la coppia, e quando si è fatta
 *     sentire; la Stampa Infermeria che si toglie da sola lo dice andandosene (`tolta`) — stazione-sw.js VERO, tre volte,
 *     su un ripetitore finto in memoria (come stazioni.mjs);
 *   - aggiorna.js: ogni aggiornamento annota la versione di prima, quando, e se l'ha fatto da solo.
 * Senza browser, senza rete, nomi inventati. (npm run test:nodo)
 */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { discoNuovo, swNuovo, giri } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
const MIN = 60e3, ORA = 3600e3, GIORNO = 24 * ORA;

// ------------------------------------------------------------------ 1. le regole, sul telefono e sul PC
console.log("\nle regole: «attiva», «silenziosa», «non aggiornata», «disinstallata» solo col segno");
const hhmm = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const i0 = APP.indexOf("  // (3.96.7) Le ore della pagina"), i1 = APP.indexOf("  const regDi = (p) =>", i0);
const tel = new Function("hhmm", APP.slice(i0, i1) + "\nreturn { salute, quando };")(hhmm);
const PA = swNuovo(discoNuovo()).carica("extension/archivio.js").ev("PsaArchivio");
const ora = Date.now();
const ieri = new Date(ora); ieri.setDate(ieri.getDate() - 1); ieri.setHours(22, 14, 0, 0);
const cinque = ora - 5 * GIORNO - 3 * ORA, mese = ora - 31 * GIORNO;
const casi = [
  ["viva, aggiornata da sola ieri", { vivo: true, ultimo: ora, ver: "3.96.6", agg: { v: "3.96.6", da: "3.96.5", quando: ieri.getTime(), auto: true } }, "3.96.6"],
  ["silenziosa da 5 giorni", { vivo: false, ultimo: cinque, ver: "3.96.6" }, "3.96.6"],
  ["ferma a una versione vecchia", { vivo: true, ultimo: ora, ver: "3.95.4" }, "3.96.6"],
  ["un aggiornamento indietro, stessa serie", { vivo: false, ultimo: ora - 2 * ORA, ver: "3.96.5" }, "3.96.6"],
  ["sentita due ore fa", { vivo: false, ultimo: ora - 2 * ORA, ver: "3.96.6" }, "3.96.6"],
  ["mai sentita", { vivo: false, ultimo: 0, ver: "" }, "3.96.6"],
  ["un mese di silenzio", { vivo: false, ultimo: mese, ver: "3.96.6" }, "3.96.6"],
  ["aggiornata a mano", { vivo: true, ultimo: ora, ver: "3.96.6", agg: { v: "3.96.6", da: "3.96.4", quando: ieri.getTime(), auto: false } }, "3.96.6"],
  ["tolta da sola, l'ha detto", { tolta: { quando: ora - 2 * ORA, come: "tolta" }, ver: "3.96.6" }, "3.96.6"],
  ["scaduta: l'ora che aveva detto è passata", { tolta: { quando: ora - 2 * ORA, come: "scaduta" }, ver: "3.96.6" }, "3.96.6"],
];
const uguali = casi.every(([, x, ref]) => JSON.stringify(tel.salute(x, ref, ora, true)) === JSON.stringify({ ...PA.salute(x, ref, ora, true), riga: "" })
  && JSON.stringify(tel.salute(x, ref, ora, false)) === JSON.stringify({ ...PA.salute(x, ref, ora, false), riga: "" }));
check(uguali, "il telefono e le Impostazioni del PC: le stesse parole per gli stessi casi");
const h = Object.fromEntries(casi.map(([n, x, ref]) => [n, tel.salute(x, ref, ora, true)]));
const ieriQ = `ieri alle 22:14`;
check(h["viva, aggiornata da sola ieri"].stato.testo === "attiva" && h["viva, aggiornata da sola ieri"].vita.testo === "viva ora"
  && h["viva, aggiornata da sola ieri"].agg === `aggiornata da sola ${ieriQ} (3.96.5 → 3.96.6)`,
  `viva: «attiva», «viva ora», «${h["viva, aggiornata da sola ieri"].agg}»`);
check(h["silenziosa da 5 giorni"].stato.testo === "silenziosa da 5 giorni" && /^non si sente dal \d+\/\d+ alle \d\d:\d\d — spenta o disinstallata, non lo so$/.test(h["silenziosa da 5 giorni"].vita.testo),
  `5 giorni senza segni: «${h["silenziosa da 5 giorni"].stato.testo}», «${h["silenziosa da 5 giorni"].vita.testo}»`);
check(h["ferma a una versione vecchia"].stato.testo === "non aggiornata (ferma alla 3.95.4)" && h["ferma a una versione vecchia"].stato.tono === "warn",
  `una serie indietro: «${h["ferma a una versione vecchia"].stato.testo}»`);
check(h["un aggiornamento indietro, stessa serie"].stato.testo === "non ancora aggiornata (c'è la 3.96.6)", `un aggiornamento indietro: «${h["un aggiornamento indietro, stessa serie"].stato.testo}»`);
check(h["sentita due ore fa"].stato.testo === "attiva" && /^ultimo segno di vita: (oggi|ieri) alle \d\d:\d\d$/.test(h["sentita due ore fa"].vita.testo), `sentita da poco: «attiva», «${h["sentita due ore fa"].vita.testo}»`);
check(h["mai sentita"].stato === null && h["mai sentita"].vita.testo === "nessun segno di vita, finora", "mai sentita: nessuno stato, «nessun segno di vita, finora»");
check(h["aggiornata a mano"].agg === `aggiornata ${ieriQ} (3.96.4 → 3.96.6)`, `aggiornata non da sola: «${h["aggiornata a mano"].agg}»`);
check(h["tolta da sola, l'ha detto"].stato.testo === "disinstallata" && /^si è tolta da sola oggi alle \d\d:\d\d, all'ora scelta all'installazione$|^si è tolta da sola ieri alle/.test(h["tolta da sola, l'ha detto"].vita.testo),
  `il segno esplicito (andandosene l'ha detto): «disinstallata», «${h["tolta da sola, l'ha detto"].vita.testo}»`);
check(h["scaduta: l'ora che aveva detto è passata"].stato.testo === "scaduta", `l'ora detta è passata, senza il segno: «scaduta», non «disinstallata» («${h["scaduta: l'ora che aveva detto è passata"].vita.testo}»)`);
const senza = casi.filter(([n]) => n !== "tolta da sola, l'ha detto").flatMap(([, x, ref]) => [tel.salute(x, ref, ora, true), tel.salute(x, ref, ora, false), PA.salute(x, ref, ora, true)]);
check(!senza.some((y) => /disinstallat[ao](?!, non lo so)/.test(JSON.stringify(y).replace(/spenta o disinstallata, non lo so|spento o disinstallato, non lo so/g, ""))),
  "«disinstallata» non compare MAI senza il segno — nemmeno dopo un mese di silenzio (lì: «spenta o disinstallata, non lo so»)");
check(tel.salute({ vivo: false, ultimo: mese, ver: "3.96.6" }, "3.96.6", ora, false).stato.testo === "silenzioso da 31 giorni", "un PC: al maschile («silenzioso da 31 giorni»)");
// (3.96.9) dal telefono si disinstalla solo dal foglio con la conferma (test/nodo/disinstalla.mjs); le Impostazioni del PC restano solo lettura
const stampanti = readFileSync(join(radice, "ps-app/extension/stampanti.js"), "utf8");
check((APP.match(/data-a="disok"/g) || []).length === 1 && /function foglioDisinstalla\(\) \{[\s\S]*?data-a="disok"[\s\S]*?\n  \}/.test(APP) && !/uninstall/.test(APP) && !/uninstall/.test(stampanti),
  "il telefono: «Disinstalla» solo dal foglio con la conferma; le Impostazioni del PC: nessun comando di disinstallazione");
check(tel.salute({ tolta: { quando: ora - 2 * ORA, come: "telefono" } }, "", ora, true).vita.testo.startsWith("disinstallata dal telefono ") && PA.salute({ tolta: { quando: ora - 2 * ORA, come: "telefono" } }, "", ora, true).stato.testo === "disinstallata",
  "(3.96.9) il segno esplicito che si aspettava: «disinstallata dal telefono oggi alle …», sul telefono e nelle Impostazioni");

// ------------------------------------------------------------------ 2. da dove viene: la stazione, il PC del medico
console.log("\nla stazione lo dice al PC del medico (stazione-sw.js vero)");
const ALTRO = { medico: "stazione", stazione: "medico" };
const stanze = new Map();
const stanza = (r) => { if (!stanze.has(r)) stanze.set(r, { medico: new Set(), stazione: new Set() }); return stanze.get(r); };
const avvisa = (r) => { const s = stanza(r); for (const ru of ["medico", "stazione"]) for (const w of s[ru]) setImmediate(() => w.readyState === 1 && w.onmessage?.({ data: JSON.stringify({ pari: s[ALTRO[ru]].size > 0 }) })); };
const WSdi = (chi) => class {
  constructor(url) {
    const u = new URL(url);
    Object.assign(this, { chi, r: u.searchParams.get("r"), ruolo: u.searchParams.get("ruolo"), readyState: 0, binaryType: "" });
    setImmediate(() => { if (this.readyState === 3) return; this.readyState = 1; stanza(this.r)[this.ruolo].add(this); this.onopen?.({}); avvisa(this.r); });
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
const ev = { addListener() {} };
function pc(chi, { solo = false, versione = "3.96.7", prima = "", disco = discoNuovo() } = {}) {
  const sw = swNuovo(disco, {
    chrome: () => ({
      runtime: { id: "abc", onMessage: ev, onStartup: ev, onInstalled: ev, getURL: (p) => "chrome-extension://abc/" + p, getManifest: () => ({ version: versione }), getContexts: async () => [], getPlatformInfo: async () => ({}) },
      tabs: { query: async () => [], create: async () => ({}) }, alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: ev },
      action: { onClicked: ev, setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    }),
    globali: () => ({
      WebSocket: WSdi(chi), crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, setInterval, clearInterval,
      self: solo ? { PSA_SOLO_STAZIONE: true } : {}, PSA_CASSA: new Map(), PONTE_HOST_FISSO: "", indexedDB: undefined,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), ospite: async () => ({ ok: true }),
      stampaPdf: async () => ({ ok: true, esito: "stampato", stampante: chi, copie: 1 }),
      ruotaDi: () => "auto", altaDi: () => "", STAMPA_PDF_MAX: 15e6, psaGestionale: async () => true, ponteIndirizzo: async () => "https://ripetitore.finto",
    }),
  });
  sw.codice("{ const n = Date.now; Date.now = () => n() + (globalThis.__salto || 0); }");
  if (prima) sw.codice(prima);
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "stazione-sw.js"]) sw.carica("extension/" + f);
  sw.disco = disco;
  return sw;
}
async function collega(medico, stazione, nome) {
  await stazione.ev("staCaricato");
  await stazione.ev(`chrome.storage.local.set({ "stazione.nome": ${JSON.stringify(nome)}, stampa: { etichette: "E", a4: "A" } })`);
  await stazione.ev("stzOfferta()");
  const testo = stazione.ev("`${PonteCripto.b64u(stz.offerta.pub)}.${PonteCripto.b64u(stz.offerta.s)}.${stz.offerta.scade}`");
  return medico.ev("stazioneCollega")({ sta: testo, nome });
}
const medico = pc("medico");
await medico.ev("staCaricato");
// una Stampa Infermeria aggiornata da sola ieri sera (aggiorna.js: `aggiornaUltima`), che si toglie fra 12 ore
const discoInf = discoNuovo();
discoInf.local.aggiornaUltima = { v: "3.96.7", da: "3.96.6", quando: Date.now() - 14 * ORA, auto: true };
const inf = pc("inf", { solo: true, disco: discoInf, prima: "globalThis.__fino = Date.now() + 12 * 3600e3; async function infFino() { return __fino; }" });
// un PC intero che fa da stazione, fermo a una versione vecchia (mai aggiornato da qui)
const sala = pc("sala", { versione: "3.95.4" });
const rA = await collega(medico, inf, "Infermeria"), rB = await collega(medico, sala, "Sala 2");
const att = () => medico.ev("stmAttive()");
const idA = att().find((c) => c.nome === "Infermeria")?.id, idB = att().find((c) => c.nome === "Sala 2")?.id;
check(rA.ok && rB.ok && idA && idB, "due stazioni collegate col QR, come sempre");
const cA = medico.disco.local["stazione.coppie"][idA], cB = medico.disco.local["stazione.coppie"][idB];
check(cA.ver === "3.96.7" && cA.solo === true && cA.agg && cA.agg.v === "3.96.7" && cA.agg.da === "3.96.6" && cA.agg.auto === true && Math.abs(cA.agg.quando - (Date.now() - 14 * ORA)) < 2 * MIN,
  `la Stampa Infermeria, nella risposta al saluto: la versione, l'ultimo aggiornamento (da solo, 3.96.6 → 3.96.7, 14 ore fa: in «fa»), «solo stazione» (${JSON.stringify({ ver: cA.ver, agg: cA.agg, solo: cA.solo })})`);
check(cB.ver === "3.95.4" && cB.solo === false && !cB.agg, "il PC intero: la sua versione, «non solo stazione», nessun aggiornamento detto (non si è mai aggiornato da sé)");
const tA = await medico.ev(`stmSaluteTel(${JSON.stringify(idA)})`);
check(tA.ver === "3.96.7" && tA.solo === true && tA.agg && tA.agg.fa >= 14 * ORA - 2 * MIN && tA.sentitoFa >= 0 && tA.sentitoFa < MIN && tA.finoTra > 11 * ORA,
  `per il telefono (ponteStazioniDi): tutto in «fa» e «tra», mai un'ora del PC (${JSON.stringify(tA)})`);
await giri(10);
const pub = (await medico.ev(`chrome.storage.session.get("stazione")`)).stazione;
const pA = pub && pub.tutte.find((x) => x.id === idA);
check(pA && pA.ver === "3.96.7" && pA.agg && pA.solo === true && pA.sentito > 0, "per le Impostazioni di questo PC (lo stato delle stazioni): la versione, l'aggiornamento, quando si è fatta sentire");
check(Object.keys(medico.disco.local["stazione.sentite"] || {}).length >= 1, "quando si è fatta sentire: su disco (al più ogni 5 minuti), in una chiave sua — non nella coppia (niente annuncio, niente «dove stampare» rifatti)");
const ann = (/const ANN_CHIAVI = \[([^\]]*)\]/.exec(readFileSync(join(radice, "ps-app/extension/registro-sw.js"), "utf8")) || [])[1] || "";
check(!!ann && !/sentite|STA\.sentite/.test(ann) && !medico.ev("PsaArchivio.STA_DECIDI_CHIAVI").includes("stazione.sentite"), "(e non è fra le chiavi che rifanno l'annuncio o la scelta della stampa)");

console.log("\n«disinstallata»: solo quando la stazione l'ha detto andandosene");
// il PC intero che fa da stazione: «Scollega» dalla sua pagina — non è una disinstallazione
await sala.ev("stzScollega()");
await attendi(200); await giri(20);
let tolte = await medico.ev("stmTolteTel()");
check(!att().some((c) => c.id === idB) && !tolte.length, "una stazione scollegata dalla sua pagina: via dall'elenco, e nessun «disinstallata»");
// la Stampa Infermeria che si toglie da sola (infermeria-sw.js: `stz.chiusa`, poi «Scollega»): lo dice — `tolta`
await inf.ev(`stz.chiusa = "la stazione dell'infermeria si sta togliendo (12 ore dall'installazione): qui non si stampa più"`);
await inf.ev("stzScollega()");
await attendi(200); await giri(20);
tolte = await medico.ev("stmTolteTel()");
check(!att().some((c) => c.id === idA) && tolte.length === 1 && tolte[0].nome === "Infermeria" && tolte[0].tolta.come === "tolta" && tolte[0].tolta.fa < MIN && tolte[0].ver === "3.96.7" && tolte[0].solo === true,
  `la Stampa Infermeria che si toglie da sola e lo dice: via dall'elenco, e ricordata come «tolta» (${JSON.stringify(tolte)})`);
check(/si è tolta da sola \(all'ora scelta all'installazione\)/.test(JSON.stringify(medico.ev("stm.registro"))), "il registro delle stazioni lo dice");
// un'altra Stampa Infermeria che si toglie a Chrome chiuso: il PC del medico non la sente più, e l'ora che aveva detto passa — «scaduta»
const inf2 = pc("inf2", { solo: true, prima: "globalThis.__fino = Date.now() + 12 * 3600e3; async function infFino() { return __fino; }" });
const r2 = await collega(medico, inf2, "Infermeria OBI");
check(r2.ok, "(un'altra Stampa Infermeria)");
// (Chrome chiuso là: la sua presa cade. 3.99.5: prima di dirla scaduta il PC la saluta, e il ripetitore dice che non c'è)
await inf2.ev("stz.presa.ferma()");
await attendi(100);
medico.ev("globalThis.__salto = 13 * 3600e3");
await medico.ev("stmAvvia()");
await medico.ev("Promise.all([...stm.stazioni.values()].map((x) => x.verifica))");
tolte = await medico.ev("stmTolteTel()");
const t2 = tolte.find((y) => y.nome === "Infermeria OBI");
check(t2 && t2.tolta.come === "scaduta", `passata l'ora che aveva detto, senza il segno: «scaduta», non «disinstallata» (${JSON.stringify(t2)})`);
// tenute 7 giorni, al più 6
medico.ev("globalThis.__salto = 8 * 24 * 3600e3");
tolte = await medico.ev("stmTolteTel()");
check(!tolte.length, "dopo 7 giorni non si mostrano più");
medico.ev("globalThis.__salto = 0");

// ------------------------------------------------------------------ 3. aggiorna.js: ogni aggiornamento, annotato
console.log("\naggiorna.js: la versione di prima, quando, se da solo");
{
  async function aggiornato(prev, fatto) {
    let installata = null;
    const disco = discoNuovo();
    if (fatto) disco.local.aggiorna = { ts: 0, nuova: "", puo: false, come: "", fatto, quando: Date.now() - 5 * MIN };
    const sw = swNuovo(disco, {
      chrome: () => ({
        runtime: { id: "abc", getManifest: () => ({ version: "3.96.7", content_scripts: [{ matches: ["https://x/*"] }] }), onInstalled: { addListener: (f) => { installata = f; } }, onStartup: ev, onMessage: ev },
        tabs: { query: async () => [] }, scripting: { executeScript: async () => [] },
        alarms: { get: async () => ({}), create() {}, clear: async () => true, onAlarm: ev },
      }),
      globali: () => ({ caches: { delete: async () => true }, ospite: async () => ({ ok: true }), corto: (s) => String(s), b64: () => "", SA4: "https://x", self: {}, performance: { now: () => 0 }, fetch: async () => { throw new Error("niente rete"); } }),
    });
    sw.carica("extension/aggiorna.js");
    installata({ reason: "update", previousVersion: prev });
    await giri(20);
    return disco.local.aggiornaUltima || null;
  }
  let u = await aggiornato("3.96.6", "3.96.7");
  check(u && u.v === "3.96.7" && u.da === "3.96.6" && u.auto === true && Date.now() - u.quando >= 5 * MIN - 1000, `aggiornata da sola: ${JSON.stringify(u)}`);
  u = await aggiornato("3.96.4", "");
  check(u && u.v === "3.96.7" && u.da === "3.96.4" && u.auto === false, `aggiornata a mano (lo zip, installa.cmd): ${JSON.stringify(u)}`);
  u = await aggiornato("3.96.7", "");
  check(u === null, "«Ricarica» in chrome://extensions (la stessa versione): niente");
}

console.log(`\nsalute-dispositivi: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
