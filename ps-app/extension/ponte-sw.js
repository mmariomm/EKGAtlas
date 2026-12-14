/*
 * PS Assist — il PONTE verso l'iPhone, nel service worker (importato da bg.js).
 *
 * Il medico lascia il PC per qualche minuto e dal telefono vuole vedere i
 * pazienti, i loro esiti, ordinare esami, scrivere una nota o un promemoria.
 * Tutto succede QUI, sul PC, col gestionale aperto e col codice di sempre: il
 * telefono manda una domanda, una scheda del gestionale la esegue e risponde.
 *
 * Come si parlano: una presa WebSocket in uscita (wss://, porta 443) verso il
 * ripetitore del ponte (/ponte/ws), che passa i messaggi fra le due prese di
 * una «stanza» senza leggerli né tenerli. I messaggi sono cifrati da un capo
 * all'altro (ponte-cripto.js): la chiave sta solo qui e sul telefono, che l'ha
 * presa dal QR. Il ripetitore vede byte, orari, misure e gli indirizzi IP: mai
 * un nome, un esame, un valore. Il suo indirizzo è fissato nella build
 * (ponte-host.js, da ponte/host.txt): nessuna pagina lo cambia.
 *
 * La chiave sta nella cassa (cassa.js: l'IndexedDB del service worker, una
 * CryptoKey non estraibile — mai in chrome.storage, che gli script delle
 * pagine leggono) finché non la si revoca («Scollega l'iPhone», Nuovo QR, o «Scollega» sul
 * telefono): nessuna scadenza, anche se il browser si chiude e si riapre. Il
 * QR si rivede solo nei primi due minuti, il suo link vale per il primo
 * scambio solo pochi minuti (la «finestra del QR»), e solo finché nessun
 * telefono è entrato; il primo che entra è quello dell'associazione, e un
 * altro telefono con lo stesso QR non entra — salvo «Usa questo telefono»,
 * e solo dentro la finestra del QR.
 *
 * Il QR non è una chiave per sempre (3.87): nella prima sessione il telefono
 * e il PC fanno un ECDH (`rinnova`: le chiavi pubbliche viaggiano nella
 * sessione cifrata, il QR non le ha) e da lì, e da K, una chiave nuova; il
 * primo saluto con quella la fa diventare LA chiave, e K se ne va (finita la
 * finestra del QR). Una foto del QR, o K copiata dopo, non aprono più niente.
 * La stanza sul ripetitore resta quella (il suo numero è nella coppia: si
 * entra con la prova della chiave d'entrata, ponte-logica.js, e il PC le dà
 * alla stanza — la sua e quella del telefono — dalla chiave nuova).
 *
 * La presa sta nel documento fuori schermo (fuori.html, fuori-sw.js), non nel
 * service worker: su Chrome 109 lui si ferma mezzo minuto dopo ogni risveglio,
 * e una presa sua moriva con lui e si rifaceva al risveglio dopo, ogni minuto.
 * Là resta aperta finché serve, col suo battito (un «ping» ogni 30 secondi, a
 * cui il ripetitore risponde da sé), e sveglia il service worker solo quando
 * arriva un messaggio. La sessione col telefono sopravvive al riavvio del
 * service worker: i due numeri del saluto e i conti dei numeri d'ordine stanno
 * in storage.session (mai le chiavi: si rifanno da K), e il telefono continua
 * sulla stessa sessione, senza un saluto nuovo e senza perdere una risposta.
 *
 * La presa c'è solo quando il PC può servire: una scheda del gestionale aperta
 * (non sulla pagina d'accesso), un QR sullo schermo (o la pagina del ponte
 * aperta), un comando del telefono che lavora. Due minuti dopo che niente di
 * questo è vero si chiude, e l'associazione resta: per il telefono il PC «non
 * c'è». Lo si guarda quando una pagina del gestionale si apre, quando va alla
 * pagina d'accesso, quando una scheda si chiude o cambia indirizzo — mai
 * perché il service worker si sveglia, mai a una sveglia. Un PC lasciato
 * acceso, a gestionale chiuso, non apre connessioni. Caduta, la presa si
 * riprova sempre più di rado: da 1 secondo fino a 1 minuto (presa.js).
 *
 * La sessione finisce dopo 3 minuti senza comandi del medico, con «Chiudi la sessione»
 * sul PC, con la revoca, col riavvio
 * dell'estensione o del browser, o quando una scheda del gestionale torna alla pagina
 * d'accesso (l'associazione no: rientrati nel gestionale, il telefono riapre).
 * Mentre è aperta, ogni scheda del gestionale lo dice nell'intestazione del
 * pannello: «iPhone collegato · Chiudi la sessione».
 */
/* global PonteCripto, PONTE_HOST_FISSO, ordLeggi, sulGestionale, leggibileOrd, corto, KEY, REF_TTL, stampaScelte, staDecidiOra, stampaDalTel, stampaTelVista, regElenco, regPezzo, regZipVia, stazioneCollega, Presa, fuoriRipiego, staCambio, cassaLeggi, cassaScrivi, cassaTogli, stazioneChiesta, stazioneDelTelefono, stazioneConferma, stazioneRinomina, stampanteRinomina, stVedi, ospite, stmTolteTel, stmSaluteTel, stmScollega, stmDisinstalla, stmAttive, stzScollega, stz, disSgombera, disCartelle */

const PONTE_HOST_PROVA = "ponte.host";      // storage.local: solo per le prove, e solo verso questo PC
// storage.local, niente di segreto: { id, gen, stanza, creata, usata, dev, nTel, cambiata?, cambi?, rinnovata?, telProva?, suQr? (la chiave di adesso è ancora quella del QR), migrata? (dalla 3.86), rinnovaOk? (il rinnovo si può fare: P2-3), qrLungo? (l'ora in cui la chiave del QR è rimasta aperta oltre la finestra per il telefono entrato: ponteQrLungo), operatore?, pausa? }
// (fino alla 3.86 c'era anche `k`: al primo avvio va nella cassa, e da qui se ne va)
const PONTE_COPPIA = "ponte.coppia";
// la cassa (cassa.js): { id, k (la chiave di adesso), qr? (quella del QR, finché vale la sua finestra), qrRaw? (i suoi
// byte, solo per mostrare il QR: due minuti, e mai dopo il primo telefono), prossima? (quella rinnovata, che aspetta il
// primo saluto), vecchia? ({ entra, fino }: la chiave d'entrata di prima, per provare alla stanza che è ancora lui) }
const PONTE_CASSA = "ponte";
const PONTE_VECCHIA_MAX = 24 * 3600e3;      // la chiave d'entrata di prima resta per tanto (la stanza la cambia alla prima entrata)
const PONTE_PAUSA = "Sul PC è entrato un altro utente: riconferma sul PC";
const PONTE_STATO = "ponte";                // storage.session: quello che le pagine mostrano
// (i nomi delle chiavi lette anche da altri file: archivio.js, PsaArchivio.CHIAVE)
const PONTE_K = PsaArchivio.CHIAVE;
const PONTE_ORDINI = PONTE_K.ponteOrdini;   // storage.session: gli ordini partiti dal telefono (bg.js la ripulisce)
const PONTE_VALORI = PONTE_K.ponteValori;   // storage.session: le schede aperte per «Aggiorna i valori» (bg.js la legge)
const PONTE_CARTELLE = "ponte.cartelle";    // storage.session: le schede aperte per salvare la cartella (solo { ep, ts })
const PONTE_CARTELLA = "ponte.cartella";    // storage.session: l'ultima lettura della cartella di ogni paziente (memoria, mai disco)
const PONTE_REGISTRO = 14 * 3600e3;         // quanto restano gli appunti e il registro dei referti (NON la durata dell'associazione: quella non scade)
const PONTE_INATTIVO = 3 * 60e3;            // senza comandi del medico, la sessione si chiude (il telefono si ricollega in un attimo)
const PONTE_ORDINE_MAX = 30e3;              // un ordine vale 30 secondi dal tocco sul telefono: arrivato dopo, non si fa
const PONTE_BATTITO = 20e3;                 // le scadenze si guardano ogni 20 secondi, finché il service worker è sveglio
const PONTE_SESSIONE = "ponte.sessione";    // storage.session: la sessione col telefono (e il saluto che aspetta), per riprenderla quando il service worker riparte — i due numeri del saluto e i conti, mai le chiavi
const PONTE_ACCESSO = "ponte.accesso";      // storage.session: le schede del gestionale ferme sulla pagina d'accesso (i numeri delle schede)
const PONTE_LAVORO_MAX = 5 * 60e3;          // un comando del telefono che lavora tiene il PC sul ponte al più tanto (poi decide la scheda del gestionale)
const PONTE_SEQ_SALTO = 1000;               // ripresa la sessione, i numeri d'ordine verso il telefono ripartono un po' più avanti (uno mandato e non annotato non si ripete)
const PONTE_QR_MAX = 2 * 60e3;              // il QR si rivede solo per poco
const PONTE_QR_PRIMO = 5 * 60e3;            // e il suo link vale per il primo scambio solo per poco (e una volta sola)
const PONTE_QR_LUNGO = 24 * 3600e3;         // la chiave del QR, per il solo telefono entrato che non ha finito il rinnovo: al più tanto dal QR
const PONTE_PARI_MS = 3e3;                  // (3.96.7) il telefono nella stanza «c'è» per la pagina iPhone solo se resta tanto (una sonda no)
const PONTE_RIENTRA_MS = 12e3;              // il PC rientra nella stanza (le chiavi d'entrata nuove) passato il tempo del saluto del telefono
const PONTE_SALUTO_MAX = 2 * 60e3;          // un saluto senza seguito si dimentica
const PONTE_VALORI_MAX = 150e3;             // «Aggiorna i valori» non aspetta di più
const PONTE_TABELLONE_MAX = 60e3;           // …e una pagina riletta col ⟳ del tabellone (dietro, il telefono può aspettare)
const PONTE_ALTROVE_MS = 5e3;               // finita su un'altra pagina: tanto si aspetta quella dopo
const PONTE_PERSA_MS = 6e3;                 // una scheda dei valori ancora vuota, mai arrivata sul gestionale: la navigazione è persa (come AVVIO_VUOTA del motore)
const PONTE_PAGINE = { PsoPazienti: "la lista dei pazienti", PsoPazientiAmbulatorio: "la lista dei pazienti", PsoPazientiTriage: "la lista del triage",
  PsoEpisodioClinicoTriage: "la pagina del triage", PsoPsoImposta: "la scelta dell'area", PsoPazientiSmart: "la lista dell'ospedale" };
const PONTE_CARTELLA_MAX = 60e3;            // salvare la cartella: aprire, controllare, «Conferma», rileggere
const PONTE_CARTELLA_BYTE = 250e3;          // ponte.cartella in storage.session: al più tanto (caratteri), in tutto
const PONTE_TERAPIE = "ponte.terapie";      // storage.session: le schede aperte per la pagina Terapia (solo { ep, ts, fermo? })
const PONTE_TERAPIA = "ponte.terapia";      // storage.session: l'ultima lettura delle terapie di ogni paziente (memoria, mai disco)
const PONTE_TERAPIA_RQ = "ponte.terapia.rq"; // storage.session: le terapie mandate dal telefono, per numero: { fase, esito } — e (3.98.5) la copia pulita in storage.local
// (3.98.5) un registro dei numeri in storage.local: ci va solo la fase e com'è finita (ok, il dubbio, il perché, l'area
// per «Passa il PC all'area …»), mai l'episodio, la riga della terapia o un nome. Chi legge ha la stessa risposta, senza dati.
function ponteRqPulito(x) {
  if (!x || typeof x !== "object") return {};
  const e = x.esito, o = {};
  if (typeof x.fase === "string") o.fase = x.fase;
  if (e && typeof e === "object") o.esito = e.ok ? { ok: true, ...(e.dati && typeof e.dati.area === "string" ? { dati: { area: corto(e.dati.area, 40) } } : {}) }
    : { ok: false, ...(e.incerto ? { incerto: true } : {}), ...(e.riprova ? { riprova: true } : {}), ...(typeof e.errore === "string" ? { errore: corto(e.errore, 200) } : {}) };
  return o;
}
// Il registro di sempre in storage.session (com'era: la risposta intera, per la sessione) e, accanto, la sua copia pulita
// in storage.local, che regge un riavvio di Chrome. Si legge prima la sessione, poi il locale; si scrive in tutt'e due.
function ponteRqDoppio(chiave) {
  const ses = PsaArchivio.registro({ area: "session", chiave, n: 60, ms: PONTE_REGISTRO, ora: () => ponteOra() });
  const loc = PsaArchivio.registro({ area: "local", chiave, n: 60, ms: PONTE_REGISTRO, ora: () => ponteOra() });
  const tutti = async () => { const s = await ses.tutti(), l = await loc.tutti(); return Object.assign(Object.create(null), l, s); };
  return { chiave, area: "session", tutti, leggi: async (rq) => (await tutti())[rq], cambia: ses.cambia,
    scrivi: async (rq, x) => { await ses.scrivi(rq, x); await loc.scrivi(rq, ponteRqPulito(x)); } };
}
const PONTE_TERAPIA_MAX = 90e3;             // la pagina Terapia: il paziente, il pulsante, la tendina, «Conferma», rileggere
const PONTE_TERAPIA_FERMA = 2 * 60e3;       // la scheda della Terapia tenuta per il telefono: 2 minuti senza lavoro, e si chiude
// i campi della cartella (modulo AmbulatorioPSO) che il telefono può chiedere di scrivere:
// se lo sono davvero lo dice la pagina, campo per campo (readonly, disabled)
const PONTE_CARTELLA_CAMPI = { ANAMNESI: "Anamnesi", MALATTIE_PREGRESSE: "Anamnesi remota", FARMACI_ASSUNTI: "Farmaci", ALLERGIE: "Allergie", ESAME_OBIETTIVO: "Esame obiettivo" };
const PONTE_FRAME_MAX = (1 << 20) - 4096;   // il ripetitore non passa messaggi più grandi
// quanto si aspetta una scheda del gestionale, e il «pong» (i test li accorciano)
const PONTE_ATTESA = { ordina: 25e3, ristampa: 25e3, anagrafica: 25e3, immagine: 25e3, ristampe: 30e3, esiti: 30e3, cartella: 30e3, altro: 10e3, pong: 10e3 };
// Perché una sessione finisce: la frase, la stessa qui, sulla pagina iPhone e sul telefono.
const PONTE_PERCHE = {
  inattivo: "3 minuti senza comandi", "scollegata dal PC": "Chiusa dal PC con «Chiudi la sessione»",
  revocata: "Associazione revocata dal PC", scaduta: "Associazione scaduta", "nuova associazione": "Sul PC c'è un QR nuovo",
  "chiusa dall'iPhone": "Chiusa dall'iPhone", riavvio: "L'estensione sul PC si è riavviata",
  login: "Il gestionale sul PC è tornato alla pagina d'accesso",
  cambiato: "Un altro iPhone ha preso il posto di questo",
  "altro utente": PONTE_PAUSA, dimentica: "I dati del PC sono stati cancellati («Dimentica i dati…»)",
  "scollegata dall'iPhone": "Scollegato dall'iPhone: serve un QR nuovo",
};
const ponteFrase = (perche) => PONTE_PERCHE[perche] || corto(perche, 80) || "Sessione chiusa";

const pt = {
  // k: la chiave di adesso (CryptoKey); chiavi: quello che se ne ricava (la stanza è quella della coppia);
  // entra: le chiavi d'entrata nella stanza; chiaviDi: «id.gen» (anche in storage.session: mai la chiave)
  host: "", coppia: null, k: null, chiavi: null, codice: "", chiaviDi: "", entra: null, cassaDi: "",
  qr: null,            // { k, chiavi, entra }: la chiave del QR, finché vale la sua finestra (e non è già quella di adesso)
  qrRaw: null,         // i suoi byte, solo per disegnare il QR nei primi due minuti
  prossima: null,      // { k, chiavi }: la chiave rinnovata, che aspetta il primo saluto del telefono
  scartata: null,      // { k, chiavi, entra }: nella finestra del QR, la chiave del telefono che un altro ha sostituito («Usa questo telefono»): lui lo sa, e può riprendersi il posto
  vecchia: null,       // { entra, fino }: la chiave d'entrata di prima (per la stanza che non sa ancora quella nuova)
  avviso: null,        // { ts, testo }: un avviso per il PC (un altro iPhone, un altro utente, una stazione da confermare)
  presa: null,         // la presa verso il ripetitore (fuori-sw.js: nel documento fuori schermo)
  lavori: 0,           // i comandi del telefono che stanno lavorando (tengono il PC sul ponte)
  scollegato: 0,       // quando il ripetitore ha detto di no a questo PC (4403)
  attesa: null,        // { canale, ts, dev, nTel, nPc }: un saluto ricevuto, la sessione nuova che aspetta il primo messaggio
  sessione: null,      // { canale, dal, ultimo, n, nTel, nPc, rqSalvo? }
  ripartito: 0, rifiuto: 0, fine: null, registro: [],
  pariDa: 0,           // (3.96.7) da quando il ripetitore dice che il telefono è nella stanza (0: non c'è, o da prima di un riavvio)
  valori: new Map(),   // scheda → { ep, risolvi, promessa }: chi aspetta «Aggiorna i valori», qui
  cartelle: new Map(), // scheda → { ep, fase, campi, risolvi }: una cartella da salvare (i testi solo qui, in memoria)
  terapie: new Map(),  // scheda → { ep, nome, fase, job, prima, risolvi }: la pagina Terapia (leggere, cercare, aggiungere)
  terapiaRq: new Map(), // rq → la terapia dal telefono che sta andando (la stessa risposta a chi la rimanda)
  terapiaDalPc: new Map(), // rq → ts: le terapie partite da «Farmaci» nella Tabella esami del PC (la traccia, e le parole del Registro)
  accette: new Map(),  // scheda → { ep, k, nome, area, rq, fase, risolvi }: «Accetta in ambulatorio» (la lista del triage, la freccia)
  accettaRq: new Map(), // rq → l'accettazione dal telefono che sta andando
  liste: new Map(),    // scheda → { ep, k, nome, nato, risolvi, visto }: la lista dell'area, per chi il PC conosce solo dalla smart
  listaPer: new Map(), // ep (la chiave della smart) → { ts, promessa }: una lettura della sua lista, in corso o fatta da poco
  rinominati: new Map(), // ep della smart → { a, ts }: il suo episodio vero, trovato nella lista della sua area
  areaRq: new Map(),   // rq → «Passa il PC all'area …» dal telefono che sta andando
  areaAttese: new Map(), // rq → chi aspetta com'è finito il passaggio d'area (lo dice la scheda: ponteAreaFatto)
  inVolo: new Map(),   // "tel"+oid → l'ordine che una scheda sta ancora preparando
  fila: Promise.resolve(),
};

const ponteOra = () => Date.now();
const hhmmPonte = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const attendi = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));

function ponteNota(testo) {
  pt.registro.push({ ts: ponteOra(), testo: corto(testo, 160) });
  if (pt.registro.length > 60) pt.registro.splice(0, pt.registro.length - 60);
}
// quello che le pagine possono sapere: niente chiavi, niente QR
function pontePubblico() {
  const s = pt.sessione;
  return {
    host: pt.host, accoppiato: !!pt.coppia, qrFino: pt.coppia && !pt.coppia.usata ? pt.coppia.creata + PONTE_QR_MAX : 0, relay: ponteRelay(), telefono: ponteTelefonoQui(),
    sessione: s ? { dal: s.dal, ultimo: s.ultimo, n: s.n } : null, fine: pt.fine, registro: pt.registro.slice(-60),
    cambiato: (pt.coppia && pt.coppia.cambiata) || 0,   // quando un altro iPhone ha preso il posto del primo
    // (nel ripiego, senza documento fuori schermo, le schede del gestionale svegliano il service worker ogni 30 secondi, come fino alla 3.86)
    sveglia: !!pt.coppia && fuoriRipiego(),
    // un altro utente nel gestionale: l'iPhone è fermo finché il medico non lo riconferma qui
    pausa: pt.coppia && pt.coppia.pausa ? { ts: pt.coppia.pausa.ts, operatore: pt.coppia.pausa.operatore || "", prima: pt.coppia.operatore || "" } : null,
    rinnovata: (pt.coppia && pt.coppia.rinnovata) || 0,   // quando la chiave del QR è stata sostituita da quella nuova
    avviso: pt.avviso,
    // la stazione di stampa che il telefono vuole al posto di quella che c'è: si conferma qui (stazione-sw.js)
    stazioneChiesta: typeof stazioneChiesta === "function" ? stazioneChiesta() : null,
    stazioneTel: typeof stazioneDelTelefono === "function" ? stazioneDelTelefono() : "",
  };
}
// Un avviso che il PC deve far vedere (la pagina iPhone, la spia del pannello, il Registro): anche nel registro del ponte
function ponteAvviso(testo) {
  pt.avviso = { ts: ponteOra(), testo: corto(testo, 160) };
  ponteNota(testo);
}
// (3.96.7) Il telefono nella stanza, per la pagina iPhone («il pannello è aperto sull'iPhone»): con una sessione, o se
// resta almeno PONTE_PARI_MS. La sonda di ⋯ → Dispositivi sul telefono — entra, chiede chi è questo PC, se ne va in un
// secondo — non cambia niente da questa parte: né il registro, né l'associazione, né la sessione (ponteSonda), e
// nemmeno questa riga (né una scrittura dello stato per le pagine). (`pariDa` 0 con il telefono già lì: da prima che il
// service worker ripartisse.)
const ponteTelefonoQui = () => !!pt.presa?.pari && (!!pt.sessione || !!pt.attesa || !pt.pariDa || ponteOra() - pt.pariDa >= PONTE_PARI_MS);
let ponteTPari = 0;
function pontePari() {
  clearTimeout(ponteTPari); ponteTPari = 0;
  pt.pariDa = pt.presa && pt.presa.pari ? ponteOra() : 0;
  if (pt.pariDa && !pt.sessione && !pt.attesa) { ponteTPari = setTimeout(() => { ponteTPari = 0; ponteScriviStato(); }, PONTE_PARI_MS + 100); return; }
  ponteScriviStato();
}
// a che punto è la presa, per le pagine: spento (niente da fare), riposo (associato, ma fuori dal ponte
// perché non serve), collego, su, giu (caduta: si riprova), scollegato (il ripetitore ha detto di no)
function ponteRelay() {
  const p = pt.presa;
  if (!pt.host || !pt.coppia || !p) return "spento";
  if (p.fermo === 4403) return "scollegato";
  if (p.su) return "su";
  if (p.collego) return "collego";
  return p.tenuta ? "giu" : "riposo";
}
// (solo quando cambia: le schede lo ascoltano)
let ponteScritto = "";
function ponteScriviStato() {
  const s = pontePubblico(), firma = JSON.stringify(s);
  if (firma === ponteScritto) return Promise.resolve();
  ponteScritto = firma;
  return chrome.storage.session.set({ [PONTE_STATO]: s }).catch(() => { ponteScritto = ""; });
}
async function ponteScriviCoppia(c) {
  pt.coppia = c;
  await chrome.storage.local.set({ [PONTE_COPPIA]: c });
}

// L'indirizzo del ponte viene dalla build. Per le prove, e solo verso questo
// PC (http://localhost), storage.local lo può sostituire.
async function ponteIndirizzo() {
  const prova = String((await chrome.storage.local.get(PONTE_HOST_PROVA))[PONTE_HOST_PROVA] || "");
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(prova)) return prova;
  return typeof PONTE_HOST_FISSO === "string" ? PONTE_HOST_FISSO : "";
}
// Il QR si rivede solo nei primi due minuti, e solo finché nessun telefono è
// entrato: dopo, «Associa» fa una chiave nuova.
const ponteQr = () => (pt.host && pt.coppia && !pt.coppia.usata && pt.qrRaw && ponteOra() - pt.coppia.creata < PONTE_QR_MAX
  ? `${pt.host}/ponte/#${PonteCripto.frammento(pt.qrRaw, pt.coppia.creata + PONTE_QR_PRIMO)}` : "");
// La finestra del QR: il suo link vale per il primo scambio (e per «Usa questo telefono») fin qui
const ponteFinestra = () => !!pt.coppia && ponteOra() - pt.coppia.creata < PONTE_QR_PRIMO + 60e3;
// Il QR che non scade a metà del rinnovo, e solo per chi è già entrato: un telefono è entrato davvero con il QR (il
// PC ha accettato il suo saluto nella finestra e aperto la sua sessione: `usata`, `dev`), la chiave è ancora quella
// del QR (`suQr`) e il rinnovo non è fatto (`rinnovaOk`). Allora la chiave del QR resta valida oltre la finestra — per
// la stanza (ponteUrlPresa) e per «rinnova» (ponteRinnova) —, al più PONTE_QR_LUNGO dal QR. Un saluto con un altro
// `dev` resta «altro telefono» (ponteSaluto); se nessuno è entrato nella finestra, il QR scade come sempre; rinnovata
// la chiave (`suQr` e `rinnovaOk` via), niente di questo vale più.
const ponteQrLungo = () => {
  const c = pt.coppia;
  return !!c && !!c.usata && !!c.dev && !!c.suQr && !!c.rinnovaOk && ponteOra() - (c.creata || 0) < PONTE_QR_LUNGO;
};

// ------------------------------------------------------------- la cassa
// La coppia su disco (niente di segreto) e le sue chiavi nella cassa (cassa.js). Una coppia della 3.86
// (con `k` in storage.local) si sposta qui la prima volta: la chiave nella cassa, e via da storage.local.
const ponteNuovoId = () => PonteCripto.b64u(PonteCripto.casuale(9));
async function ponteMigra(c) {
  if (!c || typeof c.k !== "string") return c;
  let raw = null;
  try { raw = PonteCripto.daB64u(c.k); } catch { /* sotto */ }
  // (una chiave rovinata su disco: letta, e non è una chiave — la coppia se ne va)
  if (!raw || raw.length !== 32) throw Object.assign(new Error("chiave rovinata"), { manca: true });
  const { k, ...resto } = c;
  const id = ponteNuovoId(), K = await PonteCripto.chiaveDa(raw), stanza = (await PonteCripto.chiaviCoppia(raw)).stanza;
  const quiQr = !c.usata && ponteOra() - (c.creata || 0) < PONTE_QR_PRIMO + 60e3;
  await cassaScrivi(PONTE_CASSA, { id, k: K, ...(quiQr ? { qr: K, ...(ponteOra() - (c.creata || 0) < PONTE_QR_MAX ? { qrRaw: raw } : {}) } : {}) });
  // (P2-5) `k` esce da storage.local solo quando la cassa, riletta, ce l'ha davvero
  const y = await cassaLeggi(PONTE_CASSA);
  if (!y || y.id !== id || !y.k) throw new Error("cassa: la chiave non si rilegge");
  // (la chiave è quella del QR solo se il QR della 3.86 è ancora nella sua finestra: un `suQr` rimasto da prima non
  // vale — farebbe dare alla stanza la chiave del telefono con la scadenza del QR, e poi non più)
  const nuova = { ...resto, id, gen: 0, stanza, migrata: true, rinnovaOk: true, suQr: quiQr };
  await chrome.storage.local.set({ [PONTE_COPPIA]: nuova });
  return nuova;
}
// Quello che si ricava da una chiave: i saluti, il codice, le chiavi d'entrata
const ponteDa = async (k) => ({ k, chiavi: await PonteCripto.chiaviCoppia(k), entra: await PonteCripto.chiaviEntra(k) });
async function ponteCassaScrivi(x) {
  await cassaScrivi(PONTE_CASSA, x);
  pt.cassaDi = "";   // (si rilegge al prossimo avvio)
}
// (P3) Chi legge la cassa per riscriverla (il rinnovo, la chiave che torna quella del QR, la pulizia dell'avvio, la
// «vecchia» confermata): uno alla volta, e ognuno rilegge dentro la fila — mai una scrittura su una lettura vecchia.
// (Dentro, mai un'altra chiamata in fila: si aspetterebbe da sola.)
let ponteFilaCassa = Promise.resolve();
const ponteInCassa = (fn) => { const p = ponteFilaCassa.then(fn, fn); ponteFilaCassa = p.catch(() => {}); return p; };

// ---------------------------------------------------------------- la presa
// Una alla volta: le schede che svegliano, un QR nuovo e un nuovo tentativo
// possono chiederlo insieme, e una chiave vecchia non deve arrivare per ultima.
// `serve`: è cambiato qualcosa (una pagina, una scheda, un QR, un gesto) — il PC
// sta sul ponte se serve. Senza (il service worker che riparte) si rilegge la
// chiave e basta: la presa, se c'è, è nel documento fuori schermo, e resta com'è.
let ponteFilaAvvio = Promise.resolve();
// (`subito`: come per ponteAssicura — "ora", una pagina del gestionale che si carica)
const ponteAvvia = (serve = true, subito = false) => (ponteFilaAvvio = ponteFilaAvvio.then(() => ponteAvviaOra(serve, subito), () => ponteAvviaOra(serve, subito)));
async function ponteAvviaOra(serve = true, subito = false) {
  pt.host = await ponteIndirizzo();
  // (nella fila della cassa: un rinnovo a metà non si mescola con quello che si rilegge qui)
  const c = await ponteInCassa(ponteLeggiCoppia);
  if (!c) Object.assign(pt, { coppia: null, k: null, chiavi: null, codice: "", chiaviDi: "", entra: null, cassaDi: "", qr: null, qrRaw: null, prossima: null, vecchia: null, scartata: null });
  else pt.coppia = c;
  if (!pt.host || !pt.coppia) await pt.presa.ferma();
  // (nel ripiego la presa sta qui, ed è morta col service worker di prima: si riapre, se serve)
  else if (serve || fuoriRipiego()) await ponteAssicura(serve && subito);
  await ponteScriviStato();
}
// La coppia da disco e le sue chiavi dalla cassa, in `pt` (se sono cambiate). Ritorna la coppia, o null.
// (P2-5) Si cancella solo se la cassa, letta davvero, dice che la chiave non c'è (o non è di questa coppia):
// un disco o un IndexedDB che non risponde lascia tutto com'è — in memoria com'era — e si riprova fra poco.
let ponteRiprovaCassa = 0;
function ponteNonRisponde() {
  if (!ponteRiprovaCassa) ponteRiprovaCassa = setTimeout(() => { ponteRiprovaCassa = 0; ponteAvvia(false).catch(() => {}); }, 5e3);
  return pt.coppia && pt.k ? pt.coppia : null;
}
async function ponteLeggiCoppia() {
  let c;
  try { c = (await chrome.storage.local.get(PONTE_COPPIA))[PONTE_COPPIA] || null; } catch { return ponteNonRisponde(); }
  if (!c) return null;
  let x;
  try { c = await ponteMigra(c); x = await cassaLeggi(PONTE_CASSA); }
  catch (e) {
    if (!(e && e.manca)) return ponteNonRisponde();
    await chrome.storage.local.remove(PONTE_COPPIA).catch(() => {});
    return null;
  }
  // (una chiave rovinata — né una CryptoKey né 32 byte — non tiene fermo il ponte per sempre: serve un QR nuovo)
  const chiaveOk = (k) => !!k && (typeof k.algorithm === "object" || (typeof k.length === "number" && k.length === 32));
  if (!x || x.id !== c.id || !chiaveOk(x.k) || !/^[0-9a-f]{32}$/.test(c.stanza || "")) {
    // (letta, e la chiave non c'è: la coppia non può più servire — serve un QR nuovo)
    await chrome.storage.local.remove(PONTE_COPPIA).catch(() => {});
    if (x && x.id !== c.id) return null;   // (la cassa è di un'altra coppia: resta sua)
    await cassaTogli(PONTE_CASSA).catch(() => {});
    return null;
  }
  try {
    // la finestra del QR è finita: la sua chiave non vale più (e i suoi byte nemmeno per disegnarlo)
    const fuori = ponteOra() - (c.creata || 0) >= PONTE_QR_PRIMO + 60e3;
    // (la chiave d'entrata di prima, `vecchia`, resta finché la stanza non dice di tenere quella nuova:
    // ponteRegistrata — mai a un'ora, che il PC spento per un giorno la perderebbe e resterebbe fuori)
    if (x && (((x.qr || x.scartata) && fuori) || (x.qrRaw && (c.usata || ponteOra() - c.creata >= PONTE_QR_MAX)))) {
      const { qr, qrRaw, vecchia, scartata, ...resto } = x;
      const tieni = { ...resto };
      if (qr && !fuori) tieni.qr = qr;
      if (scartata && !fuori) tieni.scartata = scartata;
      if (qrRaw && !c.usata && ponteOra() - c.creata < PONTE_QR_MAX) tieni.qrRaw = qrRaw;
      if (vecchia) tieni.vecchia = vecchia;
      await ponteCassaScrivi(tieni);
      Object.assign(x, { qr: tieni.qr, qrRaw: tieni.qrRaw, vecchia: tieni.vecchia, scartata: tieni.scartata });
    }
    const firma = `${c.id}.${c.gen || 0}.${!!x.qr}.${!!x.qrRaw}.${!!x.prossima}.${!!x.vecchia}.${!!x.scartata}`;
    if (pt.cassaDi !== firma) {
      const ora = await ponteDa(x.k);
      pt.k = ora.k; pt.chiavi = ora.chiavi; pt.entra = ora.entra;
      pt.codice = await PonteCripto.codice(x.k);
      pt.qr = x.qr && x.qr !== x.k ? await ponteDa(x.qr) : null;
      pt.qrRaw = x.qrRaw || null;
      pt.prossima = x.prossima ? await ponteDa(x.prossima) : null;
      pt.scartata = x.scartata ? await ponteDa(x.scartata) : null;
      pt.vecchia = x.vecchia || null;
      pt.chiaviDi = `${c.id}.${c.gen || 0}`;
      pt.cassaDi = firma;
    }
  } catch {   // (la cassa che non si scrive, una derivazione che non riesce: niente si cancella — si riprova)
    return ponteNonRisponde();
  }
  return c;
}
// (registro-sw.js, l'annuncio) La stanza che nasce dalla chiave di adesso, per la coppia `id`. Dopo il rinnovo è
// l'unica che il telefono conosce — quella del QR (`coppia.stanza`) la dimentica quando trova il PC in questa —
// quindi l'impronta dell'annuncio è la sua: con quella del QR il telefono non riconosceva il suo PC, e lo mostrava
// una seconda volta fra gli «altri», «associato a un altro telefono». «» se le chiavi in memoria non sono di quella
// coppia, o il ponte non si è caricato in dieci secondi (l'annuncio allora usa quella del QR, come prima).
async function ponteStanzaDellaChiave(id) {
  let t = 0;
  await Promise.race([ponteCaricato, new Promise((ok) => { t = setTimeout(ok, 10e3); })]);
  clearTimeout(t);
  const mie = !!id && !!pt.coppia && pt.coppia.id === id && String(pt.chiaviDi || "").startsWith(id + ".");
  return mie && pt.chiavi && /^[0-9a-f]{32}$/.test(pt.chiavi.stanza || "") ? pt.chiavi.stanza : "";
}

