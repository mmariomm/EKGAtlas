/*
 * PS Assist — la STAZIONE DI STAMPA, nel service worker (importato da bg.js).
 *
 * Le stampanti dell'infermiera (l'etichettatrice e l'A4) sono attaccate al suo
 * PC, con un cavo: dal PC del medico non si vedono. Su quel PC c'è la stessa
 * estensione con lo stesso aiutante di stampa, e la sua pagina «Stazione di
 * stampa» (stazione.html) la fa diventare una STAZIONE: riceve i fogli di un
 * ordine dal PC del medico, li stampa sulle sue stampanti e dice com'è andata.
 * Non fa nient'altro: non può mandare un comando al PC del medico, né leggere
 * niente; il PC accetta da lei solo le risposte alle sue domande (`re`), e i
 * saluti della sessione. Dopo la stampa non tiene niente del foglio: solo il
 * suo numero, com'è andata, il tipo e quante pagine (per «Ultimi fogli»).
 *
 * Collegarle (una volta, finché uno dei due non scollega): sulla stazione
 * compare un QR — un'offerta che vale 5 minuti, per un PC solo: la chiave
 * pubblica ECDH (P-256) della stazione e un numero casuale `s` —; l'app
 * dell'iPhone, già associata al PC del medico, lo inquadra e passa l'offerta
 * al PC, dentro il ponte cifrato. Il PC entra nella stanza dell'abbinamento
 * (da `s`), manda la sua chiave pubblica cifrata con una chiave da `s`, e la
 * stazione risponde. La chiave della coppia K nasce da ECDH, dalle due parti:
 * il telefono e il ripetitore vedono l'offerta (o i byte), non K. Il primo
 * saluto con K la conferma, dalle due parti; poi ognuno mostra lo stesso codice
 * di sei cifre (da K).
 *
 * Da lì è la crittografia del ponte (ponte-cripto.js), con i ruoli del ponte: il
 * PC del medico fa il telefono (saluta, chiede), la stazione fa il PC
 * (risponde). Una stanza del ripetitore con i ruoli `medico` e `stazione`. Un
 * foglio passa a pezzi (~390 KB), uno per risposta; la stazione lo stampa solo
 * quando ha l'ultimo, una volta sola per numero (`rq`): rimandato, risponde
 * com'è andata. Se la risposta all'ultimo pezzo si perde, il PC chiede
 * («esito») su una sessione nuova. Quello che il PC non sa, lo dice:
 * «Infermeria non risponde» se nessun foglio è arrivato (non stampato), «forse
 * stampato» se è arrivato e la risposta no. Mai stampato altrove da solo, mai
 * due volte.
 */
/* global PonteCripto, ponteIndirizzo, corto, stampaPdf, ruotaDi, altaDi, STAMPA_PDF_MAX, ospite, Presa, fuoriRipiego, psaGestionale, cassaLeggi, cassaScrivi, cassaTogli, disSgombera, annUso, infInCorso: writable */

// (3.87) Le chiavi — K della coppia, sui due PC, e la chiave privata dell'offerta — stanno nella cassa
// (cassa.js: l'IndexedDB del service worker, CryptoKey non estraibili), mai in chrome.storage: in
// storage.local resta solo quello che non è segreto, con l'`id` della chiave.
const STA = {
  // sul PC del medico
  coppie: PsaArchivio.CHIAVE.stazioneCoppie,      // storage.local: { [id]: { id, nome, dal, via, codice, cassa, presa, revoca?, staProva?, fino?, ver?, agg?, solo?, stampanti?, stAlias? } } — fino a 4 attive (la chiave: nella cassa, `cassa`)
  sentite: "stazione.sentite",   // storage.local: { [id]: ts } quando ognuna si è fatta sentire l'ultima volta (3.96.7: ⋯ → Dispositivi; al più ogni 5 minuti)
  tolte: PsaArchivio.CHIAVE.stazioneTolte,       // storage.local: [{ id, nome, ts, come: "tolta" | "scaduta" | "telefono", ver? }] le stazioni che si sono tolte da sole (3.96.7: 7 giorni, al più 6), o che il medico ha disinstallato dal telefono (3.96.9)
  coppia: PsaArchivio.CHIAVE.stazioneCoppia,      // storage.local: fino alla 3.9x la stazione, una sola: letta per portarla nell'elenco (resta per chi torna indietro; la sua chiave resta nella cassa con questo nome)
  avviso: PsaArchivio.CHIAVE.stazioneAvviso,      // storage.local: { ts, testo } la stazione scelta si è tolta da sola (lo dicono il pannello e le Impostazioni)
  pubblico: PsaArchivio.CHIAVE.stazionePubblico,  // "stazione", storage.session: quello che le pagine del PC mostrano (niente chiavi)
  // sulla stazione
  qui: "stazione.qui",           // storage.local: { id, dal, codice, conferma, revoca? }: questo PC è una stazione (la chiave: nella cassa)
  nome: "stazione.nome",         // storage.local: il nome che il medico vede («Infermeria»)
  offerta: "stazione.offerta",   // la cassa: l'offerta del QR, finché vale (fino alla 3.86 in storage.session: da lì si toglie)
  ultimo: "stazione.ultimo",     // storage.session: il numero dell'ultimo saluto del PC del medico (lega un «riparti» a quella sessione)
  stato: "stazione.stato",       // storage.session: quello che la pagina della stazione mostra
  lavori: "stazione.lavori",     // storage.local: gli ultimi fogli: ora, tipo, pagine, copie, esito — niente pazienti
  rq: "stazione.rq",             // storage.local: i fogli già ricevuti, per numero (stampati una volta sola)
  visto: "stazione.visto",       // storage.local: quando si è aperta l'ultima volta la pagina (o il popup): il puntino si spegne
  aiutante: "stazione.aiutante", // storage.session: l'ultima prova dell'aiutante di stampa: { ko, ts }
  mappa: "stazione.mappa",       // storage.session: la mappa condivisa dal PC del medico, e gli spostamenti in coda (3.99.3)
};
const STA_NOME = "Infermeria";
// (Fix 3.99.3) Lo stato della stazione in storage.session (stazione.stato, stazione.ultimo, la mappa, i numeri degli
// spostamenti, l'ultima prova dell'aiutante): mai una scrittura persa in silenzio. La stessa quota (10 MB) la usa la
// Tabella esami della Stampa Infermeria (infermeria-sw.js): una set rifiutata toglie quello che la Tabella tiene
// (infLibera: si rilegge dal gestionale) e riprova una volta; rifiutata ancora, lo si dice (console e la nota per le
// prove: staSessRotte) e chi ha chiamato riceve l'errore.
const staSessRotte = [];
async function staSess(o) {
  try { return await chrome.storage.session.set(o); }
  catch (e1) {
    if (typeof infLibera === "function") await infLibera().catch(() => {});
    try { return await chrome.storage.session.set(o); }
    catch (e) {
      const cosa = Object.keys(o).join(",").slice(0, 80);
      staSessRotte.push({ ts: Date.now(), cosa, perche: String(e && e.message || e).slice(0, 120) });
      if (staSessRotte.length > 20) staSessRotte.shift();
      console.error(`PS Assist: lo stato della stazione non si scrive (${cosa})`, e);
      throw e;
    }
  }
}
// (3.96.7) come stanno le stazioni (più sotto, «come stanno le stazioni»): quando si sono fatte sentire, su disco al più
// ogni tanto; quelle che si sono tolte da sole, tenute tanto, al più tante
const STA_SENTITA_OGNI = 5 * 60e3, STA_TOLTE_MS = 7 * 24 * 3600e3, STA_TOLTE_MAX = 6;
const staVer = (v) => typeof v === "string" && /^\d{1,4}(\.\d{1,6}){0,3}$/.test(v);
let stmSentiteMem = null;   // STA.sentite, in memoria (letta la prima volta che serve)
const STA_OFFERTA_MAX = 5 * 60e3;            // il QR vale cinque minuti, per un PC solo
const STA_REVOCA_MAX = 7 * 24 * 3600e3;      // «scollegata» detto all'altro, appena c'è: al più per una settimana
const STA_PEZZO = 4 * 130000;                // caratteri base64 per pezzo (≈ 390 KB), come i PDF del ponte
const STA_BATTITO = 20e3;
// quanto si aspetta (i test li accorciano): il saluto, un pezzo, l'ultimo (l'aiutante ha 90 s), l'esito, l'abbinamento;
// `fresco`: da quanto la stazione non si è fatta sentire perché una sessione vecchia vada prima messa alla prova (con un
// «esito», in lettura, dentro `vivo`) — la presa può dire «c'è» mentre dall'altra parte non arriva più niente
const STA_ATTESA = { saluto: 8e3, pari: 1500, pezzo: 20e3, ultimo: 120e3, esito: 15e3, abbina: 20e3, pong: 10e3, fresco: 20e3, vivo: 5e3 };
const STA_SALE = new TextEncoder().encode("ps-ponte/1");
const staOra = () => Date.now();
const staHhmm = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const staAttendi = (ms) => new Promise((r) => setTimeout(r, ms));
const staUnisci = (...parti) => {
  const out = new Uint8Array(parti.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parti) { out.set(p, i); i += p.length; }
  return out;
};
const staEsa = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const staMisura = (b) => Math.floor(b.length * 3 / 4) - (b.endsWith("==") ? 2 : b.endsWith("=") ? 1 : 0);
async function staHkdf(k, sale, info, n) {
  const base = await crypto.subtle.importKey("raw", k, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sale, info: new TextEncoder().encode(info) }, base, n * 8));
}
const staAes = (raw) => crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
// la stanza e le due chiavi dell'abbinamento, dal numero casuale dell'offerta
async function staChiaviAbbina(s) {
  return { stanza: staEsa(await staHkdf(s, STA_SALE, "abbina stazione", 16)),
    medico: await staAes(await staHkdf(s, STA_SALE, "abbina medico>stazione", 32)),
    stazione: await staAes(await staHkdf(s, STA_SALE, "abbina stazione>medico", 32)) };
}
// K, dalle due parti: ECDH con la chiave pubblica dell'altro, e l'offerta intera nel sale
async function staChiaveK(priv, pubAltro, s, pubMedico, pubStazione) {
  const altro = await crypto.subtle.importKey("raw", pubAltro, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const z = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: altro }, priv, 256));
  return staHkdf(z, staUnisci(STA_SALE, s, pubMedico, pubStazione), "stazione", 32);
}
const staCodiceOfferta = (s, pub) => PonteCripto.codice(staUnisci(s, pub));
// L'indirizzo della presa, con le chiavi d'entrata nel frammento (presa.js: alla rete va senza). Il PC del
// medico tiene la sua (`c`: la stanza la registra la prima volta) e, quando sa che la stazione sa provare,
// dà alla stanza anche quella della stazione (`a`); la stazione prova con la sua (`p`).
const staUrl = (host, stanza, ruolo, entra = null, altro = false) => {
  const u = new URL(host);
  const base = `${u.protocol === "https:" ? "wss:" : "ws:"}//${u.host}/ponte/ws?r=${stanza}&ruolo=${ruolo}`;
  if (!entra) return base;
  // (senza `a`, `q`: la presa la dà alla stanza solo dopo il taglio, quando la stazione senza la sua chiave aspetterebbe)
  return ruolo === "medico" ? `${base}#c=${entra.medico}${altro ? "&a=" : "&q="}${entra.stazione}` : `${base}#p=${entra.stazione}`;
};
// la cassa: la chiave di una coppia (`id`), come CryptoKey; una coppia della 3.86 (con `k` su disco) ci si sposta
const staId = () => PonteCripto.b64u(PonteCripto.casuale(9));
async function staMigra(nome, c) {
  if (!c || typeof c.k !== "string") return c;
  const { k, ...resto } = c, id = staId();
  let raw = null;
  try { raw = PonteCripto.daB64u(k); } catch { /* sotto */ }
  if (!raw || raw.length !== 32) throw Object.assign(new Error("chiave rovinata"), { manca: true });
  await cassaScrivi(nome, { id, k: await PonteCripto.chiaveDa(raw) });
  // (P2-5) `k` esce da storage.local solo quando la cassa, riletta, ce l'ha davvero
  const y = await cassaLeggi(nome);
  if (!y || y.id !== id || !y.k) throw new Error("cassa: la chiave non si rilegge");
  const nuova = { ...resto, id };
  await chrome.storage.local.set({ [nome]: nuova });
  return nuova;
}
// La chiave della coppia dalla cassa. (P2-5) La cassa che non risponde: un errore (si riprova, niente si
// cancella); letta, e la chiave non c'è o non è di questa coppia: `manca` — solo allora la coppia se ne va.
async function staChiave(nome, c) {
  const x = c ? await cassaLeggi(nome) : null;
  if (x && x.id === c.id && x.k) return x.k;
  throw Object.assign(new Error("coppia senza chiave"), { manca: true });
}
const staRiprova = {};
function staNonRisponde(nome, rifai) {
  if (!staRiprova[nome]) staRiprova[nome] = setTimeout(() => { staRiprova[nome] = 0; rifai(false).catch(() => {}); }, 5e3);
}
// L'offerta, come la porta il QR: «<chiave pubblica>.<s>.<scadenza>» (e il nome a parte)
function staOffertaDa(testo) {
  const m = /^([A-Za-z0-9_-]{87})\.([A-Za-z0-9_-]{22})\.(\d{10,15})$/.exec(String(testo || ""));
  if (!m) return null;
  try {
    const pub = PonteCripto.daB64u(m[1]), s = PonteCripto.daB64u(m[2]), scade = Number(m[3]);
    return pub.length === 65 && pub[0] === 4 && s.length === 16 && Number.isSafeInteger(scade) ? { pub, s, scade } : null;
  } catch { return null; }
}

// --------------------------------------------------------------- una presa
// La presa verso il ripetitore è quella del ponte (Presa, fuori-sw.js): nel
// documento fuori schermo, che sopravvive ai riavvii del service worker, col
// battito ogni 30 secondi e i tentativi da 1 secondo a 1 minuto (presa.js).
// `pari`: dall'altra parte della stanza c'è qualcuno (lo dice il ripetitore).
// Una sola per ruolo: la vecchia si chiude prima di aprire la nuova. Si apre
// quando serve (stmAssicura, stzAssicura: lo guarda un cambiamento — una
// pagina, una scheda, un foglio —, mai un risveglio o una sveglia) e si chiude
// da sola due minuti dopo che non serve più.
const STA_LAVORO_MAX = 5 * 60e3;   // un foglio in viaggio tiene la presa al più tanto (poi decide il resto)

