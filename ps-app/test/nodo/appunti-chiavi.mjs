#!/usr/bin/env node
/*
 * La chiave dei pin «Da rivedere» fra il telefono e i PC, sui pezzi VERI:
 *   - il PC: extension/appunti-sw.js (con ponte-cripto.js e cassa.js) in una vm, sul chrome finto;
 *   - il telefono: public/ponte/app.js (appuntiTenuta, appuntiTieni, appuntiAvvia, appuntiLeggi, letti dal file);
 *   - il ripetitore: la logica vera degli appunti (worker/ponte-logica.js, Appunti), in memoria.
 * 1. Due chiavi diverse (un telefono nuovo associato prima a un PC senza chiave): niente sostituita a occhi chiusi —
 *    vince la copia con i pin, o si uniscono; senza ripetitore non cambia niente.
 * Pin inventati, nessuna rete. (npm run test:nodo)
 */
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { discoNuovo, swNuovo } from "./chrome-finto.mjs";
import { Appunti, leggiAppunti, appuntiNuovo } from "../../../worker/ponte-logica.js";

const qui = dirname(fileURLToPath(import.meta.url));
let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const pezzo = (src, da, a, nome) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${nome}: non trovato (${da.trim().slice(0, 40)}…)`);
  return src.slice(i, j);
};
await import(join(qui, "../../../public/ponte/cripto.js"));
const P = globalThis.PonteCripto;
const b64 = (u) => P.b64u(u);

// ------------------------------------------------------------------ il ripetitore (la logica vera, in memoria)
function ripetitore() {
  const ids = new Map();
  const rel = { giu: false, ids, richieste: [] };
  rel.posta = (testo) => {
    const m = leggiAppunti(testo);
    rel.richieste.push(m && { id: m.id, op: m.op });
    if (!m) return { stato: 400, corpo: "{}" };
    if (!ids.has(m.id)) ids.set(m.id, { tiene: new Map(), conti: new Map() });
    const x = ids.get(m.id);
    const ap = new Appunti({ leggi: (k) => x.tiene.get(k) ?? null, scrivi: (k, v) => x.tiene.set(k, v), svuota: () => x.tiene.clear(), conti: x.conti });
    // (davanti: la prova della stanza per un id nuovo — qui basta che ci sia; ponte-sicurezza la prova davvero)
    const r = ap.richiesta(m, Date.now(), appuntiNuovo(m) && !!m.stanza);
    if (!x.tiene.size) ids.delete(m.id);
    return r;
  };
  rel.fetch = async (url, o) => {
    if (rel.giu) throw new TypeError("Failed to fetch");
    const r = rel.posta(o.body);
    // (un millisecondo dopo: due richieste uguali nello stesso millisecondo hanno la stessa prova — «già vista»)
    await new Promise((ok) => setTimeout(ok, 2));
    return { status: r.stato, json: async () => JSON.parse(r.corpo) };
  };
  rel.c = async (raw) => P.appuntiChiavi(raw);
  rel.ha = (c) => ids.has(c.id);
  return rel;
}
const entra = () => ({ pc: b64(P.casuale(32)), tel: b64(P.casuale(32)) });
const stanza = () => ({ r: Buffer.from(P.casuale(16)).toString("hex"), entra: [b64(P.casuale(32))] });
// i pin scritti lassù da qualcuno con quella chiave (come il telefono o un altro PC)
const scrivi = (rel, c, pin) => P.appuntiFai(c, (b) => rel.fetch("", { body: b }).then(async (r) => ({ stato: r.status, json: await r.json() })),
  (d) => ({ ...d, pin: { ...d.pin, ...pin } }), stanza());
const leggiLassu = (rel, c) => P.appuntiFai(c, (b) => rel.fetch("", { body: b }).then(async (r) => ({ stato: r.status, json: await r.json() })));
const pinFinto = (cognome, mod, nota = "") => ({ cognome, nome: "ANNA", paziente: cognome + " ANNA", cf: "", nascita: "", nato: "", ep: "", url: "", nota, quando: mod, mod });

// ------------------------------------------------------------------ il PC
// (tutto di un medico solo: è lui nel gestionale e nell'associazione — i pin d'altri: appunti-operatore.mjs)
const MEDICO = "ROSSI MARIO";
const discoDelMedico = () => { const d = discoNuovo(); d.session["ponte.operatore"] = { nome: MEDICO, ts: Date.now() }; return d; };
function pc(rel) {
  const note = [];
  const sw = swNuovo(discoNuovo(), {
    chrome: () => ({ runtime: { onMessage: { addListener() {} } } }),
    globali: () => ({
      crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, AbortSignal, PSA_CASSA: new Map(), fetch: rel.fetch,
      pt: { coppia: { id: "c1", operatore: MEDICO }, entra: entra() }, ponteStanza: () => "ab".repeat(16), ponteIndirizzo: async () => "https://ripetitore.finto",
      ponteSuScheda: async () => null, ponteNota: (t) => note.push(t), ponteScriviStato: async () => {}, sulGestionale: () => false,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), ponteOperatoreOra: async () => MEDICO, ponteChi: (n) => String(n || "").trim().toUpperCase(),
    }),
  });
  for (const f of ["ponte-cripto.js", "cassa.js", "appunti-sw.js"]) sw.carica("extension/" + f);
  return pcComune(sw, note);
}
// il PC con il ponte vero (ponte-sw.js) davanti: «Nuovo QR» e «Revoca» come dalla pagina ⋯ → iPhone
function pcPonte(rel) {
  const note = [];
  class PresaFinta { constructor() { this.readyState = 3; } send() {} close() {} addEventListener() {} }
  const sw = swNuovo(discoDelMedico(), {
    chrome: () => ({
      runtime: { id: "abc", onMessage: { addListener() {} }, onStartup: { addListener() {} }, onInstalled: { addListener() {} }, getURL: (p) => "chrome-extension://abc/" + p,
        getManifest: () => ({ version: "3.92.0" }), getContexts: async () => [] },
      tabs: { query: async () => [], sendMessage: async () => null, create: async () => ({}), update: async () => ({}), get: async () => null, remove: async () => {},
        onRemoved: { addListener() {} }, onUpdated: { addListener() {} } },
      windows: { getLastFocused: async () => null },
      alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: { addListener() {} } },
    }),
    globali: () => ({
      WebSocket: PresaFinta, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, AbortSignal, self: {}, setInterval: () => 0, clearInterval: () => {},
      fetch: rel.fetch, PSA_CASSA: new Map(), PONTE_HOST_FISSO: "https://ripetitore.finto", ordLeggi: async () => [], sulGestionale: () => false, leggibileOrd: () => true,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), KEY: (id) => "ref:" + id, REF_TTL: 6e5, stampaScelte: async () => ({ attiva: true }),
    }),
  });
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "ponte-sw.js", "appunti-sw.js"]) sw.carica("extension/" + f);
  sw.codice("const ponteNotaVera = ponteNota; ponteNota = (t) => { globalThis.__note.push(t); return ponteNotaVera(t); };", "nota");
  sw.ctx.__note = note;
  sw.pagina = (t) => new Promise((ok) => sw.ev("ponteDaPagina")({ t }, { url: "chrome-extension://abc/ponte.html" }, ok));
  sw.coppia = async () => (await sw.ev("chrome.storage.local.get('ponte.coppia')"))["ponte.coppia"] || null;
  // (un telefono è entrato con il QR: l'associazione è usata)
  sw.usata = async () => { const c = { ...(await sw.coppia()), usata: true, dev: "d1" }; await sw.ev("chrome.storage.local").set({ "ponte.coppia": c }); sw.ev("pt").coppia = c; };
  return pcComune(sw, note);
}
function pcComune(sw, note) {
  sw.note = note;
  sw.dalTel = (k, g) => sw.ev(`appuntiDalTel(${JSON.stringify({ k, g })})`);
  sw.chiave = async () => { const x = await sw.ev("cassaLeggi('appunti')").catch(() => null); return x ? b64(await sw.ev("PonteCripto").appuntiSvolgi(x)) : ""; };
  sw.gen = async () => ((await sw.ev("cassaLeggi('appunti')").catch(() => null)) || {}).gen || 0;
  sw.inRuota = async () => !!(await sw.ev("cassaLeggi('appunti.ruota')").catch(() => null));
  sw.copia = async () => Object.values((await sw.ev("appCopia()")).pin || {}).map((p) => p.cognome).sort().join(",");
  return sw;
}

// ------------------------------------------------------------------ il telefono (app.js vero)
const APP = readFileSync(join(qui, "../../../public/ponte/app.js"), "utf8");
const telSrc = pezzo(APP, '  const APPUNTI = "appunti";', "  const normN = (t) =>", "appuntiAvvia");
function telefono(rel) {
  const S = { appunti: null, pins: null, pinErr: "" };
  const cassa = new Map();
  const t = { S, cassa, pc: null, chiesti: [] };
  const chiedi = async (cmd, args) => {
    if (cmd !== "appuntiChiave") throw new Error("comando " + cmd);
    t.chiesti.push(args);
    const r = await t.pc.ev(`appuntiDalTel(${JSON.stringify(args)})`);
    if (!r || !r.ok) throw new Error((r && r.errore) || "no");
    return r.dati;
  };
  const f = new Function("S", "P", "chiedi", "fetch", "cassaLeggi", "cassaScrivi",
    `const senzaCassa = false, TEMPO = 1000, location = { href: "https://ripetitore.finto/ponte/" }; const render = () => {};
     ${telSrc}
     return { appuntiAvvia, appuntiTenuta };`);
  Object.assign(t, f(S, P, chiedi, rel.fetch, async (k) => cassa.get(k), async (k, v) => { cassa.set(k, v); }));
  t.chiave = async () => { const x = cassa.get("appunti"); return x ? b64(await P.appuntiSvolgi(x)) : ""; };
  t.gen = () => (cassa.get("appunti") || {}).gen || 0;
  t.tieni = async (raw, gen) => (S.appunti = null, cassa).set("appunti", { ...(await P.appuntiAvvolgi(raw)), ...(gen ? { gen } : {}) });
  t.con = async (sw) => { t.pc = sw; await t.appuntiAvvia(); };
  t.nomi = () => Object.values(t.S.pins || {}).map((p) => p.cognome).sort().join(",");
  return t;
}
const nessunNome = (sw) => !sw.note.some((n) => /ROSSI|VERDI|BIANCHI|NERI|ANNA/.test(n));

// ================================================================== 1. due chiavi diverse
console.log("\n1. la chiave del telefono e quella del PC, diverse: si riuniscono, niente perso");
{
  // «perso il telefono, i pin no»: PC2 ha A con tre pin; il telefono nuovo va prima da PC1, che non ha chiave
  const rel = ripetitore();
  const A = P.casuale(32), cA = await rel.c(A);
  const pc1 = pc(rel), pc2 = pc(rel);
  await pc2.dalTel(b64(A));
  const T = Date.now() - 864e5;
  await scrivi(rel, cA, { a1: pinFinto("ROSSI", T), a2: pinFinto("VERDI", T + 1), a3: pinFinto("BIANCHI", T + 2) });
  const tel = telefono(rel);
  await tel.con(pc1);
  const A1 = await tel.chiave();
  check(A1 && A1 !== b64(A) && (await pc1.chiave()) === A1, "il telefono nuovo, da un PC senza chiave: ne crea una (A′), il PC la tiene");
  await tel.con(pc2);
  check((await pc2.chiave()) === b64(A), "poi da PC2, che ha A coi pin: PC2 tiene A (A′ non ha pin)");
  check((await tel.chiave()) === b64(A) && tel.nomi() === "BIANCHI,ROSSI,VERDI", `…e il telefono prende A: «Da rivedere» ha i tre pin (${tel.nomi()})`);
  check((await pc2.copia()) === "BIANCHI,ROSSI,VERDI", "la copia di PC2 (per vederli senza rete) ha i tre pin");
  check(pc2.note.includes("pin: chiavi riunite, 3 pin") && nessunNome(pc2), `una riga nel Registro, senza nomi: ${JSON.stringify(pc2.note)}`);
  // e PC1, che ha ancora A′, la prossima volta: A′ è vuota, il telefono ha A coi pin — PC1 prende A
  await tel.con(pc1);
  check((await pc1.chiave()) === b64(A) && (await tel.chiave()) === b64(A) && tel.nomi() === "BIANCHI,ROSSI,VERDI", "di nuovo da PC1 (con A′ vuota): PC1 prende A, i pin ci sono");
}
{
  // pin da tutte e due le parti: uniti sotto la chiave del PC, la copia dell'altra tolta dopo
  const rel = ripetitore();
  const B = P.casuale(32), C = P.casuale(32), cB = await rel.c(B), cC = await rel.c(C);
  const sw = pc(rel);
  await sw.dalTel(b64(C));
  const T = Date.now() - 864e5;
  await scrivi(rel, cC, { x: pinFinto("ROSSI", T, "vecchia"), c1: pinFinto("NERI", T) });
  await scrivi(rel, cB, { x: pinFinto("ROSSI", T + 5, "nuova"), b1: pinFinto("VERDI", T + 1) });
  const tel = telefono(rel);
  tel.cassa.set("appunti", await P.appuntiAvvolgi(B));
  await tel.con(sw);
  const lassu = await leggiLassu(rel, cC);
  check((await sw.chiave()) === b64(C) && (await tel.chiave()) === b64(C), "pin su tutte e due: una chiave sola, quella del PC (C), e il telefono la prende");
  check(Object.keys(lassu.doc.pin).sort().join(",") === "b1,c1,x" && lassu.doc.pin.x.nota === "nuova",
    `uniti pin per pin: tre pin, lo stesso pin con la modifica più nuova (${Object.keys(lassu.doc.pin).sort()} · ${lassu.doc.pin.x && lassu.doc.pin.x.nota})`);
  check(!rel.ha(cB) && rel.ha(cC), "la copia sotto B tolta (dopo l'unione scritta e riletta), quella sotto C resta");
  check(tel.nomi() === "NERI,ROSSI,VERDI" && sw.note.includes("pin: chiavi riunite, 3 pin") && nessunNome(sw), `il telefono vede i tre pin; il Registro: ${JSON.stringify(sw.note)}`);
}
{
  // il ripetitore non risponde: niente cambia (ognuno la sua), e alla sessione dopo si riuniscono
  const rel = ripetitore();
  const B = P.casuale(32), C = P.casuale(32), cB = await rel.c(B), cC = await rel.c(C);
  const sw = pc(rel);
  await sw.dalTel(b64(C));
  await scrivi(rel, cC, { c1: pinFinto("NERI", 1e12) });
  await scrivi(rel, cB, { b1: pinFinto("VERDI", 1e12) });
  const tel = telefono(rel);
  tel.cassa.set("appunti", await P.appuntiAvvolgi(B));
  rel.giu = true;
  await tel.con(sw);
  rel.giu = false;
  check((await sw.chiave()) === b64(C) && (await tel.chiave()) === b64(B) && rel.ha(cB) && rel.ha(cC),
    "senza ripetitore: il PC tiene C, il telefono B, le due copie lassù intatte");
  check(sw.note.some((n) => /ponte non raggiungibile/.test(n)) && nessunNome(sw), `…e lo dice nel Registro: ${JSON.stringify(sw.note)}`);
  await tel.con(sw);
  check((await tel.chiave()) === b64(C) && tel.nomi() === "NERI,VERDI" && !rel.ha(cB), "la sessione dopo, col ripetitore: riunite sotto C, due pin");
}

// ================================================================== 2. la revoca cambia la chiave
console.log("\n2. «Revoca» (e il cambio di telefono): i pin passano a una chiave nuova, il telefono di prima resta fuori");
{
  const SW = readFileSync(join(qui, "../../extension/ponte-sw.js"), "utf8");
  const cambio = pezzo(SW, "async function ponteCambio(", "\n}\n", "ponteCambio");
  check(/appuntiRuota\(\)/.test(cambio), "ponte-sw.js: il cambio di telefono («Usa questo telefono») sposta i pin (la Revoca e il QR nuovo: sezione 3, sul ponte-sw.js vero)");
}
{
  // PC1 e PC2 con A e tre pin; il telefono del medico ha A, e anche quello perso (o d'altri)
  const rel = ripetitore();
  const A = P.casuale(32), cA = await rel.c(A);
  const pc1 = pc(rel), pc2 = pc(rel);
  await pc1.dalTel(b64(A)); await pc2.dalTel(b64(A));
  const T = Date.now() - 864e5;
  await scrivi(rel, cA, { a1: pinFinto("ROSSI", T), a2: pinFinto("VERDI", T + 1), a3: pinFinto("BIANCHI", T + 2) });
  const tel = telefono(rel);
  tel.cassa.set("appunti", await P.appuntiAvvolgi(A));
  const perso = telefono(rel);
  perso.cassa.set("appunti", await P.appuntiAvvolgi(A));
  // PC1: Revoca
  await pc1.ev("appuntiRuota()");
  const A2 = await pc1.chiave(), cA2 = await rel.c(P.daB64u(A2));
  check(A2 && A2 !== b64(A) && !rel.ha(cA) && rel.ha(cA2), "Revoca su PC1: i pin scritti sotto A″, riletti, poi l'id di A tolto");
  check((await leggiLassu(rel, cA2)).doc.pin.a3.cognome === "BIANCHI" && (await pc1.copia()) === "BIANCHI,ROSSI,VERDI" && pc1.note.includes("pin: chiave cambiata, 3 pin") && nessunNome(pc1),
    `…tutti e tre, e il Registro: ${JSON.stringify(pc1.note.slice(-1))}`);
  const visti = await leggiLassu(rel, (await perso.appuntiTenuta()).c);
  check(!Object.keys(visti.doc.pin).length, "il telefono revocato, con A: lassù non trova più niente (e A″ non l'ha)");
  // il telefono del medico si riassocia a PC1: riceve A″
  const prima = rel.richieste.length;
  await tel.con(pc1);
  check((await tel.chiave()) === A2 && tel.nomi() === "BIANCHI,ROSSI,VERDI", "il telefono si riassocia a PC1 (A, ormai vuota): prende A″, i tre pin ci sono");
  // e poi va da PC2, che ha ancora A: PC2 prende A″, niente perso, l'id di A non torna
  await tel.con(pc2);
  check((await pc2.chiave()) === A2 && (await tel.chiave()) === A2 && tel.nomi() === "BIANCHI,ROSSI,VERDI", "poi da PC2 (con A): PC2 prende A″, i tre pin ci sono");
  await pc2.ev("appAggiungi({ cognome: 'NERI', nome: 'ANNA' })");
  check(!rel.ha(cA) && !rel.richieste.slice(prima).some((m) => m && m.id === cA.id && m.op !== "leggi") && (await leggiLassu(rel, cA2)).doc.pin && Object.keys((await leggiLassu(rel, cA2)).doc.pin).length === 4,
    "l'id di A non è stato ricreato (solo letto, vuoto); un pin nuovo da PC2 va sotto A″");
}
{
  // la Revoca senza ripetitore: l'associazione va lo stesso, lo spostamento resta da fare — e si fa alla prossima
  const rel = ripetitore();
  const A = P.casuale(32), cA = await rel.c(A);
  const sw = pc(rel);
  await sw.dalTel(b64(A));
  await scrivi(rel, cA, { a1: pinFinto("ROSSI", 1e12) });
  rel.giu = true;
  await sw.ev("appuntiRuota()");
  rel.giu = false;
  check((await sw.chiave()) === b64(A) && rel.ha(cA) && !!(await sw.ev("cassaLeggi('appunti.ruota')")) && sw.note.some((n) => /chiave da cambiare/.test(n)),
    "senza ripetitore: la chiave resta A, lassù niente toccato, lo spostamento segnato da fare (e nel Registro)");
  await sw.ev("pt.coppia = null");   // (l'associazione revocata: nessuna stanza per creare A″)
  await sw.ev("appFai()");
  check((await sw.chiave()) === b64(A) && rel.ha(cA), "senza un'associazione, una lettura non lo può fare (il nuovo id lassù lo crea solo chi prova una stanza)");
  await sw.ev(`pt.coppia = { id: "c2", operatore: "${MEDICO}" }`);   // (un QR nuovo, un telefono che si associa)
  const tel = telefono(rel);
  tel.cassa.set("appunti", await P.appuntiAvvolgi(A));
  await tel.con(sw);
  const A2 = await sw.chiave();
  check(A2 !== b64(A) && !rel.ha(cA) && (await tel.chiave()) === A2 && tel.nomi() === "ROSSI" && !(await sw.ev("cassaLeggi('appunti.ruota')")),
    "alla prossima associazione: spostati sotto A″ prima di dare la chiave, il telefono riceve A″, il pin c'è");
}

// ================================================================== 3. la generazione della chiave
console.log("\n3. la generazione: fra due chiavi diverse vince la più nuova, e un PC rimasto indietro non disfa la revoca");
{
  // la sequenza della revisione: PC1 revoca → A″ (gen 1); PC2, ancora su A (gen 0), fa un pin — e A torna lassù;
  // il telefono su A″ incontra PC2: tutto sotto A″, A tolto, il telefono revocato non trova niente
  const rel = ripetitore();
  const A = P.casuale(32), cA = await rel.c(A);
  const pc1 = pc(rel), pc2 = pc(rel);
  await pc1.dalTel(b64(A)); await pc2.dalTel(b64(A));
  const T = Date.now() - 864e5;
  await scrivi(rel, cA, { a1: pinFinto("ROSSI", T), a2: pinFinto("VERDI", T + 1) });
  const tel = telefono(rel), perso = telefono(rel);
  await tel.tieni(A); await perso.tieni(A);
  await pc1.ev("appuntiRuota()");
  const A2 = await pc1.chiave(), cA2 = await rel.c(P.daB64u(A2));
  check((await pc1.gen()) === 1 && !rel.ha(cA), "PC1 revoca: A″ della generazione 1, A tolta lassù");
  await tel.con(pc1);
  check((await tel.chiave()) === A2 && tel.gen() === 1 && tel.chiesti.at(-1).g === 0, "il telefono (gen 0) si riassocia a PC1: prende A″ e la sua generazione 1");
  await pc2.ev("appAggiungi({ cognome: 'NERI', nome: 'ANNA' })");
  check(rel.ha(cA) && (await pc2.gen()) === 0, "PC2, rimasto su A (gen 0): un pin fatto lì ricrea la copia sotto A");
  await tel.con(pc2);
  const lassu = await leggiLassu(rel, cA2);
  check((await pc2.chiave()) === A2 && (await pc2.gen()) === 1 && (await tel.chiave()) === A2 && tel.gen() === 1,
    "il telefono (A″, gen 1) incontra PC2 (A, gen 0, coi pin): vince A″ — PC2 la prende, il telefono la tiene");
  check(Object.values(lassu.doc.pin).map((p) => p.cognome).sort().join(",") === "NERI,ROSSI,VERDI" && !rel.ha(cA) && rel.ha(cA2),
    "il pin fatto su PC2 passa sotto A″ (niente perso), la copia sotto A tolta");
  check(!Object.keys((await leggiLassu(rel, (await perso.appuntiTenuta()).c)).doc.pin).length, "il telefono revocato, con A: non trova niente");
  await tel.con(pc1);
  check((await pc1.chiave()) === A2 && (await tel.chiave()) === A2 && !rel.ha(cA) && tel.nomi() === "NERI,ROSSI,VERDI", "e di nuovo da PC1: resta tutto sotto A″, A non torna");
}
{
  // la stessa generazione e chiavi diverse: le regole di prima (pin da tutte e due le parti: sotto la chiave del PC)
  const rel = ripetitore();
  const B = P.casuale(32), C = P.casuale(32), cB = await rel.c(B), cC = await rel.c(C);
  const sw = pc(rel);
  await sw.dalTel(b64(C), 2);
  await scrivi(rel, cC, { c1: pinFinto("NERI", 1e12) });
  await scrivi(rel, cB, { b1: pinFinto("VERDI", 1e12) });
  const tel = telefono(rel);
  await tel.tieni(B, 2);
  await tel.con(sw);
  check((await sw.chiave()) === b64(C) && (await tel.chiave()) === b64(C) && tel.gen() === 2 && (await sw.gen()) === 2 && !rel.ha(cB) && tel.nomi() === "NERI,VERDI",
    "la stessa generazione (2), pin da tutte e due: uniti sotto la chiave del PC, come prima");
  // la generazione più alta dalla parte del telefono, e il PC coi pin: vince comunque il telefono
  const D = P.casuale(32), cD = await rel.c(D);
  await scrivi(rel, cD, { d1: pinFinto("BIANCHI", 1e12) });
  await tel.tieni(D, 3);
  await tel.con(sw);
  check((await sw.chiave()) === b64(D) && (await sw.gen()) === 3 && !rel.ha(cC) && tel.nomi() === "BIANCHI,NERI,VERDI", "la generazione più alta dal telefono: vince lei, i pin del PC passano dentro");
}
{
  // un telefono e un PC con la stessa chiave, generazione 0 (tutto quello che c'è oggi): niente cambia, niente si scrive
  const rel = ripetitore();
  const A = P.casuale(32), cA = await rel.c(A);
  const sw = pc(rel);
  await sw.dalTel(b64(A));
  await scrivi(rel, cA, { a1: pinFinto("ROSSI", 1e12) });
  const tel = telefono(rel);
  await tel.tieni(A);
  const prima = rel.richieste.length, note = sw.note.length;
  await tel.con(sw);
  check((await sw.chiave()) === b64(A) && (await sw.gen()) === 0 && (await tel.chiave()) === b64(A) && tel.gen() === 0 && !(await sw.inRuota()),
    "stessa chiave, generazione 0 dalle due parti: la stessa chiave, nessun cambio");
  check(rel.richieste.slice(prima).every((m) => m && m.op === "leggi") && sw.note.length === note, "…e lassù solo letture (nessuna scrittura, nessun elimina), niente nel Registro");
}
{
  // «Nuovo QR»: al posto di un'associazione usata da un telefono, la chiave dei pin cambia; il primo QR no
  const rel = ripetitore();
  const sw = pcPonte(rel);
  await sw.ev("ponteCaricato");
  const r1 = await sw.pagina("ponteAssocia");
  const A = P.casuale(32);
  await sw.dalTel(b64(A));
  check(r1.ok && (await sw.chiave()) === b64(A) && (await sw.gen()) === 0 && !(await sw.inRuota()), "il primo QR, su un PC che non ha mai avuto un telefono: la chiave dei pin resta");
  const r2 = await sw.pagina("ponteAssocia");
  check(r2.ok && (await sw.chiave()) === b64(A) && !(await sw.inRuota()), "un QR nuovo prima che un telefono lo usi: resta anche così");
  await sw.usata();
  await scrivi(rel, await rel.c(A), { a1: pinFinto("ROSSI", 1e12) });
  const r3 = await sw.pagina("ponteAssocia");
  const A2 = await sw.chiave();
  check(r3.ok && A2 && A2 !== b64(A) && (await sw.gen()) === 1 && !rel.ha(await rel.c(A)) && rel.ha(await rel.c(P.daB64u(A2))),
    "un QR nuovo al posto di un'associazione usata: i pin passano ad A″ (gen 1), A tolta");
}
{
  // «Revoca» con un ripetitore che non risponde mai: l'associazione si toglie entro il limite, lo spostamento resta da fare
  const rel = ripetitore();
  const sw = pcPonte(rel);
  await sw.ev("ponteCaricato");
  await sw.pagina("ponteAssocia");
  await sw.usata();
  const A = P.casuale(32);
  await sw.dalTel(b64(A));
  await scrivi(rel, await rel.c(A), { a1: pinFinto("ROSSI", 1e12) });
  sw.ev("APP_RUOTA_MAX = 300");
  const vero = rel.fetch;
  sw.ev("globalThis").fetch = () => new Promise(() => {});   // (mai una risposta, nemmeno un errore)
  const t0 = Date.now();
  let finita = false;
  sw.pagina("ponteRevoca").then(() => { finita = true; });
  await new Promise((ok) => setTimeout(ok, 800));
  const dopo = Date.now() - t0;
  check(!(await sw.coppia()) && dopo < 2000, `«Revoca», ripetitore muto: l'associazione tolta entro il limite (${dopo} ms; la risposta alla pagina ${finita ? "data" : "ancora per strada"})`);
  check((await sw.chiave()) === b64(A) && (await sw.inRuota()) && sw.note.some((n) => /chiave da cambiare/.test(n)), "…la chiave dei pin resta A, lo spostamento segnato da fare (e nel Registro)");
  sw.ev("globalThis").fetch = vero;
}

