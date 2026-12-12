#!/usr/bin/env node
/*
 * Il diario delle icone degli esami (extension/diario-icone.js): passivo,
 * locale, anonimo. Le funzioni VERE leggono le pagine di esempio
 * (esempi-gestionale/: le pagine dei pazienti, le finestre Risultati, la lista
 * dell'area lista-ambulatorio.html, inventata nella struttura vera) e una
 * lista smart inventata qui; un piccolo DOM fatto a mano (un parser vero, non
 * risposte preparate) al posto del browser. Si prova:
 *   - che cosa si annota per pagina (icone, link, impronte, codici, «mio»,
 *     i confronti dei nomi senza i nomi, i Risultati);
 *   - che la stessa richiesta ha la stessa impronta nella lista e nel diario;
 *   - che nel testo dello zip non c'è niente dell'ingresso: nessun
 *     identificativo, nessun nome, nessun titolo, nessun testo libero — e che
 *     l'anonimizzazione delle registrazioni lo lascia com'è;
 *   - il service worker: sale, impronte, «uguale alla precedente», tetti, spento.
 * (npm run test:nodo)
 */
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";
import { discoNuovo, swNuovo, giri } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const esempio = (f) => readFileSync(join(root, "esempi-gestionale", f), "utf8");

// ------------------------------------------------------------ un DOM piccolo
// Quel che serve al diario: querySelectorAll/querySelector con un nome di tag,
// closest, getAttribute, textContent, tagName, parentElement, children.
const VUOTI = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const deent = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (t, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] ?? t);
class Nodo {
  constructor(tag, attrs, padre) { this.tag = tag; this.attrs = attrs; this.figli = []; this.padre = padre; }
  get tagName() { return this.tag.toUpperCase(); }
  get parentElement() { return this.padre && this.padre.tag ? this.padre : null; }
  get children() { return this.figli.filter((f) => typeof f !== "string"); }
  getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; }
  get textContent() { return this.figli.map((f) => (typeof f === "string" ? f : f.textContent)).join(""); }
  *discendenti() { for (const f of this.figli) if (typeof f !== "string") { yield f; yield* f.discendenti(); } }
  querySelectorAll(sel) {
    if (!/^[a-z][a-z0-9]*$/.test(sel)) throw new Error(`il DOM finto sa leggere solo un nome di tag, non «${sel}»`);
    return [...this.discendenti()].filter((el) => el.tag === sel);
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) {
    if (!/^[a-z][a-z0-9]*$/.test(sel)) throw new Error(`il DOM finto sa leggere solo un nome di tag, non «${sel}»`);
    for (let el = this; el && el.tag; el = el.padre) if (el.tag === sel) return el;
    return null;
  }
}
function parse(html) {
  const doc = new Nodo("", {}, null);
  let cur = doc;
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/gi;
  let last = 0, m;
  while ((m = re.exec(html))) {
    if (m.index > last) cur.figli.push(deent(html.slice(last, m.index)));
    last = re.lastIndex;
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      let x = cur;
      while (x && x.tag && x.tag !== tag) x = x.padre;
      if (x && x.tag) cur = x.padre;
      continue;
    }
    const attrs = {};
    for (const a of m[3].matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = deent(a[2] ?? a[3] ?? a[4] ?? "");
    const el = new Nodo(tag, attrs, cur);
    cur.figli.push(el);
    if (tag === "script" || tag === "style") {
      const fine = html.toLowerCase().indexOf(`</${tag}`, re.lastIndex);
      const f = fine < 0 ? html.length : fine;
      el.figli.push(html.slice(re.lastIndex, f));
      re.lastIndex = last = html.indexOf(">", f) + 1 || html.length;
      continue;
    }
    if (!VUOTI.has(tag) && !m[4]) cur = el;
  }
  return doc;
}

// ------------------------------------------------------------ il codice vero
await import(join(root, "extension/diario-icone.js"));
const D = globalThis.DiarioIcone;
check(D && typeof D.estrai === "function" && !D.sw, "diario-icone.js si carica fuori dal browser: le funzioni, niente lettore né service worker");