// ===================================================== il PC del medico
// Manda i fogli di un ordine a una stazione (stazioneStampa, da bg.js) e
// ascolta solo le risposte. Le stazioni sono fino a quattro (STA_MAX: una per
// area, per esempio), ognuna con la sua chiave, la sua stanza, la sua presa e
// la sua sessione: una non sa niente delle altre. Ogni foglio dice a QUALE
// stazione va (`id`), deciso quando l'ordine nasce: una stazione che non c'è
// più, o che tace, «non risponde» — mai un'altra al suo posto.
// Collegate col telefono (stazioneCollega, dal ponte).
const STA_MAX = PsaArchivio.STA_MAX;
// (i nomi delle prese, uno per coppia — anche per una scollegata che aspetta di dirlo: fino a otto)
const STA_PRESE = ["medico", "medicob", "medicoc", "medicod", "medicoe", "medicof", "medicog", "medicoh"];
const stm = {
  host: "",
  stazioni: new Map(),  // id → la stazione: { id, coppia, k, chiavi, entra, chiaviDi, presa, sessione, saluto, attese, sentito, lavori, … }
  id: 0, ignorati: 0, registro: [],
};
const stmDi = (id) => (typeof id === "string" && id ? stm.stazioni.get(id) || null : null);
const stmDellaPresa = (nome) => [...stm.stazioni.values()].find((x) => x.presa.nome === nome) || null;
// Le prese, tutte subito (il documento fuori schermo le ritrova per nome quando il service worker riparte);
// ognuna parla per la stazione che la usa adesso.
const stmFileDati = {};
const STM_PRESE = Object.fromEntries(STA_PRESE.map((nome) => [nome, new Presa(nome, {
  dati: (b) => {
    stmFileDati[nome] = (stmFileDati[nome] || Promise.resolve()).then(() => staCaricato).then(() => {
      const x = stmDellaPresa(nome);
      if (x) return stmRicevi(x, b);
      stm.ignorati++;
    }).catch(() => {});
  },
  pari: (si) => {
    stmScriviStato();
    const x = stmDellaPresa(nome);
    if (!x) return;
    // (3.96.7: arrivata, o appena andata via — fin qui c'era. (3.99.5) Andata via dopo l'ora in cui aveva detto di togliersi:
    // non è un segno di vita — questo PC si sveglia al mattino e solo allora vede cadere la presa di ieri)
    if (si || !(Number.isFinite(x.coppia.fino) && staOra() > x.coppia.fino)) stmSentita(x, true);
    if (si && x.coppia.revoca) stmDiRevoca(x).catch(() => {});
    if (!si) stmFineSessione(x);
    // (3.99.5) rientrata: un saluto adesso, non al primo foglio — la sua ora di togliersi (o «resta installata») può essere
    // cambiata con l'installazione rilanciata, e questo PC teneva quella di prima
    if (si && !x.coppia.revoca) staCaricato.then(() => (PsaArchivio.staScaduta(x.coppia, staOra()) ? stmVerifica(x) : stmSessione(x))).catch(() => {});
    if (si && x.coppia.mappa === true) setTimeout(() => stmMappaGiro(true).catch(() => {}), 500);   // (la stazione è arrivata: la mappa subito)
  },
  stato: () => stmScriviStato(),
})]));
function stmNuova(c) {
  return { id: c.id, coppia: c, k: null, chiavi: null, entra: null, chiaviDi: "", presa: STM_PRESE[c.presa] || STM_PRESE[STA_PRESE[0]],
    sessione: null,      // { canale, n }: la sessione con la stazione (chiavi solo in memoria)
    saluto: null,        // { n, risolvi }: il saluto che aspetta la risposta
    attese: new Map(),   // id → { risolvi, t }: le domande che aspettano la risposta
    sentito: 0,          // quando la stazione si è fatta sentire l'ultima volta (la risposta al saluto, o una risposta)
    verifica: null,      // (3.99.5) il saluto prima di dirla scaduta (stmVerifica): la promessa, finché dura
    lavori: 0, salutoInCorso: null, urlUsato: "", filaServe: { p: Promise.resolve() } };
}
// Quando la presa di una stazione serve: un foglio in viaggio (o un saluto, una
// domanda), o una scheda del gestionale aperta su questo PC (non sulla pagina
// d'accesso: psaGestionale, ponte-sw.js). Se no, due minuti dopo niente presa:
// il PC che deve stampare la apre lui, e la stazione che non c'è «non risponde».
const stmOccupato = (x) => x.lavori > 0 || !!x.verifica || !!x.salutoInCorso || x.attese.size > 0;
const staGestionale = async () => (typeof psaGestionale === "function" ? psaGestionale().catch(() => true) : true);
// (le chiavi d'entrata cambiano l'indirizzo, e un indirizzo nuovo rifà la presa: mai con un foglio in viaggio)
const stmUrl = (x) => {
  const u = staUrl(stm.host, x.chiavi.stanza, "medico", x.entra, !!(x.coppia && x.coppia.staProva));
  if (x.urlUsato && stmOccupato(x) && x.urlUsato.split("#")[0] === u.split("#")[0]) return x.urlUsato;
  return (x.urlUsato = u);
};
// (una alla volta: una decisione vecchia non arriva dopo una nuova)
const staInFila = (fila, fn) => { const p = fila.p.then(fn); fila.p = p.catch(() => {}); return p; };
const stmAssicura = (x, subito = false) => staInFila(x.filaServe, async () => {
  if (stm.stazioni.get(x.id) !== x || !stm.host || !x.chiavi) return x.presa.ferma();
  const fine = await staGestionale() ? Infinity : stmOccupato(x) ? staOra() + STA_LAVORO_MAX : 0;
  await x.presa.servi(stmUrl(x), fine, subito);
});
function stmNota(testo) {
  stm.registro.push({ ts: staOra(), testo: corto(testo, 160) });
  if (stm.registro.length > 30) stm.registro.splice(0, stm.registro.length - 30);
}
const stmAttiva = (x) => !!x && !!x.coppia && !x.coppia.revoca && !PsaArchivio.staScaduta(x.coppia);
// le stazioni attive, in ordine d'arrivo, col nome da mostrare (staNomi: «Infermeria 482» con due nomi uguali)
// (3.99.4: le tre cifre solo fra stazioni vive — quelle che si sono fatte sentire, stmSentiteMem)
const stmAttive = () => PsaArchivio.staNomi([...stm.stazioni.values()].filter(stmAttiva).map((x) => x.coppia).sort((a, b) => (a.dal || 0) - (b.dal || 0)), { sentite: stmSentiteMem });
const stmEtichetta = (x) => ((stmAttive().find((c) => c.id === x.id) || {}).etichetta) || (x.coppia && x.coppia.nome) || STA_NOME;
let stmScritto = "";
// Per le pagine del PC: in cima la prima stazione (com'era con una sola), e `tutte`
function stmScriviStato() {
  const sentita = (id) => Math.max((stmSentiteMem && Number(stmSentiteMem[id])) || 0, stm.stazioni.get(id).sentito || 0);
  // (3.96.7: e come sta — la versione, l'ultimo aggiornamento, se è la Stampa Infermeria, quando si è fatta sentire)
  const tutte = stmAttive().map((c) => ({ id: c.id, nome: c.nome, etichetta: c.etichetta, ...(c.alias ? { alias: c.alias } : {}), ...(Number.isFinite(c.fino) ? { fino: c.fino } : {}), ...(c.tieni === true ? { tieni: true } : {}), dal: c.dal, via: c.via || "", codice: c.codice || "", presente: !!stm.stazioni.get(c.id).presa.pari,
    ...(staVer(c.ver) ? { ver: c.ver } : {}), ...(c.agg ? { agg: c.agg } : {}), mappa: c.mappa === true, ...(typeof c.solo === "boolean" ? { solo: c.solo } : {}), ...(sentita(c.id) ? { sentito: sentita(c.id) } : {}),
    // (3.98.5) le sue stampanti, come le ha dette, coi nomi che il medico ha dato loro (le Impostazioni: «Rinomina»)
    ...(PsaArchivio.stDiStazione(c) ? { stampanti: PsaArchivio.stDiStazione(c) } : {}) }));
  const p = tutte[0];
  const s = p ? { nome: p.etichetta, dal: p.dal, via: p.via, codice: p.codice, presente: p.presente, registro: stm.registro.slice(-10), tutte } : null;
  const firma = JSON.stringify(s);
  if (firma === stmScritto) return Promise.resolve();
  stmScritto = firma;
  return staSess({ [STA.pubblico]: s }).catch(() => { stmScritto = ""; });
}
// L'elenco su disco: un giro alla volta (PsaArchivio.cambia), fn SINCRONA sull'oggetto { id: coppia }
// (false: niente da scrivere).
const stmCambia = (fn) => PsaArchivio.cambia("local", STA.coppie, (v) => {
  const m = v && typeof v === "object" && !Array.isArray(v) ? { ...v } : {};
  return fn(m) === false ? undefined : m;
});
async function stmSalva(x, cambi) {
  x.coppia = { ...x.coppia, ...cambi };
  await stmCambia((m) => { if (!m[x.id]) return false; m[x.id] = { ...m[x.id], ...cambi }; });
}
// Una coppia che se ne va del tutto: dall'elenco, la sua chiave dalla cassa (e la coppia di prima, se era lei:
// chi torna a una versione di prima non la ritrova)
async function stmTogli(id) {
  let via = null;
  await stmCambia((m) => { via = m[id] || null; if (!via) return false; delete m[id]; });
  if (!via) return;
  await cassaTogli(via.cassa || `${STA.coppia}.${id}`).catch(() => {});
  if (via.cassa === STA.coppia) await chrome.storage.local.remove(STA.coppia).catch(() => {});
}
// La coppia di prima (una stazione sola, `stazione.coppia`): nell'elenco, con lo stesso id e la stessa chiave (che
// resta dov'è nella cassa) — niente da ricollegare. La scelta «Stampa su: Infermeria» diventa la sua.
async function stmMigra() {
  const o = await chrome.storage.local.get([STA.coppie, STA.coppia, "stampa"]);
  if (o[STA.coppie] && typeof o[STA.coppie] === "object") return;
  const v = o[STA.coppia];
  if (!v || typeof v !== "object") return;
  let c;
  try { c = await staMigra(STA.coppia, v); }   // (una della 3.86: la chiave dal disco alla cassa)
  catch (e) {
    if (!(e && e.manca)) throw e;   // (P2-5: com'era, e si riprova)
    await chrome.storage.local.remove(STA.coppia).catch(() => {});
    return;
  }
  if (!c.id) return;
  await stmCambia((m) => { if (Object.keys(m).length) return false; m[c.id] = { ...c, cassa: STA.coppia, presa: STA_PRESE[0] }; });
  const s = o.stampa;
  if (s && s.dove === "stazione" && !s.doveSta) await PsaArchivio.cambia("local", "stampa", (x) => (x && x.dove === "stazione" && !x.doveSta ? { ...x, doveSta: c.id } : undefined));
}
const stmAvvisa = (testo) => chrome.storage.local.set({ [STA.avviso]: { ts: staOra(), testo: corto(testo, 160) } }).catch(() => {});
// `serve`: è cambiato qualcosa, e le prese si aprono se servono; senza (il service worker che
// riparte) si rileggono le coppie e basta — nel ripiego no: lì le prese sono morte con lui.
let stmFilaAvvio = Promise.resolve();
const stmAvvia = (serve = true) => (stmFilaAvvio = stmFilaAvvio.then(() => stmAvviaOra(serve), () => stmAvviaOra(serve)));
async function stmAvviaOra(serve = true) {
  stm.host = await ponteIndirizzo().catch(() => "");
  let l;
  try {
    await stmMigra();
    l = await PsaArchivio.stazioniLeggi({ tutte: true });
  } catch { staNonRisponde("stm", stmAvvia); return; }
  const ora = staOra();
  for (const c of l) {
    // scollegata da una settimana (non l'ha mai saputo: era spenta) — via
    if (c.revoca && ora - c.revoca > STA_REVOCA_MAX) { await stmTogli(c.id); continue; }
    // (scollegata, e passata la sua ora: non c'è più nessuno a cui dirlo)
    if (c.revoca && PsaArchivio.staScaduta(c, ora)) { await stmTogli(c.id); continue; }
    // passata l'ora in cui aveva detto di togliersi (`fino`): prima di dirla scaduta la si saluta (stmVerifica, più sotto)
    let x = stm.stazioni.get(c.id);
    if (!x) { x = stmNuova(c); stm.stazioni.set(c.id, x); }
    x.coppia = c;
    if (x.chiaviDi !== c.id) {
      try {
        const k = await staChiave(c.cassa || `${STA.coppia}.${c.id}`, c);
        x.k = k;
        x.chiavi = await PonteCripto.chiaviCoppia(k);
        x.entra = await PonteCripto.chiaviEntra(k);
        x.chiaviDi = c.id;
        stmFineSessione(x);
      } catch (e) {
        if (!(e && e.manca)) { staNonRisponde("stm", stmAvvia); return; }   // (P2-5: com'era, e si riprova)
        await stmTogli(c.id);
      }
    }
  }
  // quelle che non ci sono più (scollegate e dette, tolte, senza chiave): via dalla memoria, la presa chiusa
  const ancora = new Set((await PsaArchivio.stazioniLeggi({ tutte: true }).catch(() => l)).map((c) => c.id));
  for (const [id, x] of stm.stazioni) {
    if (ancora.has(id) && x.chiavi) continue;
    stm.stazioni.delete(id); stmFineSessione(x); await x.presa.ferma();
  }
  // (una presa che nessuna stazione usa, tenuta da prima: chiusa)
  for (const p of Object.values(STM_PRESE)) if (p.tenuta && !stmDellaPresa(p.nome)) await p.ferma();
  for (const x of stm.stazioni.values()) {
    if (!stm.host) await x.presa.ferma();
    else if (serve || fuoriRipiego()) await stmAssicura(x);
  }
  staSveglia();
  await stmScriviStato();
  // (3.99.5: non si aspettano — il service worker che parte non sta fermo su una stazione che tace)
  for (const x of stm.stazioni.values()) if (!x.coppia.revoca && PsaArchivio.staScaduta(x.coppia, staOra())) stmVerifica(x).catch(() => {});
}
// (3.99.5) Una stazione di cui è passata l'ora di togliersi (`fino`, e il margine). L'ora che questo PC tiene può essere
// vecchia: l'installazione rilanciata con «resta installata» (o un'altra ora) la cambia là, e qui si sa solo al saluto.
// Quindi, prima di dirla scaduta, la si saluta:
//   - risponde: vale quello che dice (stmRicevi); se ripete un'ora già passata, o non la dice, quell'ora non vale più;
//   - si è fatta sentire dopo quell'ora, anche se adesso tace: resta (mai cancellata per una scadenza smentita);
//   - il ripetitore dice che non c'è: scaduta, via dall'elenco;
//   - questo PC non arriva al ripetitore, o lei c'è ma non risponde: non si sa — si riprova.
// Intanto (come prima) non è fra le stazioni attive: non ci si stampa.
let stmTVerifica = 0;
function stmVerifica(x) {
  if (x.verifica) return x.verifica;
  // (un giro dopo: `x.verifica` c'è già quando stmSessione lo guarda)
  const p = x.verifica = Promise.resolve().then(() => stmVerificaOra(x)).catch(() => false).finally(() => { if (x.verifica === p) x.verifica = null; if (stm.stazioni.get(x.id) === x) stmAssicura(x).catch(() => {}); });
  return p;
}
async function stmVerificaOra(x) {
  const c0 = x.coppia, nome = stmEtichetta(x);
  // (un saluto nuovo, non una sessione di prima: è la risposta al saluto che dice quando si toglie — mai con un foglio in mezzo)
  if (!x.lavori && !x.attese.size && !x.salutoInCorso) stmFineSessione(x);
  if (stm.host) await stmSessione(x);
  if (stm.stazioni.get(x.id) !== x || x.coppia.revoca) return true;   // (tolta o scollegata intanto)
  if (!stmSentiteMem) stmSentiteMem = (await chrome.storage.local.get(STA.sentite).catch(() => ({})))[STA.sentite] || {};
  const resta = async () => {
    if (PsaArchivio.staScaduta(x.coppia, staOra())) await stmSalva(x, { fino: null });
    stmNota(`${nome}: l'ora in cui doveva togliersi è passata, ma c'è ancora — resta collegata`);
    await stmScriviStato();
    return true;
  };
  if (!PsaArchivio.staScaduta(x.coppia, staOra()) || Math.max(Number(stmSentiteMem[x.id]) || 0, x.sentito || 0) > c0.fino) return resta();
  // (la presa appena aperta: il «c'è» del ripetitore può arrivare un attimo dopo — ancora un poco, prima di crederle)
  if (stm.host && x.presa.su && !x.presa.pari) await staAttendi(STA_ATTESA.pari);
  if (stm.host && (!x.presa.su || x.presa.pari)) {
    clearTimeout(stmTVerifica);
    stmTVerifica = setTimeout(() => stmAvvia(false).catch(() => {}), 60e3);
    return false;
  }
  await stmTolta(x.coppia, nome, "scaduta");
  await stmTogli(x.id);
  stmNota(`${nome} si è tolta da sola (all'ora scelta all'installazione)`);
  const st = (await chrome.storage.local.get("stampa").catch(() => ({}))).stampa || {};
  if (st.dove === "stazione" && st.doveSta === x.id) await stmAvvisa(`${nome} si è tolta da sola: ora si stampa su questo PC`);
  await stmAvvia(false);
  return true;
}
function stmFineSessione(x) {
  x.sessione = null;
  for (const [id, a] of x.attese) { clearTimeout(a.t); a.risolvi(null); x.attese.delete(id); }
}
// (`fino`, dalla stazione: quando si toglie da sola — un'ora vera, al più 13 ore fa, e (3.99.4: le 20:30 di domani, al più)
// entro 28 ore da adesso. `tieni`: resta installata, non si toglie da sola)
const stmFinoValido = (f) => Number.isSafeInteger(f) && f > staOra() - 13 * 3600e3 && f < staOra() + 28 * 3600e3;
// Dalla stazione si accetta solo: la risposta al nostro saluto, «riparti», la
// revoca; e le risposte alle nostre domande. Un comando, o qualunque altra
// cosa, si scarta (e si conta: i test lo guardano).
async function stmRicevi(x, b) {
  if (!x.chiavi) return;
  const h = PonteCripto.leggiTestata(b);
  if (h && h.tipo === PonteCripto.TIPO.SALUTO_PC) {
    let m;
    try { m = (await PonteCripto.apri(x.chiavi.salutoPc, b, PonteCripto.TIPO.SALUTO_PC)).dati; } catch { return; }
    if (!m || m.v !== 1) return;
    if (m.revoca) return stmRevocata(x, m.tolta === true);
    if (m.revocaVista) { if (x.coppia && x.coppia.revoca) { await stmTogli(x.id); await stmAvvia(); } return; }
    // (la stazione non ha più la sessione: le domande in volo non avranno risposta, se ne apre un'altra)
    // Solo se parla di QUESTA sessione (3.87: `eco`, il numero del nostro saluto): un «riparti» vecchio,
    // rimandato da chi sta nella stanza, non ferma un foglio che sta stampando. (Una stazione della 3.86 lo
    // manda senza: allora si aspetta la risposta che non arriva, e si chiede com'è andata su una sessione nuova.)
    if (m.riparti) { if (x.sessione && typeof m.eco === "string" && m.eco === x.sessione.n) stmFineSessione(x); return; }
    const sa = x.saluto;
    if (!sa || m.eco !== sa.n || !(stmAttiva(x) || (x.verifica && !x.coppia.revoca))) return;
    x.saluto = null;
    x.sentito = staOra();
    stmSentita(x);
    if (m.no) return sa.risolvi(null);
    // la stazione sa provare l'entrata (3.87): da adesso la stanza ha anche la sua chiave
    // (la presa la usa quando si rifà senza fogli in viaggio: stmUrl)
    if (m.entra === 1 && !x.coppia.staProva) await stmSalva(x, { staProva: true });
    try {
      const canale = PonteCripto.canaleTel(await PonteCripto.chiaviSessione(x.k, PonteCripto.daB64u(sa.n), PonteCripto.daB64u(m.n)));
      x.sessione = { canale, n: sa.n };
      // il nome lo sceglie la stazione: cambiato là, cambia qui; e quando si toglie da sola (la Stampa Infermeria);
      // (3.96.7) e come sta: la versione, l'ultimo aggiornamento, se è la Stampa Infermeria (stmSaluteDa)
      const nome = corto(String(m.nome || "").replace(/\s+/g, " ").trim(), 40);
      const fino = m.tieni === true ? (x.coppia.tieni !== true || x.coppia.fino != null ? { tieni: true, fino: null } : {})
        : stmFinoValido(m.fino) && (m.fino !== x.coppia.fino || x.coppia.tieni === true) ? { fino: m.fino, tieni: false } : {};
      const cambi = { ...(nome && nome !== x.coppia.nome ? { nome } : {}), ...fino, ...stmSaluteDa(x.coppia, m) };
      if (Object.keys(cambi).length) { await stmSalva(x, cambi); await stmScriviStato(); }
      sa.risolvi(x.sessione);
    } catch { sa.risolvi(null); }
    return;
  }
  if (h && h.tipo === PonteCripto.TIPO.DATI_PC && x.sessione) {
    let d;
    try { d = await x.sessione.canale.decifra(b); } catch { return; }
    x.sentito = staOra();
    stmSentita(x);
    const a = d && Number.isSafeInteger(d.re) ? x.attese.get(d.re) : null;
    if (!a) { stm.ignorati++; stmNota("La stazione ha mandato qualcosa che non era una risposta: ignorato"); return; }
    x.attese.delete(d.re);
    clearTimeout(a.t);
    a.risolvi(d);
    return;
  }
  stm.ignorati++;
}
// la sessione con la stazione: quella che c'è, o un saluto nuovo (null: non risponde)
function stmSessione(x, ms = STA_ATTESA.saluto) {
  if (x.sessione) return Promise.resolve(x.sessione);
  if (x.salutoInCorso) return x.salutoInCorso;
  x.salutoInCorso = (async () => {
    if (!(stmAttiva(x) || (x.verifica && !x.coppia.revoca)) || !stm.host || !x.chiavi) return null;
    // (chiusa perché non serviva: adesso serve, senza aspettare un tentativo in programma)
    await x.presa.servi(stmUrl(x), staOra() + STA_LAVORO_MAX, true);
    if (!(await x.presa.pronta(ms))) return null;
    const n = PonteCripto.b64u(PonteCripto.casuale(16));
    const r = new Promise((risolvi) => { x.saluto = { n, risolvi }; });
    if (!(await x.presa.manda(await PonteCripto.sigilla(x.chiavi.salutoTel, PonteCripto.TIPO.SALUTO_TEL, 0, { v: 1, n, dev: "medico" })))) { x.saluto = null; return null; }
    const s = await Promise.race([r, staAttendi(ms).then(() => null)]);
    if (x.saluto && x.saluto.n === n) x.saluto = null;
    return s;
  })().finally(() => {
    x.salutoInCorso = null;
    // (un saluto senza un foglio dietro — la prova «ci sei?», l'abbinamento —: i due minuti cominciano da qui)
    if (!stmOccupato(x)) stmAssicura(x).catch(() => {});
  });
  return x.salutoInCorso;
}
// una domanda alla stazione, e la sua risposta (null: nessuna risposta in tempo)
async function stmChiedi(x, s, obj, ms) {
  if (!s || x.sessione !== s) return null;
  const id = ++stm.id;
  const f = await s.canale.cifra({ id, ...obj });
  return new Promise((risolvi) => {
    const t = setTimeout(() => { x.attese.delete(id); risolvi(null); }, ms);
    x.attese.set(id, { risolvi, t });
    x.presa.manda(f).then((ok) => { if (!ok && x.attese.get(id)?.t === t) { clearTimeout(t); x.attese.delete(id); risolvi(null); } });
  });
}
// La stazione `id`, chiesta QUANDO L'ORDINE NASCE (bg.js, sondaOrdine): la
// stessa prova in sola lettura che stazioneStampa fa prima di mandare un foglio
// (una domanda «esito» su una sessione che non si sente da un po', poi una
// sessione nuova). Se tace, la striscia e il telefono lo dicono subito.
async function stazioneSonda(id) {
  const x = stmDi(id);
  if (!stmAttiva(x)) return false;
  try {
    let s = await stmSessione(x);
    if (s && staOra() - x.sentito <= STA_ATTESA.fresco) return true;
    if (s && await stmChiedi(x, s, { cmd: "esito", rq: "sondaviva" }, STA_ATTESA.vivo)) return true;
    if (s) stmFineSessione(x);
    s = await stmSessione(x);
    return !!s;
  } catch { return false; }
}
// Un foglio alla stazione `id` (dal motore della stampa, bg.js, al posto
// dell'aiutante): lo stesso esito che darebbe l'aiutante — stampato, mandato,
// fallito, sconosciuto — più `nonRisponde` quando non è arrivato niente.
// `rq`: il numero del foglio, lo stesso se lo si rimanda (la stazione lo
// stampa una volta sola). `nome`: come l'ordine la chiama (se non c'è più).
// Senza `id`, o con quello di una stazione che non c'è più: «non è più
// collegata», niente mandato — mai a un'altra stazione.
async function stazioneStampa(tipo, pdf, copie, rq, id, nome = "") {
  const x = stmDi(id);
  if (x) x.lavori++;
  try { return await stazioneStampaOra(x, tipo, pdf, copie, rq, nome); }
  finally { if (x && --x.lavori === 0) stmAssicura(x).catch(() => {}); }   // (finito l'ultimo: i due minuti cominciano da qui)
}
async function stazioneStampaOra(x, tipo, pdf, copie, rq, nomeNoto) {
  const nome = (x && stmEtichetta(x)) || corto(nomeNoto, 40) || STA_NOME;
  const fine = (o) => ({ copie: 1, ...o, stampante: nome, stazione: true, ts: staOra() });
  const nonRisponde = (why = `${nome} non risponde`) => fine({ ok: false, esito: "fallito", why, nonRisponde: true });
  if (!stmAttiva(x)) return nonRisponde(`${nome} non è più collegata a questo PC`);
  const esitoDa = (d) => {
    // (3.98.5) la stampante vera che la stazione ha usato per questo tipo di foglio: se è cambiata, il PC lo sa da qui
    // (l'alias del medico resta legato a quella di prima: la nuova si mostra col suo nome)
    stmStampanteVista(x, tipo, d.stampante).catch(() => {});
    return fine({ ok: d.esito === "stampato" || d.esito === "mandato", esito: ["stampato", "mandato", "fallito", "sconosciuto"].includes(d.esito) ? d.esito : "sconosciuto",
      why: d.why ? corto(d.why, 200) : "", copie: Number.isInteger(d.copie) ? d.copie : 1, dove: corto(d.stampante, 80) });
  };
  const size = staMisura(pdf), n = Math.max(1, Math.ceil(pdf.length / STA_PEZZO));
  const pezzo = (i) => ({ cmd: "stampa", rq, tipo, copie, i, n, size, b: pdf.slice(i * STA_PEZZO, (i + 1) * STA_PEZZO) });
  // Una sessione che non si sente da un po' può essere un fantasma (il ripetitore ha la presa, la
  // stazione non riceve più): prima di mandare un foglio la si mette alla prova, in sola lettura.
  // Niente risposta: una sessione nuova; niente nemmeno da quella: non è partito niente, «non risponde» e basta.
  let s0 = await stmSessione(x);
  if (!s0) return nonRisponde();
  if (staOra() - x.sentito > STA_ATTESA.fresco) {
    const e = await stmChiedi(x, s0, { cmd: "esito", rq }, STA_ATTESA.vivo);
    if (e && e.ok && e.dati && e.dati.esito) return esitoDa(e.dati);   // questo foglio è già andato: com'è andata, niente seconda stampa
    if (!e) {
      stmFineSessione(x);
      s0 = await stmSessione(x);
      if (!s0) return nonRisponde();
    }
  }
  // i pezzi prima dell'ultimo: finché non arriva l'ultimo la stazione non stampa
  // niente, e si può ripartire (una volta, su una sessione nuova)
  for (let giro = 0; ; giro++) {
    const s = await stmSessione(x);
    if (!s) return nonRisponde();
    let rotto = null;
    for (let i = 0; i < n - 1 && !rotto; i++) {
      const r = await stmChiedi(x, s, pezzo(i), STA_ATTESA.pezzo);
      if (r && r.ok && r.dati && r.dati.fatto) return esitoDa(r.dati);   // già stampato (rimandato): com'è andata
      if (!r || !r.ok) rotto = r || { tempo: true };
    }
    if (rotto) {
      if (!rotto.tempo) return fine({ ok: false, esito: "fallito", why: `${nome}: ${corto(rotto.errore || "il foglio non è arrivato bene", 160)}` });
      stmFineSessione(x);
      if (giro) return nonRisponde();
      continue;
    }
    // l'ultimo: da qui il foglio può uscire
    const r = await stmChiedi(x, s, pezzo(n - 1), STA_ATTESA.ultimo);
    if (r && r.ok && r.dati) return esitoDa(r.dati);
    if (r && !r.ok) return fine({ ok: false, esito: "fallito", why: `${nome}: ${corto(r.errore || "non stampato", 160)}` });
    // nessuna risposta: com'è andata, su una sessione nuova
    stmFineSessione(x);
    const s2 = await stmSessione(x);
    const e = s2 ? await stmChiedi(x, s2, { cmd: "esito", rq }, STA_ATTESA.esito) : null;
    if (e && e.ok && e.dati && e.dati.esito) return esitoDa(e.dati);
    if (e && e.ok && e.dati && e.dati.nessuno) return nonRisponde();   // l'ultimo pezzo non è arrivato: niente stampato
    return fine({ ok: false, esito: "sconosciuto", why: `${nome} non risponde: forse stampato` });
  }
}
// L'iPhone ha inquadrato il QR di una stazione (ponte-sw.js, comando
// «stazioneCollega»): l'offerta va alla stazione, e K nasce qui e là. Una
// stazione in più si aggiunge, finché sono meno di quattro: lì non va niente
// finché il medico non la sceglie («Stampa su»). Con quattro, no.
const STA_COLLEGA = new Map();   // l'offerta → la risposta (una volta sola)
const STA_PIENE = `Sul PC ci sono già ${STA_MAX} stazioni: scollegane una (⋯ → Impostazioni), poi inquadra di nuovo il QR`;
function stazioneCollega(d) {
  const testo = typeof d.sta === "string" ? d.sta : "";
  const nome = corto(String(d.nome || "").trim(), 40);
  if (!STA_COLLEGA.has(testo)) {
    if (stmAttive().length >= STA_MAX) return Promise.resolve({ ok: false, errore: STA_PIENE });
    STA_COLLEGA.set(testo, stazioneCollegaOra(testo, nome).finally(() => setTimeout(() => STA_COLLEGA.delete(testo), 60e3)));
  }
  return STA_COLLEGA.get(testo);
}
// (fino alla 3.9x una stazione nuova prendeva il posto di quella collegata, e il medico lo confermava sul PC:
// adesso si aggiunge, e non c'è niente da confermare — la pagina iPhone non chiede più)
const stazioneChiesta = () => null;
const stazioneConferma = async () => ({ ok: false, errore: "La richiesta è scaduta: inquadra di nuovo il QR della stazione" });
// le stazioni collegate dal telefono (per «Scollega l'iPhone»: la pagina chiede se scollegare anche loro)
const stazioneDelTelefono = () => stmAttive().filter((c) => c.via === "telefono").map((c) => c.etichetta).join("» e «");
async function stazioneCollegaOra(testo, nomeQr) {
  const o = staOffertaDa(testo);
  if (!o) return { ok: false, errore: "Questo QR non è di una stazione di stampa" };
  if (o.scade < staOra()) return { ok: false, errore: "QR scaduto: sulla stazione ne compare uno nuovo, inquadra quello" };
  if (o.scade > staOra() + STA_OFFERTA_MAX + 60e3) return { ok: false, errore: "Questo QR non è di una stazione di stampa" };
  const host = await ponteIndirizzo().catch(() => "");
  if (!host) return { ok: false, errore: "Sul PC il ponte non è configurato" };
  const ab = await staChiaviAbbina(o.s);
  const e = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  const pubM = new Uint8Array(await crypto.subtle.exportKey("raw", e.publicKey)), pubTxt = PonteCripto.b64u(pubM);
  let risolvi;
  const risposta = new Promise((r) => { risolvi = r; });
  // (una presa per l'abbinamento, nella stanza dell'offerta: per il tempo del saluto)
  const p = new Presa("collega", { dati: async (b) => {
    try {
      const m = (await PonteCripto.apri(ab.stazione, b, PonteCripto.TIPO.SALUTO_PC)).dati;
      if (m && m.v === 1 && m.eco === pubTxt.slice(0, 22)) risolvi(m);
    } catch { /* non è per noi */ }
  } });
  // (la stazione nella stanza dell'abbinamento è una 3.87, e sa provare: la sua chiave la dà il medico, `a` — P1)
  await p.tieni(staUrl(host, ab.stanza, "medico", await PonteCripto.chiaviEntra(o.s), true), staOra() + STA_ATTESA.abbina + 10e3, true);
  // il saluto, ogni secondo e mezzo finché la stazione non risponde (il ripetitore non tiene niente)
  const fine = staOra() + STA_ATTESA.abbina;
  let m = null;
  while (!m && staOra() < fine) {
    if (p.su && p.pari) await p.manda(await PonteCripto.sigilla(ab.medico, PonteCripto.TIPO.SALUTO_TEL, 0, { v: 1, pub: pubTxt }));
    m = await Promise.race([risposta, staAttendi(1500).then(() => null)]);
  }
  await p.ferma();
  if (!m) return { ok: false, errore: "La stazione non risponde: tieni aperta la sua pagina, col QR, e riprova" };
  if (m.no) return { ok: false, errore: "Questo QR è già stato usato: sulla stazione ne compare uno nuovo" };
  if (stmAttive().length >= STA_MAX) return { ok: false, errore: STA_PIENE };
  const k = await PonteCripto.chiaveDa(await staChiaveK(e.privateKey, o.pub, o.s, pubM, o.pub));
  const nome = corto(String(m.nome || nomeQr || STA_NOME).replace(/\s+/g, " ").trim(), 40) || STA_NOME;
  const codice = await PonteCripto.codice(k), id = staId(), cassa = `${STA.coppia}.${id}`;
  // la presa: un nome che nessun'altra coppia usa (una scollegata che aspetta di dirlo, la più vecchia, lo lascia)
  const tutte = await PsaArchivio.stazioniLeggi({ tutte: true });
  let presa = STA_PRESE.find((n) => !tutte.some((c) => c.presa === n));
  if (!presa) {
    const vecchia = tutte.filter((c) => c.revoca || PsaArchivio.staScaduta(c)).sort((a, b) => (a.revoca || a.dal || 0) - (b.revoca || b.dal || 0))[0];
    if (!vecchia) return { ok: false, errore: STA_PIENE };
    await stmTogli(vecchia.id); await stmAvvia();
    presa = vecchia.presa || STA_PRESE[0];
  }
  await cassaScrivi(cassa, { id, k });
  const c = { id, nome, dal: staOra(), via: "telefono", codice, cassa, presa };
  await stmCambia((x) => { x[id] = c; });
  await stmAvvia();
  const x = stmDi(id);
  // il primo saluto con K: la stazione c'è, e ha la stessa chiave
  if (!x || !(await stmSessione(x, 10e3))) {
    // (la stazione può averla confermata lei: le si dice «scollegata» appena c'è)
    if (x) await stmSalva(x, { revoca: staOra() });
    await stmAvvia();
    return { ok: false, errore: "La stazione non ha confermato: riprova con un QR nuovo" };
  }
  stmNota(`${nome} collegata dal telefono alle ${staHhmm(staOra())}`);
  await stmScriviStato();
  // (due col nome uguale: il telefono suggerisce di dargliene uno suo — qui si chiamano «Infermeria 482»)
  const etichetta = stmEtichetta(x), doppio = etichetta !== nome;
  return { ok: true, dati: { nome, codice, ...(doppio ? { stessoNome: true, etichetta } : {}) } };
}
// «Rinomina» (le Impostazioni del PC, o il telefono: ⋯ → Dispositivi): il nome che il medico dà a una stazione,
// solo su questo PC (`alias`, 40 caratteri, testo semplice). Vale dappertutto da questa parte — il menu, il bottone
// dell'ordine, il telefono, il registro —; il suo nome (quello della sua pagina) resta sotto, e si aggiorna da sé.
// Vuoto: torna il suo. La stazione non lo sa. Una stazione che non è collegata a questo PC: no.
async function stazioneRinomina(id, testo) {
  const x = stmDi(typeof id === "string" ? id : "");
  if (!stmAttiva(x)) return { ok: false, errore: "Questa stazione non è collegata a questo PC" };
  const alias = PsaArchivio.staPulito(testo);
  const prima = stmEtichetta(x);
  if (alias) await stmSalva(x, { alias });
  else { const { alias: _via, ...resto } = x.coppia; x.coppia = resto; await stmCambia((m) => { if (!m[x.id]) return false; const { alias: _a, ...r } = m[x.id]; m[x.id] = r; }); }
  const etichetta = stmEtichetta(x);
  stmNota(alias ? `${prima} ora si chiama «${etichetta}» su questo PC` : `${prima}: torna il suo nome, «${etichetta}»`);
  await stmScriviStato();
  return { ok: true, dati: { id: x.id, etichetta, nome: x.coppia.nome || STA_NOME } };
}
// (3.98.5) «Rinomina» una stampante (il telefono: ⋯ → Dispositivi → Stampanti, comando `stampanteRinomina`; le Impostazioni
// del PC): il nome che il medico le dà, solo su questo PC — mai il suo nome in Windows, mai quale stampante si usa. Di una
// stazione (`sta`, il suo numero: nella sua coppia, `stAlias`) o di questo PC (senza `sta`: `stampa.alias`); `tipo` le
// etichette o l'A4; `stampante` il nome vero che chi chiede ha visto — se nel frattempo la stampante vera è cambiata, no
// (l'alias non passa mai a un'altra). Le regole del nome: quelle di stazioneRinomina (40 caratteri, testo semplice); vuoto, via.
// → { ok, dati: { tipo, stampante, alias, mostra } } | { ok: false, errore }
const STA_TIPO_PAROLE = { etichette: "delle etichette", a4: "A4" };
async function stampanteRinomina(d) {
  const o = d && typeof d === "object" ? d : {};
  const tipo = PsaArchivio.stTipo(o.tipo);
  if (!tipo) return { ok: false, errore: "Quale stampante? Etichette o A4" };
  const sta = typeof o.sta === "string" && o.sta ? o.sta : "";
  const x = sta ? stmDi(sta) : null;
  if (sta && !stmAttiva(x)) return { ok: false, errore: "Questa stazione non è collegata a questo PC" };
  const dove = x ? `«${stmEtichetta(x)}»` : "questo PC";
  let reale;
  if (x) {
    const s = x.coppia.stampanti;
    if (!s || typeof s !== "object") return { ok: false, errore: `${stmEtichetta(x)} non dice le sue stampanti: prima aggiorna PS Assist lì` };
    reale = PsaArchivio.stReale(s[tipo]);
  } else reale = PsaArchivio.stReale(((await chrome.storage.local.get("stampa").catch(() => ({}))).stampa || {})[tipo]);
  if (!reale) return { ok: false, errore: `Su ${dove} non c'è una stampante ${STA_TIPO_PAROLE[tipo]}` };
  const vista = PsaArchivio.stReale(o.stampante);
  if (vista && vista !== reale) return { ok: false, cambiata: true, errore: `La stampante ${STA_TIPO_PAROLE[tipo]} di ${dove} è cambiata: ora è «${reale}». Niente rinominato` };
  const alias = PsaArchivio.staPulito(o.nome);
  let prima = "";
  if (x) {
    prima = PsaArchivio.stAlias(x.coppia.stAlias, tipo, reale);
    const nuovo = PsaArchivio.stAliasMetti(x.coppia.stAlias, tipo, reale, alias);
    x.coppia = { ...x.coppia, stAlias: nuovo };
    await stmCambia((m) => { if (!m[x.id]) return false; m[x.id] = { ...m[x.id], stAlias: PsaArchivio.stAliasMetti(m[x.id].stAlias, tipo, reale, alias) }; });
  } else {
    const k = PsaArchivio.CHIAVE.stampaAlias;
    await PsaArchivio.cambia("local", k, (m) => { prima = PsaArchivio.stAlias(m, tipo, reale); return PsaArchivio.stAliasMetti(m, tipo, reale, alias); });
  }
  const ora = x ? PsaArchivio.stAlias(x.coppia.stAlias, tipo, reale) : PsaArchivio.stAlias((await chrome.storage.local.get(PsaArchivio.CHIAVE.stampaAlias))[PsaArchivio.CHIAVE.stampaAlias], tipo, reale);
  // (il Registro: il nome vero, sempre)
  stmNota(ora ? `${reale} (${tipo === "a4" ? "A4" : "etichette"}, ${x ? stmEtichetta(x) : "questo PC"}) ora si chiama «${ora}» su questo PC`
    : `${reale} (${tipo === "a4" ? "A4" : "etichette"}, ${x ? stmEtichetta(x) : "questo PC"}): ${prima ? "via il nome dato qui" : "niente nome dato qui"}`);
  await stmScriviStato();
  return { ok: true, dati: { tipo, stampante: reale, alias: ora, mostra: PsaArchivio.stMostra(reale, ora), ...(x ? { sta: x.id } : {}) } };
}
// (3.98.5) la stampante vera che una stazione ha usato (o detto) per un tipo di foglio: tenuta con la coppia
async function stmStampanteVista(x, tipo, nome) {
  const t = PsaArchivio.stTipo(tipo), n = PsaArchivio.stReale(nome);
  if (!x || !x.coppia || !t || !n) return;
  const s = x.coppia.stampanti && typeof x.coppia.stampanti === "object" ? x.coppia.stampanti : {};
  if (s[t] === n) return;
  await stmSalva(x, { stampanti: { ...s, [t]: n } });
  await stmScriviStato();
}
// La stazione ha scollegato questo PC
// (3.96.7) `tolta`: la Stampa Infermeria che si toglie da sola (all'ora scelta all'installazione) lo dice andandosene
// (infermeria-sw.js): l'unico segno esplicito che una stazione è stata disinstallata — resta qualche giorno nell'elenco
async function stmRevocata(x, tolta = false) {
  if (!x.coppia) return;
  const nome = stmEtichetta(x);
  x.presa.manda(await PonteCripto.sigilla(x.chiavi.salutoTel, PonteCripto.TIPO.SALUTO_TEL, 0, { v: 1, revocaVista: true }));
  if (tolta) await stmTolta(x.coppia, nome, "tolta");
  await stmTogli(x.id);
  stmNota(tolta ? `${nome} si è tolta da sola (all'ora scelta all'installazione)` : `${nome} ha scollegato questo PC`);
  await stmAvvia();
}
// --------------------------------------------- come stanno le stazioni (3.96.7)
// Per ⋯ → Dispositivi (sul telefono, e nelle Impostazioni di questo PC): la versione di ogni stazione, il suo ultimo
// aggiornamento e se è la Stampa Infermeria (li dice lei, nella risposta al saluto: stmSaluteDa), quando si è fatta
// sentire l'ultima volta (STA.sentite: la risposta al saluto, una risposta, la presa che arriva o se ne va — su disco al
// più ogni 5 minuti), e quelle che si sono tolte da sole da poco (STA.tolte). Niente di nuovo chiesto a nessuno: è
// quello che già passa. Si guarda e basta.
// dalla risposta al saluto: i campi della coppia che cambiano (niente, se niente è cambiato)
function stmSaluteDa(c, m) {
  const cambi = {};
  if (staVer(m.ver) && m.ver !== c.ver) cambi.ver = m.ver;
  const a = m.agg && typeof m.agg === "object" && staVer(m.agg.v) && Number.isFinite(m.agg.fa) && m.agg.fa >= 0
    ? { v: m.agg.v, ...(staVer(m.agg.da) ? { da: m.agg.da } : {}), quando: Math.round((staOra() - m.agg.fa) / 60e3) * 60e3, auto: m.agg.auto === true } : null;
  const prima = c.agg;
  if (a && !(prima && prima.v === a.v && prima.da === a.da && prima.auto === a.auto && Math.abs((prima.quando || 0) - a.quando) <= 2 * 60e3)) cambi.agg = a;
  if (typeof m.solo === "boolean" && m.solo !== c.solo) cambi.solo = m.solo;
  // (3.98.5) le sue stampanti, i nomi veri: per «Dispositivi» e i nomi che il medico dà loro (una stazione di prima non le dice)
  if (m.stampanti && typeof m.stampanti === "object") {
    const s = { etichette: PsaArchivio.stReale(m.stampanti.etichette), a4: PsaArchivio.stReale(m.stampanti.a4) };
    const p = c.stampanti || {};
    if (s.etichette !== (p.etichette || "") || s.a4 !== (p.a4 || "") || !c.stampanti) cambi.stampanti = s;
  }
  return cambi;
}
async function stmSentita(x, sempre = false) {
  const ora = staOra();
  if (!stmSentiteMem) stmSentiteMem = (await chrome.storage.local.get(STA.sentite).catch(() => ({})))[STA.sentite] || {};
  if (!sempre && ora - (stmSentiteMem[x.id] || 0) < STA_SENTITA_OGNI) return;
  stmSentiteMem = { ...stmSentiteMem, [x.id]: ora };
  // (solo le stazioni che ci sono: una tolta non tiene il suo posto)
  const ids = new Set(stm.stazioni.keys());
  for (const k of Object.keys(stmSentiteMem)) if (!ids.has(k)) delete stmSentiteMem[k];
  await chrome.storage.local.set({ [STA.sentite]: stmSentiteMem }).catch(() => {});
}
async function stmTolta(c, nome, come) {
  if (!c || !c.id) return;
  const ora = staOra(), ts = come === "scaduta" && Number.isFinite(c.fino) ? Math.min(ora, c.fino) : ora;
  await PsaArchivio.cambia("local", STA.tolte, (v) => {
    const l = (Array.isArray(v) ? v : []).filter((y) => y && y.id !== c.id && ora - (Number(y.ts) || 0) < STA_TOLTE_MS);
    return [{ id: c.id, nome: corto(String(nome || STA_NOME), 40), ts, come, ...(staVer(c.ver) ? { ver: c.ver } : {}), ...(typeof c.solo === "boolean" ? { solo: c.solo } : {}) }, ...l].slice(0, STA_TOLTE_MAX);
  }).catch(() => {});
}
async function stmTolte(ora = staOra()) {
  const v = (await chrome.storage.local.get(STA.tolte).catch(() => ({})))[STA.tolte];
  return (Array.isArray(v) ? v : []).filter((y) => y && typeof y === "object" && ora - (Number(y.ts) || 0) < STA_TOLTE_MS).slice(0, STA_TOLTE_MAX);
}
// per il telefono (ponte-sw.js, ponteDispositivo): `fa`, non l'ora — l'orologio del telefono non è questo
async function stmTolteTel() {
  const ora = staOra();
  return (await stmTolte(ora)).map((y) => ({ nome: y.nome, tolta: { come: y.come === "tolta" || y.come === "telefono" ? y.come : "scaduta", fa: Math.max(0, ora - y.ts) }, ...(staVer(y.ver) ? { ver: y.ver } : {}),
    ...(typeof y.solo === "boolean" ? { solo: y.solo } : {}) }));
}
// le altre cose di una stazione attiva, per il telefono (ponte-sw.js, ponteStazioniDi): `fa` e `tra`, mai un'ora
async function stmSaluteTel(id) {
  const ora = staOra(), x = stmDi(id), c = x && x.coppia;
  if (!c) return {};
  if (!stmSentiteMem) stmSentiteMem = (await chrome.storage.local.get(STA.sentite).catch(() => ({})))[STA.sentite] || {};
  const sentito = Math.max(Number(stmSentiteMem[id]) || 0, x.sentito || 0, x.presa.pari ? ora : 0);
  return { ...(staVer(c.ver) ? { ver: c.ver } : {}), ...(c.agg && staVer(c.agg.v) && Number.isFinite(c.agg.quando) ? { agg: { v: c.agg.v, ...(c.agg.da ? { da: c.agg.da } : {}), fa: Math.max(0, ora - c.agg.quando), auto: !!c.agg.auto } } : {}),
    ...(typeof c.solo === "boolean" ? { solo: c.solo } : {}), ...(sentito ? { sentitoFa: Math.max(0, ora - sentito) } : {}),
    ...(Number.isFinite(c.fino) && c.fino > ora ? { finoTra: c.fino - ora } : {}), ...(c.tieni === true ? { tieni: true } : {}) };
}
// «Scollega» sul PC: la chiave non vale più da subito; la stazione lo sa
// adesso, o appena si collega (finché non lo sa resta solo per dirglielo).
async function stmDiRevoca(x) {
  if (x.chiavi && x.presa.pari) x.presa.manda(await PonteCripto.sigilla(x.chiavi.salutoTel, PonteCripto.TIPO.SALUTO_TEL, 0, { v: 1, revoca: true }));
}
// `id`: quella. Una stazione di prima che se n'è andata senza dirlo (spenta, tolta da sé prima di dire `fino`)
// si scollega lo stesso, con un tocco: da qui non va più niente, e non tiene un posto dei quattro.
async function stmScollega(id) {
  const x = stmDi(id);
  if (!x || !x.coppia || x.coppia.revoca) return false;
  const nome = stmEtichetta(x);
  await stmSalva(x, { revoca: staOra() });
  stmFineSessione(x);
  stmNota(`${nome} scollegata da questo PC`);
  await stmDiRevoca(x);
  await stmScriviStato();
  return true;
}
// Le stazioni da scollegare, dal messaggio di una pagina: quella dell'`id`; quelle collegate dal telefono
// (`telefono`, dopo «Scollega l'iPhone»); senza niente, solo se ce n'è una sola (com'era).
async function stmScollegaDa(msg) {
  const l = stmAttive();
  const ids = typeof msg.id === "string" && msg.id ? [msg.id] : msg.telefono ? l.filter((c) => c.via === "telefono").map((c) => c.id) : l.length === 1 ? [l[0].id] : [];
  if (!ids.length) return l.length ? { ok: false, why: "Quale stazione? Scollegala dalla sua riga" } : { ok: true };
  for (const id of ids) await stmScollega(id);
  return { ok: true };
}
// (3.96.9) «Disinstalla» una Stampa Infermeria dal telefono (⋯ → Dispositivi; ponte-sw.js, `stazioneDisinstalla`): la domanda
// alla stazione, nel suo canale cifrato (la chiave K della coppia: solo questo PC la può fare). Prima `disinstalla` — la
// stazione dice subito di sì (o «Comando sconosciuto»: una stazione di prima; o di no: un PC intero che fa da stazione) e
// comincia da sé —, poi `disinstallaEsito`: i suoi passi, quando li ha fatti, prima di togliersi da Chrome. Da qui la si
// toglie dall'elenco appena ha detto di sì (si toglie lei, comunque vada dopo), ricordata «disinstallata dal telefono»
// qualche giorno (STA.tolte, come quelle che si tolgono da sole). → { ok, dati: { nome }, poi } — `poi()`: i suoi passi
// (null se non li ha detti in tempo) — o { ok: false, errore, spenta?, vecchia? }.
const STA_DIS_ESITO = 100e3;   // la stazione finisce un foglio in stampa (al più un minuto), l'aiutante, i dati
async function stmDisinstalla(id) {
  const x = stmDi(typeof id === "string" ? id : "");
  if (!stmAttiva(x)) return { ok: false, errore: "Questa stazione non è più collegata a questo PC" };
  const nome = stmEtichetta(x);
  const spenta = { ok: false, spenta: true, errore: `«${nome}» è spenta: si può disinstallare solo quando è accesa` };
  let s = await stmSessione(x);
  // (una sessione che non si sente da un po': prima alla prova, come per un foglio — stazioneSonda)
  if (s && staOra() - x.sentito > STA_ATTESA.fresco && !(await stmChiedi(x, s, { cmd: "esito", rq: "sondaviva" }, STA_ATTESA.vivo))) { stmFineSessione(x); s = await stmSessione(x); }
  if (!s) return spenta;
  const r = await stmChiedi(x, s, { cmd: "disinstalla" }, STA_ATTESA.esito);
  if (!r) return { ok: false, errore: `«${nome}» non ha risposto: niente fatto, riprova` };
  if (!r.ok) return { ok: false, errore: corto(String(r.errore || "Non riuscito sulla stazione"), 160), ...(/sconosciuto/i.test(String(r.errore)) ? { vecchia: true } : {}) };
  const c = x.coppia;
  stmNota(`${nome}: disinstallata dal telefono`);
  const poi = async () => {
    const e = await stmChiedi(x, s, { cmd: "disinstallaEsito" }, STA_DIS_ESITO).catch(() => null);
    await stmTolta(c, nome, "telefono");
    await stmTogli(x.id);
    await stmAvvia();
    return e && e.ok && e.dati && e.dati.passi && typeof e.dati.passi === "object" ? e.dati.passi : null;
  };
  return { ok: true, dati: { nome }, poi };
}

