#!/usr/bin/env node
/*
 * «Vedi» sul telefono: la prima immagine di uno studio, copiata dallo schermo del PC — sui pezzi VERI:
 *   - la scheda (src/core/12 immaginiModel con `attesa`/`ref`, 75 immaginiTelefono, pontePaginaStampe,
 *     ponteImmagine) sulla pagina inventata test/nodo/rx-immagini.html, letta col DOM piccolo di rx-immagini.mjs;
 *   - il service worker (extension/ponte-sw.js + immagine-sw.js in una vm, sul chrome finto di chrome-finto.mjs:
 *     finestre, schede, executeScript che SERIALIZZA la funzione e la fa girare con una pagina finta);
 *   - la funzione che guarda il canvas (ponteImmLeggi), vera, su canvas finti: un disegno di prova generato qui
 *     (righe e quadri), mai l'immagine di una persona;
 *   - il telefono (public/ponte/app.js: vediApri, immCarica, foglioImm, immChiudi, rxPronteHtml), collegato al
 *     service worker attraverso ponteComandoOra: i pezzi viaggiano dove viaggiano quelli dei PDF.
 * Nessuna rete, nessun gestionale, nessun visualizzatore. (npm run test:nodo)
 */
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { discoNuovo, swNuovo, leggi, finestreFinte, giri } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const json = (x) => JSON.stringify(x);
const qui = dirname(fileURLToPath(import.meta.url));
const pezzo = (src, da, a, nome) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${nome}: non trovato (${da.trim().slice(0, 50)}…)`);
  return src.slice(i, j);
};
const aspetta = async (cond, ms = 3000) => { const fine = Date.now() + ms; while (!cond() && Date.now() < fine) await new Promise((r) => setTimeout(r, 5)); return cond(); };

// ------------------------------------------------------------ la pagina del paziente (inventata) e la scheda
const RXI = readFileSync(join(qui, "rx-immagini.mjs"), "utf8");
const parse = new Function(pezzo(RXI, "const VUOTI = ", "// ------------------------------------------------------------ il codice vero", "il DOM piccolo") + "\nreturn parse;")();
const HTML = readFileSync(join(qui, "rx-immagini.html"), "utf8");
const GEST = "https://gestionale.esempio.invalid";
const BASE = `${GEST}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodio&EPISODIO_ID=900001`;
const LINK_ATTESA = `${GEST}/sa4/restrict2/Sa4ViewerExtRedirect.do?ASSISTITO_ID=ESEMPIO00000002&REFERTO_SISTEMA=HL7RIS&REFERTO_ID=00000001-3`;
const HOST = "mmeviewer.multimedica.root.lan";
const VISORE = (acc) => `http://${HOST}:18188/e4cure/eviewer/viewer?requestType=STUDY&accessionNumber=${acc}&account=`;
const SCHEDA = [
  pezzo(leggi("src/core/05-utili.js"), "  function param(", "  // --- windows-1252", "param"),
  pezzo(leggi("src/core/14-storico-risultati.js"), "  function istanteDa(", "  function risultatiModel(", "istanteDa"),
  pezzo(leggi("src/core/16-esiti-carrello.js"), "  const shortLabel = ", "\n", "shortLabel") + "\n",
  pezzo(leggi("src/core/12-modelli-stampa-referti.js"), "  function refertiModel(", "  // Viewers often", "refertiModel, immaginiModel"),
  pezzo(leggi("src/core/75-ponte.js"), "  function immaginiTelefono(", "  // Gli esiti di un paziente", "immaginiTelefono"),
  pezzo(leggi("src/core/75-ponte.js"), "  async function pontePaginaStampe(p, ", "  async function ponteMappaStampe(", "pontePaginaStampe"),
  pezzo(leggi("src/core/75-ponte.js"), "  // «Vedi» sul telefono: la pagina del paziente riletta qui", "  // Un comando del telefono, eseguito qui.", "ponteImmagine"),
].join("");
function scheda({ html = HTML, epPagina = (ep) => ep, login = false } = {}) {
  const lette = [];
  const ctx = vm.createContext({
    URL, console, location: { href: BASE },
    ponteUrlPaziente: (p) => `${BASE}&X=${p.ep}`, senzaPagina: () => "Nessuna pagina",
    fetchDoc: async (url) => { lette.push(url); return { doc: parse(html), url }; },
    classify: () => (login ? "login" : "patient"), findEpisodeId: (doc, u) => epPagina(new URL(u).searchParams.get("X") || "E7"),
  });
  vm.runInContext(SCHEDA + "\nglobalThis.F = { immaginiModel, immaginiTelefono, refertiModel, ponteImmagine };", ctx, { filename: "rx-vedi (frammenti della scheda)" });
  // (findEpisodeId: la pagina di chi l'ha chiesta, se non si dice altro)
  ctx.F.ponte = (p) => { ctx.location.href = BASE; return ctx.F.ponteImmagine(p); };
  return { F: ctx.F, lette };
}

console.log("\nla scheda: le fotocamere della pagina, e quali il telefono può guardare");
{
  const { F } = scheda();
  const doc = parse(HTML);
  const im = F.immaginiModel(doc, BASE);
  const a = im.find((x) => x.id === "00000001-3"), r = im.find((x) => x.id === "00000000-7");
  check(a && a.attesa === true && !a.ref, "la RX con le immagini e senza referto: `attesa`, nessun referto");
  check(r && !r.attesa && r.ref === "bbbb0001-0000-0000-0000-000000000001", `la RX refertata: il referto della stessa cella (${r && r.ref})`);
  const referti = F.refertiModel(doc, BASE);
  const tel = F.immaginiTelefono(doc, BASE, referti);
  check(json(tel.map((x) => [x.id, !!x.attesa, x.ref || ""])) === json([["00000001-3", true, ""], ["00000000-7", false, "bbbb0001-0000-0000-0000-000000000001"]]),
    `per il telefono: le due certe (${json(tel.map((x) => x.id))})`);
  check(tel.every((x) => !("url" in x)), "…senza l'indirizzo (il numero dello studio va al service worker, che lo cambia)");
  check(F.immaginiTelefono(doc, BASE, []).every((x) => x.attesa), "un referto che non è fra quelli della pagina: niente «Vedi» sul referto");
  // due «REFERTO» nella stessa cella: non si sa quale — niente
  const due = HTML.replace("REFERTO_ID=bbbb0001-0000-0000-0000-000000000001','HL7RIS')\"><img src=\"../images/referto.gif\"></a>",
    "REFERTO_ID=bbbb0001-0000-0000-0000-000000000001','HL7RIS')\"><img src=\"../images/referto.gif\"></a><a href=\"#\" title=\"REFERTO\" onclick=\"javascript:window.open('../../sa4/restrict2/Sa4ViewerExtRedirect.do?REFERTO_SISTEMA=HL7RIS&amp;REFERTO_ID=bbbb0002','HL7RIS')\"></a>");
  check(due !== HTML && !F.immaginiModel(parse(due), BASE).find((x) => x.id === "00000000-7").ref, "due referti nella stessa cella: non è certo, nessun `ref`");
}
{
  const s = scheda();
  const r = await s.F.ponte({ ep: "E7", name: "VERDI ANNA" });
  const x = r.ok && r.dati.immagini.find((y) => y.id === "00000001-3");
  check(r.ok && s.lette.length === 1 && x && x.url === LINK_ATTESA, `ponteImmagine: la pagina riletta una volta, il link com'è nella pagina (${x && x.url})`);
  const altro = scheda({ epPagina: () => "E8" });
  const r2 = await altro.F.ponte({ ep: "E7", name: "VERDI ANNA" });
  check(!r2.ok && /altro episodio: niente aperto/.test(r2.errore), `la pagina riletta è di un altro episodio: «${r2.errore}»`);
  const lg = await scheda({ login: true }).F.ponte({ ep: "E7" });
  check(!lg.ok && lg.sessione === true, "sessione del gestionale scaduta: lo dice, niente aperto");
}

// ------------------------------------------------------------ il visualizzatore finto: canvas di prova
// Un canvas finto: `colore(x, y, n)` → [r, g, b, a] alla lettura n (1, 2, …). Un disegno di prova (righe, quadri).
// Il canvas della PAGINA: chi lo copia (drawImage in un canvas suo) ne vede i pixel; `contesti` dice chi gli ha
// chiesto un contesto (getContext: il visualizzatore non l'ha ancora preparato — non lo si tocca).
// `webgl`: "tiene" (preserveDrawingBuffer) — la copia lo vede; true — la copia viene vuota (trasparente).
function tela(W, H, colore, { sporca = false, stile, webgl = false, nome = "" } = {}) {
  const t = { width: W, height: H, stile, nome, letture: 0, contesti: [],
    getBoundingClientRect: () => ({ width: W / 2, height: H / 2 }),
    getContext: (k) => { t.contesti.push(k); return null; },
    // (per il canvas di copia: i pixel di questa tela — o del ritaglio [sx, sy, sw, sh] — scalati su w×h;
    // `conta` false: la rilettura del ritaglio già disegnato, che non è un nuovo sguardo)
    __copia: (w, h, [sx, sy, sw, sh] = [0, 0, W, H], conta = true) => {
      if (sporca) { const e = new Error("The canvas has been tainted by cross-origin data."); e.name = "SecurityError"; throw e; }
      if (conta) t.letture++;
      const d = new Uint8ClampedArray(w * h * 4);
      if (webgl === true) return d;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const c = colore(sx + Math.floor(x * sw / w), sy + Math.floor(y * sh / h), t.letture), i = (y * w + x) * 4;
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3];
      }
      return d;
    } };
  return t;
}
const prova = (x, y) => ((x >> 4) + (y >> 4)) % 2 ? [220, 220, 220, 255] : [(x * 3) & 255, (y * 5) & 255, 60, 255];   // quadri e sfumature
const jpegFinto = (n) => { const u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = (i * 31 + 7) & 255; u.set([0xff, 0xd8, 0xff, 0xe0]); u[n - 2] = 0xff; u[n - 1] = 0xd9; return u; };
// (3.98.2) un JPEG finto con le sue misure nel SOF (baseline, C0): come quello del codificatore di Chrome, w×h
const jpegDi = (n, w, h, sof = 0xc0) => { const u = jpegFinto(n); if (n >= 16) u.set([0xff, 0xd8, 0xff, sof, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03], 0); return u; };
// La pagina che la scheda ha davanti: il visualizzatore (canvas()) o il rinvio del gestionale (nessun canvas).
// `finestre`: la window di ogni scheda (per la protesi, nel mondo della pagina): il suo rAF vero non scatta mai
// (la finestra dietro le altre), i suoi richiami e i suoi setTimeout si contano.
// `tocco()`: psassist:tocco.v1 nella memoria del gestionale (l'ultimo tasto o clic di qualcuno al PC)
function pagine({ canvas = () => [], jpeg = 6000, tocco = () => 0 } = {}) {
  const codifiche = [], finestre = new Map();
  class Document {}
  const finestraDi = (id) => {
    if (!finestre.has(id)) finestre.set(id, { requestAnimationFrame: () => 0, cancelAnimationFrame() {}, setTimeout, clearTimeout,
      addEventListener(tipo, f, cattura) { (this.ascolti = this.ascolti || []).push({ tipo, cattura }); } });
    return finestre.get(id);
  };
  const pagina = (t) => {
    let u;
    try { u = new URL(t.url); } catch { return null; }
    if (u.hostname !== HOST && u.origin !== GEST) return null;   // (senza permesso: Chrome non inietta)
    return {
      window: finestraDi(t.id), Document, performance,
      localStorage: { getItem: (k) => (k === "psassist:tocco.v1" && u.origin === GEST ? String(tocco()) : null) },
      location: { hostname: u.hostname, pathname: u.pathname, search: u.search, href: t.url }, btoa, URLSearchParams,
      getComputedStyle: (el) => el.stile || { display: "block", visibility: "visible", opacity: "1" },
      document: {
        querySelectorAll: (sel) => (sel === "canvas" && u.hostname === HOST ? canvas() : []),
        createElement: (tag) => {
          const c = { tag, width: 0, height: 0, disegno: null,
            // (drawImage a 5 argomenti: tutta la sorgente; a 9: il ritaglio sx, sy, sw, sh — la copia la guarda tutta)
            getContext: () => ({ fillStyle: "", fillRect() {}, drawImage: (src, ...a) => {
              const [sx, sy, sw, sh, , , w, h] = a.length === 8 ? a : [0, 0, src.width, src.height, ...a];
              c.da = src; c.ritaglia = a.length === 8; c.disegno = { src: src.width + "x" + src.height, nome: src.nome || "", w, h, ritaglio: [sx, sy, sw, sh] }; },
              getImageData: (x0, y0, w, h) => ({ data: c.da && c.da.__copia ? c.da.__copia(w, h, c.disegno.ritaglio, !c.ritaglia) : new Uint8ClampedArray(w * h * 4), width: w, height: h }) }),
            toBlob: (cb, tipo, q) => { codifiche.push({ tipo, q, w: c.width, h: c.height, disegno: c.disegno }); setTimeout(() => cb(new Blob([jpegDi(typeof jpeg === "function" ? jpeg() : jpeg, c.width, c.height)], { type: tipo })), 1); } };
          return c;
        },
      },
    };
  };
  return { pagina, codifiche, finestre };
}
// il rinvio del gestionale porta il visualizzatore sullo studio della fotocamera (accessionNumber = REFERTO_ID), o su `acc`
const VA = (acc) => (url) => [{ url, status: "complete" }, { url: VISORE(acc ?? new URL(url).searchParams.get("REFERTO_ID")), status: "loading" }, { status: "complete" }];

// ------------------------------------------------------------ il PC: service worker vero, chrome finto
function pcFinto({ disco = discoNuovo(), percorso = VA(), pg = pagine(), html = HTML, epPagina, solo = false, ff: ff0, ultima, rifiuta, sposta } = {}) {
  const ff = ff0 || finestreFinte({ percorso, pagina: pg.pagina, passo: 12, ultima, rifiuta, sposta });
  const mandati = [], errori = [], zip = [];
  const s = scheda({ html, ...(epPagina ? { epPagina } : {}) });
  class PresaFinta { constructor() { this.readyState = 3; } send() {} close() {} addEventListener() {} }
  const sw = swNuovo(disco, {
    chrome: () => ({
      runtime: { id: "abc", onMessage: { addListener() {} }, onStartup: { addListener() {} }, onInstalled: { addListener() {} }, getURL: (p) => "chrome-extension://abc/" + p,
        getManifest: () => ({ version: "3.91.0", host_permissions: solo ? [] : [`${GEST}/*`, `http://${HOST}/*`, `https://${HOST}/*`] }), getContexts: async () => [] },
      // (con `url`: le schede del gestionale che ci sono davvero — una del medico, la 900, se il test la mette)
      tabs: { ...ff.tabs, query: async (q) => (q && q.url ? [...ff.schede.values()].filter((t) => String(t.url || "").startsWith(GEST)).map((t) => ({ ...t }))
        : [{ id: 1, url: `${GEST}/sa4pso/PsoPaziente.do?EPISODIO_ID=E7`, active: true, windowId: 1 }]),
        sendMessage: async (id, m) => { mandati.push(JSON.parse(JSON.stringify(m))); return m.cmd === "immagine" ? s.F.ponte({ ep: m.args.ep, name: "VERDI ANNA" }) : { ok: false, errore: "?" }; },
        create: async () => ({}), update: async (id, info) => { (ff.chiamate.schede = ff.chiamate.schede || []).push({ id, ...info }); return {}; }, remove: async () => {} },
      windows: ff.windows, scripting: ff.scripting,
      alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: { addListener() {} } },
    }),
    globali: () => ({
      SA4: GEST, WebSocket: PresaFinta, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, setInterval: () => 0, clearInterval: () => {},
      self: { PSA_SOLO_STAZIONE: solo, PSA_SOLA_LETTURA: solo },
      PSA_CASSA: new Map(), PONTE_HOST_FISSO: "", CONFERMATA: "Confermata", DA_CONTROLLARE: "Da controllare", NON_PARTITA: "Non partita", GUARDA: "guarda",
      ordLeggi: async () => [], sulGestionale: (u) => { try { return new URL(u).origin === GEST; } catch { return false; } }, leggibileOrd: () => true,
      corto: (x, n = 160) => String(x == null ? "" : x).slice(0, n), KEY: (id) => "ref:" + id, REF_TTL: 6e5, stampaScelte: async () => ({ attiva: true }),
      segnaErrore: (tipo, dati) => { errori.push({ tipo, dati: JSON.parse(JSON.stringify(dati)) }); },
      regPronto: Promise.resolve(), regCattura: () => true, regAccoda: (tipo, x) => zip.push({ tipo, x: JSON.parse(JSON.stringify(x)) }),   // (il registratore: registra.js)
      ospite: async () => ({ ok: true }), stampaPdf: async () => ({ ok: true, esito: "stampato" }), ruotaDi: () => 0, altaDi: () => "", STAMPA_PDF_MAX: 15e6,
    }),
  });
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "ponte-sw.js", "immagine-sw.js"]) sw.carica("extension/" + f);
  Object.assign(sw, { ff, pg, mandati, errori, zip, sc: s });
  return sw;
}
let idc = 1;
async function avvia(pc) {
  await pc.ev("ponteCaricato");
  await pc.ev("ponteImmAvvio");
  pc.ev(`Object.assign(PONTE_IMM_TEMPI, { arrivo: 500, primo: 700, attimo: 400, max: 1100, fermo: 60, guarda: 25, onda: 20, raf: 10, quiete: 300, quieteMax: 1500 });
    globalThis.__usciti = []; pt.presa = pt.presa || { manda: () => true, ferma: async () => {} };
    pt.sessione = { canale: { cifra: async (o) => { __usciti.push(JSON.parse(JSON.stringify(o))); return new Uint8Array(1); } }, n: 0, ultimo: 0 };`);
  return pc;
}
// un comando del telefono, per la strada vera (ponteComandoOra): la risposta che esce
async function comando(pc, cmd, args = {}, rq = "") {
  const id = idc++;
  await pc.ev(`ponteComandoOra(pt.sessione, ${json({ id, cmd, ...args, ...(rq ? { rq } : {}) })})`);
  return pc.ev("__usciti").find((x) => x.re === id);
}
// gli esiti al telefono: i gettoni (la stessa strada degli esiti veri: ponteOffriPdf)
async function gettoni(pc, ep = "E7") {
  const doc = parse(HTML), F = pc.sc.F;
  const imm = F.immaginiTelefono(doc, BASE, F.refertiModel(doc, BASE));
  const r = await pc.ev(`ponteOffriPdf(pt.sessione, ${json({ ok: true, dati: { ep, referti: [], immagini: imm } })}, ${json(ep)})`);
  return r.dati.immagini || [];
}
const finestraChiusa = (pc) => pc.ff.finestre.size === 0 && !("ponte.immagine.finestra" in pc.disco.session);
const registro = (pc) => json(pc.ev("pt.registro"));
const registroPulito = (pc) => !/VERDI|E7|00000001-3|00000000-7|bbbb0001|Sa4Viewer|mmeviewer|ESEMPIO/.test(registro(pc));

