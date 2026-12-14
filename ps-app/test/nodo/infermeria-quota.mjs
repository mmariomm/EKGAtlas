#!/usr/bin/env node
/*
 * (Fix 3.99.3) storage.session della Stampa Infermeria: una quota sola (10 MB, come Chrome) per quello che la Tabella
 * esami tiene (infermeria-sw.js: infCache e i referti salvati) e per lo stato della stazione (stazione-sw.js:
 * stazione.stato, stazione.ultimo, la mappa, i numeri degli spostamenti). Il service worker VERO della build (stazione-sw.js
 * coi file che carica prima, infermeria-sw.js) su un chrome.storage.session finto che fa rispettare la quota come Chrome:
 * una set che la passerebbe è rifiutata tutta («quota bytes exceeded»), e niente si scrive.
 *  - la Tabella ha un tetto in byte ben sotto la quota: piena di episodi e referti grossi, non passa mai 4,5 MB, e i più
 *    vecchi se ne vanno per primi — fatto PRIMA di scrivere, non dopo;
 *  - la memoria piena per altro (una set rifiutata): la Tabella fa posto (togliendo il suo) e riprova una volta;
 *  - lo stato della stazione non si perde in silenzio: rifiutato, toglie quello che la Tabella tiene e riprova; se
 *    nemmeno così, lo dice (staSessRotte, console) e chi ha chiamato lo sa.
 * (npm run test:nodo)
 */
import { webcrypto } from "node:crypto";
import { discoNuovo, swNuovo, giri, leggi } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const QUOTA = 10485760;   // chrome.storage.session.QUOTA_BYTES
const ORA = 1_760_000_000_000;
const peso = (o) => Object.entries(o).reduce((n, [k, v]) => n + k.length + JSON.stringify(v).length, 0);
const pesoInf = (o) => peso(Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith("inf."))));

const BG = leggi("extension/bg.js");
const OSPITE_SRC = BG.slice(BG.indexOf("const OSPITE = "), BG.indexOf("// Le copie dell'etichetta anagrafica"));

function stazione() {
  const T = { ora: ORA, disco: discoNuovo(), errori: [], rifiutate: 0 };
  class DataFinta extends Date { static now() { return T.ora; } }
  class PresaFinta { constructor() { this.readyState = 3; } send() {} close() {} addEventListener() {} }
  const ev = { addListener() {} };
  const sw = swNuovo(T.disco, {
    chrome: () => ({
      runtime: { id: "abc", onMessage: ev, onStartup: ev, onInstalled: ev, getURL: (p) => "chrome-extension://abc/" + p, getManifest: () => ({ version: "3.99.3" }),
        getContexts: async () => [], getPlatformInfo: async () => ({}), sendNativeMessage: async () => ({ ok: true }) },
      tabs: { query: async () => [], sendMessage: async () => null, create: async () => ({}), get: async () => null, onRemoved: ev, onUpdated: ev },
      alarms: { create: async () => {}, get: async () => null, clear: async () => true, onAlarm: ev },
      action: { onClicked: ev, setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
      management: { uninstallSelf: async () => {} },
    }),
    globali: () => ({
      WebSocket: PresaFinta, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, setInterval: () => 0, clearInterval: () => {},
      self: { PSA_SOLO_STAZIONE: true, PSA_SOLA_LETTURA: true, PSA_INFERMERIA: true }, Date: DataFinta,
      fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }), AbortSignal,
      PSA_CASSA: new Map(), PONTE_HOST_FISSO: "", indexedDB: undefined, corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n),
      stampaPdf: async () => ({ ok: true }), ruotaDi: () => 0, altaDi: () => "", fuoriRipiego: () => false, psaGestionale: async () => false,
      ponteIndirizzo: async () => "", pt: { coppia: null }, ponteCaricato: Promise.resolve(), ponteVia: async () => {},
      disPagine: async () => 0, caches: { keys: async () => [], delete: async () => true },
      console: { ...console, error: (...a) => T.errori.push(a.map(String).join(" ")) },
    }),
  });
  // la quota, come Chrome: una set che la passerebbe è rifiutata tutta, e non scrive niente
  const area = sw.ev("chrome.storage.session"), set0 = area.set;
  area.set = async (o) => {
    const dopo = { ...T.disco.session, ...JSON.parse(JSON.stringify(o)) };
    if (peso(dopo) > QUOTA) { T.rifiutate++; throw new Error("Session storage quota bytes exceeded. Values were not stored."); }
    return set0(o);
  };
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "stazione-sw.js"]) sw.carica("extension/" + f);
  sw.codice(OSPITE_SRC, "bg.js (ospite)");
  sw.carica("extension/infermeria-sw.js");
  T.sw = sw;
  T.dati = (m) => sw.ev("infDati")(m);
  return T;
}
const A = "aaaaaaaaaaaaaaaaaaaaaaaa";
const valori = (n) => ({ s: {}, t: { "psassist:ris.x": "v".repeat(n) } });
const pdf = (n) => "JVBERi" + "A".repeat(n);

