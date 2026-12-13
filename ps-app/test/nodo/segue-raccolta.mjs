#!/usr/bin/env node
/*
 * «Aggiorna da solo» (src/core/27-segue-esami.js), la RACCOLTA gratis: la lista dell'area di esempio
 * (esempi-gestionale/lista-ambulatorio.html) letta dal diario delle icone (DiarioIcone.listaEsami, il lettore
 * solo) e scritta nello stato degli esami (stato.v1, `seg`) — le righe legate per numero, quelle incerte saltate;
 * gli avvistamenti uno dopo l'altro (arrivi, «refertata» quando l'icona sparisce); i tempi veri (tempi.v1); la
 * riga sotto il paziente. Le funzioni VERE, un DOM piccolo fatto a mano (lo stesso del diario delle icone).
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const leggi = (f) => readFileSync(join(root, f), "utf8");
const taglia = (src, da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${da}: non trovato`);
  return src.slice(i, j);
};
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


await import(join(root, "extension/diario-icone.js"));
const DI = globalThis.DiarioIcone;
const S27 = leggi("src/core/27-segue-esami.js");
const PURA = taglia(S27, "  const SEG_CHI = ", "  // ---- la memoria");
const MIN = 60e3;
const hhmm = (ts) => { const d = new Date(ts || 0); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const nomeEsame = (s) => String(s || "").replace(/^\s*\d+-\d+\s+/, "").replace(/\s+/g, " ").trim();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const minDa = (ts, ora) => Math.max(0, Math.floor((ora - ts) / 60e3));
const attesaTesto = (min) => (min < 60 ? `${min}′` : `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}`);
const F = new Function("nomeEsame", "minDa", "hhmm", "esc", "attesaTesto", PURA + `
return { segNorm, segImpronta, segRaccoltoLista, segVistaPagina, segAvvista, segMio, segTempiAggiungi, segTempoAtteso, segDovuto, segLinea, segTipoIcona };`)(nomeEsame, minDa, hhmm, esc, attesaTesto);

const LISTA = leggi("esempi-gestionale/lista-ambulatorio.html");

console.log("\nsegue-raccolta (a) · la lista di esempio, riga per riga, legata per numero");
const grezze = DI.listaEsami(parse(LISTA));
const { righe, scarti } = F.segRaccoltoLista(grezze);
const di = (ep) => righe.find((r) => r.ep === ep);
{
  check(typeof DI.listaEsami === "function" && grezze.length === 4, `il lettore del diario dà le 4 righe della lista (${grezze.length})`);
  check(righe.length === 4 && !scarti.length, `tutte e quattro legate con certezza: episodio del link = PSO_ID di ogni icona, un assistito (${righe.length}, scarti ${scarti.length})`);
  const a = di("700001"), b = di("700003"), c = di("700105");
  check(a.rich["880001"].st === "att" && a.rich["880001"].t === "poc" && a.rich["880005"].t === "img" && a.rich["880005"].st === "att",
    "700001: l'emogas POC in attesa (laboratorio.png, codice POC…), la RX in attesa (radiologia.png)");
  check(JSON.stringify(Object.keys(a.ref)) === JSON.stringify(["aaaa0001-0000-0000-0000-000000000001"]) && a.ref["aaaa0001-0000-0000-0000-000000000001"].s === "HL7LIS",
    "700001: il referto del laboratorio, per REFERTO_ID e sistema");
  check(b.rich["880011"].st === "ris" && b.rich["880011"].t === "poc" && b.rich["880012"].st === "att" && b.rich["880012"].t === "lab",
    "700003: «erogata» = risultati (POC), NT-proBNP + GOT in attesa (laboratorio)");
  check(JSON.stringify(b.rich["880012"].c) === JSON.stringify(["2040", "1582"]) && b.rich["880012"].nomi.length === 2, "i codici del catalogo e i nomi, dal titolo");
  check(Object.values(b.ref).map((x) => x.b).sort().join() === "img,ref", "700003: un'immagine (foto.png) e un referto (referto.gif) della radiologia");
  check(c.rich["880121"].t === "ecg" && c.rich["880120"].t === "poc", "700105: la consulenza = ECG/consulenza; creatinina/PT/PTT POC = POC");
  check(di("700106") && !Object.keys(di("700106").rich).length, "700106: nessun esame");
  check(a.medico === "DOTTORE ESEMPIO 1" && c.medico === "" && di("700106").medico === "DOTT. ESEMPIO 1", "il MEDICO della riga, normalizzato (maiuscole e spazi)");
  check(!grezze.some((r) => "nomi" in r) && grezze.every((r) => r.icone.every((i) => i.k !== "rcs" || i.p === r.ep)), "(i grezzi del pannello: PSO_ID per icona)");
  // il diario non cambia: estrai non porta né PSO_ID per icona né nomi
  const rec = DI.estrai(parse(LISTA), "https://g.invalid/sa4pso/restrict/menuPso.do?MVPG=PsoPazientiAmbulatorio", { operatore: "X" });
  check(rec.righe.every((r) => r.icone.every((i) => !("nomi" in i) && !("p" in i) && !("as" in i))) && rec.righe.every((r) => !("medico" in r)),
    "il diario delle icone resta com'era: niente nomi, niente PSO_ID per icona, niente medico");
}

console.log("\nsegue-raccolta (a2) · la pagina di esempio con una richiesta in attesa (esempi-gestionale/paziente-attesa.html)");
{
  const rec = DI.estrai(parse(leggi("esempi-gestionale/paziente-attesa.html")), "https://g.invalid/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=700003", { operatore: "X" });
  const att = rec.diario.find((d) => d.r === "880022");
  check(rec.cl === "paziente" && att && att.st.map((x) => x.b).join() === "prenotata.gif", "il diario legge la richiesta in attesa: l'«orologio» (prenotata.gif), niente risultati né referto");
  const sue = rec.diario.filter((d) => d.r !== "880022");
  check(sue.length === 11 && sue.every((d) => d.st.some((x) => /erogata|referto/.test(x.b))), "le altre undici come in paziente-2: pronte o refertate");
  const v = F.segVistaPagina([{ rid: "880022", fatto: "", ts: 5, esami: [["lab", "0-297 NT PRO-BNP (2040)"]] }, { rid: "880021", fatto: "risultati", esami: [["lab", "PT (POC1401)"]] }]);
  check(v.rich["880022"].st === "att" && v.rich["880022"].t === "lab" && v.rich["880022"].rp === 5 && v.rich["880021"].st === "ris" && v.rich["880021"].t === "poc",
    "dalla pagina: in attesa col tempo della richiesta; «risultati» e POC dai nomi");
}

console.log("\nsegue-raccolta (b) · le righe che non si legano con certezza si saltano");
{
  const altro = LISTA.replace("PSO_ID=700003&amp;ASSISTITO_ID=7000039&amp;RICHIESTA_ID=880012", "PSO_ID=700999&amp;ASSISTITO_ID=7000039&amp;RICHIESTA_ID=880012");
  const x = F.segRaccoltoLista(DI.listaEsami(parse(altro)));
  check(!x.righe.some((r) => r.ep === "700003") && x.righe.length === 3 && x.scarti.includes("un'icona di un altro episodio"), "un'icona con un PSO_ID diverso dall'episodio del link: la riga intera si salta");
  const due = LISTA.replace("ASSISTITO_ID=7000019&amp;RICHIESTA_ID=880005", "ASSISTITO_ID=7999999&amp;RICHIESTA_ID=880005");
  const y = F.segRaccoltoLista(DI.listaEsami(parse(due)));
  check(!y.righe.some((r) => r.ep === "700001") && y.scarti.includes("due assistiti nella stessa riga"), "due ASSISTITO_ID nella stessa riga: saltata");
  // la stessa riga due volte (lo stesso episodio): tutte e due fuori
  const i = LISTA.indexOf("<tr>\n      <td class=\"AFCDataTD\" width=\"1%\"></td>\n      <td class=\"AFCDataTD\" name=\"EPISODIO\" nowrap=\"\">PS-2026/0700105");
  const j = LISTA.indexOf("</tr>", LISTA.indexOf("name=\"MEDICO\"", i)) + 5;
  const doppia = LISTA.slice(0, j) + LISTA.slice(i, j) + LISTA.slice(j);
  const z = F.segRaccoltoLista(DI.listaEsami(parse(doppia)));
  check(!z.righe.some((r) => r.ep === "700105") && z.scarti.includes("due righe dello stesso episodio"), "lo stesso episodio in due righe: nessuna delle due");
  const senza = F.segRaccoltoLista([{ ep: "", icone: [] }, { ep: "7001", icone: [{ k: "rcs", b: "laboratorio.png", p: "7001", r: "" }] }]);
  check(!senza.righe.length && senza.scarti.join() === "senza episodio,una richiesta senza numero", "senza episodio, o una richiesta senza numero: saltata");
}

console.log("\nsegue-raccolta (c) · nello stato degli esami (stato.v1), solo chi il pannello conosce");
{
  // la memoria vera: statoTutti/scriviStato (26) e segScriviStati/segRaccogliLista (27), con una memoria finta
  const S26 = leggi("src/core/26-stato-esami-vitali.js");
  const MEM = taglia(S26, "  function statoTutti()", "  // La pagina del paziente letta adesso.");
  const RAC = taglia(S27, "  // Più pazienti nello stesso giro", "  // la testata:") + taglia(S27, "  // ---- la raccolta", "  // La pagina di un paziente letta");
  const mem = {};
  let ora = Date.UTC(2026, 11, 13, 9, 0);
  const store = { get: (k, d) => (k in mem ? JSON.parse(mem[k]) : d), set: (k, v) => { mem[k] = JSON.stringify(v); return true; } };
  const D = class extends Date { static now() { return ora; } };
  const noti = [{ ep: "700001" }, { ep: "700003" }, { ep: "700106" }];   // 700105 non ancora noto
  const R = new Function("store", "STATO", "STATO_TTL", "PATIENTS_MAX", "Date", "tuttiPazienti", "areaInTesta", "globalThis", MEM + PURA + RAC + `
return { segRaccogliLista, statoTutti };`)(store, "stato.v1", 24 * 3600e3, 150, D, () => noti, () => ({ k: "bassa" }), { DiarioIcone: DI });
  const r1 = R.segRaccogliLista(parse(LISTA), "https://g.invalid/sa4pso/restrict/menuPso.do?MVPG=PsoPazientiAmbulatorio", "pagina");
  const st = R.statoTutti();
  check(r1.n === 3 && Object.keys(st).sort().join() === "700001,700003,700106", `tre pazienti noti scritti, quello non noto no (${Object.keys(st).join(",")})`);
  check(st["700001"].seg.r["880001"].st === "att" && st["700001"].seg.prima === ora && !st["700001"].seg.arr, "la prima lista è il riferimento: niente arrivi");
  check(st["700001"].seg.medL.h === F.segImpronta("DOTTORE ESEMPIO 1") && !JSON.stringify(st).includes("DOTTORE"), "il medico della riga: solo la sua impronta, mai il nome, nello stato");
  const L = store.get("segue.lista.v1", null), M = store.get("segue.medici.v1", null);
  check(L && L.semplice && L.k === "bassa" && /MVPG=PsoPazientiAmbulatorio$/.test(L.url), "l'ultima lista: la sua, semplice (solo MVPG), e l'area in testa");
  check(M && M.nomi.join("|") === "DOTTORE ESEMPIO 1|DOTTORE ESEMPIO 2|DOTT. ESEMPIO 1", "i medici della lista, per la scelta a mano di «chi sei»");
  // 12 minuti dopo: l'emogas è pronto (erogata), la RX ha il referto (l'icona sparisce e compare referto.gif)
  ora += 12 * MIN;
  const dopo = LISTA.replace('title="68-3 EMOGASANALISI VENOSA POC (POC2117)" src="icona:laboratorio.png"', 'title="68-3 EMOGASANALISI VENOSA POC (POC2117)" src="icona:erogata.gif"')
    .replace(`<a class="myButtonList" href="javascript:void(0)" onclick="window.open('/sa4rcs/restrict/RcsSession.do?PSO_ID=700001&amp;ASSISTITO_ID=7000019&amp;RICHIESTA_ID=880005&amp;REPARTO=001PS','Apri Prestazioni');"><img style="border-style: none" title="69-28 RX TORACE (A701)" src="icona:radiologia.png" width="18" heigth="18"></a>`,
      `<a class="myButtonList" href="javascript:void(0)" onclick="window.open('../../sa4/restrict2/Sa4ViewerExtRedirect.do?ASSISTITO_ID=7000019&amp;REFERTO_SISTEMA=HL7RIS&amp;REFERTO_ID=cccc0001','HL7RIS');"><img style="border-style: none" title="REFERTO" src="icona:referto.gif" width="18" heigth="18"></a>`);
  check(dopo !== LISTA, "(la lista dopo: cambiata)");
  const r2 = R.segRaccogliLista(parse(dopo), "https://g.invalid/sa4pso/restrict/menuPso.do?MVPG=PsoPazientiAmbulatorio", "pagina");
  const s2 = R.statoTutti()["700001"].seg;
  check(s2.r["880001"].st === "ris" && s2.r["880001"].x === ora && s2.r["880005"].st === "ref" && s2.f.cccc0001, "in attesa → risultati; la RX: icona sparita e un referto nuovo = refertata");
  check(r2.arrivi === 3 && s2.arr === ora, `gli arrivi: l'emogas, la RX refertata, il referto nuovo (${r2.arrivi})`);
  check(r2.campioni === 0, "nessun campione dei tempi: l'avvistamento prima era 12 minuti prima (più di 10)");
}

console.log("\nsegue-raccolta (d) · i tempi veri (tempi.v1)");
{
  let seg = null, t0 = 1_800_000_000_000;
  const vista = (st) => ({ rich: { 1: { t: "lab", st, c: ["2040"], nomi: ["0-297 NT PRO-BNP (2040)"] } }, ref: {} });
  seg = F.segAvvista(seg, { rich: {}, ref: {} }, t0, "lista").seg;                 // il riferimento
  seg = F.segAvvista(seg, vista("att"), t0 + 1 * MIN, "lista").seg;                 // la richiesta nasce
  let x = null;
  for (let m = 5; m <= 25; m += 4) { x = F.segAvvista(seg, vista(m < 25 ? "att" : "ris"), t0 + m * MIN, "lista"); seg = x.seg; }
  check(x.campioni.length === 1 && x.campioni[0].t === "lab" && Math.round(x.campioni[0].min) === 24, `in attesa → pronto con l'avvistamento prima 4 minuti prima: un campione, 24 minuti (${JSON.stringify(x.campioni)})`);
  const y = F.segAvvista(F.segAvvista(F.segAvvista(null, { rich: {}, ref: {} }, t0, "lista").seg, vista("att"), t0 + MIN, "lista").seg, vista("ris"), t0 + 13 * MIN, "lista");
  check(!y.campioni.length && y.arrivi.length === 1, "lo stesso cambio visto 12 minuti dopo l'avvistamento prima: un arrivo, nessun campione");
  const pagina = F.segAvvista(null, { rich: { 9: { t: "img", st: "att", rp: t0 - 30 * MIN } } }, t0, "pagina").seg;
  const pz = F.segAvvista(pagina, { rich: { 9: { t: "img", st: "ref", rp: t0 - 30 * MIN } } }, t0 + 8 * MIN, "pagina");
  check(pz.campioni.length === 1 && Math.round(pz.campioni[0].min) === 38, "dalla pagina: il tempo parte dall'ora della richiesta (DATA_ORD), 38 minuti");
  let tempi = {};
  check(F.segTempoAtteso(tempi, "poc") === 15 && F.segTempoAtteso(tempi, "lab") === 40 && F.segTempoAtteso(tempi, "ecg") === 10 && F.segTempoAtteso(tempi, "img") === 60,
    "senza campioni: POC 15, laboratorio 40, ECG 10, immagini 60");
  tempi = F.segTempiAggiungi(tempi, [20, 22, 24, 18, 26, 21, 23].map((min) => ({ t: "lab", min })));
  check(F.segTempoAtteso(tempi, "lab") === 40, "7 campioni: ancora il valore di partenza");
  tempi = F.segTempiAggiungi(tempi, [{ t: "lab", min: 25 }]);
  check(F.segTempoAtteso(tempi, "lab") === 22.5, `8 campioni: la mediana (${F.segTempoAtteso(tempi, "lab")})`);
  tempi = F.segTempiAggiungi(tempi, Array.from({ length: 50 }, (_, i) => ({ t: "lab", min: 30 + i })));
  check(tempi.lab.length === 40 && tempi.lab[0] === 40 && tempi.lab[39] === 79, "gli ultimi 40, i più vecchi se ne vanno");
  const t2 = F.segTempiAggiungi({}, [{ t: "x", min: 5 }, { t: "lab", min: -1 }, { t: "lab", min: 900 }]);
  check(!Object.keys(t2).length || !t2.lab, "un tipo che non c'è, un tempo negativo o assurdo: niente");
  check(JSON.stringify(tempi).replace(/[\d.,[\]{}":]|lab/g, "") === "", "dentro tempi.v1 solo tipi e minuti: niente del paziente");
  const d = F.segDovuto({ r: { 1: { t: "poc", st: "att", p: t0 }, 2: { t: "img", st: "att", p: t0 - 10 * MIN }, 3: { t: "lab", st: "ris", p: 0 } } }, {});
  check(d === t0 + 15 * MIN, "quando dovrebbe essere pronto: il primo degli esami in attesa (il POC, 15 minuti)");
}

console.log("\nsegue-raccolta (e) · la riga sotto il paziente");
{
  const ora = Date.UTC(2026, 11, 13, 14, 40);
  const s = { seg: { prima: ora - 90 * MIN, visto: ora - 30 * MIN, r: {
    1: { t: "lab", st: "att", p: ora - 35 * MIN, n: ["0-297 NT PRO-BNP (2040)"] },
    2: { t: "img", st: "att", p: ora - 20 * MIN, n: ["69-28 TC TORACE SENZA MDC (A777)"] },
    3: { t: "poc", st: "ris", p: ora - 60 * MIN, x: ora - 8 * MIN, n: ["68-3 EMOGASANALISI VENOSA POC (POC2117)"] },
    4: { t: "img", st: "ref", p: ora - 80 * MIN, x: ora - 50 * MIN, n: ["69-28 RX TORACE (A701)"] } } } };
  const l = F.segLinea(s, ora);
  check(/^in attesa: Lab \(da 35 min\) · TC torace \(da 20 min\) · ✓ POC pronto \d\d:\d\d · ✓ RX torace refertata \d\d:\d\d$/.test(l.testo), `il testo: «${l.testo}»`);
  check(l.nuovo && /eslx es-lab ok nuovo/.test(l.html) && !/es-img ok nuovo/.test(l.html), "arrivato dopo l'ultima apertura (il POC): in evidenza; la RX refertata prima che la aprisse no");
  check(/class="esl nuovo"/.test(l.html) && /es-lab att/.test(l.html) && /es-img att/.test(l.html), "lo stile dei segni Lab · ECG · RX (es-lab, es-img; att, ok)");
  const visto = F.segLinea({ seg: { ...s.seg, visto: ora } }, ora);
  check(!visto.nuovo && !/nuovo/.test(visto.html), "aperto il paziente: niente più in evidenza");
  check(F.segLinea({ seg: { r: {} } }, ora) === null && F.segLinea(null, ora) === null, "niente esami: nessuna riga");
  check(!/ROSSI|BIANCHI/.test(l.html), "(nessun nome di paziente nella riga)");
}

console.log(`\nsegue-raccolta: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
