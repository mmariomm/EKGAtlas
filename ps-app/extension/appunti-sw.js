/*
 * PS Assist — gli APPUNTI del medico («Da rivedere»), nel service worker (importato da bg.js dopo ponte-sw.js).
 *
 * Un pin è un paziente da rivedere fra qualche giorno, con una nota: cognome e nome, codice fiscale (quando il PC
 * lo sa), data di nascita (quando si legge), l'indirizzo della sua pagina come il gestionale l'ha dato, la nota e
 * quando. Stanno sul ripetitore del ponte (/ponte/appunti, worker/ponte-logica.js) cifrati con la chiave degli
 * appunti A, che il telefono crea e dà a ogni PC associato dentro la sessione cifrata (`appuntiChiave`): il
 * ripetitore vede solo byte. Qui A sta nella cassa (cassa.js): una CryptoKey non estraibile per ricavare, e i suoi
 * byte avvolti da una chiave non estraibile, solo per ridarla a un telefono nuovo (perso il telefono, i pin no).
 *
 * Nessuna scadenza: un pin lo toglie solo il medico. Si legge quando il pannello lo chiede (all'avvio, e quando si
 * apre «Da rivedere»), mai a intervalli. Si scrive a ogni cambio, con il compare-and-set (cripto.js, appuntiFai).
 * Una copia in chiaro resta in storage.local (`appunti.copia`) per vederli senza rete; «Dimentica i dati…» non la
 * tocca (i pin non sono del turno). Tutte e due se ne vanno con «Elimina tutti…» di Da rivedere, e (3.99.4) da questo PC
 * con «Dimentica» sul telefono, quando il telefono ha la stessa chiave (appuntiDimenticaTel).
 * Nel registro: «pin aggiunto/tolto», mai il nome, la nota o il codice fiscale.
 */
/* global pt, ponteStanza, PonteCripto, cassaLeggi, cassaScrivi, cassaTogli, ponteIndirizzo, ponteSuScheda, ponteNota, ponteScriviStato, sulGestionale, corto, ponteOperatoreOra, ponteChi, ponteCaricato */

