#!/usr/bin/env node
/*
 * I tasti (3.98.6). Dal PC vero: «a ogni tasto un ritardo, e il Bloc Maiusc si azzera; anche nella terapia,
 * perché cerca». Qui, in Chromium col content script costruito (e il catalogo ICD-10 vero), ogni campo dove il
 * medico scrive, scritto tasto per tasto a 12 tasti al secondo:
 *   - il campo resta lo STESSO elemento, il testo è esattamente quello scritto (maiuscole comprese), il cursore
 *     in fondo, e nessuno di noi ha toccato il fuoco, il cursore o il valore;
 *   - nessuna ricerca prima di mezzo secondo di pausa, una sola dopo; e intanto «Cerco…» nell'elenco;
 *   - una risposta per un testo vecchio non si mostra (né si scrive nel campo);
 *   - gli ascolti sulla pagina del gestionale: quanto costano a ogni tasto, su una pagina grande (paziente-1,
 *     la pagina vera di esempio, con la Tabella esami e l'anteprima delle icone accese). Il tetto: mediana
 *     sotto 1 ms e il tasto peggiore sotto 8 ms, nei gestori; nessuna lettura della pagina (querySelector,
 *     getBoundingClientRect, getComputedStyle) dentro un gestore; al più una scrittura nella memoria del browser
 *     al secondo;
 *   - e il campo del telefono: rifaiTenendo di public/ponte/app.js, che tiene il campo mentre tutto il foglio si
 *     ridisegna (su iOS un campo rifatto spegne il Maiusc e il Bloc Maiusc, e la tastiera scende).
 *   node test/tasti.mjs         (prima: npm run build)
 *   PSA_CONTENT=<un'altra build> node test/tasti.mjs   (per provare il prima)
 */
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createMock } from "./gestionale-vero.mjs";

// (mai la rete vera: nessun proxy, ogni nome risolto in locale — il gestionale finto passa dalle route di Playwright)
const RETE_CHIUSA = ["--proxy-server=direct://", "--host-resolver-rules=MAP * 127.0.0.1"];
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT = process.env.PSA_CONTENT || join(root, "extension/content.js");
readFileSync(CONTENT);
const ICD = readFileSync(join(root, "extension/icd10/icd10-im.json"), "utf8");
const APP = readFileSync(join(root, "../public/ponte/app.js"), "utf8");
const PAZ1 = readFileSync(join(root, "esempi-gestionale/paziente-1.html"), "latin1").replace(/<title>[^<]*<\/title>/, "<title>ROSSI MARIO</title>");
const URL_P1 = "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=700001";
const FURO = "Furosemide 20MG ev";
const RITMO = 83;   // ms fra un tasto e l'altro: 12 al secondo
const SOLO = (process.argv[2] || "").toLowerCase();

let fail = 0;
const check = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };

// ---- gli strumenti, prima di tutto: il tempo dei gestori dei tasti, e quello che fanno al campo e alla pagina
function strumenti() {
  const K = (window.__K = { on: false, idx: -1, ms: [], els: [], tocchi: [], dentro: 0, letture: 0, scritture: 0 });
  const add = EventTarget.prototype.addEventListener, rem = EventTarget.prototype.removeEventListener;
  const fondo = (a) => { while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; };
  add.call(window, "keydown", () => { if (!K.on) return; K.idx++; K.ms[K.idx] = 0; K.els.push(fondo(document.activeElement)); }, true);
  const TIPI = new Set(["keydown", "keypress", "keyup", "input", "beforeinput"]);
  const mappa = new WeakMap();
  EventTarget.prototype.addEventListener = function (t, f, o) {
    if (TIPI.has(t) && typeof f === "function") {
      let w = mappa.get(f);
      if (!w) {
        w = function (e) {
          const t0 = performance.now();
          K.dentro++;
          try { return f.call(this, e); } finally {
            K.dentro--;
            if (K.on && K.idx >= 0) K.ms[K.idx] += performance.now() - t0;
          }
        };
        mappa.set(f, w);
      }
      return add.call(this, t, w, o);
    }
    return add.call(this, t, f, o);
  };
  EventTarget.prototype.removeEventListener = function (t, f, o) { return rem.call(this, t, (f && mappa.get(f)) || f, o); };
  const nome = (x) => x.id || x.name || x.className || x.tagName;
  for (const P of [HTMLInputElement.prototype, HTMLTextAreaElement.prototype]) {
    const d = Object.getOwnPropertyDescriptor(P, "value");
    Object.defineProperty(P, "value", { ...d, set(v) { if (K.on) K.tocchi.push("value=:" + nome(this)); return d.set.call(this, v); } });
    for (const m of ["setSelectionRange", "select", "setRangeText"]) {
      const o = P[m];
      P[m] = function (...a) { if (K.on) K.tocchi.push(m + ":" + nome(this)); return o.apply(this, a); };
    }
  }
  for (const m of ["focus", "blur"]) {
    const o = HTMLElement.prototype[m];
    HTMLElement.prototype[m] = function (...a) { if (K.on) K.tocchi.push(m + ":" + nome(this)); return o.apply(this, a); };
  }
  // le letture della pagina e le scritture nella memoria, dentro un gestore di un tasto
  const conta = (P, m, k) => { const o = P[m]; P[m] = function (...a) { if (K.on && K.dentro) K[k]++; return o.apply(this, a); }; };
  conta(Document.prototype, "querySelectorAll", "letture"); conta(Document.prototype, "querySelector", "letture");
  conta(Element.prototype, "querySelectorAll", "letture"); conta(Element.prototype, "getBoundingClientRect", "letture");
  conta(window, "getComputedStyle", "letture");
  const si = Storage.prototype.setItem;
  K.chiavi = [];
  // (quelle di un tasto: dentro un suo gestore, o il segno dell'ultimo tocco che i tasti tengono aggiornato — le altre
  // sono dei giri di sempre del pannello, a tempo, che non c'entrano coi tasti)
  Storage.prototype.setItem = function (...a) { if (K.on && (K.dentro || /tocco/.test(a[0]))) { K.scritture++; K.chiavi.push(a[0]); } return si.apply(this, a); };
}

