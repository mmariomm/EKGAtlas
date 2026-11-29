#!/usr/bin/env node
/*
 * La presa verso il ripetitore (extension/presa.js), da sola: la stessa che
 * vive nel documento fuori schermo (fuori.js) e, nel ripiego, nel service
 * worker. Contro un ripetitore finto qui (ws), con i tempi accorciati:
 *   - il battito: «ping» ogni tanto, e senza «pong» la presa è morta e si rifà;
 *   - caduta: si riprova da 1 (qui `primo`) raddoppiando fino al tetto, ±50 %,
 *     e il conto ricomincia solo dopo una presa rimasta su `tenuta`;
 *   - 4001: nessun tentativo fino alla prossima richiesta;
 *   - 4403: ferma, finché un'altra stanza o una richiesta `subito`;
 *   - `fino`: si chiude da sé alla sua ora, e non riprova;
 *   - mai due: la vecchia si chiude (1000) prima di aprire la nuova;
 *   - con l'orologio finto (presa.js e fuori.js in un contesto loro): dopo un
 *     guasto della rete mai più di 1 minuto di attesa, «online» e una pagina
 *     del gestionale (subito "ora") riprovano adesso, e una presa che non si
 *     apre in 15 secondi si chiude e si riprova.
 *   node test/presa.mjs
 */
import { WebSocketServer } from "ws";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
vm.runInThisContext(readFileSync(join(root, "extension/presa.js"), "utf8"), { filename: "presa.js" });
const { PresaWs, PRESA } = globalThis;
let fail = 0;
const check = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const sezione = (t) => console.log("\npresa: " + t);
const sospendi = (ms) => new Promise((r) => setTimeout(r, ms));
async function finche(fn, timeout = 5000) {
  for (const t0 = Date.now(); Date.now() - t0 < timeout; await sospendi(10)) if (await fn()) return true;
  return false;
}
if (typeof WebSocket !== "function") { console.log("presa: questo Node non ha WebSocket"); process.exit(1); }

// Il ripetitore finto: conta le prese, risponde «pong» (se vuole), chiude come gli si dice.
const srv = { entrate: [], chiuse: [], pong: true, all: null, aperte: new Set() };
const wss = new WebSocketServer({ port: 0 });
await new Promise((ok) => wss.on("listening", ok));
const URL1 = `ws://127.0.0.1:${wss.address().port}/ponte/ws?r=${"a".repeat(32)}&ruolo=pc`;
const URL2 = `ws://127.0.0.1:${wss.address().port}/ponte/ws?r=${"b".repeat(32)}&ruolo=pc`;
wss.on("connection", (w, req) => {
  const e = { ts: Date.now(), url: req.url, w, ping: 0 };
  srv.entrate.push(e);
  srv.aperte.add(w);
  w.on("message", (d, bin) => {
    if (!bin && d.toString() === "ping") { e.ping++; if (srv.pong) w.send("pong"); }
  });
  w.on("close", (codice) => { srv.aperte.delete(w); srv.chiuse.push({ ts: Date.now(), url: req.url, codice }); });
  if (srv.all) srv.all(w, e);
});
const regola = (o) => Object.assign(PRESA, o);
const PRIMA = { ...PRESA };
const eventi = [];
const nuova = () => new PresaWs("pc", { stato: (s) => eventi.push({ ts: Date.now(), ...s }), dati: () => {} });

// ===========================================================================
sezione("il battito, e la presa che sembra aperta ma non risponde");
regola({ battito: 150, pong: 120, primo: 40, max: 400, tenuta: 600 });
{
  const p = nuova();
  p.tieni(URL1, null);
  check(await finche(() => p.su), "aperta: su");
  await sospendi(500);
  const e = srv.entrate.at(-1);
  check(e.ping >= 2 && srv.entrate.length === 1 && p.su, `un «ping» a ogni battito (${e.ping} in mezzo secondo), il «pong» torna, la presa resta (una sola)`);
  srv.pong = false;
  const n0 = srv.entrate.length;
  check(await finche(() => srv.entrate.length > n0, 2000), "senza «pong» entro il tempo: morta, e se ne apre un'altra");
  check(srv.chiuse.some((c) => c.codice === 1000), "(la morta si chiude, 1000, prima della nuova)");
  srv.pong = true;
  p.chiudi();
  check(await finche(() => srv.aperte.size === 0), "chiudi(): nessuna presa resta aperta");
}

