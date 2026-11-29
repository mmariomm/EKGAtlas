#!/usr/bin/env node
/*
 * Un paziente nuovo parte con il quesito VUOTO. Il difetto: il medico ordina per A con
 * «sospetta dissezione aortica», apre B (un altro episodio, nessuno stato suo) e la casella
 * mostra già quel testo (store "lastQ"); se il triage di B non ha quesito il motore lo
 * scrive nelle richieste di B. Ora: nessuno stato (o scaduto) → casella vuota, e il
 * controllo «Scrivi il quesito diagnostico…» ferma l'ordine; lo stesso episodio tiene
 * quello che il medico ha scritto lì (s.q). Senza browser: restoreUi e computeProblems
 * VERI (src/core/42-panel-classe.js, 44-panel-ordine.js). (npm run test:nodo)
 */
import { leggi } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };

function metodo(file, testa) {
  const src = leggi(file);
  const da = src.indexOf(testa);
  const a = src.indexOf("\n    }\n", da) + 6;
  if (da < 0 || a < da) throw new Error(`${testa.trim()} non trovata in ${file}`);
  return src.slice(da, a);
}
const restore = metodo("src/core/42-panel-classe.js", "    restoreUi() {");
const problemi = metodo("src/core/44-panel-ordine.js", "    computeProblems() {");

function pannello(ep, tab) {
  const mem = new Map([["lastQ", "sospetta dissezione aortica"]]);
  const appoggi = {
    store: { get: (k, f) => (mem.has(k) ? mem.get(k) : f), set: (k, v) => { mem.set(k, v); return true; } },
    tabStore: { get: (k, f) => (tab.has(k) ? tab.get(k) : f), set: (k, v) => { tab.set(k, v); return true; } },
    RADIO_SET: ["RX"], displayLabel: (r, c) => `${r}:${c}`, param: () => "", fullCatalog: () => ({}),
    location: { href: "" }, document: {},
  };
  const P = new Function(...Object.keys(appoggi), "return class {\n" + restore + problemi + "\n};")(...Object.values(appoggi));
  const p = new P();
  Object.assign(p, {
    episodeId: ep, pageType: "patient", entry: { labUrl: "l", radioUrl: "r" }, selected: new Map(), pkgDa: new Set(),
    uiKey() { return this.episodeId ? `ui.${this.episodeId}` : null; }, defaultView: () => "esiti",
    key: (r, c) => `${r}:${c}`, pacchettoDi: () => null,
  });
  return p;
}

console.log("\nrestoreUi: il quesito di un altro paziente non si ripropone");
check(restore.includes("restoreUi") && problemi.includes("Scrivi il quesito diagnostico prima di creare la richiesta."), "in 42/44: restoreUi e computeProblems");
const tab = new Map();
{
  const p = pannello("EP-B", tab);
  p.restoreUi();
  check(p._q === "" && !p.quesitoMio, `episodio nuovo, nessuno stato: casella vuota (got «${p._q}»)`);
  p.selected.set("LAB:1", { res: "LAB", code: 1 });
  const pr = p.computeProblems();
  check(pr.go.includes("Scrivi il quesito diagnostico prima di creare la richiesta."), "e l'ordine con un esame si ferma: «Scrivi il quesito diagnostico…»");
}
{
  tab.set("ui.EP-C", { q: "", sel: [], ts: Date.now() });
  const p = pannello("EP-C", tab);
  p.restoreUi();
  check(p._q === "", `stato suo senza quesito: vuota, niente «lastQ» (got «${p._q}»)`);
  tab.set("ui.EP-D", { q: "vecchio", sel: [], ts: Date.now() - 7 * 3600e3 });
  const d = pannello("EP-D", tab);
  d.restoreUi();
  check(d._q === "", `stato scaduto: vuota (got «${d._q}»)`);
}
{
  tab.set("ui.EP-A", { q: "dolore toracico", qMio: true, sel: [], ts: Date.now() });
  const p = pannello("EP-A", tab);
  p.restoreUi();
  check(p._q === "dolore toracico" && p.quesitoMio, "lo stesso episodio: resta quello che il medico ha scritto lì");
}

console.log(`\n${ko ? "QUESITO-NUOVO: " + ko + " NON VANNO" : "QUESITO-NUOVO: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