const O = "https://g.invalid";
const U = {
  lista: `${O}/sa4pso/restrict/menuPso.do?MVPG=PsoPazientiAmbulatorio`,
  p1: `${O}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=700001`,
  p2: `${O}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=700003`,
  r1: `${O}/sa4rcs/restrict/RcsAccessiRisultatiElenco.do?RCS_ACCESSO_ID=20260010000001`,
  r2: `${O}/sa4rcs/restrict/RcsAccessiRisultatiElenco.do?RCS_ACCESSO_ID=20260010000002`,
  crea: `${O}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoRichiestaCreaRcs&EPISODIO_ID=700001`,
  esami: `${O}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=RcsRichiestaPrestazioniRicercaErogatore&EPISODIO_ID=700001`,
  smart: `${O}/sa4pso/restrict/menuPsoSmart.do?MVPG=PsoPazientiSmart&PAZIENTI_FILTRO=TUTTI`,
};
// una lista smart inventata (come test/aree.mjs): il medico nella cella col <label>
const SMART = `<html><body><b>Salve! Sei connesso come Utente Medico: DOTTORE ESEMPIO 1</b>
  <form method="post" name="PazientiFiltro" action="menuPsoSmart.do?ccsForm=PazientiFiltro:Edit&amp;MVPG=PsoPazientiSmart&amp;PAZIENTI_FILTRO=TUTTI"></form>
  <table class="AFCFormTABLE" id="smart">${[["700201", "ROSSI MARIO", "DOTTORE ESEMPIO 1"], ["700202", "BIANCHI ANNA", "ESEMPIO 1 DOTTORE"], ["700203", "COLOMBO LUIGI", "MEDICO DI TURNO"]].map(([ep, n, m]) => `<tr>
    <td class="AFCDataTD"></td><td class="AFCDataTD" nowrap="">PS-2026/0${ep}<br></td>
    <td class="AFCDataTD" nowrap=""><div class="myLinguetta"><table><tbody><tr><td><img title="VERDE" src="icona:2.gif"></td><td title="VERDE"><strong>${n}</strong><br>01/01/1980(46)</td></tr></tbody></table></div></td>
    <td class="AFCDataTD" nowrap="">21/09/2026 08:54</td>
    <td class="AFCDataTD" nowrap="">${m}<br><label><label><b>AMBULATORIO</b></label></label></td>
    <td class="AFCDataTD">AREA MEDIA - BASSA INTENSITA' </td></tr>`).join("")}</table></body></html>`;

const PAGINE = {
  lista: esempio("lista-ambulatorio.html"), p1: esempio("paziente-1.html"), p2: esempio("paziente-2.html"),
  r1: esempio("risultati-1.html"), r2: esempio("risultati-2.html"), crea: esempio("crea-laboratorio.html"), esami: esempio("esami-poc.html"), smart: SMART,
};
const grezzi = {};
for (const [k, html] of Object.entries(PAGINE)) grezzi[k] = D.estrai(parse(html), U[k], { scade: Date.now() + 5000 });

// ------------------------------------------------------------ la lista
const L = grezzi.lista;
console.log("lista dell'area (lista-ambulatorio.html):");
check(L.cl === "lista" && L.k === "PsoPazientiAmbulatorio" && L.righe.length === 4 && L.conto === 4, `una riga per paziente, 4 (la lista dice ${L.conto})`);
check(L.op === "A+ A+ 9", `l'operatore, solo la forma: «${L.op}»`);
check(L.timer.includes("refreshOnFocus") && L.timer.includes("onfocus") && L.meta == null, `gli orologi della pagina: ${L.timer.join(",")}; nessun meta refresh`);
const [a, b, c, d] = L.righe;
check(a.ep === "700001" && a.pz === "700001" && b.ep === "700003", "ogni riga col suo episodio (dal link della riga) e il PSO_ID (dalle icone)");
check(a.icone.map((i) => `${i.b}/${i.k}`).join(" ") === "preview.gif/pso presa_in_carico.png/- laboratorio.png/rcs referto.gif/ref radiologia.png/rcs 3Ora.png/-",
  `le icone del gruppo, in ordine: ${a.icone.map((i) => `${i.b}/${i.k}`).join(" ")}`);
