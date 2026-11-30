#!/usr/bin/env node
/*
 * La copia sul telefono (decisione del medico, 3.94.3): all'apertura dell'app, invece di «Mi collego al PC…», l'ultimo
 * elenco ricevuto e le copie degli esiti dei pazienti aperti, di UN PC, per al più 12 ore, cifrati nella cassa
 * (IndexedDB, chiave AES-GCM non estraibile). Qui, senza browser, le funzioni VERE di public/ponte/app.js
 * (copiaFoto, copiaValida, copiaMetti, copiaSostituita, discoScrivi/Leggi/Togli/TogliTutte, caricaCopia) con una
 * cassa in memoria e il WebCrypto di Node. Pazienti inventati. (npm run test:nodo)
 */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
const pezzo = (da, a) => {
  const i = APP.indexOf(da), j = APP.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`non trovato: ${da.trim().slice(0, 50)}`);
  return APP.slice(i, j);
};
const sorgente = pezzo("  const DISCO_MS = ", "  // Salvata da sé, un poco dopo");
const H = 3600e3, ORA = Date.UTC(2026, 10, 30, 10, 0, 0);

function telefono() {
  const cassa = new Map(), tolte = [];
  const S = { pazienti: null, triage: null, mappa: null, aggiornato: 0, esiti: new Map(), esitiTs: new Map(), copie: new Map(), azzerato: new Map(),
    vista: { nome: "lista", ep: "" }, scheda: "esiti", daCopia: 0, copiaMappa: null, riprendi: null };
  const D = class extends Date { static now() { return ORA + D.piu; } };
  D.piu = 0;
  const f = new Function("S", "Date", "crypto", "cassaLeggi", "cassaScrivi", "cassaTogli", "cassaFai", "senzaCassa", "TextEncoder", "TextDecoder",
    `${sorgente}\nreturn { copiaFoto, copiaValida, copiaMetti, copiaSostituita, discoScrivi, discoLeggi, discoTogli, discoTogliTutte, caricaCopia, DISCO_MS };`);
  const F = f(S, D, webcrypto, async (k) => cassa.get(k) ?? null, async (k, v) => { cassa.set(k, v); }, async (k) => { tolte.push(k); cassa.delete(k); },
    async (modo, fn) => fn({ getAllKeys: () => ({ result: [...cassa.keys()] }) }).result, false, TextEncoder, TextDecoder);
  return { S, F, D, cassa, tolte };
}
const PAZ = [{ ep: "E1", nome: "ROSSI MARIO", posto: "Letto 1" }, { ep: "E2", nome: "BIANCHI ANNA" }];
const ESITI = { ep: "E1", tabella: { x: 1 }, referti: [{ id: "r1", testo: "Non focolai.", pdf: true }], immagini: [{ tok: "AAAAAAAAAAAAAAAA" }], leggi: "apri", valoriNuovi: 3 };

console.log("\nla foto: quello che il PC ha mandato, senza PDF né immagini");
{
  const { S, F } = telefono();
  check(F.copiaFoto(S, "pcA") === null, "niente elenco del PC: niente copia");
  Object.assign(S, { pazienti: PAZ, triage: { ts: 1, righe: [] }, mappa: { mappe: [{ k: "ps" }] }, aggiornato: ORA - H, vista: { nome: "paziente", ep: "E1" }, scheda: "esiti" });
  S.esiti.set("E1", ESITI); S.esitiTs.set("E1", ORA - H);
  S.esiti.set("E9", { ep: "E9" }); S.esitiTs.set("E9", ORA);   // (non è più nell'elenco)
  const c = F.copiaFoto(S, "pcA");
  check(c.pc === "pcA" && c.ts === ORA - H && c.pazienti === PAZ && c.mappa && c.triage, "di quel PC, con l'ora della risposta del PC (non di adesso)");
  const e = c.esiti.find((x) => x[0] === "E1")[1].e;
  check(!("pdf" in e.referti[0]) && !e.immagini.length && !e.leggi && !e.valoriNuovi && e.tabella.x === 1, "gli esiti senza PDF, senza immagini, senza «leggi»: la tabella e i testi sì");
  check(!c.esiti.some((x) => x[0] === "E9") && c.vista.ep === "E1", "solo chi è nell'elenco; e dov'eri (il paziente)");
}