const APP_CASSA = "appunti";            // la cassa: { hk, kw, iv, ct } (appuntiAvvolgi)
const APP_COPIA = "appunti.copia";      // storage.local: { pin: { k → pin }, ts } — la copia per vederli senza rete
const APP_NOTA_MAX = 500;
const APP_ATTESA = 10e3;
let appTenuta = null;
const appChiave = async () => appTenuta || (appTenuta = await cassaLeggi(APP_CASSA).catch(() => null));
async function appChiavi() {
  const x = await appChiave();
  return x && x.hk ? PonteCripto.appuntiChiavi(x.hk) : null;
}
async function appPosta(corpo) {
  const host = await ponteIndirizzo();
  if (!host) throw new Error("ponte da configurare");
  // (10 secondi al più: un proxy che tiene la connessione non lascia il medico ad aspettare — «Ponte non raggiungibile»)
  const r = await fetch(`${host}/ponte/appunti`, { method: "POST", body: corpo, headers: { "content-type": "text/plain" },
    credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(APP_ATTESA) });
  return { stato: r.status, json: await r.json().catch(() => ({})) };
}
const appCopia = async () => ((await chrome.storage.local.get(APP_COPIA))[APP_COPIA] || { pin: {} });
const appSalvaCopia = (pin) => chrome.storage.local.set({ [APP_COPIA]: { pin, ts: Date.now() } });
// un pin pulito: solo i suoi campi, nella loro forma
function appPin(x, ora = Date.now()) {
  const s = (v, n) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
  const p = { cognome: s(x.cognome, 60), nome: s(x.nome, 60), paziente: s(x.paziente, 80), cf: /^[A-Z0-9]{16}$/.test(x.cf || "") ? x.cf : "",
    nascita: /^\d{2}\/\d{2}\/\d{4}$/.test(x.nascita || "") ? x.nascita : "", nato: /^[0-9a-z]{1,10}$/.test(x.nato || "") ? x.nato : "",
    ep: /^[\w.-]{1,40}$/.test(x.ep || "") ? x.ep : "", url: typeof x.url === "string" && /^https?:\/\//.test(x.url) && x.url.length < 600 ? x.url : "",
    nota: typeof x.nota === "string" ? x.nota.slice(0, APP_NOTA_MAX) : "", quando: Number.isSafeInteger(x.quando) ? x.quando : ora, mod: ora };
  return p.paziente || p.cognome ? p : null;
}
// Le letture: ogni pannello che si apre ne chiede una (ogni pagina del gestionale): quelle entro APP_FRESCA dall'ultima,
// o mentre una è per strada, hanno la stessa risposta — una sola richiesta al ponte. «Da rivedere» aperto: `forza`.
const APP_FRESCA = 30e3;
let appLettura = null;
function appLeggi(forza = false) {
  if (appLettura && (!appLettura.fine || (!forza && Date.now() - appLettura.fine < APP_FRESCA))) return appLettura.p;
  const x = { p: null, fine: 0 };
  x.p = appFai().then((r) => { x.fine = Date.now(); if (!r.ok || r.offline || r.senza) x.fine = 1; return r; });
  appLettura = x;
  return x.p;
}
// Una cosa alla volta: le letture e le scritture dei pin e i cambi di chiave (appuntiDalTel) non si incrociano — una
// scrittura partita con la chiave di prima non ricrea lassù il suo id dopo che i pin sono passati a un'altra.
let appFila = Promise.resolve();
function appInFila(f) {
  const p = appFila.then(f, f);
  appFila = p.catch(() => {});
  return p;
}
// leggi (cambia assente) o cambia: { ok, pin, senza? (nessuna chiave: il telefono non l'ha ancora data), offline? }
function appFai(cambia = null) {
  if (cambia) appLettura = null;
  return appInFila(() => appFaiOra(cambia));
}
async function appFaiOra(cambia = null) {
  await appRuotaSePuoi();   // (una revoca coi pin ancora sotto la chiave di prima: prima si spostano)
  const c = await appChiavi();
  if (!c) return { ok: !cambia, senza: true, pin: (await appCopia()).pin, ...(cambia ? { errore: "Prima collega l'iPhone una volta: la chiave di Da rivedere la dà lui" } : {}) };
  try {
    const r = await PonteCripto.appuntiFai(c, appPosta, cambia, appStanza());
    await appSalvaCopia(r.doc.pin);
    return { ok: true, pin: r.doc.pin };
  } catch (e) {
    return { ok: !cambia, offline: true, stato: (e && e.stato) || 0, pin: (await appCopia()).pin, ...(cambia ? { errore: "Ponte non raggiungibile: non salvato" } : {}) };
  }
}
// la stanza del ponte di questo PC e le sue chiavi d'entrata: la prima scrittura crea gli appunti lassù solo con la
// prova di una stanza (worker/ponte-logica.js, Stanza.provaAppunti)
const appStanza = () => (pt.coppia && pt.entra ? { r: ponteStanza(),
  entra: [pt.entra.pc, pt.entra.tel, pt.qr && pt.qr.entra.pc, pt.prossima && pt.prossima.entra.pc].filter(Boolean) } : null);
const appNuovoK = () => PonteCripto.b64u(PonteCripto.casuale(9));
async function appAggiungi(x) {
  const p = appPin(x);
  if (!p) return { ok: false, errore: "Paziente senza nome" };
  // lo stesso paziente già col pin (lo stesso CF, o lo stesso indirizzo): si aggiorna la nota
  return appFai((d) => {
    const k = Object.keys(d.pin).find((q) => (p.cf && d.pin[q].cf === p.cf) || (p.url && d.pin[q].url === p.url)) || appNuovoK();
    return { ...d, pin: { ...d.pin, [k]: { ...p, quando: d.pin[k] ? d.pin[k].quando : p.quando } } };
  });
}
const appTogli = (k) => appFai((d) => { const pin = { ...d.pin }; delete pin[k]; return { ...d, pin, via: { ...d.via, [k]: Date.now() } }; });
const appElimina = () => appInFila(appEliminaOra);
async function appEliminaOra() {
  const c = await appChiavi();
  if (!c) return { ok: false, errore: "Nessun pin" };
  const r = await PonteCripto.appuntiElimina(c, appPosta).catch(() => ({ stato: 0 }));
  if (r.stato !== 200) return { ok: false, errore: "Ponte non raggiungibile: niente eliminato" };
  await chrome.storage.local.remove(APP_COPIA);
  return { ok: true, pin: {} };
}

