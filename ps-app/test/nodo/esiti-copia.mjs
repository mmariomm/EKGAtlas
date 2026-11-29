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
  check(/firmaLab\(document, location\.href\)[\s\S]*await this\.leggiValori\(opts\)[\s\S]*if \(letto\)[\s\S]*labLetto\(ep, firma\)/.test(cv), "caricaValori (↻ Rileggi compreso): la firma di PRIMA della lettura, scritta solo se la lettura è riuscita");
  check(/this\.epDiQuesta\(\) === ep\) labLetto/.test(cv), "…e solo se il pannello è ancora su quel paziente");
  const P48 = leggi("ps-app/src/core/48-panel-esiti.js");
  check(/Letti alle \$\{hhmm\(lettiAlle\)\}/.test(P48) && /lettiAlle > 3600e3 \? " amb"/.test(P48), "pannello: «Letti alle HH:MM» sulla tabella, ambra dopo un'ora");
  check(/!legge && !\(au && !au\.labFatto\)\s*\n?\s*&& labNuovoInPagina\(/.test(P48) && /Nuovi risultati nella pagina, non ancora letti · \$\{rilegge\}Rileggi/.test(P48), "pannello: «Nuovi risultati nella pagina, non ancora letti · ↻ Rileggi» quando non si sta leggendo");
  const P75 = leggi("ps-app/src/core/75-ponte.js");
  check(/const daLeggere = !!pagina && labNuovoInPagina\(pagina\.lab, pagina\.firma,/.test(P75) && /daLeggere \? \{ daLeggere: true \}/.test(P75), "telefono: gli esiti portano `daLeggere` con la stessa regola");
  check(/!legge && e\.daLeggere \? `<small class="amb daleggere">Nuovi risultati nella pagina, non ancora letti · ↻ Rileggi/.test(leggi("public/ponte/app.js")), "telefono: la stessa riga, in ambra");
}

console.log(`\nesiti-copia: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
