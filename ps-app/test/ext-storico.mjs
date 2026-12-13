#!/usr/bin/env node
/*
 * The multi-day table crossing from ONE origin to the other, with the real
 * unpacked extension: read on the portal page (zero requests to anyone),
 * carried by the service worker, shown on the patient's page — and only if
 * the name matches.
 *   node test/ext-storico.mjs
 */
import { chromium } from "playwright";
import { createMock } from "./sa4pso-mock.mjs";
import { paginaStorico } from "./fixtures/storico.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { rmSync, existsSync, statSync } from "node:fs";

// (mai la rete vera: nessun proxy, ogni nome risolto in locale — il gestionale finto passa dalle route di Playwright)
const RETE_CHIUSA = ["--proxy-server=direct://", "--host-resolver-rules=MAP * 127.0.0.1"];
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const EXT = join(root, "extension");
const PROFILE = join("/tmp", "psa-stor-" + process.pid);
const PORTALE = "http://10.11.0.151:9080/clin-port/info-cliniche/dati-clinici";

function chromiumPath() {
  for (const p of ["/opt/pw-browsers/chromium-1194/chrome-linux/chrome", "/opt/pw-browsers/chromium"]) {
    if (existsSync(p) && statSync(p).isFile()) return p;
  }
  return undefined;
}
const $panel = (page, sel) => page.locator(`#psassist-host ${sel}`);
let fail = 0;
const check = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };

// il paziente è ROSSI MARIO, e ha prelievi: è da quelli che il pannello
// impara l'impronta del codice fiscale di questo episodio
const mock = createMock({ withResults: true });
const ctx = await chromium.launchPersistentContext(PROFILE, {
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || chromiumPath(),
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, ...(process.env.PSA_CHROMIUM_ARGS || "").split(/\s+/).filter(Boolean), ...RETE_CHIUSA],
});
// aperto, il pannello è una finestra all'85% che copre la pagina: qui i test
// cliccano anche la pagina, quindi parte come colonna a destra
await ctx.addInitScript(() => {
  try { if (!localStorage.getItem("psassist:win.v1")) localStorage.setItem("psassist:win.v1", JSON.stringify({ x: 0.6, y: 0.01, w: 0.39, h: 0.97 })); } catch { /* niente */ }
});
// e parte aperto, come se ci avesse portato il pannello (dal gestionale partirebbe dalla pill)
await ctx.addInitScript(() => {
  try { sessionStorage.setItem("psassist:navPannello.v1", JSON.stringify(Date.now())); } catch { /* niente */ }
});
await ctx.route("https://smarthealth.multimedica.it/**", async (r) => {
  const req = r.request();
  let out = mock.handle({ method: req.method(), url: req.url(), bodyBuffer: req.postDataBuffer() });
  let h = 0;
  while (out.status === 302 && h++ < 5) out = mock.handle({ method: "GET", url: new URL(out.headers.location, req.url()).href });
  await r.fulfill({ status: out.status, headers: out.headers, body: out.body });
});
// the portal page, served locally: the panel must never ask it for anything
let chiamatePortale = 0;
let paginaCorrente = paginaStorico({ paziente: { idMPI: "900000001", cognome: "ROSSI", nome: "MARIO" } });
await ctx.route("http://10.11.0.151:9080/**", async (r) => {
  chiamatePortale++;
  await r.fulfill({ status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: paginaCorrente });
});

console.log("\nstorico: dal portale al paziente");
const portale = await ctx.newPage();
await portale.goto(PORTALE);
await portale.waitForSelector("#psassist-host", { state: "attached", timeout: 15000 });
await portale.waitForFunction(
  () => /prelievi/.test(document.getElementById("psassist-host")?.shadowRoot?.textContent || ""),
  { timeout: 10000 },
).catch(() => {});
const barra = await portale.evaluate(() => document.getElementById("psassist-host").shadowRoot.querySelector(".bar").textContent.replace(/\s+/g, " ").trim());
check(/10 esami · 3 prelievi/.test(barra), `la striscia dice cosa ha letto (got: ${barra.slice(0, 80)})`);
check(chiamatePortale === 1, `una sola richiesta al portale: quella che ha fatto il medico aprendo la pagina (got ${chiamatePortale})`);

const paziente = await ctx.newPage();
await paziente.goto(mock.patientUrl);
await paziente.waitForSelector("#psassist-host", { state: "attached", timeout: 15000 });
await paziente.locator('#psassist-host [data-seg="esiti"]').click();
await paziente.waitForTimeout(600);
// Senza aver letto un prelievo il pannello non conosce il codice fiscale del
// paziente, quindi non può dire che quella tabella è sua: lo dice invece di
// far sparire un bottone. I valori si leggono quando li si chiede.
// (3.98.7) Aprendo il paziente le finestre Risultati si leggono per prime (una GET ciascuna): col codice fiscale
// che portano lo storico si attribuisce subito. Se non sono ancora arrivate, lo dice.
const finestreLette = mock.state.requests.filter((q) => /RcsAccessiRisultatiElenco/.test(q.url)).length;
check(/serve il codice fiscale/.test(await $panel(paziente, ".bd").innerText()) || finestreLette > 0,
  `prima dei valori dice perché non può attribuirsi lo storico — o le finestre Risultati sono già lette all'apertura (${finestreLette})`);