// un'estensione finta: il catalogo ICD-10 vero, la Terapia del telefono dal PC (lettura, e la tendina che risponde tardi)
function chromeFinto({ icd, seme }) {
  const opz = { um: [{ v: "1", t: "mg" }, { v: "2", t: "ml" }], via: [{ v: "2", t: "ev" }, { v: "3", t: "im" }], dil: [], bisogno: "" };
  // (3.99.4) le scatole della riga nuova, come le legge il PC (campiRigaTer)
  const campi = [{ k: "DESCRIZIONE", l: "Descrizione", tipo: "testo", max: 200, val: "" }, { k: "QUANTITA", l: "Quantità", tipo: "testo", max: 10, val: "" },
    { k: "UM", l: "UM", tipo: "tendina", opz: opz.um, vuota: true, val: null }, { k: "SOMMINISTRAZIONE_VIA", l: "Via", tipo: "tendina", opz: opz.via, vuota: true, val: null },
    { k: "FREQUENZA", l: "Frequenza", tipo: "testo", max: 4, val: "" }];
  const pref = [{ descr: "FUROSEMIDE 20 MG/2 ML FL", codice: "F1", qta: "20", um: opz.um[0], via: opz.via[0], n: 3, ts: 1 },
    { descr: "KETOROLAC 30 MG/ML FL", codice: "K1", qta: "30", um: opz.um[0], via: opz.via[1], n: 2, ts: 1 }];
  window.__cerche = [];
  const risposta = (m) => {
    if (m.t === "icd10") return { ok: true, testo: icd };
    if (m.t === "schedaNostra") return { ok: true, nostra: false };
    if (m.t === "ponteTerapiaDalPc" && m.d && m.d.cmd === "terapie") return { ok: true, dati: { ep: m.d.ep, righe: [], opz, campi, letto: Date.now(), pref } };
    if (m.t === "ponteTerapiaDalPc" && m.d && m.d.cmd === "terapiaCerca") { window.__cerche.push(m.d.q); return { ok: true, dati: { voci: [m.d.q.toUpperCase() + " 10 MG FL"] }, tardi: 900 }; }
    return { ok: false };
  };
  window.chrome = { runtime: { id: "finta", lastError: undefined, getURL: (p) => "chrome-extension://finta/" + p,
    sendMessage(m, cb) { const r = risposta(m); setTimeout(() => { if (typeof cb === "function") cb(r); }, (r && r.tardi) || 5); },
    onMessage: { addListener() {} } } };
  try {
    if (!localStorage.getItem("psassist:win.v1")) localStorage.setItem("psassist:win.v1", JSON.stringify({ x: 0.5, y: 0.01, w: 0.49, h: 0.97 }));
    if (!localStorage.getItem("psassist:forma.v1")) localStorage.setItem("psassist:forma.v1", JSON.stringify("affianca"));
    sessionStorage.setItem("psassist:navPannello.v1", JSON.stringify(Date.now()));
    for (const [k, v] of Object.entries(seme || {})) if (!localStorage.getItem("psassist:" + k)) localStorage.setItem("psassist:" + k, JSON.stringify(v));
  } catch { /* niente */ }
}

