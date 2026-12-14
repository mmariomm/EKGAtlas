#!/usr/bin/env node
/*
 * La riga della terapia (3.99.4, deciso dal medico: «dammi tutte le scatole da riempire… quella del testo diventa
 * descrizione. Ma non devi cercare o abbinare la descrizione ad un farmaco in prontuario» — «la via: una tendina» —
 * «le migliaia sono 25000, senza punto»), senza browser, con le funzioni VERE:
 *  1. il pezzo è UGUALE in public/ponte/app.js e in src/core/54-tabella-esami.js (lo stesso testo, carattere per carattere);
 *  2. le scatole vengono dal modulo: campiRigaTer (85-terapia.js) sulla pagina Terapia d'esempio (test/fixtures/
 *     terapie.mjs, in un DOM finto) — ogni campo della riga nuova nell'ordine della pagina, con la sua scritta, il tipo,
 *     le voci, il valore di partenza; anche VELOCITA, che le pagine d'esempio prima non avevano; i tecnici (TERAPIA_PROG,
 *     CODICE, PRINCIPIO_ATTIVO…), i nascosti, quelli in sola lettura o spenti, no;
 *  3. la partenza: la via EV se la tendina ne ha UNA, se no vuota e «Conferma» spento; la diluizione vuota; la
 *     frequenza com'è nella pagina; la descrizione vuota;
 *  4. Dose e Unità dalla descrizione («furosemide 20mg» → 20 · mg), solo una dose certa, solo finché non le tocca lui;
 *     «25.000», «1,000», «1.000.000» mai (le migliaia si scrivono senza punto), «25000» sì;
 *  5. la scatola Dose: «25.000» rifiutato («Le migliaia si scrivono senza punto: 25000», «Conferma» spento), «25000»,
 *     «2,5», «0.5», «1/2» sì;
 *  6. che cosa si manda (terVoce): la descrizione in maiuscolo, e SOLO le scatole diverse da come la pagina le mette —
 *     la frequenza com'è scritta nella sua scatola, mai letta dalla descrizione; mai un campo tecnico;
 *  7. la riga scritta e riletta nella pagina d'esempio (scatoleTer, rilettaScatoleTer, il DOM finto): le scatole nei loro
 *     campi, il resto com'era; un campo tecnico mandato: stop, niente scritto;
 *  8. il riepilogo scatola per scatola, il divario fra descrizione e dose (detto, mai riscritto), i preferiti.
 * (npm run test:nodo)
 */
import { leggi } from "./chrome-finto.mjs";
import { parse, pezzi } from "./dom-modulo.mjs";
import { paginaTerapie, UM, VIE, DILUIZIONI } from "../fixtures/terapie.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const json = (x) => JSON.stringify(x);
const DA = "  // ---- la riga della terapia: QUESTO pezzo", A = "  // ---- fine della riga della terapia ----";
const pezzo = (src) => { const i = src.indexOf(DA), j = src.indexOf(A, i); if (i < 0 || j < 0) throw new Error("pezzo non trovato"); return src.slice(i, j + A.length); };
const PC = pezzo(leggi("src/core/54-tabella-esami.js")), TEL = pezzo(leggi("../public/ponte/app.js"));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

console.log("1. lo stesso pezzo sul PC e sul telefono");
check(PC === TEL, `public/ponte/app.js e 54-tabella-esami.js: lo stesso testo (${PC.length} caratteri)`);
const NOMI = "terIniziali, terRiempiDose, terMancano, terVoce, terRiepilogo, terDaPreferito, farmacoDivario, terDoseDice, terDoseInTesto, terScatolaHtml, terVisibili, terDaElemento, TER_TECNICI";
const fai = (src) => new Function("esc", `${src}\nreturn { ${NOMI} };`)(esc);
const T = fai(TEL);
check(!/farmacoLibero|tendinaTerapia|terapiaCerca|LIB_VIA|LIB_FREQ/.test(TEL), "niente più riconoscimento della via o della frequenza, niente ricerca nella tendina dei farmaci");
const APP = leggi("../public/ponte/app.js"), S54 = leggi("src/core/54-tabella-esami.js");
check(!/terapiaCerca|cercaFarmaco|cercaPresto|nomeCercaTer/.test(APP) && !/terapiaCerca|farmaciCerca|FARM_CERCA_MS/.test(S54),
  "il telefono e «Farmaci» non chiedono più al PC di cercare nella tendina (né il ritardo dopo i tasti)");

