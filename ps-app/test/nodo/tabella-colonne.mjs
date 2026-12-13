#!/usr/bin/env node
/*
 * La tabella dei valori a blocchi (fino a tre prelievi): ogni sezione mostra solo i prelievi che in
 * quella sezione hanno almeno un valore. Il difetto visto dal medico: due prelievi (13:25 solo la
 * troponina, 11:45 tutto il resto) e in «Emocromo» e «Organi» una colonna «13:25 · ultimo» tutta vuota.
 * Senza browser: tabellaStorico VERA (src/core/48-panel-esiti.js), con le sue funzioni d'appoggio
 * ridotte all'osso (qui si provano le colonne, non le sigle). (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "core", "48-panel-esiti.js"), "utf8");
const da = src.indexOf("    tabellaStorico(st, nov = null, segni = {}) {");
const a = src.indexOf("\n    }\n", src.indexOf("legenda, nRighe, nCol: col.length,", da)) + 6;
if (da < 0 || a < da) throw new Error("tabellaStorico non trovata in src/core/48-panel-esiti.js");
const appoggi = {
  righeTabella: (x) => x, sigleAmbigue: () => new Set(), siglaCurata: () => true, chiaveAmbigua: (r) => r.nome,
  raggruppaStorico: (righe) => [...new Set(righe.map((r) => r.gruppo))].map((nome) => ({ nome, righe: righe.filter((r) => r.gruppo === nome) })),
  provenienze: () => ({ segno: () => "", solita: "" }), unitaChiara: (um) => um, chiaveCol: (c) => c.label, valKey: (n) => n, eEga: () => false,
  sigla: (n) => n, esc: (s) => String(s), rigaGrezza: () => false, etichettaRiga: (r) => r.etichetta || r.nome,
};
const panel = new Function(...Object.keys(appoggi), "return ({ soloAlterati: false,\n" + src.slice(da, a) + "\n});")(...Object.values(appoggi));

const d0 = new Date(), oggi = `${String(d0.getDate()).padStart(2, "0")}/${String(d0.getMonth() + 1).padStart(2, "0")}/${d0.getFullYear()}`;
const data = (ora) => ({ data: oggi, ora, label: `${oggi} ${ora}` });
const v = (x) => (x ? { v: x, stato: 0 } : { v: "", stato: 0 });
// i blocchi (uno per sezione), con le ore in testa e le celle di ogni riga
const blocchi = (html) => [...html.matchAll(/<tbody class="stblk">([\s\S]*?)<\/tbody>/g)].map((m) => {
  const righe = [...m[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => r[1]);
  return { nome: (/<th class="stn">([^<]*)</.exec(righe[0]) || [])[1], ore: [...righe[0].matchAll(/<td class="([^"]*)"[^>]*>([^<]*)</g)].map((x) => ({ ora: x[2], ultima: x[1] === "ultima" })),
    celle: righe.slice(1).map((r) => (r.match(/<td /g) || []).length) };
});

console.log("\ntabellaStorico a blocchi: le colonne di ogni sezione");
{
  // due prelievi: 11:45 (date[0], il più vecchio) e 13:25 (date[1], l'ultimo), che ha solo la troponina
  const st = { date: [data("11:45"), data("13:25")], righe: [
    { nome: "GB", gruppo: "Emocromo", valori: [v("5.8"), v("")] },
    { nome: "Hb", gruppo: "Emocromo", valori: [v("113.0"), v("")] },
    { nome: "Cr", gruppo: "Organi", valori: [v("1.32"), v("")] },
    { nome: "Tn", gruppo: "Cuore", valori: [v("12"), v("15")] },
    { nome: "CK", gruppo: "Cuore", valori: [v("90"), v("")] },
  ] };
  const b = blocchi(panel.tabellaStorico(st).html);
  const di = (n) => b.find((x) => x.nome === n);
  check(b.length === 3, "tre sezioni, tre blocchi");
  check(JSON.stringify(di("Emocromo").ore.map((o) => o.ora)) === '["11:45"]' && di("Emocromo").celle.every((n) => n === 1), "Emocromo: solo 11:45 — la colonna 13:25, tutta vuota, non c'è (una cella per riga)");
  check(!di("Emocromo").ore.some((o) => o.ultima), "…e lì niente «ultimo»: l'ultimo prelievo in quella sezione non ha valori");
  check(JSON.stringify(di("Organi").ore.map((o) => o.ora)) === '["11:45"]', "Organi: solo 11:45");
  check(JSON.stringify(di("Cuore").ore.map((o) => o.ora)) === '["13:25","11:45"]' && di("Cuore").ore[0].ultima && di("Cuore").celle.every((n) => n === 2),
    "Cuore: tutt'e due le colonne (13:25 «ultimo» a sinistra), anche per la riga che a 13:25 non ha il valore");
  check(panel.tabellaStorico(st).nCol === 2, "il numero dei prelievi (nCol) resta quello di tutti");
}
{
  // quattro prelievi: non è più a blocchi — una tabella sola, tutte le colonne (un'intestazione per tutti)
  const st = { date: [data("08:00"), data("09:00"), data("10:00"), data("11:00")], righe: [{ nome: "GB", gruppo: "Emocromo", valori: [v("5"), v(""), v(""), v("")] }] };
  const html = panel.tabellaStorico(st).html;
  check(!html.includes("stblk") && (html.match(/<td /g) || []).length === 1 + 4, "oltre tre prelievi: la tabella intera, tutte le colonne (qui non si toglie niente)");
}
console.log(`\n${ko ? "✗" : "✓"} tabella-colonne: ${ok} giuste, ${ko} sbagliate`);
process.exit(ko ? 1 : 0);
