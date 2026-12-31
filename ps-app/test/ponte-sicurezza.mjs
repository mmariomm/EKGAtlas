#!/usr/bin/env node
/*
 * Il ponte e le sue chiavi, contro chi non le ha (3.87): le prove dell'audit
 * di sicurezza diventate controlli. Tutto in locale: il ripetitore Node (la
 * stessa logica del Worker), il service worker vero del PC (ponte-sw.js, con
 * presa.js e la cassa) in una vm con la WebSocket vera di Node, e telefoni e
 * estranei scritti qui con cripto.js. Dati inventati.
 *   - il ripetitore: chi sa solo il numero della stanza non entra, non butta
 *     fuori nessuno, non allaga (relay-probe);
 *   - il PC non diventa sordo per un'entrata di pochi millisecondi (pc-sordo);
 *   - il QR non è una chiave per sempre: «Usa questo telefono» solo nella
 *     finestra del QR, e dopo la prima sessione la chiave è un'altra (pc-cambio);
 *   - il cambio turno, «Scollega» dal telefono, «Dimentica i dati…»;
 *   - la stazione di stampa: niente sostituzioni in silenzio, il «riparti» legato
 *     alla sessione, la revoca.
 *   node test/ponte-sicurezza.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import { WebSocket as WsNode } from "ws";
import { avviaRelay } from "../ponte/relay-node.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let fail = 0;
const check = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const sezione = (t) => console.log("\nponte, sicurezza: " + t);
const sospendi = (ms) => new Promise((r) => setTimeout(r, ms));
const leggiSe = (f) => { try { return readFileSync(join(root, f), "utf8"); } catch { return ""; } };
const blocco = (fn) => fn().catch((e) => check(false, `blocco interrotto: ${e && e.message || e}`));
async function finche(fn, ms = 5000) { for (const t0 = Date.now(); Date.now() - t0 < ms; await sospendi(40)) if (await fn()) return true; return !!(await fn()); }

await import(join(root, "../public/ponte/cripto.js"));
const P0 = globalThis.PonteCripto;
// (le chiavi d'entrata, la prova e il rinnovo rifatti qui, con WebCrypto: il test non si fida del codice che prova)
const S = webcrypto.subtle, TE = new TextEncoder(), SALE = TE.encode("ps-ponte/1");
const hkdf = async (k, sale, info, n) => new Uint8Array(await S.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sale, info: TE.encode(info) },
  k.algorithm ? k : await S.importKey("raw", k, "HKDF", false, ["deriveBits"]), n * 8));
const P = {
  ...P0,
  chiaviEntra: async (k) => Object.fromEntries(await Promise.all(["pc", "tel", "medico", "stazione"].map(async (r) => [r, P0.b64u(await hkdf(k, SALE, "entra " + r, 32))]))),
  provaEntra: async (c, sfida) => P0.b64u(new Uint8Array(await S.sign("HMAC", await S.importKey("raw", P0.daB64u(c), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), TE.encode("ps-ponte/entra|" + sfida)))),
  coppiaEcdh: async () => { const e = await S.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]); return { privata: e.privateKey, pub: new Uint8Array(await S.exportKey("raw", e.publicKey)) }; },
  // (P2-3: il legame — nTel, nPc, la stanza del QR — nel sale)
  legame: (nTel, nPc, stanza) => new Uint8Array([...P0.daB64u(nTel), ...P0.daB64u(nPc), ...Buffer.from(stanza, "hex")]),
  rinnova: async (k, priv, pubAltro, pubTel, pubPc, legame) => {
    const z = new Uint8Array(await S.deriveBits({ name: "ECDH", public: await S.importKey("raw", pubAltro, { name: "ECDH", namedCurve: "P-256" }, false, []) }, priv, 256));
    const sale = new Uint8Array([...SALE, ...z, ...pubTel, ...pubPc, ...legame]);
    return hkdf(k, sale, "rinnova 2", 32);   // (i 32 byte: qui il telefono finto li tiene in chiaro, per provarli)
  },
};
const L = await import(join(root, "../worker/ponte-logica.js"));
const eventi = [];
const relay = await avviaRelay({ osserva: () => {} });
const WS = relay.url.replace(/^http/, "ws");

// Un client grezzo della stanza: quello che arriva, e la prova se gliela si chiede (con queste chiavi d'entrata)
function presa(stanza, ruolo, { prove = [], chiave = "", altro = [], nome = ruolo } = {}) {
  const ws = new WsNode(`${WS}/ponte/ws?r=${stanza}&ruolo=${ruolo}`);
  const c = { ws, nome, testi: [], bin: [], chiusa: null, pari: null, entrato: null };
  ws.on("message", async (d, b) => {
    if (b) { c.bin.push(new Uint8Array(d)); return; }
    const t = d.toString();
    if (t === "pong") return;
    c.testi.push(t);
    let m = null;
    try { m = JSON.parse(t); } catch { return; }
    if (typeof m.pari === "boolean") c.pari = m.pari;
    if (typeof m.entrato === "number") c.entrato = m.entrato;
    if (typeof m.sfida === "string" && (prove.length || chiave)) {
      const l = await Promise.all([chiave, ...prove].filter(Boolean).map((k) => P.provaEntra(k, m.sfida)));
      ws.send(JSON.stringify({ prova: l, ...(chiave ? { chiave } : {}), ...(altro.length ? { altro } : {}) }));
    }
  });
  ws.on("close", (code) => { c.chiusa = code; });
  c.aperta = new Promise((ok) => ws.on("open", ok));
  c.chiudi = () => { try { ws.close(); } catch { /* già */ } };
  return c;
}
const stanzaNuova = () => Buffer.from(P.casuale(16)).toString("hex");

// ======================================================================= il ripetitore
sezione("il ripetitore (relay-probe)");
await blocco(async () => {
  const K = P.casuale(32), e = await P.chiaviEntra(K), r = stanzaNuova();
  // il PC entra: registra la sua chiave d'entrata e quella del telefono
  const pc = presa(r, "pc", { chiave: e.pc, altro: [e.tel], nome: "PC vero" });
  await pc.aperta;
  check(await finche(() => pc.entrato === 0), "il PC entra con la prova: la stanza tiene la sua chiave d'entrata e quella del telefono (la prima volta)");
  const tel = presa(r, "tel", { prove: [e.tel], nome: "iPhone vero" });
  await tel.aperta;
  check(await finche(() => tel.pari === true && pc.pari === true), "il telefono entra con la sua prova: lui e il PC si vedono");
  tel.ws.send("ping");
  // A. un estraneo che sa il numero della stanza entra come «pc» e se ne va: il PC vero resta in stanza
  const x = presa(r, "pc", { nome: "estraneo" });
  await x.aperta; await sospendi(60);
  check(x.pari === null && !x.testi.some((t) => /pari/.test(t)), "A. un estraneo «pc» senza prova: niente presenza, resta fuori dai conti");
  x.chiudi(); await sospendi(80);
  tel.ws.send(Buffer.alloc(64, 7)); await sospendi(80);
  check(pc.chiusa === null && pc.bin.length === 1 && relay.prese().pc >= 1, "A. …e il PC vero è ancora lì: riceve quello che manda il telefono (mai sordo)");
  // B. un estraneo «tel» con il telefono davanti: il telefono vero non esce
  const y = presa(r, "tel", { nome: "estraneo tel" });
  await y.aperta; await sospendi(60);
  y.ws.send(Buffer.alloc(64, 1)); await sospendi(80);
  check(tel.chiusa === null && y.chiusa === 4403 && pc.bin.length === 1, "B. un estraneo «tel» senza prova: il telefono vero resta (niente 4001), lui è chiuso con 4403, e al PC non arriva niente");
  // una prova sbagliata (un'altra chiave): fuori
  const z = presa(r, "tel", { prove: [(await P.chiaviEntra(P.casuale(32))).tel], nome: "prova sbagliata" });
  await z.aperta;
  check(await finche(() => z.chiusa === 4403) && tel.chiusa === null, "una prova con un'altra chiave: 4403, e il telefono vero resta");
  // la chiave registrata non si cambia senza la prova di quella di prima
  const w = presa(r, "pc", { chiave: (await P.chiaviEntra(P.casuale(32))).pc, nome: "chi vuole registrarsi" });
  await w.aperta;
  check(await finche(() => w.chiusa === 4403) && pc.chiusa === null, "chi porta una chiave sua in una stanza che ne ha già una: 4403 (la prima volta vale solo la prima)");
  // il PC rinnova: prova con quella di prima, la stanza tiene la nuova
  const K2 = P.casuale(32), e2 = await P.chiaviEntra(K2);
  const pc2 = presa(r, "pc", { chiave: e2.pc, prove: [e.pc], altro: [e2.tel], nome: "PC rinnovato" });
  await pc2.aperta;
  check(await finche(() => pc2.entrato === 1 && pc.chiusa === 4001), "il PC che rinnova la chiave: prova con quella di prima, la stanza tiene la nuova (e la presa di prima del PC esce: 4001)");
  const vecchio = presa(r, "tel", { prove: [e.tel], nome: "chiave del QR" });
  await vecchio.aperta;
  check(await finche(() => vecchio.chiusa === 4403), "dopo il rinnovo, la chiave d'entrata del QR non entra più (chi ha fotografato il QR resta fuori)");
  for (const c of [tel, pc2]) c.chiudi();
});
await blocco(async () => {
  // C. allagare: rifacendo la presa non si azzerano i conti — sono della stanza, per ruolo
  const r = stanzaNuova(), pc = presa(r, "pc", { nome: "PC" });
  await pc.aperta; await sospendi(40);
  const frame = Buffer.alloc((1 << 20) - 64, 0x41);
  let prese = 0, chiuseEntrate = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 2500) {
    const x = presa(r, "tel"); await x.aperta; prese++;
    for (let i = 0; i < 40; i++) x.ws.send(frame);
    await sospendi(60);
    if (x.chiusa === 1013) chiuseEntrate++;
    x.chiudi();
  }
  await sospendi(300);
  const mb = pc.bin.reduce((n, b) => n + b.length, 0) / 1048576;
  check(mb <= 64 + 2, `C. ${prese} prese «tel» di fila, 40 frame da ~1 MB l'una: al PC al più il tetto della stanza (${mb.toFixed(0)} MB su 64 al minuto)`);
  pc.chiudi();
  // le entrate al minuto, per ruolo
  const r2 = stanzaNuova();
  const lista = [];
  const N = L.PONTE.entrateAlMinuto || 60;
  for (let i = 0; i < N + 5; i++) { const x = presa(r2, "tel"); lista.push(x); await x.aperta; }
  await sospendi(150);
  check(lista.length === N + 5 && lista.slice(-5).every((x) => x.chiusa === 1013), `oltre ${N} entrate al minuto nella stessa stanza: chiuse subito (1013)`);
  for (const x of lista) x.chiudi();
});
await blocco(async () => {
  // D. la stanza di una stazione: il PC del medico registra la sua chiave e quella della stazione
  const K = P.casuale(32), e = await P.chiaviEntra(K), r = stanzaNuova();
  const med = presa(r, "medico", { chiave: e.medico, altro: [e.stazione] });
  await med.aperta;
  const sta = presa(r, "stazione", { prove: [e.stazione] });
  await sta.aperta;
  check(await finche(() => sta.pari === true && med.pari === true), "D. la stazione entra con la sua prova");
  sta.ws.send("ping");
  const x = presa(r, "stazione", { nome: "estraneo stazione" });
  await x.aperta; x.chiudi(); await sospendi(80);
  med.ws.send(Buffer.alloc(64, 2)); await sospendi(80);
  check(sta.chiusa === null && sta.bin.length === 1 && med.pari === true, "D. un estraneo «stazione» entra ed esce: la stazione vera riceve il foglio, e il medico non la vede sparire");
  med.chiudi(); sta.chiudi();
});
await blocco(async () => {
  // il passaggio: i client della 3.86 (nessuna prova) in una stanza senza chiavi entrano come prima
  const r = stanzaNuova();
  const pc = presa(r, "pc"), tel = presa(r, "tel");
  await pc.aperta; await tel.aperta;
  await finche(() => tel.pari === true);
  tel.ws.send(Buffer.alloc(32, 3)); await sospendi(80);
  check(pc.bin.length === 1 && pc.chiusa === null, "il passaggio: un PC e un telefono della 3.86 (senza prova) in una stanza senza chiavi si parlano come prima");
  check(relay.eventi().some((x) => x.tipo === "entrata senza prova"), "…e il ripetitore lo scrive nel log (senza la stanza intera)");
  check(L.PONTE.senzaProva === true, "il taglio non è ancora arrivato: PONTE.senzaProva (worker/ponte-logica.js)");
  pc.chiudi(); tel.chiudi();
});

