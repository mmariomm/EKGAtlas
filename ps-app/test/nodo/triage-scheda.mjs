#!/usr/bin/env node
/*
 * La scheda «Triage» del telefono (public/ponte/app.js): chi aspetta non sta più in fondo alla Lista,
 * ma in una scheda del commutatore «Lista · Mappa · Triage» (Da fare sta nella testata), con il numero se è fresco.
 * Senza browser: le funzioni VERE (triageHtml, accBtn, accEsito, commutatore, vistaLista) lette da app.js
 * e fatte girare con uno stato inventato. La vecchia triageHtml è tenuta qui sotto come fotografia: le
 * righe devono uscire uguali. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
const pezzo = (da, a) => { const i = APP.indexOf(da), j = APP.indexOf(a, i); if (i < 0 || j < i) throw new Error("non trovato: " + da); return APP.slice(i, j); };

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hhmm = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const durata = (min) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}` : `${min}′`);
const TRIAGE = { ROSSO: "rosso", ARANCIONE: "arancione", AZZURRO: "azzurro", VERDE: "verde", BIANCO: "bianco" };

const NOW = Date.UTC(2026, 10, 29, 12, 0, 0);
const S = { triage: null, scarto: 0, acc: new Map(), accArma: null, occupato: new Set(), modo: "lista", mappa: null, pazienti: [], avviso: null, precAperti: false,
  tri: { stato: "", inizio: 0, perche: "" } };   // (il Triage letto dal PC a richiesta: triageLeggi — la sua prova è triage-telefono.mjs)
const stub = { pronto: () => true, stampaHtml: () => "", codaDi: () => "", nPin: () => 0, barraOrdini: () => "", dafareHtml: () => "DAFARE", triTitolo: () => "", triParola: () => "", rigaPaz: (p) => `<paz ${p.ep}>`, mappaHtml: () => "", postoSuMappa: () => null, mappaScelta: () => null };
const nomi = Object.keys(stub);

// ---- il codice nuovo: triageHtml & co. (da TRIAGE_ORDINE ad accPazHtml), commutatore, vistaLista
const sorgente = pezzo("  const TRIAGE_ORDINE", "  const accPazHtml") + "\n" + pezzo("  function commutatore()", "  // il cognome (il «breve»") + "\n" + pezzo("  function vistaLista()", "  function tabellaHtml");
const nuovo = new Function("S", "esc", "hhmm", "durata", "TRIAGE", ...nomi, "Date", sorgente + "\nreturn { triageHtml, commutatore, vistaLista, modoVivo, nTriage };");
const dataNow = class extends Date { static now() { return NOW; } };
const N = nuovo(S, esc, hhmm, durata, TRIAGE, ...nomi.map((k) => stub[k]), dataNow);

// ---- la fotografia della triageHtml di prima (b96f74b), con le stesse accBtn/accEsito
const ACC = pezzo("  function accBtn(", "  const accPazHtml");
const VECCHIA = `
  const TRIAGE_ORDINE = ["ROSSO", "ARANCIONE", "AZZURRO", "VERDE", "BIANCO"];
  function triageHtml() {
    const t = S.triage, ora = Date.now() + (S.scarto || 0);
    if (!t || !Array.isArray(t.righe) || !t.righe.length || !(t.ts > 0) || ora - t.ts > 30 * 60e3) return "";
    const prio = (r) => { const i = TRIAGE_ORDINE.indexOf(r.triage); return i < 0 ? TRIAGE_ORDINE.length : i; };
    const att = (r) => (r.arrivo > 0 ? Math.max(0, Math.round((ora - r.arrivo) / 60e3)) : null);
    const testo = (m) => (m == null ? "" : durata(m));
    const righe = [...t.righe].sort((a, b) => prio(a) - prio(b) || (att(b) ?? -1) - (att(a) ?? -1)).map((r) =>
      \`<div class="paz trg t-\${TRIAGE[r.triage] || "nessuno"}\${r.k && S.accArma && S.accArma.id === r.k ? " armata" : ""}"><span class="tr"></span><span class="cor"><span class="r1"><span class="nome">\${esc(r.nome || r.breve)}</span>\${
        Number.isInteger(r.eta) ? \`<span class="eta">\${r.eta} anni</span>\` : ""}\${att(r) != null ? \`<span class="att">\${testo(att(r))}</span>\` : ""}\${
        r.area ? \`<span class="ar">\${esc(r.area)}</span>\` : ""}</span>\${r.k ? accEsito(r.k) : ""}</span>\${r.k ? accBtn(r.k, r.breve || r.nome, "Accetta") : ""}</div>\`).join("");
    return \`<div class="lbl">Triage <span class="ora">· alle \${hhmm(t.ts - (S.scarto || 0))}</span></div><div class="carta">\${righe}</div>\`;
  }`;
const vecchia = new Function("S", "esc", "hhmm", "durata", "TRIAGE", "Date", ACC + VECCHIA + "\nreturn triageHtml;")(S, esc, hhmm, durata, TRIAGE, dataNow);

const riga = (o) => ({ nome: "ROSSI MARIO", breve: "ROSSI M.", eta: 70, area: "Sala attesa", ...o });
const fresco = (righe, extra) => ({ ts: NOW - 5 * 60e3, righe, ...extra });
const righe5 = [
  riga({ k: "a", nome: "VERDI ANNA", breve: "VERDI A.", triage: "VERDE", arrivo: NOW - 90 * 60e3 }),
  riga({ k: "b", nome: "BIANCHI LUCA", breve: "BIANCHI L.", triage: "ROSSO", arrivo: NOW - 5 * 60e3 }),
  riga({ k: "c", nome: "NERI PAOLA", breve: "NERI P.", triage: "VERDE", arrivo: NOW - 130 * 60e3 }),
  riga({ k: "d", nome: "GIALLI <b>", breve: "GIALLI", triage: "ARANCIONE", arrivo: NOW - 20 * 60e3, eta: null }),
  riga({ k: "", nome: "SENZA CHIAVE", breve: "SENZA", triage: "AZZURRO", area: "" }),
];
const imposta = (t, extra = {}) => { S.tri = { stato: extra.tri || "", inizio: NOW, perche: "" }; S.triage = t; S.occupato = new Set(extra.occ || []); S.acc = new Map(); S.accArma = extra.arma || null; S.modo = extra.modo || "lista"; S.scarto = 0; S.pazienti = [{ ep: "p1" }]; };
// (la triageHtml nuova: «aggiornato alle HH:MM» e «Aggiorna» sotto l'elenco — le righe, uguali a prima)
const righeDi = (h) => h.replace(/<button class="grande quiet triagg" data-a="triageLeggi" >Aggiorna<\/button>$/, "").replace("· aggiornato alle", "· alle");
const senzaNumero = (h) => /data-m="triage"[^>]*>Triage</.test(h) && !/Triage \d/.test(h);

console.log("\nscheda Triage: il commutatore");
imposta(fresco(righe5));
check(/data-m="triage"[^>]*>Triage 5</.test(N.commutatore()), "righe fresche: «Triage 5»");
check(/Lista[\s\S]*Triage/.test(N.commutatore()) && !/Da fare|dafare/.test(N.commutatore()), "le altre schede restano, Triage per ultima (e «Da fare» non è più una scheda: sta nella testata)");
imposta(fresco([])); check(senzaNumero(N.commutatore()), "fresco ma vuoto: «Triage» senza numero");
imposta({ ts: NOW - 31 * 60e3, righe: righe5 }); check(senzaNumero(N.commutatore()), "vecchio: «Triage» senza numero");
imposta({ ts: 0, righe: [] }); check(senzaNumero(N.commutatore()), "mai letto: «Triage» senza numero");
imposta(null); check(!N.commutatore().includes("triage"), "PC vecchio (S.triage null): nessuna scheda");

console.log("\nscheda Triage: le quattro situazioni");
const letto = hhmm(NOW - 5 * 60e3);
imposta(fresco(righe5), { modo: "triage" });
let o = N.vistaLista();
check(o.includes(`aggiornato alle ${letto}`), "righe: «aggiornato alle HH:MM» di quando è stato letto");
check(/data-a="triageLeggi" >Aggiorna</.test(o), "righe: «Aggiorna» resta (una lettura nuova)");
check(o.includes("VERDI ANNA") && o.includes(">Accetta<"), "righe: i nomi e «Accetta»");
check(o.includes("GIALLI &lt;b&gt;"), "righe: i nomi passano da esc");
imposta(fresco([]), { modo: "triage" });
check(N.vistaLista().includes(`Nessuno al triage · aggiornato alle ${letto}`), "nessuno: «Nessuno al triage · aggiornato alle HH:MM»");
imposta({ ts: NOW - 45 * 60e3, righe: righe5 }, { modo: "triage" });
o = N.vistaLista();
check(o.includes(`Elenco del triage non aggiornato (letto alle ${hhmm(NOW - 45 * 60e3)})`), "vecchio: «Elenco del triage non aggiornato (letto alle HH:MM)»");
check(!o.includes("VERDI ANNA") && !o.includes("Accetta") && !o.includes('data-a="accetta"'), "vecchio: le righe vecchie NON si mostrano, e nessun «Accetta»");
check(/data-a="triageLeggi" >Aggiorna</.test(o), "vecchio: bottone «Aggiorna» (il PC legge il triage)");
imposta({ ts: NOW - 45 * 60e3, righe: righe5 }, { modo: "triage", tri: "leggo" });
check(/data-a="triageLeggi" disabled>Aggiorno…</.test(N.vistaLista()) && N.vistaLista().includes("Il PC sta aprendo il triage…"), "mentre il PC legge: «Il PC sta aprendo il triage…» e «Aggiorno…» (spento)");
imposta({ ts: NOW - 45 * 60e3, righe: righe5, rilegge: true }, { modo: "triage" });
check(N.vistaLista().includes("Il PC sta rileggendo la lista: un momento…"), "vecchio col PC che rilegge: «Il PC sta rileggendo la lista: un momento…»");
imposta({ ts: 0, righe: [] }, { modo: "triage" });
o = N.vistaLista();
check(o.includes("Il PC non ha ancora letto il triage") && />Aggiorna</.test(o), "mai letto: «Il PC non ha ancora letto il triage» + «Aggiorna»");
imposta({ ts: 0, righe: [], rilegge: true }, { modo: "triage" });
check(N.vistaLista().includes("sta rileggendo"), "mai letto col PC che rilegge: lo dice");
// il PC che non ha mai visto la lista smart: non può rileggerla, e il telefono dice cosa fare
imposta({ ts: 0, righe: [], senzaLink: true }, { modo: "triage" });
check(N.vistaLista().includes("Sul PC apri una volta la lista dei pazienti nel gestionale: poi da qui si aggiorna da sola quando lo chiedi") && N.vistaLista().includes("Il PC non ha ancora letto il triage"), "mai letto e il PC senza link: dice di aprire una volta la lista del triage sul PC");
imposta({ ts: 0, righe: [] }, { modo: "triage" });
check(!N.vistaLista().includes("lista smart"), "mai letto, ma la lista smart il PC la conosce: nessun consiglio in più");
imposta({ ts: NOW - 2 * 60e3, righe: [{ nome: "PROVA UNO", triage: "VERDE" }], senzaLink: true }, { modo: "triage" });
check(!N.vistaLista().includes("lista smart"), "elenco fresco: nessun consiglio, anche col segno");

console.log("\nscheda Triage: le righe, uguali a prima");
imposta(fresco(righe5));
check(righeDi(N.triageHtml()) === vecchia() && N.triageHtml() !== "", "righe miste: stesso ordine e stessa «Accetta» della triageHtml di prima");
imposta(fresco([righe5[1]]));
check(righeDi(N.triageHtml()) === vecchia() && N.triageHtml() !== "", "una riga: identica");
imposta({ ts: NOW + 90e3 - 5 * 60e3, righe: righe5 }); S.scarto = 90e3;
check(righeDi(N.triageHtml()) === vecchia() && N.triageHtml().includes(`alle ${letto}`), "con lo scarto d'orologio col PC: identica");
imposta(fresco(righe5), { arma: { id: "b", ts: NOW } });
S.acc.set("c", { esito: { tono: "err", testo: "Non accettato: occupato" } }); S.acc.set("d", { stato: "corso" });
const h = N.triageHtml();
check(righeDi(h) === vecchia() && h.includes("armata") && h.includes("Tocca di nuovo") && h.includes("Accetto…") && h.includes("Non accettato"), "una riga armata, una in corso, un esito: identica (i due tocchi restano)");
const ord = [...h.matchAll(/<span class="nome">([^<]*)</g)].map((m) => m[1]);
check(ord.join("|") === "BIANCHI LUCA|GIALLI &lt;b&gt;|SENZA CHIAVE|NERI PAOLA|VERDI ANNA", "ordine: più urgente prima, poi chi aspetta da più tempo");

console.log("\nLista: né la sezione in fondo, né a vuoto");
imposta(fresco(righe5));
let l = N.vistaLista();
check(!l.includes("Triage <span") && !l.includes('data-a="accetta"') && !l.includes("VERDI ANNA"), "la Lista non ha più la sezione (né «Accetta»)");
check(l.includes("Al triage: 5 in attesa ›") && l.includes('data-a="modo" data-m="triage"'), "fresco e con gente: «Al triage: 5 in attesa ›» che apre la scheda");
check(l.indexOf("Al triage") < l.indexOf("<paz p1>"), "…sopra la lista");
imposta(fresco([])); check(!N.vistaLista().includes("Al triage"), "nessuno in attesa: niente riga");
imposta({ ts: NOW - 40 * 60e3, righe: righe5 }); check(!N.vistaLista().includes("Al triage"), "vecchio: niente riga");
imposta(null); check(!N.vistaLista().includes("Al triage"), "PC vecchio: niente riga");
imposta(fresco(righe5)); S.pazienti = [];
l = N.vistaLista();
check(!l.includes("VERDI ANNA") && l.includes("Nessun paziente nell'elenco del PC"), "senza pazienti: nemmeno lì la sezione");

console.log("\nmodo salvato «triage»");
imposta(null, { modo: "triage" });
check(N.modoVivo() === "lista" && !N.vistaLista().includes("Nessuno al triage") && N.vistaLista().includes("<paz p1>"), "PC vecchio: si disegna la Lista");
check(S.modo === "triage", "…senza buttare via il salvato (un errore di rete non lo cancella)");
imposta(fresco(righe5), { modo: "triage" });
check(N.modoVivo() === "triage", "PC che lo conosce: resta «triage»");
check(/m === "mappa" \|\| m === "triage"\) S\.modo = m/.test(APP) && !/m === "dafare"/.test(APP), "all'avvio il modo «triage» si legge dal salvato (un «dafare» di prima no: si torna alla Lista)");
check(/b\.dataset\.m === "triage" && S\.triage \? "triage"/.test(APP), "il tocco sulla scheda: «triage» solo se il PC lo sa");
check(/if \(modoVivo\(\) === "triage" && prima !== "triage"\) triageEntra\(\);/.test(APP), "scheda aperta (entrandoci): triageEntra — il PC legge il triage se l'elenco ha più di 5 minuti (triage-telefono.mjs)");

console.log(`\ntriage-scheda: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
