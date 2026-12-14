//@frammento 05-utili.js — UTILS: sleep/esc, copia negli appunti, sorveglianza di chi scrive, codifica windows-1252,
//@ fetchDoc (con la traccia dei passi), serializzazione dei form.
  // ================================================================ UTILS
  const sleep = (ms, signal) => new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    if (signal) signal.addEventListener("abort", () => { clearTimeout(t); rej(new DOMException("Aborted", "AbortError")); }, { once: true });
  });
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const now = () => new Date().toLocaleTimeString("it-IT");

  // Copiare negli appunti. navigator.clipboard non esiste sulle origini non
  // sicure (il portale clinico è http://): lì si passa dal vecchio
  // execCommand, che invece funziona. Un pulsante «copia» non deve dipendere
  // da quale delle due pagine si ha davanti.
  // il lampo sul pulsante dopo una copia: era ricopiato in sette punti
  function segnaCopia(b, ok, riposo = "⧉ Copia", ms = 2000) {
    if (!b) return ok;
    b.textContent = ok ? "✓ copiato" : "non riuscito";
    setTimeout(() => { if (b.isConnected) b.textContent = riposo; }, ms);
    return ok;
  }
  async function copiaTesto(text) {
    const t = String(text ?? "");
    try { await navigator.clipboard.writeText(t); return true; } catch { /* ripiego qui sotto */ }
    let ok = false;
    try {
      const ta = document.createElement("textarea");
      ta.value = t;
      ta.style.cssText = "position:fixed;left:-9999px;top:0";
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand("copy");
      ta.remove();
    } catch { ok = false; }
    return ok;
  }

  // Controlled hard-stop carrying a headline + body the UI can render loudly.
  class StopError extends Error {
    constructor(head, body = "") { super(body ? `${head} — ${body}` : head); this.head = head; this.body = body; }
  }

  // Una pagina a cui ci ha portato il PANNELLO si apre con la finestra
  // aperta; una a cui è arrivato il medico dal gestionale, con la pill.
  const nav = (url) => {
    try { sessionStorage.setItem("psassist:navPannello.v1", JSON.stringify(Date.now())); } catch { /* niente */ }
    location.href = url;
  };
  const openTab = (url, name) => { if (INFERMERIA) infRifiuta("scheda", "nessuna scheda si apre da questa build"); return window.open(url, name); };

  // Il medico sta scrivendo nel gestionale? Una navigazione decisa dal
  // programma (errore → carrello, revisione, conferma sospesa) non deve mai
  // portarsi via quello che ha sotto le dita: un campo col cursore dentro, un
  // campo cambiato e non salvato, un tasto premuto da poco. Allora non si va:
  // lo dice la pill, e un tocco porta dove si sarebbe andati.
  const TASTO_MS = 15e3;
  const scrittura = { tasto: 0, cambiato: false, toccato: false, nostri: new WeakSet(), attivo: false, pannello: 0, campoPannello: false };
  const dalGestionale = (e) => e.isTrusted && !(e.composedPath ? e.composedPath() : []).some((x) => x && x.id === "psassist-host");
  const nelPannello = (e) => (e.composedPath ? e.composedPath() : []).some((x) => x && x.id === "psassist-host");
  const NON_SCRITTURA = /^(button|submit|reset|image|hidden|checkbox|radio|file|range|color)$/i;
  const eCampo = (el) => !!el && el.id !== "psassist-host" && (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT"
    || (el.tagName === "INPUT" && !NON_SCRITTURA.test(el.type || "")));
  // L'ultimo clic o tasto del medico — nel gestionale o nel pannello, in
  // qualunque scheda (la memoria del browser), non nella scheda di stampa:
  // dopo un ordine il dialogo delle etichette si apre da solo SOLO se dalla
  // Conferma non ha toccato niente (toccatoDopo). Se no, un tocco su «Stampa».
  const TOCCO = "tocco.v1";
  let toccoQui = 0, toccoScritto = 0, toccoT = 0;
  const nellaStampa = (e) => (e.composedPath ? e.composedPath() : []).some((x) => x && x.id === "psassist-print");
  // (3.98.6) un tasto non scrive nella memoria del browser: al più una scrittura al secondo, e l'ultima arriva
  // sempre (un secondo dopo). Ogni scrittura è un «storage» in tutte le altre schede del gestionale.
  const TOCCO_OGNI_MS = 1000;
  function scriviTocco() {
    toccoT = 0;
    toccoScritto = Date.now();
    try { localStorage.setItem(NS + TOCCO, String(toccoQui)); } catch { /* resta quello di questa scheda */ }
  }
  function segnaTocco() {
    toccoQui = Date.now();
    if (toccoT) return;
    const fa = toccoQui - toccoScritto;
    if (fa >= TOCCO_OGNI_MS) scriviTocco();
    else toccoT = setTimeout(scriviTocco, TOCCO_OGNI_MS - fa);
  }
  function toccatoDopo(t) {
    if (!t) return false;
    let l = 0;
    try { l = Number(localStorage.getItem(NS + TOCCO)) || 0; } catch { l = 0; }
    return Math.max(l, toccoQui) > t;
  }
  // il momento in cui il medico ha premuto Conferma (il giro, la conferma dal pannello o dal gestionale), in questa scheda
  const PREMUTO = "premuto.v1";
  // La Conferma dal pannello in questa pagina («Conferma per …», «Conferma e
  // stampa»): una volta sola, finché la pagina non se ne va. La Conferma vera
  // torna in 3–14 s, e intanto la pagina col bottone è ancora lì: un secondo
  // tocco manderebbe la stessa richiesta due volte. Il testo che i due bottoni
  // mostrano, spenti: «Confermo…», o perché non premono (confermaGiaPartita).
  let confermaPannello = "";
  function osservaScrittura() {
    if (scrittura.attivo) return;
    scrittura.attivo = true;
    document.addEventListener("keydown", (e) => { if (e.isTrusted && !nellaStampa(e)) segnaTocco(); }, { capture: true, passive: true });
    document.addEventListener("pointerdown", (e) => { if (e.isTrusted && !nellaStampa(e)) segnaTocco(); }, { capture: true, passive: true });
    document.addEventListener("keydown", (e) => {
      if (dalGestionale(e)) { scrittura.tasto = Date.now(); scrittura.toccato = true; }
      else if (e.isTrusted && nelPannello(e)) {
        // nel pannello si scrive in un suo campo; Ctrl+Invio è «Conferma», non scrivere
        const t = e.composedPath()[0];
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { scrittura.pannello = 0; scrittura.campoPannello = false; }
        else if (eCampo(t)) { scrittura.pannello = Date.now(); scrittura.campoPannello = true; }
      }
    }, { capture: true, passive: true });
    // il cursore in un campo conta se ce l'ha messo lui (un campo col fuoco
    // automatico, appena caricata la pagina, non è qualcuno che scrive);
    // nel pannello, un tocco su un bottone («Conferma») vuol dire che ha smesso
    document.addEventListener("pointerdown", (e) => {
      if (dalGestionale(e)) scrittura.toccato = true;
      else if (e.isTrusted && nelPannello(e)) {
        scrittura.campoPannello = eCampo(e.composedPath()[0]);
        if (!scrittura.campoPannello) scrittura.pannello = 0;
      }
    }, { capture: true, passive: true });
    const cambia = (e) => { if (dalGestionale(e) && eCampo(e.target)) scrittura.cambiato = true; };
    // (3.98.6: tutti passivi, e a ogni tasto solo un numero e un sì: niente memoria del browser, niente pagina da guardare)
    document.addEventListener("input", cambia, { capture: true, passive: true });
    document.addEventListener("change", cambia, { capture: true, passive: true });
  }
  // Nel pannello: il cursore in un suo campo (messo lì da lui), o un tasto da
  // poco in un suo campo. Conta solo per quello che lo interromperebbe adesso
  // (il dialogo di stampa), non per cambiare pagina.
  function scriveNelPannello() {
    const h = document.getElementById("psassist-host");
    const a = h && document.activeElement === h && h.shadowRoot ? h.shadowRoot.activeElement : null;
    return (scrittura.campoPannello && !!a && eCampo(a)) || Date.now() - scrittura.pannello < TASTO_MS;
  }
  // perché adesso non si cambia pagina ("" = si può). `adesso`: sta scrivendo
  // in questo momento (il cursore in un campo, un tasto da poco) — quello che
  // un dialogo di stampa interromperebbe; un campo cambiato e lasciato no.
  function staScrivendo(adesso = false) {
    if (scrittura.toccato && eCampo(document.activeElement)) return "cursore in un campo";
    if (adesso && scriveNelPannello()) return "scrivi nel pannello";
    if (adesso) return Date.now() - scrittura.tasto < TASTO_MS ? "un tasto premuto da poco" : "";
    if (scrittura.cambiato) return "un campo modificato";
    // il testo scritto prima che il programma arrivasse (il bookmarklet si clicca dopo).
    // Non nella scheda di un ordine: quella pagina l'ha aperta il programma, e
    // un campo diverso dal suo valore di partenza lì l'ha cambiato la pagina.
    if (!LAVORO) for (const t of document.querySelectorAll("textarea")) {
      if (!scrittura.nostri.has(t) && t.value !== t.defaultValue) return "un campo modificato";
    }
    if (Date.now() - scrittura.tasto < TASTO_MS) return "un tasto premuto da poco";
    return "";
  }

  // ---- Il medico scrive in un campo NOSTRO (3.98.6) ----
  // Dal PC vero: «a ogni tasto un ritardo, e il Bloc Maiusc si azzera; anche nella terapia, perché cerca».
  // Le regole, per ogni campo: (1) un tasto non aspetta niente — nei gestori solo cose da poco; (2) il campo
  // resta lo stesso nodo mentre si scrive: si rifà quello che gli sta intorno, mai lui (né il fuoco, né il
  // cursore); (3) quello che ha scritto resta com'è — si normalizza solo la copia per cercare; (4) una ricerca
  // parte mezzo secondo dopo l'ultimo tasto, un tasto nuovo la rimanda, e una risposta per un testo vecchio
  // non si mostra; un'anteprima locale (la riga «Inserisci: …») si rifà al più una volta per fotogramma;
  // (5) mentre cerca lo dice nell'elenco («Cerco…»), mai nel campo.
  const CERCA_PAUSA_MS = 500;      // una ricerca: mezzo secondo dopo l'ultimo tasto
  const DISEGNO_PAUSA_MS = 1500;   // un ridisegno da fuori (dati arrivati, il tempo che passa) aspetta la pausa
  const TESTO_PAUSA_MS = 30e3;     // …in un testo lungo (una textarea) aspetta che l'abbia lasciato
  // l'ultimo «input» in un nostro campo: quando, e quale (ascoltaBattute)
  const battuta = { t: 0, el: null };
  const TIPI_TESTO = /^(text|search|tel|email|url|password)$/i;   // (un numero — le copie — no: si cambia e si lascia)
  const eTesto = (el) => !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && TIPI_TESTO.test(el.type || "text")));
  // Su una radice nostra (il pannello, la Tabella esami): quando si scrive, e quando si smette di scrivere
  // (Invio, Esc, Tab, F2, una scorciatoia col Ctrl, un tocco: un gesto, non una lettera — quello che ne segue non
  // aspetta. Il Maiusc e il Bloc Maiusc no: sono lettere che stanno arrivando).
  function ascoltaBattute(root) {
    root.addEventListener("input", (e) => {
      const t = e.composedPath ? e.composedPath()[0] : e.target;
      if (eTesto(t)) { battuta.t = performance.now(); battuta.el = t; }
    }, { capture: true, passive: true });
  }
  // (3.99.0) i gesti si ascoltano sulla finestra, per primi: Esc e F2 del pannello (e il filtro dei Pazienti) li
  // fermano lì, alla finestra, prima che arrivino alla radice — e il ridisegno che ne segue non deve aspettare
  addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "Escape" || e.key === "Tab" || /^F\d+$/.test(e.key) || ((e.ctrlKey || e.metaKey) && !e.altKey)) battuta.t = 0;
  }, { capture: true, passive: true });
  addEventListener("pointerdown", () => { battuta.t = 0; }, { capture: true, passive: true });
  // Sta scrivendo in un campo di `root`, col cursore ancora lì? Quanto manca alla pausa (ms), o 0.
  function staBattendo(root) {
    const el = battuta.el;
    if (!el || !battuta.t || !el.isConnected) return 0;
    const r = el.getRootNode();
    if ((root && r !== root) || r.activeElement !== el) return 0;
    return Math.max(0, (el.tagName === "TEXTAREA" ? TESTO_PAUSA_MS : DISEGNO_PAUSA_MS) - (performance.now() - battuta.t));
  }
  // Una ricerca che aspetta la pausa. f() la (ri)arma; f.ora() la fa subito (Invio); f.annulla(). La funzione
  // riceve `vale()`: falso appena un tasto (o un annullo) è arrivato dopo di lei — la sua risposta si butta.
  function dopoPausa(fn, ms = CERCA_PAUSA_MS) {
    let t = 0, gen = 0;
    const via = () => { t = 0; const g = gen; return fn(() => g === gen); };
    const f = () => { clearTimeout(t); gen++; t = setTimeout(via, ms); };
    f.ora = () => { clearTimeout(t); gen++; return via(); };
    f.annulla = () => { clearTimeout(t); t = 0; gen++; };
    f.inAttesa = () => !!t;
    return f;
  }
  // Un'anteprima tutta locale: al più una volta per fotogramma, fuori dal tasto. f.ora(): subito.
  function perFotogramma(fn) {
    let r = 0;
    const f = () => { if (!r) r = requestAnimationFrame(() => { r = 0; fn(); }); };
    f.ora = () => { if (r) cancelAnimationFrame(r); r = 0; fn(); };
    return f;
  }
  // Una scrittura che può aspettare (la bozza, lo stato dell'interfaccia): l'ultima, dopo `ms` senza tasti.
  function piuTardi(fn, ms = 400) {
    let t = 0;
    const f = () => { clearTimeout(t); t = setTimeout(() => { t = 0; fn(); }, ms); };
    f.ora = () => { if (!t) return; clearTimeout(t); t = 0; fn(); };
    f.annulla = () => { clearTimeout(t); t = 0; };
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
  // Un ascolto legato a un elemento una volta sola (il campo tenuto da rifaiTenendo li ha già).
  const primaVolta = (el, k) => { if (!el) return false; const s = el._psaLegati || (el._psaLegati = new Set()); if (s.has(k)) return false; s.add(k); return true; };
  // Il campo di testo col fuoco in `root`, e dove ha il cursore (per rimetterlo uguale dopo un ridisegno).
  function cursoreDi(root) {
    const a = root && root.activeElement;
    if (!eTesto(a) || !a.id) return null;
    try { return { id: a.id, a: a.selectionStart, b: a.selectionEnd, dir: a.selectionDirection || "none", su: a.scrollTop }; } catch { return { id: a.id, a: null }; }
  }
  // …e rimesso: il fuoco (se non è andato altrove) e lo stesso cursore.
  function rimettiCursore(root, c, fuocoLibero = true) {
    const el = c && root.getElementById ? root.getElementById(c.id) : null;
    if (!eTesto(el)) return;
    if (root.activeElement !== el) { if (!fuocoLibero) return; el.focus({ preventScroll: true }); }
    if (c.a == null) return;
    try { if (el.selectionStart !== c.a || el.selectionEnd !== c.b) el.setSelectionRange(c.a, c.b, c.dir); el.scrollTop = c.su; } catch { /* niente */ }
  }

  function param(url, name) {
    try { return new URL(url, location.href).searchParams.get(name); } catch { return null; }
  }

  // --- windows-1252 form body encoder --------------------------------------
  // application/x-www-form-urlencoded in the page charset, like a real form
  // submit: space → "+", bytes outside the safe set → %XX of the win1252
  // byte, characters not representable in win1252 → HTML numeric reference.
  const W1252_EXTRA = { // unicode → win1252 byte for the 0x80–0x9F specials
    0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85,
    0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
    0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92,
    0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
    0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C,
    0x017E: 0x9E, 0x0178: 0x9F,
  };
  function encodeW1252Component(str) {
    let out = "";
    for (const ch of String(str)) {
      const cp = ch.codePointAt(0);
      let byte = null;
      if (cp <= 0x7F) byte = cp;
      else if (cp >= 0xA0 && cp <= 0xFF) byte = cp;
      else if (W1252_EXTRA[cp] !== undefined) byte = W1252_EXTRA[cp];
      if (byte === null) { out += encodeW1252Component(`&#${cp};`); continue; }
      if (byte === 0x20) out += "+";
      else if ((byte >= 0x30 && byte <= 0x39) || (byte >= 0x41 && byte <= 0x5A) || (byte >= 0x61 && byte <= 0x7A) || byte === 0x2A || byte === 0x2D || byte === 0x2E || byte === 0x5F) {
        out += String.fromCharCode(byte);
      } else out += "%" + byte.toString(16).toUpperCase().padStart(2, "0");
    }
    return out;
  }
  const encodeFormBody = (pairs) => pairs.map(([k, v]) => encodeW1252Component(k) + "=" + encodeW1252Component(v)).join("&");

  // --- fetch + parse --------------------------------------------------------
  // Returns {doc, url} where url is the FINAL response URL — every href or
  // action extracted from doc must be resolved against it (DOMParser docs
  // inherit the creating page's URL, which is NOT the fetched page's URL).
  // La TRACCIA di un ordine: ogni pagina che il motore legge o manda mentre
  // lavora (quando, quanto ci ha messo, com'è andata, quali esami mostrava il
  // carrello, la pagina di accesso, un messaggio del gestionale). Serve al
  // registro degli errori per distinguere un problema del server da uno
  // nostro sui casi difficili («non risulta nel carrello», «non confermata»).
  // Solo numeri e codici: niente nomi. Nessuna richiesta in più.
  let TRACCIA = null;
  function avvisoGestionale(doc) {
    const el = doc.querySelector(".AFCErrorDataTD, .AFCError, .AFCErrorTD, font.AFCErrorDataTD");
    let t = el ? el.textContent : "";
    if (!t) for (const s of doc.querySelectorAll("script:not([src])")) { const m = /\balert\(\s*(['"])(.{1,300}?)\1\s*\)/.exec(s.textContent || ""); if (m) { t = m[2]; break; } }
    return String(t || "").replace(/\s+/g, " ").trim().slice(0, 200);
  }
  function annotaPasso(url, method, t0, err, r) {
    const T = TRACCIA;
    if (!T || !T.attiva || T.passi.length >= 120) return;
    let u = null;
    try { u = new URL(url, location.href); } catch { return; }
    const p = u.searchParams;
    const passo = { t: t0 - T.t0, ms: Date.now() - t0, m: method, pagina: p.get("MVPG") || p.get("ccsForm") || u.pathname.split("/").pop(),
      ...(p.get("Insert") ? { insert: p.get("PRESTAZIONE") || "" } : {}), ...(p.get("Delete") ? { delete: p.get("PRESTAZIONE") || "" } : {}),
      esito: err ? String(err.head || err.name || err.message || err).slice(0, 80) : "ok" };
    if (r && r.doc) {
      if (classify(r.doc) === "login") passo.login = true;
      if (/RcsRichiestaPrestazioniRicercaErogatore/.test(r.url)) {
        try { const em = examModel(r.doc, r.url); passo.carrello = em.exams.filter((e) => e.isDel).map((e) => String(e.code)); } catch { /* niente */ }
      }
      const av = avvisoGestionale(r.doc);
      if (av) passo.avviso = av;
    }
    T.passi.push(passo);
  }
  const riassuntoTraccia = () => {
    const T = TRACCIA;
    return T ? { ordine: T.ordine, esami: T.esami, scheda: T.scheda, visibile: T.visibile, nascostaDopo: T.nascosta || false,
      durata: Date.now() - T.t0, riprova: T.riprova, ...(T.ricreata ? { ricreata: true } : {}), passi: T.passi } : null;
  };
  async function fetchDoc(url, opts = {}) {
    const t0 = Date.now();
    const annota = (e, r) => { try { annotaPasso(url, opts.method || "GET", t0, e, r); } catch { /* la traccia non ferma mai il motore */ } };
    try {
      const r = await fetchDocVero(url, opts);
      annota(null, r);
      return r;
    } catch (e) { annota(e, null); throw e; }
  }
  // ------------------------------------------------ LA PORTA DELLA BUILD INFERMERIA (3.99.3)
  // In questa build ogni richiesta della pagina passa di qui (fetchDocVero, fetchPdf; openTab e la replica del
  // visualizzatore sono chiuse del tutto): solo GET, senza corpo, nell'origine della pagina, e solo questi indirizzi —
  //   1. «pagina»: una finestra Risultati che QUESTA pagina indica (il link «Visualizza Risultati» di una sua riga:
  //      …/RcsAccessiRisultatiElenco.do con un solo RCS_ACCESSO_ID=<numero>, identico al link della pagina);
  //   2. «pdf», il primo passo: il rinvio di un referto che QUESTA pagina indica (il link «REFERTO» di una sua riga:
  //      …/Sa4ViewerExtRedirect.do?…, identico al link della pagina);
  //   3. «pdf», i passi dopo (al più due, dal visualizzatore che quel rinvio ha dato): un indirizzo dello stesso sito
  //      che è un documento — nel PERCORSO uploaddownloadservlet, jasperservlet, get_pdf, refertostream, o che finisce
  //      in .pdf (INF_PDF); della query solo `mimetype=application/pdf`; mai con un MVPG (infDocumento) —, mai un modulo
  //      che scrive (ccsForm, Insert, Delete, Update) né
  //      un'uscita. I passi si prendono solo dal meta refresh e dai src di frame/iframe/embed/object (fetchPdf), mai da
  //      un link, un modulo, un window.open o il testo di uno script; e un rinvio HTTP non si segue mai da sé
  //      (redirect: "manual": il rinvio è un'eccezione, annotata — infRinvio).
  // Tutto il resto: un'eccezione, nel Registro e in INF_RIFIUTI. Niente POST, niente moduli, niente clic sui bottoni
  // del gestionale, niente schede, niente portale (un rinvio fuori dal sito si ferma in fetchPdf, come sempre).
  const INF_RIFIUTI = [];
  // chi è nel gestionale (un'impronta del nome della testata, mai il nome) e l'episodio della pagina: le chiavi di
  // quello che il service worker tiene per questa build (infCache, i referti). Vuoti: niente si tiene.
  let INF_OP = "", INF_EP = "";
  // (i soli punti d'arrivo di un documento: niente «viewer», «report», «stampa» — nomi che anche una pagina qualunque ha)
  // (Fix 3.99.3) nel PERCORSO, mai nell'indirizzo intero: `…/menuPsoEpisodio.do?MVPG=PsoRichiestaCreaRcs&r=get_pdf`
  // passava. Della query vale solo il parametro `mimetype=application/pdf` (infDocumento); e un passo con un MVPG — una
  // pagina del gestionale, non un documento — è rifiutato comunque.
  const INF_PDF = /uploaddownloadservlet|jasperservlet|get_pdf|refertostream/i;
  function infDocumento(u) {
    if ([...u.searchParams.keys()].some((k) => /^mvpg$/i.test(k))) return "un passo che non è un documento (una pagina del gestionale: MVPG)";
    const mime = u.searchParams.getAll("mimetype");
    if (INF_PDF.test(u.pathname) || /\.pdf$/i.test(u.pathname) || (mime.length === 1 && /^application\/pdf$/i.test(mime[0]))) return "";
    return "un passo che non è un documento";
  }
  const INF_SCRIVE = /[?&](ccsForm|Insert|Delete|Update|Save|Salva|Conferma)=|logout|logoff|signout|esci\b/i;
  function infRifiuta(cosa, dettaglio) {
    const d = String(dettaglio || "").slice(0, 160);
    INF_RIFIUTI.push({ ts: Date.now(), cosa, dettaglio: d });
    if (INF_RIFIUTI.length > 50) INF_RIFIUTI.shift();
    try { console.warn(`PS Assist · Stampa Infermeria: rifiutato (${cosa}) — ${d}`); } catch { /* niente */ }
    try { if (PANNELLO) PANNELLO.log(`${now()}  Infermeria: rifiutato (${cosa}) — ${d}`); } catch { /* niente */ }
    throw Object.assign(new StopError("Non in questa build", `${cosa}: ${d}`), { infermeria: true });
  }
  // Il solo indirizzo, senza i numeri del paziente: per il Registro e le eccezioni.
  const infDove = (u) => { try { const x = new URL(u, location.href); return x.origin + x.pathname; } catch { return "indirizzo non valido"; } };
  // `pagina`: { risultati: [url…], referti: [url…] } — i link della pagina aperta (la scheda del paziente)
  function infPermessa({ url, method = "GET", body = null, tipo = "pagina", hop = 0, base = location.href, pagina = null } = {}) {
    if (String(method).toUpperCase() !== "GET") return `metodo ${method}`;
    if (body != null) return "con un corpo";
    let u;
    try { u = new URL(url, base); } catch { return "indirizzo non valido"; }
    let origine = "";
    try { origine = new URL(base).origin; } catch { /* sotto */ }
    if (u.origin !== origine) return `fuori dal gestionale (${u.origin})`;
    if (INF_SCRIVE.test(u.href)) return "un indirizzo che scrive o esce";
    const p = pagina || { risultati: [], referti: [] };
    if (tipo === "pagina") {
      if (!/\/RcsAccessiRisultatiElenco\.do$/i.test(u.pathname)) return "non è una finestra Risultati";
      if (u.searchParams.getAll("RCS_ACCESSO_ID").length !== 1 || !/^\d{1,20}$/.test(u.searchParams.get("RCS_ACCESSO_ID"))) return "finestra Risultati senza il suo numero";
      if (!p.risultati.includes(u.href)) return "finestra Risultati che questa pagina non indica";
      return "";
    }
    if (tipo === "pdf") {
      if (hop === 0) {
        if (!/\/Sa4ViewerExtRedirect\.do$/i.test(u.pathname)) return "non è il rinvio di un referto";
        if (!p.referti.includes(u.href)) return "referto che questa pagina non indica";
        return "";
      }
      if (hop > 2) return "troppi passi";
      return infDocumento(u);
    }
    return `richiesta di tipo ${tipo}`;
  }
  // I link della pagina aperta (letti a ogni richiesta: la pagina non cambia sotto, ma non si tiene niente di vecchio)
  const infPagina = () => ({
    risultati: risultatiModel(document, location.href).map((r) => r.url),
    referti: refertiModel(document, location.href).map((r) => r.url),
  });
  // un rinvio HTTP (302…) nella build Infermeria: non si segue (redirect: "manual" dà una risposta opaca), si dice
  function infRinvio(res, url) {
    if (INFERMERIA && res && (res.type === "opaqueredirect" || (res.status >= 300 && res.status < 400))) infRifiuta("rinvio", `il server rimanda altrove: non lo seguo · ${infDove(url)}`);
  }
  function infPorta(o) {
    if (!INFERMERIA) return;
    const no = infPermessa({ ...o, pagina: infPagina() });
    if (no) infRifiuta(o.tipo === "pdf" ? "referto" : "richiesta", `${no} · ${String(o.method || "GET").toUpperCase()} ${infDove(o.url)}`);
  }

  async function fetchDocVero(url, { method = "GET", body = null, signal } = {}) {
    infPorta({ url, method, body, tipo: "pagina" });   // (la build Infermeria: solo le finestre Risultati della pagina)
    // Enforce, not just promise, that nothing ever leaves the hospital origin.
    const target = new URL(url, location.href);
    if (target.origin !== location.origin) {
      throw new StopError("Richiesta fuori dall'ospedale bloccata", `destinazione inattesa: ${target.origin}`);
    }
    await cancelloMotore(signal);   // un motore al lavoro altrove: si aspetta che finisca
    // Own timeout composition (AbortSignal.any needs Chrome 116+; hospital
    // Chromes can be older and a hung request must never hang the run).
    const ctl = new AbortController();
    const tid = setTimeout(() => ctl.abort(new DOMException("Timeout", "TimeoutError")), TIMEOUT_MS);
    const onAbort = () => ctl.abort(new DOMException("Aborted", "AbortError"));
    if (signal) {
      if (signal.aborted) { clearTimeout(tid); throw new DOMException("Aborted", "AbortError"); }
      signal.addEventListener("abort", onAbort, { once: true });
    }
    let res, buf;
    try {
      res = await fetch(target.href, {
        method, body, signal: ctl.signal,
        credentials: "same-origin",
        cache: "no-store",
        redirect: INFERMERIA ? "manual" : "follow",   // (la build Infermeria: nessun rinvio seguito da sé — infRinvio)
        headers: method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : undefined,
      });
      infRinvio(res, target.href);
      // La scadenza e lo STOP devono coprire ANCHE il corpo: il vecchio
      // finally li spegneva appena arrivavano le intestazioni, e un corpo che
      // non arriva mai lasciava la corsa appesa senza modo di fermarla.
      if (new URL(res.url || target.href).origin !== location.origin) {
        throw new StopError("Risposta fuori dall'ospedale bloccata", `destinazione inattesa: ${res.url}`);
      }
      if (!res.ok) throw new StopError(`Il server ha risposto HTTP ${res.status}`, res.statusText || "");
      buf = await res.arrayBuffer();
    } finally {
      clearTimeout(tid);
      if (signal) signal.removeEventListener("abort", onAbort);
    }
    const ct = res.headers.get("content-type") || "";
    const m = /charset=([\w-]+)/i.exec(ct);
    let charset = (m ? m[1] : "windows-1252").toLowerCase();
    let text;
    try { text = new TextDecoder(charset).decode(buf); }
    catch { text = new TextDecoder("windows-1252").decode(buf); }
    const doc = new DOMParser().parseFromString(text, "text/html");
    return { doc, url: res.url || String(url) };
  }

  const absUrl = (el, attr, baseUrl) => {
    const raw = el.getAttribute(attr);
    return raw ? new URL(raw, baseUrl).href : baseUrl;
  };

  // --- form serialization (browser semantics) -------------------------------
  // Successful controls in tree order; only the activated submit button is
  // included. Select values honour "last selected wins" explicitly, because
  // the server emits duplicate `selected` attributes on some pages.
  // Both live documents and DOMParser documents resolve duplicate `selected`
  // attributes with "last one wins" during parsing, so the value/selectedOptions
  // IDL properties are already correct — use them, never the attributes.
  function selectValue(sel) {
    if (sel.multiple) return [...sel.selectedOptions].map((o) => o.value);
    return sel.value;
  }
  function serializeForm(form, submitEl) {
    const pairs = [];
    for (const el of form.elements) {
      if (!el.name || el.disabled) continue;
      const type = (el.type || "").toLowerCase();
      if (type === "submit" || type === "button" || type === "image" || type === "reset") {
        if (el === submitEl) pairs.push([el.name, el.value ?? ""]);
        continue;
      }
      if ((type === "checkbox" || type === "radio") && !el.checked) continue;
      if (el.tagName === "SELECT") {
        const v = selectValue(el);
        if (Array.isArray(v)) v.forEach((x) => pairs.push([el.name, x]));
        else pairs.push([el.name, v]);
        continue;
      }
      if (type === "file") continue;
      pairs.push([el.name, el.value ?? ""]);
    }
    return pairs;
  }

