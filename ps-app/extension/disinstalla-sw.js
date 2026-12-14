/*
 * PS Assist — «Disinstalla» dal telefono (3.96.9, richiesta del medico), nel service worker (importato da bg.js, dopo
 * registro-sw.js). Sul telefono, ⋯ → Dispositivi: la riga di un PC di quel telefono, o di una postazione infermiere del PC
 * attivo, trascinata a sinistra → «Disinstalla» → una conferma. Il comando arriva nella sessione cifrata di sempre (ponte-sw.js:
 * `disinstalla` per questo PC; `stazioneDisinstalla` per una Stampa Infermeria, che il PC del medico passa nel canale cifrato
 * della stazione: stazione-sw.js). Nessun permesso nuovo, nessun componente nuovo.
 *
 * Qui i passi, in quest'ordine — ognuno anche se quello prima non è andato —, DOPO che la conferma al telefono è partita:
 *   2. fuori dal registro dei PC del ripetitore: la strada di «Non comparire nella lista» (registro.no, l'ultimo annuncio
 *      `via`), e poi più niente (annSpento);
 *   3. le cartelle su disco, con l'aiutante di stampa che c'è già ({t:"togli"}: installa.ps1 -Togli -Zitto, come
 *      disinstalla.cmd). host.ps1 guarda chi chiama: la Stampa Infermeria, e dalla 3.97.0 (aiutante 5) anche la build intera;
 *      un aiutante di prima risponde alla build intera «domanda sconosciuta», e la cartella resta — lo si dice al telefono,
 *      con disinstalla.cmd. Una build intera caricata da uno zip estratto (niente installata.json): quella cartella resta
 *      comunque (passi.installata: false). La conferma sul telefono promette solo questo (disCartelle);
 *   4. tutto quello che l'estensione tiene nel profilo di Chrome: storage.local, storage.session, la cassa e gli altri
 *      IndexedDB (le registrazioni, gli zip salvati), la Cache Storage (lo zip di un aggiornamento); nella build intera
 *      anche le note del pannello nel sito del gestionale (localStorage e sessionStorage «psassist:»), dalle schede del
 *      gestionale aperte adesso — con i permessi che ha già (scripting, gli indirizzi del gestionale). I file nei
 *      Download no: l'estensione non ha il permesso «downloads», e non lo chiede;
 *   5. l'estensione si toglie da Chrome: management.uninstallSelf, senza dialogo (non serve un permesso) — per ultima.
 * `dici(passi, fine)`: com'è andata fin lì, a chi aspetta (il telefono: un evento nella sessione; la stazione: la risposta
 * a `disinstallaEsito`). Prima di togliersi la si dà per ultima, e si aspetta DIS_DETTO perché parta.
 * Un service worker che riparte a metà (DIS_SEGNO in storage.local) cancella di nuovo i dati e si toglie, senza dire niente.
 * La Stampa Infermeria che si toglie da sola (alle 20:30, se non resta installata) resta infermeria-sw.js (infSgombera): qui solo
 * i pezzi in comune.
 * Le funzioni e l'ordine: test/nodo/disinstalla.mjs.
 */
/* global annForse, annSpento: writable, ospite, cassaSvuota, corto */

