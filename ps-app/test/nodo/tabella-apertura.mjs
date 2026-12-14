#!/usr/bin/env node
/*
 * La lettura da sé all'apertura del paziente con la Tabella esami accesa (3.97.1, letturaApertura e
 * tabellaApertura in 54-tabella-esami.js, autoCarica in 50-panel-referti.js). Il medico: «perché gli esami
 * non escono, e devo premere Rileggi?» — la barra diceva «Nessun valore di laboratorio · letti alle 08:59»:
 * l'ora di una lettura riuscita scritta in autoCarica.v1 (la memoria di tutto il PC: anche il telefono, il ⟳,
 * un'altra scheda), con la stessa firma del laboratorio, e la copia di questa scheda vuota. serveLab diceva
 * no, e niente partiva finché non toccava ↻ Rileggi.
 * Le funzioni VERE, con uno stato inventato (niente browser):
 *   (a) la tabella di verità, pura: ogni motivo per leggere e ogni motivo per non farlo;
 *   (b) aprire la pagina (autoCarica dell'avvio, vera): ogni motivo e non-motivo, col pannello aperto, ridotto
 *       alla pill o chiuso (la finestra al passaggio, richiusa) — la stessa decisione;
 *   (c) le ricariche al fuoco del gestionale: mai una seconda lettura per la stessa pagina dalla stessa scheda;
 *       una lettura interrotta dalla ricarica si riprova una volta sola, dopo 2 minuti;
 *   (d) una riga nel Registro a ogni pagina, senza il paziente; la Tabella spenta: la regola di prima, uguale.
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const core = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "core");
const leggi = (f) => readFileSync(join(core, f), "utf8");
const taglia = (src, da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${da}: non trovato`);
  return src.slice(i, j);
};
const T54 = leggi("54-tabella-esami.js");
const PURA = taglia(T54, "  function letturaApertura(", "  // «Apri» solo su un documento");
const APERTURA = taglia(T54, "  const TAB_AUTO = ", "  // Una volta per pagina, dall'avvio");
const EC = taglia(leggi("16-esiti-carrello.js"), "  const FALLITI = ", "  // Che cosa la pagina dice del laboratorio");
const AUTO = taglia(leggi("50-panel-referti.js"), "    async autoCarica(", "    fermaAuto()");
// (Fix 3.99.3) i segni delle letture da sé (del medico, o — soloQui — della scheda): i metodi veri del pannello
const QUI = taglia(leggi("50-panel-referti.js"), "    // (Fix 3.99.3) Il segno delle letture da sé", "    // (la Tabella esami, 54: la decisione all'apertura");
const MIN = 60e3;
const { letturaApertura } = new Function(`${PURA}\nreturn { letturaApertura };`)();

console.log("\ntabella-apertura (a) · la tabella di verità");
{
  const base = { labInPagina: true, conPortale: true, riprova: true, firma: "F1", ora: 1_000_000 };
  const righe = [
    ["la regola di sempre (serveLab: mai letti, la firma cambiata, a metà da 30 minuti)", { serve: true }, true, "serve"],
    ["mai letto niente di questo episodio, copia vuota", { lettoMai: true }, true, "mai"],
    ["letti altrove (o letti senza niente), la pagina ha del laboratorio, la copia di qui no", { copiaValori: false }, true, "manca"],
    ["la copia ha i valori, ma la pagina ha un risultato chiesto dopo", { copiaValori: true, nuoviDopo: 1 }, true, "nuovo"],
    ["la copia ha i valori, niente di nuovo", { copiaValori: true }, false, "niente"],
    ["niente laboratorio nella pagina, letti: niente", { labInPagina: false, copiaValori: false }, false, "vuota"],
    ["niente laboratorio nella pagina e nessun portale", { labInPagina: false, conPortale: false, lettoMai: true }, false, "nulla"],
    ["fallita due volte: solo ↻", { riprova: false, copiaValori: false }, false, "riprova"],
    ["già letta da questa scheda per questa pagina (una ricarica)", { copiaValori: false, segno: { firma: "F1", stato: "fatta", ts: 0 } }, false, "fatta"],
    ["già letta da questa scheda, ma la pagina è cambiata (serveLab)", { serve: true, segno: { firma: "F0", stato: "fatta", ts: 0 } }, true, "serve"],
    ["una lettura partita un minuto fa da questa scheda (la ricarica l'ha interrotta)", { serve: true, segno: { firma: "F1", stato: "corre", ts: 1_000_000 - MIN, n: 1 } }, false, "corre"],
    ["…interrotta 3 minuti fa: la riprova, una", { copiaValori: false, segno: { firma: "F1", stato: "corre", ts: 1_000_000 - 3 * MIN, n: 1 } }, true, "manca"],
    ["…interrotta due volte: basta", { copiaValori: false, segno: { firma: "F1", stato: "corre", ts: 0, n: 2 } }, false, "corre"],
    ["fallita una volta da questa scheda: decide la riprova di sempre", { copiaValori: false, segno: { firma: "F1", stato: "fallita", ts: 0 } }, true, "manca"],
  ];
  for (const [cosa, x, leggiAtteso, codice] of righe) {
    const d = letturaApertura({ ...base, ...x });
    check(d.leggi === leggiAtteso && d.codice === codice, `${cosa}: ${leggiAtteso ? "legge" : "no"} (${d.codice})`);
  }
}

// ---- un PC: la memoria condivisa (localStorage), una scheda (sessionStorage: resta alle ricariche), l'orologio
function pc() {
  const mem = {};
  let ora = 1_800_000_000_000;
  const magazzino = (m) => ({ get: (k, d) => (k in m ? JSON.parse(m[k]) : d), set: (k, v) => { m[k] = JSON.stringify(v); return true; }, del: (k) => { delete m[k]; } });
  const store = magazzino(mem);
  const D = class extends Date { static now() { return ora; } };
  const R = new Function("store", "AUTO_CARICA", "Date", "hasExt", "ask", "location", EC + "\nreturn { serveLab, riprovaDaSolo, segnaFallito, togliFallito, fallito, labLetto, RIPROVA_MS };")(
    store, "autoCarica.v1", D, () => false, () => {}, { href: "" });
  const schede = new Map();
  const tabDi = (n) => { if (!schede.has(n)) schede.set(n, {}); return magazzino(schede.get(n)); };
  // Una pagina che si apre (o si ricarica) nella scheda `scheda`: il pannello nello stato `pannello`, la Tabella
  // accesa o no, la pagina `pag`, la copia `copia` (quello che datiEsiti vede: valori sì/no, e quando letti).
  async function apri({ pag, copia = { valori: false }, pannello = "pill", tabella = true, scheda = 1, interrompi = false, due = false }) {
    const tabStore = tabDi(scheda);
    const righe = [];
    const T = new Function("tabellaAccesa", "extPersa", "tabellaPossibile", "now", "hhmm", "TABELLONE", "tabStore", "refertoTipo", "riprovaDaSolo", "RIPROVA_MS",
      "Date", `${PURA}\n${APERTURA}\nreturn { tabellaApertura, tabellaAperturaFine };`)(
      () => tabella, () => false, () => true, () => "10:00", (t) => new Date(t).toISOString().slice(11, 16), false, tabStore, (e) => e.tipo, R.riprovaDaSolo, R.RIPROVA_MS, D);
    const conta = { valori: 0, referti: 0 };
    let via = null;
    const metodi = new Function("hasExt", "store", "AUTO_CARICA", "Date", "firmaLab", "document", "location", "refertoTipo", "serveLab", "riprovaDaSolo", "labLetto",
      "segnaFallito", "fallito", "togliFallito", "sleep", "now", "window", "INFERMERIA", `return ({ ${AUTO} });`)(
      () => true, store, "autoCarica.v1", D, () => pag.firma, {}, { href: "" }, (e) => e.tipo, R.serveLab, R.riprovaDaSolo, R.labLetto, R.segnaFallito,
      R.fallito, R.togliFallito, async () => {}, () => "10:00", { addEventListener: (t, f) => { if (t === "pagehide") via = f; }, removeEventListener() {} }, false);
    Object.setPrototypeOf(metodi, new Function("store", "AUTO_CARICA", "tabStore", "AUTO_QUI", "FALLITI_QUI", "PARZ_MS", "RIPROVA_MS",
      "serveLab", "riprovaDaSolo", "labLetto", "segnaFallito", "fallito", "togliFallito", `return class { ${QUI} };`)(store, "autoCarica.v1", tabStore, "autoCarica.qui.v1", "autoFalliti.qui.v1",
      30 * 60e3, R.RIPROVA_MS, R.serveLab, R.riprovaDaSolo, R.labLetto, R.segnaFallito, R.fallito, R.togliFallito).prototype);
    const p = Object.assign(metodi, {
      // (il laboratorio della pagina: a metà, una finestra Risultati; finito, il referto del LIS)
      esiti: pag.lab ? [{ kind: pag.aMeta ? "valori" : "referto", id: "L1", tipo: "lab", storico: false, ts: pag.tsLab || 0 }] : [],
      collapsed: pannello !== "aperto", fissata: pannello === "aperto", refCache: {}, storico: copia.valori ? { righe: [1], letto: copia.letto || 0 } : null,
      // (le finestre Risultati mai lette: la regola «finestre» della 3.98.7 la prova tabella-completa.mjs; qui nessuna)
      finestreMancanti: () => [], rottiTab: new Set(),
      epDiQuesta: () => "E7", epLettura: () => "E7", soloQui: () => false, ordineInCorso: () => false, refreshRefCache: async () => {}, caricaStorico: async () => {}, conPortale: () => pag.portale !== false,
      log: (x) => righe.push(x), render() {}, refertiMostrati: () => [], risKey: (id) => `ris.E7.${id}`, datiEsiti: () => (copia.valori ? { righe: [1] } : null),
      caricaValori: async () => {
        conta.valori++;
        if (interrompi) { via && via(); return false; }   // (la pagina se ne va a metà: la ricarica al fuoco)
        if (pag.trova) copia.valori = true;
        return pag.riesce !== false;
      },
      caricaReferti: async () => { conta.referti++; },
      // (i due ponti del pannello verso la Tabella, com'è scritto in 50: controllati sotto, in (d))
      aperturaTabella(x) { return T.tabellaApertura(this, x); },
      aperturaFine(ep, firma, letto) { T.tabellaAperturaFine(ep, firma, letto); },
    });
    await p.autoCarica({ apertura: true });
    if (due) await p.autoCarica({ apertura: true });
    const tab = righe.filter((x) => /Tabella esami: lettura all'apertura/.test(x));
    return { ...conta, righe, tab, p };
  }
  return { R, apri, avanti: (ms) => { ora += ms; }, ora: () => ora, store };
}
const STATI = ["aperto", "pill", "chiuso"];

console.log("\ntabella-apertura (b) · aprire la pagina, in ogni stato del pannello");
{
  // [cosa, preparazione, la pagina, la copia, legge?]
  const righe = [
    ["mai letti, la copia vuota", () => {}, { lab: true, firma: "F1" }, { valori: false }, true],
    ["mai letti, niente laboratorio nella pagina: il portale, una volta", () => {}, { lab: false, firma: "F0" }, { valori: false }, true],
    ["letti alle 08:59 (altrove), la stessa firma, la copia di questa scheda vuota (la foto)", (x) => x.R.labLetto("E7", "F1"), { lab: true, firma: "F1" }, { valori: false }, true],
    ["un risultato nuovo nella pagina (la firma cambiata), la copia piena", (x) => x.R.labLetto("E7", "F1"), { lab: true, firma: "F2" }, { valori: true }, true],
    ["la regola a metà: letti 31 minuti fa", (x) => { x.R.labLetto("E7", "F1"); x.avanti(31 * MIN); }, { lab: true, aMeta: true, firma: "F1" }, { valori: true }, true],
    ["la copia piena, letta prima di un risultato chiesto dopo", (x) => x.R.labLetto("E7", "F1"), { lab: true, firma: "F1", nuovo: true }, { valori: true, vecchia: true }, true],
    ["la copia piena, niente di nuovo", (x) => x.R.labLetto("E7", "F1"), { lab: true, firma: "F1" }, { valori: true }, false],
    ["a metà, letti 20 minuti fa", (x) => { x.R.labLetto("E7", "F1"); x.avanti(20 * MIN); }, { lab: true, aMeta: true, firma: "F1" }, { valori: true }, false],
    ["letti senza niente, niente laboratorio nella pagina", (x) => x.R.labLetto("E7", "F0"), { lab: false, firma: "F0" }, { valori: false }, false],
    ["mai letti, ma né laboratorio né portale: niente da leggere", () => {}, { lab: false, firma: "F0", portale: false }, { valori: false }, false],
    ["fallita due volte: solo ↻", (x) => { x.R.segnaFallito("E7", "lab", { firma: "F1" }); x.R.segnaFallito("E7", "lab", { firma: "F1" }); }, { lab: true, firma: "F1" }, { valori: false }, false],
  ];
  for (const [cosa, prepara, pag, copia, atteso] of righe) {
    const esiti = [];
    for (const pannello of STATI) {
      const x = pc(); prepara(x);
      // (la copia: letta adesso; «vecchia»: letta un'ora fa, e il risultato chiesto dopo)
      const letto = copia.vecchia ? x.ora() - 60 * MIN : x.ora();
      const muro = (t) => t - new Date(t).getTimezoneOffset() * 60e3;
      const r = await x.apri({ pag: { ...pag, tsLab: pag.nuovo ? muro(letto) + 10 * MIN : 0 }, copia: { ...copia, letto }, pannello });
      esiti.push(`${pannello} ${r.valori}${r.tab.length === 1 ? "" : ` (${r.tab.length} righe)`}`);
      if (pannello === "pill") check(r.tab.length === 1 && /pannello ridotto alla pill/.test(r.tab[0]) && (atteso ? / — sì/ : / — no/).test(r.tab[0]),
        `  …e il Registro lo dice, una riga: «${r.tab[0] ? r.tab[0].replace(/^.*lettura all'apertura — /, "") : "—"}»`);
    }
    const tutti = esiti.every((e) => e.endsWith(` ${atteso ? 1 : 0}`));
    check(tutti, `${cosa}: ${atteso ? "legge, una volta" : "non legge"} — aperto, ridotto alla pill, chiuso uguali (${esiti.join(" · ")})`);
  }
}

console.log("\ntabella-apertura (c) · le ricariche al fuoco: mai due volte la stessa pagina");
{
  // la foto: letti altrove, la copia di questa scheda vuota; la lettura non trova niente (il portale vuoto)
  const x = pc(); x.R.labLetto("E7", "F1");
  const pag = { lab: true, firma: "F1" };
  const a = await x.apri({ pag });
  x.avanti(10e3);
  const b = await x.apri({ pag });   // il gestionale si ricarica prendendo il fuoco
  x.avanti(40 * MIN);
  const c = await x.apri({ pag });   // …e ancora, 40 minuti dopo: niente è cambiato
  check(a.valori === 1 && b.valori === 0 && c.valori === 0, `letta all'apertura; le ricariche dopo (10 s, 40 min) non la ripetono (${a.valori}, ${b.valori}, ${c.valori})`);
  check(/già letta da questa scheda/.test(b.tab[0] || ""), `il Registro dice perché no («${(b.tab[0] || "").replace(/^.*— /, "")}»)`);
  const d = await x.apri({ pag: { ...pag, firma: "F2" } });
  check(d.valori === 1, "la pagina cambia (un risultato nuovo): si legge, una volta");
  const e = await x.apri({ pag, scheda: 2 });
  check(e.valori === 1, "un'altra scheda, la sua copia vuota: la sua lettura, una (la copia è per scheda)");
  // una pagina sola, due chiamate dell'avvio (l'ordine finito che la rimette in moto): una lettura
  const y = pc();
  const f = await y.apri({ pag, due: true });
  check(f.valori === 1 && f.tab.length === 1, `una pagina: al più una lettura da sé, una riga (${f.valori}, ${f.tab.length})`);
}
{
  // la ricarica a metà lettura
  const x = pc();
  const pag = { lab: true, firma: "F1" };
  const a = await x.apri({ pag, interrompi: true });
  x.avanti(30e3);
  const b = await x.apri({ pag, interrompi: true });
  x.avanti(3 * MIN);
  const c = await x.apri({ pag, interrompi: true });
  x.avanti(3 * MIN);
  const d = await x.apri({ pag });
  check(a.valori === 1 && b.valori === 0 && c.valori === 1 && d.valori === 0,
    `interrotta dalla ricarica: non subito (30 s), una riprova dopo 2 minuti, poi basta (${a.valori}, ${b.valori}, ${c.valori}, ${d.valori})`);
  check(/già partita da questa scheda/.test(b.tab[0] || "") && /già partita/.test(d.tab[0] || ""), "il Registro lo dice");
}
{
  // la lettura non riesce: la barra lo dice (col perché e «↻ Riprova»), una riprova sola dopo 2 minuti
  const x = pc();
  const pag = { lab: true, firma: "F1", riesce: false };
  const a = await x.apri({ pag });
  check(a.valori === 1 && a.p._autoEsito === "Valori non letti", `non riuscita: l'esito per la barra («${a.p._autoEsito}»)`);
  const b = await x.apri({ pag });
  x.avanti(2 * MIN + 1);
  const c = await x.apri({ pag });
  x.avanti(10 * MIN);
  const d = await x.apri({ pag });
  check(b.valori === 0 && c.valori === 1 && d.valori === 0, `poi una riprova dopo 2 minuti, e basta (${b.valori}, ${c.valori}, ${d.valori})`);
  check(/non è riuscita due volte/.test(d.tab[0] || ""), "il Registro dice perché no");
}

console.log("\ntabella-apertura (d) · il Registro, e la Tabella spenta");
{
  const x = pc(); x.R.labLetto("E7", "F1");
  const r = await x.apri({ pag: { lab: true, firma: "F1" }, pannello: "aperto" });
  const riga = r.tab[0] || "";
  check(/Tabella esami: lettura all'apertura — sì: la pagina ha del laboratorio che la copia di questa scheda non ha · pannello aperto · copia vuota · ultima lettura riuscita \d\d:\d\d · laboratorio nella pagina sì · portale sì$/.test(riga),
    `una riga corta, nessun dato del paziente («${riga.replace(/^10:00 {2}/, "")}»)`);
  check(r.righe.some((x) => /apertura: carico da solo i valori \(la pagina ha del laboratorio/.test(x)), "e la riga di sempre dice cosa carica");
  const y = pc(); y.R.labLetto("E7", "F1");
  const s = await y.apri({ pag: { lab: true, firma: "F1" }, tabella: false });
  check(s.valori === 0 && s.tab.length === 0, "Tabella spenta: la regola di prima (serveLab), nessuna riga nuova");
  const z = pc();
  const t = await z.apri({ pag: { lab: true, firma: "F1" }, tabella: false });
  check(t.valori === 1, "Tabella spenta, mai letti: si legge come prima");
}
{
  // la barra: «Leggo…» mentre legge; «Non ancora letti» / «Nessun valore di laboratorio» + «letti alle»; l'esito della lettura da sé
  const barra = taglia(T54, "  function tabellaBarra(", "  // L'intestazione del corpo");
  check(/busy && !m\.st \? "Leggo…" : m\.mai \? "Non ancora letti"/.test(barra), "la barra: «Leggo…» mentre legge, poi «Non ancora letti» se mai letti");
  check(/const esito = \(TB && TB\.esito\) \|\| m\.autoEsito/.test(barra), "la barra: l'errore della lettura da sé, col perché e «↻ Riprova»");
  const modello = taglia(T54, "  function tabellaModello(", "  // La barra, sempre in vista");
  check(/Math\.max\(oraCopiaLab\(panel\)/.test(modello) && !/panel\.storico\?\.letto/.test(modello),
    "«letti alle»: mai l'ora di una scheda nata da un referto archiviato (oraCopiaLab), solo letture del laboratorio");
  const carica = taglia(T54, "  async function tabellaCarica(", "  // «Apri»: la copia salvata");
  check(/await panel\.caricaValori\(\)/.test(carica) && !/tabellaApertura|letturaApertura/.test(carica), "«↻ Rileggi» legge sempre: nessuna regola davanti");
  check(/aperturaTabella\(x\) \{ return tabellaApertura\(this, x\); \}/.test(leggi("50-panel-referti.js")) && /aperturaFine\(ep, firma, letto\) \{ tabellaAperturaFine\(ep, firma, letto\); \}/.test(leggi("50-panel-referti.js")),
    "il pannello passa alla Tabella (aperturaTabella, aperturaFine), come qui");
  const A80 = leggi("80-avvio.js");
  check(/panel\.autoCarica\(\{ apertura: true(, \.\.\.\(panel\.soloEsami \? \{ referti: false \} : \{\}\))? \}\)/.test(A80) && /tabellaAperturaNo\(panel,/.test(A80), "l'avvio della pagina chiede la decisione, e dice perché no quando non legge da sé");
}

console.log(`\ntabella-apertura: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