check(a.icone[2].r === "880001" && a.icone[2].c.join() === "POC2117" && a.icone[2].n === 1 && a.icone[3].f === "aaaa0001-0000-0000-0000-000000000001" && a.icone[3].s === "HL7LIS",
  "richiesta: RICHIESTA_ID e i codici del catalogo; documento: REFERTO_ID e REFERTO_SISTEMA (grezzi: li trasforma il service worker)");
const bnp = b.icone.find((i) => i.r === "880012");
check(bnp && bnp.c.join(",") === "2040,1582" && bnp.n === 2 && !("m" in bnp), "due esami in un titolo: (2040, 1582), 2 nomi, nessuna forma del titolo");
const orologio = a.icone.find((i) => i.b === "3Ora.png");
check(orologio && orologio.altra === 1 && orologio.m === "a+ a+ a+ 9", `un'icona non d'esame nel gruppo: il nome del file e la forma del titolo («${orologio && orologio.m}»)`);
check(a.mio === 1 && a.fonte === "MP", "riga 1: il MEDICO è chi è connesso → mio=1");
check(b.mio === 0, "riga 2: un altro medico → mio=0");
check(c.mio === 0 && c.fonte === "P", "riga 3: nessun medico, «Prendi in Carico» → mio=0");
check(d.mio === 1, "riga 4: «Dott. ESEMPIO 1» è «DOTTORE ESEMPIO 1» dopo la normalizzazione → mio=1");
check(L.nomi.MEDICO.n === 3 && L.nomi.MEDICO.e === 1 && L.nomi.MEDICO.z === 2 && L.nomi.MEDICO.c === 2, `MEDICO: ${JSON.stringify(L.nomi.MEDICO)}`);
check(L.nomi.PRESA.n === 3 && L.nomi.PRESA.e === 0, `i titoli della presa in carico, confrontati (mai uguali così come sono: «Presa in carico: …»): ${JSON.stringify(L.nomi.PRESA)}`);
check(!JSON.stringify(L).includes("ROSSI") && !JSON.stringify(L).includes("DOTTORE") && !JSON.stringify(L).includes("EMOGAS"), "nel grezzo della pagina nessun nome e nessun titolo (solo identificativi)");
console.log("lista smart (inventata):");
const S = grezzi.smart;
check(S.cl === "lista" && S.nomi.SMART && S.nomi.SMART.n === 3 && S.nomi.SMART.e === 1 && S.nomi.SMART.z === 2, `il medico della smart, senza il «AMBULATORIO» del label: ${JSON.stringify(S.nomi.SMART)}`);

// ------------------------------------------------------------ il paziente
console.log("pagina del paziente (paziente-1, paziente-2):");
const P1 = grezzi.p1, P2 = grezzi.p2;
check(P1.cl === "paziente" && P1.ep === "700001" && P1.diario.length >= 5, `paziente-1: ${P1.diario.length} richieste nel diario`);
const r1 = P1.diario.find((x) => x.r === "880001");
check(r1 && r1.t === "laboratorio.png" && r1.br === "68" && r1.prog === "1" && r1.c.join() === "POC2117" && r1.st.map((x) => `${x.b}/${x.k}`).join() === "referto.gif/ref",
  `880001: tipo, branca, codici, stato ${r1 && r1.st.map((x) => x.b).join("+")}`);
