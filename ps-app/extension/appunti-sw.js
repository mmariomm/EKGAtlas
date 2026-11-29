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
 * tocca (i pin non sono del turno). Tutte e due se ne vanno solo con «Elimina tutti…» di Da rivedere.
 * Nel registro: «pin aggiunto/tolto», mai il nome, la nota o il codice fiscale.
 */
/* global pt, ponteStanza, PonteCripto, cassaLeggi, cassaScrivi, cassaTogli, ponteIndirizzo, ponteSuScheda, ponteNota, ponteScriviStato, sulGestionale, corto */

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

// Dal telefono, nella sessione cifrata (ponte-sw.js, ponteRisposta): la chiave degli appunti. Il telefono manda
// la sua (`k`); senza, il PC gli ridà la sua (un telefono nuovo, o reinstallato); nessuno dei due l'ha: «» — la
// crea il telefono, e la manda. Il PC risponde con la chiave che tutti e due tengono da adesso (`k`: il telefono,
// se non è la sua, prende quella). Le due chiavi diverse: appRiunisci, mai una al posto dell'altra a occhi chiusi.
const appuntiDalTel = (d) => appInFila(() => appDalTel(d));
async function appDalTel(d) {
  await appRuotaSePuoi();   // (prima la chiave nuova di una revoca rimasta a metà: è lei che il telefono riceve)
  const mia = await appChiave();
  if (typeof d.k === "string" && d.k) {
    let raw;
    try { raw = PonteCripto.daB64u(d.k); } catch { return { ok: false, errore: "Chiave dei pin non valida" }; }
    if (raw.length !== 32) return { ok: false, errore: "Chiave dei pin non valida" };
    const miaK = mia ? PonteCripto.b64u(await PonteCripto.appuntiSvolgi(mia).catch(() => new Uint8Array())) : "";
    if (miaK === d.k) return { ok: true, dati: { k: d.k } };
    // (nessuna chiave qui, o una rovinata che non si apre più: quella del telefono, come sempre)
    if (!miaK) { await appTieni(raw); return { ok: true, dati: { k: d.k } }; }
    return { ok: true, dati: { k: await appRiunisci(mia, miaK, raw, d.k) } };
  }
  return { ok: true, dati: { k: mia ? PonteCripto.b64u(await PonteCripto.appuntiSvolgi(mia)) : "" } };
}
async function appTieni(raw) {
  const x = await PonteCripto.appuntiAvvolgi(raw);
  await cassaScrivi(APP_CASSA, x);
  appTenuta = x;
  await chrome.storage.local.remove(APP_COPIA);   // (la copia era di un'altra chiave)
  appLettura = null;
  await appFaiOra().catch(() => {});   // (i pin di questa chiave, una volta: le schede del gestionale li vedono — appunti.copia)
}
// Il PC e il telefono con due chiavi diverse (un telefono nuovo associato prima a un PC senza chiave, che ne ha fatta
// una; un PC che ha ancora quella di prima di una revoca, 2): si leggono tutte e due le copie lassù.
//   - una senza pin: vince l'altra, e la sua chiave è quella di tutti e due (senza pin né l'una né l'altra: quella
//     del telefono — mai resuscitare la chiave di prima di una revoca);
//   - pin da tutte e due le parti: uniti pin per pin (appuntiUnisci: vince la modifica più recente, niente cade)
//     sotto la chiave del PC; la copia dell'altra chiave si toglie solo dopo che l'unione è scritta e riletta, e
//     solo se intanto nessuno ci ha scritto (elimina con la versione: compare-and-set).
// Il ripetitore non risponde: niente cambia, ognuno la sua; si riprova alla prossima sessione.
// Ritorna la chiave da tenere (base64url).
async function appRiunisci(mia, miaK, rawTel, kTel) {
  const cPc = await PonteCripto.appuntiChiavi(mia.hk), cTel = await PonteCripto.appuntiChiavi(rawTel);
  const quanti = (x) => Object.keys(x.doc.pin).length;
  let pc, tel;
  try {
    pc = await PonteCripto.appuntiFai(cPc, appPosta);
    tel = await PonteCripto.appuntiFai(cTel, appPosta);
  } catch {
    ponteNota("pin: chiavi diverse, ponte non raggiungibile — si riprova alla prossima sessione");
    return kTel;
  }
  // (best effort: la copia senza pin dell'altra chiave, via — con la sua versione: se intanto ha un pin, resta)
  const togli = (c, x) => (x.v > 0 ? PonteCripto.appuntiElimina(c, appPosta, x.v).catch(() => {}) : null);
  try {
    if (quanti(pc) && !quanti(tel)) {
      await togli(cTel, tel);
      await appSalvaCopia(pc.doc.pin);
      ponteNota(`pin: chiavi riunite, ${quanti(pc)} pin`);
      return miaK;
    }
    if (!quanti(pc)) {
      await togli(cPc, pc);
      await appTieni(rawTel);
      ponteNota(`pin: chiavi riunite, ${quanti(tel)} pin`);
      return kTel;
    }
    // pin da tutte e due le parti: sotto la chiave del PC
    for (let giro = 0; giro < 3; giro++) {
      const atteso = PonteCripto.appuntiUnisci(pc.doc, tel.doc);
      await PonteCripto.appuntiFai(cPc, appPosta, (d) => PonteCripto.appuntiUnisci(d, tel.doc), appStanza());
      const riletto = await PonteCripto.appuntiFai(cPc, appPosta);
      if (appManca(atteso, riletto.doc)) throw new Error("riletto senza un pin");
      const e = await PonteCripto.appuntiElimina(cTel, appPosta, tel.v);
      if (e.stato === 409) {   // (qualcuno ha scritto sotto l'altra chiave intanto: si riunisce di nuovo)
        pc = riletto;
        tel = { v: e.json.v | 0, doc: await PonteCripto.appuntiApri(cTel, e.json.blob) };
        continue;
      }
      if (e.stato !== 200) throw new Error("appunti: " + e.stato);
      await appSalvaCopia(riletto.doc.pin);
      appLettura = null;
      ponteNota(`pin: chiavi riunite, ${Object.keys(riletto.doc.pin).length} pin`);
      return miaK;
    }
    throw new Error("appunti: troppi conflitti");
  } catch {
    // (a metà: la copia del PC ha già l'unione, o no; quella del telefono c'è ancora — niente perso, si rifà)
    ponteNota("pin: chiavi diverse, ponte non raggiungibile — si riprova alla prossima sessione");
    return kTel;
  }
}
// riletto lassù, manca un pin di quelli scritti (e non è stato tolto dopo)?
const appManca = (atteso, riletto) => Object.entries(atteso.pin).some(([k, p]) => !riletto.pin[k] && !((riletto.via[k] || 0) >= (p.mod || 0)));

