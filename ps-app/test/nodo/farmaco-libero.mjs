#!/usr/bin/env node
/*
 * Il farmaco scritto a mano (farmacoLibero): la tavola di verità e l'invariante, senza browser.
 *  1. il pezzo è UGUALE in public/ponte/app.js e in src/core/54-tabella-esami.js (lo stesso testo, carattere per carattere);
 *  2. la tavola: quello che il medico scrive → descrizione, dose, unità, via (e «di serie»), diluizione, frequenza,
 *     al bisogno — con le voci delle tendine della pagina Terapia d'esempio (test/fixtures/terapie.mjs) e con altre;
 *  3. su ogni riga l'invariante: ogni parola scritta è nella descrizione, in un campo o in tutt'e due (mai in
 *     nessuno); niente inventato (ogni campo viene da parole scritte, la via di serie a parte, segnata); niente
 *     convertito (la dose è il numero com'è scritto, l'unità è la voce che è la parola scritta o un suo sinonimo);
 *  4. il divario fra la descrizione e i campi (detto, mai riscritto), e il testo che va nella riga.
 * (npm run test:nodo)
 */
import { leggi } from "./chrome-finto.mjs";
import { UM, VIE, DILUIZIONI } from "../fixtures/terapie.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const json = (x) => JSON.stringify(x);
const DA = "  // ---- il farmaco scritto a mano: QUESTO pezzo", A = "  // ---- fine del farmaco scritto a mano ----";
const pezzo = (src) => { const i = src.indexOf(DA), j = src.indexOf(A, i); if (i < 0 || j < 0) throw new Error("pezzo non trovato"); return src.slice(i, j + A.length); };
const PC = pezzo(leggi("src/core/54-tabella-esami.js")), TEL = pezzo(leggi("../public/ponte/app.js"));

console.log("1. lo stesso pezzo sul PC e sul telefono");
check(PC === TEL, `public/ponte/app.js e 54-tabella-esami.js: lo stesso testo (${PC.length} caratteri)`);
const fai = (src) => new Function(`${src}\nreturn { farmacoLibero, farmacoTesto, farmacoDaLibero, farmacoChips, farmacoCampi, farmacoDivario, libAlto };`)();
const L = fai(PC), T = fai(TEL);

const lista = (l, numeri = false) => l.map((t, i) => ({ v: numeri ? String(i + 1) : t, t }));
// (bisogno: come la pagina d'esempio chiama la spunta AL_BISOGNO — il title della sua cella)
const OPZ = { um: lista(UM), via: lista(VIE), dil: lista(DILUIZIONI, true), bisogno: "Al bisogno" };
const SENZA_AB = { ...OPZ, bisogno: "" }, AB = { ...OPZ, bisogno: "AB" };          // la spunta senza nome, o con un altro
const ALTO = { um: lista(UM.map((x) => x.toUpperCase())), via: lista(VIE.map((x) => x.toUpperCase())), dil: lista(DILUIZIONI.map((x) => x.toUpperCase()), true) };
const SENZA_SL = { ...OPZ, via: OPZ.via.filter((o) => o.t !== "sl") };
const SENZA_EV = { ...OPZ, via: OPZ.via.filter((o) => o.t !== "ev") };          // solo «ev lenta», «ev inf»: mai di serie
const DUE_EV = { ...OPZ, via: [...OPZ.via, { v: "EV2", t: "EV" }] };              // due voci «EV»: nessuna di serie