// ------------------------------------------------------------------ 2. le scatole, dal modulo
console.log("\n2. le scatole vengono dal modulo della pagina (campiRigaTer, il DOM finto)");
const S85 = leggi("src/core/85-terapia.js");
const pagina = () => parse(paginaTerapie({ ep: "700003", nome: "ROSSI MARIO", salvate: [{ descr: "PARACETAMOLO 1000 MG FL", qta: "1", um: "fl", via: "ev", dil: "", continua: false, bisogno: false, freq: "", durata: "1", prog: "101" }] }));
const scritti = [];
const F = pezzi(S85, ["normTer", "ugualeTer", "campoTer", "righeTerapia", "vociTer", "OPZ_TER_MAX", "TECNICI_TER", "TESTO_TER", "titoloColonnaTer", "scrittaCampoTer",
  "campiRigaTer", "VUOTA_TER", "scriviTer", "cambiatoTer", "NOMI_TER", "valoreScatolaTer", "elementiScatolaTer", "scriviScatolaTer", "scatolaUgualeTer", "scatoleTer", "rilettaScatoleTer"],
  "const terT = (...a) => globalThis.__passi && globalThis.__passi.push(a); class Event { constructor(type) { this.type = type; } }");
const doc = pagina(), form = doc.querySelector('form[name="EpisodioTerapia"]');
const campi = F.campiRigaTer(form, "2");
const forma = campi.map((c) => `${c.k}:${c.l}:${c.tipo}`);
check(json(forma) === json(["DESCRIZIONE:Descrizione:testo", "QUANTITA:Quantità:testo", "UM:UM:tendina", "SOMMINISTRAZIONE_VIA:Via:tendina", "PRESC_DATA:Ora:testo",
  "TERAPIA_DILUIZIONE_ID:Diluizione:tendina", "CONTINUA:Continua:spunta", "AL_BISOGNO:Al bisogno:spunta", "FREQUENZA:Frequenza:testo", "DURATA:Durata:testo",
  "VELOCITA:Velocità ml/h:testo", "NOTE:Note:testo"]), `le scatole della pagina d'esempio, nel suo ordine: ${forma.join(" · ")}`);
check(campi.some((c) => c.k === "VELOCITA" && c.max === 6), "VELOCITA («Velocità ml/h»), che le pagine d'esempio prima non avevano: c'è, dal modulo — nessuna lista scritta nel codice");
check(!campi.some((c) => F.TECNICI_TER.has(c.k)) && json([...F.TECNICI_TER].sort()) === json(["CODICE", "EPISODIO_ID", "ORIGINE", "PRINCIPIO_ATTIVO", "TERAPIA_PROG", "TERAPIA_SERIALIZED"]),
  "i tecnici non sono scatole: TERAPIA_PROG, EPISODIO_ID, ORIGINE, CODICE, PRINCIPIO_ATTIVO (nascosti, chi è la riga e il farmaco della tendina), TERAPIA_SERIALIZED");
const cUM = campi.find((c) => c.k === "UM"), cVIA = campi.find((c) => c.k === "SOMMINISTRAZIONE_VIA"), cDIL = campi.find((c) => c.k === "TERAPIA_DILUIZIONE_ID");
check(json(cUM.opz.map((o) => o.t)) === json(UM) && json(cVIA.opz.map((o) => o.t)) === json(VIE) && cDIL.opz.length === DILUIZIONI.length && cDIL.opz[0].v === "1" && cUM.vuota && !cUM.taglio,
  "le tendine con le voci della pagina (valore e scritta), la voce vuota, la lista intera");