// «Revoca» e il cambio di telefono (ponte-sw.js, ponteVia e ponteCambio): il telefono di prima ha la chiave dei pin,
// e con lei li leggerebbe (e li toglierebbe) da ovunque. Il PC li sposta sotto una chiave nuova A″: scritti sotto
// il nuovo id, riletti, poi tolto quello di prima (elimina con la versione: se intanto qualcuno ci ha scritto, si
// rifà con la copia nuova); A″ è la sua, e il prossimo telefono che si associa la riceve (appuntiDalTel). Gli altri
// PC del medico, con la chiave di prima, la cambiano quando incontrano il telefono: la copia di prima non c'è più,
// vince quella nuova (appRiunisci: «una senza pin»), e l'id di prima non torna.
// A″ sta nella cassa (APP_RUOTA) finché lo spostamento non è finito: senza ripetitore, o senza una stanza per creare
// il nuovo id lassù (dopo una revoca la stanza non c'è più), resta da fare — alla prossima lettura con un'associazione,
// o al prossimo telefono che si associa, prima di dargli la chiave.
const APP_RUOTA = "appunti.ruota";      // la cassa: A″, come APP_CASSA, finché i pin non ci sono passati
let appRuotaDetta = false;
const appuntiRuota = () => appInFila(async () => {
  if (!(await appChiave())) return { ok: true };   // (nessuna chiave dei pin: niente da spostare)
  if (!(await cassaLeggi(APP_RUOTA).catch(() => null))) await cassaScrivi(APP_RUOTA, await PonteCripto.appuntiAvvolgi(PonteCripto.casuale(32)));
  appRuotaDetta = false;
  return appRuotaOra(appStanza());
});
async function appRuotaSePuoi() {
  if (appStanza() && (await cassaLeggi(APP_RUOTA).catch(() => null))) await appRuotaOra(appStanza());
}
async function appRuotaOra(stanza) {
  const nuova = await cassaLeggi(APP_RUOTA).catch(() => null);
  if (!nuova || !nuova.hk) return { ok: true };
  const mia = await appChiave();
  const byte = async (x) => PonteCripto.b64u(await PonteCripto.appuntiSvolgi(x).catch(() => new Uint8Array()));
  // (nessuna chiave, o è già A″ — spostati, e la cassa non l'ha ancora saputo: niente da fare)
  if (!mia || (await byte(mia)) === (await byte(nuova))) { await cassaTogli(APP_RUOTA).catch(() => {}); return { ok: true }; }
  const cV = await PonteCripto.appuntiChiavi(mia.hk), cN = await PonteCripto.appuntiChiavi(nuova.hk);
  try {
    let r = await PonteCripto.appuntiFai(cV, appPosta), riletto = null;
    for (let giro = 0; r.v > 0; giro++) {
      if (giro >= 3) throw new Error("appunti: troppi conflitti");
      await PonteCripto.appuntiFai(cN, appPosta, (d) => PonteCripto.appuntiUnisci(d, r.doc), stanza);
      riletto = await PonteCripto.appuntiFai(cN, appPosta);
      if (appManca(r.doc, riletto.doc)) throw new Error("riletto senza un pin");
      const e = await PonteCripto.appuntiElimina(cV, appPosta, r.v);
      if (e.stato === 200 || e.stato === 404) break;
      if (e.stato !== 409) throw new Error("appunti: " + e.stato);
      r = { v: e.json.v | 0, doc: await PonteCripto.appuntiApri(cV, e.json.blob) };   // (scritto intanto: si rifà)
    }
    await cassaScrivi(APP_CASSA, nuova);
    appTenuta = nuova;
    await cassaTogli(APP_RUOTA).catch(() => {});
    if (riletto) await appSalvaCopia(riletto.doc.pin);
    appLettura = null; appRuotaDetta = false;
    ponteNota(`pin: chiave cambiata, ${riletto ? Object.keys(riletto.doc.pin).length : 0} pin`);
    return { ok: true };
  } catch {
    if (!appRuotaDetta) ponteNota("pin: chiave da cambiare, ponte non raggiungibile — alla prossima occasione");
    appRuotaDetta = true;
    return { ok: false, offline: true };
  }
}
// Dal telefono: «📌» su un paziente — chi è lo dice la scheda del gestionale (cognome, nome, CF, nascita,
// l'indirizzo della sua pagina), poi il pin lassù.
async function appuntiPinDalTel(d) {
  const r = await ponteSuScheda("pinDati", { ep: typeof d.ep === "string" && /^[\w.-]{1,40}$/.test(d.ep) ? d.ep : "" });
  if (!r || !r.ok) return r || { ok: false, errore: "Il PC non risponde" };
  const x = await appAggiungi({ ...r.dati, nota: typeof d.nota === "string" ? d.nota : "", quando: Date.now() });
  if (x.ok) { ponteNota("iPhone · pin aggiunto"); await ponteScriviStato(); }
  return x.ok ? { ok: true } : x;
}

// Dalle pagine del gestionale (il pannello): { t: "appunti", azione: leggi|aggiungi|togli|elimina|copia }
// («Dimentica i dati…» non tocca i pin: non sono del turno — se ne vanno solo con «Elimina tutti…» di Da rivedere)
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.t !== "appunti" || !sender || !sender.tab || !sulGestionale(sender.url)) return;
  const fai = (p) => { p.then(reply, (e) => reply({ ok: false, errore: corto(e && e.message || e, 80) })); return true; };
  if (msg.azione === "leggi") return fai(appLeggi(msg.forza === true));
  if (msg.azione === "aggiungi" && msg.pin && typeof msg.pin === "object") return fai(appAggiungi(msg.pin));
  if (msg.azione === "togli" && typeof msg.k === "string" && /^[\w-]{1,20}$/.test(msg.k)) return fai(appTogli(msg.k));
  if (msg.azione === "elimina") return fai(appElimina());
  if (msg.azione === "copia") return fai(appCopia().then((c) => ({ ok: true, pin: c.pin || {} })));
});
/* exported appuntiDalTel, appuntiPinDalTel, appuntiRuota, cassaTogli */