const browser = await (async () => {
  const exe = process.env.CHROMIUM_PATH || ["/opt/pw-browsers/chromium-1243/chrome-linux64/chrome", "/opt/pw-browsers/chromium-1243/chrome-linux/chrome", "/opt/pw-browsers/chromium"]
    .find((p) => { try { return readFileSync(p) && true; } catch { return false; } });
  return chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: [...RETE_CHIUSA, ...(process.env.PSA_CHROMIUM_ARGS || "").split(/\s+/).filter(Boolean)] });
})();

async function pagina({ seme = {}, servi = null } = {}) {
  const mock = createMock({});
  const context = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  context.setDefaultTimeout(8000);
  await context.addInitScript(strumenti);
  await context.addInitScript(chromeFinto, { icd: ICD, seme });
  await context.route("https://smarthealth.multimedica.it/**", async (route) => {
    const req = route.request();
    if (servi) { const b = servi(req.url()); if (b != null) return route.fulfill({ status: 200, headers: { "content-type": "text/html; charset=windows-1252" }, body: Buffer.from(b, "latin1") }); }
    let out = mock.handle({ method: req.method(), url: req.url(), bodyBuffer: req.postDataBuffer() });
    let hops = 0;
    while (out.status === 302 && hops++ < 5) out = mock.handle({ method: "GET", url: new URL(out.headers.location, req.url()).href });
    try { await route.fulfill({ status: out.status, headers: out.headers, body: out.body }); } catch { /* andata */ }
  });
  const page = await context.newPage();
  page.on("load", async () => { try { await page.addScriptTag({ path: CONTENT }); } catch { /* navigazione */ } });
  if (process.env.TASTI_DEBUG) page.on("pageerror", (e) => console.log("    [pagina]", e.message));
  return { context, page, mock };
}
const P1 = (u) => (/EPISODIO_ID=700001/.test(u) && /PsoEpisodioClinicoAmbulatorio/.test(u) ? PAZ1 : null);
const $p = (page, sel) => page.locator(`#psassist-host ${sel}`);
const T = (page, sel) => page.locator(`[data-psassist="tabella"] ${sel}`);
async function apri(page) {
  await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached", timeout: 10000 });
  if (!(await $p(page, ".card").count())) await $p(page, "#expand").click();
  await $p(page, ".card").waitFor();
}
async function blocco(nome, fn) {
  if (SOLO && !nome.toLowerCase().includes(SOLO)) return;
  console.log(nome);
  try { await fn(); } catch (e) { check(false, "si è fermato: " + String(e.message || e).split("\n")[0]); }
}

