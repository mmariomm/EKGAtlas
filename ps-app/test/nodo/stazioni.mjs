#!/usr/bin/env node
/*
 * Più stazioni di stampa per un PC del medico (stazione-sw.js, fino a quattro). Il service worker VERO tre
 * volte — il PC del medico, una Stampa Infermeria (solo stazione: dice quando si toglie, `fino`) e un altro PC
 * con PS Assist intera che fa da stazione (non si toglie mai) — su un ripetitore finto in memoria (le stanze e i
 * ruoli, niente in chiaro da guardare), collegati col QR come sempre. Le due cose che non devono succedere: un
 * foglio alla stazione sbagliata, un foglio stampato due volte. E: la coppia di prima (una sola) che entra
 * nell'elenco senza ricollegare; un telefono di prima con due stazioni (niente stampato); la stazione che si è
 * tolta da sola (`fino`); «Rinomina»; «Dimentica» dal telefono (3.96.8: ponte-sw.js, `stazioneScollega` — la strada di
 * «Scollega»); con una stazione, al telefono le stesse parole di prima. (npm run test:nodo)
 */
import { webcrypto } from "node:crypto";
import { discoNuovo, swNuovo, leggi, giri } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- il ripetitore finto: una stanza, due ruoli (medico ↔ stazione); `pari` a tutti e due; «spegni» un PC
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
// (un PC che si spegne: le sue prese cadono e non rientrano; si riaccende)
const spegni = (chi) => { spenti.add(chi); for (const [r, s] of stanze) for (const ru of ["medico", "stazione"]) for (const w of [...s[ru]]) if (w.chi === chi) { w.close(); w.onclose?.({ code: 1006 }); } };
const accendi = (chi) => spenti.delete(chi);

const ev = { addListener() {} };
function pc(chi, { solo = false, gestionale = true, disco = discoNuovo(), cassa = new Map(), prima = "" } = {}) {
  const stampati = [];
  const sw = swNuovo(disco, {
    chrome: () => ({
      runtime: { id: "abc", onMessage: ev, onStartup: ev, onInstalled: ev, getURL: (p) => "chrome-extension://abc/" + p, getManifest: () => ({ version: "3.92.0" }), getContexts: async () => [], getPlatformInfo: async () => ({}) },
      tabs: { query: async () => [], create: async () => ({}) }, alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: ev },
      action: { onClicked: ev, setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    }),
    globali: () => ({
      WebSocket: WSdi(chi), crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, setInterval, clearInterval,
      self: solo ? { PSA_SOLO_STAZIONE: true } : {}, PSA_CASSA: cassa, PONTE_HOST_FISSO: "", indexedDB: undefined,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), ospite: async () => ({ ok: true }),
      stampaPdf: async (tipo, pdf) => { stampati.push({ tipo, pdf }); return { ok: true, esito: "stampato", stampante: chi + "-" + tipo, copie: 1 }; },
      ruotaDi: () => "auto", altaDi: () => "", STAMPA_PDF_MAX: 15e6, psaGestionale: async () => gestionale, ponteIndirizzo: async () => "https://ripetitore.finto",
    }),
  });
  // (l'orologio di questo PC, che si può far correre: __salto)
  sw.codice("{ const n = Date.now; Date.now = () => n() + (globalThis.__salto || 0); }");
  if (prima) sw.codice(prima);
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "stazione-sw.js"]) sw.carica("extension/" + f);
  sw.stampati = stampati;
  return sw;
}
const PDF = btoa("%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n%%EOF\n");
async function collega(medico, stazione, nome) {
  await stazione.ev("staCaricato");
  if (nome) await stazione.ev(`chrome.storage.local.set({ "stazione.nome": ${JSON.stringify(nome)} })`);
  await stazione.ev(`chrome.storage.local.set({ stampa: { etichette: "E", a4: "A" } })`);
  await stazione.ev("stzOfferta()");
  const testo = stazione.ev("`${PonteCripto.b64u(stz.offerta.pub)}.${PonteCripto.b64u(stz.offerta.s)}.${stz.offerta.scade}`");
  return medico.ev("stazioneCollega")({ sta: testo, nome: nome || "" });
}
const attive = (m) => m.ev("stmAttive()");