console.log("\nvale 12 ore, ed è di UN PC");
{
  const { F } = telefono();
  const c = { v: 1, pc: "pcA", ts: ORA - 11.9 * H, pazienti: PAZ };
  check(F.copiaValida(c, "pcA", ORA), "11 ore e 54 minuti: vale");
  check(!F.copiaValida({ ...c, ts: ORA - 12 * H }, "pcA", ORA), "12 ore: non vale più");
  check(!F.copiaValida(c, "pcB", ORA), "la copia di un altro PC: non si mostra");
  check(!F.copiaValida({ ...c, ts: ORA + 10 * 60e3 }, "pcA", ORA) && !F.copiaValida({ ...c, v: 2 }, "pcA", ORA) && !F.copiaValida(null, "pcA", ORA), "un'ora nel futuro, un'altra forma, niente: non vale");
}

console.log("\nsu disco: cifrata, legata al suo PC, si cancella");
{
  const { S, F, cassa, D } = telefono();
  Object.assign(S, { pazienti: PAZ, aggiornato: ORA - H });
  S.esiti.set("E1", ESITI); S.esitiTs.set("E1", ORA - H);
  await F.discoScrivi(F.copiaFoto(S, "pcA"));
  const rec = cassa.get("copia:pcA"), k = cassa.get("copia.chiave");
  check(!!rec && rec.iv && rec.ct && Object.keys(rec).sort().join() === "ct,iv", "nella cassa «copia:pcA»: solo { iv, ct }");
  check(!Buffer.from(rec.ct).toString("latin1").includes("ROSSI") && !Buffer.from(rec.ct).toString("latin1").includes("Non focolai"), "…cifrata: né il nome né il referto in chiaro");
  check(k && k.algorithm && k.algorithm.name === "AES-GCM" && k.extractable === false, "la chiave: AES-GCM, NON estraibile");
  const l = await F.discoLeggi("pcA");
  check(l && l.pazienti[1].nome === "BIANCHI ANNA" && l.pc === "pcA", "riletta: la stessa");
  cassa.set("copia:pcB", rec);
  check(await F.discoLeggi("pcB") === null, "la copia di pcA spostata sotto pcB non si apre (il PC è nei dati autenticati)");
  // all'apertura: quella di QUEL PC, se vale
  const t2 = telefono();
  for (const [x, v] of cassa) t2.cassa.set(x, v);
  check(await t2.F.caricaCopia("pcC") === false && t2.S.pazienti === null, "aprendo con un altro PC: niente copia a schermo");
  check(await t2.F.caricaCopia("pcA") === true && t2.S.pazienti.length === 2 && t2.S.daCopia === ORA - H && t2.S.copie.has("E1"), "con pcA: subito l'elenco e la copia degli esiti, «dati delle HH:MM»");
  const t3 = telefono();
  for (const [x, v] of cassa) t3.cassa.set(x, v);
  t3.D.piu = 12 * H;
  check(await t3.F.caricaCopia("pcA") === false && !t3.cassa.has("copia:pcA") && t3.S.pazienti === null, "passate le 12 ore: non si mostra, e si cancella da sé");
  // scollegato (o tolto) quel PC
  await F.discoTogli("pcA");
  check(!cassa.has("copia:pcA") && cassa.has("copia:pcB"), "scollegato pcA: via la sua copia (le altre restano)");
  // «Cancella i dati salvati»
  await F.discoTogliTutte();
  check(![...cassa.keys()].some((x) => x.startsWith("copia")), "«Cancella i dati salvati»: tutte le copie, e la chiave");
  void D;
}