// ------------------------------------------------------------ quando serve
// Il PC sta sul ponte solo quando può servire: una scheda del gestionale
// aperta e non sulla pagina d'accesso, un QR sullo schermo (o la pagina del
// ponte aperta), un comando del telefono che lavora. Due minuti dopo che niente
// di questo è vero la presa si chiude (la chiude il documento fuori schermo,
// anche se il service worker dorme) e l'associazione resta: per il telefono il
// PC «non c'è», ed è vero — senza il gestionale non può fare niente. Lo si
// guarda quando qualcosa cambia (psaCambio, ponteSveglia, ponteLogin, un QR, un
// comando), mai perché il service worker si sveglia e mai a una sveglia.
const ponteUso = { pagina: 0 };
// le schede ferme sulla pagina d'accesso (lo dicono loro: ponteSveglia, ponteLogin)
const ponteAcc = { letto: null, schede: new Set() };
function ponteSchedeAccesso() {
  if (!ponteAcc.letto) {
    ponteAcc.letto = chrome.storage.session.get(PONTE_ACCESSO)
      .then((o) => { for (const id of Array.isArray(o[PONTE_ACCESSO]) ? o[PONTE_ACCESSO] : []) ponteAcc.schede.add(id); }).catch(() => {});
  }
  return ponteAcc.letto.then(() => ponteAcc.schede);
}
async function ponteSegnaAccesso(id, si) {
  if (!Number.isInteger(id)) return;
  const s = await ponteSchedeAccesso();
  if (si === s.has(id)) return;
  if (si) s.add(id); else s.delete(id);
  await chrome.storage.session.set({ [PONTE_ACCESSO]: [...s].slice(-50) }).catch(() => {});
}
// Una scheda del gestionale aperta (non scartata da Chrome per la memoria) e
// non sulla pagina d'accesso — quella che lo dice (ponteLogin), o che ce l'ha
// nell'indirizzo. (Anche per la stazione di stampa: stazione-sw.js)
const ponteAccessoUrl = (u) => { try { return /login/i.test(new URL(u).pathname); } catch { return false; } };
async function psaGestionale() {
  const accesso = await ponteSchedeAccesso();
  const schede = await chrome.tabs.query({}).catch(() => []);
  return schede.some((t) => sulGestionale(t.url) && !t.discarded && !accesso.has(t.id) && !ponteAccessoUrl(t.url));
}
// Fino a quando il PC serve sul ponte di sicuro: Infinity (il gestionale aperto), l'ora in cui
// finisce un QR, la pagina del ponte, un comando; 0 niente (Presa.servi, fuori-sw.js).
async function ponteServeFino() {
  if (await psaGestionale()) return Infinity;
  const ora = ponteOra();
  let fine = pt.lavori > 0 ? ora + PONTE_LAVORO_MAX : 0;
  if (pt.coppia && !pt.coppia.usata) fine = Math.max(fine, pt.coppia.creata + PONTE_QR_PRIMO + 60e3);   // (il QR, e il suo link)
  if (ponteUso.pagina) fine = Math.max(fine, ponteUso.pagina + 60e3);   // (la pagina chiede lo stato ogni 15 secondi)
  return fine;
}
// Sul ponte se serve, via se no (due minuti dopo). `subito`: un gesto (un QR nuovo) non aspetta il prossimo tentativo.
// (Una alla volta: una decisione vecchia — la scheda ancora aperta — non arriva dopo una nuova.)
let ponteFilaServe = Promise.resolve();
function ponteAssicura(subito = false) {
  const p = ponteFilaServe.then(async () => {
    if (!pt.host || !pt.coppia || !pt.chiavi) return pt.presa.ferma();
    await pt.presa.servi(ponteUrlPresa(), await ponteServeFino(), subito);
  });
  ponteFilaServe = p.catch(() => {});
  return p;
}
// Qualcosa è cambiato nelle schede (una chiusa, un indirizzo nuovo, una scartata):
// il PC serve ancora sul ponte? E la stazione di stampa (stazione-sw.js)?
function psaCambio() {
  ponteCaricato.then(() => (pt.coppia ? ponteAssicura() : null)).catch(() => {});
  if (typeof staCambio === "function") staCambio();
}
chrome.tabs.onRemoved.addListener((id) => { ponteSegnaAccesso(id, false).catch(() => {}); psaCambio(); });
chrome.tabs.onUpdated.addListener((id, info) => {
  if (info.url === undefined && info.discarded === undefined) return;
  if (info.url !== undefined && !sulGestionale(info.url)) ponteSegnaAccesso(id, false).catch(() => {});
  psaCambio();
});
// L'indirizzo della presa, con le chiavi d'entrata nel frammento: alla rete va senza (presa.js). `c` la
// chiave d'entrata del PC (la stanza la tiene la prima volta, e la cambia se le si prova quella di prima: `p`),
// `a` quelle del telefono — quando si sa che il telefono sa provare (una coppia nuova, o un telefono che l'ha detto),
// la chiave di adesso e, nella finestra del QR, quella del QR (per «Usa questo telefono»).
// (P2-1) La stanza: nella finestra del QR quella del QR (`coppia.stanza`: lì si cambia telefono, lì sta chi ha
// solo il QR); fuori, quella della chiave di adesso (PonteCripto.chiaviCoppia(K).stanza). Finché la chiave è
// quella del QR (o, per una coppia migrata, quella della 3.86) sono la stessa; rinnovata, la coppia passa a una
// stanza che nasce da K' — nessuno l'ha mai vista in un indirizzo — e il PC ci registra subito la sua chiave
// d'entrata, quando ci entra per primo. Il numero della stanza di prima, visto negli indirizzi, non porta più a niente.
const ponteStanza = () => (ponteFinestra() || !pt.chiavi || !pt.chiavi.stanza ? pt.coppia.stanza : pt.chiavi.stanza);
function ponteUrlPresa() {
  const u = new URL(pt.host);
  const base = `${u.protocol === "https:" ? "wss:" : "ws:"}//${u.host}/ponte/ws?r=${ponteStanza()}&ruolo=pc`;
  if (!pt.entra) return base;
  const prove = [pt.qr && pt.qr.entra.pc, pt.vecchia && pt.vecchia.entra].filter((x) => x && x !== pt.entra.pc);
  // (P2-8) le chiavi del telefono che vengono dal QR (o dal telefono sostituito nella sua finestra) valgono, per
  // la stanza, fino alla fine della finestra: la scadenza la tiene lei (`chiave~ms`), non un timer di qui. Finita
  // la finestra, una chiave che è ancora quella del QR (il telefono non l'ha rinnovata) non si dà più.
  // (il QR che non scade a metà del rinnovo: ponteQrLungo — per il telefono entrato, fino al rinnovo o al più 24 ore dal
  // QR; e la chiave rinnovata che aspetta il primo saluto, `prossima`: il telefono che l'ha salvata entra con lei. Nella
  // finestra, l'una e l'altra solo passato il tempo del saluto del telefono (ponteRientra): prima l'indirizzo resta quello
  // di sempre — una pagina che chiede lo stato non fa rifare la presa mentre il telefono sta rinnovando)
  const fino = pt.coppia ? pt.coppia.creata + PONTE_QR_PRIMO + 60e3 : 0, finestra = ponteFinestra();
  const suQr = !!(pt.coppia && pt.coppia.suQr), lungo = ponteQrLungo() && (!finestra || !!pt.coppia.qrLungo);
  const prossima = pt.prossima && pt.prossima.entra.tel !== pt.entra.tel && !(ponteOra() - (pt.prossimaDa || 0) < PONTE_RIENTRA_MS);
  const tutte = [suQr ? (lungo ? `${pt.entra.tel}~${pt.coppia.creata + PONTE_QR_LUNGO}` : finestra ? `${pt.entra.tel}~${fino}` : "") : pt.entra.tel,
    prossima ? pt.prossima.entra.tel : "",
    finestra && pt.qr ? `${pt.qr.entra.tel}~${fino}` : "", finestra && pt.scartata ? `${pt.scartata.entra.tel}~${fino}` : ""].filter(Boolean);
  // `a`: quando si sa che il telefono sa provare; se no `q`, che la presa dà alla stanza solo dopo il taglio (P1)
  const tel = pt.coppia && pt.coppia.telProva ? tutte : [];
  const q = !tel.length && tutte.length ? "&q=" + tutte.join(",") : "";
  return `${base}#c=${pt.entra.pc}${prove.length ? "&p=" + [...new Set(prove)].join(",") : ""}${tel.length ? "&a=" + tel.join(",") : ""}${q}`;
}
// La presa: nel documento fuori schermo (fuori-sw.js), che la tiene, la batte, la riprova e la
// chiude alla sua ora. Quello che arriva sveglia il service worker, e passa di qui.
let ponteTenuta = false;
pt.presa = new Presa("pc", {
  dati: (b) => { pt.fila = pt.fila.then(() => ponteCaricato).then(() => ponteRicevi(b)).catch(() => {}); },
  pari: () => { pontePari(); },
  stato: () => {
    // (chiusa alla sua ora: niente serviva più da due minuti)
    if (ponteTenuta && !pt.presa.tenuta && pt.host && pt.coppia) ponteNota("Niente gestionale aperto da 2 minuti: il PC lascia il ponte (l'iPhone resta associato)");
    ponteTenuta = pt.presa.tenuta;
    // 4403: il ripetitore non vuole questo PC — fermo, «Scollegato», finché non si associa di nuovo
    if (pt.presa.fermo === 4403 && !pt.scollegato) {
      pt.scollegato = ponteOra();
      ponteNota("Scollegato: il ponte ha rifiutato questo PC. Associa di nuovo l'iPhone (Nuovo QR), o chiedi all'IT");
    } else if (pt.presa.fermo !== 4403) pt.scollegato = 0;
    if (pt.presa.registrata && pt.vecchia) ponteRegistrata().catch(() => {});
    ponteScriviStato();
  },
});
const ponteManda = (frame) => pt.presa.manda(frame);
// Le scadenze, finché il service worker è sveglio (quando dorme ci pensa il primo messaggio).
setInterval(() => { ponteControlla().catch(() => {}); }, PONTE_BATTITO);

// Scadenze: la sessione dopo 3 minuti senza comandi, l'associazione alla sua
// ora, un saluto rimasto a metà, una scheda dei valori che non ha finito.
// (Con un nome: i test la chiamano con l'orologio avanti.)
async function ponteControlla() {
  const ora = ponteOra();
  for (const [id, v] of Object.entries(await ponteValoriTutti())) {
    if (ora - v.ts > PONTE_VALORI_MAX + 5e3) await ponteValoriFine(Number(id), { ok: false, testo: "i valori non sono arrivati in tempo" });
  }
  for (const [id, v] of Object.entries(await ponteCartelleTutte())) {
    if (ora - v.ts > PONTE_CARTELLA_MAX + 5e3) await ponteCartellaFine(Number(id), { ok: false, incerto: true, testo: "la scheda non ha finito in tempo" });
  }
  for (const [id, v] of Object.entries(await ponteTerapieTutte())) {
    // (tenuta, senza lavoro: dopo 2 minuti si chiude — anche se il service worker è ripartito e non lo sa più)
    if (v.fermo ? ora - v.ts > PONTE_TERAPIA_FERMA : ora - v.ts > PONTE_TERAPIA_MAX + 5e3) await ponteTerapiaFine(Number(id), { ok: false, incerto: !v.fermo, testo: "la scheda non ha finito in tempo" });
  }
  for (const [id, v] of Object.entries(await ponteAccetteTutte())) {
    if (ora - v.ts > PONTE_ACCETTA_MAX + 5e3) await ponteAccettaFine(Number(id), { ok: false, incerto: true, testo: "la scheda non ha finito in tempo" });
  }
  for (const [id, v] of Object.entries(await ponteListeTutte())) {
    if (ora - v.ts > PONTE_LISTA_MAX + 5e3) await ponteListaFine(Number(id), { ok: false, testo: "la lista non è arrivata in tempo" });
  }
  if (pt.sessione && ora - pt.sessione.ultimo >= PONTE_INATTIVO) await ponteFine("inattivo");
  if (pt.attesa && ora - pt.attesa.ts > PONTE_SALUTO_MAX) { pt.attesa = null; ponteSessioneSalva().catch(() => {}); }
  // Nel ripiego (la presa nel service worker, come fino alla 3.86): il PC serve ancora? Se no, via
  // dal ponte (l'associazione resta); se sì e la presa non c'è, la si riapre. Col documento fuori
  // schermo no: la presa la chiude lui alla sua ora, e la riapre solo un cambiamento (psaCambio).
  if (fuoriRipiego() && pt.host && pt.coppia) await ponteAssicura();
  // finita la finestra del QR: la sua chiave non vale più (anche come chiave d'entrata per la stanza)
  else if (pt.coppia && (pt.qr || pt.qrRaw) && !ponteFinestra()) await ponteAvvia();
  // (le chiavi d'entrata nuove del rinnovo a metà, se il rientro in programma si è perso col service worker)
  else if (!ponteTRientra && ponteRientraServe()) await ponteRientra();
}

// ------------------------------------------------------- i messaggi in arrivo
// Quello che non si apre con le nostre chiavi si ignora e basta: senza le
// chiavi nessuno può far chiudere una sessione, né far scartare un messaggio buono.
// (chi c'è dall'altra parte lo dice la presa: pt.presa.pari)
async function ponteRicevi(dati) {
  if (typeof dati === "string" || !pt.chiavi) return;
  const b = new Uint8Array(dati);
  const h = PonteCripto.leggiTestata(b);
  if (h && h.tipo === PonteCripto.TIPO.SALUTO_TEL) return ponteSaluto(b);
  if (h && h.tipo === PonteCripto.TIPO.DATI_TEL) return ponteDati(b);
}
// Il telefono apre una sessione: il suo numero casuale, il nostro, le chiavi
// nuove. La sessione di prima (se c'è) resta finché la nuova non parla: un
// saluto ripetuto da qualcun altro non chiude niente.
// Il saluto si apre con la chiave di adesso; o con quella rinnovata (il telefono l'ha: da qui è lei, e
// quella di prima se ne va); o — solo nella finestra del QR — con quella del QR (un telefono che l'ha
// soltanto: «Usa questo telefono», o lo stesso telefono che ha perso la chiave nuova).
async function ponteSaluto(b) {
  let m, nTel, quale = "", chiavi = null, cambiato = false;
  for (const [nome, x] of [["ora", pt], ["prossima", pt.prossima], ["qr", ponteFinestra() ? pt.qr : null], ["scartata", ponteFinestra() ? pt.scartata : null]]) {
    if (!x || !x.chiavi) continue;
    try { m = (await PonteCripto.apri(x.chiavi.salutoTel, b, PonteCripto.TIPO.SALUTO_TEL)).dati; quale = nome; chiavi = x.chiavi; break; } catch { /* un'altra */ }
  }
  if (!quale) return;
  try { nTel = PonteCripto.daB64u(m.n); } catch { return; }
  if (m.v !== 1 || nTel.length !== 16 || typeof m.dev !== "string" || !/^[\w-]{16,32}$/.test(m.dev)) return;
  // il link del QR vale per il primo scambio solo pochi minuti: poi non entra più nessuno
  if (!pt.coppia.dev && !ponteFinestra()) return;
  // (la chiave rinnovata ce l'ha solo il telefono dell'associazione)
  if (quale === "prossima" && m.dev !== pt.coppia.dev) return;
  // L'associazione è del primo telefono che è entrato: un altro, anche con lo
  // stesso QR, si sente dire di no (e il registro lo dice, una volta al minuto)
  // — a meno che chieda «Usa questo telefono» finché il QR è sullo schermo: allora è lui.
  if (pt.coppia.dev && m.dev !== pt.coppia.dev) {
    const no = m.cambio && !m.sonda ? await ponteCambio(m, quale) : { no: "altro telefono" };
    if (no) {
      if (no.no === "altro telefono" && ponteOra() - pt.rifiuto > 60e3) {
        pt.rifiuto = ponteOra();
        ponteNota(m.cambio ? "Un altro telefono ha chiesto «Usa questo telefono» quando il QR non valeva più: rifiutato (serve un QR nuovo)" : "Un altro telefono ha provato a entrare con il QR: rifiutato");
        await ponteScriviStato();
      }
      ponteManda(await PonteCripto.sigilla(chiavi.salutoPc, PonteCripto.TIPO.SALUTO_PC, 0, { v: 1, eco: m.n, ...no }));
      return;
    }
    chiavi = pt.chiavi; cambiato = true;   // (cambiato: la chiave di adesso è quella di questo telefono — già sistemata da ponteCambio)
  }
  if (m.sonda === true) return ponteSonda(m, chiavi);   // ⋯ → Dispositivi sul telefono: chi è questo PC, e nessuna sessione
  let riapri = false;
  // il telefono sa dare la prova dell'entrata (3.87): da adesso la stanza ha anche la sua chiave
  if (m.entra === 1 && !pt.coppia.telProva) { await ponteScriviCoppia({ ...pt.coppia, telProva: true }); riapri = true; }
  if (quale === "prossima") { await ponteRinnovata(); riapri = true; }
  if (cambiato) riapri = true;   // (la chiave di adesso è cambiata: anche quelle d'entrata della stanza)
  else if (!cambiato && ((quale === "qr" && pt.qr) || (quale === "scartata" && pt.scartata))) { await ponteTornaA(quale, "stesso"); riapri = true; }
  const nPc = PonteCripto.casuale(16);
  pt.attesa = { canale: PonteCripto.canalePc(await PonteCripto.chiaviSessione(pt.k, nTel, nPc)), ts: ponteOra(), dev: m.dev, nTel: m.n, nPc: PonteCripto.b64u(nPc) };
  await ponteSessioneSalva();   // (prima di rispondere: se il service worker si ferma qui, il primo messaggio la trova lo stesso)
  // (con l'ora del PC: il telefono ne tiene lo scarto, e un ordine porta l'ora del tocco sull'orologio del PC)
  await ponteManda(await PonteCripto.sigilla(pt.chiavi.salutoPc, PonteCripto.TIPO.SALUTO_PC, 0,
    { v: 1, n: PonteCripto.b64u(nPc), eco: m.n, ora: ponteOra() }));
  // le chiavi d'entrata sono cambiate: la presa si rifà (dopo la risposta), e la stanza tiene le nuove
  if (riapri) await ponteAvvia();
}
// La stanza ha detto di tenere la chiave d'entrata di adesso (presa.js: `registrata`, per l'indirizzo con
// quella): quella di prima non serve più.
const ponteRegistrata = () => ponteInCassa(ponteRegistrataOra);
async function ponteRegistrataOra() {
  const v = pt.vecchia;
  if (!v || !pt.entra || !String(pt.presa.url || "").includes(`#c=${pt.entra.pc}`)) return;
  const x = await cassaLeggi(PONTE_CASSA);
  if (!x || !pt.coppia || x.id !== pt.coppia.id || !x.vecchia || x.vecchia.entra !== v.entra) return;
  const { vecchia, ...resto } = x;
  await ponteCassaScrivi(resto);
  if (pt.vecchia === v) pt.vecchia = null;
}
// La chiave rinnovata ha salutato: da adesso è lei. Quella di prima resta solo per la finestra del QR
// (se c'è ancora: «Usa questo telefono») e, come chiave d'entrata, per provare alla stanza che è il PC.
const ponteRinnovata = () => ponteInCassa(ponteRinnovataOra);
async function ponteRinnovataOra() {
  const x = await cassaLeggi(PONTE_CASSA);
  if (!x || !x.prossima || x.id !== pt.coppia.id) return;
  const vecchia = { entra: pt.entra.pc, fino: ponteOra() + PONTE_VECCHIA_MAX };
  const { prossima, ...resto } = x;
  const qr = ponteFinestra() ? x.qr || x.k : null;
  await ponteCassaScrivi({ ...resto, k: prossima, vecchia, ...(qr ? { qr } : {}) });
  const gen = (pt.coppia.gen || 0) + 1, ora = ponteOra();
  await ponteScriviCoppia({ ...pt.coppia, gen, rinnovata: ora, telProva: true, suQr: false, rinnovaOk: false });
  const prima = { k: pt.k, chiavi: pt.chiavi, entra: pt.entra };
  pt.k = pt.prossima.k; pt.chiavi = pt.prossima.chiavi; pt.entra = pt.prossima.entra;
  pt.codice = await PonteCripto.codice(pt.k);
  if (qr && !pt.qr) pt.qr = prima;
  pt.prossima = null; pt.vecchia = vecchia; pt.chiaviDi = `${pt.coppia.id}.${gen}`;
  ponteNota(qr || pt.coppia.migrata ? `Associazione finita alle ${hhmmPonte(ora)}: il QR non apre più niente`
    : `Associazione finita in ritardo alle ${hhmmPonte(ora)}: il QR non apre più niente`);
  await ponteScriviStato();
}
// Nella finestra del QR, un saluto con la chiave del QR (il telefono ha solo lei: «Usa questo telefono» dall'app
// della Home), o con quella del telefono che un altro aveva sostituito (si riprende il posto): la chiave torna
// quella. Quella di adesso, se è una chiave rinnovata (non quella del QR), resta «scartata» fino alla fine della
// finestra: il suo telefono si sente dire «un altro telefono», e può riprendersi il posto.
const ponteTornaA = (quale, perche) => ponteInCassa(() => ponteTornaAOra(quale, perche));
async function ponteTornaAOra(quale, perche) {
  const x = await cassaLeggi(PONTE_CASSA);
  const nuova = x && (quale === "qr" ? x.qr : x.scartata);
  const da = quale === "qr" ? pt.qr : pt.scartata;
  if (!x || !nuova || !da || x.id !== pt.coppia.id) return;
  const { prossima, scartata, ...resto } = x;
  const scarto = x.k !== x.qr && x.k !== nuova ? x.k : null;
  const vecchia = { entra: pt.entra.pc, fino: ponteOra() + PONTE_VECCHIA_MAX };
  await ponteCassaScrivi({ ...resto, k: nuova, vecchia, ...(scarto ? { scartata: scarto } : {}) });
  const gen = (pt.coppia.gen || 0) + 1;
  await ponteScriviCoppia({ ...pt.coppia, gen, suQr: quale === "qr" });
  const prima = { k: pt.k, chiavi: pt.chiavi, entra: pt.entra };
  pt.vecchia = vecchia;
  pt.k = da.k; pt.chiavi = da.chiavi; pt.entra = da.entra;
  pt.codice = await PonteCripto.codice(pt.k);
  // (il QR resta per la sua finestra, se non è lui la chiave di adesso)
  pt.qr = quale === "qr" ? null : pt.qr || (x.qr && x.qr !== nuova ? prima : null);
  pt.scartata = scarto ? prima : null;
  pt.prossima = null; pt.chiaviDi = `${pt.coppia.id}.${gen}`;
  if (perche === "stesso") ponteNota("L'iPhone è rientrato con la chiave del QR: la chiave nuova si rifà");
}
// «Usa questo telefono» (due tocchi sul telefono che trova il PC già associato):
// la richiesta è un saluto con `cambio`, cifrato con la chiave del QR — senza, non
// si apre e non arriva qui: la protezione è la chiave, non un codice da ricordare.
// Il telefono di prima esce come con «Scollega l'iPhone» e un'associazione nuova — senza
// scadenza, come l'altra — e questo è il telefono dell'associazione; il registro
// del ponte e la pagina ⋯ → iPhone dicono «iPhone cambiato alle …».
// Ritorna null se il cambio è fatto, se no la risposta da dare.
// (3.87) Solo nella finestra del QR — finché il QR è sullo schermo, o appena dopo: «la Fotocamera, poi l'app
// della Home» —; dopo, un QR nuovo. Il PC lo dice in vista: la pagina iPhone, la spia del pannello, il Registro.
async function ponteCambio(m, quale) {
  if (!ponteFinestra()) return { no: "altro telefono" };
  const ora = ponteOra();
  // un saluto già visto (rimandato dal ripetitore) non vale una seconda volta
  const cambi = (Array.isArray(pt.coppia.cambi) ? pt.coppia.cambi : []).slice(-7);
  if (cambi.includes(m.n)) return { no: "altro telefono" };
  cambi.push(m.n);
  await ponteFine("cambiato");
  // (col QR: la chiave torna quella del QR, la sola che questo telefono ha; la chiave nuova si rifà con lui)
  if (quale === "qr" || quale === "scartata") await ponteTornaA(quale, "cambio");
  else if (pt.prossima) {
    await ponteInCassa(async () => {
      const x = await cassaLeggi(PONTE_CASSA);
      if (x && x.prossima) { const { prossima, ...resto } = x; await ponteCassaScrivi(resto); }
      pt.prossima = null;
    });
  }
  const { errori, blocco, ...c } = pt.coppia;   // (errori e blocco: i conti del codice di prima, via)
  await ponteScriviCoppia({ ...c, cambi, dev: m.dev, usata: true, nTel: m.n, cambiata: ora, rinnovaOk: true });   // (il telefono nuovo rinnova anche lui, nella finestra)
  ponteAvviso(`iPhone cambiato alle ${hhmmPonte(ora)}: un altro telefono ha preso il posto («Usa questo telefono»)`);
  await ponteScriviStato();
  // (come con «Scollega l'iPhone»: i pin passano a una chiave nuova, e il telefono nuovo riceve quella — in fila prima della
  // sua domanda della chiave: appunti-sw.js, appuntiRuota)
  if (typeof appuntiRuota === "function") appuntiRuota().catch(() => {});
  return null;
}
async function ponteDati(b) {
  if (pt.sessione) {
    let d;
    try { d = await pt.sessione.canale.decifra(b); }
    catch (e) {
      if (e.codice === "ripetuto") return;   // decifrato, e già visto: si ignora
    }
    if (d !== undefined) {
      // il numero d'ordine visto, annotato prima di fare: dopo un riavvio lo stesso messaggio non passa due volte —
      // e se non si annota (storage.session piena), il comando non si fa
      try { await ponteSessioneSalva(); } catch { return; }
      ponteComando(pt.sessione, d);
      return;
    }
  }
  if (pt.attesa) {
    try {
      const d = await pt.attesa.canale.decifra(b);
      // il primo messaggio della sessione nuova: adesso è lei
      const a = pt.attesa, nuova = !pt.sessione;
      pt.sessione = { canale: a.canale, dal: ponteOra(), ultimo: ponteOra(), n: 0, nTel: a.nTel, nPc: a.nPc };
      pt.attesa = null; pt.fine = null;
      const annotata = await ponteSessioneSalva().then(() => true, () => false);
      // il telefono dell'associazione è questo (il primo che entra), e il QR
      // non si rivede più; il numero del suo saluto lega un eventuale «riparti»
      const primo = !pt.coppia.usata;
      // (chi è entrato nel gestionale, se non lo si sapeva ancora: l'associazione è sua — ponteOperatoreVisto)
      const operatore = pt.coppia.operatore || (pt.coppia.pausa ? "" : await ponteOperatoreOra());
      await ponteScriviCoppia({ ...pt.coppia, dev: pt.coppia.dev || a.dev, usata: true, nTel: a.nTel, ...(operatore ? { operatore } : {}) });
      ponteNota(nuova ? "iPhone collegato" : "iPhone ricollegato: sessione nuova");
      await ponteScriviStato();
      if (primo) ponteAvvia(false).catch(() => {});   // (i byte del QR, via dalla cassa: il QR non si rivede più)
      // (entrato col QR: se il rinnovo non si chiude nel tempo del saluto, la stanza tiene la chiave del QR per lui)
      if (ponteQrLungo()) ponteRientraPoi();
      if (annotata) ponteComando(pt.sessione, d);   // (come sopra: non annotato, non si fa)
      return;
    } catch { /* né l'una né l'altra */ }
  }
  // Nessuna sessione qui (l'estensione si è riavviata, o è stata chiusa): il
  // telefono lo deve sapere, o aspetterebbe risposte che non arrivano.
  if (!pt.sessione && !pt.attesa) return ponteRiparti();
}
// «Riparti» porta il numero del saluto dell'ultima sessione: il telefono lo
// accetta solo per quella, e ripetuto più tardi non chiude niente.
async function ponteRiparti() {
  if (ponteOra() - pt.ripartito < 2000 || !pt.coppia.nTel) return;
  pt.ripartito = ponteOra();
  const perche = (pt.fine && pt.fine.perche) || "riavvio";
  ponteManda(await PonteCripto.sigilla(pt.chiavi.salutoPc, PonteCripto.TIPO.SALUTO_PC, 0,
    { v: 1, riparti: true, eco: pt.coppia.nTel, perche, testo: ponteFrase(perche) }));
}

async function ponteInvia(s, obj) {
  if (!s || pt.sessione !== s) return false;
  let f = await s.canale.cifra(obj);
  if (f.byteLength > PONTE_FRAME_MAX) {
    f = await s.canale.cifra(obj.re != null ? { re: obj.re, ok: false, errore: "Risposta troppo grande per il telefono: guardala sul PC" }
      : { evento: "avviso", testo: "Un aggiornamento era troppo grande per il telefono" });
  }
  ponteSessioneSalva().catch(() => {});   // (il numero d'ordine di quello che esce: dopo un riavvio si riparte più avanti)
  return ponteManda(f);
}
async function ponteFine(perche) {
  const s = pt.sessione;
  if (pt.attesa) { pt.attesa = null; if (!s) await ponteSessioneSalva().catch(() => {}); }
  if (!s) return;
  pt.sessione = null;
  await ponteSessioneSalva().catch(() => {});
  if (typeof ponteImmFerma === "function") await ponteImmFerma().catch(() => {});   // («Vedi»: la finestra del visualizzatore si chiude, l'immagine va)
  await chrome.storage.session.remove([PONTE_CARTELLA, PONTE_TERAPIA]).catch(() => {});   // le cartelle e le terapie lette per il telefono: via con la sessione
  await ponteTerapiaBasta().catch(() => {});   // (e la scheda della Terapia tenuta per il telefono)
  pt.fine = { perche, testo: ponteFrase(perche), ts: ponteOra() };
  ponteNota(`Sessione con l'iPhone chiusa — ${pt.fine.testo}`);
  try { ponteManda(await s.canale.cifra({ evento: "fine", perche, testo: pt.fine.testo })); } catch { /* la presa è giù: lo saprà dal «riparti» */ }
  await ponteScriviStato();
}
// Revoca: la chiave se ne va.
async function ponteVia(perche, nota) {
  await ponteFine(perche);
  if (typeof appuntiTimbra === "function") await appuntiTimbra().catch(() => {});   // (di chi sono i pin: finché lo si sa)
  // (Revoca: i pin «Da rivedere» passano a una chiave nuova — adesso, finché c'è la stanza per crearla lassù, al
  // più 8 secondi; oltre, o senza ripetitore, resta da fare: appunti-sw.js, appuntiRuotaEntro. L'associazione si
  // toglie comunque, qui sotto: mai aspettando il ripetitore)
  if (perche === "revocata" && typeof appuntiRuotaEntro === "function") await appuntiRuotaEntro().catch(() => {});
  // (3.99.4) «Dimentica» sul telefono: via anche la chiave dei pin e la copia in chiaro di questo PC — senza spostare
  // niente (i pin sono del telefono che dimentica), e solo se lui ha la stessa chiave: appunti-sw.js, appuntiDimenticaTel
  if (perche === "scollegata dall'iPhone" && typeof appuntiDimenticaTel === "function") await appuntiDimenticaTel(pt.coppia && pt.coppia.id).catch(() => {});
  await chrome.storage.local.remove(PONTE_COPPIA);
  await cassaTogli(PONTE_CASSA).catch(() => {});
  ponteNota(nota);
  await ponteAvvia();
}

// ------------------------------------------- la sessione, oltre il service worker
// Su Chrome 109 il service worker si ferma mezzo minuto dopo ogni risveglio; la
// presa no (sta nel documento fuori schermo), e il telefono continua a parlare
// sulla stessa sessione. Perché il service worker che riparte la ritrovi, in
// storage.session (la memoria del browser: muore con lui, mai su disco) ci sono
// i due numeri del saluto, i numeri d'ordine visti e mandati, quello che il
// telefono può chiedere in questa sessione (i referti offerti, le
// registrazioni elencate) e le scritture fatte (`rq`, con la risposta: rimandate,
// non si rifanno). Le chiavi no: si rifanno da K (storage.local, dove è sempre
// stata) e da quei due numeri. Il numero d'ordine visto si annota PRIMA di fare
// il comando; una scrittura si annota «sta andando» prima di cominciare: il
// service worker fermato a metà, rimandata, risponde «non si sa», non la rifà.
// Una scrittura che non riesce (storage.session piena: 1 MB su Chrome 109) lo dice a chi aspetta
// (rifiuta): chi annota prima di fare non fa. Uguale a quella di prima non si riscrive — il numero
// d'ordine di quello che esce si annota ogni PONTE_SEQ_SALTO / 2 (ripresa, si riparte PONTE_SEQ_SALTO avanti).
let ponteFilaSessione = Promise.resolve();
let ponteSessioneScritta = null;   // l'ultima scritta: { testo, seqOut } o { via: true }
function ponteSessioneSalva() {
  const p = ponteFilaSessione.then(async () => {
    const s = pt.sessione, a = pt.attesa;
    const ses = s && s.nTel && s.nPc && s.canale ? {
      nTel: s.nTel, nPc: s.nPc, dal: s.dal, ultimo: s.ultimo, n: s.n, seqIn: s.canale.seqIn, seqOut: s.canale.seqOut,
      pdf: s.pdf ? [...s.pdf].slice(-400) : null, zip: s.zip ? [...s.zip].slice(-200) : null, rq: s.rqSalvo || {},
      ...(Number.isFinite(s.scartoTel) ? { scartoTel: s.scartoTel } : {}),
      // (i gettoni degli studi offerti al telefono e il loro sale: mai un numero di studio, mai un'immagine)
      ...(s.immSale ? { imm: { sale: s.immSale, tok: s.immTok ? [...s.immTok].slice(-100) : [] } } : {}),
    } : null;
    const att = a && a.nTel && a.nPc ? { nTel: a.nTel, nPc: a.nPc, ts: a.ts, dev: a.dev } : null;
    const w = ponteSessioneScritta;
    if (!ses && !att) {
      if (w && w.via) return;
      await chrome.storage.session.remove(PONTE_SESSIONE);
      ponteSessioneScritta = { via: true };
      return;
    }
    const val = { k: pt.chiaviDi, sessione: ses, attesa: att };
    const testo = JSON.stringify({ ...val, sessione: ses && { ...ses, seqOut: 0 } });
    const seqOut = ses ? ses.seqOut : 0;
    if (w && w.testo === testo && seqOut >= w.seqOut && seqOut - w.seqOut < PONTE_SEQ_SALTO / 2) return;
    ponteSessioneScritta = null;   // (a metà: la prossima riscrive comunque)
    await chrome.storage.session.set({ [PONTE_SESSIONE]: val });
    ponteSessioneScritta = { testo, seqOut };
  });
  ponteFilaSessione = p.catch(() => {});
  return p;
}
// Il service worker è ripartito: la sessione di prima, se c'era ed è della stessa associazione.
async function ponteSessioneRiprendi() {
  const x = (await chrome.storage.session.get(PONTE_SESSIONE).catch(() => ({})))[PONTE_SESSIONE];
  if (!x) return false;
  ponteSessioneScritta = null;
  if (!pt.k || x.k !== pt.chiaviDi) { await chrome.storage.session.remove(PONTE_SESSIONE).catch(() => {}); return false; }
  const canale = async (nTel, nPc) => PonteCripto.canalePc(await PonteCripto.chiaviSessione(pt.k, PonteCripto.daB64u(nTel), PonteCripto.daB64u(nPc)));
  try {
    const s = x.sessione;
    if (s && Number.isSafeInteger(s.seqIn) && Number.isSafeInteger(s.seqOut)) {
      const c = await canale(s.nTel, s.nPc);
      c.seqIn = s.seqIn;
      c.seqOut = s.seqOut + PONTE_SEQ_SALTO;
      const rq = s.rq && typeof s.rq === "object" ? s.rq : {};
      pt.sessione = { canale: c, dal: s.dal, ultimo: s.ultimo, n: s.n || 0, nTel: s.nTel, nPc: s.nPc, rqSalvo: rq,
        ...(Number.isFinite(s.scartoTel) ? { scartoTel: s.scartoTel } : {}),
        ...(Array.isArray(s.pdf) ? { pdf: new Set(s.pdf) } : {}), ...(Array.isArray(s.zip) ? { zip: new Set(s.zip) } : {}),
        ...(s.imm && typeof s.imm.sale === "string" && Array.isArray(s.imm.tok) ? { immSale: s.imm.sale, immTok: new Set(s.imm.tok) } : {}) };
    }
    const a = x.attesa;
    if (a && ponteOra() - a.ts <= PONTE_SALUTO_MAX) pt.attesa = { canale: await canale(a.nTel, a.nPc), ts: a.ts, dev: a.dev, nTel: a.nTel, nPc: a.nPc };
  } catch {
    pt.sessione = null; pt.attesa = null;
    await chrome.storage.session.remove(PONTE_SESSIONE).catch(() => {});
    return false;
  }
  await ponteSessioneSalva().catch(() => {});   // (i numeri d'ordine più avanti: annotati subito — se no, al prossimo messaggio)
  return !!pt.sessione;
}
// Una scrittura del telefono (rq): «sta andando» (r = null), poi la sua risposta. Poche e fresche: il
// telefono rimanda una scrittura senza risposta al più per 10 minuti, e storage.session è piccola (1 MB su Chrome 109).
const PONTE_RQ_INCERTO = { ok: false, incerto: true, errore: "Il PC si è riavviato mentre lo faceva: non si sa se è fatto, guarda sul PC" };
// (3.98.5) La coda del telefono per le scritture nel gestionale e le stampe (decisione del medico): confermate col PC
// irraggiungibile, partono da sole solo se la sessione col loro PC torna entro 10 minuti dalla conferma; dopo,
// solo col tocco del medico («Invia ora»), al più fino a 12 ore. Il PC lo misura da sé (ponteCodaGate): la conferma
// (`coda.nato`) e l'invio (`coda.ora`) sono sull'orologio del telefono; lo scarto fra quell'orologio e il nostro lo
// misura il «ciao» di ogni sessione (`s.scartoTel`, salvato con la sessione). L'età = adesso − (nato − scarto): un
// orologio solo sbagliato si annulla; uno cambiato fra la conferma e il ritorno dà un'età nel futuro (rifiutata) o
// più vecchia (a mano); uno cambiato dentro la sessione (l'invio non torna con lo scarto del «ciao»): a mano.
const PONTE_CODA_AUTO = 10 * 60e3, PONTE_CODA_MAX = 12 * 3600e3, PONTE_CODA_SALTO = 2 * 60e3;
const PONTE_CODA_A_MANO = "Più di 10 minuti dalla conferma: parte solo col tuo «Invia ora»";
function ponteCodaGate(s, d) {
  const c = d.coda, ora = ponteOra();
  const no = (errore, x = {}) => ({ ok: false, errore, ...x });
  if (!c || typeof c !== "object" || !Number.isFinite(c.nato) || !Number.isFinite(c.ora)) return no("Invio dalla coda non valido: niente fatto");
  const adesso = Math.round(c.ora - ora), scarto = Number.isFinite(s && s.scartoTel) ? s.scartoTel : adesso;
  const aMano = c.manuale === true;
  // (l'orologio del telefono cambiato dentro questa sessione: i suoi minuti non valgono — solo col tocco)
  if (Math.abs(adesso - scarto) > PONTE_CODA_SALTO && !aMano) return no("L'orologio del telefono è cambiato: parte solo col tuo «Invia ora»", { codaFerma: true });
  const eta = ora - (c.nato - scarto);
  if (eta < -PONTE_CODA_SALTO) return no("L'ora della conferma è nel futuro per questo PC: parte solo col tuo «Invia ora»", aMano ? {} : { codaFerma: true });
  if (eta > PONTE_CODA_MAX) return no("Confermata più di 12 ore fa: non si manda più");
  if (eta > PONTE_CODA_AUTO && !aMano) return no(PONTE_CODA_A_MANO, { codaFerma: true });
  d.__coda = { eta: Math.max(0, Math.round(eta)), aMano };
  return null;
}
// le scritture nel gestionale e le stampe che il telefono mette in coda (app.js, G_NOMI): solo loro passano dalla porta
const PONTE_CODA_SCRITTE = new Set(["ordina", "terapiaAggiungi", "cartellaSalva", "accetta", "ristampa", "anagrafica", "etichetta", "stampa", "stampaReferto", "ordineQui"]);
// «non adesso»: niente fatto, e nessun dubbio — il telefono tiene la scrittura e la rimanda (dentro i suoi minuti)
const ponteNonAdesso = (x) => !!x && !x.ok && !x.incerto && !!(x.nonAdesso || x.pausa || x.occupato || x.sessione || x.senzaGestionale || x.riprova || x.codaFerma);
// le scritture col loro numero che durano oltre la sessione e oltre un riavvio (terapia e accettazione: i loro
// registri, ora in storage.local; il PDF a pezzi dal telefono: il suo `rid`, ponteStampa)
const PONTE_DUREVOLI = new Set(["ordina", "cartellaSalva", "ristampa", "anagrafica", "etichetta", "ordineQui", "stampaReferto"]);
const PONTE_SCRITTE = "ponte.scritte";   // storage.local: numero → { fase: corso|fatto, r: com'è finita, senza dati né nomi }
const ponteScritte = (() => {
  const reg = PsaArchivio.registro({ area: "local", chiave: PONTE_SCRITTE, n: 400, ms: 48 * 3600e3, ora: () => ponteOra() });
  return { leggi: reg.leggi, tutti: reg.tutti, scrivi: reg.scrivi, togli: (k) => reg.cambia((m) => (k in m ? (delete m[k], true) : false)) };
})();
const PONTE_SCRITTE_TIENI = { n: 400, ms: 48 * 3600e3 };
// (3.99.4) «Chiedi al PC» su una scrittura della coda finita in dubbio («Da controllare»): una DOMANDA, mai la scrittura.
// Il PC risponde dai suoi registri che durano (ponte.scritte; ponte.terapia.rq e ponte.accetta.rq; gli ordini nati),
// senza porta dei 10 minuti e senza toccare il gestionale. `esito`:
//   "fatto"   fatta (anche un ordine nato sul PC);
//   "no"      finita senza farla, col perché che il PC aveva detto (il numero è chiuso: rimandata, la stessa risposta);
//   "mai"     non arrivata o fermata prima di ogni clic (l'area sbagliata, la porta dei minuti): il numero è aperto, si
//             può mandare — col tocco del medico;
//   "dubbio"  il PC stesso non lo sa (si è fermato a metà, la conferma non vista);
//   "corso"   ci sta lavorando adesso;
//   "ignoto"  il PC non lo ricorda più (i registri tengono 60 voci / 14 ore — ponte.scritte 400 / 48 ore): «controlla
//             nel gestionale», MAI «non inviata».
// Il registro «copre» la conferma solo se l'avrebbe ancora: il nostro orologio (lo scarto del «ciao») dice quando è stata
// confermata; più giovane del registro e della sua voce più vecchia tenuta — allora un numero che non c'è non è mai
// arrivato. Senza scarto, o al limite: «ignoto».
function ponteRegistroCopre(m, tieni, nato) {
  if (!Number.isFinite(nato)) return false;
  const ora = ponteOra();
  if (ora - nato > tieni.ms - PONTE_CODA_SALTO || nato - ora > PONTE_CODA_SALTO) return false;
  const ts = Object.values(m).map((x) => Number(x && x.ts) || 0).sort((a, b) => b - a);
  return ts.length < tieni.n || nato - PONTE_CODA_SALTO > ts[tieni.n - 1];
}
async function ponteEsitoScrittura(s, d) {
  const di = PONTE_CODA_SCRITTE.has(d.di) ? d.di : "";
  // (il numero della scrittura è `numero`, non `rq`: un `rq` farebbe di questa domanda una scrittura con quel numero —
  // ponteComandoOra — e la risposta sarebbe quella della scrittura stessa)
  const rq = typeof d.numero === "string" && /^[\w-]{8,40}$/.test(d.numero) ? d.numero : "";
  const rid = typeof d.rid === "string" && /^[\w-]{8,24}$/.test(d.rid) ? d.rid : "";
  if (!di || (di === "stampa" ? !rid : !rq) || d.rq !== undefined) return { ok: false, errore: "Domanda non valida" };
  const nato = Number.isFinite(d.nato) && s && Number.isFinite(s.scartoTel) ? d.nato - s.scartoTel : NaN;
  const esito = (e, errore = "") => ({ ok: true, dati: { esito: e, ...(errore ? { errore: corto(errore, 200) } : {}) } });
  const finita = (r) => (r.ok ? esito("fatto") : r.incerto ? esito("dubbio", r.errore) : esito("no", r.errore || "il PC non l'ha fatta"));
  let r;
  if (di === "terapiaAggiungi" || di === "accetta") {
    const reg = di === "accetta" ? ponteAccettaRq : ponteTerapiaRq;
    if ((di === "accetta" ? pt.accettaRq : pt.terapiaRq).has(rq)) r = esito("corso");
    else {
      const m = await reg.tutti(), x = m[rq];
      r = x && x.esito && typeof x.esito === "object" ? finita(x.esito)
        : x && x.fase === "area" ? esito("mai", "il gestionale era su un'altra area: niente premuto")
        : x && x.fase === "spento" ? esito("mai", "il pulsante «Terapia» era spento (paziente in sola lettura): niente premuto")
        : x ? esito("dubbio")
        : esito(ponteRegistroCopre(m, { n: 60, ms: PONTE_REGISTRO }, nato) ? "mai" : "ignoto");
    }
  } else {
    const k = di === "stampa" ? "pdf:" + rid : rq;
    const m = await ponteScritte.tutti(), x = m[k];
    // (un ordine: nato sul PC, è fatto — anche se il registro si era fermato a «sta andando»)
    const oid = typeof d.oid === "string" && /^[\w-]{8,24}$/.test(d.oid) ? "tel" + d.oid : "";
    const nato1 = di === "ordina" && oid && (await ponteOrdiniMemo().catch(() => [])).some((o) => o && typeof o.id === "string" && o.id.startsWith(oid) && /^(l\d*|r)$/.test(o.id.slice(oid.length)));
    const vista = di === "stampa" && typeof stampaTelVista === "function" && (await stampaTelVista(rid).catch(() => false));
    r = nato1 || vista ? esito("fatto")
      : x && x.fase === "fatto" && x.r && typeof x.r === "object" ? finita(x.r)
      : x ? esito("dubbio")
      : esito(ponteRegistroCopre(m, PONTE_SCRITTE_TIENI, nato) ? "mai" : "ignoto");
  }
  ponteNota(`iPhone · «Chiedi al PC»: ${{ fatto: "fatta", no: "non fatta", mai: "mai arrivata", dubbio: "non si sa", corso: "sta andando", ignoto: "non più nei registri" }[r.dati.esito]}`);
  await ponteScriviStato();
  return r;
}
// com'è finita, da ricordare: riuscita o no, il dubbio, il perché (frasi del PC, mai un nome) — i dati no
const ponteScrittaCorta = (x) => (x && x.ok ? { ok: true } : { ok: false, ...(x && x.incerto ? { incerto: true } : {}), ...(x && x.errore ? { errore: corto(x.errore, 200) } : {}) });
const PONTE_RQ_PROPRI = new Set(["terapiaAggiungi", "accetta", "areaApri", "azione"]);   // (tengono già le loro, coi passi: ponte.terapia.rq, ponte.accetta.rq, ponte.area.rq; `azione` la sua, ponte.azioni — e rifatta è la stessa: ponteAzione)
const PONTE_RQ_TIENI = { n: 20, ms: 15 * 60e3, byte: 8000 };
// Una risposta tenuta senza i suoi dati (troppo grande, o i nomi via): riuscita, non è più un «fatto»
// che il telefono possa mostrare — è «guarda sul PC», come un dubbio; non riuscita, l'errore.
const ponteRqCorta = (r) => (r && r.ok
  ? { ok: false, incerto: true, errore: "Fatto sul PC, ma la risposta non si è tenuta: guarda sul PC" }
  : { ok: false, ...(r && r.errore ? { errore: corto(r.errore, 200) } : {}), ...(r && r.incerto ? { incerto: true } : {}) });
