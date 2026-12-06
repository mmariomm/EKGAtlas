#!/usr/bin/env node
/*
 * La «Tabella esami» nella pagina del paziente (src/core/54-tabella-esami.js), la logica pura, senza browser:
 *  · il punto: dopo la tabella dei filtri del diario (#ConsegneFiltro) e prima della tabella che la segue, nello
 *    stesso genitore, mai dentro un <form>; se la pagina non è così, niente (null);
 *  · il riassunto della barra: «6 fuori norma · 1 nuovo · 2 referti · 1 in corso», gli zeri no;
 *  · «Apri» solo su un referto già salvato da questo PC, e solo con l'estensione;
 *  · l'altezza: quella del contenuto, mai sotto quella già avuta, mai sopra il tetto;
 *  · la prima apertura senza dati: UNA crescita, quando finisce la prima lettura automatica; con i dati già in memoria, nessuna.
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "core", "54-tabella-esami.js"), "utf8");
const pezzo = (da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error("non trovato: " + da);
  return src.slice(i, j);
};
const codice = [
  pezzo("  const TAB_TETTO_PX", "\n  let TB"),
  'const TAB_ID = "psassist-tabella";',
  pezzo("  function puntoTabella(", "  // dove il riquadro può esserci"),
].join("\n");
const { puntoTabella, riassuntoTabella, apribileTabella, altezzaTabella, crescitaPrima, TAB_TETTO_PX } = new Function(
  `${codice}\nreturn { puntoTabella, riassuntoTabella, apribileTabella, altezzaTabella, crescitaPrima, TAB_TETTO_PX };`)();

// ---- un DOM piccolo: quanto basta a puntoTabella
function el(tag, { id = "", parent = null } = {}) {
  const n = { nodeType: 1, tagName: tag.toUpperCase(), id, parentNode: parent, children: [], nextElementSibling: null };
  n.closest = (sel) => {
    for (let x = n; x && x.nodeType === 1; x = x.parentNode) if (x.tagName === sel.toUpperCase()) return x;
    return null;
  };
  if (parent) {
    const prima = parent.children[parent.children.length - 1];
    if (prima) prima.nextElementSibling = n;
    parent.children.push(n);
  }
  return n;
}
function pagina({ dentroForm = false, dopo = "table", altroGenitore = false, nostro = false, senzaFiltro = false } = {}) {
  const radice = el("body");
  const contenitore = dentroForm ? el("form", { parent: el("td", { parent: radice }) }) : el("td", { parent: radice });
  el("form", { parent: contenitore, id: "AmbulatorioPSO" });
  const filtri = el("table", { parent: contenitore });
  const f = senzaFiltro ? null : el("form", { parent: filtri, id: "ConsegneFiltro" });
  if (nostro) el("div", { parent: contenitore, id: "psassist-tabella" });
  const lista = altroGenitore ? el("table", { parent: el("div", { parent: radice }) }) : dopo ? el(dopo, { parent: contenitore }) : null;
  return { doc: { getElementById: (id) => (id === "ConsegneFiltro" ? f : null) }, filtri, lista };
}

console.log("il punto d'inserimento");
{
  const p = pagina(), r = puntoTabella(p.doc);
  check(r && r.filtri === p.filtri && r.dopo === p.lista, "fra la tabella dei filtri del diario e la tabella dopo (la lista)");
}
{
  const p = pagina({ nostro: true }), r = puntoTabella(p.doc);
  check(r && r.dopo === p.lista, "il nostro ospite già al suo posto non conta: si guarda la tabella dopo");
}
check(puntoTabella(pagina({ senzaFiltro: true }).doc) === null, "senza #ConsegneFiltro: niente");
check(puntoTabella(pagina({ dentroForm: true }).doc) === null, "dentro un <form>: niente");
check(puntoTabella(pagina({ dopo: "div" }).doc) === null, "dopo i filtri non c'è una tabella: niente");
check(puntoTabella(pagina({ dopo: null }).doc) === null, "dopo i filtri non c'è niente: niente");
check(puntoTabella(pagina({ dopo: null, altroGenitore: true }).doc) === null, "la lista in un altro genitore: niente");

console.log("il riassunto della barra");
check(riassuntoTabella({ fuori: 6, nuovi: 1, referti: 2, inCorso: 1 }) === "6 fuori norma · 1 nuovo · 2 referti · 1 in corso", "tutto");
check(riassuntoTabella({ fuori: 0, nuovi: 3, referti: 1, inCorso: 0 }) === "3 nuovi · 1 referto", "gli zeri no, i plurali giusti");
check(riassuntoTabella({}) === "nessun esame", "niente: «nessun esame»");
check(/<b class="f">2 fuori norma<\/b>/.test(riassuntoTabella({ fuori: 2, nuovi: 1 }, true)) && /<span class="nw">1 nuovo<\/span>/.test(riassuntoTabella({ fuori: 2, nuovi: 1 }, true)),
  "in HTML: i fuori norma e i nuovi marcati");

console.log("«Apri» solo sul salvato");
check(apribileTabella("r1", { r1: 4096 }, true) === true, "salvato, con l'estensione: sì");
check(apribileTabella("r2", { r1: 4096 }, true) === false, "non salvato: no");
check(apribileTabella("r1", { r1: 4096 }, false) === false, "senza estensione: no");
check(apribileTabella("r1", null, true) === false, "nessuna memoria dei salvati: no");

console.log("l'altezza");
check(altezzaTabella(300, 0, 900) === 300, "quella del contenuto");
check(altezzaTabella(300, 480, 900) === 480, "mai sotto quella già avuta da questo episodio");
check(altezzaTabella(1200, 0, 900) === 900, "mai sopra il tetto (il resto scorre dentro)");
check(altezzaTabella(10, 0, 900) >= 64, "mai un corpo schiacciato");
check(TAB_TETTO_PX >= 900, "il tetto è generoso");

console.log("la prima apertura: una crescita sola");
{
  // al montaggio niente dati: la lettura automatica parte, gira, finisce → una crescita; poi mai più
  let s = { attesa: true, visto: false }, crescite = 0;
  for (const auto of [false, false, true, true, true, false, false, true, false, false]) {
    const r = crescitaPrima(s, auto);
    s = r.s; if (r.cresci) crescite++;
  }
  check(crescite === 1, `senza dati al montaggio: una crescita, alla fine della prima lettura (got ${crescite})`);
  // la crescita arriva proprio quando la lettura finisce, non prima
  let t = { attesa: true, visto: false };
  t = crescitaPrima(t, true).s;
  check(crescitaPrima(t, true).cresci === false && crescitaPrima(t, false).cresci === true, "mentre legge no, appena finito sì");
  // dati già in memoria al montaggio: niente crescita, mai
  let u = { attesa: false, visto: false }, n = 0;
  for (const auto of [true, false, true, false]) { const r = crescitaPrima(u, auto); u = r.s; if (r.cresci) n++; }
  check(n === 0, "con i dati già in memoria: nessuna crescita");
  check(crescitaPrima({ attesa: true, visto: false }, false).cresci === false, "una lettura mai partita non fa crescere niente");
}

console.log(`\n${ok} ok, ${ko} rotte`);
process.exit(ko ? 1 : 0);
