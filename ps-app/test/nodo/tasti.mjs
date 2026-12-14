#!/usr/bin/env node
/*
 * I tasti (3.98.6), senza browser: le regole del campo dove il medico scrive, lette dai sorgenti e provate con un
 * orologio finto. (La prova nel browser, coi campi veri: test/tasti.mjs.)
 *   - rifaiTenendo, dopoPausa e perFotogramma: lo STESSO testo nel pannello (src/core/05-utili.js) e nel telefono
 *     (public/ponte/app.js);
 *   - dopoPausa: niente prima di mezzo secondo dall'ultimo tasto, una volta sola dopo; un tasto nuovo la rimanda;
 *     una risposta arrivata dopo un tasto nuovo è vecchia (vale() falso); ora() e annulla();
 *   - il segno dell'ultimo tocco: al più una scrittura al secondo nella memoria del browser, e l'ultima arriva;
 *   - nessun gestore di un tasto ridisegna il pannello, la Tabella o il foglio del telefono.
 *   (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const qui = dirname(fileURLToPath(import.meta.url));
const leggi = (...p) => readFileSync(join(qui, "..", "..", ...p), "utf8");
const PC = leggi("src", "core", "05-utili.js"), TEL = leggi("..", "public", "ponte", "app.js");
const pezzo = (s, da, a) => { const i = s.indexOf(da), j = s.indexOf(a, i + da.length); if (i < 0 || j < 0) throw new Error("non trovato: " + da); return s.slice(i, j); };
const funz = (s, nome) => {
  const i = s.indexOf(`  function ${nome}(`);
  if (i < 0) throw new Error("non trovata: " + nome);
  let d = 0;
  for (let k = s.indexOf("{", i); k < s.length; k++) { if (s[k] === "{") d++; else if (s[k] === "}" && !--d) return s.slice(i, k + 1); }
  throw new Error("incompleta: " + nome);
};

console.log("\nlo stesso testo sul PC e sul telefono");
const R_PC = pezzo(PC, "  // ---- rifaiTenendo:", "  // ---- fine rifaiTenendo"), R_TEL = pezzo(TEL, "  // ---- rifaiTenendo:", "  // ---- fine rifaiTenendo");
check(R_PC === R_TEL, "rifaiTenendo: identica nei due file");
check(funz(PC, "dopoPausa") === funz(TEL, "dopoPausa") && funz(PC, "perFotogramma") === funz(TEL, "perFotogramma"), "dopoPausa e perFotogramma: identiche nei due file");
check(/const CERCA_PAUSA_MS = 500;/.test(PC) && /const CERCA_PAUSA_MS = 500;/.test(TEL), "la pausa: 500 ms, sul PC e sul telefono");
check(/Del campo non si tocca il valore né lo\n {2}\/\/ stile/.test(R_PC) && /tieni = i === 0 \? \["value", "style"\] : \[\]/.test(R_PC), "rifaiTenendo: del campo tenuto non tocca né il valore né lo stile");

// ---- dopoPausa con un orologio finto
console.log("\ndopoPausa: mezzo secondo dopo l'ultimo tasto, una volta");
{
  let ora = 0, timers = [], id = 0;
  const setTimeout = (fn, ms) => { timers.push({ id: ++id, t: ora + ms, fn }); return id; };
  const clearTimeout = (x) => { timers = timers.filter((y) => y.id !== x); };
  const avanti = (ms) => { const fine = ora + ms; for (;;) { const p = timers.filter((x) => x.t <= fine).sort((a, b) => a.t - b.t)[0]; if (!p) break; ora = p.t; timers = timers.filter((x) => x !== p); p.fn(); } ora = fine; };
  const dopoPausa = new Function("setTimeout", "clearTimeout", `const CERCA_PAUSA_MS = 500;\n${funz(PC, "dopoPausa")}\nreturn dopoPausa;`)(setTimeout, clearTimeout);
  const fatte = [], vecchie = [];
  const cerca = dopoPausa((vale) => { const n = fatte.length; fatte.push(ora); vecchie.push(vale); return n; });
  for (let i = 0; i < 40; i++) { cerca(); avanti(83); }   // 40 tasti a 12 al secondo
  check(fatte.length === 0, `40 tasti a 12 al secondo: nessuna ricerca mentre scrive (${fatte.length})`);
  avanti(500 - 83 - 1);
  check(fatte.length === 0, "499 ms dopo l'ultimo tasto: ancora niente");
  avanti(1);
  check(fatte.length === 1, `a 500 ms: una ricerca (${fatte.length})`);
  avanti(2000);
  check(fatte.length === 1, "e poi più niente");
  check(vecchie[0](), "la risposta di quella ricerca vale, finché non arriva un tasto");
  cerca();
  check(!vecchie[0](), "un tasto dopo: la risposta di prima è vecchia (vale() falso) — non si mostra");
  check(cerca.inAttesa(), "…e la ricerca nuova aspetta la pausa");
  cerca.ora();
  check(fatte.length === 2 && !cerca.inAttesa(), "ora() (Invio prima della pausa): subito, una");
  avanti(1000);
  check(fatte.length === 2, "…e non un'altra alla fine della pausa");
  cerca(); cerca.annulla(); avanti(1000);
  check(fatte.length === 2 && !vecchie[1](), "annulla() (Esc, il campo lasciato): niente, e la risposta di prima è vecchia");
}

// ---- il segno dell'ultimo tocco: al più una scrittura al secondo
console.log("\nil segno dell'ultimo tocco (tocco.v1): al più una scrittura al secondo, l'ultima arriva");
{
  let ora = 1e6, timers = [], id = 0;
  const setTimeout = (fn, ms) => { timers.push({ id: ++id, t: ora + ms, fn }); return id; };
  const avanti = (ms) => { const fine = ora + ms; for (;;) { const p = timers.filter((x) => x.t <= fine).sort((a, b) => a.t - b.t)[0]; if (!p) break; ora = p.t; timers = timers.filter((x) => x !== p); p.fn(); } ora = fine; };
  const scritte = [];
  const localStorage = { setItem: (k, v) => scritte.push([ora, k, v]) };
  const src = pezzo(PC, "  let toccoQui = 0, toccoScritto = 0, toccoT = 0;", "  function toccatoDopo(");
  const segnaTocco = new Function("setTimeout", "localStorage", "Date", "NS", "TOCCO", `${src}\nreturn segnaTocco;`)(setTimeout, localStorage, { now: () => ora }, "psassist:", "tocco.v1");
  for (let i = 0; i < 40; i++) { segnaTocco(); avanti(83); }
  avanti(2000);
  const ultimo = 1e6 + 39 * 83;
  check(scritte.length >= 3 && scritte.length <= 5, `40 tasti in 3,3 s: ${scritte.length} scritture (prima, a ogni tasto: una ogni 300 ms, 11)`);
  check(scritte.every((x, i) => !i || x[0] - scritte[i - 1][0] >= 1000), "mai due scritture a meno di un secondo");
  check(scritte.at(-1)[2] === String(ultimo) && scritte.at(-1)[1] === "psassist:tocco.v1", "l'ultima scritta è l'ora dell'ultimo tasto");
}

// ---- nessun gestore di un tasto ridisegna
console.log("\nnessun gestore di un tasto ridisegna il pannello, la Tabella o il foglio del telefono");
{
  const S51 = leggi("src", "core", "51-panel-schede.js"), S53 = leggi("src", "core", "53-panel-finestra.js"), S54 = leggi("src", "core", "54-tabella-esami.js");
  const S79 = leggi("src", "core", "79-diagnosi-pagina.js"), S49 = leggi("src", "core", "49-panel-dafare.js"), S45 = leggi("src", "core", "45-panel-viste.js");
  const corpo = (s, da) => { const i = s.indexOf(da); if (i < 0) return ""; let d = 0; for (let k = s.indexOf("{", i + da.length - 1); k < s.length; k++) { if (s[k] === "{") d++; else if (s[k] === "}" && !--d) return s.slice(i, k + 1); } return ""; };
  // (3.99.4) il foglio della terapia sono le scatole: una scatola scritta non ridisegna — il valore, Dose e Unità sul
  // posto, i preferiti e il riepilogo al fotogramma; e la tendina dei farmaci non si cerca più
  const tq = corpo(TEL, '  function scriveScatola(t) {');
  check(!!tq && !/render\(\)/.test(tq) && /prefPresto\(\)/.test(tq) && /riepPresto\(\)/.test(tq), "telefono · una scatola della terapia: niente ridisegno, i preferiti e il riepilogo al fotogramma");
  check(!/cercaPresto|cercaFarmaco|nomeCercaTer/.test(TEL), "telefono · niente più ricerca nella tendina dei farmaci mentre si scrive");
  check(/t\.id === "eocerca"\) \{ S\.eoQ = t\.value; renderPresto\(\); \}/.test(TEL) && /t\.id === "etitesto" && S\.eti\) \{[^}]*renderPresto\(\); \}/.test(TEL),
    "telefono · la ricerca degli EO e il testo dell'etichetta: un ridisegno per fotogramma, la casella tenuta");
  check(/tenuto = eTesto\(att\) && rifaiTenendo\(\$app, tutto, att\)/.test(TEL) && /if \(fuoco && !tenuto\)/.test(TEL), "telefono · ogni ridisegno tiene il campo dove si scrive (e allora non gli rimette il fuoco)");
  const terq = corpo(S51, '      $("#terq")?.addEventListener("input", (e) => {');
  check(!!terq && !/render|terRidisegna/.test(terq), "PC · ⋯ Terapia: la casella non ridisegna il pannello");
  const icd = corpo(S51, '      q.addEventListener("input", () => {');
  check(!!icd && /cerca\(\)/.test(icd) && !/icdCerca\(/.test(icd), "PC · la diagnosi ICD-10: la ricerca dopo la pausa");
  const q = corpo(S53, '          qEl.addEventListener("input", () => {');
  check(!!q && !/this\.render\(\)/.test(q) && !/esamiDalQuesito/.test(q) && /qEl\._cerca\(\)/.test(q), "PC · «Quesito o esame…»: niente ridisegno, la ricerca degli esami dopo la pausa");
  const ac = corpo(S53, '          ac.addEventListener("input", () => {');
  check(!!ac && !/this\.render\(\)/.test(ac) && /ac\._cerca\(\)/.test(ac), "PC · «altri esami…»: lo stesso");
  const tf = corpo(S54, '  function farmaciScrive(e) {');
  check(!!tf && /if \(e\.type === "input"\) farmaciRiepPresto\(\); else farmaciRidisegna\(\);/.test(tf) && /farmaciAnteprima\(\)/.test(tf),
    "PC · Tabella «Farmaci»: una scatola scritta non ridisegna (i preferiti e il riepilogo al fotogramma); solo una tendina o una spunta");
  check(/const tenuta = !!fid && eTesto\(a\) && rifaiTenendo\(TB\.inn, html, a\);/.test(S54), "PC · la Tabella si ridisegna tenendo la casella dove si scrive");
  const dp = corpo(S79, '    x.campo.addEventListener("input", () => {');
  check(!!dp && /cerca\(\)/.test(dp) && !/dpagDisegna\(panel, x\);\s*\}\);$/.test(dp), "PC · la diagnosi nella pagina di dimissione: la ricerca dopo la pausa");
  check(/const suggerisci = perFotogramma\(/.test(S49) && /const presto = perFotogramma\(/.test(S49), "PC · Da fare: il suggerimento e «per chi?» al fotogramma");
  check(/const rinvio = staBattendo\(this\.root\);/.test(S45), "PC · un ridisegno del pannello da fuori aspetta la pausa di chi scrive");
}

// ---- (3.99.0) la coda del gestionale e i nomi delle stampanti
console.log("\nla coda del gestionale ticchetta, i nomi delle stampanti: mai sopra chi scrive");
{
  check(/if \(opz\.fuori && eTesto\(att\) && !tutto\.includes\(`id="\$\{att\.id\}"`\)\) return;/.test(TEL), "telefono · un ridisegno a tempo con un campo che non ci sarebbe più: aspetta");
  check(/S\.azioni\.some\(\(a\) => a\.tipo === "g" && a\.stato === "attesa"\)\) \{ render\(\{ fuori: true \}\); gInvia\(\); \}/.test(TEL), "telefono · il conto alla rovescia della coda (15 s): render({ fuori }), il campo tenuto");
  check(/clearInterval\(tCoda\); tCoda = 0; \}\n\s*render\(\{ fuori: true \}\);/.test(TEL), "telefono · «In coda · 0:24» (ogni secondo): render({ fuori })");
  check(/S\.fase === "pronta"\) render\(\{ fuori: true \}\);/.test(TEL), "telefono · i promemoria (30 s): render({ fuori }), anche col medico in un campo");
  check(/<input id="strin" type="text"/.test(TEL) && /<input id="starin" type="text"/.test(TEL), "telefono · i nomi di stampante e stazione hanno un id: il ridisegno li tiene");
  const ST = leggi("extension", "stampanti.js");
  check((ST.match(/dopoIlNome\(/g) || []).length >= 3 && /ch\["stampa\.alias"\]\)\) dopoIlNome\(/.test(ST) && /ch\["stazione\.tolte"\]\)\)\) dopoIlNome\(mostraStazione\)/.test(ST),
    "Impostazioni · «Rinomina» (stampanti e stazioni): la pagina non si ridisegna finché il medico è nel campo");
}

console.log(`\ntasti: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
