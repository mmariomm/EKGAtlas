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
  // referto già salvato da questo PC (refCache), e apre quella copia.
  //
  // L'altezza non salta mai sotto gli occhi del medico: al primo disegno il
  // corpo prende l'altezza del suo contenuto (con un tetto), e da lì resta
  // quella finché la pagina è aperta — dati nuovi scorrono dentro. Alla
  // ricarica (il gestionale ricarica a ogni salvataggio) si riadatta, mai
  // sotto l'altezza che lo stesso episodio aveva in questa scheda. Cambiano
  // l'altezza a pagina ferma solo i suoi clic: «Tabella esami» e «Carica».
  const TAB_ON = "tabEsami.v1";              // store (questo PC): acceso? (spento di default)
  const TAB_APERTA = "tabEsami.aperta.v1";   // store: il riquadro aperto o chiuso (la prima volta aperto)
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

  // La riga della barra: «11 fuori norma · 4 referti (2 nuovi) · 1 in corso» (gli zeri no). I «nuovi» stanno
  // accanto a ciò a cui si riferiscono: «11 fuori norma (3 nuovi)» per i valori, «4 referti (2 nuovi)».
  // (`html`: i fuori norma in rosso, i nuovi nel colore dei comandi)
  function riassuntoTabella({ fuori = 0, nuoviValori = 0, referti = 0, nuoviReferti = 0, inCorso = 0 } = {}, html = false) {
    const nuovi = (k) => (k ? ` ${html ? `<span class="nw">(${k} ${k === 1 ? "nuovo" : "nuovi"})</span>` : `(${k} ${k === 1 ? "nuovo" : "nuovi"})`}` : "");
    const p = [];
    if (fuori) p.push(`${html ? `<b class="f">${fuori} fuori norma</b>` : `${fuori} fuori norma`}${nuovi(nuoviValori)}`);
    else if (nuoviValori) p.push(html ? `<span class="nw">${nuoviValori} ${nuoviValori === 1 ? "valore nuovo" : "valori nuovi"}</span>` : `${nuoviValori} ${nuoviValori === 1 ? "valore nuovo" : "valori nuovi"}`);
    if (referti) p.push(`${referti} ${referti === 1 ? "referto" : "referti"}${nuovi(nuoviReferti)}`);
    if (inCorso) p.push(`${inCorso} in corso`);
    return p.length ? p.join(" · ") : "";
  }
  // Il comando della barra, con le parole del pannello: «⭳ Carica i valori» la prima volta (mai letti),
  // poi «↻ Rileggi»; «↻ Riprova» dopo una lettura non riuscita; mentre legge, i puntini.
  function comandoLettura({ mai = false, errore = false, legge = false } = {}) {
    if (legge) return mai ? "Carico i valori…" : "Rileggo…";
    if (errore) return "↻ Riprova";
    return mai ? "⭳ Carica i valori" : "↻ Rileggi";
  }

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

  // dove il riquadro può esserci: la pagina di un paziente (che ordina: non la
  // lista di un'area), la scheda del medico — non quella di un ordine o del ponte.
  // `tabellaPerche`: "" se può, se no quale pezzo manca (per il Registro).
  function tabellaPerche(panel) {
    if (!panel) return "nessun pannello";
    if (!hasExt()) return "senza estensione";
    if (SOLA_LETTURA) return "build di sola lettura";
    if (TABELLONE) return "tabellone";
    if (LAVORO) return "scheda di un ordine";
    if (PONTE_VALORI) return "scheda del ponte";
    if (panel.pageType !== "patient") return `pagina «${panel.pageType}», non del paziente`;
    if (!panel.entry) return "modello della pagina non letto";
    if (!(panel.entry.labUrl || panel.entry.radioUrl)) return "nessun link a[title=\"Richieste Laboratorio\"] né a[title=\"Richieste Radiologia\"]: per il pannello è una lista, non un paziente";
    if (!panel.epDiQuesta()) return "nessun episodio della pagina";
    return "";
  }
  const tabellaPossibile = (panel) => !tabellaPerche(panel);
  const tabellaAccesa = () => store.get(TAB_ON, false) === true;
  const tabellaAperta = () => store.get(TAB_APERTA, true) !== false;

  function tabellaTogli() {
    if (TB && TB.host) TB.host.remove();
    TB = null;
  }
  // una riga per pagina nel Registro: come è montata, o perché no
  function tabellaDice(panel, testo) {
    if (tabDetto) return;
    tabDetto = testo;
    try { panel.log(`${now()}  Tabella esami: ${testo}`); } catch { /* niente */ }
  }

  // Una volta per pagina, dall'avvio: i dati in memoria pronti (la scheda
  // clinica dall'estensione: un attimo), e lo spegnimento da un'altra scheda.
  function tabellaEsamiAvvia(panel, pronto) {
    const via = () => { if (panel._tabPronta) return; panel._tabPronta = true; tabellaEsami(panel); };
    Promise.resolve(pronto).catch(() => {}).then(via);
    setTimeout(via, 1500);
    window.addEventListener("storage", (ev) => {
      if (ev.key === NS + TAB_ON || ev.key === NS + TAB_APERTA) tabellaEsami(panel);
    });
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
    // (letti in questa pagina, o — dopo una ricarica — l'ultima lettura riuscita di questo episodio: labLetto)
    const lettiAlle = Math.max(Number(panel.storico?.letto) || 0, Number(panel._labLetto) || 0,
      Number(((store.get(AUTO_CARICA, {}) || {})[panel.epDiQuesta()] || {}).letto) || 0);
    const legge = !!(panel._refreshAll || panel._sotto || (panel._auto && !panel._auto.labFatto));
    const occupato = !!(panel._refreshAll || panel._sotto || panel._auto || panel._salva);
    // in arrivo: il pannello sta leggendo da sé (o sta per farlo, all'apertura) — la riserva d'altezza
    const inArrivo = !!(panel._auto || legge || (hasExt() && !panel._tabPronta));
    const vuoto = !st && !referti.length && !attLab.length && !attAltre.length;
    return { st, tab, chips, nNov, attLab, attAltre, referti, visti, nRefNuovi, lettiAlle, legge, occupato, inArrivo, vuoto, mai: !st && !lettiAlle,
      conti: { fuori: chips.length, nuoviValori: nNov, referti: referti.length, nuoviReferti: nRefNuovi, inCorso: attLab.length + attAltre.length } };
  }

  function tabellaBarra(panel, m, aperta) {
    const busy = (TB && TB.carica) || m.occupato;
    const scheda = aperta && TB ? TB.scheda : "esami";
    const tog = `<button type="button" class="tbtog" id="tbtog" aria-expanded="${aperta}" aria-controls="tbcorpo" title="${aperta ? "Chiudi la tabella degli esami" : "Apri la tabella degli esami"}">`
      + `<span class="tbsw" aria-hidden="true"><i></i></span>Tabella esami</button>`;
    // le due schede: solo da aperto; quella accesa sottolineata nel colore dei comandi
    const tabs = aperta ? `<span class="tbtabs" role="tablist">${[["esami", "Esami"], ["richieste", "Richieste"]].map(([k, t]) =>
      `<button type="button" role="tab" class="tbtab${scheda === k ? " on" : ""}" data-tbtab="${k}" aria-selected="${scheda === k}">${t}</button>`).join("")}</span>` : "";
    // in «Richieste»: il carrello al posto del riassunto, di «↻ Rileggi» e di «letti alle»
    if (scheda === "richieste") {
      const n = panel.selected.size;
      return tog + tabs + `<span class="tbsum">${n ? `<span class="nw">${n} ${n === 1 ? "esame" : "esami"}</span> nel carrello` : "Carrello vuoto"}</span>`;
    }
    // Il riassunto, poi SUBITO il comando (a destra la pill del pannello lo coprirebbe), poi quando si è letto.
    // Con un errore: l'errore e «↻ Riprova», con l'ultima lettura riuscita se c'è — mai «letti alle» accanto a un errore.
    const errore = !busy && !!(TB && TB.esito);
    const pdf = errore && TB.esitoPdf;   // (una copia sparita: «PDF non più su questo PC: ↻ Rileggi»)
    const cmd = pdf ? "↻ Rileggi" : comandoLettura({ mai: m.mai, errore, legge: busy });
    const titolo = m.mai ? "Legge i valori del laboratorio e i referti di questo paziente — come «⭳ Carica i valori» negli Esiti del pannello"
      : "Rilegge i valori del laboratorio e i referti non ancora salvati — come ↻ Rileggi negli Esiti del pannello";
    const sum = m.vuoto && !m.inArrivo ? (m.mai ? "Non ancora letti" : "Nessun esame né referto") : riassuntoTabella(m.conti, true);
    const vecchia = m.lettiAlle && Date.now() - m.lettiAlle > 3600e3;
    const letti = m.lettiAlle ? `<span class="tbletti${vecchia ? " vecchia" : ""}" title="${vecchia ? "Letti più di un'ora fa" : "Quando il pannello ha letto questi valori"}">letti alle ${hhmm(m.lettiAlle)}</span>` : "";
    const bottone = `<button type="button" class="tbcar" id="tbcar"${busy ? " disabled" : ""} title="${esc(titolo)}">${esc(cmd)}</button>`;
    const riass = `<span class="tbsum" title="${esc(sum.replace(/<[^>]+>/g, ""))}">${sum}</span>`;
    // «Valori non letti · 1 referto non letto — ↻ Riprova · ultima lettura riuscita alle HH:MM»
    if (errore) return tog + tabs + riass + `<span class="tbko" role="status">${esc(TB.esito)}${pdf ? ":" : " —"}</span>` + bottone
      + (m.lettiAlle ? `<span class="tbletti">ultima lettura riuscita alle ${hhmm(m.lettiAlle)}</span>` : "");
    // vuoto: «Nessun esame né referto · letti alle HH:MM · ↻ Rileggi»
    if (m.vuoto && !m.inArrivo) return tog + tabs + riass + (letti ? `<span class="tbsep">·</span>${letti}` : "") + bottone;
    return tog + tabs + riass + bottone + letti;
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
    const lab = `<section class="tbsez" aria-label="Laboratorio">
        <div class="tbh">Laboratorio${meta ? ` <span class="m">${meta}</span>` : ""}</div>
        ${m.attLab.length ? `<div class="tbatts">${m.attLab.map(rigaAtt).join("")}</div>` : ""}
        ${m.tab ? (m.tab.nRighe ? m.tab.html : `<div class="tbvuoto">Tutti nel range.</div>`)
          : `<div class="tbvuoto">${m.legge ? "Leggo i valori…" : "Nessun valore di laboratorio letto."}</div>`}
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
        : busy ? "leggo…" : err ? "non letto" : salvato ? "salvato su questo PC" : "testo non ancora letto";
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
    const ref = `<section class="tbsez" aria-label="Referti">
        <div class="tbh">Referti${nRef ? ` <span class="m">${[m.referti.length ? `${m.referti.length} ${m.referti.length === 1 ? "referto" : "referti"}` : "",
          m.attAltre.length ? `${m.attAltre.length} in corso` : ""].filter(Boolean).join(" · ")}</span>` : ""}</div>
        ${nRef ? `<div class="tbrefs">${m.referti.map(rigaRef).join("")}${m.attAltre.map(rigaIn).join("")}</div>` : `<div class="tbvuoto">Nessun referto.</div>`}
      </section>`;
    return lab + ref;
  }

  // «Richieste»: LA vista Richieste del pannello (viewIdle: lo stesso HTML, lo stesso stato — la
  // selezione, il quesito, il carrello —, legata dalla stessa legaRichieste), divisa in tre: in alto la
  // casella «Quesito o esame…» coi quesiti, in mezzo (scorre) i profili e gli esami in colonne, in
  // fondo, sempre in vista, la riga dell'ordine, il carrello e la Conferma.
  function tabellaRichieste(panel) {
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
  function tabellaRadiceRichieste() { return TB && TB.scheda === "richieste" && tabellaAperta() && TB.host.isConnected ? TB.root : null; }
  // le richieste partite da poco che la pagina non mostra ancora: «in corso», appena il pannello le vede
  function ordiniInCorso(panel) {
    const ep = String(panel.epDiQuesta() || "");
    const inPagina = new Set(Object.keys(printModel(document, location.href)));
    return (panel.ordini || []).filter((o) => String(o.ep || "") === ep && !o.visto && Array.isArray(o.nomi) && o.nomi.length
      && !["errore", "interrotto", "chiusa"].includes(o.stato) && (o.pubblico || {}).tono !== "err" && !(o.rid && inPagina.has(String(o.rid)))
      && Date.now() - (o.ts || 0) < 6 * 3600e3)
      .map((o) => ({ tipo: o.kind === "radio" ? "rx" : "lab", esami: o.nomi.map(String), when: o.ts ? hhmm(o.ts) : "", ts: 0, nostro: true }));
  }

  // In fondo a ogni render() del pannello: monta, aggiorna o toglie.
  function tabellaEsami(panel) {
    try {
      if (!tabellaAccesa() || extPersa()) return tabellaTogli();
      const perche = tabellaPerche(panel);
      if (perche) {
        // (accesa, sulla pagina di un paziente: perché qui no — le altre pagine non sono notizie)
        if (panel && panel.pageType === "patient" && !LAVORO && !PONTE_VALORI) tabellaDice(panel, `non la metto: ${perche}`);
        return tabellaTogli();
      }
      const ep = panel.epDiQuesta();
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
        host.style.cssText = "display:block;margin:0;padding:0;border:0";
        const root = host.attachShadow({ mode: "open" });
        root.innerHTML = `<style>${COLORS}${TAB_CSS}</style><div class="tb"><div class="tbbar"></div><div class="tbcorpo" id="tbcorpo"><div class="tbin"></div></div></div>`;
        TB = { host, root, box: root.querySelector(".tb"), bar: root.querySelector(".tbbar"), corpo: root.querySelector(".tbcorpo"), inn: root.querySelector(".tbin"),
          ep, h: 0, html: "", barra: "", espansi: new Set(), cresci: false, carica: false, esito: "",
          scheda: "esami" };   // (si parte sempre dagli Esiti: le Richieste sono un'azione, non uno stato da ricordare)
        tabellaLega(panel);
        p.dopo.parentNode.insertBefore(host, p.dopo);
        tabellaDice(panel, `montata — ${p.via}`);
      }
      tabellaDisegna(panel);
    } catch (e) {
      try { panel.log(`${now()}  Tabella esami: ${e && e.message}`); } catch { /* niente */ }
    }
  }

  function tabellaTetto() { return Math.max(TAB_MIN_PX, Math.min(TAB_TETTO_PX, innerHeight - TAB_TETTO_MARGINE)); }

  function tabellaDisegna(panel, { misura: misura0 = false } = {}) {
    let misura = misura0;
    const aperta = tabellaAperta();
    const m = tabellaModello(panel);
    const barra = tabellaBarra(panel, m, aperta);
    if (barra !== TB.barra) { TB.bar.innerHTML = barra; TB.barra = barra; }
    TB.box.classList.toggle("aperta", aperta);
    if (!aperta) { TB.corpo.hidden = true; if (misura) TB.h = 0; return; }   // (chiuso: si misura riaprendo)
    const rich = TB.scheda === "richieste";
    // vuoto (letto, niente; o mai letto e niente in arrivo): negli Esiti il corpo non c'è, resta la barra.
    // Le Richieste invece restano usabili: lì il corpo c'è sempre.
    const nascosto = !rich && m.vuoto && !m.inArrivo;
    TB.box.classList.toggle("vuota", nascosto);
    if (nascosto) { TB.corpo.hidden = true; return; }
    TB.corpo.hidden = false;
    const esami = tabellaCorpo(panel, m);
    TB.corpo.classList.toggle("rq", rich);
    const html = rich ? tabellaRichieste(panel) : esami;
    const nuovo = html !== TB.html;
    if (nuovo) {
      // (il fuoco, se l'ha messo il medico nella nostra casella, resta lì; lo scorrimento pure)
      const a = TB.root.activeElement, fid = a && a.id && /^(INPUT|TEXTAREA)$/.test(a.tagName) ? a.id : "";
      const sel = fid ? [a.selectionStart, a.selectionEnd] : null;
      const sc = TB.corpo.scrollTop, mz = TB.inn.querySelector(".tbrqmezzo"), scm = mz ? mz.scrollTop : 0;
      TB.inn.innerHTML = html;
      TB.html = html;
      // il passaggio del mouse della Compatta (data-spiega) qui è il title di sempre
      for (const el of TB.inn.querySelectorAll("[data-spiega]:not([title])")) el.setAttribute("title", el.getAttribute("data-spiega"));
      TB.corpo.scrollTop = sc;
      if (rich) {
        const mz2 = TB.inn.querySelector(".tbrqmezzo");
        if (mz2) mz2.scrollTop = scm;
        panel.legaRichieste(TB.root, { pannello: false });   // gli stessi gesti del pannello, sulla stessa selezione
        tabellaBlocca(panel);
        const f = fid ? TB.root.getElementById(fid) : null;
        if (f) { f.focus({ preventScroll: true }); try { f.setSelectionRange(sel[0], sel[1]); } catch { /* niente */ } }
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
    TB.corpo.style.height = Math.max(TB.h, Math.min(TAB_RICH_MIN, tabellaTetto())) + "px";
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
      if (t.closest("#tbtog")) {
        store.set(TAB_APERTA, !tabellaAperta());
        return tabellaDisegna(panel, { misura: true });
      }
      if (t.closest("#tbcar")) return tabellaCarica(panel);
      // le schede: Esami | Richieste (l'altezza non cambia)
      const tab = t.closest("[data-tbtab]");
      if (tab) { const k = tab.getAttribute("data-tbtab"); if (k !== TB.scheda) { TB.scheda = k; tabellaDisegna(panel); } return; }
      // la riga dell'ordine: «Stampa» (le etichette pronte: un tocco, è il medico che vuole il dialogo) e «Apri il carrello»
      const az = t.closest("[data-tbord]");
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

  // «↻ Rileggi» (la prima volta «⭳ Carica i valori»): quello che fa ↻ Rileggi negli Esiti del pannello, né più né
  // meno — caricaValori (lo storico del portale, o le finestre Risultati) e
  // poi caricaReferti (i salvati si chiedono al service worker; quelli che
  // mancano, due alla volta con la pausa a caso, l'identità controllata).
  // Solo da un clic. Il riquadro, dopo, può crescere fino al tetto.
  async function tabellaCarica(panel) {
    const m = tabellaModello(panel);
    if (!TB || TB.carica || m.occupato) return;
    TB.carica = true; TB.cresci = true; TB.esito = ""; TB.esitoPdf = false;
    panel.log(`${now()}  Tabella esami: «Carica» — rileggo i valori e i referti che mancano`);
    tabellaDisegna(panel);
    try {
      await panel.caricaValori().catch(() => {});
      await panel.caricaReferti().catch(() => {});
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
    segnaVisti(panel.episodeId, [id]);
    const buf = bufDaB64(g.data);
    if (!(await panel.vediReferto(e, buf).catch(() => false))) {
      const url = URL.createObjectURL(new Blob([buf], { type: "application/pdf" }));
      openTab(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    panel.render();
  }

  // Lo stile del riquadro (sopra quello del pannello, COLORS, da cui prende la vista Compatta dei valori)
  const TAB_CSS = `
    :host { display: block !important; margin: 10px 0 12px !important; }
    @media print { :host { display: none !important; } }
    table { font-size: inherit; }   /* la pagina è in quirks mode: le tabelle non erediterebbero la misura */
    .tb { border: 1px solid #D5DEE8; border-radius: 8px; background: #fff; color: var(--testo); font-size: 12.5px; line-height: 1.35;
          overflow: hidden; font-variant-numeric: tabular-nums; text-align: left; }
    .tbbar { display: flex; align-items: center; gap: 14px; min-height: 52px; padding: 6px 14px 6px 6px; background: #F6F8FB; }
    .tb.aperta .tbbar { border-bottom: 1px solid #E3E8EF; }
    .tbtog { flex: none; display: inline-flex; align-items: center; gap: 10px; height: 40px; padding: 0 18px 0 12px; border: 0; border-radius: 7px;
             background: #16232E; color: #fff; font-size: 14px; font-weight: 700; letter-spacing: .01em; cursor: pointer; }
    .tbtog:hover { background: #26394A; }
    .tbtog:focus-visible, .tbcar:focus-visible, .tbapri:focus-visible { outline: 2px solid var(--azione); outline-offset: 2px; }
    .tbsw { position: relative; flex: none; width: 30px; height: 18px; border-radius: 999px; background: #5B6B7A; }
    .tbsw i { position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: left .15s; }
    .tb.aperta .tbsw { background: #4C9BE8; }
    .tb.aperta .tbsw i { left: 14px; }
    .tbsum { flex: 0 1 auto; min-width: 0; color: #35506B; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tbsum b.f { color: var(--err); font-weight: 700; }
    .tbsum .nw { color: var(--azione); font-weight: 700; }
    .tbdx { flex: none; display: flex; align-items: baseline; gap: 14px; font-size: 12px; color: var(--neutro); white-space: nowrap; }
    /* «↻ Rileggi»: un bottone vero, alto 28 px, subito dopo il riassunto */
    .tbcar { flex: none; height: 28px; padding: 5px 10px; border: 1px solid #C4D0DC; border-radius: 6px; background: #fff; color: var(--azione);
             font-size: 12.5px; font-weight: 600; line-height: 16px; cursor: pointer; white-space: nowrap; }
    .tbcar:hover:enabled { border-color: var(--azione); background: #F4F8FB; }
    .tbcar:disabled { color: var(--neutro); background: #F6F8FB; cursor: default; }
    .tbletti { flex: none; font-size: 12px; color: var(--neutro); white-space: nowrap; }
    .tbletti.vecchia { color: #8A5A00; font-weight: 600; }   /* più di un'ora fa: ambra, come nel pannello */
    .tbsep { flex: none; color: var(--neutro); margin: 0 -8px; }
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
    .tbtabs { flex: none; display: flex; align-items: stretch; gap: 2px; align-self: stretch; margin-left: 2px; }
    .tbtab { border: 0; background: none; padding: 0 10px; font-size: 13px; font-weight: 600; color: var(--neutro); cursor: pointer;
             border-bottom: 2px solid transparent; margin-bottom: -7px; }
    .tbtab:hover { color: var(--testo); }
    .tbtab.on { color: var(--azione); border-bottom-color: var(--azione); }
    .tbtab:focus-visible { outline: 2px solid var(--azione); outline-offset: -2px; }
    .tbsum .nw { font-weight: 700; }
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
  `;
