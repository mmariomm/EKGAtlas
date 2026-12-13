/*
 * PS Assist · Stampa Infermeria — il poco che la build «solo stazione» fa in più,
 * nel service worker (importato da bg.js solo con self.PSA_SOLO_STAZIONE).
 *
 * La stazione è l'estensione stessa: sul ponte finché Chrome è aperto e lei è
 * collegata (stazione-sw.js, staSempre), con o senza la sua pagina. La pagina
 * (stazione.html: il QR, le stampanti, lo stato) serve solo a collegarla e a
 * scegliere le stampanti; si apre dall'icona, e da sola la prima volta.
 *
 * Questo PC non fa più da «PC di sola lettura» per l'iPhone (il ruolo `pc` della
 * mini fino alla 3.87): un'associazione col telefono rimasta da allora si chiude,
 * una volta. Il collegamento della stazione e le stampanti restano.
 *
 * Un'installazione vale 12 ore: poi si toglie da sola, tutta (sotto, «12 ore e poi via»).
 */
/* global pt, ponteCaricato, ponteVia, staCaricato, stzAvvia, stz, stzScollega, staAttendi, ospite, annForse, annSpento: writable, cassaSvuota, cassaTogli, disPagine */

// Caricata la prima volta: la pagina della stazione, per collegarla e scegliere le stampanti.
chrome.runtime.onInstalled?.addListener((d) => {
  if (d && d.reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("stazione.html") }).catch(() => {});
});

// L'iPhone associato a questo PC quando era la mini «Lettura e stampa»: via (la chiave, dalla cassa).
// (3.99.3: la build Infermeria non carica più ponte-sw.js: l'associazione rimasta si toglie da qui — la coppia e la sua
// chiave nella cassa; il telefono non lo sente subito, e alla prossima apertura trova il PC che non risponde)
const infermeriaPulita = (async () => {
  if (typeof ponteCaricato === "undefined" || typeof pt === "undefined") {
    const o = await chrome.storage.local.get("ponte.coppia");
    if (!o["ponte.coppia"]) return;
    await chrome.storage.local.remove("ponte.coppia");
    await chrome.storage.session.remove("ponte.sessione").catch(() => {});
    if (typeof cassaTogli === "function") await cassaTogli("ponte").catch(() => {});   // (PONTE_CASSA, ponte-sw.js)
    return;
  }
  await ponteCaricato;
  if (pt.coppia) await ponteVia("questo PC ora è solo la stazione di stampa", "Questo PC ora è solo la stazione di stampa dell'infermeria: l'iPhone non è più associato qui");
})().catch(() => {});

// All'avvio di Chrome: la stazione sul ponte (anche senza nessuna pagina aperta).
chrome.runtime.onStartup?.addListener(() => { staCaricato.then(() => stzAvvia()).catch(() => {}); });