async function ponteRqSegna(s, rq, r) {
  if (pt.sessione !== s) return;
  const t = s.rqSalvo || (s.rqSalvo = {}), ora = ponteOra();
  let tieni = r;
  if (r) {
    try { if (JSON.stringify(r).length > PONTE_RQ_TIENI.byte) tieni = ponteRqCorta(r); }
    catch { tieni = ponteRqCorta(r); }
  }
  t[rq] = { ts: ora, r: tieni || null };
  // (una che sta andando non si toglie mai per far posto: rimandata dopo un riavvio, «non si sa», mai rifatta —
  // solo dopo un'ora, quando il telefono non la rimanda più da un pezzo)
  for (const x of Object.keys(t)) if (ora - (t[x].ts || 0) > (t[x].r ? PONTE_RQ_TIENI.ms : 4 * PONTE_RQ_TIENI.ms)) delete t[x];
  const finite = Object.keys(t).filter((x) => t[x].r), troppe = Object.keys(t).length - PONTE_RQ_TIENI.n;
  if (troppe > 0) for (const x of finite.sort((a, b) => t[a].ts - t[b].ts).slice(0, troppe)) delete t[x];
  await ponteSessioneSalva();
}

// --------------------------------------------------------------- i comandi
// Solo questi, e solo con questi argomenti: niente navigazione libera, niente
// script, niente appunti. Le regole del motore (episodio, richiesta,
// presidio…) restano quelle di sempre: i comandi le attraversano tutte.
const ponteTesto = (x, n) => (typeof x === "string" ? x.slice(0, n) : "");
function ponteArgomenti(d) {
  const a = {};
  if (typeof d.ep === "string" && /^[\w.-]{1,40}$/.test(d.ep)) a.ep = d.ep;
  if ("testo" in d) a.testo = ponteTesto(d.testo, 4000);
  if (typeof d.pid === "string" && /^[\w-]{1,40}$/.test(d.pid)) a.pid = d.pid;
  if (Array.isArray(d.esami)) a.esami = d.esami.filter((x) => typeof x === "string" && /^[\w]{1,16}:[\w]{1,16}$/.test(x)).slice(0, 40);
  if ("quesito" in d) a.quesito = ponteTesto(d.quesito, 300);
  if ("mio" in d) a.mio = !!d.mio;
  if (typeof d.rid === "string" && /^[\w-]{1,30}$/.test(d.rid)) a.rid = d.rid;   // (la richiesta da ristampare)
  if (d.rileggi) a.rileggi = true;
  if (d.copia === true) a.copia = true;   // (gli esiti: prima la copia che il PC ha, poi il controllo — ponteEsitiDomanda)
  // (dove stampare i fogli di un ordine: «qui», sul PC, o alla stazione di stampa)
  if (d.dest === "qui" || d.dest === "stazione") a.dest = d.dest;
  // (e quale stazione: il suo numero — un telefono di prima non lo dice: ponteVerso)
  if (a.dest === "stazione" && typeof d.sta === "string" && /^[\w-]{1,24}$/.test(d.sta)) a.sta = d.sta;
  // (la ristampa: solo le etichette, solo il foglio, o tutto)
  if (d.quali === "etichette" || d.quali === "foglio" || d.quali === "tutto") a.quali = d.quali;
  if ("si" in d) a.si = !!d.si;
  if (typeof d.dove === "string" && /^(tray|(letto|area):[\w.-]{1,40})(@\w{1,8})?$/.test(d.dove)) a.dove = d.dove;
  // (i valori letti da sé: «auto», o «apri» — un paziente che il PC non ha ancora aperto in questo turno)
  if (d.modo === "auto" || d.modo === "apri") a.modo = d.modo;
  // («visto»: i referti aperti sul telefono, e gli esiti guardati — `fino`: l'ora della tabella mostrata)
  if (Array.isArray(d.ids)) a.ids = d.ids.filter((x) => typeof x === "string" && /^[\w.-]{1,80}$/.test(x)).slice(0, 40);
  if (d.valori === true) a.valori = true;
  if (Number.isSafeInteger(d.fino) && d.fino > 0) a.fino = d.fino;
  // (un pin da riaprire: chi è, per trovarlo nelle liste del PC — mai una ricerca nel gestionale)
  if (d.chi && typeof d.chi === "object") a.chi = { cf: /^[A-Z0-9]{16}$/.test(d.chi.cf || "") ? d.chi.cf : "", paziente: ponteTesto(d.chi.paziente, 80), nato: /^[0-9a-z]{1,10}$/.test(d.chi.nato || "") ? d.chi.nato : "" };
  return a;
}
// quelli che l'app manda da sé: non sono il medico, non tengono aperta la sessione
const PONTE_DA_SE = new Set(["ciao", "ordini", "dispositivo", "rinnova"]);
// La chiave nuova (3.87), nella sessione: la chiave pubblica ECDH del telefono, la nostra in risposta, e K'
// da K e dal segreto dell'ECDH. Resta «prossima» finché il telefono non saluta con lei (ponteSaluto). Lo
// stesso numero (`rq`) rimandato ha la stessa risposta (ponteComandoOra): una sola chiave nuova per volta.
async function ponteRinnova(d) {
  let pubTel;
  try { pubTel = PonteCripto.daB64u(d.pub); } catch { pubTel = null; }
  if (!pubTel || pubTel.length !== 65 || pubTel[0] !== 4) return { ok: false, errore: "Chiave non valida" };
  // (P3: nella fila della cassa, e la cassa riletta lì — mai una scrittura su una lettura di prima)
  // (P2-3) Solo nella sessione che segue il QR (nella sua finestra: `rinnovaOk`, che il rinnovo fatto toglie), o
  // in una coppia migrata dalla 3.86 finché non si è rinnovata; e legata a QUESTA sessione (i suoi due numeri) e
  // alla stanza del QR.
  // Fuori dalla finestra, solo per il telefono entrato col QR che non ha finito (ponteQrLungo): la sessione è la sua —
  // un saluto con un altro `dev` non ne apre una (ponteSaluto, «altro telefono»).
  if (!pt.coppia || !pt.coppia.rinnovaOk || (!pt.coppia.migrata && !ponteFinestra() && !ponteQrLungo())) return { ok: false, errore: "Rinnovo non previsto" };
  const s = pt.sessione;
  let legame;
  try { legame = PonteCripto.legameDi(s.nTel, s.nPc, pt.coppia.stanza); } catch { return { ok: false, errore: "Sessione non valida" }; }
  return ponteInCassa(async () => {
    const x = await cassaLeggi(PONTE_CASSA);
    if (!x || !pt.coppia || x.id !== pt.coppia.id) return { ok: false, errore: "Associazione non trovata" };
    const e = await PonteCripto.coppiaEcdh();
    const k2 = await PonteCripto.rinnova(pt.k, e.privata, pubTel, pubTel, e.pub, legame);
    await ponteCassaScrivi({ ...x, prossima: k2 });
    pt.prossima = await ponteDa(k2); pt.prossimaDa = ponteOra();
    // (la stanza saprà anche la chiave d'entrata di K': un telefono che l'ha salvata e non ha salutato in tempo entra con lei)
    ponteRientraPoi();
    return { ok: true, dati: { pub: PonteCripto.b64u(e.pub) } };
  });
}
// Il rinnovo a metà, e il QR che non scade per il telefono entrato: la stanza tiene le chiavi d'entrata che il PC le dà
// quando entra (ponteUrlPresa) — una nuova la sa solo se il PC rientra. Non subito: il telefono sta salutando in questa
// presa (con K', nella stessa sessione), e il saluto si perderebbe; passato il tempo del suo saluto (9 s), se il rinnovo
// non si è chiuso. Chiuso, ponteSaluto ha già rifatto la presa (ponteRinnovata), e qui non c'è niente da fare.
let ponteTRientra = 0;
function ponteRientraPoi() {
  clearTimeout(ponteTRientra);
  ponteTRientra = setTimeout(() => { ponteTRientra = 0; ponteCaricato.then(ponteRientra).catch(() => {}); }, PONTE_RIENTRA_MS);
}
// C'è da fare: la riga del registro per il QR che resta aperto (una volta per associazione: `qrLungo`), o la presa
// di adesso (se il PC è sul ponte) non ha ancora le chiavi d'entrata che servono — quella del QR per il telefono
// entrato, K' che aspetta il primo saluto.
function ponteRientraServe() {
  const c = pt.coppia;
  if (!c || !pt.entra || !c.suQr || !c.rinnovaOk) return false;
  const lungo = ponteQrLungo();
  if (lungo && !c.qrLungo) return true;
  const u = String(pt.presa.url || "");
  return !!u && ((lungo && !u.includes(`${pt.entra.tel}~${c.creata + PONTE_QR_LUNGO}`)) || (!!pt.prossima && !u.includes(pt.prossima.entra.tel)));
}
async function ponteRientra() {
  if (!ponteRientraServe()) return;
  // (una riga, una volta per associazione: il QR resta aperto oltre la finestra, e per chi — niente del paziente)
  if (ponteQrLungo() && !pt.coppia.qrLungo) {
    await ponteScriviCoppia({ ...pt.coppia, qrLungo: ponteOra() });
    ponteNota(`L'iPhone è entrato col QR ma non ha finito di associarsi: il QR resta valido solo per lui fino a domani alle ${hhmmPonte(pt.coppia.creata + PONTE_QR_LUNGO)}`);
    await ponteScriviStato();
  }
  // (sul ponte: la presa si rifà con le chiavi nuove; se no, le porta quando ci torna)
  if (pt.presa.url) await ponteAvvia();
}
// La build mini (PS Assist · Lettura e stampa) è di SOLA LETTURA: il ponte
// risponde solo ai comandi di lettura e alla ristampa (legge la pagina aperta e
// stampa, non scrive niente nel gestionale). Elenco a consenso esplicito: tutto
// quello che non è qui dentro è rifiutato sul PC. Ogni comando di scrittura del
// gestionale (ordina, cartellaSalva, terapiaAggiungi, accetta, i Da fare, la
// nota, posto, stazioneCollega…) cade quindi nel «Questo PC è in sola lettura».
// È il primo muro, davanti alla scheda; il secondo è in content.js (ponteEsegui).
const PONTE_LETTURA = new Set([
  "ciao", "esci", "ordini", "tocco",
  "pazienti", "triage", "triageLeggi", "mappa", "eo",   // («triageLeggi»: la scheda «Triage» della smart, letta dietro)
  "esiti", "aggiornaValori", "richieste", "cartella", "terapie", "terapiaFine",
  "pdf", "ristampe", "ristampa", "stampa",   // «stampa»: un PDF del telefono sull'A4 di QUESTO PC (non scrive nel gestionale)
  "anagrafica",                               // l'etichetta anagrafica, come la ristampa: legge la pagina e stampa
  "immagine", "immaginePezzo", "immagineAnnulla",   // «Vedi» (e «Annulla» mentre aspetta): apre il visualizzatore col link della pagina e copia l'immagine (immagine-sw.js; non scrive nel gestionale)
  "stampaReferto",                            // un referto già salvato su questo PC, stampato (non scrive nel gestionale)
  "visto",                                    // referti ed esiti visti sul telefono: solo la memoria dell'estensione
  "dispositivo",                              // chi è questo PC e la sua stazione di stampa (⋯ → Dispositivi): legge e basta
  "esitoScrittura",                           // «Chiedi al PC» (3.99.4): legge i registri delle scritture, niente nel gestionale
  "rinnova", "scollega",                      // la chiave dell'associazione: la rinnova, o la chiude (non toccano il gestionale)
  "appuntiChiave", "pin", "pinApri",          // i pin «Da rivedere»: sul ripetitore, cifrati (non toccano il gestionale)
]);
const ponteSolaLettura = () => typeof self !== "undefined" && self.PSA_SOLA_LETTURA === true;
// Chi è questo PC, per il menu del telefono (nel saluto `ciao`): il tipo
// (completo 💻 o sola lettura 👁️), un nome breve configurabile (ponte.nomePc) e,
// se il gestionale lo mostra, chi è loggato adesso sul PC — informazione, mai un
// blocco: se non si legge, semplicemente non c'è.
const PONTE_NOME_PC = "ponte.nomePc";       // storage.local: il nome breve del PC
const PONTE_OPERATORE = "ponte.operatore";  // storage.session: chi è loggato nel gestionale (solo il nome, un'ora)
// Quante volte su questo PC si è fatto «Dimentica i dati…» o un logout: il telefono lo legge nel saluto, e se è
// cambiato da quando ha tenuto una copia degli esiti (in memoria), la butta. Solo un numero.
const PONTE_AZZERATO = "ponte.azzerato";
async function ponteAzzera() {
  const n = Number((await chrome.storage.local.get(PONTE_AZZERATO).catch(() => ({})))[PONTE_AZZERATO]) || 0;
  await chrome.storage.local.set({ [PONTE_AZZERATO]: (n + 1) % 1e9 }).catch(() => {});
  // (anche chi era nel gestionale: dopo un logout o «Dimentica i dati…» non lo si sa più, finché una pagina con la
  // testata non lo dice — i pin, appunti-sw.js appPuoQui, non si aprono col nome di chi è uscito)
  await chrome.storage.session.remove(PONTE_OPERATORE).catch(() => {});
  // (e gli esiti controllati che il service worker tiene un minuto, coi valori e i testi: dopo non si ridanno)
  ponteEsitiGen++;
  ponteEsitiVisti.clear();
}
async function ponteChiSono() {
  const o = await chrome.storage.local.get(PONTE_NOME_PC).catch(() => ({}));
  const n = o[PONTE_NOME_PC];
  const nome = typeof n === "string" && n.trim() ? n.trim().slice(0, 40) : (ponteSolaLettura() ? "Sola lettura" : "PC completo");
  const s = (await chrome.storage.session.get(PONTE_OPERATORE).catch(() => ({})))[PONTE_OPERATORE];
  const operatore = s && typeof s.nome === "string" && Date.now() - (s.ts || 0) < 36e5 ? s.nome.slice(0, 60) : "";
  const versione = ponteVersione();
  const azzerato = Number((await chrome.storage.local.get(PONTE_AZZERATO).catch(() => ({})))[PONTE_AZZERATO]) || 0;
  // (P3: in pausa — un altro utente nel gestionale — il telefono non sa chi è: né il suo nome, né quello di prima)
  const pausa = !!(pt.coppia && pt.coppia.pausa);
  const pid = await ponteIdentita();
  return { kind: ponteSolaLettura() ? "lettura" : "completo", nome, ...(versione ? { versione } : {}), azzerato, ...(operatore && !pausa ? { operatore } : {}),
    ...(pausa ? { pausa: PONTE_PAUSA } : {}), ...(pid ? { pid } : {}) };
}
// (3.96.4) Chi è questo PC per il telefono che ne ha più d'uno (lo stesso PC inquadrato di nuovo si riconosce): un'impronta
// del numero dell'installazione con cui si annuncia nel registro (registro-sw.js, registro.id) — non il numero, che il
// telefono non vede. «» se il numero non c'è ancora (il telefono allora guarda il nome).
async function ponteIdentita() {
  try {
    const id = (await chrome.storage.local.get("registro.id"))["registro.id"];
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(id)) return "";
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("ps-pc/" + id)));
    return PonteCripto.b64u(h.subarray(0, 16));
  } catch { return ""; }
}
// (3.96.4) Le due stampanti di questo PC (Impostazioni: etichette e A4), per «Dispositivi» sul telefono: il nome e se
// l'aiutante di stampa le vede adesso (una domanda all'aiutante, al più PONTE_STAMPANTI_MS; senza risposta, `aiutante: false`).
// (3.98.5) Col nome che il medico ha dato loro (`alias`: «Rinomina», comando `stampanteRinomina`), e quelle delle stazioni
// (`stazioni`: il numero, il nome mostrato, le due stampanti come le ha dette lei — `dette: false` se non le dice, una di prima).
const PONTE_STAMPANTI_MS = 6e3;
async function ponteStampanti() {
  const o = await chrome.storage.local.get(["stampa", PONTE_K.stampaAlias]).catch(() => ({}));
  const s = o.stampa || {}, al = o[PONTE_K.stampaAlias];
  const nome = (x) => (typeof x === "string" && x.trim() ? corto(x.trim(), 60) : "");
  const et = nome(s.etichette), a4 = nome(s.a4);
  const stazioni = (PsaArchivio.staNomi(await PsaArchivio.stazioniLeggi().catch(() => []))).map((c) => {
    const n = PsaArchivio.stDiStazione(c);
    return { id: c.id, nome: corto(c.etichetta, 40), ...(n ? { etichette: n.etichette, a4: n.a4 } : { dette: false }) };
  });
  const piu = stazioni.length ? { stazioni } : {};
  if (!et && !a4) return { etichette: null, a4: null, ...piu };
  let viste = null;
  if (typeof ospite === "function") {
    const r = await ospite({ t: "stampanti" }, PONTE_STAMPANTI_MS).catch(() => null);
    viste = r && r.ok && Array.isArray(r.stampanti) ? r.stampanti.map((x) => String(x)) : null;
  }
  const una = (n, tipo) => { if (!n) return null; const a = PsaArchivio.stAlias(al, tipo, n); return { nome: n, ...(a ? { alias: a } : {}), ...(viste ? { vista: viste.includes(n) } : {}) }; };
  return { etichette: una(et, "etichette"), a4: una(a4, "a4"), aiutante: !!viste, ...piu };
}
// Il cambio turno (3.87): l'associazione ricorda chi era entrato nel gestionale quando si è fatta (il nome
// nella testata). Se su questo profilo entra un altro utente, il telefono si ferma — niente letture, niente
// scritture: «Sul PC è entrato un altro utente: riconferma sul PC» — finché il medico non lo riconferma qui
// (un tocco sulla pagina iPhone) o non fa un QR nuovo. Torna quello di prima: riparte da sé.
const ponteChi = (n) => String(n || "").replace(/\s+/g, " ").trim().toUpperCase();
async function ponteOperatoreOra() {
  const s = (await chrome.storage.session.get(PONTE_OPERATORE).catch(() => ({})))[PONTE_OPERATORE];
  return s && typeof s.nome === "string" && ponteOra() - (s.ts || 0) < 36e5 ? s.nome.slice(0, 60) : "";
}
async function ponteOperatoreVisto(nome) {
  const c = pt.coppia;
  if (!c || !nome) return;
  if (!c.operatore) {
    // (una coppia della 3.86, o fatta prima che la testata si leggesse: da adesso è di chi c'è)
    if (!c.pausa) await ponteScriviCoppia({ ...c, operatore: nome });
    return;
  }
  if (ponteChi(nome) === ponteChi(c.operatore)) {
    if (c.pausa) {
      const { pausa, ...resto } = c;
      await ponteScriviCoppia(resto);
      ponteNota(`Nel gestionale è tornato ${c.operatore}: l'iPhone riprende`);
      await ponteScriviStato();
    }
    return;
  }
  if (c.pausa && ponteChi(c.pausa.operatore) === ponteChi(nome)) return;
  await ponteScriviCoppia({ ...c, pausa: { ts: ponteOra(), operatore: nome } });
  ponteAvviso(`Sul PC è entrato un altro utente (${corto(nome, 40)}): l'iPhone di ${corto(c.operatore, 40)} è in pausa finché non lo riconfermi qui`);
  await ponteFine("altro utente");
  await ponteScriviStato();
}
// «Riconferma l'iPhone» sulla pagina iPhone: l'associazione è adesso di chi c'è nel gestionale
async function ponteRiconferma() {
  const c = pt.coppia;
  if (!c || !c.pausa) return { ok: !!c };
  const nome = (await ponteOperatoreOra()) || c.pausa.operatore || "";
  const { pausa, ...resto } = c;
  await ponteScriviCoppia({ ...resto, operatore: nome });
  ponteNota(`iPhone riconfermato per ${corto(nome, 40) || "chi c'è nel gestionale"}`);
  if (pt.avviso && /altro utente/.test(pt.avviso.testo)) pt.avviso = null;
  await ponteScriviStato();
  return { ok: true };
}
// in pausa, il telefono può solo sapere chi è il PC (e perché è fermo), chiudere, e tenere viva la chiave
const PONTE_IN_PAUSA = new Set(["ciao", "esci", "tocco", "dispositivo", "rinnova", "scollega"]);