await $panel(paziente, "#risall").click();
await paziente.waitForSelector("#psassist-host .sttab", { timeout: 20000 });
await paziente.waitForTimeout(1200);   // la scheda clinica si completa coi prelievi letti
// non c'è più una schermata a parte: la tabella del portale È la tabella
// degli Esiti, e ci si arriva senza aprire niente
check((await paziente.locator("#psassist-host .sec .sttab").count()) === 1,
  "caricati i valori, la tabella è lì negli Esiti");
const tab = await paziente.evaluate(() => {
  const r = document.getElementById("psassist-host").shadowRoot;
  return {
    righe: r.querySelectorAll(".sttab tbody tr:not(.stsez)").length,
    // (le colonne dei prelievi: la riga d'intestazione — nella Compatta quella della prima sezione, che ha le stesse colonne di tutte)
    colonne: (r.querySelector(".sttab thead tr")?.cells.length || 1) - 1,
    rosse: r.querySelectorAll(".sttab td.fuori").length,
    // (le sezioni: la riga di sezione della Classica, o il titolo di ogni blocco della Compatta)
    sezioni: [...r.querySelectorAll(".sttab tr.stsez th.stn, .sttab.ctv th.cts")].map((c) => c.textContent.trim()),
    // l'emoglobina si cerca per nome: con le sezioni la sua riga non è più
    // la prima, ed è giusto così
    hb: [...r.querySelectorAll(".sttab tbody tr:not(.stsez)")]
      .filter((tr) => tr.cells[0].firstChild.textContent.trim() === "Hb")
      .map((tr) => [...tr.cells].slice(1).map((c) => c.textContent.trim()).join("|")),
    // la provenienza: il segno sulla cella e la riga che lo spiega
    segni: r.querySelectorAll(".sttab .prov").length,
    // la spiegazione: nella Classica la riga sotto la tabella («* con …»); nella Compatta sul valore
    // segnato, il suo fumetto (data-spiega) — ogni valore col segno dice con che cosa è stato fatto
    legenda: r.querySelector(".sttab.ctv")
      ? [...r.querySelectorAll(".sttab td:has(.prov)")].map((td) => [td.querySelector(".prov").textContent.trim(), td.getAttribute("data-spiega") || ""])
        .every(([s, t]) => t.includes(`${s} fatto con `)) && r.querySelectorAll(".sttab td:has(.prov)").length ? ["sul valore: " + (r.querySelector(".sttab td:has(.prov)").getAttribute("data-spiega") || "").split("\n").find((x) => /fatto con/.test(x))] : []
      : [...r.querySelectorAll(".hint")].map((h) => h.textContent.replace(/\s+/g, " ").trim())
        .filter((t) => /^\* con /.test(t)),
  };
});
// dieci analiti dal portale + quelli letti dalla finestra Risultati del
// gestionale, tutti nella stessa scheda, prelievo più recente per primo
check(tab.righe >= 10 && tab.colonne >= 4,
  `la scheda unisce le due finestre (got ${tab.righe} analiti × ${tab.colonne} prelievi)`);
check(tab.rosse >= 6, `i fuori range restano marcati (got ${tab.rosse})`);
check(tab.hb.length === 1 && /^10\.4↓\|11\.8↓\|13\.2\|/.test(tab.hb[0]),
  `il prelievo più recente per primo, e l'emoglobina è UNA riga sola (got ${tab.hb.join(" / ") || "nessuna"})`);
// (3.98.7) La provenienza si confronta solo dentro la STESSA fonte: il portale scrive «EMOCROMO», la finestra
// Risultati «EMOCROMOCITOMETRICO URGENTE (POCT1502)» — due nomi dello stesso esame, non due macchine. Prima
// ogni valore del portale prendeva un «*» appena si leggeva una finestra (lo stile cambiava con la fonte).
// Qui il portale ha un esame solo per riga e le finestre pure: nessun segno. (POC contro laboratorio dentro
// la stessa fonte resta segnato: test/storico.mjs, «provenienza».)
// (fra le due finestre del mock sì: una richiesta col solo emocromo, una con PT ed emocromo — e la riga che non si
// attribuisce a un esame porta il pacchetto intero: due esami diversi DENTRO la stessa fonte, il segno resta)
const segniTesti = await paziente.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".sttab td:has(.prov)")]
  .map((td) => (td.getAttribute("data-spiega") || td.querySelector(".prov").getAttribute("title") || "").split("\n").find((x) => /fatto con/.test(x)) || ""));