console.log("\nil gettone: mai l'indirizzo né il numero dello studio; uno sconosciuto non apre niente");
{
  const pc = await avvia(pcFinto());
  const g = await gettoni(pc);
  const testo = json(g);
  check(g.length === 2 && g.every((x) => /^[\w-]{16}$/.test(x.tok)) && json(Object.keys(g[0]).sort()) === json(["attesa", "passi", "quando", "titolo", "tok"]),
    `al telefono: gettone, titolo, ora, attesa/ref — ${testo.slice(0, 140)}…`);
  check(!/00000001-3|00000000-7|Sa4Viewer|restrict2|ASSISTITO|ESEMPIO|http/.test(testo) && g.every((x) => !("id" in x) && !("url" in x)), "nessun numero di studio, nessun indirizzo, nessun ASSISTITO_ID");
  check(g.find((x) => x.ref) && g.find((x) => x.ref).ref === "bbbb0001-0000-0000-0000-000000000001", "il referto della stessa cella (`ref`: il numero del referto, che il telefono ha già)");
  const g2 = await gettoni(pc);
  check(json(g2.map((x) => x.tok)) === json(g.map((x) => x.tok)), "nella stessa sessione, lo stesso gettone");
  const gE8 = await gettoni(pc, "E8");
  check(gE8.every((x) => !g.some((y) => y.tok === x.tok)), "un altro episodio, altri gettoni");
  const pc2 = await avvia(pcFinto());
  const h = await gettoni(pc2);
  check(h.every((x) => !g.some((y) => y.tok === x.tok)), "un'altra sessione (un altro sale): altri gettoni — uno di prima non vale");
  for (const [tok, nome] of [["AAAAAAAAAAAAAAAA", "inventato"], [h[0].tok, "di un'altra sessione"], ["corto", "storto"], [undefined, "mancante"]]) {
    const r = await comando(pc, "immagine", { ep: "E7", nato: Date.now(), ...(tok ? { tok } : {}) }, "rq-imm-tok-" + nome.length);
    check(r && !r.ok && r.errore === "Immagine non disponibile: riapri gli esiti" && !pc.mandati.length && !pc.ff.chiamate.create.length,
      `gettone ${nome}: «${r && r.errore}», nessuna pagina letta, nessuna finestra`);
  }
  // senza il file del service worker per «Vedi», gli esiti non portano niente (mai il numero dello studio)
  const vecchio = pcFinto();
  vecchio.ev("ponteOffriImmagini = undefined");
  await avvia(vecchio);
  const v = await vecchio.ev(`ponteOffriPdf(pt.sessione, ${json({ ok: true, dati: { referti: [], immagini: [{ id: "00000001-3", label: "RX" }] } })}, "E7")`);
  check(!("immagini" in v.dati), "senza chi li cambia in gettoni, gli studi non vanno al telefono");
  // il gettone di E7 mandato con E8: la pagina di E8 non ha quello studio
  const pc3 = await avvia(pcFinto());
  const t7 = (await gettoni(pc3))[0].tok;
  await gettoni(pc3, "E8");
  pc3.ev("pt.sessione.immTok.add(" + json(t7) + ")");
  const r3 = await comando(pc3, "immagine", { ep: "E8", tok: t7, nato: Date.now() }, "rq-imm-e8-0001");
  check(r3 && !r3.ok && r3.errore === "Sulla pagina del paziente non c'è più il link alle immagini" && !pc3.ff.chiamate.create.length, "il gettone di un paziente con l'episodio di un altro: niente aperto");
}

console.log("\nil link aperto è quello della pagina, byte per byte; l'immagine arriva");
{
  const pg = pagine({ canvas: () => [stabile] });
  const stabile = tela(400, 300, prova);
  const pc = await avvia(pcFinto({ pg }));
  const g = await gettoni(pc);
  const r = await comando(pc, "immagine", { ep: "E7", tok: g.find((x) => x.attesa).tok, nato: Date.now() }, "rq-imm-ok-00001");
  const c = pc.ff.chiamate.create[0];
  check(c && c.url === LINK_ATTESA && pc.ff.chiamate.create.length === 1, `windows.create con il link della pagina, identico (${c && c.url})`);
  check(c && c.focused === false && c.type === "popup" && !pc.ff.chiamate.update.length, "una finestra sua, senza fuoco, e mai portata davanti");
  check(pc.mandati.length === 1 && pc.mandati[0].cmd === "immagine" && json(pc.mandati[0].args) === json({ ep: "E7" }), "alla scheda solo l'episodio (il gettone resta qui)");
  check(r && r.ok && r.dati.size === 6000 && r.dati.n === 1 && r.dati.w === 400 && r.dati.h === 300, `pronta: ${json(r && r.dati)}`);
  check(pg.codifiche.length === 1 && pg.codifiche[0].tipo === "image/jpeg" && pg.codifiche[0].q === 0.85, "JPEG, qualità 0,85, una codifica sola");
  // (3.98.2) quello che il PC manda: JPEG baseline, al più 1600 px e 1,5 MB (0,85 → 0,72 → 0,6), con tipo, misure e byte
  check(r && r.ok && r.dati.tipo === "image/jpeg" && r.dati.w === 400 && r.dati.h === 300 && r.dati.size === 6000, `col JPEG: tipo, misure e byte (${json(r && r.dati)})`);
  const pgP = pagine({ canvas: () => [tela(1100, 835, prova)], jpeg: () => (pgP.codifiche[pgP.codifiche.length - 1].q > 0.8 ? 2.1e6 : 1.2e6) });
  const pcP = await avvia(pcFinto({ pg: pgP }));
  const rp = await comando(pcP, "immagine", { ep: "E7", tok: (await gettoni(pcP))[0].tok, nato: Date.now() }, "rq-imm-peso-0001");
  check(rp && rp.ok && json(pgP.codifiche.map((c) => c.q)) === json([0.85, 0.72]) && rp.dati.size === 1.2e6 && rp.dati.tipo === "image/jpeg",
    `più di 1,5 MB a 0,85: rifatta a 0,72, e parte quella (${json(pgP.codifiche.map((c) => c.q))})`);
  check(/immagine copiata · JPEG baseline 1100×835 · 1172 KB · qualità 0,72 · guardia: lastra \(luce \d+, scarto \d+\)/.test(registro(pcP)), "…e il registro dice la qualità usata");
  // un JPEG che non è delle misure del ritaglio (o non è intero): non parte, e il registro dice perché
  const pcS = await avvia(pcFinto({ pg: pagine({ canvas: () => [tela(400, 300, prova)] }) }));
  pcS.ev(`const __veraS = ponteImmInietta; ponteImmInietta = async (t, o) => { const r = await __veraS(t, o); if (r && r.jpeg) r.jpeg = ${json(Buffer.from(jpegDi(6000, 40, 30)).toString("base64"))}; return r; };`);
  const rs = await comando(pcS, "immagine", { ep: "E7", tok: (await gettoni(pcS))[0].tok, nato: Date.now() }, "rq-imm-storta-01");
  check(rs && !rs.ok && rs.errore === "L'immagine copiata sul PC non è venuta bene: riprova" && !pcS.ev("pt.sessione.immFoto") && /JPEG non mandato: misure 40×30 invece di 400×300/.test(registro(pcS)),
    `il JPEG dice 40×30, il ritaglio era 400×300: non parte («${rs && rs.errore}»), e il registro lo dice`);
  pcS.ev(`ponteImmInietta = async (t, o) => { const r = await __veraS(t, o); if (r && r.jpeg) r.jpeg = ${json(Buffer.from(jpegDi(6000, 400, 300).slice(0, 5997)).toString("base64"))}; return r; };`);
  const rt = await comando(pcS, "immagine", { ep: "E7", tok: (await gettoni(pcS))[0].tok, nato: Date.now() }, "rq-imm-tronca-01");
  check(rt && !rt.ok && /JPEG non mandato: JPEG tronco/.test(registro(pcS)), "un JPEG senza la sua fine: non parte");
  // la copia del PC: la sua riga nel registro; una copia che non torna (misure diverse dal suo JPEG) non si serve
  const pcC = await avvia(pcFinto({ pg: pagine({ canvas: () => [tela(400, 300, prova)] }) }));
  const tC = (await gettoni(pcC))[0].tok;
  await comando(pcC, "immagine", { ep: "E7", tok: tC, nato: Date.now() }, "rq-imm-copiaR-01");
  const rc = await comando(pcC, "immagine", { ep: "E7", tok: tC, nato: Date.now() }, "rq-imm-copiaR-02");
  check(rc && rc.ok && rc.dati.copia && rc.dati.tipo === "image/jpeg" && /iPhone · immagine dalla copia del PC \(di 0 min\) · JPEG baseline 400×300 · 6 KB · guardia: lastra \(misure\)/.test(registro(pcC)) && registroPulito(pcC),
    "dalla copia del PC: anche lei col suo tipo, e la sua riga nel registro");
  const k = Object.keys(pcC.disco.session["ponte.imm.copie"])[0];
  pcC.disco.session["ponte.imm.copie"][k].w = 500;
  const rc2 = await comando(pcC, "immagine", { ep: "E7", tok: tC, nato: Date.now() }, "rq-imm-copiaR-03");
  check(rc2 && rc2.ok && !rc2.dati.copia && pcC.ff.chiamate.create.length === 2, "una copia del PC che dice 500×300 e il suo JPEG 400×300: non servita, ricopiata dallo schermo");
  check(finestraChiusa(pc), "la finestra è chiusa, e il suo numero non resta in storage.session");
  check(!pc.ff.chiamate.update.length, "disegnata subito: la finestra non è mai stata portata davanti");
  check(pc.ev("__usciti").some((x) => x.evento === "immagine" && x.fase === "aspetto"), "al telefono, arrivati sul visualizzatore: «aspetto»");
  // i pezzi: la stessa misura di quelli dei PDF
  const p0 = await comando(pc, "immaginePezzo", { i: 0 });
  const giusto = Buffer.from(jpegDi(6000, 400, 300)).toString("base64");
  check(p0 && p0.ok && p0.dati.b === giusto && p0.dati.n === 1 && p0.dati.size === 6000, "il pezzo 0: il JPEG intero, in base64");
  check(/iPhone · immagine mandata al telefono/.test(registro(pc)) && registroPulito(pc), "nel registro «immagine mandata al telefono», senza nome, numero o indirizzo");
  const sc = pc.ff.chiamate.script, sg = sc.filter((x) => x.func === "ponteImmLeggi"), pr = sc.filter((x) => x.func === "ponteImmProtesi");
  check(sg.length >= 3 && sc.every((x) => x.tabId === 500) && sg.every((x) => x.world === "ISOLATED" && x.args[0].host === HOST && x.args[0].pagina === "/e4cure/eviewer/viewer"), `executeScript solo nella scheda della finestra (${sg.length} sguardi)`);
  check(pr.length >= 1 && pr.every((x) => x.world === "MAIN" && x.subito === true) && sc.indexOf(pr[0]) < sc.indexOf(sg[0]) && sc.length === sg.length + pr.length,
    `la protesi dei tempi: nel mondo della pagina, subito, prima del primo sguardo (${pr.length})`);
  check(/iPhone · immagine copiata · JPEG baseline 400×300 · 6 KB · qualità 0,85 · guardia: lastra \(luce \d+, scarto \d+\) · strada dietro · finestra/.test(registro(pc)) && /protesi 1 · rAF da timeout \d+ · davanti 0/.test(registro(pc)), "nel registro: copiata, cosa è partito (JPEG baseline, misure, peso, qualità) e la guardia coi suoi numeri, la strada, protesi messa, quanti richiami dal setTimeout, davanti 0");
  check(pc.zip.length === 1 && pc.zip[0].tipo === "registro" && /^iPhone · immagine copiata · JPEG baseline 400×300 · [^]*? · strada dietro/.test(pc.zip[0].x.righe[0]) && registroPulito({ ev: () => pc.zip }),
    "…e la stessa riga nel registro.txt delle registrazioni (regAccoda «registro»)");
  // lo stesso numero (rq) rimandato: una finestra sola
  const r2 = await comando(pc, "immagine", { ep: "E7", tok: g.find((x) => x.attesa).tok, nato: Date.now() }, "rq-imm-ok-00001");
  check(r2 && r2.ok && pc.ff.chiamate.create.length === 1, "lo stesso tocco rimandato (rq): la stessa risposta, nessuna seconda finestra");
  // il lato lungo al più 1600
  const pgL = pagine({ canvas: () => [larga] });
  const larga = tela(2000, 1000, prova);
  const pcL = await avvia(pcFinto({ pg: pgL }));
  const gl = await gettoni(pcL);
  const rl = await comando(pcL, "immagine", { ep: "E7", tok: gl[0].tok, nato: Date.now() }, "rq-imm-lato-0001");
  check(rl && rl.ok && pgL.codifiche[0].w === 1600 && pgL.codifiche[0].h === 800 && pgL.codifiche[0].disegno.w === 1600, `2000×1000: codificata 1600×800 (${json(pgL.codifiche[0])})`);
}