// ============================================== la stanza da sola (la revisione: stanza-probe)
sezione("la stanza da sola: il taglio, le attese, le scadenze, l'archivio");
// una Stanza con un io finto (come il Durable Object, senza rete): prese a mano, il tempo a mano
function stanzaFinta({ guasto = false, rotto = false } = {}) {
  const arch = new Map(), socks = [];
  const io = {
    archivio: { guasto, leggi: (k) => { if (rotto) throw new Error("io"); return arch.get(k) ?? null; }, scrivi: (k, v) => { if (rotto) throw new Error("io"); arch.set(k, structuredClone(v)); } },
    conti: new Map(), nota: () => {},
    tutte: () => socks, aperta: (w) => !w.chiusa, invia: (w, d) => w.rx.push(d),
    chiudi: (w, c) => { w.chiusa = c; }, leggi: (w) => w.st, scrivi: (w, s) => { w.st = s; }, battito: () => 0,
  };
  const s = new L.Stanza(io);
  const msg = (w) => w.rx.filter((x) => typeof x === "string").map((x) => { try { return JSON.parse(x); } catch { return {}; } });
  const sfida = (w) => [...msg(w)].reverse().find((m) => typeof m.sfida === "string")?.sfida;
  const entra = (ruolo, t = Date.now()) => { const w = { rx: [], st: null, chiusa: 0 }; socks.push(w); s.entra(w, ruolo, t); return w; };
  const prova = (w, chiavi, extra = {}, t = Date.now()) => s.messaggio(w, JSON.stringify({ prova: chiavi.map((c) => L.provaDi(c, sfida(w))), ...extra }), t);
  return { s, arch, entra, prova, msg, sfida, socks };
}
const chiaveB = () => P.b64u(P.casuale(32));
const taglio = (fn) => { const prima = L.PONTE.senzaProva; L.PONTE.senzaProva = false; try { fn(); } finally { L.PONTE.senzaProva = prima; } };
{
  // P1: dopo il taglio, la stazione (o il telefono) di una stanza dove il medico (il PC) non ha ancora dato la
  // sua chiave non esce con 4403: aspetta, e quando il medico la dà ha una sfida nuova ed entra
  taglio(() => {
    const { entra, prova, msg } = stanzaFinta();
    const sta = chiaveB(), med = chiaveB();
    const st = entra("stazione"); prova(st, [sta]);
    check(st.chiusa === 0 && st.st.aspetta === true, "P1. dopo il taglio, la stazione in una stanza senza la sua chiave non esce (4403): aspetta");
    check(msg(st)[0].obbligo === 1, "P1. …e la sfida dice che la prova ormai è obbligo (il PC sa che deve dare le chiavi dell'altro ruolo)");
    const m = entra("medico"); prova(m, [med], { chiave: med, altro: [sta] });
    check(m.chiusa === 0 && msg(st).filter((x) => x.sfida).length === 2, "P1. il medico entra e dà la chiave della stazione: la stazione che aspettava ha una sfida nuova");
    prova(st, [sta]);
    check(st.chiusa === 0 && st.st.provata && msg(st).some((x) => x.entrato === 0) && msg(st).some((x) => x.pari === true), "P1. …e con quella entra: si vedono");
    // chi aspetta da più di provaMs non esce (non è colpa sua), chi deve provare sì
    const t = Date.now(), { entra: e2, prova: p2 } = stanzaFinta();
    const tel = e2("tel", t); p2(tel, [chiaveB()], {}, t);
    const x = e2("pc", t);
    e2("pc", t + L.PONTE.provaMs + 1);
    check(tel.chiusa === 0 && x.chiusa === 4403, "P1. dopo provaMs: chi aspetta la sua chiave resta, chi doveva provare e non l'ha fatto esce (4403)");
  });
}
{
  // P2-2: chi sa solo il numero della stanza non consuma le entrate al minuto di chi ha la chiave
  const { entra, prova } = stanzaFinta();
  const k = chiaveB(), t = Date.now();
  prova(entra("pc", t), [k], { chiave: k }, t);
  const finte = [];
  for (let i = 0; i < (L.PONTE.entrateAlMinuto || 60) + 10; i++) finte.push(entra("pc", t));
  const vero = entra("pc", t); prova(vero, [k], {}, t);
  check(vero.chiusa === 0 && vero.st.provata, `P2-2. ${finte.length} entrate senza prova in un minuto: il PC vero entra lo stesso (le entrate si contano dopo la prova)`);
  check(finte.filter((w) => !w.chiusa).length <= (L.PONTE.inAttesaMax || 4), "P2-2. …e chi deve ancora provare, per ruolo, è al più PONTE.inAttesaMax (le più vecchie escono)");
}
{
  // P2-8: le chiavi d'entrata del telefono che il PC dà con una scadenza (quelle del QR) scadono da sole, nella stanza
  const { entra, prova, msg } = stanzaFinta();
  const k = chiaveB(), tq = chiaveB(), t = Date.now();
  prova(entra("pc", t), [k], { chiave: k, altro: [{ c: tq, fino: t + 60e3 }] }, t);
  const prima = entra("tel", t); prova(prima, [tq], {}, t);
  const dopo = entra("tel", t + 61e3); prova(dopo, [tq], {}, t + 61e3);
  check(prima.st.provata && !dopo.st.provata && !msg(dopo).some((m) => "entrato" in m), "P2-8. la chiave del QR entra nella sua finestra; dopo la scadenza (scritta nella stanza) non entra più — anche se il PC è spento");
  check(dopo.chiusa === 4403 && !dopo.st.aspetta, "P2-8. …e il telefono con la chiave scaduta esce con 4403 («Scollegato»: serve un QR nuovo), non aspetta muto per sempre");
}
{
  // P2-9: senza archivio (o con l'archivio che non risponde) la stanza non accetta nessuno — mai «nessuna chiave»
  const g = stanzaFinta({ guasto: true }), k = chiaveB();
  const w = g.entra("pc"); g.prova(w, [k], { chiave: k });
  check(w.chiusa === 1011 && !g.arch.size, "P2-9. l'archivio non c'è (Durable Object senza SQLite): 1011, nessuna chiave registrata in memoria");
  const r = stanzaFinta({ rotto: true });
  const w2 = r.entra("tel");
  check(w2.chiusa === 1011, "P2-9. l'archivio che non risponde: chi entra esce (1011), non «entra chiunque»");
  const src = leggiSe("../worker/ponte.js");
  check(!/mem\.(set|get)/.test(src) && /guasto/.test(src), "P2-9. worker/ponte.js: niente Map in memoria al posto dello SQLite");
}
{
  // P3: il PC che cambia la sua chiave d'entrata sa se la stanza l'ha scritta (e solo allora butta quella di prima)
  const { entra, prova, msg } = stanzaFinta();
  const k = chiaveB(), k2 = chiaveB();
  const a = entra("pc"); prova(a, [k], { chiave: k });
  const b = entra("pc"); prova(b, [k], { chiave: k2 });
  check(msg(a).some((m) => m.entrato === 0 && m.registrata === true) && msg(b).some((m) => m.entrato === 0 && m.registrata === true),
    "P3. la risposta dice «registrata»: il PC tiene la chiave di prima finché la stanza non conferma la nuova");
}

