#!/usr/bin/env node
/*
 * LA REGOLA delle letture dal gestionale, una sola (serveLab, 16-esiti-carrello.js): da sé i valori si leggono
 * solo se mai letti, se la firma del laboratorio della pagina è cambiata, o se il laboratorio è a metà e
 * l'ultima lettura ha più di 30 minuti; una lettura da sé non riuscita si riprova UNA volta, poi solo a
 * richiesta; un PDF di un altro paziente mai. Le funzioni VERE, fatte girare con uno stato inventato:
 *   (a) la stessa tabella di verità dal pannello del PC (autoCarica) e dal telefono (ponteEsiti → `leggi`);
 *   (b) un laboratorio finito e immutato non si rilegge mai da sé: aprendo, rientrando, ricaricando la scheda,
 *       per un PDF che manca;
 *   (c) una riprova sola, poi a mano; «altro» mai.
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const leggi = (p) => readFileSync(join(radice, p), "utf8");
const taglia = (src, da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${da}: non trovato`);
  return src.slice(i, j);
};
const MIN = 60e3;
const EC = taglia(leggi("ps-app/src/core/16-esiti-carrello.js"), "  const FALLITI = ", "  // Che cosa la pagina dice del laboratorio");
const AUTO = taglia(leggi("ps-app/src/core/50-panel-referti.js"), "    async autoCarica(", "    fermaAuto()");
const P75 = leggi("ps-app/src/core/75-ponte.js");
const LEGGI = taglia(P75, "    if (pagina && !riga?.prec) {", "    // quando il PC li ha letti");

// un PC: la memoria (localStorage del gestionale, condivisa fra le schede), l'orologio, le funzioni vere
function pc() {
  const mem = {};
  let ora = 1_800_000_000_000;
  const store = { get: (k, d) => (k in mem ? JSON.parse(mem[k]) : d), set: (k, v) => { mem[k] = JSON.stringify(v); } };
  const D = class extends Date { static now() { return ora; } };
  const R = new Function("store", "AUTO_CARICA", "Date", "hasExt", "ask", "location",
    EC + "\nreturn { serveLab, riprovaDaSolo, segnaFallito, togliFallito, fallito, labLetto };")(store, "autoCarica.v1", D, () => false, () => {}, { href: "" });
  // una scheda del gestionale sulla pagina del paziente (aprirla, ricaricarla: una scheda nuova, la stessa memoria)
  const scheda = (pag) => {
    const conta = { valori: 0, referti: 0 };
    const metodo = new Function("hasExt", "store", "AUTO_CARICA", "Date", "firmaLab", "document", "location", "refertoTipo", "serveLab", "riprovaDaSolo", "labLetto", "segnaFallito",
      "fallito", "togliFallito", "sleep", "now", "window", `return ({ ${AUTO} });`)(
      () => true, store, "autoCarica.v1", D, () => pag.firma, {}, { href: "" }, (e) => e.tipo, R.serveLab, R.riprovaDaSolo, R.labLetto, R.segnaFallito,
      R.fallito, R.togliFallito, async () => {}, () => "", { addEventListener() {}, removeEventListener() {} });
    return Object.assign(metodo, {
      // (il laboratorio della pagina: a metà, una finestra Risultati; finito, il referto del LIS)
      esiti: [...(pag.lab ? [pag.aMeta ? { kind: "valori", storico: false, tipo: "lab" } : { kind: "referto", id: "L1", tipo: "lab" }] : []), ...(pag.referti || []).map((id) => ({ kind: "referto", id, tipo: "rx" }))],
      refCache: Object.fromEntries((pag.salvati || []).map((id) => [id, 1])),
      epDiQuesta: () => "E7", ordineInCorso: () => false, refreshRefCache: async () => {}, caricaStorico: async () => {}, conPortale: () => true, log() {}, render() {},
      refertiMostrati() { return this.esiti.filter((e) => e.kind === "referto" && e.tipo !== "lab"); },
      caricaValori: async () => { conta.valori++; return pag.riesce !== false; }, caricaReferti: async () => { conta.referti++; },
      conta,
    });
  };
  const apri = async (pag) => { const s = scheda(pag); await s.autoCarica(); return s.conta; };
  // il telefono: la decisione `leggi` di ponteEsiti, vera
  const telefono = (pag) => new Function("pagina", "riga", "referti", "salvati", "refertoTipo", "riprovaDaSolo", "serveLab", "apertoNelTurno", "p",
    `let leggi = "";\n${LEGGI}\nreturn leggi;`)(
    { lab: !!pag.lab, aMeta: !!pag.aMeta, firma: pag.firma }, null, (pag.referti || []).map((id) => ({ id, tipo: "rx" })),
    Object.fromEntries((pag.salvati || []).map((id) => [id, 1])), (e) => e.tipo, R.riprovaDaSolo, R.serveLab, () => true, { ep: "E7" });
  return { R, apri, telefono, avanti: (ms) => { ora += ms; } };
}

console.log("\nregola-letture (a) · la stessa tabella di verità dal PC e dal telefono");
{
  // [cosa, prima (preparazione), la pagina adesso, dopo quanto, si legge?]
  const righe = [
    ["mai letto", () => {}, { lab: true, firma: "F1" }, 0, true],
    ["letto, finito, la stessa firma", (x) => x.R.labLetto("E7", "F1"), { lab: true, firma: "F1" }, 5 * MIN, false],
    ["letto, finito, 3 ore dopo", (x) => x.R.labLetto("E7", "F1"), { lab: true, firma: "F1" }, 180 * MIN, false],
    ["la firma è cambiata (un risultato nuovo)", (x) => x.R.labLetto("E7", "F1"), { lab: true, firma: "F2" }, 1 * MIN, true],
    ["a metà, letto 20 minuti fa", (x) => x.R.labLetto("E7", "F1"), { lab: true, aMeta: true, firma: "F1" }, 20 * MIN, false],
    ["a metà, letto 31 minuti fa", (x) => x.R.labLetto("E7", "F1"), { lab: true, aMeta: true, firma: "F1" }, 31 * MIN, true],
    ["niente laboratorio nella pagina", () => {}, { lab: false, firma: "F0" }, 0, false],
    ["mai letto, fallito un attimo fa", (x) => x.R.segnaFallito("E7", "lab", { firma: "F1" }), { lab: true, firma: "F1" }, 1 * MIN, false],
    ["mai letto, fallito una volta, 2 minuti dopo: la riprova", (x) => x.R.segnaFallito("E7", "lab", { firma: "F1" }), { lab: true, firma: "F1" }, 2 * MIN, true],
    ["fallito due volte: poi solo a mano", (x) => { x.R.segnaFallito("E7", "lab", { firma: "F1" }); x.R.segnaFallito("E7", "lab", { firma: "F1" }); }, { lab: true, firma: "F1" }, 60 * MIN, false],
    ["fallito due volte, poi la pagina cambia: un'altra lettura", (x) => { x.R.segnaFallito("E7", "lab", { firma: "F1" }); x.R.segnaFallito("E7", "lab", { firma: "F1" }); }, { lab: true, firma: "F2" }, 1 * MIN, true],
  ];
  for (const [cosa, prepara, pag, dopo, atteso] of righe) {
    const a = pc(); prepara(a); a.avanti(dopo);
    const sulPc = (await a.apri(pag)).valori === 1;
    const b = pc(); prepara(b); b.avanti(dopo);
    const sulTel = b.telefono(pag) === "nuovi";
    check(sulPc === atteso && sulTel === atteso, `${cosa}: ${atteso ? "si legge" : "non si legge"} (PC ${sulPc ? "legge" : "no"}, telefono ${sulTel ? "«nuovi»" : "niente"})`);
  }
  check(!/PARZ_MS|prima\.lab|prima\.parz/.test(LEGGI) && /serveLab\(p\.ep, pagina\.firma, pagina\.lab, pagina\.aMeta\)/.test(LEGGI),
    "il telefono non ha una sua copia della regola: chiede serveLab");
  check(/const leggiLab = serveLab\(/.test(AUTO) && !/PARZ_MS/.test(AUTO), "il pannello nemmeno");
  check(/serveLab\(ep, firma, lab,/.test(leggi("ps-app/src/core/76-ponte-gestionale.js")), "la scheda dietro del telefono (e il ⟳ del tabellone, via autoCarica) la stessa");
}

console.log("\nregola-letture (b) · un laboratorio finito e immutato non si rilegge mai da sé");
{
  const x = pc();
  const pag = { lab: true, firma: "F1", referti: ["r1"], salvati: [] };
  const c0 = await x.apri(pag);
  check(c0.valori === 1, "(la prima apertura: letto)");
  x.avanti(3 * MIN);
  const c1 = await x.apri(pag);                      // uscito e rientrato
  x.avanti(40 * MIN);
  const c2 = await x.apri(pag);                      // la scheda ricaricata, 40 minuti dopo (scheda nuova, stessa memoria)
  check(c1.valori === 0 && c2.valori === 0, "uscire e rientrare, ricaricare la scheda (anche dopo 40 minuti): nessuna lettura dei valori");
  check(c1.referti === 1, "un PDF che manca: si prende il referto, i valori no");
  check(x.telefono({ ...pag }) === "nuovi" && x.R.serveLab("E7", "F1", true, false) === false,
    "dal telefono, per il PDF che manca: «nuovi», ma la scheda dietro non rilegge i valori (serveLab no; esiti-copia C6)");
  check(x.telefono({ ...pag, salvati: ["r1"] }) === "", "salvato anche lui: niente da leggere, nemmeno dal telefono");
}

console.log("\nregola-letture (c) · una riprova sola, poi a mano; «altro» mai");
{
  const { R, avanti } = pc();
  check(R.riprovaDaSolo("E7", "r1") === true, "mai provato: si prende da sé");
  R.segnaFallito("E7", "r1");
  check(R.riprovaDaSolo("E7", "r1") === false, "fallito adesso: non a ogni apertura");
  avanti(2 * MIN);
  check(R.riprovaDaSolo("E7", "r1") === true, "dopo 2 minuti: la riprova, una");
  R.segnaFallito("E7", "r1");
  avanti(24 * 60 * MIN - MIN);
  check(R.riprovaDaSolo("E7", "r1") === false, "fallita anche la riprova: da sé mai più (solo un tocco o ↻)");
  R.segnaFallito("E7", "r2", { altro: true });
  avanti(60 * MIN);
  check(R.riprovaDaSolo("E7", "r2") === false, "un PDF di un altro paziente: da sé mai");
  const P50 = leggi("ps-app/src/core/50-panel-referti.js");
  check(/\(!auto \|\| riprovaDaSolo\(this\.episodeId, e\.id\)\)/.test(taglia(P50, "    async saveAllReferti(", "    // dopo i valori, i referti")),
    "↻ e il tocco (auto falso) ci provano sempre; solo il caricamento da sé guarda le riprove");
}

console.log("\nregola-letture (d) · il telefono non decide da sé: fa quello che dice il PC, una volta per risposta");
{
  const APP = leggi("public/ponte/app.js");
  const src = taglia(APP, "  function leggiDaSolo(", "  // Visto qui = visto sul PC");
  const S = { esiti: new Map(), occupato: new Set(), scheda: "esiti", vista: { nome: "paziente", ep: "E7" } };
  const chieste = [];
  const leggiDaSolo = new Function("S", "aggiornaValori", src + "\nreturn leggiDaSolo;")(S, (ep, modo) => chieste.push(modo));
  S.esiti.set("E7", { leggi: "nuovi" });
  leggiDaSolo("E7"); leggiDaSolo("E7"); leggiDaSolo("E7", true);   // (e tornando sugli Esiti, e la domanda da sé)
  check(chieste.join() === "auto", `il PC dice «nuovi»: una lettura, non una a ogni ritorno sugli Esiti (${chieste.join() || "nessuna"})`);
  S.esiti.set("E7", { leggi: "" });
  leggiDaSolo("E7");
  check(chieste.length === 1, "il PC non dice niente: niente (nessun orologio del telefono)");
  S.esiti.set("E7", { leggi: "apri" });
  leggiDaSolo("E7", true);
  check(chieste.length === 1, "«apri» solo dopo un tocco: la domanda da sé non apre la pagina");
  leggiDaSolo("E7");
  check(chieste.join() === "auto,apri", "…il tocco sì");
  check(!/DA_SOLO_OGNI|daSolo/.test(APP), "nessun «10 minuti» del telefono");
}

console.log(`\nregola-letture: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