// ======================================================== la stazione
const stz = {
  qui: null, k: null, chiavi: null, chiaviDi: "", host: "",
  sessione: null, attesa: null,   // come il PC del ponte: la sessione, e quella nuova che aspetta il primo messaggio
  offerta: null,                  // { pub, s, scade, priv, ab, usata? }
  inCorso: new Map(),             // rq → i pezzi arrivati (in memoria, solo finché il foglio non parte)
  stampa: new Map(),              // rq → il foglio che sta stampando adesso
  chiusa: "",                     // il perché, se non prende più fogli nuovi (la Stampa Infermeria che si toglie: infermeria-sw.js)
  ripartito: 0,
  fila: Promise.resolve(),
};
stz.presa = new Presa("stazione", {
  dati: (b) => { stz.fila = stz.fila.then(() => staCaricato).then(() => stzRicevi(b)).catch(() => {}); },
  pari: (si) => { stzScriviStato(); if (si && stz.qui && stz.qui.revoca) stzDiRevoca().catch(() => {}); },
  stato: () => stzScriviStato(),
});
stz.abbina = new Presa("abbina", { dati: (b) => { stz.fila = stz.fila.then(() => staCaricato).then(() => stzAbbina(b)).catch(() => {}); } });
// Quando la stazione sta sul ponte: con una scheda del gestionale aperta su
// questo PC (non sulla pagina d'accesso), con la sua pagina aperta, o con un
// foglio in arrivo; e due minuti dopo. Fuori turno, a gestionale chiuso, niente
// presa: il PC del medico dice «Infermeria non risponde» e stampa da sé, o lo propone.
// Nella build «Stampa Infermeria» (solo stazione) invece SEMPRE, finché Chrome è aperto e la stazione è
// collegata: è il suo lavoro. Una presa sola e lunga, nel documento fuori schermo; il battito lo risponde
// il ripetitore da sé (niente risvegli), e un service worker che riparte la ritrova com'è (Presa.servi).
const staSempre = () => typeof self !== "undefined" && self.PSA_SOLO_STAZIONE === true;
const stzUso = { pagina: 0 };
async function stzPagina() {
  const url = chrome.runtime.getURL("stazione.html");
  try {
    const c = await chrome.runtime.getContexts?.({ contextTypes: ["TAB"] });
    if (Array.isArray(c)) return c.some((x) => String(x.documentUrl || "").startsWith(url));
  } catch { /* Chrome vecchio */ }
  // (prima di Chrome 116: le pagine dell'estensione sono client del service worker)
  try {
    const l = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (Array.isArray(l)) return l.some((x) => String(x.url || "").startsWith(url));
  } catch { /* nemmeno questo */ }
  // (se no: la pagina che ha chiesto lo stato da meno di 10 minuti)
  return staOra() - stzUso.pagina < 10 * 60e3;
}
const stzLavora = () => stz.inCorso.size > 0 || stz.stampa.size > 0;
const stzFilaServe = { p: Promise.resolve() };
const stzAssicura = (subito = false) => staInFila(stzFilaServe, async () => {
  if (!stz.qui || !stz.host || !stz.chiavi) return stz.presa.ferma();
  const fine = staSempre() || await stzPagina() || await staGestionale() ? Infinity : stzLavora() ? staOra() + STA_LAVORO_MAX : 0;
  await stz.presa.servi(staUrl(stz.host, stz.chiavi.stanza, "stazione", stz.entra), fine, subito);
});
// l'offerta del QR, via dalla cassa (e da storage.session, dove la teneva la 3.86 con la chiave privata in JWK)
const staOffertaVia = () => Promise.all([cassaTogli(STA.offerta).catch(() => {}), chrome.storage.session.remove(STA.offerta).catch(() => {})]);
const stzAttiva = () => !!stz.qui && !stz.qui.revoca;
// (il nome che il medico vede, scelto sulla pagina della stazione; senza: «Infermeria» per la Stampa Infermeria, e per un
// PC con PS Assist intera che fa anche da stazione il nome di quel PC (quello della sua pagina iPhone), se no «Altro PC»)
const stzNome = async () => {
  const o = await chrome.storage.local.get([STA.nome, "ponte.nomePc"]);
  const pc = staSempre() ? "" : corto(String(o["ponte.nomePc"] || "").replace(/\s+/g, " ").trim(), 40);
  return corto(String(o[STA.nome] || "").trim(), 40) || (staSempre() ? STA_NOME : pc || "Altro PC");
};
const stzStampanti = async () => (await chrome.storage.local.get("stampa")).stampa || {};
async function stzScriviStato() {
  const q = stzAttiva() ? stz.qui : null, o = stz.offerta;
  const offerta = !q && o && !o.usata && o.scade > staOra() && stz.host
    ? { qr: `${stz.host}/ponte/#sta=${PonteCripto.b64u(o.pub)}.${PonteCripto.b64u(o.s)}.${o.scade}&nome=${encodeURIComponent(await stzNome())}`, codice: o.codice, scade: o.scade } : null;
  const s = { qui: q ? { dal: q.dal, codice: q.codice, conferma: !!q.conferma, pc: stz.presa.pari, su: !!stz.presa.su } : null, offerta, host: !!stz.host, nome: await stzNome() };
  const firma = JSON.stringify(s);
  if (firma !== stzScritto) { stzScritto = firma; await staSess({ [STA.stato]: s }).catch(() => { stzScritto = ""; }); }
  return s;
}
let stzScritto = "";
// `serve`: come stmAvvia (senza, il service worker che riparte: la presa resta com'è)
let stzFilaAvvio = Promise.resolve();
const stzAvvia = (serve = true) => (stzFilaAvvio = stzFilaAvvio.then(() => stzAvviaOra(serve), () => stzAvviaOra(serve)));
async function stzAvviaOra(serve = true) {
  stz.host = await ponteIndirizzo().catch(() => "");
  let q;
  try { q = (await chrome.storage.local.get(STA.qui))[STA.qui] || null; } catch { staNonRisponde("stz", stzAvvia); return; }
  const via = async () => { await chrome.storage.local.remove(STA.qui); await cassaTogli(STA.qui).catch(() => {}); };
  if (q && q.revoca && staOra() - q.revoca > STA_REVOCA_MAX) { await via(); q = null; }
  // collegata ma mai confermata (il PC non ha salutato), e l'offerta è finita: non vale
  if (q && !q.conferma && !q.revoca && !(stz.offerta && stz.offerta.scade + 60e3 > staOra())) { await via(); q = null; }
  if (q && (stz.chiaviDi !== q.id || typeof q.k === "string")) {
    try {
      q = await staMigra(STA.qui, q);
      const k = await staChiave(STA.qui, q);
      if (!k) throw new Error("stazione senza chiave");
      stz.k = k;
      stz.chiavi = await PonteCripto.chiaviCoppia(k);
      stz.entra = await PonteCripto.chiaviEntra(k);
      stz.chiaviDi = q.id;
      stz.sessione = null; stz.attesa = null;
    } catch (e) {
      if (!(e && e.manca)) { staNonRisponde("stz", stzAvvia); return; }   // (P2-5: com'era, e si riprova)
      await chrome.storage.local.remove(STA.qui).catch(() => {});
      q = null;
    }
  }
  stz.qui = q;
  if (!q) { stz.k = null; stz.chiavi = null; stz.chiaviDi = ""; stz.entra = null; stz.sessione = null; stz.attesa = null; }
  const vale = serve || fuoriRipiego() || staSempre();
  if (!q || !stz.host) await stz.presa.ferma();
  else if (vale) await stzAssicura();
  // l'offerta: finché vale e nessun PC l'ha presa, la sua stanza resta aperta (fino alla sua scadenza: la chiude la presa)
  const o = stz.offerta;
  if (o && o.scade <= staOra()) { stz.offerta = null; await staOffertaVia(); }
  if (!stz.offerta || !stz.host || (q && q.conferma)) await stz.abbina.ferma();
  else if (vale) await stz.abbina.tieni(staUrl(stz.host, stz.offerta.ab.stanza, "stazione", stz.offerta.entra), stz.offerta.scade);
  staSveglia();
  await stzScriviStato();
}
// Un QR nuovo (la pagina della stazione lo chiede): una chiave ECDH nuova e un
// numero casuale, per cinque minuti e per un PC solo. La chiave privata sta
// nella cassa (cassa.js), non estraibile, finché vale — mai in storage.session,
// che gli script delle pagine leggono.
async function stzOfferta() {
  if (stzAttiva()) return stzScriviStato();
  const o = stz.offerta;
  if (o && !o.usata && o.scade - staOra() > 60e3) return stzScriviStato();
  const e = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", e.publicKey)), s = PonteCripto.casuale(16);
  const nuova = { pub, s, scade: staOra() + STA_OFFERTA_MAX, priv: e.privateKey, ab: await staChiaviAbbina(s), codice: await staCodiceOfferta(s, pub), entra: await PonteCripto.chiaviEntra(s) };
  stz.offerta = nuova;
  await cassaScrivi(STA.offerta, { pub, s, scade: nuova.scade, priv: e.privateKey });
  await chrome.storage.session.remove(STA.offerta).catch(() => {});
  await stzAvvia();
  return stzScriviStato();
}
// (il service worker si è riavviato mentre il QR era sullo schermo)
async function stzRiprendiOfferta() {
  await chrome.storage.session.remove(STA.offerta).catch(() => {});   // (la 3.86 la teneva lì, con la chiave privata: via)
  const x = await cassaLeggi(STA.offerta).catch(() => null);
  if (!x || x.scade <= staOra() || stz.offerta) return;
  try {
    const pub = new Uint8Array(x.pub), s = new Uint8Array(x.s);
    stz.offerta = { pub, s, scade: x.scade, priv: x.priv, ab: await staChiaviAbbina(s), codice: await staCodiceOfferta(s, pub), entra: await PonteCripto.chiaviEntra(s) };
  } catch { await staOffertaVia(); }
}
// Nella stanza dell'abbinamento: il PC del medico manda la sua chiave
// pubblica (cifrata con la chiave da `s`). Il primo vince; lo stesso PC che
// rimanda il saluto ha la stessa risposta; un altro, «già usata».
async function stzAbbina(b) {
  const o = stz.offerta;
  if (!o || o.scade <= staOra()) return;
  let m;
  try { m = (await PonteCripto.apri(o.ab.medico, b, PonteCripto.TIPO.SALUTO_TEL)).dati; } catch { return; }
  if (!m || m.v !== 1 || typeof m.pub !== "string") return;
  let pubM;
  try { pubM = PonteCripto.daB64u(m.pub); } catch { return; }
  if (pubM.length !== 65 || pubM[0] !== 4) return;
  const rispondi = async (x) => stz.abbina.manda(await PonteCripto.sigilla(o.ab.stazione, PonteCripto.TIPO.SALUTO_PC, 0, { v: 1, eco: m.pub.slice(0, 22), ...x }));
  if (o.usata) return rispondi(o.usata === m.pub ? { nome: await stzNome() } : { no: "usata" });
  if (stzAttiva() && stz.qui.conferma) return rispondi({ no: "usata" });
  let k;
  try { k = await PonteCripto.chiaveDa(await staChiaveK(o.priv, pubM, o.s, pubM, o.pub)); } catch { return; }
  o.usata = m.pub;
  const id = staId();
  await cassaScrivi(STA.qui, { id, k });
  await chrome.storage.local.set({ [STA.qui]: { id, dal: staOra(), codice: await PonteCripto.codice(k), conferma: false } });
  await rispondi({ nome: await stzNome() });
  await stzAvvia();
}
async function stzRicevi(b) {
  if (!stz.chiavi) return;
  const h = PonteCripto.leggiTestata(b);
  if (h && h.tipo === PonteCripto.TIPO.SALUTO_TEL) return stzSaluto(b);
  if (h && h.tipo === PonteCripto.TIPO.DATI_TEL) return stzDati(b);
}
const stzSalutoPc = async (x) => stz.presa.manda(await PonteCripto.sigilla(stz.chiavi.salutoPc, PonteCripto.TIPO.SALUTO_PC, 0, { v: 1, ...x }));
async function stzSaluto(b) {
  let m;
  try { m = (await PonteCripto.apri(stz.chiavi.salutoTel, b, PonteCripto.TIPO.SALUTO_TEL)).dati; } catch { return; }
  if (!m || m.v !== 1) return;
  if (m.revoca) {   // il PC ha scollegato questa stazione
    await stzMappaTogli();
    await stzSalutoPc({ revocaVista: true });
    await chrome.storage.local.remove(STA.qui);
    await cassaTogli(STA.qui).catch(() => {});
    await stzAvvia();
    return;
  }
  if (m.revocaVista) { if (stz.qui && stz.qui.revoca) { await chrome.storage.local.remove(STA.qui); await cassaTogli(STA.qui).catch(() => {}); await stzAvvia(); } return; }
  if (typeof m.n !== "string") return;
  if (stz.qui && stz.qui.revoca) return stzSalutoPc({ eco: m.n, revoca: true });
  let nTel;
  try { nTel = PonteCripto.daB64u(m.n); } catch { return; }
  if (nTel.length !== 16) return;
  // il primo saluto con K: il PC ha la stessa chiave, l'abbinamento è fatto
  if (!stz.qui.conferma) {
    stz.qui = { ...stz.qui, conferma: true };
    await chrome.storage.local.set({ [STA.qui]: stz.qui });
    stz.offerta = null;
    await staOffertaVia();
    stz.abbina.ferma();
  }
  const nPc = PonteCripto.casuale(16);
  stz.attesa = { canale: PonteCripto.canalePc(await PonteCripto.chiaviSessione(stz.k, nTel, nPc)), n: m.n };
  // (il numero del saluto: se il service worker riparte, il «riparti» porta questo — vale solo per questa sessione)
  stz.ultimoN = m.n;
  await staSess({ [STA.ultimo]: m.n }).catch(() => {});   // (detto da staSess, che ha già fatto posto e riprovato: stz.ultimoN resta in memoria)
  // `entra`: questa stazione sa provare l'entrata nella stanza (3.87): il PC del medico le dà la sua chiave
  // `fino`: quando questa stazione si toglie da sola (la Stampa Infermeria, alle 20:30 scelte all'installazione:
  // infermeria-sw.js) — il PC del medico la toglie dal suo elenco da sé, anche se allora non la sente; (3.99.4) `tieni`: resta installata
  const fino = typeof infFino === "function" ? await infFino().catch(() => 0) : 0;
  // (3.96.7) e come sta: la versione, l'ultimo aggiornamento, se è la Stampa Infermeria (stzSalute) — ⋯ → Dispositivi
  await stzSalutoPc({ n: PonteCripto.b64u(nPc), eco: m.n, nome: await stzNome(), entra: 1, ...(Number.isSafeInteger(fino) && fino > 0 ? { fino } : {}), ...(fino === Infinity ? { tieni: true } : {}), ...(await stzSalute()) });
  await stzScriviStato();
}
async function stzDati(b) {
  if (stz.sessione) {
    try { stzComando(stz.sessione, await stz.sessione.canale.decifra(b)); return; }
    catch (e) { if (e.codice === "ripetuto") return; }
  }
  if (stz.attesa) {
    try {
      const d = await stz.attesa.canale.decifra(b);
      stz.sessione = stz.attesa; stz.attesa = null;
      stzComando(stz.sessione, d);
      return;
    } catch { /* né l'una né l'altra */ }
  }
  // una sessione che qui non c'è più (il service worker si è riavviato): il PC ne apre un'altra
  // (con il numero dell'ultimo saluto: il PC lo accetta solo per quella sessione — un «riparti» ripetuto più tardi non ferma niente)
  if (!stz.sessione && !stz.attesa && staOra() - stz.ripartito > 2000) {
    stz.ripartito = staOra();
    const eco = stz.ultimoN || (await chrome.storage.session.get(STA.ultimo).catch(() => ({})))[STA.ultimo] || "";
    stzSalutoPc({ riparti: true, ...(eco ? { eco } : {}) });
  }
}
// Solo questi: un pezzo di un foglio, e com'è andato un foglio; «Disinstalla»; (3.99.3) la mappa condivisa.
async function stzComando(s, d) {
  if (!d || typeof d !== "object" || !Number.isSafeInteger(d.id) || typeof d.cmd !== "string") return;
  let r;
  try {
    r = d.cmd === "stampa" ? await stzStampa(d) : d.cmd === "esito" ? await stzEsito(d)
      : d.cmd === "disinstalla" ? stzDisinstalla() : d.cmd === "disinstallaEsito" ? await stzDisinstallaEsito()
      : d.cmd === "mappa" ? await stzMappaRicevi(d) : { ok: false, errore: "Comando sconosciuto" };
  }
  catch (e) { r = { ok: false, errore: corto(e && e.message || e, 120) }; }
  // (`poi`: quello che comincia solo DOPO che la risposta è partita — «Disinstalla»)
  const poi = r && typeof r.poi === "function" ? r.poi : null;
  if (poi) delete r.poi;
  if (stz.sessione !== s) return;
  await stz.presa.manda(await s.canale.cifra({ re: d.id, ...r }));
  if (poi) poi();
}
// (3.96.9) «Disinstalla» dal telefono, attraverso il PC del medico (il solo che ha la chiave di questa sessione): solo la
// Stampa Infermeria — un PC con PS Assist intera che fa da stazione ha il suo telefono, e si disinstalla da lì. Il sì parte
// per primo; poi i passi (disinstalla-sw.js: il registro, l'aiutante, i dati, Chrome), finito un foglio in stampa (al più
// STZ_DIS_FOGLIO), senza prendere fogli nuovi. Prima di togliersi da Chrome aspetta che il PC del medico abbia avuto i passi
// (`disinstallaEsito`), al più STZ_DIS_DETTO; poi via comunque.
const STZ_DIS_FOGLIO = 60e3, STZ_DIS_DETTO = 20e3;
let stzDis = null;   // { pronti: Promise<passi>, detto() } la disinstallazione cominciata
function stzDisinstalla() {
  if (!staSempre() || typeof disSgombera !== "function") return { ok: false, errore: "Questa postazione è un PC con PS Assist intera: si disinstalla dal suo telefono" };
  if (stzDis) return { ok: true, dati: { gia: true } };
  let pronti, detto;
  const x = { pronti: new Promise((r) => { pronti = r; }), dettoP: new Promise((r) => { detto = r; }) };
  x.detto = detto;
  stzDis = x;
  stz.chiusa = "la stazione si sta disinstallando (dal telefono del medico): qui non si stampa più";
  try { if (typeof infInCorso !== "undefined") infInCorso = x.pronti; } catch { /* (la Stampa Infermeria: niente sgombero delle 20:30 intanto) */ }
  return { ok: true, dati: { ricevuto: true }, poi: () => {
    (async () => {
      const fino = staOra() + STZ_DIS_FOGLIO;
      while ((stz.stampa.size || stz.inCorso.size) && staOra() < fino) await staAttendi(1e3);
      // (il segno dello sgombero (le 20:30): un service worker che riparte a metà si toglie da sé — infermeria-sw.js)
      const segno = async () => { try { await chrome.storage.local.set({ "infermeria.tolta": staOra() }); } catch { /* niente */ } };
      await segno();
      await disSgombera({
        // (3.99.3) la Stampa Infermeria con la Tabella esami: anche quello che ha messo nel sito del gestionale
        pagine: typeof self !== "undefined" && self.PSA_INFERMERIA === true,
        ultima: async (passi) => {
          await segno();
          pronti(passi);
          await Promise.race([x.dettoP, staAttendi(STZ_DIS_DETTO)]);
        },
      });
    })().catch(() => {});
  } };
}
async function stzDisinstallaEsito() {
  const x = stzDis;
  if (!x) return { ok: false, errore: "Nessuna disinstallazione in corso" };
  const passi = await Promise.race([x.pronti, staAttendi(STZ_DIS_FOGLIO + 40e3).then(() => null)]);
  // (partita la risposta, la stazione si toglie: stzComando, `poi`)
  return passi ? { ok: true, dati: { passi }, poi: () => x.detto() } : { ok: false, errore: "La stazione non ha finito in tempo", poi: () => x.detto() };
}
const stzRqValido = (rq) => (typeof rq === "string" && /^[\w-]{8,48}$/.test(rq) && !(rq in Object.prototype) ? rq : "");
let stzFilaRq = Promise.resolve();
const stzRqTutti = async () => (await chrome.storage.local.get(STA.rq))[STA.rq] || {};
// (questa può fallire, e chi stampa lo deve sapere: ma un guasto non ferma i fogli dopo)
function stzRqScrivi(rq, x) {
  const p = stzFilaRq.then(async () => {
    const t = await stzRqTutti();
    t[rq] = x;
    const tieni = Object.entries(t).filter(([, v]) => staOra() - (v.ts || 0) < 24 * 3600e3).sort((a, b) => (a[1].ts || 0) - (b[1].ts || 0)).slice(-200);
    await chrome.storage.local.set({ [STA.rq]: Object.fromEntries(tieni) });
  });
  stzFilaRq = p.catch(() => {});
  return p;
}
async function stzEsito(d) {
  const rq = stzRqValido(d.rq);
  if (!rq) return { ok: false, errore: "Foglio senza numero" };
  if (stz.stampa.has(rq)) return { ok: true, dati: await stz.stampa.get(rq) };
  const x = (await stzRqTutti())[rq];
  if (!x) return { ok: true, dati: { nessuno: true } };
  if (x.fase === "stampo") return { ok: true, dati: { esito: "sconosciuto", why: "la stazione si è riavviata mentre stampava", fatto: true } };
  return { ok: true, dati: { ...x, fatto: true } };
}
async function stzStampa(d) {
  const male = { ok: false, errore: "il foglio non è arrivato bene" };
  const rq = stzRqValido(d.rq), tipo = d.tipo === "etichette" || d.tipo === "etichetta" ? "etichette" : "a4";   // (un'etichetta qualunque: all'etichettatrice)
  const copie = Number.isInteger(d.copie) && d.copie >= 1 && d.copie <= 10 ? d.copie : 1;
  const { i, n, size, b } = d;
  if (!rq || ![i, n, size].every(Number.isSafeInteger) || i < 0 || n < 1 || n > 80 || i >= n || size < 1 || size > STAMPA_PDF_MAX || typeof b !== "string") return male;
  // già arrivato (la risposta si era persa): com'è andata, e niente seconda stampa
  const gia = stz.stampa.has(rq) || (await stzRqTutti())[rq];
  if (gia) return stzEsito(d);
  if (i === 0) {
    let testa = "";
    try { testa = atob(b.slice(0, 8)); } catch { /* sotto */ }
    if (!testa.startsWith("%PDF")) return { ok: false, errore: "non è un PDF: niente stampato" };
    if (stz.chiusa) return { ok: false, errore: stz.chiusa };
    const s = await stzStampanti();
    if (!s[tipo]) return { ok: false, errore: `qui manca la stampante ${tipo === "etichette" ? "delle etichette" : "A4"}: sceglila nella pagina della stazione` };
    stz.inCorso.set(rq, { n, size, tipo, copie, parti: [], lun: 0 });
    while (stz.inCorso.size > 4) stz.inCorso.delete(stz.inCorso.keys().next().value);
  }
  const c = stz.inCorso.get(rq);
  if (!c || c.n !== n || c.size !== size || c.parti.length !== i || b.length > STA_PEZZO || (i < n - 1 && b.length % 4)
    || !/^[A-Za-z0-9+/]*={0,2}$/.test(b) || (c.lun += b.length) > Math.ceil(STAMPA_PDF_MAX / 3) * 4 + 4) { stz.inCorso.delete(rq); return male; }
  c.parti.push(b);
  if (i < n - 1) return { ok: true, dati: { i } };
  stz.inCorso.delete(rq);
  const pdf = c.parti.join("");
  c.parti = null;
  if (staMisura(pdf) !== size) return male;
  const p = stzStampaOra(rq, c, pdf);
  stz.stampa.set(rq, p);
  try { return { ok: true, dati: await p }; }
  finally { stz.stampa.delete(rq); if (!stzLavora()) stzAssicura().catch(() => {}); }   // (stampato: i due minuti cominciano da qui)
}
// le pagine del PDF, a occhio (niente di più: per «Ultimi fogli»)
function stzPagine(pdf) {
  try { return (atob(pdf).match(/\/Type\s*\/Page(?![s\w])/g) || []).length; } catch { return 0; }
}
async function stzStampaOra(rq, c, pdf) {
  const s = await stzStampanti();
  await stzRqScrivi(rq, { fase: "stampo", ts: staOra() });   // PRIMA di darlo all'aiutante: dopo un riavvio, «sconosciuto»
  // (l'etichetta del paziente: girata solo se la prova su QUESTA etichettatrice è confermata; se no «fallito», e il perché va al PC del medico)
  const r = await stampaPdf(c.tipo, pdf, s[c.tipo], ruotaDi(s), c.copie, altaDi(s));
  const e = { fase: "fatto", esito: r.esito, stampante: corto(r.stampante, 80), why: corto(r.why || "", 200), copie: r.ok ? r.copie || 1 : c.copie, ts: staOra() };
  // (dopo la stampa una scrittura che fallisce non cambia com'è andata: resta «stampo», e rimandato dice «sconosciuto»)
  await stzRqScrivi(rq, e).catch(() => {});
  // («Ultimi fogli»: leggi, aggiungi, scrivi nella fila della chiave — due fogli insieme non se ne perdono uno)
  const u = { ts: e.ts, tipo: c.tipo, pagine: stzPagine(pdf), copie: c.copie, esito: e.esito, stampante: e.stampante };
  await PsaArchivio.cambia("local", STA.lavori, (l) => [...(Array.isArray(l) ? l : []), u].slice(-30)).catch(() => {});
  if (typeof annUso === "function") annUso();   // (la stazione si usa: l'annuncio al registro, se è ora — registro-sw.js)
  return e;
}
// «Scollega» sulla stazione: da subito non riceve più niente; il PC lo sa adesso, o appena c'è
// (3.96.7) `tolta`: la Stampa Infermeria che si toglie da sola (infermeria-sw.js: `stz.chiusa`) — il PC del medico la ricorda come
// «disinstallata», qualche giorno; uno «Scollega» qualunque no
async function stzDiRevoca() {
  if (stz.chiavi && stz.presa.pari) await stzSalutoPc({ revoca: true, ...(stz.chiusa ? { tolta: true } : {}) });
}
// (3.96.7) Come sta questa stazione, nella risposta al saluto del PC del medico (per ⋯ → Dispositivi, sul telefono e nelle
// sue Impostazioni): la versione di PS Assist, l'ultimo aggiornamento (aggiorna.js: `fa`, non l'ora — l'orologio del PC
// del medico non è questo) e se è la Stampa Infermeria (`solo`: si toglie da sola) o un PC intero che fa da stazione.
async function stzSalute() {
  let ver = "";
  try { ver = String(chrome.runtime.getManifest().version || ""); } catch { /* niente */ }
  const k = PsaArchivio.CHIAVE.aggiornaUltima;
  const u = (await chrome.storage.local.get(k).catch(() => ({})))[k];
  const agg = u && typeof u === "object" && staVer(ver) && u.v === ver && Number.isFinite(u.quando)
    ? { v: ver, ...(staVer(u.da) && u.da !== ver ? { da: u.da } : {}), fa: Math.max(0, staOra() - u.quando), auto: u.auto !== false } : null;
  // (3.98.5) e le sue due stampanti, i nomi veri (le scelte della sua pagina): il medico vede quali sono, e può dar loro un nome suo
  const s = await stzStampanti().catch(() => ({}));
  const st = { etichette: PsaArchivio.stReale(s.etichette), a4: PsaArchivio.stReale(s.a4) };
  return { ...(staVer(ver) ? { ver } : {}), ...(agg ? { agg } : {}), solo: typeof self !== "undefined" && !!self && self.PSA_SOLO_STAZIONE === true, stampanti: st };
}
async function stzScollega() {
  if (!stz.qui) { stz.offerta = null; await staOffertaVia(); return stzAvvia(); }
  if (!stz.qui.conferma) { await chrome.storage.local.remove(STA.qui); return stzAvvia(); }
  if (stz.qui.revoca) return;
  stz.qui = { ...stz.qui, revoca: staOra() };
  await chrome.storage.local.set({ [STA.qui]: stz.qui });
  await stzMappaTogli();
  stz.sessione = null; stz.attesa = null;
  await stzDiRevoca();
  await stzAvvia();
}