// ===========================================================================
sezione("caduta: i tentativi, sempre più radi, col caso; il conto da capo solo dopo una presa che ha tenuto");
// (max 600: la base arriva a 400, i due terzi, e col caso l'attesa non passa mai i 600)
regola({ battito: 10e3, pong: 5e3, primo: 40, max: 600, tenuta: 600 });
{
  srv.entrate.length = 0;
  srv.all = (w) => w.close(1011, "giù");   // il ripetitore non regge: ogni presa cade subito
  const p = nuova();
  p.tieni(URL1, null);
  await finche(() => srv.entrate.length >= 7, 6000);
  srv.all = null;
  const ts = srv.entrate.map((e) => e.ts), gap = ts.slice(1).map((t, i) => t - ts[i]);
  const attese = [40, 80, 160, 320, 400, 400];
  const dentro = gap.slice(0, 6).every((g, i) => g >= attese[i] * 0.5 - 15 && g <= attese[i] * 1.5 + 60);
  check(gap.length >= 6 && dentro, `da «primo» raddoppiando fino al tetto, ±50 % (attese ${gap.slice(0, 6).join(", ")} ms; previste ${attese.join(", ")} ±50 %)`);
  await finche(() => p.su, 2000);
  check(p.su && p.tentativi > 0, "il ripetitore torna: la presa si apre al tentativo dopo");
  // cade subito dopo: il conto NON ricomincia (non ha tenuto)
  const n0 = srv.entrate.length, t0 = Date.now();
  for (const w of srv.aperte) w.close(1011, "giù");
  await finche(() => srv.entrate.length > n0, 2000);
  const g1 = Date.now() - t0;
  check(g1 >= 400 * 0.5 - 15, `caduta dopo pochi istanti: si riprova ancora al tetto (${g1} ms), non da capo`);
  // tiene più di `tenuta`, poi cade: da capo
  await finche(() => p.su, 2000);
  await sospendi(700);
  const n1 = srv.entrate.length, t1 = Date.now();
  for (const w of srv.aperte) w.close(1011, "giù");
  await finche(() => srv.entrate.length > n1, 2000);
  const g2 = Date.now() - t1;
  check(g2 <= 40 * 1.5 + 60, `rimasta su più di «tenuta», poi caduta: si riprova da capo, subito (${g2} ms)`);
  p.chiudi();
  await finche(() => srv.aperte.size === 0);
}

// ===========================================================================
sezione("4001: sostituita — nessun tentativo fino alla prossima richiesta");
regola({ primo: 40, max: 400 });
{
  const p = nuova();
  p.tieni(URL1, null);
  await finche(() => p.su);
  const n0 = srv.entrate.length;
  for (const w of srv.aperte) w.close(4001, "sostituita");
  await sospendi(800);
  check(srv.entrate.length === n0 && !p.su && p.fermo === 4001 && p.tenuta, `chiusa con 4001: nessun tentativo in 800 ms (${srv.entrate.length - n0} nuove), ferma`);
  p.tieni(URL1, null);   // la prossima richiesta (una pagina del gestionale che si apre)
  check(await finche(() => p.su) && srv.entrate.length === n0 + 1, "la prossima richiesta la riapre, una volta");
  p.chiudi();
  await finche(() => srv.aperte.size === 0);
}

// ===========================================================================
sezione("4403: il ripetitore dice di no — ferma, «Scollegato»");
{
  const p = nuova();
  p.tieni(URL1, null);
  await finche(() => p.su);
  const n0 = srv.entrate.length;
  for (const w of srv.aperte) w.close(4403, "no");
  await sospendi(600);
  p.tieni(URL1, null);
  await sospendi(400);
  check(srv.entrate.length === n0 && p.fermo === 4403 && !p.su, "chiusa con 4403: niente tentativi, e nemmeno la prossima richiesta la riapre (fermo 4403)");
  p.tieni(URL1, null, true);
  check(await finche(() => p.su) && srv.entrate.length === n0 + 1 && p.fermo === 0, "una richiesta `subito` (un gesto: un QR nuovo) sì");
  for (const w of srv.aperte) w.close(4403, "no");
  await finche(() => p.fermo === 4403);
  p.tieni(URL2, null);
  check(await finche(() => p.su) && srv.entrate.at(-1).url.includes("b".repeat(32)), "e un'altra stanza (un'associazione nuova) sì");
  p.chiudi();
  await finche(() => srv.aperte.size === 0);
}