console.log("\n1. la Tabella non passa mai il suo tetto: piena di episodi e di referti grossi");
{
  const T = stazione();
  await giri(40);
  await T.sw.ev(`chrome.storage.session.set({ "stazione.stato": { qui: null, nome: "Infermeria" }, "stazione.ultimo": "n" })`);
  const esiti = [];
  let massimo = 0;
  for (let i = 0; i < 30; i++) {
    T.ora += 1000;
    esiti.push(await T.dati({ t: "infCache", cosa: "scrivi", op: A, ep: "E" + i, kv: valori(900e3) }));
    T.ora += 1000;
    esiti.push(await T.dati({ t: "cacheRef", op: A, id: "R" + i, ep: "E" + i, data: pdf(2.9e6), size: 1 }));
    massimo = Math.max(massimo, pesoInf(T.disco.session));
  }
  check(esiti.every((r) => r && r.ok), "60 scritture grosse (30 episodi da 0,9 MB, 30 referti da 2,9 MB): tutte riuscite");
  check(T.rifiutate === 0, "e Chrome non ne ha mai rifiutata una: il posto si fa PRIMA di scrivere");
  check(massimo <= 4.5e6 + 2000, `la Tabella non ha mai passato 4,5 MB (al più ${(massimo / 1e6).toFixed(2)} MB), su una quota di 10`);
  const k = Object.keys(T.disco.session);
  check(k.includes(`inf.cache:${A}:E29`) && k.includes(`inf.ref:${A}:R29`) && !k.includes(`inf.cache:${A}:E0`) && !k.includes(`inf.ref:${A}:R0`), "i più vecchi se ne vanno per primi: l'ultimo episodio e l'ultimo referto ci sono, i primi no");
  const ind = T.disco.session["inf.ref.indice"], indC = T.disco.session["inf.cache.indice"];
  check(Object.keys(ind).every((x) => x in T.disco.session) && Object.keys(T.disco.session).filter((x) => x.startsWith("inf.ref:")).every((x) => x in ind)
    && Object.keys(indC).every((x) => x in T.disco.session), "gli indici dicono esattamente quello che c'è (nessuna voce fuori indice)");
  // lo stato della stazione, grosso anche lui, entra sempre
  await T.sw.ev(`staSess({ "stazione.mappa": { m: { pazienti: [] }, ts: 1, coda: [], rifiuti: [], via: "", zavorra: "${"z".repeat(4e6)}" } })`);
  check(T.disco.session["stazione.mappa"] && T.disco.session["stazione.mappa"].zavorra.length === 4e6, "con la Tabella piena, 4 MB di stato della stazione entrano lo stesso");
  const g = await T.dati({ t: "getRef", op: A, id: "R29", ep: "E29" });
  check(g.ok && g.data.length === 2.9e6 + 6, "e il referto più nuovo si rilegge intero");
  // un referto più grosso del suo tetto (3 MB): rifiutato, niente scritto
  const grosso = await T.dati({ t: "cacheRef", op: A, id: "RG", ep: "E1", data: pdf(3.1e6), size: 1 });
  check(!grosso.ok && /troppo grande/.test(grosso.why) && !(`inf.ref:${A}:RG` in T.disco.session), "un PDF oltre 3 MB: non si tiene (si rilegge dal gestionale)");
}

