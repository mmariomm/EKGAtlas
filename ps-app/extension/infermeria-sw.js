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
 * Un'installazione vale fino alle 20:30 (o resta, se all'installazione si è scelto così): poi si toglie da sola, tutta
 * (sotto, «alle 20:30 e poi via»).
 */
/* global pt, ponteCaricato, ponteVia, staCaricato, stzAvvia, stz, stzScollega, staAttendi, ospite, annForse, annUso, annSpento: writable, cassaSvuota, cassaTogli, disPagine */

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

// ================================================================ alle 20:30 e poi via (o «resta installata»)
// (3.99.4, richiesta del medico) La stazione si toglie da sola alla prima 20:30 (ora di questo PC) almeno un'ora dopo
// l'installazione: installata alle 19:29, alle 20:30 di oggi; alle 19:45 o alle 20:31, alle 20:30 di domani. Le
// 20:30 le calcola installa.ps1 e le scrive in installata.json (`scade`, un istante fisso: cambiare l'ora o il fuso del
// PC dopo non lo sposta), con `nome` (il nome della postazione, chiesto all'installazione) e `tieni` (la risposta a
// «resta installata?»: true, e non si toglie mai da sola — si toglie solo con «Disinstalla» dal telefono o dal PC del
// medico, o con «3 - Disinstalla»). Senza `scade` (un installata.json di prima) le 20:30 si calcolano qui da `quando`;
// senza installata.json (caricata senza l'installazione), dalla prima volta che questa versione gira.
// Tenuto in storage.local (sopravvive all'aggiornamento, che copia installata.json com'è: l'ora non si sposta); un
// `quando` nuovo (l'installazione rilanciata) rilegge tutto: nome, scelta, ora. Mai più tardi del dovuto: una scadenza
// più lontana di INF_AVANTI_MAX vuol dire un orologio tornato indietro, e la stazione si toglie subito. Alla scadenza
// (una sveglia di Chrome, e lo stesso controllo a ogni avvio del service worker: Chrome chiuso alla scadenza, si toglie
// al prossimo avvio) un foglio in arrivo o in stampa si finisce (al più INF_ATTESA_MAX), poi, ogni passo anche se quello
// prima non è andato:
//   a. scollegata dal PC del medico («Scollega»: lo sa adesso, se c'è) e fuori dal registro dei PC;
//   b. via tutto quello che l'estensione tiene: storage.local (anche i referti salvati), storage.session (anche la mappa
//      condivisa), la cassa (IndexedDB), la Cache Storage; e (3.99.3) quello che la Tabella esami ha messo nel sito del
//      gestionale (le sue chiavi in sessionStorage e localStorage) da ogni scheda aperta (disPagine, disinstalla-sw.js) —
//      una scheda che si carica prima che l'estensione se ne vada lo pulisce da sé (bootInfermeria, `infermeria.tolta`);
//   c. l'aiutante si toglie da sé ({t:"togli"}: installa.ps1 -Togli -Zitto -Solo infermeria, come disinstalla.cmd);
//   d. l'estensione si toglie da Chrome (management.uninstallSelf, senza dialogo) — anche se c. non va.
const INF_ALLE = [20, 30];                      // l'ora in cui si toglie da sola (di questo PC)
const INF_PRIMA_MIN = 3600e3;                   // …la prima almeno così lontana dall'installazione
const INF_AVANTI_MAX = 27 * 3600e3;             // nessuna scadenza vera è più lontana di così da adesso
const INF_ATTESA_MAX = 3 * 60e3;                // un foglio a metà alla scadenza: lo si finisce, ma al più tanto
const INF_RIPROVA = 2e3;                        // (e lo si riguarda così spesso)
const INF_DETTO = 1500;                         // «scollegata» detto al PC del medico: il tempo che parta
const INF_ALLARME = "infermeria-togli";
const INF_OROLOGIO = "infermeria.orologio";     // storage.local: { visto, scade, tieni } (visto: l'ultimo `quando` letto)
const INF_TOLTA = "infermeria.tolta";           // storage.local: la scadenza è arrivata (uno sgombero fermato a metà riparte)
const INF_NOME = "stazione.nome";               // storage.local: il nome della stazione (STA.nome, stazione-sw.js)
const INF_DAL = Date.UTC(2024, 0, 1);           // un `quando` di prima non è un'ora vera
const infOra = () => Date.now();
const infVale = () => typeof self !== "undefined" && self.PSA_SOLO_STAZIONE === true;
// al più `ms`; un errore non ferma niente
const infEntro = (p, ms) => {
  let t;
  return Promise.race([Promise.resolve().then(() => p).catch(() => null), new Promise((r) => { t = setTimeout(r, ms, null); })]).finally(() => clearTimeout(t));
};
// La prima 20:30 (ora di questo PC) almeno un'ora dopo `t` — la stessa regola di installa.ps1 (Alle2030).
function infAlle2030(t) {
  const d = new Date(t);
  d.setHours(INF_ALLE[0], INF_ALLE[1], 0, 0);
  if (d.getTime() - t < INF_PRIMA_MIN) { d.setDate(d.getDate() + 1); d.setHours(INF_ALLE[0], INF_ALLE[1], 0, 0); }
  return d.getTime();
}
const infMs = (x) => (typeof x === "number" && Number.isFinite(x) && x >= INF_DAL ? x : null);
// installata.json: { quando, scade?, tieni?, nome? } (lo scrive installa.ps1), o null
async function infInstallata() {
  try {
    const r = await fetch(chrome.runtime.getURL("installata.json"), { cache: "no-store" });
    if (!r.ok) return null;
    const j = await r.json();
    return j && typeof j === "object" ? j : null;
  } catch { return null; }
}
// (come i nomi delle stazioni: niente caratteri di controllo, spazi semplici, al più 40)
const infNome = (x) => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) : "");
// La scadenza: un istante (0: adesso; Infinity: resta installata).
async function infScadenza() {
  const ora = infOra(), f = await infInstallata();
  const o = await chrome.storage.local.get([INF_OROLOGIO, INF_TOLTA]);
  if (o[INF_TOLTA]) return 0;
  const s = o[INF_OROLOGIO];
  // (uno della 3.99.3 e di prima: { inizio, visto, scade } con le 12 ore — l'ora che aveva resta quella)
  const prima = s && (s.tieni === true || Number.isFinite(s.scade)) ? s : null;
  const q = f ? infMs(f.quando) : null;
  let x = prima, nome = "";
  if (q !== null && (!prima || q !== prima.visto)) {
    // un'installazione, nuova o rilanciata: quello che ha scritto installa.ps1
    const tieni = f.tieni === true, sc = infMs(f.scade);
    x = { visto: q, tieni, scade: tieni ? null : sc !== null && sc > q ? sc : infAlle2030(q) };
    nome = infNome(f.nome);
  } else if (!prima) x = { visto: q, tieni: false, scade: infAlle2030(ora) };
  if (!prima || prima.visto !== x.visto || prima.tieni !== x.tieni || prima.scade !== x.scade || "inizio" in prima) {
    await chrome.storage.local.set({ [INF_OROLOGIO]: { visto: x.visto, tieni: x.tieni === true, scade: x.scade } });
  }
  // il nome scelto all'installazione diventa il nome della stazione (quello che il PC del medico mostra, se lì non
  // l'hanno rinominata)
  if (nome) await chrome.storage.local.set({ [INF_NOME]: nome });
  if (x.tieni === true) return Infinity;
  if (x.scade - ora > INF_AVANTI_MAX) return 0;   // l'orologio è tornato indietro: mai più tardi del dovuto
  return x.scade;
}
// (per stazione-sw.js: il saluto al PC del medico dice quando questa stazione si toglie — `fino`)
async function infFino() { return infVale() ? infScadenza() : 0; }
let infInCorso = null;
async function infControlla() {
  if (!infVale()) return false;
  if (infInCorso) return infInCorso;
  const scade = await infScadenza();
  if (scade === Infinity) { try { await chrome.alarms.clear(INF_ALLARME); } catch { /* niente */ } return false; }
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
  stz.chiusa = "la stazione dell'infermeria si sta togliendo (l'ora scelta all'installazione): qui non si stampa più";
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

// ================================================================ quello che la Tabella esami ha letto (3.99.3)
// La Tabella esami della build Infermeria (bootInfermeria, 80-avvio.js) non scrive niente nel sito del gestionale: quello
// che deve sopravvivere al ricaricarsi della pagina sta QUI, nello storage.session del service worker (le pagine del
// gestionale non lo leggono: bg.js non lo apre a loro), e muore con Chrome. Sempre per episodio E per chi è nel
// gestionale (`op`: un'impronta del nome dell'operatore della testata, calcolata dalla pagina): un altro utente sullo
// stesso PC non riceve niente di quello che ha letto un altro — legge di nuovo, col suo accesso.
//  - infCache: i due magazzini della pagina (i valori letti, il testo dei referti, il Registro, le decisioni della
//    lettura all'apertura), al più INF_CACHE_MAX episodi, al più INF_CACHE_UNO ciascuno e INF_CACHE_TOT in tutto;
//  - i referti salvati (cacheRef coi byte già letti dalla pagina — mai un indirizzo —, getRef, listRef, chiRef, delRef):
//    al più INF_REF_MAX, INF_REF_UNO ciascuno e INF_REF_TOT in tutto, 24 ore.
// (Fix 3.99.3) Un tetto in byte per tutto quello che tiene, ben sotto la quota di storage.session (10 MB, contata da
// Chrome come chiave + JSON del valore): la stessa quota tiene lo stato della stazione (stazione.stato, stazione.ultimo,
// la mappa, i numeri degli spostamenti), e stampare è il suo lavoro — la Tabella non deve mai toglierle il posto. Si fa
// posto PRIMA di scrivere (i più vecchi per primi), e la voce nuova e il suo indice si scrivono insieme (una set: o
// tutto o niente, nessuna voce fuori indice); una set rifiutata (la memoria piena: qualcos'altro ha riempito) toglie
// tutto il resto della Tabella e riprova una volta. Lo stato della stazione che non si scrive fa lo stesso (staSess,
// stazione-sw.js: infLibera, poi di nuovo).
// Lo sgombero (le 20:30, «Disinstalla») svuota storage.session: tutto se ne va in un colpo.
const INF_CACHE = "inf.cache:", INF_REF = "inf.ref:", INF_REF_IND = "inf.ref.indice", INF_CACHE_IND = "inf.cache.indice";
const INF_CACHE_MAX = 30, INF_CACHE_UNO = 1e6, INF_CACHE_TOT = 1.5e6;
const INF_REF_MAX = 30, INF_REF_UNO = 3e6, INF_REF_TOT = 3e6, INF_REF_TTL = 24 * 3600e3;
// (in tutto al più 4,5 MB per la Tabella: più di metà della quota resta alla stazione)
const INF_TIPI_DATI = new Set(["infCache", "cacheRef", "getRef", "listRef", "chiRef", "delRef"]);
const infOp = (x) => (typeof x === "string" && /^[0-9a-f]{24}$/.test(x) ? x : "");
const infEp = (x) => (typeof x === "string" && /^[\w.-]{1,40}$/.test(x) ? x : "");
const infId = (x) => (typeof x === "string" && /^[\w.:-]{1,120}$/.test(x) ? x : "");
// solo la scheda del gestionale, nella cornice in alto
const infDalGestionale = (s) => {
  try { return !!s && s.id === chrome.runtime.id && !!s.tab && !s.frameId && new URL(String(s.url || "")).origin === "https://smarthealth.multimedica.it"; } catch { return false; }
};
let infFilaDati = Promise.resolve();
const infInFila = (fn) => { const p = infFilaDati.then(fn); infFilaDati = p.catch(() => {}); return p; };
const infSess = chrome.storage.session;
// quanto pesa una voce per la quota (come la conta Chrome: la chiave e il JSON del valore)
const infPeso = (k, v) => String(k).length + JSON.stringify(v === undefined ? null : v).length;
// Toglie quello che la Tabella tiene (tutte le voci dei due magazzini, anche una rimasta fuori indice), tranne `tieni`;
// gli indici ripartono da quello che resta. Per far posto quando una scrittura non entra — la Tabella o la stazione.
async function infLibera(tieni = "") {
  const tutto = await infSess.get(null);
  const via = Object.keys(tutto).filter((k) => (k.startsWith(INF_CACHE) || k.startsWith(INF_REF)) && k !== tieni && k !== INF_REF_IND && k !== INF_CACHE_IND);
  if (via.length) await infSess.remove(via);
  const indice = (ind, pre) => {
    const i = tutto[ind] && typeof tutto[ind] === "object" ? tutto[ind] : {};
    return tieni.startsWith(pre) && i[tieni] ? { [tieni]: i[tieni] } : {};
  };
  await infSess.set({ [INF_CACHE_IND]: indice(INF_CACHE_IND, INF_CACHE), [INF_REF_IND]: indice(INF_REF_IND, INF_REF) });
  return via.length;
}
// Scrive una voce (`k` → `v`) del magazzino `ind`: prima il posto (al più `max` voci e `tot` byte, la nuova compresa: via
// le più vecchie), poi la voce e l'indice in una set sola; rifiutata, infLibera e una volta ancora.
async function infScrivi(ind, k, v, max, tot) {
  const peso = infPeso(k, v);
  const i = { ...((await infSess.get(ind))[ind] || {}) };
  delete i[k];
  const tieni = { [k]: { ts: infOra(), b: peso } }, via = [];
  let somma = peso, pieno = false;
  for (const [kk, x] of Object.entries(i).sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0))) {
    // (dalla più nuova: quando una non ci sta, via lei e tutte le più vecchie)
    if (pieno || Object.keys(tieni).length >= max || somma + (Number(x.b) || 0) > tot) { pieno = true; via.push(kk); continue; }
    somma += Number(x.b) || 0;
    tieni[kk] = x;
  }
  if (via.length) await infSess.remove(via);
  try { await infSess.set({ [k]: v, [ind]: tieni }); }
  catch {
    await infLibera();
    await infSess.set({ [k]: v, [ind]: { [k]: tieni[k] } });
  }
}
async function infDati(msg) {
  const op = infOp(msg.op);
  if (!op) return { ok: false, why: "non so chi è nel gestionale: niente si tiene" };
  if (msg.t === "infCache") {
    const ep = infEp(msg.ep), k = INF_CACHE + op + ":" + ep;
    if (!ep) return { ok: false };
    if (msg.cosa === "leggi") return { ok: true, kv: (await infSess.get(k))[k] || null };
    if (msg.cosa !== "scrivi" || !msg.kv || typeof msg.kv !== "object") return { ok: false };
    const kv = { s: msg.kv.s && typeof msg.kv.s === "object" ? msg.kv.s : {}, t: msg.kv.t && typeof msg.kv.t === "object" ? msg.kv.t : {} };
    if (infPeso(k, kv) > INF_CACHE_UNO) return { ok: false, why: "troppo grande" };
    return infInFila(async () => { await infScrivi(INF_CACHE_IND, k, kv, INF_CACHE_MAX, INF_CACHE_TOT); return { ok: true }; });
  }
  const id = infId(msg.id), k = INF_REF + op + ":" + id;
  if (msg.t === "listRef") {
    const ids = (Array.isArray(msg.ids) ? msg.ids : []).map(String).filter(infId).slice(0, 200);
    const o = ids.length ? await infSess.get(ids.map((x) => INF_REF + op + ":" + x)) : {};
    const cached = {}, chi = {};
    for (const x of ids) {
      const r = o[INF_REF + op + ":" + x];
      if (!r || infOra() - (r.ts || 0) > INF_REF_TTL || String(msg.ep || "") !== String(r.ep || "")) continue;
      cached[x] = r.size || 1;
      if (r.chi) chi[x] = r.chi;
    }
    return { ok: true, cached, chi };
  }
  if (!id) return { ok: false };
  if (msg.t === "cacheRef") {
    if (typeof msg.data !== "string" || !/^JVBERi/.test(msg.data)) return { ok: false, why: "non è un PDF" };
    const v = { data: msg.data, ts: infOra(), size: msg.size || 1, ep: String(msg.ep || "") };
    if (infPeso(k, v) > INF_REF_UNO) return { ok: false, why: "troppo grande" };
    return infInFila(async () => {
      await infScrivi(INF_REF_IND, k, v, INF_REF_MAX, INF_REF_TOT);
      return { ok: true, size: msg.size || 1 };
    });
  }
  const r = (await infSess.get(k))[k];
  const suo = !!r && String(msg.ep || "") === String(r.ep || "") && infOra() - (r.ts || 0) <= INF_REF_TTL;
  if (msg.t === "getRef") return suo ? { ok: true, data: r.data } : { ok: false };
  if (msg.t === "delRef") {
    if (suo) await infInFila(async () => {
      await infSess.remove(k);
      const i = (await infSess.get(INF_REF_IND))[INF_REF_IND];
      if (i && i[k]) { delete i[k]; await infSess.set({ [INF_REF_IND]: i }); }
    });
    return { ok: true };
  }
  if (msg.t === "chiRef") {
    const d = suo ? r.data : "", byte = Math.floor(d.length * 3 / 4) - (d.endsWith("==") ? 2 : d.endsWith("=") ? 1 : 0);
    if (!d || !["ok", "nv", "vuoto"].includes(msg.chi) || byte !== msg.size) return { ok: false };
    if (msg.chi === "vuoto" && r.chi) return { ok: true };
    // (qualche byte in più su una voce che c'è già: nel suo posto; se non entra, il segno resta da rifare)
    if (r.chi !== msg.chi) await infInFila(() => infSess.set({ [k]: { ...r, chi: msg.chi } })).catch(() => {});
    return { ok: true };
  }
  return { ok: false };
}
if (typeof self !== "undefined" && self.PSA_INFERMERIA === true) {
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || typeof msg !== "object" || !INF_TIPI_DATI.has(msg.t)) return;
    if (!infDalGestionale(sender)) return reply({ ok: false, why: "non da qui" }), true;
    if (typeof annUso === "function") annUso();   // (la stazione si usa: l'annuncio al registro, se è ora — registro-sw.js)
    infDati(msg).then(reply, (e) => reply({ ok: false, why: String(e && e.message || e).slice(0, 80) }));
    return true;
  });
}