// Il campo (una funzione che lo trova nella pagina), già col fuoco: si scrive tasto per tasto, e si guarda.
// `elenco` (facoltativo): dove compaiono i risultati — si contano le volte che si rifà, prima e dopo la pausa.
async function scrivi(page, { campo, testo = FURO, elenco = null, prima = "" }) {
  await page.evaluate(([c, e]) => {
    const K = window.__K;
    window.__campo = (0, eval)(`(${c})`)();
    Object.assign(K, { on: true, idx: -1, ms: [], els: [], tocchi: [], letture: 0, scritture: 0 });
    window.__rifatti = 0;
    window.__osserva?.disconnect();
    const box = e && (0, eval)(`(${e})`)();
    if (box) {
      // una ricerca che arriva = un elenco rifatto con qualcosa che non è «Cerco…»
      window.__osserva = new MutationObserver((rr) => { if (rr.some((r) => [...r.addedNodes].some((n) => n.nodeType === 1 && !/cerco/.test(n.className || "")))) window.__rifatti++; });
      window.__osserva.observe(box, { childList: true });
    }
  }, [campo.toString(), elenco && elenco.toString()]);
  await page.keyboard.type(testo, { delay: RITMO });
  const subito = await page.evaluate(() => window.__rifatti);
  await page.waitForTimeout(300);
  const a300 = await page.evaluate(() => ({ n: window.__rifatti, cerco: /Cerco…/.test(document.body.innerText + [...document.querySelectorAll("*")].filter((x) => x.shadowRoot).map((x) => x.shadowRoot.textContent).join(" ")) }));
  await page.waitForTimeout(700);
  return page.evaluate(([c, testo, prima, subito, a300]) => {
    const K = window.__K;
    K.on = false;
    const el = (0, eval)(`(${c})`)(), ms = K.ms.slice().sort((a, b) => a - b);
    return { stesso: el === window.__campo && new Set(K.els).size === 1 && K.els[0] === el, valore: el.value, giusto: el.value === prima + testo,
      cursore: el.selectionStart === el.value.length && el.selectionEnd === el.value.length,
      tocchi: [...new Set(K.tocchi)], mediana: ms[Math.floor(ms.length / 2)] || 0, peggio: ms[ms.length - 1] || 0, tasti: K.ms.length,
      letture: K.letture, scritture: K.scritture, chiavi: K.chiavi, els: K.els.length, distinti: new Set(K.els).size, primoUguale: K.els[0] === el, campoUguale: el === window.__campo, subito, a300: a300.n, cerco300: a300.cerco, dopo: window.__rifatti };
  }, [campo.toString(), testo, prima, subito, a300]);
}
const detto = (r) => `(stesso ${r.stesso}, «${r.valore.slice(-40)}», tocchi ${JSON.stringify(r.tocchi)}, mediana ${r.mediana.toFixed(2)} ms, peggio ${r.peggio.toFixed(2)} ms)`;
// (`altri`: i tocchi su ALTRI campi che sono il comportamento voluto — «Farmaci»: la Dose segue la descrizione, 3.99.4 —;
// sul campo in cui si scrive, mai niente)
function campoIntatto(nome, r, { altri = null } = {}) {
  check(r.stesso && r.giusto && r.cursore && !r.tocchi.filter((t) => !(altri && altri.test(t))).length,
    `${nome}: scritto «${FURO}» tasto per tasto — lo stesso campo, il testo esatto (maiuscole comprese), il cursore in fondo, niente toccato da noi ${detto(r)}`);
}
function unaRicerca(nome, r) {
  check(r.subito === 0 && r.a300 === 0 && r.dopo === 1,
    `${nome}: nessuna ricerca mentre scrive né 300 ms dopo l'ultimo tasto, una sola dopo la pausa (scrivendo ${r.subito}, a 300 ms ${r.a300}, dopo ${r.dopo})`);
}

const SR = (id) => `() => document.getElementById("psassist-host").shadowRoot.getElementById("${id}")`;
const TB = (id) => `() => document.querySelector('[data-psassist="tabella"]').shadowRoot.getElementById("${id}")`;

await blocco("Richieste · la casella «Quesito o esame…» (nel pannello)", async () => {
  const { context, page, mock } = await pagina();
  await page.goto(mock.patientUrl);
  await apri(page);
  await $p(page, '[data-seg="richieste"]').click();
  await $p(page, "#q").click();
  const campo = new Function(`return ${SR("q")}`)();
  campoIntatto("«Quesito o esame…»", await scrivi(page, { campo }));
  // un esame scritto: la tendina dopo la pausa, una volta; la casella resta quella
  await $p(page, "#q").fill("");
  await $p(page, "#q").click();
  const r = await scrivi(page, { campo, testo: "PROTEINA C", elenco: new Function(`return () => document.getElementById("psassist-host").shadowRoot.querySelector(".qac")`)() });
  unaRicerca("«PROTEINA C»: la tendina degli esami", r);
  check(r.stesso && r.giusto && (await $p(page, "#qdrop .acitem").count()) > 0, "…e la tendina c'è, sotto la stessa casella");
  await context.close();
});

await blocco("Diagnosi ICD-10 (nel pannello, il catalogo vero)", async () => {
  const { context, page, mock } = await pagina();
  await page.goto(mock.patientUrl);
  await apri(page);
  await $p(page, '[data-seg="dimissioni"]').click();
  await $p(page, "#icdq").click();
  await page.waitForTimeout(1500);   // (il catalogo arriva al primo fuoco)
  const campo = new Function(`return ${SR("icdq")}`)(), elenco = new Function(`return ${SR("icdris")}`)();
  const r = await scrivi(page, { campo, elenco });
  campoIntatto("«Diagnosi ICD-10…»", r);
  unaRicerca("la ricerca nel catalogo", r);
  check(r.cerco300, "mentre aspetta la pausa, nell'elenco «Cerco…»");
  // una ricerca per un testo vecchio non si mostra: «frattura», una pausa corta, « femore»
  await $p(page, "#icdq").fill("");
  await $p(page, "#icdq").click();
  await page.keyboard.type("frattura", { delay: RITMO });
  await page.waitForTimeout(300);
  const r2 = await scrivi(page, { campo, testo: " femore", prima: "frattura", elenco });
  const righe = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll("#icdris .icdr")].map((x) => x.textContent.toLowerCase()));
  check(r2.giusto && r2.dopo === 1 && righe.length > 0 && righe.every((t) => /femor/.test(t) && /frattur/.test(t)),
    `«frattura», 300 ms, « femore»: una ricerca sola, per «frattura femore» (rifatto ${r2.dopo}, ${righe.length} voci)`);
  await context.close();
});