// ============================================================= il service worker vero del PC
const EXT = (f) => leggiSe("extension/" + f);
const GEST = "https://smarthealth.multimedica.it/sa4pso/";
async function pcVero({ locale = {}, cassa = new Map(), sessione = {} } = {}) {
  const urls = [];
  class Presa extends WebSocket { constructor(u) { super(u); urls.push(u); } }
  const area = (obj) => ({
    get: async (k) => { const o = {}; for (const x of k == null ? Object.keys(obj) : [].concat(k)) if (x in obj) o[x] = structuredClone(obj[x]); return o; },
    set: async (o) => { for (const [k, v] of Object.entries(o)) obj[k] = structuredClone(v); },
    remove: async (k) => { for (const x of [].concat(k)) delete obj[x]; },
  });
  const msg = [];
  const davanti = { id: 7, url: GEST + "menuPsoEpisodio.do?EPISODIO_ID=1", active: true, windowId: 1, index: 0 };
  const chrome = {
    storage: { local: area(locale), session: area(sessione), onChanged: { addListener() {} } },
    runtime: { onMessage: { addListener: (f) => msg.push(f) }, onStartup: { addListener() {} }, getURL: (p) => "chrome-extension://abc/" + p, getManifest: () => ({ version: "3.87.0" }) },
    tabs: { query: async () => [davanti], sendMessage: async () => ({ ok: true, dati: [{ ep: "1", nome: "ROSSI MARIO" }] }), create: async () => ({}), update: async () => ({}), get: async () => null, remove: async () => {},
      onRemoved: { addListener() {} }, onUpdated: { addListener() {} } },
    windows: { getLastFocused: async () => null },
  };
  const ctx = vm.createContext({
    chrome, WebSocket: Presa, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, console, structuredClone,
    self: {}, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {}, __salto: 0, PSA_CASSA: cassa,
    ordLeggi: async () => [], sulGestionale: (u) => String(u || "").startsWith(GEST), leggibileOrd: () => true,
    corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), KEY: (id) => "ref:" + id, REF_TTL: 6e5, stampaScelte: async () => ({ attiva: true }),
    ospite: async () => ({ ok: true }), stampaPdf: async () => ({ ok: true, esito: "stampato" }), ruotaDi: () => 0, STAMPA_PDF_MAX: 15e6,
  });
  vm.runInContext("const PONTE_HOST_FISSO = \"\";\nDate.now = ((v) => () => v() + globalThis.__salto)(Date.now);", ctx);
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "ponte-sw.js", "archivio.js", "stazione-sw.js"]) { const s = EXT(f); if (s) vm.runInContext(s, ctx, { filename: f }); }
  locale["ponte.host"] = relay.url;
  const ev = (c) => vm.runInContext(c, ctx);
  await ev("ponteCaricato");
  await ev("typeof staCaricato === 'undefined' ? null : staCaricato");
  const pagina = (m, sender = { url: "chrome-extension://abc/ponte.html" }) => new Promise((ok) => {
    let fatto = false;
    for (const f of msg) f(m, sender, (x) => { if (!fatto) { fatto = true; ok(x); } });
    setTimeout(() => { if (!fatto) ok(undefined); }, 3000);
  });
  return { ctx, ev, urls, locale, cassa, sessione, pagina, salta: (ms) => { ctx.__salto += ms; }, scheda: { url: GEST + "x", tab: { id: 7 } } };
}
// Un telefono in Node, col protocollo vero: saluto, sessione, comandi, la prova d'entrata e il rinnovo della chiave
function telNode(stanza, k, dev) {
  const t = { k, dev, prossima: null, risposte: [], saluti: [], canale: null, id: 0, qrStanza: stanza };
  t.entra = async () => [(await P.chiaviEntra(t.k)).tel, ...(t.prossima ? [(await P.chiaviEntra(t.prossima)).tel] : []), ...(t.vecchia ? [t.vecchia] : [])];
  t.apri = async () => {
    t.p = presa(stanza, "tel", { prove: await t.entra() });
    t.p.ws.on("message", async (d, b) => {
      if (!b) return;
      const f = new Uint8Array(d), h = P.leggiTestata(f);
      if (!h) return;
      if (h.tipo === P.TIPO.SALUTO_PC) {
        for (const kk of [t.prossima, t.k].filter(Boolean)) { try { t.saluti.push({ k: kk, ...(await P.apri((await P.chiaviCoppia(kk)).salutoPc, f, P.TIPO.SALUTO_PC)).dati }); break; } catch { /* altra */ } }
      } else if (t.canale) { try { t.risposte.push(await t.canale.decifra(f)); } catch { /* non è per noi */ } }
    });
    await t.p.aperta;
    return finche(() => t.p.pari === true, 4000);
  };
  t.saluta = async (extra = {}, kk = t.prossima || t.k) => {
    const n = P.casuale(16), ch = await P.chiaviCoppia(kk);
    t.p.ws.send(await P.sigilla(ch.salutoTel, P.TIPO.SALUTO_TEL, 0, { v: 1, n: P.b64u(n), dev: t.dev, entra: 1, ...extra }));
    await finche(() => t.saluti.some((x) => x.eco === P.b64u(n)), 1500);
    const s = t.saluti.find((x) => x.eco === P.b64u(n));
    if (s && s.n) {
      t.canale = P.canaleTel(await P.chiaviSessione(s.k, n, P.daB64u(s.n))); t.nTel = P.b64u(n); t.nPc = s.n;
      if (t.prossima && s.k === t.prossima) { t.vecchia = (await P.chiaviEntra(t.k)).tel; t.k = t.prossima; t.prossima = null; }
    }
    return s || null;
  };
  t.chiedi = async (cmd, args = {}) => {
    const id = ++t.id;
    t.p.ws.send(await t.canale.cifra({ id, cmd, ...args }));
    await finche(() => t.risposte.some((x) => x.re === id), 2500);
    return t.risposte.find((x) => x.re === id) || null;
  };
  t.rinnova = async () => {
    const e = await P.coppiaEcdh();
    const r = await t.chiedi("rinnova", { pub: P.b64u(e.pub), rq: P.b64u(P.casuale(12)), auto: true });
    if (!r || !r.ok) return r;
    const pubPc = P.daB64u(r.dati.pub);
    t.prossima = await P.rinnova(t.k, e.privata, pubPc, e.pub, pubPc, P.legame(t.nTel, t.nPc, t.qrStanza));
    return r;
  };
  t.chiudi = () => t.p && t.p.chiudi();
  return t;
}

sezione("il PC vero non diventa sordo (pc-sordo)");
await blocco(async () => {
  const pc = await pcVero();
  const r = await pc.pagina({ t: "ponteAssocia" });
  const k = P.leggiFrammento(new URL(r.qr).hash).k, stanza = (await P.chiaviCoppia(k)).stanza;
  await finche(() => pc.ev("pt.presa.su"));
  check(pc.urls.length >= 1 && pc.urls.every((u) => !u.includes("#") && !/[?&](c|p|a|k|chiave|token)=/.test(u)), "la presa del PC: nell'indirizzo solo la stanza e il ruolo (le chiavi d'entrata non viaggiano mai nell'indirizzo)");
  const tel = telNode(stanza, k, P.b64u(P.casuale(16)));
  check(await tel.apri(), "il telefono entra con la sua prova (il PC ha dato alla stanza la sua chiave d'entrata)");
  check(!!(await tel.saluta()) && (await tel.chiedi("ciao"))?.ok, "il saluto e il «ciao» del telefono hanno risposta");
  const x = presa(stanza, "pc", { nome: "estraneo" });
  await x.aperta; await sospendi(50); x.chiudi(); await sospendi(150);
  check(!!(await tel.saluta()), "un estraneo «pc» entrato e uscito (50 ms): il saluto nuovo del telefono ha ancora risposta");
  check(pc.ev("pt.presa.su") === true && pc.ev("pt.presa.pari") === true, "e la presa del PC è su, col telefono dall'altra parte");
  tel.chiudi();
  await pc.ev("pt.presa.ferma()");
});