// ============================================================= il puntino
// Sull'icona nella barra, un puntino rosso (il badge più piccolo che Chrome
// disegna: un solo spazio) — e solo quando serve: un foglio non stampato
// (fallito, o esito sconosciuto) dopo l'ultima occhiata, anche se dopo ne sono
// usciti altri bene, o l'aiutante di stampa non risponde. I fogli arrivati e
// stampati bene non dicono niente: la carta si vede. Si spegne quando si apre
// la pagina della stazione o il popup (`visto`); un problema nuovo lo
// riaccende. Solo su una stazione collegata. Niente notifiche di Windows,
// nessun permesso in più.
const STA_AIUTANTE_OGNI = 30 * 60e3;
async function stzPuntino() {
  if (!chrome.action || !chrome.action.setBadgeText) return;
  const o = await chrome.storage.local.get([STA.qui, STA.lavori, STA.visto]);
  const a = (await chrome.storage.session.get(STA.aiutante))[STA.aiutante];
  const q = o[STA.qui];
  let ko = 0;
  if (q && q.conferma && !q.revoca) {
    for (const u of o[STA.lavori] || []) if (u.esito === "fallito" || u.esito === "sconosciuto") ko = Math.max(ko, u.ts || 0);
    if (a && a.ko) ko = Math.max(ko, a.ts || 0);
  }
  const rosso = ko > (o[STA.visto] || 0);
  await chrome.action.setBadgeBackgroundColor({ color: "#B3261E" });
  await chrome.action.setBadgeText({ text: rosso ? " " : "" });
}
let stzPuntinoFila = Promise.resolve();
const stzPuntinoOra = () => (stzPuntinoFila = stzPuntinoFila.then(stzPuntino, stzPuntino).catch(() => {}));
// L'aiutante di stampa c'è? Una prova ogni mezz'ora, solo su una stazione collegata e mai a un foglio in mezzo.
async function stzAiutante(forza) {
  if (!stzAttiva() || !stz.qui.conferma || stz.stampa.size || stz.inCorso.size) return;
  const a = (await chrome.storage.session.get(STA.aiutante))[STA.aiutante];
  if (!forza && a && staOra() - (a.ts || 0) < STA_AIUTANTE_OGNI) return;
  const p = await ospite({ t: "ping" }, 20e3);
  await staSess({ [STA.aiutante]: { ko: !p.ok, ts: staOra() } });
}
chrome.storage.onChanged.addListener((ch, area) => {
  if ((area === "local" && (ch[STA.qui] || ch[STA.lavori] || ch[STA.visto])) || (area === "session" && ch[STA.aiutante])) stzPuntinoOra();
});
chrome.action?.onClicked?.addListener(() => { chrome.tabs.create({ url: chrome.runtime.getURL("stazione.html") }).catch(() => {}); });   // (senza popup: la build intera)

