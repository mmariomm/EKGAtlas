/*
 * PS Assist sull'iPhone.
 *
 * Il pannello del pronto soccorso dal telefono, per quando il medico è
 * lontano dal PC. Questa pagina non parla col gestionale: parla col PC — con
 * l'estensione aperta lì — attraverso il ponte, che passa i messaggi senza
 * poterli leggere (cripto.js). Il PC esegue ogni comando con il codice di
 * sempre e risponde.
 *
 * Cosa resta sul telefono: la chiave dell'associazione (dal QR, una volta
 * per turno; non estraibile, in IndexedDB) e il numero di questo telefono (il
 * PC accetta solo il primo telefono che entra). E, dalla 3.94.3 (decisione del
 * medico), l'ultima copia di quello che il PC ha mandato — l'elenco, il
 * triage, la mappa, le copie degli esiti dei pazienti aperti, e dalla 3.95 i
 * PDF e le radiografie che il medico ha aperto —, di un PC, per al più 12 ore,
 * cifrata in IndexedDB con una chiave non estraibile: si vede all'apertura, mentre ci si collega (la copia su
 * disco, più sotto). Mai in localStorage o nelle cache.
 */
(function () {
  "use strict";
  const P = globalThis.PonteCripto;
  const $app = document.getElementById("app");
  const CHIAVE = "psassist.ponte.v1";       // (vecchia: un solo PC; si migra nella lista)
  const PCS = "psassist.ponte.pcs.v1";      // la lista delle associazioni: uno o più PC
  const TEMPO = 30e3;
  let pdfAperto = null;              // il PDF di un referto aperto sul telefono: { url (blob:), w, t }
  const INATTIVO = 3 * 60e3;        // come sul PC: 3 minuti senza comandi del medico e la sessione è finita
  const VERDE_MAX = 2 * 60e3;        // un ordine finito bene se ne va da solo, come sulla striscia del PC
  const BATTITO = 30e3, PONG = 15e3; // la presa parla ogni 30 secondi; senza «pong» in 15 è morta
  // La rete del telefono (ascensore, 5G, wifi↔5G): ogni attesa conta anche i
  // byte per strada, alla velocità più bassa per cui si aspetta (~50 kbit/s).
  const RETE_MIN = 6e3;              // byte al secondo
  const perRete = (byte) => Math.ceil(byte / RETE_MIN * 1e3);
  const RIPROVA_MIN = 1e3, RIPROVA_MAX = 300e3;   // fra un tentativo di presa e l'altro: da 1 secondo a 5 minuti (±50 % di caso)
  const SU_STABILE = 120e3;          // la rincorsa riparte da 1 secondo solo dopo 2 minuti di presa tenuta
  const GRAZIA = 20e3;               // in sottofondo la presa si chiude subito — o, con un comando che aspetta la risposta, entro 20 secondi
  const APRI_MAX = 12e3;             // una presa che non si apre in 12 secondi si rifà
  const TARDI_MAX = 10 * 60e3;       // una scrittura di cui non si sa: la si rimanda a ogni ritorno della rete, per 10 minuti
  const ATTESA_VALORI = 260e3;       // «Aggiorna i valori»: il PC, al peggio, ci mette 10 + 150 + 30 secondi (e 60 se aspetta una pagina del ⟳ del tabellone)
  const ATTESA_CARTELLA = 110e3;     // salvare la cartella: il PC, al peggio, 10 + 3 + 60 secondi (e la rete)
  const ATTESA_TERAPIE = 110e3;      // leggere la Terapia, o cercare nella sua tendina: una scheda del PC, al peggio 10 + 90 secondi
  const ATTESA_TERAPIA = 130e3;      // aggiungere un farmaco: 10 + 3 + 90 secondi (e la rete); oltre, «incerto» finché il PC non risponde
  const ATTESA_ACCETTA = 90e3;       // «Accetta in ambulatorio»: 10 + 60 secondi (e la rete); oltre, «incerto» finché il PC non risponde
  const ATTESA_AREA = 90e3;          // «Passa il PC all'area …»: 10 + 60 secondi (e la rete); oltre, «incerto» finché il PC non risponde
  // la cartella del paziente, coi nomi del modulo del gestionale
  const CARTELLA = [["ANAMNESI", "Anamnesi"], ["MALATTIE_PREGRESSE", "Anamnesi remota"], ["FARMACI_ASSUNTI", "Farmaci"], ["ALLERGIE", "Allergie"], ["ESAME_OBIETTIVO", "Esame obiettivo"]];
  const uguale = (a, b) => String(a ?? "").replace(/\s+/g, " ").trim() === String(b ?? "").replace(/\s+/g, " ").trim();
  const TRIAGE = { ROSSO: "rosso", ARANCIONE: "arancione", AZZURRO: "azzurro", VERDE: "verde", BIANCO: "bianco" };
  // il colore del triage lo dice la striscia della riga (deciso dal medico: niente lettera accanto); per chi non
  // vede i colori, la parola: nel title della riga («codice arancione») e letta prima del nome (nascosta alla vista)
  const triTitolo = (t) => { const c = TRIAGE[t]; return c ? ` title="codice ${c}"` : ""; };
  const triParola = (t) => { const c = TRIAGE[t]; return c ? `<span class="tl">codice ${c}, </span>` : ""; };
  // Le chiusure decise qui; quelle del PC portano la loro frase.
  const PERCHE = { inattivo: "3 minuti senza comandi" };
  // dopo queste la chiave di questo telefono non apre più niente
  const FINITE = new Set(["nuova associazione", "revocata", "scaduta"]);

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // ---- Mentre il medico scrive (3.98.6) ----
  // «A ogni tasto un ritardo, e il Bloc Maiusc si azzera»: su iOS un campo rifatto (o ripreso col fuoco) torna
  // con la tastiera di partenza — Maiusc e Bloc Maiusc spenti — e la tastiera stessa scende e risale. Le regole,
  // come sul PC (src/core/05-utili.js): niente di pesante nel tasto; il campo resta lo STESSO nodo, sempre (un
  // ridisegno lo tiene: rifaiTenendo); quello che ha scritto non si tocca; quello che chiede al PC parte mezzo
  // secondo dopo l'ultimo tasto e una risposta per un testo vecchio non si mostra; le anteprime locali una volta
  // per fotogramma; «Cerco…» nell'elenco, mai nel campo.
  const CERCA_PAUSA_MS = 500;
  const TIPI_TESTO = /^(text|search|tel|email|url|number|password)$/i;
  const eTesto = (el) => !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && TIPI_TESTO.test(el.type || "text")));
  function dopoPausa(fn, ms = CERCA_PAUSA_MS) {
    let t = 0, gen = 0;
    const via = () => { t = 0; const g = gen; return fn(() => g === gen); };
    const f = () => { clearTimeout(t); gen++; t = setTimeout(via, ms); };
    f.ora = () => { clearTimeout(t); gen++; return via(); };
    f.annulla = () => { clearTimeout(t); t = 0; gen++; };
    f.inAttesa = () => !!t;
    return f;
  }
  function perFotogramma(fn) {
    let r = 0;
    const f = () => { if (!r) r = requestAnimationFrame(() => { r = 0; fn(); }); };
    f.ora = () => { if (r) cancelAnimationFrame(r); r = 0; fn(); };
    return f;
  }
  // ---- rifaiTenendo: il contenuto di `box` rifatto da `html`, ma il campo dove si sta scrivendo (`campo`,
  // ritrovato per id) resta lo STESSO nodo, e con lui i suoi contenitori: niente si stacca sotto le dita — né il
  // fuoco, né il cursore, né le maiuscole, né (sul telefono) la tastiera. Del campo non si tocca il valore né lo
  // stile; gli altri attributi si aggiornano. Se nel nuovo html quel campo non c'è (o non è dove era), false: il
  // contenuto è rifatto intero. Chi lega gli ascolti per elemento li lega una volta sola al campo tenuto.
  // (Lo stesso testo nel pannello, src/core/05-utili.js, e nell'app del telefono, public/ponte/app.js.)
  function rifaiTenendo(box, html, campo) {
    const t = document.createElement("template");
    t.innerHTML = html;
    const nuovo = campo && campo.id && box.contains(campo) ? t.content.querySelector("#" + CSS.escape(campo.id)) : null;
    const catena = (a, fine) => { const l = []; for (let x = a; x && x !== fine; x = x.parentNode) l.push(x); return l; };
    const vecchi = nuovo ? catena(campo, box) : [], nuovi = nuovo ? catena(nuovo, t.content) : [];
    if (!nuovo || vecchi.length !== nuovi.length || vecchi.some((x, i) => x.nodeName !== nuovi[i].nodeName) || (campo.type || "") !== (nuovo.type || "")) {
      box.innerHTML = html;
      return false;
    }
    let pv = box, pn = t.content;
    for (let i = vecchi.length - 1; i >= 0; i--) {
      const v = vecchi[i], n = nuovi[i], tieni = i === 0 ? ["value", "style"] : [];
      for (const x of [...pv.childNodes]) if (x !== v) pv.removeChild(x);
      while (pn.firstChild && pn.firstChild !== n) pv.insertBefore(pn.firstChild, v);
      while (n.nextSibling) pv.appendChild(n.nextSibling);
      for (const a of [...v.attributes]) if (!tieni.includes(a.name) && !n.hasAttribute(a.name)) v.removeAttribute(a.name);
      for (const a of [...n.attributes]) if (!tieni.includes(a.name) && v.getAttribute(a.name) !== a.value) v.setAttribute(a.name, a.value);
      pv = v; pn = n;
    }
    return true;
  }
  // ---- fine rifaiTenendo
  const hhmm = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  // I tempi si scrivono in un modo solo: una durata «50′», «1h40»; un'ora «11:30» (con «domani» o «ieri» se non è oggi)
  const durata = (min) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}` : `${min}′`);
  const giorno = (t) => {
    const d = new Date(t), o = new Date(), g = (x) => Math.round(new Date(x.getFullYear(), x.getMonth(), x.getDate()) / 864e5);
    const n = g(d) - g(o);
    return n === 0 ? "" : n === 1 ? "domani " : n === -1 ? "ieri " : `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} `;
  };
  const oraProm = (t) => giorno(t) + hhmm(t);
  const alle = (t) => `${giorno(t)}alle ${hhmm(t)}`;
  const banda = (t) => { const m = Math.ceil((t - Date.now()) / 60e3); return m > 30 ? "" : m > 10 ? "amb" : "ros"; };
  // chi è, senza troncare niente: nome, età, posto — «ROSSI MARIO · 77 anni · OBI 2»
  const chi = (p) => [p.nome, Number.isInteger(p.eta) ? (p.eta === 1 ? "1 anno" : `${p.eta} anni`) : "", p.posto].filter(Boolean).join(" · ");
  const ICO = {
    indietro: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    altro: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
    croce: '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    pc: '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
    lucchetto: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    // «Da fare» nella testata: una lista con le spunte
    dafare: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 6.5l1.5 1.5 3-3M3.5 13.5l1.5 1.5 3-3M4 20h3M11 6.5h9.5M11 13.5h9.5M11 20h9.5"/></svg>',
  };

  // --------------------------------------------------------------- lo stato
  // Tutto qui è in memoria. Sul telefono si scrivono solo la chiave e la scelta «Lista · Mappa».
  const S = {
    pins: null, appunti: null, pinFoglio: "", pinVisto: "", pinErr: "",   // i pin «Da rivedere» (solo in memoria) e la chiave degli appunti
    pcs: [],            // le associazioni: [{ k, dev, kind: "completo"|"", nome, id }] (di solito una; più d'una se un QR di un PC già associato a un altro telefono è rimasto)
    attivo: "",          // l'id dell'associazione attiva (si ricorda l'ultima)
    classifica: false,   // una scansione nuova in corso: il saluto deciderà dove va
    coppia: null, chiavi: null, codice: "", nuova: null, ws: null, pari: null, tentativi: 0, tRiprova: 0, tPong: 0,
    saluto: null, canale: null, nSessione: "", attese: new Map(), id: 0, ultimo: 0,
    scarto: 0,           // l'orologio del PC meno quello del telefono, misurato al saluto (in memoria)
    coda: new Map(),     // oid → un ordine toccato senza collegamento: { ep, oid, quando, paziente, n, sel, stato: "coda" | "scaduta" }
    fase: "avvio", perche: "", testoFine: "", scaduta: 0,
    pazienti: null, triage: null, aggiornato: 0, erroreLista: "", rinfresca: false, catalogo: null, esiti: new Map(), esitiTs: new Map(), copie: new Map(), controllo: new Map(), azzerato: new Map(), daCopia: 0, copiaMappa: null, nonSalvare: false, fileIdx: {}, ristampe: new Map(), ristApri: null, ordini: new Map(), nascosti: new Set(),
    legge: new Map(),    // ep → { modo, dal }: una lettura dei valori sul PC che sta andando («↻ Rileggi», o da sé)
    nonLetti: new Map(), // ep → perché la lettura partita da sé non è riuscita (una riga piccola)
    vista: { nome: "lista", ep: "" }, scheda: "esiti", dfFoglio: false, precAperti: false,
    anag: null,          // «Etichetta anagrafica», il foglio: { ep, n, errore }
    imm: null,           // «Vedi», il foglio dell'immagine: { ep, tok, titolo, stato, errore, url (blob:, solo in memoria), z: { s, x, y } }
    sel: new Map(), bloccati: new Map(), aperti: new Set(),
    riprendi: null,      // dopo i 3 minuti (o il riavvio del PC): { ep, scheda } dell'ultimo paziente — solo in memoria, mai su disco, e solo finché il PC non risponde
    occupato: new Set(), vitAperti: "", promTesto: "", perTel: null, menu: false, arma: null, viaArma: null, avviso: null, forse: new Map(), forseArma: null,
    inviati: new Map(),  // ep → oid dell'ordine che sta andando al PC (il bottone aspetta)
    cartelle: new Map(), // ep → la cartella letta sul PC: { ep, letto, campi: [{ nome, v, ro }] }
    cbozze: new Map(),   // ep → Map(nome → { base, testo }): quello che il medico ha scritto, e su che cosa
    cstato: new Map(),   // ep → { testo, ricarica }: com'è andato «Salva», se è andato male
    cambio: null,        // «Usa questo telefono», sulla schermata «associato a un altro telefono»: { arma, occupato, errore }
    camera: "",          // «Scansiona il QR»: perché la fotocamera non c'è
    stampa: null,        // «Stampa un PDF»: { tono, titolo, testo, fine, ts }
    stazione: null,      // il QR di una stazione di stampa, inquadrato: { sta, nome, codice, scade, fase, testo }
    zip: null, zipErr: "", // ⋯ → Registrazioni: l'elenco del PC (anonimizzate: niente pazienti)
    zipFile: new Map(),  // id → { url (blob:), file, nome, puo }: scaricata, in memoria
    zipStato: new Map(), // id → la percentuale, mentre arriva
    zipArma: null,       // «Cancella»: { id, ts } dopo il primo tocco
    mappa: null,         // la mappa del PC (sola lettura): { vista, mappe: [{ k, nome, letti, aree, posti }] }; null = un PC che non la dà
    modo: "lista",       // «Lista · Mappa · Triage» (si ricorda sul telefono: nessun dato di pazienti; «Da fare» sta nella testata)
    mappaSel: "",        // «Alta · Bassa»: la mappa che si guarda (vuoto: quella che il PC guarda)
    zoom: 1,             // il pizzico dentro la mappa
    eo: null, eoVecchio: false, // gli EO salvati sul PC: [{ k, nome, gruppo: "base" | "casi" | "frasi", testo }]; eoVecchio = un PC che non li dà
    eoSheet: false, eoQ: "", // «Altri…»: il foglio, e la ricerca (solo se la lista è lunga)
    eoAnnulla: null,     // l'ultimo EO inserito, per 5 secondi: { ep, nome, prima, ins, t }
    terapiaSi: null,     // il PC conosce la Terapia? (null: non si sa ancora; false: un PC più vecchio — niente scheda)
    terapiaLibero: false, // il PC sa inserire un farmaco scritto a mano (`libero`, dalla 3.98.3)? Se no, la casella cerca nella tendina, come prima
    terapie: new Map(),  // ep → le terapie lette sul PC: { ep, letto, righe: [{ prog, descr, qta, um, via, dil, … }], opz: { um, via, dil }, pref }
    tf: null,            // «＋ Farmaco», il foglio: { ep, passo: "scegli" | "dose", q, voci, qVoci, cerca, errVoci, v, altro, rq, stato, esito }
    acc: new Map(),      // «Accetta in ambulatorio»: chiave della riga del Triage (o episodio) → { rq, stato, esito }
    tri: { stato: "", inizio: 0, fine: 0, perche: "", tRiprova: 0, riprovato: false, vecchio: false },   // il Triage letto dal PC a richiesta (triageLeggi)
    areaTel: new Map(),  // «Passa il PC all'area …»: episodio (la chiave della smart) → { rq, stato, esito }
    terArea: new Map(),  // la Terapia fermata dal gestionale su un'altra area: ep → { k, da, a, testo, rq, stato, esito, fatto } (il bottone «Passa il PC all'area «…»»)
    accArma: null,       // …dopo il primo tocco: { id, ts }
    // (3.87) la chiave rinnovata che aspetta il primo saluto, le chiavi d'entrata per la stanza, un QR nuovo che
    // sostituirebbe un PC che c'è (si chiede prima), il PC in pausa (un altro utente nel gestionale), la rinnova in corso
    chiaviProssima: null, entra: [], sostituisci: null, pausa: "", rinnovo: null, rinnovaNo: "", rinnovando: false,
    // (3.96.4) più PC: lo «Scollega» di un PC non attivo che sta parlando con lui (id), il sesto PC inquadrato
    scollegaVia: new Set(), troppi: null,
    cambioAuto: null,    // (3.96.7) passati da sé a un altro PC (quello di prima non rispondeva): { da, a } — l'avviso, a sessione aperta
    // (3.96.8) «Dimentica» in Dispositivi: la riga aperta col dito (una sola), quelle che se ne stanno andando, la riga
    // «Trascina a sinistra…» di questa apertura
    dimAperta: "", dimVia: new Set(), dimHint: false,
    dis: null,           // (3.96.9) «Disinstalla»: il foglio aperto — la conferma, i passi, com'è andata (disinstallaRiga)
    // (3.97.1) la coda delle modifiche proprie (il posto sulla mappa, «Da fare»): di tutti i PC, su disco cifrata (azSalva);
    // la mappa del PC senza la coda sopra (mappaPc) e quella disegnata (mappaVista); la lista aperta; «Dimentica» con la coda
    azioni: [], mappaPc: null, mappaVista: null, azMemo: "", codaFoglio: false, azArmaDim: null,
  };
  const MODO = "psassist.ponte.modo";
  // (un «dafare» ricordato da prima: Da fare non è più una scelta della testa — si torna alla Lista)
  try { const m = localStorage.getItem(MODO); if (m === "mappa" || m === "triage") S.modo = m; } catch { /* solo in memoria */ }
  // Le copie degli esiti: quello che il PC ha mandato, tenuto dopo una sessione chiusa per i 3 minuti o per
  // l'estensione riavviata — al più COPIA_MS, come la copia su disco (più sotto) —, da mostrare subito come copia
  // («Copia delle HH:MM · controllo sul PC…») finché il PC non risponde. La risposta la SOSTITUISCE (mai fusa);
  // un no del PC (il paziente non c'è più, un altro episodio) la toglie. Via con Scollega, un altro PC,
  // «Dimentica i dati…» (la sessione finita così, o il contatore del PC cambiato).
  const COPIA_MS = 12 * 3600e3;
  function tieniCopie() {
    const ora = Date.now();
    for (const [ep, e] of S.esiti) {
      const ts = S.esitiTs.get(ep) || 0;
      if (e && !e.mai && ts && ora - ts < COPIA_MS) S.copie.set(ep, { e, ts });
    }
  }
  // chi non è più nell'elenco del PC: la sua copia va
  function potaCopie() {
    if (!Array.isArray(S.pazienti)) return;
    if (!S.daCopia && S.coppia) fileFuori(S.coppia.id, S.pazienti);   // (3.95: i file di chi non è più nell'elenco del PC)
    for (const ep of [...S.copie.keys()]) if (!S.pazienti.some((p) => p && p.ep === ep)) S.copie.delete(ep);
  }
  function copiaDi(ep) {
    const c = S.copie.get(ep);
    if (!c) return null;
    if (!(Date.now() - c.ts < COPIA_MS) || Date.now() < c.ts) { S.copie.delete(ep); return null; }
    return c;
  }
  // Una copia si guarda e basta: niente PDF né immagini (i loro numeri valevano per la sessione di prima), niente
  // «nuovo» da spegnere, niente lettura da sé.
  // (3.95) …tranne quello che il medico ha aperto sul telefono e che sta nella copia (fileHa): il PDF di un referto
  // (`pdf` = la sua misura, il tasto «PDF» lo apre da lì) e la radiografia di «Vedi» (`copia`: senza gettone, `cid`)
  const copiaDaMostrare = (c, ep = c.e && c.e.ep) => {
    const pc = S.coppia && S.coppia.id, ha = (t, id) => !!pc && !!ep && fileHa(pc, ep, t, id);
    return { ...c.e, referti: (c.e.referti || []).map((r) => { const { pdf, ...x } = r; const m = ha("p", r.id) ? S.fileIdx[fileId(pc, ep, "p", r.id)] : null; return { ...x, nuovo: false, ...(m ? { pdf: m.size } : {}) }; }),
      immagini: (Array.isArray(c.e.immagini) ? c.e.immagini : []).map((y) => ({ ...y, tok: "", cid: y.cid || cidImm(y) })).filter((y) => ha("i", y.cid)).map((y) => ({ ...y, copia: true })),
      leggi: "", valoriNuovi: 0, nuovo: false, dopoOrdine: false, copia: 0, controllato: 0 };
  };
  // ------------------------------------------------ la copia su disco (decisione del medico, 3.94.3)
  // All'apertura dell'app, e mentre il PC non risponde, si vede l'ultima copia di quello che il PC ha mandato, invece
  // di «Mi collego al PC…»: l'elenco (pazienti, aree, posti, triage, Da fare: la risposta «pazienti»), il triage, la
  // mappa se c'era, le copie degli esiti dei pazienti aperti (senza i gettoni di PDF e immagini: valevano per la
  // sessione di allora; i file aperti stanno a parte, più sotto) e dov'eri. Di UN PC (`pc`, il suo id), con l'ora della risposta del PC (`ts`): vale DISCO_MS,
  // poi si cancella da sé. Niente di nuovo chiesto al PC per riempirla. Sola lettura: quello che vuole il PC prova a
  // collegarsi (chiedi). I dati freschi la sostituiscono (mai fusi). Funzioni pure: test/nodo/copia-disco.mjs.
  const DISCO_MS = 12 * 3600e3;
  const DISCO_AVANTI = 5 * 60e3;   // (un'ora un po' avanti: l'orologio; oltre, non è una copia di questo telefono)
  const senzaFile = (e) => ({ ...e, referti: (Array.isArray(e && e.referti) ? e.referti : []).map((r) => { const { pdf, ...x } = r || {}; return x; }),
    immagini: (Array.isArray(e && e.immagini) ? e.immagini : []).filter((y) => y && typeof y === "object").slice(0, 12)
      .map((y) => ({ cid: y.cid || cidImm(y), titolo: String(y.titolo || "").slice(0, 80), quando: String(y.quando || "").slice(0, 20), ...(y.ref ? { ref: String(y.ref).slice(0, 80) } : {}), ...(y.attesa ? { attesa: 1 } : {}) })),
    leggi: "", valoriNuovi: 0, nuovo: false, dopoOrdine: false });
  function copiaFoto(St, pc) {
    if (!pc || !Array.isArray(St.pazienti) || !St.aggiornato) return null;
    const qui = new Set(St.pazienti.map((p) => p && p.ep)), esiti = [];
    for (const [ep, e] of St.esiti) {
      const ts = St.esitiTs.get(ep) || 0;
      if (e && !e.mai && ts && qui.has(ep)) esiti.push([ep, { e: senzaFile(e), ts }]);
    }
    for (const [ep, c] of St.copie) if (qui.has(ep) && !esiti.some((x) => x[0] === ep)) esiti.push([ep, { e: senzaFile(c.e), ts: c.ts }]);
    const vista = St.vista && St.vista.nome === "paziente" && qui.has(St.vista.ep) ? { nome: "paziente", ep: St.vista.ep } : { nome: "lista", ep: "" };
    const az = St.azzerato && St.azzerato.get(pc);   // (il contatore di «Dimentica i dati…» del PC: cambiato, la copia va — classificaCiao)
    // (3.97.1: la mappa del PC, senza i posti della coda sopra — la coda sta a parte, e si rimette all'apertura)
    const mappa = (St.mappaVista && St.mappa === St.mappaVista && St.mappaPc !== undefined ? St.mappaPc : St.mappa) || null;
    return { v: 1, pc, ts: St.aggiornato, pazienti: St.pazienti, triage: St.triage || null, mappa, esiti, vista, scheda: St.scheda || "",
      ...(Number.isSafeInteger(az) ? { az } : {}) };
  }
  const copiaValida = (c, pc, ora) => !!c && c.v === 1 && !!pc && c.pc === pc && Number.isFinite(c.ts) && c.ts <= ora + DISCO_AVANTI && ora - c.ts < DISCO_MS && Array.isArray(c.pazienti);
  // La copia a schermo (al posto di niente: chi chiama ha già svuotato). `daCopia`: l'ora dei dati — «dati delle HH:MM».
  function copiaMetti(St, c) {
    St.pazienti = c.pazienti; St.triage = c.triage || null; St.mappa = c.mappa || null; St.copiaMappa = St.mappa;
    St.aggiornato = c.ts; St.daCopia = c.ts;
    if (Number.isSafeInteger(c.az) && St.azzerato && !St.azzerato.has(c.pc)) St.azzerato.set(c.pc, c.az);
    for (const [ep, x] of Array.isArray(c.esiti) ? c.esiti : []) if (x && x.e && Number.isFinite(x.ts)) St.copie.set(ep, { e: x.e, ts: x.ts });
    if (c.vista && c.vista.nome === "paziente" && c.pazienti.some((p) => p && p.ep === c.vista.ep)) {
      St.vista = { nome: "paziente", ep: c.vista.ep };
      if (typeof c.scheda === "string" && c.scheda) St.scheda = c.scheda;
      St.riprendi = { ep: c.vista.ep, scheda: St.scheda };
    }
  }
  // I dati freschi del PC: la copia non c'è più (quello della copia che il PC non ha rimandato — la mappa — va via, mai fuso)
  function copiaSostituita(St) {
    if (!St.daCopia) return;
    if (St.mappa && (St.mappa === St.copiaMappa || (St.mappaVista && St.mappa === St.mappaVista && St.mappaPc === St.copiaMappa))) { St.mappa = null; St.mappaPc = null; }
    St.daCopia = 0; St.copiaMappa = null;
  }
  // Su disco: nella cassa (IndexedDB, «copia:<id del PC>»), cifrata con una chiave AES-GCM NON ESTRAIBILE che sta
  // nella cassa stessa («copia.chiave»): i suoi byte non escono, nemmeno per uno script di questo sito. Senza
  // IndexedDB niente su disco (solo in memoria, come prima). «Cancella i dati salvati» butta anche la chiave.
  const DISCO_K = "copia.chiave", discoId = (pc) => "copia:" + pc;
  let discoChiaveP = null;
  const discoChiave = () => discoChiaveP || (discoChiaveP = (async () => {
    const x = await cassaLeggi(DISCO_K);
    if (x && x.algorithm) return x;
    const k = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    await cassaScrivi(DISCO_K, k);
    return k;
  })().catch((e) => { discoChiaveP = null; throw e; }));
  async function discoScrivi(c) {
    if (senzaCassa || !c) return;
    const k = await discoChiave(), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(discoId(c.pc)) }, k, new TextEncoder().encode(JSON.stringify(c)));
    await cassaScrivi(discoId(c.pc), { iv, ct });
  }
  async function discoLeggi(pc) {
    if (senzaCassa || !pc) return null;
    const x = await cassaLeggi(discoId(pc));
    if (!x || !x.iv || !x.ct) return null;
    const k = await cassaLeggi(DISCO_K);
    if (!k) return null;
    try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: x.iv, additionalData: new TextEncoder().encode(discoId(pc)) }, k, x.ct))); }
    catch { return null; }
  }
  const discoTogli = (pc) => (pc ? Promise.all([cassaTogli(discoId(pc)), fileTogli((k) => k.startsWith(`copia.file:${pc}:`))]) : Promise.resolve());
  async function discoTogliTutte() {
    discoChiaveP = null;
    try {
      const chiavi = await cassaFai("readonly", (st) => st.getAllKeys());
      for (const k of chiavi || []) if (typeof k === "string" && (k.startsWith("copia.") || k.startsWith("copia:") || k.startsWith("coda:") || k.startsWith("codaf:"))) await cassaTogli(k);
    } catch { /* la cassa non risponde: niente da togliere qui */ }
    S.fileIdx = {};
    S.azioni = [];   // (3.97.1: la coda era cifrata con la stessa chiave)
  }
  // ---- i file che il medico ha aperto (3.95, decisione del medico): il PDF di un referto aperto con «PDF», la
  // radiografia vista con «Vedi» — i byte come sono arrivati dal PC, MAI scaricati da sé per riempire la copia. Una
  // riga per file nella cassa, «copia.file:<PC>:<episodio>:<p|i>:<id>» (id: il referto; per una radiografia `cid`, chi
  // è — referto, titolo, ora — mai il gettone, che valeva per la sessione), cifrata con la chiave della copia e con la
  // riga stessa nei dati autenticati: sotto un altro PC o episodio non si apre. L'indice («copia.indice»: riga → ora
  // d'arrivo, misura, ora della radiografia) è in chiaro, senza contenuto, per i tetti senza rileggere i file: 12 ore
  // dall'arrivo, al più FILE_MAX_N file e FILE_MAX_B byte in tutto (oltre, via i più vecchi). Una cassa che rifiuta
  // (piena): niente detto, quella copia semplicemente non c'è.
  const FILE_MAX_N = 40, FILE_MAX_B = 150 * 1024 * 1024, FILE_IDX = "copia.indice";
  const fileId = (pc, ep, tipo, id) => `copia.file:${pc}:${ep}:${tipo}:${id}`;
  // chi è una radiografia, senza il gettone: un'impronta corta (FNV-1a) del referto, del titolo e dell'ora della richiesta
  function cidImm(y) {
    const t = `${(y && y.ref) || ""}|${(y && y.titolo) || ""}|${(y && y.quando) || ""}`;
    let a = 0x811c9dc5, b = 0x01000193;
    for (let i = 0; i < t.length; i++) { a = Math.imul(a ^ t.charCodeAt(i), 16777619) >>> 0; b = Math.imul(b ^ t.charCodeAt(i), 2246822519) >>> 0; }
    return a.toString(36) + b.toString(36);
  }
  const fileVale = (m, ora = Date.now()) => !!m && Number.isFinite(m.ts) && m.ts <= ora + DISCO_AVANTI && ora - m.ts < DISCO_MS;
  const fileHa = (pc, ep, tipo, id) => !!(S.fileIdx && fileVale(S.fileIdx[fileId(pc, ep, tipo, id)]));
  let fileFila = Promise.resolve();
  const fileInFila = (fn) => { const p = fileFila.then(fn, fn); fileFila = p.catch(() => {}); return p; };
  const fileIndice = async () => { const x = await cassaLeggi(FILE_IDX).catch(() => null); return x && typeof x === "object" && !Array.isArray(x) ? { ...x } : {}; };
  const aadFile = (k) => new TextEncoder().encode(k);
  function fileScrivi(pc, ep, tipo, id, bytes, meta = {}) {
    if (senzaCassa || !pc || !ep || !id || !bytes || !bytes.byteLength || bytes.byteLength > FILE_MAX_B || S.nonSalvare) return Promise.resolve(false);
    return fileInFila(async () => {
      const k = fileId(pc, ep, tipo, id), chiave = await discoChiave(), iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aadFile(k) }, chiave, bytes);
      const idx = await fileIndice();
      idx[k] = { ts: Date.now(), size: bytes.byteLength, ...(Number.isFinite(meta.q) ? { q: meta.q } : {}) };
      // i tetti: via i più vecchi (e gli scaduti)
      const tutti = Object.entries(idx).sort((x, y) => (x[1].ts || 0) - (y[1].ts || 0));
      let n = tutti.length, b = tutti.reduce((s2, [, m]) => s2 + (m.size || 0), 0);
      for (const [kk, m] of tutti) {
        if (kk === k) continue;
        if (fileVale(m) && n <= FILE_MAX_N && b <= FILE_MAX_B) continue;
        await cassaTogli(kk); delete idx[kk]; n--; b -= m.size || 0;
      }
      try { await cassaScrivi(k, { iv, ct }); } catch { delete idx[k]; }   // (piena: questa copia non c'è)
      await cassaScrivi(FILE_IDX, idx).catch(() => {});
      S.fileIdx = idx;
      return !!idx[k];
    }).catch(() => false);
  }
  // { bytes, ts, q } o null: scaduto (e via), mai salvato, di un'altra riga (non si apre)
  async function fileLeggi(pc, ep, tipo, id) {
    if (senzaCassa || !pc || !ep || !id) return null;
    const k = fileId(pc, ep, tipo, id), idx = await fileIndice(), m = idx[k];
    if (!m) return null;
    if (!fileVale(m)) { await fileTogli((x) => x === k); return null; }
    const x = await cassaLeggi(k).catch(() => null), chiave = await cassaLeggi(DISCO_K).catch(() => null);
    if (!x || !x.iv || !x.ct || !chiave) return null;
    try { return { bytes: new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: x.iv, additionalData: aadFile(k) }, chiave, x.ct)), ts: m.ts, q: m.q || 0 }; }
    catch { return null; }
  }
  // via i file per cui `via(riga)` dice sì (un PC scollegato, chi non è più nell'elenco, gli scaduti)
  function fileTogli(via) {
    if (senzaCassa) return Promise.resolve();
    return fileInFila(async () => {
      const idx = await fileIndice();
      for (const k of Object.keys(idx)) if (via(k, idx[k])) { await cassaTogli(k); delete idx[k]; }
      await cassaScrivi(FILE_IDX, idx).catch(() => {});
      S.fileIdx = idx;
    }).catch(() => {});
  }
  // all'apertura: l'indice, senza gli scaduti
  async function fileCarica() {
    if (senzaCassa) { S.fileIdx = {}; return; }
    S.fileIdx = await fileIndice();
    if (Object.values(S.fileIdx).some((m) => !fileVale(m))) await fileTogli((k, m) => !fileVale(m));
  }
  // l'elenco fresco del PC: chi non c'è più, i suoi file via
  function fileFuori(pc, pazienti) {
    if (!pc || !Array.isArray(pazienti) || !S.fileIdx) return Promise.resolve();
    const qui = new Set(pazienti.map((p) => p && p.ep)), pre = `copia.file:${pc}:`;
    if (!Object.keys(S.fileIdx).some((k) => k.startsWith(pre) && !qui.has(k.slice(pre.length).split(":")[0]))) return Promise.resolve();
    return fileTogli((k) => k.startsWith(pre) && !qui.has(k.slice(pre.length).split(":")[0]));
  }
  // All'apertura (o passando a un altro PC): la copia di QUEL PC, se vale; se no via
  async function caricaCopia(pc) {
    await fileCarica().catch(() => {});
    const c = await discoLeggi(pc).catch(() => null);
    if (!c) return false;
    if (!copiaValida(c, pc, Date.now())) { discoTogli(pc); return false; }
    copiaMetti(S, c);
    return true;
  }
  // Salvata da sé, un poco dopo ogni ridisegno con dati freschi del PC (mai la copia stessa: la sua ora resta quella);
  // SUBITO quando cambia dove sei (l'elenco, un paziente, la scheda): riaprendo l'app si torna lì, mai su un paziente
  // già lasciato (un'app chiusa entro il secondo e mezzo ritrovava quello di prima)
  let tDisco = 0, vistaSalvata = "";
  const vistaOra = () => `${S.vista.nome}|${S.vista.ep}|${S.scheda}`;
  function salvaCopiaPresto(subito = false) {
    if (senzaCassa || !S.coppia || S.daCopia || !Array.isArray(S.pazienti) || !S.aggiornato || S.nonSalvare) return;
    if (vistaOra() !== vistaSalvata) subito = true;
    if (!subito && tDisco) return;   // (già in programma: i ridisegni non la rimandano all'infinito)
    clearTimeout(tDisco);
    const fai = () => { tDisco = 0; if (S.coppia && !S.daCopia && !S.nonSalvare) { vistaSalvata = vistaOra(); discoScrivi(copiaFoto(S, S.coppia.id)).catch(() => { vistaSalvata = ""; }); } };
    if (subito) fai(); else tDisco = setTimeout(fai, 1500);
  }
  function svuota(tieni = false) {
    if (tieni) tieniCopie(); else S.copie.clear();
    S.daCopia = 0; S.copiaMappa = null;
    for (const c of S.controllo.values()) clearTimeout(c.t);
    S.controllo.clear();
    S.esitiTs.clear();
    S.pazienti = null; S.triage = null; clearTimeout(S.tri.tRiprova); S.tri = { stato: "", inizio: 0, fine: 0, perche: "", tRiprova: 0, riprovato: false, vecchio: false }; S.mappa = null; S.mappaSel = ""; S.zoom = 1; S.eo = null; S.eoVecchio = false; S.eoSheet = false; S.eoQ = ""; if (S.eoAnnulla) clearTimeout(S.eoAnnulla.t); S.eoAnnulla = null; S.aggiornato = 0; S.erroreLista = ""; S.catalogo = null; S.esiti.clear(); S.ristampe.clear(); S.ordini.clear(); S.nascosti.clear();
    S.legge.clear(); S.nonLetti.clear();
    S.sel.clear(); S.bloccati.clear(); S.aperti.clear(); S.occupato.clear(); S.inviati.clear(); S.promTesto = ""; S.arma = null; S.forse.clear(); S.forseArma = null;
    S.dfFoglio = false; S.precAperti = false; S.riprendi = null; S.anag = null;
    S.stampa = null; S.cartelle.clear(); S.cbozze.clear(); S.cstato.clear(); S.coda.clear();
    S.terapiaSi = null; S.terapiaLibero = false; S.terapie.clear(); S.tf = null; S.acc.clear(); S.accArma = null; S.areaTel.clear(); S.terArea.clear();
    S.zip = null; S.zipErr = ""; S.zipArma = null; S.zipStato.clear();
    for (const f of S.zipFile.values()) try { URL.revokeObjectURL(f.url); } catch { /* già via */ }
    S.zipFile.clear();
    chiudiPdf();
    immChiudi(false);
    S.vista = { nome: "lista", ep: "" };
  }

  // ---------------------------------------------------- la chiave del QR
  // (3.87) Le chiavi stanno in IndexedDB, come CryptoKey NON ESTRAIBILI: si usano, i loro byte non escono
  // più — nemmeno per uno script che girasse su questo sito. In localStorage resta solo quello che non è
  // segreto (il tipo, il nome, il numero della stanza…). Senza IndexedDB (raro: una navigazione privata
  // vecchia) si resta come prima, la chiave in localStorage.
  const CASSA_DB = "psassist-ponte", CASSA_TAB = "chiavi";
  let cassaDb = null;
  const cassa = () => cassaDb || (cassaDb = new Promise((ok, no) => {
    if (!window.indexedDB) { no(new Error("senza IndexedDB")); return; }
    const r = indexedDB.open(CASSA_DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(CASSA_TAB)) r.result.createObjectStore(CASSA_TAB); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }).catch((e) => { cassaDb = null; throw e; }));
  const cassaFai = async (modo, fn) => {
    const db = await cassa();
    return new Promise((ok, no) => {
      const t = db.transaction(CASSA_TAB, modo), r = fn(t.objectStore(CASSA_TAB));
      t.oncomplete = () => ok(r ? r.result : undefined);
      t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error("annullata"));
    });
  };
  const cassaLeggi = (id) => cassaFai("readonly", (s) => s.get(id)).then((v) => v || null);
  const cassaScrivi = (id, v) => cassaFai("readwrite", (s) => { s.put(v, id); return null; });
  const cassaTogli = (id) => cassaFai("readwrite", (s) => { s.delete(id); return null; }).catch(() => {});
  let senzaCassa = false;   // IndexedDB non c'è: la chiave resta in localStorage, come fino alla 3.86
  // quello che di una coppia va nella cassa: la chiave di adesso, quella rinnovata che aspetta il primo
  // saluto (`prossima`), e la chiave d'entrata di prima, per la stanza che non sa ancora quella nuova
  const perCassa = (p) => ({ k: p.k, ...(p.prossima ? { prossima: p.prossima } : {}), ...(p.jkVecchia ? { jkVecchia: p.jkVecchia } : {}) });
  // (P2-6: un errore della cassa arriva a chi chiama — un rinnovo che non si salva non si fa)
  const salvaChiave = (p) => (senzaCassa ? Promise.resolve() : cassaScrivi(p.id, perCassa(p)));
  const nuovoDev = () => P.b64u(P.casuale(16));
  // da un link: la chiave (l'associazione non scade: finisce con «Scollega» qui o con la revoca sul PC),
  // fin quando il link vale per il primo scambio, e un numero nuovo per questo telefono
  // (3.87) un QR vale pochi minuti: il PC scrive l'ora di fine a 5 minuti da quando lo mostra. Uno che dice
  // di valere più di 11 minuti da adesso (con l'orologio del PC fino a 5 avanti) non è di un PC di PS Assist (un adesivo, un link mandato): non si usa.
  // (P3: 5 minuti del QR più fino a 5 di orologio del PC avanti, e un margine — un QR di 30 giorni resta fuori)
  const QR_MAX_AVANTI = 11 * 60e3;
  const GIRO_MS = 4000;   // (P2-1) il PC non c'è in questa stanza da tanto: si prova l'altra
  function dalLink(hash) {
    const c = P.leggiFrammento(hash);
    return c ? { k: c.k, qrScade: c.scade, dev: nuovoDev(), falso: c.scade > Date.now() + QR_MAX_AVANTI } : null;
  }
  const nuovoId = () => P.b64u(P.casuale(8));
  // La lista delle associazioni. In memoria `k` è la CryptoKey (dalla cassa); su
  // disco solo il tipo e il nome brevi che il PC ha detto al saluto, il numero
  // della stanza (non cambia quando la chiave si rinnova), quando la chiave si è
  // rinnovata, e l'id dell'ultimo attivo. Ogni PC ha la SUA chiave: una non apre gli altri.
  // (P2-5) Le righe che all'avvio non si sono potute leggere (la cassa non rispondeva) restano su disco com'erano:
  // S.pcsGrezze, rimesse in coda a ogni salvataggio. (P2-7) Un PC appena inquadrato (`provvisoria`) non si salva
  // finché il saluto non ha deciso dove va (e, se prende il posto di un altro, finché il medico non dice sì).
  function salvaPcs() {
    try {
      const salve = S.pcs.filter((p) => !p.provvisoria);
      const grezze = (S.pcsGrezze || []).filter((x) => !salve.some((p) => p.id === x.id));
      const attivo = salve.some((p) => p.id === S.attivo) ? S.attivo : (S.attivoPrima || "");
      const v = salve.map((p) => ({ dev: p.dev, kind: p.kind || "", nome: p.nome || "", id: p.id, stanza: p.stanza || "",
        ...(senzaCassa && p.k instanceof Uint8Array ? { k: P.b64u(p.k) } : {}),
        ...(p.rinnovata ? { rinnovata: p.rinnovata } : {}),
        ...(p.qrFino ? { qrFino: p.qrFino } : {}), ...(p.ver ? { ver: p.ver } : {}), ...(p.visto ? { visto: p.visto } : {}),
        ...(p.pid ? { pid: p.pid } : {}), ...(p.qrNuovo ? { qrNuovo: true } : {}),   // (3.96.4: chi è il PC — lo stesso PC inquadrato di nuovo —, e il 4403)   // (per ⋯ → Dispositivi: la versione, e quando si è fatto sentire)
        ...(p.usato ? { usato: p.usato } : {}), ...(aggOk(p.agg) ? { agg: p.agg } : {}) }));   // (3.96.7: l'ultima sessione con lui — chi scegliere se il PC di sempre tace —, e l'ultimo aggiornamento che ha detto)
      localStorage.setItem(PCS, JSON.stringify({ v: [...v, ...grezze], attivo }));
    } catch { /* solo in memoria */ }
  }
  // Una coppia letta da disco: la sua chiave dalla cassa — o, se è della 3.86 (la chiave in localStorage),
  // nella cassa adesso, non estraibile, e via da localStorage (salvaPcs, dopo).
  async function conChiave(x) {
    const p = { dev: /^[\w-]{16,32}$/.test(x.dev || "") ? x.dev : nuovoDev(),
      kind: x.kind === "completo" ? x.kind : "",
      nome: typeof x.nome === "string" ? x.nome.slice(0, 40) : "",
      id: typeof x.id === "string" && x.id ? x.id : nuovoId(),
      stanza: /^[0-9a-f]{32}$/.test(x.stanza || "") ? x.stanza : "",
      rinnovata: Number.isSafeInteger(x.rinnovata) && x.rinnovata > 0 ? x.rinnovata : 0,
      qrFino: Number.isSafeInteger(x.qrFino) && x.qrFino > 0 ? x.qrFino : 0,
      ver: verOk(x.ver), visto: Number.isSafeInteger(x.visto) && x.visto > 0 ? x.visto : 0,
      ...(pidOk(x.pid) ? { pid: x.pid } : {}), ...(x.qrNuovo === true ? { qrNuovo: true } : {}),
      ...(Number.isSafeInteger(x.usato) && x.usato > 0 ? { usato: x.usato } : {}), ...(aggOk(x.agg) ? { agg: aggOk(x.agg) } : {}) };
    if (typeof x.k === "string") {
      const raw = P.daB64u(x.k);
      if (raw.length !== 32) return null;
      p.stanza = (await P.chiaviCoppia(raw)).stanza;
      if (senzaCassa) { p.k = raw; return p; }
      p.k = await P.chiaveDa(raw);
      await cassaScrivi(p.id, perCassa(p));
      const y = await cassaLeggi(p.id);
      if (!y || !y.k) throw new Error("cassa: la chiave non si rilegge");   // (P2-5: la riga resta com'era, con `k`)
      return p;
    }
    if (senzaCassa || !p.stanza) return null;
    // (P2-5: un errore di lettura passa — la riga resta; letta, e la chiave non c'è: la riga non serve più)
    const c = await cassaLeggi(p.id);
    if (!c || !c.k) return null;
    p.k = c.k;
    if (c.prossima) p.prossima = c.prossima;
    if (c.jkVecchia && c.jkVecchia.fino > Date.now()) p.jkVecchia = c.jkVecchia;
    return p;
  }
  async function leggiPcs() {
    let out = { v: [], attivo: "" };
    // (P2-5) senza IndexedDB davvero (una navigazione privata vecchia): come fino alla 3.86. Un IndexedDB che c'è ma
    // non si apre adesso NON è «senza cassa»: le righe restano com'erano, e si rileggono alla prossima apertura.
    if (!window.indexedDB) senzaCassa = true;
    else { try { await cassa(); } catch { /* le righe, sotto, non si leggono: restano grezze */ } }
    S.pcsGrezze = [];
    try {
      const o = JSON.parse(localStorage.getItem(PCS) || "null");
      if (o && Array.isArray(o.v)) {
        const l = [];
        let tolte = 0;
        for (const x of o.v) {
          // (3.90) una riga di un PC di sola lettura (la mini fino alla 3.87, ormai solo stazione): via, con la sua chiave
          if (x && x.kind === "lettura") { tolte++; if (typeof x.id === "string" && x.id) cassaTogli(x.id); continue; }
          try { const p = x && await conChiave(x); if (p) l.push(p); } catch { if (x && typeof x === "object") S.pcsGrezze.push(x); }
        }
        out.v = l;
        out.attivo = typeof o.attivo === "string" ? o.attivo : "";
        // (le chiavi della 3.86 sono nella cassa: su disco non restano; le righe di sola lettura nemmeno)
        if (tolte || (!senzaCassa && o.v.some((x) => x && typeof x.k === "string"))) { S.pcs = l; S.attivo = out.attivo; salvaPcs(); }
      }
    } catch { /* niente */ }
    // migrazione dalla vecchia chiave singola (un solo PC)
    if (!out.v.length && !S.pcsGrezze.length) {
      const vecchia = salvataLegacy();
      if (vecchia) {
        const p = await conChiave({ k: P.b64u(vecchia.k), dev: vecchia.dev, id: nuovoId() }).catch(() => null);
        if (p) {
          out.v = [p]; out.attivo = p.id;
          // (la chiave è nella cassa: la vecchia riga con la chiave in chiaro se ne va)
          if (!senzaCassa) { S.pcs = [p]; S.attivo = p.id; salvaPcs(); try { localStorage.removeItem(CHIAVE); } catch { /* niente */ } }
        }
      }
    }
    return out;
  }
  function salvataLegacy() {
    try {
      const o = JSON.parse(localStorage.getItem(CHIAVE) || "null");
      if (!o) return null;
      const k = P.daB64u(o.k);
      if (k.length !== 32) return null;
      return { k, dev: /^[\w-]{16,32}$/.test(o.dev || "") ? o.dev : nuovoDev() };
    } catch { return null; }
  }
  // (3.96.4) Più PC su un telefono: al più PC_MAX. L'identità di un PC (`pid`, dal «ciao»: un'impronta del numero
  // dell'installazione con cui si annuncia nel registro — ponte-sw.js, ponteChiSono); un PC di prima non la dice:
  // allora il nome, se non è quello di base (che direbbe solo il tipo, uguale per tanti).
  const PC_MAX = 5;
  const pidOk = (x) => typeof x === "string" && /^[A-Za-z0-9_-]{22}$/.test(x);
  const NOME_BASE = /^(PC completo|Sola lettura|PC)$/;
  const stessoPc = (p, n) => (p.pid && n.pid ? p.pid === n.pid : !!p.nome && !NOME_BASE.test(p.nome) && p.nome === n.nome);
  // il nome da mostrare di un PC (quello di base dice solo il tipo: «PC»)
  const nomePc = (p) => { const n = String((p && p.nome) || "").trim(); return n && !NOME_BASE.test(n) ? n : "PC"; };
  // Dopo il saluto `ciao`: il PC ha detto chi è (il nome breve). Si aggiorna
  // l'associazione attiva; se era una scansione nuova (S.classifica) e ci sono altri PC, si chiede sempre — col
  // codice da guardare sul PC: «Aggiungo «Box 3»?», o «Rifaccio l'associazione con «Box 3»?» se è lo stesso PC
  // inquadrato di nuovo (allora prende il posto solo della sua riga) —; al sesto, no: «Hai già 5 PC». Il `kind`
  // del saluto non conta più: «completo» per tutti (la sola lettura non c'è più dalla 3.88).
  function classificaCiao(d) {
    if (!S.coppia) return;
    const nome = d && typeof d.nome === "string" && d.nome.trim() ? d.nome.trim().slice(0, 40) : (S.coppia.nome || "");
    S.coppia.kind = "completo"; S.coppia.nome = nome;
    if (verOk(d && d.versione)) S.coppia.ver = d.versione;
    if (pidOk(d && d.pid)) S.coppia.pid = d.pid;
    if (S.coppia.qrNuovo) delete S.coppia.qrNuovo;   // (la sessione c'è: il QR nuovo non serve più)   // (la versione di PS Assist sul PC: ⋯ → Dispositivi)
    // «Dimentica i dati…» o un logout sul PC mentre il telefono non c'era: il suo contatore è cambiato — via le copie
    if (d && Number.isSafeInteger(d.azzerato)) {
      const prima = S.azzerato.get(S.coppia.id);
      if (prima !== undefined && prima !== d.azzerato) { S.copie.clear(); discoTogli(S.coppia.id); if (S.daCopia) svuota(); }
      S.azzerato.set(S.coppia.id, d.azzerato);
    }
    const altri = S.pcs.filter((p) => p.id !== S.coppia.id);
    if (S.classifica) {
      S.classifica = false;
      // (3.87) un QR nuovo con altri PC in lista: prima si chiede, col codice (un QR falso, un adesivo, non entra in silenzio:
      // il PC aggiunto riceverebbe anche la chiave delle note 📌). Lo stesso PC inquadrato di nuovo: si rifà la sua riga.
      if (altri.length) {
        const stesso = altri.find((p) => stessoPc(p, S.coppia)) || null;
        if (!stesso && altri.length >= PC_MAX) { S.troppi = { nuovo: S.coppia }; return false; }
        S.sostituisci = { tolti: stesso ? [stesso] : [], nuovo: S.coppia, rifai: !!stesso };
        return false;
      }
      S.pcs = [S.coppia, ...altri];
    } else {
      S.pcs = S.pcs.map((p) => (p.id === S.coppia.id ? S.coppia : p));
    }
    S.attivo = S.coppia.id;
    if (S.coppia.provvisoria) conferma(S.coppia).catch(() => {});
    else salvaPcs();
    return true;
  }
  // (P2-7) Il PC appena inquadrato ha il suo posto: adesso la sua chiave va nella cassa, e la riga su disco
  async function conferma(c) {
    try { await salvaChiave(c); } catch (e) { avviso("Non riesco a salvare l'associazione su questo telefono: riprova", "err"); throw e; }
    delete c.provvisoria;
    salvaPcs();
  }
  // Il PC appena inquadrato non resta (non era salvato: P2-7): si torna a quello di prima (o al primo della lista)
  function lasciaNuovo(nuovo, poi = null) {
    S.pcs = S.pcs.filter((p) => p.id !== nuovo.id);
    salvaPcs();
    S.coppia = null;
    const prima = S.pcs.find((p) => p.id === S.attivoPrima) || S.pcs[0] || null;
    if (!prima) return dimentica("senza");
    return attivaPc(prima.id, true).then(() => { if (poi) poi(); });
  }
  // «Aggiungi» / «Rifai»: il PC nuovo entra in lista; se è lo stesso PC inquadrato di nuovo, prende il posto della
  // sua riga sola (la chiave, i dati e la copia di quella). «No»: si torna al PC di prima.
  function sostituisci(si) {
    const x = S.sostituisci;
    if (!x) return;
    S.sostituisci = null;
    if (!si) return lasciaNuovo(x.nuovo);
    S.pcs = [x.nuovo, ...S.pcs.filter((p) => p.id !== x.nuovo.id && !x.tolti.includes(p))];
    S.attivo = x.nuovo.id;
    // (la chiave e la copia della riga di prima escono solo quando quella del nuovo è nella cassa: P2-5)
    conferma(x.nuovo).then(() => { for (const p of x.tolti) { cassaTogli(p.id); discoTogli(p.id); DISP.delete(p.id); if (x.rifai) azRinomina(p.id, x.nuovo.id); else azTogliPc(p.id); } }, () => {});
    dopoCiao(true);
  }
  // Il sesto PC: non entra. «Dispositivi» (per scollegarne uno) o di nuovo il PC di prima.
  function troppiVia(disp) {
    const x = S.troppi;
    if (!x) return;
    S.troppi = null;
    return lasciaNuovo(x.nuovo, disp ? apriDispositivi : null);
  }
  // (3.96.4) Una scrittura in volo (un ordine, una stampa, una ricetta, una terapia, qualunque comando che cambia
  // qualcosa sul PC, anche in coda senza collegamento): il PC non si cambia — la risposta, o il rimando, andrebbero
  // al PC nuovo. Quelle di cui non si sa (`scaduta`, il PC non ha risposto in tempo) non tengono fermo il cambio.
  const CAMBIO_NO = "Finisce l'invio in corso, poi puoi cambiare PC";
  function scritturaInVolo() {
    // (3.97.1: una modifica della coda — il posto, «Da fare» — no: è del suo PC, e rimandata non si fa due volte)
    for (const a of S.attese.values()) if (a.msg && a.msg.rq && !a.scaduta && !a.propria) return true;
    for (const o of S.coda.values()) if (o.stato === "coda") return true;
    return false;
  }
  // Le domande che aspettano: falliscono come alla fine della sessione (chiusa), e non si rimandano a nessuno
  function chiudiAttese() {
    for (const a of S.attese.values()) { clearTimeout(a.t); a.no(erroreChiusa(a)); }
    S.attese.clear();
  }
  // Passa a un altro PC della lista (Dispositivi, «Usa questo»): chiude la presa di adesso e si collega a quello.
  // Si ricorda l'ultimo attivo. `forza`: dopo «Scollega» o un «No» alla conferma (niente in volo verso nessuno).
  // (3.96.7) `cambio`: { da, a } — passato da sé perché quello di prima non rispondeva: l'avviso, a sessione aperta (dopoCiao)
  async function attivaPc(id, forza = false, cambio = null) {
    const p = S.pcs.find((x) => x.id === id);
    if (!p || p.id === (S.coppia && S.coppia.id)) { S.menu = false; return render(); }
    if (!forza && scritturaInVolo()) { avviso(CAMBIO_NO, "warn"); return render(); }
    S.cambioAuto = cambio;
    const ws = S.ws; S.ws = null; S.canale = null; S.saluto = null; S.nSessione = "";
    chiudiAttese();
    if (ws) try { ws.close(); } catch { /* già chiusa */ }
    svuota(); zitto();
    S.attivo = id; S.menu = false; S.classifica = false; salvaPcs();
    await caricaCopia(p.id);   // (solo la copia di QUEL PC)
    await parti(p);
  }
  // Un PC della lista che non è l'attivo lo sa con una sessione breve (come la sonda, ma con la sessione: sessioneBreve)
  // e «scollega»; se in SCOLLEGA_MS non risponde, sul telefono si toglie lo stesso, e lo si dice. (3.96.8: in Dispositivi
  // è «Dimentica», la riga trascinata a sinistra — dimenticaPc, più sotto; il «Scollega» di ogni riga non c'è più.)
  const SCOLLEGA_MS = 8e3;
  // «Scollega il PC» (il ⋯) e «Cancella i dati salvati» non si disfano — serve un QR nuovo —: due tocchi, come un
  // ordine. Il primo arma per 6 secondi (il ⋯ resta aperto e lo dice), il secondo scollega; un secondo tocco
  // entro 800 ms è un doppio tocco per sbaglio e non conta. `id`: «*» per il PC attivo, «copia» per i dati salvati.
  function armaVia(id, menu = true) {
    const ora = Date.now(), a = S.viaArma;
    if (menu) S.menu = true;   // (il tocco nel ⋯ lo chiude: qui resta aperto finché non scollega — in Dispositivi no)
    if (!a || a.id !== id || ora - a.ts > 6000) {
      S.viaArma = { id, ts: ora };
      setTimeout(() => { if (S.viaArma && S.viaArma.id === id && Date.now() - S.viaArma.ts >= 6000) { S.viaArma = null; render(); } }, 6100);
      render();
      return false;
    }
    if (ora - a.ts < 800) return false;   // un doppio tocco per sbaglio è un tocco solo
    S.viaArma = null; S.menu = false;
    return true;
  }
  // Il PC attivo: anche sul PC l'associazione finisce («scollega»); un PC di prima non lo conosce: «esci», come
  // sempre (si aspetta che partano — al più 2 secondi —: chiusa la presa subito, non arriverebbero)
  let scollegando = false;
  function scollegaAttivo() {
    if (scollegando) return;
    render();
    if (!S.canale) return dimentica("senza");
    scollegando = true;
    const via = [chiedi("scollega", {}, 2000, true).catch(() => {}), chiedi("esci", {}, 2000).catch(() => {})];
    Promise.race([Promise.all(via), pausa(2000)]).then(() => { scollegando = false; dimentica("senza"); });
  }
  function dimentica(fase) {
    // via l'associazione ATTIVA; se ne restano altre, si passa alla prima
    if (S.coppia) {
      cassaTogli(S.coppia.id); discoTogli(S.coppia.id); azTogliPc(S.coppia.id);
      const resto = S.pcs.filter((p) => p.id !== S.coppia.id);
      if (resto.length) { S.pcs = resto; S.attivo = resto[0].id; salvaPcs(); return attivaPc(resto[0].id); }
    }
    for (const p of S.pcs) { cassaTogli(p.id); azTogliPc(p.id); }
    discoTogliTutte();   // (nessun PC: nessuna copia, nessuna coda)
    S.pcs = []; S.attivo = ""; S.pcsGrezze = [];
    try { localStorage.removeItem(PCS); localStorage.removeItem(CHIAVE); } catch { /* niente */ }
    dimTuttoVia();   // (3.96.8: nessun PC, niente di Dispositivi — gli altri PC nascosti, la riga «Trascina…» contata)
    S.coppia = null; S.chiavi = null; S.canale = null; S.saluto = null; S.nSessione = "";
    svuota();
    zitto();
    const ws = S.ws; S.ws = null;
    if (ws) try { ws.close(); } catch { /* già chiusa */ }
    S.fase = fase; S.menu = false; render();
  }
  async function parti(c) {
    S.coppia = c; S.nuova = null; S.sostituisci = null;
    if (c.id) S.attivo = c.id;
    if (c.id && !S.pcs.some((p) => p.id === c.id)) S.pcs = [c, ...S.pcs];
    await chiaviDi(c);
    S.fase = "collego";
    render();
    collega();
  }
  // Le chiavi della coppia attiva: quella di adesso e, se c'è, quella rinnovata che aspetta il primo saluto;
  // la stanza è sempre la stessa (quella del QR), e si entra con la prova (le chiavi d'entrata del telefono).
  async function chiaviDi(c) {
    const ch = await P.chiaviCoppia(c.k);
    if (!c.stanza) c.stanza = ch.stanza;
    S.chiavi = { ...ch, stanza: c.stanza, k: c.k };
    S.stanze = stanzeDi(c, ch.stanza);
    S.chiaviProssima = c.prossima ? { ...(await P.chiaviCoppia(c.prossima)), stanza: c.stanza, k: c.prossima } : null;
    S.entra = [(await P.chiaviEntra(c.k)).tel, S.chiaviProssima ? (await P.chiaviEntra(c.prossima)).tel : "", c.jkVecchia && c.jkVecchia.fino > Date.now() ? c.jkVecchia.tel : ""].filter(Boolean);
    S.codice = await P.codice(c.k);
  }
  // (P2-1) Le stanze dove cercare il PC: rinnovata la chiave, finita la finestra del QR, il PC passa alla stanza che
  // nasce dalla chiave nuova (`kStanza`); prima, e se lì non c'è, quella di prima (`c.stanza`). La prima è la più
  // probabile; se il PC non c'è, si prova l'altra (S.giro). Trovato il PC nella stanza nuova, è lei per sempre.
  function stanzeDi(c, kStanza) {
    const dopo = Date.now() > (c.qrFino || 0) + 30e3;
    return [...new Set(dopo ? [kStanza, c.stanza] : [c.stanza, kStanza])].filter((x) => /^[0-9a-f]{32}$/.test(x || ""));
  }
  const stanzaOra = () => (S.stanze && S.stanze.length ? S.stanze[(S.giro || 0) % S.stanze.length] : S.chiavi.stanza);
  // La sfida del ripetitore (3.87): la prova con ogni chiave d'entrata che si ha (quella di adesso, quella
  // rinnovata, quella di prima): una basta. Un ripetitore di prima non la manda, e si entra come sempre.
  async function rispondiSfida(ws, sfida, chiavi) {
    if (typeof sfida !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(sfida) || !chiavi.length) return;
    try {
      const prova = await Promise.all(chiavi.map((c) => P.provaEntra(c, sfida)));
      if (ws.readyState === 1) ws.send(JSON.stringify({ prova }));
    } catch { /* senza prova: il ripetitore deciderà */ }
  }

  // ---------------------------------------------------------------- la presa
  // Una presa sola alla volta, e solo con l'app davanti: si apre quando l'app
  // torna visibile (visibilitychange, pageshow) o la rete torna (online), si
  // chiude (codice 1000) quando va in sottofondo o la pagina se ne va (pagehide).
  // Caduta, si riprova da 1 secondo e poi sempre più di rado (fino a 5 minuti,
  // ±50 % di caso: tanti telefoni non tornano tutti insieme); la rincorsa
  // riparte da capo solo dopo 2 minuti di presa tenuta. Codice 4001 (un altro
  // dispositivo): non si riprova da sé. Codice 4403 (il ponte non vuole più
  // questo telefono): ci si ferma, «Scollegato».
  const inLinea = () => navigator.onLine !== false;
  const davantiOra = () => document.visibilityState === "visible";
  const pronto = () => !!S.canale && !!S.ws && S.ws.readyState === 1 && S.pari === true && inLinea();
  function collega() {
    if (!S.chiavi || (S.ws && S.ws.readyState <= 1) || !davantiOra()) return;   // (in sottofondo nessuna presa)
    clearTimeout(S.tRiprova); clearInterval(S.tGrazia); S.tGrazia = 0;
    const stanza = stanzaOra();
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ponte/ws?r=${stanza}&ruolo=tel`);
    ws.binaryType = "arraybuffer";
    S.ws = ws; S.wsStanza = stanza;
    // (una rete lenta o sparita può lasciarla «in apertura» per minuti)
    const tApri = setTimeout(() => { if (S.ws === ws && ws.readyState === 0) try { ws.close(); } catch { /* già chiusa */ } }, APRI_MAX);
    let fila = Promise.resolve();
    ws.onmessage = (e) => {
      if (S.ws !== ws) return;
      clearTimeout(S.tPong); S.tPong = 0;   // qualunque cosa arrivi, la presa è viva
      if (e.data === "pong") return;
      fila = fila.then(() => ricevi(e.data)).catch(() => {});
    };
    ws.onclose = (e) => {
      clearTimeout(tApri);
      if (S.ws !== ws) return;
      clearTimeout(S.tStabile);
      S.ws = null; S.pari = null; S.saluto = null;
      clearTimeout(S.tPong); S.tPong = 0;
      if (!S.chiavi) return;
      // un altro telefono (o un'altra scheda) ha preso il posto di questo: niente tiro alla fune
      if (e && e.code === 4001) return altrove();
      // il ponte non riconosce più questo telefono: ci si ferma, finché il medico non riprova
      if (e && e.code === 4403) return scollegato();
      if (S.fase === "collego" && S.tentativi >= 1) S.fase = "pc";   // il ponte stesso non risponde
      if (document.visibilityState === "visible") riprova();
      render();
    };
    ws.onopen = () => {
      clearTimeout(tApri);
      if (S.ws !== ws) return;
      clearTimeout(S.tStabile); S.tStabile = setTimeout(() => { S.tentativi = 0; }, SU_STABILE);   // (la rincorsa riparte da 1 s solo dopo 2 minuti su)
      batti();
    };
  }
  function riprova() {
    clearTimeout(S.tRiprova);
    const b = Math.min(RIPROVA_MAX, RIPROVA_MIN * 2 ** Math.min(S.tentativi++, 12));
    S.tRiprova = setTimeout(collega, Math.round(b * (0.5 + Math.random())));
  }
  // In sottofondo la presa si chiude, pulita (1000): subito, o — se un comando
  // aspetta ancora la sua risposta (un ordine, una stampa, un salvataggio, un
  // «accetta») — appena la risposta arriva, e comunque entro 20 secondi. Quello
  // che resta senza risposta lo rimanda `rimanda()` alla presa del ritorno, con
  // lo stesso numero: il PC non rifà una scrittura. Niente si apre da sé sul PC.
  // (anche il rinnovo della chiave, da «rinnova» al primo saluto con la chiave nuova: in sottofondo subito dopo il QR,
  // la presa non si chiude a metà — ha la stessa grazia di un comando del medico)
  const inVolo = () => { if (S.rinnovando) return true; for (const a of S.attese.values()) if (a.inviata && !a.scaduta && !a.msg.auto) return true; return false; };
  function sottofondo(subito) {
    if (davantiOra() || !S.ws) return;
    if (!subito && inVolo()) {
      if (S.tGrazia) return;
      const t0 = Date.now();
      S.tGrazia = setInterval(() => {
        if (davantiOra() || !S.ws) { clearInterval(S.tGrazia); S.tGrazia = 0; return; }
        if (!inVolo() || Date.now() - t0 >= GRAZIA) { clearInterval(S.tGrazia); S.tGrazia = 0; chiudiPresa(); }
      }, 250);
      return;
    }
    chiudiPresa();
  }
  function chiudiPresa() {
    const ws = S.ws;
    clearTimeout(S.tRiprova); clearTimeout(S.tPong); S.tPong = 0; clearTimeout(S.tStabile);
    if (!ws) return;
    S.ws = null; S.pari = null; S.saluto = null;
    ws.onmessage = null; ws.onclose = null;
    try { ws.close(1000); } catch { /* già chiusa */ }
  }
  document.addEventListener("visibilitychange", () => { if (!davantiOra()) sottofondo(false); });
  // (3.87) In sottofondo l'app si copre: l'istantanea che iOS tiene per il selettore delle app non mostra
  // pazienti. Tornata davanti, si scopre (i dati sono quelli di prima, in memoria, finché la sessione c'è).
  const copri = () => document.documentElement.classList.toggle("coperto", document.visibilityState === "hidden");
  document.addEventListener("visibilitychange", copri);
  window.addEventListener("pagehide", () => document.documentElement.classList.add("coperto"));
  window.addEventListener("pageshow", copri);
  window.addEventListener("pagehide", () => sottofondo(true));
  // (le copie degli esiti restano: sono la copia, anche su disco — salvata subito, la pagina può non tornare)
  window.addEventListener("pagehide", () => salvaCopiaPresto(true));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") salvaCopiaPresto(true); });
  // Il battito: se il «pong» non torna, la presa è morta anche se sembra
  // aperta (una rete che la lascia cadere senza dirlo): se ne apre un'altra.
  // Su una rete lenta il «pong» arriva dopo quello che è già per strada (un
  // pezzo di PDF): lo si aspetta anche per quello.
  function batti() {
    const ws = S.ws;
    if (!ws || ws.readyState !== 1 || S.tPong) return;
    ws.send("ping");
    let strada = ws.bufferedAmount;
    for (const a of S.attese.values()) if (!a.scaduta) strada += a.grosso || 0;
    S.tPong = setTimeout(() => { S.tPong = 0; if (S.ws === ws) rifai(); }, PONG + perRete(strada));
  }
  function rifai() {
    const ws = S.ws;
    if (!davantiOra()) return chiudiPresa();
    S.ws = null; S.pari = null; S.saluto = null;
    clearTimeout(S.tPong); S.tPong = 0;
    if (ws) try { ws.close(); } catch { /* già chiusa */ }
    collega();
  }
  setInterval(() => { if (document.visibilityState === "visible") batti(); }, BATTITO);
  // Il ponte dice solo se dall'altra parte c'è il PC.
  function presenza(pari) {
    S.pari = pari;
    // (P2-1) il PC c'è nella stanza della chiave nuova: da adesso è lei la stanza di questa coppia
    if (pari && S.coppia && S.wsStanza && S.wsStanza !== S.coppia.stanza && S.stanze && S.stanze.includes(S.wsStanza)) {
      S.coppia.stanza = S.wsStanza; S.chiavi = { ...S.chiavi, stanza: S.wsStanza }; S.stanze = [S.wsStanza]; S.giro = 0;
      if (S.chiaviProssima) S.chiaviProssima = { ...S.chiaviProssima, stanza: S.wsStanza };
      salvaPcs();
    }
    // …il PC non c'è: fra poco, l'altra stanza (se ce n'è un'altra) — o, con una sola, di nuovo la stessa: il
    // ripetitore dice «non c'è» anche di un PC che tace da troppo (addormentato), e quando batte di nuovo lo dice
    // solo a chi entra (3.90)
    clearTimeout(S.tGiro);
    if (pari && S.stanze && S.stanze.length === 1) S.giro = 0;
    if (!pari && S.stanze && S.stanze.length) {
      const ws = S.ws;
      S.tGiro = setTimeout(() => { if (S.ws === ws && S.pari !== true) { S.giro = (S.giro || 0) + 1; chiudiPresa(); collega(); } },
        Math.min(60e3, (S.canale ? 3 : 1) * GIRO_MS * 2 ** Math.floor((S.giro || 0) / 2)));   // (un PC spento: sempre più di rado; con una sessione aperta si aspetta di più — un PC che si rifà la presa torna in un attimo)
    }
    if (pari && !S.canale && !S.saluto && (S.fase === "collego" || S.fase === "pc")) saluta();
    else if (pari && S.canale) {
      rimanda();          // le domande rimaste senza risposta: di nuovo (il PC non rifà una scrittura)
      aggiornaOrdini();   // tornati in linea: a che punto sono gli ordini
      if (S.rinfresca) { S.rinfresca = false; rileggi(); }
    }
    if (!pari && !S.canale && S.fase === "collego") S.fase = "pc";
    render();
  }
  // (3.87) Con la chiave rinnovata, se c'è (il primo saluto con lei la fa diventare LA chiave, qui e sul PC);
  // se il PC non risponde a quella, il tentativo dopo usa quella di prima. `entra`: questo telefono sa
  // provare l'entrata nella stanza — il PC darà al ripetitore anche la sua chiave d'entrata.
  let salutiSenza = 0;
  async function saluta(rinnovo = false) {
    const n = P.casuale(16);
    // (P2-4) chiesto il rinnovo, si saluta solo con la chiave nuova: mai indietro verso K per una risposta sotto K
    const ch = S.chiaviProssima || S.chiavi;
    const mio = { n: P.b64u(n), byte: n, t0: Date.now(), ch, rinnovo };
    S.saluto = mio;
    manda(await P.sigilla(ch.salutoTel, P.TIPO.SALUTO_TEL, 0, { v: 1, n: mio.n, dev: S.coppia.dev, entra: 1 }));
    setTimeout(() => {
      if (S.saluto !== mio) return;
      S.saluto = null;
      salutiSenza++;
      if (rinnovo) { if (S.rinnovo) S.rinnovo.fatto(false); return; }
      if (S.fase === "collego") { S.fase = "pc"; render(); }
      if (S.pari && S.fase === "pc") saluta();
    }, 8000);
  }
  // Il saluto è tornato con la chiave rinnovata: da adesso è lei (quella di prima resta solo come chiave
  // d'entrata, per un giorno: la stanza la cambia quando il PC rientra)
  async function rinnovata() {
    const c = S.coppia;
    if (!c || !c.prossima) return;
    const prima = (await P.chiaviEntra(c.k)).tel;
    c.k = c.prossima; delete c.prossima;
    c.jkVecchia = { tel: prima, fino: Date.now() + 24 * 3600e3 };
    c.rinnovata = Date.now();
    // (la cassa che non si scrive adesso: resta {k, prossima} — al prossimo avvio si saluta con prossima, e il PC,
    // che l'ha già fatta sua, risponde: si ritorna qui)
    await salvaChiave(c).catch(() => {});
    salvaPcs();
    await chiaviDi(c);
  }
  // Dopo il «ciao»: il PC in pausa (un altro utente nel gestionale) si ferma qui; se no la chiave si rinnova
  // (una volta per associazione, anche per quelle di prima della 3.87: in silenzio), poi l'elenco.
  async function dopoCiao(nuova, d = S.ultimoCiao) {
    S.ultimoCiao = d || null;
    S.nonSalvare = false;   // («Cancella i dati salvati» vale fino alla sessione dopo)
    if (d && typeof d.pausa === "string" && d.pausa) {
      S.pausa = d.pausa.slice(0, 120);
      S.fase = "pausa"; render();
      return;
    }
    S.pausa = "";
    // (il codice del QR, quello sotto il QR del PC: la chiave rinnovata ne ha un altro)
    const codice = S.codice;
    await rinnova().catch(() => {});
    if (!S.canale) return;
    S.fase = "pronta";
    // (3.96.7) l'ultima sessione con questo PC: chi scegliere, se un giorno quello di sempre non risponde
    if (S.coppia && !S.coppia.provvisoria) { S.coppia.usato = Date.now(); salvaPcs(); }
    // passati da sé a questo PC (quello di prima non rispondeva): lo si dice, una volta
    const c = S.cambioAuto;
    S.cambioAuto = null;
    if (c && S.coppia && c.a === S.coppia.id) avviso(`Collegato a «${nomePc(S.coppia)}»${c.da ? ` — «${c.da}» non risponde` : ""}`, "", false, null, 6000);
    render();
    appuntiAvvia();   // (i pin «Da rivedere»: la chiave d'accordo col PC, poi letti — una volta)
    if (S.vista.nome === "dispositivi") caricaDispositivi(true);   // (3.96.8: collegati con Dispositivi davanti — dopo «Dimentica» dell'attivo —: le sue postazioni e stampanti)
    // il codice dell'associazione si guarda solo adesso, accanto a quello sotto il QR del PC: poi non serve
    carica().then(() => { if (nuova && S.fase === "pronta") avviso(`Associato · codice ${codice}`); azInvia(); gInvia(); });
  }
  // (3.87) La chiave nuova: un ECDH dentro questa sessione cifrata (il QR non ha queste chiavi pubbliche), e
  // da lì e da K la chiave che prende il posto di K, qui e sul PC. Un PC di prima non conosce `rinnova`:
  // si resta con K, e si riprova alla prossima sessione.
  // (Un PC che non conosce «rinnova», o che dice di no — fuori dalla finestra del QR, già rinnovata —: non si chiede più
  // finché l'app resta aperta. La rete che cade, il tempo che scade, la sessione chiusa, un guasto sul PC: si riprova
  // alla prossima sessione — il PC tiene la chiave del QR per questo telefono finché il rinnovo non è fatto.)
  const RINNOVO_NO = new Set(["Rinnovo non previsto", "Comando sconosciuto", "Questo PC è in sola lettura"]);
  async function rinnova() {
    if (S.rinnovando) return;
    S.rinnovando = true;
    try { await rinnovaOra(); } finally { S.rinnovando = false; }
  }
  async function rinnovaOra() {
    const c = S.coppia;
    if (!c || c.rinnovata || c.prossima || senzaCassa || S.rinnovaNo === c.id || !S.canale) return;
    // (P2-3) solo da dentro la stanza vera — il ripetitore ha detto «entrato» a questa presa —, e legata a questa
    // sessione (i due numeri del saluto) e alla stanza del QR: lo stesso legame lo fa il PC
    if (!S.ws || S.entrato !== S.ws) return;
    let legame;
    const sessione = S.nSessione;
    try { legame = P.legameDi(S.nSessione, S.nPc, c.stanza); } catch { return; }
    const e = await P.coppiaEcdh();
    // (la sessione chiusa intanto: niente — il legame è di questa, e un «rinnova» rimandato in un'altra darebbe al PC
    // una chiave nuova diversa da quella fatta qui)
    if (!S.canale || S.nSessione !== sessione) return;
    let d;
    // (non `auto`: in sottofondo la presa aspetta la risposta, come per un comando del medico — sul PC non conta
    // come un comando: PONTE_DA_SE)
    try { d = await chiedi("rinnova", { pub: P.b64u(e.pub) }, TEMPO, false, { rq: nuovoRq() }); }
    catch (err) { if (err && err.dalPc && !err.incerto && RINNOVO_NO.has(err.message)) S.rinnovaNo = c.id; return; }
    let pubPc;
    try { pubPc = P.daB64u(d && d.pub); } catch { return; }
    if (S.coppia !== c || S.nSessione !== sessione) return;
    const prossima = await P.rinnova(c.k, e.privata, pubPc, e.pub, pubPc, legame);
    // (P2-6) la chiave nuova prima nella cassa: se non si salva, il rinnovo non si fa (niente saluto con lei)
    c.prossima = prossima;
    try { await salvaChiave(c); } catch { delete c.prossima; S.rinnovaNo = c.id; return; }
    await chiaviDi(c);
    // il primo saluto con la chiave nuova: il PC la fa sua, e la sessione continua su lei
    await new Promise((fatto) => { S.rinnovo = { fatto }; saluta(true); setTimeout(() => fatto(false), 9000); });
    S.rinnovo = null;
  }
  const manda = (f) => { if (S.ws && S.ws.readyState === 1) { S.ws.send(f); return true; } return false; };
  // Quello che non si apre con le nostre chiavi si ignora e basta.
  async function ricevi(dati) {
    if (typeof dati === "string") {
      try {
        const m = JSON.parse(dati);
        if (typeof m.pari === "boolean") presenza(m.pari);
        if (typeof m.sfida === "string" && S.ws) rispondiSfida(S.ws, m.sfida, S.entra);
        // (la stanza ha detto «entrato»: questa presa ha provato una chiave d'entrata che il PC le ha dato)
        if (typeof m.entrato === "number" && S.ws) S.entrato = S.ws;
        // (P3: entrato con la prima, quella di adesso — la stanza la sa: quella di prima non serve più)
        if (m.entrato === 0 && S.coppia && S.coppia.jkVecchia && !S.chiaviProssima) { delete S.coppia.jkVecchia; salvaChiave(S.coppia).catch(() => {}); }
      } catch { /* niente */ }
      return;
    }
    const b = new Uint8Array(dati);
    const h = P.leggiTestata(b);
    if (!h) return;
    if (h.tipo === P.TIPO.SALUTO_PC) {
      // (con le chiavi del saluto che aspetta; un «riparti» con quelle di adesso o con quelle rinnovate)
      let m = null, ch = null;
      for (const x of [S.saluto && S.saluto.ch, S.chiavi, S.chiaviProssima]) {
        if (!x || m) continue;
        try { m = (await P.apri(x.salutoPc, b, P.TIPO.SALUTO_PC)).dati; ch = x; } catch { /* un'altra */ }
      }
      if (!m) return;
      // il PC non conosce la nostra sessione (si è riavviato, o l'ha chiusa):
      // vale solo se parla di QUESTA sessione — ripetuto più tardi non chiude niente
      if (m.riparti) { if (S.canale && m.eco === S.nSessione) { visto(S.coppia); chiusa(m.perche || "riavvio", m.testo); } return; }
      if (!S.saluto || m.eco !== S.saluto.n || ch !== S.saluto.ch) return;   // un saluto vecchio, o non nostro
      visto(S.coppia);   // (3.96.7: la risposta al saluto è un messaggio vero del PC — anche il suo «no»: è acceso)
      const mio = S.saluto;
      S.saluto = null;
      salutiSenza = 0;
      if (m.no) { if (mio.rinnovo && S.rinnovo) S.rinnovo.fatto(false); return mio.cambio ? cambioNo() : rifiuta(); }   // il PC è di un altro telefono
      // il PC ha risposto alla chiave rinnovata: da adesso è lei
      if (mio.ch === S.chiaviProssima) await rinnovata();
      // (P2-4: una risposta con la chiave di prima non fa buttare quella rinnovata — il telefono saluta solo con lei)
      S.canale = P.canaleTel(await P.chiaviSessione(mio.ch.k, mio.byte, P.daB64u(m.n)));
      S.cambio = null;
      S.nSessione = mio.n; S.nPc = m.n;
      S.ultimo = Date.now();
      // l'ora del PC, a metà fra il saluto e la risposta: un orologio del telefono
      // avanti o indietro non cambia quando un ordine scade
      if (Number.isFinite(m.ora)) S.scarto = Math.round(m.ora - (mio.t0 + Date.now()) / 2);
      if (mio.rinnovo) {
        if (S.rinnovo) S.rinnovo.fatto(true);
        // (3.99.4) la sessione nuova non ha il «ciao»: il PC non saprebbe il nostro orologio, e la coda non può contare i
        // suoi 10 minuti (ponteCodaGate) — lo si manda anche qui, solo per l'ora; finché non risponde, niente parte da sé
        chiedi("ciao", { ora: Date.now() }, TEMPO, true).then(() => oraMisurata(mio.n), () => {});
        return;   // (la sessione nuova, con la chiave nuova: si continua da dov'eri)
      }
      // (senza aspettare qui: la risposta passa da questa stessa fila)
      chiedi("ciao", { ora: Date.now() }, TEMPO, true).then((d) => {   // (3.98.5 `ora`: il PC misura il nostro orologio — la coda: ponteCodaGate)
        oraMisurata(mio.n);
        const nuova = S.classifica;   // un QR appena inquadrato
        // il PC ha detto chi è: il nome e la versione (per il menu e Dispositivi); un QR nuovo che prenderebbe il
        // posto di un PC che c'è: prima si chiede (S.sostituisci)
        if (!classificaCiao(d)) { S.fase = S.troppi ? "troppi" : "sostituisci"; render(); return; }
        dopoCiao(nuova, d);
      }, (e) => avviso(e.message, "err"));
      return;
    }
    if (h.tipo !== P.TIPO.DATI_PC || !S.canale) return;
    let d;
    const canale = S.canale;
    try { d = await canale.decifra(b); } catch { return; }
    visto(S.coppia);   // (⋯ → Dispositivi: «visto alle …»)
    if (d.re != null) {
      const a = S.attese.get(d.re);
      if (!a) return;
      S.attese.delete(d.re);
      clearTimeout(a.t);
      if (a.scaduta) a.tardi(d);   // la risposta di una scrittura di cui non si sapeva: adesso si sa
      else if (d.ok) a.si(d.dati);
      else a.no(errDa(d));
      return;
    }
    // (3.96.8: la fine di una sessione che intanto non è più quella di adesso — il PC appena dimenticato —: niente)
    if (d.evento === "fine") return canale === S.canale ? chiusa(d.perche, d.testo) : undefined;
    if (d.evento === "ordine" && d.ordine) { ordineVisto(d.ordine); render(); return; }
    // (le stampe del PC cambiate: i bottoni di stampa si accendono o si spengono, col perché)
    if (d.evento === "stampa" && d.stampa && typeof d.stampa === "object") { if (S.catalogo) { S.catalogo = { ...S.catalogo, stampa: d.stampa }; render(); } return; }
    if (d.evento === "avviso") avviso(d.testo);
    if (d.evento === "esiti") return esitiControllati(d);
    // (3.96.9) «Disinstalla»: i passi sul PC (o sulla sua stazione), uno alla volta, nel foglio aperto
    if (d.evento === "disinstalla") return canale === S.canale ? disEvento(d) : undefined;
    // («Vedi»: il visualizzatore è aperto sul PC, adesso si aspetta il disegno)
    if (d.evento === "immagine") immEvento(d);
  }
  const errDa = (d) => Object.assign(new Error(d.errore || "Non riuscito sul PC"), { dalPc: true, dati: d.dati, incerto: !!d.incerto, dimesso: !!d.dimesso, scaduta: !!d.scaduto, smart: d.smart || null, occupato: !!d.occupato,
    impegnato: !!d.impegnato, senzaLink: !!d.senzaLink, area: areaTerDa(d.area), riprova: d.riprova === true,
    rifiutata: !!d.rifiutata, solaLettura: !!d.solaLettura,
    // (3.98.5: «non adesso» — niente fatto, si rimanda — e la porta dei 10 minuti della coda: gNonAdesso)
    nonAdesso: !!d.nonAdesso, sessione: !!d.sessione, pausa: !!d.pausa, senzaGestionale: !!d.senzaGestionale, codaFerma: !!d.codaFerma,
    ricarica: Array.isArray(d.cambiati) || Array.isArray(d.chiusi) ? [...(d.cambiati || []), ...(d.chiusi || [])] : null });
  // (la Terapia fermata dal gestionale su un'altra area: l'area del paziente `k` e i due nomi — dal PC, controllati)
  const areaTerDa = (x) => (x && typeof x === "object" && typeof x.k === "string" && x.k && x.k.length <= 44 && typeof x.da === "string" && x.da
    && typeof x.a === "string" && x.a ? { k: x.k, da: x.da.slice(0, 40), a: x.a.slice(0, 40) } : null);
  // Un comando al PC. `auto`: lo manda l'app da sé (non il medico), e non
  // tiene aperta la sessione — né qui né sul PC. `tempo`: quanto può volerci,
  // il PC e la rete (un pezzo grande ci mette di più). Una domanda rimasta
  // senza risposta quando la presa cade si rimanda da sola appena torna.
  //   o.rq     una scrittura: il suo numero, e il PC la fa una volta sola anche
  //            se arriva due volte. Senza rete aspetta lei (le letture no:
  //            si rileggono al ritorno).
  //   o.tardi  passato il tempo, la risposta che arriva dopo va qui (la
  //            scrittura si rimanda ancora, per 10 minuti)
  //   o.grosso quanti byte porta la risposta (per il battito, su una rete lenta)
  //   o.scade  (un ordine) l'ora oltre la quale, se non è ancora partita, non parte più
  //   o.partita quando parte davvero (la prima volta)
  // (3.90) Una lettura che arriva mentre il PC manda un ordine: il PC risponde subito «occupato» (ponte-sw.js,
  // ponteOccupato) — la scheda del gestionale aspetterebbe la fine dell'ordine. Qui si tiene quello che c'è e si
  // chiede di nuovo fra OCCUPATO_MS, finché l'ordine finisce (al più OCCUPATO_GIRI volte: un ordine dura al più
  // 4 minuti); mai «il PC non risponde». Solo le letture: una scrittura (`o.rq`) non si rifà da sé.
  const OCCUPATO_MS = 4e3, OCCUPATO_GIRI = 60;
  // Con la copia a schermo e la sessione chiusa (all'apertura, dopo i 3 minuti): il tocco che vuole il PC prova a
  // collegarsi — al più COLLEGA_MS, con l'icona che gira — e, se ci riesce, il comando parte come sempre; se no
  // «PC non raggiungibile: niente fatto». Mai messo in coda per dopo, mai un «fatto» finto. Le letture che partono
  // aprendo un paziente o una scheda (LETTURE_VISTA) restano zitte: si vede la copia.
  // Le domande che la sessione finita lascia senza risposta: «Sessione chiusa» per chi aspettava, ma non è il perché
  // dell'elenco (S.erroreLista: l'icona lo direbbe in testa, «Sessione chiusa», anche dopo che la sessione nuova è aperta)
  // (3.99.4) una domanda che era già partita (`inviata`) e resta senza risposta: il PC può averla fatta — chi aspetta lo
  // sa (una scrittura della coda diventa «Da controllare», mai «da inviare» di nuovo: gUna)
  const erroreChiusa = (a) => Object.assign(new Error("Sessione chiusa"), { chiusa: true, ...(a && a.inviata ? { inviata: true } : {}) });
  const COLLEGA_MS = 8000;
  const LETTURE_VISTA = new Set(["esiti", "cartella", "ristampe", "richieste", "terapie", "dispositivo"]);
  let collegando = null;
  function dopoCollegato() {
    if (collegando) return collegando;
    if (S.fase === "chiusa" || S.fase === "pc") riapri(); else collega();
    collegando = new Promise((ok, no) => {
      const t0 = Date.now();
      const giro = setInterval(() => {
        if (S.canale && S.fase === "pronta" && pronto()) { clearInterval(giro); collegando = null; ok(); }
        else if (Date.now() - t0 >= COLLEGA_MS || !S.coppia) { clearInterval(giro); collegando = null; no(new Error("PC non raggiungibile: niente fatto")); render(); }
      }, 200);
    });
    render();   // (l'icona gira)
    return collegando;
  }
  function chiedi(cmd, args = {}, tempo = TEMPO, auto = false, o = {}) {
    if (!S.canale && !auto && S.daCopia && vedeDati()) {
      return dopoCollegato().then(() => chiedi(cmd, args, tempo, auto, o),
        (e) => { throw LETTURE_VISTA.has(cmd) ? Object.assign(e, { offline: true }) : e; });
    }
    if (o.rq) return chiediUna(cmd, args, tempo, auto, o);
    const giro = (n) => chiediUna(cmd, args, tempo, auto, o).catch((e) => {
      if (!e || !e.occupato || n >= OCCUPATO_GIRI) throw e;
      if (n === 0 && !auto) avviso("Il PC sta mandando un ordine: riprovo");
      return new Promise((ok) => setTimeout(ok, OCCUPATO_MS)).then(() => giro(n + 1));
    });
    return giro(0);
  }
  function chiediUna(cmd, args = {}, tempo = TEMPO, auto = false, o = {}) {
    return new Promise((si, no) => {
      if (!S.canale) { no(erroreChiusa()); return; }
      if (!o.rq && !pronto()) {
        S.rinfresca = true;
        no(Object.assign(new Error(inLinea() ? "PC non raggiungibile" : "Senza rete"), { offline: true }));
        return;
      }
      if (!auto) S.ultimo = Date.now();
      const id = ++S.id;
      const a = { msg: { id, cmd, ...args, ...(auto ? { auto: true } : {}), ...(o.rq ? { rq: o.rq } : {}) }, si, no, tardi: o.tardi || null, grosso: o.grosso || 0,
        inviata: false, scaduta: false, scade: o.scade || 0, partita: o.partita || null, propria: !!o.propria };
      a.t = setTimeout(() => scaduta(id), tempo);
      if (a.scade) setTimeout(() => {
        if (a.inviata || S.attese.get(id) !== a) return;
        clearTimeout(a.t); S.attese.delete(id);
        no(Object.assign(new Error("Scaduta: non inviata"), { scaduta: true }));
      }, Math.max(0, a.scade - Date.now()));
      S.attese.set(id, a);
      if (pronto()) spedisci(a);
    });
  }
  function spedisci(a) {
    const c = S.canale;
    // (ancora in sospeso — o «esci», che parte anche se la sessione qui è già chiusa)
    if (a.scade && !a.inviata && Date.now() >= a.scade) return;   // scaduta prima di partire: non parte più
    // (3.99.4) una scrittura della coda porta l'ora dell'invio (`coda.ora`, ponteCodaGate): quella di adesso, quando parte
    // davvero — una che ha aspettato la presa non sembra «l'orologio del telefono è cambiato»
    if (a.msg.coda && typeof a.msg.coda === "object" && Number.isFinite(a.msg.coda.ora)) a.msg.coda = { ...a.msg.coda, ora: Date.now() };
    c.cifra(a.msg).then((f) => {
      if (!(S.attese.get(a.msg.id) === a || a.msg.cmd === "esci") || (a.scade && !a.inviata && Date.now() >= a.scade) || !manda(f)) return;
      if (!a.inviata && a.partita) a.partita();
      a.inviata = true;
    },
      (e) => { if (S.attese.get(a.msg.id) === a) { clearTimeout(a.t); S.attese.delete(a.msg.id); if (!a.scaduta) a.no(e); } });
  }
  // la presa nuova (o il PC tornato): le domande in sospeso, di nuovo — cifrate
  // di nuovo, con lo stesso numero
  function rimanda() { for (const a of S.attese.values()) spedisci(a); setTimeout(azInvia, 0); setTimeout(gInvia, 0); }
  function scaduta(id) {
    const a = S.attese.get(id);
    if (!a || a.scaduta) { if (a) S.attese.delete(id); return; }
    const assente = S.pari === false || !inLinea();
    if (!a.inviata) {
      // mai partita: si sa che il PC non l'ha
      S.attese.delete(id);
      a.no(Object.assign(new Error(inLinea() ? "PC non raggiungibile: niente mandato" : "Senza rete: niente mandato al PC"), { nonInviata: true }));
      return;
    }
    if (a.tardi) { a.scaduta = true; a.t = setTimeout(() => scaduta(id), TARDI_MAX); } else S.attese.delete(id);
    a.no(Object.assign(new Error(assente ? "PC non raggiungibile" : "Il PC non ha risposto in tempo"), { tempo: true, inviata: true }));
    if (!assente) rifai();   // una risposta che non arriva: la presa può essere morta
  }
  // Una scrittura: un numero suo, e la risposta che arriva tardi la chiude
  // lo stesso — `si` con i dati del PC, o l'errore.
  const nuovoRq = () => P.b64u(P.casuale(12));
  function scrivi(cmd, args, tempo, si, frase) {
    return chiedi(cmd, args, tempo, false, { rq: nuovoRq(), tardi: (d) => {
      if (d.ok) { si(d.dati); if (frase) avviso(frase); } else errore(errDa(d));
      render();
    } });
  }
  // La sessione è finita. Per i 3 minuti senza comandi o l'estensione del PC riavviata, quello che si vedeva resta
  // come copia (copiaMetti: «dati delle HH:MM», sola lettura, l'icona «non collegato») e ci si ricollega al primo
  // tocco o tornando sull'app; per ogni altra fine niente dati dei pazienti restano a schermo.
  function chiusa(perche, testo) {
    S.canale = null; S.saluto = null; S.nSessione = "";
    for (const a of S.attese.values()) { clearTimeout(a.t); a.no(erroreChiusa(a)); }
    S.attese.clear();
    // i 3 minuti senza comandi, o l'estensione del PC riavviata: del paziente dov'eri resta solo quale era e su che
    // scheda (in memoria); lo si riapre quando il PC risponde, se è ancora nel suo elenco — dei suoi dati resta solo la
    // copia degli esiti (tieniCopie: in memoria, 15 minuti, mostrata come copia finché il PC non risponde)
    // (e una copia degli esiti, in memoria, per al più 15 minuti: tieniCopie — mostrata come copia finché il PC risponde)
    const tieni = perche === "inattivo" || perche === "riavvio";
    const rip = tieni && S.vista.nome === "paziente" ? { ep: S.vista.ep, scheda: S.scheda } : null;
    const foto = tieni && S.coppia ? (S.daCopia ? null : copiaFoto(S, S.coppia.id)) : null;
    const gia = tieni && S.daCopia ? { pazienti: S.pazienti, triage: S.triage, mappa: S.mappa, ts: S.daCopia } : null;   // (era già la copia: resta lei)
    if (foto && !S.nonSalvare) discoScrivi(foto).catch(() => {});
    // (i referti che stavi leggendo restano aperti: lo schermo resta la copia, non si richiude sotto gli occhi)
    const aperti = tieni && rip ? [...S.aperti] : [];
    svuota(tieni);
    S.riprendi = rip;
    if (foto) copiaMetti(S, { ...foto, esiti: [] });   // (gli esiti: tieniCopie li ha già tenuti in S.copie)
    else if (gia) copiaMetti(S, { v: 1, pc: "", esiti: [], ...gia });
    if (rip && (foto || gia)) { S.vista = { nome: "paziente", ep: rip.ep }; S.scheda = rip.scheda; for (const id of aperti) S.aperti.add(id); }
    S.perche = perche || "";
    S.testoFine = testo || PERCHE[perche] || "La sessione è finita";
    if (FINITE.has(perche)) return dimentica("finita");   // la chiave non vale più
    zitto();
    S.fase = "chiusa"; S.menu = false;
    // l'estensione sul PC si è riavviata (Chrome, il PC che dorme, un aggiornamento): nessuno l'ha chiusa, e il
    // medico non deve saperlo — ci si ricollega da soli, sul paziente dov'eri
    if (perche === "riavvio") return riapri();
    render();
  }
  // Il PC è di un altro telefono. La chiave del QR resta (serve a «Usa questo
  // telefono»); non si prova da sé, e dati non ce ne sono.
  function rifiuta() {
    // (il PC del QR c'è, e ha un altro telefono: la sua chiave si tiene — serve a «Usa questo telefono», anche
    // riaprendo l'app —; non prende il posto di nessuno, quindi non c'è niente da chiedere: P2-7)
    if (S.coppia && S.coppia.provvisoria) {
      S.classifica = false;
      // (3.96.4: al più PC_MAX anche così — il sesto non resta)
      if (S.pcs.filter((p) => !p.provvisoria).length >= PC_MAX) { S.troppi = { nuovo: S.coppia }; S.canale = null; S.saluto = null; S.nSessione = ""; S.fase = "troppi"; S.menu = false; render(); return; }
      conferma(S.coppia).catch(() => {});
    }
    S.canale = null; S.saluto = null; S.nSessione = "";
    S.cambio = { arma: 0, errore: "", occupato: false };
    S.fase = "rifiutato"; S.menu = false;
    render();
  }
  // «Usa questo telefono»: due tocchi, come un ordine (il primo arma, il secondo entro 6 secondi; un doppio
  // tocco per sbaglio non vale), poi un saluto che chiede il posto. La protezione è la chiave del QR, che questo
  // telefono ha: il PC risponde come a ogni saluto, il telefono di prima esce, e la sessione parte da sola.
  async function cambia() {
    const c = S.cambio, ora = Date.now();
    if (!c || c.occupato || !S.chiavi) return;
    if (!c.arma || ora - c.arma > 6000) {
      c.arma = ora; c.errore = ""; render();
      setTimeout(() => { if (S.cambio === c && c.arma && Date.now() - c.arma >= 6000) { c.arma = 0; render(); } }, 6100);
      return;
    }
    if (ora - c.arma < 800) return;   // un doppio tocco per sbaglio è un tocco solo
    c.arma = 0;
    if (!S.ws || S.ws.readyState !== 1) { c.errore = "Non collegato: riprova"; collega(); render(); return; }
    c.occupato = true; c.errore = ""; render();
    const n = P.casuale(16);
    const mio = { n: P.b64u(n), byte: n, cambio: true, t0: Date.now(), ch: S.chiavi };
    S.saluto = mio;
    manda(await P.sigilla(S.chiavi.salutoTel, P.TIPO.SALUTO_TEL, 0, { v: 1, n: mio.n, dev: S.coppia.dev, cambio: true, entra: 1 }));
    setTimeout(() => {
      if (S.cambio !== c || !c.occupato) return;
      if (S.saluto === mio) S.saluto = null;
      c.occupato = false; c.errore = "PC non raggiungibile"; render();
    }, 8000);
  }
  // il PC non lo fa (un PC con l'estensione di prima, che voleva un codice): la strada che vale sempre, un QR nuovo
  function cambioNo() {
    const c = S.cambio;
    if (!c) return;
    c.occupato = false; c.arma = 0;
    c.errore = "Non cambiato: sul PC ⋯ → iPhone → Associa l'iPhone, e inquadra il QR nuovo";
    render();
  }
  // Aperto su un altro telefono, o in un'altra scheda: questo si ferma, e
  // riprende solo se il medico lo chiede.
  function altrove() {
    for (const a of S.attese.values()) { clearTimeout(a.t); a.no(erroreChiusa(a)); }
    S.attese.clear();
    S.canale = null; S.saluto = null; S.nSessione = "";
    clearTimeout(S.tRiprova);
    svuota(); zitto();
    S.fase = "altrove"; S.menu = false;
    render();
  }
  // Il ponte ha chiuso con 4403: questo telefono non è (più) riconosciuto. Ci si ferma, senza tentativi.
  function scollegato() {
    for (const a of S.attese.values()) { clearTimeout(a.t); a.no(erroreChiusa(a)); }
    S.attese.clear();
    S.canale = null; S.saluto = null; S.nSessione = "";
    clearTimeout(S.tRiprova);
    if (S.coppia) { discoTogli(S.coppia.id); S.coppia.qrNuovo = true; salvaPcs(); }   // (il ponte non lo riconosce più: la copia di quel PC via; in Dispositivi «Serve un QR nuovo»)
    svuota(); zitto();
    S.fase = "scollegato"; S.menu = false;
    render();
  }
  function riapri() {
    if (!S.coppia) return;
    S.fase = "collego";
    render();
    if (S.ws && S.ws.readyState === 1 && S.pari) saluta(); else collega();
  }

  // --------------------------------- la coda delle modifiche proprie (3.97.1, richiesta del medico)
  // «Se trascino i pazienti e internet non va, l'app non mi lascia trascinare gli altri e non mostra il cambio finché la
  // connessione non torna.» Le modifiche ai dati di PS Assist sul PC — il posto di un paziente sulla mappa, le voci di
  // «Da fare» (nuova, spuntata, cancellata) — non aspettano il PC: si vedono subito, e vanno in coda. Ognuna è del PC
  // per cui il medico l'ha fatta (`pc`) e va solo a lui; ha il suo numero (`id`: il PC lo ricorda, rimandata non si fa
  // due volte — ponteAzione in ponte-sw.js) e quello che il telefono aveva visto (`base`: il PC la fa solo se è ancora
  // così; se no «Non applicata: <perché>», e qui si torna a quello che ha il PC — 75-ponte.js). Più spostamenti dello
  // stesso paziente sono uno (l'ultimo; tornato dov'era, nessuno); l'ordine resta quello del medico. Su disco come la
  // copia (la cassa, cifrata con la sua chiave non estraibile: «coda:<id del PC>»), mai in localStorage: regge l'app
  // chiusa, uccisa, ricaricata. Parte da sola quando la sessione col SUO PC è aperta e l'app è davanti (o alla
  // prossima apertura): ad app chiusa iOS non fa partire niente. Ordini, stampe, cartella, terapia, accettazione — le
  // scritture nel gestionale — NON passano di qui: restano come sono. Funzioni: test/nodo/telefono-coda.mjs.
  const AZ_MS = 12 * 3600e3;                   // più vecchia di così non si manda più: «Non applicata: …»
  const AZ_MAX = 300;                          // per PC (oltre, la più vecchia ancora in attesa non entra: lo si dice)
  const AZ_SALVATO = 2500;                     // «Salvato», poi se ne va
  const AZ_RIPROVA = [3e3, 10e3, 30e3, 60e3];  // il PC ha detto «non adesso» (il gestionale chiuso, in pausa…), o non ha risposto
  const AZ_FRESCA = 10e3;                      // mandata entro 10 secondi dal tocco: è il medico (tiene aperta la sessione)
  const AZ_TIPI = new Set(["posto", "dfAggiungi", "dfSpunta", "dfTogli"]);
  const azK = (pc) => "coda:" + pc;
  const azId = () => "a" + P.b64u(P.casuale(12));
  const azPid = () => "t" + P.b64u(P.casuale(9));
  const azChiave = (a) => (a.tipo === "posto" ? "p:" + a.ep : "d:" + a.ep + ":" + a.pid);
  const azAperta = (a) => a.stato === "attesa" || a.stato === "invio";
  const azAperteDi = (pc) => S.azioni.filter((a) => a.pc === pc && azAperta(a));
  const azPerse = (n) => (n === 1 ? "1 modifica non salvata andrà persa" : `${n} modifiche non salvate andranno perse`);
  const azNomePc = (pc) => { const p = S.pcs.find((x) => x.id === pc); return p ? nomePc(p) : "un PC"; };
  const azTesto = (s) => new TextEncoder().encode(s);
  // ---- su disco: per PC, cifrata come la copia (discoChiave); senza IndexedDB, solo in memoria
  let azFila = Promise.resolve();
  function azSalva(pc) {
    if (!pc) return azFila;
    const l = S.azioni.filter((a) => a.pc === pc && a.stato !== "salvata").map((a) => ({ ...a, stato: a.stato === "invio" ? "attesa" : a.stato }));
    azFila = azFila.then(async () => {
      if (senzaCassa) return;
      if (!l.length) { await cassaTogli(azK(pc)); return; }
      const k = await discoChiave(), iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: azTesto(azK(pc)) }, k, azTesto(JSON.stringify({ v: 1, pc, l })));
      await cassaScrivi(azK(pc), { iv, ct });
    }).catch(() => {});
    return azFila;
  }
  const azValida = (a) => !!a && typeof a === "object" && typeof a.id === "string" && /^[\w-]{8,40}$/.test(a.id) && (AZ_TIPI.has(a.tipo) || a.tipo === "g")
    && typeof a.ep === "string" && Number.isFinite(a.quando)
    && (a.tipo === "g" ? typeof a.cmd === "string" && !!a.args && typeof a.args === "object" : a.tipo === "posto" ? typeof a.dove === "string" : typeof a.pid === "string");
  // all'apertura: le code di tutti i PC di questo telefono (quella di un PC che non c'è più, via)
  async function azCarica() {
    if (senzaCassa) return;
    let chiavi = [];
    try { chiavi = await cassaFai("readonly", (st) => st.getAllKeys()); } catch { return; }
    const k = await cassaLeggi(DISCO_K).catch(() => null);
    const pcs = new Set(S.pcs.map((p) => p.id));
    for (const id of chiavi || []) {
      if (typeof id !== "string" || !id.startsWith("coda:")) continue;
      const pc = id.slice(5);
      if (!pcs.has(pc)) { await cassaTogli(id); continue; }
      const x = await cassaLeggi(id).catch(() => null);
      let c = null;
      try { c = k && x && x.iv && x.ct ? JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: x.iv, additionalData: azTesto(id) }, k, x.ct))) : null; } catch { c = null; }
      if (!c || c.pc !== pc || !Array.isArray(c.l)) continue;
      for (const a of c.l) if (azValida(a) && !S.azioni.some((b) => b.id === a.id)) S.azioni.push({ ...a, pc, stato: a.stato === "no" ? "no" : a.stato === "dubbio" && a.tipo === "g" ? "dubbio" : "attesa", dopo: 0, ora: 0 });
    }
    azScadute();
  }
  function azTogliPc(pc) {
    S.azioni = S.azioni.filter((a) => a.pc !== pc);
    azFila = azFila.then(() => cassaTogli(azK(pc))).catch(() => {});
    // (3.98.5: e i PDF da stampare che aspettavano con lui)
    azFila = azFila.then(async () => { for (const k of (await cassaFai("readonly", (st) => st.getAllKeys())) || []) if (typeof k === "string" && k.startsWith(`codaf:${pc}:`)) await cassaTogli(k); }).catch(() => {});
  }
  // (3.96.4) lo stesso PC associato di nuovo: un id nuovo, la sua coda con lui
  function azRinomina(da, a) {
    if (!da || !a || da === a || !S.azioni.some((x) => x.pc === da)) return;
    for (const x of S.azioni) if (x.pc === da) x.pc = a;
    azFila = azFila.then(() => cassaTogli(azK(da))).catch(() => {});
    azSalva(a);
  }
  function azScadute(ora = Date.now()) {
    const pcs = new Set();
    for (const a of S.azioni) {
      if (a.stato !== "attesa" || ora - a.quando < AZ_MS) continue;
      a.stato = "no"; a.motivo = "più vecchia di 12 ore: non mandata"; azDisfa(a); pcs.add(a.pc);
      if (a.tipo === "g") { gFileVia(a); delete a.file; }   // (3.99.4: un PDF da stampare non resta nella cassa)
    }
    for (const pc of pcs) azSalva(pc);
  }
  // ---- quello che si vede: i dati del PC (o della copia) con sopra le modifiche in coda del PC in uso
  // La mappa: quella del PC resta in S.mappaPc; S.mappa è lei con i posti in coda (rifatta da capo: un «Annulla» o un
  // rifiuto non lascia niente). Chi assegna S.mappa (il PC, la copia) le dà una mappa nuova: si riconosce da qui.
  // (`ospite`: chi è al Triage, sulla mappa per chiave)
  function azSposta(M, ep, dove) {
    const [, tipo, id, k] = /^(letto|area):(.+?)@(\w+)$/.exec(dove) || [];
    const ospite = !(S.pazienti || []).some((p) => p && p.ep === ep) && /^tr[0-9a-z]{1,10}$/.test(ep);
    for (const m of M.mappe) { m.posti = (m.posti || []).filter((x) => x.ep !== ep); m.ospiti = (m.ospiti || []).filter((x) => x.ep !== ep); }
    const m = tipo && M.mappe.find((x) => x.k === k);
    if (!m) return;
    if (tipo === "letto") { const via = (x) => !(x.tipo === "letto" && String(x.id) === id); m.posti = m.posti.filter(via); m.ospiti = m.ospiti.filter(via); }
    (ospite ? m.ospiti : m.posti).push({ ep, tipo, id });
  }
  function azApplica() {
    const pc = S.coppia && S.coppia.id;
    // (anche quelle appena salvate: un elenco chiesto prima che il PC le facesse, e arrivato dopo, non le disfa — azRileggi)
    const l = pc ? S.azioni.filter((a) => a.pc === pc && (azAperta(a) || a.stato === "salvata")) : [];
    if (S.mappa !== S.mappaVista) S.mappaPc = S.mappa;   // (nuova: dal PC, o dalla copia)
    const posti = l.filter((a) => a.tipo === "posto"), chiave = posti.map((a) => a.ep + ">" + a.dove).join("|");
    if (!S.mappaPc || !posti.length) S.mappa = S.mappaPc;
    else if (S.mappa !== S.mappaVista || S.azMemo !== chiave) {
      const M = JSON.parse(JSON.stringify(S.mappaPc));
      for (const a of posti) azSposta(M, a.ep, a.dove);
      S.mappa = M;
    }
    S.mappaVista = S.mappa; S.azMemo = chiave;
    if (Array.isArray(S.pazienti)) for (const a of l) azRiga(a);
  }
  // una modifica sulla riga del paziente (idempotente: rifatta a ogni disegno sui dati del PC che arrivano)
  function azRiga(a) {
    const p = (S.pazienti || []).find((x) => x && x.ep === a.ep);
    if (!p) return;
    if (a.tipo === "posto") { p.posto = a.postoNome || ""; return; }
    if (!Array.isArray(p.df)) return;   // (un PC di prima, senza la lista: si vedrà dalla sua risposta)
    const i = p.df.findIndex((x) => x && x.id === a.pid);
    if (a.tipo === "dfAggiungi" && i < 0) p.df = [...p.df, { id: a.pid, testo: a.testo, t: null, fatto: null }];
    else if (a.tipo === "dfSpunta" && i >= 0) { const v = a.si ? a.fatto : null; if (p.df[i].fatto !== v) p.df = p.df.map((x, j) => (j === i ? { ...x, fatto: v } : x)); }
    else if (a.tipo === "dfTogli" && i >= 0) p.df = p.df.filter((x, j) => j !== i);
  }
  // …e il contrario, quando una modifica non si fa (annullata, rifiutata): la riga torna com'era
  function azDisfa(a) {
    const p = (S.pazienti || []).find((x) => x && x.ep === a.ep);
    if (!p) return;
    if (a.tipo === "posto") { if (typeof a.basePosto === "string") p.posto = a.basePosto; return; }
    if (!Array.isArray(p.df)) return;
    const i = p.df.findIndex((x) => x && x.id === a.pid);
    if (a.tipo === "dfAggiungi" && i >= 0) p.df = p.df.filter((x, j) => j !== i);
    else if (a.tipo === "dfSpunta" && i >= 0) p.df = p.df.map((x, j) => (j === i ? { ...x, fatto: a.baseFatto ?? null } : x));
    else if (a.tipo === "dfTogli" && i < 0 && a.voce) { const l = [...p.df]; l.splice(Math.min(l.length, Math.max(0, a.i | 0)), 0, a.voce); p.df = l; }
  }
  // ---- in coda: fondere, mettere, togliere
  function azMetti(n) {
    azApplica();
    const stesse = S.azioni.filter((a) => a.pc === n.pc && a.stato === "attesa" && azChiave(a) === azChiave(n));
    const u = stesse[stesse.length - 1];
    let entra = true;
    if (u && n.tipo === "posto") {
      // lo stesso paziente spostato di nuovo prima di partire: una sola, l'ultima — tornato dov'era, nessuna
      entra = false;
      if (n.dove === u.base.dove) azVia(u);
      else Object.assign(u, { dove: n.dove, postoNome: n.postoNome, quando: n.quando, base: { ...u.base, occ: n.base.occ }, errore: "", dopo: 0 });
    } else if (u && n.tipo === "dfSpunta" && u.tipo === "dfSpunta") {
      entra = false;
      if (n.si === (u.baseFatto != null)) azVia(u);
      else Object.assign(u, { si: n.si, fatto: n.fatto, quando: n.quando });
    } else if (n.tipo === "dfTogli" && stesse.some((a) => a.tipo === "dfAggiungi")) {
      // una voce nuova cancellata prima di partire: il PC non la vede mai
      entra = false;
      for (const a of [...stesse].reverse()) azVia(a);
    } else if (u && n.tipo === "dfTogli" && u.tipo === "dfSpunta") {
      Object.assign(n, { baseFatto: u.baseFatto, voce: { ...n.voce, fatto: u.baseFatto ?? null } });
      S.azioni.splice(S.azioni.indexOf(u), 1, n);
      entra = false;
    }
    if (entra) {
      if (azAperteDi(n.pc).length >= AZ_MAX) { avviso("Troppe modifiche in attesa: aspetta che il PC le salvi", "err"); return null; }
      S.azioni.push(n);
    }
    azSalva(n.pc);
    // (la sessione chiusa per i 3 minuti, la copia a schermo: ci si riprova a collegare — senza aspettare niente qui)
    if (!S.canale && (S.fase === "chiusa" || S.fase === "pc") && S.coppia && S.coppia.id === n.pc) riapri();
    render();
    azInvia();
    return n;
  }
  function azVia(a) {
    const i = S.azioni.indexOf(a);
    if (i < 0) return;
    S.azioni.splice(i, 1);
    azDisfa(a);
  }
  // «Annulla» nella lista: solo una che non è ancora partita (una che sta andando la decide il PC)
  function azAnnulla(id) {
    const a = S.azioni.find((x) => x.id === id);
    if (!a || a.stato !== "attesa") return;
    azVia(a);
    azSalva(a.pc);
    if (!S.azioni.length) S.codaFoglio = false;
    render();
  }
  function azChiudi(id) {
    const a = S.azioni.find((x) => x.id === id);
    if (!a || a.stato !== "no") return;
    S.azioni.splice(S.azioni.indexOf(a), 1);
    azSalva(a.pc);
    if (!S.azioni.length) S.codaFoglio = false;
    render();
  }
  // ---- le modifiche del medico
  const azDove = (M, ep) => {
    for (const m of (M && M.mappe) || []) for (const x of [...(m.posti || []), ...(m.ospiti || [])]) if (x.ep === ep) return `${x.tipo}:${x.id}@${m.k}`;
    return "tray";
  };
  const azNomeDove = (M, dove) => {
    const [, tipo, id, k] = /^(letto|area):(.+?)@(\w+)$/.exec(dove) || [];
    const m = ((M && M.mappe) || []).find((x) => x.k === k), o = m && (tipo === "letto" ? m.letti || [] : m.aree || []).find((x) => String(x.id) === id);
    return o && o.nome ? String(o.nome) : "";
  };
  const azChi = (ep) => { const p = paziente(ep) || ((S.triage && S.triage.righe) || []).find((r) => r && r.k === ep); return p ? cognome(p) : "Il paziente"; };
  // il posto sulla mappa (il gesto della mappa): `dove` «letto:id@mappa», «area:id@mappa» o «tray»
  function azPosto(ep, dove) {
    if (!S.coppia || !S.mappa) return null;
    azApplica();
    const M = S.mappa, prima = azDove(M, ep);
    if (prima === dove) return null;
    const [, tipo, id, k] = /^(letto|area):(.+?)@(\w+)$/.exec(dove) || [];
    const m = tipo === "letto" ? M.mappe.find((x) => x.k === k) : null;
    const occ = m ? [...(m.posti || []), ...(m.ospiti || [])].find((x) => x.ep !== ep && x.tipo === "letto" && String(x.id) === id) : null;
    const p = paziente(ep);
    return azMetti({ id: azId(), pc: S.coppia.id, tipo: "posto", ep, dove, quando: Date.now(), stato: "attesa", nome: azChi(ep),
      postoNome: azNomeDove(M, dove), base: { dove: prima, occ: occ ? occ.ep : "" }, ...(p ? { basePosto: String(p.posto || "") } : {}) });
  }
  // «Da fare»: una voce nuova (il numero lo dà il telefono: il PC la salva con quello), spuntata, cancellata
  function azDf(tipo, ep, { pid = "", testo = "", si = true } = {}) {
    if (!S.coppia) return null;
    azApplica();
    const p = paziente(ep), l = p && Array.isArray(p.df) ? p.df : null, i = l ? l.findIndex((x) => x && x.id === pid) : -1, x = i >= 0 ? l[i] : null;
    const n = { id: azId(), pc: S.coppia.id, tipo, ep, pid: pid || azPid(), quando: Date.now(), stato: "attesa", nome: p ? cognome(p) : "Il paziente", base: {} };
    if (tipo === "dfAggiungi") n.testo = String(testo).replace(/\s+/g, " ").trim().slice(0, 500);
    else {
      if (!x) return null;
      n.testo = String(x.testo || "");
      if (tipo === "dfSpunta") Object.assign(n, { si, fatto: si ? Date.now() + S.scarto : null, baseFatto: x.fatto ?? null });
      else Object.assign(n, { voce: { ...x }, i, baseFatto: x.fatto ?? null });
    }
    return azMetti(n);
  }
  // ---- l'invio: una alla volta, in ordine, solo al PC in uso e solo con la sessione aperta
  let azGiro = false, tAz = 0;
  const azArgomenti = (a) => {
    const base = a.tipo === "posto" ? { dove: a.base.dove, occ: a.base.occ || "" } : a.tipo === "dfSpunta" ? { fatto: a.baseFatto != null } : a.tipo === "dfTogli" ? { testo: a.testo } : {};
    // (3.99.4) `daCoda`, non `coda`: un PC 3.98.5–3.99.3 mandava ogni comando con `coda` alla porta delle scritture nel
    // gestionale (ponteCodaGate), che le rifiutava tutte — le modifiche fatte senza rete non arrivavano mai. Il PC la
    // usa solo per la riga del suo registro («dalla coda del telefono»): un PC di prima la ignora, e la fa
    return { aid: a.id, tipo: a.tipo, ep: a.ep, base, ...(Date.now() - a.quando > AZ_FRESCA ? { daCoda: true } : {}),
      ...(a.tipo === "posto" ? { dove: a.dove } : { pid: a.pid }), ...(a.tipo === "dfAggiungi" ? { testo: a.testo } : {}), ...(a.tipo === "dfSpunta" ? { si: a.si } : {}) };
  };
  // (un PC di prima, che non conosce `azione`: il comando di sempre, col numero della modifica — una volta per sessione)
  const azVecchio = (a) => (a.tipo === "posto" ? ["posto", { ep: a.ep, dove: a.dove }] : a.tipo === "dfAggiungi" ? ["dfAggiungi", { ep: a.ep, testo: a.testo }]
    : a.tipo === "dfSpunta" ? ["dfSpunta", { ep: a.ep, pid: a.pid, si: a.si }] : ["dfTogli", { ep: a.ep, pid: a.pid }]);
  function azPoi(ms) { clearTimeout(tAz); tAz = setTimeout(azInvia, Math.max(200, ms)); }
  async function azInvia() {
    const pc = S.coppia && S.coppia.id;
    if (azGiro || !pc || !S.canale || S.fase !== "pronta" || !pronto()) return;
    azGiro = true;
    try {
      for (;;) {
        if (!S.coppia || S.coppia.id !== pc || !S.canale || S.fase !== "pronta" || !pronto()) break;
        const a = S.azioni.find((x) => x.pc === pc && x.stato === "attesa" && x.tipo !== "g");   // (le scritture nel gestionale: gInvia)
        if (!a) break;
        if (a.dopo > Date.now()) { azPoi(a.dopo - Date.now()); break; }
        if (!(Date.now() - a.quando < AZ_MS)) { azNo(a, "più vecchia di 12 ore: non mandata"); continue; }
        a.stato = "invio"; render();
        const vecchio = !!(S.coppia && S.coppia.azVecchio);
        const [cmd, args] = vecchio ? azVecchio(a) : ["azione", azArgomenti(a)];
        let d = null, e = null;
        try { d = await chiedi(cmd, args, TEMPO, Date.now() - a.quando > AZ_FRESCA, { rq: a.id, propria: true }); } catch (x) { e = x || new Error("Non riuscito sul PC"); }
        if (!S.azioni.includes(a)) continue;
        if (!e) { azFatta(a, d, vecchio); continue; }
        if (!vecchio && e.dalPc && /sconosciuto/i.test(e.message)) { if (S.coppia && S.coppia.id === pc) S.coppia.azVecchio = true; a.stato = "attesa"; continue; }
        if (e.rifiutata || e.solaLettura || (vecchio && e.dalPc && !e.incerto && !e.occupato && !/gestionale|pausa|non risponde|ricarica|sessione/i.test(e.message))) {
          // (i perché del PC cominciano piccoli, dopo «Non applicata: »; quelli di un PC di prima no)
          azNo(a, vecchio ? String(e.message || "").replace(/^[A-Z](?=[a-zà-ù])/, (c) => c.toLowerCase()) || "il PC non l'ha fatta" : String(e.message || "il PC non l'ha fatta"));
          continue;
        }
        // non adesso (il PC non risponde, il gestionale chiuso, la sessione caduta): resta, e si riprova
        a.stato = "attesa";
        a.errore = e.dalPc ? String(e.message || "").slice(0, 80) : e.tempo ? "il PC non risponde" : "";
        a.prove = (a.prove || 0) + 1;
        a.dopo = Date.now() + AZ_RIPROVA[Math.min(AZ_RIPROVA.length - 1, a.prove - 1)];
        render();
      }
    } finally { azGiro = false; }
    render();
  }
  function azFatta(a, d, vecchio) {
    a.stato = "salvata"; a.errore = ""; a.fino = Date.now() + AZ_SALVATO; S.azFatta = Date.now();
    const dati = d && typeof d === "object" ? d : {};
    const m = vecchio && a.tipo === "posto" ? dati : dati.mappa, riga = vecchio && a.tipo !== "posto" ? dati : dati.riga;
    if (m && Array.isArray(m.mappe) && m.mappe.length) S.mappa = m;
    if (riga && riga.ep === a.ep) aggiornaRiga(riga);
    if (dati.doppia || (!m && !riga)) azRileggi();
    if (a.tipo === "posto" && !(m && Array.isArray(m.mappe))) azRileggi();
    azSalva(a.pc);
    setTimeout(() => { const i = S.azioni.indexOf(a); if (i >= 0 && a.stato === "salvata") { S.azioni.splice(i, 1); render(); } }, AZ_SALVATO);
    render();
  }
  function azNo(a, motivo) {
    a.stato = "no"; a.motivo = motivo || "il PC non l'ha fatta"; a.errore = "";
    azDisfa(a);
    // quelle dopo, sullo stesso paziente o la stessa voce, partivano da questa: ripartono da com'era prima
    for (const b of S.azioni) {
      if (b === a || b.pc !== a.pc || b.stato !== "attesa" || azChiave(b) !== azChiave(a)) continue;
      if (a.tipo === "posto") Object.assign(b.base, { dove: a.base.dove });
      else if (a.tipo === "dfAggiungi") { b.stato = "no"; b.motivo = a.motivo; azDisfa(b); }
    }
    azSalva(a.pc);
    avviso(`Non applicata: ${a.motivo}`, "err");
    azRileggi();
  }
  let tAzLista = 0;
  function azRileggi() { clearTimeout(tAzLista); tAzLista = setTimeout(() => { if (S.canale && S.fase === "pronta" && pronto()) aggiornaLista(true); }, 600); }
  // (la sessione aperta, la rete tornata, l'app davanti: lo dicono gli altri; qui, ogni 3 secondi, chi aspetta un'ora)
  setInterval(() => { if (document.visibilityState === "visible" && S.azioni.some((a) => a.stato === "attesa" && a.tipo !== "g")) azInvia(); }, 3e3);
  // ---- quello che si vede della coda
  // com'è una modifica, con le parole dell'app
  function azStato(a) {
    if (a.stato === "no") return `Non applicata: ${a.motivo}`;
    if (a.stato === "salvata") return "Salvato";
    if (a.stato === "invio") return "Salvo…";
    if (!S.coppia || a.pc !== S.coppia.id) return `In attesa di «${azNomePc(a.pc)}»`;
    if (!inLinea()) return "In attesa di connessione";
    if (S.fase === "pronta" && pronto()) return a.errore ? `In attesa: ${a.errore}` : "Salvo…";
    if (S.pari === false || S.fase === "pc") return "Il PC non risponde";
    return "In attesa di connessione";
  }
  const azCosa = (a) => (a.tipo === "posto" ? `${a.nome} → ${a.postoNome || (/^tr/.test(a.ep) ? "Sala attesa" : "senza posto")}`
    : a.tipo === "dfAggiungi" ? `Da fare · ${a.nome}: «${a.testo}»`
    : a.tipo === "dfSpunta" ? `${a.si ? "Fatto" : "Di nuovo da fare"} · ${a.nome}: «${a.testo}»` : `Cancellato · ${a.nome}: «${a.testo}»`);
  // il segno sulla cosa cambiata: «attesa» (non ancora salvata sul PC) o «salvato» (per un attimo)
  function azSegno(ep, pid = "") {
    const pc = S.coppia && S.coppia.id;
    let s = "";
    for (const a of S.azioni) {
      if (a.pc !== pc || a.ep !== ep || (pid ? a.pid !== pid : a.tipo !== "posto")) continue;
      if (azAperta(a)) return "attesa";
      if (a.stato === "salvata") s = "salvato";
    }
    return s;
  }
  const azSegnoHtml = (s) => (s === "attesa" ? `<i class="azs attesa" role="img" aria-label="non ancora salvato sul PC"></i>` : s === "salvato" ? `<i class="azs salvato" role="img" aria-label="salvato sul PC"></i>` : "");
  // la riga in testata, quando c'è qualcosa in coda: «3 in attesa di connessione», «Salvo…», «Salvato», «1 non applicata»
  function azChip() {
    const pc = S.coppia && S.coppia.id;
    const mie = S.azioni.filter((a) => a.pc === pc && azAperta(a) && a.tipo !== "g"), no = S.azioni.filter((a) => a.stato === "no" && a.tipo !== "g").length;
    const altre = new Map();
    for (const a of S.azioni) if (a.pc !== pc && azAperta(a)) altre.set(a.pc, (altre.get(a.pc) || 0) + 1);
    const salvate = S.azioni.some((a) => a.pc === pc && a.stato === "salvata" && a.tipo !== "g");
    const parti = [];
    let tono = "";
    // (3.98.5) prima le scritture nel gestionale: «1 non inviata», «1 da controllare», «2 da inviare al gestionale»
    const g = gChipParti(pc);
    parti.push(...g.parti); tono = g.tono;
    if (no) { parti.push(no === 1 ? "1 non applicata" : `${no} non applicate`); tono = "err"; }
    if (mie.length) {
      const st = azStato(mie[0]), n = mie.length;
      parti.push(mie.some((a) => a.stato === "invio") || st === "Salvo…" ? (n > 1 ? `Salvo… · ${n}` : "Salvo…")
        : st === "In attesa di connessione" ? `${n} in attesa di connessione` : st === "Il PC non risponde" ? `${n} in attesa · il PC non risponde`
        : `${n} in attesa · ${st.replace(/^In attesa: /, "")}`);
      tono = tono || (mie.some((a) => a.stato === "invio") || st === "Salvo…" ? "run" : "warn");
    }
    for (const [x, n] of altre) parti.push(`${n} in attesa di «${azNomePc(x)}»`);
    if (altre.size) tono = tono || "warn";
    if (!parti.length && salvate) { parti.push("Salvato"); tono = "ok"; }
    if (!parti.length && g.fatta) { parti.push("Inviata al gestionale"); tono = "ok"; }
    if (!parti.length) return "";
    return `<button type="button" class="azchip ${tono}" data-a="coda" title="${esc(parti.join(" · "))}" aria-label="Modifiche dal telefono: ${esc(parti.join(", "))}. Tocca per vederle"><span class="azp"><i aria-hidden="true"></i><span>${esc(parti.join(" · "))}</span></span></button>`;
  }
  // la lista: che cosa, quando, per quale PC, com'è — «Annulla» su ognuna che non è ancora partita
  function foglioCoda() {
    if (!S.codaFoglio) return "";
    const l = S.azioni.filter((a) => a.tipo !== "g").sort((a, b) => (a.stato === "no" ? 0 : 1) - (b.stato === "no" ? 0 : 1));
    const lg = S.azioni.filter((a) => a.tipo === "g");   // (3.98.5: le scritture nel gestionale, a parte e nel loro ordine)
    const riga = (a) => `<div class="azr ${esc(a.stato)}"><div class="azt"><b>${esc(azCosa(a))}</b><small>${esc(alle(a.quando))} · «${esc(azNomePc(a.pc))}»</small><span class="azst">${esc(azStato(a))}</span></div>${
      a.stato === "attesa" ? `<button type="button" class="azbtn" data-a="azannulla" data-id="${esc(a.id)}">Annulla</button>`
      : a.stato === "no" ? `<button type="button" class="azbtn" data-a="azok" data-id="${esc(a.id)}">OK</button>` : ""}</div>`;
    return `<div class="foglio" role="dialog" aria-modal="true" aria-label="Modifiche dal telefono"><button type="button" class="velo" data-a="codachiudi" aria-label="Chiudi"></button>
      <div class="pannello" data-k="coda"><div class="capo"><b>Modifiche dal telefono</b><button type="button" class="chiudi" data-a="codachiudi">Chiudi</button></div>
      ${lg.length ? `<div class="lbl">Da inviare al gestionale</div><div class="carta azl">${lg.map(gRiga).join("")}</div>
      <p class="piede gpiede">Partono da sole solo se il PC torna entro 10 minuti dalla conferma, con l'app aperta; dopo, solo col tuo «Invia ora». Mai due volte. Ad app chiusa non parte niente.</p>` : ""}
      ${l.length || !lg.length ? `${lg.length ? `<div class="lbl">Modifiche dal telefono</div>` : ""}<div class="carta azl">${l.length ? l.map(riga).join("") : `<div class="vuoto">Niente in attesa: tutto salvato sul PC.</div>`}</div>` : ""}
      ${l.length || !lg.length ? `<p class="piede">Partono da sole appena il PC risponde, con l'app aperta. Ad app chiusa non parte niente: si riprende alla prossima apertura.</p>` : ""}</div></div>`;
  }
  // ---- (3.98.5) le scritture nel gestionale e le stampe, confermate col PC irraggiungibile (decisione del medico)
  // Un ordine, una terapia, la cartella, un'accettazione, una stampa confermati quando il PC non risponde non si
  // perdono e non fermano niente: vanno nella stessa coda, cifrata, del loro PC (tipo «g»), col numero (`id` = rq)
  // di quel tocco — lo stesso fino alla fine, e il PC non la fa mai due volte (ponte.scritte, i registri della
  // terapia e dell'accettazione: ponte-sw.js). Partono DA SOLE solo se la sessione con quel PC torna entro 10 minuti
  // dalla conferma, con l'app davanti; dopo restano ferme, «da inviare al gestionale», con «Invia ora» ed «Elimina».
  // Il PC misura i 10 minuti col suo orologio (ponteCodaGate). Mai fuse, mai scavalcate: per paziente, nell'ordine
  // della conferma; una finita in dubbio ferma la fila di quel paziente finché il medico non decide. Il PC la
  // controlla prima di scrivere (il paziente c'è ancora, la terapia vista, il testo di prima…): se il mondo è
  // cambiato, «Non inviata: <perché>». Quando il PC risponde, tutto va come prima (gOffline: solo senza PC).
  const G_AUTO = 10 * 60e3;
  const G_RIPROVA = [3e3, 10e3, 30e3, 60e3];
  const G_FATTA = 4000;   // «Inviata», poi se ne va
  const G_NOMI = { ordina: "Ordine", terapia: "Terapia", cartella: "Cartella", accetta: "Accetta in ambulatorio", ristampa: "Ristampa", anagrafica: "Etichetta anagrafica",
    etichetta: "Etichetta", stampa: "Stampa PDF", stampaReferto: "Stampa referto", ordineQui: "Stampa sul PC" };
  const G_STAMPE = new Set(["ristampa", "anagrafica", "etichetta", "stampa", "stampaReferto", "ordineQui"]);
  const gOffline = () => !S.coppia || !S.canale || S.fase !== "pronta" || !pronto();
  const gDi = (pc) => S.azioni.filter((a) => a.tipo === "g" && (!pc || a.pc === pc));
  const gLinea = (a) => (a.ep ? "p:" + a.ep : "s:");   // la fila: il paziente (le stampe senza paziente, una fila sola)
  const gAuto = (a, ora = Date.now()) => ora - a.quando < G_AUTO;
  // (3.99.4) un PC che non misura da sé i 10 minuti (PS Assist prima della 3.98.5, o una versione che il telefono non sa):
  // per lui la coda parte solo a mano — da sé, una conferma di ore prima arriverebbe come se fosse di adesso
  const gVerN = (v) => String(v || "").split(".").map((x) => Number(x) || 0);
  const gVecchio = (pc) => {
    const p = (S.coppia && S.coppia.id === pc ? S.coppia : null) || S.pcs.find((x) => x.id === pc), v = p && typeof p.ver === "string" && /^\d{1,4}(\.\d{1,6}){0,3}$/.test(p.ver) ? gVerN(p.ver) : null;
    if (!v) return true;
    for (const [i, m] of [3, 98, 5].entries()) if ((v[i] || 0) !== m) return (v[i] || 0) < m;
    return false;
  };
  const gFerma = (a) => a.stato === "attesa" && (a.ferma || !gAuto(a) || gVecchio(a.pc));
  // (3.99.4) il «ciao» di questa sessione ha detto al PC il nostro orologio (anche quella di una chiave rinnovata): solo
  // allora la coda parte da sé — senza, il PC non saprebbe contare i 10 minuti dalla conferma
  function oraMisurata(n) { if (n && n === S.nSessione) { S.oraDi = n; setTimeout(gInvia, 0); } }
  const gOraOk = () => !!S.nSessione && S.oraDi === S.nSessione;
  // davanti nella sua fila: niente prima di lei, nella stessa fila, ancora da fare o in dubbio
  const gTesta = (a) => { for (const b of S.azioni) { if (b === a) return true; if (b.tipo === "g" && b.pc === a.pc && gLinea(b) === gLinea(a) && ["attesa", "invio", "dubbio"].includes(b.stato)) return false; } return false; };
  const gDove = (a) => (a.dove ? ` · ${a.dove}` : "");
  // ---- i file (un PDF da stampare): a parte nella cassa, cifrati come la coda («codaf:<PC>:<id>»)
  const gFileK = (pc, id) => `codaf:${pc}:${id}`;
  async function gFileScrivi(pc, id, u) {
    if (senzaCassa) throw new Error("senza cassa");
    const k = await discoChiave(), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: azTesto(gFileK(pc, id)) }, k, u);
    await cassaScrivi(gFileK(pc, id), { iv, ct });
  }
  async function gFileLeggi(pc, id) {
    const x = await cassaLeggi(gFileK(pc, id)).catch(() => null), k = await cassaLeggi(DISCO_K).catch(() => null);
    try { return x && k ? new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: x.iv, additionalData: azTesto(gFileK(pc, id)) }, k, x.ct)) : null; } catch { return null; }
  }
  const gFileVia = (a) => { if (a && a.file) cassaTogli(gFileK(a.pc, a.id)); };
  // in coda: `o` = { kind, cmd, args, tempo, ep, nome, cosa, dove?, id? (il numero del tocco, se c'era già), file? }
  function gMetti(o) {
    if (!S.coppia) return null;
    if (S.azioni.filter((a) => a.pc === S.coppia.id && (azAperta(a) || a.stato === "dubbio")).length >= AZ_MAX) { avviso("Troppe cose in attesa per questo PC: aspetta che le mandi", "err"); return null; }
    const a = { id: o.id || nuovoRq(), pc: S.coppia.id, tipo: "g", kind: o.kind, cmd: o.cmd, args: o.args || {}, tempo: o.tempo || TEMPO, ep: o.ep || "", nome: o.nome || "",
      cosa: String(o.cosa || G_NOMI[o.kind] || "").slice(0, 200), dove: o.dove || "", quando: Date.now(), stato: "attesa", dopo: 0, prove: 0, ...(o.file ? { file: true, size: o.size || 0 } : {}) };
    S.azioni.push(a);
    azSalva(a.pc);
    if (!S.canale && (S.fase === "chiusa" || S.fase === "pc") && S.coppia) riapri();
    render();
    gInvia();
    return a;
  }
  // ---- l'invio: una alla volta, solo al PC in uso, con la sessione aperta e l'app davanti
  let gGiro = false, tG = 0;
  const gPoi = (ms) => { clearTimeout(tG); tG = setTimeout(gInvia, Math.max(300, ms)); };
  // quella che può partire da sola adesso (o quella che il medico ha toccato: `a.ora`)
  function gProssima(pc, ora = Date.now()) {
    let attesa = 0;
    for (const a of S.azioni) {
      if (a.tipo !== "g" || a.pc !== pc || a.stato !== "attesa" || !gTesta(a)) continue;
      if (!a.ora && (gFerma(a) || !gOraOk())) continue;
      if (a.dopo > ora) { attesa = attesa ? Math.min(attesa, a.dopo - ora) : a.dopo - ora; continue; }
      return a;
    }
    if (attesa) gPoi(attesa);
    return null;
  }
  async function gInvia() {
    const pc = S.coppia && S.coppia.id;
    if (gGiro || !pc || gOffline() || document.visibilityState !== "visible") return;
    gGiro = true;
    try {
      for (;;) {
        if (!S.coppia || S.coppia.id !== pc || gOffline()) break;
        const a = gProssima(pc);
        if (!a) break;
        await gUna(a);
      }
    } finally { gGiro = false; }
    render();
  }
  // il comando, com'era al tocco, con la sua porta: l'ora della conferma e dell'invio (orologio del telefono) e il tocco
  async function gManda(a, coda) {
    if (a.kind === "terapia" && a.args && a.args.voce && a.args.voce.campi && !terPcSa(a.pc)) throw Object.assign(new Error(TER_PC_VECCHIO), { perso: true });
    if (a.kind === "stampa") {
      const u = await gFileLeggi(a.pc, a.id);
      if (!u) throw Object.assign(new Error("il PDF non è più sul telefono: sceglilo di nuovo"), { perso: true });
      const n = Math.max(1, Math.ceil(u.length / PEZZO));
      let d = null;
      for (let i = 0; i < n && !(d && d.fine); i++) {
        const b = b64(u.subarray(i * PEZZO, (i + 1) * PEZZO));
        d = await chiedi("stampa", { ...a.args, i, n, size: u.length, b, coda }, (i === n - 1 ? ATTESA_STAMPA : 40e3) + perRete(b.length), false, { rq: `${a.id}-${i}` });
      }
      return d;
    }
    // (un referto si stampa solo se il PC l'ha offerto in questa sessione: gli esiti, prima — una lettura)
    if (a.kind === "stampaReferto") await chiedi("esiti", { ep: a.ep, copia: true }, 40e3, true).catch(() => {});
    return chiedi(a.cmd, { ...a.args, coda }, a.tempo, false, { rq: a.id });
  }
  // (3.99.4) Da sola si riprova SOLO quando niente è arrivato al gestionale per un intoppo di strada: il PC non si è
  // raggiunto, la sessione si è chiusa prima che partisse, il PC era occupato con un altro lavoro, o il gestionale sul PC
  // non c'era (chiuso, alla pagina d'accesso, da ricaricare) — resta, dentro i suoi minuti
  const gNonAdesso = (e) => !!e && !e.incerto && !e.tempo && !e.inviata && (e.offline || e.nonInviata || e.chiusa
    || (e.dalPc && (e.occupato || e.impegnato || e.sessione || e.senzaGestionale || e.nonAdesso)));
  // …quando invece il PC ha guardato e non l'ha fatta ADESSO (un'altra area, un altro utente nel gestionale, la porta dei
  // minuti), mai da sé: «Ferma: <perché>», finché il medico non tocca (fino alla 3.99.3 una terapia sull'area sbagliata si
  // rimandava ogni pochi secondi, una scheda dietro a ogni giro, e partiva da sola appena l'area cambiava)
  const gFermaDa = (e) => !!e && !!e.dalPc && !e.incerto && (e.codaFerma || e.riprova || e.pausa || !!e.area);
  const gSenzaNon = (t) => String(t || "").replace(/^Non (confermata|salvato|accettato|inviata)[.:]\s*/i, "");
  async function gUna(a) {
    const aMano = !!a.ora;
    a.ora = 0; a.stato = "invio"; a.errore = ""; render();
    let d = null, e = null;
    try { d = await gManda(a, { nato: a.quando, ora: Date.now(), ...(aMano ? { manuale: true } : {}) }); } catch (x) { e = x || new Error("Non riuscito sul PC"); }
    if (!S.azioni.includes(a)) return;
    if (!e) return gFatta(a, d);
    if (e.perso) return gNo(a, e.message);
    if (gFermaDa(e)) {
      a.stato = "attesa"; a.ferma = true; a.dopo = 0;
      a.errore = e.codaFerma ? "" : gSenzaNon(e.message).slice(0, 160);
      if (e.area && a.ep) { a.area = { k: e.area.k, a: e.area.a || "" }; if (a.kind === "terapia") terAreaMetti(a.ep, e); } else delete a.area;
      azSalva(a.pc); render();
      return;
    }
    if (gNonAdesso(e)) {
      a.stato = "attesa";
      a.errore = e.dalPc ? String(e.message || "").slice(0, 140) : "";
      delete a.area;
      a.prove = (a.prove || 0) + 1;
      a.dopo = Date.now() + G_RIPROVA[Math.min(G_RIPROVA.length - 1, a.prove - 1)];
      azSalva(a.pc); render();
      return;
    }
    if (e.tempo || e.incerto || e.inviata) {
      // non si sa se è partita: la sua fila si ferma qui, finché il medico non decide
      a.stato = "dubbio";
      a.motivo = e.incerto && e.message ? e.message : nonSo(`«${a.cosa}»`, true, G_STAMPE.has(a.kind));
      azSalva(a.pc); render();
      if (a.kind === "ordina") aggiornaOrdini();
      return;
    }
    gNo(a, e.message || "il PC non l'ha fatta");
  }
  function gNo(a, motivo) {
    a.stato = "no"; a.motivo = String(motivo || "").replace(/^Non (confermata|salvato|accettato|inviata)[.:]\s*/i, "") || "il PC non l'ha fatta";
    gFileVia(a); delete a.file;
    azSalva(a.pc);
    avviso(`Non inviata: ${a.motivo}`, "err");
    render();
  }
  function gFatta(a, d) {
    a.stato = "salvata"; a.errore = ""; a.fino = Date.now() + G_FATTA;
    gFileVia(a); delete a.file;
    azSalva(a.pc);
    try { gDopo(a, d && typeof d === "object" ? d : {}); } catch { /* la scheda si rilegge da sé */ }
    setTimeout(() => { const i = S.azioni.indexOf(a); if (i >= 0 && a.stato === "salvata") { S.azioni.splice(i, 1); render(); } }, G_FATTA);
    render();
  }
  // quello che fa la risposta del PC, come se fosse partita subito
  function gDopo(a, d) {
    if (a.kind === "ordina" || a.kind === "ristampa" || a.kind === "anagrafica") {
      for (const o of d.ordini || []) if (!S.ordini.has(o.id)) ordineVisto(o.titolo ? o : { ...o, stato: "avvio", tono: "run", titolo: "Parte", testo: "Il PC ha preso la richiesta…", fine: false, ts: Date.now() });
      aggiornaOrdini();
    } else if (a.kind === "terapia") { terapieDalPc(a.ep, d); if (!Array.isArray(d.righe)) caricaTerapie(a.ep, true); S.terArea.delete(a.ep); }
    else if (a.kind === "cartella") {
      cartellaDalPc(a.ep, d);
      const b = S.cbozze.get(a.ep);
      for (const [n, x] of Object.entries((a.args && a.args.campi) || {})) if (b && b.get(n) && b.get(n).testo === x.dopo) b.delete(n);
      S.cstato.delete(a.ep);
    } else if (a.kind === "accetta") aggiornaLista(true);
    avviso(`Inviata: ${a.cosa}${d.gia ? " (era già fatta)" : ""}`, "ok");
  }
  // ---- i tocchi del medico
  // «Invia ora»: una ferma (in attesa), col tocco del medico — lo STESSO numero (il PC non la fa due volte). Mai su una in
  // dubbio: lì c'è «Chiedi al PC», che domanda e basta (gChiedi), e «Invia ora» torna solo se il PC dice «non fatta»
  function gOra(id) {
    const a = S.azioni.find((x) => x.id === id && x.tipo === "g");
    if (!a || a.stato !== "attesa" || !gTesta(a) || gOffline() || S.coppia.id !== a.pc) return;
    a.ora = Date.now(); a.dopo = 0; a.motivo = "";
    render();
    gInvia();
  }
  // (3.99.4) «Chiedi al PC» su una «Da controllare»: una DOMANDA (`esitoScrittura`) — il PC guarda nei suoi registri che
  // durano (ponte.scritte, i registri della terapia e dell'accettazione, gli ordini nati), senza porta dei 10 minuti, senza
  // toccare il gestionale. Fino alla 3.99.3 rimandava la scrittura stessa (con `manuale`): una terapia o un ordine poteva
  // partire ore dopo da un bottone che diceva «chiedi». Le risposte:
  //   fatta → «Inviata (era già fatta)»; finita senza farla → «Non inviata: <perché del PC>» (rimandata, la stessa);
  //   mai arrivata → solo allora «Invia ora» (ferma, col tocco); il PC non lo ricorda più (i registri tengono 60 voci /
  //   14 ore) → «Il PC non lo sa più: controlla nel gestionale», MAI «non inviata»; il PC non lo sa → resta da controllare.
  const G_ESITO = {
    dubbio: "Il PC non sa se è andata (si era fermato a metà): controlla nel gestionale",
    corso: "Il PC ci sta ancora lavorando: chiedi di nuovo fra poco",
    ignoto: "Il PC non lo sa più: controlla nel gestionale",
  };
  async function gChiedi(id) {
    const a = S.azioni.find((x) => x.id === id && x.tipo === "g");
    if (!a || a.stato !== "dubbio" || a.chiede || gOffline() || S.coppia.id !== a.pc) return;
    a.chiede = true; render();
    const domanda = { di: a.cmd, numero: a.id, nato: a.quando, ...(a.kind === "stampa" && a.args && a.args.rid ? { rid: a.args.rid } : {}),
      ...(a.kind === "ordina" && a.args && a.args.oid ? { oid: a.args.oid } : {}) };
    let d = null, e = null;
    try { d = await chiedi("esitoScrittura", domanda, TEMPO, false); } catch (x) { e = x || new Error("Il PC non risponde"); }
    delete a.chiede;
    if (!S.azioni.includes(a) || a.stato !== "dubbio") return render();
    if (e) {
      if (e.dalPc && /sconosciuto/i.test(String(e.message))) { a.motivo = "Questo PC non sa rispondere (PS Assist di prima): controlla nel gestionale"; azSalva(a.pc); }
      else avviso(`Non ho potuto chiedere al PC: ${e.message || "non risponde"}`, "err");
      return render();
    }
    const x = d && typeof d === "object" ? d : {};
    if (x.esito === "fatto") return gFatta(a, { gia: true });
    if (x.esito === "no") return gNo(a, x.errore || "il PC non l'ha fatta");
    if (x.esito === "mai") {
      a.stato = "attesa"; a.ferma = true; a.dopo = 0; a.motivo = "";
      a.errore = `il PC dice che non è stata fatta${x.errore ? ` (${gSenzaNon(x.errore)})` : ""}`.slice(0, 160);
      azSalva(a.pc); render();
      return;
    }
    a.motivo = G_ESITO[x.esito] || G_ESITO.ignoto;
    azSalva(a.pc); render();
  }
  function gElimina(id) {
    const a = S.azioni.find((x) => x.id === id && x.tipo === "g");
    if (!a || a.stato === "invio") return;
    S.azioni.splice(S.azioni.indexOf(a), 1);
    gFileVia(a);
    if (a.kind === "accetta") for (const [k, x] of S.acc) if (x && x.rq === a.id) S.acc.delete(k);
    if (a.kind === "cartella") S.cstato.delete(a.ep);
    azSalva(a.pc);
    if (!S.azioni.length) S.codaFoglio = false;
    render();
    gInvia();
  }
  // ---- quello che si vede
  function gStato(a, ora = Date.now()) {
    if (a.stato === "no") return `Non inviata: ${a.motivo}`;
    if (a.stato === "salvata") return "Inviata";
    if (a.stato === "invio") return G_STAMPE.has(a.kind) ? "Mando a stampare…" : "Invio al gestionale…";
    if (a.stato === "dubbio") return a.motivo || "Da controllare sul PC prima di rifarla";
    if (!S.coppia || a.pc !== S.coppia.id) return `In attesa di «${azNomePc(a.pc)}»`;
    if (gFerma(a)) return a.ferma && a.errore ? `Ferma: ${a.errore}` : !a.ferma && gAuto(a, ora) && gVecchio(a.pc) ? "Ferma: sul PC c'è PS Assist di prima — parte solo col tuo «Invia ora»" : "Ferma: tocca per inviare";
    const min = Math.max(1, Math.ceil((a.quando + G_AUTO - ora) / 60e3));
    if (!gTesta(a)) return `In fila dopo quella di prima · parte da sola entro ${min} min, se il PC torna`;
    return `Parte da sola entro ${min} min, se il PC torna${a.errore ? ` · ${a.errore}` : ""}`;
  }
  const gTitolo = (a) => (a.stato === "no" ? "Non inviata" : a.stato === "salvata" ? "Inviata" : a.stato === "dubbio" ? "Da controllare" : a.stato === "invio" ? "Invio…"
    : gFerma(a) ? "Da inviare al gestionale" : "In attesa di invio");
  const gTono = (a) => (a.stato === "no" ? "err" : a.stato === "salvata" ? "ok" : a.stato === "dubbio" ? "warn" : a.stato === "invio" ? "run" : "attesa");
  // i bottoni: «Invia ora» (con la stampante, per una stampa), «Elimina», «OK», «Chiedi al PC», «Passa il PC all'area …»
  function gBottoni(a) {
    const id = esc(a.id), b = [];
    const puo = !gOffline() && S.coppia && S.coppia.id === a.pc && gTesta(a);
    if (a.stato === "attesa" && gFerma(a)) b.push(`<button type="button" class="azbtn pri" data-a="gora" data-id="${id}"${puo ? "" : " disabled"}>${G_STAMPE.has(a.kind) ? `Stampa ora${gDove(a)}` : "Invia ora"}</button>`);
    if (a.stato === "dubbio") b.push(`<button type="button" class="azbtn pri" data-a="gchiedi" data-id="${id}"${puo && !a.chiede ? "" : " disabled"}>${a.chiede ? "Chiedo al PC…" : "Chiedi al PC"}</button>`);
    if (a.stato === "attesa" && a.area && a.ep) b.push(`<button type="button" class="azbtn" data-a="tarea" data-ep="${esc(a.ep)}">Passa il PC all'area ${esc(a.area.a || "giusta")}</button>`);
    if (a.stato === "attesa" || a.stato === "dubbio") b.push(`<button type="button" class="azbtn" data-a="gvia" data-id="${id}">Elimina</button>`);
    if (a.stato === "no") b.push(`<button type="button" class="azbtn" data-a="azok" data-id="${id}">OK</button>`);
    return b.join("");
  }
  // la carta sul paziente: «In attesa di invio · Ordine: 3 esami — dolore toracico», confermata alle…, il conto alla rovescia
  const gCarta = (a) => `<div class="ord gq ${gTono(a)}" role="status"><span class="seg-o">${a.stato === "salvata" ? "✓" : a.stato === "no" || a.stato === "dubbio" ? "!" : ""}</span><span class="c"><b>${esc(gTitolo(a))} · ${esc(a.cosa)}</b><span>${
    esc(`confermata ${alle(a.quando)}${gDove(a)}`)}</span><small>${esc(gStato(a))}</small></span><span class="gbtn">${gBottoni(a)}</span></div>`;
  const gCarteDi = (ep) => (ep ? gDi(S.coppia && S.coppia.id).filter((a) => a.ep === ep).map(gCarta).join("") : "");
  // la riga della lista
  const gRiga = (a) => `<div class="azr g ${esc(a.stato)}${gFerma(a) ? " ferma" : ""}"><div class="azt"><b>${esc(a.cosa)}</b><small>${esc([a.nome, `confermata ${alle(a.quando)}`, `«${azNomePc(a.pc)}»`].filter(Boolean).join(" · "))}${esc(gDove(a))}</small><span class="azst">${esc(gStato(a))}</span></div><span class="gbtn">${gBottoni(a)}</span></div>`;
  // le parti della testata: «2 da inviare al gestionale», «1 da controllare», «1 non inviata»
  function gChipParti(pc) {
    const l = gDi(pc), parti = [];
    const attesa = l.filter((a) => a.stato === "attesa" || a.stato === "invio").length, dubbio = l.filter((a) => a.stato === "dubbio").length, no = l.filter((a) => a.stato === "no").length;
    if (no) parti.push(no === 1 ? "1 non inviata" : `${no} non inviate`);
    if (dubbio) parti.push(`${dubbio} da controllare`);
    if (attesa) parti.push(l.some((a) => a.stato === "invio") ? "Invio al gestionale…" : `${attesa} da inviare al gestionale`);
    return { parti, tono: no ? "err" : dubbio || attesa ? "warn" : "", fatta: l.some((a) => a.stato === "salvata") };
  }
  // il conto alla rovescia si muove da sé (una volta ogni 15 secondi, se c'è qualcosa da contare)
  // (3.99.0: anche col medico in un campo — il ridisegno tiene il campo, o aspetta: render({ fuori }))
  setInterval(() => { if (document.visibilityState === "visible" && S.azioni.some((a) => a.tipo === "g" && a.stato === "attesa")) { render({ fuori: true }); gInvia(); } }, 15e3);
  // ---- fine coda
  // ---- (3.99.4) la versione nuova dell'app: la barra, solo quando ricaricare non perde niente
  function nuovaVersione() { if (S.nuovaVersione) return; S.nuovaVersione = true; render({ fuori: true }); }
  function puoRicaricare() {
    if (scritturaInVolo() || gGiro || azGiro || S.rinnovando) return false;
    for (const a of S.attese.values()) if (a.msg && !a.msg.auto) return false;   // (un invio, o una domanda del medico, in corso)
    if (S.azioni.some((a) => a.stato === "invio")) return false;
    // (il testo scritto e non mandato: la cartella, il «+ nota», la Terapia — le sue scatole toccate, anche una tendina o
    // una spunta, o «Conferma» in corso —, l'etichetta, gli esami scelti)
    if (S.promTesto || (S.sel && S.sel.size) || (S.tf && ((S.tf.toccati && S.tf.toccati.size) || S.tf.stato)) || (S.eti && S.eti.testo)) return false;
    for (const b of (S.cbozze && S.cbozze.values()) || []) if (b && b.size) return false;
    for (const el of document.querySelectorAll("#app textarea, #app input:not([type]), #app input[type=text], #app input[type=search], #app input[type=number]")) if (String(el.value || "").trim()) return false;
    return true;
  }
  const barraNuova = () => (S.nuovaVersione && puoRicaricare() ? `<button type="button" class="nuovav" data-a="nuovav" role="status">Nuova versione pronta — tocca per aggiornare</button>` : "");

  // ------------------------------------------------------------- i comandi
  function errore(e) {
    if (e.offline) return;   // senza rete lo dice già la testata; si rilegge al ritorno
    avviso(e.message, "err");
    if (e.dimesso) aggiornaLista(true);   // dimesso sul PC: dall'elenco se ne va
  }
  // Chi aspetta al Triage: un PC più vecchio non conosce il comando — allora la
  // scheda manca, senza errori; un intoppo di rete lascia quello di prima. Aprendo
  // l'app (o tornandoci, o con «aggiorna», o aprendo la scheda con l'elenco vecchio)
  // il PC rilegge la lista smart dietro (`rileggi`): se è partita, l'elenco si
  // richiede fra 8 secondi e, se la lista nuova non c'è ancora, una volta dopo altri 17.
  let tRilettura = 0;
  function triageRichiedi(tsPrima, giro = 0) {
    if (tRilettura) return;
    tRilettura = setTimeout(async () => {
      tRilettura = 0;
      if (document.visibilityState !== "visible" || S.fase !== "pronta") return;
      await aggiornaLista(true);
      if (!giro && !(S.triage && S.triage.ts > tsPrima)) triageRichiedi(tsPrima, 1);
    }, giro ? 17e3 : 8e3);
  }
  const chiediTriage = (auto = true, rileggi = false) => chiedi("triage", rileggi ? { rileggi: true } : {}, TEMPO, auto).then((t) => {
    if (t && t.rilegge) triageRichiedi(t.ts || 0);
    return t;
  }, (e) => (/sconosciuto/i.test(String(e && e.message)) ? null : S.triage));
  // La mappa: un PC più vecchio non conosce il comando — allora niente scelta «Lista · Mappa», senza errori.
  // Se la richiesta fallisce (rete), resta quella di prima.
  const chiediMappa = (auto = true) => chiedi("mappa", {}, TEMPO, auto).then((m) => { if (m && Array.isArray(m.mappe) && m.mappe.length) S.mappa = m; }, () => {});
  // La Terapia: un PC più vecchio non conosce il comando — allora niente scheda «Terapia», senza errori.
  // (senza paziente il PC non legge niente: dice solo che c'è)
  const chiediTerapia = () => (S.terapiaSi !== null ? Promise.resolve() : chiedi("terapie", {}, TEMPO, true).then((d) => { S.terapiaSi = true; S.terapiaLibero = !!(d && d.libero === true); },
    (e) => { if (/sconosciuto/i.test(String(e && e.message))) S.terapiaSi = false; }));
  async function carica() {
    S.occupato.add("lista"); render();
    const t0 = Date.now();
    try {
      const [pazienti, catalogo, ordini, triage] = await Promise.all([chiedi("pazienti", {}, TEMPO, true), chiedi("richieste", {}, TEMPO, true), chiedi("ordini", {}, TEMPO, true), chiediTriage(true, true), chiediMappa(), chiediTerapia()]);
      S.pazienti = pazienti; S.triage = triage; S.catalogo = catalogo; S.aggiornato = Date.now(); S.erroreLista = ""; copiaSostituita(S); potaCopie();
      for (const o of ordini || []) if (!S.ordini.has(o.id) || !S.ordini.get(o.id).fine || S.ordini.get(o.id).locale) ordineVisto(o);
      if ((S.azFatta || 0) >= t0) azRileggi();   // (3.97.1: chiesto prima che il PC salvasse una modifica della coda: di nuovo)
    } catch (e) { if (!(e && e.chiusa)) S.erroreLista = e.message; }
    S.occupato.delete("lista"); render();
    triageApertura();   // (l'app aperta sulla scheda Triage: come entrarci)
    // (chiusa per i 3 minuti: il PC ha risposto — se il paziente c'è ancora e non si è già andati altrove, ci si riapre;
    // con la copia a schermo si è ancora lì: lo stesso, si richiede da sé)
    if (S.riprendi && S.pazienti && !S.daCopia) {
      const r = S.riprendi; S.riprendi = null;
      // (senza il tocco del medico: gli esiti chiesti da sé — la sua pagina sul PC non si apre per questo)
      const qui = S.vista.nome === "paziente" && S.vista.ep === r.ep;
      if ((S.vista.nome === "lista" || qui) && paziente(r.ep)) { S.scheda = r.scheda; apriPaziente(r.ep, true); }
      else if (qui) { S.vista = { nome: "lista", ep: "" }; render(); }   // (non c'è più nell'elenco del PC)
    }
  }
  async function aggiornaLista(auto = false, rileggi = false) {
    if (!S.catalogo) return carica();
    S.occupato.add("lista"); render();
    const t0 = Date.now();
    try {
      [S.pazienti, S.triage] = await Promise.all([chiedi("pazienti", {}, TEMPO, auto), chiediTriage(auto, rileggi), chiediMappa(auto), chiediTerapia()]); S.aggiornato = Date.now(); S.erroreLista = ""; copiaSostituita(S); potaCopie();
      if ((S.azFatta || 0) >= t0) azRileggi();   // (3.97.1: chiesto prima che il PC salvasse una modifica della coda: di nuovo)
    }
    catch (e) { if (S.pazienti) { if (!auto) errore(e); if (S.daCopia && !e.chiusa) S.erroreLista = e.message; } else S.erroreLista = e.message; }
    S.occupato.delete("lista"); render();
  }
  async function aggiornaOrdini() {
    try {
      for (const o of await chiedi("ordini", {}, TEMPO, true)) ordineVisto(o);
      S.bloccati.clear();   // la lista degli ordini è fresca: adesso si sa
      render();
    } catch { /* lo dirà il prossimo comando */ }
  }
  // Un ordine visto (risposta, evento o lista): se è quello della selezione
  // in attesa, la selezione ha fatto il suo — via, e niente secondo ordine.
  // L'ordine nato davvero sul PC («tel»+oid, con la sua l o r) finisce anche
  // l'attesa del bottone: la risposta può essersi persa per strada.
  const nato = (o, oid) => o.id === `tel${oid}l` || o.id === `tel${oid}r`;
  function ordineVisto(o) {
    // l'ordine vero prende il posto della carta «in preparazione» che il PC aveva dato
    for (const [id, x] of S.ordini) if (x.segnaposto && id !== o.id && o.id.startsWith(id)) S.ordini.delete(id);
    const prima = S.ordini.get(o.id);
    if (!o.qui) S.forse.delete("qui" + o.id);   // (il PC ha detto la sua: «Stampa sul PC» non c'è più, e con lui il dubbio)
    o.finito = (prima && prima.finito) || (o.fine && o.tono === "ok" ? Date.now() : 0);   // (quando il telefono l'ha visto finire bene)
    S.ordini.set(o.id, o);
    for (const [ep, s] of S.sel) if (s.oid && o.id.startsWith("tel" + s.oid)) { S.sel.delete(ep); if (S.arma && S.arma.ep === ep) S.arma = null; }
    for (const [ep, oid] of S.bloccati) if (o.id.startsWith("tel" + oid)) S.bloccati.delete(ep);
    for (const [ep, oid] of S.inviati) if (nato(o, oid)) S.inviati.delete(ep);
    // un ordine appena finito: la sua richiesta è nuova, fra le «Richieste fatte»
    if (o.fine && !(prima && prima.fine) && o.id.startsWith("tel") && S.vista.nome === "paziente" && S.vista.ep === o.ep && S.scheda === "richieste") caricaRistampe(o.ep);
    if (o.fine && !(prima && prima.fine) && o.id.startsWith("tel") && S.vista.nome === "paziente" && S.vista.ep === o.ep && S.scheda === "richieste") caricaCatalogo();
  }
  const paziente = (ep) => (S.pazienti || []).find((p) => p.ep === ep) || null;
  function aggiornaRiga(riga) {
    if (!riga || !S.pazienti) return;
    const i = S.pazienti.findIndex((p) => p.ep === riga.ep);
    if (i >= 0) S.pazienti[i] = riga;
  }
  // (`auto`: riaperto da sé, dopo una sessione ricollegata — non un tocco: niente «apri» sul PC)
  function apriPaziente(ep, auto = false) {
    if (!auto) S.riprendi = null;   // (un tocco del medico: «dov'eri» non vale più — la copia non lo riporta indietro)
    S.vista = { nome: "paziente", ep };
    S.menu = false; S.arma = null; S.promTesto = ""; S.vitAperti = ""; S.dfFoglio = false; S.anag = null;
    window.scrollTo(0, 0);
    render();
    caricaEsiti(ep, auto);
    if (S.scheda === "terapia" && !S.terapiaSi) S.scheda = "esiti";
    if (S.scheda === "cartella") caricaCartella(ep, auto);   // (riaperto da sé: una domanda da sé, il PC non apre niente)
    if (S.scheda === "terapia" && !auto) caricaTerapie(ep);   // (riaperto da sé: niente lettura — c'è la copia, o «Tocca per leggere la terapia»)
    if (S.scheda === "richieste") caricaRistampe(ep);
    if (S.scheda === "richieste") caricaCatalogo();
  }
  // Il catalogo, con quello che il PC sa già chiesto per ogni paziente (`ultimi`: «✓ 11:40», «40′» accanto agli
  // esami, come sul PC): riletto aprendo le Richieste, e quando un ordine del telefono finisce. Lo chiede l'app da sé.
  async function caricaCatalogo() {
    if (S.occupato.has("catalogo")) return;
    S.occupato.add("catalogo");
    try { const c = await chiedi("richieste", {}, TEMPO, true); if (c && Array.isArray(c.gruppi)) { S.catalogo = c; render(); } } catch { /* resta quello di prima */ }
    S.occupato.delete("catalogo");
  }
  // La cartella: l'ultima lettura del PC (o, con «↻ Rileggi», la pagina riletta)
  async function caricaCartella(ep, auto = false, rileggi = false) {
    if (S.occupato.has("cartella" + ep)) return;
    caricaEo();
    S.occupato.add("cartella" + ep); render();
    try { const c = await chiedi("cartella", rileggi ? { ep, rileggi: true } : { ep }, 40e3, auto); cartellaDalPc(nuovoEp(ep, c), c); } catch (e) { if (!auto && !(e.smart && e.smart.altra)) errore(e); }
    S.occupato.delete("cartella" + ep); render();
  }
  // Gli EO salvati sul PC, a ogni apertura della cartella (i suoi cambiano sul PC): un PC più vecchio non conosce il
  // comando — allora niente chip, senza errori, e non lo si richiede più.
  async function caricaEo() {
    if (S.eoVecchio) return;
    try {
      const l = await chiedi("eo", {}, TEMPO, true);
      const v = (Array.isArray(l) ? l : []).filter((x) => x && typeof x.k === "string" && typeof x.nome === "string" && typeof x.testo === "string" && x.testo.trim() && ["base", "casi", "frasi"].includes(x.gruppo));
      if (v.length) { S.eo = v; render(); }
    } catch (e) { if (/sconosciuto/i.test(String(e && e.message))) S.eoVecchio = true; }
  }
  const CAMPO_EO = "ESAME_OBIETTIVO";
  // Un EO salvato nel campo: vuoto, ci va il testo; con già del testo, in fondo a capo — mai al posto di quello che c'è.
  // È una modifica della bozza come un'altra (niente parte finché non si preme «Salva»); per 5 secondi «Annulla»
  // toglie esattamente quello che è stato messo. Il cursore sta dopo il testo.
  function inserisciEo(k) {
    const ep = S.vista.ep, v = (S.eo || []).find((x) => x.k === k), c = S.cartelle.get(ep), x = c && c.campi.find((y) => y.nome === CAMPO_EO), p = paziente(ep);
    if (!v || !x || x.ro || !p || p.prec || S.occupato.has("csalva" + ep)) return;
    let b = S.cbozze.get(ep);
    if (!b) S.cbozze.set(ep, b = new Map());
    const prima = b.has(CAMPO_EO) ? b.get(CAMPO_EO).testo : x.v;
    const ins = !prima.trim() ? v.testo : (prima.endsWith("\n") ? "" : "\n") + v.testo;
    b.set(CAMPO_EO, { base: b.has(CAMPO_EO) ? b.get(CAMPO_EO).base : x.v, testo: !prima.trim() ? v.testo : prima + ins });
    const st = S.cstato.get(ep);
    if (st && !st.ricarica) S.cstato.delete(ep);
    if (S.eoAnnulla) clearTimeout(S.eoAnnulla.t);
    const a = S.eoAnnulla = { ep, nome: v.nome, prima, ins, t: 0 };
    a.t = setTimeout(() => { if (S.eoAnnulla === a) { S.eoAnnulla = null; render(); } }, 5000);
    S.eoSheet = false;
    render();
    const t = document.getElementById("cc-" + CAMPO_EO);
    if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); t.scrollTop = t.scrollHeight; t.scrollIntoView({ block: "nearest" }); }
  }
  function annullaEo() {
    const a = S.eoAnnulla;
    if (!a) return;
    clearTimeout(a.t); S.eoAnnulla = null;
    const b = S.cbozze.get(a.ep), d = b && b.get(CAMPO_EO);
    if (d) {
      // com'è subito dopo l'inserimento: torna a com'era; se intanto è stato toccato, si toglie solo quello che si riconosce in fondo
      const ora = d.testo, nuovo = ora === (a.prima.trim() ? a.prima + a.ins : a.ins) ? a.prima : ora.endsWith(a.ins) ? ora.slice(0, ora.length - a.ins.length) : ora;
      b.set(CAMPO_EO, { base: d.base, testo: nuovo });
    }
    render();
  }
  // una lettura nuova: le bozze restano (con la loro base), tranne quelle che il PC ha già così
  function cartellaDalPc(ep, c) {
    if (!c || !Array.isArray(c.campi)) return;
    S.cartelle.set(ep, c);
    // le allergie della stessa lettura, con le parole del PC: sotto il nome e nel riepilogo della Terapia la
    // stessa verità del campo Allergie qui sotto (un PC più vecchio non le manda: resta la riga dell'elenco)
    const p = paziente(ep);
    if (p && c.allergie && typeof c.allergie.t === "string" && c.allergie.t) p.allergie = { k: String(c.allergie.k || ""), t: c.allergie.t };
    const b = S.cbozze.get(ep);
    if (b) for (const [n, x] of b) { const v = c.campi.find((y) => y.nome === n); if (v && uguale(v.v, x.testo)) b.delete(n); }
  }
  const cambiatiDi = (ep) => [...(S.cbozze.get(ep) || new Map())].filter(([, x]) => x.testo !== x.base);
  // «Salva»: tutti i campi cambiati insieme, ognuno con il testo da cui il medico è partito (`prima`)
  async function salvaCartella(ep) {
    const l = cambiatiDi(ep);
    if (!l.length || S.occupato.has("csalva" + ep)) return;
    // (3.98.5) un salvataggio di questa cartella già in coda: uno alla volta (il secondo partirebbe da un testo che il PC non ha)
    if (gDi(S.coppia && S.coppia.id).some((a) => a.kind === "cartella" && a.ep === ep && ["attesa", "invio", "dubbio"].includes(a.stato))) { avviso("C'è già un salvataggio di questa cartella in attesa di invio", "warn"); return; }
    if (gOffline()) {
      const nomi = l.map(([n]) => (CARTELLA.find((c) => c[0] === n) || [n, n])[1]).join(", ");
      const a = gMetti({ kind: "cartella", cmd: "cartellaSalva", ep, nome: (paziente(ep) || {}).nome || "", tempo: ATTESA_CARTELLA, cosa: `Cartella: ${nomi}`,
        args: { ep, campi: Object.fromEntries(l.map(([n, x]) => [n, { prima: x.base, dopo: x.testo }])) } });
      if (a) S.cstato.set(ep, { testo: "In attesa di invio: parte da sola se il PC torna entro 10 minuti" });
      return render();
    }
    S.cstato.delete(ep);
    S.occupato.add("csalva" + ep); render();
    // (com'è andata, subito o — persa la risposta — quando il PC risponde)
    const salvata = (c) => { cartellaDalPc(ep, c); for (const [n, x] of l) if (S.cbozze.get(ep)?.get(n)?.testo === x.testo) S.cbozze.get(ep).delete(n); S.cstato.delete(ep); };
    const no = (e) => {
      if (e.dati) cartellaDalPc(ep, e.dati);
      S.cstato.set(ep, { testo: e.message, ricarica: e.ricarica });
      if (e.dimesso) aggiornaLista(true);
    };
    try {
      salvata(await chiedi("cartellaSalva", { ep, campi: Object.fromEntries(l.map(([n, x]) => [n, { prima: x.base, dopo: x.testo }])) }, ATTESA_CARTELLA, false,
        { rq: nuovoRq(), tardi: (d) => { if (d.ok) { salvata(d.dati); avviso("Salvato"); } else no(errDa(d)); render(); } }));
      avviso("Salvato");
    } catch (e) {
      no(e.inviata ? Object.assign(new Error(nonSo("il salvataggio")), { ricarica: null }) : e);
    }
    S.occupato.delete("csalva" + ep); render();
  }
  // «Ricarica» (cambiato sul PC): via le bozze di quei campi, e il testo del PC
  function ricaricaCartella(ep) {
    const st = S.cstato.get(ep);
    for (const n of (st && st.ricarica) || []) S.cbozze.get(ep)?.delete(n);
    S.cstato.delete(ep);
    caricaCartella(ep, false, true);
  }
  // La Terapia: la pagina Terapia del gestionale, come l'ha letta il PC (l'ultima lettura, o con «↻ Rileggi» la pagina riletta)
  async function caricaTerapie(ep, auto = false, rileggi = false) {
    if (S.occupato.has("terapie" + ep)) return;
    S.occupato.add("terapie" + ep); render();
    try { const l = await chiedi("terapie", rileggi ? { ep, rileggi: true } : { ep }, ATTESA_TERAPIE, auto); terapieDalPc(nuovoEp(ep, l), l); S.terArea.delete(ep); }
    catch (e) { if (e.area) terAreaMetti(ep, e); else if (!auto && !(e.smart && e.smart.altra)) errore(e); }
    S.occupato.delete("terapie" + ep); render();
  }
  // (una lettura senza i preferiti — quella che torna da un'aggiunta — tiene quelli di prima)
  function terapieDalPc(ep, l) {
    if (!l || !Array.isArray(l.righe) || !l.opz) return;
    S.terapie.set(ep, { ...l, pref: Array.isArray(l.pref) ? l.pref : (S.terapie.get(ep) || {}).pref || [] });
  }
  // la dose in una riga, come sul PC: «1 cpr · os · al bisogno»
  const testoOpz = (x) => (x && typeof x === "object" ? x.t : x) || "";
  const doseTer = (v) => [v.qta && `${v.qta}${testoOpz(v.um) ? " " + testoOpz(v.um) : ""}`, !v.qta && testoOpz(v.um), testoOpz(v.via), testoOpz(v.dil),
    v.freq && `freq. ${v.freq}`, v.durata && `durata ${v.durata}`, v.continua && "continua", v.bisogno && "al bisogno"].filter(Boolean).join(" · ");
  // ---- la riga della terapia: QUESTO pezzo, fino a «fine della riga della terapia», è uguale in
  // public/ponte/app.js e in ps-app/src/core/54-tabella-esami.js (test/nodo/farmaco-libero.mjs lo controlla) ----
  // Deciso dal medico (dicembre 2026): «dammi tutte le scatole da riempire quando inserisco terapia, e quella del
  // testo diventa descrizione. Ma non devi cercare o abbinare la descrizione ad un farmaco in prontuario.» — «la via:
  // niente riconoscimento, una tendina» — «le migliaia sono 25000, senza punto».
  // Le scatole sono i campi della riga nuova della pagina Terapia come il PC li ha letti dal modulo vero
  // (`campi`, terapieLette in 85-terapia.js): per ognuno il nome (QUANTITA…), la scritta della pagina, il tipo
  // (testo, tendina, spunta), le voci di una tendina, il valore che la pagina mette da sé, se è obbligatorio. Nessuna
  // lista scritta qui: un campo che la pagina vera ha e quella d'esempio no c'è lo stesso. I campi tecnici (nascosti,
  // in sola lettura, TERAPIA_PROG, CODICE…) non li manda il PC, e qui si tolgono di nuovo (TER_TECNICI).
  // Si scrive SOLO quello che il medico vede in una scatola: la descrizione com'è scritta (in maiuscolo come le
  // scritte del gestionale), e i campi il cui valore non è quello che la pagina mette da sé; il resto la pagina lo
  // tiene com'è. Mai la tendina dei farmaci. La via parte da EV (se la tendina ha UNA voce «EV»), se no vuota e
  // «Conferma» spento finché non la sceglie; la diluizione parte vuota; la frequenza è il campo della pagina, com'è.
  // Dose e unità: se la descrizione ha UNA dose con un'unità che è UNA voce della tendina («furosemide 20mg»), le
  // scatole Dose e Unità partono piene — finché il medico non le tocca lui. Mai un numero cambiato o un'unità convertita.
  const TER_DESCR = "DESCRIZIONE", TER_QTA = "QUANTITA", TER_UM = "UM", TER_VIA = "SOMMINISTRAZIONE_VIA", TER_DIL = "TERAPIA_DILUIZIONE_ID";
  // i campi che non sono del medico: li tiene la pagina (chi è la riga, il codice del farmaco della tendina, il modulo)
  const TER_TECNICI = new Set(["TERAPIA_PROG", "EPISODIO_ID", "ORIGINE", "CODICE", "PRINCIPIO_ATTIVO", "TERAPIA_SERIALIZED"]);
  // Le migliaia si scrivono senza punto (il medico: «25000»). Un numero con un punto o una virgola e poi proprio tre
  // cifre («25.000», «1,000», «1.000.000») può voler dire 25 o 25000: non si legge, e nella scatola Dose non passa.
  // (La regola è qui, sola: se un giorno il punto delle migliaia va letto, si cambia questa riga e la sua prova.)
  const TER_MIGLIAIA = /^[1-9]\d{0,2}(?:[.,]\d{3})+$/;
  // una dose: un numero intero, coi decimali (virgola o punto, come la scrive lui: il campo della pagina lo prende così), o 1/2
  const TER_NUMERO = /^(?:\d+(?:[.,]\d+)?|\d+\/\d+)$/;
  // (i sinonimi di un'unità: la stessa unità scritta in un altro modo, mai una conversione — cc e cm3 SONO ml)
  const LIB_UM = [["mcg", "µg", "ug"], ["cp", "cpr"], ["ml", "cc", "cm3"]];
  const libBasso = (s) => String(s == null ? "" : s).toLowerCase();
  const libAlto = (s) => [...String(s == null ? "" : s)].map((c) => (c === "µ" ? c : c.toUpperCase())).join("");
  // la voce di una tendina che è proprio questa parola: una sola uguale (scritta o valore), se no un suo sinonimo — una sola
  function libVoce(frase, lista, classi) {
    const f = libBasso(frase), uguale = (o, w) => !!o && (libBasso(o.t) === w || libBasso(o.v) === w);
    const l = (lista || []).filter((o) => uguale(o, f));
    if (l.length) return l.length === 1 ? l[0] : null;
    const c = classi.find((k) => k.includes(f));
    const s = c ? (lista || []).filter((o) => c.some((w) => uguale(o, w))) : [];
    return s.length === 1 ? s[0] : null;
  }
  // che cosa dire sotto la scatola Dose: "" se va (vuota, o un numero), se no il perché — e «Conferma» resta spento
  function terDoseDice(q) {
    const s = String(q == null ? "" : q).trim();
    if (!s) return "";
    if (TER_MIGLIAIA.test(s)) return `Le migliaia si scrivono senza punto: ${s.replace(/[.,]/g, "")}`;
    return TER_NUMERO.test(s) && s.length <= 10 ? "" : "La dose è un numero: 20, 2,5 o 1/2";
  }
  // La dose nella descrizione: UN numero (1 · 2,5 · 0.5 · 1/2) con un'unità che è UNA voce della tendina (`um`),
  // attaccati o no; non dopo «in» (la diluizione: «in 100 ml sf»). Due dosi, un numero dalle migliaia incerte, un'unità
  // che non c'è o ce n'è più d'una: null. { q, u, pezzi: le parole della dose }.
  function terDoseInTesto(testo, um) {
    const p = String(testo == null ? "" : testo).split(/\s+/).filter(Boolean), dosi = [];
    let dopoIn = false;
    for (let i = 0; i < p.length; i++) {
      if (i > 0 && libBasso(p[i]) === "in") dopoIn = true;
      if (dopoIn) continue;
      const g = /^(\d+(?:[.,]\d+)?|\d+\/\d+)([^\d\s.,/].*)$/.exec(p[i]);
      if (g) { const u = g[1].length <= 10 && libVoce(g[2], um, LIB_UM); if (u) dosi.push({ q: g[1], u, pezzi: [p[i]] }); continue; }
      if (/^(\d+(?:[.,]\d+)?|\d+\/\d+)$/.test(p[i]) && p[i].length <= 10 && i + 1 < p.length && libBasso(p[i + 1]) !== "in") {
        const u = libVoce(p[i + 1], um, LIB_UM);
        if (u) dosi.push({ q: p[i], u, pezzi: [p[i], p[i + 1]] });
      }
    }
    return dosi.length === 1 && !TER_MIGLIAIA.test(dosi[0].q) ? dosi[0] : null;
  }
  // le scatole: i campi della pagina, meno i tecnici (anche se un PC li mandasse)
  const terVisibili = (campi) => (Array.isArray(campi) ? campi : []).filter((c) => c && typeof c.k === "string" && !TER_TECNICI.has(c.k));
  const terCampo = (campi, k) => terVisibili(campi).find((c) => c.k === k) || null;
  // la voce «EV» della tendina della via, se è UNA (proprio «EV», non «ev lenta»)
  function terEv(c) {
    const l = c && Array.isArray(c.opz) ? c.opz.filter((o) => o && (libBasso(o.t).trim() === "ev" || libBasso(o.v).trim() === "ev")) : [];
    return l.length === 1 ? l[0] : null;
  }
  // due valori di una scatola sono lo stesso? (una tendina: la stessa voce; vuota = null)
  function terUguale(c, a, b) {
    if (c.tipo === "spunta") return !!a === !!b;
    if (c.tipo === "tendina") return (a ? a.v : "") === (b ? b.v : "") && (a ? libBasso(a.t).trim() : "") === (b ? libBasso(b.t).trim() : "");
    return String(a == null ? "" : a).trim() === String(b == null ? "" : b).trim();
  }
  // i valori di partenza: quelli che la pagina mette da sé, la descrizione vuota, la via EV (se c'è UNA voce «EV»,
  // se no vuota), la diluizione vuota
  function terIniziali(campi) {
    const val = {};
    for (const c of terVisibili(campi)) val[c.k] = c.k === TER_DESCR ? "" : c.k === TER_VIA ? terEv(c) : c.k === TER_DIL ? null : c.val == null ? (c.tipo === "spunta" ? false : c.tipo === "tendina" ? null : "") : c.val;
    return val;
  }
  // il valore di una scatola dal suo elemento (la tendina: il numero della voce nelle sue opzioni)
  function terDaElemento(c, el) {
    if (c.tipo === "spunta") return !!el.checked;
    if (c.tipo === "tendina") return (el.value !== "" && c.opz[Number(el.value)]) || null;
    return String(el.value);
  }
  // Scritta la descrizione: Dose e Unità, se il medico non le ha toccate, dalla dose che la descrizione ha (o come la
  // pagina le mette, se non ne ha una sola certa). true se sono cambiate.
  function terRiempiDose(campi, val, toccati) {
    const q = terCampo(campi, TER_QTA), u = terCampo(campi, TER_UM);
    if (!q || !u || q.sola || u.sola || toccati.has(TER_QTA) || toccati.has(TER_UM)) return false;
    const d = terDoseInTesto(val[TER_DESCR], u.opz);
    const nq = d ? d.q : q.val == null ? "" : q.val, nu = d ? d.u : u.val || null;
    const cambia = !terUguale(q, val[TER_QTA], nq) || !terUguale(u, val[TER_UM], nu);
    val[TER_QTA] = nq; val[TER_UM] = nu;
    return cambia;
  }
  // perché «Conferma» è spento: la descrizione, la via, la dose, i campi che la pagina vuole pieni. [] = si può
  function terMancano(campi, val) {
    const no = [];
    for (const c of terVisibili(campi)) {
      if (c.sola) continue;
      const x = val[c.k];
      if (c.k === TER_DESCR) { if (String(x || "").replace(/\s+/g, " ").trim().length < 3) no.push(`${c.l || "Descrizione"} (almeno 3 caratteri)`); }
      else if (c.k === TER_VIA && !x) no.push(`${c.l || "Via"}: da scegliere`);
      else if (c.k === TER_QTA && terDoseDice(x)) no.push(`${c.l || "Dose"}: ${terDoseDice(x)}`);
      else if (c.obbl && (c.tipo === "spunta" ? false : c.tipo === "tendina" ? !x : !String(x == null ? "" : x).trim())) no.push(`${c.l || c.k}: la pagina lo vuole pieno`);
    }
    return no;
  }
  // il valore di una scatola come va scritto (e come si mostra nel riepilogo)
  const terScritto = (c, x) => (c.tipo === "tendina" ? (x ? { v: x.v, t: x.t } : { v: "", t: "" }) : c.tipo === "spunta" ? !!x : c.k === TER_DESCR
    ? libAlto(String(x == null ? "" : x).replace(/\s+/g, " ").trim()) : String(x == null ? "" : x).trim());
  const terTesto = (c, x) => { const y = terScritto(c, x); return c.tipo === "tendina" ? y.t || "—" : c.tipo === "spunta" ? (y ? "sì" : "no") : y || "—"; };
  // Il farmaco da mandare: la descrizione, e `campi` — SOLO quelli il cui valore non è quello che la pagina mette da sé
  // (la via EV di partenza e la diluizione vuota contano: si scrivono se la pagina ne avesse un'altra). Con le parole
  // di sempre (qta, um, via, dil, spunte, frequenza, durata: quello che c'è nelle scatole) per il controllo dopo
  // «Conferma», i preferiti e il Registro. Scritto a mano (`nuovo`): senza codice, mai la tendina.
  function terVoce(campi, val) {
    const vis = terVisibili(campi), scritti = {};
    const d = terCampo(campi, TER_DESCR);
    for (const c of vis) if (c.k !== TER_DESCR && !c.sola && !terUguale(c, val[c.k], c.val)) scritti[c.k] = terScritto(c, val[c.k]);
    const o = (k) => { const x = val[k]; return x && typeof x === "object" && x.v ? { v: x.v, t: x.t } : null; };
    const s = (k) => (typeof val[k] === "string" ? val[k].trim() : "");
    // (le chiavi nell'ordine in cui il service worker le rifà, ponteTerapiaVoce: lo stesso oggetto, byte per byte)
    return { descr: terScritto(d || { k: TER_DESCR }, val[TER_DESCR]), codice: "", qta: s(TER_QTA), um: o(TER_UM), via: o(TER_VIA), dil: o(TER_DIL),
      continua: val.CONTINUA === true, bisogno: val.AL_BISOGNO === true, nuovo: true, campi: scritti, ...(s("FREQUENZA") ? { freq: s("FREQUENZA") } : {}), ...(s("DURATA") ? { durata: s("DURATA") } : {}) };
  }
  // il riepilogo, scatola per scatola, nell'ordine della pagina: proprio quello che va nella riga
  const terRiepilogo = (campi, val) => terVisibili(campi).map((c) => [c.l || c.k, c.sola ? `${c.val == null || c.val === "" ? "—" : String(c.val.t || c.val)} (resta com'è nella pagina)` : terTesto(c, val[c.k])]);
  // un preferito (com'è stato confermato): riempie le scatole che hanno il suo campo; una voce che la tendina non ha resta com'era
  function terDaPreferito(campi, pref) {
    const val = terIniziali(campi), toccati = new Set([TER_DESCR]);
    const da = { [TER_QTA]: pref.qta, [TER_UM]: pref.um, [TER_VIA]: pref.via, [TER_DIL]: pref.dil, CONTINUA: pref.continua, AL_BISOGNO: pref.bisogno, FREQUENZA: pref.freq, DURATA: pref.durata };
    val[TER_DESCR] = String(pref.descr || "");
    for (const c of terVisibili(campi)) {
      if (!(c.k in da) || c.sola) continue;
      const x = da[c.k];
      if (c.tipo === "tendina") { const o = x && (c.opz || []).find((y) => y.v === x.v && libBasso(y.t).trim() === libBasso(x.t).trim()); if (o || !x) { val[c.k] = o || null; toccati.add(c.k); } }
      else if (c.tipo === "spunta") { val[c.k] = !!x; toccati.add(c.k); }
      else if (typeof x === "string" && (x || c.k === TER_QTA)) { val[c.k] = x; toccati.add(c.k); }
    }
    return { val, toccati };
  }
  // La descrizione è il testo del medico: se poi dose o unità nelle scatole non sono quelle della descrizione, non si
  // riscrive niente. Lo si dice, piano.
  function farmacoDivario(campi, val) {
    const u = terCampo(campi, TER_UM), d = terDoseInTesto(val[TER_DESCR], u ? u.opz : []);
    if (!d) return "";
    const q = String(val[TER_QTA] == null ? "" : val[TER_QTA]).trim(), m = val[TER_UM];
    if (d.q === q && m && d.u.v === m.v) return "";
    return `Nella descrizione c'è ${libAlto(d.pezzi.join(" "))}, nei campi ${[q, m && m.t].filter(Boolean).join(" ") || "niente"}`;
  }
  // Una scatola (`o`: id, il prefisso degli id; cl, la classe dell'etichetta; dis, chiusa). Ogni scatola porta il nome
  // del suo campo (data-tk); la tendina ha le voci della pagina, col loro numero.
  function terScatolaHtml(c, x, o) {
    const id = `${o.id}_${c.k}`, dis = o.dis ? " disabled" : "", sola = o.dis ? ' readonly aria-disabled="true"' : "";
    const nota = (t) => `<small class="${o.cl}nota">${esc(t)}</small>`;
    const coda = (c.taglio ? nota(`Sul PC la lista ha più voci: qui ne arrivano ${c.opz.length}. Se manca quella giusta, scegli sul PC.`) : "")
      + (c.k === TER_QTA ? `<small class="${o.cl}dice" id="${o.id}_dice" role="status">${esc(terDoseDice(x))}</small>` : "")
      + (c.k === TER_VIA && !x ? nota("Via: da scegliere") : "");
    const tit = `<span>${esc(c.l || c.k)}</span>`;
    if (c.sola) return `<div class="${o.cl}">${tit}<span>${esc(terRiepilogo([c], {})[0][1])}</span>${nota("Questo campo si compila sul PC")}</div>`;
    if (c.tipo === "spunta") return `<label class="${o.cl} sp">${tit}<input id="${id}" data-tk="${esc(c.k)}" type="checkbox"${x ? " checked" : ""}${dis}></label>${coda}`;
    if (c.tipo === "tendina") {
      const vuota = c.vuota !== false || !x ? `<option value="">—</option>` : "";
      return `<label class="${o.cl}">${tit}<select id="${id}" data-tk="${esc(c.k)}"${dis}>${vuota}${(c.opz || []).map((y, i) => `<option value="${i}"${x && x.v === y.v && x.t === y.t ? " selected" : ""}>${esc(y.t)}</option>`).join("")}</select></label>${coda}`;
    }
    const modo = c.k === TER_QTA ? ' inputmode="decimal"' : c.k === TER_DESCR ? ' autocapitalize="characters"' : "";
    return `<label class="${o.cl}${c.k === TER_DESCR ? ` ${o.cl}descr` : ""}">${tit}<input id="${id}" data-tk="${esc(c.k)}"${c.max > 0 ? ` maxlength="${c.max}"` : ""}${modo} autocomplete="off" spellcheck="false" value="${esc(x == null ? "" : x)}"${sola}></label>${coda}`;
  }
  // ---- fine della riga della terapia ----
  // «＋ Farmaco»: il foglio, sul paziente aperto — le scatole della riga nuova della pagina Terapia (`campi`, come il PC
  // le ha lette: farmacoLibero è finito, 3.99.4), che partono come le mette la pagina (la via EV, la diluizione vuota)
  function apriFarmaco(ep) {
    const p = paziente(ep), l = S.terapie.get(ep);
    if (!p || p.prec || !l) return;
    S.tf = { ep, val: terIniziali(l.campi), toccati: new Set(), rq: "", stato: "", esito: null };
    render();
  }
  // un preferito (com'è stato confermato): riempie le scatole, che poi si correggono tutte
  function scegliPreferito(v) {
    const f = S.tf, l = f && S.terapie.get(f.ep);
    if (!f || !v || !l || f.stato) return;
    const x = terDaPreferito(l.campi, v);
    f.val = x.val; f.toccati = x.toccati; f.rq = ""; f.esito = null;
    render();
  }
  // il medico scrive in una scatola: il suo valore; scritta la descrizione, Dose e Unità (se non le ha toccate lui)
  // seguono la dose che la descrizione ha. Il foglio non si ridisegna: le scatole cambiate e il riepilogo, sul posto.
  function scriveScatola(t) {
    const f = S.tf, l = f && S.terapie.get(f.ep), k = t.dataset.tk, c = l && terVisibili(l.campi).find((y) => y.k === k);
    if (!f || !c || f.stato || (f.esito && f.esito.tono !== "err")) return;
    f.val[k] = terDaElemento(c, t);
    f.toccati.add(k);
    if (f.esito && f.esito.tono === "err") f.esito = null;
    if (k === TER_DESCR && terRiempiDose(l.campi, f.val, f.toccati)) {
      const q = document.getElementById(`t_${TER_QTA}`), u = document.getElementById(`t_${TER_UM}`), cu = terCampo(l.campi, TER_UM);
      if (q) q.value = f.val[TER_QTA];
      if (u && cu) u.value = f.val[TER_UM] ? String(cu.opz.indexOf(f.val[TER_UM])) : "";
    }
    const d = document.getElementById("t_dice");
    if (d) d.textContent = terDoseDice(f.val[TER_QTA]);
    if (k === TER_DESCR) prefPresto();
    if (t.tagName === "SELECT" || t.type === "checkbox") riepPresto.ora(); else riepPresto();   // (una scelta: subito; le lettere: al fotogramma)
  }
  // «Conferma per ROSSI M.»: una terapia, una volta. Il numero (rq) resta finché non si sa com'è andata:
  // rimandato (la rete, un tocco di nuovo) il PC risponde com'è andata e non la rifà.
  async function confermaFarmaco(ep) {
    const f = S.tf, l = S.terapie.get(ep), p = paziente(ep);
    if (!f || f.ep !== ep || !f.val || !l || !Array.isArray(l.campi) || !p || p.prec || f.stato || (f.esito && f.esito.tono !== "err")) return;
    const manca = terMancano(l.campi, f.val);
    if (manca.length) { f.esito = { tono: "err", testo: `Prima: ${manca.join(" · ")}` }; return render(); }
    if (S.coppia && !terPcSa(S.coppia.id)) { f.esito = { tono: "err", testo: TER_PC_VECCHIO }; return render(); }
    if (!f.rq) f.rq = nuovoRq();
    // (quello che c'è nelle scatole, e nient'altro: terVoce — i campi lasciati come la pagina li mette non si scrivono)
    const voce = terVoce(l.campi, f.val), v = voce;
    // (3.98.5) il PC non risponde: nella coda del suo PC, col numero di questo tocco
    if (gOffline()) {
      const a = gMetti({ kind: "terapia", cmd: "terapiaAggiungi", id: f.rq, ep, nome: p.nome, tempo: ATTESA_TERAPIA, cosa: `Terapia: ${voce.descr}${doseTer(v) ? ` · ${doseTer(v)}` : ""}`,
        args: { ep, voce, visti: l.righe.map((r) => r.prog).filter(Boolean) } });
      if (a) { S.tf = null; avviso("Terapia in attesa di invio: parte da sola se il PC torna entro 10 minuti"); }
      return render();
    }
    f.stato = "invio"; f.esito = null; render();
    const si = (d) => {
      terapieDalPc(ep, d);
      if (!d || !Array.isArray(d.righe)) caricaTerapie(ep, true);
      f.stato = ""; f.esito = { tono: "ok", testo: "Confermata" };
      S.terArea.delete(ep);   // (l'area giusta, adesso: «PC ora sull'area …» non serve più)
    };
    const no = (e) => {
      if (e.dati) terapieDalPc(ep, e.dati);
      f.stato = ""; f.esito = { tono: e.incerto ? "warn" : "err", testo: e.message };
      // Il gestionale sul PC è su un'altra area (`area`, `riprova`): niente premuto, e il PC tiene aperto il numero.
      // Sotto, «Passa il PC all'area …»; poi «Conferma» lo ripreme il medico, con LO STESSO numero (mai rimandato da sé).
      if (e.area && e.riprova) { f.esito.area = true; terAreaMetti(ep, e); return; }
      if (!e.incerto) f.rq = "";   // non è partita: un nuovo tocco è una richiesta nuova
    };
    // (il foglio chiuso intanto: com'è andata lo dice un avviso)
    const detto = (e) => { if (S.tf !== f) avviso(e ? e.message : `Confermata: ${v.descr}`, e && !e.incerto ? "err" : "", !!(e && e.incerto)); render(); };
    try {
      si(await chiedi("terapiaAggiungi", { ep, voce, visti: l.righe.map((r) => r.prog).filter(Boolean) }, ATTESA_TERAPIA, false,
        { rq: f.rq, scade: Date.now() + 30e3, tardi: (d) => { if (d.ok) { si(d.dati); detto(null); } else { const e = errDa(d); no(e); detto(e); } } }));
      detto(null);
    } catch (e) {
      const x = e.inviata ? Object.assign(new Error(nonSo("la terapia", true)), { incerto: true }) : e;
      no(x);
      detto(x);
    }
  }
  // (3.99.4) La terapia a scatole (`campi`) solo a un PC 3.99.4 o dopo: uno di prima prenderebbe la voce e butterebbe via in
  // silenzio le scatole che non conosce (le note, la velocità, l'ora…) — una riga diversa da quella che il medico ha visto.
  // (Un PC di prima non manda le scatole, e ogni PC dice la sua versione al «ciao»: le scatole vengono solo da un PC che le
  // sa scrivere. Questo è il controllo in più per una lettura rimasta da prima: una versione detta e più vecchia → no.)
  const TER_PC_VECCHIO = "Sul PC c'è PS Assist di prima: aggiorna PS Assist sul PC per scrivere la terapia dal telefono";
  function terPcSa(pc) {
    const p = (S.coppia && S.coppia.id === pc ? S.coppia : null) || S.pcs.find((x) => x.id === pc), v = p && typeof p.ver === "string" && /^\d{1,4}(\.\d{1,6}){0,3}$/.test(p.ver) ? p.ver.split(".").map((x) => Number(x) || 0) : null;
    if (!v) return true;
    for (const [i, m] of [3, 99, 4].entries()) if ((v[i] || 0) !== m) return (v[i] || 0) > m;
    return true;
  }
  async function caricaEsiti(ep, auto = false) {
    if (S.occupato.has("esiti" + ep)) return;
    S.occupato.add("esiti" + ep); render();
    let qui = ep;
    // (`copia`: un PC che l'ha risponde SUBITO con quello che ha già, segnato come copia con la sua ora, e poi
    // controlla dietro — l'evento «esiti», esitiControllati; un PC più vecchio risponde come sempre)
    try {
      const dal = Date.now();
      const e = await chiedi("esiti", { ep, copia: true }, 40e3, auto); qui = nuovoEp(ep, e);
      // (il controllo arrivato prima della copia — non dovrebbe, ma la rete…: la copia non lo copre)
      const gia = S.esiti.get(qui), controllatoGia = !!gia && !(Number(gia.copia) > 0) && (S.esitiTs.get(qui) || 0) >= dal;
      if (!(e && Number(e.copia) > 0 && controllatoGia)) esitiArrivati(qui, e);
      if (e && Number(e.copia) > 0 && !controllatoGia) controlloAtteso(qui, auto);
    }
    catch (e) { if (e && e.dalPc) S.copie.delete(ep); if (!auto) errore(e); }   // (il PC ha risposto no — non c'è più, un altro episodio: la copia va; la rete caduta no)
    S.occupato.delete("esiti" + ep); render();
    leggiDaSolo(qui, auto);
  }
  // Chi il PC conosceva solo dalla lista smart, trovato nella lista della sua area (o aperto passando il PC
  // alla sua area): il PC lo chiama ora col suo episodio vero (`rinomina`, `da` → `a`). La sua riga e la
  // vista aperta passano al numero nuovo; quello che si sapeva col numero di prima («solo dalla lista
  // smart», niente pagina) se ne va: si rilegge col numero nuovo.
  function rinomina(da, a) {
    if (!da || !a || da === a || !/^[\w.-]{1,40}$/.test(a)) return da;
    const p = paziente(da);
    if (p && !paziente(a)) { p.ep = a; delete p.smart; }
    else if (p) S.pazienti = S.pazienti.filter((x) => x !== p);
    if (S.vista.ep === da) S.vista = { ...S.vista, ep: a };
    for (const m of [S.esiti, S.esitiTs, S.copie, S.cartelle, S.terapie, S.ristampe, S.areaTel, S.terArea]) m.delete(da);
    return a;
  }
  const nuovoEp = (ep, d) => (d && d.rinomina && d.rinomina.da === ep && typeof d.rinomina.a === "string" ? rinomina(ep, d.rinomina.a) : ep);
  // La copia del PC aspetta il suo controllo: al più CONTROLLO_MAX, poi «non ho potuto controllare».
  const CONTROLLO_MAX = 60e3;
  function controlloAtteso(ep, auto) {
    const c = S.controllo.get(ep);
    if (c) clearTimeout(c.t);
    S.controllo.set(ep, { stato: "attesa", auto, t: setTimeout(() => {
      const x = S.controllo.get(ep);
      if (x && x.stato === "attesa") { x.stato = "no"; render(); }
    }, CONTROLLO_MAX) });
  }
  // L'esito del controllo (evento «esiti» del PC): «fatto» — gli esiti controllati prendono il posto della copia
  // (se dicono `leggi`, parte la lettura, come sempre); «via» — il paziente non c'è più o l'episodio è un altro:
  // la copia va, subito; «fallito» — la copia resta, «non ho potuto controllare · Riprova».
  function esitiControllati(d) {
    const ep = typeof d.ep === "string" ? d.ep : "", c = S.controllo.get(ep);
    if (!ep) return;
    if (c) clearTimeout(c.t);
    const e = S.esiti.get(ep);
    if (d.esito === "via") { S.controllo.delete(ep); S.esiti.delete(ep); S.copie.delete(ep); if (S.vista.ep === ep) avviso(d.errore || "Esiti non più disponibili sul PC", "err"); render(); return; }
    if (d.esito === "fatto" && d.dati && typeof d.dati === "object") {
      S.controllo.delete(ep);
      esitiArrivati(ep, d.dati);
      render();
      leggiDaSolo(ep, !!(c && c.auto));
      return;
    }
    if (e && Number(e.copia) > 0) { S.controllo.set(ep, { stato: "no" }); render(); }
  }
  // Gli esiti arrivati dal PC: con la riga del paziente (le allergie e lo stato, dopo una lettura sono nuovi)
  function esitiArrivati(ep, e) {
    S.esiti.set(ep, e);
    S.esitiTs.set(ep, Date.now());
    S.copie.delete(ep);   // (la risposta del PC prende il posto della copia: mai fuse)
    if (e && e.riga) aggiornaRiga(e.riga);
    guardaEsiti(ep);
  }
  // Quello che il PC legge da sé, perché il medico ha aperto il paziente qui (il suo tocco è il gesto):
  // gli esiti dicono `leggi` — «apri»: in questo turno il PC non l'ha ancora aperto, e apre la sua
  // pagina dietro, come un clic sulla lista; «nuovi»: il laboratorio della pagina è cambiato, o un
  // referto non è ancora salvato. È il «↻ Rileggi» senza il tocco. Il telefono non decide da sé quando:
  // lo dice il PC (la regola sola, serveLab, e una riprova sola di quello che non è riuscito), e il telefono
  // lo fa una volta per risposta — la risposta dopo dice di nuovo se serve. ↻ lo rifà quando vuoi.
  // «apri» solo dopo un tocco: gli esiti richiesti da sé (tornando sull'app) non aprono una pagina nuova.
  // «nuovi» solo con gli Esiti davanti: per ordinare, o per la cartella, la sua pagina non si riapre.
  function leggiDaSolo(ep, daSe = false) {
    const e = S.esiti.get(ep);
    if (!e || !e.leggi || (daSe && e.leggi === "apri") || S.occupato.has("valori" + ep)) return;
    if (e.leggi !== "apri" && (S.scheda !== "esiti" || S.vista.nome !== "paziente" || S.vista.ep !== ep)) return;
    const modo = e.leggi === "apri" ? "apri" : "auto";
    e.leggi = "";   // (una volta per risposta: tornare sugli Esiti non la rifà)
    aggiornaValori(ep, modo);
  }
  // Visto qui = visto sul PC: gli Esiti con qualcosa di nuovo (i valori, il pallino del tabellone),
  // davanti per qualche secondo, lo dicono al PC — come la sua finestra aperta sugli Esiti. Una volta
  // per risposta del PC. (Un referto aperto lo dice da sé: «referto».)
  const VISTO_DOPO = 3000;
  function guardaEsiti(ep) {
    const e = S.esiti.get(ep);
    if (!e || !(Number(e.valoriNuovi) > 0 || e.nuovo)) return;
    setTimeout(() => {
      if (S.esiti.get(ep) !== e || S.vista.nome !== "paziente" || S.vista.ep !== ep || S.scheda !== "esiti" || document.visibilityState !== "visible" || S.fase !== "pronta") return;
      chiedi("visto", { ep, valori: true, ...(e.tabella && e.letto ? { fino: e.letto } : {}) }, TEMPO, true).then(() => {   // (da sé: non tiene aperta la sessione)
        if (S.esiti.get(ep) !== e) return;
        e.valoriNuovi = 0; e.nuovo = false;
        render();
      }, () => {});
    }, VISTO_DOPO);
  }
  // Un referto aperto qui: non più «nuovo», qui e sul PC
  function refertoVisto(ep, id) {
    const e = S.esiti.get(ep), r = e && (e.referti || []).find((x) => x.id === id);
    if (!r || !r.nuovo) return;
    r.nuovo = false;
    chiedi("visto", { ep, ids: [id] }).catch(() => { r.nuovo = true; render(); });
  }
  // «Richieste fatte»: quelle che la pagina del paziente sul PC sa stampare (anche
  // non fatte dall'estensione), ognuna con «Ristampa». Un PC più vecchio non
  // conosce il comando: la sezione manca, senza errori.
  async function caricaRistampe(ep) {
    if (S.occupato.has("ristampe" + ep)) return;
    S.occupato.add("ristampe" + ep);
    const prima = JSON.stringify(S.ristampe.get(ep) || null);
    try { S.ristampe.set(ep, (await chiedi("ristampe", { ep }, 40e3, true)).richieste || []); } catch (e) { S.ristampe.set(ep, /sconosciuto/i.test(e.message) || e.offline ? null : e.message); }
    S.occupato.delete("ristampe" + ep);
    if (JSON.stringify(S.ristampe.get(ep) || null) !== prima) render();   // (uguale a prima: niente da ridisegnare)
  }
  // L'unica frase per un invio di cui il PC non ha risposto in tempo: «Non so se <cosa> è andato a buon fine: il PC
  // non ha risposto. Guardalo sul PC prima di rifarlo.» `cosa`: a parole, con l'articolo («l'ordine»); `f`: femminile
  // («la ristampa» → andata, Guardala, rifarla). `nonSoParti`: titolo e testo, per le carte che li hanno separati.
  // (`carta`: una stampa — dove guardare è la stampante, non il PC)
  const nonSoParti = (cosa, f = false, carta = false) => ({ titolo: `Non so se ${cosa} è andat${f ? "a" : "o"} a buon fine`,
    testo: `il PC non ha risposto. ${carta ? "Guarda la stampante" : `Guarda${f ? "la" : "lo"} sul PC`} prima di rifar${f ? "la" : "lo"}.` });
  const nonSo = (cosa, f = false, carta = false) => { const x = nonSoParti(cosa, f, carta); return `${x.titolo}: ${x.testo}`; };
  // «Stampa sul PC» sulla carta di un ordine la cui stazione di stampa non
  // risponde: il PC fa quello che fa il suo «Stampa qui» (una volta; il tocco è
  // il consenso). Com'è andata la dice la carta, con le parole del PC.
  async function ordQui(id) {
    const k = "qui" + id;
    if (S.occupato.has(k)) return;
    if (gOffline()) {   // (3.98.5: nella coda del suo PC)
      const o = S.ordini.get(id) || {};
      gMetti({ kind: "ordineQui", cmd: "ordineQui", ep: o.ep || "", nome: o.paziente || "", tempo: 30e3, cosa: "Stampa sul PC i fogli dell'ordine", dove: "sul PC", args: { ord: id } });
      return;
    }
    S.occupato.add(k); render();
    S.forse.delete(k); S.forseArma = null;
    try { await chiedi("ordineQui", { ord: id }, 30e3); }   // (3.98.5 `ord`: `id` è il numero del messaggio — con `{ id }` il comando non arrivava)
    catch (e) {
      if (e.tempo || e.incerto) S.forse.set(k, nonSo("la stampa", true, true));   // (resta sulla carta finché non si chiude o il PC non risponde)
      else errore(e);
    }
    S.occupato.delete(k); render();
  }
  // Un invio di cui non si sa l'esito (il PC non ha risposto in tempo) resta scritto sulla sua riga, e il bottone di
  // quella riga chiede un secondo tocco: come per «Scollega», il primo arma per 6 secondi, il secondo conta (non
  // prima di 800 ms: un doppio tocco per sbaglio è un tocco solo). `k`: la chiave della riga in S.forse.
  function secondoTocco(k) {
    const ora = Date.now(), a = S.forseArma;
    if (!a || a.k !== k || ora - a.ts > 6000) {
      S.forseArma = { k, ts: ora };
      setTimeout(() => { if (S.forseArma && S.forseArma.k === k && Date.now() - S.forseArma.ts >= 6000) { S.forseArma = null; render(); } }, 6100);
      render();
      return false;
    }
    if (ora - a.ts < 800) return false;
    S.forseArma = null;
    return true;
  }
  const forseHtml = (k) => S.forse.has(k) ? `<small class="forse" role="alert">${esc(S.forse.get(k))}<button type="button" class="x" data-a="forseVia" data-k="${esc(k)}" aria-label="Chiudi">✕</button></small>` : "";
  // «Ristampa»: le etichette e il foglio di quella richiesta, sulle stampanti scelte
  // (PC o stazione, come per un ordine). Una alla volta: un doppio tocco è un tocco
  // solo; il numero (`oid`) è della ristampa, rimandata il PC la fa una volta sola.
  // Com'è andata la dice la carta che compare sopra, con le parole del PC.
  async function ristampa(ep, rid, quali = "tutto") {
    const k = "ris" + ep + "." + rid;
    if (S.occupato.has(k)) return;
    S.ristApri = null; S.forse.delete(k); S.forseArma = null;
    if (gOffline()) {   // (3.98.5: nella coda del suo PC)
      const quando = Date.now(), dest = staDi() ? doveDi(ep) : "qui";
      gMetti({ kind: "ristampa", cmd: "ristampa", ep, nome: (paziente(ep) || {}).nome || "", tempo: 60e3, dove: dest === "stazione" ? `in ${staDi()}` : "sul PC",
        cosa: `Ristampa ${quali === "etichette" ? "delle etichette" : quali === "foglio" ? "del foglio" : "di etichette e foglio"}`,
        args: { ep, rid, oid: P.b64u(P.casuale(12)), nato: Math.round(quando + S.scarto), quali, ...(staDi() ? { dest, ...(dest === "stazione" ? staArg() : {}) } : {}) } });
      return;
    }
    S.occupato.add(k); render();
    const nuovi = (d) => {
      for (const o of (d && d.ordini) || []) {
        if (!S.ordini.has(o.id)) ordineVisto(o.titolo ? o : { ...o, stato: "stampo", tono: "run", titolo: "Ristampo", testo: quali === "etichette" ? "Mando le etichette al PC…" : quali === "foglio" ? "Mando il foglio al PC…" : "Mando le etichette e il foglio al PC…", fine: false, ts: Date.now() });
      }
    };
    try {
      const quando = Date.now();   // (come un ordine: oltre 30 secondi dal tocco non parte più)
      nuovi(await chiedi("ristampa", { ep, rid, oid: P.b64u(P.casuale(12)), nato: Math.round(quando + S.scarto), quali, ...(staDi() ? { dest: doveDi(ep), ...(doveDi(ep) === "stazione" ? staArg() : {}) } : {}) }, 60e3, false, {
        rq: nuovoRq(), scade: quando + CODA_MAX,
        tardi: (r) => { S.forse.delete(k); if (r.ok) nuovi(r.dati); else avviso(r.errore || "Ristampa non partita", "err"); render(); } }));   // (la risposta tardiva del PC chiude il dubbio)
      window.scrollTo(0, 0);
    } catch (e) {
      if (e.tempo || e.incerto) S.forse.set(k, nonSo("la ristampa", true, true));   // (resta sulla sua riga finché non si chiude o il PC non risponde)
      else errore(e);
    }
    S.occupato.delete(k); render();
  }
  function ristampeHtml(p) {
    const l = S.ristampe.get(p.ep);
    if (typeof l === "string") return `<p class="piede">${esc(l)}</p>`;
    if (!Array.isArray(l) || !l.length) return "";
    // «Ristampa»: con etichette E foglio il tocco apre la scelta (🏷️ Etichette · 📄 Foglio · Entrambi),
    // il secondo tocco stampa; con un genere solo (o un PC che non dice quali) stampa subito
    const apri = S.ristApri && S.ristApri.ep === p.ep ? S.ristApri.id : "";
    const q = (r, k, t) => `<button class="btnmini" data-a="ristampaQ" data-id="${esc(r.id)}" data-q="${k}">${t}</button>`;
    const no = stampaNo(staDi() ? doveDi(p.ep) : "qui");   // (il PC non stampa da solo: si ristampa da lì)
    return `<div class="lbl">Richieste fatte</div>${doveHtml(p)}<div class="carta ristampe">${l.map((r) => `<div class="rist${apri === r.id ? " apri" : ""}"><span class="c"><b>${esc(r.quando || "Richiesta")}</b>${
      r.esami ? `<span>${esc(r.esami)}</span>` : ""}<small>${esc(r.cosa || "")}</small>${forseHtml("ris" + p.ep + "." + r.id)}</span><button class="btnmini pri${S.forse.has("ris" + p.ep + "." + r.id) ? " forsebtn" : ""}" data-a="ristampa" data-id="${esc(r.id)}" aria-expanded="${apri === r.id}" ${
      S.occupato.has("ris" + p.ep + "." + r.id) || no ? "disabled" : ""}>${S.forse.has("ris" + p.ep + "." + r.id) ? "Tocca di nuovo per ristampare lo stesso" : "Ristampa"}</button>${
      apri === r.id && !no ? `<div class="quali" role="group" aria-label="Che cosa ristampare">${q(r, "etichette", "🏷️ Etichette")}${q(r, "foglio", "📄 Foglio")}${q(r, "tutto", "Entrambi")}</div>` : ""}</div>`).join("")}</div>${
      no ? `<p class="piede">${esc(no)}: si ristampa dal PC</p>` : ""}`;
  }
  // «Etichetta anagrafica» (nelle Richieste, sotto le «Richieste fatte»): quante — un tocco sul numero, da 1 a 10,
  // non un tocco per copia come sul PC —, dove (come una ristampa) e «Stampa N etichette». Sul PC è la stampa del
  // bottone del pannello: il «Stampa Bracciale» di quell'episodio, N copie in una stampa (comando `anagrafica`, col
  // suo numero e i 30 secondi di una ristampa). Com'è andata la dice la carta in testa; «non so» resta finché non la chiudi.
  const ANAG_MAX = 10;
  const ANAG_VECCHIO = "Il PC non sa ancora stampare l'etichetta anagrafica dal telefono: aggiorna PS Assist sul PC";
  const anagSi = () => !!(S.catalogo && S.catalogo.stampa && S.catalogo.stampa.anag);
  const anagTesto = (n) => `Stampa ${n} ${n === 1 ? "etichetta" : "etichette"}`;
  const anagRiga = () => `<button type="button" class="anagapri" data-a="anagapri">${em("🏷️")}Etichetta anagrafica</button>`;
  function foglioAnag(p) {
    const x = S.anag, occ = S.occupato.has("ana" + p.ep), no = !anagSi() ? ANAG_VECCHIO : stampaNo(staDi() ? doveDi(p.ep) : "qui");
    const nums = Array.from({ length: ANAG_MAX }, (_, i) => i + 1).map((k) => `<button type="button" role="radio" aria-checked="${k === x.n}" class="${k === x.n ? "on" : ""}" data-a="anagn" data-n="${k}"${occ ? " disabled" : ""}>${k}</button>`).join("");
    return `<div class="foglio" role="dialog" aria-modal="true" aria-label="Etichetta anagrafica"><button type="button" class="velo" data-a="anagchiudi" aria-label="Chiudi"></button>
      <div class="pannello" data-k="anag"><div class="capo"><b>Etichetta anagrafica · ${esc(p.breve || p.nome)}</b><button type="button" class="chiudi" data-a="anagchiudi">Chiudi</button></div>
      <div class="carta anag"><div class="anagn" role="radiogroup" aria-label="Quante etichette">${nums}</div>
      ${doveHtml(p)}${no ? `<p class="etierr">${esc(no)}</p>` : x.errore ? `<p class="etierr" role="alert">${esc(x.errore)}</p>` : ""}
      <button type="button" class="grande" data-a="anagstampa"${occ || no ? " disabled" : ""}>${occ ? "Stampo…" : anagTesto(x.n)}</button></div></div></div>`;
  }
  async function anagStampa(ep) {
    const k = "ana" + ep, x = S.anag;
    if (!x || x.ep !== ep || S.occupato.has(k) || !anagSi()) return;   // (un doppio tocco è un tocco solo)
    const n = x.n, dest = staDi() ? doveDi(ep) : "qui";
    if (!Number.isInteger(n) || n < 1 || n > ANAG_MAX || stampaNo(dest)) return;
    const oid = P.b64u(P.casuale(12)), id = "ana" + oid + "x", p = paziente(ep);
    if (gOffline()) {   // (3.98.5: nella coda del suo PC)
      const a = gMetti({ kind: "anagrafica", cmd: "anagrafica", ep, nome: (p && p.nome) || "", tempo: 60e3, dove: dest === "stazione" ? `in ${staDi()}` : "sul PC",
        cosa: n === 1 ? "Etichetta anagrafica" : `Etichetta anagrafica ×${n}`, args: { ep, n, oid, nato: Math.round(Date.now() + S.scarto), ...(staDi() ? { dest, ...(dest === "stazione" ? staArg() : {}) } : {}) } });
      if (a && S.anag === x) S.anag = null;
      return render();
    }
    S.occupato.add(k); x.errore = ""; render();
    // la carta del telefono finché il PC non dà la sua (che, arrivata, prende il posto di questa)
    const carta = (o) => ordineVisto({ id, ep, paziente: (p && p.nome) || "", n, ts: Date.now(), locale: true, fine: true, ...o });
    const nuovi = (d) => {
      if (S.ordini.has(id) && S.ordini.get(id).locale) S.ordini.delete(id);
      for (const o of (d && d.ordini) || []) {
        if (!S.ordini.has(o.id) || S.ordini.get(o.id).locale) ordineVisto(o.titolo ? o : { ...o, stato: "stampo", tono: "run", titolo: "Stampo",
          testo: n === 1 ? "Mando l'etichetta anagrafica al PC…" : `Mando ${n} etichette anagrafiche al PC…`, fine: false, ts: Date.now() });
      }
    };
    const forse = () => carta({ stato: "forse", tono: "warn", ...nonSoParti("l'etichetta anagrafica", true, true) });
    const fine = () => { if (S.anag === x) S.anag = null; window.scrollTo(0, 0); };
    const di = (t) => { if (S.anag === x) x.errore = t; else avviso(t, "err"); };
    try {
      const quando = Date.now();   // (come una ristampa: oltre 30 secondi dal tocco non parte più)
      nuovi(await chiedi("anagrafica", { ep, n, oid, nato: Math.round(quando + S.scarto), ...(staDi() ? { dest, ...(dest === "stazione" ? staArg() : {}) } : {}) }, 60e3, false, {
        rq: nuovoRq(), scade: quando + CODA_MAX,
        tardi: (r) => {
          if (r.ok) nuovi(r.dati);
          else if (r.incerto) forse();
          else carta({ stato: "no", tono: "err", titolo: "Etichetta anagrafica NON stampata", testo: r.errore || "" });
          render();
        } }));
      fine();
    } catch (e) {
      if (e.tempo || e.incerto) { forse(); fine(); }
      else di(/sconosciuto/i.test(e.message) ? ANAG_VECCHIO : e.message);
    }
    S.occupato.delete(k); render();
  }
  // Tornati sull'app: l'elenco e, sulla pagina di un paziente, i suoi esiti
  // (un referto arrivato intanto). Li chiede l'app da sé: non tengono aperta la sessione.
  function rileggi() {
    aggiornaLista(true, true).then(triageApertura);
    if (S.vista.nome === "paziente") caricaEsiti(S.vista.ep, true);
    if (S.vista.nome === "paziente" && S.scheda === "cartella" && !S.occupato.has("csalva" + S.vista.ep)) caricaCartella(S.vista.ep, true);
    // (la Terapia solo se già letta: senza, il PC aprirebbe la sua pagina senza un tocco — «Tocca per leggere la terapia»)
    if (S.vista.nome === "paziente" && S.scheda === "terapia" && !S.tf && S.terapie.get(S.vista.ep)) caricaTerapie(S.vista.ep, true);
    if (S.vista.nome === "registrazioni") caricaZip(true);
    if (S.vista.nome === "dispositivi") caricaDispositivi(true);   // (solo il PC attivo, nella sessione: nessuna presa nuova)
  }
  // «↻ Rileggi» (modo ""), o la lettura partita da sé (leggiDaSolo: «auto», «apri»). Quella da sé non
  // tiene aperta la sessione e non grida: se non riesce, una riga piccola lo dice e ↻ resta lì.
  async function aggiornaValori(ep, modo = "") {
    if (S.occupato.has("valori" + ep)) return;
    S.occupato.add("valori" + ep); S.legge.set(ep, { modo, dal: Date.now() }); S.nonLetti.delete(ep); render();
    try {
      const e = await chiedi("aggiornaValori", modo ? { ep, modo } : { ep }, ATTESA_VALORI, !!modo);
      esitiArrivati(nuovoEp(ep, e), e);
    } catch (e) { if (!modo) errore(e); else if (!e.offline) S.nonLetti.set(ep, e.message); }   // (rifiutata o caduta: una riga piccola; il PC dirà alla prossima risposta se riprovare)
    S.occupato.delete("valori" + ep); S.legge.delete(ep); render();
  }
  // Un referto PDF salvato sul PC: arriva a pezzi dalla stessa sessione
  // cifrata, si ricompone e si controlla; poi il visore del telefono lo apre
  // da un blob. Mai da un indirizzo di rete: il blob si revoca quando la
  // finestra si chiude, a ogni nuovo PDF, uscendo. Aperto, resta nella copia
  // (3.95, decisione del medico: fileScrivi, cifrato, 12 ore) e la volta dopo si apre da lì.
  const PDF_MAX = 15e6;
  const PEZZO_B64 = 4 * 130000;      // caratteri base64 in un pezzo, nei due versi (sotto il tetto del ripetitore)
  // Un pezzo di un PDF che viaggia: se la rete cade, si riprende da questo
  // pezzo (non da capo) appena torna; oltre `fine` si lascia perdere, e lo si dice.
  const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
  async function pezzo(fai, fine, tardi) {
    for (;;) {
      try { return await fai(); } catch (e) {
        if (!(e.tempo || e.offline || e.nonInviata) || !S.canale) throw e;
        if (Date.now() >= fine) throw Object.assign(new Error(tardi), { tempo: !!e.tempo || !!e.inviata });
        while (!pronto() && S.canale && Date.now() < fine) await pausa(400);
      }
    }
  }
  function chiudiPdf() {
    if (!pdfAperto) return;
    clearInterval(pdfAperto.t);
    try { URL.revokeObjectURL(pdfAperto.url); } catch { /* già via */ }
    // (3.87) e la sua finestra: finita la sessione, il referto non resta sullo schermo
    try { if (pdfAperto.w && !pdfAperto.w.closed) pdfAperto.w.close(); } catch { /* già chiusa */ }
    pdfAperto = null;
  }
  async function apriPdf(ep, id, misura) {
    if (misura > PDF_MAX) { avviso("PDF troppo grande: aprilo sul PC", "err"); return; }
    if (S.occupato.has("pdf" + id)) return;
    // la finestra si apre subito, dentro il tocco: dopo l'attesa iOS non la lascerebbe aprire
    const w = window.open("", "_blank");
    if (!w) { avviso("Consenti i popup per aprire il PDF", "err"); return; }
    S.occupato.add("pdf" + id); render();
    try {
      // (3.95) aperto prima, sta nella copia: da lì, subito — con o senza PC (un PDF di un referto non cambia)
      const pc = S.coppia && S.coppia.id, c = pc ? await fileLeggi(pc, ep, "p", id) : null;
      if (c && String.fromCharCode(...c.bytes.subarray(0, 4)) === "%PDF") {
        chiudiPdf();
        const url = URL.createObjectURL(new Blob([c.bytes], { type: "application/pdf" }));
        pdfAperto = { url, w, t: setInterval(() => { if (w.closed) chiudiPdf(); }, 1500) };
        w.location.href = url;
        avviso(`PDF: copia delle ${hhmm(c.ts)}, sul telefono`);
        S.occupato.delete("pdf" + id); render();
        return;
      }
      const parti = [];
      let n = 1, size = 0, tot = 0;
      const entro = Date.now() + 120e3 + perRete(misura * 4 / 3);
      for (let i = 0; i < n; i++) {
        const d = await pezzo(() => chiedi("pdf", { ep, ref: id, i }, 40e3 + perRete(PEZZO_B64), false, { grosso: PEZZO_B64 }), entro, "PDF non arrivato: la rete è troppo lenta, riprova");
        if (!d || d.i !== i || typeof d.b !== "string" || !Number.isSafeInteger(d.n) || d.n < 1 || d.n > 64 || !Number.isSafeInteger(d.size) || d.size < 1 || d.size > PDF_MAX
          || (i && (d.n !== n || d.size !== size))) throw new Error("PDF non arrivato bene: riprova");
        if (!i) { n = d.n; size = d.size; }
        const bin = atob(d.b), u = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
        tot += u.length; parti.push(u);
      }
      if (tot !== size || String.fromCharCode(...parti[0].subarray(0, 4)) !== "%PDF") throw new Error("PDF non arrivato bene: riprova");
      chiudiPdf();
      const url = URL.createObjectURL(new Blob(parti, { type: "application/pdf" }));
      pdfAperto = { url, w, t: setInterval(() => { if (w.closed) chiudiPdf(); }, 1500) };
      w.location.href = url;
      // (3.95) aperto: nella copia (i byte come sono arrivati)
      if (pc) { const tutto = new Uint8Array(tot); let o = 0; for (const u of parti) { tutto.set(u, o); o += u.length; } fileScrivi(pc, ep, "p", id, tutto); }
    } catch (e) {
      try { w.close(); } catch { /* ignore */ }
      errore(e);
    }
    S.occupato.delete("pdf" + id); render();
  }
  window.addEventListener("pagehide", chiudiPdf);
  // «Vedi» (Esiti): la prima immagine di uno studio, copiata dallo schermo del PC — il PC apre il suo
  // visualizzatore col link della pagina, copia quello che disegna e chiude la finestra. Il telefono non sa
  // l'indirizzo né il numero dello studio: manda il gettone che il PC ha dato con gli esiti (`immagini`).
  // L'immagine arriva a pezzi come un referto PDF; vista, resta nella copia (3.95: fileScrivi, cifrata, 12 ore — mai il gettone) e la volta
  // dopo si apre da lì, anche senza PC; «Ricopia» la rifà. Una richiesta alla volta: un doppio tocco è un tocco.
  const IMM_MAX = 3 * 1024 * 1024;   // come il PC (immagine-sw.js, PONTE_IMM_BYTE)
  const IMM_ATTESA = 150e3;          // il PC: la pagina del paziente (25 s), il visualizzatore (al più 40 s), l'attesa della quiete al PC prima della riserva (al più 45 s), e la rete
  const IMM_VECCHIO = "Il PC non sa ancora mandare le immagini al telefono: aggiorna PS Assist sul PC";
  // Le misure di un JPEG (il suo SOF), o null; e se NON è una lastra: oltre 5:1, o il lato corto sotto 200 px
  // (come il PC, PONTE_IMM_LASTRA). Una striscia — mandata da un PC di prima, o tenuta nella copia — non si mostra.
  const IMM_DIETRO = "La lastra non si è lasciata copiare";
  function jpegMisure(u) {
    for (let i = 2; i + 9 < u.length;) {
      if (u[i] !== 0xff) return null;
      const m = u[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (u[i + 5] << 8) | u[i + 6], w: (u[i + 7] << 8) | u[i + 8] };
      i += 2 + ((u[i + 2] << 8) | u[i + 3]);
    }
    return null;
  }
  const nonLastra = (u) => { const m = immMisure(u); return !!m && m.w > 0 && m.h > 0 && (Math.max(m.w, m.h) > 5 * Math.min(m.w, m.h) || Math.min(m.w, m.h) < 200); };
  // (3.98.2) Il formato dai primi byte — JPEG (FF D8 FF) o PNG —, le misure dall'intestazione (il SOF, l'IHDR), e
  // se finisce come deve (FF D9, il blocco IEND): quello che il telefono ricompone si confronta con quello che il PC
  // dice di aver mandato (`tipo`, `w`, `h`, `size`).
  const IMM_TIPI = { "image/jpeg": "JPEG", "image/png": "PNG" };
  const PNG_SEGNO = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  function immTipo(u) {
    if (u && u.length > 3 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) return "image/jpeg";
    if (u && u.length > 24 && PNG_SEGNO.every((b, i) => u[i] === b)) return "image/png";
    return "";
  }
  function immMisure(u, tipo = immTipo(u)) {
    if (tipo === "image/jpeg") return jpegMisure(u);
    if (tipo === "image/png" && String.fromCharCode(u[12], u[13], u[14], u[15]) === "IHDR") {
      const r = (i) => ((u[i] << 24) | (u[i + 1] << 16) | (u[i + 2] << 8) | u[i + 3]) >>> 0;
      return { w: r(16), h: r(20) };
    }
    return null;
  }
  function immIntera(u, tipo) {
    let n = u.length;
    while (n > 2 && u.length - n < 16 && u[n - 1] === 0) n--;   // (qualche zero dopo la fine: va bene)
    if (tipo === "image/jpeg") return n > 4 && u[n - 2] === 0xff && u[n - 1] === 0xd9;
    if (tipo === "image/png") return n > 12 && String.fromCharCode(u[n - 8], u[n - 7], u[n - 6], u[n - 5]) === "IEND";
    return false;
  }
  const immB64 = (u) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  // «1100×835 · 212 KB · JPEG»: la riga sotto l'immagine (e nei due stati che non la mostrano), soli numeri
  const immKB = (b) => `${Math.max(1, Math.round(b / 1024))} KB`;
  const immFattiTesto = (f) => !f ? "" : [f.w > 0 && f.h > 0 ? `${f.w}×${f.h}` : "", f.size > 0 ? immKB(f.size) : "", IMM_TIPI[f.tipo] || ""].filter(Boolean).join(" · ");
  // (3.98.2) L'immagine si apre PRIMA di mostrarla: un <img> suo, decodificato (decode, o load/error), con misure
  // sane e uguali a quelle dell'intestazione. { img, w, h } o null — mai un'immagine rotta sullo schermo (il riquadro
  // nero col titolo dell'esame, 3.97). L'indirizzo è un data: — la pagina del telefono (Worker, intestazioniApp)
  // permette `img-src 'self' data:` e NON blob: — fatto una volta per immagine, e l'<img> resta lo stesso finché
  // il foglio è aperto: un ridisegno lo rimette al suo posto (immMetti), non lo rifà.
  const IMM_LATO_MAX = 8192, IMM_APRI_MS = 15e3;
  function immApri(src, attese, titolo = "") {
    return new Promise((fine) => {
      let fatto = false;
      const img = new Image();
      const esci = (ok) => {
        if (fatto) return;
        fatto = true; clearTimeout(t);
        const w = img.naturalWidth, h = img.naturalHeight;
        const va = ok && w > 0 && h > 0 && Math.max(w, h) <= IMM_LATO_MAX && !(attese && attese.w > 0 && attese.h > 0 && (w !== attese.w || h !== attese.h));
        if (!va) { try { img.removeAttribute("src"); } catch { /* niente */ } }
        fine(va ? { img, w, h } : null);
      };
      const t = setTimeout(() => esci(false), IMM_APRI_MS);
      img.alt = titolo; img.draggable = false;
      try { img.decoding = "async"; } catch { /* un browser che non lo conosce */ }
      if (typeof img.decode === "function") { img.src = src; img.decode().then(() => esci(true), () => esci(false)); }
      else { img.onload = () => esci(true); img.onerror = () => esci(false); img.src = src; }
    });
  }
  // Il foglio ridisegnato (render): l'<img> già aperto torna nella sua cornice, con lo zoom di adesso.
  function immMetti(radice) {
    const x = S.imm, v = x && x.img && x.stato === "pronta" && radice && radice.querySelector ? radice.querySelector(".immvista[data-imm]") : null;
    if (!v) return;
    const z = x.z;
    x.img.style.transform = `translate(${z.x}px, ${z.y}px) scale(${z.s})`;
    if (x.img.parentNode !== v) v.appendChild(x.img);
  }
  // Un'immagine che non si mostra: «incompleta» (meno byte, un altro formato, altre misure di quelle che il PC ha
  // detto, o senza la sua fine) o «nonapre» (il telefono non la decodifica). Mai tenuta nella copia.
  const IMM_ROTTA = { incompleta: "Immagine arrivata incompleta", nonapre: "Il PC ha mandato un'immagine che il telefono non riesce ad aprire" };
  const immRotta = (rotta, fatti) => Object.assign(new Error(IMM_ROTTA[rotta]), { rotta, fatti });
  // I passi che il PC dice mentre lavora (3.95.4: `rq` è quello del nostro «Vedi»; senza, un PC di prima)
  const IMM_PASSI = { apro: "Apro il visualizzatore sul PC…", carica: "Il visualizzatore carica lo studio…", aspetto: "Aspetto che la lastra sia disegnata…",
    copio: "Copio la lastra…", davanti: "Riprovo mostrando la finestra sul PC…",
    quiete: "Mostro la finestra sul PC appena nessuno lo usa…", scarico: "Invio al telefono…" };
  // L'attesa, in tre stati: «lavora» (un segno di vita del PC negli ultimi IMM_VIVO — la barra si muove), «muto»
  // (collegati, ma niente dal PC da più di IMM_MUTO: «Il PC non dà notizie da N s»), «persa» (la presa è giù o il
  // telefono è senza rete: «Connessione persa: riprendo appena torna» — la domanda resta in attesa e torna da sola
  // col suo numero: il PC non la rifà, risponde com'è andata). «muto» solo con un PC che manda i passi (`passi`).
  const IMM_VIVO = 5e3, IMM_MUTO = 8e3, IMM_TORNATA = 4e3;
  function immAttesa(x, ora = Date.now()) {
    if (!pronto()) return "persa";
    if (x.passi && x.stato !== "scarico" && ora - (x.vivo || x.inizio || ora) > IMM_MUTO) return "muto";
    return "lavora";
  }
  // Un passo dal PC: solo quelli del nostro «Vedi» (lo stesso `rq`); ogni passo è anche un segno di vita.
  // (un PC di prima: senza `rq`, «aspetto» e «davanti» come allora)
  function immEvento(d) {
    const x = S.imm;
    if (!x || !S.occupato.has("imm") || d.evento !== "immagine") return;
    if (d.rq == null) {
      if (d.fase === "aspetto" && x.stato === "apro") { x.stato = "aspetto"; render(); }
      if (d.fase === "davanti" && ["apro", "aspetto"].includes(x.stato)) { x.stato = "davanti"; render(); }
      return;
    }
    if (d.rq !== x.rq || x.stato === "scarico" || x.stato === "pronta" || x.stato === "errore") return;
    x.vivo = Date.now();
    if (Object.prototype.hasOwnProperty.call(IMM_PASSI, d.fase) && d.fase !== "scarico" && d.fase !== x.stato) { x.stato = d.fase; render(); }
  }
  // «Annulla»: l'attesa finisce qui (la domanda in sospeso si chiude: il foglio si libera), e il PC chiude la
  // finestra e smette (`immagineAnnulla`, col numero del nostro «Vedi»: `di`). Un PC di prima non lo conosce: il
  // suo «Vedi» finisce da sé, e quello che arriva si butta. `rifai`: «Riprova» — appena chiusa, di nuovo.
  // (in attesa: dal tocco a «Vedi» fino al JPEG pronto — non mentre arrivano i pezzi, che chiede il telefono)
  const immInAttesa = (x) => !!x && S.occupato.has("imm") && !["scarico", "pronta", "errore"].includes(x.stato);
  function immFerma(x) {
    if (!immInAttesa(x) || !x.rq) return;
    chiedi("immagineAnnulla", { di: x.rq }, 15e3, true).catch(() => {});
    for (const [id, a] of S.attese) if (a.msg && a.msg.rq === x.rq) { clearTimeout(a.t); S.attese.delete(id); a.no(Object.assign(new Error("Annullata"), { annullata: true })); }
  }
  function immAnnulla(chiudi = true) {
    const x = S.imm;
    if (chiudi) { immChiudi(); return; }   // (immChiudi, in attesa, ferma anche il PC)
    if (!immInAttesa(x)) return;
    immFerma(x);
    x.rifai = true;
  }
  // Ogni secondo, col foglio in attesa: i secondi si aggiornano lì, e se lo stato cambia (lavora → muto → persa →
  // tornata) il foglio si ridisegna.
  function immBatti() {
    const x = S.imm;
    if (!x || !S.occupato.has("imm") || x.stato === "pronta" || x.stato === "errore") return;
    const st = immAttesa(x), ora = Date.now();
    if (x.stPrima === "persa" && st !== "persa") x.tornata = ora;
    const fermo = st === "lavora" && x.passi && ora - (x.vivo || x.inizio) > IMM_VIVO;
    const chiave = `${st}|${fermo}|${x.tornata && ora - x.tornata < IMM_TORNATA ? 1 : 0}`;
    if (chiave !== x.stChiave) { render(); return; }
    const sec = document.getElementById("immsec"), muto = document.getElementById("immmuto");
    if (sec) sec.textContent = `${Math.max(0, Math.round((ora - x.inizio) / 1000))} s`;
    if (muto) muto.textContent = `Il PC non risponde da ${Math.round((ora - (x.vivo || x.inizio)) / 1000)} s`;
  }
  // la zona d'attesa del foglio: il passo (o perché si aspetta), i secondi, la barra, «Annulla» (e «Riprova» col PC muto)
  function immAttesaHtml(x, ora = Date.now()) {
    const st = immAttesa(x, ora), sec = Math.max(0, Math.round((ora - (x.inizio || ora)) / 1000));
    const fermo = st === "lavora" && x.passi && ora - (x.vivo || x.inizio) > IMM_VIVO, tornata = !!x.tornata && ora - x.tornata < IMM_TORNATA;
    x.stPrima = st; x.stChiave = `${st}|${fermo}|${tornata ? 1 : 0}`;
    const kb = x.stato === "scarico" && x.size ? ` · ${Math.max(1, Math.round(x.size / 1024))} KB` : "";
    const testo = st === "persa" ? `<b>Connessione persa · riprendo da solo appena torna</b>`
      : st === "muto" ? `<b id="immmuto">Il PC non risponde da ${Math.round((ora - (x.vivo || x.inizio)) / 1000)} s</b>`
      : `<b>${esc((IMM_PASSI[x.stato] || IMM_PASSI.apro) + kb)}</b>${tornata ? `<small class="immtornata">Connessione tornata: riprendo l'attesa</small>` : ""}`;
    // («Annulla» sta in testata, al posto di «Chiudi»: qui solo «Riprova» col PC muto)
    return `<div class="immattesa ${st}${fermo ? " fermo" : ""}"><div class="immbarra" aria-hidden="true"><i></i></div>
      <p class="immpassoat" role="status" aria-live="polite">${testo}</p><p class="immsecbox">${st === "muto" ? "" : `<span id="immsec">${sec} s</span>`}</p>
      <div class="immazioni">${st === "muto" ? `<button type="button" class="btnmini pri" data-a="immrifai">Riprova</button>` : ""}</div></div>`;
  }
  // Il titolo del foglio: l'etichetta corta di ogni esame — senza il numero del catalogo davanti («69-35 ») né il
  // codice fra parentesi in fondo («(A6979)»), come shortLabel sul PC.
  const immTitolo = (t) => String(t || "").split(";").map((y) => y.replace(/^\s*\d+-\d+\s+/, "").replace(/\s*\([\w./-]*\)\s*$/, "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" · ");
  // (3.95: senza la risposta del PC, quelle della copia che il telefono ha già visto — `copia`, con `cid`, senza gettone)
  const immDi = (ep) => {
    const e = S.esiti.get(ep) || (() => { const c = copiaDi(ep); return c ? copiaDaMostrare(c, ep) : null; })();
    return e && Array.isArray(e.immagini) ? e.immagini.filter((x) => x && ((typeof x.tok === "string" && /^[\w-]{16}$/.test(x.tok)) || (x.copia === true && typeof x.cid === "string" && x.cid))) : [];
  };
  // (spento mentre un altro «Vedi» aspetta il PC: lo dice)
  const vediHtml = (x, cls = "btnmini", testo = "Vedi") => `<button type="button" class="${cls}" data-a="vedi" data-tok="${esc(x.tok || "")}" data-cid="${esc(x.cid || cidImm(x))}"${
    S.occupato.has("imm") ? " disabled" : ""}>${esc(S.occupato.has("imm") ? "Un'altra lastra in corso…" : testo)}</button>`;
  // Una sola uscita: «Annulla» in testata, il tocco sul velo, un altro paziente o un'altra scheda (render), la
  // sessione che finisce — in attesa fermano anche il PC (immFerma: chiude il visualizzatore e smette).
  function immChiudi(ridisegna = true) {
    const x = S.imm;
    immFerma(x);
    S.imm = null;
    if (x) x.img = null;   // (l'<img> e il suo data: vanno col foglio)
    if (ridisegna) render();
  }
  function vediApri(ep, tok, cid = "") {
    if (S.occupato.has("imm")) return;   // (un doppio tocco, o un'altra in corso: una sola)
    const x = immDi(ep).find((y) => (tok ? y.tok === tok : !!cid && (y.cid || cidImm(y)) === cid));
    if (!x) return;
    immChiudi(false);
    // (l'ora della richiesta e se è refertata: sotto il titolo, sempre — una radiografia non refertata lo dice)
    S.imm = { ep, tok: x.tok || "", cid: x.cid || cidImm(x), copia: 0, titolo: immTitolo(x.titolo) || "Immagini", esame: typeof x.quando === "string" ? x.quando : "", attesa: !!x.attesa,
      passi: x.passi === 1, stato: "apro", errore: "", img: null, info: null, rotta: "", fatti: "", z: { s: 1, x: 0, y: 0 } };
    immCarica(S.imm);
  }
  // (`nuova`: «Ricopia» — il PC rifà la copia dallo schermo, anche se ne ha una di meno di 2 ore)
  // (`davanti`: «Riprova mostrando la finestra sul PC» — il PC porta davanti il visualizzatore per quel giro)
  async function immCarica(x, nuova = false, davanti = false) {
    if (S.occupato.has("imm") || S.imm !== x) return;
    x.img = null; x.info = null; x.rotta = ""; x.fatti = ""; x.z = { s: 1, x: 0, y: 0 };
    S.occupato.add("imm"); x.stato = "apro"; x.errore = ""; x.pezzo = false; x.pezzoDavanti = false; x.quando = 0; x.copia = 0; x.size = 0;
    x.inizio = Date.now(); x.vivo = 0; x.tornata = 0; x.rifai = false; x.rq = ""; render();
    const qui = () => S.imm === x;   // (chiuso intanto: quello che arriva si butta)
    const pc = S.coppia && S.coppia.id;
    try {
      // (3.95) già vista, sta nella copia: da lì, subito, con o senza PC — «Ricopia» la rifà dal PC
      // (3.98.2) solo se si apre davvero: una copia che non si apre (o una striscia) va via dal telefono, e si chiede al PC
      if (!nuova && pc) {
        const c = await fileLeggi(pc, x.ep, "i", x.cid);
        if (!qui()) return;
        if (c && c.bytes) {
          const tipo = immTipo(c.bytes), m = tipo ? immMisure(c.bytes, tipo) : null;
          const a = m && immIntera(c.bytes, tipo) && !nonLastra(c.bytes) ? await immApri(`data:${tipo};base64,${immB64(c.bytes)}`, m, x.titolo) : null;
          if (!qui()) return;
          if (a) {
            x.img = a.img; x.info = { w: a.w, h: a.h, size: c.bytes.length, tipo };
            x.quando = c.q || c.ts; x.copia = c.ts; x.stato = "pronta";
            return;
          }
          fileTogli((k) => k === fileId(pc, x.ep, "i", x.cid));
          if (!x.tok) throw immRotta("nonapre", `copia sul telefono · ${immFattiTesto({ ...(m || {}), size: c.bytes.length, tipo })} · tolta`);
        }
      }
      if (!x.tok) throw new Error("Questa radiografia non è nella copia del telefono: riapri gli esiti col PC collegato");
      const quando = Date.now();
      x.rq = nuovoRq();   // (il numero del nostro «Vedi»: i passi del PC lo portano, e «Annulla» lo nomina)
      const d = await chiedi("immagine", { ep: x.ep, tok: x.tok, nato: Math.round(quando + S.scarto), ...(nuova ? { nuova: true } : {}), ...(davanti ? { davanti: true } : {}) }, IMM_ATTESA, false, { rq: x.rq, scade: quando + CODA_MAX });
      if (!qui()) return;
      if (!d || !Number.isSafeInteger(d.size) || d.size < 1 || !Number.isSafeInteger(d.n) || d.n < 1 || d.n > 16) throw new Error("Immagine non arrivata bene: riprova");
      if (d.size > IMM_MAX) throw new Error("Immagine troppo grande");
      // (le misure che il PC dice: una striscia non si scarica nemmeno)
      if (d.w > 0 && d.h > 0 && (Math.max(d.w, d.h) > 5 * Math.min(d.w, d.h) || Math.min(d.w, d.h) < 200)) throw Object.assign(new Error(IMM_DIETRO), { dati: { pezzo: true } });
      x.stato = "scarico"; x.size = d.size; render();
      const parti = [], entro = Date.now() + 60e3 + perRete(d.size * 4 / 3);
      let tot = 0;
      for (let i = 0; i < d.n; i++) {
        const p = await pezzo(() => chiedi("immaginePezzo", { i }, 40e3 + perRete(PEZZO_B64), false, { grosso: PEZZO_B64 }), entro, "Immagine non arrivata: la rete è troppo lenta, riprova");
        if (!qui()) return;
        if (!p || p.i !== i || typeof p.b !== "string" || p.n !== d.n || p.size !== d.size) throw new Error("Immagine non arrivata bene: riprova");
        let bin;
        try { bin = atob(p.b); } catch { throw immRotta("incompleta", `pezzo ${i + 1} di ${d.n} illeggibile`); }
        const u = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
        tot += u.length; parti.push(u);
      }
      const tutto = new Uint8Array(tot);
      { let o = 0; for (const u of parti) { tutto.set(u, o); o += u.length; } }
      // (3.98.2) quello che è arrivato contro quello che il PC ha detto: i byte, il formato, le misure, la fine
      const detto = { w: d.w > 0 ? d.w : 0, h: d.h > 0 ? d.h : 0, size: d.size, tipo: IMM_TIPI[d.tipo] ? d.tipo : "" };
      const tipo = immTipo(tutto), m = tipo ? immMisure(tutto, tipo) : null;
      const visto = { ...(m || {}), size: tot, tipo };
      if (tot !== d.size || (detto.tipo && detto.tipo !== tipo) || (tipo && !immIntera(tutto, tipo))
        || (m && detto.w && (m.w !== detto.w || m.h !== detto.h))) throw immRotta("incompleta", `arrivati ${immFattiTesto(visto)} · il PC diceva ${immFattiTesto(detto)}${tipo && !immIntera(tutto, tipo) ? " · manca la fine" : ""}`);
      if (!tipo || !m || !(m.w > 0 && m.h > 0)) throw immRotta("nonapre", `${immKB(tot)} · formato sconosciuto`);
      // (una striscia da un PC di prima: non si mostra né si tiene, e si offre di mostrare la finestra sul PC)
      if (nonLastra(tutto)) throw Object.assign(new Error(IMM_DIETRO), { dati: { pezzo: true } });
      const a = await immApri(`data:${tipo};base64,${immB64(tutto)}`, m, x.titolo);
      if (!qui()) return;
      if (!a) throw immRotta("nonapre", `${immFattiTesto(visto)} · non si apre sul telefono`);
      x.img = a.img; x.info = { w: a.w, h: a.h, size: tot, tipo };
      // quando il PC l'ha copiata (l'ora del PC, riportata a quella del telefono); un PC che non lo dice: adesso
      x.quando = Number.isFinite(d.quando) && d.quando > 0 ? d.quando - (S.scarto || 0) : Date.now();
      x.stato = "pronta";
      // (3.95) vista: nella copia (i byte come sono arrivati) — solo un'immagine che si è aperta
      if (pc) fileScrivi(pc, x.ep, "i", x.cid, tutto, { q: x.quando });
    } catch (e) {
      if (qui() && e && e.annullata) { x.stato = "errore"; x.errore = "Annullata"; }
      else if (qui()) {
        x.stato = "errore";
        x.rotta = (e && e.rotta) || ""; x.fatti = (e && e.fatti) || "";   // (3.98.2: incompleta, o non si apre)
        x.pezzo = !!(e.dati && e.dati.pezzo);   // (il PC: non è venuta una lastra)
        x.pezzoDavanti = !!(e.dati && e.dati.pezzo && e.dati.davanti);   // (…nemmeno con la finestra davanti)
        x.errore = /sconosciuto/i.test(e.message) ? IMM_VECCHIO
          : e.incerto ? "Il PC si è riavviato mentre apriva l'immagine: riprova"
          : e.tempo ? "Il PC non ha risposto in tempo: riprova" : e.message || "Immagine non arrivata: riprova";
      }
    } finally {
      S.occupato.delete("imm");
      render();
      if (x.rifai && S.imm === x) { x.rifai = false; immCarica(x, nuova, davanti); }   // («Riprova» col PC muto: di nuovo)
    }
  }
  // L'errore, nello stesso riquadro dell'attesa e coi bottoni allo stesso posto (il foglio non salta). «A pezzo» con la
  // finestra nascosta: «Mostra sul PC e riprova» (davanti) davanti a tutto; già provata davanti: solo «Riprova».
  function immErroreHtml(x) {
    // (3.98.2) l'immagine è arrivata ma non si mostra: la frase, i fatti (cosa è arrivato, cosa diceva il PC) e «Ricopia»
    if (x.rotta) {
      return `<div class="immattesa errore rotta"><div class="immbarra" aria-hidden="true"></div>
      <p class="immpassoat" role="alert"><b>${esc(IMM_ROTTA[x.rotta] || x.errore)}</b></p><p class="immsecbox immfatti">${esc(x.fatti)}</p>
      <div class="immazioni">${x.tok ? `<button type="button" class="btnmini pri" data-a="immricopia">Ricopia</button>` : `<small class="immnota">Riapri gli esiti col PC collegato per ricopiarla</small>`}</div></div>`;
    }
    const testo = !x.pezzo ? x.errore : x.pezzoDavanti ? "La lastra non si è lasciata copiare, nemmeno mostrandola sul PC." : "Con la finestra nascosta la lastra non si copia.";
    const bot = x.pezzo && !x.pezzoDavanti
      ? `<button type="button" class="btnmini pri" data-a="immdavanti">Mostra sul PC e riprova</button><button type="button" class="btnmini" data-a="immriprova">Riprova</button>`
      : `<button type="button" class="btnmini pri" data-a="immriprova">Riprova</button>`;
    return `<div class="immattesa errore"><div class="immbarra" aria-hidden="true"></div>
      <p class="immpassoat" role="alert"><b>${esc(testo)}</b></p><p class="immsecbox"></p><div class="immazioni">${bot}</div></div>`;
  }
  function foglioImm(p) {
    const x = S.imm;
    // (3.98.2) la cornice soltanto: l'<img> già aperto lo rimette render (immMetti) — mai rifatto da un ridisegno
    const corpo = x.stato === "pronta" && x.img
      ? `<div class="immvista" data-imm="1"></div>
        <p class="immnota immfatti">${esc(immFattiTesto(x.info))}</p>
        ${x.copia ? `<p class="immnota copiat" role="status"><b>Copia delle ${esc(hhmm(x.copia))}</b>, sul telefono</p>` : ""}
        <p class="immnota">Copiata dal PC ${esc(alle(x.quando || Date.now()))}${x.tok ? ` · <button type="button" class="btnmini" data-a="immricopia"${S.occupato.has("imm") ? " disabled" : ""}>Ricopia</button>` : ""}</p>
        <p class="immnota">Copia dallo schermo del PC: la prima immagine dello studio. Non per la diagnosi.</p>`
      : x.stato === "errore" ? immErroreHtml(x)
        : immAttesaHtml(x);
    return `<div class="foglio imm" role="dialog" aria-modal="true" aria-label="Immagine"><button type="button" class="velo" data-a="immchiudi" aria-label="Chiudi"></button>
      <div class="pannello" data-k="imm"><div class="capo"><b>${esc(p.breve || p.nome)} · ${esc(x.titolo)}</b>${immInAttesa(x)
        ? `<button type="button" class="chiudi" data-a="immannulla">Annulla</button>` : `<button type="button" class="chiudi" data-a="immchiudi">Chiudi</button>`}</div>${
        x.esame || x.attesa ? `<p class="immnota immesame">${x.esame ? `Richiesta ${esc(x.esame)}` : ""}${x.esame && x.attesa ? " · " : ""}${x.attesa ? "<b>non ancora refertata</b>" : ""}</p>` : ""}${corpo}</div></div>`;
  }
  // «Stampa un PDF» (⋯): il file scelto va al PC a pezzi, dentro la stessa
  // sessione cifrata (come i referti, al contrario); il PC lo ricompone, lo
  // controlla e lo stampa sull'A4 senza dialogo, una volta sola per richiesta
  // (`rid`). Qui si dice com'è andata, con le parole del PC.
  const $pdf = document.getElementById("pdfin");
  const PEZZO = PEZZO_B64 / 4 * 3;   // byte per messaggio (≈ 520 KB in base64)
  const ATTESA_STAMPA = 130e3;       // il PC aspetta la stampante fino a 110 secondi
  const b64 = (u) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  async function stampaPdf(file) {
    if (!file || (S.stampa && !S.stampa.fine)) return;
    // (3.98.5) il PC non risponde: il PDF, cifrato, nella coda del suo PC — parte da solo se il PC torna entro 10 minuti
    if (gOffline()) {
      if (!S.coppia) return;
      if (file.size > PDF_MAX) { S.stampa = { tono: "err", titolo: "PDF troppo grande: oltre 15 MB", testo: "", fine: true, ts: Date.now() }; return render(); }
      const u = new Uint8Array(await file.arrayBuffer());
      if (String.fromCharCode(...u.subarray(0, 4)) !== "%PDF") { S.stampa = { tono: "err", titolo: "Non è un PDF", testo: "", fine: true, ts: Date.now() }; return render(); }
      const dove = doveTel(), id = nuovoRq();
      try { await gFileScrivi(S.coppia.id, id, u); } catch { S.stampa = { tono: "err", titolo: "PDF NON stampato", testo: "senza il PC non si può tenere qui: riprova col PC collegato", fine: true, ts: Date.now() }; return render(); }
      gMetti({ kind: "stampa", cmd: "stampa", id, file: true, size: u.length, tempo: ATTESA_STAMPA, dove: dove === "stazione" ? `in ${staDi() || "Infermeria"}` : "sul PC",
        cosa: `Stampa PDF: ${String(file.name || "documento").slice(0, 40)}`, args: { rid: P.b64u(P.casuale(12)), ...(dove === "stazione" ? { dest: "stazione", ...staArg() } : {}) } });
      return;
    }
    if (!S.canale) return;
    // dove: la stampante del telefono (l'ultima scelta in «Stampa: PC · Infermeria»): il PC, o la stazione di stampa collegata
    const dove = doveTel(), sta = staDi() || "Infermeria";
    const fine = (tono, titolo, testo = "") => { S.stampa = { tono, titolo, testo, fine: true, ts: Date.now() }; render(); };
    if (file.size > PDF_MAX) return fine("err", "PDF troppo grande: oltre 15 MB");
    S.stampa = { tono: "run", titolo: "Invio…", testo: "", fine: false, ts: Date.now() };
    const u = new Uint8Array(await file.arrayBuffer());
    if (String.fromCharCode(...u.subarray(0, 4)) !== "%PDF") return fine("err", "Non è un PDF");
    render();
    const rid = P.b64u(P.casuale(12)), n = Math.max(1, Math.ceil(u.length / PEZZO));
    // ogni pezzo col suo numero (rid-i): rimandato dopo una presa caduta, il PC non lo prende due volte
    const entro = Date.now() + ATTESA_STAMPA + 120e3 + perRete(u.length * 4 / 3);
    let ultimo = false;   // l'ultimo pezzo è partito: da lì il PC può stampare
    try {
      let d = null;
      for (let i = 0; i < n && !(d && d.fine); i++) {
        ultimo = i === n - 1;
        S.stampa.titolo = i === n - 1 ? (dove === "stazione" ? `Stampo in ${sta}…` : "Stampo sul PC…") : `Invio… ${Math.round(i / n * 100)}%`; render();
        const b = b64(u.subarray(i * PEZZO, (i + 1) * PEZZO));
        d = await pezzo(() => chiedi("stampa", { rid, i, n, size: u.length, b, ...(dove === "stazione" ? { dest: "stazione", ...staArg() } : {}) }, (i === n - 1 ? ATTESA_STAMPA : 40e3) + perRete(b.length), false, { rq: `${rid}-${i}` }),
          entro, "Il PC non ha risposto in tempo");
      }
      fine(d.tono || "warn", d.titolo || "Mandato al PC", d.testo);
    } catch (e) {
      if (!S.canale) { S.stampa = null; return; }
      if (e.tempo && ultimo) fine("warn", nonSoParti("la stampa", true, true).titolo, nonSoParti("la stampa", true, true).testo);
      else if (e.tempo || e.nonInviata) fine("err", "PDF NON stampato", "la rete non ha retto: riprova");
      else fine("err", e.message);
    }
  }
  $pdf.addEventListener("change", () => { const f = $pdf.files[0]; $pdf.value = ""; stampaPdf(f); });
  // «🖨️» accanto a un referto PDF (Esiti): lo stampa il PC, dalla SUA copia salvata
  // (niente passa dal telefono), sulla stampante predefinita del telefono. Una carta
  // sola con «Stampa PDF»: una stampa alla volta. Il numero (`rid`) è della stampa:
  // rimandato dopo una presa caduta, il PC la fa una volta sola.
  async function stampaReferto(ep, ref) {
    if (!ref || (S.stampa && !S.stampa.fine)) return;
    if (gOffline()) {   // (3.98.5: nella coda del suo PC)
      const dove = doveTel(), r = ((S.esiti.get(ep) || (S.copie.get(ep) || {}).e || {}).referti || []).find((x) => x.id === ref);
      gMetti({ kind: "stampaReferto", cmd: "stampaReferto", ep, nome: (paziente(ep) || {}).nome || "", tempo: ATTESA_STAMPA, dove: dove === "stazione" ? `in ${staDi() || "Infermeria"}` : "sul PC",
        cosa: `Stampa referto${r && r.titolo ? `: ${String(r.titolo).slice(0, 40)}` : ""}`, args: { ep, ref, rid: P.b64u(P.casuale(12)), dest: dove, ...(dove === "stazione" ? staArg() : {}) } });
      return;
    }
    if (!S.canale) return;
    const dove = doveTel(), sta = staDi() || "Infermeria";
    const fine = (tono, titolo, testo = "") => { S.stampa = { tono, titolo, testo, fine: true, ts: Date.now() }; render(); };
    S.stampa = { tono: "run", titolo: "Stampo il referto…", testo: "", fine: false, ts: Date.now() };
    render();
    const rid = P.b64u(P.casuale(12));
    try {
      const d = await pezzo(() => chiedi("stampaReferto", { ep, ref, rid, dest: dove, ...(dove === "stazione" ? staArg() : {}) }, ATTESA_STAMPA, false, { rq: rid }),
        Date.now() + ATTESA_STAMPA + 120e3, "Il PC non ha risposto in tempo");
      fine(d.tono || "warn", d.titolo || "Mandato al PC", d.testo);
    } catch (e) {
      if (!S.canale) { S.stampa = null; return; }
      if (e.tempo) fine("warn", nonSoParti("la stampa", true, true).titolo, nonSoParti("la stampa", true, true).testo);
      else if (e.nonInviata) fine("err", "Referto NON stampato", "la rete non ha retto: riprova");
      else fine("err", e.message);
    }
  }

  // ------------------------------------------------------ le registrazioni
  // ⋯ → Registrazioni: gli zip che il PC ha salvato, già anonimizzati e
  // controllati (niente pazienti: quando, quanto, a mano o automatica e
  // perché, il controllo). «Scarica» lo porta qui a pezzi, come i PDF dei
  // referti, dentro la stessa sessione cifrata, e lo tiene in memoria — mai su
  // disco — finché la sessione è aperta; poi «Condividi…» lo passa a iOS
  // (all'app di Claude, a File…), o, dove non si può, «Salva» lo scarica come
  // un file. «Cancella» (due tocchi) lo toglie dal PC.
  const ZIP_MAX = 100 * 1024 * 1024;
  function apriRegistrazioni() {
    S.vista = { nome: "registrazioni", ep: "" };
    S.menu = false; S.zipArma = null;
    window.scrollTo(0, 0);
    render();
    caricaZip();
  }
  async function caricaZip(auto = false) {
    if (S.occupato.has("zip")) return;
    S.occupato.add("zip"); render();
    try { S.zip = await chiedi("registrazioni", {}, TEMPO, auto); S.zipErr = ""; }
    catch (e) { if (S.zip) { if (!auto) errore(e); } else S.zipErr = e.message; }
    S.occupato.delete("zip"); render();
  }
  async function scaricaZip(id) {
    const z = (S.zip || []).find((x) => x.id === id);
    if (!z || S.zipStato.has(id)) return;
    if (z.troppo || z.byte > ZIP_MAX) { avviso("Troppo grande per il telefono: scaricala sul PC", "err"); return; }
    S.zipStato.set(id, 0); render();
    try {
      const parti = [];
      let n = 1, size = 0, tot = 0;
      const entro = Date.now() + 120e3 + perRete(z.byte * 4 / 3);
      for (let i = 0; i < n; i++) {
        const d = await pezzo(() => chiedi("registrazione", { zip: id, i }, 40e3 + perRete(PEZZO_B64), false, { grosso: PEZZO_B64 }), entro, "Non arrivata: la rete è troppo lenta, riprova");
        if (!d || d.i !== i || typeof d.b !== "string" || !Number.isSafeInteger(d.n) || d.n < 1 || !Number.isSafeInteger(d.size) || d.size < 1 || d.size > ZIP_MAX
          || (i && (d.n !== n || d.size !== size))) throw new Error("Non arrivata bene: riprova");
        if (!i) { n = d.n; size = d.size; }
        const bin = atob(d.b), u = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
        tot += u.length; parti.push(u);
        S.zipStato.set(id, Math.round((i + 1) / n * 100)); render();
      }
      if (tot !== size || String.fromCharCode(...parti[0].subarray(0, 4)) !== "PK\x03\x04") throw new Error("Non arrivata bene: riprova");
      const blob = new Blob(parti, { type: "application/zip" });
      let file = null;
      try { file = new File([blob], z.nome, { type: "application/zip" }); } catch { /* un Safari vecchio: «Salva» */ }
      let puo = false;
      try { puo = !!(file && navigator.canShare && navigator.canShare({ files: [file] })); } catch { /* «Salva» */ }
      S.zipFile.set(id, { url: URL.createObjectURL(blob), file, nome: z.nome, puo });
    } catch (e) { errore(e); }
    S.zipStato.delete(id); render();
  }
  // (dentro il tocco: iOS apre il foglio di condivisione solo così)
  function condividiZip(id) {
    const f = S.zipFile.get(id);
    if (!f || !f.file) return;
    navigator.share({ files: [f.file] }).catch((e) => {
      if (e && e.name === "AbortError") return;   // chiuso dal medico
      f.puo = false;
      avviso("Condivisione non riuscita: usa «Salva»", "err");
    });
  }
  function cancellaZip(id) {
    const ora = Date.now();
    if (!S.zipArma || S.zipArma.id !== id || ora - S.zipArma.ts > 6000) {
      S.zipArma = { id, ts: ora };
      setTimeout(() => { if (S.zipArma && S.zipArma.id === id && Date.now() - S.zipArma.ts >= 6000) { S.zipArma = null; render(); } }, 6100);
      render();
      return;
    }
    if (ora - S.zipArma.ts < 800) return;   // un doppio tocco per sbaglio è un tocco solo
    S.zipArma = null;
    const via = () => {
      S.zip = (S.zip || []).filter((x) => x.id !== id);
      const f = S.zipFile.get(id);
      if (f) { try { URL.revokeObjectURL(f.url); } catch { /* già via */ } S.zipFile.delete(id); }
    };
    S.occupato.add("zipvia" + id); render();
    scrivi("registrazioneVia", { zip: id }, TEMPO, via, "Cancellata dal PC")
      .then(() => { via(); avviso("Cancellata dal PC"); }, (e) => { if (e.inviata) avviso(nonSo("la cancellazione", true), "err", true); else errore(e); })
      .finally(() => { S.occupato.delete("zipvia" + id); render(); });
  }

  // «Cancella tutto»: tutte le registrazioni dell'elenco, due tocchi come per una sola
  function cancellaTutte() {
    const ora = Date.now();
    if (!S.zipArma || S.zipArma.id !== "*" || ora - S.zipArma.ts > 6000) {
      S.zipArma = { id: "*", ts: ora };
      setTimeout(() => { if (S.zipArma && S.zipArma.id === "*" && Date.now() - S.zipArma.ts >= 6000) { S.zipArma = null; render(); } }, 6100);
      render();
      return;
    }
    if (ora - S.zipArma.ts < 800) return;
    S.zipArma = null;
    const via = () => {
      for (const f of S.zipFile.values()) try { URL.revokeObjectURL(f.url); } catch { /* già via */ }
      S.zipFile.clear(); S.zip = [];
    };
    S.occupato.add("zipvia*"); render();
    scrivi("registrazioneVia", { zip: "*" }, TEMPO, via, "Cancellate dal PC")
      .then(() => { via(); avviso("Cancellate dal PC"); }, (e) => { if (e.inviata) avviso(nonSo("la cancellazione", true), "err", true); else errore(e); })
      .finally(() => { S.occupato.delete("zipvia*"); render(); });
  }

  // ------------------------------------------------------- i dispositivi
  // ⋯ → Dispositivi: le postazioni infermiere (le stazioni di stampa dei PC di
  // questo telefono), poi i PC associati a questo telefono — una riga ciascuno: il
  // nome, la versione di PS Assist, com'è adesso («Collegato ora», «Acceso ora»,
  // «Spento · visto acceso l'ultima volta …»), quando si è aggiornato e come sta —,
  // le stampanti del PC in uso, gli altri PC del registro. Il PC attivo lo dice
  // nella sessione (`dispositivo`, una lettura che l'app manda da sé). Gli altri
  // con una presa breve per PC, nella sua stanza — il ripetitore dice se il PC
  // c'è, un saluto «sonda» (cifrato con la sua chiave come ogni saluto, ma senza
  // una sessione dopo) porta la stessa risposta — che si chiude subito.
  // (3.96.7) Quando: all'apertura dell'app e tornandoci (anche per scegliere il PC
  // se quello di sempre tace: più sotto, «il PC da usare»), aprendo questa pagina,
  // e ogni 30 secondi finché resta davanti. Mai in sottofondo, mai a ripetizione
  // fuori di qui: ogni presa sveglia il ripetitore. Sul PC una sonda non cambia
  // niente (ponte-sw.js, ponteSonda: né il registro, né l'associazione, né la sessione).
  // Su disco, accanto alla chiave di ogni PC, solo la sua versione, quando si è fatto
  // sentire, l'ultima sessione con lui e il suo ultimo aggiornamento.
  const SONDA_MAX = 6e3;       // la presa, il «c'è?» del ripetitore, la risposta al saluto
  const SONDA_FRESCA = 20e3;   // la pagina riaperta subito usa la risposta di prima
  const PRESENZA_OGNI = 30e3;  // (3.96.7) con Dispositivi davanti, gli altri PC si riprovano così spesso
  const ACCESO_FRESCO = 90e3;  // «Acceso ora»: una sonda di al più tanto fa (dopo, quando si è fatto sentire)
  const DISP = new Map();      // id del PC → l'ultima risposta: { stato: "qui" | "su" | "giu" | "muto" | "altro" | "rete", info, ts }
  const SONDE = new Map();     // id del PC → la sonda che sta andando (una per PC)
  function verOk(s) { return typeof s === "string" && /^\d{1,4}(\.\d{1,6}){0,3}$/.test(s) ? s : ""; }
  // (3.96.7) L'ultimo aggiornamento di un PC o di una stazione, come lo tiene il telefono: { v, da?, quando, auto }
  function aggOk(a) {
    if (!a || typeof a !== "object" || !verOk(a.v)) return null;
    const quando = Number(a.quando);
    if (!Number.isSafeInteger(quando) || quando <= 0) return null;
    return { v: a.v, ...(verOk(a.da) ? { da: a.da } : {}), quando, auto: a.auto === true };
  }
  // …come lo dice il PC: `fa`, non l'ora (l'orologio del telefono non è il suo); al minuto (non si riscrive per niente)
  const aggDa = (a, ora = Date.now()) => (a && typeof a === "object" && Number.isFinite(a.fa) && a.fa >= 0 ? aggOk({ ...a, quando: Math.round((ora - a.fa) / 60e3) * 60e3 }) : null);
  const aggUguale = (a, b) => !!a && !!b && a.v === b.v && a.da === b.da && a.auto === b.auto && Math.abs(a.quando - b.quando) <= 2 * 60e3;
  // il PC si è fatto sentire (un messaggio vero: la risposta al saluto, una risposta, un evento, la sonda — mai il
  // «c'è» del ripetitore da solo): in memoria subito, su disco al più una volta al minuto (e quando l'app va in sottofondo)
  let vistoSalvato = 0;
  function visto(p) {
    if (!p) return;
    p.visto = Date.now();
    if (p.visto - vistoSalvato > 60e3) salvaVisto(p);
  }
  // (solo quel campo, nella lista su disco: un'altra scheda dell'app può averla cambiata intanto)
  function salvaVisto(p) {
    vistoSalvato = p.visto;
    try {
      const o = JSON.parse(localStorage.getItem(PCS) || "null");
      const x = o && Array.isArray(o.v) ? o.v.find((y) => y && y.id === p.id) : null;
      if (!x || x.visto === p.visto) return;
      x.visto = p.visto;
      localStorage.setItem(PCS, JSON.stringify(o));
    } catch { /* solo in memoria */ }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && S.coppia && (S.coppia.visto || 0) > vistoSalvato) salvaVisto(S.coppia);
  });
  function apriDispositivi() {
    S.vista = { nome: "dispositivi", ep: "" };
    S.menu = false; S.dimAperta = ""; S.nascAperti = false;
    window.scrollTo(0, 0);
    dimSuggerisci();
    caricaDispositivi();
    dimAccenna();
  }
  // `soloQui`: solo il PC attivo, nella sessione che c'è (tornati sull'app): nessuna presa nuova
  async function caricaDispositivi(soloQui = false) {
    const qui = S.coppia, lavori = [];
    if (qui && S.canale) {
      lavori.push(chiedi("dispositivo", {}, TEMPO, true).then((d) => {
        DISP.set(qui.id, { stato: "qui", info: d && typeof d === "object" ? d : null, ts: Date.now() });
        let cambia = false;
        if (verOk(d && d.versione) && d.versione !== qui.ver) { qui.ver = d.versione; cambia = true; }
        const a = aggDa(d && d.agg);
        if (a && !aggUguale(a, qui.agg)) { qui.agg = a; cambia = true; }
        if (cambia) salvaPcs();
      }, () => { /* un PC più vecchio («Comando sconosciuto»), o la rete: resta quello che si sa */ }));
    }
    if (!soloQui) lavori.push(sondaGliAltri(SONDA_FRESCA), caricaRegistro());
    render();
    await Promise.all(lavori);
    render();
  }
  // (3.96.7) Gli altri PC di questo iPhone da provare: non l'attivo, non uno appena inquadrato, non una riga che sta nella
  // stanza dell'attivo (lo stesso PC: una sonda lì prenderebbe il posto della presa di adesso — il ripetitore la chiude, 4001)
  function altriDaSondare() {
    const qui = S.coppia, stanze = stanzeQui();
    return S.pcs.filter((p) => (!qui || p.id !== qui.id) && !p.provvisoria && !(p.stanza && stanze.has(p.stanza)));
  }
  const stanzeQui = () => new Set([S.coppia && S.coppia.stanza, S.wsStanza, ...(S.stanze || [])].filter(Boolean));
  // Le sonde degli altri PC: solo con l'app davanti. `fresca`: una risposta di meno di tanto vale ancora.
  function sondaGliAltri(fresca = SONDA_FRESCA) {
    if (!davantiOra()) return Promise.resolve();
    return Promise.all(altriDaSondare().map((p) => controllaPc(p, fresca)));
  }
  // Una sonda per PC alla volta: chi la chiede mentre va aspetta quella (la scelta del PC all'apertura, Dispositivi).
  // Mentre va, la riga dice quello di prima (o «Controllo…», se non si sa niente).
  function controllaPc(p, fresca = SONDA_FRESCA) {
    if (SONDE.has(p.id)) return SONDE.get(p.id);
    const x = DISP.get(p.id);
    if (x && x.stato !== "qui" && x.ts && Date.now() - x.ts < fresca) return Promise.resolve();
    if (!inLinea()) { DISP.set(p.id, { stato: "rete", ts: 0 }); return Promise.resolve(); }
    // (si ridisegna solo Dispositivi, dove le sonde si vedono: mai sotto chi sta scrivendo altrove)
    const ridisegna = () => { if (S.vista.nome === "dispositivi") render(); };
    const lavoro = sonda(p).then((r) => {
      if (!r || !S.pcs.includes(p)) return;   // (la stanza dell'attivo: niente sonda; un PC dimenticato intanto: niente di lui)
      DISP.set(p.id, { ...r, ts: Date.now() });
      // (un messaggio vero del PC — anche «associato a un altro telefono»: è acceso)
      if (r.stato === "su" || r.stato === "altro") {
        p.visto = Date.now();
        if (r.stato === "su") {
          if (verOk(r.info && r.info.versione)) p.ver = r.info.versione;
          const a = aggDa(r.info && r.info.agg);
          if (a) p.agg = a;
        }
        salvaPcs();
      }
    }, () => {}).finally(() => { SONDE.delete(p.id); ridisegna(); });
    SONDE.set(p.id, lavoro);
    ridisegna();
    return lavoro;
  }
  // (3.96.7) Con Dispositivi davanti: ogni 30 secondi, gli altri PC di nuovo (non l'attivo: lo dice la sessione)
  setInterval(() => { if (davantiOra() && S.vista.nome === "dispositivi") { sondaGliAltri(PRESENZA_OGNI - 5e3); regRinfresca(); } }, PRESENZA_OGNI);
  // Una presa breve nella stanza di un altro PC: c'è? e se c'è, chi è. Si chiude
  // appena lo si sa, o dopo 6 secondi. (Un PC più vecchio risponde alla sonda come
  // a un saluto qualunque: c'è, e nient'altro; senza seguito, la sua attesa scade da sola.)
  // null: la stanza è quella della presa di adesso (niente sonda).
  async function sonda(p) {
    let ch, entra;
    try {
      ch = await P.chiaviCoppia(p.prossima || p.k);
      // (P2-1: la stanza più probabile — quella della chiave, finita la finestra del QR)
      ch = { ...ch, stanza: stanzeDi(p, (await P.chiaviCoppia(p.k)).stanza)[0] || ch.stanza };
      entra = [(await P.chiaviEntra(p.k)).tel, p.prossima ? (await P.chiaviEntra(p.prossima)).tel : "", p.jkVecchia && p.jkVecchia.fino > Date.now() ? p.jkVecchia.tel : ""].filter(Boolean);
    } catch { return { stato: "giu" }; }
    if (stanzeQui().has(ch.stanza)) return null;
    return new Promise((fine) => {
      let ws = null, n = "", finito = false;
      const chiudi = (r) => {
        if (finito) return;
        finito = true;
        clearTimeout(t);
        if (ws) { ws.onmessage = null; ws.onclose = null; try { ws.close(1000); } catch { /* già chiusa */ } }
        fine(r);
      };
      const t = setTimeout(() => chiudi({ stato: n ? "muto" : "giu" }), SONDA_MAX);
      try { ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ponte/ws?r=${ch.stanza}&ruolo=tel`); }
      catch { chiudi({ stato: "giu" }); return; }
      ws.binaryType = "arraybuffer";
      ws.onclose = () => chiudi({ stato: n ? "muto" : "giu" });
      ws.onmessage = async (e) => {
        if (typeof e.data === "string") {
          let m = null;
          try { m = JSON.parse(e.data); } catch { return; }
          if (m && typeof m.sfida === "string") { rispondiSfida(ws, m.sfida, entra); return; }
          if (!m || typeof m.pari !== "boolean") return;
          if (!m.pari) { chiudi({ stato: "giu" }); return; }
          if (n) return;
          n = P.b64u(P.casuale(16));
          try { ws.send(await P.sigilla(ch.salutoTel, P.TIPO.SALUTO_TEL, 0, { v: 1, n, dev: p.dev, sonda: true, entra: 1 })); } catch { chiudi({ stato: "muto" }); }
          return;
        }
        const b = new Uint8Array(e.data), h = P.leggiTestata(b);
        if (!n || !h || h.tipo !== P.TIPO.SALUTO_PC) return;
        let m;
        try { m = (await P.apri(ch.salutoPc, b, P.TIPO.SALUTO_PC)).dati; } catch { return; }
        if (!m || m.eco !== n) return;
        chiudi(m.no ? { stato: "altro" } : { stato: "su", info: m.sonda && typeof m.sonda === "object" ? m.sonda : null });
      };
    });
  }
  // ----------------------------------------------- il PC da usare (3.96.7)
  // Aprendo l'app, e tornandoci, ci si ricollega da sé al PC usato per ultimo (S.attivo), senza un tocco; intanto le
  // sonde dicono quali altri PC di questo telefono sono accesi (sopra). Se quello di sempre non risponde entro
  // PREFERITO_MS (fino a PREFERITO_PARI_MS se il ripetitore dice che c'è: il saluto sta arrivando) e un altro è acceso,
  // si passa a quello — fra gli accesi, il più recente usato (l'ultima sessione: `usato`; poi il più recente sentito) —
  // e lo si dice, una volta: «Collegato a «Box 3» — «Box 7» non risponde». Una volta per apertura. Mai con un invio in
  // corso («Finisce l'invio in corso…»: si aspetta che finisca, al più INVIO_MAX); mai sotto chi sta scrivendo o
  // scegliendo (un ordine, la cartella, un foglio aperto, il ⋯, Dispositivi): lì lo si dice soltanto, con «Usa «Box 3»».
  const PREFERITO_MS = 6e3, PREFERITO_PARI_MS = 12e3, INVIO_MAX = 60e3, FORE_FRESCA = 60e3, CAMBIO_PAUSA = 60e3;
  let giroPc = null;   // { t0, da }: l'apertura (o il ritorno) di adesso
  let cambiatoDaSe = 0;   // l'ultimo cambio da sé: al più uno al minuto (due PC che non rispondono non fanno ping-pong)
  // fra gli altri PC accesi (la sonda di poco fa), quello da usare: il più recente usato, poi il più recente sentito
  function pcDaUsare(pcs, attivo, disp, ora = Date.now()) {
    const acceso = (p) => { const x = disp.get(p.id); return !!x && x.stato === "su" && !!x.ts && ora - x.ts < ACCESO_FRESCO; };
    return pcs.filter((p) => p.id !== attivo && !p.provvisoria && !p.qrNuovo && acceso(p))
      .sort((a, b) => (b.usato || 0) - (a.usato || 0) || (b.visto || 0) - (a.visto || 0))[0] || null;
  }
  // la scelta: «resta» (il PC di sempre risponde, o non c'è un altro acceso, o c'è altro da fare), «aspetta» (un invio
  // in corso), «avvisa» (il medico sta scrivendo: lo si dice e basta), «cambia»
  function decidiPc({ risponde, aspetta, invio, scrive, altro }) {
    if (risponde || !aspetta || !altro) return "resta";
    if (invio) return "aspetta";
    return scrive ? "avvisa" : "cambia";
  }
  // il medico sta scrivendo o scegliendo qualcosa qui: lo schermo non cambia sotto le sue dita
  function staScrivendo() {
    const el = document.activeElement;
    if (el && el !== document.body && $app.contains(el) && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return true;
    for (const x of S.sel.values()) if ((x && x.esami && x.esami.size) || (x && x.mio && String(x.q || "").trim())) return true;
    for (const m of S.cbozze.values()) for (const y of (m && m.values()) || []) if (y && y.testo !== y.base) return true;
    return !!(S.tf || S.anag || S.eti || S.stazione || S.rinomina || S.stRin || S.dis || S.eoSheet || S.dfFoglio || S.codaFoglio || S.imm || S.arma || S.accArma || S.zipArma || S.viaArma
      || S.forseArma || String(S.promTesto || "").trim() || scan || S.menu || S.vista.nome === "dispositivi");
  }
  function accendi() {
    if (!davantiOra() || !S.coppia || S.coppia.provvisoria || S.classifica) return;
    sondaGliAltri(FORE_FRESCA);
    if (giroPc || !altriDaSondare().length) return;
    const g = giroPc = { t0: Date.now(), da: S.coppia.id };
    setTimeout(() => sceltaPc(g), PREFERITO_MS);
  }
  const preferitoRisponde = (g) => !!S.coppia && S.coppia.id === g.da && S.fase === "pronta" && pronto();
  const preferitoAspetta = (g) => !!S.coppia && S.coppia.id === g.da && inLinea() && davantiOra()
    && (S.fase === "collego" || S.fase === "pc" || (S.fase === "pronta" && !pronto()));
  async function sceltaPc(g) {
    if (giroPc !== g) return;
    const fine = () => { if (giroPc === g) giroPc = null; };
    // (il ripetitore dice che il PC c'è: la risposta al saluto sta arrivando — ancora un poco)
    if (!preferitoRisponde(g) && preferitoAspetta(g) && S.pari === true && Date.now() - g.t0 < PREFERITO_PARI_MS) { setTimeout(() => sceltaPc(g), 1000); return; }
    if (preferitoRisponde(g) || !preferitoAspetta(g)) return fine();
    await Promise.all(altriDaSondare().map((p) => SONDE.get(p.id)).filter(Boolean));   // (le sonde che stanno andando)
    if (giroPc !== g) return;
    const da = S.pcs.find((p) => p.id === g.da), altro = Date.now() - cambiatoDaSe < CAMBIO_PAUSA ? null : pcDaUsare(S.pcs, g.da, DISP);
    const d = decidiPc({ risponde: preferitoRisponde(g), aspetta: preferitoAspetta(g), invio: scritturaInVolo(), scrive: staScrivendo(), altro: !!altro });
    if (d === "aspetta") { if (Date.now() - g.t0 < INVIO_MAX) setTimeout(() => sceltaPc(g), 2000); else fine(); return; }
    fine();
    if (d === "avvisa") avviso(`«${nomePc(da)}» non risponde · «${nomePc(altro)}» è acceso`, "warn", false, { testo: `Usa «${nomePc(altro)}»`, fai: () => passaA(altro, da) });
    else if (d === "cambia") { cambiatoDaSe = Date.now(); passaA(altro, da); }
  }
  // Al PC acceso: come «Usa questo», e il paziente dov'eri si riapre lì se quel PC lo ha (S.riprendi: quando risponde).
  // L'avviso lo dà dopoCiao, a sessione aperta.
  async function passaA(p, da) {
    if (!p || !S.pcs.includes(p)) return;
    const rip = S.vista.nome === "paziente" ? { ep: S.vista.ep, scheda: S.scheda } : null;
    if (da) DISP.set(da.id, { stato: "giu", ts: Date.now() });   // (non ha risposto: lo si sa)
    await attivaPc(p.id, false, { da: da ? nomePc(da) : "", a: p.id });
    if (rip && S.coppia === p && !S.riprendi && S.vista.nome === "lista") S.riprendi = rip;
  }
  // (3.99.5: e con Dispositivi davanti si rilegge anche l'elenco degli altri PC, al più ogni REG_FRESCO)
  const tornati = () => { if (!davantiOra()) return; accendi(); if (S.vista.nome === "dispositivi") caricaRegistro(); };
  document.addEventListener("visibilitychange", tornati);
  window.addEventListener("pageshow", tornati);
  // (3.96.4) Una sessione breve con un PC che non è l'attivo, per un comando solo (`scollega`): la sua stanza, la prova
  // d'entrata, il saluto (non la sonda: serve la sessione), il comando cifrato, la risposta. Al più `ms`; true se il PC
  // ha risposto di sì. La presa si chiude subito. Niente di questa sessione va alle domande dell'attivo (S.attese).
  async function sessioneBreve(p, cmd, ms) { return !!(await sessioneCmd(p, cmd, ms)).ok; }
  // (3.96.9) …la stessa, con quello che serve a «Disinstalla»: gli argomenti del comando (`args`), e dopo la risposta la presa
  // resta aperta al più `dopo` ms per gli eventi del PC (`ascolta(d)`), finché uno non porta `fine` o il PC se ne va.
  // → { stato: "giu" (il ripetitore dice che non c'è, o niente rete) | "muto" (c'è, ma non ha risposto) | "ok", ok, risposta }
  async function sessioneCmd(p, cmd, ms, { args = {}, ascolta = null, dopo = 0 } = {}) {
    const giu = { stato: "giu", ok: false, risposta: null };
    let ch, entra, k;
    try {
      k = p.prossima || p.k;
      ch = await P.chiaviCoppia(k);
      ch = { ...ch, stanza: stanzeDi(p, (await P.chiaviCoppia(p.k)).stanza)[0] || ch.stanza };
      entra = [(await P.chiaviEntra(p.k)).tel, p.prossima ? (await P.chiaviEntra(p.prossima)).tel : "", p.jkVecchia && p.jkVecchia.fino > Date.now() ? p.jkVecchia.tel : ""].filter(Boolean);
    } catch { return giu; }
    if (!inLinea()) return giu;
    return new Promise((fine) => {
      let ws = null, n = null, canale = null, finito = false, pari = false, risposta = null, t = 0;
      const chiudi = () => {
        if (finito) return;
        finito = true;
        clearTimeout(t);
        if (ws) { ws.onmessage = null; ws.onclose = null; try { ws.close(1000); } catch { /* già chiusa */ } }
        fine(risposta ? { stato: "ok", ok: !!risposta.ok, risposta } : pari ? { stato: "muto", ok: false, risposta: null } : giu);
      };
      t = setTimeout(chiudi, ms);
      try { ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ponte/ws?r=${ch.stanza}&ruolo=tel`); }
      catch { chiudi(); return; }
      ws.binaryType = "arraybuffer";
      ws.onclose = () => chiudi();
      ws.onmessage = async (e) => {
        try {
          if (typeof e.data === "string") {
            const m = JSON.parse(e.data);
            if (m && typeof m.sfida === "string") { rispondiSfida(ws, m.sfida, entra); return; }
            if (!m || typeof m.pari !== "boolean") return;
            // (il PC se ne va: prima del saluto, non c'è; dopo la risposta, ha finito — «Disinstalla»)
            if (!m.pari) { if (!canale || risposta) chiudi(); return; }
            pari = true;
            if (n) return;
            n = P.casuale(16);
            ws.send(await P.sigilla(ch.salutoTel, P.TIPO.SALUTO_TEL, 0, { v: 1, n: P.b64u(n), dev: p.dev, entra: 1 }));
            return;
          }
          const b = new Uint8Array(e.data), h = P.leggiTestata(b);
          if (!n || !h) return;
          if (h.tipo === P.TIPO.SALUTO_PC && !canale) {
            const m = (await P.apri(ch.salutoPc, b, P.TIPO.SALUTO_PC)).dati;
            if (!m || m.eco !== P.b64u(n)) return;
            if (m.no || !m.n) { chiudi(); return; }
            canale = P.canaleTel(await P.chiaviSessione(k, n, P.daB64u(m.n)));
            ws.send(await canale.cifra({ ...args, id: 1, cmd, auto: true }));
            return;
          }
          if (h.tipo === P.TIPO.DATI_PC && canale) {
            const d = await canale.decifra(b);
            if (d && d.re === 1 && !risposta) {
              risposta = d;
              if (!d.ok || !ascolta || !dopo) { chiudi(); return; }
              clearTimeout(t); t = setTimeout(chiudi, dopo);
              ascolta(d);
              return;
            }
            if (d && d.evento && risposta && ascolta) { ascolta(d); if (d.fine) chiudi(); }
          }
        } catch { /* non è per noi */ }
      };
    });
  }
  // Il registro dei PC con PS Assist (worker/ponte-logica.js, «il registro»): tutti quelli che si sono
  // annunciati negli ultimi 7 giorni, associati o no. Si legge solo provando un'associazione di questo
  // telefono (l'HMAC con la sua chiave d'entrata, sull'ora: una richiesta HTTPS, nessuna presa), e solo
  // con Dispositivi davanti: aprendolo, tornando sull'app, e quando l'elenco sullo schermo ha più di qualche minuto
  // (3.99.5: regRinfresca). Una lettura che non riesce lascia l'elenco di prima, ma lo dice (`perche`). Ogni riga porta l'impronta della stanza del telefono associato
  // (`tel`): quelle dei PC di questo telefono si riconoscono, le altre dicono solo «un altro telefono».
  const REG = { l: null, ts: 0, stato: "", perche: "", tent: 0 };   // stato: "" | "controllo" | "ok" | "no"; perche: l'ultima lettura non riuscita ("" se è riuscita); tent: quando si è provato
  const REG_FRESCO = 20e3;
  async function impronta(etichetta, s) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ps-registro/${etichetta}|${s}`)));
    return P.b64u(h.subarray(0, 16));
  }
  // le impronte di un PC di questo telefono: la stanza salvata, quella della chiave e, a rinnovo in corso, quella
  // della chiave nuova (il PC che l'ha già fatta sua annuncia lei): dopo un rinnovo possono differire
  async function impronteDi(p) {
    const st = new Set([p.stanza]);
    for (const k of [p.k, p.prossima]) {
      if (!k) continue;
      try { st.add((await P.chiaviCoppia(k)).stanza); } catch { /* niente */ }
    }
    return Promise.all([...st].filter((x) => /^[0-9a-f]{32}$/.test(x || "")).map((x) => impronta("tel", x)));
  }
  async function caricaRegistro() {
    if (REG.stato === "controllo" || (REG.l && Math.abs(Date.now() - REG.ts) < REG_FRESCO) || !S.pcs.length) return;
    REG.tent = Date.now();
    if (!inLinea()) { if (REG.perche !== REG_SENZA_RETE || REG.stato !== "no") { REG.stato = "no"; REG.perche = REG_SENZA_RETE; render(); } return; }
    REG.stato = "controllo";
    let no = "";   // (perché l'ultima richiesta non è andata)
    // (3.94) il ripetitore dà intere solo le righe della stanza provata (il suo PC e le sue stazioni); le altre col
    // nome, il tipo e `quando`. Con più PC: una lettura per ognuno, e le sue righe intere al posto di quelle a metà.
    const intera = (x) => x.quando === undefined;
    let l = null;
    const fatto = () => { REG.l = l; REG.ts = Date.now(); REG.stato = "ok"; REG.perche = ""; };
    try {
      giro: for (const p of S.pcs.slice().sort((a, b) => (S.coppia && a.id === S.coppia.id ? -1 : S.coppia && b.id === S.coppia.id ? 1 : 0))) {
        p.impronte = await impronteDi(p);
        const entra = [(await P.chiaviEntra(p.k)).tel, p.prossima ? (await P.chiaviEntra(p.prossima)).tel : "", p.jkVecchia && p.jkVecchia.fino > Date.now() ? p.jkVecchia.tel : ""].filter(Boolean);
        // (anche la stanza della chiave che aspetta: a rinnovo in corso il PC annuncia già quella, e la sua riga
        // torna intera solo a chi prova quella stanza — se no si vedrebbe una seconda volta fra gli «Altri PC»)
        const stanze = stanzeDi(p, (await P.chiaviCoppia(p.k)).stanza);
        if (p.prossima) try { const s = (await P.chiaviCoppia(p.prossima)).stanza; if (/^[0-9a-f]{32}$/.test(s || "") && !stanze.includes(s)) stanze.push(s); } catch { /* niente */ }
        for (const r of stanze) {
          const t = REG.t = Math.max(Date.now(), (REG.t || 0) + 1);   // (la stanza non accetta due volte la stessa ora)
          const prova = await Promise.all(entra.map((c) => P.provaEntra(c, "registro." + t)));
          const risp = await fetch("/ponte/registro/elenco", { method: "POST", body: JSON.stringify({ r, t, prova }), headers: { "content-type": "text/plain" }, cache: "no-store" });
          if (risp.ok) {
            const d = await risp.json();
            const nuova = (Array.isArray(d && d.pc) ? d.pc : []).filter((x) => x && typeof x.h === "string" && typeof x.nome === "string").slice(0, 500);
            l = l ? l.map((x) => (intera(x) ? x : nuova.find((y) => y.h === x.h && intera(y)) || x)) : nuova;
            if (!l.some((x) => !intera(x))) break giro;   // (tutte intere: un ripetitore di prima, o nessuna d'altri)
            if (l.some((x) => intera(x) && x.tel && p.impronte.includes(x.tel))) continue giro;
            continue;   // (la riga di questo PC non è tornata intera: la stanza dopo)
          }
          no = regPerche(risp);
          if (risp.status === 429) break giro;
        }
      }
      if (l) { fatto(); for (const q of S.pcs) if (!q.impronte) q.impronte = await impronteDi(q); }
      else { REG.stato = "no"; REG.perche = no || "il server non risponde come dovrebbe"; }
    } catch { if (l) fatto(); else { REG.stato = "no"; REG.perche = "la rete non arriva al server"; } } finally { if (REG.stato === "controllo") REG.stato = "no"; render(); }
  }
  const REG_SENZA_RETE = "l'iPhone è senza rete", REG_VECCHIO = 3 * 60e3, REG_RIPROVA = 60e3, REG_OROLOGIO = 4 * 60e3;
  // Con Dispositivi davanti: l'elenco vecchio di qualche minuto si rilegge (non riuscito, si riprova dopo un minuto)
  function regRinfresca() {
    const ora = Date.now();
    if ((!REG.l || Math.abs(ora - REG.ts) >= REG_VECCHIO) && Math.abs(ora - (REG.tent || 0)) >= REG_RIPROVA) return caricaRegistro();
  }
  // Perché il server ha detto di no. La prova di lettura porta l'ora di questo iPhone, e il server la rifiuta oltre 5
  // minuti di differenza (403): l'ora vera la dice la sua risposta (l'intestazione Date).
  function regPerche(risp) {
    if (risp.status === 429) return "troppe letture in un minuto";
    if (risp.status !== 403) return `il server non è disponibile (${risp.status})`;
    let vera = NaN;
    try { vera = Date.parse(risp.headers.get("date") || ""); } catch { /* non la dice */ }
    const d = Date.now() - vera, come = "(Impostazioni → Generali → Data e ora: «Automatiche»)";
    if (!Number.isFinite(d)) return `il server non accetta la richiesta: controlla l'orologio dell'iPhone ${come}`;
    if (Math.abs(d) < REG_OROLOGIO) return "il server non riconosce l'associazione di questo iPhone";
    const m = Math.round(Math.abs(d) / 60e3), quanto = m < 120 ? `${m} minuti` : m < 2880 ? `${Math.round(m / 60)} ore` : `${Math.round(m / 1440)} giorni`;
    return `l'orologio dell'iPhone è ${d > 0 ? "avanti" : "indietro"} di ${quanto} ${come}`;
  }
  // (3.96.7) Le ore della pagina: «oggi alle 14:32», «ieri alle 22:14», «il 9/12 alle 08:12» («domani alle …» per un'ora
  // che deve ancora venire: quando una stazione si toglie da sola); `dal`: «da ieri alle 22:14», «dal 9/12 alle 08:12»
  function quando(t, dal = false) {
    const d = new Date(t), o = new Date(), g = (x) => Math.round(new Date(x.getFullYear(), x.getMonth(), x.getDate()) / 864e5);
    const n = g(o) - g(d);
    const gg = n === 0 ? (dal ? "da oggi" : "oggi") : n === 1 ? (dal ? "da ieri" : "ieri") : n === -1 ? (dal ? "da domani" : "domani")
      : `${dal ? "dal" : "il"} ${d.getDate()}/${d.getMonth() + 1}`;
    return `${gg} alle ${hhmm(t)}`;
  }
  const giorniDi = (ms) => { const n = Math.max(1, Math.floor(ms / 864e5)); return n === 1 ? "1 giorno" : `${n} giorni`; };
  const verN = (v) => String(v || "").split(".").map((x) => Number(x) || 0);
  function verCmp(a, b) { const x = verN(a), y = verN(b); for (let i = 0; i < 4; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; }
  const verMinor = (v) => verN(v).slice(0, 2).join(".");
  // (3.96.7) Come sta un apparecchio — una postazione infermiere (`fem`) o un PC —, da quello che già si sa, senza
  // chiedere niente di nuovo a nessuno:
  //   x.vivo     adesso c'è (la stazione è connessa al suo PC; il PC risponde)
  //   x.ultimo   l'ultimo segno di vita (ms; 0 = mai sentito)
  //   x.ver      la versione di PS Assist; x.agg { v, da?, quando, auto }: l'ultimo aggiornamento, se l'ha detto
  //   x.tolta    { quando, come }: la stazione si è tolta da sola — «tolta» (andandosene l'ha detto al suo PC) o
  //              «scaduta» (l'ora che aveva detto è passata, e da allora il PC non la sente)
  //   ref        la versione più nuova fra quelle che il telefono conosce
  // → { stato: { tono, testo } | null, vita: { tono, testo }, agg: "", riga: "" }.
  // «disinstallata» SOLO con un segno esplicito (x.tolta.come === "tolta"); senza, chi tace da più di un giorno
  // è «spenta o disinstallata, non lo so».
  const SILENZIO = 24 * 3600e3;
  function salute(x, ref, ora = Date.now(), fem = true) {
    const o = (f, m) => (fem ? f : m);
    const agg = x.agg && (!x.ver || x.agg.v === x.ver)
      ? `${x.agg.auto ? o("aggiornata da sola", "aggiornato da solo") : o("aggiornata", "aggiornato")} ${quando(x.agg.quando)}${x.agg.da ? ` (${x.agg.da} → ${x.agg.v})` : ""}` : "";
    if (x.tolta) {
      const q = quando(x.tolta.quando);
      // (3.96.9) disinstallata dal telefono («Disinstalla» in Dispositivi): il segno esplicito che si aspettava
      if (x.tolta.come === "telefono") return { stato: { tono: "no", testo: "disinstallata" }, vita: { tono: "", testo: `disinstallata dal telefono ${q}` }, agg, riga: "" };
      return x.tolta.come === "tolta"
        ? { stato: { tono: "no", testo: o("disinstallata", "disinstallato") }, vita: { tono: "", testo: `${o("si è tolta", "si è tolto")} da sola ${q}, all'ora scelta all'installazione` }, agg, riga: "" }
        : { stato: { tono: "no", testo: "scaduta" }, vita: { tono: "", testo: `doveva togliersi da sola ${q} (l'ora scelta all'installazione): da allora non si sente` }, agg, riga: "" };
    }
    const fa = x.ultimo ? ora - x.ultimo : Infinity, zitta = !x.vivo && !!x.ultimo && fa >= SILENZIO;
    const vita = x.vivo ? { tono: "ok", testo: o("viva ora", "vivo ora") }
      : !x.ultimo ? { tono: "", testo: "nessun segno di vita, finora" }
      : zitta ? { tono: "warn", testo: `non si sente ${quando(x.ultimo, true)} — ${o("spenta o disinstallata", "spento o disinstallato")}, non lo so` }
      : { tono: "", testo: `ultimo segno di vita: ${quando(x.ultimo)}` };
    let stato = null;
    if (zitta) stato = { tono: "warn", testo: `${o("silenziosa", "silenzioso")} da ${giorniDi(fa)}` };
    else if (x.ver && ref && verCmp(x.ver, ref) < 0) {
      stato = verMinor(x.ver) !== verMinor(ref) ? { tono: "warn", testo: `${o("non aggiornata", "non aggiornato")} (${o("ferma", "fermo")} alla ${x.ver})` }
        : { tono: "", testo: `${o("non ancora aggiornata", "non ancora aggiornato")} (c'è la ${ref})` };
    } else if (x.vivo || x.ultimo) stato = { tono: "ok", testo: o("attiva", "attivo") };
    return { stato, vita, agg, riga: "" };
  }
  const regDi = (p) => (REG.l && p.impronte ? REG.l.find((x) => x.tel && p.impronte.includes(x.tel)) : null);
  const TIPO_REG = { pc: "PC medico", lettura: "Lettura e stampa", stazione: "Postazione infermieri" };   // (3.99.5: che cos'è, a parole)
  // Il nome di una riga del registro. Un PC a cui nessuno ha dato un nome si annuncia «PC AB12» (registro-sw.js,
  // annNomeGenerato: quattro segni del suo numero): lo si dice («senza nome (AB12)»).
  function nomeReg(x) {
    const nome = String(x.nome || "").slice(0, 40), m = x.kind === "pc" ? /^PC ([A-Z0-9]{4})$/.exec(nome) : null;
    return m ? `senza nome (${m[1]})` : nome || TIPO_REG[x.kind] || TIPO_REG.pc;
  }
  // da quanto si è annunciata, adesso (`fa` è di quando si è letto l'elenco)
  const faReg = (x) => (Number(x.fa) || 0) + Math.max(0, Date.now() - (REG.ts || Date.now()));
  const adesso = (fa) => (fa < 30 * 60e3 ? "adesso" : `visto ${alle(Date.now() - fa)}`);
  // (3.94) una riga d'altri: quando, solo a grandi linee (worker/ponte-logica.js, quandoReg)
  const QUANDO_REG = { adesso: "adesso", oggi: "visto nelle ultime 24 ore", giorni: "visto più di un giorno fa" };
  // («adesso» di un elenco vecchio di mezz'ora non è adesso: vale l'ora dell'elenco)
  const vistoReg = (x) => (x.quando === undefined ? adesso(faReg(x)) : x.quando === "adesso" && REG.ts && Date.now() - REG.ts > 30 * 60e3 ? `visto ${alle(REG.ts)}`
    : QUANDO_REG[x.quando] || "visto negli ultimi 7 giorni");
  // lo stato dell'associazione: la prima cosa che si vede di ogni riga
  const pillola = (cl, t) => `<span class="dpar ${cl}">${esc(t)}</span>`;
  // una riga del registro che non è di questo telefono
  function rigaRegistro(x) {
    const tipo = TIPO_REG[x.kind] || TIPO_REG.pc, nome = nomeReg(x);
    // (una riga d'altri, con `quando`: se è associata il ripetitore non lo dice — nessuna pillola)
    const par = x.quando !== undefined ? "" : x.tel ? pillola("altro", "Associato a un altro telefono") : x.kind === "stazione" ? "" : pillola("no", "Non associato");
    const ver = verOk(x.ver);
    const stampa = (s, chi) => `<div class="d3">🖨️ ${chi}<b>${esc(String(s.nome || "Stazione di stampa").slice(0, 40))}</b></div>`;
    const pcDi = (tag) => tag && REG.l.find((y) => y !== x && ((y.sta && y.sta.tag === tag) || (Array.isArray(y.stas) && y.stas.some((z) => z && z.tag === tag))));
    const sta = Array.isArray(x.stas) && x.stas.length > 1 ? x.stas.map((y) => stampa(y, "Stampa su ")).join("") : x.sta ? stampa(x.sta, "Stampa su ") : "";
    const stz = x.stz ? (() => { const pc = pcDi(x.stz.tag); return `<div class="d3">🖨️ Stazione di stampa${x.stz.tag ? ` · <span class="ok">collegata${pc ? ` a <b>${esc(nomeReg(pc))}</b>` : " a un PC"}</span>` : ` · <span class="warn">non collegata</span>`}</div>`; })() : "";
    const tocco = !x.tel && x.kind !== "stazione" ? ` data-a="regpc" data-id="${esc(x.h)}"` : "";
    const aiuto = S.regAiuto === x.h ? `<div class="d3">Per collegarlo: ⋯ → Scansiona il QR sul PC (PS Assist → iPhone → Associa).</div>` : "";
    // (3.96.8) trascinata a sinistra, «Dimentica»: nascosta su questo iPhone («N nascosti · Mostra», sotto l'elenco)
    return scorrevole("reg:" + x.h, nome, `<div class="dsp dreg${tocco ? " tocca" : ""}"${tocco}><div class="d1"><span class="em" aria-hidden="true">${x.kind === "lettura" ? "👁️" : x.kind === "stazione" ? "🖨️" : "💻"}</span><b>${esc(nome)}</b><span class="dtipo">${tipo}</span>${
      ver ? `<span class="dver">v${esc(ver)}</span>` : ""}</div><div class="d2">${par}<span class="dvisto">${esc(vistoReg(x))}</span></div>${sta}${stz}${aiuto}</div>`);
  }
  // l'ultimo foglio mandato alla stazione, in parole: «ultimo foglio stampato alle 14:32»
  function foglioDi(u) {
    if (!u || !Number.isFinite(u.fa)) return null;
    const [tono, cosa] = u.esito === "stampato" ? ["ok", "stampato"] : u.esito === "mandato" ? ["warn", "mandato"]
      : u.esito === "sconosciuto" ? ["warn", "forse stampato"] : u.nonRisponde ? ["err", "non arrivato"] : ["err", "NON stampato"];
    return { tono, testo: `ultimo foglio ${cosa} ${alle(Date.now() - u.fa)}` };
  }
  // Le postazioni infermiere (le stazioni di stampa) di un PC: solo quelle installate (il PC le filtra già: ponte-sw.js,
  // ponteStazioniDi), con come stanno (3.96.7: la versione, l'ultimo aggiornamento, l'ultimo segno di vita), l'ultimo
  // foglio, e quelle che si sono tolte da sole da poco (`tolte`); «Rinomina» solo per l'attivo (il comando va nella sua sessione).
  function infoDi(p) {
    const x = DISP.get(p.id) || {}, qui = !!S.coppia && p.id === S.coppia.id;
    return x.info && (qui ? x.stato === "qui" : x.stato === "su") ? x.info : null;
  }
  // le stazioni di un PC come le dice lui (`stazioni`, o `stazione` con una sola)
  function stazioniDi(info) {
    const s = info && info.stazione && typeof info.stazione === "object" ? info.stazione : null;
    return info && Array.isArray(info.stazioni) && info.stazioni.length > 1 ? info.stazioni.filter((y) => y && typeof y === "object") : s ? [s] : [];
  }
  // la riga del registro di una stazione di questo PC (la sua `stz.tag` è quella del PC per quel nome: registro-sw.js)
  function regStazione(r, nome) {
    if (!r || !REG.l) return null;
    const l = Array.isArray(r.stas) && r.stas.length ? r.stas : r.sta ? [r.sta] : [];
    const y = l.find((z) => z && z.nome === nome) || (l.length === 1 ? l[0] : null);
    return y && y.tag ? REG.l.find((z) => z.stz && z.stz.tag === y.tag && z.fa !== undefined) || null : null;
  }
  // (3.96.7) La riga di una postazione: il nome, che cosa è, la versione; come sta («attiva», «silenziosa da 3 giorni»,
  // «non aggiornata…», «disinstallata» solo se l'ha detto lei andandosene); l'ultimo segno di vita; l'ultimo aggiornamento;
  // l'ultimo foglio; quando si toglie da sola. Si guarda e basta: nessun comando.
  function rigaStazione(y, reg, ref, rin = "", ora = Date.now()) {
    const fa = [y.sentitoFa, reg && reg.fa !== undefined ? faReg(reg) : undefined].filter((v) => Number.isFinite(v) && v >= 0);
    const tolta = y.tolta ? { quando: ora - (Number(y.tolta.fa) || 0), come: y.tolta.come === "tolta" || y.tolta.come === "telefono" ? y.tolta.come : "scaduta" } : null;
    const ver = verOk(y.ver) || verOk(reg && reg.ver) || "";
    const h = salute({ vivo: !tolta && !!y.presente, ultimo: fa.length ? ora - Math.min(...fa) : 0, ver, agg: aggDa(y.agg, ora), tolta }, ref, ora, true);
    const tipo = y.solo === true || (reg && reg.kind === "stazione") ? "Stampa Infermeria" : y.solo === false ? "PC · stazione" : "";
    const f = !tolta ? foglioDi(y.ultimo) : null;
    const fino = !tolta && y.tieni === true ? "resta installata: non si toglie da sola" : !tolta && Number.isFinite(y.finoTra) && y.finoTra > 0 ? `si toglie da sola ${quando(ora + y.finoTra)}` : "";
    return `<div class="dsp dsta${tolta ? " via" : ""}"><div class="d1"><span class="em" aria-hidden="true">🖨️</span><b>${esc(String(y.nome || "Stazione di stampa").slice(0, 40))}</b>${
      tipo ? `<span class="dtipo">${tipo}</span>` : ""}${ver ? `<span class="dver">v${esc(ver)}</span>` : ""}</div><div class="d2 ${h.vita.tono}">${
      h.stato ? pillola({ ok: "qui", warn: "altro" }[h.stato.tono] || "no", h.stato.testo) : ""}<i></i>${esc(h.vita.testo)}</div>${
      h.agg ? `<div class="d3">${esc(h.agg)}</div>` : ""}${f ? `<div class="d3"><span class="${f.tono}">${esc(f.testo)}</span></div>` : ""}${
      fino ? `<div class="d3">${esc(fino)}</div>` : ""}${rin}</div>`;
  }
  function stazioniHtml(p, ref = "") {
    const info = infoDi(p), qui = !!S.coppia && p.id === S.coppia.id;
    const ss = stazioniDi(info);
    const r = regDi(p);   // (la sua riga del registro: le stazioni, se il PC adesso non risponde; e la versione di ognuna)
    const rin = (y) => (qui && pronto() ? (S.rinomina && S.rinomina.sta === (y.id || "")
      ? `<div class="starin"><input id="starin" type="text" maxlength="40" enterkeyhint="done" autocomplete="off" value="${esc(S.rinomina.testo)}" aria-label="Il nome della stazione su questo PC" placeholder="${esc(String(y.nome || "").slice(0, 40))}"><button type="button" data-a="starinok">Salva</button><button type="button" class="quiet" data-a="starinvia">Annulla</button></div>${
        S.rinomina.errore ? `<p class="etierr" role="alert">${esc(S.rinomina.errore)}</p>` : `<p class="stdesc">Il nome vale sul PC e qui: sulla stazione resta il suo. Vuoto, torna il suo.</p>`}`
      : ` <button type="button" class="quiet starin1" data-a="starin" data-sta="${esc(y.id || "")}" data-nome="${esc(String(y.nome || "").slice(0, 40))}">Rinomina</button>`) : "");
    const tolte = (info && Array.isArray(info.tolte) ? info.tolte : []).filter((y) => y && typeof y === "object" && y.tolta).slice(0, 6);
    // (3.96.8) una postazione del PC attivo, collegato: trascinata a sinistra, «Dimentica» — il PC la scollega (come «Scollega»
    // nelle sue Impostazioni). Le altre (di un altro PC, o del PC che adesso non risponde) si guardano e basta, come «Rinomina».
    const via = (y) => S.dimVia.has(dimStaK(p, y));
    // (3.96.9) …e, se è una Stampa Infermeria, «Disinstalla» (il PC passa il comando alla stazione)
    const riga = (y) => (qui && pronto() ? scorrevole(dimStaK(p, y), String(y.nome || "Stazione di stampa").slice(0, 40), rigaStazione(y, regStazione(r, y.nome), ref, rin(y)),
      ` data-sta="${esc(y.id || "")}" data-nome="${esc(String(y.nome || "").slice(0, 40))}"`, disPuoSta(p, y)) : rigaStazione(y, regStazione(r, y.nome), ref, rin(y)));
    if (ss.length) return [...ss.filter((y) => !via(y)).map(riga), ...tolte.map((y) => rigaStazione(y, null, ref))];
    // il PC adesso non risponde: le stazioni che ha annunciato nel registro (il nome; la versione e l'ultimo segno di vita, dalla loro riga)
    const l = r && Array.isArray(r.stas) && r.stas.length > 1 ? r.stas : r && r.sta ? [r.sta] : [];
    return [...l.map((y) => rigaStazione({ nome: y.nome }, regStazione(r, y.nome), ref)), ...tolte.map((y) => rigaStazione(y, null, ref))];
  }
  // (3.96.7) Com'è adesso un PC di questo iPhone: «Collegato ora» (l'attivo, la sessione viva), «Acceso ora» (la sonda
  // di poco fa), «Spento · visto acceso l'ultima volta oggi alle 14:32» (l'ultimo messaggio vero che il telefono ha
  // avuto da lui; «non ancora visto» se mai). → [tono, testo]
  function statoPcRiga(p, x, qui, ora = Date.now()) {
    const spento = `Spento · ${p.visto ? `visto acceso l'ultima volta ${quando(p.visto)}` : "non ancora visto"}`;
    if (p.qrNuovo) return ["warn", "Serve un QR nuovo"];
    if (!inLinea()) return ["", "Senza rete"];
    if (qui) return pronto() ? ["ok", "Collegato ora"] : S.pari === false || S.fase === "pc" ? ["", spento] : ["", "Mi collego…"];
    const fresca = !!x.ts && ora - x.ts < ACCESO_FRESCO;
    if (!x.stato && SONDE.has(p.id)) return ["", "Controllo…"];
    if (x.stato === "su" && fresca) return ["ok", "Acceso ora"];
    if (x.stato === "muto" && fresca) return ["warn", "Sul ponte, ma non risponde"];
    if (x.stato === "altro") return ["warn", "Associato a un altro telefono"];
    if (x.stato === "rete") return ["", "Senza rete"];
    return ["", spento];
  }
  function rigaDispositivo(p, blocco, ref = "", ora = Date.now()) {
    const x = DISP.get(p.id) || {}, qui = !!S.coppia && p.id === S.coppia.id;
    const info = infoDi(p);
    const tipo = "PC";
    const nome = String((info && typeof info.nome === "string" && info.nome) || p.nome || "").trim().slice(0, 40);
    const suo = nome && !/^(PC completo|Sola lettura)$/.test(nome) ? nome : "";   // (il nome di base dice solo il tipo)
    const ver = verOk(info && info.versione) || p.ver || "";
    const [tono, stato] = statoPcRiga(p, x, qui, ora);
    // come sta (3.96.7): «attivo», «silenzioso da 3 giorni — spento o disinstallato, non lo so», «non aggiornato…»; e l'ultimo aggiornamento
    const vivo = qui ? pronto() : x.stato === "su" && !!x.ts && ora - x.ts < ACCESO_FRESCO;
    const h = salute({ vivo, ultimo: p.visto || 0, ver, agg: p.agg || null }, ref, ora, false);
    const sta = [h.stato && h.stato.tono !== "ok" ? `<span class="${h.stato.tono}">${esc(h.stato.testo)}</span>` : h.stato ? esc(h.stato.testo) : "",
      h.vita.tono === "warn" ? esc(h.vita.testo.replace(/^non si sente [^—]*— /, "")) : "", h.agg ? esc(h.agg) : ""].filter(Boolean).join(" · ");
    // lo stato dell'associazione per primo: di questo iPhone (e se è collegato adesso), o ormai di un altro
    const par = x.stato === "altro" ? pillola("altro", "Associato a un altro telefono") : pillola("qui", "Associato a questo iPhone");
    // «Usa questo» (non per quello in uso); dimenticarlo è la riga trascinata a sinistra (3.96.8: niente più «Scollega» qui)
    const usa = qui ? "" : `<button type="button" class="dbtn" data-a="pc" data-id="${esc(p.id)}"${blocco ? " disabled" : ""}>Usa questo</button>`;
    return scorrevole("pc:" + p.id, suo || tipo, `<div class="dsp${qui ? " qui" : ""}" data-pc="${esc(p.id)}"><div class="d1"><span class="em" aria-hidden="true">💻</span><b>${esc(suo || tipo)}</b>${
      suo ? `<span class="dtipo">${tipo}</span>` : ""}${qui ? `<span class="duso">in uso</span>` : ""}${ver ? `<span class="dver">v${esc(ver)}</span>` : ""}</div><div class="d2 ${tono}" role="status">${par}<i></i>${esc(stato)}</div>${
      sta ? `<div class="d4">${sta}</div>` : ""}${usa ? `<div class="dazioni">${usa}</div>` : ""}</div>`, "", disPuoPc(p));
  }
  // Le due stampanti del PC attivo (etichette e A4): il nome scelto sul PC e se l'aiutante di stampa le vede adesso
  // (il comando `dispositivo`: `stampanti`; un PC di prima non le dice). (3.98.5) E quelle di ogni sua postazione
  // (`stampanti.stazioni`, come le ha dette lei), col nome che il medico ha dato a ognuna (`alias`) e «Rinomina»: un nome
  // solo sul PC e qui, mai quello in Windows. Il nome dato per primo, il nome vero sotto. «Rinomina» come per le
  // postazioni: solo per il PC attivo collegato, mai con una scrittura in volo.
  const ST_TIPO = { etichette: ["🏷️", "Etichette"], a4: ["📄", "A4"] };
  // come si dice una stampante nei testi: «Sala rossa etichette (Zebra ZD421)», o il nome vero
  const stMostra = (x) => (x && x.alias ? `${x.alias} (${x.nome})` : String((x && x.nome) || ""));
  function stampantiHtml() {
    const qui = S.coppia, info = qui ? infoDi(qui) : null;
    if (!qui) return "";
    const riga = (em, t, testo, tono = "", sotto = "") => `<div class="dsp dsta"><div class="d1"><span class="em" aria-hidden="true">${em}</span><b>${esc(t)}</b></div><div class="d2 ${tono}"><i></i>${esc(testo)}</div>${sotto}</div>`;
    if (!info) return riga("🖨️", "Stampanti", pronto() ? "Controllo…" : "Le dice il PC attivo, quando è collegato");
    const st = info.stampanti;
    if (!st || typeof st !== "object") return riga("🖨️", "Stampanti", "Questo PC non lo dice: aggiorna PS Assist sul PC");
    const puo = pronto(), volo = puo && scritturaInVolo();
    // «Rinomina», o il campo per il nome (la stessa forma del nome di una postazione)
    const rin = (sta, tipo, x) => {
      if (!puo || !x || !x.nome) return "";
      const k = `${sta || "qui"}|${tipo}`, r = S.stRin;
      if (r && r.k === k) {
        return `<div class="starin"><input id="strin" type="text" maxlength="40" enterkeyhint="done" autocomplete="off" value="${esc(r.testo)}" aria-label="Il nome di questa stampante sul PC" placeholder="${esc(String(x.nome).slice(0, 40))}"><button type="button" data-a="strinok"${r.invio ? " disabled" : ""}>${r.invio ? "Salvo…" : "Salva"}</button><button type="button" class="quiet" data-a="strinvia">Annulla</button></div>${
          r.errore ? `<p class="etierr" role="alert">${esc(r.errore)}</p>` : `<p class="stdesc">Il nome vale sul PC e qui: in Windows la stampante resta «${esc(String(x.nome).slice(0, 60))}», e si stampa sempre lì. Vuoto, torna il suo.</p>`}`;
      }
      return ` <button type="button" class="quiet starin1" data-a="strin" data-k="${esc(k)}" data-sta="${esc(sta || "")}" data-tipo="${tipo}" data-st="${esc(String(x.nome).slice(0, 80))}" data-nome="${esc(String(x.alias || "").slice(0, 40))}"${volo ? ` disabled title="${esc(CAMBIO_STAMPANTE)}"` : ""}>Rinomina</button>`;
    };
    const vero = (x) => (x && x.alias ? `<div class="d3">In Windows: ${esc(String(x.nome).slice(0, 80))}</div>` : "");
    const una = (tipo, x, sta = "", stato = null) => {
      const [em, t] = ST_TIPO[tipo];
      if (!x || !x.nome) return riga(em, t, sta ? "non scelta sulla postazione" : "non scelta: col dialogo del browser");
      const [testo, tono] = stato || [x.vista === true ? "connessa" : x.vista === false ? "non trovata dall'aiutante di stampa" : st.aiutante === false ? "aiutante di stampa non raggiungibile" : "stato non noto",
        x.vista === true ? "ok" : x.vista === false || st.aiutante === false ? "warn" : ""];
      return riga(em, `${t} · ${String(x.alias || x.nome).slice(0, 60)}`, testo, tono, vero(x) + rin(sta, tipo, x));
    };
    const ss = Array.isArray(st.stazioni) ? st.stazioni.filter((y) => y && typeof y === "object").slice(0, 4) : [];
    const pc = !st.etichette && !st.a4 ? riga("🖨️", "Nessuna stampante scelta", "Sul PC si stampa col dialogo del browser") : una("etichette", st.etichette) + una("a4", st.a4);
    if (!ss.length) return pc;
    // (con le postazioni: per chi è ognuna — prima questo PC, poi ogni postazione col suo nome)
    const sue = ss.map((y) => {
      const nome = String(y.nome || "Stazione di stampa").slice(0, 40);
      const corpo = y.dette === false ? riga("🖨️", "Stampanti", "Questa postazione non le dice: aggiorna PS Assist lì")
        : una("etichette", y.etichette, y.id || "", ["detta dalla postazione", ""]) + una("a4", y.a4, y.id || "", ["detta dalla postazione", ""]);
      return `<div class="dsotto">in ${esc(nome)}</div>${corpo}`;
    }).join("");
    return `<div class="dsotto">su ${esc(nomePc(qui))}</div>${pc}${sue}${volo ? `<p class="dperche" role="status">${esc(CAMBIO_STAMPANTE)}</p>` : ""}`;
  }
  const CAMBIO_STAMPANTE = "Finisce l'invio in corso, poi puoi rinominare le stampanti";
  // «Rinomina» una stampante del PC attivo (o di una sua postazione): un nome solo sul PC, una scrittura col suo numero.
  // Il PC controlla che la stampante sia ancora quella vista qui (`stampante`): cambiata intanto, niente.
  // Un PC di prima non conosce il comando: «Prima aggiorna PS Assist su …».
  const ST_VECCHIO = (nome) => `Prima aggiorna PS Assist su «${nome}»: questa versione non sa rinominare le stampanti`;
  function rinominaStampante() {
    const x = S.stRin;
    if (!x || x.invio || !pronto()) return;
    if (scritturaInVolo()) { x.errore = CAMBIO_STAMPANTE; return render(); }
    x.invio = true; x.errore = "";
    const pc = nomePc(S.coppia);
    const fatto = () => {
      if (S.stRin !== x) return;
      S.stRin = null;
      DISP.delete(S.coppia && S.coppia.id);
      caricaDispositivi(true);
      chiedi("richieste", {}, TEMPO, true).then((c) => { if (c) { S.catalogo = c; render(); } }, () => {});
    };
    scrivi("stampanteRinomina", { ...(x.sta ? { sta: x.sta } : {}), tipo: x.tipo, stampante: x.stampante, nome: String(x.testo || "").slice(0, 40) }, TEMPO, fatto, "")
      .then(fatto, (e) => { if (S.stRin === x) { x.invio = false; x.errore = e.inviata ? nonSo("il cambio di nome") : /sconosciuto/i.test(String(e.message)) ? ST_VECCHIO(pc) : e.message; render(); } });
  }
  // «Rinomina» una stazione del PC attivo: il nome solo lì (il PC lo dice poi dappertutto), una scrittura col suo
  // numero. Il numero della stazione: con una sola non c'è, e il PC sa qual è.
  function rinominaStazione() {
    const x = S.rinomina;
    if (!x || x.invio || !pronto()) return;
    x.invio = true; x.errore = "";
    const fatto = () => {
      if (S.rinomina !== x) return;
      S.rinomina = null;
      DISP.delete(S.coppia && S.coppia.id);
      caricaDispositivi(true);
      chiedi("richieste", {}, TEMPO, true).then((c) => { if (c) { S.catalogo = c; render(); } }, () => {});
    };
    scrivi("stazioneRinomina", { ...(x.sta ? { sta: x.sta } : {}), nome: String(x.testo || "").slice(0, 40) }, TEMPO, fatto, "")
      .then(fatto, (e) => { if (S.rinomina === x) { x.invio = false; x.errore = e.inviata ? nonSo("il cambio di nome") : e.message; render(); } });
  }
  // (3.96.7) La versione più nuova fra quelle che il telefono conosce (i suoi PC, le loro stazioni, le loro righe del
  // registro): chi è indietro «non è aggiornato»
  function versionePiuNuova(l) {
    const v = [];
    for (const p of l) {
      const info = infoDi(p), r = regDi(p);
      v.push(p.ver, info && info.versione, r && r.ver);
      for (const y of stazioniDi(info)) v.push(y.ver);
    }
    for (const x of REG.l || []) if (x.fa !== undefined) v.push(x.ver);
    return v.filter(verOk).sort((a, b) => verCmp(b, a))[0] || "";
  }
  // (3.99.5) L'ultima lettura non è riuscita: l'elenco resta, con l'ora in cui era vero e il perché
  function regVecchioHtml() {
    if (!REG.perche) return "";
    return `<p class="dvecchio" role="status">Elenco ${giorno(REG.ts) ? `(${esc(alle(REG.ts))})` : `delle ${hhmm(REG.ts)}`} — non aggiornato: ${esc(REG.perche)}</p>`;
  }
  // (3.99.5) Le righe nascoste con «Dimentica», contate; un tocco le mostra (il nome, che cosa sono, quando si sono viste),
  // ognuna con «Rimetti nell'elenco». Solo quelle che il registro ha ancora: le altre non si sono più annunciate.
  function nascostiHtml(l) {
    if (!l.length) return "";
    return `<button type="button" class="dnasc" data-a="nascmostra" aria-expanded="${!!S.nascAperti}">${l.length} ${l.length === 1 ? "nascosto" : "nascosti"} · ${S.nascAperti ? "Chiudi" : "Mostra"}</button>${
      !S.nascAperti ? "" : l.map((x) => `<div class="dsp dreg dnas"><div class="d1"><span class="em" aria-hidden="true">${x.kind === "stazione" ? "🖨️" : "💻"}</span><b>${esc(nomeReg(x))}</b><span class="dtipo">${
        TIPO_REG[x.kind] || TIPO_REG.pc}</span></div><div class="d2"><span class="dvisto">${esc(vistoReg(x))}</span></div><button type="button" class="drim" data-a="nascrimetti" data-id="${
        esc(x.h)}" aria-label="Rimetti «${esc(nomeReg(x))}» nell'elenco">Rimetti nell'elenco</button></div>`).join("")}`;
  }
  function vistaDispositivi() {
    const qui = S.coppia && S.coppia.id;
    // (3.96.8: senza quelle che se ne stanno andando — «Dimentica» —, e senza gli altri PC nascosti qui)
    const l = S.pcs.filter((p) => !p.provvisoria && !S.dimVia.has("pc:" + p.id)).sort((a, b) => (a.id === qui ? -1 : b.id === qui ? 1 : 0));   // l'attivo in cima
    // gli altri PC con PS Assist: quelli del registro che non sono di questo telefono (né stazioni dei suoi PC: stanno sopra)
    const miei = new Set(S.pcs.flatMap((p) => p.impronte || []));
    const mieiTag = new Set(l.map(regDi).filter(Boolean).flatMap((r) => [r.sta, ...(Array.isArray(r.stas) ? r.stas : [])]).filter((y) => y && y.tag).map((y) => y.tag));
    const nasc = nascostiLeggi();
    const daltri = (REG.l || []).filter((x) => !(x.tel && miei.has(x.tel)) && !(x.stz && x.stz.tag && mieiTag.has(x.stz.tag)) && !S.dimVia.has("reg:" + x.h));
    const altri = daltri.filter((x) => !nascosta(x, nasc)), nascosti = daltri.filter((x) => nascosta(x, nasc));
    const titolo = (t) => `<div class="dgruppo">${esc(t)}</div>`;
    const sotto = REG.stato === "controllo" && !REG.l ? `<div class="dsp"><div class="d2"><i></i>Controllo…</div></div>`
      : REG.stato === "no" && !REG.l ? `<div class="dsp"><div class="d2"><i></i>Elenco non disponibile adesso${REG.perche ? `: ${esc(REG.perche)}` : ""}</div></div>`
      : `${REG.l ? regVecchioHtml() : ""}${altri.length ? altri.map(rigaRegistro).join("") : REG.l ? `<div class="dsp"><div class="d2"><i></i>${nascosti.length ? "Nessun altro PC, oltre a quelli nascosti" : "Nessun altro PC negli ultimi 7 giorni"}</div></div>` : ""}${nascostiHtml(nascosti)}`;
    const indietro = S.fase !== "pronta" ? `<button class="grande quiet" data-a="dispvia">‹ Indietro</button>` : "";
    const blocco = scritturaInVolo();
    const ora = Date.now(), ref = versionePiuNuova(l);
    // le postazioni per prime (3.96.7, decisione del medico): per PC se ce n'è più d'uno con le sue
    const conSta = l.map((p) => ({ p, ss: stazioniHtml(p, ref) })).filter((y) => y.ss.length);
    const post = conSta.length ? conSta.map(({ p, ss }) => `${l.length > 1 ? `<div class="dsotto">su ${esc(nomePc(p))}</div>` : ""}${ss.join("")}`).join("")
      : `<div class="dsp"><div class="d2"><i></i>Nessuna postazione installata</div></div>`;
    // (3.96.8) «Trascina a sinistra per dimenticare», le prime volte: sotto il titolo della prima carta con una riga da trascinare
    const pcs = l.map((p) => rigaDispositivo(p, blocco, ref, ora)).join("") + disLeggi(ora).map((x) => rigaDisinstallato(x, ora)).join("");
    const sugg = S.dimHint ? [post, pcs, sotto].find((h) => h.includes('class="dsw')) : null;
    const hint = (h) => (sugg && h === sugg ? DIM_HINT : "");
    return `<main>${indietro}${stampaHtml()}<div class="carta dsps">${titolo("Postazioni infermiere")}${hint(post)}${post}</div>
      <div class="carta dsps">${titolo("PC di questo iPhone")}${hint(pcs)}${blocco && l.length > 1 ? `<p class="dperche" role="status">${esc(CAMBIO_NO)}</p>` : ""}${pcs}</div>
      <div class="carta dsps">${titolo("Stampanti")}${stampantiHtml() || `<div class="dsp"><div class="d2"><i></i>Le dice il PC attivo</div></div>`}</div>${
      sotto ? `<div class="carta dsps">${titolo("Altri PC con PS Assist")}${hint(sotto)}${sotto}</div>` : ""}</main>`;
  }

  // ----------------------------------------------------- «Dimentica» (3.96.8)
  // Richiesta del medico: in Dispositivi una riga trascinata a sinistra scopre, sul bordo destro, il bottone rosso
  // «Dimentica»; un tocco lì lo fa — il gesto e il tocco sono la conferma, niente altro da confermare. Una riga aperta
  // alla volta; il dito verso destra, un tocco altrove o la pagina che scorre la richiudono. La direzione si decide una
  // volta sola, appena il dito si è mosso (DIM_SOGLIA): in verticale la pagina scorre e la riga resta com'è. Il dito
  // muove solo un `transform` (niente ridisegni sotto il dito). Che cosa vuol dire, riga per riga:
  //   - un PC di questo iPhone: via tutto quello che il telefono tiene di lui — la chiave (la cassa), la sua riga della
  //     lista (con la versione, quando si è fatto sentire, quando lo si è usato), la copia su disco e i file aperti, dove
  //     stampa il telefono con lui, quello che dicono le sue sonde —; e il PC lo sa, se risponde: «scollega», come il
  //     «Scollega» di prima (nella sessione, o in una breve nella sua stanza). Se non risponde, sul telefono è dimenticato
  //     lo stesso, e lo si dice (DIM_LONTANO). L'attivo: la presa si chiude pulita e si passa a un altro PC — acceso,
  //     come sceglie l'apertura (pcDaUsare); nessuno acceso: l'ultimo usato, e il ricollegamento da sé fa il resto;
  //     nessun PC: la schermata per associarne uno. Fra gli «Altri PC» la sua riga del registro, e quelle delle sue
  //     postazioni, non tornano da sole: stanno fra i nascosti, contate.
  //   - una postazione infermiere (del PC attivo, collegato): il PC la scollega come «Scollega» nelle sue Impostazioni
  //     (il comando `stazioneScollega`, nella sessione: ponte-sw.js → stazione-sw.js, stmScollega). Le altre: si guardano.
  //   - un altro PC del registro: nascosto su questo iPhone (il registro sta sul ripetitore, e lì non cambia niente).
  //     (3.99.5) «N nascosti · Mostra», sotto gli «Altri PC», li mostra, ognuno con «Rimetti nell'elenco» (nascRimetti).
  //   - le stampanti: niente (sono della loro postazione).
  // Mai con un invio in corso (DIM_NO, come il cambio di PC). Senza dito — VoiceOver, una tastiera — il bottone c'è lo
  // stesso, col suo nome («Dimentica «Box 3»»): ci si arriva scorrendo i comandi della pagina, e il fuoco lo scopre.
  // Le funzioni del gesto e quelle che dimenticano: test/nodo/dimentica.mjs.
  const DIM_W = 96;          // quanto si apre la riga: il bottone rosso, largo per il pollice (e sempre più di 44 punti)
  const DIM_W2 = 192;        // (3.96.9) …con «Disinstalla» accanto: due bottoni
  const DIM_SOGLIA = 10;     // px di dito prima di decidere la direzione
  const DIM_VEL = 0.3;       // px/ms: un colpo di dito decide da sé (verso sinistra apre, verso destra chiude)
  const DIM_VIA_MS = 260;    // la riga che se ne va (app.css, .dsw.va)
  const DIM_NO = "Finisce l'invio in corso, poi puoi dimenticarlo";
  const DIM_LONTANO = "Dimenticato. Sul PC resta l'associazione finché non fai «Scollega l'iPhone» lì o un QR nuovo";
  const DIM_VECCHIO = "Questo PC non lo sa ancora fare: aggiorna PS Assist sul PC";
  const DIM_SUGG = "psassist.ponte.dimentica.v1", DIM_SUGG_N = 3;   // quante volte si è vista la riga «Trascina…» (un numero, niente altro)
  const DIM_HINT = `<p class="dimhint" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>Trascina a sinistra per dimenticare</p>`;
  const ICO_DIM = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';
  const NASCOSTI = "psassist.ponte.nascosti.v1", NASCOSTI_MAX = 100;   // gli «Altri PC» nascosti qui: impronte opache del registro, niente nomi
  const dimStaK = (p, y) => `sta:${p.id}:${(y && y.id) || ""}`;
  // La riga: il suo contenuto (che il dito porta) e, sotto, sul bordo destro, il bottone rosso — sempre nel documento, col
  // suo nome per VoiceOver; coperto finché la riga non si apre (o il fuoco non ci arriva). `attr`: quello che serve al comando.
  // (3.96.9) `dis`: anche «Disinstalla», l'ultimo a destra — la riga si apre il doppio (DIM_W2), e «Dimentica» passa al grigio.
  function scorrevole(k, chi, dentro, attr = "", dis = false) {
    return `<div class="dsw${dis ? " due" : ""}${S.dimAperta === k ? " aperta" : ""}" data-dk="${esc(k)}">${dentro}<button type="button" class="dimbtn" data-a="dimvia" data-dk="${esc(k)}"${attr} aria-label="Dimentica «${esc(chi)}»">${ICO_DIM}<span>Dimentica</span></button>${
      dis ? `<button type="button" class="dimbtn dis" data-a="disapri" data-dk="${esc(k)}"${attr} aria-label="Disinstalla PS Assist da «${esc(chi)}»">${ICO_DIS}<span>Disinstalla</span></button>` : ""}</div>`;
  }
  // ---- il gesto, senza il documento: la direzione (una volta sola), dove sta la riga sotto il dito, aperta o no a dito alzato
  // «x» la riga, «y» la pagina (la riga resta com'è), «» non ancora
  function dimDirezione(dx, dy) { return Math.hypot(dx, dy) < DIM_SOGLIA ? "" : Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y"; }
  // da 0 (chiusa) a -w (aperta), col dito — mai oltre il bottone; verso destra, chiusa, un elastico corto
  function dimPosto(base, dx, w = DIM_W) {
    const x = base + dx;
    return x > 0 ? Math.min(12, x / 4) : Math.max(x, -w);
  }
  // a dito alzato: un colpo deciso vale da sé; se no, aperta oltre la metà
  function dimFine(base, dx, v, w = DIM_W) { return v <= -DIM_VEL ? true : v >= DIM_VEL ? false : base + dx < -w / 2; }
  // ---- il gesto, nel documento (gli ascoltatori sono con gli altri gesti, più sotto)
  let dimG = null;      // il dito su una riga: { k, el, x0, y0, base, dir, dx, x, t, v, id }
  let dimTocco = 0;     // un trascinamento appena finito, o una riga chiusa toccandone un'altra: il clic che segue non conta
  let dimY = 0;         // dove stava la pagina quando la riga si è aperta (la pagina che scorre la chiude)
  let dimAnima = 0;     // una riga che se ne va, o che accenna il gesto: i ridisegni aspettano (render)
  let dimRaf = 0;
  const dimRiga = (k) => (k ? [...$app.querySelectorAll(".dsw")].find((x) => x.dataset.dk === k) || null : null);
  function dimChiudi() {
    const el = dimRiga(S.dimAperta);
    S.dimAperta = "";
    if (el) el.classList.remove("aperta");
  }
  function dimApri(k) {
    if (S.dimAperta && S.dimAperta !== k) dimChiudi();
    S.dimAperta = k; dimY = window.scrollY || 0;
    const el = dimRiga(k);
    if (el) el.classList.add("aperta");
    dimVisto();
  }
  function dimGiu(e) {
    if (e.button !== undefined && e.button > 0) return;
    if (dimG) dimSu({ type: "pointercancel", pointerId: dimG.id, timeStamp: e.timeStamp });   // (un dito di prima mai alzato qui: finito)
    const t = e.target, riga = t && t.closest ? t.closest(".dsw") : null;
    const aperta = !!riga && riga.dataset.dk === S.dimAperta;
    for (const x of $app.querySelectorAll(".dsw.peek")) x.classList.remove("peek");
    // una riga aperta e il dito altrove: si richiude (e il tocco su un'altra riga non fa altro)
    if (S.dimAperta && !aperta) { dimChiudi(); if (riga) dimTocco = Date.now(); }
    if (!riga || t.closest(".dimbtn, input, textarea") || S.dimVia.has(riga.dataset.dk)) return;
    const w = riga.classList && riga.classList.contains("due") ? DIM_W2 : DIM_W;
    dimG = { k: riga.dataset.dk, el: riga, x0: e.clientX, y0: e.clientY, base: aperta ? -w : 0, w, dir: "", dx: 0, x: 0, t: e.timeStamp || Date.now(), v: 0, id: e.pointerId };
  }
  function dimMuovi(e) {
    const g = dimG;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.dir) {
      g.dir = dimDirezione(dx, dy);
      if (!g.dir) return;
      if (g.dir === "y") { dimG = null; return; }   // la pagina scorre: la riga resta com'è
      trascino = true;   // (nessun ridisegno sotto il dito)
      if (S.dimAperta && S.dimAperta !== g.k) dimChiudi();
      g.el.classList.add("tira");
      try { g.el.setPointerCapture(e.pointerId); } catch { /* niente */ }
    }
    const t = e.timeStamp || Date.now();
    if (t > g.t) g.v = 0.7 * ((dx - g.dx) / (t - g.t)) + 0.3 * g.v;
    g.dx = dx; g.t = t; g.x = dimPosto(g.base, dx, g.w);
    // (la riga e il bottone attaccato a lei: solo i loro transform, una volta per fotogramma)
    if (!dimRaf) dimRaf = requestAnimationFrame(() => { dimRaf = 0; if (dimG === g) dimSposta(g.el, `translate3d(${g.x}px,0,0)`); });
  }
  // (la riga e i suoi bottoni — uno, o due con «Disinstalla»)
  const dimSposta = (el, t) => { for (const x of el.children ? [...el.children] : [el.firstElementChild, el.lastElementChild]) if (x) x.style.transform = t; };
  function dimSu(e) {
    const g = dimG;
    if (!g || e.pointerId !== g.id) return;
    dimG = null;
    if (g.dir !== "x") return;   // un tocco: il clic fa il suo
    dimTocco = Date.now();
    if (dimRaf) { cancelAnimationFrame(dimRaf); dimRaf = 0; }
    const t = e.timeStamp || Date.now(), v = t - g.t > 100 ? 0 : g.v;   // (fermo prima di alzare il dito: nessun colpo)
    g.el.classList.remove("tira");
    dimSposta(g.el, "");   // (la molla: da dove stanno a dove vanno, app.css)
    if (e.type !== "pointercancel" && dimFine(g.base, g.dx, v, g.w)) dimApri(g.k);
    else if (S.dimAperta === g.k) dimChiudi();
    trascino = false;
    if (rinviato && !premuto && !dimAnima) { rinviato = false; render(); }
  }
  // (in cattura, prima dei gesti) il clic che segue un trascinamento, o la riga chiusa toccandone un'altra, non conta; un
  // tocco sulla riga aperta la richiude. true: il clic finisce qui
  function dimClic(e) {
    const riga = e.target && e.target.closest ? e.target.closest(".dsw") : null;
    if (!riga) return false;
    const btn = !!e.target.closest(".dimbtn");
    if (Date.now() - dimTocco < 450 && !btn) { dimTocco = 0; return true; }
    if (S.dimAperta && riga.dataset.dk === S.dimAperta && !btn) { dimChiudi(); return true; }
    return false;
  }
  // il fuoco sul bottone (VoiceOver, la tastiera): la riga si apre, e il bottone si vede
  function dimFuoco(e) {
    const b = e.target && e.target.closest ? e.target.closest(".dimbtn") : null, riga = b && b.closest(".dsw");
    if (riga && !dimG && S.dimAperta !== riga.dataset.dk && !S.dimVia.has(riga.dataset.dk)) dimApri(riga.dataset.dk);
  }
  function dimScorre() { if (S.dimAperta && !dimG && Math.abs((window.scrollY || 0) - dimY) > 8) dimChiudi(); }
  // la riga se ne va: si chiude in altezza; il ridisegno dopo (che non la mette più) aspetta
  function dimVa(k) {
    S.dimVia.add(k);
    if (S.dimAperta === k) S.dimAperta = "";
    const el = dimRiga(k);
    if (!el) return;
    el.style.height = el.offsetHeight + "px";
    void el.offsetHeight;   // (la misura di partenza: da lì l'altezza va a zero)
    el.classList.add("va");
    clearTimeout(dimAnima);
    dimAnima = setTimeout(() => { dimAnima = 0; if (!premuto && !trascino) { rinviato = false; render(); } }, DIM_VIA_MS);
  }
  // «Trascina a sinistra per dimenticare»: le prime DIM_SUGG_N aperture di Dispositivi, e mai più dopo una riga aperta col dito
  function dimSuggerisci() {
    let n = DIM_SUGG_N;
    try { n = Number(localStorage.getItem(DIM_SUGG)) || 0; } catch { /* senza memoria: niente riga */ }
    S.dimHint = n < DIM_SUGG_N;
    if (S.dimHint) try { localStorage.setItem(DIM_SUGG, String(n + 1)); } catch { /* niente */ }
  }
  function dimVisto() { try { if ((Number(localStorage.getItem(DIM_SUGG)) || 0) < DIM_SUGG_N) localStorage.setItem(DIM_SUGG, String(DIM_SUGG_N)); } catch { /* niente */ } }
  // …e, con quella riga, la prima riga da trascinare accenna il gesto, una volta (i ridisegni aspettano che finisca)
  function dimAccenna() {
    if (!S.dimHint || S.dimAperta || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    const el = $app.querySelector(".dsw");
    if (!el) return;
    el.classList.add("peek");
    clearTimeout(dimAnima);
    dimAnima = setTimeout(() => { dimAnima = 0; if (rinviato && !premuto && !trascino) { rinviato = false; render(); } }, 1600);
  }
  // ---- gli altri PC nascosti qui: { "h:<riga del registro>" | "t:<impronta del telefono associato>": { tel, ts } }
  let nascMem = null;   // (senza la memoria del telefono valgono finché l'app è aperta)
  function nascostiLeggi() {
    if (nascMem) return nascMem;
    try { const o = JSON.parse(localStorage.getItem(NASCOSTI) || "null"); nascMem = o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch { nascMem = {}; }
    return nascMem;
  }
  function nascostiAggiungi(voci) {
    const l = Object.entries({ ...nascostiLeggi(), ...voci }).filter(([, m]) => m && typeof m === "object")
      .sort((a, b) => (Number(b[1].ts) || 0) - (Number(a[1].ts) || 0)).slice(0, NASCOSTI_MAX);
    nascMem = Object.fromEntries(l);
    try { localStorage.setItem(NASCOSTI, JSON.stringify(nascMem)); } catch { /* solo finché l'app è aperta */ }
  }
  // nessun PC più su questo telefono (dimentica): né gli altri PC nascosti (senza un PC il registro non si legge), né il conto
  // della riga «Trascina…» (con un PC nuovo si ricomincia)
  function dimTuttoVia() {
    nascMem = {};
    try { localStorage.removeItem(NASCOSTI); localStorage.removeItem(DIM_SUGG); } catch { /* niente */ }
  }
  // Nascosta finché il medico non la rimette nell'elenco (nascRimetti). Da sola torna in un caso solo: è una riga che questo
  // telefono riceve intera (il suo PC) e dice un'associazione (`tel`) diversa da quella di quando la si è nascosta. Le
  // righe d'altri (dalla 3.94 a metà, con `quando`) non la dicono mai: da sole non tornano.
  function nascosta(x, o = nascostiLeggi()) {
    const m = (x && x.h && o["h:" + x.h]) || (x && x.tel && o["t:" + x.tel]) || null;
    return !!m && !(x.tel && x.tel !== m.tel);
  }
  // (3.99.5) «Rimetti nell'elenco»: via il segno di questa riga (per la riga, e per la sua associazione se la dice)
  function nascRimetti(h) {
    const o = { ...nascostiLeggi() }, x = (REG.l || []).find((y) => y && y.h === h);
    delete o["h:" + h];
    if (x && x.tel) delete o["t:" + x.tel];
    nascMem = o;
    try { localStorage.setItem(NASCOSTI, JSON.stringify(o)); } catch { /* solo finché l'app è aperta */ }
    render();
  }
  // ---- che cosa fa «Dimentica»
  function dimenticaRiga(b) {
    const k = String((b && b.dataset && b.dataset.dk) || ""), i = k.indexOf(":"), tipo = k.slice(0, i), resto = k.slice(i + 1);
    if (!k || i < 0 || S.dimVia.has(k)) return null;
    if (tipo === "pc") return dimenticaPc(resto);
    if (tipo === "sta") return dimenticaStazione(k, b.dataset.sta || "", b.dataset.nome || "");
    if (tipo === "reg") return nascondiReg(resto);
    return null;
  }
  // Un PC di questo iPhone. → true (il PC lo sa), false (non ha risposto), null (niente fatto)
  async function dimenticaPc(id) {
    const p = S.pcs.find((x) => x.id === id && !x.provvisoria);
    if (!p || S.scollegaVia.has(id)) return null;
    if (scritturaInVolo()) { dimChiudi(); avviso(DIM_NO, "warn"); return null; }
    // (3.97.1) modifiche dal telefono ancora per lui: lo si dice prima, e «Dimentica» va toccato di nuovo (entro 6 secondi)
    const nAz = azAperteDi(id).length, arm = S.azArmaDim;
    if (nAz && !(arm && arm.id === id && Date.now() - arm.ts < 6000 && Date.now() - arm.ts > 800)) {
      if (!(arm && arm.id === id && Date.now() - arm.ts <= 800)) { S.azArmaDim = { id, ts: Date.now() }; avviso(`${azPerse(nAz)}: tocca di nuovo «Dimentica» per dimenticare «${nomePc(p)}»`, "warn", false, null, 6000); }
      return null;
    }
    S.azArmaDim = null;
    const attivo = !!S.coppia && S.coppia.id === id, vista = S.vista.nome === "dispositivi" ? { nome: "dispositivi", ep: "" } : null;
    S.scollegaVia.add(id);
    dimVa("pc:" + id);
    // il PC lo sa: nella sessione di adesso (l'attivo collegato) — un PC di prima non conosce «scollega»: almeno la sessione
    // finisce («esci») —, se no più sotto, in una breve nella sua stanza
    let detto = null;
    if (attivo && S.canale && pronto()) {
      detto = await chiedi("scollega", {}, 2500, true).then(() => true, () => false);
      if (!detto) await Promise.race([chiedi("esci", {}, 2000).catch(() => {}), pausa(2000)]);
    }
    if (attivo) lasciaPc();
    dimTogliPc(p);
    S.scollegaVia.delete(id); S.dimVia.delete("pc:" + id);
    const poi = attivo ? prossimoPc(vista) : Promise.resolve();
    if (detto === null) detto = await sessioneBreve(p, "scollega", SCOLLEGA_MS).catch(() => false);
    await poi;
    avviso(detto ? `«${nomePc(p)}» dimenticato: lo sa anche il PC` : DIM_LONTANO, detto ? "" : "warn", false, null, detto ? 0 : 7000);
    return detto;
  }
  // L'attivo dimenticato: la presa si chiude pulita (1000), le domande che aspettano finiscono come a sessione chiusa, e in
  // memoria di lui non resta niente (le chiavi, quello che ha mandato)
  function lasciaPc() {
    chiudiAttese();
    chiudiPresa();
    S.canale = null; S.saluto = null; S.nSessione = ""; S.chiavi = null; S.chiaviProssima = null; S.entra = []; S.stanze = []; S.codice = "";
    S.coppia = null;
    svuota(); zitto();
  }
  // Tutto quello che il telefono tiene di un PC, via (la sessione e la presa le chiude lasciaPc)
  function dimTogliPc(p) {
    const id = p.id, ts = Date.now(), voci = {};
    // fra gli «Altri PC» non torna da solo: la sua riga del registro, e le sue postazioni, fra i nascosti (contate, e si rimettono)
    const r = regDi(p);
    if (r) {
      voci["h:" + r.h] = { tel: r.tel || "", ts };
      const tag = new Set([r.sta, ...(Array.isArray(r.stas) ? r.stas : [])].filter((y) => y && y.tag).map((y) => y.tag));
      for (const y of REG.l || []) if (y && y.h && y.stz && y.stz.tag && tag.has(y.stz.tag)) voci["h:" + y.h] = { tel: y.tel || "", ts };
    }
    for (const t of p.impronte || []) voci["t:" + t] = { tel: t, ts };
    if (Object.keys(voci).length) nascostiAggiungi(voci);
    S.pcs = S.pcs.filter((x) => x.id !== id);
    S.pcsGrezze = (S.pcsGrezze || []).filter((x) => !x || x.id !== id);
    if (S.attivo === id) S.attivo = "";
    if (S.attivoPrima === id) S.attivoPrima = "";
    cassaTogli(id); discoTogli(id);   // la chiave; la copia su disco e i file aperti
    azTogliPc(id);   // (3.97.1: e le sue modifiche in coda — chi lo dimentica è stato avvisato prima: azPerse)
    DISP.delete(id); S.azzerato.delete(id);
    if (giroPc && giroPc.da === id) giroPc = null;
    delete doveMem[id];
    try { const o = JSON.parse(localStorage.getItem(DOVE) || "null"); if (o && typeof o === "object" && id in o) { delete o[id]; localStorage.setItem(DOVE, JSON.stringify(o)); } } catch { /* niente */ }
    salvaPcs();
  }
  // Dopo l'attivo: un altro PC acceso (come all'apertura), se no l'ultimo usato — e il ricollegamento da sé fa il resto;
  // nessuno: la schermata per associarne uno. In Dispositivi si resta lì.
  async function prossimoPc(vista) {
    const resto = S.pcs.filter((p) => !p.provvisoria);
    if (!resto.length) return dimentica("senza");
    const p = pcDaUsare(resto, "", DISP) || resto.slice().sort((a, b) => (b.usato || 0) - (a.usato || 0) || (b.visto || 0) - (a.visto || 0))[0];
    await attivaPc(p.id, true);
    if (vista && S.coppia === p && S.vista.nome === "lista") { S.vista = vista; render(); }
    accendi();
  }
  // Una postazione del PC attivo: il PC la scollega (stmScollega, come «Scollega» nelle sue Impostazioni), e da lì non va
  // più niente. Il suo numero (`sta`) se il PC l'ha detto (con più d'una); con una sola il PC controlla il nome.
  function dimenticaStazione(k, sta, nome) {
    const pc = S.coppia, chi = String(nome || "Stazione di stampa").slice(0, 40);
    if (!pc || !pronto() || !k.startsWith(`sta:${pc.id}:`)) { dimChiudi(); avviso("Il PC non risponde adesso: riprova quando è collegato", "warn"); return null; }
    if (scritturaInVolo()) { dimChiudi(); avviso(DIM_NO, "warn"); return null; }
    dimVa(k);
    let finito = false;
    const fatto = () => {
      if (finito) return;
      finito = true;
      avviso(`«${chi}» dimenticata: «${nomePc(pc)}» non ci stampa più`);
      if (S.coppia !== pc) { S.dimVia.delete(k); return; }
      // (l'elenco di adesso, dal PC: senza di lei; e la stampante del telefono, se era lei, torna quella del PC)
      caricaDispositivi(true).finally(() => { S.dimVia.delete(k); render(); });
      chiedi("richieste", {}, TEMPO, true).then((c) => { if (c) { S.catalogo = c; render(); } }, () => {});
    };
    return scrivi("stazioneScollega", { ...(sta ? { sta } : {}), nome: String(nome || "").slice(0, 40) }, TEMPO, fatto, "")
      .then(() => { fatto(); return true; }, (e) => {
        S.dimVia.delete(k); render();
        avviso(e.inviata ? nonSo(`«Dimentica» di «${chi}»`) : /sconosciuto/i.test(String(e.message)) ? DIM_VECCHIO : e.message, "err", !!e.inviata);
        return false;
      });
  }
  // Un altro PC del registro (o una stazione d'altri): nascosto qui, finché non lo si rimette nell'elenco. Il ripetitore non lo sa.
  function nascondiReg(h) {
    const x = (REG.l || []).find((y) => y && y.h === h);
    if (!x) return null;
    const k = "reg:" + h;
    dimVa(k);
    nascostiAggiungi({ ["h:" + h]: { tel: x.tel || "", ts: Date.now() } });
    S.dimVia.delete(k);
    avviso(`«${nomeReg(x)}» ${x.kind === "stazione" ? "nascosta" : "nascosto"} su questo iPhone: ${x.kind === "stazione" ? "la" : "lo"} ritrovi in fondo agli «Altri PC», in «nascosti · Mostra»`);
    return true;
  }

  // ----------------------------------------------------- «Disinstalla» (3.96.9)
  // Richiesta del medico: dal telefono, PS Assist via da un PC — l'estensione da Chrome, i suoi dati, le sue cartelle (dove
  // l'aiutante di stampa lo fa: la conferma lo dice, disPromessa). La riga
  // trascinata a sinistra scopre, accanto a «Dimentica», «Disinstalla» — solo dove questo telefono comanda: i suoi PC (l'attivo
  // nella sua sessione, gli altri in una sessione breve nella loro stanza: sessioneCmd) e le Stampe Infermeria del PC attivo
  // collegato (il PC passa il comando alla stazione nel suo canale cifrato). Mai fra gli «Altri PC», mai su un PC che ormai è
  // di un altro telefono. Non si disfa: un foglio con una conferma esplicita, il bottone rosso col nome. Mai con un invio in
  // corso. Il comando sta nella sessione di sempre (`disinstalla`, `stazioneDisinstalla`): il sì del PC, poi i suoi passi
  // (l'evento `disinstalla`) — fuori dal registro, le cartelle con l'aiutante di stampa, i dati, via da Chrome
  // (extension/disinstalla-sw.js) — e alla fine detto com'è andata davvero: che cosa è tolto, che cosa resta e come si toglie.
  // Un PC disinstallato è dimenticato come con «Dimentica» (la chiave, la copia, la riga), e resta in Dispositivi 7 giorni:
  // «disinstallata dal telefono oggi alle 14:32». Un PC (o una stazione) di prima risponde «Comando sconosciuto»: prima va
  // aggiornato lì. Le funzioni: test/nodo/disinstalla.mjs.
  const DIS_NO = "Finisce l'invio in corso, poi puoi disinstallarlo";
  const DIS_SPENTO = "È spento: si può disinstallare solo quando è acceso";
  const DIS_SPENTA = "È spenta: si può disinstallare solo quando è accesa";
  const DIS_PC_MS = 8e3;         // il sì del PC
  const DIS_PASSI_MS = 60e3;     // i passi sul PC (l'aiutante, i dati), dopo il sì
  const DIS_STA_MS = 150e3;      // …su una stazione, attraverso il PC (finisce prima un foglio in stampa)
  const DISINST = "psassist.ponte.disinstallati.v1", DISINST_MS = 7 * 864e5, DISINST_MAX = 10;   // i PC disinstallati da qui: il nome e quando, niente altro
  const ICO_DIS = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20M9.5 7.5l5 5M14.5 7.5l-5 5"/></svg>';
  // un PC di questo telefono su cui «Disinstalla» si offre: suo (non uno appena inquadrato, non uno che vuole un QR nuovo, non
  // uno che ormai è di un altro telefono)
  const disPuoPc = (p) => !!p && !p.provvisoria && !p.qrNuovo && (DISP.get(p.id) || {}).stato !== "altro";
  // …una postazione: del PC attivo collegato, e una Stampa Infermeria (un PC intero che fa da stazione ha il suo telefono)
  const disPuoSta = (p, y) => !!S.coppia && p.id === S.coppia.id && pronto() && !!y && y.solo !== false;
  // ---- i PC disinstallati da qui (7 giorni): { nome, quando }
  function disLeggi(ora = Date.now()) {
    try {
      const l = JSON.parse(localStorage.getItem(DISINST) || "[]");
      return Array.isArray(l) ? l.filter((x) => x && typeof x.nome === "string" && Number.isFinite(x.quando) && ora - x.quando < DISINST_MS && x.quando <= ora + 60e3).slice(0, DISINST_MAX) : [];
    } catch { return []; }
  }
  function disRicorda(nome, ora = Date.now()) {
    const l = [{ nome: String(nome || "PC").slice(0, 40), quando: ora }, ...disLeggi(ora)].slice(0, DISINST_MAX);
    try { localStorage.setItem(DISINST, JSON.stringify(l)); } catch { /* solo finché l'app è aperta: niente */ }
  }
  function rigaDisinstallato(x, ora = Date.now()) {
    const h = salute({ tolta: { quando: x.quando, come: "telefono" } }, "", ora, true);
    return `<div class="dsp via"><div class="d1"><span class="em" aria-hidden="true">💻</span><b>${esc(x.nome)}</b><span class="dtipo">PC</span></div><div class="d2">${
      pillola("no", h.stato.testo)}<i></i>${esc(h.vita.testo)}</div></div>`;
  }
  // ---- i passi, come li dice il PC (solo quello che si conosce)
  const DIS_DISCO = new Set(["avviata", "senza", "no"]);
  function disPulisci(q) {
    const o = {};
    if (!q || typeof q !== "object") return o;
    for (const k of ["ricevuto", "registro", "dati", "installata"]) if (typeof q[k] === "boolean") o[k] = q[k];
    if (DIS_DISCO.has(q.disco)) o.disco = q.disco;
    if (Number.isSafeInteger(q.pagine)) o.pagine = q.pagine;
    if (q.chrome === "ora" || q.chrome === false) o.chrome = q.chrome;
    // (3.99.4) perché l'aiutante di stampa non ha cancellato le cartelle (i suoi controlli, prima di toccare niente): le
    // parole del PC, corte, come testo — una riga sola, niente caratteri di controllo
    if (o.disco === "no" && typeof q.why === "string") { const w = q.why.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120); if (w) o.why = w; }
    return o;
  }
  // Com'è andata, in parole: che cosa è tolto, che cosa resta e come si toglie (`tipo`: "pc" o "sta")
  function disEsitoTesto(q, tipo) {
    const f = [], cmd = tipo === "sta" ? "«Disinstalla Stampa Infermeria.cmd»" : "disinstalla.cmd";
    const chrome = q.chrome === "ora" ? "Tolta da Chrome" : q.chrome === false ? "Non si è tolta da Chrome" : "";
    const dati = q.dati === true ? "cancellati i dati" : q.dati === false ? "i dati non si sono cancellati tutti" : "";
    if (chrome && dati) f.push(`${chrome} e ${dati}.`);
    else if (chrome || dati) f.push(`${(chrome || dati).replace(/^./, (c) => c.toUpperCase())}.`);
    if (q.chrome === undefined && q.dati === undefined) f.push("Ha ricevuto il comando, poi il collegamento si è chiuso: non so fin dove è arrivata.");
    else if (q.chrome === undefined) f.push("Non so se si è tolta da Chrome: il collegamento si è chiuso prima.");
    if (q.chrome === false) f.push("Toglila a mano su quel PC: chrome://extensions, «Rimuovi».");
    // (3.97.0) la build intera caricata da uno zip estratto (niente installata.json): quella cartella l'aiutante non la tocca
    if (q.disco === "avviata" && tipo === "pc" && q.installata === false) f.push("Cartelle su disco: l'aiutante di stampa sta cancellando la sua; la cartella da cui Chrome caricava PS Assist (uno zip estratto) resta, e si cancella a mano.");
    else if (q.disco === "avviata") f.push("Cartelle su disco: l'aiutante di stampa ha controllato la cartella e ha cominciato a cancellarla; se ci è riuscito non lo so ancora. Su quel PC guarda che %LOCALAPPDATA%\\PSAssist non ci sia più (com'è andata è scritto in %TEMP%\\psassist-disinstalla.log); se c'è, la toglie " + (tipo === "sta" ? "«Disinstalla Stampa Infermeria.cmd»" : "disinstalla.cmd") + ".");
    else if (q.disco === "senza") f.push("Cartelle su disco: su quel PC non c'è l'aiutante di stampa; la cartella da cui Chrome la caricava resta, e si cancella a mano.");
    else if (q.disco === "no") f.push(`Sul disco resta la cartella di PS Assist${q.why ? ` — l'aiutante di stampa non l'ha cancellata: «${q.why}»` : ""}: si toglie con ${cmd} su quel PC.`);
    else f.push(`Cartelle su disco: non so; se restano, si tolgono con ${cmd} su quel PC.`);
    if (tipo === "pc" && (q.pagine === 0 || q.pagine === -1)) f.push("Nel sito del gestionale restano le note del pannello (nessuna sua scheda era aperta): si tolgono da Chrome, «Cancella dati di navigazione».");
    if (q.registro === false) f.push("Fra gli altri PC può restare fino a 7 giorni.");
    if (tipo === "pc") f.push("Restano solo i file che avevi scaricato nella cartella Download.");
    return f.join(" ");
  }
  // ---- il foglio: la conferma, i passi mentre arrivano, com'è andata
  function disApri(b) {
    const k = String((b && b.dataset && b.dataset.dk) || ""), i = k.indexOf(":"), tipo = k.slice(0, i), resto = k.slice(i + 1);
    dimChiudi();
    if (scritturaInVolo()) { avviso(DIS_NO, "warn"); return null; }
    if (tipo === "pc") {
      const p = S.pcs.find((x) => x.id === resto);
      if (!disPuoPc(p)) return null;
      S.dis = { fase: "conferma", tipo: "pc", id: p.id, nome: nomePc(p), passi: {} };
    } else if (tipo === "sta") {
      const pc = S.coppia;
      if (!pc || !pronto() || !k.startsWith(`sta:${pc.id}:`)) { avviso("Il PC non risponde adesso: riprova quando è collegato", "warn"); return null; }
      S.dis = { fase: "conferma", tipo: "sta", id: pc.id, sta: String(b.dataset.sta || ""), nome: String(b.dataset.nome || "Stazione di stampa").slice(0, 40), pc: nomePc(pc), passi: {} };
    } else return null;   // (gli «Altri PC», le stampanti: mai)
    render();
    return S.dis;
  }
  // (3.97.0) La conferma promette solo quello che succederà. Un PC lo dice nel `dispositivo` (`togli`, extension/
  // disinstalla-sw.js, disCartelle): "tutto" (l'aiutante toglie %LOCALAPPDATA%\PSAssist, e l'estensione gira da lì),
  // "aiutante" (la toglie, ma Chrome la carica da un'altra cartella), "no" (nessun aiutante che lo faccia). Un PC di prima
  // non lo dice: allora «se l'aiutante lo sa fare». Una Stampa Infermeria è sempre installata lì, con l'aiutante.
  function disPromessa(x) {
    if (x.tipo === "sta") return "Tolgo l'estensione da Chrome e cancello i suoi dati e, con l'aiutante di stampa, la sua cartella su quel PC.";
    const t = ((DISP.get(x.id) || {}).info || {}).togli;
    if (t === "tutto") return "Tolgo l'estensione da Chrome e cancello i suoi dati e la sua cartella su quel PC.";
    if (t === "aiutante") return "Tolgo l'estensione da Chrome e cancello i suoi dati e la cartella dell'aiutante di stampa. La cartella da cui Chrome la carica (uno zip estratto) resta: si cancella a mano.";
    if (t === "no") return "Tolgo l'estensione da Chrome e cancello i suoi dati. Le cartelle su disco restano: si cancellano a mano su quel PC.";
    return "Tolgo l'estensione da Chrome e cancello i suoi dati. Le cartelle su disco solo se l'aiutante di stampa di quel PC lo sa fare: alla fine ti dico com'è andata.";
  }
  function disChiudi() { if (S.dis && S.dis.fase !== "invio" && S.dis.fase !== "lavoro") { S.dis = null; render(); } }
  function foglioDisinstalla() {
    const x = S.dis;
    if (!x) return "";
    const chi = esc(x.nome), lavora = x.fase === "invio" || x.fase === "lavoro", inVolo = x.fase === "conferma" && scritturaInVolo();
    const passo = (testo, v) => `<li class="${v === true ? "ok" : v === false ? "no" : ""}"><span aria-hidden="true">${v === true ? "✓" : v === false ? "—" : "…"}</span>${esc(testo)}</li>`;
    const q = x.passi || {};
    const passi = `<ul class="dispassi">${passo("Comando ricevuto", x.fase === "invio" ? undefined : true)}${passo("Fuori dall'elenco dei PC", q.registro)}${
      passo(q.disco === "avviata" ? "Cartelle su disco: le cancella l'aiutante" : q.disco ? "Cartelle su disco: restano" : "Cartelle su disco", q.disco === undefined ? undefined : q.disco === "avviata")}${
      passo("Dati di PS Assist cancellati", q.dati)}${passo("Tolta da Chrome", q.chrome === undefined ? undefined : q.chrome === "ora")}</ul>`;
    const corpo = x.fase === "conferma"
      ? `<p class="disdom">Disinstallo PS Assist da «${chi}»?</p><p class="stdesc">${disPromessa(x)} Non si può annullare.</p>${
        x.tipo === "pc" && azAperteDi(x.id).length ? `<p class="stdesc warn" role="alert">${esc(azPerse(azAperteDi(x.id).length))}.</p>` : ""}${
        inVolo ? `<p class="stdesc warn" role="status">${esc(DIS_NO)}</p>` : ""}<button type="button" class="grande rosso" data-a="disok"${inVolo ? " disabled" : ""}>Disinstalla da «${chi}»</button><button type="button" class="grande quiet" data-a="dischiudi">Annulla</button>`
      : lavora ? `<p class="disdom">Disinstallo da «${chi}»…</p>${passi}<p class="stdesc">Resta qui finché ${x.tipo === "sta" ? "la stazione" : "il PC"} non ha finito.</p>`
      : x.fase === "esito" ? `<div class="stok" role="status">Disinstallata</div><p class="disesito" role="status">${esc(x.testo)}</p>${passi}<button type="button" class="grande" data-a="dischiudi">Fatto</button>`
      : `<p class="stdesc err" role="alert">${esc(x.testo)}</p><button type="button" class="grande quiet" data-a="dischiudi">Chiudi</button>`;
    return `<div class="foglio" role="dialog" aria-modal="true" aria-label="Disinstalla PS Assist"><button type="button" class="velo"${lavora ? "" : ' data-a="dischiudi"'} aria-label="Chiudi"${lavora ? " disabled" : ""}></button>
      <div class="pannello" data-k="dis"><div class="capo"><b>${x.tipo === "sta" ? "🖨️" : "💻"} ${chi}</b>${lavora ? "" : `<button type="button" class="chiudi" data-a="dischiudi">${x.fase === "esito" ? "Fatto" : x.fase === "conferma" ? "Annulla" : "Chiudi"}</button>`}</div>
      <div class="carta stcarta discarta">${corpo}</div></div></div>`;
  }
  function disErrore(x, testo) { if (S.dis === x) { x.fase = "errore"; x.testo = testo; render(); } return false; }
  // i passi che arrivano dal PC (l'evento `disinstalla`, nella sessione dell'attivo o in quella breve)
  function disEvento(d, x = S.dis) {
    if (!x || (x.fase !== "invio" && x.fase !== "lavoro") || !d || !d.passi || typeof d.passi !== "object") return;
    x.passi = { ...x.passi, ...disPulisci(d.passi) };
    if (d.fine) x.fine = true;
    render();
  }
  // fino ai passi finiti (`fine`), al tempo, o al PC che se ne va (`via()`)
  function disAspetta(x, ms, via = () => false) {
    return new Promise((ok) => {
      const t0 = Date.now();
      const giro = setInterval(() => { if (x.fine || Date.now() - t0 >= ms || via()) { clearInterval(giro); ok(); } }, 250);
    });
  }
  const disVecchio = (nome) => `Prima aggiorna PS Assist su «${nome}»: questa versione non sa disinstallarsi dal telefono`;
  // «Disinstalla da «Box 7»», toccato nel foglio. → true (il PC ha detto di sì), false, null (niente fatto)
  async function disinstallaRiga() {
    const x = S.dis;
    if (!x || x.fase !== "conferma") return null;
    if (scritturaInVolo()) { avviso(DIS_NO, "warn"); render(); return null; }
    x.fase = "invio"; x.passi = {}; x.fine = false;
    render();
    return x.tipo === "sta" ? disStazione(x) : disPc(x);
  }
  async function disPc(x) {
    const p = S.pcs.find((y) => y.id === x.id);
    if (!disPuoPc(p)) return disErrore(x, "Questo PC non è più su questo iPhone");
    const attivo = !!S.coppia && S.coppia.id === p.id;
    let r;
    if (attivo) {
      if (!S.canale || !pronto()) return disErrore(x, DIS_SPENTO);
      try { r = { stato: "ok", ok: true, risposta: { ok: true, dati: await chiedi("disinstalla", {}, DIS_PC_MS, false, { rq: nuovoRq() }) } }; }
      catch (e) { r = e && e.dalPc ? { stato: "ok", ok: false, risposta: { ok: false, errore: e.message } } : { stato: e && e.inviata ? "muto" : "giu", ok: false }; }
      if (r.ok && S.dis === x) { x.fase = "lavoro"; render(); }
      if (r.ok) await disAspetta(x, DIS_PASSI_MS, () => !S.coppia || S.coppia.id !== p.id || !pronto());
    } else {
      r = await sessioneCmd(p, "disinstalla", DIS_PC_MS, { args: { rq: nuovoRq() }, dopo: DIS_PASSI_MS,
        ascolta: (d) => { if (d.re === 1) { if (S.dis === x) { x.fase = "lavoro"; render(); } } else if (d.evento === "disinstalla") disEvento(d, x); } });
    }
    if (!r.ok) {
      if (r.stato === "giu") return disErrore(x, DIS_SPENTO);
      if (r.stato === "muto") return disErrore(x, `«${x.nome}» non ha risposto: non so se ha ricevuto il comando. Riprova fra poco`);
      return disErrore(x, /sconosciuto/i.test(String(r.risposta && r.risposta.errore)) ? disVecchio(x.nome) : String((r.risposta && r.risposta.errore) || "Non riuscito sul PC"));
    }
    // il PC ha detto di sì: sul telefono è dimenticato come con «Dimentica», e ricordato «disinstallato» per 7 giorni
    const vista = S.vista.nome === "dispositivi" ? { nome: "dispositivi", ep: "" } : null;
    const ancora = !!S.coppia && S.coppia.id === p.id;
    if (ancora) lasciaPc();
    dimTogliPc(p);
    disRicorda(x.nome);
    x.passi = { ricevuto: true, ...x.passi };
    x.fase = "esito"; x.testo = disEsitoTesto(x.passi, "pc");
    if (ancora) await prossimoPc(vista);
    render();
    return true;
  }
  async function disStazione(x) {
    const pc = S.coppia;
    if (!pc || pc.id !== x.id || !pronto()) return disErrore(x, "Il PC non risponde adesso: riprova quando è collegato");
    try { await chiedi("stazioneDisinstalla", { ...(x.sta ? { sta: x.sta } : {}), nome: x.nome }, 40e3, false, { rq: nuovoRq() }); }
    catch (e) {
      const d = (e && e.dati) || {};
      if (/sconosciuto/i.test(String(e && e.message))) return disErrore(x, disVecchio(d.chi === "stazione" ? x.nome : x.pc));
      if (d.spenta) return disErrore(x, DIS_SPENTA);
      return disErrore(x, e && e.inviata && !e.dalPc ? nonSo(`«Disinstalla» di «${x.nome}»`) : String((e && e.message) || "Non riuscito"));
    }
    if (S.dis === x) { x.fase = "lavoro"; render(); }
    await disAspetta(x, DIS_STA_MS, () => !S.coppia || S.coppia.id !== x.id);
    x.passi = { ricevuto: true, ...x.passi };
    x.fase = "esito"; x.testo = disEsitoTesto(x.passi, "sta");
    // (l'elenco di adesso, dal PC: lei fra quelle «disinstallate dal telefono»)
    if (S.coppia && S.coppia.id === x.id) caricaDispositivi(true).catch(() => {});
    render();
    return true;
  }

  // ------------------------------------------------- il QR, inquadrato qui
  // «📷 Scansiona il QR», sempre nel ⋯ e sulle
  // schermate senza un'associazione buona: un QR solo per tutto — il QR dice
  // che cos'è (un PC, una stazione di stampa).
  // L'app della schermata Home dell'iPhone ha una memoria sua, separata da
  // Safari: il QR inquadrato con la Fotocamera si apre in Safari, e la chiave
  // qui non arriva. Così si inquadra anche da qui: la fotocamera nella pagina,
  // un decodificatore (jsqr.min.js, caricato solo adesso), e un link del ponte
  // di questo stesso sito fa la strada di un link aperto (la pagina riparte col
  // frammento: le regole di sempre, «Usa il codice …» compreso). La
  // fotocamera si spegne appena letto il codice o chiusa la vista.
  let scan = null;   // { el, video, stream, t }
  function linkDelPonte(testo) {
    try {
      const u = new URL(testo);
      return u.origin === location.origin && u.pathname === "/ponte/" && !u.search && P.leggiFrammento(u.hash) ? u : null;
    } catch { return null; }
  }
  // Il QR di una STAZIONE DI STAMPA (la pagina «Stazione di stampa» di PS
  // Assist sul PC dell'infermeria): un link di questo sito con «#sta=…», mai
  // una chiave del telefono. Non tocca l'associazione: mostra una carta
  // («Collegala al PC?»), e «Collega» passa l'offerta al PC, nel ponte
  // cifrato. Il PC e la stazione fanno la loro chiave fra loro: il telefono
  // non può stampare né leggere niente là.
  function linkStazione(testo) {
    try {
      const u = new URL(testo);
      const q = new URLSearchParams(u.hash.replace(/^#/, ""));
      const sta = q.get("sta") || "";
      const m = /^([A-Za-z0-9_-]{87})\.([A-Za-z0-9_-]{22})\.(\d{10,15})$/.exec(sta);
      if (u.origin !== location.origin || u.pathname !== "/ponte/" || u.search || !m) return null;
      return { sta, pub: P.daB64u(m[1]), s: P.daB64u(m[2]), scade: Number(m[3]), nome: String(q.get("nome") || "").replace(/\s+/g, " ").trim().slice(0, 40) || "Stazione di stampa" };
    } catch { return null; }
  }
  async function offertaStazione(st) {
    const k = new Uint8Array(st.s.length + st.pub.length);
    k.set(st.s); k.set(st.pub, st.s.length);
    // (l'orologio della stazione non è questo: un minuto di margine; lo decide il PC)
    const scaduta = st.scade + 60e3 < Date.now();
    S.stazione = { sta: st.sta, nome: st.nome, codice: await P.codice(k), fase: !S.coppia ? "senza" : scaduta ? "errore" : "chiedi",
      testo: scaduta ? "QR scaduto: sulla stazione ne compare uno nuovo, inquadra quello" : "" };
    S.menu = false;
    render();
  }
  async function collegaStazione() {
    const st = S.stazione;
    if (!st || st.fase !== "chiedi" || S.fase !== "pronta") return;
    st.fase = "invio"; render();
    const fatto = (d) => {
      if (S.stazione !== st) return;
      const prima = st.fase === "fatto";
      st.fase = "fatto"; st.nome = d.nome || st.nome; st.codiceK = d.codice || ""; st.stessoNome = !!d.stessoNome; st.etichetta = d.etichetta || ""; render();
      // collegata: il catalogo del PC ora dice la stazione — «Stampa: PC · Infermeria»
      // compare subito (Richieste, Ristampa, Stampa PDF), senza riaprire
      if (!prima) chiedi("richieste", {}, TEMPO, true).then((c) => { if (c) { S.catalogo = c; render(); } }, () => {});
    };
    try { fatto(await scrivi("stazioneCollega", { sta: st.sta, nome: st.nome }, 60e3, fatto, "")); }
    catch (e) { if (S.stazione === st) { st.fase = "errore"; st.testo = e.inviata ? nonSo("il collegamento della stazione") : e.message; render(); } }
  }
  function foglioStazione() {
    const st = S.stazione;
    if (!st) return "";
    const corpo = st.fase === "senza" ? `<p class="stdesc">Prima associa l'iPhone al PC: sul PC <b>⋯ → iPhone → Associa l'iPhone</b>, e inquadra quel QR.</p>`
      : st.fase === "fatto" ? `<div class="stok" role="status">Collegata al PC</div><p class="stdesc">Gli ordini con «${esc(st.etichetta || st.nome)}» stampano lì: etichette e A4.${st.codiceK ? ` Codice ${esc(st.codiceK)}, lo stesso sulla stazione e sul PC.` : ""}</p>${
        st.stessoNome ? `<p class="stdesc">C'è già «${esc(st.nome)}»: dalle un nome sulla sua pagina (es. «${esc(st.nome)} OBI»), o rinominala da Dispositivi.</p>` : ""}`
      : st.fase === "errore" ? `<p class="stdesc err" role="alert">${esc(st.testo)}</p>`
      : `<p class="stdesc">Collegala al PC: gli ordini che mandi lì escono dalle stampanti di ${esc(st.nome)}, etichette e A4.</p>
        <button type="button" class="grande" data-a="stacollega" ${st.fase === "invio" || S.fase !== "pronta" ? "disabled" : ""}>${st.fase === "invio" ? "Collego…" : S.fase !== "pronta" ? "Mi collego al PC…" : "Collega"}</button>`;
    return `<div class="foglio" role="dialog" aria-modal="true" aria-label="Stazione di stampa"><button type="button" class="velo" data-a="stachiudi" aria-label="Chiudi"></button>
      <div class="pannello"><div class="capo"><b>🖨️ Stazione di stampa</b><button type="button" class="chiudi" data-a="stachiudi">${st.fase === "fatto" ? "Fatto" : "Chiudi"}</button></div>
      <div class="carta stcarta"><div class="stnome">${esc(st.nome)}</div><div class="stcod">${esc(st.codice)}</div><div class="stpiano">lo stesso codice è sotto il QR della stazione</div>${corpo}</div></div></div>`;
  }
  const decodificatore = () => (window.jsQR ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = "jsqr.min.js"; s.onload = ok; s.onerror = no;
    document.head.append(s);
  }));
  const senzaCamera = () => { S.camera = "Fotocamera non disponibile: inquadra il QR con la Fotocamera dell'iPhone"; render(); };
  async function apriScan() {
    if (scan) return;
    S.camera = "";
    const md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) return senzaCamera();
    const el = document.createElement("div");
    el.className = "scan";
    el.innerHTML = `<video playsinline muted></video><div class="guida" aria-hidden="true"></div><button class="ico x" aria-label="Chiudi">✕</button>`;
    const s = { el, video: el.querySelector("video"), stream: null, t: 0 };
    scan = s;
    el.querySelector(".x").addEventListener("click", chiudiScan);
    document.body.append(el);
    try {
      const [stream] = await Promise.all([md.getUserMedia({ video: { facingMode: "environment" }, audio: false }), decodificatore()]);
      if (scan !== s) { for (const t of stream.getTracks()) t.stop(); return; }
      s.stream = stream;
      s.video.srcObject = stream;
      await s.video.play().catch(() => {});
      leggiFotogrammi(s);
    } catch { if (scan === s) { chiudiScan(); senzaCamera(); } }
  }
  function leggiFotogrammi(s) {
    const tela = document.createElement("canvas"), g = tela.getContext("2d", { willReadFrequently: true });
    const giro = () => {
      if (scan !== s) return;
      const v = s.video;
      if (v.readyState >= 2 && v.videoWidth) {
        const f = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
        tela.width = Math.round(v.videoWidth * f); tela.height = Math.round(v.videoHeight * f);
        g.drawImage(v, 0, 0, tela.width, tela.height);
        const img = g.getImageData(0, 0, tela.width, tela.height);
        const c = window.jsQR(img.data, img.width, img.height);
        const u = c && linkDelPonte(c.data);   // (un QR di un altro sito, o non del ponte: si ignora)
        const st = c && !u && linkStazione(c.data);
        if (st) { chiudiScan(); offertaStazione(st); return; }
        if (u) {
          chiudiScan();
          history.replaceState(null, "", u.pathname + u.hash);
          location.reload();
          return;
        }
      }
      s.t = setTimeout(giro, 150);
    };
    giro();
  }
  function chiudiScan() {
    const s = scan;
    scan = null;
    if (!s) return;
    clearTimeout(s.t);
    if (s.stream) for (const t of s.stream.getTracks()) t.stop();
    s.video.srcObject = null;
    s.el.remove();
  }
  window.addEventListener("pagehide", chiudiScan);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") chiudiScan(); });
  // «+ nota»: con un'ora dentro («11:30 tropo», «tra 2h ECG») è un promemoria, se no una cosa da fare (lo decide il PC)
  // (3.97.1) Subito nella lista, e in coda per il PC (azDf): il campo resta libero per la prossima, con la rete o senza
  function aggiungiProm(ep) {
    const testo = S.promTesto.trim();
    if (!testo) return;
    // «… per <un altro paziente>» (perChi): va nel Da fare di quello, e il foglio lo dice
    const dest = perDest(ep) || ep, altro = dest !== ep ? paziente(dest) : null;
    if (!azDf("dfAggiungi", dest, { testo })) return;
    S.promTesto = ""; S.perTel = null;
    if (altro) avviso(`Da fare per ${altro.breve || altro.nome}`);
    render();
    fuocoSu("promin");
  }
  // la spunta (o, di nuovo, la riapre) e il cestino: subito qui, e in coda per il PC (che la rifà dalla sua risposta)
  function dfComando(ep, pid, cmd, args = {}) {
    azDf(cmd, ep, { pid, si: args.si !== false });
  }

  // ------------------------------------------------- la scelta degli esami
  // Come nel pannello: un chip-pacchetto scrive il quesito e spunta i suoi
  // esami; un altro pacchetto toglie solo quelli che aveva messo il primo;
  // di nuovo lo stesso chip toglie quesito e pacchetto. Scritto a mano, il
  // quesito è del medico (vince su quello del triage). Ogni cambio è un
  // ordine nuovo (`oid` da rifare).
  function selDi(ep) {
    if (!S.sel.has(ep)) S.sel.set(ep, { q: "", mio: false, esami: new Set(), pacchetto: "", pkgDa: new Set(), oid: "" });
    return S.sel.get(ep);
  }
  function scegliQuesito(ep, q) {
    const s = selDi(ep);
    const pk = (S.catalogo?.pacchetti || []).find((p) => p.q.toLowerCase() === q.toLowerCase());
    s.mio = false; s.oid = "";
    if (!pk) { s.q = q; s.pacchetto = ""; s.pkgDa = new Set(); return; }
    if (s.pacchetto === pk.q) {
      for (const k of s.pkgDa) s.esami.delete(k);
      s.q = ""; s.pacchetto = ""; s.pkgDa = new Set();
      return;
    }
    const nuovo = new Set();
    for (const k of pk.esami) {
      if (!s.esami.has(k)) { s.esami.add(k); nuovo.add(k); } else if (s.pkgDa.has(k)) nuovo.add(k);
    }
    for (const k of s.pkgDa) if (!nuovo.has(k)) s.esami.delete(k);
    s.q = pk.q; s.pacchetto = pk.q; s.pkgDa = nuovo;
  }
  function togglaEsame(ep, k) {
    const s = selDi(ep);
    s.pkgDa.delete(k); s.oid = "";
    if (s.esami.has(k)) s.esami.delete(k); else s.esami.add(k);
  }
  // Le pill dei profili come sul pannello (ps-app/src/core/29-catalogo.js, statoPill: lo stesso
  // testo, riga per riga — lo confronta test/nodo/pill-esami.mjs): accesa con tutti i suoi esami,
  // «Coag 2/3» con alcuni, in qualunque variante (PT del laboratorio per una pill POC: «lab
  // centrale»). Un tocco su una pill accesa o parziale toglie i suoi esami che ci sono (non quelli
  // che un'altra pill completa si tiene); su una spenta mette i suoi.
  //@statoPill-inizio
  function statoPill(profili, sel, varianti) {
    const scelte = [...sel];
    const conta = profili.map(() => new Map());   // pill → chiave scelta → [chiave della pill, dove]
    for (const k of scelte) {
      const esatte = [];
      profili.forEach((p, i) => { if (p.items.includes(k)) esatte.push([i, k, ""]); });
      // nessuna col codice: le varianti dello stesso posto prima («Lab centrale» per «Coag»), poi le altre
      const vv = ((varianti && varianti[k]) || []).filter(([i]) => profili[i]), stesso = vv.filter(([, , d]) => !d);
      for (const [i, di, dove] of esatte.length ? esatte : stesso.length ? stesso : vv) conta[i].set(k, [di, dove || ""]);
    }
    const coperte = (m) => new Set([...m.values()].map(([di]) => di)).size;
    const piena = conta.map((m, i) => coperte(m) === profili[i].items.length);
    // una pill non completa non vede quello che una completa si tiene
    const tenute = (k, i) => piena.some((pi, j) => pi && j !== i && conta[j].has(k));
    return profili.map((p, i) => {
      const m = new Map([...conta[i]].filter(([k]) => piena[i] || !tenute(k, i)));
      const n = coperte(m), tot = p.items.length;
      const dove = [...m.values()].map(([, d]) => d).find(Boolean) || "";
      // (una pill tutta dentro un'altra completa: il tocco toglie lo stesso, e l'altra si vede farsi parziale)
      const via = [...m.keys()].filter((k) => !tenute(k, i));
      return { n, tot, accesa: n > 0, piena: n > 0 && n === tot, dove, chiavi: [...m.keys()], via: via.length ? via : [...m.keys()] };
    });
  }
  //@statoPill-fine
  function statiProfili(ep) {
    const c = S.catalogo, tutti = c ? c.gruppi.flatMap((g) => g.profili) : [];
    const stati = statoPill(tutti.map((p) => ({ items: p.esami })), selDi(ep).esami, c && c.pillVarianti);
    return new Map(tutti.map((p, i) => [p, stati[i]]));
  }
  function togglaProfilo(ep, pr) {
    const s = selDi(ep), st = statiProfili(ep).get(pr);
    s.oid = "";
    if (st && st.accesa) for (const k of st.via) { s.pkgDa.delete(k); s.esami.delete(k); }
    else for (const k of pr.esami) { s.pkgDa.delete(k); s.esami.add(k); }
  }
  // Il bottone chiede conferma col nome del paziente: dal telefono, un tocco
  // sulla riga sbagliata non deve diventare un ordine. Il numero dell'ordine
  // (`oid`) nasce qui e resta finché la selezione è la stessa: la stessa
  // conferma rimandata è lo stesso ordine, e il PC lo manda una volta sola.
  async function ordina(ep) {
    const s = selDi(ep), p = paziente(ep);
    if (!p || !s.esami.size || !s.q.trim() || S.bloccati.has(ep)) return;
    const ora = Date.now();
    if (!S.arma || S.arma.ep !== ep || ora - S.arma.ts > 6000) {
      if (!s.oid) s.oid = P.b64u(P.casuale(12));
      S.arma = { ep, ts: ora };
      render();
      setTimeout(() => { if (S.arma && S.arma.ep === ep && Date.now() - S.arma.ts >= 6000) { S.arma = null; render(); } }, 6100);
      return;
    }
    if (ora - S.arma.ts < 800) return;   // un doppio tocco per sbaglio è un tocco solo
    S.arma = null;
    const oid = s.oid, quando = Date.now();
    // Senza collegamento l'ordine aspetta in coda — «In coda · 0:24» — e parte
    // appena torna. Se non parte entro 30 secondi dal tocco scade: non si
    // rimanda più, e il PC non lo farebbe comunque (porta l'ora del tocco,
    // sull'orologio del PC). Toccata la carta, si riarma.
    const info = { ep, oid, quando, paziente: p.nome, n: s.esami.size, stato: "coda",
      sel: { q: s.q, mio: s.mio, esami: [...s.esami], pacchetto: s.pacchetto, pkgDa: [...s.pkgDa] } };
    // (3.98.5) il PC non risponde: l'ordine va nella coda del suo PC (gMetti) — parte da solo se il PC torna entro 10 minuti
    if (gOffline()) {
      const a = gMetti({ kind: "ordina", cmd: "ordina", ep, nome: p.nome, tempo: 60e3, cosa: `Ordine: ${s.esami.size === 1 ? "1 esame" : `${s.esami.size} esami`} — ${s.q.trim()}`,
        dove: staDi() ? (doveDi(ep) === "stazione" ? `stampa in ${staDi()}` : "stampa sul PC") : "",
        args: { ep, oid, esami: [...s.esami], quesito: s.q.trim(), mio: s.mio, nato: Math.round(quando + S.scarto), ...(staDi() ? { dest: doveDi(ep), ...(doveDi(ep) === "stazione" ? staArg() : {}) } : {}) } });
      if (a) { S.sel.delete(ep); avviso("Ordine in attesa di invio: parte da solo se il PC torna entro 10 minuti"); }
      return render();
    }
    if (!pronto()) { S.coda.set(oid, info); contaCoda(); }
    S.inviati.set(ep, oid); render();
    const scaduto = () => {
      S.coda.set(oid, { ...info, stato: "scaduta" });
      S.sel.delete(ep);
      if (S.bloccati.get(ep) === oid) S.bloccati.delete(ep);
    };
    const nuovi = (d) => {
      for (const o of (d && d.ordini) || []) {
        if (!S.ordini.has(o.id)) ordineVisto(o.titolo ? o : { ...o, stato: "avvio", tono: "run", titolo: "Parte", testo: "Apro la scheda dell'ordine sul PC…", fine: false, ts: Date.now() });
      }
    };
    try {
      // (persa la risposta, quella che arriva dopo dice com'è andata: il bottone smette di aspettare)
      const d = await chiedi("ordina", { ep, oid, esami: [...s.esami], quesito: s.q.trim(), mio: s.mio, nato: Math.round(quando + S.scarto), ...(staDi() ? { dest: doveDi(ep), ...(doveDi(ep) === "stazione" ? staArg() : {}) } : {}) }, 60e3, false, {
        rq: nuovoRq(), scade: quando + CODA_MAX,
        partita: () => { if (S.coda.delete(oid)) render(); },
        tardi: (r) => {
          if (r.ok) nuovi(r.dati); else if (r.scaduto) scaduto(); else avviso(r.errore || "Ordine non partito", "err");
          if (S.bloccati.get(ep) === oid) S.bloccati.delete(ep);
          render();
        } });
      nuovi(d);
      S.sel.delete(ep);
      if (d.avviso) avviso(d.avviso, "err");
      window.scrollTo(0, 0);
    } catch (e) {
      if ([...S.ordini.values()].some((o) => nato(o, oid))) S.sel.delete(ep);   // è lì sopra: niente allarme
      else if (e.scaduta) scaduto();   // non partito in tempo, o arrivato al PC troppo tardi: non fatto
      else if (e.tempo || e.incerto) {
        // Non si sa se è partito: la selezione se ne va e il bottone aspetta
        // la lista degli ordini dal PC. Mai un secondo ordine alla cieca.
        S.sel.delete(ep);
        S.bloccati.set(ep, oid);
        avviso(nonSo("l'ordine"), "err", true);
        window.scrollTo(0, 0);
        aggiornaOrdini();
      } else errore(e);
    }
    S.coda.get(oid)?.stato === "coda" && S.coda.delete(oid);
    if (S.inviati.get(ep) === oid) S.inviati.delete(ep);
    render();
  }
  const CODA_MAX = 30e3;
  let tCoda = 0;   // il conto alla rovescia delle carte «In coda»
  function contaCoda() {
    if (tCoda) return;
    tCoda = setInterval(() => {
      if (![...S.coda.values()].some((c) => c.stato === "coda")) { clearInterval(tCoda); tCoda = 0; }
      render({ fuori: true });
    }, 1000);
  }
  // «Scaduta: non inviata», toccata: la scelta di prima torna, e il bottone chiede di nuovo conferma (un ordine nuovo)
  function riarma(oid) {
    const c = S.coda.get(oid);
    if (!c || c.stato !== "scaduta") return;
    S.coda.delete(oid);
    S.sel.set(c.ep, { ...c.sel, esami: new Set(c.sel.esami), pkgDa: new Set(c.sel.pkgDa), oid: "" });
    S.scheda = "richieste";
    if (S.vista.nome !== "paziente" || S.vista.ep !== c.ep) apriPaziente(c.ep);
    ordina(c.ep);
  }
  function codaHtml(c, lista) {
    const chi = lista ? ` · ${c.paziente || ""}` : "", cosa = c.n === 1 ? "1 esame" : `${c.n} esami`;
    if (c.stato === "coda") {
      const r = Math.max(0, Math.ceil((c.quando + CODA_MAX - Date.now()) / 1000));
      return `<div class="ord run coda" role="status"><span class="seg-o"></span><span class="c"><b>In coda · 0:${String(r).padStart(2, "0")}${esc(chi)}</b><span>${cosa}: parte appena torna il collegamento</span></span></div>`;
    }
    return `<div class="ord warn coda" role="status" data-a="riarma" data-oid="${esc(c.oid)}"><span class="seg-o">!</span><span class="c"><b>Scaduta: non inviata${esc(chi)}</b><span>${cosa} · tocca per riarmarlo</span></span>
      <button class="x" data-a="codaVia" data-oid="${esc(c.oid)}" aria-label="Chiudi">✕</button></div>`;
  }
  // (3.98.5: e, sul paziente, le sue scritture nel gestionale in coda — gCarteDi)
  const codaDi = (ep) => [...S.coda.values()].filter((c) => !ep || c.ep === ep).map((c) => codaHtml(c, !ep)).join("") + gCarteDi(ep);

  // --------------------------------------------------------------- disegno
  let tAvviso = 0;
  // `alto`: «non so se…» — in cima, sotto la testata: in fondo coprirebbe gli esami che chiede di controllare
  // `azione` ({ testo, fai }): un bottone sull'avviso, per 5 secondi («Annulla»)
  function avviso(testo, tono = "", alto = false, azione = null, ms = 0) {
    S.avviso = { testo, tono, alto, azione };
    clearTimeout(tAvviso);
    tAvviso = setTimeout(() => { S.avviso = null; render(); }, ms || (azione ? 5000 : tono === "err" ? 6500 : 3500));
    render();
  }
  function zitto() { clearTimeout(tAvviso); S.avviso = null; }
  // Il collegamento col PC, sempre in testa: tre stati, ognuno con la sua forma (non solo il colore) —
  // «gira» (un anello che gira: ci si collega), «ok» (un punto pieno, verde: collegato, l'elenco è del PC),
  // «no» (un anello vuoto, ambra: PC non raggiungibile, senza rete, gestionale chiuso o da riaprire, sessione chiusa).
  // «no» si tocca (44 pt): riprova, e dice perché in una riga. Con la copia a schermo, accanto «dati delle HH:MM».
  function vedeDati() { return S.fase === "pronta" || (!!S.daCopia && Array.isArray(S.pazienti) && ["avvio", "collego", "pc", "chiusa"].includes(S.fase)); }
  function statoIcona() {
    if (!inLinea()) return { k: "no", t: "Senza rete", perche: "Senza rete: il telefono non è collegato a internet" };
    if (S.fase === "pronta") {
      if (!S.ws || S.ws.readyState !== 1) return { k: "gira", t: "Ricollego…" };
      if (S.pari === false) return { k: "no", t: "PC non raggiungibile", perche: "PC non raggiungibile" };
      // (3.99.4: intera — «…è chius» col taglio a 28; la riga va a capo o finisce coi puntini da sé, intera nel title)
      if (S.erroreLista) return { k: "no", t: String(S.erroreLista).split(":")[0].slice(0, 120), perche: S.erroreLista };
      return { k: "ok", t: "" };
    }
    if ((S.fase === "avvio" || S.fase === "collego") || collegando) return { k: "gira", t: "Mi collego…" };
    if (S.fase === "chiusa") return { k: "no", t: "Non collegato", perche: `${S.testoFine || "Sessione chiusa"}: tocca per ricollegarti` };
    return { k: "no", t: "PC non raggiungibile", perche: S.pari ? "Il PC è sul ponte ma non risponde" : "PC non raggiungibile" };
  }
  // (3.99.2) le parole in uno <span class="stt">, che sulla riga sotto il titolo va a capo o finisce coi puntini; intere nel title
  const statoPc = () => {
    const x = statoIcona(), ora = S.daCopia ? `aggiornato alle ${hhmm(S.daCopia)}` : "", dati = ora ? `<small>${ora}</small>` : "";
    const tit = ` title="${esc([x.t, ora].filter(Boolean).join(" "))}"`;
    if (x.k === "ok") return `<span class="statopc stpc ok" role="status" aria-label="Collegato al PC"${ora ? tit : ""}><i></i>${dati ? `<span class="stt">${dati}</span>` : ""}</span>`;
    if (x.k === "gira") return `<span class="statopc stpc gira" role="status"${tit}><i></i><span class="stt">${x.t}${dati ? ` ${dati}` : ""}</span></span>`;
    return `<button type="button" class="statopc stpc no" data-a="statopc" aria-label="${esc(x.t)}: tocca per riprovare"${tit}><i></i><span class="stt">${esc(x.t)}${dati ? ` ${dati}` : ""}</span></button>`;
  };
  // il menu ⋯: un'emoji e poche parole, che si leggono a colpo d'occhio
  const em = (e) => `<span class="em" aria-hidden="true">${e}</span> `;
  function testata() {
    if (!vedeDati()) return "";
    const suPaz = S.vista.nome === "paziente", p = suPaz ? paziente(S.vista.ep) : null;
    const suZip = { registrazioni: "Registrazioni", dispositivi: "Dispositivi", etichetta: "Etichetta", rivedere: "Da rivedere", dafare: "Da fare" }[S.vista.nome] || "";   // (una pagina del ⋯: il suo titolo, e «‹»)
    // (da «Da fare» «‹» torna dov'eri: il paziente, la lista, la pagina del ⋯)
    const sx = S.vista.nome === "dafare" ? `<button class="ico" data-a="dfindietro" aria-label="Indietro">${ICO.indietro}</button>`
      : suPaz || suZip ? `<button class="ico" data-a="indietro" aria-label="Tutti i pazienti">${ICO.indietro}</button>` : "";
    // (3.99.4) il nome si accorcia, l'età e il letto mai. (dopo la 3.99.4) L'età e il letto hanno la loro riga, sotto il
    // nome, larga quanto la testata (.ag, fuori dal titolo: a 320 px il titolo è largo 130 px, «101 anni · Codici minori
    // 14» non ci stava e il letto finiva tagliato). Sempre, su ogni paziente: la testata non salta da uno stato all'altro
    const ag = p ? [Number.isInteger(p.eta) ? (p.eta === 1 ? "1 anno" : `${p.eta} anni`) : "", p.posto].filter(Boolean) : [];
    const tit = p ? `<b class="chi"><span class="nm">${p.omonimo ? '<span class="om">⚠ </span>' : ""}${esc(p.nome)}</span></b>${p.prec ? "<small>Episodio precedente</small>" : ""}`
      : suZip ? `<b>${suZip}</b>${S.vista.nome === "dispositivi" && S.coppia && S.pcs.length ? `<small>in uso: ${esc(nomePc(S.coppia))}</small>` : ""}`
      : suPaz ? "" : S.aggiornato && !S.daCopia ? `<small>${nomePc(S.coppia) !== "PC" ? `${esc(nomePc(S.coppia))} · aggiornato` : "Aggiornato"} alle ${hhmm(S.aggiornato)}</small>` : "";
    // (3.99.2: il titolo sta in due righe al più, coi puntini: le parole intere nel title)
    const titT = suPaz ? "" : (S.vista.nome === "dispositivi" && S.coppia && S.pcs.length ? `Dispositivi · in uso: ${nomePc(S.coppia)}` : "")
      || (!suZip && S.aggiornato && !S.daCopia ? `${nomePc(S.coppia) !== "PC" ? `${nomePc(S.coppia)} · aggiornato` : "Aggiornato"} alle ${hhmm(S.aggiornato)}` : "");
    const nome = suPaz ? `<button type="button" class="tit" data-a="indietro"${p ? ` title="${esc(chi(p))}"` : ""} aria-label="Torna ${S.vista.df ? "al Da fare" : `alla ${S.modo === "mappa" && S.mappa ? "mappa" : "lista"}`}">${tit}</button>` : `<div class="tit"${titT ? ` title="${esc(titT)}"` : ""}>${tit}</div>`;
    // (3.96.4: i PC di questo iPhone — quale usare, scollegarne uno — stanno in Dispositivi, non più qui)
    // (l'elenco si rilegge da solo a ogni ritorno; la sessione finisce da sola; la stampante è quella toccata
    // l'ultima volta in «Stampa: PC · Infermeria»: nel ⋯ resta quello che non c'è altrove)
    // «Da fare» in ogni schermata con l'elenco (le voci aperte di tutti i pazienti: il pallino, se ce n'è); il 📌 sta nel ⋯
    const ndf = nDafare();
    const dfBtn = S.pazienti && S.vista.nome !== "dafare" ? `<button class="ico dfb" data-a="dafare" aria-label="Da fare (${ndf})">${ICO.dafare}${
      ndf ? `<span class="conta" aria-hidden="true">${ndf > 99 ? "99+" : ndf}</span>` : ""}</button>` : "";
    // (nel ⋯: sulla pagina del paziente il suo 📌 — metterlo, o cambiarne la nota; altrove l'elenco dei segnati)
    const pinMenu = p && S.appunti ? `<button data-a="pin">${em("📌")}${pinDi(p) ? "Da rivedere: modifica o togli" : "Segna da rivedere…"}</button>`
      : `<button data-a="rivedere">${em("📌")}Da rivedere${nPin() ? ` (${nPin()})` : ""}</button>`;
    const chip = azChip();   // (3.97.1: le modifiche dal telefono in coda — «3 in attesa di connessione», «Salvo…», «Salvato»)
    // (3.99.0 sul paziente, 3.99.2 su ogni schermata) il titolo ha bisogno della riga: lo stato del PC con le sue
    // parole («Senza rete», «Mi collego…», «PC non raggiungibile · aggiornato alle 17:38») scende sulla riga sotto,
    // accanto alla coda; sulla riga del titolo resta solo il pallino verde. Mai più una pillola che stringe il titolo
    // a una lettera per riga (Dispositivi, dall'iPhone del medico)
    const st = statoPc(), sotto = !!st && (!/\bstpc ok\b/.test(st) || st.includes("<small>"));
    const riga2 = sotto || chip ? `<div class="top2">${sotto ? st : ""}${chip}</div>` : "";
    const riga1b = ag.length ? `<div class="ag">${ag.map((x) => `<span>${esc(x)}</span>`).join(" · ")}</div>` : "";
    return `<header class="top${chip || sotto ? " conaz" : ""}">${sx}${nome}${riga1b}${sotto ? "" : st}${dfBtn}<button class="ico" data-a="menu" aria-label="Altro" aria-expanded="${S.menu}">${ICO.altro}</button>${riga2}
      ${S.menu ? `<div class="menu" role="menu">
        <button data-a="stampaPdf" ${stampaNo() ? "disabled" : ""}>${em("📄")}Stampa PDF${staDi() ? ` · ${esc(doveTel() === "stazione" ? staDi() : "PC · locale")}` : ""}${stampaNo() ? ` <small>${esc(stampaNo())}</small>` : ""}</button>
        <button data-a="etichetta">${em("🏷️")}Etichetta</button>
        <button data-a="scansiona">${em("📷")}Scansiona il QR</button>
        <button data-a="dispositivi">${em("🖥️")}Dispositivi</button>
        ${pinMenu}
        <button data-a="registrazioni"><span class="em rec" aria-hidden="true">●</span> Registrazioni</button>
        <button class="via${S.viaArma && S.viaArma.id === "copia" ? " arma" : ""}" data-a="copiavia">${em("🗑️")}${
          S.viaArma && S.viaArma.id === "copia" ? `Cancello i dati salvati?${S.azioni.some(azAperta) ? ` ${azPerse(S.azioni.filter(azAperta).length)}.` : ""} Tocca di nuovo` : "Cancella i dati salvati"}</button>
        <button class="via${S.viaArma && S.viaArma.id === "*" ? " arma" : ""}" data-a="dimentica">${em("🗑️")}${
          S.viaArma && S.viaArma.id === "*" ? `Scollego? ${S.coppia && azAperteDi(S.coppia.id).length ? `${azPerse(azAperteDi(S.coppia.id).length)}. ` : ""}Tocca di nuovo: servirà un QR nuovo` : `Scollega ${S.pcs.length >= 2 ? "questo PC" : "il PC"}`}</button>
      </div>` : ""}</header>`;
  }
  // (le schermate senza sessione: «Dispositivi» apre la stessa lista — il registro e le sonde, una volta, al tocco)
  const DISP_BTN = `<button class="grande quiet" data-a="dispositivi">Dispositivi</button>`;
  // (3.96.4) le schermate d'errore sono del PC attivo: il suo nome, e — se ce ne sono altri — «Usa un altro PC» (Dispositivi)
  const altriPc = () => S.pcs.some((p) => !p.provvisoria && (!S.coppia || p.id !== S.coppia.id));
  const altroPcBtn = () => (altriPc() ? `<button class="grande quiet" data-a="dispositivi">Usa un altro PC</button>` : "");
  const delPc = (pre) => (S.coppia && nomePc(S.coppia) !== "PC" ? ` ${pre} «${esc(nomePc(S.coppia))}»` : "");
  function piena(icona, titolo, testo, extra = "", amb = false) {
    return `<main><div class="piena"><div class="tondo${amb ? " amb" : ""}">${icona}</div><h1>${esc(titolo)}</h1>${testo}${extra}</div></main>`;
  }
  // un profilo è un gruppo di esami: l'icona di una pila, perché non sembri un esame
  const ICO_PROFILO = `<svg class="pila" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 1.5 1.5 5 8 8.5 14.5 5Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M1.5 8 8 11.5 14.5 8M1.5 11 8 14.5 14.5 11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
  const PASSI = `<ol class="passi"><li>Sul PC, nel pannello: <b>⋯ → iPhone</b>.</li><li><b>Associa l'iPhone</b>: compare un QR.</li><li>Inquadralo con <b>Scansiona il QR</b>.</li></ol>`;
  // senza un'associazione buona: il QR si inquadra da qui (e, se la fotocamera non c'è, perché)
  const scansiona = (quiet = false) => `<button class="grande${quiet ? " quiet" : ""}" data-a="scansiona">Scansiona il QR</button>${
    S.camera ? `<p class="errcod" role="alert">${esc(S.camera)}</p>` : ""}`;
  function schermata() {
    switch (S.fase) {
      case "senza":
        return piena(ICO.croce, "PS Assist sull'iPhone", PASSI, scansiona());
      case "sostituisci": {
        // (3.96.4) un QR nuovo con altri PC in lista: si chiede sempre, col codice da guardare sul PC — «Aggiungo»; lo
        // stesso PC inquadrato di nuovo: «Rifaccio l'associazione» (prende il posto della sua riga sola)
        const x = S.sostituisci, nuovo = nomePc(x && x.nuovo), prima = S.pcs.find((p) => p.id === S.attivoPrima) || (x && x.tolti[0]) || null;
        const indietro = prima && !(x && x.tolti.includes(prima)) ? `No, torna a «${esc(nomePc(prima))}»` : "No, lascia com'è";
        return piena(ICO.pc, x && x.rifai ? `Rifaccio l'associazione con «${nuovo}»?` : `Aggiungo «${nuovo}»?`,
          `<p>Controlla che il codice sia lo stesso sul PC, accanto al QR: <b>${esc(S.codice)}</b>.</p>
           <p>${x && x.rifai ? "Prende il posto dell'associazione di prima con questo PC: i suoi dati salvati qui se ne vanno." : `Gli altri PC restano: si sceglie quale usare in Dispositivi (al più ${PC_MAX}).`}</p>
           <p>Se il QR non l'hai visto sullo schermo di un PC (un adesivo, un link mandato), non aggiungerlo.</p>`,
          `<button class="grande" data-a="sostituisci">${x && x.rifai ? "Rifai" : "Aggiungi"}</button><button class="grande quiet" data-a="tieni">${indietro}</button>`, true);
      }
      case "troppi":
        return piena(ICO.pc, `Hai già ${PC_MAX} PC`, `<p>Hai già ${PC_MAX} PC: in Dispositivi dimenticane uno (la sua riga, trascinata a sinistra), poi inquadra di nuovo il QR.</p>`,
          `<button class="grande" data-a="troppidisp">Dispositivi</button><button class="grande quiet" data-a="troppivia">Lascia com'è</button>`, true);
      case "pausa":
        return piena(ICO.lucchetto, "Il PC è in pausa", `<p>${esc(S.pausa || "Sul PC è entrato un altro utente: riconferma sul PC")}.</p>
          <p>Sul PC: <b>⋯ → iPhone → Riconferma l'iPhone</b> (o un QR nuovo).</p>`, `<button class="grande" data-a="riapri">Riprova</button>`, true);
      case "finita": {
        if (S.perche === "falso") {
          return piena(ICO.lucchetto, "QR non valido", "<p>Questo QR non è di un PC di PS Assist: un QR del PC vale pochi minuti. Le associazioni di prima restano.</p>"
            + "<p>Per associare un PC: sul PC <b>⋯ → iPhone → Associa l'iPhone</b>.</p>", (S.pcs.length ? `<button class="grande" data-a="riavvia">Torna al PC</button>` : "") + scansiona(true), true);
        }
        const sc = S.perche === "scaduta";
        return piena(ICO.lucchetto, sc ? "QR scaduto" : "Associazione chiusa",
          `<p>${esc(sc ? "Questo QR non vale più: dura pochi minuti." : `${S.testoFine}.`)}</p>
           <p>Per rientrare serve un QR nuovo: sul PC <b>⋯ → iPhone → Associa l'iPhone</b>.</p>`, scansiona(), true);
      }
      case "rifiutato": {
        const c = S.cambio || { arma: 0, errore: "", occupato: false };
        return piena(ICO.lucchetto, `${S.coppia && nomePc(S.coppia) !== "PC" ? `«${nomePc(S.coppia)}»` : "Il PC"} è associato a un altro telefono`, "",
          `${altroPcBtn()}<div class="cambio"><button class="grande${c.arma ? " arma" : ""}" data-a="cambia"${c.occupato ? " disabled" : ""}>${c.occupato ? "Cambio telefono…" : c.arma ? "Usa questo telefono? Tocca di nuovo" : "Usa questo telefono"}</button>
           ${c.errore ? `<p class="errcod" role="alert">${esc(c.errore)}</p>` : ""}</div>${scansiona(true)}`, true);
      }
      case "avvio":
      case "collego":
        return `<main><div class="piena"><div class="giro"></div><h1>Mi collego al PC…</h1>${S.coppia ? `<button class="grande quiet" data-a="scansiona">Annulla e scansiona il QR</button>${DISP_BTN}` : ""}</div></main>`;
      case "pc":
        if (S.pari === null && !(S.ws && S.ws.readyState === 1)) {
          return piena(ICO.pc, "Non raggiungo il ponte", "<p>Controlla la connessione del telefono: riprovo da solo.</p>",
            `<button class="grande" data-a="riapri">Riprova</button>${DISP_BTN}${scansiona(true)}`, true);
        }
        // (un'azione principale: Riprova; il QR e Dispositivi sono quieti)
        return piena(ICO.pc, "PC non raggiungibile", `<p>${S.pari ? "Il PC è sul ponte ma non risponde: riprovo da solo." : "Sul PC dell'ospedale deve essere aperto Chrome col pannello: lo aspetto, e riprovo da solo."}</p>
          <p>Se sul PC c'è un QR nuovo, inquadra quello.</p>`,
          `<button class="grande" data-a="riapri">Riprova</button>${DISP_BTN}${scansiona(true)}`, true);
      case "altrove":
        return piena(ICO.pc, "Aperto su un altro dispositivo", `<p>Il pannello${delPc("di")} è aperto su un altro telefono o in un'altra scheda: qui si è fermato.</p>`,
          `<button class="grande" data-a="riapri">Riprendi qui</button>${altroPcBtn()}${scansiona(true)}`);
      // (4403: di solito le chiavi di questo telefono non valgono più nella stanza — Riprova non aiuta: serve un
      // QR nuovo, e la prima cosa che si legge e si tocca è quella. Riprova resta, quieto, per un ponte che si sbaglia)
      case "scollegato":
        return piena(ICO.pc, "Scollegato", `<p><b>Serve un QR nuovo</b>: sul PC <b>⋯ → iPhone → Associa l'iPhone</b>, poi inquadralo.</p><p>Il ponte non riconosce più questo telefono${delPc("su")}: qui ci si è fermati.</p>`,
          `${scansiona()}${altroPcBtn()}<button class="grande quiet" data-a="riapri">Riprova</button>${altriPc() ? "" : DISP_BTN}`);
      case "chiusa":
        // (chiusa per i 3 minuti, con l'app in sottofondo: al ritorno si riapre da sola, e
        // questa schermata non si vede nemmeno per un attimo)
        if (S.perche === "inattivo" && document.visibilityState !== "visible") return `<main><div class="piena"><div class="giro"></div></div></main>`;
        return piena(ICO.lucchetto, "Sessione chiusa", `<p>${esc(S.testoFine)}.</p>`,
          `<button class="grande" data-a="riapri">Riapri</button>`);
      default: return "";
    }
  }
  function promPill(p) {
    const l = [...(p.prom || [])].sort((a, b) => a.t - b.t);
    if (!l.length) return "";
    return `<span class="prom ${banda(l[0].t)}">${esc(oraProm(l[0].t))} ${esc(l[0].testo)}${l.length > 1 ? ` +${l.length - 1}` : ""}</span>`;
  }
  // Lo stato, come sulla riga del tabellone del PC (che lo manda già fatto):
  // il cuore, per tipo quello che aspetta col suo tempo — o ✓ se è tornato
  // tutto — e il pallino del letto. Niente quando il PC non sa; quando l'ha
  // letto, nel titolo. Grigio se la lettura è vecchia.
  function statoPaz(x) {
    if (!x) return "";
    const ora = x.vit && Number.isFinite(x.vit.ts) ? hhmm(x.vit.ts) : "";
    const cuore = x.cuore ? `<span class="cuore ${esc(x.cuore.livello)}${x.cuore.vecchio ? " vecchio" : ""}">${x.cuore.vecchio ? "♡" : "♥"}${x.cuore.vecchio && ora ? ` <span class="cuorev">${ora}</span>`
      : typeof x.cuore.fuori === "string" && x.cuore.fuori ? ` <span class="cuorev">${esc(x.cuore.fuori)}</span>` : ""}</span>` : "";
    const KTIPO = { Lab: "k-lab", ECG: "k-ecg", RX: "k-img" };
    const esami = !Array.isArray(x.esami) ? "" : x.esami.length
      ? x.esami.map((e) => `<span class="esp ${KTIPO[e.nome] || ""}"><b>${esc(e.nome)}</b>${e.t ? ` <i class="${esc(e.banda)}">${esc(e.t)}</i>` : ""}</span>`).join("") : `<span class="esp">✓</span>`;
    const letto = x.vecchio ? (/letto alle (\d{1,2}:\d{2})/.exec(x.titolo || "") || [])[1] : "";
    const segno = x.segno ? `<i class="segno ${esc(x.segno)}"></i>` : "";
    return cuore || esami || segno ? `<span class="st${x.vecchio ? " vecchio" : ""}" title="${esc(x.titolo || "")}"${x.titolo ? ` role="group" aria-label="${esc(x.titolo)}"` : ""}>${cuore}${esami}${letto ? `<span class="letto">letto ${letto}</span>` : ""}${segno}</span>` : "";
  }
  // I parametri vitali che il PC ha già letto: una riga sotto il nome, i valori
  // fuori norma coloriti; un tocco apre le righe di prima (la più recente in
  // alto), un altro le chiude. Vecchi di 4 ore: grigi, e l'ora lo dice. Un PC
  // che non li manda: niente.
  function vitaliHtml(p) {
    const v = p.stato && p.stato.vit;
    if (!v || !Number.isFinite(v.ts) || !Array.isArray(v.v) || !v.v.length) return "";
    const vals = (l) => (Array.isArray(l) ? l : []).map((x) => `<span class="${esc(x.f || "")}">${esc(x.t)}</span>`).join(" · ");
    const ore = Math.floor((Date.now() - v.ts) / 3600e3), vecchio = Date.now() - v.ts > 4 * 3600e3;
    const aperto = S.vitAperti === p.ep, prima = (Array.isArray(v.storia) ? v.storia : []).slice(1).filter((r) => r && Number.isFinite(r.ts));
    const storia = aperto && prima.length ? `<div class="vitst">${prima.map((r) => `<div><b>${hhmm(r.ts)}</b> ${vals(r.v)}</div>`).join("")}</div>` : "";
    const news = Number.isFinite(v.news) ? ` · <span>NEWS2 ${v.news}</span>` : "";
    return `<div class="vit${vecchio ? " vecchio" : ""}"><button data-a="vit" aria-expanded="${aperto}"><b>${vecchio ? `Parametri di ${ore} ore fa` : `Parametri ${hhmm(v.ts)}`}</b> ${vals(v.v)}${news}</button>${storia}</div>`;
  }
  function rigaPaz(p) {
    return `<button class="paz t-${TRIAGE[p.triage] || "nessuno"}${p.spento ? " spento" : ""}" data-a="paz" data-ep="${esc(p.ep)}"${triTitolo(p.triage)}>
      <span class="tr"></span><span class="cor"><span class="r1">${triParola(p.triage)}<span class="nome">${p.omonimo ? '<span class="om">⚠ </span>' : ""}${esc(p.nome || p.breve)}</span>${Number.isInteger(p.eta) ? `<span class="eta">${p.eta} anni</span>` : ""}${
        p.posto || azSegno(p.ep) ? `<span class="posto">${esc(p.posto || "senza posto")}${azSegnoHtml(azSegno(p.ep))}</span>` : ""}${statoPaz(p.stato)}${promPill(p)}</span>${p.nota ? `<span class="nota">${esc(p.nota)}</span>` : ""}${p.stato && p.stato.linea ? `<span class="nota">${p.stato.lineaNuovo ? "● " : ""}${esc(p.stato.linea)}</span>` : ""}</span></button>`;
  }
  // Un ordine, con le parole del PC: il titolo è com'è andata — Confermata,
  // Da controllare, Non partita —, l'ora una volta. In una barra: quello che
  // corre, o uno finito male (finché non lo si chiude con ✕), col paziente.
  function ordineHtml(o, barra = false, sopra = false) {
    const quieto = !!o.quieto;   // esito calmo (ordine confermato dal telefono, etichette al PC): niente allarme, ambra solo nel pallino
    const segno = quieto ? "" : o.tono === "err" || o.tono === "warn" ? "!" : o.tono === "ok" ? "✓" : "";
    const titolo = barra ? `${o.titolo || ""} · ${o.paziente || ""}` : o.titolo || "";
    // quali esami, in breve (due carte «Confermata» dello stesso paziente devono dire quale è quale)
    const esami = Array.isArray(o.esami) && o.esami.length ? o.esami.slice(0, 4).join(", ") + (o.esami.length > 4 ? ` +${o.esami.length - 4}` : "") : "";
    const testo = [barra ? "" : esami, o.testo].filter(Boolean).join(" · ");
    // la stazione di stampa non risponde: «Stampa sul PC», un tocco (lo stesso di «Stampa qui» sul PC); senza la stampa automatica, al PC
    const qui = o.qui && !barra && stampaNo("qui") === "" ? `<button class="btnmini" data-a="ordQui" data-id="${esc(o.id)}" ${S.occupato.has("qui" + o.id) ? "disabled" : ""}>${S.forse.has("qui" + o.id) ? "Tocca di nuovo per stampare lo stesso" : "Stampa sul PC"}</button>` : "";
    const meta = barra || /\balle \d/.test(`${o.titolo} ${o.testo}`) ? "" : hhmm(o.ts || Date.now());
    return `<div class="ord ${esc(o.tono || "run")}${quieto ? " quieto" : ""}${barra ? " ordbar" : ""}${sopra ? " sopra" : ""}" role="status"${barra ? ` data-a="paz" data-ep="${esc(o.ep)}"` : ""}>
      <span class="seg-o">${segno}</span>
      <span class="c"><b><span>${esc(titolo)}</span>${meta ? `<time>${esc(meta)}</time>` : ""}</b>${testo ? `<span>${esc(testo)}</span>` : ""}${!barra && o.dettaglio && !`${titolo} ${testo}`.includes(o.dettaglio) ? `<small>${esc(o.dettaglio)}</small>` : ""}${!barra && o.qui ? forseHtml("qui" + o.id) : ""}</span>
      ${qui}${o.fine ? `<button class="x" data-a="nascondi" data-id="${esc(o.id)}" aria-label="Chiudi">✕</button>` : ""}</div>`;
  }
  // (un ordine finito bene se ne va da solo dopo due minuti: le carte non si ammucchiano)
  const ordiniDi = (ep) => [...S.ordini.values()].filter((o) => o.ep === ep && !S.nascosti.has(o.id) && !(o.finito && Date.now() - o.finito > VERDE_MAX))
    .sort((a, b) => (b.ts || 0) - (a.ts || 0));
  // La barra degli ordini: sulla lista, in fondo, quello che corre o uno finito
  // male; sulla pagina di un paziente, in testa, uno finito male di un altro.
  function barraOrdini(qui = "") {
    const l = [...S.ordini.values()].filter((o) => !S.nascosti.has(o.id) && o.ep !== qui && (!o.fine || o.tono === "err" || o.tono === "warn"))
      .sort((a, b) => (b.ts || 0) - (a.ts || 0));
    const b = l.find((o) => o.fine) || (qui ? null : l[0]);
    return b ? ordineHtml(b, true, !!qui) : "";
  }
  // «Stampa un PDF»: a che punto è, poi com'è andata (finita bene, se ne va da sola come un ordine)
  function stampaHtml() {
    const x = S.stampa;
    if (!x || (x.fine && x.tono === "ok" && Date.now() - x.ts > VERDE_MAX)) return "";
    const segno = x.tono === "err" || x.tono === "warn" ? "!" : x.tono === "ok" ? "✓" : "";
    return `<div class="ord ${esc(x.tono)} stampa" role="status"><span class="seg-o">${segno}</span><span class="c"><b>${esc(x.titolo)}</b>${x.testo ? `<span>${esc(x.testo)}</span>` : ""}</span>${
      x.fine ? `<button class="x" data-a="stampaVia" aria-label="Chiudi">✕</button>` : ""}</div>`;
  }
  // Le registrazioni del PC: una carta, una riga per zip
  function vistaRegistrazioni() {
    if (!S.zip) {
      if (S.zipErr && !S.occupato.has("zip")) {
        return `<main><div class="piena corta"><div class="tondo amb">${ICO.pc}</div><h1>Elenco non letto</h1><p>${esc(S.zipErr)}.</p>
          <button class="grande" data-a="zipLista">Riprova</button></div></main>`;
      }
      return `<main><div class="carica"><div class="giro"></div></div></main>`;
    }
    if (!S.zip.length) return `<main>${stampaHtml()}<div class="vuoto">Nessuna registrazione sul PC.</div></main>`;
    const kb = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
    const giorno = (ts) => { const d = new Date(ts); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${hhmm(ts)}`; };
    const righe = S.zip.map((z) => {
      const st = S.zipStato.get(z.id), f = S.zipFile.get(z.id), armata = S.zipArma && S.zipArma.id === z.id, id = esc(z.id);
      const prendi = f ? (f.puo ? `<button class="btnmini ok" data-a="zipManda" data-id="${id}">Condividi…</button>` : `<a class="btnmini pri" href="${esc(f.url)}" download="${esc(f.nome)}">Salva</a>`)
        : `<button class="btnmini pri" data-a="zipScarica" data-id="${id}" ${st != null ? "disabled" : ""}>${st != null ? `Scarico… ${st}%` : "Scarica"}</button>`;
      return `<div class="zip" data-zip="${id}"><div class="z1"><b>${esc(giorno(z.quando || z.ts))}</b><span class="ztag${z.motivo === "auto" ? " auto" : ""}">${z.motivo === "auto" ? "automatica" : "a mano"}</span><span class="zkb">${esc(kb(z.byte))}</span></div>
        ${z.motivo === "auto" && z.errore ? `<div class="z2">${esc(z.errore)}</div>` : ""}
        <div class="z3${z.controllo ? "" : " ko"}">${z.controllo ? "Controllo superato" : `Restano ${Number(z.punti) || 0} dati da controllare`}</div>
        <div class="zbtn">${prendi}<button class="btnmini via${armata ? " arma" : ""}" data-a="zipVia" data-id="${id}" ${S.occupato.has("zipvia" + z.id) ? "disabled" : ""}>${armata ? "Cancello dal PC? Tocca di nuovo" : "Cancella"}</button></div></div>`;
    }).join("");
    const tutte = S.zip.length > 1 ? `<button class="btnmini via tutte${S.zipArma && S.zipArma.id === "*" ? " arma" : ""}" data-a="zipTutte" ${S.occupato.has("zipvia*") ? "disabled" : ""}>${
      S.zipArma && S.zipArma.id === "*" ? `Cancello tutte le ${S.zip.length} dal PC? Tocca di nuovo` : "Cancella tutto"}</button>` : "";
    return `<main>${stampaHtml()}<div class="carta zips">${righe}</div>${tutte}</main>`;
  }
  // La scheda «Triage»: chi aspetta (le due aree insieme), dal più urgente e, a pari
  // colore, da chi aspetta da più tempo. Non si tocca. Mai vuota: o le righe, o
  // dice perché non ci sono (nessuno, letto più di 30 minuti fa, mai letto) — le
  // righe vecchie non si mostrano come attuali, e «Accetta» non agisce su quelle.
  const TRIAGE_ORDINE = ["ROSSO", "ARANCIONE", "AZZURRO", "VERDE", "BIANCO"];
  const TRIAGE_FRESCO = 30 * 60e3;
  const triageFresco = () => { const t = S.triage; return !!(t && t.ts > 0 && Date.now() + (S.scarto || 0) - t.ts <= TRIAGE_FRESCO); };
  const nTriage = () => (triageFresco() && Array.isArray(S.triage.righe) ? S.triage.righe.length : 0);
  // il modo che si disegna: «triage» salvato ma il PC non conosce il comando → la lista (senza toccare il salvato)
  const modoVivo = () => (S.modo === "triage" && !S.triage ? "lista" : S.modo);
  function triageHtml() {
    const t = S.triage, ora = Date.now() + (S.scarto || 0);
    if (!t) return "";
    const quando = t.ts > 0 ? hhmm(t.ts - (S.scarto || 0)) : "";
    const legge = S.tri.stato === "leggo", stato = triStatoHtml();
    const agg = (quiet) => `<button class="grande${quiet ? " quiet triagg" : ""}" data-a="triageLeggi" ${legge ? "disabled" : ""}>${legge ? "Aggiorno…" : "Aggiorna"}</button>`;
    const prio = (r) => { const i = TRIAGE_ORDINE.indexOf(r.triage); return i < 0 ? TRIAGE_ORDINE.length : i; };
    const att = (r) => (r.arrivo > 0 ? Math.max(0, Math.round((ora - r.arrivo) / 60e3)) : null);
    const testo = (m) => (m == null ? "" : durata(m));
    // (`acc`: con «Accetta»; le righe di una copia vecchia no — non sono attuali)
    const righeHtml = (acc) => [...t.righe].sort((a, b) => prio(a) - prio(b) || (att(b) ?? -1) - (att(a) ?? -1)).map((r) =>
      `<div class="paz trg t-${TRIAGE[r.triage] || "nessuno"}${acc && r.k && S.accArma && S.accArma.id === r.k ? " armata" : ""}"${triTitolo(r.triage)}><span class="tr"></span><span class="cor"><span class="r1">${triParola(r.triage)}<span class="nome">${esc(r.nome || r.breve)}</span>${
        Number.isInteger(r.eta) ? `<span class="eta">${r.eta} anni</span>` : ""}${att(r) != null ? `<span class="att">${testo(att(r))}</span>` : ""}${
        r.area ? `<span class="ar">${esc(r.area)}</span>` : ""}</span>${acc && r.k ? accEsito(r.k) : ""}</span>${acc && r.k ? accBtn(r.k, r.breve || r.nome, "Accetta") : ""}</div>`).join("");
    if (!(t.ts > 0) || !triageFresco()) {
      // senza rete (o con la copia del telefono): le righe salvate, con la loro ora — da guardare, non da accettare
      if (t.ts > 0 && Array.isArray(t.righe) && t.righe.length && (S.daCopia || !pronto())) {
        return `${stato}<div class="lbl">Triage <span class="ora">· copia delle ${quando}</span></div><div class="carta vecchia">${righeHtml(false)}</div>${agg(true)}`;
      }
      if (legge || S.tri.stato === "senzaLink") return `${stato}${agg(false)}`;
      return `${stato}<div class="vuoto">${t.ts > 0 ? `Elenco del triage non aggiornato (letto alle ${quando})` : "Il PC non ha ancora letto il triage"}${
        t.rilegge ? `<br>Il PC sta rileggendo la lista: un momento…` : t.senzaLink ? `<br>${esc(TRI_SENZA_LINK)}.` : ""}</div>${agg(false)}`;
    }
    if (!Array.isArray(t.righe) || !t.righe.length) return `${stato}<div class="vuoto">Nessuno al triage · aggiornato alle ${quando}</div>${agg(true)}`;
    return `${stato}<div class="lbl">Triage <span class="ora">· aggiornato alle ${quando}</span></div><div class="carta">${righeHtml(true)}</div>${agg(true)}`;
  }
  // ---- il triage letto dal PC (triageLeggi)
  // «Aggiorna» nella scheda Triage, e il medico che ci entra con l'elenco più vecchio di 5 minuti (o senza):
  // il PC apre dietro la lista del triage — la scheda «Triage» della lista smart, col suo link — la legge e
  // la chiude. Mai a tempo e mai da un'altra scheda: il tocco, o l'entrata nella scheda (una volta per
  // entrata: il tocco su «Triage», l'app aperta o tornata davanti con la scheda Triage). Il PC impegnato (un
  // ordine, un passaggio d'area, il medico che scrive): «riprovo tra poco», UNA volta; poi si aspetta il
  // prossimo tocco. Un doppio tocco è una lettura sola (TRI_CALMA). È una lettura: niente coda del telefono;
  // senza rete si vede la copia, con la sua ora.
  const ATTESA_TRIAGE = 50e3;      // il PC: 10 + 34 secondi, e la rete
  const TRI_VECCHIO = 5 * 60e3;    // entrando nella scheda: si rilegge un elenco più vecchio di così (o nessuno)
  const TRI_CALMA = 2500;          // un secondo tocco entro questo dall'ultimo partito non rilegge
  const TRI_RIPROVA = 8e3;         // il PC impegnato: si riprova una volta, dopo questo
  const TRI_SENZA_LINK = "Sul PC apri una volta la lista dei pazienti nel gestionale: poi da qui si aggiorna da sola quando lo chiedi";
  const triVecchio = () => { const t = S.triage; return !(t && t.ts > 0) || Date.now() + (S.scarto || 0) - t.ts > TRI_VECCHIO; };
  const triQui = () => S.vista.nome === "lista" && modoVivo() === "triage" && document.visibilityState === "visible";
  // entrati nella scheda Triage (da un'altra, o con l'app aperta lì): una lettura, se l'elenco è vecchio
  function triageEntra() {
    if (!S.triage || !triQui() || !pronto() || S.tri.stato === "leggo" || S.tri.vecchio || !triVecchio()) return;
    triageLeggi("entra");
  }
  // l'app aperta (o tornata davanti) sulla scheda Triage: come entrarci — se il PC non sta già rileggendo la smart
  const triageApertura = () => { if (!(S.triage && S.triage.rilegge)) triageEntra(); };
  async function triageLeggi(come = "tocco") {
    const x = S.tri;
    if (x.stato === "leggo") return;
    if (come === "tocco" && Date.now() - (x.inizio || 0) < TRI_CALMA) return;
    if (come !== "riprova") { clearTimeout(x.tRiprova); x.tRiprova = 0; x.riprovato = false; }
    // un PC di prima non conosce il comando: la rilettura della smart, com'era
    if (x.vecchio) { if (come !== "riprova") aggiornaLista(come !== "tocco", true); return; }
    x.stato = "leggo"; x.inizio = Date.now(); x.perche = "";
    render();
    try {
      const t = await chiedi("triageLeggi", {}, ATTESA_TRIAGE, come !== "tocco");
      if (t && Array.isArray(t.righe)) S.triage = t;
      x.stato = "";
    } catch (e) {
      if (e && e.dati && Array.isArray(e.dati.righe)) S.triage = e.dati;   // (l'elenco di prima, con la sua ora)
      // (un PC di prima, o una build di sola lettura di prima che non lo conosce)
      if (/sconosciuto/i.test(String(e && e.message)) || (e && e.solaLettura)) { x.vecchio = true; x.stato = ""; if (come !== "riprova") aggiornaLista(come !== "tocco", true); }
      else if (e && (e.offline || e.chiusa)) x.stato = "";   // (senza rete: la copia, con la sua ora; si rilegge al prossimo tocco)
      else if (e && e.senzaLink) { x.stato = "senzaLink"; x.perche = TRI_SENZA_LINK; }
      else if (e && e.impegnato && !x.riprovato) {
        x.stato = "riprovo"; x.perche = e.message; x.riprovato = true;
        x.tRiprova = setTimeout(() => {
          x.tRiprova = 0;
          if (S.tri !== x || x.stato !== "riprovo") return;
          // (uscito dalla scheda, app dietro, niente PC: non si riprova — il prossimo tocco)
          if (triQui() && pronto()) triageLeggi("riprova");
          else { x.stato = ""; render(); }
        }, TRI_RIPROVA);
      } else { x.stato = "errore"; x.perche = (e && e.message) || "Triage non letto"; }
    }
    x.fine = Date.now();
    render();
  }
  // in testa alla scheda: che cosa sta facendo il PC, o perché non c'è
  function triStatoHtml(ora = Date.now()) {
    const x = S.tri;
    if (x.stato === "leggo") {
      return `<div class="immattesa triatt" role="status" aria-live="polite"><div class="immbarra" aria-hidden="true"><i></i></div>
        <p class="immpassoat"><b>Il PC sta aprendo il triage…</b></p><p class="immsecbox"><span id="trisec">${Math.max(0, Math.round((ora - x.inizio) / 1000))} s</span></p></div>`;
    }
    const perche = String(x.perche || "").replace(/^Il PC sta facendo altro:\s*/, "");
    if (x.stato === "riprovo") return `<div class="tristato warn" role="status"><b>Il PC sta facendo altro: riprovo tra poco</b>${perche ? `<small>${esc(perche)}</small>` : ""}</div>`;
    if (x.stato === "senzaLink") return `<div class="tristato" role="status"><b>${esc(TRI_SENZA_LINK)}</b></div>`;
    if (x.stato === "errore") return `<div class="tristato err" role="alert"><b>${esc(x.perche)}</b><button type="button" class="btnmini pri" data-a="triageLeggi">Riprova</button></div>`;
    return "";
  }
  // ogni secondo, mentre il PC legge: i secondi
  const triBatti = () => { const el = S.tri.stato === "leggo" && document.getElementById("trisec"); if (el) el.textContent = `${Math.max(0, Math.round((Date.now() - S.tri.inizio) / 1000))} s`; };
  // ---- fine triage letto dal PC
  // «Accetta in ambulatorio», su una riga del Triage (con la chiave del PC: un PC più vecchio non la dà, e
  // niente bottone) o su un paziente che il PC sa ancora al triage. Due tocchi col nome, come l'ordine;
  // poi il PC — una scheda di sottofondo, la lista del triage del gestionale, la freccia della sua riga,
  // una volta — e l'esito com'è: «In ambulatorio» (e il paziente si apre, sulla Cartella), «Non
  // accettato: …», o «Non so se l'accettazione è andata a buon fine…» (allora niente bottone: non si ripreme).
  function accBtn(id, breve, etichetta) {
    const x = S.acc.get(id), armata = S.accArma && S.accArma.id === id;
    if (x && x.esito && x.esito.tono !== "err") return "";   // (accettato, o incerto: non si ripreme)
    const t = x && x.stato ? "Accetto…" : armata ? `Accetto ${breve} in ambulatorio? Tocca di nuovo` : etichetta;
    return `<button type="button" class="btnmini acc${armata ? " arma" : ""}" data-a="accetta" data-id="${esc(id)}" ${x && x.stato ? "disabled" : ""}>${esc(t)}</button>`;
  }
  const accEsito = (id) => { const x = S.acc.get(id); return x && x.esito && x.esito.tono !== "ok" ? `<span class="accesito ${x.esito.tono}">${esc(x.esito.testo)}</span>` : ""; };
  const accPazHtml = (p) => (p.accetta && !p.prec ? `<div class="accpaz"><span class="cor"><b>Al triage</b>${accEsito(p.ep)}</span>${accBtn(p.ep, p.breve || p.nome, "Accetta in ambulatorio")}</div>` : "");
  function accChi(id) {
    const r = ((S.triage && S.triage.righe) || []).find((x) => x.k === id);
    if (r) return { args: { k: id }, nome: r.nome || r.breve || "" };
    const p = paziente(id);
    return p && p.accetta ? { args: { ep: id }, nome: p.nome || p.breve || "" } : null;
  }
  function accetta(id) {
    const x = S.acc.get(id), c = accChi(id);
    if (!c || (x && (x.stato || (x.esito && x.esito.tono !== "err")))) return;
    const ora = Date.now();
    if (!S.accArma || S.accArma.id !== id || ora - S.accArma.ts > 6000) {
      S.accArma = { id, ts: ora };
      render();
      setTimeout(() => { if (S.accArma && S.accArma.id === id && Date.now() - S.accArma.ts >= 6000) { S.accArma = null; render(); } }, 6100);
      return;
    }
    if (ora - S.accArma.ts < 800) return;   // un doppio tocco per sbaglio è un tocco solo
    S.accArma = null;
    accettaOra(id, c);
  }
  // Il numero (rq) resta finché non si sa com'è andata: rimandato (la rete), il PC risponde com'è andata e non rifà.
  async function accettaOra(id, c) {
    const x = S.acc.get(id) || { rq: "" };
    if (!x.rq) x.rq = nuovoRq();
    // (3.98.5) il PC non risponde: nella coda del suo PC, col numero di questo tocco
    if (gOffline()) {
      const a = gMetti({ kind: "accetta", cmd: "accetta", id: x.rq, ep: c.args.ep || c.args.k || "", nome: c.nome, tempo: ATTESA_ACCETTA, cosa: `Accetta in ambulatorio: ${c.nome}`, args: c.args });
      if (a) { x.stato = ""; x.esito = { tono: "warn", testo: "In attesa di invio" }; S.acc.set(id, x); }
      return render();
    }
    x.stato = "invio"; x.esito = null; S.acc.set(id, x); render();
    const si = (d) => {
      x.stato = ""; x.rq = ""; x.esito = { tono: "ok", testo: "In ambulatorio" };
      avviso(`In ambulatorio: ${c.nome}${d && d.area ? ` · ${d.area}` : ""}`);
      // adesso è fra i pazienti, e si apre come gli altri (sulla Cartella), se il medico è ancora sull'elenco
      const ep = d && d.ep, sullElenco = S.vista.nome === "lista";
      aggiornaLista(true).then(() => { if (ep && sullElenco && S.vista.nome === "lista" && paziente(ep)) { S.scheda = "cartella"; apriPaziente(ep); } });
    };
    const no = (e) => {
      x.stato = ""; x.esito = { tono: e.incerto ? "warn" : "err", testo: e.message };
      if (!e.incerto) x.rq = "";   // il PC ha detto di no (niente cliccato): un tocco nuovo è una richiesta nuova
      avviso(e.message, e.incerto ? "" : "err", !!e.incerto);
    };
    try {
      si(await chiedi("accetta", c.args, ATTESA_ACCETTA, false, { rq: x.rq, scade: Date.now() + 30e3,
        tardi: (d) => { if (d.ok) si(d.dati); else no(errDa(d)); render(); } }));
    } catch (e) {
      no(e.inviata ? Object.assign(new Error(nonSo("l'accettazione", true)), { incerto: true }) : e);
    }
    render();
  }
  // «Passa il PC all'area X e apri ROSSI M.»: un tocco, un numero (rq) — rimandato (la rete), il PC risponde
  // com'è andata e non lo rifà. Poi il telefono dice «PC ora sull'area X» e lo apre col suo episodio vero.
  async function areaApri(ep) {
    const p = paziente(ep), x = S.areaTel.get(ep) || { rq: "" };
    if (!p || x.stato || (x.esito && x.esito.tono === "warn")) return;
    if (!x.rq) x.rq = nuovoRq();
    x.stato = "invio"; x.esito = null; S.areaTel.set(ep, x); render();
    const si = (d) => {
      x.stato = ""; x.rq = ""; S.areaTel.delete(ep);
      avviso(d && d.gia ? `Il PC ha già la sua pagina: ${p.nome}` : `PC ora sull'area ${(d && d.area) || p.area} · ${p.breve || p.nome}`);
      const a = d && typeof d.ep === "string" && d.ep ? rinomina(ep, d.ep) : ep;
      aggiornaLista(true).then(() => { if (S.vista.nome === "paziente" && S.vista.ep === a && paziente(a)) apriPaziente(a); });
    };
    const no = (e) => {
      x.stato = ""; x.esito = { tono: e.incerto ? "warn" : "err", testo: e.message };
      if (!e.incerto) x.rq = "";   // il PC ha detto di no (niente cambiato): un tocco nuovo è una richiesta nuova
      avviso(e.message, e.incerto ? "" : "err", !!e.incerto);
      if (e.message && /^PC ora sull'area/.test(e.message)) {
        // (l'area è cambiata comunque: l'elenco lo sa — e la smart degli esiti di prima, «un'altra area», non vale più)
        const es = S.esiti.get(ep);
        if (es) delete es.smart;
        aggiornaLista(true);
      }
    };
    try {
      // (come un ordine: l'ora del tocco, e oltre 30 secondi non parte più — il PC, arrivato tardi, non lo fa)
      const quando = Date.now();
      si(await chiedi("areaApri", { ep, nato: Math.round(quando + S.scarto) }, ATTESA_AREA, false, { rq: x.rq, scade: quando + 30e3,
        tardi: (d) => { if (d.ok) si(d.dati); else no(errDa(d)); render(); } }));
    } catch (e) {
      // (il medico può essere lontano dal PC: la risposta, quando arriva, la dice qui `tardi`)
      no(e.inviata ? Object.assign(new Error(nonSo("lo spostamento")), { incerto: true }) : e);
    }
    render();
  }
  // La Terapia fermata perché il gestionale sul PC è su un'altra area (la lettura, la ricerca, l'aggiunta: il PC
  // risponde con `area` — l'area del paziente e i due nomi — solo quando è certo). Sotto la frase, un bottone:
  // «Passa il PC all'area «Bassa»» — il comando di sempre, areaApri, coi suoi controlli e le sue conferme, e il suo
  // numero; `terapia`: la sua pagina il PC ce l'ha, ma senza il pulsante «Terapia» finché l'area è l'altra. Passato,
  // niente si rimanda da sé: «Conferma» (o la lettura) la ripreme il medico — la terapia col numero di prima.
  function terAreaMetti(ep, e) {
    const x = S.terArea.get(ep);
    if (x && x.stato) return;
    S.terArea.set(ep, { k: e.area.k, da: e.area.da, a: e.area.a, testo: e.message, rq: x && x.k === e.area.k && !x.fatto ? x.rq : "", stato: "", esito: null, fatto: false });
  }
  async function areaTerapia(ep) {
    const p = paziente(ep), x = S.terArea.get(ep);
    if (!p || !x || x.stato || x.fatto || (x.esito && x.esito.tono === "warn")) return;
    if (!x.rq) x.rq = nuovoRq();
    x.stato = "invio"; x.esito = null; render();
    const si = (d) => {
      x.stato = ""; x.rq = ""; x.fatto = true;
      const nome = (d && d.area) || x.a, f = S.tf;
      x.esito = { tono: "ok", testo: d && d.gia ? `Il PC è già sull'area «${nome}»` : `PC ora sull'area «${nome}»` };
      // (la frase di prima non vale più: il medico ripreme lui «Conferma», col numero di prima)
      if (f && f.ep === ep && f.esito && f.esito.area) f.esito = null;
      avviso(`${x.esito.testo} · ${p.breve || p.nome}`);
      aggiornaLista(true);
    };
    const no = (e) => {
      x.stato = ""; x.esito = { tono: e.incerto ? "warn" : "err", testo: e.message };
      if (!e.incerto) x.rq = "";   // il PC ha detto di no (niente cambiato): un tocco nuovo è una richiesta nuova
      avviso(e.message, e.incerto ? "" : "err", !!e.incerto);
    };
    try {
      const quando = Date.now();
      si(await chiedi("areaApri", { ep, nato: Math.round(quando + S.scarto), terapia: true }, ATTESA_AREA, false, { rq: x.rq, scade: quando + 30e3,
        tardi: (d) => { if (d.ok) si(d.dati); else no(errDa(d)); render(); } }));
    } catch (e) {
      no(e.inviata ? Object.assign(new Error(nonSo("lo spostamento")), { incerto: true }) : e);
    }
    render();
  }
  // il bottone e la riga sotto la frase (passato: «PC ora sull'area …», e tocca a lui)
  function terAreaHtml(ep, dopo = "") {
    const x = S.terArea.get(ep);
    if (!x) return "";
    if (x.fatto) return `<div class="terarea"><span class="accesito ok">${esc(x.esito ? x.esito.testo : `PC ora sull'area «${x.a}»`)}${dopo ? `: ${esc(dopo)}` : ""}</span></div>`;
    const incerto = x.esito && x.esito.tono === "warn";
    return `<div class="terarea">${incerto ? "" : `<button type="button" class="btnmini pri" data-a="tarea" data-ep="${esc(ep)}" ${x.stato ? "disabled" : ""}>${
      esc(x.stato ? `Passo il PC all'area «${x.a}»…` : `Passa il PC all'area «${x.a}»`)}</button>`}
      <p class="piede">Cambia l'area anche nelle schede del gestionale aperte sul PC</p>${x.esito ? `<span class="accesito ${x.esito.tono}">${esc(x.esito.testo)}</span>` : ""}</div>`;
  }
  // ------------------------------------------------------ l'etichetta libera
  // ⋯ → Etichetta: poche righe, sull'etichettatrice del PC e/o in Infermeria. L'anteprima si fa QUI, con
  // l'impaginazione che fa il PDF sul PC (etichetta.js, lo stesso file) e la misura che il PC dice (il
  // catalogo: stampa.eti); il PC rifà la stessa impaginazione, e se la sua misura intanto è cambiata non
  // stampa. «Stampa» è una scrittura: un tocco, un numero (rq, e rid per i fogli), 30 secondi per partire.
  // Il testo resta in questa pagina, mai in memoria.
  const ETI_DOVE = { qui: "PC · locale", stazione: "", entrambi: "Tutt'e due" };
  // (la sua partenza: dove stampa già il resto — la scelta globale, se tra le disponibili —, non la prima della lista)
  const etiDestIniziale = (ds, globale) => (ds.includes(globale) ? globale : ds[0] || "");
  const etiMisura = () => (S.catalogo && S.catalogo.stampa && Array.isArray(S.catalogo.stampa.eti) ? S.catalogo.stampa.eti : null);
  const etiDisponibili = () => {
    const st = (S.catalogo && S.catalogo.stampa) || {}, l = [];
    if (st.auto !== false) l.push("qui");
    if (st.stazione) l.push("stazione");
    if (l.length === 2) l.push("entrambi");
    return l;
  };
  function apriEtichetta() {
    S.eti = S.eti || { testo: "", copie: 1, dest: "", rq: "", rid: "", stato: "", esito: null };
    S.vista = { nome: "etichetta", ep: "" };
    S.menu = false;
    window.scrollTo(0, 0);
    render();
  }
  function vistaEtichetta() {
    const e = S.eti, mis = etiMisura(), ds = etiDisponibili();
    if (!ds.includes(e.dest)) e.dest = etiDestIniziale(ds, doveTel());
    const imp = mis && typeof PSEtichetta !== "undefined" ? PSEtichetta.impagina(e.testo, mis) : null;
    const ant = !mis ? `<p class="etierr">Il PC non sa ancora fare le etichette: aggiorna PS Assist sul PC</p>`
      : !imp ? `<p class="etierr">Anteprima non disponibile: ricarica l'app</p>`
      : !imp.ok ? `<p class="etierr">${esc(imp.errore)}</p>`
      : `${PSEtichetta.svg(imp)}<small>${Math.round(PSEtichetta.mm(imp.w))}×${Math.round(PSEtichetta.mm(imp.h))} mm · ${imp.righe.length} ${imp.righe.length === 1 ? "riga" : "righe"} · così esce</small>`;
    const pronta = !!(imp && imp.ok && e.dest && !e.stato && (pronto() || !!S.coppia));   // (3.98.5: senza il PC, va nella coda)
    const x = e.esito;
    return `<main class="eti">${stampaHtml()}
      <label class="etilbl" for="etitesto">Testo · al massimo ${typeof PSEtichetta !== "undefined" ? PSEtichetta.MAX_RIGHE : 4} righe da ${typeof PSEtichetta !== "undefined" ? PSEtichetta.MAX_CAR : 32}</label>
      <textarea id="etitesto" rows="4" maxlength="200" autocomplete="off" autocapitalize="characters" spellcheck="false">${esc(e.testo)}</textarea>
      <div class="etiant" aria-live="polite">${ant}</div>
      <div class="etirow"><label for="eticopie">Copie</label><input id="eticopie" type="number" inputmode="numeric" min="1" max="10" value="${e.copie}">
        ${ds.length ? ds.map((k) => `<button type="button" data-a="etidove" data-d="${k}" class="${e.dest === k ? "on" : ""}" aria-pressed="${e.dest === k}">${esc(k === "stazione" ? staDi() : ETI_DOVE[k])}</button>`).join("")
          : `<span class="etierr">${esc(STAMPA_NO)}</span>`}</div>
      <div class="etiaz"><button class="grande" data-a="etistampa" ${pronta ? "" : "disabled"}>${e.stato ? "Stampo…" : "Stampa"}</button><button class="grande quiet" data-a="etiannulla">Annulla</button></div>
      ${x ? `<div class="ord ${esc(x.tono)} stampa" role="status"><span class="seg-o">${x.tono === "ok" ? "✓" : x.tono === "run" ? "" : "!"}</span><span class="c"><b>${esc(x.titolo)}</b>${x.testo ? `<span>${esc(x.testo)}</span>` : ""}</span></div>` : ""}
    </main>`;
  }
  async function etiStampa() {
    const e = S.eti, mis = etiMisura();
    if (!e || e.stato || !mis || typeof PSEtichetta === "undefined" || !PSEtichetta.impagina(e.testo, mis).ok) return;
    if (!e.rq) { e.rq = nuovoRq(); e.rid = P.b64u(P.casuale(9)); }
    if (gOffline()) {   // (3.98.5: nella coda del suo PC, col numero di questo tocco)
      const a = gMetti({ kind: "etichetta", cmd: "etichetta", id: e.rq, tempo: ATTESA_STAMPA, dove: e.dest === "stazione" ? `in ${staDi()}` : e.dest === "entrambi" ? `sul PC e in ${staDi()}` : "sul PC",
        cosa: `Etichetta: ${String(e.testo).replace(/\s+/g, " ").trim().slice(0, 40)}${e.copie > 1 ? ` ×${e.copie}` : ""}`,
        args: { testo: e.testo, copie: e.copie, dest: e.dest, ...(e.dest === "stazione" || e.dest === "entrambi" ? staArg() : {}), rid: e.rid, misura: mis, nato: Math.round(Date.now() + S.scarto) } });
      if (a) { e.rq = ""; e.esito = { tono: "warn", titolo: "In attesa di invio", testo: "parte da sola se il PC torna entro 10 minuti" }; }
      return render();
    }
    e.stato = "invio"; e.esito = { tono: "run", titolo: e.dest === "stazione" ? `Stampo in ${staDi() || "Infermeria"}…` : "Stampo…", testo: "" };
    render();
    const si = (d) => { e.stato = ""; e.rq = ""; e.esito = d || { tono: "warn", titolo: "Mandata al PC", testo: "" }; };
    const no = (err) => {
      e.stato = "";
      if (err.incerto) e.esito = { tono: "warn", ...nonSoParti("l'etichetta", true) };
      else { e.esito = { tono: "err", titolo: err.message || "Etichetta NON stampata", testo: "" }; e.rq = ""; }
    };
    try {
      const quando = Date.now();
      si(await chiedi("etichetta", { testo: e.testo, copie: e.copie, dest: e.dest, ...(e.dest === "stazione" || e.dest === "entrambi" ? staArg() : {}), rid: e.rid, misura: mis, nato: Math.round(quando + S.scarto) }, ATTESA_STAMPA, false,
        { rq: e.rq, scade: quando + 30e3, tardi: (d) => { if (d.ok) si(d.dati); else no(errDa(d)); render(); } }));
    } catch (err) {
      no(err.inviata ? Object.assign(new Error(nonSo("l'etichetta", true, true)), { incerto: true }) : err);
    }
    render();
  }
  // ------------------------------------------------------------ la mappa
  // Sola lettura: la stanza com'è sul PC (letti, sedie, aree), con chi sta dove.
  // La griglia è in celle; ogni misura è un multiplo della cella --u, che sta
  // nella larghezza (o, in orizzontale, nell'altezza) e non scende sotto i 10 px:
  // il pizzico la ingrandisce. Le mappe le disegna il PC; qui niente si scrive.
  const intero = (v) => (Number.isInteger(v) ? v : 0);
  const postoSuMappa = (ep) => !!S.mappa && S.mappa.mappe.some((m) => (m.posti || []).some((x) => x.ep === ep));
  function mappaScelta() {
    const l = S.mappa.mappe, per = { alta: "alta", bassa: "ps" }[S.mappa.vista];
    const eps = new Set((S.pazienti || []).filter((p) => !p.prec).map((p) => p.ep));
    return l.find((m) => m.k === S.mappaSel) || l.find((m) => m.k === per) || l.find((m) => (m.posti || []).some((x) => eps.has(x.ep))) || l[0];
  }
  function commutatore() {
    if (!S.pazienti) return "";
    const mv = modoVivo();
    const b = (m, t) => `<button class="${mv === m ? "on" : ""}" data-a="modo" data-m="${m}" role="tab" aria-selected="${mv === m}">${t}</button>`;
    const cur = S.modo === "mappa" && S.mappa ? mappaScelta() : null;
    const nt = nTriage();
    return `<div class="seg" role="tablist">${b("lista", "Lista")}${S.mappa ? b("mappa", "Mappa") : ""}${S.triage ? b("triage", nt ? `Triage ${nt}` : "Triage") : ""}</div>${cur && S.mappa.mappe.length > 1
      ? `<div class="seg pic" role="tablist" aria-label="Mappa">${S.mappa.mappe.map((m) => `<button class="${m === cur ? "on" : ""}" data-a="mappasel" data-k="${esc(m.k)}" role="tab" aria-selected="${m === cur}">${esc(m.nome)}</button>`).join("")}</div>` : ""}`;
  }
  // il cognome (il «breve» del PC: «ROSSI M.»): la parola più lunga decide la misura del carattere, a capo solo fra le parole
  // sulla mappa solo il cognome (senza l'iniziale: «ROSSI M.» → «ROSSI»); con un omonimo il PC dà il nome intero, e resta
  const cognome = (p) => String(p.breve || p.nome || "").replace(/\s[A-Z]\.$/, "");
  const parolaLunga = (t) => Math.max(3, ...String(t).split(/\s+/).map((w) => w.length));
  function mappaHtml(vivi) {
    const m = mappaScelta(), per = new Map(vivi.map((p) => [p.ep, p]));
    const letti = (m.letti || []).map((l) => ({ id: String(l.id), c: intero(l.c), r: intero(l.r), w: Math.max(1, intero(l.w)), h: Math.max(1, intero(l.h)), nome: String(l.nome || ""), forma: l.forma }));
    const aree = (m.aree || []).map((a) => ({ id: String(a.id), c: intero(a.c), r: intero(a.r), w: Math.max(1, intero(a.w)), h: Math.max(1, intero(a.h)), nome: String(a.nome || "") }));
    if (!letti.length && !aree.length) return `<div class="vuoto">Questa mappa è vuota sul PC.</div>`;
    const tutti = [...letti, ...aree];
    const c0 = Math.min(...tutti.map((x) => x.c)), r0 = Math.min(...tutti.map((x) => x.r));
    const cols = Math.max(...tutti.map((x) => x.c + x.w)) - c0, rows = Math.max(...tutti.map((x) => x.r + x.h)) - r0;
    const dove = new Map();   // "letto|id" → paziente; "area|id" → [pazienti]
    // chi è al Triage (non fra i pazienti): il PC dice dove sta per chiave — di partenza la Sala attesa —, il nome è nella riga di `triage`
    const tri = new Map(((S.triage && S.triage.righe) || []).filter((r) => r && r.k).map((r) => [r.k, { ep: r.k, nome: r.nome, breve: r.breve, triage: r.triage, eta: r.eta, ospite: true }]));
    for (const [l, da] of [[m.posti || [], per], [m.ospiti || [], tri]]) for (const x of l) {
      const p = da.get(x.ep);
      if (!p) continue;
      const k = x.tipo + "|" + x.id;
      if (x.tipo === "area") dove.set(k, [...(dove.get(k) || []), p]); else if (!dove.has(k)) dove.set(k, p);
    }
    const geo = (o, n) => `data-mg="${o.c - c0},${o.r - r0},${o.w},${o.h},${n}"`;
    // (un PC che la sa modificare: ogni letto e ogni area è un bersaglio per «tieni premuto e trascina»)
    const bers = (tipo, o) => (S.mappa.modifica ? ` data-lid="${tipo}:${esc(o.id)}@${esc(m.k)}"` : "");
    const segni = (p) => {
      const s = p.stato || {}, cuore = s.cuore ? `<span class="cuore ${esc(s.cuore.livello)}${s.cuore.vecchio ? " vecchio" : ""}">${s.cuore.vecchio ? "♡" : "♥"}</span>` : "";
      return cuore || s.segno ? `<span class="mk">${cuore}${s.segno ? `<i class="segno ${esc(s.segno)}"></i>` : ""}</span>` : "";
    };
    const html = [];
    // (3.97.1) il posto in coda, non ancora salvato sul PC: un segno sul nome (e «salvato», per un attimo)
    const azCl = (ep) => { const x = azSegno(ep); return x ? " az" + x : ""; };
    for (const a of aree) {
      const l = dove.get("area|" + a.id) || [];
      html.push(`<div class="area" ${geo(a, Math.max(parolaLunga(a.nome), 8))}${bers("area", a)} aria-label="${esc(a.nome)}"><h4>${esc(a.nome)}${l.length ? ` · ${l.length}` : ""}</h4>${l.map((p) =>
        `<button class="pa t-${TRIAGE[p.triage] || "nessuno"}${p.spento ? " spento" : ""}${azCl(p.ep)}" data-a="${p.ospite ? "ospite" : "paz"}" data-ep="${esc(p.ep)}" title="${esc(chi(p))}"><span class="ln">${esc(cognome(p))}</span>${segni(p)}${azSegnoHtml(azSegno(p.ep))}</button>`).join("")}</div>`);
    }
    for (const l of letti) {
      const p = dove.get("letto|" + l.id);
      if (!p) { html.push(`<div class="letto vuoto" ${geo(l, parolaLunga(l.nome))}${bers("letto", l)}><span class="ln">${esc(l.nome)}</span></div>`); continue; }
      const nome = cognome(p);
      html.push(`<button class="letto occ${l.forma === "barella" ? " alto" : ""} t-${TRIAGE[p.triage] || "nessuno"}${p.spento ? " spento" : ""}${azCl(p.ep)}" ${geo(l, parolaLunga(nome))}${bers("letto", l)} data-a="${p.ospite ? "ospite" : "paz"}" data-ep="${esc(p.ep)}" title="${esc(chi(p))}">${
        l.w >= 5 && l.h >= 4 ? `<span class="lb">${esc(l.nome)}</span>` : ""}<span class="ln">${p.omonimo ? "⚠ " : ""}${esc(nome)}</span><span class="r2">${
        Number.isInteger(p.eta) ? `<span class="le">${p.eta}</span>` : ""}${segni(p)}${azSegnoHtml(azSegno(p.ep))}</span></button>`);
    }
    return `<div class="mappa" id="mappa"><div class="piano" data-mp="${cols},${rows}">${html.join("")}</div></div>`;
  }
  // (la pagina non ha stili in linea — style-src 'self': le misure della mappa si mettono da qui, dopo il disegno)
  function misureMappa() {
    for (const el of $app.querySelectorAll("[data-mg]")) {
      const [x, y, w, h, n] = el.dataset.mg.split(",");
      for (const [k, v] of Object.entries({ x, y, w, h, n })) el.style.setProperty("--" + k, v);
    }
    const p = $app.querySelector(".piano");
    if (!p) return;
    const [c, r] = p.dataset.mp.split(",").map(Number), mp = p.parentElement;
    // Intera (zoom 1) sta tutta nella sua cornice: larga quanto lo schermo, mai più alta della cornice
    // (in orizzontale decide l'altezza) — niente da scorrere, né di lato né dentro. Il tocco o le due
    // dita la ingrandiscono (--zoom): solo allora scorre.
    const h = (parseFloat(getComputedStyle(mp).maxHeight) || innerHeight * 0.56) - (mp.offsetHeight - mp.clientHeight);
    const u = Math.floor(Math.min(mp.clientWidth / c, h / r) * 100) / 100;
    for (const [k, v] of Object.entries({ cols: c, rows: r, zoom: S.zoom, u0: u + "px" })) p.style.setProperty("--" + k, v);
  }
  // (girato il telefono, o cambiata la finestra: la mappa intera di nuovo nella larghezza)
  addEventListener("resize", () => { if ($app.querySelector(".piano")) misureMappa(); });
  // ---------------------------------------------- i pin «Da rivedere»
  // I pazienti da rivedere fra qualche giorno, con una nota. Stanno sul ponte (/ponte/appunti) cifrati con la
  // chiave degli appunti, che crea questo telefono e che ogni PC associato riceve dentro la sessione cifrata
  // (`appuntiChiave`); un telefono nuovo la riprende da un PC (perso il telefono, i pin no). Qui la chiave sta
  // nella cassa, non estraibile (e avvolta, solo per darla a un PC); i pin solo nella memoria della pagina.
  // «📌» su un paziente: chi è (cognome, nome, CF, nascita, l'indirizzo della sua pagina) lo dice il PC, che
  // scrive il pin. Togliere un pin, e leggerli, si fa da qui anche col PC assente. Letti all'apertura dell'app e
  // della lista «Da rivedere»; mai a intervalli.
  const APPUNTI = "appunti";
  async function appuntiPosta(corpo) {
    const r = await fetch(new URL("appunti", location.href).href, { method: "POST", body: corpo, headers: { "content-type": "text/plain" }, credentials: "omit", cache: "no-store" });
    return { stato: r.status, json: await r.json().catch(() => ({})) };
  }
  async function appuntiTenuta() {
    if (S.appunti) return S.appunti;
    if (senzaCassa) return null;
    const x = await cassaLeggi(APPUNTI).catch(() => null);
    return x && x.hk ? (S.appunti = { x, c: await P.appuntiChiavi(x.hk) }) : null;
  }
  // (la chiave con la sua generazione, `gen`: un numero che cresce a ogni revoca sul PC — senza, 0)
  async function appuntiTieni(raw, gen = 0) {
    const x = { ...(await P.appuntiAvvolgi(raw)), gen };
    await cassaScrivi(APPUNTI, x);
    S.appunti = { x, c: await P.appuntiChiavi(x.hk) };
  }
  const genDi = (g) => (Number.isSafeInteger(g) && g >= 0 && g < 1e6 ? g : 0);
  // dopo il saluto: la chiave, d'accordo col PC (la nostra se l'abbiamo; se no la sua; se nessuno, una nuova).
  // Il PC risponde con quella che si tiene da adesso, e la sua generazione: diversa dalla nostra (i pin riuniti
  // sotto la sua, o la sua più nuova dopo una revoca: appunti-sw.js, appRiunisci), si prende la sua.
  async function appuntiAvvia() {
    if (senzaCassa) return;
    try {
      const mia = await appuntiTenuta();
      const k = mia ? P.b64u(await P.appuntiSvolgi(mia.x)) : "", g = mia ? genDi(mia.x.gen) : 0;
      const r = await chiedi("appuntiChiave", mia ? { k, g } : { k }, TEMPO, true);
      if (mia && r && typeof r.k === "string" && r.k && (r.k !== k || genDi(r.g) > g)) {
        const raw = P.daB64u(r.k);
        if (raw.length === 32) { S.appunti = null; await appuntiTieni(raw, genDi(r.g)); }
      } else if (!mia) {
        if (r && typeof r.k === "string" && r.k) await appuntiTieni(P.daB64u(r.k), genDi(r.g));
        else { const nuova = P.casuale(32); await appuntiTieni(nuova); await chiedi("appuntiChiave", { k: P.b64u(nuova) }, TEMPO, true); }
      }
      await appuntiLeggi();
    } catch { /* un PC di prima: niente pin, per ora */ }
  }
  async function appuntiLeggi() {
    const t = await appuntiTenuta();
    if (!t) return;
    try { S.pins = (await P.appuntiFai(t.c, appuntiPosta)).doc.pin; S.pinErr = ""; }
    catch { S.pinErr = "Pin non letti: ponte non raggiungibile"; }
    render();
  }
  const normN = (t) => String(t || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9 ]+/g, " ").trim().replace(/\s+/g, " ");
  // il pin di un paziente dell'elenco (l'episodio è solo un indizio: anche il nome deve essere quello)
  const pinDi = (p) => (p && S.pins ? Object.keys(S.pins).find((k) => S.pins[k].ep === p.ep && normN(S.pins[k].paziente) === normN(String(p.nome).replace(/ · .*$/, ""))) || "" : "");
  const nPin = () => Object.keys(S.pins || {}).length;
  async function pinSalva(ep) {
    const t = document.getElementById("pinnota"), nota = String(S.pinBozza != null ? S.pinBozza : t ? t.value : "").slice(0, 500);
    S.occupato.add("pin");
    render();
    try {
      await chiedi("pin", { ep, nota }, ATTESA_ACCETTA);
      S.pinFoglio = ""; S.pinBozza = null;
      await appuntiLeggi();
      avviso("📌 Da rivedere: salvato", "ok");
    } catch (e) { avviso(e.message || "Pin non salvato", "err"); }
    finally { S.occupato.delete("pin"); render(); }
  }
  async function pinTogli(k) {
    const t = await appuntiTenuta();
    if (!t) return;
    try {
      S.pins = (await P.appuntiFai(t.c, appuntiPosta, (d) => { const pin = { ...d.pin }; delete pin[k]; return { ...d, pin, via: { ...d.via, [k]: Date.now() } }; },
        S.chiavi && S.entra && S.entra.length ? { r: stanzaOra(), entra: S.entra } : null)).doc.pin;   // (la prova della stanza: se gli appunti lassù non ci sono ancora)
      S.pinFoglio = "";
      avviso("Tolto dal da rivedere", "ok");
    } catch { avviso("Ponte non raggiungibile: pin non tolto", "err"); }
    render();
  }
  // un tocco su un pin: se il PC lo conosce adesso, si apre come sempre; se no, i dati salvati (sono già sulla riga)
  async function pinApri(k) {
    const x = S.pins && S.pins[k];
    if (!x) return;
    try {
      const d = await chiedi("pinApri", { ep: x.ep || "", chi: { cf: x.cf || "", paziente: x.paziente || "", nato: x.nato || "" } }, TEMPO);
      if (d && d.ep && paziente(d.ep)) { apriPaziente(d.ep); return; }
    } catch { /* il PC non risponde: i dati salvati */ }
    S.pinVisto = k;
    avviso("Non è nelle liste del PC: ecco i dati salvati");
  }
  function apriRivedere() {
    S.vista = { nome: "rivedere", ep: "" };
    S.menu = false;
    render();
    appuntiLeggi();
  }
  function vistaRivedere() {
    const l = Object.entries(S.pins || {}).sort(([, a], [, b]) => (b.quando || 0) - (a.quando || 0));
    const quando = (t) => { const d = new Date(t || 0); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`; };
    const riga = ([k, x]) => `<div class="pinr${S.pinVisto === k ? " evid" : ""}"><button class="pinchi" data-a="pinapri" data-k="${esc(k)}"><b>${esc(x.paziente || [x.cognome, x.nome].join(" "))}</b><small>${
      esc([x.nascita ? `nato/a ${x.nascita}` : "", S.pinVisto === k && x.cf ? `CF ${x.cf}` : "", `dal ${quando(x.quando)}`].filter(Boolean).join(" · "))}</small>${x.nota ? `<span class="pinnota">${esc(x.nota)}</span>` : ""}</button><button class="pinvia" data-a="pintogli" data-k="${esc(k)}" aria-label="Togli dal da rivedere">${em("🗑️")}</button></div>`;
    return `<main>${S.pinErr ? `<p class="errcod" role="alert">${esc(S.pinErr)}</p>` : ""}${l.length ? `<div class="carta">${l.map(riga).join("")}</div>`
      : S.pins ? `<div class="vuoto">Nessun paziente da rivedere.<br>Sulla pagina di un paziente: 📌.</div>` : `<div class="carica"><div class="giro"></div></div>`}</main>`;
  }
  function foglioPin(p) {
    const k = pinDi(p), x = k ? S.pins[k] : null, occ = S.occupato.has("pin");
    return `<div class="foglio" role="dialog" aria-modal="true" aria-label="Da rivedere"><button type="button" class="velo" data-a="pinchiudi" aria-label="Chiudi"></button>
      <div class="pannello" data-k="pin"><div class="capo"><b>📌 Da rivedere · ${esc(p.breve || p.nome)}</b><button type="button" class="chiudi" data-a="pinchiudi">Chiudi</button></div>
      <textarea id="pinnota" class="pinin" rows="3" maxlength="500" placeholder="Una nota (facoltativa)" aria-label="Nota" ${occ ? "readonly" : ""}>${esc(S.pinBozza != null ? S.pinBozza : x ? x.nota || "" : "")}</textarea>
      <button class="grande" data-a="pinsalva" ${occ ? "disabled" : ""}>${x ? "Salva la nota" : "Metti il pin"}</button>${x ? `<button class="grande quiet" data-a="pintogli" data-k="${esc(k)}">Togli dal da rivedere</button>` : ""}</div></div>`;
  }
  function vistaLista() {
    if (!S.pazienti) {
      if (S.erroreLista && !S.occupato.has("lista")) {
        return `<main><div class="piena corta"><div class="tondo amb">${ICO.pc}</div><h1>Elenco non letto</h1><p>${esc(S.erroreLista)}.</p>
          <button class="grande" data-a="aggiornaLista">Riprova</button></div></main>`;
      }
      return `<main><div class="carica"><div class="giro"></div></div></main>`;
    }
    if (modoVivo() === "triage") return `<main>${stampaHtml()}${codaDi("")}${commutatore()}${triageHtml()}${S.avviso && !S.avviso.alto ? "" : barraOrdini()}</main>`;
    // per area, nell'ordine del gestionale (il PC li manda già in fila, con
    // l'area); un PC che non dice l'area: chi è in lista, poi chi è nella
    // stanza. Gli episodi precedenti a parte.
    const vivi = S.pazienti.filter((p) => !p.prec);
    const prec = S.pazienti.filter((p) => p.prec);
    const carta = (l) => (l.length ? `<div class="carta">${l.map(rigaPaz).join("")}</div>` : "");
    let corpo;
    if (vivi.some((p) => p.area)) {
      const aree = new Map();
      for (const p of vivi) { const a = p.area || ""; if (!aree.has(a)) aree.set(a, []); aree.get(a).push(p); }
      corpo = [...aree].map(([a, l]) => `${a ? `<div class="lbl">${esc(a)}</div>` : aree.size > 1 ? `<div class="lbl">Senza area</div>` : ""}${carta(l)}`).join("");
    } else {
      const inStanza = vivi.filter((p) => p.posto).sort((a, b) => a.posto.localeCompare(b.posto, "it", { numeric: true }));
      corpo = carta([...vivi.filter((p) => !p.posto), ...inStanza]);
    }
    if (S.mappa && S.modo === "mappa" && S.pazienti.length) {
      const senza = vivi.filter((p) => !postoSuMappa(p.ep));
      corpo = mappaHtml(vivi) + (senza.length ? `<div class="lbl">Senza posto</div>${carta(senza)}` : "");
    }
    return `<main>${stampaHtml()}${codaDi("")}${commutatore()}${nTriage() ? `<button class="rimando" data-a="modo" data-m="triage">Al triage: ${nTriage()} in attesa ›</button>` : ""}${S.pazienti.length ? corpo + (prec.length ? `<button class="prec" data-a="precapri" aria-expanded="${S.precAperti}">Episodi precedenti (${prec.length})</button>${S.precAperti ? carta(prec) : ""}` : "")
      : `<div class="vuoto">Nessun paziente nell'elenco del PC.<br>Si riempie da solo col gestionale aperto sul PC: la lista dell'area, e la lista smart con tutto il PS.</div>`}
      ${S.avviso && !S.avviso.alto ? "" : barraOrdini()}</main>`;
  }
  function tabellaHtml(t) {
    const col = t.colonne;
    const testa = `<tr><th class="nm"></th>${col.map((c, i) => `<th class="${i === 0 && c.cima !== "?" ? "ult" : ""}">${esc(c.cima)}${c.sotto ? `<small>${esc(c.sotto)}</small>` : ""}${
      c.parziale ? `<small class="parz">parziale</small>` : ""}</th>`).join("")}</tr>`;
    const corpo = t.gruppi.map((g) => `<tr class="sez"><th class="nm" colspan="1">${esc(g.nome)}</th><td colspan="${col.length}"></td></tr>${g.righe.map((r) =>
      `<tr><th class="nm">${esc(r.nome)}${r.um ? ` <small>(${esc(r.um)})</small>` : ""}</th>${r.valori.map((v) => (!v ? `<td class="vuota">·</td>`
        : `<td class="${v[1] ? "fuori" : ""}${v[2] ? " parz" : ""}">${esc(v[0])}${v[1] ? (v[1] < 0 ? "↓" : "↑") : ""}${v[3] ? `<span class="pct"> (${esc(v[3])}%)</span>` : ""}${
          // il gestionale e il portale non coincidono: il secondo valore, sotto, nella stessa cella (mai nascosto)
          Array.isArray(v[4]) ? `<span style="display:block;font-size:11px;font-style:normal;font-weight:${v[4][1] ? 600 : 400};color:${v[4][1] ? "#B3261E" : "#4A5B6B"}">portale ${esc(v[4][0])}${v[4][1] ? (v[4][1] < 0 ? "↓" : "↑") : ""}</span>` : ""}</td>`)).join("")}</tr>`).join("")}`).join("");
    return `<div class="tabw"><table class="val"><thead>${testa}</thead><tbody>${corpo}</tbody></table></div>`;
  }
  // Il PC conosce il paziente solo dalla lista smart: della sua pagina non ha ancora l'indirizzo (lo dà la
  // riga della lista della sua area, mai costruito). Nell'area su cui è il gestionale il PC la legge da sé,
  // dietro, al tocco; se no una riga: cosa fare.
  const soloSmart = (p, per = "") => `Il PC lo conosce solo dalla lista smart: ${per}apri una volta la lista ${p.area ? `«${p.area}»` : "della sua area"} nel gestionale.`;
  // (dov'è, per il PC: `qui` l'area del gestionale, `altra` un'altra, niente se non si sa; `perche`: la lettura non riuscita)
  const smartDi = (p) => { const e = S.esiti.get(p.ep); return (e && e.mai && e.smart) || p.smart || null; };
  // Un'altra area: un bottone, «Passa il PC all'area Bassa e apri ROSSI M.» — un tocco è il clic sulla
  // sua riga della lista smart, sul PC (ponteAreaApri): il PC passa a quell'area e lo apre dalla sua lista.
  // Cambia l'area del gestionale sul PC (è una scrittura). Se non si sa com'è andata: niente bottone.
  function soloSmartHtml(p, per = "") {
    const s = smartDi(p) || {}, x = S.areaTel.get(p.ep);
    const perche = s.perche ? `<br><small>${esc(s.perche)}</small>` : "";
    if (!s.altra || !p.area) return `<div class="vuoto stretto">${esc(soloSmart(p, per))}${perche}</div>`;
    const incerto = x && x.esito && x.esito.tono === "warn";
    const t = x && x.stato ? `Passo il PC all'area ${p.area}…` : `Passa il PC all'area ${p.area} e apri ${p.breve || p.nome}`;
    return `<div class="smartarea"><p>Il PC lo conosce solo dalla lista smart, e il gestionale sul PC è su un'altra area.${perche}</p>${
      incerto ? "" : `<button type="button" class="btnmini pri" data-a="areaApri" data-ep="${esc(p.ep)}" ${x && x.stato ? "disabled" : ""}>${esc(t)}</button>`}${
      x && x.esito ? `<span class="accesito ${x.esito.tono}">${esc(x.esito.testo)}</span>` : ""}</div>`;
  }
  // Una radiografia fatta e non ancora refertata: il PC lo dice con `imm` sul pezzo RX di quello che
  // aspetta (la fotocamera del gestionale nella riga della richiesta). Solo parole, e l'attesa che corre:
  // l'indirizzo delle immagini il PC non lo manda. Un PC che non manda `imm`: niente, come prima.
  // «Vedi»: con gli esiti il PC dà un gettone per ogni studio in attesa che ha le immagini (`immagini`, `attesa`) —
  // un bottone per studio (col suo nome, se sono più d'uno). Un PC che non dà gettoni: solo le parole.
  function rxPronteHtml(p) {
    const l = p && p.stato && Array.isArray(p.stato.esami) ? p.stato.esami : [];
    const x = l.find((e) => e && e.nome === "RX" && e.imm === 1);
    const att = immDi(p && p.ep).filter((y) => y.attesa);
    if (!x && !att.length) return "";
    const vedi = att.length ? `<div class="rxvedi">${att.map((y) => vediHtml(y, "btnmini pri", att.length > 1 ? `Vedi · ${y.titolo || "RX"}` : "Vedi")).join("")}</div>` : "";
    return `<div class="carta"><div class="rxpronte k-img" role="status"><b>RX</b>${x && x.t ? ` <i class="${esc(x.banda || "")}">${esc(x.t)}</i>` : ""} · immagini pronte · referto non ancora</div>${vedi}</div>`;
  }
  // «Non riesco a leggere … dal PC», col perché se l'app lo sa, e «Riprova» (la stessa richiesta della prima lettura):
  // senza, la riga grigia era un vicolo cieco — si usciva e si riapriva il paziente.
  function nonLettoHtml(cosa, azione) {
    const perche = !inLinea() ? "Senza rete." : S.pari === false ? "PC non raggiungibile." : "";
    return `<div class="vuoto">Non riesco a leggere ${cosa} dal PC.${perche ? ` ${perche}` : ""}</div><button type="button" class="grande" data-a="${azione}">Riprova</button>`;
  }
  function vistaEsiti(p) {
    const c = S.esiti.has(p.ep) ? null : copiaDi(p.ep);
    if (c) return vistaCopia(p, c);
    const e = S.esiti.get(p.ep);
    const carica = S.occupato.has("esiti" + p.ep), legge = S.occupato.has("valori" + p.ep), lg = S.legge.get(p.ep);
    if (!e) return carica ? `<div class="carica"><div class="giro"></div></div>` : nonLettoHtml("gli esiti", "esitiRiprova");
    // senza la sua pagina sul PC: niente di salvato, e niente da leggere — una riga, che dice cosa fare
    if (e.mai && !e.tabella) return soloSmartHtml(p);
    // quando li ha letti il PC: dopo un'ora, in ambra
    // (a metà: «· parziale» — il PC li rilegge da sé aprendo il paziente dopo 30 minuti; ↻ Rileggi subito)
    const parz = !!e.tabella && Array.isArray(e.tabella.colonne) && e.tabella.colonne.some((c) => c && c.parziale);
    const letti = e.tabella && e.letto ? `<small class="letti${Date.now() - e.letto > 60 * 60e3 ? " amb" : ""}">Letti sul PC ${alle(e.letto)}${parz ? " · parziale" : ""}</small>` : "";
    const stato = statoCopiaHtml(p.ep, e);
    // (come sul PC: quanti valori sono nuovi dall'ultima volta che il medico li ha guardati)
    const nuovi = e.tabella && Number(e.valoriNuovi) > 0 ? `<small class="nuovo">● ${e.valoriNuovi === 1 ? "1 nuovo" : `${Number(e.valoriNuovi)} nuovi`}</small>` : "";
    // una lettura sul PC che sta andando — col tocco, o da sé —: una riga con l'ora in cui è partita
    const leggo = legge ? `<small class="leggo" role="status">${lg && lg.modo === "apri" ? "Apro sul PC…" : lg && lg.modo === "auto" ? "Leggo i valori nuovi sul PC…" : "Leggo sul PC…"}${
      lg && lg.modo && e.dopoOrdine ? " dopo l'ordine" : ""} · ${hhmm(lg ? lg.dal : Date.now())}</small>` : "";
    const non = !legge && S.nonLetti.get(p.ep) ? `<small class="amb">Non letti da soli: ${esc(S.nonLetti.get(p.ep))}</small>` : "";
    // la pagina sul PC dice del laboratorio qualcosa che nessuna lettura ha ancora visto: la tabella qui NON è aggiornata
    const daLeggere = !legge && e.daLeggere ? `<small class="amb daleggere">Nuovi risultati nella pagina, non ancora letti · ↻ Rileggi</small>` : "";
    const valori = `<div class="carta val-lab"><div class="sezt"><div class="tv">${stato}${letti}${nuovi}${leggo}${non}${daLeggere}</div>
        <button class="agg lab" data-a="valori" ${legge ? "disabled" : ""}>↻ Rileggi</button></div>
      ${e.tabella ? tabellaHtml(e.tabella) : legge ? "" : `<div class="vuoto stretto">${e.lab === false ? "Nella sua pagina non ci sono prelievi." : "Valori non ancora letti sul PC: ↻ Rileggi li legge."}</div>`}</div>`;
    // i referti del laboratorio (emogas, emocromo…) non fra ECG, immagini e visite: a parte, in fondo
    // (con la tabella dei valori il PC non li manda: lì quello che dicono c'è già)
    const lab = e.referti.filter((r) => r.tipo === "lab"), altri = e.referti.filter((r) => r.tipo !== "lab");
    const imm = immDi(p.ep);
    const carta = (l) => (l.length ? `<div class="carta">${l.map((r) => {
      const aperto = S.aperti.has(r.id);
      // (le immagini di questo referto: solo se il PC è certo che sono sue — la fotocamera nella stessa cella)
      const vi = r.tipo !== "lab" ? imm.find((y) => y.ref === r.id) : null;
      return `<div class="refw${["lab", "ecg", "img"].includes(r.tipo) ? " k-" + r.tipo : ""}">${vi ? vediHtml(vi, `vedi${r.pdf ? " dopo" : ""}`) : ""}<button class="ref${r.pdf ? " conpdf" : ""}${vi ? " conimm" : ""}" data-a="referto" data-id="${esc(r.id)}" aria-expanded="${aperto}"><span class="r1"><span class="q">${esc(r.quando)}</span><span class="t">${esc(r.titolo)}</span>${r.nuovo ? `<span class="nuovo">nuovo</span>` : ""}</span>${
        aperto ? (r.testo ? `${Number(r.letto) > 0 ? `<small class="letti">Letto sul PC ${alle(Number(r.letto))}</small>` : ""}<div class="testo">${esc(r.testo)}</div>` : `<div class="manca">${r.lungo ? "Testo troppo lungo per il telefono: leggilo sul PC."
          : r.senzaTesto && !r.pdf ? "PDF senza testo: aprilo sul PC."
          : r.soloPdf ? (r.pdf ? "Di TC, ecografie e visite c'è il PDF, non il testo: tocca «PDF»." : "Di TC, ecografie e visite c'è il PDF, non il testo: sul PC non è ancora salvato.")
          : legge ? "Lo leggo sul PC…" : "Testo non ancora letto sul PC: ↻ Rileggi lo prende."}</div>`) : ""}</button>${
        r.pdf ? `<button class="prn" data-a="stampaRef" data-id="${esc(r.id)}" aria-label="${esc(stampaNo() || "Stampa il referto")}" ${(S.stampa && !S.stampa.fine) || stampaNo() ? "disabled" : ""}>🖨️</button><button class="pdf" data-a="pdf" data-id="${esc(r.id)}" data-n="${Number(r.pdf) || 0}" ${S.occupato.has("pdf" + r.id) ? "disabled" : ""}>PDF</button>` : ""}</div>`;
    }).join("")}</div>` : "");
    return `${valori}${rxPronteHtml(p)}${carta(altri)}${lab.length ? `<div class="lbl">Laboratorio</div>${carta(lab)}` : ""}${e.nota ? `<p class="piede">${esc(e.nota)}</p>` : ""}`;
  }
  // Una copia del PC dice sempre che è una copia, e di quando, finché il controllo non la conferma; confermata,
  // «Aggiornato alle HH:MM». (Le ore sono quelle del PC, riportate a quelle del telefono.)
  function statoCopiaHtml(ep, e) {
    const ora = (t) => hhmm(t - (S.scarto || 0));
    if (Number(e.copia) > 0) {
      const c = S.controllo.get(ep);
      return c && c.stato === "no"
        ? `<small class="amb copiapc">Copia delle ${esc(ora(e.copia))} · non ho potuto controllare <button type="button" class="btnmini" data-a="esitiRiprova">Riprova</button></small>`
        : `<small class="amb copiapc" role="status">Copia delle ${esc(ora(e.copia))} · controllo sul PC…</small>`;
    }
    return Number(e.controllato) > 0 ? `<small class="letti">Aggiornato alle ${esc(ora(e.controllato))}</small>` : "";
  }
  // La copia, finché il PC non risponde: in grigio, con l'ora in cui era arrivata, nessun comando dentro.
  function vistaCopia(p, c) {
    const controllo = S.occupato.has("esiti" + p.ep) ? "controllo sul PC…" : "non ancora ricontrollata";
    const salva = S.esiti;
    S.esiti = new Map([[p.ep, copiaDaMostrare(c)]]);
    let h;
    try { h = vistaEsiti(p); } finally { S.esiti = salva; }
    return `<div class="copia" aria-live="polite"><p class="copiat" role="status">Copia delle ${esc(hhmm(c.ts))} · ${controllo}</p>${h}</div>`;
  }
  // Accanto al nome di un esame, come nelle Richieste del PC (le stesse parole): «✓ 11:40» le richieste già tornate,
  // in verde; «40′» quella in attesa, in ambra (rosso oltre la seconda soglia del suo tipo), «in attesa» senza l'ora;
  // letto da più di mezz'ora, tutto in grigio e «letto 11:02». Un doppione si vede prima di sceglierlo.
  function suffissoEsame(ep, k) {
    const u = S.catalogo && S.catalogo.ultimi && S.catalogo.ultimi[ep], x = u && u.e && u.e[k];
    if (!x) return null;
    const ora = Date.now() + (S.scarto || 0), pezzi = [], f = Array.isArray(x.f) ? x.f.filter(Number.isFinite) : [];
    const tinta = (cls, t) => `<span class="${u.v ? "" : cls}">${esc(t)}</span>`;
    if (f.length) pezzi.push(tinta("uok", `✓ ${f.map(hhmm).join(", ")}`));
    else if (x.ok) pezzi.push(tinta("uok", "✓"));
    if (x.w) {
      const min = Number.isFinite(x.a) && x.a > 0 && !u.v ? Math.max(0, Math.floor((ora - x.a) / 60e3)) : null;
      pezzi.push(tinta(min != null && Number.isFinite(x.r) && ora >= x.r ? "uros" : "uatt", min != null ? durata(min) : "in attesa"));
    }
    if (u.v && Number.isFinite(u.l)) pezzi.push(`<span>letto ${esc(hhmm(u.l))}</span>`);
    if (!pezzi.length) return null;
    const titolo = `${f.length ? `Già fatto: richieste delle ${f.map(hhmm).join(", ")}` : x.ok ? "Già fatto" : ""}${
      x.w ? `${f.length || x.ok ? " · " : ""}in attesa${Number.isFinite(x.a) && x.a > 0 ? ` dalle ${hhmm(x.a)}` : ""}` : ""}${Number.isFinite(u.l) ? ` · letto alle ${hhmm(u.l)}` : ""}`;
    return { html: ` <span class="ult${u.v ? " vecchio" : ""}">${pezzi.join(" ")}</span>`, titolo };
  }
  function vistaRichieste(p) {
    const c = S.catalogo;
    if (!c) return `<div class="carica"><div class="giro"></div></div>`;
    if (p.prec) return `<div class="vuoto">Episodio precedente: per ordinare apri quello di oggi.</div>`;
    if (!p.ordina) return soloSmartHtml(p, "per ordinare, ");
    const s = selDi(p.ep);
    // sul telefono solo i quesiti che sono un pacchetto di esami, coi nomi corti (in una riga)
    const BREVE = { "dolore toracico": "Dol th", "dolore addominale": "Dol add" };
    const quesiti = c.quesiti.filter((q) => c.pacchetti.some((x) => x.q === q && x.esami.length)).map((q) => {
      const on = s.pacchetto === q;
      return `<button class="chip${on ? " on" : ""}" data-a="quesito" data-q="${esc(q)}" aria-pressed="${!!on}" aria-label="${esc(q)}">${esc(BREVE[q.toLowerCase()] || q)}</button>`;
    }).join("");
    const stati = statiProfili(p.ep);
    const gruppi = c.gruppi.map((g) => `<div class="gruppo"><h3>${esc(g.nome)}</h3>${g.profili.length ? `<div class="chips">${g.profili.map((pr, i) => {
      const st = stati.get(pr), dove = st && st.dove ? st.dove.toLowerCase() : "";
      const parz = st && st.accesa && !st.piena;
      return `<button class="chip prof${st && st.piena ? " on" : parz ? " parz" : ""}" data-a="profilo" data-g="${esc(g.nome)}" data-i="${i}" aria-pressed="${st && st.piena ? "true" : parz ? "mixed" : "false"}">${ICO_PROFILO}${esc(pr.nome)}${
        parz ? `<span class="pn">${st.n}/${st.tot}</span>` : ""}${dove ? `<span class="pdove">· ${esc(dove)}</span>` : ""}</button>`;
    }).join("")}</div>` : ""}<div class="griglia">${g.esami.map((k) => { const u = suffissoEsame(p.ep, k); return `<button class="esame${s.esami.has(k) ? " on" : ""}" data-a="esame" data-k="${esc(k)}"${
      u ? ` aria-label="${esc(`${c.nomi[k] || k} · ${u.titolo}`)}"` : ""}><span class="nm">${esc(c.nomi[k] || k)}</span>${u ? u.html : ""}</button>`; }).join("")}</div></div>`).join("");
    return `<div class="carta q-w"><input id="quesito" type="text" enterkeyhint="done" autocomplete="off" placeholder="Quesito diagnostico" value="${esc(s.q)}"><div class="chips">${quesiti}</div></div>
      <div class="carta">${gruppi}</div>${ristampeHtml(p)}${anagRiga()}`;
  }
  // La stazione di stampa collegata al PC (il suo nome) e dove vanno i fogli:
  // la scelta del PC, o l'ultima toccata qui. Fino a quattro stazioni per PC
  // (`stazioni`, col numero di ognuna: un PC con una sola, o di prima, dice
  // solo `stazione`, il nome). `staTel`: quella che vale per il telefono, e
  // `staDi` il suo nome; i comandi portano il suo numero (`staArg`) — con una
  // sola non serve, e non si manda (com'era).
  const staTutte = () => {
    const st = (S.catalogo && S.catalogo.stampa) || {};
    if (!st.stazione) return [];
    return Array.isArray(st.stazioni) && st.stazioni.length > 1 ? st.stazioni.filter((x) => x && typeof x.id === "string" && x.id) : [{ id: "", nome: st.stazione }];
  };
  const staDi = () => (staTel() || {}).nome || "";
  // Il PC stampa da solo (l'aiutante)? Se no, quello che il telefono manda a
  // stampare sul PC aspetterebbe un tocco là: i bottoni si spengono, col perché,
  // prima del tocco. Verso la stazione l'aiutante del PC non serve; un PC che
  // non lo dice (`auto` assente): come prima.
  const STAMPA_NO = "Sul PC la stampa automatica non è impostata";
  const stampaNo = (dove = doveTel()) => (S.catalogo && S.catalogo.stampa && S.catalogo.stampa.auto === false && dove !== "stazione" ? STAMPA_NO : "");
  // La stampante DEL TELEFONO, per PC associato: il PC o la stazione — l'ultima toccata in
  // «Stampa: PC · Infermeria» (sopra un ordine, sopra «Richieste fatte»), e da lì vale per tutto:
  // ordini, ristampe, «Stampa PDF», 🖨️ dei referti. Non scelta: quella del PC (il catalogo).
  // Senza stazione: sempre il PC.
  const DOVE = "psassist.ponte.dove.v1", doveMem = {};   // (doveMem: se la memoria del telefono non c'è, vale finché l'app è aperta)
  // l'ultima toccata, per questo PC: "qui", "stazione" (con una sola) o "sta:<numero>" (con più)
  function doveMemo() {
    const id = S.coppia && S.coppia.id;
    let x = doveMem[id] || "";
    try { x = x || (JSON.parse(localStorage.getItem(DOVE) || "null") || {})[id] || ""; } catch { /* solo quella del PC */ }
    return typeof x === "string" ? x : "";
  }
  // Dove stampa il telefono: la sua scelta (l'ultima toccata, per questo PC) se il PC elenca ancora quella
  // stazione, se no quella del PC — tutt'e due come il PC le pubblica (il `stampa` del catalogo: `stazioni`,
  // `dove`, `doveSta`, e `stazione`, il nome della sua scelta o della prima). Il telefono non decide niente:
  // cerca la sua nell'elenco, e se non c'è prende quella del PC. `sta`: la stazione (col nome), anche quando si
  // stampa sul PC; la chiave di una voce è quella che si ricorda ("stazione" con una sola, "sta:<numero>" con più).
  function staChiave(s, l = staTutte()) { return l.length > 1 ? "sta:" + s.id : "stazione"; }
  function doveRisolta() {
    const st = (S.catalogo && S.catalogo.stampa) || {}, l = staTutte();
    if (!l.length) return { dest: "qui", sta: null };
    // (la stazione del PC: la sua scelta; se il PC stampa da sé, quella che mostra — `stazione`, il nome — cercata
    // nell'elenco per avere il suo numero: l'etichetta libera può andare lì anche quando i fogli vanno al PC)
    const delPc = { dest: st.dove === "stazione" ? "stazione" : "qui", sta: l.find((s) => s.id === st.doveSta) || l.find((s) => s.nome === st.stazione) || l[0] };
    const x = doveMemo();
    if (x === "qui") return { dest: "qui", sta: delPc.sta };
    const mia = l.find((s) => staChiave(s, l) === x);
    return mia ? { dest: "stazione", sta: mia } : delPc;
  }
  function staTel() { return doveRisolta().sta; }
  const staArg = () => (staTutte().length > 1 ? { sta: staTel().id } : {});
  function doveTel() { return doveRisolta().dest; }
  function scegliDoveTel(d) {
    const id = S.coppia && S.coppia.id, v = d === "stazione" ? "stazione" : /^sta:[\w-]{1,24}$/.test(d) ? d : "qui";
    doveMem[id] = v;
    try { const o = JSON.parse(localStorage.getItem(DOVE) || "null") || {}; o[id] = v; localStorage.setItem(DOVE, JSON.stringify(o)); } catch { /* solo in memoria */ }
    render();
  }
  const doveDi = () => doveTel();   // (una per tutti: si ricorda)
  // Dove stampa, SEMPRE detto: «🖨 PC · locale», o la stazione («🖨 Infermeria OBI»). Un tocco apre la scelta
  // (foglioDove): il PC per primo, poi ogni stazione, com'è; quella di adesso con la spunta.
  const doveNome = (d = doveTel()) => (d === "stazione" && staDi() ? staDi() : "PC · locale");
  function doveHtml(p) {
    const d = doveDi(p && p.ep);
    return `<div class="dove" role="group" aria-label="Dove stampano i fogli"><span>Stampa</span><button type="button" data-a="dovepop" class="dovechip" aria-haspopup="dialog">🖨 ${esc(doveNome(d))}</button></div>`;
  }
  // la scelta, un foglio come gli altri: un tocco su una voce sceglie (come prima: si ricorda per questo PC) e chiude.
  // Non stampa niente, e un ordine già partito resta dov'era.
  function foglioDove() {
    const d = doveTel(), t = staTel(), l = staTutte();
    const info = (DISP.get(S.coppia && S.coppia.id) || {}).info, uno = info && info.stazione;
    const hh = (fra) => { const x = new Date(Date.now() + fra); return `${String(x.getHours()).padStart(2, "0")}:${String(x.getMinutes()).padStart(2, "0")}`; };
    const stato = (s) => {
      const vivo = "presente" in s ? s.presente : uno && typeof uno.presente === "boolean" ? uno.presente : null;
      return [vivo === true ? "risponde" : vivo === false ? "non risponde" : "", s.tieni === true ? "resta installata" : Number.isFinite(s.fra) ? `si toglie alle ${hh(s.fra)}` : ""].filter(Boolean).join(" · ");
    };
    // (3.98.5) sotto ogni voce le sue stampanti, coi nomi che il medico ha dato loro: «Etichette: Sala rossa etichette (Zebra ZD421)»
    const voce = (k, nome, sotto, on, stp) => `<button type="button" class="voce${on ? " on" : ""}" data-a="dove" data-d="${esc(k)}" aria-pressed="${on}"><b>${on ? "✓ " : ""}${esc(nome)}</b>${sotto ? `<span>${esc(sotto)}</span>` : ""}${stp ? `<span class="dovest">${esc(stp)}</span>` : ""}</button>`;
    const st = (S.catalogo && S.catalogo.stampa) || {};
    const stp = (n) => (n && typeof n === "object" ? [n.etichette ? `Etichette: ${n.etichette}` : "", n.a4 ? `A4: ${n.a4}` : ""].filter(Boolean).join(" · ") : "");
    const diSta = (s) => stp(s.stampanti || (l.length === 1 ? st.stazioneStampanti : null));
    const stampaQui = st.auto === false ? "col dialogo, sul PC" : "";
    return `<div class="foglio" role="dialog" aria-modal="true" aria-label="Dove stampa"><button type="button" class="velo" data-a="dovechiudi" aria-label="Chiudi"></button>
      <div class="pannello"><div class="capo"><b>Dove stampa</b><button type="button" class="chiudi" data-a="dovechiudi">Fine</button></div>
      ${voce("qui", "PC · locale", stampaQui, d === "qui", st.auto === false ? "" : stp(st.stampanti))}${l.map((s) => voce(staChiave(s, l), s.nome, stato(s), d === "stazione" && (l.length === 1 || (t && t.id === s.id)), diSta(s))).join("")}
      ${l.length ? "" : `<p class="stdesc">Per aggiungere una stazione: sul suo PC apri «Stazione di stampa», e qui ⋯ → Scansiona il QR.</p>`}</div></div>`;
  }
  function ctaHtml(p) {
    if (S.scheda === "cartella") return ctaCartella(p);
    if (S.scheda === "terapia") return S.terapiaSi ? ctaTerapia(p) : "";
    if (S.scheda !== "richieste" || !S.catalogo || !p.ordina || p.prec) return "";
    const s = selDi(p.ep), n = s.esami.size, c = S.catalogo;
    const rx = [...s.esami].some((k) => c.rx.includes(k)), lab = [...s.esami].some((k) => !c.rx.includes(k));
    const nTxt = n === 1 ? "1 esame" : `${n} esami`;
    const occupato = S.inviati.has(p.ep), bloccato = S.bloccati.has(p.ep);
    const armato = S.arma && S.arma.ep === p.ep;
    if (!n && !occupato && !bloccato && !armato) return "";   // niente da confermare: niente barra (compare scegliendo un esame)
    // (due pazienti con lo stesso cognome: il ⚠ anche qui, e il nome col suo segno)
    // (armato: due righe — che cosa, e per chi: il nome intero, l'età e il posto, che guardano dal paziente sbagliato)
    const etichetta = armato ? `<span class="l1">Ordino ${nTxt} · tocca di nuovo</span><span class="l2">${p.omonimo ? "⚠ " : ""}${esc(chi(p))}</span>`
      : esc(occupato ? (S.coda.has(S.inviati.get(p.ep)) ? "In coda…" : "Mando l'ordine al PC…") : bloccato ? "Controllo gli ordini sul PC…"
        : `Conferma e stampa · ${nTxt}${staDi() && doveDi(p.ep) === "stazione" ? ` → ${staDi()}` : ""}`);
    const perche = bloccato ? "Prima di un altro ordine, il PC dice se quello di prima è partito"
      : n && !s.q.trim() ? "Scrivi il quesito diagnostico" : rx && lab ? "Laboratorio e radiologia in richieste separate: il PC le conferma e le stampa tutte" : "";
    const nomi = [...s.esami].map((k) => c.nomi[k] || k).join(", ");
    return `<div class="cta">${n ? `<div class="sel">${esc(nomi)}</div>${doveHtml(p)}` : ""}<button id="ordina" data-a="ordina" class="${armato ? "arma" : ""}" ${occupato || bloccato ? "disabled" : !n || !s.q.trim() ? "aria-disabled=\"true\"" : ""}>${etichetta}</button>${
      perche ? `<div class="perche">${esc(perche)}</div>` : ""}</div>`;
  }
  // ---- perChi: UGUALE in ps-app/src/core/28-note-dafare.js e in public/ponte/app.js (lo controlla test/nodo/dafare-per.mjs)
  // Un promemoria «… per <paziente>» è di quel paziente: «Richiamare radiologia per Rossi», «ECG di controllo per
  // rossi mario», «Per Bianchi: emocromo». Il nome è quello dopo un «per» (una parola intera: «perfusione» non conta):
  // si provano dall'ultimo al primo, e vale il primo che torna con un paziente («chiamare per Rossi per le 14»: Rossi).
  // Senza badare a maiuscole, accenti e apostrofi («D'Angelo» = «DANGELO» = «D ANGELO»), si confronta coi
  // pazienti dell'elenco ({ ep, nome }, cognome per primo): basta il cognome («De Luca» intero), cognome e nome (o
  // l'iniziale: «rossi m») restringono; due parole o più si riconoscono anche col nome davanti («Mario Rossi»). Dopo il
  // nome possono venire altre parole («per Rossi domattina»): vale il nome più lungo che torna con qualcuno.
  // Restituisce { chi: le parole riconosciute, candidati: [ep, …] } — uno, o più (due Rossi: si sceglie) —, o null.
  function perChi(testo, pazienti) {
    const pulisci = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/['’‘`´]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    const parole = pulisci(testo).split(" ").filter(Boolean);
    // le parole scritte (q) contro quelle del nome (p), attaccate e ai confini delle parole del nome
    const torna = (q, p) => {
      const qs = q.join(""), ps = p.join("");
      if (!ps.startsWith(qs)) return false;
      const fini = [];
      let n = 0;
      for (const w of p) { n += w.length; fini.push(n); }
      if (fini.includes(qs.length)) return true;
      // l'ultima scritta è un'iniziale, all'inizio di una parola del nome: «rossi m»
      const ult = q[q.length - 1];
      return q.length >= 2 && ult.length === 1 && [0, ...fini].includes(qs.length - 1);
    };
    const elenco = (Array.isArray(pazienti) ? pazienti : []).filter((x) => x && x.ep)
      .map((x) => ({ ep: String(x.ep), p: pulisci(x.nome).split(" ").filter(Boolean) })).filter((x) => x.p.length);
    for (let i = parole.length - 2; i >= 0; i--) {
      if (parole[i] !== "per") continue;
      const dopo = parole.slice(i + 1, i + 7);
      for (let k = dopo.length; k >= 1; k--) {
        const q = dopo.slice(0, k);
        const c = elenco.filter(({ p }) => torna(q, p) || (q.length >= 2 && p.some((_, r) => r > 0 && torna(q, [...p.slice(r), ...p.slice(0, r)]))));
        const eps = [...new Set(c.map((x) => x.ep))];
        if (eps.length) return { chi: q.join(" "), candidati: eps };
      }
    }
    return null;
  }
  // ---- fine perChi
  // «Da fare», come sul PC: una lista sola, ogni voce con la sua spunta tonda, l'ora (se c'è) davanti e il testo;
  // spuntata resta lì, barrata, finché il PC non la toglie (5 minuti) o non si preme il suo cestino. Un solo campo, «+ nota».
  const CESTINO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';
  const FATTO_MS = 5 * 60e3;   // come sul PC: una voce spuntata resta 5 minuti
  // (un PC che non manda `df`: la nota e i promemoria di prima, in lettura)
  function vociDf(p) {
    const l = Array.isArray(p.df) ? p.df : [...(p.nota ? [{ id: "nota", testo: p.nota, t: null, fatto: null }] : []), ...(p.prom || []).map((x) => ({ id: x.id, testo: x.testo, t: x.t, fatto: null }))];
    return l.filter((x) => !x.fatto || Date.now() + S.scarto - x.fatto <= FATTO_MS);
  }
  function rigaDf(x, ep) {
    const id = esc(x.id), e = esc(ep), occ = "";   // (3.97.1: mai fermo — la spunta e il cestino vanno nella coda)
    return `<div class="promr dfr${x.fatto ? " fatta" : ""}"><button type="button" class="dfck" role="checkbox" aria-checked="${x.fatto ? "true" : "false"}" data-a="dfck" data-ep="${e}" data-pid="${id}" aria-label="${esc(x.testo)}"${occ}></button>${
      x.t != null ? `<span class="quando ${x.fatto ? "" : banda(x.t)}">${esc(oraProm(x.t))}</span>` : ""}<span class="cosa">${esc(x.testo)}${azSegnoHtml(azSegno(ep, x.id))}</span>${
      x.fatto ? `<button type="button" class="dfx" data-a="dftogli" data-ep="${e}" data-pid="${id}" aria-label="Cancella ${esc(x.testo)}"${occ}>${CESTINO}</button>` : ""}</div>`;
  }
  // La riga sotto il nome: la voce aperta più vicina (prima i promemoria, per ora) e quante altre — «○ 11:30 ecg di controllo · +2»;
  // senza voci, «○ + nota» (da un episodio precedente, niente). Un tocco apre la lista col campo «+ nota».
  function dfRiga(p) {
    const l = vociDf(p).filter((x) => !x.fatto).sort((a, b) => (a.t != null ? 0 : 1) - (b.t != null ? 0 : 1) || (a.t || 0) - (b.t || 0));
    if (!l.length && p.prec) return "";
    const x = l[0];
    return `<button type="button" class="dfriga${x ? "" : " vuota"}" data-a="dfapri" aria-label="Da fare"><span class="t">○ ${x ? `${x.t != null ? `<span class="q ${banda(x.t)}">${esc(oraProm(x.t))}</span> ` : ""}${esc(x.testo)}` : "+ nota"}</span>${
      l.length > 1 ? `<span class="pi">· +${l.length - 1}</span>` : ""}</button>`;
  }
  // «… per <paziente>» sotto «+ nota»: un paziente solo, «→ ROSSI M.» e ✕ (resta a questo paziente); due o più, la
  // scelta a tocchi col posto e l'area; nessuno (o questo stesso), niente. Lo stato è del testo scritto (S.perTel).
  function perCand(ep) {
    const r = perChi(S.promTesto, (S.pazienti || []).filter((p) => !p.prec).map((p) => ({ ep: p.ep, nome: p.nome || p.breve || "" })));
    return r ? r.candidati.filter((x) => x !== ep) : [];
  }
  function perDest(ep) {
    const cand = perCand(ep), chiave = cand.join(",");
    if (!S.perTel || S.perTel.chiave !== chiave) S.perTel = { chiave, scelto: null, no: false };
    const s = S.perTel;
    return s.no ? null : s.scelto && cand.includes(s.scelto) ? s.scelto : cand.length === 1 ? cand[0] : null;
  }
  function perBoxHtml(ep) {
    const dest = perDest(ep), cand = perCand(ep);
    if (!cand.length || S.perTel.no) return "";
    const chi = (x) => { const p = paziente(x) || {}; return { b: p.breve || p.nome || "ep. " + x, dove: [p.posto, p.area && !String(p.posto || "").toLowerCase().includes(String(p.area).toLowerCase()) ? p.area : ""].filter(Boolean).join(" · ") }; };
    if (dest) {
      const c = chi(dest);
      return `<span class="perva">→ <b>${esc(c.b)}</b>${c.dove ? ` <small>${esc(c.dove)}</small>` : ""}</span>${
        cand.length > 1 ? `<button type="button" data-a="perscegli" data-ep="">cambia</button>` : ""}<button type="button" class="perx" data-a="perno" aria-label="Non associarla: resta a questo paziente">✕</button>`;
    }
    return `<span class="perq">Per chi?</span>${cand.map((x) => { const c = chi(x); return `<button type="button" class="perp" data-a="perscegli" data-ep="${esc(x)}">${esc(c.b)}${c.dove ? `<small>${esc(c.dove)}</small>` : ""}</button>`; }).join("")}<button type="button" class="perx" data-a="perno" aria-label="Nessuno di questi: resta a questo paziente">✕</button>`;
  }
  // il foglio: la lista del paziente con le sue spunte, e il campo «+ nota»
  function foglioDf(p) {
    const righe = vociDf(p).map((x) => rigaDf(x, p.ep)).join("");
    const add = p.prec ? "" : `<div class="addprom"><input id="promin" type="text" enterkeyhint="done" autocomplete="off" placeholder="+ nota" value="${esc(S.promTesto)}" aria-label="Nuova nota: con un'ora («11:30 tropo», «tra 2h ECG») è un promemoria" ${S.occupato.has("prom" + p.ep) ? "disabled" : ""}><div class="perbox" id="perbox" aria-live="polite">${perBoxHtml(p.ep)}</div></div>`;
    return `<div class="foglio" role="dialog" aria-modal="true" aria-label="Da fare"><button type="button" class="velo" data-a="dfchiudi" aria-label="Chiudi"></button>
      <div class="pannello" data-k="df"><div class="capo"><b>Da fare · ${esc(p.breve || p.nome)}</b><button type="button" class="chiudi" data-a="dfchiudi">Chiudi</button></div>
      <div class="carta note">${righe ? `<div class="proms">${righe}</div>` : ""}${add}</div></div></div>`;
  }
  // Le allergie, con le parole del PC («Allergie: nega», «non compilate», «non lette», o il testo): sotto il nome, in rosso se c'è un testo
  const allergieHtml = (p, cl = "alle") => (p && p.allergie && typeof p.allergie.t === "string" && p.allergie.t ? `<div class="${cl}${p.allergie.k === "ros" ? " ros" : ""}">${esc(p.allergie.t)}</div>` : "");
  // «Da fare» sulla schermata principale: le voci di tutti i pazienti, per paziente (cognome e posto: un tocco apre il
  // paziente), prima i promemoria per ora, poi le cose da fare, poi quelle appena spuntate. Niente pazienti vuoti.
  function dafareHtml(vivi) {
    const gruppi = vivi.map((p) => ({ p, l: vociDf(p).sort((a, b) => (a.fatto ? 1 : 0) - (b.fatto ? 1 : 0) || (a.t != null ? 0 : 1) - (b.t != null ? 0 : 1) || (a.t || 0) - (b.t || 0)) })).filter((g) => g.l.length);
    if (!gruppi.length) return `<div class="vuoto">Niente da fare.</div>`;
    return gruppi.map(({ p, l }) => `<div class="carta dfg"><button class="dfhd" data-a="paz" data-ep="${esc(p.ep)}"><b>${p.omonimo ? "⚠ " : ""}${esc(cognome(p))}</b>${p.posto ? `<span class="posto">${esc(p.posto)}</span>` : ""}</button><div class="proms">${l.map((x) => rigaDf(x, p.ep)).join("")}</div></div>`).join("");
  }
  // le voci aperte (non spuntate) di tutti i pazienti in elenco: il pallino del bottone «Da fare»
  const nDafare = () => (S.pazienti || []).filter((p) => !p.prec).reduce((n, p) => n + vociDf(p).filter((x) => !x.fatto).length, 0);
  // «Da fare» dalla testata: la vista, e «‹» torna dove si era (la vista e la scheda del paziente)
  function apriDafare() {
    if (S.vista.nome !== "dafare") S.dafareDa = { vista: { ...S.vista }, scheda: S.scheda };
    S.vista = { nome: "dafare", ep: "" };
    S.menu = false; S.dfFoglio = false; S.pinFoglio = ""; S.arma = null;
    render();
  }
  function chiudiDafare() {
    const da = S.dafareDa;
    S.dafareDa = null;
    if (da && da.vista.nome === "paziente" && paziente(da.vista.ep)) { S.vista = da.vista; S.scheda = da.scheda; }
    else if (da && da.vista.nome !== "paziente" && da.vista.nome !== "dafare") S.vista = da.vista;
    else S.vista = { nome: "lista", ep: "" };
    render();
  }
  function vistaDafare() {
    if (!S.pazienti) return `<main><div class="carica"><div class="giro"></div></div></main>`;
    return `<main>${stampaHtml()}${codaDi("")}${dafareHtml(S.pazienti.filter((p) => !p.prec))}${S.avviso && !S.avviso.alto ? "" : barraOrdini()}</main>`;
  }
  function vistaPaziente() {
    const p = paziente(S.vista.ep);
    if (!p) return `<main><div class="vuoto">Questo paziente non è più nell'elenco del PC.</div></main>`;
    const ordini = codaDi(p.ep) + ordiniDi(p.ep).map((o) => ordineHtml(o)).join("");
    const tab = (s, t) => `<button class="${S.scheda === s ? "on" : ""}" data-a="scheda" data-s="${s}" role="tab" aria-selected="${S.scheda === s}">${t}</button>`;
    const ter = S.terapiaSi && S.scheda === "terapia";
    return `<main>${allergieHtml(p)}${dfRiga(p)}${vitaliHtml(p)}${accPazHtml(p)}${barraOrdini(p.ep)}${stampaHtml()}<div class="seg" role="tablist">${tab("richieste", "Richieste")}${tab("esiti", "Esiti")}${tab("cartella", "Cartella")}${S.terapiaSi ? tab("terapia", "Terapia") : ""}</div>
      ${ordini}${S.scheda === "esiti" ? vistaEsiti(p) : S.scheda === "cartella" ? vistaCartella(p) : ter ? vistaTerapia(p) : vistaRichieste(p)}</main>${ctaHtml(p)}${
      S.eoSheet && S.scheda === "cartella" && S.eo ? foglioEo() : ""}${ter ? foglioTerapia(p) : ""}${S.dfFoglio ? foglioDf(p) : ""}${S.pinFoglio === p.ep ? foglioPin(p) : ""}${S.dovePop ? foglioDove() : ""}${
      S.anag && S.anag.ep === p.ep && S.scheda === "richieste" ? foglioAnag(p) : ""}${S.imm && S.imm.ep === p.ep && S.scheda === "esiti" ? foglioImm(p) : ""}`;
  }
  // La cartella: i campi della pagina del paziente sul PC, ognuno com'è là.
  // Si scrive dove il gestionale lascia scrivere; il resto si legge e basta.
  // sopra l'esame obiettivo, e solo lì: i suoi EO di base per nome, poi «Altri…» (Casi e Frasi, in un foglio)
  function eoHtml(p) {
    if (!S.eo) return "";
    const basi = S.eo.filter((v) => v.gruppo === "base"), altri = S.eo.some((v) => v.gruppo !== "base");
    const a = S.eoAnnulla && S.eoAnnulla.ep === p.ep ? S.eoAnnulla : null;
    return `<div class="chips eoc" role="group" aria-label="Esami obiettivi salvati">${basi.map((v) => `<button type="button" class="chip" data-a="eo" data-k="${esc(v.k)}">${esc(v.nome)}</button>`).join("")}${
      altri ? `<button type="button" class="chip" data-a="eoaltri">Altri…</button>` : ""}</div>${
      a ? `<div class="eoann" role="status"><span>Inserito: ${esc(a.nome)}</span><button type="button" data-a="eoannulla">Annulla</button></div>` : ""}`;
  }
  // il foglio di «Altri…»: i Casi e le Frasi, ognuno col nome e la prima riga; la ricerca solo se sono tanti
  function foglioEo() {
    const altri = (S.eo || []).filter((v) => v.gruppo !== "base"), lungo = altri.length > 15, q = S.eoQ.trim().toLowerCase();
    const vis = lungo && q ? altri.filter((v) => (v.nome + " " + v.testo).toLowerCase().includes(q)) : altri;
    const gruppo = (g, titolo) => {
      const l = vis.filter((v) => v.gruppo === g);
      return l.length ? `<div class="lbl">${titolo}</div><div class="carta">${l.map((v) => `<button type="button" class="voce" data-a="eo" data-k="${esc(v.k)}"><b>${esc(v.nome)}</b><span>${esc(v.testo.replace(/\s+/g, " ").slice(0, 100))}</span></button>`).join("")}</div>` : "";
    };
    return `<div class="foglio" role="dialog" aria-modal="true" aria-label="Altri esami obiettivi"><button type="button" class="velo" data-a="eochiudi" aria-label="Chiudi"></button>
      <div class="pannello"><div class="capo"><b>Esame obiettivo</b><button type="button" class="chiudi" data-a="eochiudi">Chiudi</button></div>${
      lungo ? `<input id="eocerca" type="search" enterkeyhint="search" autocomplete="off" placeholder="Cerca" aria-label="Cerca fra i casi e le frasi" value="${esc(S.eoQ)}">` : ""}${
      gruppo("casi", "Casi")}${gruppo("frasi", "Frasi")}${vis.length ? "" : `<div class="vuoto">Niente trovato.</div>`}</div></div>`;
  }
  function vistaCartella(p) {
    const c = S.cartelle.get(p.ep);
    const legge = S.occupato.has("cartella" + p.ep), salva = S.occupato.has("csalva" + p.ep);
    if (!c) return legge ? `<div class="carica"><div class="giro"></div></div>` : (smartDi(p) || {}).altra ? soloSmartHtml(p) : nonLettoHtml("la cartella", "cartellaRiprova");
    const b = S.cbozze.get(p.ep) || new Map();
    const letto = c.letto ? `<small class="letti${Date.now() - c.letto > 60 * 60e3 ? " amb" : ""}">Letto sul PC ${alle(c.letto)}</small>` : "";
    const campi = CARTELLA.map(([nome, etichetta]) => {
      const x = c.campi.find((y) => y.nome === nome);
      if (!x) return "";
      const chiuso = x.ro || p.prec;
      return `<label class="cc${chiuso ? " ro" : ""}"><span>${esc(etichetta)}</span>${nome === CAMPO_EO && !chiuso && !salva ? eoHtml(p) : ""}<textarea id="cc-${nome}" rows="1" ${chiuso || salva ? "readonly" : ""} ${chiuso ? 'placeholder="—" tabindex="-1"' : ""} aria-label="${esc(etichetta)}">${
        esc(b.has(nome) ? b.get(nome).testo : x.v)}</textarea></label>`;
    }).join("");
    return `<div class="carta cartella"><div class="sezt"><div class="tv">${letto}</div>
      <button class="agg" data-a="crileggi" ${legge || salva ? "disabled" : ""}>${legge ? "Leggo sul PC…" : "↻ Rileggi"}</button></div>${campi}</div>`;
  }
  // il «Salva» della cartella, in fondo: c'è solo quando c'è qualcosa da salvare (o da dire)
  function ctaCartella(p) {
    const st = S.cstato.get(p.ep), salva = S.occupato.has("csalva" + p.ep), n = cambiatiDi(p.ep).length;
    const perche = st ? `<div class="perche err" role="alert">${esc(st.testo)}</div>` : "";
    if (st && st.ricarica) return `<div class="cta"><button data-a="cricarica">Ricarica</button>${perche}</div>`;
    if (!n && !salva) return st ? `<div class="cta">${perche}</div>` : "";
    return `<div class="cta"><button data-a="csalva" ${salva ? "disabled" : ""}>${salva ? "Salvo sul PC…" : "Salva"}</button>${perche}</div>`;
  }
  // La Terapia: le terapie confermate nella pagina Terapia del gestionale, le più recenti in cima, una riga
  // ciascuna (il TERAPIA_PROG cresce; senza, l'ordine della pagina). Si legge e basta: si aggiunge con «＋ Farmaco».
  function vistaTerapia(p) {
    const l = S.terapie.get(p.ep), legge = S.occupato.has("terapie" + p.ep);
    const ar = S.terArea.get(p.ep);
    if (!l) return legge ? `<div class="carica"><div class="giro"></div></div>` : (smartDi(p) || {}).altra ? soloSmartHtml(p)
      : ar ? `<div class="vuoto">${ar.fatto ? "" : `<p class="tesito err" role="alert">${esc(ar.testo)}</p>`}${terAreaHtml(p.ep, "tocca per leggere la terapia")}
        <button class="agg" data-a="trileggi"${ar.stato ? " disabled" : ""}>Tocca per leggere la terapia</button></div>`
      : `<div class="vuoto"><button class="agg" data-a="trileggi">Tocca per leggere la terapia</button></div>`;
    const letto = `<small class="letti${Date.now() - l.letto > 60 * 60e3 ? " amb" : ""}">Letto sul PC ${alle(l.letto)}</small>`;
    const righe = l.righe.map((r, i) => ({ r, i })).sort((a, b) => (Number(b.r.prog) || 0) - (Number(a.r.prog) || 0) || b.i - a.i).map(({ r }) =>
      `<div class="ter"><span class="tt"><b>${esc(r.descr)}</b>${doseTer(r) ? ` <span>${esc(doseTer(r))}</span>` : ""}</span>${r.ora ? `<span class="to">${esc(r.ora)}</span>` : ""}</div>`).join("");
    return `<div class="carta"><div class="sezt"><div class="tv">${letto}</div>
      <button class="agg" data-a="trileggi" ${legge ? "disabled" : ""}>${legge ? "Leggo sul PC…" : "↻ Rileggi"}</button></div>
      ${righe || `<div class="vuoto stretto">Nessuna terapia confermata.</div>`}</div>${p.prec ? `<p class="piede">Episodio precedente: per prescrivere apri quello di oggi.</p>` : ""}`;
  }
  function ctaTerapia(p) {
    return S.terapie.get(p.ep) && !p.prec && !S.tf ? `<div class="cta"><button data-a="tnuovo">＋ Farmaco</button></div>` : "";
  }
  // «＋ Farmaco» (3.99.4, deciso dal medico): un foglio con tutte le scatole della riga nuova della pagina Terapia, una
  // per campo e nell'ordine della pagina (`campi`, letti dal PC: terScatolaHtml); la prima è la Descrizione — quello che
  // scrive va nella riga così, mai cercato nella tendina dei farmaci. Sotto la descrizione i preferiti col suo testo.
  function foglioTerapia(p) {
    const f = S.tf, l = S.terapie.get(p.ep);
    if (!f || f.ep !== p.ep || !l) return "";
    return `<div class="foglio" role="dialog" aria-modal="true" aria-label="Aggiungi un farmaco"><button type="button" class="velo" data-a="tchiudi" aria-label="Chiudi"></button>
      <div class="pannello" data-k="modulo">${moduloHtml(p, f, l)}</div></div>`;
  }
  function moduloHtml(p, f, l) {
    const chiuso = !!f.stato || !!(f.esito && f.esito.tono !== "err");
    const capo = `<div class="capo"><b>Farmaco</b><button type="button" class="chiudi" data-a="tchiudi">Chiudi</button></div>`;
    // (un PC di prima non manda le scatole: niente si scrive da qui finché non si aggiorna)
    if (!Array.isArray(l.campi) || !terVisibili(l.campi).length) return `${capo}<div class="vuoto stretto">Il PC non ha mandato i campi della pagina Terapia: ${
      Array.isArray(l.campi) ? "↻ Rileggi la Terapia e riprova." : "aggiorna PS Assist sul PC."}</div>`;
    const o = { id: "t", cl: "tc", dis: chiuso }, vis = terVisibili(l.campi);
    const descr = vis.filter((c) => c.k === TER_DESCR), altri = vis.filter((c) => c.k !== TER_DESCR);
    return `${capo}<div class="carta tdescr">${descr.map((c) => terScatolaHtml(c, f.val[c.k], o)).join("")}</div>
      <div id="tpref">${chiuso ? "" : prefHtml(f, l)}</div>
      <div class="carta tdose">${altri.map((c) => terScatolaHtml(c, f.val[c.k], o)).join("")}</div>
      <div class="lbl">Riepilogo</div>${riepilogoHtml(p, f)}`;
  }
  // i preferiti col testo della descrizione (un tocco: le scatole piene, com'era confermato)
  function prefHtml(f, l) {
    const q = String(f.val[TER_DESCR] || "").replace(/\s+/g, " ").trim().toLowerCase();
    const pref = (l.pref || []).map((v, i) => ({ v, i })).filter(({ v }) => !q || v.descr.toLowerCase().includes(q)).slice(0, q ? 8 : 5);
    return pref.length ? `<div class="lbl">Preferiti</div><div class="carta">${pref.map(({ v, i }) => `<button type="button" class="voce" data-a="tpref" data-i="${i}"><b>${esc(v.descr)}</b><span>${esc(doseTer(v) || "senza dose")}</span></button>`).join("")}</div>` : "";
  }
  const prefPresto = perFotogramma(() => { const f = S.tf, l = f && S.terapie.get(f.ep), el = document.getElementById("tpref"); if (f && l && el && !f.stato) el.innerHTML = prefHtml(f, l); });
  // il riepilogo e il bottone (rifatti da soli mentre si scrive: un ridisegno chiuderebbe la tastiera). Ogni scatola col
  // valore che va nella riga; «Conferma» spento finché manca qualcosa (la via, una dose che non è un numero…), e lo dice.
  function riepilogoHtml(p, f) {
    const e = f.esito, l = S.terapie.get(f.ep), campi = (l && l.campi) || [];
    const ar = S.terArea.get(f.ep), manca = terMancano(campi, f.val);
    const stato = (e ? `<div class="tesito ${e.tono}" role="${e.tono === "ok" ? "status" : "alert"}">${e.tono === "ok" ? "✓ " : ""}${esc(e.testo)}</div>` : "")
      + ((e && e.area) || (ar && ar.fatto && !e) ? terAreaHtml(f.ep, `premi di nuovo «Conferma»`) : "");
    const bottoni = f.stato ? `<button type="button" class="grande" disabled>Confermo sul PC…</button>`
      : e && e.tono === "ok" ? `<button type="button" class="grande" data-a="tchiudi">Fatto</button>`
      : e && e.tono === "warn" ? `<button type="button" class="grande quiet" data-a="trileggi">↻ Rileggi la Terapia</button>`
      : `${manca.length ? `<p class="tnota tmanca">Prima: ${esc(manca.join(" · "))}</p>` : ""}<button type="button" class="grande" data-a="tconferma"${manca.length ? " disabled" : ""}>Conferma per ${p.omonimo ? "⚠ " : ""}${esc(p.breve || p.nome)}</button>`;
    const div = farmacoDivario(campi, f.val);
    return `<div class="triep"><div class="carta"><div class="tchi">${p.omonimo ? '<span class="om">⚠ </span>' : ""}${esc(chi(p))}</div>
      <dl class="tcampi">${terRiepilogo(campi, f.val).map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join("")}</dl>
      <p class="tnota">La descrizione va nella riga così, senza la tendina dei farmaci.</p>${div ? `<p class="tnota">${esc(div)}</p>` : ""}${allergieHtml(p, "tall")}</div>
      ${stato}${bottoni}${e && e.tono !== "err" ? "" : `<p class="piede">Il PC preme «Conferma» nella pagina Terapia del gestionale.</p>`}</div>`;
  }
  function ritoccaRiep() {
    const p = paziente(S.vista.ep), el = document.querySelector(".triep");
    if (!p || !el || !S.tf || !S.tf.val) return;
    const t = document.createElement("div");
    t.innerHTML = riepilogoHtml(p, S.tf);
    el.replaceWith(t.firstElementChild);
  }


  // Un ridisegno sotto il dito ruberebbe il tocco (il bottone sparisce fra
  // pressione e rilascio): mentre si preme, aspetta — e, sulla mappa, finché il dito porta un nome.
  let premuto = 0, rinviato = false, disegno = false, trascino = false;
  let disegnata = "";   // l'ultima schermata senza sessione messa in pagina (render)
  // le azioni che senza il PC non vanno
  // (l'ordine no: senza collegamento va in coda)
  // (3.98.5: le scritture nel gestionale e le stampe — «Salva», «Conferma», «Accetta», le stampe — no: senza il PC vanno nella coda)
  const SERVE_PC = new Set(["pin", "pinsalva", "valori", "pdf", "aggiornaLista", "cricarica", "crileggi", "registrazioni", "zipLista", "zipScarica", "zipVia",
    "trileggi", "tarea", "triageLeggi", "areaApri", "vedi", "immriprova", "immdavanti", "immrifai", "immricopia", "esitiRiprova", "cartellaRiprova"]);
  // `fuori`: un ridisegno a tempo (i conti alla rovescia della coda, i promemoria) — col medico in un campo si fa solo
  // se il campo resta (rifaiTenendo lo tiene); se no aspetta (3.99.0)
  function render(opz = {}) {
    if (premuto || trascino || dimAnima) { rinviato = true; return; }
    azApplica();   // (3.97.1: la coda sopra i dati del PC — il posto sulla mappa, «Da fare»)
    if (S.vista.nome !== "dispositivi") S.dimAperta = "";   // (3.96.8: una riga aperta in Dispositivi non resta aperta altrove)
    // «Vedi»: un foglio che non si vede più (altro paziente, altra scheda, l'elenco) è chiuso — l'immagine va
    if (S.imm && !(S.vista.nome === "paziente" && S.vista.ep === S.imm.ep && S.scheda === "esiti")) immChiudi(false);
    // il cursore resta dov'era: un ridisegno non deve rubare il campo a chi scrive
    const att = document.activeElement && document.activeElement.id ? document.activeElement : null;
    const fuoco = att ? { id: att.id, a: att.selectionStart, b: att.selectionEnd } : null;
    const mp = $app.querySelector(".mappa"), scorri = mp ? { x: mp.scrollLeft, y: mp.scrollTop } : null;
    const fg = $app.querySelector(".foglio .pannello"), fgy = fg ? { k: fg.dataset.k, y: fg.scrollTop } : null;   // (un foglio aperto resta dov'era)
    const corpo = vedeDati() ? (S.vista.nome === "paziente" ? vistaPaziente() : S.vista.nome === "registrazioni" ? vistaRegistrazioni() : S.vista.nome === "dispositivi" ? vistaDispositivi() : S.vista.nome === "etichetta" && S.eti ? vistaEtichetta() : S.vista.nome === "rivedere" ? vistaRivedere() : S.vista.nome === "dafare" ? vistaDafare() : vistaLista()) : S.vista.nome === "dispositivi" ? vistaDispositivi() : schermata();
    const tutto = testata() + corpo + barraNuova() + foglioStazione() + foglioDisinstalla() + foglioCoda() + (S.avviso ? `<div class="avviso ${esc(S.avviso.tono)}${S.avviso.alto ? " alto" : ""}" role="alert"><span>${esc(S.avviso.testo)}</span>${S.avviso.azione ? `<button type="button" data-a="avvisoAz">${esc(S.avviso.azione.testo)}</button>` : ""}</div>` : "");
    // Le schermate senza sessione («Mi collego al PC…», «PC non raggiungibile»…) uguali a prima non si ridisegnano:
    // il PC che non c'è fa rifare la presa ogni 4–60 secondi (presenza, GIRO_MS), e ogni volta la schermata tornava
    // identica — con bottoni nuovi al posto di quelli sotto il dito. (Lì niente si ritocca fuori da qui.)
    const senza = !vedeDati() && S.vista.nome !== "dispositivi";
    if (senza && tutto === disegnata) return;
    if (opz.fuori && eTesto(att) && !tutto.includes(`id="${att.id}"`)) return;
    disegnata = senza ? tutto : "";
    disegno = true;   // (un campo tolto dal ridisegno non è un campo lasciato)
    // (3.98.6) il campo dove scrive resta lo stesso nodo: si rifà tutto il resto (rifaiTenendo). Così la tastiera
    // non scende, e il Maiusc e il Bloc Maiusc restano come li aveva messi — su iOS un campo nuovo li azzera.
    let tenuto = false;
    try { tenuto = eTesto(att) && rifaiTenendo($app, tutto, att); if (!tenuto) $app.innerHTML = tutto; }
    finally { disegno = false; }
    immMetti($app);   // («Vedi»: l'immagine già aperta torna nella sua cornice)
    for (const t of $app.querySelectorAll(".cc textarea")) alza(t);
    misureMappa();
    const mp2 = scorri && $app.querySelector(".mappa");
    if (mp2) { mp2.scrollLeft = scorri.x; mp2.scrollTop = scorri.y; }
    const fg2 = fgy && $app.querySelector(".foglio .pannello");
    if (fg2 && fg2.dataset.k === fgy.k) fg2.scrollTop = fgy.y;
    // Senza rete, o senza PC: in grigio quello che va chiesto al PC, e i
    // pazienti che il telefono non ha in memoria; il resto si guarda come prima.
    // Tornato il collegamento, tornano da soli.
    // (con la copia e la sessione chiusa: in grigio ma toccabili — il tocco prova a collegarsi: chiedi, dopoCollegato)
    if (vedeDati() && !pronto()) {
      const copia = S.fase !== "pronta";
      for (const el of $app.querySelectorAll("button[data-a]")) {
        const a = el.dataset.a;
        // («PDF» e «Vedi» di quello che il telefono ha nella copia: si aprono da lì, senza PC — 3.95)
        const pcC = S.coppia && S.coppia.id, inCopia = !!pcC && ((a === "pdf" && fileHa(pcC, S.vista.ep, "p", el.dataset.id)) || (a === "vedi" && fileHa(pcC, S.vista.ep, "i", el.dataset.cid)));
        const serve = !inCopia && (SERVE_PC.has(a) && !(a === "aggiornaLista" && el.closest(".piena")) || (a === "paz" && !S.esiti.has(el.dataset.ep) && !S.copie.has(el.dataset.ep)));
        if (serve) { if (!copia) el.setAttribute("aria-disabled", "true"); el.classList.add("nopc"); }
      }
    }
    salvaCopiaPresto();   // (dati freschi del PC: su disco, un poco dopo)
    if (fuoco && !tenuto) {
      const el = document.getElementById(fuoco.id);
      if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(fuoco.a, fuoco.b); } catch { /* non un campo di testo */ } }
    }
  }
  // (3.98.6) i ritocchi mentre si scrive: al più uno per fotogramma, fuori dal tasto
  const renderPresto = perFotogramma(() => render());
  const ctaPresto = perFotogramma(() => ritoccaCta());
  const riepPresto = perFotogramma(() => ritoccaRiep());
  const perPresto = perFotogramma(() => { const pb = document.getElementById("perbox"); if (pb) pb.innerHTML = perBoxHtml(S.vista.ep); });
  const daAlzare = new Set();
  const alzaFotogramma = perFotogramma(() => { for (const t of daAlzare) if (t.isConnected) alza(t); daAlzare.clear(); ritoccaCta(); });
  const alzaPresto = (t) => { daAlzare.add(t); alzaFotogramma(); };
  // Il pizzico dentro la mappa (non su tutta la pagina): due dita cambiano `zoom`
  // (da 1 a 3) e la mappa resta ferma sotto le dita.
  {
    let d0 = 0, z0 = 1;
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    $app.addEventListener("touchstart", (e) => { if (e.touches.length === 2 && e.target.closest(".mappa")) { d0 = dist(e.touches); z0 = S.zoom; } }, { passive: true });
    $app.addEventListener("touchmove", (e) => {
      const mp = e.target.closest && e.target.closest(".mappa");
      if (!mp || e.touches.length !== 2 || !d0) return;
      e.preventDefault();
      const piano = mp.firstElementChild, prima = S.zoom;
      S.zoom = Math.min(3, Math.max(1, z0 * dist(e.touches) / d0));
      piano.style.setProperty("--zoom", S.zoom);
      const r = mp.getBoundingClientRect(), cx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, cy = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top;
      mp.scrollLeft = (mp.scrollLeft + cx) * S.zoom / prima - cx; mp.scrollTop = (mp.scrollTop + cy) * S.zoom / prima - cy;
    }, { passive: false });
    $app.addEventListener("touchend", (e) => { if (e.touches.length < 2) d0 = 0; }, { passive: true });
    // Un tocco su un posto vuoto della mappa (non su un paziente) la ingrandisce lì; un altro la riporta intera.
    $app.addEventListener("click", (e) => {
      const mp = e.target.closest && e.target.closest(".mappa");
      if (!mp || e.target.closest("[data-a]")) return;
      const piano = mp.firstElementChild, prima = S.zoom;
      S.zoom = prima > 1.05 ? 1 : 2.2;
      piano.style.setProperty("--zoom", S.zoom);
      const r = mp.getBoundingClientRect(), cx = e.clientX - r.left, cy = e.clientY - r.top;
      mp.scrollLeft = (mp.scrollLeft + cx) * S.zoom / prima - cx; mp.scrollTop = (mp.scrollTop + cy) * S.zoom / prima - cy;
    });
  }
  // «Vedi»: l'immagine si ingrandisce con due dita (da 1 a 6, ferma sotto le dita) e si sposta con un dito;
  // il punto e l'ingrandimento stanno in S.imm.z (in memoria, col foglio), così un ridisegno non li perde.
  {
    let g = null;
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const mezzo = (t) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
    const parti = (e) => {
      const z = S.imm && S.imm.z;
      if (!z) { g = null; return; }
      if (e.touches.length >= 2) { const m = mezzo(e.touches); g = { d0: dist(e.touches) || 1, s0: z.s, mx: m.x, my: m.y, x0: z.x, y0: z.y }; }
      else if (e.touches.length === 1) g = { px: e.touches[0].clientX, py: e.touches[0].clientY, x0: z.x, y0: z.y };
      else g = null;
    };
    $app.addEventListener("touchstart", (e) => { if (e.target.closest && e.target.closest(".immvista")) parti(e); }, { passive: true });
    $app.addEventListener("touchmove", (e) => {
      const v = g && $app.querySelector(".immvista"), img = v && v.querySelector("img"), z = S.imm && S.imm.z;
      if (!v || !img || !z) return;
      e.preventDefault();
      const r = v.getBoundingClientRect();
      if (g.d0 && e.touches.length >= 2) {
        const m = mezzo(e.touches), s = Math.min(6, Math.max(1, g.s0 * dist(e.touches) / g.d0));
        // il punto dell'immagine che stava sotto le dita resta sotto le dita
        const ux = (g.mx - r.left - g.x0) / g.s0, uy = (g.my - r.top - g.y0) / g.s0;
        z.s = s; z.x = m.x - r.left - s * ux; z.y = m.y - r.top - s * uy;
      } else if (!g.d0 && e.touches.length === 1) {
        z.x = g.x0 + e.touches[0].clientX - g.px; z.y = g.y0 + e.touches[0].clientY - g.py;
      } else return;
      // dentro i bordi: l'immagine copre sempre la sua cornice
      z.x = Math.min(0, Math.max(r.width * (1 - z.s), z.x)); z.y = Math.min(0, Math.max(r.height * (1 - z.s), z.y));
      if (z.s <= 1.01) { z.s = 1; z.x = 0; z.y = 0; }
      img.style.transform = `translate(${z.x}px, ${z.y}px) scale(${z.s})`;
    }, { passive: false });
    $app.addEventListener("touchend", (e) => { if (g) parti(e); }, { passive: true });
    $app.addEventListener("touchcancel", () => { g = null; }, { passive: true });
  }
  // Mappa modificabile: un nome tenuto premuto (mezzo secondo) si porta su un letto o un'area; lasciato fuori dalla
  // mappa torna fra «Senza posto». Lo fa il PC, con lo stesso gesto della sua mappa. (3.97.1) Si vede subito e va
  // nella coda (azPosto): il prossimo si trascina subito, con la rete o senza; il segno sul nome finché il PC non l'ha.
  {
    let g = null;   // { ep, nome, x, y, timer, attivo, fant, su }
    const puo = () => S.modo === "mappa" && S.mappa && S.mappa.modifica;
    const fine = () => { if (!g) return; clearTimeout(g.timer); if (g.fant) g.fant.remove(); if (g.su) g.su.classList.remove("bers"); g = null;
      trascino = false; if (rinviato && !premuto) { rinviato = false; render(); } };
    const sotto = (x, y) => { const el = document.elementFromPoint(x, y); return { b: el && el.closest("[data-lid]"), mappa: !!(el && el.closest(".mappa")) }; };
    // dov'è adesso: «letto:id@mappa», «area:id@mappa», o «tray» (senza posto) — è quello che «Annulla» rimette
    const postoDi = (ep) => {
      for (const m of (S.mappa && S.mappa.mappe) || []) for (const x of [...(m.posti || []), ...(m.ospiti || [])]) if (x.ep === ep) return `${x.tipo}:${x.id}@${m.k}`;
      return "tray";
    };
    const nomeDi = (ep) => { const p = paziente(ep) || ((S.triage && S.triage.righe) || []).find((r) => r && r.k === ep); return p ? cognome(p) : "Il paziente"; };
    const nomeDove = (dove) => {
      const [, tipo, id, k] = /^(letto|area):(.+?)(?:@(\w+))?$/.exec(dove) || [];
      const m = ((S.mappa && S.mappa.mappe) || []).find((x) => x.k === k), o = m && (tipo === "letto" ? m.letti || [] : m.aree || []).find((x) => String(x.id) === id);
      return o && o.nome ? o.nome : "";
    };
    function metti(ep, dove, annulla = false) {
      azApplica();
      const prima = postoDi(ep);
      if (prima === dove || !azPosto(ep, dove)) return;
      // 5 secondi per tornare com'era: «ROSSI in OBI 2 · Annulla» (in coda anche lui: tornato dov'era prima di partire, niente al PC)
      if (!annulla) avviso(`${nomeDi(ep)} ${dove === "tray" ? "tolto dalla mappa" : `in ${nomeDove(dove)}`}`.trim(), "", false, { testo: "Annulla", fai: () => metti(ep, prima, true) });
    }
    $app.addEventListener("touchstart", (e) => {
      if (!puo() || e.touches.length !== 1) return;
      const el = e.target.closest && e.target.closest(".letto.occ, .pa, .paz[data-ep]");
      if (!el || !el.dataset.ep) return;
      const t = e.touches[0];
      fine();
      trascino = true;   // (un ridisegno a metà gesto toglierebbe il nome di sotto al dito)
      g = { ep: el.dataset.ep, nome: (el.querySelector(".ln, .nome") || el).textContent.replace(/\s+/g, " ").trim(), x: t.clientX, y: t.clientY, attivo: false, fant: null, su: null };
      g.timer = setTimeout(() => {
        if (!g) return;
        g.attivo = true;
        g.fant = document.createElement("div");
        g.fant.className = "fantasma"; g.fant.textContent = g.nome;
        g.fant.style.left = g.x + "px"; g.fant.style.top = g.y + "px";
        document.body.appendChild(g.fant);
        try { navigator.vibrate && navigator.vibrate(15); } catch { /* niente */ }
      }, 450);
    }, { passive: true });
    $app.addEventListener("touchmove", (e) => {
      if (!g) return;
      const t = e.touches[0];
      if (!g.attivo) { if (Math.hypot(t.clientX - g.x, t.clientY - g.y) > 10) fine(); return; }
      e.preventDefault();   // dal «tenuto premuto» in poi il dito porta il nome, la pagina non scorre
      g.fant.style.left = t.clientX + "px"; g.fant.style.top = t.clientY + "px";
      const b = sotto(t.clientX, t.clientY).b;
      if (b !== g.su) { if (g.su) g.su.classList.remove("bers"); g.su = b; if (b) b.classList.add("bers"); }
    }, { passive: false });
    const lascia1 = (e) => {
      if (!g) return;
      const a = g, t = e.changedTouches && e.changedTouches[0];
      fine();
      if (!a.attivo) return;
      e.preventDefault();   // niente tocco finto: il paziente non si apre
      if (e.type === "touchcancel" || !t) return;
      const r = sotto(t.clientX, t.clientY);
      if (r.b) metti(a.ep, r.b.dataset.lid); else if (!r.mappa) metti(a.ep, "tray");
    };
    $app.addEventListener("touchend", lascia1);
    $app.addEventListener("touchcancel", lascia1);
  }
  const lascia = () => { clearTimeout(premuto); premuto = 0; if (rinviato) { rinviato = false; render(); } };
  $app.addEventListener("pointerdown", () => { clearTimeout(premuto); premuto = setTimeout(lascia, 700); }, true);
  document.addEventListener("pointercancel", lascia, true);
  // (3.96.8) «Dimentica»: la riga di Dispositivi che si trascina (le funzioni stanno con Dispositivi: dimGiu, dimMuovi, dimSu…)
  $app.addEventListener("pointerdown", dimGiu);
  $app.addEventListener("pointermove", dimMuovi, { passive: true });
  $app.addEventListener("pointerup", dimSu);
  $app.addEventListener("pointercancel", dimSu);
  $app.addEventListener("click", (e) => { if (dimClic(e)) { e.stopPropagation(); e.preventDefault(); } }, true);
  $app.addEventListener("focusin", dimFuoco);
  window.addEventListener("scroll", dimScorre, { passive: true });
  // senza ridisegnare: il bottone d'ordine mentre si scrive il quesito
  function ritoccaCta() {
    const p = paziente(S.vista.ep);
    const vecchio = document.querySelector(".cta");
    if (!p || (!vecchio && S.scheda !== "cartella")) return;
    const t = document.createElement("div");
    t.innerHTML = ctaHtml(p);
    const nuovo = t.firstElementChild;
    if (vecchio && nuovo) vecchio.replaceWith(nuovo);
    else if (vecchio) vecchio.remove();     // (la cartella: niente più da salvare)
    else if (nuovo) $app.appendChild(nuovo);
  }
  // i campi della cartella crescono col testo
  // (una riga in più solo col cursore dentro, dove si scrive)
  const alza = (t) => { t.style.height = "auto"; t.style.height = t.scrollHeight + (!t.readOnly && document.activeElement === t ? Math.round(parseFloat(getComputedStyle(t).lineHeight) || 23) : 0) + "px"; };
  $app.addEventListener("focusin", (e) => { if (e.target.matches && e.target.matches(".cc textarea")) alza(e.target); });
  $app.addEventListener("focusout", (e) => { if (e.target.matches && e.target.matches(".cc textarea")) alza(e.target); });
  const fuocoSu = (id) => { const el = document.getElementById(id); if (el) el.focus(); };

  // --------------------------------------------------------------- i gesti
  $app.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    lascia();   // il tocco è arrivato: i ridisegni rimasti in attesa, poi il gesto
    if (!b) return;
    if (b.disabled) return;
    // il bottone d'ordine è spento perché manca il quesito: il cursore va lì
    // (aria-disabled e non disabled: un bottone disabled non riceve il tocco)
    if (b.getAttribute("aria-disabled") === "true") { if (b.id === "ordina" && selDi(S.vista.ep).esami.size && !selDi(S.vista.ep).q.trim()) fuocoSu("quesito"); return; }
    const a = b.dataset.a, ep = S.vista.ep;
    if (a !== "menu" && S.menu) S.menu = false;
    if (a === "menu") { S.menu = !S.menu; S.viaArma = null; render(); }
    else if (a === "riapri") riapri();
    else if (a === "statopc") { const x = statoIcona(); if (x.perche) avviso(x.perche, "warn"); if (S.fase === "pronta") { if (pronto()) aggiornaLista(false); else rifai(); } else riapri(); }
    // «Cancella i dati salvati» (due tocchi): la copia su disco di ogni PC, e la sua chiave; a schermo, se è la copia, via
    // anche lì. Non si risalva fino alla prossima sessione (nonSalvare)
    else if (a === "copiavia") { if (armaVia("copia")) { S.nonSalvare = true; clearTimeout(tDisco); discoTogliTutte(); if (S.daCopia && S.fase !== "pronta") svuota(); avviso("Dati salvati cancellati da questo telefono"); render(); } }
    // «Usa questo» (Dispositivi): il PC diventa attivo, e si torna al suo elenco — con un invio in corso, no (attivaPc lo dice)
    else if (a === "pc") { if (S.vista.nome === "dispositivi" && !scritturaInVolo()) S.vista = { nome: "lista", ep: "" }; attivaPc(b.dataset.id); }
    // «Dimentica» (3.96.8): la riga trascinata a sinistra, e il tocco sul bottone rosso — il gesto e il tocco sono la conferma
    else if (a === "dimvia") dimenticaRiga(b);
    // «Disinstalla» (3.96.9): il secondo bottone della riga apre il foglio; lì la conferma esplicita col nome
    else if (a === "disapri") disApri(b);
    else if (a === "disok") disinstallaRiga();
    else if (a === "dischiudi") disChiudi();
    else if (a === "troppidisp") troppiVia(true);
    else if (a === "troppivia") troppiVia(false);
    else if (a === "nascmostra") { S.nascAperti = !S.nascAperti; render(); }
    else if (a === "nascrimetti") nascRimetti(b.dataset.id || "");
    else if (a === "regpc") { S.regAiuto = S.regAiuto === b.dataset.id ? "" : b.dataset.id; render(); }   // un PC non associato: come si collega
    else if (a === "cambia") cambia();
    else if (a === "scansiona") apriScan();
    else if (a === "stacollega") collegaStazione();
    else if (a === "stachiudi") { S.stazione = null; render(); }
    else if (a === "starin") { S.rinomina = { sta: b.dataset.sta || "", testo: b.dataset.nome || "", errore: "" }; render(); setTimeout(() => document.getElementById("starin")?.focus(), 0); }
    else if (a === "starinvia") { S.rinomina = null; render(); }
    else if (a === "starinok") rinominaStazione();
    else if (a === "strin") { S.stRin = { k: b.dataset.k || "", sta: b.dataset.sta || "", tipo: b.dataset.tipo === "a4" ? "a4" : "etichette", stampante: b.dataset.st || "", testo: b.dataset.nome || "", errore: "" }; render(); setTimeout(() => document.getElementById("strin")?.focus(), 0); }
    else if (a === "strinvia") { S.stRin = null; render(); }
    else if (a === "strinok") rinominaStampante();
    // (un'altra stampante è un altro ordine: il numero si rifà, e la conferma si riarma)
    else if (a === "dove") { for (const x of S.sel.values()) x.oid = ""; S.arma = null; S.dovePop = false; scegliDoveTel(b.dataset.d); }
    else if (a === "dovepop") { S.dovePop = true; render(); }
    else if (a === "dovechiudi") { S.dovePop = false; render(); }
    else if (a === "stampaPdf") { render(); $pdf.click(); }
    else if (a === "stampaRef") stampaReferto(ep, b.dataset.id);
    else if (a === "stampaVia") { S.stampa = null; render(); }
    else if (a === "registrazioni") apriRegistrazioni();
    else if (a === "dispositivi") apriDispositivi();
    else if (a === "rivedere") apriRivedere();
    else if (a === "dafare") apriDafare();
    else if (a === "dfindietro") chiudiDafare();
    else if (a === "pin") { S.pinFoglio = ep; S.pinBozza = null; render(); }
    else if (a === "pinchiudi") { S.pinFoglio = ""; S.pinBozza = null; render(); }
    else if (a === "pinsalva") pinSalva(ep);
    else if (a === "pintogli") { S.pinBozza = null; pinTogli(b.dataset.k); }
    else if (a === "pinapri") pinApri(b.dataset.k);
    else if (a === "dispvia") { S.vista = { nome: "lista", ep: "" }; render(); }   // (dalle schermate senza sessione: si torna lì)
    else if (a === "etichetta") apriEtichetta();
    else if (a === "etidove") { S.eti.dest = b.dataset.d; S.eti.rq = ""; render(); }
    else if (a === "etistampa") etiStampa();
    else if (a === "etiannulla") { S.eti = null; S.vista = { nome: "lista", ep: "" }; render(); }
    else if (a === "zipLista") caricaZip();
    else if (a === "zipScarica") scaricaZip(b.dataset.id);
    else if (a === "zipManda") condividiZip(b.dataset.id);
    else if (a === "zipVia") cancellaZip(b.dataset.id);
    else if (a === "zipTutte") cancellaTutte();
    // (dal «Da fare»: il paziente, e il suo «‹» torna al Da fare)
    else if (a === "paz") { const df = S.vista.nome === "dafare"; apriPaziente(b.dataset.ep); if (df && S.vista.nome === "paziente") { S.vista.df = true; render(); } }
    else if (a === "dfapri") { S.dfFoglio = true; render(); }
    // (3.97.1) la coda delle modifiche dal telefono: la lista, «Annulla» su una che non è partita, «OK» su una non applicata
    else if (a === "coda") { S.codaFoglio = true; render(); }
    else if (a === "codachiudi") { S.codaFoglio = false; render(); }
    else if (a === "azannulla") azAnnulla(b.dataset.id);
    else if (a === "azok") azChiudi(b.dataset.id);
    else if (a === "gora") gOra(b.dataset.id);
    else if (a === "gchiedi") gChiedi(b.dataset.id);
    else if (a === "gvia") gElimina(b.dataset.id);
    else if (a === "dfchiudi") { S.dfFoglio = false; render(); }
    else if (a === "perscegli" || a === "perno") { perDest(S.vista.ep); if (a === "perno") S.perTel.no = true; else S.perTel.scelto = b.dataset.ep || null; render(); fuocoSu("promin"); }
    else if (a === "precapri") { S.precAperti = !S.precAperti; render(); }
    else if (a === "nuovav") { if (puoRicaricare()) location.reload(); else render(); }
    else if (a === "avvisoAz") { const az = S.avviso && S.avviso.azione; zitto(); render(); if (az) az.fai(); }
    else if (a === "accetta") accetta(b.dataset.id);
    else if (a === "areaApri") areaApri(b.dataset.ep);
    else if (a === "modo") {
      const prima = modoVivo();
      S.modo = b.dataset.m === "mappa" ? "mappa" : b.dataset.m === "triage" && S.triage ? "triage" : "lista";
      try { localStorage.setItem(MODO, S.modo); } catch { /* solo in memoria */ }
      render();
      // entrati nella scheda Triage (da un'altra): l'elenco più vecchio di 5 minuti (o nessuno) il PC lo rilegge, una volta
      if (modoVivo() === "triage" && prima !== "triage") triageEntra();
      else if (modoVivo() !== "triage") { clearTimeout(S.tri.tRiprova); S.tri.tRiprova = 0; if (S.tri.stato === "riprovo") S.tri.stato = ""; }
    }
    else if (a === "mappasel") { S.mappaSel = b.dataset.k; render(); }
    else if (a === "indietro") { S.vista = S.vista.df ? { nome: "dafare", ep: "" } : { nome: "lista", ep: "" }; S.arma = null; S.eti = null; S.riprendi = null; render(); if (S.canale) aggiornaLista(); }
    else if (a === "aggiornaLista") aggiornaLista(false, true);
    else if (a === "triageLeggi") triageLeggi("tocco");
    else if (a === "dimentica") { if (armaVia("*")) scollegaAttivo(); }   // «Scollega il PC» (due tocchi)
    else if (a === "sostituisci") sostituisci(true);
    else if (a === "tieni") sostituisci(false);
    else if (a === "riavvia") location.reload();
    else if (a === "vit") { S.vitAperti = S.vitAperti === ep ? "" : ep; render(); }
    else if (a === "scheda") {
      S.scheda = b.dataset.s; S.arma = null; render();
      if (S.scheda === "esiti") leggiDaSolo(ep);
      if (S.scheda === "cartella") caricaCartella(ep, !!S.cartelle.get(ep));
      if (S.scheda === "terapia") caricaTerapie(ep, !!S.terapie.get(ep));
      if (S.scheda === "richieste") caricaRistampe(ep);
      if (S.scheda === "richieste") caricaCatalogo();
    }
    else if (a === "forseVia") { S.forse.delete(b.dataset.k); render(); }
    else if (a === "ristampa") {
      if (S.forse.has("ris" + ep + "." + b.dataset.id) && !secondoTocco("ris" + ep + "." + b.dataset.id)) return;   // (non si sa se l'altra è partita: due tocchi)
      const l = S.ristampe.get(ep), r = Array.isArray(l) ? l.find((x) => x.id === b.dataset.id) : null;
      if (r && r.et > 0 && r.fo > 0) { S.ristApri = S.ristApri && S.ristApri.ep === ep && S.ristApri.id === r.id ? null : { ep, id: r.id }; render(); }
      else ristampa(ep, b.dataset.id);
    }
    // (subito dopo una ristampa l'elenco si accorcia, e un secondo tocco nello stesso punto cadrebbe qui: non conta)
    else if (a === "anagapri") { if (Date.now() - (S.ristampaTocco || 0) > 700) { S.anag = { ep, n: 1, errore: "" }; render(); } }
    else if (a === "anagn") { const v = Number(b.dataset.n); if (S.anag && Number.isInteger(v) && v >= 1 && v <= ANAG_MAX) { S.anag.n = v; S.anag.errore = ""; } render(); }
    else if (a === "anagchiudi") { S.anag = null; render(); }
    else if (a === "vedi") vediApri(ep, b.dataset.tok, b.dataset.cid);
    else if (a === "immchiudi") immChiudi();
    else if (a === "immriprova") { if (S.imm && S.imm.ep === ep) immCarica(S.imm); }
    else if (a === "immdavanti") { if (S.imm && S.imm.ep === ep) immCarica(S.imm, false, true); }
    else if (a === "immannulla") immAnnulla(true);
    else if (a === "immrifai") immAnnulla(false);
    else if (a === "esitiRiprova") caricaEsiti(ep);
    else if (a === "immricopia") { if (S.imm && S.imm.ep === ep) immCarica(S.imm, true); }
    else if (a === "anagstampa") anagStampa(ep);
    else if (a === "ristampaQ") { S.ristampaTocco = Date.now(); ristampa(ep, b.dataset.id, ["etichette", "foglio"].includes(b.dataset.q) ? b.dataset.q : "tutto"); }
    else if (a === "ordQui") { if (!S.forse.has("qui" + b.dataset.id) || secondoTocco("qui" + b.dataset.id)) ordQui(b.dataset.id); }
    else if (a === "trileggi") { if (S.tf && !S.tf.stato) S.tf = null; caricaTerapie(ep, false, true); }
    else if (a === "tnuovo") apriFarmaco(ep);
    // (chiuso il foglio: la scheda della Terapia che il PC teneva aperta per la ricerca non serve più)
    else if (a === "tchiudi") { S.tf = null; render(); chiedi("terapiaFine", {}, TEMPO, true).catch(() => {}); }
    else if (a === "tpref") scegliPreferito((S.terapie.get(ep)?.pref || [])[Number(b.dataset.i)]);
    else if (a === "tconferma") confermaFarmaco(ep);
    else if (a === "tarea") areaTerapia(b.dataset.ep || ep);
    else if (a === "csalva") salvaCartella(ep);
    else if (a === "eo") inserisciEo(b.dataset.k);
    else if (a === "eoaltri") { S.eoSheet = true; S.eoQ = ""; render(); }
    else if (a === "eochiudi") { S.eoSheet = false; render(); }
    else if (a === "eoannulla") annullaEo();
    else if (a === "cricarica") ricaricaCartella(ep);
    else if (a === "crileggi") caricaCartella(ep, false, true);
    else if (a === "cartellaRiprova") caricaCartella(ep);
    else if (a === "valori") aggiornaValori(ep);
    else if (a === "referto") { if (S.aperti.has(b.dataset.id)) S.aperti.delete(b.dataset.id); else { S.aperti.add(b.dataset.id); refertoVisto(ep, b.dataset.id); } render(); }
    else if (a === "pdf") apriPdf(ep, b.dataset.id, Number(b.dataset.n));
    else if (a === "quesito") { scegliQuesito(ep, b.dataset.q); S.arma = null; render(); }
    else if (a === "esame") { togglaEsame(ep, b.dataset.k); S.arma = null; render(); }
    else if (a === "profilo") {
      const g = (S.catalogo?.gruppi || []).find((x) => x.nome === b.dataset.g);
      const pr = g && g.profili[Number(b.dataset.i)];
      if (pr) { togglaProfilo(ep, pr); S.arma = null; render(); }
    }
    else if (a === "ordina") ordina(ep);
    else if (a === "riarma") riarma(b.dataset.oid);
    else if (a === "codaVia") { S.coda.delete(b.dataset.oid); render(); }
    else if (a === "dfck") dfComando(b.dataset.ep || ep, b.dataset.pid, "dfSpunta", { si: b.getAttribute("aria-checked") !== "true" });
    else if (a === "dftogli") dfComando(b.dataset.ep || ep, b.dataset.pid, "dfTogli");
    else if (a === "nascondi") { S.nascosti.add(b.dataset.id); render(); }
    else render();
  });
  $app.addEventListener("input", (e) => {
    const t = e.target, ep = S.vista.ep;
    if (t.id === "pinnota") { S.pinBozza = t.value; return; }   // (un ridisegno non perde quello che si scrive)
    if (t.id === "starin" && S.rinomina) { S.rinomina.testo = t.value; return; }
    if (t.id === "strin" && S.stRin) { S.stRin.testo = t.value; return; }
    if (t.id === "quesito") {
      const s = selDi(ep);
      s.q = t.value; s.mio = true; s.oid = "";   // scritto a mano: è il quesito del medico
      if (s.pacchetto && t.value.trim().toLowerCase() !== s.pacchetto.toLowerCase()) { s.pacchetto = ""; s.pkgDa = new Set(); }
      S.arma = null;
      ctaPresto();   // (3.98.6: il bottone al prossimo fotogramma)
    } else if (t.id.startsWith("cc-") && !t.readOnly) {
      // una bozza ricorda da che testo è partita: è quello che il PC deve avere ancora, per salvarla
      const nome = t.id.slice(3), c = S.cartelle.get(ep), x = c && c.campi.find((y) => y.nome === nome);
      if (!x || x.ro) return;
      let b = S.cbozze.get(ep);
      if (!b) S.cbozze.set(ep, b = new Map());
      b.set(nome, { base: b.has(nome) ? b.get(nome).base : x.v, testo: t.value });
      const st = S.cstato.get(ep);
      if (st && !st.ricarica) S.cstato.delete(ep);
      alzaPresto(t);   // (3.98.6: la misura del campo e il bottone Salva al prossimo fotogramma, non nel tasto)
    } else if (t.id === "eocerca") { S.eoQ = t.value; renderPresto(); }   // (3.98.6: un ridisegno per fotogramma, la casella tenuta)
    else if (t.id === "etitesto" && S.eti) { S.eti.testo = t.value; S.eti.rq = ""; S.eti.esito = null; renderPresto(); }
    else if (t.id === "eticopie" && S.eti) { const n = Math.trunc(Number(t.value)); if (n >= 1 && n <= 10) { S.eti.copie = n; S.eti.rq = ""; } }
    else if (S.tf && t.dataset && t.dataset.tk && t.id.startsWith("t_")) scriveScatola(t);   // (3.99.4: una scatola della riga della terapia)
    else if (t.id === "promin") { S.promTesto = t.value; perPresto(); }
  });
  $app.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    if (e.target.id === "promin") { e.preventDefault(); aggiungiProm(S.vista.ep); }
    else if (e.target.id === "quesito") { e.preventDefault(); e.target.blur(); }
    else if (e.target.id === `t_${TER_DESCR}`) { e.preventDefault(); e.target.blur(); }
  });
  // Tornati sull'app (iOS chiude le prese delle pagine in sottofondo): ci si
  // ricollega subito, si prova la presa, e l'elenco si rilegge da solo.
  function davanti() {
    if (document.visibilityState !== "visible" || !S.chiavi || S.fase === "altrove" || S.fase === "scollegato") return;
    // chiusa per i 3 minuti senza comandi (adesso, o mentre l'app era in
    // sottofondo): si riapre da sola, senza passare da «Sessione chiusa»
    if (scadenze() && !(S.fase === "chiusa" && S.perche === "inattivo")) return;
    if (S.fase === "chiusa" && S.perche === "inattivo") { riapri(); return; }
    collega();
    batti();
    if (S.canale && S.fase === "pronta") {
      if (S.ws && S.ws.readyState === 1 && S.pari) { rileggi(); aggiornaOrdini(); } else S.rinfresca = true;
    }
    render();
  }
  document.addEventListener("visibilitychange", davanti);
  window.addEventListener("pageshow", davanti);
  // La rete torna (fuori dall'ascensore, dal wifi al 5G): la presa di prima è
  // quasi sempre morta senza saperlo — se ne apre subito un'altra, e quello
  // che aspettava riparte. Senza rete: lo dice la testata, e si aspetta.
  window.addEventListener("online", () => {
    if (!S.chiavi || S.fase === "altrove" || S.fase === "scollegato" || ["senza", "finita", "rifiutato", "conferma"].includes(S.fase)) return;
    if (S.canale && S.fase === "pronta") S.rinfresca = true;
    rifai();
    render();
  });
  window.addEventListener("offline", () => { batti(); render(); });   // la presa di prima regge? il battito lo dice
  // L'associazione non scade. La regola dei 3 minuti vale anche qui: un'app lasciata in sottofondo non
  // tiene in memoria i pazienti finché il PC non glielo dice.
  function scadenze() {
    if (S.canale && Date.now() - S.ultimo >= INATTIVO) { chiedi("esci", {}, TEMPO, true).catch(() => {}); chiusa("inattivo"); return true; }
    return false;
  }
  setInterval(() => {
    if (!scadenze() && S.fase === "pronta") render({ fuori: true });   // i tempi dei promemoria (il campo dove si scrive resta: render)
  }, 30e3);
  // «Vedi» in attesa: i secondi, e lo stato (lavora / il PC non risponde / connessione persa), ogni secondo
  setInterval(() => { if (document.visibilityState === "visible" && S.imm) immBatti(); if (document.visibilityState === "visible") triBatti(); }, 1000);
  // Il telefono in mano conta: un tocco, con l'app davanti, è il medico che legge — un referto, i valori, la
  // mappa — come un comando, al più uno al minuto (`tocco`: il PC sposta il suo orologio dei 3 minuti come per
  // ogni comando, e non fa altro). Uno scorrere comincia sempre da un dito che tocca; lo «scroll» da solo no:
  // lo fa anche il ridisegno, rimettendo la mappa o il foglio dov'erano. Un telefono che nessuno tocca si
  // chiude ai 3 minuti, come prima.
  const TOCCO_OGNI = 60e3;
  function tocco() {
    if (document.visibilityState !== "visible" || S.fase !== "pronta" || !pronto() || Date.now() - S.ultimo < TOCCO_OGNI) return;
    chiedi("tocco").catch(() => {});
  }
  for (const t of ["pointerdown", "touchstart", "keydown", "input"]) document.addEventListener(t, tocco, { capture: true, passive: true });

  // Un QR nuovo inquadrato con l'app già aperta cambia solo il frammento: si
  // riparte da capo, e la partenza decide (anche se chiedere prima).
  window.addEventListener("hashchange", () => {
    if (P.leggiFrammento(location.hash)) { location.reload(); return; }
    const st = linkStazione(location.href);
    history.replaceState(null, "", location.pathname + location.search);
    if (st) offertaStazione(st);
  });
  if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {});
  // (3.99.4) Una versione nuova dell'app, scaricata per intero dal service worker (sw.js: una «generazione» del guscio, tutti
  // i file insieme): l'app aperta in memoria non lo sapeva, e girava col suo app.js di prima per giorni. Adesso una barra
  // discreta, «Nuova versione pronta — tocca per aggiornare»: MAI un ricaricamento da sé, e la barra non c'è mentre c'è
  // del testo non mandato in un campo o un invio in corso (tornerà da sola appena non c'è più). La prima installazione del
  // service worker (nessuno controllava la pagina) non è una versione nuova.
  if ("serviceWorker" in navigator) {
    const prima = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (prima) nuovaVersione(); });
    navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.t === "nuova") nuovaVersione(); });
  }

  (async function avvia() {
    const link = location.hash ? dalLink(location.hash) : null;
    const sta = location.hash ? linkStazione(location.href) : null;   // (il QR di una stazione: una carta, dopo)
    // il frammento non resta nella barra degli indirizzi né nella cronologia
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    if (sta) setTimeout(() => offertaStazione(sta), 0);
    const { v, attivo } = await leggiPcs();
    S.pcs = v; S.attivo = attivo;
    await azCarica().catch(() => {});   // (3.97.1: le modifiche dal telefono rimaste in coda, di ogni PC)
    if (link && link.qrScade <= Date.now()) { S.scaduta = link.qrScade; S.perche = "scaduta"; S.fase = "finita"; render(); return; }
    // (3.87) un QR che vale troppo a lungo non è di un PC di PS Assist: niente, e le associazioni restano
    if (link && link.falso) { S.perche = "falso"; S.fase = "finita"; S.testoFine = ""; render(); return; }
    if (link) {
      // lo STESSO QR già in lista: lo stesso PC, ci si ricollega (stesso dev)
      const stanza = (await P.chiaviCoppia(link.k)).stanza;
      const gia = S.pcs.find((p) => p.stanza === stanza);
      if (gia) { S.attivo = gia.id; salvaPcs(); await parti(gia); return; }
      // un PC nuovo: entry provvisoria, si collega e il saluto decide dove va
      // (sostituisce il PC di prima — chiedendolo prima). Non tocca
      // le altre associazioni: ognuna ha la sua chiave. (La chiave, non estraibile, nella cassa.)
      // (P2-7: in memoria — niente nella cassa né su disco, e l'attivo resta quello di prima — finché il saluto non
      // decide dove va: classificaCiao, o «Sostituisci» se prende il posto di un altro)
      const nuova = { k: senzaCassa ? link.k : await P.chiaveDa(link.k), dev: link.dev, kind: "", nome: "", id: nuovoId(), stanza, qrFino: link.qrScade + 60e3, provvisoria: true };
      S.attivoPrima = S.attivo;
      S.pcs = [nuova, ...S.pcs]; S.attivo = nuova.id; S.classifica = true;
      await parti(nuova);
      return;
    }
    // senza QR: l'ultimo attivo (o il primo della lista), o niente
    const c = S.pcs.find((p) => p.id === S.attivo) || S.pcs[0] || null;
    if (!c) { S.perche = S.scaduta ? "scaduta" : ""; S.fase = S.scaduta ? "finita" : "senza"; render(); return; }
    S.attivo = c.id;
    await caricaCopia(c.id);   // (la copia di questo PC, se vale: subito l'elenco, e intanto ci si collega)
    await parti(c);
    accendi();   // (3.96.7: gli altri PC — e, se questo tace, quello acceso)
  })();
})();