console.log("\nil canvas: vuoto o uniforme no, uno che cambia si aspetta, uno sporco è un errore");
{
  const corri = async (canvas, rq) => {
    const pg = pagine({ canvas });
    const pc = await avvia(pcFinto({ pg }));
    const g = await gettoni(pc);
    const t0 = Date.now();
    const r = await comando(pc, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now() }, rq);
    return { pc, pg, r, ms: Date.now() - t0 };
  };
  const davanti = (pc) => pc.ff.chiamate.update.filter((x) => x.focused === true).length + pc.ff.chiamate.create.filter((x) => x.focused !== false).length;
  const sguardi = (pc) => pc.ff.chiamate.script.filter((x) => x.func === "ponteImmLeggi").length;
  const LAS = "La lastra non si è lasciata copiare";
  let x = await corri(() => [], "rq-imm-niente-01");
  check(x.r && !x.r.ok && x.r.errore === LAS && x.r.dati && x.r.dati.pezzo === true, `niente disegnato: «${x.r && x.r.errore}», e al telefono resta «Riprova mostrando la finestra sul PC»`);
  check(davanti(x.pc) === 1, "…la riserva: la finestra davanti una volta, dopo il primo tentativo");
  check(finestraChiusa(x.pc) && x.ms >= 1000, `…primo tentativo e riserva (scalati: ${x.ms} ms), poi la finestra chiusa`);
  check(/immagine non copiata · strada dietro → quiete al PC in 0 s → davanti per un attimo \(fuori schermo: nessun disegno\) · nessun disegno/.test(registro(x.pc)) && registroPulito(x.pc), "…e nel registro il perché, senza nomi");
  const vuota = tela(300, 200, () => [0, 0, 0, 0]);
  x = await corri(() => [vuota], "rq-imm-vuota-001");
  check(x.r && !x.r.ok && x.r.errore === LAS && !x.pg.codifiche.length && vuota.letture > 3, `un canvas vuoto (trasparente) non vale: guardato, mai copiato — «${x.r && x.r.errore}»`);
  check(davanti(x.pc) === 1 && /\(fuori schermo: vuota\) · vuota/.test(registro(x.pc)), "…vuoto a ogni sguardo, anche davanti: «vuota» nel registro");
  const uniforme = tela(300, 200, () => [40, 40, 40, 255]);
  x = await corri(() => [uniforme], "rq-imm-unif-0001");
  check(x.r && !x.r.ok && x.r.errore === LAS && !x.pg.codifiche.length, "un canvas tutto di un colore (nero, grigio: non ancora disegnato) non vale");
  const quasi = tela(300, 200, (px, py) => (px < 2 && py < 2 ? [255, 255, 255, 255] : [40, 40, 40, 255]));
  x = await corri(() => [quasi], "rq-imm-quasi-001");
  check(x.r && !x.r.ok && !x.pg.codifiche.length, "quattro pixel diversi su 60 000: ancora uniforme");
  // uno che si sta disegnando: cambia alle prime letture, poi resta
  const cresce = tela(300, 200, (px, py, n) => (n < 5 ? [(px * n) & 255, (py + n * 40) & 255, n * 30, 255] : prova(px, py)));
  x = await corri(() => [cresce], "rq-imm-cresce-01");
  check(x.r && x.r.ok && x.pg.codifiche.length === 1 && cresce.letture >= 6, `uno che cambia: aspettato finché è fermo (${cresce.letture} letture), poi copiato`);
  check(!davanti(x.pc), "…disegnato presto: niente finestra davanti");
  // cambia proprio fra il secondo sguardo e la copia: si ricomincia, non si copia quello di prima
  const scatta = tela(300, 200, (px, py, n) => (n < 3 ? prova(px, py) : prova(px + 5, py)));
  x = await corri(() => [scatta], "rq-imm-scatta-01");
  check(x.r && x.r.ok && scatta.letture >= 5 && x.pg.codifiche.length === 1, `cambiato alla copia: riguardato, copiato quello nuovo (${scatta.letture} letture)`);
  // il più grande visibile: non la miniatura, non uno nascosto
  const mini = tela(127, 104, prova), nascosto = tela(1200, 900, () => [0, 0, 0, 0], { stile: { display: "none", visibility: "visible", opacity: "1" } }), grande = tela(500, 400, prova);
  x = await corri(() => [mini, nascosto, grande], "rq-imm-quale-001");
  check(x.r && x.r.ok && x.pg.codifiche[0].disegno.src === "500x400" && !nascosto.letture && !mini.letture, "fra più canvas: il più grande visibile (non la miniatura, non uno nascosto)");
  // il canvas della pagina non si tocca: getContext preso per primo glielo ruberebbe (un visualizzatore WebGL non disegnerebbe più)
  const tutte = [tela(300, 200, prova), mini, nascosto, grande];
  x = await corri(() => tutte, "rq-imm-mani-0001");
  check(x.r && x.r.ok && tutte.every((t) => !t.contesti.length), `nessun getContext sui canvas del visualizzatore (${json(tutte.map((t) => t.contesti))})`);
  // uno strato trasparente (più grande) sopra l'immagine: si guarda il disegno sotto
  const strato = tela(520, 400, () => [0, 0, 0, 0]), sotto = tela(500, 400, prova);
  x = await corri(() => [strato, sotto], "rq-imm-strato-01");
  check(x.r && x.r.ok && x.pg.codifiche.length === 1 && x.pg.codifiche[0].disegno.src === "500x400" && strato.letture > 0, "uno strato trasparente sopra l'immagine: copiata l'immagine, non lo strato");
  // …ma mai la striscia delle miniature al posto di una vista vuota
  const vista = tela(600, 500, () => [0, 0, 0, 255]), striscia = tela(400, 120, prova);
  x = await corri(() => [vista, striscia], "rq-imm-strisc-01");
  check(x.r && !x.r.ok && !x.pg.codifiche.length && !striscia.letture, `la vista ancora nera e la striscia delle miniature: niente copiato, la striscia nemmeno guardata («${x.r && x.r.errore}»)`);
  // WebGL: uno che tiene il disegno si copia; uno che non lo tiene viene vuoto, e vuoto non si manda
  const glTiene = tela(400, 300, prova, { webgl: "tiene" });
  x = await corri(() => [glTiene], "rq-imm-webgl-002");
  check(x.r && x.r.ok && x.pg.codifiche.length === 1 && !glTiene.contesti.length, "un canvas WebGL che tiene il disegno (preserveDrawingBuffer): copiato");
  const gl = tela(400, 300, prova, { webgl: true });
  x = await corri(() => [gl], "rq-imm-webgl-001");
  check(x.r && !x.r.ok && x.r.errore === LAS && !x.pg.codifiche.length, `un canvas WebGL che non lo tiene: la copia è vuota, niente mandato — «${x.r && x.r.errore}»`);
  // «a pezzo»: il visualizzatore fermo al primo rettangolo (su fondo nero) non è la lastra
  const NERO = [0, 0, 0, 255];
  const rett = (px, py) => (px < 200 && py < 150 ? prova(px, py) : NERO);            // 20% × 19% del canvas
  const lastra = (px, py) => (px >= 300 && px < 700 ? prova(px, py) : NERO);          // 40% × 100%: un torace verticale, bordi neri
  const fermo = tela(1000, 800, rett);
  x = await corri(() => [fermo], "rq-imm-pezzo-001");
  check(x.r && !x.r.ok && x.r.errore === LAS && !x.pg.codifiche.length && finestraChiusa(x.pc), `solo il rettangolino, fermo (anche davanti): niente mandato — «${x.r && x.r.errore}»`);
  check(davanti(x.pc) === 1, "…la finestra davanti solo per la riserva");
  check(x.r && x.r.dati && x.r.dati.pezzo === true, "…e al telefono `pezzo` (per offrire «Riprova mostrando la finestra sul PC»)");
  const errC = x.pc.errori.filter((e) => e.tipo === "immagine copia");
  check(errC.length === 1 && errC[0].dati.largo === 20 && errC[0].dati.alto === 19 && errC[0].dati.canvas === 1 && json(errC[0].dati.misure) === json(["1000×800/500×400"]),
    `segnaErrore «immagine copia», soli numeri (${json(errC[0] && errC[0].dati)})`);
  check(/iPhone · immagine non copiata · strada dietro → quiete al PC in 0 s → davanti per un attimo \(fuori schermo: pezzo\) · pezzo · finestra -?\d+,-?\d+ 1400×950 · misure: canvas 1 \(1000×800\/500×400\) · scelto 1 · disegno 20%×19% · protesi 1 · rAF da timeout \d+ · davanti 1 · sguardi \d+ · \d+ ms/.test(registro(x.pc)) && registroPulito(x.pc),
    "nel registro la riga dei numeri: canvas, misure, quale, quanto copre il disegno, davanti, sguardi, ms");
  check(!x.pc.disco.session["ponte.imm.copie"], "…e nessuna copia tenuta");
  const finisce = tela(1000, 800, (px, py, n) => (n < 6 ? rett(px, py) : lastra(px, py)));
  x = await corri(() => [finisce], "rq-imm-pezzo-002");
  const rg = x.pg.codifiche[0] && x.pg.codifiche[0].disegno.ritaglio;
  check(x.r && x.r.ok && finisce.letture >= 7 && davanti(x.pc) === 0, `a pezzo, poi intera: aspettata e mandata, la finestra sempre dietro (${finisce.letture} letture)`);
  check(rg && rg[0] >= 270 && rg[0] <= 300 && rg[2] >= 400 && rg[2] <= 460 && rg[1] === 0 && rg[3] === 800 && x.r.dati.w === rg[2] && x.r.dati.h === 800,
    `ritagliata al disegno, via i bordi neri, con un margine (${json(rg)}, ${x.r && x.r.dati.w}×${x.r && x.r.dati.h})`);
  check(/disegno (3[89]|4[0-9])%×100%/.test(registro(x.pc)) && !x.pc.errori.some((e) => e.tipo === "immagine copia"), "intera: la riga dei numeri nel registro, nessun segnaErrore");
  const aPezzo = tela(600, 400, (px, py) => (px < 100 && py < 80 ? prova(px, py) : NERO), { nome: "A" }), intera = tela(600, 400, prova, { nome: "B" });
  x = await corri(() => [aPezzo, intera], "rq-imm-pezzo-003");
  check(x.r && x.r.ok && x.pg.codifiche[0].disegno.nome === "B" && /scelto 2/.test(registro(x.pc)), "due canvas della stessa taglia, uno a pezzo e uno intero: l'intero");
  // sporcato da un'altra origine: un errore, subito — non un giro dopo l'altro
  const sporca = tela(400, 300, prova, { sporca: true });
  x = await corri(() => [sporca], "rq-imm-sporca-01");
  check(x.r && !x.r.ok && x.r.errore === "Il visualizzatore non lascia copiare l'immagine" && sguardi(x.pc) === 1 && x.ms < 400,
    `canvas sporco: «${x.r && x.r.errore}», al primo sguardo (${sguardi(x.pc)}), finestra chiusa`);
  check(finestraChiusa(x.pc), "…la finestra è chiusa");
}

console.log("\nla scheda deve arrivare sul visualizzatore");
{
  const corri = async (percorso, rq) => {
    const pg = pagine({ canvas: () => [tela(300, 200, prova)] });
    const pc = await avvia(pcFinto({ percorso, pg }));
    const g = await gettoni(pc);
    const t0 = Date.now();
    const r = await comando(pc, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now() }, rq);
    return { pc, pg, r, ms: Date.now() - t0 };
  };
  const NO = "Il visualizzatore non si è aperto";
  let x = await corri((u) => [{ url: u, status: "complete" }, { url: "https://altro.esempio.invalid/e4cure/eviewer/viewer", status: "complete" }], "rq-imm-altro-001");
  check(x.r && !x.r.ok && x.r.errore === NO && finestraChiusa(x.pc) && !x.pc.ff.chiamate.script.length, `un altro host: «${x.r && x.r.errore}», niente iniettato, finestra chiusa`);
  x = await corri((u) => [{ url: u, status: "complete" }, { url: `http://${HOST}:18188/e4cure/eviewer/info.html`, status: "complete" }], "rq-imm-path-0001");
  check(x.r && !x.r.ok && x.r.errore === NO && finestraChiusa(x.pc) && !x.pc.ff.chiamate.script.length, "l'host giusto ma un'altra pagina: stop, finestra chiusa");
  x = await corri((u) => [{ url: `${GEST}/sa4pso/login.jsp`, status: "complete" }], "rq-imm-login-001");
  check(x.r && !x.r.ok && x.r.errore === NO && finestraChiusa(x.pc), "il gestionale manda al login: stop, finestra chiusa");
  x = await corri((u) => [{ url: u, status: "complete" }], "rq-imm-fermo-001");
  check(x.r && !x.r.ok && x.r.errore === NO && x.ms >= 500 && finestraChiusa(x.pc), `resta sul rinvio: al tetto (scalato: ${x.ms} ms) «${x.r && x.r.errore}», finestra chiusa`);
  // lo studio che il visualizzatore dice: uguale al REFERTO_ID o no (non si sa ancora) — annotato coi soli numeri, l'immagine va;
  // uno che CAMBIA a metà, o più d'uno: niente
  const annotato = (pc) => pc.errori.filter((e) => e.tipo === "immagine studio");
  const pulito = (pc) => !/00000001-3|99999999-9/.test(json(pc.errori));
  x = await corri(VA(), "rq-imm-studio-00");
  check(x.r && x.r.ok && json(annotato(x.pc).map((e) => e.dati)) === json([{ esito: "uguale", lungViewer: 10, lungReferto: 10 }]) && pulito(x.pc),
    `uguale al REFERTO_ID: l'immagine va, e nel registro degli errori una riga coi soli numeri (${json(annotato(x.pc).map((e) => e.dati))})`);
  x = await corri(VA("99999999-9"), "rq-imm-studio-01");
  check(x.r && x.r.ok && json(annotato(x.pc).map((e) => e.dati.esito)) === json(["diverso"]) && pulito(x.pc), `un numero diverso dal REFERTO_ID: l'immagine va, annotato «diverso» (mai i valori)`);
  x = await corri((u) => [{ url: u, status: "complete" }, { url: `http://${HOST}:18188/e4cure/eviewer/viewer?requestType=STUDY&account=`, status: "complete" }], "rq-imm-studio-02");
  check(x.r && x.r.ok && json(annotato(x.pc).map((e) => e.dati)) === json([{ esito: "manca", lungViewer: 0, lungReferto: 10 }]), "senza accessionNumber: l'immagine va, annotato «manca»");
  x = await corri((u) => [{ url: u, status: "complete" }, { url: `${VISORE("00000001-3")}&accessionNumber=99999999-9`, status: "complete" }], "rq-imm-studio-03");
  check(x.r && !x.r.ok && x.r.errore === "Non so quale studio ha aperto il visualizzatore: immagine non mandata" && !x.pc.ff.chiamate.script.some((y) => y.func === "ponteImmLeggi") && finestraChiusa(x.pc), "due accessionNumber: non si sa quale, niente");
  const CAM = "Il visualizzatore ha cambiato studio: immagine non mandata";
  {
    // (un disegno che non si ferma mai, così nessuna copia parte prima dell'ultimo passo; `fermo`: dieci passi uguali, ~120 ms di sguardi)
    const fermo = (url) => Array.from({ length: 10 }, () => ({ url, status: "complete" }));
    const cambia = async (percorso, rq) => {
      const pg = pagine({ canvas: () => [muove] }), muove = tela(300, 200, (px, py, n) => prova(px + n, py));
      const pc = await avvia(pcFinto({ percorso, pg }));
      const g = await gettoni(pc);
      const r = await comando(pc, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now() }, rq);
      return { r, ok: !!r && !r.ok && r.errore === CAM && !pg.codifiche.length && muove.letture > 3 && finestraChiusa(pc) };
    };
    let y = await cambia((u) => [{ url: u, status: "complete" }, ...fermo(VISORE("00000001-3")), { url: VISORE("99999999-9"), status: "complete" }], "rq-imm-studio-04");
    check(y.ok, `arrivato su uno studio, poi passato a un altro prima della copia: «${y.r && y.r.errore}», niente copiato, finestra chiusa`);
    y = await cambia((u) => [{ url: u, status: "complete" }, ...fermo(VISORE("00000001-3")), { url: `${VISORE("00000001-3")}&accessionNumber=00000001-3`, status: "complete" }], "rq-imm-studio-05");
    check(y.ok, "…o che a metà ne dice due: niente");
    y = await cambia((u) => [{ url: u, status: "complete" }, ...fermo(`http://${HOST}:18188/e4cure/eviewer/viewer?requestType=STUDY`),
      ...fermo(VISORE("00000001-3")), { url: VISORE("99999999-9"), status: "complete" }], "rq-imm-studio-06");
    check(y.ok, `arrivato senza numero, poi uno, poi un altro: niente (il primo visto non deve cambiare) — «${y.r && y.r.errore}»`);
  }
  x = await corri((u) => [...VA()(u), { url: `http://${HOST}:18188/e4cure/eviewer/viewer`, status: "complete" }], "rq-imm-studio-07");
  check(x.r && x.r.ok, "il numero che sparisce dall'indirizzo (la pagina lo ripulisce): nessun cambio, l'immagine va");
  // arrivato, poi portato altrove: lo vede la funzione nella pagina
  x = await corri((u) => [...VA()(u), { url: "https://altro.esempio.invalid/", status: "complete" }], "rq-imm-via-0001");
  check(x.r && (x.r.ok || x.r.errore === NO) && finestraChiusa(x.pc), "arrivato e poi portato via: o copiato prima, o «non si è aperto» — e la finestra chiusa");
}