// ============================================================= in comune
// Svegli, finché il service worker è sveglio: le scadenze (un'offerta finita).
// Le prese le batte e le chiude il documento fuori schermo, anche mentre lui
// dorme; un cambiamento le apre (staCambio). Nel ripiego (le prese qui, come
// fino alla 3.86) anche una sveglia di Chrome ogni minuto finché c'è qualcosa
// da tenere aperto, e una chiamata all'API che lo tiene sveglio; se no la
// sveglia di prima (della 3.86, che resta dopo un aggiornamento) si toglie.
function staSveglia() {
  if (!chrome.alarms) return;
  const serve = fuoriRipiego() && (stm.stazioni.size > 0 || !!stz.qui || !!stz.offerta);
  if (serve) chrome.alarms.get("stazione").then((a) => a || chrome.alarms.create("stazione", { periodInMinutes: 1 })).catch(() => {});
  else chrome.alarms.clear("stazione").catch(() => {});
}
chrome.alarms?.onAlarm.addListener((a) => {
  if (!a || a.name !== "stazione") return;
  if (fuoriRipiego()) { stmAvvia().catch(() => {}); stzAvvia().catch(() => {}); }
  else staSveglia();   // (la sveglia di prima: via)
  stzAiutante().catch(() => {});
});
// (la mappa condivisa, con la pagina della stazione aperta: ogni 5 secondi — il giro guarda chi lo vuole)
setInterval(() => { if ([...stm.stazioni.values()].some((x) => x.mappaGuarda && x.coppia && x.coppia.mappa === true)) stmMappaGiro().catch(() => {}); }, 5e3);   // (STA_MAPPA_GUARDA, definita più sotto)
setInterval(() => {
  if (stz.offerta && stz.offerta.scade <= staOra()) stzAvvia(false).catch(() => {});
  if ([...stm.stazioni.values()].some((x) => x.coppia && (x.coppia.mappa === true || x.coppia.mappaSu === true))) stmMappaGiro().catch(() => {});   // (la mappa condivisa: ogni ~20 s, 5 con la pagina della stazione aperta; e la stazione a cui va ancora detto di toglierla)
  // (sulla stazione: la mappa senza una nuova da 2 minuti, uno spostamento che nessuno ha fatto — stzMappaControlla, più sotto)
  if (stzMappa.m || stzMappa.coda.length) stzMappaControlla().catch(() => {});
  // (nel ripiego: una chiamata qualunque all'API dell'estensione azzera il riposo del service worker, da Chrome 110 —
  // il solo ping della presa conta da Chrome 116 —: senza, una stazione dormiente ha la presa aperta e non riceve niente)
  if (fuoriRipiego() && ([...stm.stazioni.values()].some((x) => x.presa.ws) || stz.presa.ws)) try { chrome.runtime.getPlatformInfo().catch(() => {}); } catch { /* niente */ }
}, STA_BATTITO);
// Qualcosa è cambiato nelle schede (psaCambio, ponte-sw.js: una scheda chiusa, un indirizzo nuovo, una pagina
// del gestionale aperta o alla pagina d'accesso): le prese servono ancora? (Un attimo dopo: una scheda che si
// chiude può essere ancora fra le pagine aperte.)
// (`subito` "ora": una pagina del gestionale che si carica — la presa caduta non aspetta il tentativo in programma)
function staCambio(subito = false) {
  setTimeout(() => {
    staCaricato.then(async () => {
      for (const x of stm.stazioni.values()) await stmAssicura(x, subito === "ora" ? "ora" : false);
      if (stz.qui) await stzAssicura();
    }).catch(() => {});
  }, 300);
}