await blocco("Diagnosi nella pagina di dimissione (il campo accanto alla casella)", async () => {
  const riga = (n, cap) => `<tr><td class="AFCFieldCaptionTD" nowrap="">${cap}</td><td class="AFCDataTD" colspan="2" nowrap=""><input id="DIAGNOSI_${n}" class="AFCInput" value="" size="8" name="DIAGNOSI_${n}">&nbsp;<input id="DIAGNOSI_${n}_DESCR" class="AFCInput" value="" readonly="" size="50" name="DIAGNOSI_${n}_DESCR"><input type="hidden" name="DIAGNOSI_ID_${n}" value="" id="DIAGNOSI_ID_${n}"></td></tr>`;
  const PAG = `<html><head><meta http-equiv="Content-Type" content="text/html; charset=windows-1252"><title>ROSSI MARIO</title></head><body>
    <form name="ConclusioneEpisodio" id="ConclusioneEpisodio" method="post" action="menuPsoEpisodio.do?ccsForm=ConclusioneEpisodio:Edit&MVPG=PsoEpisodioConclusioneModificaSiss&EPISODIO_ID=999001" onsubmit="return false;"><table>
    <tr><td class="AFCFieldCaptionTD">Diagnosi</td><td class="AFCDataTD"><textarea name="DIAGNOSI" id="DIAGNOSI">testo libero</textarea></td></tr>${riga(1, "Diagnosi Principale * ")}${riga(2, "Diagnosi Secondaria ")}</table></form></body></html>`;
  const { context, page } = await pagina({ seme: { "diagPagina.v1": true }, servi: (u) => (/PsoEpisodioConclusioneModificaSiss/.test(u) ? PAG : null) });
  await page.goto("https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioConclusioneModificaSiss&EPISODIO_ID=999001");
  await page.waitForSelector('[data-psassist="diagnosi"]', { state: "attached", timeout: 10000 });
  await page.locator("#psassist-diagpag-1 .dpq").click();
  await page.waitForTimeout(1500);
  const campo = () => document.getElementById("psassist-diagpag-1").shadowRoot.querySelector(".dpq");
  const elenco = () => document.getElementById("psassist-diagpag-1").shadowRoot.querySelector(".dpt");
  const r = await scrivi(page, { campo, elenco });
  campoIntatto("il campo della dimissione", r);
  unaRicerca("la sua tendina", r);
  await context.close();
});

await blocco("⋯ → Terapia (nel pannello)", async () => {
  const { context, page, mock } = await pagina();
  await page.goto(mock.patientUrl);
  await apri(page);
  await $p(page, "#menubtn").click();
  await $p(page, "#termenu").click();
  await $p(page, "#terq").click();
  const r = await scrivi(page, { campo: new Function(`return ${SR("terq")}`)() });
  campoIntatto("«Cerca un farmaco…»", r);
  check(/FUROSEMIDE 20MG EV/.test(await $p(page, "#ternuovo").innerText().catch(() => "")), "…e sotto, «＋ «FUROSEMIDE 20MG EV»: inserito così» (il testo nel campo resta com'è scritto)");
  await context.close();
});

await blocco("Da fare e Dimissioni (nel pannello)", async () => {
  const { context, page, mock } = await pagina();
  await page.goto(mock.patientUrl);
  await apri(page);
  await $p(page, '[data-seg="richieste"]').click();
  await $p(page, "[data-df]").first().click();
  await $p(page, "#dfin").waitFor();
  campoIntatto("«+ nota» del Da fare", await scrivi(page, { campo: new Function(`return ${SR("dfin")}`)() }));
  await page.keyboard.press("Escape");
  await $p(page, '[data-seg="dimissioni"]').click();
  await $p(page, "[data-dedit]").first().click();
  await $p(page, "#dimarea").click();
  const prima = await page.evaluate(() => { const t = document.getElementById("psassist-host").shadowRoot.getElementById("dimarea"); t.setSelectionRange(t.value.length, t.value.length); return t.value; });
  campoIntatto("il testo di un foglio di dimissione", await scrivi(page, { campo: new Function(`return ${SR("dimarea")}`)(), prima }));
  // la bozza: dopo l'ultimo tasto, una volta (non a ogni tasto)
  const bozza = await page.evaluate(() => Object.keys(sessionStorage).filter((k) => /dimdraft\./.test(k)).map((k) => sessionStorage.getItem(k)).join(""));
  check(bozza.includes(FURO), "…e la bozza c'è, scritta dopo l'ultimo tasto");
  await context.close();
});