// ------------------------------------------- i dispositivi, per il telefono
// ⋯ → Dispositivi sul telefono: chi è questo PC (il tipo, il nome, la versione
// di PS Assist) e la sua stazione di stampa, se ne ha una — il nome, se il PC
// la raggiunge adesso, e com'è andato l'ultimo foglio mandato lì. Solo
// lettura: niente pazienti, niente chiavi, niente da scrivere. Il PC attivo lo
// dà nella sessione (`dispositivo`). Un altro PC della lista lo dà al saluto
// «sonda» di una presa breve, che il telefono apre solo quando il medico apre
// quella pagina: lo stesso saluto cifrato con la chiave dell'associazione (e
// solo del telefono dell'associazione), ma senza una sessione dopo — qui non
// cambia niente: né l'attesa, né il telefono legato, né il registro.
const PONTE_FOGLIO_FINITO = new Set(["stampato", "mandato", "fallito", "sconosciuto"]);
function ponteVersione() {
  try { return String(chrome.runtime.getManifest().version || "").slice(0, 20); } catch { return ""; }
}
// (con due o più stazioni: `stazioni`, una riga per ognuna; `stazione`, la prima, per un telefono di prima)
async function ponteStazioniDi() {
  const l = PsaArchivio.staNomi(await PsaArchivio.stazioniLeggi().catch(() => []));
  if (!l.length) return [];
  // (quello che stazione-sw.js scrive per le pagine del PC: `presente` = la stazione è nella sua stanza adesso)
  const pub = (await chrome.storage.session.get(PONTE_K.stazionePubblico).catch(() => ({})))[PONTE_K.stazionePubblico];
  const tutte = pub && Array.isArray(pub.tutte) ? pub.tutte : null;
  const presente = (c, i) => (tutte ? !!(tutte.find((x) => x.id === c.id) || {}).presente : i === 0 && !!(pub && pub.presente));
  // l'ultimo foglio mandato a ognuna (un ordine, una ristampa, un PDF dal telefono), dal giornale delle stampe di bg.js
  // (un foglio senza il numero della stazione: di quando ce n'era una sola — la prima)
  const ordini = await ordLeggi().catch(() => []);
  return Promise.all(l.map(async (c, i) => {
    let u = null;
    for (const r of ordini) {
      for (const f of Array.isArray(r && r.fogli) ? r.fogli : []) {
        if (f && f.stazione && (f.sta ? f.sta === c.id : i === 0) && PONTE_FOGLIO_FINITO.has(f.stato) && Number(f.ts) > (u ? Number(u.ts) : 0)) u = f;
      }
    }
    // (`fa`, non l'ora: l'orologio del telefono non è questo)
    const ultimo = u ? { esito: u.stato, fa: Math.max(0, ponteOra() - Number(u.ts)), ...(u.nonRisponde ? { nonRisponde: true } : {}) } : null;
    // (3.96.7) come sta: la versione, l'ultimo aggiornamento, se è la Stampa Infermeria, quando si è fatta sentire, quando si toglie
    const salute = typeof stmSaluteTel === "function" ? await stmSaluteTel(c.id).catch(() => ({})) : {};
    return { ...(l.length > 1 ? { id: c.id } : {}), nome: corto(c.etichetta, 40), presente: presente(c, i), ...(ultimo ? { ultimo } : {}), ...salute };
  }));
}
// (3.96.8) «Dimentica» una stazione di stampa dal telefono (⋯ → Dispositivi, la riga trascinata a sinistra): la strada di
// «Scollega» nelle Impostazioni di questo PC — stazione-sw.js, stmScollega: la sua chiave non vale più da subito, la
// stazione lo sa adesso o appena si collega, non tiene più un posto dei quattro, e sparisce dall'elenco qui e sul telefono.
// Quale: il suo numero (`sta`, che il telefono ha con più stazioni); senza, la sola che c'è, e solo se ha il nome che il
// telefono ha mostrato (`nome`) — mai un'altra al suo posto (il telefono può avere un elenco di prima).
async function ponteStazioneScollega(d) {
  const l = PsaArchivio.staNomi(await PsaArchivio.stazioniLeggi());
  const nome = typeof d.nome === "string" ? d.nome.slice(0, 60) : "";
  const c = typeof d.sta === "string" && d.sta ? (/^[\w-]{1,24}$/.test(d.sta) ? l.find((y) => y.id === d.sta) || null : null)
    : l.length === 1 && corto(l[0].etichetta, 40) === nome ? l[0] : null;
  if (!c || !(await stmScollega(c.id))) {
    ponteNota("iPhone · stazione di stampa non dimenticata: non è (più) collegata a questo PC");
    await ponteScriviStato();
    return { ok: false, errore: "Questa stazione non è più collegata a questo PC" };
  }
  ponteNota(`iPhone · stazione di stampa dimenticata: ${corto(c.etichetta, 40)}`);
  await ponteScriviStato();
  return { ok: true, dati: { nome: corto(c.etichetta, 40) } };
}
// (3.96.9) «Disinstalla» dal telefono (⋯ → Dispositivi, la riga trascinata a sinistra, e la conferma). Solo il telefono di
// questa associazione arriva qui: il comando sta nella sessione cifrata con la sua chiave (ponteComandoOra).
//   `disinstalla`: questo PC. Mai con un ordine che lavora o aspetta (regola 19: mentre un motore manda esami, niente altro);
//     non in pausa (un altro utente nel gestionale; in sola lettura sì: non scrive nel gestionale). Il sì, poi disinstalla-sw.js (disSgombera): fuori
//     dal registro (e le sue stazioni scollegate, e la stazione che fa per un altro PC), le cartelle con l'aiutante, i dati,
//     via da Chrome. Ogni passo è un evento `disinstalla` al telefono, l'ultimo con `fine`.
//   `stazioneDisinstalla`: una sua Stampa Infermeria (il numero `sta`, o il nome se ce n'è una sola — come «Dimentica»):
//     il PC la chiede alla stazione nel canale cifrato della coppia (stazione-sw.js, stmDisinstalla); il sì della stazione
//     torna al telefono, poi i suoi passi come evento.
// → { risposta, poi? } — `poi`: quello che va DOPO che il sì è partito.
const PONTE_DIS_APERTO = new Set(["coda", "avvio", "corre", "stampo", "stampa"]);   // come AGG_APERTO (aggiorna.js)
const ponteDisFatti = new Map();   // il numero della scrittura (rq) → la risposta (anche mentre arriva): rimandata, la stessa, niente due volte
async function ponteDisinstalla(s, d) {
  const rq = typeof d.rq === "string" && /^[\w-]{8,40}$/.test(d.rq) ? d.rq : "";
  if (rq && ponteDisFatti.has(rq)) return { risposta: await ponteDisFatti.get(rq) };
  const p = ponteDisinstallaOra(s, d).catch((e) => ({ risposta: { ok: false, errore: corto(e && e.message || e, 120) } }));
  if (rq) { ponteDisFatti.set(rq, p.then((r) => r.risposta)); if (ponteDisFatti.size > 8) ponteDisFatti.delete(ponteDisFatti.keys().next().value); }
  return p;
}
async function ponteDisinstallaOra(s, d) {
  // (3.99.4: anche in sola lettura — togliersi non scrive niente nel gestionale, e il telefono lo offre: fino alla 3.99.3
  // il PC lo rifiutava. In pausa no: un altro utente è davanti al PC)
  if (pt.coppia && pt.coppia.pausa) return { risposta: { ok: false, errore: PONTE_PAUSA, pausa: true } };
  const dici = (chi) => (passi, fine) => ponteInvia(s, { evento: "disinstalla", chi, passi, ...(fine ? { fine: true } : {}) });
  if (d.cmd === "stazioneDisinstalla") {
    if (typeof stmDisinstalla !== "function") return { risposta: { ok: false, errore: "Comando sconosciuto" } };
    const l = PsaArchivio.staNomi(await PsaArchivio.stazioniLeggi());
    const nome = typeof d.nome === "string" ? d.nome.slice(0, 60) : "";
    const c = typeof d.sta === "string" && d.sta ? (/^[\w-]{1,24}$/.test(d.sta) ? l.find((y) => y.id === d.sta) || null : null)
      : l.length === 1 && corto(l[0].etichetta, 40) === nome ? l[0] : null;
    if (!c) return { risposta: { ok: false, errore: "Questa stazione non è più collegata a questo PC" } };
    const r = await stmDisinstalla(c.id);
    ponteNota(r.ok ? `iPhone · stazione di stampa disinstallata: ${corto(c.etichetta, 40)}` : `iPhone · stazione non disinstallata: ${corto(r.errore, 100)}`);
    await ponteScriviStato();
    if (!r.ok) return { risposta: { ok: false, errore: r.errore, dati: { chi: "stazione", ...(r.vecchia ? { vecchia: true } : {}), ...(r.spenta ? { spenta: true } : {}) } } };
    return { risposta: { ok: true, dati: { ricevuto: true, nome: r.dati.nome } }, poi: async () => {
      const passi = await r.poi();
      await dici("stazione")(passi ? { ricevuto: true, ...passi } : { ricevuto: true }, true);
    } };
  }
  if (typeof disSgombera !== "function") return { risposta: { ok: false, errore: "Comando sconosciuto" } };
  if (await ponteOccupato() || (await ordLeggi().catch(() => [])).some((x) => x && PONTE_DIS_APERTO.has(x.stato))) {
    return { risposta: { ok: false, occupato: true, errore: "Un ordine sta lavorando sul PC: si disinstalla quando ha finito" } };
  }
  ponteNota("iPhone · PS Assist si disinstalla da questo PC");
  await ponteScriviStato();
  return { risposta: { ok: true, dati: { ricevuto: true } }, poi: async () => {
    await disSgombera({
      dici: dici("pc"),
      pagine: true,
      // quello che questo PC tiene con altri: le sue stazioni lo sanno (scollegate), e la stazione che fa per un altro PC
      collegamenti: async () => {
        if (typeof stmAttive === "function" && typeof stmScollega === "function") for (const c of stmAttive()) await stmScollega(c.id).catch(() => {});
        if (typeof stz !== "undefined" && stz && stz.qui && typeof stzScollega === "function") await stzScollega().catch(() => {});
      },
    });
  } };
}
// (3.96.7) L'ultimo aggiornamento di questo PC (aggiorna.js, `aggiornaUltima`), per «Dispositivi» sul telefono: la versione,
// quella di prima, se l'ha fatto da solo, e da quanto (`fa`: l'orologio del telefono non è questo). Solo se è la versione
// che gira adesso (dopo un ripristino, no). (Un `aggiornaUltima` di prima della 3.96.7 lo scriveva solo l'aggiornamento da sé.)
async function ponteAggUltimo() {
  const u = (await chrome.storage.local.get(PONTE_K.aggiornaUltima).catch(() => ({})))[PONTE_K.aggiornaUltima];
  const v = ponteVersione(), ver = (x) => typeof x === "string" && /^\d{1,4}(\.\d{1,6}){0,3}$/.test(x);
  if (!u || typeof u !== "object" || !v || u.v !== v || !Number.isFinite(u.quando)) return null;
  return { v, ...(ver(u.da) && u.da !== v ? { da: u.da } : {}), fa: Math.max(0, ponteOra() - u.quando), auto: u.auto !== false };
}
async function ponteDispositivo() {
  const { kind, nome, versione } = await ponteChiSono();   // (chi è loggato nel gestionale qui non serve)
  const l = await ponteStazioniDi(), agg = await ponteAggUltimo();
  // (3.96.7) e le stazioni che si sono tolte da sole da poco (stazione-sw.js, stmTolte): «disinstallata» solo per quelle
  const tolte = typeof stmTolteTel === "function" ? await stmTolteTel().catch(() => []) : [];
  // (3.97.0) che cosa farebbe «Disinstalla» col disco qui (disinstalla-sw.js): la conferma sul telefono promette solo quello
  const togli = typeof disCartelle === "function" ? await disCartelle().catch(() => "no") : "";
  return { kind, nome, ...(togli ? { togli } : {}), ...(versione ? { versione } : {}), ...(agg ? { agg } : {}), stazione: l[0] || null, ...(l.length > 1 ? { stazioni: l } : {}), ...(tolte.length ? { tolte } : {}) };
}
async function ponteSonda(m, chiavi = pt.chiavi) {
  ponteManda(await PonteCripto.sigilla(chiavi.salutoPc, PonteCripto.TIPO.SALUTO_PC, 0, { v: 1, eco: m.n, sonda: await ponteDispositivo() }));
}
const PONTE_RQ_MAX = 40;   // le scritture ricordate per sessione (in memoria; le ultime anche in storage.session: ponteRqSegna)
// Un comando che lavora tiene il PC sul ponte (ponteServeFino): finito l'ultimo, i due minuti cominciano da lì.
async function ponteComando(s, d) {
  if (!d || typeof d !== "object" || !Number.isSafeInteger(d.id) || typeof d.cmd !== "string") return;
  pt.lavori++;
  if (pt.lavori === 1) ponteAssicura().catch(() => {});
  try { return await ponteComandoOra(s, d); }
  finally { if (--pt.lavori === 0) ponteAssicura().catch(() => {}); }
}
async function ponteComandoOra(s, d) {
  if (!d.auto && !PONTE_DA_SE.has(d.cmd)) s.ultimo = ponteOra();
  s.n++;
  ponteSessioneSalva().catch(() => {});
  const rispondi = (r) => ponteInvia(s, { re: d.id, ...r });
  // (il telefono che chiude per i 3 minuti e si riapre subito: il suo saluto nuovo, se è già qui, resta — e la
  // sessione che ne è già nata mentre si rispondeva qui, anche: si chiude solo quella dell'«esci», 3.90)
  if (d.cmd === "esci") {
    await rispondi({ ok: true });
    if (pt.sessione !== s) return;
    const a = pt.attesa; await ponteFine("chiusa dall'iPhone");
    if (a && pt.coppia && !pt.sessione && !pt.attesa) { pt.attesa = a; ponteSessioneSalva().catch(() => {}); }
    return;
  }
  // «Scollega» sul telefono (3.87): l'associazione finisce anche qui, come con «Scollega l'iPhone»
  if (d.cmd === "scollega") { await rispondi({ ok: true }); await ponteVia("scollegata dall'iPhone", "L'iPhone si è scollegato: associazione chiusa (per riassociarlo serve un QR nuovo)"); return; }
  // «Disinstalla» dal telefono (3.96.9: questo PC, o una sua Stampa Infermeria): il sì parte per primo, poi i passi, ognuno
  // detto al telefono finché la sessione c'è (ponteDisinstalla). Rimandato (la presa caduta): lo stesso sì, una volta sola.
  if (d.cmd === "disinstalla" || d.cmd === "stazioneDisinstalla") {
    const r = await ponteDisinstalla(s, d);
    await rispondi(r.risposta);
    if (r.poi) r.poi().catch(() => {});
    return;
  }
  // Una scrittura porta il suo numero (rq): rimandata dal telefono dopo una
  // presa caduta, non si rifà — si risponde com'è andata, o, se sta ancora
  // andando, quando finisce. Le letture si rifanno e basta. Anche dopo un
  // riavvio del service worker (ponteRqSegna): fatta, la sua risposta; a metà,
  // «non si sa» — mai una seconda volta.
  const rq = typeof d.rq === "string" && /^[\w-]{8,40}$/.test(d.rq) ? d.rq : "";
  // «Aggiorna i valori» è una lettura, ma apre la pagina del paziente dietro: rimandata col suo numero (la
  // presa caduta in sottofondo, e di nuovo davanti) non la riapre — la stessa risposta, quando arriva
  if (!rq && d.cmd === "aggiornaValori") {
    s.valori = s.valori || new Map();
    let r = s.valori.get(d.id);
    if (!r) {
      r = ponteRisposta(s, d);
      s.valori.set(d.id, r);
      if (s.valori.size > 8) s.valori.delete(s.valori.keys().next().value);
    }
    return rispondi(await r);
  }
  if (!rq) return rispondi(await ponteRisposta(s, d));
  s.rq = s.rq || new Map();
  let r = s.rq.get(rq);
  if (!r) {
    const prima = s.rqSalvo && s.rqSalvo[rq];
    if (prima && (prima.r || !PONTE_RQ_PROPRI.has(d.cmd))) r = Promise.resolve(prima.r || PONTE_RQ_INCERTO);
    else {
      r = (async () => {
        // (3.98.5) le scritture nel gestionale e le stampe: il loro numero resta anche dopo un riavvio del service worker
        // o di Chrome (ponte.scritte, storage.local) — fatta, la stessa risposta; a metà, «non si sa», mai di nuovo
        // (qui dentro: lo stesso numero due volte insieme è già una risposta sola — s.rq)
        const dura = PONTE_DUREVOLI.has(d.cmd) ? await ponteScritte.leggi(rq).catch(() => null) : null;
        if (dura && dura.fase === "fatto" && dura.r) return { ...dura.r, gia: true };
        if (dura && dura.fase === "corso") return PONTE_RQ_INCERTO;
        // «sta andando», prima di cominciare — non annotato (storage.session piena), non si comincia:
        // dopo un riavvio, rimandata, si rifarebbe
        try { await ponteRqSegna(s, rq, null); }
        catch {
          const no = { ok: false, errore: "Il PC non riesce ad annotarlo: niente fatto" };
          if (s.rqSalvo && s.rqSalvo[rq]) s.rqSalvo[rq].r = no;   // (com'è andata, non «sta andando»)
          return no;
        }
        const durevole = PONTE_DUREVOLI.has(d.cmd);
        if (durevole) {
          // (annotato prima di cominciare; non annotato, non si comincia — come qui sopra)
          try { await ponteScritte.scrivi(rq, { fase: "corso", r: null }); }
          catch { return { ok: false, errore: "Il PC non riesce ad annotarlo: niente fatto" }; }
        }
        const x = await ponteRisposta(s, d);
        // (una terapia fermata dal gestionale su un'altra area, prima di ogni clic: niente fatto, e il numero resta
        // aperto — il medico, passato il PC all'area giusta, ripreme «Conferma» con lo stesso: ponteTerapiaAggiungiOra)
        // (3.98.5) …e così ogni «non adesso» di una scrittura della coda del telefono (il gestionale chiuso o alla pagina
        // d'accesso, il PC in pausa o occupato, l'area sbagliata, la porta dei 10 minuti): niente fatto, il numero
        // resta aperto, e la coda lo rimanda più tardi con lo stesso
        if ((d.cmd === "terapiaAggiungi" && x && !x.ok && x.riprova === true) || (d.coda !== undefined && PONTE_CODA_SCRITTE.has(d.cmd) && ponteNonAdesso(x))) {
          if (s.rqSalvo) delete s.rqSalvo[rq];
          if (s.rq && s.rq.get(rq) === r) s.rq.delete(rq);
          await ponteSessioneSalva().catch(() => {});
          if (durevole) await ponteScritte.togli(rq).catch(() => {});
          return x;
        }
        if (durevole) await ponteScritte.scrivi(rq, { fase: "fatto", r: ponteScrittaCorta(x) }).catch(() => {});
        await ponteRqSegna(s, rq, x).catch(() => {});
        return x;
      })();
    }
    s.rq.set(rq, r);
    if (s.rq.size > PONTE_RQ_MAX) s.rq.delete(s.rq.keys().next().value);
  }
  return rispondi(await r);
}
// (3.90) Le letture che la scheda del gestionale fa leggendo pagine (fetchDoc): mentre un ordine lavora sul PC
// aspetterebbero la sua fine (fino a 4 minuti), il service worker passerebbe alla scheda dopo, ferma uguale, e il
// telefono avrebbe un falso «il gestionale non risponde». Il PC risponde subito «occupato», senza toccare
// niente: il telefono tiene quello che ha e chiede di nuovo quando l'ordine finisce (app.js, chiedi).
// Solo letture: una stampa (ristampa) non è qui — mai rifatta da sé.
const PONTE_LETTURE_MOTORE = new Set(["esiti", "ristampe", "cartella"]);
const PONTE_OCCUPATO = "Un ordine sta lavorando sul PC: i dati arrivano appena finisce";
async function ponteOccupato() {
  if (typeof motorePronto !== "undefined") await motorePronto;   // (bg.js: il motore di una scheda, riletto al risveglio)
  return typeof motoreAlLavoro === "function" && motoreAlLavoro(await ordLeggi().catch(() => []));
}
// (3.97.1) La coda del telefono (richiesta del medico): quello che il medico cambia dal telefono nei dati di PS Assist
// — il posto di un paziente sulla mappa, le voci di «Da fare» — si fa anche senza rete, e arriva qui quando la
// sessione torna: anche ore dopo, in un'altra sessione, dopo un riavvio del service worker o di Chrome. Ognuna col suo
// numero (`aid`): fatta o rifiutata una volta, poi a ogni rimando la stessa risposta (storage.local, `ponte.azioni`:
// numeri, esiti e perché — mai un nome, mai un dato del paziente; al più PONTE_AZ_TIENI). Quello che il telefono
// aveva visto (`base`) lo controlla la scheda (ponteAzione in 75-ponte.js): «rifiutata» col perché, se non è più vero.
// Una risposta che non è né fatta né rifiutata (il gestionale chiuso, il PC in pausa, la scheda che tarda) non si
// ricorda: il telefono la rimanda più tardi, col suo numero — e rifarla è sicuro (già così: «gia», niente due volte).
const PONTE_AZ = "ponte.azioni";
const PONTE_AZ_TIENI = { n: 500, ms: 48 * 3600e3 };
const PONTE_AZ_TIPI = new Set(["posto", "dfAggiungi", "dfSpunta", "dfTogli"]);
const PONTE_AZ_DOVE = /^(tray|(letto|area):[\w.-]{1,40}@\w{1,8})$/;
const ponteAzCorso = new Map();   // aid → la risposta che sta arrivando (lo stesso numero due volte insieme: una sola)
let ponteFilaAz = Promise.resolve();
function ponteAzArgomenti(d) {
  const aid = typeof d.aid === "string" && /^[\w-]{8,40}$/.test(d.aid) ? d.aid : "";
  const tipo = PONTE_AZ_TIPI.has(d.tipo) ? d.tipo : "";
  const ep = typeof d.ep === "string" && /^[\w.-]{1,40}$/.test(d.ep) ? d.ep : "";
  if (!aid || !tipo || !ep) return null;
  const b = d.base && typeof d.base === "object" && !Array.isArray(d.base) ? d.base : {};
  // (dalla coda: `daCoda` — il telefono dalla 3.99.4; `coda: true` fino alla 3.99.3 — solo per la riga del registro)
  const a = { aid, tipo, ep, base: {}, ...(d.coda === true || d.daCoda === true ? { coda: true } : {}) };
  if (tipo === "posto") {
    if (!PONTE_AZ_DOVE.test(String(d.dove || ""))) return null;
    a.dove = d.dove;
    if (PONTE_AZ_DOVE.test(String(b.dove || ""))) a.base.dove = b.dove;
    if (typeof b.occ === "string" && /^[\w.-]{0,40}$/.test(b.occ)) a.base.occ = b.occ;
    return a;
  }
  if (typeof d.pid !== "string" || !/^[\w-]{1,40}$/.test(d.pid)) return null;
  a.pid = d.pid;
  if (tipo === "dfAggiungi") { a.testo = ponteTesto(d.testo, 500); if (!a.testo.trim()) return null; }
  if (tipo === "dfSpunta") { a.si = d.si !== false; if (typeof b.fatto === "boolean") a.base.fatto = b.fatto; }
  if (tipo === "dfTogli" && typeof b.testo === "string") a.base.testo = ponteTesto(b.testo, 500);
  return a;
}
const ponteAzLeggi = async () => {
  const x = (await chrome.storage.local.get(PONTE_AZ).catch(() => ({})))[PONTE_AZ];
  return x && typeof x === "object" && !Array.isArray(x) ? x : {};
};
function ponteAzSegna(aid, r) {
  const p = ponteFilaAz.then(async () => {
    const t = await ponteAzLeggi(), ora = ponteOra();
    t[aid] = { ts: ora, r };
    for (const k of Object.keys(t)) if (!(ora - (Number(t[k] && t[k].ts) || 0) < PONTE_AZ_TIENI.ms)) delete t[k];
    const tutte = Object.keys(t);
    if (tutte.length > PONTE_AZ_TIENI.n) for (const k of tutte.sort((x, y) => t[x].ts - t[y].ts).slice(0, tutte.length - PONTE_AZ_TIENI.n)) delete t[k];
    await chrome.storage.local.set({ [PONTE_AZ]: t });
  });
  ponteFilaAz = p.catch(() => {});
  return p;
}
async function ponteAzione(d) {
  const a = ponteAzArgomenti(d);
  if (!a) return { ok: false, rifiutata: true, errore: "modifica non valida" };
  const prima = (await ponteAzLeggi())[a.aid];
  if (prima && prima.r && typeof prima.r === "object") return { ...prima.r, ...(prima.r.ok ? { dati: { ...(prima.r.dati || {}), doppia: true } } : {}) };
  if (ponteAzCorso.has(a.aid)) return ponteAzCorso.get(a.aid);
  const p = (async () => {
    const r = await ponteSuScheda("azione", a);
    if (r && r.registro) { ponteNota(r.registro); delete r.registro; await ponteScriviStato(); }
    // (si ricorda solo com'è finita: fatta, o rifiutata col perché — i dati della risposta no)
    if (r && (r.ok || r.rifiutata)) {
      const corta = r.ok ? { ok: true, dati: { esito: r.dati && r.dati.esito === "gia" ? "gia" : "fatta" } } : { ok: false, rifiutata: true, errore: corto(r.errore, 200) };
      await ponteAzSegna(a.aid, corta).catch(() => {});
    }
    return r;
  })();
  ponteAzCorso.set(a.aid, p);
  p.finally(() => ponteAzCorso.delete(a.aid)).catch(() => {});
  return p;
}
async function ponteRisposta(s, d) {
  try {
    // La build mini: solo lettura e ristampa. Qualunque altro comando (le
    // scritture del gestionale, ma anche un comando che non conosciamo) cade
    // qui, prima di toccare una scheda. Il telefono lo sa (`solaLettura`) e
    // nasconde quei controlli, ma lo stesso comando mandato grezzo è rifiutato.
    if (ponteSolaLettura() && !PONTE_LETTURA.has(d.cmd)) return { ok: false, errore: "Questo PC è in sola lettura", solaLettura: true };
    // un altro utente nel gestionale: niente letture e niente scritture, finché il medico non riconferma sul PC
    if (pt.coppia && pt.coppia.pausa && !PONTE_IN_PAUSA.has(d.cmd)) return { ok: false, errore: PONTE_PAUSA, pausa: true };
    // (3.99.4) `__coda` lo mette SOLO la porta qui sotto: arrivato da fuori (il telefono, una pagina) non vale — un
    // ordine o una stampa salterebbero il controllo dei 30 secondi
    if ("__coda" in d) delete d.__coda;
    // (3.98.5) una scrittura della coda del telefono: i 10 minuti dalla conferma, misurati qui (ponteCodaGate) — solo
    // per le scritture nel gestionale e le stampe (PONTE_CODA_SCRITTE). Le modifiche proprie (`azione`: il posto sulla
    // mappa, «Da fare») non passano dalla porta: fino alla 3.99.3 sì, e quelle mandate dopo 10 secondi (`coda: true`)
    // erano tutte «Invio dalla coda non valido» — non arrivavano mai
    if (d.coda !== undefined && PONTE_CODA_SCRITTE.has(d.cmd)) { const no = ponteCodaGate(s, d); if (no) return no; }
    // (gli esiti controllati da meno di un minuto non valgono più dopo un comando su quel paziente: un «visto», un ordine…)
    if (d.cmd !== "esiti" && d.cmd !== "pdf" && typeof d.ep === "string") ponteEsitiVisti.delete(d.ep);
    // gli esiti con la copia: la copia non chiede niente al gestionale, nemmeno mentre un ordine lavora (il controllo sì: ponteEsitiControlla)
    if (d.cmd === "esiti" && d.copia === true) return await ponteEsitiDomanda(s, d, ponteArgomenti(d));
    // (3.90) una lettura mentre un ordine lavora sul PC: «occupato», subito (ponteOccupato)
    if (PONTE_LETTURE_MOTORE.has(d.cmd) && await ponteOccupato()) return { ok: false, occupato: true, errore: PONTE_OCCUPATO };
    if (d.cmd === "ciao") {
      // (3.98.5) l'orologio del telefono rispetto al nostro, a ogni sessione: la coda del telefono si misura con questo (ponteCodaGate)
      if (Number.isFinite(d.ora) && d.ora > 0) { s.scartoTel = Math.round(d.ora - ponteOra()); ponteSessioneSalva().catch(() => {}); }
      return { ok: true, dati: { inattivoMin: PONTE_INATTIVO / 60e3, ...(await ponteChiSono()) } };
    }
    if (d.cmd === "rinnova") return await ponteRinnova(d);
    // il medico tocca o scorre il telefono (al più uno al minuto): conta come un comando — l'orologio dei 3
    // minuti si è già spostato qui sopra (ponteComando) — e basta
    if (d.cmd === "tocco") return { ok: true };
    // (3.97.1) una modifica della coda del telefono (il posto sulla mappa, le voci di «Da fare»): una volta sola per numero
    if (d.cmd === "azione") return await ponteAzione(d);
    // (3.99.4) «Chiedi al PC»: com'è andata una scrittura della coda, dai registri — una domanda, mai la scrittura
    if (d.cmd === "esitoScrittura") return await ponteEsitoScrittura(s, d);
    if (d.cmd === "ordini") return { ok: true, dati: await ponteOrdiniTel() };
    if (d.cmd === "dispositivo") return { ok: true, dati: { ...(await ponteDispositivo()), stampanti: await ponteStampanti() } };
    // i pin «Da rivedere» (appunti-sw.js): la chiave degli appunti, e «📌» su un paziente
    if (d.cmd === "appuntiChiave") return typeof appuntiDalTel === "function" ? await appuntiDalTel(d) : { ok: false, errore: "Pin non disponibili su questo PC" };
    if (d.cmd === "pin") return typeof appuntiPinDalTel === "function" ? await appuntiPinDalTel(d) : { ok: false, errore: "Pin non disponibili su questo PC" };
    if (d.cmd === "pinApri") { const r = await ponteSuScheda("pinApri", ponteArgomenti(d)); return r && r.ok ? r : { ok: true, dati: { ep: "" } }; }
    if (d.cmd === "aggiornaValori") {
      const gen = ponteEsitiGen, a = ponteArgomenti(d), r = await ponteConLista(d, a, ponteAggiornaValori);
      ponteEsitiTieni(ponteEpDi(r, a.ep), r, gen);   // (appena riletti: un controllo che vale per un minuto)
      return await ponteOffriPdf(s, r, ponteEpDi(r, a.ep));
    }
    if (d.cmd === "ordina") {
      // Un ordine arrivato più di 30 secondi dopo il tocco (rimasto in una presa
      // morta, ritardato per strada, rimandato tardi) non si fa: il telefono l'ha
      // già dato per scaduto. `nato` è l'ora del tocco, già sull'orologio del PC.
      // (3.98.5: un ordine della coda del telefono ha passato la sua porta — ponteCodaGate: i 10 minuti, o «Invia ora»)
      const eta = ponteOra() - d.nato;
      if (!d.__coda && (!Number.isFinite(d.nato) || eta > PONTE_ORDINE_MAX || eta < -PONTE_ORDINE_MAX)) {
        ponteNota("iPhone · un ordine arrivato tardi: scaduto, non fatto");
        await ponteScriviStato();
        return { ok: false, scaduto: true, errore: "Scaduta: non inviata" };
      }
      return await ponteOrdina(d);
    }
    if (d.cmd === "ristampa") return await ponteRistampa(d);
    if (d.cmd === "anagrafica") return await ponteAnagrafica(d);
    if (d.cmd === "ordineQui") return await ponteOrdineQui(d);
    if (d.cmd === "pdf") return await ponteDaiPdf(s, d);
    // «Vedi» (immagine-sw.js): la prima immagine di uno studio, copiata dallo schermo del PC, e i suoi pezzi
    if (d.cmd === "immagine" || d.cmd === "immaginePezzo" || d.cmd === "immagineAnnulla") {
      if (typeof ponteImmagine !== "function") return { ok: false, errore: "Comando sconosciuto" };
      return d.cmd === "immagine" ? await ponteImmagine(s, d) : d.cmd === "immagineAnnulla" ? await ponteImmAnnulla(s, d) : await ponteImmPezzo(s, d);
    }
    if (d.cmd === "stampa") return await ponteStampa(s, d);
    if (d.cmd === "stampaReferto") return await ponteStampaReferto(s, d);
    // l'etichetta libera (etichetta-sw.js): stampa, quindi una scrittura — mai in PONTE_LETTURA
    if (d.cmd === "etichetta") return typeof ponteEtichetta === "function" ? await ponteEtichetta(d) : { ok: false, errore: "Etichetta non disponibile su questo PC" };
    if (d.cmd === "registrazioni") return await ponteRegistrazioni(s, d);
    if (d.cmd === "registrazione") return await ponteDaiRegistrazione(s, d);
    if (d.cmd === "registrazioneVia") return await ponteViaRegistrazione(s, d);
    if (d.cmd === "cartella") return await ponteConLista(d, ponteArgomenti(d), ponteCartella);
    if (d.cmd === "cartellaSalva") return await ponteCartellaSalva(d);
    if (d.cmd === "terapie") return await ponteConLista(d, ponteArgomenti(d), ponteTerapie);
    if (d.cmd === "terapiaCerca") return await ponteTerapiaCerca(d);
    if (d.cmd === "terapiaAggiungi") return await ponteTerapiaAggiungi(d);
    if (d.cmd === "terapiaFine") return await ponteTerapiaBasta();
    if (d.cmd === "triageLeggi") return await ponteTriageLeggi(d);
    if (d.cmd === "accetta") return await ponteAccetta(d);
    if (d.cmd === "areaApri") return await ponteAreaApri(d);
    // il QR di una stazione di stampa, inquadrato dal telefono: il PC la collega (stazione-sw.js)
    if (d.cmd === "stazioneCollega" && typeof stazioneCollega === "function") {
      const r = await stazioneCollega(d);
      // (3.87) una stazione già collegata non si sostituisce dal telefono: lo conferma il medico, qui
      if (r.conferma) ponteAvviso(`L'iPhone chiede di collegare «${corto(r.conferma.nome, 40)}» al posto di «${corto(r.conferma.prima, 40)}»: confermalo nella pagina iPhone (⋯ → iPhone)`);
      else ponteNota(r.ok ? `iPhone · stazione di stampa collegata: ${corto(r.dati.nome, 40)}` : `iPhone · stazione di stampa non collegata: ${corto(r.errore, 100)}`);
      await ponteScriviStato();
      return r;
    }
    // «Rinomina» una stazione di stampa (⋯ → Dispositivi): il nome solo su questo PC, niente nel gestionale (stazione-sw.js)
    if (d.cmd === "stazioneRinomina" && typeof stazioneRinomina === "function") {
      // (senza il numero: la stazione, se ce n'è una sola — il telefono non lo conosce, con una)
      const l = await PsaArchivio.stazioniLeggi();
      const id = typeof d.sta === "string" && /^[\w-]{1,24}$/.test(d.sta) ? d.sta : l.length === 1 ? l[0].id : "";
      const r = await stazioneRinomina(id, typeof d.nome === "string" ? d.nome.slice(0, 200) : "");
      ponteNota(r.ok ? `iPhone · stazione di stampa rinominata: ${corto(r.dati.etichetta, 40)}` : `iPhone · stazione non rinominata: ${corto(r.errore, 100)}`);
      await ponteScriviStato();
      return r;
    }
    // (3.98.5) «Rinomina» una stampante (⋯ → Dispositivi → Stampanti): un nome solo su questo PC, mai quello in Windows
    // (stazione-sw.js, stampanteRinomina) — di una stazione (`sta`) o di questo PC (senza)
    if (d.cmd === "stampanteRinomina" && typeof stampanteRinomina === "function") {
      const sta = typeof d.sta === "string" && /^[\w-]{1,24}$/.test(d.sta) ? d.sta : "";
      if (typeof d.sta === "string" && d.sta && !sta) return { ok: false, errore: "Questa stazione non è collegata a questo PC" };
      const r = await stampanteRinomina({ sta, tipo: d.tipo, stampante: typeof d.stampante === "string" ? d.stampante.slice(0, 120) : "", nome: typeof d.nome === "string" ? d.nome.slice(0, 200) : "" });
      // (il Registro: il nome vero)
      ponteNota(r.ok ? `iPhone · stampante rinominata: ${corto(r.dati.stampante, 60)}${r.dati.alias ? ` → «${corto(r.dati.alias, 40)}»` : " (via il nome dato)"}` : `iPhone · stampante non rinominata: ${corto(r.errore, 100)}`);
      await ponteScriviStato();
      return r;
    }
    // (3.96.8) «Dimentica» una stazione di stampa (⋯ → Dispositivi): come «Scollega» nelle Impostazioni (stazione-sw.js)
    if (d.cmd === "stazioneScollega" && typeof stmScollega === "function") return await ponteStazioneScollega(d);
    if (["pazienti", "mappa", "eo", "triage", "esiti", "richieste", "ristampe", "nota", "promemoria", "fatto", "dfAggiungi", "dfSpunta", "dfTogli", "posto", "visto"].includes(d.cmd)) {
      const a = ponteArgomenti(d);
      const r = d.cmd === "esiti" ? await ponteConLista(d, a, (x) => ponteSuScheda("esiti", x)) : await ponteSuScheda(d.cmd, a);
      if (r.registro) { ponteNota(r.registro); delete r.registro; await ponteScriviStato(); }
      if (d.cmd === "richieste" && r.ok && r.dati) r.dati.stampa = await ponteStampaDove();
      return d.cmd === "esiti" ? await ponteOffriPdf(s, r, ponteEpDi(r, a.ep)) : r;
    }
    return { ok: false, errore: "Comando sconosciuto" };
  } catch (e) {
    if (typeof segnaErrore === "function") segnaErrore("ponte", { comando: String(d && d.cmd || "").slice(0, 30), messaggio: corto(e && e.message || e, 120) });
    return { ok: false, errore: PONTE_ERRORE_SW };   // il tecnico sta già nel Registro (segnaErrore)
  }
}

// ---------------------------------------------------- gli esiti: prima la copia, poi il controllo
// Il telefono chiede gli esiti con `copia`: se il PC ha già qualcosa di quel paziente (la scheda clinica, i
// testi dei referti di questo episodio, i PDF salvati) la risposta parte SUBITO da lì (ponteEsitiCopia, nella
// scheda: nessuna richiesta al gestionale), segnata come copia con la sua ora; poi, dietro, il controllo di
// sempre (ponteEsiti: la pagina del paziente) e il suo esito al telefono con un evento «esiti»: «fatto» con
// gli esiti controllati (che sostituiscono la copia; se dicono `leggi`, il telefono fa partire la lettura),
// «fallito» (la copia resta, «non ho potuto controllare»), «via» (il paziente non c'è più, un altro episodio:
// il telefono butta la copia). Niente di salvato: la strada di sempre. Un controllo di meno di un minuto fa
// (una domanda di prima, o «Aggiorna i valori») si riusa: nessuna nuova richiesta.
const PONTE_ESITI_RIUSO = 60e3;
const ponteEsitiVisti = new Map();   // ep → { ts, r }: gli esiti controllati (com'erano PRIMA di ponteOffriPdf), in memoria
// («Dimentica i dati…» e il logout del gestionale, ponteAzzera, la svuotano e avanzano `ponteEsitiGen`: un
// controllo partito prima e finito dopo non si tiene — gli esiti di prima non si ridanno a nessuno)
let ponteEsitiGen = 0;
function ponteEsitiTieni(ep, r, gen = ponteEsitiGen) {
  if (!ep || !r || !r.ok || !r.dati || gen !== ponteEsitiGen) return;
  ponteEsitiVisti.set(ep, { ts: ponteOra(), r: JSON.parse(JSON.stringify(r)) });
  while (ponteEsitiVisti.size > 30) ponteEsitiVisti.delete(ponteEsitiVisti.keys().next().value);
}
function ponteEsitiRiuso(ep) {
  const x = ep ? ponteEsitiVisti.get(ep) : null;
  if (!x) return null;
  if (!(ponteOra() - x.ts < PONTE_ESITI_RIUSO && ponteOra() >= x.ts)) { ponteEsitiVisti.delete(ep); return null; }
  const r = JSON.parse(JSON.stringify(x.r));
  r.dati.controllato = x.ts;
  return r;
}
// la strada di sempre: la pagina del paziente, poi i PDF e gli studi per questa sessione
async function ponteEsitiPieni(s, d, a) {
  const gen = ponteEsitiGen;
  const r = await ponteConLista(d, a, (x) => ponteSuScheda("esiti", x));
  if (r.registro) { ponteNota(r.registro); delete r.registro; await ponteScriviStato(); }
  const ep = ponteEpDi(r, a.ep);
  // (chi il PC conosce solo dalla smart non si tiene: niente di controllato, e il tocco dopo una domanda da sé
  // deve arrivare a ponteConLista — se no la lista dell'area non si legge mai, per un minuto)
  if (r && r.ok && r.dati) { r.dati.controllato = ponteOra(); if (!r.dati.smart) ponteEsitiTieni(ep, r, gen); }
  return await ponteOffriPdf(s, r, ep);
}
async function ponteEsitiDomanda(s, d, a) {
  const gia = ponteEsitiRiuso(a.ep);
  if (gia) return await ponteOffriPdf(s, gia, a.ep);   // (controllato da meno di un minuto: quello)
  const { copia, ...senza } = a;
  const c = await ponteSuScheda("esiti", a);
  if (c && !c.ok && c.via) return c;   // (non c'è più, è dimesso: il telefono butta la copia)
  if (!c || !c.ok || !c.dati || !(Number(c.dati.copia) > 0)) {
    if (await ponteOccupato()) return { ok: false, occupato: true, errore: PONTE_OCCUPATO };
    return await ponteEsitiPieni(s, d, senza);   // niente di salvato: la strada di sempre
  }
  if (c.registro) { ponteNota(c.registro); delete c.registro; await ponteScriviStato(); }
  const r = await ponteOffriPdf(s, c, a.ep);
  // (il controllo dopo che la risposta è partita: un giro di setTimeout, mai prima)
  setTimeout(() => { ponteEsitiControlla(s, d, senza).catch(() => {}); }, 0);
  return r;
}
let ponteEsitiInControllo = new Map();   // ep → promessa: lo stesso paziente controllato una volta sola
function ponteEsitiControlla(s, d, a) {
  if (ponteEsitiInControllo.has(a.ep)) return ponteEsitiInControllo.get(a.ep);
  const p = (async () => {
    let r;
    try { r = (await ponteOccupato()) ? { ok: false, occupato: true, errore: PONTE_OCCUPATO } : await ponteEsitiPieni(s, { ...d, auto: true }, a); }
    catch (e) { r = { ok: false, errore: corto(e && e.message || e, 120) }; }
    const esito = r && r.ok && r.dati ? "fatto" : r && (r.via || r.dimesso) ? "via" : "fallito";
    await ponteInvia(s, { evento: "esiti", ep: a.ep, esito, ...(esito === "fatto" ? { dati: r.dati } : { errore: corto((r && r.errore) || "", 120) }) }).catch(() => {});
  })().finally(() => ponteEsitiInControllo.delete(a.ep));
  ponteEsitiInControllo.set(a.ep, p);
  return p;
}

// I PDF dei referti salvati sul PC (la stessa copia che apre il visore del
// pannello: storage.local «ref:<id>», solo per l'episodio sotto cui è stata
// salvata). Il telefono li chiede a pezzi, dentro la stessa sessione cifrata:
// una risposta per pezzo, ognuna sotto il limite del ripetitore. Si offrono
// solo i referti che il pannello segna `pdf: true` — una copia salvata per
// questo episodio, non segnata come di un altro paziente (la lettura è dove lo
// si scopre: quella copia viene tolta, e comunque ogni pezzo la rilegge); vale
// anche per una TC o una visita, di cui il testo non si legge —, e si danno
// solo quelli offerti in questa sessione.
const PONTE_PDF_MAX = 15e6;                  // oltre, «aprilo sul PC»
const PONTE_PDF_PEZZO = 4 * 130000;          // caratteri base64 per risposta (≈ 390 KB): multiplo di 4
// (solo una copia di cui si è guardato di chi è, e non è di un altro paziente: `chi`, bg.js chiRef)
async function ponteCopia(ep, id) {
  if (!ep || typeof id !== "string") return null;
  const hit = (await chrome.storage.local.get(KEY(id)))[KEY(id)];
  if (!hit || typeof hit.data !== "string" || !/^JVBERi/.test(hit.data) || String(hit.ep || "") !== String(ep)) return null;
  if (hit.chi !== "ok" && hit.chi !== "nv") return null;
  if (Date.now() - (hit.ts || 0) > REF_TTL) return null;
  return hit.data;
}
const ponteMisura = (b) => Math.floor(b.length * 3 / 4) - (b.endsWith("==") ? 2 : b.endsWith("=") ? 1 : 0);
async function ponteOffriPdf(s, r, ep) {
  // (gli studi da guardare: il numero dello studio diventa un gettone — immagine-sw.js; senza, al telefono non vanno)
  if (r && r.dati && "immagini" in r.dati) {
    if (typeof ponteOffriImmagini === "function") await ponteOffriImmagini(s, r, ep).catch(() => { delete r.dati.immagini; });
    else delete r.dati.immagini;
  }
  if (!r || !r.ok || !r.dati || !Array.isArray(r.dati.referti)) return r;
  s.pdf = s.pdf || new Set();
  for (const x of r.dati.referti) {
    if (!x || typeof x.id !== "string") continue;
    const offri = x.pdf === true;   // il pannello: c'è la copia, e non è di un altro paziente
    delete x.pdf;
    if (!offri) continue;
    const b = await ponteCopia(ep, x.id).catch(() => null);
    if (!b) continue;
    s.pdf.add(ep + "|" + x.id);
    x.pdf = ponteMisura(b);
  }
  return r;
}
async function ponteDaiPdf(s, d) {
  const ep = typeof d.ep === "string" ? d.ep : "", id = typeof d.ref === "string" ? d.ref : "";
  if (!Number.isSafeInteger(d.i) || d.i < 0 || !s.pdf || !s.pdf.has(ep + "|" + id)) return { ok: false, errore: "Referto non disponibile: riapri gli esiti" };
  const b = await ponteCopia(ep, id);
  if (!b) return { ok: false, errore: "Il PDF non è più sul PC" };
  const size = ponteMisura(b), n = Math.ceil(b.length / PONTE_PDF_PEZZO);
  if (size > PONTE_PDF_MAX) return { ok: false, errore: "PDF troppo grande: aprilo sul PC" };
  if (d.i >= n) return { ok: false, errore: "Il PDF non è più sul PC" };
  if (d.i === 0) { ponteNota("iPhone · un referto PDF aperto sul telefono"); await ponteScriviStato(); }
  return { ok: true, dati: { size, n, i: d.i, b: b.slice(d.i * PONTE_PDF_PEZZO, (d.i + 1) * PONTE_PDF_PEZZO) } };
}