console.log("\nla finestra si chiude su ogni strada");
{
  // un errore a metà (dentro lo sguardo): la risposta lo dice, la finestra va
  let pc = await avvia(pcFinto({ pg: pagine({ canvas: () => [tela(300, 200, prova)] }) }));
  let g = await gettoni(pc);
  pc.ev("ponteImmGuarda = async () => { throw new Error('rotto a metà'); }");
  let r = await comando(pc, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now() }, "rq-imm-rotto-001");
  check(r && !r.ok && /^Il PC ha avuto un errore\. Guarda sul PC/.test(r.errore) && !/rotto a metà/.test(r.errore) && pc.ff.chiamate.create.length === 1 && finestraChiusa(pc), `un'eccezione a metà: «${r && r.errore}», finestra chiusa`);
  check(pc.ev("ponteImmLavoro") === null, "…e il prossimo può partire");
  // la scheda della finestra chiusa a mano sul PC
  pc = await avvia(pcFinto({ pg: pagine({ canvas: () => [] }) }));
  g = await gettoni(pc);
  const p = comando(pc, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now() }, "rq-imm-amano-001");
  await aspetta(() => pc.ff.chiamate.script.length > 0);
  await pc.ff.windows.remove([...pc.ff.finestre.keys()][0]);
  r = await p;
  check(r && !r.ok && r.errore === "La finestra del visualizzatore si è chiusa sul PC" && !("ponte.immagine.finestra" in pc.disco.session), `chiusa a mano sul PC: «${r && r.errore}»`);
  // la sessione col telefono finisce mentre aspetta: la finestra si chiude subito
  pc = await avvia(pcFinto({ pg: pagine({ canvas: () => [] }) }));
  g = await gettoni(pc);
  pc.ev("globalThis.__s = pt.sessione");
  const q = pc.ev(`ponteImmagine(__s, ${json({ ep: "E7", tok: g[0].tok, nato: Date.now() })})`);
  await aspetta(() => pc.ff.chiamate.script.length > 0);
  const t0 = Date.now();
  await pc.ev("ponteFine('inattivo')");
  check(finestraChiusa(pc), "sessione chiusa (3 minuti, Scollega, «Dimentica i dati…»): la finestra chiusa subito");
  r = await q;
  check(r && !r.ok && r.errore === "Sessione chiusa: immagine non mandata" && Date.now() - t0 < 500 && !pc.ev("__s.immFoto"), `…e il lavoro si ferma («${r && r.errore}»), nessuna immagine tenuta`);
  // il service worker che riparte: la finestra rimasta da quello di prima si chiude
  const disco = discoNuovo();
  const ff = finestreFinte({ percorso: VA(), pagina: pagine().pagina });
  const w = await ff.windows.create({ url: LINK_ATTESA, type: "popup", focused: false });
  const w2 = await ff.windows.create({ url: "https://altro.esempio.invalid/", type: "normal" });
  disco.session["ponte.immagine.finestra"] = { win: w.id, ts: Date.now() };
  const nuovo = pcFinto({ disco, ff });
  await nuovo.ev("ponteImmAvvio");
  check(!ff.finestre.has(w.id) && ff.finestre.has(w2.id) && !("ponte.immagine.finestra" in disco.session), "riavviato: la finestra rimasta si chiude (solo quella), il suo numero va via");
  // …e prima di aprirne un'altra: ponteImmCopia aspetta ponteImmAvvio
  check(/async function ponteImmCopia\(l, url, studio\) \{\n {2}await ponteImmAvvio;/.test(leggi("extension/immagine-sw.js")), "una finestra nuova si apre solo dopo aver chiuso quella rimasta");
  // durante: il numero della finestra è in storage.session (per il riavvio)
  pc = await avvia(pcFinto({ pg: pagine({ canvas: () => [] }) }));
  g = await gettoni(pc);
  const z = comando(pc, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now() }, "rq-imm-durante1");
  await aspetta(() => pc.ff.chiamate.script.length > 0);
  const k = pc.disco.session["ponte.immagine.finestra"];
  check(k && k.win === [...pc.ff.finestre.keys()][0] && json(Object.keys(k).sort()) === json(["ts", "win"]), `mentre lavora: in storage.session solo il numero della finestra (${json(k)})`);
  await z;
}

