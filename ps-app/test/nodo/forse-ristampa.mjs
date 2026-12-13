#!/usr/bin/env node
/*
 * «Non so se la ristampa è partita» (e «Stampa sul PC» sulla carta di un ordine), sul telefono (public/ponte/app.js):
 * se il PC non risponde in tempo la frase resta scritta sulla riga della richiesta (non un avviso di 6 secondi),
 * il bottone di quella riga chiede un secondo tocco, e la frase se ne va con la ✕ o con la risposta tardiva del PC.
 * Senza browser: ristampa, ordQui, secondoTocco, ristampeHtml, ordineHtml VERE, con la rete inventata.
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

let t = 1e6, chiamate = [], esito = "tempo", tardiFn = null, avvisi = [];
const S = { occupato: new Set(), forse: new Map(), forseArma: null, ristApri: null, ristampe: new Map(), ordini: new Map(), scarto: 0, nascosti: new Set(), catalogo: null };
const stub = {
  render: () => {}, avviso: (x) => avvisi.push(x), errore: () => {}, setTimeout: () => 0, hhmm: () => "12:00", stampaNo: () => "", staDi: () => "", doveDi: () => "qui",
  staArg: () => ({}), doveHtml: () => "", nuovoRq: () => "rq", CODA_MAX: 1e5, P: { b64u: () => "x", casuale: () => 0 },
  window: { scrollTo: () => {} }, ordineVisto: () => {}, Date: { now: () => t }, gOffline: () => false, gMetti: () => null, paziente: () => null,   // (3.98.5: il PC c'è)
  chiedi: (cmd, args, tempo, auto, o) => { chiamate.push(cmd); tardiFn = o && o.tardi; return esito === "tempo" ? Promise.reject(Object.assign(new Error("x"), { tempo: true })) : Promise.resolve({}); },
};
const nomi = Object.keys(stub);
const sorgente = pezzo("  // L'unica frase per un invio", "  // «Etichetta anagrafica»") + pezzo("  function ordineHtml", "  // (un ordine finito bene");
const F = new Function("S", "esc", ...nomi, sorgente + "\nreturn { nonSo, nonSoParti, ordQui, ristampa, secondoTocco, ristampeHtml, ordineHtml };")(S, esc, ...nomi.map((k) => stub[k]));
const p = { ep: "E1" };
S.ristampe.set("E1", [{ id: "R1", quando: "11:40", esami: "ECG", cosa: "etichette" }]);
const k = "risE1.R1";

await F.ristampa("E1", "R1");
check(chiamate.length === 1 && S.forse.has(k), "il PC non risponde: la frase è tenuta nello stato, non solo mostrata");
check(avvisi.length === 0, "niente avviso di 6 secondi: c'è la riga");
let h = F.ristampeHtml(p);
check(h.includes("Non so se la ristampa è andata a buon fine: il PC non ha risposto. Guarda la stampante prima di rifarla") && h.includes('data-a="forseVia"'), "la riga della richiesta porta la frase e la ✕");
check(h.includes("Tocca di nuovo per ristampare lo stesso"), "il bottone di quella riga chiede un secondo tocco");
t += 60e3;   // (passa il tempo: la frase c'è ancora)
check(F.ristampeHtml(p).includes("Non so se la ristampa"), "dopo un minuto è ancora lì");
check(F.secondoTocco(k) === false && F.secondoTocco(k) === false, "primo tocco: arma; un secondo entro 800 ms non conta");
t += 1000;
check(F.secondoTocco(k) === true, "il secondo tocco, dopo 1 s ed entro 6: passa");
t += 10e3;
check(F.secondoTocco(k) === false, "oltre i 6 secondi si riarma da capo");

S.forse.delete(k);   // la ✕
check(!F.ristampeHtml(p).includes("Non so se") && F.ristampeHtml(p).includes(">Ristampa<"), "con la ✕ la riga torna com'era");

// la risposta tardiva del PC chiude il dubbio
await F.ristampa("E1", "R1");
check(S.forse.has(k) && typeof tardiFn === "function", "di nuovo incerta");
tardiFn({ ok: true, dati: { ordini: [] } });
check(!S.forse.has(k), "il PC risponde tardi: la frase se ne va");

// «Stampa sul PC» sulla carta di un ordine
const o = { id: "tel1l", ep: "E1", titolo: "Stampa", testo: "la stazione non risponde", tono: "warn", fine: true, qui: true, ts: t };
await F.ordQui("tel1l");
check(S.forse.has("quitel1l") && avvisi.length === 0, "ordine: la frase resta, niente toast");
h = F.ordineHtml(o);
check(h.includes("Non so se la stampa è andata a buon fine") && h.includes("Tocca di nuovo per stampare lo stesso") && h.includes('data-k="quitel1l"'), "ordine: frase, ✕ e bottone a due tocchi sulla carta");
check(/else if \(a === "ordQui"\) \{ if \(!S\.forse\.has\("qui" \+ b\.dataset\.id\) \|\| secondoTocco/.test(APP), "ordine: il tocco passa per il secondo tocco solo se c'è il dubbio");
check(/if \(S\.forse\.has\("ris" \+ ep \+ "\." \+ b\.dataset\.id\) && !secondoTocco/.test(APP), "ristampa: idem");
check(!F.ordineHtml({ ...o, qui: false }).includes("Non so se"), "senza «Stampa sul PC» sulla carta (il PC ha risposto) niente frase");

console.log(`\nforse-ristampa: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
