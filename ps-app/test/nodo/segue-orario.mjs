#!/usr/bin/env node
/*
 * «Aggiorna da solo» (extension/segue-sw.js): QUANDO si legge. La decisione pura (Segue.decidi, Segue.dopo):
 *   (a) la tabella di verità: ogni cancello da solo ferma tutto (spento, nessuna scheda, la pagina d'accesso,
 *       chi è connesso, chi sei, un ordine, un carrello, lui che scrive, una pagina che si carica, il telefono,
 *       la pausa, fermo dopo tre errori, 20 minuti senza un gesto, una lettura già in corso);
 *   (b) le priorità (a metà > arrivo > lista) e la lista da sé: solo se un esame dovrebbe essere pronto, nessuna
 *       lista da 4 minuti, e la lista semplice che lui ha caricato;
 *   (c) il tetto: una al minuto (+0–15 s), 30 l'ora — su due ore simulate sempre con qualcosa da leggere;
 *   (d) gli errori: 5 → 10 → 20 → 40 minuti per paziente, tre di fila tutto fermo 15 minuti; un altro episodio
 *       fuori per il turno; la pagina d'accesso ferma finché una pagina normale non si carica;
 *   (e) il service worker vero (chrome finto): spento, zero richieste; acceso, una; gli indirizzi fuori forma mai.
 * (npm run test:nodo)
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { discoNuovo, swNuovo, sveglieFinte, giri } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
await import(join(root, "extension/segue-sw.js"));
const S = globalThis.Segue;
const MIN = 60e3, ORA = Date.UTC(2026, 11, 13, 10, 0);
const O = "https://g.invalid";
const URL_P = (ep) => `${O}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=${ep}`;
const URL_L = `${O}/sa4pso/restrict/menuPso.do?MVPG=PsoPazientiAmbulatorio`;
const URL_R = (a) => `${O}/sa4rcs/restrict/RcsAccessiRisultatiElenco.do?RCS_ACCESSO_ID=${a}`;
// tutto a posto, e un suo paziente con un risultato appena arrivato
const base = (x = {}) => ({
  acceso: true, schede: 1, login: false, op: "M123", mappato: true, input: ORA - MIN, storia: [], prossimo: 0,
  miei: [{ ep: "7", url: URL_P("7"), pend: 1, dovuto: ORA + 30 * MIN, arr: ORA - MIN, letto: ORA - 20 * MIN, parz: [] }],
  lista: { ts: ORA - 10 * MIN, url: URL_L, k: "bassa" }, ...x,
});

console.log("\nsegue-orario (a) · la tabella di verità: ogni cancello da solo");
{
  const d0 = S.decidi(base(), ORA);
  check(d0.fai && d0.fai.k === "paziente" && d0.fai.ep === "7" && d0.fai.url === URL_P("7"), "tutto a posto: la pagina del suo paziente (l'arrivo)");
  const righe = [
    ["spento", { acceso: false }, /spento/],
    ["nessuna scheda del gestionale", { schede: 0 }, /nessuna scheda/],
    ["la pagina d'accesso", { login: true }, /accesso/],
    ["nessun codice nella testata", { op: "" }, /chi è connesso/],
    ["il codice non mappato", { mappato: false }, /chi sei/],
    ["un ordine al lavoro o in coda", { ordine: true }, /ordine/],
    ["un carrello aperto", { carrello: true }, /carrello/],
    ["lui che scrive (un tasto in un campo 5 secondi fa)", { scrive: ORA - 5e3 }, /scrivendo/],
    ["una pagina del gestionale che si carica", { caricando: true }, /si sta caricando/],
    ["la scheda dietro del telefono al lavoro", { telefono: true }, /telefono/],
    ["il PC in pausa (un altro utente)", { pausa: true }, /pausa/],
    ["fermo dopo tre errori", { fermoFino: ORA + 5 * MIN }, /fermo fino/],
    ["21 minuti senza un suo gesto", { input: ORA - 21 * MIN }, /20 minuti/],
    ["una lettura già in corso", { corre: ORA - 10e3 }, /già in corso/],
    ["una lettura meno di un minuto fa", { storia: [ORA - 40e3], prossimo: ORA + 25e3 }, /al minuto/],
    ["30 richieste (GET) nell'ultima ora", { storia: Array.from({ length: 30 }, (_, i) => ORA - (i + 1) * 115e3) }, /30 richieste/],
  ];
  for (const [cosa, x, re] of righe) {
    const d = S.decidi(base(x), ORA);
    check(!d.fai && re.test(d.perche), `${cosa}: niente («${d.perche}»)`);
  }
  check(S.decidi(base({ scrive: ORA - 30e3 }), ORA).fai, "il tasto di 30 secondi fa non ferma più");
  check(S.decidi(base({ input: ORA - 19 * MIN }), ORA).fai, "19 minuti senza gesti: si legge ancora");
  check(S.decidi(base({ corre: ORA - 3 * MIN }), ORA).fai, "una lettura «in corso» da 3 minuti (il service worker morto a metà): non blocca per sempre");
  check(S.decidi(base({ miei: [] }), ORA).perche === "nessun tuo paziente riconosciuto", "nessun suo paziente: niente, e lo dice");
  const altri = S.decidi(base({ miei: [{ ep: "7", url: URL_P("7"), pend: 0, dovuto: 0, arr: 0, letto: ORA, parz: [] }] }), ORA);
  check(!altri.fai && /niente in attesa/.test(altri.perche), "i suoi non aspettano niente: niente (gli altri pazienti non contano mai)");
}

console.log("\nsegue-orario (b) · le priorità, e la lista da sé");
{
  const parz = { a: "A1", url: URL_R("A1"), quando: ORA - 1e3 };
  const tutti = base({ miei: [
    { ep: "7", url: URL_P("7"), pend: 1, dovuto: ORA - MIN, arr: ORA - MIN, letto: 0, parz: [] },
    { ep: "8", url: URL_P("8"), pend: 0, dovuto: 0, arr: 0, letto: ORA, parz: [parz] }] });
  check(S.decidi(tutti, ORA).fai.k === "ris" && S.decidi(tutti, ORA).fai.parz, "a metà, arrivo e lista insieme: prima la finestra a metà");
  const senzaParz = { ...tutti, miei: [tutti.miei[0]] };
  check(S.decidi(senzaParz, ORA).fai.k === "paziente", "poi l'arrivo");
  const passi = { ...senzaParz, passi: { 7: [{ k: "ris", ep: "7", a: "A2", url: URL_R("A2") }] } };
  check(S.decidi(passi, ORA).fai.k === "ris" && S.decidi(passi, ORA).fai.a === "A2", "l'arrivo già cominciato: il passo dopo (la finestra Risultati che manca)");
  const lista = base({ miei: [{ ep: "7", url: URL_P("7"), pend: 2, dovuto: ORA - MIN, arr: 0, letto: ORA, parz: [] }] });
  const dl = S.decidi(lista, ORA);
  check(dl.fai && dl.fai.k === "lista" && dl.fai.url === URL_L, "un esame dovrebbe essere pronto, nessuna lista da 10 minuti: la lista, la sua (solo MVPG)");
  const presto = S.decidi(base({ ...lista, lista: { ...lista.lista, ts: ORA - 3 * MIN } }), ORA);
  check(!presto.fai && presto.quando === ORA + 2 * MIN, "una lista caricata (da lui) 3 minuti fa: aspetta che ne siano passati 5 (il medico: «ogni 5 o 10 minuti»)");
  const nonAncora = S.decidi(base({ miei: [{ ...lista.miei[0], dovuto: ORA + 7 * MIN }] }), ORA);
  check(!nonAncora.fai && nonAncora.quando === ORA + 7 * MIN, "l'esame non dovrebbe essere ancora pronto (i tempi veri): la prossima occasione è quella");
  const filtrata = S.decidi(base({ ...lista, lista: { ts: ORA - 10 * MIN, url: "", k: "bassa" } }), ORA);
  check(!filtrata.fai && /apri una volta la lista/.test(filtrata.perche), "la sua ultima lista era filtrata (o mai vista): niente lista da sé");
}

console.log("\nsegue-orario (c) · il tetto, su due ore con sempre qualcosa da leggere");
{
  // otto suoi pazienti, ognuno con una finestra a metà sempre «da rileggere»: la decisione la vuole sempre
  const miei = Array.from({ length: 8 }, (_, i) => ({ ep: String(i), url: URL_P(i), pend: 1, dovuto: ORA, arr: 0, letto: ORA, parz: [{ a: "A" + i, url: URL_R("A" + i), quando: 0 }] }));
  let x = base({ miei, input: Infinity }), t = ORA;
  const fatte = [];
  let caso = 0.37;
  while (t < ORA + 2 * 3600e3) {
    const d = S.decidi({ ...x, input: t }, t);
    if (d.fai) {
      fatte.push(t);
      caso = (caso * 9301 + 49297) % 233280 / 233280;
      x = S.dopo(x, d.fai, { ok: true, req: 1, esito: "letta" }, t, caso).x;
    }
    t += 1000;
  }
  const gap = fatte.slice(1).map((v, i) => v - fatte[i]);
  check(gap.every((g) => g >= 60e3), `mai due a meno di un minuto (il più vicino: ${Math.min(...gap) / 1000} s)`);
  check(gap.slice(0, 29).every((g) => g >= 60e3 && g <= 76e3), "nella prima ora fra 60 e 75 secondi (il minuto più il caso)");
  const peggio = Math.max(...fatte.map((v) => fatte.filter((w) => w >= v && w < v + 3600e3).length));
  check(peggio === 30, `in qualunque ora: al più 30 (${peggio}), e due ore ne fanno ${fatte.length}`);
  check(fatte.length <= 60, "(niente di più su due ore)");
}

console.log("\nsegue-orario (d) · gli errori, la pagina d'accesso, un altro episodio");
{
  let x = base({ miei: [{ ep: "7", url: URL_P("7"), pend: 1, dovuto: ORA, arr: ORA, letto: 0, parz: [] }] });
  const job = S.decidi(x, ORA).fai;
  const pausa = [];
  let t = ORA;
  for (let i = 0; i < 2; i++) {
    x = S.dopo(x, job, { ok: false, req: 1, esito: "HTTP 500" }, t).x;
    pausa.push((x.backoff["7"].fino - t) / MIN);
    const d = S.decidi({ ...x, input: t, prossimo: 0 }, t + MIN);
    check(!d.fai || d.fai.ep !== "7", `fallita ${i + 1}: il paziente aspetta ${pausa[i]} minuti`);
    t = x.backoff["7"].fino;
  }
  check(pausa.join() === "5,10", `5 → 10 minuti (${pausa.join(" → ")})`);
  x = S.dopo(x, job, { ok: false, req: 1, esito: "HTTP 500" }, t).x;
  check(x.fermoFino === t + 15 * MIN && /fermo fino/.test(S.decidi({ ...x, input: t, prossimo: 0 }, t + MIN).perche), "tre di fila: tutto fermo 15 minuti");
  let y = base({ storia: [] });
  for (let i = 0; i < 4; i++) y = S.dopo({ ...y, falliti: 0, fermoFino: 0 }, job, { ok: false, req: 1 }, ORA).x;
  check((y.backoff["7"].fino - ORA) / MIN === 40, "poi 20 e 40 minuti (40 il massimo)");
  const riuscita = S.dopo(x, job, { ok: true, req: 1, poi: [{ k: "ris", ep: "7", a: "A1", url: URL_R("A1") }, { k: "ris", ep: "9", a: "X", url: URL_R("X") }] }, t + 20 * MIN).x;
  check(!riuscita.backoff["7"] && !riuscita.falliti && riuscita.passi["7"].length === 1, "riuscita: il conto si azzera, e i passi dopo (solo quelli del suo episodio)");
  const login = S.dopo(base(), job, { ok: false, req: 1, login: true }, ORA).x;
  check(login.login && !S.decidi({ ...login, prossimo: 0 }, ORA + 5 * MIN).fai, "la pagina d'accesso: tutto fermo…");
  check(S.decidi({ ...login, login: false, prossimo: 0 }, ORA + 5 * MIN).fai, "…finché una pagina normale non si carica (il riassunto lo dice)");
  const altro = S.dopo(base(), job, { ok: false, req: 1, altro: true }, ORA).x;
  check(altro.esclusi["7"] === ORA && !S.decidi({ ...altro, prossimo: 0 }, ORA + 2 * 3600e3).fai, "la pagina di un altro episodio: quel paziente fuori per il turno (anche due ore dopo)");
  const no = S.dopo(base(), job, { no: "scrive" }, ORA);
  check(!no.x.storia.length && !no.riga && no.x.prossimo === ORA + 10e3, "la scheda dice «non adesso» (lui scrive): nessuna richiesta contata, si riprova fra poco");
  const salta = S.dopo(base(), job, { ok: true, req: 0, saltato: true, esito: "già letta" }, ORA);
  check(!salta.x.storia.length && !salta.x.prossimo, "già letta da un'altra parte: nessuna richiesta, nessuna attesa");
  check(/pagina del paziente \(arrivato un risultato\): già letta · nessuna richiesta/.test(salta.riga) && !/7/.test(salta.riga.replace(/^\d\d:\d\d/, "")), `la riga del Registro: che cosa, perché, com'è andata — nessun paziente («${salta.riga}»)`);
}

console.log("\nsegue-orario (e) · il service worker vero: spento zero richieste, acceso una, gli indirizzi fuori forma mai");
{
  let ora = ORA;
  const al = sveglieFinte(() => ora);
  const mandati = [];
  const ascolta = [];
  const scheda = { id: 11, url: URL_P("7"), status: "complete", active: true, lastAccessed: 1 };
  const disco = discoNuovo();
  const D = class extends Date { constructor(...a) { if (a.length) super(...a); else super(ora); } static now() { return ora; } };
  const sw = swNuovo(disco, {
    chrome: () => ({
      alarms: al,
      tabs: { query: async () => [scheda], sendMessage: async (id, m) => { mandati.push(m.job); return { ok: true, req: 1, esito: "pagina letta", poi: [] }; } },
      runtime: { id: "x", getURL: (p) => "chrome-extension://x/" + p, onMessage: { addListener: (fn) => ascolta.push(fn) } },
    }),
    globali: () => ({ importScripts() {}, SA4: O, URL, Date: D, setTimeout: () => 0, clearTimeout() {} }),
  });
  sw.carica("extension/segue-sw.js");
  const manda = (msg) => new Promise((res) => { for (const fn of ascolta) fn(msg, { tab: { id: 11 }, url: URL_P("7") }, res); });
  const r = { op: "M123", mappato: true, miei: [{ ep: "7", url: URL_P("7"), pend: 1, dovuto: ORA, arr: ORA - MIN, letto: 0, parz: [] }], lista: { ts: ORA - 10 * MIN, url: URL_L, k: "bassa" } };
  await manda({ t: "segueRiassunto", r, pagina: "ok" });
  await manda({ t: "segueInput" });
  const giro = () => sw.ev("Segue.sw.giro()");
  await giro(); await giri(20);
  check(!mandati.length && disco.local["segue.acceso"] === undefined, "di norma spento: il giro non chiede niente a nessuna scheda");
  const acceso = await manda({ t: "segueAccendi", acceso: true });
  check(acceso.ok && acceso.stato.acceso && /riconosco 1 paziente tuo · 0 richieste/.test(acceso.stato.testo), `acceso dal menu: «${acceso.stato.testo}»`);
  await giro(); await giri(20);
  check(mandati.length === 1 && mandati[0].k === "paziente" && mandati[0].url === URL_P("7"), "acceso: una richiesta, la pagina del suo paziente, dalla sua scheda del gestionale");
  await giro(); await giri(20);
  check(mandati.length === 1, "subito dopo: niente (una al minuto)");
  const st = await manda({ t: "segueStato" });
  check(/1 richiesta nell'ultima ora · ultima \d\d:\d\d/.test(st.stato.testo) && st.stato.registro.length >= 2, `la riga di stato («${st.stato.testo}») e il Registro`);
  check(st.stato.registro.every((l) => !/\b7\b|M123/.test(l.replace(/^\d\d:\d\d/, ""))), "nel Registro nessun paziente, nessun codice");
  // un indirizzo fuori forma (un modulo, un'altra origine): mai mandato
  ora += 5 * MIN;
  await manda({ t: "segueRiassunto", r: { ...r, miei: [{ ...r.miei[0], url: `${O}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=7&ccsForm=X`, arr: ora, letto: 0 }] }, pagina: "ok" });
  await manda({ t: "segueInput" });
  await giro(); await giri(20);
  const evil = await manda({ t: "segueRiassunto", r: { ...r, miei: [{ ...r.miei[0], url: "https://altrove.invalid/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=7", arr: ora + 1, letto: 0 }] }, pagina: "ok" });
  ora += 2 * MIN;
  await giro(); await giri(20);
  check(mandati.length === 1 && !!evil, "un modulo inviato, un'altra origine: mai chiesti a una scheda");
  // la pagina d'accesso
  ora += 5 * MIN;
  await manda({ t: "segueRiassunto", r: { ...r, miei: [{ ...r.miei[0], arr: ora, letto: 0 }] }, pagina: "login" });
  await manda({ t: "segueInput" });
  await giro(); await giri(20);
  check(mandati.length === 1, "la pagina d'accesso caricata: niente");
  await manda({ t: "segueRiassunto", r: { ...r, miei: [{ ...r.miei[0], arr: ora, letto: 0 }] }, pagina: "ok" });
  await giro(); await giri(20);
  check(mandati.length === 2, "una pagina normale: si riparte");
  // spento di nuovo: zero
  await manda({ t: "segueAccendi", acceso: false });
  ora += 10 * MIN;
  await manda({ t: "segueRiassunto", r: { ...r, miei: [{ ...r.miei[0], arr: ora, letto: 0 }] }, pagina: "ok" });
  await manda({ t: "segueInput" });
  for (let i = 0; i < 5; i++) { ora += 2 * MIN; await giro(); await giri(10); al.scatta(); await giri(10); }
  check(mandati.length === 2, "spento: dieci minuti, cinque giri e le sveglie — zero richieste");
}

console.log(`\nsegue-orario: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
