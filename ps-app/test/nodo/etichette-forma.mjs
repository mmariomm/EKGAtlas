#!/usr/bin/env node
/*
 * La forma delle etichette, sul codice VERO di bg.js (il pezzo della stampa
 * automatica, da `const ruotaDi` alla fine del suo ascoltatore), con un
 * aiutante finto che annota le domande:
 *   - un'etichetta larga (esami, 50×37 mm) o di misura ignota: all'aiutante
 *     la stessa domanda di prima, byte per byte (e8db7d5);
 *   - un'etichetta alta (paziente, 37×50 mm): «alta: gira» con la prova
 *     confermata per QUELLA etichettatrice; «la seconda no» → non parte, e il
 *     perché; prova non fatta → la domanda di prima della 3.92 (niente `alta`),
 *     e con un aiutante 3.92–3.94.1 che dice di no, una volta «gira»;
 *   - la prova: due etichette fisse (MediaBox, cornice, una pagina ciascuna),
 *     e la risposta alla domanda legata al nome della stampante.
 * Niente rete, niente stampanti vere. (npm run test:nodo)
 */
import { leggi } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const BG = leggi("extension/bg.js");
const pezzo = (src, da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`non trovato: ${da.slice(0, 40)}`);
  return src.slice(i, j);
};
const STAMPA = pezzo(BG, "const ruotaDi = ", "// Lo script sul portale scelto dal medico");

// un service worker con solo quel pezzo: chrome.storage in memoria, l'aiutante finto
function sw({ stampa = {}, risponde } = {}) {
  const local = { stampa: JSON.parse(JSON.stringify(stampa)) }, chiesti = [], ascolta = [];
  const chrome = {
    storage: {
      local: {
        get: async (k) => { const o = {}; for (const x of [].concat(k)) if (x in local) o[x] = JSON.parse(JSON.stringify(local[x])); return o; },
        set: async (o) => { Object.assign(local, JSON.parse(JSON.stringify(o))); },
        remove: async (k) => { for (const x of [].concat(k)) delete local[x]; },
      },
      session: { get: async () => ({}), set: async () => {} },
    },
    runtime: { getURL: (p) => "chrome-extension://abc/" + p, onMessage: { addListener: (f) => ascolta.push(f) } },
  };
  const ospite = async (msg) => {
    chiesti.push(JSON.stringify(msg));
    return risponde ? risponde(msg) : { ok: true, esito: "stampato", stampante: msg.stampante, copie: msg.copie || 1, pagina: [142, 105] };
  };
  const f = new Function("chrome", "ospite", "corto", "STAMPA_ATTESA", "sulGestionale", "stampaScelte", "BG_INFERMERIA",
    `${STAMPA}\nreturn { ruotaDi, altaDi, paginaDi, stampaPdf, paginaDiProva, ALTA_NO, ALTA_NO_VECCHIO, ALTA_DIALOGO };`);
  const api = f(chrome, ospite, (s, n = 160) => String(s == null ? "" : s).slice(0, n), 90e3, () => false, async () => null, false);
  // una domanda dalla pagina delle impostazioni, com'è
  const chiedi = (msg) => new Promise((r) => {
    let detto = false;
    for (const g of ascolta) g(msg, { url: "chrome-extension://abc/portale.html" }, (x) => { if (!detto) { detto = true; r(x); } });
  });
  return { ...api, local, chiesti, chiedi };
}
// un PDF di una pagina, della misura data (in punti)
const pdfDi = (w, h) => Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Page /MediaBox [0 0 ${w} ${h}] >>\nendobj\n%%EOF\n`).toString("base64");
const ZEBRA = "ZDesigner GK420t";
const ESAMI = pdfDi(142, 105), PAZIENTE = pdfDi(105, 142), IGNOTA = Buffer.from("%PDF-1.4\n%%EOF\n").toString("base64");

console.log("\netichette larghe, o di misura ignota: all'aiutante la domanda di prima, byte per byte");
{
  // (le domande che e8db7d5 mandava per questi stessi fogli)
  const prima = (stampante, ruota, pdf, copie) => `{"t":"stampa","tipo":"etichette","stampante":"${stampante}","ruota":"${ruota}",${copie ? `"copie":${copie},` : ""}"pdf":"${pdf}"}`;
  for (const provata of [null, { nome: ZEBRA, alta: "gira" }]) {
    const s = sw({ stampa: { etichette: ZEBRA, a4: "HP", ...(provata ? { provata } : {}) } });
    const st = s.local.stampa;
    await s.stampaPdf("etichette", ESAMI, ZEBRA, s.ruotaDi(st), 1, s.altaDi(st));
    await s.stampaPdf("etichette", ESAMI, ZEBRA, s.ruotaDi(st), 3, s.altaDi(st));
    await s.stampaPdf("etichette", IGNOTA, ZEBRA, s.ruotaDi(st), 1, s.altaDi(st));
    await s.stampaPdf("etichette", ESAMI, "Dymo 450", s.ruotaDi({ etichette: "Dymo 450" }), 1, "");
    check(s.chiesti.length === 4 && s.chiesti[0] === prima(ZEBRA, "no", ESAMI) && s.chiesti[1] === prima(ZEBRA, "no", ESAMI, 3)
      && s.chiesti[2] === prima(ZEBRA, "no", IGNOTA) && s.chiesti[3] === prima("Dymo 450", "auto", ESAMI),
    `${provata ? "con" : "senza"} la prova confermata: 50×37 ×1 e ×3, misura ignota, un'altra etichettatrice — le stesse domande di e8db7d5`);
  }
  const s = sw();
  check(JSON.stringify(s.paginaDi(ESAMI)) === "[142,105]" && JSON.stringify(s.paginaDi(PAZIENTE)) === "[105,142]" && s.paginaDi(IGNOTA) === null && s.paginaDi("@@@") === null,
    "la misura letta come l'aiutante (la prima MediaBox): 142×105, 105×142, ignota, rotto");
  check(JSON.stringify(s.paginaDi(pdfDi("0.5", "104.5"))) === "[0,104]" && JSON.stringify(s.paginaDi(pdfDi("1.5", "105.5"))) === "[2,106]",
    "…arrotondata al pari, come [math]::Round di host.ps1 (una pagina quasi quadrata si legge uguale di qua e di là)");
}