const DIS_SEGNO = "disinstalla.via";   // storage.local: { ts } la disinstallazione dal telefono è cominciata
const DIS_DETTO = 1500;                // l'ultima parola al telefono (o al PC del medico): il tempo che parta
const DIS_NS = "psassist:";            // le chiavi del pannello nel sito del gestionale (00-intestazione.js, NS)
const disOra = () => Date.now();
const disAttendi = (ms) => new Promise((r) => setTimeout(r, ms));
// al più `ms`; un errore non ferma niente (→ null)
const disEntro = (p, ms) => {
  let t;
  return Promise.race([Promise.resolve().then(() => p).catch(() => null), new Promise((r) => { t = setTimeout(r, ms, null); })]).finally(() => clearTimeout(t));
};
// 2. fuori dal registro dei PC: com'è «Non comparire nella lista» (registro-sw.js). true: la riga è tolta (o non c'era).
async function disRegistro() {
  if (typeof annForse !== "function") return false;
  const r = await disEntro((async () => { await chrome.storage.local.set({ "registro.no": true }); return annForse({ evento: true }); })(), 15e3);
  try { annSpento = true; } catch { /* registro-sw.js non c'è */ }
  return !!r && (r.fatto === true || r.perche === "fuori dalla lista");
}
// 3. le cartelle su disco: l'aiutante di stampa, se c'è e se lo fa. → { disco: "avviata" | "senza" | "no", why? }
async function disDisco() {
  if (typeof ospite !== "function") return { disco: "senza" };
  const r = await disEntro(ospite({ t: "togli" }, 30e3), 35e3);
  if (r && r.ok) return { disco: "avviata" };
  if (r && r.nonInstallata) return { disco: "senza" };
  return { disco: "no", why: corto(String((r && r.why) || "l'aiutante di stampa non ha risposto"), 120) };
}
// (3.97.0) L'estensione gira dalla cartella dell'installazione (%LOCALAPPDATA%\PSAssist\estensione)? Lì c'è installata.json,
// che scrive solo installa.ps1 (un file dell'estensione stessa, niente rete). Se no — la build intera caricata da uno zip
// estratto — quella cartella resta anche dopo «togli»: lo si dice al telefono.
async function disInstallata() {
  try { return (await fetch(chrome.runtime.getURL("installata.json"), { cache: "no-store" })).ok; } catch { return false; }
}
// (3.97.0) Che cosa farebbe qui «Disinstalla» col disco, per la conferma sul telefono (il `dispositivo`, ponte-sw.js), senza
// domande all'aiutante: la versione che ha detto l'ultima volta (bg.js, stampaAiutante). "tutto": l'aiutante toglie
// %LOCALAPPDATA%\PSAssist e l'estensione gira da lì; "aiutante": la toglie, ma Chrome carica l'estensione da un'altra cartella
// (che resta); "no": nessun aiutante noto che lo faccia — le cartelle restano. host.ps1 fa «togli» per la Stampa Infermeria
// dalla versione 4, per la build intera dalla 5 (DIS_AIUTANTE_INTERA).
const DIS_AIUTANTE_INTERA = 5;
async function disCartelle() {
  const v = Number((await disEntro(chrome.storage.local.get("stampaAiutante"), 5e3) || {}).stampaAiutante);
  const sola = typeof self !== "undefined" && self.PSA_SOLA_LETTURA === true;
  if (!(v >= (sola ? 4 : DIS_AIUTANTE_INTERA))) return "no";
  return (await disInstallata()) ? "tutto" : "aiutante";
}
// 4. i dati dell'estensione nel profilo di Chrome. true: tutto cancellato (ogni pezzo che si è lasciato cancellare).
async function disDati() {
  let tutto = true;
  const fai = async (p, ms = 10e3) => { const r = await disEntro(Promise.resolve(p).then(() => true), ms); if (r !== true) tutto = false; };
  await fai(chrome.storage.local.clear());
  await fai(chrome.storage.session.clear());
  if (typeof cassaSvuota === "function") await fai(cassaSvuota());
  await fai((async () => {
    if (typeof indexedDB === "undefined" || !indexedDB || !indexedDB.databases) return;
    for (const d of await indexedDB.databases()) {
      if (d && d.name) await new Promise((ok) => { const r = indexedDB.deleteDatabase(d.name); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
    }
  })());
  await fai((async () => {
    if (typeof caches === "undefined" || !caches || !caches.keys) return;
    for (const k of await caches.keys()) await caches.delete(k);
  })());
  return tutto;
}
// …e le note del pannello nel sito del gestionale: dalle schede aperte adesso (il localStorage è del sito; il
// sessionStorage è di ogni scheda: tutte). La build intera, e (3.99.3) la Stampa Infermeria con la Tabella esami: lei
// scrive solo nel sessionStorage (DIS_NS e DIS_NS_INF), e anche una Cache Storage col nostro nome (nessuna, oggi) se ne va.
// → quante schede pulite, -1 se nessuna si è lasciata.
const DIS_NS_INF = "psassist-inf:";    // (20-magazzino-cancello.js: il magazzino della build Infermeria, in sessionStorage)
async function disPagine() {
  let host = [];
  try { host = (chrome.runtime.getManifest().host_permissions || []).filter((x) => typeof x === "string"); } catch { /* niente */ }
  if (!host.length || !chrome.scripting || !chrome.tabs) return 0;
  const schede = await disEntro(chrome.tabs.query({ url: host }), 5e3) || [];
  let n = 0, provate = 0;
  for (const t of schede) {
    if (!t || !Number.isInteger(t.id)) continue;
    provate++;
    const r = await disEntro(chrome.scripting.executeScript({ target: { tabId: t.id }, args: [DIS_NS, DIS_NS_INF], func: async (ns, nsInf) => {
      for (const m of [localStorage, sessionStorage]) {
        try { for (const k of Object.keys(m)) if (k.startsWith(ns) || k.startsWith(nsInf)) m.removeItem(k); } catch { /* niente */ }
      }
      try { if (self.caches) for (const k of await caches.keys()) if (/^psassist/i.test(k)) await caches.delete(k); } catch { /* niente */ }
      return true;
    } }), 5e3);
    if (r) n++;
  }
  return provate && !n ? -1 : n;
}
// I passi 2–5. `dici(passi, fine)`: com'è andata, a chi aspetta. `collegamenti`: quello che questo PC tiene con altri (le sue
// stazioni, la stazione che fa per un altro PC), scollegato prima di cancellare. `pagine`: la build intera (disPagine).
// `ultima(passi)`: prima di togliersi da Chrome — chi aspetta la risposta l'ha avuta (la stazione: disinstallaEsito).
let disInCorso = null;
function disSgombera(o = {}) { return disInCorso || (disInCorso = disSgomberaOra(o)); }
async function disSgomberaOra({ dici = async () => {}, collegamenti = null, pagine = false, ultima = null } = {}) {
  const passi = { ricevuto: true };
  await disEntro(chrome.storage.local.set({ [DIS_SEGNO]: { ts: disOra() } }), 5e3);
  // (3.97.0) da dove gira, guardato prima che l'aiutante tolga la cartella: per il telefono, che cosa resta sul disco
  passi.installata = await disEntro(disInstallata(), 5e3) === true;
  const detto = async (fine = false) => { await disEntro(dici({ ...passi }, fine), 5e3); };
  // 2.
  passi.registro = await disRegistro();
  if (collegamenti) await disEntro(collegamenti(), 20e3);
  await detto();
  // 3.
  Object.assign(passi, await disDisco());
  await detto();
  // 4.
  passi.dati = await disDati();
  if (pagine) passi.pagine = await disPagine();
  // (il segno, di nuovo: storage.local è appena stato svuotato — un service worker che riparte di qui finisce il lavoro)
  await disEntro(chrome.storage.local.set({ [DIS_SEGNO]: { ts: disOra() } }), 5e3);
  // 5. l'ultima parola, poi via da Chrome
  passi.chrome = "ora";
  await detto(true);
  if (ultima) await disEntro(ultima({ ...passi }), 30e3);
  await disAttendi(DIS_DETTO);
  try { await chrome.management.uninstallSelf({ showConfirmDialog: false }); }
  catch (e) {
    passi.chrome = false;
    passi.chromeWhy = corto(String((e && e.message) || e), 120);
    await detto(true);
    disInCorso = null;
  }
  return passi;
}
// Il service worker ripartito a metà di una disinstallazione: i dati di nuovo, e via da Chrome.
const disRipresa = (async () => {
  let o = {};
  try { o = await chrome.storage.local.get(DIS_SEGNO); } catch { return false; }
  if (!o || !o[DIS_SEGNO]) return false;
  try { annSpento = true; } catch { /* niente */ }
  // (3.99.3) quello che resta nelle schede del gestionale aperte (la build intera e la Stampa Infermeria)
  await disEntro(disPagine(), 15e3);
  await disDati();
  await disEntro(chrome.storage.local.set({ [DIS_SEGNO]: { ts: disOra() } }), 5e3);
  try { await chrome.management.uninstallSelf({ showConfirmDialog: false }); } catch (e) { console.error("PS Assist: non si toglie da Chrome", e); }
  return true;
})().catch(() => false);