sezione("il QR non è una chiave per sempre (pc-cambio)");
await blocco(async () => {
  const pc = await pcVero();
  const r = await pc.pagina({ t: "ponteAssocia" });
  const k = P.leggiFrammento(new URL(r.qr).hash).k, stanza = (await P.chiaviCoppia(k)).stanza;
  await finche(() => pc.ev("pt.presa.su"));
  const devA = P.b64u(P.casuale(16)), devB = P.b64u(P.casuale(16));
  const A = telNode(stanza, k, devA);
  await A.apri(); await A.saluta(); await A.chiedi("ciao");
  check(pc.locale["ponte.coppia"].dev === devA && !("k" in pc.locale["ponte.coppia"]), "il telefono A (il medico) entra col QR; su storage.local niente chiave");
  // dentro la finestra del QR, «Usa questo telefono» vale (la Fotocamera, poi l'app della Home)
  const B = telNode(stanza, k, devB);
  await B.apri();
  const sb = await B.saluta({ cambio: true });
  check(!!sb && !!sb.n && pc.locale["ponte.coppia"].dev === devB, "nella finestra del QR, «Usa questo telefono» da B: il PC passa a B");
  const st = await pc.pagina({ t: "ponteStato" });
  check(!!st.stato.cambiato && /iPhone cambiato/.test((st.stato.avviso || {}).testo || "") && st.stato.registro.some((x) => /iPhone cambiato/.test(x.testo)),
    "…e lo dice in vista: l'avviso per il pannello e la pagina iPhone, e il registro");
  // B torna A (stessa cosa, ancora nella finestra: A, uscito con 4001, rientra); poi A rinnova la chiave
  check(A.p.chiusa === 4001, "(A, davanti, è uscito dalla stanza con 4001: «Aperto su un altro dispositivo»)");
  B.chiudi();
  await A.apri();
  const sa = await A.saluta({ cambio: true });
  check(!!sa && sa.n && pc.locale["ponte.coppia"].dev === devA, "(A si riprende il posto, sempre nella finestra)");
  await A.chiedi("ciao");
  const rn = await A.rinnova();
  check(rn && rn.ok && !!A.prossima, "A chiede la chiave nuova (ECDH dentro la sessione): il PC risponde con la sua chiave pubblica");
  const s2 = await A.saluta();
  check(!!s2 && !!s2.n && !A.prossima && (await A.chiedi("ciao"))?.ok, "il primo saluto con la chiave nuova: il PC la fa sua, e la sessione va");
  check(pc.locale["ponte.coppia"].gen === 1 && !!pc.locale["ponte.coppia"].rinnovata, "il PC: la chiave dell'associazione rinnovata (gen 1)");
  // ancora nella finestra: B (che ha solo il QR) chiede il posto — e A, con la chiave nuova, se lo riprende
  const B2 = telNode(stanza, k, devB);
  await B2.apri();
  const sb2 = await B2.saluta({ cambio: true });
  check(!!sb2 && !!sb2.n && pc.locale["ponte.coppia"].dev === devB, "nella finestra, dopo il rinnovo: B col QR chiede il posto, e il PC torna alla chiave del QR per lui");
  // (B, un'app vera, rinnova anche lui la sua chiave)
  await B2.chiedi("ciao");
  check((await B2.rinnova())?.ok && !!(await B2.saluta())?.n && !B2.prossima, "(B rinnova la sua chiave: il PC la fa sua)");
  B2.chiudi(); await A.apri();
  const no = await A.saluta();
  check(!!no && no.no === "altro telefono", "A (la chiave rinnovata) si sente dire «un altro telefono» (e non resta senza risposta)");
  const ri = await A.saluta({ cambio: true });
  check(!!ri && !!ri.n && pc.locale["ponte.coppia"].dev === devA && (await A.chiedi("ciao"))?.ok, "…e con «Usa questo telefono» si riprende il posto, con la sua chiave");
  // finita la finestra del QR: un mese dopo, B (la foto del QR) chiede il cambio
  pc.salta(30 * 864e5);
  await pc.ev("ponteControlla()");
  await sospendi(300);
  const C = telNode(stanza, k, devB);
  const entrato = await C.apri();
  const sc = entrato ? await C.saluta({ cambio: true }) : null;
  check(!sc && pc.locale["ponte.coppia"].dev === devA, `un mese dopo, la foto del QR: ${entrato ? "nessuna risposta al cambio" : "non entra nemmeno nella stanza"}, il PC resta di A`);
  // e la foto del QR insieme ai byte del ponte (il dev di A): niente sessione, la chiave non è più quella del QR
  const D = telNode(stanza, k, devA);
  const dentro = await D.apri();
  const sd = dentro ? await D.saluta() : null;
  check(!sd, "la chiave del QR e il dev di A (letti dai byte): nessuna sessione — la chiave dell'associazione non è più quella del QR");
  // A, con la chiave nuova, rientra (anche nella stanza: la sua chiave d'entrata è quella nuova)
  A.chiudi(); await sospendi(100);
  // (P2-1: finita la finestra, il PC è nella stanza della chiave nuova — quella di A)
  const A2 = telNode((await P.chiaviCoppia(A.k)).stanza, A.k, devA); A2.vecchia = A.vecchia; A2.qrStanza = stanza;
  check(await A2.apri() && !!(await A2.saluta()) && (await A2.chiedi("ciao"))?.ok, "A, con la chiave nuova, rientra e lavora");
  // il cambio turno: un altro utente nel gestionale
  await pc.pagina({ t: "ponteOperatore", nome: "BIANCHI DOTT. ANNA" }, pc.scheda);
  if (!pc.locale["ponte.coppia"].operatore) await pc.pagina({ t: "ponteOperatore", nome: "ROSSI DOTT. LUCA" }, pc.scheda);
  const prima = pc.locale["ponte.coppia"].operatore;
  await pc.pagina({ t: "ponteOperatore", nome: prima === "VERDI DOTT. CARLA" ? "NERI DOTT. PIO" : "VERDI DOTT. CARLA" }, pc.scheda);
  check(!!pc.locale["ponte.coppia"].pausa, `il cambio turno: entra un altro utente nel gestionale (l'associazione era di ${prima}) — l'iPhone in pausa`);
  await A2.saluta();
  const ciao = await A2.chiedi("ciao"), paz = await A2.chiedi("pazienti");
  check(ciao?.ok && /altro utente/.test(ciao.dati.pausa || "") && paz && !paz.ok && /Sul PC è entrato un altro utente: riconferma sul PC/.test(paz.errore),
    "in pausa: il «ciao» lo dice, una lettura è rifiutata con «Sul PC è entrato un altro utente: riconferma sul PC»");
  check(ciao?.ok && !("operatore" in ciao.dati), "P3. in pausa il «ciao» non dice chi è entrato nel gestionale (nessun nome al telefono)");
  const cs = await A2.chiedi("cartellaSalva", { ep: "1", rq: P.b64u(P.casuale(12)) });
  check(cs && !cs.ok && cs.pausa === true, "…e anche una scrittura");
  check((await pc.pagina({ t: "ponteRiconferma" }))?.ok && !pc.locale["ponte.coppia"].pausa, "«Riconferma l'iPhone» sulla pagina iPhone: l'associazione è di chi c'è adesso");
  await A2.saluta();
  check((await A2.chiedi("pazienti"))?.ok, "riconfermato: il telefono legge di nuovo");
  // «Dimentica i dati…» chiude la sessione (l'associazione resta)
  await pc.ev("ponteDimentica()");
  check(!pc.ev("pt.sessione") && !!pc.locale["ponte.coppia"], "«Dimentica i dati…»: la sessione col telefono finisce, l'associazione resta");
  // «Scollega» sul telefono: anche il PC chiude l'associazione
  await A2.saluta();
  await A2.chiedi("scollega");
  await sospendi(150);
  check(!pc.locale["ponte.coppia"] && !pc.cassa.has("ponte"), "«Scollega» sul telefono: anche sul PC l'associazione finisce (e la chiave esce dalla cassa)");
  A2.chiudi(); C.chiudi(); D.chiudi(); B.chiudi();
  await pc.ev("pt.presa.ferma()");
});
await blocco(async () => {
  // una coppia della 3.86 (la chiave in storage.local): al primo avvio va nella cassa, e il telefono di prima entra come sempre
  const K = P.casuale(32), dev = P.b64u(P.casuale(16)), stanza = (await P.chiaviCoppia(K)).stanza;
  const pc = await pcVero({ locale: { "ponte.coppia": { k: P.b64u(K), creata: Date.now() - 864e5, usata: true, dev, nTel: "" } } });
  check(!("k" in pc.locale["ponte.coppia"]) && pc.locale["ponte.coppia"].stanza === stanza && pc.cassa.get("ponte")?.k?.extractable === false,
    "una coppia della 3.86: la chiave va nella cassa (CryptoKey non estraibile) e via da storage.local; la stanza è la stessa");
  await pc.ev("ponteAvvia()");
  await finche(() => pc.ev("pt.presa.su"));
  const vecchio = presa(stanza, "tel");   // un telefono della 3.86: senza prova
  await vecchio.aperta;
  await finche(() => vecchio.pari === true, 3000);
  const ch = await P.chiaviCoppia(K), n = P.casuale(16);
  vecchio.ws.send(await P.sigilla(ch.salutoTel, P.TIPO.SALUTO_TEL, 0, { v: 1, n: P.b64u(n), dev }));
  await finche(() => vecchio.bin.length > 0, 2000);
  let ok = false;
  for (const f of vecchio.bin) { try { ok = ok || !!(await P.apri(ch.salutoPc, f, P.TIPO.SALUTO_PC)).dati.n; } catch { /* no */ } }
  check(ok, "il passaggio: il telefono della 3.86 (senza prova, senza rinnovo) entra e ha la sua sessione, senza un QR nuovo");
  vecchio.chiudi();
  await pc.ev("pt.presa.ferma()");
});
sezione("la cassa che non risponde non cancella niente (P2-5)");
// una cassa che si può guastare: `rotta.guasta` — ogni lettura e scrittura fallisce (un IndexedDB che non risponde)
const cassaRotta = () => {
  const m = new Map();
  const no = () => { if (r.guasta) throw new Error("IndexedDB non risponde"); };
  const r = { guasta: false, soloLettura: false, m, get: (k) => { no(); if (r.soloLettura) throw new Error("lettura"); return m.get(k); },
    set: (k, v) => { no(); m.set(k, v); return r; }, delete: (k) => { no(); return m.delete(k); }, has: (k) => m.has(k) };
  return r;
};
await blocco(async () => {
  const rotta = cassaRotta();
  const pc = await pcVero({ cassa: rotta });
  await pc.pagina({ t: "ponteAssocia" });
  await pc.ev("pt.presa.ferma()");
  rotta.guasta = true;
  pc.ev("pt.cassaDi = ''");
  await pc.ev("ponteAvvia(false)");
  check(!!pc.locale["ponte.coppia"] && rotta.m.has("ponte") && !!pc.ev("pt.coppia"), "P2-5. il PC: la cassa che non risponde all'avvio — la coppia resta (su disco, nella cassa, in memoria)");
  rotta.guasta = false;
  await pc.ev("ponteAvvia(false)");
  check(!!pc.ev("pt.k") && !!pc.locale["ponte.coppia"], "P2-5. …e quando risponde di nuovo, tutto come prima");
  // la coppia della 3.86: `k` esce da storage.local solo se la cassa, riletta, ce l'ha
  const r2 = cassaRotta(); r2.soloLettura = true;
  const K = P.casuale(32);
  const pc2 = await pcVero({ cassa: r2, locale: { "ponte.coppia": { k: P.b64u(K), creata: Date.now() - 864e5, usata: true, dev: P.b64u(P.casuale(16)), nTel: "" } } });
  check(typeof pc2.locale["ponte.coppia"]?.k === "string", "P2-5. la coppia della 3.86 con la cassa che non si rilegge: la chiave resta su storage.local (si riprova), la coppia non se ne va");
  // la stazione (il PC del medico) e la stazione stessa: lo stesso
  const r3 = cassaRotta(); r3.soloLettura = true;
  const pc3 = await pcVero({ cassa: r3, locale: { "stazione.coppia": { k: P.b64u(P.casuale(32)), nome: "Infermeria", creata: Date.now() - 864e5 },
    "stazione.qui": { k: P.b64u(P.casuale(32)), conferma: Date.now() - 864e5, creata: Date.now() - 864e5 } } });
  await pc3.ev("stmAvvia(false)"); await pc3.ev("stzAvvia(false)");
  check(typeof pc3.locale["stazione.coppia"]?.k === "string" && typeof pc3.locale["stazione.qui"]?.k === "string",
    "P2-5. la stazione (dalle due parti) con la cassa che non risponde: niente cancellato");
});
sezione("il rinnovo della chiave: solo nella sessione del QR, e legato a lei (P2-3)");
await blocco(async () => {
  const pc = await pcVero();
  const r = await pc.pagina({ t: "ponteAssocia" });
  const k = P.leggiFrammento(new URL(r.qr).hash).k, stanza = (await P.chiaviCoppia(k)).stanza;
  await finche(() => pc.ev("pt.presa.su"));
  const A = telNode(stanza, k, P.b64u(P.casuale(16)));
  await A.apri(); await A.saluta(); await A.chiedi("ciao");
  // un K' fatto con un'altra sessione (chi ha K e sta in mezzo: i numeri di un'altra sessione) non è quello del PC
  const nVero = A.nTel;
  A.nTel = P.b64u(P.casuale(16));
  const rx = await A.rinnova();
  A.nTel = nVero;
  check(rx && rx.ok && !(await A.saluta()) && !pc.locale["ponte.coppia"].rinnovata, "P2-3. K' legato alla sessione: con i numeri di un'altra sessione la chiave nuova non è quella del PC (nessun saluto)");
  A.prossima = null;
  await A.saluta(); await A.chiedi("ciao");
  check((await A.rinnova())?.ok && !!(await A.saluta())?.n && !A.prossima && !!pc.locale["ponte.coppia"].rinnovata, "P2-3. …con quelli di questa sessione sì: il rinnovo, nella sessione del QR");
  await A.chiedi("ciao");
  const di2 = await A.rinnova();
  check(di2 && !di2.ok && !A.prossima, "P2-3. un secondo rinnovo, fatto il primo: rifiutato («Rinnovo non previsto»)");
  A.chiudi();
  await pc.ev("pt.presa.ferma()");
  // finita la finestra del QR senza rinnovo (il telefono in sottofondo subito dopo il QR): il rinnovo si fa ancora, ma
  // solo per il telefono che è entrato nella finestra — chi ha fotografato il QR (un altro dev) non apre una sessione, e
  // quindi non si fa una chiave sua. (Prima della correzione del QR il rinnovo non si faceva più per nessuno: il telefono
  // del medico, tornato dopo la finestra, restava fuori — 4403, «Serve un QR nuovo».)
  const pc2 = await pcVero();
  const r2 = await pc2.pagina({ t: "ponteAssocia" });
  const k2 = P.leggiFrammento(new URL(r2.qr).hash).k, st2 = (await P.chiaviCoppia(k2)).stanza;
  await finche(() => pc2.ev("pt.presa.su"));
  const B = telNode(st2, k2, P.b64u(P.casuale(16)));
  await B.apri(); await B.saluta(); await B.chiedi("ciao");
  pc2.salta(7 * 60e3);
  const C = telNode(st2, k2, P.b64u(P.casuale(16)));
  await C.apri();
  const nc = await C.saluta();
  check(!!nc && nc.no === "altro telefono" && !nc.n, "P2-3. finita la finestra del QR, chi ha fotografato il QR (un altro telefono): «altro telefono», nessuna sessione — nessun rinnovo per lui");
  C.chiudi();
  await B.apri(); await B.saluta(); await B.chiedi("ciao");
  const rb = await B.rinnova();
  check(rb && rb.ok && !!(await B.saluta())?.n && !B.prossima && !!pc2.locale["ponte.coppia"].rinnovata,
    "P2-3. …il telefono entrato nella finestra, che il rinnovo non l'aveva finito: fuori dalla finestra lo finisce, nella sua sessione");
  B.chiudi();
  await pc2.ev("pt.presa.ferma()");
});
sezione("rinnovata la chiave, la coppia cambia stanza (P2-1)");
await blocco(async () => {
  // una coppia migrata dalla 3.86 (il numero della sua stanza è negli indirizzi di mesi): rinnovata, il PC passa
  // subito alla stanza che nasce da K' e ci registra la sua chiave; un estraneo che conosce solo il numero di prima
  // lì non trova nessuno — e nella stanza nuova non può prenotarsi il posto (non ne sa il numero)
  const K = P.casuale(32), dev = P.b64u(P.casuale(16)), vecchiaStanza = (await P.chiaviCoppia(K)).stanza;
  const pc = await pcVero({ locale: { "ponte.coppia": { k: P.b64u(K), creata: Date.now() - 864e5, usata: true, dev, nTel: "" } } });
  await pc.ev("ponteAvvia()");
  await finche(() => pc.ev("pt.presa.su"));
  const A = telNode(vecchiaStanza, K, dev);
  await A.apri(); await A.saluta(); await A.chiedi("ciao");
  // (il telefono ha detto di saper provare: il PC rientra con la sua chiave; poi il rinnovo, da una presa entrata)
  await sospendi(300); A.chiudi(); await A.apri(); await A.saluta(); await A.chiedi("ciao");
  check((await A.rinnova())?.ok && !!(await A.saluta())?.n && !A.prossima, "la coppia migrata si rinnova alla sua prima sessione 3.87");
  const nuova = (await P.chiaviCoppia(A.k)).stanza;
  check(await finche(() => pc.ev("pt.presa.su") && pc.ev("pt.presa.url").includes(`r=${nuova}&`), 4000) && nuova !== vecchiaStanza,
    "P2-1. …e il PC passa subito alla stanza che nasce dalla chiave nuova (quella di prima, vista negli indirizzi, non porta più a lui)");
  const x = presa(vecchiaStanza, "pc", { chiave: (await P.chiaviEntra(P.casuale(32))).pc });
  await x.aperta; await sospendi(150);
  A.chiudi();
  const A2 = telNode(nuova, A.k, dev); A2.vecchia = A.vecchia;
  check(nuova !== vecchiaStanza && await A2.apri() && !!(await A2.saluta()) && (await A2.chiedi("ciao"))?.ok, "P2-1. il telefono trova il PC nella stanza nuova, e lavora — chi sta nella stanza di prima non tocca niente");
  x.chiudi(); A2.chiudi();
  await pc.ev("pt.presa.ferma()");
  // una coppia nuova: nella finestra del QR resta nella stanza del QR (il cambio di telefono si fa lì), poi passa
  const pc2 = await pcVero();
  const r = await pc2.pagina({ t: "ponteAssocia" });
  const k = P.leggiFrammento(new URL(r.qr).hash).k, qrStanza = (await P.chiaviCoppia(k)).stanza;
  await finche(() => pc2.ev("pt.presa.su"));
  const B = telNode(qrStanza, k, P.b64u(P.casuale(16)));
  await B.apri(); await B.saluta(); await B.chiedi("ciao"); await B.rinnova(); await B.saluta();
  const kSt = (await P.chiaviCoppia(B.k)).stanza;
  check(kSt !== qrStanza && pc2.ev("pt.presa.url").includes(`r=${qrStanza}&`), "P2-1. una coppia nuova, rinnovata nella finestra del QR: il PC resta nella stanza del QR finché la finestra c'è");
  pc2.salta(7 * 60e3);
  await pc2.ev("ponteAvvia()");
  check(kSt !== qrStanza && await finche(() => pc2.ev("pt.presa.url").includes(`r=${kSt}&`), 3000), "P2-1. …finita la finestra, passa alla stanza della chiave nuova");
  B.chiudi();
  await pc2.ev("pt.presa.ferma()");
});
await blocco(async () => {
  // P3: il «ciao» del PC in pausa non porta il nome di chi è entrato nel gestionale
  const pc = await pcVero();
  await pc.ev("chrome.storage.session.set({ [PONTE_OPERATORE]: { nome: 'VERDI DOTT. CARLA', ts: Date.now() } })");
  pc.ev("pt.coppia = { id: 'x', pausa: { ts: Date.now(), operatore: 'VERDI DOTT. CARLA' } }");
  const chi = await pc.ev("ponteChiSono()");
  pc.ev("pt.coppia = null");
  check(!!chi.pausa && !("operatore" in chi), "P3. il «ciao» del PC in pausa: nessun nome al telefono (né di chi è entrato, né di prima)");
});
await blocco(async () => {
  // una coppia della 3.86 che prende il posto di una del QR (la stessa coppia su disco, con la chiave della 3.86): la sua
  // chiave non è quella del QR — il PC dà alla stanza la chiave del telefono senza scadenza (prima restava suQr)
  const pc = await pcVero();
  await pc.pagina({ t: "ponteAssocia" });
  await finche(() => pc.ev("pt.presa.su"));
  const kb = P.b64u(P.casuale(32)), telKb = (await P.chiaviEntra(P.daB64u(kb))).tel;
  await pc.ev(`(async () => { const c = (await chrome.storage.local.get("ponte.coppia"))["ponte.coppia"]; const { id, gen, stanza, ...resto } = c; await chrome.storage.local.set({ "ponte.coppia": { ...resto, usata: true, k: "${kb}" } }); await ponteAvvia(); })()`);
  pc.salta(10 * 60e3);
  await pc.ev("ponteAvvia()");
  check(pc.locale["ponte.coppia"].suQr === false && new RegExp(`[=,]${telKb}(&|$)`).test(pc.ev("ponteUrlPresa()")),
    "una coppia migrata dalla 3.86 sopra una del QR: la chiave del telefono va alla stanza senza scadenza, anche dopo la finestra");
  await pc.ev("pt.presa.ferma()");
});
sezione("il taglio (P1): le coppie di prima e le stazioni non restano fuori");
await blocco(async () => {
  // una coppia della 3.86 migrata, il cui telefono non ha ancora detto di saper provare (telProva no), dopo il taglio:
  // il PC dà alla stanza la chiave del telefono quando la sfida dice «obbligo» — il telefono (aggiornato) entra
  const prima = L.PONTE.senzaProva;
  L.PONTE.senzaProva = false;
  try {
    const K = P.casuale(32), dev = P.b64u(P.casuale(16)), stanza = (await P.chiaviCoppia(K)).stanza;
    const pc = await pcVero({ locale: { "ponte.coppia": { k: P.b64u(K), creata: Date.now() - 864e5, usata: true, dev, nTel: "" } } });
    const tel = telNode(stanza, K, dev);
    const presaTel = tel.apri();   // (prima del PC: aspetta)
    await sospendi(150);
    await pc.ev("ponteAvvia()");
    check(await presaTel && tel.p.chiusa === null, "dopo il taglio, il telefono di una coppia migrata (il PC non aveva mai dato la sua chiave alla stanza) entra quando entra il PC");
    check(!!(await tel.saluta()) && (await tel.chiedi("ciao"))?.ok, "…e lavora");
    tel.chiudi();
    await pc.ev("pt.presa.ferma()");
    // la stazione: nella stanza dell'abbinamento il medico dà la sua chiave (`a`), nella stanza di sempre `q`
    const o = P.casuale(32), e = await P.chiaviEntra(o);
    for (const [altro, nome] of [[true, "della stanza dell'abbinamento («a»)"], [false, "di sempre, prima che la stazione abbia detto di saper provare («q»)"]]) {
      const r = stanzaNuova();
      const sta = presa(r, "stazione", { prove: [e.stazione] });
      await sta.aperta; await sospendi(80);
      pc.ev(`globalThis.__med = new PresaWs("medico", {}); __med.tieni(staUrl(${JSON.stringify(relay.url)}, "${r}", "medico", ${JSON.stringify(e)}, ${altro}), null)`);
      check(await finche(() => sta.pari === true, 3000) && sta.chiusa === null, `dopo il taglio, la stazione entra nella stanza ${nome}`);
      pc.ev("__med.chiudi()"); sta.chiudi();
    }
    check(/staUrl\(host, ab\.stanza, "medico", await PonteCripto\.chiaviEntra\(o\.s\), true\)/.test(EXT("stazione-sw.js")), "(e il PC del medico, nella stanza dell'abbinamento, dà la chiave della stazione: stazione-sw.js)");
  } finally { L.PONTE.senzaProva = prima; }
});
await blocco(async () => {
  // P2-8: le chiavi d'entrata del telefono che vengono dal QR, il PC le dà alla stanza con la loro scadenza
  const pc = await pcVero();
  const r = await pc.pagina({ t: "ponteAssocia" });
  const k = P.leggiFrammento(new URL(r.qr).hash).k, telQr = (await P.chiaviEntra(k)).tel;
  await finche(() => pc.ev("pt.presa.su"));
  const fino = pc.locale["ponte.coppia"].creata + 6 * 60e3;
  check(pc.ev("pt.presa.url").includes(`${telQr}~${fino}`), "P2-8. la chiave d'entrata del telefono che viene dal QR: alla stanza con la sua scadenza (la fine della finestra), che la stanza tiene da sé");
  await pc.ev("pt.presa.ferma()");
  pc.salta(7 * 60e3);
  await pc.ev("ponteAvvia(false)");
  check(!pc.ev("ponteUrlPresa()").includes(telQr), "P2-8. …e finita la finestra, una chiave che è ancora quella del QR (mai rinnovata) il PC non la dà più");
});
await blocco(async () => {
  // P3: la chiave d'entrata di prima del PC resta finché la stanza non dice di tenere quella nuova (mai a un'ora)
  const pc = await pcVero();
  const r = await pc.pagina({ t: "ponteAssocia" });
  const k = P.leggiFrammento(new URL(r.qr).hash).k, stanza = (await P.chiaviCoppia(k)).stanza;
  await finche(() => pc.ev("pt.presa.su"));
  const A = telNode(stanza, k, P.b64u(P.casuale(16)));
  await A.apri(); await A.saluta(); await A.chiedi("ciao"); await A.rinnova(); await A.saluta();
  check(await finche(() => !pc.ev("pt.vecchia") && !pc.cassa.get("ponte").vecchia, 3000), "P3. il PC rinnovato: la stanza dice «registrata», e solo allora la chiave d'entrata di prima esce dalla cassa");
  A.chiudi();
  await pc.ev("pt.presa.ferma()");
  // una «vecchia» che la stanza non ha confermato: resta, anche due giorni dopo (il PC era spento)
  const x = pc.cassa.get("ponte");
  pc.cassa.set("ponte", { ...x, vecchia: { entra: P.b64u(P.casuale(32)), fino: Date.now() + 1000 } });
  pc.ev("pt.cassaDi = ''");
  pc.salta(2 * 864e5);
  await pc.ev("ponteAvvia(false)");
  check(!!pc.cassa.get("ponte").vecchia && !!pc.ev("pt.vecchia"), "P3. …una non ancora confermata resta anche due giorni dopo: il PC spento a lungo non resta fuori dalla sua stanza");
});