console.log("\nl'etichetta del paziente (più alta che larga)");
{
  const s = sw({ stampa: { etichette: ZEBRA, a4: "HP", provata: { nome: ZEBRA, alta: "gira" } } });
  const r = await s.stampaPdf("etichette", PAZIENTE, ZEBRA, s.ruotaDi(s.local.stampa), 2, s.altaDi(s.local.stampa));
  const m = JSON.parse(s.chiesti[0] || "{}");
  check(r.ok && s.chiesti.length === 1 && m.alta === "gira" && m.copie === 2 && m.ruota === "no" && m.pdf === PAZIENTE,
    "con la prova confermata su questa etichettatrice: all'aiutante con «alta: gira» (e le copie)");
  // prova non fatta (o fatta su un'altra etichettatrice): all'aiutante la domanda di prima della 3.92, byte per byte
  for (const [come, stampa] of [["senza prova", { etichette: ZEBRA, a4: "HP" }],
    ["confermata per un'altra etichettatrice", { etichette: ZEBRA, a4: "HP", provata: { nome: "Zebra ZD421", alta: "gira" } }]]) {
    const x = sw({ stampa });
    const e = await x.stampaPdf("etichette", PAZIENTE, ZEBRA, x.ruotaDi(stampa), 2, x.altaDi(stampa));
    check(e.ok && x.chiesti.length === 1 && x.chiesti[0] === `{"t":"stampa","tipo":"etichette","stampante":"${ZEBRA}","ruota":"no","copie":2,"pdf":"${PAZIENTE}"}`,
      `${come}: parte da sola, con le opzioni di sempre (niente «alta», niente rifiuto, niente dialogo)`);
  }
  {
    const stampa = { etichette: ZEBRA, a4: "HP", provata: { nome: ZEBRA, alta: "no" } };
    const x = sw({ stampa });
    const e = await x.stampaPdf("etichette", PAZIENTE, ZEBRA, x.ruotaDi(stampa), 1, x.altaDi(stampa));
    check(!x.chiesti.length && !e.ok && e.esito === "fallito" && e.why === x.ALTA_NO && /la Prova/.test(e.why) && !("stampaEsito" in x.local),
      `«la seconda no» alla prova: non va all'aiutante, «fallito» col perché — «${e.why}»`);
  }
  // un aiutante 3.92–3.94.1 già installato: senza «gira» dice di no prima di SumatraPDF — una volta sola, girata
  {
    const stampa = { etichette: ZEBRA, a4: "HP" };
    const v = sw({ stampa, risponde: (m) => (m.alta === "gira" ? { ok: true, esito: "stampato", stampante: m.stampante, copie: 1 } : { ok: false, esito: "fallito", why: "etichetta più alta che larga: su questa stampante non è ancora stata provata" }) });
    const e = await v.stampaPdf("etichette", PAZIENTE, ZEBRA, "no", 1, v.altaDi(stampa));
    const m = v.chiesti.map((y) => JSON.parse(y));
    check(e.ok && m.length === 2 && !("alta" in m[0]) && m[1].alta === "gira" && v.ALTA_NO_VECCHIO === "etichetta più alta che larga: su questa stampante non è ancora stata provata",
      "un aiutante 3.92–3.94.1 dice «non ancora provata»: una seconda domanda, con «alta: gira», e l'etichetta esce");
    const w = sw({ stampa, risponde: () => ({ ok: false, esito: "fallito", why: "la stampante risulta spenta o offline" }) });
    const e2 = await w.stampaPdf("etichette", PAZIENTE, ZEBRA, "no", 1, "");
    check(!e2.ok && w.chiesti.length === 1, "un altro no (spenta): niente seconda domanda");
    const z = sw({ stampa, risponde: () => ({ ok: false, esito: "sconosciuto", why: "etichetta più alta che larga: su questa stampante non è ancora stata provata" }) });
    await z.stampaPdf("etichette", PAZIENTE, ZEBRA, "no", 1, "");
    check(z.chiesti.length === 1, "solo un «fallito»: un esito sconosciuto non si rimanda mai");
    const l = sw({ stampa, risponde: () => ({ ok: false, esito: "fallito", why: "etichetta più alta che larga: su questa stampante non è ancora stata provata" }) });
    await l.stampaPdf("etichette", ESAMI, ZEBRA, "no", 1, "");
    check(l.chiesti.length === 1, "un'etichetta larga: mai la seconda domanda");
  }
  check(s.altaDi({ etichette: "Altra", provata: { nome: ZEBRA, alta: "gira" } }) === "" && s.altaDi({ etichette: ZEBRA }) === "" && s.altaDi(null) === ""
    && s.altaDi({ etichette: "Altra", provata: { nome: ZEBRA, alta: "no" } }) === "" && s.altaDi({ etichette: ZEBRA, provata: { nome: ZEBRA, alta: "boh" } }) === "",
    "la risposta alla prova vale solo per il nome dell'etichettatrice scelta");
  const a4 = sw();
  await a4.stampaPdf("a4", PAZIENTE, "HP", "auto", 1, "");
  check(a4.chiesti.length === 1 && !("alta" in JSON.parse(a4.chiesti[0])), "un A4 (più alto che largo, sempre) va come sempre");
  // l'aiutante che dice no da sé (host.ps1 di adesso, con «alta: no»): lo stesso perché, che arriva al medico
  const h = sw({ stampa: { etichette: ZEBRA, a4: "HP" }, risponde: () => ({ ok: false, esito: "fallito", why: "etichetta più alta che larga: la Prova su questa stampante l'ha data storta o tagliata" }) });
  const e = await h.stampaPdf("etichette", PAZIENTE, ZEBRA, "no", 1, "gira");
  check(!e.ok && e.esito === "fallito" && e.why === h.ALTA_NO && h.chiesti.length === 1, "il no dell'aiutante (host.ps1) arriva con le stesse parole, e non si rimanda");
}

