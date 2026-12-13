#!/usr/bin/env node
/*
 * Dimissioni → «Apri SISS prescrizioni» (3.98, al posto della ricerca dei farmaci). Il medico la ricetta la fa
 * nel SISS: il bottone fa partire lo STESSO giro che la ricerca faceva partire — «ricettaNuova» al service
 * worker (ricetta-sw.js), che usa una scheda del Prescrittivo già entrata o porta davanti il menu del SISS
 * (quello aperto, o una scheda nuova su RIC_MENU) — ma senza farmaci: la scheda del SISS identifica il paziente
 * e si ferma, davanti al medico. La ricerca, i preferiti, «Prepara nel SISS» e la compilazione non ci sono più.
 * Senza browser: i metodi VERI del pannello (src/core/51-panel-schede.js), ricetta-sw.js su un chrome finto, e
 * il sorgente di ricetta-siss.js. Dati inventati. (npm run test:nodo)
 */
import { discoNuovo, swNuovo, leggi, giri } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const CF = "RSSMRA80A01F205X", NOME = "ROSSI MARIO";

// ---- il pannello: il riquadro «Ricetta SISS» delle Dimissioni
const SRC = leggi("src/core/51-panel-schede.js");
const metodo = (testa) => {
  const da = SRC.indexOf(testa);
  if (da < 0) return "";
  const riga = SRC.slice(da, SRC.indexOf("\n", da) + 1);
  if (/\}\s*$/.test(riga) && !/\{\s*$/.test(riga)) return riga;   // (un metodo di una riga)
  return SRC.slice(da, SRC.indexOf("\n    }\n", da) + 6);
};
const TESTE = ["    ricAttiva(j)", "    ricQui()", "    ricettaHtml() {", "    legaRicetta($) {", "    async ricChiedi(msg) {", "    async ricApri() {"];
const corpo = TESTE.map(metodo).join("");
check(TESTE.every((t) => corpo.includes(t.trim())), "in 51-panel-schede.js: ricettaHtml, legaRicetta, ricApri");
const chiesti = [];
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ask = async (m) => { chiesti.push(m); return { ok: true }; };
const Pannello = new Function("esc", "nomeInPagina", "ask", "return class {\n" + corpo + "\n};")(esc, () => NOME, ask);
const pannello = (o = {}) => Object.assign(new Pannello(), { ricCf: () => CF, epDiQuesta: () => "EP-1", ricJob: null, ricNuovoId: () => "ric-1", render() {}, ricRidisegna() {}, message: null }, o);