// ============================================================= la mappa condivisa (3.99.3)
// Deciso dal medico: la mappa del PS è CONDIVISA fra lui e l'infermeria. Il verso resta quello di sempre: il PC del medico
// chiede, la stazione risponde e basta.
//  - Il PC del medico manda alla stazione la sua mappa (cmd «mappa», cifrata sul canale della stazione) quando cambia e
//    ogni ~20 secondi (5 con la pagina della stazione aperta) finché la stazione c'è — SOLO se il medico l'ha accesa per
//    quella stazione («Mappa condivisa», Impostazioni → Stazione di stampa; spenta di default: `mappa` nella coppia).
//  - La risposta della stazione porta gli spostamenti che l'infermiera ha fatto ({aid, ep, dove, base}, al più
//    STA_MAPPA_CODA); il PC li fa con la stessa strada della coda del telefono (ponteAzione: solo `posto`, una volta sola
//    per numero, coi controlli su quello che la stazione aveva visto — il primo vince, un secondo in conflitto è
//    rifiutato col perché) e ne manda l'esito col giro dopo (subito).
//  - Cosa viaggia: l'episodio, il nome come lo mostra la mappa, il colore del triage, il posto, e com'è fatta la stanza
//    (staMappaPulita: nient'altro — né esami, né note, né «Da fare»).
//  - Si ferma (e una volta dice alla stazione di toglierla: `spenta`) quando il medico la spegne, quando il PC è in
//    pausa (un altro utente nel gestionale); non manda più a una stazione scollegata, dimenticata, disinstallata o
//    arrivata alla sua ora di togliersi (stmAttiva). (Fix 3.99.3) Che la stazione ha una mappa da togliere il PC lo
//    ricorda su disco (`mappaSu` nella coppia, scritto quando la prima mappa arriva, tolto quando la stazione ha detto
//    «tolta»): una stazione assente in quel momento, o un service worker ripartito, lo sente al contatto dopo. E la
//    stazione non si fida di una mappa vecchia: senza una nuova da 2 minuti toglie i nomi da sé (stzMappaControlla).
// Sulla stazione la mappa sta in memoria e in storage.session (STA.mappa), mai su disco; la toglie lo sgombero.
const STA_MAPPA_OGNI = 20e3, STA_MAPPA_GUARDA = 5e3, STA_MAPPA_CODA = 5, STA_MAPPA_VECCHIA = 60e3;
// (Fix 3.99.3) Sulla stazione: senza una mappa nuova da STA_MAPPA_SCADE, i nomi se ne vanno (dallo schermo e da
// storage.session) e la pagina dice «Mappa non aggiornata» finché non ne arriva una; uno spostamento in coda che il PC
// del medico non ha fatto entro STA_MOSSA_MAX si toglie («Spostamento non fatto: il PC del medico non rispondeva»), e
// il PC del medico rifiuta uno spostamento più vecchio di così (l'età la dice la stazione: `eta`, mai due orologi).
const STA_MAPPA_SCADE = 2 * 60e3, STA_MOSSA_MAX = 2 * 60e3, STA_MAPPA_ALLARME = "stazione-mappa";
const STA_MOSSA_SCADUTA = "Spostamento non fatto: il PC del medico non rispondeva";
const STA_MAPPA_DOVE = /^(tray|(letto|area):[\w.-]{1,40}@\w{1,8})$/;
const staId40 = (x) => ((typeof x === "string" || typeof x === "number") && /^[\w.-]{1,40}$/.test(String(x)) ? String(x) : "");
const staTesto = (x, n) => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");
const staCella = (x, max) => (Number.isInteger(x) && x >= 0 && x <= max ? x : 0);
const STA_TRIAGE = new Set(["ROSSO", "ARANCIONE", "AZZURRO", "VERDE", "BIANCO"]);
// La mappa, campo per campo: quello che si disegna, e nient'altro (le due parti la passano di qui).
function staMappaPulita(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return null;
  const lista = (x, n) => (Array.isArray(x) ? x.slice(0, n).filter((y) => y && typeof y === "object") : []);
  const mappe = lista(m.mappe, 4).map((x) => ({
    k: typeof x.k === "string" && /^\w{1,8}$/.test(x.k) ? x.k : "", nome: staTesto(x.nome, 40),
    letti: lista(x.letti, 120).map((l) => ({ id: staId40(l.id), c: staCella(l.c, 200), r: staCella(l.r, 200), w: staCella(l.w, 40) || 1, h: staCella(l.h, 40) || 1, nome: staTesto(l.nome, 40),
      ...(["sedia", "box", "barella"].includes(l.forma) ? { forma: l.forma } : {}) })).filter((l) => l.id),
    aree: lista(x.aree, 60).map((a) => ({ id: staId40(a.id), c: staCella(a.c, 200), r: staCella(a.r, 200), w: staCella(a.w, 200) || 1, h: staCella(a.h, 200) || 1, nome: staTesto(a.nome, 40) })).filter((a) => a.id),
  })).filter((x) => x.k);
  const visti = new Set();
  const pazienti = lista(m.pazienti, 300).map((p) => ({ ep: staId40(p.ep), nome: staTesto(p.nome, 60), triage: STA_TRIAGE.has(p.triage) ? p.triage : "",
    dove: typeof p.dove === "string" && STA_MAPPA_DOVE.test(p.dove) ? p.dove : "tray" })).filter((p) => p.ep && !visti.has(p.ep) && visti.add(p.ep));
  return { cols: staCella(m.cols, 200) || 40, rows: staCella(m.rows, 200) || 24, mappe, pazienti };
}
// uno spostamento, com'è (la stazione lo scrive, il PC lo rilegge): { aid, ep, dove, base: { dove, occ? } }
function staMossa(a) {
  if (!a || typeof a !== "object") return null;
  const aid = typeof a.aid === "string" && /^st[\w-]{8,38}$/.test(a.aid) ? a.aid : "";
  const ep = staId40(a.ep), dove = typeof a.dove === "string" && STA_MAPPA_DOVE.test(a.dove) ? a.dove : "";
  const b = a.base && typeof a.base === "object" ? a.base : {};
  if (!aid || !ep || !dove) return null;
  return { aid, ep, dove, base: { ...(typeof b.dove === "string" && STA_MAPPA_DOVE.test(b.dove) ? { dove: b.dove } : {}), ...(typeof b.occ === "string" && /^[\w.-]{0,40}$/.test(b.occ) ? { occ: b.occ } : {}) },
    // (quanti ms fa l'infermiera l'ha fatto, misurato dalla stazione quando lo manda: il PC rifiuta oltre STA_MOSSA_MAX)
    ...(Number.isSafeInteger(a.eta) && a.eta >= 0 ? { eta: a.eta } : {}) };
}

