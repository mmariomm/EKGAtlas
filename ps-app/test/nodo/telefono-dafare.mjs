#!/usr/bin/env node
/*
 * Il telefono: «Da fare» nella testata e il 📌 nel ⋯ (public/ponte/app.js). Il bottone della testata (la lista con
 * le spunte, il pallino con le voci aperte di tutti i pazienti, «Da fare (N)», niente pallino a zero), la scelta in
 * testa all'elenco senza «Da fare», e il ⋯: sulla pagina del paziente «📌 Segna da rivedere…» / «📌 Da rivedere:
 * modifica o togli», altrove «📌 Da rivedere (N)»; un PC che non dà gli appunti: nessun 📌 del paziente.
 * Senza browser: le funzioni VERE (testata, nDafare, vociDf, commutatore) lette da app.js, con uno stato
 * inventato. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "public/ponte/app.js"), "utf8");
const pezzo = (da, a) => { const i = APP.indexOf(da), j = APP.indexOf(a, i); if (i < 0 || j < i) throw new Error("non trovato: " + da); return APP.slice(i, j); };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const S = { vista: { nome: "lista", ep: "" }, pazienti: [], appunti: null, pins: {}, menu: true, pcs: [{ id: "pc1" }], coppia: { id: "pc1" }, attivo: "pc1", viaArma: null, modo: "lista", mappa: null, triage: null, scarto: 0, aggiornato: 0, daCopia: 0 };
const stub = {
  vedeDati: () => true, paziente: (ep) => S.pazienti.find((p) => p.ep === ep) || null, chi: (p) => p.nome, statoPc: () => "", ICO: { indietro: "‹", altro: "⋯", dafare: "<svg></svg>" },
  pinDi: (p) => (S.pins[p.ep] ? p.ep : ""), nPin: () => Object.keys(S.pins).length, stampaNo: () => "", staDi: () => "", doveTel: () => "", hhmm: () => "",
  modoVivo: () => S.modo, mappaScelta: () => null, nTriage: () => 0, azChip: () => "",
};
const nomi = Object.keys(stub);
const sorgente = pezzo("  const FATTO_MS", "  function rigaDf") + pezzo("  const nDafare", "  // «Da fare» dalla testata") + pezzo("  const em = ", "  // (le schermate senza sessione") + pezzo("  function commutatore()", "  // il cognome (il «breve»");
const T = new Function("S", "esc", ...nomi, sorgente + "\nreturn { testata, nDafare, commutatore };")(S, esc, ...nomi.map((k) => stub[k]));
const dom = (h) => ({ df: /data-a="dafare"/.test(h), label: (/data-a="dafare" aria-label="([^"]*)"/.exec(h) || [])[1], conta: (/<span class="conta"[^>]*>([^<]*)</.exec(h) || [])[1] || "",
  pinTesta: /<header[^>]*>[\s\S]*?data-a="pin"[\s\S]*?<div class="menu"/.test(h) || /class="ico pinb/.test(h), menuPin: (/<button data-a="pin">([\s\S]*?)<\/button>/.exec(h) || [])[1], menuRiv: (/<button data-a="rivedere">([\s\S]*?)<\/button>/.exec(h) || [])[1] });
const testo = (h) => String(h || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const ora = Date.now();

console.log("\nil telefono: «Da fare» nella testata, il 📌 nel ⋯");
S.pazienti = [
  { ep: "1", nome: "ROSSI MARIO", df: [{ id: "a", testo: "ECG", t: ora + 60e3, fatto: null }, { id: "b", testo: "cardiologo", t: null, fatto: null }, { id: "c", testo: "fatto da poco", t: null, fatto: ora - 60e3 }] },
  { ep: "2", nome: "BIANCHI ANNA", df: [{ id: "d", testo: "emocromo", t: null, fatto: null }] },
  { ep: "3", nome: "VERDI LUCA", prec: true, df: [{ id: "e", testo: "episodio di prima", t: null, fatto: null }] },
  { ep: "4", nome: "NERI PIO", nota: "nota di un PC vecchio", prom: [] },   // (un PC che non manda `df`)
];
let h = T.testata(), d = dom(h);
check(T.nDafare() === 4 && d.df && d.label === "Da fare (4)" && d.conta === "4", `la lista: «Da fare (4)» in testata, col pallino 4 — le voci aperte dei pazienti in elenco (non le spuntate, non gli episodi precedenti; la nota di un PC vecchio conta) (${JSON.stringify(d)})`);
check(!d.pinTesta && testo(d.menuRiv) === "📌 Da rivedere" && !d.menuPin, `nel ⋯ dell'elenco «📌 Da rivedere», e nessun 📌 in testata (${testo(d.menuRiv)})`);
S.pins = { x: {} };
check(testo(dom(T.testata()).menuRiv) === "📌 Da rivedere (1)", "…con un paziente segnato: «📌 Da rivedere (1)»");
S.pins = {};
const tutte = S.pazienti;
S.pazienti = [{ ep: "1", nome: "ROSSI MARIO", df: [{ id: "c", testo: "x", t: null, fatto: ora }] }];
d = dom(T.testata());
check(d.label === "Da fare (0)" && d.conta === "", "niente voci aperte: «Da fare (0)», senza pallino");
S.pazienti = tutte;
S.pazienti[0].df.push(...Array.from({ length: 120 }, (_, i) => ({ id: "z" + i, testo: "v" + i, t: null, fatto: null })));
check(dom(T.testata()).conta === "99+", "tante: il pallino dice «99+»");
S.pazienti[0].df.splice(3);
// la pagina del paziente: il 📌 nel ⋯
S.vista = { nome: "paziente", ep: "1" }; S.appunti = { c: {} };
d = dom(T.testata());
check(d.df && testo(d.menuPin) === "📌 Segna da rivedere…" && !d.menuRiv && !d.pinTesta, `sulla pagina del paziente: «Da fare» in testata, nel ⋯ «📌 Segna da rivedere…» (${testo(d.menuPin)})`);
S.pins = { 1: { nota: "x" } };
check(testo(dom(T.testata()).menuPin) === "📌 Da rivedere: modifica o togli", "già segnato: «📌 Da rivedere: modifica o togli»");
S.appunti = null; S.pins = {};
d = dom(T.testata());
check(!d.menuPin && testo(d.menuRiv) === "📌 Da rivedere", "un PC che non dà la chiave degli appunti: niente 📌 del paziente (resta l'elenco, come oggi)");
// la vista Da fare: «‹» suo, nessun bottone Da fare
S.vista = { nome: "dafare", ep: "" };
h = T.testata();
check(!/data-a="dafare"/.test(h) && /data-a="dfindietro"/.test(h) && /<b>Da fare<\/b>/.test(h), "nella pagina Da fare: il titolo, «‹» che torna dov'eri, e il bottone non c'è");
// senza elenco: niente bottone
S.vista = { nome: "lista", ep: "" }; S.pazienti = null;
check(!/data-a="dafare"/.test(T.testata()), "senza l'elenco del PC: niente bottone Da fare");
// la scelta in testa
S.pazienti = tutte; S.mappa = { mappe: [{}] }; S.triage = { righe: [] };
const seg = [...T.commutatore().matchAll(/role="tab"[^>]*>([^<]*)</g)].map((m) => m[1]).join(" · ");
check(seg === "Lista · Mappa · Triage" && !/dafare/.test(T.commutatore()), `in testa all'elenco: «Lista · Mappa · Triage» (${seg})`);
check(/if \(m === "mappa" \|\| m === "triage"\) S\.modo = m;/.test(APP), "un «dafare» ricordato da prima: non si legge — si torna alla Lista");

console.log(`\ntelefono-dafare: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