// [scritto, voci, atteso] — atteso: descr, qta, um (scritta), via (scritta), serie, dil (scritta), freq, bis, nome
const C = (descr, qta = "", um = "", via = "", serie = false, dil = "", freq = "", bis = false) => ({ descr, qta, um, via, serie, dil, freq, bis });
const CASI = [
  // i due esempi del medico
  ["furosemide 20mg", OPZ, C("FUROSEMIDE 20MG", "20", "mg", "ev", true)],
  ["ceftriaxone 2 g ev in 100 ml sf", OPZ, C("CEFTRIAXONE 2 G", "2", "g", "ev", false, "fisiologica 100 ml")],
  // la virgola, il punto, la frazione
  ["ketoprofene 2,5 mg im", OPZ, C("KETOPROFENE 2,5 MG", "2,5", "mg", "im")],
  ["diazepam 0.5 mg os", OPZ, C("DIAZEPAM 0.5 MG", "0.5", "mg", "os")],
  ["midazolam 2.5mg ev", OPZ, C("MIDAZOLAM 2.5MG", "2.5", "mg", "ev")],
  ["bisoprololo 1/2 cpr os", OPZ, C("BISOPROLOLO 1/2 CPR", "1/2", "cpr", "os")],
  ["bisoprololo 1/2cp per os", OPZ, C("BISOPROLOLO 1/2CP", "1/2", "cpr", "os")],
  // mcg e mg, µg, UI e U
  ["vitamina b12 1000 mcg im", OPZ, C("VITAMINA B12 1000 MCG", "1000", "mcg", "im")],
  ["cianocobalamina 500 µg im", OPZ, C("CIANOCOBALAMINA 500 µG", "500", "mcg", "im")],
  ["fentanil 50 mcg in 10 ml sf ev", OPZ, C("FENTANIL 50 MCG", "50", "mcg", "ev", false, "fisiologica 10 ml")],
  ["eparina 5000 UI sc", OPZ, C("EPARINA 5000 UI", "5000", "UI", "sc")],
  ["enoxaparina 4000 ui sc", OPZ, C("ENOXAPARINA 4000 UI", "4000", "UI", "sc")],
  ["insulina rapida 10 U sc", OPZ, C("INSULINA RAPIDA 10 U", "", "", "sc")],                  // U non è una voce: resta, il campo a lui
  // cc e cm3 SONO ml (un sinonimo, come mcg/µg: mai una conversione) — la descrizione com'è scritta, la dose nei campi
  ["sf 500cc", OPZ, C("SF 500CC", "500", "ml", "ev", true)],
  ["SF 500cc", OPZ, C("SF 500CC", "500", "ml", "ev", true)],
  ["SF 500 CC ev", OPZ, C("SF 500 CC", "500", "ml", "ev")],
  ["glucosata 5% 250cm3 ev", OPZ, C("GLUCOSATA 5% 250CM3", "250", "ml", "ev")],
  ["sf 100 cm3", OPZ, C("SF 100 CM3", "100", "ml", "ev", true)],
  ["sf 500cc", { ...OPZ, um: lista(["mg", "g", "fl"]) }, C("SF 500CC", "", "", "ev", true)],                     // la pagina non ha ml: resta scritto
  ["sf 500cc", { ...OPZ, um: [...lista(UM), { v: "ML2", t: "ML" }] }, C("SF 500CC", "", "", "ev", true)],      // due voci ml: nessuna
  ["sf 500cc", { ...OPZ, um: [...lista(UM), { v: "cc", t: "cc" }] }, C("SF 500CC", "500", "cc", "ev", true)],   // la pagina ha «cc»: quella
  // un'unità che non è una voce: la forza resta nel nome
  ["sf 500 litri", OPZ, C("SF 500 LITRI", "", "", "ev", true)],
  ["morfina 10 mg/ml ev", OPZ, C("MORFINA 10 MG/ML", "", "", "ev")],
  ["potassio cloruro 20 meq in 500 ml sf", OPZ, C("POTASSIO CLORURO 20 MEQ", "", "", "ev", true, "fisiologica 500 ml")],
  ["glucosio 33% 2 fl ev", OPZ, C("GLUCOSIO 33% 2 FL", "2", "fl", "ev")],
  // due numeri con l'unità: nessuna dose (non si indovina quale)
  ["paracetamolo 500 mg 2 cpr os", OPZ, C("PARACETAMOLO 500 MG 2 CPR", "", "", "os")],
  ["adrenalina 1 mg 1 fl im", OPZ, C("ADRENALINA 1 MG 1 FL", "", "", "im")],
  ["amoxicillina 1 g x 3 os", OPZ, C("AMOXICILLINA 1 G X 3", "1", "g", "os")],
  // la diluizione: una voce sola, o resta scritta
  ["ceftriaxone 2 g in 100 ml", OPZ, C("CEFTRIAXONE 2 G IN 100 ML", "2", "g", "ev", true)],          // fisiologica o glucosata 100: ambigua
  ["ceftriaxone 2 g ev in sf", OPZ, C("CEFTRIAXONE 2 G IN SF", "2", "g", "ev")],                     // fisiologica da quanti ml?
  ["ceftriaxone 2 g in 250 ml sg ev", OPZ, C("CEFTRIAXONE 2 G IN 250 ML SG", "2", "g", "ev")],      // glucosata 5% o 10%
  ["pantoprazolo 40 mg ev in 100 ml sf", OPZ, C("PANTOPRAZOLO 40 MG", "40", "mg", "ev", false, "fisiologica 100 ml")],
  ["ketoprofene 160mg ev in 100ml sf", OPZ, C("KETOPROFENE 160MG", "160", "mg", "ev", false, "fisiologica 100 ml")],
  ["amiodarone 300 mg in 250 ml glucosata 5% ev", OPZ, C("AMIODARONE 300 MG", "300", "mg", "ev", false, "glucosata 5% 250 ml")],
  // la via: una voce, due parole, sinonimi; una via che la pagina non ha resta scritta (e niente EV di serie)
  ["ketorolac 30 mg ev lenta", OPZ, C("KETOROLAC 30 MG", "30", "mg", "ev lenta")],
  ["salbutamolo 2 puff inal", OPZ, C("SALBUTAMOLO 2 PUFF", "2", "puff", "inal")],
  ["salbutamolo 2 puff aerosol", OPZ, C("SALBUTAMOLO 2 PUFF", "2", "puff", "inal")],
  ["omeprazolo 20 mg per os", OPZ, C("OMEPRAZOLO 20 MG", "20", "mg", "os")],
  ["diclofenac 75 mg intratecale", OPZ, C("DICLOFENAC 75 MG INTRATECALE", "75", "mg", "")],
  ["nitroglicerina 0,3 mg sl", SENZA_SL, C("NITROGLICERINA 0,3 MG SL", "0,3", "mg", "")],
  ["metoclopramide 10 mg ev im", OPZ, C("METOCLOPRAMIDE 10 MG EV IM", "10", "mg", "")],           // due vie: nessuna
  ["paracetamolo 1 g os", OPZ, C("PARACETAMOLO 1 G", "1", "g", "os")],
  // la via di serie: EV, solo se la pagina ha UNA voce che è proprio «EV»
  ["paracetamolo", OPZ, C("PARACETAMOLO", "", "", "ev", true)],
  ["furosemide 20mg", SENZA_EV, C("FUROSEMIDE 20MG", "20", "mg", "")],
  ["furosemide 20mg", DUE_EV, C("FUROSEMIDE 20MG", "20", "mg", "")],
  ["furosemide 20mg im", SENZA_EV, C("FUROSEMIDE 20MG", "20", "mg", "im")],
  // la frequenza non si legge (LIB_FREQ spento: che cosa vuol dire FREQUENZA non si sa): resta nella descrizione
  ["paracetamolo 1 g os ogni 8 ore", OPZ, C("PARACETAMOLO 1 G OGNI 8 ORE", "1", "g", "os")],
  ["amoxicillina 1 g os x3", OPZ, C("AMOXICILLINA 1 G X3", "1", "g", "os")],
  ["ketoprofene 50 mg os bid", OPZ, C("KETOPROFENE 50 MG BID", "50", "mg", "os")],
  ["naloxone 0,4 mg ev ogni 2 ore ogni 4 ore", OPZ, C("NALOXONE 0,4 MG OGNI 2 ORE OGNI 4 ORE", "0,4", "mg", "ev")],
  // «al bisogno»: la spunta, solo se la pagina la chiama proprio «Al bisogno»
  ["paracetamolo 1 g os ogni 8h al bisogno", OPZ, C("PARACETAMOLO 1 G OGNI 8H", "1", "g", "os", false, "", "", true)],
  ["tramadolo 100 mg im al bisogno", OPZ, C("TRAMADOLO 100 MG", "100", "mg", "im", false, "", "", true)],
  ["tramadolo 100 mg im al bisogno", SENZA_AB, C("TRAMADOLO 100 MG AL BISOGNO", "100", "mg", "im")],
  ["tramadolo 100 mg im al bisogno", AB, C("TRAMADOLO 100 MG AL BISOGNO", "100", "mg", "im")],
  // maiuscole, minuscole, spazi
  ["  FUROSEMIDE   20  MG  ", OPZ, C("FUROSEMIDE 20 MG", "20", "mg", "ev", true)],
  ["Furosemide 20 Mg EV", OPZ, C("FUROSEMIDE 20 MG", "20", "mg", "ev")],
  ["furosemide 20mg", ALTO, C("FUROSEMIDE 20MG", "20", "MG", "EV", true)],
  ["ceftriaxone 2 g ev in 100 ml sf", ALTO, C("CEFTRIAXONE 2 G", "2", "G", "EV", false, "FISIOLOGICA 100 ML")],
  ["ringer 500 ml ev", OPZ, C("RINGER 500 ML", "500", "ml", "ev")],
  ["ondansetron 4 mg ev", OPZ, C("ONDANSETRON 4 MG", "4", "mg", "ev")],
  ["acido acetilsalicilico 100 mg", OPZ, C("ACIDO ACETILSALICILICO 100 MG", "100", "mg", "ev", true)],
];

