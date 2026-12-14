#!/usr/bin/env node
/*
 * (3.99.4) La classe del pannello (Panel) è scritta in più frammenti (41–53): due metodi con lo stesso nome non si
 * vedono — vince l'ultimo, in silenzio. Così è successo unendo le correzioni: `riprovaQui(ep, id, …)` delle letture da
 * sé (50-panel-referti.js) copriva `riprovaQui()` di «↻ Riprova i mancanti» (44-panel-ordine.js), e ogni ordine finiva
 * in «Errore imprevisto». Qui: nessun nome di metodo due volte. (npm run test:nodo)
 * Lo stesso vale per le funzioni: i frammenti si cuciono in un'unica IIFE, e due `function x` allo stesso livello non
 * danno errore — vince l'ultima. (Fino alla 3.99.4 `nascitaInPagina` stava in 16 e in 22.) Qui: nessuna funzione
 * dichiarata due volte al livello più alto dei frammenti cuciti (rientro di due spazi, quello della IIFE).
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FRAMMENTI, leggiCore } from "../../tools/frammenti.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const CORE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "core");
const FR = readdirSync(CORE).filter((f) => /^(4\d|5[0-3])[\w-]*\.js$/.test(f)).sort();
const metodi = new Map();
for (const f of FR) {
  readFileSync(join(CORE, f), "utf8").split("\n").forEach((l, i) => {
    const m = /^ {4}(?:async |static )?(get |set )?([A-Za-z_$][\w$]*)\s*\(.*\)\s*\{/.exec(l);
    if (!m || /^(if|for|while|switch|catch|function|return)$/.test(m[2])) return;
    const k = (m[1] || "").trim() + m[2];
    if (!metodi.has(k)) metodi.set(k, []);
    metodi.get(k).push(`${f}:${i + 1}`);
  });
}
const doppi = [...metodi].filter(([, v]) => v.length > 1);
console.log("\npannello-metodi · un nome, un metodo");
check(metodi.size > 300, `i metodi della classe Panel, nei frammenti ${FR[0]}…${FR.at(-1)}: ${metodi.size}`);
check(!doppi.length, `nessun metodo definito due volte${doppi.length ? `: ${doppi.map(([k, v]) => `${k} (${v.join(", ")})`).join("; ")}` : ""}`);
check(metodi.has("riprovaQui") && metodi.get("riprovaQui")[0].startsWith("44-") && metodi.has("riprovaLetturaQui"),
  "riprovaQui è quello degli ordini (44); le letture da sé hanno riprovaLetturaQui (50)");

// Le funzioni al livello della IIFE: il sorgente cucito così come lo cuce la build (tools/frammenti.mjs), riga per
// riga riportata al suo frammento.
console.log("\npannello-metodi · un nome, una funzione (livello più alto dei frammenti)");
const ROOT = join(CORE, "..", "..");
const cucito = leggiCore(ROOT).split("\n");
const inizi = [];   // [riga di partenza nel cucito, frammento]: per dire dove sta ogni doppione
{
  let riga = 0;
  for (const f of FRAMMENTI) {
    inizi.push([riga, f]);
    riga += readFileSync(join(CORE, f), "utf8").replace(/^(?:\/\/@[^\n]*\n)+/, "").split("\n").length - 1;
  }
}
const dove = (i) => { let k = 0; while (k + 1 < inizi.length && inizi[k + 1][0] <= i) k++; return inizi[k][1]; };
const funzioni = new Map();
cucito.forEach((l, i) => {
  const m = /^ {2}(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/.exec(l);
  if (!m) return;
  if (!funzioni.has(m[1])) funzioni.set(m[1], []);
  funzioni.get(m[1]).push(dove(i));
});
const doppie = [...funzioni].filter(([, v]) => v.length > 1);
check(funzioni.size > 500, `le funzioni al livello della IIFE, nei ${inizi.length} frammenti cuciti: ${funzioni.size}`);
check(!doppie.length, `nessuna funzione dichiarata due volte${doppie.length ? `: ${doppie.map(([k, v]) => `${k} (${v.join(", ")})`).join("; ")}` : ""}`);
check(String(funzioni.get("nascitaInPagina")) === "22-pazienti-aree.js", "nascitaInPagina è una sola, in 22-pazienti-aree.js (la riga in corpo 120%, come etaInPagina)");
console.log(`\npannello-metodi: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