// (3.99.0) i gesti dopo le lettere non aspettano la pausa: Esc e F2 si fermano alla finestra (prima della radice
// del pannello), e il ridisegno che ne segue è subito
await blocco("Esc e F2 subito, anche appena scritto", async () => {
  const { context, page, mock } = await pagina();
  await page.goto(mock.worklistUrl);
  await apri(page);
  await $p(page, "#tbcerca").click();
  await page.keyboard.type("ros", { delay: RITMO });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  check((await $p(page, "#pzcerca").count()) === 0 && (await $p(page, ".card").count()) === 1, "Esc appena scritto nel filtro: il filtro se ne va subito, la finestra resta");
  await $p(page, "#tbcerca").click();
  await page.keyboard.type("ro", { delay: RITMO });
  await page.keyboard.press("F2");
  await page.waitForTimeout(150);
  check((await $p(page, ".card").count()) === 0, "F2 appena scritto: la finestra si richiude subito");
  await context.close();
});

await blocco("La Tabella esami nella pagina: Richieste e Farmaci", async () => {
  const { context, page } = await pagina({ seme: { "tabEsami.v1": true, "tabEsami.fissa.v1": true }, servi: P1 });
  await page.goto(URL_P1);
  await page.waitForSelector('[data-psassist="tabella"] .tb', { state: "attached", timeout: 10000 });
  await T(page, '[data-tbtab="richieste"]').click();
  await T(page, "#q").click();
  const q = new Function(`return ${TB("q")}`)();
  campoIntatto("Tabella · «Quesito o esame…»", await scrivi(page, { campo: q }));
  await T(page, "#q").fill("");
  await T(page, "#q").click();
  const r = await scrivi(page, { campo: q, testo: "PROTEINA C", elenco: () => document.querySelector('[data-psassist="tabella"]').shadowRoot.querySelector(".qac") });
  unaRicerca("Tabella · la tendina degli esami", r);
  check(r.stesso && (await T(page, "#qdrop .acitem").count()) > 0, "…sotto la stessa casella");
  // Farmaci (3.99.4): «＋ Farmaco», la scatola Descrizione — Dose e Unità la seguono sul posto, la casella resta la stessa
  await T(page, '[data-tbtab="farmaci"]').click();
  await T(page, '[data-tf="nuovo"]').click();
  await T(page, "#tf_DESCRIZIONE").click();
  const tfd = new Function(`return ${TB("tf_DESCRIZIONE")}`)();
  const r2 = await scrivi(page, { campo: tfd });
  campoIntatto("Farmaci · la scatola Descrizione", r2, { altri: /^value=:tf_QUANTITA$/ });   // (la Dose che segue la descrizione: voluto)
  await page.waitForTimeout(300);
  check((await T(page, "#tf_QUANTITA").inputValue()) === "20" && (await T(page, "#tf_UM").inputValue()) === "0" && /FUROSEMIDE 20MG/.test(await T(page, ".tfriep").innerText())
    && !(await page.evaluate(() => window.__cerche.length)),
    "…Dose 20 e Unità mg dalla descrizione, il riepilogo «FUROSEMIDE 20MG», e nessuna ricerca nella tendina dei farmaci");
  // la dose: il riepilogo si rifà, la casella resta
  await T(page, "#tf_QUANTITA").click();
  await page.evaluate(() => document.querySelector('[data-psassist="tabella"]').shadowRoot.getElementById("tf_QUANTITA").select());
  const r4 = await scrivi(page, { campo: new Function(`return ${TB("tf_QUANTITA")}`)(), testo: "12,5" });
  check(r4.stesso && r4.giusto && r4.cursore && !r4.tocchi.length && /12,5/.test(await T(page, ".tfriep").innerText()), `Farmaci · la dose: la stessa casella, e il riepilogo dice 12,5 ${detto(r4)}`);
  await context.close();
});