console.log("\nil JPEG al telefono, per la strada dei PDF; troppo grande no");
{
  // il telefono vero (app.js), collegato al PC per ponteComandoOra
  const APP = readFileSync(join(qui, "..", "..", "..", "public/ponte/app.js"), "utf8");
  const telSrc = pezzo(APP, "  const pausa = (ms) =>", "  function chiudiPdf()", "pezzo")
    + pezzo(APP, "  const errDa = (d) =>", "  // Un comando al PC.", "errDa")
    + pezzo(APP, "  const hhmm = (ts)", "  const banda = ", "hhmm, alle")
    + pezzo(APP, "  const IMM_MAX = ", "  // «Stampa un PDF» (⋯)", "vedi")
    + pezzo(APP, "  // «Vedi»: con gli esiti il PC dà un gettone", "  function vistaEsiti(", "rxPronteHtml")
    + pezzo(APP, "  function cidImm(", "  const fileVale = ", "cidImm");
  function telefono(chiedi) {
    const S = { esiti: new Map(), occupato: new Set(), imm: null, scarto: 0, canale: {}, attese: new Map() }, url = { fatti: [], via: [] };
    // (3.98.2) l'<img> del telefono: uno finto che «decodifica» un data: JPEG/PNG leggendone le misure (rompi: nessuno si apre)
    const imm = { fatte: [], rompi: false, togli: [] };
    class ImageFinta {
      constructor() { imm.fatte.push(this); this.style = {}; this.naturalWidth = 0; this.naturalHeight = 0; this.parentNode = null; this.src = ""; }
      removeAttribute(k) { if (k === "src") this.src = ""; }
      decode() {
        return new Promise((ok, ko) => setTimeout(() => {
          const m = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]*)$/.exec(this.src);
          const u = m && !imm.rompi ? new Uint8Array(Buffer.from(m[2], "base64")) : null, d = u && misureDi(u);
          if (!d) return ko(Object.assign(new Error("The source image cannot be decoded."), { name: "EncodingError" }));
          this.naturalWidth = d.w; this.naturalHeight = d.h; ok();
        }, 1));
      }
    }
    const URLt = { createObjectURL: (b) => { const u = URL.createObjectURL(b); url.fatti.push({ u, b }); return u; }, revokeObjectURL: (u) => { url.via.push(u); URL.revokeObjectURL(u); } };
    const P = { b64u: (b) => Buffer.from(b).toString("base64url"), casuale: (n) => webcrypto.getRandomValues(new Uint8Array(n)) };
    const f = new Function("S", "P", "chiedi", "URL", "Blob", "atob", "Image", "IMMF",
      `const CODA_MAX = 30e3, PEZZO_B64 = 4 * 130000; const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
       const perRete = (b) => Math.ceil(b / 6e3 * 1e3); const pronto = () => S.__pronto !== false; const nuovoRq = () => P.b64u(P.casuale(12)); const render = () => {};
       const copiaDi = () => null, copiaDaMostrare = () => null, fileLeggi = async (...a) => (S.__disco ? S.__disco.leggi(...a) : null), fileScrivi = async (...a) => { if (S.__disco) S.__disco.scritti.push(a); return false; };   // (3.95: la copia su disco: copia-disco.mjs)
       const fileId = (pc, ep, tipo, id) => ["copia.file", pc, ep, tipo, id].join(":"), fileTogli = async (via) => { IMMF.togli.push(via); };
       ${telSrc}
       const statoPc = () => '<button type="button" class="statopc stpc no"><i></i>Ricollego…</button>';
       const document = { getElementById: () => null };
       return { vediApri, immCarica, immChiudi, foglioImm, rxPronteHtml, immDi, IMM_VECCHIO, IMM_PASSI, immEvento, immAnnulla, immAttesa, immAttesaHtml, immBatti, immMetti, immMisure };`);
    const t = f(S, P, (c, a, te, au, o) => chiedi(c, a, te, au, o, S), URLt, Blob, atob, ImageFinta, imm);   // (chiedi sa anche lo S del telefono)
    const misureDi = (u) => { const m = t.immMisure(u); return m && m.w > 0 && m.h > 0 ? m : null; };
    return { S, url, imm, ...t };
  }
  const ponte = (pc, log) => async (cmd, args, tempo, auto, o = {}) => {
    log.push({ cmd, args, o, auto: !!auto });
    const r = await comando(pc, cmd, args, o.rq || "");
    if (!r) throw Object.assign(new Error("Il PC non ha risposto in tempo"), { tempo: true });
    if (r.ok) return r.dati;
    throw Object.assign(new Error(r.errore || "Non riuscito sul PC"), { incerto: !!r.incerto, dati: r.dati });   // (come errDa)
  };
  const N = 700000;   // due pezzi (≈ 933 000 caratteri base64, 520 000 per pezzo)
  const pg = pagine({ canvas: () => [tela(400, 300, prova)], jpeg: N });
  const pc = await avvia(pcFinto({ pg }));
  const log = [];
  // (3.98.2: niente più blob: — la pagina del telefono permette img-src 'self' data:, non blob: (worker/ponte-logica.js, intestazioniApp))
  const tel = telefono(ponte(pc, log));
  const P7 = { ep: "E7", nome: "VERDI ANNA", breve: "VERDI A." };
  tel.S.esiti.set("E7", { referti: [], immagini: await gettoni(pc) });
  const h = tel.rxPronteHtml({ ep: "E7", stato: { esami: [{ nome: "RX", t: "40′", banda: "amb", imm: 1 }] } });
  const tok = tel.immDi("E7").find((x) => x.attesa).tok;
  check(/immagini pronte · referto non ancora/.test(h) && new RegExp(`data-a="vedi" data-tok="${tok}"[^>]*>Vedi<`).test(h), "Esiti: la riga «RX · immagini pronte · referto non ancora» col suo «Vedi»");
  tel.vediApri("E7", tok); tel.vediApri("E7", tok);
  check(/Apro il visualizzatore sul PC…/.test(tel.foglioImm(P7)) && /VERDI A\. · RADIOGRAFIA IN REPARTO/.test(tel.foglioImm(P7)), "il foglio: il paziente e l'esame in testa, «Apro il visualizzatore sul PC…»");
  check(/Richiesta 09\/11 10:54 · <b>non ancora refertata<\/b>/.test(tel.foglioImm(P7)), "…sotto, l'ora della richiesta e «non ancora refertata»");
  {
    const t2 = telefono(async () => new Promise(() => {}));
    t2.S.esiti.set("E7", { referti: [], immagini: await gettoni(pc) });
    t2.vediApri("E7", t2.immDi("E7").find((x) => !x.attesa).tok);
    check(/Richiesta 09\/11 09:10</.test(t2.foglioImm(P7)) && !/refertata/.test(t2.foglioImm(P7)), "quella refertata: l'ora, e niente «non ancora refertata»");
    t2.immChiudi(false);
  }
  await aspetta(() => tel.S.imm && tel.S.imm.stato !== "apro" && tel.S.imm.stato !== "scarico" && !tel.S.occupato.has("imm"), 4000);
  const imm = log.filter((x) => x.cmd === "immagine"), pezzi = log.filter((x) => x.cmd === "immaginePezzo");
  check(imm.length === 1 && /^[\w-]{8,40}$/.test(imm[0].o.rq) && imm[0].o.scade > Date.now() - 60e3 && json(Object.keys(imm[0].args).sort()) === json(["ep", "nato", "tok"]),
    "due tocchi di fila: un comando solo, col suo rq e la sua scadenza — e solo episodio, gettone e ora");
  check(json(pezzi.map((x) => x.args.i)) === json([0, 1]) && pezzi.every((x) => x.o.grosso === 4 * 130000), "i pezzi: due, della misura di quelli dei PDF");
  const fatto = tel.imm.fatte[0];
  const m0 = fatto && /^data:image\/jpeg;base64,(.*)$/.exec(fatto.src);
  check(tel.S.imm.stato === "pronta" && tel.imm.fatte.length === 1 && m0 && Buffer.compare(Buffer.from(m0[1], "base64"), Buffer.from(jpegDi(N, 400, 300))) === 0 && !tel.url.fatti.length,
    "sul telefono il JPEG del PC, byte per byte, in un data: (mai un blob:, che la pagina del telefono non lascia mostrare)");
  check(tel.S.imm.img === fatto && fatto.naturalWidth === 400 && fatto.naturalHeight === 300 && json(tel.S.imm.info) === json({ w: 400, h: 300, size: N, tipo: "image/jpeg" }),
    "…aperta (decode) prima di mostrarla, 400×300 come dice il suo SOF");
  const f = tel.foglioImm(P7);
  check(!/<img/.test(f) && /<div class="immvista" data-imm="1"><\/div>/.test(f) && f.includes("Copia dallo schermo del PC: la prima immagine dello studio. Non per la diagnosi.") && !/style="/.test(f),
    "il foglio: la cornice (l'<img> lo rimette render), sotto «… Non per la diagnosi.»; nessuno style in linea (la CSP del telefono: style-src 'self')");
  check(/<p class="immnota immfatti">400×300 · 684 KB · JPEG<\/p>/.test(f), "sotto l'immagine i fatti: «400×300 · 684 KB · JPEG»");
  // i ridisegni (render, i battiti, i secondi): l'<img> è sempre lo stesso, rimesso nella cornice nuova; nessun URL fatto o revocato
  {
    const cornice = () => ({ figli: [], appendChild(el) { if (el.parentNode && el.parentNode !== this) el.parentNode.figli = el.parentNode.figli.filter((y) => y !== el); el.parentNode = this; this.figli.push(el); } });
    const viste = [];
    for (let i = 0; i < 12; i++) {
      const v = cornice();
      tel.foglioImm(P7); tel.immBatti(); tel.immMetti({ querySelector: (q) => (q === ".immvista[data-imm]" ? v : null) });
      viste.push(v);
      if (v.figli.length !== 1 || v.figli[0] !== fatto) break;
    }
    tel.S.imm.z = { s: 2, x: -10, y: -20 };
    const vz = cornice(); tel.immMetti({ querySelector: () => vz });
    check(tel.imm.fatte.length === 1 && viste.length === 12 && viste.slice(0, 11).every((v) => !v.figli.length) && vz.figli[0] === fatto && fatto.parentNode === vz && !tel.url.fatti.length && !tel.url.via.length,
      `12 ridisegni e 12 battiti: un <img> solo, rimesso ogni volta (Image fatte: ${tel.imm.fatte.length}, createObjectURL: ${tel.url.fatti.length}, revokeObjectURL: ${tel.url.via.length})`);
    check(fatto.style.transform === "translate(-10px, -20px) scale(2)", "…con lo zoom di adesso");
  }
  const APPr = readFileSync(join(qui, "..", "..", "..", "public/ponte/app.js"), "utf8");
  // (3.98.6: il ridisegno tiene il campo dove si scrive — rifaiTenendo — e se no rifà tutto; subito dopo, l'immagine)
  check(/try \{ tenuto = eTesto\(att\) && rifaiTenendo\(\$app, tutto, att\); if \(!tenuto\) \$app\.innerHTML = tutto; \}\n {4}finally \{ disegno = false; \}\n {4}immMetti\(\$app\);/.test(APPr), "render rimette l'immagine subito dopo il ridisegno");
  // la pagina del telefono: la CSP del Worker lascia data: alle immagini (blob: no) — e il telefono usa data:
  {
    const WL = readFileSync(join(qui, "..", "..", "..", "worker/ponte-logica.js"), "utf8");
    const csp = (/"content-security-policy": `([^`]*)`/.exec(WL) || [])[1] || "";
    const imgSrc = ((/img-src ([^;]*)/.exec(csp) || [])[1] || "").split(/\s+/);
    const blocco = pezzo(APPr, "  const IMM_MAX = ", "  // «Stampa un PDF» (⋯)", "vedi");
    check(imgSrc.includes("data:") && !/createObjectURL/.test(blocco) && /`data:\$\{tipo\};base64,/.test(blocco),
      `«Vedi» mostra l'immagine con un data:, che la CSP del telefono lascia passare (img-src ${imgSrc.join(" ")})`);
  }
  tel.immChiudi();
  check(tel.S.imm === null, "chiuso il foglio: niente in memoria");
  check(/iPhone · immagine mandata al telefono/.test(registro(pc)) && registroPulito(pc), "sul PC: «immagine mandata al telefono», senza nomi");
  // chiuso mentre arriva: quello che arriva si butta, nessun blob
  const pc2 = await avvia(pcFinto({ pg: pagine({ canvas: () => [tela(400, 300, prova)], jpeg: N }) }));
  const tel2 = telefono(ponte(pc2, []));
  tel2.S.esiti.set("E7", { referti: [], immagini: await gettoni(pc2) });
  tel2.vediApri("E7", tel2.immDi("E7")[0].tok);
  tel2.immChiudi();
  await aspetta(() => !tel2.S.occupato.has("imm"), 4000);
  check(tel2.S.imm === null && !tel2.imm.fatte.length && !tel2.url.fatti.length, "chiuso prima che arrivi: nessuna immagine fatta, niente tenuto");
  // troppo grande: la pagina lo dice, e il PC lo controlla anche lui
  const pc3 = await avvia(pcFinto({ pg: pagine({ canvas: () => [tela(400, 300, prova)], jpeg: 3.5 * 1024 * 1024 }) }));
  let g = await gettoni(pc3);
  let r = await comando(pc3, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now() }, "rq-imm-grande-01");
  check(r && !r.ok && r.errore === "Immagine troppo grande" && finestraChiusa(pc3) && !pc3.ev("pt.sessione.immFoto"), `3,5 MB: «${r && r.errore}», niente tenuto`);
  const pc4 = await avvia(pcFinto({ pg: pagine({ canvas: () => [tela(400, 300, prova)] }) }));
  pc4.ev(`const __vera = ponteImmInietta; ponteImmInietta = async (t, o) => { const r = await __vera(t, o); if (r && r.jpeg) r.jpeg = "/9j/" + "A".repeat(4.3e6); return r; };`);
  g = await gettoni(pc4);
  r = await comando(pc4, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now() }, "rq-imm-grande-02");
  check(r && !r.ok && r.errore === "Immagine troppo grande" && !pc4.ev("pt.sessione.immFoto"), "oltre il tetto anche se la pagina dicesse di no: il service worker lo rifiuta");
  pc4.ev(`ponteImmInietta = async (t, o) => { const r = await __vera(t, o); if (r && r.jpeg) r.jpeg = "PGh0bWw+"; return r; };`);
  r = await comando(pc4, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now() }, "rq-imm-nonjpg-1");
  check(r && !r.ok && !pc4.ev("pt.sessione.immFoto"), "e qualcosa che non è un JPEG: rifiutato");
  // il telefono: una misura oltre il tetto non si scarica
  const tel3 = telefono(async (cmd) => (cmd === "immagine" ? { size: 3.5 * 1024 * 1024, n: 7 } : null));
  tel3.S.esiti.set("E7", { referti: [], immagini: [{ tok: "AAAAAAAAAAAAAAAA", titolo: "RX", attesa: 1 }] });
  tel3.vediApri("E7", "AAAAAAAAAAAAAAAA");
  await aspetta(() => !tel3.S.occupato.has("imm"));
  check(tel3.S.imm.stato === "errore" && tel3.S.imm.errore === "Immagine troppo grande" && /data-a="immriprova">Riprova</.test(tel3.foglioImm(P7)), "sul telefono: «Immagine troppo grande» e «Riprova»");
  // un PC più vecchio
  const tel4 = telefono(async () => { throw new Error("Comando sconosciuto"); });
  tel4.S.esiti.set("E7", { referti: [], immagini: [{ tok: "AAAAAAAAAAAAAAAA", titolo: "RX", attesa: 1 }] });
  tel4.vediApri("E7", "AAAAAAAAAAAAAAAA");
  await aspetta(() => !tel4.S.occupato.has("imm"));
  check(tel4.S.imm.errore === tel4.IMM_VECCHIO, `un PC che non conosce il comando: «${tel4.IMM_VECCHIO}»`);
  check(tel4.rxPronteHtml({ ep: "E9", stato: { esami: [{ nome: "RX", imm: 1 }] } }).indexOf("data-a=\"vedi\"") < 0, "…e uno che non dà gettoni: la riga, senza «Vedi»");
  // Riprova: un numero nuovo
  const visti = [];
  const tel5 = telefono(async (cmd, a, t, au, o) => { visti.push(o.rq); throw new Error("Il visualizzatore non si è aperto"); });
  tel5.S.esiti.set("E7", { referti: [], immagini: [{ tok: "AAAAAAAAAAAAAAAA", titolo: "RX", attesa: 1 }] });
  tel5.vediApri("E7", "AAAAAAAAAAAAAAAA");
  await aspetta(() => !tel5.S.occupato.has("imm"));
  check(/Il visualizzatore non si è aperto/.test(tel5.foglioImm(P7)), "un no del PC: la sua frase nel foglio");
  await tel5.immCarica(tel5.S.imm);
  check(visti.length === 2 && visti[0] !== visti[1], "«Riprova»: di nuovo, con un numero nuovo");
  // due studi in attesa: un «Vedi» per studio, col nome
  const tel6 = telefono(async () => null);
  tel6.S.esiti.set("E7", { referti: [], immagini: [{ tok: "AAAAAAAAAAAAAAAA", titolo: "RX TORACE", attesa: 1 }, { tok: "BBBBBBBBBBBBBBBB", titolo: "RX BACINO", attesa: 1 }] });
  const h6 = tel6.rxPronteHtml({ ep: "E7", stato: null });
  check(/>Vedi · RX TORACE</.test(h6) && />Vedi · RX BACINO</.test(h6), "due studi in attesa: «Vedi · RX TORACE», «Vedi · RX BACINO»");
  // il telefono non tiene niente: né su disco, né nel service worker dell'app
  const blocco = pezzo(APP, "  const IMM_MAX = ", "  // «Stampa un PDF» (⋯)", "vedi");
  check(!/localStorage|sessionStorage|indexedDB|caches|serviceWorker/.test(blocco), "il codice di «Vedi» non scrive niente: né localStorage, né IndexedDB, né cache");
  const SWT = readFileSync(join(qui, "..", "..", "..", "public/ponte/sw.js"), "utf8");
  check(/!DEL_GUSCIO\.has\(u\.pathname\)\) return;/.test(SWT) && /u\.origin !== self\.location\.origin/.test(SWT), "il service worker dell'app tiene solo il guscio (un blob: non ci passa)");
  check(/chiudiPdf\(\);\n {4}immChiudi\(false\);/.test(APP) && /if \(S\.imm && !\(S\.vista\.nome === "paziente" && S\.vista\.ep === S\.imm\.ep && S\.scheda === "esiti"\)\) immChiudi\(false\);/.test(APP),
    "a sessione finita (svuota) e appena il foglio non si vede più (render): l'immagine va");
  check(/if \(d\.evento === "immagine"\) immEvento\(d\);/.test(APP) && tel.IMM_PASSI.aspetto === "Aspetto che la lastra sia disegnata…", "il passo «Aspetto che la lastra sia disegnata…» quando il PC dice che il visualizzatore è aperto");
  const esiti = pezzo(APP, "  function vistaEsiti(", "  // Accanto al nome di un esame", "vistaEsiti");
  check(/imm\.find\(\(y\) => y\.ref === r\.id\)/.test(esiti) && /vediHtml\(vi/.test(esiti), "sul referto refertato: «Vedi» solo col gettone del suo `ref`");
  // a pezzo allo scadere: due scelte — «Riprova» (la finestra resta dietro) e «Riprova mostrando la finestra sul PC»
  {
    const NERO = [0, 0, 0, 255], rett = (px, py) => (px < 200 && py < 150 ? prova(px, py) : NERO);
    const pcP = await avvia(pcFinto({ pg: pagine({ canvas: () => [tela(1000, 800, rett)] }) }));
    const logP = [], telP = telefono(ponte(pcP, logP));
    telP.S.esiti.set("E7", { referti: [], immagini: await gettoni(pcP) });
    const tokP = telP.immDi("E7").find((x) => x.attesa).tok;
    telP.vediApri("E7", tokP);
    await aspetta(() => telP.S.imm && telP.S.imm.stato === "errore", 4000);
    const fP = telP.foglioImm(P7);
    check(telP.S.imm.pezzo === true && telP.S.imm.pezzoDavanti === true && /La lastra non si è lasciata copiare, nemmeno mostrandola sul PC\./.test(fP)
      && /data-a="immriprova">Riprova</.test(fP) && !/immdavanti/.test(fP) && /class="immattesa errore"/.test(fP),
      "a pezzo anche con la riserva davanti: «…nemmeno mostrandola sul PC.» e «Riprova», nello stesso riquadro dell'attesa");
    check(pcP.ff.chiamate.create.length === 1 && pcP.ff.chiamate.create[0].focused === false && pcP.ff.chiamate.update.filter((u) => u.focused).length === 1,
      "…fin qui: la finestra nata senza fuoco, davanti solo per la riserva automatica");
    await telP.immCarica(telP.S.imm, false, true);
    const ult = logP.filter((x) => x.cmd === "immagine").pop();
    check(ult && ult.args.davanti === true && pcP.ff.chiamate.create.length === 2 && pcP.ff.chiamate.create[1].focused === true,
      "«Riprova mostrando la finestra sul PC»: `davanti: true`, e solo quella volta la finestra nasce davanti");
    check(/data-a="immdavanti"/.test(APP) && /a === "immdavanti"\) \{ if \(S\.imm && S\.imm\.ep === ep\) immCarica\(S\.imm, false, true\); \}/.test(APP) && /"immdavanti"/.test(pezzo(APP, "const SERVE_PC", "]);", "SERVE_PC")),
      "il tocco: immCarica(…, davanti), fra le azioni che vogliono il PC");
    const telV = telefono(async () => { throw Object.assign(new Error("Il visualizzatore non si è aperto"), { dati: {} }); });
    telV.S.esiti.set("E7", { referti: [], immagini: [{ tok: "AAAAAAAAAAAAAAAA", titolo: "RX TORACE", attesa: 1 }] });
    telV.vediApri("E7", "AAAAAAAAAAAAAAAA");
    await aspetta(() => telV.S.imm && telV.S.imm.stato === "errore", 2000);
    check(!/immdavanti/.test(telV.foglioImm(P7)), "un altro no del PC: solo «Riprova»");
  }
  // ------------------------------------------------ 3.95.4: i passi in diretta, il segno di vita, tre stati, «Annulla»
  {
    // un chiedi come quello vero (app.js): la domanda resta in S.attese finché non risponde — «Annulla» la chiude
    const conAttese = (base) => { let n = 0; return (cmd, args, tempo, auto, o = {}, S) => new Promise((si, no) => {
      const id = ++n, a = { msg: { id, cmd, ...args, ...(o.rq ? { rq: o.rq } : {}) }, t: 0, si, no };
      S.attese.set(id, a);
      base(cmd, args, tempo, auto, o).then((r) => { if (S.attese.get(id) === a) { S.attese.delete(id); si(r); } },
        (e) => { if (S.attese.get(id) === a) { S.attese.delete(id); no(e); } });
    }); };
    const lenta = (ms) => { const t0 = Date.now(); return tela(800, 1000, (px, py) => (Date.now() - t0 > ms ? prova(px, py) : [0, 0, 0, 0])); };
    // il PC: i passi del nostro «Vedi» (col suo rq), e un segno di vita ogni «2 s» (scalati: 50 ms)
    let tPc = null;
    const pcL = await avvia(pcFinto({ pg: pagine({ canvas: () => [tPc] }) }));
    pcL.ev("PONTE_IMM_TEMPI.vivo = 50");
    tPc = lenta(450);
    const gL = await gettoni(pcL);
    check(gL.every((y) => y.passi === 1), "con gli esiti: `passi` (questo PC dice a che punto è)");
    const rL = await comando(pcL, "immagine", { ep: "E7", tok: gL[0].tok, nato: Date.now() }, "rq-passi-000001");
    const ev = pcL.ev("__usciti").filter((y) => y.evento === "immagine");
    const fasi = ev.filter((y) => !y.vivo).map((y) => y.fase);
    check(rL && rL.ok && json(fasi) === json(["apro", "carica", "aspetto", "copio"]), `i passi, in ordine: ${json(fasi)}`);
    check(ev.filter((y) => y.vivo).length >= 3 && ev.every((y) => y.rq === "rq-passi-000001"), `e i segni di vita (${ev.filter((y) => y.vivo).length}), tutti col numero del «Vedi»`);
    check(ev.every((y) => Object.keys(y).every((k) => ["evento", "fase", "rq", "vivo"].includes(k))) && !/VERDI|E7|00000001|http/.test(json(ev)), "nei passi niente del paziente: evento, fase, rq, vivo");
    const n0 = pcL.ev("__usciti").length;
    await new Promise((r) => setTimeout(r, 200));
    check(pcL.ev("__usciti").length === n0, "finito il «Vedi», i segni di vita si fermano");
    // lo stesso «Vedi» rimandato (la presa caduta e tornata: stesso numero) mentre lavora: una finestra sola, la stessa risposta
    const pcR = await avvia(pcFinto({ pg: pagine({ canvas: () => [tR] }) }));
    const tR = lenta(300);
    const gR = await gettoni(pcR);
    const due = await Promise.all([comando(pcR, "immagine", { ep: "E7", tok: gR[0].tok, nato: Date.now() }, "rq-rimanda-0001"),
      new Promise((r) => setTimeout(r, 80)).then(() => comando(pcR, "immagine", { ep: "E7", tok: gR[0].tok, nato: Date.now() }, "rq-rimanda-0001"))]);
    check(due.every((y) => y && y.ok) && pcR.ff.chiamate.create.length === 1, "rimandato col suo numero mentre lavora (la connessione tornata): una finestra sola, e la risposta a tutte e due");
    // «Annulla»: il PC chiude la finestra e smette
    const pcA = await avvia(pcFinto({ pg: pagine({ canvas: () => [] }) }));
    const gA = await gettoni(pcA);
    const t0 = Date.now();
    const pA = comando(pcA, "immagine", { ep: "E7", tok: gA[0].tok, nato: Date.now() }, "rq-annulla-0001");
    await aspetta(() => pcA.ff.chiamate.create.length === 1);
    const altro = await comando(pcA, "immagineAnnulla", { di: "rq-altro-000001" });
    check(altro && altro.ok && altro.dati.niente && pcA.ff.finestre.size === 1, "«Annulla» di un altro «Vedi»: niente");
    const an = await comando(pcA, "immagineAnnulla", { di: "rq-annulla-0001" });
    const rA = await pA;
    check(an && an.ok && rA && !rA.ok && rA.errore === "Annullata dal telefono" && finestraChiusa(pcA) && Date.now() - t0 < 700,
      `«Annulla» del nostro: la finestra chiusa subito, e il «Vedi» risponde «${rA && rA.errore}»`);
    check(/iPhone · immagine annullata dal telefono/.test(registro(pcA)), "nel registro: «immagine annullata dal telefono»");

    // il telefono: i passi del suo «Vedi» soltanto, e i tre stati
    const tP = telefono(async () => new Promise(() => {}));
    tP.S.esiti.set("E7", { referti: [], immagini: [{ tok: "AAAAAAAAAAAAAAAA", titolo: "RX TORACE", attesa: 1, passi: 1 }] });
    tP.vediApri("E7", "AAAAAAAAAAAAAAAA");
    const x = tP.S.imm;
    check(x.passi === true && /^[\w-]{8,40}$/.test(x.rq) && x.stato === "apro", "il «Vedi» ha il suo numero (rq), e sa che il PC dice i passi");
    tP.immEvento({ evento: "immagine", fase: "copio", rq: "un-altro-numero" });
    check(x.stato === "apro" && !x.vivo, "un passo di un altro «Vedi»: ignorato");
    tP.immEvento({ evento: "immagine", fase: "carica", rq: x.rq });
    check(x.stato === "carica" && x.vivo > 0, "il passo del nostro: «Il visualizzatore carica lo studio…», ed è un segno di vita");
    const ora = x.vivo;
    check(tP.immAttesa(x, ora + 4000) === "lavora" && tP.immAttesa(x, ora + 8001) === "muto", "lavora fino a 8 s dall'ultimo segno; poi «il PC non risponde»");
    let h = tP.immAttesaHtml(x, ora + 12000);
    check(/class="immattesa lavora"/.test(tP.immAttesaHtml(x, ora + 2000)) && /Il visualizzatore carica lo studio…/.test(tP.immAttesaHtml(x, ora + 2000)) && !/immannulla/.test(tP.immAttesaHtml(x, ora + 2000))
      && /<p class="immpassoat" role="status" aria-live="polite">/.test(tP.immAttesaHtml(x, ora + 2000)) && !/class="immattesa[^"]*" role=/.test(tP.immAttesaHtml(x, ora + 2000)),
      "lavora: il passo (lui solo annunciato), la barra che si muove; «Annulla» non qui");
    const fA = tP.foglioImm(P7);
    check(/class="chiudi" data-a="immannulla">Annulla</.test(fA) && !/>Chiudi</.test(fA) && (fA.match(/>Annulla</g) || []).length === 1, "in attesa, in testata «Annulla» al posto di «Chiudi» — uno solo");
    check(/class="immattesa lavora fermo"/.test(tP.immAttesaHtml(x, ora + 6000)), "fra 5 e 8 s senza segni: la barra si ferma");
    check(/class="immattesa muto"/.test(h) && /Il PC non risponde da 12 s/.test(h) && !/id="immsec"/.test(h) && /data-a="immrifai">Riprova</.test(h), "muto: «Il PC non risponde da 12 s» (un contatore solo), barra ferma, «Riprova»");
    tP.S.__pronto = false;
    h = tP.immAttesaHtml(x, ora + 3000);
    check(tP.immAttesa(x, ora + 3000) === "persa" && /Connessione persa · riprendo da solo appena torna/.test(h) && !/statopc|Ricollego/.test(h), "connessione persa: «Connessione persa · riprendo da solo appena torna», senza il chip che lo ripete");
    tP.S.__pronto = true;
    tP.immBatti();
    check(x.tornata > 0 && /Connessione tornata: riprendo l'attesa/.test(tP.immAttesaHtml(x)), "tornata: «Connessione tornata: riprendo l'attesa»");
    const y = { ...x, passi: false, vivo: 0, inizio: ora };
    check(tP.immAttesa(y, ora + 60000) === "lavora", "un PC di prima (senza passi): mai «il PC non risponde», solo i secondi");
    check(tP.immAttesa({ ...x, stato: "scarico" }, ora + 60000) === "lavora", "mentre arrivano i pezzi: il «muto» non vale (li chiede il telefono)");
    tP.immEvento({ evento: "immagine", fase: "aspetto" });
    check(x.stato === "carica", "un passo senza numero (un PC di prima): solo «aspetto» da «apro», come prima");
    tP.immChiudi(false);

    // «Annulla» sul telefono, col PC vero: il foglio si chiude, la domanda si libera, il PC smette
    const pcT = await avvia(pcFinto({ pg: pagine({ canvas: () => [] }) }));
    const logT = [];
    const tT = telefono(conAttese(ponte(pcT, logT)));
    tT.S.esiti.set("E7", { referti: [], immagini: await gettoni(pcT) });
    tT.vediApri("E7", tT.immDi("E7")[0].tok);
    await aspetta(() => pcT.ff.chiamate.create.length === 1);
    const rqT = tT.S.imm.rq;
    tT.immAnnulla(true);
    await aspetta(() => !tT.S.occupato.has("imm") && pcT.ff.finestre.size === 0, 2000);
    check(tT.S.imm === null && !tT.S.occupato.has("imm") && logT.some((z) => z.cmd === "immagineAnnulla" && z.args.di === rqT && z.auto === true),
      "«Annulla»: il foglio si chiude, la domanda si libera, e al PC «immagineAnnulla» col numero del «Vedi»");
    check(pcT.ff.finestre.size === 0, "…e sul PC la finestra è chiusa");
    // «Riprova» col PC muto: si annulla e si riparte, con un numero nuovo
    const pcV = await avvia(pcFinto({ pg: pagine({ canvas: () => [] }) }));
    const logV = [];
    const tV = telefono(conAttese(ponte(pcV, logV)));
    tV.S.esiti.set("E7", { referti: [], immagini: await gettoni(pcV) });
    tV.vediApri("E7", tV.immDi("E7")[0].tok);
    await aspetta(() => pcV.ff.chiamate.create.length === 1);
    const primo = tV.S.imm.rq;
    tV.immAnnulla(false);
    await aspetta(() => logV.filter((z) => z.cmd === "immagine").length === 2, 2000);
    const imms = logV.filter((z) => z.cmd === "immagine");
    check(imms.length === 2 && imms[1].o.rq !== primo && tV.S.imm && tV.S.imm.rq === imms[1].o.rq, "«Riprova»: il primo annullato, un «Vedi» nuovo col suo numero");
    tV.immAnnulla(true);
  }
  // ------------------------------------------------ revisione UX: chi scrive al PC, una sola uscita, i bottoni, il titolo
  {
    const NERO = [0, 0, 0, 255], rett = (px, py) => (px < 200 && py < 150 ? prova(px, py) : NERO);
    // la riserva davanti aspetta la quiete al PC: PONTE_IMM_TEMPI.quiete (qui 300 ms, davvero 5 s) senza un tasto o
    // un clic nel gestionale, al più quieteMax (qui 1,5 s, davvero 45 s); se no `pezzo`, e decide il telefono
    let toccoAlPc = Date.now();
    const pcS = await avvia(pcFinto({ pg: pagine({ canvas: () => [tela(1000, 800, rett)], tocco: () => toccoAlPc }) }));
    pcS.ff.schede.set(900, { id: 900, windowId: 900, url: `${GEST}/sa4pso/PsoPaziente.do?EPISODIO_ID=E7`, status: "complete" });
    const gS = await gettoni(pcS);
    const fasiDi = (rq) => pcS.ev("__usciti").filter((y) => y.evento === "immagine" && y.rq === rq && !y.vivo).map((y) => y.fase);
    // un tocco appena prima della riserva, poi più niente: aspetta la quiete, poi davanti
    let primoFuoco = 0, quieteDa = 0;
    const tieniTocco = setInterval(() => { if (!quieteDa && fasiDi("rq-scrive-00001").includes("quiete")) { quieteDa = Date.now() + 300; } if (!quieteDa || Date.now() < quieteDa) toccoAlPc = Date.now(); }, 20);
    const osserva = setInterval(() => { if (!primoFuoco && pcS.ff.chiamate.update.some((u) => u.focused)) primoFuoco = Date.now(); }, 10);
    const rS = await comando(pcS, "immagine", { ep: "E7", tok: gS[0].tok, nato: Date.now() }, "rq-scrive-00001");
    clearInterval(tieniTocco); clearInterval(osserva);
    check(rS && !rS.ok && rS.dati && rS.dati.davanti === true && primoFuoco && quieteDa && primoFuoco - quieteDa >= 250 && finestraChiusa(pcS)
      && /strada dietro → quiete al PC in \d+ s → davanti per un attimo/.test(registro(pcS)),
      "tocchi al PC fino a poco prima: la riserva aspetta la quiete (300 ms senza tocchi), poi davanti; nel Registro quanto ha aspettato");
    check(fasiDi("rq-scrive-00001").join(" ").includes("aspetto quiete davanti"), `al telefono: «aspetto», «quiete» («Mostro la finestra sul PC appena nessuno lo usa…»), «davanti» (${fasiDi("rq-scrive-00001").join(" ")})`);
    check(pcS.ff.chiamate.script.some((y) => y.tabId === 900), "…il tocco letto dalla scheda del gestionale (psassist:tocco.v1)");
    // tocchi continui: niente quiete in quieteMax, la finestra resta nascosta e si chiude con `pezzo`
    const nU = pcS.ff.chiamate.update.length;
    const sempre = setInterval(() => { toccoAlPc = Date.now(); }, 20);
    const t0 = Date.now();
    const rS4 = await comando(pcS, "immagine", { ep: "E7", tok: gS[0].tok, nato: Date.now() }, "rq-scrive-00004");
    clearInterval(sempre);
    check(rS4 && !rS4.ok && rS4.dati && rS4.dati.pezzo === true && !rS4.dati.davanti && !pcS.ff.chiamate.update.slice(nU).some((u) => u.focused) && finestraChiusa(pcS)
      && Date.now() - t0 >= 700 + 1500 - 100 && /strada dietro → nessuna quiete al PC in \d+ s/.test(registro(pcS)) && fasiDi("rq-scrive-00004").includes("quiete"),
      "qualcuno tocca il PC di continuo: niente davanti, dopo quieteMax `pezzo` senza `davanti` (decide il telefono)");
    // nessun tocco da un minuto: davanti subito, senza il passo «quiete»
    toccoAlPc = Date.now() - 60e3;
    const rS2 = await comando(pcS, "immagine", { ep: "E7", tok: gS[0].tok, nato: Date.now() }, "rq-scrive-00002");
    check(rS2 && !rS2.ok && rS2.dati.davanti === true && pcS.ff.chiamate.update.some((u) => u.focused) && !fasiDi("rq-scrive-00002").includes("quiete")
      && /quiete al PC in 0 s → davanti per un attimo/.test(registro(pcS)), "nessuno al PC da un minuto: la riserva davanti subito (e se non basta, `davanti`)");
    // «Mostra sul PC e riprova» chiesto dal telefono: davanti subito, senza aspettare la quiete
    const sempre3 = setInterval(() => { toccoAlPc = Date.now(); }, 20);
    const t3 = Date.now();
    const rS3 = await comando(pcS, "immagine", { ep: "E7", tok: gS[0].tok, nato: Date.now(), davanti: true }, "rq-scrive-00003");
    clearInterval(sempre3);
    check(rS3 && pcS.ff.chiamate.create[pcS.ff.chiamate.create.length - 1].focused === true && !fasiDi("rq-scrive-00003").includes("quiete") && Date.now() - t3 < 1500 + 400,
      "«Mostra sul PC e riprova» chiesto dal telefono: davanti subito, anche con qualcuno al PC");
    // il telefono: con la finestra nascosta, «Mostra sul PC e riprova» (blu) e «Riprova»
    const tE = telefono(async () => { throw Object.assign(new Error("La lastra non si è lasciata copiare"), { dati: { pezzo: true } }); });
    tE.S.esiti.set("E7", { referti: [], immagini: [{ tok: "AAAAAAAAAAAAAAAA", titolo: "69-35 RX TORACE (A6979)", attesa: 1, passi: 1 }] });
    tE.vediApri("E7", "AAAAAAAAAAAAAAAA");
    await aspetta(() => tE.S.imm && tE.S.imm.stato === "errore", 2000);
    const fE = tE.foglioImm(P7);
    check(/Con la finestra nascosta la lastra non si copia\./.test(fE) && /class="btnmini pri" data-a="immdavanti">Mostra sul PC e riprova<\/button><button type="button" class="btnmini" data-a="immriprova">Riprova</.test(fE)
      && /class="immattesa errore"/.test(fE) && /data-a="immchiudi">Chiudi</.test(fE), "a pezzo, finestra nascosta: «Con la finestra nascosta la lastra non si copia.», «Mostra sul PC e riprova» (blu) e «Riprova»; in testata «Chiudi»");
    check(tE.S.imm.titolo === "RX TORACE" && /VERDI A\. · RX TORACE</.test(fE), `il titolo: l'etichetta corta («${tE.S.imm.titolo}»)`);
    // una sola uscita: «Chiudi»/velo/un altro paziente (immChiudi) in attesa fermano anche il PC
    const pcU = await avvia(pcFinto({ pg: pagine({ canvas: () => [] }) }));
    const logU = [];
    const conAtt = (base) => { let n = 0; return (cmd, args, tempo, auto, o = {}, S) => new Promise((si, no) => {
      const id = ++n, a = { msg: { id, cmd, ...args, ...(o.rq ? { rq: o.rq } : {}) }, t: 0, si, no };
      S.attese.set(id, a);
      base(cmd, args, tempo, auto, o).then((r) => { if (S.attese.get(id) === a) { S.attese.delete(id); si(r); } }, (e) => { if (S.attese.get(id) === a) { S.attese.delete(id); no(e); } });
    }); };
    const tU = telefono(conAtt(ponte(pcU, logU)));
    tU.S.esiti.set("E7", { referti: [], immagini: await gettoni(pcU) });
    tU.vediApri("E7", tU.immDi("E7")[0].tok);
    await aspetta(() => pcU.ff.chiamate.create.length === 1);
    const hV = tU.rxPronteHtml({ ep: "E7", stato: { esami: [{ nome: "RX", imm: 1 }] } });
    check(/disabled>Un(&#39;|')altra lastra in corso…</.test(hV), "un altro «Vedi» mentre questo aspetta: spento, e dice «Un'altra lastra in corso…» («Aspetto il PC» è vietato da parole-incerto)");
    const rqU = tU.S.imm.rq;
    tU.immChiudi();   // (il velo, «Chiudi», render su un altro paziente: tutti qui)
    await aspetta(() => !tU.S.occupato.has("imm") && pcU.ff.finestre.size === 0, 2000);
    check(tU.S.imm === null && logU.some((z) => z.cmd === "immagineAnnulla" && z.args.di === rqU) && pcU.ff.finestre.size === 0,
      "chiuso il foglio in attesa (velo, «Chiudi», un altro paziente): il PC smette e chiude il visualizzatore");
    const APPu = readFileSync(join(qui, "..", "..", "..", "public/ponte/app.js"), "utf8");
    check(/if \(S\.imm && !\(S\.vista\.nome === "paziente" && S\.vista\.ep === S\.imm\.ep && S\.scheda === "esiti"\)\) immChiudi\(false\);/.test(APPu)
      && /class="velo" data-a="immchiudi"/.test(APPu) && /function immChiudi\(ridisegna = true\) \{\n {4}const x = S\.imm;\n {4}immFerma\(x\);/.test(APPu),
      "il velo, il cambio di paziente e la fine della sessione passano tutti da immChiudi, che ferma il PC");
  }
  // una striscia (da un PC di prima, o tenuta nella copia del telefono): non si mostra, non si tiene
  {
    const DIE = "La lastra non si è lasciata copiare";
    const jpegSof = (w, h, n = 3000) => { const u = jpegFinto(n); u.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03], 0); return u; };
    const b64 = (u) => Buffer.from(u).toString("base64");
    const pcVecchio = (u, misure) => async (cmd, args) => cmd === "immagine" ? { size: u.length, n: 1, ...misure }
      : { i: 0, n: 1, size: u.length, b: b64(u) };
    const apri = async (chiedi, disco) => {
      const t = telefono(chiedi);
      t.S.coppia = { id: "pc1" };
      if (disco) t.S.__disco = disco;
      t.S.esiti.set("E7", { referti: [], immagini: [{ tok: "AAAAAAAAAAAAAAAA", titolo: "RX TORACE", attesa: 1 }] });
      t.vediApri("E7", "AAAAAAAAAAAAAAAA");
      await aspetta(() => t.S.imm && !["apro", "scarico"].includes(t.S.imm.stato) && !t.S.occupato.has("imm"), 2000);
      return t;
    };
    const s1 = jpegSof(1400, 64);
    let t = await apri(pcVecchio(s1, { w: 1400, h: 64 }));
    check(t.S.imm.stato === "errore" && t.S.imm.errore === DIE && t.S.imm.pezzo && !t.imm.fatte.length && /data-a="immdavanti"/.test(t.foglioImm(P7)),
      "il PC dice 1400×64: «La lastra non si è lasciata copiare», «Riprova mostrando la finestra sul PC», niente scaricato");
    const dk = { leggi: async () => null, scritti: [] };
    t = await apri(pcVecchio(s1, {}), dk);
    check(t.S.imm.stato === "errore" && t.S.imm.errore === DIE && !t.imm.fatte.length && !dk.scritti.length, "senza misure, una striscia nel JPEG (SOF 1400×64): non mostrata, non tenuta nella copia");
    t = await apri(pcVecchio(jpegSof(1200, 150), {}));
    check(t.S.imm.stato === "errore" && t.S.imm.errore === DIE, "lato corto 150 px: lo stesso");
    const buona = jpegSof(900, 1100);
    const dk2 = { leggi: async () => null, scritti: [] };
    t = await apri(pcVecchio(buona, { w: 900, h: 1100 }), dk2);
    check(t.S.imm.stato === "pronta" && t.imm.fatte.length === 1 && dk2.scritti.length === 1, "una lastra 900×1100: mostrata e tenuta");
    // nella copia: una striscia tenuta prima si salta (si chiede al PC), una lastra si mostra da lì
    let chiesti = 0;
    t = await apri(async (cmd, a) => { chiesti++; return pcVecchio(buona, { w: 900, h: 1100 })(cmd, a); }, { leggi: async () => ({ bytes: s1, ts: Date.now() }), scritti: [] });
    check(t.S.imm.stato === "pronta" && chiesti === 2 && !t.S.imm.copia, "la copia sul telefono è una striscia: saltata, la lastra chiesta al PC");
    chiesti = 0;
    t = await apri(async () => { chiesti++; return null; }, { leggi: async () => ({ bytes: buona, ts: Date.now() }), scritti: [] });
    check(t.S.imm.stato === "pronta" && chiesti === 0 && t.S.imm.copia, "la copia è una lastra: da lì, senza il PC");
    // (3.98.2) l'immagine si apre prima di mostrarla; quello che arriva si confronta con quello che il PC ha detto
    console.log("\n«Vedi», 3.98.2: un'immagine che non si apre, una arrivata incompleta, i fatti sotto quella buona");
    const pcNuovo = (u, misure) => async (cmd, args) => cmd === "immagine" ? { size: u.length, n: 1, ...misure }
      : { i: 0, n: 1, size: u.length, b: b64(u) };
    const giusta = jpegSof(1100, 835, 217000);
    // buona, col PC nuovo (tipo, misure, byte): mostrata, i fatti sotto, tenuta
    const dkB = { leggi: async () => null, scritti: [] };
    t = await apri(pcNuovo(giusta, { w: 1100, h: 835, tipo: "image/jpeg" }), dkB);
    const fB = t.foglioImm(P7);
    check(t.S.imm.stato === "pronta" && t.imm.fatte.length === 1 && dkB.scritti.length === 1 && /<p class="immnota immfatti">1100×835 · 212 KB · JPEG<\/p>/.test(fB),
      "buona: mostrata, sotto «1100×835 · 212 KB · JPEG», tenuta nella copia");
    // un PNG (un PC che un giorno lo mandasse): lo stesso
    const png = (w, h, n = 4000) => { const u = new Uint8Array(n); u.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, w >> 8, w & 255, 0, 0, h >> 8, h & 255, 8, 0], 0);
      u.set([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82], n - 12); return u; };
    t = await apri(pcNuovo(png(900, 1100), { w: 900, h: 1100, tipo: "image/png" }));
    check(t.S.imm.stato === "pronta" && /900×1100 · 4 KB · PNG/.test(t.foglioImm(P7)), "un PNG 900×1100: mostrato, «900×1100 · 4 KB · PNG»");
    // non si apre (il telefono non la decodifica): lo stato chiaro, i fatti, «Ricopia»; niente tenuto
    const dkN = { leggi: async () => null, scritti: [] };
    const tN = telefono(pcNuovo(giusta, { w: 1100, h: 835, tipo: "image/jpeg" }));
    tN.imm.rompi = true; tN.S.coppia = { id: "pc1" }; tN.S.__disco = dkN;
    tN.S.esiti.set("E7", { referti: [], immagini: [{ tok: "AAAAAAAAAAAAAAAA", titolo: "RX TORACE", attesa: 1 }] });
    tN.vediApri("E7", "AAAAAAAAAAAAAAAA");
    await aspetta(() => tN.S.imm && tN.S.imm.stato === "errore" && !tN.S.occupato.has("imm"), 2000);
    const fN = tN.foglioImm(P7);
    check(tN.S.imm.rotta === "nonapre" && /Il PC ha mandato un&#39;immagine che il telefono non riesce ad aprire/.test(fN) && /1100×835 · 212 KB · JPEG · non si apre sul telefono/.test(fN)
      && /data-a="immricopia">Ricopia</.test(fN) && !/<img|immvista/.test(fN) && !dkN.scritti.length,
      "non si apre: «Il PC ha mandato un'immagine che il telefono non riesce ad aprire», i fatti, «Ricopia» — nessuna immagine rotta, niente tenuto");
    const chiesteN = [];
    const tR = telefono(async (cmd, a) => { chiesteN.push({ cmd, a }); return pcNuovo(giusta, { w: 1100, h: 835, tipo: "image/jpeg" })(cmd, a); });
    tR.imm.rompi = true;
    tR.S.esiti.set("E7", { referti: [], immagini: [{ tok: "AAAAAAAAAAAAAAAA", titolo: "RX TORACE", attesa: 1 }] });
    tR.vediApri("E7", "AAAAAAAAAAAAAAAA");
    await aspetta(() => tR.S.imm && tR.S.imm.stato === "errore" && !tR.S.occupato.has("imm"), 2000);
    tR.imm.rompi = false;
    await tR.immCarica(tR.S.imm, true);   // (il tocco su «Ricopia»: immCarica(S.imm, true))
    const ch = chiesteN.filter((y) => y.cmd === "immagine");
    check(ch.length === 2 && ch[1].a.nuova === true && tR.S.imm.stato === "pronta" && !tR.S.imm.rotta, "«Ricopia»: il PC rifà la copia (`nuova`), e questa volta si vede");
    // arrivata incompleta: meno byte, un altro tipo, altre misure, senza la fine
    const casi = [
      ["byte", async (cmd) => cmd === "immagine" ? { size: giusta.length + 10, n: 1, w: 1100, h: 835, tipo: "image/jpeg" } : { i: 0, n: 1, size: giusta.length + 10, b: b64(giusta) }, /arrivati 1100×835 · 212 KB · JPEG · il PC diceva 1100×835 · 212 KB · JPEG/],
      ["tipo", pcNuovo(giusta, { w: 1100, h: 835, tipo: "image/png" }), /il PC diceva 1100×835 · 212 KB · PNG/],
      ["misure", pcNuovo(giusta, { w: 1100, h: 836, tipo: "image/jpeg" }), /arrivati 1100×835 [^]*il PC diceva 1100×836/],
      ["fine", pcNuovo(giusta.slice(0, giusta.length - 2), { w: 1100, h: 835, tipo: "image/jpeg" }), /manca la fine/],
    ];
    for (const [nome, chiedi, fatti] of casi) {
      const dk = { leggi: async () => null, scritti: [] };
      t = await apri(chiedi, dk);
      const fI = t.foglioImm(P7);
      check(t.S.imm.rotta === "incompleta" && /Immagine arrivata incompleta/.test(fI) && fatti.test(fI) && /data-a="immricopia">Ricopia</.test(fI) && !t.imm.fatte.length && !dk.scritti.length,
        `${nome} diversi da quelli detti dal PC: «Immagine arrivata incompleta», i fatti, «Ricopia», niente aperto né tenuto`);
    }
    // la copia sul telefono che non si apre: via dal telefono, e si chiede al PC
    chiesti = 0;
    t = await apri(async (cmd, a) => { chiesti++; return pcNuovo(giusta, { w: 1100, h: 835, tipo: "image/jpeg" })(cmd, a); }, { leggi: async () => ({ bytes: giusta.slice(0, 5000), ts: Date.now() }), scritti: [] });
    const via = t.imm.togli[0];
    check(t.S.imm.stato === "pronta" && chiesti === 2 && !t.S.imm.copia && via && via("copia.file:pc1:E7:i:" + t.S.imm.cid) && !via("copia.file:pc1:E7:i:altro"),
      "la copia sul telefono è rotta (tronca): tolta, e la lastra chiesta al PC");
    t = telefono(async () => null);
    t.imm.rompi = true; t.S.coppia = { id: "pc1" }; t.S.__disco = { leggi: async () => ({ bytes: giusta, ts: Date.now() }), scritti: [] };
    t.S.esiti.set("E7", { referti: [], immagini: [{ copia: true, cid: "c1", titolo: "RX TORACE", attesa: 1 }] });
    t.vediApri("E7", "", "c1");
    await aspetta(() => t.S.imm && t.S.imm.stato === "errore" && !t.S.occupato.has("imm"), 2000);
    check(t.S.imm.rotta === "nonapre" && t.imm.togli.length === 1 && /copia sul telefono · 1100×835 · 212 KB · JPEG · tolta/.test(t.foglioImm(P7)) && !/immricopia/.test(t.foglioImm(P7)),
      "senza PC, la copia sul telefono che non si apre: tolta, «non riesce ad aprire» coi fatti (niente «Ricopia» senza il gettone del PC)");
  }
}
console.log("\nla protesi dei tempi: nella scheda della nostra finestra soltanto; davanti solo se chiesto");
{
  const SW = leggi("extension/immagine-sw.js");
  const src = pezzo(SW, "function ponteImmProtesi(", "\n// La protesi, solo nella scheda", "ponteImmProtesi");
  // una finestra nascosta: il rAF vero non scatta mai (o scatta quando lo si dice)
  const finto = () => {
    const rafVeri = new Map();
    let nr = 0;
    class Document {}
    const ascolti = [];
    const window = { requestAnimationFrame: (cb) => { rafVeri.set(++nr, cb); return nr; }, cancelAnimationFrame: (i) => rafVeri.delete(i), setTimeout, clearTimeout,
      addEventListener: (tipo, f, cattura) => ascolti.push({ tipo, f, cattura }) };
    const ctx = vm.createContext({ window, Document, performance, Symbol });
    const P = vm.runInContext(`(${src.slice(src.indexOf("function"))})`, ctx);
    return { P, window, Document, rafVeri, ascolti, scatta: () => { for (const [i, cb] of [...rafVeri]) { rafVeri.delete(i); cb(123); } } };
  };
  const f = finto();
  const r1 = f.P({ ms: 15 }), r2 = f.P({ ms: 15 });
  check(r1.messa && r1.nuova && r2.messa && !r2.nuova, "una volta per documento");
  let chiamati = 0;
  f.window.requestAnimationFrame(() => chiamati++);
  await new Promise((r) => setTimeout(r, 60));
  f.scatta();   // (anche se poi il rAF vero arriva: il richiamo è già partito, non riparte)
  await new Promise((r) => setTimeout(r, 30));
  check(chiamati === 1 && f.P({ ms: 15 }).n === 1, `un rAF che non scatta: il richiamo parte dal setTimeout, una volta sola (${chiamati}, n = ${f.P({ ms: 15 }).n})`);
  let v = 0;
  f.window.requestAnimationFrame(() => v++);
  f.scatta();
  await new Promise((r) => setTimeout(r, 40));
  check(v === 1 && f.P({ ms: 15 }).n === 1, "il rAF vero che scatta prima: una volta, e non conta come «dal setTimeout»");
  let c = 0;
  const id = f.window.requestAnimationFrame(() => c++);
  f.window.cancelAnimationFrame(id);
  await new Promise((r) => setTimeout(r, 40));
  f.scatta();
  check(c === 0, "cancelAnimationFrame: né il rAF vero né il setTimeout");
  const d = new f.Document();
  check(d.visibilityState === "visible" && d.hidden === false && d.hasFocus() === true, "la pagina si dice visibile e col fuoco");
  const vc = f.ascolti.find((x) => x.tipo === "visibilitychange");
  let fermato = false;
  vc && vc.f({ stopImmediatePropagation: () => { fermato = true; } });
  check(vc && vc.cattura === true && fermato, "nessun «visibilitychange» arriva alla pagina (fermato in cattura sulla finestra)");
  check(!/fetch\(|XMLHttpRequest|WebSocket|querySelector|localStorage|document\.cookie|getImageData|location/.test(src), "la protesi non chiede niente a nessuno e non legge niente della pagina");

  // solo nella scheda della NOSTRA finestra: un'altra finestra del visualizzatore (quella del medico) mai
  const pg = pagine({ canvas: () => [tela(400, 300, prova)] });
  const pc = await avvia(pcFinto({ pg, percorso: (u) => [{ url: u, status: "complete" }] }));
  const suo = await pc.ff.windows.create({ url: VISORE("00000001-3"), type: "normal", focused: true });   // (aperta dal medico)
  const mia = await pc.ff.windows.create({ url: VISORE("00000001-3"), type: "popup", focused: false });
  await aspetta(() => pc.ff.schede.get(suo.tabs[0].id).url && pc.ff.schede.get(mia.tabs[0].id).url, 1000);
  const T = (l, t) => pc.ev(`ponteImmProtesiMetti(${json(l)}, ${t})`);
  const a = await T({ win: mia.id, tab: mia.tabs[0].id }, suo.tabs[0].id);
  const b = await T({ win: suo.id, tab: mia.tabs[0].id }, suo.tabs[0].id);
  const prima = pc.ff.chiamate.script.length;
  const m = await T({ win: mia.id, tab: mia.tabs[0].id }, mia.tabs[0].id);
  check(a === null && b === null && prima === 0, "la scheda di un'altra finestra (o una scheda che non è quella data da windows.create): niente iniettato");
  check(m && m.messa && pc.ff.chiamate.script.length === 1 && pc.ff.chiamate.script[0].tabId === mia.tabs[0].id && pc.ff.chiamate.script[0].world === "MAIN",
    "la scheda della nostra finestra: la protesi, nel mondo della pagina");

  // davanti: solo con `davanti: true` (un booleano vero) dal telefono
  const corri = async (extra, rq) => {
    const p = await avvia(pcFinto({ pg: pagine({ canvas: () => [tela(400, 300, prova)] }) }));
    const g = await gettoni(p);
    const r = await comando(p, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now(), ...extra }, rq);
    return { p, r };
  };
  let x = await corri({}, "rq-imm-dav-00001");
  check(x.r && x.r.ok && x.p.ff.chiamate.create[0].focused === false && !x.p.ff.chiamate.update.length, "senza `davanti`: la finestra non prende mai il fuoco");
  x = await corri({ davanti: "true" }, "rq-imm-dav-00002");
  check(x.r && x.r.ok && x.p.ff.chiamate.create[0].focused === false, "`davanti: \"true\"` (non un booleano): come senza");
  x = await corri({ davanti: true }, "rq-imm-dav-00003");
  check(x.r && x.r.ok && x.p.ff.chiamate.create[0].focused === true && /davanti 1 · sguardi/.test(registro(x.p)), "`davanti: true`: la finestra nasce davanti, e il registro lo dice");
}

