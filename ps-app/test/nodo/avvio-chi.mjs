#!/usr/bin/env node
/*
 * (3.99.4) L'avvio di una pagina del gestionale (80-avvio.js): «chi è nel gestionale» (chiQui, la pagina in sola
 * lettura) non deve mai ritardare l'avvio. La scheda di un ordine (ordineChi con `lavoro`) parte appena il service worker
 * lo dice, anche se chiQui non risponde; le altre aspettano chiQui al più CHI_QUI_MS; una pagina che ordina non lo chiede.
 * Prima (Fix 3.99.3, unito) ogni avvio aspettava chiQui: oltre i 3 secondi la scheda partiva senza sapere di essere quella
 * di un ordine, e l'ordine si fermava al carrello (ext-ordine, ext-nascosta, ext-registra… nel browser). (npm run test:nodo)
 */
import { leggi } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const A80 = leggi("src/core/80-avvio.js");
const da = A80.indexOf("    if (hasExt()) {\n      let fatto = false;"), a = A80.indexOf("    bootGestionale(null);", da);
if (da < 0 || a < 0) throw new Error("80-avvio.js: l'avvio non trovato");
const PEZZO = A80.slice(da, a);
const MS = Number((/const CHI_QUI_MS = (\d+);/.exec(A80) || [])[1]);
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

// l'avvio vero, coi pezzi intorno finti: `risposte` dice come (e quando) risponde il service worker
async function avvia({ ordineChi, chiQui = null, chiQuiMs = 0, ordina = false, nome = "ROSSI MARIO" }) {
  const T = { boot: null, t0: Date.now(), chiesti: [], chi: undefined };
  const ask = (m) => {
    T.chiesti.push(m.t);
    if (m.t === "ordineChi") return attendi(20).then(() => ordineChi);
    if (m.t === "chiQui") return chiQuiMs === Infinity ? new Promise(() => {}) : attendi(chiQuiMs).then(() => chiQui);
    return Promise.resolve(null);
  };
  const ctx = { CHI_QUI: null };
  const f = new Function("hasExt", "ask", "bootGestionale", "operatoreInPagina", "patientModel", "document", "location", "sleep", "ascoltaPdf", "eSmart", "CHI_QUI_MS", "ctx",
    `let CHI_QUI = null; const fai = () => { ${PEZZO} }; fai(); return () => CHI_QUI;`);
  const chi = f(() => true, ask, (r) => { if (!T.boot) T.boot = { r, ms: Date.now() - T.t0, chi: leggiChi() }; }, () => nome,
    () => (ordina ? { labUrl: "https://x/lab", radioUrl: null } : { labUrl: null, radioUrl: null, spente: true }), {}, { href: "https://x/" },
    (ms) => attendi(ms), () => {}, () => false, MS, ctx);
  function leggiChi() { return chi(); }
  for (let i = 0; i < 400 && !T.boot; i++) await attendi(10);
  return T;
}

console.log("\navvio-chi · chiQui non ferma mai l'avvio");
check(MS > 0 && MS <= 2000, `CHI_QUI_MS: al più 2 secondi (${MS})`);
{
  const T = await avvia({ ordineChi: { ok: true, lavoro: { id: "o1" } }, chiQuiMs: Infinity });
  check(T.boot && T.boot.r && T.boot.r.lavoro && T.boot.ms < 400, `la scheda di un ordine: parte subito col suo lavoro, anche se chiQui non risponde mai (${T.boot && T.boot.ms} ms)`);
}
{
  const T = await avvia({ ordineChi: { ok: false }, chiQuiMs: Infinity });
  check(T.boot && T.boot.ms >= MS - 50 && T.boot.ms < MS + 600 && T.boot.chi === null, `una pagina in sola lettura, chiQui muto: parte dopo ${T.boot && T.boot.ms} ms (al più ${MS}), «non si sa» (null)`);
}
{
  const T = await avvia({ ordineChi: { ok: false }, chiQui: { ok: true, medico: true, via: "iPhone" }, chiQuiMs: 50 });
  check(T.boot && T.boot.ms < 500 && T.boot.chi && T.boot.chi.medico === true, `…chiQui che risponde presto: lo sa all'avvio (il medico, via iPhone) (${T.boot && T.boot.ms} ms)`);
}
{
  const T = await avvia({ ordineChi: { ok: false }, chiQuiMs: Infinity, ordina: true });
  check(T.boot && T.boot.ms < 400 && !T.chiesti.includes("chiQui"), `una pagina che ordina: chiQui non si chiede, e parte subito (${T.boot && T.boot.ms} ms)`);
}

console.log(`\navvio-chi: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