check(segniTesti.every((t) => /fatto con [^—]*EMOCROMOCITOMETRICO[^—]*— gli altri con [^—]*EMOCROMOCITOMETRICO/.test(t)),
  `nessun segno di provenienza che nasca dai nomi che le due fonti danno allo stesso esame: solo fra le finestre del gestionale (${segniTesti.join(" | ") || "nessuno"})`);
check(tab.sezioni.includes("Emocromo") && tab.sezioni.includes("Organi"),
  `gli esami sono divisi in sezioni (got ${tab.sezioni.join(", ")})`);
// e un valore che il laboratorio non ha finito è marcato parziale
const parz = await paziente.evaluate(() => {
  const r = document.getElementById("psassist-host").shadowRoot;
  const celle = [...r.querySelectorAll(".sttab td.parz")];
  // spiegato: nella Classica la riga «corsivo: parziale» sotto la tabella; nella Compatta il fumetto di OGNI valore parziale
  return { celle: celle.length,
           nota: r.querySelector(".sttab.ctv") ? celle.every((td) => /parziale: il laboratorio non ha ancora finito/.test(td.getAttribute("data-spiega") || ""))
             : /corsivo: parziale/.test(r.textContent) };
});
check(parz.celle >= 1 && parz.nota, `i valori parziali sono marcati e spiegati (got ${parz.celle} celle)`);
check(chiamatePortale === 1, "e nessuna richiesta in più al portale per mostrarla");

// filtro
await paziente.locator("#psassist-host #storfiltro").click();
await paziente.waitForTimeout(200);
const soloAlterati = await paziente.evaluate(() => document.getElementById("psassist-host").shadowRoot.querySelectorAll(".sttab tbody tr:not(.stsez)").length);
check(soloAlterati === 5, `«solo alterati» tiene solo le righe con un valore fuori range (got ${soloAlterati})`);

// ---- la tabella disegnata DOPO il caricamento ---------------------------
// Il portale è una single-page application: ci si arriva cambiando rotta
// dentro l'app, e la tabella compare quando l'app la disegna. Guardare una
// volta sola al caricamento vorrebbe dire non leggere mai niente.
const tabella = paginaStorico({ paziente: { idMPI: "900000001", cognome: "ROSSI", nome: "MARIO" } });
const testa = tabella.slice(0, tabella.indexOf("<body>") + 6);
const corpo = tabella.slice(tabella.indexOf("<body>") + 6);
paginaCorrente = `${testa}<div id="app"></div><script>
  setTimeout(() => { document.getElementById("app").innerHTML = ${JSON.stringify(corpo)}; }, 700);
</script></body></html>`;
await portale.goto(PORTALE + "?tardi=1");
await portale.waitForTimeout(2500);
const tardi = await portale.evaluate(() =>
  document.getElementById("psassist-host")?.shadowRoot?.querySelector(".bar")?.textContent?.replace(/\s+/g, " ").trim() || "");
check(/10 esami · 3 prelievi/.test(tardi),
  `legge la tabella anche se l'app la disegna dopo (got: ${tardi.slice(0, 60) || "NESSUNA STRISCIA"})`);

// ---- un'ALTRA pagina del portale non è una pagina di SA4PSO -------------
// La pagina di login del portale ha un campo password: scambiarla per quella
// di SA4PSO farebbe cancellare i referti salvati del turno e questo storico.
paginaCorrente = `<!doctype html><html><head><title>Portale clinico</title></head><body>
  <form><input type="text" name="user"><input type="password" name="pwd"><button>Entra</button></form>
</body></html>`;
await portale.goto(PORTALE + "?login=1");
await portale.waitForTimeout(1200);
check((await portale.locator("#psassist-host").count()) === 0,
  "su una pagina del portale senza tabella il pannello non compare proprio");
await paziente.reload();
await paziente.waitForSelector("#psassist-host", { state: "attached", timeout: 15000 });
await paziente.locator('#psassist-host [data-seg="esiti"]').click();
await paziente.waitForSelector("#psassist-host .sttab", { timeout: 15000 }).catch(() => {});
check((await paziente.locator("#psassist-host .sttab").count()) === 1,
  "e lo storico letto prima è ancora lì: quella pagina non ha cancellato niente");