console.log(`\n2. la tavola (${CASI.length} righe) e 3. l'invariante su ogni riga`);
const SIN = { um: [["mcg", "µg", "ug"], ["cp", "cpr"], ["ml", "cc", "cm3"]], via: [["ev", "e.v.", "endovena"], ["im", "i.m.", "intramuscolo"], ["sc", "s.c.", "sottocute"], ["os", "per os"], ["sl", "sublinguale"], ["inal", "aerosol"], ["rett", "rettale"]] };
const stessa = (parola, o, classi) => { const w = parola.toLowerCase(), t = o.t.toLowerCase(), v = o.v.toLowerCase(); return w === t || w === v || classi.some((k) => k.includes(w) && (k.includes(t) || k.includes(v))); };
function invariante(scritto, x, opz) {
  const parole = scritto.split(/\s+/).filter(Boolean);
  const perche = [];
  // ogni parola: nella descrizione, in un campo, o in tutt'e due — nell'ordine, nessuna persa, nessuna aggiunta
  if (json(x.pezzi.map((p) => p.t)) !== json(parole)) perche.push("le parole non sono quelle scritte");
  if (x.pezzi.some((p) => !["descr", "dose", "via", "dil", "freq", "bisogno"].includes(p.dove))) perche.push("una parola senza posto");
  const inDescr = x.pezzi.filter((p) => p.dove === "descr" || p.dove === "dose").map((p) => p.t);
  if (x.descr !== L.libAlto(inDescr.join(" "))) perche.push("la descrizione non è il testo scritto (meno via e diluizione)");
  if (x.descr.toLowerCase() !== inDescr.join(" ").toLowerCase()) perche.push("la descrizione cambia più delle maiuscole");
  const di = (k) => x.pezzi.filter((p) => p.dove === k).map((p) => p.t);
  // la dose: il numero com'è scritto, e la voce è l'unità scritta (o un sinonimo) — niente convertito
  const dose = di("dose");
  if (!!x.qta !== !!dose.length || !!x.um !== !!x.qta) perche.push("dose e unità senza le loro parole");
  if (x.qta) {
    const tutto = dose.join(" "), m = /^(\S+?)\s*(\S+)$/.exec(dose.length === 2 ? tutto : tutto.replace(/^([\d.,/]+)/, "$1 "));
    if (!m || m[1] !== x.qta || !stessa(m[2], x.um, SIN.um) || !opz.um.includes(x.um)) perche.push(`la dose non è quella scritta (${tutto} → ${x.qta} ${x.um && x.um.t})`);
  }
  // la via: una voce della pagina, dalle parole scritte; o di serie (EV proprio, segnata), solo senza una via scritta
  if (x.via && !opz.via.includes(x.via)) perche.push("una via che la pagina non ha");
  if (x.via && !x.viaSerie && !stessa(di("via").join(" "), x.via, SIN.via)) perche.push("la via non è quella scritta");
  if (x.viaSerie && (di("via").length || !/^ev$/i.test(x.via.t))) perche.push("la via di serie non è EV, o c'era una via scritta");
  if (!x.via && di("via").length) perche.push("parole tolte per una via che non c'è");
  // la diluizione: mai di serie; ogni sua parola nella voce
  if (!!x.dil !== !!di("dil").length || (x.dil && !opz.dil.includes(x.dil))) perche.push("la diluizione senza le sue parole");
  if (!!x.freq !== !!di("freq").length || (x.freq && !di("freq").join(" ").includes(x.freq))) perche.push("la frequenza non è quella scritta");
  if (x.bisogno !== !!di("bisogno").length) perche.push("«al bisogno» non scritto");
  return perche;
}
for (const [scritto, opz, a] of CASI) {
  const x = L.farmacoLibero(scritto, opz), y = T.farmacoLibero(scritto, opz);
  const vale = { descr: x.descr, qta: x.qta, um: x.um ? x.um.t : "", via: x.via ? x.via.t : "", serie: x.viaSerie, dil: x.dil ? x.dil.t : "", freq: x.freq, bis: x.bisogno };
  const inv = invariante(scritto, x, opz);
  check(json(vale) === json(a) && !inv.length && json(x) === json(y),
    `«${scritto}»${opz === OPZ ? "" : " (altre voci)"} → ${x.descr} · dose ${x.qta || "—"} · unità ${vale.um || "—"} · via ${vale.via || "—"}${x.viaSerie ? " (di serie)" : ""}${x.dil ? ` · dil. ${vale.dil}` : ""}${x.freq ? ` · ogni ${x.freq} ore` : ""}${x.bisogno ? " · al bisogno" : ""}${json(vale) === json(a) ? "" : `  ATTESO ${json(a)}`}${inv.length ? `  INVARIANTE: ${inv.join("; ")}` : ""}`);
}

