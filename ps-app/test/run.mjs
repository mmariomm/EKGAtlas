#!/usr/bin/env node
/*
 * End-to-end tests: the REAL built content script running in a REAL Chromium
 * against the stateful SA4PSO mock (route interception — no network).
 *
 *   npm test          (from ps-app/)
 *
 * Screenshots for design review land in TEST_SHOTS_DIR if set.
 */
import { chromium } from "playwright";
import { createMock, RES, OSG } from "./gestionale-vero.mjs";
import { pdfSemplice, RIGHE_ECG, RIGHE_ALTRO } from "./pdf-difficili.mjs";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { leggiCore } from "../tools/frammenti.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT = join(root, "extension/content.js");
readFileSync(CONTENT); // fail fast if not built

const SHOTS = process.env.TEST_SHOTS_DIR || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// Una funzione pura presa dal sorgente com'è (come in valori.mjs): una tabella
// di casi non ha bisogno del browser.
const SORGENTE = leggiCore(root);
// (`dove`: quello che la funzione prende dal resto del file, finto)
function prendi(nome, dove = {}) {
  const i0 = SORGENTE.indexOf(`function ${nome}(`);
  if (i0 < 0) throw new Error("non trovata: " + nome);
  const i = SORGENTE.slice(i0 - 6, i0) === "async " ? i0 - 6 : i0;
  // (il corpo comincia dopo i parametri, che possono avere graffe loro)
  let p = SORGENTE.indexOf("(", i0), tonde = 0;
  for (; p < SORGENTE.length; p++) if (SORGENTE[p] === "(") tonde++; else if (SORGENTE[p] === ")" && !--tonde) break;
  let livello = 0;
  for (let k = SORGENTE.indexOf("{", p); k < SORGENTE.length; k++) {
    if (SORGENTE[k] === "{") livello++;
    else if (SORGENTE[k] === "}" && !--livello) return new Function(...Object.keys(dove), `${SORGENTE.slice(i, k + 1)}\nreturn ${nome};`)(...Object.values(dove));
  }
  throw new Error("incompleta: " + nome);
}

let failures = 0;
const results = [];
function check(scen, cond, msg) {
  if (!cond) { failures++; results.push(`  ✗ [${scen}] ${msg}`); }
  else results.push(`  ✓ [${scen}] ${msg}`);
}

// Aperto, il pannello è una finestra all'85% dello schermo che copre il
// gestionale. Qui i test cliccano ANCHE la pagina vera: la finestra parte
// come colonna a destra (i test della finestra la rimettono al centro).
const COLONNA = { x: 0.6, y: 0.01, w: 0.39, h: 0.97 };
async function colonna(context) {
  await context.addInitScript((g) => {
    try { if (!localStorage.getItem("psassist:win.v1")) localStorage.setItem("psassist:win.v1", JSON.stringify(g)); } catch { /* niente */ }
  }, COLONNA);
}
// Una pagina a cui il medico arriva dal gestionale apre il pannello ridotto
// (la pill). Nei test si arriva con page.goto: si fa come se ci avesse
// portato il pannello, così parte aperto — tranne dove si prova proprio la pill.
async function apertoDalPannello(context) {
  await context.addInitScript(() => {
    try { sessionStorage.setItem("psassist:navPannello.v1", JSON.stringify(Date.now())); } catch { /* niente */ }
  });
}
// Copiato un testo da incollare nel gestionale, la finestra si riduce da
// sola alla pill («✓ Copiato · incolla»): per andare avanti si riapre.
async function riapriDopoCopia(page) {
  await page.waitForSelector("#psassist-host #expand", { state: "attached", timeout: 3000 });
  const t = await page.locator("#psassist-host #expand").innerText();
  await page.locator("#psassist-host #expand").click();
  await page.waitForSelector("#psassist-host .card", { state: "attached", timeout: 3000 });
  return /Copiato/.test(t);
}
// il Registro sta in fondo alle Registrazioni (menu «⋯»): chiuso con l'estensione, aperto senza
async function registro(page) {
  await page.locator("#psassist-host #menubtn").click();
  await page.locator("#psassist-host #regmenu").click();
  await page.waitForSelector("#psassist-host details#registro", { state: "attached", timeout: 5000 }).catch(() => {});
  if (await page.locator("#psassist-host details#registro:not([open]) > summary").count()) await page.locator("#psassist-host details#registro > summary").click();
}
// …e nella scheda del browser: si legge senza aprire niente
const registroDi = (page, ep = "999001") => page.evaluate((e) =>
  (JSON.parse(sessionStorage.getItem("psassist:log." + e) || "{}").lines || []).join("\n"), ep);

// Il pannello non cambia forma da solo: ridotto, dalla spedizione alle
// etichette parla la striscia nell'angolo; aperto, la stessa riga sta nel
// chip in intestazione (data-riga: chi, che cosa, a che punto). Si aspetta che
// dica una certa cosa, e se ne restituisce il testo.
async function striscia(page, re, timeout = 30000) {
  const h = await page.waitForFunction((src) => {
    const r = document.getElementById("psassist-host")?.shadowRoot;
    const t = (r?.querySelector(".pill.run")?.innerText || r?.querySelector(".gchip")?.dataset.riga || "").replace(/\s+/g, " ").trim();
    return new RegExp(src).test(t) ? t : false;
  }, re.source, { timeout });
  return h.jsonValue();
}
// un tocco sulla striscia apre il pannello: la ricevuta, o il resoconto dell'errore
// (già aperto: niente da toccare)
async function apriStriscia(page) {
  if (await page.locator("#psassist-host .card").count()) return;
  await page.locator("#psassist-host .pill.run").click();
  await page.waitForSelector("#psassist-host .card", { timeout: 5000 });
}
// Revisione: finito il giro si atterra sul carrello come striscia
// («Conferma dal gestionale»), non come finestra.
async function atterraCarrello(page, timeout = 30000) {
  await page.waitForURL(/RcsRichiestaPrestazioniRicercaErogatore/, { timeout });
  return striscia(page, /Conferma dal gestionale/, timeout);
}
// Errore in sottofondo: striscia rossa «completa a mano», e — se la richiesta
// c'è — la scheda sul carrello (URL atteso in `su`).
// (a pannello aperto, dove la pagina non cambia, l'errore è il resoconto stesso, nelle Richieste)
async function errore(page, { su = /RcsRichiestaPrestazioniRicercaErogatore/, timeout = 30000 } = {}) {
  if (su) await page.waitForURL(su, { timeout });
  const h = await page.waitForFunction(() => {
    const r = document.getElementById("psassist-host")?.shadowRoot;
    const t = (r?.querySelector(".pill.run")?.innerText || r?.querySelector(".gchip")?.dataset.riga || "").replace(/\s+/g, " ").trim();
    if (/Non partita/.test(t)) return t;
    const b = r?.querySelector(".card .banner.err");
    return b ? `Non partita (resoconto) ${r.querySelector(".card .bd").innerText.replace(/\s+/g, " ").trim()}` : false;
  }, null, { timeout });
  return h.jsonValue();
}
// «Svuota il carrello e ricomincia»: il primo tocco legge il carrello vero
// (solo letture) e chiede, coi nomi; si aspetta che lo dica
async function armaSvuota(page) {
  await page.locator("#psassist-host #svuota").click();
  const h = await page.waitForFunction(() => {
    const t = (document.getElementById("psassist-host")?.shadowRoot?.querySelector("#svuota")?.innerText || "").trim();
    return /^(Svuoto|Il carrello è vuoto|Non )/.test(t) ? t : false;
  }, null, { timeout: 15000 });
  return h.jsonValue();
}
// La forma di partenza è «Al passaggio» (il mouse fermo sulla pill apre, uscendo
// si richiude). Questi scenari provano quello che c'è DENTRO il pannello, con la
// forma che apre e chiude solo con un tocco (Impostazioni → Affianca; la misura
// della finestra resta quella del test); la forma di partenza la provano gli
// scenari della forma (`forma: "partenza"`).
async function finestraDiSempre(context) {
  await context.addInitScript(() => {
    try { if (!localStorage.getItem("psassist:forma.v1")) localStorage.setItem("psassist:forma.v1", JSON.stringify("affianca")); } catch { /* niente */ }
  });
}
// Questi scenari provano la vista «Classica» dei valori (tabellaStorico, le sue righe di sezione, la sua
// legenda): la scelgono, come farebbe il medico con l'interruttore. La «Compatta» (il default) ha la sua
// prova (test/nodo/esiti-compatta.mjs); `vista: "compatta"` la lascia a uno scenario che la voglia.
async function vistaClassica(context) {
  await context.addInitScript(() => {
    try { if (!localStorage.getItem("psassist:esiti.vista.v1")) localStorage.setItem("psassist:esiti.vista.v1", JSON.stringify("classica")); } catch { /* niente */ }
  });
}
async function newPage(browser, mock, opts = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: opts.dsf || 1 });
  if (opts.vista !== "compatta") await vistaClassica(context);
  if (opts.finestra !== "centro") await colonna(context);
  if (opts.forma !== "partenza") await finestraDiSempre(context);
  if (!opts.pill) await apertoDalPannello(context);
  await context.route("https://smarthealth.multimedica.it/**", async (route) => {
    const req = route.request();
    // opts.ritardo(url) → ms: una risposta lenta è l'unico modo per navigare
    // MENTRE il motore sta mandando qualcosa
    const attesa = opts.ritardo ? opts.ritardo(req.url(), req) : 0;
    if (attesa) await new Promise((r) => setTimeout(r, attesa));
    let out = mock.handle({ method: req.method(), url: req.url(), bodyBuffer: req.postDataBuffer() });
    // Playwright drops fulfilled redirects out of interception (they'd hit
    // the real network), so the harness follows them itself for every
    // request; tests therefore wait on page CONTENT, never on the URL.
    let hops = 0;
    while (out.status === 302 && hops++ < 5) {
      out = mock.handle({ method: "GET", url: new URL(out.headers.location, req.url()).href });
    }
    // opts.riscrivi(url, html, req) → html: il server che si comporta in modo
    // strano (un elenco monco, un nome cambiato) si simula QUI, riscrivendo la
    // risposta, senza toccare il mock
    if (opts.riscrivi && /html/.test(out.headers["content-type"] || "")) {
      const html = Buffer.from(out.body).toString("latin1");
      out = { ...out, body: Buffer.from(opts.riscrivi(req.url(), html, req), "latin1") };
    }
    // (una risposta lenta può arrivare quando la pagina — o la cornice — non c'è più)
    try { await route.fulfill({ status: out.status, headers: out.headers, body: out.body }); } catch { /* andata */ }
  });
  // Fail on any request that tries to leave the hospital origin
  // (blob:https://smarthealth… IS the hospital origin).
  context.on("request", (r) => {
    const u = r.url();
    if (!u.startsWith("https://smarthealth.multimedica.it/") &&
        !u.startsWith("blob:https://smarthealth.multimedica.it/") &&
        !u.startsWith("data:") && !u.startsWith("about:")) {
      failures++; results.push(`  ✗ [net] request left the origin: ${u}`);
    }
  });
  const page = await context.newPage();
  const inject = async () => { try { await page.addScriptTag({ path: CONTENT }); } catch { /* navigation race */ } };
  page.on("load", inject);
  return { context, page, inject };
}

const $panel = (page, sel) => page.locator(`#psassist-host ${sel}`); // pierces open shadow DOM
// «Affianca» (la colonna a destra) si sceglie in Impostazioni, che qui — senza
// estensione — non c'è: la memoria com'è dopo quella scelta, e la pagina
// riletta, col pannello aperto. Al centro: il doppio clic sull'intestazione.
const AFFIANCA = { x: 0.63, y: 0.02, w: 0.36, h: 0.96 };
async function affianca(page) {
  await page.evaluate((g) => { localStorage.setItem("psassist:win.v1", JSON.stringify(g)); localStorage.setItem("psassist:forma.v1", JSON.stringify("affianca")); }, AFFIANCA);
  await page.reload();
  await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" });
  if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
  await $panel(page, ".card").waitFor();
}
const alCentro = (page) => $panel(page, "#draghd").dispatchEvent("dblclick");
// il bottoncino della striscia («Ristampa», «apri il carrello», «Stampa»): nella striscia, o nel chip a pannello aperto
const AZIONE = "#strazione, #psassist-host #gchipaz";
// un tocco sulla striscia («tocca per il carrello»): la striscia, o il chip a pannello aperto
const TOCCO_STRISCIA = ".pill.run, #psassist-host #gchipapri";
// …come lo farebbe il medico: ridotto, la striscia; aperto, il chip se ha un tocco suo (se no il pannello è già aperto)
async function toccaStriscia(page) {
  if (await $panel(page, ".pill.run").count()) return $panel(page, ".pill.run").click();
  if (await $panel(page, "#gchipapri").count()) return $panel(page, "#gchipapri").click();
}
// la striscia (o il chip) di quel tono
const TONO = (t) => `.pill.run.${t}, #psassist-host .gchip.${t}`;

// «⭳ Carica i valori» legge OGNI prelievo, uno alla volta: si aspetta che la
// tabella abbia le sue colonne e che il bottone sia tornato pronto — finché
// gira porta scritto «↻ 1/2…» e la schermata si ridisegna a ogni passo.
async function attendiTabella(page, nCol, timeout = 25000) {
  await page.waitForFunction(
    (n) => {
      const r = document.getElementById("psassist-host").shadowRoot;
      const b = r.querySelector("#risall");
      return r.querySelectorAll(".sttab thead th").length === n + 1 && (!b || !b.disabled);
    },
    nCol, { timeout },
  );
}

// Il pannello si apre sugli ESITI: aprire un paziente vuol dire quasi sempre
// guardare. Per ordinare si passa da Richieste — un tocco, come fa il medico.
async function richieste(page) {
  const q = page.locator("#psassist-host #q");
  // (da una schermata del menu ⋯ le schede tornano col suo ‹)
  if (!(await q.count()) && (await page.locator("#psassist-host .seg.vmenu #back").count())) await page.locator("#psassist-host .seg.vmenu #back").click();
  if (!(await q.count())) await page.locator('#psassist-host [data-seg="richieste"]').click();
  await q.waitFor({ timeout: 10000 });
}

// La stampa delle richieste confermate non sta più nelle Richieste: ⋯ → «Stampa le richieste»
async function stampaRichieste(page) {
  await page.waitForSelector("#psassist-host .card", { state: "attached", timeout: 10000 });
  if (await page.locator("#psassist-host [data-print]").count()) return;
  await page.locator("#psassist-host #menubtn").click();
  await page.locator("#psassist-host #stampamenu").click();
  await page.waitForSelector("#psassist-host [data-print]", { timeout: 5000 });
}

async function selectExams(page, labels) {
  // one-line catalog search + dropdown
  for (const { text } of labels) {
    await $panel(page, "#q").fill(text);
    await $panel(page, `.acitem:has-text("${text}")`).first().click();
  }
}

// Gli Esiti non mostrano più i referti di laboratorio (la tabella dei Valori
// dice già tutto). Il banco ne ha due (LIS) e uno di radiologia (RIS): per
// provare i documenti «da aprire» — né laboratorio né radiologia — uno dei due
// LIS si traveste da consulenza (stesso id, un altro sistema). Il mock non si
// tocca: si cambia la pagina mentre passa.
function conPagina(mock, cambia) {   // le pagine HTML del mock passano da qui (il corpo è win1252: si legge come latin1)
  const h = mock.handle;
  mock.handle = (req) => {
    const out = h(req);
    return Buffer.isBuffer(out.body) && /html/.test(out.headers["content-type"] || "")
      ? { ...out, body: Buffer.from(cambia(out.body.toString("latin1")), "latin1") }
      : out;
  };
  return mock;
}
const conConsulenza = (mock) => conPagina(mock, (html) =>
  html.replace(/REFERTO_SISTEMA=HL7LIS(&REFERTO_ID=bbbb2222)/g, "REFERTO_SISTEMA=HL7CONS$1"));

async function shot(page, name) {
  if (!SHOTS) return;
  try { await page.screenshot({ path: join(SHOTS, name + ".png") }); } catch {}
}

// ---------------------------------------------------------------- scenarios
async function scenarioHappyLab(browser, { directRender = false } = {}) {
  const scen = directRender ? "happy-direct" : "happy";
  const mock = createMock({ directRender });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);

  await $panel(page, "#q").fill("Sospetta colangite acuta — età ≥80");
  // preset chip: Epatico (5 URGENZE exams) — un erogatore, una richiesta
  // (POC + Urgenze sono due richieste: scenarioLabDueErogatori)
  await $panel(page, '.chip.preset:has-text("Epatico")').click();
  await shot(page, scen + "-idle");
  await $panel(page, "#go").click();
  await shot(page, scen + "-running");

  // revisione: si atterra sul carrello come striscia, la finestra non si apre da sola
  const arrivo = await atterraCarrello(page, 20000);
  check(scen, /5 esami in carrello/.test(arrivo) && /Conferma dal gestionale/.test(arrivo),
    `sul carrello la striscia dice quanti e cosa fare (got: ${arrivo})`);
  check(scen, (await $panel(page, ".card").count()) === 0, "e la finestra resta chiusa");

  const rid = Object.keys(mock.state.richieste)[0];
  const r = mock.state.richieste[rid];
  check(scen, !!r, "richiesta creata");
  if (!r) return context.close();
  check(scen, r.quesito === "Sospetta colangite acuta — età &#8805;80",
    `quesito win1252+NCR corretto (got: ${JSON.stringify(r.quesito)})`);
  // byte-level: the raw body must carry the exact win1252 percent-encoding
  // Chromium itself produces for this string (golden-verified)
  const creaPost = mock.state.requests.find((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("RICHIESTACrea"));
  check(scen, /QUESITO_DIAGNOSTICO=Sospetta\+colangite\+acuta\+%97\+et%E0\+%26%238805%3B80(&|$)/.test(creaPost?.rawBody || ""),
    "byte win1252 identici alla codifica nativa del browser");
  check(scen, r.urgenza === "2", `URGENZA=2 dal doppio selected (got ${JSON.stringify(r.urgenza)})`);
  check(scen, r.medico === "42", `MEDICO=42 dal doppio selected (got ${JSON.stringify(r.medico)})`);
  const codes = [...r.cart.keys()].sort();
  check(scen, JSON.stringify(codes) === JSON.stringify(["16", "167", "228", "34", "53"].sort()),
    `carrello = Epatico (got ${codes})`);
  const dup = Object.entries(mock.state.insertCount).filter(([, n]) => n !== 1);
  check(scen, dup.length === 0, `ogni Insert inviato esattamente una volta (${JSON.stringify(mock.state.insertCount)})`);
  check(scen, !r.confirmed, "NON confermata (bottone senza conferma)");
  const insertsInLists = mock.state.requests.filter((q) => q.params.MVPG === "RcsRichiestaPrestazioniRicercaErogatore" && q.params.Insert);
  check(scen, insertsInLists.length === 0, "nessuna GET di lista contiene Insert=");
  // the panel on the landing page shows the cart rows of the CURRENT resource
  // (the run ends on URGENZE: its 5 exams are visible there)
  // — un tocco sulla striscia lo apre, con la ricevuta
  await apriStriscia(page);
  const cartChips = await $panel(page, ".chip.cart").count();
  check(scen, cartChips === 5, `pannello mostra i 5 esami in carrello su questa risorsa (got ${cartChips})`);
  const receipt = await $panel(page, ".banner.ok").innerText().catch(() => "");
  check(scen, /5 esami in carrello, verificati/.test(receipt), `ricevuta sintetica (got: ${receipt.trim().slice(0, 50)})`);
  const ghosted = await $panel(page, ".chip.ghosted").count();
  check(scen, ghosted === 0, `una richiesta, un erogatore: nessun esame «verificato altrove» (got ${ghosted})`);
  await shot(page, scen + "-landed");
  await context.close();
}

async function scenarioLabelMismatch(browser) {
  const scen = "label-mismatch";
  // the server renamed code 320 → the tool must refuse BEFORE sending anything
  const mock = createMock({ mislabel: { 320: "TEST COAGULATIVO SPECIALE (X999)" } });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("controllo");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, "#go").click();
  // la richiesta c'è: si finisce sul suo carrello, con la striscia rossa
  await errore(page);
  await apriStriscia(page);
  const banner = await $panel(page, ".banner.err").innerText();
  check(scen, /oggi si chiama/.test(banner) && /TEST COAGULATIVO/.test(banner), `spiega il cambio nome (got: ${banner.slice(0, 90)})`);
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, !mock.state.insertCount[`${rid}:320`], "NESSUN invio per l'esame rinominato");
  await context.close();
}

// Che cosa ha mostrato il pannello mentre il giro andava in sottofondo: i
// testi della striscia, uno per cambio, e quante volte si è vista la finestra.
// E la stampa: quante volte qualcosa di grande copriva la pagina MENTRE un PDF
// arrivava (`inCarico`: dev'essere zero) e quante la scheda col PDF in
// anteprima (`anteprima`). Sta nella scheda, così sopravvive al
// ricaricamento della pagina.
async function registraStriscia(context) {
  await context.addInitScript(() => {
    if (window.top !== window) return;
    setInterval(() => {
      try {
        const K = "__psaTest";
        const s = JSON.parse(sessionStorage.getItem(K) || '{"testi":[],"finestra":0,"inCarico":0,"anteprima":0}');
        const r = document.getElementById("psassist-host")?.shadowRoot;
        const t = (r?.querySelector(".pill.run")?.innerText || r?.querySelector(".gchip")?.dataset.riga || "").replace(/\s+/g, " ").trim();
        if (t && s.testi[s.testi.length - 1] !== t) s.testi.push(t);
        if (r?.querySelector(".card")) s.finestra++;
        else if (r?.querySelector(".pill")) s.ridotta = (s.ridotta || 0) + 1;
        const w = document.getElementById("psassist-print");
        if (w) {
          const area = innerWidth * innerHeight;
          const grande = [...w.shadowRoot.querySelectorAll("*")]
            .some((e) => { if (e.tagName === "STYLE") return false; const b = e.getBoundingClientRect(); return b.width * b.height >= area * 0.25; });
          if (grande && w.dataset.stato === "carico") s.inCarico++;
          const f = w.shadowRoot.querySelector(".pw:not([hidden]) .pwbody iframe");
          if (grande && f && f.getBoundingClientRect().height >= 200) s.anteprima++;
        }
        sessionStorage.setItem(K, JSON.stringify(s));
      } catch { /* niente */ }
    }, 20);
  });
}
const azzeraRegistrato = (page) => page.evaluate(() => sessionStorage.setItem("__psaTest", JSON.stringify({ testi: [], finestra: 0, inCarico: 0, anteprima: 0 })));
const registrato = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("__psaTest") || '{"testi":[],"finestra":0,"inCarico":0,"anteprima":0}'));
// Arrivato il PDF, la scheda di sempre: il PDF in anteprima, a vista, sotto la
// testata col documento e la stampante su cui va. Restituisce la testata
// («Stampa 1 di 2 — Etichette provette → etichettatrice»), o "" se non c'è.
const anteprima = (page) => page.evaluate(() => {
  const r = document.getElementById("psassist-print")?.shadowRoot;
  const pw = r?.querySelector(".pw:not([hidden])");
  const f = pw?.querySelector(".pwbody iframe");
  if (!f) return "";
  const b = f.getBoundingClientRect();
  if (b.width < 300 || b.height < 200 || !/^blob:/.test(f.getAttribute("src") || "")) return "";
  return `${pw.querySelector(".pwhd b")?.textContent || ""} ${pw.querySelector(".pwhd .dest")?.textContent || ""}`;
});
const attendiAnteprima = (page, timeout = 15000) => page.waitForFunction(() => {
  const r = document.getElementById("psassist-print")?.shadowRoot;
  return !!r?.querySelector(".pw:not([hidden]) .pwbody iframe");
}, null, { timeout });
// mentre il PDF arriva: niente scheda, niente velo
const nienteDavanti = (page) => page.evaluate(() => {
  const r = document.getElementById("psassist-print")?.shadowRoot;
  return !r || (!r.querySelector(".pw:not([hidden])") && !r.querySelector(".back"));
});
// le risposte lente servono a VEDERE ogni passo nella striscia
const lentiStampa = (u) => (/RcsStampaEtichetteLISHMIMU|jasperservlet/.test(u) ? 450 : /ccsForm=Prestazioni/.test(u) ? 300 : 0);

// Il giro in sottofondo con la conferma: dalla spedizione alle etichette la
// finestra NON si apre mai. Parla la striscia — «Confermo…», «Confermata»,
// «Aspetto le etichette…», «Stampo le etichette», e alla fine il resoconto
// che RESTA: «Stampa finita · 2 esami confermati 14:32» (chiuso il dialogo non
// si sa se ha stampato o annullato: mai «Stampato», e «Ristampa» c'è). Mentre un PDF arriva non
// c'è niente davanti alla pagina; arrivato, la scheda lo mostra in anteprima
// con la stampante su cui va, e da lì si apre il dialogo di stampa.
async function scenarioAutoConfirm(browser) {
  const scen = "autoconfirm";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock, { ritardo: lentiStampa });
  await registraStriscia(context);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("dolore toracico");
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  const eraQui = page.url();
  await $panel(page, "#goconfirm").click();
  await azzeraRegistrato(page);   // da qui in poi la finestra non deve comparire mai
  // la conferma avviene in una cornice invisibile: la scheda del medico non
  // va sul carrello, e questo è esattamente il punto
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 30000 });
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.richieste[rid].confirmed === true, "richiesta confermata");
  check(scen, page.url() === eraQui, `la scheda non si è mossa dalla pagina del paziente (got …${page.url().slice(-40)})`);
  const confirmPost = mock.state.requests.find((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("Prestazioni"));
  check(scen, confirmPost && confirmPost.form.MVPG === "RcsStampaEtichetteLIS", "POST Conferma con MVPG etichette (click nativo)");
  check(scen, confirmPost && confirmPost.form.Cancel === undefined && confirmPost.form.Update === "Conferma",
    "e i campi inviati sono quelli del modulo, come li serializza il browser");
  check(scen, /Etichette provette/.test(await docStampa(page)), "la stampa parte da sola, dalle etichette");
  await page.waitForFunction(() => document.getElementById("psassist-print")?.dataset.stato === "stampo", null, { timeout: 15000 });
  const vista = await anteprima(page);
  check(scen, /Stampa 1 di 2 — Etichette provette/.test(vista) && /→ etichettatrice/.test(vista),
    `arrivato il PDF, la scheda lo mostra in anteprima con la stampante su cui va (got: ${vista || "niente"})`);
  check(scen, Number(await page.locator("#psassist-print").getAttribute("data-print-attempts")) >= 1,
    "e il dialogo di stampa si apre subito, da quella cornice");
  await avanti(page);   // chiuso il dialogo delle etichette…
  check(scen, /Lista esami/.test(await docStampa(page)), "…si passa da soli alla lista esami");
  // (i PDF si prendono tutti subito, uno dopo l'altro: la lista arriva mentre si
  // stampano le etichette — prima le etichette, e niente attesa dopo)
  await attendiAnteprima(page);
  check(scen, /Lista esami/.test(await anteprima(page)) && /→ stampante normale/.test(await anteprima(page)),
    `poi ricompare, con la lista in anteprima (got: ${await anteprima(page) || "niente"})`);
  await avanti(page);
  await page.waitForSelector("#psassist-print", { state: "detached", timeout: 8000 });
  const resoconto = await striscia(page, /Stampa finita/, 5000).catch(() => "");
  await page.waitForTimeout(200);
  const reg = await registrato(page);
  const tutto = reg.testi.join(" | ");
  // il pannello non cambia forma da solo: era aperto, resta aperto (la riga della striscia sta nel chip in intestazione)
  check(scen, reg.finestra > 0 && !reg.ridotta, `dalla spedizione alle etichette il pannello resta com'era, aperto: non si nasconde da solo (ridotto ${reg.ridotta || 0} volte)`);
  check(scen, (await $panel(page, ".hd .gchip").count()) === 1, "e quello che succede fuori dalla finestra è il chip in intestazione");
  check(scen, reg.inCarico === 0, `e mentre un PDF arriva non c'è niente davanti alla pagina (coperta ${reg.inCarico} volte)`);
  check(scen, reg.anteprima > 0, "arrivato il PDF, la scheda col PDF in anteprima");
  check(scen, /ROSSI MARIO/.test(reg.testi[0] || "") && /\b2 esami\b/.test(reg.testi[0] || ""),
    `la striscia: paziente e quanti esami (got: ${reg.testi[0]})`);
  const giro = reg.testi.slice(0, Math.max(0, reg.testi.findIndex((t) => /Confermo/.test(t))));
  check(scen, giro.some((t) => /esame 1 di 2/.test(t)) && giro.some((t) => /esame 2 di 2/.test(t)) && !giro.some((t) => /\b\d+\/\d+\b/.test(t)),
    `e a che punto, in ESAMI: «esame 1 di 2», «esame 2 di 2» — non i passi (got: ${reg.testi.filter((t) => /esame \d/.test(t)).join(" | ").slice(0, 160)})`);
  check(scen, /esami in carrello/.test(tutto) && /Confermo/.test(tutto), `poi «✓ N esami in carrello · Confermo…» (got: ${tutto.slice(0, 300)})`);
  check(scen, /Confermata/.test(tutto) && /Aspetto le etichette/.test(tutto), "poi «Confermata · Aspetto le etichette…»");
  check(scen, /Stampo le etichette/.test(tutto) && /Stampo la lista esami/.test(tutto) && tutto.indexOf("Stampo le etichette") < tutto.indexOf("Stampo la lista esami"),
    "poi le etichette e la lista, una dopo l'altra");
  check(scen, hits(mock, "RcsStampaEtichetteLISHMIMU") === 1 && hits(mock, "jasperservlet") === 1,
    `ogni PDF preso una volta sola, anche presi tutti subito (got ${hits(mock, "RcsStampaEtichetteLISHMIMU")} etichette · ${hits(mock, "jasperservlet")} liste)`);
  check(scen, /Stampa finita/.test(resoconto) && !/Stampato/.test(resoconto) && /2 esami confermati \d\d:\d\d/.test(resoconto),
    `e alla fine il resoconto: «Stampa finita · 2 esami confermati HH:MM», mai «Stampato» (got: ${resoconto})`);
  check(scen, !/Quesito/.test(resoconto), `il quesito non sta sulla striscia: lo dice la ricevuta (got: ${resoconto})`);
  await page.waitForTimeout(6000);
  const resta = await striscia(page, /./, 2000).catch(() => "");
  check(scen, /2 esami confermati/.test(resta), `e il resoconto resta finché non fai altro, non svanisce (got: ${resta})`);
  check(scen, (await $panel(page, AZIONE).innerText().catch(() => "")).trim() === "Ristampa",
    "andati avanti da soli (stampato o annullato, non si sa): «Ristampa» c'è sempre");
  const sorvegliate = await page.evaluate(() => JSON.parse(localStorage.getItem("psassist:daConfermare.v1") || "[]"));
  check(scen, Array.isArray(sorvegliate) && !sorvegliate.some((x) => x.rid === rid), "confermata con la prova: non resta fra quelle da sorvegliare");
  await context.close();

  // Quando la pagina dopo la conferma non porta i fogli di questa richiesta,
  // non è ancora una prova: la si cerca con UNA lettura della pagina del
  // paziente — e i fogli si prendono da lì, senza ricaricare niente.
  const mock2 = createMock({ labelsInterstitial: true, labelsBare: true });
  const b = await newPage(browser, mock2, { ritardo: lentiStampa });
  await registraStriscia(b.context);
  await b.page.goto(mock2.patientUrl);
  await richieste(b.page);
  await $panel(b.page, "#q").fill("dolore toracico");
  await $panel(b.page, '.opt[title*="TROPONINA"]').click();
  await b.page.evaluate(() => { window.__nonRicaricata = true; });
  await $panel(b.page, "#goconfirm").click();
  await azzeraRegistrato(b.page);
  await b.page.waitForSelector("#psassist-print", { state: "attached", timeout: 30000 });
  await b.page.waitForTimeout(300);
  const reg2 = await registrato(b.page);
  const nPost = mock2.state.requests.findIndex((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("Prestazioni"));
  check(scen, nPost >= 0 && mock2.state.requests.slice(nPost + 1).some((q) => q.method === "GET" && q.params.MVPG === "PsoEpisodioClinicoAmbulatorio"),
    "nessuna prova dalla pagina dopo la conferma: si legge (GET) la pagina del paziente");
  check(scen, await b.page.evaluate(() => window.__nonRicaricata === true), "e la pagina del medico non si ricarica");
  check(scen, !reg2.ridotta, `e il pannello resta com'era (ridotto ${reg2.ridotta || 0} volte)`);
  check(scen, reg2.inCarico === 0, "e niente davanti mentre le etichette arrivano");
  check(scen, /Confermata/.test(reg2.testi.join(" | ")) && /etichette/.test(reg2.testi.join(" | ")),
    `con lo stato delle etichette nella striscia (got: ${reg2.testi.slice(-2).join(" | ")})`);
  // Esc mentre il PDF arriva (la scheda non c'è ancora) è del gestionale: la stampa non si annulla
  if ((await b.page.evaluate(() => document.getElementById("psassist-print")?.dataset.stato)) === "carico") {
    await b.page.keyboard.press("Escape");
    await b.page.waitForTimeout(300);
    check(scen, (await b.page.locator("#psassist-print").count()) === 1, "un Esc mentre il PDF arriva non annulla le etichette");
    // (ma è un tasto dopo la Conferma: arrivato il PDF, il dialogo non si apre da solo — aspetta il tuo «Stampa»)
    const pronte = await striscia(b.page, /Etichette .*pronte/, 15000).catch(() => "");
    check(scen, !!pronte && (await $panel(b.page, AZIONE).innerText().catch(() => "")).trim() === "Stampa",
      `e siccome è un tasto dopo la Conferma, le etichette aspettano il tuo tocco: «Etichette … pronte · Stampa» (got: ${pronte || "niente"})`);
    await $panel(b.page, AZIONE).click().catch(() => {});
  }
  // la stampa annullata (Esc a scheda aperta): il resoconto resta, ambra, con «Ristampa»
  await b.page.waitForFunction(() => { const w = document.getElementById("psassist-print"); return !w || !w.shadowRoot.querySelector(".pw").hidden; }, null, { timeout: 30000 });
  await b.page.keyboard.press("Escape");
  await b.page.waitForSelector("#psassist-print", { state: "detached", timeout: 5000 });
  const annullata = await striscia(b.page, /confermat/, 5000).catch(() => "");
  check(scen, /Etichette non stampate/.test(annullata) && /1 esame confermato \d\d:\d\d/.test(annullata) && (await $panel(b.page, AZIONE).innerText().catch(() => "")) === "Ristampa"
    && (await $panel(b.page, ".gchip.warn, .pill.run.warn").count()) === 1,
    `annullata la stampa: ambra, «Etichette non stampate · 1 esame confermato HH:MM» e «Ristampa» — non il ✓ di una stampa uscita (got: ${annullata})`);
  const VISTO = "#strstop, #psassist-host #gchipstop, #psassist-host #stopbtn";
  const vx = await $panel(b.page, VISTO).first().getAttribute("title").catch(() => "");
  check(scen, vx === "Visto: togli", `e accanto il ✕ «Visto: togli» (got «${vx}»)`);
  await $panel(b.page, AZIONE).click();
  check(scen, await b.page.waitForSelector("#psassist-print", { state: "attached", timeout: 8000 }).then(() => true).catch(() => false),
    "«Ristampa» rifà la stampa");
  // annullata di nuovo: il ✕ toglie l'avviso, in un tocco (il Registro tiene la stampa)
  // (la scheda a vista: Esc; il foglio che aspetta il tuo «Stampa»: il ✕ della sua striscia)
  await b.page.waitForFunction(() => { const w = document.getElementById("psassist-print"); return !w || !w.shadowRoot.querySelector(".pw").hidden || w.dataset.stato === "aspetta"; }, null, { timeout: 30000 }).catch(() => {});
  if (await b.page.evaluate(() => document.getElementById("psassist-print")?.dataset.stato === "aspetta")) await $panel(b.page, VISTO).first().click().catch(() => {});
  else await b.page.keyboard.press("Escape");
  await b.page.waitForSelector("#psassist-print", { state: "detached", timeout: 5000 }).catch(() => {});
  await striscia(b.page, /Etichette non stampate/, 5000).catch(() => "");
  await $panel(b.page, VISTO).first().click().catch(() => {});
  await b.page.waitForTimeout(400);
  const dopoVisto = await striscia(b.page, /Etichette non stampate/, 1000).catch(() => "");
  check(scen, !dopoVisto, `un tocco sul ✕: «Etichette non stampate» se ne va (got: ${dopoVisto || "niente"})`);
  await b.context.close();
}

// Se il server non si lascia incorniciare, la conferma in sottofondo non è
// possibile: si torna alla strada di sempre — la pagina del carrello davanti
// agli occhi — e la richiesta si conferma lo stesso, una volta sola.
async function scenarioCorniceVietata(browser) {
  const scen = "cornice-vietata";
  const mock = createMock({ vietaCornice: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("dolore toracico");
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  const t0 = Date.now();
  await $panel(page, "#goconfirm").click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 40000 });
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.richieste[rid].confirmed === true, "la richiesta viene confermata lo stesso");
  // la pagina d'errore della cornice vietata si riconosce subito, non allo scadere dei 25 secondi
  check(scen, Date.now() - t0 < 15000, `senza aspettare la cornice per niente (got ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  const conferme = mock.state.requests.filter((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("Prestazioni"));
  check(scen, conferme.length === 1, `e una volta sola, mai due (got ${conferme.length})`);
  check(scen, /Etichette provette/.test(await docStampa(page)), "e la stampa parte");
  await context.close();
}

// La conferma automatica sospesa (un controllo ha detto di no): si finisce
// sul carrello con la striscia ambra, e un tocco apre il motivo.
async function sospesa(page) {
  await page.waitForURL(/RcsRichiestaPrestazioniRicercaErogatore/, { timeout: 25000 });
  const t = await striscia(page, /Non partita/, 10000).catch(() => "");
  if (t) await apriStriscia(page);
  return t;
}

async function scenarioAutoConfirmMismatch(browser) {
  const scen = "confirm-blocked";
  // an exam is already in the cart from an earlier, abandoned attempt: the
  // native Conferma would submit MORE than this run added → no auto-confirm
  const mock = createMock({ preloadCart: { code: "30", res: RES.POC } });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("dolore toracico");
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#goconfirm").click();
  const pill = await sospesa(page);
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.richieste[rid].confirmed === false, "col carrello diverso dalla ricevuta NON conferma");
  check(scen, !!pill, "si atterra sul carrello con la striscia «Non partita · Controlla il carrello e premi tu Conferma», non con la finestra");
  check(scen, /sospesa/i.test(await $panel(page, ".card").innerText()), "e un tocco dice perché: decide il medico");
  await context.close();
}

// Non poter controllare NON è come aver controllato. Se la ricevuta della
// corsa non c'è (memoria piena, un'altra scheda, un tentativo di prima), il
// controllo «nel carrello c'è solo quello che ho aggiunto io» non si può fare
// — e la Conferma nativa invia la richiesta intera. Si ferma.
async function scenarioAutoConfirmSenzaRicevuta(browser) {
  const scen = "confirm-senza-ricevuta";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("dolore toracico");
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  // la ricevuta sparisce appena viene scritta, prima che la pagina la legga
  await page.evaluate(() => {
    const K = "psassist:receipt.v1";
    const vero = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === K) return;                       // scritta persa, come a memoria piena
      return vero.call(this, k, v);
    };
  });
  await $panel(page, "#goconfirm").click();
  await sospesa(page);
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.richieste[rid].confirmed === false,
    "senza ricevuta NON conferma da sola");
  check(scen, /sospesa/i.test(await $panel(page, ".card").innerText()),
    "e lo dice invece di fingere di aver controllato");
  await context.close();
}

// La Conferma nativa invia la richiesta INTERA. Se l'avanzo di un tentativo
// precedente sta sul carrello di un'ALTRA risorsa, questa pagina non lo mostra
// nemmeno. Il gestionale vero non lascia arrivare fin lì: in una richiesta
// che ha già esami in un erogatore il primo esame di un altro risponde
// «ORA-20965». La richiesta si rifà da capo una volta (e qui l'avanzo c'è
// anche nella nuova: un secondo «ORA-»), e il giro si ferma — niente confermato.
async function scenarioAutoConfirmAltraRisorsa(browser) {
  const scen = "confirm-blocked-altra-risorsa";
  const mock = createMock({ preloadCart: { code: "30", res: RES.POC } });   // avanzo su POC
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("sepsi");
  // solo Urgenze: «Crea» atterra sul POC, dove c'è l'avanzo, e il passaggio a
  // Urgenze è il «Risorsa» della pagina. Il gestionale vero non mette un
  // secondo erogatore in una richiesta che ha già esami in un altro: risponde
  // «ORA-20965» al primo inserimento, e il giro si ferma lì, con le sue parole.
  await $panel(page, '.opt[title*="PROCALCITONINA"]').click();         // URGENZE
  await $panel(page, "#goconfirm").click();
  const rossa = await errore(page, { timeout: 40000 });
  const rids = Object.keys(mock.state.richieste);
  const rid = rids[0];
  check(scen, rids.every((r) => mock.state.richieste[r].confirmed === false) && confermePost(mock).length === 0,
    "un avanzo su un'altra risorsa: niente confermato");
  check(scen, rids.length === 2 && mock.state.rifiutati.length === 2
    && rids.every((r) => !mock.state.richieste[r].cart.has("159") && mock.state.insertCount[`${r}:159`] === 1),
    `il gestionale rifiuta l'esame del secondo erogatore, mandato una volta per richiesta: rifatta da capo una volta, poi stop (got ${rids.length} richieste · ${JSON.stringify(mock.state.rifiutati)})`);
  await apriStriscia(page);
  const card = (await $panel(page, ".card").innerText()).replace(/\s+/g, " ");
  check(scen, /ORA-20965/.test(card) && /non rimanda niente/.test(card), `e dice che cosa ha risposto il gestionale (got: ${card.slice(0, 160)} · ${rossa})`);
  await context.close();
}

// Il gestionale che a metà ordine perde il carrello della richiesta (le
// registrazioni vere della 3.71.1 e della 3.73.0, ordini di soli esami POC):
// un inserimento risponde «ORA-20965 … Progressivo richiesta …-1 già
// utilizzato», e da lì il carrello si rilegge vuoto. In quella richiesta non si
// manda più niente e non la si conferma: dopo un attimo (2 s) il giro si rifà
// da capo, UNA volta, con «Crea» di nuovo e tutti gli esami, e si conferma
// quella nuova. Due volte di fila: l'errore di sempre. Nessun promemoria, mai.
async function scenarioCarrelloPerso(browser) {
  const ESAMI = ["CREATININEMIA", "EMOCROMOCITOMETRICO", "TROPONINA"];   // tre POC: un erogatore, una richiesta
  for (const [scen, perso] of [["ora-carrello-perso-rifatta", 2], ["ora-carrello-perso-due-volte", [2, 2]]]) {
    const mock = createMock({ carrelloPerso: perso });
    const tempi = [];   // quando partono «Crea» e gli inserimenti
    const { context, page } = await newPage(browser, mock, { ritardo: (u, req) => {
      if (/Insert=Inserisci/.test(u)) tempi.push({ t: Date.now(), cosa: "insert", rid: new URL(u).searchParams.get("RICHIESTA_ID") });
      else if (req.method() === "POST" && /ccsForm=RICHIESTACrea/.test(u)) tempi.push({ t: Date.now(), cosa: "crea" });
      return 0;
    } });
    await page.goto(mock.patientUrl);
    await richieste(page);
    await $panel(page, "#q").fill("dolore toracico");
    for (const e of ESAMI) await $panel(page, `.opt[title*="${e}"]`).click();
    await $panel(page, "#goconfirm").click();
    const due = Array.isArray(perso);
    let rossa = "";
    if (due) rossa = await errore(page, { timeout: 45000 }).catch(() => "");
    else for (const t0 = Date.now(); Date.now() - t0 < 45000 && !confermePost(mock).length; ) await page.waitForTimeout(200);
    await page.waitForTimeout(500);
    const rids = Object.keys(mock.state.richieste);
    const [r1, r2] = rids;
    const ins = (r) => mock.state.requests.filter((q) => q.params.Insert === "Inserisci" && q.params.RICHIESTA_ID === r);
    const crea = mock.state.requests.filter((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("RICHIESTACrea"));
    check(scen, rids.length === 2 && crea.length === 2, `due richieste, due «Crea» — mai una terza (got ${rids.length} richieste, ${crea.length} Crea)`);
    check(scen, !!r1 && mock.state.perse[0] === r1 && mock.state.richieste[r1].confirmed === false && ins(r1).length === 2,
      `la prima, col carrello perso: mai confermata, e dopo l'«ORA-» niente più mandato lì dentro (got ${r1 && ins(r1).length} inserimenti)`);
    const tOra = (tempi.filter((x) => x.cosa === "insert" && x.rid === r1)[1] || {}).t;   // il secondo inserimento: l'«ORA-»
    const tCrea2 = (tempi.filter((x) => x.cosa === "crea")[1] || {}).t;
    check(scen, !!tOra && !!tCrea2 && tCrea2 - tOra >= 1900, `la nuova nasce dopo un attimo, non subito (got ${tOra && tCrea2 ? tCrea2 - tOra : "?"} ms)`);
    if (!due) {
      const r = mock.state.richieste[r2];
      const codici = [...(r ? r.cart.keys() : [])].sort();
      check(scen, !!r && r.confirmed === true && confermePost(mock).length === 1 && confermePost(mock)[0].params.RICHIESTA_ID === r2,
        `confermata la seconda, una volta sola (got ${confermePost(mock).map((q) => q.params.RICHIESTA_ID).join(",") || "nessuna conferma"})`);
      check(scen, codici.length === 3 && codici.every((c) => mock.state.insertCount[`${r2}:${c}`] === 1),
        `con tutti e tre gli esami, ognuno mandato una volta (got ${codici.join(",")})`);
    } else {
      check(scen, confermePost(mock).length === 0 && rids.every((r) => !mock.state.richieste[r].confirmed),
        "la seconda perde il carrello anche lei: niente confermato");
      check(scen, ins(r2).length === 2 && mock.state.perse[1] === r2, `e dopo il secondo «ORA-» niente più mandato (got ${r2 && ins(r2).length} inserimenti)`);
      await apriStriscia(page);
      const card = (await $panel(page, ".card").innerText()).replace(/\s+/g, " ");
      check(scen, /ORA-20965/.test(card) && /già la richiesta rifatta da capo/.test(card) && /non rimanda niente/.test(card),
        `l'errore di sempre, con le parole del gestionale (got: ${card.slice(0, 200)} · ${rossa})`);
    }
    const sorvegliate = await page.evaluate(() => JSON.parse(localStorage.getItem("psassist:daConfermare.v1") || "[]"));
    check(scen, !sorvegliate.some((x) => x.rid === r1 || (due && x.rid === r2)),
      `nessun promemoria «da confermare» per una richiesta lasciata (got ${JSON.stringify(sorvegliate.map((x) => x.rid))})`);
    const reg = await registroDi(page);
    check(scen, (reg.match(/ne creo una nuova/g) || []).length === 1 && new RegExp(`richiesta ${r1} non si usa più`).test(reg),
      `il Registro dice che la richiesta ${r1} è lasciata e se ne crea una nuova, una volta (got: ${(/[^\n]*non si usa più[^\n]*/.exec(reg) || ["niente"])[0].slice(0, 160)})`);
    await context.close();
  }
  // …e se «Nuova richiesta» riaprisse proprio quella lasciata, lì dentro non si rimanda niente
  const scen = "ora-carrello-perso-stessa-richiesta";
  const mock = createMock({ carrelloPerso: 2 });
  const { context, page } = await newPage(browser, mock, { riscrivi: (u, html) => {
    const prima = Object.keys(mock.state.richieste)[0];
    return prima && /MVPG=PsoRichiestaCreaRcs/.test(u) ? html.split(String(mock.state.nextRichiestaId - 1)).join(prima) : html;
  } });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("dolore toracico");
  for (const e of ESAMI) await $panel(page, `.opt[title*="${e}"]`).click();
  await $panel(page, "#goconfirm").click();
  const rossa = await errore(page, { su: null, timeout: 45000 }).catch(() => "");   // (si ferma prima di avere un carrello suo)
  const [r1] = Object.keys(mock.state.richieste);
  const ins = mock.state.requests.filter((q) => q.params.Insert === "Inserisci");
  check(scen, Object.keys(mock.state.richieste).length === 1 && ins.length === 2 && ins.every((q) => q.params.RICHIESTA_ID === r1) && !confermePost(mock).length,
    `la stessa richiesta riaperta: niente rimandato lì dentro, niente confermato (got ${ins.length} inserimenti, ${confermePost(mock).length} conferme)`);
  await apriStriscia(page);
  const card = (await $panel(page, ".card").innerText()).replace(/\s+/g, " ");
  check(scen, /riaperto la richiesta di prima/.test(card), `e lo dice (got: ${card.slice(0, 160)} · ${rossa})`);
  await context.close();
}

// «Confermata» solo con una PROVA: una pagina dello stesso episodio che
// elenca i fogli di quella richiesta. Il POST della conferma che risponde 500
// — o che ripresenta il carrello — non lo è: la pagina del paziente si legge
// (con le sue attese), e se non la elenca la pill è ambra, «Da controllare»,
// mai verde. Il carrello non la giudica: quanto ci ha messo la Conferma nella
// cornice non si sa (solo una Conferma tornata in fretta, nella scheda di un
// ordine, si guarda dal carrello). Nessuna seconda conferma da sola: un tocco
// apre il carrello.
async function scenarioConfirmPostFails(browser) {
  for (const [scen, opz, rifiuta] of [["confirm-500", { confirmFails: true }, false], ["confirm-ancora-carrello", {}, true]]) {
    const mock = createMock(opz);
    // il gestionale che alla Conferma risponde ripresentando l'elenco (200), senza confermare
    if (rifiuta) {
      const h = mock.handle;
      mock.handle = (req) => {
        if (req.method === "POST" && /ccsForm=Prestazioni/.test(req.url)) {
          mock.state.requests.push({ method: "POST", url: req.url, params: Object.fromEntries(new URL(req.url).searchParams), form: {} });
          const u = new URL(req.url); u.searchParams.delete("ccsForm");
          return h({ method: "GET", url: u.href });
        }
        return h(req);
      };
    }
    const { context, page } = await newPage(browser, mock);
    await registraStriscia(context);
    await page.goto(mock.patientUrl);
    await richieste(page);
    await $panel(page, "#q").fill("dolore toracico");
    await $panel(page, '.opt[title*="TROPONINA"]').click();
    await $panel(page, "#goconfirm").click();
    const ambra = await striscia(page, /Da controllare/, 40000).catch(() => "");
    const rid = Object.keys(mock.state.richieste)[0];
    check(scen, mock.state.richieste[rid].confirmed === false, "la richiesta resta non confermata");
    check(scen, /Da controllare/.test(ambra) && (await $panel(page, TONO("warn")).count()) === 1 && !/Non partita|Conferma di nuovo/.test(ambra),
      `pill ambra «Da controllare», mai «Non partita · Conferma di nuovo» su un forse (got: ${ambra})`);
    // la Conferma è partita: prima di rifarla, le sue richieste — non «premi tu Conferma» come se niente fosse
    check(scen, /guarda le sue richieste/.test(ambra), `e prima del carrello, le sue richieste (got: ${ambra})`);
    const testi = (await registrato(page)).testi;
    check(scen, !testi.some((t) => /Confermata|confermat[ia] \d/.test(t)), `mai verde, mai «Confermata» (got: ${testi.slice(-3).join(" | ")})`);
    const conferme = mock.state.requests.filter((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("Prestazioni"));
    check(scen, conferme.length === 1, `una conferma sola, mai ripetuta da sola (got ${conferme.length})`);
    const nPost = mock.state.requests.indexOf(conferme[0]);
    check(scen, mock.state.requests.slice(nPost + 1).some((q) => q.method === "GET" && q.params.MVPG === "PsoEpisodioClinicoAmbulatorio"),
      "per saperlo si è letta la pagina del paziente");
    check(scen, hits(mock, "RcsStampaEtichetteLISHMIMU") === 0 && hits(mock, "jasperservlet") === 0,
      "nessun PDF stampato per una conferma mai registrata");
    check(scen, (await page.locator("#psassist-print").count()) === 0, "nessun wizard di stampa");
    check(scen, /PsoEpisodioClinicoAmbulatorio/.test(page.url()), "la pagina non si è mossa da sola");
    await toccaStriscia(page);
    await page.waitForURL(/RcsRichiestaPrestazioniRicercaErogatore/, { timeout: 10000 });
    check(scen, new URL(page.url()).searchParams.get("RICHIESTA_ID") === rid, "un tocco: il carrello di quella richiesta");
    await page.waitForTimeout(1500);
    check(scen, mock.state.richieste[rid].confirmed === false && mock.state.requests.filter((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("Prestazioni")).length === 1,
      "e lì niente si conferma da solo: decide il medico");
    await context.close();
  }
}

// La conferma in cornice, con pazienza. (1) La pagina del paziente elenca la
// richiesta appena confermata solo dalla terza lettura (il LIS ci mette un
// po'): si rilegge prima di dire «non confermata», mai un secondo clic.
// (2) Il carrello caricato nella cornice arriva una volta senza la riga
// dell'ultimo esame: lo si ricarica e i controlli ripartono — un clic solo.
async function scenarioConfermaPaziente(browser) {
  for (const caso of ["prova-in-ritardo", "carrello-monco-una-volta"]) {
    const scen = `conferma-${caso}`;
    const mock = createMock({});
    let alterate = 0;
    const riscrivi = caso === "prova-in-ritardo"
      ? (u, html) => {
        const rid = Object.keys(mock.state.richieste)[0];
        if (!rid || !mock.state.richieste[rid].confirmed || alterate >= 2) return html;
        const via = html.replace(/<tr><td>Richiesta \d+<\/td><td>[\s\S]*?<\/td><\/tr>/g, "");
        if (via !== html) alterate++;
        return via;
      }
      : (u, html, req) => {
        if (alterate || req.resourceType() !== "document" || !req.frame().parentFrame() || !/MVPG=RcsRichiestaPrestazioniRicercaErogatore/.test(u)) return html;
        const via = html.replace(/<tr><td><a class="AFCDataLink" href="[^"]*Delete=Elimina[^"]*PRESTAZIONE=324[^"]*">[^<]*<\/a><\/td><\/tr>/g, "");
        if (via !== html) alterate++;
        return via;
      };
    const { context, page } = await newPage(browser, mock, { riscrivi });
    await page.goto(mock.patientUrl);
    await richieste(page);
    await $panel(page, "#q").fill("dolore toracico");
    await $panel(page, '.opt[title*="TROPONINA"]').click();
    await $panel(page, "#goconfirm").click();
    const ok = await page.waitForSelector("#psassist-print", { state: "attached", timeout: 50000 }).then(() => true).catch(() => false);
    const rid = Object.keys(mock.state.richieste)[0];
    const conferme = mock.state.requests.filter((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("Prestazioni"));
    check(scen, alterate === (caso === "prova-in-ritardo" ? 2 : 1) && ok && mock.state.richieste[rid].confirmed === true,
      `${caso === "prova-in-ritardo" ? "elencata solo alla terza lettura" : "carrello monco una volta"}: confermata, e la stampa parte (got ${alterate} pagine alterate · stampa ${ok})`);
    check(scen, conferme.length === 1, `un clic solo su Conferma (got ${conferme.length})`);
    const reg = await registroDi(page);
    check(scen, caso === "prova-in-ritardo" ? /non la elenca ancora: la rileggo fra 2 s/.test(reg) : /\(324\) non è nel carrello di questa pagina — rileggo il carrello/.test(reg),
      "e il Registro dice perché ha riletto");
    await context.close();
  }
}

async function scenarioAltroPresidio(browser) {
  const scen = "altro-presidio";
  // Same hospital group, another site: resources and exam codes are numbered
  // differently, names and LIS mnemonics are not. The panel must recognise
  // them by name and order anyway — never by trusting a stale id.
  const mock = createMock({ altroPresidio: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, "#q").fill("dispnea");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();   // POC
  await $panel(page, '.opt[title*="TROPONINA"]').click();             // POC (un erogatore, una richiesta)
  await $panel(page, "#go").click();
  await atterraCarrello(page, 40000);
  await apriStriscia(page);
  await page.waitForSelector("#psassist-host #confirmnow", { timeout: 5000 });

  const rid = Object.keys(mock.state.richieste)[0];
  const cart = [...mock.state.richieste[rid].cart.keys()].sort();
  check(scen, JSON.stringify(cart) === JSON.stringify(["320", "324"]),
    `i due esami arrivano al LIS giusti (got ${cart})`);
  const dup = Object.entries(mock.state.insertCount).filter(([, n]) => n !== 1);
  check(scen, dup.length === 0, "ogni esame inviato una volta sola");
  const reg = await page.evaluate(() => JSON.parse(sessionStorage.getItem("psassist:log.999001") || "{}").lines?.join("\n") || "");
  check(scen, /risorsa di questo presidio/.test(reg), "il Registro dichiara la risorsa tradotta");
  check(scen, /codice di questo presidio/.test(reg), "e il codice tradotto");

  // typography differs between sites: an en dash is not a rename
  const mock2 = createMock({ altroPresidio: true });
  const b2 = await newPage(browser, mock2);
  await b2.page.goto(mock2.patientUrl);
  await richieste(b2.page);
  await b2.page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(b2.page, "#q").fill("dispnea");
  await $panel(b2.page, '.opt[title*="EMOGASANALISI VENOSA"]').first().click();
  await $panel(b2.page, "#go").click();
  await atterraCarrello(b2.page, 40000);
  const rid2 = Object.keys(mock2.state.richieste)[0];
  check(scen, mock2.state.richieste[rid2].cart.has("3"),
    "«VENOSA» che qui si chiama «CAPILLARE», stesso mnemonico, non ferma l'ordine");
  const reg2 = await b2.page.evaluate(() => JSON.parse(sessionStorage.getItem("psassist:log.999001") || "{}").lines?.join("\n") || "");
  check(scen, /stesso esame, nome diverso in questa sede/.test(reg2), "e la differenza è dichiarata nel Registro");
  await b2.context.close();
  check(scen, /esami in carrello, verificati/.test(await $panel(page, ".banner.ok").innerText()), "la ricevuta è quella di sempre");
  await context.close();
}

async function scenarioPresidioSconosciuto(browser) {
  const scen = "presidio-sconosciuto";
  // A resource whose NAME does not match anything known: no guessing — stop,
  // and say exactly what this richiesta offers.
  // another site's ids AND a name nothing can be matched against
  const mock = createMock({ altroPresidio: true, resLabels: { "00660001P": "SETTORE ANALISI SPECIALI 7" } });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, "#q").fill("controllo");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, "#go").click();
  await errore(page);
  await apriStriscia(page);
  const banner = await $panel(page, ".banner.err").innerText();
  check(scen, /Questa richiesta offre/.test(banner), `l'errore dice cosa c'è davvero (got: ${banner.replace(/\s+/g, " ").slice(0, 80)})`);
  check(scen, Object.keys(mock.state.insertCount).length === 0, "e non invia nulla");
  await context.close();
}

async function scenarioLagVerify(browser) {
  const scen = "lag-verify";
  // the DEL row for 320 stays hidden for the first 2 list renders after the add
  const mock = createMock({ lagRenders: { 320: 2 } });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("controllo");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, "#go").click();
  await page.waitForURL(/RcsRichiestaPrestazioniRicercaErogatore/, { timeout: 30000 });
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.insertCount[`${rid}:320`] === 1, "verifica in ritardo NON causa un secondo Insert");
  check(scen, mock.state.richieste[rid].cart.has("320"), "esame nel carrello");
  await context.close();
}

// Una rilettura di verifica risponde con l'elenco di un'ALTRA richiesta dello
// stesso episodio (lì l'esame non c'è). Prima quell'elenco diventava il
// modello, e anche le riletture dopo andavano sull'altra richiesta: «non
// risulta nel carrello» per un esame che c'era. Si conta il tentativo e si
// rilegge il nostro.
async function scenarioVerificaAltroElenco(browser) {
  const scen = "verifica-altro-elenco";
  const mock = createMock({ lagRenders: { 320: 2 } });
  let falsata = 0;
  const { context, page } = await newPage(browser, mock, {
    riscrivi: (u, html) => {
      if (falsata || !/MVPG=RcsRichiestaPrestazioniRicercaErogatore/.test(u) || /Insert=/.test(u)) return html;
      const rid = new URL(u).searchParams.get("RICHIESTA_ID");
      if (!mock.state.insertCount[`${rid}:320`]) return html;
      falsata++;
      const altra = String(Number(rid) + 7);
      mock.state.allocated[altra] = mock.state.allocated[rid];
      mock.state.richieste[altra] = { quesito: "altra", cart: new Map(), confirmed: false };
      return html.replace(new RegExp(`RICHIESTA_ID=${rid}`, "g"), `RICHIESTA_ID=${altra}`)
        .replace(/<tr><td><a class="AFCDataLink" href="[^"]*Delete=Elimina[^"]*PRESTAZIONE=320[^"]*">[^<]*<\/a><\/td><\/tr>/g, "");
    },
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("controllo");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, "#go").click();
  const fine = await striscia(page, /Conferma dal gestionale|completa a mano/, 60000).catch(() => "");
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, falsata === 1 && /Conferma dal gestionale/.test(fine), `l'elenco dell'altra richiesta non si usa: verificato sul nostro (got: ${falsata} · ${fine || "niente"})`);
  check(scen, mock.state.insertCount[`${rid}:320`] === 1 && mock.state.richieste[rid].cart.has("320"), "un invio solo, ed è in carrello");
  check(scen, !mock.state.requests.some((q) => q.params.RICHIESTA_ID === String(Number(rid) + 7)), "e nessuna rilettura va sull'altra richiesta");
  check(scen, /è tornato l'elenco di un'altra richiesta o risorsa/.test(await registroDi(page)), "il Registro lo dice");
  await context.close();
}

// La riga «Elimina» di un esame in carrello porta RICHIESTA_PRESTAZIONE_PROG
// (nelle pagine vere sì, nel simulatore no: la si aggiunge). Se è il primo
// link dell'elenco, da lì nasce l'indirizzo di ogni rilettura: non deve
// portarselo dietro.
async function scenarioElencoSenzaProg(browser) {
  const scen = "elenco-senza-prog";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock, {
    riscrivi: (u, html) => html.replace(/(href="[^"]*Delete=Elimina[^"]*)(&PRESTAZIONE=\d+")/g, "$1&RICHIESTA_PRESTAZIONE_PROG=9$2"),
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("dispnea");
  // l'emogas venosa (codice 3) è la prima riga dell'elenco del POC: entrata, il primo link è il suo «Elimina»
  await $panel(page, "#q").fill("EMOGASANALISI VENOSA POC (");
  await $panel(page, '.acitem:has-text("EMOGASANALISI VENOSA POC (")').first().click();
  await $panel(page, ".opt[title*=\"EMOCROMOCITOMETRICO\"]").click();
  await $panel(page, "#go").click();
  await atterraCarrello(page, 30000).catch(() => {});
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.richieste[rid]?.cart.has("3") && mock.state.richieste[rid]?.cart.has("320"), "i due esami in carrello");
  const conProg = mock.state.requests.filter((q) => "RICHIESTA_PRESTAZIONE_PROG" in q.params);
  check(scen, conProg.length === 0 && !/RICHIESTA_PRESTAZIONE_PROG/.test(page.url()),
    `nessuna rilettura (né il carrello finale) porta RICHIESTA_PRESTAZIONE_PROG (got ${conProg.length}: ${conProg.slice(0, 2).map((q) => q.params.MVPG).join(", ")})`);
  await context.close();
}

async function scenarioLagVerifyLento(browser) {
  const scen = "lag-verify-lento";
  // il gestionale carico: la riga dell'emocromo compare in carrello solo dopo
  // parecchie riletture dell'elenco
  const mock = createMock({ lagRenders: { 320: 6 } });   // 3 riletture in 4 secondi non bastavano
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("controllo");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, "#go").click();
  await page.waitForURL(/RcsRichiestaPrestazioniRicercaErogatore/, { timeout: 60000 });
  const fine = await striscia(page, /Conferma dal gestionale|completa a mano/, 60000);
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, /Conferma dal gestionale/.test(fine) && mock.state.insertCount[`${rid}:320`] === 1,
    `un carrello lento: l'esame si ritrova rileggendo più a lungo, mandato una volta sola (got: ${fine})`);
  await context.close();
}

async function scenarioNeverVisible(browser) {
  const scen = "hard-stop";
  const mock = createMock({ neverAdd: ["159"] }); // server "loses" the add
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("controllo");
  // solo Urgenze (una richiesta: «Crea» atterra sul POC, poi il «Risorsa»):
  // la PCT (persa dal server) parte per prima, la PCR non deve partire mai
  await $panel(page, '.opt[title*="PROCALCITONINA"]').click();
  await $panel(page, '.opt[title*="PROTEINA C REATTIVA"]').click();
  await $panel(page, "#go").click();
  const rossa = await errore(page);
  // mandato e non visto è «da controllare» (mai da rifare); mai partito, «manca»
  check(scen, /Mancano: PCR/.test(rossa) && /Da controllare: PROCALCITONINA/.test(rossa) && !/Mancano:[^·]*PROCALCITONINA/.test(rossa),
    `la striscia separa «Mancano» da «Da controllare» (got: ${rossa})`);
  check(scen, new URL(page.url()).searchParams.get("RISORSA_ID") === RES.URGENZE,
    "e si atterra sul carrello dell'erogatore della richiesta (Urgenze), non sul POC dove l'ha aperta «Crea»");
  await apriStriscia(page);
  const banner = await $panel(page, ".banner.err").innerText();
  check(scen, /non risulta nel carrello/i.test(banner), `messaggio hard-stop chiaro (got: ${banner.slice(0, 80)})`);
  const controlla = await page.locator("#psassist-host .chip.controlla").allInnerTexts();
  const manca = await page.locator("#psassist-host .chip.manca").allInnerTexts();
  check(scen, controlla.length === 1 && /PROCALCITONINA/.test(controlla[0]) && manca.length === 1 && /PCR/.test(manca[0]),
    `nel resoconto: «Da controllare» la PCT, «Da aggiungere a mano» la PCR (got ${controlla} / ${manca})`);
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.insertCount[`${rid}:159`] === 1, "esame perso inviato UNA volta sola");
  check(scen, !mock.state.insertCount[`${rid}:293`], "gli esami successivi NON vengono inviati dopo lo stop");
  check(scen, mock.state.richieste[rid].confirmed === false, "nessuna conferma dopo hard-stop");
  await shot(page, scen);
  await context.close();
}

// Una prestazione «a riflesso» entra in carrello col codice dell'esame che ne
// deriva: cercare il proprio numero non la trova più, e il vecchio motore si
// fermava dicendo che non era entrata mentre invece c'era.
async function scenarioRiflesso(browser) {
  const scen = "riflesso";
  const mock = createMock({ riflesso: { 16: { code: "17", label: "BILIRUBINA TOTALE (1341)" } } });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("ittero");
  await $panel(page, '[data-espandi="Epatico"]').click();   // gli epatici stanno dentro «Epatico ▸»
  await $panel(page, '.opt[title*="BILIRUBINA"]').click();
  await $panel(page, "#go").click();
  await atterraCarrello(page);
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.richieste[rid].cart.has("17"), "l'esame a riflesso è in carrello col suo codice derivato");
  check(scen, mock.state.insertCount[`${rid}:16`] === 1, "inviato una volta sola");
  await apriStriscia(page);
  const err = await $panel(page, ".banner.err").count();
  check(scen, err === 0, "nessun errore: la riga nuova col nome giusto vale come conferma");
  const ok = await $panel(page, ".banner.ok").innerText().catch(() => "");
  check(scen, /1 esame in carrello, verificato/.test(ok), `ricevuta corretta (got: ${ok.trim().slice(0, 40)})`);
  await context.close();

  // …ma una riga nuova che NON è l'esame chiesto non vale come conferma:
  // il carrello cresce e il motore si ferma lo stesso.
  const scen2 = "riflesso-estraneo";
  const mock2 = createMock({ riflesso: { 159: { code: "555", label: "ANTITROMBINA III (1450)" } } });
  const b = await newPage(browser, mock2);
  await b.page.goto(mock2.patientUrl);
  await richieste(b.page);
  await $panel(b.page, "#q").fill("controllo");
  await $panel(b.page, '.opt[title*="PROCALCITONINA"]').click();
  await $panel(b.page, "#go").click();
  await errore(b.page);
  await apriStriscia(b.page);
  const banner = await $panel(b.page, ".banner.err").innerText();
  check(scen2, /non risulta nel carrello/i.test(banner), `si ferma comunque (got: ${banner.trim().slice(0, 60)})`);
  const rid2 = Object.keys(mock2.state.richieste)[0];
  check(scen2, mock2.state.insertCount[`${rid2}:159`] === 1, "e non reinvia niente");
  await b.context.close();
}

// Il server risponde all'inserimento con una pagina che non è l'elenco:
// l'esame è entrato lo stesso, e si vede rileggendo il carrello.
async function scenarioAvvisoDopoInsert(browser) {
  const scen = "avviso-dopo-insert";
  const mock = createMock({ avvisoDopoInsert: ["159"] });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  await $panel(page, '.opt[title*="PROCALCITONINA"]').click();
  await $panel(page, "#go").click();
  await atterraCarrello(page);
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.richieste[rid].cart.has("159"), "esame in carrello");
  check(scen, mock.state.insertCount[`${rid}:159`] === 1, "una pagina inattesa non fa reinviare l'esame");
  await apriStriscia(page);
  const err = await $panel(page, ".banner.err").count();
  check(scen, err === 0, "nessun errore: il carrello riletto dice che c'è");
  await registro(page);
  const reg = await $panel(page, ".log").innerText();
  check(scen, /rileggo il carrello/.test(reg), `il Registro dice che è successo (got: ${(/[^\n]*rilegg[^\n]*/.exec(reg) || ["niente"])[0].slice(0, 70)})`);
  await context.close();
}

// L'elenco a volte arriva monco: la riga di un esame c'è, ma la pagina non la
// mostra. Qui lo si simula riscrivendo la risposta del server.
const togliRiga = (codice) => (html) => html.replace(
  new RegExp(`<tr><td><a class="AFCDataLink" href="[^"]*Insert=Inserisci[^"]*[?&]PRESTAZIONE=${codice}&[^"]*">[^<]*</a></td></tr>`, "g"), "");
const togliTutteLeRighe = (html) => html.replace(/<tr><td><a class="AFCDataLink" href="[^"]*Insert=Inserisci[^"]*">[^<]*<\/a><\/td><\/tr>/g, "");
const chiaviUrl = (u) => [...new URL(u).searchParams.keys()].join(",");

// La riga di un esame che l'elenco non mostra (a volte arriva monco): si
// rilegge UNA volta con la ricerca del gestionale — l'elenco stesso, con
// s_PRESTAZIONE, una semplice lettura — e la riga che compare passa per la
// strada di sempre: nome vivo controllato, un invio solo. Mai un indirizzo
// costruito: se la riga non c'è nemmeno lì, non si manda niente («Mancano»).
async function scenarioRigaCercata(browser) {
  const scen = "riga-cercata";
  const intero = (u) => !new URL(u).searchParams.get("s_PRESTAZIONE");   // l'elenco senza ricerca
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock, { riscrivi: (u, h) => (intero(u) ? togliRiga("159")(h) : h) });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  await $panel(page, '.opt[title*="PROCALCITONINA"]').click();
  await $panel(page, '[data-espandi="Epatico"]').click();   // gli epatici stanno dentro «Epatico ▸»
  await $panel(page, '.opt[title*="LIPASI"]').click();
  await $panel(page, "#goconfirm").click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 40000 }).catch(() => {});
  const rid = Object.keys(mock.state.richieste)[0];
  const cerca = mock.state.requests.filter((q) => q.params.MVPG === "RcsRichiestaPrestazioniRicercaErogatore" && q.params.s_PRESTAZIONE);
  check(scen, cerca.length === 1 && cerca[0].method === "GET" && cerca[0].params.s_PRESTAZIONE === "1690" && !cerca[0].params.Insert
    && cerca[0].params.RICHIESTA_ID === rid && cerca[0].params.RISORSA_ID === RES.URGENZE,
    `una sola rilettura con la ricerca del gestionale, per mnemonico (got ${cerca.map((q) => q.params.s_PRESTAZIONE).join(",") || "nessuna"})`);
  check(scen, mock.state.insertCount[`${rid}:159`] === 1 && mock.state.richieste[rid].cart.has("159"),
    "la riga trovata lì: inviata una volta, ed è in carrello");
  check(scen, mock.state.richieste[rid].confirmed === true,
    "e la conferma automatica passa: il carrello confrontato è quello intero, non quello della ricerca");
  check(scen, /riletto con la ricerca del gestionale/.test(await registroDi(page)), "il Registro lo dice");
  await context.close();

  // …la riga non c'è nemmeno con la ricerca: niente si manda, la PCT «manca».
  // L'elenco poteva essere venuto male: il giro ritenta da solo, UNA volta, e
  // anche lì niente — si ferma come sempre, e «↻ Riprova» resta al medico.
  const scen2 = "riga-assente";
  const mock2 = createMock({});
  const b = await newPage(browser, mock2, { riscrivi: (u, h) => togliRiga("324")(h) });
  await b.page.goto(mock2.patientUrl);
  await richieste(b.page);
  await $panel(b.page, "#q").fill("febbre");
  // (un erogatore: EMOCROMO e TROPONINA, la sua riga manca)
  await $panel(b.page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(b.page, '.opt[title*="TROPONINA"]').click();
  await $panel(b.page, "#goconfirm").click();
  const rossa = await errore(b.page);
  const rid2 = Object.keys(mock2.state.richieste)[0];
  check(scen2, /Mancano: TROPONINA/.test(rossa), `striscia rossa: «Mancano: TROPONINA US» (got: ${rossa})`);
  check(scen2, !mock2.state.requests.some((q) => q.params.Insert === "Inserisci" && q.params.PRESTAZIONE === "324"),
    "nessun indirizzo d'inserimento per la TROPONINA è stato chiesto");
  const cercate = () => mock2.state.requests.filter((q) => q.params.s_PRESTAZIONE).length;
  check(scen2, cercate() === 2, `cercata una volta per giro: il giro e il suo unico ritentativo da solo (got ${cercate()})`);
  check(scen2, mock2.state.insertCount[`${rid2}:320`] === 1, `l'EMOCROMO già entrato si ritrova, mai rimandato (${JSON.stringify(mock2.state.insertCount)})`);
  check(scen2, mock2.state.richieste[rid2].confirmed === false
    && !mock2.state.requests.some((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("Prestazioni")), "e niente confermato");
  check(scen2, new URL(b.page.url()).searchParams.get("RISORSA_ID") === RES.POC, "la scheda è sul carrello dell'erogatore della richiesta");
  const n2 = mock2.state.requests.length;
  await b.page.waitForTimeout(3000);
  check(scen2, mock2.state.requests.length === n2, "e un terzo giro da solo non parte");
  check(scen2, /ritentato una volta da solo/.test(await registroDi(b.page)), "il Registro dice «ritentato una volta da solo»");
  await apriStriscia(b.page);
  check(scen2, /ricerca del gestionale/.test(await $panel(b.page, ".banner.err").innerText()), "e il motivo dice che è stata cercata");
  const bottoni = await b.page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".commit button")].map((x) => x.id));
  check(scen2, ["riprova", "svuota", "chiudi"].every((x) => bottoni.includes(x)),
    `il resoconto di sempre: «↻ Riprova i mancanti», «Svuota il carrello e ricomincia», «Chiudi» (got ${bottoni.join(",")})`);
  // «↻ Riprova» del medico: un giro suo, e se si ferma ancora, niente da solo
  const ricarica = b.page.waitForEvent("load", { timeout: 40000 });
  await $panel(b.page, "#riprova").click();
  await ricarica;
  await striscia(b.page, /Non partita/, 20000).catch(() => "");
  await b.page.waitForTimeout(3000);
  check(scen2, cercate() === 3 && !mock2.state.insertCount[`${rid2}:324`],
    `«↻ Riprova» del medico cerca ancora, una volta, e non ritenta più da solo (got ${cercate()} ricerche)`);
  await b.context.close();

  // …la ricerca la mostra, ma il suo codice oggi porta un altro nome: il
  // controllo del nome vivo la ferma PRIMA dell'invio, come ogni altra riga
  const scen3 = "riga-cercata-altro-nome";
  const mock3 = createMock({});
  const altro = (h) => h.replace(/(PRESTAZIONE=159[^"]*">0-159 )[^<]*/g, "$1ANTITROMBINA III (1450)");
  const c = await newPage(browser, mock3, { riscrivi: (u, h) => (intero(u) ? togliRiga("159")(h) : altro(h)) });
  await c.page.goto(mock3.patientUrl);
  await richieste(c.page);
  await $panel(c.page, "#q").fill("febbre");
  await $panel(c.page, '.opt[title*="PROCALCITONINA"]').click();
  await $panel(c.page, "#goconfirm").click();
  const rossa3 = await errore(c.page);
  check(scen3, /Mancano: PROCALCITONINA/.test(rossa3), `si ferma: «Mancano: PROCALCITONINA» (got: ${rossa3})`);
  check(scen3, !mock3.state.requests.some((q) => q.params.Insert === "Inserisci"), "e non manda niente");
  await apriStriscia(c.page);
  check(scen3, /oggi si chiama «ANTITROMBINA III/.test(await $panel(c.page, ".banner.err").innerText()), "dicendo che quel codice oggi è un altro esame");
  await c.context.close();
}

const confermePost = (mock) => mock.state.requests.filter((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("Prestazioni"));

// «Se conferma e manca un esame, riprova a mandarlo una volta.» Un giro che si
// ferma con esami mai partiti — per un elenco venuto male, e con niente «da
// controllare» — ritenta da solo, UNA volta: è «↻ Riprova i mancanti» com'è
// (carrello riletto dal server, quelli già entrati solo cercati, partono i mai
// partiti, la conferma del primo giro). Qui la riga della TROPONINA manca una volta
// sola — anche alla ricerca del gestionale — e poi c'è.
async function scenarioRiprovaDaSolo(browser) {
  const scen = "riprova-da-solo";
  const mock = createMock({});
  let monca = true;
  const { context, page } = await newPage(browser, mock, { riscrivi: (u, h) => {
    if (!monca) return h;
    if (new URL(u).searchParams.get("s_PRESTAZIONE")) monca = false;   // dopo la ricerca l'elenco torna intero
    return togliRiga("324")(h);
  } });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  // (un erogatore: EMOCROMO e TROPONINA, la riga della TROPONINA manca una volta)
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#goconfirm").click();
  // (i passi stanno nel pannello aperto del giro: lì si legge il ritentativo)
  const riprovo = await page.waitForFunction(() => {
    const t = (document.getElementById("psassist-host")?.shadowRoot?.querySelector(".card .steps")?.innerText || "").replace(/\s+/g, " ");
    return /Riprovo 1 esame/.test(t) ? t : false;
  }, null, { timeout: 25000 }).then((h) => h.jsonValue()).catch(() => "");
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 30000 }).catch(() => {});
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, /Riprovo 1 esame…/.test(riprovo), `il giro lo dice, fra i suoi passi: «Riprovo 1 esame…» (got: ${riprovo.slice(0, 120) || "niente"})`);
  check(scen, mock.state.insertCount[`${rid}:320`] === 1 && mock.state.insertCount[`${rid}:324`] === 1 && Object.keys(mock.state.insertCount).length === 2,
    `ogni esame mandato una volta: l'EMOCROMO già entrato si ritrova, parte la TROPONINA (${JSON.stringify(mock.state.insertCount)})`);
  check(scen, Object.keys(mock.state.richieste).length === 1 && confermePost(mock).length === 1 && mock.state.richieste[rid].confirmed === true,
    `stessa richiesta, confermata una volta, come il primo giro (got ${confermePost(mock).length} conferme)`);
  check(scen, [...mock.state.richieste[rid].cart.keys()].sort().join(",") === "320,324", "confermati EMOCROMO e TROPONINA");
  const reg = await registroDi(page);
  check(scen, /riprovo da solo, una volta, i mancanti: TROPONINA US/.test(reg) && /già presente ✓ EMOCROMO/.test(reg),
    "il Registro dice che ha ritentato da solo, e che l'EMOCROMO l'ha solo ritrovato");
  await page.keyboard.press("Escape");
  await context.close();

  // …ma con un esame «da controllare» (mandato e non visto) niente da solo: il
  // medico guarda prima — mai il rischio di un doppio. L'EMOCROMO parte e il
  // server non lo prende; al «↻ Riprova» del medico la riga della TROPONINA arriva
  // monca (un elenco venuto male), ma l'EMOCROMO è ancora da controllare.
  const scen2 = "riprova-da-solo-da-controllare";
  // (un erogatore: la CREATININA entra, l'EMOCROMO parte e si perde, la TROPONINA manca)
  const mock2 = createMock({ neverAdd: ["320"] });
  let monca2 = false;
  const b = await newPage(browser, mock2, { riscrivi: (u, h) => (monca2 ? togliRiga("324")(h) : h) });
  await b.page.goto(mock2.patientUrl);
  await richieste(b.page);
  await $panel(b.page, "#q").fill("dolore toracico");
  await $panel(b.page, '.opt[title*="CREATININEMIA"]').click();
  await $panel(b.page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(b.page, '.opt[title*="TROPONINA"]').click();
  await $panel(b.page, "#goconfirm").click();
  await errore(b.page, { timeout: 40000 });
  const rid2 = Object.keys(mock2.state.richieste)[0];
  monca2 = true;
  await apriStriscia(b.page);
  const ricarica = b.page.waitForEvent("load", { timeout: 40000 });
  await $panel(b.page, "#riprova").click();
  await ricarica;
  const rossa2 = await striscia(b.page, /Non partita/, 20000).catch(() => "");
  const n2 = mock2.state.requests.length;
  await b.page.waitForTimeout(3000);
  check(scen2, /Mancano: TROPONINA/.test(rossa2) && /Da controllare: EMOCROMO/.test(rossa2),
    `fermo di nuovo: la TROPONINA manca, l'EMOCROMO è da controllare (got: ${rossa2 || "niente"})`);
  check(scen2, mock2.state.requests.length === n2 && mock2.state.requests.filter((q) => q.params.s_PRESTAZIONE).length === 1,
    "niente ritentativo da solo: una ricerca sola, e poi più niente");
  check(scen2, !mock2.state.insertCount[`${rid2}:324`] && mock2.state.insertCount[`${rid2}:320`] === 1 && confermePost(mock2).length === 0,
    `la TROPONINA mai mandata, l'EMOCROMO una volta sola, niente confermato (${JSON.stringify(mock2.state.insertCount)})`);
  check(scen2, !/da solo/.test(await registroDi(b.page)), "e il Registro non parla di ritentativi");
  await b.context.close();

  // …e niente da solo dopo una sessione scaduta: lì si rifà l'accesso.
  const scen3 = "riprova-da-solo-sessione";
  const mock3 = createMock({});
  const c = await newPage(browser, mock3, {
    // la sessione muore proprio sulla ricerca della TROPONINA
    ritardo: (u) => { if (new URL(u).searchParams.get("s_PRESTAZIONE")) mock3.state.expireAfter = mock3.state.requests.length; return 0; },
    riscrivi: (u, h) => togliRiga("324")(h),
  });
  await c.page.goto(mock3.patientUrl);
  await richieste(c.page);
  await $panel(c.page, "#q").fill("febbre");
  await $panel(c.page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(c.page, '.opt[title*="TROPONINA"]').click();
  await $panel(c.page, "#goconfirm").click();
  const rossa3 = await errore(c.page, { su: null });
  const n3 = mock3.state.requests.length;
  await c.page.waitForTimeout(3000);
  check(scen3, /Sessione scaduta|rifai l'accesso/i.test(rossa3), `«Non partita · rifai l'accesso» (o il resoconto: «Sessione scaduta») (got: ${rossa3})`);
  check(scen3, mock3.state.requests.length === n3 && mock3.state.requests.filter((q) => q.params.s_PRESTAZIONE).length === 1
    && !/da solo/.test(await registroDi(c.page)), "nessun ritentativo da solo");
  await c.context.close();
}

// Il medico clicca nel gestionale mentre la cornice sta ancora confermando: la
// pagina se ne va, e la conferma automatica con lei — non riparte da sola più
// tardi su un carrello aperto a mano. Resta un segno (solo numeri): passati i
// 2 minuti (qui accorciati), la pagina di quell'episodio dice «Da controllare · guarda le sue
// richieste…», sotto «la richiesta delle HH:MM non risulta confermata». Confermata dal gestionale, il
// segno se ne va.
async function scenarioConfermaInterrotta(browser) {
  const scen = "conferma-interrotta";
  const mock = createMock({});
  // solo la cornice nascosta è lenta: il tempo di cambiare pagina durante «Confermo…»
  const ritardo = (u, req) => { try { return req.isNavigationRequest() && req.frame().parentFrame() ? 4000 : 0; } catch { return 0; } };
  const { context, page } = await newPage(browser, mock, { pill: true, ritardo });
  await context.addInitScript(() => { try { localStorage.setItem("psassist:attesaConferma.ms", "5000"); } catch { /* niente */ } });
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host #expand", { state: "attached" });
  await $panel(page, "#expand").click();
  await richieste(page);
  await $panel(page, "#q").fill("dolore toracico");
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, "#goconfirm").click();
  await striscia(page, /Confermo/, 30000);
  const t0 = Date.now();
  await page.waitForTimeout(300);
  await page.goto(mock.patientUrl);   // un clic qualunque nel gestionale
  await page.waitForSelector("#psassist-host #expand", { state: "attached" });
  await page.waitForTimeout(300);
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.richieste[rid].confirmed === false && confermePost(mock).length === 0, "la conferma è morta con la pagina");
  const segno = await page.evaluate(() => JSON.parse(localStorage.getItem("psassist:daConfermare.v1") || "[]"));
  check(scen, segno.length === 1 && segno[0].rid === rid && segno[0].ep === "999001" && segno[0].n === 2 && !/ROSSI|MARIO/i.test(JSON.stringify(segno)),
    `resta il segno, solo numeri (got ${JSON.stringify(segno).slice(0, 140)})`);
  check(scen, !/non confermata|non risulta confermata/i.test(await $panel(page, "#expand").innerText()), "prima del tempo la pill non dice niente");
  const avviso = await striscia(page, /Da controllare.*la richiesta delle \d\d:\d\d non risulta confermata/, 15000).catch(() => "");
  check(scen, /apri il carrello/.test(avviso) && (await $panel(page, TONO("warn")).count()) === 1,
    `passato il tempo, la pagina dello stesso episodio lo dice, ambra (got: ${avviso})`);
  check(scen, Date.now() - t0 >= 4000, "e non prima");
  check(scen, confermePost(mock).length === 0, "niente si è confermato da solo");
  await $panel(page, ".pill.run").click();
  await page.waitForURL(/RcsRichiestaPrestazioniRicercaErogatore/, { timeout: 10000 });
  check(scen, new URL(page.url()).searchParams.get("RICHIESTA_ID") === rid, "un tocco apre il carrello di quella richiesta");
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await page.waitForTimeout(1500);
  check(scen, mock.state.richieste[rid].confirmed === false && confermePost(mock).length === 0,
    "e lì la conferma automatica non riparte da sola: decide il medico");
  check(scen, !/non confermata|non risulta confermata/i.test(await $panel(page, ".wrap").innerText()), "sul carrello di quella richiesta l'avviso non serve");
  // il medico conferma dal gestionale: la pagina dopo la elenca coi suoi fogli, e il segno se ne va
  await page.locator('form[name="Prestazioni"] input[name="Update"]').click();
  await page.waitForSelector('a[title="Richieste Laboratorio"]', { timeout: 15000 });
  await page.waitForTimeout(800);
  check(scen, mock.state.richieste[rid].confirmed === true && confermePost(mock).length === 1, "confermata a mano, una volta");
  const dopo = await page.evaluate(() => JSON.parse(localStorage.getItem("psassist:daConfermare.v1") || "[]"));
  check(scen, !dopo.some((x) => x.rid === rid), "vista confermata, non la si sorveglia più");
  await context.close();
}

// Una navigazione decisa dal programma non si porta mai via quello che il
// medico sta scrivendo nel gestionale: cursore in un campo, testo cambiato, un
// tasto da meno di 15 secondi. La scheda resta dov'è, la pill dice «… · tocca
// per il carrello», e un tocco ci porta.
async function scenarioNonMangiaLaScrittura(browser) {
  for (const [scen, opz, bottone, attesa] of [
    ["scrive-revisione", {}, "#go", /Conferma dal gestionale · tocca per il carrello/],
    ["scrive-errore", { mislabel: { 324: "ANTITROMBINA III (1450)" } }, "#goconfirm", /Mancano: TROPONINA US · tocca per il carrello/],
  ]) {
    const mock = createMock(opz);
    const { context, page } = await newPage(browser, mock, { ritardo: (u) => (/Insert=Inserisci/.test(u) ? 600 : 0) });
    await page.goto(mock.patientUrl);
    await richieste(page);
    await $panel(page, "#q").fill("febbre");
    await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
    await $panel(page, '.opt[title*="TROPONINA"]').click();
    await $panel(page, bottone).click();
    // (il pannello resta aperto: il giro nel corpo, la sua riga nel chip in intestazione)
    await page.waitForSelector("#psassist-host .card #stopbtn", { timeout: 15000 });
    const diario = page.locator('textarea[name="DIARIO"]');
    await diario.click();
    const testo = "Paziente vigile, orientato. Dolore addominale da ieri sera.";
    await page.keyboard.type(testo, { delay: 20 });
    // (a pannello aperto, dopo un errore, lo dice il resoconto stesso nelle Richieste: «Apri il carrello»)
    const pill = await striscia(page, attesa, 30000).catch(async () => ((await $panel(page, ".card #openlist").count()) ? "resoconto · Apri il carrello" : ""));
    await page.waitForTimeout(1500);
    check(scen, /PsoEpisodioClinicoAmbulatorio/.test(page.url()) && (await diario.inputValue()) === testo,
      `la scheda resta dov'è, col testo del diario (url …${page.url().slice(-36)})`);
    check(scen, !!pill, `la pill dice di toccare per il carrello (got: ${pill || (await $panel(page, ".pill.run").innerText().catch(() => "—")).replace(/\s+/g, " ")})`);
    const rid = Object.keys(mock.state.richieste)[0];
    check(scen, confermePost(mock).length === 0, "e niente si è confermato");
    await $panel(page, `${TOCCO_STRISCIA}, #psassist-host .card #openlist`).first().click();
    await page.waitForURL(/RcsRichiestaPrestazioniRicercaErogatore/, { timeout: 10000 });
    check(scen, new URL(page.url()).searchParams.get("RICHIESTA_ID") === rid, "un tocco: il carrello della richiesta");
    await context.close();
  }
}

// Un errore a metà giro: la finestra non si apre. La striscia diventa rossa e
// dice cosa manca, la scheda va sul carrello della richiesta (una lettura:
// niente si manda, niente si conferma) e lì si finisce a mano dal gestionale.
// Un tocco apre il motivo intero e gli elenchi «Nel carrello» / «Da
// aggiungere a mano».
async function scenarioErroreCompletaAMano(browser) {
  const scen = "errore-a-mano";
  const mock = createMock({ mislabel: { 324: "ANTITROMBINA III (1450)" } });   // la troponina si ferma prima dell'invio
  const { context, page } = await newPage(browser, mock);
  await registraStriscia(context);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  // (un erogatore, una richiesta: CREATININA ed EMOCROMO entrano, la TROPONINA si ferma)
  await $panel(page, '.opt[title*="CREATININEMIA"]').click();
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#goconfirm").click();
  const rossa = await errore(page);
  await azzeraRegistrato(page);   // (fino al carrello il pannello resta com'era, aperto; atterrati, la striscia)
  const n0 = mock.state.requests.length;
  const rid = Object.keys(mock.state.richieste)[0];
  const qui = new URL(page.url()).searchParams;
  check(scen, qui.get("RICHIESTA_ID") === rid && qui.get("RISORSA_ID") === RES.POC && !qui.get("Insert") && !qui.get("Delete"),
    `atterrato sull'elenco del carrello della richiesta, senza parametri d'invio (got …${page.url().slice(-60)})`);
  const ultima = mock.state.requests[n0 - 1];
  check(scen, ultima && ultima.method === "GET" && ultima.params.MVPG === "RcsRichiestaPrestazioniRicercaErogatore" && !ultima.params.Insert,
    "l'ultima cosa chiesta al server è la lettura del carrello");
  check(scen, /Non partita/.test(rossa) && /Mancano: TROPONINA/.test(rossa),
    `striscia: «Non partita» / «Mancano: …» (got: ${rossa})`);
  check(scen, (await $panel(page, TONO("err")).count()) === 1, "e rossa");
  await page.waitForTimeout(2500);
  check(scen, mock.state.requests.length === n0,
    `dopo, nessuna richiesta al server (got ${mock.state.requests.slice(n0).map((q) => q.params.MVPG || q.url.slice(-40)).join(", ")})`);
  check(scen, Object.keys(mock.state.insertCount).length === 2 && !mock.state.insertCount[`${rid}:324`],
    `inviati solo i due prima dell'errore (${JSON.stringify(mock.state.insertCount)})`);
  check(scen, mock.state.richieste[rid].confirmed === false
    && !mock.state.requests.some((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("Prestazioni")), "niente confermato");
  const reg = await registrato(page);
  check(scen, reg.finestra === 0, `sul carrello la finestra non si apre da sola (vista ${reg.finestra} volte)`);
  await apriStriscia(page);
  const card = await $panel(page, ".card").innerText();
  check(scen, /oggi si chiama/.test(card), "un tocco: il motivo per intero");
  // corto: gli elenchi, un'azione sola e «Chiudi»; passi e Registro sotto «Dettagli», chiuso
  const corto = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    return {
      lbl: [...r.querySelectorAll(".bdi > .sec > .lbl")].map((l) => l.textContent.replace(/\s*\(\d+\)\s*$/, "").trim()),
      dett: r.querySelectorAll("details.dett").length, aperto: !!r.querySelector("details.dett[open]"),
      passi: r.querySelectorAll("details.dett .steps .step").length, fuori: r.querySelectorAll(".steps:not(details.dett .steps)").length,
      log: !!r.querySelector("details.dett .log"), regAperto: !!r.querySelector("details.reg[open]"),
      primari: [...r.querySelectorAll(".commit .btn.primary")].map((b) => b.id), chiudi: r.querySelectorAll(".commit #chiudi").length,
    };
  });
  check(scen, corto.lbl.join("|") === "Mancano|Nel carrello", `gli elenchi, prima quello che manca (got ${corto.lbl.join("|")})`);
  check(scen, corto.dett === 1 && !corto.aperto && corto.passi >= 3 && corto.fuori === 0 && corto.log && !corto.regAperto,
    `passi e Registro insieme sotto «Dettagli», chiuso (got ${JSON.stringify(corto)})`);
  check(scen, corto.primari.length === 1 && corto.primari[0] === "riprova" && corto.chiudi === 1,
    `un'azione sola, «↻ Riprova i mancanti», più «Chiudi» (got ${corto.primari.join(",")})`);
  const nel = await page.locator("#psassist-host .chip.nel").allInnerTexts();
  const manca = await page.locator("#psassist-host .chip.manca").allInnerTexts();
  check(scen, nel.length === 2 && nel.some((t) => /EMOCROMO/.test(t)) && nel.some((t) => /CREATININA/.test(t)),
    `«Nel carrello»: i due entrati (got ${nel.join(", ")})`);
  check(scen, manca.length === 1 && /TROPONINA/.test(manca[0]), `«Da aggiungere a mano»: la troponina (got ${manca.join(", ")})`);
  check(scen, (await $panel(page, "#openlist").count()) === 0, "già sul carrello: nessun bottone per andarci");
  await context.close();
}

// Dopo un errore si riprova SOLO quello che manca, sulla STESSA richiesta e
// nello stesso modo. Qui (tre esami POC: un erogatore, una richiesta)
// l'EMOCROMO parte e il server non lo prende (da controllare: mai
// rimandato), la TROPONINA non parte mai (manca). Sul carrello un tocco sulla
// striscia rossa, e «↻ Riprova i mancanti (1)»: la CREATININA già in carrello
// si ritrova e non si rimanda, l'EMOCROMO resta fuori, parte solo la
// TROPONINA. Il primo giro era «+ Conferma 🖨», e lo è anche questo: una conferma
// sola, alla fine, e la stampa della richiesta intera.
async function scenarioRiprova(browser) {
  const scen = "riprova";
  const mock = createMock({ neverAdd: ["320"] });   // (un erogatore: CREATININA entra, l'EMOCROMO si perde, la TROPONINA non parte)
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("dolore toracico");
  await $panel(page, '.opt[title*="CREATININEMIA"]').click();
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#goconfirm").click();
  const rossa = await errore(page, { timeout: 40000 });
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, /Mancano: TROPONINA/.test(rossa) && /Da controllare: EMOCROMO/.test(rossa),
    `l'errore: la TROPONINA manca, l'EMOCROMO è da controllare (got: ${rossa})`);
  check(scen, new URL(page.url()).searchParams.get("RICHIESTA_ID") === rid, "e la scheda è sul carrello della richiesta");
  await apriStriscia(page);
  const card = (await $panel(page, ".card").innerText()).replace(/\s+/g, " ");
  const bott = (await $panel(page, "#riprova").innerText().catch(() => "")).replace(/\s+/g, " ").trim();
  check(scen, bott === "↻ Riprova i mancanti (1)", `sul carrello di quella richiesta: «↻ Riprova i mancanti (1)» (got: ${bott || "niente"})`);
  check(scen, (await $panel(page, "#chiudi").count()) === 1 && (await $panel(page, "#reset").count()) === 0,
    "e «Chiudi» al posto di «Torna al pannello»");
  check(scen, /guardali nel carrello prima/.test(card), "l'EMOCROMO resta in elenco: «guardali nel carrello prima»");
  const n0 = mock.state.requests.length;
  await $panel(page, "#riprova").click();
  // riparte in sottofondo: conferma in una cornice nascosta, poi la stampa
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 40000 });
  const inviati = mock.state.requests.slice(n0).filter((q) => q.params.Insert === "Inserisci").map((q) => q.params.PRESTAZIONE);
  check(scen, JSON.stringify(inviati) === JSON.stringify(["324"]), `riprovando parte solo la TROPONINA (got ${inviati.join(", ") || "niente"})`);
  check(scen, mock.state.insertCount[`${rid}:176`] === 1 && mock.state.insertCount[`${rid}:320`] === 1 && mock.state.insertCount[`${rid}:324`] === 1,
    `in tutto, ogni esame mandato una volta sola (${JSON.stringify(mock.state.insertCount)})`);
  check(scen, Object.keys(mock.state.richieste).length === 1, "sulla stessa richiesta: nessuna richiesta nuova");
  check(scen, confermePost(mock).length === 1 && mock.state.richieste[rid].confirmed === true,
    `come il primo giro, conferma da sola — una volta, alla fine (got ${confermePost(mock).length})`);
  const carrello = [...mock.state.richieste[rid].cart.keys()].sort();
  check(scen, JSON.stringify(carrello) === JSON.stringify(["176", "324"]), `confermati CREATININA e TROPONINA (got ${carrello})`);
  check(scen, /Etichette provette/.test(await docStampa(page)), "e la stampa parte, dalle etichette");
  const reg = await registroDi(page);
  check(scen, /riprovo i mancanti: TROPONINA US/.test(reg) && /non rimando quelli da controllare: EMOCROMO POC/.test(reg)
    && /già presente ✓ CREATININA POC/.test(reg),
    "il Registro dice cosa ha rifatto, cosa ha ritrovato in carrello e cosa no");
  await page.keyboard.press("Escape");
  await context.close();
}

// In revisione il giro rifatto finisce come sempre: sul carrello, «Conferma
// dal gestionale», niente confermato da solo. L'errore qui passa (la riga
// dell'EMOCROMO arriva una volta col nome di un altro esame), così si vede che
// partono l'EMOCROMO e la TROPONINA. La CREATININA era entrata al primo giro, e
// intanto qualcuno l'ha tolta a mano: «Riprova» la cerca, non la rimette.
async function scenarioRiprovaRevisione(browser) {
  const scen = "riprova-revisione";
  const mock = createMock({});
  let rotta = true;
  const { context, page } = await newPage(browser, mock, {
    riscrivi: (u, html) => (rotta ? html.replace(/EMOCROMOCITOMETRICO URGENTE \(POCT1502\)/g, "ANTITROMBINA III (1450)") : html),
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  // (un erogatore: la CREATININA entra, l'EMOCROMO arriva col nome sbagliato, la TROPONINA non parte)
  await $panel(page, '.opt[title*="CREATININEMIA"]').click();
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#go").click();
  const rossa = await errore(page);
  check(scen, /Mancano: EMOCROMO POC, TROPONINA US/.test(rossa), `l'errore: mancano emocromo e troponina (got: ${rossa})`);
  rotta = false;
  const rid = Object.keys(mock.state.richieste)[0];
  // la CREATININA tolta a mano dal carrello (da un'altra scheda: questa resta dov'è)
  await page.evaluate((u) => fetch(u).then((r) => r.text()),
    `${mock.ORIGIN}${mock.PATH}?Delete=Elimina&RICHIESTA_ID=${rid}&PRESTAZIONE=176&RISORSA_ID=${RES.POC}&STRUTTURA=1&EPISODIO_ID=999001`);
  check(scen, mock.state.richieste[rid].cart.has("176") === false, "(la CREATININA non è più in carrello)");
  const n0 = mock.state.requests.length;
  await apriStriscia(page);
  const bott = (await $panel(page, "#riprova").innerText().catch(() => "")).replace(/\s+/g, " ").trim();
  check(scen, bott === "↻ Riprova i mancanti (2)", `«↻ Riprova i mancanti (2)» (got: ${bott || "niente"})`);
  await $panel(page, "#riprova").click();
  const fine = await striscia(page, /Conferma dal gestionale/, 40000).catch(() => "");
  check(scen, !!fine && new URL(page.url()).searchParams.get("RICHIESTA_ID") === rid,
    `come il primo giro, atterra sul carrello della richiesta: «Conferma dal gestionale» (got: ${fine || "niente"})`);
  const inviati = mock.state.requests.slice(n0).filter((q) => q.params.Insert === "Inserisci").map((q) => q.params.PRESTAZIONE).sort();
  check(scen, JSON.stringify(inviati) === JSON.stringify(["320", "324"]), `partono solo i due mancanti (got ${inviati.join(", ") || "niente"})`);
  check(scen, mock.state.insertCount[`${rid}:176`] === 1 && !mock.state.richieste[rid].cart.has("176"),
    "la CREATININA del primo giro si cerca soltanto: tolta a mano, non si rimette");
  check(scen, /non è più in carrello/.test(await registroDi(page)) || /non lo rimetto/.test(await registroDi(page)),
    "e il Registro lo dice");
  check(scen, confermePost(mock).length === 0 && mock.state.richieste[rid].confirmed === false, "e niente si conferma da solo");
  check(scen, Object.keys(mock.state.richieste).length === 1, "sempre la stessa richiesta");
  await context.close();
}

// Due errori di fila. Il primo: l'EMOCROMO è da controllare, la TROPONINA manca.
// «Riprova» lascia fuori l'EMOCROMO e la TROPONINA si ferma di nuovo: il secondo
// resoconto lo elenca ancora fra i «da controllare» — non è sparito — e il
// secondo «Riprova» manda solo la TROPONINA. Niente di già passato riparte.
async function scenarioRiprovaDueVolte(browser) {
  const scen = "riprova-due-volte";
  const mock = createMock({ neverAdd: ["320"] });   // (un erogatore: CREATININA, EMOCROMO perso, TROPONINA)
  let rotta = false;
  const { context, page } = await newPage(browser, mock, {
    riscrivi: (u, html) => (rotta ? html.replace(/TROPONINA ULTRASENSIBILE \(POC3001\)/g, "ANTITROMBINA III (1450)") : html),
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  await $panel(page, '.opt[title*="CREATININEMIA"]').click();
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#go").click();
  await errore(page, { timeout: 40000 });
  const rid = Object.keys(mock.state.richieste)[0];
  rotta = true;   // al primo «Riprova» la riga della TROPONINA arriva sbagliata
  await apriStriscia(page);
  const ricarica = page.waitForEvent("load", { timeout: 40000 });
  await $panel(page, "#riprova").click();
  await ricarica;   // il secondo errore riporta sul carrello
  const rossa = await striscia(page, /Non partita/, 20000).catch(() => "");
  check(scen, /Mancano: TROPONINA US/.test(rossa) && /Da controllare: EMOCROMO POC/.test(rossa),
    `il secondo errore: la TROPONINA manca ancora, e l'EMOCROMO resta da controllare (got: ${rossa || "niente"})`);
  rotta = false;
  await apriStriscia(page);
  const controlla = await page.locator("#psassist-host .chip.controlla").allInnerTexts();
  const bott = (await $panel(page, "#riprova").innerText().catch(() => "")).replace(/\s+/g, " ").trim();
  check(scen, controlla.some((t) => /EMOCROMO/.test(t)) && bott === "↻ Riprova i mancanti (1)",
    `in elenco fra i «da controllare», e «↻ Riprova i mancanti (1)» (got: ${controlla.join(", ")} · ${bott || "niente"})`);
  await $panel(page, "#riprova").click();
  await striscia(page, /Conferma dal gestionale/, 40000).catch(() => "");
  const conti = mock.state.insertCount;
  check(scen, Object.keys(conti).length === 3 && [176, 320, 324].every((c) => conti[`${rid}:${c}`] === 1),
    `in tutto, ognuno mandato una volta sola (${JSON.stringify(conti)})`);
  check(scen, Object.keys(mock.state.richieste).length === 1 && confermePost(mock).length === 0,
    "sempre la stessa richiesta, e niente confermato da solo");
  await context.close();
}

// «Chiudi» dopo un errore (era «Annulla», ma non annullava niente): via la
// striscia rossa e il passaggio di consegne, si torna alle Richieste col
// quesito. La richiesta lasciata a metà è ancora lì nel gestionale, ma «se
// non parte l'ordine nel carrello, ignoralo»: niente promemoria «non
// confermata», niente riga nelle Richieste (prima restavano, e si
// accumulavano in giallo). Restano scelti solo gli esami che mancano davvero — quelli già nel suo
// carrello non si offrono di nuovo («Aggiungi 3 esami» quando ne manca uno).
async function scenarioChiudi(browser) {
  const scen = "chiudi";
  const mock = createMock({ mislabel: { 324: "ANTITROMBINA III (1450)" } });   // (un erogatore: la TROPONINA si ferma)
  const { context, page } = await newPage(browser, mock);
  await context.addInitScript(() => { try { localStorage.setItem("psassist:attesaConferma.ms", "8000"); } catch { /* niente */ } });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre di origine sconosciuta");
  await $panel(page, '.opt[title*="CREATININEMIA"]').click();
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#goconfirm").click();
  await errore(page);
  const rid = Object.keys(mock.state.richieste)[0];
  await apriStriscia(page);
  const bott = (await $panel(page, "#chiudi").innerText().catch(() => "")).trim();
  check(scen, bott === "Chiudi" && (await $panel(page, "#annulla").count()) === 0, `il bottone si chiama «Chiudi» (got: ${bott || "niente"})`);
  const n0 = mock.state.requests.length;
  await $panel(page, "#chiudi").click();
  await page.waitForSelector("#psassist-host .selbar", { timeout: 5000 });
  const sel = (await $panel(page, ".selbar").innerText()).replace(/\s+/g, " ");
  check(scen, (await $panel(page, "#chiudi").count()) === 0 && !/SELEZIONATI/.test(sel) && (await $panel(page, ".selbar .selitem").count()) === 1 && /TROPONINA/.test(sel) && !/EMOCROMO|CREATININA/.test(sel),
    `restano scelti solo quelli che mancano: la TROPONINA, non i due già in carrello (got: ${sel})`);
  const cta = (await $panel(page, "#goconfirm").innerText().catch(() => "")).replace(/\s+/g, " ").trim();
  check(scen, cta === "Conferma per ROSSI M. · 1 esame", `e il conto sul bottone è quello vero (got: ${cta || "niente"})`);
  // «se non parte l'ordine nel carrello, ignoralo»: la richiesta lasciata a metà non si ricorda
  const riga = (await $panel(page, ".daconf").innerText().catch(() => "")).replace(/\s+/g, " ");
  check(scen, !riga && (await $panel(page, "#dcconferma").count()) === 0 && (await $panel(page, "#dcsvuota").count()) === 0,
    `nessuna riga «ancora da confermare» per l'ordine non partito (got: ${riga || "niente"})`);
  const tab = await page.evaluate(() => ({
    avviso: sessionStorage.getItem("psassist:avviso.v1"),
    ui: JSON.parse(sessionStorage.getItem("psassist:ui.999001") || "{}"),
    sorvegliate: JSON.parse(localStorage.getItem("psassist:daConfermare.v1") || "[]"),
  }));
  check(scen, tab.ui.q === "febbre di origine sconosciuta" && (tab.ui.sel || []).length === 1, `il quesito resta, la selezione è quella giusta (got ${JSON.stringify(tab.ui).slice(0, 120)})`);
  check(scen, !tab.avviso || tab.avviso === "null", "il passaggio di consegne dell'errore si dimentica");
  check(scen, !tab.sorvegliate.some((x) => x.rid === rid), `e la richiesta lasciata a metà non resta sorvegliata (got ${JSON.stringify(tab.sorvegliate)})`);
  check(scen, mock.state.requests.length === n0, "«Chiudi» non chiede niente al server");
  await $panel(page, "#collapse").click();
  await page.waitForTimeout(200);
  check(scen, (await $panel(page, ".pill.run").count()) === 0, "la pill torna quella di sempre, non più rossa");
  // sulla pagina del paziente: quesito e mancanti pronti — e, passati i due
  // minuti (qui accorciati), nessun promemoria
  await page.goto(mock.patientUrl);
  await richieste(page);
  const q = await $panel(page, "#q").inputValue();
  const sel2 = (await $panel(page, ".selbar").innerText().catch(() => "")).replace(/\s+/g, " ");
  check(scen, q === "febbre di origine sconosciuta" && /TROPONINA/.test(sel2) && !/EMOCROMO/.test(sel2),
    `sulla pagina del paziente: quesito e mancanti pronti (got «${q}» · ${sel2})`);
  const riga2 = (await $panel(page, ".daconf").innerText().catch(() => "")).replace(/\s+/g, " ");
  check(scen, !riga2, `nessuna riga «ancora da confermare» (got: ${riga2 || "niente"})`);
  await $panel(page, "#collapse").click();
  const promemoria = await striscia(page, /non confermata|non risulta confermata/, 12000).catch(() => "");
  check(scen, !promemoria, `passato il tempo, nessun promemoria «non confermata» (got: ${promemoria || "niente"})`);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForTimeout(9000);
  check(scen, (await $panel(page, ".daconf").count()) === 0 && (await $panel(page, ".pill.run.warn").count()) === 0,
    "e riaperta la pagina: niente riga, niente promemoria");
  await context.close();
}

// La richiesta non è nemmeno nata (qui la pagina «Nuova richiesta» arriva una
// volta sbagliata): niente da ritrovare, niente da rimandare. «↻ Riprova» è
// un giro normale dalla pagina del paziente, con gli stessi esami.
async function scenarioRiprovaSenzaRichiesta(browser) {
  const scen = "riprova-senza-richiesta";
  const mock = createMock({});
  let rotta = true;
  const { context, page } = await newPage(browser, mock, {
    riscrivi: (u, html) => (rotta ? html.replace('name="RICHIESTACrea"', 'name="RICHIESTAAltra"') : html),
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#go").click();
  const rossa = await errore(page, { su: null });
  check(scen, Object.keys(mock.state.richieste).length === 0 && /PsoEpisodioClinicoAmbulatorio/.test(page.url()),
    `nessuna richiesta nata, e si resta sulla pagina del paziente (got: ${rossa})`);
  rotta = false;
  await apriStriscia(page);
  const bott = (await $panel(page, "#riprova").innerText().catch(() => "")).replace(/\s+/g, " ").trim();
  check(scen, bott === "↻ Riprova i mancanti (2)" && (await $panel(page, "#openlist").count()) === 0,
    `«↻ Riprova i mancanti (2)», e nessun carrello da aprire (got: ${bott || "niente"})`);
  await $panel(page, "#riprova").click();
  await atterraCarrello(page, 40000);
  const rids = Object.keys(mock.state.richieste);
  check(scen, rids.length === 1, `un giro normale: una richiesta nuova (got ${rids.length})`);
  const doppi = Object.entries(mock.state.insertCount).filter(([, n]) => n !== 1);
  check(scen, Object.keys(mock.state.insertCount).length === 2 && doppi.length === 0,
    `con i due esami, una volta ciascuno (${JSON.stringify(mock.state.insertCount)})`);
  check(scen, mock.state.richieste[rids[0]].quesito === "febbre", "e lo stesso quesito");
  await context.close();
}

// Il gestionale ricarica la pagina a ogni click, e il motore muore con lei.
// Il giro però è annotato passo per passo: riprende da dov'era, su qualunque
// pagina, e quello che era IN VOLO si cerca in carrello — mai rimandato.
// «Svuota il carrello e ricomincia» (anche col bookmarklet, nella pagina):
// dopo l'errore, sul carrello di QUELLA richiesta. Un tocco chiede («Svuoto 2
// esami?»), il secondo svuota col «Svuota carrello» del gestionale — il link
// della pagina, con la RICHIESTA_ID e l'EPISODIO_ID della richiesta —, rilegge
// ogni sezione dal server per dimostrare che è vuoto, e rimette tutta la
// selezione: conferma e stampa, come il primo giro. Un'altra richiesta (già
// confermata) non si tocca, e prima di svuotare si guarda che QUESTA non sia
// confermata (una lettura della pagina del paziente).
const svuotaRe = /[?&]Delete=Elimina(&|$)/;
const richiesteDelete = (mock, da = 0) => mock.state.requests.slice(da).filter((q) => svuotaRe.test(q.url) || q.params.Delete === "Elimina");
async function scenarioSvuota(browser) {
  const scen = "svuota";
  const mock = createMock({ seedConfirmed: true });
  let rotta = true;
  const { context, page } = await newPage(browser, mock, {
    riscrivi: (u, html) => (rotta ? html.replace(/TROPONINA ULTRASENSIBILE \(POC3001\)/g, "ANTITROMBINA III (1450)") : html),
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  // (un erogatore, una richiesta: CREATININA ed EMOCROMO entrano, la TROPONINA si ferma)
  await $panel(page, '.opt[title*="CREATININEMIA"]').click();
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#goconfirm").click();
  await errore(page);
  const rid = Object.keys(mock.state.richieste).find((r) => r !== "699999");
  rotta = false;
  await apriStriscia(page);
  const b = $panel(page, "#svuota");
  check(scen, (await b.count()) === 1 && /^Svuota il carrello e ricomincia$/.test((await b.innerText()).trim()),
    "sul carrello della richiesta, nel resoconto: «Svuota il carrello e ricomincia»");
  check(scen, (await $panel(page, "#riprova").count()) === 1, "e «↻ Riprova i mancanti» resta com'era");
  const n0 = mock.state.requests.length;
  const chiede = await armaSvuota(page);
  check(scen, chiede === "Svuoto 2 esami: CREATININA POC, EMOCROMO POC?", `il primo tocco legge il carrello e chiede, coi nomi (got: ${chiede})`);
  check(scen, !mock.state.requests.slice(n0).some((q) => q.params.Delete || q.params.Insert || q.method !== "GET"), "e non manda niente: solo letture");
  await shot(page, "svuota-armato");
  await b.click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 40000 });
  const dopo = mock.state.requests.slice(n0);
  const del = richiesteDelete(mock, n0);
  check(scen, del.length >= 1 && del.every((q) => !q.params.PRESTAZIONE && q.params.MVPG === "RcsRichiestaCarrelloSvuota"
    && q.params.RICHIESTA_ID === rid && q.params.EPISODIO_ID === "999001"),
  `svuotato col «Svuota carrello» del gestionale, di quella richiesta e di quell'episodio (got ${del.map((q) => `${q.params.MVPG}/${q.params.RICHIESTA_ID}/${q.params.PRESTAZIONE || "-"}`).join(", ")})`);
  check(scen, mock.state.richieste["699999"].cart.has("320"), "l'altra richiesta (confermata) non si tocca");
  const iDel = dopo.findIndex((q) => q.params.Delete === "Elimina");
  const iPaz = dopo.findIndex((q) => q.method === "GET" && q.params.MVPG === "PsoEpisodioClinicoAmbulatorio");
  check(scen, iPaz >= 0 && iPaz < iDel, "prima di svuotare, una lettura della pagina del paziente: la richiesta non è confermata");
  const iIns = dopo.findIndex((q) => q.params.Insert === "Inserisci");
  const prove = dopo.slice(iDel + 1, iIns).filter((q) => q.method === "GET" && q.params.MVPG === "RcsRichiestaPrestazioniRicercaErogatore" && !q.params.Delete);
  const sezioni = new Set(prove.map((q) => q.params.RISORSA_ID));
  check(scen, iIns > iDel && sezioni.size >= 3, `prima di rimettere, ogni sezione riletta dal server: vuota (got ${[...sezioni].join(", ")})`);
  const rimessi = dopo.filter((q) => q.params.Insert === "Inserisci").map((q) => q.params.PRESTAZIONE).sort();
  check(scen, JSON.stringify(rimessi) === JSON.stringify(["176", "320", "324"]), `poi rimette tutta la selezione (got ${rimessi.join(", ")})`);
  check(scen, Object.keys(mock.state.richieste).length === 2, "nella stessa richiesta: nessuna richiesta nuova");
  const conf = confermePost(mock);
  check(scen, conf.length === 1 && conf[0].params.RICHIESTA_ID === rid && mock.state.richieste[rid].confirmed === true,
    `e come il primo giro, conferma — una volta (got ${conf.length})`);
  const carrello = [...mock.state.richieste[rid].cart.keys()].sort();
  check(scen, JSON.stringify(carrello) === JSON.stringify(["176", "320", "324"]), `confermati i tre, una volta ciascuno (got ${carrello})`);
  check(scen, /Etichette provette/.test(await docStampa(page)), "e la stampa parte");
  const reg = await registroDi(page);
  check(scen, /col «Svuota carrello» del gestionale/.test(reg) && /carrello vuoto/.test(reg), "il Registro dice come ha svuotato e che l'ha visto vuoto");
  const sorvegliate = await page.evaluate(() => JSON.parse(localStorage.getItem("psassist:daConfermare.v1") || "[]"));
  check(scen, !sorvegliate.some((x) => x.rid === rid), "confermata con la prova: il promemoria se ne va");
  await page.keyboard.press("Escape");
  await context.close();
}

// Quando il carrello NON si svuota (il server risponde ma lascia le righe,
// oppure risponde con un errore): stop, si dice cosa resta, e niente si
// rimette — si finisce a mano. Niente «Riprova» né «Svuota» da soli.
async function scenarioSvuotaNonVuoto(browser) {
  const scen = "svuota-non-vuoto";
  for (const modo of ["resta", "errore"]) {
    const mock = createMock({ mislabel: { 324: "ANTITROMBINA III (1450)" } });
    // il «Svuota» arriva al server ma non toglie niente (o risponde HTTP 500)
    let tentativi = 0;
    const h = mock.handle;
    mock.handle = (req) => {
      const u = new URL(req.url);
      if (u.searchParams.get("Delete") === "Elimina" && !u.searchParams.get("PRESTAZIONE")) {
        tentativi++;
        if (modo === "errore") return { status: 500, headers: { "content-type": "text/html" }, body: Buffer.from("<html><body>errore</body></html>") };
        u.searchParams.delete("Delete");
        u.searchParams.set("MVPG", "RcsRichiestaPrestazioniRicercaErogatore");
        return h({ ...req, url: u.href });
      }
      return h(req);
    };
    const { context, page } = await newPage(browser, mock);
    await page.goto(mock.patientUrl);
    await richieste(page);
    await $panel(page, "#q").fill("febbre");
    await $panel(page, '.opt[title*="CREATININEMIA"]').click();
    await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
    await $panel(page, '.opt[title*="TROPONINA"]').click();
    await $panel(page, "#go").click();
    await errore(page);
    const rid = Object.keys(mock.state.richieste)[0];
    await apriStriscia(page);
    const n0 = mock.state.requests.length;
    await armaSvuota(page);
    await $panel(page, "#svuota").click();
    const rossa = await striscia(page, /Non partita/, 30000).catch(() => "");
    await page.waitForTimeout(800);
    const ins = mock.state.requests.slice(n0).filter((q) => q.params.Insert === "Inserisci");
    check(scen, tentativi >= 1 && ins.length === 0, `${modo}: provato col «Svuota», e niente rimesso (got ${tentativi} svuota, ${ins.length} invii)`);
    check(scen, [...mock.state.richieste[rid].cart.keys()].sort().join(",") === "176,320", `${modo}: il carrello è com'era`);
    await apriStriscia(page);
    const card = (await $panel(page, ".card").innerText()).replace(/\s+/g, " ");
    check(scen, modo === "resta" ? /non si è svuotato/.test(card) && /Restano: CREATININA/.test(card) && /EMOCROMO/.test(card)
      : /HTTP 500/.test(card) && /svuotato in parte/.test(card),
    `${modo}: il resoconto dice cosa resta (got: ${card.slice(0, 160)})`);
    check(scen, (await $panel(page, "#svuota").count()) === 0 && (await $panel(page, "#riprova").count()) === 0,
      `${modo}: niente «Svuota» né «Riprova» da soli: si finisce a mano`);
    check(scen, /Non partita/.test(rossa), `${modo}: striscia rossa (got: ${rossa})`);
    await context.close();
  }
}

// Una sezione senza «Svuota carrello» in pagina: le sue righe si tolgono una
// per una, ciascuna col suo «Elimina» (PRESTAZIONE sempre presente), poi la
// prova e la selezione rimessa — qui «solo carrello»: si atterra sul carrello,
// niente si conferma da solo.
async function scenarioSvuotaRigaPerRiga(browser) {
  const scen = "svuota-riga";
  const mock = createMock({});
  let rotta = true;
  const { context, page } = await newPage(browser, mock, {
    riscrivi: (u, html) => html.replace(/<a [^>]*MVPG=RcsRichiestaCarrelloSvuota[^>]*>Svuota carrello<\/a>/g, "")
      .replace(/TROPONINA ULTRASENSIBILE \(POC3001\)/g, (m) => (rotta ? "ANTITROMBINA III (1450)" : m)),
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  await $panel(page, '.opt[title*="CREATININEMIA"]').click();
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#go").click();
  await errore(page);
  rotta = false;
  const rid = Object.keys(mock.state.richieste)[0];
  await apriStriscia(page);
  const n0 = mock.state.requests.length;
  await armaSvuota(page);
  await $panel(page, "#svuota").click();
  const fine = await striscia(page, /Conferma dal gestionale/, 40000).catch(() => "");
  const del = richiesteDelete(mock, n0);
  check(scen, del.length === 2 && del.every((q) => q.params.PRESTAZIONE && q.params.RICHIESTA_ID === rid)
    && del.map((q) => q.params.PRESTAZIONE).sort().join(",") === "176,320",
  `niente «Svuota» in pagina: una riga alla volta, col suo «Elimina» (got ${del.map((q) => q.params.PRESTAZIONE || "SVUOTA").join(", ")})`);
  const rimessi = mock.state.requests.slice(n0).filter((q) => q.params.Insert === "Inserisci").map((q) => q.params.PRESTAZIONE).sort();
  check(scen, JSON.stringify(rimessi) === JSON.stringify(["176", "320", "324"]), `poi rimette la selezione (got ${rimessi.join(", ")})`);
  check(scen, !!fine && confermePost(mock).length === 0 && mock.state.richieste[rid].confirmed === false,
    `«solo carrello» come il primo giro: si atterra sul carrello, niente confermato (got: ${fine || "niente"})`);
  const sorvegliate = await page.evaluate(() => JSON.parse(localStorage.getItem("psassist:daConfermare.v1") || "[]"));
  const s = sorvegliate.find((x) => x.rid === rid);
  check(scen, !!s && s.n === 3, `il promemoria «non confermata» segue il carrello vero: 3 esami (got ${JSON.stringify(s)})`);
  await context.close();
}

// «Svuota il carrello e ricomincia» non toglie mai un esame che poi non
// rimette. Qui nel carrello c'è un EMOCROMO di un «solo carrello» di prima;
// dalla ricevuta «+ aggiungi» TROPONINA e PROCALCITONINA, che oggi si chiama
// in un altro modo: errore. Svuotare legge prima il carrello vero, tutte le
// sezioni, dice coi nomi che cosa toglie, e rimette anche l'EMOCROMO.
async function scenarioSvuotaExtra(browser) {
  const scen = "svuota-extra";
  const mock = createMock({});
  let rotta = false;
  const { context, page } = await newPage(browser, mock, {
    riscrivi: (u, html) => (rotta ? html.replace(/TROPONINA ULTRASENSIBILE \(POC3001\)/g, "ANTITROMBINA III (1450)") : html),
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, "#go").click();
  await atterraCarrello(page);
  const rid = Object.keys(mock.state.richieste)[0];
  await apriStriscia(page);
  await $panel(page, "#aggiungi").click();
  rotta = true;
  // (nel suo erogatore: da un carrello si aggiunge solo lì)
  await $panel(page, '.opt[title*="CREATININEMIA"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#go").click();
  await errore(page);
  rotta = false;
  check(scen, [...mock.state.richieste[rid].cart.keys()].sort().join(",") === "176,320", "nel carrello: l'EMOCROMO di prima e la CREATININA");
  await apriStriscia(page);
  const n0 = mock.state.requests.length;
  const chiede = await armaSvuota(page);
  check(scen, chiede === "Svuoto 2 esami: CREATININA POC, EMOCROMO POC?",
    `il primo tocco conta il carrello vero, non solo questo giro, e dice i nomi (got: ${chiede})`);
  check(scen, !mock.state.requests.slice(n0).some((q) => q.params.Delete || q.params.Insert), "e intanto solo letture");
  await $panel(page, "#svuota").click();
  const fine = await striscia(page, /Conferma dal gestionale/, 40000).catch(() => "");
  const carrello = [...mock.state.richieste[rid].cart.keys()].sort().join(",");
  check(scen, carrello === "176,320,324", `svuotato e rimesso: tutti e tre, niente perso (got ${carrello} · ${fine || "niente"})`);
  const rimessi = mock.state.requests.slice(n0).filter((q) => q.params.Insert === "Inserisci").map((q) => q.params.PRESTAZIONE).sort();
  check(scen, rimessi.join(",") === "176,320,324", `una volta ciascuno (got ${rimessi.join(", ")})`);
  const reg = await registroDi(page);
  check(scen, /c'è anche «EMOCROMO POC», fuori dalla selezione: lo rimetto/.test(reg), "il Registro dice che l'EMOCROMO c'era già, e che torna");
  await context.close();

  // Una riga del carrello che non si saprebbe rimettere (qui il catalogo di
  // questo browser non la conosce): non si svuota niente, e lo si dice.
  const mock2 = createMock({});
  const b = await newPage(browser, mock2, {
    riscrivi: (u, html) => html.replace(/TROPONINA ULTRASENSIBILE \(POC3001\)/g, "ANTITROMBINA III (1450)"),
  });
  await b.page.goto(mock2.patientUrl);
  await richieste(b.page);
  await $panel(b.page, "#q").fill("febbre");
  await $panel(b.page, '.opt[title*="CREATININEMIA"]').click();
  await $panel(b.page, '.opt[title*="TROPONINA"]').click();
  await $panel(b.page, "#go").click();
  await errore(b.page);
  const rid2 = Object.keys(mock2.state.richieste)[0];
  mock2.state.richieste[rid2].cart.set("222", "00660001P");   // TROPONINA I POC, messa a mano: nel carrello e nell'elenco
  await b.page.evaluate(() => {   // …ma non in quello che questo browser sa
    const k = "psassist:catalog.v1";
    const c = JSON.parse(localStorage.getItem(k) || "{}");
    for (const r of Object.values(c)) if (r && r.items) delete r.items["222"];
    localStorage.setItem(k, JSON.stringify(c));
  });
  await apriStriscia(b.page);
  const n1 = mock2.state.requests.length;
  const no = await armaSvuota(b.page);
  check(scen, /^Non svuoto: non saprei rimettere «TROPONINA I POC»/.test(no) && (await $panel(b.page, "#svuota").isDisabled()),
    `una riga che non si saprebbe rimettere: non si svuota, e il bottone lo dice (got: ${no})`);
  await b.page.waitForTimeout(500);
  check(scen, !mock2.state.requests.slice(n1).some((q) => q.params.Delete || q.params.Insert), "niente tolto, niente mandato");
  await b.context.close();
}

// La richiesta lasciata da confermare («solo carrello», un errore chiuso con
// «Chiudi», una conferma interrotta) e il suo carrello riaperto più tardi: da
// un'altra scheda, dopo un ricarico. Lì non ci sono né la ricevuta né il
// resoconto di un errore, e la riga «Questa richiesta è ancora da confermare»
// non aveva niente da toccare — i bottoni del gestionale stavano sotto la
// finestra: un vicolo cieco. Ora la riga ha due azioni, a due tocchi come
// «Svuota il carrello e ricomincia»: il primo legge il carrello vero (tutte le
// sezioni, solo letture) e dice coi nomi che cosa farà, il secondo lo fa.
async function richiestaDaConfermare(browser, esami, opts = {}) {
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock, opts);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  for (const e of esami) await $panel(page, `.opt[title*="${e}"]`).click();
  await $panel(page, "#go").click();
  await atterraCarrello(page);
  return { mock, context, page, rid: Object.keys(mock.state.richieste)[0], listUrl: page.url() };
}
// un'altra scheda dello stesso browser: la memoria condivisa sì, quella della scheda no
async function altraScheda(context, url, res) {
  const p = await context.newPage();
  p.on("load", async () => { try { await p.addScriptTag({ path: CONTENT }); } catch { /* navigation race */ } });
  const u = new URL(url);
  if (res) u.searchParams.set("RISORSA_ID", res);
  await p.goto(u.href);
  await p.waitForSelector("#psassist-host .daconf", { timeout: 10000 });
  return p;
}
// un tocco su un'azione della riga, e quello che dice dopo
async function toccaRiga(page, sel, re = /\?$|^Non |vuoto/) {
  await $panel(page, sel).click();
  const h = await page.waitForFunction(([s, src]) => {
    const t = (document.getElementById("psassist-host")?.shadowRoot?.querySelector(s)?.innerText || "").replace(/\s+/g, " ").trim();
    return new RegExp(src).test(t) ? t : false;
  }, [sel, re.source], { timeout: 15000 });
  return h.jsonValue();
}
const sorvegliate = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("psassist:daConfermare.v1") || "[]"));

// Riaperta sulla risorsa dove la richiesta non ha esami (nella foto: RX (0),
// l'esame sta nel laboratorio): «Svuota» la svuota col «Svuota carrello» del
// gestionale, la dimostra vuota rileggendola, non rimette niente, e la
// richiesta si dimentica: la riga se ne va.
async function scenarioBloccatoSvuota(browser) {
  const scen = "bloccato-svuota";
  const { mock, context, rid, listUrl } = await richiestaDaConfermare(browser, ["EMOCROMOCITOMETRICO"]);
  const p2 = await altraScheda(context, listUrl, RES.CENTRAL);
  const riga = (await $panel(p2, ".daconf").innerText()).replace(/\s+/g, " ");
  const sezioni = (await $panel(p2, ".sec .lbl").allInnerTexts()).join(" | ");
  check(scen, /Questa richiesta \(1 esame\) è ancora da confermare/.test(riga) && !/Già nel carrello/i.test(sezioni),
    `riaperta da un'altra scheda, sulla risorsa senza esami: la riga c'è, il carrello vuoto no (got: ${riga} · ${sezioni})`);
  check(scen, (await $panel(p2, "#dcconferma").count()) === 1 && (await $panel(p2, "#dcsvuota").count()) === 1,
    "e non è un vicolo cieco: sulla riga, «Conferma e stampa» e «Svuota»");
  await shot(p2, "bloccato-riga");
  const n0 = mock.state.requests.length;
  const chiede = await toccaRiga(p2, "#dcsvuota");
  check(scen, chiede === "Svuoto 1 esame: EMOCROMO POC?", `il primo tocco legge il carrello vero e chiede, coi nomi (got: ${chiede})`);
  const letture = mock.state.requests.slice(n0);
  check(scen, letture.length >= 3 && letture.every((q) => q.method === "GET" && !q.params.Delete && !q.params.Insert),
    `e intanto solo letture, una per sezione (got ${letture.length})`);
  check(scen, (await $panel(p2, "#dcconferma").count()) === 0, "armata, l'altra azione si toglie di mezzo");
  await shot(p2, "bloccato-svuota-armato");
  const n1 = mock.state.requests.length;
  await $panel(p2, "#dcsvuota").click();
  const fine = await striscia(p2, /Carrello svuotato/, 30000).catch(() => "");
  const dopo = mock.state.requests.slice(n1);
  const del = richiesteDelete(mock, n1);
  check(scen, del.length >= 1 && del.every((q) => !q.params.PRESTAZIONE && q.params.MVPG === "RcsRichiestaCarrelloSvuota"
    && q.params.RICHIESTA_ID === rid && q.params.EPISODIO_ID === "999001"),
  `svuotata col «Svuota carrello» del gestionale, quella richiesta e quell'episodio (got ${del.map((q) => `${q.params.MVPG}/${q.params.RICHIESTA_ID}/${q.params.PRESTAZIONE || "-"}`).join(", ")})`);
  const iPaz = dopo.findIndex((q) => q.method === "GET" && q.params.MVPG === "PsoEpisodioClinicoAmbulatorio");
  const iDel = dopo.findIndex((q) => q.params.Delete === "Elimina");
  check(scen, iPaz >= 0 && iPaz < iDel, "prima di svuotare, una lettura della pagina del paziente: non è confermata");
  check(scen, mock.state.richieste[rid].cart.size === 0 && !dopo.some((q) => q.params.Insert) && confermePost(mock).length === 0,
    "il carrello è vuoto: niente rimesso, niente confermato");
  check(scen, /1 esame tolto/.test(fine), `la striscia lo dice (got: ${fine || "niente"})`);
  check(scen, !(await sorvegliate(p2)).some((x) => x.rid === rid), "la richiesta si dimentica: non c'è più niente da confermare");
  check(scen, new URL(p2.url()).searchParams.get("RICHIESTA_ID") === rid && !/[?&](Delete|Insert)=/.test(p2.url()),
    "e la pagina è il carrello, riletto (una lettura): vuoto anche lì");
  await apriStriscia(p2);
  check(scen, (await $panel(p2, ".daconf").count()) === 0, "la riga se ne va");
  check(scen, !/Già nel carrello/i.test((await $panel(p2, ".sec .lbl").allInnerTexts()).join(" | ")), "e il carrello vuoto non ha una sezione sua");
  await context.close();
}

// Riaperta sulla risorsa dove la richiesta ha il suo esame, dopo un ricarico
// (la ricevuta è scaduta): «Conferma e stampa» preme la Conferma del
// gestionale per QUELLA richiesta, una volta, e la stampa parte. Solo se la
// pagina la Conferma ce l'ha: senza, la riga resta com'era.
async function scenarioBloccatoConferma(browser) {
  const scen = "bloccato-conferma";
  let senzaConferma = false;
  const { mock, page, context, rid } = await richiestaDaConfermare(browser, ["EMOCROMOCITOMETRICO"], {
    riscrivi: (u, html) => (senzaConferma ? html.replace(/<input type="submit" name="Update1?" value="Conferma">/g, "") : html),
  });
  const ricarica = async () => {
    await page.evaluate(() => sessionStorage.removeItem("psassist:receipt.v1"));   // passati i due minuti
    await page.reload();
    await page.waitForSelector("#psassist-host .daconf", { timeout: 10000 });
  };
  senzaConferma = true;
  await ricarica();
  check(scen, (await $panel(page, "#dcconferma").count()) === 0 && (await $panel(page, "#dcsvuota").count()) === 0,
    "una pagina senza la Conferma del gestionale: niente azioni sulla riga");
  senzaConferma = false;
  await ricarica();
  const sezioni = (await $panel(page, ".sec .lbl").allInnerTexts()).join(" | ");
  check(scen, /Già nel carrello — POC \(1\)/i.test(sezioni) && (await $panel(page, "#dcconferma").count()) === 1,
    `ricaricata, sulla risorsa del suo esame: «Conferma e stampa» sulla riga (got: ${sezioni})`);
  const n0 = mock.state.requests.length;
  const chiede = await toccaRiga(page, "#dcconferma");
  check(scen, chiede === "Confermo 1 esame: EMOCROMO POC?", `il primo tocco legge il carrello vero e chiede, coi nomi (got: ${chiede})`);
  check(scen, mock.state.requests.slice(n0).every((q) => q.method === "GET" && !q.params.Delete && !q.params.Insert) && confermePost(mock).length === 0,
    "e intanto solo letture: niente confermato");
  await shot(page, "bloccato-conferma-armato");
  await $panel(page, "#dcconferma").click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 30000 });
  const conf = confermePost(mock);
  check(scen, conf.length === 1 && conf[0].params.RICHIESTA_ID === rid && mock.state.richieste[rid].confirmed === true,
    `il secondo preme la Conferma del gestionale, per quella richiesta, una volta (got ${conf.length})`);
  check(scen, /Etichette provette/.test(await docStampa(page)), "e la stampa parte: la richiesta è sua");
  check(scen, !(await sorvegliate(page)).some((x) => x.rid === rid), "confermata con la prova: il promemoria se ne va");
  check(scen, Object.keys(mock.state.insertCount).length === 1, "e niente mandato due volte");
  await page.keyboard.press("Escape");
  await context.close();

  // Il carrello svuotato a mano nel gestionale: la riga lo legge vuoto, non
  // conferma niente, e smette di sorvegliare la richiesta.
  const b = await richiestaDaConfermare(browser, ["EMOCROMOCITOMETRICO"]);
  b.mock.state.richieste[b.rid].cart.clear();
  const p2 = await altraScheda(b.context, b.listUrl);
  await $panel(p2, "#dcconferma").click();
  const riga = await p2.waitForFunction(() => {
    const t = (document.getElementById("psassist-host")?.shadowRoot?.querySelector(".daconf")?.innerText || "").replace(/\s+/g, " ").trim();
    return /vuoto/.test(t) ? t : false;
  }, null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => "");
  check(scen, riga === "Il carrello è vuoto: niente da confermare" && (await $panel(p2, "#dcconferma, #dcsvuota").count()) === 0
    && confermePost(b.mock).length === 0 && !(await sorvegliate(p2)).some((x) => x.rid === b.rid),
  `svuotato a mano: «vuoto, niente da confermare», niente confermato, il promemoria se ne va (got: ${riga || "niente"})`);
  await b.context.close();
}

// E aggiungere esami lì funziona come sempre, nel suo erogatore (un altro il
// gestionale lo rifiuta: il bottone non parte e dice perché): la TROPONINA
// accanto all'EMOCROMO, e la richiesta si conferma intera, una volta.
async function scenarioBloccatoAggiungi(browser) {
  const scen = "bloccato-aggiungi";
  const { mock, context, rid, listUrl } = await richiestaDaConfermare(browser, ["EMOCROMOCITOMETRICO"]);
  const p2 = await altraScheda(context, listUrl, RES.POC);
  // un altro erogatore no: va in un'altra richiesta, e il bottone lo dice
  await $panel(p2, '.opt[title*="PROCALCITONINA"]').click();
  const no = (await $panel(p2, "#problems").innerText().catch(() => "")).replace(/\s+/g, " ");
  check(scen, (await $panel(p2, "#goconfirm").isDisabled()) && /Una richiesta, un erogatore: PROCALCITONINA va in un'altra richiesta/.test(no),
    `la PCT (Urgenze) su un carrello POC: il bottone non parte e dice perché (got: ${no || "niente"})`);
  await $panel(p2, '.opt[title*="PROCALCITONINA"]').click();
  await $panel(p2, '.opt[title*="TROPONINA"]').click();
  const cta = (await $panel(p2, "#goconfirm").innerText()).replace(/\s+/g, " ").trim();
  check(scen, cta === "Conferma per ROSSI M. · 1 esame" && !(await $panel(p2, "#goconfirm").isDisabled()), `si sceglie e si manda (got: ${cta})`);
  // (solo carrello: la Conferma automatica confronta col giro, e nel carrello c'è anche l'EMOCROMO di prima)
  await $panel(p2, "#go").click();
  await atterraCarrello(p2, 40000);
  check(scen, mock.state.richieste[rid].confirmed === false, "si atterra sul carrello, con tutti e due");
  await p2.locator('form[name="Prestazioni"] input[name="Update"]').click();   // la Conferma del gestionale
  await p2.waitForSelector("#psassist-print", { state: "attached", timeout: 40000 });
  check(scen, mock.state.insertCount[`${rid}:324`] === 1 && mock.state.insertCount[`${rid}:320`] === 1 && Object.keys(mock.state.richieste).length === 1,
    `la TROPONINA entra nella stessa richiesta, una volta; l'EMOCROMO non si rimanda (${JSON.stringify(mock.state.insertCount)})`);
  check(scen, confermePost(mock).length === 1 && mock.state.richieste[rid].confirmed === true
    && [...mock.state.richieste[rid].cart.keys()].sort().join(",") === "320,324", "e la richiesta si conferma, una volta, con tutti e due");
  check(scen, !(await sorvegliate(p2)).some((x) => x.rid === rid), "niente più da confermare");
  await p2.keyboard.press("Escape");
  await context.close();
}

// Un salto di pagina deciso da un giro (l'errore porta sul carrello) non
// parte più sopra il giro dopo. Qui il salto aspetta 3 secondi invece di 0,3
// (perché il medico faccia in tempo), «Riprova» parte subito e l'invio è
// lento: prima, il salto rimasto in canna ammazzava «Riprova» a metà.
async function scenarioSaltoSpento(browser) {
  const scen = "salto-spento";
  const mock = createMock({});
  let rotta = false;
  const { context, page } = await newPage(browser, mock, {
    riscrivi: (u, html) => (rotta ? html.replace(/TROPONINA ULTRASENSIBILE \(POC3001\)/g, "ANTITROMBINA III (1450)") : html),
    ritardo: (u) => (!rotta && /Insert=Inserisci/.test(u) && /PRESTAZIONE=324/.test(u) ? 4000 : 0),
  });
  await context.addInitScript(() => {
    const st = window.setTimeout;
    window.setTimeout = (f, ms, ...a) => st(f, ms === 300 ? 3000 : ms, ...a);
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, "#go").click();
  await atterraCarrello(page);
  await apriStriscia(page);
  await $panel(page, "#aggiungi").click();
  rotta = true;
  await $panel(page, '.opt[title*="CREATININEMIA"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#go").click();
  await striscia(page, /Non partita/, 20000);
  rotta = false;
  const rid = Object.keys(mock.state.richieste)[0];
  let salti = 0;
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) salti++; });
  await apriStriscia(page);
  await $panel(page, "#riprova").click();
  await striscia(page, /Conferma dal gestionale/, 40000).catch(() => "");
  await page.waitForTimeout(3500);
  const reg = await registroDi(page);
  check(scen, !/riprendo il giro dopo il cambio pagina/.test(reg) && salti === 1,
    `«Riprova» va fino in fondo senza che il salto di prima gli porti via la pagina (${salti} salti${/riprendo il giro/.test(reg) ? ", ripreso dopo un cambio pagina" : ""})`);
  check(scen, [...mock.state.richieste[rid].cart.keys()].sort().join(",") === "176,320,324" && mock.state.insertCount[`${rid}:324`] === 1,
    "e nel carrello ci sono tutti, la TROPONINA una volta");
  const ora = (await $panel(page, ".pill.run").innerText().catch(() => "")).replace(/\s+/g, " ");
  check(scen, !/Non partita/.test(ora), `e la pagina non torna all'errore di prima (got: ${ora})`);
  await context.close();
}

async function scenarioRipresa(browser) {
  const scen = "ripresa";
  const mock = createMock({});
  // la PROCALCITONINA parte lenta: si naviga via mentre il server la sta prendendo
  const { context, page } = await newPage(browser, mock, {
    ritardo: (u) => (/Insert=Inserisci/.test(u) && /PRESTAZIONE=(159|317)/.test(u) ? 2500 : 0),
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  // (tre esami di Urgenze: un erogatore, una richiesta)
  await $panel(page, '.opt[title*="PROCALCITONINA"]').click();
  await $panel(page, '.opt[title*="PROTEINA C REATTIVA"]').click();
  await $panel(page, '.opt[title*="ESAME URINE"]').click();
  await $panel(page, "#go").click();

  // mentre gira il pannello resta com'era (aperto): i passi nel corpo, la riga del giro nel chip in intestazione
  await page.waitForSelector("#psassist-host .card #stopbtn", { timeout: 15000 });
  check(scen, (await page.locator("#psassist-host .card").count()) === 1 && (await page.locator("#psassist-host .hd .gchip").count()) === 1,
    "mentre gira il pannello non si nasconde: il giro nel corpo, la sua riga nel chip in intestazione");
  // si aspetta che stia mandando PROPRIO la PCT (quella lenta): così la
  // navigazione la coglie in volo, sempre, non a caso
  const vivo = await (await page.waitForFunction(() => {
    const r = document.getElementById("psassist-host")?.shadowRoot;
    const t = `${r?.querySelector(".gchip")?.dataset.riga || ""} | ${r?.querySelector(".card .step.running")?.innerText || ""}`.replace(/\s+/g, " ");
    return /PROCALCITONINA/.test(t) && /invio/i.test(t) ? t : false;
  }, { timeout: 20000 })).jsonValue();
  check(scen, /ROSSI MARIO/.test(vivo) && /esame \d di 3/.test(vivo) && /invio/i.test(vivo),
    `il chip dice paziente e «esame N di 3», i passi dicono che cosa sta facendo (got: ${vivo})`);
  check(scen, !/invio/i.test(vivo.split(" | ")[0]), "(nel chip niente passi: solo chi e a che esame)");
  check(scen, (await page.locator("#psassist-host #stopbtn").count()) === 1, "e si può fermare da lì");

  // …e si naviga via, come farebbe un click qualunque del gestionale
  await page.goto(mock.worklistUrl);
  await page.waitForSelector("#psassist-host #stopbtn", { timeout: 15000 });
  const ripresa = await striscia(page, /ROSSI MARIO/, 10000).catch(() => "");
  check(scen, /ROSSI MARIO/.test(ripresa) && /esame \d di 3|\d esami/.test(ripresa),
    `il giro riprende da solo sulla pagina nuova, e la striscia resta (got: ${ripresa})`);

  // e si cambia pagina un'altra volta, mentre manda l'ultimo: si riprende
  // quante volte serve, senza mai rimandare niente
  await page.waitForFunction(() => {
    const t = document.getElementById("psassist-host")?.shadowRoot?.querySelector(".card .step.running")?.innerText || "";
    return /ESAME URINE/.test(t) && /invio/i.test(t);
  }, { timeout: 30000 });
  await page.goto(mock.patientUrl);
  // finito: la striscia lo dice, la finestra resta chiusa
  const fine = await striscia(page, /esami in carrello/, 40000);
  check(scen, /aprilo quando vuoi/.test(fine), `e il carrello è lì quando vuoi (got: ${fine})`);
  const rid = Object.keys(mock.state.richieste)[0];
  const carrello = [...mock.state.richieste[rid].cart.keys()].sort();
  check(scen, JSON.stringify(carrello) === JSON.stringify(["159", "293", "317"]),
    `tutti e tre gli esami sono in carrello (got ${carrello})`);
  const doppi = Object.entries(mock.state.insertCount).filter(([, n]) => n !== 1);
  check(scen, doppi.length === 0, `ogni esame inviato UNA volta sola (${JSON.stringify(mock.state.insertCount)})`);
  check(scen, [...mock.state.requests.filter((q) => q.params.Insert === "Inserisci")].length === 3,
    "tre inserimenti in tutto, quanti sono gli esami");
  check(scen, !/RcsRichiestaPrestazioniRicercaErogatore/.test(page.url()),
    "e il pannello non si riprende la pagina: resti dove sei, il carrello non si apre da solo");
  await apriStriscia(page);
  // passi e Registro stanno insieme sotto «Dettagli», chiuso
  check(scen, (await $panel(page, "details.dett:not([open])").count()) === 1, "il resoconto tiene passi e Registro sotto «Dettagli», chiuso");
  await $panel(page, "details.dett > summary").click();
  const reg = await $panel(page, ".card").innerText();
  check(scen, /riprendo il giro/.test(reg), "il Registro dice che ha ripreso");
  check(scen, /ritrovato ✓ PROCALCITONINA|già presente ✓ PROCALCITONINA/.test(reg),
    `e che l'esame in volo è stato ritrovato, non rimandato (got: ${JSON.stringify(reg.split("\n").filter((l) => /PROCALCITONINA/.test(l)))})`);
  check(scen, (reg.match(/aggiungo → /g) || []).length === 3,
    `nel Registro un solo «aggiungo» per esame (${(reg.match(/aggiungo → /g) || []).length})`);
  check(scen, /Apri il carrello/.test(reg), "il carrello si apre col bottone, quando vuoi tu");
  await shot(page, scen);
  await context.close();
}

// L'esame che era in volo e che il server NON ha preso: non si rimanda, si
// dice. Un secondo invio sarebbe una provetta in più.
async function scenarioRipresaInVoloPerso(browser) {
  const scen = "ripresa-in-volo";
  const mock = createMock({ neverAdd: ["159"] });   // il server perde la PCT
  const { context, page } = await newPage(browser, mock, {
    ritardo: (u) => (/Insert=Inserisci/.test(u) && /PRESTAZIONE=159/.test(u) ? 2500 : 0),
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  await $panel(page, '.opt[title*="PROCALCITONINA"]').click();
  await $panel(page, '.opt[title*="ESAME URINE"]').click();
  await $panel(page, "#go").click();
  await page.waitForFunction(() => /invio/.test(document.getElementById("psassist-host")
    ?.shadowRoot?.querySelector(".card .step.running")?.textContent || ""), { timeout: 20000 });
  await page.goto(mock.worklistUrl);
  // ripreso sulla lista del PS: l'errore lo dice la striscia rossa, e la
  // pagina dove sei non te la porta via
  const rossa = await errore(page, { su: null, timeout: 40000 });
  // la PCT era partita (in volo): non «manca», è da controllare — chi la
  // aggiungesse a mano potrebbe ordinarla due volte
  // (la striscia, «Mancano: … · Da controllare: …»; a pannello aperto il resoconto, «MANCANO (1) … DA CONTROLLARE (1) …»)
  const elenchi = rossa.replace(/MANCANO \(\d+\)/g, "Mancano:").replace(/DA CONTROLLARE \(\d+\)/g, "· Da controllare:");
  check(scen, /Mancano: ESAME URINE/.test(elenchi) && /Da controllare: PROCALCITONINA/.test(elenchi) && !/Mancano:[^·]*PROCALCITONINA/.test(elenchi),
    `la striscia (o il resoconto) dice cosa manca e cosa è da controllare (got: ${rossa})`);
  await page.waitForTimeout(800);
  check(scen, !/RcsRichiestaPrestazioniRicercaErogatore/.test(page.url()), "e resti sulla pagina dove eri");
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.insertCount[`${rid}:159`] === 1, "l'esame in volo NON viene rimandato");
  check(scen, !mock.state.insertCount[`${rid}:317`], "e il giro si ferma lì: niente esami dopo");
  await apriStriscia(page);
  await page.waitForSelector("#psassist-host .banner.err", { timeout: 10000 });
  const err = await $panel(page, ".banner.err").innerText();
  check(scen, /invio interrotto dal cambio pagina/i.test(err) && /controlla/i.test(err),
    `e lo dice con parole chiare (got: ${err.replace(/\s+/g, " ").slice(0, 80)})`);
  // La richiesta c'è, ma tu non sei sul suo carrello: niente «Riprova», prima
  // «Apri il carrello e controlla» — e lì, col resoconto, «Riprova» compare.
  check(scen, (await $panel(page, "#riprova").count()) === 0 && (await $panel(page, "#openlist").count()) === 1,
    "lontano dal carrello niente «Riprova»: prima si apre il carrello");
  await $panel(page, "#openlist").click();
  await errore(page);
  await apriStriscia(page);
  const rip = (await $panel(page, "#riprova").innerText().catch(() => "")).replace(/\s+/g, " ").trim();
  check(scen, rip === "↻ Riprova i mancanti (1)", `sul carrello, col resoconto, «↻ Riprova i mancanti (1)» (got: ${rip || "niente"})`);
  await $panel(page, "#riprova").click();
  await striscia(page, /Conferma dal gestionale/, 40000).catch(() => "");
  check(scen, mock.state.insertCount[`${rid}:317`] === 1 && mock.state.insertCount[`${rid}:159`] === 1,
    `riprovando parte l'ESAME URINE, e la PCT da controllare non si rimanda (${JSON.stringify(mock.state.insertCount)})`);
  await context.close();
}

// Due interruzioni di fila sullo STESSO esame in volo: deve restare «in volo»
// anche alla seconda ripresa. Se scivolasse fra i «già fatti», un esame mai
// partito verrebbe saltato in silenzio e la richiesta confermata senza.
async function scenarioRipresaDueVolteInVolo(browser) {
  const scen = "ripresa-due-volte";
  const mock = createMock({ neverAdd: ["159"] });   // il server non prende mai la PCT
  const { context, page } = await newPage(browser, mock, {
    ritardo: (u) => (/Insert=Inserisci/.test(u) && /PRESTAZIONE=159/.test(u) ? 2500 : 0),
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("febbre");
  await $panel(page, '.opt[title*="PROCALCITONINA"]').click();
  await $panel(page, '.opt[title*="ESAME URINE"]').click();
  await $panel(page, "#go").click();
  const inVolo = () => page.waitForFunction(() => {
    const t = document.getElementById("psassist-host")?.shadowRoot?.querySelector(".card .step.running")?.innerText || "";
    return /PROCALCITONINA/.test(t) && /invio|controllo/i.test(t);
  }, { timeout: 25000 });
  await inVolo();
  await page.goto(mock.worklistUrl);          // prima interruzione
  await inVolo();
  await page.goto(mock.patientUrl);           // seconda, mentre lo sta cercando
  // ripreso sulla scheda dello stesso paziente: l'errore porta sul carrello
  await errore(page, { timeout: 45000 });
  await apriStriscia(page);
  await page.waitForSelector("#psassist-host .banner.err", { timeout: 10000 });
  const err = await $panel(page, ".banner.err").innerText();
  check(scen, /invio interrotto dal cambio pagina/i.test(err),
    `dopo due interruzioni l'esame in volo si ferma ancora (got: ${err.replace(/\s+/g, " ").slice(0, 70)})`);
  check(scen, !/non è più in carrello/i.test(err), "e NON viene scambiato per uno tolto a mano");
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.insertCount[`${rid}:159`] === 1, "inviato una volta sola, mai rimandato");
  check(scen, mock.state.richieste[rid].confirmed === false, "e la richiesta NON viene confermata senza di lui");
  await context.close();
}

// La seconda sede (OSG) non ha il laboratorio «Urgenze»: gli esami di quella
// colonna stanno nel laboratorio unico. La PCR deve andare lì — non nel POC,
// che è un altro strumento — e cercando «PCR» si deve trovare quella.
async function scenarioSedeOSG(browser) {
  const scen = "sede-osg";
  const mock = createMock({ sedeOSG: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);

  // la ricerca: «PCR» trova PROTEINA C REATTIVA, prima del POC, e solo di questa sede
  await $panel(page, "#q").fill("PCR");
  await page.waitForSelector("#psassist-host .acitem", { timeout: 5000 });
  const voci = await page.locator("#psassist-host .acitem").allInnerTexts();
  const prima = (voci[0] || "").replace(/\s+/g, " ");
  check(scen, /PROTEINA C REATTIVA/.test(prima) && !/POC/.test(prima),
    `scrivendo PCR la prima voce è la PCR di laboratorio (got: ${prima})`);
  const ids = await page.locator("#psassist-host .acitem").evaluateAll((els) => els.map((e) => e.getAttribute("data-res")));
  check(scen, ids.every((r) => r === OSG.POC || r === OSG.LAB),
    `solo esami di questa sede, niente doppioni dell'altra (got ${[...new Set(ids)].join(",")})`);
  check(scen, !voci.some((v) => /0029000|0065000/.test(v)), "e le risorse hanno un nome, non un numero");
  await $panel(page, "#q").press("Escape");

  // il bottone PCR (colonna Urgenze) a OSG va nel laboratorio unico
  await $panel(page, "#q").fill("febbre");
  await $panel(page, '.opt[title*="PROTEINA C REATTIVA"]').click();
  await $panel(page, "#go").click();
  const fine = await striscia(page, /in carrello|Non partita/, 30000);
  const rid = Object.keys(mock.state.richieste)[0];
  const carrello = [...mock.state.richieste[rid].cart.entries()];
  check(scen, carrello.length === 1 && carrello[0][1] === OSG.LAB && carrello[0][0] === "293",
    `la PCR è nel laboratorio unico, non nel POC (got ${JSON.stringify(carrello)})`);
  check(scen, !Object.keys(mock.state.insertCount).some((k) => k.endsWith(":266")), "la PCR POC non viene nemmeno tentata");
  check(scen, !/Non partita/.test(fine), `nessun errore di risorsa (got: ${fine})`);
  await context.close();
}

async function scenarioEpisodeSwap(browser) {
  const scen = "episode-swap";
  // after 3 handled requests every page belongs to ANOTHER episode:
  // the wrong-patient guard must abort BEFORE any Insert is sent
  const mock = createMock({ swapEpisodeAfter: 3 });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("controllo");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, "#go").click();
  // un episodio che non torna: striscia rossa, e la scheda NON va su un
  // carrello che potrebbe essere di un altro paziente
  await errore(page, { su: null });
  await page.waitForTimeout(600);
  check(scen, /PsoEpisodioClinicoAmbulatorio/.test(page.url()), "resta sulla pagina del paziente");
  await apriStriscia(page);
  const banner = await $panel(page, ".banner.err").innerText();
  check(scen, /altro episodio|episodio/i.test(banner), `errore parla dell'episodio (got: ${banner.slice(0, 80)})`);
  check(scen, Object.keys(mock.state.insertCount).length === 0, "ZERO Insert inviati su episodio sbagliato");
  await context.close();
}

async function scenarioExpiryOnInsert(browser) {
  const scen = "expiry-on-insert";
  // the session dies exactly on the Insert response: the message must state
  // the ambiguity and nothing further may be sent
  const mock = createMock({ expireAfter: 5 });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("controllo");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#go").click();
  // sessione scaduta: solo la striscia rossa, nessun salto di pagina
  const rossa = await errore(page, { su: null });
  check(scen, /Sessione scaduta|rifai l'accesso/i.test(rossa), `la striscia (o il resoconto) dice che la sessione è scaduta (got: ${rossa})`);
  await apriStriscia(page);
  const banner = await $panel(page, ".banner.err").innerText();
  check(scen, /potrebbe essere stato aggiunto/i.test(banner), `messaggio di ambiguità presente (got: ${banner.slice(0, 90)})`);
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.insertCount[`${rid}:320`] === 1, "l'Insert ambiguo è stato inviato una sola volta");
  check(scen, !mock.state.insertCount[`${rid}:324`], "nessun invio successivo dopo la sessione scaduta");
  await context.close();
}

async function scenarioSessionExpiry(browser) {
  const scen = "session-expiry";
  const mock = createMock({ expireAfter: 3 }); // patient + entry + crea POST, then dead
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("controllo");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, "#go").click();
  await errore(page, { su: null });
  await page.waitForTimeout(500);
  check(scen, /PsoEpisodioClinicoAmbulatorio/.test(page.url()), "nessun salto di pagina con la sessione scaduta");
  await apriStriscia(page);
  const banner = await $panel(page, ".banner.err").innerText();
  check(scen, /sessione scaduta/i.test(banner), `errore parla di sessione scaduta (got: ${banner.slice(0, 80)})`);
  await context.close();
}

// Il quesito del triage resta, di norma — ma se il medico ha scritto il suo
// nel pannello, a mano, vale il suo. Un chip (o un pacchetto) che riscrive la
// casella non conta come «scritto a mano». E si dice quale è partito: una
// riga nella ricevuta (la striscia no: il quesito si vede dove si sceglie).
async function scenarioPrefilledQuesito(browser) {
  const scen = "quesito-triage";
  const TRIAGE = "trauma cranico da triage";
  const creaUrl = (mock) => `${mock.ORIGIN}${mock.PATH}?MVPG=PsoRichiestaCreaRcs&EPISODIO_ID=999001&ASSISTITO_ID=*TEST00001&STRUTTURA=1&RISORSA_ID=${RES.POC}&RISORSE=${RES.POC},${RES.CENTRAL},${RES.URGENZE}&PADIGLIONE=&toPage=RcsRichiestaPrestazioniRicercaErogatore&returnPage=PsoEpisodio`;
  // un giro in revisione («solo carrello»): quesito arrivato al server, la
  // striscia sul carrello e la ricevuta che si apre toccandola
  const giro = async (prepara, { daCrea = false } = {}) => {
    const mock = createMock({ prefilledQuesito: TRIAGE });
    const { context, page } = await newPage(browser, mock);
    if (daCrea) await page.goto(creaUrl(mock));   // come il medico che ha già cliccato «Laboratorio»
    else { await page.goto(mock.patientUrl); await richieste(page); }
    await page.waitForSelector("#psassist-host #q", { state: "attached", timeout: 10000 });
    await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
    await prepara(page);
    await $panel(page, "#go").click();
    const strip = await atterraCarrello(page, 20000).catch(() => "");
    const r = Object.values(mock.state.richieste)[0];
    await apriStriscia(page).catch(() => {});
    const ricevuta = (await $panel(page, ".banner.ok").innerText().catch(() => "")).replace(/\s+/g, " ");
    await context.close();
    return { quesito: r && r.quesito, strip, ricevuta };
  };

  // 1. nuova richiesta col quesito del triage: il pannello lo mostra e, se non
  //    lo tocchi, parte quello
  let g = await giro(async (page) => {
    check(scen, (await $panel(page, "#q").inputValue()) === TRIAGE, "la casella del pannello mostra il quesito del triage");
  }, { daCrea: true });
  check(scen, g.quesito === TRIAGE, `non toccato: resta quello del triage (got ${JSON.stringify(g.quesito)})`);
  check(scen, /Quesito del triage: "trauma cranico da triage"/.test(g.ricevuta), `la ricevuta dice quale è partito (got: ${g.ricevuta})`);
  check(scen, !/Quesito/.test(g.strip), `la striscia no: il quesito si vede dove si sceglie, e nella ricevuta (got: ${g.strip})`);

  // 2. lo stesso, ma il medico scrive il suo: vince il suo
  g = await giro(async (page) => { await $panel(page, "#q").fill("frattura di polso, il mio quesito"); }, { daCrea: true });
  check(scen, g.quesito === "frattura di polso, il mio quesito", `scritto a mano nel pannello: vince il suo (got ${JSON.stringify(g.quesito)})`);
  check(scen, /Quesito: il tuo, al posto del triage/.test(g.ricevuta) && !/Quesito/.test(g.strip),
    `e lo dice la ricevuta, non la striscia (got: ${g.ricevuta} · ${g.strip})`);

  // 3. dalla pagina del paziente: scritto a mano e poi un chip che riscrive la
  //    casella — il chip non è «scritto a mano», il triage resta
  g = await giro(async (page) => {
    await $panel(page, "#q").fill("scritto e poi cambiato");
    await $panel(page, '.chip.q[data-q="Febbre"]').click();
  });
  check(scen, g.quesito === TRIAGE, `un chip che riscrive la casella non vale come quesito tuo (got ${JSON.stringify(g.quesito)})`);
  check(scen, /Quesito del triage/.test(g.ricevuta), `(ricevuta: ${g.ricevuta})`);

  // 4. dalla pagina del paziente: un chip, poi il medico ci scrive sopra — vince il suo
  g = await giro(async (page) => {
    await $panel(page, '.chip.q[data-q="Febbre"]').click();
    await $panel(page, "#q").fill("febbre e brivido scuotente");
  });
  check(scen, g.quesito === "febbre e brivido scuotente", `scritto sopra un chip: vince il suo (got ${JSON.stringify(g.quesito)})`);
}

async function scenarioExamPageManual(browser) {
  const scen = "exam-manual";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  // create a richiesta by driving the REAL pages natively (no helper)
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.click('a[title="Richieste Laboratorio"]');
  await page.fill('form[name="RICHIESTACrea"] textarea[name="QUESITO_DIAGNOSTICO"]', "febbre");
  await page.click('form[name="RICHIESTACrea"] input[name="Update"]');
  await page.waitForSelector('form[name="Prestazioni"]', { timeout: 20000 });
  await page.waitForSelector("#psassist-host", { state: "attached" });
  // now use the panel ON the exam page (POC, carrello vuoto): POC + Urgenze in
  // una richiesta il gestionale non li vuole — il bottone lo dice —, solo
  // Urgenze sì: il cambio d'erogatore col «Risorsa» della pagina
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="PROCALCITONINA"]').click();
  const no = (await $panel(page, "#problems").innerText().catch(() => "")).replace(/\s+/g, " ");
  check(scen, (await $panel(page, "#go").isDisabled()) && /Una richiesta, un erogatore/.test(no), `POC + Urgenze sullo stesso carrello: rifiutato prima di mandare (got: ${no || "niente"})`);
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, "#go").click();
  await atterraCarrello(page);   // la striscia sul carrello: il giro è finito
  await page.waitForURL(/RISORSA_ID=00720001P/, { timeout: 20000 }); // lands on the resource used
  const r = Object.values(mock.state.richieste)[0];
  check(scen, JSON.stringify([...r.cart.keys()]) === '["159"]', `carrello con la PCT (got ${[...r.cart.keys()]})`);
  check(scen, r.cart.get("159") === RES.URGENZE && !mock.state.rifiutati.length, "PCT aggiunta sulla risorsa giusta (URGENZE), passandoci col «Risorsa» della pagina");
  // MANUAL native Conferma must also arm the print handoff (server then
  // redirects to the patient page, where the wizard fires)
  await page.click('form[name="Prestazioni"] input[name="Update"]');
  await page.waitForSelector('a[title="Richieste Laboratorio"]', { timeout: 20000 });
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
  check(scen, /Etichette provette/.test(await docStampa(page)), "conferma manuale → stampa automatica sulla pagina paziente");
  // Arrivate le etichette, la scheda le mostra coi comandi di sempre.
  // I pulsanti: uno per verbo, niente doppioni. «Avanti» e «Salta» facevano
  // esattamente la stessa cosa e stavano uno accanto all'altro.
  await attendiAnteprima(page);
  check(scen, /Etichette provette/.test(await anteprima(page)), "la scheda mostra le etichette in anteprima");
  const bott = await page.evaluate(() => [...document.getElementById("psassist-print").shadowRoot
    .querySelectorAll(".pwft .pwbtn")].map((b) => ({ id: b.id, txt: b.textContent.replace(/\s+/g, " ").trim() })));
  check(scen, bott.length === 4, `quattro pulsanti, non cinque (got ${bott.map((b) => b.txt).join(" | ")})`);
  check(scen, !bott.some((b) => /salta/i.test(b.txt)), "niente «Salta»: era «Avanti» con un altro nome");
  // (l'icona: un'icona del pannello — Stampa, Scheda — o il segno davanti alla parola)
  const conIcona = await page.evaluate(() => [...document.getElementById("psassist-print").shadowRoot.querySelectorAll(".pwft .pwbtn")]
    .map((b) => !!b.querySelector("svg") || /^[^A-Za-z0-9]/.test(b.textContent.replace(/\s+/g, " ").trim())));
  check(scen, conIcona.length === 4 && conIcona.every(Boolean), `ognuno ha la sua icona (got ${bott.map((b) => b.txt).join(" | ")})`);
  check(scen, !bott.some((b) => /🖨|↗/.test(b.txt)), `niente emoji né glifi doppi: 🖨 e ↗ sono le icone del pannello (got ${bott.map((b) => b.txt).join(" | ")})`);
  check(scen, new Set(bott.map((b) => b.id)).size === 4, "e nessun identificativo ripetuto");
  await context.close();
}

// Una richiesta fatta tutta a mano nel gestionale — creata, un esame aggiunto
// dalla sua lista, la sua Conferma — non è di PS Assist: dopo, niente stampa da sola.
async function scenarioConfermaTuttaAMano(browser) {
  const scen = "tutta-a-mano";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.click('a[title="Richieste Laboratorio"]');
  await page.fill('form[name="RICHIESTACrea"] textarea[name="QUESITO_DIAGNOSTICO"]', "febbre");
  await page.click('form[name="RICHIESTACrea"] input[name="Update"]');
  await page.waitForSelector('form[name="Prestazioni"]', { timeout: 20000 });
  await page.click('a.AFCDataLink[href*="Insert=Inserisci"][href*="PRESTAZIONE=320&"]');
  await page.waitForFunction(() => /Delete=/.test(document.body.innerHTML), null, { timeout: 15000 });
  await page.waitForSelector("#psassist-host", { state: "attached" });
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.richieste[rid].cart.has("320"), "l'esame aggiunto a mano, dalla lista del gestionale");
  await page.click('form[name="Prestazioni"] input[name="Update"]');
  await page.waitForSelector('a[title="Richieste Laboratorio"]', { timeout: 20000 });
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await page.waitForTimeout(2500);
  check(scen, mock.state.richieste[rid].confirmed === true && confermePost(mock).length === 1, "confermata dal gestionale, una volta");
  check(scen, (await page.locator("#psassist-print").count()) === 0, "e la stampa non si apre da sola");
  await context.close();
}

async function scenarioWrongResourceRefused(browser) {
  const scen = "wrong-res";
  const mock = createMock({ prefilledQuesito: "x" });
  const { context, page } = await newPage(browser, mock);
  // radiology crea page + a POC exam selected → refused LIVE, before any click
  await page.goto(`${mock.ORIGIN}${mock.PATH}?MVPG=PsoRichiestaCreaRcs&EPISODIO_ID=999001&ASSISTITO_ID=*TEST00001&STRUTTURA=1&RISORSA_ID=${RES.RX}&RISORSE=${RES.RX},${RES.ECO},${RES.RMN},${RES.TAC}&PADIGLIONE=&toPage=RcsRichiestaPrestazioniRicercaErogatore&returnPage=PsoEpisodio`);
  const before = mock.state.requests.length;
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await page.waitForSelector("#psassist-host .problem", { timeout: 8000 });
  const problem = await $panel(page, ".problem").innerText();
  check(scen, /Non ordinabili/i.test(problem), `avviso live chiaro (got: ${problem.slice(0, 60)})`);
  check(scen, await $panel(page, "#go").isDisabled(), "CTA disabilitato con motivo visibile");
  check(scen, mock.state.requests.length === before, "zero richieste inviate al server");
  await context.close();
}

async function scenarioMissingQuesito(browser) {
  const scen = "no-quesito";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  const before = mock.state.requests.length;
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  check(scen, await $panel(page, "#go").isDisabled(), "senza quesito il CTA è disabilitato");
  const problem = await $panel(page, ".problem").innerText();
  check(scen, /quesito/i.test(problem), `motivo visibile (got: ${problem.slice(0, 60)})`);
  // typing the quesito re-enables it live, without re-render stealing focus
  await $panel(page, "#q").fill("febbre");
  check(scen, !(await $panel(page, "#go").isDisabled()), "col quesito il CTA si riattiva subito");
  check(scen, mock.state.requests.length === before, "nel frattempo zero richieste al server");
  await context.close();
}

async function scenarioRadiologyLearning(browser) {
  const scen = "radio-learn";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  // 1) the doctor opens a radiology richiesta natively once
  await page.goto(mock.patientUrl);
  await page.click('a[title="Richieste Radiologia"]');
  await page.fill('form[name="RICHIESTACrea"] textarea[name="QUESITO_DIAGNOSTICO"]', "sospetta frattura");
  await page.click('form[name="RICHIESTACrea"] input[name="Update"]');
  await page.waitForSelector('form[name="Prestazioni"]', { timeout: 20000 });
  await page.waitForSelector("#psassist-host", { state: "attached" }); // content script ran → learned the RX list
  // 2) back on the patient page, RX TORACE is now selectable and one-click works
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("dispnea e dolore toracico");
  await selectExams(page, [{ res: RES.RX, text: "RX TORACE 2 PROIEZIONI" }]); // mock-only: proves learning
  await $panel(page, "#go").click();
  await page.waitForURL(/RISORSA_ID=00120001P/, { timeout: 20000 });
  const rids = Object.keys(mock.state.richieste);
  const second = mock.state.richieste[rids[rids.length - 1]];
  check(scen, second && second.cart.has("401"), `RX torace ordinato one-click dopo l'apprendimento (cart ${second && [...second.cart.keys()]})`);
  check(scen, second.quesito === "dispnea e dolore toracico", "quesito radiologia corretto");
  await context.close();
}

const $wiz = (page, sel) => page.locator(`#psassist-print ${sel}`);
const hits = (mock, substr) => mock.state.requests.filter((q) => q.url.includes(substr)).length;
// La stampa non ha più una finestra: il PDF va in una cornice nascosta e si
// apre il dialogo del browser. Che documento è in stampa lo dice data-doc.
const docStampa = (page) => page.evaluate(() => document.getElementById("psassist-print")?.dataset.doc || "");
// Chiuso il dialogo di stampa il browser manda «afterprint», e si passa al
// documento dopo: qui lo si manda come lo manda lui, a stampa chiesta. Se
// invece ci sono i comandi a vista (visualizzatore, stampa non partita) si
// preme «→ Avanti».
async function avanti(page) {
  const prima = await docStampa(page);
  await page.waitForFunction(() => {
    const w = document.getElementById("psassist-print");
    return !w || w.dataset.stato === "stampo" || w.dataset.stato === "mano";
  }, null, { timeout: 25000 });
  const st = await page.evaluate(() => document.getElementById("psassist-print")?.dataset.stato || "");
  if (!st) return;
  if (st === "mano") await $wiz(page, "#pwnext").click();
  else {
    await page.waitForTimeout(600);
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  }
  await page.waitForFunction((p) => {
    const w = document.getElementById("psassist-print");
    return !w || w.dataset.doc !== p;
  }, prima, { timeout: 8000 });
}
async function scenarioPrintManual(browser) {
  const scen = "print-manual";
  const mock = createMock({ seedConfirmed: true });
  // i PDF arrivano lenti: si vede che mentre arrivano non c'è niente davanti
  const { context, page } = await newPage(browser, mock, { ritardo: lentiStampa });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await stampaRichieste(page);
  await page.locator('#psassist-host [data-print="699999"]').first().click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
  const stampante = () => page.evaluate(() => document.getElementById("psassist-print")?.dataset.printer || "");
  let head = await docStampa(page);
  check(scen, /Stampa 1 di 2 — Etichette provette/.test(head) && /etichettatrice/.test(await stampante()), `job 1 = etichette → etichettatrice (got: ${head.slice(0, 70)})`);
  // mentre il PDF arriva, a pannello aperto lo stato sta in un riquadrino: niente davanti
  check(scen, await nienteDavanti(page) && (await $panel(page, ".card").count()) === 1
    && /Aspetto le etichette/.test(await $panel(page, ".hd .gchip").getAttribute("data-riga").catch(() => "")) && (await $wiz(page, ".ps:not([hidden])").count()) === 0,
    "mentre le etichette arrivano: il pannello resta com'era, e il chip in intestazione dice a che punto è (niente riquadrino sopra l'intestazione)");
  await attendiAnteprima(page);
  const vista = await anteprima(page);
  check(scen, /Stampa 1 di 2 — Etichette provette/.test(vista) && /→ etichettatrice/.test(vista),
    `arrivate: la scheda col PDF in anteprima e la stampante da scegliere (got: ${vista || "niente"})`);
  check(scen, (await $wiz(page, ".ps:not([hidden])").count()) === 0, "e il riquadrino si toglie di mezzo");
  const testaStampa = await $wiz(page, ".pwhd .pwtit").innerText().catch(() => "");
  check(scen, /^ROSSI M\. · Richiesta 699999/.test(testaStampa), `la scheda di stampa dice di chi sono i fogli (got: ${testaStampa || "niente"})`);
  await page.waitForTimeout(1800); // fallback print attempt fires even without a PDF viewer
  check(scen, Number(await page.locator("#psassist-print").getAttribute("data-print-attempts")) >= 1, "print dialog richiesto automaticamente");
  check(scen, hits(mock, "RcsStampaEtichetteLISHMIMU.do") === 1, "PDF etichette scaricato una volta");
  // (prima le etichette, poi subito tutti gli altri PDF: la lista è già qui mentre le etichette aspettano il dialogo)
  check(scen, hits(mock, "REPORT=RcsRichiesta&") === 1, "e la lista esami è già presa, mentre le etichette aspettano il dialogo");
  await $wiz(page, "#pwnext").click();
  head = await docStampa(page);
  check(scen, /Stampa 2 di 2 — Lista esami/.test(head) && /stampante normale/.test(await stampante()), `job 2 = lista → stampante normale (got: ${head.slice(0, 70)})`);
  await attendiAnteprima(page);
  const vista2 = await anteprima(page);
  check(scen, /Stampa 2 di 2 — Lista esami/.test(vista2) && /→ stampante normale/.test(vista2), `poi la lista in anteprima (got: ${vista2 || "niente"})`);
  check(scen, hits(mock, "REPORT=RcsRichiesta&") === 1, "PDF lista esami scaricato una volta");
  await avanti(page);
  await page.waitForTimeout(300);
  check(scen, (await page.locator("#psassist-print").count()) === 0, "stampa chiusa a fine sequenza");
  await context.close();
}

// ⋯ → «Stampa le richieste»: TUTTE le richieste che la pagina sa stampare, anche
// quelle non fatte dall'estensione (qui: tutte messe lì dal gestionale prima che
// il pannello arrivasse), ognuna con «Ristampa» — e Ristampa stampa quelle.
async function scenarioPrintAllRichieste(browser) {
  const scen = "print-all-richieste";
  const mock = createMock({ seedConfirmed: true, seedConfirmedRadio: true });
  for (let i = 1; i <= 7; i++) {   // (più di sei: nessuna in meno)
    mock.state.allocated[700000 + i] = { tipo: "lab", risorse: mock.state.allocated[699999].risorse };
    mock.state.richieste[700000 + i] = { quesito: "gia fatta", urgenza: "2", cart: new Map([["320", mock.state.richieste[699999].cart.get("320")]]), confirmed: true };
  }
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await stampaRichieste(page);
  const ids = await page.locator("#psassist-host [data-print]").evaluateAll((l) => l.map((b) => b.getAttribute("data-print")));
  check(scen, ids.length === 9 && ["699999", "699998", "700001", "700007"].every((x) => ids.includes(x)),
    `la lista mostra tutte le richieste della pagina, anche quelle che non ha fatto il pannello (got ${ids.join(",")})`);
  check(scen, (await page.locator("#psassist-host [data-print] .prist").count()) === 9
    && (await page.locator("#psassist-host [data-print]").first().innerText()).includes("Ristampa"), "ognuna con «Ristampa»");
  await page.locator('#psassist-host [data-print="700003"]').click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
  check(scen, /Stampa 1 di 2 — Etichette provette/.test(await docStampa(page)), "«Ristampa»: parte la stampa di etichette e lista");
  await attendiAnteprima(page);
  await avanti(page);
  await attendiAnteprima(page);
  const dei = (re) => mock.state.requests.filter((q) => re.test(q.url)).map((q) => q.params.RICHIESTA_ID);
  check(scen, dei(/RcsStampaEtichetteLISHMIMU/).join() === "700003" && dei(/REPORT=RcsRichiesta&/).join() === "700003",
    `i fogli sono quelli di quella richiesta, e solo quelli (etichette ${dei(/RcsStampaEtichetteLISHMIMU/)}, lista ${dei(/REPORT=RcsRichiesta&/)})`);
  await context.close();
}

async function scenarioPrintMultiLab(browser) {
  const scen = "print-multi-lab";
  // POC + URGENZE in one richiesta → the LIS splits it into two rows
  // (RICHIESTA_PROG 1 and 2): ALL four PDFs must be printed, labels first.
  // Il pannello oggi fa una richiesta per erogatore: due righe le hanno le
  // richieste di prima (qui la 699999, POC + Urgenze), e si ristampano così.
  const mock = createMock({ seedConfirmed: true });
  mock.state.richieste["699999"].cart.set("159", RES.URGENZE);
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await stampaRichieste(page);
  await page.locator('#psassist-host [data-print="699999"]').first().click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 40000 });

  const heads = [];
  for (let k = 0; k < 4; k++) {
    heads.push(`${await docStampa(page)} → ${await page.evaluate(() => document.getElementById("psassist-print")?.dataset.printer || "")}`);
    await avanti(page);
  }
  check(scen, /Stampa 1 di 4 — Etichette provette — riga 1/.test(heads[0]) && /etichettatrice/.test(heads[0]),
    `job 1: etichette riga 1 → etichettatrice (got: ${heads[0]})`);
  check(scen, /Stampa 2 di 4 — Etichette provette — riga 2/.test(heads[1]),
    `job 2: etichette riga 2 (got: ${heads[1]})`);
  check(scen, /Stampa 3 di 4 — Lista esami — riga 1/.test(heads[2]) && /stampante normale/.test(heads[2]),
    `job 3: lista riga 1 → stampante normale (got: ${heads[2]})`);
  check(scen, /Stampa 4 di 4 — Lista esami — riga 2/.test(heads[3]),
    `job 4: lista riga 2 (got: ${heads[3]})`);
  check(scen, (await page.locator("#psassist-print").count()) === 0, "stampa chiusa dopo tutte e 4");

  const et = mock.state.requests.filter((q) => q.url.includes("RcsStampaEtichetteLISHMIMU.do"));
  check(scen, et.length === 2 && new Set(et.map((q) => q.params.RICHIESTA_PROG)).size === 2,
    `due PDF etichette, PROG distinti (got ${et.map((q) => q.params.RICHIESTA_PROG)})`);
  const li = mock.state.requests.filter((q) => q.url.includes("REPORT=RcsRichiesta&"));
  check(scen, li.length === 2 && new Set(li.map((q) => q.params.RISORSA_ID)).size === 2,
    `due PDF lista, risorse distinte (got ${li.map((q) => q.params.RISORSA_ID)})`);
  check(scen, new Set(li.map((q) => q.params.BRANCA)).size === 2,
    `BRANCA passato tale e quale dal DOM, mai costruito (got ${li.map((q) => q.params.BRANCA)})`);
  await context.close();
}

async function scenarioPrintRadio(browser) {
  const scen = "print-radio";
  const mock = createMock({ seedConfirmedRadio: true, prenotazioneEsterna: true });   // (la prenotazione esterna: l'altro nome del foglio RX)
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await stampaRichieste(page);
  const rowTxt = await page.locator('#psassist-host [data-print="699998"]').first().innerText();
  check(scen, /prenotazione/i.test(rowTxt), `riga radiologia etichettata "prenotazione" (got: ${rowTxt.trim().slice(0, 60)})`);
  await stampaRichieste(page);
  await page.locator('#psassist-host [data-print="699998"]').first().click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
  const head = `${await docStampa(page)} → ${await page.evaluate(() => document.getElementById("psassist-print")?.dataset.printer || "")}`;
  check(scen, /Stampa 1 di 1 — Prenotazione esterna/.test(head) && /stampante normale/.test(head),
    `RX: un solo PDF prenotazione → stampante normale (got: ${head})`);
  await page.waitForTimeout(400);
  check(scen, hits(mock, "REPORT=PsoRichiestaAccertamentiRadiografici") === 1, "PDF prenotazione radiologica scaricato");
  await avanti(page);
  await page.waitForTimeout(300);
  check(scen, (await page.locator("#psassist-print").count()) === 0, "stampa chiusa");
  await context.close();
}

async function scenarioPrintAutoOnPatient(browser) {
  const scen = "print-auto-patient";
  // field-observed default: Conferma redirects to the PATIENT page, whose
  // audited print rows are where the wizard fires
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("dolore toracico");
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#goconfirm").click();
  // countdown → confirm → back on the patient page (content-based wait)
  await page.waitForSelector('a[title="Richieste Laboratorio"]', { timeout: 30000 });
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
  check(scen, /Etichette provette/.test(await docStampa(page)), "la stampa parte da sola sulla pagina paziente");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  check(scen, (await page.locator("#psassist-print").count()) === 0, "Esc annulla la stampa");
  check(scen, !/Aspetto|Stampo/.test(await page.evaluate(() => document.getElementById("psassist-host")?.shadowRoot?.querySelector(".pill.run")?.innerText || "")),
    "e la striscia non dice più che sta stampando");
  await page.reload();
  await page.waitForTimeout(1800);
  check(scen, (await page.locator("#psassist-print").count()) === 0, "flag consumato: al reload non riparte");
  await context.close();
}

async function scenarioPrintAutoInterstitial(browser) {
  const scen = "print-auto-interstitial";
  // deployment variant with an intermediate label page CARRYING the links:
  // the wizard must fire right there (panel-less page)
  const mock = createMock({ labelsInterstitial: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("dolore toracico");
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#goconfirm").click();
  // la pagina intermedia coi link ora sta nella cornice invisibile: il wizard
  // deve partire lo stesso, e il medico non deve vederla passare
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 30000 });
  check(scen, /Etichette provette/.test(await docStampa(page)), "la stampa parte dai link della pagina intermedia");
  await context.close();
}

async function scenarioPrintAutoOnReturn(browser) {
  const scen = "print-auto-return";
  // interstitial WITHOUT links: the handoff must wait and fire when the
  // doctor gets back to the patient page
  const mock = createMock({ labelsInterstitial: true, labelsBare: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("dolore toracico");
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#goconfirm").click();
  // La pagina intermedia non ha i link, quindi non prova niente: il programma
  // legge in sottofondo la pagina del paziente, e i fogli si prendono da lì —
  // la scheda del medico resta dov'è.
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 30000 });
  check(scen, /PsoEpisodioClinicoAmbulatorio/.test(page.url()),
    `i fogli dalla pagina del paziente, e la scheda è ancora lì (got …${page.url().slice(-40)})`);
  await avanti(page); // etichette stampate
  await avanti(page); // lista stampata
  await page.waitForTimeout(300);
  check(scen, hits(mock, "RcsStampaEtichetteLISHMIMU.do") === 1 && hits(mock, "REPORT=RcsRichiesta&") === 1,
    "al ritorno sulla pagina paziente stampa entrambi i PDF una volta");
  check(scen, (await page.locator("#psassist-print").count()) === 0, "sequenza completata e chiusa");
  await context.close();
}

async function scenarioPrintInlineViewer(browser) {
  const scen = "print-inline-viewer";
  // an etichette endpoint that builds the PDF INLINE → the short sandboxed
  // replay captures it and prints it in-panel (framebuster stays inert)
  const mock = createMock({ seedConfirmed: true, blobViewers: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await stampaRichieste(page);
  await page.locator('#psassist-host [data-print="699999"]').first().click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
  await page.waitForFunction(() => Number(document.getElementById("psassist-print")?.dataset.printAttempts || 0) >= 1, { timeout: 25000 });
  check(scen, mock.state.requests.filter((q) => q.url.includes("REPORT=RcsEtichetteLIS")).length >= 1,
    "viewer inline: PDF interno raggiunto e stampato in-pannello");
  check(scen, /PsoEpisodioClinicoAmbulatorio/.test(page.url()), "il framebuster del viewer NON ha dirottato la pagina");
  await page.keyboard.press("Escape");   // Esc annulla la stampa
  await context.close();
}

async function scenarioPrintUploadViewer(browser) {
  const scen = "print-upload-viewer";
  // field-observed: the label .do navigates (by script) to a direct pdf
  // endpoint (uploaddownloadservlet…mimetype=application/pdf) — the URL is
  // harvested from the page and printed in-panel, fully automatic
  const mock = createMock({ seedConfirmed: true, uploadViewer: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await stampaRichieste(page);
  await page.locator('#psassist-host [data-print="699999"]').first().click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
  await page.waitForFunction(() => Number(document.getElementById("psassist-print")?.dataset.printAttempts || 0) >= 1, { timeout: 25000 });
  const dl = mock.state.requests.filter((q) => q.url.includes("uploaddownloadservlet") && (q.params.mimetype || "").includes("pdf"));
  check(scen, dl.length === 1, `PDF etichette preso una volta dall'endpoint diretto del visualizzatore (got ${dl.length})`);
  check(scen, /get_pdf\('PSOWEB/.test(decodeURIComponent(dl[0]?.url || "")), "id del report letto dalla pagina, non costruito");
  const junk = mock.state.requests.filter((q) => q.url.includes("uploaddownloadservlet")).length - dl.length;
  check(scen, junk === 0, `nessuna richiesta sprecata su frammenti di URL (got ${junk})`);
  check(scen, (await page.locator("#psassist-print .pwerr").count()) === 0, "nessun ripiego manuale necessario");
  await page.keyboard.press("Escape");   // Esc annulla la stampa
  await context.close();
}

// Visto al lavoro: le etichette non uscivano mai. La pagina è 1 KB, senza
// script e senza frame — solo un <meta refresh> dentro una cella — e
// l'indirizzo del PDF porta degli apici: get_pdf('PSOWEB_HL7_…'). Tagliarlo
// al primo apice dava un indirizzo monco, ed era l'unico tentativo fatto.
async function scenarioPrintMetaViewer(browser) {
  const scen = "print-meta-viewer";
  const mock = createMock({ seedConfirmed: true, metaViewer: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await stampaRichieste(page);
  await page.locator('#psassist-host [data-print="699999"]').first().click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
  await page.waitForFunction(() => Number(document.getElementById("psassist-print")?.dataset.printAttempts || 0) >= 1, { timeout: 25000 });
  const dl = mock.state.requests.filter((q) => q.url.includes("uploaddownloadservlet") && (q.params.mimetype || "").includes("pdf"));
  check(scen, dl.length === 1, `le etichette si prendono dal rinvio della pagina (got ${dl.length} richieste buone)`);
  check(scen, /get_pdf\('PSOWEB_HL7_\d+'\)/.test(decodeURIComponent(dl[0]?.url || "")),
    `l'indirizzo arriva intero, apici compresi (got ${decodeURIComponent(dl[0]?.url || "").slice(-90)})`);
  const monchi = mock.state.requests.filter((q) => q.url.includes("uploaddownloadservlet")).length - dl.length;
  check(scen, monchi === 0, `nessun tentativo su un indirizzo tagliato (got ${monchi})`);
  check(scen, (await page.locator("#psassist-print .pwerr").count()) === 0, "e niente «apri e stampa» a mano");
  check(scen, /^blob:/.test(await page.locator("#psassist-print iframe").getAttribute("src") || ""),
    "il PDF è nel wizard, pronto da stampare");
  await page.keyboard.press("Escape");   // Esc annulla la stampa
  await context.close();
}

// Con l'etichettatrice davanti non si ha una mano libera: chiuso il dialogo di
// stampa si passa al documento dopo da soli. Il browser dice solo che il
// dialogo si è chiuso («afterprint»), non se ha stampato: qui lo si simula
// esattamente come lo manda lui.
async function scenarioPrintAvanzaDaSolo(browser) {
  const scen = "print-avanza";
  const mock = createMock({ seedConfirmed: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await stampaRichieste(page);
  await page.locator('#psassist-host [data-print="699999"]').first().click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
  const titolo = () => docStampa(page);
  const attesi = (n) => page.waitForFunction(
    (k) => Number(document.getElementById("psassist-print")?.dataset.printAttempts || 0) >= k, n, { timeout: 25000 });
  await attesi(1);
  check(scen, /Stampa 1 di 2/.test(await titolo()), `si parte dal primo (got ${await titolo()})`);

  // un «afterprint» che arriva subito NON conta: sarebbe una corsa a vuoto
  // fino in fondo alla coda su un computer dove la stampa non è disponibile
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.waitForTimeout(400);
  check(scen, /Stampa 1 di 2/.test(await titolo()), `un dialogo che si chiude all'istante non fa saltare niente (got ${await titolo()})`);
  const detto = await $wiz(page, ".pw:not([hidden]) .pwhint").innerText().catch(() => "");
  check(scen, (await $wiz(page, ".pw:not([hidden]) #pwre:enabled").count()) === 1 && /non si è aperta/.test(detto),
    `e la scheda lo dice: la stampa non è partita, «🖨 Stampa» la riapre (got: ${detto})`);

  await page.waitForTimeout(600);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.waitForFunction(() => /Stampa 2 di 2/.test(document.getElementById("psassist-print")?.dataset.doc || ""),
    null, { timeout: 8000 }).catch(() => {});
  check(scen, /Stampa 2 di 2/.test(await titolo()), `chiuso il dialogo si passa al documento dopo (got ${await titolo()})`);

  await attesi(2);
  await page.waitForTimeout(700);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.waitForSelector("#psassist-print", { state: "detached", timeout: 8000 }).catch(() => {});
  check(scen, (await page.locator("#psassist-print").count()) === 0, "e dopo l'ultimo la stampa si chiude da sola");
  await context.close();
}

// In Chrome vero il PDF lo stampa il visore, che «afterprint» non lo manda a
// nessuno: si guarda il fuoco. Il dialogo aperto se lo prende, chiuso lo
// rende — e lì si va avanti da soli. Qui il fuoco lo si muove a mano.
async function scenarioPrintAvanzaFuoco(browser) {
  const scen = "print-avanza-fuoco";
  const mock = createMock({ seedConfirmed: true });
  const { context, page } = await newPage(browser, mock);
  await context.addInitScript(() => { window.__fuoco = true; Document.prototype.hasFocus = function () { return window.__fuoco; }; });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await stampaRichieste(page);
  await page.locator('#psassist-host [data-print="699999"]').first().click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
  const titolo = () => docStampa(page);
  const attesi = (n) => page.waitForFunction(
    (k) => Number(document.getElementById("psassist-print")?.dataset.printAttempts || 0) >= k, n, { timeout: 25000 });
  const fuoco = (v) => page.evaluate((x) => { window.__fuoco = x; }, v);
  await attesi(1);
  await page.waitForTimeout(1200);
  check(scen, /Stampa 1 di 2/.test(await titolo()), `col fuoco sempre qui (nessun dialogo) non si salta niente (got ${await titolo()})`);
  await fuoco(false);                 // il dialogo si apre
  await page.waitForTimeout(700);
  check(scen, /Stampa 1 di 2/.test(await titolo()), "a dialogo aperto si aspetta");
  await page.waitForTimeout(300);
  await fuoco(true);                  // …e si chiude
  await page.waitForFunction(() => /Stampa 2 di 2/.test(document.getElementById("psassist-print")?.dataset.doc || ""),
    null, { timeout: 8000 }).catch(() => {});
  check(scen, /Stampa 2 di 2/.test(await titolo()), `chiuso il dialogo, il documento dopo arriva da solo (got ${await titolo()})`);
  await attesi(2);
  await fuoco(false);
  await page.waitForTimeout(800);
  await fuoco(true);
  await page.waitForSelector("#psassist-print", { state: "detached", timeout: 8000 }).catch(() => {});
  check(scen, (await page.locator("#psassist-print").count()) === 0, "e dopo l'ultimo la stampa si chiude da sola");
  await context.close();

  // il fuoco già fuori quando parte la stampa (un'altra finestra davanti):
  // tornare nella pagina non è la prova che il dialogo si sia chiuso
  const mock2 = createMock({ seedConfirmed: true });
  const b = await newPage(browser, mock2);
  await b.context.addInitScript(() => { window.__fuoco = false; Document.prototype.hasFocus = function () { return window.__fuoco; }; });
  await b.page.goto(mock2.patientUrl);
  await richieste(b.page);
  await stampaRichieste(b.page);
  await b.page.locator('#psassist-host [data-print="699999"]').first().click();
  await b.page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
  await b.page.waitForFunction(() => Number(document.getElementById("psassist-print")?.dataset.printAttempts || 0) >= 1, null, { timeout: 25000 });
  await b.page.waitForTimeout(600);
  await b.page.evaluate(() => { window.__fuoco = true; });
  await b.page.waitForTimeout(1200);
  check(scen, /Stampa 1 di 2/.test(await docStampa(b.page)), "senza fuoco alla partenza, tornare nella pagina non fa saltare il documento");
  await b.context.close();
}

// Chi è il paziente lo dice il riquadro in testa alla scheda, non il titolo
// della scheda del browser: su certe pagine il gestionale ci scrive «Pronto
// Soccorso», e quello diventava un paziente. Nel riquadro, accanto al codice
// fiscale, un'icona lo copia. (Dati inventati.)
async function scenarioNomeDalRiquadro(browser) {
  const scen = "nome-riquadro";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // in memoria, da prima: un «Pronto Soccorso» preso per un nome
  await context.addInitScript(() => {
    if (!localStorage.getItem("psassist:patients.v1")) localStorage.setItem("psassist:patients.v1",
      JSON.stringify([{ ep: "999777", name: "Pronto Soccorso", url: "", ts: Date.now() - 60e3 }]));
    document.addEventListener("DOMContentLoaded", () => {
      if (!/PsoEpisodioClinicoAmbulatorio/.test(location.href) || !/EPISODIO_ID=999001/.test(location.href)) return;
      document.title = "Pronto Soccorso";
      const t = document.createElement("table");
      t.setAttribute("ondblclick", "window.__home = (window.__home || 0) + 1");
      t.innerHTML = '<tbody><tr><td align="left" title="ROSSO"><font style="font-size: 120%; font-weight: bolder;">Episodio 2026/99999</font><br>'
        + '<font style="font-size: 150%; font-weight: bolder;">BIANCHI ANNA</font><br>'
        + '<font style="font-size: 120%; font-weight: bolder;">01/01/1980 (46) F<br>BNCNNA80A41F205X</font><br>'
        + '<font style="font-size: 140%; font-weight: bolder;">DOLORE TORACICO</font></td></tr></tbody>';
      document.body.prepend(t);
    });
  });
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host .card", { state: "attached" });
  await page.waitForTimeout(300);
  const pazienti = await page.evaluate(() => JSON.parse(localStorage.getItem("psassist:patients.v1") || "[]"));
  const qui = pazienti.find((p) => p.ep === "999001");
  check(scen, qui && qui.name === "BIANCHI ANNA", `il nome viene dal riquadro, non dal titolo «Pronto Soccorso» (got ${qui && qui.name})`);
  check(scen, /BIANCHI ANNA/.test(await $panel(page, ".hd .who").innerText()), "e il pannello porta quel nome");

  // l'icona accanto al codice fiscale: lo copia, e il suo clic non arriva al doppio clic del riquadro
  const icona = page.locator("td[title=ROSSO] .psassist-cf");
  check(scen, (await icona.count()) === 1, "accanto al codice fiscale c'è un'icona");
  const dopo = await page.evaluate(() => {
    const b = document.querySelector("td[title=ROSSO] .psassist-cf");
    return (b.previousSibling?.nodeValue || "").trim();
  });
  check(scen, dopo.endsWith("BNCNNA80A41F205X"), `subito dopo il codice fiscale (got «${dopo}»)`);
  await page.evaluate(() => navigator.clipboard.writeText("vuoto"));
  await icona.dblclick();
  await page.waitForTimeout(200);
  check(scen, (await page.evaluate(() => navigator.clipboard.readText())) === "BNCNNA80A41F205X", "un clic e il codice fiscale è negli appunti");
  check(scen, !(await page.evaluate(() => window.__home || 0)), "e il doppio clic sull'icona non riporta alla home dell'episodio");
  check(scen, (await page.locator("td[title=ROSSO] .psassist-cf").count()) === 1, "una sola icona, anche dopo i ridisegni");

  // il «Pronto Soccorso» già in memoria non si mostra come un nome
  // (il clic sull'icona è un clic fuori dal pannello: si è ridotto a pill)
  if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
  await $panel(page, "#back").click();
  await page.waitForSelector("#psassist-host .pzrow", { timeout: 5000 }).catch(() => {});
  const righe = (await page.locator("#psassist-host .pzrow .pznm").allInnerTexts()).join(" | ");
  check(scen, righe && !/Pronto Soccorso/i.test(righe), `nell'elenco nessun paziente si chiama «Pronto Soccorso» (got ${righe})`);
  await context.close();

  // senza riquadro, un titolo che non è un nome non entra come nome
  const mock2 = createMock({});
  const b = await newPage(browser, mock2);
  await b.context.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => { if (/PsoEpisodioClinicoAmbulatorio/.test(location.href)) document.title = "Pronto Soccorso"; });
  });
  await b.page.goto(mock2.patientUrl);
  await b.page.waitForSelector("#psassist-host .card", { state: "attached" });
  await b.page.waitForTimeout(300);
  const p2 = (await b.page.evaluate(() => JSON.parse(localStorage.getItem("psassist:patients.v1") || "[]"))).find((p) => p.ep === "999001");
  check(scen, p2 && p2.name === "", `senza riquadro, «Pronto Soccorso» nel titolo non è un nome (got ${p2 && JSON.stringify(p2.name)})`);
  await b.context.close();
}

async function scenarioPrintViewerVariants(browser) {
  // Un visualizzatore che NOMINA il PDF nella pagina: si prende da lì.
  {
    const scen = "print-frameset-viewer";
    const mock = createMock({ seedConfirmed: true, framesetViewer: true });
    const { context, page } = await newPage(browser, mock);
    await page.goto(mock.patientUrl);
    await richieste(page);
    await page.waitForSelector("#psassist-host", { state: "attached" });
    await stampaRichieste(page);
    await page.locator('#psassist-host [data-print="699999"]').first().click();
    await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
    await page.waitForFunction(() => Number(document.getElementById("psassist-print")?.dataset.printAttempts || 0) >= 1, { timeout: 25000 }).catch(() => {});
    const dl = mock.state.requests.filter((q) => q.url.includes("uploaddownloadservlet") && (q.params.mimetype || "").includes("pdf"));
    check(scen, dl.length === 1, `frameset: PDF preso dal <frame src> (got ${dl.length})`);
    check(scen, (await page.locator("#psassist-print .pwerr").count()) === 0, "stampa automatica, nessun ripiego manuale");
    await context.close();
  }
  // Un visualizzatore che dà solo un ID: l'indirizzo del PDF NON si costruisce
  // a mano. Un id letto male non darebbe un errore, darebbe il documento di un
  // altro paziente. Si apre in una scheda e si stampa da lì.
  {
    const scen = "print-idonly-viewer";
    const mock = createMock({ seedConfirmed: true, idOnlyViewer: true });
    const { context, page } = await newPage(browser, mock);
    await page.goto(mock.patientUrl);
    await richieste(page);
    await page.waitForSelector("#psassist-host", { state: "attached" });
    await stampaRichieste(page);
    await page.locator('#psassist-host [data-print="699999"]').first().click();
    await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
    await page.waitForSelector("#psassist-print .pwerr", { timeout: 25000 });
    const inventati = mock.state.requests.filter((q) => q.url.includes("uploaddownloadservlet"));
    check(scen, inventati.length === 0,
      `nessun indirizzo di PDF costruito a mano (got ${inventati.length})`);
    const testo = await page.evaluate(() =>
      document.getElementById("psassist-print").shadowRoot.textContent.replace(/\s+/g, " "));
    check(scen, /Apri/.test(testo),
      `e il medico ha il bottone per aprirlo in una scheda e stamparlo (got: ${testo.slice(0, 80)})`);
    check(scen, await page.evaluate(() => !!document.getElementById("psassist-print").shadowRoot.querySelector(".pw:not([hidden]) #pwtab.grande")),
      "la scheda si apre da sola, col bottone grande «↗ Apri e stampa»");
    await context.close();
  }
}

async function scenarioPrintMergedFlow(browser) {
  const scen = "print-merged";
  // lab richiesta + radiology richiesta confirmed before getting back to the
  // patient page → ONE print flow: all labels first, then lists, then the
  // radiology booking
  const mock = createMock({ seedConfirmed: true, seedConfirmedRadio: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await page.evaluate(() => sessionStorage.setItem("psassist:print.v1",
    JSON.stringify({ ids: ["699999", "699998"], episodeId: "999001", ts: Date.now() })));
  await page.reload();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 15000 });
  const heads = [];
  for (let k = 0; k < 3; k++) {
    heads.push(await docStampa(page));
    await avanti(page);
  }
  check(scen, /1 di 3 — Etichette/.test(heads[0]), `prima le etichette del laboratorio (got: ${heads[0]})`);
  check(scen, /2 di 3 — Lista esami/.test(heads[1]), `poi la lista esami (got: ${heads[1]})`);
  check(scen, /3 di 3 — Richiesta radiologia/.test(heads[2]), `infine la RX, nello stesso flusso (got: ${heads[2]})`);
  check(scen, (await page.locator("#psassist-print").count()) === 0, "una sola stampa per entrambe le richieste");
  await context.close();
}

// «Ristampa», in fondo alle Richieste: l'ultimo ordine — la più recente, e con lei
// quelle di pochi minuti prima (laboratorio + RX dello stesso ordine).
async function scenarioStampaUltima(browser) {
  const scen = "stampa-ultima";
  const mock = createMock({ seedConfirmed: true, seedConfirmedRadio: true });
  const { context, page } = await newPage(browser, mock);
  // l'ora di ogni richiesta, come la scrive il gestionale accanto ai suoi fogli
  const ore = (o) => page.evaluate((o) => {
    for (const td of document.querySelectorAll("td")) {
      const rid = (/^Richiesta (\d+)$/.exec(td.textContent.trim()) || [])[1];
      if (rid && o[rid]) td.innerHTML = `Richiesta ${rid}<input type="hidden" name="DATA_ORD" value="${o[rid]}">`;
    }
  }, o);
  const giro = async () => {
    await richieste(page);
    await page.locator("#psassist-host #stultima").click();
    await page.waitForSelector("#psassist-print", { state: "attached", timeout: 15000 });
    const heads = [];
    for (let k = 0; k < 4 && (await page.locator("#psassist-print").count()); k++) { heads.push(await docStampa(page)); await avanti(page); }
    return heads;
  };
  await page.goto(mock.patientUrl);
  await richieste(page);
  const testo = (await page.locator("#psassist-host #stultima").innerText().catch(() => "")).trim();
  check(scen, testo === "Ristampa" && (await page.locator('#psassist-host #stampaltre').count()) === 0,
    `in fondo alle Richieste, «Ristampa» sola: le altre da ⋯ → «Stampa le richieste», non anche da «Altre…» (got «${testo}»)`);
  await page.locator("#psassist-host #stultima").scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, "stampa-ultima-richiesta");
  await ore({ 699999: "2026-10-27 14:33:00.0", 699998: "2026-10-27 14:31:00.0" });
  // a due minuti l'una dall'altra, ma senza sapere se sono lo stesso ordine (una
  // troponina alle 10:00, un'aggiunta alle 10:03 sono due ordini): solo l'ultima
  let h = await giro();
  check(scen, h.length === 2 && /1 di 2 — Etichette/.test(h[0]) && /2 di 2 — Lista esami/.test(h[1]),
    `due richieste a due minuti l'una dall'altra, senza sapere se sono lo stesso tocco: solo l'ultima (got ${h.join(" | ")})`);
  await context.close();
  // Lo stesso tocco su Conferma fatto in QUESTA scheda (laboratorio e RX, la
  // conferma in cornice, le etichette col dialogo): le richieste stampate
  // insieme sono annotate come un ordine solo, e «Ristampa» le rifà tutt'e due.
  const mock2 = createMock({});
  const b = await newPage(browser, mock2);
  await b.page.goto(mock2.patientUrl);
  await richieste(b.page);
  await $panel(b.page, "#q").fill("dolore toracico");
  await $panel(b.page, '.opt[title*="TROPONINA"]').click();   // POC
  await $panel(b.page, '.opt[title*="RX TORACE ("]').first().click(); // RX
  await $panel(b.page, "#goconfirm").click();
  await b.page.waitForSelector("#psassist-print", { state: "attached", timeout: 60000 });
  for (let k = 0; k < 4 && (await b.page.locator("#psassist-print").count()); k++) { await docStampa(b.page); await avanti(b.page); }
  await b.page.waitForSelector("#psassist-print", { state: "detached", timeout: 8000 }).catch(() => {});
  const confermate = Object.values(mock2.state.richieste).filter((r) => r.confirmed).length;
  await b.page.goto(mock2.patientUrl);   // (le richieste nuove, sulla pagina)
  const giro2 = async () => {
    await richieste(b.page);
    await b.page.locator("#psassist-host #stultima").click();
    await b.page.waitForSelector("#psassist-print", { state: "attached", timeout: 15000 });
    const heads = [];
    for (let k = 0; k < 4 && (await b.page.locator("#psassist-print").count()); k++) { heads.push(await docStampa(b.page)); await avanti(b.page); }
    return heads;
  };
  h = await giro2();
  check(scen, confermate === 2 && h.length === 3 && /1 di 3 — Etichette/.test(h[0]) && h.some((x) => /Lista esami/.test(x)) && h.some((x) => /Richiesta radiologia/.test(x)),
    `confermate qui insieme, laboratorio e RX: «Ristampa» le rifà tutt'e due, prima le etichette (got ${confermate} confermate · ${h.join(" | ")})`);
  await b.context.close();
}

// Quanto ha messo la Conferma decide solo QUANDO guardare il carrello (sotto
// 1,5 s, subito). Senza l'ora della risposta non si sa: la durata resta vuota,
// e vuota è la strada lenta — mai «tornata subito» perché manca un numero.
async function scenarioDurataConferma() {
  const scen = "durata-conferma";
  const mem = new Map();
  const tabStore = { get: (k, d) => (mem.has(k) ? mem.get(k) : d), set: (k, v) => { mem.set(k, v); return true; } };
  const annota = prendi("annotaDurataConferma", { tabStore });
  const t0 = performance.timeOrigin;
  const caso = (nav, ts) => { mem.set("print.v1", { ids: ["1"], ts }); annota(nav); return mem.get("print.v1").durata; };
  check(scen, caso({ responseStart: 2500 }, t0) === 2500, "con l'ora della risposta: quanto ci ha messo");
  check(scen, caso({ responseStart: 0 }, t0 - 100) === undefined && caso(null, t0 - 100) === undefined,
    `senza l'ora della risposta (o senza la voce della navigazione): nessuna durata, la strada lenta — mai «0,1 s» (got ${caso({ responseStart: 0 }, t0 - 100)})`);
}

// Il corpo di un PDF si ferma quando si ferma chi lo chiede: la scadenza delle
// etichette di un ordine (il prossimo ordine non parte con una lettura in
// volo), la scheda di stampa chiusa. Prima, arrivata la risposta, il corpo
// restava in volo quanto voleva.
async function scenarioPdfFermato() {
  const scen = "pdf-fermato";
  const O = "https://smarthealth.multimedica.it";
  class StopError extends Error {}
  // un PDF che comincia ad arrivare e non finisce mai (il corpo si ferma solo col segnale della richiesta)
  const fetch = (u, init) => Promise.resolve(new Response(new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode("%PDF-1.4\n")); init.signal.addEventListener("abort", () => c.error(init.signal.reason)); } }),
  { status: 200, headers: { "content-type": "application/pdf" } }));
  const fetchPdf = prendi("fetchPdf", { location: { href: `${O}/sa4pso/x`, origin: O }, StopError, cancelloMotore: async () => {}, TIMEOUT_MS: 20000, fetch, INFERMERIA: false, infPorta: () => {}, infRinvio: () => {} });   // (3.99.3: la porta della build Infermeria, spenta come nella build del medico)
  const ctl = new AbortController();
  const p = fetchPdf(`${O}/sa4pso/RcsStampaEtichetteLISHMIMU.do?RICHIESTA_ID=1`, { signal: ctl.signal });
  setTimeout(() => ctl.abort(), 100);
  const esito = await Promise.race([p.then(() => "arrivato", (e) => e.name), new Promise((r) => setTimeout(() => r("ancora in volo"), 2000))]);
  check(scen, esito === "AbortError", `fermato a metà corpo: la lettura si ferma subito, niente resta in volo (got ${esito})`);
}

async function scenarioPrintHardViewer(browser) {
  const scen = "print-hard-viewer";
  // Il visualizzatore che costruisce l'indirizzo del PDF dalla PROPRIA query
  // string. Girando dentro la cornice della replica leggeva la nostra e non
  // trovava niente: si finiva sul ripiego manuale, ed è il caso che il medico
  // ha visto al lavoro. Ora la replica gli dice dov'è — nessun indirizzo
  // inventato, il PDF se lo calcola sempre lui — e la cattura riesce.
  const mock = createMock({ seedConfirmed: true, hardViewer: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await stampaRichieste(page);
  await page.locator('#psassist-host [data-print="699999"]').first().click();
  await page.waitForSelector("#psassist-print iframe", { timeout: 20000 });
  const st = await page.evaluate(() => {
    const r = document.getElementById("psassist-print").shadowRoot;
    return { src: r.querySelector("iframe")?.getAttribute("src") || "",
             err: r.querySelector(".pwerr")?.textContent || "",
             testa: document.getElementById("psassist-print").dataset.doc || "" };
  });
  check(scen, st.src.startsWith("blob:") && !st.err,
    `il visualizzatore che legge il proprio indirizzo ora si lascia catturare (got ${st.src.slice(0, 22)}… ${st.err.slice(0, 40)})`);
  check(scen, /Etichette provette/.test(st.testa), `e sono le etichette (got ${st.testa.slice(0, 40)})`);
  check(scen, /PsoEpisodioClinicoAmbulatorio/.test(page.url()), "la pagina paziente NON è stata dirottata dal framebuster");
  // e nessun indirizzo è stato costruito: quelli che passano dal servlet sono
  // solo quelli che il visualizzatore stesso ha calcolato
  const inventati = mock.state.requests.filter((q) => q.url.includes("uploaddownloadservlet")
    && !q.url.includes("san_report_onthefly"));
  check(scen, inventati.length === 0, `nessun indirizzo ricomposto a mano (got ${inventati.length})`);
  await avanti(page);
  check(scen, /Lista esami/.test(await docStampa(page)), "la sequenza prosegue col foglio esami");
  await page.keyboard.press("Escape");   // Esc annulla la stampa
  await context.close();
}

async function scenarioPrintWrapper(browser) {
  const scen = "print-wrapper";
  const mock = createMock({ seedConfirmed: true, etichetteWrapper: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await stampaRichieste(page);
  await page.locator('#psassist-host [data-print="699999"]').first().click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
  await page.waitForTimeout(800);
  check(scen, hits(mock, "REPORT=RcsEtichetteLIS") === 1, "wrapper HTML seguito fino al PDF etichette");
  await avanti(page);
  await page.waitForTimeout(400);
  check(scen, hits(mock, "REPORT=RcsRichiesta&") === 1, "poi il PDF della lista");
  await page.keyboard.press("Escape");   // Esc annulla la stampa
  await context.close();
}

async function scenarioUiErgonomics(browser) {
  const scen = "ui-ergonomics";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });

  // sticky compact selection bar: grouped plain text + count
  await $panel(page, '.chip.preset:has-text("Epatico")').click();
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  const bar = await $panel(page, ".selbar").innerText();
  check(scen, /POC:/.test(bar) && /LAB CENTRALE:/.test(bar) && !/SELEZIONATI/.test(bar) && (await $panel(page, ".selbar .selitem").count()) === 6,
    `selbar compatta con gruppi e conteggio (got: ${bar.replace(/\s+/g, " ").slice(0, 80)})`);
  check(scen, (await $panel(page, ".selbar .chip").count()) === 0, "selbar è testo, non pill");

  // hover ✕ removes one exam
  await $panel(page, ".selbar .selitem").first().hover();
  await $panel(page, ".selbar .selx").first().click();
  check(scen, (await $panel(page, ".selbar .selitem").count()) === 5, "✕ al passaggio rimuove il singolo esame");

  // selecting must NOT bounce the scroll back to the top (le Richieste compatte
  // stanno in una finestra normale: la si abbassa perché ci sia da scorrere)
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.waitForTimeout(200);
  const posPrima = await page.evaluate(() => {
    const bd = document.getElementById("psassist-host").shadowRoot.querySelector(".bd");
    bd.scrollTop = 180;                    // the browser clamps to what fits
    return bd.scrollTop;
  });
  await $panel(page, '.opt[title*="GLUCOSIO"]').click();
  const st = await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.querySelector(".bd").scrollTop);
  check(scen, posPrima > 40 && Math.abs(st - posPrima) <= 2, `lo scroll resta dov'era dopo la selezione (${st} ≈ ${posPrima})`);
  await page.setViewportSize({ width: 1280, height: 900 });

  // drag the header → position saved and restored after reload
  const hd = $panel(page, "#draghd");
  const box = await hd.boundingBox();
  await page.mouse.move(box.x + 60, box.y + 15);
  await page.mouse.down();
  await page.mouse.move(box.x - 300, box.y + 200, { steps: 5 });
  await page.mouse.up();
  const pos1 = await page.evaluate(() => {
    const w = document.getElementById("psassist-host").shadowRoot.querySelector(".wrap");
    return { left: w.style.left, top: w.style.top };
  });
  check(scen, pos1.left !== "" && pos1.top !== "", `pannello trascinato (got ${pos1.left},${pos1.top})`);
  await page.reload();
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  const pos2 = await page.evaluate(() => {
    const w = document.getElementById("psassist-host").shadowRoot.querySelector(".wrap");
    return { left: w.style.left, top: w.style.top };
  });
  check(scen, pos2.left === pos1.left && pos2.top === pos1.top, `posizione ricordata dopo reload (got ${pos2.left},${pos2.top})`);
  // doppio clic sull'intestazione → di nuovo al centro, all'85%
  await $panel(page, "#draghd").dblclick();
  const pos3 = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot.querySelector(".wrap").getBoundingClientRect();
    return { l: Math.round(r.left), w: Math.round(r.width), vw: innerWidth };
  });
  check(scen, Math.abs(pos3.w - pos3.vw * 0.85) < 3 && Math.abs(pos3.l - pos3.vw * 0.075) < 3,
    `doppio clic: di nuovo al centro, all'85% (${pos3.l}px, largo ${pos3.w} su ${pos3.vw})`);

  // un bottone solo, «Conferma e stampa · N esami»; «solo carrello» è un link accanto
  check(scen, (await $panel(page, ".btnrow #go").count()) === 1 && (await $panel(page, ".btnrow #goconfirm").count()) === 1,
    "CTA su una sola riga");
  const cta = (await $panel(page, "#goconfirm").innerText()).trim();
  check(scen, cta === "Conferma per ROSSI M. · 2 richieste, 6 esami" && /\bprimary\b/.test(await $panel(page, "#goconfirm").getAttribute("class")),
    `un bottone primario, che dice per chi: «Conferma per ROSSI M. · N esami» (got: ${cta})`);
  check(scen, (await $panel(page, "#go").innerText()).trim() === "solo carrello" && /\blnk\b/.test(await $panel(page, "#go").getAttribute("class"))
    && (await $panel(page, ".commit .btn").count()) === 1,
    "«solo carrello» è un link scritto, non un secondo bottone");
  // una casella sola, «Quesito o esame…»: niente più «altri esami…» a parte
  check(scen, (await $panel(page, "#q").getAttribute("placeholder")) === "Quesito o esame…" && (await $panel(page, "#acq").count()) === 0,
    "una casella sola, «Quesito o esame…»");
  check(scen, (await $panel(page, ".idline").count()) === 0, "niente riga di spiegazione in fondo alle Richieste (il nome sta nella testata)");
  // «PCR»: Urgenze e laboratorio centrale avevano la stessa riga due volte
  await $panel(page, "#q").fill("PCR");
  await page.waitForSelector("#psassist-host #qdrop .acitem", { timeout: 5000 });   // (3.98.6: la tendina dopo la pausa)
  const righe = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".acitem")]
    .map((b) => ({ t: b.querySelector(".acnm").textContent.trim(), res: b.getAttribute("data-res") })));
  const pcr = righe.filter((x) => /^PROTEINA C REATTIVA \(1102\)$/.test(x.t));
  check(scen, pcr.length === 1 && pcr[0].res === RES.URGENZE,
    `«PCR»: una riga sola per la PROTEINA C REATTIVA, quella delle Urgenze (got ${JSON.stringify(pcr)})`);
  check(scen, new Set(righe.map((x) => `${x.t}|${x.res === RES.URGENZE || x.res === RES.CENTRAL ? "lab" : x.res}`)).size === righe.length,
    `e nessun'altra riga doppia (got ${righe.map((x) => x.t).join(" · ")})`);
  await $panel(page, "#q").press("Escape");

  // (gli epatici stanno dentro «Epatico ▸», qui già aperto: il pacchetto ne ha scelto uno)
  // no PANNELLO chips anymore; no PCR / old tropo singles; new tropo present
  const optTxt = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".opt")].map((c) => c.textContent).join("|"));
  const preTxt = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".chip.preset")].map((c) => c.textContent).join("|"));
  check(scen, !/PANNELLO|P1 - |P2 - /.test(optTxt + preTxt), "chips PANNELLO rimossi");
  check(scen, /EMOCROMO POC/.test(optTxt) && !/EMOCROMOCITOMETRICO/.test(optTxt), "emocromo rinominato in EMOCROMO POC");
  check(scen, /\bPCR\b/.test(optTxt) && /LIPASI/.test(optTxt) && /TROPONINA US/.test(optTxt) && !/TROPONINA I POC/.test(optTxt),
    "singoli aggiornati: PCR e lipasi presenti, tropo ultrasensibile al posto della vecchia");
  check(scen, /\bGPT\b/.test(optTxt) && /\bGOT\b/.test(optTxt) && /GAMMA GT/.test(optTxt) && /BILIRUBINA/.test(optTxt),
    "gli epatici si ordinano anche uno per uno, non solo col profilo");
  check(scen, /Coag POC/.test(preTxt) && /Coag/.test(preTxt), "profili rapidi: Coag POC e Coag");
  // tre colonne, POC · Lab · RX; ogni profilo in testa alla colonna del suo laboratorio
  const dove = () => page.evaluate(() => {
    const root = document.getElementById("psassist-host").shadowRoot;
    const colDi = (el) => el?.closest(".rcol")?.querySelector(".rch")?.textContent.trim() || null;
    const cols = [...root.querySelectorAll(".rcols .rcol")];
    return {
      hdr: cols.map((c) => c.querySelector(".rch").textContent.trim()),
      affiancate: cols.length === 3 && new Set(cols.map((c) => Math.round(c.getBoundingClientRect().top))).size === 1,
      profili: Object.fromEntries([...root.querySelectorAll(".rcol .rprofs .chip.preset")].map((c) => [(c.querySelector(".pnm") || c).textContent.trim(), colDi(c)])),   // (il nome: una pill a metà dice anche «2/3»)
      profiliPrima: cols.every((c) => !c.querySelector(".rprofs") || c.querySelector(".rch").nextElementSibling === c.querySelector(".rprofs")),
      qrx: colDi(root.querySelector("#qrx")),
      caselle: root.querySelectorAll(".opt .box").length,
    };
  });
  const d1 = await dove();
  check(scen, d1.hdr.join("|") === "POC|Lab|RX" && d1.affiancate, `tre colonne affiancate: POC, Lab, RX (got ${d1.hdr.join("|")})`);
  check(scen, d1.profili["Epatico"] === "Lab" && d1.profili["Coag"] === "Lab" && d1.profili["Coag POC"] === "POC" && d1.profiliPrima,
    `i profili sono la prima riga della loro colonna: Epatico e Coag in Lab, Coag POC in POC (got ${JSON.stringify(d1.profili)})`);
  check(scen, d1.caselle === 0, "parole da accendere, niente caselle da spuntare");
  check(scen, d1.qrx === null, "il quesito RX non c'è finché non si sceglie un RX");
  await $panel(page, '.opt[title*="RX TORACE ("]').first().click();
  check(scen, (await dove()).qrx === "RX", "scelto un RX, il suo quesito compare nella colonna RX");
  await $panel(page, '.opt[title*="RX TORACE ("]').first().click();
  const optBox = await $panel(page, ".opt").first().boundingBox();
  check(scen, optBox.height <= 26, `righe esame strette, ~24 px (${Math.round(optBox.height)}px)`);
  // scelta = piena del colore dei comandi
  const pieno = await $panel(page, ".opt.on").first().evaluate((b) => getComputedStyle(b).backgroundColor);
  check(scen, pieno === "rgb(11, 92, 173)", `scelta: riga piena del colore dei comandi (got ${pieno})`);
  await context.close();
}

async function scenarioContinuity(browser) {
  const scen = "continuity";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });

  // build up state, then reload: the EHR refreshes pages all the time and
  // the panel must come back exactly as it was
  await $panel(page, "#q").fill("dolore toracico irradiato");
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await page.reload();
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  check(scen, (await $panel(page, "#q").inputValue()) === "dolore toracico irradiato", "quesito ripristinato dopo il refresh");
  check(scen, (await $panel(page, ".selbar .selitem").count()) === 2, "selezione ripristinata dopo il refresh");

  // run WITHOUT auto-confirm → land with the receipt → the panel's own
  // CONFERMA button presses the native one → wizard on the patient page
  await $panel(page, "#go").click();
  await atterraCarrello(page);
  await apriStriscia(page);
  await page.waitForSelector("#psassist-host #confirmnow", { timeout: 5000 });
  check(scen, (await page.locator("#psassist-host .selbar").count()) === 0, "dopo l'ordine la selezione riparte pulita");
  // la ricevuta: il carrello e un bottone solo; la griglia sta dietro «+ aggiungi»
  check(scen, (await $panel(page, "#confirmnow").innerText()).trim() === "Conferma per ROSSI M." && /\bprimary\b/.test(await $panel(page, "#confirmnow").getAttribute("class"))
    && (await $panel(page, ".btn").count()) === 1 && (await $panel(page, "#goconfirm, #go").count()) === 0,
    "la ricevuta ha un bottone solo: «Conferma per ROSSI M.»");
  check(scen, (await $panel(page, ".rcols").count()) === 0 && (await $panel(page, ".chip.cart").count()) >= 1 && (await $panel(page, "#aggiungi").count()) === 1,
    "solo il carrello: la griglia degli esami sta dietro «+ aggiungi»");
  check(scen, /Quesito: il tuo/.test(await $panel(page, ".banner.ok").innerText()), "e la ricevuta dice quale quesito è partito");
  await $panel(page, "#aggiungi").click();
  check(scen, (await $panel(page, ".rcols").count()) === 1 && (await $panel(page, "#confirmnow").count()) === 1,
    "«+ aggiungi» apre la griglia, e finché non scegli niente il bottone resta la Conferma");
  await $panel(page, '.opt[title*="GLUCOSIO"]').click();
  check(scen, (await $panel(page, "#confirmnow").count()) === 0 && (await $panel(page, "#goconfirm").innerText()).trim() === "Conferma per ROSSI M. · 1 esame",
    "scelto un esame, il bottone è quello che lo aggiunge: sempre uno solo");
  await $panel(page, '.opt[title*="GLUCOSIO"]').click();
  await $panel(page, "#confirmnow").click();
  await page.waitForSelector('a[title="Richieste Laboratorio"]', { timeout: 20000 });
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 10000 });
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.richieste[rid].confirmed === true, "CONFERMA dal pannello = click nativo, richiesta confermata");
  check(scen, /Etichette provette/.test(await docStampa(page)), "e la stampa parte da sola");
  await context.close();
}

async function scenarioReferti(browser) {
  const scen = "referti";
  const mock = conConsulenza(createMock({}));
  // Chromium headless non ha il visore PDF: un PDF aperto in una scheda
  // diventa un download e la scheda resta su about:blank (così falliva da
  // sempre). Qui si prova che la scheda vada all'indirizzo del server e che il
  // riclick la ritrovi, non il visore di Chrome: il referto arriva come pagina.
  const h = mock.handle;
  mock.handle = (req) => {
    const out = h(req);
    return /Sa4ViewerExtRedirect\.do\?.*REFERTO_ID=bbbb2222/.test(req.url) && /pdf/.test(out.headers["content-type"] || "")
      ? { status: 200, headers: { "content-type": "text/html" }, body: Buffer.from("<!doctype html><title>referto</title>il PDF") }
      : out;
  };
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForSelector("#psassist-host [data-esito]", { state: "attached" });   // (il primo è nella lista del Lab, chiusa)

  const refs = page.locator('#psassist-host .sec:not(.reflab):not(.wulab) [data-esito][data-kind="referto"]');
  // In elenco i referti che non sono di laboratorio; il link-archivio senza
  // REFERTO_ID è ignorato come prima. Quelli di laboratorio, qui — niente
  // tabella dei valori, niente portale — non spariscono: stanno raccolti,
  // chiusi, sotto «Laboratorio (N)».
  const rows = await refs.allInnerTexts();
  check(scen, rows.length === 2, `in elenco i referti che non sono di laboratorio (got ${rows.length}: ${rows.map((t) => t.replace(/\s+/g, " ").slice(0, 24)).join(" · ")})`);
  check(scen, !rows.some((t) => /EMOCROMOCITOMETRICO/.test(t)), "il referto LIS vero non è fra loro");
  const gruppo = page.locator("#psassist-host #reflab");
  check(scen, (await gruppo.count()) === 1 && (await gruppo.getAttribute("open")) === null
    && /Laboratorio \(1\)/i.test(await gruppo.locator("summary").innerText())
    && /EMOCROMOCITOMETRICO/.test(await gruppo.locator("[data-esito]").evaluate((e) => e.textContent)),   // chiuso: innerText è vuoto
    "senza tabella dei valori il referto di laboratorio resta, chiuso sotto «Laboratorio (1)»");
  // ognuno nella sua sezione: la TC in Imaging, la consulenza in «Altri documenti»
  check(scen, /imaging \(1\)/i.test(await $panel(page, ".wuimg .lbl").innerText())
    && /altri documenti \(1\)/i.test(await $panel(page, ".wualtri .lbl").innerText()), "ogni sezione conta i suoi");
  const consulenza = () => page.locator('#psassist-host .wualtri [data-esito][data-kind="referto"]').first();
  check(scen, /TC ENCEFALO/.test(rows[0]) && /22\/08 07:45/.test(rows[1]) && /EMOGASANALISI/.test(rows[1]),
    `la TC in Imaging, la consulenza negli altri documenti (got: ${rows.map((t) => t.replace(/\s+/g, " ").slice(0, 30)).join(" · ")})`);
  check(scen, await refs.nth(1).evaluate((b) => !b.querySelector(".rgo") && !!b.parentElement.querySelector(".wupdf svg")),
    "il documento senza testo non si apre come un testo (niente ▸): si apre in una scheda, e lo dice il suo «↗ PDF»");
  check(scen, (await page.locator("#psassist-host .rdot.open").count()) === 0, "nessuno ancora aperto");

  const [popup] = await Promise.all([
    page.waitForEvent("popup", { timeout: 8000 }),
    consulenza().click(),
  ]);
  // the tab is opened blank and then navigated, so wait for the real URL
  await popup.waitForURL(/Sa4ViewerExtRedirect/, { timeout: 8000 }).catch(() => {});
  check(scen, popup.url().includes("Sa4ViewerExtRedirect") && popup.url().includes("bbbb2222"),
    `apre il referto dal server (got …${popup.url().slice(-28)})`);
  await page.waitForTimeout(200);
  check(scen, (await page.locator("#psassist-host .rdot.open").count()) === 1, "segnato come aperto");

  await page.reload();
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForSelector("#psassist-host [data-esito]", { state: "attached" });
  check(scen, (await page.locator("#psassist-host .rdot.open").count()) === 1, "lo stato resiste al refresh");

  const before = context.pages().length, reqBefore = hits(mock, "bbbb2222");
  await consulenza().click();
  await page.waitForTimeout(700);
  check(scen, context.pages().length === before && hits(mock, "bbbb2222") === reqBefore,
    "riclick torna alla scheda già aperta, senza ricaricare");

  // il «↺» degli Esiti non c'è più: un solo comando dimentica, ⋯ → «Dimentica i dati…» (due tocchi)
  check(scen, (await $panel(page, "#refreset").count()) === 0, "nella riga in cima degli Esiti niente «↺», che sembrava un «rileggi»");
  await $panel(page, "#menubtn").click();
  await $panel(page, "#resetpaz").click();
  await $panel(page, "#resetpaz").click();
  await page.waitForTimeout(400);
  check(scen, (await page.locator("#psassist-host .rdot.open").count()) === 0, "«Dimentica i dati…» azzera anche lo stato dei referti aperti");
  await context.close();
}

async function scenarioSoloLabEsiti(browser) {
  const scen = "esiti-senza-lab";
  // Un paziente che ha SOLO referti di laboratorio, come col bookmarklet:
  // niente estensione, niente portale, nessuna tabella dei valori. Quei
  // referti sono l'unico posto dove si vedono i risultati finali: restano,
  // chiusi sotto «Laboratorio (N)». Mai «Nessun esito» con un referto in pagina.
  const mock = conPagina(createMock({}), (html) =>
    html.replace(/<tr><td class="AFCDataTD" title="[^"]*TC ENCEFALO[\s\S]*?<\/tr>/, ""));
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForSelector("#psassist-host #reflab", { timeout: 10000 }).catch(() => {});
  const gruppo = page.locator("#psassist-host #reflab");
  check(scen, (await gruppo.count()) === 1 && /Laboratorio \(2\)/i.test(await gruppo.locator("summary").innerText().catch(() => "")),
    "solo referti di laboratorio e nessuna tabella: «Laboratorio (2)»");
  check(scen, (await gruppo.getAttribute("open").catch(() => "x")) === null, "chiuso: un tocco lo apre");
  check(scen, !/Nessun esito/.test(await $panel(page, ".bd").innerText()), "mai «Nessun esito» con un referto in pagina");
  check(scen, (await gruppo.locator('[data-esito][data-kind="referto"]').count()) === 2, "dentro, i due referti del laboratorio");
  check(scen, (await $panel(page, '[data-seg="esiti"]').innerText()).trim() === "Esiti",
    "e la scheda Esiti non porta nessun numero");
  await gruppo.locator("summary").click();
  check(scen, (await gruppo.getAttribute("open")) !== null && await gruppo.locator("[data-esito]").first().isVisible(), "aperto, si vedono");
  await context.close();
}

async function scenarioQuesitoRx(browser) {
  const scen = "quesito-rx";
  // la radiologia ha il suo quesito: il laboratorio prende quello sopra
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, '.opt[title*="TROPONINA"]').click();   // POC
  await $panel(page, '.opt[title*="RX TORACE ("]').first().click(); // RX
  await page.waitForSelector("#psassist-host #qrx", { state: "attached" });   // (compare solo con un RX scelto)
  // solo il quesito RX: la radiologia partirebbe, il laboratorio no
  await $panel(page, "#qrx").fill("sospetto PNX");
  check(scen, await $panel(page, "#go").isDisabled(), "senza il quesito del lab non parte");
  await $panel(page, "#q").fill("dolore toracico");
  check(scen, !(await $panel(page, "#go").isDisabled()), "con tutti e due parte");
  await $panel(page, "#go").click();
  for (let i = 0; i < 150; i++) {
    const r = Object.values(mock.state.richieste);
    if (r.length === 2 && r.some((x) => x.cart.has("324")) && r.some((x) => x.cart.has("35"))) break;
    await page.waitForTimeout(200);
  }
  const rich = Object.values(mock.state.richieste);
  const lab = rich.find((r) => r.cart.has("324"));
  const rx = rich.find((r) => r.cart.has("35"));
  check(scen, lab && lab.quesito === "dolore toracico", `laboratorio col suo quesito (got ${lab && JSON.stringify(lab.quesito)})`);
  check(scen, rx && rx.quesito === "sospetto PNX", `radiologia col quesito RX (got ${rx && JSON.stringify(rx.quesito)})`);
  await context.close();
}

async function scenarioQuesitoPacchetti(browser) {
  const scen = "pacchetti";
  // quesito = pacchetto di esami: il chip scrive il quesito E spunta gli esami
  const P = (c) => `${RES.POC}:${c}`, U = (c) => `${RES.URGENZE}:${c}`;
  // (con l'RX torace 1 proiezione: una seconda richiesta, di radiologia)
  const TORACICO = [P(320), P(325), P(176), P(220), P(134), P(324), `${RES.RX}:36`].sort();
  const DISPNEA = [P(320), P(326), P(176), P(220), P(134), P(101), P(324), U(297)].sort();
  const ADDOME = [P(320), P(325), P(176), U(16), U(228), U(53), U(167), U(34), U(181), U(54)].sort();
  // le versioni NEW degli emogas esistono anche sul server (senza, il motore ordina le vecchie)
  const mock = createMock({ nuoveVersioni: { 3: "325", 166: "326" } });
  const { context, page } = await newPage(browser, mock);
  // l'elenco dei quesiti salvato dal medico NON ha i tre pacchetti
  await context.addInitScript(() => {
    try {
      if (!localStorage.getItem("psassist:quesiti")) {
        localStorage.setItem("psassist:quesiti", JSON.stringify(["Febbre", "Trauma", "Cefalea", "Sincope"]));
        localStorage.setItem("psassist:quesiti.ts", String(Date.now()));
      }
    } catch { /* niente */ }
  });
  await page.goto(mock.patientUrl);
  await richieste(page);

  const selezione = () => page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot
    .querySelectorAll("[data-unsel]")].map((b) => b.getAttribute("data-unsel")).sort());
  const chip = (q) => $panel(page, `.chip.q[data-q="${q}"]`);
  const acceso = async (q) => (await chip(q).getAttribute("aria-pressed")) === "true" && /\bon\b/.test(await chip(q).getAttribute("class"));
  const quesito = () => $panel(page, "#q").inputValue();
  const uguali = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const mostra = (a) => a.map((k) => k.replace(RES.POC + ":", "P").replace(RES.URGENZE + ":", "U")).join(",");

  // ---- i tre pacchetti sono sempre in testa, anche se la lista salvata non li ha
  const chips = (await $panel(page, ".qchips .chip.q").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  check(scen, uguali(chips.slice(0, 3), ["Dolore toracico · 7", "Dispnea · 8", "Dolore addominale · 10"]),
    `i tre pacchetti sono i primi chip, e dicono quanti esami portano (got ${chips.join(" | ")})`);
  check(scen, uguali(chips.slice(3), ["Febbre", "Trauma", "Cefalea"]),
    "e dopo vengono i quesiti salvati dal medico");
  check(scen, (await selezione()).length === 0 && !(await acceso("Dolore toracico")), "all'inizio niente è scelto");

  // ---- Dolore toracico: base, PT PTT POC, troponina
  await chip("Dolore toracico").click();
  let sel = await selezione();
  check(scen, uguali(sel, TORACICO), `«Dolore toracico» sceglie esattamente i suoi esami (got ${mostra(sel)})`);
  check(scen, (await quesito()) === "Dolore toracico", `e scrive il quesito (got ${JSON.stringify(await quesito())})`);
  check(scen, await acceso("Dolore toracico") && !(await acceso("Dispnea")) && !(await acceso("Dolore addominale")),
    "il chip scelto è acceso, gli altri no");
  check(scen, (await $panel(page, "#goconfirm").innerText()).trim() === "Conferma per ROSSI M. · 2 richieste, 7 esami" && !(await $panel(page, "#goconfirm").isDisabled()),
    "e il bottone è pronto, con il quesito già scritto: «Conferma per ROSSI M. · 2 richieste, 7 esami» (laboratorio e RX)");
  // la coagulazione del pacchetto si vede anche nella griglia degli esami singoli
  const coag = (c) => $panel(page, `.opt[data-res="${RES.POC}"][data-code="${c}"]`);
  check(scen, (await coag(220).count()) === 1 && (await coag(134).count()) === 1
    && /\bon\b/.test(await coag(220).getAttribute("class")) && /\bon\b/.test(await coag(134).getAttribute("class")),
    "PT POC e PTT POC stanno nella griglia degli esami singoli, accesi dal pacchetto");

  // ---- un esame scelto a mano resta quando si cambia pacchetto
  await $panel(page, `.opt[data-res="${RES.POC}"][data-code="30"]`).click();     // glucosio POC
  await $panel(page, `.opt[data-res="${RES.URGENZE}"][data-code="293"]`).click(); // PCR
  await chip("Dispnea").click();
  sel = await selezione();
  check(scen, uguali(sel, [...DISPNEA, P(30), U(293)].sort()),
    `cambiando pacchetto: quelli del vecchio se ne vanno, quelli scelti a mano restano (got ${mostra(sel)})`);
  check(scen, sel.includes(P(326)) && !sel.includes(P(325)),
    "«Dispnea» ha l'EGA arteriosa e NON la venosa");
  check(scen, (await quesito()) === "Dispnea" && await acceso("Dispnea") && !(await acceso("Dolore toracico")),
    "il quesito e il chip acceso seguono il pacchetto");

  // ---- il pacchetto attivo e gli esami che ha messo sopravvivono al cambio pagina
  await page.reload();
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await richieste(page);
  check(scen, uguali(await selezione(), [...DISPNEA, P(30), U(293)].sort()) && await acceso("Dispnea"),
    "dopo il ricaricamento la scelta e il chip acceso sono rimasti");

  await chip("Dolore addominale").click();
  sel = await selezione();
  check(scen, uguali(sel, [...ADDOME, P(30), U(293)].sort()),
    `anche dopo il ricaricamento il cambio toglie solo il suo (got ${mostra(sel)})`);
  check(scen, sel.includes(U(181)) && sel.includes(U(54)) && !sel.includes(P(220)),
    "«PT PTT Fantoli» è il laboratorio non-POC (Urgenze), non il POC");

  // ---- toccarlo di nuovo toglie quesito e pacchetto, non gli esami a mano
  await chip("Dolore addominale").click();
  sel = await selezione();
  check(scen, uguali(sel, [P(30), U(293)].sort()), `di nuovo: via il pacchetto, restano i due scelti a mano (got ${mostra(sel)})`);
  check(scen, (await quesito()) === "" && !(await acceso("Dolore addominale")), "e il quesito è vuoto, il chip spento");

  // ---- un esame che il pacchetto trova già scelto a mano non se ne va con lui
  await $panel(page, `.opt[data-res="${RES.POC}"][data-code="325"]`).click();   // EGA venosa a mano
  await chip("Dolore toracico").click();
  check(scen, uguali(await selezione(), [...TORACICO, P(30), U(293)].sort()), "il pacchetto aggiunge solo quello che manca");
  await chip("Dolore toracico").click();
  sel = await selezione();
  check(scen, uguali(sel, [P(30), P(325), U(293)].sort()),
    `togliendolo resta anche l'EGA venosa scelta a mano prima (got ${mostra(sel)})`);

  // ---- un esame del pacchetto tolto a mano non torna da solo
  const togli = (k) => page.evaluate((x) => document.getElementById("psassist-host").shadowRoot.querySelector(`[data-unsel="${x}"]`).click(), k);
  await chip("Dispnea").click();
  await togli(U(297));
  sel = await selezione();
  check(scen, !sel.includes(U(297)), "un esame del pacchetto si può togliere a mano");
  await chip("Dolore addominale").click();
  sel = await selezione();
  check(scen, !sel.includes(U(297)) && !sel.includes(P(326)) && sel.includes(U(34)),
    "e al cambio non resta niente del pacchetto vecchio");

  // ---- un quesito normale scrive solo il quesito: il pacchetto lo lascia andare
  await chip("Febbre").click();
  check(scen, (await quesito()) === "Febbre" && !(await acceso("Dolore addominale")),
    "un chip normale scrive il quesito e spegne il pacchetto");
  sel = await selezione();
  check(scen, sel.includes(U(34)) && sel.includes(P(30)), "gli esami restano, ora sono del medico");
  await chip("Dispnea").click();
  await chip("Dispnea").click();
  sel = await selezione();
  check(scen, sel.includes(U(34)) && sel.includes(P(30)) && !sel.includes(P(326)),
    "e un pacchetto che arriva dopo, poi tolto, non li porta via");

  // ---- partire: il pacchetto è un ordine vero, col suo quesito
  for (const k of await selezione()) await togli(k);
  check(scen, (await selezione()).length === 0, "pulito per l'ordine vero");
  await chip("Dispnea").click();
  await coag(134).click();
  check(scen, !(await selezione()).includes(P(134)), "il PTT POC del pacchetto si toglie dalla griglia");
  await coag(134).click();
  check(scen, (await selezione()).includes(P(134)), "e si rimette");
  await $panel(page, "#go").click();
  // (POC e Urgenze: due richieste, una per erogatore, tutte e due col quesito del pacchetto)
  const tutti = () => Object.values(mock.state.richieste).reduce((n, r) => n + r.cart.size, 0);
  for (let i = 0; i < 200 && tutti() < 8; i++) await page.waitForTimeout(200);
  const rr = Object.values(mock.state.richieste);
  const cart = rr.flatMap((r) => [...r.cart.keys()]).sort();
  check(scen, rr.length === 2 && rr.every((r) => r.quesito === "Dispnea"), `le richieste partono col quesito del pacchetto (got ${rr.map((r) => JSON.stringify(r.quesito)).join(", ")})`);
  check(scen, uguali(cart, ["101", "134", "176", "220", "297", "320", "324", "326"].sort())
    && rr.some((r) => uguali([...r.cart.keys()], ["297"])),
    `in carrello i suoi otto esami, con l'EGA arteriosa e non la venosa — l'NT-proBNP (Urgenze) nella sua richiesta (got ${rr.map((r) => [...r.cart.keys()].join(",")).join(" · ")})`);
  await context.close();
}

async function scenarioPacchettiCatalogo(browser) {
  const scen = "pacchetti-catalogo";
  // un catalogo a cui mancano D-dimero POC (101) e NT-proBNP (297): quelli si
  // saltano e si dicono, il resto del pacchetto si sceglie lo stesso
  const mock = createMock({});
  const { context, page, inject } = await newPage(browser, mock);
  let src = readFileSync(CONTENT, "utf8");
  const m = /const EMBEDDED_CATALOG = (\{.*\});\n/.exec(src);
  const cat = JSON.parse(m[1]);
  delete cat[RES.POC].items["101"];
  delete cat[RES.URGENZE].items["297"];
  src = src.replace(m[0], () => `const EMBEDDED_CATALOG = ${JSON.stringify(cat)};\n`);
  page.removeListener("load", inject);
  page.on("load", async () => { try { await page.addScriptTag({ content: src }); } catch { /* navigation race */ } });
  await page.goto(mock.patientUrl);
  await richieste(page);

  const selezione = () => page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot
    .querySelectorAll("[data-unsel]")].map((b) => b.getAttribute("data-unsel")).sort());
  const conto = (await $panel(page, '.chip.q[data-q="Dispnea"]').innerText()).replace(/\s+/g, " ").trim();
  check(scen, conto === "Dispnea · 6", `il chip conta solo gli esami che ci sono (got ${conto})`);
  await $panel(page, '.chip.q[data-q="Dispnea"]').click();
  const sel = await selezione();
  const atteso = ["320", "326", "176", "220", "134", "324"].map((c) => `${RES.POC}:${c}`).sort();
  check(scen, JSON.stringify(sel) === JSON.stringify(atteso), `si sceglie quello che c'è, senza inventare il resto (got ${sel.length} esami: ${sel.map((k) => k.split(":")[1]).join(",")})`);
  const avviso = (await $panel(page, ".banner.warn").first().innerText().catch(() => "")).replace(/\s+/g, " ");
  check(scen, /Dispnea/.test(avviso) && /D-DIMERO POC/.test(avviso) && /NT PRO-BNP/.test(avviso),
    `il pannello dice cosa non ha aggiunto (got: ${avviso.slice(0, 110) || "niente"})`);
  await registro(page);
  const reg = await $panel(page, ".log").innerText();
  check(scen, (reg.match(/non ho aggiunto/g) || []).length === 1, "e lo scrive una volta sola nel Registro");
  await context.close();
}

// Un quesito normale impara il suo pacchetto: confermato un ordine col
// quesito di un chip (non scritto a mano), al tocco dopo quel chip spunta gli
// stessi esami e lo dice col conto («Febbre · 3»), come un pacchetto; toccato
// di nuovo li toglie; il prossimo ordine confermato li sostituisce. I tre
// pacchetti restano com'erano. In memoria solo codici, sotto il nome del chip.
async function scenarioPacchettiImparati(browser) {
  const scen = "pacchetti-imparati";
  const P = (c) => `${RES.POC}:${c}`;
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock, { dsf: process.env.PSA_SIDE ? 2 : 1 });
  await context.addInitScript(() => {
    try {
      if (!localStorage.getItem("psassist:quesiti")) {
        localStorage.setItem("psassist:quesiti", JSON.stringify(["Febbre", "Trauma", "Cefalea", "Sincope"]));
        localStorage.setItem("psassist:quesiti.ts", String(Date.now()));
      }
    } catch { /* niente */ }
  });
  const chip = (q) => $panel(page, `.chip.q[data-q="${q}"]`);
  const testo = async (q) => (await chip(q).innerText()).replace(/\s+/g, " ").trim();
  const pk = async (q) => /\bpk\b/.test(await chip(q).getAttribute("class"));
  const acceso = async (q) => (await chip(q).getAttribute("aria-pressed")) === "true";
  const selezione = () => page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot
    .querySelectorAll("[data-unsel]")].map((b) => b.getAttribute("data-unsel")).sort());
  const opt = (c) => $panel(page, `.opt[data-res="${RES.POC}"][data-code="${c}"]`);
  const uguali = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const pacchetti = async () => (await $panel(page, ".qchips .chip.q.pk").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()).slice(0, 3);
  const memoria = () => page.evaluate(() => JSON.parse(localStorage.getItem("psassist:pacchettiImparati.v1") || "{}"));
  const ordina = async () => {
    const prima = Object.keys(mock.state.richieste).length;
    await $panel(page, "#goconfirm").click();
    await page.waitForSelector("#psassist-print", { state: "attached", timeout: 90000 });
    return Object.values(mock.state.richieste).slice(prima);
  };
  await page.goto(mock.patientUrl);
  await richieste(page);
  const tre = await pacchetti();
  check(scen, (await testo("Febbre")) === "Febbre" && !(await pk("Febbre")), `all'inizio «Febbre» è un quesito normale, senza conto (got ${await testo("Febbre")})`);

  // ---- l'ordine: il chip Febbre, tre esami POC scelti a mano, Conferma
  await chip("Febbre").click();
  for (const c of ["320", "176", "30"]) await opt(c).click();
  let rr = await ordina();
  check(scen, rr.length === 1 && rr[0].confirmed && rr[0].quesito === "Febbre", `confermato, col quesito del chip (got ${rr.map((r) => JSON.stringify(r.quesito)).join(", ")})`);
  let mem = await memoria();
  check(scen, uguali(Object.keys(mem), ["febbre"]) && uguali((mem.febbre || []).map(([r, c]) => `${r}:${c}`).sort(), [P(176), P(30), P(320)].sort())
    && !/ROSSI|MARIO|999001/.test(JSON.stringify(mem)),
    `in memoria solo i tre codici, sotto il nome del chip — niente del paziente (got ${JSON.stringify(mem)})`);

  // ---- la volta dopo: il chip è un pacchetto
  await page.goto(mock.patientUrl);
  await richieste(page);
  check(scen, (await selezione()).length === 0, "una pagina nuova: niente è scelto");
  check(scen, (await testo("Febbre")) === "Febbre · 3" && (await pk("Febbre")) && !(await acceso("Febbre")),
    `il chip dice quanti esami porta, come un pacchetto: «Febbre · 3» (got ${await testo("Febbre")})`);
  await shotSide(page, "uxC2-chip-imparato");
  await chip("Febbre").click();
  check(scen, uguali(await selezione(), [P(176), P(30), P(320)].sort()) && (await $panel(page, "#q").inputValue()) === "Febbre" && (await acceso("Febbre")),
    `un tocco scrive il quesito e spunta gli stessi tre esami; il chip è acceso (got ${(await selezione()).join(",")})`);
  check(scen, Object.keys(mock.state.richieste).length === 1 && (await $panel(page, "#goconfirm").innerText()).trim() === "Conferma per ROSSI M. · 3 esami",
    "niente parte senza Conferma: «Conferma per ROSSI M. · 3 esami»");
  await shotSide(page, "uxC2-chip-imparato-acceso");
  await chip("Febbre").click();
  check(scen, (await selezione()).length === 0 && (await $panel(page, "#q").inputValue()) === "" && !(await acceso("Febbre")),
    "toccato di nuovo, via il quesito e i suoi esami");
  check(scen, uguali(await pacchetti(), tre) && uguali(tre, ["Dolore toracico · 7", "Dispnea · 8", "Dolore addominale · 10"]),
    `i tre pacchetti restano com'erano (got ${(await pacchetti()).join(" | ")})`);

  // ---- il prossimo ordine confermato con quel chip lo sostituisce
  await chip("Febbre").click();
  await opt("30").click();    // via il glucosio
  await opt("324").click();   // la troponina
  rr = await ordina();
  check(scen, rr.length === 1 && rr[0].quesito === "Febbre" && uguali([...rr[0].cart.keys()].sort(), ["176", "320", "324"]), "il secondo ordine: creatinina, emocromo, troponina");
  mem = await memoria();
  check(scen, uguali(Object.keys(mem), ["febbre"]) && uguali((mem.febbre || []).map(([r, c]) => `${r}:${c}`).sort(), [P(176), P(320), P(324)].sort()),
    `e il chip ora porta quelli (got ${JSON.stringify(mem)})`);

  // ---- un esame che il catalogo non ha più: non si conta, non si sceglie, non si dice
  await page.evaluate((poc) => {
    const m = JSON.parse(localStorage.getItem("psassist:pacchettiImparati.v1") || "{}");
    m.febbre = [...(m.febbre || []), [poc, "999999"]];
    localStorage.setItem("psassist:pacchettiImparati.v1", JSON.stringify(m));
  }, RES.POC);
  await page.goto(mock.patientUrl);
  await richieste(page);
  check(scen, (await testo("Febbre")) === "Febbre · 3", `un esame fuori catalogo non conta (got ${await testo("Febbre")})`);
  await chip("Febbre").click();
  check(scen, uguali(await selezione(), [P(176), P(320), P(324)].sort()) && !(await $panel(page, ".banner.warn").count()),
    "e si salta senza avvisi: spunta gli altri tre");

  // ---- un quesito scritto dal medico è testo clinico: il suo pacchetto se ne va coi quesiti; Febbre resta
  await page.evaluate((poc) => {
    const m = JSON.parse(localStorage.getItem("psassist:pacchettiImparati.v1") || "{}");
    m["dolore lombare"] = [[poc, "320"]];
    localStorage.setItem("psassist:pacchettiImparati.v1", JSON.stringify(m));
    localStorage.setItem("psassist:quesiti", JSON.stringify(["Dolore lombare", "Febbre", "Trauma"]));
  }, RES.POC);
  await $panel(page, "#menubtn").click();
  await $panel(page, "#resetpaz").click();
  await $panel(page, "#resetpaz").click();
  await page.waitForTimeout(300);
  mem = await memoria();
  check(scen, uguali(Object.keys(mem), ["febbre"]),
    `«Dimentica i dati…»: via il pacchetto di un quesito scritto a mano, resta quello di Febbre (got ${Object.keys(mem).join(", ")})`);
  await context.close();
}

// ⋯ → Consegne: una riga per paziente, nell'ordine del tabellone — posto,
// COGNOME N. ed età, da quanto è in PS, quello che aspetta, le cose da fare —;
// «⧉ Copia» le stesse righe in testo, «Stampa» solo al tocco, in una cornice.
// Niente di nuovo letto o salvato.
async function scenarioConsegne(browser) {
  const scen = "consegne";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock, { finestra: "centro", dsf: process.env.PSA_SIDE ? 2 : 1 });
  await context.addInitScript(() => {
    window.__copiato = [];
    try { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { window.__copiato.push(String(t)); } } }); } catch { /* niente */ }
  });
  await page.goto(mock.worklistUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  const ora = await page.evaluate(() => {
    const ora = Date.now(), m = 60e3;
    localStorage.setItem("psassist:patients.v1", JSON.stringify([
      { ep: "999001", name: "ROSSI MARIO", url: "", ts: ora - 5 * m, pk: "cf:RSSMRA60A01F205Z", triage: "arancione", eta: 68, arrivo: ora - 220 * m },
      { ep: "999002", name: "BIANCHI ANNA MARIA", url: "", ts: ora - 10 * m, pk: "", triage: "verde", eta: 82, arrivo: ora - 95 * m },
      { ep: "999003", name: "VERDI LUCA", url: "", ts: ora - 15 * m, pk: "", triage: "verde", eta: 45, arrivo: ora - 30 * m },
    ]));
    const r = (k, min, fatto, esami) => ({ k, rid: k, ts: ora - min * m, fatto, quando: 0, esami });
    localStorage.setItem("psassist:stato.v1", JSON.stringify({
      999001: { righe: [r("a", 50, "", [["lab", "TROPONINA"], ["lab", "EMOCROMO"]]), r("b", 100, "", [["img", "RX TORACE"]]), r("c", 60, "referto", [["ecg", "ELETTROCARDIOGRAMMA"]])],
        agg: ora, letto: ora - 2 * m, esitiVisto: ora - 30 * m },
      // letto un'ora e mezza fa: l'attesa è di allora, e la riga lo dice
      999002: { righe: [r("a", 95, "", [["ecg", "ELETTROCARDIOGRAMMA"]]), r("b", 95, "referto", [["lab", "EMOCROMO"]])], agg: ora, letto: ora - 90 * m, esitiVisto: ora - 90 * m },
    }));
    const df = (ep, l) => l.map((x, i) => ({ id: ep + i, testo: x[0], t: x[1] == null ? null : ora + x[1] * m, fatto: null, ord: i, ts: ora }));
    localStorage.setItem("psassist:dafare.v1", JSON.stringify({
      999001: df("999001", [["tropo di controllo", 30], ["chiamare la figlia", null]]),
      999003: df("999003", [["RX torace", null]]),
    }));
    localStorage.setItem("psassist:stanza.ps.posti.v1", JSON.stringify({ 999001: { tipo: "letto", id: "obi2", ts: ora } }));
    // le aree: in Alta VERDI (riga 1) e ROSSI (riga 2), BIANCHI in Bassa
    localStorage.setItem("psassist:aree.v1", JSON.stringify({ membri: { 999003: { k: "alta", ts: ora, n: 1 }, 999001: { k: "alta", ts: ora, n: 2 }, 999002: { k: "bassa", ts: ora, n: 1 } },
      viste: { alta: { label: "AREA ALTA INTENSITA'", ts: ora }, bassa: { label: "AREA BASSA INTENSITA'", ts: ora } } }));
    localStorage.removeItem("psassist:win.v1");
    return ora;
  });
  await page.reload();
  await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" });
  if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
  await page.waitForTimeout(300);
  // tocco.v1 è l'ora dell'ultimo clic (per il dialogo delle etichette): non è roba delle Consegne
  const chiavi = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k !== "psassist:tocco.v1").sort().join());
  const prima = await chiavi();
  await $panel(page, "#menubtn").click();
  await $panel(page, "#consmenu").click();
  await $panel(page, ".consegne").waitFor({ timeout: 5000 });
  const righe = (await $panel(page, ".consr").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  const hh = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const attese = [
    /^VERDI L\. 45 · in PS 3\d′ · Da fare: RX torace$/,
    new RegExp(`^OBI 2 · ROSSI M\\. 68 · in PS 3h4\\d · Aperti: Lab 5\\d′, RX 1h4\\d · Da fare: ${hh(ora + 30 * 60e3)} tropo di controllo; chiamare la figlia$`),
    new RegExp(`^BIANCHI A\\. 82 · in PS 1h3\\d · Aperti: ECG 1h3\\d \\(letto ${hh(ora - 90 * 60e3)}\\)$`),
  ];
  check(scen, righe.length === 3 && attese.every((re, i) => re.test(righe[i] || "")),
    `una riga per paziente, nell'ordine del tabellone (Alta: VERDI, ROSSI; Bassa: BIANCHI): posto · COGNOME N. età · in PS · Aperti · Da fare — e una lettura vecchia dice quando (got ${JSON.stringify(righe)})`);
  check(scen, (await page.locator("#psassist-stampa-testo").count()) === 0, "la stampa non parte da sola: solo al tocco");
  await shotSide(page, "uxC2-consegne");
  await $panel(page, "#conscopia").click();
  await page.waitForFunction(() => window.__copiato.length > 0, null, { timeout: 3000 }).catch(() => {});
  const copia = (await page.evaluate(() => window.__copiato[0] || "")).split("\n");
  check(scen, JSON.stringify(copia) === JSON.stringify(righe), `«⧉ Copia»: le stesse righe, in testo (got ${JSON.stringify(copia)})`);
  check(scen, !/9990|MARIO|ANNA|LUCA|RSSMRA|arancione|verde|episodio/i.test(copia.join("\n")),
    "e niente di più: né episodi, né nomi interi, né codice fiscale, né triage");
  await $panel(page, "#consstampa").click();
  await page.waitForFunction(() => document.getElementById("psassist-stampa-testo")?.contentDocument?.body?.innerText, null, { timeout: 5000 }).catch(() => {});
  const stampa = await page.evaluate(() => {
    const d = document.getElementById("psassist-stampa-testo")?.contentDocument;
    return d ? { h: d.querySelector("h1")?.textContent || "", p: [...d.querySelectorAll("p")].map((x) => x.textContent) } : null;
  });
  check(scen, !!stampa && /^Consegne · \d\d\/\d\d\/\d{4} \d\d:\d\d$/.test(stampa.h) && JSON.stringify(stampa.p) === JSON.stringify(righe),
    `«Stampa»: le stesse righe in una cornice invisibile, al dialogo di stampa — niente scheda nuova (got ${JSON.stringify(stampa)})`);
  check(scen, context.pages().length === 1, "nessuna scheda aperta");
  check(scen, (await chiavi()) === prima, "niente di nuovo salvato");
  await context.close();
}

async function scenarioLabPlusRx(browser) {
  const scen = "lab+rx";
  // lab and radiology selected together → two richieste, both confirmed, one print flow
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, "#q").fill("dispnea e dolore toracico");
  await $panel(page, '.opt[title*="TROPONINA"]').click();   // POC
  await $panel(page, '.opt[title*="RX TORACE ("]').first().click(); // RX
  check(scen, /^Conferma per ROSSI M\. · 2 richieste, \d+ esami$/.test((await $panel(page, "#goconfirm").innerText()).trim()), "il bottone annuncia due richieste");
  await $panel(page, "#goconfirm").click();

  // il laboratorio si conferma da solo, e poi anche la radiologia: stessi
  // controlli, nessun clic del medico
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 60000 });
  const confermePost = mock.state.requests.filter((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("Prestazioni") && q.form && ("Update" in q.form || "Update1" in q.form));
  check(scen, confermePost.length === 2, `una conferma per richiesta, nessuna di più (got ${confermePost.length})`);

  const rich = Object.entries(mock.state.richieste);
  check(scen, rich.length === 2, `due richieste create (got ${rich.length})`);
  const lab = rich.find(([, r]) => r.cart.has("324"));
  const rx = rich.find(([, r]) => r.cart.has("35"));
  check(scen, !!lab && !!rx, "una di laboratorio (troponina) e una di radiologia (RX torace)");
  check(scen, lab && lab[1].confirmed && rx && rx[1].confirmed, "entrambe confermate da sole (laboratorio, poi RX)");
  check(scen, lab && lab[1].quesito === "dispnea e dolore toracico" && rx && rx[1].quesito === "dispnea e dolore toracico",
    "stesso quesito su entrambe");

  // one single print flow covering both
  const heads = [];
  for (let k = 0; k < 3; k++) {
    heads.push(await docStampa(page));
    await avanti(page);
  }
  check(scen, /1 di 3 — Etichette/.test(heads[0]) && /2 di 3 — Lista esami/.test(heads[1]) && /3 di 3 — Richiesta radiologia/.test(heads[2]),
    `un solo flusso: etichette → lista → RX (got ${heads.join(" | ")})`);
  await context.close();
}

// Il gestionale vero non vuole due erogatori di laboratorio nella stessa
// richiesta: il primo esame del secondo risponde «ORA-20965 … Progressivo
// richiesta già utilizzato» (le due tracce d'errore della 3.70.0). Il medico,
// a mano, ne fa una per erogatore, e cambia erogatore col «Risorsa» della
// pagina (il modulo RisorsaFiltro). POC + Urgenze: due richieste, confermate
// tutte e due, una stampa sola.
const corpiFiltro = (mock) => mock.state.requests.filter((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("RisorsaFiltro"));
async function scenarioLabDueErogatori(browser) {
  const scen = "lab-due-erogatori";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("dolore addominale");
  await $panel(page, `.opt[data-res="${RES.POC}"][data-code="320"]`).click();      // POC
  await $panel(page, `.opt[data-res="${RES.URGENZE}"][data-code="293"]`).click();  // Urgenze
  await $panel(page, `.opt[data-res="${RES.URGENZE}"][data-code="159"]`).click();
  const cta = (await $panel(page, "#goconfirm").innerText()).trim();
  check(scen, /· 2 richieste, 3 esami$/.test(cta), `il bottone annuncia due richieste (got ${cta})`);
  await $panel(page, "#goconfirm").click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 60000 }).catch(() => {});
  check(scen, !mock.state.rifiutati.length, `nessun inserimento respinto dal gestionale (got ${JSON.stringify(mock.state.rifiutati)})`);
  const rich = Object.entries(mock.state.richieste);
  const poc = rich.find(([, r]) => r.cart.has("320")), urg = rich.find(([, r]) => r.cart.has("293"));
  check(scen, rich.length === 2 && !!poc && !!urg && poc !== urg, `due richieste, una per erogatore (got ${rich.length})`);
  check(scen, poc && [...poc[1].cart.values()].every((x) => x === RES.POC) && urg && JSON.stringify([...urg[1].cart.keys()].sort()) === '["159","293"]'
    && [...urg[1].cart.values()].every((x) => x === RES.URGENZE), "ognuna con gli esami del suo erogatore soltanto");
  check(scen, poc && poc[1].confirmed && urg && urg[1].confirmed, "confermate tutte e due, da sole");
  const conf = mock.state.requests.filter((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("Prestazioni") && q.form && ("Update" in q.form || "Update1" in q.form));
  check(scen, conf.length === 2, `una conferma per richiesta (got ${conf.length})`);
  check(scen, Object.values(mock.state.insertCount).every((n) => n === 1), `ogni esame mandato una volta (${JSON.stringify(mock.state.insertCount)})`);
  // il passaggio a Urgenze: il «Risorsa» della pagina, col corpo che manda la pagina
  const f = corpiFiltro(mock);
  check(scen, f.length === 1 && f[0].params.RICHIESTA_ID === (urg && urg[0]) && JSON.stringify(f[0].form) === JSON.stringify({ RISORSA_ID: RES.URGENZE, s_PRESTAZIONE: "" }),
    `cambio d'erogatore col modulo RisorsaFiltro della pagina: RISORSA_ID e s_PRESTAZIONE, nient'altro (got ${JSON.stringify(f.map((q) => [q.params.RICHIESTA_ID, q.form]))})`);
  const iFiltro = mock.state.requests.indexOf(f[0]);
  const letturaPrima = mock.state.requests.slice(0, iFiltro).some((q) => q.method === "GET" && q.params.RICHIESTA_ID === (urg && urg[0]) && q.params.RISORSA_ID === RES.URGENZE);
  check(scen, !letturaPrima, "nessun indirizzo costruito a mano per passare a Urgenze");
  const heads = [];
  for (let k = 0; k < 4; k++) { heads.push(await docStampa(page)); await avanti(page); }
  check(scen, /1 di 4 — Etichette/.test(heads[0]) && /2 di 4 — Etichette/.test(heads[1]) && /3 di 4 — Lista esami/.test(heads[2]) && /4 di 4 — Lista esami/.test(heads[3]),
    `una stampa sola: le etichette delle due richieste, poi le due liste (got ${heads.join(" | ")})`);
  await context.close();

  // …e dalla pagina «Nuova richiesta» del gestionale: la prima è quella, col
  // suo modulo vivo; per Urgenze se ne apre una nuova dallo stesso indirizzo
  const scen2 = "lab-due-erogatori-da-crea";
  const m2 = createMock({ prefilledQuesito: "febbre" });   // (il quesito del triage, nella pagina)
  const b = await newPage(browser, m2);
  await b.page.goto(`${m2.ORIGIN}${m2.PATH}?MVPG=PsoRichiestaCreaRcs&EPISODIO_ID=999001&ASSISTITO_ID=*TEST00001&STRUTTURA=1&RISORSA_ID=${RES.POC}&RISORSE=${RES.POC},${RES.CENTRAL},${RES.URGENZE}&PADIGLIONE=&toPage=RcsRichiestaPrestazioniRicercaErogatore&returnPage=PsoEpisodio`);
  await b.page.waitForSelector("#psassist-host #q", { state: "attached", timeout: 10000 });
  await $panel(b.page, `.opt[data-res="${RES.POC}"][data-code="320"]`).click();
  await $panel(b.page, `.opt[data-res="${RES.URGENZE}"][data-code="159"]`).click();
  const cta2 = (await $panel(b.page, "#goconfirm").innerText()).trim();
  check(scen2, /· 2 richieste, 2 esami$/.test(cta2), `anche qui il bottone annuncia due richieste (got ${cta2})`);
  await $panel(b.page, "#goconfirm").click();
  await b.page.waitForSelector("#psassist-print", { state: "attached", timeout: 60000 }).catch(() => {});
  const r2 = Object.values(m2.state.richieste);
  check(scen2, r2.length === 2 && r2.every((r) => r.confirmed && r.quesito === "febbre") && !m2.state.rifiutati.length
    && r2.some((r) => [...r.cart.keys()].join() === "320") && r2.some((r) => [...r.cart.keys()].join() === "159"),
    `due richieste, POC e Urgenze, confermate, col quesito del triage (got ${r2.map((r) => `${[...r.cart.keys()]}:${r.quesito}${r.confirmed ? "✓" : ""}`).join(" · ")})`);
  await b.context.close();
}
// Solo esami di Urgenze: dopo «Crea» il gestionale è sul POC (il primo delle
// RISORSE). Si passa a Urgenze col «Risorsa» della pagina — anche quando il
// modulo, com'è nella pagina salvata, è vuoto e i controlli gli stanno fuori.
async function scenarioLabSoloUrgenze(browser) {
  for (const filtroStaccato of [false, true]) {
    const scen = filtroStaccato ? "lab-solo-urgenze (modulo staccato)" : "lab-solo-urgenze";
    const mock = createMock({ filtroStaccato });
    const { context, page } = await newPage(browser, mock);
    await page.goto(mock.patientUrl);
    await richieste(page);
    await $panel(page, "#q").fill("febbre");
    await $panel(page, `.opt[data-res="${RES.URGENZE}"][data-code="293"]`).click();
    await $panel(page, `.opt[data-res="${RES.URGENZE}"][data-code="159"]`).click();
    await $panel(page, "#goconfirm").click();
    await page.waitForSelector("#psassist-print", { state: "attached", timeout: 40000 }).catch(() => {});
    const rich = Object.values(mock.state.richieste);
    check(scen, !mock.state.rifiutati.length, `nessun inserimento respinto (got ${JSON.stringify(mock.state.rifiutati)})`);
    check(scen, rich.length === 1 && rich[0].confirmed && JSON.stringify([...rich[0].cart.keys()].sort()) === '["159","293"]',
      `una richiesta, i due esami, confermata (got ${rich.map((r) => [...r.cart.keys()] + (r.confirmed ? " ✓" : "")).join(" · ")})`);
    const f = corpiFiltro(mock);
    check(scen, f.length === 1 && JSON.stringify(f[0].form) === JSON.stringify({ RISORSA_ID: RES.URGENZE, s_PRESTAZIONE: "" }),
      `da POC a Urgenze col modulo della pagina, il suo corpo (got ${JSON.stringify(f.map((q) => q.form))})`);
    await context.close();
  }
}

async function scenarioPacchettoConRx(browser) {
  const scen = "pacchetto+rx";
  // «Dolore toracico» porta anche l'RX torace 1 proiezione: due richieste,
  // confermate tutte e due da sole, e una stampa sola con la prenotazione RX in fondo
  const mock = createMock({ nuoveVersioni: { 3: "325", 166: "326" } });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, '.chip.q[data-q="Dolore toracico"]').click();
  check(scen, (await $panel(page, "#qrx").count()) === 1, "con l'RX del pacchetto compare il «Quesito RX»");
  const cta = (await $panel(page, "#goconfirm").innerText()).trim();
  check(scen, cta === "Conferma per ROSSI M. · 2 richieste, 7 esami", `il bottone: «Conferma per ROSSI M. · 2 richieste, 7 esami» (got ${cta})`);
  await $panel(page, "#goconfirm").click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 90000 });
  const rich = Object.values(mock.state.richieste);
  const lab = rich.find((r) => r.cart.has("324")), rx = rich.find((r) => r.cart.has("36"));
  check(scen, rich.length === 2 && lab && rx && lab !== rx, `due richieste: laboratorio e radiologia (got ${rich.length})`);
  check(scen, lab && JSON.stringify([...lab.cart.keys()].sort()) === JSON.stringify(["134", "176", "220", "320", "324", "325"])
    && rx && JSON.stringify([...rx.cart.keys()]) === JSON.stringify(["36"]),
    `nel laboratorio i sei esami, nella radiologia solo l'RX torace 1 proiezione, una volta (got ${lab && [...lab.cart.keys()]} · ${rx && [...rx.cart.keys()]})`);
  check(scen, lab && lab.quesito === "Dolore toracico" && rx && rx.quesito === "Dolore toracico", "tutte e due col quesito del pacchetto");
  const conf = mock.state.requests.filter((q) => q.method === "POST" && (q.params.ccsForm || "").startsWith("Prestazioni") && q.form && ("Update" in q.form || "Update1" in q.form));
  check(scen, lab && lab.confirmed && rx && rx.confirmed && conf.length === 2, `confermate tutte e due, da sole, una volta ciascuna (got ${conf.length} conferme)`);
  const heads = [];
  for (let k = 0; k < 3; k++) { heads.push(await docStampa(page)); await avanti(page); }
  check(scen, /1 di 3 — Etichette/.test(heads[0]) && /2 di 3 — Lista esami/.test(heads[1]) && /3 di 3 — Richiesta radiologia/.test(heads[2]),
    `una stampa sola: etichette → lista → il foglio della RX per ultimo (got ${heads.join(" | ")})`);
  await context.close();
}

// Una richiesta per erogatore, ognuna col suo RICHIESTA_ID (PROG 1): POC e
// laboratorio sono due richieste, e la stampa finale ha i fogli di tutte e
// due — mai quelli della richiesta che c'era già. Con `tardi` la pagina
// mostra la seconda solo alla seconda lettura: si rilegge, e si stampa lo stesso.
async function scenarioRichiestePerErogatore(browser, { tardi = false } = {}) {
  const scen = tardi ? "per-erogatore-tardi" : "per-erogatore";
  const mock = createMock({ seedConfirmed: true });   // la 699999 c'era già: mai da stampare
  const SEED = "699999";
  const confermate = () => Object.keys(mock.state.richieste).filter((k) => k !== SEED && mock.state.richieste[k].confirmed);
  let letture = 0;
  // (tardi) i fogli della seconda richiesta la pagina li mostra solo alla seconda lettura
  const { context, page } = await newPage(browser, mock, {
    riscrivi: (url, html) => {
      const c = confermate(), r = c[1];
      if (!tardi || !r || !html.includes(`RICHIESTA_ID=${r}&RICHIESTA_PROG=1`)) return html;
      if (letture++ === 0) return html.replace(new RegExp(`<a title="Stampa (Richiesta|Etichette)" href="[^"]*RICHIESTA_ID=${r}&RICHIESTA_PROG=1[^"]*"><img[^>]*></a>`, "g"), "");
      return html;
    },
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("dolore addominale");
  await $panel(page, `.opt[data-res="${RES.POC}"][data-code="320"]`).click();      // POC
  await $panel(page, `.opt[data-res="${RES.URGENZE}"][data-code="293"]`).click();  // laboratorio
  const t0 = Date.now();
  await $panel(page, "#goconfirm").click();
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 60000 });
  const r = confermate().length === 2;
  const heads = [];
  for (let k = 0; k < 4; k++) { heads.push(await docStampa(page)); await avanti(page); }
  await page.waitForTimeout(500);
  check(scen, !!r && /1 di 4 — Etichette/.test(heads[0]) && /2 di 4 — Etichette/.test(heads[1]) && /3 di 4 — Lista esami/.test(heads[2]) && /4 di 4 — Lista esami/.test(heads[3]),
    `le due richieste, POC e laboratorio: tutte e due le etichette, poi tutte e due le liste (got ${heads.join(" | ")})`);
  const stampati = (id) => mock.state.requests.filter((q) => /RcsStampaEtichetteLISHMIMU|jasperservlet/.test(q.url) && new RegExp(`RICHIESTA_ID=${id}(&|$)`).test(q.url));
  check(scen, stampati(SEED).length === 0, `la richiesta che c'era già prima del giro non si stampa (got ${stampati(SEED).length} richieste)`);
  if (tardi) check(scen, letture >= 2, `la seconda arriva alla seconda lettura della pagina, e si stampa lo stesso (letture ${letture}, ${Math.round((Date.now() - t0) / 1000)} s)`);
  await context.close();
}

async function scenarioLabPlusRxManual(browser) {
  const scen = "lab+rx-manuale";
  // same, without auto-confirm: the panel walks the doctor to the second one
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, "#q").fill("trauma");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="RX ADDOME"]').first().click();
  await $panel(page, "#go").click();
  await page.waitForSelector("#psassist-host #confirmnow", { timeout: 60000 });
  await $panel(page, "#confirmnow").click(); // confirm the lab one
  await page.waitForSelector("#psassist-host #goqueued", { timeout: 30000 });
  check(scen, /radiologia/i.test(await $panel(page, "#goqueued").innerText()), "il bottone dice che manca la radiologia");
  await $panel(page, "#goqueued").click();
  await page.waitForSelector("#psassist-host #confirmnow", { timeout: 30000 });
  await $panel(page, "#confirmnow").click(); // confirm the radiology one
  await page.waitForSelector("#psassist-print", { state: "attached", timeout: 30000 });
  const rich = Object.values(mock.state.richieste);
  check(scen, rich.length === 2 && rich.every((r) => r.confirmed), "entrambe le richieste confermate a mano");
  check(scen, (await page.locator("#psassist-host #goqueued").count()) === 0, "l'avviso sparisce quando non manca più nulla");
  await context.close();
}

async function scenarioRisultati(browser) {
  const scen = "risultati";
  const mock = createMock({ withResults: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForSelector("#psassist-host .sec", { timeout: 15000 });
  // I prelievi non sono più righe da aprire: sono le colonne di UNA tabella,
  // e finché non li si chiede la tabella non c'è.
  check(scen, (await page.locator('#psassist-host [data-esito][data-kind="valori"]').count()) === 0,
    "i prelievi non sono più righe da aprire");
  check(scen, (await page.locator("#psassist-host .sttab").count()) === 0, "e all'arrivo non c'è nessuna tabella");
  check(scen, /2 prelievi ancora da leggere/.test(await $panel(page, "#risall").getAttribute("title")),
    "il bottone grande «Carica i valori» dice nel tooltip quanti prelievi ci sono da leggere");

  // I valori non si leggono da soli: si chiedono. È il bottone che li carica.
  await $panel(page, "#risall").click();
  await attendiTabella(page, 2);
  const lbl = (await $panel(page, ".sec .lbl").first().innerText()).replace(/\s+/g, " ");
  check(scen, /lab \(4 esami · 2 prelievi\)/i.test(lbl), `l'intestazione conta esami e prelievi (got: ${lbl.slice(0, 40)})`);

  const tab = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    const testa = [...r.querySelectorAll(".sttab thead th")].slice(1);
    const righe = [...r.querySelectorAll(".sttab tbody tr:not(.stsez)")].map((tr) => ({
      nome: tr.cells[0].firstChild.textContent.trim(),
      grezza: tr.cells[0].classList.contains("grezza"),
      celle: [...tr.cells].slice(1).map((c) => ({ t: c.textContent.trim(), fuori: c.classList.contains("fuori") })),
    }));
    return {
      colonne: testa.map((th) => ({ titolo: th.getAttribute("title"), ultima: th.classList.contains("ultima") })),
      righe,
    };
  });
  // il più recente a SINISTRA, ogni colonna con la sua richiesta nel tooltip
  check(scen, tab.colonne.length === 2 && tab.colonne[0].ultima && !tab.colonne[1].ultima,
    "due colonne, e la prima è marcata come l'ultimo prelievo");
  check(scen, /^23\/08\/2026 07:28 · EMOCROMOCITOMETRICO URGENTE/.test(tab.colonne[0].titolo || "")
    && /^22\/08\/2026 22:23 · PT, EMOCROMOCITOMETRICO URGENTE/.test(tab.colonne[1].titolo || ""),
    `il più recente a sinistra, con data, ora e richiesta (got: ${tab.colonne.map((c) => c.titolo).join(" | ").slice(0, 70)})`);
  // nomi in sigla, e OGNI analita una riga sola: i due prelievi si leggono per
  // confronto sulla stessa riga, non due elenchi da rimettere in ordine
  check(scen, tab.righe.length === 4, `tutti i valori, compreso quello dal nome sconosciuto (got ${tab.righe.length})`);
  check(scen, tab.righe.map((r) => r.nome).join(",") === "GB,Hb,Ht,Ricerca sangue occulto",
    `nomi in sigla, per esteso solo quelli non in elenco (got: ${tab.righe.map((r) => r.nome).join(",")})`);
  const hb = tab.righe.find((r) => r.nome === "Hb");
  check(scen, hb && hb.celle.length === 2 && /^80↓/.test(hb.celle[0].t) && /^95↓/.test(hb.celle[1].t),
    `l'emoglobina è UNA riga con i due prelievi (got: ${hb ? hb.celle.map((c) => c.t).join(" | ") : "nessuna"})`);
  // solo il fuori range è segnalato, e solo dove è fuori
  const fuori = tab.righe.filter((r) => r.celle.some((c) => c.fuori)).map((r) => r.nome);
  check(scen, fuori.join(",") === "Hb", `solo il fuori range è segnalato (got: ${fuori.join(",") || "nessuno"})`);
  const rosso = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    const cella = r.querySelector(".sttab td.fuori");
    return { nome: getComputedStyle(cella.closest("tr").cells[0]).color, val: getComputedStyle(cella).color };
  });
  check(scen, /179, 38, 30/.test(rosso.val) && !/179, 38, 30/.test(rosso.nome), `in rosso c'è solo il valore (${rosso.val} vs ${rosso.nome})`);

  // copy the whole table for the diario, with the names spelled out
  // Un prelievo di cui il gestionale non dà l'ora NON sparisce: diventa la
  // colonna «?», in fondo, coi suoi valori tutti leggibili.
  const senzaOra = createMock({ withResults: true, senzaOra: true });
  const b4 = await newPage(browser, senzaOra);
  await b4.page.goto(senzaOra.patientUrl);
  await b4.page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(b4.page, '[data-seg="esiti"]').click();
  await $panel(b4.page, "#risall").click();
  await attendiTabella(b4.page, 2);
  const ignota = await b4.page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    const th = [...r.querySelectorAll(".sttab thead th")].slice(1);
    const riga = [...r.querySelectorAll(".sttab tbody tr:not(.stsez)")]
      .find((t) => t.cells[0].firstChild.textContent.trim() === "Hb");
    return { teste: th.map((t) => t.textContent.replace(/\s+/g, " ").trim()),
             ultima: th[th.length - 1]?.getAttribute("title") || "",
             hb: [...(riga?.querySelectorAll("td") || [])].map((td) => td.textContent.trim()),
             avviso: (r.querySelector(".infochip")?.getAttribute("title") || "").replace(/\s+/g, " "),
             chip: (r.querySelector(".infochip")?.textContent || "").trim() };
  });
  check(scen, ignota.teste.length === 2 && /^\?/.test(ignota.teste[1]),
    `il prelievo senza ora è la colonna «?», in fondo (got ${ignota.teste.join(" | ")})`);
  check(scen, /non dà data e ora/.test(ignota.ultima), `e l'intestazione lo spiega (got ${ignota.ultima})`);
  check(scen, ignota.hb.length === 2 && ignota.hb.every((v) => /\d/.test(v)),
    `i suoi valori ci sono tutti (Hb: ${ignota.hb.join(" | ")})`);
  check(scen, /colonn/.test(ignota.avviso) && /non dà data e ora/.test(ignota.avviso) && ignota.chip === "? 1 senza ora",
    `e la schermata lo dice, in piccolo: «${ignota.chip}», col perché nel passaggio del mouse (got ${ignota.avviso.slice(0, 90)})`);
  await b4.context.close();

  // un comando solo per dimenticare, ⋯ → «Dimentica i dati…», a due tocchi (niente più «Dimentica i
  // valori letti»): la tabella sparisce, si ricomincia da «⭳ Carica i valori», e una lettura la ricostruisce
  await $panel(page, "#menubtn").click();
  check(scen, (await $panel(page, "#valreset").count()) === 0 && (await $panel(page, ".menu .mreset").count()) === 1 && (await $panel(page, "#resetpaz").innerText()).trim() === "Dimentica i dati…",
    `nel menu ⋯ un comando solo che cancella: «Dimentica i dati…» (got ${(await $panel(page, ".menu .mreset").allInnerTexts()).join(" | ")})`);
  await $panel(page, "#resetpaz").click();
  check(scen, /^Dimentico tutto\? Tocca di nuovo$/.test((await $panel(page, "#resetpaz").innerText()).trim()) && (await page.locator("#psassist-host .sttab").count()) > 0, "il primo tocco chiede soltanto (la tabella resta)");
  // passati i 6 secondi la domanda non vale più, e il bottone lo dice: di nuovo «Dimentica i dati…»
  await page.waitForTimeout(6400);
  const scaduto = (await $panel(page, "#resetpaz").innerText().catch(() => "")).trim();
  check(scen, scaduto === "Dimentica i dati…" && (await page.locator("#psassist-host .sttab").count()) > 0, `dopo 6 secondi il bottone torna «Dimentica i dati…» (got «${scaduto}»)`);
  await $panel(page, "#resetpaz").click();
  await $panel(page, "#resetpaz").click();
  await page.waitForTimeout(300);
  check(scen, (await page.locator("#psassist-host .sttab").count()) === 0 && /Carica i valori/.test(await $panel(page, "#risall").innerText())
    && /Dati dei pazienti dimenticati/.test(await $panel(page, ".stsnack").innerText().catch(() => "")),
    "il secondo dimentica: niente tabella, si ricomincia da «Carica i valori», e «Dati dei pazienti dimenticati · Annulla»");
  await $panel(page, "#risall").click();
  await attendiTabella(page, 2);
  check(scen, (await page.locator("#psassist-host .sttab thead th").count()) === 3, "e una nuova lettura ricostruisce le due colonne");

  // un tocco su un valore lo segna (giallo, poi arancio, poi via), e il segno
  // resta col paziente: dopo un ricaricamento della pagina è ancora lì
  const cella = page.locator("#psassist-host .sttab td[data-cella]").first();
  const segno = async () => ((await cella.getAttribute("class")) || "").split(/\s+/).find((c) => /^marca\d$/.test(c)) || "nessuno";
  await cella.click();
  const primo = await segno();
  await cella.click();
  const secondo = await segno();
  await cella.click();
  const terzo = await segno();
  check(scen, primo === "marca1" && secondo === "marca2" && terzo === "nessuno", `un tocco giallo, due arancio, tre via (${primo} → ${secondo} → ${terzo})`);
  await cella.click();
  const quale = await cella.getAttribute("data-cella");
  await page.reload();
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForSelector("#psassist-host .sttab", { timeout: 10000 });
  check(scen, (await page.locator(`#psassist-host .sttab td[data-cella="${quale}"].marca1`).count()) === 1,
    "e il segno sopravvive al ricaricamento della pagina");
  // l'unità sta fra parentesi accanto al nome, non su un rigo suo
  const nome = await $panel(page, ".sttab tbody tr:not(.stsez) th.stn").first().innerText();
  check(scen, /\(.+\)/.test(nome) && !/\n/.test(nome), `unità accanto al nome (got: ${JSON.stringify(nome)})`);
  await shot(page, scen + "-tabella");
  await context.close();
}

async function scenarioResizeAndLog(browser) {
  const scen = "resize+log";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });

  // --- ridimensionare: si tira un bordo qualsiasi, qui il sinistro ---
  const w0 = (await $panel(page, ".card").boundingBox()).width;
  const g = await $panel(page, ".rz-w").boundingBox();
  await page.mouse.move(g.x + 3, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x - 120, g.y + g.height / 2, { steps: 6 });
  await page.mouse.up();
  const w1 = (await $panel(page, ".card").boundingBox()).width;
  check(scen, w1 > w0 + 80, `tirando il bordo si allarga (${Math.round(w0)} → ${Math.round(w1)} px)`);
  await page.reload();
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  const w2 = (await $panel(page, ".card").boundingBox()).width;
  check(scen, Math.abs(w2 - w1) < 3, `la misura resta dopo il refresh (${Math.round(w2)} px)`);
  await $panel(page, "#rsz").dblclick();
  const w3 = (await $panel(page, ".card").boundingBox()).width;
  check(scen, Math.abs(w3 - 1280 * 0.85) < 4, `doppio clic sull'angolo: la misura di partenza, l'85% (${Math.round(w3)} px)`);

  // --- copy the log, with the quesito masked ---
  await $panel(page, "#q").fill("dolore toracico");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, "#go").click();
  await atterraCarrello(page);
  await apriStriscia(page);
  await page.waitForSelector("#psassist-host #confirmnow", { timeout: 5000 });
  // il Registro sta in fondo alle Registrazioni (⋯), da qualunque schermata
  await $panel(page, "#back").click();
  await page.waitForSelector("#psassist-host #menubtn");
  await registro(page);
  check(scen, (await testoPanel(page, ".seg.vmenu .segtit")) === "Registrazioni" && (await $panel(page, "details#registro[open] #copylog").count()) === 1
    && (await $panel(page, "#verbtn").count()) === 0,
    `⋯ → Registrazioni: senza estensione c'è solo il Registro, aperto, con ⧉ Copia — niente più voce «Registro» a parte (got ${await testoPanel(page, ".seg")})`);
  await page.waitForSelector("#psassist-host #copylog");
  await $panel(page, "#copylog").click();
  await page.waitForTimeout(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check(scen, /PS Assist \d+\.\d+\.\d+ · pagina/.test(clip), "il registro copiato ha versione e pagina");
  check(scen, /aggiunto ✓/.test(clip), "contiene le righe del registro");
  check(scen, !/dolore toracico/.test(clip), "il quesito NON finisce negli appunti");
  check(scen, /✓ copiato/.test(await $panel(page, "#copylog").innerText()), "il bottone conferma la copia");
  // Il Registro nomina i pazienti («iPhone · nota di …»): senza l'estensione (qui) l'anonimizzatore delle
  // registrazioni non c'è, e negli appunti vanno almeno via i nomi che il pannello conosce — interi,
  // girati, e una parola sola — e i codici fiscali; il bottone lo dice.
  await page.evaluate((ep) => {
    const k = "psassist:log." + ep, l = JSON.parse(sessionStorage.getItem(k) || "null") || { lines: [] };
    l.lines.push("10:02:11  iPhone · nota di ROSSI MARIO", "10:03:00  cercato Mario Rossi (RSSMRA80A01H501U), poi Rossi da solo");
    sessionStorage.setItem(k, JSON.stringify({ ts: Date.now(), lines: l.lines }));
  }, new URL(mock.patientUrl).searchParams.get("EPISODIO_ID"));
  await page.reload();
  await page.waitForSelector("#psassist-host #menubtn", { timeout: 15000 });
  await registro(page);
  const aVista = await $panel(page, "details#registro .log").innerText();
  await $panel(page, "#copylog").click();
  await page.waitForTimeout(300);
  const clip2 = await page.evaluate(() => navigator.clipboard.readText());
  check(scen, /nota di ROSSI MARIO/.test(aVista) && /nota di \[paziente 1\]/.test(clip2) && /cercato \[paziente 1\] \(\[CF\]\), poi \[paziente 1\] da solo/.test(clip2)
    && !/ROSSI|Rossi|RSSMRA/.test(clip2),
    `negli appunti il paziente che il pannello conosce non c'è, né intero né girato né da solo, e nemmeno il codice fiscale (${(clip2.match(/[^\n]*nota di[^\n]*/) || ["—"])[0]})`);
  check(scen, /i nomi dei pazienti che il pannello conosce e i codici fiscali sono tolti/.test(clip2)
    && /nomi dei pazienti che il pannello conosce/.test(await $panel(page, "#copylog").getAttribute("title")),
    "e lo dice, negli appunti e sul bottone");
  await context.close();
}

async function scenarioFinestra(browser) {
  const scen = "finestra";
  const mock = createMock({});
  // come al lavoro: la finestra al centro, e si arriva dal gestionale (niente spinta del pannello)
  const { context, page } = await newPage(browser, mock, { finestra: "centro", pill: true });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const box = () => page.evaluate(() => {
    const w = document.getElementById("psassist-host").shadowRoot.querySelector(".wrap");
    const r = w.getBoundingClientRect();
    return { l: Math.round(r.left), w: Math.round(r.width), vw: innerWidth, win: w.classList.contains("win") };
  });
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host #expand", { state: "attached" });
  check(scen, (await $panel(page, ".card").count()) === 0, "arrivando dal gestionale il pannello è la pill: la pagina si vede");
  await $panel(page, "#expand").click();
  const b1 = await box();
  check(scen, b1.win && Math.abs(b1.w - b1.vw * 0.85) < 3 && Math.abs(b1.l - b1.vw * 0.075) < 3, `un tocco sulla pill: la finestra al centro, all'85% (${b1.l}px, ${b1.w}px)`);
  await page.keyboard.press("Escape");
  check(scen, (await $panel(page, ".card").count()) === 0, "Esc la riduce alla pill");
  await $panel(page, "#expand").click();
  await page.mouse.click(8, 450);   // sul gestionale, nel bordo che si vede
  check(scen, (await $panel(page, ".card").count()) === 0, "un clic fuori dalla finestra la riduce");
  // Affianca (da Impostazioni): una colonna; il doppio clic sull'intestazione la rimette al centro
  await affianca(page);
  const b2 = await box();
  check(scen, b2.l > b2.vw * 0.6 && b2.w < b2.vw * 0.4, `«Affianca»: una colonna, il gestionale resta visibile (${b2.l}px, ${b2.w}px)`);
  check(scen, (await $panel(page, "#menubtn").click(), await $panel(page, ".menu #wincentra, .menu #winaffianca, .menu [data-forma]").count()) === 0,
    "nel menu ⋯ niente «Forma», «Affianca», «Al centro»: la forma sta in Impostazioni, e al centro la rimette il doppio clic");
  await $panel(page, "#menubtn").click();
  await alCentro(page);
  const b3 = await box();
  check(scen, Math.abs(b3.w - b3.vw * 0.85) < 3, "il doppio clic sull'intestazione la rimette al centro, all'85%");
  // copiato un testo da incollare nel gestionale: la finestra si toglie di mezzo
  await $panel(page, '[data-seg="eo"]').click();
  await $panel(page, '[data-eocopy]').first().click();
  await page.waitForSelector("#psassist-host #expand", { state: "attached", timeout: 3000 }).catch(() => {});
  const pill = await $panel(page, "#expand").innerText().catch(() => "");
  check(scen, /Copiato/.test(pill), `dopo «Copia» la finestra si riduce e la pill dice di incollare (got: ${pill})`);
  // sulla lista del PS la pill non porta mai il titolo della pagina
  await page.goto(mock.worklistUrl);
  await page.waitForSelector("#psassist-host #expand", { state: "attached" });
  const pl = await $panel(page, "#expand").innerText();
  check(scen, /Pazienti/.test(pl) && !/PRONTO SOCCORSO/i.test(pl), `sulla lista del PS la pill dice «Pazienti», non il titolo della pagina (got: ${pl})`);
  // ci porta il pannello (un paziente scelto dalla lista): si apre grande
  await $panel(page, "#expand").click();
  await $panel(page, '.pzrow [data-go="esiti"]').first().click();
  await page.waitForSelector("#psassist-host .card", { state: "attached", timeout: 15000 });
  check(scen, (await $panel(page, ".card").count()) === 1, "una pagina a cui ti porta il pannello si apre con la finestra aperta");
  await context.close();
}

// Forma: Al passaggio · Affianca, scelta in Impostazioni (qui, senza estensione,
// la memoria com'è dopo quella scelta). La «Finestra» non c'è più: chi l'aveva
// passa ad Al passaggio (un clic la apre fissata), o ad Affianca se l'aveva
// messa lì; la «Colonna», più vecchia, è Affianca. Una prova per comportamento.
async function scenarioForma(browser) {
  const scen = "forma";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock, { finestra: "centro", pill: true, forma: "partenza" });
  const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem("psassist:" + k) || "null"), k);
  const metti = (kv) => page.evaluate((kv) => { for (const [k, v] of Object.entries(kv)) { if (v === null) localStorage.removeItem("psassist:" + k); else localStorage.setItem("psassist:" + k, JSON.stringify(v)); } }, kv);
  const aperta = async () => (await $panel(page, ".card").count()) === 1;
  const centroPill = async (sel = "#expand") => {
    const b = await $panel(page, sel).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const fuori = async () => { await page.mouse.move(20, 880, { steps: 4 }); };
  const nellaFinestra = async () => { const b = await $panel(page, ".card").boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 }); };
  // l'apre il mouse fermo sulla pill (non un clic)
  const passa = async () => { const c = await centroPill(); await page.mouse.move(c.x, c.y, { steps: 3 }); await page.waitForTimeout(400); };
  const ricarica = async () => { await page.reload(); await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" }); };
  const geo = () => page.evaluate(() => {
    const w = document.getElementById("psassist-host").shadowRoot.querySelector(".wrap").getBoundingClientRect();
    return { l: Math.round(w.left), w: Math.round(w.width), vw: innerWidth };
  });
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host #expand", { state: "attached" });

  // --- di partenza Al passaggio (l'ha chiesta il medico), e nel menu ⋯ niente Forma
  await $panel(page, "#expand").click();
  await $panel(page, "#menubtn").click();
  check(scen, (await ls("forma.v1")) === null && (await $panel(page, "#pinpill").count()) === 1, "di partenza la forma è Al passaggio, senza averla scelta (la pill resta sopra la finestra)");
  check(scen, (await $panel(page, ".menu [data-forma], .menu #winaffianca, .menu #wincentra").count()) === 0 && !/Forma|Finestra|Al centro/.test(await $panel(page, ".menu").innerText()),
    "nel menu ⋯ niente riga «Forma», niente «Al centro»: la forma si sceglie in Impostazioni");
  await $panel(page, "#menubtn").click();
  await page.keyboard.press("Escape");

  // --- la «Finestra» di prima: passa ad Al passaggio; messa ad Affianca, resta Affianca; la «Colonna» è Affianca
  await metti({ "forma.v1": "finestra", "win.v1": null });
  await ricarica();
  check(scen, (await ls("forma.v1")) === "passaggio", `la «Finestra» di prima passa ad Al passaggio (got ${await ls("forma.v1")})`);
  await metti({ "forma.v1": "finestra", "win.v1": AFFIANCA });
  await ricarica();
  check(scen, (await ls("forma.v1")) === "affianca", `la Finestra messa ad Affianca resta Affianca (got ${await ls("forma.v1")})`);
  await metti({ "forma.v1": "colonna", "win.v1": null });
  await ricarica();
  if (!(await aperta())) await $panel(page, "#expand").click();
  const g2 = await geo();
  check(scen, (await ls("forma.v1")) === "affianca" && g2.l > g2.vw * 0.6 && g2.w < g2.vw * 0.4, `la «Colonna», più vecchia, è Affianca (${JSON.stringify(g2)})`);

  // --- Affianca: si apre e si chiude con un tocco, il mouse che passa non la apre né la chiude
  await page.keyboard.press("Escape");
  check(scen, !(await aperta()), "Affianca: Esc la riduce");
  await passa();
  check(scen, !(await aperta()), "Affianca: il mouse fermo sulla pill non la apre");
  await $panel(page, "#expand").click();
  await fuori(); await page.waitForTimeout(900);
  check(scen, (await aperta()) && (await $panel(page, "#pinpill").count()) === 0, "un tocco la apre, e uscendo col mouse resta (niente pill sopra)");
  await shot(page, "forma-affianca");
  await $panel(page, "#menubtn").click();
  await $panel(page, "#resetpaz").click();
  await $panel(page, "#resetpaz").click();
  check(scen, (await ls("forma.v1")) === "affianca", "e «Dimentica i dati…» la lascia");

  // --- Al passaggio: si apre col mouse fermo sulla pill, si richiude uscendo
  await metti({ "forma.v1": "passaggio", "win.v1": null });
  await ricarica();
  await page.evaluate(() => { const i = document.createElement("input"); i.id = "campogest"; document.body.prepend(i); i.focus(); });
  await passa();
  check(scen, await aperta(), "Al passaggio: il mouse fermo sulla pill apre la finestra");
  check(scen, await page.evaluate(() => document.activeElement?.id === "campogest"), "e la tastiera resta nel campo del gestionale");
  check(scen, (await $panel(page, "#pinpill[aria-pressed=false]").count()) === 1, "la pill resta, non fissata");
  await shot(page, "forma-passaggio");
  await nellaFinestra();
  await page.waitForTimeout(900);
  check(scen, await aperta(), "col mouse dentro resta aperta");
  await fuori();
  await page.waitForTimeout(900);
  check(scen, !(await aperta()), "uscito il mouse, mezzo secondo e si richiude");
  // un campo del pannello col cursore dentro
  await passa(); await nellaFinestra();
  await richieste(page);
  await $panel(page, "#q").focus();
  await fuori(); await page.waitForTimeout(1100);
  check(scen, await aperta(), "non si richiude col cursore in un campo del pannello");
  // del testo scritto e non mandato (il fuoco altrove)
  await $panel(page, "#q").type("dolore toracico");
  await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.blur());
  await page.mouse.move(25, 870, { steps: 2 }); await page.waitForTimeout(1100);
  check(scen, await aperta(), "né con del testo scritto e non mandato");
  await nellaFinestra();
  await $panel(page, "#q").fill("");
  await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.blur());
  // esami scelti
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.blur());
  await fuori(); await page.waitForTimeout(1100);
  check(scen, await aperta(), "né con degli esami scelti");
  await nellaFinestra();
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.blur());
  await fuori(); await page.waitForTimeout(1100);
  check(scen, !(await aperta()), "tolti gli esami, uscendo si richiude");
  // un trascinamento cominciato nel pannello (la finestra che si sposta)
  await passa();
  const hd = await $panel(page, "#draghd").boundingBox();
  await page.mouse.move(hd.x + 40, hd.y + hd.height / 2, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(hd.x + 40, 890, { steps: 6 });
  await page.mouse.move(10, 895, { steps: 6 });
  await page.waitForTimeout(1000);
  check(scen, await aperta(), "né durante un trascinamento");
  await page.mouse.up();
  await page.evaluate(() => { localStorage.removeItem("psassist:win.v1"); });
  await ricarica();
  // un clic sulla pill la fissa; di nuovo, o Esc, la lasciano — un clic sulla pill ridotta è la «Finestra» di prima
  await passa();
  await $panel(page, "#pinpill").click();
  check(scen, (await $panel(page, "#pinpill[aria-pressed=true]").count()) === 1, "un clic sulla pill la fissa");
  await fuori(); await page.waitForTimeout(1100);
  check(scen, await aperta(), "fissata, uscendo resta aperta");
  await $panel(page, "#pinpill").click();
  await fuori(); await page.waitForTimeout(1100);
  check(scen, !(await aperta()), "un secondo clic la lascia: uscendo si richiude");
  await $panel(page, "#expand").click();
  check(scen, (await aperta()) && (await $panel(page, "#pinpill[aria-pressed=true]").count()) === 1, "un clic sulla pill ridotta la apre già fissata (com'era la Finestra)");
  await page.keyboard.press("Escape");
  check(scen, !(await aperta()), "Esc la chiude (e la sfissa)");
  await context.close();
}

// Al passaggio, la forma di partenza: un quarto di secondo fermo sulla pill e
// si apre; uscendo si richiude — mai sotto un menu, una lista, una domanda a
// due tocchi —; ripassando la schermata è com'era, scorrimento compreso. La
// pill che resta sopra la finestra si trascina, e non copre ⋯ e —.
async function scenarioPassaggio(browser) {
  const scen = "al passaggio";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock, { finestra: "centro", pill: true, forma: "partenza" });
  const aperta = async () => (await $panel(page, ".card").count()) === 1;
  const centro = async (sel) => { const b = await $panel(page, sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const fuori = async () => { await page.mouse.move(20, 880, { steps: 4 }); await page.waitForTimeout(1000); };
  const dentro = async () => { const b = await $panel(page, ".card").boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 }); };
  const passa = async () => { const c = await centro("#expand"); await page.mouse.move(c.x, c.y, { steps: 3 }); await page.waitForTimeout(500); };
  const sfoca = () => page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.blur());
  const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem("psassist:" + k) || "null"), k);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host #expand", { state: "attached" });
  await page.waitForTimeout(300);

  // il mouse che passa e basta (meno di un quarto di secondo) non apre niente
  const c0 = await centro("#expand");
  await page.mouse.move(c0.x, c0.y, { steps: 2 });
  await page.waitForTimeout(190);
  await page.mouse.move(20, 880, { steps: 2 });
  await page.waitForTimeout(400);
  check(scen, !(await aperta()), "il mouse che attraversa la pill senza fermarsi non la apre");
  await passa();
  check(scen, (await aperta()) && (await $panel(page, "#pinpill[aria-pressed=false]").count()) === 1, "fermo sulla pill, senza averla scelta: si apre, e la pill resta");
  await fuori();
  check(scen, !(await aperta()), "uscito il mouse, si richiude");

  // il menu ⋯ aperto la tiene aperta
  await passa(); await dentro();
  await $panel(page, "#menubtn").click();
  await fuori();
  check(scen, (await aperta()) && (await $panel(page, ".menu").count()) === 1, "non si richiude col menu ⋯ aperto");
  await dentro(); await $panel(page, "#menubtn").click();
  await fuori();
  check(scen, !(await aperta()), "chiuso il menu, uscendo si richiude");
  // …e la lista «Da fare» aperta (il fuoco altrove)
  await passa(); await dentro();
  await $panel(page, ".hd .dfic").click();
  await $panel(page, ".dfpop").waitFor();
  await sfoca();
  await fuori();
  check(scen, (await aperta()) && (await $panel(page, ".dfpop").count()) === 1, "né con la lista «Da fare» aperta");
  await dentro();
  await page.keyboard.press("Escape");
  await fuori();
  check(scen, !(await aperta()), "chiusa la lista, si richiude");

  // ripassando: la stessa schermata, allo stesso punto
  await passa(); await dentro();
  await page.setViewportSize({ width: 1280, height: 620 });   // (una schermata che scorre)
  await $panel(page, '[data-seg="dimissioni"]').click();
  await page.waitForTimeout(200);
  const giu = await page.evaluate(() => { const bd = document.getElementById("psassist-host").shadowRoot.querySelector(".bd"); bd.scrollTop = 400; return bd.scrollTop; });
  await sfoca();
  await fuori();
  check(scen, !(await aperta()), "(uscita dalle Dimissioni scorse in giù: si richiude)");
  await passa();
  const torna = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    return { dim: r.querySelectorAll(".drow").length, top: r.querySelector(".bd")?.scrollTop };
  });
  check(scen, giu > 100 && torna.dim > 0 && Math.abs((torna.top || 0) - giu) <= 2,
    `ripassando si riapre dove eri: la stessa schermata (le Dimissioni), scorsa allo stesso punto (${giu} → ${torna.top}px)`);
  await fuori();
  await page.setViewportSize({ width: 1280, height: 900 });

  // la pill che ricompare sotto il mouse fermo non si riapre da sola
  await $panel(page, "#expand").click();   // un clic: aperta e fissata
  check(scen, (await $panel(page, "#pinpill[aria-pressed=true]").count()) === 1, "(un clic la apre fissata)");
  const cp = await centro("#pinpill");
  await page.mouse.move(cp.x, cp.y);
  await page.keyboard.press("Escape");
  await page.mouse.move(cp.x + 1, cp.y, { steps: 1 });
  await page.waitForTimeout(500);
  check(scen, !(await aperta()), "chiusa con Esc col mouse sulla pill: la pill che ricompare lì sotto non si riapre da sola");

  // aperta, la pill si trascina (e il trascinamento non è un tocco)
  await page.mouse.move(20, 880); await page.waitForTimeout(300);
  await passa();
  const p0 = await centro("#pinpill");
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.down();
  await page.mouse.move(p0.x - 300, p0.y + 200, { steps: 8 });
  await page.mouse.up();
  const p1 = await centro("#pinpill"), pos = await ls("pillpos.v1"), sx1 = (await $panel(page, "#pinpill").boundingBox()).x;
  check(scen, Math.abs(p1.x - (p0.x - 300)) <= 2 && Math.abs(p1.y - (p0.y + 200)) <= 2 && !!pos && (await $panel(page, "#pinpill[aria-pressed=false]").count()) === 1,
    `aperta, la pill si trascina e resta dove la lasci, senza fissarla (${Math.round(p0.x)},${Math.round(p0.y)} → ${Math.round(p1.x)},${Math.round(p1.y)})`);
  await fuori();
  // (la pill ridotta può portare accanto al nome cosa c'è di nuovo: stessa posizione = stesso bordo sinistro)
  check(scen, !(await aperta()) && Math.abs((await $panel(page, "#expand").boundingBox()).x - sx1) <= 2, "e ridotta è lì");

  // affiancata in alto a destra, la pill sopra la finestra non copre ⋯ e —
  await page.evaluate(() => { localStorage.setItem("psassist:win.v1", JSON.stringify({ x: 0.63, y: 0.02, w: 0.36, h: 0.96 })); localStorage.removeItem("psassist:pillpos.v1"); });
  await page.reload();
  await page.waitForSelector("#psassist-host #expand", { state: "attached" });
  await $panel(page, "#expand").click();
  await page.waitForSelector("#psassist-host .card", { state: "attached" });
  const scoperti = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    return ["#menubtn", "#collapse"].map((sel) => { const b = r.querySelector(sel).getBoundingClientRect(); return r.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest(sel) != null; });
  });
  check(scen, scoperti.every(Boolean), `affiancata in alto, la pill sopra la finestra lascia scoperti ⋯ e — (${scoperti.join(", ")})`);
  await shot(page, "passaggio-affiancata");
  await $panel(page, "#menubtn").click();
  check(scen, (await $panel(page, ".menu").count()) === 1, "e il menu ⋯ si apre");
  await context.close();
}

async function scenarioHomePills(browser) {
  const scen = "home";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  // visit patient A, then a second episode: both become pills
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  check(scen, (await $panel(page, '[data-seg="esiti"].on').count()) === 1,
    "su una pagina paziente si apre sugli Esiti, non sull'elenco");
  check(scen, (await $panel(page, "#q").count()) === 0, "e non sulle Richieste: ordinare è un tocco più in là");
  // una cosa da fare per questo paziente: nell'elenco comparirà accanto al nome
  await $panel(page, ".hd .dfic").click();
  await $panel(page, "#dfin").fill("allergico a penicillina, rivalutare");
  await $panel(page, "#dfin").press("Enter");
  await page.keyboard.press("Escape");

  await page.goto(mock.patientUrl.replace("999001", "999002"));
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, "#back").click(); // to Home
  await shot(page, scen + "-lista");
  const righe = page.locator("#psassist-host .pzrow");
  const alta = (await righe.first().boundingBox()).height;
  check(scen, alta >= 40 && alta <= 48, `una riga per paziente, non una scheda (${Math.round(alta)}px)`);
  const cards = (await righe.allInnerTexts()).map((t) => t.replace(/\s+/g, " "));
  check(scen, cards.length === 2, `due pazienti conosciuti (got ${cards.length})`);
  check(scen, /\bqui\b/.test(await righe.first().getAttribute("class")), "il paziente della pagina è il primo, segnato");
  // I due episodi del simulatore si chiamano uguali: le ultime cifre
  // dell'episodio li distinguono, e il ⚠ dice di fare attenzione.
  check(scen, /ROSSI MARIO · …9002/.test(cards[0]) && /ROSSI MARIO · …9001/.test(cards[1]),
    `stesso nome: si distinguono dalle ultime cifre dell'episodio (got: ${cards.map((c) => c.slice(0, 26)).join(" | ")})`);
  check(scen, (await page.locator("#psassist-host .pzrow .stom").count()) === 2, "e portano il ⚠ dello stesso cognome");
  const tip = (await righe.nth(1).locator(".pzapri").getAttribute("aria-label")) || "";
  check(scen, /episodio 999001 · aperto (ieri )?\d\d:\d\d/.test(tip), `la voce dice episodio e ora di apertura (got: ${tip.slice(0, 80)})`);
  // I due episodi del simulatore hanno lo stesso nome e nessun codice fiscale:
  // per il programma potrebbero essere due persone. «Da fare» è per EPISODIO:
  // il conto sta solo sulla riga di chi l'ha avuto, mai sull'omonimo.
  const post = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".pzrow")]
    .map((r) => `${r.querySelector(".pzapri")?.getAttribute("data-ep")}:${r.querySelector(".dfic b")?.textContent || ""}`));
  check(scen, post.join(" | ") === "999002: | 999001:1",
    `due pazienti con lo stesso nome: «Da fare» solo su quello giusto, per episodio (got: ${post.join(" | ")})`);
  check(scen, (await righe.first().boundingBox()).height <= 48, "e la riga resta una riga");
  // la ✕ per toglierlo dall'elenco compare solo passandoci sopra
  const opacitaX = () => page.evaluate(() => getComputedStyle(document.getElementById("psassist-host").shadowRoot.querySelectorAll(".pzrow .pzx")[1]).opacity);
  await page.mouse.move(5, 5);
  const primaX = await opacitaX();
  await righe.nth(1).hover();
  check(scen, primaX === "0" && (await opacitaX()) === "1", `la ✕ compare solo sulla riga sotto il mouse (${primaX} → ${await opacitaX()})`);

  // Tanti pazienti senza posto: la lista si ferma a poco meno di metà e
  // scorre dentro; la stanza, sotto, tiene il resto
  const tanti = await page.evaluate(() => {
    const k = "psassist:patients.v1", l = JSON.parse(localStorage.getItem(k) || "[]");
    for (let i = 0; i < 14; i++) l.push({ ep: String(800100 + i), name: `PAZIENTE PROVA${String.fromCharCode(65 + i)}`, url: location.href, ts: Date.now() - (i + 2) * 60e3 });
    localStorage.setItem(k, JSON.stringify(l));
    return l.length;
  });
  await page.reload();
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, "#back").click();
  await $panel(page, ".pzcoda").waitFor();
  const misura = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot, c = r.querySelector(".pzcoda"), u = r.querySelector(".pzunita"), m = r.querySelector(".stmap");
    return { lista: Math.round(c.getBoundingClientRect().height), tutto: Math.round(u.getBoundingClientRect().height), scorre: c.scrollHeight > c.clientHeight + 1,
             stanza: Math.round(m.getBoundingClientRect().height), righe: c.querySelectorAll(".pzrow").length,
             accanto: c.getBoundingClientRect().left >= m.getBoundingClientRect().right - 1 };
  });
  // (pannello largo: la lista è una colonna accanto alla mappa, che tiene tutta l'altezza)
  check(scen, misura.righe === tanti && misura.scorre && (misura.accanto ? misura.stanza >= misura.tutto - 2 : misura.lista <= misura.tutto * 0.46 && misura.stanza >= misura.tutto * 0.4),
    `tanti in lista: la lista si ferma a poco meno di metà e scorre dentro, la stanza tiene il resto (${JSON.stringify(misura)})`);
  await page.evaluate(() => {
    const k = "psassist:patients.v1";
    localStorage.setItem(k, JSON.stringify(JSON.parse(localStorage.getItem(k)).filter((p) => !/^8001/.test(p.ep))));
  });
  await page.reload();
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, "#back").click();
  await $panel(page, ".pzcoda").waitFor();

  // picking another patient LOADS HIS PAGE (never shows his data from here):
  // un tocco sulla riga porta ai suoi Esiti. «Richieste» sulla riga non c'è
  // più — ordinare è un tocco più in là, sulla sua pagina.
  check(scen, (await page.locator('#psassist-host .pzrow [data-go="richieste"]').count()) === 0, "sulla riga niente «Richieste»");
  await page.locator("#psassist-host .pzrow:not(.qui) .pzapri").click();
  await page.waitForFunction(() => /EPISODIO_ID=999001/.test(location.href), { timeout: 15000 });
  await page.waitForSelector("#psassist-host", { state: "attached" });
  check(scen, /999001/.test(await $panel(page, ".hd .sub").innerText()), "siamo sulla pagina di quel paziente");
  check(scen, (await $panel(page, '[data-seg="esiti"].on').count()) === 1, "e si apre sui suoi Esiti");

  // the panel never carries another patient's selection across
  check(scen, (await page.locator("#psassist-host .selbar").count()) === 0, "nessuna selezione trascinata da un paziente all'altro");
  await context.close();
}

// I Pazienti, una vista sola: sopra la lista di chi non ha ancora un posto,
// sotto la stanza. La stanza si disegna una volta (letti, aree, nomi), poi si
// portano i pazienti al loro posto — dalla lista alla stanza, e indietro.
// Tutto col mouse vero, come il medico: premi, trascini a passi, lasci. Ogni
// spostamento si annulla; «Sposta in…» fa lo stesso senza trascinare (tasto
// destro, tastiera, o il ▾ della riga). La pianta è una griglia di celle
// uguali: a qualunque misura della finestra niente si sovrappone.
async function scenarioStanza(browser) {
  const scen = "stanza";
  const mock = createMock({});
  // si disegna come al lavoro: la finestra al centro, all'85%
  const { context, page } = await newPage(browser, mock, { finestra: "centro" });
  const ep2 = mock.patientUrl.replace("999001", "999002");
  const giu = async (da) => {
    const b = await da.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    return b;
  };
  const trascina = async (da, dx, dy) => {
    const b = await giu(da);
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(150);
  };
  const portaSu = async (da, a) => {
    const s = await da.boundingBox(), t = await a.boundingBox();
    await trascina(da, t.x + t.width / 2 - (s.x + s.width / 2), t.y + t.height / 2 - (s.y + s.height / 2));
  };
  const chip = (dove, ep) => $panel(page, `${dove} .stp[data-stp="${ep}"]`);
  // la riga di un paziente che non ha un posto (in Mappa la lista ha solo loro; in Lista c'è anche chi ha un posto: .haposto)
  const modo = async (m) => { await $panel(page, `[data-modo="${m}"]`).click(); await page.waitForTimeout(150); };
  const riga = (ep) => $panel(page, `.pzcoda .pzrow[data-riga="${ep}"]:not(.haposto)`);
  const righe = () => page.locator("#psassist-host .pzcoda .pzrow:not(.haposto)").count();
  // nessuno si perde: chi non è nella stanza è nella lista
  const tutti = async () => (await page.locator("#psassist-host .stmap .stp").count()) + (await righe()) === 2;
  const avviso = async () => ((await $panel(page, ".stsnack").count()) ? (await $panel(page, ".stsnack span").innerText()) : "");
  const archivio = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem("psassist:" + k) || "null"), k);
  // letti e aree per nome: l'id sta nella stanza salvata
  const id = async (nome) => { const s = await archivio("stanza.ps.v1"); return [...s.letti, ...s.aree].find((o) => o.nome === nome)?.id; };
  const letto = async (nome) => $panel(page, `[data-letto="${await id(nome)}"]`);
  // corregge a mano i pazienti salvati: come se il tempo fosse passato
  const ritocca = (ep, campi) => page.evaluate(([ep, campi]) => {
    const l = JSON.parse(localStorage.getItem("psassist:patients.v1") || "[]");
    for (const p of l) if (!ep || p.ep === ep) Object.assign(p, campi);
    localStorage.setItem("psassist:patients.v1", JSON.stringify(l));
  }, [ep, campi]);
  const aiPazienti = async (sel) => {
    await page.waitForSelector("#psassist-host", { state: "attached" });
    await $panel(page, "#back").click();
    await $panel(page, sel).waitFor({ timeout: 10000 });
  };
  const alleStanze = () => aiPazienti(".stmap");
  // Affianca (la pagina riletta si apre sul paziente: di nuovo ai Pazienti)
  const affiancaQui = async () => { await affianca(page); if (!(await $panel(page, ".stmap").count())) await aiPazienti(".stmap"); };
  const stile = (sel, prop, pseudo) => page.evaluate(([s, p, ps]) => {
    const el = document.getElementById("psassist-host").shadowRoot.querySelector(s);
    return el ? getComputedStyle(el, ps || null)[p] : null;
  }, [sel, prop, pseudo]);
  const alta = async (sel) => Math.round((await $panel(page, sel).boundingBox()).height);
  const box = (sel) => $panel(page, sel).boundingBox();
  // nessun letto e nessuna area si sovrappone (i rettangoli veri, sullo schermo)
  const sovrapposti = () => page.evaluate(() => {
    const r = [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".stmap [data-letto], .stmap [data-area]")].map((el) => el.getBoundingClientRect());
    let n = 0;
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
      const a = r[i], b = r[j];
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) n++;
    }
    return { oggetti: r.length, n, w: Math.round(Math.min(...r.map((x) => x.width))) };
  });
  const menu = async (voce) => { await $panel(page, "#menubtn").click(); await $panel(page, voce).click(); };
  const fuocoSu = () => page.evaluate(() => {
    const a = document.getElementById("psassist-host").shadowRoot.activeElement;
    return a ? a.getAttribute("data-stp") || a.closest?.(".pzrow")?.getAttribute("data-riga") || a.id || a.className : "";
  });

  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await page.goto(ep2);
  await aiPazienti(".pzunita");
  // il tabellone: le mappe sopra, la lista sotto
  const bl = await box(".pzcoda"), bm = await box(".stmap");
  check(scen, (await page.locator("#psassist-host [data-pazvista], #psassist-host .stseg").count()) === 0 && !!bl && !!bm && (bm.y + bm.height <= bl.y + 1 || bm.x + bm.width <= bl.x + 1),
    "il tabellone: la mappa, e sotto (o accanto, se il pannello è largo) la lista");
  check(scen, (await $panel(page, ".stazioni").count()) === 0, "fuori da Modifica, nella fila delle schede nessun comando della stanza");
  const fila0 = await alta(".seg");
  await $panel(page, "#menubtn").click();
  check(scen, /Modifica la stanza/.test(await $panel(page, "#stmodmenu").innerText()), "il menu ⋯ offre «Modifica la stanza»");
  await $panel(page, "#menubtn").click();
  // Senza una stanza salvata, quella del PS, dallo schizzo del medico: da
  // sinistra OBI 1·2·3·4, OSS 1·2 sopra OSS 4·3, la Sala attesa alta a
  // destra; la Sala attesa 2 sotto l'OBI. Le stanze divise da spazio vuoto.
  const pianta = () => page.evaluate(() => Object.fromEntries([...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".stmap [data-letto], .stmap [data-area]")]
    .map((el) => { const r = el.getBoundingClientRect(); return [el.querySelector(".stname").textContent, { x: r.left, y: r.top, r: r.right, b: r.bottom }]; })));
  const p0 = await pianta();
  check(scen, Object.keys(p0).sort().join() === "OBI 1,OBI 2,OBI 3,OBI 4,OSS 1,OSS 2,OSS 3,OSS 4,Sala attesa,Sala attesa 2"
    && (await $panel(page, ".stbed").count()) === 8 && (await $panel(page, ".starea").count()) === 2 && (await archivio("stanza.ps.v1")) === null,
    `senza una stanza salvata, quella del PS: 8 letti e 2 aree, non ancora salvata (got: ${Object.keys(p0).join(", ")})`);
  const inFila = (...n) => n.every((k, i) => !i || (Math.abs(p0[k].y - p0[n[0]].y) < 1 && p0[k].x > p0[n[i - 1]].r));
  const sotto = (a, b) => Math.abs(p0[a].x - p0[b].x) < 1 && p0[b].y > p0[a].b;
  const fraLetti = p0["OBI 2"].x - p0["OBI 1"].r, fraStanze = [p0["OSS 1"].x - p0["OBI 4"].r, p0["Sala attesa"].x - p0["OSS 2"].r];
  check(scen, inFila("OBI 1", "OBI 2", "OBI 3", "OBI 4", "OSS 1", "OSS 2") && sotto("OSS 1", "OSS 4") && sotto("OSS 2", "OSS 3")
    && Math.abs(p0["Sala attesa"].y - p0["OBI 1"].y) < 1 && p0["Sala attesa"].b > p0["OSS 3"].b && Math.abs(p0["Sala attesa 2"].b - p0["Sala attesa"].b) < 1
    && Math.abs(p0["Sala attesa 2"].x - p0["OBI 1"].x) < 1 && Math.abs(p0["Sala attesa 2"].r - p0["OBI 4"].r) < 1 && p0["Sala attesa 2"].y > p0["OBI 4"].b
    && fraStanze.every((g) => Math.abs(g - fraStanze[0]) < 1 && g > 5 * fraLetti),
    `come nel PS: OBI 1·2·3·4, OSS 1·2 sopra 4·3, Sala attesa a destra, Sala attesa 2 sotto l'OBI; fra le stanze spazio vuoto (${Math.round(fraLetti)} → ${fraStanze.map(Math.round).join(", ")}px)`);
  // all'85% ci sta tutta, senza scorrere (anche con la lista sopra); affiancata e alla misura minima niente si sovrappone
  const scorre = () => page.evaluate(() => { const c = document.getElementById("psassist-host").shadowRoot.querySelector(".stcanvas"); return c.scrollWidth > c.clientWidth + 1 || c.scrollHeight > c.clientHeight + 1; });
  const b85 = await sovrapposti();
  check(scen, b85.oggetti === 10 && b85.n === 0 && !(await scorre()), `all'85% la stanza del PS ci sta tutta sotto la lista, senza scorrere, e nessuno sopra un altro (${b85.n}; il letto ${b85.w}px)`);
  await affiancaQui();
  const bAff = await sovrapposti();
  check(scen, bAff.oggetti === 10 && bAff.n === 0, `«Affianca a destra»: nessuno sopra un altro (${bAff.n}; il più stretto ${bAff.w}px)`);
  const rsz0 = await $panel(page, "#rsz").boundingBox();
  await page.mouse.move(rsz0.x + rsz0.width / 2, rsz0.y + rsz0.height / 2);
  await page.mouse.down();
  await page.mouse.move(rsz0.x - 700, rsz0.y - 900, { steps: 8 });
  await page.mouse.up();
  const bMin = await sovrapposti(), wMin0 = await $panel(page, ".card").boundingBox();
  check(scen, wMin0.width <= 382 && bMin.oggetti === 10 && bMin.n === 0, `alla misura minima (${Math.round(wMin0.width)}×${Math.round(wMin0.height)}): nessuno sopra un altro (${bMin.n})`);
  await alCentro(page);
  check(scen, (await $panel(page, ".ststato").count()) === 0 && (await $panel(page, ".stazioni").count()) === 0,
    "niente riga di suggerimenti sopra la mappa, niente comandi nelle schede");
  const fila1 = await alta(".seg");
  check(scen, (await righe()) === 2 && (await $panel(page, ".stmap .stp").count()) === 0, "tutti e due i pazienti aspettano nella lista: nessuno ha ancora un posto");
  const prima = $panel(page, ".pzcoda .pzrow").first();
  check(scen, (await prima.getAttribute("data-riga")) === "999002" && (await prima.getAttribute("class")).includes("qui"),
    "il paziente di questa pagina è il primo della lista, segnato");
  check(scen, (await page.locator("#psassist-host .stp[data-go]").count()) === 0 && (await page.locator('#psassist-host .pzrow [data-go="richieste"], #psassist-host .pzric').count()) === 0,
    "un paziente trascinabile non è un [data-go]; e sulla riga niente più «Richieste»");
  const nomi = (await page.locator("#psassist-host .pzcoda .pznm").allInnerTexts()).map((t) => t.replace(/\s+/g, " "));
  check(scen, nomi.some((n) => /ROSSI MARIO · …9001/.test(n)) && nomi.some((n) => /ROSSI MARIO · …9002/.test(n)) && nomi.every((n) => n.includes("⚠")),
    `omonimi: ⚠, nome intero e le ultime cifre dell'episodio (got: ${nomi.join(" | ")})`);
  check(scen, !/visto/.test(await $panel(page, ".stmap").innerText()), "sulla mappa niente «visto … fa» (lo dice la lista)");

  // Modifica: + Letto, + Sedia, + Area e Fine; la pianta intera, coi puntini, e la lista si toglie di mezzo
  await menu("#stmodmenu");
  check(scen, (await page.locator("#psassist-host .stazioni button").evaluateAll((l) => l.map((b) => b.id).join())) === "stpiuletto,stpiusedia,stpiuarea,stfine"
    && (await $panel(page, "#stfine.pri").count()) === 1 && (await $panel(page, ".stazioni .pri").count()) === 1,
    "in Modifica, in fondo alla fila delle schede: + Letto, + Sedia, + Area e Fine (solo Fine in blu)");
  check(scen, await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.id === "stpiuletto"), "e il fuoco va su + Letto");
  check(scen, (await $panel(page, ".pzcoda, .pzpiede, .pzfiltro").count()) === 0 && (await $panel(page, ".stmap.edit").count()) === 1,
    "in Modifica la lista (e gli archiviati) si tolgono di mezzo: si vede tutta la pianta");
  const fila2 = await alta(".seg");
  check(scen, fila0 === fila1 && fila1 === fila2 && (await alta(".stazioni")) === 32,
    `la fila delle schede non cambia altezza entrando in Modifica (${fila0}, ${fila1}, ${fila2}px)`);
  const griglia = () => stile(".stplan", "backgroundImage");
  check(scen, /radial-gradient/.test(await griglia()), "in Modifica la pianta mostra i puntini");
  // la barra non va mai a capo, nemmeno nella colonna stretta di «Affianca» (a 1280 e a 1366)
  for (const larga of [1280, 1366]) {
    await page.setViewportSize({ width: larga, height: larga === 1366 ? 768 : 900 });
    await affiancaQui();
    await menu("#stmodmenu");   // (la pagina riletta: di nuovo in Modifica)
    const barra = await page.evaluate(() => {
      const r = document.getElementById("psassist-host").shadowRoot, s = r.querySelector(".seg.modifica").getBoundingClientRect();
      const b = [...r.querySelectorAll(".stazioni button")].map((x) => x.getBoundingClientRect());
      return { righe: new Set(b.map((x) => Math.round(x.top))).size, dentro: b.every((x) => x.left >= s.left && x.right <= s.right + 0.5), w: Math.round(s.width) };
    });
    check(scen, barra.righe === 1 && barra.dentro && (await alta(".seg")) === fila2 && (await alta(".stazioni")) === 32,
      `«Affianca» a ${larga}: + Letto, + Sedia, + Area e Fine su una riga, dentro la colonna (${barra.w}px)`);
    await alCentro(page);
  }
  await page.setViewportSize({ width: 1280, height: 900 });

  // + Sedia: un letto più piccolo (4 × 3 celle), col nome che segue «Sedia 1, 2…»; il
  // primo cambiamento salva la stanza del PS, con le sue celle
  await $panel(page, "#stpiusedia").click();
  await $panel(page, ".stnomein").press("Enter");
  const s0 = await archivio("stanza.ps.v1"), sedia = s0.letti.find((l) => l.forma === "sedia");
  check(scen, s0.letti.filter((l) => !l.forma).map((l) => `${l.nome} ${l.c},${l.r}`).join(" · ") === "OBI 1 0,0 · OBI 2 5,0 · OBI 3 10,0 · OBI 4 15,0 · OSS 1 22,0 · OSS 2 27,0 · OSS 3 27,4 · OSS 4 22,4"
    && s0.aree.map((a) => `${a.nome} ${a.c},${a.r} ${a.w}×${a.h}`).join(" · ") === "Sala attesa 34,0 6×11 · Sala attesa 2 0,6 20×5",
    "al primo cambiamento la stanza del PS si salva, celle intere sulla griglia");
  const uM = (await $panel(page, ".stplan").boundingBox()).width / 40;
  const sediaEl = $panel(page, `[data-letto="${sedia?.id}"]`), sb0 = await sediaEl.boundingBox();
  check(scen, sedia?.nome === "Sedia 1" && Object.keys(sedia).sort().join() === "c,forma,id,nome,r" && `${sedia.c},${sedia.r}` === "21,9"
    && Math.abs(sb0.width - (4 * uM - 6)) < 1.5 && Math.abs(sb0.height - (3 * uM - 6)) < 1.5 && (await sediaEl.getAttribute("class")).includes("stbed sedia"),
    `+ Sedia: «Sedia 1», 4 × 3 celle, nel primo posto libero (got: ${JSON.stringify(sedia)}, ${Math.round(sb0.width)}×${Math.round(sb0.height)}px)`);
  check(scen, (await sovrapposti()).n === 0 && (await sediaEl.locator("svg.stglifo").getAttribute("viewBox")) === "0 0 20 20" && await sediaEl.locator("svg.stglifo").isVisible()
    && (await $panel(page, '[data-letto="obi1"] svg.stglifo').getAttribute("viewBox")) === "0 0 30 20",
    "la sedia vuota: il suo nome e una sedia accennata (non un letto); niente sopra un altro");
  await $panel(page, "#stfine").click();
  check(scen, (await righe()) === 2 && (await $panel(page, ".stmap.edit").count()) === 0, "con Fine la lista torna, sopra la stanza");

  // la sedia tiene un paziente, come un letto: «Sposta in…» (tasto destro sulla riga) la mette fra i letti vuoti, per nome
  await riga("999001").click({ button: "right" });
  await $panel(page, ".stmenu").waitFor();
  const vociS = (await page.locator("#psassist-host .stmenu .stmi").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  check(scen, vociS.join(" | ") === "OBI 1 vuoto | OBI 2 vuoto | OBI 3 vuoto | OBI 4 vuoto | OSS 1 vuoto | OSS 2 vuoto | OSS 3 vuoto | OSS 4 vuoto | Sedia 1 vuoto | Sala attesa | Sala attesa 2 | Da fare… | Togli dall'elenco",
    `tasto destro su una riga: «Sposta in…», letti e sedie vuoti per nome, poi le aree; «Rimetti in lista» no, ci sta già (got: ${vociS.join(" | ")})`);
  const hl = await alta(".pzcoda"), hm = await alta(".stcanvas");
  await $panel(page, `.stmenu [data-dove="letto:${sedia.id}"]`).click();
  check(scen, (await chip(`[data-letto="${sedia.id}"]`, "999001").count()) === 1 && /^ROSSI MARIO · …9001 in Sedia 1$/.test(await avviso())
    && (await riga("999001").count()) === 0 && (await righe()) === 1,
    `scelta «Sedia 1», ci va (got: ${await avviso()})`);
  check(scen, (await $panel(page, '.pzrow.haposto[data-riga="999001"]').count()) === 0 && hl > 0 && hm > 0, "in Mappa la sua riga se ne va dalla lista: è sulla mappa");
  await modo("lista");
  check(scen, (await $panel(page, '.pzrow.haposto[data-riga="999001"] .pzposto').innerText()) === "Sedia 1", "in Lista c'è, col posto");
  await modo("mappa");
  await portaSu(riga("999002"), sediaEl);
  check(scen, (await chip(`[data-letto="${sedia.id}"]`, "999002").count()) === 1 && (await riga("999001").count()) === 1
    && /^ROSSI MARIO · …9002 in Sedia 1 · ROSSI MARIO · …9001 senza posto$/.test(await avviso()),
    `trascinato dalla lista sulla sedia occupata: il nuovo ci si siede, chi c'era resta senza posto (got: ${await avviso()})`);
  await riga("999001").click({ button: "right" });
  await $panel(page, ".stmenu").waitFor();
  const vociO = (await page.locator("#psassist-host .stmenu .stmi").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  check(scen, vociO[8] === "Sedia 1 al posto di ROSSI MARIO · …9002" && vociO.slice(0, 8).every((v) => / vuoto$/.test(v)),
    `e occupata sta con i letti occupati (got: ${vociO[8]})`);
  await page.keyboard.press("Escape");
  // un tocco dovunque sul posto occupato apre il paziente; trascinato da dovunque, il paziente si sposta
  const sb = await sediaEl.boundingBox();
  await page.mouse.click(sb.x + 5, sb.y + sb.height - 5);
  await $panel(page, '[data-seg="esiti"].on').waitFor({ timeout: 5000 }).catch(() => {});
  check(scen, (await $panel(page, '[data-seg="esiti"].on').count()) === 1, "un tocco sull'angolo della sedia occupata apre il paziente (i suoi Esiti)");
  await $panel(page, "#back").click();
  await $panel(page, ".stmap").waitFor({ timeout: 10000 });
  const sb2 = await sediaEl.boundingBox(), ob = await $panel(page, '[data-letto="obi1"]').boundingBox();
  await page.mouse.move(sb2.x + 5, sb2.y + sb2.height - 5);
  await page.mouse.down();
  await page.mouse.move(ob.x + ob.width / 2, ob.y + ob.height / 2, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  check(scen, (await chip('[data-letto="obi1"]', "999002").count()) === 1, "preso dall'angolo della sedia, il paziente va in OBI 1");
  await $panel(page, ".stannulla").click();
  await page.reload();
  await alleStanze();
  check(scen, (await chip(`[data-letto="${sedia.id}"]`, "999002").count()) === 1 && (await sediaEl.getAttribute("class")).includes("sedia"),
    "ricaricando la sedia resta, col suo paziente");

  // svuotata apposta, la stanza resta vuota, con l'invito a disegnarla o a
  // riprendere quella del PS — sotto la lista; una stanza salvata, anche di un letto solo, resta quella
  await page.evaluate(() => localStorage.setItem("psassist:stanza.ps.v1", JSON.stringify({ letti: [], aree: [] })));
  await page.reload();
  await alleStanze();
  const vuota = await box(".stvuota"), lista0 = await box(".pzcoda");
  check(scen, (await $panel(page, ".stbed").count()) === 0 && !!vuota && (await righe()) === 2 && (vuota.y + vuota.height <= lista0.y + 1 || vuota.x + vuota.width <= lista0.x + 1)
    && /La stanza è vuota/.test(await $panel(page, ".stvuota").innerText()),
    "una stanza svuotata resta vuota, con l'invito, sopra la lista (e chi era sulla sedia resta senza posto)");
  await $panel(page, "#stpianta").click();
  await page.waitForTimeout(150);
  check(scen, (await $panel(page, ".stbed").count()) === 8 && (await $panel(page, ".starea").count()) === 2 && (await $panel(page, ".stvuota").count()) === 0,
    "«riprendi la pianta del PS» la rimette");
  await page.evaluate(() => localStorage.setItem("psassist:stanza.ps.v1", JSON.stringify({ letti: [{ id: "uno", c: 0, r: 0, nome: "Letto 1" }], aree: [] })));
  await page.reload();
  await alleStanze();
  check(scen, (await $panel(page, ".stbed").count()) === 1 && (await $panel(page, ".starea").count()) === 0 && (await archivio("stanza.ps.v1")).letti.length === 1,
    "una stanza salvata non si sostituisce: un letto solo, e resta quello");
  await menu("#stmodmenu");
  await $panel(page, ".stbed .stname").click();
  await $panel(page, ".stnomein").fill("Box 1");
  await $panel(page, ".stnomein").press("Enter");
  check(scen, (await $panel(page, ".stbed .stname").textContent()) === "Box 1", "un tocco sul nome lo rende scrivibile: Box 1");
  // In Modifica la pianta intera (40 celle); fuori, solo il pezzo disegnato: la stanza piccola riempie la mappa
  const lettoM = await $panel(page, ".stbed").boundingBox(), piantaM = await $panel(page, ".stplan").boundingBox();
  const cella = (lettoM.width + 6) / 5;
  check(scen, Math.abs(piantaM.width / cella - 40) < 0.5, `in Modifica la pianta è intera: 40 celle (${Math.round(piantaM.width)}px, cella ${cella.toFixed(1)}px)`);
  await $panel(page, "#stfine").click();
  check(scen, !/radial-gradient/.test(await griglia()), "fuori da Modifica i puntini spariscono");
  const lettoN = await $panel(page, ".stbed").boundingBox(), piantaN = await $panel(page, ".stplan").boundingBox();
  check(scen, lettoN.width > lettoM.width * 1.5 && Math.abs(piantaN.width / ((lettoN.width + 6) / 5) - 5) < 0.5,
    `fuori da Modifica solo il pezzo disegnato, e il letto viene grande (${Math.round(lettoM.width)} → ${Math.round(lettoN.width)}px)`);

  // dal menu ⋯ si torna in Modifica, e il menu si chiude
  await menu("#stmodmenu");
  check(scen, (await $panel(page, ".menu").count()) === 0 && (await $panel(page, "#stfine").count()) === 1, "⋯ → «Modifica la stanza»: si torna a disegnare, e il menu si chiude");
  // il letto nuovo si battezza subito; Esc tiene il nome proposto
  await $panel(page, "#stpiuletto").click();
  await $panel(page, ".stnomein").press("Escape");
  check(scen, (await $panel(page, ".stnomein").count()) === 0 && (await archivio("stanza.ps.v1")).letti[1]?.nome === "Box 2", "Esc lascia il nome proposto: «Box 2»");
  for (let k = 0; k < 4; k++) {
    await $panel(page, "#stpiuletto").click();
    await $panel(page, ".stnomein").press("Enter");
  }
  await $panel(page, "#stpiuarea").click();
  await $panel(page, ".stnomein").fill("Corridoio");
  await $panel(page, ".stnomein").press("Enter");
  check(scen, (await $panel(page, ".starea .stname").textContent()) === "Corridoio", "l'area nasce e si chiama Corridoio");
  check(scen, (await archivio("stanza.ps.v1")).letti.map((l) => l.nome).join() === "Box 1,Box 2,Box 3,Box 4,Box 5,Box 6",
    "il nome proposto segue l'ultimo: dopo «Box 1» vengono «Box 2», «Box 3»…");
  const s1 = await archivio("stanza.ps.v1");
  check(scen, s1.letti.map((l) => `${l.c},${l.r}`).join(" ") === "0,0 6,0 12,0 18,0 24,0 30,0" && s1.aree.map((a) => `${a.c},${a.r} ${a.w}×${a.h}`).join() === "0,5 8×5",
    `+ Letto e + Area: il primo posto libero, riga per riga, con una cella d'aria (got: ${s1.letti.map((l) => `${l.c},${l.r}`).join(" ")} | ${s1.aree.map((a) => `${a.c},${a.r} ${a.w}×${a.h}`).join()})`);
  check(scen, s1.letti.every((l) => Object.keys(l).sort().join() === "c,id,nome,r"),
    `si salvano celle intere, e nient'altro (got: ${Object.keys(s1.letti[0]).join(",")})`);
  check(scen, (await sovrapposti()).n === 0, "l'area nuova trova un posto libero, non sopra un letto");
  // la × solo sull'oggetto scelto o sotto il mouse; niente più ↻
  await page.mouse.move(5, 5);
  check(scen, (await stile(".stbed .stx", "opacity")) === "0" && (await stile(".starea .stx", "opacity")) === "1" && (await $panel(page, ".strot").count()) === 0,
    "la × solo sull'oggetto scelto (l'area appena fatta), e nessun ↻");
  const u = (await $panel(page, ".stplan").boundingBox()).width / 40;
  await $panel(page, ".starea").hover();
  await trascina($panel(page, ".starea .strsz"), 2 * u + 3, u + 3);
  const a2 = (await archivio("stanza.ps.v1")).aree[0];
  check(scen, a2.w === 10 && a2.h === 6, `l'area si allarga dall'angolo, di cella in cella (8×5 → ${a2.w}×${a2.h})`);
  // un letto si sposta di cella in cella: dove lo lasci, sulla griglia
  await trascina(await letto("Box 6"), 2.4 * u, 6.4 * u);
  const l5 = (await archivio("stanza.ps.v1")).letti.find((l) => l.nome === "Box 6");
  const b5 = await (await letto("Box 6")).boundingBox(), pm = await $panel(page, ".stplan").boundingBox();
  check(scen, l5.c === 32 && l5.r === 6 && Math.abs(b5.x - pm.x - (32 * u + 3)) < 1.5 && Math.abs(b5.y - pm.y - (6 * u + 3)) < 1.5,
    `un letto si sposta di cella in cella (30,0 → ${l5.c},${l5.r})`);
  // sopra un altro non ci sta: rosso mentre lo porti, e lasciato lì torna dov'era
  const l2 = await letto("Box 2"), b2 = await l2.boundingBox(), b1 = await (await letto("Box 1")).boundingBox();
  await giu(l2);
  await page.mouse.move(b1.x + b1.width / 2 + 5, b1.y + b1.height / 2, { steps: 10 });
  const rosso = (await l2.getAttribute("class")).includes("bad");
  await page.mouse.up();
  await page.waitForTimeout(150);
  const b2dopo = await (await letto("Box 2")).boundingBox(), l2s = (await archivio("stanza.ps.v1")).letti.find((l) => l.nome === "Box 2");
  check(scen, rosso && Math.abs(b2dopo.x - b2.x) < 1 && Math.abs(b2dopo.y - b2.y) < 1 && l2s.c === 6 && l2s.r === 0,
    "un letto lasciato sopra un altro: rosso mentre lo porti, e torna dov'era");
  await $panel(page, "#stfine").click();

  // a qualunque misura niente si sovrappone: all'85%, affiancata, alla misura minima
  const s85 = await sovrapposti();
  check(scen, s85.oggetti === 7 && s85.n === 0, `all'85%: 7 oggetti, nessuno sopra un altro (${s85.n})`);
  await affiancaQui();
  const sAff = await sovrapposti();
  check(scen, sAff.oggetti === 7 && sAff.n === 0, `«Affianca a destra»: nessuno sopra un altro (${sAff.n}; il più stretto ${sAff.w}px)`);
  // affiancata la mappa sta nel suo spazio, in scala: niente da scorrere di lato
  const tela = () => page.evaluate(() => { const c = document.getElementById("psassist-host").shadowRoot.querySelector(".stcanvas"); return c.scrollWidth - c.clientWidth; });
  const cellaAff = ((await (await letto("Box 1")).boundingBox()).width + 6) / 5;
  check(scen, cellaAff >= 19.5 && ((await tela()) <= 1 || cellaAff < 20.5), `affiancata la cella non scende sotto i 20px: o ci sta, o la mappa scorre di lato (cella ${cellaAff.toFixed(1)}px, ${await tela()}px da scorrere)`);
  const rsz = await $panel(page, "#rsz").boundingBox();
  await page.mouse.move(rsz.x + rsz.width / 2, rsz.y + rsz.height / 2);
  await page.mouse.down();
  await page.mouse.move(rsz.x - 700, rsz.y - 900, { steps: 8 });
  await page.mouse.up();
  const wMin = await $panel(page, ".card").boundingBox(), sMin = await sovrapposti();
  check(scen, wMin.width <= 382 && wMin.height <= 322 && sMin.oggetti === 7 && sMin.n === 0,
    `alla misura minima (${Math.round(wMin.width)}×${Math.round(wMin.height)}): nessuno sopra un altro (${sMin.n})`);
  await alCentro(page);

  // i pazienti al loro posto, trascinati dalla lista: uno nel letto, l'altro in corridoio.
  // Ogni riga che se ne va accorcia la lista, e la stanza cresce
  const cellaDi = async (nome) => ((await (await letto(nome)).boundingBox()).width + 6) / 5;
  const hl0 = await alta(".pzcoda"), hc0 = await alta(".stcanvas"), u0 = await cellaDi("Box 1");
  await portaSu(riga("999001"), await letto("Box 1"));
  check(scen, /^ROSSI MARIO · …9001 in Box 1$/.test(await avviso()), `ogni spostamento si può annullare (got: ${await avviso()})`);
  const hl1 = await alta(".pzcoda"), hc1 = await alta(".stcanvas"), u1 = await cellaDi("Box 1");
  const accanto = await page.evaluate(() => { const r = document.getElementById("psassist-host").shadowRoot; return r.querySelector(".pzcoda").getBoundingClientRect().left >= r.querySelector(".stmap").getBoundingClientRect().right - 1; });
  check(scen, (await riga("999001").count()) === 0 && (await righe()) === 1 && (accanto ? hl1 === hl0 : hl1 < hl0) && hc1 >= hc0 && u1 >= u0 - 0.5,
    `trascinato dalla lista su Box 1: la sua riga se ne va, la lista si accorcia e la stanza non cala (lista ${hl0} → ${hl1}px, stanza ${hc0} → ${hc1}px, cella ${u0.toFixed(1)} → ${u1.toFixed(1)}px)`);
  await portaSu(riga("999002"), $panel(page, ".starea"));
  check(scen, (await chip(".stbed", "999001").count()) === 1, "trascinato su Box 1, il paziente è nel letto");
  check(scen, (await $panel(page, ".pzcoda .pzrow").count()) === 0, "tutti al loro posto: la lista in Mappa è vuota");
  await modo("lista");
  check(scen, (await $panel(page, ".pzcoda .pzrow.haposto").count()) === 2, "in Lista li elenca tutti, col posto");
  await modo("mappa");
  // nel letto un cognome lungo va a capo invece di perdere l'iniziale
  await ritocca("999001", { name: "D'ALESSANDRO MARIO" });
  await page.reload();
  await aiPazienti(".stmap");
  const lungo = await page.evaluate(() => {
    const n = document.getElementById("psassist-host").shadowRoot.querySelector('.stbed .stp[data-stp="999001"] .stpn');
    const b = n.closest(".stp1").getBoundingClientRect();
    return { t: n.textContent.replace(/\u00A0/g, " ").trim(), tagliato: [...n.getClientRects()].some((x) => x.bottom > b.bottom + 0.5 || x.right > b.right + 0.5), righe: new Set([...n.getClientRects()].map((x) => Math.round(x.top))).size };
  });
  check(scen, lungo.t === "D'ALESSANDRO M." && !lungo.tagliato,
    `nel letto il nome lungo va a capo, intero, invece di perdere l'iniziale (got: ${JSON.stringify(lungo)})`);
  await ritocca("999001", { name: "ROSSI MARIO" });
  await page.reload();
  await aiPazienti(".stmap");
  check(scen, (await chip(".starea", "999002").count()) === 1, "e l'altro nell'area");
  check(scen, (await righe()) === 0 && await tutti(), "nessuno resta in lista, e nessuno si perde");
  const posti = JSON.stringify(await archivio("stanza.ps.posti.v1"));
  check(scen, /999001/.test(posti) && !/ROSSI/.test(posti), "si salvano gli episodi, mai i nomi");
  const lb1 = await (await letto("Box 1")).boundingBox();
  await page.mouse.move(lb1.x + lb1.width / 2, lb1.y + lb1.height / 2);
  await page.waitForSelector("#psassist-host .pzcarta", { timeout: 3000 }).catch(() => {});
  const titolo = (await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.querySelector(".pzcarta")?.textContent || "")).replace(/\s+/g, " ");
  check(scen, /ROSSI MARIO .*· Box 1/.test(titolo),
    `al passaggio del mouse sul letto: la scheda, chi è e dove sta (got: ${titolo})`);
  await page.mouse.move(2, 2);
  const vuoto = $panel(page, ".stbed:not(.occ)").first();
  const nomeVuoto = (await vuoto.locator(".stname").innerText()).trim(), nb = await vuoto.locator(".stname").boundingBox(), vb = await vuoto.boundingBox();
  check(scen, !!nomeVuoto && (await vuoto.innerText()).trim() === nomeVuoto && !(await vuoto.locator("svg.stglifo").isVisible())
    && Math.abs(nb.x + nb.width / 2 - (vb.x + vb.width / 2)) < 3 && Math.abs(nb.y + nb.height / 2 - (vb.y + vb.height / 2)) < 3
    && (await stile(".stbed:not(.occ)", "backgroundColor")) === "rgba(0, 0, 0, 0)" && (await stile(".stbed:not(.occ)", "borderTopStyle")) === "dashed"
    && (await stile(".stbed.occ", "backgroundColor")) === "rgb(255, 255, 255)" && (await stile(".stbed.occ", "borderTopStyle")) === "solid",
    `un letto vuoto: tratteggiato, il suo nome al centro e nient'altro, più quieto di uno occupato (bianco, bordo pieno) (got: «${nomeVuoto}»)`);

  // ricaricando resta tutto: nomi, posti
  await page.reload();
  await alleStanze();
  check(scen, (await (await letto("Box 1")).locator(".stname").textContent()) === "Box 1", "il nome del letto resta dopo il ricaricamento");
  check(scen, (await chip(".stbed", "999001").count()) === 1 && (await chip(".starea", "999002").count()) === 1, "e anche chi sta dove");

  // su un letto occupato il nuovo prende il letto, chi c'era torna in lista; si annulla.
  // Portando dalla stanza, in cima compare «Rimetti in lista» — anche a lista vuota
  await giu(chip(".starea", "999002"));
  const t0 = await (await letto("Box 1")).boundingBox(), cx = t0.x + t0.width / 2, cy = t0.y + t0.height / 2;
  await page.mouse.move(cx, cy, { steps: 12 });
  const etichetta = await $panel(page, ".stbed .stfuori").innerText().catch(() => "");
  const copia = await $panel(page, ".stghost").boundingBox(), nomeLetto = await (await letto("Box 1")).locator(".stname").boundingBox();
  const sopraNome = copia && nomeLetto && copia.x < nomeLetto.x + nomeLetto.width && nomeLetto.x < copia.x + copia.width && copia.y < nomeLetto.y + nomeLetto.height && nomeLetto.y < copia.y + copia.height;
  const striscia = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot, s = r.querySelector(".pzrimetti");
    const b = s.getBoundingClientRect();
    const copre = [...r.querySelectorAll(".stmap [data-letto], .stmap [data-area]")].map((el) => el.getBoundingClientRect())
      .filter((o) => o.left < b.right && b.left < o.right && o.top < b.bottom && b.top < o.bottom).length;
    return { vis: getComputedStyle(s).visibility, testo: s.textContent.trim(), top: Math.round(b.top - r.querySelector(".pzunita").getBoundingClientRect().top), copre };
  });
  check(scen, /^ROSSI MARIO · …9001 → senza posto$/.test(etichetta), `sopra un letto occupato: «… → senza posto» (got: ${etichetta})`);
  check(scen, striscia.vis === "visible" && striscia.testo === "Togli dal posto" && striscia.copre === 0,
    `portando un paziente dalla stanza, in fondo compare «Togli dal posto», senza coprire letti o aree (got: ${JSON.stringify(striscia)})`);
  check(scen, (await $panel(page, ".stghost").innerText()) === "ROSSI MARIO · …9002" && copia.x > cx && copia.y > cy && !sopraNome,
    "quello che si porta è solo il nome, accanto al puntatore: non copre il letto che si mira");
  await page.mouse.up();
  await page.waitForTimeout(150);
  check(scen, (await chip(".stbed", "999002").count()) === 1 && (await riga("999001").count()) === 1 && await tutti(),
    "lasciato su un letto occupato: il nuovo nel letto, chi c'era resta senza posto (niente scambi)");
  check(scen, /^ROSSI MARIO · …9002 in Box 1 · ROSSI MARIO · …9001 senza posto$/.test(await avviso()), `e l'avviso dice tutti e due (got: ${await avviso()})`);
  check(scen, (await stile(".pzrimetti", "visibility")) === "hidden", "lasciato il paziente, la striscia se ne va");
  check(scen, (await $panel(page, ".stbed.qui").count()) === 1, "il letto di chi è su questa pagina ha il bordo blu");
  await $panel(page, ".stannulla").click();
  check(scen, (await chip(".stbed", "999001").count()) === 1 && (await chip(".starea", "999002").count()) === 1 && await tutti(),
    "Annulla: tutti e due tornano dov'erano");

  // lo stesso posto non è uno spostamento
  await portaSu(chip(".stbed", "999001"), await letto("Box 1"));
  check(scen, (await $panel(page, ".stsnack").count()) === 0, "lasciato dov'era: niente cambia, niente da annullare");

  // «Sposta in…» col tasto destro: i letti vuoti, quelli occupati, le aree, «Rimetti in lista»; in fondo «Da fare…» e «Togli dall'elenco»
  await chip(".starea", "999002").click({ button: "right" });
  await $panel(page, ".stmenu").waitFor();
  const voci = (await page.locator("#psassist-host .stmenu .stmi").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  check(scen, voci.length === 10 && voci.slice(0, 5).every((v) => /^Box [2-6] vuoto$/.test(v)) && /^Box 1 al posto di ROSSI MARIO · …9001$/.test(voci[5])
    && /^Corridoio qui ora/.test(voci[6]) && voci[7] === "Togli dal posto" && voci[8] === "Da fare…" && voci[9] === "Togli dall'elenco"
    && (await $panel(page, '.stmenu .stmsep + [data-dove="tray"]').count()) === 1 && (await $panel(page, '.stmenu .stmsep + [data-dove="dafare"]').count()) === 1,
    `tasto destro nella stanza: letti, aree, «Rimetti in lista» e, a parte, «Da fare…» e «Togli dall'elenco» (got: ${voci.slice(4).join(" | ")})`);
  await $panel(page, '.stmenu [data-dove="tray"]').click();
  check(scen, (await riga("999002").count()) === 1 && (await chip(".starea", "999002").count()) === 0 && (await $panel(page, ".stmenu").count()) === 0
    && /^ROSSI MARIO · …9002 senza posto$/.test(await avviso()),
    `«Togli dal posto» dal menu: il posto si libera, e il menu si chiude (got: ${await avviso()})`);
  check(scen, (await fuocoSu()) === "999002", "e il fuoco lo segue, sulla sua riga");
  // …e da tastiera, dalla riga: Maiusc+F10, Invio (il primo è il primo letto vuoto)
  await riga("999002").locator(".pzapri").focus();
  await page.keyboard.press("Shift+F10");
  await $panel(page, ".stmenu").waitFor();
  await page.keyboard.press("Enter");
  check(scen, (await chip(`[data-letto="${await id("Box 2")}"]`, "999002").count()) === 1, "da tastiera: Maiusc+F10 sulla riga, Invio → in Box 2");
  check(scen, (await fuocoSu()) === "999002" && (await righe()) === 0, "e il fuoco resta sul paziente, nel posto nuovo");
  // «Togli dall'elenco»: come la ✕ della riga, e si annulla
  await chip(".stbed", "999002").click({ button: "right" });
  await $panel(page, '.stmenu [data-dove="togli"]').click();
  const archiviato = (await archivio("patients.v1")).find((p) => p.ep === "999002");
  check(scen, (await chip(".stmap", "999002").count()) === 0 && archiviato?.arch === true && /tolto dall'elenco/.test(await avviso()),
    `«Togli dall'elenco» lo archivia, come la ✕ della riga (got: ${await avviso()})`);
  await $panel(page, ".stannulla").click();
  check(scen, (await chip(`[data-letto="${await id("Box 2")}"]`, "999002").count()) === 1 && !(await archivio("patients.v1")).find((p) => p.ep === "999002").arch,
    "Annulla: torna in elenco, e al suo posto");

  // dal letto alla striscia, trascinando (in fondo): il letto torna vuoto
  const box2 = await id("Box 2");
  await giu(chip(`[data-letto="${box2}"]`, "999002"));
  await page.mouse.move(10, 10, { steps: 4 });
  const pz = await box(".pzrimetti");   // in fondo, o sulla colonna della lista (pannello largo)
  await page.mouse.move(pz.x + pz.width / 2, pz.y + pz.height / 2, { steps: 10 });
  const sopraStriscia = (await $panel(page, ".pzrimetti.over").count()) === 1;
  await page.mouse.up();
  await page.waitForTimeout(150);
  check(scen, sopraStriscia && (await chip(`[data-letto="${box2}"]`, "999002").count()) === 0 && !(await (await letto("Box 2")).getAttribute("class")).includes("occ")
    && (await riga("999002").count()) === 1 && /^ROSSI MARIO · …9002 senza posto$/.test(await avviso()),
    `trascinato dal letto su «Togli dal posto»: senza posto, e il letto resta vuoto (got: ${await avviso()})`);
  // il ▾ della riga: sempre lì, quieto; il bordo sulla riga sotto il mouse
  await page.mouse.move(5, 5);
  const quieto = [await stile(".pzrow .pzmetti", "color"), await stile(".pzrow .pzmetti", "borderTopColor")];
  await riga("999002").hover();
  const acceso = await stile(".pzrow .pzmetti", "borderTopColor");
  check(scen, quieto.join() === "rgb(91, 107, 122),rgba(0, 0, 0, 0)" && acceso !== "rgba(0, 0, 0, 0)",
    `il ▾ della riga è quieto, col bordo sulla riga sotto il mouse (got: ${quieto.join(" ")} → ${acceso})`);
  await riga("999002").locator("[data-posto]").click();
  await $panel(page, `.stmenu [data-dove="letto:${box2}"]`).click();
  check(scen, (await chip(`[data-letto="${box2}"]`, "999002").count()) === 1 && (await righe()) === 0 && (await fuocoSu()) === "999002",
    "▾ e un posto: dalla riga al letto senza trascinare, e il fuoco lo segue");

  // il filtro: una lettera, con i Pazienti davanti, lo apre con quella lettera;
  // la lista si stringe, nella stanza gli altri si spengono; Esc lo toglie
  await chip(".stbed", "999001").click({ button: "right" });
  await $panel(page, '.stmenu [data-dove="tray"]').click();
  await ritocca("999001", { name: "DELL'ACQUA ANNA", pk: "cf:DLLNNA80A41F205X" });
  await page.evaluate(() => localStorage.setItem("psassist:note.v1", JSON.stringify({ "cf:DLLNNA80A41F205X": { t: "allergica alla penicillina, rivalutare alle 14 con gli esami", ts: Date.now() } })));
  await page.reload();
  await aiPazienti(".pzcoda");
  const filtro = () => page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot, f = r.querySelector("#pzcerca");
    return { c: f ? f.value : null, fuoco: r.activeElement?.id || "", righe: [...r.querySelectorAll(".pzcoda .pzrow")].filter((x) => getComputedStyle(x).display !== "none").length,
             letto: getComputedStyle(r.querySelector('.stbed[data-occep="999002"]')).opacity, nessuno: r.querySelector(".pzfnone:not([hidden])")?.textContent || "" };
  });
  await page.keyboard.press("d");
  await $panel(page, "#pzcerca").waitFor({ timeout: 3000 }).catch(() => {});
  const f1 = await filtro();
  check(scen, f1.c === "d" && f1.fuoco === "pzcerca" && f1.righe === 1 && f1.letto === "0.25",
    `una lettera apre il filtro, con quella lettera: la lista tiene chi torna, nella stanza gli altri si spengono (got: ${JSON.stringify(f1)})`);
  await page.keyboard.type("x");
  await page.waitForTimeout(120);   // (3.98.6: la lista si stringe al fotogramma dopo il tasto, non nel tasto)
  const f2 = await filtro();
  check(scen, f2.righe === 0 && f2.nessuno === "Nessuno in lista con «dx»", `nessuno in lista: lo dice (got: ${JSON.stringify(f2)})`);
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("ros");
  await page.waitForTimeout(120);
  const f3 = await filtro();
  check(scen, f3.righe === 0 && f3.letto === "1", `«ros»: la riga di DELL'ACQUA si nasconde (ROSSI è sulla mappa, non nella lista), ROSSI nel letto resta acceso (got: ${JSON.stringify(f3)})`);
  // un clic altrove nel pannello (il fuoco esce dal campo) e Esc: si toglie il filtro, non la finestra
  const tc = await box(".stcanvas");
  await page.mouse.click(tc.x + tc.width - 8, tc.y + tc.height - 8);
  const fuoriCampo = await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.id !== "pzcerca");
  await page.keyboard.press("Escape");
  const f4 = await filtro();
  check(scen, fuoriCampo && f4.c === null && f4.righe === 1 && f4.letto === "1" && (await $panel(page, ".card").count()) === 1,
    `Esc toglie il filtro (anche col fuoco fuori dal campo), e la finestra resta aperta (got: ${JSON.stringify(f4)})`);
  // Invio apre il paziente, ma solo se ne torna uno: «a» ne trova due, «ros» uno
  await page.keyboard.press("a");
  await $panel(page, "#pzcerca").press("Enter");
  check(scen, (await $panel(page, "#pzcerca").count()) === 1 && (await $panel(page, '[data-seg="esiti"].on').count()) === 0, "Invio con due che tornano non apre nessuno");
  await $panel(page, "#pzcerca").fill("ros");
  await $panel(page, "#pzcerca").press("Enter");
  await $panel(page, '[data-seg="esiti"].on').waitFor({ timeout: 5000 }).catch(() => {});
  check(scen, (await $panel(page, '[data-seg="esiti"].on').count()) === 1, "Invio con uno solo che torna lo apre (i suoi Esiti)");
  await aiPazienti(".pzcoda");
  check(scen, (await $panel(page, "#pzcerca").count()) === 0, "tornando ai Pazienti il filtro non c'è più");

  // nella colonna stretta niente si taglia: nella lista il nome sta da solo sulla prima riga
  // (il post-it sotto, «visto…» via); nella stanza va a capo
  await affiancaQui();
  const taglio = () => page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    const taglia = (n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1;
    // nel letto il nome è in linea, dentro la sua riga di due: si guarda dove cadono le sue righe
    const fuori = (n) => { const b = n.closest(".stp1").getBoundingClientRect(); return [...n.getClientRects()].some((x) => x.bottom > b.bottom + 0.5 || x.right > b.right + 0.5); };
    // (affiancata le mappe stanno in scala nel loro spazio: un letto minuscolo non porta più il nome intero)
    return [...[...r.querySelectorAll(".pznm, .starea .stpn")].filter(taglia), ...[...r.querySelectorAll(".stbed .stpn")].filter((n) => n.closest(".stbed").getBoundingClientRect().width >= 80 && fuori(n))].map((n) => n.textContent);
  });
  const stretta = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    const riga = [...r.querySelectorAll(".pzrow")].find((x) => /DELL.ACQUA/.test(x.textContent));
    // (il tabellone: nella riga niente post-it né «visto»)
    return { testo: !riga.querySelector(".dfpost, .stvisto"), alta: Math.round(riga.getBoundingClientRect().height) };
  });
  const tagliatiL = await taglio();
  check(scen, stretta.testo && !tagliatiL.length && stretta.alta <= 66,
    `colonna stretta: nella lista niente post-it né «visto», due righe al massimo, nessun nome tagliato (got: ${JSON.stringify(stretta)} ${tagliatiL.join(", ")})`);
  await riga("999001").locator("[data-posto]").click();
  await $panel(page, '.stmenu [data-dove^="letto:"]').first().click();
  const nelLettoStretto = await page.evaluate(() => {
    const n = document.getElementById("psassist-host").shadowRoot.querySelector('.stbed .stp[data-stp="999001"] .stpn');
    return { t: n.textContent.replace(/\u00A0/g, " ").trim(), righe: new Set([...n.getClientRects()].map((x) => Math.round(x.top))).size };
  });
  const tagliatiS = await taglio();
  check(scen, nelLettoStretto.t === "DELL'ACQUA A." && !tagliatiS.length && (await sovrapposti()).n === 0,
    `colonna stretta, nella stanza: il letto porta il suo paziente, e niente si sovrappone (got: ${JSON.stringify(nelLettoStretto)} ${tagliatiS.join(", ")})`);
  await chip(".stbed", "999001").click({ button: "right" });
  await $panel(page, '.stmenu [data-dove="tray"]').click();
  await alCentro(page);
  await ritocca("999001", { name: "ROSSI MARIO", pk: "" });
  await ritocca("999002", { name: "ROSSI MARIO" });
  await page.evaluate(() => { localStorage.removeItem("psassist:note.v1"); localStorage.removeItem("psassist:dafare.v1"); });
  await page.reload();
  await aiPazienti(".stmap");

  // × toglie l'area: chi c'era torna in lista. Niente conferme: si annulla. Esc esce da Modifica
  await portaSu(chip(".stbed", "999002"), $panel(page, ".starea"));
  await menu("#stmodmenu");
  check(scen, (await stile(".stmap .stp", "opacity")) === "0.4", "in Modifica i pazienti stanno fermi, in grigio");
  await $panel(page, ".starea").hover();
  await $panel(page, ".starea .stx").click();
  check(scen, (await $panel(page, ".starea").count()) === 0 && (await chip(".stmap", "999002").count()) === 0 && !(await archivio("stanza.ps.posti.v1"))["999002"],
    "eliminata l'area, il suo paziente torna in lista");
  check(scen, /Eliminata l'area Corridoio/.test(await avviso()), `niente conferme: si annulla (got: ${await avviso()})`);
  await $panel(page, ".stannulla").click();
  check(scen, (await $panel(page, ".starea").count()) === 1 && (await chip(".starea", "999002").count()) === 1,
    "Annulla: l'area torna, col suo paziente");
  await page.mouse.move(5, 5);
  await page.keyboard.press("Escape");
  check(scen, (await $panel(page, "#stfine").count()) === 0 && (await righe()) === 1 && (await $panel(page, ".card").count()) === 1,
    "Esc esce da Modifica: la lista torna (e la finestra resta aperta)");

  // chi non apri da 13 ore resta al suo posto, in grigio; e si sposta ancora
  await portaSu(riga("999001"), await letto("Box 1"));
  await ritocca("999001", { ts: Date.now() - 13 * 3600e3 });
  await page.reload();
  await alleStanze();
  check(scen, (await chip(".stbed", "999001").count()) === 1 && (await chip(".stbed", "999001").getAttribute("class")).includes("spento")
    && !!(await archivio("stanza.ps.posti.v1"))["999001"], "non aperto da 13 ore: resta nel suo letto, in grigio");
  await portaSu(chip(".stbed", "999001"), await letto("Box 4"));
  await page.reload();
  await alleStanze();
  check(scen, (await chip(`[data-letto="${await id("Box 4")}"]`, "999001").count()) === 1, "e portato altrove ci resta, anche dopo un ricaricamento");

  // il triage letto sulla scheda: una striscia colorata, sempre la stessa; nel letto la porta il letto
  await ritocca("999002", { triage: "ARANCIONE" });
  await page.reload();
  await alleStanze();
  const barra = (sel) => page.evaluate((s) => {
    const cs = getComputedStyle(document.getElementById("psassist-host").shadowRoot.querySelector(s), "::before");
    return `${cs.content} ${cs.backgroundColor} ${cs.width} ${cs.left}`;
  }, sel);
  const nellArea = await barra('.stp[data-stp="999002"]');
  check(scen, nellArea === '"" rgb(239, 108, 0) 4px 4px' && /triage ARANCIONE/.test(await chip(".starea", "999002").getAttribute("aria-label")),
    `triage ARANCIONE: la striscia dentro il bordo, e la voce lo dice (got: ${nellArea})`);
  await portaSu(chip(".starea", "999002"), await letto("Box 5"));
  const nelLetto = await barra(`[data-letto="${await id("Box 5")}"]`);
  check(scen, nelLetto === '"" rgb(239, 108, 0) 4px 4px' && !(await chip(".stbed", "999002").getAttribute("class")).includes("tri"),
    `nel letto la stessa striscia, una sola: la porta il letto (got: ${nelLetto})`);

  // premuto e lasciato senza muoversi apre il paziente, anche dopo mezzo secondo
  await giu(chip(".stbed", "999002"));
  await page.waitForTimeout(500);
  await page.mouse.up();
  await $panel(page, '[data-seg="esiti"].on').waitFor({ timeout: 5000 }).catch(() => {});
  check(scen, (await $panel(page, '[data-seg="esiti"].on').count()) === 1, "premuto mezzo secondo e lasciato fermo: apre il paziente (i suoi Esiti)");
  await $panel(page, "#back").click();
  await $panel(page, ".stmap").waitFor({ timeout: 10000 });
  // …e così un tocco sul nome del letto: tutto il letto occupato è il suo paziente
  await (await letto("Box 5")).locator(".stname").click();
  await $panel(page, '[data-seg="esiti"].on').waitFor({ timeout: 5000 }).catch(() => {});
  check(scen, (await $panel(page, '[data-seg="esiti"].on').count()) === 1, "un tocco sul nome del letto occupato apre il suo paziente");
  await $panel(page, "#back").click();
  await $panel(page, ".stmap").waitFor({ timeout: 10000 });

  // stesso paziente (stesso codice fiscale), due episodi: il più vecchio è «episodio precedente», in lista, in grigio
  await ritocca("999001", { ts: Date.now() });
  await ritocca("", { pk: "cf:RSSMRA58C15F205Z" });
  await page.reload();
  await alleStanze();
  const prec = $panel(page, ".pzcoda .pzrow.prec");
  check(scen, (await prec.count()) === 1 && /episodio precedente/i.test(await prec.innerText()) && (await prec.getAttribute("data-riga")) === null
    && (await prec.locator("[data-posto]").count()) === 0 && (await chip(".stbed", "999001").count()) === 0 && (await stile(".pzrow.prec", "opacity")) === "0.55",
    "stesso codice fiscale: l'episodio più vecchio esce dal letto e torna in lista, in grigio, «episodio precedente» (non si mette nella stanza)");

  // un tocco apre il paziente, come sempre: si carica la sua pagina
  await prec.locator(".pzapri").click();
  await page.waitForFunction(() => /EPISODIO_ID=999001/.test(location.href), null, { timeout: 15000 });
  await page.waitForSelector("#psassist-host", { state: "attached" });
  check(scen, /999001/.test(await $panel(page, ".hd .sub").innerText()), "un tocco sulla riga apre la pagina di quel paziente");
  check(scen, (await $panel(page, '[data-seg="esiti"].on').count()) === 1, "sui suoi Esiti");

  // Sulla lista del PS nessuno è «qui» — i suoi link portano l'episodio del
  // primo in elenco — e un tocco su quel primo carica davvero la sua pagina.
  await ritocca("", { pk: "" });
  await page.goto(mock.worklistUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, ".stmap").waitFor({ timeout: 10000 });
  check(scen, (await page.locator("#psassist-host .stp.qui, #psassist-host .stqui, #psassist-host .pzrow.qui").count()) === 0, "sulla lista del PS nessun paziente è «qui»");
  await riga("999001").click();
  await page.waitForFunction(() => /EPISODIO_ID=999001/.test(location.href), null, { timeout: 15000 });
  check(scen, true, "e un tocco sul primo della lista apre la sua pagina");

  // la stanza salvata si ripulisce da sola; piena, lo dice
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await page.evaluate(() => {
    const letti = [];
    // l'ultimo angolo, 4 × 3 celle, a una sedia: lì un letto uscirebbe dalla pianta
    for (let r = 0; r < 24; r += 4) for (let c = 0; c < 40; c += 5) if (c + r < 55) letti.push({ id: `p${c}-${r}`, c, r, nome: `L${letti.length + 1}` });
    letti.push({ id: "sgabello", c: 36, r: 21, forma: "sgabello", nome: "Sgabello" }, { id: "sedia", c: 36, r: 21, forma: "sedia", nome: "S" },
      { id: "vecchio", x: 0.5, y: 0.5, rot: 90, nome: "Vecchio" }, { id: "sopra", c: 1, r: 1, nome: "Sopra" }, { id: "sediasopra", c: 1, r: 1, forma: "sedia", nome: "Sopra" },
      { id: "fuori", c: 38, r: 0, nome: "Fuori" }, { id: "mezzo", c: 2.5, r: 0, nome: "Mezzo" });
    localStorage.setItem("psassist:stanza.ps.v1", JSON.stringify({ letti, aree: [{ id: "piccola", c: 0, r: 0, w: 4, h: 3, nome: "Piccola" }] }));
  });
  await page.reload();
  await alleStanze();
  const disegnati = await page.locator("#psassist-host .stbed").evaluateAll((l) => l.map((b) => b.getAttribute("data-letto") + (b.classList.contains("sedia") ? "/s" : "")));
  check(scen, disegnati.length === 48 && disegnati.includes("sedia/s") && disegnati.filter((d) => d.endsWith("/s")).length === 1
    && !disegnati.some((d) => ["vecchio", "sopra", "sediasopra", "fuori", "mezzo", "sgabello"].includes(d)) && (await $panel(page, ".starea").count()) === 0,
    `la stanza salvata si ripulisce: fuori pianta (un letto dove ci sta solo una sedia), sopra un altro, a mezza cella o nel formato vecchio non si disegna (${disegnati.length} posti)`);
  await menu("#stmodmenu");
  await $panel(page, "#stpiuletto").click();
  check(scen, /La stanza è piena: togli o sposta qualcosa\./.test(await $panel(page, ".banner").innerText().catch(() => "")) && (await $panel(page, ".stbed").count()) === 48,
    "stanza piena: + Letto lo dice, e non mette niente sopra");
  await $panel(page, "#stpiusedia").click();
  check(scen, /La stanza è piena/.test(await $panel(page, ".banner").innerText().catch(() => "")) && (await $panel(page, ".stbed").count()) === 48,
    "e così + Sedia");
  // in Mappa la vista sceglie solo la mappa: con «Bassa» (la mappa del PS) la lista ha anche quelli
  // dell'Alta — chi non ha un posto, e chi è seduto nell'Alta col nome del suo posto
  await page.evaluate(() => {
    const ora = Date.now();
    localStorage.setItem("psassist:aree.v1", JSON.stringify({ membri: { 999001: { k: "alta", ts: ora }, 999002: { k: "alta", ts: ora } }, viste: {} }));
    localStorage.setItem("psassist:stanza.alta.posti.v1", JSON.stringify({ 999001: { tipo: "letto", id: "a1", ts: ora } }));
    localStorage.setItem("psassist:stanza.ps.posti.v1", JSON.stringify({}));
    localStorage.removeItem("psassist:stanza.alta.v1");
    localStorage.setItem("psassist:tabellone.vista.v1", JSON.stringify("bassa"));
    localStorage.setItem("psassist:tabellone.modo.v1", JSON.stringify("mappa"));
  });
  await page.reload();
  await alleStanze();
  const altrove = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot, riga = (ep) => r.querySelector(`.pzcoda .pzrow[data-pz="${ep}"]`);
    return { mappe: [...r.querySelectorAll(".stmap")].map((m) => m.dataset.mappa).join(), senza: !!riga("999002") && !riga("999002").classList.contains("haposto"),
      seduto: riga("999001")?.querySelector(".pzposto")?.textContent || "", titolo: [...r.querySelectorAll(".pzcoda .pzsez")].map((s) => s.textContent.trim()).join("|") };
  });
  check(scen, altrove.mappe === "ps" && altrove.senza && altrove.seduto === "Letto 1",
    `Mappa con «Bassa»: in lista chi dell'Alta non ha un posto, e chi è seduto nell'Alta col suo posto (got: ${JSON.stringify(altrove)})`);
  // una sala d'attesa affollata, con «Entrambe» a 1366×768: almeno 4 pazienti interi senza scorrere
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.evaluate(() => {
    const ora = Date.now(), k = "psassist:patients.v1", l = JSON.parse(localStorage.getItem(k) || "[]"), posti = {};
    for (let i = 0; i < 6; i++) { const ep = String(800200 + i); l.push({ ep, name: `ATTESA PROVA${String.fromCharCode(65 + i)}`, url: location.href, ts: ora - (i + 2) * 60e3 }); posti[ep] = { tipo: "area", id: "attesa2", ts: ora - i * 1000 }; }
    localStorage.setItem(k, JSON.stringify(l));
    localStorage.setItem("psassist:stanza.ps.posti.v1", JSON.stringify(posti));
    localStorage.removeItem("psassist:stanza.ps.v1");
    localStorage.setItem("psassist:tabellone.vista.v1", JSON.stringify("entrambe"));
  });
  await page.reload();
  await aiPazienti('.stmap[data-mappa="ps"]');   // (con «Entrambe» le mappe sono due: si aspetta quella della Bassa)
  await page.waitForTimeout(300);
  const sala = await page.evaluate(() => {
    const a = document.getElementById("psassist-host").shadowRoot.querySelector('.stmap[data-mappa="ps"] [data-area="attesa2"]'), b = a.querySelector(".starbody"), B = b.getBoundingClientRect();
    const interi = [...b.querySelectorAll(".stp")].filter((x) => { const q = x.getBoundingClientRect(); return q.top >= B.top - 0.5 && q.bottom <= B.bottom + 0.5 && q.left >= B.left - 0.5 && q.right <= B.right + 0.5; });
    return { n: b.querySelectorAll(".stp").length, interi: interi.length, conto: a.querySelector(".sthd .stn")?.textContent || "", forma: a.className };
  });
  check(scen, sala.n === 6 && sala.interi >= 4 && /6/.test(sala.conto),
    `sala d'attesa con 6 pazienti, «Entrambe» a 1366×768: almeno 4 interi senza scorrere, e il conto accanto al nome (got: ${JSON.stringify(sala)})`);
  await context.close();
}

async function scenarioAggiornaTutti(browser) {
  const scen = "aggiorna-tutti";
  const mock = createMock({ withResults: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  // I valori non si leggono da soli: si chiedono. È il bottone che li carica.
  check(scen, /⭳ Carica i valori/.test(await $panel(page, "#risall").innerText()),
    "prima di leggere niente il bottone invita a caricare");
  await $panel(page, "#risall").click();
  await attendiTabella(page, 2);
  const soli = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".wusum .wutools > *")].map((b) => b.id || b.className));
  check(scen, (await $panel(page, "#risall").innerText()).trim() === "Rileggi" && (await $panel(page, "#risall svg").count()) === 1 && JSON.stringify(soli) === '["ctsw","risall"]',
    `letti i prelievi, in cima agli Esiti la scelta della vista («Classica | Compatta») e un bottone solo, «↻ Rileggi» (la freccia è l'icona, non il glifo) (got ${soli.join(", ")})`);
  const prima = hits(mock, "RcsAccessiRisultatiElenco");
  // the lab has updated a value since the prefetch
  mock.state.hbNuova = "92";
  await $panel(page, "#risall").click();
  await attendiTabella(page, 2, 20000);
  check(scen, hits(mock, "RcsAccessiRisultatiElenco") === prima + 2, "rilegge ogni prelievo aperto, una volta ciascuno");
  // il valore nuovo è nella colonna del prelievo giusto, quella più recente
  const hb = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    const tr = [...r.querySelectorAll(".sttab tbody tr:not(.stsez)")]
      .find((x) => x.cells[0].firstChild.textContent.trim() === "Hb");
    return tr ? [...tr.cells].slice(1).map((c) => c.textContent.trim()) : [];
  });
  check(scen, /^92↓/.test(hb[0] || "") && /^95↓/.test(hb[1] || ""),
    `la tabella mostra il valore nuovo nella colonna dell'ultimo prelievo (got: ${hb.join(" | ")})`);
  const reg = await page.evaluate(() => JSON.parse(sessionStorage.getItem("psassist:log.999001") || "{}").lines?.join("\n") || "");
  check(scen, /letti 2 prelievi su 2, 1 con valori nuovi/.test(reg), "il Registro dice quanti sono stati letti e quanti sono cambiati");
  await context.close();
}

// La Tabella esami nella pagina del paziente (54), solo nell'estensione: qui un chrome.runtime finto che
// risponde solo «quali referti sono salvati» (listRef: la TC) e «no» al resto. Senza estensione (il
// bookmarklet) né riquadro né voce nel menu. Spenta non c'è niente; accesa sta fra i filtri del diario e
// la sua lista; alla prima apertura senza dati cresce UNA volta, quando finisce la lettura automatica del
// pannello, poi l'altezza non cambia quando cambiano i dati; il bottone apre e chiude e si ricorda; dal
// riquadro nessuna richiesta senza un clic su «↻ Rileggi», e col clic quelle di ↻ Rileggi; «Apri» solo sul
// referto salvato; il fuoco resta dove si scriveva; in stampa non c'è. Ridotta (di default): la barra coi
// fuori norma in una riga; il corpo si apre sopra la pagina passandoci sopra (il diario non si muove) e si
// richiude uscendo, non col fuoco nella casella; un clic la tiene aperta dentro la pagina, e lo ricorda.
const conDiario = (mock) => conPagina(mock, (html) => html.replace(/(<form name="AmbulatorioPSO"[\s\S]*?<\/form>)/,
  // (fra i filtri e la lista un <link> a un foglio di stile, come nella pagina vera: la 3.95.1 lì non montava)
  `$1<table class="AFCFormTABLE"><form id="ConsegneFiltro" name="ConsegneFiltro"></form><tbody><tr><td>Tutti · Valutazioni · Diario</td></tr></tbody></table>`
  + `<link rel="stylesheet" href="/sa4pso/css/esempio-diario.css"><table id="listadiario"><tbody><tr><td>Data</td><td>Descrizione</td><td>Utente</td></tr></tbody></table>`));
const TC_SALVATA = "cccc3333-0000-0000-0000-000000000003";
async function estensioneFinta(context) {
  await context.addInitScript((salvata) => {
    window.chrome = { runtime: { id: "finta", lastError: null, sendMessage(msg, cb) {
      const r = msg && msg.t === "listRef" ? { ok: true, cached: (msg.ids || []).includes(salvata) ? { [salvata]: 4096 } : {} } : { ok: false };
      setTimeout(() => cb && cb(r), 5);
    } } };
  }, TC_SALVATA);
}
async function scenarioTabellaEsami(browser) {
  const scen = "tabella-esami";
  const ospiteDi = (page) => page.evaluate(() => {
    const h = document.getElementById("psassist-tabella");
    if (!h) return null;
    const c = h.shadowRoot.querySelector(".tbcorpo");
    let p = h.previousElementSibling;
    while (p && p.tagName === "LINK") p = p.previousElementSibling;   // (il <link> fra le due tabelle resta dov'è)
    return { prima: !!p?.querySelector("#ConsegneFiltro"), dopo: h.nextElementSibling?.id || "", inForm: !!h.closest("form"),
      corpo: c.offsetHeight, scorre: c.offsetHeight > 0 && c.scrollHeight > c.clientHeight + 1, fissa: h.shadowRoot.querySelector(".tb").classList.contains("fissa"),
      sovra: h.shadowRoot.querySelector(".tb").classList.contains("sovra"),
      carica: h.shadowRoot.getElementById("tbcar")?.textContent || "", apri: [...h.shadowRoot.querySelectorAll("[data-tbapri]")].map((b) => b.getAttribute("data-tbapri")),
      valori: !!h.shadowRoot.querySelector(".sttab") };
  });
  // ---- senza estensione (il bookmarklet): niente, nemmeno accesa
  {
    const mock = conDiario(createMock({ withResults: true }));
    const { context, page } = await newPage(browser, mock);
    await context.addInitScript(() => { try { localStorage.setItem("psassist:tabEsami.v1", "true"); } catch { /* niente */ } });
    await page.goto(mock.patientUrl);
    await page.waitForSelector("#psassist-host .card", { timeout: 10000 });
    await page.waitForTimeout(1500);
    await $panel(page, "#menubtn").click();
    check(scen, (await ospiteDi(page)) === null && (await $panel(page, "#tabesmenu").count()) === 0, "senza estensione (bookmarklet): né il riquadro né la voce nel menu");
    await context.close();
  }
  const mock = conDiario(createMock({ withResults: true }));
  const { context, page } = await newPage(browser, mock, { pill: true });
  await estensioneFinta(context);
  const risultati = [], altre = [];
  page.on("request", (r) => {
    const u = r.url();
    if (/RcsAccessiRisultatiElenco/.test(u)) risultati.push(u);
    else if (/Sa4ViewerExtRedirect|getPdf|jasper/i.test(u)) altre.push(u);
  });
  const ospite = () => ospiteDi(page);

  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await page.waitForTimeout(4000);   // (l'apertura legge da sé, come sempre: autoCarica)
  check(scen, (await ospite()) === null, "spenta (com'è di default): nella pagina non c'è niente");

  // accesa (e tenuta aperta), prima apertura di un altro episodio in una scheda nuova: niente in memoria
  await page.evaluate(() => { localStorage.setItem("psassist:tabEsami.v1", "true"); localStorage.setItem("psassist:tabEsami.fissa.v1", "true"); localStorage.removeItem("psassist:autoCarica.v1"); sessionStorage.clear(); });
  const r0 = risultati.length;
  await page.reload();
  await page.waitForSelector("#psassist-tabella", { state: "attached", timeout: 8000 }).catch(() => {});
  let o = await ospite();
  check(scen, !!o && o.prima && o.dopo === "listadiario" && !o.inForm, `accesa: fra i filtri del diario e la sua lista (saltato il <link> fra le due), fuori da ogni modulo (got: ${JSON.stringify(o)})`);
  check(scen, !!o && o.fissa, "tenuta aperta: il corpo dentro la pagina");
  const hVuoto = o ? o.corpo : 0;
  await page.waitForFunction(() => /Hb|GB/.test(document.getElementById("psassist-tabella")?.shadowRoot.querySelector(".sttab")?.textContent || ""), null, { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(1500);
  o = await ospite();
  check(scen, risultati.length - r0 === 2, `la prima lettura è quella del pannello all'apertura, una per prelievo (got ${risultati.length - r0})`);
  // senza dati e con la lettura in arrivo si riserva subito min(tetto, 560); finita la lettura l'altezza è quella:
  // niente cresce da solo, e qui i dati ci stanno senza scorrere
  check(scen, hVuoto >= 460 && o.valori && o.corpo === hVuoto && !o.scorre, `prima apertura senza dati: riservata subito (${hVuoto}), e finita la lettura ferma (${o.corpo}), senza scorrere`);
  check(scen, JSON.stringify(o.apri) === JSON.stringify([TC_SALVATA]), `«Apri» solo sul referto salvato (got ${JSON.stringify(o.apri)})`);

  // a pagina ferma, senza clic: niente
  const n0 = risultati.length + altre.length;
  await page.waitForTimeout(2500);
  check(scen, risultati.length + altre.length === n0, "senza un clic su «↻ Rileggi», dal riquadro non parte nessuna richiesta");

  // dati nuovi dal pannello (↻ Rileggi negli Esiti): l'altezza resta quella
  const h0 = o.corpo;
  mock.state.hbNuova = "92";
  mock.state.extraRow = { nome: "Sodio", valore: "128", um: "mmol/L", range: "136 - 145" };
  await $panel(page, "#expand").click();
  await $panel(page, '[data-seg="esiti"]').click();
  await $panel(page, "#risall").click();
  await page.waitForFunction(() => /128/.test(document.getElementById("psassist-tabella").shadowRoot.querySelector(".sttab")?.textContent || ""), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(800);
  check(scen, (await ospite()).corpo === h0, `dati nuovi a pagina ferma: l'altezza del corpo resta quella (${h0} → ${(await ospite()).corpo})`);
  await $panel(page, "#collapse").click();

  // «↻ Rileggi» nel riquadro: le stesse letture di ↻ Rileggi del pannello — un prelievo alla volta, ognuno una volta; la TC salvata no
  await page.waitForFunction(() => document.getElementById("psassist-tabella")?.shadowRoot.getElementById("tbcar")?.textContent === "↻ Rileggi", null, { timeout: 20000 }).catch(() => {});
  const r1 = risultati.length, a1 = altre.length;
  await page.locator("#psassist-tabella #tbcar").click();
  check(scen, /Rileggo…/.test((await ospite()).carica), "mentre legge: «Rileggo…»");
  await page.waitForFunction(() => document.getElementById("psassist-tabella")?.shadowRoot.getElementById("tbcar")?.textContent === "↻ Rileggi", null, { timeout: 20000 }).catch(() => {});
  const lette = risultati.slice(r1);
  check(scen, lette.length === 2 && new Set(lette).size === 2 && altre.length === a1, `col clic: i due prelievi una volta ciascuno, il referto già salvato no (got ${lette.length} + ${altre.length - a1})`);

  // ricaricata: subito dalla memoria, e niente crescita (i dati c'erano)
  await page.reload();
  await page.waitForSelector("#psassist-tabella", { state: "attached", timeout: 8000 });
  const h2 = (await ospite()).corpo;
  check(scen, (await ospite()).valori && h2 >= h0, `ricaricata: subito coi valori in memoria, mai più bassa (${h0} → ${h2})`);
  await page.waitForTimeout(2500);
  check(scen, (await ospite()).corpo === h2, "con i dati già in memoria al montaggio: l'altezza non si muove");

  // il fuoco: un clic nel riquadro, e si scrive ancora nella pagina
  await page.locator('textarea[name="DIARIO"]').click();
  await page.locator("#psassist-tabella #tbfissa").click();   // («Riduci»: ridotta)
  await page.keyboard.type("ok");
  check(scen, (await page.locator('textarea[name="DIARIO"]').inputValue()).endsWith("ok"), "dopo un clic nel riquadro si scrive ancora nel diario");
  check(scen, (await ospite()).corpo === 0 && !(await ospite()).fissa, "«Riduci»: resta la barra");
  // …anche dopo un clic su una zona che non è un comando (i fuori norma nella barra): il fuoco torna dov'era
  await page.locator("#psassist-tabella .tbrb").first().click();
  await page.keyboard.type("z");
  check(scen, (await page.locator('textarea[name="DIARIO"]').inputValue()).endsWith("okz")
    && await page.evaluate(() => document.activeElement?.getAttribute("name") === "DIARIO"), "un clic sulla barra: il tasto dopo arriva ancora al diario");

  // ---- ridotta, di default: la barra, e il corpo al passaggio del mouse
  await page.evaluate(() => localStorage.removeItem("psassist:tabEsami.fissa.v1"));
  await page.reload();
  await page.waitForSelector("#psassist-tabella", { state: "attached", timeout: 8000 });
  await page.waitForTimeout(1500);
  const S = (sel) => page.evaluate((sel) => { const r = document.getElementById("psassist-tabella").shadowRoot.querySelector(sel)?.getBoundingClientRect();
    return r ? { x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom } : null; }, sel);
  const diarioY = () => page.evaluate(() => Math.round(document.getElementById("listadiario").getBoundingClientRect().top));
  const barra = await page.evaluate(() => { const r = document.getElementById("psassist-tabella").shadowRoot; return { voci: [...r.querySelectorAll(".tbfv")].map((x) => x.textContent), h: r.querySelector(".tbbar").offsetHeight }; });
  check(scen, (await ospite()).corpo === 0 && !(await ospite()).fissa, "di default è ridotta: resta la barra");
  check(scen, barra.voci.length > 0 && barra.voci.every((v) => /^·?\S+ [\d.,<>]+[↑↓]$/.test(v)) && barra.h < 70, `nella barra i fuori norma in una riga: «sigla valore freccia» (${barra.voci.join(" ")}, ${barra.h} px)`);
  const tog = await S("#tbtog"), cx = tog.x + tog.w / 2, cy = tog.y + tog.h / 2;
  const d0 = await diarioY();
  // senza un movimento vero (la pagina ricaricata sotto un mouse fermo): niente
  await page.mouse.move(cx, cy);
  await page.waitForTimeout(800);
  check(scen, !(await ospite()).sovra, "il puntatore già lì, senza un movimento vero: non si apre");
  // un movimento vero, poi fermo sul bottone: dopo 400 ms
  await page.mouse.move(cx + 300, cy + 250, { steps: 6 });
  await page.mouse.move(cx, cy, { steps: 6 });
  await page.waitForTimeout(200);
  check(scen, !(await ospite()).sovra, "fermo da 200 ms: ancora niente");
  await page.waitForTimeout(400);
  let o2 = await ospite();
  const pan = await S(".tbpan"), bar = await S(".tbbar");
  check(scen, o2.sovra && o2.corpo > 0 && (await diarioY()) === d0, `fermo sul bottone: il corpo si apre sopra la pagina, e il diario non si muove (${d0} → ${await diarioY()})`);
  check(scen, !!pan && !!bar && pan.y <= bar.b + 2 && pan.y >= bar.b - 2 && pan.b <= 900, `sotto la barra, senza spazi fra i due, dentro lo schermo (barra ${Math.round(bar.b)}, corpo ${Math.round(pan.y)}–${Math.round(pan.b)})`);
  check(scen, await page.evaluate(() => /Passa sopra per vedere/.test(document.getElementById("psassist-tabella").shadowRoot.querySelector(".tbsugg")?.textContent || "")), "le prime volte, il suggerimento «Passa sopra per vedere · clic per tenerla aperta»");
  // dentro il corpo resta; fuori si chiude
  await page.mouse.move(pan.x + 200, pan.y + 80, { steps: 5 });
  await page.waitForTimeout(600);
  check(scen, (await ospite()).sovra, "col puntatore nel corpo resta aperto");
  await page.mouse.move(pan.x + 200, Math.min(890, pan.b + 60), { steps: 3 });
  await page.mouse.move(pan.x + pan.w + 40, Math.min(890, pan.b + 60), { steps: 3 });
  await page.waitForTimeout(700);
  check(scen, !(await ospite()).sovra && (await diarioY()) === d0, "fuori dal corpo e dalla barra: si richiude");
  // col fuoco nella casella delle Richieste non si chiude; Esc sì
  await page.mouse.move(cx + 300, cy + 250, { steps: 4 });
  await page.waitForTimeout(600);
  await page.mouse.move(cx, cy, { steps: 6 });
  await page.waitForTimeout(650);
  check(scen, (await ospite()).sovra, "uscito e rimasto fuori: si riapre");
  await page.locator('#psassist-tabella [data-tbtab="richieste"]').click();
  await page.locator("#psassist-tabella #q").click();
  await page.mouse.move(cx + 700, cy - 120, { steps: 4 });
  await page.waitForTimeout(800);
  check(scen, (await ospite()).sovra, "col fuoco nella casella di ricerca, il puntatore fuori non lo chiude");
  await page.keyboard.press("Escape");
  check(scen, !(await ospite()).sovra, "Esc lo chiude");
  // un clic fuori: chiude subito, e il clic arriva alla pagina
  await page.mouse.move(cx, cy, { steps: 6 });
  await page.waitForTimeout(650);
  await page.locator('textarea[name="DIARIO"]').click();
  check(scen, !(await ospite()).sovra && await page.evaluate(() => document.activeElement?.getAttribute("name") === "DIARIO"), "un clic nel diario: si chiude, e il clic arriva al diario");
  // un tasto battuto nella pagina: per 1,5 s il passaggio non apre
  await page.mouse.move(cx + 300, cy + 250, { steps: 4 });
  await page.waitForTimeout(600);
  await page.keyboard.type("a");
  await page.mouse.move(cx, cy, { steps: 6 });
  await page.waitForTimeout(700);
  check(scen, !(await ospite()).sovra, "subito dopo un tasto battuto nel diario: non si apre");
  // la tastiera: il Tab sul bottone non apre; ↓ sì, Esc chiude
  await page.mouse.move(cx + 300, cy + 250, { steps: 4 });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById("psassist-tabella").shadowRoot.getElementById("tbtog").focus());
  await page.waitForTimeout(500);
  check(scen, !(await ospite()).sovra, "il fuoco sul bottone (Tab) non apre niente");
  await page.keyboard.press("ArrowDown");
  check(scen, (await ospite()).sovra, "↓ sul bottone lo apre");
  await page.keyboard.press("Escape");
  check(scen, !(await ospite()).sovra, "Esc lo richiude");

  // un clic sul bottone: tenuta aperta, dentro la pagina (il diario scende), e lo si ricorda
  await page.locator('textarea[name="DIARIO"]').click();
  const testo = await page.locator('textarea[name="DIARIO"]').inputValue();
  await page.locator("#psassist-tabella #tbtog").click();
  await page.keyboard.type("q");
  o2 = await ospite();
  check(scen, o2.fissa && !o2.sovra && o2.corpo > 0 && (await diarioY()) > d0 + 100, `un clic su «Tabella esami»: tenuta aperta, il diario scende (${d0} → ${await diarioY()})`);
  check(scen, (await page.locator('textarea[name="DIARIO"]').inputValue()) === testo + "q", "e il tasto dopo il clic arriva ancora al diario");
  await page.mouse.move(cx + 700, cy - 120, { steps: 4 });
  await page.waitForTimeout(700);
  check(scen, (await ospite()).fissa && (await ospite()).corpo > 0, "tenuta aperta, il puntatore fuori non la chiude");
  await page.reload();
  await page.waitForSelector("#psassist-tabella", { state: "attached", timeout: 8000 });
  await page.waitForTimeout(800);
  check(scen, (await ospite()).fissa && (await ospite()).corpo > 0, "e alla pagina dopo è ancora aperta");

  // in stampa no
  await page.emulateMedia({ media: "print" });
  check(scen, await page.evaluate(() => getComputedStyle(document.getElementById("psassist-tabella")).display === "none"), "non si stampa");
  await page.emulateMedia({ media: "screen" });

  // spenta dal menu ⋯: via subito
  if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
  await $panel(page, "#menubtn").click();
  await $panel(page, "#tabesmenu").click();
  check(scen, (await ospite()) === null, "spenta dal menu ⋯: il riquadro se ne va subito");
  await context.close();
}

// La Tabella esami, scheda «Richieste» (54): la vista Richieste del pannello dentro la pagina, lo stesso
// stato e lo stesso motore. Un'estensione finta che prende gli ordini in sottofondo (ordineNuovo) e li fa
// avanzare a ogni ordineControlla, come il service worker. Si parte da «Esami»; cambiare scheda non cambia
// l'altezza; un esame scelto qui è scelto anche nel pannello; la Conferma dà al service worker lo stesso
// ordine che darebbe il pannello (gli esami, l'episodio della pagina); intanto si scrive nel diario senza
// perdere lettere e il fuoco resta lì; Invio nella casella non invia nessun modulo del gestionale.
async function estensioneConOrdini(context) {
  await context.addInitScript(() => {
    const ordini = [], noop = { addListener() {} };
    window.__ordiniNuovi = [];
    const avanza = () => {
      for (const o of ordini) {
        const t = Date.now() - o.ts;
        o.stato = t < 800 ? "avvio" : t < 1600 ? "corre" : t < 2400 ? "stampo" : "avviso";
        if (o.stato === "avviso") o.pubblico = { titolo: "Confermata", testo: "Stampato", tono: "ok" };
        o.agg = Date.now();
      }
      return ordini.map((o) => ({ ...o }));
    };
    window.chrome = { storage: { onChanged: noop }, runtime: { id: "finta", lastError: null, onMessage: noop, sendMessage(msg, cb) {
      const t = msg && msg.t;
      let r = { ok: false };
      if (t === "ordineChi" || t === "ordineControlla") r = { ok: true, ordini: avanza() };
      else if (t === "ordineNuovo") {
        const j = msg.job;
        window.__ordiniNuovi.push(j);
        ordini.push({ id: j.id, ep: j.ep, paziente: j.paziente, n: j.n, nomi: j.nomi, kind: j.piano.kind, gesto: j.gesto, ts: Date.now(), stato: "avvio" });
        r = { ok: true, ordini: avanza() };
      }
      setTimeout(() => cb && cb(r), 5);
    } } };
  });
}
async function scenarioTabellaRichieste(browser) {
  const scen = "tabella-richieste";
  const mock = conDiario(createMock({ withResults: true }));
  const { context, page } = await newPage(browser, mock, { pill: true });
  await estensioneConOrdini(context);
  await context.addInitScript(() => { try { localStorage.setItem("psassist:tabEsami.v1", "true"); localStorage.setItem("psassist:tabEsami.fissa.v1", "true"); } catch { /* niente */ } });
  const moduli = [];
  page.on("request", (r) => { if (r.method() === "POST") moduli.push(r.url()); });
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-tabella", { state: "attached", timeout: 10000 });
  await page.waitForTimeout(1500);
  const R = (sel) => page.locator(`#psassist-tabella ${sel}`);
  const altezza = () => page.evaluate(() => Math.round(document.getElementById("psassist-tabella").getBoundingClientRect().height));
  const scheda = () => page.evaluate(() => document.getElementById("psassist-tabella").shadowRoot.querySelector(".tbtab.on")?.getAttribute("data-tbtab") || "");
  check(scen, (await scheda()) === "esami", "si parte da «Esami»");
  const h0 = await altezza();
  await R('[data-tbtab="richieste"]').click();
  check(scen, (await scheda()) === "richieste" && (await altezza()) === h0, `«Richieste»: la stessa altezza (${h0} → ${await altezza()})`);
  check(scen, (await R(".rcols .opt[data-code]").count()) > 3 && (await R("#q").count()) === 1, "il catalogo e la casella «Quesito o esame…» del pannello");

  // Invio nella casella: nessun modulo del gestionale
  await R("#q").click();
  await page.keyboard.type("Dolore toracico");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  check(scen, moduli.length === 0 && page.url() === mock.patientUrl, `Invio nella casella non invia moduli (${moduli.length} POST)`);

  // tre esami dal riquadro: ci sono anche nel pannello
  for (const i of [0, 1, 2]) await R(".rcols .opt[data-code]").nth(i).click();
  const scelti = await page.evaluate(() => [...document.getElementById("psassist-tabella").shadowRoot.querySelectorAll(".rcols .opt.on")].map((b) => b.getAttribute("data-code")));
  await $panel(page, "#expand").click();
  await richieste(page);
  const nelPannello = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".rcols .opt.on")].map((b) => b.getAttribute("data-code")));
  check(scen, scelti.length === 3 && JSON.stringify(scelti.sort()) === JSON.stringify(nelPannello.sort()), `gli esami scelti nel riquadro sono scelti anche nel pannello (${scelti} / ${nelPannello})`);
  await $panel(page, "#collapse").click();
  check(scen, (await altezza()) === h0, "col carrello pieno l'altezza è sempre quella");
  check(scen, /Conferma/.test(await R("#goconfirm").innerText()) && !(await R("#goconfirm").isDisabled()), "il bottone del pannello: «Conferma…», acceso");

  // la Conferma, e intanto si scrive nel diario
  const diario = page.locator('textarea[name="DIARIO"]');
  await diario.click();
  await page.keyboard.type("prima ");
  await R("#goconfirm").click();
  await page.keyboard.type("durante l'ordine");
  let fuocoFuori = 0;
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(300);
    if (await page.evaluate(() => document.activeElement?.getAttribute("name") !== "DIARIO")) fuocoFuori++;
    await page.keyboard.type("x");
  }
  check(scen, (await diario.inputValue()) === "prima durante l'ordine" + "x".repeat(12), `si scrive nel diario durante l'ordine, senza perdere lettere (${JSON.stringify(await diario.inputValue())})`);
  check(scen, fuocoFuori === 0 && await page.evaluate(() => document.activeElement?.getAttribute("name") === "DIARIO"), "il fuoco resta nel campo della pagina, sempre");
  const job = await page.evaluate(() => (window.__ordiniNuovi || [])[0] || null);
  check(scen, !!job && job.piano && job.piano.autoConfirm === true && String(job.ep) === String(mock.state.episodeId)
    && JSON.stringify(job.piano.items.map((i) => String(i.code)).sort()) === JSON.stringify(scelti.map(String).sort()),
    `la Conferma dà al service worker lo stesso ordine del pannello: questi esami, questo episodio, con la Conferma (got ${JSON.stringify(job && { ep: job.ep, n: job.n })})`);
  await page.waitForFunction(() => /Fatto: 3 esami/.test(document.getElementById("psassist-tabella").shadowRoot.querySelector(".tbstato")?.textContent || ""), null, { timeout: 15000 }).catch(() => {});
  check(scen, /Fatto: 3 esami/.test(await page.evaluate(() => document.getElementById("psassist-tabella").shadowRoot.querySelector(".tbstato")?.textContent || "")),
    "la riga dell'ordine arriva a «Fatto: 3 esami richiesti»");
  check(scen, (await scheda()) === "richieste" && (await R(".rcols .opt.on").count()) === 0, "resta su «Richieste», col carrello vuoto");
  check(scen, (await page.evaluate(() => document.activeElement?.getAttribute("name"))) === "DIARIO", "dopo l'ordine il fuoco è ancora nel diario");
  await R('[data-tbtab="esami"]').click();
  check(scen, (await altezza()) === h0 && /in corso/.test(await R(".tbatts").innerText().catch(() => "")), "tornati a «Esami»: la stessa altezza, e la richiesta nuova «in corso»");
  await context.close();
}

async function scenarioNuoviValori(browser) {
  const scen = "nuovi-valori";
  const mock = createMock({ withResults: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  // I valori non si leggono da soli: si chiedono. È il bottone che li carica.
  await $panel(page, "#risall").click();
  await attendiTabella(page, 2);
  check(scen, (await page.locator("#psassist-host .sttab td.nuovo, #psassist-host .sttab td.agg").count()) === 0,
    "alla prima lettura nulla è «nuovo»: quella lettura È il riferimento");
  check(scen, !/valor/.test(await $panel(page, "#letto").getAttribute("title").catch(() => "")), "e non c'è niente da annunciare sui valori");

  // the laboratory completes the panel: one value moves, one analyte appears
  mock.state.hbNuova = "92";
  mock.state.extraRow = { nome: "Sodio", valore: "128", um: "mmol/L", range: "136 - 145" };
  await $panel(page, "#risall").click();
  await page.waitForFunction(
    () => document.getElementById("psassist-host").shadowRoot.querySelectorAll(".sttab td.nuovo, .sttab td.agg").length === 2,
    { timeout: 20000 },
  );
  await attendiTabella(page, 2, 20000);
  check(scen, /2 valori nuovi dall'ultima lettura/.test(await $panel(page, "#letto").getAttribute("title"))
    && /^3 nuovi$/.test((await $panel(page, ".wusum #letto").innerText()).trim()),
    "la riga in cima annuncia quanti sono (2 valori e il referto non ancora aperto)");
  const marcate = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    const sigla = (td) => td.closest("tr").cells[0].firstChild.textContent.trim();
    const dove = (td) => [...td.closest("tr").cells].indexOf(td);
    return { nuovo: [...r.querySelectorAll(".sttab td.nuovo")].map((td) => [sigla(td), td.textContent.trim(), dove(td)]),
             agg: [...r.querySelectorAll(".sttab td.agg")].map((td) => [sigla(td), td.textContent.trim(), dove(td)]) };
  });
  check(scen, marcate.nuovo.length === 1 && marcate.nuovo[0][0] === "Na" && /^128↓/.test(marcate.nuovo[0][1]),
    `l'analita comparso è marcato «nuovo» (got: ${JSON.stringify(marcate.nuovo)})`);
  check(scen, marcate.agg.length === 1 && marcate.agg[0][0] === "Hb" && /^92↓/.test(marcate.agg[0][1]),
    `il valore cambiato è marcato «aggiornato», e i due marchi restano distinti (got: ${JSON.stringify(marcate.agg)})`);
  check(scen, marcate.nuovo[0][2] === 1 && marcate.agg[0][2] === 1,
    "e i marchi stanno nella colonna del prelievo riletto, non sugli altri");
  // il rosso non si perde per strada: la novità viaggia su un canale suo
  check(scen, (await page.locator("#psassist-host .sttab td.agg.fuori, #psassist-host .sttab td.nuovo.fuori").count()) === 2,
    "un valore nuovo fuori range resta anche fuori range");

  // nella riga dei Pazienti niente valori (la riga dice solo lo stato di Lab, ECG, RX): si torna al paziente
  await $panel(page, "#back").click();
  await page.waitForSelector("#psassist-host .pzrow.qui", { timeout: 5000 });
  await $panel(page, ".pzrow.qui .pzapri").click();
  await page.waitForSelector("#psassist-host #letto", { timeout: 5000 });

  // «Letto»: da qui in poi le novità si contano da adesso, per tutti i prelievi
  await $panel(page, "#letto").click();
  await page.waitForTimeout(300);
  check(scen, (await page.locator("#psassist-host .sttab td.nuovo, #psassist-host .sttab td.agg").count()) === 0,
    "«Letto» spegne i marchi: sono stati visti");
  check(scen, (await page.locator("#psassist-host #letto").count()) === 0, "e il «nuovi» sparisce con loro");
  check(scen, (await page.locator("#psassist-host .sttab tbody tr:not(.stsez)").count()) === 5,
    "i valori restano tutti in tabella: si spegne il marchio, non la riga");

  // il pallino rosso del letto è solo dei valori critici (PRIMA_DI_TUTTI): un valore
  // nuovo fuori range di un altro analita (l'azotemia) conta fra i fuori range ma non fra i critici
  mock.state.extraRow = { nome: "Urea", valore: "90", um: "mg/dL", range: "10 - 50" };
  await $panel(page, "#risall").click();
  await page.waitForFunction(() => /90↑/.test(document.getElementById("psassist-host").shadowRoot.querySelector(".sttab")?.textContent || ""), { timeout: 20000 });
  await page.waitForTimeout(400);
  const vs = await page.evaluate(() => JSON.parse(localStorage.getItem("psassist:stato.v1") || "{}")["999001"]?.valori || null);
  check(scen, !!vs && vs.nuovi === 1 && vs.fuori === 0 && vs.fuoriTot === 1,
    `un valore nuovo fuori range ma non critico non fa «critico» (got: ${JSON.stringify(vs)})`);
  await context.close();
}

async function scenarioRefertoTesto(browser) {
  const scen = "referto-testo";
  const mock = conConsulenza(createMock({}));
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForSelector("#psassist-host [data-esito]", { state: "attached", timeout: 15000 });   // (il primo può stare nella lista del Lab, chiusa)

  // the radiology row announces it opens INSIDE the panel, the other one does not
  const rx = page.locator('#psassist-host [data-esito][data-kind="referto"]', { hasText: "TC ENCEFALO" });
  check(scen, /▸/.test(await rx.innerText()), "il referto RIS si apre nel pannello, lì sotto");
  const altro = page.locator('#psassist-host [data-esito][data-kind="referto"]', { hasText: "EMOGASANALISI" });
  check(scen, await altro.evaluate((b) => !b.querySelector(".rgo") && !/▸|↗/.test(b.innerText) && !!b.parentElement.querySelector(".wupdf svg")),
    "gli altri restano documenti da aprire: niente ▸, lo dice il loro «↗ PDF» (l'icona, non il glifo)");
  check(scen, !(await page.locator("#psassist-host .sec:not(.reflab) .rrow .rsys").allInnerTexts()).some((t) => /\bLIS\b/.test(t)),
    "nessun referto di laboratorio (LIS) fra gli altri: sta nel suo gruppo");

  await rx.click();
  await page.waitForSelector("#psassist-host .reftxt .rt", { timeout: 20000 });
  const testo = await $panel(page, ".reftxt").innerText();
  check(scen, /RADIOGRAFIA TORACE 2 PROIEZIONI/.test(testo), "il titolo dell'esame è nel testo");
  check(scen, /Non focolai a carattere broncopneumonico/.test(testo), `il corpo del referto, parola per parola (got: ${testo.replace(/\s+/g, " ").slice(0, 60)})`);
  check(scen, !/\u0000/.test(testo), "nessun byte di codifica lasciato a vista");
  check(scen, !/Ospedale di esempio|DOTTORE ESEMPIO/.test(testo) && /Quesito Diagnostico: dispnea/.test(testo),
    `via l'intestazione dell'ospedale e la firma del medico, il quesito resta (got: ${testo.replace(/\s+/g, " ").slice(0, 160)})`);
  check(scen, /Non focolai a carattere broncopneumonico\./.test(await $panel(page, ".wuex").first().innerText().catch(() => "")),
    "sulla riga chiusa, una riga: la prima frase del referto (non il titolo)");

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await $panel(page, "#copytxt").click();
  await page.waitForTimeout(250);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check(scen, /Ombra cardiaca nei limiti/.test(clip) && /^\d\d\/\d\d \d\d:\d\d · TC ENCEFALO · ROSSI MARIO\n/.test(clip),
    `si copia per il diario, con ora, esame e paziente (got: ${clip.split("\n")[0]})`);
  check(scen, /intestazione non verificata/.test(await $panel(page, ".wuitem.aperto").innerText()),
    "un referto senza codice fiscale né nome e data di nascita si mostra, ma «intestazione non verificata»");

  // and the PDF is always one tap away
  const [popup] = await Promise.all([
    page.waitForEvent("popup", { timeout: 8000 }).catch(() => null),
    $panel(page, "#apripdf").click(),
  ]);
  check(scen, !!popup, "il PDF resta a un tocco di distanza");
  await rx.click();
  await page.waitForTimeout(200);
  check(scen, (await page.locator("#psassist-host .reftxt").count()) === 0 && (await page.locator("#psassist-host [data-esito]").count()) > 0,
    "un secondo tocco lo richiude: si resta negli esiti");
  await context.close();
}

// Il Lab senza niente da leggere e senza referti di laboratorio non è una fascia vuota: lo dice.
async function scenarioLabVuoto(browser) {
  const scen = "lab-vuoto";
  const mock = conPagina(createMock({}), (html) => html.replace(/REFERTO_SISTEMA=HL7LIS/g, "REFERTO_SISTEMA=HL7CONS"));
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForSelector("#psassist-host [data-esito]", { state: "attached", timeout: 15000 });
  const lab = (await $panel(page, ".wulab").innerText().catch(() => "")).replace(/\s+/g, " ");
  check(scen, /Nessun esame di laboratorio/.test(lab), `il Lab senza prelievi né referti dice «Nessun esame di laboratorio» (got: ${lab})`);
  await context.close();
}
// …anche con l'estensione e il link dello storico del portale: lo dice, lo storico resta un tocco nel ↻ in
// cima (non il bottone grande), e dopo una lettura che non ha trovato niente, quando l'ha letto.
async function scenarioLabVuotoPortale(browser) {
  const scen = "lab vuoto col portale";
  const mock = conPagina(createMock({}), (html) => html.replace(/REFERTO_SISTEMA=HL7LIS/g, "REFERTO_SISTEMA=HL7CONS"));
  const { context, page } = await newPage(browser, mock);
  // il service worker per finta: lo storico del portale si apre e si legge, e non c'è niente
  await context.addInitScript(() => {
    const r = (m) => (m.t === "apriStoricoSotto" ? { ok: true, tabId: 7 } : m.t === "esitoSotto" ? { ok: true, esito: "letto", esami: 0, prelievi: 0 } : { ok: false });
    window.chrome = { runtime: { id: "finta", sendMessage(m, cb) { if (typeof cb === "function") setTimeout(() => cb(r(m)), 20); } } };
  });
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForSelector("#psassist-host .wulab", { state: "attached", timeout: 15000 });
  const lab = (await $panel(page, ".wulab").innerText().catch(() => "")).replace(/\s+/g, " ");
  const grande = await $panel(page, ".wulab .grande").count(), su = await $panel(page, ".wutools #risall").count();
  check(scen, /Nessun esame di laboratorio/.test(lab) && !grande && su === 1,
    `col portale, il Lab senza niente di laboratorio dice «Nessun esame di laboratorio», e lo storico resta nel ↻ in cima (got: ${lab} · bottone grande ${grande} · in cima ${su})`);
  await $panel(page, ".wutools #risall").click();
  const letto = await page.waitForFunction(() => {
    const t = document.getElementById("psassist-host").shadowRoot.querySelector(".wulab .wuvuoto")?.textContent || "";
    return /letto \d\d:\d\d/.test(t) ? t : false;
  }, null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => "");
  check(scen, /^Nessun esame di laboratorio · letto \d\d:\d\d$/.test(letto.trim()), `letto lo storico senza trovare niente: «Nessun esame di laboratorio · letto 14:32» (got: ${letto || "niente"})`);
  await context.close();
}

// …ma se la pagina HA referti di laboratorio (HL7LIS) e il portale non dà la tabella, il Lab NON dice
// «Nessun esame di laboratorio» e il bottone «Carica i valori» resta.
async function scenarioLabConRefertiPortale(browser) {
  const scen = "lab con referti, portale senza tabella";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await context.addInitScript(() => {
    const r = (m) => (m.t === "apriStoricoSotto" ? { ok: true, tabId: 7 } : m.t === "esitoSotto" ? { ok: true, esito: "letto", esami: 0, prelievi: 0 } : { ok: false });
    window.chrome = { runtime: { id: "finta", sendMessage(m, cb) { if (typeof cb === "function") setTimeout(() => cb(r(m)), 20); } } };
  });
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForSelector("#psassist-host .wulab", { state: "attached", timeout: 15000 });
  // il caricamento da solo (finto: non trova niente) finisce; poi si guarda il Lab
  await page.waitForFunction(() => !/Leggo i valori/.test(document.getElementById("psassist-host").shadowRoot.querySelector(".wulab")?.textContent || "x"), null, { timeout: 15000 }).catch(() => {});
  const lab = (await $panel(page, ".wulab").innerText().catch(() => "")).replace(/\s+/g, " ");
  const bottone = await $panel(page, ".wulab #risall").count();
  // (il bottone grande c'è, o — se il caricamento da solo non è finito — il «↓ N» che lo sostituisce)
  check(scen, !/Nessun esame di laboratorio/.test(lab) && (bottone === 1 || /↓ \d/.test(lab)),
    `con referti di laboratorio nella pagina il Lab non dice «Nessun esame» e resta da caricare (got: ${lab} · bottone ${bottone})`);
  await context.close();
}

// Un nome che il pannello non conosce, e una riga che non sa leggere, devono
// diventare un avviso: mai un buco che il medico scopre da solo.
async function scenarioNomiInattesi(browser) {
  const scen = "nomi-inattesi";
  const mock = createMock({ withResults: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForSelector("#psassist-host .sec", { timeout: 10000 });
  await $panel(page, "#risall").click();
  await attendiTabella(page, 2);

  // niente riga ambra sullo schermo: il dettaglio sta nel Registro (nomi non in elenco, righe non lette con il valore)
  check(scen, (await page.locator("#psassist-host .avvnomi").count()) === 0, "nessuna riga ambra «nomi non in elenco» sullo schermo del medico");
  const reg = await registroDi(page);
  check(scen, /non in elenco \(scritti per esteso\): Ricerca sangue occulto/.test(reg), `il Registro dice quale nome non è in elenco (got: ${reg.slice(-160)})`);
  check(scen, /righe non lette: .*Aspetto del campione = limpido/.test(reg), `e la riga che non ha letto, col suo valore (got: ${reg.slice(-160)})`);

  // il nome sconosciuto è scritto per esteso, non abbreviato a caso
  const tabella = await $panel(page, ".sttab").innerText();
  check(scen, /Ricerca sangue occulto/.test(tabella) && !/^Ricerca$/m.test(tabella),
    "un nome non in elenco è scritto per esteso, non ridotto a un'ipotesi");
  check(scen, /POSITIVO/.test(tabella), "e il suo valore c'è");
  check(scen, (await page.locator("#psassist-host .sttab th.stn.grezza").count()) === 1,
    "ed è marcato come non riconosciuto");

  // e i valori conosciuti non vengono toccati
  check(scen, /\bHb\b/.test(tabella) && /\bGB\b/.test(tabella), "gli esami noti restano con la loro sigla");
  await context.close();
}

// Il Cronometro e i Riferimenti non ci sono più (onda 3.86): niente voci nel
// menu ⋯, niente chip in intestazione, e i tempi che il cronometro teneva in
// memoria se ne vanno da soli alla prima pagina.
async function scenarioTempi(browser) {
  const scen = "via il cronometro";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host .card", { state: "attached" });
  await page.evaluate(() => localStorage.setItem("psassist:tempi.v1", JSON.stringify([{ id: "t1", titolo: "Visita ed esami", paz: "ROSSI MARIO", ep: "999001", inizio: Date.now() - 5 * 60e3 }])));
  await page.reload();
  await page.waitForSelector("#psassist-host .card", { state: "attached" });
  check(scen, (await page.evaluate(() => localStorage.getItem("psassist:tempi.v1"))) === null, "i tempi del cronometro di prima se ne vanno dalla memoria (col nome del paziente)");
  check(scen, (await $panel(page, ".tchip, #tapri, #tstop").count()) === 0, "nessun cronometro in intestazione, nemmeno uno che correva");
  await $panel(page, "#menubtn").click();
  await $panel(page, ".menu").waitFor();
  check(scen, (await $panel(page, ".menu #tempimenu, .menu #rifmenu").count()) === 0 && !/Cronometro|Riferimenti/.test(await $panel(page, ".menu").innerText()),
    "nel menu ⋯ niente Cronometro né Riferimenti");
  await context.close();
}

// Promemoria: «11:30 tropo», e accanto al nome una pill che dice quanto manca.
// Prima l'orario letto dal testo (la funzione com'è nel sorgente, caso per
// caso); poi nel browser vero, con l'orologio finto: il campo della nota e
// quello della Lista, i colori che cambiano col tempo SENZA ridisegnare (né
// rubare il fuoco a chi scrive), ✓ Fatto con Annulla, +15 min, la pill
// ridotta, la Stanza, 🗑 e «Svuota l'elenco». E nessuna richiesta di rete.
// I Da fare del paziente in cima alla sua scheda, come la lista dei Pazienti:
// solo i suoi, su ogni scheda; il campo aggiunge a lui; senza voci, niente.
async function scenarioDaFareInCima(browser) {
  const scen = "da fare in cima";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock, { finestra: "centro" });
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await page.evaluate(() => {
    const ora = Date.now(), m = 60e3;
    localStorage.setItem("psassist:dafare.v1", JSON.stringify({
      999001: [{ id: "a1", testo: "tropo di controllo", t: ora + 30 * m, fatto: null, ord: 0, ts: ora }, { id: "a2", testo: "chiamare la figlia", t: null, fatto: null, ord: 1, ts: ora }],
      999002: [{ id: "b1", testo: "RX torace", t: null, fatto: null, ord: 0, ts: ora }],
    }));
    localStorage.removeItem("psassist:paziente.dafare.v1");
  });
  await page.reload();
  await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" });
  if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
  await $panel(page, ".tdcard.solo").waitFor({ timeout: 5000 }).catch(() => {});
  const blocco = () => page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot, c = r.querySelector(".tdcard.solo");
    const tabs = r.querySelector('.seg[role="tablist"]'), all = r.querySelector(".hdavs");
    return c ? { voci: [...c.querySelectorAll(".tdi .tdtx")].map((x) => x.textContent), n: c.querySelector(".tdn")?.textContent || "",
      chi: [...c.querySelectorAll(".tdchi")].filter((x) => x.offsetParent).length, segnaposto: c.querySelector("#tdin")?.placeholder || "",
      sopraSchede: !!tabs && !!(c.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING),
      sottoAllergie: !all || !!(all.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING),
      testa: r.querySelector('.hdpaz .dfic')?.className || "" } : null;
  });
  const b1 = await blocco();
  check(scen, !!b1 && b1.voci.join("|") === "tropo di controllo|chiamare la figlia" && b1.n === "2" && b1.chi === 0 && /^\+ nota per ROSSI M…$/.test(b1.segnaposto),
    `in cima alla scheda di ROSSI solo i suoi due Da fare (niente BIANCHI, niente cognome a sinistra), «+ nota per ROSSI M…» (got: ${JSON.stringify(b1)})`);
  check(scen, !!b1 && b1.sopraSchede && b1.sottoAllergie, "sotto le allergie, sopra le schede");
  await shotSide(page, "dafare-in-cima");
  // il campo: Invio aggiunge a lui
  await $panel(page, "#tdin").fill("ecg tra 30 min");
  await $panel(page, "#tdin").press("Enter");
  const suoi = await page.evaluate(() => JSON.parse(localStorage.getItem("psassist:dafare.v1"))["999001"].map((x) => x.testo + (x.t ? "@" : "")));
  check(scen, suoi.join("|") === "tropo di controllo@|chiamare la figlia|ecg@" && (await blocco())?.voci.length === 3,
    `Invio: a lui, con l'ora letta dal testo, e la lista si rifà sul posto (got: ${suoi.join(" | ")})`);
  // la spunta, sul posto
  await $panel(page, '.tdcard.solo .tdi[data-id="a2"] .dfck').click();
  check(scen, (await page.evaluate(() => JSON.parse(localStorage.getItem("psassist:dafare.v1"))["999001"].find((x) => x.id === "a2").fatto)) > 0,
    "la spunta tonda la fa, come nella lista dei Pazienti");
  // su ogni scheda del paziente
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForTimeout(200);
  check(scen, (await blocco())?.voci.length === 3, "resta in cima anche sugli Esiti");
  // ridotto a una barra (per conto suo: il Da fare dei Pazienti non cambia)
  await $panel(page, ".tdcard.solo #tdtog").click();
  await page.waitForTimeout(150);
  const ridotto = await page.evaluate(() => { const r = document.getElementById("psassist-host").shadowRoot, c = r.querySelector(".tdcard.solo");
    return c ? { chiusa: c.classList.contains("chiusa"), voci: c.querySelectorAll(".tdi").length, testa: r.querySelector(".hdpaz .dfic")?.className || "" } : null; });
  check(scen, ridotto?.chiusa && ridotto.voci === 0 && (await page.evaluate(() => localStorage.getItem("psassist:tabellone.dafare.v1"))) === null,
    `ridotto: una barra «Da fare 2», e il Da fare dei Pazienti resta com'è (got: ${JSON.stringify(ridotto)})`);
  check(scen, !/\bdfprima\b/.test(b1.testa) && /\bdfprima\b/.test(ridotto?.testa || ""),
    `«Da fare» una volta sola: col blocco aperto l'intestazione dice solo quante; ridotto il blocco, la prima voce (got: ${b1.testa} → ${ridotto?.testa})`);
  await $panel(page, ".tdcard.solo #tdtog").click();
  // senza voci: niente blocco
  await page.evaluate(() => localStorage.setItem("psassist:dafare.v1", JSON.stringify({})));
  await page.reload();
  await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" });
  if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
  await page.waitForTimeout(300);
  check(scen, (await $panel(page, ".tdcard").count()) === 0, "senza Da fare, niente blocco: basta l'icona nell'intestazione");
  await context.close();
}

async function scenarioPromemoria(browser) {
  const scen = "da fare";
  const leggi = prendi("leggiPromemoria"), tempo = prendi("promTempo");
  const alle = (g, h, m) => new Date(2026, 9, g, h, m).getTime();
  const dieci = alle(5, 10, 0);
  const casi = [
    ["alle 11.30 tropo", alle(5, 11, 30), "tropo"], ["ore 15.30 consulenza", alle(5, 15, 30), "consulenza"], ["h 9.10 EGA", alle(5, 9, 10), "EGA"], ["15:30 RX", alle(5, 15, 30), "RX"], ["tra 30 min EGA", alle(5, 10, 30), "EGA"], ["+30′ EGA", alle(5, 10, 30), "EGA"], ["11:30 tropo", alle(5, 11, 30), "tropo"], ["11h30 tropo", alle(5, 11, 30), "tropo"],
    ["tropo 11h", alle(5, 11, 0), "tropo"], ["alle 14 consulenza", alle(5, 14, 0), "consulenza"],
    ["tra 2h ECG", alle(5, 12, 0), "ECG"], ["+2h ECG", alle(5, 12, 0), "ECG"], ["2h ECG", alle(5, 12, 0), "ECG"],
    ["2h30 emocromo", alle(5, 12, 30), "emocromo"], ["90m lattati", alle(5, 11, 30), "lattati"], ["30 min EGA", alle(5, 10, 30), "EGA"],
    ["30' EGA", alle(5, 10, 30), "EGA"], ["tra 45 minuti rivalutare", alle(5, 10, 45), "rivalutare"], ["tra 2 ore RX", alle(5, 12, 0), "RX"],
    ["entro le 14:30 dimissione", alle(5, 14, 30), "dimissione"], ["entro 2h RX", alle(5, 12, 0), "RX"],
    ["08:30 tropo", alle(5, 8, 30), "tropo"],    // passata da un'ora e mezza: oggi, già scaduta
    ["07:30 tropo", alle(6, 7, 30), "tropo"],    // passata da più di 2 ore: domani (il turno di notte)
    ["11:30", alle(5, 11, 30), "promemoria"], ["ECG alle 11:30, poi tra 2h", alle(5, 11, 30), "ECG poi tra 2h"],
    ["K 3.50 ricontrollo tra 2h", alle(5, 12, 0), "K 3.50 ricontrollo"],   // un numero col punto cede a un orario vero
    ["tropo", null], ["11.30 tropo", null], ["Hb 9.10", null], ["Hb 9.10 ricontrollare", null], ["K 5.30", null], ["K 5,30 da ripetere", null], ["9,10", null], ["PA 120/80", null], ["pH 7.30", null], ["morfina 2 mg", null], ["25:00 tropo", null], ["tra 30h tropo", null], ["", null],
  ];
  const sbagliati = casi.filter(([s, t, testo]) => {
    const r = leggi(s, dieci);
    return t === null ? r !== null : !r || r.t !== t || r.testo !== testo;
  }).map(([s]) => `${s} → ${JSON.stringify(leggi(s, dieci))}`);
  check(scen, !sbagliati.length, `l'orario si legge dal testo: ${casi.length} casi alle 10:00, assoluti, fra quanto, passati e rifiutati (sbagliati: ${sbagliati.join(" | ") || "nessuno"})`);
  const notte = leggi("00:30 tropo", alle(5, 23, 30)), mezzanotte = leggi("23:30 tropo", alle(6, 1, 0));
  check(scen, notte?.t === alle(6, 0, 30) && mezzanotte?.t === alle(5, 23, 30),
    "a cavallo della mezzanotte: alle 23:30 «00:30» è fra un'ora, all'1:00 «23:30» è di un'ora e mezza fa");
  check(scen, leggi("tra 1h " + "x".repeat(60), dieci).testo.length === 40 && leggi("tra 1h " + "x".repeat(200), dieci, 120).testo.length === 120,
    "la cosa da fare si tiene corta: 40 caratteri per il telefono, 120 nella lista");
  const tempi = [[100, "1h40"], [40, "40m"], [0, "ora"], [-5, "−5m"], [-80, "−1h20"]].map(([m, atteso]) => [tempo(dieci + m * 60e3, dieci), atteso]);
  check(scen, tempi.every(([a, b]) => a === b), `quanto manca, corto: ${tempi.map(([a]) => a).join(" · ")}`);
  const banda = prendi("promBanda");
  const bande = [16, 15, 1, 0, -1].map((m) => banda(dieci + m * 60e3, dieci) || "quieta");
  check(scen, bande.join(",") === "quieta,amb,amb,ros,ros", `il colore dell'icona: ambra dai 15′ prima, rossa scaduto (${bande.join(", ")})`);

  // ---- nel browser, con l'orologio finto alle 10 di mattina
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  // (il blocco Da fare in cima alla scheda, ridotto a una barra: qui si guarda l'icona dell'intestazione,
  // che col blocco aperto dice solo quante — vedi sotto, e «da fare in cima»)
  await context.addInitScript(() => { try { if (!localStorage.getItem("psassist:paziente.dafare.v1")) localStorage.setItem("psassist:paziente.dafare.v1", JSON.stringify({ chiusa: true })); } catch { /* niente */ } });
  await page.clock.install({ time: new Date(2026, 9, 5, 10, 0) });
  const apri = async () => {
    await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" });
    if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
    await page.waitForSelector("#psassist-host .card", { state: "attached" });
  };
  await page.goto(mock.patientUrl.replace("999001", "999002"));
  await apri();
  await page.goto(mock.patientUrl);
  await apri();
  await page.waitForSelector("#psassist-host .hd .dfic", { state: "attached" });
  await page.waitForLoadState("load");
  let richieste = 0;
  page.on("request", () => { richieste++; });
  const archivio = () => page.evaluate(() => JSON.parse(localStorage.getItem("psassist:dafare.v1") || "{}"));
  const voci = async (ep = "999001") => ((await archivio())[ep] || []).map((x) => x.testo);
  const icona = (dove) => $panel(page, `${dove} .dfic`).first();
  const testoIcona = async (dove) => ((await icona(dove).count()) ? (await icona(dove).innerText()).replace(/\s+/g, " ").trim() : null);
  const colore = (dove) => icona(dove).evaluate((b) => (b.classList.contains("ros") ? "rossa" : b.classList.contains("amb") ? "ambra" : "quieta"));
  const fuocoId = () => page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.id || "");
  const voceLi = (testo) => $panel(page, `.dfpop .dfi:has(.dftx:text-is("${testo}"))`);

  // la nota separata non c'è più: nell'intestazione, accanto agli identificativi, l'icona
  check(scen, (await $panel(page, "#nota").count()) === 0 && (await $panel(page, ".notaw").count()) === 0, "il campo della nota non c'è più");
  const vicino = await page.evaluate(() => {
    // (dall'ultimo degli identificativi: l'episodio, o l'ultima chip Allergie/Attenzione quando stanno nella riga del nome)
    const r = document.getElementById("psassist-host").shadowRoot, i = r.querySelector(".hd .dfic")?.getBoundingClientRect();
    const s = [r.querySelector(".hd .sub"), ...r.querySelectorAll(".hd .hdav")].filter(Boolean).map((x) => x.getBoundingClientRect())
      .sort((x, y) => y.right - x.right)[0];
    return !!s && !!i && i.left >= s.right - 1 && i.left - s.right < 40 && Math.abs((i.top + i.bottom) / 2 - (s.top + s.bottom) / 2) < 8;
  });
  check(scen, vicino && (await testoIcona(".hd")) === "" && (await $panel(page, ".hd .dfic.vuota").count()) === 1,
    "nell'intestazione, subito dopo gli identificativi, l'icona «Da fare», vuota");
  // un tocco: la lista si apre lì, col cursore nel campo
  await icona(".hd").click();
  await $panel(page, ".dfpop").waitFor();
  check(scen, (await fuocoId()) === "dfin" && /Da fare · ROSSI MARIO/.test(await $panel(page, ".dfhd").innerText()),
    "un tocco apre la lista sotto l'icona, col nome del paziente e il cursore nel campo");
  check(scen, (await $panel(page, "#dfin").getAttribute("placeholder")) === "+ nota" && (await $panel(page, ".dfl li").count()) === 0,
    "vuota: solo il campo su una riga, «+ nota», senza frasi");
  await $panel(page, "#dfin").fill("chiamare la figlia");
  await $panel(page, "#dfin").press("Enter");
  // un valore clinico col punto non è un'ora: nessun promemoria, nemmeno nel suggerimento
  // (3.98.6: il suggerimento sotto il campo si rifà al fotogramma dopo il tasto, non nel tasto: un attimo)
  await $panel(page, "#dfin").fill("Hb 9.10 ricontrollare");
  await page.waitForTimeout(150);
  check(scen, (await $panel(page, ".dfhint").innerText().catch(() => "")).trim() === "", "«Hb 9.10 ricontrollare»: nessun orario letto dentro un valore");
  await $panel(page, "#dfin").fill("tra 45m EGA");
  await page.waitForFunction(() => /promemoria/.test(document.getElementById("psassist-host")?.shadowRoot?.querySelector(".dfhint")?.textContent || ""), null, { timeout: 3000 }).catch(() => {});
  const hint =await $panel(page, ".dfhint").innerText();
  check(scen, /promemoria: .*tra 45 min/.test(hint), `con un'ora, mentre scrivi dice quando sarà (got: ${hint})`);
  await $panel(page, "#dfin").press("Enter");
  await $panel(page, "#dfin").fill("tropo 11:30");
  await $panel(page, "#dfin").press("Enter");
  const tre = (await archivio())["999001"] || [];
  check(scen, tre.map((x) => x.testo).join("|") === "chiamare la figlia|EGA|tropo" && tre[0].t === null && tre[1].t === alle(5, 10, 45) && tre[2].t === alle(5, 11, 30)
    && !/ROSSI/.test(JSON.stringify(await archivio())),
    `Invio aggiunge in fondo: una cosa da fare senza ora, due promemoria con l'ora; per episodio, mai il nome (got: ${JSON.stringify(tre.map((x) => [x.testo, x.t]))})`);
  check(scen, (await $panel(page, ".dfpop .dfi").count()) === 3 && (await fuocoId()) === "dfin" && (await $panel(page, "#dfin").inputValue()) === "",
    "le voci compaiono subito, e il campo resta pronto per la prossima");
  check(scen, (await testoIcona(".hd")) === "chiamare la figlia +2" && (await colore(".hd")) === "quieta",
    `l'icona dice la prima voce aperta e quante altre: «chiamare la figlia +2», tranquilla (got: ${await testoIcona(".hd")})`);
  const ore = await $panel(page, ".dfpop .dft").allInnerTexts();
  check(scen, ore.join(",") === "10:45,11:30", `un promemoria mostra la sua ora (got: ${ore.join(", ")})`);
  // una riga sola, l'ora DAVANTI al testo; la maniglia, +15′ e ✕ solo passandoci sopra
  const comeRiga = (testo) => voceLi(testo).evaluate((li) => {
    const s = (sel) => li.querySelector(sel), op = (el) => (el ? +getComputedStyle(el).opacity : -1), t = s(".dft"), x = s(".dftx");
    return { prima: !!t && t.getBoundingClientRect().right <= x.getBoundingClientRect().left, h: Math.round(li.getBoundingClientRect().height),
      grip: op(s(".dfgrip")), piu: op(s(".dfpiu")), via: !!s(".dfx") && s(".dfx").getClientRects().length > 0 && op(s(".dfx")) > 0 };
  });
  await page.mouse.move(5, 5);
  const quieta = await comeRiga("tropo");
  await voceLi("tropo").hover();
  const sopra = await comeRiga("tropo");
  check(scen, quieta.prima && quieta.h <= 30, `una riga sola, l'ora davanti al testo (got: ${JSON.stringify(quieta)})`);
  check(scen, quieta.grip === 0 && quieta.piu === 0 && !quieta.via && sopra.grip === 1 && sopra.piu === 1 && sopra.via,
    `la maniglia, «+15′» e ✕ non si vedono finché non ci passi sopra (got: ${JSON.stringify({ quieta, sopra })})`);
  await shot(page, "onda3-dafare-aperta");

  // riordinare: trascinando la maniglia, e da tastiera (Alt+↑/↓)
  const grip = await voceLi("tropo").locator(".dfgrip").boundingBox(), primo = await voceLi("chiamare la figlia").boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y - 8, { steps: 4 });
  await page.mouse.move(grip.x + grip.width / 2, primo.y + 4, { steps: 6 });
  await page.mouse.up();
  check(scen, (await voci()).join("|") === "tropo|chiamare la figlia|EGA", `trascinata in cima, l'ordine si salva (got: ${(await voci()).join(" | ")})`);
  await voceLi("chiamare la figlia").locator(".dfck").focus();
  await page.keyboard.press("Alt+ArrowUp");
  check(scen, (await voci()).join("|") === "chiamare la figlia|tropo|EGA"
    && await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.closest(".dfi")?.querySelector(".dftx")?.textContent === "chiamare la figlia"),
    `Alt+↑ la sposta su di uno, e il fuoco la segue (got: ${(await voci()).join(" | ")})`);
  check(scen, /Spostata: 1ª/.test(await $panel(page, ".dfsr").innerText()), "e lo dice a chi usa il lettore di schermo");
  await page.keyboard.press("Escape");
  check(scen, (await $panel(page, ".dfpop").count()) === 0 && (await $panel(page, ".card").count()) === 1
    && await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.classList.contains("dfic")),
    "Esc chiude la lista (il pannello resta aperto) e il fuoco torna sull'icona");

  // il tempo passa: ambra 15 minuti prima, rossa scaduto — sul posto, stesso elemento
  await page.evaluate(() => { document.getElementById("psassist-host").shadowRoot.querySelector(".hd .dfic").__stessa = 1; });
  await page.clock.fastForward("29:00");   // 10:29: l'EGA è fra 16 minuti
  const a29 = await colore(".hd"), t29 = await testoIcona(".hd");
  await page.clock.fastForward("02:00");   // 10:31: fra 14
  const a31 = { colore: await colore(".hd"), stessa: await icona(".hd").evaluate((b) => b.__stessa === 1), tit: await icona(".hd").getAttribute("title") };
  check(scen, a29 === "quieta" && a31.colore === "ambra" && a31.stessa && /EGA · tra 14 min/.test(a31.tit),
    `a 16′ tranquilla, a 14′ ambra, rifatta sul posto, e il passaggio del mouse le dice tutte (got: ${a29} → ${JSON.stringify(a31)})`);
  // ambra o rossa, l'intestazione dice la voce che scade col tempo che manca (come la pill), non la prima
  const sveglia = () => icona(".hd").evaluate((b) => /cy="9" r="5.2"/.test(b.innerHTML));
  const t31 = { t: await testoIcona(".hd"), sveglia: await sveglia() };
  check(scen, t29 === "chiamare la figlia +2" && t31.t === "14m EGA +2" && t31.sveglia,
    `ambra: «⏰ 14m EGA +2» al posto della prima voce (got: «${t29}» → ${JSON.stringify(t31)})`);
  await page.clock.fastForward("15:00");   // 10:46: scaduto
  const scaduto = { colore: await colore(".hd"), anima: await icona(".hd").evaluate((b) => getComputedStyle(b).animationName), t: await testoIcona(".hd") };
  check(scen, scaduto.colore === "rossa" && scaduto.anima === "prBagliore", `scaduto: rossa, col bagliore lento di sempre (got: ${JSON.stringify(scaduto)})`);
  check(scen, scaduto.t === "−1m EGA +2", `e dice «⏰ −1m EGA +2» (got: «${scaduto.t}»)`);
  // la sveglia sulla pill ridotta continua a suonare, sulla voce con l'ora
  await $panel(page, "#collapse").click();
  const segno = (await $panel(page, "#expand .prurg").count()) ? (await $panel(page, "#expand .prurg").innerText()).trim() : "";
  check(scen, segno === "−1m · EGA", `ridotto, la pill porta la sveglia del promemoria scaduto (got: «${segno}»)`);
  await $panel(page, "#expand").click();
  await page.waitForSelector("#psassist-host .card", { state: "attached" });

  // spuntare: barrata, resta 5 minuti (si può togliere la spunta), poi se ne va
  await icona(".hd").click();
  await $panel(page, ".dfpop").waitFor();
  await voceLi("EGA").locator(".dfck").click();
  const spunta = { classe: await voceLi("EGA").evaluate((li) => li.classList.contains("fatto")), aria: await voceLi("EGA").locator(".dfck").getAttribute("aria-checked"),
    barrata: await voceLi("EGA").locator(".dftx").evaluate((t) => getComputedStyle(t).textDecorationLine) };
  check(scen, spunta.classe && spunta.aria === "true" && spunta.barrata === "line-through" && (await testoIcona(".hd")) === "chiamare la figlia +1" && (await colore(".hd")) === "quieta",
    `la spunta tonda: barrata, al suo posto; l'icona conta una altra e torna tranquilla (got: ${JSON.stringify(spunta)}, «${await testoIcona(".hd")}»)`);
  await voceLi("tropo").locator(".dfck").click();
  await voceLi("tropo").locator(".dfck").click();
  check(scen, (await voceLi("tropo").locator(".dfck").getAttribute("aria-checked")) === "false" && (await testoIcona(".hd")) === "chiamare la figlia +1", "un secondo tocco toglie la spunta");
  await page.clock.fastForward("04:30");
  check(scen, (await voceLi("EGA").count()) === 1 && (await voci()).includes("EGA"), "dopo 4 minuti e mezzo la voce fatta c'è ancora");
  await page.clock.fastForward("01:00");
  // (3.90) leggere non scrive: dalla memoria se ne va con la scrittura dopo (il testo cambiato, qui sotto)
  check(scen, (await voceLi("EGA").count()) === 0 && (await voci()).includes("EGA") && (await $panel(page, ".dfpop .dfi").count()) === 2,
    `passati i 5 minuti se ne va dalla lista aperta; in memoria resta fino alla prossima scrittura, perché leggere non scrive (got: ${(await voci()).join(" | ")})`);
  // un tocco sul testo lo modifica: Invio salva, Esc lascia com'era; ✕ cancella
  await voceLi("chiamare la figlia").locator(".dftx").click();
  await $panel(page, ".dfpop .dfmod").fill("chiamare la figlia stasera");
  await $panel(page, ".dfpop .dfmod").press("Enter");
  check(scen, (await voci()).join("|") === "chiamare la figlia stasera|tropo" && (await $panel(page, ".dfpop").count()) === 1 && (await $panel(page, ".dfpop .dfmod").count()) === 0,
    `un tocco sul testo lo modifica, Invio salva, la lista resta aperta (got: ${(await voci()).join(" | ")})`);
  await voceLi("tropo").locator(".dftx").click();
  await $panel(page, ".dfpop .dfmod").fill("niente");
  await $panel(page, ".dfpop .dfmod").press("Escape");
  check(scen, (await voci()).join("|") === "chiamare la figlia stasera|tropo" && (await $panel(page, ".dfpop").count()) === 1 && (await voceLi("tropo").count()) === 1,
    "Esc nel campo lascia la voce com'era (e non chiude la lista)");
  await $panel(page, "#dfin").fill("da togliere");
  await $panel(page, "#dfin").press("Enter");
  await voceLi("da togliere").hover();
  await voceLi("da togliere").locator(".dfx").click();
  check(scen, (await voci()).join("|") === "chiamare la figlia stasera|tropo" && (await testoIcona(".hd")) === "chiamare la figlia stasera +1", "✕ la cancella, dalla lista e dalla memoria; l'icona si rifà");
  await page.keyboard.press("Escape");

  // Sempre in vista, in un posto solo: aperta la finestra, l'icona nell'intestazione
  // (la prima voce, poi «+N»), e niente striscia dentro; ridotto il pannello, sotto la
  // pill (la prima è la nota); un tocco apre la lista
  const righeNota = async (sel) => ((await $panel(page, `${sel}:not([hidden])`).count()) ? (await $panel(page, `${sel} .dfr`).allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()) : []);
  const testa = { strisce: await $panel(page, ".card .dfnota").count(), t: await testoIcona(".hd"), prima: (await $panel(page, ".hd .dfic .dfict").innerText().catch(() => "")).trim() };
  check(scen, testa.strisce === 0 && testa.prima === "chiamare la figlia stasera" && testa.t === "chiamare la figlia stasera +1",
    `aperta la finestra, col blocco in cima ridotto: niente striscia, l'intestazione dice la prima voce e «+1» (got: ${JSON.stringify(testa)})`);
  // il blocco aperto: le voci sono lì, e l'intestazione dice solo quante (la stessa riga non si legge due volte)
  await $panel(page, ".tdcard.solo #tdtog").click();
  await page.waitForTimeout(150);
  const testa0 = { blocco: await $panel(page, ".tdcard.solo:not(.chiusa)").count(), t: await testoIcona(".hd"), prima: await $panel(page, ".hd .dfic .dfict").count() };
  check(scen, testa0.blocco === 1 && testa0.t === "2" && testa0.prima === 0,
    `col blocco aperto in cima: nell'intestazione solo l'icona e «2», non la stessa riga una seconda volta (got: ${JSON.stringify(testa0)})`);
  await $panel(page, ".tdcard.solo #tdtog").click();
  await page.waitForTimeout(150);
  await $panel(page, "#collapse").click();
  const nr = await righeNota(".dfnota");
  const posto = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot, p = r.querySelector("#expand").getBoundingClientRect(), n = r.querySelector(".dfnota").getBoundingClientRect();
    return { sotto: n.top >= p.bottom && n.top - p.bottom < 12, dentro: n.left >= 0 && n.right <= innerWidth, w: Math.round(n.width), h: Math.round(n.height) };
  });
  check(scen, nr.join("|") === "chiamare la figlia stasera|11:30 tropo" && posto.sotto && posto.dentro && posto.w <= 290 && posto.h <= 90,
    `ridotto: sotto la pill, piccole, le cose da fare (got: ${nr.join(" | ")} · ${JSON.stringify(posto)})`);
  await shot(page, "dafare-nota-pill");
  const rigaNota = await $panel(page, ".dfnota .dfr").first().evaluate((r) => ({ h: Math.round(r.getBoundingClientRect().height), f: getComputedStyle(r).fontSize, o: !!r.querySelector(".dfo") }));
  await $panel(page, ".dfnota").click();
  await $panel(page, ".dfpop").waitFor();
  check(scen, (await $panel(page, ".card").count()) === 0 && (await $panel(page, ".dfpop .dfi").count()) === 2, "un tocco apre la lista lì, senza aprire la finestra");
  const sopraNota = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot, n = r.querySelector(".dfnota").getBoundingClientRect(), p = r.querySelector(".dfpop").getBoundingClientRect(), i = r.querySelector(".dfpop .dfi");
    return { copre: p.top <= n.top + 1 && p.bottom >= n.bottom && p.left <= n.left && p.right >= n.right, h: Math.round(i.getBoundingClientRect().height), f: getComputedStyle(i).fontSize };
  });
  check(scen, sopraNota.copre && rigaNota.o && rigaNota.h === sopraNota.h && rigaNota.f === sopraNota.f,
    `la lista si apre al posto della nota (le stesse righe, una volta sola), righe uguali (got: ${JSON.stringify({ rigaNota, sopraNota })})`);
  for (const t of ["terza", "quarta"]) { await $panel(page, "#dfin").fill(t); await $panel(page, "#dfin").press("Enter"); }
  check(scen, (await righeNota(".dfnota")).join("|") === "chiamare la figlia stasera|11:30 tropo|terza" && /^\+1$/.test((await $panel(page, ".dfnota .dfpiun").innerText().catch(() => "")).trim()),
    "al più tre righe, poi «+1»: rifatte sul posto mentre scrivi");
  for (const t of ["quarta", "terza"]) { await voceLi(t).hover(); await voceLi(t).locator(".dfx").click(); }
  await page.keyboard.press("Escape");
  check(scen, (await $panel(page, ".dfpop").count()) === 0 && (await righeNota(".dfnota")).length === 2, "Esc la chiude");
  const finoA = richieste;   // (le due pagine aperte qui non sono del Da fare)
  await page.goto(mock.patientUrl.replace("999001", "999002"));
  await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" });
  if (await $panel(page, ".card").count()) await $panel(page, "#collapse").click();
  check(scen, (await $panel(page, "#expand").count()) === 1 && (await $panel(page, ".dfnota:not([hidden])").count()) === 0, "chi non ha niente da fare: sotto la pill niente");
  await page.goto(mock.patientUrl);
  await apri();
  await page.waitForLoadState("load");
  richieste = finoA;

  // la Lista: l'icona col numero e il post-it (la prima voce aperta) sulla riga
  await $panel(page, "#back").click();
  await $panel(page, ".pzcoda").waitFor();
  const riga = (ep) => $panel(page, `.pzrow:has([data-ep="${ep}"])`);
  // (il tabellone: sulla riga solo quante sono, niente testo)
  const r1 = { n: await testoIcona('.pzrow:has([data-ep="999001"])'), post: await riga("999001").locator(".dfpost").count() };
  check(scen, r1.n === "2" && r1.post === 0, `sulla riga: l'icona dice 2, e nessun testo (got: ${JSON.stringify(r1)})`);
  const opacita = () => riga("999002").locator(".dfic").evaluate((b) => getComputedStyle(b).opacity);
  await page.mouse.move(5, 5);
  const prima = await opacita();
  await riga("999002").hover();
  check(scen, prima === "0" && (await opacita()) === "1", `chi non ha niente da fare: l'icona compare passandoci sopra, come la ✕ (${prima} → ${await opacita()})`);
  await riga("999002").locator(".dfic").click();
  await $panel(page, ".dfpop").waitFor();
  await $panel(page, "#dfin").fill("RX torace");
  await $panel(page, "#dfin").press("Enter");
  await page.keyboard.press("Escape");
  check(scen, (await testoIcona('.pzrow:has([data-ep="999002"])')) === "1",
    "dalla riga si apre la sua lista, e la riga si aggiorna da sola");
  await shot(page, "onda3-dafare-riga");

  // nella stanza il letto è piccolo: niente icona né post-it, un pallino solo
  // (che le cose da fare le dice al passaggio del mouse); dal suo menu «Da fare…»
  await riga("999001").locator("[data-posto]").click();
  await $panel(page, '.stmenu [data-dove="letto:obi1"]').click();
  const letto = $panel(page, '[data-letto="obi1"]');
  const pallino = { n: await letto.locator(".dfic, .dfpost").count(), cls: await letto.locator(".stseg").getAttribute("class").catch(() => ""),
    tit: (await letto.locator(".stseg").getAttribute("title").catch(() => "")) || "" };
  check(scen, pallino.n === 0 && /\bstseg\b/.test(pallino.cls || "") && /da fare: chiamare la figlia/.test(pallino.tit) && /da fare: \d\d:\d\d tropo/.test(pallino.tit),
    `nel letto: niente icona né post-it, un pallino; passandoci sopra le cose da fare (got: ${JSON.stringify(pallino)})`);
  await letto.locator(".stp").click({ button: "right" });
  await $panel(page, ".stmenu").waitFor();
  check(scen, (await $panel(page, '.stmenu [data-dove="dafare"]').innerText()).replace(/\s+/g, " ").trim() === "Da fare… 2", "nel suo menu, «Da fare…» col numero");
  await $panel(page, '.stmenu [data-dove="dafare"]').click();
  await $panel(page, ".dfpop").waitFor();
  check(scen, (await $panel(page, ".dfpop .dfi").count()) === 2, "e apre la stessa lista");
  await page.keyboard.press("Escape");
  await page.clock.fastForward("45:00");   // 11:31: la troponina è scaduta
  check(scen, (await letto.locator(".stseg.ros").count()) === 1, "il promemoria scaduto fa rosso il pallino del letto (da solo, senza ridisegno)");
  check(scen, richieste === 0, `scrivere, spuntare, spostare: nessuna richiesta di rete (${richieste})`);

  // ---- la nota e i promemoria di prima (3.57) diventano voci, una volta sola
  await page.evaluate(() => {
    const pk = "psassist:patients.v1", pz = JSON.parse(localStorage.getItem(pk) || "[]");
    for (const p of pz) if (p.ep === "999002") { p.name = "BIANCHI ANNA"; p.pk = "cf:BNCNNA80A41F205X"; }
    localStorage.setItem(pk, JSON.stringify(pz));
    const ora = Date.now();
    localStorage.setItem("psassist:note.v1", JSON.stringify({
      "cf:BNCNNA80A41F205X": { t: "allergica alla penicillina\nrivalutare con gli esami", ts: ora - 3600e3 },
      "nome:NESSUNO IN ELENCO": { t: "di chi?", ts: ora },
    }));
    localStorage.setItem("psassist:promemoria.v1", JSON.stringify({ 999002: [{ id: "pvecchio", t: ora + 30 * 60e3, testo: "RX polso", ts: ora }] }));
  });
  await page.reload();
  await apri();
  await $panel(page, ".pzcoda").waitFor().catch(() => {});
  const mig = await page.evaluate(() => ({
    d: JSON.parse(localStorage.getItem("psassist:dafare.v1") || "{}")["999002"] || [],
    note: JSON.parse(localStorage.getItem("psassist:note.v1") || "{}"), vecchi: localStorage.getItem("psassist:promemoria.v1"),
  }));
  check(scen, mig.d.map((x) => x.testo).join("|") === "allergica alla penicillina · rivalutare con gli esami|RX torace|RX polso" && mig.d[0].t === null && mig.d[2].t > 0 && mig.d[2].id === "pvecchio",
    `migrazione: la nota è la prima voce, senza ora; il promemoria una voce con l'ora (got: ${JSON.stringify(mig.d.map((x) => [x.testo, x.t]))})`);
  check(scen, !mig.note["cf:BNCNNA80A41F205X"] && !!mig.note["nome:NESSUNO IN ELENCO"] && mig.vecchi === null,
    "la nota portata via non resta indietro; quella di nessuno in elenco aspetta; i promemoria vecchi se ne vanno");
  if (!(await $panel(page, ".pzcoda").count())) { await page.goto(mock.worklistUrl); await apri(); }
  const r2 = { n: await testoIcona('.pzrow:has([data-ep="999002"])') };
  check(scen, r2.n === "3", `e la nota è una voce: la riga ne conta 3 (got: ${JSON.stringify(r2)})`);

  // restano dopo un ricarico; fra gli archiviati niente 🗑 né «Svuota l'elenco»: dimenticare è ⋯ →
  // «Dimentica i dati…» (che porta via anche «Da fare»), e si annulla
  await riga("999002").hover();
  await riga("999002").locator(".pzx").click();
  if (!(await $panel(page, ".pzarch").count())) await $panel(page, "#archtog").click();
  check(scen, (await $panel(page, '.pzarch [data-unarch="999002"]').count()) === 1 && (await $panel(page, "[data-del], #stsvuota").count()) === 0,
    "fra gli archiviati solo «↩ riporta»: niente cestino, niente «Svuota l'elenco»");
  const daFarePrima = await archivio();
  await $panel(page, "#menubtn").click();
  await $panel(page, "#resetpaz").click();
  await $panel(page, "#resetpaz").click();
  check(scen, !Object.keys(await archivio()).length, "«Dimentica i dati…» toglie anche «Da fare»");
  await $panel(page, ".stannulla").click();
  check(scen, JSON.stringify(await archivio()) === JSON.stringify(daFarePrima) && ((await archivio())["999001"] || []).length === 2, "e Annulla lo rimette com'era");
  await context.close();
}

// Dopo una corsa fallita su una pagina esami, il carrello sullo SCHERMO è
// quello di prima: gli inserimenti sono partiti in background e la pagina non
// si è mai ricaricata. Rilanciare non deve reinserire quello che c'è già —
// sarebbe un esame ordinato due volte a un paziente vero.
async function scenarioRilancioPaginaEsami(browser) {
  const scen = "rilancio-esami";
  const mock = createMock({ neverAdd: ["324"] });   // la TROPONINA non entra mai: la corsa fallisce
  // la pagina che il medico ha davanti è quella di prima: la riga dell'EMOCROMO
  // in carrello non la mostra (gli inserimenti sono andati in background)
  let vecchia = false;
  const { context, page } = await newPage(browser, mock, {
    riscrivi: (u, html, req) => (vecchia && req.isNavigationRequest()
      ? html.replace(/<tr><td><a class="AFCDataLink" href="[^"]*Delete=Elimina[^"]*PRESTAZIONE=320[^"]*">[^<]*<\/a><\/td><\/tr>/g, "") : html),
  });
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.click('a[title="Richieste Laboratorio"]');
  await page.fill('form[name="RICHIESTACrea"] textarea[name="QUESITO_DIAGNOSTICO"]', "controllo");
  await page.click('form[name="RICHIESTACrea"] input[name="Update"]');
  await page.waitForSelector('form[name="Prestazioni"]', { timeout: 20000 });
  await page.waitForSelector("#psassist-host", { state: "attached" });

  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  vecchia = true;
  await $panel(page, "#go").click();
  // fallisce sulla TROPONINA: si finisce sul carrello della richiesta (POC)
  await errore(page, { su: /RISORSA_ID=00660001P/ });

  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, mock.state.insertCount[`${rid}:320`] === 1,
    `la prima corsa manda un inserimento (got ${mock.state.insertCount[`${rid}:320`]})`);
  await apriStriscia(page);
  check(scen, (await $panel(page, ".banner.err").count()) === 1, "e fallisce sull'esame che non entra");

  // «Chiudi»: niente resta scelto — l'emocromo è in carrello, la TROPONINA è da
  // controllare (mandata, mai vista): nessuno dei due si offre di nuovo
  await $panel(page, "#chiudi").click();
  await page.waitForSelector("#psassist-host .rcols", { timeout: 8000 });   // (la barra c'è solo con qualcosa di scelto)
  check(scen, (await $panel(page, ".selbar").count()) === 0 && (await $panel(page, "#goconfirm").count()) === 0,
    "dopo «Chiudi» non resta scelto niente: niente manca davvero");
  // il medico rimette l'emocromo a mano e rilancia da questo carrello, che
  // non lo mostra — il motore rilegge il carrello dal server
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await Promise.all([page.waitForEvent("load", { timeout: 30000 }), $panel(page, "#go").click()]);
  await striscia(page, /Conferma dal gestionale|Non partita/, 10000);
  check(scen, mock.state.insertCount[`${rid}:320`] === 1,
    `rilanciando NON lo ordina una seconda volta (got ${mock.state.insertCount[`${rid}:320`]})`);
  const reg = await registroDi(page);
  check(scen, /già presente ✓/i.test(reg), `lo ritrova nel carrello rileggendolo dal server (got ${(/[^\n]*già presente[^\n]*/.exec(reg) || ["niente"])[0].slice(0, 80)})`);
  await context.close();
}

// Tutta la sicurezza del pannello sulle stringhe che arrivano dal gestionale
// sta nel ricordarsi di chiamare esc(). Nessun test lo verificava: un esc()
// dimenticato sarebbe passato in silenzio.
async function scenarioNomeConHtml(browser) {
  const scen = "html-nel-nome";
  // (senza cifre: un titolo con una cifra non è un nome, e non arriverebbe nemmeno al pannello)
  const CATTIVO = 'ROSSI <img src=x onerror="window.__bucato=true"> "MARIO" & Co';
  const mock = createMock({ name: CATTIVO });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await page.waitForTimeout(400);

  const bucato = await page.evaluate(() => !!window.__bucato);
  check(scen, !bucato, "un nome col markup dentro non esegue niente");
  const img = await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.querySelectorAll("img").length);
  check(scen, img === 0, `e non diventa un elemento (got ${img} img nel pannello)`);
  const testo = await $panel(page, ".hd").innerText();
  check(scen, testo.includes('"MARIO"') && testo.includes("&"),
    `si legge esattamente com'è scritto (got ${testo.replace(/\s+/g, " ").slice(0, 70)})`);
  await context.close();
}

// Il laboratorio affianca al vecchio esame la sua versione «- NEW» e lascia in
// elenco tutti e due. Chi ordina vuole sempre il nuovo. La scelta si fa
// sull'elenco VIVO della pagina, non sul catalogo: i codici nuovi cambiano da
// una sede all'altra, e in una sede il catalogo non li ha mai visti.
async function scenarioEmogasNew(browser) {
  const scen = "emogas-new";
  const mock = createMock({ nuoveVersioni: { 3: "325", 166: "326" } });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, "#q").fill("dispnea");
  // si parte da quella VECCHIA, presa dall'elenco completo: è il caso di chi
  // ha in memoria il codice di sempre, o di una selezione salvata prima
  await $panel(page, "#q").fill("EMOGASANALISI VENOSA POC (");
  await $panel(page, '.acitem:has-text("EMOGASANALISI VENOSA POC (")').first().click();
  await $panel(page, "#go").click();
  await atterraCarrello(page).catch(() => {});

  const rid = Object.keys(mock.state.richieste)[0];
  const carrello = [...mock.state.richieste[rid].cart.keys()];
  check(scen, carrello.includes("325") && !carrello.includes("3"),
    `al server va la versione NEW, non la vecchia (got ${carrello})`);
  check(scen, mock.state.insertCount[`${rid}:3`] === undefined,
    "e la vecchia non viene nemmeno tentata");
  const reg = await registroDi(page);
  check(scen, /versione nuova/i.test(reg), `il Registro dice che ha cambiato (got ${(/[^.]*versione nuova[^.]*/i.exec(reg) || [])[0] || "niente"})`);

  // e dove la versione nuova NON c'è, si ordina la vecchia senza storie
  const m2 = createMock({});
  const { context: c2, page: p2 } = await newPage(browser, m2);
  await p2.goto(m2.patientUrl);
  await richieste(p2);
  await p2.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(p2, "#q").fill("dispnea");
  await $panel(p2, "#q").fill("EMOGASANALISI VENOSA POC (");
  await $panel(p2, '.acitem:has-text("EMOGASANALISI VENOSA POC (")').first().click();
  await $panel(p2, "#go").click();
  await atterraCarrello(p2).catch(() => {});
  const rid2 = Object.keys(m2.state.richieste)[0];
  check(scen, [...m2.state.richieste[rid2].cart.keys()].includes("3"),
    `senza versione nuova ordina la vecchia (got ${[...m2.state.richieste[rid2].cart.keys()]})`);

  // E dal verso opposto: il pannello parte dal codice NEW (è quello nel suo
  // catalogo), ma questa sede ha ancora solo il vecchio. Deve ordinare quello,
  // non fallire per un codice che qui non esiste.
  const m3 = createMock({});
  const { context: c3, page: p3 } = await newPage(browser, m3);
  await p3.goto(m3.patientUrl);
  await richieste(p3);
  await p3.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(p3, "#q").fill("dispnea");
  await $panel(p3, '.opt[data-code="325"]').click();
  await $panel(p3, "#go").click();
  await atterraCarrello(p3).catch(() => {});
  const rid3 = Object.keys(m3.state.richieste)[0];
  const c3cart = [...m3.state.richieste[rid3].cart.keys()];
  check(scen, c3cart.includes("3"), `chiedendo la NEW dove non c'è, ordina quella di sempre (got ${c3cart})`);
  const reg3 = await registroDi(p3);
  check(scen, /non c'è: uso/i.test(reg3), `e il Registro dice perché (got ${(/[^.]*non c'è: uso[^.]*/i.exec(reg3) || [])[0] || "niente"})`);
  await apriStriscia(p3);
  const vecchia = (await $panel(p3, ".chip.cart").filter({ hasText: "EMOGASANALISI VENOSA" }).first().innerText().catch(() => "")).replace(/\s+/g, " ");
  check(scen, /al posto di EGA VENOSA NEW/.test(vecchia),
    `e la ricevuta lo dice accanto all'esame: «al posto di EGA VENOSA NEW» (got: ${vecchia || "niente"})`);
  await c3.close();
  await c2.close();
  await context.close();
}

async function scenarioEo(browser) {
  const scen = "eo";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  // una fila di pillole, nell'ordine in cui si lavora
  const pillole = (await page.locator("#psassist-host .seg > button").allInnerTexts()).map((t) => t.replace(/\s*\d+$/, "").trim());
  check(scen, pillole.join("|") === "Richieste|Esiti|EO|Dimissioni",
    `le schermate in una fila: Richieste, Esiti, EO, Dimissioni — i Consensi stanno nelle Dimissioni (got ${pillole.join("|")})`);
  await $panel(page, '[data-seg="eo"]').click();
  await page.waitForSelector("#psassist-host [data-eocopy=\"base\"]", { timeout: 10000 });
  check(scen, !(await $panel(page, "#eoricopia").isVisible()), "«Copia di nuovo» non si vede finché non si è scelto un caso");

  // un tocco: l'EO generale è negli appunti, per intero
  await $panel(page, '[data-eocopy="base"]').click();
  await page.waitForTimeout(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check(scen, /^Vigile, orientato, eupnoico/.test(clip), "l'EO generale si copia con un tocco");
  check(scen, /Cute: integra, non lesioni, non esantemi\.$/.test(clip.trim()), "fino all'ultima riga");
  check(scen, clip.trim().split("\n").length === 5 && /^Arti inferiori:/m.test(clip), `va a capo dove serve: 5 righe (got ${clip.trim().split("\n").length})`);
  check(scen, await riapriDopoCopia(page), "copiato, la finestra si toglie di mezzo: la pill dice di incollare");

  // in cima, prima dell'EO generale, l'EO del medico: «Mio solito base», breve, su tre righe
  const basi = await page.locator("#psassist-host .drow:not(.eoazione) [data-eocopy] .dnome").allInnerTexts();
  check(scen, basi.length === 2 && /^Mio solito base/.test(basi[0]) && /^EO generale/.test(basi[1]), `due EO di base, prima il tuo (got ${basi.join(" | ")})`);
  await $panel(page, '[data-eocopy="base:solito"]').click();
  await page.waitForTimeout(300);
  const solito = await page.evaluate(() => navigator.clipboard.readText());
  check(scen, solito === "Vigile, lucido, orientato, collaborante. Eupnoico in AA. Cute normocromica, non sudata.\nToni cardiaci ritmici, pause libere.\nTorace MV normotrasmesso, no rpa.",
    `«Mio solito base» si copia così com'è, su tre righe (got ${JSON.stringify(solito)})`);
  await riapriDopoCopia(page);
  check(scen, (await $panel(page, '[data-eoedit="base:solito"]').count()) === 1, "e si riscrive col suo ✎, come gli altri");

  // la tendina ha i casi e le frasi, e sceglierne uno copia subito
  const opzioni = await page.locator("#psassist-host #eocaso option").allInnerTexts();
  check(scen, opzioni.length === 14, `una voce vuota, nove casi e quattro frasi (got ${opzioni.length})`);
  await $panel(page, "#eocaso").selectOption("caso:vertigine");
  await page.waitForTimeout(300);
  const clip2 = await page.evaluate(() => navigator.clipboard.readText());
  check(scen, /^Nistagmo \[assente\/orizzontale/.test(clip2) && /skew deviation assente/.test(clip2),
    "scegliere un caso lo copia da sé");
  check(scen, !/Vigile, orientato/.test(clip2), "e copia solo l'aggiunta, non l'EO generale");
  await riapriDopoCopia(page);
  const mostrato = await $panel(page, "#eotxt").innerText();
  check(scen, /HINTS: head impulse/.test(mostrato), "il testo scelto resta scritto sotto la tendina");

  // ⧉ ricopia lo stesso testo senza dover riscegliere
  await page.evaluate(() => navigator.clipboard.writeText("svuotato"));
  await $panel(page, "#eoricopia").click();
  await page.waitForTimeout(300);
  const clip3 = await page.evaluate(() => navigator.clipboard.readText());
  check(scen, /skew deviation assente/.test(clip3), "⧉ ricopia lo stesso testo");
  await riapriDopoCopia(page);

  // la scelta sopravvive a un cambio di schermata
  await $panel(page, '[data-seg="esiti"]').click();
  await $panel(page, '[data-seg="eo"]').click();
  await page.waitForSelector("#psassist-host #eotxt", { timeout: 8000 });
  const ancora = await $panel(page, "#eotxt").innerText();
  check(scen, /HINTS: head impulse/.test(ancora), "e resta scelto tornando sulla scheda");

  // i modelli non sono dati di nessuno: nessun nome di paziente in giro
  const testo = await $panel(page, ".sec").innerText();
  check(scen, !/ROSSI|MARIO/.test(testo), "nessun dato di paziente in questa schermata");

  // ---- ✎ riscrive un testo dell'EO, e un punto dice che è tuo
  const scrivi = (v) => page.evaluate((v) => {
    const t = document.getElementById("psassist-host").shadowRoot.querySelector("#eoarea");
    t.value = v; t.dispatchEvent(new Event("input", { bubbles: true }));
  }, v);
  check(scen, (await $panel(page, '.drow [data-eoedit="base"]').count()) === 1 && (await $panel(page, "#eoedit").count()) === 1,
    "✎ accanto all'EO generale e accanto al caso scelto");
  await $panel(page, '[data-eoedit="base"]').click();
  await page.waitForSelector("#psassist-host #eoarea", { timeout: 8000 });
  check(scen, (await $panel(page, '[data-seg="eo"].on').count()) === 1 && (await $panel(page, "#back").count()) === 1,
    "l'editor sta nella scheda EO, con ‹ per tornare");
  await scrivi("Vigile, orientato — versione mia.");
  await $panel(page, "#eosave").click();
  await page.waitForSelector('#psassist-host [data-eocopy="base"]', { timeout: 8000 });
  check(scen, (await $panel(page, '[data-eocopy="base"] .dmod').count()) === 1 && /salvato/.test(await $panel(page, ".bd").innerText()),
    "salvato: un punto accanto al nome, e basta");
  await $panel(page, '[data-eocopy="base"]').click();
  await page.waitForTimeout(300);
  check(scen, /versione mia/.test(await page.evaluate(() => navigator.clipboard.readText())), "e si copia la versione riscritta");
  await riapriDopoCopia(page);
  // un caso riscritto porta il punto anche nella tendina
  await $panel(page, "#eoedit").click();
  await page.waitForSelector("#psassist-host #eoarea", { timeout: 8000 });
  await scrivi("Nistagmo assente. Mia aggiunta.");
  await $panel(page, "#eosave").click();
  await page.waitForSelector("#psassist-host #eocaso", { timeout: 8000 });
  const voce = await page.locator('#psassist-host #eocaso option[value="caso:vertigine"]').innerText();
  check(scen, / •$/.test(voce.trim()), `nella tendina il caso riscritto ha il punto (got ${voce.trim()})`);
  await page.reload();
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="eo"]').click();
  await page.waitForSelector('#psassist-host [data-eocopy="base"]', { timeout: 10000 });
  check(scen, (await $panel(page, '[data-eocopy="base"] .dmod').count()) === 1, "le modifiche restano dopo un ricaricamento");
  // ↺ Originale chiede conferma, poi rimette il testo di partenza
  await $panel(page, '[data-eoedit="base"]').click();
  await page.waitForSelector("#psassist-host #eoreset", { timeout: 8000 });
  await $panel(page, "#eoreset").click();
  await page.waitForTimeout(150);
  check(scen, /Tocca di nuovo/.test(await $panel(page, "#eoreset").innerText()), "↺ Originale chiede il secondo tocco (dueTocchi)");
  await $panel(page, "#eoreset").click();
  await page.waitForSelector('#psassist-host [data-eocopy="base"]', { timeout: 8000 });
  check(scen, (await $panel(page, '[data-eocopy="base"] .dmod').count()) === 0, "e torna l'originale, senza punto");
  await context.close();
}

async function scenarioDimissioni(browser) {
  const scen = "dimissioni";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="dimissioni"]').click();
  await page.waitForSelector("#psassist-host .drow", { timeout: 10000 });

  const righe = await page.locator("#psassist-host .drow").count();
  check(scen, righe === 9, `nove fogli di dimissione (got ${righe})`);
  // i rivisti in cima, poi una riga che separa gli altri
  const ordine = await page.locator("#psassist-host .dnome").allInnerTexts();
  check(scen, /Gastrite/.test(ordine[0] || ""), `i fogli rivisti vengono per primi (got ${ordine[0]})`);
  check(scen, (await page.locator("#psassist-host .dsep").count()) === 1,
    "e una riga separa quelli non ancora rivisti");
  const testoLista = await $panel(page, ".dlist").innerText();
  check(scen, /Colica renale/.test(testoLista) && !/paracetamolo/i.test(testoLista),
    "la lista mostra le patologie, mai il testo");

  // copy puts the whole sheet in the clipboard
  await page.locator('#psassist-host [data-dcopy="colica-renale"]').click();
  await page.waitForTimeout(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check(scen, /COLICA RENALE/.test(clip) && /Ketoprofene sale di lisina/.test(clip), "⧉ copia il foglio intero");
  check(scen, /Tamsulosina 0,4 mg/.test(clip), "col testo aggiornato dal medico");
  check(scen, /non sostituiscono il medico curante/.test(clip), "con la frase di chiusura standard");
  await riapriDopoCopia(page);

  // edit, save, and the change survives a page reload
  await page.locator('#psassist-host [data-dedit="artrosi"]').click();
  await page.waitForSelector("#psassist-host #dimarea", { timeout: 8000 });
  await page.evaluate(() => {
    const t = document.getElementById("psassist-host").shadowRoot.querySelector("#dimarea");
    t.value = "ARTROSI — testo mio\nRiga di prova.";
  });
  await $panel(page, "#dimsave").click();
  await page.waitForSelector("#psassist-host .drow", { timeout: 8000 });
  check(scen, (await page.locator("#psassist-host .dmod").count()) === 1, "il foglio modificato è marcato");
  const conferma = await $panel(page, ".bd").innerText();
  check(scen, /salvato/.test(conferma), "Salva lo dice, invece di tornare muto alla lista");
  // ...and that banner must NOT follow the doctor onto the ordering screen
  await $panel(page, '[data-seg="richieste"]').click();
  await page.waitForTimeout(200);
  check(scen, !/salvato: sarà questo il testo/.test(await $panel(page, ".bd").innerText()),
    "la conferma resta sulla sua schermata, non compare sopra Crea");
  await $panel(page, '[data-seg="dimissioni"]').click();
  await page.waitForSelector("#psassist-host .drow", { timeout: 8000 });
  await page.reload();
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="dimissioni"]').click();
  await page.waitForSelector("#psassist-host .drow", { timeout: 10000 });
  await page.locator('#psassist-host [data-dcopy="artrosi"]').click();
  await page.waitForTimeout(300);
  const clip2 = await page.evaluate(() => navigator.clipboard.readText());
  check(scen, /testo mio/.test(clip2), "la modifica resta dopo il cambio pagina");
  await riapriDopoCopia(page);

  // the export carries every sheet, edited ones included
  await $panel(page, ".dfile #dimexport").click();   // comando raro: piccolo, sotto i fogli
  await page.waitForTimeout(400);
  const json = await page.evaluate(() => navigator.clipboard.readText());
  let dati = null;
  try { dati = JSON.parse(json); } catch { /* checked below */ }
  check(scen, !!dati && Object.keys(dati.dimissioni || {}).length === 9, "«Esporta i fogli (JSON)» esporta tutti i fogli");
  check(scen, !!dati && /testo mio/.test(dati.dimissioni.artrosi.testo), "compresa la mia versione");

  // back to the original
  await page.waitForSelector('#psassist-host [data-dedit="artrosi"]', { timeout: 8000 });
  await page.locator('#psassist-host [data-dedit="artrosi"]').click({ force: true });
  await page.waitForSelector("#psassist-host #dimreset", { timeout: 8000 });
  await $panel(page, "#dimreset").click();          // one tap only asks
  await page.waitForTimeout(150);
  check(scen, /Tocca di nuovo/.test(await $panel(page, "#dimreset").innerText()),
    "↺ Originale chiede conferma prima di buttare il testo del medico");
  check(scen, await $panel(page, "#dimarea").isVisible(), "e intanto non ha cancellato niente");
  await $panel(page, "#dimreset").click();          // the second confirms
  await page.waitForTimeout(300);
  await page.locator('#psassist-host [data-dcopy="artrosi"]').click();
  await page.waitForTimeout(300);
  const clip3 = await page.evaluate(() => navigator.clipboard.readText());
  check(scen, /ARTROSI IN FASE DOLOROSA/.test(clip3), "↺ riporta al testo originale");

  // a discharge sheet is a template, not patient data: the login wipe leaves it
  await page.goto(`${mock.ORIGIN}${mock.PATH}?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=999001&expire=1`);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("psassist:dimissioni.v1") || "{}");
    s.artrosi = { nome: "Artrosi", testo: "mio testo dopo il logout" };
    localStorage.setItem("psassist:dimissioni.v1", JSON.stringify(s));
  });
  const rimasto = await page.evaluate(() => localStorage.getItem("psassist:dimissioni.v1"));
  check(scen, /mio testo dopo il logout/.test(rimasto || ""), "i fogli non sono dati del paziente: restano");

  // an edited sheet remembers WHICH original it forked from: when a release
  // corrects a dose, the doctor who edited that sheet has to be told
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await page.evaluate(() => {
    localStorage.setItem("psassist:dimissioni.v1", JSON.stringify({
      cistite: { nome: "Cistite non complicata", testo: "mia versione", base: "originale-di-ieri" },
    }));
  });
  await page.reload();
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="dimissioni"]').click();
  await page.waitForSelector("#psassist-host .drow", { timeout: 10000 });
  check(scen, (await page.locator("#psassist-host .dmod.agg").count()) === 1,
    "il foglio la cui versione originale è cambiata è segnalato");
  await page.locator('#psassist-host [data-dedit="cistite"]').click();
  await page.waitForSelector("#psassist-host #dimarea", { timeout: 8000 });
  check(scen, /originale è cambiato dopo la tua modifica/i.test(await $panel(page, ".bd").innerText()),
    "e l'editor lo spiega");

  // a blank sheet is never saved as if it were a text
  await page.evaluate(() => {
    document.getElementById("psassist-host").shadowRoot.querySelector("#dimarea").value = "   ";
  });
  await $panel(page, "#dimsave").click();
  await page.waitForTimeout(200);
  check(scen, /vuoto/.test(await $panel(page, ".bd").innerText()) && await $panel(page, "#dimarea").isVisible(),
    "un testo vuoto viene rifiutato, non salvato");

  // tap ✎, get called away, come back: the text is still there
  await page.evaluate(() => {
    const t = document.getElementById("psassist-host").shadowRoot.querySelector("#dimarea");
    t.value = "sto ancora scrivendo questo foglio";
    t.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForTimeout(200);
  await $panel(page, '[data-seg="dimissioni"]').click();
  await page.waitForSelector("#psassist-host .drow", { timeout: 8000 });
  await page.locator('#psassist-host [data-dedit="cistite"]').click();
  await page.waitForSelector("#psassist-host #dimarea", { timeout: 8000 });
  check(scen, /sto ancora scrivendo/.test(await $panel(page, "#dimarea").inputValue()),
    "quello che stavo scrivendo mi aspetta al ritorno");
  check(scen, /Bozza non salvata/.test(await $panel(page, ".bd").innerText()), "e il pannello dice che è una bozza");

  // import: a paste screen, and only the texts that really differ get in
  await $panel(page, "#back").click();
  await page.waitForSelector("#psassist-host .drow", { timeout: 8000 });
  await $panel(page, ".dfile #dimimport").click();   // comando raro: piccolo, sotto i fogli
  await page.waitForSelector("#psassist-host #dimimparea", { timeout: 8000 });
  await page.evaluate(() => {
    // written by hand: an object literal cannot carry an own "__proto__" key
    document.getElementById("psassist-host").shadowRoot.querySelector("#dimimparea").value = `{"dimissioni":{
      "lombalgia": {"nome":"Lombalgia acuta","testo":"LOMBALGIA - la mia versione importata"},
      "colica-renale": {"nome":"Colica renale","testo":"   "},
      "__proto__": {"nome":"x","testo":"veleno"}
    }}`;
  });
  await $panel(page, "#dimimpok").click();
  await page.waitForSelector("#psassist-host .drow", { timeout: 8000 });
  check(scen, /Importato 1 foglio/.test(await $panel(page, ".bd").innerText()), "l'import conta solo ciò che entra davvero");
  const dopoImport = await page.evaluate(() => JSON.parse(localStorage.getItem("psassist:dimissioni.v1") || "{}"));
  check(scen, !!dopoImport.lombalgia && /la mia versione importata/.test(dopoImport.lombalgia.testo),
    "il testo importato è quello che viene copiato");
  check(scen, !Object.prototype.hasOwnProperty.call(dopoImport, "__proto__"),
    "una chiave __proto__ nel JSON non viene scritta");
  check(scen, Object.keys(dopoImport).length === 2, "i fogli identici all'originale non diventano miei");
  check(scen, await page.evaluate(() => ({}).veleno === undefined), "e il prototipo della pagina resta intatto");

  // ---- un foglio tuo: «+ Nuovo foglio» in fondo all'elenco
  const scrivi = (sel, v) => page.evaluate(([sel, v]) => {
    const el = document.getElementById("psassist-host").shadowRoot.querySelector(sel);
    el.value = v; el.dispatchEvent(new Event("input", { bubbles: true }));
  }, [sel, v]);
  check(scen, (await $panel(page, ".dlist > .dnuovo:last-child").count()) === 1, "in fondo all'elenco c'è «+ Nuovo foglio di dimissione»");
  await $panel(page, "#dimnuovo").click();
  await page.waitForSelector("#psassist-host #dimnome", { timeout: 8000 });
  check(scen, await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.id === "dimnome"),
    "il foglio nuovo comincia dal nome, già col cursore lì");
  await scrivi("#dimarea", "VERTIGINE PAROSSISTICA\nEvitare i movimenti bruschi del capo.");
  await $panel(page, "#dimsave").click();
  await page.waitForTimeout(200);
  check(scen, /Dai un nome/.test(await $panel(page, ".bd").innerText()) && /Evitare i movimenti/.test(await $panel(page, "#dimarea").inputValue()),
    "senza nome non si salva, e il testo scritto resta");
  await scrivi("#dimnome", "Colica renale");
  await $panel(page, "#dimsave").click();
  await page.waitForTimeout(200);
  check(scen, /C'è già un foglio «Colica renale»/.test(await $panel(page, ".bd").innerText()), "un nome già in elenco non si ripete");
  await scrivi("#dimnome", "Vertigine parossistica");
  await $panel(page, "#dimsave").click();
  await page.waitForSelector("#psassist-host .drow", { timeout: 8000 });
  const primo = await $panel(page, ".drow").first().innerText();
  check(scen, /Vertigine parossistica/.test(primo) && /tuo/.test(primo) && /aggiunto ai tuoi fogli/.test(await $panel(page, ".bd").innerText()),
    `salvato, è il primo dell'elenco col segno «tuo» (got ${primo.replace(/\s+/g, " ")})`);
  await page.reload();
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="dimissioni"]').click();
  await page.waitForSelector("#psassist-host .drow", { timeout: 10000 });
  await $panel(page, ".drow .dcopia").first().click();
  await page.waitForTimeout(300);
  check(scen, /VERTIGINE PAROSSISTICA/.test(await page.evaluate(() => navigator.clipboard.readText())),
    "dopo un ricaricamento c'è ancora, e si copia come gli altri");
  await riapriDopoCopia(page);
  // rinominarlo, e poi eliminarlo (due tocchi)
  await $panel(page, ".drow .dbtn").first().click();
  await page.waitForSelector("#psassist-host #dimnome", { timeout: 8000 });
  await scrivi("#dimnome", "Vertigine (VPPB)");
  await $panel(page, "#dimsave").click();
  await page.waitForSelector("#psassist-host .drow", { timeout: 8000 });
  check(scen, /Vertigine \(VPPB\)/.test(await $panel(page, ".drow").first().innerText()), "un foglio tuo si rinomina");
  await $panel(page, ".drow .dbtn").first().click();
  await page.waitForSelector("#psassist-host #dimreset", { timeout: 8000 });
  await $panel(page, "#dimreset").click();
  await page.waitForTimeout(150);
  check(scen, /Elimino il foglio\? Tocca di nuovo/.test(await $panel(page, "#dimreset").innerText()), "eliminarlo chiede il secondo tocco (dueTocchi)");
  await $panel(page, "#dimreset").click();
  await page.waitForSelector("#psassist-host .drow", { timeout: 8000 });
  check(scen, !/Vertigine/.test(await $panel(page, ".dlist").innerText()) && /eliminato/.test(await $panel(page, ".bd").innerText()),
    "e al secondo tocco se ne va");
  await context.close();
}

async function scenarioValoriRefertati(browser) {
  const scen = "valori-refertati";
  // Before: the draw is still open, its values can be read.
  const prima = createMock({ withResults: true });
  const { context, page } = await newPage(browser, prima);
  await page.goto(prima.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  // both draws must be read before the laboratory reports, or there is nothing to keep
  // I valori non si leggono da soli: si chiedono. È il bottone che li carica.
  await $panel(page, "#risall").click();
  await attendiTabella(page, 2);
  const testeprima = await page.evaluate(() =>
    [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".sttab thead th")].slice(1)
      .map((th) => th.getAttribute("title")));
  check(scen, testeprima.length === 2, `i due prelievi sono le colonne della tabella (got ${testeprima.length})`);

  // After: the laboratory reports and the LIS takes the window away.
  const dopo = createMock({});                     // stesso episodio, niente icona Risultati
  await context.unroute("https://smarthealth.multimedica.it/**");
  await context.route("https://smarthealth.multimedica.it/**", async (route) => {
    const req = route.request();
    let out = dopo.handle({ method: req.method(), url: req.url(), bodyBuffer: req.postDataBuffer() });
    let hops = 0;
    while (out.status === 302 && hops++ < 5) out = dopo.handle({ method: "GET", url: new URL(out.headers.location, req.url()).href });
    await route.fulfill({ status: out.status, headers: out.headers, body: out.body });
  });
  const chiamate = dopo.state.requests.length;
  await page.goto(dopo.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForSelector("#psassist-host .sttab", { timeout: 20000 });

  const tab = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    const tr = [...r.querySelectorAll(".sttab tbody tr:not(.stsez)")]
      .find((x) => x.cells[0].firstChild.textContent.trim() === "Hb");
    return { teste: [...r.querySelectorAll(".sttab thead th")].slice(1).map((th) => th.getAttribute("title")),
             righe: r.querySelectorAll(".sttab tbody tr:not(.stsez)").length,
             hb: tr ? [...tr.cells].slice(1).map((c) => c.textContent.trim()) : [],
             risall: r.querySelectorAll("#risall").length };
  });
  // la finestra Risultati non c'è più: quei prelievi restano COLONNE, coi
  // loro valori e la loro ora — sono nostri, li abbiamo letti noi
  check(scen, tab.teste.length === 2 && tab.teste.join("|") === testeprima.join("|"),
    `i prelievi già letti restano colonne della tabella (got ${tab.teste.join(" | ")})`);
  check(scen, tab.righe === 4, `con tutti i loro valori (got ${tab.righe} analiti)`);
  check(scen, /^80↓/.test(tab.hb[0] || "") && /^95↓/.test(tab.hb[1] || ""),
    `la tabella li mostra ancora (got: ${tab.hb.join(" | ") || "niente"})`);
  // niente più da leggere: non c'è nemmeno il bottone per rileggerli
  check(scen, tab.risall === 0, "e non c'è più niente da caricare: quelle finestre non rispondono più");
  check(scen, dopo.state.requests.length === chiamate + 1, "senza rileggere dal server: solo la pagina del paziente");
  await context.close();
}

async function scenarioNoPatientPage(browser) {
  const scen = "no-patient";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  // come from that patient's page, where the ordering screen was in use: the
  // worklist carries HIS episode in the row links and must not inherit it
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host #q", { state: "attached" });
  await $panel(page, "#q").fill("controllo");
  await page.goto(mock.worklistUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  check(scen, (await page.locator("#psassist-host .opt").count()) === 0, "nessun esame sulla pagina PS senza paziente");
  check(scen, (await page.locator("#psassist-host .chip.preset").count()) === 0, "nessun profilo rapido");
  check(scen, (await page.locator("#psassist-host #q, #psassist-host #acq, #psassist-host #go").count()) === 0,
    "niente quesito, ricerca o bottoni di invio");
  // l'elenco (l'etichetta «Pazienti» sta nella fila delle schede, non più nel corpo)
  check(scen, (await $panel(page, ".bd .pzrow").count()) >= 1, "mostra invece l'elenco pazienti");
  check(scen, (await $panel(page, ".hd .who").count()) === 0 && (await $panel(page, '[data-seg="home"].on').count()) === 1,
    "intestazione senza nome: qui il titolo è la scheda Pazienti, accesa");
  // i modelli non appartengono a un paziente: la loro riga c'è anche qui,
  // dove un paziente non c'è
  const qui = (await page.locator("#psassist-host .seg > button").allInnerTexts()).map((t) => t.trim());
  check(scen, qui.join("|") === "Pazienti|EO|Dimissioni",
    `i modelli ci sono anche senza paziente, accanto ai Pazienti (got ${qui.join("|")})`);
  check(scen, (await page.locator('#psassist-host [data-seg="richieste"], #psassist-host [data-seg="esiti"]').count()) === 0,
    "Richieste ed Esiti no: qui non c'è un paziente");
  // …e restano così aprendo EO: la scheda Pazienti non sparisce, e un tocco ci riporta
  await $panel(page, '[data-seg="eo"]').click();
  const daEo = (await page.locator("#psassist-host .seg > button").allInnerTexts()).map((t) => t.trim());
  check(scen, daEo.join("|") === "Pazienti|EO|Dimissioni" && (await $panel(page, '[data-seg="eo"].on').count()) === 1,
    `sulla lista, da EO le schede sono ancora Pazienti|EO|Dimissioni (got ${daEo.join("|")})`);
  await $panel(page, '[data-seg="home"]').click();
  check(scen, (await $panel(page, ".bd .pzrow").count()) >= 1 && (await $panel(page, '[data-seg="home"].on').count()) === 1, "e Pazienti riporta all'elenco");
  await context.close();
}

async function scenarioPatientTitle(browser) {
  const scen = "patient-title";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  check(scen, (await $panel(page, ".hd .who").innerText()).trim() === "ROSSI MARIO", "il titolo è il nome del paziente");
  check(scen, /999001/.test(await $panel(page, ".hd .sub").innerText()), "l'episodio resta sempre in intestazione");
  await $panel(page, "#collapse").click();
  const pill = await $panel(page, ".pill").innerText();
  check(scen, /ROSSI MARIO/.test(pill) && !/PS Assist/.test(pill), `anche da minimizzato mostra il paziente (got: ${pill.trim()})`);
  await context.close();
}

// Il medico scrive in un campo del gestionale mentre il pannello si ridisegna (un ordine che avanza, una
// lettura dietro): il pannello non si riprende il fuoco — rimetteva il suo ultimo bottone toccato, e le
// lettere andavano a vuoto.
async function scenarioFuocoPagina(browser) {
  const scen = "fuoco-pagina";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  if (await $panel(page, "#expand").count()) await $panel(page, "#expand").click();
  await $panel(page, "#back").click();   // (ai Pazienti: lì un cambiamento da fuori ridisegna)
  await $panel(page, ".pzrow").first().waitFor({ timeout: 10000 });
  await $panel(page, "#menubtn").click();
  await $panel(page, "#menubtn").click();   // (aperto e richiuso: l'ultimo bottone toccato nel pannello)
  const campo = await page.evaluate(() => {
    const t = document.createElement("textarea");
    t.id = "campo-del-gestionale";
    document.body.prepend(t);
    t.focus();
    return document.activeElement === t;
  });
  await page.keyboard.type("ab");
  const ridisegna = () => page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", { key: "psassist:patients.v1", newValue: localStorage.getItem("psassist:patients.v1") })));
  await ridisegna();
  await page.waitForTimeout(300);
  await page.keyboard.type("cd");
  await ridisegna();
  await page.waitForTimeout(300);
  await page.keyboard.type("ef");
  const dopo = await page.evaluate(() => ({ v: document.getElementById("campo-del-gestionale").value, qui: document.activeElement && document.activeElement.id }));
  check(scen, campo && dopo.v === "abcdef" && dopo.qui === "campo-del-gestionale",
    `scrivendo in un campo del gestionale mentre il pannello si ridisegna, il fuoco resta lì e non si perde una lettera (got: ${JSON.stringify(dopo)})`);
  await context.close();
}

async function scenarioRxSingles(browser) {
  const scen = "rx-singles";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  const rx = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".opt .nm")]
    .map((o) => o.textContent).filter((t) => /^RX/.test(t)));
  check(scen, rx.length === 3, `solo 3 esami RX tra i singoli (got ${rx.length}: ${rx})`);
  check(scen, rx.some((t) => /RX TORACE$/.test(t)) && rx.some((t) => /1 PROIEZ/.test(t)) && rx.some((t) => /ADDOME/.test(t)),
    "torace, torace 1 proiezione e addome");
  // and they really order on a radiology richiesta
  await $panel(page, "#q").fill("sospetta polmonite");
  await $panel(page, '.opt[title*="RX TORACE ("]').first().click();
  await $panel(page, "#go").click();
  await atterraCarrello(page);
  const r = Object.values(mock.state.richieste)[0];
  check(scen, r && r.cart.has("35"), `RX torace ordinato dalla pagina paziente (cart ${r && [...r.cart.keys()]})`);
  await context.close();
}

async function scenarioStopButton(browser) {
  const scen = "stop";
  const mock = createMock({ lagRenders: { 320: 99 } }); // verify loop gives time to press stop
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("controllo");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#go").click();
  // il pannello resta aperto col giro; Esc lo riduce alla striscia, e il giro NON si ferma
  await page.waitForSelector("#psassist-host .card #stopbtn", { timeout: 10000 });
  await page.keyboard.press("Escape");
  await page.waitForSelector("#psassist-host .strip #stopbtn", { timeout: 5000 }).catch(() => {});
  check(scen, (await $panel(page, ".card").count()) === 0 && (await $panel(page, ".strip #stopbtn").count()) === 1,
    "Esc col giro in corso riduce il pannello — e il giro va avanti (la striscia col ⏹)");
  // si ferma dalla striscia, col ⏹
  await $panel(page, "#stopbtn").click();
  // fermato: lo dice la striscia (la finestra non si apre da sola), un tocco il resoconto
  const ferma = await striscia(page, /Non partita/, 10000);
  check(scen, (await $panel(page, ".card").count()) === 0, `la striscia dice che è interrotto (got: ${ferma})`);
  await apriStriscia(page);
  await page.waitForSelector("#psassist-host .banner.warn", { timeout: 10000 });
  check(scen, /Interrotto/i.test(await $panel(page, ".banner.warn").innerText()), "e un tocco apre il pannello che dice che è interrotto");
  await page.waitForTimeout(2000);
  const rid = Object.keys(mock.state.richieste)[0];
  check(scen, (mock.state.insertCount[`${rid}:222`] || 0) === 0, "dopo STOP niente nuovi invii");
  await shot(page, scen);
  await context.close();
}

// ------------------------------------------------------------ la cornice
// Il promemoria sulla pill ridotta è di un altro paziente? Lo dice («−3m
// Ferrari · RX polso»), e un tocco apre un menu minuscolo: ✓ Fatto, +15′, Apri.
async function scenarioPillAltroPaziente(browser) {
  const scen = "pill-altro";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock, { finestra: "centro" });
  await page.clock.install();
  const apri = async () => {
    await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" });
    if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
    await page.waitForSelector("#psassist-host .card", { state: "attached" });
  };
  await page.goto(mock.patientUrl.replace("999001", "999002"));
  await apri();
  await page.goto(mock.patientUrl);
  await apri();
  await page.waitForLoadState("load");
  let rete = 0;
  page.on("request", (r) => { if (r.resourceType() !== "document") rete++; });   // le pagine che si ricaricano sono i test stessi
  // i promemoria sono episodi (mai nomi): minuti da adesso, nell'orologio della pagina
  // (il simulatore intitola ogni pagina «ROSSI MARIO»: il secondo paziente si ribattezza nell'elenco)
  const semina = (lista) => page.evaluate((l) => {
    const pk = "psassist:patients.v1", pz = JSON.parse(localStorage.getItem(pk) || "[]");
    for (const p of pz) if (p.ep === "999002") p.name = "BIANCHI ANNA";
    localStorage.setItem(pk, JSON.stringify(pz));
    const ora = Date.now(), t = {};
    for (const [ep, min, testo] of l) (t[ep] = t[ep] || []).push({ id: "p" + ep + testo.length, t: ora + min * 60e3, testo, fatto: null, ord: (t[ep] || []).length, ts: ora });
    localStorage.setItem("psassist:dafare.v1", JSON.stringify(t));
  }, lista);
  // i promemoria ancora da fare (una voce spuntata resta 5 minuti, barrata: non conta)
  const archivio = () => page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem("psassist:dafare.v1") || "{}"), o = {};
    for (const [ep, l] of Object.entries(d)) { const a = l.filter((x) => x.t != null && !x.fatto); if (a.length) o[ep] = a; }
    return o;
  });
  const alPill = async () => {   // la pagina si ridisegna col nuovo stato, e si riduce alla pill
    await page.reload();
    await apri();
    await $panel(page, "#collapse").click();
    await page.waitForSelector("#psassist-host #expand", { state: "attached" });
  };
  const segno = async () => ((await $panel(page, "#expand .prurg").count()) ? (await $panel(page, "#expand .prurg").innerText()).replace(/\s+/g, " ").trim() : "");
  const norm = (t) => t.replace(/\s+/g, " ").trim();

  // il promemoria di FERRARI-in-questo-caso BIANCHI, scaduto da 3 minuti, mentre si guarda ROSSI
  await semina([["999002", -3, "RX polso"]]);
  await alPill();
  check(scen, (await segno()) === "−3m Bianchi · RX polso", `sulla pagina di ROSSI, il tempo di BIANCHI dice di chi è e cosa (got: «${await segno()}»)`);
  const tuttaPill = norm(await $panel(page, "#expand").innerText()), titoloSegno = await $panel(page, "#expand .prurg").getAttribute("title");
  check(scen, tuttaPill === "ROSSI MARIO TC ENCEFALO · nuovo −3m Bianchi · RX polso", `accanto al nome di chi hai davanti (e a ciò che c'è di nuovo per lui), ma con il suo cognome (got: ${tuttaPill})`);
  check(scen, /BIANCHI ANNA · RX polso/.test(titoloSegno), `e il nome intero nel passaggio del mouse (got: ${titoloSegno})`);
  // un tocco sul segno NON apre la finestra: apre il suo menu
  await $panel(page, "#expand .prurg").click();
  await $panel(page, ".prmini").waitFor();
  check(scen, (await $panel(page, ".card").count()) === 0, "un tocco sul segno non apre la finestra");
  const voci = (await $panel(page, ".prmini .prmb").allInnerTexts()).map(norm);
  check(scen, voci.join("|") === "✓ Fatto|+15′|Apri", `il menu minuscolo: ${voci.join(" · ")}`);
  check(scen, /−3m Bianchi · RX polso/.test(await $panel(page, ".prmini .prmhd").innerText()), `e dice di cosa si parla (got: ${await $panel(page, ".prmini .prmhd").innerText()})`);
  // +15′: da adesso, perché è già passato
  await $panel(page, '.prmini [data-pu="piu"]').click();
  const dopoPiu = (await archivio())["999002"]?.[0]?.t - (await page.evaluate(() => Date.now()));
  check(scen, dopoPiu > 13 * 60e3 && dopoPiu <= 15 * 60e3, `+15′ rimanda di un quarto d'ora da adesso (${Math.round(dopoPiu / 60e3)} min)`);
  check(scen, (await $panel(page, ".prmini").count()) === 0 && !(await segno()), "il menu si chiude e il segno se ne va (non è più sotto i 10 minuti)");

  // ✓ Fatto: il menu porta «Annulla» (sulla pill non c'è altro posto), 8 secondi
  await semina([["999002", -3, "RX polso"]]);
  await alPill();
  await $panel(page, "#expand .prurg").click();
  await $panel(page, '.prmini [data-pu="fatto"]').click();
  check(scen, !Object.keys(await archivio()).length && !(await segno()), "✓ Fatto lo toglie, e il segno sparisce");
  check(scen, /Fatto: RX polso/.test(await $panel(page, ".prmini").innerText()) && (await $panel(page, '.prmini [data-pu="annulla"]').count()) === 1,
    "e per 8 secondi c'è «Annulla»");
  await $panel(page, '.prmini [data-pu="annulla"]').click();
  check(scen, ((await archivio())["999002"] || []).length === 1 && (await segno()) === "−3m Bianchi · RX polso", "Annulla: torna com'era");
  await $panel(page, "#expand .prurg").click();
  await $panel(page, '.prmini [data-pu="fatto"]').click();
  await page.clock.fastForward("00:09");
  check(scen, (await $panel(page, ".prmini").count()) === 0 && !Object.keys(await archivio()).length, "dopo 8 secondi il menu si chiude da solo, e resta fatto");

  // Apri: carica la pagina di quel paziente, e la finestra è aperta
  await semina([["999002", -3, "RX polso"]]);
  await alPill();
  await $panel(page, "#expand .prurg").click();
  await $panel(page, '.prmini [data-pu="apri"]').click();
  await page.waitForURL(/EPISODIO_ID=999002/, { timeout: 15000 });
  await page.waitForSelector("#psassist-host .card", { state: "attached" });
  check(scen, (await $panel(page, ".card").count()) === 1 && /EPISODIO_ID=999002/.test(page.url()), "Apri porta alla pagina di quel paziente, con la finestra aperta");

  // il promemoria di chi hai davanti: solo tempo e cosa, senza nome
  await semina([["999002", -1, "tropo"]]);
  await alPill();
  check(scen, (await segno()) === "−1m · tropo", `per il paziente sullo schermo basta «−1m · tropo» (got: «${await segno()}»)`);
  await $panel(page, "#expand .prurg").click();
  await $panel(page, '.prmini [data-pu="apri"]').click();
  await page.waitForSelector("#psassist-host .card", { state: "attached" });
  check(scen, (await $panel(page, ".card").count()) === 1, "e per il paziente sullo schermo Apri apre la finestra");
  // la soglia è quella di sempre: ambra a 25 minuti non dice niente sulla pill
  await page.goto(mock.patientUrl);
  await apri();
  await semina([["999002", 25, "RX polso"]]);
  await alPill();
  check(scen, !(await segno()), "a 25 minuti (ambra) la pill ridotta non dice niente");
  // il tempo passa: il segno si rifà SUL POSTO, e la tastiera lo apre
  await semina([["999002", 8, "RX polso"]]);
  await alPill();
  check(scen, (await segno()) === "8m Bianchi · RX polso", `a 8 minuti: rosso, «8m Bianchi · RX polso» (got: «${await segno()}»)`);
  await $panel(page, "#expand .prurg").evaluate((e) => { e.__stesso = 1; });
  await page.clock.fastForward("11:00");
  check(scen, (await segno()) === "−3m Bianchi · RX polso" && await $panel(page, "#expand .prurg").evaluate((e) => e.__stesso === 1),
    `passano 11 minuti: «−3m Bianchi · RX polso», sullo stesso elemento (got: «${await segno()}»)`);
  await $panel(page, "#expand .prurg").focus();
  await page.keyboard.press("Enter");
  check(scen, (await $panel(page, ".prmini").count()) === 1 && (await $panel(page, ".card").count()) === 0, "da tastiera: Invio sul segno apre il menu");
  await page.keyboard.press("Escape");
  check(scen, (await $panel(page, ".prmini").count()) === 0, "Esc lo chiude");
  check(scen, rete === 0, `niente di tutto questo tocca la rete (${rete} richieste)`);
  await context.close();
}

// La finestra aperta di partenza sta al centro e non supera ~1150 px; quella
// che il medico ha spostato o ridimensionato, e «Affianca», restano come le ha
// messe. Le schede non si spostano di lato cambiando schermata.
async function scenarioFinestraLarga(browser) {
  const scen = "finestra-larga";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock, { finestra: "centro" });
  await page.setViewportSize({ width: 1920, height: 1080 });
  const box = () => page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot.querySelector(".wrap").getBoundingClientRect();
    return { l: Math.round(r.left), w: Math.round(r.width), t: Math.round(r.top), h: Math.round(r.height), vw: innerWidth };
  });
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host .card", { state: "attached" });
  const b1 = await box();
  check(scen, Math.abs(b1.w - 1150) <= 1 && Math.abs(b1.l - (1920 - 1150) / 2) <= 1,
    `a 1920 la finestra di partenza è larga 1150 px e al centro (${b1.l}px, ${b1.w}px)`);
  check(scen, Math.abs(b1.h - 1080 * 0.85) <= 2 && Math.abs(b1.t - 1080 * 0.075) <= 2, `l'altezza non cambia: l'85% (${b1.h}px)`);
  // il browser cambia misura: il tetto segue (è in CSS, non nel conto di adesso)
  await page.setViewportSize({ width: 1366, height: 768 });
  const b2 = await box();
  check(scen, Math.abs(b2.w - 1150) <= 1 && Math.abs(b2.l - (1366 - 1150) / 2) <= 1, `a 1366 stessa larghezza (${b2.l}px, ${b2.w}px): 1366 × 85% sarebbe 1161`);
  await page.setViewportSize({ width: 1280, height: 900 });
  const b3 = await box();
  check(scen, Math.abs(b3.w - 1280 * 0.85) <= 1 && Math.abs(b3.l - 1280 * 0.075) <= 1, `a 1280, sotto il tetto, resta l'85% (${b3.w}px)`);
  await page.setViewportSize({ width: 1920, height: 1080 });

  // le schede stanno ferme cambiando schermata (e così il menu e la riduzione)
  const posti = () => page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    const x = (s) => { const e = r.querySelector(s); return e ? Math.round(e.getBoundingClientRect().left) : null; };
    return { seg: [...r.querySelectorAll(".seg > button")].map((b) => Math.round(b.getBoundingClientRect().left)).join(","),
      menu: x("#menubtn"), riduci: x("#collapse") };
  });
  const prima = await posti();
  const visti = [];
  for (const v of ["esiti", "eo", "dimissioni", "richieste"]) {
    await $panel(page, `[data-seg="${v}"]`).click();
    await page.waitForTimeout(150);
    visti.push(JSON.stringify(await posti()));
  }
  check(scen, new Set([JSON.stringify(prima), ...visti]).size === 1, `schede, ⋯ e — non si spostano di lato fra Richieste, Esiti, EO, Dimissioni (${[...new Set(visti)].join(" / ")})`);

  // «Affianca» resta una colonna; trascinata/ridimensionata dal medico resta com'è
  await affianca(page);
  const b4 = await box();
  check(scen, Math.abs(b4.w - 1920 * 0.36) <= 2 && b4.l > 1920 * 0.6, `«Affianca» resta una colonna (${b4.l}px, ${b4.w}px)`);
  await context.close();

  const c2 = await newPage(browser, mock, { finestra: "centro" });
  await c2.context.addInitScript(() => { try { localStorage.setItem("psassist:win.v1", JSON.stringify({ x: 0.04, y: 0.05, w: 0.92, h: 0.9 })); } catch { /* niente */ } });
  await c2.page.setViewportSize({ width: 1920, height: 1080 });
  await c2.page.goto(mock.patientUrl);
  await c2.page.waitForSelector("#psassist-host .card", { state: "attached" });
  const b5 = await c2.page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot.querySelector(".wrap").getBoundingClientRect();
    return { l: Math.round(r.left), w: Math.round(r.width) };
  });
  check(scen, Math.abs(b5.w - 1920 * 0.92) <= 2 && Math.abs(b5.l - 1920 * 0.04) <= 2, `la finestra che il medico ha ridimensionato non si tocca (${b5.l}px, ${b5.w}px)`);
  await c2.context.close();
}

// Esiti: il Lab sempre per primo; ECG e Imaging sotto, affiancati quando la
// finestra è larga (misurata sul contenitore, non sullo schermo), uno sotto
// l'altro quando è stretta; un fondo appena colorato per sezione. Il bottone grande,
// le spiegazioni nei tooltip, niente numero sulla scheda, l'unità per esteso.
// Il Workup (gli Esiti): in cima una riga coi valori fuori range per primi e
// quanti sono nuovi; sotto tre sezioni distinte — Lab, ECG, Imaging — ognuna
// con le sue cose in attesa (da quanto) e i suoi referti; ogni referto ha il
// suo «↗ PDF» a un tocco, e il testo si apre lì sotto.
async function scenarioWorkup(browser) {
  const scen = "workup";
  // un'ora e venti fa, scritta come la scrive il gestionale
  const d = new Date(Date.now() - 80 * 60e3);
  const p2 = (n) => String(n).padStart(2, "0");
  const fa80 = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:00.0`;
  const rich = (icona, desc) => `<tr id="RICH"><td class="AFCDataTD"><a class="myButtonList" href="#"><img title="${icona}" src="x.png"></a></td>
    <td class="AFCDataTD">controllo</td><td class="AFCDataTD" title="${desc}">${desc}<input type="hidden" name="TIPO" value="RICH">
    <input type="hidden" name="DATA_ORD" value="${fa80}"><input type="hidden" name="DESCRIZIONE_TITLE" value="${desc}"></td></tr>`;
  // due referti in più: un ECG (in orizzontale, testo ruotato, col codice
  // fiscale del paziente e il referto scritto sotto le misure della macchina)
  // e una radiografia intestata a un altro paziente. Tutto inventato.
  const refRiga = (sis, id, quando, nome) => `<tr><td class="AFCDataTD" title="${nome}"><a href="#" title="REFERTO" onclick="javascript:window.open('../../sa4/restrict2/Sa4ViewerExtRedirect.do?ASSISTITO_ID=*TEST00001&REFERTO_SISTEMA=${sis}&REFERTO_ID=${id}','${sis}')"><img alt="referto"></a>
    ${nome}<input type="hidden" name="DATA_ORD" value="${quando}"><input type="hidden" name="DESCRIZIONE_TITLE" value="${nome}"></td></tr>`;
  const ECG_ID = "ffff6666-0000-0000-0000-000000000006", ALTRO_ID = "abab7777-0000-0000-0000-000000000007";
  const mock = conPagina(conConsulenza(createMock({ withResults: true })), (html) => html.includes("Storico Dati Clinici")
    ? html.replace("</body>", `<table>${rich("Radiologia", "69-140 RX TORACE (A6900)")}${rich("Consulenze", "8-6 ELETTROCARDIOGRAMMA (84)")}</table>
        <table>${refRiga("HL7AMB", ECG_ID, "2026-08-22 05:00:00.0", "8-6 ELETTROCARDIOGRAMMA (84)")}${refRiga("HL7RIS", ALTRO_ID, "2026-08-22 05:30:00.0", "69-150 RX BACINO (A6910)")}</table></body>`)
    : html);
  {
    const h = mock.handle;
    const pdfDi = { [ECG_ID]: pdfSemplice(RIGHE_ECG, { ruotato: true }), [ALTRO_ID]: pdfSemplice(RIGHE_ALTRO) };
    mock.handle = (req) => {
      const id = (/REFERTO_ID=([\w-]+)/.exec(req.url) || [])[1];
      return id && pdfDi[id] && /Sa4ViewerExtRedirect/.test(req.url)
        ? { status: 200, headers: { "content-type": "application/pdf" }, body: pdfDi[id] } : h(req);
    };
  }
  const { context, page } = await newPage(browser, mock, { finestra: "centro" });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForSelector("#psassist-host .wu", { timeout: 10000 });

  // tre sezioni, sempre, ognuna col suo nome
  const titoli = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".wusec .wut")].map((t) => t.textContent));
  check(scen, ["Lab", "ECG", "Imaging"].every((t) => titoli.includes(t)), `tre sezioni distinte: Lab, ECG, Imaging (got: ${titoli.join(" · ")})`);
  // in attesa: da quanto, nella sua sezione
  const attesaRx = await $panel(page, ".wuimg .wuwait").innerText().catch(() => "");
  check(scen, /RX TORACE/.test(attesaRx) && /1h2\d/.test(attesaRx) && /richiesto/.test(attesaRx),
    `l'RX chiesto e non refertato sta in Imaging, con da quanto aspetta (got: ${attesaRx.replace(/\s+/g, " ")})`);
  check(scen, /ELETTROCARDIOGRAMMA/.test(await $panel(page, ".wuecg .wuwait").innerText().catch(() => "")), "e l'ECG in attesa nella sezione ECG");
  check(scen, /TC ENCEFALO/.test(await $panel(page, ".wuimg .rlist").innerText()), "la TC refertata è in Imaging");

  // i valori: la riga in cima mette per primi quelli fuori range
  await $panel(page, "#risall").click();
  await attendiTabella(page, 2);
  const somm = (await $panel(page, ".wusumv").innerText()).replace(/\s+/g, " ").trim();
  check(scen, /^Hb 80↓/.test(somm), `in cima, per primi, i valori fuori range dell'ultimo prelievo (got: ${somm})`);
  check(scen, (await $panel(page, ".wusumv .wuval").first().evaluate((e) => getComputedStyle(e).color)) === "rgb(179, 38, 30)",
    "in rosso c'è solo il valore");
  check(scen, (await $panel(page, ".wuh .wut").evaluateAll((l) => l.map((e) => getComputedStyle(e).color))).every((c) => c !== "rgb(179, 38, 30)" && c !== "rgb(11, 92, 173)"),
    "i colori delle sezioni non sono né il rosso dei valori né il blu dei comandi");
  check(scen, /\b1 nuovo\b|\b\d+ nuovi\b/.test(somm) && /nuovo/.test(await $panel(page, ".wuimg .rrow").first().innerText()),
    "il referto mai aperto è «nuovo», e la riga in cima lo conta");

  // ↗ PDF: un tocco, da ogni riga
  check(scen, (await $panel(page, "[data-pdf]").count()) === (await $panel(page, '[data-esito][data-kind="referto"]').count()),
    "ogni referto ha il suo «↗ PDF»");
  const [popup] = await Promise.all([
    page.waitForEvent("popup", { timeout: 8000 }).catch(() => null),
    $panel(page, ".wuimg [data-pdf]").first().click(),
  ]);
  check(scen, !!popup, "«↗ PDF» apre il documento con un tocco");
  if (popup) await popup.close().catch(() => {});
  // il testo si apre lì, sotto la sua riga — e il referto non è più «nuovo»
  await $panel(page, '.wuimg [data-esito]:has-text("TC ENCEFALO")').click();
  await page.waitForSelector("#psassist-host .wuimg .wuitem.aperto .reftxt .rt", { timeout: 20000 });
  check(scen, (await $panel(page, ".wuimg .wuitem.aperto .rt").count()) > 2, "il testo del referto si apre in linea, nella sua sezione");
  check(scen, !/nuovo/.test(await $panel(page, '.wuimg .rrow:has-text("TC ENCEFALO")').innerText()), "aperto, non è più «nuovo»");
  check(scen, /non focolai/i.test(await $panel(page, '.wuimg .rrow:has-text("TC ENCEFALO") .wuex').innerText().catch(() => "")),
    "e da chiuso ne resta l'anteprima sulla riga");

  // ECG: del PDF (in orizzontale) si mostra solo il referto scritto, e
  // l'intestazione è verificata (il codice fiscale è quello dei prelievi)
  await $panel(page, `[data-esito="${ECG_ID}"]`).click();
  await page.waitForSelector("#psassist-host .wuecg .wuitem.aperto .reftxt .rt", { timeout: 20000 }).catch(() => {});
  const ecg = await $panel(page, ".wuecg .wuitem.aperto").innerText().catch(() => "");
  check(scen, /Ritmo sinusale a 72\/min\. Non alterazioni della ripolarizzazione\./.test(ecg) && !/bpm|QTc|automatica|mm\/s/.test(ecg),
    `ECG: solo il referto scritto, niente misure né frasi della macchina (got: ${ecg.replace(/\s+/g, " ").slice(0, 140)})`);
  check(scen, !/intestazione non verificata/.test(ecg), "ECG col codice fiscale del paziente: intestazione verificata, nessun avviso");
  // la radiografia di un altro paziente: il testo non si vede, da nessuna parte
  await $panel(page, `[data-esito="${ALTRO_ID}"]`).click();
  await page.waitForSelector("#psassist-host .wuimg .wuitem.aperto .wualtro", { timeout: 20000 }).catch(() => {});
  const altro = await $panel(page, ".wuimg .wuitem.aperto").innerText().catch(() => "");
  check(scen, /Errore grave: questo PDF è di un altro paziente — non mostrato/.test(altro) && !/BIANCHI|focolai a carattere/i.test(altro),
    `un PDF con un altro codice fiscale: «Errore grave: questo PDF è di un altro paziente — non mostrato» (got: ${altro.replace(/\s+/g, " ").slice(0, 120)})`);
  check(scen, (await $panel(page, `.wuimg [data-esito="${ALTRO_ID}"] .wuex`).innerText().catch(() => "")) === "Errore grave: questo PDF è di un altro paziente — non mostrato",
    "e nemmeno l'anteprima sulla riga");
  // in intestazione il chip rosso lo dice, col ✕ «Visto: togli»: un tocco e se ne va; il Registro lo tiene
  const chipGrave = await $panel(page, ".gchip.err").getAttribute("data-riga").catch(() => "");
  const visto = await $panel(page, "#gchipstop").getAttribute("title").catch(() => "");
  await $panel(page, "#gchipstop").click().catch(() => {});
  await page.waitForTimeout(300);
  check(scen, /Errore grave/.test(chipGrave) && visto === "Visto: togli" && !(await $panel(page, ".gchip").count()) && /ERRORE GRAVE: il PDF di/.test(await registroDi(page)),
    `«Errore grave» in intestazione, col ✕ «Visto: togli»: tolto, e il Registro lo tiene (got «${chipGrave}» · «${visto}» · ${await $panel(page, ".gchip").count()} chip)`);
  // sotto la riga resta (si vede aprendo quel referto): quello non si toglie
  check(scen, (await $panel(page, `.wuimg [data-esito="${ALTRO_ID}"] .wuex`).innerText().catch(() => "")) === "Errore grave: questo PDF è di un altro paziente — non mostrato",
    "e sulla riga del referto resta");
  await $panel(page, `[data-esito="${ECG_ID}"]`).click();
  await page.waitForTimeout(200);
  await shot(page, "workup-chiaro");
  // (il pannello non ha un tema scuro: con il sistema in scuro resta com'è)
  if (SHOTS) { await page.emulateMedia({ colorScheme: "dark" }); await shot(page, "workup-scuro"); await page.emulateMedia({ colorScheme: "light" }); }
  await context.close();
}

// Aprire un paziente: sugli Esiti se ha qualcosa da guardare, sulle Richieste
// se no. Fino a tre prelievi il Lab è una griglia di blocchi (uno per sezione,
// affiancati, nessuna cornice che scorre per conto suo); da quattro la tabella
// di sempre. Un esame di laboratorio già arrivato in parte non ha orologio.
async function scenarioAperturaEGriglia(browser) {
  const scen = "apertura-griglia";
  const p2 = (n) => String(n).padStart(2, "0");
  const gestionale = (ms) => { const d = new Date(Date.now() - ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:00.0`; };
  const shotSide = async (page, nome) => { if (process.env.PSA_SIDE) await page.screenshot({ path: join(process.env.PSA_SIDE, nome + ".png") }).catch(() => {}); };

  // 1. niente esiti: si atterra sulle Richieste
  {
    const mock = createMock({ noReferti: true });
    const { context, page } = await newPage(browser, mock, { finestra: "centro" });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(mock.patientUrl);
    await page.waitForSelector("#psassist-host .card", { state: "attached" });
    await page.waitForSelector("#psassist-host .seg", { timeout: 10000 });
    check(scen, (await $panel(page, '[data-seg="richieste"].on').count()) === 1 && (await $panel(page, "#q").count()) === 1,
      "un paziente senza esiti si apre sulle Richieste");
    await shotSide(page, "paz-richieste-default");
    await context.close();
  }

  // il Lab con più sezioni (elettroliti, organi, emogas, coagulazione), e N prelievi
  const piu = (url, html) => /RcsAccessiRisultatiElenco/.test(url) ? html.replace("</table>accesso", `${[
    ["Sodio", "131", "mmol/L", "135 - 145"], ["Potassio", "5.9", "mmol/L", "3.5 - 5.1"], ["Creatinina", "1.5", "mg/dL", "0.6 - 1.2"],
    ["pH", "7.31", "", "7.35 - 7.45"], ["pCO2", "48", "mmHg", "35 - 45"], ["Lattati", "2.4", "mmol/L", "0.5 - 2.2"],
    ["PT INR", "1.1", "", "0.8 - 1.2"], ["Glucosio", "195", "mg/dL", "70 - 110"]].map(([n, v, u, r]) =>
    `<tr><td class="AFCDataTD">${n}&nbsp;</td><td class="AFCDataTD">${v}</td><td class="AFCDataTD">${u}</td><td class="AFCDataTD">${r}</td><td class="AFCDataTD">definitivo</td><td class="AFCDataTD">23/08/2026 07:47</td></tr>`).join("")}</table>accesso`) : html;
  const prelievo = (ep, id, when) => `<table><tr><td class="AFCDataTD" title="0-320 EMOCROMOCITOMETRICO URGENTE (POCT1502)">
    <a class="AFCDataLink" href="menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=${ep}#" title="Visualizza Risultati" onclick="window.open('/sa4rcs/restrict/RcsAccessiRisultatiElenco.do?RCS_ACCESSO_ID=${id}','*TEST00001','height=500,width=800');"><img alt="risultati"></a>
    <input type="hidden" name="DATA_ORD" value="${when}"></td></tr></table>`;
  // le richieste del diario: una di laboratorio già arrivata in parte, una che aspetta ancora
  const rich = (icone, desc, when) => `<tr id="RICH"><td class="AFCDataTD">${icone.map((t) => t === "Visualizza Risultati"
    ? `<a href="#" title="${t}"><img src="x.png"></a>` : `<img title="${t}" src="x.png">`).join("")}</td>
    <td class="AFCDataTD" title="${desc}">${desc}<input type="hidden" name="TIPO" value="RICH"><input type="hidden" name="DATA_ORD" value="${when}"><input type="hidden" name="DESCRIZIONE_TITLE" value="${desc}"></td></tr>`;
  const geometria = (page) => page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    const blocchi = [...r.querySelectorAll(".esiti tbody.stblk")].map((b) => { const x = b.getBoundingClientRect(); return { l: Math.round(x.left), t: Math.round(x.top), w: Math.round(x.width) }; });
    // nessun elemento dentro gli Esiti con una sua barra verticale
    const scorre = [...r.querySelectorAll(".esiti, .esiti *")].filter((e) => {
      const s = getComputedStyle(e);
      return /auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1;
    }).map((e) => e.className || e.tagName);
    return { blocchi, scorre, griglia: r.querySelectorAll(".stgriglia").length, tbody: r.querySelectorAll(".esiti .sttab tbody").length };
  });

  // 2. un prelievo, poi due: la griglia
  for (const n of [1, 2]) {
    const mock = createMock({ withResults: true });
    const ep = new URL(mock.patientUrl).searchParams.get("EPISODIO_ID");
    conPagina(mock, (html) => {
      if (!html.includes("Storico Dati Clinici")) return html;
      if (n === 1) html = html.replace(/<tr>\s*<td class="AFCDataTD"[^>]*>\s*<a[^>]*RCS_ACCESSO_ID=20260010035301[\s\S]*?<\/tr>/, "");
      return html.replace("</body>", `<table>${rich(["Laboratorio", "Visualizza Risultati"], "0-410 TROPONINA ULTRASENSIBILE; 0-150 CREATININEMIA", gestionale(382 * 60e3))}${
        rich(["Laboratorio"], "0-600 PROCALCITONINA", gestionale(80 * 60e3))}</table></body>`);
    });
    const { context, page } = await newPage(browser, mock, { finestra: "centro", riscrivi: piu });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(mock.patientUrl);
    await page.waitForSelector("#psassist-host .card", { state: "attached" });
    if (n === 1) {
      check(scen, (await $panel(page, '[data-seg="esiti"].on').count()) === 1, "un paziente con esiti (valori in pagina, referti) si apre sugli Esiti");
      // orologi onesti: il laboratorio già arrivato in parte non corre
      const attese = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".wulab .wuwait")].map((w) => ({
        t: w.innerText.replace(/\s+/g, " ").trim(), bg: getComputedStyle(w).backgroundColor, bordo: getComputedStyle(w).borderLeftWidth, h: Math.round(w.getBoundingClientRect().height) })));
      const parz = attese.find((a) => /TROPONINA/.test(a.t)), att = attese.find((a) => /PROCALCITONINA/.test(a.t));
      check(scen, !!parz && /^parziale \d\d:\d\d TROPONINA/.test(parz.t) && !/⏳|\dh\d\d/.test(parz.t),
        `lab arrivato in parte: «parziale HH:MM», nessun orologio (got: ${parz && parz.t})`);
      // (da quanto aspetta, in ambra: i minuti lo dicono già, senza l'orologio ⏳)
      check(scen, !!att && !/⏳/.test(att.t) && /^1h2\d PROCALCITONINA/.test(att.t) && /richiesto/.test(att.t), `quello che aspetta ancora dice da quanto, senza ⏳ (got: ${att && att.t})`);
      check(scen, attese.length === 2 && attese.every((a) => (a.bg === "rgba(0, 0, 0, 0)" || a.bg === "transparent") && parseFloat(a.bordo) > 0 && a.h <= 22),
        `una riga ciascuna, niente fascia gialla, un segno a sinistra (got: ${JSON.stringify(attese.map((a) => [a.bg, a.bordo, a.h]))})`);
    }
    await $panel(page, "#risall").click();
    await attendiTabella(page, n);
    const g = await geometria(page);
    const affiancati = g.blocchi.some((a) => g.blocchi.some((b) => b !== a && Math.abs(a.t - b.t) < 3 && b.l >= a.l + a.w - 1));
    check(scen, g.griglia === 1 && g.blocchi.length >= 3 && affiancati,
      `${n} ${n === 1 ? "prelievo" : "prelievi"}: una sezione per blocco, affiancati (blocchi ${JSON.stringify(g.blocchi)})`);
    check(scen, !g.scorre.length, `${n} ${n === 1 ? "prelievo" : "prelievi"}: dentro gli Esiti niente scorre per conto suo (got: ${g.scorre.join(", ") || "niente"})`);
    const ore = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".esiti tbody.stblk")]
      .map((b) => [...b.querySelectorAll("tr.stsez td")].length));
    check(scen, ore.every((k) => k === n), `ogni blocco con le ore dei suoi ${n} prelievi in testa (got: ${ore.join(",")})`);
    check(scen, (await $panel(page, ".wusum .wuval").count()) >= 1 && (await $panel(page, ".sttab td.fuori").count()) >= 1, "la riga in cima e i fuori range restano");
    await shotSide(page, n === 1 ? "paz-esiti-1col" : "paz-esiti-2col");
    await context.close();
  }

  // 3. quattro prelievi: la tabella di sempre
  {
    const mock = createMock({ withResults: true });
    const ep = new URL(mock.patientUrl).searchParams.get("EPISODIO_ID");
    conPagina(mock, (html) => html.includes("Storico Dati Clinici")
      ? html.replace("</body>", `${prelievo(ep, "20260010030001", "2026-08-22 18:05:00.0")}${prelievo(ep, "20260010020001", "2026-08-22 14:40:00.0")}</body>`) : html);
    const { context, page } = await newPage(browser, mock, { finestra: "centro", riscrivi: piu });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(mock.patientUrl);
    await page.waitForSelector("#psassist-host .card", { state: "attached" });
    await $panel(page, "#risall").click();
    await attendiTabella(page, 4);
    const g = await geometria(page);
    check(scen, g.griglia === 0 && g.blocchi.length === 0 && g.tbody === 1, `4 prelievi: una tabella sola, come prima (griglia ${g.griglia}, tbody ${g.tbody})`);
    await shotSide(page, "paz-esiti-4col");
    await context.close();
  }
}

// Le Richieste compatte: una casella «Quesito o esame…», tre colonne di parole,
// la barra della Conferma solo con qualcosa di scelto, Ctrl+Invio, la Stampa nel ⋯.
async function scenarioRichiesteCompatte(browser) {
  const scen = "richieste-compatte";
  const mock = createMock({ seedConfirmed: true });
  const { context, page } = await newPage(browser, mock, { finestra: "centro" });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(mock.patientUrl);
  await richieste(page);
  const q = $panel(page, "#q");
  check(scen, (await $panel(page, ".commit").count()) === 0 && (await $panel(page, "#goconfirm").count()) === 0,
    "niente di scelto: niente barra della Conferma");
  check(scen, (await $panel(page, "[data-print]").count()) === 0 && (await $panel(page, ".lbl").count()) === 0,
    "nelle Richieste niente sezione Stampa, niente etichette sopra le sezioni");
  // «Epatico ▸»: chiuso nasconde gli esami che raccoglie, un tocco li apre
  const epatici = () => page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".opt")].some((c) => /\bGPT\b/.test(c.textContent)));
  const chiusoEpatico = !(await epatici());
  await $panel(page, '[data-espandi="Epatico"]').click();
  check(scen, chiusoEpatico && await epatici() && (await $panel(page, '[data-espandi="Epatico"]').getAttribute("aria-expanded")) === "true",
    "«Epatico ▸» chiuso nasconde gli esami che raccoglie; un tocco li apre");
  await $panel(page, '[data-espandi="Epatico"]').click();
  // il quesito, poi un esame cercato nella stessa casella: torna il quesito
  await q.fill("dolore toracico");
  await page.waitForTimeout(800);   // (3.98.6: la ricerca degli esami nel testo parte mezzo secondo dopo l'ultimo tasto)
  check(scen, (await $panel(page, "#qdrop").count()) === 0, "un quesito che non somiglia a nessun esame: nessuna tendina");
  await q.fill("PCR");
  await page.waitForSelector("#psassist-host #qdrop", { timeout: 5000 });
  const voci = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll("#qdrop > *")].map((b) => b.id || b.className));
  check(scen, voci[0] === "usaq" && voci.slice(1).every((c) => /acitem/.test(c)) && voci.length > 1,
    `la tendina: per prima «Quesito: …», poi gli esami (got ${voci.slice(0, 3).join(", ")})`);
  await $panel(page, '#qdrop .acitem:has-text("PROTEINA C REATTIVA")').first().click();
  check(scen, (await q.inputValue()) === "dolore toracico" && (await $panel(page, ".opt.on").count()) === 1,
    `scelto l'esame, nella casella torna il quesito (got «${await q.inputValue()}»)`);
  // Esc: torna il quesito senza scegliere niente
  await q.fill("PCR");
  await page.waitForSelector("#psassist-host #qdrop", { timeout: 5000 });
  await q.press("Escape");
  check(scen, (await q.inputValue()) === "dolore toracico" && (await $panel(page, "#qdrop").count()) === 0 && (await $panel(page, ".card").count()) === 1,
    "Esc chiude la tendina e rimette il quesito (la finestra resta aperta)");
  // Invio: il testo resta come quesito
  await q.fill("emocromo");
  await page.waitForSelector("#psassist-host #qdrop", { timeout: 5000 });
  await q.press("Enter");
  check(scen, (await q.inputValue()) === "emocromo" && (await $panel(page, "#qdrop").count()) === 0 && (await $panel(page, ".opt.on").count()) === 1,
    "Invio sulla prima voce: il testo diventa il quesito, nessun esame aggiunto");
  // scritto a tasti, come il medico: «do» somiglia a un esame e la casella NON perde il fuoco — fino alla
  // 3.75.1 il «blur» del ridisegno la chiudeva e restava «do»; dalla 3.98.6 la casella non si rifà mai mentre
  // si scrive (la ricerca parte mezzo secondo dopo l'ultimo tasto, e rifà solo la tendina sotto)
  await q.fill("");
  await q.click();
  await page.keyboard.type("dolore toracico", { delay: 70 });
  await page.waitForTimeout(800);
  const fuocoQ = await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.id || "");
  check(scen, (await q.inputValue()) === "dolore toracico" && fuocoQ === "q",
    `il quesito scritto lettera per lettera resta tutto, col cursore nella casella (got «${await q.inputValue()}», fuoco ${fuocoQ || "perso"})`);
  await q.fill("");
  await q.click();
  await page.keyboard.type("emocro", { delay: 70 });
  await page.waitForTimeout(800);
  check(scen, (await q.inputValue()) === "emocro" && (await $panel(page, "#qdrop").count()) === 1
    && await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.id === "q"),
    "un esame scritto lettera per lettera: la tendina resta aperta e la casella col cursore");
  await q.press("Escape");
  await q.fill("dolore toracico");
  // la barra: piena, ferma in fondo, dice per chi e quanti; «solo carrello» accanto
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  const barra = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot, c = r.querySelector(".commit");
    return c ? { pos: getComputedStyle(c).position, bg: getComputedStyle(c).backgroundColor, cta: r.querySelector("#goconfirm").textContent.trim(), go: !!r.querySelector(".commit #go") } : null;
  });
  check(scen, !!barra && barra.pos === "sticky" && barra.bg === "rgb(255, 255, 255)" && barra.cta === "Conferma per ROSSI M. · 2 richieste, 2 esami" && barra.go,
    `scelto qualcosa: la barra «Conferma per … · N esami», ferma in fondo, con «solo carrello» (got ${JSON.stringify(barra)})`);
  // «Ctrl+Invio» scritto piccolo dentro la Conferma (non nel suo nome), solo quando si può premere
  const tasti = () => page.evaluate(() => { const b = document.getElementById("psassist-host").shadowRoot.querySelector("#goconfirm"), a = getComputedStyle(b, "::after");
    return { c: a.content, px: parseFloat(a.fontSize), w: Math.round(b.getBoundingClientRect().width), dentro: b.scrollWidth <= b.clientWidth + 1 }; });
  const t1 = await tasti();
  check(scen, t1.c === '"Ctrl+Invio"' && t1.px <= 11.5 && t1.dentro, `nella barra, piccolo accanto a «Conferma per …»: «Ctrl+Invio» (got ${JSON.stringify(t1)})`);
  // la ristampa a un tocco, quieta, in fondo alle Richieste (una richiesta confermata c'è)
  check(scen, (await $panel(page, ".bd .rpiede #stultima").count()) === 1 && (await testoPanel(page, "#stultima")) === "Ristampa",
    "in fondo alle Richieste, quieta: «Ristampa»");
  await shotSide(page, "paz-richieste");
  // un clic sulla scheda Richieste col quesito vuoto: il cursore è già nel quesito
  // (scritto, no: il clic non lo tocca)
  const fuoco = () => page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.id || "");
  await $panel(page, '[data-seg="eo"]').click();
  await $panel(page, '[data-seg="richieste"]').click();
  await q.waitFor();
  const conQ = await fuoco();
  await q.fill("");
  await $panel(page, '[data-seg="eo"]').click();
  await $panel(page, '[data-seg="richieste"]').click();
  await q.waitFor();
  await page.waitForTimeout(150);
  const senzaQ = await fuoco();
  check(scen, conQ !== "q" && senzaQ === "q", `clic su Richieste: col quesito vuoto il cursore è nel quesito, scritto resta dov'è (got ${conQ || "niente"} · ${senzaQ || "niente"})`);
  await q.fill("dolore toracico");
  // la Stampa sta nel menu ⋯
  await $panel(page, "#menubtn").click();
  await $panel(page, "#stampamenu").click();
  check(scen, (await $panel(page, '[data-print="699999"]').count()) >= 1, "⋯ → «Stampa le richieste»: le richieste confermate da ristampare");
  await richieste(page);
  // Ctrl+Invio: la Conferma
  await q.click();
  await page.keyboard.press("Control+Enter");
  await page.waitForFunction(() => document.getElementById("psassist-host")?.shadowRoot?.querySelector(".pill.run"), null, { timeout: 15000 }).catch(() => {});
  check(scen, (await $panel(page, ".pill.run").count()) === 1 || Object.keys(mock.state.richieste).length > 1, "Ctrl+Invio preme la Conferma");
  await context.close();
}
const shotSide = async (page, nome) => { if (process.env.PSA_SIDE) await page.screenshot({ path: join(process.env.PSA_SIDE, nome + ".png") }).catch(() => {}); };

async function scenarioEsitiLayout(browser) {
  const scen = "esiti-layout";
  const mock = createMock({ withResults: true });
  const { context, page } = await newPage(browser, mock, { finestra: "centro" });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host .card", { state: "attached" });
  await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForSelector("#psassist-host .esiti", { timeout: 15000 });
  // niente numero sulla scheda: cambia dopo il caricamento e non vuol dire niente
  check(scen, (await $panel(page, '[data-seg="esiti"]').innerText()).trim() === "Esiti" && (await $panel(page, ".seg .n").count()) === 0,
    "la scheda «Esiti» è senza numero");
  // valori da caricare: UN bottone grande, e nessun suggerimento che ripete le stesse parole
  check(scen, (await $panel(page, "#risall").count()) === 1 && (await $panel(page, "#risall.grande").count()) === 1
    && /Carica i valori/.test(await $panel(page, "#risall").innerText()), "prima della lettura: un solo bottone grande «Carica i valori»");
  const alto = await $panel(page, "#risall").evaluate((b) => b.getBoundingClientRect().height);
  check(scen, alto >= 40, `grande davvero (${Math.round(alto)} px di altezza)`);
  check(scen, (await $panel(page, ".sec .hint").allInnerTexts()).every((t) => !/Carica i valori|ancora da leggere/.test(t)),
    "e nessuna riga di suggerimento con le stesse parole");
  check(scen, /2 prelievi ancora da leggere/.test(await $panel(page, "#risall").getAttribute("title")), "i dettagli (quanti prelievi) stanno nel passaggio del mouse");
  await $panel(page, "#risall").click();
  await attendiTabella(page, 2);
  check(scen, (await $panel(page, "#risall").count()) === 1 && (await $panel(page, ".wusum .wutools #risall.mini").count()) === 1 && /Rileggi/.test(await $panel(page, "#risall").innerText())
    && (await $panel(page, ".wuh #risall").count()) === 0,
    "letti i valori, il bottone diventa il piccolo «↻ Rileggi», in cima agli Esiti (non più nella testata del Lab)");
  // l'unità: «x10» nudo non dice niente, per un conteggio cellulare si scrive per esteso
  const um = await $panel(page, ".sttab tbody th.stn").evaluateAll((l) => l.map((t) => t.textContent.replace(/\s+/g, " ").trim()));
  check(scen, um.includes("GB (×10⁹/L)") && !um.some((t) => /\(x10\)/.test(t)), `«x10» diventa ×10⁹/L per i globuli bianchi (got: ${um.slice(0, 4).join(" | ")})`);

  // la geometria: il Lab SEMPRE per primo, a tutta larghezza; sotto ECG e
  // Imaging, affiancati se la finestra è larga, uno sotto l'altro se no
  const geo = () => page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    const box = (s) => { const e = r.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width }; };
    const ordine = [...r.querySelectorAll(".wusec .wut")].map((t) => t.textContent);
    return { lab: box(".wulab"), ecg: box(".wuecg"), img: box(".wuimg"), esiti: box(".esiti"), riga: box(".wuimg .rrow"), ordine };
  });
  const labPrima = (g, dove) => {
    check(scen, g.ordine[0] === "Lab" && g.ordine.indexOf("ECG") < g.ordine.indexOf("Imaging"),
      `${dove}: nell'ordine di lettura prima il Lab, poi ECG, poi Imaging (${g.ordine.join(" · ")})`);
    check(scen, g.lab && g.ecg && g.img && g.lab.b <= Math.min(g.ecg.t, g.img.t) + 1,
      `${dove}: il Lab sta sopra ECG e Imaging (${g.lab && Math.round(g.lab.b)} ≤ ${g.ecg && Math.round(g.ecg.t)})`);
    check(scen, g.lab && g.esiti && g.lab.w >= g.esiti.w - 2, `${dove}: il Lab a tutta larghezza (${g.lab && Math.round(g.lab.w)} di ${g.esiti && Math.round(g.esiti.w)} px)`);
  };
  const g1 = await geo();
  labPrima(g1, "a 1366");
  check(scen, Math.abs(g1.ecg.t - g1.img.t) < 2 && g1.img.l >= g1.ecg.r - 1,
    `a 1366 ECG e Imaging affiancati sotto il Lab (${Math.round(g1.ecg.l)}→${Math.round(g1.ecg.r)} | ${Math.round(g1.img.l)}→${Math.round(g1.img.r)})`);
  check(scen, g1.riga && g1.riga.w >= 280, `e le righe dei referti restano leggibili (${g1.riga && Math.round(g1.riga.w)} px)`);
  // ogni sezione: un fondo appena colorato del suo colore — diverso dalle
  // altre, quasi bianco (mai più forte dei valori), e mai rosso
  const fondi = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot;
    const lum = (c) => {
      // color-mix() torna come «color(srgb r g b)», 0–1
      const k = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/.exec(c);
      const m = k ? [c, ...k.slice(1, 4).map((x) => String(Number(x) * 255)), k[4]] : /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(c);
      if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
      const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
      return { rgb: [m[1], m[2], m[3]].map(Number), L: 0.2126 * f(+m[1]) + 0.7152 * f(+m[2]) + 0.0722 * f(+m[3]) };
    };
    return [".wulab", ".wuecg", ".wuimg"].map((s) => { const c = getComputedStyle(r.querySelector(s)).backgroundColor; return { s, c, ...(lum(c) || {}) }; });
  });
  const contrasto = (L) => 1.05 / (L + 0.05);   // contro il bianco
  check(scen, fondi.every((f) => f.L != null && f.c !== "rgb(255, 255, 255)") && new Set(fondi.map((f) => f.c)).size === 3,
    `ogni sezione ha il suo fondo (${fondi.map((f) => f.c).join(" · ")})`);
  check(scen, fondi.every((f) => f.L != null && contrasto(f.L) < 1.12),
    `fondi appena accennati: contrasto col bianco sotto 1,12 (${fondi.map((f) => f.L != null ? contrasto(f.L).toFixed(3) : "?").join(" · ")})`);
  check(scen, fondi.every((f) => f.rgb && !(f.rgb[0] > f.rgb[1] + 6 && f.rgb[0] > f.rgb[2] + 6)), "e nessuno tende al rosso, che resta dei valori fuori range");
  await shot(page, "esiti-largo");
  // stretta, in colonna (Affianca): una colonna sola, il Lab sempre in cima
  await affianca(page);
  if (!(await $panel(page, '[data-seg="esiti"].on').count())) await $panel(page, '[data-seg="esiti"]').click();
  await page.waitForTimeout(300);
  const g2 = await geo();
  labPrima(g2, "nella colonna di «Affianca»");
  check(scen, g2.img.t >= g2.ecg.b - 1 && Math.abs(g2.ecg.l - g2.img.l) < 2, "e ECG e Imaging uno sotto l'altro");
  await shot(page, "esiti-stretto");
  // largo il contenitore, non lo schermo: a 1920 ma con la colonna, resta stretto
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(200);
  const g3 = await geo();
  check(scen, g3.img.t >= g3.ecg.b - 1 && g3.lab.b <= g3.ecg.t + 1, "uno schermo grande non basta: conta la larghezza della finestra");
  await context.close();
}

// Quello che esce dalle schermate di tutti i giorni: i paragrafi in fondo a EO,
// Consensi e Dimissioni se ne vanno, «Copia di nuovo» solo dopo una scelta, i
// comandi rari fuori dal menu ⋯ (Esporta e Importa, piccoli, sotto i fogli).
async function scenarioMenuAltro(browser) {
  const scen = "menu-altro";
  const mock = createMock({ withResults: true });
  const { context, page } = await newPage(browser, mock);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host .card", { state: "attached" });
  const menu = async () => { await $panel(page, "#menubtn").click(); await $panel(page, ".menu").waitFor(); };
  const voce = async (id) => (await $panel(page, `.menu #${id}`).count()) === 1;
  const chiudi = async () => { await $panel(page, "#menubtn").click(); };

  // EO: «Copia di nuovo» solo dopo una scelta; niente paragrafo in fondo
  await $panel(page, '[data-seg="eo"]').click();
  check(scen, !(await $panel(page, "#eoricopia").isVisible()) && !(await $panel(page, "#eoedit").isVisible()), "EO: prima di scegliere un caso non c'è «Copia di nuovo»");
  check(scen, (await $panel(page, ".bd .hint").count()) === 0, "EO: niente paragrafo in fondo");
  await $panel(page, "#eocaso").selectOption("caso:vertigine");
  await page.waitForTimeout(300);
  check(scen, (await $panel(page, "#eoricopia").isVisible()) && (await $panel(page, "#eoedit").isVisible()), "scelto un caso, compaiono «Copia di nuovo» e ✎");
  await riapriDopoCopia(page);

  // Dimissioni (coi moduli di consenso dentro): niente paragrafi in fondo; le informazioni restano in un tooltip
  await $panel(page, '[data-seg="dimissioni"]').click();
  await $panel(page, ".consensi .crow").first().waitFor();
  check(scen, (await $panel(page, "[data-seg=\"consensi\"]").count()) === 0 && /dentro l'estensione|Servono i moduli/.test(await $panel(page, ".bd .consensi .lbl").getAttribute("title")),
    "i Consensi stanno nelle Dimissioni (nessuna scheda a parte), la nota dei moduli nel passaggio del mouse");
  await $panel(page, ".drow").first().waitFor();
  check(scen, (await $panel(page, ".bd .hint").count()) === 0, "Dimissioni: niente paragrafo in fondo");
  // il file dei fogli (un altro PC, una copia, l'editor dimissioni.html): in fondo ai fogli, piccolo; non nel ⋯
  const file = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot, e = r.querySelector(".bd #dimexport"), i = r.querySelector(".bd #dimimport"), n = r.querySelector("#dimnuovo");
    return { c: !!e && !!i && e.closest(".dfile") === i.closest(".dfile"), sotto: !!e && !!n && e.getBoundingClientRect().top > n.getBoundingClientRect().bottom, t: [e?.textContent.trim(), i?.textContent.trim()] };
  });
  check(scen, file.c && file.sotto && file.t[0] === "Esporta i fogli" && file.t[1] === "Importa i fogli…", `Esporta e Importa i fogli: una riga quieta sotto i fogli (got ${JSON.stringify(file)})`);
  await menu();
  check(scen, !(await voce("dimexport")) && !(await voce("dimimport")), "e non nel menu ⋯");
  await chiudi();
  await $panel(page, ".bd #dimimport").click();
  await $panel(page, "#dimimpok").waitFor();
  check(scen, (await testoPanel(page, ".bd")).length > 0 && (await $panel(page, "#back").count()) === 1, "Importa apre la schermata per incollare, col ‹ per tornare");
  await $panel(page, "#back").click();
  await $panel(page, '[data-seg="esiti"]').click();
  await menu();
  check(scen, !(await voce("refsave")), "«Salva i referti» non sta nel menu ⋯");
  await chiudi();
  await context.close();

  // niente più «Ricarica» in fondo al ⋯ (l'estensione si aggiorna da sola, e solo quando è sicuro): né a riposo, né con un giro
  const mock2 = createMock({ lagRenders: { 320: 99 } });
  const b = await newPage(browser, mock2);
  await b.context.addInitScript(() => { window.chrome = { runtime: { id: "finta", sendMessage(_m, cb) { if (typeof cb === "function") cb({ ok: false }); } } }; });
  await b.page.goto(mock2.patientUrl);
  await richieste(b.page);
  await $panel(b.page, "#menubtn").click();
  check(scen, (await $panel(b.page, "#extreload").count()) === 0 && (await $panel(b.page, "#aggapp").count()) === 0 && !/Ricarica|Aggiorna app/.test(await $panel(b.page, ".menu .mpiede").innerText()),
    "a riposo nel menu ⋯ né «Ricarica» né «Aggiorna app»: solo la versione");
  await $panel(b.page, "#menubtn").click();
  await $panel(b.page, "#q").fill("controllo");
  await $panel(b.page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(b.page, '.opt[title*="TROPONINA"]').click();
  await $panel(b.page, "#go").click();
  await b.page.waitForSelector("#psassist-host .card #stopbtn", { timeout: 10000 });   // (il pannello resta aperto, col giro)
  await $panel(b.page, "#menubtn").click();
  check(scen, (await $panel(b.page, "#extreload").count()) === 0, "mentre il giro manda, neanche");
  await $panel(b.page, "#menubtn").click();
  await $panel(b.page, "#stopbtn").click().catch(() => {});
  await b.context.close();
}

// Trovare un paziente in fretta: la lente accanto a ⟳ apre il filtro dei
// Pazienti (che si apre anche scrivendo e basta); F2 — in ogni forma, mai
// mentre si scrive in un campo del gestionale — apre la finestra sui Pazienti
// col filtro pronto, e la richiude: F2 · lettere · Invio.
async function scenarioTastieraLente(browser) {
  const scen = "tastiera e lente";
  const mock = createMock({ withResults: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.worklistUrl);
  await page.waitForSelector("#psassist-host .card", { state: "attached" });
  const fuoco = () => page.evaluate(() => document.getElementById("psassist-host").shadowRoot.activeElement?.id || "");
  const lente = $panel(page, ".tbbar #tbcerca");
  check(scen, (await lente.count()) === 1 && (await lente.getAttribute("title")) === "Cerca un paziente — o scrivi e basta" && (await lente.locator("svg").count()) === 1
    && (await $panel(page, "#pzcerca").count()) === 0, "sui Pazienti, accanto ad Alta/Bassa e Mappa/Lista, la lente: «Cerca un paziente — o scrivi e basta»");
  await lente.click();
  check(scen, (await $panel(page, "#pzcerca").count()) === 1 && (await fuoco()) === "pzcerca", `un tocco sulla lente: il filtro, col cursore dentro (fuoco: ${await fuoco() || "niente"})`);
  await page.keyboard.type("ros");
  check(scen, (await $panel(page, "#pzcerca").inputValue()) === "ros", "si scrive subito nel filtro");
  await page.keyboard.press("Escape");
  check(scen, (await $panel(page, "#pzcerca").count()) === 0 && (await $panel(page, ".card").count()) === 1, "Esc lo toglie, la finestra resta");
  // F2, dalla pagina di un paziente, in Finestra
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host .card", { state: "attached" });
  await page.mouse.click(5, 600);   // un clic sul gestionale: la finestra si riduce
  await page.waitForSelector("#psassist-host .card", { state: "detached", timeout: 5000 }).catch(() => {});
  await page.keyboard.press("F2");
  await page.waitForTimeout(200);
  check(scen, (await $panel(page, ".card").count()) === 1 && (await $panel(page, '[data-seg="home"].on').count()) === 1 && (await fuoco()) === "pzcerca",
    `F2 apre la finestra sui Pazienti, col cursore nel filtro (fuoco: ${await fuoco() || "niente"}, schede: ${await testoPanel(page, ".seg").catch(() => "")})`);
  await page.keyboard.type("ross");
  check(scen, (await $panel(page, "#pzcerca").inputValue()) === "ross", "F2 · lettere: si scrive nel filtro");
  await page.keyboard.press("F2");
  check(scen, (await $panel(page, ".card").count()) === 0, "F2 di nuovo la richiude");
  await page.evaluate(() => { const i = document.createElement("input"); i.id = "campogest"; document.body.prepend(i); });
  await page.locator("#campogest").click();
  await page.keyboard.press("F2");
  check(scen, (await $panel(page, ".card").count()) === 0, "F2 scritto in un campo del gestionale non la tocca");
  await context.close();
}

// Il menu ⋯ a sezioni (la Forma no: sta in Impostazioni): Paziente ·
// Strumenti · Impostazioni, ognuna col suo titolo piccolo; una
// sezione che lì non ha voci non c'è; le voci corte due per riga. Ogni voce di
// prima c'è ancora, col suo id, dove si offriva. Senza estensione (il
// bookmarklet) e con un'estensione finta (le voci che la chiedono).
// Un'icona per voce (16 px, tratto 1.6, grigia), la parola accanto; Strumenti
// sono gli strumenti clinici (quelli della stanza in fondo), Impostazioni il
// resto, il Reset per ultimo da solo sulla sua riga, in rosso; «Ricarica»
// accanto alla versione.
async function scenarioMenuSezioni(browser) {
  const scen = "menu a sezioni";
  const sezioni = (page) => page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".menu > .msez")].map((s) => ({
    t: s.querySelector(":scope > .mtit")?.textContent || "",
    ids: [...s.querySelectorAll(":scope > button, :scope > .mforma")].map((b) => b.id || b.className),
  })));
  // (fuori dalle sezioni c'è solo il piede: la versione)
  const sparse = (page) => page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".menu button")].filter((b) => !b.closest(".msez") && !b.closest(".mpiede") && !b.closest(".mtabw")).length);   // (l'interruttore della Tabella esami sta da solo, in cima)
  // ogni voce con la sua icona, sulla griglia delle altre (16 px, tratto 1.6), e la parola
  const senzaIcona = (page) => page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".menu .msez > button")].filter((b) => {
    if (b.querySelector(":scope > .mico.mem")) return !b.textContent.trim();   // l'emoji del telefono (iPhone, stampa, registrazioni)
    const s = b.querySelector(":scope > .mico > svg");
    return !s || s.getAttribute("width") !== "16" || s.getAttribute("stroke-width") !== "1.6" || !b.textContent.trim();
  }).map((b) => b.id));
  const menu = async (page) => { if (!(await $panel(page, ".menu").count())) await $panel(page, "#menubtn").click(); await $panel(page, ".menu").waitFor(); };
  const chiudi = async (page) => { if (await $panel(page, ".menu").count()) await $panel(page, "#menubtn").click(); };
  const vedi = (s) => s.map((x) => `${x.t || "·"}: ${x.ids.join(" ")}`).join(" | ");
  const di = (s, t) => (s.find((x) => x.t === t) || { ids: [] }).ids;
  const EXT = ["tabmenu", "pontemenu", "stampanti", "termenu"];

  // ---- senza estensione (bookmarklet), sulla pagina di un paziente con richieste confermate
  const mock = createMock({ seedConfirmed: true, withResults: true });
  const a = await newPage(browser, mock);
  await a.page.goto(mock.patientUrl);
  await a.page.waitForSelector("#psassist-host .card", { state: "attached" });
  await menu(a.page);
  let s = await sezioni(a.page);
  check(scen, JSON.stringify(s.map((x) => x.t)) === '["Paziente","Strumenti","Questo PC"]' && !(await $panel(a.page, ".menu .mforma").count()) && !(await sparse(a.page)),
    `paziente: Paziente · Strumenti · Questo PC (niente Forma in cima), e nessuna voce fuori da una sezione (got ${vedi(s)})`);
  check(scen, di(s, "Paziente").join() === "stampamenu" && di(s, "Strumenti").join() === "consmenu" && di(s, "Questo PC").join() === "regmenu,resetpaz"
    && !EXT.some((id) => s.some((x) => x.ids.includes(id))), `senza estensione: Stampa le richieste · Consegne · Registrazioni (lì, il Registro), Reset — niente voci dell'estensione (got ${vedi(s)})`);
  check(scen, !(await senzaIcona(a.page)).length, `ogni voce ha la sua icona di 16 px accanto alla parola (senza: ${(await senzaIcona(a.page)).join(", ")})`);
  const tit = await a.page.evaluate(() => { const t = document.getElementById("psassist-host").shadowRoot.querySelector(".menu .mtit"), c = getComputedStyle(t); return { up: c.textTransform, px: parseFloat(c.fontSize) }; });
  check(scen, tit.up === "uppercase" && tit.px < 12, `i titoli delle sezioni: piccoli, maiuscoli (got ${JSON.stringify(tit)})`);
  const riga = async (p, x, y) => { const a1 = await $panel(p, `#${x}`).boundingBox(), b1 = await $panel(p, `#${y}`).boundingBox(); return !!a1 && !!b1 && Math.abs(a1.y - b1.y) < 1 && b1.x > a1.x && a1.height >= 32; };
  const mb = await $panel(a.page, ".menu").boundingBox();
  check(scen, mb.y + mb.height <= 900 && Math.round(mb.width) === 360, `il menu largo 360 px e nello schermo (${Math.round(mb.width)}×${Math.round(mb.height)} px)`);
  const reset = await a.page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot, b = r.querySelector("#resetpaz"), sez = b.closest(".msez"), v = r.querySelector("#regmenu");
    const bb = b.getBoundingClientRect(), sb = sez.getBoundingClientRect();
    return { ultima: sez.lastElementChild === b && !sez.nextElementSibling?.classList.contains("msez"), largo: bb.width >= sb.width - 2, sotto: bb.top >= v.getBoundingClientRect().bottom - 1, colore: getComputedStyle(b).color };
  });
  check(scen, reset.ultima && reset.largo && reset.sotto && reset.colore === "rgb(179, 38, 30)",
    `«Dimentica i dati…»: l'ultima voce, da sola sulla sua riga, rossa anche a riposo (got ${JSON.stringify(reset)})`);
  check(scen, /^PS Assist \S+$/.test((await $panel(a.page, ".menu .mpiede .mver").innerText()).trim()) && !(await $panel(a.page, "#extreload").count()),
    `in fondo la versione; senza estensione niente «Ricarica» (got ${await $panel(a.page, ".menu .mpiede").innerText()})`);
  await shotSide(a.page, "menu-sezioni-bookmarklet");
  await chiudi(a.page);
  // la lista, sulla stanza: niente sezione del paziente; Modifica la stanza in fondo agli Strumenti
  await a.page.goto(mock.worklistUrl);
  await a.page.waitForSelector("#psassist-host .card", { state: "attached" });
  await menu(a.page);
  s = await sezioni(a.page);
  check(scen, JSON.stringify(s.map((x) => x.t)) === '["Strumenti","Questo PC"]' && di(s, "Strumenti").join() === "consmenu,stmodmenu",
    `sulla lista (la stanza): niente sezione Paziente, «Modifica la stanza» in fondo agli Strumenti (got ${vedi(s)})`);
  await chiudi(a.page);
  await $panel(a.page, '[data-seg="dimissioni"]').click();
  await menu(a.page);
  s = await sezioni(a.page);
  check(scen, JSON.stringify(s.map((x) => x.t)) === '["Strumenti","Questo PC"]',
    `sulla lista, in Dimissioni: niente sezione in più (Esporta e Importa stanno sotto i fogli) (got ${vedi(s)})`);
  await a.context.close();

  // ---- con un'estensione (finta: chrome.runtime.id), sulla pagina del paziente e sulla lista
  const mock2 = createMock({ seedConfirmed: true, withResults: true });
  const b = await newPage(browser, mock2);
  await b.context.addInitScript(() => { window.chrome = { runtime: { id: "finta", sendMessage(_m, cb) { if (typeof cb === "function") cb({ ok: false }); } } }; });
  await b.page.goto(mock2.patientUrl);
  await b.page.waitForSelector("#psassist-host .card", { state: "attached" });
  await menu(b.page);
  s = await sezioni(b.page);
  check(scen, di(s, "Paziente").join() === "termenu,stampamenu" && !(await $panel(b.page, "#ricmenu").count()) && di(s, "Strumenti").join() === "tabmenu,pontemenu,etimenu,consmenu"
    && di(s, "Questo PC").join() === "stampanti,regmenu,resetpaz" && !(await sparse(b.page)),
    `con l'estensione, sul paziente: Terapia, Stampa (la Ricetta SISS no: sta solo nelle Dimissioni) · Tabellone, iPhone, Consegne · Impostazioni, Registrazioni, Dimentica i dati… (got ${vedi(s)})`);
  check(scen, await riga(b.page, "tabmenu", "pontemenu"), "le voci corte, due per riga, alte almeno 32 px (Tabellone · iPhone)");
  check(scen, !(await senzaIcona(b.page)).length, `con l'estensione anche: un'icona per voce (senza: ${(await senzaIcona(b.page)).join(", ")})`);
  // «Impostazioni» è una cosa sola, con la sua icona: la voce (l'ingranaggio, non la stampante), non anche il titolo di una sezione
  const imp = await b.page.evaluate(() => { const r = document.getElementById("psassist-host").shadowRoot, x = r.querySelector("#stampanti");
    return { t: x.textContent.trim(), svg: !!x.querySelector(".mico > svg"), emoji: !!x.querySelector(".mem"), titoli: [...r.querySelectorAll(".menu .mtit")].map((t) => t.textContent) }; });
  check(scen, imp.t === "Impostazioni" && imp.svg && !imp.emoji && !imp.titoli.includes("Impostazioni") && !(await $panel(b.page, "#stautosw").count()),
    `«Impostazioni»: una voce sola, con la sua icona (non 🖨️), nessuna sezione con lo stesso nome, niente interruttore «Stampa automatica» (got ${JSON.stringify(imp)})`);
  const piede = (await $panel(b.page, ".menu .mpiede .mver").innerText()).replace(/\s+/g, " ").trim();
  check(scen, /^PS Assist \S+$/.test(piede) && (await $panel(b.page, "#menubtn.agg").count()) === 0,
    `in fondo al ⋯ solo la versione, «PS Assist …»: niente «Ricarica», e il ⋯ senza puntino (got ${piede})`);
  await shotSide(b.page, "menu-sezioni-paziente");
  await chiudi(b.page);
  await b.page.goto(mock2.worklistUrl);
  await b.page.waitForSelector("#psassist-host .card", { state: "attached" });
  await menu(b.page);
  s = await sezioni(b.page);
  // («Segue il gestionale» non c'è più: la smart si legge appena il gestionale è aperto, sempre)
  check(scen, JSON.stringify(s.map((x) => x.t)) === '["Strumenti","Questo PC"]' && di(s, "Strumenti").join() === "tabmenu,pontemenu,etimenu,consmenu,stmodmenu"
    && !(await $panel(b.page, "#seguesw").count()),
    `con l'estensione, sulla stanza: Modifica la stanza in fondo agli Strumenti, e nessun «Segue il gestionale» (got ${vedi(s)})`);
  await shotSide(b.page, "menu-sezioni-stanza");
  // ⋯ → iPhone senza un'estensione che risponda: la vista lo dice, niente cornice rotta
  await $panel(b.page, "#pontemenu").click();
  await b.page.waitForFunction(() => /non si apre nel pannello/.test(document.getElementById("psassist-host")?.shadowRoot?.querySelector(".bd")?.innerText || ""), null, { timeout: 5000 }).catch(() => {});
  check(scen, /non si apre nel pannello/.test(await $panel(b.page, ".bd").innerText().catch(() => ""))
    && (await $panel(b.page, "#pontecornice").count()) === 0 && (await $panel(b.page, "#ponteapri").count()) === 1,
    "⋯ → iPhone dove l'estensione non risponde: la vista «iPhone» lo dice, con «Aprila in una scheda», senza una cornice vuota");
  check(scen, (await testoPanel(b.page, ".seg.vmenu .segtit")) === "iPhone" && (await $panel(b.page, ".seg.vmenu .segtit .mico svg").count()) === 1,
    `e in testa, al posto delle schede, «‹ [icona] iPhone» (got ${await testoPanel(b.page, ".seg").catch(() => "")})`);
  await b.context.close();
}

// ---------------------------------------------------------------- onda 1
// La pagina vera del paziente elenca ogni richiesta (anche quelle fatte a
// mano) in una riga con TIPO=RICH: l'icona del tipo col RICHIESTA_ID, l'ora
// (DATA_ORD), gli esami (DESCRIZIONE_TITLE) e lo stato — REFERTO, oppure
// «Erogata» con la finestra Visualizza Risultati, oppure niente (vedi
// esempi-gestionale/paziente-*.html). Il mock non le ha: le aggiunge qui il
// test, riscrivendo la pagina mentre passa (il mock non si tocca).
const due = (n) => String(n).padStart(2, "0");
// le ore delle richieste si fissano una volta, all'inizio: la pagina riletta dopo ha le stesse
let T0 = Date.now();   // (ogni scenario la rifissa al suo inizio)
const faMin = (min) => new Date(T0 - min * 60e3);
// il tempo che aspetta si conta al momento del disegno: può essere scattato un minuto
const tAttesa = (min) => { const t = (m) => (m < 60 ? `${m}′` : `${Math.floor(m / 60)}h${m % 60 ? due(m % 60) : ""}`); return `(?:${t(min)}|${t(min + 1)}|${t(min + 2)})`; };
const somiglia = (testo, schema) => new RegExp(`^${schema}$`).test(testo || "");
const dataOrd = (min) => { const d = faMin(min); return `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())} ${due(d.getHours())}:${due(d.getMinutes())}:00`; };
const oraDi = (min) => { const d = faMin(min); return `${due(d.getHours())}:${due(d.getMinutes())}`; };
function rigaRich({ rid, tipo, min, esami, stato = "" }) {
  const icona = { lab: "Laboratorio", rx: "Radiologia", cons: "Consulenze" }[tipo];
  const st = stato === "referto" ? `<a title="REFERTO" href="#" onclick="window.open('../../sa4/restrict2/Sa4ViewerExtRedirect.do?ASSISTITO_ID=*TEST00001&REFERTO_SISTEMA=HL7${tipo === "lab" ? "LIS" : "RIS"}&REFERTO_ID=rr${rid}','x')"><img alt="referto"></a>`
    : stato === "risultati" ? `<img title="Erogata" alt=""><a href="#" title="Visualizza Risultati" onclick="window.open('/sa4rcs/restrict/RcsAccessiRisultatiElenco.do?RCS_ACCESSO_ID=2026${rid}','x');"><img title="Visualizza Risultati" alt=""></a>`
    : stato === "immagine" ? `<a title="IMMAGINE" href="#"><img alt=""></a>`
    : stato ? `<img title="${stato}" alt="">` : "";
  return `<tr id="RICH"><td><a href="javascript:void(0)" onclick="window.open('/sa4rcs/restrict/RcsSession.do?RICHIESTA_ID=${rid}&amp;RICHIESTA_PROG=1','x');"><img title="${icona}" alt=""></a></td>
    <td>${oraDi(min)}</td>
    <td class="AFCDataTD" title="${esami}">${st} ${esami}<input type="hidden" name="TIPO" value="RICH"><input type="hidden" name="DATA_ORD" value="${dataOrd(min)}"><input type="hidden" name="NOMINATIVO" value="OPERATORE PROVA"><input type="hidden" name="DESCRIZIONE_TITLE" value="${esami}"></td></tr>`;
}
// il riquadro in testa alla scheda: nome, «nascita (età) sesso», codice fiscale (inventato)
const RIQUADRO = `<table><tr><td title="ARANCIONE"><font style="font-size: 120%; font-weight: bolder; ">Box</font><br><font style="font-size: 150%; font-weight: bolder; ">ROSSI MARIO</font><br><font style="font-size: 120%; font-weight: bolder; ">17/05/1958 (68) M<br>RSSMRA58E17Z999Y</font></td></tr></table>`;
const ALLERGIE = (nega, testo) => `<table><tr><td class="AFCDataTD">Allergie Nega/Non riferisce <input id="ALLERGIE_NEGA" class="AFCInput" value="1" type="checkbox" name="ALLERGIE_NEGA"${nega ? " checked" : ""}></td>
  <td class="AFCDataTD"><textarea id="ALLERGIE" class="AFCTextarea" rows="3" name="ALLERGIE">${testo}</textarea></td></tr></table>`;
const ATTENZIONE = `<table><tr><td class="AFCDataTD"></td></tr><tr><td class="AFCColumnTD" align="center">Attenzione</td></tr><tr><td class="AFCDataTD"><img title="Codice" alt="">&nbsp;&nbsp;<a class="AFCDataLink" href="#">Paziente in terapia anticoagulante</a> <br><img title="Codice" alt="">&nbsp;&nbsp;<a class="AFCDataLink" href="#">Rischio cadute</a> <br></td></tr></table>`;
function conScheda(mock, extra) {
  return conPagina(mock, (html) => (/title="Richieste Laboratorio"/.test(html) ? html.replace("</body>", `${extra()}</body>`) : html));
}
const testoPanel = (page, sel) => page.evaluate((s) => {
  const el = document.getElementById("psassist-host")?.shadowRoot?.querySelector(s);
  return el ? el.textContent.replace(/\s+/g, " ").trim() : null;
}, sel);

// 1 · stato su ogni riga e letto; 2 · «Aperti» in Dimissioni; 5 · identificativi e allergie; 7 · «già fatto» sulle Richieste
async function scenarioStatoEsami(browser) {
  const scen = "stato-esami";
  T0 = Date.now();
  // tabelle pure: le soglie e la scrittura del tempo
  let banda = null, tempo = null;
  try { banda = prendi("bandaAttesa"); tempo = prendi("attesaTesto"); } catch { /* prima dell'onda 1 non c'erano */ }
  check(scen, !!banda && [banda(59, [60, 120]), banda(60, [60, 120]), banda(119, [60, 120]), banda(120, [60, 120])].join(",") === ",amb,amb,ros",
    "soglie: sotto la prima neutro, dalla prima ambra, dalla seconda rosso");
  check(scen, !!tempo && [tempo(50), tempo(80), tempo(120)].join(",") === "50′,1h20,2h", "il tempo: «50′», «1h20», «2h»");

  let tropoFatta = false;
  const mock = conScheda(createMock({ noReferti: true }), () => `${RIQUADRO}${ALLERGIE(false, "amoxicillina (orticaria)")}${ATTENZIONE}<table>
    ${rigaRich({ rid: 880101, tipo: "lab", min: 130, esami: "0-324 TROPONINA ULTRASENSIBILE (POC3001)", stato: tropoFatta ? "referto" : "" })}
    ${rigaRich({ rid: 880102, tipo: "lab", min: 50, esami: "0-320 EMOCROMOCITOMETRICO URGENTE (POCT1502); 0-176 CREATININEMIA (POC1206)", stato: "risultati" })}
    ${rigaRich({ rid: 880103, tipo: "rx", min: 100, esami: "69-28 RX ADDOME SENZA CONTRASTO (A692)", stato: "immagine" })}
    ${rigaRich({ rid: 880104, tipo: "cons", min: 40, esami: "8-6 ELETTROCARDIOGRAMMA (84)", stato: "referto" })}
    ${rigaRich({ rid: 880105, tipo: "cons", min: 35, esami: "8-8 PRIMA VISITA CARDIOLOGICA (A8100)" })}
    ${rigaRich({ rid: 880106, tipo: "lab", min: 20, esami: "0-101 D-DIMERO POC (POC1405)", stato: "Annullata" })}
  </table>`);
  // dal gestionale: si arriva come pill, il pannello lo apre il medico
  const { context, page } = await newPage(browser, mock, { pill: true });
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host #expand", { state: "attached" });
  await $panel(page, "#expand").click();
  await page.waitForSelector("#psassist-host .card", { timeout: 5000 });

  // 5 · intestazione: nome, età e sesso, episodio; accanto, nella stessa riga, Allergie e Attenzione parola per parola
  const sub = await testoPanel(page, ".hd .sub");
  check(scen, sub === "68 M · ep. 999001", `intestazione: «68 M · ep. 999001» accanto al nome (got: ${sub})`);
  const all = await testoPanel(page, ".hdav.idall");
  check(scen, all === "Allergie: amoxicillina (orticaria)" && (await $panel(page, ".hdav.idall.ros").count()) === 1,
    `le allergie del gestionale, parola per parola e in rosso (got: ${all})`);
  const att = await testoPanel(page, ".hdav.idatt");
  check(scen, att === "Attenzione: Paziente in terapia anticoagulante · Rischio cadute", `il riquadro Attenzione, com'è (got: ${att})`);
  // nella riga del nome se c'è posto, se no nella riga sotto (una riga sola); anche quando il testo è
  // lungo: i puntini, e il testo intero nel passaggio del mouse. L'intestazione non cresce, «—» resta dentro.
  const riga1 = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot, g = r.querySelector("#draghd"), a = r.querySelector(".hdav.idatt");
    a.textContent = "Attenzione: " + "Paziente in terapia anticoagulante · Rischio cadute · ".repeat(6);
    const box = r.querySelector(".hdavs"), sotto = box.classList.contains("sotto");
    const alta = Math.round(g.getBoundingClientRect().height), riga = parseFloat(getComputedStyle(g).minHeight) || 52;
    return { alta, riga, sotto, altaSotto: sotto ? Math.round(box.getBoundingClientRect().height) : 0, dopoHd: !sotto || box.previousElementSibling === g,
      taglia: getComputedStyle(a).textOverflow, tit: r.querySelector(".hdav.idall").getAttribute("title"),
      spiega: r.querySelector(".hdav.idall").getAttribute("data-spiega") || "", fuori: !r.querySelector(".hd #collapse") || r.querySelector(".hd #collapse").getBoundingClientRect().right > g.getBoundingClientRect().right };
  });
  check(scen, riga1.alta <= riga1.riga + 8 && riga1.altaSotto <= 44 && riga1.dopoHd && riga1.taglia === "ellipsis" && riga1.tit === "Allergie: amoxicillina (orticaria)"
    && /^Allergie: amoxicillina \(orticaria\)/.test(riga1.spiega) && !riga1.fuori,
    `allergie e Attenzione ${riga1.sotto ? "nella riga sotto il nome" : "nella riga del nome"}, una riga, coi puntini; intere nel passaggio del mouse; «—» resta dentro (${riga1.alta} px${riga1.sotto ? ` + ${riga1.altaSotto} px` : ""} · ${riga1.taglia})`);

  // 2 · Dimissioni: l'episodio resta in testa, e la riga «Aperti»
  await $panel(page, '[data-seg="dimissioni"]').click();
  const subDim = await testoPanel(page, ".hd .sub");
  check(scen, subDim === "68 M · ep. 999001", `in Dimissioni il paziente non sparisce dall'intestazione (got: ${subDim})`);
  const aperti = await testoPanel(page, ".aperti");
  check(scen, !!aperti && aperti.startsWith("Aperti:") && aperti.includes(`Troponina ultrasensibile (${oraDi(130)})`)
    && aperti.includes(`RX addome senza contrasto non refertato (${oraDi(100)})`) && /letto alle \d\d:\d\d$/.test(aperti)
    && !/Emocromo|Creatininemia|Elettrocardiogramma|D-dimero|Visita/i.test(aperti),
    `«Aperti»: solo quello che aspetta, con l'ora della richiesta, e quando è stato letto (got: ${aperti})`);
  await shot(page, "onda1-dimissioni");
  // copiare un foglio: il toast dice di chi
  await page.locator("#psassist-host [data-dcopy]").first().click();
  await page.waitForSelector("#psassist-host #expand", { state: "attached", timeout: 4000 });
  const toast = await testoPanel(page, "#expand");
  check(scen, /✓ Copiato · ROSSI M\./.test(toast || ""), `«✓ Copiato · ROSSI M.» (got: ${toast})`);
  await $panel(page, "#expand").click();
  await page.waitForSelector("#psassist-host .card", { timeout: 5000 });

  // 7 · Richieste: accanto all'esame, a colori, quando è già stato fatto o da quanto aspetta
  await richieste(page);
  const suff = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot, o = {};
    for (const b of r.querySelectorAll(".opt")) {
      const u = b.querySelector(".ult");
      o[b.querySelector(".nm").textContent.trim()] = u ? `${u.textContent.trim()}|${[...u.querySelectorAll("span")].map((s) => s.className).join(",")}` : "";
    }
    return o;
  });
  check(scen, somiglia(suff["TROPONINA US"], `${tAttesa(130)}\\|uros`), `troponina: «2h10» (senza ⏳: i minuti dicono già che aspetta), rossa oltre la seconda soglia del laboratorio (got: ${suff["TROPONINA US"]})`);
  check(scen, suff["EMOCROMO POC"] === `✓ ${oraDi(50)}|uok` && suff["CREATININA POC"] === `✓ ${oraDi(50)}|uok`,
    `emocromo e creatinina: «✓ HH:MM» in verde, l'ora della richiesta già tornata (got: ${suff["EMOCROMO POC"]}, ${suff["CREATININA POC"]})`);
  check(scen, somiglia(suff["RX ADDOME"], `${tAttesa(100)}\\|uatt`) && suff["D-DIMERO POC"] === "" && suff["PCR"] === "",
    `l'RX aspetta, in ambra; un esame annullato o mai chiesto non dice niente (got: ${suff["RX ADDOME"]}, «${suff["D-DIMERO POC"]}», «${suff["PCR"]}»)`);
  // il pacchetto spunta come sempre: il suffisso mostra il doppione, non lo toglie
  await $panel(page, '.chip.q.pk:has-text("Dolore toracico")').click();
  const tropo = page.locator('#psassist-host .opt:has(.nm:text-is("TROPONINA US"))');
  check(scen, /\bon\b/.test(await tropo.getAttribute("class")) && somiglia((await tropo.locator(".ult").innerText()).trim(), tAttesa(130)),
    "«Dolore toracico» spunta la troponina lo stesso, col suo tempo d'attesa accanto");
  const cta = (await $panel(page, "#goconfirm").innerText()).trim();
  check(scen, cta === "Conferma per ROSSI M. · 68 M · 2 richieste, 7 esami", `il bottone che conferma dice per chi (got: ${cta})`);
  await shot(page, "onda1-richieste");

  // 1 · Pazienti: la riga di questo paziente
  await $panel(page, "#back").click();
  // (il tabellone: tre segni, grigio = in attesa col tempo, arancio = in parte, blu = tutto tornato)
  await page.waitForSelector("#psassist-host .pzrow .esm", { timeout: 5000 });
  const segniRiga = () => page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".pzrow.qui .esm")]
    .map((e) => e.textContent.replace(/\s+/g, " ").trim()).join(" "));
  const riga = await segniRiga();
  check(scen, somiglia(riga, `Lab 2/3 ECG ✓ RX ${tAttesa(100)}`),
    `la riga, un segno per tipo: «Lab 2/3» «ECG ✓» «RX 1h40» — la visita no, l'annullato no (got: ${riga})`);
  const pezzi = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".pzrow.qui .esm")]
    .map((e) => ({ c: e.className, x: Math.round(e.getBoundingClientRect().left), bg: getComputedStyle(e).backgroundColor })));
  check(scen, pezzi.map((p) => p.c).join() === "esm es-lab parz,esm es-ecg ok,esm es-img att" && pezzi[0].x < pezzi[1].x && pezzi[1].x < pezzi[2].x
    && new Set(pezzi.map((p) => p.bg)).size === 3,
    `Lab, ECG, RX in quest'ordine: arancio (in parte), blu (tutto), grigio (in attesa) (got: ${JSON.stringify(pezzi)})`);
  check(scen, (await $panel(page, ".pzrow.qui .esdot").count()) === 0, "alla prima lettura niente è «nuovo»");
  const alto = await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.querySelector(".pzrow.qui").getBoundingClientRect().height);
  check(scen, alto <= 48, `e la riga resta compatta: nella colonna stretta il nome, sotto i pezzetti (${Math.round(alto)} px)`);

  // arriva il referto della troponina mentre il medico è altrove: la pagina riletta (ridotta, non guardata)
  tropoFatta = true;
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host #expand", { state: "attached" });
  await page.goto(mock.worklistUrl);
  await page.waitForSelector("#psassist-host #expand", { state: "attached" });
  await $panel(page, "#expand").click();
  await page.waitForSelector("#psassist-host .pzrow .esm", { timeout: 5000 });
  const riga2 = await page.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll('.pzrow[data-pz="999001"] .esm')]
    .map((e) => e.textContent.replace(/\s+/g, " ").trim()).join(" "));
  check(scen, somiglia(riga2, `Lab ✓ ECG ✓ RX ${tAttesa(100)}`) && (await $panel(page, '.pzrow[data-pz="999001"] .esm.es-lab.ok').count()) === 1
    && (await $panel(page, '.pzrow[data-pz="999001"] .esdot').count()) === 0,
    `tornata la troponina, il Lab è blu (tutto tornato); nella riga niente pallini (got: ${riga2})`);
  await shot(page, "onda1-pazienti");
  // nel letto: nome ed età, e un pallino solo (qui ambra: l'RX aspetta da più di 90′; il nuovo conta meno)
  await page.evaluate(() => localStorage.setItem("psassist:stanza.ps.posti.v1", JSON.stringify({ 999001: { tipo: "letto", id: "obi1", ts: Date.now() } })));
  await page.reload();
  await page.waitForSelector("#psassist-host #expand", { state: "attached" });
  await $panel(page, "#expand").click();
  await page.waitForSelector('#psassist-host [data-letto="obi1"] .stseg', { timeout: 5000 });
  const letto = await page.evaluate(() => {
    const b = document.getElementById("psassist-host").shadowRoot.querySelector('[data-letto="obi1"]'), g = b.querySelector(".stseg");
    return { nome: b.querySelector(".stp1").textContent.replace(/\s+/g, " ").trim(), esami: b.querySelectorAll(".esst, .esp, .dfpost").length, cls: g.className, tit: g.title,
             punti: (b.textContent.match(/…/g) || []).length + [...b.querySelectorAll("*")].filter((e) => getComputedStyle(e).textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth + 1).length };
  });
  check(scen, letto.nome === "ROSSI M. 68" && letto.esami === 0 && letto.punti === 0,
    `nel letto il nome e l'età, e basta: niente stato degli esami, niente puntini (got: ${JSON.stringify(letto)})`);
  check(scen, /\bamb\b/.test(letto.cls) && somiglia(letto.tit.split("\n")[0], `RX in attesa da ${tAttesa(100)}`) && /nuovo: Troponina/i.test(letto.tit),
    `e un pallino solo, ambra: l'RX aspetta da 1h40; il passaggio del mouse dice perché, e cosa è nuovo (got: ${JSON.stringify(letto.tit)})`);
  await shot(page, "onda1-letto");

  // letto più di mezz'ora fa: grigio, «letto alle…»
  const vecchio = Date.now() - 31 * 60e3;
  await page.evaluate((t) => {
    const s = JSON.parse(localStorage.getItem("psassist:stato.v1"));
    s["999001"].letto = t;
    localStorage.setItem("psassist:stato.v1", JSON.stringify(s));
  }, vecchio);
  await page.reload();
  await page.waitForSelector("#psassist-host #expand", { state: "attached" });
  await $panel(page, "#expand").click();
  await page.waitForSelector('#psassist-host [data-letto="obi1"] .stp', { timeout: 5000 });
  // (il passaggio del mouse sul letto: la scheda del tabellone, l'RX in attesa col suo tempo)
  const lb = await $panel(page, '[data-letto="obi1"]').boundingBox();
  await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2);
  await page.waitForSelector("#psassist-host .pzcarta", { timeout: 3000 }).catch(() => {});
  const tit = await testoPanel(page, ".pzcarta").catch(() => "");
  check(scen, new RegExp(`RX addome[^\\d]* ${tAttesa(100)}`).test(tit || "") && !/⏳/.test(tit || ""),
    `vecchio di 31′: passando sul letto, la scheda dice l'RX in attesa e da quanto (got: ${JSON.stringify(tit)})`);
  await page.mouse.move(2, 2);
  // il paziente nell'intestazione porta anche il suo posto
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host #expand", { state: "attached" });
  await $panel(page, "#expand").click();
  await page.waitForSelector("#psassist-host .card", { timeout: 5000 });
  const subPosto = await testoPanel(page, ".hd .sub");
  check(scen, subPosto === "68 M · ep. 999001 · OBI 1", `e il posto, in fondo: «… · OBI 1» (got: ${subPosto})`);
  await shot(page, "onda1-intestazione");
  await context.close();

  // allergie: «nega» e «non lette», mai «nessuna»
  const mockNega = conScheda(createMock({ noReferti: true }), () => `${RIQUADRO}${ALLERGIE(true, "")}`);
  const a = await newPage(browser, mockNega);
  await a.page.goto(mockNega.patientUrl);
  await a.page.waitForSelector("#psassist-host .card", { timeout: 5000 });
  const nega = await testoPanel(a.page, ".hdavs");
  check(scen, nega === "Allergie: nega", `«Nega/Non riferisce» spuntato: «Allergie: nega» (got: ${nega})`);
  await a.context.close();
  // il campo c'è ma è vuoto e «Nega» non è spuntato: «non compilate», diverso da «non lette»
  const mockVuoto = conScheda(createMock({ noReferti: true }), () => `${RIQUADRO}${ALLERGIE(false, "")}`);
  const v0 = await newPage(browser, mockVuoto);
  await v0.page.goto(mockVuoto.patientUrl);
  await v0.page.waitForSelector("#psassist-host .card", { timeout: 5000 });
  const vuote = await testoPanel(v0.page, ".hdavs");
  check(scen, vuote === "Allergie: non compilate", `campo vuoto e Nega non spuntato: «Allergie: non compilate», diverso da «non lette» (got: ${vuote})`);
  await v0.context.close();
  const mockNo = createMock({ noReferti: true });
  const b = await newPage(browser, mockNo);
  await b.page.goto(mockNo.patientUrl);
  await b.page.waitForSelector("#psassist-host .card", { timeout: 5000 });
  const nonLette = await testoPanel(b.page, ".hdavs");
  check(scen, nonLette === "Allergie: non lette", `campo assente: «Allergie: non lette», mai «nessuna» (got: ${nonLette})`);
  // e senza richieste lette, nessuna riga di stato inventata (niente 0/0)
  await $panel(b.page, "#back").click();
  await b.page.waitForSelector("#psassist-host .pzrow", { timeout: 5000 });
  check(scen, (await $panel(b.page, ".pzrow .esst").count()) === 0, "niente di noto: niente riga (mai un finto 0/0)");
  await b.context.close();
}

// Gli esami messi in carrello da qui contano come «in attesa, ordinati da qui»
// finché la pagina del paziente non elenca la loro richiesta.
async function scenarioStatoOrdiniNostri(browser) {
  const scen = "stato-ordini";
  const mock = createMock({ noReferti: true });
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await richieste(page);
  await $panel(page, "#q").fill("controllo");
  await $panel(page, '.opt[title*="EMOCROMOCITOMETRICO"]').click();
  await $panel(page, '.opt[title*="TROPONINA"]').click();
  await $panel(page, "#goconfirm").click();
  await striscia(page, /confermat|Stampa|etichette/i, 40000).catch(() => "");
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("psassist:stato.v1") || "{}")["999001"] || null);
  const nostri = (st && st.nostri) || [];
  check(scen, nostri.length === 1 && nostri[0].esami.length === 2 && /^\d+$/.test(nostri[0].rid),
    `il giro annota i suoi esami, col numero della richiesta (got: ${JSON.stringify(nostri)})`);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host .card", { timeout: 5000 });
  await $panel(page, "#back").click();
  await page.waitForSelector("#psassist-host .pzrow .esm", { timeout: 5000 });
  const riga = await testoPanel(page, ".pzrow.qui .esm.es-lab.att");
  check(scen, /^Lab \d+′$/.test(riga || ""),
    `ordinati da qui, in attesa: «Lab 0′», grigio (got: ${riga})`);
  await context.close();
}

// La lista dei Pazienti a colonne, e il letto con nome ed età. Il medico:
// «i lab, rx etc sono tutti confusi insieme»; e sui letti «una miriade di
// "..." e non si vede nulla». Dieci pazienti seminati (lo stato degli esami,
// i parametri, «Da fare», i posti), alle misure vere dello schermo: 1366×768 e
// 1920×1080, la finestra all'85% e affiancata.
async function scenarioListaLetti(browser) {
  const scen = "lista-letti";
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock, { finestra: "centro" });
  const semina = () => page.evaluate(() => {
    const ora = Date.now(), m = 60e3;
    const P = [
      ["999001", "ROSSI MARIO", "arancione", 68], ["999002", "BIANCHI ANNA MARIA", "azzurro", 82],
      ["999003", "DELL'ACQUA GIOVANNI BATTISTA", "verde", 45], ["999004", "ESPOSITO LUCIA", "rosso", 91],
      ["999005", "FERRARI PAOLO", "verde", 33], ["999006", "DE LUCA ANTONIETTA", "bianco", 77],
      ["999007", "COLOMBO GIUSEPPE", "arancione", 59], ["999008", "RICCI FRANCESCA", "azzurro", 24],
      ["999009", "MARINO SALVATORE", "verde", 71], ["999010", "GRECO ELENA", "verde", 50],
    ];
    localStorage.setItem("psassist:patients.v1", JSON.stringify(P.map(([ep, name, triage, eta], i) => ({ ep, name, url: "", ts: ora - (i * 25 + 5) * m, pk: "", triage, triageTs: ora, eta }))));
    const r = (k, min, fatto, esami, quando = 0) => ({ k, rid: k, ts: ora - min * m, fatto, quando, esami });
    const L = (n) => ["lab", n], E = ["ecg", "ELETTROCARDIOGRAMMA"], X = (n) => ["img", n];
    const vit = (p, min = 20) => ({ p, ts: ora - min * m });
    const S = {
      999001: { righe: [r("a", 130, "", [L("TROPONINA"), L("EMOCROMO")]), r("b", 140, "referto", [E]), r("c", 100, "", [X("RX TORACE")])], vit: vit({ fr: 26, spo2: 90, fc: 118, pas: 95, t: 38.6 }) },
      999002: { righe: [r("a", 40, "", [L("EMOCROMO"), L("PCR")]), r("b", 30, "referto", [L("CREATININA")], ora - 2 * m)], valori: { nuovi: 3, fuori: 1 }, vit: vit({ fr: 24, spo2: 93, fc: 110, pas: 100, t: 38.2 }) },
      999003: { righe: [r("a", 70, "", [E]), r("b", 200, "", [X("TC CRANIO SENZA MDC")])], vit: vit({ fr: 22, spo2: 94, fc: 105, pas: 105, t: 37.9 }) },
      999004: { righe: [r("a", 20, "referto", [L("EMOCROMO"), L("PCR")], ora - 1 * m), r("b", 15, "", [E])], vit: vit({ fr: 30, spo2: 86, fc: 135, pas: 85, t: 39.4 }) },
      999005: { righe: [r("a", 90, "referto", [X("RX POLSO DX")], ora - 10 * m)] },
      999006: { righe: [r("a", 180, "", [L("TROPONINA")]), r("c", 160, "", [X("ECOGRAFIA ADDOME")])] },
      999007: { righe: [r("a", 10, "", [E]), r("b", 10, "", [L("EMOGAS")])], vit: vit({ fr: 21, spo2: 95, fc: 112, pas: 100, t: 37.5 }, 300) },
      999008: { righe: [r("a", 60, "referto", [L("BETA HCG")], ora - 5 * m)] },
      999009: { righe: [r("a", 125, "", [L("EMOCROMO")]), r("b", 125, "referto", [E]), r("c", 95, "", [X("RX TORACE")])], valori: { nuovi: 1, fuori: 0 } },
    };
    for (const s of Object.values(S)) Object.assign(s, { agg: ora, letto: ora - 2 * m, esitiVisto: ora - 30 * m });
    localStorage.setItem("psassist:stato.v1", JSON.stringify(S));
    const df = (ep, l) => l.map((x, i) => ({ id: ep + i, testo: x[0], t: x[1] == null ? null : ora + x[1] * m, fatto: null, ord: i, ts: ora }));
    localStorage.setItem("psassist:dafare.v1", JSON.stringify({
      999002: df("999002", [["RX torace", null]]),
      999004: df("999004", [["emocolture x2 prima dell'antibiotico", -5], ["chiamare la figlia", null]]),
      999009: df("999009", [["ricontrollare il potassio e poi chiamare la famiglia per il ricovero in medicina, con la lettera per il curante", null]]),
    }));
    localStorage.setItem("psassist:stanza.ps.posti.v1", JSON.stringify({
      999001: { tipo: "letto", id: "obi1", ts: ora }, 999004: { tipo: "letto", id: "obi2", ts: ora }, 999006: { tipo: "letto", id: "obi3", ts: ora },
      999003: { tipo: "letto", id: "oss1", ts: ora }, 999007: { tipo: "letto", id: "oss3", ts: ora },
    }));
    localStorage.removeItem("psassist:win.v1");
  });
  const misura = () => page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot, x = (e) => Math.round(e.getBoundingClientRect().left);
    const righe = [...r.querySelectorAll(".pzcoda .pzrow")].map((w) => ({
      nome: w.querySelector(".pznm").textContent.trim(),
      tipi: [...w.querySelectorAll(".esm")].map((e) => /es-(\w+)/.exec(e.className)[1]),
      x: Object.fromEntries([["lab", ".esm.es-lab"], ["ecg", ".esm.es-ecg"], ["img", ".esm.es-img"], ["df", ".dfslot:has(.dfic:not(.vuota))"]]
        .map(([k, s]) => [k, w.querySelector(s) ? x(w.querySelector(s)) : null])),
      chipTagliato: [...w.querySelectorAll(".esm")].some((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > w.getBoundingClientRect().right),
      post: !!w.querySelector(".dfpost"),
    }));
    const letti = [...r.querySelectorAll(".stbed.occ")].map((b) => {
      const B = b.getBoundingClientRect(), p1 = b.querySelector(".stp1"), P = p1.getBoundingClientRect(), n = b.querySelector(".stpn"), eta = b.querySelector(".steta");
      const dentro = (q) => q.top >= P.top - 0.5 && q.bottom <= P.bottom + 0.5 && q.right <= P.right + 0.5;
      const sg = b.querySelector(".stsegni"), G = sg && sg.offsetParent ? sg.getBoundingClientRect() : null, N = b.querySelector(".stname").getBoundingClientRect();
      return { letto: b.dataset.letto, w: Math.round(B.width), h: Math.round(B.height), nome: n.textContent.trim(),
        nomeIntero: [...n.getClientRects()].every(dentro), eta: eta ? eta.textContent : "", etaVista: !!eta && [...eta.getClientRects()].every(dentro),
        puntini: (b.textContent.match(/…|\.\.\./g) || []).length + [...b.querySelectorAll("*")].filter((e) => getComputedStyle(e).textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth + 1).length,
        segni: b.querySelectorAll(".stseg").length, cuori: b.querySelectorAll(".cuore").length, esami: b.querySelectorAll(".esst, .esp, .dfpost, .dfic").length,
        segniDentro: !G || (G.right <= B.right && G.top >= B.top && (!N.width || N.right <= G.left + 0.5)),
        // i segni degli esami (gli stessi della lista): quelli in vista stanno interi dentro il letto, sotto il nome
        marchi: (() => { const m = b.querySelector(".stmarchi"); if (!m || !m.offsetParent) return { n: 0, dentro: true };
          const M = m.getBoundingClientRect(), v = [...m.querySelectorAll(".esm")].map((e) => e.getBoundingClientRect()).filter((q) => q.top < M.bottom - 1);
          return { n: v.length, dentro: v.every((q) => q.right <= Math.min(B.right, M.right) + 0.5 && q.bottom <= B.bottom + 0.5 && q.top >= P.bottom - 0.5) }; })() };
    });
    return { righe, letti };
  });
  for (const [w, h] of [[1366, 768], [1920, 1080]]) {
    for (const aff of [false, true]) {
      const dove = `${w}×${h}${aff ? " affiancata" : ""}`;
      await page.setViewportSize({ width: w, height: h });
      await page.goto(mock.worklistUrl);
      await page.waitForSelector("#psassist-host", { state: "attached" });
      await semina();
      await page.reload();
      await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" });
      if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
      await $panel(page, ".pzcoda").waitFor({ timeout: 8000 });
      if (aff) { await affianca(page); await $panel(page, ".pzcoda").waitFor({ timeout: 8000 }); }
      // i letti stanno sulle mappe, tutti i pazienti nella Lista: due viste, due misure
      await $panel(page, '[data-modo="mappa"]').click();
      await page.waitForTimeout(150);
      const { letti } = await misura();
      await $panel(page, '[data-modo="lista"]').click();
      await page.waitForTimeout(150);
      const { righe } = await misura();
      await $panel(page, '[data-modo="mappa"]').click();
      await page.waitForTimeout(150);
      // la lista: Lab, ECG, RX sempre in quest'ordine, e ognuno nella sua colonna, uguale per tutte le righe
      const ordine = righe.every((r) => r.tipi.join() === ["lab", "ecg", "img"].filter((t) => r.tipi.includes(t)).join());
      const colonne = ["lab", "ecg", "img", "df"].map((k) => new Set(righe.map((r) => r.x[k]).filter((v) => v != null)).size);
      check(scen, righe.length === 10 && ordine && colonne.every((n) => n <= 1),
        `${dove}: nella lista (tutti) Lab · ECG · RX in quest'ordine, e ogni segno — e «Da fare» — nella stessa colonna in tutte le righe (colonne diverse: ${colonne.join(", ")}; ${righe.map((r) => r.tipi.join("+")).join(" | ")})`);
      check(scen, !righe.some((r) => r.chipTagliato) && !righe.some((r) => r.post),
        `${dove}: i segni degli esami non si tagliano mai; nella riga niente post-it`);
      // il letto: nome ed età, un cuore e un pallino al massimo (le cose da fare: il pallino, niente icona
      // né post-it), niente puntini; e se c'è altezza, sotto il nome i segni degli esami della lista, interi e dentro
      // (un letto stretto — le mappe in scala, mai da scorrere —: sotto i 90 px il nome intero e l'età possono non starci: li dice la scheda al passaggio)
      const male = letti.filter((l) => (l.w >= 90 && !l.nomeIntero) || l.puntini || l.segni > 1 || l.cuori > 1 || l.esami || !l.segniDentro || !l.marchi.dentro
        || (l.w >= 90 && !/DELL/.test(l.nome) && !l.etaVista));
      check(scen, letti.length === 5 && !male.length,
        `${dove}: nel letto (${letti[0]?.w}×${letti[0]?.h}px) il nome intero e l'età, al massimo il cuore e un pallino, i segni degli esami interi e dentro, mai «…» (male: ${JSON.stringify(male)})`);
      if (letti[0]?.h >= 110) check(scen, letti.some((l) => l.marchi.n > 0), `${dove}: nel letto alto abbastanza, sotto il nome, i segni degli esami (Lab · ECG · RX) come nella lista`);
      await shot(page, `lista3-${w}${aff ? "-affianca" : ""}`);
    }
  }
  // i pallini: ROSSI (lab oltre 2 h) rosso, ESPOSITO (promemoria passato) rosso, COLOMBO (aspetta da 10′) grigio
  const pallino = (l) => page.evaluate((l) => document.getElementById("psassist-host").shadowRoot.querySelector(`[data-letto="${l}"] .stseg`)?.className || "", l);
  check(scen, /\bros\b/.test(await pallino("obi1")) && /\bros\b/.test(await pallino("obi2")) && /\batt\b/.test(await pallino("oss3")),
    `un pallino per letto: rosso per un esame in ritardo o un promemoria passato, grigio se qualcosa aspetta e basta (got: ${await pallino("obi1")}, ${await pallino("obi2")}, ${await pallino("oss3")})`);
  // il passaggio del mouse del letto dice tutto: età, esami, prima cosa da fare
  const lb2 = await $panel(page, '[data-letto="obi2"]').boundingBox();
  await page.mouse.move(lb2.x + lb2.width / 2, lb2.y + lb2.height / 2);
  await page.waitForSelector("#psassist-host .pzcarta", { timeout: 3000 }).catch(() => {});
  const tit = (await page.evaluate(() => document.getElementById("psassist-host").shadowRoot.querySelector(".pzcarta")?.textContent || "")).replace(/\s+/g, " ");
  check(scen, /ESPOSITO LUCIA 91/.test(tit) && /ECG (in attesa|\d+′|\dh)/.test(tit) && !/⏳/.test(tit),
    `il passaggio del mouse sul letto: la scheda, chi è con l'età, l'ECG in attesa (got: ${JSON.stringify(tit)})`);
  // il rosso dei valori è solo dei critici (PRIMA_DI_TUTTI): un valore nuovo fuori range ma non critico
  // accende il blu «nuovo»; uno critico, il rosso. COLOMBO (oss3) aspetta da 10′: grigio, finché non arriva un valore
  const conValori = async (valori) => {
    await page.evaluate((valori) => {
      const S = JSON.parse(localStorage.getItem("psassist:stato.v1") || "{}");
      S["999007"] = { ...S["999007"], valori };
      localStorage.setItem("psassist:stato.v1", JSON.stringify(S));
    }, valori);
    await page.reload();
    await page.waitForSelector("#psassist-host .card, #psassist-host #expand", { state: "attached" });
    if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
    if (await $panel(page, '[data-modo="mappa"]').count()) await $panel(page, '[data-modo="mappa"]').click();
    await page.waitForSelector('#psassist-host [data-letto="oss3"] .stseg', { timeout: 5000 }).catch(() => {});
    return pallino("oss3");
  };
  const nonCritico = await conValori({ nuovi: 1, fuori: 0, fuoriTot: 1 }), critico = await conValori({ nuovi: 2, fuori: 1, fuoriTot: 2 });
  check(scen, /\bnuovo\b/.test(nonCritico) && /\bros\b/.test(critico),
    `un valore nuovo fuori range non critico: pallino blu «nuovo»; uno critico: rosso (got: ${nonCritico} · ${critico})`);
  await context.close();
}

// ---------------------------------------------------------------- onda 3
// Il cuore dei parametri vitali: dalle righe <tr id="VAMI"> della pagina del
// paziente (l'ora, poi «ETICHETTA: <b>valore</b>»), come nelle pagine salvate
// di esempi-gestionale/. Il mock non le ha: il test le aggiunge alla pagina.
const rigaVami = (min, testo) => `<tr id="VAMI"><td><a href="#"></a></td><td>${oraDi(min)}</td><td class="AFCDataTD">${testo}<input type="hidden" name="TIPO" value="VAMI"><input type="hidden" name="DATA_ORD" value="${dataOrd(min)}"></td><td class="AFCDataTD" title="OPERATORE"><b>OPERATORE</b></td></tr>`;
// le righe dei parametri di una pagina salvata, com'erano (senza le icone: «icona:» non è un indirizzo)
const vamiSalvate = (nome) => {
  const html = readFileSync(join(root, "esempi-gestionale", nome), "utf8");
  return `<table>${(html.match(/<tr id="VAMI">[\s\S]*?<\/tr>/g) || []).join("").replace(/<img[^>]*>/g, "")}</table>`;
};
async function scenarioVitali(browser) {
  const scen = "vitali";
  T0 = Date.now();
  // ---- le soglie, su una tabella: NEWS2, rosso da solo, ambra 5–6
  const news2 = prendi("news2");
  const casi = [
    [{ spo2: 91 }, "ros"], [{ spo2: 92 }, ""], [{ fr: 8 }, "ros"], [{ fr: 9 }, ""], [{ fr: 25 }, "ros"], [{ fr: 24 }, ""],
    [{ pas: 90 }, "ros"], [{ pas: 91 }, ""], [{ pas: 220 }, "ros"], [{ pas: 219 }, ""], [{ fc: 40 }, "ros"], [{ fc: 41 }, ""],
    [{ fc: 131 }, "ros"], [{ fc: 130 }, ""], [{ t: 35 }, "ros"], [{ t: 35.1 }, ""], [{ acvpu: "V" }, "ros"], [{ gcs: 14 }, "ros"],
    [{ acvpu: "A", gcs: 15 }, ""], [{ fr: 21, spo2: 94, fc: 105, t: 38.5 }, "amb"], [{ fr: 22, spo2: 93, fc: 95, t: 36 }, "amb"],
    [{ fr: 22, spo2: 92, fio2: 28, fc: 115 }, "ros"], [{ fr: 16, spo2: 95, fc: 50, pas: 149, t: 36, gcs: 15 }, ""],
  ];
  const sbagliati = casi.filter(([p, atteso]) => news2(p).livello !== atteso).map(([p, a]) => `${JSON.stringify(p)} → «${news2(p).livello}» (atteso «${a}»)`);
  check(scen, !sbagliati.length, `rosso per un parametro in fascia rossa (SpO2 ≤91, FR ≤8/≥25, PAS ≤90/≥220, FC ≤40/≥131, T ≤35, non A / GCS <15) o NEWS2 ≥7; ambra 5–6: ${casi.length} casi (sbagliati: ${sbagliati.join(" | ") || "nessuno"})`);
  const sette = news2({ fr: 22, spo2: 92, fio2: 28, fc: 115 });
  check(scen, sette.punti === 8 && !sette.rossi.length, `NEWS2 8 senza un parametro rosso da solo: rosso lo stesso (${JSON.stringify(sette)})`);
  const pochi = news2({ spo2: 97 });
  check(scen, pochi.punti === 0 && ["FR", "PA", "FC", "T", "coscienza", "O2 (FiO2)"].every((x) => pochi.mancano.includes(x)), `quello che manca non si inventa: si dice (${pochi.mancano.join(", ")})`);

  // ---- la pagina salvata, letta com'è (alle 23:00 di quel giorno)
  for (const [nome, ora, atteso] of [
    ["paziente-1.html", new Date(2026, 3, 16, 23, 0), { ts: new Date(2026, 3, 16, 22, 44).getTime(), p: { gcs: 15, fr: 16, spo2: 95, fc: 50, pas: 149, pad: 57, t: 36 }, righe: 8, cuore: "" }],
    ["paziente-2.html", new Date(2026, 6, 10, 22, 0), { ts: new Date(2026, 6, 10, 21, 37).getTime(), p: { gcs: 15, fr: 20, spo2: 94, fc: 57, pas: 133, pad: 73, t: 32.9 }, righe: 10, cuore: "ros" }],
  ]) {
    const mockS = conScheda(createMock({ noReferti: true }), () => `${RIQUADRO}${vamiSalvate(nome)}`);
    const s = await newPage(browser, mockS);
    await s.page.clock.install({ time: ora });
    await s.page.goto(mockS.patientUrl);
    await s.page.waitForSelector("#psassist-host .card", { timeout: 8000 });
    const vit = await s.page.evaluate(() => JSON.parse(localStorage.getItem("psassist:stato.v1") || "{}")["999001"]?.vit || null);
    const ok = vit && vit.ts === atteso.ts && vit.righe === atteso.righe && JSON.stringify(Object.entries(vit.p).sort()) === JSON.stringify(Object.entries(atteso.p).sort());
    check(scen, !!ok, `${nome}: l'ultima riga con l'ora, coi suoi parametri (le righe senza ora, il dolore, la diuresi, «RITMICO» non contano) (got: ${JSON.stringify(vit)})`);
    const cuore = await s.page.evaluate(() => { const c = document.getElementById("psassist-host").shadowRoot.querySelector(".hd .cuore"); return c ? (c.classList.contains("ros") ? "ros" : "amb") : ""; });
    check(scen, cuore === atteso.cuore, `${nome}: ${atteso.cuore ? "T 32,9 → cuore rosso nell'intestazione" : "NEWS2 3 → nessun cuore"} (got: «${cuore}»)`);
    if (atteso.cuore) {
      const tit = await $panel(s.page, ".hd .cuore").getAttribute("title");
      // (l'ora, e «ieri» prima: le righe vanno all'indietro)
      const righeT = tit.split("\n"), ore = righeT.slice(1).map((r) => { const m = /^(ieri )?(\d\d):(\d\d)  /.exec(r); return m ? (m[1] ? "0" : "1") + m[2] + m[3] : ""; });
      check(scen, righeT[0] === "NEWS2 4 · critico: T 32,9" && /^21:37  .*T 32,9/.test(righeT[1]) && righeT.length - 1 === atteso.righe
        && ore.every((o, i) => o && (i === 0 || o <= ore[i - 1])),
        `il passaggio del mouse: il NEWS2, poi tutte le righe con l'ora, l'ultima in alto (got: ${JSON.stringify(righeT)})`);
      const acc = await $panel(s.page, ".hd .cuore .cuorev").textContent();
      check(scen, acc === "NEWS 4 · T 32,9 · SpO2 94", `accanto al cuore i parametri fuori norma, il più lontano prima (got: «${acc}»)`);
      // In Affianca, stretta, col ♥ e una cosa da fare: il nome non si stringe mai —
      // cedono prima i valori del cuore (resta il ♥), poi l'episodio
      await s.page.evaluate(() => {
        localStorage.setItem("psassist:forma.v1", JSON.stringify("finestra"));
        localStorage.setItem("psassist:win.v1", JSON.stringify({ x: 0.63, y: 0.02, w: 0.36, h: 0.96 }));
        localStorage.setItem("psassist:dafare.v1", JSON.stringify({ 999001: [{ id: "d1", testo: "richiamare il cardiologo", t: null, fatto: null, ord: 0, ts: Date.now() }] }));
      });
      await s.page.reload();
      await s.page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached", timeout: 8000 });
      if (await $panel(s.page, "#expand").count()) await $panel(s.page, "#expand").click();
      await s.page.waitForSelector("#psassist-host .wrap.win .hd .cuore", { timeout: 8000 });
      const m = await s.page.evaluate(() => {
        const r = document.getElementById("psassist-host").shadowRoot, w = r.querySelector(".hd .who"), c = r.querySelector(".hd .cuore");
        return { testo: w.textContent, larga: Math.round(w.getBoundingClientRect().width), piena: w.scrollWidth, vista: w.clientWidth, cuore: Math.round(c.getBoundingClientRect().width), hd: Math.round(r.querySelector(".hd").getBoundingClientRect().width) };
      });
      check(scen, m.testo === "ROSSI MARIO" && m.larga > 60 && m.piena <= m.vista + 1 && m.cuore >= 12,
        `in Affianca (${m.hd} px) col ♥ e il Da fare il nome resta intero (${m.larga} px, ${m.piena} di ${m.vista}); il cuore cede, fino al ♥ (${m.cuore} px)`);
    }
    await s.context.close();
  }

  // ---- il triage conta finché è l'unica riga
  let righe = [rigaVami(40, "ACVPU: <b>A - Alert</b> / FREQUENZA RESPIRATORIA: <b>18</b> / SATURIMETRIA: <b>82</b> / F.C. R. AR.: <b>90</b>")];
  const mock = conScheda(createMock({ noReferti: true }), () => `${RIQUADRO}<table>${rigaRich({ rid: 880201, tipo: "lab", min: 30, esami: "0-324 TROPONINA ULTRASENSIBILE (POC3001)" })}</table><table>${righe.join("")}</table>`);
  const { context, page } = await newPage(browser, mock);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host .hd .cuore", { timeout: 8000 });
  const c1 = await page.evaluate(() => {
    const c = document.getElementById("psassist-host").shadowRoot.querySelector(".hd .cuore");
    const s = getComputedStyle(c);
    return { cls: c.className, testo: c.textContent, tit: c.title, aria: c.getAttribute("aria-label"), anima: s.animationName, volte: s.animationIterationCount, durata: s.animationDuration };
  });
  check(scen, /\bros\b/.test(c1.cls) && c1.testo === "♥NEWS 3 · SpO2 82" && /SpO2 82/.test(c1.tit) && /critici/.test(c1.aria),
    `solo il triage, SpO2 82: cuore rosso accanto agli identificativi (got: ${JSON.stringify(c1)})`);
  check(scen, /\bpulsa\b/.test(c1.cls) && c1.anima === "cuorePulsa" && c1.volte === "1" && c1.durata === "1s",
    `niente lampeggio: un impulso solo, di un secondo, quando compare (got: ${c1.anima} × ${c1.volte}, ${c1.durata})`);
  await page.waitForTimeout(1200);
  await page.locator('#psassist-host [data-seg="richieste"]').click();
  await page.locator('#psassist-host [data-seg="esiti"]').click();
  const c2 = await page.evaluate(() => { const c = document.getElementById("psassist-host").shadowRoot.querySelector(".hd .cuore"); return { cls: c.className, anima: getComputedStyle(c).animationName }; });
  check(scen, !/\bpulsa\b/.test(c2.cls) && c2.anima === "none", `poi fermo: ridisegnato non pulsa più (got: ${JSON.stringify(c2)})`);
  await page.reload();
  await page.waitForSelector("#psassist-host .hd .cuore", { timeout: 8000 });
  check(scen, !(await $panel(page, ".hd .cuore.pulsa").count()), "e nemmeno ricaricando la pagina (lo stesso cuore, già visto)");
  // nella lista: in testa alla riga di stato, prima degli esami
  await $panel(page, "#back").click();
  await page.waitForSelector("#psassist-host .pzrow.qui .cuore", { timeout: 5000 });
  const ordine = await page.evaluate(() => {
    const r = document.getElementById("psassist-host").shadowRoot.querySelector(".pzrow.qui"), c = r.querySelector(".cuore"), e = r.querySelector(".esm");
    return !!c && !!e && !!(c.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING) && c.getBoundingClientRect().right <= e.getBoundingClientRect().left + 1;
  });
  check(scen, ordine, "nella riga dei Pazienti il cuore apre la riga di stato, prima degli esami");
  // nel letto: in alto a destra, solo l'icona, prima del pallino
  await page.evaluate(() => localStorage.setItem("psassist:stanza.ps.posti.v1", JSON.stringify({ 999001: { tipo: "letto", id: "obi1", ts: Date.now() } })));
  await page.reload();
  await page.waitForSelector("#psassist-host .card", { timeout: 8000 });
  if (!(await $panel(page, ".stmap").count())) await $panel(page, "#back").click();
  await page.waitForSelector('#psassist-host [data-letto="obi1"] .cuore', { timeout: 5000 });
  const primoLetto = await page.evaluate(() => {
    const b = document.getElementById("psassist-host").shadowRoot.querySelector('[data-letto="obi1"]'), c = b.querySelector(".stsegni")?.firstElementChild;
    const rc = c?.getBoundingClientRect(), rn = b.querySelector(".stname").getBoundingClientRect(), rb = b.getBoundingClientRect();
    return !!c && c.classList.contains("cuore") && c.textContent === "♥" && rc.top - rb.top < 24 && rb.right - rc.right < 40 && !!rn;
  });
  check(scen, primoLetto, "nel letto il cuore, solo l'icona, in alto a destra");
  await shot(page, "onda3-cuore-letto");
  // una riga più nuova, normale: il triage non conta più
  righe = [rigaVami(40, "FREQUENZA RESPIRATORIA: <b>18</b> / SATURIMETRIA: <b>82</b>"), rigaVami(10, "ACVPU: <b>A - Alert</b> / FREQUENZA RESPIRATORIA: <b>16</b> / SATURIMETRIA: <b>97</b> / F.C. R. AR.: <b>80</b> / SISTOLICA (MAX): <b>130</b> / T.C. TIMP/ASC: <b>36,6</b>")];
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host .card", { timeout: 8000 });
  check(scen, (await $panel(page, ".cuore").count()) === 0, "una riga più nuova e normale: il cuore se ne va (il triage contava solo da solo)");

  // ---- ambra, e vecchio («♡ 5h»): dallo stato letto, senza crawling
  const semina = (p, minFa) => page.evaluate(([p, minFa]) => {
    const k = "psassist:stato.v1", s = JSON.parse(localStorage.getItem(k) || "{}");
    s["999001"] = { ...(s["999001"] || {}), vit: { ts: Date.now() - minFa * 60e3, p, righe: 2 }, agg: Date.now() };
    localStorage.setItem(k, JSON.stringify(s));
  }, [p, minFa]);
  await page.goto(mock.worklistUrl);
  await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" });
  // (la lista PS non rilegge il paziente: lo stato è quello seminato)
  await semina({ fr: 21, spo2: 94, fc: 105, t: 38.5, acvpu: "A" }, 20);
  await page.reload();
  await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" });
  if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
  await page.waitForSelector('#psassist-host [data-letto="obi1"] .cuore', { timeout: 5000 });
  const amb = await $panel(page, '[data-letto="obi1"] .cuore').evaluate((c) => ({ cls: c.className, t: c.textContent, tit: c.title }));
  check(scen, /\bamb\b/.test(amb.cls) && amb.t === "♥" && /^NEWS2 5\n\d\d:\d\d  FR 21 · SpO2 94 · FC 105 · T 38,5$/.test(amb.tit), `NEWS2 5: cuore ambra (got: ${JSON.stringify(amb)})`);
  await semina({ spo2: 88, fr: 18 }, 5 * 60 + 10);
  await page.reload();
  await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" });
  if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
  await page.waitForSelector('#psassist-host [data-letto="obi1"] .cuore', { timeout: 5000 });
  const vecchio = await $panel(page, '[data-letto="obi1"] .cuore').evaluate((c) => ({ cls: c.className, t: c.textContent, tit: c.title }));
  check(scen, /\bvecchio\b/.test(vecchio.cls) && /\bros\b/.test(vecchio.cls) && vecchio.t === "♡" && !/\bpulsa\b/.test(vecchio.cls)
    && /\n(ieri )?\d\d:\d\d  FR 18 · SpO2 88\n/.test(vecchio.tit) && /da 5 ore/.test(vecchio.tit),
    `più di 4 ore senza una riga nuova: vuoto — nel letto solo l'icona «♡» —, le ore e l'ora della lettura nel passaggio del mouse (got: ${JSON.stringify(vecchio)})`);
  // chi chiede meno movimento: nemmeno l'impulso
  await page.emulateMedia({ reducedMotion: "reduce" });
  await semina({ spo2: 85 }, 2);
  await page.reload();
  await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" });
  if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
  await page.waitForSelector('#psassist-host [data-letto="obi1"] .cuore.pulsa', { timeout: 5000 });
  check(scen, (await $panel(page, '[data-letto="obi1"] .cuore').evaluate((c) => getComputedStyle(c).animationName)) === "none", "con «riduci il movimento» nemmeno l'impulso");
  await context.close();
}

// La diagnosi ICD-10 in cima alle Dimissioni (78-diagnosi.js), con un catalogo FINTO (voci inventate) servito come il
// file dell'estensione (un'estensione finta: chrome.runtime.id e getURL): due parole → la voce giusta; un tocco → il
// codice negli appunti; «Le tue» e il conto di oggi.
async function scenarioDiagnosiIcd(browser) {
  const scen = "diagnosi icd-10";
  // il catalogo finto nel formato di tools/icd10.py (v: 2), voci INVENTATE: [codice, titolo, icd9, inclusioni, padre, segno]
  const CAT = JSON.stringify({ v: 2, nome: "ICD-10-IM", versione: "prova", passaggio: "2027-01-01", licenza: "CC BY-NC-ND 4.0",
    citazioni: { elenco: "Citazione inventata", transcodifica: "Citazione inventata" }, padri: {}, voci: [
      ["K01.0", "Gomitite acuta del pollice sinistro", "901.0", "", "", 0],
      ["K02.0", "Lussazione fantastica della spalla", "902.00", "Spalla che scivola via", "", 0],
      ["K02.1", "Distorsione immaginaria della spalla destra", "902.10", "", "", 0],
      ["L03.9", "Febbre inventata, non specificata", "980.9", "", "", 0]] });
  const mock = createMock({});
  const { context, page } = await newPage(browser, mock);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // un'estensione finta: il catalogo lo dà il service worker, col messaggio «icd10» (mai un file accessibile alla pagina)
  await context.addInitScript((cat) => {
    window.chrome = { runtime: { id: "finta", sendMessage(m, cb) { if (typeof cb === "function") cb(m && m.t === "icd10" ? { ok: true, testo: cat } : { ok: false }); } } };
  }, CAT);
  await page.goto(mock.patientUrl);
  await page.waitForSelector("#psassist-host .card", { state: "attached" });
  await $panel(page, '[data-seg="dimissioni"]').click();
  await $panel(page, "#icdq").fill("spalla lussazione");
  await page.waitForSelector("#psassist-host .icdr", { timeout: 5000 });
  check(scen, (await $panel(page, ".icdr .icdcod").allInnerTexts()).join() === "K02.0", "due parole in ordine libero: la voce giusta");
  await $panel(page, ".icdr .icdc").first().click();
  await page.waitForTimeout(300);
  check(scen, (await page.evaluate(() => navigator.clipboard.readText())) === "K02.0", "un tocco: negli appunti il codice");
  const mem = await page.evaluate(() => {
    const d = new Date(), p = (x) => String(x).padStart(2, "0");
    return { tue: JSON.parse(localStorage.getItem("psassist:diag.tue.v1") || "{}"), giorni: JSON.parse(localStorage.getItem("psassist:diag.giorni.v1") || "{}"),
      oggi: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` };
  });
  check(scen, mem.tue["K02.0"]?.n === 1 && mem.giorni[mem.oggi]?.["K02.0"]?.n === 1 && !/999001|ROSSI/.test(JSON.stringify(mem)),
    `«Le tue» e il conto di oggi, senza paziente (got ${JSON.stringify(mem.tue)})`);
  await context.close();
}

// La pagina di dimissione (finta, col markup delle sue righe com'è nel gestionale vero, dati inventati): un tocco su
// una voce scrive il codice nella prima casella vuota — DIAGNOSI_1, poi DIAGNOSI_2 —, il bottone «1ª» sostituisce;
// _DESCR, DIAGNOSI_ID_n e il testo libero DIAGNOSI intatti, nessuna richiesta, nessun invio; poi si scrive nella pagina.
async function scenarioDiagnosiScrivi(browser) {
  const scen = "diagnosi nella casella";
  const CAT = JSON.stringify({ v: 2, nome: "ICD-10-IM", versione: "prova", passaggio: "2027-01-01", licenza: "CC BY-NC-ND 4.0",
    citazioni: { elenco: "Citazione inventata", transcodifica: "Citazione inventata" }, padri: {}, voci: [
      ["K02.0", "Lussazione fantastica della spalla", "902.00", "", "", 0],
      ["L03.900", "Febbre inventata, non specificata", "980.9", "", "", 0],
      ["M11.1", "Gomitite di prova", "911.1", "", "", 0]] });
  const riga = (n, cap) => `<tr><td class="AFCFieldCaptionTD" nowrap="">${cap}</td>
    <td class="AFCDataTD" colspan="2" nowrap=""><input id="DIAGNOSI_${n}" class="AFCInput" value="" size="8" name="DIAGNOSI_${n}">&nbsp;<input style="TEXT-TRANSFORM:  uppercase" id="DIAGNOSI_${n}_DESCR" class="AFCInput" value="" readonly="" size="50" name="DIAGNOSI_${n}_DESCR">&nbsp;<a id="DIAGNOSI_${n}_LOV" class="AFCDataLink" href="javascript:window.__lov=1;"><img alt="lov"></a> <input type="hidden" name="DIAGNOSI_ID_${n}" value="" id="DIAGNOSI_ID_${n}"></td></tr>`;
  const PAGINA = `<html><head><meta http-equiv="Content-Type" content="text/html; charset=windows-1252"><title>ROSSI MARIO</title></head><body>
    <form name="ConclusioneEpisodio" id="ConclusioneEpisodio" method="post" action="menuPsoEpisodio.do?ccsForm=ConclusioneEpisodio:Edit&MVPG=PsoEpisodioConclusioneModificaSiss&EPISODIO_ID=999001"
      onsubmit="window.__inviato=(window.__inviato||0)+1;return false;"><table>
    <tr><td class="AFCFieldCaptionTD">Diagnosi</td><td class="AFCDataTD"><textarea name="DIAGNOSI" id="DIAGNOSI" class="AFCTextarea">testo libero</textarea></td></tr>
    ${riga(1, "Diagnosi Principale * ")}${riga(2, "Diagnosi Secondaria ")}
    <tr><td><input type="submit" name="Button_Update" value="Salva"></td></tr></table></form></body></html>`;
  const URL_DIM = "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioConclusioneModificaSiss&EPISODIO_ID=999001";
  const mock = createMock({});
  const h = mock.handle;
  mock.handle = (req) => (/MVPG=PsoEpisodioConclusioneModificaSiss/.test(req.url) && req.method === "GET"
    ? { status: 200, headers: { "content-type": "text/html; charset=windows-1252" }, body: Buffer.from(PAGINA, "latin1") } : h(req));
  const { context, page } = await newPage(browser, mock);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await context.addInitScript((cat) => {
    window.chrome = { runtime: { id: "finta", sendMessage(m, cb) {
      if (typeof cb !== "function") return;
      cb(m && m.t === "icd10" ? { ok: true, testo: cat } : m && m.t === "schedaNostra" ? { ok: true, nostra: false } : { ok: false });
    } } };
  }, CAT);
  await page.goto(URL_DIM);
  const apri = async () => {
    await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached", timeout: 10000 });
    if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
    await $panel(page, "#icdq").waitFor({ timeout: 5000 });
  };
  const cerca = async (q) => { await apri(); await $panel(page, "#icdq").fill(q); await page.waitForSelector("#psassist-host .icdr .icdc", { timeout: 5000 }); };
  const campi = () => page.evaluate(() => Object.fromEntries(["DIAGNOSI_1", "DIAGNOSI_1_DESCR", "DIAGNOSI_ID_1", "DIAGNOSI_2", "DIAGNOSI_2_DESCR", "DIAGNOSI_ID_2", "DIAGNOSI"]
    .map((n) => [n, document.getElementsByName(n)[0].value]).concat([["inviato", window.__inviato || 0], ["lov", window.__lov || 0]])));
  const prima = mock.state.requests.length;
  await cerca("spalla lussazione");
  check(scen, (await $panel(page, ".icdr .icdcas").allInnerTexts()).join() === "Princ.,Sec." && /prima casella vuota/.test(await $panel(page, ".icddove").innerText()),
    "su ogni voce un bottone per casella, col nome della riga: «Princ.», «Sec.»; sopra, dove va un tocco");
  await $panel(page, ".icdr .icdc").first().click();
  await page.waitForTimeout(1000);
  let c = await campi();
  check(scen, c.DIAGNOSI_1 === "K02.0" && c.DIAGNOSI_2 === "" && c.DIAGNOSI_1_DESCR === "" && c.DIAGNOSI_ID_1 === "" && c.DIAGNOSI === "testo libero",
    `un tocco: il codice in DIAGNOSI_1, _DESCR, DIAGNOSI_ID e il testo libero intatti (got ${JSON.stringify(c)})`);
  check(scen, (await page.evaluate(() => navigator.clipboard.readText())) === "K02.0", "…e negli appunti, come sempre");
  check(scen, /✓ K02\.0 in Principale/.test(await $panel(page, "#expand").innerText()), "la pill dice dov'è finito");
  await cerca("gomitite");
  await $panel(page, ".icdr .icdc").first().click();
  await page.waitForTimeout(1000);
  c = await campi();
  check(scen, c.DIAGNOSI_1 === "K02.0" && c.DIAGNOSI_2 === "M11.1", "il secondo tocco: la prima vuota, DIAGNOSI_2");
  await cerca("febbre");
  await $panel(page, '.icdr .icdcas[data-cas="0"]').first().click();
  await page.waitForTimeout(1000);
  c = await campi();
  check(scen, c.DIAGNOSI_1 === "L03.900" && c.DIAGNOSI_2 === "M11.1" && /era K02\.0/.test(await $panel(page, "#expand").innerText()), "«Princ.»: sostituisce, e lo dice");
  // (le letture di sempre del pannello possono esserci: nessun POST, niente verso il modulo o la Lista Diagnosi)
  const strane = mock.state.requests.slice(prima).filter((r) => r.method !== "GET" || /ConclusioneEpisodio|PsoDiagnosi/.test(r.url));
  check(scen, !strane.length && c.inviato === 0 && c.lov === 0, `nessun invio, nessuna richiesta al modulo, il LOV mai aperto (got ${strane.map((r) => r.method + " " + r.url).join(" | ")})`);
  check(scen, /diagnosi: DIAGNOSI_1 ← L03\.900/.test((await registroDi(page)) + (await registroDi(page, "x"))), "una riga nel Registro: il campo e il codice");
  // il fuoco non resta nel pannello: si scrive nella pagina
  check(scen, await page.evaluate(() => document.activeElement === document.body), "dopo la scrittura il fuoco è libero");
  await page.locator("#DIAGNOSI").click();
  await page.keyboard.type(" abc");
  check(scen, (await campi()).DIAGNOSI === "testo libero abc", "e il medico continua a scrivere nella pagina");
  await context.close();
}

// L'icona che copia il codice fiscale sulla pagina di DIMISSIONE (3.98): la sua testata è il riquadro del paziente,
// lo stesso blocco della pagina del paziente. Sulla pagina d'esempio esempi-gestionale/dimissione.html (dati
// inventati; le immagini «icona:» tolte: non sono indirizzi): una sola icona (anche dopo un secondo avvio, il fuoco
// e un ricarico), accanto al codice fiscale, fuori dal <form> e non un bottone che lo invii; copia esattamente il
// codice fiscale, senza invii né richieste; in stampa non c'è; il registratore la salta (NOI e nostro()).
async function scenarioCfDimissione(browser) {
  const scen = "codice fiscale nella dimissione";
  const CF = "SMPRSS80A01F205X";
  const PAGINA = readFileSync(join(root, "esempi-gestionale/dimissione.html"), "utf8").replace(/<img[^>]*>/g, "");
  const REG = readFileSync(join(root, "extension/registra-pagina.js"), "utf8");
  const NOI = (/const NOI = "([^"]+)"/.exec(REG) || [])[1] || "";
  const nostroSrc = (/const nostro = \(n\) => ([^\n]+)/.exec(REG) || [])[1] || "false";
  const URL_DIM = "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioConclusioneModificaSiss&EPISODIO_ID=999001";
  const mock = createMock({});
  const h = mock.handle;
  mock.handle = (req) => (/MVPG=PsoEpisodioConclusioneModificaSiss/.test(req.url) && req.method === "GET"
    ? { status: 200, headers: { "content-type": "text/html; charset=windows-1252" }, body: Buffer.from(PAGINA, "latin1") } : h(req));
  const { context, page, inject } = await newPage(browser, mock);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(URL_DIM);
  const icone = () => page.evaluate(() => document.querySelectorAll(".psassist-cf").length);
  const montata = await page.waitForFunction(() => document.querySelector(".psassist-cf"), null, { timeout: 15000 }).then(() => true).catch(() => false);
  check(scen, montata && await icone() === 1, "sulla pagina di dimissione l'icona c'è, una");
  const dove = await page.evaluate(() => {
    const b = document.querySelector(".psassist-cf");
    const p = b && b.previousSibling;
    return b ? { td: b.closest("td")?.getAttribute("title"), prima: p && p.nodeType === 3 ? p.nodeValue.trim() : "", inForm: !!b.closest("form"), tag: b.tagName,
      tipo: b.getAttribute("type"), role: b.getAttribute("role"),
      // (il fuoco può essere del pannello, aperto dalla prova: l'icona non lo prende, e non va in un campo della pagina)
      fuoco: document.activeElement !== b && !(document.activeElement && document.activeElement.closest && document.activeElement.closest("form, td[title]")),
      chi: document.activeElement ? document.activeElement.tagName + "#" + document.activeElement.id : "" } : {};
  });
  check(scen, dove.td === "ARANCIONE" && dove.prima === CF, `accanto al codice fiscale, nel riquadro del paziente (got ${JSON.stringify(dove)})`);
  check(scen, !dove.inForm && dove.tag === "SPAN" && !dove.tipo && dove.role === "button" && dove.fuoco, `fuori dal <form>, non un bottone né un campo che lo invii; montata senza prendere il fuoco (fuoco: ${dove.chi})`);
  await page.evaluate(() => { window.__inviato = 0; document.getElementById("ConclusioneEpisodio").addEventListener("submit", (e) => { window.__inviato++; e.preventDefault(); }); });
  await page.evaluate(() => navigator.clipboard.writeText("niente"));
  const prima = mock.state.requests.length;
  await page.locator(".psassist-cf").click();
  await page.waitForFunction(() => document.querySelector(".psassist-cf").title === "Copiato", null, { timeout: 3000 }).catch(() => {});
  check(scen, (await page.evaluate(() => navigator.clipboard.readText())) === CF && (await page.evaluate(() => document.querySelector(".psassist-cf").title)) === "Copiato",
    "copia esattamente il codice fiscale, e lo dice («Copiato»)");
  await page.locator(".psassist-cf").press("Enter");
  await page.waitForTimeout(300);
  const strane = mock.state.requests.slice(prima).filter((r) => r.method !== "GET" || /ConclusioneEpisodio/.test(r.url));
  check(scen, (await page.evaluate(() => window.__inviato)) === 0 && !strane.length, "il modulo non parte (clic e Invio), nessuna richiesta");
  const campi = await page.evaluate(() => [...document.getElementById("ConclusioneEpisodio").elements].map((e) => e.name).join());
  check(scen, campi === "DIAGNOSI,DIAGNOSI_1,DIAGNOSI_1_DESCR,DIAGNOSI_ID_1,DIAGNOSI_2,DIAGNOSI_2_DESCR,DIAGNOSI_ID_2,Button_Update", `il modulo porta solo i suoi campi (got ${campi})`);
  await page.emulateMedia({ media: "print" });
  const stampa = await page.evaluate(() => getComputedStyle(document.querySelector(".psassist-cf")).display);
  await page.emulateMedia({ media: "screen" });
  check(scen, stampa === "none" && (await page.evaluate(() => getComputedStyle(document.querySelector(".psassist-cf")).display)) !== "none", `in stampa no (got ${stampa}), a schermo sì`);
  const reg = await page.evaluate(([NOI, src]) => {
    const nostro = new Function("n", `return ${src}`);
    const c = document.documentElement.cloneNode(true);
    c.querySelectorAll(NOI).forEach((n) => n.remove());
    return { tolta: !c.querySelector(".psassist-cf") && !c.querySelector("#psassist-cf-stampa"),
      nostro: !!nostro(document.querySelector(".psassist-cf")) && !!nostro(document.getElementById("psassist-cf-stampa")) };
  }, [NOI, nostroSrc]);
  check(scen, reg.tolta && reg.nostro, "il registratore la salta: fuori dall'istantanea (NOI), e i suoi cambi non contano (nostro)");
  // un secondo avvio sulla stessa pagina (il pannello rifatto), il fuoco, un ricarico: sempre una
  await page.evaluate(() => document.getElementById("psassist-host")?.remove());
  await inject();
  await page.waitForFunction(() => document.getElementById("psassist-host"), null, { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(500);
  check(scen, await icone() === 1 && (await page.evaluate(() => document.querySelectorAll("#psassist-cf-stampa").length)) === 1, "un secondo avvio e il fuoco: sempre un'icona, una regola di stampa");
  await page.reload();
  await page.waitForFunction(() => document.querySelector(".psassist-cf"), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  check(scen, await icone() === 1, "dopo un ricarico: una");
  await context.close();
}

// «Ricerca diagnosi nella dimissione» (79): spenta, nella pagina niente; accesa, un campo per riga; un clic scrive
// il codice nella casella DI QUELLA riga e solo lì; Invio nel campo non invia il modulo; il modulo non porta campi
// nostri; nessuna richiesta; fuoco libero; spenta dal menu ⋯, via dalla pagina. (Pagina finta col markup vero, dati inventati.)
async function scenarioDiagnosiPagina(browser) {
  const scen = "diagnosi nella pagina";
  const CAT = JSON.stringify({ v: 2, nome: "ICD-10-IM", versione: "prova", passaggio: "2027-01-01", licenza: "CC BY-NC-ND 4.0",
    citazioni: { elenco: "Citazione inventata", transcodifica: "Citazione inventata" }, padri: {}, voci: [
      ["K02.0", "Lussazione fantastica della spalla", "902.00", "", "", 0],
      ["L03.900", "Febbre inventata, non specificata", "980.9", "", "", 0],
      ["M11.1", "Gomitite di prova", "911.1", "", "", 0]] });
  const riga = (n, cap) => `<tr><td class="AFCFieldCaptionTD" nowrap="">${cap}</td>
    <td class="AFCDataTD" colspan="2" nowrap=""><input id="DIAGNOSI_${n}" class="AFCInput" value="" size="8" name="DIAGNOSI_${n}">&nbsp;<input style="TEXT-TRANSFORM:  uppercase" id="DIAGNOSI_${n}_DESCR" class="AFCInput" value="" readonly="" size="50" name="DIAGNOSI_${n}_DESCR">&nbsp;<a id="DIAGNOSI_${n}_LOV" class="AFCDataLink" href="javascript:window.__lov=1;"><img alt="lov"></a> <input type="hidden" name="DIAGNOSI_ID_${n}" value="" id="DIAGNOSI_ID_${n}"></td></tr>`;
  const PAGINA = `<html><head><meta http-equiv="Content-Type" content="text/html; charset=windows-1252"><title>ROSSI MARIO</title></head><body>
    <form name="ConclusioneEpisodio" id="ConclusioneEpisodio" method="post" action="menuPsoEpisodio.do?ccsForm=ConclusioneEpisodio:Edit&MVPG=PsoEpisodioConclusioneModificaSiss&EPISODIO_ID=999001">
    <table class="AFCFormTABLE"><tr><td class="AFCFieldCaptionTD">Diagnosi</td><td class="AFCDataTD" colspan="2"><textarea name="DIAGNOSI" id="DIAGNOSI" class="AFCTextarea">testo libero</textarea></td></tr>
    ${riga(1, "Diagnosi Principale * ")}${riga(2, "Diagnosi Secondaria ")}
    <tr><td><input type="submit" name="Button_Update" value="Salva"></td></tr></table></form>
    <script>document.addEventListener("keydown", (e) => { window.__tastiPagina = (window.__tastiPagina || 0) + 1; });</script></body></html>`;
  const URL_DIM = "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioConclusioneModificaSiss&EPISODIO_ID=999001";
  const mock = createMock({});
  const h = mock.handle;
  mock.handle = (req) => (/MVPG=PsoEpisodioConclusioneModificaSiss/.test(req.url) && req.method === "GET"
    ? { status: 200, headers: { "content-type": "text/html; charset=windows-1252" }, body: Buffer.from(PAGINA, "latin1") } : h(req));
  const { context, page } = await newPage(browser, mock, { pill: true });   // (la pill: la pagina si vede e si tocca)
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await context.addInitScript((cat) => {
    window.chrome = { runtime: { id: "finta", sendMessage(m, cb) {
      if (typeof cb !== "function") return;
      cb(m && m.t === "icd10" ? { ok: true, testo: cat } : m && m.t === "schedaNostra" ? { ok: true, nostra: false } : { ok: false });
    } } };
  }, CAT);
  const ospiti = () => page.locator('[data-psassist="diagnosi"]').count();
  const campi = () => page.evaluate(() => Object.fromEntries(["DIAGNOSI_1", "DIAGNOSI_1_DESCR", "DIAGNOSI_ID_1", "DIAGNOSI_2", "DIAGNOSI_2_DESCR", "DIAGNOSI_ID_2", "DIAGNOSI"]
    .map((n) => [n, document.getElementsByName(n)[0].value])));
  // spenta (di partenza): nella pagina niente
  await page.goto(URL_DIM);
  await page.waitForSelector("#psassist-host", { state: "attached", timeout: 10000 });
  await page.waitForTimeout(800);
  check(scen, (await ospiti()) === 0, "spenta: nella pagina nessun campo nostro");
  // accesa: un campo per riga, nella cella della sua casella
  await page.evaluate(() => {
    localStorage.setItem("psassist:diagPagina.v1", "true");
    localStorage.setItem("psassist:diag.tue.v1", JSON.stringify({ "K02.0": { c: "K02.0", d: "Lussazione fantastica della spalla", n: 2, ts: Date.now() } }));   // (una delle tue: la tendina a campo vuoto)
  });
  await page.reload();
  await page.waitForSelector('[data-psassist="diagnosi"]', { state: "attached", timeout: 10000 });
  await page.waitForTimeout(300);
  const dove = await page.evaluate(() => [...document.querySelectorAll('[data-psassist="diagnosi"]')].map((x) => x.closest("td")?.querySelector('input[name^="DIAGNOSI_"]')?.name).join());
  check(scen, (await ospiti()) === 2 && dove === "DIAGNOSI_1,DIAGNOSI_2", `accesa: un campo per riga, nella cella della sua casella (got ${dove})`);
  // passando col Tab la tendina non si apre; ↓ la apre
  await page.locator("#psassist-diagpag-1 .dpq").focus();
  await page.waitForTimeout(200);
  const chiusaColTab = !(await page.locator("#psassist-diagpag-1 .dpt:not([hidden])").count());
  await page.locator("#psassist-diagpag-1 .dpq").press("ArrowDown");
  await page.waitForTimeout(200);
  check(scen, chiusaColTab && (await page.locator("#psassist-diagpag-1 .dpt:not([hidden])").count()) === 1, "col fuoco (Tab) la tendina resta chiusa; ↓ la apre");
  await page.locator("#psassist-diagpag-1 .dpq").press("Escape");
  await page.locator("#psassist-diagpag-1 .dpq").evaluate((e) => e.blur());
  const prima = mock.state.requests.length;
  // la Secondaria: cerco, clic → il codice lì, e solo lì
  const q2 = page.locator("#psassist-diagpag-2 .dpq");
  await q2.click();
  await q2.pressSequentially("gomitite", { delay: 20 });
  await page.waitForSelector("#psassist-diagpag-2 .dpr", { timeout: 5000 });
  await page.locator("#psassist-diagpag-2 .dpr").first().click();
  await page.waitForTimeout(300);
  let c = await campi();
  check(scen, c.DIAGNOSI_2 === "M11.1" && c.DIAGNOSI_1 === "" && c.DIAGNOSI_2_DESCR === "" && c.DIAGNOSI_ID_2 === "" && c.DIAGNOSI === "testo libero",
    `clic accanto alla Secondaria: il codice in DIAGNOSI_2 e solo lì (got ${JSON.stringify(c)})`);
  check(scen, (await page.locator("#psassist-diagpag-2 .dpnota").innerText()) === "✓ M11.1 scritto — premi Salva"
    && /Gomitite di prova/.test(await page.locator("#psassist-diagpag-2 .dpnota").getAttribute("title")) && (await q2.inputValue()) === ""
    && !(await page.locator("#psassist-diagpag-2 .dpt:not([hidden])").count()), "la tendina chiusa, il campo vuoto, accanto il codice e il titolo");
  check(scen, (await page.evaluate(() => navigator.clipboard.readText())) === "M11.1", "e negli appunti");
  check(scen, await page.evaluate(() => document.activeElement === document.body), "il fuoco libero");
  // la Principale: Invio sulla prima voce — il codice lì, e il modulo non parte
  const q1 = page.locator("#psassist-diagpag-1 .dpq");
  await q1.click();
  const tasti = await page.evaluate(() => window.__tastiPagina || 0);
  await q1.pressSequentially("febbre", { delay: 20 });
  await page.waitForSelector("#psassist-diagpag-1 .dpr", { timeout: 5000 });
  await q1.press("Enter");
  await page.waitForTimeout(400);
  c = await campi();
  check(scen, c.DIAGNOSI_1 === "L03.900" && c.DIAGNOSI_2 === "M11.1", "Invio accanto alla Principale: il codice in DIAGNOSI_1");
  check(scen, (await page.evaluate(() => window.__tastiPagina || 0)) === tasti, "i tasti scritti nel campo non arrivano alla pagina");
  const nuove = mock.state.requests.slice(prima);
  check(scen, !nuove.some((r) => r.method !== "GET" || /ConclusioneEpisodio|PsoDiagnosi/.test(r.url)) && page.url() === URL_DIM,
    `nessun invio, nessuna richiesta al gestionale (got ${nuove.map((r) => r.method + " " + r.url).join(" | ")})`);
  check(scen, /diagnosi: DIAGNOSI_1 ← L03\.900/.test((await registroDi(page)) + (await registroDi(page, "x"))), "una riga nel Registro: il campo e il codice");
  await page.locator("#DIAGNOSI").click();
  await page.keyboard.type(" ok");
  check(scen, (await campi()).DIAGNOSI === "testo libero ok", "dopo, si scrive nella pagina");
  // spenta dal menu ⋯: via dalla pagina
  await page.waitForSelector("#psassist-host #expand, #psassist-host .card", { state: "attached" });
  if (!(await $panel(page, ".card").count())) await $panel(page, "#expand").click();
  await $panel(page, "#menubtn").click();
  await $panel(page, "#diagpagmenu").click();
  await page.waitForTimeout(200);
  check(scen, (await ospiti()) === 0, "spenta dal menu ⋯: i campi se ne vanno");
  // il medico salva: il modulo porta i suoi campi e basta
  await page.evaluate(() => { localStorage.setItem("psassist:diagPagina.v1", "true"); });
  await page.reload();
  await page.waitForSelector('[data-psassist="diagnosi"]', { state: "attached", timeout: 10000 });
  await page.evaluate(() => document.getElementById("ConclusioneEpisodio").requestSubmit(document.getElementsByName("Button_Update")[0]));
  await page.waitForTimeout(800);
  const post = mock.state.requests.find((r) => r.method === "POST" && /ConclusioneEpisodio/.test(r.url));
  const chiavi = Object.keys(post?.form || {}).sort().join();
  check(scen, chiavi === "Button_Update,DIAGNOSI,DIAGNOSI_1,DIAGNOSI_1_DESCR,DIAGNOSI_2,DIAGNOSI_2_DESCR,DIAGNOSI_ID_1,DIAGNOSI_ID_2",
    `il modulo inviato porta solo i campi del gestionale (got ${chiavi})`);
  await context.close();
}

// -------------------------------------------------------------------- main
const browser = await (async () => {
  try { return await chromium.launch(); }
  catch { return await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }); }
})();

const scenarios = [
  ["happy path (PRG)", (b) => scenarioHappyLab(b)],
  ["happy path (direct render)", (b) => scenarioHappyLab(b, { directRender: true })],
  ["auto-confirm: dalla spedizione alle etichette senza finestra", scenarioAutoConfirm],
  ["errore a metà: striscia rossa, carrello, completa a mano", scenarioErroreCompletaAMano],
  ["errore: «↻ Riprova i mancanti» — solo quelli, una conferma", scenarioRiprova],
  ["errore in revisione: «↻ Riprova» atterra sul carrello", scenarioRiprovaRevisione],
  ["errore due volte: «↻ Riprova» di nuovo, i «da controllare» restano", scenarioRiprovaDueVolte],
  ["errore: «Chiudi» tiene solo i mancanti, e niente promemoria", scenarioChiudi],
  ["errore senza richiesta: «↻ Riprova» è un giro normale", scenarioRiprovaSenzaRichiesta],
  ["errore: «Svuota il carrello e ricomincia» — Svuota del gestionale, provato vuoto, rimesso, confermato", scenarioSvuota],
  ["errore: «Svuota il carrello» non riuscito — stop, niente rimesso", scenarioSvuotaNonVuoto],
  ["errore: «Svuota il carrello» senza Svuota in pagina — riga per riga", scenarioSvuotaRigaPerRiga],
  ["errore: «Svuota il carrello» rimette anche quello che c'era già, e lo dice per nome", scenarioSvuotaExtra],
  ["carrello bloccato: la richiesta da confermare si svuota dalla sua riga", scenarioBloccatoSvuota],
  ["carrello bloccato: la richiesta da confermare si conferma dalla sua riga", scenarioBloccatoConferma],
  ["carrello bloccato: aggiungere esami lì funziona", scenarioBloccatoAggiungi],
  ["errore: il salto sul carrello non parte sopra «Riprova»", scenarioSaltoSpento],
  ["riga assente in pagina: la ricerca del gestionale", scenarioRigaCercata],
  ["un esame mai partito: si riprova da solo, una volta", scenarioRiprovaDaSolo],
  ["conferma interrotta dalla navigazione: la pagina dopo avvisa", scenarioConfermaInterrotta],
  ["navigazione automatica: non si porta via chi scrive", scenarioNonMangiaLaScrittura],
  ["altro presidio: risorse e codici diversi", scenarioAltroPresidio],
  ["risorsa sconosciuta: stop diagnostico", scenarioPresidioSconosciuto],
  ["cornice vietata dal server: si torna alla pagina", scenarioCorniceVietata],
  ["conferma in cornice con pazienza: la prova in ritardo, il carrello monco", scenarioConfermaPaziente],
  ["auto-confirm bloccata su carrello diverso", scenarioAutoConfirmMismatch],
  ["auto-confirm bloccata senza ricevuta", scenarioAutoConfirmSenzaRicevuta],
  ["auto-confirm bloccata da un avanzo su un'altra risorsa", scenarioAutoConfirmAltraRisorsa],
  ["ORA- all'inserimento, il carrello perso: la richiesta rifatta da capo una volta", scenarioCarrelloPerso],
  ["conferma fallita sul server: niente stampa", scenarioConfirmPostFails],
  ["delayed cart visibility", scenarioLagVerify],
  ["delayed cart visibility, slow server", scenarioLagVerifyLento],
  ["verifica: l'elenco di un'altra richiesta non si usa", scenarioVerificaAltroElenco],
  ["elenco riletto senza RICHIESTA_PRESTAZIONE_PROG", scenarioElencoSenzaProg],
  ["lost add → hard stop", scenarioNeverVisible],
  ["renamed code → refuse before send", scenarioLabelMismatch],
  ["session expiry", scenarioSessionExpiry],
  ["episode swap mid-run", scenarioEpisodeSwap],
  ["expiry on the insert itself", scenarioExpiryOnInsert],
  ["quesito del triage: resta, a meno che non scrivi il tuo", scenarioPrefilledQuesito],
  ["manual add on exam page", scenarioExamPageManual],
  ["richiesta tutta a mano: la Conferma del gestionale non stampa", scenarioConfermaTuttaAMano],
  ["stampa l'ultima richiesta", scenarioStampaUltima],
  ["durata della Conferma: senza l'ora della risposta, la strada lenta", scenarioDurataConferma],
  ["un PDF fermato a metà corpo: niente resta in volo", scenarioPdfFermato],
  ["wrong resource refused", scenarioWrongResourceRefused],
  ["missing quesito refused", scenarioMissingQuesito],
  ["quesito RX distinto", scenarioQuesitoRx],
  ["quesito = pacchetto di esami", scenarioQuesitoPacchetti],
  ["pacchetto: esami fuori catalogo si dicono", scenarioPacchettiCatalogo],
  ["pacchetti imparati: un quesito normale ricorda gli esami dell'ultimo ordine", scenarioPacchettiImparati],
  ["consegne: una riga per paziente, da copiare o stampare", scenarioConsegne],
  ["radiology learning loop", scenarioRadiologyLearning],
  ["print wizard manual", scenarioPrintManual],
  ["print all richieste, Ristampa", scenarioPrintAllRichieste],
  ["print multi-lab rows (PROG split)", scenarioPrintMultiLab],
  ["print radiology prenotazione", scenarioPrintRadio],
  ["print merged lab+RX flow", scenarioPrintMergedFlow],
  ["print auto on patient page (default)", scenarioPrintAutoOnPatient],
  ["print auto on interstitial page", scenarioPrintAutoInterstitial],
  ["print auto waits for patient return", scenarioPrintAutoOnReturn],
  ["print etichette html wrapper", scenarioPrintWrapper],
  ["print inline viewer captured", scenarioPrintInlineViewer],
  ["print upload-servlet viewer (field URL)", scenarioPrintUploadViewer],
  ["print meta-refresh viewer (apici nell'indirizzo)", scenarioPrintMetaViewer],
  ["print: chiuso il dialogo si passa al documento dopo", scenarioPrintAvanzaDaSolo],
  ["print: il dialogo chiuso si vede dal fuoco, e si va avanti", scenarioPrintAvanzaFuoco],
  ["print viewer variants (frameset / id-only)", scenarioPrintViewerVariants],
  ["print hard viewer → tab fallback", scenarioPrintHardViewer],
  ["ui ergonomics (selbar/drag/scroll)", scenarioUiErgonomics],
  ["continuity + panel confirm button", scenarioContinuity],
  ["referti tabs + reset", scenarioReferti],
  ["esiti: referti di laboratorio senza tabella → «Laboratorio (N)»", scenarioSoloLabEsiti],
  ["rx singles (torace/addome)", scenarioRxSingles],
  ["lab + rx: two richieste, one flow", scenarioLabPlusRx],
  ["lab POC + Urgenze: una richiesta per erogatore (gestionale vero)", scenarioLabDueErogatori],
  ["lab solo Urgenze: il «Risorsa» della pagina (gestionale vero)", scenarioLabSoloUrgenze],
  ["pacchetto con RX: lab + rx, one flow", scenarioPacchettoConRx],
  ["print: una richiesta per erogatore dopo la Conferma", (b) => scenarioRichiestePerErogatore(b)],
  ["print: una richiesta per erogatore, che compare tardi", (b) => scenarioRichiestePerErogatore(b, { tardi: true })],
  ["lab + rx manual walk", scenarioLabPlusRxManual],
  ["valori: una tabella, una colonna per prelievo", scenarioRisultati],
  ["↻ Rileggi rilegge tutti i prelievi", scenarioAggiornaTutti],
  ["valori nuovi e aggiornati dopo il refresh", scenarioNuoviValori],
  ["la Tabella esami nella pagina: spenta niente, accesa al suo posto, «Carica» solo dal clic", scenarioTabellaEsami],
  ["la Tabella esami, scheda «Richieste»: lo stesso stato e lo stesso motore del pannello, il fuoco sempre nella pagina", scenarioTabellaRichieste],
  ["referto RX letto come testo", scenarioRefertoTesto],
  ["lab vuoto", scenarioLabVuoto],
  ["lab vuoto col portale", scenarioLabVuotoPortale],
  ["lab con referti, portale senza tabella", scenarioLabConRefertiPortale],
  ["nomi inattesi e righe non lette", scenarioNomiInattesi],
  ["via il cronometro e i riferimenti: niente voci, i tempi dimenticati", scenarioTempi],
  ["da fare: una lista per paziente, i promemoria dentro, il post-it sulla riga", scenarioPromemoria],
  ["da fare in cima alla scheda del paziente: solo i suoi, su ogni scheda", scenarioDaFareInCima],
  ["fogli di dimissione: copia, modifica, export", scenarioDimissioni],
  ["dimissioni: la diagnosi ICD-10 — due parole, un tocco copia il codice, «Le tue»", scenarioDiagnosiIcd],
  ["dimissioni: la diagnosi scritta nella casella del codice — la prima vuota, «1ª» sostituisce, niente richieste", scenarioDiagnosiScrivi],
  ["dimissioni: la ricerca della diagnosi nella pagina — un campo per riga, scrive lì, niente nel modulo, si spegne", scenarioDiagnosiPagina],
  ["dimissione: l'icona che copia il codice fiscale — una, fuori dal modulo, niente in stampa né nel registratore", scenarioCfDimissione],
  ["EO: copia il generale, la tendina copia il caso", scenarioEo],
  ["rilancio su pagina esami: nessun doppio ordine", scenarioRilancioPaginaEsami],
  ["un nome col markup dentro non rompe il pannello", scenarioNomeConHtml],
  ["emogas: sceglie sempre la versione NEW", scenarioEmogasNew],
  ["riflesso: entra in carrello con un altro codice", scenarioRiflesso],
  ["il giro riprende dopo un cambio pagina", scenarioRipresa],
  ["l'esame in volo non viene mai rimandato", scenarioRipresaInVoloPerso],
  ["due interruzioni: l'in volo resta in volo", scenarioRipresaDueVolteInVolo],
  ["seconda sede (OSG): la PCR va nel laboratorio, non nel POC", scenarioSedeOSG],
  ["pagina inattesa dopo l'inserimento: rilegge il carrello", scenarioAvvisoDopoInsert],
  ["prelievi refertati: restano colonne della tabella", scenarioValoriRefertati],
  ["resize + copy log", scenarioResizeAndLog],
  ["home: patient pills", scenarioHomePills],
  ["nome dal riquadro del paziente, non dal titolo; icona del codice fiscale", scenarioNomeDalRiquadro],
  ["stanza: la mappa della stanza", scenarioStanza],
  ["finestra: pill, Esc, clic fuori, affianca, copia", scenarioFinestra],
  ["pill ridotta: il promemoria di un altro paziente dice di chi è", scenarioPillAltroPaziente],
  ["finestra: tetto di 1150 px, schede ferme", scenarioFinestraLarga],
  ["forma: Al passaggio · Affianca, la Finestra migrata", scenarioForma],
  ["forma di partenza: al passaggio, ripassando com'era", scenarioPassaggio],
  ["esiti: il Lab per primo, un fondo per sezione, bottone grande, unità", scenarioEsitiLayout],
  ["apertura: Esiti o Richieste, Lab in griglia fino a tre prelievi, orologi onesti", scenarioAperturaEGriglia],
  ["richieste compatte: una casella, tre colonne, la barra solo con qualcosa, Ctrl+Invio, Stampa nel ⋯", scenarioRichiesteCompatte],
  ["esiti: il workup — fuori range in cima, Lab · ECG · Imaging, attese, ↗ PDF", scenarioWorkup],
  ["menu ⋯: i comandi rari fuori dal menu, niente paragrafi, ricarica", scenarioMenuAltro],
  ["menu ⋯ a sezioni: Paziente · Strumenti · Questo PC, due voci per riga", scenarioMenuSezioni],
  ["tastiera e lente: la lente apre il filtro, F2 sui Pazienti col filtro", scenarioTastieraLente],
  ["no-patient page has no exams", scenarioNoPatientPage],
  ["panel titled by patient", scenarioPatientTitle],
  ["fuoco: scrivendo nel gestionale il pannello non lo riprende", scenarioFuocoPagina],
  ["stop button", scenarioStopButton],
  ["stato esami: riga, letto, Aperti, identificativi, allergie, già fatto", scenarioStatoEsami],
  ["stato esami: gli ordini partiti da qui", scenarioStatoOrdiniNostri],
  ["pazienti: un pezzetto per tipo in colonne fisse, nel letto nome ed età", scenarioListaLetti],
  ["vitali: il cuore dai parametri della pagina, soglie NEWS2, niente lampeggio", scenarioVitali],
];

// `node test/run.mjs riflesso` gira solo gli scenari che contengono la parola:
// una suite intera per rivedere un dettaglio sono cinque minuti buttati
const solo = (process.argv[2] || "").toLowerCase();
for (const [name, fn] of scenarios.filter(([n]) => !solo || n.toLowerCase().includes(solo))) {
  const t0 = Date.now();
  try {
    await fn(browser);
    console.log(`● ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (e) {
    failures++;
    console.log(`✗ ${name} — ${e.message}`);
    results.push(`  ✗ [${name}] scenario error: ${e.message}`);
  }
}
await browser.close();

console.log("\n" + results.join("\n"));
console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL CHECKS PASSED");
process.exit(failures ? 1 : 0);