console.log("\n2. la memoria piena per altro: la Tabella fa posto col suo, e riprova una volta");
{
  const T = stazione();
  await giri(40);
  for (let i = 0; i < 3; i++) { T.ora += 1000; await T.dati({ t: "infCache", cosa: "scrivi", op: A, ep: "V" + i, kv: valori(400e3) }); }
  // qualcos'altro (lo stato della stazione, grosso) riempie quasi tutto
  // (abbastanza che la voce nuova non entri nemmeno dopo il tetto della Tabella — che tiene V2 —, ma entri senza)
  T.disco.session["stazione.mappa"] = { zavorra: "z".repeat(QUOTA - 1.05e6) };
  T.ora += 1000;
  const r = await T.dati({ t: "infCache", cosa: "scrivi", op: A, ep: "NUOVO", kv: valori(800e3) });
  check(r.ok && T.rifiutate === 1, "la prima set rifiutata da Chrome, la seconda riuscita");
  check(`inf.cache:${A}:NUOVO` in T.disco.session && !Object.keys(T.disco.session).some((k) => /:V\d$/.test(k)) && T.disco.session["stazione.mappa"],
    "per far posto sono andati via i vecchi della Tabella — mai lo stato della stazione");
  check(JSON.stringify(Object.keys(T.disco.session["inf.cache.indice"])) === JSON.stringify([`inf.cache:${A}:NUOVO`]), "l'indice dice solo la voce nuova");
}

console.log("\n3. lo stato della stazione: mai perso in silenzio");
{
  const T = stazione();
  await giri(40);
  // la Tabella di prima (3.99.3 com'era: senza tetto in tutto) ha lasciato storage.session pieno — anche voci fuori indice
  delete T.disco.session["stazione.stato"];
  T.sw.ev(`stzScritto = ""`);   // (com'è dopo un riavvio del service worker: lo stato da riscrivere)
  for (let i = 0; i < 8; i++) T.disco.session[`inf.ref:${A}:VECCHIO${i}`] = { data: "JVBERi" + "A".repeat(1.1e6), ts: ORA, size: 1, ep: "E" };
  const resto = QUOTA - 50 - peso(T.disco.session) - peso({ [`inf.ref:${A}:VECCHIO8`]: { data: "", ts: ORA, size: 1, ep: "E" } });
  T.disco.session[`inf.ref:${A}:VECCHIO8`] = { data: "A".repeat(resto), ts: ORA, size: 1, ep: "E" };
  check(peso(T.disco.session) > QUOTA - 100, `storage.session pieno (${peso(T.disco.session)} byte su ${QUOTA}), voci della Tabella fuori indice comprese`);
  T.rifiutate = 0;
  const s = await T.sw.ev("stzScriviStato()");
  check(s && T.disco.session["stazione.stato"] && T.disco.session["stazione.stato"].nome === "Infermeria", "stazione.stato si scrive lo stesso (quello che la pagina della stazione mostra)");
  check(T.rifiutate >= 1 && !Object.keys(T.disco.session).some((k) => k.startsWith("inf.ref:")), "rifiutato una volta da Chrome: via quello che la Tabella teneva, poi scritto");
  await T.sw.ev(`staSess({ "stazione.ultimo": "N-del-saluto" })`);
  check(T.disco.session["stazione.ultimo"] === "N-del-saluto" && !T.sw.ev("staSessRotte").length && !T.errori.length, "stazione.ultimo pure; niente da dire");
  // la memoria piena per altro (niente della Tabella da togliere): lo si dice, e chi chiama lo sa
  T.disco.session["altro"] = "q".repeat(QUOTA - peso(T.disco.session) - 100);
  let errore = null;
  try { await T.sw.ev(`staSess({ "stazione.ultimo": "${"u".repeat(500)}" })`); } catch (e) { errore = e; }
  const rotte = T.sw.ev("staSessRotte");
  check(errore && /quota/.test(errore.message) && rotte.length === 1 && rotte[0].cosa === "stazione.ultimo" && T.errori.some((x) => /lo stato della stazione non si scrive \(stazione\.ultimo\)/.test(x)),
    `nemmeno così: l'errore a chi chiama, e detto (console e staSessRotte: «${rotte[0] && rotte[0].perche}»)`);
  // la mappa (stzMappaScrivi) che non entra: non rompe la stazione, ma è detto
  await T.sw.ev(`(async () => { stzMappa.m = { cols: 1, rows: 1, mappe: [], pazienti: [] }; stzMappa.ts = Date.now(); await stzMappaScrivi(); })()`);
  check(T.sw.ev("staSessRotte").some((x) => x.cosa === "stazione.mappa"), "la mappa che non entra: detta anche lei, mai in silenzio");
}

console.log("\n4. nel sorgente: ogni scrittura dello stato della stazione passa da staSess");
{
  const S = leggi("extension/stazione-sw.js");
  const dirette = [...S.matchAll(/chrome\.storage\.session\.set\(\{ \[([^\]]+)\]/g)].map((m) => m[1]);
  check(!dirette.length, `nessuna chrome.storage.session.set diretta in stazione-sw.js (${dirette.join(", ") || "nessuna"})`);
}

await giri(5);
console.log(`\ninfermeria-quota: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