const medico = pc("medico");
await medico.ev("staCaricato");
// una Stampa Infermeria: si toglie fra 12 ore, e lo dice
const inf = pc("inf", { solo: true, prima: "globalThis.__fino = Date.now() + 12 * 3600e3; async function infFino() { return __fino; }" });
// un altro PC con PS Assist intera, che fa anche da stazione (il suo nome: quello della sua pagina iPhone)
const sala = pc("sala", { prima: "" });
await sala.ev(`chrome.storage.local.set({ "ponte.nomePc": "PC Sala 2" })`);

console.log("\ndue stazioni collegate al PC del medico, col QR come sempre");
// il medico stampava già in Infermeria: aggiungere la seconda non cambia la sua scelta
const rA = await collega(medico, inf, "Infermeria");
const idA = attive(medico)[0]?.id;
await medico.ev(`chrome.storage.local.set({ stampa: { dove: "stazione", doveSta: ${JSON.stringify(idA)} } })`);
const rB = await collega(medico, sala, "");
const l = attive(medico), idB = l[1]?.id;
check(rA.ok && rB.ok && l.length === 2 && idA && idB && idA !== idB, `collegate tutte e due, ognuna col suo numero (${JSON.stringify([rA, rB].map((r) => r.ok || r.errore))})`);
check(l[1].etichetta === "PC Sala 2", `un PC con PS Assist intera, come stazione, si chiama come quel PC: «${l[1].etichetta}»`);
const stampa = (await medico.ev(`chrome.storage.local.get("stampa")`)).stampa;
check(stampa.dove === "stazione" && stampa.doveSta === idA, "aggiungere una stazione non cambia dove stampa il medico: resta Infermeria");
check(typeof medico.ev(`stmDi(${JSON.stringify(idA)}).coppia.fino`) === "number" && medico.ev(`stmDi(${JSON.stringify(idB)}).coppia.fino`) === undefined,
  "la Stampa Infermeria ha detto quando si toglie (`fino`); il PC intero no");

console.log("\nun foglio va alla SUA stazione, una volta");
let r = await medico.ev("stazioneStampa")("a4", PDF, 1, "ordine1-0aaaa", idB, "PC Sala 2");
check(r.ok && r.esito === "stampato" && sala.stampati.length === 1 && inf.stampati.length === 0, `il foglio per «PC Sala 2» esce lì, e niente in Infermeria (${r.esito}: ${r.why || r.stampante})`);
r = await medico.ev("stazioneStampa")("a4", PDF, 1, "ordine1-0aaaa", idB, "PC Sala 2");
check(r.ok && sala.stampati.length === 1, "lo stesso foglio rimandato (lo stesso numero): com'è andata, e niente seconda stampa");
r = await medico.ev("stazioneStampa")("a4", PDF, 1, "ordine2-0aaaa", idA, "Infermeria");
check(r.ok && inf.stampati.length === 1 && sala.stampati.length === 1, "il foglio per Infermeria esce in Infermeria, e solo lì");
r = await medico.ev("stazioneStampa")("a4", PDF, 1, "ordine3-0aaaa", "", "");
const r2 = await medico.ev("stazioneStampa")("a4", PDF, 1, "ordine4-0aaaa", "ZZZZZZZZZZZZ", "Infermeria OBI");
check(!r.ok && r.nonRisponde && !r2.ok && /Infermeria OBI non è più collegata/.test(r2.why) && inf.stampati.length === 1 && sala.stampati.length === 1,
  `un foglio senza il numero della stazione, o col numero di una che non c'è: «non è più collegata», niente stampato da nessuna parte (${r2.why})`);