await blocco("Gli ascolti sulla pagina del gestionale (paziente-1, la Tabella e l'anteprima accese)", async () => {
  const { context, page } = await pagina({ seme: { "tabEsami.v1": true }, servi: P1 });
  await page.goto(URL_P1);
  await page.waitForSelector('[data-psassist="tabella"] .tb', { state: "attached", timeout: 10000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const t = document.getElementById("ANAMNESI"); t.value = ""; t.focus(); });
  const testo = "Dolore toracico da 2 ORE, irradiato al BR";   // 40 caratteri
  const t0 = Date.now();
  const r = await scrivi(page, { campo: () => document.getElementById("ANAMNESI"), testo });
  const secondi = (Date.now() - t0) / 1000;
  check(r.stesso && r.giusto && r.cursore && !r.tocchi.length, `il campo della pagina: lo stesso, il testo esatto, il cursore in fondo, niente toccato da noi ${detto(r)}`);
  check(r.mediana < 1 && r.peggio < 8, `il costo dei nostri ascolti per tasto: mediana ${r.mediana.toFixed(2)} ms (tetto 1), il peggiore ${r.peggio.toFixed(2)} ms (tetto 8), su ${r.tasti} tasti`);
  check(r.letture === 0, `nessuna lettura della pagina dentro un gestore di tasto (querySelector, getBoundingClientRect, getComputedStyle: ${r.letture})`);
  check(r.scritture <= Math.ceil(secondi) + 1, `la memoria del browser: al più una scrittura al secondo (${r.scritture} in ${secondi.toFixed(1)} s: ${[...new Set(r.chiavi)].join(", ")})`);
  // ascolti della pagina: passivi (tranne quelli che devono poter fermare un tasto: Esc, F2, una lettera che apre il filtro)
  const cdp = await context.newCDPSession(page);
  const lista = [];
  for (const expr of ["window", "document"]) {
    const { result } = await cdp.send("Runtime.evaluate", { expression: expr });
    const { listeners } = await cdp.send("DOMDebugger.getEventListeners", { objectId: result.objectId });
    lista.push(...listeners.filter((l) => /^(keydown|keyup|keypress|input|beforeinput)$/.test(l.type)));
  }
  const attivi = lista.filter((l) => !l.passive);
  check(attivi.length <= 5, `sulla pagina, gli ascolti dei tasti: ${lista.length}, passivi ${lista.length - attivi.length}; non passivi ${attivi.length} (Esc del pannello, F2, il filtro dei Pazienti, il primo «keydown» di questa prova: tetto 5)`);
  await context.close();
});

await blocco("Il telefono: il campo tenuto mentre il foglio si ridisegna (rifaiTenendo di app.js)", async () => {
  const pezzo = (s, da, a) => { const i = s.indexOf(da), j = s.indexOf(a, i); if (i < 0 || j < 0) throw new Error("non trovato: " + da); return s.slice(i, j); };
  const FN = pezzo(APP, "  function rifaiTenendo(", "  // ---- fine rifaiTenendo");
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await context.addInitScript(strumenti);
  const page = await context.newPage();
  const PAGINA = `<!doctype html><meta charset="utf-8"><main id="app"></main><script>${FN}
    window.rifaiTenendo = rifaiTenendo;
    let giro = 0;
    // il foglio «＋ Farmaco», com'è sul telefono: un ridisegno di tutta l'app ogni 60 ms (i dati che arrivano dal PC)
    const html = () => '<header class="top">PC · giro ' + (++giro) + '</header><div class="foglio"><div class="pannello"><div class="capo"><b>Farmaco</b></div>'
      + '<input id="tq" type="search" autocapitalize="characters" placeholder="giro ' + giro + '" value="">'
      + '<div id="tsotto"><div class="voce">Inserisci: ' + (document.getElementById("tq")?.value || "").toUpperCase() + '</div></div></div></div>';
    const app = document.getElementById("app");
    app.innerHTML = html();
    setInterval(() => { const a = document.activeElement; rifaiTenendo(app, html(), a && a.id ? a : null); }, 60);
  </script>`;
  await context.route("https://telefono.prova/**", (r) => r.fulfill({ status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: PAGINA }));
  await page.goto("https://telefono.prova/");
  await page.locator("#tq").click();
  const r = await scrivi(page, { campo: () => document.getElementById("tq") });
  const dopo = await page.evaluate(() => ({ giro: document.querySelector(".top").textContent, ph: document.getElementById("tq").placeholder, attr: document.getElementById("tq").getAttribute("value"),
    sotto: document.querySelector("#tsotto .voce").textContent }));
  check(r.stesso && r.giusto && r.cursore && !r.tocchi.length,
    `il campo del telefono, scritto mentre l'app si ridisegna 16 volte al secondo: lo stesso nodo (la tastiera e il Bloc Maiusc restano), il testo esatto, il cursore in fondo ${detto(r)}`);
  check(/giro \d{2,}/.test(dopo.giro) && dopo.ph === dopo.giro.replace("PC · ", "") && dopo.attr === "" && dopo.sotto === "Inserisci: " + FURO.toUpperCase(),
    `…intanto tutto il resto si rifà (${dopo.giro}), gli attributi del campo seguono (placeholder «${dopo.ph}») ma non il suo valore`);
  await context.close();
});