console.log("\nDimissioni → «Apri SISS prescrizioni»");
{
  const p = pannello();
  const html = p.ricettaHtml();
  check(/<button type="button" class="btn primary" id="dimricetta">Apri SISS prescrizioni<\/button>/.test(html.replace(/ title="[^"]*"/, "")), "un bottone primario «Apri SISS prescrizioni», acceso");
  check(html.includes(">Si apre la pagina delle prescrizioni del SISS: la ricetta la fai lì<"), "…con la riga «Si apre la pagina delle prescrizioni del SISS: la ricetta la fai lì»");
  check(!/ricq|riccerca|Cerca nel SISS|ricpref|Preferiti|ricprepara|Prepara nel SISS|ricquesito|Quesito|Nella ricetta/.test(html), "niente ricerca, preferiti, quesito né «Prepara nel SISS»");
  const legati = {};
  p.legaRicetta((sel) => ({ addEventListener: (ev, fn) => { legati[sel] = fn; } }));
  await legati["#dimricetta"]();
  const m = chiesti.pop();
  check(m && m.t === "ricettaNuova" && m.job && m.job.cf === CF && m.job.nome === NOME && m.job.ep === "EP-1" && m.job.id === "ric-1",
    "il tocco chiede «ricettaNuova» — lo stesso messaggio con cui partiva la ricerca — col paziente");
  check(m && !("voci" in m.job) && !("cerca" in m.job) && !("quesito" in m.job), "…senza farmaci, senza ricerca, senza quesito");
  await legati["#dimricetta"]();
  check(!chiesti.length, "un doppio tocco è un tocco");
}
{
  const p = pannello({ ricCf: () => "" });
  const html = p.ricettaHtml();
  check(/id="dimricetta" disabled/.test(html) && html.includes("Codice fiscale non trovato nella pagina: la ricetta si fa a mano nel SISS."), "senza codice fiscale: spento, con la frase di sempre");
  await p.ricApri();
  check(!chiesti.length, "…e niente parte");
}
{
  const altro = { id: "ric-0", ep: "EP-9", stato: "identifico", vista: { testo: "Identifico il paziente nel SISS…", tono: "run" } };
  const html = pannello({ ricJob: altro }).ricettaHtml();
  check(/id="dimricetta" disabled/.test(html) && html.includes("C'è una ricetta in preparazione nel SISS per un altro paziente: aspetta che finisca."), "un'altra in corso: spento, con la frase di sempre");
  const login = { id: "ric-2", ep: "EP-1", stato: "login", vista: { testo: "Entra nel SISS con la carta, poi riprovo da solo", tono: "warn" } };
  const h2 = pannello({ ricJob: login }).ricettaHtml();
  check(/id="dimricetta" disabled/.test(h2) && /class="ricstato warn" id="ricstato" role="status">Entra nel SISS con la carta, poi riprovo da solo <button type="button" class="ricbtn" id="ricferma">Ferma/.test(h2),
    "non entrato nel SISS: «Entra nel SISS con la carta, poi riprovo da solo», e Ferma");
  const fine = { id: "ric-2", ep: "EP-1", stato: "aperta", fine: 1, vista: { testo: "Paziente identificato nel SISS: la ricetta la fai lì", tono: "ok" } };
  const h3 = pannello({ ricJob: fine }).ricettaHtml();
  check(!/id="dimricetta" disabled/.test(h3) && /class="ricstato ok"[^>]*>Paziente identificato nel SISS: la ricetta la fai lì</.test(h3) && /id="riccopia"/.test(h3), "finita: di nuovo acceso, l'esito, il resoconto");
}

// ---- il service worker: lo stesso giro di prima (ricAvvia), senza farmaci
const GEST = "https://gestionale.finto/sa4pso/x", PR = "https://operatorisiss.servizirl.it/prescrittivoRegionale/pages/dashboard";
function sw({ schede = [], stati = {} } = {}) {
  const disco = discoNuovo();
  disco.local["ricetta.preferiti.v1"] = [{ codice: "012345678", descr: "FARMACO INVENTATO", qta: 1 }];
  const ev = { addListener() {} };
  const fatto = { create: [], update: [], finestre: [], sveglie: [], errori: [] };
  const s = swNuovo(disco, {
    chrome: () => ({
      tabs: {
        onUpdated: ev, onRemoved: ev,
        query: async (q) => schede.filter((t) => String(t.url).startsWith(String(q.url).replace(/\*$/, ""))).map((t) => ({ ...t })),
        create: async (o) => { fatto.create.push(o); return { id: 900, windowId: 9, url: o.url }; },
        update: async (id, o) => { fatto.update.push({ id, ...o }); return { id, windowId: 9 }; },
      },
      windows: { update: async (id, o) => { fatto.finestre.push({ id, ...o }); return {}; } },
      scripting: { executeScript: async () => [] },
      runtime: { onMessage: ev, getManifest: () => ({ version: "0.0.0" }) },
      webRequest: { onBeforeRequest: ev },
    }),
    globali: () => ({ URL, sulGestionale: (u) => String(u || "").startsWith("https://gestionale.finto/"), segnaErrore: (k, d) => fatto.errori.push([k, d]),
      allaScheda: async (id, m) => { if (m.t === "ricettaStato") return stati[id] || null; fatto.sveglie.push({ ...m, scheda: id }); return { ok: true }; } }),
  }).carica("extension/ricetta-sw.js");
  const manda = (msg, url, tab = 7) => new Promise((res) => { const r = s.ev("ricMessaggio")(msg, { tab: { id: tab }, url }, res); if (r !== true) res(undefined); });
  return { disco, manda, fatto };
}
const nuova = { t: "ricettaNuova", job: { id: "ric-1", ep: "EP-1", cf: CF, nome: NOME } };
{
  const s = sw();
  await giri(3);
  check(!("ricetta.preferiti.v1" in s.disco.local), "i preferiti dei farmaci (non servono più) via dalla memoria");
  const r = await s.manda(nuova, GEST);
  await giri(20);
  const j = s.disco.session.ricetta;
  check(r && r.ok && j && j.stato === "login" && j.vista.testo === "Entra nel SISS con la carta, poi riprovo da solo", "nessuna scheda del Prescrittivo: «Entra nel SISS con la carta, poi riprovo da solo»");
  check(s.fatto.create.length === 1 && s.fatto.create[0].url === "https://dcss.cgi.crs.lombardia.it/menusiss/" && s.fatto.create[0].active === true && s.fatto.finestre.some((f) => f.focused),
    "…e il menu del SISS in una scheda nuova, davanti (come dalla ricerca: lo stesso indirizzo, la stessa scheda)");
  check(!("voci" in j) && !("cerca" in j) && !("quesito" in j), "la richiesta non porta farmaci né ricerca");
}
{
  const s = sw({ schede: [{ id: 41, url: "https://dcss.cgi.crs.lombardia.it/menusiss/home", windowId: 9 }] });
  await s.manda(nuova, GEST);
  await giri(20);
  check(!s.fatto.create.length && s.fatto.update.some((u) => u.id === 41 && u.active), "il menu del SISS già aperto: quello, davanti (nessuna scheda nuova)");
}
{
  const s = sw({ schede: [{ id: 55, url: PR, windowId: 9 }], stati: { 55: { vista: "dashboard", dentro: true } } });
  await s.manda(nuova, GEST);
  await giri(20);
  let j = s.disco.session.ricetta;
  check(j.stato === "identifico" && j.worker === 55 && s.fatto.sveglie.some((x) => x.scheda === 55 && x.t === "ricettaSveglia" && x.id === "ric-1"), "una scheda del Prescrittivo già entrata: a lei, che identifica il paziente");
  const chi = await s.manda({ t: "ricettaChi" }, PR, 55);
  check(chi && chi.lavoro && chi.lavoro.cf === CF && chi.lavoro.nome === NOME && Object.keys(chi.lavoro).sort().join() === "cf,id,nome", "la scheda riceve solo id, codice fiscale e nome");
  const vecchi = [];
  for (const t of ["ricettaPronto", "ricettaRisultati", "ricettaImpara"]) vecchi.push(await s.manda({ t, id: "ric-1", voci: [] }, PR, 55));
  for (const t of ["ricettaCerca", "ricettaPrepara", "ricettaFissa", "ricettaDimentica"]) vecchi.push(await s.manda({ t, id: "ric-1", q: "x", voci: [] }, GEST, 7));
  check(vecchi.every((x) => x === undefined), "i messaggi della ricerca e della compilazione non hanno più risposta");
  const f = await s.manda({ t: "ricettaFine", id: "ric-1", esito: "aperta" }, PR, 55);
  await giri(10);
  j = s.disco.session.ricetta;
  check(f && f.ok && j.stato === "aperta" && j.vista.testo === "Paziente identificato nel SISS: la ricetta la fai lì" && j.vista.tono === "ok" && !j.cf && !j.nome,
    "identificato: «Paziente identificato nel SISS: la ricetta la fai lì», e il paziente via dalla memoria");
  check(s.fatto.update.some((u) => u.id === 55 && u.active) && s.fatto.finestre.some((w) => w.focused), "…con la scheda del SISS davanti");
  check(!s.fatto.errori.length, "…senza errori nel Registro");
}

// ---- la scheda del SISS: identifica e si ferma; nessun farmaco cercato, scelto o scritto
{
  const S = leggi("extension/ricetta-siss.js");
  const gira = S.slice(S.indexOf("  async function gira() {"), S.indexOf("\n  }\n", S.indexOf("  async function gira() {")));
  check(/await identifica\(\);\s*await fine\("aperta"\);/.test(gira), "ricetta-siss.js: il giro è identifica() e poi «aperta»");
  check(!/function (digita|cerca|aggiungi|aggiungiVisita|compila|rigaImparata)\b|ricettaImpara|ricettaPronto|ricettaRisultati|mat-option"\)|\.cdk-overlay-container mat-option/.test(S),
    "…e non c'è più niente che scriva nella ricerca dei farmaci, scelga una voce o compili la ricetta");
  check(!/scrivi\(\s*(ricercaBox|quesitoBox|q\b|box\b(?!, lavoro\.cf))/.test(S.replace(/scrivi\(box, lavoro\.cf\)/g, "")), "l'unico campo che scrive è «ID Personale» (il codice fiscale)");
}
// ---- il pannello non ha più la vista della ricetta
{
  const tutto = ["40-pannello-stile.js", "41-pannello-base.js", "42-panel-classe.js", "45-panel-viste.js", "47-panel-stanza.js", "51-panel-schede.js", "53-panel-finestra.js"].map((f) => leggi("src/core/" + f)).join("\n");
  check(!/viewRicetta|ricCerca|ricPrepara|ricettaCerca|ricettaPrepara|ricettaFissa|ricettaDimentica|#ricq\b|ricprepara|ricpref|ricquesito|ricettaPossibile\(\)\) body/.test(tutto), "nessuna traccia della vecchia schermata «Ricetta SISS» (ricerca, preferiti, Prepara)");
  check(!/ricetta: \["Ricetta SISS"/.test(tutto) && !/setView\("ricetta"\)/.test(tutto), "…né la sua voce fra le schermate");
}

console.log(`\n${ko ? "RICETTA-APRI: " + ko + " NON VANNO" : "RICETTA-APRI: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