// ================================================================ 12 ore e poi via
// Il medico installa la stazione sul PC dell'infermeria per un turno: 12 ore dopo l'installazione si toglie
// da sola, e su quel PC non resta niente di PS Assist. L'inizio: `quando` in installata.json (lo scrive
// installa.ps1: l'ora dell'installazione); senza (un'installazione di prima che si è aggiornata, o
// l'estensione caricata senza l'installazione), o nel futuro, la prima volta che questa versione gira.
// Tenuto in storage.local (sopravvive all'aggiornamento); un `quando` nuovo (l'installazione rilanciata)
// fa ripartire le 12 ore. Mai più tardi del dovuto. Alla scadenza (una sveglia di Chrome, e lo stesso
// controllo a ogni avvio del service worker: Chrome chiuso alla scadenza, si toglie al prossimo avvio)
// un foglio in arrivo o in stampa si finisce (al più INF_ATTESA_MAX), poi, ogni passo anche se quello
// prima non è andato:
//   a. scollegata dal PC del medico («Scollega»: lo sa adesso, se c'è) e fuori dal registro dei PC;
//   b. via tutto quello che l'estensione tiene: storage.local (anche i referti salvati), storage.session (anche la mappa
//      condivisa), la cassa (IndexedDB), la Cache Storage; e (3.99.3) quello che la Tabella esami ha messo nel sito del
//      gestionale (le sue chiavi in sessionStorage e localStorage) da ogni scheda aperta (disPagine, disinstalla-sw.js) —
//      una scheda che si carica prima che l'estensione se ne vada lo pulisce da sé (bootInfermeria, `infermeria.tolta`);
//   c. l'aiutante si toglie da sé ({t:"togli"}: installa.ps1 -Togli -Zitto, come disinstalla.cmd);
//   d. l'estensione si toglie da Chrome (management.uninstallSelf, senza dialogo) — anche se c. non va.
const INF_DURATA = 12 * 3600e3;                 // quanto vale un'installazione
const INF_ATTESA_MAX = 3 * 60e3;                // un foglio a metà alla scadenza: lo si finisce, ma al più tanto
const INF_RIPROVA = 2e3;                        // (e lo si riguarda così spesso)
const INF_DETTO = 1500;                         // «scollegata» detto al PC del medico: il tempo che parta
const INF_ALLARME = "infermeria-togli";
const INF_OROLOGIO = "infermeria.orologio";     // storage.local: { inizio, visto, scade } (visto: l'ultimo `quando` letto)
const INF_TOLTA = "infermeria.tolta";           // storage.local: la scadenza è arrivata (uno sgombero fermato a metà riparte)
const INF_DAL = Date.UTC(2024, 0, 1);           // un `quando` di prima non è un'ora vera
const infOra = () => Date.now();
const infVale = () => typeof self !== "undefined" && self.PSA_SOLO_STAZIONE === true;
// al più `ms`; un errore non ferma niente
const infEntro = (p, ms) => {
  let t;
  return Promise.race([Promise.resolve().then(() => p).catch(() => null), new Promise((r) => { t = setTimeout(r, ms, null); })]).finally(() => clearTimeout(t));
};

