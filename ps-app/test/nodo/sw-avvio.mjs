#!/usr/bin/env node
/*
 * Il service worker (extension/bg.js) si carica tutto: bg.js con ogni file che
 * importa (importScripts), nel Chrome finto (chrome-finto.mjs). Un modulo che
 * non si carica (un errore di sintassi in un rilascio, un file che manca) non
 * spegne il resto, ma non deve sparire zitto: ogni catch degli importScripts
 * lo scrive nel registro degli errori (segnaErrore «avvio», errori.v1: lo
 * zip delle Registrazioni lo porta). Due cose:
 *   - con i file veri, nessun errore «avvio» (un rilascio il cui service
 *     worker non si carica fa fallire le prove);
 *   - un modulo che si rompe (qui aggiorna.js, poi sola-lettura.js, il primo)
 *     lascia la sua voce, col nome e il perché;
 *   - un aggiornamento da sé andato male (aggNo) lascia il suo perché.
 *   node test/nodo/sw-avvio.mjs
 */
import { discoNuovo, giri, leggi, swNuovo } from "./chrome-finto.mjs";

let fail = 0;
const check = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
// (quello che i moduli fanno dopo il caricamento, a vuoto nel Chrome finto, non è di questa prova)
process.on("unhandledRejection", () => {});
console.log("\nsw-avvio: bg.js e tutti i suoi importScripts, nel Chrome finto");

const manifest = JSON.parse(leggi("extension/manifest.json"));
// Un'API di Chrome qualunque: ogni nome c'è, ogni chiamata risponde (una promessa: undefined, o [] per gli elenchi).
const ELENCHI = new Set(["query", "getAll", "getContexts", "getAllWindows"]);
function api(nome = "", sopra = {}) {
  const figli = new Map();
  return new Proxy(function () {}, {
    get: (_, k) => {
      if (k in sopra) return sopra[k];
      if (k === "then" || typeof k === "symbol") return undefined;
      if (!figli.has(k)) figli.set(k, api(k));
      return figli.get(k);
    },
    apply: () => Promise.resolve(ELENCHI.has(nome) ? [] : undefined),
  });
}
const chromeFinto = () => ({
  runtime: api("runtime", { id: "psassist", getManifest: () => manifest, getURL: (x = "") => "chrome-extension://psassist/" + x, lastError: undefined }),
  action: api("action"), alarms: api("alarms"), offscreen: api("offscreen"), permissions: api("permissions"), scripting: api("scripting"),
  tabs: api("tabs"), webRequest: api("webRequest"), windows: api("windows"), contextMenus: api("contextMenus"), commands: api("commands"),
});
function avvia(rompi = () => null) {
  const disco = discoNuovo();
  const sw = swNuovo(disco, {
    chrome: chromeFinto,
    globali: () => ({
      crypto, TextEncoder, TextDecoder, URL, URLSearchParams, atob, btoa, setInterval, clearInterval, queueMicrotask, performance, AbortSignal, AbortController,
      Blob, Response, Request, Headers, navigator: { onLine: true, userAgent: "Chrome/120" }, WebSocket: function () { throw new Error("niente rete nella prova"); },
      fetch: async () => { throw new Error("niente rete nella prova"); }, caches: { open: async () => ({ match: async () => null, put: async () => {} }), delete: async () => true, keys: async () => [] },
      addEventListener: () => {}, removeEventListener: () => {}, clients: { matchAll: async () => [] },
    }),
  });
  sw.codice("globalThis.self = globalThis;", "self");
  // importScripts come in Chrome: i file uno dopo l'altro, e il primo che non va ferma la chiamata
  sw.ctx.importScripts = (...files) => {
    for (const f of files) {
      const e = rompi(f);
      if (e) throw e;
      sw.carica("extension/" + f);
    }
  };
  let errore = null;
  try { sw.carica("extension/bg.js"); } catch (e) { errore = e; }
  return { sw, disco, errore };
}
const avvii = async (disco) => { await giri(30); return (disco.local["errori.v1"] || []).filter((x) => x.tipo === "avvio"); };

{
  const { sw, disco, errore } = avvia();
  check(!errore, `bg.js si carica fino in fondo (${errore ? errore.message : "senza errori"})`);
  // (e ogni modulo c'è davvero: un suo nome, per ognuno)
  const nomi = ["PresaWs", "fuoriApri", "regStato", "aggiorna", "cassaTogli", "PonteCripto", "PsaArchivio", "ponteAvvia", "ponteImmCopieCambia", "appChiavi", "stmAssicura", "staCambio", "ANN", "etichettaMisura", "ricInFila"];
  const mancano = nomi.filter((n) => sw.ev(`typeof ${n}`) === "undefined");
  check(mancano.length === 0, `i moduli ci sono tutti (${mancano.length ? "mancano: " + mancano.join(", ") : nomi.length + " nomi"})`);
  const v = await avvii(disco);
  check(v.length === 0, `nessun modulo che non parte: nessun errore «avvio» (${v.map((x) => `${x.dati.modulo}: ${x.dati.perche}`).join(" | ") || "nessuno"})`);
  // un aggiornamento andato male (aggNo, aggiorna.js): la pausa di sei ore E il perché, nel registro degli errori
  await sw.ev(`aggNo("3.99.0", "Aggiornamento non riuscito: la cartella è in uso")`);
  await giri(30);
  const a = (disco.local["errori.v1"] || []).filter((x) => x.tipo === "aggiornamento");
  check(a.length === 1 && a[0].dati.v === "3.99.0" && /cartella è in uso/.test(a[0].dati.perche) && disco.local.aggiornaPausa?.v === "3.99.0",
    `un aggiornamento non riuscito lascia il perché nel registro («aggiornamento», ${JSON.stringify(a.map((x) => x.dati))}) e la pausa`);
}
{
  const { disco, errore } = avvia((f) => (f === "aggiorna.js" ? new SyntaxError("Unexpected token '}'") : null));
  const v = await avvii(disco);
  check(!errore && v.length === 1 && v[0].dati.modulo === "aggiorna.js" && /Unexpected token/.test(v[0].dati.perche),
    `aggiorna.js che non si carica: il resto parte, e il registro lo dice («avvio», ${JSON.stringify(v.map((x) => x.dati))})`);
}
{
  // il primo, prima che il registro degli errori sia pronto: si scrive appena lo è
  const { disco, errore } = avvia((f) => (f === "sola-lettura.js" ? new Error("non trovato") : null));
  const v = await avvii(disco);
  check(!errore && v.length === 1 && v[0].dati.modulo === "sola-lettura.js", `anche il primo (sola-lettura.js), prima che segnaErrore sia pronto (${JSON.stringify(v.map((x) => x.dati))})`);
}

console.log(fail ? `\nSW-AVVIO: ${fail} CHECK FALLITI\n` : "\nSW-AVVIO: TUTTO OK\n");
process.exit(fail ? 1 : 0);
