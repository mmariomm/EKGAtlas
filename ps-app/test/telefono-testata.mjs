#!/usr/bin/env node
/*
 * La testata del telefono (3.99.2). Dall'iPhone del medico, «Dispositivi» col PC che non risponde: la pillola
 * «PC non raggiungibile · aggiornato alle 17:38» prendeva tutta la riga, il titolo finiva in una colonna larga una
 * lettera (D-i-s-p-o-s-i-t-i-v-i, una per riga) e la testata era alta 700 px. «A volte si vede così.»
 *
 * La regola, su ogni schermata con la testata (Lista, Mappa e Triage, il paziente, Dispositivi, Da fare,
 * Registrazioni, Etichetta, Da rivedere):
 *   - il titolo non scende mai sotto una larghezza leggibile (TIT_MIN): le parole non si spezzano in lettere, e al
 *     più due righe, poi i puntini;
 *   - uno stato del PC che non è il solo pallino (con parole: «Senza rete», «Mi collego…», «PC non raggiungibile ·
 *     aggiornato alle …», «Il PC non risponde», «Il gestionale sul PC è chiuso»…) sta sulla sua riga, sotto, con la
 *     coda; lì va a capo in due righe o finisce coi puntini, e le parole intere sono nel `title`;
 *   - «‹», «Da fare» e ⋯ restano al loro posto, interi nello schermo, 44 pt;
 *   - la testata è alta al più TESTATA_MAX (più la tacca dell'iPhone, env(safe-area-inset-top)).
 * E i fogli del ⋯ con la loro testata («Etichetta anagrafica · …», «💻 <nome del PC>», «Da fare · …») e le schermate
 * piene (l'associazione, il PC in pausa, gli errori): il titolo non si spezza in lettere, niente esce dallo schermo.
 * A 320, 360, 390 e 430 px, chiaro e scuro. L'app ha i caratteri in px (non segue la dimensione del testo di iOS).
 *
 * Le funzioni VERE di public/ponte/app.js (testata, statoPc, statoIcona, azChip, piena) lette dal file, il vero
 * app.css, in Chromium; il resto dell'app finto. Nomi inventati.
 *   node test/telefono-testata.mjs
 *   PSA_PONTE=<cartella con app.js e app.css> PSA_FOTO=<cartella> node test/telefono-testata.mjs   (le schermate)
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RETE_CHIUSA = ["--proxy-server=direct://", "--host-resolver-rules=MAP * 127.0.0.1"];
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PONTE = process.env.PSA_PONTE || join(root, "../public/ponte");
const APP = readFileSync(join(PONTE, "app.js"), "utf8"), CSS = readFileSync(join(PONTE, "app.css"), "utf8");
const FOTO = process.env.PSA_FOTO || "";
const TESTATA_MAX = 112;   // px: la riga del titolo (al più due righe, 56) + la riga dello stato e della coda (al più due righe, 54)
const RIGA_AG = 26;        // px: (dopo la 3.99.4) sul paziente, in più, la riga dell'età e del letto (.ag: 15 px × 1,25 + 7)
const TIT_MIN = 110;       // px: il titolo non è mai più stretto di così (a 320 px restano 132 px fra «‹», «Da fare» e ⋯)
const LARGHEZZE = [320, 360, 390, 430];

let fail = 0, ok = 0;
const check = (c, m) => { if (c) ok++; else { fail++; console.log("  ✗ " + m); } };
const pezzo = (da, a) => { const i = APP.indexOf(da), j = APP.indexOf(a, i + da.length); if (i < 0 || j < 0) throw new Error("non trovato in app.js: " + da); return APP.slice(i, j); };
const riga = (da) => pezzo(da, "\n") + "\n";
const SORG = riga("  const esc = ") + riga("  const hhmm = ") + riga("  const chi = (p) =>") + pezzo("  const ICO = {", "\n  };\n") + "\n  };\n"
  + riga("  const NOME_BASE = ") + riga("  const nomePc = ") + riga("  const paziente = (ep) =>")
  + pezzo("  function azChip() {", "  // la lista: che cosa, quando") + pezzo("  function vedeDati()", "  // (le schermate senza sessione")
  + pezzo("  function piena(", "  // un profilo è un gruppo");

// ---------------------------------------------------------------- i casi
const PC_LUNGO = "Postazione medici Area Alta ambulatorio 2";          // 40 caratteri, il tetto di «Rinomina»
const PC_UNITO = "PostazioneMediciAreaAltaAmbulatorioDue12";           // 40, senza spazi
const PAZ = [
  { ep: "1", nome: "VERDI GIOVANNA", eta: 77, posto: "OBI 2" },
  { ep: "2", nome: "DELL'ACQUAFREDDA BONAVENTURA MARIAGRAZIA", eta: 101, posto: "Codici minori 14", omonimo: true },
  { ep: "3", nome: "ZANETTI-CAVALLARI ERMENEGILDA", eta: 1, posto: "Alta 3", prec: true },
  { ep: "4", nome: "DELL'ACQUAFREDDA BONAVENTURA MARIAGRAZIA", eta: 88, posto: "Codici minori 14", prec: true, omonimo: true },   // (3.99.4: nome lungo, episodio precedente)
];
const SCHERMI = [
  { k: "lista", vista: { nome: "lista", ep: "" }, modo: "lista" },
  { k: "mappa", vista: { nome: "lista", ep: "" }, modo: "mappa" },
  { k: "triage", vista: { nome: "lista", ep: "" }, modo: "triage" },
  { k: "paziente", vista: { nome: "paziente", ep: "1" } },
  { k: "paziente lungo", vista: { nome: "paziente", ep: "2" } },
  { k: "paziente prec", vista: { nome: "paziente", ep: "3" } },
  { k: "paziente prec lungo", vista: { nome: "paziente", ep: "4" } },
  { k: "dispositivi", vista: { nome: "dispositivi", ep: "" } },
  { k: "dafare", vista: { nome: "dafare", ep: "" } },
  { k: "registrazioni", vista: { nome: "registrazioni", ep: "" } },
  { k: "etichetta", vista: { nome: "etichetta", ep: "" } },
  { k: "rivedere", vista: { nome: "rivedere", ep: "" } },
];
const COPIA = new Date(2026, 11, 13, 17, 38).getTime();
// lo stato del PC: S e la rete, come li vede statoIcona
const STATI = [
  { k: "pallino", s: { fase: "pronta", ws: { readyState: 1 }, pari: true, aggiornato: COPIA } },
  { k: "pallino · aggiornato", s: { fase: "pronta", ws: { readyState: 1 }, pari: true, daCopia: COPIA } },
  { k: "Senza rete", rete: false, s: { fase: "pronta", ws: { readyState: 1 }, pari: true } },
  { k: "Senza rete · aggiornato", rete: false, s: { fase: "pc", daCopia: COPIA } },
  { k: "Mi collego…", s: { fase: "collego", daCopia: COPIA } },
  { k: "Ricollego…", s: { fase: "pronta", ws: null, pari: true } },
  { k: "PC non raggiungibile · aggiornato", s: { fase: "pc", daCopia: COPIA } },
  { k: "PC non raggiungibile (pronta)", s: { fase: "pronta", ws: { readyState: 1 }, pari: false } },
  { k: "Il PC non risponde", s: { fase: "pronta", ws: { readyState: 1 }, pari: true, erroreLista: "Il PC non risponde: riprova fra poco" } },
  { k: "Il gestionale sul PC è chiuso", s: { fase: "pronta", ws: { readyState: 1 }, pari: true, daCopia: COPIA, erroreLista: "Il gestionale sul PC è chiuso: aprilo" } },
  { k: "Non collegato · aggiornato", s: { fase: "chiusa", daCopia: COPIA, testoFine: "Sessione chiusa" } },
];
const CODE = [
  { k: "senza coda", g: [] },
  { k: "in attesa", g: ["3 in attesa di connessione"], tono: "warn" },
  { k: "Salvo…", g: ["Salvo… · 2"], tono: "run" },
  { k: "Salvato", g: ["Salvato"], tono: "ok" },
  { k: "non applicata", g: ["1 non applicata"], tono: "err" },
  { k: "coda lunga", g: ["1 non inviata", "2 da inviare al gestionale", "1 non applicata", "3 in attesa · il PC non risponde", `2 in attesa di «${PC_LUNGO}»`], tono: "err" },
];
// i fogli del ⋯ con la loro testata, come li scrive app.js
const FOGLI = [
  `Etichetta anagrafica · ${PAZ[1].nome}`, `💻 ${PC_UNITO}`, `🖨️ ${PC_LUNGO}`, `📌 Da rivedere · ${PAZ[2].nome}`, `Da fare · ${PAZ[1].nome}`, "Modifiche dal telefono",
];
check(/<div class="capo"><b>Etichetta anagrafica · \$\{esc\(p\.breve \|\| p\.nome\)\}<\/b><button type="button" class="chiudi"/.test(APP)
  && /<div class="capo"><b>\$\{x\.tipo === "sta" \? "🖨️" : "💻"\} \$\{chi\}<\/b>/.test(APP), "app.js: i fogli hanno ancora la testata «capo» provata qui");
// le schermate piene (senza sessione): l'associazione, il PC in pausa, gli errori
const PIENE = [
  ["PS Assist sull'iPhone", "<p>Sul PC, nel pannello: ⋯ → iPhone.</p>"],
  [`Rifaccio l'associazione con «${PC_LUNGO}»?`, "<p>Controlla che il codice sia lo stesso sul PC.</p>"],
  [`Aggiungo «${PC_UNITO}»?`, "<p>Gli altri PC restano.</p>"],
  ["Il PC è in pausa", `<p>${"Sul PC è entrato un altro utente nel gestionale: riconferma sul PC, poi tocca Riprova qui sotto. ".slice(0, 120)}</p>`],
  [`«${PC_UNITO}» è associato a un altro telefono`, ""],
  ["PC non raggiungibile", "<p>Il PC è sul ponte ma non risponde: riprovo da solo.</p>"],
];

const PAGINA = `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark"><style>${CSS}</style></head><body><div id="app"></div><script>
(function () {
  const S = {}; let collegando = null, rete = true, gParti = { parti: [], tono: "", fatta: false }, nDf = 0;
  const inLinea = () => rete, nDafare = () => nDf, pinDi = () => null, nPin = () => 0, stampaNo = () => "", staDi = () => "", doveTel = () => "pc";
  const azPerse = (n) => n + " modifiche andranno perse", azAperteDi = () => [], azAperta = () => false, azStato = () => "", azNomePc = (x) => x;
  const gChipParti = () => gParti;
  ${SORG}
  const CORPO = '<main><div class="carta" style="height:120px"></div><div class="carta" style="height:220px;margin-top:12px"></div><div class="carta" style="height:420px;margin-top:12px"></div></main>';
  window.metti = (c) => {
    for (const k of Object.keys(S)) delete S[k];
    Object.assign(S, { fase: "pronta", pazienti: c.pazienti, triage: [], vista: c.vista, modo: c.modo || "lista", mappa: c.modo === "mappa" ? {} : null, coppia: { id: "pc1", nome: c.pc },
      pcs: [{ id: "pc1", nome: c.pc }, { id: "pc2", nome: "Altro PC" }], daCopia: 0, aggiornato: 0, erroreLista: "", ws: null, pari: true, menu: false, appunti: true, testoFine: "",
      azioni: [], viaArma: null }, c.s);
    rete = c.rete !== false; nDf = c.ndf || 0; gParti = { parti: c.g || [], tono: c.tono || "", fatta: false };
    document.getElementById("app").innerHTML = c.foglio != null
      ? '<div class="foglio" role="dialog"><div class="pannello"><div class="capo"><b>' + esc(c.foglio) + '</b><button type="button" class="chiudi">Chiudi</button></div><div class="carta" style="height:200px"></div></div></div>'
      : c.piena ? piena(ICO.pc, c.piena[0], c.piena[1], '<button class="grande">Riprova</button>') : testata() + CORPO;
  };
  // le righe di testo che si vedono dentro el (taglio dei puntini compreso): [testo di ogni riga]
  window.righe = (el) => {
    const out = new Map(), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), r = document.createRange();
    for (let n; (n = w.nextNode());) {
      let clip = n.parentElement;
      while (clip !== el && getComputedStyle(clip).overflow === "visible") clip = clip.parentElement;
      const cb = clip.getBoundingClientRect();
      for (let i = 0; i < n.length; i++) {
        r.setStart(n, i); r.setEnd(n, i + 1);
        const q = [...r.getClientRects()].find((x) => x.width > 0);
        if (!q || q.top >= cb.bottom - 1 || q.bottom <= cb.top + 1 || q.left >= cb.right - 1) continue;   // tagliato via (oltre la seconda riga, o dopo i puntini)
        const y = Math.round((q.top + q.bottom) / 2 / 4);
        out.set(y, (out.get(y) || "") + n.data[i]);
      }
    }
    return [...out.entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  };
  window.misura = () => {
    const vw = innerWidth, box = (el) => { const q = el.getBoundingClientRect(); return { l: q.left, r: q.right, t: q.top, b: q.bottom, w: q.width, h: q.height }; };
    const top = document.querySelector(".top"), out = { vw, sw: document.documentElement.scrollWidth };
    if (top) {
      const tit = top.querySelector(".tit"), st = top.querySelector(".stpc"), t2 = top.querySelector(".top2");
      Object.assign(out, { top: box(top), tit: box(tit), titRighe: righe(tit).filter((x) => x.trim()), titTesto: tit.textContent,
        ico: [...top.querySelectorAll(":scope > .ico")].map((b) => ({ a: b.dataset.a, ...box(b) })),
        st: st && { ...box(st), parole: !!st.querySelector("small") || !st.classList.contains("ok"), sotto: !!st.closest(".top2"), title: st.getAttribute("title") || "", testo: st.textContent.replace(/\\s+/g, " ").trim(),
          righe: righe(st).filter((x) => x.trim()) },
        t2: t2 && box(t2),
        ag: top.querySelector(":scope > .ag") && { ...box(top.querySelector(":scope > .ag")), righe: righe(top.querySelector(":scope > .ag")).filter((x) => x.trim()) },
        chip: top.querySelector(".azchip") && { ...box(top.querySelector(".azchip")), title: top.querySelector(".azchip").getAttribute("title") || "", sotto: !!top.querySelector(".azchip").closest(".top2") } });
    }
    const capo = document.querySelector(".capo");
    if (capo) out.capo = { b: box(capo.querySelector("b")), righe: righe(capo.querySelector("b")).filter((x) => x.trim()), x: box(capo.querySelector(".chiudi")) };
    const h1 = document.querySelector(".piena h1");
    if (h1) out.h1 = { ...box(h1), righe: righe(h1).filter((x) => x.trim()) };
    return out;
  };
})();
</script></body></html>`;

const browser = await (async () => {
  const exe = process.env.CHROMIUM_PATH || ["/opt/pw-browsers/chromium-1243/chrome-linux64/chrome", "/opt/pw-browsers/chromium-1243/chrome-linux/chrome", "/opt/pw-browsers/chromium"]
    .find((p) => { try { return readFileSync(p) && true; } catch { return false; } });
  return chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: [...RETE_CHIUSA, ...(process.env.PSA_CHROMIUM_ARGS || "").split(/\s+/).filter(Boolean)] });
})();

// (una riga che è una lettera o una cifra sola: una parola spezzata in lettere. Un «⚠» o un «?» da soli no)
const unaLettera = (rr) => rr.filter((x) => /^[\p{L}\p{N}]$/u.test(x.replace(/[\s…]/g, "")));
let casi = 0;
const visti = new Set();
const segna = (chiave, c, m) => { if (!c && visti.has(chiave)) { fail++; return; } if (!c) visti.add(chiave); check(c, m); };
// (dopo la 3.99.4) l'età e il letto: dei rossi qui sopra si stampa solo il primo per schermata; questo conto li dice
// tutti, larghezza per larghezza (e per paziente), anche quando sono zero — così un giro dice dove si taglia
const etaConto = new Map();   // "320px" → { casi, ko, pazienti: Set }
const posAg = new Map();      // tema·larghezza·schermata → dove stanno il titolo e la riga dell'età, la prima volta
for (const tema of ["light", "dark"]) {
  for (const vw of LARGHEZZE) {
    const context = await browser.newContext({ viewport: { width: vw, height: 844 }, colorScheme: tema, deviceScaleFactor: FOTO ? 3 : 1 });
    const page = await context.newPage();
    await page.route("https://telefono.prova/**", (r) => r.fulfill({ status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: PAGINA }));
    await page.goto("https://telefono.prova/");
    for (const sc of SCHERMI) for (const st of STATI) for (const coda of CODE) for (const pc of [PC_LUNGO, PC_UNITO]) {
      if (pc === PC_UNITO && !["dispositivi", "lista"].includes(sc.k)) continue;   // (il nome del PC si vede lì)
      const c = { vista: sc.vista, modo: sc.modo, pazienti: PAZ, pc, s: st.s, rete: st.rete, g: coda.g, tono: coda.tono, ndf: 12 };
      await page.evaluate((x) => window.metti(x), c);
      const m = await page.evaluate(() => window.misura());
      casi++;
      const dove = `[${tema} ${vw}px · ${sc.k} · ${st.k} · ${coda.k}${pc === PC_UNITO ? " · nome unito" : ""}]`;
      if (!m.top) { segna("vuota", false, `${dove} nessuna testata`); continue; }
      const hMax = TESTATA_MAX + (sc.k.startsWith("paziente") ? RIGA_AG : 0);
      segna(`h:${sc.k}`, m.top.h <= hMax, `${dove} la testata è alta ${Math.round(m.top.h)} px (al più ${hMax})`);
      segna(`w:${sc.k}`, !m.titTesto.trim() || m.tit.w >= TIT_MIN, `${dove} il titolo è largo ${Math.round(m.tit.w)} px (almeno ${TIT_MIN}): «${m.titTesto}»`);
      segna(`r:${sc.k}`, m.titRighe.length <= 2, `${dove} il titolo in ${m.titRighe.length} righe (al più 2): ${JSON.stringify(m.titRighe)}`);
      segna(`1:${sc.k}`, !unaLettera(m.titRighe).length, `${dove} una riga del titolo è una lettera sola: ${JSON.stringify(m.titRighe)}`);
      // (3.99.4) sul paziente l'età e il letto si vedono SEMPRE, interi (il nome si accorcia coi puntini): con due
      // omonimi è l'età che li distingue — anche a 320 px, col nome lungo e con «Episodio precedente»
      // (dopo la 3.99.4) l'età e il letto stanno nella riga sotto il nome (.ag), larga quanto la testata: interi, e
      // a capo al più fra l'uno e l'altro; il nome resta, almeno l'inizio, nella riga del titolo
      if (sc.k.startsWith("paziente")) {
        const p = PAZ.find((x) => x.ep === sc.vista.ep), ag = `${p.eta === 1 ? "1 anno" : `${p.eta} anni`} · ${p.posto}`;
        const visto = [...m.titRighe, ...(m.ag ? m.ag.righe : [])].join(" ").replace(/\s+/g, " ");
        const buono = visto.includes(ag), w = `${vw}px`;
        if (!etaConto.has(w)) etaConto.set(w, { casi: 0, ko: 0, pazienti: new Set() });
        const ec = etaConto.get(w); ec.casi++; if (!buono) { ec.ko++; ec.pazienti.add(sc.k); }
        segna(`eta:${sc.k}`, buono, `${dove} l'età e il letto («${ag}») interi: ${JSON.stringify(m.titRighe)} + ${JSON.stringify(m.ag ? m.ag.righe : null)}`);
        const nome0 = (m.titRighe[0] || "").replace(/^⚠\s*/, "");
        segna(`nm:${sc.k}`, nome0.length >= 3 && p.nome.startsWith(nome0.slice(0, 3)), `${dove} il nome (almeno l'inizio, poi i puntini) nella prima riga del titolo: ${JSON.stringify(m.titRighe)}`);
        // la riga dell'età sotto la riga del titolo e delle icone (mai sopra), dentro la testata, sopra la riga dello stato
        const giu = Math.max(m.tit.b, ...m.ico.map((b) => b.b));
        segna(`agp:${sc.k}`, !!m.ag && m.ag.t >= giu - 0.5 && m.ag.b <= m.top.b + 0.5 && (!m.t2 || m.t2.t >= m.ag.b - 0.5) && m.ag.r <= vw + 0.5,
          `${dove} la riga dell'età e del letto sotto il titolo e le icone, sopra la riga dello stato, dentro la testata: ${JSON.stringify(m.ag && [Math.round(m.ag.t), Math.round(m.ag.b)])} (titolo e icone fino a ${Math.round(giu)}${m.t2 ? `, stato da ${Math.round(m.t2.t)}` : ""})`);
        // e non salta: in ogni stato e con ogni coda, il titolo e la riga dell'età allo stesso posto
        const kp = `${tema}·${vw}·${sc.k}`, ora = m.ag ? [Math.round(m.tit.t), Math.round(m.ag.t)] : null;
        if (!posAg.has(kp)) posAg.set(kp, ora);
        segna(`agj:${sc.k}`, JSON.stringify(posAg.get(kp)) === JSON.stringify(ora), `${dove} il titolo e la riga dell'età allo stesso posto in ogni stato: ${JSON.stringify(ora)} (prima ${JSON.stringify(posAg.get(kp))})`);
      }
      const dentro = m.ico.every((b) => b.l >= -0.5 && b.r <= vw + 0.5 && b.w >= 44 - 0.5 && b.h >= 44 - 0.5);
      const attesi = (sc.k.startsWith("paziente") || !["lista", "mappa", "triage"].includes(sc.k) ? 1 : 0) + (sc.k === "dafare" ? 0 : 1) + 1;
      segna(`b:${sc.k}`, dentro && m.ico.length === attesi, `${dove} «‹», «Da fare» e ⋯ interi nello schermo e da 44 pt: ${JSON.stringify(m.ico.map((b) => [b.a, Math.round(b.l), Math.round(b.r), Math.round(b.w), Math.round(b.h)]))}`);
      segna(`x:${sc.k}`, m.sw <= vw, `${dove} niente esce di lato (la pagina è larga ${m.sw} px)`);
      if (m.st) {
        segna(`s:${st.k}`, m.st.l >= -0.5 && m.st.r <= vw + 0.5, `${dove} lo stato del PC dentro lo schermo (${Math.round(m.st.l)}–${Math.round(m.st.r)})`);
        if (m.st.parole) {
          segna(`ss:${st.k}`, m.st.sotto && m.st.t >= m.tit.b - 8, `${dove} lo stato con le parole («${m.st.testo}») sta sulla riga sotto il titolo`);
          segna(`sr:${st.k}`, m.st.righe.length <= 2 && !unaLettera(m.st.righe).length, `${dove} lo stato in al più due righe: ${JSON.stringify(m.st.righe)}`);
          segna(`st:${st.k}`, m.st.title.replace(/\s+/g, " ") === m.st.testo, `${dove} le parole intere dello stato nel title: «${m.st.title}» / «${m.st.testo}»`);
        } else segna(`sp:${st.k}`, !m.st.sotto && m.st.w <= 48, `${dove} il solo pallino resta sulla riga del titolo`);
      }
      if (m.chip) segna(`c:${coda.k}`, m.chip.sotto && m.chip.l >= -0.5 && m.chip.r <= vw + 0.5 && m.chip.h >= 44 - 0.5 && !!m.chip.title, `${dove} la coda sulla riga sotto, dentro lo schermo, 44 pt, il title (${Math.round(m.chip.l)}–${Math.round(m.chip.r)})`);
      if (m.t2) segna(`t2:${sc.k}`, m.t2.r <= vw + 0.5 && m.t2.b <= m.top.b + 0.5, `${dove} la riga dello stato e della coda dentro la testata`);
    }
    for (const f of FOGLI) {
      await page.evaluate((x) => window.metti(x), { foglio: f, vista: { nome: "lista" }, pazienti: PAZ, pc: PC_LUNGO, s: {} });
      const m = await page.evaluate(() => window.misura());
      const dove = `[${tema} ${vw}px · foglio «${f}»]`;
      check(m.capo.b.w >= TIT_MIN && m.capo.righe.length <= 2 && !unaLettera(m.capo.righe).length, `${dove} il titolo del foglio: largo ${Math.round(m.capo.b.w)} px, ${JSON.stringify(m.capo.righe)}`);
      check(m.capo.x.r <= vw + 0.5 && m.capo.x.w >= 44 && m.capo.x.h >= 44 && m.sw <= vw, `${dove} «Chiudi» intero e da 44 pt, niente fuori dallo schermo`);
    }
    for (const p of PIENE) {
      await page.evaluate((x) => window.metti(x), { piena: p, vista: { nome: "lista" }, pazienti: null, pc: PC_LUNGO, s: {} });
      const m = await page.evaluate(() => window.misura());
      check(m.h1.l >= 0 && m.h1.r <= vw + 0.5 && m.sw <= vw && !unaLettera(m.h1.righe).length, `[${tema} ${vw}px · «${p[0]}»] il titolo dentro lo schermo, mai una lettera per riga: ${JSON.stringify(m.h1.righe)}`);
    }
    if (FOTO && vw === 390 || FOTO && vw === 320 && tema === "dark") {
      mkdirSync(FOTO, { recursive: true });
      const foto = async (nome, c) => { await page.evaluate((x) => window.metti(x), c); const h = await page.evaluate(() => document.querySelector(".top").getBoundingClientRect().height);
        await page.screenshot({ path: join(FOTO, nome), clip: { x: 0, y: 0, width: vw, height: Math.min(844, Math.ceil(h) + 150) } }); };
      const base = { pazienti: PAZ, pc: "PC alta", ndf: 3 };
      if (vw === 390) {
        await foto(`dispositivi-pc-non-raggiungibile-390-${tema}.png`, { ...base, vista: { nome: "dispositivi" }, s: STATI[6].s });
        await foto(`paziente-senza-rete-coda-390-${tema}.png`, { ...base, vista: { nome: "paziente", ep: "2" }, s: STATI[3].s, rete: false, g: CODE[1].g, tono: "warn" });
        await foto(`lista-gestionale-chiuso-390-${tema}.png`, { ...base, pc: PC_LUNGO, vista: { nome: "lista" }, s: STATI[9].s, g: CODE[5].g, tono: "err" });
      } else await foto(`dafare-mi-collego-320-dark.png`, { ...base, vista: { nome: "dafare" }, s: STATI[4].s, g: CODE[2].g, tono: "run" });
    }
    await context.close();
  }
}
await browser.close();
console.log(`\nl'età e il letto interi, sul paziente, per larghezza: ${[...etaConto].map(([w, x]) => `${w} ${x.ko ? `✗ ${x.ko}/${x.casi} (${[...x.pazienti].join(", ")})` : `✓ ${x.casi}`}`).join(" · ")}`);
console.log(`\ntelefono-testata: ${casi} testate (${SCHERMI.length} schermate × ${STATI.length} stati × ${CODE.length} code, ${LARGHEZZE.join("/")} px, chiaro e scuro), più fogli e schermate piene`);
console.log(fail ? `✗ ${fail} controlli rossi (${ok} verdi)` : `TESTATA: TUTTO OK (${ok} controlli)`);
process.exit(fail ? 1 : 0);
