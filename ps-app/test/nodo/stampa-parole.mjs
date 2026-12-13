#!/usr/bin/env node
/*
 * Le parole della stampa, senza browser (le funzioni VERE lette dai sorgenti): il chip di una stazione che si è
 * tolta da sola, la partenza dell'etichetta libera, e il titolo di «forse stampate» che è uno solo.
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const leggi = (p) => readFileSync(join(radice, p), "utf8");
const fra = (src, da, a) => { const i = src.indexOf(da), j = src.indexOf(a, i + 1); if (i < 0 || j < 0) throw new Error("non trovato: " + da); return src.slice(i, j); };

// ---------------------------------------------------------------- 1
console.log("\nil chip dopo una stazione che si è tolta da sola (42-panel-classe.js, 53-panel-finestra.js)");
{
  const src = leggi("ps-app/src/core/42-panel-classe.js");
  const corpo = fra(src, "    // La stazione di stampa (le stampanti dell'infermeria, su un altro PC", "    // Le scelte stanno nella memoria");
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const Classe = new Function("esc", "ICO", "hasExt", "chrome", `return class { ${corpo} };`)(esc, { stampante: "🖨" }, () => true, {});
  const testo = (h) => h.replace(/<[^>]+>/g, "|").split("|").filter(Boolean).join("");
  const avviso = "Infermeria si è tolta da sola: ora si stampa su questo PC";
  const p = new Classe();
  p.stampaAuto = { s: { etichette: "Z", a4: "A", dove: "qui" }, esito: null, sta: null, avviso };
  check(testo(p.chipStampa()) === "🖨Infermeria si è tolta: ora Questo PC · locale" && / tolta"/.test(p.chipStampa()),
    `finché non si tocca: «${testo(p.chipStampa())}», in ambra (classe «tolta»)`);
  p.staAvvisoVisto = true;   // (il tocco sul chip: 53-panel-finestra.js)
  check(testo(p.chipStampa()) === "🖨Questo PC · locale" && !/ tolta"/.test(p.chipStampa()), `dopo il tocco: il chip di sempre, «${testo(p.chipStampa())}»`);
  check(/this\.staPop = !this\.staPop; this\.staAvvisoVisto = true;/.test(leggi("ps-app/src/core/53-panel-finestra.js")), "il tocco sul chip segna l'avviso visto");
  const q = new Classe();
  q.stampaAuto = { s: null, esito: null, sta: null, avviso };
  check(testo(q.chipStampa()) === "🖨Infermeria si è tolta: ora Questo PC · col dialogo", `senza stampanti scelte si apre il dialogo, e il chip lo dice («${testo(q.chipStampa())}»)`);
  q.staAvvisoVisto = true;
  check(testo(q.chipStampa()) === "🖨Questo PC · col dialogo", "…e dopo il tocco: «Questo PC · col dialogo»");
}

// ---------------------------------------------------------------- 2
console.log("\nl'etichetta libera parte da dove stampa già il resto (51-panel-schede.js, public/ponte/app.js)");
{
  const corpo = fra(leggi("ps-app/src/core/51-panel-schede.js"), "    etiDestIniziale(d)", "    etiPronta()");
  const Classe = new Function(`return class { ${corpo} };`)();
  const pc = (dove) => Object.assign(new Classe(), { stampaDove: () => dove });
  const due = { qui: "Zebra ZD421", stazione: "Infermeria" };
  check(pc("stazione").etiDestIniziale(due) === "stazione" && pc("qui").etiDestIniziale(due) === "qui", "PC: con due posti, parte dalla scelta della stampantina (stazione o questo PC)");
  check(pc("stazione").etiDestIniziale({ qui: "Zebra ZD421" }) === "qui" && pc("qui").etiDestIniziale({ stazione: "Infermeria" }) === "stazione" && pc("qui").etiDestIniziale({}) === "",
    "PC: se lì non c'è una stampante, la prima che c'è; se non ce n'è nessuna, niente");
  const APP = leggi("public/ponte/app.js");
  const etiDestIniziale = new Function(fra(APP, "  const etiDestIniziale", "\n  const etiMisura") + "\nreturn etiDestIniziale;")();
  check(etiDestIniziale(["qui", "stazione", "entrambi"], "stazione") === "stazione" && etiDestIniziale(["qui", "stazione", "entrambi"], "qui") === "qui" && etiDestIniziale(["stazione"], "qui") === "stazione" && etiDestIniziale([], "qui") === "",
    "telefono: la scelta globale se tra le disponibili, se no la prima");
  check(/const ETI_DOVE = \{ qui: "PC · locale"/.test(APP) && /Tutt'e due/.test(APP) && /Questo PC · Etichette: \$\{d\.quiNome \|\| d\.qui\}/.test(leggi("ps-app/src/core/51-panel-schede.js")),
    "le stesse parole del chip («PC · locale» sul telefono; sul PC «Questo PC · Etichette: <stampante, col nome dato dal medico>», 3.98.5); «Tutt'e due» resta");
}

// ---------------------------------------------------------------- 3
console.log("\n«forse stampate»: un titolo solo (bg.js, 70-stampa.js)");
{
  const bg = leggi("ps-app/extension/bg.js"), st = leggi("ps-app/src/core/70-stampa.js");
  const daBg = new Function("etichette", "su", "ignoti", "return " + fra(bg, "const forse = ", ", guarda = ").slice("const forse = ".length))
  const sulTelefono = (et, dove) => daBg(() => et, () => dove, []);
  const titoloForse = new Function(fra(st, "  const titoloForse = ", "\n  const invitoForse").replace("  const titoloForse = ", "return ") + "\n")();
  const invitoForse = new Function(fra(st, "  const invitoForse = ", "\n\n").replace("  const invitoForse = ", "return ") + "\n")();
  for (const [et, dove] of [[true, "su Zebra ZD421"], [false, "su HP LaserJet A4"], [true, "in Infermeria"], [false, "in Infermeria"]]) {
    check(sulTelefono(et, dove) === titoloForse(et, dove), `«${titoloForse(et, dove)}»: lo stesso su bg.js (PC e telefono) e in striscia (70-stampa.js)`);
  }
  check(invitoForse(true) === "guarda lì prima di ristamparle" && /guarda lì prima di ristampar\$\{etichette\(ignoti\) \? "le" : "lo"\}/.test(bg), "…e un invito solo: «guarda lì prima di ristamparle»");
  check(!/Esito della stampa sconosciuto|Esito sconosciuto \$\{su/.test(bg + st), "non resta il vecchio «esito sconosciuto» nei posti cambiati");
}

console.log(`\n${ko ? "STAMPA-PAROLE: " + ko + " NON VANNO" : "STAMPA-PAROLE: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