// ------------------------------------------------------------------ 3b. la frequenza, spenta
// La regola della frequenza c'è, ma spenta (LIB_FREQ = ""): si accende con UN significato deciso dal medico. Questa
// prova la accende per finta, col significato «ore», e resta SPENTA finché non si sa (PROVA_FREQ): allora si
// accende anche qui, e la tavola sopra cambia di conseguenza.
const PROVA_FREQ = false;
console.log(`\n3b. la frequenza: ${PROVA_FREQ ? "accesa (ore)" : "spenta — la prova è qui, non eseguita"}`);
check(/\n  const LIB_FREQ = "";\n/.test(PC), "nel codice LIB_FREQ è spento: la frequenza scritta resta nella descrizione");
if (PROVA_FREQ) {
  const F = fai(PC.replace('\n  const LIB_FREQ = "";\n', '\n  const LIB_FREQ = "ore";\n'));
  for (const [scritto, freq, descr] of [["paracetamolo 1 g os ogni 8 ore", "8", "PARACETAMOLO 1 G"], ["paracetamolo 1 g os ogni 8h", "8", "PARACETAMOLO 1 G"],
    ["naloxone 0,4 mg ev ogni 2 ore ogni 4 ore", "", "NALOXONE 0,4 MG OGNI 2 ORE OGNI 4 ORE"], ["amoxicillina 1 g os x3", "", "AMOXICILLINA 1 G X3"]]) {
    const x = F.farmacoLibero(scritto, OPZ);
    check(x.freq === freq && x.descr === descr && !invariante(scritto, x, OPZ).length, `(ore) «${scritto}» → frequenza ${x.freq || "—"} · ${x.descr}`);
  }
}

