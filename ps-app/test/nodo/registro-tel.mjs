#!/usr/bin/env node
/*
 * Dispositivi: il telefono riconosce il SUO PC nel registro dall'impronta della stanza (`tel`).
 * Il difetto (3.90.1, visto dal medico): dopo il rinnovo della chiave il PC lavora nella stanza che nasce
 * dalla chiave nuova, e il telefono — trovato il PC lì — dimentica quella del QR; ma l'annuncio portava
 * ancora l'impronta della stanza del QR. Il telefono non si riconosceva, e mostrava lo stesso PC una
 * seconda volta fra gli «Altri PC», «Associato a un altro telefono».
 *
 * Qui, senza browser: il registro-sw.js VERO e il ponte-sw.js VERO in una vm (chrome-finto.mjs), e le
 * due funzioni VERE del telefono (public/ponte/app.js: impronta, impronteDi) lette dal file.
 * (npm run test:nodo)
 */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { discoNuovo, swNuovo } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

const QR = "a".repeat(32), NUOVA = "b".repeat(32), IN_ATTESA = "c".repeat(32);
const b64u = (b) => Buffer.from(b).toString("base64url");

// ---- il telefono: le due funzioni vere, lette da app.js
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
const da = APP.indexOf("  async function impronta(etichetta, s) {"), a = APP.indexOf("  async function caricaRegistro() {");
if (da < 0 || a < da) throw new Error("impronta/impronteDi non trovate in public/ponte/app.js");
const stanzaDi = { kOra: NUOVA, kAttesa: IN_ATTESA };   // (la stanza che nasce da ogni chiave)
const P = { b64u, chiaviCoppia: async (k) => { if (!(k in stanzaDi)) throw new Error("chiave sconosciuta"); return { stanza: stanzaDi[k] }; } };
const tel = new Function("P", "crypto", "TextEncoder", APP.slice(da, a) + "\n return { impronta, impronteDi };")(P, webcrypto, TextEncoder);

// ---- il PC: registro-sw.js vero (l'annuncio), con la stanza della chiave che dice `stanzaChiave`
function pcRegistro(coppia, stanzaChiave) {
  const disco = discoNuovo();
  if (coppia) disco.local["ponte.coppia"] = coppia;
  const sw = swNuovo(disco, {
    chrome: () => ({ runtime: { id: "abc", getManifest: () => ({ version: "3.90.2" }), onInstalled: { addListener() {} }, onStartup: { addListener() {} }, onMessage: { addListener() {} } } }),
    globali: () => ({ crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, self: {}, fetch: async () => { throw new Error("niente rete in questa prova"); } }),
  });
  sw.carica("extension/ponte-cripto.js");
  sw.carica("extension/archivio.js");   // (le stazioni di stampa: PsaArchivio.stazioni)
  if (stanzaChiave !== undefined) sw.codice(`globalThis.__chiesta = []; async function ponteStanzaDellaChiave(id) { __chiesta.push(id); return ${JSON.stringify(stanzaChiave)}; }`);
  sw.carica("extension/registro-sw.js");
  return sw;
}

console.log("\nregistro-sw.js: l'impronta `tel` dell'annuncio");
{
  const coppia = { id: "c1", usata: true, stanza: QR };
  let sw = pcRegistro(coppia, NUOVA);
  let r = await sw.ev("annAnnuncio()");
  check(r.a.tel === await tel.impronta("tel", NUOVA), "chiave rinnovata: l'impronta è della stanza della chiave di adesso, non di quella del QR");
  check(JSON.stringify(sw.ev("__chiesta")) === '["c1"]', "…chiesta al ponte per QUESTA coppia (il suo id)");
  check(!JSON.stringify(r.a).includes(NUOVA) && !JSON.stringify(r.a).includes(QR), "…e il numero della stanza non c'è, né l'una né l'altra");

  sw = pcRegistro(coppia, "");
  r = await sw.ev("annAnnuncio()");
  check(r.a.tel === await tel.impronta("tel", QR), "il ponte non sa la stanza della chiave: quella del QR, come prima");

  sw = pcRegistro(coppia, undefined);
  r = await sw.ev("annAnnuncio()");
  check(r.a.tel === await tel.impronta("tel", QR), "senza il ponte (ponteStanzaDellaChiave non c'è): quella del QR, come prima");

  sw = pcRegistro({ id: "c1", usata: false, stanza: QR }, NUOVA);
  r = await sw.ev("annAnnuncio()");
  check(!("tel" in r.a) && sw.ev("__chiesta").length === 0, "un QR ancora sullo schermo (nessun telefono entrato): nessuna impronta, e niente chiesto");

  sw = pcRegistro(null, NUOVA);
  r = await sw.ev("annAnnuncio()");
  check(!("tel" in r.a), "nessuna associazione: nessuna impronta");
}