check(campi.find((c) => c.k === "DURATA").val === "1" && campi.find((c) => c.k === "FREQUENZA").val === "" && cVIA.val === null && campi.find((c) => c.k === "QUANTITA").max === 10,
  "i valori che la pagina mette da sé: DURATA «1», FREQUENZA vuota, la via vuota; QUANTITA 10 caratteri");
{
  // un campo in sola lettura, uno spento, uno obbligatorio, una tendina lunga (500 voci) e una voce troppo lunga
  const lunghe = Array.from({ length: 500 }, (_, i) => `<option value="u${i}">unità ${i}</option>`).join("");
  const d2 = parse(paginaTerapie({ ep: "700003", nome: "ROSSI MARIO" }).replace('name="NOTE_1"', 'name="NOTE_1" readonly').replace('name="FREQUENZA_1"', 'name="FREQUENZA_1" required')
    .replace('name="DURATA_1"', 'name="DURATA_1" disabled').replace(/<select name="UM_1" class="AFCSelect">/, `<select name="UM_1" class="AFCSelect">${lunghe}<option value="${"x".repeat(90)}">lunga</option>`));
  const c2 = F.campiRigaTer(d2.querySelector('form[name="EpisodioTerapia"]'), "1");
  const um2 = c2.find((c) => c.k === "UM");
  check(!c2.some((c) => c.k === "NOTE" || c.k === "DURATA") && c2.find((c) => c.k === "FREQUENZA").obbl === true,
    "un campo in sola lettura o spento non è una scatola (la pagina lo tiene com'è); uno obbligatorio lo dice");
  check(um2.opz.length === 400 && um2.taglio === true, `una tendina di ${500 + 11 + 1} voci: ne arrivano 400, e «taglio» lo dice (il telefono lo scrive sotto la scatola)`);
  const html = T.terScatolaHtml({ ...um2 }, null, { id: "t", cl: "tc", dis: false });
  check(/Sul PC la lista ha più voci: qui ne arrivano 400/.test(html), "…sotto la scatola Unità: «Sul PC la lista ha più voci: qui ne arrivano 400. Se manca quella giusta, scegli sul PC.»");
}

// ------------------------------------------------------------------ 3. la partenza
console.log("\n3. la partenza: via EV (se ce n'è UNA), diluizione vuota, frequenza come la pagina");
const v0 = T.terIniziali(campi);
check(v0.SOMMINISTRAZIONE_VIA && v0.SOMMINISTRAZIONE_VIA.t === "ev" && v0.TERAPIA_DILUIZIONE_ID === null && v0.FREQUENZA === "" && v0.DURATA === "1" && v0.DESCRIZIONE === "" && v0.CONTINUA === false,
  `la partenza: via ${v0.SOMMINISTRAZIONE_VIA && v0.SOMMINISTRAZIONE_VIA.t}, diluizione vuota, frequenza «», durata «1» (come la pagina)`);
const senzaEv = campi.map((c) => (c.k === "SOMMINISTRAZIONE_VIA" ? { ...c, opz: c.opz.filter((o) => o.t !== "ev") } : c));
const dueEv = campi.map((c) => (c.k === "SOMMINISTRAZIONE_VIA" ? { ...c, opz: [...c.opz, { v: "EV2", t: "EV" }] } : c));
for (const [nome, cc] of [["senza «ev» (solo «ev lenta», «ev inf»)", senzaEv], ["con due voci «EV»", dueEv]]) {
  const v = T.terIniziali(cc);
  v.DESCRIZIONE = "furosemide 20mg";
  const m = T.terMancano(cc, v), html = T.terScatolaHtml(cc.find((c) => c.k === "SOMMINISTRAZIONE_VIA"), v.SOMMINISTRAZIONE_VIA, { id: "t", cl: "tc", dis: false });
  check(v.SOMMINISTRAZIONE_VIA === null && m.includes("Via: da scegliere") && /Via: da scegliere/.test(html), `una tendina ${nome}: la via parte vuota, «Via: da scegliere», «Conferma» spento (${json(m)})`);
  v.SOMMINISTRAZIONE_VIA = cc.find((c) => c.k === "SOMMINISTRAZIONE_VIA").opz.find((o) => o.t === "im");
  check(!T.terMancano(cc, v).length, "…scelta lui (im): si può confermare");
}
check(json(T.terMancano(campi, { ...v0, DESCRIZIONE: "fu" })) === json(["Descrizione (almeno 3 caratteri)"]), "la descrizione, almeno 3 caratteri");
{
  const ob = campi.map((c) => (c.k === "VELOCITA" ? { ...c, obbl: true } : c)), v = { ...T.terIniziali(ob), DESCRIZIONE: "sf 500 ml" };
  check(json(T.terMancano(ob, v)) === json(["Velocità ml/h: la pagina lo vuole pieno"]), "un campo che la pagina vuole pieno, vuoto: «Conferma» spento, e dice quale");
}