// ================================================================== 4. «Dimentica» sul telefono (3.99.4)
console.log("\n4. «Dimentica» sul telefono: via dal PC la chiave dei pin e la copia in chiaro — solo se non si perde niente");
const dimentica = (sw) => sw.ev(`ponteVia("scollegata dall'iPhone", "L'iPhone si è scollegato")`);
{
  // il telefono del medico ha A (e il PC l'ha avuta da lui): dopo «Dimentica» il PC non ha più né la chiave né la copia;
  // i pin restano lassù sotto A, e il telefono li legge come prima — niente spostato (una revoca gli toglierebbe i suoi pin)
  const rel = ripetitore();
  const sw = pcPonte(rel);
  await sw.ev("ponteCaricato");
  await sw.pagina("ponteAssocia");
  await sw.usata();
  const A = P.casuale(32);
  await scrivi(rel, await rel.c(A), { a1: pinFinto("ROSSI", 1e12), a2: pinFinto("VERDI", 1e12 + 1) });
  const tel = telefono(rel);
  await tel.tieni(A);
  await tel.con(sw);
  check((await sw.chiave()) === b64(A) && (await sw.copia()) === "ROSSI,VERDI", "(il PC ha la chiave del telefono e la copia in chiaro dei due pin)");
  await dimentica(sw);
  const lassu = await leggiLassu(rel, await rel.c(A));
  check(!(await sw.chiave()) && (await sw.copia()) === "" && !(await sw.coppia()), "dopo «Dimentica»: sul PC niente chiave dei pin, niente copia in chiaro, niente associazione");
  check(Object.keys(lassu.doc.pin).sort().join() === "a1,a2" && (await sw.gen()) === 0 && !(await sw.inRuota()), "lassù i due pin restano sotto A: niente spostato, nessuna chiave nuova");
  const tel2 = telefono(rel);
  await tel2.tieni(A);
  tel2.S.pins = (await leggiLassu(rel, (await tel2.appuntiTenuta()).c)).doc.pin;
  check(tel2.nomi() === "ROSSI,VERDI" && (await tel.chiave()) === b64(A), "il telefono del medico li legge ancora (la sua chiave è la stessa)");
  check(sw.note.includes("pin: chiave e copia tolte da questo PC (restano sul telefono)") && nessunNome(sw), "nel Registro una riga, senza nomi");
}
{
  // il PC ha una chiave che il telefono di questa associazione non ha mai mostrato (un altro telefono, un'altra chiave
  // non ancora riunita): toglierla potrebbe perderli — restano, e il Registro lo dice
  const rel = ripetitore();
  const sw = pcPonte(rel);
  await sw.ev("ponteCaricato");
  const B = P.casuale(32);
  await sw.dalTel(b64(B));   // (prima dell'associazione: nessun telefono di questa associazione l'ha mostrata)
  await scrivi(rel, await rel.c(B), { b1: pinFinto("NERI", 1e12) });
  await sw.ev("appLeggi(true)");
  await sw.pagina("ponteAssocia");
  await sw.usata();
  await dimentica(sw);
  check((await sw.chiave()) === b64(B) && (await sw.copia()) === "NERI" && sw.note.some((n) => /pin: restano su questo PC/.test(n)),
    "una chiave che il telefono non ha mostrato: restano la chiave e la copia (l'unico che di sicuro li apre è il PC), e il Registro lo dice");
}
{
  // la stessa chiave, ma uno spostamento di una revoca a metà: niente tolto
  const rel = ripetitore();
  const sw = pcPonte(rel);
  await sw.ev("ponteCaricato");
  await sw.pagina("ponteAssocia");
  await sw.usata();
  const A = P.casuale(32);
  const tel = telefono(rel);
  await tel.tieni(A);
  await tel.con(sw);
  await sw.ev(`cassaScrivi("appunti.ruota", { hk: 1, gen: 1 })`);
  await dimentica(sw);
  check((await sw.chiave()) === b64(A) && sw.note.some((n) => /pin: restano su questo PC/.test(n)), "uno spostamento di una revoca a metà: la chiave resta");
}

console.log(ko ? `\nappunti-chiavi: ${ko} FALLITI (${ok} ok)` : `\nappunti-chiavi: tutto ok (${ok})`);
process.exit(ko ? 1 : 0);