// ---- sul PC del medico
// La pausa: quella del telefono (un altro utente nel gestionale, con un iPhone associato: ponte-sw.js), e — anche senza
// telefono — chi è nel gestionale su questo PC adesso (la testata delle sue pagine: «ponte.operatore» in storage.session,
// che le pagine dicono a ogni caricamento) diverso da chi ha acceso la mappa (`mappaOp` nella coppia), o non saputo da
// un'ora: allora niente mappa e niente spostamenti, finché non torna lui.
const STA_OP_FRESCO = 3600e3;
const stmChi = (n) => String(n || "").toUpperCase().replace(/[^A-ZÀ-Ý0-9 ]/g, " ").replace(/\s+/g, " ").trim();
async function stmOperatore() {
  const o = (await chrome.storage.session.get("ponte.operatore").catch(() => ({})))["ponte.operatore"];
  return o && typeof o.nome === "string" && staOra() - (Number(o.ts) || 0) < STA_OP_FRESCO ? stmChi(o.nome) : "";
}
const stmPausaTel = () => typeof pt !== "undefined" && !!pt && !!pt.coppia && !!pt.coppia.pausa;
// (Fix 3.99.3) Chi è nel gestionale (il nome della testata di una sua pagina) è il medico di QUESTO PC? Lo chiede la
// pagina di un paziente in sola lettura (CHI_QUI, 80-avvio.js; soloQui, 47-panel-stanza.js): col medico la Tabella legge
// come sempre, con un altro (o senza saperlo) solo per quella scheda. Lo stesso segnale della pausa, nient'altro:
//  1. l'iPhone associato: il suo `operatore` (ponte-sw.js — chi era nel gestionale quando l'ha associato o riconfermato;
//     un altro nome nella testata è quello che mette l'iPhone in pausa);
//  2. senza un iPhone che lo sappia: chi ha acceso la mappa condivisa per una stazione (`mappaOp`);
//  3. nessuno dei due (mai un iPhone associato, né una mappa accesa): non si sa — `medico: null`.
async function chiQuiSw(nome) {
  // (3.99.4) al più un secondo per i caricamenti (le stazioni, la presa: con la rete che non arriva possono durare a
  // lungo): una pagina che aspetta questa risposta non deve aspettare la rete — senza, «non si sa» (null)
  const entro = (p) => Promise.race([Promise.resolve(p).catch(() => {}), staAttendi(1000)]);
  await entro(staCaricato);
  if (typeof ponteCaricato !== "undefined") await entro(ponteCaricato);
  const n = stmChi(nome);
  if (!n) return { medico: null, via: "" };
  const tel = typeof pt !== "undefined" && pt && pt.coppia && typeof pt.coppia.operatore === "string" ? stmChi(pt.coppia.operatore) : "";
  if (tel) return { medico: tel === n, via: "iPhone" };
  const ops = [...stm.stazioni.values()].filter((x) => stmAttiva(x) && typeof x.coppia.mappaOp === "string" && x.coppia.mappaOp).map((x) => x.coppia.mappaOp);
  if (ops.length) return { medico: ops.includes(n), via: "mappa condivisa" };
  return { medico: null, via: "" };
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || typeof msg !== "object" || msg.t !== "chiQui") return;
  if (typeof self !== "undefined" && self.PSA_INFERMERIA === true) return;   // (la Stampa Infermeria: mai)
  let da = "";
  try { da = new URL(String(sender && sender.url || "")).origin; } catch { /* niente */ }
  if (!sender || sender.id !== chrome.runtime.id || !sender.tab || sender.frameId || da !== "https://smarthealth.multimedica.it") return reply({ ok: false, why: "non da qui" }), true;
  chiQuiSw(String(msg.nome || "").slice(0, 80)).then((r) => reply({ ok: true, ...r }), () => reply({ ok: false }));
  return true;
});
const stmSolaLettura = () => typeof ponteSolaLettura === "function" ? ponteSolaLettura() : (typeof self !== "undefined" && self.PSA_SOLA_LETTURA === true);
// perché adesso no ("" = sì)
// (all'ora che la stazione ha detto per togliersi, `fino`, niente più: senza aspettare il margine di staScaduta)
async function stmMappaPerche(x) {
  if (!stmAttiva(x)) return "stazione non attiva";
  if (Number.isFinite(x.coppia.fino) && staOra() >= x.coppia.fino) return "si toglie";
  if (x.coppia.mappa !== true) return "spenta";
  if (stmSolaLettura()) return "sola lettura";
  if (stmPausaTel()) return "pausa";
  if (!x.coppia.mappaOp || (await stmOperatore()) !== x.coppia.mappaOp) return "pausa";
  if (!x.presa.pari) return "assente";
  return "";
}
// La mappa dal gestionale (una scheda del medico: mappaStazione, 75-ponte.js), al più una volta per giro
async function stmMappaDalGestionale() {
  if (typeof ponteSuScheda !== "function") return null;
  const r = await ponteSuScheda("mappaStazione", {}).catch(() => null);
  return r && r.ok && r.dati ? staMappaPulita(r.dati) : null;
}
const stmMappaFila = { p: Promise.resolve() };
let stmMappaT = 0;
// un giro: a ogni stazione accesa e presente la mappa (se è cambiata, o è passato il suo tempo, o ci sono esiti da dire)
function stmMappaGiro(forza = false) { return staInFila(stmMappaFila, () => stmMappaGiroOra(forza)); }
async function stmMappaGiroOra(forza) {
  await staCaricato;
  let m;   // (una lettura sola per giro, per tutte)
  for (const x of [...stm.stazioni.values()]) {
    const perche = await stmMappaPerche(x);
    if (perche) {
      // spenta o in pausa: la stazione la toglie (una volta, quando c'è) — assente adesso, al contatto dopo (`mappaSu`
      // resta su disco finché lei non ha risposto); e comunque la sua, senza una nuova, si toglie da sé dopo 2 minuti
      if ((perche === "spenta" || perche === "pausa" || perche === "sola lettura") && (x.mappaVista || x.coppia.mappaSu === true) && x.presa.pari) {
        const s = await stmSessione(x);
        const r = s ? await stmChiedi(x, s, { cmd: "mappa", spenta: perche === "spenta" ? "spenta" : "pausa" }, STA_ATTESA.esito) : null;
        if (r && r.ok) { x.mappaVista = false; x.mappaFirma = ""; if (x.coppia.mappaSu) await stmSalva(x, { mappaSu: false }).catch(() => {}); }
      }
      continue;
    }
    const ogni = x.mappaGuarda ? STA_MAPPA_GUARDA : STA_MAPPA_OGNI;
    if (!forza && !(x.mappaEsiti || []).length && staOra() - (x.mappaTs || 0) < ogni - 500 && !x.mappaCambiata) continue;
    if (m === undefined) m = await stmMappaDalGestionale();
    if (!m) continue;   // (il gestionale chiuso sul PC: niente — la stazione dice «non aggiornata dalle…»)
    await stmMappaManda(x, m);
  }
}
async function stmMappaManda(x, m) {
  const esiti = (x.mappaEsiti || []).slice(0, STA_MAPPA_CODA * 2);
  const s = await stmSessione(x);
  if (!s) return false;
  const r = await stmChiedi(x, s, { cmd: "mappa", mappa: m, esiti }, STA_ATTESA.esito);
  if (!r || !r.ok) return false;
  x.mappaTs = staOra(); x.mappaVista = true; x.mappaCambiata = false;
  // (su disco, una volta: la stazione ha una mappa nostra — da toglierle anche se il service worker riparte)
  if (x.coppia.mappaSu !== true) await stmSalva(x, { mappaSu: true }).catch(() => {});
  x.mappaEsiti = (x.mappaEsiti || []).filter((e) => !esiti.includes(e));
  x.mappaGuarda = !!(r.dati && r.dati.guarda);
  const mosse = (Array.isArray(r.dati && r.dati.mosse) ? r.dati.mosse : []).slice(0, STA_MAPPA_CODA).map(staMossa).filter(Boolean);
  if (!mosse.length) return true;
  let nuove = 0;
  for (const a of mosse) {
    const e = await stmMappaFai(x, a);
    if (!e.rivisto) nuove++;
    delete e.rivisto;
    // (lo stesso esito già in coda per la stazione non si ripete)
    if (!(x.mappaEsiti || []).some((y) => y.aid === e.aid)) x.mappaEsiti = [...(x.mappaEsiti || []), e];
  }
  // gli esiti, e la mappa di adesso: subito, non fra 20 secondi — solo se c'è qualcosa di NUOVO (spostamenti già visti,
  // rimandati dalla stazione, non fanno un giro subito: niente ciclo stretto)
  if (nuove) setTimeout(() => stmMappaGiro(true).catch(() => {}), 0);
  return true;
}
// I numeri degli spostamenti delle stazioni, e com'è finita: un registro SUO (mai quello del telefono, ponte.azioni), in
// storage.session, al più STA_AID_MAX numeri e STA_AID_MS: rimandato, lo stesso esito, niente rifatto.
const STA_AID = "stazione.mappa.aid", STA_AID_MAX = 300, STA_AID_MS = 12 * 3600e3;
const STA_MAPPA_BUDGET = { n: 5, ms: 20e3 };   // al più 5 spostamenti ogni 20 secondi per stazione: gli altri rifiutati
const stmAidFila = { p: Promise.resolve() };
const stmAidLeggi = async () => (await chrome.storage.session.get(STA_AID).catch(() => ({})))[STA_AID] || {};
const stmAidSegna = (aid, r) => staInFila(stmAidFila, async () => {
  const t = await stmAidLeggi(), ora = staOra();
  delete t[aid];
  t[aid] = { ts: ora, r };   // (in fondo: l'ordine delle chiavi è quello d'arrivo — i più vecchi in cima)
  const tutte = Object.keys(t).filter((k) => ora - (Number(t[k] && t[k].ts) || 0) < STA_AID_MS).slice(-STA_AID_MAX);
  await staSess({ [STA_AID]: Object.fromEntries(tutte.map((k) => [k, t[k]])) });
});
// Uno spostamento della stazione, sul PC: i cancelli di ponteRisposta per una scrittura dei dati di PS Assist (la sola
// lettura, la pausa — anche senza telefono: chi è nel gestionale —), la mappa ancora accesa per QUESTA stazione (ogni
// volta: lo spegnimento, la revoca o l'ora in cui si toglie che arrivano a metà valgono subito), il tetto; poi la scheda
// del gestionale (ponteSuScheda «azione», ponteAzione in 75-ponte.js: solo `posto`, coi controlli su `base`).
async function stmMappaFai(x, a) {
  const no = (errore) => ({ aid: a.aid, ok: false, rifiutata: true, errore });
  const prima = (await stmAidLeggi())[a.aid];
  if (prima && prima.r) return { ...prima.r, rivisto: true };
  // (Fix 3.99.3) uno spostamento fatto più di 2 minuti fa (l'età la misura la stazione: `eta`) non si fa più: la mappa
  // che l'infermiera vedeva non è quella di adesso. Senza età (una stazione di prima), nemmeno — e (3.99.4) lo si dice
  // per quello che è: la Stampa Infermeria va aggiornata, non «troppo vecchio».
  if (!(Number.isSafeInteger(a.eta) && a.eta >= 0 && a.eta <= STA_MOSSA_MAX)) {
    const e = no(Number.isSafeInteger(a.eta) && a.eta >= 0 ? "spostamento troppo vecchio: il PC del medico non l'ha ricevuto in tempo"
      : "questa Stampa Infermeria è di una versione di prima: aggiornala per spostare i pazienti dalla mappa");
    await stmAidSegna(a.aid, e).catch(() => {});
    return e;
  }
  const perche = await stmMappaPerche(x);
  if (perche && perche !== "assente") {
    return no(perche === "pausa" ? "il PC del medico è in pausa: un altro utente nel gestionale" : perche === "sola lettura" ? "il PC del medico è in sola lettura"
      : "la mappa non è più condivisa con questa stazione");
  }
  const ora = staOra();
  x.mappaBudget = (x.mappaBudget || []).filter((t) => ora - t < STA_MAPPA_BUDGET.ms);
  if (x.mappaBudget.length >= STA_MAPPA_BUDGET.n) return no("troppi spostamenti in pochi secondi: rifallo fra un momento");
  x.mappaBudget.push(ora);
  if (typeof ponteSuScheda !== "function") return no("il PC del medico non può farlo adesso");
  // (`stazione`: il suo nome, perché il PC del medico scriva chi l'ha spostato — «Infermeria …», non «iPhone»)
  const r = await ponteSuScheda("azione", { aid: a.aid, tipo: "posto", ep: a.ep, dove: a.dove, base: a.base, stazione: corto(stmEtichetta(x), 40) }).catch(() => null);
  let e;
  if (r && r.ok) {
    stmNota(`${stmEtichetta(x)}: un posto sulla mappa${r.dati && r.dati.esito === "gia" ? " (già così)" : ""}`);
    e = { aid: a.aid, ok: true };
  } else e = { aid: a.aid, ok: false, errore: corto((r && r.errore) || "il PC del medico non ha risposto", 160), ...(r && r.rifiutata ? { rifiutata: true } : {}) };
  // (si ricorda com'è finita: fatta, o rifiutata — un «non adesso» del gestionale no: la stazione lo vede, e lo rifà se vuole)
  if (e.ok || e.rifiutata) await stmAidSegna(a.aid, e).catch(() => {});
  return e;
}
// «Mappa condivisa» per una stazione (Impostazioni del PC del medico)
async function stazioneMappa(id, si) {
  const x = stmDi(id);
  if (!x || !stmAttiva(x)) return { ok: false, why: "stazione non trovata" };
  // (chi l'accende: chi è nel gestionale adesso — con un altro utente la mappa si ferma, stmMappaPerche)
  const op = si === true ? await stmOperatore() : "";
  if (si === true && !op) return { ok: false, why: "Non so chi è nel gestionale su questo PC: apri una sua pagina, poi riprova" };
  await stmSalva(x, si === true ? { mappa: true, mappaOp: op } : { mappa: false });
  await stmScriviStato();
  stmMappaGiro(true).catch(() => {});
  return { ok: true };
}