// ---- una scheda per paziente, e mai i valori di un altro ----------------
// Un omonimo con un codice fiscale diverso è un'altra persona: la sua tabella
// diventa una scheda a parte e i suoi valori non devono comparire qui.
const ALTRI = [["EMOCROMO", "Emoglobina", "1201", "HB", ["1.1", "1.2", "1.3"], [0, 0, 0]]];
paginaCorrente = paginaStorico({ paziente: { idMPI: "900000003", cognome: "ROSSI", nome: "MARIO", cf: "SMPRSS80A01F205Z" }, esami: ALTRI });
await portale.goto(PORTALE);
await portale.waitForFunction(
  () => /prelievi/.test(document.getElementById("psassist-host")?.shadowRoot?.textContent || ""),
  { timeout: 10000 },
).catch(() => {});
await paziente.reload();
await paziente.waitForSelector("#psassist-host", { state: "attached", timeout: 15000 });
await paziente.locator('#psassist-host [data-seg="esiti"]').click();
await paziente.waitForSelector("#psassist-host .sttab", { timeout: 15000 });
const suoi = await paziente.evaluate(() => {
  const r = document.getElementById("psassist-host").shadowRoot;
  return { testo: r.querySelector(".sttab").textContent.replace(/\s+/g, " "),
           hint: [...r.querySelectorAll(".sec .hint")].map((h) => h.textContent.replace(/\s+/g, " ").trim())
             .find((t) => /Storico del portale di/.test(t)) || "" };
});
check(!/1\.1|1\.2|1\.3/.test(suoi.testo),
  `i valori dell'omonimo col codice fiscale diverso non compaiono (got: ${suoi.testo.slice(0, 60)})`);
check(/10\.4/.test(suoi.testo), "e ci sono ancora i suoi");
check(/codice fiscale/.test(suoi.hint), `la scheda mostrata è scelta sul codice fiscale (got: ${suoi.hint.slice(0, 90) || "nessuna riga"})`);

// e la striscia sul portale dice quante schede ci sono in memoria
const contate = await portale.evaluate(() =>
  document.getElementById("psassist-host")?.shadowRoot?.querySelector(".bar")?.textContent?.replace(/\s+/g, " ") || "");
check(/2 pazienti in memoria/.test(contate), `una scheda per paziente, non una sola (got: ${contate.slice(0, 90)})`);

// ---- un paziente di cui non abbiamo niente: lo dice, senza mostrare nulla
// (la pagina cambia paziente: il pannello legge il nome dal titolo)
await paziente.evaluate(() => { document.title = "VERDI GIULIA"; });
await paziente.locator('#psassist-host [data-seg="richieste"]').click();
await paziente.waitForTimeout(200);
await paziente.locator('#psassist-host [data-seg="esiti"]').click();
await paziente.waitForTimeout(1200);
// In tabella restano SOLO i prelievi letti su questa pagina, che sono di
// questo episodio: la scheda in archivio, che è di un altro, non entra.
const senza = await paziente.evaluate(() => {
  const r = document.getElementById("psassist-host").shadowRoot;
  return { colonne: (r.querySelector(".sttab thead tr")?.cells.length || 1) - 1,
           testo: r.querySelector(".sttab")?.textContent?.replace(/\s+/g, " ") || "",
           avviso: (/Storico del portale di [^.]{0,80}/.exec(r.textContent.replace(/\s+/g, " ")) || [""])[0] };
});
check(!/10\.4|11\.8|13\.2/.test(senza.testo) && senza.colonne <= 2,
  `di un paziente senza scheda non si mostrano i valori di un altro (got ${senza.colonne} colonne: ${senza.testo.slice(0, 60)})`);
check(/non di questo paziente/.test(senza.avviso) && /ROSSI MARIO/.test(senza.avviso),
  `e il pannello dice di chi è lo storico appena letto (got: ${senza.avviso})`);

// …ma solo appena letto: le schede degli altri pazienti in memoria sono la
// norma, e dirlo su ogni paziente nuovo suonava come uno scambio di pazienti
{
  const sw = ctx.serviceWorkers()[0];
  await sw.evaluate(() => chrome.storage.local.get("storicoArch").then((o) => {
    const a = o.storicoArch || {};
    for (const r of Object.values(a)) r.letto = Date.now() - 30 * 60e3;
    return chrome.storage.local.set({ storicoArch: a });
  }));
  await paziente.locator('#psassist-host [data-seg="richieste"]').click();
  await paziente.waitForTimeout(200);
  await paziente.locator('#psassist-host [data-seg="esiti"]').click();
  await paziente.waitForTimeout(1200);
  const zitto = await paziente.evaluate(() => document.getElementById("psassist-host").shadowRoot.textContent.replace(/\s+/g, " "));
  check(!/non di questo paziente/.test(zitto), "uno storico di un altro letto mezz'ora fa non si nomina più: niente avviso");
}