console.log("\nuna stazione che tace: «non risponde» in pochi secondi, mai un'altra al suo posto");
spegni("sala");
await attendi(50);
medico.ev("STA_ATTESA.saluto = 1500");
const t0 = Date.now();
r = await medico.ev("stazioneStampa")("a4", PDF, 1, "ordine5-0aaaa", idB, "PC Sala 2");
check(!r.ok && r.nonRisponde && Date.now() - t0 < 6000 && inf.stampati.length === 1, `il PC Sala 2 spento: «${r.why}» in ${Date.now() - t0} ms, e niente in Infermeria`);
check(await medico.ev("stazioneSonda")(idB) === false && await medico.ev("stazioneSonda")(idA) === true, "la prova quando l'ordine nasce, per stazione: PC Sala 2 tace, Infermeria c'è");
__salto(medico, 13 * 3600e3);
await medico.ev("stmAvvia()");
check(attive(medico).some((c) => c.id === idB), "il PC Sala 2 spento, anche il giorno dopo: resta collegato (non si toglie da sé), «non risponde»");
console.log("\nl'ora di togliersi che il PC tiene è vecchia (l'installazione rilanciata là con «resta installata»): prima la saluta (3.99.5)");
{
  const c = () => medico.ev(`stmDi(${JSON.stringify(idA)}).coppia`);
  const attesa = () => medico.ev("Promise.all([...stm.stazioni.values()].map((x) => x.verifica))");
  await attesa();
  check(attive(medico).some((x) => x.id === idA) && !(await medico.ev("stmTolte()")).length, "passata l'ora che aveva detto, ma Infermeria risponde al saluto: resta, niente «scaduta»");
  // là resta installata: qui lo si sa quando rientra, senza un foglio né la mappa
  spegni("inf"); await attendi(50);
  inf.ev("__fino = Infinity");
  accendi("inf"); await inf.ev("stz.presa.tieni(staUrl(stz.host, stz.chiavi.stanza, 'stazione', stz.entra), null, 'ora')");
  for (let i = 0; i < 40 && c().tieni !== true; i++) await attendi(100);
  check(c().tieni === true && !Number.isFinite(c().fino), "rientrata: il PC la saluta subito, e impara «resta installata» — l'ora vecchia non vale più");
  // sentita DOPO quell'ora, e adesso muta: mai cancellata per una scadenza smentita
  const fino = medico.ev("Date.now()") - 3600e3;
  spegni("inf"); await attendi(50);
  await medico.ev(`stmSalva(stmDi(${JSON.stringify(idA)}), { fino: ${fino}, tieni: false })`);
  medico.ev(`stmSentiteMem = { ...stmSentiteMem, ${JSON.stringify(idA)}: ${fino + 1800e3} }; stmDi(${JSON.stringify(idA)}).sentito = 0;`);
  await medico.ev("stmAvvia()"); await attesa();
  check(attive(medico).some((x) => x.id === idA), "si è fatta sentire dopo l'ora che aveva detto, e adesso tace: resta collegata («non risponde»), non «scaduta»");
  // questo PC non arriva al ripetitore: non si sa, e non si cancella
  medico.ev(`stmSentiteMem = { ...stmSentiteMem, ${JSON.stringify(idA)}: ${fino - 1800e3} }`);
  await medico.ev(`stmSalva(stmDi(${JSON.stringify(idA)}), { fino: ${fino}, tieni: false })`);
  spegni("medico"); await attendi(50);
  await medico.ev("stmAvvia()"); await attesa();
  check(!!medico.ev(`stmDi(${JSON.stringify(idA)})`) && !(await medico.ev("stmTolte()")).length, "senza rete su questo PC: non si dice scaduta, si riprova");
  accendi("medico");
  for (const x of ["stmDi(" + JSON.stringify(idA) + ")", "stmDi(" + JSON.stringify(idB) + ")"]) await medico.ev(`${x}.presa.tieni(stmUrl(${x}), null, "ora")`);
  await attendi(300);
  await medico.ev("stmAvvia()"); await attesa();
}
accendi("sala");

console.log("\nla Stampa Infermeria si è tolta da sola (`fino`), senza poterlo dire al PC");
const avv = (await medico.ev(`chrome.storage.local.get("stazione.avviso")`))["stazione.avviso"];
check(!attive(medico).some((c) => c.id === idA) && avv && /Infermeria si è tolta da sola: ora si stampa su questo PC/.test(avv.testo),
  `passata la sua ora (e il margine), muta e mai più sentita: il ripetitore dice che non c'è — via dall'elenco, e — era quella scelta — una riga lo dice («${avv && avv.testo}»)`);