// ------------------------------------------------------------------ 4. Dose e Unità dalla descrizione
console.log("\n4. Dose e Unità dalla descrizione: una dose certa, finché non le tocca lui");
const um = cUM.opz;
const DOSI = [
  ["furosemide 20mg", "20", "mg"], ["furosemide 20 mg ev", "20", "mg"], ["ketoprofene 2,5 mg", "2,5", "mg"], ["diazepam 0.5 mg", "0.5", "mg"], ["bisoprololo 1/2 cpr", "1/2", "cpr"],
  ["vitamina b12 1000 mcg", "1000", "mcg"], ["cianocobalamina 500 µg", "500", "mcg"], ["SF 500cc", "500", "ml"], ["sf 100 cm3", "100", "ml"],
  ["eparina 25000 UI", "25000", "UI"], ["eparina 25.000 UI", "", ""], ["paracetamolo 1,000 g", "", ""], ["eparina 1.000.000 UI", "", ""], ["eparina 25.000UI", "", ""],
  ["ceftriaxone 2 g in 100 ml sf", "2", "g"], ["paracetamolo 500 mg 2 cpr", "", ""], ["insulina 10 U", "", ""], ["morfina 10 mg/ml", "", ""], ["paracetamolo 0,500 g", "0,500", "g"],
  ["paracetamolo", "", ""],
];
for (const [d, q, u] of DOSI) {
  const v = { ...v0, DESCRIZIONE: d };
  T.terRiempiDose(campi, v, new Set());
  check(v.QUANTITA === q && (v.UM ? v.UM.t : "") === u, `«${d}» → Dose ${v.QUANTITA || "—"} · Unità ${v.UM ? v.UM.t : "—"}${q ? "" : " (resta vuota, a lui)"}`);
}
{
  const v = { ...v0, DESCRIZIONE: "furosemide 20mg" }, toccati = new Set();
  T.terRiempiDose(campi, v, toccati);
  v.QUANTITA = "40"; toccati.add("QUANTITA");
  v.DESCRIZIONE = "furosemide 80mg";
  T.terRiempiDose(campi, v, toccati);
  check(v.QUANTITA === "40" && v.UM.t === "mg", "toccata la Dose da lui: la descrizione cambiata non la riscrive più");
  const w = { ...v0, DESCRIZIONE: "furosemide 20mg" };
  T.terRiempiDose(campi, w, new Set()); w.DESCRIZIONE = "furosemide"; T.terRiempiDose(campi, w, new Set());
  check(w.QUANTITA === "" && w.UM === null, "non toccate: la dose tolta dalla descrizione, Dose e Unità tornano come le mette la pagina");
}

// ------------------------------------------------------------------ 5. la scatola Dose
console.log("\n5. la scatola Dose: le migliaia senza punto");
for (const [q, atteso] of [["25.000", "Le migliaia si scrivono senza punto: 25000"], ["1,000", "Le migliaia si scrivono senza punto: 1000"], ["1.000.000", "Le migliaia si scrivono senza punto: 1000000"],
  ["25000", ""], ["2,5", ""], ["0.5", ""], ["1/2", ""], ["0,500", ""], ["", ""], ["venti", "La dose è un numero: 20, 2,5 o 1/2"], ["20 mg", "La dose è un numero: 20, 2,5 o 1/2"]]) {
  check(T.terDoseDice(q) === atteso, `«${q}» → ${atteso ? `«${atteso}»` : "va"}`);
}
{
  const v = { ...v0, DESCRIZIONE: "eparina 25.000 UI", QUANTITA: "25.000", UM: um.find((o) => o.t === "UI") };
  const m = T.terMancano(campi, v), html = T.terScatolaHtml(campi.find((c) => c.k === "QUANTITA"), v.QUANTITA, { id: "t", cl: "tc", dis: false });
  check(json(m) === json(["Quantità: Le migliaia si scrivono senza punto: 25000"]) && /id="t_dice"[^>]*>Le migliaia si scrivono senza punto: 25000</.test(html),
    "«25.000» scritto nella Dose: sotto la scatola «Le migliaia si scrivono senza punto: 25000», e «Conferma» spento");
  v.QUANTITA = "25000";
  check(!T.terMancano(campi, v).length && T.terVoce(campi, v).campi.QUANTITA === "25000", "«25000»: si conferma, e si scrive 25000");
}