// ------------------------------------------------------------------ 4. il nome per la tendina, il testo nella riga, il divario
console.log("\n4. il nome per la tendina, il testo che va nella riga, il divario fra descrizione e campi");
check(L.farmacoLibero("furosemide 20mg ev", OPZ).nome === "furosemide" && L.farmacoLibero("ceftriaxone 2 g ev in 100 ml sf", OPZ).nome === "ceftriaxone"
  && L.farmacoLibero("sf 500 litri", OPZ).nome === "sf 500 litri" && L.farmacoLibero("sf 500cc", OPZ).nome === "sf",
  "la ricerca nella tendina: solo il nome (via dose, unità, via e diluizione; la forza che non è una dose resta)");
const v = L.farmacoDaLibero(L.farmacoLibero("furosemide 20mg", OPZ));
check(v.nuovo && v.codice === "" && v.viaSerie && v.dil === null && v.durata === "" && !v.continua, "pronto per la dose: scritto a mano, senza codice, la via di serie segnata, la diluizione vuota");
check(json(L.farmacoChips(L.farmacoLibero("furosemide 20mg", OPZ))) === json([["Dose", "20"], ["Unità", "mg"], ["Via", "ev · di serie"]]),
  "la riga «Inserisci»: Dose 20 · Unità mg · Via ev · di serie");
