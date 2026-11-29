#!/usr/bin/env node
/*
 * Gli esiti per il telefono: la lista dell'area NON è la pagina del primo paziente della lista.
 * La lista ha la stessa cornice della pagina del paziente (classify la dice «patient") e i link di
 * tutte le righe: paginaFresca la prendeva per la pagina di chi è in cima (findEpisodeId: il primo
 * link), e il telefono diceva «Nella sua pagina non ci sono prelievi», senza referti e senza leggere.
 * Le funzioni VERE (75-ponte.js, 10-pagine.js, 05-utili.js), con un documento finto. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const leggi = (p) => readFileSync(process.env[`SRC_${p.replace(/\W/g, "_")}`] || join(radice, p), "utf8");
const taglia = (src, da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${da}: non trovato`);
  return src.slice(i, j);
};

// un documento finto: elementi { tag, attr }; querySelector coi selettori semplici che usano classify e findEpisodeIdInDoc
const documento = (els) => ({
  querySelector(sel) {
    for (const s of sel.split(",").map((x) => x.trim())) {
      const m = /^(\w+)((?:\[[\w-]+[*]?="[^"]*"\])*)$/.exec(s);
      if (!m) throw new Error("selettore non previsto: " + s);
      const conds = [...m[2].matchAll(/\[([\w-]+)([*]?)="([^"]*)"\]/g)];
      const el = els.find((e) => e.tag === m[1] && conds.every(([, k, op, v]) => (op ? String(e.attr[k] || "").includes(v) : e.attr[k] === v)));
      if (el) return { getAttribute: (k) => el.attr[k] ?? null };
    }
    return null;
  },
});
const O = "https://g.invalid/sa4pso/restrict/";
// la lista: la cornice del modulo AmbulatorioPSO, e una riga per paziente (ROSSI in cima)
const lista = documento([
  { tag: "form", attr: { name: "AmbulatorioPSO", action: "menuPsoEpisodio.do?ccsForm=AmbulatorioPSO:Edit&MVPG=PsoPazientiAmbulatorio" } },
  { tag: "a", attr: { href: "menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=999001" } },
  { tag: "a", attr: { href: "menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=999002" } },
]);
const sua = documento([
  { tag: "form", attr: { name: "AmbulatorioPSO", action: "menuPsoEpisodio.do?ccsForm=AmbulatorioPSO:Edit&MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=999001" } },
  { tag: "a", attr: { title: "Richieste Laboratorio", href: "menuPsoEpisodio.do?MVPG=PsoRichiestaCreaRcs&EPISODIO_ID=999001" } },
]);

const P75 = leggi("ps-app/src/core/75-ponte.js");
const blocco = taglia(P75, "  const ESITI_FRESCA = ", "  // Gli esiti come il PC li ha già");
const P10 = leggi("ps-app/src/core/10-pagine.js");
const pagine = taglia(P10, "  function classify(", "  // Lab names as they are read");
const P05 = leggi("ps-app/src/core/05-utili.js");
const param = taglia(P05, "  function param(", "  // --- windows-1252");
const con = (document, href, adesso = 5000) => new Function("document", "location", "performance",
  param + pagine + blocco + "\nreturn paginaFresca;")(document, { href }, { now: () => adesso });

console.log("\nesiti-lista · la lista dell'area non è la pagina di chi è in cima");
check(con(lista, O + "menuPso.do?MVPG=PsoPazientiAmbulatorio")("999001") === null,
  "la scheda del medico sulla lista, appena caricata: per ROSSI (la prima riga) NON è la sua pagina — si rilegge la sua");
check(con(lista, O + "menuPso.do?MVPG=PsoPazientiAmbulatorio")("999002") === null, "…né per chi viene dopo");
const f = con(sua, O + "menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=999001")("999001");
check(!!f && f.doc === sua, "la sua pagina, appena caricata: vale (nessuna richiesta in più)");
check(!!con(sua, O + "menuPsoEpisodio.do")("999001"), "la sua pagina con un indirizzo che non dice l'episodio (dopo un modulo): vale, coi link delle sue Richieste");
check(con(sua, O + "menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=999001", 61e3)("999001") === null, "caricata da più di un minuto: si rilegge, come prima");
check(con(sua, O + "menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=999001")("999002") === null, "la pagina di un altro: mai");
// e la pagina riletta dal gestionale che non è la sua (la lista, un avviso): «Referti non letti», mai «non ci sono prelievi»
check(/if \(!paginaDi\(doc, fin, p\.ep\)\) throw /.test(taglia(P75, "  async function ponteEsiti(p) {", "    let st = null;")),
  "ponteEsiti: una pagina riletta che non è la sua non dice niente dei suoi esiti (la nota «Referti non letti»)");

console.log(`\nesiti-lista: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