// ===========================================================================
sezione("fino: si chiude da sé alla sua ora, e non riprova; mai due prese");
{
  const p = nuova();
  const t0 = Date.now();
  p.tieni(URL1, t0 + 400);
  await finche(() => p.su);
  check(await finche(() => !p.tenuta && srv.aperte.size === 0, 2000) && Date.now() - t0 >= 380, `chiusa alla sua ora (${Date.now() - t0} ms dopo, «fino» a 400)`);
  const n0 = srv.entrate.length;
  await sospendi(500);
  check(srv.entrate.length === n0, "e non riprova");
  p.tieni(URL1, Date.now() + 300);
  await finche(() => p.su);
  p.tieni(URL1, null);   // una pagina del gestionale: senza scadenza
  await sospendi(500);
  check(p.su && p.fino === null && srv.entrate.length === n0 + 1, "una richiesta senza scadenza toglie quella di prima, sulla stessa presa");
  const c0 = srv.chiuse.length;
  p.tieni(URL2, null);
  await finche(() => p.su && p.url === URL2);
  const via = srv.chiuse.slice(c0).find((c) => c.url.includes("a".repeat(32)));
  check(!!via && via.codice === 1000 && srv.aperte.size === 1, `un'altra stanza: la vecchia chiusa (1000) e una sola aperta (${srv.aperte.size})`);
  p.tieni("", 0);
  check(await finche(() => srv.aperte.size === 0) && !p.tenuta, "tieni(\"\", 0): chiusa");
  p.tieni(URL1, Date.now() - 10);
  await sospendi(200);
  check(srv.aperte.size === 0 && !p.tenuta, "una scadenza già passata non apre niente");
}

regola(PRIMA);

