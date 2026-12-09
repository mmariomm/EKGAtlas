#!/usr/bin/env node
/* Il telefono: niente testo sotto i 13px in app.css (salvo il clamp() della mappa letti), il pallino con la sua ragione anche in aria-label,
   il triage detto dalla striscia, senza lettera (deciso dal medico), e a parole per chi non vede i colori. Senza browser. (npm run test:nodo) */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "public", "ponte");
const CSS = readFileSync(join(dir, "app.css"), "utf8"), APP = readFileSync(join(dir, "app.js"), "utf8");
const piccoli = [...CSS.matchAll(/font-size:\s*([\d.]+)px/g)].filter((m) => parseFloat(m[1]) < 13).map((m) => m[0]);
check(piccoli.length === 0, `nessun font-size in px sotto 13px (${piccoli.join(", ") || "ok"})`);
check(/\.paz \.tl \{[^}]*clip-path: inset\(50%\)/.test(CSS), "il codice a parole è nascosto alla vista (lo legge la voce): niente lettera accanto alla striscia");
const i = APP.indexOf("  const TRIAGE = {"), j = APP.indexOf("  const triParola"), k = APP.indexOf("\n", j);
const { triTitolo, triParola } = new Function(APP.slice(i, k) + "\nreturn { triTitolo, triParola };")();
const att = { ROSSO: "rosso", ARANCIONE: "arancione", AZZURRO: "azzurro", VERDE: "verde", BIANCO: "bianco" };
for (const [t, p] of Object.entries(att)) check(triTitolo(t) === ` title="codice ${p}"` && triParola(t) === `<span class="tl">codice ${p}, </span>`, `${t}: «codice ${p}» nel title della riga e letto prima del nome`);
check(triTitolo("") === "" && triParola(undefined) === "", "senza triage: niente");
check(!/TRIAGE_LETTERA|triLettera/.test(APP), "nessuna lettera del codice colore");
check((APP.match(/\$\{triParola\(/g) || []).length === 2 && (APP.match(/\$\{triTitolo\(/g) || []).length === 2, "riga del paziente e riga del triage: la parola e il title");
check(/class="st\$\{x\.vecchio[^`]*title="\$\{esc\(x\.titolo \|\| ""\)\}"\$\{x\.titolo \? ` role="group" aria-label="\$\{esc\(x\.titolo\)\}"` : ""\}>/.test(APP), "il pallino: aria-label con le stesse parole del title");
console.log(`\ntelefono-piccolo: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
