#!/usr/bin/env node
/*
 * La Tabella esami completa (3.98.7). Il caso del medico, con dati inventati: la tabella che compariva da sola
 * (la copia del portale) non aveva la troponina né la bilirubina, che la finestra «Visualizza Risultati» del
 * gestionale mostrava; letta la finestra, la tabella cambiava tutta — nomi lunghi con l'unità, una «P» su ogni
 * valore, mezzo emocromo due volte con due valori nella stessa colonna — e più tardi tornava com'era, senza
 * la troponina. Le funzioni VERE (i frammenti 05, 10, 12, 14, 16 e i metodi del pannello), senza browser:
 *  (a) dopo le letture la troponina c'è, uno stile solo, niente doppioni anonimi; una lettura del solo
 *      portale dopo non toglie niente (la scheda: mettiInScheda/unisciStorico, anche senza codice fiscale);
 *  (b) lo stesso analita nello stesso prelievo dalle due fonti: uguali → una riga; diversi → il valore della
 *      finestra E quello del portale, tutt'e due in vista nella cella («12.4», sotto «portale 12.2»), anche nella
 *      barra ridotta («GB 12.4↑ / 12.2↑»), nell'anteprima e sul telefono; il secondo valore non è «nuovo»;
 *  (c) due risultati dello stesso analita nella STESSA fonte: mai fusi, mai persi, ognuno con la sua etichetta;
 *  (d) due richieste allo stesso minuto: due prelievi (due colonne), e il conto in testa li segue;
 *  (e) «parziale»: un prelievo tutto parziale lo dice una volta in testa; un valore parziale fra i definitivi sì;
 *  (f) la completezza: le richieste coi risultati che la copia non copre — «Mancano i risultati di 1 richiesta»;
 *  (g) quante richieste all'apertura e con ↻ Rileggi: prima e dopo, per un paziente con due prelievi;
 *  (h) l'anteprima sulle icone ritrova i valori di una richiesta dalla copia salvata.
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const core = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "core");
const fr = (f) => readFileSync(join(core, f), "utf8").replace(/^(?:\/\/@[^\n]*\n)+/, "");
const taglia = (src, da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${da}: non trovato`);
  return src.slice(i, j);
};

// ---- il mondo intorno, ridotto all'osso: la memoria della scheda (sessionStorage), quella del PC, il service worker
export function mondo() {
  const tab = new Map(), pc = new Map(), archivio = new Map();
  let rev = 0;
  const tabStore = { get: (k, d) => (tab.has(k) ? JSON.parse(tab.get(k)) : d), set: (k, v) => { tab.set(k, JSON.stringify(v)); return true; },
    keys: (p) => [...tab.keys()].filter((k) => k.startsWith(p)), del: (k) => tab.delete(k) };
  const store = { get: (k, d) => (pc.has(k) ? JSON.parse(pc.get(k)) : d), set: (k, v) => { pc.set(k, JSON.stringify(v)); return true; } };
  const ask = async (m) => {
    if (m.t === "getStorico") {
      if (m.chiave) return archivio.has(m.chiave) ? { ok: true, dati: JSON.parse(archivio.get(m.chiave)) } : { ok: false };
      return { ok: true, indice: [...archivio.entries()].map(([chiave, x]) => { const r = JSON.parse(x); return { chiave, cf: r.cf || "", ep: r.ep || "", epRis: r.epRis || "", paziente: r.paziente || {}, letto: r.letto || 0 }; }) };
    }
    if (m.t === "putStorico") {
      const prima = archivio.has(m.chiave) ? JSON.parse(archivio.get(m.chiave)) : null;
      if ((prima?.rev || 0) !== (m.base || 0)) return { ok: false, conflitto: true };
      archivio.set(m.chiave, JSON.stringify({ ...m.dati, rev: ++rev }));
      return { ok: true };
    }
    return { ok: false };
  };
  return { tab, pc, archivio, tabStore, store, ask };
}

// ---- il codice vero: le funzioni d'appoggio (05, 10, 12, 14, 16) e i metodi del pannello che servono
const SORGENTE = [fr("05-utili.js"), fr("10-pagine.js"), fr("12-modelli-stampa-referti.js"), fr("14-storico-risultati.js"), fr("16-esiti-carrello.js")].join("\n");
const METODI = [
  taglia(fr("48-panel-esiti.js"), "    datiEsiti() {", "    // Gli Esiti sotto gli occhi del medico"),
  taglia(fr("48-panel-esiti.js"), "    async schedaMia() {", "    // E anche il testo di un referto letto"),
  fr("48-panel-esiti.js").slice(fr("48-panel-esiti.js").indexOf("    async archiviaPrelievo(")),
  taglia(fr("48-panel-esiti.js"), "    tabellaStorico(st, nov = null, segni = {}) {", "    // La legenda dei segni"),
  taglia(fr("48b-esiti-compatta.js"), "    tabellaCompatta(st, nov = null, segni = {}) {", "    barraCompatta("),
  taglia(fr("50-panel-referti.js"), "    async caricaValori(opts = {}) {", "    async caricaStorico() {"),
  // (Fix 3.99.3) i segni delle letture (labLettoQui…): del medico, o — soloQui — della scheda
  taglia(fr("50-panel-referti.js"), "    // (Fix 3.99.3) Il segno delle letture da sé", "    // (la Tabella esami, 54: la decisione all'apertura"),
  taglia(fr("52-panel-eo-esami.js"), "    // (`soli`: solo queste finestre", "    // Aprire un paziente NON legge niente."),
].join("\n");
const ICONE = taglia(fr("55-icone-anteprima.js"), "  function icoDaCopia(", "  // le righe da mostrare:");
const T54 = fr("54-tabella-esami.js");
const APERTURA = taglia(T54, "  function letturaApertura(", "  // «Apri» solo su un documento");
const MANCA = taglia(T54, "  function tabellaMancaHtml(", "  // L'intestazione del corpo:");
const VOCE = taglia(T54, "  const voceFuori = ", "  // Quanto è fuori");
const TEL = taglia(fr("75-ponte.js"), "  function ponteTabella(", "  // Gli studi che il telefono può guardare");

export function carica(w, { nome = "ROSSI MARIO" } = {}) {
  const stub = {
    tabStore: w.tabStore, store: w.store, ask: w.ask, hasExt: () => true, document: { querySelector: () => null, querySelectorAll: () => [] },
    location: { href: "https://gestionale.esempio/sa4pso/x" }, nomeInPagina: () => nome, impronta: (x) => "imp-" + x,
    PACE_MS: 0, segRisLetto: () => {}, segnaChiave: () => {}, statoDi: () => null, INFERMERIA: false,
    leggiFinestra: async (url) => { w.richieste.push(url); const f = w.finestre[url]; if (!f) throw new Error("finestra sconosciuta " + url); return { doc: { ...f, title: "", body: { textContent: "" } } }; },
  };
  const nomi = ["prelievoComeTabella", "fondiStorico", "normalizzaStorico", "unisciStorico", "mettiInScheda", "presentaLab", "chiaveArchivio", "chiaveCol",
    "righeTabella", "raggruppaStorico", "sigleAmbigue", "etichettaRiga", "rigaGrezza", "chiaveAnalita", "risMeta", "sigla", "siglaCurata", "valKey", "esameDiRiga",
    "fuoriRangeUltimi", "scegliScheda", "nomiCompatibili", "esc", "unitaChiara", "provenienze", "chiaveAmbigua", "eEga", "outOfRange", "scegliCella"];
  // (le letture del gestionale: la finestra inventata, letta come la leggerebbe parseRisultati — una GET contata)
  const corpo = `${SORGENTE}\nfetchDoc = leggiFinestra; parseRisultati = (doc) => ({ rows: doc.rows.map((r) => ({ ...r })), scartate: [] });\n${ICONE}\n${APERTURA}\nconst TB = null;\n${MANCA}\n${VOCE}\n${TEL}\nconst Pannello = class {\n${METODI}\n};\nreturn { Pannello, icoDaCopia, letturaApertura, tabellaMancaHtml, voceFuori, ponteTabella, ${nomi.join(", ")} };`;
  // Quello che i frammenti usano e qui non serve (il resto del programma) è un nulla che non fa niente: un
  // `with` su un Proxy che risponde per ogni nome che il frammento non dichiara e che non è di JavaScript.
  const nulla = new Proxy(function () { return nulla; }, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : nulla) });
  const ambiente = new Proxy(stub, { has: (t, k) => typeof k === "string" && !(k in globalThis), get: (t, k) => (k === Symbol.unscopables ? undefined : k in t ? t[k] : nulla) });
  return new Function("ambiente", `with (ambiente) {\n${corpo}\n}`)(ambiente);
}

// ---- il paziente del medico (inventato): oggi alle 16:35, una richiesta «Base PS» — emocromo, coagulazione,
// emogas, creatinina del POC, troponina, bilirubina — e una richiesta di ieri già refertata (solo nel portale)
const d0 = new Date();
const pad = (n) => String(n).padStart(2, "0");
const OGGI = `${pad(d0.getDate())}/${pad(d0.getMonth() + 1)}/${d0.getFullYear()}`;
const TS = (h, m) => Date.UTC(d0.getFullYear(), d0.getMonth(), d0.getDate(), h, m);
const portaleRiga = (nome, esame, valori) => ({ nome, esame, codice: "", mnem: nome.slice(0, 6), pos: 0, valori: valori.map((v) => (v == null ? { v: "", stato: 0 } : { v: String(v), stato: 0, fonte: "portale", ts: 1000 })) });
// la copia del portale: 43 analiti, NIENTE troponina né bilirubina (non ancora nel portale)
export function portale({ cf = "imp-CF", conIeri = true } = {}) {
  const date = [...(conIeri ? [{ data: "12/12/2026", ora: "08:10", label: "12/12/2026 08:10", chiave: "12/12/2026 08:10#p1" }] : []),
    { data: OGGI, ora: "16:35", label: `${OGGI} 16:35`, chiave: `${OGGI} 16:35#p1` }];
  const v = (x, ieri = null) => (conIeri ? [ieri, x] : [x]);
  const righe = [
    portaleRiga("WBC Leucociti", "EMOCROMO", v("12.2", "9.0")), portaleRiga("Neutrofili", "EMOCROMO", v("10.3")), portaleRiga("Neutrofili %", "EMOCROMO", v("83.7")),
    portaleRiga("Linfociti", "EMOCROMO", v("1.1")), portaleRiga("Altre popolazioni", "EMOCROMO", v("0.8")),
    portaleRiga("HGB Emoglobina", "EMOCROMO", v("101.0", "110.0")), portaleRiga("HCT Ematocrito", "EMOCROMO", v("28.9")), portaleRiga("RBC Eritrociti", "EMOCROMO", v("4.8")),
    portaleRiga("MCV", "EMOCROMO", v("60.1")), portaleRiga("MCH", "EMOCROMO", v("21.0")), portaleRiga("MCHC", "EMOCROMO", v("350.0")),
    portaleRiga("RDW", "EMOCROMO", v("16.3")), portaleRiga("PLT Piastrine", "EMOCROMO", v("240.0")),
    portaleRiga("PT", "PT", v("12.0")), portaleRiga("INR", "PT", v("1.05")), portaleRiga("PTT secondi", "PTT", v("30.1")), portaleRiga("PTT Ratio", "PTT", v("1.01")),
    portaleRiga("P-Creatinina", "CREATININA", v("0.86", "0.9")), portaleRiga("Glucosio", "GLUCOSIO", v("118")),
    ...[["pH", "7.36"], ["pCO2", "44"], ["pO2", "38"], ["HCO3", "24.1"], ["BE", "-0.8"], ["Lattato", "1.4"], ["SO2", "71"], ["Anion gap", "12"], ["ctCO2", "25.3"],
      ["ctO2", "10.2"], ["COHb", "1.1"], ["Shunt", "8"], ["cK+", "4.0"], ["cNa+", "138"], ["cCl-", "103"], ["cCa++", "1.18"], ["cGlu", "120"], ["ctHb", "102"]]
      .map(([n, x]) => portaleRiga(n, "EMOGASANALISI VENOSA", v(x))),
    portaleRiga("RATIO", "PT", v("1.03")),
    ...["Sodio", "Potassio"].map((n) => portaleRiga(n, "ELETTROLITI", v(n === "Sodio" ? "139" : "4.1"))),
    portaleRiga("PCR Proteina C reattiva", "PCR", v("2.1")),
  ];
  // (il portale dice da sé cosa è fuori range: i GB di oggi, 12.2, sopra)
  righe[0].valori[righe[0].valori.length - 1].stato = 1;
  return { paziente: { idMPI: "77", cognome: "ROSSI", nome: "MARIO" }, cf, ep: "EP1", periodo: "Tabella esami periodo …", date, righe, scartate: [], letto: 1000 };
}
// la finestra Risultati della stessa richiesta: TUTTO, coi nomi lunghi e l'unità, «parziale» su ogni riga; alcuni valori
// dell'emocromo diversi da quelli del portale (12.4 contro 12.2…), la troponina e la bilirubina
const R = (nome, valore, um = "", range = "", stato = "parziale") => ({ nome, valore, um, range, stato });
export const FINESTRA_A = [
  R("Leucociti", "12.4", "x10", "4 - 10"), R("Granulociti", "10.5", "x10", "1.2 - 8"), R("Granulociti %", "84.2", "%"), R("Linfociti", "1.1", "x10", "0.9 - 5"),
  R("Altre popolazioni", "0.8", "x10", "0.1 - 1.5"), R("Emoglobina", "101", "g/L", "135 - 180"), R("Ematocrito", "29.2", "%", "40 - 54"), R("Eritrociti", "4.81", "x10", "4.6 - 6.2"),
  R("MCV Vol. Glob. Medio", "60.7", "fl", "80 - 98"), R("MCH Cont. Media Hgb", "20.9", "pg", "26 - 32"), R("MCHC Conc. Media Hgb", "345", "g/L", "320 - 360"),
  R("RDW-CV", "16.2", "%", "11.6 - 14.6"), R("Piastrine", "244", "x10", "150 - 450"),
  R("PT secondi", "12.0", "sec", ""), R("INR", "1.05", "", "0.8 - 1.2"), R("PTT secondi", "30.1", "sec", ""), R("PTT Ratio", "1.01", "", "0.8 - 1.2"), R("RATIO", "1.03", "", "0.8 - 1.2"),
  R("P- POCT CREATININA", "0.86", "mg/dL", "0.7 - 1.2"), R("Troponina I hs", "1.8", "ng/L", "< 34"), R("Bilirubina totale", "0.4", "mg/dL", "0.3 - 1.2"),
  R("tHb", "102", "g/L", "135 - 180"), R("Hct", "31.8", "%", "40 - 54"), R("MetHb", "0.6", "%", "0 - 1.5"),
];
export const META_A = { id: "ACC-A", url: "/sa4rcs/restrict/RcsAccessiRisultatiElenco.do?RCS_ACCESSO_ID=ACC-A", label: "BASE PS", rid: "900.1",
  exams: ["EMOCROMOCITOMETRICO URGENTE", "PT", "PTT", "EGA VENOSA", "CREATININA POCT", "TROPONINA I HS", "BILIRUBINA TOTALE"], when: `${OGGI} 16:35`, ts: TS(16, 35) };

const esitoValori = (m) => ({ ...m, kind: "valori" });
// un pannello con la pagina del paziente: le finestre Risultati delle sue richieste (esiti), la scheda clinica scelta
export function pannello(api, w, { esiti = [], conPortale = true } = {}) {
  const p = new api.Pannello();
  Object.assign(p, {
    episodeId: "EP1", esiti, storico: null, rottiTab: new Set(), refBusy: {}, soloAlterati: false, _refreshAll: null, notaPortale: "",
    log: () => {}, render: () => {}, cfNoto: () => "", conPortale: () => conPortale, pageType: "patient", epDiQuesta: () => "EP1", epLettura: () => "EP1", soloQui: () => false,
    storicoAltri: "", storicoDaConfermare: false, storicoVia: "",
    vistoKey: (id) => `visto.EP1.${id}`, risKey: (id) => `ris.EP1.${id}`, segnaVisto: () => {},
    // (la scheda di questo paziente come la sceglie schedaMia: l'episodio, il codice fiscale, il nome)
    caricaStorico: async () => {
      const r = await w.ask({ t: "getStorico" });
      const sc = api.scegliScheda(r.indice, "", "ROSSI MARIO", "EP1");
      p.storico = sc ? JSON.parse(w.archivio.get(sc.chiave)) : null;
    },
    storicoInSottofondo: async () => { w.richieste.push("PORTALE"); await api.mettiInScheda(api.chiaveArchivio(w.portale), w.portale); await p.caricaStorico(); return true; },
  });
  return p;
}
export { OGGI, TS, esitoValori };

const tutteLeRighe = (api, st) => api.raggruppaStorico(api.righeTabella(st.righe)).flatMap((g) => g.righe.map((r) => ({ ...r, gruppo: g.nome })));
const nomiTabella = (api, st) => { const r = api.righeTabella(st.righe), a = api.sigleAmbigue(r); return r.map((x) => api.etichettaRiga(x, a)); };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log("\ntabella-completa (a) · il caso del medico: la copia del portale, poi la finestra Risultati");
  {
    const w = { ...mondo(), richieste: [], finestre: {} };
    const api = carica(w);
    w.portale = portale();
    w.finestre[META_A.url] = { rows: FINESTRA_A, cf: "CF" };
    const p = pannello(api, w, { esiti: [esitoValori(META_A)] });
    // la copia del portale, come la Tabella la mostrava da sola (stato 1)
    await api.mettiInScheda(api.chiaveArchivio(w.portale), w.portale);
    await p.caricaStorico();
    const s1 = p.datiEsiti();
    const n1 = nomiTabella(api, s1);
    check(!n1.includes("Trop") && !n1.includes("Bil"), `stato 1 (solo il portale): niente troponina né bilirubina — com'era (${n1.length} righe)`);
    const manca1 = p.finestreMancanti();
    check(manca1.length === 1 && manca1[0].id === "ACC-A", "…ma la tabella SA che le manca una richiesta: la sua finestra Risultati non è mai stata letta");
    const html1 = api.tabellaMancaHtml({ mancano: manca1 }, false);
    check(/Mancano i risultati di 1 richiesta:/.test(html1) && /⭳ Leggi/.test(html1), "«Mancano i risultati di 1 richiesta: ⭳ Leggi» in cima al laboratorio");
    // la lettura (all'apertura, o ↻ Rileggi): la finestra, poi il portale
    w.richieste.length = 0;
    const letto = await p.caricaValori();
    check(letto === true, "la lettura riesce");
    check(w.richieste.filter((x) => x === META_A.url).length === 1 && w.richieste.includes("PORTALE"), `una GET per la finestra, una scheda del portale (${w.richieste.length} in tutto)`);
    const s2 = p.datiEsiti();
    const n2 = nomiTabella(api, s2);
    // (3.99.4: la troponina col nome che le dà il laboratorio, mai solo «Trop»)
    check(n2.includes("Troponina I hs") && n2.includes("Bil"), "stato 2: la troponina («Troponina I hs», il nome del laboratorio) e la bilirubina ci sono");
    // (3.99.4, presentaLab: un analita del portale che la finestra di quel minuto NON ha — qui il glucosio, gli
    // elettroliti, la PCR, mezzo emogas — non le viene attribuito: resta nella colonna del portale, allo stesso minuto)
    check(s2.date.length === 3 && s2.date.filter((d) => d.id === META_A.id).length === 1, `un prelievo di oggi (la finestra), quello che del portale di oggi la finestra non ha, e ieri dal portale: ${s2.date.length} colonne`);
    const lunghi = n2.filter((x) => /Leucociti|Granulociti|Emoglobina|Ematocrito|Eritrociti|Piastrine/.test(x));
    check(!lunghi.length, `uno stile solo: le sigle, mai i nomi lunghi del laboratorio (${lunghi.join(", ") || "nessuno"})`);
    const gb = tutteLeRighe(api, s2).filter((r) => api.sigla(r.nome) === "GB");
    check(gb.length === 1, `GB una riga sola (${gb.length})`);
    const oggi = s2.date.findIndex((d) => d.id === META_A.id);
    const cGB = gb[0].valori[oggi];
    check(cGB.v === "12.4" && cGB.altro && cGB.altro.v === "12.2", `GB: prima la finestra (12.4), e il portale accanto (${cGB.altro && cGB.altro.v})`);
    const hb = tutteLeRighe(api, s2).filter((r) => api.etichettaRiga(r) === "Hb" && !api.eEga(r.esame));
    check(hb.length === 1 && hb[0].valori[oggi].v === "101" && !hb[0].valori[oggi].altro, "Hb 101 e 101.0: lo stesso numero, una riga, nessun segno");
    const egaHb = tutteLeRighe(api, s2).filter((r) => api.sigla(r.nome) === "Hb" && api.eEga(r.esame));
    check(egaHb.length === 1 && egaHb[0].gruppo === "Emogas", "la tHb dell'emogasanalizzatore sta nell'Emogas, su una riga sua");
    const ht = tutteLeRighe(api, s2).filter((r) => api.sigla(r.nome) === "Ht");
    const etHt = ht.map((r) => api.etichettaRiga(r));
    check(ht.length === 2 && etHt.includes("Ht") && etHt.includes("Ht · Hct"), `due ematocriti nella stessa finestra (29.2 e 31.8): due righe, ognuna col suo nome — ${etHt.join(" | ")}`);
    const neu = tutteLeRighe(api, s2).filter((r) => api.sigla(r.nome) === "Neu");
    check(neu.length === 1 && neu[0].valori[oggi].v === "10.5" && neu[0].valori[oggi].pct === "84.2", "Neu 10.5 (84.2%): la formula una riga, il valore della finestra");
    const gas = tutteLeRighe(api, s2).filter((r) => r.gruppo === "Emogas").map((r) => api.etichettaRiga(r));
    check(!gas.includes("PTTr") && !gas.includes("RATIO") && !gas.some((x) => /CREATININA/i.test(x)), `PTTr, RATIO e la creatinina del POC non stanno fra i gas (${gas.length} righe di emogas)`);
    const cr = tutteLeRighe(api, s2).filter((r) => api.sigla(r.nome) === "Cr");
    check(cr.length === 1 && cr[0].gruppo === "Organi", "la creatinina del POC e quella del portale (0.86): una riga, negli Organi");
    const anonime = (() => { const r = api.righeTabella(s2.righe), a = api.sigleAmbigue(r); const per = new Map();
      for (const x of r) { const k = (api.eEga(x.esame) ? "ega|" : "") + api.etichettaRiga(x, a); per.set(k, (per.get(k) || 0) + 1); }
      return [...per].filter(([, n]) => n > 1).map(([k]) => k); })();
    check(!anonime.length, `nessuna riga con lo stesso nome di un'altra (${anonime.join(", ") || "nessuna"})`);
    check(s2.date[oggi].parziale === true, "la colonna di oggi è tutta parziale: lo dice una volta, in testa");
    const html = p.tabellaCompatta(s2);
    check(/<small class="pzc">parziale<\/small>/.test(html.html) && !/class="pz"/.test(html.html), "in testa «parziale», nessuna «p» sui valori");
    const cellaGB = (/<td class="cu[^"]*\bdue\b[^"]*"[^>]*>([\s\S]*?)<\/td>/.exec(html.html) || [])[1] || "";
    const testoGB = cellaGB.replace(/<[^>]+>/g, "");
    check(/^12\.4↑/.test(testoGB) && /portale 12\.2↑/.test(testoGB), `i due valori in vista nella cella, senza passarci sopra: «${testoGB}»`);
    check(!/≠/.test(html.html), "nessun ≠ da solo");
    check((html.html.match(/class="alt2/g) || []).length === tutteLeRighe(api, s2).filter((r) => r.valori[oggi] && r.valori[oggi].altro).length,
      "ogni cella dove le fonti non coincidono ha il suo secondo valore");
    // la barra ridotta: tutt'e due, fuori norma se lo è uno dei due
    const chips = p.chipCompatti(s2);
    const cGb = chips.find((x) => x.sigla === "GB");
    check(cGb && api.voceFuori(cGb) === "GB 12.4↑ / 12.2↑", `nella barra ridotta: «${cGb && api.voceFuori(cGb)}»`);
    // la tendenza: «prima» e il delta vengono dai valori della finestra, mai dal secondo valore
    check(cGb && cGb.prima === "9.0" && cGb.delta === "+3.4", `la tendenza del GB: dal 9.0 di ieri al 12.4 della finestra (${cGb && cGb.prima} → ${cGb && cGb.delta}), il 12.2 del portale non conta`);
    check(html.nTot === n2.length && s2.date.length === 3, "il secondo valore non è un analita in più né un prelievo in più");
    {
      const por = s2.date.findIndex((d) => !d.id && d.label === s2.date[oggi].label);
      const nel = (sg) => tutteLeRighe(api, s2).find((r) => api.sigla(r.nome) === sg && !api.eEga(r.esame));
      check(por >= 0 && nel("PCR") && nel("PCR").valori[por].v === "2.1" && !(nel("PCR").valori[oggi] || {}).v && nel("GB") && !(nel("GB").valori[por] || {}).v,
        "la PCR, che la finestra di quella richiesta non ha, resta nella colonna del portale; il GB, che la finestra ha, è nella finestra");
    }
    check(!/class="prov"/.test(html.html), "nessun segno di provenienza (*, †) che nasce solo dai nomi diversi che le due fonti danno allo stesso esame");
    check(p.finestreMancanti().length === 0, "letta la finestra, non manca più niente: la riga «Mancano…» sparisce");
    check(w.archivio.size === 1, "la finestra (senza codice fiscale scritto) è entrata nella STESSA scheda del portale, non in una seconda «per nome»");

    // più tardi: una lettura del SOLO portale (la scheda del portale riletta) non toglie niente — nemmeno in un'altra scheda
    w.portale = { ...portale(), letto: 5000 };
    await api.mettiInScheda(api.chiaveArchivio(w.portale), w.portale);
    await p.caricaStorico();
    w.tab.clear();   // (un'altra scheda del browser: niente letto qui)
    const s3 = p.datiEsiti();
    const n3 = nomiTabella(api, s3);
    check(n3.includes("Troponina I hs") && n3.includes("Bil"), "più tardi, riletto solo il portale e in un'altra scheda: la troponina e la bilirubina restano (la scheda clinica le ha)");
    check(JSON.stringify(n3) === JSON.stringify(n2), "…e la tabella è la stessa di prima: niente torna allo stato 1");
  }

  console.log("\ntabella-completa (a2) · la scheda senza codice fiscale (la chiave «nome:»): le letture si sommano");
  {
    const w = { ...mondo(), richieste: [], finestre: {} };
    const api = carica(w);
    const ris = api.prelievoComeTabella({ ...META_A, ep: "EP1" }, FINESTRA_A, "", [], 2000);
    await api.mettiInScheda(api.chiaveArchivio(ris), ris);
    const por = { ...portale({ cf: "" }), ep: "EP1" };
    await api.mettiInScheda(api.chiaveArchivio(por), por);
    const k = [...w.archivio.keys()];
    const sch = JSON.parse(w.archivio.get(k[0]));
    const n = nomiTabella(api, api.presentaLab(api.normalizzaStorico(sch)));
    check(k.length === 1 && n.includes("Troponina I hs"), `la finestra e poi il portale, stesso episodio, senza codice fiscale: una scheda, la troponina resta (${k.join(", ")})`);
    const altro = { ...portale({ cf: "" }), ep: "EP9", paziente: { idMPI: "", cognome: "BIANCHI", nome: "ANNA" } };
    check(api.unisciStorico(sch, altro) === altro, "…ma un altro episodio con un altro nome non si somma mai (si riparte, come prima)");
  }

  console.log("\ntabella-completa (a3) · la finestra letta PRIMA del portale, senza codice fiscale: due schede, mostrate insieme");
  {
    const w = { ...mondo(), richieste: [], finestre: {} };
    const api = carica(w);
    w.finestre[META_A.url] = { rows: FINESTRA_A };
    const p = pannello(api, w, { esiti: [esitoValori(META_A)] });
    p.caricaStorico = async () => { p.storico = await p.schedaMia(); };
    await p.leggiPrelievo(esitoValori(META_A));
    w.portale = portale();
    await api.mettiInScheda(api.chiaveArchivio(w.portale), w.portale);
    w.tab.clear();   // (un'altra scheda: solo la memoria dell'estensione)
    await p.caricaStorico();
    const n = nomiTabella(api, p.datiEsiti());
    check(w.archivio.size === 2 && n.includes("Troponina I hs") && n.includes("PCR"), `due schede dello stesso episodio (${[...w.archivio.keys()].join(", ")}): la troponina della finestra e la PCR del portale, insieme`);
  }

  console.log("\ntabella-completa (b) · lo stesso analita, lo stesso prelievo, due fonti");
  {
    const w = { ...mondo(), richieste: [], finestre: {} };
    const api = carica(w);
    const por = { ...portale({ conIeri: false }), righe: [portaleRiga("Sodio", "ELETTROLITI", ["139.0"]), portaleRiga("Potassio", "ELETTROLITI", ["4.1"])] };
    const ris = api.prelievoComeTabella(META_A, [R("Sodio", "139", "mmol/L", "135 - 145", "definitivo"), R("Potassio", "4.4", "mmol/L", "3.5 - 5.1", "definitivo")], "", [], 3000);
    const st = api.presentaLab(api.fondiStorico(api.normalizzaStorico(por), ris));
    const na = st.righe.find((r) => api.sigla(r.nome) === "Na"), k = st.righe.find((r) => api.sigla(r.nome) === "K");
    check(st.righe.length === 2 && st.date.length === 1, "una riga per analita, una colonna: il portale è dentro la colonna della finestra");
    check(na.valori[0].v === "139" && !na.valori[0].altro, "Na 139 e 139.0: uguali → una riga, nessun segno");
    check(k.valori[0].v === "4.4" && k.valori[0].altro && k.valori[0].altro.v === "4.1", "K 4.4 (finestra) e 4.1 (portale): tutt'e due tenuti, la finestra per prima");
    const cl = p0(api).tabellaStorico(st);
    check(/4\.4[\s\S]{0,200}<span class="alt2">portale 4\.1<\/span>/.test(cl.html), "anche la vista Classica mostra tutt'e due i valori nella cella");
    // fuori norma solo il portale: la barra lo mostra (uno dei due basta), coi due valori
    const st2 = api.presentaLab(api.fondiStorico(api.normalizzaStorico({ ...por, righe: [{ ...portaleRiga("Potassio", "ELETTROLITI", ["5.6"]), valori: [{ v: "5.6", stato: 1, fonte: "portale", ts: 1000 }] }] }),
      api.prelievoComeTabella(META_A, [R("Potassio", "5.0", "mmol/L", "3.5 - 5.1", "parziale")], "", [], 3000)));
    const ck = p0(api).chipCompatti(st2)[0];
    check(ck && api.voceFuori(ck) === "K 5.0 / 5.6↑", `fuori norma solo per il portale: nella barra comunque, «${ck && api.voceFuori(ck)}»`);
    const fr = api.fuoriRangeUltimi(st2)[0];
    check(fr && fr.altro && fr.altro.v === "5.6", "…e nella riga in cima agli Esiti");
    // il telefono: il quinto elemento, [valore del portale, fuori range]
    const tel = api.ponteTabella(st);
    const vK = tel.gruppi.flatMap((g) => g.righe).find((r) => r.nome === "K").valori[0];
    check(Array.isArray(vK[4]) && vK[4][0] === "4.1", `sul telefono il secondo valore viaggia con la cella (${JSON.stringify(vK)})`);
    const vNa = tel.gruppi.flatMap((g) => g.righe).find((r) => r.nome === "Na").valori[0];
    check(vNa.length === 4, "uguali (139 e 139.0): un valore solo, anche sul telefono");
    // l'anteprima sulle icone: dalla copia, coi due valori
    const ic = api.icoDaCopia(st, { via: "risultati", accesso: "ACC-A" }).rows.find((r) => /Potassio/.test(r.nome));
    check(ic && ic.altro && ic.altro.v === "4.1", "nell'anteprima sulle icone, il valore del portale accanto");
  }

  console.log("\ntabella-completa (c) · due risultati dello stesso analita nella stessa fonte");
  {
    const w = { ...mondo(), richieste: [], finestre: {} };
    const api = carica(w);
    const ris = api.prelievoComeTabella(META_A, [R("Leucociti", "12.4", "x10", "4 - 10"), R("Emoglobina", "101", "g/L", "135 - 180"), R("Leucociti", "12.9", "x10", "4 - 10"),
      R("Emoglobina", "101.0", "g/L", "135 - 180")], "", [], 3000);
    const st = api.presentaLab(api.normalizzaStorico(ris));
    const n = nomiTabella(api, st);
    check(n.filter((x) => x === "GB").length === 1 && n.includes("GB · 2ª misura"), `GB due volte con due valori: «GB» e «GB · 2ª misura» (${n.join(", ")})`);
    check(n.filter((x) => /^Hb/.test(x)).length === 1, "Hb due volte con lo stesso valore (101 e 101.0): una riga");
    const due = st.righe.find((r) => r.etichetta === "GB · 2ª misura");
    check(due && due.valori[0].v === "12.9", "la seconda misura ha il suo valore (12.9): niente perso");
    const portaleDoppio = { ...portale({ conIeri: false }), righe: [portaleRiga("S-Sodio", "CHIMICA", ["140"]), portaleRiga("P-Sodio", "CHIMICA", ["136"])] };
    const sp = api.presentaLab(api.normalizzaStorico(portaleDoppio));
    const np = nomiTabella(api, sp);
    check(np.length === 2 && np.includes("Na") && np.includes("Na · P-Sodio"), `S-Sodio e P-Sodio diversi nello stesso prelievo del portale: due righe, «Na» e «Na · P-Sodio» (${np.join(", ")})`);
  }

  console.log("\ntabella-completa (d) · due richieste allo stesso minuto sono due prelievi");
  {
    const w = { ...mondo(), richieste: [], finestre: {} };
    const api = carica(w);
    const metaB = { ...META_A, id: "ACC-B", url: META_A.url.replace("ACC-A", "ACC-B"), rid: "901.1", label: "TROPONINA", exams: ["TROPONINA I HS"] };
    const a = api.prelievoComeTabella(META_A, [R("Leucociti", "12.4", "x10", "4 - 10")], "", [], 3000);
    const b = api.prelievoComeTabella(metaB, [R("Troponina I hs", "1.8", "ng/L", "< 34"), R("Leucociti", "12.0", "x10", "4 - 10")], "", [], 3000);
    const por = { ...portale({ conIeri: false }), righe: [portaleRiga("Troponina I", "TROPONINA", ["1.8"]), portaleRiga("WBC", "EMOCROMO", ["12.4"])] };
    const st = api.presentaLab(api.fondiStorico(api.fondiStorico(api.normalizzaStorico(por), a), b));
    check(st.date.length === 2 && st.date.every((d) => d.id), `due finestre allo stesso minuto: due colonne (${st.date.map((d) => d.chiave).join(", ")}), la colonna del portale dentro`);
    const t = p0(api).tabellaCompatta(st);
    check(t.nCol === 2 && t.nTot === 2, `il conto in testa li segue: ${t.nTot} esami · ${t.nCol} prelievi`);
    const gb = st.righe.find((r) => api.sigla(r.nome) === "GB");
    const ia = st.date.findIndex((d) => d.id === "ACC-A"), ib = st.date.findIndex((d) => d.id === "ACC-B");
    check(gb.valori[ia].v === "12.4" && !gb.valori[ia].altro && gb.valori[ib].v === "12.0", "il GB del portale (12.4) va nella richiesta che ha lo stesso valore, non nell'altra");
  }

  console.log("\ntabella-completa (e) · «parziale»");
  {
    const w = { ...mondo(), richieste: [], finestre: {} };
    const api = carica(w);
    const misto = api.prelievoComeTabella(META_A, [R("Leucociti", "12.4", "x10", "4 - 10", "definitivo"), R("Troponina I hs", "1.8", "ng/L", "< 34", "parziale")], "", [], 3000);
    const st = api.presentaLab(api.normalizzaStorico(misto));
    const t = p0(api).tabellaCompatta(st);
    check(!st.date[0].parziale && (t.html.match(/class="pz"/g) || []).length === 1 && !/pzc/.test(t.html), "un valore parziale fra i definitivi: la «p» su quello solo, niente in testa");
    check(t.conParz === true, "…e la legenda lo spiega (conParz)");
    const tutto = api.presentaLab(api.normalizzaStorico(api.prelievoComeTabella(META_A, [R("Leucociti", "12.4", "x10", "4 - 10"), R("Troponina I hs", "1.8", "ng/L", "< 34")], "", [], 3000)));
    const t2 = p0(api).tabellaCompatta(tutto);
    check(tutto.date[0].parziale && /pzc/.test(t2.html) && !/class="pz"/.test(t2.html) && t2.conParz === false, "tutto parziale: «parziale» una volta in testa, nessuna «p» sui valori");
    const def = api.presentaLab(api.normalizzaStorico(api.prelievoComeTabella(META_A, [R("Leucociti", "12.4", "x10", "4 - 10", "definitivo")], "", [], 3000)));
    check(!/pz/.test(p0(api).tabellaCompatta(def).html), "definitivo: nessun segno");
  }

  console.log("\ntabella-completa (f) · la completezza");
  {
    const w = { ...mondo(), richieste: [], finestre: {} };
    const api = carica(w);
    const metaB = { ...META_A, id: "ACC-B", url: META_A.url.replace("ACC-A", "ACC-B") };
    const p = pannello(api, w, { esiti: [esitoValori(META_A), esitoValori(metaB), { ...esitoValori({ ...META_A, id: "ACC-OLD" }), storico: true }] });
    check(p.finestreMancanti().length === 2, "due richieste coi risultati, nessuna letta: mancano 2 (la riga già refertata — storico — no)");
    w.tab.set("ris.EP1.ACC-A", JSON.stringify({ ts: 1, rows: [R("Leucociti", "12.4", "x10", "4 - 10", "definitivo")], meta: META_A }));
    check(p.finestreMancanti().map((e) => e.id).join() === "ACC-B", "letta la prima: manca la seconda");
    p.rottiTab.add("ACC-A");
    check(p.finestreMancanti().length === 2, "una lettura non riuscita conta come mancante");
    p.rottiTab.clear();
    // letta in un'altra scheda: la scheda clinica ha la sua colonna
    const b = api.prelievoComeTabella({ ...metaB, ep: "EP1" }, [R("Troponina I hs", "1.8", "ng/L", "< 34", "parziale")], "", [], 3000);
    p.storico = api.normalizzaStorico(b);
    check(p.finestreMancanti().length === 0, "letta in un'altra scheda (la scheda clinica ha la colonna con quell'accesso): non manca");
    check(p.finestreMancanti({ incomplete: true }).map((e) => e.id).join() === "ACC-B", "…ma era parziale: ↻ Rileggi la rilegge (incomplete)");
    const h = api.tabellaMancaHtml({ mancano: [esitoValori(META_A), esitoValori(metaB)] }, false, true);
    check(/mancano i risultati di 2 richieste/.test(h) && /data-tbmanca/.test(h), "nella barra ridotta: «mancano i risultati di 2 richieste ⭳ Leggi»");
  }

  console.log("\ntabella-completa (g) · quante richieste: all'apertura e con ↻ Rileggi (un paziente con due prelievi)");
  {
    const w = { ...mondo(), richieste: [], finestre: {} };
    const api = carica(w);
    w.portale = portale();
    const metaB = { ...META_A, id: "ACC-B", url: META_A.url.replace("ACC-A", "ACC-B"), when: `${OGGI} 18:10`, ts: TS(18, 10) };
    w.finestre[META_A.url] = { rows: FINESTRA_A, cf: "CF" };
    w.finestre[metaB.url] = { rows: [R("Troponina I hs", "2.0", "ng/L", "< 34")], cf: "CF" };
    const p = pannello(api, w, { esiti: [esitoValori(META_A), esitoValori(metaB)] });
    await p.caricaValori();
    const apertura = [...w.richieste];
    check(apertura.length === 3 && apertura.filter((x) => x === "PORTALE").length === 1, `all'apertura: ${apertura.length} richieste — 2 finestre Risultati (una GET ciascuna) + 1 scheda del portale (prima: solo il portale, 1)`);
    w.richieste.length = 0;
    await p.caricaValori();
    check(w.richieste.length === 3, `↻ Rileggi con le due finestre ancora parziali: ${w.richieste.length} (le 2 finestre + il portale; prima: 1, il portale)`);
    // finite (definitive): ↻ Rileggi non le rilegge più
    w.finestre[META_A.url] = { rows: FINESTRA_A.map((r) => ({ ...r, stato: "definitivo" })), cf: "CF" };
    w.finestre[metaB.url] = { rows: [R("Troponina I hs", "2.0", "ng/L", "< 34", "definitivo")], cf: "CF" };
    await p.caricaValori();
    w.richieste.length = 0;
    await p.caricaValori();
    check(w.richieste.length === 1 && w.richieste[0] === "PORTALE", `finestre lette per intero: ↻ Rileggi chiede solo il portale (${w.richieste.join(", ")})`);
    const no = pannello(api, { ...w, richieste: [] }, { esiti: [esitoValori(META_A)], conPortale: false });
    check(await no.caricaValori() === true, "senza portale e con le finestre già lette per intero: lettura riuscita, nessuna richiesta");
    // la decisione all'apertura (3.97.1): una finestra mai letta basta a leggere, anche con la copia del portale piena
    const d = api.letturaApertura({ labInPagina: true, conPortale: true, copiaValori: true, mancanti: 1, firma: "F", segno: null });
    check(d.leggi && d.codice === "finestre", "all'apertura: la copia ha i valori (del portale) ma una finestra non è mai stata letta → si legge");
    check(!api.letturaApertura({ labInPagina: true, conPortale: true, copiaValori: true, mancanti: 1, firma: "F", segno: { firma: "F", stato: "fatta" } }).leggi,
      "…una volta per pagina: una ricarica della stessa pagina non la ripete");
  }

  console.log("\ntabella-completa (h) · l'anteprima sulle icone, dalla copia salvata");
  {
    const w = { ...mondo(), richieste: [], finestre: {} };
    const api = carica(w);
    const st = api.presentaLab(api.fondiStorico(api.normalizzaStorico(portale()), api.prelievoComeTabella(META_A, FINESTRA_A, "", [], 3000)));
    const v = api.icoDaCopia(st, { via: "risultati", accesso: "ACC-A" });
    check(v && v.rows.some((r) => /Troponina/.test(r.nome)) && v.rows.length >= FINESTRA_A.length, `la richiesta ACC-A dalla copia: ${v && v.rows.length} valori, la troponina compresa`);
    const r = api.icoDaCopia(st, { via: "referto", rid: "900.1" });
    check(r && r.rows.length === v.rows.length, "il referto di laboratorio della stessa richiesta (RICHIESTA_ID) ritrova gli stessi valori");
    check(api.icoDaCopia(st, { via: "risultati", accesso: "ACC-X" }) === null && api.icoDaCopia(st, { via: "referto", rid: "" }) === null, "un'altra richiesta, o nessun numero: niente (mai per nome e ora)");
  }

  console.log(`\ntabella-completa: ${ok} ✓, ${ko} ✗`);
  process.exit(ko ? 1 : 0);
}
function p0(api) { const p = new api.Pannello(); p.soloAlterati = false; return p; }