// (3.99.0) la coda del gestionale sul telefono: le carte «In attesa di invio» col conto alla rovescia si rifanno da sole
// (ogni secondo «In coda · 0:24», ogni 15 s la coda, ogni 30 s i promemoria: render({ fuori: true })). Si scrive nella
// cartella e nel nome di una stampante (Dispositivi · «Rinomina») mentre ticchettano: il campo resta quello.
await blocco("Il telefono: la cartella e il nome di una stampante, mentre la coda del gestionale ticchetta", async () => {
  const pezzo = (s, da, a) => { const i = s.indexOf(da), j = s.indexOf(a, i); if (i < 0 || j < 0) throw new Error("non trovato: " + da); return s.slice(i, j); };
  const FN = pezzo(APP, "  function rifaiTenendo(", "  // ---- fine rifaiTenendo");
  check(/function render\(opz = \{\}\)/.test(APP) && /if \(opz\.fuori && eTesto\(att\) && !tutto\.includes\(`id="\$\{att\.id\}"`\)\) return;/.test(APP),
    "app.js: un ridisegno a tempo col medico in un campo che non c'è più aspetta (render({ fuori }))");
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await context.addInitScript(strumenti);
  const page = await context.newPage();
  const PAGINA = `<!doctype html><meta charset="utf-8"><main id="app"></main><script>${FN}
    const eTesto = (el) => !!el && (el.tagName === "TEXTAREA" || el.tagName === "INPUT");
    let sec = 600, giri = 0;
    const html = () => '<header class="top conaz"><b>ROSSI MARIO · 77 anni · OBI 2</b><div class="top2"><span class="statopc">Senza rete</span><button class="azchip">2 da inviare al gestionale</button></div></header>'
      + '<div class="ord gq warn"><b>In attesa di invio · Ordine: 3 esami</b><small>parte da sola se il PC torna entro ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, "0") + '</small></div>'
      + '<div class="cc"><label>Anamnesi</label><textarea id="cc-ANAMNESI" rows="3"></textarea></div>'
      + '<div class="starin"><input id="strin" type="text" maxlength="40" value=""><button>Salva</button></div><p class="giri">' + (++giri) + '</p>';
    // render({ fuori: true }) come in app.js: il campo tenuto, o niente (mai rifatto sotto le dita)
    const render = () => { const a = document.activeElement && document.activeElement.id ? document.activeElement : null, t = html();
      if (eTesto(a) && !t.includes('id="' + a.id + '"')) return; if (!(eTesto(a) && rifaiTenendo(app, t, a))) app.innerHTML = t; };
    const app = document.getElementById("app");
    app.innerHTML = html();
    setInterval(() => { sec--; render(); }, 1000);   // il conto alla rovescia
    setInterval(render, 90);                         // gli stati che arrivano dal PC
  </script>`;
  await context.route("https://telefono.prova/**", (r) => r.fulfill({ status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: PAGINA }));
  await page.goto("https://telefono.prova/");
  await page.locator("#cc-ANAMNESI").click();
  const r = await scrivi(page, { campo: () => document.getElementById("cc-ANAMNESI") });
  check(r.stesso && r.giusto && r.cursore && !r.tocchi.length, `la cartella, scritta mentre le carte della coda ticchettano: lo stesso campo, il testo esatto, il cursore in fondo ${detto(r)}`);
  await page.locator("#strin").click();
  const r2 = await scrivi(page, { campo: () => document.getElementById("strin"), testo: "Zebra PS 2" });
  const giri = await page.evaluate(() => [Number(document.querySelector(".giri").textContent), document.querySelector(".gq small").textContent]);
  check(r2.stesso && r2.giusto && r2.cursore && !r2.tocchi.length && giri[0] > 30,
    `il nome di una stampante («Rinomina»), scritto mentre tutto intorno si rifà (${giri[0]} ridisegni, «${giri[1]}»): lo stesso campo, il testo esatto ${detto(r2)}`);
  await context.close();
});

await browser.close();
console.log(fail ? `\n✗ ${fail} controlli rossi` : "\nTASTI: TUTTO OK");
process.exit(fail ? 1 : 0);