// ===========================================================================
// Con l'orologio finto: presa.js e fuori.js (il documento fuori schermo) in un contesto loro, una rete finta che
// cade e torna. Le regole del ritorno: mai più di 1 minuto fra un tentativo e l'altro (col caso: le attese non
// sono tutte uguali), la rete che torna («online») e una pagina del gestionale che si carica (subito "ora")
// riprovano adesso, una presa che non si apre entro 15 secondi si chiude e si riprova.
function mondo() {
  let t = 1e12, seq = 0;
  const timer = new Map();
  const metti = (f, ms, ogni) => { const id = ++seq; timer.set(id, { f, quando: t + Math.max(0, Number(ms) || 0), ogni }); return id; };
  const togli = (id) => { timer.delete(id); };
  const rete = { su: true, appesa: false, aperte: 0, entrate: 0, chiuse: [] };
  class WsFinta {
    constructor(url) {
      this.url = url; this.readyState = 0; rete.entrate++; rete.ultima = this;
      if (rete.appesa) return;                                   // (né si apre né cade: la rete appena tornata)
      metti(() => {
        if (this.readyState !== 0) return;
        if (rete.su) { this.readyState = 1; rete.aperte++; this.onopen && this.onopen(); }
        else { this.readyState = 3; this.onclose && this.onclose({ code: 1006 }); }
      }, rete.su ? 80 : 30);
    }
    send(d) { if (d === "ping" && rete.su) metti(() => { if (this.readyState === 1) this.onmessage && this.onmessage({ data: "pong" }); }, 40); }
    close(code) { if (this.readyState === 1) rete.aperte--; this.readyState = 3; rete.chiuse.push(code); }
  }
  const ascolta = { online: [] }, messaggi = [];
  const ctx = vm.createContext({
    setTimeout: (f, ms) => metti(f, ms), clearTimeout: togli, setInterval: (f, ms) => metti(f, ms, ms), clearInterval: togli,
    Date: class extends Date { static now() { return t; } }, Math: Object.create(Math), WebSocket: WsFinta, btoa, atob, console, URLSearchParams,
    addEventListener: (tipo, f) => { (ascolta[tipo] ||= []).push(f); },
    chrome: { runtime: { id: "io", getURL: (x) => "chrome-extension://io/" + x, sendMessage: () => Promise.resolve(), onMessage: { addListener: (f) => messaggi.push(f) } } },
  });
  vm.runInContext(readFileSync(join(root, "extension/presa.js"), "utf8"), ctx, { filename: "presa.js" });
  vm.runInContext(readFileSync(join(root, "extension/fuori.js"), "utf8"), ctx, { filename: "fuori.js" });
  const avanza = (ms) => {
    const fine = t + ms;
    for (;;) {
      let id = 0, x = null;
      for (const [k, v] of timer) if (v.quando <= fine && (!x || v.quando < x.quando || (v.quando === x.quando && k < id))) { id = k; x = v; }
      if (!x) break;
      t = x.quando;
      if (x.ogni) x.quando = t + x.ogni; else timer.delete(id);
      x.f();
    }
    t = fine;
  };
  // al documento, come il service worker: la risposta
  const chiedi = (m) => { let r = null; for (const f of messaggi) f(m, { id: "io", url: "chrome-extension://io/bg.js" }, (x) => { r = x; }); return r; };
  const stato = () => chiedi({ t: "fuoriPing" }).prese.pc || {};
  return { rete, avanza, chiedi, stato, online: () => ascolta.online.forEach((f) => f({})), ora: () => t, ctx };
}
const URLF = "wss://ripetitore.finto/ponte/ws?r=" + "c".repeat(32) + "&ruolo=pc";
// Su, la rete giù per `guasto` ms, poi torna: quanto ci mette la presa a tornare su (ms), con `poi(m)` appena torna.
function ritorno(guasto, poi = () => {}) {
  const m = mondo();
  m.chiedi({ t: "fuoriTieni", nome: "pc", url: URLF, fino: null });
  m.avanza(1000);
  if (!m.stato().su) return { m, ms: -1 };
  m.rete.su = false;
  m.avanza(45e3);                            // (il battito se ne accorge: la presa è morta, e si riprova)
  m.avanza(guasto - 45e3);
  m.rete.su = true;
  const t0 = m.ora();
  poi(m);
  for (let k = 0; k < 4000 && !m.stato().su; k++) m.avanza(100);
  return { m, ms: m.stato().su ? m.ora() - t0 : Infinity };
}
sezione("orologio finto: la rete torna dopo 5 minuti di guasto");
{
  const tempi = [];
  for (let i = 0; i < 200; i++) tempi.push(ritorno(5 * 60e3).ms);
  tempi.sort((a, b) => a - b);
  const mediana = tempi[100], peggio = tempi.at(-1);
  check(tempi[0] >= 0 && peggio <= 61e3, `nessuno aspetta più di 1 minuto (mediana ${Math.round(mediana / 1000)} s, peggio ${Math.round(peggio / 1000)} s, su 200)`);
  check(new Set(tempi.map((x) => Math.round(x / 1000))).size >= 20, "…e col caso: le attese non sono tutte uguali (un ripetitore che torna non li vede arrivare insieme)");
  const on = ritorno(5 * 60e3, (m) => m.online());
  check(on.ms >= 0 && on.ms <= 1000, `l'evento «online» nel documento fuori schermo: la presa riprova adesso (${on.ms} ms)`);
  const pag = ritorno(5 * 60e3, (m) => m.chiedi({ t: "fuoriTieni", nome: "pc", url: URLF, fino: null, subito: "ora" }));
  check(pag.ms >= 0 && pag.ms <= 1000, `una pagina del gestionale che si carica (subito "ora"): la presa riprova adesso (${pag.ms} ms)`);
  // un 4403 (il ripetitore non vuole questa presa) resta fermo per una pagina e per la rete: solo un gesto (subito true)
  const m = mondo();
  m.chiedi({ t: "fuoriTieni", nome: "pc", url: URLF, fino: null });
  m.avanza(1000);
  m.rete.ultima.onclose({ code: 4403 });
  const e0 = m.rete.entrate;
  m.online();
  m.chiedi({ t: "fuoriTieni", nome: "pc", url: URLF, fino: null, subito: "ora" });
  m.avanza(5 * 60e3);
  check(m.stato().fermo === 4403 && m.rete.entrate === e0, "un 4403 resta fermo: né «online» né una pagina lo riprovano");
  m.chiedi({ t: "fuoriTieni", nome: "pc", url: URLF, fino: null, subito: true });
  m.avanza(1000);
  check(m.stato().su, "(un gesto sì)");
}
sezione("orologio finto: una presa che non si apre in 15 secondi si chiude e si riprova");
{
  const m = mondo();
  m.rete.appesa = true;
  m.chiedi({ t: "fuoriTieni", nome: "pc", url: URLF, fino: null });
  m.avanza(14e3);
  check(m.stato().collego && m.rete.entrate === 1, "a 14 secondi si sta ancora aprendo (una sola)");
  m.rete.appesa = false;                   // (la prossima si aprirà: questa resta appesa)
  m.avanza(3e3);
  check(m.rete.chiuse.includes(1000) && m.rete.entrate === 2 && m.stato().su, "a 15 secondi chiusa (1000) e riprovata: su, alla seconda");
}

await new Promise((ok) => wss.close(ok));
console.log(fail ? `\nPRESA: ${fail} CHECK FALLITI\n` : "\nPRESA: TUTTO OK\n");
process.exit(fail ? 1 : 0);
