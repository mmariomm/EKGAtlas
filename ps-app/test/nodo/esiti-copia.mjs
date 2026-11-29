#!/usr/bin/env node
/*
 * Le copie degli esiti («letto una volta, subito sul PC e sul telefono»), senza browser: le funzioni VERE
 * lette dai sorgenti (src/core, extension, public/ponte/app.js) e fatte girare con uno stato inventato.
 * Ogni regola ha qui la sua prova; tolta la sua guardia, la prova si rompe. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const leggi = (p) => readFileSync(join(radice, p), "utf8");
const taglia = (src, da, a, nome = da) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${nome}: non trovato`);
  return src.slice(i, j);
};
const H = 3600e3;

// ---------------------------------------------------------------- C1
console.log("\nC1 · salvare un referto non rinfresca l'ora dei valori");
{
  const SR = leggi("ps-app/src/core/14-storico-risultati.js");
  const refertoInScheda = new Function(taglia(SR, "  function refertoInScheda(", "  function unisciStorico(") + "\nreturn refertoInScheda;")();
  const vecchio = { paziente: { nome: "ROSSI MARIO" }, cf: "x", date: [{ label: "29/11/2026 08:00" }], righe: [{ nome: "Hb" }], letto: 1000, rev: 3,
    referti: [{ id: "r1", testo: "vecchio" }, { id: "r2", testo: "altro" }] };
  const n = refertoInScheda(vecchio, { letto: 9e12, referti: [] }, { id: "r1", testo: "nuovo" });
  check(n.letto === 1000, "la scheda c'era: `letto` resta quello dei valori (non «adesso»)");
  check(n.referti[0].testo === "nuovo" && n.referti.filter((r) => r.id === "r1").length === 1 && n.referti[1].id === "r2", "il referto va in testa, una volta sola");
  check(n.righe === vecchio.righe && n.date === vecchio.date, "i valori non si toccano");
  const v = refertoInScheda(null, { letto: 5, referti: [] }, { id: "r9", testo: "t" });
  check(v.letto === 5 && v.referti.length === 1, "scheda nuova: l'ora della scheda vuota, nata adesso");
  const tanti = { letto: 1, referti: Array.from({ length: 45 }, (_, i) => ({ id: "x" + i })) };
  check(refertoInScheda(tanti, null, { id: "y" }).referti.length === 40, "al più 40 referti");
  // chi archivia passa da qui, sul PC e per il telefono: nessuno rimette l'ora di adesso
  const P48 = taglia(leggi("ps-app/src/core/48-panel-esiti.js"), "    async archiviaReferto(", "    async archiviaPrelievo(");
  const P75 = taglia(leggi("ps-app/src/core/75-ponte.js"), "      if (chiave) {\n        await mettiInScheda(", "    const visti = refertiVisti(");
  check(/refertoInScheda\(vecchio, vuota,/.test(P48) && !/referti: referti\.slice\(0, 40\), letto/.test(P48), "il pannello (archiviaReferto) usa refertoInScheda");
  check(/refertoInScheda\(vecchio,/.test(P75), "gli esiti del telefono (ponteEsiti) usano refertoInScheda");
}

console.log(`\nesiti-copia: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
