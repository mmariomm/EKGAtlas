#!/usr/bin/env node
/*
 * (3.99.4) Due parole del telefono, con le funzioni VERE di public/ponte/app.js:
 *   - la pillola dello stato del PC dice il perché intero: «Il gestionale sul PC è chiuso» (fino alla 3.99.3, col taglio a
 *     28 lettere, «Il gestionale sul PC è chius»); la riga va a capo o finisce coi puntini da sé (app.css), intera nel title;
 *   - «… è associato a un altro telefono»: il nome del PC escapato una volta sola (era due: «Box &amp;amp; 3»).
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
// una funzione intera dal sorgente: dalla sua prima riga alla graffa che la chiude (due spazi di rientro)
const funzione = (testa) => { const i = APP.indexOf(testa); if (i < 0) throw new Error("non trovato: " + testa); return APP.slice(i, APP.indexOf("\n  }\n", i) + 4); };
const pezzo = (da, a) => { const i = APP.indexOf(da), j = APP.indexOf(a, i); if (i < 0 || j < i) throw new Error("non trovato: " + da); return APP.slice(i, j); };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const testo = (h) => String(h).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

console.log("\nla pillola dello stato: il perché intero");
{
  const S = { fase: "pronta", ws: { readyState: 1 }, pari: true, erroreLista: "Il gestionale sul PC è chiuso: aprilo", daCopia: 0 };
  const src = funzione("  function statoIcona() {") + pezzo("  const statoPc = () => {", "  // il menu ⋯");
  const f = new Function("S", "inLinea", "collegando", "esc", "hhmm", `${src}\nreturn { statoIcona, statoPc };`)(S, () => true, null, esc, () => "14:32");
  const x = f.statoIcona(), h = f.statoPc();
  check(x.t === "Il gestionale sul PC è chiuso" && testo(h) === "Il gestionale sul PC è chiuso", `«${x.t}» — intera (fino alla 3.99.3: «${"Il gestionale sul PC è chiuso".slice(0, 28)}»)`);
  check(/title="Il gestionale sul PC è chiuso"/.test(h) && /class="stt"/.test(h), "nella riga sotto il titolo (che va a capo o finisce coi puntini), intera anche nel title");
  S.erroreLista = "x".repeat(400);
  check(f.statoIcona().t.length <= 120, "un perché lunghissimo resta una riga ragionevole (al più 120 lettere: poi i puntini)");
}

console.log("\n«… è associato a un altro telefono»: il nome del PC escapato una volta");
{
  const S = { fase: "rifiutato", coppia: { nome: "Box & 3 <OBI>" }, cambio: null, camera: "", pcs: [] };
  const src = funzione("  function piena(") + funzione("  function schermata() {");
  const vuoto = () => "";
  const f = new Function("S", "esc", "nomePc", "ICO", "altroPcBtn", "PASSI", "PC_MAX", "DISP_BTN", "delPc", "scansiona",
    `${src}\nreturn { schermata };`)(S, esc, (p) => (p && p.nome) || "PC", { lucchetto: "", pc: "", croce: "" }, vuoto, "", 5, "", vuoto, vuoto);
  const h = f.schermata();
  const h1 = (/<h1>([^<]*)<\/h1>/.exec(h) || [])[1] || "";
  check(h1 === "«Box &amp; 3 &lt;OBI&gt;» è associato a un altro telefono", `il titolo: ${h1}`);
  check(!/&amp;amp;|&amp;lt;/.test(h), "niente «&amp;amp;» a schermo");
}

console.log(`\ntelefono-parole-intere: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