// ---- i moduli di consenso vengono dall'estensione, non dalla rete -------
const primaRete = mock.state.requests.length;
// (i Consensi stanno nelle Dimissioni: una scheda in meno)
await paziente.locator('#psassist-host [data-seg="dimissioni"]').click();
await paziente.waitForSelector("#psassist-host .consensi [data-cons]", { timeout: 8000 });
check((await paziente.locator("#psassist-host .consensi [data-cons]").count()) === 6 && (await paziente.locator('#psassist-host [data-seg="consensi"]').count()) === 0,
  "nelle Dimissioni, sotto i fogli, sei moduli di consenso (niente scheda Consensi a parte)");
check((await paziente.locator('#psassist-host .consensi [data-cons^="ritiro"]').count()) === 0
  && /9 pagine/.test(await paziente.locator('#psassist-host [data-cons="emotrasfusione"]').innerText()),
  "le deleghe per il ritiro non stanno fra i consensi, e un modulo lungo dice quanta carta esce");
// …stanno anche loro nella schermata Dimissioni, dove si danno a chi va a casa
// (sotto i consensi, nel loro riquadro «Moduli per il ritiro»: sempre aperti, senza un tocco)
await paziente.waitForSelector('#psassist-host #ritiro [data-cons^="ritiro"]', { timeout: 8000 });
check((await paziente.locator("#psassist-host #ritiro summary").count()) === 0 && (await paziente.locator('#psassist-host #ritiro [data-cons^="ritiro"]').count()) === 3,
  "i tre moduli per il ritiro sono nella schermata Dimissioni, sempre aperti, nel loro riquadro");
await paziente.locator('#psassist-host [data-cons="antitetano"]').click();
await paziente.waitForSelector("#psassist-print iframe", { timeout: 15000 });
// arrivato il PDF, la scheda lo mostra in anteprima (e il dialogo di stampa parte da lì)
const pdf = await paziente.evaluate(() => {
  const w = document.getElementById("psassist-print");
  const f = w.shadowRoot.querySelector(".pw:not([hidden]) .pwbody iframe");
  return { src: f?.getAttribute("src") || "", alta: f ? Math.round(f.getBoundingClientRect().height) : 0,
           testa: w.dataset.doc || "" };
});
check(pdf.src.startsWith("blob:"), `il PDF si apre da locale (got ${pdf.src.slice(0, 24)}…)`);
check(pdf.alta >= 200, `e si vede in anteprima (got ${pdf.alta} px)`);
check(/Antitetano/.test(pdf.testa), `con il titolo corto giusto (got: ${pdf.testa.slice(0, 60)})`);
check(mock.state.requests.length === primaRete, "e senza una singola richiesta al gestionale");

// ---- l'indirizzo del portale lo aggiunge il medico ----------------------
// Stava scritto dentro il manifest: un IP e una porta. Se l'ospedale li
// cambia il pannello non compare di là, e da qui non si capisce perché.
await paziente.keyboard.press("Escape");   // la stampa del consenso è ancora aperta sopra
await paziente.waitForTimeout(300);
await paziente.locator('#psassist-host [data-seg="esiti"]').click();
await paziente.waitForTimeout(400);
// un'impostazione rara: sta nel menu ⋯, non negli Esiti di tutti i giorni
check((await paziente.locator("#psassist-host #stampanti").count()) === 0, "negli Esiti nessuna riga sull'indirizzo del portale");
await paziente.locator("#psassist-host #menubtn").click();
check((await paziente.locator("#psassist-host .menu #stampanti").count()) === 1,
  "le impostazioni (e con loro l'indirizzo del portale) stanno nel menu ⋯: una voce sola");
// Il permesso NON si può chiedere da qui: chrome.permissions.request vuole un
// gesto dell'utente, e un gesto non sopravvive al salto verso il service
// worker. Il pulsante apre la pagina delle impostazioni, dove il gesto è vero.
const apre = paziente.context().waitForEvent("page", { timeout: 8000 }).catch(() => null);
await paziente.locator("#psassist-host #stampanti").click();
const impostazioni = await apre;
check(!!impostazioni && /portale\.html$/.test(impostazioni.url()),
  `il pulsante apre la pagina delle impostazioni (got ${impostazioni ? impostazioni.url().slice(-30) : "niente"})`);
if (impostazioni) {
  await impostazioni.waitForSelector("#u", { timeout: 8000 });
  await impostazioni.fill("#u", "non-un-indirizzo");
  await impostazioni.click("#ok");
  await impostazioni.waitForTimeout(300);
  const detto = await impostazioni.locator("#m").innerText().catch(() => "");
  check(/non è un indirizzo/i.test(detto), `un indirizzo storto viene rifiutato con un motivo (got ${detto.slice(0, 50)})`);
  await impostazioni.close();
}

