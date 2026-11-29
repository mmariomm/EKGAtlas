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
function pc(rel) {
  const note = [];
  const sw = swNuovo(discoNuovo(), {
    chrome: () => ({ runtime: { onMessage: { addListener() {} } } }),
    globali: () => ({
      crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, AbortSignal, PSA_CASSA: new Map(), fetch: rel.fetch,
      pt: { coppia: { id: "c1" }, entra: entra() }, ponteStanza: () => "ab".repeat(16), ponteIndirizzo: async () => "https://ripetitore.finto",
      ponteSuScheda: async () => null, ponteNota: (t) => note.push(t), ponteScriviStato: async () => {}, sulGestionale: () => false,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n),
    }),
  });
  for (const f of ["ponte-cripto.js", "cassa.js", "appunti-sw.js"]) sw.carica("extension/" + f);
  sw.note = note;
  sw.dalTel = (k) => sw.ev(`appuntiDalTel(${JSON.stringify({ k })})`);
  sw.chiave = async () => { const x = await sw.ev("cassaLeggi('appunti')").catch(() => null); return x ? b64(await sw.ev("PonteCripto").appuntiSvolgi(x)) : ""; };
  sw.copia = async () => Object.values((await sw.ev("appCopia()")).pin || {}).map((p) => p.cognome).sort().join(",");
  return sw;
}

// ------------------------------------------------------------------ il telefono (app.js vero)
const APP = readFileSync(join(qui, "../../../public/ponte/app.js"), "utf8");
const telSrc = pezzo(APP, '  const APPUNTI = "appunti";', "  const normN = (t) =>", "appuntiAvvia");
function telefono(rel) {
  const S = { appunti: null, pins: null, pinErr: "" };
  const cassa = new Map();
  const t = { S, cassa, pc: null };
  const chiedi = async (cmd, args) => {
    if (cmd !== "appuntiChiave") throw new Error("comando " + cmd);
    const r = await t.pc.dalTel(args.k);
    if (!r || !r.ok) throw new Error((r && r.errore) || "no");
    return r.dati;
  };
  const f = new Function("S", "P", "chiedi", "fetch", "cassaLeggi", "cassaScrivi",
    `const senzaCassa = false, TEMPO = 1000, location = { href: "https://ripetitore.finto/ponte/" }; const render = () => {};
     ${telSrc}
     return { appuntiAvvia, appuntiTenuta };`);
  Object.assign(t, f(S, P, chiedi, rel.fetch, async (k) => cassa.get(k), async (k, v) => { cassa.set(k, v); }));
  t.chiave = async () => { const x = cassa.get("appunti"); return x ? b64(await P.appuntiSvolgi(x)) : ""; };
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
  const via = pezzo(SW, "async function ponteVia(", "\n}\n", "ponteVia"), cambio = pezzo(SW, "async function ponteCambio(", "\n}\n", "ponteCambio");
  check(/perche === "revocata" && typeof appuntiRuota === "function"\) await appuntiRuota\(\)/.test(via) && via.indexOf("appuntiRuota") < via.indexOf("PONTE_COPPIA"),
    "ponte-sw.js: «Revoca» sposta i pin prima di togliere l'associazione (finché c'è la stanza)");
  check(/appuntiRuota\(\)/.test(cambio), "ponte-sw.js: anche il cambio di telefono («Usa questo telefono»)");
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
  await sw.ev("pt.coppia = { id: 'c2' }");   // (un QR nuovo, un telefono che si associa)
  const tel = telefono(rel);
  tel.cassa.set("appunti", await P.appuntiAvvolgi(A));
  await tel.con(sw);
  const A2 = await sw.chiave();
  check(A2 !== b64(A) && !rel.ha(cA) && (await tel.chiave()) === A2 && tel.nomi() === "ROSSI" && !(await sw.ev("cassaLeggi('appunti.ruota')")),
    "alla prossima associazione: spostati sotto A″ prima di dare la chiave, il telefono riceve A″, il pin c'è");
}

console.log(ko ? `\nappunti-chiavi: ${ko} FALLITI (${ok} ok)` : `\nappunti-chiavi: tutto ok (${ok})`);
process.exit(ko ? 1 : 0);