sezione("la stazione di stampa");
await blocco(async () => {
  const Ks = P.casuale(32);
  const pc = await pcVero({ locale: { "stazione.coppia": { k: P.b64u(Ks), nome: "Infermeria", dal: Date.now() - 864e5, via: "telefono", codice: "123 456" } } });
  await pc.ev("stmAvvia(false)");
  check(!("k" in pc.locale["stazione.coppia"]) && pc.cassa.get("stazione.coppia")?.k?.extractable === false, "la chiave della stazione (3.86, su storage.local) va nella cassa, non estraibile");
  // (3.92: nell'elenco delle stazioni, la stessa coppia)
  const X = "[...stm.stazioni.values()][0]";
  check(pc.ev(`${X}.coppia.cassa`) === "stazione.coppia" && !!pc.locale["stazione.coppie"], "…e la coppia di prima entra nell'elenco delle stazioni, con quella chiave");
  // «riparti» legato alla sessione (F8)
  pc.ev(`${X}.sessione = { canale: null, n: "NUMEROSALUTO1234" }`);
  const chs = await P.chiaviCoppia(Ks);
  const riparti = async (extra) => pc.ev(`stmRicevi`)(pc.ev(X), await P.sigilla(chs.salutoPc, P.TIPO.SALUTO_PC, 0, { v: 1, riparti: true, ...extra }));
  await riparti({});
  check(!!pc.ev(`${X}.sessione`), "un «riparti» senza il numero della sessione (rimandato, vecchio): la sessione resta — il foglio in viaggio non si ferma");
  await riparti({ eco: "UNALTROSALUTO000" });
  check(!!pc.ev(`${X}.sessione`), "…né con il numero di un'altra sessione");
  await riparti({ eco: "NUMEROSALUTO1234" });
  check(!pc.ev(`${X}.sessione`), "con il numero di questa sessione sì: la stazione si è davvero riavviata");
  // niente sostituzioni in silenzio (F4/P2-6): dalla 3.92 un'altra stazione si AGGIUNGE (lì non va niente finché il
  // medico non la sceglie); una che non risponde non si collega, e quella di prima resta com'era
  pc.ev("STA_ATTESA.abbina = 400");
  const e = await webcrypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const pub = new Uint8Array(await webcrypto.subtle.exportKey("raw", e.publicKey));
  const offerta = `${P.b64u(pub)}.${P.b64u(P.casuale(16))}.${Date.now() + 4 * 60e3}`;
  const r = await pc.ev("stazioneCollega")({ sta: offerta, nome: "Finta" });
  check(r && !r.ok && !r.conferma && pc.ev("stmAttive()").length === 1 && pc.ev("stmAttive()")[0].nome === "Infermeria" && !pc.ev("stazioneChiesta()"),
    "il telefono inquadra il QR di un'altra stazione che non risponde: niente collegato, niente sostituito");
  check(pc.ev("stazioneDelTelefono()") === "Infermeria", "«Scollega l'iPhone» sa della stazione collegata dal telefono (la pagina chiede se scollegarla)");
  await pc.ev(`${X}.presa.ferma()`);
});