r = await medico.ev("stazioneStampa")("etichette", PDF, 1, "ordine6-0aaaa", idA, "Infermeria");
check(!r.ok && r.nonRisponde && /non è più collegata/.test(r.why) && inf.stampati.length === 1, "un ordine nato per lei prima: «non è più collegata» → Stampa qui; niente altrove");
__salto(medico, 0);

console.log("\n«Rinomina» (solo su questo PC)");
r = await medico.ev("stazioneRinomina")(idB, "  Sala   rossa ");
check(r.ok && attive(medico).find((c) => c.id === idB).etichetta === "Sala rossa", "rinominata: «Sala rossa» dappertutto da questa parte");
r = await medico.ev("stazioneRinomina")("ZZZZZZZZZZZZ", "x");
check(!r.ok, "una stazione che non è collegata qui: no");
await sala.ev(`chrome.storage.local.set({ "stazione.nome": "Sala 2 bis" })`);
// (riaccesa: le sue prese rientrano da sé, coi loro tentativi — un saluto nuovo, finché risponde)
for (let i = 0; i < 20; i++) {
  medico.ev(`stmFineSessione(stmDi(${JSON.stringify(idB)}))`);
  if (await medico.ev(`stmSessione(stmDi(${JSON.stringify(idB)}))`)) break;
  await attendi(500);
}
const cB = attive(medico).find((c) => c.id === idB);
check(cB.nome === "Sala 2 bis" && cB.etichetta === "Sala rossa", "la stazione cambia il suo nome: sotto si aggiorna, il nome del medico resta");
await medico.ev("stazioneRinomina")(idB, "");
check(attive(medico).find((c) => c.id === idB).etichetta === "Sala 2 bis", "vuoto: torna il suo");

console.log("\ndue col nome uguale; quattro al più");
const inf2 = pc("inf2", { solo: true }), inf3 = pc("inf3", { solo: true }), inf4 = pc("inf4", { solo: true }), inf5 = pc("inf5", { solo: true });
const r3 = await collega(medico, inf2, "Infermeria"), r4 = await collega(medico, inf3, "Infermeria");
const nomi = attive(medico).map((c) => c.etichetta);
check(r3.ok && r4.ok && r4.dati.stessoNome && nomi.filter((n) => /^Infermeria \d{3}$/.test(n)).length === 2, `due «Infermeria»: con le ultime tre cifre del codice (${nomi.join(" · ")})`);
await collega(medico, inf4, "OBI");
r = await collega(medico, inf5, "Quinta");
check(attive(medico).length === 4 && !r.ok && /già 4 stazioni/.test(r.errore), `la quinta: «${r.errore}»`);
r = await medico.ev("stmScollegaDa")({ id: attive(medico)[0].id });
check(r.ok && attive(medico).length === 3, "«Scollega» di una riga: solo quella");

