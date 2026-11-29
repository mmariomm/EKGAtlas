#!/usr/bin/env node
/*
 * «<Stazione> non ha ricevuto il foglio: niente stampato.» ha una via d'uscita (70-stampa.js, le funzioni VERE
 * lette dal sorgente; il service worker finto risponde come bg.js, ordineFogli). Nessun ordine è nato e niente è
 * uscito: «Stampa qui» rifà la stessa stampa su questo PC, UNA volta, con un numero nuovo; «Riprova in <Stazione>»
 * quando il no era di passaggio; mentre PS Assist si aggiorna niente «Stampa qui» (non funzionerebbe), e lo dice.
 * Mai stampato qui da solo. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const src = readFileSync(join(radice, "ps-app/src/core/70-stampa.js"), "utf8");
const fra = (s, da, a) => { const i = s.indexOf(da), j = s.indexOf(a, i + 1); if (i < 0 || j < 0) throw new Error("non trovato: " + da); return s.slice(i, j); };
const corpo = fra(src, "  async function stampaAutomatica()", "  function openPrintWizard(");
const giri = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

// un pannello e un service worker finti; `no`: come risponde bg.js ai fogli per la stazione
function banco({ no, auto = true, scelta = null }) {
  const chiesti = [], dialoghi = [], strisce = [];
  const stampa = { ...(auto ? { etichette: "Zebra", a4: "HP" } : {}), ...(scelta ? { dove: "stazione", doveSta: scelta.sta } : {}) };
  const chrome = { storage: {
    local: { get: async () => ({ stampa }) },
    session: { get: async () => (scelta ? { stazione: { nome: scelta.nome, tutte: [{ id: scelta.sta, nome: scelta.nome, etichetta: scelta.nome, presente: true }] }, "stampa.scelta": scelta } : {}) },
  } };
  const ask = async (m) => {
    chiesti.push(JSON.parse(JSON.stringify(m)));
    if (m.t !== "ordineFogli") return { ok: true };
    const verso = m.job.dest === "stazione" || (m.job.dest === "ricordata" && scelta);
    if (verso) return { ok: false, no: true, dest: "stazione", destSta: m.job.sta || (scelta && scelta.sta) || "", destNome: m.job.destNome || (scelta && scelta.nome) || "Infermeria", ...no };
    if (!auto) return { ok: false, no: true, dest: "qui" };
    return { ok: true, id: m.job.id, ordini: [] };
  };
  const panel = { striscia: null, log() {}, render() {}, chiudiGiro() {}, ordiniAggiorna() {}, avvisoVisto: () => ({ titoloStop: "Visto: togli", onStop() {} }),
    segnala(s) { this.striscia = s; if (s) strisce.push(s); } };
  const f = new Function("hasExt", "chrome", "ask", "extPersa", "now", "tuttiPazienti", "urlPaziente", "confermati", "titoloForse", "invitoForse", "openPrintWizard",
    `${corpo}\nreturn { avviaStampa };`)(() => true, chrome, ask, () => false, () => "14:32", () => [], (ep, u) => u, () => "", () => "", () => "",
    (jobs, op) => dialoghi.push({ jobs, op }));
  return { ...f, chiesti, dialoghi, strisce, panel, fogli: () => chiesti.filter((m) => m.t === "ordineFogli").map((m) => m.job) };
}
const JOBS = [{ name: "Etichette richiesta 123", printer: "etichettatrice", url: "https://gestionale/stampa?x=1" }, { name: "Lista esami", printer: "stampante normale", url: "https://gestionale/stampa?x=2" }];
const op = (b, x = {}) => ({ panel: b.panel, ep: "77", paziente: "ROSSI M.", url: "https://gestionale/paziente?EPISODIO_ID=77", tag: "Confermata", dest: "stazione", sta: "s1", destNome: "Infermeria OBI", jobId: "rist-123-1", ...x });

console.log("\nla scheda dei PDF non si è aperta (un no di passaggio): «Stampa qui» e, più quieto, «Riprova in Infermeria OBI»");
{
  const b = banco({ no: { scheda: true } });
  await b.avviaStampa(JOBS, op(b));
  const s = b.panel.striscia, primo = b.fogli()[0];
  check(s && s.testo === "Infermeria OBI non ha ricevuto il foglio: niente stampato." && s.azione?.label === "Stampa qui" && s.azione2?.label === "Riprova in Infermeria OBI" && s.azione2.quieta,
    `la striscia: «${s && s.testo}» · ${s && s.azione?.label} · ${s && s.azione2?.label}`);
  check(b.fogli().length === 1 && !b.dialoghi.length, "niente stampato qui da solo: né la stampa automatica, né il dialogo");
  s.azione.fn(); s.azione.fn(); s.azione2.fn();   // (due tocchi, e poi l'altro: una stampa sola)
  await giri();
  const dopo = b.fogli().slice(1);
  check(dopo.length === 1 && dopo[0].dest === "qui" && dopo[0].id !== primo.id && dopo[0].id !== "rist-123-1" && !dopo[0].sta,
    `un tocco su «Stampa qui»: UNA stampa nuova su questo PC, con un numero nuovo (${primo.id} → ${dopo[0] && dopo[0].id})`);
  check(dopo[0] && JSON.stringify(dopo[0].jobs) === JSON.stringify(primo.jobs) && dopo[0].ep === "77" && dopo[0].paziente === "ROSSI M." && !b.dialoghi.length,
    "…gli stessi fogli, dello stesso paziente, alla stampa automatica di qui (niente dialogo)");
}
{
  const b = banco({ no: { scheda: true } });
  await b.avviaStampa(JOBS, op(b));
  const primo = b.fogli()[0];
  const s = b.panel.striscia; s.azione2.fn(); s.azione.fn();
  await giri();
  const dopo = b.fogli().slice(1);
  check(dopo.length === 1 && dopo[0].dest === "stazione" && dopo[0].sta === "s1" && dopo[0].destNome === "Infermeria OBI" && dopo[0].id !== primo.id,
    "«Riprova in Infermeria OBI»: di nuovo a QUELLA stazione, con un numero nuovo, e «Stampa qui» dopo non fa niente");
}
{
  const b = banco({ no: { scheda: true }, auto: false });
  await b.avviaStampa(JOBS, op(b));
  b.panel.striscia.azione.fn();
  await giri();
  check(b.dialoghi.length === 1 && b.dialoghi[0].op.dest === "qui" && b.fogli().filter((j) => j.dest === "stazione").length === 1,
    "senza stampanti scelte qui: «Stampa qui» apre il dialogo di questo PC, una volta (il medico è davanti: l'ha toccato lui)");
}

console.log("\nPS Assist si sta aggiornando: niente «Stampa qui» (non partirebbe nemmeno qui), lo si dice");
{
  const b = banco({ no: { aggiorna: true, why: "PS Assist si sta aggiornando: riprova fra un minuto" } });
  await b.avviaStampa(JOBS, op(b));
  const s = b.panel.striscia;
  check(s && /^Infermeria OBI non ha ricevuto il foglio: niente stampato\. PS Assist si sta aggiornando: nemmeno qui si stampa, riprova fra un minuto\.$/.test(s.testo),
    `«${s && s.testo}»`);
  check(s && s.azione?.label === "Riprova in Infermeria OBI" && !s.azione2 && ![s.azione, s.azione2].some((x) => x && x.label === "Stampa qui"),
    "un bottone solo, «Riprova in Infermeria OBI»: nessun «Stampa qui»");
  check(!b.fogli().some((j) => j.dest === "qui") && !b.dialoghi.length, "e nessuna stampa su questo PC");
}

console.log("\nla pagina del paziente non c'è (un no che non passa): solo «Stampa qui»");
{
  const b = banco({ no: { pagina: true } });
  await b.avviaStampa(JOBS, op(b));
  const s = b.panel.striscia;
  check(s && s.azione?.label === "Stampa qui" && !s.azione2, `«Stampa qui», niente «Riprova» (${s && [s.azione?.label, s.azione2?.label].join(" · ")})`);
}

console.log("\nla scelta del medico (una Conferma, «ricordata») che andava alla stazione: lo stesso, mai qui da sola");
{
  const b = banco({ no: { scheda: true }, scelta: { dest: "stazione", sta: "s2", nome: "Infermeria", presente: true, dialogo: false } });
  await b.avviaStampa(JOBS, op(b, { dest: undefined, sta: undefined, destNome: undefined, jobId: undefined }));
  const s = b.panel.striscia;
  check(b.fogli().length === 1 && b.fogli()[0].dest === "ricordata" && !b.dialoghi.length, "il no della stazione non fa stampare qui (prima: la stampa automatica di qui, da sola)");
  check(s && s.testo === "Infermeria non ha ricevuto il foglio: niente stampato." && s.azione?.label === "Stampa qui" && s.azione2?.label === "Riprova in Infermeria",
    `la stessa striscia, col nome della stazione scelta: «${s && s.testo}»`);
  s.azione2.fn();
  await giri();
  const r = b.fogli()[1];
  check(r && r.dest === "stazione" && r.sta === "s2", "«Riprova in Infermeria»: a quella stazione, col suo numero (non di nuovo «la scelta», che può essere cambiata)");
}

console.log(`\n${ko ? "STAMPA-QUI: " + ko + " NON VANNO" : "STAMPA-QUI: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