// ------------------------------------------------------------------ 6. che cosa si manda
console.log("\n6. che cosa si manda: la descrizione, e solo le scatole diverse da come la pagina le mette");
const furo = { ...v0, DESCRIZIONE: "furosemide 20mg" };
T.terRiempiDose(campi, furo, new Set());
const vf = T.terVoce(campi, furo);
check(vf.descr === "FUROSEMIDE 20MG" && vf.nuovo === true && vf.codice === "" && json(vf.campi) === json({ QUANTITA: "20", UM: { v: "mg", t: "mg" }, SOMMINISTRAZIONE_VIA: { v: "ev", t: "ev" } })
  && vf.qta === "20" && vf.um.t === "mg" && vf.via.t === "ev" && vf.dil === null && !("freq" in vf) && vf.durata === "1",
  `«furosemide 20mg»: FUROSEMIDE 20MG, e nella riga solo Quantità 20, UM mg, Via ev (${json(vf.campi)}); la diluizione vuota e la durata «1» come la pagina: non si toccano`);
{
  const v = { ...v0, DESCRIZIONE: "paracetamolo 1 g os ogni 8 ore" };
  T.terRiempiDose(campi, v, new Set());
  const x = T.terVoce(campi, v);
  check(x.descr === "PARACETAMOLO 1 G OS OGNI 8 ORE" && !("FREQUENZA" in x.campi) && !("freq" in x), "«ogni 8 ore» nella descrizione resta lì: la frequenza non si legge dal testo");
  v.FREQUENZA = "8"; v.SOMMINISTRAZIONE_VIA = cVIA.opz.find((o) => o.t === "os");
  const y = T.terVoce(campi, v);
  check(y.campi.FREQUENZA === "8" && y.freq === "8" && y.campi.SOMMINISTRAZIONE_VIA.t === "os", "la scatola Frequenza: com'è scritta («8»), nient'altro");
  const cf = campi.map((c) => (c.k === "FREQUENZA" ? { k: "FREQUENZA", l: "Frequenza", tipo: "tendina", opz: [{ v: "8", t: "ogni 8 ore" }, { v: "12", t: "ogni 12 ore" }], vuota: true, val: { v: "12", t: "ogni 12 ore" } } : c));
  const z = T.terIniziali(cf);
  check(z.FREQUENZA && z.FREQUENZA.v === "12" && !("FREQUENZA" in T.terVoce(cf, { ...z, DESCRIZIONE: "x ogni 8 ore" }).campi) && !("freq" in T.terVoce(cf, { ...z, DESCRIZIONE: "xyz" })),
    "una Frequenza che è una tendina: le sue voci, la sua scelta di partenza (ogni 12 ore), e non si scrive se lui non la cambia");
}
{
  const conTecnici = [...campi, { k: "CODICE", l: "Codice", tipo: "testo", val: "" }, { k: "TERAPIA_PROG", l: "Prog", tipo: "testo", val: "" }];
  const v = { ...T.terIniziali(conTecnici), DESCRIZIONE: "sf 500 ml", CODICE: "999", TERAPIA_PROG: "5" };
  const x = T.terVoce(conTecnici, v);
  check(!("CODICE" in x.campi) && !("TERAPIA_PROG" in x.campi) && !T.terVisibili(conTecnici).some((c) => c.k === "CODICE"), "un campo tecnico, anche se arrivasse: nessuna scatola, niente scritto");
}