console.log("\n«Dimentica» dal telefono (3.96.8, ⋯ → Dispositivi): la strada di «Scollega» nelle Impostazioni");
{
  // la funzione vera di ponte-sw.js (il comando `stazioneScollega`), sul PC del medico vero: le sue stazioni, il suo stmScollega
  const src = leggi("extension/ponte-sw.js");
  const i = src.indexOf("// (3.96.8) «Dimentica» una stazione di stampa dal telefono"), j = src.indexOf("// (3.96.7) L'ultimo aggiornamento di questo PC", i);
  const note = [];
  const dimentica = new Function("PsaArchivio", "stmScollega", "corto", "ponteNota", "ponteScriviStato", src.slice(i, j) + "\nreturn ponteStazioneScollega;")(
    medico.ev("PsaArchivio"), medico.ev("stmScollega"), (x, n = 160) => String(x == null ? "" : x).slice(0, n), (t) => note.push(t), async () => {});
  check(/if \(d\.cmd === "stazioneScollega" && typeof stmScollega === "function"\) return await ponteStazioneScollega\(d\);/.test(src)
    && !/"stazioneScollega"/.test(src.slice(src.indexOf("const PONTE_LETTURA"), src.indexOf("const ponteSolaLettura"))),
    "sul PC: il comando c'è, nella sessione del telefono (una scrittura: sulla build di sola lettura no)");
  const pubblico = async () => ((await medico.ev(`chrome.storage.session.get("stazione")`)).stazione || {}).tutte || [];
  let l = attive(medico);
  const [x1, x2] = l;
  let r = await dimentica({ sta: x2.id, nome: x2.etichetta });
  await giri(); await attendi(30);
  l = attive(medico);
  check(r.ok && r.dati.nome === x2.etichetta && !l.some((c) => c.id === x2.id) && l.length === 2 && medico.ev(`(() => { const x = stmDi(${JSON.stringify(x2.id)}); return !x || !!x.coppia.revoca; })()`),
    `col suo numero: scollegata come da «Scollega» (la chiave non vale più; la stazione accesa lo sa subito, e la coppia se ne va), le altre restano (${l.map((c) => c.etichetta).join(" · ")})`);
  check(!(await pubblico()).some((c) => c.id === x2.id) && (await pubblico()).length === 2, "…e nelle Impostazioni del PC (Stazione di stampa) non c'è più");
  check(note.some((t) => t === `iPhone · stazione di stampa dimenticata: ${x2.etichetta}`), "nel Registro del PC: «iPhone · stazione di stampa dimenticata: …»");
  r = await dimentica({ sta: x2.id, nome: x2.etichetta });
  check(!r.ok && /non è più collegata/.test(r.errore), "una seconda volta (o una stazione che non c'è): no, e lo dice");
  r = await dimentica({ nome: x1.etichetta });
  check(!r.ok && attive(medico).length === 2, "senza numero con due stazioni (un telefono con l'elenco di prima): no — mai una a caso");
  r = await dimentica({ sta: "../x", nome: x1.etichetta });
  check(!r.ok && attive(medico).length === 2, "un numero storto: no");
  await medico.ev("stmScollegaDa")({ id: attive(medico)[1].id });
  const sola = attive(medico)[0];
  r = await dimentica({ nome: "Un'altra" });
  check(!r.ok && attive(medico).length === 1, "con una sola, senza numero: solo se ha il nome che il telefono ha mostrato (qui un altro: no)");
  r = await dimentica({ nome: sola.etichetta });
  check(r.ok && attive(medico).length === 0 && !(await pubblico()).length, `…col suo nome («${sola.etichetta}»): scollegata, e nessuna stazione resta`);
}

console.log("\nla coppia di prima (una stazione sola): nell'elenco, senza ricollegare");
{
  const disco = discoNuovo(), cassa = new Map();
  const k = await webcrypto.subtle.importKey("raw", webcrypto.getRandomValues(new Uint8Array(32)), { name: "HKDF" }, false, ["deriveBits"]);
  cassa.set("stazione.coppia", { id: "VECCHIA00001", k });
  disco.local["stazione.coppia"] = { id: "VECCHIA00001", nome: "Infermeria", dal: 1, via: "telefono", codice: "123 456" };
  disco.local.stampa = { etichette: "E", a4: "A", dove: "stazione" };
  const v = pc("vecchio", { disco, cassa });
  await v.ev("staCaricato");
  const c = disco.local["stazione.coppie"] && disco.local["stazione.coppie"].VECCHIA00001;
  check(c && c.cassa === "stazione.coppia" && c.presa === "medico" && !("alias" in c) && disco.local.stampa.doveSta === "VECCHIA00001" && !!disco.local["stazione.coppia"],
    "la stessa coppia, la stessa chiave (resta dov'era), nessun nome del medico; «Stampa su: Infermeria» è lei; la chiave di prima resta per chi torna indietro");
  // quella stazione se n'è andata prima di saper dire `fino`: un tocco, e non tiene un posto
  r = await v.ev("stmScollegaDa")({ id: "VECCHIA00001" });
  check(r.ok && v.ev("stmAttive()").length === 0, "se n'è andata senza dirlo (prima di `fino`): «Scollega», un tocco, e non è più fra le quattro");
}