console.log("\nla prova: due etichette fisse, mai la misura dell'ultima");
{
  const s = sw({ stampa: { etichette: ZEBRA, a4: "HP" } });
  s.local.stampaMisura = [105, 142];   // (un'etichetta del paziente appena stampata: la prova non la guarda)
  const r = await s.chiedi({ t: "stampaProva", tipo: "etichette", stampante: ZEBRA });
  const m = s.chiesti.map((x) => JSON.parse(x));
  const pdf = m.map((x) => Buffer.from(x.pdf, "base64").toString("latin1"));
  const box = (p) => (/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(p) || []).slice(1).map(Number);
  const pagine = (p) => (p.match(/\/Type \/Page(?![s\w])/g) || []).length;
  check(r && r.ok && r.due && m.length === 2 && JSON.stringify(box(pdf[0])) === "[142,105]" && JSON.stringify(box(pdf[1])) === "[105,142]" && pdf.every((p) => pagine(p) === 1),
    "due PDF di una pagina: 142×105 punti (50×37 mm) e 105×142 (37×50 mm)");
  check(!("alta" in m[0]) && m[0].ruota === "no" && m[1].alta === "gira" && m[1].ruota === "no", "la prima con le opzioni delle etichette larghe, la seconda con «alta: gira»");
  const cornice = (p, w, h) => {
    const c = /([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re S/.exec(p);
    if (!c) return false;
    const [x, y, cw, ch] = c.slice(1).map(Number), mm = 72 / 25.4;
    return Math.abs(x - mm) < 0.02 && Math.abs(y - mm) < 0.02 && Math.abs(x + cw - (w - mm)) < 0.02 && Math.abs(y + ch - (h - mm)) < 0.02;
  };
  check(cornice(pdf[0], 142, 105) && cornice(pdf[1], 105, 142), "ognuna con la cornice a 1 mm dal bordo sui quattro lati");
  const testi = (p) => [...p.matchAll(/\((.*?)\) Tj/g)].map((x) => x[1]);
  check(testi(pdf[0]).includes("PROVA 1/2") && testi(pdf[0]).includes("etichetta esami") && testi(pdf[1]).includes("PROVA 2/2") && testi(pdf[1]).includes("paziente")
    && pdf.every((p) => testi(p).includes("ALTO") && testi(p).includes(ZEBRA) && testi(p).some((t) => /^\d\d\/\d\d\/\d{4} \d\d:\d\d$/.test(t)) && /^[\x00-\x7F]*$/.test(p) && /\/BaseFont \/Helvetica/.test(p)),
  "«PROVA 1/2 - etichetta esami», «PROVA 2/2 - etichetta paziente», «ALTO», la stampante, l'ora; solo ASCII, Helvetica");
  // la freccia: una riga verticale che va in su, la punta in cima (sotto «ALTO»)
  const freccia = (p, h) => { const f = /([\d.]+) 16 m \1 ([\d.]+) l S/.exec(p); return !!f && Number(f[2]) > 16 && Number(f[2]) < h - 2.9; };
  check(freccia(pdf[0], 105) && freccia(pdf[1], 142), "la freccia verso l'alto dell'etichetta, dentro la cornice");
  const a4 = sw({ stampa: { etichette: ZEBRA, a4: "HP" } });
  await a4.chiedi({ t: "stampaProva", tipo: "a4", stampante: "HP" });
  check(a4.chiesti.length === 1 && JSON.stringify(box(Buffer.from(JSON.parse(a4.chiesti[0]).pdf, "base64").toString("latin1"))) === "[595,842]", "la prova dell'A4: una pagina A4, come prima");
  // la prima non parte: la seconda non si manda
  const giu = sw({ stampa: { etichette: ZEBRA, a4: "HP" }, risponde: () => ({ ok: false, esito: "fallito", why: "la stampante risulta spenta o offline" }) });
  const g = await giu.chiedi({ t: "stampaProva", tipo: "etichette", stampante: ZEBRA });
  check(!g.ok && giu.chiesti.length === 1 && /^la prima \(esami\): /.test(g.why), "la prima non è partita: la seconda non si manda, e lo si dice");
}

console.log("\nla risposta alla domanda, legata all'etichettatrice");
{
  const s = sw({ stampa: { etichette: ZEBRA, a4: "HP" } });
  let r = await s.chiedi({ t: "stampaProvaRisposta", stampante: "Zebra ZD421", risposta: "si" });
  check(!r.ok && !s.local.stampa.provata, "per un'etichettatrice che non è quella scelta: no");
  r = await s.chiedi({ t: "stampaProvaRisposta", stampante: ZEBRA, risposta: "si" });
  check(r.ok && JSON.stringify(s.local.stampa.provata) === JSON.stringify({ nome: ZEBRA, alta: "gira" }) && s.altaDi(s.local.stampa) === "gira",
    "«Sì, a posto»: confermata per quel nome, e da qui l'etichetta del paziente va con «alta: gira»");
  check(s.altaDi({ ...s.local.stampa, etichette: "Zebra ZD421" }) === "", "un'altra etichettatrice scelta: non provata, le opzioni di sempre");
  r = await s.chiedi({ t: "stampaProvaRisposta", stampante: ZEBRA, risposta: "seconda" });
  check(r.ok && s.local.stampa.provata.alta === "no" && s.altaDi(s.local.stampa) === "no", "«la seconda (paziente)»: «no» su questa stampante — mai girata, e non parte da sola");
  const ruota0 = s.ruotaDi(s.local.stampa);
  r = await s.chiedi({ t: "stampaProvaRisposta", stampante: ZEBRA, risposta: "prima" });
  check(r.ok && ruota0 === "no" && s.local.stampa.ruota === "auto" && !s.local.stampa.provata, "«la prima (esami)»: la rotazione delle larghe cambia (no → auto), e la prova è da rifare");
  r = await s.chiedi({ t: "stampaProvaRisposta", stampante: ZEBRA, risposta: "tutte" });
  check(r.ok && s.local.stampa.ruota === "no" && !s.local.stampa.provata, "«tutt'e due»: cambia di nuovo (auto → no)");
  r = await s.chiedi({ t: "stampaProvaRisposta", stampante: ZEBRA, risposta: "boh" });
  check(!r.ok, "una risposta sconosciuta: niente");
  // le impostazioni del PC: cambiata l'etichettatrice, la conferma se ne va (stampanti.js)
  const SP = leggi("extension/stampanti.js");
  check(/salva\(\{ \[tipo\]: el\.value, \.\.\.\(tipo === "etichette" \? \{ ruota: undefined, provata: undefined \} : \{\}\) \}\)/.test(SP)
    && /s\.provata && s\.provata\.nome === s\.etichette/.test(SP) && !/da provare/.test(SP) && /!provata \? PROVA_FACOLTATIVA/.test(SP) && /\["attiva", "ok"/.test(SP) && !/sruota/.test(SP) && !/sruota/.test(leggi("extension/portale.html")),
  "stampanti.js: un'altra etichettatrice toglie la conferma; senza la prova lo stato è «attiva» (verde) e la Prova è detta facoltativa — niente «da provare» in ambra; la tendina della rotazione non c'è più");
}

console.log("\nl'etichetta del paziente che la Prova ha dato storta: dove arriva il perché");
{
  const s = sw();
  // il PC del medico: al dialogo, con la riga che dice perché e che cosa fare (ordStampoFine)
  const riga = pezzo(BG, "  let rotti = rec.stampa.jobs.map(", "\n");
  const rottiDi = new Function("rec", "altaNo", "ALTA_DIALOGO", `${riga}\nreturn rotti;`);
  const altaNo = (w) => String(w || "").startsWith(s.ALTA_NO) || String(w || "").startsWith(s.ALTA_NO_VECCHIO);
  const rec = { stampa: { jobs: [{ name: "Etichetta anagrafica", url: "u" }, { name: "Lista", url: "v" }] },
    fogli: [{ stato: "fallito", why: s.ALTA_NO }, { stato: "fallito", why: "la stampante «HP» risulta spenta o offline" }] };
  const r = rottiDi(rec, altaNo, s.ALTA_DIALOGO);
  check(r.length === 2 && r[0].motivo === "L'etichetta del paziente qui esce col dialogo: la Prova su questa etichettatrice l'ha data storta o tagliata"
    && r[1].motivo === rec.fogli[1].why, `al dialogo: «${r[0].motivo}»; gli altri fogli col loro perché`);
  // il motore passa la conferma dell'etichettatrice di QUESTO PC (mai per la stazione: lì decide la stazione, con la sua)
  check(/ruota: ruotaDi\(s\), alta: s\.stazione \? "" : altaDi\(s\),/.test(BG) && /await stampaPdf\(passo\.tipo, pdf\.pdf, passo\.stampante, passo\.ruota, va\.length, passo\.alta\)/.test(BG),
    "il motore (ordStampaFogli): stampaPdf con la conferma di questo PC");
  const STZ = leggi("extension/stazione-sw.js");
  check(/await stampaPdf\(c\.tipo, pdf, s\[c\.tipo\], ruotaDi\(s\), c\.copie, altaDi\(s\)\)/.test(STZ),
    "la stazione: con la SUA prova; con «la seconda no», «fallito» col perché, che torna al PC del medico come «NON stampate» (esitoDa); senza prova, come sempre");
  check(/&& !altaNo\(r\.why\)\) segnaErrore\("stampa"/.test(BG), "…e non è un guasto: niente nel registro degli errori");
}

console.log("\nla misura imparata (stampaMisura, per l'etichetta libera): mai una più alta che larga");
{
  const s = sw({ stampa: { etichette: ZEBRA, a4: "HP", provata: { nome: ZEBRA, alta: "gira" } }, risponde: (m) => ({ ok: true, esito: "stampato", stampante: m.stampante,
    pagina: (/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(Buffer.from(m.pdf, "base64").toString("latin1")) || []).slice(1).map(Number) }) });   // (come Misura: la pagina vera)
  await s.stampaPdf("etichette", pdfDi(142, 71), ZEBRA, "no", 1, "");
  check(JSON.stringify(s.local.stampaMisura) === "[142,71]", "un'etichetta larga vera: la sua misura");
  await s.stampaPdf("etichette", PAZIENTE, ZEBRA, "no", 1, "gira");
  check(JSON.stringify(s.local.stampaMisura) === "[142,71]", "l'etichetta del paziente (105×142): ignorata, resta 142×71");
  await s.chiedi({ t: "stampaProva", tipo: "etichette", stampante: ZEBRA });
  check(JSON.stringify(s.local.stampaMisura) === "[142,71]", "la prova (misure fisse: 142×105, 105×142) non la cambia");
  // l'etichetta libera e la sua anteprima: una più alta che larga, imparata da una versione di prima, non vale
  const ETI = leggi("extension/etichetta-sw.js");
  const misuraDi = (m) => (Array.isArray(m) && m.length === 2 ? m : [142, 71]);
  const etichettaMisura = new Function("chrome", "PSEtichetta", `${pezzo(ETI, "async function etichettaMisura()", "// Dove può andare")}\nreturn etichettaMisura;`);
  const con = (m) => etichettaMisura({ storage: { local: { get: async () => ({ stampaMisura: m }) } } }, { misuraDi })();
  check(JSON.stringify(await con([105, 142])) === "[142,71]" && JSON.stringify(await con([142, 105])) === "[142,105]",
    "etichetta-sw.js: imparata 105×142 → la misura di partenza; 142×105 → quella");
}

console.log("\nl'etichetta del paziente ×1, e ×2 mentre la prima stampa: due stampe (bg.js, ordineFogli)");
{
  const i = BG.indexOf("    const firma = (xs) =>"), j = BG.indexOf("    if (stessi) return", i);
  const stessiDi = new Function("l", "jobs", "dove", "soloBracciale", "braccialeUrl", `${BG.slice(i, j)}\nreturn stessi;`);
  const SA4 = "https://smarthealth.multimedica.it";
  const f = new Function("SA4", `${pezzo(BG, "const braccialeUrl = ", "// (le copie in un lavoro solo")}\nreturn { braccialeUrl, soloBracciale };`)(SA4);
  const link = `${SA4}/sa4pso/jasperservlet?REPORT=PsoBraccialettoHMIMU&EPISODIO_ID=E7&FORMATO=PDF`;
  const copie = (n) => Array.from({ length: n }, () => ({ name: "Etichetta anagrafica", printer: "etichettatrice", url: link }));
  const uno = { id: "anag1", stato: "stampo", stampa: { jobs: copie(1) } };
  const di = (n) => stessiDi([uno], copie(n), { dest: "qui" }, f.soloBracciale, f.braccialeUrl);
  check(!di(2) && !di(3), "×2 (o ×3) chieste mentre ×1 stampa: un'altra stampa, con le sue copie");
  check(di(1) === uno, "×1 di nuovo (un doppio clic): la stessa stampa");
  const due = { id: "anag2", stato: "stampo", stampa: { jobs: copie(2) } };
  check(stessiDi([due], copie(2), { dest: "qui" }, f.soloBracciale, f.braccialeUrl) === due && !stessiDi([due], copie(1), { dest: "qui" }, f.soloBracciale, f.braccialeUrl),
    "×2 e ×2: una; ×2 e poi ×1: due");
}

console.log(`\n${ko ? "ETICHETTE-FORMA: " + ko + " NON VANNO" : "ETICHETTE-FORMA: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
