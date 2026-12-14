//@frammento 54-tabella-esami.js — «Tabella esami»: gli esami e i referti del pannello DENTRO la pagina del paziente,
//@  fra i filtri del diario e la sua lista (un ospite col suo Shadow DOM). Interruttore nel menu ⋯, spento di default.
  // ============================================================ Tabella esami
  // Deciso dal medico: acceso (⋯ → «Nel gestionale · Tabella esami», per PC),
  // nella pagina del paziente, DOPO la fascia dei filtri del diario e PRIMA
  // della lista «Data · Descrizione · Utente», compare una barra con un
  // bottone grosso «Tabella esami» che apre e chiude un riquadro: il
  // laboratorio a tutta larghezza (i fuori norma per primi col precedente, poi
  // i gruppi, disegnati come la vista Compatta del pannello) e sotto i referti,
  // una riga ciascuno. Spento, nella pagina non c'è niente: il DOM del
  // gestionale è quello di sempre.
  //
  // I dati sono quelli del pannello, letti come li legge il pannello: il
  // riquadro non chiede niente a nessuno. Si ridisegna a ogni render() del
  // pannello (tabellaEsami, in fondo a render). L'unica lettura che parte da
  // qui è «Carica», e solo da un clic: è il ↻ Rileggi degli Esiti, le stesse
  // due funzioni (caricaValori, poi caricaReferti). «Apri» c'è solo su un
  // referto già salvato da questo PC (refCache), e apre quella copia. All'apertura della pagina la
  // lettura da sé del pannello (autoCarica) chiede anche alla Tabella (letturaApertura, 3.97.1): la
  // stessa lettura di ↻ Rileggi, una volta per pagina, quando la copia mostrata non ha quello che la
  // pagina mostra.
  //
  // L'altezza non salta mai sotto gli occhi del medico: al primo disegno il
  // corpo prende l'altezza del suo contenuto (con un tetto), e da lì resta
  // quella finché la pagina è aperta — dati nuovi scorrono dentro. Alla
  // ricarica (il gestionale ricarica a ogni salvataggio) si riadatta, mai
  // sotto l'altezza che lo stesso episodio aveva in questa scheda. Cambiano
  // l'altezza a pagina ferma solo i suoi clic: «Tabella esami» e «Carica».
  //
  // Ridotta (di default): resta la barra — il bottone, i fuori norma in una riga («K 3.2↓ · Hb 118↓ … +4»),
  // i referti nuovi e quelli in corso, «↻ Rileggi». Il corpo si apre SOPRA la pagina (il diario non si
  // muove) se il puntatore si ferma sul bottone o sulla riga dei fuori norma, e si richiude quando esce;
  // un clic sul bottone (o «📌 Tieni aperta») la tiene aperta dentro la pagina, come prima, e lo si ricorda.
  const TAB_ON = "tabEsami.v1";              // store (questo PC): acceso? (spento di default)
  const TAB_FISSA = "tabEsami.fissa.v1";     // store: tenuta aperta dentro la pagina? (di default no: ridotta)
  const TAB_SUGG = "tabEsami.suggerimento.v1";   // store: quante volte si è aperta al passaggio (il suggerimento, le prime 3)
  // il passaggio del mouse (decisi con la revisione UX)
  const TAB_FERMO_MS = 400, TAB_LENTO = 0.1, TAB_VERO_PX = 3, TAB_TASTO_MS = 1500;   // aprire: fermo 400 ms, dopo un movimento vero, non subito dopo un tasto
  const TAB_FUORI_MS = 300, TAB_TOLLERA_PX = 12, TAB_RIENTRO_MS = 500;              // chiudere: fuori (con 12 px di tolleranza) per 300 ms; riaprire: fuori 500 ms prima
  const TAB_SOVRA_PX = 560, TAB_SOVRA_MARGINE = 200;   // l'altezza del corpo sovrapposto: min(560, innerHeight − 200)
  const TAB_ALT = "tabEsami.alt.";           // tabStore + episodio: l'altezza più alta avuta in questa scheda
  const TAB_ID = "psassist-tabella";
  // il tetto: largo (deciso dal medico: tutti i valori senza scorrere), ma mai oltre lo schermo — così anche in
  // «Richieste» la Conferma, in fondo al riquadro, si vede senza scorrere la pagina
  const TAB_TETTO_PX = 960, TAB_TETTO_MARGINE = 120, TAB_MIN_PX = 64;
  const TAB_RISERVA = 560;   // senza dati e con la lettura in arrivo: tanto si riserva subito, e poi non si cresce più
  let TB = null;   // { host, root, bar, corpo, inn, ep, h, html, espansi, cresci, carica, esito }
  let tabDetto = "";   // la riga del Registro di questa pagina (montata come, o perché no): una volta sola

  // Il punto. Torna { filtri, dopo, via } per montare, o { motivo } per dire perché no.
  //  1. i filtri del diario: la tabella che contiene #ConsegneFiltro (il parser lo chiude dentro la
  //     tabella, vuoto) — o, se il modulo non c'è (il parser ignora un <form> mentre un altro è ancora
  //     aperto), quella che contiene la spunta «Tutti» (#ALLCHK) o quella del Diario (#EPDICHK);
  //  2. nello stesso genitore, dopo i filtri, la tabella della lista: saltando quello che non si vede
  //     (nella pagina vera, fra le due tabelle c'è un <link> a un foglio di stile) e il nostro ospite;
  //  3. niente dentro un <form>. L'ospite va subito prima della tabella della lista.
  // (`via` e `motivo` dicono solo nomi di tag, id e classi: mai un testo della pagina)
  const nomeNodo = (n) => !n ? "niente" : n.nodeType !== 1 ? (n.nodeType === 3 ? "testo" : "nodo " + n.nodeType)
    : `${n.tagName}${n.id ? "#" + n.id : ""}${typeof n.className === "string" && n.className.trim() ? "." + n.className.trim().split(/\s+/).slice(0, 2).join(".") : ""}${
      n.getAttribute && n.getAttribute("name") ? `[name=${n.getAttribute("name")}]` : ""}`;
  const INVISIBILI = new Set(["LINK", "SCRIPT", "STYLE", "META", "NOSCRIPT", "TEMPLATE"]);
  const invisibile = (n) => n.id === TAB_ID || INVISIBILI.has(n.tagName)
    || (n.tagName === "INPUT" && String(n.getAttribute("type") || "").toLowerCase() === "hidden");
  function puntoTabella(doc) {
    const f = doc.getElementById("ConsegneFiltro");
    let filtri = f && f.closest ? f.closest("table") : null, via = filtri ? "#ConsegneFiltro" : "";
    const nota = [];
    if (!f) nota.push("niente #ConsegneFiltro");
    else if (!filtri) nota.push("#ConsegneFiltro fuori da una tabella");
    if (!filtri) {
      for (const id of ["ALLCHK", "EPDICHK"]) {
        const x = doc.getElementById(id), t = x && x.closest ? x.closest("table") : null;
        if (t) { filtri = t; via = "#" + id; break; }
        nota.push(`niente #${id}${x ? " in una tabella" : ""}`);
      }
    }
    if (!filtri || !filtri.parentNode || filtri.parentNode.nodeType !== 1) return { motivo: nota.join(", ") || "i filtri del diario non sono in una tabella" };
    const dove = `filtri ${nomeNodo(filtri)} da ${via}${nota.length ? ` (${nota.join(", ")})` : ""} in ${nomeNodo(filtri.parentNode)}`;
    const form = filtri.parentNode.closest ? filtri.parentNode.closest("form") : null;
    if (form) return { motivo: `${dove}, dentro ${nomeNodo(form)}: non ci metto niente` };
    const saltati = [];
    let dopo = filtri.nextElementSibling;
    while (dopo && invisibile(dopo)) { if (dopo.id !== TAB_ID) saltati.push(dopo.tagName); dopo = dopo.nextElementSibling; }
    const fra = saltati.length ? `, saltati ${saltati.join("+")}` : "";
    if (!dopo || dopo.tagName !== "TABLE") return { motivo: `${dove}${fra}; dopo i filtri ${nomeNodo(dopo)}, non la tabella della lista` };
    return { filtri, dopo, via: `${dove}${fra}, lista ${nomeNodo(dopo)}` };
  }

  // ---- la riga dei fuori norma, nella barra
  // Una voce: sigla, valore e freccia — «K 3.2↓» (niente «prima»: sta nel corpo).
  // (3.98.7: quando il gestionale e il portale non coincidono, tutt'e due — «GB 12.4↑ / 12.2↑»)
  const voceFuori = (x) => `${x.sigla} ${x.v}${x.stato ? (x.stato < 0 ? "↓" : "↑") : ""}${x.altro && x.altro.v ? ` / ${x.altro.v}${x.altro.stato ? (x.altro.stato < 0 ? "↓" : "↑") : ""}` : ""}`;
  // Quanto è fuori, in proporzione all'intervallo (lo stesso modo di leggerlo di outOfRange): 0 se non si sa.
  function distanzaFuori(v, range) {
    const num = (s) => { const m = /-?\d+(?:[.,]\d+)?/.exec(String(s)); return m ? parseFloat(m[0].replace(",", ".")) : NaN; };
    const raw = String(range || "").replace(/\s+/g, " ").trim(), x = num(v);
    if (!raw || !isFinite(x)) return 0;
    let lo = NaN, hi = NaN;
    const due = /^(-?[\d.,]+)\s*[-–]\s*([+-]?[\d.,]+)/.exec(raw);
    if (due) { lo = num(due[1]); hi = num(due[2]); }
    else if (/^[<≤]|^inf\.?\s*a\b|^fino a\b|^minore\b/i.test(raw)) hi = num(raw);
    else if (/^[>≥]|^sup\.?\s*a\b|^maggiore\b|^oltre\b/i.test(raw)) lo = num(raw);
    const w = isFinite(lo) && isFinite(hi) && hi > lo ? hi - lo : 0;
    if (isFinite(lo) && x < lo) return (lo - x) / (w || Math.abs(lo) || 1);
    if (isFinite(hi) && x > hi) return (x - hi) / (w || Math.abs(hi) || 1);
    return 0;
  }
  // L'ordine della riga: prima i valori oltre i limiti critici (`critico`, se il modello li conosce: oggi
  // no — analitaCritico è una lista di analiti, non una soglia — e il gradino si salta), poi i nuovi
  // (`nuovo(x)`: lo stesso «nuovo» del corpo della tabella — nuovo o cambiato dall'ultimo sguardo, novita()),
  // poi gli altri, dal più lontano dall'intervallo in proporzione. A pari merito, l'ordine di prima (chipCompatti).
  function ordinaFuori(chips, { nuovo = () => false } = {}) {
    return (chips || []).map((x, k) => ({ ...x, nuovo: !!nuovo(x), dist: distanzaFuori(x.v, x.range), k }))
      .sort((a, b) => (b.critico === true) - (a.critico === true) || b.nuovo - a.nuovo || b.dist - a.dist || a.k - b.k);
  }
  // Quante voci intere ci stanno (`larghezze`: ognuna col suo separatore), lasciando posto a «+N»
  // (`piu`: la sua larghezza) se non ci stanno tutte. Mai una voce tagliata a metà.
  function quanteVoci(larghezze, disponibile, piu = 0) {
    const l = larghezze || [], tot = l.reduce((a, b) => a + b, 0);
    if (tot <= disponibile + 0.5) return l.length;
    let k = 0, usato = piu;
    while (k < l.length && usato + l[k] <= disponibile + 0.5) usato += l[k++];
    return k;
  }
  // I referti nella barra, solo se c'è qualcosa: «2 referti nuovi · 1 in corso», ognuno solo se non è zero.
  function refertiBreve({ nuovi = 0, inCorso = 0 } = {}) {
    return [nuovi ? `${nuovi} ${nuovi === 1 ? "referto nuovo" : "referti nuovi"}` : "", inCorso ? `${inCorso} in corso` : ""].filter(Boolean).join(" · ");
  }
  // Il corpo sovrapposto: sotto la barra se ci sta; se no, sopra quando sopra c'è più posto; mai fuori dallo
  // schermo (l'altezza si accorcia). `sotto`/`sopra`: lo spazio libero; `testa`: l'intestazione del corpo.
  function versoSovra({ h = 0, sotto = 0, sopra = 0, testa = 0, minimo = 64 } = {}) {
    const su = sotto < h + testa && sopra > sotto;
    return { su, h: Math.round(Math.max(minimo, Math.min(h, (su ? sopra : sotto) - testa))) };
  }
  // Il comando della barra, con le parole del pannello: «⭳ Carica i valori» la prima volta (mai letti),
  // poi «↻ Rileggi»; «↻ Riprova» dopo una lettura non riuscita; mentre legge, i puntini.
  function comandoLettura({ mai = false, errore = false, legge = false } = {}) {
    if (legge) return mai ? "Carico i valori…" : "Rileggo…";
    if (errore) return "↻ Riprova";
    return mai ? "⭳ Carica i valori" : "↻ Rileggi";
  }

  // La lettura da sé all'apertura del paziente, con la Tabella accesa (3.97.1). Prima la decideva solo
  // serveLab, che guarda la firma del laboratorio della pagina contro l'ultima lettura RIUSCITA scritta in
  // autoCarica.v1 — una memoria di tutto il PC, scritta da qualunque scheda (il telefono, il ⟳ del tabellone,
  // un'altra scheda, ↻ Rileggi) e anche da una lettura che non ha trovato niente — e mai se la copia che la
  // Tabella mostra (i prelievi di QUESTA scheda + la scheda clinica attribuibile qui) ha davvero i valori.
  // Così: «Nessun valore di laboratorio · letti alle 08:59» e niente lettura finché il medico non tocca
  // ↻ Rileggi. Qui la stessa lettura di ↻ Rileggi parte da sé quando, e solo quando:
  //   · serve  — la regola di sempre (serveLab: mai letti, la firma cambiata, a metà da più di 30 minuti;
  //              una riprova sola);
  //   · mai    — di questo episodio non si è mai letto niente (né firma né ora) e la copia è vuota;
  //   · manca  — la pagina ha del laboratorio (finestre Risultati, referti del LIS) e la copia nessun valore;
  //   · nuovo  — la pagina ha un risultato di laboratorio chiesto DOPO l'ora della copia (`nuoviDopo`);
  //   · finestre — (3.98.7) la pagina ha richieste coi risultati (la finestra «Visualizza Risultati») che la
  //              copia non ha mai letto (`mancanti`): la finestra è la fonte, anche se il portale ha già dato.
  // Mai: due volte per la stessa pagina dalla stessa scheda (`segno`, in sessionStorage: le ricariche al fuoco
  // del gestionale non la ripetono — una lettura «corre» interrotta da una ricarica si riprova una volta sola,
  // dopo 2 minuti; una «fatta» non si ripete per «mai», «manca» o «nuovo»); dopo due fallimenti (`riprova`
  // falso: solo ↻); senza niente da leggere (né laboratorio nella pagina né portale). → { leggi, codice }
  function letturaApertura({ serve = false, labInPagina = false, conPortale = false, lettoMai = false, copiaValori = false, nuoviDopo = 0, mancanti = 0,
    riprova = true, segno = null, firma = "", ora = Date.now(), riprovaMs = 2 * 60e3 } = {}) {
    const stesso = !!segno && segno.firma === firma;
    if (stesso && segno.stato === "corre" && ((Number(segno.n) || 0) >= 2 || ora - (Number(segno.ts) || 0) < riprovaMs)) return { leggi: false, codice: "corre" };
    if (serve) return { leggi: true, codice: "serve" };
    if (!labInPagina && !conPortale) return { leggi: false, codice: "nulla" };
    if (!riprova) return { leggi: false, codice: "riprova" };
    if (stesso && segno.stato === "fatta") return { leggi: false, codice: "fatta" };
    if (lettoMai && !copiaValori) return { leggi: true, codice: "mai" };
    if (labInPagina && !copiaValori) return { leggi: true, codice: "manca" };
    if (labInPagina && nuoviDopo > 0) return { leggi: true, codice: "nuovo" };
    if (labInPagina && mancanti > 0) return { leggi: true, codice: "finestre" };
    return { leggi: false, codice: copiaValori ? "niente" : "vuota" };
  }
  // …e le sue parole, per la riga del Registro (mai un dato del paziente)
  const APERTURA_PAROLE = {
    corre: "no: una lettura di questa pagina è già partita da questa scheda (una ricarica della pagina: non si ripete)",
    serve: "sì", nulla: "no: niente laboratorio nella pagina e nessun portale da leggere",
    riprova: "no: da sé non è riuscita due volte (resta ↻ Rileggi)",
    fatta: "no: già letta da questa scheda per questa pagina (una ricarica: niente di cambiato)",
    mai: "sì: mai letti per questo episodio", manca: "sì: la pagina ha del laboratorio che la copia di questa scheda non ha",
    nuovo: "sì: la pagina ha un risultato chiesto dopo la copia",
    finestre: "sì: la pagina ha richieste coi risultati la cui finestra Risultati la copia non ha mai letto", niente: "no: niente di nuovo (la copia ha i valori, la pagina non è cambiata)",
    vuota: "no: niente di nuovo (letti, nessun valore; la pagina non è cambiata)",
  };

  // «Apri» solo su un documento che questo PC ha già salvato (la stessa
  // memoria degli Esiti: refCache, da listRef al service worker). Niente
  // estensione, o non salvato: nessun comando.
  const apribileTabella = (id, refCache, ext) => !!ext && !!id && !!(refCache || {})[id];

  // L'altezza del corpo: quella del contenuto, mai sotto quella già avuta
  // (`ricordata`), mai sopra il tetto (se il contenuto è di più, scorre dentro).
  function altezzaTabella(naturale, ricordata, tetto) {
    const t = Math.max(TAB_MIN_PX, tetto || 0);
    return Math.round(Math.min(t, Math.max(TAB_MIN_PX, naturale || 0, ricordata || 0)));
  }

  // L'altezza al montaggio: con i dati in memoria, quella dei dati (`naturale`); senza dati ma con la
  // lettura in arrivo, subito la riserva (TAB_RISERVA, nel tetto). Poi non cresce più da sola: solo un
  // clic del medico («Tabella esami», «↻ Rileggi») la può cambiare.
  function altezzaIniziale({ naturale = 0, ricordata = 0, conDati = false, inArrivo = false, tetto = TAB_TETTO_PX } = {}) {
    if (!conDati && inArrivo) return altezzaTabella(Math.max(naturale, Math.min(tetto, TAB_RISERVA)), ricordata, tetto);
    return altezzaTabella(naturale, ricordata, tetto);
  }

  // ---- la scheda «Richieste» ----
  // Il minimo comodo per le Richieste (la casella, i profili, un po' di catalogo, il carrello e la
  // Conferma): l'altezza del riquadro è il più alto fra questo e quello degli Esiti, così passare da
  // una scheda all'altra non la cambia mai (il diario sotto non salta).
  const TAB_RICH_MIN = 460;
  // Gli ordini partiti dalla Tabella esami (per PC, poche ore): le loro etichette non aprono mai da
  // sole il dialogo di stampa — aspettano un tocco su «Stampa» (stampaOrdine, 70).
  const TAB_ORDINI = "tabEsami.ordini.v1";
  function ordineDaRiquadroSegna(id, ep) {
    if (!id) return;
    const ora = Date.now();
    const l = (store.get(TAB_ORDINI, []) || []).filter((x) => x && ora - (x.ts || 0) < 6 * 3600e3);
    store.set(TAB_ORDINI, [...l, { id: String(id), ep: String(ep || ""), ts: ora }].slice(-30));
  }
  const ordineDaRiquadro = (id) => !!id && (store.get(TAB_ORDINI, []) || []).some((x) => x && x.id === String(id) && Date.now() - (x.ts || 0) < 6 * 3600e3);
  // Il bottone di conferma della pagina si spegne, con il perché, se l'ordine non sarebbe di questa
  // pagina: gli episodi della pagina, del pannello e della Tabella non sono lo stesso, o il pannello
  // sta mandando degli esami (o li sta passando a una scheda di sottofondo). "" = si può.
  function bloccoRichiesta({ epPagina = "", epPannello = "", epTabella = "", gira = false, delega = false, chi = "" } = {}) {
    if (!epPagina || !epPannello || !epTabella) return "Non riconosco l'episodio di questa pagina: ordina dal pannello o dal gestionale.";
    if (epPagina !== epPannello || epPagina !== epTabella) return "Il pannello ha in mano un altro paziente: ricarica la pagina prima di ordinare da qui.";
    if (gira) return `Il pannello sta mandando gli esami${chi ? ` di ${chi}` : ""}: aspetta che finisca.`;
    if (delega) return "Passo l'ordine alla scheda di sottofondo…";
    return "";
  }
  // Una riga che dice a che punto è l'ordine (dal service worker, `ordini`): «Invio 3 esami…» →
  // «Etichette in stampa…» → «Fatto: 3 esami richiesti · 2 etichette», o l'errore con le parole del
  // pannello (pubblico: le scrive il service worker, le stesse della striscia e del telefono).
  // `g`: più richieste dello stesso tocco, finite (gestoDi, con `n`): un esito solo. → { testo, tono, azione }
  function frasiOrdine(o, g = null) {
    if (!o) return null;
    const n = (g && g.n) || Number(o.n) || 0, esami = n === 1 ? "1 esame" : `${n} esami`;
    const p = (g ? g.pubblico : o.pubblico) || {}, v = o.vista || {};
    if (o.stato === "coda") return { testo: `In coda: ${esami}, parte appena finisce l'ordine di prima`, tono: "run" };
    if (o.stato === "avvio") return { testo: `Invio ${esami}…`, tono: "run" };
    if (o.stato === "corre") {
      if (v.tono === "err" || v.tono === "warn") return { testo: [v.tag, v.testo, v.quesito].filter(Boolean).join(" · ") || `Invio ${esami}…`, tono: v.tono };
      return { testo: `Invio ${esami}…${v.badge ? ` · ${v.badge}` : ""}`, tono: "run" };
    }
    if (o.stato === "stampo") return { testo: "Etichette in stampa…", tono: "run" };
    if (o.stato === "stampa") return { testo: `${n ? `Richiesti ${esami}` : "Richiesta confermata"} · etichette pronte: un tocco le stampa`, tono: "warn", azione: "stampa" };
    const fogli = Array.isArray(o.fogli) ? o.fogli : [];
    const et = fogli.filter((f) => f && f.tipo === "etichette" && (f.stato === "stampato" || f.stato === "mandato")).length;
    if (p.tono === "ok" && p.titolo === "Confermata") {
      return { testo: [`Fatto: ${esami} ${n === 1 ? "richiesto" : "richiesti"}`, et ? `${et} ${et === 1 ? "etichetta" : "etichette"}` : "", p.testo].filter(Boolean).join(" · "), tono: "ok" };
    }
    return { testo: [p.titolo, p.testo, p.dettaglio].filter(Boolean).join(" · ") || "Ordine finito: guarda la striscia del pannello", tono: p.tono || "warn", azione: "carrello" };
  }

  // ---- la scheda «Farmaci»: le parti pure (test/nodo/tabella-farmaci.mjs) ----
  // La Terapia del telefono, dal PC: le stesse parole e gli stessi oggetti di public/ponte/app.js.
  // Il farmaco scelto, come scegliFarmaco del telefono: un preferito com'è stato confermato, o una voce della
  // tendina (solo la scritta), o il farmaco scritto a mano (`nuovo`: farmacoDaLibero).
  function farmacoScelto(v) {
    return { descr: v.descr, codice: v.codice || "", qta: v.qta || "", um: v.um || null, via: v.via || null, dil: v.dil || null,
      continua: !!v.continua, bisogno: !!v.bisogno, freq: v.freq || "", durata: v.durata || "", ...(v.nuovo ? { nuovo: true } : {}), ...(v.nuovo && v.viaSerie ? { viaSerie: true } : {}) };
  }
  // ---- il farmaco scritto a mano: QUESTO pezzo, fino a «fine del farmaco scritto a mano», è uguale in
  // public/ponte/app.js e in ps-app/src/core/54-tabella-esami.js (test/nodo/farmaco-libero.mjs lo controlla) ----
  // Deciso dal medico: il farmaco si inserisce come l'ha scritto («furosemide 20mg»), senza la tendina del
  // gestionale (il suo autocomplete è solo un suggerimento). La descrizione è il suo testo, in maiuscolo come le
  // scritte del gestionale. Dose e unità restano nella descrizione e vanno ANCHE nei loro campi; via, diluizione e
  // «al bisogno» (solo se la spunta della pagina si chiama proprio così) vanno nel loro campo ed escono dalla
  // descrizione. Solo quello che è UNA voce delle tendine della pagina (le scritte che il PC ha letto): il resto resta
  // nella descrizione, e il campo lo sceglie lui. La frequenza («ogni 8 ore», «x3», «bid»…) NON si legge: resta nella
  // descrizione, e il campo FREQUENZA com'è nella pagina — finché non si sa che cosa vuol dire (LIB_FREQ).
  // Mai un numero cambiato o arrotondato, mai un'unità convertita, mai una parola persa o aggiunta. La via,
  // se non l'ha scritta, è EV di serie (se la pagina ha UNA voce «EV»: segnata «di serie»); la diluizione mai.
  // Che cosa vuol dire FREQUENZA nella pagina: non si sa ancora (ore fra una dose e l'altra, o volte al giorno?), e
  // sbagliare è un errore clinico. "" = spenta: la frequenza scritta resta nella descrizione. Accesa solo con UN
  // significato deciso dal medico: "ore" («ogni 8 ore», «ogni 8h» → 8) o "volte" («x3», «3 volte al giorno» → 3).
  const LIB_FREQ = "";
  // (i sinonimi di un'unità: la stessa unità scritta in un altro modo, mai una conversione — cc e cm3 SONO ml)
  const LIB_UM = [["mcg", "µg", "ug"], ["cp", "cpr"], ["ml", "cc", "cm3"]];
  const LIB_VIA = [["ev", "e.v.", "endovena"], ["im", "i.m.", "intramuscolo"], ["sc", "s.c.", "sottocute"], ["os", "per os"], ["sl", "sublinguale"],
    ["inal", "aerosol"], ["rett", "rettale"]];
  // (parole che sono una via anche se la pagina non ha la sua voce: scritte, niente EV di serie)
  const LIB_VIE_ALTRE = ["endovenosa", "intramuscolare", "sottocutanea", "orale", "inalatoria", "intratecale", "intradermica", "intraossea", "epidurale",
    "transdermica", "cutanea", "topica", "nasale", "oftalmica", "auricolare", "vaginale", "id", "io"];
  const LIB_SOLV = [["sf", "fisiologica", "nacl"], ["sg", "glucosata", "glucosio"]];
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
  // Il testo del medico, letto con le voci delle tendine (`opz`: um, via, dil, come le legge il PC). `pezzi`: ogni
  // parola scritta e dove va (descr; dose: nella descrizione E nei campi; via, dil, freq, bisogno: solo nel campo).
  function farmacoLibero(testo, opz) {
    const o = opz || {}, p = String(testo == null ? "" : testo).split(/\s+/).filter(Boolean), dove = p.map(() => "descr");
    const x = { descr: "", nome: "", qta: "", um: null, via: null, viaSerie: false, dil: null, freq: "", bisogno: false, pezzi: [] };
    const libera = (i, n) => i + n <= p.length && dove.slice(i, i + n).every((d) => d === "descr");
    const viaIn = (i) => { for (const n of [2, 1]) if (i + n <= p.length) { const v = libVoce(p.slice(i, i + n).join(" "), o.via, LIB_VIA); if (v) return { n, v }; } return null; };
    // la diluizione: «in» e le parole dopo (fino a una via, «ogni», «al» o la fine), se sono UNA voce della tendina
    const sciolte = (w) => { const m = /^(\d+(?:[.,]\d+)?)([a-zµ]+)$/i.exec(w); return m ? [m[1], m[2]] : [w]; };
    const nella = (d, w) => { const ow = libBasso(d && d.t).split(/\s+/), c = LIB_SOLV.find((k) => k.includes(w)); return ow.includes(w) || !!(c && c.some((y) => ow.includes(y))); };
    const dentro = new Set(), dils = [];
    p.forEach((w, i) => {
      if (i === 0 || libBasso(w) !== "in") return;
      let j = i + 1;
      while (j < p.length && !viaIn(j) && !/^(ogni|al)$/i.test(p[j])) j++;
      for (let k = i + 1; k < j; k++) dentro.add(k);
      const parole = p.slice(i + 1, j).flatMap(sciolte).map(libBasso);
      const l = parole.length ? (o.dil || []).filter((d) => d && parole.every((y) => nella(d, y))) : [];
      if (l.length === 1) dils.push({ i, n: j - i, v: l[0] });
    });
    if (dils.length === 1) { x.dil = dils[0].v; dove.fill("dil", dils[0].i, dils[0].i + dils[0].n); }
    // la via: UNA parola (o due: «per os», «ev lenta») che è una voce; due vie scritte: nessuna
    const vie = [];
    for (let i = 0; i < p.length; i++) { const m = libera(i, 1) && viaIn(i); if (m && libera(i, m.n)) { vie.push({ i, ...m }); i += m.n - 1; } }
    if (vie.length === 1) { x.via = vie[0].v; dove.fill("via", vie[0].i, vie[0].i + vie[0].n); }
    // la frequenza (solo con LIB_FREQ acceso, col suo significato; 4 cifre al più) e «al bisogno» (solo se la spunta
    // della pagina si chiama proprio «Al bisogno»: `opz.bisogno`, letta dal PC): una volta sola
    const freq = [], bis = [], abSi = libBasso(o.bisogno).replace(/\s+/g, " ").trim() === "al bisogno";
    for (let i = 0; i < p.length; i++) {
      const a = libBasso(p[i]), b = libBasso(p[i + 1]), c = libBasso(p[i + 2]), d = libBasso(p[i + 3]);
      if (LIB_FREQ === "ore" && a === "ogni" && /^\d{1,4}h$/.test(b) && libera(i, 2)) freq.push({ i, n: 2, f: p[i + 1].slice(0, -1) });
      else if (LIB_FREQ === "ore" && a === "ogni" && /^\d{1,4}$/.test(b) && (c === "ore" || c === "h") && libera(i, 3)) freq.push({ i, n: 3, f: p[i + 1] });
      else if (LIB_FREQ === "volte" && /^x\d{1,4}$/.test(a) && libera(i, 1)) freq.push({ i, n: 1, f: p[i].slice(1) });
      else if (LIB_FREQ === "volte" && /^\d{1,4}$/.test(a) && b === "volte" && c === "al" && d === "giorno" && libera(i, 4)) freq.push({ i, n: 4, f: p[i] });
      if (abSi && a === "al" && b === "bisogno" && libera(i, 2)) bis.push(i);
    }
    if (freq.length === 1) { x.freq = freq[0].f; dove.fill("freq", freq[0].i, freq[0].i + freq[0].n); }
    if (bis.length === 1) { x.bisogno = true; dove.fill("bisogno", bis[0], bis[0] + 2); }
    // la dose: UN numero (1 · 2,5 · 0.5 · 1/2) con un'unità che è una voce, attaccati o no; fuori da «in …»
    const dosi = [];
    for (let i = 0; i < p.length; i++) {
      if (dove[i] !== "descr" || dentro.has(i)) continue;
      const g = /^(\d+(?:[.,]\d+)?|\d+\/\d+)([^\d\s.,/].*)$/.exec(p[i]);
      if (g) { const u = g[1].length <= 10 && libVoce(g[2], o.um, LIB_UM); if (u) dosi.push({ i, n: 1, q: g[1], u }); continue; }
      if (/^(\d+(?:[.,]\d+)?|\d+\/\d+)$/.test(p[i]) && p[i].length <= 10 && i + 1 < p.length && dove[i + 1] === "descr" && !dentro.has(i + 1)) {
        const u = libVoce(p[i + 1], o.um, LIB_UM);
        if (u) dosi.push({ i, n: 2, q: p[i], u });
      }
    }
    if (dosi.length === 1) { x.qta = dosi[0].q; x.um = dosi[0].u; dove.fill("dose", dosi[0].i, dosi[0].i + dosi[0].n); }
    // la via di serie: EV, se non ha scritto nessuna via (nemmeno una che la pagina non ha) e la pagina ha UNA voce «EV» (proprio quella)
    const unaVia = p.some((w, i) => { const b = libBasso(w); return LIB_VIA.some((k) => k.includes(b)) || LIB_VIE_ALTRE.includes(b) || (o.via || []).some((v) => v && libBasso(v.t).split(/\s+/).includes(b)) || (b === "per" && libBasso(p[i + 1]) === "os"); });
    if (!x.via && !vie.length && !unaVia) {
      const ev = (o.via || []).filter((v) => v && (libBasso(v.t) === "ev" || libBasso(v.v) === "ev"));
      if (ev.length === 1) { x.via = ev[0]; x.viaSerie = true; }
    }
    x.pezzi = p.map((t, i) => ({ t, dove: dove[i] }));
    x.descr = libAlto(p.filter((_, i) => dove[i] === "descr" || dove[i] === "dose").join(" "));
    x.nome = p.filter((_, i) => dove[i] === "descr").join(" ");
    return x;
  }
  // la descrizione come va nella riga: quella di un farmaco scritto a mano in maiuscolo, gli spazi in fila
  const farmacoTesto = (v) => (v && v.nuovo ? libAlto(String(v.descr == null ? "" : v.descr).replace(/\s+/g, " ").trim()) : (v && v.descr) || "");
  // il farmaco scritto a mano, pronto per la dose (come un preferito: poi si corregge tutto)
  // (la frequenza: con LIB_FREQ spento x.freq è sempre "", e il campo resta com'è nella pagina)
  const farmacoDaLibero = (x) => ({ descr: x.descr, codice: "", qta: x.qta, um: x.um, via: x.via, dil: x.dil, continua: false, bisogno: x.bisogno, freq: x.freq, durata: "",
    nuovo: true, ...(x.viaSerie ? { viaSerie: true } : {}) });
  // le etichette della riga «Inserisci» (Dose 20 · Unità mg · Via ev · di serie)
  function farmacoChips(x) {
    const t = (o) => (o && o.t) || "—";
    return [["Dose", x.qta || "—"], ["Unità", t(x.um)], ["Via", x.via ? `${x.via.t}${x.viaSerie ? " · di serie" : ""}` : "—"],
      ...(x.dil ? [["Diluizione", x.dil.t]] : []), ...(x.freq ? [["Ogni", `${x.freq} ore`]] : []), ...(x.bisogno ? [["Al bisogno", "sì"]] : [])];
  }
  // il riepilogo, campo per campo: quello che si scrive nella riga
  function farmacoCampi(v) {
    const t = (o) => (o && typeof o === "object" ? o.t : o) || "", s = (y) => String(y == null ? "" : y).trim();
    return [["Descrizione", farmacoTesto(v)], ["Dose", s(v.qta) || "—"], ["Unità", t(v.um) || "—"], ["Via", t(v.via) || "—"], ["Diluizione", t(v.dil) || "—"],
      ...(s(v.freq) ? [["Frequenza", s(v.freq)]] : []), ...(s(v.durata) ? [["Durata", s(v.durata)]] : []),
      ...(v.continua ? [["Continua", "sì"]] : []), ...(v.bisogno ? [["Al bisogno", "sì"]] : [])];
  }
  // La descrizione è il testo del medico: se poi cambia dose o unità nei campi, non si riscrive. Lo si dice, piano.
  function farmacoDivario(v, opz) {
    if (!v || !v.nuovo) return "";
    const d = farmacoLibero(farmacoTesto(v), { um: (opz && opz.um) || [] });
    if (!d.qta) return "";
    const q = String(v.qta == null ? "" : v.qta).trim();
    if (d.qta === q && v.um && d.um.v === v.um.v) return "";
    return `Nella descrizione c'è ${d.pezzi.filter((y) => y.dove === "dose").map((y) => y.t).join(" ")}, nei campi ${[q, v.um && v.um.t].filter(Boolean).join(" ") || "niente"}`;
  }
  // ---- fine del farmaco scritto a mano ----
  // Il comando di «Conferma per …», lo stesso che il telefono manda (confermaFarmaco): farmaco e dose (mai note,
  // mai l'ora), le terapie che il medico ha visto (`visti`: i TERAPIA_PROG della lettura mostrata) e il numero
  // della richiesta (`rq`: il PC la fa una volta sola, anche se arriva due volte).
  function farmacoComando(ep, v, l, rq) {
    const voce = { descr: farmacoTesto(v), codice: v.codice, qta: v.qta.trim(), um: v.um, via: v.via, dil: v.dil, continua: v.continua, bisogno: v.bisogno,
      ...(v.freq.trim() ? { freq: v.freq.trim() } : {}), ...(v.durata.trim() ? { durata: v.durata.trim() } : {}), ...(v.nuovo ? { nuovo: true } : {}) };
    return { cmd: "terapiaAggiungi", ep, voce, visti: l.righe.map((r) => r.prog).filter(Boolean), rq };
  }
  // la dose in una riga, come sul telefono (doseTer): «1 cpr · os · al bisogno»
  const testoOpzTer = (x) => (x && typeof x === "object" ? x.t : x) || "";
  const farmacoDose = (v) => [v.qta && `${v.qta}${testoOpzTer(v.um) ? " " + testoOpzTer(v.um) : ""}`, !v.qta && testoOpzTer(v.um), testoOpzTer(v.via), testoOpzTer(v.dil),
    v.freq && `freq. ${v.freq}`, v.durata && `durata ${v.durata}`, v.continua && "continua", v.bisogno && "al bisogno"].filter(Boolean).join(" · ");
  // chi è, come sul telefono: «ROSSI MARIO · 77 anni · OBI 2»
  const farmaciChiTesto = (p) => [p.nome, Number.isInteger(p.eta) ? (p.eta === 1 ? "1 anno" : `${p.eta} anni`) : "", p.posto].filter(Boolean).join(" · ");
  // Da qui si legge e si prescrive solo per il paziente di QUESTA pagina, e solo se è certo: l'episodio
  // dell'indirizzo, del pannello e del riquadro uguali; il paziente nell'elenco del PC (quello a cui il telefono
  // prescrive), non dimesso, con l'indirizzo della sua pagina; il nome in testa alla pagina uguale a quello
  // dell'elenco (la scheda dietro controlla lo stesso nome). "" = certo, se no il perché, e niente parte.
  function farmaciIncerto({ epPagina = "", epPannello = "", epTabella = "", trovato = false, dimesso = false, pagina = false, nomePagina = "", nomeElenco = "",
    uguale = (a, b) => a === b } = {}) {
    if (!epPagina || !epPannello || !epTabella) return "Non riconosco l'episodio di questa pagina: da qui non si prescrive.";
    if (epPagina !== epPannello || epPagina !== epTabella) return "Il pannello ha in mano un altro paziente: ricarica la pagina prima di prescrivere da qui.";
    if (dimesso) return "Dimesso sul PC: da qui non si prescrive.";
    if (!trovato) return "Questo paziente non è nell'elenco del PC: ricarica la pagina prima di prescrivere da qui.";
    if (!pagina) return "Il PC non ha l'indirizzo della pagina di questo paziente: ricarica la pagina prima di prescrivere da qui.";
    if (!nomePagina || !nomeElenco || !uguale(nomePagina, nomeElenco)) return "Il nome in testa alla pagina non è quello che il PC conosce per questo episodio: ricarica la pagina prima di prescrivere da qui.";
    return "";
  }
  // La frase del PC quando la risposta non arriva (la stessa del telefono, nonSo, e del service worker, ponteNonSo)
  const FARM_NON_SO = "Non so se la terapia è andata a buon fine: il PC non ha risposto. Guardala sul PC prima di rifarla.";
  // Com'è andata, dalla risposta: il tono del telefono (ok; warn = non si sa, tocca al medico guardare; err =
  // non confermata, col perché) e la fine della traccia del giro (85-terapia.js: confermata, tocca al medico,
  // fermo, errore). `perso`: il service worker non ha risposto (sparito a metà, o il tempo del telefono).
  function farmaciEsito(r) {
    if (r && r.ok) return { tono: "ok", testo: "Confermata", fine: "confermata" };
    if (!r || r.perso) return { tono: "warn", testo: FARM_NON_SO, fine: "tocca al medico", incerto: true };
    const testo = String(r.errore || "Non riuscito sul PC");
    if (r.incerto) return { tono: "warn", testo, fine: "tocca al medico", incerto: true };
    return { tono: "err", testo, fine: /^Errore grave/.test(testo) ? "errore" : "fermo" };
  }

  // dove il riquadro può esserci: la pagina di un paziente (che ordina: non la
  // lista di un'area), la scheda del medico — non quella di un ordine o del ponte.
  // `tabellaPerche`: "" se può, se no quale pezzo manca (per il Registro).
  // (3.99.3) Senza i pulsanti delle richieste («Richieste Laboratorio/Radiologia»: un login che non ordina, o la build
  // Infermeria) la Tabella c'è lo stesso, sulla pagina di un paziente CERTA (paginaPaziente, 10-pagine.js), con la
  // sola scheda «Esami»: niente Richieste, niente Farmaci. Il perché sta nel Registro: «pagina senza i pulsanti delle
  // richieste: solo Esami», e l'MVPG.
  function tabellaPerche(panel) {
    if (!panel) return "nessun pannello";
    if (!hasExt()) return "senza estensione";
    if (SOLA_LETTURA && !INFERMERIA) return "build di sola lettura";
    if (TABELLONE) return "tabellone";
    if (LAVORO) return "scheda di un ordine";
    if (PONTE_VALORI) return "scheda del ponte";
    const tipo = param(location.href, "MVPG") || "";
    if (panel.pageType !== "patient") {
      const pp = paginaPaziente(document, location.href);
      return `pagina «${panel.pageType}», non del paziente (${pp.motivo || `MVPG «${tipo || "nessuno"}»`})`;
    }
    if (!panel.entry) return "modello della pagina non letto";
    if (!(panel.entry.labUrl || panel.entry.radioUrl) && !panel.soloEsami) {
      return `pagina coi pulsanti delle richieste ${panel.entry.spente ? "spenti" : "assenti"} (a[title="Richieste Laboratorio"], a[title="Richieste Radiologia"]) e non certa come pagina di un paziente: ${
        panel.soloEsamiPerche || `pagina «${tipo || "senza MVPG"}»`}`;
    }
    if (!panel.epLettura()) return `nessun episodio della pagina (pagina «${tipo || "senza MVPG"}»)`;
    return "";
  }
  // Le schede del riquadro: «Esami» sempre; «Richieste» e «Farmaci» solo dove la pagina ordina (i suoi pulsanti): su una
  // pagina «solo Esami» Farmaci non farebbe niente (farmaciIncerto non riconosce l'episodio), e non c'è. Nella build
  // Infermeria solo «Esami».
  function tabellaSchede(panel) {
    if (INFERMERIA) return ["esami"];
    const ordina = !!(panel && panel.entry && (panel.entry.labUrl || panel.entry.radioUrl));
    return ordina ? ["esami", "richieste", "farmaci"] : ["esami"];
  }
  // una scheda che qui non c'è: mai costruita, mai raggiunta (le prove ci provano)
  function tabellaSchedaQui(panel, k) {
    if (tabellaSchede(panel).includes(k)) return true;
    if (INFERMERIA) infRifiuta("scheda della Tabella", `«${k}» non c'è in questa build`);
    throw new StopError("Non da questa pagina", `«${k}»: la pagina non ha i pulsanti per farlo`);
  }
  // Il Registro, quando la Tabella si monta: quali schede e perché, (Fix 3.99.3) chi legge — il medico di questo PC (come
  // una pagina sua), o solo per questa scheda (soloQui) e perché —, e la pagina (l'MVPG).
  function tabellaMontataNota(panel) {
    const solo = tabellaSchede(panel);
    const chi = INFERMERIA || !panel.soloEsami ? "" : panel.medicoQui() ? `il medico nel gestionale (${panel.chiQuiVia || "?"}): letture come sempre · `
      : `${panel.chiQui === false ? "nel gestionale non c'è il medico di questo PC" : "non so se nel gestionale c'è il medico di questo PC"}: letto solo per questa scheda (niente portale, archivio, telefono) · `;
    return `${INFERMERIA ? "build Infermeria, solo Esami (sola lettura) · " : solo.length === 1 || !solo.includes("richieste")
      ? `pagina coi pulsanti delle richieste ${panel.soloEsami && panel.soloEsami.spente ? "spenti (sola lettura)" : "assenti"}: solo Esami · ${chi}` : ""}pagina «${
      param(location.href, "MVPG") || (panel.soloEsami && panel.soloEsami.tipo) || "senza MVPG"}»`;
  }
  const tabellaPossibile = (panel) => !tabellaPerche(panel);
  // (la build Infermeria: l'interruttore sta nella pagina della stazione, «Tabella esami nel gestionale» — in
  // chrome.storage.local, INF_TAB_ON —, letto all'avvio da bootInfermeria; spento finché non lo si è letto)
  let INF_TAB_ACCESA = false;
  const INF_TAB_ON = "infermeria.tabella";
  const tabellaAccesa = () => (INFERMERIA ? INF_TAB_ACCESA : store.get(TAB_ON, false) === true);
  const tabellaFissa = () => store.get(TAB_FISSA, false) === true;
  // il corpo è in vista: tenuto aperto, o aperto al passaggio
  const tabellaCorpoSu = () => !!TB && (tabellaFissa() || !!TB.sovra);

  function tabellaTogli() {
    if (TB) { clearTimeout(TB.tAp); clearTimeout(TB.tCh); }
    if (TB && TB.host) TB.host.remove();
    TB = null;
  }
  // una riga per pagina nel Registro: come è montata, o perché no
  function tabellaDice(panel, testo) {
    if (tabDetto) return;
    tabDetto = testo;
    try { panel.log(`${now()}  Tabella esami: ${testo}`); } catch { /* niente */ }
  }

  // ---- la lettura da sé all'apertura, con la Tabella accesa (letturaApertura): una decisione per pagina,
  // una riga nel Registro che dice se è partita e perché (o perché no), e il segno in sessionStorage che
  // impedisce alla stessa scheda di ripeterla per la stessa pagina (le ricariche al fuoco del gestionale).
  const TAB_AUTO = "tabEsami.auto.";   // tabStore + episodio: { firma, ts, stato: corre|fatta|fallita, n }
  let tabAperturaDetta = false;
  const tabellaAperturaQui = (panel) => tabellaAccesa() && !extPersa() && tabellaPossibile(panel);
  function tabellaAperturaDice(panel, testo) {
    if (tabAperturaDetta) return;
    tabAperturaDetta = true;
    try { panel.log(`${now()}  Tabella esami: lettura all'apertura — ${testo}`); } catch { /* niente */ }
  }
  // (le parti che non sono del paziente: come stava il pannello, la copia, quando si era letto, cosa c'è nella pagina)
  function tabellaAperturaStato(panel, x) {
    return [`pannello ${TABELLONE ? "tabellone" : panel.collapsed ? "ridotto alla pill" : "aperto"}`, `copia ${x.copiaValori ? "con valori" : "vuota"}`,
      x.letto ? `ultima lettura riuscita ${hhmm(x.letto)}` : "mai letti", `laboratorio nella pagina ${x.labInPagina ? "sì" : "no"}`,
      x.nuoviDopo ? `${x.nuoviDopo} chiesti dopo la copia` : "", x.mancanti ? `${x.mancanti} ${x.mancanti === 1 ? "finestra Risultati mai letta" : "finestre Risultati mai lette"}` : "", `portale ${x.conPortale ? "sì" : "no"}`].filter(Boolean).join(" · ");
  }
  // L'ora della copia di laboratorio che la Tabella mostra: la scheda clinica se porta valori (o viene dal
  // portale), i prelievi letti in questa scheda. (Una scheda nata da un referto archiviato non è una lettura.)
  function oraCopiaLab(panel) {
    const s = panel.storico;
    let t = s && ((s.righe && s.righe.length) || s.periodo || (s.paziente && s.paziente.idMPI)) ? Number(s.letto) || 0 : 0;
    for (const e of panel.esiti || []) {
      if (e.kind !== "valori") continue;
      const v = tabStore.get(panel.risKey(e.id), null);
      if (v && v.rows && v.rows.length) t = Math.max(t, Number(v.ts) || 0);
    }
    return t;
  }
  // Decide (una volta per pagina; `null` se la Tabella non c'è: allora vale serveLab e basta).
  // `x`: { ep, firma, labInPagina, serve, perServe, prima } da autoCarica, dopo la memoria letta.
  function tabellaApertura(panel, x) {
    if (!tabellaAperturaQui(panel) || panel._aperturaDecisa) return null;
    panel._aperturaDecisa = true;
    const copiaValori = !!panel.datiEsiti(), oraCopia = oraCopiaLab(panel), ora = Date.now();
    // (gli istanti delle righe sono ore «di muro» scritte come UTC: l'ora della copia si scrive allo stesso modo)
    const muro = oraCopia ? oraCopia - new Date(oraCopia).getTimezoneOffset() * 60e3 : 0;
    const nuoviDopo = !muro ? 0 : (panel.esiti || []).filter((e) => !e.storico && (e.kind === "valori" || refertoTipo(e) === "lab") && (Number(e.ts) || 0) > muro).length;
    const prima = x.prima || {};
    const segno = tabStore.get(TAB_AUTO + x.ep, null);
    // (le finestre MAI lette: una letta a metà la rilegge la regola di sempre, serveLab, dopo 30 minuti — non ogni apertura)
    const mancanti = panel.finestreMancanti().filter((e) => !panel.rottiTab.has(e.id)).length;
    const d = letturaApertura({ serve: !!x.serve, labInPagina: !!x.labInPagina, conPortale: panel.conPortale(), lettoMai: !prima.letto && !prima.lab,
      copiaValori, nuoviDopo, mancanti, riprova: panel.riprovaQui(x.ep, "lab", x.firma, ora), segno, firma: x.firma, ora, riprovaMs: RIPROVA_MS });
    const motivo = d.codice === "serve" ? `sì: ${x.perServe || "la regola di sempre"}` : APERTURA_PAROLE[d.codice] || d.codice;
    tabellaAperturaDice(panel, `${motivo} · ${tabellaAperturaStato(panel, { copiaValori, letto: Number(prima.letto) || 0, labInPagina: x.labInPagina, nuoviDopo, mancanti, conPortale: panel.conPortale() })}`);
    if (d.leggi) {
      const n = segno && segno.firma === x.firma && segno.stato === "corre" ? (Number(segno.n) || 0) + 1 : 1;
      tabStore.set(TAB_AUTO + x.ep, { firma: x.firma, ts: ora, stato: "corre", n });
    }
    return { ...d, motivo };
  }
  function tabellaAperturaFine(ep, firma, letto) {
    const s = tabStore.get(TAB_AUTO + ep, null);
    if (s && s.firma === firma) tabStore.set(TAB_AUTO + ep, { ...s, stato: letto ? "fatta" : "fallita", fine: Date.now() });
  }
  // la pagina che non legge da sé per niente (un giro ripreso, una richiesta da confermare): lo si dice lo stesso
  function tabellaAperturaNo(panel, perche) {
    try { if (tabellaAperturaQui(panel)) tabellaAperturaDice(panel, `no: ${perche} · pannello ${panel.collapsed ? "ridotto alla pill" : "aperto"}`); } catch { /* niente */ }
  }

  // Una volta per pagina, dall'avvio: i dati in memoria pronti (la scheda
  // clinica dall'estensione: un attimo), e lo spegnimento da un'altra scheda.
  function tabellaEsamiAvvia(panel, pronto) {
    const via = () => { if (panel._tabPronta) return; panel._tabPronta = true; tabellaEsami(panel); };
    Promise.resolve(pronto).catch(() => {}).then(via);
    setTimeout(via, 1500);
    window.addEventListener("storage", (ev) => {
      if (ev.key === NS + TAB_ON || ev.key === NS + TAB_FISSA) tabellaEsami(panel);
    });
    tabellaPassaggio();
  }

  const TIPO_BREVE = (e) => {
    const t = refertoTipo(e), l = String(e.label || "").toUpperCase();
    if (t === "ecg") return "ECG";
    if (t === "lab") return "LAB";
    if (t === "rx") return /\bTC\b|\bTAC\b/.test(l) ? "TC" : /ECOGRAF|ECOCOLOR/.test(l) ? "ECO" : /RISONANZA|\bRMN?\b/.test(l) ? "RM" : "RX";
    return "DOC";
  };
  const TIPO_ATTESA = (x) => {
    const l = (x.esami || []).join(" ").toUpperCase();
    if (x.tipo === "ecg") return "ECG";
    if (x.tipo === "rx") return /\bTC\b|\bTAC\b/.test(l) ? "TC" : /ECOGRAF|ECOCOLOR/.test(l) ? "ECO" : /RISONANZA|\bRMN?\b/.test(l) ? "RM" : "RX";
    return x.tipo === "lab" ? "LAB" : "DOC";
  };

  // Il contenuto, dai dati del pannello. Nessuna lettura, nessuna scrittura
  // (tranne quella che novita() fa già per gli Esiti).
  function tabellaModello(panel) {
    const st = panel.datiEsiti();
    const nov = new Map();
    let nNov = 0;
    for (const d of st ? st.date : []) {
      if (!d.id) continue;
      const v = tabStore.get(panel.risKey(d.id), null);
      const n = v && v.rows ? panel.novita(d.id, v.rows) : null;
      if (n && n.size) { nov.set(chiaveCol(d), n); nNov += n.size; }
    }
    let tab = null, chips = [];
    if (st) {
      // (la vista Compatta, tutte le righe: il filtro «solo alterati» è del pannello)
      const sa = panel.soloAlterati;
      panel.soloAlterati = false;
      try { tab = panel.tabellaCompatta(st, nov, leggiSegni(panel.chiaveNota())); chips = panel.chipCompatti(st); }
      catch (e) { tab = null; try { panel.log(`${now()}  Tabella esami: valori non disegnati (${e && e.message})`); } catch { /* niente */ } }
      finally { panel.soloAlterati = sa; }
    }
    const attese = richiesteInAttesa(document);
    // (un prelievo «parziale» ha già i suoi valori in tabella, in corsivo: qui solo il laboratorio che non ha ancora niente)
    const nostre = ordiniInCorso(panel);
    const attLab = [...nostre.filter((x) => x.tipo === "lab"), ...attese.filter((x) => x.tipo === "lab" && !x.parziale)];
    const attAltre = [...nostre.filter((x) => x.tipo !== "lab"), ...attese.filter((x) => x.tipo !== "lab")];
    const referti = [...panel.refertiMostrati(), ...panel.refertiLab()];
    const visti = refertiVisti(panel.episodeId);
    const nRefNuovi = referti.filter((e) => !visti.has(e.id)).length;
    // (letti in questa pagina, o — dopo una ricarica — l'ultima lettura riuscita di questo episodio: labLetto; e la
    // scheda clinica solo se è una lettura del laboratorio — valori, o il portale —: una scheda nata da un referto
    // archiviato (archiviaReferto) porta l'ora di quel referto, e non diceva «letti alle» di un laboratorio mai letto)
    const lettiAlle = Math.max(oraCopiaLab(panel), Number(panel._labLetto) || 0,
      Number((panel.autoTutti()[panel.epLettura()] || {}).letto) || 0);   // (Fix 3.99.3: soloQui, solo quelle di questa scheda)
    const legge = !!(panel._refreshAll || panel._sotto || (panel._auto && !panel._auto.labFatto));
    const occupato = !!(panel._refreshAll || panel._sotto || panel._auto || panel._salva);
    // in arrivo: il pannello sta leggendo da sé (o sta per farlo, all'apertura) — la riserva d'altezza
    const inArrivo = !!(panel._auto || legge || (hasExt() && !panel._tabPronta));
    const vuoto = !st && !referti.length && !attLab.length && !attAltre.length;
    // (l'errore della lettura da sé all'apertura, col perché: «Valori non letti: …» e «↻ Riprova»)
    const autoEsito = !legge && typeof panel._autoEsito === "string" ? panel._autoEsito : "";
    // (3.98.7) le richieste coi risultati che la copia non copre (la finestra mai letta, o non riuscita): la
    // tabella non si presenta come completa — «Mancano i risultati di 1 richiesta: ⭳ Leggi»
    const mancano = panel.finestreMancanti();
    return { st, tab, chips, nNov, nov, attLab, attAltre, referti, visti, nRefNuovi, lettiAlle, legge, occupato, inArrivo, vuoto, autoEsito, mancano, mai: !st && !lettiAlle,
      conti: { fuori: chips.length, nuoviValori: nNov, referti: referti.length, nuoviReferti: nRefNuovi, inCorso: attLab.length + attAltre.length } };
  }

  // La barra, sempre in vista, su una riga: il bottone (la freccia ▾ ruota quando il corpo è aperto), i
  // fuori norma (la zona del passaggio, insieme al bottone), i referti solo se c'è qualcosa, «↻ Rileggi»
  // e, piccolo accanto, quando si è letto (ambra oltre i 60 minuti). Le schede stanno nel corpo.
  function tabellaBarra(panel, m, su) {
    const busy = (TB && TB.carica) || m.occupato;
    const fissa = tabellaFissa();
    const tog = `<button type="button" class="tbtog" id="tbtog" aria-expanded="${su}" aria-controls="tbpan" title="${
      fissa ? "Riduci la tabella degli esami (resta la barra)" : "Passa sopra per vedere · clic per tenerla aperta"}">`
      + `<span class="tbfrc" aria-hidden="true">▾</span>Tabella esami</button>`;
    // i fuori norma: tutte le voci; quelle che non ci stanno intere le nasconde tabellaAdatta, e «+N» le dice
    // (nuovo: come la cella nel corpo — la stessa colonna, lo stesso esame, la stessa novita())
    const voci = ordinaFuori(m.chips, { nuovo: (x) => !!(x.d && x.nome && m.nov.get(chiaveCol(x.d))?.get(valKey(x.nome))) });
    const fuori = voci.length
      ? `<span class="tbfuori" id="tbfuori" title="${esc(voci.map(voceFuori).join(" · "))}">${voci.map((x, k) =>
        `<span class="tbfv${x.nuovo ? " nw" : ""}">${k ? `<i class="tbsp">·</i>` : ""}${x.nuovo ? `<i class="tbpt" title="Nuovo dall'ultimo sguardo"></i>` : ""}${esc(voceFuori(x))}</span>`).join("")
        }<button type="button" class="tbpiu" id="tbpiu" hidden title="Apri la tabella: tutti i valori">+${voci.length}</button></span>`
      // (mentre legge «Leggo…»; mai letti «Non ancora letti»; letti senza niente «Nessun valore di laboratorio», con «letti alle» accanto)
      : `<span class="tbfuori tbnessuno" id="tbfuori">${busy && !m.st ? "Leggo…" : m.mai ? "Non ancora letti" : m.st ? "Nessun valore fuori norma"
        : m.vuoto ? "Nessun esame né referto" : "Nessun valore di laboratorio"}</span>`;
    const rb = refertiBreve({ nuovi: m.nRefNuovi, inCorso: m.conti.inCorso });
    const ref = rb ? `<span class="tbrb">${esc(rb)}</span>` : "";
    // Con un errore: l'errore e «↻ Riprova», con l'ultima lettura riuscita se c'è — mai «letti alle» accanto a un errore.
    // (l'esito del «↻ Rileggi» di qui, o — senza — quello della lettura da sé all'apertura)
    const esito = (TB && TB.esito) || m.autoEsito;
    const errore = !busy && !!esito;
    const pdf = errore && !!TB.esito && TB.esitoPdf;   // (una copia sparita: «PDF non più su questo PC: ↻ Rileggi»)
    const cmd = pdf ? "↻ Rileggi" : comandoLettura({ mai: m.mai, errore, legge: busy });
    const titolo = m.mai ? "Legge i valori del laboratorio e i referti di questo paziente — come «⭳ Carica i valori» negli Esiti del pannello"
      : "Rilegge i valori del laboratorio e i referti non ancora salvati — come ↻ Rileggi negli Esiti del pannello";
    const bottone = `<button type="button" class="tbcar" id="tbcar"${busy ? " disabled" : ""} title="${esc(titolo)}">${esc(cmd)}</button>`;
    // (3.98.7) la barra ridotta dice anche lei che la tabella non è completa: «mancano i risultati di 1 richiesta ⭳ Leggi»
    const manca = m.mancano.length && m.st ? tabellaMancaHtml(m, busy, true) : "";
    if (errore) return tog + fuori + manca + ref + `<span class="tbko" role="status">${esc(esito)}${pdf ? ":" : " —"}</span>` + bottone
      + (m.lettiAlle ? `<span class="tbletti">ultima lettura riuscita alle ${hhmm(m.lettiAlle)}</span>` : "");
    const vecchia = m.lettiAlle && Date.now() - m.lettiAlle > 3600e3;
    const letti = m.lettiAlle ? `<span class="tbletti${vecchia ? " vecchia" : ""}" title="${vecchia ? "Letti più di un'ora fa" : "Quando il pannello ha letto questi valori"}">letti alle ${hhmm(m.lettiAlle)}</span>` : "";
    return tog + fuori + manca + ref + bottone + letti;
  }
  // «Mancano i risultati di 1 richiesta: ⭳ Leggi» — nella barra (`breve`) e in cima al laboratorio. Il passaggio del
  // mouse dice quali (l'ora e gli esami della richiesta) e perché (mai letta, o la lettura non è riuscita).
  function tabellaMancaHtml(m, busy, breve = false) {
    const n = m.mancano.length;
    const quali = m.mancano.map((e) => `${e.when || "senza ora"} · ${(e.exams || []).join(", ") || shortLabel(e.label || "")}`).join("\n");
    const testo = `${breve ? "mancano" : "Mancano"} i risultati di ${n} ${n === 1 ? "richiesta" : "richieste"}`;
    const bottone = `<button type="button" class="tbleggi" data-tbmanca="1"${busy ? " disabled" : ""} title="${esc("Legge la finestra Risultati di " + (n === 1 ? "questa richiesta" : "queste richieste") + ", una alla volta")}">⭳ Leggi</button>`;
    return `<span class="${breve ? "tbmancab" : "tbmanca"}" role="status" title="${esc(`La tabella non ha ancora i valori di:\n${quali}`)}">${esc(testo)}${breve ? "" : ":"} ${bottone}</span>`;
  }
  // L'intestazione del corpo: le schede Esami | Richieste | Farmaci, il suggerimento (le prime volte al passaggio) e
  // il comando che dice in che modo si è: «📌 Tieni aperta» (fa quello che fa il clic sul bottone) o «Riduci».
  function tabellaTesta(panel, fissa) {
    const scheda = TB.scheda;
    const qui = tabellaSchede(panel);
    const tabs = `<span class="tbtabs" role="tablist">${[["esami", "Esami"], ["richieste", "Richieste"], ["farmaci", "Farmaci"]].filter(([k]) => qui.includes(k)).map(([k, t]) =>
      `<button type="button" role="tab" class="tbtab${scheda === k ? " on" : ""}" data-tbtab="${k}" aria-selected="${scheda === k}">${t}</button>`).join("")}</span>`;
    const n = panel.selected ? panel.selected.size : 0;
    const carrello = scheda === "richieste" && n ? `<span class="tbcarr"><b>${n} ${n === 1 ? "esame" : "esami"}</b> nel carrello</span>` : "";
    const sugg = !fissa && TB.suggerisci ? `<span class="tbsugg" role="note">Passa sopra per vedere · clic per tenerla aperta</span>` : "";
    const cmd = `<button type="button" class="tbfissa" id="tbfissa" title="${fissa ? "Riduci: resta la barra, il corpo si apre passandoci sopra" : "Tienila aperta dentro la pagina (come un clic su «Tabella esami»)"}">${
      fissa ? "Riduci" : "📌 Tieni aperta"}</button>`;
    return tabs + carrello + sugg + cmd;
  }

  function tabellaCorpo(panel, m) {
    const rigaAtt = (x) => `<div class="tbatt" title="${esc(`Chiesto ${x.when || "(ora ignota)"}: ${x.esami.join(", ")}`)}"><b>${
      esc(x.nostro ? "in corso" : x.tipo === "lab" && x.parziale ? "parziale" : attesaDa(x.ts, true) || "in attesa")}</b><span>${esc(x.esami.join(", "))}</span>${
      x.when ? `<small>richiesto ${esc(x.when.slice(-5))}</small>` : ""}</div>`;
    // ---- il laboratorio
    // (niente pillole dei fuori norma: ripetevano le righe rosse della tabella subito sotto; il conto è nella barra)
    const ultimo = m.st && m.st.date.length ? m.st.date[m.st.date.length - 1] : null;
    const meta = m.tab ? `${m.tab.nTot} ${m.tab.nTot === 1 ? "esame" : "esami"} · ${m.tab.nCol} ${m.tab.nCol === 1 ? "prelievo" : "prelievi"}${
      ultimo && !ultimo.ignota ? ` · ultimo ${esc(ultimo.ora || ultimo.data || "")}` : ""}` : "";
    const busy = (TB && TB.carica) || m.occupato;
    const manca = m.mancano.length ? `<div class="tbmancar">${tabellaMancaHtml(m, busy)}</div>` : "";
    // la legenda dei due segni, solo se ci sono: «parziale» e il valore diverso del portale
    const leg = m.tab ? [m.tab.conParz ? `<span><i class="pzl">p</i> parziale: il laboratorio non ha ancora finito</span>` : "",
      m.tab.conAltro ? `<span title="Il primo valore è della finestra Risultati del gestionale, il secondo del portale">Due valori: il gestionale e il portale non coincidono</span>` : ""].filter(Boolean).join(" · ") : "";
    const lab = `<section class="tbsez" aria-label="Laboratorio">
        <div class="tbh">Laboratorio${meta ? ` <span class="m">${meta}</span>` : ""}</div>
        ${manca}
        ${m.attLab.length ? `<div class="tbatts">${m.attLab.map(rigaAtt).join("")}</div>` : ""}
        ${m.tab ? (m.tab.nRighe ? m.tab.html : `<div class="tbvuoto">Tutti nel range.</div>`)
          : `<div class="tbvuoto">${m.legge ? "Leggo…" : m.mai ? "Valori non ancora letti." : `Nessun valore di laboratorio${m.lettiAlle ? ` · letti alle ${hhmm(m.lettiAlle)}` : " letto."}`}</div>`}
        ${leg ? `<div class="tbleg">${leg}</div>` : ""}
      </section>`;
    // ---- i referti: una riga ciascuno, la conclusione su due righe
    const espansi = (TB && TB.espansi) || new Set();
    const rigaRef = (e) => {
      const t = panel.testoDi(e);
      const busy = panel.refBusy?.[e.id] === true || !!(panel.refCoda && panel.refCoda.has(e.id));
      const err = typeof panel.refBusy?.[e.id] === "string";
      const salvato = !!(panel.refCache || {})[e.id];
      const grave = !!(t && t.stato === "altro");
      const concl = grave ? GRAVE_ALTRO
        : t && t.stato === "testo" ? anteprimaReferto(t.righe)
        : t && t.stato === "macchina" ? "Solo il tracciato della macchina: nessun referto scritto."
        : busy ? "leggo…" : err ? "non letto" : salvato ? "salvato su questo PC"
        // (la build Infermeria: lo stato che dice il diario — il referto c'è, e da quando; il testo solo dopo «⭳ Carica i referti»)
        : INFERMERIA ? `refertato${/\d{1,2}:\d{2}$/.test(e.when || "") ? ` alle ${String(e.when).slice(-5)}` : ""}` : "testo non ancora letto";
      const intero = t && t.stato === "testo" ? t.righe.join("\n") : "";
      const aperto = espansi.has(e.id) && !!intero;
      const apri = apribileTabella(e.id, panel.refCache, hasExt())
        ? `<button type="button" class="tbapri" data-tbapri="${esc(e.id)}" title="Apri il PDF salvato su questo computer">Apri</button>` : "";
      return `<div class="tbref${aperto ? " aperto" : ""}${intero ? " leggibile" : ""}" data-tbref="${esc(e.id)}"${
        intero ? ` tabindex="0" role="button" aria-expanded="${aperto}"` : ""}>
          <span class="tbtp">${intero ? `<i class="tbfr" aria-hidden="true">▸</i>` : ""}${TIPO_BREVE(e)}</span><span class="tbqd">${esc(e.when || "")}</span>
          <span class="tbnm" title="${esc(e.label || "")}">${esc(shortLabel(e.label || ""))}</span>
          <span class="tbcn${grave ? " grave" : !t || t.stato !== "testo" ? " no" : ""}"${grave ? ' role="alert"' : ""}>${esc(aperto ? intero : concl)}</span>
          <span class="tbaz">${!m.visti.has(e.id) ? `<span class="tbnew" title="Non ancora aperto">nuovo</span>` : ""}${apri}</span>
        </div>`;
    };
    const rigaIn = (x) => `<div class="tbref att" title="${esc(`Chiesto ${x.when || "(ora ignota)"}: ${x.esami.join(", ")}`)}">
        <span class="tbtp">${TIPO_ATTESA(x)}</span><span class="tbqd">${esc(x.when || "")}</span>
        <span class="tbnm">${esc(x.esami.join(", "))}</span>
        <span class="tbcn">${x.eseguita ? "in corso · immagini pronte, referto non ancora" : `in corso${attesaDa(x.ts) ? ` da ${esc(attesaDa(x.ts, true))}` : ""}`}</span><span class="tbaz"></span>
      </div>`;
    const nRef = m.referti.length + m.attAltre.length;
    // (3.99.3) la build Infermeria: i referti si leggono SOLO col bottone «⭳ Carica i referti» (mai all'apertura), sotto il
    // login di chi è nel gestionale; quelli già salvati su questo PC mostrano il testo e «Apri» (il visore, in sola lettura)
    const daCaricare = INFERMERIA ? m.referti.filter((e) => !(panel.refCache || {})[e.id]).length : 0;
    const carRef = INFERMERIA && m.referti.length ? `<button type="button" class="tbleggi" data-tbrefcar="1"${busy || panel._salva || !daCaricare ? " disabled" : ""} title="${
      esc(daCaricare ? `Legge ${daCaricare === 1 ? "il referto" : `i ${daCaricare} referti`} di questo paziente non ancora salvati su questo PC` : "Tutti i referti sono già salvati su questo PC")}">${
      panel._salva ? "Leggo i referti…" : "⭳ Carica i referti"}</button>` : "";
    const quieta = INFERMERIA && nRef ? `<div class="tbleg">Il referto si apre dall'icona del gestionale.</div>` : "";
    const ref = `<section class="tbsez" aria-label="Referti">
        <div class="tbh">Referti${nRef ? ` <span class="m">${[m.referti.length ? `${m.referti.length} ${m.referti.length === 1 ? "referto" : "referti"}` : "",
          m.attAltre.length ? `${m.attAltre.length} in corso` : ""].filter(Boolean).join(" · ")}</span>` : ""}${carRef ? ` ${carRef}` : ""}</div>
        ${nRef ? `<div class="tbrefs">${m.referti.map(rigaRef).join("")}${m.attAltre.map(rigaIn).join("")}</div>` : `<div class="tbvuoto">Nessun referto.</div>`}
        ${quieta}
      </section>`;
    return lab + ref;
  }

  // «Richieste»: LA vista Richieste del pannello (viewIdle: lo stesso HTML, lo stesso stato — la
  // selezione, il quesito, il carrello —, legata dalla stessa legaRichieste), divisa in tre: in alto la
  // casella «Quesito o esame…» coi quesiti, in mezzo (scorre) i profili e gli esami in colonne, in
  // fondo, sempre in vista, la riga dell'ordine, il carrello e la Conferma.
  function tabellaRichieste(panel) {
    tabellaSchedaQui(panel, "richieste");
    const t = document.createElement("template");
    t.innerHTML = panel.viewIdle(nomeInPagina(), panel.epDiQuesta());
    const via = (sel) => { const el = t.content.querySelector(sel); if (!el) return ""; const h = el.outerHTML; el.remove(); return h; };
    const su = via(".sec.rq"), conferma = via(".commit");
    const mezzo = t.innerHTML;
    const carrello = panel.selbarHtml() || `<div class="tbvuoto tbcvuoto">Carrello vuoto: tocca gli esami da chiedere.</div>`;
    return `<div class="tbrq"><div class="tbrqsu">${su}</div><div class="tbrqmezzo">${mezzo}</div>
      <div class="tbrqgiu">${tabellaStato(panel)}${carrello}${conferma}</div></div>`;
  }
  // l'ordine di questa pagina, a che punto è: l'ultimo di questo episodio (gli ordini del service worker)
  function tabellaStato(panel) {
    const ep = String(panel.epDiQuesta() || "");
    const suoi = (panel.ordini || []).filter((o) => String(o.ep || "") === ep && !o.visto && Date.now() - (o.agg || o.ts || 0) < 30 * 60e3);
    const o = suoi.sort((a, b) => (b.ts || 0) - (a.ts || 0))[0];
    let f = null;
    if (o) {
      const g = panel.gestoDi(o);
      const n = g ? (panel.ordini || []).filter((x) => x.gesto === o.gesto).reduce((k, x) => k + (Number(x.n) || 0), 0) : 0;
      f = frasiOrdine(o, g ? { ...g, n } : null);
    } else if (panel._delegando) f = { testo: "Apro la scheda dell'ordine…", tono: "run" };
    else if (typeof panel.message === "string" && panel.message) f = { testo: panel.message, tono: "warn" };
    else if (panel.message && panel.message.head) f = { testo: [panel.message.head, panel.message.body].filter(Boolean).join(" — "), tono: "warn" };
    if (!f) return "";
    const az = f.azione === "stampa" ? `<button type="button" class="tbstaz" data-tbord="stampa" data-id="${esc(o.id)}" title="Stampa adesso le etichette">Stampa</button>`
      : f.azione === "carrello" && o && (o.consegna || leggibilePagina(o.listUrl)) ? `<button type="button" class="tbstaz" data-tbord="carrello" data-id="${esc(o.id)}" title="Apre qui il carrello della richiesta (una lettura: niente si manda)">Apri il carrello</button>` : "";
    return `<div class="tbstato ${esc(f.tono || "run")}" role="status"><i aria-hidden="true"></i><span>${esc(f.testo)}</span>${az}</div>`;
  }
  // la Conferma della pagina spenta, col perché (bloccoRichiesta): anche dopo ogni refreshCommit del pannello
  function tabellaBlocca(panel) {
    const r = tabellaRadiceRichieste();
    if (!r) return;
    const perche = bloccoRichiesta({ epPagina: String(findEpisodeId(document, location.href) || ""), epPannello: String(panel.epDiQuesta() || ""),
      epTabella: String(TB.ep || ""), gira: panel.runState === "running", delega: !!panel._delegando, chi: panel.runPatient || "" });
    if (!perche) return;
    for (const b of r.querySelectorAll("#goconfirm, #go")) b.disabled = true;
    const box = r.querySelector("#problems");
    if (box) box.innerHTML = `<div class="problem">${esc(perche)}</div>`;
  }
  // la radice della Tabella, se mostra le Richieste (refreshCommit la tiene allineata al pannello)
  function tabellaRadiceRichieste() { return TB && TB.scheda === "richieste" && tabellaCorpoSu() && TB.host.isConnected ? TB.root : null; }
  // le richieste partite da poco che la pagina non mostra ancora: «in corso», appena il pannello le vede
  function ordiniInCorso(panel) {
    const ep = String(panel.epDiQuesta() || "");
    const inPagina = new Set(Object.keys(printModel(document, location.href)));
    return (panel.ordini || []).filter((o) => String(o.ep || "") === ep && !o.visto && Array.isArray(o.nomi) && o.nomi.length
      && !["errore", "interrotto", "chiusa"].includes(o.stato) && (o.pubblico || {}).tono !== "err" && !(o.rid && inPagina.has(String(o.rid)))
      && Date.now() - (o.ts || 0) < 6 * 3600e3)
      .map((o) => ({ tipo: o.kind === "radio" ? "rx" : "lab", esami: o.nomi.map(String), when: o.ts ? hhmm(o.ts) : "", ts: 0, nostro: true }));
  }

  // ---- «Farmaci»: la Terapia del telefono, dal PC ----
  // Deciso dal medico: provare dal PC, nel riquadro, quello che fa la Terapia del telefono, ESATTAMENTE come se
  // venisse dal telefono. Lo stesso schermo — le terapie confermate («Letto sul PC alle …», ↻ Rileggi), «＋
  // Farmaco» coi preferiti e la tendina del gestionale, poi dose, unità e via e «Altro», il riepilogo col nome e
  // le allergie, «Conferma per …» — e gli stessi comandi del telefono (terapie, terapiaCerca, terapiaAggiungi col
  // suo numero, terapiaFine), che il service worker riceve per la sua strada di sempre (ponteTerapiaDalPc →
  // ponteRisposta): il paziente controllato, la scheda dietro sulla pagina del paziente, il SUO pulsante
  // «Terapia», riempiTerapia, ogni campo riletto, «inviato» annotato prima del «Conferma» della pagina, e il
  // controllo dopo. Niente iPhone: non serve associato né collegato. Questa scheda non si muove, non si ricarica,
  // non prende il fuoco (la casella lo prende solo se ci clicca il medico; dopo l'invio resta dov'è).
  // Lo stato vive con la pagina (`FARM`, per episodio): il corpo che si chiude e si riapre lo ritrova.
  const FARM_LEGGI_MS = 110e3, FARM_AGGIUNGI_MS = 130e3, FARM_CERCA_MS = 700;   // come il telefono: ATTESA_TERAPIE, ATTESA_TERAPIA, cercaPresto
  let FARM = null;   // { ep, l (l'ultima lettura), legge, errore, tf (il foglio «＋ Farmaco»), tCerca }
  function farmaciStato(ep = TB && TB.ep) {
    if (!FARM || (ep && FARM.ep !== ep)) FARM = { ep, l: null, legge: false, errore: "", tf: null, tCerca: 0 };
    return FARM;
  }
  // un invio in corso (o il suo esito non ancora visto: arrivato col puntatore fuori) tiene aperto il corpo
  const farmaciInvio = () => !!(FARM && FARM.tf && FARM.tf.stato);
  const farmaciTiene = () => !!(FARM && FARM.tf && (FARM.tf.stato || FARM.tf.nuovo));
  // (anche dalle risposte che arrivano dopo, fuori dal giro di tabellaEsami: un errore qui finisce nel Registro, non oltre)
  function farmaciRidisegna() {
    try { if (TB && TB.panel && TB.host.isConnected) tabellaDisegna(TB.panel); }
    catch (e) { try { TB.panel.log(`${now()}  Tabella esami · Farmaci: ${e && e.message}`); } catch { /* niente */ } }
  }
  // Un comando come quello del telefono, al service worker. Niente risposta entro il tempo del telefono (o il
  // service worker sparito a metà: `ask` dà { perso }): «perso» — mai un secondo invio da qui.
  function farmaciChiedi(d, ms) {
    return Promise.race([ask({ t: "ponteTerapiaDalPc", d }), new Promise((r) => setTimeout(() => r({ ok: false, perso: true }), ms))]);
  }
  // il numero della richiesta, come quello del telefono: 12 byte a caso, base64url
  function farmacoRq() {
    const b = crypto.getRandomValues(new Uint8Array(12));
    return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  // il paziente di questa pagina, come lo vede il telefono (pontePazienti: nome, età, posto, allergie, omonimo,
  // episodio precedente), e se è certo (farmaciIncerto)
  function farmaciChi(panel) {
    const ep = String((TB && TB.ep) || "");
    let p = null, grezzo = null;
    try { if (pannelloPonte()) { grezzo = pontePaziente(ep); p = pontePazienti().find((x) => x.ep === ep) || null; } } catch { p = null; }
    const perche = farmaciIncerto({ epPagina: String(param(location.href, "EPISODIO_ID") || ""), epPannello: String(panel.epDiQuesta() || ""), epTabella: ep,
      trovato: !!p && !!grezzo, dimesso: !!(grezzo && grezzo.arch), pagina: !!grezzo && !!ponteUrlPaziente(grezzo), nomePagina: nomeInPagina() || "",
      nomeElenco: (grezzo && grezzo.name) || "", uguale: ugualeTer });
    return { ep, p: perche ? null : p, perche };
  }
  // una lettura nuova (terapieDalPc del telefono): una senza i preferiti tiene quelli di prima
  function farmaciLettura(f, l) {
    if (!l || !Array.isArray(l.righe) || !l.opz || l.ep !== f.ep) return false;
    f.l = { ...l, pref: Array.isArray(l.pref) ? l.pref : (f.l && f.l.pref) || [] };
    try { if (Array.isArray(l.opz.um) && l.opz.um.length && typeof store === "object") store.set(FARM_OPZ, { um: l.opz.um, via: l.opz.via || [], dil: l.opz.dil || [], bisogno: typeof l.opz.bisogno === "string" ? l.opz.bisogno : "" }); } catch { /* niente */ }
    return true;
  }
  // Le voci delle tendine della pagina Terapia (unità, vie, diluizioni: non sono del paziente), per leggere il farmaco
  // scritto senza chiedere niente: quelle della lettura, o le ultime che si conoscono.
  const FARM_OPZ = "terapia.opzioni.v1";
  function farmaciOpz(f) {
    if (f && f.l && f.l.opz && Array.isArray(f.l.opz.um) && f.l.opz.um.length) return f.l.opz;
    try { const o = typeof store === "object" ? store.get(FARM_OPZ, null) : null; if (o && Array.isArray(o.um)) return o; } catch { /* niente */ }
    return (f && f.l && f.l.opz) || { um: [], via: [], dil: [] };
  }
  // il nome da cercare nella tendina: solo il nome (via dose, unità, via e diluizione), e solo col tocco su «Cerca anche…»
  const farmaciNome = (f) => farmacoLibero(f.tf.q, farmaciOpz(f)).nome.replace(/\s+/g, " ").trim();
  // Leggere (caricaTerapie): come il telefono, quando il medico apre «Farmaci» o tocca ↻ Rileggi. Senza un iPhone
  // associato il PC non tiene l'ultima lettura: la scheda dietro apre la pagina Terapia, legge, e si chiude.
  async function farmaciLeggi(panel, auto = false, rileggi = false) {
    tabellaSchedaQui(panel, "farmaci");
    const f = farmaciStato(), chi = farmaciChi(panel);
    if (f.legge || chi.perche) return;
    f.legge = true;
    if (!auto) f.errore = "";
    farmaciRidisegna();
    const r = await farmaciChiedi({ cmd: "terapie", ep: chi.ep, ...(rileggi ? { rileggi: true } : {}), ...(auto ? { auto: true } : {}) }, FARM_LEGGI_MS);
    if (FARM !== f) return;
    f.legge = false;
    if (!(r && r.ok && farmaciLettura(f, r.dati)) && !auto) {
      f.errore = r && r.ok ? "La lettura non è di questo episodio: niente mostrato" : r && r.perso ? "Il PC non ha risposto: riprova" : (r && r.errore) || "Terapie non lette";
    }
    farmaciRidisegna();
  }
  // «＋ Farmaco»: il foglio (apriFarmaco)
  function farmaciNuovo(panel) {
    const f = farmaciStato(), chi = farmaciChi(panel);
    if (chi.perche || !chi.p || chi.p.prec || !f.l) return;
    f.tf = { ep: chi.ep, passo: "scegli", q: "", voci: null, qVoci: "", cerca: "", errVoci: "", v: null, altro: false, rq: "", stato: "", esito: null, copia: "", nuovo: false };
    f.inCima = true;
    farmaciRidisegna();
  }
  // un preferito, o una voce della tendina: poi la dose (scegliFarmaco)
  function farmaciScegli(v) {
    const s = FARM && FARM.tf;
    if (!s || !v || s.stato) return;
    s.v = farmacoScelto(v);
    s.altro = !!(s.v.dil || s.v.freq || s.v.durata || s.v.continua || s.v.bisogno);
    s.passo = "dose"; s.rq = ""; s.esito = null; s.copia = "";
    FARM.inCima = true;
    farmaciRidisegna();
  }
  // Chiudi (e «Fatto»): la scheda della Terapia che il PC teneva per la ricerca non serve più (terapiaFine)
  function farmaciChiudi() {
    const f = FARM;
    if (!f || !f.tf || f.tf.stato) return;
    f.tf = null;
    f.inCima = true;
    clearTimeout(f.tCerca);
    farmaciChiedi({ cmd: "terapiaFine" }, 10e3);
    farmaciRidisegna();
  }
  // Cercare nella tendina della pagina Terapia (cercaFarmaco): la cerca la scheda dietro, come una persona. Dalla
  // 3.98.3 solo a richiesta (il tocco su «Cerca anche nella tendina del gestionale»), mai mentre scrive, e col nome
  // soltanto (dose, unità, via e diluizione tolte); una alla volta, e alla fine l'ultima chiesta.
  async function farmaciCerca() {
    const f = FARM, s = f && f.tf;
    if (!s) return;
    clearTimeout(f.tCerca);
    const q = farmaciNome(f);
    if (s.passo !== "scegli" || q.length < 3 || q.length > 60 || q.toLowerCase() === s.qVoci.toLowerCase()) return;
    if (s.cerca) { s.ancora = true; return; }
    s.cerca = q; s.errVoci = "";
    farmaciRidisegna();
    const r = await farmaciChiedi({ cmd: "terapiaCerca", ep: s.ep, q }, FARM_LEGGI_MS);
    s.cerca = "";
    // (3.98.6) intanto ha cambiato il nome scritto: la risposta di prima non si mostra (né si scrive nella casella)
    if (FARM === f && f.tf === s && farmaciNome(f).toLowerCase() !== q.toLowerCase()) s.errVoci = "";
    else if (r && r.ok) { s.voci = Array.isArray(r.dati && r.dati.voci) ? r.dati.voci : []; s.qVoci = q; }
    else s.errVoci = r && r.perso ? "Il PC non ha risposto" : (r && r.errore) || "Tendina non letta";
    if (FARM !== f || f.tf !== s) return;
    farmaciRidisegna();
    if (s.ancora) { s.ancora = false; farmaciCerca(); }
  }
  // «Conferma per ROSSI M.» (confermaFarmaco): una terapia, una volta. Il numero (rq) resta finché non si sa
  // com'è andata: rimandato, il PC risponde com'è andata e non la rifà. Il paziente si ricontrolla qui, adesso.
  async function farmaciConferma(panel) {
    tabellaSchedaQui(panel, "farmaci");
    const f = farmaciStato(), s = f.tf, l = f.l;
    if (!s || s.ep !== f.ep || !s.v || !l || s.stato || (s.esito && s.esito.tono !== "err")) return;
    if (farmacoTesto(s.v).length < 3) { s.esito = { tono: "err", testo: "Scrivi la descrizione del farmaco (almeno 3 caratteri)" }; return farmaciRidisegna(); }
    const chi = farmaciChi(panel);
    if (chi.perche || !chi.p || chi.p.prec || chi.ep !== s.ep || l.ep !== s.ep) {
      s.esito = { tono: "err", testo: chi.perche || "Episodio precedente: per prescrivere apri quello di oggi." };
      return farmaciRidisegna();
    }
    if (!s.rq) s.rq = farmacoRq();
    const d = farmacoComando(s.ep, s.v, l, s.rq);
    s.stato = "invio"; s.esito = null; s.copia = ""; s.nuovo = false;
    farmaciRidisegna();
    const nomi = await farmaciTracciaInizia(d, chi.p);
    const r = await farmaciChiedi(d, FARM_AGGIUNGI_MS);
    const e = farmaciEsito(r);
    if (r && r.dati) farmaciLettura(f, r.dati);
    farmaciTracciaFine(d.rq, e, nomi);
    s.stato = "";
    s.esito = { tono: e.tono, testo: e.testo };
    if (e.tono === "err") s.rq = "";   // non è partita: un nuovo «Conferma» è una richiesta nuova
    if (FARM !== f || f.tf !== s) return;
    s.nuovo = !!(TB && TB.sovra && TB.scheda === "farmaci");
    farmaciRidisegna();
    if (e.tono === "ok" && !(r.dati && Array.isArray(r.dati.righe))) farmaciLeggi(panel, true);
  }
  // La traccia del giro (85-terapia.js, traccia-sw.js): la apre questa scheda col numero della richiesta, prima
  // dell'invio; i passi della scheda dietro ci finiscono dentro (riempiTerapia, la pagina, «Conferma», il
  // controllo); l'esito lo scrive questa scheda. Mai il nome del paziente. Una traccia che non si scrive non ferma niente.
  async function farmaciTracciaInizia(d, p) {
    try {
      const P = trTer();
      if (!P) return [];
      const nomi = [...P.nomiDa(p.nome || ""), ...P.nomiDa(nomeInPagina() || "")];
      const passo = P.passo("tocco", "il medico preme «Conferma per …» in «Farmaci» (Tabella esami, sulla pagina del paziente): il comando del telefono (terapiaAggiungi), dal PC — la scheda dietro fa il giro",
        { farmaco: d.voce.descr, scritto: d.voce.nuovo ? "a mano: così com'è, senza la tendina" : "dalla tendina o un preferito", dose: farmacoDose(d.voce) || "senza dose", codice: d.voce.codice || "—", visti: d.visti.length }, nomi);
      await Promise.race([ask({ t: "tracciaInizia", tipo: "terapia", id: d.rq, passi: [passo] }), sleep(2000)]);
      return nomi;
    } catch { return []; }
  }
  function farmaciTracciaFine(rq, e, nomi) {
    try {
      const P = trTer();
      if (P) ask({ t: "tracciaFine", tipo: "terapia", id: rq, esito: e.fine, frase: P.pulisci(e.testo, nomi, 300) });
    } catch { /* niente */ }
  }
  // ⧉ Copia il resoconto (solo su un esito non riuscito: fermo, errore, tocca al medico): la traccia, già senza il paziente
  async function farmaciCopia() {
    const s = FARM && FARM.tf;
    if (!s) return;
    const r = await ask({ t: "tracciaTesto", tipo: "terapia" });
    const ok = !!(r && r.ok && r.testo) && await copiaTesto(r.testo);
    s.copia = ok ? "✓ Copiato" : "Resoconto non copiato";
    farmaciRidisegna();
  }
  // le parole del telefono: «Letto sul PC alle 14:32» (ieri, o la data, se non è oggi)
  function farmaciAlle(t) {
    const d = new Date(t), o = new Date(), g = (x) => Math.round(new Date(x.getFullYear(), x.getMonth(), x.getDate()) / 864e5), n = g(d) - g(o);
    return `${n === 0 ? "" : n === -1 ? "ieri " : `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} `}alle ${hhmm(t)}`;
  }
  // le allergie, con le parole del PC (allergieHtml del telefono): in rosso se c'è un testo
  const farmaciAllergie = (p, cl = "tfalle") => (p && p.allergie && typeof p.allergie.t === "string" && p.allergie.t
    ? `<div class="${cl}${p.allergie.k === "ros" ? " ros" : ""}">${esc(p.allergie.t)}</div>` : "");
  const farmaciChiHtml = (p) => `<div class="tfchi">${p.omonimo ? '<span class="tfom">⚠ </span>' : ""}${esc(farmaciChiTesto(p))}</div>`;
  function tabellaFarmaci(panel) {
    tabellaSchedaQui(panel, "farmaci");
    const f = farmaciStato(), chi = farmaciChi(panel), p = chi.p;
    if (!p) return `<div class="tf"><div class="tfno" role="alert">${esc(chi.perche)}</div></div>`;
    return `<div class="tf">${farmaciChiHtml(p)}${farmaciAllergie(p)}${f.tf && f.tf.ep === chi.ep && f.l ? farmaciFoglio(p, f) : farmaciLista(p, f)}</div>`;
  }
  // le terapie confermate, le più recenti in cima (vistaTerapia): una riga ciascuna — farmaco, dose, l'ora
  function farmaciLista(p, f) {
    const l = f.l, ko = f.errore ? `<div class="tfko" role="alert">${esc(f.errore)}</div>` : "";
    if (!l) return f.legge ? `<div class="tfcarica" role="status"><i></i>Leggo sul PC…</div>`
      : `${ko}<div class="tfvuoto"><button type="button" class="tfagg" data-tf="leggi">Tocca per leggere la terapia</button></div>`;
    const vecchia = Date.now() - l.letto > 60 * 60e3;
    const righe = l.righe.map((r, i) => ({ r, i })).sort((a, b) => (Number(b.r.prog) || 0) - (Number(a.r.prog) || 0) || b.i - a.i).map(({ r }) =>
      `<div class="tfter"><span class="tftt"><b>${esc(r.descr)}</b>${farmacoDose(r) ? ` <span>${esc(farmacoDose(r))}</span>` : ""}</span>${r.ora ? `<span class="tfto">${esc(r.ora)}</span>` : ""}</div>`).join("");
    return `${ko}<div class="tfcarta"><div class="tfsezt"><small class="tfletti${vecchia ? " amb" : ""}">Letto sul PC ${esc(farmaciAlle(l.letto))}</small>
        <button type="button" class="tfagg" data-tf="rileggi"${f.legge ? " disabled" : ""}>${f.legge ? "Leggo sul PC…" : "↻ Rileggi"}</button></div>
        ${righe || `<div class="tfvuoto">Nessuna terapia confermata.</div>`}</div>
      ${p.prec ? `<p class="tfpiede">Episodio precedente: per prescrivere apri quello di oggi.</p>` : `<div class="tfcta"><button type="button" class="tfgrande" data-tf="nuovo">＋ Farmaco</button></div>`}`;
  }
  // «＋ Farmaco»: prima il farmaco (i preferiti, poi la tendina del gestionale), poi la dose e il riepilogo
  function farmaciFoglio(p, f) {
    return `<div class="tffoglio" role="group" aria-label="Aggiungi un farmaco">${f.tf.passo === "dose" && f.tf.v ? farmaciDoseHtml(p, f) : farmaciSceltaHtml(f)}</div>`;
  }
  // Il farmaco come lo scrive il medico (3.98.3): la prima riga è il farmaco com'è scritto, subito, senza chiedere
  // niente («Inserisci: FUROSEMIDE 20MG · Dose 20 · Unità mg · Via ev · di serie»); poi i preferiti col suo nome; la
  // tendina del gestionale solo a richiesta, col nome soltanto.
  function farmaciSceltaHtml(f) {
    const s = f.tf;
    return `<div class="tfcapo"><b>Farmaco</b><button type="button" class="tfchiudi" data-tf="chiudi">Chiudi</button></div>
      <input id="tfq" class="tfq" type="search" autocomplete="off" spellcheck="false" placeholder="es. furosemide 20 mg ev" aria-label="Scrivi il farmaco" value="${esc(s.q)}">
      <div id="tfsotto">${farmaciSottoHtml(f)}</div>`;
  }
  // (3.98.6) quello che sta sotto la casella: rifatto da solo mentre si scrive (farmaciAnteprima, una volta per
  // fotogramma), la casella resta quella. Il testo scritto non si tocca: si normalizza la copia per leggerlo.
  function farmaciSottoHtml(f) {
    const s = f.tf, qq = s.q.replace(/\s+/g, " ").trim(), q = qq.toLowerCase(), x = farmacoLibero(qq, farmaciOpz(f)), nome = x.nome.replace(/\s+/g, " ").trim(), nb = nome.toLowerCase();
    const pref = (f.l.pref || []).map((v, i) => ({ v, i })).filter(({ v }) => !q || v.descr.toLowerCase().includes(q) || (nb.length >= 3 && v.descr.toLowerCase().includes(nb))).slice(0, 30);
    const voce = (dati, b, sotto) => `<button type="button" class="tfvoce" ${dati}><b>${esc(b)}</b>${sotto ? `<span>${esc(sotto)}</span>` : ""}</button>`;
    // due voci con la stessa scritta: da qui non si scelgono, come dal telefono (le sceglie il medico nella pagina)
    const conta = new Map();
    for (const t of s.voci || []) conta.set(t.toLowerCase(), (conta.get(t.toLowerCase()) || 0) + 1);
    const voci = [...new Set(s.voci || [])].map((t) => conta.get(t.toLowerCase()) > 1
      ? `<div class="tfvoce no"><b>${esc(t)}</b><span>Più voci uguali nella tendina: si sceglie sul PC</span></div>`
      : voce(`data-tf="voce" data-t="${esc(t)}"`, t, "")).join("");
    const tendina = s.cerca ? `<div class="tfcarica" role="status"><i></i>Cerco nella tendina…</div>`
      : s.errVoci ? `<div class="tfvuoto">${esc(s.errVoci)}</div>`
      : s.voci && s.qVoci ? (voci ? `<div class="tfcarta">${voci}</div>` : `<div class="tfvuoto">Niente nella tendina per «${esc(s.qVoci)}».</div>`) : "";
    const ins = x.descr.length >= 3 ? `<div class="tfcarta"><button type="button" class="tfvoce tfins" data-tf="libero"><b>Inserisci: ${esc(x.descr)}</b>
      <span class="tfchips">${farmacoChips(x).map(([k, val]) => `<i>${esc(k)} <b>${esc(val)}</b></i>`).join("")}</span></button></div>` : "";
    const cerca = nome.length >= 3 && nome.length <= 60 && !s.cerca && nb !== s.qVoci.toLowerCase()
      ? `<button type="button" class="tflink" data-tf="cerca">Cerca anche nella tendina del gestionale: «${esc(nome)}»</button>` : "";
    return `${ins || (pref.length ? "" : `<div class="tfvuoto">Scrivi il farmaco come va nella terapia: lo inserisco così, senza la tendina.</div>`)}
      ${pref.length ? `<div class="tflbl">Preferiti</div><div class="tfcarta">${pref.map(({ v, i }) => voce(`data-tf="pref" data-i="${i}"`, v.descr, farmacoDose(v) || "senza dose")).join("")}</div>` : ""}
      ${tendina ? `<div class="tflbl">Tendina del gestionale</div>${tendina}` : ""}${cerca}`;
  }
  const farmaciOpzioni = (lista, x, vuota) => `<option value="">${vuota}</option>` + (lista || []).map((o, i) => `<option value="${i}"${x && x.v === o.v ? " selected" : ""}>${esc(o.t)}</option>`).join("");
  function farmaciDoseHtml(p, f) {
    const s = f.tf, v = s.v, l = f.l, chiuso = !!s.stato || !!(s.esito && s.esito.tono !== "err"), dis = chiuso ? " disabled" : "";
    // (i testi chiusi restano campi in sola lettura, non spenti: il fuoco che il medico ci aveva lasciato non se ne va)
    const sola = chiuso ? ' readonly aria-disabled="true"' : "";
    const altro = s.altro ? `<label class="tfc"><span>Diluizione</span><select id="tfdil"${dis}>${farmaciOpzioni(l.opz.dil, v.dil, "—")}</select></label>
      <label class="tfc"><span>Frequenza</span><input id="tffreq" inputmode="numeric" maxlength="4" autocomplete="off" value="${esc(v.freq)}"${sola}></label>
      <label class="tfc"><span>Durata</span><input id="tfdur" inputmode="numeric" maxlength="1" autocomplete="off" value="${esc(v.durata)}"${sola}></label>
      <label class="tfc sp"><span>Continua</span><input id="tfcont" type="checkbox"${v.continua ? " checked" : ""}${dis}></label>
      <label class="tfc sp"><span>Al bisogno</span><input id="tfbis" type="checkbox"${v.bisogno ? " checked" : ""}${dis}></label>`
      : chiuso ? "" : `<button type="button" class="tfpiu" data-tf="altro">Altro: diluizione, frequenza, durata…</button>`;
    // (mentre il PC lavora, e dopo, niente da cambiare: né «‹ Farmaco» né «Altro»; e il foglio non si chiude a metà)
    return `<div class="tfcapo">${chiuso ? "<span></span>" : `<button type="button" class="tfchiudi" data-tf="scegli">‹ Farmaco</button>`}<button type="button" class="tfchiudi" data-tf="chiudi"${s.stato ? " disabled" : ""}>Chiudi</button></div>
      ${v.nuovo ? `<div class="tfcarta"><label class="tfc tfdescr"><span>Descrizione</span><input id="tfdescr" maxlength="200" autocomplete="off" spellcheck="false" value="${esc(v.descr)}"${sola}></label></div>`
        : `<div class="tfnome">${esc(v.descr)}</div>`}
      <div class="tfcarta tfdose"><label class="tfc"><span>Dose</span><input id="tfqta" inputmode="decimal" maxlength="10" autocomplete="off" value="${esc(v.qta)}"${sola}></label>
        <label class="tfc"><span>Unità</span><select id="tfum"${dis}>${farmaciOpzioni(l.opz.um, v.um, "—")}</select></label>
        <label class="tfc"><span>Via</span><select id="tfvia"${dis}>${farmaciOpzioni(l.opz.via, v.via, "—")}</select></label>${v.viaSerie ? `<div class="tfserie">Via di serie: EV (non l'hai scritta). Cambiala qui se serve.</div>` : ""}${altro}</div>
      ${farmaciRiepilogo(p, f)}`;
  }
  // il riepilogo, l'esito (in corso · fatto · fermo col perché · tocca al medico) e il bottone (riepilogoHtml)
  function farmaciRiepilogo(p, f) {
    const s = f.tf, v = s.v, e = s.esito;
    const stato = s.stato ? `<div class="tfesito run" role="status"><i></i><span>In corso: il PC apre la pagina Terapia in una scheda dietro e preme «Conferma»</span></div>`
      : e ? `<div class="tfesito ${e.tono}" role="${e.tono === "ok" ? "status" : "alert"}">${e.tono === "ok" ? "✓ " : ""}${esc(e.testo)}</div>` : "";
    // (lo stesso id in ogni stato, e mentre parte aria-disabled, non disabled: chi ci era col fuoco, da tastiera, ci resta)
    const bottoni = s.stato ? `<button type="button" id="tfvai" class="tfgrande" aria-disabled="true">Confermo sul PC…</button>`
      : e && e.tono === "ok" ? `<button type="button" id="tfvai" class="tfgrande" data-tf="fatto">Fatto</button>`
      : e && e.tono === "warn" ? `<button type="button" id="tfvai" class="tfgrande quiet" data-tf="rileggiT">↻ Rileggi la Terapia</button>`
      : `<button type="button" id="tfvai" class="tfgrande" data-tf="conferma">Conferma per ${p.omonimo ? "⚠ " : ""}${esc(p.breve || p.nome)}</button>`;
    // «⧉ Copia il resoconto» solo quando non è andata liscia: fermo, errore, o tocca al medico — come la striscia della Terapia
    const copia = e && e.tono !== "ok" && !s.stato && trTer() ? `<button type="button" class="tfcopia" data-tf="copia">${esc(s.copia || "⧉ Copia il resoconto")}</button>` : "";
    // (campo per campo, quello che va nella riga: la descrizione com'è scritta, e il divario con dose e unità, detto e basta)
    const div = farmacoDivario(v, farmaciOpz(f));
    return `<div class="tfriep"><div class="tflbl">Riepilogo</div><div class="tfcarta">${farmaciChiHtml(p)}
      <dl class="tfcampi">${farmacoCampi(v).map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}${k === "Via" && v.viaSerie ? " <i>· di serie</i>" : ""}</dd>`).join("")}</dl>
      ${v.nuovo ? `<p class="tfnota">Scritto a mano: la descrizione va nella riga così, senza la tendina.</p>` : ""}${div ? `<p class="tfnota">${esc(div)}</p>` : ""}${farmaciAllergie(p, "tfall")}</div>
      ${stato}${bottoni}${copia}${e && e.tono !== "err" ? "" : `<p class="tfpiede">Il PC preme «Conferma» nella pagina Terapia del gestionale.</p>`}</div>`;
  }
  // i gesti del medico nella scheda «Farmaci» (dal clic della Tabella)
  function farmaciAzione(panel, el) {
    tabellaSchedaQui(panel, "farmaci");
    const a = el.getAttribute("data-tf"), f = farmaciStato();
    if (a === "leggi") return farmaciLeggi(panel);
    if (a === "rileggi") return farmaciLeggi(panel, false, true);
    if (a === "nuovo") return farmaciNuovo(panel);
    if (a === "chiudi" || a === "fatto") return farmaciChiudi();
    if (a === "pref") return farmaciScegli(((f.l && f.l.pref) || [])[Number(el.getAttribute("data-i"))]);
    if (a === "voce") return farmaciScegli({ descr: el.getAttribute("data-t") || "" });
    if (a === "libero") { const x = f.tf && farmacoLibero(f.tf.q, farmaciOpz(f)); return x && x.descr.length >= 3 ? farmaciScegli(farmacoDaLibero(x)) : undefined; }
    if (a === "cerca") return farmaciCerca();
    if (a === "scegli") { if (f.tf && !f.tf.stato) { f.tf.passo = "scegli"; f.tf.esito = null; f.inCima = true; farmaciRidisegna(); } return; }
    if (a === "altro") { if (f.tf) { f.tf.altro = true; farmaciRidisegna(); } return; }
    if (a === "conferma") return farmaciConferma(panel);
    // (non si sa com'è andata: via il foglio, e la Terapia riletta)
    if (a === "rileggiT") { if (f.tf && !f.tf.stato) f.tf = null; return farmaciLeggi(panel, false, true); }
    if (a === "copia") return farmaciCopia();
  }
  // quello che il medico scrive: la casella (la ricerca, da 3 lettere) e la dose (le spunte e le tendine al loro «change»)
  const FARM_CAMPI = { tfqta: "qta", tffreq: "freq", tfdur: "durata", tfum: "um", tfvia: "via", tfdil: "dil", tfcont: "continua", tfbis: "bisogno", tfdescr: "descr" };
  function farmaciScrive(e) {
    const t = e.target, f = FARM, s = f && f.tf;
    if (!s || !TB || TB.scheda !== "farmaci" || !t || !t.id) return;
    if (t.id === "tfq") {
      if (e.type !== "input") return;
      // (3.98.6) un tasto: il testo, e basta; la riga «Inserisci: …» e i preferiti al prossimo fotogramma (farmaciAnteprima)
      s.q = t.value;
      farmaciAnteprima();
      return;
    }
    const k = FARM_CAMPI[t.id];
    if (!k || !s.v || s.stato || (s.esito && s.esito.tono !== "err") || (t.type === "checkbox" || t.tagName === "SELECT") !== (e.type === "change")) return;
    if (t.type === "checkbox") s.v[k] = t.checked;
    else if (t.tagName === "SELECT") s.v[k] = (t.value !== "" && f.l && f.l.opz[k][Number(t.value)]) || null;
    else s.v[k] = t.value;
    if (k === "via") delete s.v.viaSerie;   // (scelta da lui: non è più di serie)
    if (s.esito && s.esito.tono === "err") s.esito = null;
    // (3.98.6) scrivendo la dose (una casella di testo): solo il riepilogo, al prossimo fotogramma; una tendina o una spunta: tutto
    if (e.type === "input") farmaciRiepPresto(); else farmaciRidisegna();
  }
  // la riga «Inserisci», i preferiti e la tendina sotto la casella del farmaco (le voci cercate valgono per il loro nome)
  const farmaciAnteprima = perFotogramma(() => {
    const f = FARM, s = f && f.tf;
    if (!s || !TB || TB.scheda !== "farmaci" || s.passo !== "scegli") return;
    if (farmaciNome(f).toLowerCase() !== s.qVoci.toLowerCase()) Object.assign(s, { voci: null, qVoci: "", errVoci: "" });
    const el = TB.root.getElementById("tfsotto");
    if (el) el.innerHTML = farmaciSottoHtml(f);
  });
  // il riepilogo della dose, rifatto da solo mentre si scrive (le caselle restano quelle)
  const farmaciRiepPresto = perFotogramma(() => {
    const f = FARM, s = f && f.tf, el = TB && TB.root.querySelector(".tfriep");
    if (!s || !s.v || !el || TB.scheda !== "farmaci") return;
    const p = farmaciChi(TB.panel).p;
    if (!p) return farmaciRidisegna();
    const t = document.createElement("template");
    t.innerHTML = farmaciRiepilogo(p, f);
    if (t.content.firstElementChild) el.replaceWith(t.content.firstElementChild);
  });

  // In fondo a ogni render() del pannello: monta, aggiorna o toglie.
  function tabellaEsami(panel) {
    try {
      if (!tabellaAccesa() || extPersa()) return tabellaTogli();
      const perche = tabellaPerche(panel);
      if (perche) {
        // (accesa, sulla pagina di un paziente — o una pagina di un episodio che non riconosco, PsoEpisodio…: perché qui
        // no; le altre pagine non sono notizie)
        if (panel && (panel.pageType === "patient" || /^PsoEpisodio/.test(param(location.href, "MVPG") || "")) && !LAVORO && !PONTE_VALORI) tabellaDice(panel, `non la metto: ${perche}`);
        return tabellaTogli();
      }
      const ep = panel.epLettura();
      if (TB && (TB.ep !== ep || !TB.host.isConnected)) tabellaTogli();
      const ricordata = Number(tabStore.get(TAB_ALT + ep, 0)) || 0;
      // la prima volta su questo episodio si aspetta la memoria (un attimo): la
      // misura sarà quella dei dati veri, non di una tabella ancora vuota
      if (!TB && !panel._tabPronta && !ricordata) return;
      if (!TB) {
        const p = puntoTabella(document);
        if (!p.dopo) return tabellaDice(panel, `non la metto: ${p.motivo}`);
        const host = document.createElement("div");
        host.id = TAB_ID;
        host.setAttribute("data-psassist", "tabella");
        // (sopra il diario: il corpo sovrapposto ci galleggia sopra — sotto la pill del pannello)
        host.style.cssText = "display:block;margin:0;padding:0;border:0;position:relative;z-index:2147483000";
        const root = host.attachShadow({ mode: "open" });
        root.innerHTML = `<style>${COLORS}${TAB_CSS}</style><div class="tb"><div class="tbbar"></div><div class="tbpan" id="tbpan" hidden>`
          + `<div class="tbtesta"></div><div class="tbcorpo" id="tbcorpo"><div class="tbin"></div></div></div></div>`;
        TB = { host, root, box: root.querySelector(".tb"), bar: root.querySelector(".tbbar"), pan: root.querySelector(".tbpan"), testaEl: root.querySelector(".tbtesta"),
          corpo: root.querySelector(".tbcorpo"), inn: root.querySelector(".tbin"), panel,
          ep, h: 0, html: "", barra: "", testa: "", espansi: new Set(), cresci: false, carica: false, esito: "",
          scheda: "esami",
          // il passaggio: aperto sovrapposto? (verso: sopra/sotto, deciso all'apertura); i due tempi; il blocco dopo una chiusura
          sovra: false, verso: null, suggerisci: false, tAp: 0, tCh: 0, blocco: false, fuoriDa: null };   // (si parte sempre dagli Esiti: le Richieste sono un'azione, non uno stato da ricordare)
        tabellaLega(panel);
        p.dopo.parentNode.insertBefore(host, p.dopo);
        tabellaDice(panel, `montata — ${tabellaMontataNota(panel)} · ${p.via}`);
        if (typeof ResizeObserver === "function") { try { new ResizeObserver(() => tabellaAdatta()).observe(TB.bar); } catch { /* niente */ } }
      }
      tabellaDisegna(panel);
    } catch (e) {
      try { panel.log(`${now()}  Tabella esami: ${e && e.message}`); } catch { /* niente */ }
    }
  }

  function tabellaTetto() { return Math.max(TAB_MIN_PX, Math.min(TAB_TETTO_PX, innerHeight - TAB_TETTO_MARGINE)); }

  function tabellaDisegna(panel, { misura: misura0 = false } = {}) {
    let misura = misura0;
    TB.panel = panel;
    const fissa = tabellaFissa();
    if (fissa && TB.sovra) { TB.sovra = false; TB.verso = null; }   // (tenuta aperta: il passaggio non fa niente)
    const su = fissa || TB.sovra;
    const m = tabellaModello(panel);
    const barra = tabellaBarra(panel, m, su);
    if (barra !== TB.barra) { TB.bar.innerHTML = barra; TB.barra = barra; tabellaAdatta(); }
    TB.box.classList.toggle("fissa", fissa);
    TB.box.classList.toggle("sovra", !!TB.sovra);
    TB.box.classList.toggle("corposu", su);
    if (!su) { TB.pan.hidden = true; TB.box.classList.remove("su"); if (misura) TB.h = 0; return; }
    TB.pan.hidden = false;
    if (!tabellaSchede(panel).includes(TB.scheda)) TB.scheda = "esami";   // (una scheda che qui non c'è: si torna agli Esami)
    const testa = tabellaTesta(panel, fissa);
    if (testa !== TB.testa) { TB.testaEl.innerHTML = testa; TB.testa = testa; }
    const rich = TB.scheda === "richieste", farm = TB.scheda === "farmaci";
    const esami = tabellaCorpo(panel, m);
    TB.corpo.classList.toggle("rq", rich);
    TB.corpo.classList.toggle("tfcorpo", farm);
    const html = rich ? tabellaRichieste(panel) : farm ? tabellaFarmaci(panel) : esami;
    const nuovo = html !== TB.html;
    if (nuovo) {
      // (il fuoco, se l'ha messo il medico nella nostra casella, resta lì; lo scorrimento pure)
      // (in «Farmaci» anche le tendine e le spunte della dose: il medico ci sta scrivendo)
      const a = TB.root.activeElement, fid = a && a.id && (farm ? /^(INPUT|TEXTAREA|SELECT|BUTTON)$/ : /^(INPUT|TEXTAREA)$/).test(a.tagName) ? a.id : "";
      let sel = null;
      try { sel = fid && typeof a.selectionStart === "number" ? [a.selectionStart, a.selectionEnd] : null; } catch { sel = null; }
      const sc = TB.corpo.scrollTop, mz = TB.inn.querySelector(".tbrqmezzo"), scm = mz ? mz.scrollTop : 0;
      // (3.98.6) la casella dove il medico scrive resta lo STESSO elemento: si rifà quello che le sta intorno
      // (rifaiTenendo) — né il fuoco, né il cursore, né il testo si toccano. Gli ascolti di «Farmaci» stanno sulla
      // radice; quelli delle Richieste li lega legaRichieste, una volta sola per la casella tenuta.
      const tenuta = !!fid && eTesto(a) && rifaiTenendo(TB.inn, html, a);
      if (!tenuta) TB.inn.innerHTML = html;
      TB.html = html;
      // il passaggio del mouse della Compatta (data-spiega) qui è il title di sempre
      for (const el of TB.inn.querySelectorAll("[data-spiega]:not([title])")) el.setAttribute("title", el.getAttribute("data-spiega"));
      TB.corpo.scrollTop = farm && FARM && FARM.inCima ? 0 : sc;
      if (farm && FARM) FARM.inCima = false;
      if (rich) {
        const mz2 = TB.inn.querySelector(".tbrqmezzo");
        if (mz2) mz2.scrollTop = scm;
        panel.legaRichieste(TB.root, { pannello: false });   // gli stessi gesti del pannello, sulla stessa selezione
        tabellaBlocca(panel);
        const f = fid && !tenuta ? TB.root.getElementById(fid) : null;
        if (f) { f.focus({ preventScroll: true }); try { f.setSelectionRange(sel[0], sel[1]); } catch { /* niente */ } }
      } else if (farm && fid && !tenuta) {
        const f = TB.root.getElementById(fid);
        if (f && !f.disabled) { f.focus({ preventScroll: true }); try { if (sel) f.setSelectionRange(sel[0], sel[1]); } catch { /* niente */ } }
      }
    } else if (rich) tabellaBlocca(panel);
    // L'altezza: al primo disegno (e a ogni clic del medico) quella degli Esiti, poi ferma; le Richieste
    // hanno il loro minimo, e il riquadro tiene il più alto dei due: cambiare scheda non la cambia.
    // (`cresci`: dopo un «↻ Rileggi» del medico, finché la sua lettura porta dati)
    if (!TB.h || misura || (TB.cresci && nuovo && !rich)) {
      const k = TAB_ALT + TB.ep;
      const ricordata = Math.max(Number(tabStore.get(k, 0)) || 0, TB.h || 0);
      TB.h = altezzaIniziale({ naturale: tabellaMisura(esami), ricordata, conDati: !m.vuoto, inArrivo: m.inArrivo, tetto: tabellaTetto() });
      tabStore.set(k, TB.h);
    }
    const hFissa = Math.max(TB.h, Math.min(TAB_RICH_MIN, tabellaTetto()));
    if (fissa) { TB.box.classList.remove("su"); TB.corpo.style.height = hFissa + "px"; return; }
    // sovrapposto: più basso (min(560, innerHeight − 200)), sotto la barra o sopra, mai fuori dallo schermo
    // (il verso si decide all'apertura e non cambia finché resta aperto; l'altezza sta sempre nello schermo)
    const r = TB.box.getBoundingClientRect(), testaH = (TB.testaEl.offsetHeight || 40) + 2;
    const sotto = innerHeight - r.bottom - 8, sopra = r.top - 8, h0 = Math.min(hFissa, TAB_SOVRA_PX, innerHeight - TAB_SOVRA_MARGINE);
    if (TB.verso == null) TB.verso = versoSovra({ h: h0, sotto, sopra, testa: testaH, minimo: TAB_MIN_PX }).su ? "su" : "giu";
    TB.box.classList.toggle("su", TB.verso === "su");
    TB.corpo.style.height = Math.round(Math.max(TAB_MIN_PX, Math.min(h0, (TB.verso === "su" ? sopra : sotto) - testaH))) + "px";
    tabellaRivedi();
  }
  // l'altezza naturale degli Esiti, misurata fuori vista (anche mentre si mostrano le Richieste)
  function tabellaMisura(html) {
    const m = document.createElement("div");
    m.className = "tbin tbmisura";
    m.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:${TB.corpo.clientWidth || TB.box.clientWidth}px`;
    m.innerHTML = html;
    TB.box.appendChild(m);
    const h = Math.ceil(m.getBoundingClientRect().height);
    m.remove();
    return h;
  }

  function tabellaLega(panel) {
    const r = TB.root;
    // Un clic qui non sposta il fuoco: chi scriveva nella pagina continua a scrivere. Sui comandi il
    // mousedown non lo sposta; su una zona qualunque (un titolo, il vuoto) il browser lo porterebbe a BODY
    // e il tasto dopo si perderebbe: al mousedown si ricorda il campo della pagina (e la sua selezione), al
    // click — se non si stava selezionando del testo — ci si torna. La casella delle Richieste è l'eccezione.
    let campoPagina = null;
    r.addEventListener("mousedown", (e) => {
      const t = e.target;
      if (t.closest && t.closest("input, textarea, select")) { campoPagina = null; return; }
      const a = document.activeElement;
      campoPagina = a && a !== document.body && a !== document.documentElement && a !== TB.host && a.id !== "psassist-host"
        ? { el: a, da: typeof a.selectionStart === "number" ? a.selectionStart : null, a: typeof a.selectionEnd === "number" ? a.selectionEnd : null } : null;
      if (t.closest && t.closest("button, .tbref, .selitem, .chip, .opt")) e.preventDefault();
    }, true);
    r.addEventListener("click", () => {
      const c = campoPagina;
      campoPagina = null;
      if (!c || !c.el.isConnected || document.activeElement === c.el) return;
      if (String(document.getSelection?.() || "") || String(r.getSelection?.() || "")) return;
      const nostro = TB && TB.root.activeElement;
      if (nostro && /^(INPUT|TEXTAREA|SELECT)$/.test(nostro.tagName)) return;   // (il medico è nella nostra casella)
      c.el.focus({ preventScroll: true });
      try { if (c.da != null) c.el.setSelectionRange(c.da, c.a); } catch { /* niente */ }
    });
    // i tasti premuti qui restano qui: mai un Invio o una scorciatoia che arriva al gestionale
    for (const t of ["keydown", "keypress", "keyup"]) r.addEventListener(t, (e) => e.stopPropagation());
    // Invio (o spazio) su un referto che si apre: come il clic
    r.addEventListener("keydown", (e) => {
      const rf = (e.key === "Enter" || e.key === " ") && e.target.closest ? e.target.closest(".tbref.leggibile[data-tbref]") : null;
      if (!rf || !TB) return;
      e.preventDefault();
      const id = rf.getAttribute("data-tbref");
      if (TB.espansi.has(id)) TB.espansi.delete(id); else TB.espansi.add(id);
      tabellaDisegna(panel);
      TB.root.querySelector(`.tbref[data-tbref="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    });
    // La tastiera: il Tab che arriva sul bottone non apre niente; Invio o ↓ aprono il corpo sovrapposto
    // (Invio, aperto, lo richiude); Esc lo chiude da qualunque punto della Tabella. Tenuta aperta, Invio
    // è il clic di sempre (Riduci).
    r.addEventListener("keydown", (e) => {
      if (!TB) return;
      if (e.key === "Escape" && TB.sovra) {
        e.preventDefault();
        if (farmaciInvio()) return;   // (una terapia che parte: il corpo resta aperto finché non si sa com'è andata)
        const dentro = !!TB.root.activeElement;
        tabellaChiudiSovra();
        if (dentro) TB.root.getElementById("tbtog")?.focus({ preventScroll: true });
        return;
      }
      if (!e.target.closest || !e.target.closest("#tbtog") || tabellaFissa() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowDown" || e.key === "Enter") {
        e.preventDefault();
        if (!TB.sovra) tabellaApriSovra(panel, { come: "tasto" });
        else if (e.key === "Enter") tabellaChiudiSovra();
      }
    });
    // il fuoco esce dalla Tabella (Tab oltre, o un clic nella pagina): il corpo sovrapposto si chiude, se il puntatore non è lì
    r.addEventListener("focusout", (e) => {
      if (!TB || !TB.sovra || (e.relatedTarget && TB.root.contains(e.relatedTarget))) return;
      setTimeout(() => { if (TB && TB.sovra && !TB.root.activeElement && !tabellaPuntoDentro() && !tabellaTrattiene()) tabellaChiudiSovra(); }, 0);
    });
    // «Farmaci»: la casella e la dose; Invio nella casella non cerca e non invia niente (la tendina: solo col suo tocco)
    r.addEventListener("input", farmaciScrive);
    r.addEventListener("change", farmaciScrive);
    r.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !e.target || e.target.id !== "tfq") return;
      e.preventDefault();
    });
    // Ctrl+Invio nelle Richieste: la Conferma, come nel pannello (spenta, niente)
    r.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || !TB || TB.scheda !== "richieste") return;
      const b = r.querySelector("#goconfirm");
      e.preventDefault();
      if (b && !b.disabled) b.click();
    });
    r.addEventListener("click", (e) => {
      if (extPersa() || !TB) return;
      const t = e.target;
      // il clic sul bottone (o «📌 Tieni aperta» / «Riduci»): tenuta aperta dentro la pagina, o di nuovo ridotta
      if (t.closest("#tbtog, #tbfissa")) {
        const fissa = !tabellaFissa();
        store.set(TAB_FISSA, fissa);
        clearTimeout(TB.tAp); clearTimeout(TB.tCh); TB.tAp = TB.tCh = 0;
        TB.sovra = false; TB.verso = null;
        // (ridotta col puntatore ancora lì: non si riapre finché non esce)
        if (!fissa) { TB.blocco = true; TB.fuoriDa = null; }
        return tabellaDisegna(panel, { misura: true });
      }
      // «+N»: apre il corpo (i valori ci sono tutti)
      if (t.closest("#tbpiu")) { if (!tabellaFissa() && !TB.sovra) tabellaApriSovra(panel, { come: "piu" }); return; }
      if (t.closest("#tbcar")) return tabellaCarica(panel);
      if (t.closest("[data-tbrefcar]")) return tabellaCaricaReferti(panel);
      if (t.closest("[data-tbmanca]")) return tabellaLeggiMancanti(panel);
      // le schede: Esami | Richieste | Farmaci (l'altezza non cambia). Aprire «Farmaci» è il tocco sulla scheda
      // Terapia del telefono: si legge (la prima volta; poi da sé, senza errori) — non col foglio «＋ Farmaco» aperto
      const tab = t.closest("[data-tbtab]");
      if (tab) {
        const k = tab.getAttribute("data-tbtab");
        if (!tabellaSchede(panel).includes(k)) { try { tabellaSchedaQui(panel, k); } catch { /* detto nel Registro */ } return; }
        if (k !== TB.scheda) {
          TB.scheda = k;
          tabellaDisegna(panel);
          if (k === "farmaci") { const f = farmaciStato(); if (!f.tf) farmaciLeggi(panel, !!f.l); }
        }
        return;
      }
      // «Farmaci»: leggere, «＋ Farmaco», un preferito o una voce, «Conferma per …»
      const tf = t.closest("[data-tf]");
      if (tf) { if (!tf.disabled) farmaciAzione(panel, tf); return; }
      // la riga dell'ordine: «Stampa» (le etichette pronte: un tocco, è il medico che vuole il dialogo) e «Apri il carrello»
      const az = t.closest("[data-tbord]");
      if (az && INFERMERIA) return;   // (nella build Infermeria non c'è nessun ordine: niente da stampare né da aprire)
      if (az) {
        const id = az.getAttribute("data-id"), o = (panel.ordini || []).find((x) => x.id === id);
        if (az.getAttribute("data-tbord") === "stampa") ask({ t: "ordineStampaQui", id });
        else if (o) panel.ordineCarrello(o);
        return;
      }
      const ap = t.closest("[data-tbapri]");
      if (ap) { e.stopPropagation(); return tabellaApri(panel, ap.getAttribute("data-tbapri")); }
      const rf = t.closest(".tbref.leggibile[data-tbref]");
      if (rf && !String(getSelection?.() || "")) {
        const id = rf.getAttribute("data-tbref");
        if (TB.espansi.has(id)) TB.espansi.delete(id); else TB.espansi.add(id);
        tabellaDisegna(panel);
      }
    });
  }

  // ---- la riga dei fuori norma: le voci che ci stanno intere, poi «+N»
  function tabellaAdatta() {
    const f = TB && TB.bar.querySelector(".tbfuori:not(.tbnessuno)");
    if (!f) return;
    const voci = [...f.querySelectorAll(".tbfv")], piu = f.querySelector(".tbpiu");
    for (const v of voci) v.hidden = false;
    piu.hidden = true;
    if (f.scrollWidth <= f.clientWidth + 0.5) return;
    piu.hidden = false;
    piu.textContent = "+" + voci.length;
    const k = quanteVoci(voci.map((v) => v.getBoundingClientRect().width), f.clientWidth, piu.getBoundingClientRect().width + 6);
    voci.forEach((v, i) => { v.hidden = i >= k; });
    piu.textContent = "+" + (voci.length - k);
  }

  // ---- il passaggio del mouse
  // Si apre se il puntatore resta fermo (sotto ~0,1 px/ms) 400 ms sul bottone o sulla riga dei fuori norma —
  // mai senza un movimento vero (≥ 3 px) dopo il caricamento o uno scorrimento (il gestionale ricarica a ogni
  // salvataggio: la barra può finire sotto un mouse fermo), mai entro 1,5 s da un tasto, mai col tasto del
  // mouse premuto, mai subito dopo una chiusura (prima il puntatore esce del tutto e resta fuori 500 ms).
  // Si chiude se il puntatore resta fuori da barra e corpo (12 px di tolleranza) 300 ms — non col fuoco
  // dentro, una richiesta in corso o del testo selezionato —, con un clic fuori (il clic arriva alla pagina),
  // con Esc, o se la barra esce dallo schermo. La rotella scorre il corpo e a fine corsa la pagina.
  const tabPunto = { x: -1, y: -1, t: 0, ancora: null, vero: false, tasti: 0, tasto: 0 };
  const rettangoloDentro = (el, x, y, pad = 0) => {
    if (!el || el.hidden) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
  };
  const tabellaZona = (x, y) => !!TB && (rettangoloDentro(TB.root.getElementById("tbtog"), x, y) || rettangoloDentro(TB.root.getElementById("tbfuori"), x, y));
  // dentro barra + corpo, con la tolleranza (fra i due nessuno spazio vuoto)
  const tabellaPuntoDentro = (x = tabPunto.x, y = tabPunto.y) => !!TB && (rettangoloDentro(TB.bar, x, y, TAB_TOLLERA_PX) || (TB.sovra && rettangoloDentro(TB.pan, x, y, TAB_TOLLERA_PX)));
  // le eccezioni alla chiusura: il fuoco dentro (il medico scrive), una richiesta in corso, una terapia che parte da
  // «Farmaci» (o il suo esito, finché il puntatore non ci è tornato sopra), del testo selezionato nella Tabella
  function tabellaTrattiene() {
    if (!TB) return false;
    if (farmaciTiene()) return true;
    if (TB.root.activeElement) return true;
    const p = TB.panel;
    if (p && (p.runState === "running" || p._delegando)) return true;
    const ep = String((p && p.epDiQuesta && p.epDiQuesta()) || "");
    if (p && (p.ordini || []).some((o) => String(o.ep || "") === ep && ["coda", "avvio", "corre", "stampo"].includes(o.stato) && Date.now() - (o.agg || o.ts || 0) < 120e3)) return true;
    const sel = typeof TB.root.getSelection === "function" ? TB.root.getSelection() : document.getSelection();
    return !!(sel && String(sel) && sel.anchorNode && TB.root.contains(sel.anchorNode));
  }
  function tabellaApriSovra(panel, { come = "passaggio" } = {}) {
    if (!TB || TB.sovra || tabellaFissa()) return;
    clearTimeout(TB.tAp); clearTimeout(TB.tCh); TB.tAp = TB.tCh = 0;
    TB.sovra = true; TB.verso = null;
    // il suggerimento: le prime 3 volte che si apre al passaggio (contate su questo PC)
    const n = Number(store.get(TAB_SUGG, 0)) || 0;
    TB.suggerisci = come === "passaggio" && n < 3;
    if (come === "passaggio") store.set(TAB_SUGG, n + 1);
    tabellaDisegna(panel);
  }
  function tabellaChiudiSovra() {
    if (!TB || !TB.sovra) return;
    clearTimeout(TB.tAp); clearTimeout(TB.tCh); TB.tAp = TB.tCh = 0;
    TB.sovra = false; TB.verso = null;
    TB.blocco = true;
    TB.fuoriDa = tabPunto.t && !rettangoloDentro(TB.bar, tabPunto.x, tabPunto.y, TAB_TOLLERA_PX) ? Date.now() : null;
    tabellaDisegna(TB.panel);
  }
  // fuori da 300 ms: si chiude, se niente lo trattiene (se no ci si riprova al prossimo movimento o disegno)
  function tabellaArmaChiusura() {
    if (!TB || !TB.sovra || TB.tCh) return;
    TB.tCh = setTimeout(() => {
      TB && (TB.tCh = 0);
      if (!TB || !TB.sovra || tabellaPuntoDentro() || tabellaTrattiene()) return;
      tabellaChiudiSovra();
    }, TAB_FUORI_MS);
  }
  // dopo un disegno (un ordine finito, il fuoco uscito…): se il puntatore era fuori, si riprova a chiudere
  function tabellaRivedi() { if (TB && TB.sovra && tabPunto.t && !tabellaPuntoDentro()) tabellaArmaChiusura(); }
  function tabellaProvaApri() {
    if (!TB) return;
    TB.tAp = 0;
    if (TB.sovra || tabellaFissa() || !TB.host.isConnected) return;
    if (!tabPunto.vero || tabPunto.tasti || Date.now() - tabPunto.tasto < TAB_TASTO_MS || TB.blocco) return;
    if (!tabellaZona(tabPunto.x, tabPunto.y)) return;
    tabellaApriSovra(TB.panel, { come: "passaggio" });
  }
  function tabellaMosso(e) {
    const x = e.clientX, y = e.clientY, t = e.timeStamp || performance.now();
    const P = tabPunto;
    const v = P.t && t > P.t ? Math.hypot(x - P.x, y - P.y) / (t - P.t) : Infinity;
    if (!P.ancora) P.ancora = { x, y };
    else if (!P.vero && Math.hypot(x - P.ancora.x, y - P.ancora.y) >= TAB_VERO_PX) P.vero = true;
    P.x = x; P.y = y; P.t = t; P.tasti = e.buttons || 0;
    if (!TB || !TB.host.isConnected || tabellaFissa()) return;
    if (TB.sovra) {
      if (tabellaPuntoDentro(x, y)) { clearTimeout(TB.tCh); TB.tCh = 0; if (FARM && FARM.tf && FARM.tf.nuovo && !FARM.tf.stato) FARM.tf.nuovo = false; }
      else tabellaArmaChiusura();
      return;
    }
    // ridotta: il blocco dopo una chiusura cade solo se il puntatore è stato fuori (del tutto) 500 ms
    if (!rettangoloDentro(TB.bar, x, y, TAB_TOLLERA_PX)) { if (TB.fuoriDa == null) TB.fuoriDa = Date.now(); }
    else { if (TB.blocco && TB.fuoriDa != null && Date.now() - TB.fuoriDa >= TAB_RIENTRO_MS) TB.blocco = false; TB.fuoriDa = null; }
    if (!tabellaZona(x, y)) { clearTimeout(TB.tAp); TB.tAp = 0; return; }
    // fermo: il tempo riparte a ogni movimento svelto; un movimento lento non lo ferma
    if (v >= TAB_LENTO || !TB.tAp) { clearTimeout(TB.tAp); TB.tAp = setTimeout(tabellaProvaApri, TAB_FERMO_MS); }
  }
  // una volta per pagina (dall'avvio): gli ascoltatori della pagina, che guardano TB quando c'è
  function tabellaPassaggio() {
    if (tabellaPassaggio.fatto) return;
    tabellaPassaggio.fatto = true;
    const fuoriDaNoi = (e) => !TB || !(e.composedPath ? e.composedPath() : []).includes(TB.host);
    addEventListener("mousemove", tabellaMosso, { capture: true, passive: true });
    addEventListener("mousedown", (e) => {
      tabPunto.tasti = e.buttons || 1;
      if (TB) { clearTimeout(TB.tAp); TB.tAp = 0; }
      // un clic fuori: chiude subito, e il clic va alla pagina (non mentre parte una terapia da «Farmaci»)
      if (TB && TB.sovra && fuoriDaNoi(e) && !farmaciInvio()) tabellaChiudiSovra();
    }, true);
    addEventListener("mouseup", (e) => { tabPunto.tasti = e.buttons || 0; }, true);
    addEventListener("keydown", (e) => {
      tabPunto.tasto = Date.now();
      if (!TB) return;
      if (TB.tAp) { clearTimeout(TB.tAp); TB.tAp = 0; }
      if (e.key === "Escape" && TB.sovra && fuoriDaNoi(e) && !farmaciInvio()) tabellaChiudiSovra();
    }, { capture: true, passive: true });
    // uno scorrimento della pagina: serve di nuovo un movimento vero; e se la barra esce dallo schermo, si chiude
    addEventListener("scroll", () => {
      tabPunto.ancora = null; tabPunto.vero = false;
      if (!TB) return;
      clearTimeout(TB.tAp); TB.tAp = 0;
      if (TB.sovra) {
        const r = TB.bar.getBoundingClientRect();
        if ((r.bottom < 0 || r.top > innerHeight) && !tabellaTrattiene()) tabellaChiudiSovra();
      }
    }, { passive: true });
    // il puntatore esce dalla finestra: come fuori
    document.documentElement.addEventListener("mouseleave", () => { tabPunto.x = tabPunto.y = -9999; if (TB) { clearTimeout(TB.tAp); TB.tAp = 0; tabellaArmaChiusura(); } });
  }

  // «↻ Rileggi» (la prima volta «⭳ Carica i valori»): quello che fa ↻ Rileggi negli Esiti del pannello, né più né
  // meno — caricaValori (lo storico del portale, o le finestre Risultati) e
  // poi caricaReferti (i salvati si chiedono al service worker; quelli che
  // mancano, due alla volta con la pausa a caso, l'identità controllata).
  // Solo da un clic. Il riquadro, dopo, può crescere fino al tetto.
  async function tabellaCarica(panel) {
    const m = tabellaModello(panel);
    if (!TB || TB.carica || m.occupato) return;
    TB.carica = true; TB.cresci = true; TB.esito = ""; TB.esitoPdf = false; panel._autoEsito = null;
    panel.log(`${now()}  Tabella esami: «Carica» — rileggo i valori e i referti che mancano`);
    tabellaDisegna(panel);
    try {
      await panel.caricaValori().catch(() => {});
      // (la build Infermeria: i referti solo col loro bottone, «⭳ Carica i referti»)
      if (!INFERMERIA) await panel.caricaReferti().catch(() => {});
    } finally {
      if (TB) {
        TB.carica = false;
        const nonRef = panel.refertiMostrati().filter((e) => typeof panel.refBusy?.[e.id] === "string").length;
        const nonLab = !!panel.notaPortale || panel.esiti.some((e) => e.kind === "valori" && panel.rottiTab.has(e.id));
        TB.esito = [nonLab ? "Valori non letti" : "", nonRef ? `${nonRef} ${nonRef === 1 ? "referto non letto" : "referti non letti"}` : ""].filter(Boolean).join(" · ");
        if (!nonLab && nonRef) TB.esito = TB.esito.charAt(0).toUpperCase() + TB.esito.slice(1);
      }
      panel.render();
    }
  }

  // (3.99.3) «⭳ Carica i referti» (solo la build Infermeria): i referti di QUESTO paziente non ancora salvati su questo PC,
  // col lettore di sempre (caricaReferti → saveAllReferti: la fila, la pausa, l'identità guardata — regola 18: un referto
  // di un altro paziente non si tiene e non si mostra). Solo da un clic; mai il portale, mai una scheda.
  async function tabellaCaricaReferti(panel) {
    if (!INFERMERIA || !TB || TB.carica || panel._salva) return;
    TB.carica = true; TB.esito = ""; TB.esitoPdf = false;
    panel.log(`${now()}  Tabella esami: «⭳ Carica i referti» — i referti non ancora salvati su questo PC`);
    tabellaDisegna(panel);
    try { await panel.caricaReferti().catch(() => {}); }
    finally {
      if (TB) {
        TB.carica = false;
        const nonRef = panel.refertiMostrati().filter((e) => typeof panel.refBusy?.[e.id] === "string").length;
        TB.esito = nonRef ? `${nonRef} ${nonRef === 1 ? "referto non letto" : "referti non letti"}` : "";
        if (TB.esito) TB.esito = TB.esito.charAt(0).toUpperCase() + TB.esito.slice(1);
      }
      panel.render();
    }
  }

  // «⭳ Leggi» della riga «Mancano i risultati di N richieste»: le sole finestre che la copia non copre, una
  // alla volta, coi lettori e i cancelli di sempre (reloadTuttiValori → leggiPrelievo). Solo da un clic.
  async function tabellaLeggiMancanti(panel) {
    const m = tabellaModello(panel);
    if (!TB || TB.carica || m.occupato || !m.mancano.length) return;
    TB.carica = true; TB.cresci = true; TB.esito = ""; TB.esitoPdf = false;
    panel.log(`${now()}  Tabella esami: «⭳ Leggi» — ${m.mancano.length === 1 ? "la finestra Risultati che manca" : `le ${m.mancano.length} finestre Risultati che mancano`}`);
    tabellaDisegna(panel);
    try {
      await panel.reloadTuttiValori({ soli: m.mancano }).catch(() => {});
    } finally {
      if (TB) {
        TB.carica = false;
        if (panel.finestreMancanti().length) TB.esito = "Valori non letti";
      }
      panel.render();
    }
  }

  // «Apri»: la copia salvata su questo PC, nel visore (o, se il visore non
  // c'è, il PDF in una scheda) — come un tocco su un referto salvato negli
  // Esiti, ma senza mai la strada del gestionale: se la copia non c'è, niente.
  async function tabellaApri(panel, id) {
    if (!apribileTabella(id, panel.refCache, hasExt())) return;
    const e = panel.esiti.find((x) => x.id === id);
    if (!e) return;
    const g = await ask({ t: "getRef", id, ep: panel.episodeId }).catch(() => null);
    if (!(g && g.ok && g.data)) {
      // la copia è sparita (pulita, o dimenticata da un'altra scheda): lo si dice, e si rilegge l'elenco dei salvati
      panel.log(`${now()}  Tabella esami: ${shortLabel(e.label)} — la copia salvata non c'è più`);
      if (TB) { TB.esito = "PDF non più su questo PC"; TB.esitoPdf = true; }
      panel.render();
      await panel.refreshRefCache().catch(() => {});
      panel.render();
      return;
    }
    if (!panel.soloQui()) segnaVisti(panel.episodeId, [id]);   // (Fix 3.99.3: «visto» è del medico — mai da una pagina «solo Esami» di un altro)
    const buf = bufDaB64(g.data);
    if (!(await panel.vediReferto(e, buf).catch(() => false))) {
      // (la build Infermeria: niente scheda — il visore, o niente)
      if (INFERMERIA) { panel.log(`${now()}  Tabella esami: ${shortLabel(e.label)} — il visore non si apre`); panel.render(); return; }
      const url = URL.createObjectURL(new Blob([buf], { type: "application/pdf" }));
      openTab(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    panel.render();
  }

  // Lo stile del riquadro (sopra quello del pannello, COLORS, da cui prende la vista Compatta dei valori)
  const TAB_CSS = `
    /* (contain: la riga sola della barra non deve allargare la cella del gestionale che ci contiene) */
    :host { display: block !important; margin: 10px 0 12px !important; contain: inline-size; }
    @media print { :host { display: none !important; } }
    table { font-size: inherit; }   /* la pagina è in quirks mode: le tabelle non erediterebbero la misura */
    [hidden] { display: none !important; }
    .tb { position: relative; border: 1px solid #D5DEE8; border-radius: 8px; background: #fff; color: var(--testo); font-size: 12.5px; line-height: 1.35;
          font-variant-numeric: tabular-nums; text-align: left; }
    /* la barra: una riga sola, mai a capo */
    /* (flex-wrap e bordo: il pannello ha anche lui una .tbbar, nello stile che qui si eredita — COLORS) */
    .tbbar { display: flex; flex-wrap: nowrap; align-items: center; gap: 14px; min-height: 52px; padding: 6px 14px 6px 6px; background: #F6F8FB;
             border: 0; border-radius: 7px; white-space: nowrap; overflow: hidden; }
    .tb.fissa .tbbar { border-bottom: 1px solid #E3E8EF; border-radius: 7px 7px 0 0; }
    .tb.sovra:not(.su), .tb.sovra:not(.su) .tbbar { border-bottom-left-radius: 0; border-bottom-right-radius: 0; }
    .tb.sovra.su, .tb.sovra.su .tbbar { border-top-left-radius: 0; border-top-right-radius: 0; }
    .tbtog { flex: none; display: inline-flex; align-items: center; gap: 9px; height: 40px; padding: 0 18px 0 12px; border: 0; border-radius: 7px;
             background: #16232E; color: #fff; font-size: 14px; font-weight: 700; letter-spacing: .01em; cursor: pointer; }
    .tbtog:hover { background: #26394A; }
    .tbtog:focus-visible, .tbcar:focus-visible, .tbapri:focus-visible, .tbpiu:focus-visible, .tbfissa:focus-visible { outline: 2px solid var(--azione); outline-offset: 2px; }
    .tbfrc { display: inline-block; font-size: 13px; line-height: 1; color: #B9C7D4; transition: transform .1s; }
    .tb.corposu .tbfrc { transform: rotate(180deg); color: #fff; }
    /* i fuori norma: rossi, con la freccia; i nuovi (come «nuovo» nel corpo) in grassetto col puntino blu */
    .tbfuori { flex: 0 1 auto; min-width: 0; display: flex; align-items: center; overflow: hidden; font-size: 13px; color: var(--err); cursor: default; }
    .tbfuori.tbnessuno { color: #35506B; }
    .tbfv { flex: none; display: inline-flex; align-items: center; }
    .tbfv.nw { font-weight: 700; }
    .tbsp { font-style: normal; color: #9AA9B8; margin: 0 7px; font-weight: 400; }
    .tbpt { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--azione); margin-right: 4px; }
    .tbpiu { flex: none; margin-left: 8px; height: 22px; padding: 0 7px; border: 1px solid #C4D0DC; border-radius: 999px; background: #fff;
             color: #35506B; font-size: 12px; font-weight: 700; cursor: pointer; }
    .tbpiu:hover { border-color: var(--azione); color: var(--azione); }
    .tbrb { flex: none; color: #35506B; font-size: 12.5px; }
    /* «↻ Rileggi»: un bottone vero, alto 28 px; accanto, piccolo, quando si è letto */
    .tbcar { flex: none; height: 28px; padding: 5px 10px; border: 1px solid #C4D0DC; border-radius: 6px; background: #fff; color: var(--azione);
             font-size: 12.5px; font-weight: 600; line-height: 16px; cursor: pointer; white-space: nowrap; }
    .tbcar:hover:enabled { border-color: var(--azione); background: #F4F8FB; }
    .tbcar:disabled { color: var(--neutro); background: #F6F8FB; cursor: default; }
    .tbletti { flex: none; font-size: 11px; color: var(--neutro); white-space: nowrap; margin-left: -8px; }
    .tbletti.vecchia { color: #8A5A00; font-weight: 600; }   /* più di un'ora fa: ambra, come nel pannello */
    /* il corpo: dentro la pagina (tenuta aperta) o sovrapposto, sotto la barra (o sopra, se sotto non c'è posto) */
    .tbpan { background: #fff; }
    .tb.fissa .tbpan { border-radius: 0 0 8px 8px; overflow: hidden; }
    .tb.sovra .tbpan { position: absolute; left: -1px; right: -1px; top: 100%; border: 1px solid #D5DEE8; border-radius: 0 0 8px 8px;
                       box-shadow: 0 10px 26px rgba(16, 24, 40, .16), 0 2px 6px rgba(16, 24, 40, .08); overflow: hidden; animation: tbGiu .1s ease-out; }
    .tb.sovra.su .tbpan { top: auto; bottom: 100%; border-radius: 8px 8px 0 0; box-shadow: 0 -10px 26px rgba(16, 24, 40, .16), 0 -2px 6px rgba(16, 24, 40, .08); animation-name: tbSu; }
    @keyframes tbGiu { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
    @keyframes tbSu { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .tb.sovra .tbpan { animation: none; } .tbfrc { transition: none; } }
    .tbtesta { display: flex; align-items: center; gap: 14px; min-height: 38px; padding: 0 10px 0 6px; border-bottom: 1px solid #E3E8EF; background: #FBFCFE; white-space: nowrap; }
    .tbcarr { font-size: 12.5px; color: #35506B; }
    .tbcarr b { color: var(--azione); }
    .tbsugg { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 12px; color: var(--neutro); }
    .tbfissa { flex: none; margin-left: auto; height: 26px; padding: 0 11px; border: 1px solid #C4D0DC; border-radius: 6px; background: #fff;
               color: #16232E; font-size: 12.5px; font-weight: 600; cursor: pointer; }
    .tbfissa:hover { border-color: var(--azione); color: var(--azione); }
    .tbko { color: var(--att); font-weight: 600; }
    .tbcorpo { overflow: auto; overscroll-behavior: auto; scrollbar-width: thin; }
    .tbin { padding: 12px 14px 10px; }
    .tbsez + .tbsez { border-top: 1px solid #E3E8EF; margin-top: 4px; padding-top: 12px; }
    .tbh { display: flex; align-items: baseline; gap: 10px; margin: 0 0 8px; font-size: 11px; font-weight: 700; letter-spacing: .07em;
           text-transform: uppercase; color: #35506B; }
    .tbh .m { font-size: 12px; font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--neutro); }
    .tbatts { display: flex; flex-direction: column; gap: 3px; margin: 0 0 8px; }
    .tbatt { display: flex; align-items: baseline; gap: 8px; font-size: 12px; color: #35506B; border-left: 2px solid var(--att); padding: 1px 0 1px 8px; }
    .tbatt b { color: var(--att); white-space: nowrap; }
    .tbatt small { color: var(--neutro); font-size: 11px; }
    .tbvuoto { font-size: 12px; color: var(--neutro); padding: 2px 0 8px; }
    /* (3.98.7) la tabella non è completa: in cima al laboratorio e nella barra */
    .tbmancar { margin: 0 0 8px; }
    .tbmanca { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 600; color: #8A5A00;
               border-left: 2px solid var(--att); padding: 2px 0 2px 8px; }
    .tbmancab { flex: none; display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: #8A5A00; }
    .tbleggi { height: 24px; padding: 0 9px; border: 1px solid #D9B66A; border-radius: 6px; background: #FFF8E8; color: #6B4500;
               font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; }
    .tbleggi:hover { border-color: #8A5A00; }
    .tbleggi:disabled { opacity: .55; cursor: default; }
    .tbleggi:focus-visible { outline: 2px solid var(--azione); outline-offset: 2px; }
    .tbleg { font-size: 11px; color: var(--neutro); margin: -4px 0 6px; }
    .tbleg i { font-style: normal; font-weight: 700; margin-right: 3px; }
    .tbleg i.pzl { font-style: italic; }
    .tbin .sttab.ctv { overflow-x: visible; }
    .tbin .ctv .ctb { margin-bottom: 10px; }
    .tbrefs { display: flex; flex-direction: column; }
    .tbref { min-height: 32px; display: grid; grid-template-columns: 34px 96px minmax(150px, 240px) minmax(0, 1fr) auto; column-gap: 14px; align-items: baseline;
             padding: 3px 4px 3px 18px; border-bottom: 1px solid #F0F3F7; border-radius: 4px; }
    .tbref:last-child { border-bottom: 0; }
    .tbref.leggibile { cursor: pointer; }
    .tbref.leggibile:hover { background: #F7FAFD; }
    .tbtp { font-size: 11px; font-weight: 700; letter-spacing: .05em; color: #35506B; }
    .tbqd { font-size: 12px; color: var(--neutro); white-space: nowrap; }
    .tbnm { min-width: 0; font-weight: 600; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .tbcn { min-width: 0; color: #35506B; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .tbcn.no { color: #5B6B7A; }
    .tbcn.grave { color: var(--err); font-weight: 700; }
    .tbref.aperto .tbcn { display: block; white-space: pre-line; }
    .tbref.att .tbtp, .tbref.att .tbqd, .tbref.att .tbnm { color: #5B6B7A; }
    .tbref.att .tbcn { color: #5B6B7A; font-style: italic; }
    /* (alta come una riga di testo: un «Apri» che arriva dopo non allunga la riga) */
    .tbaz { display: flex; align-items: center; gap: 8px; justify-self: end; align-self: center; height: 26px; overflow: visible; }
    .tbfr { display: inline-block; width: 12px; margin-left: -14px; font-style: normal; color: var(--neutro); transition: transform .12s; }
    .tbref.aperto .tbfr { transform: rotate(90deg); }
    .tbref.leggibile:focus-visible { outline: 2px solid var(--azione); outline-offset: -2px; }
    .tbnew { font-size: 11px; font-weight: 700; color: var(--azione); background: var(--info-f); border-radius: 999px; padding: 0 7px; line-height: 17px; }
    .tbapri { border: 1px solid #C4D0DC; border-radius: 6px; background: #fff; color: var(--azione); font-size: 11.5px; font-weight: 600;
              padding: 0 12px; line-height: 26px; cursor: pointer; }
    .tbapri:hover { border-color: var(--azione); background: #F4F8FB; }
    /* le schede: due parole sottili, l'accesa sottolineata nel colore dei comandi */
    .tbtabs { flex: none; display: flex; align-items: stretch; gap: 2px; align-self: stretch; }
    .tbtab { border: 0; background: none; padding: 0 10px; font-size: 13px; font-weight: 600; color: var(--neutro); cursor: pointer;
             border-bottom: 2px solid transparent; margin-bottom: -1px; }
    .tbtab:hover { color: var(--testo); }
    .tbtab.on { color: var(--azione); border-bottom-color: var(--azione); }
    .tbtab:focus-visible { outline: 2px solid var(--azione); outline-offset: -2px; }
    /* «Richieste»: in alto la casella, in mezzo il catalogo che scorre, in fondo carrello e Conferma */
    .tbcorpo.rq { overflow: hidden; }
    .tbcorpo.rq .tbin { height: 100%; padding: 0; }
    .tbrq { display: flex; flex-direction: column; height: 100%; }
    .tbrqsu { flex: none; position: relative; z-index: 3; padding: 12px 14px 10px; border-bottom: 1px solid #EEF2F6; }
    .tbrqsu .sec { margin: 0; }
    .tbrqmezzo { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: auto; padding: 10px 14px 6px; scrollbar-width: thin; }
    .tbrqmezzo .sec { margin-bottom: 8px; }
    .tbrqmezzo .rcols { gap: 6px 22px; }
    .tbrqmezzo .rcols .opt { min-height: 32px; padding: 4px 8px; font-size: 13px; }
    .tbrqmezzo .rch { margin-bottom: 4px; }
    .tbrqgiu { flex: none; border-top: 1px solid #E3E8EF; background: #FBFCFE; padding: 8px 14px 10px; display: flex; flex-direction: column; gap: 6px; }
    .tbrqgiu .selbar { margin: 0; padding: 2px 0; background: none; border: 0; font-size: 12.5px; line-height: 1.7; }
    .tbrqgiu .selitem .selx { display: inline-block; margin-left: 3px; width: 15px; height: 15px; line-height: 15px; font-size: 9px; padding: 0;
                              background: #C9D3DD; vertical-align: 1px; cursor: pointer; }
    .tbrqgiu .selitem .selx:hover { background: var(--err); }
    .tbrqgiu .tbcvuoto { padding: 2px 0; }
    .tbrqgiu .commit { position: static; margin: 0; padding: 0; border: 0; box-shadow: none; background: none; }
    .tbrqgiu .commit .btnrow { margin: 0; }
    .tbrqgiu .problem { margin-bottom: 6px; }
    .tbstato { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: #35506B; min-height: 22px; }
    .tbstato > i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--azione); }
    .tbstato.run > i { animation: psaPulse 1.2s ease-in-out infinite; }
    .tbstato.ok > i { background: var(--ok); }
    .tbstato.warn > i { background: #E5A83B; }
    .tbstato.err > i { background: var(--err); }
    .tbstato.err > span { color: var(--err); font-weight: 600; }
    .tbstato > span { flex: 1 1 auto; min-width: 0; }
    .tbstaz { flex: none; border: 1px solid #C4D0DC; border-radius: 6px; background: #fff; color: var(--azione); font-size: 12px; font-weight: 600;
              padding: 2px 11px; cursor: pointer; }
    .tbstaz:hover { border-color: var(--azione); }
    /* «Farmaci»: la Terapia del telefono, in una colonna sola, stretta e compatta */
    .tf { max-width: 560px; display: flex; flex-direction: column; gap: 8px; }
    .tf button, .tf input, .tf select { font-family: inherit; }
    .tfchi { font-size: 12.5px; font-weight: 600; color: #35506B; overflow-wrap: anywhere; }
    .tfom { color: var(--att); }
    .tfalle, .tfall { font-size: 12.5px; font-weight: 600; color: var(--neutro); overflow-wrap: anywhere; }
    .tfalle { margin-top: -6px; }
    .tfalle.ros, .tfall.ros { color: var(--err); font-weight: 700; }
    .tfno { padding: 8px 10px; border-radius: 7px; background: var(--att-f); color: var(--att); font-weight: 600; }
    .tfko { color: var(--err); font-weight: 600; }
    .tfcarta { border: 1px solid #E3E8EF; border-radius: 8px; background: #fff; overflow: hidden; }
    .tfsezt { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 34px; padding: 3px 5px 3px 10px; background: #F6F8FB; border-bottom: 1px solid #E3E8EF; }
    .tfletti { font-size: 11.5px; color: var(--neutro); }
    .tfletti.amb { color: #8A5A00; font-weight: 600; }   /* più di un'ora fa: ambra, come sul telefono */
    .tfagg, .tfchiudi, .tfcopia { flex: none; height: 26px; padding: 0 10px; border: 1px solid #C4D0DC; border-radius: 6px; background: #fff; color: var(--azione);
                                  font-size: 12px; font-weight: 600; cursor: pointer; }
    .tfagg:hover:enabled, .tfchiudi:hover:enabled, .tfcopia:hover:enabled { border-color: var(--azione); background: #F4F8FB; }
    .tfagg:disabled, .tfchiudi:disabled { color: var(--neutro); background: #F6F8FB; cursor: default; }
    .tfcopia { align-self: flex-start; }
    .tfter { display: flex; align-items: baseline; gap: 10px; padding: 5px 10px; border-top: 1px solid #F0F3F7; }
    .tfsezt + .tfter { border-top: 0; }
    .tftt { flex: 1 1 auto; min-width: 0; line-height: 1.35; overflow-wrap: anywhere; }
    .tftt b { font-weight: 650; }
    .tftt span { color: #35506B; }
    .tfto { flex: none; font-size: 11.5px; color: var(--neutro); white-space: nowrap; }
    .tfvuoto { font-size: 12px; color: var(--neutro); padding: 6px 10px; }
    .tfcarica { display: flex; align-items: center; gap: 8px; padding: 6px 10px; color: #35506B; }
    .tfcarica > i, .tfesito.run > i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--azione); animation: psaPulse 1.2s ease-in-out infinite; }
    .tfcta { position: sticky; bottom: 0; padding: 4px 0 2px; background: #fff; }   /* «＋ Farmaco» sempre in vista, anche con tante terapie */
    .tfgrande { display: block; width: 100%; min-height: 34px; padding: 4px 12px; border: 1px solid var(--azione); border-radius: 7px; background: var(--azione); color: #fff;
                font-size: 13px; font-weight: 700; cursor: pointer; overflow-wrap: anywhere; }
    .tfgrande:not(.quiet):not([aria-disabled="true"]):hover:enabled { background: #094C8F; }
    .tfgrande:disabled, .tfgrande[aria-disabled="true"] { background: #DCE3EA; border-color: #DCE3EA; color: var(--neutro); cursor: default; }
    .tfgrande.quiet { background: #fff; color: var(--azione); border-color: #C4D0DC; }
    .tfgrande.quiet:hover { background: #F4F8FB; border-color: var(--azione); }
    .tfgrande:focus-visible, .tfagg:focus-visible, .tfchiudi:focus-visible, .tfcopia:focus-visible, .tfvoce:focus-visible, .tfpiu:focus-visible { outline: 2px solid var(--azione); outline-offset: 2px; }
    .tffoglio { display: flex; flex-direction: column; gap: 8px; }
    #tfsotto { display: contents; }   /* (3.98.6: quello che sta sotto la casella, rifatto da solo: nel foglio come prima) */
    .tfcapo { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 28px; }
    .tfcapo b { font-size: 13px; }
    .tfins b { font-weight: 700; }
    .tfvoce.tfins span.tfchips { display: flex; flex-wrap: wrap; gap: 3px 6px; white-space: normal; margin-top: 2px; }
    .tfchips i { font-style: normal; font-size: 11.5px; color: var(--neutro); background: #F1F4F8; border-radius: 5px; padding: 0 5px; }
    .tfchips i b { font-size: 11.5px; font-weight: 650; color: #35506B; }
    .tflink { align-self: flex-start; border: 0; background: none; padding: 2px 0; color: var(--azione); font-size: 12px; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
    .tflink:focus-visible { outline: 2px solid var(--azione); outline-offset: 2px; }
    .tfdescr input { flex: 1 1 auto; }
    .tfserie { padding: 0 10px 5px; font-size: 11.5px; color: var(--neutro); }
    .tfcampi { display: grid; grid-template-columns: auto 1fr; gap: 1px 10px; margin: 4px 0 0; }
    .tfcampi dt { font-size: 12px; color: var(--neutro); font-weight: 600; }
    .tfcampi dd { margin: 0; font-weight: 650; overflow-wrap: anywhere; }
    .tfcampi dd i { font-style: normal; font-weight: 500; color: var(--neutro); }
    .tfnota { margin: 6px 0 0; font-size: 12px; color: var(--neutro); }
    .tfq { box-sizing: border-box; width: 100%; height: 32px; padding: 0 10px; border: 1px solid #C4D0DC; border-radius: 7px; background: #fff; color: var(--testo); font-size: 13px; }
    .tfq:focus, .tfc input:focus, .tfc select:focus { outline: 2px solid var(--azione); outline-offset: -1px; border-color: transparent; }
    .tflbl { font-size: 11px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: #35506B; margin-bottom: -4px; }
    .tfvoce { display: flex; flex-direction: column; align-items: flex-start; gap: 1px; width: 100%; min-height: 32px; padding: 5px 10px; border: 0; background: none;
              color: var(--testo); text-align: left; cursor: pointer; }
    .tfvoce + .tfvoce { border-top: 1px solid #F0F3F7; }
    .tfvoce:hover { background: #F4F8FB; }
    .tfvoce b { font-size: 12.5px; font-weight: 650; overflow-wrap: anywhere; }
    .tfvoce span { max-width: 100%; font-size: 11.5px; color: var(--neutro); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tfvoce.no { cursor: default; opacity: .6; }
    .tfvoce.no:hover { background: none; }
    .tfvoce.no span { white-space: normal; }
    .tfnome { font-size: 14px; font-weight: 700; overflow-wrap: anywhere; }
    .tfc { display: flex; align-items: center; gap: 10px; min-height: 30px; padding: 2px 10px; }
    .tfc + .tfc, .tfdose .tfpiu { border-top: 1px solid #F0F3F7; }
    .tfc > span { flex: 0 0 84px; font-size: 12px; font-weight: 600; color: var(--neutro); }
    .tfc input:not([type="checkbox"]), .tfc select { flex: 1 1 auto; min-width: 0; height: 26px; padding: 0 6px; border: 1px solid #C4D0DC; border-radius: 6px;
                                                     background: #fff; color: var(--testo); font-size: 12.5px; }
    .tfc input[type="checkbox"] { width: 16px; height: 16px; margin: 0; }
    .tfc input:disabled, .tfc input[readonly], .tfc select:disabled { color: #35506B; background: #F6F8FB; }
    .tfpiu { display: block; width: 100%; padding: 5px 10px; border: 0; background: none; color: var(--azione); font-size: 12.5px; font-weight: 600; text-align: left; cursor: pointer; }
    .tfriep { display: flex; flex-direction: column; gap: 6px; }
    /* (il corpo dei Farmaci è un contenitore: alto abbastanza, il riepilogo e il suo bottone restano in vista in fondo,
       e i campi della dose scorrono sopra; basso, scorre tutto insieme) */
    .tbcorpo.tfcorpo { container-type: size; container-name: tfcorpo; }
    @container tfcorpo (min-height: 380px) {
      .tfriep { position: sticky; bottom: -10px; margin-bottom: -10px; padding: 6px 0 10px; background: #fff; box-shadow: 0 -10px 10px -10px rgba(16, 24, 40, .18); }
    }
    .tfriep > .tfcarta { padding: 6px 10px; }
    .tfriep > .tfcarta .tfchi { margin-bottom: 2px; }
    .tfriep > .tfcarta b { display: block; font-size: 13.5px; overflow-wrap: anywhere; }
    .tfriep > .tfcarta > div:not(.tfchi):not(.tfall) { color: #35506B; }
    .tfall { margin-top: 4px; }
    .tfesito { display: flex; align-items: center; gap: 8px; padding: 7px 10px; border: 1px solid; border-radius: 7px; font-weight: 600; overflow-wrap: anywhere; }
    .tfesito.ok { background: var(--ok-f); color: var(--ok); border-color: #BFE0CB; }
    .tfesito.warn { background: var(--att-f); color: var(--att); border-color: #EFD9A8; }
    .tfesito.err { background: var(--err-f); color: var(--err); border-color: #F2C3BF; }
    .tfesito.run { background: var(--info-f); color: #0B4A8B; border-color: #C9DCEF; font-weight: 500; }
    .tfpiede { margin: 0; font-size: 11.5px; color: var(--neutro); }
  `;