console.log("\nil telefono: quale stazione (ponte-sw.js, ponteVerso); con una, le stesse parole");
{
  const src = leggi("extension/ponte-sw.js");
  const da = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); return src.slice(i, j); };
  const ver = (lista) => new Function("PsaArchivio", da("const PONTE_PIU_STAZIONI", "// L'ordine.") + "\nreturn ponteVerso;")({ stazioniLeggi: async () => lista });
  const due = [{ id: "AAAAAAAAAAAA" }, { id: "BBBBBBBBBBBB" }];
  let a = { dest: "stazione" };
  const no = await ver(due)(a);
  check(/Più stazioni sul PC/.test(no) && !a.sta, `un telefono di prima («stazione», senza quale) con due stazioni: «${no}» — niente stampato`);
  a = { dest: "stazione" };
  check(await ver(due.slice(0, 1))(a) === "" && a.sta === "AAAAAAAAAAAA", "…con una sola: è lei");
  a = { dest: "stazione", sta: "BBBBBBBBBBBB" };
  check(await ver(due)(a) === "" && a.sta === "BBBBBBBBBBBB", "un telefono nuovo dice quale: quella");
  // quello che il telefono legge del PC (`stampa` del catalogo): con una stazione, com'era alla 493bf12
  const dove = new Function("PsaArchivio", "PONTE_K", "chrome", "stampaScelte", "corto", "staDecidiOra",
    da("async function ponteStampaDove()", "// Dove stampano i fogli di un comando") + "\nreturn ponteStampaDove;");
  // (la regola vera, PsaArchivio.staDecidi di archivio.js, su una stazione sola scelta «di prima», senza il numero)
  const A = swNuovo(discoNuovo()).carica("extension/archivio.js").ev("PsaArchivio");
  const o = { stampa: { dove: "stazione" }, "stazione.coppie": { AAAAAAAAAAAA: { id: "AAAAAAAAAAAA", nome: "Infermeria", codice: "123 456", dal: 1 } } };
  const chromeF = { storage: { local: { get: async () => structuredClone(o) }, session: { get: async () => ({}) } } };
  const bg = leggi("extension/bg.js"), i = bg.indexOf("async function staDecidiOra()");   // (quella vera, di bg.js)
  const staDecidiOra = new Function("PsaArchivio", "chrome", bg.slice(i, bg.indexOf("// …e la pubblica, decisa", i)) + "\nreturn staDecidiOra;")(A, chromeF);
  const f = dove(A, A.CHIAVE, chromeF, async () => ({}), (s, n) => String(s).slice(0, n), staDecidiOra);
  check(JSON.stringify(await f()) === JSON.stringify({ stazione: "Infermeria", dove: "stazione", auto: true, anag: true }),
    `con una stazione il telefono legge quello di prima: ${JSON.stringify(await f())}`);
}