console.log("\nle copie: una radiografia vista una volta si rivede subito (2 ore, stesso episodio e studio)");
{
  const COPIE = "ponte.imm.copie";
  let altroEp = false;
  const pc = await avvia(pcFinto({ pg: pagine({ canvas: () => [tela(400, 300, prova)] }), epPagina: (ep) => (altroEp ? "E8" : ep) }));
  const g = await gettoni(pc);
  const tA = g.find((x) => x.attesa).tok, tR = g.find((x) => !x.attesa).tok;
  const r1 = await comando(pc, "immagine", { ep: "E7", tok: tA, nato: Date.now() }, "rq-copia-00001");
  const c = pc.disco.session[COPIE] || {};
  check(r1 && r1.ok && pc.ff.chiamate.create.length === 1 && Number.isFinite(r1.dati.quando) && !r1.dati.copia, "la prima volta: la finestra, e l'ora della copia (`quando`)");
  check(json(Object.keys(c)) === json(["E7|00000001-3"]) && c["E7|00000001-3"].size === 6000 && c["E7|00000001-3"].ts === r1.dati.quando, "la copia in storage.session, per episodio e studio, con la sua ora");
  check(!Object.keys(pc.disco.local).some((k) => /imm/.test(k)), "…e niente su disco (storage.local)");
  const letti = pc.mandati.length;
  const r2 = await comando(pc, "immagine", { ep: "E7", tok: tA, nato: Date.now() }, "rq-copia-00002");
  check(r2 && r2.ok && r2.dati.copia === true && r2.dati.quando === r1.dati.quando && pc.ff.chiamate.create.length === 1, "la seconda volta: la copia, con l'ora di quando è stata fatta — nessuna finestra");
  check(pc.mandati.length === letti + 1, "…ma la pagina del paziente si rilegge sempre prima di darla");
  const p0 = await comando(pc, "immaginePezzo", { i: 0 });
  check(p0 && p0.ok && p0.dati.b === Buffer.from(jpegDi(6000, 400, 300)).toString("base64"), "…e i pezzi sono quelli della copia");
  const r3 = await comando(pc, "immagine", { ep: "E7", tok: tA, nato: Date.now(), nuova: true }, "rq-copia-00003");
  check(r3 && r3.ok && !r3.dati.copia && pc.ff.chiamate.create.length === 2, "«Ricopia» (`nuova`): di nuovo dallo schermo");
  const r4 = await comando(pc, "immagine", { ep: "E7", tok: tR, nato: Date.now() }, "rq-copia-00004");
  check(r4 && r4.ok && !r4.dati.copia && pc.ff.chiamate.create.length === 3 && Object.keys(pc.disco.session[COPIE]).length === 2, "un altro studio: un'altra copia, mai quella del primo");
  altroEp = true;
  const r5 = await comando(pc, "immagine", { ep: "E7", tok: tA, nato: Date.now() }, "rq-copia-00005");
  check(r5 && !r5.ok && pc.ff.chiamate.create.length === 3 && !pc.ev("pt.sessione.immFoto"), "la pagina riletta è di un altro episodio: niente, nemmeno la copia");
  altroEp = false;
  pc.disco.session[COPIE]["E7|00000001-3"].ts = Date.now() - 2 * 3600e3 - 1000;
  const r6 = await comando(pc, "immagine", { ep: "E7", tok: tA, nato: Date.now() }, "rq-copia-00006");
  check(r6 && r6.ok && !r6.dati.copia && pc.ff.chiamate.create.length === 4, "più di 2 ore: di nuovo dallo schermo");
  // il tetto: 6 copie, 4 MB in tutto, le più nuove
  const ora = Date.now(), b = (n) => "/9j/" + "A".repeat(n);
  const m = {};
  for (let i = 0; i < 8; i++) m["E7|s" + i] = { b: b(100), size: 78, ts: ora - i * 1000 };
  const v = pc.ev(`ponteImmCopieVive(${json(m)}, ${ora})`);
  check(json(Object.keys(v)) === json(["E7|s0", "E7|s1", "E7|s2", "E7|s3", "E7|s4", "E7|s5"]), "al più 6, le più nuove");
  const big = { "E7|a": { b: "/9j/", size: 3e6, ts: ora }, "E7|b": { b: "/9j/", size: 2e6, ts: ora - 1 }, "E7|c": { b: "/9j/", size: 1e6, ts: ora - 2 } };
  check(json(Object.keys(pc.ev(`ponteImmCopieVive(${json(big)}, ${ora})`))) === json(["E7|a", "E7|c"]), "al più 4 MB in tutto");
  check(!Object.keys(pc.ev(`ponteImmCopieVive({ "E7|f": { b: "/9j/", size: 1, ts: ${ora + 60e3} } }, ${ora})`)).length, "una copia con l'ora nel futuro (orologio rotto): non vale");
  // la memoria rifiuta la scrittura: l'immagine arriva lo stesso, niente copia, la prossima volta il giro di sempre
  await pc.ev("ponteImmDimentica()");
  pc.opz.guasto = (op, area, ks) => op === "set" && area === "session" && ks.includes(COPIE);
  const r7 = await comando(pc, "immagine", { ep: "E7", tok: tA, nato: Date.now() }, "rq-copia-00007");
  pc.opz.guasto = null;
  const r8 = await comando(pc, "immagine", { ep: "E7", tok: tA, nato: Date.now() }, "rq-copia-00008");
  check(r7 && r7.ok && r8 && r8.ok && !r8.dati.copia && pc.ff.chiamate.create.length === 6, "memoria piena: l'immagine arriva, nessuna copia, e la volta dopo si ricopia (mai una copia a metà)");
  // «Dimentica i dati…» e il logout
  check(COPIE in pc.disco.session, "(dopo: una copia c'è)");
  await pc.ev("ponteImmDimentica()");
  check(!(COPIE in pc.disco.session), "ponteImmDimentica: via le copie");
  const PS = leggi("extension/ponte-sw.js");
  check(/await ponteFine\("dimentica"\)[^\n]*\n\s*if \(typeof ponteImmDimentica === "function"\) await ponteImmDimentica\(\);/.test(PS), "«Dimentica i dati…» (ponteDimentica): via le copie");
  check(/ponteFine\("login"\);\n\s*if \(typeof ponteImmDimentica === "function"\) await ponteImmDimentica\(\);/.test(PS), "il logout (ponteLogin): via le copie");
  // il telefono: l'ora della copia e «Ricopia»
  const APP = readFileSync(join(qui, "..", "..", "..", "public/ponte/app.js"), "utf8");
  const foglio = pezzo(APP, "  function foglioImm(", "  // «Stampa un PDF» (⋯)", "foglioImm");
  check(/Copiata dal PC \$\{esc\(alle\(x\.quando \|\| Date\.now\(\)\)\)\}\$\{x\.tok \? ` · <button type="button" class="btnmini" data-a="immricopia"/.test(foglio),
    "telefono: «Copiata dal PC alle HH:MM · Ricopia» (Ricopia col gettone del PC: non dalla sola copia sul telefono, 3.95)");
  check(/a === "immricopia"\) \{ if \(S\.imm && S\.imm\.ep === ep\) immCarica\(S\.imm, true\); \}/.test(APP) && /\.\.\.\(nuova \? \{ nuova: true \} : \{\}\)/.test(APP), "telefono: «Ricopia» chiede `nuova`");
}

console.log("\nfuori tempo, una alla volta, la build della stazione, le liste");
{
  const pc = await avvia(pcFinto({ pg: pagine({ canvas: () => [] }) }));
  const g = await gettoni(pc);
  let r = await comando(pc, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now() - 45e3 }, "rq-imm-tardi-001");
  check(r && !r.ok && r.scaduto === true && !pc.mandati.length && !pc.ff.chiamate.create.length, `arrivata 45 secondi dopo il tocco: «${r && r.errore}», niente letto né aperto`);
  r = await comando(pc, "immagine", { ep: "E7", tok: g[0].tok }, "rq-imm-senza-001");
  check(r && !r.ok && r.scaduto === true && !pc.ff.chiamate.create.length, "senza l'ora del tocco: lo stesso");
  const p1 = comando(pc, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now() }, "rq-imm-uno-00001");
  await aspetta(() => pc.ff.chiamate.create.length === 1);
  r = await comando(pc, "immagine", { ep: "E7", tok: g[1].tok, nato: Date.now() }, "rq-imm-due-00001");
  check(r && !r.ok && /Sto già aprendo un'immagine/.test(r.errore) && pc.ff.chiamate.create.length === 1, `una alla volta: «${r && r.errore}»`);
  await p1;
  const st = await avvia(pcFinto({ solo: true }));
  const gs = await gettoni(st);
  st.ev("pt.sessione.immTok = new Set(['AAAAAAAAAAAAAAAA'])");
  r = await comando(st, "immagine", { ep: "E7", tok: "AAAAAAAAAAAAAAAA", nato: Date.now() }, "rq-imm-staz-0001");
  check(!gs.length && r && !r.ok && r.solaLettura === true && !st.mandati.length && !st.ff.chiamate.create.length, `la build della stazione: nessun gettone, e il comando rifiutato («${r && r.errore}»)`);
  check(pc.ev(`PONTE_LETTURA.has("immagine") && PONTE_LETTURA.has("immaginePezzo") && !PONTE_UNA_VOLTA.has("immagine") && PONTE_ATTESA.immagine === PONTE_ATTESA.ristampa`),
    "come la lettura di un PDF per il telefono: fra le letture (non scrive nel gestionale), l'attesa di una ristampa");
  check(/"immagine",/.test(pezzo(leggi("src/core/00-intestazione.js"), "const PONTE_LETTURA_SCHEDA", "]);", "PONTE_LETTURA_SCHEDA")), "nella scheda in sola lettura passa");
  const I = leggi("extension/immagine-sw.js").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");   // (il codice, senza i commenti)
  check(!/captureVisibleTab|fetch\(|XMLHttpRequest|WebSocket|registerContentScripts|permissions\.request/.test(I), "immagine-sw.js: niente captureVisibleTab, nessuna richiesta di rete, nessun content script nuovo, nessun permesso chiesto");
  const M = JSON.parse(leggi("extension/manifest.json"));
  check(M.permissions.includes("scripting") && M.host_permissions.includes(`http://${HOST}/*`) && !M.permissions.includes("tabs") && !M.permissions.includes("<all_urls>"), "il manifest: scripting e l'host del visualizzatore c'erano già; nessun permesso nuovo");
  check(/importScripts\("immagine-sw\.js"\)/.test(leggi("extension/bg.js")), "bg.js lo carica, dopo il ponte");
  const pz = await comando(pc, "immaginePezzo", { i: 0 });
  check(pz && !pz.ok, "un pezzo senza immagine pronta: no");
}

console.log("\nnon è una lastra: nera, uniforme, proporzioni, piccola — niente al telefono");
{
  const DIE = "La lastra non si è lasciata copiare";
  const corri = async (canvas, rq, extra = {}, prima) => {
    const pg = pagine({ canvas });
    const pc = await avvia(pcFinto({ pg }));
    if (prima) prima(pc);
    const g = await gettoni(pc);
    const r = await comando(pc, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now(), ...extra }, rq);
    return { pc, pg, r };
  };
  // la finestra dietro: la vista del visualizzatore mai dimensionata (300×150, il canvas di partenza) e una barra
  // degli strumenti 1400×64, scura con le sue icone — la più grande visibile, e «disegnata»
  const barra = (px, py) => (px % 60 < 30 && py > 16 && py < 48 ? [200, 200, 200, 255] : [20, 20, 20, 255]);
  let x = await corri(() => [tela(300, 150, () => [0, 0, 0, 0]), tela(1400, 64, barra)], "rq-lastra-strisc");
  check(x.r && !x.r.ok && x.r.errore === DIE && x.r.dati && x.r.dati.pezzo === true && !x.pg.codifiche.length,
    `la barra 1400×64: non mandata — «${x.r && x.r.errore}», e al telefono la seconda scelta`);
  check(/\(fuori schermo: proporzioni\) · proporzioni/.test(registro(x.pc)) && /non è una lastra: proporzioni/.test(registro(x.pc)) && /ritaglio 1400×\d+ /.test(registro(x.pc)) && registroPulito(x.pc), "nel registro il motivo (proporzioni) e il ritaglio");
  const e = x.pc.errori.find((y) => y.tipo === "immagine copia");
  check(e && e.dati.motivo === "proporzioni" && /^1400×\d+$/.test(e.dati.ritaglio), `segnaErrore: motivo e ritaglio, soli numeri (${json(e && e.dati)})`);
  check(!x.pc.disco.session["ponte.imm.copie"], "…e nessuna copia tenuta");
  x = await corri(() => [tela(800, 600, (px, py) => (((px >> 3) + (py >> 3)) % 2 ? [25, 25, 25, 255] : [5, 5, 5, 255]))], "rq-lastra-nera-0");
  check(x.r && !x.r.ok && x.r.errore === DIE && !x.pg.codifiche.length && /non è una lastra: nera/.test(registro(x.pc)), "quasi tutta nera (luminanza media 15): non mandata");
  x = await corri(() => [tela(800, 600, (px, py) => (((px >> 3) + (py >> 3)) % 2 ? [128, 128, 128, 255] : [120, 120, 120, 255]))], "rq-lastra-unif-0");
  check(x.r && !x.r.ok && x.r.errore === DIE && /non è una lastra: uniforme/.test(registro(x.pc)), "tutta di un tono (scarto 4): non mandata");
  x = await corri(() => [tela(600, 150, prova)], "rq-lastra-picc-0");
  check(x.r && !x.r.ok && x.r.errore === DIE && /non è una lastra: piccola/.test(registro(x.pc)), "lato corto 150 px: non mandata");
  x = await corri(() => [tela(300, 150, () => [0, 0, 0, 0]), tela(1400, 64, barra)], "rq-lastra-davan", { davanti: true });
  check(x.r && !x.r.ok && x.r.errore === DIE && x.r.dati && x.r.dati.pezzo === true && x.pc.ff.chiamate.create[0].focused === true && !x.pc.ff.chiamate.update.filter((u) => u.id >= 100).length,
    "con la finestra già davanti (chiesto): nessuna riserva, «La lastra non si è lasciata copiare», il comando manuale resta");
  x = await corri(() => [tela(800, 1000, prova)], "rq-lastra-buona");
  check(x.r && x.r.ok && /ritaglio 800×1000 /.test(registro(x.pc)) && !/non è una lastra/.test(registro(x.pc)), "una lastra 800×1000: mandata, col ritaglio nel registro");
  // una striscia tenuta fra le copie del PC (prima di questo controllo): non si serve, si ricopia
  x = await corri(() => [tela(800, 1000, prova)], "rq-lastra-copia", {}, (pc) => {
    pc.disco.session["ponte.imm.copie"] = { "E7|00000001-3": { b: Buffer.from(jpegFinto(6000)).toString("base64"), size: 6000, w: 1400, h: 64, ts: Date.now() } };
  });
  check(x.r && x.r.ok && !x.r.dati.copia && x.pc.ff.chiamate.create.length === 1, "una copia 1400×64 tenuta prima: saltata, ricopiata dallo schermo");
}

console.log("\nla strada: fuori schermo, poi davanti per un attimo; la finestra si chiude e il fuoco torna dov'era");
{
  // la finestra del gestionale, a tutto schermo (1920×1040: la barra di Windows sotto)
  const ULTIMA = { id: 1, left: 0, top: 0, width: 1920, height: 1040, focused: true, type: "normal" };
  const NERO = [0, 0, 0, 255];
  const corri = async (canvas, rq, o = {}) => {
    const pg = pagine({ canvas });
    const pc = await avvia(pcFinto({ pg, ultima: ULTIMA, ...o }));
    if (o.tempi) pc.ev(`Object.assign(PONTE_IMM_TEMPI, ${json(o.tempi)})`);
    const g = await gettoni(pc);
    const r = await comando(pc, "immagine", { ep: "E7", tok: g[0].tok, nato: Date.now(), ...(o.extra || {}) }, rq);
    return { pc, pg, r };
  };
  const ridato = (pc) => pc.ff.chiamate.update.some((u) => u.id === 1 && u.focused === true);
  // 1. fuori schermo: per metà sotto il bordo basso della finestra del medico, senza fuoco — e basta
  let x = await corri(() => [tela(800, 1000, prova)], "rq-strada-fuori1");
  const c0 = x.pc.ff.chiamate.create[0];
  check(x.r && x.r.ok && c0.focused === false && c0.left === 260 && c0.top === 1040 - 475 && c0.width === 1400 && c0.height === 950,
    `fuori schermo: senza fuoco, a ${c0.left},${c0.top} (metà sotto il bordo: più di metà fuori Chrome non la lascia)`);
  check(!x.pc.ff.chiamate.update.length && finestraChiusa(x.pc) && !ridato(x.pc), "copiata fuori schermo: nessuna riserva, la finestra chiusa, il fuoco mai toccato");
  check(/iPhone · immagine copiata · JPEG [^]*? · strada fuori schermo · finestra 260,565 1400×950 · misure: /.test(registro(x.pc)), "nel registro: la strada, la posizione e la misura");
  const guardie = [["fuori schermo", registro(x.pc)]];   // (3.98.2: la guardia, strada per strada)
  // 2. Chrome rifiuta la posizione: dove la mette lui; la sposta: va bene, lo dice
  x = await corri(() => [tela(800, 1000, prova)], "rq-strada-rifiu", { rifiuta: (i) => i.top > 500 });
  check(x.r && x.r.ok && x.pc.ff.chiamate.create.length === 2 && x.pc.ff.chiamate.create[1].left === undefined && /strada dietro \(fuori schermo rifiutata\)/.test(registro(x.pc)),
    "posizione rifiutata da Chrome: riaperta dove la mette lui, e il registro lo dice");
  x = await corri(() => [tela(800, 1000, prova)], "rq-strada-sposta", { sposta: (i) => ({ left: i.left, top: 90 }) });
  check(x.r && x.r.ok && /finestra 260,90 1400×950 \(spostata da Chrome\)/.test(registro(x.pc)), "riportata dentro da Chrome: si prosegue, e il registro lo dice");
  // 3. la riserva: fuori schermo resta a pezzo; davanti si disegna intera
  let davantiDa = 0;
  const rett = (px, py) => (px < 200 && py < 150 ? prova(px, py) : NERO), lastra = (px, py) => (px >= 300 && px < 700 ? prova(px, py) : NERO);
  const pigra = tela(1000, 800, (px, py) => (davantiDa && Date.now() - davantiDa > 50 ? lastra(px, py) : rett(px, py)));
  const pgR = pagine({ canvas: () => [pigra] });
  const pcR = await avvia(pcFinto({ pg: pgR, ultima: ULTIMA }));
  const upd = pcR.ff.windows.update;
  pcR.ff.windows.update = async (id, info) => { if (info && info.focused && id >= 100) davantiDa = Date.now(); return upd(id, info); };
  const gR = await gettoni(pcR);
  const rR = await comando(pcR, "immagine", { ep: "E7", tok: gR[0].tok, nato: Date.now() }, "rq-strada-riserva");
  const u0 = pcR.ff.chiamate.update.find((u) => u.id >= 100);
  check(rR && rR.ok && u0 && u0.focused === true && u0.left === 260 && u0.top === 45, `la riserva: la stessa finestra davanti, in mezzo a quella del medico (${u0 && `${u0.left},${u0.top}`}), e la lastra copiata`);
  check(pcR.ev("__usciti").some((y) => y.evento === "immagine" && y.fase === "davanti"), "al telefono, prima della riserva: «davanti» («Riprovo mostrando la finestra sul PC…»)");
  const iChiusa = pcR.ff.chiamate.remove.length ? pcR.ff.chiamate.update.findIndex((u) => u.id === 1 && u.focused) : -1;
  check(finestraChiusa(pcR) && ridato(pcR) && pcR.ff.chiamate.update.findIndex((u) => u.id === 1) > pcR.ff.chiamate.update.indexOf(u0) && iChiusa >= 0,
    "poi la finestra si chiude e il fuoco torna alla finestra del medico");
  check(json(pcR.ff.chiamate.schede || []) === json([{ id: 1, active: true }]), "…e alla sua scheda (quella attiva prima di aprire)");
  check(/iPhone · immagine copiata · JPEG [^]*? · strada fuori schermo → quiete al PC in 0 s → davanti per un attimo \(fuori schermo: pezzo\) · finestra 260,565 1400×950/.test(registro(pcR)) && /davanti 1/.test(registro(pcR)),
    "nel registro: copiata con la riserva, e perché fuori schermo no");
  guardie.push(["riserva davanti", registro(pcR)]);
  // 4. il visualizzatore finto che disegna a bande, in ritardo: mai una banda al posto della lastra
  const righeDi = new Map();
  let t0 = 0;
  const bande = tela(1000, 800, (px, py, n) => {
    if (!righeDi.has(n)) { if (!t0) t0 = Date.now(); righeDi.set(n, Math.min(800, 200 * (1 + Math.floor((Date.now() - t0) / 110)))); }
    return py < righeDi.get(n) ? prova(px, py) : NERO;
  });
  // (scalato: una banda ogni 110 ms — più di quattro sguardi —, il «fermo» a 150)
  x = await corri(() => [bande], "rq-strada-bande", { tempi: { fermo: 150 } });
  const rgB = x.pg.codifiche[0] && x.pg.codifiche[0].disegno.ritaglio;
  check(x.r && x.r.ok && x.pg.codifiche.length === 1 && rgB && rgB[3] === 800 && x.r.dati.h === 800,
    `a bande, una ogni «secondo» (110 ms, sotto il «fermo»): copiata intera, mai una banda (${json(rgB)})`);
  // 5. il fuoco torna anche dopo «Riprova mostrando la finestra sul PC»; senza la finestra del medico, niente da ridare
  x = await corri(() => [tela(800, 1000, prova)], "rq-strada-davan", { extra: { davanti: true } });
  check(x.r && x.r.ok && x.pc.ff.chiamate.create[0].focused === true && x.pc.ff.chiamate.create[0].left === undefined && ridato(x.pc) && /strada davanti \(chiesto\)/.test(registro(x.pc)),
    "davanti chiesto: nasce davanti (dove la mette Chrome), e dopo il fuoco torna al medico");
  guardie.push(["davanti chiesto", registro(x.pc)]);
  x = await corri(() => [tela(800, 1000, prova)], "rq-strada-rifiu2", { rifiuta: (i) => i.top > 500 });
  guardie.push(["dietro (fuori schermo rifiutata)", registro(x.pc)]);
  check(guardie.every(([, r]) => /immagine copiata · JPEG baseline \d+×\d+ · \d+ KB · qualità 0,85 · guardia: lastra \(luce \d+, scarto \d+\)/.test(r)),
    `la guardia ha guardato su ogni strada, e il registro dice cosa è partito: ${guardie.map(([k]) => k).join(", ")}`);
  // e la strada di una striscia: su ogni strada la guardia la ferma (davanti chiesto compreso)
  for (const [nome, o] of [["fuori schermo", {}], ["davanti chiesto", { extra: { davanti: true } }], ["dietro", { rifiuta: (i) => i.top > 500 }]]) {
    x = await corri(() => [tela(1400, 64, prova)], "rq-str-" + nome.slice(0, 8).replace(/\W/g, "_"), o);
    check(x.r && !x.r.ok && !x.pg.codifiche.length && /non è una lastra: proporzioni/.test(registro(x.pc)), `una striscia 1400×64, strada «${nome}»: niente mandato (guardia: proporzioni)`);
  }
  // il telefono: il passo «Riprovo mostrando la finestra sul PC…»
  const APP = readFileSync(join(qui, "..", "..", "..", "public/ponte/app.js"), "utf8");
  check(/davanti: "Riprovo mostrando la finestra sul PC…"/.test(APP) && /d\.fase === "davanti" && \["apro", "aspetto"\]\.includes\(x\.stato\)/.test(APP), "telefono: «Riprovo mostrando la finestra sul PC…» quando il PC fa la riserva (anche da un PC di prima)");
  check(/quiete: "Mostro la finestra sul PC appena nessuno lo usa…"/.test(APP) && /const IMM_ATTESA = 150e3;/.test(APP), "telefono: «Mostro la finestra sul PC appena nessuno lo usa…» mentre il PC aspetta la quiete; e l'attesa che ci sta (150 s)");
}

console.log(`\n${ko ? "RX-VEDI: " + ko + " NON VANNO" : "RX-VEDI: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