// La GENERAZIONE della chiave dei pin: un numero piccolo accanto alla chiave (nella cassa, qui e sul telefono), e
// con lei nella sessione cifrata (`k` e `g`, nei due sensi). Una chiave senza è la generazione 0. Ogni cambio di
// chiave per una revoca (appuntiRuota) fa la generazione dopo: così, fra due chiavi diverse, si sa quale è la nuova.
const appGen = (x) => (x && Number.isSafeInteger(x.gen) && x.gen >= 0 ? x.gen : 0);
const appGenDi = (g) => (Number.isSafeInteger(g) && g >= 0 && g < 1e6 ? g : 0);

// Dal telefono, nella sessione cifrata (ponte-sw.js, ponteRisposta): la chiave degli appunti. Il telefono manda
// la sua (`k`, con la sua generazione `g`); senza, il PC gli ridà la sua (un telefono nuovo, o reinstallato);
// nessuno dei due l'ha: «» — la crea il telefono, e la manda. Il PC risponde con la chiave (e la generazione) che
// tutti e due tengono da adesso: il telefono, se non è la sua, prende quella. Due chiavi diverse: appRiunisci.
const appuntiDalTel = (d) => appInFila(() => appDalTel(d));
// I pin di questo PC sono del telefono di chi li ha (l'operatore accanto alla chiave): la chiave va solo al telefono
// di un'associazione fatta da lui (ponteChi). Una chiave senza operatore (di prima della 3.94): com'è per il pannello
// (appPuoQui) — dell'operatore dell'associazione, se è lui che c'è adesso nel gestionale, e da allora segnata.
// Il telefono di un altro (un collega che ha fatto «Nuovo QR» qui): come se il PC non avesse chiave — si fa la sua,
// che il PC non prende; i pin di prima restano lassù, sotto la loro chiave, e il telefono che li ha li vede ancora.
async function appTelSuo(mia) {
  const c = pt.coppia, suo = c && !c.pausa ? c.operatore || "" : "";
  if (!suo) return false;
  if (mia.operatore) return ponteChi(mia.operatore) === ponteChi(suo);
  const ora = await ponteOperatoreOra().catch(() => "");
  if (!ora || ponteChi(ora) !== ponteChi(suo)) return false;
  const x = { ...mia, operatore: suo };
  await cassaScrivi(APP_CASSA, x);
  appTenuta = x;
  return true;
}
async function appDalTel(d) {
  await appRuotaSePuoi();   // (prima la chiave nuova di una revoca rimasta a metà: è lei che il telefono riceve)
  const mia = await appChiave();
  const estraneo = !!mia && !(await appTelSuo(mia).catch(() => false));
  if (typeof d.k === "string" && d.k) {
    let raw;
    try { raw = PonteCripto.daB64u(d.k); } catch { return { ok: false, errore: "Chiave dei pin non valida" }; }
    if (raw.length !== 32) return { ok: false, errore: "Chiave dei pin non valida" };
    const gTel = appGenDi(d.g);
    const miaK = mia ? PonteCripto.b64u(await PonteCripto.appuntiSvolgi(mia).catch(() => new Uint8Array())) : "";
    if (miaK === d.k) {
      // (la stessa chiave: niente da fare — la generazione più alta delle due, se il telefono ne sa una di più; e, 3.99.4,
      // il segno che il telefono di QUESTA associazione la ha: «Dimentica» potrà toglierla da qui senza perdere niente)
      const tel = pt.coppia && typeof pt.coppia.id === "string" ? pt.coppia.id : "";
      if (gTel > appGen(mia) || (tel && mia.tel !== tel)) { const x = { ...mia, gen: Math.max(gTel, appGen(mia)), ...(tel ? { tel } : {}) }; await cassaScrivi(APP_CASSA, x); appTenuta = x; }
      return { ok: true, dati: { k: d.k, g: Math.max(gTel, appGen(mia)) } };
    }
    // (il telefono di un altro: la sua chiave resta sua — il PC non la prende, non unisce, non gli dà la propria)
    if (estraneo) return { ok: true, dati: { k: d.k, g: gTel } };
    // (nessuna chiave qui, o una rovinata che non si apre più: quella del telefono, come sempre)
    if (!miaK) { await appTieni(raw, gTel, true); return { ok: true, dati: { k: d.k, g: gTel } }; }
    return { ok: true, dati: await appRiunisci(mia, miaK, raw, d.k, gTel) };
  }
  return { ok: true, dati: mia && !estraneo ? { k: PonteCripto.b64u(await PonteCripto.appuntiSvolgi(mia)), g: appGen(mia) } : { k: "" } };
}
// «Nuovo QR» al posto di un'associazione usata (ponte-sw.js, ponteAssocia): i pin passano a una chiave nuova perché
// il telefono di prima non li legga più. Non serve, e non si fa, quando quel telefono è proprio di chi ha i pin (la
// chiave è dell'operatore dell'associazione) e il QR lo fa un altro utente del gestionale: così il medico non perde
// i suoi pin sul telefono e sugli altri PC. Senza chiave, o senza sapere chi c'è: si cambia, come sempre.
// Prima che l'associazione cambi o se ne vada (ponte-sw.js: ponteAssocia, ponteVia): una chiave ancora senza
// operatore (di prima della 3.94) è di chi ha fatto l'associazione che c'è adesso — il suo telefono l'ha — e la si
// segna sua, finché lo si sa. Dopo, il prossimo che si associa qui non se la prende.
const appuntiTimbra = () => appInFila(async () => {
  const mia = await appChiave(), c = pt.coppia;
  if (!mia || mia.operatore || !c || !c.usata || !c.operatore) return;
  const x = { ...mia, operatore: c.operatore };
  await cassaScrivi(APP_CASSA, x);
  appTenuta = x;
});
async function appuntiRuotaServe() {
  const mia = await appChiave();
  if (!mia || !mia.operatore || !pt.coppia || !pt.coppia.operatore || ponteChi(pt.coppia.operatore) !== ponteChi(mia.operatore)) return true;
  const ora = await ponteOperatoreOra().catch(() => "");
  return !ora || ponteChi(ora) === ponteChi(mia.operatore);
}
async function appTieni(raw, gen = 0, delTel = false) {
  // (la chiave arriva dal telefono dell'associazione: i pin sono del suo operatore — appPuoQui)
  const operatore = (pt.coppia && !pt.coppia.pausa && (pt.coppia.operatore || (await ponteOperatoreOra()))) || "";
  // (`tel`, 3.99.4: presa così com'era dal telefono di questa associazione — lui la ha: appuntiDimenticaTel)
  const tel = delTel && pt.coppia && typeof pt.coppia.id === "string" ? pt.coppia.id : "";
  const x = { ...(await PonteCripto.appuntiAvvolgi(raw)), gen, ...(operatore ? { operatore } : {}), ...(tel ? { tel } : {}) };
  await cassaScrivi(APP_CASSA, x);
  appTenuta = x;
  await chrome.storage.local.remove(APP_COPIA);   // (la copia era di un'altra chiave)
  appLettura = null;
  await appFaiOra().catch(() => {});   // (i pin di questa chiave, una volta: le schede del gestionale li vedono — appunti.copia)
}
// Il PC e il telefono con due chiavi diverse: si leggono tutte e due le copie lassù.
//   - generazioni diverse: vince SEMPRE la più alta (la chiave di dopo una revoca), da qualunque parte stia; i pin
//     dell'altra copia passano dentro la sua (pin per pin, niente cade) e poi l'altra copia si toglie. Mai unire
//     sotto la chiave di una generazione più bassa: un PC rimasto alla chiave di prima, con un pin fatto lì
//     intanto, non disfa la revoca fatta su un altro;
//   - la stessa generazione (un telefono nuovo associato prima a un PC senza chiave, che ne ha fatta una):
//     una senza pin → vince l'altra (nessun pin da nessuna parte: quella del telefono); pin da tutte e due le
//     parti → uniti sotto la chiave del PC.
// La copia che perde si toglie solo dopo che l'unione è scritta e riletta, e solo se intanto nessuno ci ha scritto
// (elimina con la versione: compare-and-set). Il ripetitore non risponde: niente cambia, ognuno la sua; si
// riprova alla prossima sessione. Ritorna { k, g }: la chiave da tenere (base64url) e la sua generazione.
async function appRiunisci(mia, miaK, rawTel, kTel, gTel) {
  const gPc = appGen(mia);
  const cPc = await PonteCripto.appuntiChiavi(mia.hk), cTel = await PonteCripto.appuntiChiavi(rawTel);
  const quanti = (x) => Object.keys(x.doc.pin).length;
  const restaTel = { k: kTel, g: gTel };
  let pc, tel;
  try {
    pc = await PonteCripto.appuntiFai(cPc, appPosta);
    tel = await PonteCripto.appuntiFai(cTel, appPosta);
  } catch {
    ponteNota("pin: chiavi diverse, ponte non raggiungibile — si riprova alla prossima sessione");
    return restaTel;
  }
  // (best effort: la copia senza pin dell'altra chiave, via — con la sua versione: se intanto ha un pin, resta)
  const togli = (c, x) => (x.v > 0 ? PonteCripto.appuntiElimina(c, appPosta, x.v).catch(() => {}) : null);
  try {
    // vince il PC (la sua generazione è più alta; o la stessa, coi pin lui e non il telefono, o coi pin tutti e due)
    const vincePc = gPc !== gTel ? gPc > gTel : quanti(pc) > 0;
    const [cV, vinta, cP, persa] = vincePc ? [cPc, pc, cTel, tel] : [cTel, tel, cPc, pc];
    let finale = vinta;
    if (quanti(persa)) finale = await appUnisciIn(cV, cP, persa);
    else await togli(cP, persa);
    if (vincePc) { await appSalvaCopia(finale.doc.pin); appLettura = null; }
    else await appTieni(rawTel, gTel, true);
    ponteNota(`pin: chiavi riunite, ${quanti(finale)} pin`);
    return vincePc ? { k: miaK, g: gPc } : restaTel;
  } catch {
    // (a metà: la copia che vince ha già l'unione, o no; l'altra c'è ancora — niente perso, si rifà)
    ponteNota("pin: chiavi diverse, ponte non raggiungibile — si riprova alla prossima sessione");
    return restaTel;
  }
}
// I pin della copia `da` (con la sua chiave cDa, letta: { v, doc }) dentro quella di cIn: scritti (compare-and-set,
// pin per pin), riletti, e solo allora la copia `da` tolta — con la sua versione: se intanto qualcuno ci ha scritto
// (409, con la copia nuova), si rifà. `stanza`: la prova per creare cIn lassù, se non c'è ancora. Ritorna la copia
// riletta ({ v, doc }).
async function appUnisciIn(cIn, cDa, da, stanza = appStanza()) {
  for (let giro = 0; giro < 3; giro++) {
    await PonteCripto.appuntiFai(cIn, appPosta, (d) => PonteCripto.appuntiUnisci(d, da.doc), stanza);
    const riletto = await PonteCripto.appuntiFai(cIn, appPosta);
    if (appManca(da.doc, riletto.doc)) throw new Error("riletto senza un pin");
    const e = await PonteCripto.appuntiElimina(cDa, appPosta, da.v);
    if (e.stato === 200 || e.stato === 404) return riletto;
    if (e.stato !== 409) throw new Error("appunti: " + e.stato);
    da = { v: e.json.v | 0, doc: await PonteCripto.appuntiApri(cDa, e.json.blob) };   // (scritto intanto: si rifà)
  }
  throw new Error("appunti: troppi conflitti");
}
// riletto lassù, manca un pin di quelli scritti (e non è stato tolto dopo)?
const appManca = (atteso, riletto) => Object.entries(atteso.pin).some(([k, p]) => !riletto.pin[k] && !((riletto.via[k] || 0) >= (p.mod || 0)));