console.log("\nla stampantina del pannello: dice sempre dove, e un tocco apre la scelta (42-panel-classe.js)");
{
  const src = leggi("src/core/42-panel-classe.js");
  const i = src.indexOf("    // La stazione di stampa (le stampanti dell'infermeria, su un altro PC"), j = src.indexOf("    // Le scelte stanno nella memoria", i);
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  let disco = {};
  const chrome = { storage: { local: { get: async () => structuredClone(disco), set: async (o) => { Object.assign(disco, structuredClone(o)); } } } };
  const Classe = new Function("esc", "ICO", "hasExt", "chrome", `return class { ${src.slice(i, j)} };`)(esc, { stampante: "🖨" }, () => true, chrome);
  const testo = (h) => h.replace(/<[^>]+>/g, "|").split("|").filter(Boolean).join("");
  // (la scelta come la pubblica il service worker: PsaArchivio.staDecidi, la regola sola, sulle stesse stazioni)
  const A = swNuovo(discoNuovo()).carica("extension/archivio.js").ev("PsaArchivio");
  const pan = (s, sta) => {
    const l = (sta && sta.tutte) || [], ora = Math.min(Date.now(), ...l.map((c) => (Number.isFinite(c.fino) ? c.fino - 3600e3 : Infinity)));
    const o = { stampa: s, "stazione.coppie": Object.fromEntries(l.map((c, k) => [c.id, { id: c.id, nome: c.nome, ...(c.etichetta !== c.nome ? { alias: c.etichetta } : {}), ...(Number.isFinite(c.fino) ? { fino: c.fino } : {}), dal: k }])) };
    const p = new Classe();
    p.stampaAuto = { s, esito: null, scelta: A.staDecidi(o, { presenti: Object.fromEntries(l.map((c) => [c.id, !!c.presente])), ora }) };
    return p;
  };
  const una = (alias) => ({ nome: alias || "Infermeria", presente: true, tutte: [{ id: "AAAAAAAAAAAA", nome: "Infermeria", etichetta: alias || "Infermeria", presente: true, fino: new Date(2026, 0, 1, 20, 15).getTime() }] });
  let p = pan({ etichette: "Z", a4: "A", dove: "qui" }, null);
  check(testo(p.chipStampa()) === "🖨Questo PC · locale", `nessuna stazione: «${testo(p.chipStampa())}»`);
  p.staPop = true;
  check(/data-stsc="qui" class="on"><b>✓ Questo PC · locale/.test(p.chipStampa()) && /Per aggiungere una stazione/.test(p.chipStampa()), "…un tocco: la scelta con una voce sola, spuntata, e come aggiungere una stazione");
  p = pan({ etichette: "Z", a4: "A", dove: "stazione", doveSta: "AAAAAAAAAAAA" }, una(""));
  check(testo(p.chipStampa()) === "🖨Infermeria", "una stazione scelta: «🖨 Infermeria»");
  check(testo(pan({ dove: "stazione", doveSta: "AAAAAAAAAAAA" }, una("Infermeria OBI")).chipStampa()) === "🖨Infermeria OBI", "rinominata sul PC: «🖨 Infermeria OBI»");
  p.staPop = true;
  const v = [...p.chipStampa().matchAll(/data-stsc="(\w+)"[^>]*><b>([^<]*)<\/b>(?:<small>([^<]*)<\/small>)?/g)].map((m) => [m[1], m[2], m[3] || ""]);
  check(v.length === 2 && v[0][0] === "qui" && v[0][1] === "Questo PC · locale" && v[1][0] === "AAAAAAAAAAAA" && v[1][1] === "✓ Infermeria" && v[1][2] === "risponde · si toglie alle 20:15",
    `la scelta: prima «Questo PC · locale», poi la stazione com'è, quella di adesso spuntata (${JSON.stringify(v)})`);
  disco = { stampa: { etichette: "Z", a4: "A", ruota: "no", dove: "stazione", doveSta: "AAAAAAAAAAAA" }, altro: 1 };
  await p.staScegli("qui");
  check(JSON.stringify(disco) === JSON.stringify({ stampa: { etichette: "Z", a4: "A", ruota: "no", dove: "qui" }, altro: 1 }), "un tocco su «Questo PC · locale»: si ricorda quello, e nient'altro cambia");
  await p.staScegli("AAAAAAAAAAAA");
  check(disco.stampa.dove === "stazione" && disco.stampa.doveSta === "AAAAAAAAAAAA" && disco.stampa.etichette === "Z", "un tocco sulla stazione: il suo numero (doveSta)");
}

