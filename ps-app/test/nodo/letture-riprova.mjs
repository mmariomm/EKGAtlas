#!/usr/bin/env node
/*
 * «Esiti» e «Cartella» del telefono (public/ponte/app.js): dopo una prima lettura fallita non restano una riga
 * grigia senza uscita, ma «Non riesco a leggere … dal PC» (col perché, se l'app lo sa) e un «Riprova» che fa la
 * stessa richiesta della prima lettura. Senza browser: vistaEsiti e vistaCartella VERE, con uno stato inventato.
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
const pezzo = (da, a) => { const i = APP.indexOf(da), j = APP.indexOf(a, i + 1); if (i < 0 || j < 0) throw new Error("non trovato: " + da); return APP.slice(i, j); };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const S = { esiti: new Map(), cartelle: new Map(), occupato: new Set(), pari: true, legge: new Map() };
let rete = true;
const stub = { copiaDi: () => null, smartDi: () => null, soloSmartHtml: () => "SMART", inLinea: () => rete };
const nomi = Object.keys(stub);
const sorgente = pezzo("  function nonLettoHtml", "  function vistaEsiti") + pezzo("  function vistaEsiti", "    // senza la sua pagina sul PC") + "  return '';}\n"
  + pezzo("  function vistaCartella", "    const b = S.cbozze") + "  return '';}\n";
const V = new Function("S", "esc", ...nomi, sorgente + "\nreturn { vistaEsiti, vistaCartella };")(S, esc, ...nomi.map((k) => stub[k]));
const p = { ep: "E1" };

let h = V.vistaEsiti(p);
check(h.includes("Non riesco a leggere gli esiti dal PC.") && !h.includes("Esiti non caricati"), "esiti: la frase nuova, non la riga muta");
check(/data-a="esitiRiprova"[^>]*>Riprova</.test(h), "esiti: «Riprova» sotto la riga, con l'azione della prima lettura");
h = V.vistaCartella(p);
check(h.includes("Non riesco a leggere la cartella dal PC.") && !h.includes("Cartella non letta"), "cartella: la frase nuova");
check(/data-a="cartellaRiprova"[^>]*>Riprova</.test(h), "cartella: «Riprova» sotto la riga");
S.pari = false;
check(V.vistaEsiti(p).includes("dal PC. PC non raggiungibile."), "PC non raggiungibile: lo dice");
rete = false;
check(V.vistaCartella(p).includes("dal PC. Senza rete."), "senza rete: lo dice");
S.occupato.add("esiti" + p.ep);
check(V.vistaEsiti(p).includes('class="giro"') && !V.vistaEsiti(p).includes("Riprova"), "mentre legge: il giro, niente bottone");

check(/a === "esitiRiprova"\) caricaEsiti\(ep\);/.test(APP), "«Riprova» esiti: caricaEsiti(ep), come all'apertura");
check(/a === "cartellaRiprova"\) caricaCartella\(ep\);/.test(APP), "«Riprova» cartella: caricaCartella(ep), come all'apertura");
check(/"esitiRiprova", "cartellaRiprova"\]\)/.test(APP), "senza il PC il tocco non parte alla cieca (SERVE_PC)");

console.log(`\nletture-riprova: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
