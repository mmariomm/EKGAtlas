#!/usr/bin/env node
/*
 * La vista «Compatta» dei valori (src/core/48b-esiti-compatta.js), senza browser: il frammento VERO,
 * con le funzioni d'appoggio ridotte all'osso (qui si provano le colonne e i marchi, non le sigle).
 *  · lo stesso prelievo sta nella stessa colonna in ogni sezione (anche dove lì non ha valori);
 *  · un valore fuori range è segnato (rosso, freccia), uno nel range no;
 *  · un valore sta sempre sulla riga del SUO esame;
 *  · l'interruttore: «classica» (o una Compatta che inciampa) torna a tabellaStorico.
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "core", "48b-esiti-compatta.js"), "utf8")
  .replace(/^(?:\/\/@[^\n]*\n)+/, "");
const mem = {};
const appoggi = {
  store: { get: (k, d) => (k in mem ? mem[k] : d), set: (k, v) => { mem[k] = v; return true; } },
  righeTabella: (x) => x, sigleAmbigue: () => new Set(), siglaCurata: () => true, chiaveAmbigua: (r) => r.nome,
  raggruppaStorico: (righe) => [...new Set(righe.map((r) => r.gruppo))].map((nome) => ({ nome, righe: righe.filter((r) => r.gruppo === nome) })),
  provenienze: () => ({ segno: (x) => (x.esame === "POC" ? "*" : ""), solita: "LAB" }), unitaChiara: (um) => um, chiaveCol: (c) => c.label, valKey: (n) => String(n).toLowerCase(),
  eEga: (e) => /EMOGAS/i.test(e || ""), sigla: (n) => n, esc: (s) => String(s),
  rigaGrezza: () => false, etichettaRiga: (r) => r.etichetta || r.nome,
  frecciaDi: (s) => (s ? (s < 0 ? "↓" : "↑") : ""), testoAltro: (a) => (a && a.v ? `portale ${a.v}` : ""),
};
const Panel = new Function(...Object.keys(appoggi), `return class {\n${src}\n};`)(...Object.values(appoggi));
const panel = Object.assign(new Panel(), { soloAlterati: false, tabellaStorico: () => ({ html: "CLASSICA", legenda: [], nRighe: 1, nCol: 3 }) });

const d0 = new Date(), oggi = `${String(d0.getDate()).padStart(2, "0")}/${String(d0.getMonth() + 1).padStart(2, "0")}/${d0.getFullYear()}`;
const data = (ora) => ({ data: oggi, ora, label: `${oggi} ${ora}` });
const v = (x, stato = 0) => (x ? { v: x, stato } : { v: "", stato: 0 });
// tre prelievi (date: dal più vecchio): 08:00, 12:00, 16:00. «Coagulazione» non ha l'ultimo.
const st = { date: [data("08:00"), data("12:00"), data("16:00")], righe: [
  { nome: "Hb", gruppo: "Emocromo", valori: [v("120"), v("110", -1), v("92", -1)] },
  { nome: "PLT", gruppo: "Emocromo", valori: [v("250"), v(""), { ...v("198"), esame: "POC", parziale: true }] },
  { nome: "INR", gruppo: "Coagulazione", valori: [v(""), v("1.4", 1), v("")] },
  { nome: "Cr", gruppo: "Organi", valori: [v("1.0"), v(""), v("1.9", 1)] },
] };
const ordine = ["16:00", "12:00", "08:00"];   // il più recente a sinistra
const blocchi = (html) => [...html.matchAll(/<table class="ctb"[^>]*>([\s\S]*?)<\/table>/g)].map((m) => {
  const testa = [...(/<thead>([\s\S]*?)<\/thead>/.exec(m[1])[1]).matchAll(/<th class="(c[upv])"[^>]*>([^<]*)/g)].map((x) => x[2].trim());
  const righe = [...(/<tbody>([\s\S]*?)<\/tbody>/.exec(m[1])[1]).matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((r) => ({
    nome: (/<span class="ctnm">([^<]*)</.exec(r[1]) || [])[1],
    celle: [...r[1].matchAll(/<td class="([^"]*)"(?: data-cella="([^"]*)")?[^>]*>([\s\S]*?)<\/td>/g)].map((c) => ({ cls: c[1], cella: c[2] || "", testo: c[3].replace(/<[^>]+>/g, "") })),
  }));
  return { testa, righe };
});

console.log("\nVista compatta: le colonne, i marchi, le righe, l'interruttore");
{
  const t = panel.tabellaCompatta(st);
  const b = blocchi(t.html);
  check(b.length === 3, "una tabella per sezione (Emocromo, Coagulazione, Organi)");
  check(b.every((x) => x.testa.join() === ordine.join()), "ogni sezione ha le stesse colonne, nello stesso ordine, il più recente a sinistra — anche Coagulazione, che dell'ultimo non ha niente");
  check(b.every((x) => x.righe.every((r) => r.celle.length === 3 && r.celle.every((c, k) => !c.cella || c.cella.startsWith(`${oggi} ${ordine[k]}|`)))),
    "ogni valore sta nella colonna del SUO prelievo, in ogni sezione");
  check(b.every((x) => x.righe.every((r) => r.celle.every((c) => !c.cella || c.cella.split("|")[1] === r.nome.toLowerCase()))),
    "ogni valore sta sulla riga del SUO esame");
  const inr = b[1].righe[0];
  check(inr.celle[0].testo === "" && inr.celle[2].testo === "" && /1\.4/.test(inr.celle[1].testo), "una cella senza valore è bianca (niente «·»), il valore resta nella sua colonna");
  const hb = b[0].righe[0], plt = b[0].righe[1], cr = b[2].righe[0];
  check(/\bfuori\b/.test(hb.celle[0].cls) && hb.celle[0].testo.includes("↓"), "fuori range nell'ultimo prelievo: segnato, con la freccia (Hb 92↓)");
  check(/\bfuori\b/.test(cr.celle[0].cls) && cr.celle[0].testo.includes("↑"), "…anche Cr 1.9↑");
  check(!/\bfuori\b/.test(plt.celle[0].cls) && !/[↑↓]/.test(plt.celle[0].testo), "nel range nell'ultimo prelievo: nessun marchio (PLT 198)");
  check(/\bfuori\b/.test(hb.celle[1].cls) && hb.celle[1].testo.includes("↓"), "fuori range in un prelievo vecchio: segnato anche lui, con la freccia (Hb 110↓)");
  check(!/\bfuori\b/.test(cr.celle[2].cls) && !/[↑↓]/.test(cr.celle[2].testo), "nel range in un prelievo vecchio: nessun marchio (Cr 1.0)");
  check(t.nCol === 3 && t.nTot === 4 && t.nAlt === 3, "i conti per la barra: 3 prelievi, 4 esami, 3 con almeno un fuori range");
  // la provenienza diversa e il parziale restano segnati sulla cella (la legenda scritta è piedeStorico, come nella Classica)
  const cellaPlt = /<td class="cu[^"]*"[^>]*data-cella="[^"]*\|plt"[^>]*>([\s\S]*?)<\/td>/.exec(t.html);
  check(!!cellaPlt && /class="prov"[^>]*>\*</.test(cellaPlt[1]) && /class="pz"/.test(cellaPlt[0]) && /\bparz\b/.test(cellaPlt[0]),
    "un valore di un'altra macchina porta il suo segno, un parziale è marcato");
  // …e la spiegazione sta SUL valore segnato (il fumetto, data-spiega), non in una riga sotto le sezioni
  const spiega = (/data-spiega="([^"]*)"/.exec(cellaPlt ? cellaPlt[0] : "") || [])[1] || "";
  check(/parziale: il laboratorio non ha ancora finito/.test(spiega) && /\* fatto con POC — gli altri con LAB/.test(spiega),
    `sul valore segnato, passandoci sopra: cosa vuol dire il segno (got «${spiega.replace(/\n/g, " / ")}»)`);
  const nonSegnata = /<td class="cu[^"]*"[^>]*data-cella="[^"]*\|hb"[^>]*>/.exec(t.html)?.[0] || "";
  check(!/data-spiega/.test(nonSegnata), "un valore senza segni non ha il fumetto (tiene il title di sempre)");
  const barra = panel.barraCompatta({ date: st.date, righe: [{ nome: "K", gruppo: "Emogas", esame: "EMOGAS", valori: [v(""), v(""), v("5.9", 1)] }] },
    { nTot: 1, nCol: 3, nAlt: 1, legenda: [] });
  check(/<sup[^>]*>EGA<\/sup>/.test(barra) && /data-spiega="[^"]*EGA: dall'emogasanalisi/.test(barra),
    "in cima, un fuori range dall'emogas: il fumetto dice cosa vuol dire «EGA»");
  check(plt.celle[0].testo === "198*", `…e il testo della cella è il valore col suo segno, senza la «p» (la scrive lo stile) (got ${plt.celle[0].testo})`);
}
{
  delete mem["esiti.vista.v1"];
  check(panel.tabellaEsiti(st).compatta === true, "nessuna scelta su questo PC: la Compatta");
  mem["esiti.vista.v1"] = "classica";
  const t = panel.tabellaEsiti(st);
  check(t.html === "CLASSICA" && t.compatta === false, "«Classica» scelta: tabellaStorico, com'era");
  mem["esiti.vista.v1"] = "compatta";
  const rotta = Object.assign(new Panel(), { soloAlterati: false, tabellaStorico: panel.tabellaStorico, tabellaCompatta: () => { throw new Error("prova"); } });
  const t2 = rotta.tabellaEsiti(st);
  check(t2.html === "CLASSICA" && t2.compatta === false, "la Compatta che inciampa: si torna alla Classica, i valori si vedono");
}

console.log(`\nesiti-compatta: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