// ---- il portale aperto DAL link del paziente ---------------------------
// Quel clic dice per chi lo stai aprendo: è l'identità più solida che ci sia.
// Per un po' il programma ha avuto ricevitore, memoria, lettore e priorità —
// e non il mittente. Nessun test arrivava di qua passando per il link, quindi
// nessuno se ne accorgeva. Questo ci passa.
// una pagina pulita: quella di prima ha ancora addosso il sovrapposto di stampa
// (il pannello di questo episodio conosce già il codice fiscale del paziente — l'ha segnato leggendo i
// prelievi in un'altra scheda, cfNoto —: il clic dal paziente vale solo se il portale mostra lui)
const p2 = await ctx.newPage();
const dalLink = async () => {
  await p2.goto(mock.patientUrl);
  await p2.waitForSelector("#psassist-host", { state: "attached", timeout: 15000 });
  await p2.locator('a[href*="MODALITA=CLINICA"]').first().click({ noWaitAfter: true });
  await p2.waitForTimeout(500);
  const port2 = await ctx.newPage();
  await port2.goto(PORTALE);
  await port2.waitForSelector("#psassist-host", { state: "attached", timeout: 15000 });
  await port2.waitForFunction(
    () => /prelievi/.test(document.getElementById("psassist-host")?.shadowRoot?.textContent || ""),
    { timeout: 10000 },
  ).catch(() => {});
  await port2.close();
  await p2.reload();
  await p2.waitForSelector("#psassist-host", { state: "attached", timeout: 15000 });
  await p2.locator('#psassist-host [data-seg="esiti"]').click();
  await p2.waitForTimeout(1200);
  return { via: await p2.locator("#psassist-host .bd").innerText().catch(() => ""),
    tabella: await p2.evaluate(() => document.getElementById("psassist-host").shadowRoot.querySelector(".sttab")?.textContent?.replace(/\s+/g, " ") || "") };
};
// (per capire, se non torna: le schede in memoria, quali hanno l'episodio e quale il codice fiscale — mai i nomi)
const schedeInMemoria = () => ctx.serviceWorkers()[0].evaluate(() => chrome.storage.local.get("storicoArch").then((o) => Object.values(o.storicoArch || {}).map((r) => ({ ep: r.ep || "", cf: !!r.cf, referti: (r.referti || []).length, righe: (r.righe || []).length })))).catch(() => []);
// Il portale aperto dal link di ROSSI, ma sul portale è ancora aperto l'omonimo di prima (stesso nome, un
// altro codice fiscale): il clic gli dà l'episodio, ma il codice fiscale lo contraddice — non vale. La
// scheda è quella del suo codice fiscale, e i valori dell'omonimo non compaiono.
const omonimo = await dalLink();
check(/identità confermata dal codice fiscale/.test(omonimo.via) && !/paziente da cui l'hai aperta/.test(omonimo.via) && /10\.4/.test(omonimo.tabella) && !/1\.1|1\.2|1\.3/.test(omonimo.tabella),
  `aperto dal paziente, ma il portale mostra un omonimo col codice fiscale diverso: il clic non basta, conta il codice fiscale (got ${(/identità confermata dal ([^.]*)/.exec(omonimo.via) || [])[1] || "niente"} · ${omonimo.tabella.slice(0, 50)} · schede ${JSON.stringify(await schedeInMemoria())})`);
// …e il portale che mostra lui: l'identità è il clic
paginaCorrente = paginaStorico({ paziente: { idMPI: "900000001", cognome: "ROSSI", nome: "MARIO" } });
const { via } = await dalLink();
check(/paziente da cui l'hai aperta/.test(via),
  `l'identità è il paziente da cui hai aperto il portale (got ${(/identità confermata dal ([^.]*)/.exec(via) || [])[1] || "niente"} · schede ${JSON.stringify(await schedeInMemoria())})`);

// ---- «⭳ Carica i valori» apre da solo lo storico, in sottofondo ----------
// Lo stesso link che il medico clicca, aperto in una scheda che non ruba la
// vista, letto come sempre e richiuso. Il link del gestionale reindirizza al
// portale: qui lo fa una pagina con meta refresh (Playwright non segue un 302
// finto verso un'altra origine).
await ctx.route((u) => u.pathname.endsWith("/Sa4ViewerExtRedirect.do") && u.searchParams.get("MODALITA") === "CLINICA",
  (r) => r.fulfill({ status: 200, headers: { "content-type": "text/html" }, body: `<meta http-equiv="refresh" content="0;url=${PORTALE}?sotto=1">` }));
