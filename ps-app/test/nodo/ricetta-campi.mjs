#!/usr/bin/env node
/*
 * Ricetta SISS: la posologia e le note imparate non vanno nella ricetta senza che il medico le
 * veda. Il difetto: un campo scritto una volta per A (formcontrolname «note») finiva nella riga
 * del SISS di B, visibile solo nel tooltip del chip; e un campo svuotato tornava quello di prima.
 * Ora: ogni campo imparato è sulla riga del farmaco, in parole, col suo ✕; si manda solo quello
 * che si vede; ✕ (ricettaDimentica) o il campo svuotato nel SISS (visti) lo fa dimenticare.
 * Senza browser: viewRicetta e ricPrepara VERE (src/core/51-panel-schede.js) e ricetta-sw.js
 * su un chrome.storage finto. (npm run test:nodo)
 */
import { discoNuovo, swNuovo, leggi } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };

const AIC = "012345678", NOTA = "1 bustina ogni 12 ore";

// ---- il pannello: la riga del farmaco
const SRC = leggi("src/core/51-panel-schede.js");
const metodo = (testa) => {
  const da = SRC.indexOf(testa), a = SRC.indexOf("\n    }\n", da) + 6;
  return da < 0 || a < da ? "" : SRC.slice(da, a);
};
const corpo = ["    ricTipoDi(codice)", "    ricCampoNome(k) {", "    viewRicetta() {", "    async ricPrepara() {"].map((t) => {
  if (t.startsWith("    ricTipoDi")) { const da = SRC.indexOf(t); return SRC.slice(da, SRC.indexOf("\n", da) + 1); }
  return metodo(t);
}).join("");
const chiesti = [];
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const Pannello = new Function("esc", "nomeInPagina", "ask", "now", "return class {\n" + corpo + "\n};")(esc, () => "ROSSI MARIO", async (m) => { chiesti.push(m); return { ok: true }; }, () => "");
const p = Object.assign(new Pannello(), {
  ricDiagnosi: () => "", ricQui: () => null, ricAttiva: () => false, ricCf: () => "RSSMRA80A01F205X", ricConVisite: () => false,
  ricQuesito: () => "", ricNuovoId: () => "ric-1", ricChiedi: async (m) => { chiesti.push(m); return { ok: true }; }, epDiQuesta: () => "EP-B", log() {}, ricPref: [],
  ric: { voci: [{ codice: AIC, descr: "AUGMENTIN*12CPR", tipo: "farmaco", qta: 3, ns: false, cerca: "AUGMENTIN", campi: { note: NOTA } }], q: "", quesito: "" },
});
console.log("\nRicetta SISS: i campi imparati si vedono sulla riga, e solo quelli vanno");
check(corpo.includes("viewRicetta()") && corpo.includes("ricPrepara()"), "in 51-panel-schede.js: viewRicetta e ricPrepara");
{
  const html = p.viewRicetta();
  const riga = (/<div class="ricv[^"]*" data-ricriga="012345678">([\s\S]*?)\n        <\/div>/.exec(html) || [])[1] || "";
  check(/class="riccampo"[^>]*><span class="riccampot">Nota: 1 bustina ogni 12 ore<\/span><button[^>]*data-riccampo="0"[^>]*data-k="note"/.test(riga),
    `la riga del farmaco mostra «Nota: ${NOTA}» col suo ✕ (data-riccampo)`);
  p.ric.voci[0].campi = { note: NOTA, posology: "1 cp x 2" };
  delete p.ric.voci[0].campi.posology;   // (come fa il ✕: via dalla voce)
  await p.ricPrepara();
  const job = chiesti.find((m) => m.t === "ricettaNuova")?.job;
  check(job && JSON.stringify(job.voci[0].campi) === JSON.stringify({ note: NOTA }), "a «Prepara» va solo il campo che la riga mostra");
}

// ---- il service worker: ✕ e il campo svuotato nel SISS non si ricordano più
const GEST = "https://gestionale.finto/psweb/x", SISS = "https://operatorisiss.servizirl.it/prescrittivoRegionale/pages/editing";
function sw() {
  const disco = discoNuovo();
  disco.local["ricetta.preferiti.v1"] = [{ codice: AIC, descr: "AUGMENTIN*12CPR", tipo: "farmaco", qta: 3, ns: false, campi: { note: NOTA, posology: "1 cp x 2" }, n: 2, ts: 1 }];
  const ev = { addListener() {} };
  const s = swNuovo(disco, {
    chrome: () => ({ tabs: { onUpdated: ev, onRemoved: ev, query: async () => [] }, runtime: { onMessage: ev }, webRequest: { onBeforeRequest: ev } }),
    globali: () => ({ URL, sulGestionale: (u) => String(u || "").startsWith("https://gestionale.finto/"), allaScheda: async () => null, segnaErrore() {} }),
  }).carica("extension/ricetta-sw.js");
  const manda = (msg, url) => new Promise((res) => { const r = s.ev("ricMessaggio")(msg, { tab: { id: 7 }, url }, res); if (r !== true) res(undefined); });
  return { disco, manda, pref: () => disco.local["ricetta.preferiti.v1"].find((x) => x.codice === AIC) };
}
{
  const s = sw();
  const r = await s.manda({ t: "ricettaDimentica", codice: AIC, campo: "posology" }, GEST);
  check(r && r.ok && JSON.stringify(s.pref().campi) === JSON.stringify({ note: NOTA }), `✕ dal pannello: la posologia non si ricorda più, la nota sì (${JSON.stringify(s.pref().campi)})`);
  const r2 = await s.manda({ t: "ricettaDimentica", codice: AIC, campo: "note" }, SISS);
  check(r2 && !r2.ok && s.pref().campi?.note === NOTA, "e solo dal gestionale (non da una scheda del SISS)");
}
{
  const s = sw();
  // Anteprima con la riga che ha «note» e «posology», tutte e due svuotate dal medico
  const ri = await s.manda({ t: "ricettaImpara", voci: [{ codice: AIC, descr: "AUGMENTIN*12CPR", qta: 3, ns: false, campi: {}, visti: ["note", "posology"] }] }, SISS);
  check(ri && ri.ok && !s.pref().campi, `svuotati nel SISS: non tornano quelli di prima (${JSON.stringify(ri)} ${JSON.stringify(s.pref().campi)})`);
  const t = sw();
  // un'Anteprima che i campi non li mostra: restano quelli imparati (come sempre)
  await t.manda({ t: "ricettaImpara", voci: [{ codice: AIC, descr: "AUGMENTIN*12CPR", qta: 3, ns: false, campi: {}, visti: [] }] }, SISS);
  check(t.pref().campi?.note === NOTA && t.pref().campi?.posology === "1 cp x 2", "un'Anteprima senza i campi: restano quelli imparati");
}

console.log(`\n${ko ? "RICETTA-CAMPI: " + ko + " NON VANNO" : "RICETTA-CAMPI: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
