#!/usr/bin/env node
/*
 * L'icona che copia il codice fiscale, sulla pagina di DIMISSIONE (3.98): la sua testata è il riquadro del
 * paziente, lo stesso blocco della pagina del paziente, e lì il pannello mette la stessa icona (iconaCf).
 * Sulla pagina d'esempio esempi-gestionale/dimissione.html (dati inventati), col sorgente VERO cucito come lo
 * cuce la build (src/core/, in memoria: extension/content.js non si tocca) e un chrome.runtime finto.
 * Quest'unica prova di test/nodo/ apre un Chromium semplice (nessuna estensione, nessuna rete: ogni richiesta
 * fuori dalla pagina d'esempio è rifiutata). Si controlla: una sola icona (anche dopo un secondo avvio e un
 * ricarico), accanto al codice fiscale, fuori dal <form> e non un bottone che lo possa inviare; copia
 * esattamente il codice fiscale, senza invii né richieste; in stampa non c'è; il registratore la salta.
 *   FOTO_CF=<cartella> → la fotografia della testata con l'icona. (npm run test:nodo)
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { leggiCore } from "../../tools/frammenti.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CF = "SMPRSS80A01F205X";   // quello inventato dell'esempio (tools/verifica-esempi.mjs)
const ESEMPIO = readFileSync(join(root, "esempi-gestionale/dimissione.html"));
const NOI = (/const NOI = "([^"]+)"/.exec(readFileSync(join(root, "extension/registra-pagina.js"), "utf8")) || [])[1] || "";
const nostroSrc = (/const nostro = \(n\) => ([^\n]+)/.exec(readFileSync(join(root, "extension/registra-pagina.js"), "utf8")) || [])[1] || "";

// il sorgente cucito come lo cuce tools/build.mjs (i segnaposto restano vuoti: qui non servono)
const tmp = mkdtempSync(join(tmpdir(), "psa-cf-"));
const CORE = join(tmp, "core.js");
writeFileSync(CORE, leggiCore(root));

let chromium;
try { ({ chromium } = await import("playwright")); } catch { chromium = null; }
const browser = chromium && await chromium.launch({ args: ["--proxy-server=direct://", "--host-resolver-rules=MAP * 127.0.0.1"] })
  .catch(() => chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--proxy-server=direct://", "--host-resolver-rules=MAP * 127.0.0.1"] })).catch(() => null);
console.log("\ncf-dimissione · l'icona del codice fiscale sulla pagina di dimissione");
if (!browser) {
  check(false, "Chromium non parte (playwright): la prova non si può fare");
  rmSync(tmp, { recursive: true, force: true });
  process.exit(1);
}
const ORIGINE = "https://smarthealth.multimedica.it";
const URL_DIM = `${ORIGINE}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioConclusioneModificaSiss&EPISODIO_ID=999001`;
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGINE });
await context.addInitScript(() => {
  const vuoto = { addListener() {}, removeListener() {} };
  const area = () => ({ get: async () => ({}), set: async () => {}, remove: async () => {} });
  window.chrome = { runtime: { id: "finta", lastError: null, onMessage: vuoto, getManifest: () => ({ version: "0" }),
    sendMessage(m, cb) { const r = m && m.t === "schedaNostra" ? { ok: true, nostra: false } : { ok: false }; if (typeof cb === "function") setTimeout(() => cb(r), 0); } },
  storage: { local: area(), session: area(), onChanged: vuoto } };
});
const richieste = [];
await context.route("**/*", (route) => {
  const req = route.request(), u = req.url();
  richieste.push(`${req.method()} ${u}`);
  if (u === URL_DIM && req.method() === "GET") return route.fulfill({ status: 200, headers: { "content-type": "text/html; charset=windows-1252" }, body: ESEMPIO });
  if (u.startsWith(ORIGINE + "/")) return route.fulfill({ status: 404, body: "" });
  return route.abort();
});
const page = await context.newPage();
page.on("load", () => page.addScriptTag({ path: CORE }).catch(() => {}));
await page.goto(URL_DIM);
const icone = () => page.evaluate(() => document.querySelectorAll(".psassist-cf").length);
const montata = await page.waitForFunction(() => document.querySelector(".psassist-cf"), null, { timeout: 15000 }).then(() => true).catch(() => false);
check(montata && await icone() === 1, "l'icona c'è, una");
const dove = await page.evaluate((cf) => {
  const b = document.querySelector(".psassist-cf");
  const prima = b.previousSibling;
  return { td: b.closest("td")?.getAttribute("title"), font: b.parentElement.tagName, prima: prima && prima.nodeType === 3 ? prima.nodeValue.trim() : "",
    inForm: !!b.closest("form"), tag: b.tagName, tipo: b.getAttribute("type"), role: b.getAttribute("role"), ds: b.getAttribute("data-psassist"),
    fuoco: document.activeElement === document.body };
}, CF);
check(dove.td === "ARANCIONE" && dove.prima === CF, `accanto al codice fiscale, nel riquadro del paziente (${dove.td} · «${dove.prima}»)`);
check(!dove.inForm && dove.tag === "SPAN" && !dove.tipo && dove.role === "button", "fuori dal <form>, e non è un bottone né un campo che lo possa inviare");
check(dove.fuoco, "montata senza prendere il fuoco");
if (process.env.FOTO_CF) await page.locator('td[title="ARANCIONE"]').first().locator("xpath=ancestor::table[1]").screenshot({ path: join(process.env.FOTO_CF, "cf-dimissione-icona.png") });
// copia: esattamente il codice fiscale; nessun invio, nessuna richiesta
await page.evaluate(() => { window.__inviato = 0; document.getElementById("ConclusioneEpisodio").addEventListener("submit", (e) => { window.__inviato++; e.preventDefault(); }); });
await page.evaluate(() => navigator.clipboard.writeText("niente"));
const primaN = richieste.length;
await page.locator(".psassist-cf").click();
await page.waitForFunction(() => document.querySelector(".psassist-cf").title === "Copiato", null, { timeout: 3000 }).catch(() => {});
const appunti = await page.evaluate(() => navigator.clipboard.readText());
check(appunti === CF, `copia esattamente il codice fiscale («${appunti}»)`);
check(await page.evaluate(() => document.querySelector(".psassist-cf").title) === "Copiato", "e lo dice come sulla pagina del paziente («Copiato», la spunta)");
await page.locator(".psassist-cf").press("Enter");
await page.waitForTimeout(300);
check(await page.evaluate(() => window.__inviato) === 0 && richieste.slice(primaN).every((r) => !/^POST /.test(r)) && page.url() === URL_DIM, "il modulo non parte (clic e Invio), nessuna richiesta");
const valori = await page.evaluate(() => [...document.getElementById("ConclusioneEpisodio").elements].map((e) => e.name).join());
check(valori === "DIAGNOSI,DIAGNOSI_1,DIAGNOSI_1_DESCR,DIAGNOSI_ID_1,DIAGNOSI_2,DIAGNOSI_2_DESCR,DIAGNOSI_ID_2,Button_Update", `il modulo porta solo i suoi campi (${valori})`);
if (process.env.FOTO_CF) {
  await page.locator(".psassist-cf").hover();
  await page.locator('td[title="ARANCIONE"]').first().locator("xpath=ancestor::table[1]").screenshot({ path: join(process.env.FOTO_CF, "cf-dimissione-copiato.png") });
  await page.screenshot({ path: join(process.env.FOTO_CF, "cf-dimissione-pagina.png") });
}
// in stampa non c'è
await page.emulateMedia({ media: "print" });
const stampa = await page.evaluate(() => getComputedStyle(document.querySelector(".psassist-cf")).display);
await page.emulateMedia({ media: "screen" });
const schermo = await page.evaluate(() => getComputedStyle(document.querySelector(".psassist-cf")).display);
check(stampa === "none" && schermo !== "none", `in stampa no (${stampa}), a schermo sì (${schermo})`);
// il registratore la salta (NOI e nostro() di registra-pagina.js), e con lei la sua regola di stampa
const reg = await page.evaluate(([NOI, nostroSrc]) => {
  const nostro = new Function("n", `return ${nostroSrc}`);
  const c = document.documentElement.cloneNode(true);
  c.querySelectorAll(NOI).forEach((n) => n.remove());
  const st = document.getElementById("psassist-cf-stampa");
  return { tolta: !c.querySelector(".psassist-cf") && !c.querySelector("#psassist-cf-stampa"), fiscale: c.textContent.includes("SMPRSS80A01F205X"),
    nostro: !!nostro(document.querySelector(".psassist-cf")) && !!nostro(st), riga: !!document.querySelector(".psassist-cf").closest(NOI) };
}, [NOI, nostroSrc]);
check(reg.tolta && reg.nostro && reg.riga, "il registratore la salta: fuori dall'istantanea (NOI), e i suoi cambi non contano (nostro)");
check(reg.fiscale, "…e il riquadro del gestionale resta com'è (il codice fiscale c'è: lo anonimizza il registratore, come sempre)");
// un secondo avvio sulla stessa pagina (il pannello rifatto) e un ricarico: sempre una
await page.evaluate(() => document.getElementById("psassist-host")?.remove());
await page.addScriptTag({ path: CORE });
await page.waitForFunction(() => document.getElementById("psassist-host"), null, { timeout: 8000 }).catch(() => {});
await page.evaluate(() => window.dispatchEvent(new Event("focus")));
await page.waitForTimeout(500);
check(await icone() === 1 && await page.evaluate(() => document.querySelectorAll("#psassist-cf-stampa").length) === 1, "un secondo avvio e il fuoco: sempre un'icona (e una regola di stampa)");
await page.reload();
await page.waitForFunction(() => document.querySelector(".psassist-cf"), null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(500);
check(await icone() === 1, "dopo un ricarico: una");
check(richieste.every((r) => r.includes(ORIGINE + "/sa4pso/restrict/menuPsoEpisodio.do") || /_stile\.css|icona:/.test(r) || !/^POST /.test(r)), "nessun POST in tutta la prova");

await browser.close();
rmSync(tmp, { recursive: true, force: true });
console.log(`cf-dimissione: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