paginaCorrente = paginaStorico({ paziente: { idMPI: "900000004", cognome: "ROSSI", nome: "MARIO" } });
const primaP = chiamatePortale;
const p3 = await ctx.newPage();
await p3.goto(mock.patientUrl);
await p3.waitForSelector("#psassist-host", { state: "attached", timeout: 15000 });
await p3.locator('#psassist-host [data-seg="esiti"]').click();
await p3.waitForSelector("#psassist-host #risall", { timeout: 10000 });
const risPrima = mock.state.requests.filter((q) => /RcsAccessiRisultatiElenco/.test(q.url)).length;
const nasce = ctx.waitForEvent("page", { timeout: 15000 });
await p3.locator("#psassist-host #risall").click();
const sotto = await nasce.catch(() => null);
check(!!sotto, "il bottone apre una scheda per lo storico del portale");
if (sotto) {
  const sw = ctx.serviceWorkers()[0];
  const attiva = sw ? await sw.evaluate(() => chrome.tabs.query({ active: true, currentWindow: true }).then((t) => (t[0] && t[0].url) || "")) : "";
  check(!/sotto=1/.test(attiva), "in sottofondo: la scheda davanti resta quella del paziente");
  await sotto.waitForEvent("close", { timeout: 40000 }).catch(() => {});
  check(sotto.isClosed(), "letta la tabella, la scheda si chiude da sola");
}
await p3.waitForFunction(
  () => /letto in sottofondo|paziente da cui l'hai aperta/.test(document.getElementById("psassist-host")?.shadowRoot?.textContent || ""),
  { timeout: 15000 },
).catch(() => {});
const dopo = await p3.locator("#psassist-host .bd").innerText().catch(() => "");
check(/storico del portale|paziente da cui l'hai aperta/i.test(dopo) && (await p3.locator("#psassist-host .sttab").count()) === 1,
  "e lo storico è nella tabella degli Esiti, attribuito al paziente da cui è partito");
check(chiamatePortale - primaP === 1, `una sola pagina del portale aperta per leggerlo (got ${chiamatePortale - primaP})`);
const risDopo = mock.state.requests.filter((q) => /RcsAccessiRisultatiElenco/.test(q.url)).length;
// (3.98.7) le finestre Risultati si leggono anche col portale: sono loro la fonte dei prelievi di questo episodio —
// una GET per finestra ancora parziale (qui le due del mock), mai di più
check(risDopo - risPrima === 2, `col portale si leggono anche le finestre Risultati ancora parziali, una volta ciascuna (got ${risDopo - risPrima} letture)`);
check(!portale.isClosed(), "la scheda del portale che il medico aveva aperto non si tocca");

// ---- il portale disegna solo le colonne IN VISTA (4): la scheda di
// sottofondo scorre la tabella e le legge tutte, non solo le prime quattro
const DATE8 = ["01/09/2026 08:00", "01/09/2026 12:00", "01/09/2026 16:00", "01/09/2026 20:00",
  "02/09/2026 08:00", "02/09/2026 12:00", "02/09/2026 16:00", "02/09/2026 20:00"];
const esami8 = [["EMOCROMO", "Emoglobina", "1201", "HB", ["13.1", "13.0", "12.9", "12.8", "12.7", "12.6", "12.5", "12.4"], [0, 0, 0, 0, 0, 0, 0, 0]]];
const virtuale = `<script>(() => {
  const sc = document.querySelector(".clinical-data-table__freeze-container-right");
  const t = sc.querySelector("table");
  const righe = [...t.rows].map((r) => [...r.cells].map((c) => c.outerHTML));
  const classi = [...t.rows].map((r) => r.className);
  const W = 100, VIS = 4, N = righe[0].length;
  sc.style.cssText = "width:" + (W * VIS) + "px;overflow-x:auto;position:relative;height:200px";
  const spazio = document.createElement("div"); spazio.style.cssText = "height:1px;width:" + (W * N) + "px";
  const disegna = () => {
    const da = Math.min(N - VIS, Math.max(0, Math.floor(sc.scrollLeft / W)));
    t.innerHTML = righe.map((cs, i) => '<tr class="' + classi[i] + '">' + cs.slice(da, da + VIS).join("") + "</tr>").join("");
    t.style.cssText = "position:absolute;top:0;left:" + (da * W) + "px;width:" + (W * VIS) + "px";
  };
  sc.appendChild(spazio); sc.addEventListener("scroll", disegna); disegna();
})();</script>`;
paginaCorrente = paginaStorico({ paziente: { idMPI: "900000005", cognome: "ROSSI", nome: "MARIO" }, date: DATE8, esami: esami8 })
  .replace("</body>", virtuale + "</body>");