// Le registrazioni (registra.js, ⋯ → Registrazioni): gli zip salvati su
// questo PC, già anonimizzati e controllati. Il telefono ne vede l'elenco —
// niente pazienti: il nome dello zip, quando, quanto, a mano o automatica e
// perché, il controllo —, li scarica a pezzi come i PDF dei referti (una
// risposta per pezzo, ~390 KB, dentro la stessa sessione cifrata) e li
// cancella, sul PC. Si danno e si cancellano solo quelli elencati in questa
// sessione. Ogni comando va nel registro del ponte.
const PONTE_ZIP_MAX = 100 * 1024 * 1024;     // oltre, «scaricala sul PC» (un telefono tiene lo zip in memoria)
async function ponteRegistrazioni(s, d) {
  if (typeof regElenco !== "function") return { ok: false, errore: "Sul PC il registratore non c'è" };
  const l = await regElenco(false);
  s.zip = new Set(l.map((z) => z.id));
  if (!d.auto) { ponteNota(`iPhone · elenco delle registrazioni (${l.length})`); await ponteScriviStato(); }
  return { ok: true, dati: l.map((z) => ({ ...z, troppo: z.byte > PONTE_ZIP_MAX })) };
}
async function ponteDaiRegistrazione(s, d) {
  const id = typeof d.zip === "string" ? d.zip : "";   // (non «id»: quello è il numero del messaggio)
  if (!Number.isSafeInteger(d.i) || d.i < 0 || !s.zip || !s.zip.has(id)) return { ok: false, errore: "Registrazione non disponibile: riapri l'elenco" };
  const p = await regPezzo(id, d.i, PONTE_PDF_PEZZO / 4 * 3);
  if (!p) return { ok: false, errore: "La registrazione non è più sul PC" };
  if (p.size > PONTE_ZIP_MAX) return { ok: false, errore: "Troppo grande per il telefono: scaricala sul PC" };
  if (d.i === 0) { ponteNota(`iPhone · registrazione ${corto(p.nome, 80)} scaricata sul telefono`); await ponteScriviStato(); }
  return { ok: true, dati: { size: p.size, n: p.n, i: p.i, b: p.b } };
}
async function ponteViaRegistrazione(s, d) {
  const id = typeof d.zip === "string" ? d.zip : "";
  // «Cancella tutto»: quelle che il telefono ha in elenco (una nata intanto resta), una per una
  if (id === "*") {
    if (!s.zip) return { ok: false, errore: "Registrazione non disponibile: riapri l'elenco" };
    let n = 0;
    for (const x of [...s.zip]) { if (await regZipVia(x)) n++; s.zip.delete(x); }
    ponteNota(`iPhone · ${n} registrazioni cancellate dal PC`);
    await ponteScriviStato();
    return { ok: true, dati: { id, n } };
  }
  if (!s.zip || !s.zip.has(id)) return { ok: false, errore: "Registrazione non disponibile: riapri l'elenco" };
  const z = await regZipVia(id);
  s.zip.delete(id);
  ponteNota(z ? `iPhone · registrazione ${corto(z.nome, 80)} cancellata dal PC` : "iPhone · una registrazione già cancellata");
  await ponteScriviStato();
  return { ok: true, dati: { id, gia: !z } };
}

// Un PDF dall'iPhone da stampare qui, sull'A4 (⋯ → «Stampa PDF»): arriva a
// pezzi dentro la sessione cifrata, come i referti ma al contrario (`stampa`:
// rid, i, n, size, b). Si ricompone in memoria — solo qui, solo per questa
// sessione —, si controlla (la misura, «%PDF», 15 MB al massimo) e va al
// motore della stampa senza dialogo di bg.js (stampaDalTel): lo stesso
// giornale, una richiesta (rid) una stampa. Senza la stampa automatica, no:
// davanti al PC può non esserci nessuno. Il telefono sente com'è andata con
// le parole del motore; il registro del ponte lo annota.
const PONTE_STAMPA_ATTESA = 110e3;   // l'aiutante di stampa risponde entro 90 secondi
async function ponteStampa(s, d) {
  const male = { ok: false, errore: "PDF non arrivato bene: riprova" };
  const rid = typeof d.rid === "string" && /^[\w-]{8,24}$/.test(d.rid) ? d.rid : "";
  const { i, n, size, b } = d;
  if (!rid || ![i, n, size].every(Number.isSafeInteger) || i < 0 || n < 1 || n > 64 || i >= n || size < 1 || typeof b !== "string") return male;
  const no = (errore) => { s.stampe.delete(rid); ponteNota(`PDF dall'iPhone rifiutato: ${errore}`); ponteScriviStato(); return { ok: false, errore }; };
  s.stampe = s.stampe || new Map();
  if (i === 0) {
    // già chiesta (la risposta si era persa): com'è andata, e niente seconda stampa
    if (await stampaTelVista(rid)) { const { nota, ...p } = ponteStampaParole(await ponteStampaEsito(rid, 0)); return { ok: true, dati: p }; }
    // (3.98.5) …anche dopo un riavvio di Chrome (ponte.scritte, «pdf:» e il suo numero): stampata, «già stampata»; a metà, non si sa
    const dura = await ponteScritte.leggi("pdf:" + rid).catch(() => null);
    if (dura && dura.fase === "fatto" && dura.r && dura.r.ok) return { ok: true, gia: true, dati: { tono: "ok", titolo: "Già mandato a stampare", testo: "questo PDF era già partito: niente stampato di nuovo" } };
    if (dura && dura.fase === "corso") return { ok: false, incerto: true, errore: ponteNonSo("la stampa", true) };
    if (size > PONTE_PDF_MAX) return no("PDF troppo grande: oltre 15 MB");
    let testa = "";
    try { testa = atob(b.slice(0, 8)); } catch { /* sotto */ }
    if (!testa.startsWith("%PDF")) return no("Non è un PDF: niente stampato");
    // dove: questo PC (la sua stampa automatica) o la stazione di stampa collegata (Infermeria)
    const dest = d.dest === "stazione" ? "stazione" : "qui", v = ponteArgomenti(d);
    if (dest === "stazione") { if (!(await ponteStampaDove()).stazione) return no("Nessuna stazione di stampa collegata a questo PC"); }
    else if (!(await stampaScelte())) return no("Sul PC la stampa automatica non è impostata");
    const piu = await ponteVerso(v);
    if (piu) return no(piu);
    s.stampe.clear();   // una alla volta
    s.stampe.set(rid, { n, size, parti: [], lun: 0, dest, sta: v.sta || "" });
  }
  const c = s.stampe.get(rid);
  if (!c || c.n !== n || c.size !== size || c.parti.length !== i || b.length > PONTE_PDF_PEZZO || (i < n - 1 && b.length % 4)
    || !/^[A-Za-z0-9+/]*={0,2}$/.test(b) || (c.lun += b.length) > Math.ceil(PONTE_PDF_MAX / 3) * 4) { s.stampe.delete(rid); return male; }
  c.parti.push(b);
  if (i < n - 1) return { ok: true, dati: { i } };
  s.stampe.delete(rid);
  const pdf = c.parti.join("");
  c.parti = null;
  if (ponteMisura(pdf) !== size) return male;
  try { await ponteScritte.scrivi("pdf:" + rid, { fase: "corso", r: null }); } catch { return { ok: false, errore: "Il PC non riesce ad annotarlo: niente stampato" }; }
  const r = await stampaDalTel(rid, pdf, c.dest, undefined, null, c.sta);
  await ponteScritte.scrivi("pdf:" + rid, { fase: "fatto", r: { ok: !!r.ok } }).catch(() => {});
  if (!r.ok) return no(corto(r.why, 120));
  const rec = await ponteStampaEsito(rid, PONTE_STAMPA_ATTESA);
  const { nota, ...p } = ponteStampaParole(rec);
  if (!r.gia && nota) { ponteNota(nota); await ponteScriviStato(); }
  return { ok: true, dati: p };
}
// «🖨️» accanto a un referto PDF (Esiti): il PC stampa la SUA copia salvata, la
// stessa che il telefono può aprire — solo un referto offerto in questa sessione
// (cioè di quel paziente: `s.pdf`), mai un file mandato dal telefono. Stesse
// regole di `stampa` per la destinazione, stesso motore e giornale (una
// richiesta, una stampa: rimandata, dice com'è andata e non rifà). Il registro
// non porta testo del paziente.
async function ponteStampaReferto(s, d) {
  const rid = typeof d.rid === "string" && /^[\w-]{8,24}$/.test(d.rid) ? d.rid : "";
  const ep = typeof d.ep === "string" && /^[\w.-]{1,40}$/.test(d.ep) ? d.ep : "", ref = typeof d.ref === "string" && /^[\w-]{1,80}$/.test(d.ref) ? d.ref : "";
  const no = (errore) => { ponteNota(`iPhone · un referto non stampato: ${errore}`); ponteScriviStato(); return { ok: false, errore }; };
  if (!rid || !ep || !ref) return { ok: false, errore: "Referto non disponibile: riapri gli esiti" };
  // già chiesta (la risposta si era persa): com'è andata, e niente seconda stampa
  if (await stampaTelVista(rid)) { const { nota, ...p } = ponteStampaParole(await ponteStampaEsito(rid, 0)); return { ok: true, dati: p }; }
  if (!s.pdf || !s.pdf.has(ep + "|" + ref)) return no("Referto non disponibile: riapri gli esiti");
  const dest = d.dest === "stazione" ? "stazione" : "qui", v = ponteArgomenti(d);
  if (dest === "stazione") { if (!(await ponteStampaDove()).stazione) return no("Nessuna stazione di stampa collegata a questo PC"); }
  else if (!(await stampaScelte())) return no("Sul PC la stampa automatica non è impostata");
  const piu = await ponteVerso(v);
  if (piu) return no(piu);
  const b = await ponteCopia(ep, ref);
  if (!b) return no("Il PDF non è più sul PC");
  if (ponteMisura(b) > PONTE_PDF_MAX) return no("PDF troppo grande: oltre 15 MB");
  const r = await stampaDalTel(rid, b, dest, "Referto dall'iPhone", null, v.sta);
  if (!r.ok) return no(corto(r.why, 120));
  const rec = await ponteStampaEsito(rid, PONTE_STAMPA_ATTESA);
  const { nota, ...p } = ponteStampaParole(rec);
  if (!r.gia && nota) { ponteNota(nota); await ponteScriviStato(); }
  return { ok: true, dati: p };
}
// il foglio nel giornale delle stampe (bg.js), appena non si stampa più — o dopo `attesa`
async function ponteStampaEsito(rid, attesa) {
  const id = "pdftel" + rid, t0 = ponteOra();
  for (;;) {
    const rec = (await ordLeggi()).find((x) => x.id === id) || null;
    if (!rec || rec.stato !== "stampo" || ponteOra() - t0 >= attesa) return rec;
    await attendi(400);
  }
}
// com'è andata, con le parole del motore (`pubblico`): «Stampato su …», «Mandato a …» (in ambra), l'errore
function ponteStampaParole(rec) {
  const f = (rec && rec.fogli && rec.fogli[0]) || {}, p = (rec && rec.pubblico) || {};
  const dove = corto(f.stampante, 80) || "la stampante";
  const testo = [p.testo, p.dettaglio].filter(Boolean).join(" · ");
  if (!rec) return { fine: true, tono: "warn", titolo: "Già mandato al PC", testo: "guarda la stampante prima di rifarlo", nota: "" };
  // (un referto: il registro dice «un referto», mai il paziente)
  const rf = rec.paziente === "Referto dall'iPhone", chi = rf ? "iPhone · un referto" : "PDF dall'iPhone";
  if (rec.stato === "stampo") return { fine: true, tono: "run", titolo: rec.dest === "stazione" ? `Stampo in ${dove}…` : "Stampo sul PC…", testo: `guarda ${dove}`, nota: `${chi}: la stampa tarda` };
  if (f.stato === "stampato") return { fine: true, tono: "ok", titolo: p.titolo, testo, nota: `${chi} stampato su ${dove}` };
  if (f.stato === "mandato") return { fine: true, tono: "warn", titolo: p.titolo, testo, nota: `${chi} mandato a ${dove}` };
  if (f.stato === "sconosciuto") return { fine: true, tono: "warn", titolo: p.titolo, testo, nota: `${chi}: esito della stampa sconosciuto (${dove})` };
  const why = corto(f.why || rec.interrotta || p.testo, 200);
  // (3.98.5) al telefono il nome che il medico ha dato alla stampante, col nome vero tra parentesi; nel Registro il nome vero
  const vedi = typeof stVedi === "function" ? stVedi(why, rec.fogli) : why;
  return { fine: true, tono: "err", titolo: rf ? "Referto NON stampato" : "PDF NON stampato", testo: corto(vedi, 280), nota: `${chi} NON stampato: ${why}` };
}

// Con il catalogo, dove vanno i fogli: la stazione collegata (il suo nome) e
// la scelta del PC, che il telefono propone e si può cambiare per un ordine.
// (`auto`: questo PC stampa da solo, con l'aiutante — se no il telefono spegne
// Ristampa, 🖨️ e Stampa PDF verso il PC, e dice perché, prima del tocco)
// Con due o più stazioni anche `stazioni` (il numero e il nome di ognuna) e `doveSta` (quella scelta sul PC): il
// telefono le mostra tutte e manda il numero (`sta`). `stazione` e `dove`: per un telefono di prima, com'era —
// la stazione scelta sul PC (o la prima).
// La scelta e il suo nome li decide PsaArchivio.staDecidi (archivio.js), la stessa del pannello: qui si mettono
// nelle parole del catalogo, com'erano.
async function ponteStampaDove() {
  const sc = await staDecidiOra(), l = sc.tutte;
  const auto = !!(await stampaScelte().catch(() => null));
  // (la misura dell'etichetta libera: il telefono impagina l'anteprima su questa, il PC il PDF)
  const eti = typeof etichettaMisura === "function" ? { eti: await etichettaMisura().catch(() => null) } : {};
  // (`anag`: questo PC stampa l'etichetta anagrafica dal telefono — uno più vecchio non lo dice, e il telefono chiede di aggiornarlo)
  // (3.98.5) le stampanti di questo PC e di ogni stazione, come si mostrano: «Sala rossa etichette (Zebra ZD421)»
  const nomi = (n) => (n ? { ...(n.etichette ? { etichette: PsaArchivio.stMostra(n.etichette.nome, n.etichette.alias) } : {}), ...(n.a4 ? { a4: PsaArchivio.stMostra(n.a4.nome, n.a4.alias) } : {}) } : null);
  const qui = nomi(sc.stampanti), suNomi = (c) => { const n = nomi(c.stampanti); return n && (n.etichette || n.a4) ? { stampanti: n } : {}; };
  const quiNomi = qui && (qui.etichette || qui.a4) ? { stampanti: qui } : {};
  if (!l.length) return { stazione: "", auto, anag: true, ...eti, ...quiNomi };
  // (con più: chi risponde adesso, e fra quanto si toglie da sola — `fra`, non l'ora: l'orologio del telefono non è questo)
  const piu = l.length > 1 ? { stazioni: l.map((c) => ({ id: c.id, nome: corto(c.etichetta, 40), presente: c.presente, ...(Number.isFinite(c.fino) ? { fra: Math.max(0, c.fino - Date.now()) } : {}), ...suNomi(c) })),
    doveSta: sc.sta } : {};
  const una = l.length === 1 && suNomi(l[0]).stampanti ? { stazioneStampanti: suNomi(l[0]).stampanti } : {};
  return { stazione: corto(sc.nome, 40), dove: sc.dest, auto, anag: true, ...eti, ...piu, ...quiNomi, ...una };
}
// Dove stampano i fogli di un comando del telefono (`a`, da ponteArgomenti): con «stazione», QUALE (`a.sta`). Un
// telefono di prima non lo dice: con una stazione sola è quella; con più, no — niente stampato (non si indovina).
const PONTE_PIU_STAZIONI = "Più stazioni sul PC: chiudi e riapri l'app del telefono. Niente stampato";
async function ponteVerso(a) {
  if (a.dest !== "stazione") { delete a.sta; return ""; }
  if (a.sta) return "";
  const l = await PsaArchivio.stazioniLeggi();
  if (l.length === 1) a.sta = l[0].id;
  return l.length > 1 ? PONTE_PIU_STAZIONI : "";
}

// L'ordine. Il numero lo fa il telefono quando arma «Conferma» (oid): la
// stessa conferma rimandata — la risposta si era persa — è lo stesso ordine,
// e bg.js lo manda una volta sola (ordiniVisti). Finché una scheda lo prepara
// il telefono lo vede «in preparazione»; se la scheda tarda oltre l'attesa ma
// l'ordine nasce lo stesso, il telefono lo vede nascere.
async function ponteOrdina(d) {
  if (typeof d.oid !== "string" || !/^[\w-]{8,24}$/.test(d.oid)) return { ok: false, errore: "Ordine senza numero: ricarica il pannello sul telefono" };
  const a = { ...ponteArgomenti(d), id: "tel" + d.oid };
  const piu = await ponteVerso(a);
  if (piu) return { ok: false, errore: piu };
  // (gli ordini di questo tocco: uno per erogatore di laboratorio — …l, …l2 — e …r per la radiologia)
  const suoi = (l) => l.filter((m) => typeof m.id === "string" && m.id.startsWith(a.id) && /^(l\d*|r)$/.test(m.id.slice(a.id.length)));
  const gia = pt.inVolo.get(a.id);
  if (gia) return { ok: true, dati: { ordini: [gia] } };
  const sp = { id: a.id, ep: a.ep || "", paziente: "", n: (a.esami || []).length, ts: ponteOra(), stato: "invio", tono: "run",
    titolo: "In preparazione", testo: "Il PC prepara l'ordine", dettaglio: "", fine: false, segnaposto: true };
  pt.inVolo.set(a.id, sp);
  let r;
  try { r = await ponteSuScheda("ordina", a); } finally { pt.inVolo.delete(a.id); }
  if (r.registro) { ponteNota(r.registro); delete r.registro; await ponteScriviStato(); }
  await ponteSegnaOrdini(r.ok ? r.dati.ordini || [] : []);
  const nati = suoi(await ponteOrdiniMemo());
  if (r.ok || nati.length) return { ok: true, dati: { ...(r.ok ? r.dati : {}), ordini: nati.length ? nati : r.dati.ordini } };
  // non partito, o non si sa: la sua carta (se il telefono l'aveva) lo dice
  // (le tre parole di un ordine finito: bg.js, CONFERMATA / DA_CONTROLLARE / NON_PARTITA)
  ponteInvia(pt.sessione, { evento: "ordine", ordine: { ...sp, tono: r.incerto ? "warn" : "err", titolo: r.incerto ? DA_CONTROLLARE : NON_PARTITA,
    testo: r.incerto ? GUARDA : "niente inviato: riprova", dettaglio: corto(r.errore || "", 240), fine: true } });
  return r;
}

// «Stampa sul PC» sulla carta di un ordine del telefono la cui stazione di
// stampa non risponde: lo stesso tocco di «Stampa qui» sulla striscia del PC
// (ordQui, bg.js) — il tocco è il consenso, mai una stampa da sola; un ordine
// che stampa già qui, o già stampato, non si rifà. Solo un ordine del telefono.
async function ponteOrdineQui(d) {
  // (3.98.5) il numero dell'ordine è `ord`: `id` è il numero del messaggio (la presa lo vuole intero), e il telefono che
  // mandava `{ id }` se lo vedeva sovrascritto — il comando non arrivava mai. Un telefono di prima: niente di diverso.
  const v = typeof d.ord === "string" ? d.ord : d.id;
  const id = typeof v === "string" && /^tel[\w-]{8,40}$/.test(v) ? v : "";
  if (!id || !(await ponteOrdiniMemo()).some((m) => m.id === id)) return { ok: false, errore: "Ordine non trovato sul PC" };
  const r = await ordQui(id, { daTel: true });
  ponteNota(r.ok ? "iPhone · «Stampa sul PC» per un ordine della stazione" : `iPhone · «Stampa sul PC» non riuscita: ${corto(r.errore || "", 80)}`);
  await ponteScriviStato();
  return r.ok ? { ok: true, dati: { cambiata: !!r.cambiata } } : { ok: false, errore: r.errore || "Stampa non partita" };
}

// «Ristampa» di una richiesta già sulla pagina del paziente (Richieste fatte):
// le sue etichette e il suo foglio, dove dice il telefono (`dest`), col giro
// dei fogli di un ordine — stesso giornale, stesse parole, «Infermeria non
// risponde». Il numero lo fa il telefono (`oid`): rimandata, è la stessa; una
// scheda che tace non si rifà (PONTE_UNA_VOLTA). Si guarda passare come un
// ordine (ponteSegnaOrdini), ma l'id non è «tel…»: non ha né un quesito né esami.
async function ponteRistampa(d) {
  return ponteStampaTel(d, "ristampa", "Ristampa", (a) => (!a.ep || !a.rid ? "Ristampa senza richiesta: riapri l'elenco" : ""));
}
// L'etichetta anagrafica del paziente, `n` copie (scelte sul telefono, non a tocchi): come una ristampa — il
// suo numero (`oid`, e `rq`), i 30 secondi, una scheda sola —; il link e la stampa li fa la scheda (ponteAnagrafica
// in 75-ponte.js: il «Stampa Bracciale» di QUESTO episodio, la stampa del bottone del pannello).
const PONTE_ANAG_MAX = 10;   // (COPIE_MAX del pannello: la scheda lo riguarda con il suo)
async function ponteAnagrafica(d) {
  return ponteStampaTel(d, "anagrafica", "Etichetta anagrafica", (a) => (!a.ep ? "Etichetta anagrafica senza paziente: riapri il paziente"
    : !Number.isInteger(a.n) || a.n < 1 || a.n > PONTE_ANAG_MAX ? `Quante etichette: da 1 a ${PONTE_ANAG_MAX}. Niente stampato` : ""), { n: d.n });
}
async function ponteStampaTel(d, cmd, nome, manca, piu = {}) {
  if (typeof d.oid !== "string" || !/^[\w-]{8,24}$/.test(d.oid)) return { ok: false, errore: `${nome} senza numero: ricarica il pannello sul telefono` };
  // (come un ordine: arrivata più di 30 secondi dopo il tocco — una presa morta, un ritardo — non si fa)
  const eta = ponteOra() - d.nato;
  if (!d.__coda && (!Number.isFinite(d.nato) || eta > PONTE_ORDINE_MAX || eta < -PONTE_ORDINE_MAX)) return { ok: false, scaduto: true, errore: "Scaduta: non inviata" };
  const a = { ...ponteArgomenti(d), ...piu, id: cmd.slice(0, 3) + d.oid + "x" };   // (ris…x, ana…x; la x: un id che finisce per «r» sarebbe una radiologia)
  const no = manca(a) || await ponteVerso(a);
  if (no) return { ok: false, errore: no };
  const r = await ponteSuScheda(cmd, a);
  if (r.registro) { ponteNota(r.registro); delete r.registro; await ponteScriviStato(); }
  if (!r.ok) return r;
  await ponteSegnaOrdini(r.dati.ordini || []);
  const ids = new Set(r.dati.ordini.map((o) => o.id));
  const nati = (await ponteOrdiniMemo()).filter((m) => ids.has(m.id));
  return { ok: true, dati: { ordini: nati.length ? nati : r.dati.ordini } };
}

// Le schede del gestionale che possono eseguire: non quelle di un ordine o
// dei valori in sottofondo; prima quella davanti al medico.
async function ponteSchede() {
  const lavoro = new Set((await ordLeggi()).filter((x) => x.worker != null).map((x) => x.worker));
  for (const id of Object.keys(await ponteValoriTutti())) lavoro.add(Number(id));
  for (const id of Object.keys(await ponteCartelleTutte())) lavoro.add(Number(id));
  for (const id of Object.keys(await ponteTerapieTutte())) lavoro.add(Number(id));
  for (const id of Object.keys(await ponteAccetteTutte())) lavoro.add(Number(id));
  for (const id of Object.keys(await ponteListeTutte())) lavoro.add(Number(id));
  const tutte = (await chrome.tabs.query({}).catch(() => [])).filter((t) => sulGestionale(t.url) && !t.discarded && !lavoro.has(t.id));
  const win = await chrome.windows.getLastFocused().catch(() => null);
  const peso = (t) => (t.active ? 2 : 0) + (win && t.windowId === win.id ? 1 : 0);
  return tutte.sort((a, b) => peso(b) - peso(a) || (b.lastAccessed || 0) - (a.lastAccessed || 0));
}
// Una scheda che tace oltre l'attesa può star lavorando ancora: la risposta
// è «incerto» (per un ordine: non si sa se è partito), mai un no. Un ordine o
// un promemoria non si rimanda alla scheda dopo: quella di prima può averlo
// fatto, e sarebbero due.
const PONTE_UNA_VOLTA = new Set(["ordina", "ristampa", "anagrafica", "promemoria", "dfAggiungi"]);
const PONTE_AGGIORNATA_MS = 12 * 3600e3;   // dopo un aggiornamento, le schede ancora da ricaricare (un turno)
async function ponteSuScheda(cmd, args) {
  const tempo = PONTE_ATTESA[cmd] || PONTE_ATTESA.altro;
  const schede = await ponteSchede();
  if (!schede.length) return { ok: false, errore: "Apri il gestionale sul PC", senzaGestionale: true };
  const no = new Set();
  for (const t of schede) {
    const r = await Promise.race([chrome.tabs.sendMessage(t.id, { t: "ponteEsegui", cmd, args }).catch(() => null), attendi(tempo, { no: "tempo" })]);
    if (r && !r.no) return r;
    no.add(r ? r.no : "assente");
    if (no.has("tempo") && PONTE_UNA_VOLTA.has(cmd)) break;
  }
  const incerto = no.has("tempo") ? { incerto: true } : {};
  if (incerto.incerto && (cmd === "promemoria" || cmd === "dfAggiungi")) return { ok: false, errore: "Il gestionale sul PC tarda: guarda i promemoria prima di rifarlo", incerto: true };
  if (no.has("login")) return { ok: false, errore: "Gestionale da riaprire: sul PC la sessione è scaduta", sessione: true, ...incerto };
  // (3.98.5 `nonAdesso`: niente fatto, e si può rifare — la coda del telefono la rimanda più tardi)
  if (no.has("pannello") && !incerto.incerto) return { ok: false, nonAdesso: true, errore: "Sul PC apri la lista del pronto soccorso o un paziente, nel gestionale" };
  // Nessuna scheda risponde, e PS Assist si è aggiornato da poco (aggiorna.js): nelle schede aperte
  // prima c'è il pannello vecchio, che non parla più con l'estensione finché la pagina non si ricarica.
  if ([...no].every((x) => x === "assente")) {
    const u = (await chrome.storage.local.get(PONTE_K.aggiornaUltima).catch(() => ({})))[PONTE_K.aggiornaUltima];
    if (u && ponteOra() - (u.quando || 0) < PONTE_AGGIORNATA_MS) {
      return { ok: false, nonAdesso: true, errore: ponteSolaLettura() ? "PS Assist si è aggiornato: sul PC ricarica la pagina del gestionale" : "PS Assist si è aggiornato: sul PC tocca «Ricarica la pagina»" };
    }
  }
  return { ok: false, errore: "Il gestionale sul PC non risponde: ricarica la sua pagina", ...(incerto.incerto ? incerto : { nonAdesso: true }) };
}

// «Aggiorna i valori»: lo stesso «⭳ Carica i valori» del pannello, in una
// scheda di sottofondo sulla pagina del paziente — il suo indirizzo, quello
// che il gestionale stesso ha dato —, che si chiude da sola. Poi gli esiti
// rifatti da capo. La scheda è annotata in storage.session: anche se il
// service worker si ferma a metà, la si riconosce, scade e si chiude.
// `modo` (dal telefono): «auto» — partito da sé, perché gli esiti dicevano che
// il PC ha qualcosa di nuovo da leggere; «apri» — il tocco su un paziente che il
// PC non ha ancora aperto in questo turno: la sua pagina dietro, come un clic.
async function ponteAggiornaValori(a) {
  const r = await ponteSuScheda("aggiornaValori", a);
  if (!r.ok) return r;
  if (r.registro) ponteNota(r.registro);
  const fatto = await ponteValoriSotto(r.dati.url, a.ep, a.modo || "");
  ponteNota(`Valori di ${corto(r.dati.paziente, 40) || "un paziente"}: ${fatto.testo}`);
  await ponteScriviStato();
  if (!fatto.ok) return { ok: false, errore: `Valori non aggiornati: ${fatto.testo}` };
  const e = await ponteSuScheda("esiti", a);
  delete e.registro;
  return e;
}
const ponteValoriTutti = async () => (await chrome.storage.session.get(PONTE_VALORI))[PONTE_VALORI] || {};
let ponteFilaValori = Promise.resolve();
// (una scrittura alla volta: due schede che finiscono insieme non si cancellano a vicenda)
const ponteValoriCambia = (fn) => (ponteFilaValori = ponteFilaValori.then(async () => {
  const v = await ponteValoriTutti();
  const r = fn(v);
  await chrome.storage.session.set({ [PONTE_VALORI]: v });
  return r;
}).catch(() => null));
// La pagina di un paziente in una scheda dietro, che legge e si chiude
// (ponteValoriQui in content.js). `modo`: "" (↻ Rileggi), "auto", "apri" (dal
// telefono), "tabellone" (il ⟳). UNA scheda alla volta, per tutto il browser:
// la prossima nasce quando quella di prima ha finito; lo stesso paziente
// chiesto due volte è una lettura sola (in fila, un modo del telefono prende il
// posto di quello del tabellone: è il medico che aspetta).
let ponteFilaSotto = Promise.resolve();
const ponteValoriLetture = new Map();   // ep → { modo, partita, promessa }: in fila, o in lettura
const PONTE_MODO_FORZA = { tabellone: 0, auto: 1, "": 2, apri: 3 };
function ponteValoriSotto(url, ep, modo = "") {
  let u;
  try { u = new URL(url); } catch { return Promise.resolve({ ok: false, testo: "indirizzo del paziente non valido" }); }
  if (!leggibileOrd(url) || u.searchParams.get("EPISODIO_ID") !== ep) {
    return Promise.resolve({ ok: false, testo: "indirizzo del paziente inatteso" });
  }
  const gia = ponteValoriLetture.get(ep);
  if (gia) {
    if (!gia.partita && (PONTE_MODO_FORZA[modo] ?? 2) > (PONTE_MODO_FORZA[gia.modo] ?? 2)) gia.modo = modo;
    return gia.promessa;
  }
  const job = { modo, partita: false };
  const parti = () => { job.partita = true; return ponteValoriApri(u, ep, job.modo); };
  job.promessa = (ponteFilaSotto = ponteFilaSotto.then(parti, parti))
    .catch((e) => ({ ok: false, testo: `la scheda dei valori non si apre (${corto(e && e.message || e, 60)})` }))
    .finally(() => { if (ponteValoriLetture.get(ep) === job) ponteValoriLetture.delete(ep); });
  ponteValoriLetture.set(ep, job);
  return job.promessa;
}
// La scheda vuota appena creata: finché non è «complete», al più 2 secondi (poi si parte lo stesso),
// e finché il lavoro è ancora suo (`viva`).
async function ponteSchedaNata(id, viva = () => true, max = 2000) {
  for (const fine = Date.now() + max; Date.now() < fine && viva();) {
    const x = await chrome.tabs.get(id).catch(() => null);
    if (!x || x.status === "complete") return;
    await attendi(25);
  }
}
async function ponteValoriApri(u, ep, modo) {
  // (mai una pagina del gestionale mentre un motore inserisce esami: bg.js — né con un carrello aperto
  // in una scheda, dove il medico ordina a mano: la pagina cambierebbe la sua richiesta «corrente», regola 19)
  if (typeof dopoIlMotore === "function") await dopoIlMotore();
  if (typeof carrelloAperto === "function" && await carrelloAperto()) return { ok: false, testo: "c'è un carrello aperto sul PC: riprova quando hai finito di ordinare" };
  const davanti = (await ponteSchede())[0];
  const vuota = { url: "about:blank", active: false };
  const t = await chrome.tabs.create(davanti ? { ...vuota, windowId: davanti.windowId, index: davanti.index + 1 } : vuota)
    .catch(() => chrome.tabs.create(vuota));
  let risolvi;
  const promessa = new Promise((r) => { risolvi = r; });
  pt.valori.set(t.id, { ep, risolvi, promessa, url: u.href, giri: 0 });
  // annotata PRIMA di andare sulla pagina: così la risposta a «chi sono?» c'è già
  await ponteValoriCambia((v) => { v[t.id] = { ep, ts: ponteOra(), ...(modo ? { modo } : {}) }; });
  // e la scheda vuota finisce di nascere prima di partire: partita subito, il browser spesso non dice
  // dove sta andando (pendingUrl) mentre la pagina arriva, e il controllo della navigazione persa, qui
  // sotto, la crederebbe persa — e chiederebbe la pagina del paziente una seconda volta
  await ponteSchedaNata(t.id, () => pt.valori.has(t.id));
  if (!pt.valori.has(t.id)) return promessa;   // (chiusa mentre nasceva: niente pagina)
  // (allo scadere coi valori già letti e i referti ancora a metà: i valori, e la scheda si chiude;
  // una del ⟳ ha meno tempo — dietro di lei può aspettare il telefono)
  const tempo = setTimeout(() => ponteValoriFine(t.id, pt.valori.get(t.id)?.letti || { ok: false, testo: "i valori non sono arrivati in tempo" }),
    modo === "tabellone" ? PONTE_TABELLONE_MAX : PONTE_VALORI_MAX);
  try {
    await chrome.tabs.update(t.id, { url: u.href, autoDiscardable: false });
  } catch {
    ponteValoriFine(t.id, { ok: false, testo: "la scheda dei valori non si apre" });
  }
  // La navigazione persa per strada: dopo qualche secondo la scheda è ancora vuota — né arrivata né in
  // arrivo sul gestionale (come la scheda vuota di un ordine, in bg.js), e nessuna pagina ha chiesto
  // «chi sono?». Si rifà una volta (lo stesso gesto: la pagina non è mai arrivata), poi si aspetta come
  // prima. Una pagina lenta è già in arrivo sul gestionale: quella si aspetta — anche quando il browser,
  // con la risposta trattenuta, non dice dove va (né url né pendingUrl) ma la scheda sta caricando.
  const w = pt.valori.get(t.id);
  if (w) w.persa = setTimeout(async () => {
    const x = await chrome.tabs.get(t.id).catch(() => null);
    if (pt.valori.get(t.id) !== w || w.chiesto || !x || x.status === "loading" || sulGestionale(x.url) || sulGestionale(x.pendingUrl)) return;
    chrome.tabs.update(t.id, { url: u.href }).catch(() => {});
  }, PONTE_PERSA_MS);
  const esito = await promessa;
  clearTimeout(tempo);   // (finita: col «fatto», chiusa, altrove — o è stato lui)
  return esito;
}
// finita (letto, tempo scaduto, chiusa): via l'appunto, via la scheda (se il
// medico non la sta guardando), e la risposta a chi aspetta
async function ponteValoriFine(id, esito) {
  const w = pt.valori.get(id);
  if (w) { clearTimeout(w.attesa); clearTimeout(w.persa); }
  pt.valori.delete(id);
  const c = await ponteValoriCambia((v) => { const c = v[id]; delete v[id]; return c; });
  if (!c && !w) return false;
  const t = await chrome.tabs.get(id).catch(() => null);
  if (t && !t.active) await chrome.tabs.remove(id).catch(() => {});
  if (w) w.risolvi(esito);
  return true;
}
// Il giro del ⟳ del tabellone: un paziente alla volta, come aprendolo (la scheda
// dietro, modo «tabellone»). Prima di ognuno si aspetta il motore, e la lista
// smart che lo stesso ⟳ sta leggendo (una scheda dietro alla volta); se un ordine
// è ancora al lavoro dopo l'attesa, o c'è un carrello aperto in una scheda, il
// giro si ferma lì — un altro ⟳ lo rifà.
let ponteGiroTabellone = null;
const PONTE_SMART_ATTESA = 45e3;
async function ponteTabelloneGiro(l) {
  for (const x of l) {
    for (const fine = ponteOra() + PONTE_SMART_ATTESA; ponteOra() < fine && typeof sottoVive === "function"
      && (await sottoVive().catch(() => [])).some(([, s]) => s.cosa === "smart");) await attendi(500);
    if (typeof dopoIlMotore === "function") await dopoIlMotore();
    if (typeof motoreAlLavoro === "function" && motoreAlLavoro(await ordLeggi().catch(() => []))) return;
    if (typeof carrelloAperto === "function" && await carrelloAperto()) return;
    await ponteValoriSotto(x.url, x.ep, "tabellone");
  }
}
// bg.js lo chiede quando una scheda domanda «chi sono?»
async function ponteLavoroDi(tabId) {
  const v = (await ponteValoriTutti())[tabId];
  if (v) {
    const w = pt.valori.get(tabId);
    if (w) w.chiesto = true;   // (la pagina è arrivata: non è una navigazione persa)
    return { ponteValori: { ep: v.ep, ...(v.modo ? { modo: v.modo } : {}) } };
  }
  // la scheda della cartella: che cosa salvare (o, se il service worker ha perso il lavoro, niente)
  const c = pt.cartelle.get(tabId);
  if (c) c.chiesto = true;   // (la pagina è arrivata: non è una navigazione persa)
  if (c) return { ponteCartella: { ep: c.ep, fase: c.fase, campi: c.campi } };
  const a = (await ponteCartelleTutte())[tabId];
  if (a) return { ponteCartella: { ep: a.ep, fase: "perso" } };
  // la scheda della Terapia: che cosa fare, e a che punto (dopo «Conferma» si guarda e basta; tenuta, aspetta)
  const w = pt.terapie.get(tabId);
  if (w) w.chiesto = true;   // (la pagina è arrivata: non è una navigazione persa)
  if (w) return { ponteTerapia: w.fermo ? { ep: w.ep, fase: "fermo" } : ponteTerapiaLavoro(w) };
  const b = (await ponteTerapieTutte())[tabId];
  if (b) return { ponteTerapia: { ep: b.ep, fase: "perso" } };
  // la scheda della lista dell'area: di chi (o, se il service worker ha perso il lavoro, niente)
  const li = pt.liste.get(tabId);
  if (li) { li.visto = true; return { ponteLista: { ep: li.ep, k: li.k, nome: li.nome, nato: li.nato } }; }
  if ((await ponteListeTutte())[tabId]) return { ponteLista: { fase: "perso" } };
  // la scheda di «Accetta in ambulatorio»: chi, e a che punto (dopo il clic si guarda e basta)
  const x = pt.accette.get(tabId);
  if (x) { x.visto = true; return { ponteAccetta: { ep: x.ep, k: x.k, nome: x.nome, area: x.area, fase: x.fase } }; }
  return (await ponteAccetteTutte())[tabId] ? { ponteAccetta: { fase: "perso" } } : {};
}
chrome.tabs.onRemoved.addListener((id) => { ponteValoriFine(id, { ok: false, testo: "la scheda dei valori è stata chiusa" }).catch(() => {}); });
chrome.tabs.onRemoved.addListener((id) => { ponteCartellaFine(id, { ok: false, incerto: pt.cartelle.get(id)?.fase === "inviato", testo: "la scheda è stata chiusa" }).catch(() => {}); });
chrome.tabs.onRemoved.addListener((id) => { ponteTerapiaFine(id, { ok: false, incerto: pt.terapie.get(id)?.fase === "inviato", testo: "la scheda è stata chiusa" }).catch(() => {}); });
chrome.tabs.onRemoved.addListener((id) => { ponteAccettaFine(id, { ok: false, incerto: ponteAccettaDopo(id), testo: "la scheda è stata chiusa" }).catch(() => {}); });
chrome.tabs.onRemoved.addListener((id) => { ponteListaFine(id, { ok: false, testo: "la scheda della lista è stata chiusa" }).catch(() => {}); });