// «Revoca», il cambio di telefono e un QR nuovo al posto di un'associazione usata (ponte-sw.js: ponteVia,
// ponteCambio, ponteAssocia): il telefono di prima ha la chiave dei pin, e con lei li leggerebbe (e li toglierebbe)
// da ovunque. Il PC li sposta sotto una chiave nuova A″, della generazione dopo: scritti sotto il nuovo id,
// riletti, poi tolto quello di prima (appUnisciIn); A″ è la sua, e il prossimo telefono che si associa la riceve.
// Gli altri PC del medico, con la chiave di prima, passano ad A″ quando incontrano il telefono (la generazione più
// alta vince, appRiunisci), coi pin fatti lì intanto, e la copia di prima se ne va.
// A″ (con la generazione) sta nella cassa (APP_RUOTA) da subito, finché lo spostamento non è finito: senza
// ripetitore, oltre il tempo, o senza una stanza per creare il nuovo id lassù, resta da fare — alla prossima lettura
// con un'associazione, o al prossimo telefono che si associa, prima di dargli la chiave.
const APP_RUOTA = "appunti.ruota";      // la cassa: A″, come APP_CASSA (con `gen`), finché i pin non ci sono passati
let APP_RUOTA_MAX = 8e3;                // «Revoca» non aspetta i pin più di tanto: l'associazione si toglie comunque
let appRuotaDetta = false;
let appStanzaPresa = null;              // la prova della stanza presa prima di togliere l'associazione (per crearlo lassù)
async function appuntiRuota() {
  const mia = await appChiave();
  if (!mia) return { ok: true };   // (nessuna chiave dei pin: niente da spostare)
  // (segnato subito, fuori dalla fila: qualunque cosa succeda dopo, lo spostamento resta da fare)
  if (!(await cassaLeggi(APP_RUOTA).catch(() => null))) {
    await cassaScrivi(APP_RUOTA, { ...(await PonteCripto.appuntiAvvolgi(PonteCripto.casuale(32))), gen: appGen(mia) + 1 });
  }
  appRuotaDetta = false;
  appStanzaPresa = appStanza() || appStanzaPresa;
  return appInFila(() => appRuotaOra(appStanza() || appStanzaPresa));
}
// «Revoca» e il QR nuovo: al più APP_RUOTA_MAX; oltre (o un errore), lo spostamento resta da fare e chi chiama va avanti
async function appuntiRuotaEntro() {
  let t;
  const tardi = new Promise((ok) => { t = setTimeout(() => ok({ ok: false, tardi: true }), APP_RUOTA_MAX); });
  const r = await Promise.race([appuntiRuota().catch(() => ({ ok: false })), tardi]);
  clearTimeout(t);
  if (!r.ok && !appRuotaDetta) { appRuotaDetta = true; ponteNota("pin: chiave da cambiare, ponte non raggiungibile — alla prossima occasione"); }
  return r;
}
async function appRuotaSePuoi() {
  if (appStanza() && (await cassaLeggi(APP_RUOTA).catch(() => null))) await appRuotaOra(appStanza());
}
async function appRuotaOra(stanza) {
  const nuova = await cassaLeggi(APP_RUOTA).catch(() => null);
  if (!nuova || !nuova.hk) return { ok: true };
  const mia = await appChiave();
  const byte = async (x) => PonteCripto.b64u(await PonteCripto.appuntiSvolgi(x).catch(() => new Uint8Array()));
  // (nessuna chiave, o è già A″ — spostati, e la cassa non l'ha ancora saputo; o qui c'è già una chiave di una
  // generazione pari o più alta, da un telefono: niente da fare)
  if (!mia || appGen(mia) >= appGen(nuova) || (await byte(mia)) === (await byte(nuova))) { await cassaTogli(APP_RUOTA).catch(() => {}); return { ok: true }; }
  const cV = await PonteCripto.appuntiChiavi(mia.hk), cN = await PonteCripto.appuntiChiavi(nuova.hk);
  try {
    const r = await PonteCripto.appuntiFai(cV, appPosta);
    const riletto = r.v > 0 ? await appUnisciIn(cN, cV, r, stanza) : null;
    // (la chiave nuova è degli stessi pin: lo stesso operatore — appPuoQui)
    const x = { ...nuova, ...(mia.operatore ? { operatore: mia.operatore } : {}) };
    await cassaScrivi(APP_CASSA, x);
    appTenuta = x;
    await cassaTogli(APP_RUOTA).catch(() => {});
    if (riletto) await appSalvaCopia(riletto.doc.pin);
    appLettura = null; appRuotaDetta = false; appStanzaPresa = null;
    ponteNota(`pin: chiave cambiata, ${riletto ? Object.keys(riletto.doc.pin).length : 0} pin`);
    return { ok: true };
  } catch {
    if (!appRuotaDetta) ponteNota("pin: chiave da cambiare, ponte non raggiungibile — alla prossima occasione");
    appRuotaDetta = true;
    return { ok: false, offline: true };
  }
}
// (3.99.4) «Dimentica» (o «Scollega il PC») sul telefono: il telefono butta questo PC, e il medico ha chiesto che
// «toglie ogni tipo di associazione e quant'altro». Qui restavano la chiave dei pin e la copia in chiaro
// (`appunti.copia`: nomi, codici fiscali, nascite, note) — e il PC continuava a leggerle e scriverle.
// NON come una revoca: una revoca sposta i pin sotto una chiave nuova che ha solo questo PC (contro il telefono di
// prima); qui il telefono è quello del medico, e spostarli gli toglierebbe i suoi pin (e a tutti gli altri suoi PC).
// Si toglie invece la copia di QUESTO PC — la chiave e la copia in chiaro — solo quando non si perde niente: il
// telefono di questa associazione ha mostrato di avere la stessa chiave (`tel`, appDalTel/appTieni) e nessuno
// spostamento di una revoca è a metà (APP_RUOTA). I pin restano lassù, cifrati, e sul telefono. Se no restano qui,
// e il Registro lo dice (il PC è l'unico che di sicuro li apre).
const appuntiDimenticaTel = (coppia) => appInFila(async () => {
  const mia = await appChiave();
  if (!mia) return { tolti: false };
  const ruota = await cassaLeggi(APP_RUOTA).catch(() => null);
  if (ruota || !coppia || mia.tel !== coppia) {
    ponteNota("pin: restano su questo PC — il telefono non ha mostrato di avere la stessa chiave");
    return { tolti: false };
  }
  await cassaTogli(APP_CASSA);
  await chrome.storage.local.remove(APP_COPIA);
  appTenuta = null; appLettura = null;
  ponteNota("pin: chiave e copia tolte da questo PC (restano sul telefono)");
  return { tolti: true };
});
// Dal telefono: «📌» su un paziente — chi è lo dice la scheda del gestionale (cognome, nome, CF, nascita,
// l'indirizzo della sua pagina), poi il pin lassù.
const APP_TEL_NO = "Su questo PC i pin «Da rivedere» sono di un altro medico: da questo iPhone non se ne aggiungono";
const APP_TEL_CHI = "Sul PC non so ancora chi è entrato nel gestionale: apri una sua pagina sul PC e riprova";
async function appuntiPinDalTel(d) {
  const mia = await appChiave();
  if (mia && !(await appInFila(() => appTelSuo(mia)).catch(() => false))) {
    // (l'associazione non sa ancora di chi è — nessuna pagina del gestionale ha detto il nome —: non è «un altro medico»)
    const c = pt.coppia;
    return { ok: false, errore: c && !c.pausa && !c.operatore ? APP_TEL_CHI : APP_TEL_NO };
  }
  const r = await ponteSuScheda("pinDati", { ep: typeof d.ep === "string" && /^[\w.-]{1,40}$/.test(d.ep) ? d.ep : "" });
  if (!r || !r.ok) return r || { ok: false, errore: "Il PC non risponde" };
  const x = await appAggiungi({ ...r.dati, nota: typeof d.nota === "string" ? d.nota : "", quando: Date.now() });
  if (x.ok) { ponteNota("iPhone · pin aggiunto"); await ponteScriviStato(); }
  return x.ok ? { ok: true } : x;
}