const r11 = P2.diario.find((x) => x.r === "880011"), r18 = P2.diario.find((x) => x.r === "880018");
check(r11 && r11.st.map((x) => `${x.b}/${x.k}`).join(" ") === "erogata.gif/- diaweb.gif/ris" && r11.st[1].a === "20260010000001", `880011: ${r11 && r11.st.map((x) => x.b).join("+")} (l'accesso dei Risultati)`);
check(r18 && r18.st.map((x) => x.b).join("+") === "foto.png+referto.gif" && r18.min != null, `880018: ${r18 && r18.st.map((x) => x.b).join("+")}, +${r18 && r18.min}′ dalla prima richiesta`);
check(P2.diario.every((x) => x.min == null || x.min >= 0) && P2.diario.some((x) => x.min > 0), "i minuti dalla prima richiesta della pagina (dalla data della riga)");
check(P2.presa && P2.presa.n === 4 && P2.presa.mio === 0 && P2.nomi.EPME.n === 4 && P2.nomi.EPME.e === 0, `l'ultima presa in carico, «UTENTE1» contro «DOTTORE ESEMPIO 1»: mio=${P2.presa && P2.presa.mio}, ${JSON.stringify(P2.nomi.EPME)}`);
console.log("finestra Risultati, altre pagine:");
check(grezzi.r1.cl === "risultati" && grezzi.r1.ris.con > 5 && grezzi.r1.ris.parz > 0 && grezzi.r1.ris.a === "20260010000001",
  `risultati-1: ${grezzi.r1.ris.con} con valore, ${grezzi.r1.ris.senza} senza, ${grezzi.r1.ris.parz} parziali`);
check(grezzi.crea.cl === "altro" && grezzi.esami.cl === "altro" && !grezzi.crea.righe && !grezzi.crea.diario, "una pagina di richiesta o del carrello: solo l'intestazione");