const p4 = await ctx.newPage();
await p4.goto(mock.patientUrl);
await p4.waitForSelector("#psassist-host", { state: "attached", timeout: 15000 });
await p4.locator('#psassist-host [data-seg="esiti"]').click();
await p4.waitForSelector("#psassist-host #risall", { timeout: 10000 });
const nasce4 = ctx.waitForEvent("page", { timeout: 15000 });
await p4.locator("#psassist-host #risall").click();
const sotto4 = await nasce4.catch(() => null);
if (sotto4) await sotto4.waitForEvent("close", { timeout: 60000 }).catch(() => {});
// si aspetta che le colonne arrivino (il pannello le prende appena la scheda ha finito)
await p4.waitForFunction(() => [...(document.getElementById("psassist-host")?.shadowRoot?.querySelectorAll(".sttab thead th") || [])]
  .filter((t) => /0[12]\/09\/2026 (08|12|16|20):00/.test(t.getAttribute("title") || "")).length >= 8, { timeout: 20000 }).catch(() => {});
const colonne8 = await p4.evaluate(() => {
  const r = document.getElementById("psassist-host").shadowRoot;
  return [...r.querySelectorAll(".sttab thead th")].slice(1).map((t) => (t.getAttribute("title") || t.innerText).replace(/\s+/g, " ").trim())
    .filter((t) => /0[12]\/09/.test(t)).length;
});
const testate8 = await p4.evaluate(() => [...document.getElementById("psassist-host").shadowRoot.querySelectorAll(".sttab thead th")].slice(1).map((t) => (t.getAttribute("title") || t.innerText).replace(/\s+/g, " ").trim().slice(0, 16)).join(" | "));
const reg8 = await p4.evaluate(() => document.getElementById("psassist-host").shadowRoot.textContent.match(/storico del portale[^\n]{0,120}/g) || []);
check(colonne8 >= 8, `il portale ne disegna 4 alla volta, la scheda di sottofondo li legge tutti (got ${colonne8} prelievi di settembre: ${testate8} · ${reg8.join(" / ")})`);

// ---- lo storico non si aggancia a una scheda dietro che non è uno storico:
// un referto in lettura dalla stessa pagina non è «la lettura già in corso»
{
  const p5 = await ctx.newPage();
  await p5.goto(mock.patientUrl);
  await p5.waitForSelector("#psassist-host", { state: "attached", timeout: 15000 });
  await p5.locator('#psassist-host [data-seg="esiti"]').click();
  await p5.waitForSelector("#psassist-host #risall", { timeout: 10000 });
  const finta = await ctx.newPage();
  await finta.goto("about:blank");
  const sw = ctx.serviceWorkers()[0];
  await sw.evaluate(async () => {
    const tutte = (await chrome.tabs.query({})).sort((a, b) => b.id - a.id);
    const paz = tutte.find((t) => /MVPG=PsoEpisodioClinicoAmbulatorio/.test(t.url || ""));   // la pagina del paziente appena aperta
    // un referto che quella pagina sta leggendo (qui: una scheda vuota), quasi scaduto
    await chrome.storage.session.set({ ["sotto:" + tutte[0].id]: { opener: paz.id, cosa: "referto", id: "zz", ep: "x", ts: Date.now() - 28e3, esito: "attesa" } });
  });
  const t5 = Date.now();
  const nasce5 = ctx.waitForEvent("page", { timeout: 20000 });
  await p5.locator("#psassist-host #risall").click();
  const sotto5 = await nasce5.catch(() => null);
  check(!!sotto5, "con un referto in lettura dalla stessa pagina, lo storico apre la SUA scheda (non si aggancia a quella del referto)");
  let esito5 = "";
  for (const fine = Date.now() + 60000; Date.now() < fine && esito5 !== "letto"; await p5.waitForTimeout(500)) {
    esito5 = await sw.evaluate((t5) => chrome.storage.session.get(null).then((s) => Object.values(s).filter((v) => v && v.cosa === "storico" && v.ts >= t5).map((v) => v.esito).join(",")), t5);
  }
  check(esito5 === "letto", `e lo legge (got ${esito5 || "niente"})`);
  if (!finta.isClosed()) await finta.close();
  await p5.close();
}

// ---- una tabella che arriva a pezzi: la scheda si chiude al più dopo un minuto di lettura
{
  const sw = ctx.serviceWorkers()[0];
  const esito = await sw.evaluate(async () => {
    const k = "sotto:987654";
    await chrome.storage.session.set({ [k]: { opener: 1, cosa: "storico", ep: "x", ts: Date.now() - 70e3, esito: "lettura", ultima: Date.now(), letta: Date.now() - 61e3, suo: true } });
    await sottoControlla();
    const s = (await chrome.storage.session.get(k))[k];
    await chrome.storage.session.remove(k);
    return s && s.esito;
  });
  check(esito === "letto", `in lettura da più di un minuto (e ancora a pezzi): finita, quello che è arrivato è arrivato (got ${esito})`);
}

await ctx.close();
rmSync(PROFILE, { recursive: true, force: true });
console.log(fail ? `\nSTORICO-ESTENSIONE: ${fail} CHECK FALLITI\n` : "\nSTORICO-ESTENSIONE: TUTTO OK\n");
process.exit(fail ? 1 : 0);