console.log("\ni dati freschi del PC prendono il posto della copia");
{
  const { S, F } = telefono();
  const mappaCopia = { mappe: [{ k: "ps" }] };
  F.copiaMetti(S, { v: 1, pc: "pcA", ts: ORA - H, pazienti: PAZ, mappa: mappaCopia, esiti: [["E1", { e: ESITI, ts: ORA - H }]], vista: { nome: "paziente", ep: "E1" }, scheda: "cartella" });
  check(S.daCopia === ORA - H && S.vista.ep === "E1" && S.scheda === "cartella" && S.riprendi && S.riprendi.ep === "E1", "la copia a schermo, sul paziente dov'eri (e, collegato, ci si riapre lì)");
  const fresca = [{ ep: "E2", nome: "BIANCHI ANNA" }];
  S.pazienti = fresca; F.copiaSostituita(S);
  check(S.daCopia === 0 && S.pazienti === fresca && S.mappa === null, "la risposta del PC al suo posto: niente fuso, la mappa della copia via (finché il PC non manda la sua), «dati delle» sparisce");
  F.copiaMetti(S, { v: 1, pc: "pcA", ts: ORA - H, pazienti: PAZ, mappa: mappaCopia, esiti: [] });
  const nuova = { mappe: [{ k: "alta" }] };
  S.mappa = nuova; F.copiaSostituita(S);
  check(S.mappa === nuova, "…la mappa arrivata dal PC resta");
}

console.log("\nnel codice vero, intorno");
const tutto = APP;
check(/cassaTogli\(id\); discoTogli\(id\);/.test(tutto) && /cassaTogli\(S\.coppia\.id\); discoTogli\(S\.coppia\.id\);/.test(tutto) && /discoTogliTutte\(\);   \/\/ \(nessun PC/.test(tutto),
  "«Scollega» un PC (o l'ultimo): via la sua copia; nessun PC: via tutte");
check(/if \(S\.coppia\) discoTogli\(S\.coppia\.id\);   \/\/ \(il ponte non lo riconosce più/.test(tutto), "4403 (il ponte non riconosce più il telefono): via la copia di quel PC");
check(/await caricaCopia\(p\.id\);   \/\/ \(solo la copia di QUEL PC\)/.test(tutto) && /await caricaCopia\(c\.id\);/.test(tutto), "all'apertura e passando a un altro PC: la copia di quel PC");
check(/copiaSostituita\(S\); potaCopie\(\);/.test(tutto), "carica e aggiornaLista: i dati freschi sostituiscono la copia");
check(/data-a="copiavia"/.test(tutto) && /if \(armaVia\("copia"\)\) \{ S\.nonSalvare = true;[^\n]*discoTogliTutte\(\)/.test(tutto), "nel ⋯: «Cancella i dati salvati», due tocchi");
check(/if \(!S\.canale && !auto && S\.daCopia && vedeDati\(\)\) \{\n\s*return dopoCollegato\(\)/.test(tutto) && /new Error\("PC non raggiungibile: niente fatto"\)/.test(tutto),
  "senza collegamento, il tocco che vuole il PC prova a collegarsi; se no «PC non raggiungibile: niente fatto» (mai in coda)");

// (giro 17) riaprendo l'app si torna dove si era DAVVERO: la vista va su disco subito quando cambia, non 1,5 s dopo
check(/if \(vistaOra\(\) !== vistaSalvata\) subito = true;/.test(tutto), "cambiata la vista (l'elenco, un paziente, la scheda): salvata subito — mai un paziente già lasciato alla riapertura");
// il medico che si muove nella copia, prima che il PC risponda: il paziente di prima non gli si riapre addosso, e «‹» non è un «niente fatto»
check(/if \(!auto\) S\.riprendi = null;/.test(tutto) && /S\.riprendi = null; render\(\); if \(S\.canale\) aggiornaLista\(\);/.test(tutto),
  "un tocco su un paziente o su «‹» dalla copia: «dov'eri» non vale più; «‹» senza sessione non rilegge (niente «PC non raggiungibile: niente fatto»)");
// (giro 18) le domande lasciate senza risposta da una sessione finita non diventano il perché dell'elenco: con la copia
// a schermo l'icona avrebbe detto «Sessione chiusa» anche dopo, a sessione nuova aperta («riparti», l'estensione riavviata)
check((tutto.match(/new Error\("Sessione chiusa"\)/g) || []).length === 1 && (tutto.match(/erroreChiusa\(\)/g) || []).length >= 4
  && /catch \(e\) \{ if \(!\(e && e\.chiusa\)\) S\.erroreLista = e\.message; \}/.test(tutto) && /if \(S\.daCopia && !e\.chiusa\) S\.erroreLista = e\.message;/.test(tutto),
  "«Sessione chiusa» delle domande in volo non va in S.erroreLista (carica, aggiornaLista): l'icona non lo ripete a sessione nuova");
console.log(`\ncopia-disco: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