check(L.farmacoTesto({ descr: " furosemide   20mg ", nuovo: true }) === "FUROSEMIDE 20MG" && L.farmacoTesto({ descr: "Sf 500cc" }) === "Sf 500cc",
  "il testo nella riga: scritto a mano in maiuscolo e gli spazi in fila; una voce della tendina com'è");
check(L.farmacoDivario({ ...v }, OPZ) === "", "dose e unità dei campi uguali a quelle della descrizione: niente da dire");
check(L.farmacoDivario({ ...v, qta: "40" }, OPZ) === "Nella descrizione c'è 20MG, nei campi 40 mg", `cambiata la dose: «${L.farmacoDivario({ ...v, qta: "40" }, OPZ)}» (la descrizione non si riscrive)`);
check(L.farmacoDivario({ ...v, um: OPZ.um.find((o) => o.t === "g") }, OPZ) === "Nella descrizione c'è 20MG, nei campi 20 g", "cambiata l'unità: detto");
// «SF 500CC» nella descrizione e 500 ml nei campi: la stessa cosa (cc È ml), niente da dire; 1000 ml sì
const sf = L.farmacoDaLibero(L.farmacoLibero("SF 500cc", OPZ)), ml = OPZ.um.find((o) => o.t === "ml");
check(sf.qta === "500" && sf.um === ml && L.farmacoDivario(sf, OPZ) === "" && T.farmacoDivario(sf, OPZ) === ""
  && L.farmacoDivario({ ...sf, descr: "SF 500CM3" }, OPZ) === "" && L.farmacoDivario({ ...sf, descr: "sf 500 CC" }, OPZ) === "",
  "«SF 500CC» (o 500CM3, 500 CC) nella descrizione e 500 ml nei campi: la stessa dose, nessun avviso");
check(L.farmacoDivario({ ...sf, qta: "1000" }, OPZ) === "Nella descrizione c'è 500CC, nei campi 1000 ml", `cambiata la dose di «SF 500CC»: «${L.farmacoDivario({ ...sf, qta: "1000" }, OPZ)}»`);
check(L.farmacoDivario({ ...v, descr: "furosemide" }, OPZ) === "" && L.farmacoDivario({ ...v, qta: "40", nuovo: false }, OPZ) === "",
  "una descrizione senza dose, o un farmaco della tendina: niente");
const campi = L.farmacoCampi({ ...v, qta: "20" });
check(json(campi) === json([["Descrizione", "FUROSEMIDE 20MG"], ["Dose", "20"], ["Unità", "mg"], ["Via", "ev"], ["Diluizione", "—"]]),
  `il riepilogo, campo per campo: ${campi.map((c) => c.join(" ")).join(" · ")}`);

console.log(`\nfarmaco-libero: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