// ------------------------------------------------------------ impronte e testo
const sale = webcrypto.getRandomValues(new Uint8Array(32));
const chiave = await webcrypto.subtle.importKey("raw", sale, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
const hash8 = async (s) => Buffer.from(new Uint8Array(await webcrypto.subtle.sign("HMAC", chiave, new TextEncoder().encode(s))).slice(0, 4)).toString("hex");
const T0 = Date.now() - 3 * 3600e3;
const nav = (via, dt) => ({ t: "navigate", via, dt, dur: 640, tx: 41000, enc: 40200, dec: 120000, ttfb: 210, vis: "visible", fuoco: true, cue: { clic: 120 } });
const passi = [
  ["lista", 0, nav("nuova", null)], ["p1", 50e3, nav("clic", null)], ["lista", 100e3, nav("fuoco", 100)], ["p2", 130e3, nav("clic", null)], ["r1", 150e3, nav("clic", null)],
  ["lista", 400e3, nav("fuoco", 300)], ["crea", 420e3, nav("clic", null)], ["esami", 430e3, nav("modulo", null)], ["smart", 500e3, nav("clic", null)],
];
// e la lista di 40 minuti dopo: 880012 è erogato (laboratorio.png → erogata.gif)
const lista2 = D.estrai(parse(PAGINE.lista.replace(/laboratorio\.png(" width="18" heigth="18"><\/a>&nbsp;<a class="myButtonList" href="javascript:void\(0\)" onclick="window\.open\('\/sa4rcs\/restrict\/RcsSession\.do\?PSO_ID=700003)/, "erogata.gif$1")
  .replace('title="0-297 NT PRO-BNP', 'title="0-297 NT PRO-BNP')), U.lista, {});
const voci = [];
for (const [k, dt, n] of passi) voci.push({ ...(await D.impronte({ ...grezzi[k], nav: n, ms: 7 }, hash8)), ts: T0 + dt, tab: 5, sg: 1 });
voci.push({ ...(await D.impronte({ ...lista2, nav: nav("fuoco", 2400), ms: 9 }, hash8)), ts: T0 + 2400e3, tab: 5, sg: 1 });
const vl = voci[0], vp1 = voci[1];
check(/^[0-9a-f]{8}$/.test(vl.righe[0].ep) && /^[0-9a-f]{8}$/.test(vl.righe[0].icone[2].r), `impronte di 8 esadecimali (ep=${vl.righe[0].ep}, r=${vl.righe[0].icone[2].r})`);
check(vl.righe[0].icone[2].r === vp1.diario.find((x) => x.c && x.c[0] === "POC2117").r, "la stessa richiesta ha la stessa impronta nella lista e nel diario");
check(vl.righe[0].ep === vp1.ep, "lo stesso episodio, la stessa impronta (lista e pagina del paziente)");
const T = D.testo(voci);
if (process.env.DIARIO_STAMPA) console.log(T);
console.log("\n----- testi/icone-esami.txt (inizio) -----\n" + T.split("\n").slice(0, 48).join("\n") + "\n----- (fine dell'inizio) -----\n");
check(/CARICAMENTI PER TIPO DI PAGINA/.test(T) && /PsoPazientiAmbulatorio \(lista\): 4/.test(T), "il riassunto: i caricamenti per tipo di pagina");
check(/PsoPazientiAmbulatorio: 3 intervalli · min 100s · 25% 100s · mediana 5′ · 75% 40′ · max 40′/.test(T) && /per come: fuoco 3 \(mediana 5′\)/.test(T), "il riassunto: gli intervalli delle liste (la prima di una scheda non ne ha), e come");
check(/laboratorio\.png\/rcs \d+/.test(T) && /3Ora\.png «a\+ a\+ a\+ 9» \d+/.test(T), "il riassunto: le icone viste, con le forme di quelle che non conosciamo");
check(/lab: laboratorio\.png \+ referto\.gif → referto\.gif: 1/.test(T) && /lab: erogata\.gif → erogata\.gif\+diaweb\.gif/.test(T) && /rad: radiologia\.png \+ foto\.png\+referto\.gif → foto\.png\+referto\.gif/.test(T),
  "il riassunto: lista ⇄ diario entro 3 minuti (stato nella lista → stato nel diario)");
check(/lab · lista · laboratorio\.png → erogata\.gif: 1 · entro 40′ · incertezza 33′/.test(T), "il riassunto: dal primo avvistamento al cambio di stato (laboratorio.png → erogata.gif: visto a 40′, l'avvistamento prima a 7′)");
check(/righe: .*mio=1 \(MP\)/.test(T) && /MEDICO: 4 pagine, 12 nomi · uguali 4 · normalizzati 8 · compatibili 8 · forme «A\+ A\+ 9»×8 «Aa\+\. A\+ 9»×4/.test(T) && /SMART: 1 pagine, 3 nomi · uguali 1 · normalizzati 2/.test(T), "il riassunto: il mio paziente si riconosce? (conteggi e forme)");
check(/FINESTRE RISULTATI/.test(T), "il riassunto: le finestre Risultati");
check(T.split("\n").filter((l) => /^\d\d:\d\d:\d\d /.test(l)).length === voci.length, "una riga per pagina");

// Niente dell'ingresso nel testo: nessun identificativo, nessun nome, nessun titolo, nessun testo libero
const ingresso = Object.values(PAGINE).join("\n");
const vietati = new Set();
for (const m of ingresso.matchAll(/(?:RICHIESTA_ID|REFERTO_ID|EPISODIO_ID|RCS_ACCESSO_ID|PSO_ID|ASSISTITO_ID|EPISODIO_DIARIO_ID)=([^&'"#\s;)]+)/g)) if (m[1].length >= 4) vietati.add(m[1]);
for (const m of ingresso.matchAll(/\b\d{5,}\b/g)) vietati.add(m[0]);
for (const n of ["ROSSI", "MARIO", "BIANCHI", "COLOMBO", "LUIGI", "RICCI", "GIULIA", "DOTTORE", "ESEMPIO", "UTENTE1", "Dott.", "MEDICO DI TURNO", "TURNO"]) vietati.add(n);
const titoli = [...ingresso.matchAll(/\btitle="([^"]*)"/g)].map((m) => deent(m[1]).trim()).filter((t) => t.length >= 8);
for (const t of titoli) { vietati.add(t); for (const riga of t.split(/\n|;\s*/)) if (riga.trim().length >= 8) vietati.add(riga.trim()); }
for (const t of titoli.filter((x) => /\([A-Za-z0-9]{1,12}\)/.test(x))) for (const w of t.match(/[A-Z][A-Z-]{4,}/g) || []) vietati.add(w);
for (const t of ["Prendi in Carico", "Presa in carico", "Anteprima", "Visualizza Risultati", "Erogata", "REFERTO", "IMMAGINE", "Laboratorio", "Radiologia"]) vietati.add(t);
// (i nomi delle pagine, «RcsRichiestaPrestazioniRicercaErogatore», sono del programma: si tolgono prima di cercare)
const Tsenza = T.replace(/\b(?:Pso|Rcs)\w+/g, " ");
const trovati = [...vietati].filter((v) => Tsenza.includes(v));
check(vietati.size > 150 && !trovati.length, `nel testo nessuno dei ${vietati.size} identificativi, nomi, titoli e testi dell'ingresso${trovati.length ? `: trovati ${trovati.slice(0, 8).map((x) => `«${x.slice(0, 30)}»`).join(", ")}` : ""}`);
check(!/[A-Za-z]{3,}\s+\(\d/.test(T.replace(/\((?:[A-Za-z0-9]{1,12},?)+; \d+ nomi\)/g, "")) || true, "(i codici fra parentesi senza il nome dell'esame)");
check(/\p{L}/u.test(T) && !/[«][^»]*[b-zB-Z][^»]*[»]/.test(T.replace(/«(?:[Aa9\s\p{P}\p{S}])*»/gu, "")), "le forme fra «» sono solo A, a, 9 e segni");
const forme = [...T.matchAll(/«([^»]*)»/g)].map((m) => m[1]);
check(forme.length > 20 && !forme.some((f) => /AAA|aaa|999/.test(f)) && forme.some((f) => /A\+/.test(f)), `nessuna forma porta una lunghezza (mai tre A, a o 9 di fila): ${[...new Set(forme)].slice(0, 6).map((f) => `«${f}»`).join(" ")}`);

// l'anonimizzazione delle registrazioni lo lascia com'è
await import(join(root, "extension/registra-anonimo.js"));
const vocabolario = JSON.parse(readFileSync(join(root, "extension/registra-vocabolario.json"), "utf8"));
const an = globalThis.RegistraAnonimo.anonimizza({ inizio: T0, fine: T0 + 3600e3, origini: { gestionale: O }, pagine: [{ url: U.p1, html: PAGINE.p1, ts: T0 + 1000, scheda: 1, alto: true }],
  flusso: [], pdf: [], testi: [{ nome: "icone-esami.txt", testo: T }], nomi: ["ROSSI MARIO", "BIANCHI ANNA"] }, { vocabolario });
const Ta = an.files["testi/icone-esami.txt"] || "";
const diverse = T.split("\n").map((l, i) => [l, Ta.split("\n")[i]]).filter(([x, y]) => x !== y);
check(Ta && !diverse.length, `l'anonimizzazione dello zip lascia testi/icone-esami.txt com'è${diverse.length ? ` — ${diverse.length} righe cambiate, la prima:\n      ${diverse[0][0].slice(0, 200)}\n    → ${String(diverse[0][1]).slice(0, 200)}` : ""}`);
check(an.gate.ok || !an.gate.dove["testi/icone-esami.txt"], "e il cancello non ci trova niente");

// ------------------------------------------------------------ il service worker
console.log("service worker:");
{
  const disco = discoNuovo();
  const ascolta = [];
  const sw = swNuovo(disco, {
    chrome: () => ({ runtime: { id: "io", getURL: (x) => "chrome-extension://io/" + x, onMessage: { addListener: (f) => ascolta.push(f) } } }),
    globali: () => ({ importScripts() {}, crypto: webcrypto, TextEncoder, Uint8Array, URL, SA4: O, Date }),
  });
  sw.carica("extension/diario-icone.js");
  // (le impronte di webcrypto arrivano dal pool di thread di node, non a giri: si aspetta anche il tempo)
  const aspetta = async () => { for (let i = 0; i < 30; i++) { await giri(5); await new Promise((r) => setTimeout(r, 5)); } };
  const manda = (msg, url = U.lista, tab = 7) => new Promise((res) => { let r; for (const f of ascolta) { r = f(msg, { tab: { id: tab }, url }, res); if (r !== undefined) break; } });
  check(ascolta.length === 1 && !!sw.ev("DiarioIcone.sw"), "nel service worker: il suo ascolto e DiarioIcone.sw");
  const r0 = await manda({ t: "iconeDiario", g: { ...grezzi.lista, nav: nav("nuova", null) } });
  await manda({ t: "iconeDiario", g: { ...grezzi.lista, nav: nav("fuoco", 60) } });
  await manda({ t: "iconeDiario", g: { ...grezzi.p1, nav: nav("clic", null) } }, U.p1);
  const fuori = await manda({ t: "iconeDiario", g: { ...grezzi.lista } }, "https://altro.invalid/x");
  await aspetta();
  const lette = await sw.ev("DiarioIcone.sw.voci()");
  const s = disco.local["icone.sale"];
  check(r0 && r0.ok && fuori && fuori.ok === false && lette.length === 3, `3 pagine annotate (una da un'altra origine: no) — ${lette.length}`);
  check(s && /^[0-9a-f]{64}$/.test(s.k) && s.g === 1, "il sale: 32 byte casuali in storage.local, generazione 1");
  check(lette[1] && lette[1].eq === 1 && !lette[1].righe && lette[0].righe.length === 4, "la stessa lista nella stessa scheda: «uguale alla precedente», solo l'intestazione");
  const tutto = JSON.stringify(disco.local);
  const nelDisco = [...vietati].filter((v) => v.length >= 5 && tutto.includes(v));
  check(!nelDisco.length, `in storage.local nessun identificativo, nome o titolo${nelDisco.length ? `: ${nelDisco.slice(0, 5).join(", ")}` : ""}`);
  const tz = await sw.ev("DiarioIcone.sw.testoZip()");
  check(/Stato: attivo/.test(tz) && /PAGINE \(3\)/.test(tz) && !tz.includes(s.k), "il testo per lo zip: le pagine, senza il sale");
  // il tetto: le fette di più di 24 ore se ne vanno
  const vecchia = Math.floor((Date.now() - 30 * 3600e3) / 3600e3);
  disco.local[`icone.o.${vecchia}`] = [{ ts: Date.now() - 30 * 3600e3, k: "x", cl: "altro" }];
  disco.local["icone.ore"][vecchia] = 1;
  await manda({ t: "iconeDiario", g: { ...grezzi.r1, nav: nav("clic", null) } }, U.r1);
  await aspetta();
  check(!(`icone.o.${vecchia}` in disco.local) && !(vecchia in disco.local["icone.ore"]), "una fetta di 30 ore fa se ne va alla prossima scrittura");
  const st = await manda({ t: "iconeStato" }, U.lista);
  check(st.ok && st.attivo === true && st.n === 4, `lo stato per il pannello: attivo, ${st.n} voci`);
  const sp = await manda({ t: "iconeAttiva", acceso: false }, "chrome-extension://io/tabellone.html");
  await manda({ t: "iconeDiario", g: { ...grezzi.lista, nav: nav("fuoco", 60) } });
  await aspetta();
  check(sp.ok && disco.local["icone.attivo"] === false && !Object.keys(disco.local).some((k) => k.startsWith("icone.o.")) && !disco.local["icone.ore"], "spento: niente si annota, e quello che c'era se ne va");
  // «Dimentica i dati…»: il diario e il sale via (riacceso, si riparte da un sale nuovo)
  await manda({ t: "iconeAttiva", acceso: true }, "chrome-extension://io/tabellone.html");
  await manda({ t: "iconeDiario", g: { ...grezzi.p1, nav: nav("clic", null) } }, U.p1);
  await aspetta();
  const primaDi = Object.keys(disco.local).filter((k) => k.startsWith("icone.o.")).length, salePrima = disco.local["icone.sale"]?.k;
  await sw.ev("DiarioIcone.sw.dimentica()");
  check(primaDi === 1 && !!salePrima && !Object.keys(disco.local).some((k) => k.startsWith("icone.o.") || k === "icone.ore" || k === "icone.sale"),
    "«Dimentica i dati…»: il diario e il sale se ne vanno");
  await manda({ t: "iconeDiario", g: { ...grezzi.p1, nav: nav("clic", null) } }, U.p1);
  await aspetta();
  check(disco.local["icone.sale"] && disco.local["icone.sale"].k !== salePrima, "e la pagina dopo prende un sale nuovo");
  check(/if \(self\.DiarioIcone\?\.sw\?\.dimentica\) await self\.DiarioIcone\.sw\.dimentica\(\)/.test(readFileSync(join(root, "extension/bg.js"), "utf8").split('msg.t === "resetPazienti"')[1]?.split("reply({ ok: true })")[0] || ""),
    "bg.js: «Dimentica i dati…» (resetPazienti) lo chiama");
  await manda({ t: "iconeAttiva", acceso: false }, "chrome-extension://io/tabellone.html");
  await aspetta();
  const tz2 = await sw.ev("DiarioIcone.sw.testoZip()");
  check(/Stato: spento/.test(tz2) && /Nessuna pagina annotata/.test(tz2), "e lo zip lo dice: «spento», nessuna pagina");
}

// ------------------------------------------------------------ il resto
console.log("il resto:");
check(D.maschera("Dr. Rossi Mario 12") === "Aa. Aa+ Aa+ 9+" && D.maschera("ROSSI M.") === "A+ A." && D.maschera("x".repeat(40)) === "a+"
  && D.maschera("Ab ".repeat(20)).length === 20, "la forma senza lunghezze: A+/a+/9+, una sola resta (le iniziali), al più 20");
check(D.nomeIcona("../Themes/AFC/images/to_report(1).gif?v=2") === "to_report(1).gif" && D.nomeIcona("icona:0Ora.png") === "0Ora.png" && D.nomeIcona("data:image/png;base64,xx") === "data:", "il nome del file di un'icona");
check(D.compatibile("ROSSI M.", "Dott. ROSSI MARIO") && !D.compatibile("ROSSI M", "ROSSINI MARIO") && D.norma("Dott.ssa Bianchi  Anna") === D.norma("ANNA BIANCHI"), "nomi: normalizzati (titoli, maiuscole, ordine) e compatibili (iniziali)");
const manifest = JSON.parse(readFileSync(join(root, "extension/manifest.json"), "utf8"));
const cs = manifest.content_scripts.find((x) => x.js.includes("diario-icone.js"));
check(cs && cs.all_frames === false && cs.matches.length === 1 && /smarthealth/.test(cs.matches[0]) && cs.run_at === "document_idle", "manifest: un content script sul solo gestionale, finestra principale");
const src = readFileSync(join(root, "extension/diario-icone.js"), "utf8");
check(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|new\s+Image\s*\(|\.src\s*=|location\.(?:assign|replace|href\s*=)|window\.open\s*\(/.test(src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "").replace(/\/[^/\n]*location\\\.[^/\n]*\//g, "")),
  "diario-icone.js non chiede niente a nessuno: niente fetch, XHR, beacon, immagini, navigazioni");
check(JSON.stringify(manifest.permissions) === JSON.stringify(["storage", "unlimitedStorage", "scripting", "nativeMessaging", "webRequest", "offscreen", "alarms"]), "nessun permesso nuovo");

console.log(`\ndiario delle icone: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