// ------------------------------------------------- la cartella dal telefono
// Leggere: l'ultima lettura della pagina del paziente — annotata a ogni sua
// apertura sul PC, solo con un iPhone associato, in storage.session (in
// memoria: muore col browser e con la sessione del telefono) — o la pagina
// riletta da una scheda del medico (solo lettura). Salvare: la pagina del
// paziente in una scheda di sottofondo, che controlla, scrive e clicca il
// «Conferma» della pagina, e dopo il ricaricamento rilegge e verifica. Tutti
// o nessuno: un campo cambiato sul PC, o non più scrivibile, e non parte niente.
const ponteCartelleMemo = async () => (await chrome.storage.session.get(PONTE_CARTELLA))[PONTE_CARTELLA] || {};
let ponteFilaCartella = Promise.resolve();
const ponteCartellaMemoScrivi = (ep, c) => (ponteFilaCartella = ponteFilaCartella.then(async () => {
  if (!pt.coppia || !c || !Array.isArray(c.campi)) return;
  const m = await ponteCartelleMemo();
  m[ep] = { ep, letto: Number(c.letto) || ponteOra(), campi: c.campi.filter((x) => x && PONTE_CARTELLA_CAMPI[x.nome] && typeof x.v === "string")
    .map((x) => ({ nome: x.nome, v: x.v.slice(0, 20000), ro: !!x.ro })) };
  // al massimo 40 pazienti, niente più vecchio di un turno, e ben dentro storage.session (1 MB su
  // Chrome 109, con la sessione del telefono): i più recenti finché ci stanno (l'ultimo sempre)
  let byte = 0;
  const tieni = Object.values(m).filter((x) => ponteOra() - x.letto < PONTE_REGISTRO).sort((a, b) => b.letto - a.letto).slice(0, 40)
    .filter((x, i) => (byte += JSON.stringify(x).length) <= PONTE_CARTELLA_BYTE || i === 0);
  await chrome.storage.session.set({ [PONTE_CARTELLA]: Object.fromEntries(tieni.map((x) => [x.ep, x])) });
}).catch(() => {}));
async function ponteCartella(a) {
  if (!a.ep) return { ok: false, errore: "Paziente non valido" };
  const memo = a.rileggi ? null : (await ponteCartelleMemo())[a.ep] || null;
  const r = await ponteSuScheda("cartella", { ...a, memo });
  if (r.registro) { ponteNota(r.registro); delete r.registro; await ponteScriviStato(); }
  if (r.ok && r.nuova) await ponteCartellaMemoScrivi(a.ep, r.dati);
  delete r.nuova;
  return r;
}
const ponteCartelleTutte = async () => (await chrome.storage.session.get(PONTE_CARTELLE))[PONTE_CARTELLE] || {};
let ponteFilaCartelle = Promise.resolve();
const ponteCartelleCambia = (fn) => (ponteFilaCartelle = ponteFilaCartelle.then(async () => {
  const v = await ponteCartelleTutte();
  const r = fn(v);
  await chrome.storage.session.set({ [PONTE_CARTELLE]: v });
  return r;
}).catch(() => null));
const ponteCartellaNomi = (l) => l.map((n) => PONTE_CARTELLA_CAMPI[n] || n).join(", ");
// nel registro degli errori: il perché e i nomi dei campi, mai un testo
function ponteCartellaErrore(perche, nomi) {
  if (typeof segnaErrore === "function") segnaErrore("ponte", { comando: "cartellaSalva", perche: corto(perche, 120), campi: nomi.slice(0, 5) });
}
async function ponteCartellaSalva(d) {
  const a = ponteArgomenti(d);
  const campi = {};
  for (const [k, v] of Object.entries(d.campi && typeof d.campi === "object" ? d.campi : {})) {
    if (!PONTE_CARTELLA_CAMPI[k]) return { ok: false, errore: "Campo sconosciuto: niente salvato" };
    if (!v || typeof v.prima !== "string" || typeof v.dopo !== "string" || v.prima.length > 20000 || v.dopo.length > 20000) return { ok: false, errore: "Testo non valido: niente salvato" };
    campi[k] = { prima: v.prima, dopo: v.dopo };
  }
  const nomi = Object.keys(campi);
  if (!a.ep || !nomi.length) return { ok: false, errore: "Niente da salvare" };
  if ([...pt.cartelle.values()].some((c) => c.ep === a.ep)) return { ok: false, errore: "Sto già salvando la cartella di questo paziente" };
  // il paziente (in elenco, non dimesso, non un episodio precedente) e la sua pagina
  const r = await ponteSuScheda("cartellaSalva", { ep: a.ep, nomi });
  if (r.registro) { ponteNota(r.registro); delete r.registro; await ponteScriviStato(); }
  if (!r.ok) return r;
  // il medico ha un testo non salvato nella cartella di quel paziente, in una
  // scheda del PC: no — anche in un altro campo, perché il suo «Conferma»
  // rimanderebbe il modulo intero, coi testi di prima
  const sporchi = await ponteCartellaSporche(a.ep, Object.keys(PONTE_CARTELLA_CAMPI));
  if (sporchi.length) {
    ponteCartellaErrore("testo non salvato in una scheda del PC", sporchi);
    ponteNota(`Cartella di ${corto(r.dati.paziente, 40) || "un paziente"} dal telefono: rifiutata, sul PC c'è un testo non salvato`);
    await ponteScriviStato();
    return { ok: false, errore: "Sul PC c'è un testo non salvato in questa pagina", sporchi };
  }
  const paz = corto(r.dati.paziente, 40) || "un paziente";
  const e = await ponteCartellaSotto(r.dati.url, a.ep, campi);
  if (e.ok) {
    ponteNota(`Cartella di ${paz} dal telefono: ${e.gia ? `già così sul PC: ${ponteCartellaNomi(nomi)} (niente salvato di nuovo)` : `salvati ${ponteCartellaNomi(nomi)}`}`);
    await ponteScriviStato();
    await ponteCartellaMemoScrivi(a.ep, e.letta);
    if (!e.gia) await ponteCartellaAvvisa(a.ep);
    return { ok: true, dati: { ...e.letta, salvati: nomi, ...(e.gia ? { gia: true } : {}) } };
  }
  const salvati = nomi.filter((n) => e.verificati && e.verificati[n]), mancano = nomi.filter((n) => !salvati.includes(n));
  const errore = e.cambiati ? "Cambiato sul PC: ricarica"
    : e.chiusi ? `Sul PC non è più modificabile: ${ponteCartellaNomi(e.chiusi)}`
    : e.verificati ? `${salvati.length ? `Salvato: ${ponteCartellaNomi(salvati)} · ` : ""}Non salvato sul PC: ${ponteCartellaNomi(mancano)}`
    : e.incerto ? ponteNonSo("il salvataggio della cartella")
    : `Non salvato: ${e.testo || "la pagina del paziente sul PC non risponde"}`;
  ponteCartellaErrore(e.cambiati ? "cambiato sul PC" : e.chiusi ? "non più modificabile" : e.verificati ? "verifica: testo diverso" : e.testo || "?",
    e.cambiati || e.chiusi || (e.verificati ? mancano : nomi));
  ponteNota(`Cartella di ${paz} dal telefono: ${errore}${e.incerto && e.testo ? ` (${e.testo})` : ""}`);
  await ponteScriviStato();
  if (e.letta) await ponteCartellaMemoScrivi(a.ep, e.letta);
  if (e.inviato) await ponteCartellaAvvisa(a.ep);   // (il «Conferma» è partito: un campo salvato e uno no, o non si sa)
  return { ok: false, errore, ...(e.cambiati ? { cambiati: e.cambiati } : {}), ...(e.chiusi ? { chiusi: e.chiusi } : {}),
    ...(e.letta ? { dati: e.letta } : {}), ...(e.incerto ? { incerto: true } : {}) };
}
// Dopo un «Conferma» premuto dalla scheda di sottofondo — provato, provato a metà o
// incerto: il gestionale può avere già i testi nuovi — le schede di quel paziente
// aperte sul PC sono di prima: si ricaricano (pulite), o fermano il loro «Conferma» (core.js)
async function ponteCartellaAvvisa(ep) {
  for (const t of await ponteSchede()) chrome.tabs.sendMessage(t.id, { t: "ponteCartellaAggiornata", ep }).catch(() => {});
}
// Ogni scheda del gestionale (non quelle di sottofondo) dice se ha, per quel
// paziente, uno di quei campi cambiato e non salvato. Chi non risponde in 3
// secondi non ha una pagina viva.
async function ponteCartellaSporche(ep, nomi) {
  const lavoro = new Set(Object.keys(await ponteCartelleTutte()).map(Number));
  const schede = (await chrome.tabs.query({}).catch(() => [])).filter((t) => sulGestionale(t.url) && !t.discarded && !lavoro.has(t.id));
  const risposte = await Promise.all(schede.map((t) => Promise.race([
    chrome.tabs.sendMessage(t.id, { t: "ponteCartellaSporca", ep, nomi }).catch(() => null), attendi(3000, null)])));
  return [...new Set(risposte.flatMap((r) => (r && Array.isArray(r.sporchi) ? r.sporchi.filter((n) => nomi.includes(n)) : [])))];
}
// la scheda di sottofondo, come quella di «Aggiorna i valori»: annotata prima
// di andare sulla pagina (così sa chi è), chiusa alla fine
async function ponteCartellaSotto(url, ep, campi) {
  let u;
  try { u = new URL(url); } catch { return { ok: false, testo: "indirizzo del paziente non valido" }; }
  if (!leggibileOrd(url) || u.searchParams.get("EPISODIO_ID") !== ep) return { ok: false, testo: "indirizzo del paziente inatteso" };
  if (typeof dopoIlMotore === "function") await dopoIlMotore();   // (come sopra)
  const davanti = (await ponteSchede())[0];
  const vuota = { url: "about:blank", active: false };
  const t = await chrome.tabs.create(davanti ? { ...vuota, windowId: davanti.windowId, index: davanti.index + 1 } : vuota)
    .catch(() => chrome.tabs.create(vuota));
  let risolvi;
  const promessa = new Promise((r) => { risolvi = r; });
  pt.cartelle.set(t.id, { ep, fase: "compila", campi, risolvi });
  await ponteCartelleCambia((v) => { v[t.id] = { ep, ts: ponteOra() }; });
  // la scheda vuota finisce di nascere prima di partire, come quella dei valori (ponteValoriApri)
  await ponteSchedaNata(t.id, () => pt.cartelle.has(t.id));
  if (!pt.cartelle.has(t.id)) return promessa;   // (chiusa mentre nasceva: niente pagina)
  const tempo = setTimeout(() => ponteCartellaFine(t.id, { ok: false, incerto: pt.cartelle.get(t.id)?.fase === "inviato", testo: "la scheda non ha finito in tempo" }), PONTE_CARTELLA_MAX);
  try {
    await chrome.tabs.update(t.id, { url: u.href, autoDiscardable: false });
  } catch {
    ponteCartellaFine(t.id, { ok: false, testo: "la pagina del paziente sul PC non si apre" });
  }
  // La navigazione persa per strada (la scheda è ancora vuota, nessuna pagina ha chiesto «chi sono?»): si
  // rifà una volta, come per i valori. Niente è stato scritto né cliccato: la pagina non è mai arrivata.
  const w = pt.cartelle.get(t.id);
  if (w) w.persa = setTimeout(async () => {
    const x = await chrome.tabs.get(t.id).catch(() => null);
    if (pt.cartelle.get(t.id) !== w || w.chiesto || w.fase !== "compila" || !x || x.status === "loading" || sulGestionale(x.url) || sulGestionale(x.pendingUrl)) return;
    chrome.tabs.update(t.id, { url: u.href }).catch(() => {});
  }, PONTE_PERSA_MS);
  const esito = await promessa;
  clearTimeout(tempo);
  return esito;
}
async function ponteCartellaFine(id, esito) {
  const w = pt.cartelle.get(id);
  if (w) clearTimeout(w.persa);
  pt.cartelle.delete(id);
  const c = await ponteCartelleCambia((v) => { const c = v[id]; delete v[id]; return c; });
  if (!c && !w) return false;
  const t = await chrome.tabs.get(id).catch(() => null);
  if (t && !t.active) await chrome.tabs.remove(id).catch(() => {});
  if (w) w.risolvi({ ...esito, inviato: w.fase === "inviato" });   // (il «Conferma» annotato prima del clic)
  return true;
}

// ------------------------------------------------- la Terapia dal telefono
// La pagina Terapia del gestionale (PsoEpisodioTerapieImposta): leggerla,
// cercare nella sua tendina dei farmaci, e aggiungere un farmaco col SUO
// «Conferma» — l'ha scelto il medico: rivede sul telefono e tocca «Conferma».
// Ogni volta una scheda di sottofondo sulla pagina del paziente, che apre la
// Terapia col pulsante del paziente e fa quella cosa sola (ponteTerapiaQui,
// core.js); una alla volta, e si chiude. Leggere: l'ultima lettura (di una
// scheda così, o della pagina aperta dal medico; solo con un iPhone
// associato, in memoria) o la pagina riletta. Aggiungere: una volta sola per
// numero (rq), anche dopo un riavvio del service worker o una scheda che si
// ricarica — il numero e la sua fase stanno in storage.session, e «inviato»
// si annota PRIMA del clic. Dopo «Conferma» si guarda e basta: vista fra le
// confermate è «Confermata»; se no «Non so se la terapia è andata a buon fine…», mai di nuovo.
const ponteTerapieMemo = async () => (await chrome.storage.session.get(PONTE_TERAPIA))[PONTE_TERAPIA] || {};
const ponteTerapieTutte = async () => (await chrome.storage.session.get(PONTE_TERAPIE))[PONTE_TERAPIE] || {};
// (il registro dei numeri: archivio.js — la sua fila, 14 ore, i 60 più recenti)
// (3.98.5) anche in storage.local: regge un riavvio di Chrome (la coda del telefono rimanda lo stesso numero anche dopo) —
// lì solo la fase e com'è finita, mai l'episodio, il farmaco o un nome (ponteRqDoppio, ponteRqPulito)
const ponteTerapiaRq = ponteRqDoppio(PONTE_TERAPIA_RQ);
const ponteTerapiaRqTutti = ponteTerapiaRq.tutti;
// i comandi della Terapia che «Farmaci» (la Tabella esami del PC) manda come il telefono (ponteTerapiaDalPc)
const PONTE_TERAPIA_DAL_PC = new Set(["terapie", "terapiaCerca", "terapiaAggiungi", "terapiaFine"]);
// (3.99.4: le voci intere — fino a 400 per tendina, valore 80, scritta 160 —, come le manda la scheda, vociTer)
const ponteTerapiaOpz = (o) => (o && typeof o.v === "string" && o.v && o.v.length <= 80 && typeof o.t === "string" && o.t.length <= 160 ? { v: o.v, t: o.t } : null);
// I campi della riga nuova (3.99.4, campiRigaTer in 85-terapia.js): le scatole del telefono e di «Farmaci». Solo la
// loro forma — nome, scritta, tipo, voci, il valore che la pagina mette da sé —, mai i tecnici; un campo storto si toglie.
const PONTE_TER_TECNICI = new Set(["TERAPIA_PROG", "EPISODIO_ID", "ORIGINE", "CODICE", "PRINCIPIO_ATTIVO", "TERAPIA_SERIALIZED"]);
const ponteTerNome = (k) => typeof k === "string" && /^[A-Z][A-Z0-9_]{0,39}$/.test(k) && !PONTE_TER_TECNICI.has(k);
function ponteTerapiaCampi(a) {
  if (!Array.isArray(a)) return [];
  const t = (x, n) => (typeof x === "string" ? x.slice(0, n) : "");
  return a.slice(0, 40).map((c) => {
    if (!c || !ponteTerNome(c.k) || !["testo", "tendina", "spunta"].includes(c.tipo) && !c.sola) return null;
    const x = { k: c.k, l: t(c.l, 40), tipo: t(c.tipo, 12), obbl: c.obbl === true };
    if (c.sola) { x.sola = true; x.val = t(c.val, 200); return x; }
    if (c.tipo === "testo") { x.max = Number.isInteger(c.max) && c.max > 0 ? Math.min(c.max, 4000) : 0; x.val = t(c.val, 200); }
    if (c.tipo === "spunta") x.val = c.val === true;
    if (c.tipo === "tendina") {
      x.opz = (Array.isArray(c.opz) ? c.opz : []).map(ponteTerapiaOpz).filter(Boolean).slice(0, 400);
      x.vuota = c.vuota !== false; x.val = ponteTerapiaOpz(c.val);
      if (c.taglio === true || (Array.isArray(c.opz) && x.opz.length < c.opz.length)) x.taglio = true;
      if (c.scelta === true) x.scelta = true;
    }
    return x;
  }).filter(Boolean);
}
// il valore di una scatola mandato dal telefono: un testo (200), una spunta, una voce ({ v, t }; vuota: v "")
const ponteTerScatola = (x) => (typeof x === "string" ? (x.length <= 200 ? x.trim() : undefined) : typeof x === "boolean" ? x
  : x && typeof x === "object" && typeof x.v === "string" && typeof x.t === "string" && x.v.length <= 80 && x.t.length <= 160 ? { v: x.v, t: x.t } : undefined);