// ------------------------------------------------------------------ 7. nella pagina d'esempio
console.log("\n7. la riga scritta e riletta nella pagina d'esempio (scatoleTer, rilettaScatoleTer)");
{
  const d = pagina(), f = d.querySelector('form[name="EpisodioTerapia"]');
  const v = { ...v0, DESCRIZIONE: "paracetamolo 1 g", FREQUENZA: "8", VELOCITA: "100" };
  T.terRiempiDose(campi, v, new Set());
  const voce = T.terVoce(campi, v);
  globalThis.__passi = [];
  const r = await F.scatoleTer(f, "2", voce, () => false);
  const el = (k) => f.elements.find((x) => x.name === `${k}_2`);
  const hidden = ["CODICE", "PRINCIPIO_ATTIVO", "TERAPIA_PROG", "EPISODIO_ID", "ORIGINE"].map((k) => f.elements.filter((x) => x.name === `${k}_2`).map((x) => x.value).join("|"));
  check(r === null && el("QUANTITA").value === "1" && el("UM").value === "g" && el("SOMMINISTRAZIONE_VIA").value === "ev" && el("FREQUENZA").value === "8" && el("VELOCITA").value === "100"
    && el("DURATA").value === "1" && el("NOTE").value === "" && el("PRESC_DATA").value === "" && el("TERAPIA_DILUIZIONE_ID").value === "" && hidden.every((x) => /^\|?$/.test(x)),
    `scritte Quantità 1, UM g, Via ev, Frequenza 8, Velocità 100; Durata «1», note, ora, diluizione com'erano; i nascosti vuoti (${json(hidden)})`);
  el("DESCRIZIONE").value = voce.descr;
  check(F.rilettaScatoleTer(f, "2", voce) === "", "riletta: ogni scatola scritta col suo valore, il resto com'era");
  el("NOTE").value = "x";
  check(F.rilettaScatoleTer(f, "2", voce) === "le note", "…e una nota comparsa nella riga: «le note» non tornano, stop");
  const d2 = pagina(), f2 = d2.querySelector('form[name="EpisodioTerapia"]');
  const r2 = await F.scatoleTer(f2, "2", { ...voce, campi: { CODICE: "123", QUANTITA: "1" } }, () => false);
  check(r2 && /CODICE/.test(r2.stop) && f2.elements.find((x) => x.name === "QUANTITA_2").value === "" && f2.elements.find((x) => x.name === "CODICE_2").value === "",
    `un campo tecnico mandato (CODICE): «${r2 && r2.stop}» — niente scritto, nemmeno la quantità`);
}

// ------------------------------------------------------------------ 8. il riepilogo, il divario, i preferiti
console.log("\n8. il riepilogo scatola per scatola, il divario, i preferiti");
const riep = T.terRiepilogo(campi, furo);
check(json(riep) === json([["Descrizione", "FUROSEMIDE 20MG"], ["Quantità", "20"], ["UM", "mg"], ["Via", "ev"], ["Ora", "—"], ["Diluizione", "—"], ["Continua", "no"], ["Al bisogno", "no"],
  ["Frequenza", "—"], ["Durata", "1"], ["Velocità ml/h", "—"], ["Note", "—"]]), `il riepilogo, nell'ordine della pagina: ${riep.map((x) => x.join(" ")).join(" · ")}`);
check(T.farmacoDivario(campi, furo) === "", "dose e unità uguali a quelle della descrizione: niente da dire");
check(T.farmacoDivario(campi, { ...furo, QUANTITA: "40" }) === "Nella descrizione c'è 20MG, nei campi 40 mg", "cambiata la dose: detto, la descrizione non si riscrive, e non blocca");
check(!T.terMancano(campi, { ...furo, QUANTITA: "40" }).length, "…e «Conferma» resta acceso (il divario avvisa e basta)");
check(T.farmacoDivario(campi, { ...v0, DESCRIZIONE: "SF 500cc", QUANTITA: "500", UM: um.find((o) => o.t === "ml") }) === "", "«SF 500CC» nella descrizione e 500 ml nei campi: la stessa dose (cc È ml), niente da dire");
{
  const pref = { descr: "KETOPROFENE 160 MG", qta: "160", um: { v: "mg", t: "mg" }, via: { v: "im", t: "im" }, dil: { v: "1", t: "fisiologica 100 ml" }, continua: false, bisogno: true, freq: "12", durata: "1" };
  const x = T.terDaPreferito(campi, pref);
  check(x.val.DESCRIZIONE === "KETOPROFENE 160 MG" && x.val.QUANTITA === "160" && x.val.UM.t === "mg" && x.val.SOMMINISTRAZIONE_VIA.t === "im" && x.val.TERAPIA_DILUIZIONE_ID.t === "fisiologica 100 ml"
    && x.val.AL_BISOGNO === true && x.val.FREQUENZA === "12" && x.toccati.has("QUANTITA"), "un preferito: le scatole piene com'era confermato (e toccate: la descrizione non le cambia)");
  const y = T.terDaPreferito(campi, { ...pref, via: { v: "xx", t: "intratecale" } });
  check(y.val.SOMMINISTRAZIONE_VIA && y.val.SOMMINISTRAZIONE_VIA.t === "ev", "un preferito con una via che la tendina non ha: la scatola resta com'era (EV di partenza)");
}

console.log(`\nfarmaco-libero: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
