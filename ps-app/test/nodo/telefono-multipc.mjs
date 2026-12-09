#!/usr/bin/env node
/*
 * Più PC su un iPhone (3.96.4), public/ponte/app.js: le funzioni VERE lette dal file, con uno stato inventato.
 *   - l'aggiunta: un QR nuovo con altri PC si chiede sempre («Aggiungo»), lo stesso PC inquadrato di nuovo si rifà
 *     (la sua riga sola: chiave e copia), al più 5 («Hai già 5 PC»);
 *   - il cambio PC: con una scrittura in volo non si cambia («Finisce l'invio in corso…»); le domande che aspettano
 *     falliscono come alla fine della sessione, e niente di quello che era per A parte verso B — nemmeno una
 *     domanda che si stava cifrando nel momento del cambio;
 *   - «Scollega» di un PC non attivo: una sessione breve con lui (la crittografia vera di cripto.js, un PC finto
 *     dall'altra parte) e «scollega»; senza risposta, tolto lo stesso dal telefono, e lo si dice.
 * Senza browser, senza rete. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
const pezzo = (da, a) => { const i = APP.indexOf(da), j = APP.indexOf(a, i); if (i < 0 || j < i) throw new Error("non trovato: " + da); return APP.slice(i, j); };
const giri = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
if (!globalThis.crypto) globalThis.crypto = webcrypto;
await import(join(radice, "public/ponte/cripto.js"));
const PC = globalThis.PonteCripto;

// ------------------------------------------------------------------ le funzioni vere, in un mondo finto
const SORG = pezzo("  const PC_MAX = 5;", "  // (P2-7) Il PC appena inquadrato ha il suo posto")
  + pezzo("  // Il PC appena inquadrato non resta", "  // «Scollega» (il ⋯, o il 🗑️")
  + pezzo("  const erroreChiusa = ", "  // Una scrittura: un numero suo")
  + pezzo("  // (3.96.4) Una sessione breve con un PC che non è l'attivo", "  // Il registro dei PC con PS Assist");
function mondo() {
  const T = { avvisi: [], mandati: [], tolti: [], copieVia: [], partiti: [], scollegaAttivo: 0, dopoCiao: 0, apri: 0, dimentica: [] };
  const S = { pcs: [], attivo: "", attivoPrima: "", coppia: null, classifica: false, sostituisci: null, troppi: null, attese: new Map(), coda: new Map(), canale: null, ws: null, saluto: null,
    nSessione: "", menu: false, id: 0, fase: "pronta", azzerato: new Map(), copie: new Map(), daCopia: 0, scollegaVia: new Set(), pronto: true, pari: true, ultimo: 0 };
  const W = {
    S, P: PC, esc: (x) => String(x), TEMPO: 30e3, TARDI_MAX: 10 * 60e3, verOk: (x) => (typeof x === "string" ? x : ""),
    avviso: (t, tono) => T.avvisi.push([t, tono]), render: () => {}, zitto: () => {}, svuota: () => {}, salvaPcs: () => {}, discoTogli: (id) => T.copieVia.push(id),
    cassaTogli: (id) => T.tolti.push(id), caricaCopia: async () => {}, conferma: async (c) => { delete c.provvisoria; },
    parti: async (p) => { S.coppia = p; S.attivo = p.id; T.partiti.push(p.id); S.canale = canaleVerso(p.id); S.fase = "pronta"; }, dopoCiao: () => { T.dopoCiao++; },
    apriDispositivi: () => { T.apri++; }, dimentica: (f) => T.dimentica.push(f), scollegaAttivo: () => { T.scollegaAttivo++; }, DISP: new Map(),
    pronto: () => S.pronto, inLinea: () => true, vedeDati: () => true, riapri: () => {}, collega: () => {}, rifai: () => {},
    manda: (f) => { T.mandati.push(f); return true; },
    stanzeDi: (c, k) => [k], rispondiSfida: () => {}, WebSocket: null, location: { protocol: "https:", host: "ponte.prova" },
  };
  // un canale finto: cifra «verso» il suo PC (e, se `lento`, finisce di cifrare solo quando glielo si dice)
  function canaleVerso(pc) {
    return { pc, cifra: (m) => (W.lento ? new Promise((ok) => { W.lento = () => ok({ verso: pc, m }); }) : Promise.resolve({ verso: pc, m })) };
  }
  const nomi = Object.keys(W);
  const F = new Function(...nomi, SORG + "\nreturn { classificaCiao, sostituisci, troppiVia, attivaPc, scritturaInVolo, chiudiAttese, chiedi, rimanda, dimenticaPcId, sessioneBreve, stessoPc, PC_MAX, CAMBIO_NO };");
  const f = F(...nomi.map((k) => W[k]));
  return { S, T, W, f, canaleVerso };
}
const pc = (id, x = {}) => ({ id, k: "k" + id, dev: "dev-" + id, nome: "", stanza: "a".repeat(32), ...x });

console.log("\npiù PC: l'aggiunta (sempre chiesta, al più 5, lo stesso PC si rifà)");
{
  // il primo PC: come sempre, nessuna domanda
  const { S, f } = mondo();
  const nuovo = pc("N", { provvisoria: true });
  S.pcs = [nuovo]; S.coppia = nuovo; S.classifica = true;
  check(f.classificaCiao({ nome: "Box 3", pid: "P".repeat(22) }) === true && S.pcs.length === 1 && !S.sostituisci, "il primo PC: entra (nessun altro da chiedere)");
}
{
  // un secondo PC: «Aggiungo «Box 3»?» — e «Aggiungi» lo mette accanto, senza togliere niente
  const { S, T, f } = mondo();
  const a = pc("A", { nome: "Studio medici", pid: "A".repeat(22) }), nuovo = pc("N", { provvisoria: true });
  S.pcs = [nuovo, a]; S.coppia = nuovo; S.classifica = true; S.attivoPrima = "A";
  check(f.classificaCiao({ nome: "Box 3", pid: "B".repeat(22) }) === false && S.sostituisci && !S.sostituisci.rifai && !S.sostituisci.tolti.length && !S.troppi,
    "un QR di un altro PC, con un PC già in lista: si chiede («Aggiungo»), niente da togliere");
  f.sostituisci(true);
  await giri();
  check(S.pcs.map((p) => p.id).join() === "N,A" && S.attivo === "N" && !T.tolti.length && T.dopoCiao === 1, "«Aggiungi»: tutti e due in lista, il nuovo attivo, nessuna chiave tolta");
}
{
  // lo stesso PC inquadrato di nuovo (lo stesso pid): «Rifaccio l'associazione» — prende il posto della sua riga sola
  const { S, T, f } = mondo();
  const a = pc("A", { nome: "Box 3", pid: "A".repeat(22) }), b = pc("B", { nome: "Studio", pid: "B".repeat(22) }), nuovo = pc("N", { provvisoria: true });
  S.pcs = [nuovo, a, b]; S.coppia = nuovo; S.classifica = true; S.attivoPrima = "B";
  f.classificaCiao({ nome: "Box 3 nuovo nome", pid: "A".repeat(22) });
  check(S.sostituisci && S.sostituisci.rifai && S.sostituisci.tolti.map((p) => p.id).join() === "A", "lo stesso PC (lo stesso pid, anche con un altro nome): «Rifaccio l'associazione», al posto della sua riga");
  f.sostituisci(true);
  await giri();
  check(S.pcs.map((p) => p.id).join() === "N,B" && T.tolti.join() === "A" && T.copieVia.join() === "A", "«Rifai»: via la riga di prima di quel PC (la sua chiave e la sua copia), l'altro PC resta");
}
{
  // un PC di prima senza pid: lo stesso nome (non quello di base); il nome di base non basta
  const { S, f } = mondo();
  const a = pc("A", { nome: "Box 3" }), nuovo = pc("N", { provvisoria: true });
  S.pcs = [nuovo, a]; S.coppia = nuovo; S.classifica = true;
  f.classificaCiao({ nome: "Box 3" });
  check(S.sostituisci && S.sostituisci.rifai, "senza pid (un PC di prima): lo stesso nome è lo stesso PC");
  const m2 = mondo(), a2 = pc("A", { nome: "PC completo" }), n2 = pc("N", { provvisoria: true });
  m2.S.pcs = [n2, a2]; m2.S.coppia = n2; m2.S.classifica = true;
  m2.f.classificaCiao({ nome: "PC completo" });
  check(m2.S.sostituisci && !m2.S.sostituisci.rifai, "…ma il nome di base («PC completo», uguale per tanti) no: è un PC in più");
  const m3 = mondo(), a3 = pc("A", { nome: "Box 3", pid: "A".repeat(22) }), n3 = pc("N", { provvisoria: true });
  m3.S.pcs = [n3, a3]; m3.S.coppia = n3; m3.S.classifica = true;
  m3.f.classificaCiao({ nome: "Box 3", pid: "Z".repeat(22) });
  check(m3.S.sostituisci && !m3.S.sostituisci.rifai, "due pid diversi con lo stesso nome: due PC (si aggiunge)");
}
{
  // «No»: il nuovo non resta, si torna al PC di prima
  const { S, T, f } = mondo();
  const a = pc("A", { nome: "Studio" }), b = pc("B", { nome: "OBI" }), nuovo = pc("N", { provvisoria: true });
  S.pcs = [nuovo, a, b]; S.coppia = nuovo; S.classifica = true; S.attivoPrima = "B";
  f.classificaCiao({ nome: "Box 3" });
  await f.sostituisci(false);
  check(S.pcs.map((p) => p.id).join() === "A,B" && T.partiti.join() === "B" && !T.tolti.length, "«No, torna a…»: il nuovo non resta, si torna a quello di prima");
}
{
  // il sesto: no
  const { S, T, f } = mondo();
  const cinque = ["A", "B", "C", "D", "E"].map((x) => pc(x, { nome: "PC " + x, pid: x.repeat(22) }));
  const nuovo = pc("N", { provvisoria: true });
  S.pcs = [nuovo, ...cinque]; S.coppia = nuovo; S.classifica = true; S.attivoPrima = "C";
  check(f.PC_MAX === 5 && f.classificaCiao({ nome: "Box 9", pid: "N".repeat(22) }) === false && S.troppi && !S.sostituisci, "il sesto PC: non entra («Hai già 5 PC»)");
  await f.troppiVia(true);
  check(S.pcs.length === 5 && !S.pcs.some((p) => p.id === "N") && T.partiti.join() === "C" && T.apri === 1, "…«Dispositivi»: il sesto non resta, si torna a quello di prima e si apre Dispositivi");
  const m = mondo(), n6 = pc("N", { provvisoria: true });
  m.S.pcs = [n6, ...cinque.map((p) => ({ ...p }))]; m.S.coppia = n6; m.S.classifica = true;
  m.f.classificaCiao({ nome: "PC C", pid: "C".repeat(22) });
  check(m.S.sostituisci && m.S.sostituisci.rifai && !m.S.troppi, "…ma con 5 PC lo stesso PC inquadrato di nuovo si rifà (non è un sesto)");
}

console.log("\npiù PC: il cambio, con le domande in volo");
{
  // una scrittura in volo verso A: «Usa questo» non cambia
  const { S, T, f } = mondo();
  const a = pc("A"), b = pc("B");
  S.pcs = [a, b]; S.coppia = a; S.attivo = "A"; S.canale = { cifra: async (m) => ({ verso: "A", m }) };
  const w = f.chiedi("ordina", { ep: "1" }, 30e3, false, { rq: "rq1" }).catch((e) => e);
  await giri();
  check(f.scritturaInVolo() === true, "un ordine partito verso A, senza risposta: è una scrittura in volo");
  await f.attivaPc("B");
  check(S.coppia === a && !T.partiti.length && T.avvisi.some(([t]) => t === f.CAMBIO_NO) && f.CAMBIO_NO === "Finisce l'invio in corso, poi puoi cambiare PC",
    `«Usa questo» con la scrittura in volo: niente cambio, e il perché («${f.CAMBIO_NO}»)`);
  // in coda senza collegamento: anche quello conta
  const m = mondo();
  m.S.pcs = [a, b]; m.S.coppia = a; m.S.coda.set("o1", { stato: "coda" });
  check(m.f.scritturaInVolo() === true, "un ordine «In coda» (senza collegamento, parte al ritorno): anche lui");
  m.S.coda.set("o1", { stato: "scaduta" });
  check(m.f.scritturaInVolo() === false, "…scaduto, non più");
  void w;
}
{
  // letture in volo verso A, una che si sta cifrando: al cambio falliscono, e niente parte verso B
  const { S, T, W, f, canaleVerso } = mondo();
  const a = pc("A"), b = pc("B");
  S.pcs = [a, b]; S.coppia = a; S.attivo = "A"; S.canale = canaleVerso("A");
  const r1 = f.chiedi("esiti", { ep: "1" }).catch((e) => e);
  await giri();
  const mandatiA = T.mandati.length;
  W.lento = true;   // (la prossima si sta cifrando quando si cambia)
  const r2 = f.chiedi("cartella", { ep: "1" }).catch((e) => e);
  await giri();
  const finisci = W.lento;
  // una scrittura di cui non si sa (scaduta: il PC non ha risposto in tempo): non tiene fermo il cambio
  S.attese.set(99, { msg: { id: 99, cmd: "terapiaAggiungi", rq: "rq9" }, inviata: true, scaduta: true, t: 0, no: () => {}, si: () => {} });
  check(f.scritturaInVolo() === false, "una scrittura «non si sa» (il PC non ha risposto in tempo) non tiene fermo il cambio");
  await f.attivaPc("B");
  const [e1, e2] = await Promise.all([r1, r2]);
  check(S.coppia === b && e1 && e1.chiusa && e2 && e2.chiusa && S.attese.size === 0, "cambiato su B: le letture per A finiscono «Sessione chiusa» (come alla fine della sessione), nessuna resta");
  typeof finisci === "function" && finisci();
  W.lento = false;
  await giri();
  f.rimanda();
  await giri();
  const versoB = T.mandati.slice(mandatiA).filter((x) => x.verso === "B"), dopoA = T.mandati.slice(mandatiA).filter((x) => x.verso === "A");
  check(!versoB.length && !dopoA.length, `niente di quello che era per A parte dopo il cambio: né verso B (${versoB.length}) né verso A (${dopoA.length}), nemmeno quella che si stava cifrando`);
  // una domanda nuova, dopo il cambio: va a B (e solo lei)
  f.chiedi("pazienti", {}).catch(() => {});
  await giri();
  check(T.mandati.slice(mandatiA).length === 1 && T.mandati[T.mandati.length - 1].verso === "B" && T.mandati[T.mandati.length - 1].m.cmd === "pazienti", "una domanda fatta dopo il cambio va a B");
}

console.log("\npiù PC: «Scollega» di un PC non attivo");
// un PC finto dall'altra parte di una presa finta: la stanza dice «pari», il PC risponde al saluto e a «scollega»
function presaFinta(kPc, { risponde = true } = {}) {
  return class {
    constructor() {
      this.readyState = 1; this.inviati = [];
      presaFinta.ultima = this;
      setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify({ pari: true }) }), 5);
    }
    async send(f) {
      this.inviati.push(f);
      if (!risponde || typeof f === "string") return;
      const b = new Uint8Array(f), h = PC.leggiTestata(b), ch = await PC.chiaviCoppia(kPc);
      if (h.tipo === PC.TIPO.SALUTO_TEL) {
        const m = (await PC.apri(ch.salutoTel, b, PC.TIPO.SALUTO_TEL)).dati, nPc = PC.casuale(16);
        this.canale = PC.canalePc(await PC.chiaviSessione(kPc, PC.daB64u(m.n), nPc));
        this.saluto = m;
        this.onmessage({ data: (await PC.sigilla(ch.salutoPc, PC.TIPO.SALUTO_PC, 0, { v: 1, n: PC.b64u(nPc), eco: m.n })).buffer });
      } else if (h.tipo === PC.TIPO.DATI_TEL && this.canale) {
        const d = await this.canale.decifra(b);
        this.comando = d;
        this.onmessage({ data: (await this.canale.cifra({ re: d.id, ok: true })).buffer });
      }
    }
    close(c) { this.chiusa = c || 1000; }
  };
}
{
  const kB = PC.casuale(32);
  const a = pc("A", { nome: "Studio" }), b = { ...pc("B", { nome: "Box 3" }), k: kB };
  // (la funzione vera usa il WebSocket del mondo: la si fa con lui)
  const m = mondo();
  Object.assign(m.S, { pcs: [a, b], coppia: a, attivo: "A" });
  m.W.WebSocket = presaFinta(kB);
  const F2 = new Function(...Object.keys(m.W), SORG + "\nreturn { dimenticaPcId };")(...Object.values(m.W));
  await F2.dimenticaPcId("B");
  const presa = presaFinta.ultima;
  check(presa && presa.saluto && presa.saluto.dev === "dev-B" && presa.comando && presa.comando.cmd === "scollega" && presa.chiusa === 1000,
    "«Scollega» di un PC non attivo: una sessione breve nella sua stanza (il suo dev), «scollega» cifrato, la presa chiusa subito");
  check(m.S.pcs.map((p) => p.id).join() === "A" && m.T.tolti.join() === "B" && m.T.copieVia.join() === "B" && m.T.avvisi.some(([t, tono]) => t === "«Box 3» scollegato" && tono === "ok") && m.S.coppia === a,
    "…tolto dal telefono (la chiave e la copia), «Box 3» scollegato; l'attivo resta quello");
}
{
  const kB = PC.casuale(32);
  const m = mondo();
  const a = pc("A", { nome: "Studio" }), b = { ...pc("B", { nome: "Box 3" }), k: kB };
  Object.assign(m.S, { pcs: [a, b], coppia: a, attivo: "A" });
  m.W.WebSocket = presaFinta(kB, { risponde: false });
  const src = SORG.replace("const SCOLLEGA_MS = 8e3;", "const SCOLLEGA_MS = 300;");
  check(src !== SORG, "(nella prova l'attesa del PC si accorcia: 8 secondi → 300 ms)");
  const F3 = new Function(...Object.keys(m.W), src + "\nreturn { dimenticaPcId };")(...Object.values(m.W));
  const t0 = Date.now();
  await F3.dimenticaPcId("B");
  check(m.S.pcs.map((p) => p.id).join() === "A" && m.T.tolti.join() === "B" && Date.now() - t0 < 3000
    && m.T.avvisi.some(([t]) => t === "Fatto sul telefono. Su «Box 3» resta «iPhone associato» finché non premi «Scollega l'iPhone» lì"),
    "il PC non risponde: tolto lo stesso dal telefono, e «Fatto sul telefono. Su «Box 3» resta «iPhone associato» finché non premi «Scollega l'iPhone» lì»");
  check(/const SCOLLEGA_MS = 8e3;/.test(APP), "(nell'app l'attesa è di 8 secondi)");
}
{
  // l'attivo: «Scollega» è quello di sempre (lo sa anche il PC, nella sua sessione)
  const m = mondo();
  const a = pc("A"), b = pc("B");
  Object.assign(m.S, { pcs: [a, b], coppia: a, attivo: "A" });
  await m.f.dimenticaPcId("A");
  check(m.T.scollegaAttivo === 1 && m.S.pcs.length === 2, "«Scollega» del PC attivo: la strada di sempre (scollegaAttivo)");
}

console.log(`\ntelefono-multipc: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