sezione("il sito che divide l'origine con l'app del telefono");
{
  const h = leggiSe("../public/_headers");
  const csp = (/Content-Security-Policy:\s*(.+)/i.exec(h) || [])[1] || "";
  const script = (/script-src ([^;]+)/.exec(csp) || [])[1] || "";
  check(/^\/\*\s*$/m.test(h) && script.trim() === "'self'" && /object-src 'none'/.test(csp) && /frame-ancestors 'none'/.test(csp) && /base-uri 'self'/.test(csp),
    `le pagine di EKG Atlas hanno una CSP stretta (public/_headers): solo i loro script, niente in linea, niente da fuori (script-src ${script || "—"})`);
  check(/camera=\(self\)/.test(L.intestazioniApp("https://x/ponte/")["permissions-policy"]), "…e /ponte/ tiene le sue (la fotocamera per il QR): le mette il Worker, prima di queste");
}

// ======================================================================= il registro dei PC
sezione("il registro dei PC (⋯ → Dispositivi): annuncio, lettura con prova, scadenza, tetti");
await blocco(async () => {
  const rel = await avviaRelay({ ipProva: true });
  const posta = (p, corpo, ip = "10.0.0.1") => fetch(rel.url + p, { method: "POST", body: typeof corpo === "string" ? corpo : JSON.stringify(corpo), headers: { "content-type": "text/plain", "x-prova-ip": ip } });
  const idN = () => P.b64u(P.casuale(16));
  const tag = () => P.b64u(P.casuale(16));
  // una stanza con le chiavi d'entrata (il PC le registra entrando), e la prova di lettura del telefono
  const K = P.casuale(32), e = await P.chiaviEntra(K), stanza = (await P.chiaviCoppia(K)).stanza;
  const pcWs = new WsNode(`${rel.url.replace(/^http/, "ws")}/ponte/ws?r=${stanza}&ruolo=pc`);
  let entrato = false;
  pcWs.on("message", async (d, b) => {
    if (b) return;
    const m = JSON.parse(d.toString());
    if (m.sfida) pcWs.send(JSON.stringify({ prova: [await P.provaEntra(e.pc, m.sfida)], chiave: e.pc, altro: [e.tel] }));
    if (typeof m.entrato === "number") entrato = true;
  });
  check(await finche(() => entrato), "(il PC entra nella sua stanza e le dà la chiave d'entrata del telefono)");
  let tt = Date.now();
  const leggi = async (chiave = e.tel, r = stanza, t = (tt = Math.max(Date.now(), tt + 1)), ip) =>
    posta("/ponte/registro/elenco", { r, t, prova: [await P.provaEntra(chiave, "registro." + t)] }, ip);

  // (A: il PC associato a questa stanza — la sua impronta `tel` è quella della stanza; B: la sua stazione di stampa)
  const A = { v: 1, id: idN(), nome: "Box 3", kind: "pc", ver: "3.87.0", tel: L.improntaTel(stanza), sta: { nome: "Infermeria", tag: tag() } };
  const B = { v: 1, id: idN(), nome: "Triage", kind: "lettura", ver: "3.87.0", stz: { nome: "Infermeria", tag: A.sta.tag } };
  // (C e D: d'altri — un PC associato a un altro telefono, con la sua stazione)
  const C = { v: 1, id: idN(), nome: "Sala 2", kind: "pc", ver: "3.93.0", tel: tag(), sta: { nome: "OBI", tag: tag() } };
  const D = { v: 1, id: idN(), nome: "OBI", kind: "stazione", ver: "3.93.0", stz: { nome: "OBI", tag: C.sta.tag } };
  const ra = await posta("/ponte/registro", A), rb = await posta("/ponte/registro", B);
  check(ra.status === 200 && rb.status === 200 && ra.headers.get("access-control-allow-origin") === "*",
    "un PC associato e uno no si annunciano (POST, nessuna presa; CORS aperto: anche una pagina può annunciarsi)");
  await posta("/ponte/registro", C); await posta("/ponte/registro", D);
  const ok = await leggi();
  const l = ok.status === 200 ? (await ok.json()).pc : [];
  const a = l.find((x) => x.nome === "Box 3"), b = l.find((x) => x.nome === "Triage");
  check(l.length === 4 && a && a.tel === A.tel && a.sta.tag === A.sta.tag && a.ver === "3.87.0" && b && !b.tel && b.stz.tag === A.sta.tag && b.kind === "lettura" && a.fa < 5000,
    "il telefono con l'associazione vera legge le righe sue per intero: il suo PC e la sua stazione — nome, tipo, versione, impronte, «fa»");
  const altre = l.filter((x) => x.nome === "Sala 2" || x.nome === "OBI");
  check(altre.length === 2 && altre.every((x) => JSON.stringify(Object.keys(x).sort()) === '["h","kind","nome","quando"]' && x.quando === "adesso"),
    `(3.94) le righe d'altri: solo il nome, il tipo e «quando» a grandi linee — niente versione, impronte, «fa» (${JSON.stringify(altre[0] || {})})`);
  check(!JSON.stringify(l).includes(A.id) && !JSON.stringify(l).includes(B.id), "…senza gli id delle installazioni (un'impronta corta: con lei non si toglie niente)");
  {
    // una stanza creata da uno script (un PC finto che entra con chiavi sue): la prova passa, ma nessuna riga è sua
    const K2 = P.casuale(32), e2 = await P.chiaviEntra(K2), st2 = (await P.chiaviCoppia(K2)).stanza;
    const ws2 = new WsNode(`${rel.url.replace(/^http/, "ws")}/ponte/ws?r=${st2}&ruolo=pc`);
    let dentro = false;
    ws2.on("message", async (d, bin) => {
      if (bin) return;
      const m = JSON.parse(d.toString());
      if (m.sfida) ws2.send(JSON.stringify({ prova: [await P.provaEntra(e2.pc, m.sfida)], chiave: e2.pc, altro: [e2.tel] }));
      if (typeof m.entrato === "number") dentro = true;
    });
    await finche(() => dentro);
    const r2 = await leggi(e2.tel, st2);
    const l2 = r2.status === 200 ? (await r2.json()).pc : [];
    check(r2.status === 200 && l2.length === 4 && l2.every((x) => !("fa" in x) && !x.ver && !x.tel && !x.sta && !x.stas && !x.stz && ["adesso", "oggi", "giorni"].includes(x.quando)),
      "(3.94) una stanza fatta da uno script legge l'elenco, ma senza un'ora, una versione o un'impronta di nessuno");
    ws2.close();
  }
  {
    // le fasce: dalla fine della mezz'ora dell'annuncio — si cambia solo sulla mezz'ora (letto a intervalli, niente ora)
    const M = 30 * 60e3, T0 = 1e12 - (1e12 % M), q = L.quandoReg;
    check(q(T0 + 1, T0 + 2 * M - 1) === "adesso" && q(T0 + M - 1, T0 + 2 * M - 1) === "adesso" && q(T0 + 1, T0 + 2 * M) === "oggi" && q(T0 + M - 1, T0 + 2 * M) === "oggi"
      && q(T0, T0 + M + 24 * 3600e3 - 1) === "oggi" && q(T0, T0 + M + 24 * 3600e3) === "giorni",
      "«adesso» (questa mezz'ora o la prima), «oggi» (24 ore), «giorni»: due annunci della stessa mezz'ora cambiano fascia insieme");
    // l'ordine: per fascia e poi per impronta, non per ora
    let sv = null;
    const rg = new L.Registro({ leggi: () => sv, scrivi: (v) => { sv = structuredClone(v); }, ip: new Map() });
    const ids = Array.from({ length: 8 }, () => idN());
    ids.forEach((id, i) => rg.annuncia(JSON.stringify({ v: 1, id, kind: "pc", nome: "P" + i }), "1.2.3.4", T0 + i * 1000));
    const ord = JSON.parse(rg.elencoPer("1.2.3.5", T0 + 9000, stanza).corpo).pc.map((x) => x.h);
    check(JSON.stringify(ord) === JSON.stringify(ord.slice().sort()), "…e l'ordine delle righe d'altri non dice chi si è fatto sentire per ultimo");
  }
  {
    // il telefono (public/ponte/app.js): una riga d'altri dice la fascia in parole, nessuna pillola d'associazione
    const APP = readFileSync(join(root, "../public/ponte/app.js"), "utf8");
    const i = APP.indexOf("  const QUANDO_REG = "), j = APP.indexOf("  // lo stato dell'associazione", i);
    // (3.99.5: `fa` e «adesso» contano da quando si è letto l'elenco — qui, adesso)
    const vistoReg = new Function("adesso", "faReg", "REG", "alle", APP.slice(i, j) + "; return vistoReg;")(() => "ORA", (x) => x.fa, { ts: Date.now() }, () => "alle ORA");
    check(vistoReg({ quando: "adesso" }) === "adesso" && /24 ore/.test(vistoReg({ quando: "oggi" })) && /più di un giorno fa/.test(vistoReg({ quando: "giorni" })) && vistoReg({ fa: 5 }) === "ORA",
      "(3.94) il telefono: «adesso», «visto nelle ultime 24 ore», «visto più di un giorno fa»; le righe sue come prima");
    check(/const par = x\.quando !== undefined \? "" :/.test(APP), "…e su una riga d'altri nessuna pillola «Non associato» / «un altro telefono» (il ripetitore non lo dice)");
  }
  // letture senza prova
  const t0 = Date.now() + 10;
  const altroK = (await P.chiaviEntra(P.casuale(32))).tel;
  const rifiuti = [
    await posta("/ponte/registro/elenco", { r: stanza, t: t0 + 1, prova: ["x"] }),
    await leggi(altroK),
    await leggi(e.pc),                                          // la chiave del PC non è quella del telefono
    await leggi(e.tel, Buffer.from(P.casuale(16)).toString("hex")),   // una stanza che non ha chiavi
    await leggi(e.tel, stanza, Date.now() - 10 * 60e3),         // un'ora lontana
    await posta("/ponte/registro/elenco", "{}"),
  ];
  check(rifiuti.every((r) => r.status === 403 || r.status === 400), `una lettura senza la prova giusta è rifiutata (${rifiuti.map((r) => r.status).join(" ")})`);
  // la stessa prova due volte
  const t1 = Date.now() + 500, pr = { r: stanza, t: t1, prova: [await P.provaEntra(e.tel, "registro." + t1)] };
  const p1 = await posta("/ponte/registro/elenco", pr), p2 = await posta("/ponte/registro/elenco", pr);
  check(p1.status === 200 && p2.status === 403, "una prova vale una volta sola (rigiocata: 403)");
  tt = t1;
  // campi in più, pazienti, troppo grande, forme sbagliate
  const male = [
    { ...A, id: idN(), paziente: "ROSSI MARIO" }, { ...A, id: idN(), cf: "RSSMRA60A01F205Z" }, { ...A, id: idN(), operatore: "Dr X" },
    { ...A, id: idN(), sta: { nome: "x", tag: tag(), ep: "123" } }, { ...A, id: idN(), stas: [{ nome: "x", tag: tag(), ep: "123" }] }, { ...A, id: idN(), stas: Array.from({ length: 5 }, () => ({ nome: "x", tag: tag() })) },
    { ...A, id: idN(), nome: "x".repeat(1300) }, { ...A, id: "corto" },
    { ...A, id: idN(), kind: "PC!" }, { ...A, id: idN(), tel: "ROSSI" }, { ...A, id: idN(), ver: "tre" }, { ...A, id: idN(), v: 2 },
  ];
  const rm = await Promise.all(male.map((x) => posta("/ponte/registro", x)));
  check(rm.every((r) => r.status === 400 || r.status === 413) && Object.keys(rel.elencoPc()).length === 4,
    `nessun campo che non sia del registro (pazienti, operatore, …), nessun annuncio troppo grande o fuori forma (${rm.map((r) => r.status).join(" ")})`);
  check(Object.values(rel.elencoPc()).every((r) => r.nome.length <= 40), "…e i nomi restano corti");
  // (3.92) un PC con due stazioni di stampa: `stas`, ognuna { nome, tag } come `sta`
  const rs = await posta("/ponte/registro", { ...A, stas: [{ nome: "Infermeria OBI", tag: tag() }, { nome: "PC Sala 2", tag: tag() }] });
  check(rs.status === 200 && Object.values(rel.elencoPc()).some((r) => Array.isArray(r.stas) && r.stas.length === 2 && r.stas[1].nome === "PC Sala 2"),
    "un PC con due stazioni: `stas` passa, com'è (ognuna nome e impronta)");
  // togliersi
  const via = await posta("/ponte/registro", { v: 1, id: B.id, via: true });
  check(via.status === 200 && !rel.elencoPc()[B.id] && !!rel.elencoPc()[A.id], "«Non comparire nella lista»: l'annuncio con `via` toglie la sua riga, solo quella");

  // i tetti e la scadenza, sulla logica (con l'ora in mano)
  const R = L.REGISTRO;
  let salvato = null, scritture = 0;
  const reg = new L.Registro({ leggi: () => salvato, scrivi: (v) => { salvato = structuredClone(v); scritture++; }, ip: new Map() });
  const ann = (o, ip, ora) => reg.annuncia(JSON.stringify({ v: 1, kind: "pc", nome: "x", ...o }), ip, ora);
  const T = 1e12;
  const id1 = idN();
  ann({ id: id1 }, "1.1.1.1", T);
  const s0 = scritture;
  ann({ id: id1 }, "1.1.1.1", T + 60e3);
  check(scritture === s0, "lo stesso annuncio, uguale, poco dopo: nessuna scrittura");
  check(JSON.parse(reg.elencoPer("9", T + R.scade - 1).corpo).pc.length === 1 && JSON.parse(reg.elencoPer("9", T + 60e3 + R.scade + 1).corpo).pc.length === 0,
    "una riga non vista da 7 giorni se ne va da sola (alla lettura o all'annuncio dopo)");
  let nuovi = 0;
  for (let i = 0; i < R.nuoviPerIp + 20; i++) if (ann({ id: idN() }, "6.6.6.6", T + 2e9).stato === 200) nuovi++;
  check(nuovi === R.nuoviPerIp, `un IP aggiunge al più ${R.nuoviPerIp} righe nuove ogni 10 minuti (${nuovi})`);
  let troppi = 0;
  for (let i = 0; i < R.annunciPerIp + 10; i++) if (ann({ id: id1 }, "7.7.7.7", T + 2e9 + i).stato === 429) troppi++;
  check(troppi === 10, `…e al più ${R.annunciPerIp} annunci (oltre: 429)`);
  // l'elenco pieno: una riga nuova non scaccia chi si fa sentire
  const T2 = T + 3e9;
  for (let i = 0; Object.keys(reg.carica()).length < R.max; i++) ann({ id: idN() }, "ip" + Math.floor(i / 50), T2);
  const pieno = ann({ id: idN() }, "nuovo", T2 + 1000);
  const dopo = ann({ id: idN() }, "nuovo2", T2 + R.vecchia + 1000);
  check(Object.keys(reg.carica()).length === R.max && pieno.stato === 507 && dopo.stato === 200,
    `al più ${R.max} righe: piene, una nuova entra solo al posto di una non vista da un giorno`);
  check(JSON.stringify(salvato).length < 200e3, `l'elenco pieno sta in un valore solo (${Math.round(JSON.stringify(salvato).length / 1024)} KB)`);
  let lett = 0;
  for (let i = 0; i < R.lettureAlMinuto + 5; i++) if (reg.elencoPer("8.8.8.8", T2 + i).stato === 429) lett++;
  check(lett === 5, `le letture: al più ${R.lettureAlMinuto} al minuto per IP`);
  {
    // (3.94) un IPv6 si conta per il suo /64: chi ne ha uno ha 2^64 indirizzi, non 2^64 tetti
    const T3 = T + 5e9, v6 = (i) => `2001:db8:aa:bb:${(i + 1).toString(16)}::${(i * 7 + 1).toString(16)}`;
    let n6 = 0;
    for (let i = 0; i < R.nuoviPerIp + 20; i++) if (ann({ id: idN() }, v6(i), T3).stato === 200) n6++;
    let l6 = 0;
    for (let i = 0; i < R.lettureAlMinuto + 5; i++) if (reg.elencoPer(v6(1000 + i), T3 + i).stato === 429) l6++;
    let a6 = 0;
    const regA = new L.Registro({ leggi: () => null, scrivi: () => {}, ip: new Map(), nuovi: { leggi: () => null, scrivi: () => {} } });
    for (let i = 0; i < L.APPUNTI.nuoviPerIp + 5; i++) if (regA.nuoviAppunti(v6(2000 + i), T3).stato === 200) a6++;
    check(n6 === R.nuoviPerIp && l6 === 5 && a6 === L.APPUNTI.nuoviPerIp,
      `un /64 con un indirizzo diverso a ogni richiesta: righe nuove ${n6}/${R.nuoviPerIp}, letture oltre il tetto ${l6}/5, id di pin nuovi ${a6}/${L.APPUNTI.nuoviPerIp} — come un indirizzo solo`);
    const altro64 = ann({ id: idN() }, "2001:db8:aa:bc::1", T3).stato, v4a = ann({ id: idN() }, "203.0.113.7", T3).stato, v4b = ann({ id: idN() }, "203.0.113.8", T3).stato;
    check(altro64 === 200 && v4a === 200 && v4b === 200 && L.ipConto("::ffff:203.0.113.7") === "203.0.113.7" && L.ipConto("203.0.113.7") === "203.0.113.7"
      && L.ipConto("2001:0DB8:00aa:00bb:1:2:3:4") === L.ipConto("[2001:db8:aa:bb::9]"),
      "…un altro /64 ha i suoi conti; gli IPv4 come prima, uno per uno (anche scritti «::ffff:…», come li dà Node)");
  }
  pcWs.close();
  await rel.chiudi();
});