// Di chi sono i pin, sul PC (un PC del PS lo usano in tanti): dell'operatore del gestionale che c'era quando la
// chiave è arrivata (`operatore`, accanto alla chiave nella cassa: appTieni). Dal pannello si leggono, si scrivono e
// si tolgono solo con lui nel gestionale: un altro utente, il PC in pausa per il cambio turno (ponte-sw.js,
// ponteOperatoreVisto), o nessun nome letto dalla testata → niente, nemmeno la copia sul PC. Una chiave di prima
// della 3.94 senza operatore: è dell'operatore dell'associazione, se è lui che c'è adesso (e da allora lo si sa).
// Il telefono no: è del medico, e in pausa si ferma da sé.
const APP_NON_TUO = "I pin sono del medico che ha associato l'iPhone: con un altro utente del gestionale non si aprono";
const APP_CHI = "Non so chi è entrato nel gestionale su questo PC: ricarica la pagina del gestionale e riprova";
const APP_RIASSOCIA = "Per riaprire i pin associa di nuovo l'iPhone: sono legati al telefono che li ha creati";
// true, o perché no: "altro" (un altro utente, o la pausa) · "ignoto" (nessun nome letto dalla testata) ·
// "riassocia" (una chiave di prima della 3.94, senza operatore, e nessuna associazione che dica di chi è)
async function appPuoQui() {
  const mia = await appChiave();
  if (!mia) return true;   // (nessuna chiave: nessun pin qui — il pannello dice di collegare l'iPhone)
  // (al risveglio del service worker: l'associazione ancora da leggere, e il nome che la pagina sta dicendo proprio
  // adesso — ponte-sw.js lo scrive dopo `ponteCaricato`: lo si aspetta, e senza nome si riguarda una volta)
  try { await Promise.race([ponteCaricato, new Promise((f) => setTimeout(f, 10e3))]); } catch { /* niente: si decide con quello che c'è */ }
  // (nessuno può più dire di chi sono: chiusi — il primo che passa non se li prende — e la via d'uscita è il QR)
  if (!mia.operatore && !pt.coppia) return "riassocia";
  let ora = await ponteOperatoreOra().catch(() => "");
  if (!ora) { await new Promise((f) => setTimeout(f, 600)); ora = await ponteOperatoreOra().catch(() => ""); }
  if (pt.coppia && pt.coppia.pausa) return "altro";
  if (!ora) return "ignoto";
  if (mia.operatore) return ponteChi(ora) === ponteChi(mia.operatore) || "altro";
  const suo = pt.coppia && pt.coppia.operatore;
  if (!suo || ponteChi(ora) !== ponteChi(suo)) return "altro";
  const x = { ...mia, operatore: suo };
  await cassaScrivi(APP_CASSA, x);
  appTenuta = x;
  return true;
}
const appRifiuto = (perche) => ({ ok: false, rifiutato: true, errore: perche === "ignoto" ? APP_CHI : perche === "riassocia" ? APP_RIASSOCIA : APP_NON_TUO, pin: {} });
// (in fila: la chiave non cambia fra il controllo e la scrittura dell'operatore)
const appSeQui = (f) => appInFila(appPuoQui).catch(() => "ignoto").then((si) => (si === true ? f() : appRifiuto(si)));