// ---- sulla stazione
// { m, ts (quando è arrivata), coda: [mossa + {ts}], rifiuti: [{ aid, ep, motivo, ts }], via?: "spenta"|"pausa" } — in memoria
// e in storage.session (la pagina la legge da lì), mai in storage.local
const stzMappa = { m: null, ts: 0, coda: [], rifiuti: [], via: "" };
// (staSess: mai in silenzio — fa posto e riprova; e la sveglia per quando la mappa o uno spostamento in coda scadono)
const stzMappaScrivi = async () => {
  await staSess({ [STA.mappa]: { m: stzMappa.m, ts: stzMappa.ts, coda: stzMappa.coda, rifiuti: stzMappa.rifiuti.slice(-5), via: stzMappa.via } }).catch(() => {});
  stzMappaSveglia();
};
// Una sveglia di Chrome (il service worker può dormire) quando la mappa sullo schermo o il primo spostamento in coda scadono.
function stzMappaSveglia() {
  if (!chrome.alarms) return;
  const quando = [stzMappa.m ? stzMappa.ts + STA_MAPPA_SCADE : Infinity, ...stzMappa.coda.map((a) => (Number(a.ts) || 0) + STA_MOSSA_MAX)].reduce((a, b) => Math.min(a, b), Infinity);
  try {
    const p = Number.isFinite(quando) ? chrome.alarms.create(STA_MAPPA_ALLARME, { when: Math.max(quando + 1e3, staOra() + 30e3) }) : chrome.alarms.clear(STA_MAPPA_ALLARME);
    if (p && p.catch) p.catch(() => {});
  } catch { /* il controllo del battito resta */ }
}
// Sulla stazione non si tiene una mappa vecchia: senza una nuova da STA_MAPPA_SCADE, i nomi via (dallo schermo e da
// storage.session: resta l'ora dell'ultima, `via: "vecchia"`) finché ne arriva una; e uno spostamento in coda da più di
// STA_MOSSA_MAX si toglie, detto all'infermiera — mai fatto ore dopo.
async function stzMappaControlla() {
  await stzMappaPronta;
  const ora = staOra();
  let cambiata = false;
  const vecchie = stzMappa.coda.filter((a) => ora - (Number(a.ts) || 0) > STA_MOSSA_MAX);
  if (vecchie.length) {
    stzMappa.coda = stzMappa.coda.filter((a) => !vecchie.includes(a));
    // (uno già portato al PC — `mandata` — può essere stato fatto, e la risposta persa: lo dice la mappa che arriva)
    stzMappa.rifiuti = [...stzMappa.rifiuti, ...vecchie.map((a) => ({ aid: a.aid, ep: a.ep, ts: ora, scaduta: true,
      motivo: a.mandata ? "il PC del medico non ha detto com'è andata: guarda la mappa quando si aggiorna" : "il PC del medico non rispondeva",
      testo: a.mandata ? "Spostamento forse non fatto: il PC del medico non ha risposto" : STA_MOSSA_SCADUTA }))].slice(-5);
    cambiata = true;
  }
  if (stzMappa.m && ora - stzMappa.ts > STA_MAPPA_SCADE) { stzMappa.m = null; stzMappa.via = "vecchia"; cambiata = true; }
  if (cambiata) await stzMappaScrivi();
  return cambiata;
}
async function stzMappaTogli(via = "") {
  stzMappa.m = null; stzMappa.ts = 0; stzMappa.coda = []; stzMappa.rifiuti = []; stzMappa.via = via;
  if (via) await stzMappaScrivi(); else await chrome.storage.session.remove(STA.mappa).catch(() => {});
}
// (un service worker ripartito: quello che c'era in storage.session)
const stzMappaPronta = (async () => {
  const v = (await chrome.storage.session.get(STA.mappa).catch(() => ({})))[STA.mappa];
  if (v && typeof v === "object") Object.assign(stzMappa, { m: staMappaPulita(v.m), ts: Number(v.ts) || 0, coda: (Array.isArray(v.coda) ? v.coda : []).map((a) => (staMossa(a) ? { ...staMossa(a), ts: Number(a.ts) || 0, ...(Number(a.mandata) ? { mandata: Number(a.mandata) } : {}) } : null)).filter(Boolean).slice(0, STA_MAPPA_CODA),
    rifiuti: Array.isArray(v.rifiuti) ? v.rifiuti.slice(-5) : [], via: typeof v.via === "string" ? v.via : "" });
})().catch(() => {});
// (ripartito: una mappa o uno spostamento rimasti lì da prima si guardano subito — il service worker può aver dormito)
stzMappaPronta.then(() => stzMappaControlla()).catch(() => {});
chrome.alarms?.onAlarm.addListener((a) => { if (a && a.name === STA_MAPPA_ALLARME) stzMappaControlla().catch(() => {}); });
// cmd «mappa», dal PC del medico: la mappa nuova (o `spenta`), gli esiti degli spostamenti di prima; la risposta porta quelli in coda
async function stzMappaRicevi(d) {
  await stzMappaPronta;
  if (d.spenta) { await stzMappaTogli(d.spenta === "pausa" ? "pausa" : "spenta"); return { ok: true, dati: {} }; }
  const m = staMappaPulita(d.mappa);
  if (!m) return { ok: false, errore: "mappa non valida" };
  for (const e of Array.isArray(d.esiti) ? d.esiti.slice(0, STA_MAPPA_CODA * 2) : []) {
    const i = e && typeof e.aid === "string" ? stzMappa.coda.findIndex((a) => a.aid === e.aid) : -1;
    if (i < 0) continue;
    const [a] = stzMappa.coda.splice(i, 1);
    if (!e.ok) stzMappa.rifiuti = [...stzMappa.rifiuti, { aid: a.aid, ep: a.ep, motivo: staTesto(e.errore, 160) || "il PC del medico non l'ha fatta", ts: staOra() }].slice(-5);
  }
  stzMappa.m = m; stzMappa.ts = staOra(); stzMappa.via = "";
  if (typeof annUso === "function") annUso();   // (registro-sw.js)
  // (quelli rimasti in coda troppo a lungo non partono più: tolti, e detto)
  await stzMappaControlla();
  const ora = staOra();
  stzMappa.coda = stzMappa.coda.map((a) => ({ ...a, mandata: a.mandata || ora }));
  await stzMappaScrivi();
  return { ok: true, dati: { mosse: stzMappa.coda.map(({ aid, ep, dove, base, ts }) => ({ aid, ep, dove, base, eta: Math.max(0, ora - (Number(ts) || 0)) })), guarda: await stzPagina().catch(() => false) } };
}
// uno spostamento sulla pagina della stazione: in coda (lo porta la risposta al giro dopo del PC del medico)
async function stzMappaSposta(msg) {
  await stzMappaPronta;
  if (!stzAttiva() || !stz.qui.conferma) return { ok: false, why: "la stazione non è collegata" };
  if (!stzMappa.m || staOra() - stzMappa.ts > STA_MAPPA_VECCHIA || !stz.presa.pari) return { ok: false, why: "la mappa non è aggiornata: il PC del medico non risponde" };
  if (stzMappa.coda.length >= STA_MAPPA_CODA) return { ok: false, why: "aspetta che il PC del medico faccia gli spostamenti di prima" };
  const p = stzMappa.m.pazienti.find((x) => x.ep === staId40(msg.ep));
  if (p && stzMappa.coda.some((x) => x.ep === p.ep)) return { ok: false, why: "questo paziente ha già uno spostamento che aspetta il PC del medico" };
  // (quello che la stazione vedeva: il posto di adesso, e chi c'è nel letto dove va — il PC lo ricontrolla, ponteAzione)
  const occ = p && /^letto:/.test(String(msg.dove || "")) ? (stzMappa.m.pazienti.find((x) => x.ep !== p.ep && x.dove === msg.dove) || {}).ep || "" : "";
  const a = staMossa({ aid: "st" + PonteCripto.b64u(PonteCripto.casuale(12)), ep: msg.ep, dove: msg.dove, base: { dove: p ? p.dove : "", occ } });
  if (!p || !a) return { ok: false, why: "spostamento non valido" };
  if (a.dove === p.dove) return { ok: true, gia: true };
  stzMappa.coda = [...stzMappa.coda, { ...a, ts: staOra() }];
  await stzMappaScrivi();
  return { ok: true, aid: a.aid };
}

// Le pagine dell'estensione (la stazione, le impostazioni del PC). Le chiavi non escono mai di qui.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || typeof msg !== "object" || typeof msg.t !== "string" || !msg.t.startsWith("stazione")) return;
  if (!String(sender && sender.url || "").startsWith(chrome.runtime.getURL(""))) return reply({ ok: false, why: "non da qui" }), true;
  // (3.99.3) la build Infermeria è solo stazione: niente di quello che fa il PC del medico (rinominare, la mappa per una stazione)
  if (typeof self !== "undefined" && self.PSA_INFERMERIA === true && !["stazioneStato", "stazioneVisto", "stazioneOfferta", "stazioneNome", "stazioneScollega", "stazioneSposta"].includes(msg.t)) return reply({ ok: false, infermeria: true }), true;
  const fai = (fn) => { staCaricato.then(fn).then(reply, (e) => reply({ ok: false, why: corto(e && e.message || e, 80) })); return true; };
  // (la pagina della stazione aperta: la stazione sta sul ponte; e, ogni mezz'ora, la prova dell'aiutante)
  if (msg.t === "stazioneStato") {
    return fai(async () => {
      stzUso.pagina = staOra();
      if (stz.qui || stz.offerta) await stzAvvia();
      stzAiutante().catch(() => {});
      return { ok: true, stazione: await stzScriviStato(), lavori: (await chrome.storage.local.get(STA.lavori))[STA.lavori] || [] };
    });
  }
  if (msg.t === "stazioneVisto") return fai(async () => { await chrome.storage.local.set({ [STA.visto]: staOra() }); await stzPuntinoOra(); return { ok: true }; });
  if (msg.t === "stazioneOfferta") return fai(async () => ({ ok: true, stazione: await stzOfferta() }));
  if (msg.t === "stazioneNome") {
    return fai(async () => {
      const nome = corto(String(msg.nome || "").replace(/\s+/g, " ").trim(), 40);
      await chrome.storage.local.set({ [STA.nome]: nome || STA_NOME });
      return { ok: true, stazione: await stzScriviStato() };
    });
  }
  // (sul PC: `id`, la stazione di quella riga; `telefono`, quelle collegate dal telefono — dopo «Scollega l'iPhone»)
  if (msg.t === "stazioneRinomina") return fai(() => stazioneRinomina(msg.id, msg.nome));
  // (3.98.5) il nome di una stampante (di una stazione, `sta`; o di questo PC)
  if (msg.t === "stazioneStampanteRinomina") return fai(() => stampanteRinomina({ sta: msg.sta, tipo: msg.tipo, stampante: msg.stampante, nome: msg.nome }));
  if (msg.t === "stazioneScollega") return fai(async () => { if (msg.ruolo === "stazione") { await stzScollega(); return { ok: true }; } return stmScollegaDa(msg); });
  // (3.99.3) la mappa condivisa: sul PC del medico l'interruttore per una stazione; sulla stazione uno spostamento
  if (msg.t === "stazioneMappa") return fai(() => stazioneMappa(msg.id, msg.si === true));
  if (msg.t === "stazioneSposta") return fai(() => stzMappaSposta(msg));
  reply({ ok: false, why: "richiesta sconosciuta" });
});
// Installata o aggiornata: una volta, le prese che servono (le pagine aperte hanno il codice di prima)
chrome.runtime.onInstalled?.addListener(() => { staCaricato.then(() => Promise.all([stmAvvia(), stzAvvia()])).catch(() => {}); });
// All'avvio del service worker: le coppie, l'offerta di un QR sullo schermo. Le prese, se ci sono, stanno
// nel documento fuori schermo e restano com'erano: non si aprono per un risveglio (nel ripiego sì, se servono).
const staCaricato = (async () => {
  await fuoriCaricato;
  await stzRiprendiOfferta();
  await stmAvvia(false);
  await stzAvvia(false);
  stzPuntinoOra();
  stzAiutante().catch(() => {});
})().catch(() => {});
// (3.99.3) La mappa condivisa, sul PC del medico: cambiata nel gestionale (lo specchio del tabellone: i posti e i pazienti)
// — al giro dopo, subito; e la pausa che arriva o se ne va (un altro utente nel gestionale).
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local") return;
  const cambiata = !!ch["tabellone.specchio"], pausa = !!ch["ponte.coppia"];
  if (!cambiata && !pausa) return;
  let serve = false;
  for (const x of stm.stazioni.values()) if (x.coppia && x.coppia.mappa === true) { x.mappaCambiata = true; serve = true; }
  if (serve) { clearTimeout(stmMappaT); stmMappaT = setTimeout(() => stmMappaGiro().catch(() => {}), 1000); }
});