// ---- gli appunti («Da rivedere»): lassù solo byte cifrati, e senza la prova niente si legge né si scrive
sezione("gli appunti: solo cifrato, con la prova, coi tetti");
await blocco(async () => {
  const { APPUNTI, leggiAppunti, Appunti } = await import("../../worker/ponte-logica.js");
  const rel = await avviaRelay();
  const posta = async (corpo) => {
    const r = await fetch(rel.url + "/ponte/appunti", { method: "POST", body: corpo, headers: { "content-type": "text/plain" } });
    return { stato: r.status, json: await r.json().catch(() => ({})) };
  };
  const A = P0.casuale(32), c = await P0.appuntiChiavi(await P0.chiaveDa(A));
  const NOME = "VERDI GIUSEPPE", CF = "VRDGPP40A01F205X", NOTA = "rivedere la troponina fra tre giorni";
  const pin = { cognome: "VERDI", nome: "GIUSEPPE", cf: CF, nascita: "01/01/1940", nota: NOTA, quando: Date.now(), mod: Date.now(), url: "https://gestionale.prova/paziente?ep=4242" };
  // (3.90) la prima scrittura crea l'id lassù: solo con la prova di una stanza vera (le sue chiavi d'entrata pc o tel)
  const K = P.casuale(32), e = await P.chiaviEntra(K), stanza = (await P.chiaviCoppia(K)).stanza;
  const pcWs = new WsNode(`${rel.url.replace(/^http/, "ws")}/ponte/ws?r=${stanza}&ruolo=pc`);
  let entrato = false;
  pcWs.on("message", async (d, b) => {
    if (b) return;
    const m = JSON.parse(d.toString());
    if (m.sfida) pcWs.send(JSON.stringify({ prova: [await P.provaEntra(e.pc, m.sfida)], chiave: e.pc, altro: [e.tel] }));
    if (typeof m.entrato === "number") entrato = true;
  });
  check(await finche(() => entrato), "(il PC entra nella sua stanza e le dà la chiave d'entrata del telefono)");
  const primo = (d) => ({ ...d, pin: { ...d.pin, k1: pin } });
  const senza = await P0.appuntiFai(c, posta, primo).then(() => 200, (x) => x.stato);
  const altraK = await P.chiaviEntra(P.casuale(32)), vuota = Buffer.from(P.casuale(16)).toString("hex");
  const sbagliata = await P0.appuntiFai(c, posta, primo, { r: stanza, entra: [altraK.pc, altraK.tel] }).then(() => 200, (x) => x.stato);
  const senzaChiavi = await P0.appuntiFai(c, posta, primo, { r: vuota, entra: [e.pc] }).then(() => 200, (x) => x.stato);
  const statoni = await P0.appuntiFai(c, posta, primo, { r: stanza, entra: [e.medico, e.stazione] }).then(() => 200, (x) => x.stato);
  check(senza === 403 && sbagliata === 403 && senzaChiavi === 403 && statoni === 403 && !Object.keys(rel.appuntiTenuti()).length,
    `appunti nuovi senza la prova di una stanza (nessuna, chiavi d'altri, una stanza senza chiavi, chiavi di un altro ruolo): 403, e lassù niente (got ${senza} ${sbagliata} ${senzaChiavi} ${statoni})`);
  // la prova vale per quell'id: rigiocata per un altro, no
  const tProva = Date.now(), prStanza = { r: stanza, prova: [await P.provaEntra(e.pc, `appunti.${c.id}.${tProva}`)] };
  const altroC = await P0.appuntiChiavi(P0.casuale(32));
  const corpoAltro = JSON.parse(await P0.appuntiCorpo(altroC, "scrivi", 0, await P0.appuntiCifra(altroC, { pin: {} }), tProva));
  check((await posta(JSON.stringify({ ...corpoAltro, stanza: prStanza }))).stato === 403, "la prova della stanza di un id, portata per un altro: 403");
  const r1 = await P0.appuntiFai(c, posta, primo, { r: stanza, entra: [e.pc] });
  check(r1.v === 1 && r1.doc.pin.k1.nota === NOTA, "il primo pin, con la prova della stanza (la chiave del PC): scritto (versione 1)");
  const c2 = await P0.appuntiChiavi(P0.casuale(32));
  check((await P0.appuntiFai(c2, posta, primo, { r: stanza, entra: [e.tel] })).v === 1, "…e con quella del telefono (un altro id): scritto");
  check((await P0.appuntiElimina(c2, posta)).stato === 200, "(quello del telefono, tolto)");
  const tenuto = JSON.stringify(rel.appuntiTenuti());
  check(!/VERDI|GIUSEPPE|VRDGPP|troponina|4242|gestionale/.test(tenuto) && tenuto.includes(c.id),
    "il ripetitore tiene solo byte cifrati: niente nome, CF, nota, episodio o indirizzo");
  // un altro telefono (un'altra chiave) con lo stesso id: niente da leggere, niente da scrivere
  const finto = { ...(await P0.appuntiChiavi(P0.casuale(32))), id: c.id };
  check((await posta(await P0.appuntiCorpo(finto, "leggi"))).stato === 403, "una lettura senza la prova giusta: rifiutata (403)");
  const blobFinto = await P0.appuntiCifra(finto, { pin: {} });
  check((await posta(await P0.appuntiCorpo(finto, "scrivi", 1, blobFinto))).stato === 403, "una scrittura senza la prova giusta: rifiutata (403)");
  check((await posta(await P0.appuntiCorpo(finto, "scrivi", 0, blobFinto))).stato === 403, "…anche presentando una chiave nuova a id già preso");
  check((await posta(await P0.appuntiCorpo(finto, "elimina"))).stato === 403, "…e niente «elimina» senza la prova");
  // la stessa richiesta, ripetuta: una volta sola; e un'ora troppo lontana: no
  const corpo = await P0.appuntiCorpo(c, "leggi");
  check((await posta(corpo)).stato === 200 && (await posta(corpo)).stato === 403, "una prova vale una volta (ripetuta: 403)");
  check((await posta(await P0.appuntiCorpo(c, "leggi", 0, "", Date.now() - APPUNTI.provaMs - 60e3))).stato === 403, "una prova di 6 minuti fa: 403");
  // il compare-and-set: due scritture dalla stessa versione, la seconda riapplicata sulla copia nuova
  const prima = await posta(await P0.appuntiCorpo(c, "leggi"));
  const sc = async (k) => posta(await P0.appuntiCorpo(c, "scrivi", prima.json.v, await P0.appuntiCifra(c, { pin: { [k]: { ...pin, nota: k } }, via: {} })));
  const w1 = await sc("x"), w2 = await sc("y");
  check(w1.stato === 200 && w2.stato === 409 && w2.json.v === w1.json.v, "due scritture dalla stessa versione: la seconda ha 409 con la copia nuova");
  const T0 = Date.now(), unite = P0.appuntiUnisci({ pin: { a: { mod: T0 + 5 } }, via: { b: T0 + 9 } }, { pin: { a: { mod: T0 + 7, n: 1 }, b: { mod: T0 + 8 }, c: { mod: T0 + 1 } }, via: {} });
  check(unite.pin.a.n === 1 && !unite.pin.b && !!unite.pin.c, "l'unione pin per pin: vince il più recente, un tolto resta tolto");
  // i tetti
  const grosso = await P0.appuntiCorpo(c, "scrivi", w1.json.v, "A".repeat(APPUNTI.blob + 100));
  check((await posta(grosso)).stato === 413, `un blob oltre ${APPUNTI.blob} caratteri: 413`);
  check(leggiAppunti(JSON.stringify({ id: c.id, op: "leggi", t: 1, v: 0, prova: "x".repeat(43), nome: "VERDI" })) === null, "un campo in più (un nome in chiaro): la richiesta non passa");
  const ap = new Appunti({ leggi: () => null, scrivi: () => {}, svuota: () => {}, conti: new Map() });
  let tanti = 0;
  for (let i = 0; i < APPUNTI.alMinuto + 5; i++) if (ap.richiesta({ id: c.id, op: "leggi", t: 1, v: 0, blob: "", chiave: "", prova: "p" + i }, 1).stato === 429) tanti++;
  check(tanti === 5, `al più ${APPUNTI.alMinuto} richieste al minuto per id (oltre: 429)`);
  // i tetti degli id nuovi: per IP all'ora, e per tutti al giorno (su disco: un Durable Object che si riaddormenta non li azzera)
  {
    const { Registro } = await import("../../worker/ponte-logica.js");
    let disco = null;
    const reg = () => new Registro({ leggi: () => null, scrivi: () => {}, ip: new Map(), nuovi: { leggi: () => disco, scrivi: (v) => { disco = v; } } });
    const T = Date.UTC(2026, 10, 15, 8), r1 = reg();
    const daUno = Array.from({ length: APPUNTI.nuoviPerIp + 2 }, (_, i) => r1.nuoviAppunti("10.0.0.1", T + i).stato);
    check(daUno.filter((s) => s === 200).length === APPUNTI.nuoviPerIp && daUno.slice(-2).every((s) => s === 429) && r1.nuoviAppunti("10.0.0.2", T).stato === 200,
      `id nuovi: al più ${APPUNTI.nuoviPerIp} all'ora da un IP (oltre 429), un altro IP sì`);
    let ok = 0, no = 0;
    for (let i = 0; i < APPUNTI.nuoviAlGiorno + 20; i++) { const s = reg().nuoviAppunti("10.1." + i, T + 1000 + i).stato; if (s === 200) ok++; else if (s === 429) no++; }
    check(ok + APPUNTI.nuoviPerIp + 1 === APPUNTI.nuoviAlGiorno && no === 20 + APPUNTI.nuoviPerIp + 1, `…al più ${APPUNTI.nuoviAlGiorno} al giorno per tutti, contati su disco (got ${ok} sì, ${no} no)`);
    check(reg().nuoviAppunti("10.9.9.9", T + 864e5).stato === 200, "…e il giorno dopo si riparte");
    const st = new (L.Stanza)({ tutte: () => [], aperta: () => false, invia: () => {}, chiudi: () => {}, leggi: () => null, scrivi: () => {}, battito: () => 0,
      archivio: { leggi: (k) => (k === "entra:pc" ? [e.pc] : null), scrivi: () => {} }, conti: new Map() });
    let molte = 0;
    for (let i = 0; i < APPUNTI.nuoviAlMinuto + 3; i++) if (st.provaAppunti({ id: c.id, t: T, prova: ["x"] }, T + i).stato === 429) molte++;
    check(molte === 3, `…e al più ${APPUNTI.nuoviAlMinuto} prove al minuto per stanza`);
  }
  // «elimina» con una versione: compare-and-set (i pin spostati sotto un'altra chiave non portano via una scrittura
  // fatta intanto), e senza la prova niente, nemmeno così
  const oraV = (await posta(await P0.appuntiCorpo(c, "leggi"))).json.v;
  const vecchiaV = await posta(await P0.appuntiCorpo(c, "elimina", oraV - 1));
  const fintaV = await posta(await P0.appuntiCorpo(finto, "elimina", oraV));
  check(oraV > 1 && vecchiaV.stato === 409 && vecchiaV.json.v === oraV && fintaV.stato === 403 && !!rel.appuntiTenuti()[c.id],
    `«elimina» con una versione vecchia: 409 con la copia nuova, niente tolto; con la versione giusta ma senza la prova: 403 (got ${vecchiaV.stato} ${fintaV.stato})`);
  // «Elimina tutti i pin»: con la prova, e lassù non resta niente
  check((await P0.appuntiElimina(c, posta)).stato === 200 && !rel.appuntiTenuti()[c.id], "«Elimina tutti i pin» (con la prova): lassù non resta niente");
  // la chiave avvolta: si ridà uguale
  const av = await P0.appuntiAvvolgi(A);
  check(P0.b64u(await P0.appuntiSvolgi(av)) === P0.b64u(A) && av.hk.extractable === false && av.kw.extractable === false, "la chiave degli appunti: tenuta non estraibile, avvolta per ridarla");
  pcWs.close();
  await rel.chiudi();
});

await relay.chiudi();
console.log(fail ? `\nPONTE-SICUREZZA: ${fail} FALLITI` : "\nPONTE-SICUREZZA: TUTTO OK");
process.exit(fail ? 1 : 0);