// una lettura della pagina: le righe confermate (quello che la pagina ne mostra) e le voci delle tendine, niente altro
function ponteTerapiaPulita(l) {
  if (!l || typeof l !== "object" || !Array.isArray(l.righe)) return null;
  const t = (x, n) => (typeof x === "string" ? x.slice(0, n) : "");
  const opz = (a) => (Array.isArray(a) ? a.map(ponteTerapiaOpz).filter(Boolean).slice(0, 400) : []);
  return {
    ep: t(l.ep, 40), letto: Number(l.letto) || ponteOra(),
    righe: l.righe.slice(-200).filter((r) => r && typeof r.descr === "string").map((r) => ({ prog: t(r.prog, 20), descr: t(r.descr, 200), qta: t(r.qta, 10),
      um: t(r.um, 80), via: t(r.via, 80), dil: t(r.dil, 80), continua: r.continua === true, bisogno: r.bisogno === true, freq: t(r.freq, 4), ora: t(r.ora, 11) })),
    opz: { um: opz(l.opz && l.opz.um), via: opz(l.opz && l.opz.via), dil: opz(l.opz && l.opz.dil), bisogno: t(l.opz && l.opz.bisogno, 40) },
    ...(Array.isArray(l.campi) ? { campi: ponteTerapiaCampi(l.campi) } : {}),
  };
}
// un farmaco (dal telefono, o un preferito): la scritta della voce e la dose; niente note, niente ora. Un campo storto: null
// (`nuovo`, dalla 3.98.3: scritto a mano — la descrizione si scrive così com'è, senza la tendina, e senza codice.
// Un PC di prima lo toglieva e cercava nella tendina: per questo il telefono lo manda solo a chi dice `libero`)
function ponteTerapiaVoce(x) {
  if (!x || typeof x !== "object" || typeof x.descr !== "string") return null;
  const testo = (k, n) => (x[k] == null || x[k] === "" ? "" : typeof x[k] === "string" && x[k].length <= n ? x[k].trim() : false);
  const opz = (k) => (x[k] == null ? null : ponteTerapiaOpz(x[k]) || false);
  const descr = x.descr.replace(/\s+/g, " ").trim(), freq = testo("freq", 4), durata = testo("durata", 2);
  const v = { descr, codice: testo("codice", 40), qta: testo("qta", 10), um: opz("um"), via: opz("via"), dil: opz("dil"), continua: x.continua === true, bisogno: x.bisogno === true };
  if (descr.length < 3 || descr.length > 200 || [v.codice, v.qta, v.um, v.via, v.dil, freq, durata].includes(false)) return null;
  if (x.nuovo === true) { if (v.codice) return null; v.nuovo = true; }
  // (3.99.4) le scatole: { NOME: valore }, solo nomi di campi della riga, mai i tecnici né la descrizione; solo scritto a mano
  if (x.campi != null) {
    if (!v.nuovo || typeof x.campi !== "object" || Array.isArray(x.campi)) return null;
    const e = Object.entries(x.campi);
    if (e.length > 40 || e.some(([k, y]) => !ponteTerNome(k) || k === "DESCRIZIONE" || ponteTerScatola(y) === undefined)) return null;
    v.campi = Object.fromEntries(e.map(([k, y]) => [k, ponteTerScatola(y)]));
  }
  if (freq) v.freq = freq;
  if (durata) v.durata = durata;
  return v;
}
let ponteFilaTerapiaMemo = Promise.resolve();
const ponteTerapiaMemoScrivi = (ep, l) => (ponteFilaTerapiaMemo = ponteFilaTerapiaMemo.then(async () => {
  const x = ponteTerapiaPulita(l);
  if (!pt.coppia || !x || x.ep !== ep) return;
  const m = await ponteTerapieMemo();
  m[ep] = x;
  const tieni = Object.values(m).filter((y) => ponteOra() - y.letto < PONTE_REGISTRO).sort((a, b) => b.letto - a.letto).slice(0, 40);
  await chrome.storage.session.set({ [PONTE_TERAPIA]: Object.fromEntries(tieni.map((y) => [y.ep, y])) });
}).catch(() => {}));
// «Dimentica i dati…» del PC (bg.js, resetPazienti): le letture della cartella e
// delle terapie (anamnesi, allergie, farmaci) e le note del ponte, che hanno i
// nomi dei pazienti. Restano l'associazione col telefono e quello che sta
// andando: le schede aperte, e i numeri delle richieste (chi ne rimanda una ha
// la stessa risposta, mai un secondo invio).
async function ponteDimentica() {
  // (3.87) la sessione col telefono, se c'è, finisce: l'associazione resta (la scelta del medico)
  await ponteCaricato;
  await ponteAzzera();
  await ponteFine("dimentica").catch(() => {});
  if (typeof ponteImmDimentica === "function") await ponteImmDimentica();   // (le copie delle immagini)
  ponteFilaCartella = ponteFilaCartella.then(() => chrome.storage.session.remove(PONTE_CARTELLA)).catch(() => {});
  ponteFilaTerapiaMemo = ponteFilaTerapiaMemo.then(() => chrome.storage.session.remove(PONTE_TERAPIA)).catch(() => {});
  // I numeri delle terapie e delle accettazioni mandate dal telefono RESTANO: un
  // rinvio dello stesso numero ha la stessa risposta e non rifà il clic. Tengono
  // l'episodio, la fase («inviato» prima del clic) e l'esito; quello di
  // un'accettazione riuscita porta anche il nome: quello va via (nella stessa fila
  // di chi scrive, così nessuna fase si perde).
  const accettaSenzaNomi = ponteAccettaRq.cambia((m) => {
    let tolti = 0;
    for (const x of Object.values(m)) if (x && x.esito && x.esito.dati && "nome" in x.esito.dati) { const { nome, ...resto } = x.esito.dati; x.esito = { ...x.esito, dati: resto }; tolti++; }
    return tolti > 0;
  }).catch(() => {});
  pt.registro = [];
  // (e le risposte delle scritture tenute per un riavvio: resta solo com'è andata, così rimandate non si rifanno —
  // dopo che il service worker appena ripartito ha ripreso la sessione, se no la ritroverebbe intera.
  // I passaggi d'area, ponte.area.rq, restano come sono: episodio, area, fase, mai un nome)
  await ponteCaricato;
  const t = pt.sessione && pt.sessione.rqSalvo;
  // (riuscita e senza più i suoi dati: «guarda sul PC», mai un «fatto» vuoto)
  if (t) for (const x of Object.values(t)) if (x && x.r) x.r = x.r.ok ? ponteRqCorta(x.r) : { ok: false, ...(x.r.incerto ? { incerto: true } : {}) };
  await Promise.all([ponteFilaCartella, ponteFilaTerapiaMemo, accettaSenzaNomi, ponteScriviStato(), ponteSessioneSalva()]);
}
// (questa può fallire: chi annota «inviato» non deve credere di averlo fatto)
const ponteTerapiaRqScrivi = (rq, x) => ponteTerapiaRq.scrivi(rq, x);
// nel registro degli errori (e la registrazione automatica: registra.js): il perché, mai un nome
// (`dalPc`: partita da «Farmaci» nella Tabella esami del PC, non dal telefono — la stessa strada)
function ponteTerapiaErrore(perche, grave = false, dalPc = false) {
  if (typeof segnaErrore === "function") segnaErrore("terapia telefono", { perche: corto(perche, 60) || "?", ...(grave ? { grave: true } : {}), ...(dalPc ? { da: "pc" } : {}) });
}
// Le frasi del PC per il telefono (le stesse di nonSo in public/ponte/app.js e di PONTE_ERRORE in 75-ponte.js): solo parole.
const ponteNonSo = (cosa, f = false) => `Non so se ${cosa} è andat${f ? "a" : "o"} a buon fine: il PC non ha risposto. Guarda${f ? "la" : "lo"} sul PC prima di rifar${f ? "la" : "lo"}.`;
const PONTE_ERRORE_SW = "Il PC ha avuto un errore. Guarda sul PC com'è andata prima di rifarlo; se continua, ricarica la pagina del gestionale sul PC.";
const PONTE_TERAPIA_GRAVE = "Errore grave: la pagina delle terapie sul PC è di un altro paziente";
// Il gestionale sul PC è su un'altra area (la scheda dietro l'ha visto: l'area in testa e quella del paziente, tutt'e
// due note e diverse): `k` l'area del paziente (per «Passa il PC all'area …», areaApri), `da` e `a` i loro nomi.
// La frase è questa, uguale ovunque (lettura, ricerca, aggiunta), e la si scrive qui: dalla scheda vengono solo i nomi.
function ponteTerapiaArea(x) {
  if (!x || typeof x !== "object" || typeof x.k !== "string" || !/^[\w:' .\-À-ÿ]{1,44}$/.test(x.k)) return null;
  const da = corto(typeof x.da === "string" ? x.da : "", 40), a = corto(typeof x.a === "string" ? x.a : "", 40);
  return da && a && da !== a ? { k: x.k, da, a } : null;
}
const ponteTerapiaAreaTesto = (ar) => `Sul PC è aperta l'area «${ar.da}»: questo paziente è in «${ar.a}». La terapia si può scrivere solo dall'area giusta.`;
// una lettura o una ricerca non riuscite, in parole
function ponteTerapiaNo(e, cosa) {
  if (e.grave) { ponteTerapiaErrore(e.grave, true); return { ok: false, errore: `${PONTE_TERAPIA_GRAVE} — non mostrata` }; }
  if (e.area) { ponteTerapiaErrore("altra area"); return { ok: false, errore: ponteTerapiaAreaTesto(e.area), area: e.area }; }
  return { ok: false, errore: `${cosa}: ${e.testo || "la pagina Terapia sul PC non risponde"}` };
}
// Leggere. Senza paziente il telefono chiede solo se il PC conosce il comando (e, dalla 3.98.3, se sa inserire
// un farmaco scritto a mano: `libero`).
async function ponteTerapie(a) {
  if (!a.ep) return { ok: true, dati: { libero: true } };
  const r = await ponteSuScheda("terapie", { ep: a.ep });
  if (r.registro) { ponteNota(r.registro); delete r.registro; await ponteScriviStato(); }
  if (!r.ok) return r;
  const pref = (Array.isArray(r.dati.pref) ? r.dati.pref : []).map(ponteTerapiaVoce).filter(Boolean);
  const memo = a.rileggi ? null : (await ponteTerapieMemo())[a.ep];
  if (memo) return { ok: true, dati: { ...memo, pref } };
  const e = await ponteTerapiaSotto(r.dati.url, a.ep, r.dati.paziente, { cosa: "leggi" });
  if (!e.ok) return ponteTerapiaNo(e, "Terapie non lette");
  await ponteTerapiaMemoScrivi(a.ep, e.lettura);
  return { ok: true, dati: { ...e.lettura, pref } };
}
// Cercare: la scheda scrive nella tendina della pagina come una persona, e torna con le scritte delle voci
async function ponteTerapiaCerca(d) {
  const a = ponteArgomenti(d), q = typeof d.q === "string" ? d.q.replace(/\s+/g, " ").trim() : "";
  if (!a.ep || q.length < 3 || q.length > 60) return { ok: false, errore: "Scrivi almeno 3 lettere" };
  const r = await ponteSuScheda("terapiaCerca", { ep: a.ep });
  if (r.registro) { ponteNota(r.registro); delete r.registro; await ponteScriviStato(); }
  if (!r.ok) return r;
  const e = await ponteTerapiaSotto(r.dati.url, a.ep, r.dati.paziente, { cosa: "cerca", q });
  if (e.lettura) await ponteTerapiaMemoScrivi(a.ep, e.lettura);
  if (!e.ok) return ponteTerapiaNo(e, "Tendina non letta");
  return { ok: true, dati: { q, voci: e.voci || [] } };
}
// Aggiungere: un farmaco per volta, una volta sola per numero.
function ponteTerapiaAggiungi(d) {
  const a = ponteArgomenti(d), v = ponteTerapiaVoce(d.voce);
  const rq = typeof d.rq === "string" && /^[\w-]{8,40}$/.test(d.rq) ? d.rq : "";
  const visti = Array.isArray(d.visti) && d.visti.length <= 200 && d.visti.every((x) => typeof x === "string" && x.length <= 20) ? d.visti : null;
  if (!a.ep || !rq || !v || !visti) return Promise.resolve({ ok: false, errore: "Terapia non valida: niente confermato" });
  // lo stesso numero che sta andando: la sua risposta (annotato prima di qualunque attesa)
  if (pt.terapiaRq.has(rq)) return pt.terapiaRq.get(rq);
  const p = (async () => {
    const prima = (await ponteTerapiaRqTutti())[rq];
    if (prima && prima.esito) return prima.esito;   // com'è andata
    // (il service worker è ripartito dopo «Conferma»: non si sa, e non si rifà)
    if (prima && prima.fase === "inviato") return { ok: false, incerto: true, errore: ponteNonSo("la terapia", true) };
    return ponteTerapiaAggiungiOra(a.ep, rq, v, visti);
  })();
  pt.terapiaRq.set(rq, p);
  p.finally(() => pt.terapiaRq.delete(rq)).catch(() => {});
  return p;
}
async function ponteTerapiaAggiungiOra(ep, rq, v, visti) {
  // il paziente (in elenco, non dimesso, non un episodio precedente) e la sua pagina
  const r = await ponteSuScheda("terapiaAggiungi", { ep });
  if (!r.ok) return r;
  const paz = corto(r.dati.paziente, 40) || "un paziente", dalPc = pt.terapiaDalPc.has(rq);
  const fatto = async (esito, perche = "", grave = false) => {
    if (perche) ponteTerapiaErrore(perche, grave, dalPc);
    ponteNota(`Terapia di ${paz} ${dalPc ? "da «Farmaci» sul PC" : "dal telefono"}: ${esito.ok ? `confermata ${corto(v.descr, 60)}` : esito.errore}`);
    await ponteScriviStato();
    // (il numero ricorda com'è andata, senza la lettura: chi lo rimanda ha la stessa risposta)
    await ponteTerapiaRqScrivi(rq, { ep, fase: "fatto", esito: esito.ok ? { ok: true, dati: { riga: esito.dati.riga } } : { ...esito, dati: undefined } }).catch(() => {});
    return esito;
  };
  // la Terapia di questo paziente è del medico, in una scheda del PC (il suo giro, la sua riga scritta): no
  if (await ponteTerapiaSporche(ep)) return fatto({ ok: false, errore: "Non confermata: sul PC la Terapia di questo paziente è aperta e già toccata" }, "pagina del medico");
  await ponteTerapiaRqScrivi(rq, { ep, fase: "corso" });
  // (da «Farmaci» del PC: la scheda dietro scrive i suoi passi nella traccia che la scheda del medico ha aperto, col numero)
  const e = await ponteTerapiaSotto(r.dati.url, ep, r.dati.paziente, { cosa: "aggiungi", voce: v, visti, rq, ...(dalPc ? { traccia: rq } : {}) });
  if (e.lettura) await ponteTerapiaMemoScrivi(ep, e.lettura);
  const dati = e.lettura ? { dati: e.lettura } : {};
  if (e.ok && e.riga) {
    // le pagine delle terapie di quel paziente aperte sul PC: sono di prima
    for (const t of await ponteSchede()) chrome.tabs.sendMessage(t.id, { t: "ponteTerapiaAggiornata", ep, descr: v.descr }).catch(() => {});
    return fatto({ ok: true, dati: { ...(e.lettura || {}), riga: e.riga } });
  }
  if (e.incerto || e.ok) return fatto({ ok: false, incerto: true, errore: e.grave ? `${PONTE_TERAPIA_GRAVE}. ${ponteNonSo("la terapia", true)}` : ponteNonSo("la terapia", true), ...dati }, e.grave || "conferma non vista", !!e.grave);
  if (e.grave) return fatto({ ok: false, errore: `${PONTE_TERAPIA_GRAVE} — niente confermato`, ...dati }, e.grave, true);
  if (e.area) {
    // Il gestionale è su un'altra area: la scheda si è fermata sulla pagina del paziente, prima di ogni clic — niente
    // premuto, niente scritto. Il numero NON si chiude con questa risposta (`riprova`): passato il PC all'area giusta,
    // il medico ripreme «Conferma» col numero di prima, e il giro si rifà da capo, coi suoi controlli. (Mai da sé.)
    ponteTerapiaErrore("altra area", false, dalPc);
    ponteNota(`Terapia di ${paz} ${dalPc ? "da «Farmaci» sul PC" : "dal telefono"}: non confermata, il gestionale è sull'area ${e.area.da} e il paziente in ${e.area.a}`);
    await ponteScriviStato();
    await ponteTerapiaRqScrivi(rq, { ep, fase: "area" }).catch(() => {});
    return { ok: false, riprova: true, area: e.area, errore: `Non confermata. ${ponteTerapiaAreaTesto(e.area)}`, ...dati };
  }
  if (e.spento) {
    // (3.99.4) Il pulsante c'è ma è spento: il gestionale mostra il paziente in sola lettura. Come l'area: fermata prima di
    // ogni clic, niente premuto — il numero NON si chiude (`riprova`): aperto il paziente com'è giusto, lo stesso numero
    // si rifà da capo, coi suoi controlli. Mai da sé: la coda del telefono la ferma («Ferma: …», gFermaDa).
    ponteTerapiaErrore("pulsante spento", false, dalPc);
    ponteNota(`Terapia di ${paz} ${dalPc ? "da «Farmaci» sul PC" : "dal telefono"}: non confermata, il pulsante «Terapia» è spento (paziente in sola lettura)`);
    await ponteScriviStato();
    await ponteTerapiaRqScrivi(rq, { ep, fase: "spento" }).catch(() => {});
    return { ok: false, riprova: true, spento: true, errore: `Non confermata: ${e.testo || "il pulsante «Terapia» sul PC è spento"}`, ...dati };
  }
  return fatto({ ok: false, errore: `Non confermata: ${e.testo || "la pagina Terapia sul PC non risponde"}`, ...dati }, e.gia ? "già confermata" : e.perche || e.testo);
}
// Ogni scheda del gestionale (non quelle di sottofondo) dice se la Terapia di
// quel paziente è del medico adesso. Chi non risponde in 3 secondi non ha una pagina viva.
async function ponteTerapiaSporche(ep) {
  const lavoro = new Set(Object.keys(await ponteTerapieTutte()).map(Number));
  const schede = (await chrome.tabs.query({}).catch(() => [])).filter((t) => sulGestionale(t.url) && !t.discarded && !lavoro.has(t.id));
  const r = await Promise.all(schede.map((t) => Promise.race([chrome.tabs.sendMessage(t.id, { t: "ponteTerapiaSporca", ep }).catch(() => null), attendi(3000, null)])));
  return r.some((x) => x && x.sporca === true);
}
let ponteFilaTerapie = Promise.resolve();
const ponteTerapieCambia = (fn) => (ponteFilaTerapie = ponteFilaTerapie.then(async () => {
  const v = await ponteTerapieTutte();
  const r = fn(v);
  await chrome.storage.session.set({ [PONTE_TERAPIE]: v });
  return r;
}).catch(() => null));
// la scheda di sottofondo, come quella della cartella — una alla volta. Finita
// bene una ricerca (si cerca solo col foglio «＋ Farmaco» aperto sul telefono),
// resta ferma sulla pagina Terapia (`fermo`) e il lavoro dopo la riusa: la
// ricerca lì dov'è (la tendina della pagina), un'aggiunta prima rilegge la pagina
// col suo pulsante «Prescrizione» (una GET: lo stato di adesso, `visti` compreso,
// subito prima di scrivere). Una lettura sola si chiude; quella tenuta dopo
// un'aggiunta, a ogni dubbio, col foglio chiuso sul telefono (`terapiaFine`), a
// fine sessione, per un altro paziente, e dopo 2 minuti senza lavoro. (Un PC di
// sola lettura non cerca: lì non resta mai.) Una scheda in cui il medico entra
// (`ponteTerapiaVista`) da quel momento è sua: mai riusata, mai chiusa da qui,
// una pagina come le altre.
let ponteFilaTerapia = Promise.resolve();
function ponteTerapiaSotto(url, ep, nome, job) {
  const p = ponteFilaTerapia.then(() => ponteTerapiaSottoOra(url, ep, nome, job));
  ponteFilaTerapia = p.catch(() => {});
  return p;
}
// che cosa deve fare la scheda (quello che risponde a «chi sono?», e il lavoro nuovo di una scheda tenuta)
const ponteTerapiaLavoro = (w) => ({ ep: w.ep, nome: w.nome, fase: w.fase, cosa: w.job.cosa, q: w.job.q, voce: w.job.voce, visti: w.job.visti, prima: w.prima,
  ...(w.job.traccia ? { traccia: w.job.traccia } : {}) });
// la scheda tenuta per questo paziente: ferma, ancora sulla sua pagina Terapia, e il medico non la sta guardando
async function ponteTerapiaTenuta(ep) {
  for (const [id, w] of pt.terapie) {
    if (!w.fermo || w.ep !== ep) continue;
    const t = await chrome.tabs.get(id).catch(() => null);
    let suo = false;
    try { suo = !!t && sulGestionale(t.url) && new URL(t.url).searchParams.get("MVPG") === "PsoEpisodioTerapieImposta" && new URL(t.url).searchParams.get("EPISODIO_ID") === ep; } catch { /* no */ }
    if (t && suo && !t.active && !t.discarded) return id;
  }
  return 0;
}
// un lavoro nuovo alla scheda tenuta; null se non lo prende (allora se ne apre un'altra)
async function ponteTerapiaRiusa(id, nome, job) {
  const w = pt.terapie.get(id);
  if (!w || !w.fermo || w.vista) return null;   // (il medico ci sta entrando: è sua — ponteTerapiaVista)
  let risolvi;
  const promessa = new Promise((r) => { risolvi = r; });
  Object.assign(w, { nome, job, fase: job.cosa === "cerca" ? "pagina" : "rileggo", fermo: false, prima: [], risolvi });
  await ponteTerapieCambia((v) => { v[id] = { ep: w.ep, ts: ponteOra(), ...(w.vista || (v[id] && v[id].vista) ? { vista: true } : {}) }; });
  const tempo = setTimeout(() => ponteTerapiaFine(id, { ok: false, incerto: pt.terapie.get(id)?.fase === "inviato", testo: "la scheda non ha finito in tempo" }), PONTE_TERAPIA_MAX);
  // (entrato intanto: il lavoro non va alla sua scheda, se ne apre un'altra)
  const r = w.vista ? null : await chrome.tabs.sendMessage(id, { t: "ponteTerapiaLavoro", lavoro: ponteTerapiaLavoro(w) }).catch(() => null);
  if (!r || !r.ok) {
    clearTimeout(tempo);
    if (pt.terapie.get(id) === w) { w.risolvi = null; await ponteTerapiaFine(id, { ok: false }); }
    return null;
  }
  const esito = await promessa;
  clearTimeout(tempo);
  return esito;
}
// la scheda tenuta non serve più (il foglio chiuso sul telefono, la sessione finita, un altro paziente): via;
// una che lavora ancora, finito il lavoro, si chiude invece di restare
async function ponteTerapiaBasta() {
  for (const [id, w] of [...pt.terapie]) { if (w.fermo) await ponteTerapiaFine(id, { ok: false }); else w.basta = true; }
  return { ok: true };
}
async function ponteTerapiaSottoOra(url, ep, nome, job) {
  let u;
  try { u = new URL(url); } catch { return { ok: false, testo: "indirizzo del paziente non valido" }; }
  if (!leggibileOrd(url) || u.searchParams.get("EPISODIO_ID") !== ep) return { ok: false, testo: "indirizzo del paziente inatteso" };
  if (typeof dopoIlMotore === "function") await dopoIlMotore();   // (mai una pagina del gestionale mentre un motore inserisce: bg.js)
  const tenuta = await ponteTerapiaTenuta(ep);
  if (tenuta) { const e = await ponteTerapiaRiusa(tenuta, nome, job); if (e) return e; }
  await ponteTerapiaBasta();   // (una scheda sola: quella di un altro paziente, o non più buona, via)
  const davanti = (await ponteSchede())[0];
  const vuota = { url: "about:blank", active: false };
  const t = await chrome.tabs.create(davanti ? { ...vuota, windowId: davanti.windowId, index: davanti.index + 1 } : vuota)
    .catch(() => chrome.tabs.create(vuota));
  let risolvi;
  const promessa = new Promise((r) => { risolvi = r; });
  pt.terapie.set(t.id, { ep, nome, fase: "apro", job, prima: [], risolvi });
  await ponteTerapieCambia((v) => { v[t.id] = { ep, ts: ponteOra() }; });
  // la scheda vuota finisce di nascere prima di partire, come quelle dei valori e della cartella
  await ponteSchedaNata(t.id, () => pt.terapie.has(t.id));
  if (!pt.terapie.has(t.id)) return promessa;   // (chiusa mentre nasceva: niente pagina)
  const tempo = setTimeout(() => ponteTerapiaFine(t.id, { ok: false, incerto: pt.terapie.get(t.id)?.fase === "inviato", testo: "la scheda non ha finito in tempo" }), PONTE_TERAPIA_MAX);
  try {
    await chrome.tabs.update(t.id, { url: u.href, autoDiscardable: false });
  } catch {
    ponteTerapiaFine(t.id, { ok: false, testo: "la pagina del paziente sul PC non si apre" });
  }
  // La navigazione persa per strada (la scheda è ancora vuota, nessuna pagina ha chiesto «chi sono?»): si
  // rifà una volta, come per i valori e la cartella. Niente è stato cliccato: la pagina non è mai arrivata.
  const w = pt.terapie.get(t.id);
  if (w) w.persa = setTimeout(async () => {
    const x = await chrome.tabs.get(t.id).catch(() => null);
    if (pt.terapie.get(t.id) !== w || w.chiesto || w.fase !== "apro" || !x || x.status === "loading" || sulGestionale(x.url) || sulGestionale(x.pendingUrl)) return;
    chrome.tabs.update(t.id, { url: u.href }).catch(() => {});
  }, PONTE_PERSA_MS);
  const esito = await promessa;
  clearTimeout(tempo);
  return esito;
}
// finita: la risposta a chi aspetta, e la scheda chiusa — o, con `tieni` (una ricerca riuscita, sulla pagina
// Terapia), tenuta lì, ferma, per il lavoro dopo. Una scheda in cui il medico è entrato non si tiene né si
// chiude: torna una pagina come le altre (`ponteTerapiaLasciata`, core.js), con quello che c'è scritto.
async function ponteTerapiaFine(id, esito, tieni = false) {
  const w = pt.terapie.get(id);
  if (w) clearTimeout(w.persa);
  if (tieni && w && !w.basta && !w.vista) {
    const risolvi = w.risolvi;
    Object.assign(w, { fase: "fermo", fermo: true, job: null, risolvi: null, prima: [] });
    await ponteTerapieCambia((v) => { v[id] = { ep: w.ep, ts: ponteOra(), fermo: true }; });
    if (risolvi) risolvi(esito);
    return true;
  }
  pt.terapie.delete(id);
  const c = await ponteTerapieCambia((v) => { const c = v[id]; delete v[id]; return c; });
  if (!c && !w) return false;
  const t = await chrome.tabs.get(id).catch(() => null);
  if (t && (t.active || (w && w.vista) || (c && c.vista))) chrome.tabs.sendMessage(id, { t: "ponteTerapiaLasciata" }).catch(() => {});
  else if (t) await chrome.tabs.remove(id).catch(() => {});
  if (w && w.risolvi) w.risolvi(esito);
  return true;
}
// Il medico entra nella scheda della Terapia (la sceglie lui, o Chrome gliela dà chiudendo la sua): da adesso
// è sua. Ferma, la si lascia subito; al lavoro, finisce quello che fa (mai a metà di un «Conferma») e poi la si
// lascia lo stesso. Lasciata: niente più lavoro del telefono lì, e le sue pagine partono col pannello e i loro
// controlli — una riga scritta lì ferma le aggiunte del telefono per quel paziente (`ponteTerapiaSporche`).
async function ponteTerapiaVista(id) {
  const w = pt.terapie.get(id);
  if (!w && !(await ponteTerapieTutte())[id]) return;   // (non è una nostra: niente)
  if (w) w.vista = true;
  const c = await ponteTerapieCambia((v) => { if (v[id]) v[id].vista = true; return v[id] || null; });
  if (w ? w.fermo : c && c.fermo) await ponteTerapiaFine(id, { ok: false });
}
chrome.tabs.onActivated?.addListener(({ tabId }) => { ponteTerapiaVista(tabId).catch(() => {}); });
chrome.windows?.onFocusChanged?.addListener((win) => {
  if (win === chrome.windows.WINDOW_ID_NONE) return;
  chrome.tabs.query({ active: true, windowId: win }).then((l) => Promise.all(l.map((t) => ponteTerapiaVista(t.id)))).catch(() => {});
});

// ---- il Triage dal telefono
// «Aggiorna» nella scheda Triage del telefono (o il medico che ci entra con la copia vecchia):
// il PC legge dietro la scheda «Triage» della lista smart — il suo link, dalla pagina (una
// pagina; due se il PC ha solo il link della smart: la smart e la sua scheda) — e il telefono
// ha l'elenco, con l'ora. La smart è tutto il PS: si legge senza cambiare l'area della
// sessione (niente Imposta, niente lista dell'area), quindi non c'è niente da rimettere; e
// non parte mentre l'area si sta cambiando (qui, o nel gestionale), con un ordine al lavoro
// o in coda, un carrello aperto, la smart che si rilegge, un'accettazione dal triage, il
// medico che scrive (triageLeggiQui, nella sua scheda): allora `impegnato`, e il telefono
// riprova una volta. Un tocco, una lettura: due domande insieme (un doppio tocco, una
// risposta persa e rimandata) aspettano la stessa. Mai a tempo: solo il gesto del medico.
const PONTE_TRIAGE_MAX = 34e3;   // la scheda dietro: al più SOTTO_MAX (30 s, bg.js), poi si chiude da sola
const PONTE_TRIAGE_ESITI = {
  login: "il gestionale sul PC è tornato alla pagina d'accesso", pagina: "la lista del triage non si è aperta",
  filtrata: "la lista del triage sul PC è filtrata: toglici il filtro", monca: "la lista del triage è arrivata a metà",
  "senza scheda": "nella lista smart sul PC non c'è la linguetta del triage (cercata dal suo indirizzo, PAZIENTI_FILTRO=TRIAGE, non dal nome)",
  "due schede": "nella lista smart ci sono due linguette del triage", "non scelta": "la lista smart non si è aperta sulla linguetta del triage",
  "ordine in corso": "è partito un ordine sul PC", "carrello aperto": "si è aperto un carrello sul PC", estensione: "l'estensione non ha risposto",
  errore: "la lista del triage non si legge", tempo: "la lista del triage non è arrivata in tempo", chiusa: "la scheda della lista è stata chiusa",
};
let ponteTriageCorso = null;
function ponteTriageLeggi(d) {
  if (ponteTriageCorso) return ponteTriageCorso;
  const p = ponteTriageOra(d).catch((e) => ({ ok: false, errore: `Triage non letto: ${corto(e && e.message || e, 80)}` }));
  ponteTriageCorso = p;
  p.finally(() => { if (ponteTriageCorso === p) ponteTriageCorso = null; }).catch(() => {});
  return p;
}
async function ponteTriageOra(d) {
  const occupato = (perche) => ({ ok: false, impegnato: true, errore: `Il PC sta facendo altro: ${perche}` });
  if (typeof motorePronto !== "undefined") await motorePronto;
  const l = await ordLeggi().catch(() => []);
  if ((typeof motoreAlLavoro === "function" && motoreAlLavoro(l)) || l.some((x) => x && x.stato === "coda")) return occupato("un ordine sta mandando esami");
  if (typeof carrelloAperto === "function" && await carrelloAperto()) return occupato("c'è un carrello aperto nel gestionale");
  if (pt.areaRq.size) return occupato("sta passando a un'altra area");
  if (pt.accette.size) return occupato("sta accettando un paziente dal triage");
  if ((await ponteSottoSmart()).length) return occupato("sta già rileggendo la lista smart");
  const t0 = ponteOra();
  const r = await ponteSuScheda("triageLeggi", {});
  if (r.registro) { ponteNota(`iPhone · ${r.registro}`); delete r.registro; }
  if (!r.ok) {
    if (!r.impegnato && !r.senzaLink) ponteNota(`iPhone · triage non letto: ${corto(r.errore, 100)}`);
    await ponteScriviStato();
    return r;
  }
  await ponteScriviStato();
  const tab = Number(r.dati && r.dati.tab);
  // la scheda dietro: finché è in corso (bg.js la chiude letta, o scaduta)
  for (const fine = ponteOra() + PONTE_TRIAGE_MAX; Number.isInteger(tab) && ponteOra() < fine;) {
    const s = (await chrome.storage.session.get("sotto:" + tab).catch(() => ({})))["sotto:" + tab];
    if (!s || !(s.esito === "attesa" || s.esito === "lettura")) break;
    await attendi(300);
  }
  const t = await ponteSuScheda("triage", {});
  const x = t.ok && t.dati && t.dati.lettura && t.dati.lettura.ts >= t0 ? t.dati.lettura : null;   // (la nostra, non una di prima)
  // una riga del Registro per ogni lettura, senza pazienti: com'era la linguetta del triage
  const g = x && x.diag;
  ponteNota(`iPhone · triage: ${g ? `linguetta trovata dal link ${g.link ? "sì" : "no"} · scelta ${g.scelta ? "sì" : "no"} · righe ${g.righe} · conto nella linguetta ${g.conto === "sì" ? "sì, torna" : g.conto === "no" ? "sì, non torna" : g.conto === "assente" ? "assente" : "—"}` : "nessun esame della pagina (la scheda dietro non ha risposto)"}`);
  if (x && x.esito === "ok" && x.fine) {
    ponteNota(`iPhone · triage letto dietro: ${x.n || 0} in attesa (${x.pagine === 1 ? "una pagina" : `${x.pagine || 2} pagine`})`);
    await ponteScriviStato();
    return { ok: true, dati: { ...t.dati, letto: true } };
  }
  const perche = !t.ok ? t.errore : !x || !x.fine ? "la lista del triage non è arrivata in tempo"
    : PONTE_TRIAGE_ESITI[x.esito] || `la lista del triage non si legge (${corto(x.esito, 30)})`;
  ponteNota(`iPhone · triage non letto: ${perche}`);
  await ponteScriviStato();
  // (l'elenco di prima, se c'è, resta: il telefono lo mostra con la sua ora)
  return { ok: false, errore: `Triage non letto: ${perche}`, ...(t.ok ? { dati: t.dati } : {}) };
}
const ponteSottoSmart = async () => Object.entries(await chrome.storage.session.get(null).catch(() => ({})))
  .filter(([k, s]) => k.startsWith("sotto:") && s && s.cosa === "smart" && (s.esito === "attesa" || s.esito === "lettura"));
// ---- fine triage dal telefono

// ------------------------------------- «Accetta in ambulatorio» dal telefono
// Un paziente al triage — una riga del Triage del telefono (la chiave di nome
// e nascita della lista smart) o un paziente noto al PC ancora al triage —
// passa in ambulatorio con la FRECCIA della sua riga nella lista del triage
// del gestionale (PsoPazientiTriage, «Accetta in ambulatorio»), come il
// medico: l'ha scelto lui. Una scheda di sottofondo apre la lista (il suo
// link, o la stessa pagina del menu), trova la riga — episodio e nome, una
// sola — e il service worker annota «inviato» (il numero rq, in
// storage.session) PRIMA che la scheda clicchi la freccia. Dopo si guarda e
// basta (ponteAccettaQui, core.js): «In ambulatorio» solo con la pagina del
// paziente in ambulatorio, o la lista dell'ambulatorio che lo mostra; se no
// «Non so se l'accettazione è andata a buon fine…». Lo stesso rq non si rifà mai; un nome diverso
// è «Errore grave», e niente si clicca.
const PONTE_ACCETTE = "ponte.accette";       // storage.session: le schede aperte per accettare (solo { ts })
const PONTE_ACCETTA_RQ = "ponte.accetta.rq"; // storage.session: le accettazioni dal telefono, per numero: { fase, esito } — e (3.98.5) la copia pulita in storage.local
const PONTE_ACCETTA_MAX = 60e3;              // la lista, il clic, le pagine di passaggio, la verifica
const PONTE_ACCETTA_RIPROVA = 8e3;           // una scheda che in tanto non ha ancora chiesto chi è: si riapre sulla lista, una volta
const PONTE_ACCETTA_GRAVE = "Errore grave: la riga del triage sul PC è di un altro paziente";
const ponteAccetteTutte = async () => (await chrome.storage.session.get(PONTE_ACCETTE))[PONTE_ACCETTE] || {};
const ponteAccettaRq = ponteRqDoppio(PONTE_ACCETTA_RQ);   // (3.98.5: e la copia pulita in storage.local, come la terapia)
const ponteAccettaRqTutti = ponteAccettaRq.tutti;
const ponteAccettaDopo = (id) => ["inviato", "verifica"].includes(pt.accette.get(id)?.fase);
// (questa può fallire: chi annota «inviato» non deve credere di averlo fatto)
const ponteAccettaRqScrivi = (rq, x) => ponteAccettaRq.scrivi(rq, x);
let ponteFilaAccette = Promise.resolve();
const ponteAccetteCambia = (fn) => (ponteFilaAccette = ponteFilaAccette.then(async () => {
  const v = await ponteAccetteTutte();
  const r = fn(v);
  await chrome.storage.session.set({ [PONTE_ACCETTE]: v });
  return r;
}).catch(() => null));
// la lista del triage: solo la pagina del menu, senza altro (mai un modulo, mai un parametro in più)
const ponteUrlTriage = (url) => {
  try {
    const u = new URL(url);
    return sulGestionale(url) && /\/menuPso\.do$/i.test(u.pathname) && [...u.searchParams.keys()].join() === "MVPG" && u.searchParams.get("MVPG") === "PsoPazientiTriage" ? u.href : "";
  } catch { return ""; }
};
function ponteAccetta(d) {
  // la chiave di una riga del Triage è la chiaveTriage (nome e arrivo), come la manda il
  // comando «triage» e come la usa la mappa (`tr…`) — non più la chiaveSmart di nome e nascita
  const a = ponteArgomenti(d), k = typeof d.k === "string" && /^tr[0-9a-z]{1,10}$/.test(d.k) ? d.k : "";
  const rq = typeof d.rq === "string" && /^[\w-]{8,40}$/.test(d.rq) ? d.rq : "";
  if (!rq || (!a.ep && !k)) return Promise.resolve({ ok: false, errore: "Richiesta non valida: niente fatto" });
  // lo stesso numero che sta andando: la sua risposta (annotato prima di qualunque attesa)
  if (pt.accettaRq.has(rq)) return pt.accettaRq.get(rq);
  const p = (async () => {
    const prima = (await ponteAccettaRqTutti())[rq];
    if (prima && prima.esito) return prima.esito;   // com'è andata
    // (il service worker è ripartito dopo il clic: non si sa, e non si rifà)
    if (prima && prima.fase === "inviato") return { ok: false, incerto: true, errore: ponteNonSo("l'accettazione", true) };
    return ponteAccettaOra(a.ep ? { ep: a.ep } : { k }, rq);
  })();
  pt.accettaRq.set(rq, p);
  p.finally(() => pt.accettaRq.delete(rq)).catch(() => {});
  return p;
}
async function ponteAccettaOra(chi, rq) {
  // chi è (in elenco, non dimesso; o la riga del Triage) e la lista del triage, da una scheda del medico
  const r = await ponteSuScheda("accetta", chi);
  if (!r.ok) { const { incerto, ...no } = r; return no; }   // (qui niente si clicca: una scheda lenta non fa un dubbio)
  const paz = corto(r.dati.nome, 40) || "un paziente";
  const fatto = async (esito, perche = "", grave = false) => {
    if (perche && typeof segnaErrore === "function") segnaErrore("accetta telefono", { perche: corto(perche, 60), ...(grave ? { grave: true } : {}) });
    ponteNota(`«Accetta in ambulatorio» di ${paz} dal telefono: ${esito.ok ? `in ambulatorio${esito.dati.area ? ` (${corto(esito.dati.area, 30)})` : ""}` : esito.errore}`);
    await ponteScriviStato();
    // (il numero ricorda com'è andata: chi lo rimanda ha la stessa risposta)
    await ponteAccettaRqScrivi(rq, { fase: "fatto", esito }).catch(() => {});
    return esito;
  };
  await ponteAccettaRqScrivi(rq, { fase: "corso" }).catch(() => {});
  const e = await ponteAccettaSotto(r.dati.url, { ep: r.dati.ep || "", k: r.dati.k || "", nome: r.dati.nome, area: r.dati.area || "", rq });
  if (e.ok) {
    // le pagine di quel paziente aperte sul PC sono di prima: si ricaricano (pulite), o fermano il loro «Conferma» (core.js)
    for (const t of await ponteSchede()) chrome.tabs.sendMessage(t.id, { t: "ponteCartellaAggiornata", ep: e.ep }).catch(() => {});
    return fatto({ ok: true, dati: { ep: e.ep, nome: r.dati.nome, area: e.area } });
  }
  if (e.incerto) {
    return fatto({ ok: false, incerto: true, errore: e.grave ? `${PONTE_ACCETTA_GRAVE}. ${ponteNonSo("l'accettazione", true)}` : ponteNonSo("l'accettazione", true) },
      e.grave || e.testo || "non visto", !!e.grave);
  }
  if (e.grave) return fatto({ ok: false, errore: `${PONTE_ACCETTA_GRAVE} — niente fatto` }, e.grave, true);
  return fatto({ ok: false, errore: `Non accettato: ${e.testo || "la lista del triage sul PC non risponde"}` }, e.testo || "?");
}
// la scheda di sottofondo, come quella della Terapia — una alla volta
let ponteFilaAccetta = Promise.resolve();
function ponteAccettaSotto(url, chi) {
  const p = ponteFilaAccetta.then(() => ponteAccettaSottoOra(url, chi));
  ponteFilaAccetta = p.catch(() => {});
  return p;
}
async function ponteAccettaSottoOra(url, chi) {
  const u = ponteUrlTriage(url);
  if (!u) return { ok: false, testo: "indirizzo della lista del triage inatteso" };
  if (typeof dopoIlMotore === "function") await dopoIlMotore();   // (mai una pagina del gestionale mentre un motore inserisce: bg.js)
  const davanti = (await ponteSchede())[0];
  const vuota = { url: "about:blank", active: false };
  const t = await chrome.tabs.create(davanti ? { ...vuota, windowId: davanti.windowId, index: davanti.index + 1 } : vuota)
    .catch(() => chrome.tabs.create(vuota));
  let risolvi;
  const promessa = new Promise((r) => { risolvi = r; });
  pt.accette.set(t.id, { ...chi, fase: "lista", risolvi });
  await ponteAccetteCambia((v) => { v[t.id] = { ts: ponteOra() }; });
  const tempo = setTimeout(() => ponteAccettaFine(t.id, { ok: false, incerto: ponteAccettaDopo(t.id), testo: "la scheda non ha finito in tempo" }), PONTE_ACCETTA_MAX);
  // (una scheda di sottofondo che il browser lascia scarica — «unloaded» — non chiede mai chi è:
  // prima del clic si riapre la lista, una volta; è solo una lettura)
  const riprova = setTimeout(() => {
    const w = pt.accette.get(t.id);
    if (w && w.fase === "lista" && !w.visto) chrome.tabs.update(t.id, { url: u }).catch(() => {});
  }, PONTE_ACCETTA_RIPROVA);
  try {
    await chrome.tabs.update(t.id, { url: u, autoDiscardable: false });
  } catch {
    ponteAccettaFine(t.id, { ok: false, testo: "la lista del triage sul PC non si apre" });
  }
  const esito = await promessa;
  clearTimeout(tempo);
  clearTimeout(riprova);
  return esito;
}
async function ponteAccettaFine(id, esito) {
  const w = pt.accette.get(id);
  pt.accette.delete(id);
  const c = await ponteAccetteCambia((v) => { const c = v[id]; delete v[id]; return c; });
  if (!c && !w) return false;
  const t = await chrome.tabs.get(id).catch(() => null);
  if (t && !t.active) await chrome.tabs.remove(id).catch(() => {});
  if (w) w.risolvi({ ...esito, ep: w.ep || "" });
  return true;
}

// ------------------------- chi il PC conosce solo dalla lista smart
// La lista smart non porta link: di chi il PC conosce solo da lì non c'è
// l'indirizzo della pagina, e non si costruisce. Lo dà la riga della lista
// della sua area. Due vie, mai da sole: il tocco del medico sul telefono.
//  - La sua area è quella in testa al gestionale adesso (`smart.qui`): una
//    lettura (esiti, ↻ Rileggi, cartella, terapie) apre dietro la lista
//    dell'area — il link della pagina del medico, mai costruito —, che si legge
//    come quando la apre lui (ponteListaQui, core.js); trovata la sua riga (nome
//    e impronta della nascita, una sola), la stessa domanda si rifà una volta
//    col suo episodio vero, e il telefono lo segue (`rinomina`). Niente cambia
//    nel gestionale: una pagina da leggere, come le altre di sottofondo (una
//    alla volta, mai con un motore al lavoro o un carrello aperto, mai mentre
//    si rilegge la smart; per paziente, al più una ogni 10 minuti).
//  - Un'altra area (`smart.altra`): il telefono offre «Passa il PC all'area …»
//    (ponteAreaApri, qui sotto).
const PONTE_LISTE = "ponte.liste";            // storage.session: le schede aperte per la lista dell'area (solo { ts })
const PONTE_LISTA_MAX = 20e3;                 // la lista, letta
const PONTE_LISTA_RIPROVA = 8e3;              // una scheda che in tanto non ha ancora chiesto chi è: si riapre la lista, una volta (è una lettura)
const PONTE_LISTA_OGNI = 10 * 60e3;           // per paziente, al più una lettura della sua lista ogni 10 minuti (una rifiutata prima di aprire non conta)
const PONTE_LISTA_SMART = 10e3;               // la smart che si sta rileggendo: si aspetta un poco, poi no
const PONTE_LISTA_GRAVE = "Errore grave: la riga della lista sul PC è di un altro paziente";
const ponteListeTutte = async () => (await chrome.storage.session.get(PONTE_LISTE))[PONTE_LISTE] || {};
let ponteFilaListe = Promise.resolve();
const ponteListeCambia = (fn) => (ponteFilaListe = ponteFilaListe.then(async () => {
  const v = await ponteListeTutte();
  const r = fn(v);
  await chrome.storage.session.set({ [PONTE_LISTE]: v });
  return r;
}).catch(() => null));
// la lista dell'area: solo la pagina del menu, senza altro (mai un modulo, mai un parametro in più)
const ponteUrlLista = (url) => {
  try {
    const u = new URL(url);
    return sulGestionale(url) && /\/menuPso\.do$/i.test(u.pathname) && [...u.searchParams.keys()].join() === "MVPG" && u.searchParams.get("MVPG") === "PsoPazientiAmbulatorio" ? u.href : "";
  } catch { return ""; }
};
// l'episodio della risposta: quello vero, se la lista l'ha dato
const ponteEpDi = (r, ep) => (r && r.dati && r.dati.rinomina && r.dati.rinomina.da === ep ? r.dati.rinomina.a : r && r.rinomina && r.rinomina.da === ep ? r.rinomina.a : ep);
function ponteRinominato(r, da, a) {
  if (!r || da === a) return r;
  if (r.ok && r.dati && typeof r.dati === "object") r.dati = { ...r.dati, rinomina: { da, a } };
  else r.rinomina = { da, a };
  return r;
}
// Una lettura del telefono (`fai`, col suo episodio) per chi forse il PC conosce solo dalla smart.
async function ponteConLista(d, a, fai) {
  // già trovato (un'altra domanda partita insieme, o un telefono rimasto indietro): col suo episodio
  const gia = a.ep ? pt.rinominati.get(a.ep) : null;
  if (gia && ponteOra() - gia.ts < PONTE_REGISTRO) return ponteRinominato(await fai({ ...a, ep: gia.a }), a.ep, gia.a);
  const r = await fai(a);
  const smart = r && (r.ok ? r.dati && r.dati.smart : r.smart);
  // (solo col tocco del medico: una domanda partita da sé non apre niente)
  if (!smart || !smart.qui || d.auto || !a.ep) return r;
  const j = await ponteListaSotto(a.ep);
  if (!j.ok) {
    // com'era (la riga «apri una volta la lista …»), col perché; un'altra area: il telefono offre il passaggio
    const s2 = { ...(j.altra ? { altra: true } : { qui: true }), perche: j.grave ? PONTE_LISTA_GRAVE : corto(j.testo || "", 120) };
    if (r.ok && r.dati) r.dati = { ...r.dati, smart: s2 };
    else if (r) r.smart = s2;
    return r;
  }
  return ponteRinominato(await fai({ ...a, ep: j.ep }), a.ep, j.ep);
}
// UNA scheda alla volta, nella stessa fila delle letture dei valori (per tutto il browser);
// lo stesso paziente chiesto due volte è una lettura sola
function ponteListaSotto(ep) {
  const gia = pt.listaPer.get(ep);
  if (gia && gia.promessa) return gia.promessa;
  if (gia && ponteOra() - gia.ts < PONTE_LISTA_OGNI) return Promise.resolve({ ok: false, testo: "la lista della sua area l'ho già letta da poco, e non c'era" });
  const job = { ts: ponteOra(), promessa: null };
  const parti = () => ponteListaApri(ep);
  job.promessa = (ponteFilaSotto = ponteFilaSotto.then(parti, parti))
    .catch((e) => ({ ok: false, testo: `la scheda della lista non si apre (${corto(e && e.message || e, 60)})` }))
    .then((x) => { if (x && x.rifiutata && pt.listaPer.get(ep) === job) pt.listaPer.delete(ep); return x; })   // (rifiutata prima di aprire: non conta)
    .finally(() => { job.promessa = null; });
  pt.listaPer.set(ep, job);
  return job.promessa;
}
async function ponteListaApri(ep) {
  const no = (testo) => ({ ok: false, rifiutata: true, testo });
  // (mai una pagina del gestionale mentre un motore inserisce esami, né con un carrello aperto: regola 19)
  if (typeof dopoIlMotore === "function") await dopoIlMotore();
  if (typeof motoreAlLavoro === "function" && motoreAlLavoro(await ordLeggi().catch(() => []))) return no("un ordine sta lavorando sul PC: riprova quando ha finito");
  if (typeof carrelloAperto === "function" && await carrelloAperto()) return no("c'è un carrello aperto sul PC: riprova quando hai finito di ordinare");
  for (const fine = ponteOra() + PONTE_LISTA_SMART; typeof sottoVive === "function" && (await sottoVive().catch(() => [])).some(([, x]) => x.cosa === "smart");) {
    if (ponteOra() >= fine) return no("il PC sta rileggendo la lista smart: riprova fra poco");
    await attendi(500);
  }
  if (pt.areaRq.size) return no("il PC sta passando a un'altra area: riprova fra poco");
  // chi è, e il link della lista, da una scheda del medico
  const c = await ponteSuScheda("listaChi", { ep });
  if (!c.ok && c.smart && c.smart.altra) return { ...no("il gestionale sul PC è ora su un'altra area"), altra: true };
  if (!c.ok) return no(c.errore || "il gestionale sul PC non risponde");
  if (c.dati.gia) return { ok: true, ep: c.dati.ep };
  const u = ponteUrlLista(c.dati.url), x = c.dati;
  if (!u) return no("indirizzo della lista dell'area inatteso");
  if (typeof x.k !== "string" || !x.k || x.k.length > 48 || typeof x.nome !== "string" || !x.nome || typeof x.nato !== "string" || !/^[0-9a-z]{1,10}$/.test(x.nato)) return no("paziente non valido");
  const chi = { ep, k: x.k, nome: x.nome.slice(0, 60), nato: x.nato };
  const davanti = (await ponteSchede())[0];
  const vuota = { url: "about:blank", active: false };
  const t = await chrome.tabs.create(davanti ? { ...vuota, windowId: davanti.windowId, index: davanti.index + 1 } : vuota)
    .catch(() => chrome.tabs.create(vuota));
  let risolvi;
  const promessa = new Promise((r) => { risolvi = r; });
  pt.liste.set(t.id, { ...chi, risolvi, visto: false });
  await ponteListeCambia((v) => { v[t.id] = { ts: ponteOra() }; });
  const tempo = setTimeout(() => ponteListaFine(t.id, { ok: false, testo: "la lista non è arrivata in tempo" }), PONTE_LISTA_MAX);
  const riprova = setTimeout(() => {
    const w = pt.liste.get(t.id);
    if (w && !w.visto) chrome.tabs.update(t.id, { url: u }).catch(() => {});
  }, PONTE_LISTA_RIPROVA);
  try {
    await chrome.tabs.update(t.id, { url: u, autoDiscardable: false });
  } catch {
    ponteListaFine(t.id, { ok: false, testo: "la lista dell'area sul PC non si apre" });
  }
  const esito = await promessa;
  clearTimeout(tempo);
  clearTimeout(riprova);
  if (esito.ok) pt.rinominati.set(ep, { a: esito.ep, ts: ponteOra() });
  if (esito.grave && typeof segnaErrore === "function") segnaErrore("lista telefono", { perche: corto(esito.grave, 60), grave: true });
  const paz = corto(c.dati.nome, 40) || "un paziente";
  ponteNota(esito.ok ? `Lista ${corto(esito.area, 30) || "dell'area"} letta dietro: trovato ${paz}` : `Lista dell'area per ${paz}: ${esito.grave ? PONTE_LISTA_GRAVE : corto(esito.testo, 100)}`);
  await ponteScriviStato();
  return esito;
}
async function ponteListaFine(id, esito) {
  const w = pt.liste.get(id);
  pt.liste.delete(id);
  const c = await ponteListeCambia((v) => { const c = v[id]; delete v[id]; return c; });
  if (!c && !w) return false;
  const t = await chrome.tabs.get(id).catch(() => null);
  if (t && !t.active) await chrome.tabs.remove(id).catch(() => {});
  if (w) w.risolvi(esito);
  return true;
}

// ------------------------- «Passa il PC all'area X e apri ROSSI M.» dal telefono
// Chi il PC conosce solo dalla smart sta in un'altra area: il tocco del medico
// sul telefono è un clic sulla sua riga della lista smart, sul PC — nella sua
// scheda del gestionale davanti (la più recente; mai una di sottofondo):
// PsoPsoImposta, l'area (una sola, riconosciuta dal nome), «Conferma», la
// lista dell'area e il link della sua riga (apriArea/areaVaiQui, core.js).
// NON è una lettura: cambia l'area della sessione del gestionale, per tutte
// le schede. Una volta per tocco: il numero `rq` (`ponte.area.rq`, annotato
// «inviato» prima di darlo alla scheda) — rimandato, ha la stessa risposta, e
// dopo un riavvio a metà è «incerto», mai un secondo passaggio. Mai con un
// ordine al lavoro o in coda, un carrello aperto, la smart che si rilegge, una
// scheda di sottofondo del telefono al lavoro, un passaggio d'area già in
// corso (quello del medico o di un ordine).
const PONTE_AREA_RQ = "ponte.area.rq";        // storage.session: i passaggi d'area dal telefono, per numero: { fase, esito }
const PONTE_AREA_MAX = 60e3;                  // Imposta, «Conferma» (al più due), la lista, la riga: la scheda ha 45 secondi (AREA_VAI_MS)
const ponteAreaRq = PsaArchivio.registro({ area: "session", chiave: PONTE_AREA_RQ, n: 60, ms: PONTE_REGISTRO, ora: () => ponteOra() });
const ponteAreaRqTutti = ponteAreaRq.tutti;
const ponteAreaRqScrivi = (rq, x) => ponteAreaRq.scrivi(rq, x);
function ponteAreaApri(d) {
  const a = ponteArgomenti(d), rq = typeof d.rq === "string" && /^[\w-]{8,40}$/.test(d.rq) ? d.rq : "";
  if (!rq || !a.ep) return Promise.resolve({ ok: false, errore: "Richiesta non valida: niente cambiato" });
  // lo stesso numero che sta andando: la sua risposta
  if (pt.areaRq.has(rq)) return pt.areaRq.get(rq);
  const p = (async () => {
    const prima = (await ponteAreaRqTutti())[rq];
    if (prima && prima.esito) return prima.esito;   // com'è andata
    // (il service worker è ripartito dopo averlo dato alla scheda: non si sa, e non si rifà)
    if (prima && prima.fase === "inviato") return { ok: false, incerto: true, errore: ponteNonSo("il cambio d'area") };
    // Come un ordine: più di 30 secondi dopo il tocco (rimasto in una presa morta, rimandato tardi) non si
    // fa — il medico intanto fa altro. `nato`: l'ora del tocco, sull'orologio del PC. (Annotato: rimandato, lo stesso.)
    const eta = ponteOra() - d.nato;
    if (!Number.isFinite(d.nato) || eta > PONTE_ORDINE_MAX || eta < -PONTE_ORDINE_MAX) {
      const esito = { ok: false, scaduto: true, errore: "Scaduta: niente cambiato" };
      ponteNota("iPhone · «Passa il PC all'area» arrivato tardi: scaduto, niente cambiato");
      await ponteScriviStato();
      await ponteAreaRqScrivi(rq, { fase: "fatto", esito }).catch(() => {});
      return esito;
    }
    return ponteAreaApriOra(a.ep, rq, d.terapia === true);
  })();
  pt.areaRq.set(rq, p);
  p.finally(() => pt.areaRq.delete(rq)).catch(() => {});
  return p;
}
// Dopo il clic sulla sua riga, la scheda del medico va sulla pagina del paziente: si risponde al
// telefono quando lei c'è e risponde (al più 10 secondi) — così le domande che il telefono fa
// subito dopo (l'elenco, gli esiti) non trovano una pagina a metà.
async function ponteAreaAtterrato(id, ep) {
  for (const fine = ponteOra() + 10e3; id != null && ponteOra() < fine; await attendi(300)) {
    const t = await chrome.tabs.get(id).catch(() => null);
    if (!t) return;
    let su = false;
    try { su = t.status === "complete" && new URL(t.url || "").searchParams.get("EPISODIO_ID") === ep; } catch { /* non ancora */ }
    if (!su) continue;
    const r = await Promise.race([chrome.tabs.sendMessage(id, { t: "ponteEsegui", cmd: "eo", args: {} }).catch(() => null), attendi(2000, null)]);
    if (r && r.ok) return;
  }
}
// (`terapia`: il tocco sotto «Sul PC è aperta l'area …» della Terapia — la sua pagina c'è, ma senza il pulsante
// «Terapia» finché il gestionale è sull'area di prima: si passa all'area lo stesso, con gli stessi controlli. Il
// telefono poi non rimanda niente da sé: «Conferma» lo ripreme il medico, con lo stesso numero della terapia.)
async function ponteAreaApriOra(ep, rq, terapia = false) {
  let nota = "";
  const fatto = async (esito) => {
    ponteNota(`iPhone · «Passa il PC all'area»${terapia ? " (Terapia)" : ""}${nota ? ` per ${nota}` : ""}: ${esito.ok ? (esito.dati.gia ? (terapia ? "già su quell'area, niente cambiato" : "già con la sua pagina, niente cambiato") : `gestionale ora sull'area ${esito.dati.area}`) : esito.errore}`);
    await ponteScriviStato();
    await ponteAreaRqScrivi(rq, { fase: "fatto", esito }).catch(() => {});   // (chi lo rimanda ha la stessa risposta)
    return esito;
  };
  const no = (errore, extra = {}) => fatto({ ok: false, errore, ...extra });
  const l = await ordLeggi().catch(() => []);
  if ((typeof motoreAlLavoro === "function" && motoreAlLavoro(l)) || l.some((x) => x && x.stato === "coda")) return no("Un ordine sta lavorando sul PC: riprova quando ha finito — niente cambiato");
  if (typeof carrelloAperto === "function" && await carrelloAperto()) return no("C'è un carrello aperto sul PC: riprova quando hai finito di ordinare — niente cambiato");
  if (typeof sottoVive === "function" && (await sottoVive().catch(() => [])).some(([, x]) => x.cosa === "smart")) return no("Il PC sta rileggendo la lista smart: riprova fra poco — niente cambiato");
  if (pt.valori.size || pt.cartelle.size || pt.accette.size || pt.liste.size || [...pt.terapie.values()].some((w) => !w.fermo)) {
    return no("Il PC sta leggendo dietro per il telefono: riprova fra poco — niente cambiato");
  }
  // annotato PRIMA di darlo alla scheda: rimandato dopo un riavvio, non si rifà
  try { await ponteAreaRqScrivi(rq, { fase: "inviato" }); } catch { return { ok: false, errore: "Il PC non riesce ad annotarlo: niente cambiato" }; }
  let arriva;
  const arrivo = new Promise((r) => { arriva = r; });
  pt.areaAttese.set(rq, arriva);
  try {
    // la scheda del medico davanti (la più recente); una che non può (la pagina d'accesso, senza pannello) passa alla prossima
    let r = null;
    const perche = new Set();
    for (const t of await ponteSchede()) {
      r = await Promise.race([chrome.tabs.sendMessage(t.id, { t: "ponteEsegui", cmd: "areaApri", args: { ep, rq, ...(terapia ? { terapia: true } : {}) } }).catch(() => null), attendi(10e3, { no: "tempo" })]);
      if (r && !r.no) break;
      perche.add(r ? r.no : "assente");
      r = null;
      if (perche.has("tempo")) break;   // (una scheda che tace può averlo fatto: non lo si dà a un'altra)
    }
    if (!r) {
      if (perche.has("tempo")) return fatto({ ok: false, incerto: true, errore: "Il gestionale sul PC tarda: guarda su che area è prima di riprovare" });
      if (perche.has("login")) return no("Gestionale da riaprire: sul PC la sessione è scaduta", { sessione: true });
      return no(perche.size ? "Sul PC apri la lista del pronto soccorso o un paziente, nel gestionale — niente cambiato" : "Apri il gestionale sul PC", perche.size ? {} : { senzaGestionale: true });
    }
    nota = corto(r.dati && r.dati.nome, 40);
    if (r.registro) delete r.registro;
    if (!r.ok) return no(r.errore || "Non cambiato");
    if (r.dati.gia) return fatto({ ok: true, dati: { ep: String(r.dati.ep || ep), gia: true, ...(terapia && r.dati.area ? { area: corto(r.dati.area, 40) } : {}) } });
    const area = corto(r.dati.area, 40);
    ponteNota(`iPhone · passo il gestionale all'area ${area}${nota ? ` per aprire ${nota}` : ""}`);
    await ponteScriviStato();
    const e = await Promise.race([arrivo, attendi(PONTE_AREA_MAX, null)]);
    if (!e) return fatto({ ok: false, incerto: true, errore: `Non so se il PC è passato all'area ${area}: guardalo sul PC` });
    if (e.ok && /^[\w.-]{1,40}$/.test(String(e.ep || ""))) {
      await ponteAreaAtterrato(e.tab, e.ep);
      return fatto({ ok: true, dati: { ep: e.ep, da: ep, area: corto(e.area, 40) || area } });
    }
    if (e.cambiata) return fatto({ ok: false, cambiata: true, errore: `PC ora sull'area ${area}, ma ${corto(e.testo, 120) || "il paziente non si apre"}` });
    return no(`Non cambiato: ${corto(e.testo, 120) || "il gestionale non è passato all'area"}`);
  } finally {
    pt.areaAttese.delete(rq);
  }
}

// ------------------------------------------- gli ordini partiti dal telefono
// L'ordine fa il giro di sempre (scheda di sottofondo, controlli, conferma,
// etichette): qui lo si guarda passare in `ordini` e si racconta al telefono
// con le parole che bg.js scrive (`pubblico`, e `pubblico.tel` dove il telefono
// dice altro). Un ordine che sparisce da `ordini` (etichette prese da una
// scheda, ✕ sul PC) resta com'era l'ultima volta.
const PONTE_FINALI = new Set(["avviso", "errore", "chiusa", "interrotto"]);
function ponteStatoOrdine(m, rec) {
  const esami = Array.isArray(m.esami) ? m.esami : rec && Array.isArray(rec.nomi) && rec.nomi.length ? rec.nomi.slice(0, 12).map((x) => corto(x, 40)) : null;
  const base = { id: m.id, ep: m.ep, paziente: m.paziente, n: m.n, rx: m.rx, ts: m.ts, ...(esami ? { esami } : {}) };
  if (!rec) {
    if (m.stato === "coda") return { ...base, stato: "tolto", tono: "err", titolo: NON_PARTITA, testo: "niente inviato", dettaglio: "tolto dalla coda sul PC", fine: true };
    // sparito prima della conferma: non si sa che cosa è entrato
    if (["", "avvio", "corre"].includes(m.stato || "")) {
      return { ...base, stato: "perso", tono: "warn", titolo: DA_CONTROLLARE, testo: GUARDA, dettaglio: "l'ordine non risulta più sul PC", fine: true };
    }
    // etichette in attesa che spariscono: una scheda del PC le ha prese per stamparle
    if (m.stato === "stampa") return { ...base, stato: "preso", tono: "ok", titolo: CONFERMATA, testo: "Etichette prese in stampa sul PC", dettaglio: "", fine: true };
    return { ...m, fine: true };
  }
  const p = { ...rec.pubblico, ...(rec.pubblico && rec.pubblico.tel) };
  // «Stampa sul PC»: la stazione non risponde (ancora prima dell'ordine), o non ha stampato le sue etichette.
  // (Mai per un foglio «forse stampato» — arrivato, risposta persa —: dal telefono non si vede il PC, e due etichette non si rischiano)
  const f = Array.isArray(rec.fogli) ? rec.fogli : [];
  const qui = rec.dest === "stazione" && (["coda", "avvio", "corre"].includes(rec.stato) ? !!rec.stazioneMuta
    : !!rec.stampa && ["stampa", "avviso"].includes(rec.stato) && f.some((x) => x.stato === "fallito") && !f.some((x) => x.stato === "sconosciuto"));
  return { ...base, stato: rec.stato, tono: p.tono || "run", titolo: corto(p.titolo, 80), testo: corto(p.testo, 200),
    dettaglio: corto(p.dettaglio, 240), quieto: !!p.quieto, fine: PONTE_FINALI.has(rec.stato), ...(qui ? { qui: true } : {}) };
}
async function ponteOrdiniMemo() {
  const l = (await chrome.storage.session.get(PONTE_ORDINI))[PONTE_ORDINI];
  return (Array.isArray(l) ? l : []).filter((m) => ponteOra() - (m.ts || 0) < 6 * 3600e3);
}
// quello che il telefono vede: gli ordini, e quelli che una scheda sta ancora preparando
async function ponteOrdiniTel() {
  await ponteSegnaOrdini([]);
  return [...await ponteOrdiniMemo(), ...pt.inVolo.values()];
}
let ponteFilaOrdini = Promise.resolve();
const ponteInFilaOrdini = (fn) => (ponteFilaOrdini = ponteFilaOrdini.then(fn, fn));
// (quali esami, in breve: due carte «Confermata · 1 esame» uguali non dicono niente)
const ponteMemo = (o) => ({ id: o.id, ep: corto(o.ep, 40), paziente: corto(o.paziente, 60), n: Number(o.n) || 0,
  rx: !!o.rx || /r$/.test(o.id), ts: ponteOra(), stato: "", fine: false,
  ...(Array.isArray(o.nomi) && o.nomi.length ? { esami: o.nomi.slice(0, 12).map((x) => corto(x, 40)) } : {}) });
function ponteSegnaOrdini(nuovi) {
  return ponteInFilaOrdini(async () => {
    const memo = await ponteOrdiniMemo();
    for (const o of nuovi) if (o && typeof o.id === "string" && !memo.some((m) => m.id === o.id)) memo.push(ponteMemo(o));
    await ponteAggiornaOrdini(memo, await ordLeggi());
  });
}
const ponteDelTelefono = (memo, l) => l.filter((x) => typeof x.id === "string" && x.id.startsWith("tel") && !memo.some((m) => m.id === x.id));
async function ponteAggiornaOrdini(memo, l) {
  // anche quelli nati da un comando la cui risposta si è persa: sono del telefono
  const adottati = ponteDelTelefono(memo, l);
  for (const o of adottati) memo.push(ponteMemo(o));
  let cambiato = adottati.length > 0;
  for (let i = 0; i < memo.length; i++) {
    if (memo[i].fine) continue;
    const nuovo = ponteStatoOrdine(memo[i], l.find((x) => x.id === memo[i].id));
    if (JSON.stringify(nuovo) === JSON.stringify(memo[i])) continue;
    memo[i] = nuovo; cambiato = true;
    await ponteInvia(pt.sessione, { evento: "ordine", ordine: nuovo });
  }
  if (cambiato) await chrome.storage.session.set({ [PONTE_ORDINI]: memo.slice(-20) });
}
// Le stampe del PC cambiate (la stampa automatica accesa o spenta, la stazione
// collegata o tolta): il telefono collegato lo sa subito — i suoi bottoni di
// stampa si accendono o si spengono col perché (ponteStampaDove), senza riaprire.
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !(ch[PONTE_K.stampa] || ch[PONTE_K.stazioneCoppia] || ch[PONTE_K.stazioneCoppie] || ch[PONTE_K.stampaAlias]) || !pt.sessione) return;
  ponteStampaDove().then((stampa) => ponteInvia(pt.sessione, { evento: "stampa", stampa })).catch(() => {});
});
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "session" || !ch[PONTE_K.ordini]) return;
  const l = Array.isArray(ch[PONTE_K.ordini].newValue) ? ch[PONTE_K.ordini].newValue : [];
  ponteInFilaOrdini(async () => {
    const memo = await ponteOrdiniMemo();
    if (memo.some((m) => !m.fine) || ponteDelTelefono(memo, l).length) await ponteAggiornaOrdini(memo, l);
  }).catch(() => {});
});

