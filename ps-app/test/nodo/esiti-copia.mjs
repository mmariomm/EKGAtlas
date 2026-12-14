#!/usr/bin/env node
/*
 * Le copie degli esiti («letto una volta, subito sul PC e sul telefono»), senza browser: le funzioni VERE
 * lette dai sorgenti (src/core, extension, public/ponte/app.js) e fatte girare con uno stato inventato.
 * Ogni regola ha qui la sua prova; tolta la sua guardia, la prova si rompe. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const leggi = (p) => readFileSync(join(radice, p), "utf8");
const taglia = (src, da, a, nome = da) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${nome}: non trovato`);
  return src.slice(i, j);
};
const H = 3600e3;

// ---------------------------------------------------------------- C1
console.log("\nC1 · salvare un referto non rinfresca l'ora dei valori");
{
  const SR = leggi("ps-app/src/core/14-storico-risultati.js");
  const refertoInScheda = new Function(taglia(SR, "  function refertoInScheda(", "  function unisciStorico(") + "\nreturn refertoInScheda;")();
  const vecchio = { paziente: { nome: "ROSSI MARIO" }, cf: "x", date: [{ label: "29/11/2026 08:00" }], righe: [{ nome: "Hb" }], letto: 1000, rev: 3,
    referti: [{ id: "r1", testo: "vecchio" }, { id: "r2", testo: "altro" }] };
  const n = refertoInScheda(vecchio, { letto: 9e12, referti: [] }, { id: "r1", testo: "nuovo" });
  check(n.letto === 1000, "la scheda c'era: `letto` resta quello dei valori (non «adesso»)");
  check(n.referti[0].testo === "nuovo" && n.referti.filter((r) => r.id === "r1").length === 1 && n.referti[1].id === "r2", "il referto va in testa, una volta sola");
  check(n.righe === vecchio.righe && n.date === vecchio.date, "i valori non si toccano");
  const v = refertoInScheda(null, { letto: 5, referti: [] }, { id: "r9", testo: "t" });
  check(v.letto === 5 && v.referti.length === 1, "scheda nuova: l'ora della scheda vuota, nata adesso");
  const tanti = { letto: 1, referti: Array.from({ length: 45 }, (_, i) => ({ id: "x" + i })) };
  check(refertoInScheda(tanti, null, { id: "y" }).referti.length === 40, "al più 40 referti");
  // chi archivia passa da qui, sul PC e per il telefono: nessuno rimette l'ora di adesso
  const P48 = taglia(leggi("ps-app/src/core/48-panel-esiti.js"), "    async archiviaReferto(", "    async archiviaPrelievo(");
  const P75 = taglia(leggi("ps-app/src/core/75-ponte.js"), "      if (chiave) {\n        await mettiInScheda(", "    const visti = refertiVisti(");
  check(/refertoInScheda\(vecchio, vuota,/.test(P48) && !/referti: referti\.slice\(0, 40\), letto/.test(P48), "il pannello (archiviaReferto) usa refertoInScheda");
  check(/refertoInScheda\(vecchio,/.test(P75), "gli esiti del telefono (ponteEsiti) usano refertoInScheda");
}

// ---------------------------------------------------------------- C2
console.log("\nC2 · il testo salvato di un referto, subito, con la sua ora");
{
  const SR = leggi("ps-app/src/core/14-storico-risultati.js");
  const { testoSalvato, senzaReferto } = new Function(taglia(SR, "  function senzaReferto(", "  function unisciStorico(") + "\nreturn { testoSalvato, senzaReferto };")();
  const scheda = { letto: 1, referti: [
    { id: "a", testo: "Non focolai.\nSeni liberi.", mostrato: true, letto: 5000, verificato: true },
    { id: "b", testo: "senza ora", mostrato: true },
    { id: "c", testo: "INTESTAZIONE\nnon mostrato", letto: 5000 },
  ] };
  const a = testoSalvato(scheda, "a", false);
  check(a && a.letto === 5000 && a.righe.length === 2 && a.verificato === true, "il testo mostrato, con l'ora in cui è stato letto");
  check(testoSalvato(scheda, "b", false) === null, "senza l'ora non si mostra: una copia dice sempre quando è stata letta");
  check(testoSalvato(scheda, "c", false) === null, "un testo salvato prima del taglio (non «mostrato») non si mostra come copia");
  check(testoSalvato(scheda, "a", true) === null, "segnato di un altro paziente: niente copia");
  check(testoSalvato(null, "a", false) === null && testoSalvato(scheda, "z", false) === null, "nessuna scheda, nessun referto: niente");
  const via = senzaReferto(scheda, "a");
  check(via && via.referti.length === 2 && !via.referti.some((r) => r.id === "a") && via.letto === 1, "un referto di un altro paziente esce dalla scheda (il resto resta)");
  check(senzaReferto(scheda, "z") === null && senzaReferto(null, "a") === null, "niente da togliere: nessuna scrittura");

  // il metodo vero del pannello, con uno stato inventato
  const P50 = leggi("ps-app/src/core/50-panel-referti.js");
  const metodo = taglia(P50, "    testoCopia(e) {", "    // In fila per scaricare");
  const fai = (opz) => new Function("testoAuto", "testoSalvato", "fallito", "identitaReferto", `return ({ ${metodo} });`)(
    () => opz.auto !== false, testoSalvato, () => (opz.altro ? { altro: true } : null), () => ({ esito: opz.esito || "nv" }));
  const pan = (o) => Object.assign(fai(o), { storico: scheda, episodeId: "9", identitaPaz: () => ({}) });
  const t = pan({}).testoCopia({ id: "a" });
  check(t && t.stato === "testo" && t.copia === 5000 && t.verificato === true, "pannello: non letto in questa scheda → la copia, con `copia` = l'ora");
  check(pan({ altro: true }).testoCopia({ id: "a" }) === null, "pannello: segnato di un altro paziente (autoFalliti) → niente copia");
  check(pan({ esito: "altro" }).testoCopia({ id: "a" }) === null, "pannello: il testo stesso sembra di un altro → niente copia (si rilegge il PDF)");
  check(pan({ auto: false }).testoCopia({ id: "a" }) === null, "pannello: TC, ecografie, visite: nessun testo, nemmeno salvato");
  check(/if \(!t\) return this\.testoCopia\(e\);\s*\n\s*if \(t\.soloId\) return null;/.test(P50), "testoDi: la copia solo se in questa scheda non c'è niente (mai al posto di un «altro»)");
  check(/await this\.togliRefertoDaScheda\(e\.id\);[\s\S]{0,120}this\.erroreIdentita/.test(P50), "leggiTesto: un PDF di un altro paziente toglie anche il testo salvato");
  check(/!t \|\| t\.copia \|\|/.test(leggi("ps-app/src/core/52-panel-eo-esami.js")), "visore: con la sola copia del testo, il PDF si guarda di chi è prima di aprirlo");
  check(/testo\.copia \? `<div class="wuver"[^`]*>letto alle \$\{hhmm\(testo\.copia\)\}/.test(leggi("ps-app/src/core/48-panel-esiti.js")), "il pannello scrive «letto alle HH:MM» sulla copia");
  const P75 = leggi("ps-app/src/core/75-ponte.js");
  check(/const t = diAltro\(e\) \? "" : testi\.get\(e\.id\)/.test(P75), "telefono: mai il testo salvato di un referto segnato di un altro paziente");
  check(/senzaReferto\(vecchio, e\.id\)/.test(P75) && /letto: testiOra\.get\(e\.id\)/.test(P75), "telefono: «altro» toglie il testo salvato; il testo va con la sua ora");
  check(/Letto sul PC \$\{alle\(Number\(r\.letto\)\)\}/.test(leggi("public/ponte/app.js")), "il telefono scrive «Letto sul PC alle HH:MM» sul testo");
}

// ---------------------------------------------------------------- C3
console.log("\nC3 · «Letti alle HH:MM» e «Nuovi risultati nella pagina, non ancora letti»");
{
  const EC = leggi("ps-app/src/core/16-esiti-carrello.js");
  const mem = {};
  const store = { get: (k, d) => (k in mem ? JSON.parse(mem[k]) : d), set: (k, v) => { mem[k] = JSON.stringify(v); } };
  const { labLetto, labNuovoInPagina } = new Function("store", "AUTO_CARICA", taglia(EC, "  function labLetto(", "  // Che cosa la pagina dice del laboratorio") + "\nreturn { labLetto, labNuovoInPagina };")(store, "autoCarica.v1");
  check(labNuovoInPagina(true, "F1", undefined) === true, "mai letto, e la pagina ha il laboratorio: nuovi, non letti");
  check(labNuovoInPagina(true, "F2", { lab: "F1" }) === true, "la firma della pagina è cambiata: nuovi, non letti");
  check(labNuovoInPagina(true, "F1", { lab: "F1" }) === false, "la stessa firma dell'ultima lettura: niente da dire");
  check(labNuovoInPagina(false, "F1", undefined) === false, "nella pagina niente laboratorio: niente da dire");
  labLetto("ep9", "F7", 1234);
  const r = store.get("autoCarica.v1", {}).ep9;
  check(r && r.lab === "F7" && r.ts === 1234 && r.parz === 1234 && labNuovoInPagina(true, "F7", r) === false, "una lettura riuscita scrive la firma: il «nuovi» si spegne");
  labLetto("", "F7"); labLetto("ep8", undefined);
  check(!("" in store.get("autoCarica.v1", {})) && !("ep8" in store.get("autoCarica.v1", {})), "senza episodio o senza firma: niente scritto (mai una firma vuota per «letto»)");
  const P50 = leggi("ps-app/src/core/50-panel-referti.js");
  const cv = taglia(P50, "    async caricaValori(", "    async leggiValori(");
  check(/firmaLab\(document, location\.href\)[\s\S]*await this\.leggiValori\(opts\)[\s\S]*if \(letto\)[\s\S]*this\.labLettoQui\(ep, firma\)/.test(cv), "caricaValori (↻ Rileggi compreso): la firma di PRIMA della lettura, scritta solo se la lettura è riuscita");
  check(/this\.epLettura\(\) === ep\) this\.labLettoQui/.test(cv), "…e solo se il pannello è ancora su quel paziente (3.99.3: l'episodio da leggere, epLettura; Fix 3.99.3: labLettoQui — la pagina «solo Esami» di un altro nella scheda, infermeria-tabella.mjs)");
  const P48 = leggi("ps-app/src/core/48-panel-esiti.js");
  check(/Letti alle \$\{hhmm\(lettiAlle\)\}/.test(P48) && /lettiAlle > 3600e3 \? " amb"/.test(P48), "pannello: «Letti alle HH:MM» sulla tabella, ambra dopo un'ora");
  check(/!legge && !\(au && !au\.labFatto\)\s*\n?\s*&& labNuovoInPagina\(/.test(P48) && /Nuovi risultati nella pagina, non ancora letti · \$\{rilegge\}Rileggi/.test(P48), "pannello: «Nuovi risultati nella pagina, non ancora letti · ↻ Rileggi» quando non si sta leggendo");
  const P75 = leggi("ps-app/src/core/75-ponte.js");
  check(/const daLeggere = !!pagina && labNuovoInPagina\(pagina\.lab, pagina\.firma,/.test(P75) && /daLeggere \? \{ daLeggere: true \}/.test(P75), "telefono: gli esiti portano `daLeggere` con la stessa regola");
  check(/!legge && e\.daLeggere \? `<small class="amb daleggere">Nuovi risultati nella pagina, non ancora letti · ↻ Rileggi/.test(leggi("public/ponte/app.js")), "telefono: la stessa riga, in ambra");
}

// ---------------------------------------------------------------- C5
console.log("\nC5 · il telefono: la copia degli esiti, 12 ore (come la copia su disco: copia-disco.mjs), sempre come copia");
{
  const APP = leggi("public/ponte/app.js");
  const blocco = taglia(APP, "  const COPIA_MS = ", "  function svuota(");
  const NOW = Date.UTC(2026, 10, 29, 12, 0, 0);
  const D = class extends Date { static now() { return NOW + D.piu; } };
  D.piu = 0;
  const S = { esiti: new Map(), esitiTs: new Map(), copie: new Map(), pazienti: null, occupato: new Set() };
  const esc = (x) => String(x);
  const hhmm = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const vistaCopiaSrc = taglia(APP, "  function vistaCopia(", "  // Accanto al nome di un esame");
  const vistaEsiti = (p) => `VISTA:${JSON.stringify(S.esiti.get(p.ep))}`;
  const F = new Function("S", "Date", "esc", "hhmm", "vistaEsiti", blocco + vistaCopiaSrc + "\nreturn { tieniCopie, copiaDi, copiaDaMostrare, potaCopie, vistaCopia, COPIA_MS };")(S, D, esc, hhmm, vistaEsiti);
  const e7 = { ep: "E7", tabella: { x: 1 }, letto: NOW - 3600e3, referti: [{ id: "r1", testo: "t", pdf: 1234, nuovo: true }], immagini: [{ tok: "AAAAAAAAAAAAAAAA" }], leggi: "nuovi", valoriNuovi: 2 };
  S.esiti.set("E7", e7); S.esitiTs.set("E7", NOW - 60e3);
  S.esiti.set("E8", { ep: "E8", mai: true }); S.esitiTs.set("E8", NOW);
  S.esiti.set("E9", { ep: "E9" }); S.esitiTs.set("E9", NOW - 13 * 3600e3);
  F.tieniCopie();
  check(S.copie.has("E7") && !S.copie.has("E8") && !S.copie.has("E9"), "tenute: quelle arrivate da meno di 12 ore (mai «solo dalla lista smart»)");
  const m = F.copiaDaMostrare(F.copiaDi("E7"));
  check(!m.copia && !m.controllato && !("pdf" in m.referti[0]) && m.referti[0].nuovo === false && !m.immagini.length && m.leggi === "" && m.valoriNuovi === 0,
    "la copia si guarda e basta: niente PDF né immagini della sessione di prima, niente «nuovo», niente lettura da sé");
  check(m.tabella === e7.tabella && m.letto === e7.letto, "…con la tabella e l'ora in cui il PC l'aveva letta");
  S.esiti.clear();
  S.occupato.add("esitiE7");
  const v = F.vistaCopia({ ep: "E7" }, F.copiaDi("E7"));
  check(v.includes(`Copia delle ${hhmm(NOW - 60e3)} · controllo sul PC…`) && v.includes('"copia":') && !S.esiti.size, "in vista: «Copia delle HH:MM · controllo sul PC…» (e le risposte vere restano dove sono)");
  S.occupato.clear();
  check(F.vistaCopia({ ep: "E7" }, F.copiaDi("E7")).includes("non ancora ricontrollata"), "senza una domanda in corso: «non ancora ricontrollata»");
  D.piu = 12 * 3600e3;
  check(F.copiaDi("E7") === null && !S.copie.has("E7"), "dopo 12 ore: via");
  D.piu = 0;
  S.copie.set("E7", { e: e7, ts: NOW + 60e3 });
  check(F.copiaDi("E7") === null, "un'ora nel futuro (orologio rotto): via");
  S.copie.set("E7", { e: e7, ts: NOW }); S.copie.set("E5", { e: {}, ts: NOW });
  S.pazienti = [{ ep: "E7" }];
  F.potaCopie();
  check(S.copie.has("E7") && !S.copie.has("E5"), "chi non è più nell'elenco del PC: la sua copia va");
  // le regole intorno, nel codice vero
  check(/const tieni = perche === "inattivo" \|\| perche === "riavvio";/.test(APP) && /svuota\(tieni\);/.test(APP), "chiusa: si tengono solo per i 3 minuti o l'estensione riavviata");
  check(/function svuota\(tieni = false\) \{\n\s*if \(tieni\) tieniCopie\(\); else S\.copie\.clear\(\);/.test(APP), "ogni altra fine (Scollega, un altro PC, «dimentica», altrove): via");
  check(/S\.esiti\.set\(ep, e\);\n\s*S\.esitiTs\.set\(ep, Date\.now\(\)\);\n\s*S\.copie\.delete\(ep\);/.test(APP), "la risposta del PC sostituisce la copia: mai fuse");
  check(/catch \(e\) \{ if \(e && e\.dalPc\) S\.copie\.delete\(ep\);/.test(APP) && /errDa = \(d\) => Object\.assign\(new Error\([^)]*\), \{ dalPc: true,/.test(APP), "un no del PC (non c'è più, un altro episodio): la copia va subito; la rete caduta no");
  check(/const c = S\.esiti\.has\(p\.ep\) \? null : copiaDi\(p\.ep\);\n\s*if \(c\) return vistaCopia\(p, c\);/.test(APP), "vistaEsiti: la copia solo quando non c'è la risposta vera");
  check(/addEventListener\("pagehide", \(\) => salvaCopiaPresto\(true\)\)/.test(APP) && !/addEventListener\("pagehide", \(\) => S\.copie\.clear\(\)\)/.test(APP), "pagehide: restano (sono la copia, anche su disco: salvata subito)");
  check(/prima !== undefined && prima !== d\.azzerato\) \{ S\.copie\.clear\(\); discoTogli\(S\.coppia\.id\);/.test(APP), "il contatore del PC cambiato (un «Dimentica» o un logout mentre il telefono non c'era): via");
  const PS = leggi("ps-app/extension/ponte-sw.js");
  check(/await ponteAzzera\(\);\n\s*await ponteFine\("dimentica"\)/.test(PS) && /await ponteAzzera\(\);[^\n]*\n\s*await ponteFine\("login"\);/.test(PS) && /azzerato, \.\.\.\(operatore/.test(PS),
    "il PC: «Dimentica i dati…» e il logout fanno avanzare il contatore, il saluto lo porta");
  check(!/localStorage|indexedDB|sessionStorage/.test(blocco + vistaCopiaSrc) && /crypto\.subtle\.encrypt\(\{ name: "AES-GCM"/.test(blocco), "le copie: in memoria, e su disco solo cifrate nella cassa (mai localStorage o sessionStorage)");
}

// ---------------------------------------------------------------- C6
console.log("\nC6 · uscire da un paziente e tornarci: i valori già letti non si rileggono");
{
  const EC = leggi("ps-app/src/core/16-esiti-carrello.js");
  const mem = {};
  const store = { get: (k, d) => (k in mem ? JSON.parse(mem[k]) : d), set: (k, v) => { mem[k] = JSON.stringify(v); } };
  const NOW = 1_800_000_000_000;
  // (il codice vero, coi suoi numeri: PARZ_MS, la riprova sola)
  const { serveLab, labLetto } = new Function("store", "AUTO_CARICA",
    taglia(EC, "  const FALLITI = ", "  const labNuovoInPagina") + "\nreturn { serveLab, labLetto };")(store, "autoCarica.v1");
  labLetto("E7", "F1", NOW - 60e3);
  check(serveLab("E7", "F1", true, false, NOW) === false, "stessa firma, laboratorio finito: non si rilegge");
  check(serveLab("E7", "F2", true, false, NOW) === true, "la pagina è cambiata: si rilegge");
  check(serveLab("E7", "F1", true, true, NOW) === false && serveLab("E7", "F1", true, true, NOW + 20 * 60e3) === false && serveLab("E7", "F1", true, true, NOW + 30 * 60e3) === true, "a metà: si ricontrolla solo dopo 30 minuti");
  check(serveLab("E9", "F1", true, false, NOW) === true, "mai letto: si legge");

  // la scheda dietro del telefono (ponteValoriQui), vera, con un pannello finto: quante letture dei valori
  const P76 = leggi("ps-app/src/core/76-ponte-gestionale.js");
  const qui = taglia(P76, "  // Perché questa non è (ancora) la pagina del paziente", "  // ---- la cartella dal telefono");
  // la scheda dietro, vera; `pagina`: che cosa la pagina è a ogni sguardo (classify, i link delle Richieste)
  const scheda = (modo, firma, { aMeta = false, pagina = () => ({ tipo: "patient", link: true }) } = {}) => {
    let letture = 0, referti = 0, sguardi = 0;
    const p0 = pagina(0);
    const panel = { pageType: p0.tipo, episodeId: "E7", entry: { labUrl: p0.link ? "x" : null }, log() {},
      nomePaziente() { return this.pageType === "patient" && this.entry && this.entry.labUrl ? "ROSSI MARIO" : ""; },
      esiti: [{ kind: "valori", storico: !aMeta }, { kind: "referto" }], caricaValori: async () => { letture++; return true; }, caricaReferti: async () => { referti++; } };
    const fatto = [], errori = [];
    const loc = { href: "https://g.invalid/sa4pso/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=E7" };
    const param = (u, k) => new URL(u).searchParams.get(k) || "";
    const f = new Function("PONTE_VALORI", "eListaArea", "param", "segnaErrore", "ask", "anagraficaPagina", "rememberPatient", "nomeInPagina", "triageDi", "improntaNascita", "nascitaInPagina",
      "cartellaLettaQui", "now", "firmaLab", "refertoTipo", "labLetto", "togliFallito", "segnaFallito", "serveLab", "document", "location",
      "sleep", "classify", "findEpisodeId", "patientModel", "esitiModel", qui + "\nreturn ponteValoriQui;")(
      { ep: "E7", modo }, () => false, param, (t, d) => errori.push(d), async (m) => { fatto.push(m); }, () => ({}), () => {}, () => "", () => "", () => "", () => "",
      () => {}, () => "", () => firma, () => "lab", (ep, fi) => labLetto(ep, fi, NOW), () => {}, () => {}, (ep, fi, l, a) => serveLab(ep, fi, l, a, NOW), {}, loc,
      async () => { sguardi++; }, () => pagina(sguardi).tipo, () => "E7", () => ({ labUrl: pagina(sguardi).link ? "x" : null }), () => panel.esiti);
    return { f, panel, conta: () => ({ letture, referti, fatto, errori, sguardi }) };
  };
  const prova = async (modo, firma, aMeta = false) => { const t = scheda(modo, firma, { aMeta }); await t.f(t.panel); return t.conta(); };
  // LA CAUSA, sul PC del medico: la pagina del paziente nella scheda dietro, presa prima che avesse finito di
  // comporsi (i link delle Richieste non ancora lì): «aperta un'altra pagina», niente letto, e si riprovava a ogni ritorno
  {
    const t = scheda("auto", "F-NUOVA", { pagina: (n) => (n < 2 ? { tipo: "other", link: false } : { tipo: "patient", link: true }) });
    await t.f(t.panel);
    const c = t.conta();
    check(c.letture === 1 && !c.fatto.some((m) => m.t === "ponteValoriAltrove") && c.fatto.some((m) => m.t === "ponteValoriFatto" && m.ok) && serveLab("E7", "F-NUOVA", true, false, NOW + 60e3) === false,
      "la pagina del paziente che si compone tardi: la si aspetta (2 s), si legge, la firma si scrive — niente «altra pagina»");
    const t2 = scheda("auto", "F-NUOVA", { pagina: () => ({ tipo: "patient", link: false }) });
    await t2.f(t2.panel);
    const c2 = t2.conta();
    check(c2.letture === 0 && c2.sguardi === 8 && c2.fatto.some((m) => m.t === "ponteValoriAltrove") && c2.errori[0] && c2.errori[0].perche === "nome",
      "una pagina che non diventa mai quella del paziente: 8 sguardi, poi come prima, col perché nel registro («nome»)");
    labLetto("E7", "F1", NOW - 60e3);   // (com'era, per le prove qui sotto)
  }
  let r = await prova("auto", "F1");
  check(r.letture === 0 && r.referti === 1 && r.fatto.some((m) => m.t === "ponteValoriFatto" && m.ok), "dal telefono, da sé, la pagina non è cambiata: nessuna lettura dei valori (solo i referti che mancano)");
  r = await prova("auto", "F2");
  check(r.letture === 1, "…la pagina è cambiata: i valori si leggono");
  r = await prova("auto", "F2");
  check(r.letture === 0, "…e la volta dopo, con la firma già letta: niente");
  r = await prova("", "F2");
  check(r.letture === 1, "↻ Rileggi (il tocco): si legge sempre");

  // LA CAUSA: un laboratorio tutto refertato (nessuna finestra Risultati aperta, solo i referti LIS), senza il
  // portale. Leggere non ha niente da fare: prima rispondeva «non letto», la firma non si scriveva mai e ogni
  // ritorno sul paziente rileggeva. Le funzioni vere (caricaValori, leggiValori, reloadTuttiValori).
  {
    const P50 = leggi("ps-app/src/core/50-panel-referti.js"), P52 = leggi("ps-app/src/core/52-panel-eo-esami.js");
    const metodi = taglia(P50, "    async caricaValori(", "    conPortale()") + ",\n" + taglia(P52, "    async reloadTuttiValori(", "    // Values ready before he asks");
    let richieste = 0;
    const mk = () => new Function("hasExt", "firmaLab", "labLetto", "document", "location", "sleep", "now", "PACE_MS", "tabStore", "prelievoComeTabella", "shortLabel", "risMeta", `return ({ ${metodi.replace(/\n    \}\n\s*async leggiValori/, "\n    },\n    async leggiValori").replace(/\n    \}\n\s*$/, "\n    }")} });`)(
      () => true, () => "F-REFERTATO", (ep, f) => labLetto(ep, f, NOW), {}, { href: "" }, async () => {}, () => "", 0, { get: () => null }, () => null, (x) => x, (x) => x);
    // (labLettoQui: il medico — non soloQui — scrive la firma con labLetto, la funzione vera; soloQui: infermeria-tabella.mjs)
    const pannello = () => Object.assign(mk(), { pageType: "patient", episodeId: "E10", epDiQuesta: () => "E10", epLettura: () => "E10", conPortale: () => false, labLettoQui: (ep, f) => labLetto(ep, f, NOW), log() {}, render() {}, rottiTab: new Set(), risKey: (id) => "ris." + id, vistoKey: (id) => "visto." + id,
      esiti: [{ kind: "referto", sistema: "LIS", id: "L1" }], leggiPrelievo: async () => { richieste++; return []; },
      // (le finestre che la copia non ha: qui, mai lette — 48 finestreMancanti, provata in tabella-completa.mjs)
      finestreMancanti() { return this.esiti.filter((e) => e.kind === "valori" && !e.storico); } });
    const prima = pannello();
    const letto = await prima.caricaValori();
    check(letto === true && serveLab("E10", "F-REFERTATO", true, false, NOW + 60e3) === false, "laboratorio finito, senza portale: la lettura «riesce» (niente da leggere) e la firma si scrive");
    const torno = pannello();
    check(serveLab("E10", "F-REFERTATO", true, false, NOW + 30 * 60e3) === false && richieste === 0, "esco e torno (anche 30 minuti dopo): niente da rileggere, nessuna richiesta al gestionale");
    torno.esiti.push({ kind: "valori", id: "R1" });
    await torno.caricaValori();
    check(richieste === 1, "con una finestra Risultati aperta (a metà) si legge davvero");
  }

  // il pannello in una scheda nuova: la scheda clinica gli si attribuisce col codice fiscale segnato dall'episodio
  const P49 = leggi("ps-app/src/core/49-panel-dafare.js");
  const cfNoto = taglia(P49, "    cfNoto() {", "    chiavePaz() {");
  const pan = (cfQui, pk) => new Function("tuttiPazienti", `return ({ ${cfNoto} });`)(() => [{ ep: "E7", pk }, { ep: "E8", pk: "cf:ALTRO" }]);
  const a = Object.assign(pan("", "cf:IMPRONTA"), { episodeId: "E7", cfEpisodio: () => "" });
  const b = Object.assign(pan("", "nome:ROSSI MARIO"), { episodeId: "E7", cfEpisodio: () => "" });
  const c2 = Object.assign(pan("", "cf:IMPRONTA"), { episodeId: "E7", cfEpisodio: () => "QUI" });
  check(a.cfNoto() === "IMPRONTA", "scheda nuova, nessun prelievo letto qui: il codice fiscale che l'episodio ha già segnato");
  check(b.cfNoto() === "" && c2.cfNoto() === "QUI", "mai per nome; quello letto in questa scheda prima di tutto");
  const SR = leggi("ps-app/src/core/14-storico-risultati.js");
  const sceglie = new Function(taglia(SR, "  function scegliScheda(", "  function combaciaNome(") + taglia(SR, "  function combaciaNome(", "\n  }\n") + "\n  }\n"
    + "const normNome = (s) => String(s || '').toUpperCase().replace(/\\s+/g, ' ').trim(); const nomiCompatibili = () => true;\nreturn scegliScheda;")();
  const indice = [{ chiave: "cf:IMPRONTA", cf: "IMPRONTA", ep: "", paziente: { cognome: "ROSSI", nome: "MARIO" } }];
  check(sceglie(indice, "", "ROSSI MARIO", "E7") === null, "(prima: senza il codice fiscale, la scheda dei prelievi letti in un'altra scheda non gli si attribuiva)");
  check(sceglie(indice, a.cfNoto(), "ROSSI MARIO", "E7")?.chiave === "cf:IMPRONTA", "ora: la sua scheda, i valori subito");
  check(/const mio = this\.cfNoto\(\);\n\s*const scelta = scegliScheda\(indice, mio, titolo, this\.episodeId\);/.test(leggi("ps-app/src/core/48-panel-esiti.js")), "schedaMia usa cfNoto");
}

// ---------------------------------------------------------------- C7
console.log("\nC7 · dal telefono: prima la copia del PC, poi il controllo");
{
  const PS = leggi("ps-app/extension/ponte-sw.js");
  const blocco = taglia(PS, "const PONTE_ESITI_RIUSO = ", "// I PDF dei referti salvati sul PC");
  const crea = (o) => {
    const log = [], eventi = [], conLista = [];
    let ora = 1_800_000_000_000;
    const F = new Function("ponteSuScheda", "ponteConLista", "ponteOffriPdf", "ponteInvia", "ponteOccupato", "ponteNota", "ponteScriviStato", "ponteOra", "corto", "ponteEpDi", "PONTE_OCCUPATO",
      blocco + "\nreturn { ponteEsitiDomanda, ponteEsitiInControllo };")(
      async (cmd, a) => { log.push(a.copia ? "copia" : "pagina"); return a.copia ? o.copia() : o.pagina(); },
      async (d, a, fai) => { conLista.push(d.auto ? "auto" : "tocco"); return fai(a); }, async (s, r) => r, async (s, x) => { eventi.push(x); }, async () => false, () => {}, async () => {},
      () => ora, (x) => String(x || ""), (r, ep) => ep, "occupato");
    return { F, log, eventi, conLista, avanti: (ms) => { ora += ms; } };
  };
  const copia = () => ({ ok: true, dati: { ep: "E7", tabella: { x: 1 }, letto: 5, referti: [], copia: 5 } });
  const pagina = () => ({ ok: true, dati: { ep: "E7", tabella: { x: 2 }, letto: 6, referti: [] } });
  let t = crea({ copia, pagina });
  const r = await t.F.ponteEsitiDomanda({}, { cmd: "esiti", ep: "E7" }, { ep: "E7", copia: true });
  check(r.ok && r.dati.copia === 5 && t.log.join() === "copia", "con una copia sul PC: la risposta parte prima di qualunque richiesta al gestionale, segnata come copia con la sua ora");
  await new Promise((ok) => setTimeout(ok, 5));
  await Promise.all([...t.F.ponteEsitiInControllo.values()]);
  check(t.log.join() === "copia,pagina" && t.eventi.length === 1 && t.eventi[0].esito === "fatto" && t.eventi[0].dati.tabella.x === 2 && t.eventi[0].dati.controllato > 0,
    "…poi, dietro, il controllo: gli esiti controllati vanno al telefono (sostituiscono la copia)");
  t.avanti(30e3);
  const r2 = await t.F.ponteEsitiDomanda({}, { cmd: "esiti", ep: "E7" }, { ep: "E7", copia: true });
  check(t.log.length === 2 && r2.dati.tabella.x === 2 && r2.dati.controllato > 0 && !r2.dati.copia, "una seconda domanda entro 60 secondi: nessuna nuova richiesta, il controllo di prima");
  t.avanti(31e3);
  await t.F.ponteEsitiDomanda({}, { cmd: "esiti", ep: "E7" }, { ep: "E7", copia: true });
  check(t.log.slice(2).join() === "copia", "dopo un minuto: di nuovo la copia, e di nuovo il controllo");
  t = crea({ copia: () => ({ ok: false, senzaCopia: true }), pagina });
  const r3 = await t.F.ponteEsitiDomanda({}, { cmd: "esiti", ep: "E7" }, { ep: "E7", copia: true });
  check(r3.ok && !r3.dati.copia && t.log.join() === "copia,pagina" && !t.eventi.length, "niente di salvato: la strada di sempre (la pagina, poi la risposta)");
  t = crea({ copia, pagina: () => ({ ok: false, errore: "Gestionale da riaprire", sessione: true }) });
  await t.F.ponteEsitiDomanda({}, { cmd: "esiti", ep: "E7" }, { ep: "E7", copia: true });
  await new Promise((ok) => setTimeout(ok, 5));
  await Promise.all([...t.F.ponteEsitiInControllo.values()]);
  check(t.eventi[0] && t.eventi[0].esito === "fallito", "il controllo non riesce: «fallito» (la copia resta, con la sua ora)");
  t = crea({ copia, pagina: () => ({ ok: false, errore: "altro episodio", via: true }) });
  await t.F.ponteEsitiDomanda({}, { cmd: "esiti", ep: "E7" }, { ep: "E7", copia: true });
  await new Promise((ok) => setTimeout(ok, 5));
  await Promise.all([...t.F.ponteEsitiInControllo.values()]);
  check(t.eventi[0] && t.eventi[0].esito === "via", "un altro episodio, o non c'è più: «via»");
  // LA CAUSA (ext-area-tel, NERO PIO): chi il PC conosce solo dalla smart, chiesto da sé (la sessione ripartita),
  // e subito dopo il tocco del medico. La risposta da sé («solo dalla lista smart») non si tiene: il tocco arriva a
  // ponteConLista, che apre dietro la lista dell'area (e lì la guardia dell'«Errore grave»). Prima il tocco, entro un
  // minuto, riceveva la risposta di prima e la lista non si leggeva mai.
  {
    const soloSmart = () => ({ ok: true, dati: { ep: "sm1", mai: true, smart: { qui: true }, referti: [] } });
    t = crea({ copia: () => ({ ok: false, senzaCopia: true }), pagina: soloSmart });
    await t.F.ponteEsitiDomanda({}, { cmd: "esiti", ep: "sm1", auto: true }, { ep: "sm1", copia: true });
    t.avanti(4e3);
    const r4 = await t.F.ponteEsitiDomanda({}, { cmd: "esiti", ep: "sm1" }, { ep: "sm1", copia: true });
    check(t.conLista.join() === "auto,tocco" && r4.dati.smart && r4.dati.smart.qui,
      `solo dalla smart: chiesto da sé, poi il tocco entro un minuto — il tocco passa da ponteConLista (la lista dell'area), non riusa la risposta di prima (${t.conLista.join()})`);
  }

  // il telefono: una copia dice sempre che lo è; il controllo la sostituisce o la toglie
  const APP = leggi("public/ponte/app.js");
  const S = { scarto: 0, controllo: new Map(), esiti: new Map(), copie: new Map(), vista: { ep: "" } };
  const hhmm = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const letture = [];
  const T = new Function("S", "hhmm", "esc", "render", "avviso", "esitiArrivati", "leggiDaSolo", "setTimeout", "clearTimeout",
    taglia(APP, "  const CONTROLLO_MAX = ", "  // Gli esiti arrivati dal PC: con la riga") + taglia(APP, "  function statoCopiaHtml(", "  // La copia, finché il PC non risponde")
    + "\nreturn { controlloAtteso, esitiControllati, statoCopiaHtml };")(S, hhmm, (x) => String(x), () => {}, () => {}, (ep, e) => S.esiti.set(ep, e), (ep) => letture.push(ep), () => 0, () => {});
  const ts = Date.UTC(2026, 10, 29, 10, 5);
  S.esiti.set("E7", { copia: ts, tabella: {} });
  T.controlloAtteso("E7", false);
  check(T.statoCopiaHtml("E7", S.esiti.get("E7")).includes(`Copia delle ${hhmm(ts)} · controllo sul PC…`), "telefono: «Copia delle HH:MM · controllo sul PC…»");
  T.esitiControllati({ evento: "esiti", ep: "E7", esito: "fallito" });
  check(/Copia delle \d\d:\d\d · non ho potuto controllare <button[^>]*data-a="esitiRiprova">Riprova/.test(T.statoCopiaHtml("E7", S.esiti.get("E7"))), "controllo fallito: «non ho potuto controllare · Riprova»");
  T.esitiControllati({ evento: "esiti", ep: "E7", esito: "fatto", dati: { tabella: { nuova: 1 }, controllato: ts + 60e3, leggi: "nuovi" } });
  const e = S.esiti.get("E7");
  check(e.tabella.nuova === 1 && !e.copia && T.statoCopiaHtml("E7", e).includes(`Aggiornato alle ${hhmm(ts + 60e3)}`) && letture.join() === "E7",
    "controllo riuscito: gli esiti nuovi PRENDONO IL POSTO della copia, «Aggiornato alle HH:MM», e se c'è da leggere si legge");
  S.esiti.set("E7", { copia: ts }); S.copie.set("E7", {});
  T.esitiControllati({ evento: "esiti", ep: "E7", esito: "via" });
  check(!S.esiti.has("E7") && !S.copie.has("E7"), "«via»: la copia sparisce subito");
  check(/chiedi\("esiti", \{ ep, copia: true \}/.test(APP) && /if \(d\.evento === "esiti"\) return esitiControllati\(d\);/.test(APP), "il telefono chiede la copia e ascolta il controllo");
}

console.log(`\nesiti-copia: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