// Dalle pagine del gestionale (il pannello): { t: "appunti", azione: leggi|aggiungi|togli|elimina|copia }
// («Dimentica i dati…» non tocca i pin: non sono del turno — se ne vanno solo con «Elimina tutti…» di Da rivedere)
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.t !== "appunti" || !sender || !sender.tab || !sulGestionale(sender.url)) return;
  const fai = (f) => { appSeQui(f).then(reply, (e) => reply({ ok: false, errore: corto(e && e.message || e, 80) })); return true; };
  if (msg.azione === "leggi") return fai(() => appLeggi(msg.forza === true));
  if (msg.azione === "aggiungi" && msg.pin && typeof msg.pin === "object") return fai(() => appAggiungi(msg.pin));
  if (msg.azione === "togli" && typeof msg.k === "string" && /^[\w-]{1,20}$/.test(msg.k)) return fai(() => appTogli(msg.k));
  if (msg.azione === "elimina") return fai(() => appElimina());
  if (msg.azione === "copia") return fai(() => appCopia().then((c) => ({ ok: true, pin: c.pin || {} })));
});
/* exported appuntiDalTel, appuntiDimenticaTel, appuntiPinDalTel, appuntiRuota, appuntiRuotaEntro, appuntiRuotaServe, appuntiTimbra, cassaTogli */