async function infQuando() {
  try {
    const r = await fetch(chrome.runtime.getURL("installata.json"), { cache: "no-store" });
    if (!r.ok) return null;
    const q = (await r.json()).quando;
    return typeof q === "number" && Number.isFinite(q) ? q : null;
  } catch { return null; }
}
// La scadenza: l'inizio + 12 ore (0: adesso).
async function infScadenza() {
  const ora = infOra(), q = await infQuando();
  const o = await chrome.storage.local.get([INF_OROLOGIO, INF_TOLTA]);
  if (o[INF_TOLTA]) return 0;
  const s = o[INF_OROLOGIO];
  const prima = s && Number.isFinite(s.inizio) ? s : null;
  let inizio = prima ? prima.inizio : ora;   // (la prima volta, senza un `quando` buono: da adesso)
  // un `quando` buono (non nel futuro) che non si era ancora visto: l'installazione, nuova o rilanciata.
  // (Uno nel futuro si ricorda come visto: quando diventa passato non sposta più niente.)
  if (q !== null && q >= INF_DAL && q <= ora && (!prima || q !== prima.visto)) inizio = q;
  const scade = inizio + INF_DURATA;
  const visto = q !== null ? q : prima ? prima.visto : null;
  if (!prima || prima.inizio !== inizio || prima.visto !== visto || prima.scade !== scade) await chrome.storage.local.set({ [INF_OROLOGIO]: { inizio, visto, scade } });
  return scade;
}
// (per stazione-sw.js: il saluto al PC del medico dice quando questa stazione si toglie — `fino`)
async function infFino() { return infVale() ? infScadenza() : 0; }
let infInCorso = null;
async function infControlla() {
  if (!infVale()) return false;
  if (infInCorso) return infInCorso;
  const scade = await infScadenza();
  if (scade > infOra()) {
    try { await chrome.alarms.create(INF_ALLARME, { when: scade }); } catch { /* il controllo all'avvio resta */ }
    return false;
  }
  return infTogli();
}
function infTogli() {
  if (!infVale()) return Promise.resolve(false);
  return infInCorso || (infInCorso = infSgombera());
}
async function infSgombera() {
  stz.chiusa = "la stazione dell'infermeria si sta togliendo (12 ore dall'installazione): qui non si stampa più";
  await infEntro(chrome.storage.local.set({ [INF_TOLTA]: infOra() }), 5e3);
  // Un foglio in arrivo o in stampa: si finisce, ma al più INF_ATTESA_MAX. (Il service worker che si ferma
  // intanto: la sveglia lo riporta qui, e i fogli a metà, che stavano in memoria, non ci sono più.)
  const fino = infOra() + INF_ATTESA_MAX;
  try { await chrome.alarms.create(INF_ALLARME, { when: fino + 30e3 }); } catch { /* niente */ }
  while ((stz.stampa.size || stz.inCorso.size) && infOra() < fino) await staAttendi(INF_RIPROVA);
  // a. scollegata (il PC del medico lo sa adesso, se c'è), le prese chiuse, e fuori dal registro dei PC
  await infEntro((async () => {
    await staCaricato;
    if (!stz.qui) return;
    const pari = !!stz.presa.pari;
    await stzScollega();
    if (pari) await staAttendi(INF_DETTO);
  })(), 15e3);
  await infEntro(Promise.all([stz.presa.ferma(), stz.abbina.ferma()]), 5e3);
  // («Non comparire nella lista»: l'ultimo annuncio, che toglie la riga; poi niente, nemmeno dopo lo sgombero sotto)
  await infEntro((async () => { await chrome.storage.local.set({ "registro.no": true }); await annForse({ evento: true }); })(), 15e3);
  try { annSpento = true; } catch { /* registro-sw.js non c'è */ }
  // b. tutto quello che l'estensione tiene (poi il segno che la scadenza è arrivata, finché l'estensione c'è)
  const svuota = async () => {
    await infEntro(chrome.storage.local.clear(), 5e3);
    await infEntro(chrome.storage.local.set({ [INF_TOLTA]: infOra() }), 5e3);
    await infEntro(chrome.storage.session.clear(), 5e3);
  };
  // (3.99.3) le schede del gestionale aperte: via quello che la Tabella esami ha scritto nel sito (prima di tutto il resto:
  // dopo, l'estensione non ha più come entrarci)
  if (typeof disPagine === "function") await infEntro(disPagine(), 15e3);
  await svuota();
  await infEntro((async () => {
    if (typeof caches !== "undefined" && caches && caches.keys) for (const k of await caches.keys()) await caches.delete(k);
  })(), 5e3);
  await infEntro((async () => {
    await cassaSvuota();
    if (typeof indexedDB === "undefined" || !indexedDB.databases) return;
    for (const d of await indexedDB.databases()) {
      if (d && d.name) await new Promise((ok) => { const r = indexedDB.deleteDatabase(d.name); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
    }
  })(), 10e3);
  // c. l'aiutante di stampa, i suoi file e la cartella dell'estensione (installa.ps1 -Togli, fra 10 secondi)
  await infEntro(ospite({ t: "togli" }, 30e3), 35e3);
  // (quello che il resto dell'estensione ha scritto intanto — una risposta dell'aiutante arrivata dopo, un
  // risveglio a metà, una scheda del gestionale caricata intanto —: via di nuovo)
  if (typeof disPagine === "function") await infEntro(disPagine(), 15e3);
  await svuota();
  // d. l'estensione, da Chrome: per ultima, comunque sia andato l'aiutante
  try { await chrome.management.uninstallSelf({ showConfirmDialog: false }); }
  catch (e) { console.error("PS Assist: la stazione non si toglie da Chrome", e); infInCorso = null; }
  return true;
}
if (infVale()) {
  chrome.alarms?.onAlarm.addListener((a) => { if (a && a.name === INF_ALLARME) infControlla().catch(() => {}); });
  // a ogni avvio del service worker (all'avvio di Chrome, a un risveglio, dopo un aggiornamento)
  infControlla().catch(() => {});
}