console.log("\nla Ristampa per una stazione che il service worker non prende: niente qui (70-stampa.js, avviaStampa)");
{
  const src = leggi("src/core/70-stampa.js");
  const i = src.indexOf("  async function avviaStampa("), j = src.indexOf("  function openPrintWizard(", i);
  const chiesti = [], dialoghi = [], strisce = [];
  // il service worker dice di no (si aggiorna, la scheda dei PDF non si apre, la pagina del paziente non c'è): `no`
  const ask = async (m) => { chiesti.push(m); return { ok: false, no: true }; };
  const chrome = { storage: { local: { get: async () => ({ stampa: { etichette: "E", a4: "A", dove: "stazione", doveSta: "BBBBBBBBBBBB" } }) }, session: { get: async () => ({ stazione: { nome: "Sala" } }) } } };
  const avvia = new Function("hasExt", "chrome", "extPersa", "ask", "urlPaziente", "tuttiPazienti", "confermati", "now", "stampaAutomatica", "openPrintWizard",
    `${src.slice(i, j)}\nreturn avviaStampa;`)(() => true, chrome, () => false, ask, () => "https://gestionale/x?EPISODIO_ID=1", () => [], () => "", () => "00:00",
    async () => ({ etichette: "E", a4: "A" }), (jobs) => { dialoghi.push(jobs); });
  const panel = { log() {}, render() {}, segnala: (s) => strisce.push(s), avvisoVisto: () => ({}) };
  await avvia([{ name: "Etichette", printer: "etichettatrice", url: "https://gestionale/e" }], { dest: "stazione", sta: "BBBBBBBBBBBB", destNome: "Sala", tag: "Stampa", panel });
  check(chiesti.length >= 1 && chiesti.every((m) => m.job.dest === "stazione" && m.job.sta === "BBBBBBBBBBBB") && !dialoghi.length && strisce.some((s) => s && s.tono === "warn"),
    `rifiutata: niente alla stampa automatica di qui, niente dialogo, e la striscia lo dice (${JSON.stringify(chiesti.map((m) => m.job.dest))}, dialoghi ${dialoghi.length})`);
}

console.log("\nsulla stazione una scrittura che fallisce DOPO la stampa: com'è andata resta quella, e rimandato non ristampa");
{
  const m = pc("medicoW"), st = pc("staW", { solo: true });
  await m.ev("staCaricato");
  const rr = await collega(m, st, "Guasta");
  const id = m.ev("stmAttive()")[0]?.id;
  // stampato, poi la memoria della stazione non scrive più (né «fatto», né «Ultimi fogli»)
  st.ev(`{ const p = stampaPdf, s = chrome.storage.local.set; globalThis.__rotta = false; globalThis.__set = s;
    chrome.storage.local.set = (o) => (globalThis.__rotta ? Promise.reject(new Error("piena")) : s.call(chrome.storage.local, o));
    stampaPdf = async (...a) => { const r = await p(...a); globalThis.__rotta = true; return r; }; }`);
  let x = await m.ev("stazioneStampa")("a4", PDF, 1, "guasto1-0aaaa", id, "Guasta");
  check(rr.ok && x.ok && x.esito === "stampato" && st.stampati.length === 1, `stampato e detto «stampato», anche se dopo non si scrive (${x.esito}: ${x.why || x.stampante})`);
  st.ev("globalThis.__rotta = false");
  x = await m.ev("stazioneStampa")("a4", PDF, 1, "guasto1-0aaaa", id, "Guasta");
  check(x.esito === "sconosciuto" && st.stampati.length === 1, `rimandato lo stesso foglio: «${x.esito}», niente seconda stampa`);
}

console.log("\nla stessa stampa due volte (un doppio clic) è una sola — solo verso lo stesso posto (bg.js, ordineFogli)");
{
  const src = leggi("extension/bg.js");
  const i = src.indexOf("    const firma = (xs) =>"), j = src.indexOf("    if (stessi) return", i);
  const stessiDi = new Function("l", "jobs", "dove", "soloBracciale", "braccialeUrl", `${src.slice(i, j)}\nreturn stessi;`);
  const jobs = [{ url: "https://gestionale/e1" }, { url: "https://gestionale/a1" }];
  const inA = { id: "ristA", stato: "stampo", stampa: { jobs }, dest: "stazione", destSta: "AAAAAAAAAAAA", destNome: "Infermeria" };
  const di = (dove) => stessiDi([inA], jobs, dove, () => false, () => false);
  check(di({ dest: "stazione", destSta: "AAAAAAAAAAAA" }) === inA, "gli stessi fogli verso la stessa stazione: una stampa sola");
  check(!di({ dest: "stazione", destSta: "BBBBBBBBBBBB" }) && !di({ dest: "qui" }), "verso un'altra stazione, o qui: un'altra stampa, dove l'ha mandata il medico");
}

function __salto(sw, ms) { sw.ev(`globalThis.__salto = ${ms}`); }
await giri(5);
console.log(`\n${ko ? "STAZIONI: " + ko + " NON VANNO" : "STAZIONI: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
