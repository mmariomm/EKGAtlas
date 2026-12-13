#!/usr/bin/env node
/*
 * L'etichetta anagrafica dal telefono, scegliendo il numero (comando `anagrafica`), sui tre pezzi VERI:
 *   - il telefono (public/ponte/app.js: anagStampa, foglioAnag, ordineVisto, ordiniDi, letti dal file);
 *   - il service worker (extension/ponte-sw.js in una vm, sul chrome finto: chrome-finto.mjs);
 *   - la scheda (src/core/75-ponte.js: ponteAnagrafica, col linkBracciale e il braccialeJobs di
 *     41-pannello-base.js) confrontata con la stampa del bottone del pannello (braccialeVia, 42) e
 *     con il «una stampa per N copie» di bg.js (soloBracciale).
 * Pazienti inventati, nessuna rete, nessun gestionale. (npm run test:nodo)
 */
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { discoNuovo, swNuovo, leggi } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const json = (x) => JSON.stringify(x);
const pezzo = (src, da, a, nome) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${nome}: non trovato (${da.trim().slice(0, 40)}…)`);
  return src.slice(i, j);
};
const GEST = "https://smarthealth.multimedica.it/sa4pso/";
const SA4 = "https://smarthealth.multimedica.it";
const linkDi = (ep) => `${SA4}/sa4pso/jasperservlet?REPORT=PsoBraccialettoHMIMU&EPISODIO_ID=${ep}&FORMATO=PDF`;

// ------------------------------------------------------------------ il telefono
console.log("\npublic/ponte/app.js: «Etichetta anagrafica», il numero scelto");
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "public/ponte/app.js"), "utf8");
const telSrc = pezzo(APP, "  const nato = (o, oid) =>", "  const paziente = (ep) =>", "ordineVisto")
  + pezzo(APP, "  const ANAG_MAX = 10;", "  // Tornati sull'app", "anagStampa")
  + pezzo(APP, "  const ordiniDi = (ep) =>", "  // La barra degli ordini", "ordiniDi")
  + pezzo(APP, "  const nonSoParti", "  // «Stampa sul PC» sulla carta", "nonSo");
function telefono({ stazione = "", anag = true, risposta } = {}) {
  const S = { forse: new Map(), ordini: new Map(), sel: new Map(), bloccati: new Map(), inviati: new Map(), nascosti: new Set(), occupato: new Set(), vista: { nome: "paziente", ep: "E7" },
    scheda: "richieste", scarto: 0, anag: null, catalogo: { stampa: { auto: true, ...(stazione ? { stazione, dove: "stazione" } : {}), ...(anag ? { anag: true } : {}) } } };
  const chiesti = [], avvisi = [];
  const P = { b64u: (b) => Buffer.from(b).toString("base64url"), casuale: (n) => webcrypto.getRandomValues(new Uint8Array(n)) };
  const chiedi = (cmd, args, tempo, auto, o) => { chiesti.push({ cmd, args, o }); return risposta(cmd, args, o); };
  const f = new Function("S", "P", "chiedi", "avviso",
    `const CODA_MAX = 30e3, VERDE_MAX = 120e3; const esc = (s) => String(s); const em = (e) => e + " ";
     const render = () => {}; const nuovoRq = () => P.b64u(P.casuale(12)); const gOffline = () => false, gMetti = () => null;   // (3.98.5: il PC c'è — la coda: telefono-coda-gestionale.mjs) const caricaRistampe = () => {}; const caricaCatalogo = () => {};
     const paziente = (ep) => (ep === "E7" ? { ep: "E7", nome: "VERDI ANNA", breve: "VERDI A." } : null);
     const staDi = () => (S.catalogo.stampa.stazione || ""); const doveTel = () => (staDi() ? S.catalogo.stampa.dove : "qui"); const doveDi = () => doveTel(); const staArg = () => ({});
     const STAMPA_NO = "Sul PC la stampa automatica non è impostata";
     const stampaNo = (dove = doveTel()) => (S.catalogo.stampa.auto === false && dove !== "stazione" ? STAMPA_NO : "");
     const doveHtml = () => '<div class="dove">Stampa PC ' + staDi() + '</div>';
     const window = { scrollTo() {} };
     ${telSrc}
     return { anagStampa, foglioAnag, ordiniDi, ANAG_VECCHIO };`);
  const t = f(S, P, chiedi, (testo, tono) => avvisi.push({ testo, tono }));
  return { S, chiesti, avvisi, ...t };
}
const aperto = (tel, n = 1) => { tel.S.anag = { ep: "E7", n, errore: "" }; };
{
  // il foglio: dieci numeri, uno scelto; il bottone dice quante
  const tel = telefono({ risposta: async () => ({ ordini: [] }) });
  aperto(tel);
  let h = tel.foglioAnag({ ep: "E7", nome: "VERDI ANNA", breve: "VERDI A." });
  const nums = [...h.matchAll(/data-a="anagn" data-n="(\d+)"/g)].map((x) => +x[1]);
  check(json(nums) === json([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) && (h.match(/aria-checked="true"/g) || []).length === 1 && /aria-checked="true" class="on" data-a="anagn" data-n="1"/.test(h),
    "il foglio: i numeri da 1 a 10, uno solo scelto (1, di partenza)");
  check(/Etichetta anagrafica · VERDI A\./.test(h) && />Stampa 1 etichetta</.test(h) && /class="dove">Stampa PC /.test(h), "…in testa il paziente, «Stampa 1 etichetta», la riga di dove stampa (anche il PC)");
  tel.S.anag.n = 4;
  h = tel.foglioAnag({ ep: "E7", nome: "VERDI ANNA", breve: "VERDI A." });
  check(/>Stampa 4 etichette</.test(h) && /aria-checked="true" class="on" data-a="anagn" data-n="4"/.test(h), "scelto 4: «Stampa 4 etichette», e il 4 segnato");
  const sta = telefono({ stazione: "Infermeria", risposta: async () => ({ ordini: [] }) });
  aperto(sta);
  check(/class="dove">Stampa PC Infermeria/.test(sta.foglioAnag({ ep: "E7", nome: "VERDI ANNA" })), "con la stazione: la riga «Stampa: PC · Infermeria» di una ristampa");
  const vecchio = telefono({ anag: false, risposta: async () => ({ ordini: [] }) });
  aperto(vecchio);
  h = vecchio.foglioAnag({ ep: "E7", nome: "VERDI ANNA" });
  check(h.includes(vecchio.ANAG_VECCHIO) && /data-a="anagstampa" disabled/.test(h), `un PC più vecchio (niente stampa.anag): «${vecchio.ANAG_VECCHIO}», e il bottone spento`);
  await vecchio.anagStampa("E7");
  check(!vecchio.chiesti.length, "…e niente mandato");
}
{
  // il comando: anagrafica, col suo rq, oid, nato e il numero scelto; un doppio tocco è un tocco solo
  let libera;
  const tel = telefono({ stazione: "Infermeria", risposta: (cmd, args) => new Promise((r) => { libera = () => r({ ordini: [{ id: "ana" + args.oid + "x", ep: "E7", paziente: "VERDI ANNA", n: args.n }] }); }) });
  aperto(tel, 3);
  const p1 = tel.anagStampa("E7"), p2 = tel.anagStampa("E7");
  const c = tel.chiesti[0];
  check(tel.chiesti.length === 1, "due tocchi di fila: un comando solo");
  check(c && c.cmd === "anagrafica" && c.args.ep === "E7" && c.args.n === 3 && /^[\w-]{8,24}$/.test(c.args.oid) && Number.isFinite(c.args.nato) && c.args.dest === "stazione"
    && c.o && /^[\w-]{8,40}$/.test(c.o.rq) && c.o.scade > Date.now() && typeof c.o.tardi === "function",
    `manda «anagrafica» con ep, n = 3, oid, nato, dest, e il suo rq (scrittura: una volta per numero) — ${json(c && c.args)}`);
  check(tel.S.occupato.has("anaE7") && /data-a="anagstampa" disabled>Stampo…/.test(tel.foglioAnag({ ep: "E7", nome: "VERDI ANNA" })), "mentre va: il bottone è spento («Stampo…»)");
  libera(); await p1; await p2;
  const o = tel.S.ordini.get("ana" + c.args.oid + "x");
  check(o && o.tono === "run" && !tel.S.occupato.has("anaE7") && tel.S.anag === null, "partita: la carta dell'ordine (come una ristampa), il foglio si chiude");
}
{
  // la risposta persa: «non so», una carta che resta finché non la chiudi (non un avviso che se ne va)
  const tel = telefono({ risposta: async () => { throw Object.assign(new Error("Il PC non ha risposto in tempo"), { tempo: true, inviata: true }); } });
  aperto(tel, 2);
  await tel.anagStampa("E7");
  const l = tel.ordiniDi("E7");
  check(l.length === 1 && l[0].tono === "warn" && l[0].fine === true && /Non so se l.etichetta anagrafica è andata a buon fine/.test(l[0].titolo) && /il PC non ha risposto\. Guarda la stampante prima di rifarla/.test(l[0].testo) && !tel.avvisi.length,
    `incerto: una carta «${l[0] && l[0].titolo} · ${l[0] && l[0].testo}», nessun avviso che sparisce`);
  const dopo = Date.now;
  Date.now = () => dopo() + 3600e3;
  check(tel.ordiniDi("E7").length === 1, "…ancora lì un'ora dopo: se ne va solo col suo ✕");
  Date.now = dopo;
  // la risposta arriva tardi: prende il posto della carta del telefono
  const t = tel.chiesti[0].o.tardi, oid = tel.chiesti[0].args.oid;
  t({ ok: true, dati: { ordini: [{ id: "ana" + oid + "x", ep: "E7", paziente: "VERDI ANNA", n: 2, tono: "ok", titolo: "Stampata", testo: "", fine: true }] } });
  check(tel.S.ordini.get("ana" + oid + "x").titolo === "Stampata", "la risposta arrivata tardi: la carta dice com'è andata sul PC");
  const inc = telefono({ risposta: async () => { throw Object.assign(new Error("Il PC si è riavviato"), { incerto: true }); } });
  aperto(inc);
  await inc.anagStampa("E7");
  check(inc.ordiniDi("E7").some((x) => x.tono === "warn" && x.fine), "«incerto» detto dal PC (riavvio a metà): la stessa carta che resta");
}
{
  // un no chiaro resta nel foglio; un PC che non conosce il comando lo dice
  const no = telefono({ risposta: async () => { throw new Error("Sulla pagina del paziente non c'è «Stampa Bracciale»: niente stampato"); } });
  aperto(no);
  await no.anagStampa("E7");
  check(/non c'è «Stampa Bracciale»/.test(no.S.anag.errore) && !no.S.ordini.size, "rifiutato: la frase del PC nel foglio, nessuna carta");
  const ign = telefono({ risposta: async () => { throw new Error("Comando sconosciuto"); } });
  aperto(ign);
  await ign.anagStampa("E7");
  check(ign.S.anag.errore === ign.ANAG_VECCHIO, `un PC che non conosce il comando: «${ign.S.anag.errore}», mai muto`);
}

// ------------------------------------------------------------------ il service worker
console.log("\nextension/ponte-sw.js (vero, in una vm): «anagrafica» come una ristampa");
function pcFinto(disco, schede) {
  const mandati = [];
  class PresaFinta { constructor() { this.readyState = 3; } send() {} close() {} addEventListener() {} }
  const sw = swNuovo(disco, {
    chrome: () => ({
      runtime: { id: "abc", onMessage: { addListener() {} }, onStartup: { addListener() {} }, onInstalled: { addListener() {} }, getURL: (p) => "chrome-extension://abc/" + p,
        getManifest: () => ({ version: "3.91.0" }), getContexts: async () => [] },
      tabs: { query: async () => schede.map((s, i) => ({ id: i + 1, url: GEST + "PsoPaziente.do?EPISODIO_ID=E7", active: i === 0, windowId: 1 })),
        sendMessage: (id, m) => { mandati.push({ id, ...m }); return schede[id - 1](m); }, create: async () => ({}), update: async () => ({}), get: async () => null, remove: async () => {},
        onRemoved: { addListener() {} }, onUpdated: { addListener() {} } },
      windows: { getLastFocused: async () => null },
      alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: { addListener() {} } },
    }),
    globali: () => ({
      WebSocket: PresaFinta, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, self: {}, setInterval: () => 0, clearInterval: () => {},
      PSA_CASSA: new Map(), PONTE_HOST_FISSO: "", CONFERMATA: "Confermata", DA_CONTROLLARE: "Da controllare", NON_PARTITA: "Non partita", GUARDA: "guarda",
      ordLeggi: async () => [], sulGestionale: (u) => String(u || "").startsWith(GEST), leggibileOrd: () => true,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), KEY: (id) => "ref:" + id, REF_TTL: 6e5, stampaScelte: async () => ({ attiva: true }), staDecidiOra: async () => ({ tutte: [] }),   // (nessuna stazione: la decisione di bg.js)
      ospite: async () => ({ ok: true }), stampaPdf: async () => ({ ok: true, esito: "stampato" }), ruotaDi: () => 0, altaDi: () => "", STAMPA_PDF_MAX: 15e6,
    }),
  });
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "ponte-sw.js"]) sw.carica("extension/" + f);
  sw.mandati = mandati;
  return sw;
}
const stampata = (m) => Promise.resolve({ ok: true, dati: { ordini: [{ id: m.args.id, ep: m.args.ep, paziente: "VERDI ANNA", n: m.args.n }] }, registro: `etichetta anagrafica ×${m.args.n} dal telefono` });
{
  const pc = pcFinto(discoNuovo(), [stampata]);
  await pc.ev("ponteCaricato");
  const ora = () => pc.ev("ponteOra()");
  const prova = (extra) => pc.ev(`ponteAnagrafica(${json({ ep: "E7", oid: "numero-anag-01", nato: ora(), ...extra })})`);
  for (const [n, nome] of [[0, "0"], [11, "11"], [2.5, "2.5"], ["3", "\"3\""], [undefined, "senza n"]]) {
    const prima = pc.mandati.length;
    const r = await prova(n === undefined ? {} : { n });
    check(r && r.ok === false && /da 1 a 10/.test(r.errore) && pc.mandati.length === prima, `n = ${nome}: rifiutato sul PC, nessuna scheda toccata (${r && r.errore})`);
  }
  let r = await prova({ n: 3, nato: ora() - 45e3 });
  check(r && r.ok === false && r.scaduto === true && !pc.mandati.length, "arrivata 45 secondi dopo il tocco: «Scaduta: non inviata», niente stampato");
  r = await prova({ n: 3, oid: "corto" });
  check(r && r.ok === false && /senza numero/.test(r.errore) && !pc.mandati.length, "senza il numero del tocco (oid): rifiutata");
  r = await prova({ n: 3, ep: undefined });
  check(r && r.ok === false && !pc.mandati.length, "senza paziente: rifiutata");
  r = await prova({ n: 3, dest: "stazione" });
  const m = pc.mandati[0];
  check(r && r.ok && m && m.t === "ponteEsegui" && m.cmd === "anagrafica" && json(m.args) === json({ ep: "E7", dest: "stazione", n: 3, id: "ananumero-anag-01x" }),
    `valida: alla scheda «anagrafica» con l'episodio, n, dest e l'id del tocco — ${json(m && m.args)}`);
  check(pc.ev("pt.registro").some((x) => x.testo === "etichetta anagrafica ×3 dal telefono") && !/VERDI/.test(json(pc.ev("pt.registro"))), "nel registro del ponte «etichetta anagrafica ×3 dal telefono», senza nomi");
  check(pc.ev(`PONTE_UNA_VOLTA.has("anagrafica") && PONTE_LETTURA.has("anagrafica") && !PONTE_RQ_PROPRI.has("anagrafica") && PONTE_ATTESA.anagrafica === PONTE_ATTESA.ristampa`),
    "come «ristampa»: una scheda sola (PONTE_UNA_VOLTA), fra le letture del mini, il numero nel giro comune, la stessa attesa");
  check((await pc.ev("ponteStampaDove()")).anag === true, "il catalogo dice che questo PC la sa fare (stampa.anag)");
}
{
  // una scheda che tace: «non so», e la scheda dopo NON la riceve (sarebbero due stampe)
  const pc = pcFinto(discoNuovo(), [() => new Promise(() => {}), stampata]);
  await pc.ev("ponteCaricato");
  pc.ev("PONTE_ATTESA.anagrafica = 30");
  const r = await pc.ev(`ponteAnagrafica({ ep: "E7", n: 2, oid: "numero-anag-02", nato: ponteOra() })`);
  check(r && r.ok === false && r.incerto === true && pc.mandati.length === 1 && pc.mandati[0].id === 1, "la prima scheda tace: «incerto», e la seconda non la riceve");
}
{
  // il numero (rq): rimandata, la stessa risposta; dopo un riavvio a metà, «non si sa» — mai una seconda stampa
  let lente = 0;
  const pc = pcFinto(discoNuovo(), [(m) => { lente++; return new Promise((r) => setTimeout(() => r(stampata(m)), 20)); }]);
  await pc.ev("ponteCaricato");
  pc.ev(`globalThis.__usciti = []; pt.sessione = { canale: { cifra: async (o) => { __usciti.push(o); return new Uint8Array(1); } }, n: 0, ultimo: 0 };`);
  const d = (id, rq, oid = "numero-anag-03") => json({ id, cmd: "anagrafica", ep: "E7", n: 2, oid, rq });
  await Promise.all([pc.ev(`ponteComandoOra(pt.sessione, Object.assign(${d(1, "rq-anag-000001")}, { nato: ponteOra() }))`),
    pc.ev(`ponteComandoOra(pt.sessione, Object.assign(${d(2, "rq-anag-000001")}, { nato: ponteOra() }))`)]);
  await pc.ev(`ponteComandoOra(pt.sessione, Object.assign(${d(3, "rq-anag-000001")}, { nato: ponteOra() }))`);
  const usciti = pc.ev("__usciti").filter((x) => x.re != null);
  check(lente === 1 && usciti.length === 3 && usciti.every((x) => x.ok), `lo stesso rq tre volte (due insieme): una stampa sola, tre risposte uguali (${lente} alla scheda)`);
  // il service worker riavviato: la sessione ripresa porta i numeri annotati (rqSalvo) — uno a metà, uno fatto
  pc.ev(`pt.sessione = { canale: pt.sessione.canale, n: 0, ultimo: 0, rqSalvo: { "rq-anag-000002": { ts: ponteOra(), r: null }, "rq-anag-000003": { ts: ponteOra(), r: { ok: true, dati: { ordini: [] } } } } };`);
  await pc.ev(`ponteComandoOra(pt.sessione, Object.assign(${d(4, "rq-anag-000002", "numero-anag-04")}, { nato: ponteOra() }))`);
  await pc.ev(`ponteComandoOra(pt.sessione, Object.assign(${d(5, "rq-anag-000003", "numero-anag-05")}, { nato: ponteOra() }))`);
  const u4 = pc.ev("__usciti").find((x) => x.re === 4), u5 = pc.ev("__usciti").find((x) => x.re === 5);
  check(lente === 1 && u4 && u4.ok === false && u4.incerto === true, "dopo un riavvio, rimandata una che era a metà: «non si sa», niente ristampato");
  check(lente === 1 && u5 && u5.ok === true, "…e una già fatta: la sua risposta, niente ristampato");
}

// ------------------------------------------------------------------ la scheda
console.log("\nsrc/core/75-ponte.js: ponteAnagrafica, il link di QUESTO episodio e la stampa del pannello");
const BASE = leggi("src/core/41-pannello-base.js"), PONTE = leggi("src/core/75-ponte.js"), CLASSE = leggi("src/core/42-panel-classe.js");
const schedaSrc = pezzo(BASE, "  function linkBracciale(doc, ep, base) {", "  const RADIO_SET", "linkBracciale, braccialeJobs")
  + pezzo(PONTE, "  async function pontePaginaStampe(p, ", "  // Un comando del telefono, eseguito qui.", "ponteAnagrafica");
const viaSrc = pezzo(CLASSE, "    async braccialeVia() {", "    // La stazione di stampa", "braccialeVia");
const COPIE_MAX = +/const COPIE_MAX = (\d+);/.exec(leggi("src/core/00-intestazione.js"))[1];
const docCon = (hrefs) => ({
  querySelectorAll: (sel) => (sel === 'a[href*="PsoBraccialettoHMIMU"]' ? hrefs.map((h) => ({ getAttribute: () => h })) : []),
  querySelector: (sel) => (sel === 'a[href*="PsoBraccialettoHMIMU"]' && hrefs.length ? {} : null),
});
function scheda({ hrefs = [], epPagina = "E7", risposte = [{ ok: true, id: "" }] } = {}) {
  const chiesti = [], lette = [];
  const ctx = vm.createContext({
    URL, COPIE_MAX, console, location: { href: `${GEST}PsoPaziente.do?EPISODIO_ID=E7` },
    ponteUrlPaziente: (p) => `${GEST}PsoPaziente.do?EPISODIO_ID=${p.ep}`, senzaPagina: () => "Nessuna pagina",
    fetchDoc: async (url) => { lette.push(url); return { doc: docCon(hrefs), url }; }, classify: () => "patient", findEpisodeId: () => epPagina,
    ask: async (m) => { chiesti.push(JSON.parse(JSON.stringify(m))); const r = risposte[Math.min(chiesti.length - 1, risposte.length - 1)]; return { ...r, ...(r.ok && !r.id ? { id: m.job.id } : {}) }; },
    printModel: () => ({}), printJobsFor: () => [], printMeta: () => ({}), richiesteStampabili: () => [], printLabelFor: () => "",
  });
  vm.runInContext(schedaSrc + `\nglobalThis.anag = ponteAnagrafica; globalThis.jobs = braccialeJobs; globalThis.link = linkBracciale;
    globalThis.pannello = (url, n) => { let presi = null; const o = { _brac: { url, ep: "E7", n }, root: { querySelector: () => null }, contoIcona() {}, braccialeDentro() { return ""; }, nomePaziente() { return "VERDI ANNA"; },
      ${viaSrc} };
      const avviaStampa = (j, opz) => { presi = { jobs: j, dest: opz.dest }; };
      return o.braccialeVia.call(o).then(() => presi); };`, ctx, { filename: "anagrafica (frammenti)" });
  return { ctx, chiesti, lette };
}
const P = { ep: "E7", name: "VERDI ANNA" };
{
  for (const n of [0, 11, 2.5, "3", undefined]) {
    const s = scheda({ hrefs: [linkDi("E7")] });
    const r = await s.ctx.anag(P, { id: "ananumero-anag-09x", n });
    check(r.ok === false && /da 1 a 10/.test(r.errore) && !s.chiesti.length && !s.lette.length, `n = ${json(n) || "senza"}: rifiutato nella scheda, niente letto né stampato`);
  }
  let s = scheda({ hrefs: [] });
  let r = await s.ctx.anag(P, { id: "ananumero-anag-10x", n: 2 });
  check(r.ok === false && /non c'è «Stampa Bracciale»/.test(r.errore) && !s.chiesti.length, `nessun link sulla pagina: «${r.errore}», niente stampato`);
  s = scheda({ hrefs: [linkDi("E8")] });
  r = await s.ctx.anag(P, { id: "ananumero-anag-11x", n: 2 });
  check(r.ok === false && /altro episodio/.test(r.errore) && !s.chiesti.length, `il link è di un altro episodio: «${r.errore}», niente stampato`);
  s = scheda({ hrefs: [linkDi("E7")], epPagina: "E8" });
  r = await s.ctx.anag(P, { id: "ananumero-anag-12x", n: 2 });
  check(r.ok === false && /altro episodio/.test(r.errore) && !s.chiesti.length, "la pagina riletta è di un altro episodio: niente stampato");
  s = scheda({ hrefs: ["/sa4pso/jasperservlet?REPORT=PsoBraccialettoHMIMU&EPISODIO_ID=E7"].map((h) => "https://altro.example" + h) });
  r = await s.ctx.anag(P, { id: "ananumero-anag-13x", n: 2 });
  check(r.ok === false && !s.chiesti.length, "un link d'un'altra origine: non è il nostro, niente stampato");
}
{
  // valida: esattamente la stampa del bottone del pannello per N copie
  for (const [n, dest] of [[1, undefined], [3, "stazione"], [COPIE_MAX, "qui"]]) {
    const s = scheda({ hrefs: [linkDi("E8"), linkDi("E7")] });
    const r = await s.ctx.anag(P, { id: "ananumero-anag-20x", n, ...(dest ? { dest } : {}) });
    const pan = await s.ctx.pannello(linkDi("E7"), n);
    const j = s.chiesti[0] && s.chiesti[0].job;
    check(r.ok && s.chiesti.length === 1 && s.chiesti[0].t === "ordineFogli" && j.id === "ananumero-anag-20x" && json(j.jobs) === json(pan.jobs) && j.jobs.length === n
      && j.jobs.every((x) => x.url === linkDi("E7")) && j.dest === (dest === "stazione" ? "stazione" : "qui"),
      `n = ${n}: un ordineFogli, gli stessi lavori del bottone del pannello (${j && j.jobs.map((x) => x.name).join(", ")}), il link di E7, dest «${j && j.dest}»`);
    check(r.registro === `etichetta anagrafica ×${n} dal telefono` && !/VERDI/.test(r.registro), `…nel registro «${r.registro}», mai il nome`);
  }
  const s = scheda({ hrefs: [linkDi("E7")], risposte: [{ ok: false }] });
  const r = await s.ctx.anag(P, { id: "ananumero-anag-21x", n: 2 });
  check(r.ok === false && r.incerto === true && s.chiesti.length === 3 && s.chiesti.every((x) => x.job.id === "ananumero-anag-21x"),
    "il service worker non risponde: tre volte lo stesso numero (una stampa sola), poi «non so»");
  const no = scheda({ hrefs: [linkDi("E7")], risposte: [{ ok: false, no: true }] });
  const r2 = await no.ctx.anag(P, { id: "ananumero-anag-22x", n: 2 });
  check(r2.ok === false && !r2.incerto && /stampa automatica non è impostata/.test(r2.errore) && no.chiesti.length === 1, `senza stampa automatica: «${r2.errore}»`);
}
{
  // bg.js: questi lavori sono «solo etichetta anagrafica» — una stampa per N copie, dietro le etichette di un ordine
  const BG = leggi("extension/bg.js");
  const righe = BG.split("\n").filter((r) => /^const (braccialeUrl|soloBracciale|copieUnite) = /.test(r)).join("\n");
  const ctx = vm.createContext({ URL, SA4 });
  vm.runInContext(righe + "\nglobalThis.solo = soloBracciale; globalThis.unite = copieUnite;", ctx);
  const s = scheda();
  const j = s.ctx.jobs(linkDi("E7"), 4);
  check(righe.split("\n").length === 3 && ctx.solo({ stampa: { jobs: j } }) && ctx.unite({ stampa: { jobs: j } }), "in bg.js sono «solo etichetta anagrafica»: una stampa con le sue copie (soloBracciale, copieUnite)");
  check(/const jobs = braccialeJobs\(t\.url, t\.n\);/.test(CLASSE) && (leggi("src/core/75-ponte.js").match(/braccialeJobs\(/g) || []).length === 1,
    "un solo costruttore delle copie: il bottone del pannello e il telefono usano braccialeJobs");
  check(/"anagrafica",/.test(pezzo(leggi("src/core/00-intestazione.js"), "const PONTE_LETTURA_SCHEDA", "]);", "PONTE_LETTURA_SCHEDA")), "nella scheda in sola lettura passa, come la ristampa");
}

console.log(`\n${ko ? "ANAGRAFICA-TEL: " + ko + " NON VANNO" : "ANAGRAFICA-TEL: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