console.log("\nponte-sw.js: ponteStanzaDellaChiave (la funzione vera)");
{
  class PresaFinta { constructor() { this.readyState = 3; } send() {} close() {} addEventListener() {} }
  const sw = swNuovo(discoNuovo(), {
    chrome: () => ({
      runtime: { id: "abc", onMessage: { addListener() {} }, onStartup: { addListener() {} }, onInstalled: { addListener() {} }, getURL: (p) => "chrome-extension://abc/" + p,
        getManifest: () => ({ version: "3.90.2" }), getContexts: async () => [] },
      tabs: { query: async () => [], sendMessage: async () => null, create: async () => ({}), update: async () => ({}), get: async () => null, remove: async () => {},
        onRemoved: { addListener() {} }, onUpdated: { addListener() {} } },
      windows: { getLastFocused: async () => null },
      alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: { addListener() {} } },
    }),
    globali: () => ({
      WebSocket: PresaFinta, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, self: {}, setInterval: () => 0, clearInterval: () => {},
      PSA_CASSA: new Map(), PONTE_HOST_FISSO: "",
      ordLeggi: async () => [], sulGestionale: () => false, leggibileOrd: () => true,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), KEY: (id) => "ref:" + id, REF_TTL: 6e5, stampaScelte: async () => ({ attiva: true }),
      ospite: async () => ({ ok: true }), stampaPdf: async () => ({ ok: true, esito: "stampato" }), ruotaDi: () => 0, altaDi: () => "", STAMPA_PDF_MAX: 15e6,
    }),
  });
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "ponte-sw.js"]) sw.carica("extension/" + f);
  check(await sw.ev("ponteStanzaDellaChiave('c1')") === "", "nessuna associazione: «»");
  sw.ev(`pt.coppia = { id: "c1", gen: 1, stanza: "${QR}" }; pt.chiavi = { stanza: "${NUOVA}" }; pt.chiaviDi = "c1.1";`);
  check(await sw.ev("ponteStanzaDellaChiave('c1')") === NUOVA, "le chiavi in memoria sono di quella coppia: la stanza che nasce dalla chiave di adesso");
  check(await sw.ev("ponteStanzaDellaChiave('c2')") === "", "chiesta per un'altra coppia: «»");
  check(await sw.ev("ponteStanzaDellaChiave('')") === "" && await sw.ev("ponteStanzaDellaChiave()") === "", "senza id: «»");
  sw.ev(`pt.chiaviDi = "c0.3";`);
  check(await sw.ev("ponteStanzaDellaChiave('c1')") === "", "le chiavi in memoria sono ancora di un'altra coppia: «» (mai la stanza di un'altra)");
  sw.ev(`pt.chiaviDi = "c1.1"; pt.chiavi = { stanza: "non-una-stanza" };`);
  check(await sw.ev("ponteStanzaDellaChiave('c1')") === "", "una stanza malformata: «»");
}

console.log("\npublic/ponte/app.js: il telefono riconosce il suo PC");
{
  // dopo il rinnovo: trovato il PC nella stanza nuova, il telefono ha dimenticato quella del QR
  const dopo = { stanza: NUOVA, k: "kOra" };
  const annuncio = (await pcRegistro({ id: "c1", usata: true, stanza: QR }, NUOVA).ev("annAnnuncio()")).a.tel;
  check((await tel.impronteDi(dopo)).includes(annuncio), "dopo il rinnovo: l'annuncio del PC è una delle impronte del telefono (un PC, non due)");
  const prima = (await pcRegistro({ id: "c1", usata: true, stanza: QR }, "").ev("annAnnuncio()")).a.tel;
  check(!(await tel.impronteDi(dopo)).includes(prima), "…con l'impronta della stanza del QR (l'annuncio di prima) non si riconosceva: era il difetto");
  // rinnovo in corso: il PC ha già la chiave nuova, il telefono la tiene ancora come «prossima»
  const inCorso = { stanza: QR, k: "kOra", prossima: "kAttesa" };
  const annAttesa = (await pcRegistro({ id: "c1", usata: true, stanza: QR }, IN_ATTESA).ev("annAnnuncio()")).a.tel;
  check((await tel.impronteDi(inCorso)).includes(annAttesa), "rinnovo in corso: anche la stanza della chiave che aspetta è fra le impronte");
  check((await tel.impronteDi({ stanza: QR, k: "kOra", prossima: "rotta" })).length === 2, "una chiave «prossima» che non si legge non toglie le altre impronte");
  check((await tel.impronteDi({ stanza: QR, k: "kOra" })).length === 2, "senza rinnovo in corso: la stanza salvata e quella della chiave");
}

console.log(`\n${ko ? "✗" : "✓"} registro-tel: ${ok} giuste, ${ko} sbagliate`);
process.exit(ko ? 1 : 0);
