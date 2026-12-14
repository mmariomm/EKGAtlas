#!/usr/bin/env node
/*
 * (3.99.4) La classe del pannello (Panel) è scritta in più frammenti (41–53): due metodi con lo stesso nome non si
 * vedono — vince l'ultimo, in silenzio. Così è successo unendo le correzioni: `riprovaQui(ep, id, …)` delle letture da
 * sé (50-panel-referti.js) copriva `riprovaQui()` di «↻ Riprova i mancanti» (44-panel-ordine.js), e ogni ordine finiva
 * in «Errore imprevisto». Qui: nessun nome di metodo due volte. (npm run test:nodo)
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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
console.log(`\npannello-metodi: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