// --------------------------------------------- le pagine dell'estensione e del gestionale
function ponteDaPagina(msg, sender, reply) {
  if (!msg || typeof msg !== "object" || typeof msg.t !== "string" || !msg.t.startsWith("ponte")) return;
  const estensione = !!sender && typeof sender.url === "string" && sender.url.startsWith(chrome.runtime.getURL(""));
  const gestionale = !!sender && !!sender.tab && sulGestionale(sender.url);
  const fai = (fn) => {
    ponteCaricato.then(fn).then(reply, (e) => reply({ ok: false, why: corto(e && e.message || e, 80) }));
    return true;
  };
  // Una pagina del gestionale si è aperta (una volta, al suo caricamento: `login`, se è la pagina
  // d'accesso): il PC sta sul ponte finché serve. Nel ripiego anche ogni 30 secondi, come fino alla 3.86.
  // Al caricamento (non la sveglia dei 30 secondi) il ponte serve adesso: la presa caduta non aspetta il
  // tentativo in programma ("ora": un 4403 resta fermo), né quella della stazione di stampa.
  if (msg.t === "ponteSveglia" && (estensione || gestionale)) {
    return fai(async () => {
      if (gestionale && typeof msg.login === "boolean") await ponteSegnaAccesso(sender.tab.id, msg.login);
      const ora = gestionale && msg.login === false ? "ora" : false;
      await ponteAvvia(true, ora);
      if (typeof staCambio === "function") staCambio(ora);
      return { ok: true };
    });
  }
  if (msg.t === "ponteScollega" && (estensione || gestionale)) return fai(async () => { await ponteFine("scollegata dal PC"); return { ok: true }; });
  // Una scheda del gestionale è sulla pagina d'accesso: senza il gestionale
  // il ponte non fa niente, e la sessione si chiude. L'associazione resta:
  // rientrati nel gestionale, il telefono riapre con un tocco, senza QR. (E
  // quella scheda non tiene più il PC sul ponte: se è l'ultima, due minuti.)
  if (msg.t === "ponteLogin" && gestionale) {
    return fai(async () => {
      await ponteSegnaAccesso(sender.tab.id, true);
      await ponteAzzera();   // (prima della fine: il telefono, ricollegandosi, butta le copie degli esiti)
      await ponteFine("login");
      if (typeof ponteImmDimentica === "function") await ponteImmDimentica();   // (le copie delle immagini: col turno)
      await ponteAssicura();
      if (typeof staCambio === "function") staCambio();
      return { ok: true };
    });
  }
  // Chi è loggato nel gestionale su questo PC, letto dalla pagina dal content
  // script: solo il nome, per il «Sola lettura · gestionale di …» (il 👁️ e il ⋯) del
  // telefono. Informazione, mai un blocco: non lega niente e non apre sessioni.
  if (msg.t === "ponteOperatore" && gestionale) {
    return fai(async () => {
      const nome = typeof msg.nome === "string" ? msg.nome.replace(/\s+/g, " ").trim().slice(0, 60) : "";
      if (nome) await chrome.storage.session.set({ [PONTE_OPERATORE]: { nome, ts: ponteOra() } });
      if (nome) await ponteOperatoreVisto(nome);   // (3.87: un altro utente ferma il telefono, finché non lo si riconferma)
      return { ok: true };
    });
  }
  // (la pagina in una scheda: quando nel pannello non si apre. L'indirizzo
  // dinamico di getURL vale per la cornice nel gestionale, non per una scheda)
  if (msg.t === "ponteApri" && gestionale) {
    return fai(async () => {
      const t = sender.tab, url = new URL("ponte.html", chrome.runtime.getURL("")).href;
      await chrome.tabs.create({ url, windowId: t.windowId, index: t.index + 1 })
        .catch(() => chrome.tabs.create({ url }));
      return { ok: true };
    });
  }
  // la pagina di un paziente aperta dal medico: la sua cartella, per il telefono (solo con un iPhone associato)
  if (msg.t === "ponteCartellaLetta" && gestionale) {
    return fai(async () => {
      const c = msg.cartella;
      if (!pt.coppia || typeof msg.ep !== "string" || !/^[\w.-]{1,40}$/.test(msg.ep) || !c || c.ep !== msg.ep || pt.cartelle.has(sender.tab.id)) return { ok: false };
      await ponteCartellaMemoScrivi(msg.ep, { ...c, letto: ponteOra() });
      return { ok: true };
    });
  }
  // la scheda della cartella sta per cliccare «Conferma»: da qui in poi si verifica, non si ricompila
  if (msg.t === "ponteCartellaInvio" && gestionale) {
    return fai(async () => {
      const w = pt.cartelle.get(sender.tab.id);
      if (!w || w.fase !== "compila") return { ok: false };
      w.fase = "inviato";
      return { ok: true };
    });
  }
  if (msg.t === "ponteCartellaFatto" && gestionale) {
    return fai(async () => {
      const id = sender.tab.id, w = pt.cartelle.get(id);
      const nomi = (l) => (Array.isArray(l) && w ? l.filter((n) => w.campi[n]) : []);
      // (3.98.5 `gia`: i campi avevano già, sul PC, i testi nuovi — un salvataggio rimandato dopo che era riuscito: niente cliccato)
      const gia = msg.gia === true && !!msg.ok && !!w && w.fase !== "inviato";
      const esito = { ok: !!msg.ok && !!w && (w.fase === "inviato" || gia), testo: corto(msg.testo, 120), incerto: !!msg.incerto, ...(gia ? { gia: true } : {}) };
      if (nomi(msg.cambiati).length) esito.cambiati = nomi(msg.cambiati);
      if (nomi(msg.chiusi).length) esito.chiusi = nomi(msg.chiusi);
      if (w && msg.verificati && typeof msg.verificati === "object") esito.verificati = Object.fromEntries(Object.keys(w.campi).map((n) => [n, msg.verificati[n] === true]));
      if (w && msg.letta && msg.letta.ep === w.ep && Array.isArray(msg.letta.campi)) {
        // (con le allergie della stessa pagina, con le parole del PC: per la riga sotto il nome sul telefono)
        const all = msg.letta.allergie;
        esito.letta = { ep: w.ep, letto: ponteOra(), campi: msg.letta.campi,
          ...(all && ["nl", "nega", "ros", "nc"].includes(all.k) && typeof all.t === "string" ? { allergie: { k: all.k, t: all.t.slice(0, 420) } } : {}) };
      }
      return { ok: await ponteCartellaFine(id, esito) };
    });
  }
  // la pagina delle terapie aperta dal medico: quello che mostra, per il telefono (solo con un iPhone associato)
  if (msg.t === "ponteTerapieLette" && gestionale) {
    return fai(async () => {
      if (!pt.coppia || typeof msg.ep !== "string" || !/^[\w.-]{1,40}$/.test(msg.ep) || !msg.lettura || msg.lettura.ep !== msg.ep || pt.terapie.has(sender.tab.id)) return { ok: false };
      await ponteTerapiaMemoScrivi(msg.ep, { ...msg.lettura, letto: ponteOra() });
      return { ok: true };
    });
  }
  // la scheda della Terapia sta per premere il pulsante «Terapia» del paziente (o, tenuta, il «Prescrizione» della pagina)
  if (msg.t === "ponteTerapiaPagina" && gestionale) {
    return fai(async () => {
      const w = pt.terapie.get(sender.tab.id);
      if (!w || (w.fase !== "apro" && w.fase !== "rileggo")) return { ok: false };
      w.fase = "pagina";
      return { ok: true };
    });
  }
  // …e il «Conferma» della pagina: annotato PRIMA (il numero in storage.session):
  // da qui in poi la pagina che torna si guarda e basta, anche dopo un riavvio
  if (msg.t === "ponteTerapiaInvio" && gestionale) {
    return fai(async () => {
      const w = pt.terapie.get(sender.tab.id);
      if (!w || w.fase !== "pagina" || w.job.cosa !== "aggiungi" || !w.job.rq) return { ok: false };
      w.fase = "inviato";
      w.prima = Array.isArray(msg.prima) ? msg.prima.filter((x) => typeof x === "string").slice(0, 400) : [];
      try { await ponteTerapiaRqScrivi(w.job.rq, { ep: w.ep, fase: "inviato" }); }
      catch { await ponteTerapiaFine(sender.tab.id, { ok: false, testo: "il PC non riesce ad annotarlo: niente premuto" }); return { ok: false }; }
      return { ok: true };
    });
  }
  if (msg.t === "ponteTerapiaFatto" && gestionale) {
    return fai(async () => {
      const id = sender.tab.id, w = pt.terapie.get(id), cosa = w?.job?.cosa || "";   // (tenuta, ferma: nessun lavoro)
      // «Confermata» solo dopo il clic annotato; leggere e cercare solo dalla pagina delle terapie
      const ok = !!msg.ok && !!w && w.fase === (cosa === "aggiungi" ? "inviato" : "pagina");
      const esito = { ok, testo: corto(msg.testo, 160), incerto: !!msg.incerto || (!!w && w.fase === "inviato" && !ok), gia: msg.gia === true, perche: corto(msg.perche, 40) };
      if (typeof msg.grave === "string" && msg.grave) esito.grave = corto(msg.grave, 40);
      // (il gestionale su un'altra area — terapiaAltraArea, core.js —: solo PRIMA di ogni clic nella pagina, sulla pagina
      // del paziente o, tenuta, prima del «Prescrizione»: niente premuto, quindi lo stesso numero si può rifare)
      const ar = ponteTerapiaArea(msg.area);
      if (!ok && ar && w && (w.fase === "apro" || w.fase === "rileggo")) esito.area = ar;
      // (il pulsante «Terapia» o «Prescrizione» c'è ma spento — il paziente in sola lettura, senzaPulsanteTer in
      // 76-ponte-gestionale.js —: anche questo solo prima di ogni clic, niente premuto — il numero resta aperto)
      else if (!ok && esito.perche === "pulsante spento" && w && (w.fase === "apro" || w.fase === "rileggo")) esito.spento = true;
      const l = w ? ponteTerapiaPulita(msg.lettura) : null;
      if (l && l.ep === w.ep) esito.lettura = l;
      if (ok && cosa === "cerca") esito.voci = (Array.isArray(msg.voci) ? msg.voci : []).filter((x) => typeof x === "string").map((x) => x.slice(0, 200)).slice(0, 40);
      if (ok && cosa === "aggiungi") esito.riga = (ponteTerapiaPulita({ righe: [msg.riga] }) || { righe: [] }).righe[0] || null;
      // (una ricerca riuscita — il foglio «＋ Farmaco» è aperto sul telefono —: la scheda resta, ferma sulla pagina, per
      // il lavoro dopo; una lettura sola e un'aggiunta la chiudono)
      const fatto = await ponteTerapiaFine(id, esito, ok && cosa === "cerca");
      // Non la si tiene più: finita per tempo (o da ponteControlla) mentre lavorava, e non chiusa perché il medico
      // c'era entrato. La «Lasciata» le è arrivata a metà lavoro, e lì non conta: glielo si dice adesso.
      if (!fatto && !w) return { ok: false, lasciata: true };
      return { ok: fatto };
    });
  }
  // «Farmaci» nella Tabella esami (54-tabella-esami.js): la Terapia del telefono, partita dalla scheda del
  // medico sul PC. Lo stesso comando che manda il telefono — terapie, terapiaCerca, terapiaAggiungi (col suo
  // numero rq), terapiaFine — per la stessa strada, ponteRisposta: la sola lettura, la pausa, il paziente
  // controllato nella scheda (ponteEsegui), la scheda dietro (ponteTerapiaSotto), «inviato» annotato prima
  // del clic, una volta sola per numero. Non serve un iPhone, né associato né collegato. Solo per l'episodio
  // della pagina che lo chiede: un'altra pagina non prescrive per un altro paziente.
  if (msg.t === "ponteTerapiaDalPc" && gestionale) {
    return fai(async () => {
      const d = msg.d && typeof msg.d === "object" && !Array.isArray(msg.d) ? msg.d : null;
      if (!d || !PONTE_TERAPIA_DAL_PC.has(d.cmd)) return { ok: false, errore: "Comando sconosciuto" };
      let epScheda = "";
      try { epScheda = new URL(sender.url).searchParams.get("EPISODIO_ID") || ""; } catch { /* niente */ }
      if (d.cmd !== "terapiaFine" && (!epScheda || d.ep !== epScheda)) return { ok: false, errore: "Non riconosco l'episodio di questa pagina: niente fatto" };
      if (d.cmd === "terapiaAggiungi" && typeof d.rq === "string" && /^[\w-]{8,40}$/.test(d.rq)) {
        const ora = ponteOra();
        for (const [k, ts] of pt.terapiaDalPc) if (ora - ts > PONTE_REGISTRO) pt.terapiaDalPc.delete(k);
        if (!pt.terapiaDalPc.has(d.rq)) pt.terapiaDalPc.set(d.rq, ora);
        while (pt.terapiaDalPc.size > 60) pt.terapiaDalPc.delete(pt.terapiaDalPc.keys().next().value);
      }
      return ponteRisposta(null, d);
    });
  }
  // la scheda di «Accetta in ambulatorio» ha la riga, e sta per cliccare la sua freccia:
  // annotato PRIMA (il numero in storage.session) — da qui in poi si guarda e basta
  if (msg.t === "ponteAccettaInvio" && gestionale) {
    return fai(async () => {
      const w = pt.accette.get(sender.tab.id), ep = typeof msg.ep === "string" && /^[\w.-]{1,40}$/.test(msg.ep) ? msg.ep : "";
      if (!w || w.fase !== "lista" || !ep || (w.ep && w.ep !== ep)) return { ok: false };
      w.fase = "inviato";
      w.ep = ep;
      try { await ponteAccettaRqScrivi(w.rq, { ep, fase: "inviato" }); }
      catch { await ponteAccettaFine(sender.tab.id, { ok: false, testo: "il PC non riesce ad annotarlo: niente cliccato" }); return { ok: false }; }
      return { ok: true };
    });
  }
  // …tornata sulla lista del triage, e lui non c'è più: va a guardare la lista dell'ambulatorio, una volta
  if (msg.t === "ponteAccettaVerifica" && gestionale) {
    return fai(async () => {
      const w = pt.accette.get(sender.tab.id);
      if (!w || w.fase !== "inviato") return { ok: false };
      w.fase = "verifica";
      return { ok: true };
    });
  }
  if (msg.t === "ponteAccettaFatto" && gestionale) {
    return fai(async () => {
      const id = sender.tab.id, w = pt.accette.get(id), dopo = ponteAccettaDopo(id);
      // «In ambulatorio» solo dopo il clic annotato
      const ok = !!msg.ok && dopo;
      const esito = { ok, testo: corto(msg.testo, 160), incerto: !!msg.incerto || (dopo && !ok), area: corto(msg.area, 40) };
      if (typeof msg.grave === "string" && msg.grave) esito.grave = corto(msg.grave, 40);
      return { ok: !!w && await ponteAccettaFine(id, esito) };
    });
  }
  // la scheda della lista dell'area ha letto: la sua riga (l'episodio), o perché no
  if (msg.t === "ponteListaFatto" && gestionale) {
    return fai(async () => {
      const id = sender.tab.id, w = pt.liste.get(id), ep = typeof msg.ep === "string" && /^[\w.-]{1,40}$/.test(msg.ep) ? msg.ep : "";
      const esito = msg.ok && ep ? { ok: true, ep, area: corto(msg.area, 40) } : { ok: false, testo: corto(msg.testo, 160), ...(msg.altra ? { altra: true } : {}),
        ...(typeof msg.grave === "string" && msg.grave ? { grave: corto(msg.grave, 40) } : {}) };
      return { ok: !!w && await ponteListaFine(id, esito) };
    });
  }
  // il passaggio d'area chiesto dal telefono è finito (areaVaiQui, in una scheda del medico): com'è andata
  if (msg.t === "ponteAreaFatto" && gestionale) {
    return fai(async () => {
      const arriva = typeof msg.rq === "string" ? pt.areaAttese.get(msg.rq) : null;
      if (!arriva) return { ok: false };
      pt.areaAttese.delete(msg.rq);
      arriva({ ok: !!msg.ok, ep: typeof msg.ep === "string" ? msg.ep : "", area: corto(msg.area, 40), testo: corto(msg.testo, 160), cambiata: !!msg.cambiata, tab: sender.tab.id });
      return { ok: true };
    });
  }
  // La scheda dei valori non è sulla pagina del paziente. Spesso il gestionale
  // ci passa sopra (una lista, un passaggio) e poi arriva da sé: si aspetta la
  // pagina dopo. Se non arriva, si riapre l'indirizzo del paziente, una volta;
  // poi si dice dov'è finita. La pagina di un altro paziente: subito.
  if (msg.t === "ponteValoriAltrove" && gestionale) {
    return fai(async () => {
      const id = sender.tab.id, w = pt.valori.get(id);
      if (!w) return { ok: false };
      clearTimeout(w.attesa);
      w.giri += 1;
      const dove = PONTE_PAGINE[msg.pagina] || (msg.pagina ? `«${corto(msg.pagina, 60)}»` : "un'altra pagina");
      const fallita = () => ponteValoriFine(id, { ok: false, testo: msg.altro ? "il gestionale ha aperto un altro paziente: niente letto" : `il gestionale ha aperto ${dove} invece della paziente: niente letto` });
      if (msg.altro || w.giri > 4) { await fallita(); return { ok: true }; }
      w.attesa = setTimeout(() => {
        if (pt.valori.get(id) !== w) return;
        if (w.riprovato) { fallita().catch(() => {}); return; }
        w.riprovato = true;
        chrome.tabs.update(id, { url: w.url }).catch(() => fallita().catch(() => {}));
      }, PONTE_ALTROVE_MS);
      return { ok: true };
    });
  }
  // i valori sono letti: la scheda resta per i referti non ancora caricati, e
  // il telefono ha la risposta col «fatto» — valori e referti, un tocco solo.
  // Allo scadere, quello che c'è: i valori letti (ponteValoriSotto).
  if (msg.t === "ponteValoriLetti" && gestionale) {
    return fai(async () => {
      const w = pt.valori.get(sender.tab.id);
      if (!w) return { ok: false };
      w.letti = { ok: !!msg.ok, testo: corto(msg.testo, 120) || "letti" };
      return { ok: true };
    });
  }
  if (msg.t === "ponteValoriFatto" && gestionale) {
    return fai(async () => ({ ok: await ponteValoriFine(sender.tab.id, { ok: !!msg.ok, testo: corto(msg.testo, 120) || (msg.ok ? "letti" : "non letti") }) }));
  }
  // Il ⟳ del tabellone: chi il medico ha aperto in questo turno (l'elenco lo fa la sua scheda, con gli
  // indirizzi che il gestionale ha dato) si rilegge dietro, uno alla volta. Un giro solo per volta.
  if (msg.t === "ponteTabellone" && gestionale) {
    return fai(async () => {
      if (ponteGiroTabellone) return { ok: false, why: "già in corso" };
      const buono = (x) => { try { return new URL(x.url).searchParams.get("EPISODIO_ID") === x.ep; } catch { return false; } };
      const l = (Array.isArray(msg.pazienti) ? msg.pazienti : []).filter((x) => x && typeof x.ep === "string" && /^[\w.-]{1,40}$/.test(x.ep)
        && typeof x.url === "string" && leggibileOrd(x.url) && buono(x)).slice(0, 40);
      if (!l.length) return { ok: true, n: 0 };
      ponteGiroTabellone = ponteTabelloneGiro(l).catch(() => {}).finally(() => { ponteGiroTabellone = null; });
      return { ok: true, n: l.length };
    });
  }
  // da qui, solo le pagine dell'estensione: la chiave (nel QR) non va mai a una pagina web
  if (!estensione) return reply({ ok: false, why: "non da qui" }), undefined;
  // la pagina del ponte aperta (chiede lo stato ogni 15 secondi): il PC sta sul ponte finché c'è
  if (msg.t === "ponteStato") {
    return fai(async () => {
      ponteUso.pagina = ponteOra();
      if (pt.coppia) await ponteAssicura();
      return { ok: true, stato: pontePubblico(), qr: ponteQr(), codice: pt.codice };
    });
  }
  if (msg.t === "ponteAssocia") {
    return fai(async () => {
      if (!pt.host) return { ok: false, why: "Ponte da configurare: in questa versione di PS Assist manca il suo indirizzo." };
      await ponteFine("nuova associazione");
      // (un QR nuovo al posto di un'associazione che un telefono ha usato: quel telefono ha la chiave dei pin — come
      // con «Revoca», passano a una nuova; il primo QR di un PC senza telefono no: appunti-sw.js, appuntiRuotaEntro)
      // (non quando quel telefono è di chi ha i pin e il QR lo fa un altro utente: appunti-sw.js, appuntiRuotaServe)
      if (typeof appuntiTimbra === "function") await appuntiTimbra().catch(() => {});
      if (pt.coppia && pt.coppia.usata && typeof appuntiRuotaEntro === "function"
        && (typeof appuntiRuotaServe !== "function" || await appuntiRuotaServe().catch(() => true))) await appuntiRuotaEntro().catch(() => {});
      const raw = PonteCripto.casuale(32);
      const ora = ponteOra(), id = ponteNuovoId(), K = await PonteCripto.chiaveDa(raw);
      const stanza = (await PonteCripto.chiaviCoppia(raw)).stanza, operatore = await ponteOperatoreOra();
      // la chiave nella cassa (i suoi byte solo per disegnare il QR, due minuti); su disco quello che non è segreto
      await ponteCassaScrivi({ id, k: K, qr: K, qrRaw: raw });
      await ponteScriviCoppia({ id, gen: 0, stanza, creata: ora, usata: false, dev: "", nTel: "", telProva: true, suQr: true, rinnovaOk: true, ...(operatore ? { operatore } : {}) });
      if (pt.avviso) pt.avviso = null;
      ponteNota(`Nuovo QR: il QR vale fino alle ${hhmmPonte(ora + PONTE_QR_MAX)}`);   // (l'ora che la pagina iPhone mostra: qrFino)
      // (finita la finestra del QR, la sua chiave non vale più: anche per la stanza del ripetitore)
      setTimeout(() => { ponteCaricato.then(() => ponteAvvia()).catch(() => {}); }, PONTE_QR_PRIMO + 61e3);
      await ponteAvvia(false);
      await ponteAssicura(true);   // (un QR nuovo: sul ponte adesso, senza aspettare un tentativo in programma)
      await ponteScriviStato();
      return { ok: true, qr: ponteQr(), codice: pt.codice, stato: pontePubblico() };
    });
  }
  if (msg.t === "ponteRevoca") {
    return fai(async () => {
      await ponteVia("revocata", "Associazione revocata: l'iPhone non entra più");
      // (3.87) la stazione di stampa che il telefono aveva collegato: la pagina chiede se scollegare anche lei
      const stazione = typeof stazioneDelTelefono === "function" ? stazioneDelTelefono() : "";
      return { ok: true, stato: pontePubblico(), ...(stazione ? { stazione } : {}) };
    });
  }
  // un altro utente nel gestionale: il medico riconferma l'iPhone (l'associazione è adesso di chi c'è)
  if (msg.t === "ponteRiconferma") return fai(async () => ({ ...(await ponteRiconferma()), stato: pontePubblico() }));
  // la stazione che il telefono vuole al posto di quella collegata: sostituirla (o no) lo decide il PC
  if (msg.t === "ponteStazioneConferma") {
    return fai(async () => {
      const r = typeof stazioneConferma === "function" ? await stazioneConferma(msg.si === true) : { ok: false, errore: "Stazione non disponibile" };
      ponteNota(msg.si === true ? (r.ok ? `Stazione di stampa sostituita dal PC: ${corto(r.dati.nome, 40)}` : `Stazione di stampa non sostituita: ${corto(r.errore, 100)}`) : "Stazione di stampa: sostituzione rifiutata sul PC");
      if (pt.avviso && /stazione/i.test(pt.avviso.testo)) pt.avviso = null;
      await ponteScriviStato();
      return { ...r, stato: pontePubblico() };
    });
  }
  if (msg.t === "ponteAvvisoVisto") return fai(async () => { pt.avviso = null; await ponteScriviStato(); return { ok: true }; });
  reply({ ok: false, why: "richiesta sconosciuta" });
}
chrome.runtime.onMessage.addListener(ponteDaPagina);
// Installata o aggiornata (aggiorna.js la ricarica anche col gestionale aperto): il PC torna sul ponte se
// serve, una volta — le schede aperte hanno il pannello di prima, e il telefono deve poter sentire «ricarica la pagina».
chrome.runtime.onInstalled?.addListener(() => { ponteCaricato.then(() => ponteAvvia()).catch(() => {}); });

// All'avvio del service worker: la chiave, il registro, e la sessione col
// telefono, se c'era (ponteSessioneRiprendi): la presa sta nel documento fuori
// schermo e non si è mai chiusa, e il telefono continua a parlare. Se non si
// ritrova (il browser riaperto, un'altra associazione), lo si dice. La presa non
// si apre per questo (ponteAvvia(false)): la apre solo quello che la fa servire.
const ponteCaricato = (async () => {
  await fuoriCaricato;
  const s = (await chrome.storage.session.get(PONTE_STATO))[PONTE_STATO];
  pt.registro = Array.isArray(s && s.registro) ? s.registro : [];
  if (s && s.fine) pt.fine = s.fine;
  if (s && s.avviso && typeof s.avviso.testo === "string") pt.avviso = s.avviso;
  await ponteAvvia(false);
  const ripresa = await ponteSessioneRiprendi();
  if (s && s.sessione && !ripresa) {
    pt.fine = { perche: "riavvio", testo: ponteFrase("riavvio"), ts: ponteOra() };
    ponteNota(`Sessione con l'iPhone chiusa — ${pt.fine.testo}`);
  }
  // (ripresa, ma passati i 3 minuti mentre dormiva: chiusa adesso, come avrebbe fatto il battito)
  if (pt.sessione && ponteOra() - pt.sessione.ultimo >= PONTE_INATTIVO) await ponteFine("inattivo");
  await ponteScriviStato();
})().catch(() => {});
