#!/usr/bin/env node
/*
 * L'aggiornamento da sé (extension/aggiorna.js, aggOccupato) e il telefono:
 * con una scheda del gestionale aperta lo scambio la lascia col pannello
 * vecchio, e i comandi del telefono rispondono «Ricarica la pagina» finché
 * qualcuno non la ricarica al PC. Allora si scambia solo se:
 *   - nessuna scheda del gestionale è aperta; o
 *   - il medico è al PC: un suo tasto o clic nel gestionale negli ultimi 2
 *     minuti («psassist:tocco.v1», il segno che c'è già: 05-utili.js); o
 *   - il telefono non si usa da almeno 2 ore (il gestionale lasciato aperto la
 *     notte, nessuno al PC: si aggiorna lo stesso, mai rimandato per sempre).
 *   node test/nodo/aggiorna-presente.mjs
 */
import vm from "node:vm";
import { discoNuovo, swNuovo } from "./chrome-finto.mjs";

let fail = 0;
const check = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
console.log("\naggiorna: col gestionale aperto, solo col medico al PC o col telefono fermo da 2 ore");

const SA4 = "https://gestionale.finto";
const MIN = 60e3;
// le schede del gestionale: ognuna con la sua memoria (sessionStorage) e quella dell'origine (localStorage, in comune)
const origine = new Map();
const schede = [];
const memoria = (m) => ({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
  key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } });
const chromeFinto = () => ({
  runtime: { id: "io", getManifest: () => ({ version: "3.92.0", content_scripts: [{ matches: [SA4 + "/*"], exclude_matches: [] }] }),
    getURL: (x) => "chrome-extension://io/" + x, onInstalled: { addListener() {} }, onStartup: { addListener() {} } },
  tabs: { query: async () => schede.map((s) => ({ id: s.id, url: SA4 + "/sa4pso/pagina.do", status: "complete" })), get: async (id) => ({ id, status: "complete" }) },
  scripting: {
    // come Chrome: la funzione serializzata, nella pagina, con le sole cose della pagina
    executeScript: async ({ target, func, args }) => {
      const s = schede.find((x) => x.id === target.tabId);
      const pagina = vm.createContext({ localStorage: memoria(origine), sessionStorage: memoria(s.sessione), JSON,
        document: { getElementById: () => null, querySelectorAll: () => [] } });
      return [{ frameId: 0, result: vm.runInContext(`(${func.toString()})(...${JSON.stringify(args)})`, pagina) }];
    },
  },
});
const sw = swNuovo(discoNuovo(), {
  chrome: chromeFinto,
  globali: () => ({ performance, fetch: async () => ({ ok: false }), AbortSignal, caches: { open: async () => ({ match: async () => null }), delete: async () => true } }),
});
sw.codice(`var SA4 = ${JSON.stringify(SA4)};
  var ordLeggi = async () => [], motoreDiScheda = () => false, inFilaOrd = (f) => f(), ospite = async () => ({ ok: false }), corto = (s) => String(s), b64 = () => "";
  var ponteValoriTutti = async () => ({}), ponteCartelleTutte = async () => ({}), ponteTerapieTutte = async () => ({}), ponteAccetteTutte = async () => ({});
  var pt = { coppia: { id: "c" }, inVolo: new Set(), sessione: null, attesa: null, fine: null };`, "dintorni");
sw.carica("extension/aggiorna.js");
const occupato = () => sw.ev("aggOccupato()");
const telefono = (finitaDa) => sw.ev(`pt.fine = ${finitaDa == null ? "null" : `{ perche: "inattivo", testo: "", ts: Date.now() - ${finitaDa} }`}`);
const tocco = (da) => { if (da == null) origine.delete("psassist:tocco.v1"); else origine.set("psassist:tocco.v1", String(Date.now() - da)); };

telefono(15 * MIN);
check(await occupato() === "", "nessuna scheda del gestionale aperta, il telefono usato 15 minuti fa: si aggiorna");
schede.push({ id: 7, sessione: new Map() });
tocco(null);
const lontano = await occupato();
check(lontano !== "" && /PC/.test(lontano), `il gestionale aperto, nessuno al PC, il telefono usato 15 minuti fa: si aspetta («${lontano}»)`);
tocco(5 * MIN);
check(await occupato() !== "", "…anche con l'ultimo clic al PC di 5 minuti fa");
tocco(30e3);
check(await occupato() === "", "un clic al PC 30 secondi fa (il medico è lì, e vede la ricarica): si aggiorna");
tocco(null);
telefono(2 * 60 * MIN + MIN);
check(await occupato() === "", "il gestionale aperto tutta la notte, il telefono fermo da più di 2 ore: si aggiorna (mai rimandato per sempre)");
telefono(null);
check(await occupato() === "", "il gestionale aperto, il telefono mai usato dall'avvio: si aggiorna");
sw.ev("pt.coppia = null");
telefono(15 * MIN);
check(await occupato() === "", "un PC senza iPhone associato: si aggiorna");
sw.ev(`pt.coppia = { id: "c" }`);
// il resto resta com'era: una sessione aperta, o finita da meno di 10 minuti, ferma anche col medico al PC
tocco(10e3);
telefono(5 * MIN);
check(await occupato() === "Dopo il comando dall'iPhone in corso", "la sessione col telefono finita da 5 minuti: ferma lo stesso, anche col medico al PC");

console.log(fail ? `\nAGGIORNA-PRESENTE: ${fail} CHECK FALLITI\n` : "\nAGGIORNA-PRESENTE: TUTTO OK\n");
process.exit(fail ? 1 : 0);
