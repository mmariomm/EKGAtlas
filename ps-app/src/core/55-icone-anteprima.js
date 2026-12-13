//@frammento 55-icone-anteprima.js — Anteprima sulle icone del diario: col mouse fermo sull'icona «Visualizza Risultati»
//@  o del referto di una richiesta, accanto all'icona i SUOI valori o il SUO referto. Solo con la Tabella esami accesa.
  // ============================================================ Anteprima sulle icone
  // Deciso dal medico: con la Tabella esami accesa (54, «Nel gestionale · Tabella esami»), il puntatore
  // fermo sull'icona dei risultati (diaweb, «Visualizza Risultati») o del referto (referto.gif, «REFERTO»)
  // di una riga del diario apre, accanto all'icona, un riquadro largo:
  //  · una richiesta di LABORATORIO: i valori di QUELLA richiesta soltanto — nome, valore, unità, intervallo,
  //    i fuori norma in rosso con la freccia come nella Tabella — in tante colonne quante servono per non
  //    scorrere; se non ci stanno, la scrittura un passo più piccola, e solo alla fine lo scorrimento;
  //  · un REFERTO (radiologia, consulenza, ECG — e il referto di laboratorio di cui non si hanno i valori):
  //    la pagina a tutta altezza (8 px sopra e sotto, la larghezza dal formato della pagina): il PDF salvato
  //    su questo PC, disegnato da pdf.js come nel visore; senza PDF, il testo già letto come una pagina pulita.
  //  · le immagini (foto.png, «IMMAGINE»), «Erogata», le stampe: niente.
  // L'icona e i dati si legano solo così: la STESSA riga del diario (la finestra Risultati della riga:
  // RCS_ACCESSO_ID; il referto della riga: REFERTO_ID), o lo stesso numero di richiesta (RICHIESTA_ID, per il
  // referto di laboratorio i cui valori si erano letti dalla sua finestra Risultati). Mai per nome e ora.
  // Il passaggio del mouse non chiede MAI niente al gestionale: quello che c'è in memoria si mostra subito,
  // il resto è «Non ancora letto» con «⭳ Leggi» — il gesto del medico, che legge QUELLA voce coi lettori di
  // sempre (leggiPrelievo; inFila + scaricaReferto), con i loro cancelli (cancelloMotore, la fila dei referti,
  // l'identità della regola 18).
  // Un ospite solo (Shadow DOM) appeso a <html>, mai dentro un <form>, fuori dal flusso (position: fixed,
  // contain): la pagina non si muove. Non prende il fuoco, non ferma il clic sull'icona (la finestra del
  // gestionale si apre come sempre), non si stampa, il registratore non lo vede. C'è solo mentre è aperto.
  const ICO_ID = "psassist-icone";
  const ICO_FERMO_MS = 300, ICO_LENTO = 0.1, ICO_VERO_PX = 3, ICO_TASTO_MS = 1500;   // aprire: fermo 300 ms, dopo un movimento vero, non entro 1,5 s da un tasto
  const ICO_FUORI_MS = 250;                                                           // chiudere: fuori da icona, ponte e riquadro per 250 ms
  const ICO_MARGINE = 8, ICO_GAP = 14, ICO_TOLLERA = 3;                               // 8 px dal bordo dello schermo; 14 px fra l'icona e il riquadro
  // il laboratorio: una riga per analita, alta 22 px in colonne di 372 (o, il passo più piccolo, 19 in 318)
  const ICO_RIGA = [22, 19], ICO_COL = [372, 318], ICO_TESTA = 38, ICO_PAD_V = 18, ICO_PAD_H = 20;
  const ICO_MAX_RIGHE = 24;
  const ICO_A4 = 210 / 297;                                                           // il formato della pagina finché il PDF non dice il suo
  let ICA = null;            // aperto: { host, root, pop, d, chiave, firma, panel, gen, legge, errore, rect, posto }
  const icoSalvati = new Set();   // referti salvati qui da «⭳ Leggi» (refCache del pannello elenca solo quelli degli Esiti)
  const icoPunto = { x: -1, y: -1, t: 0, ancora: null, vero: false, tasti: 0, tasto: 0, su: null, tAp: 0, tCh: 0, blocco: null };

  // ---- la parte pura (test/nodo/icone-anteprima.mjs)
  // L'icona sotto il puntatore → la sua richiesta, coi lettori di sempre applicati alla sola riga (risultatiModel,
  // refertiModel). null: non è un'icona che si guarda (le immagini, «Erogata», le stampe, il tipo di richiesta).
  function icoRichiesta(el, baseUrl = location.href) {
    const a = el && el.closest ? el.closest("a") : null;
    const tr = a && a.closest ? a.closest("tr") : null;
    if (!a || !tr || tr.getAttribute("id") !== "RICH") return null;
    const titolo = a.getAttribute("title") || "";
    if (titolo !== "Visualizza Risultati" && titolo !== "REFERTO") return null;
    const on = a.getAttribute("onclick") || "";
    const prima = tr.querySelector("td");
    const tipoRiga = prima ? [...prima.querySelectorAll("img[title]")].map((x) => x.getAttribute("title") || "") : [];
    const dt = istanteRiga(tr);
    const ris = risultatiModel(tr, baseUrl);
    const base = { rid: richiestaDellaRiga(tr), quando: dt ? dt.when : "", ts: dt ? dt.ts : 0 };
    if (titolo === "Visualizza Risultati") {
      const r = ris.find((x) => on.includes(x.id));
      return r ? { ...base, tipo: "lab", via: "risultati", chiave: "ris:" + r.id, accesso: r.id, esami: r.exams } : null;
    }
    const r = refertiModel(tr, baseUrl).find((x) => on.includes(x.id));
    if (!r) return null;
    const lab = refertoTipo(r) === "lab" || tipoRiga.includes("Laboratorio");
    return { ...base, tipo: lab ? "lab" : "referto", via: "referto", chiave: "ref:" + r.id, referto: r.id, accesso: ris.length === 1 ? ris[0].id : "",
      esami: String(r.label || "").split(";").map((x) => shortLabel(x.replace(/^\s*\d+-\d+\s*/, "")).trim()).filter(Boolean) };
  }
  // I valori di QUELLA richiesta, dalla memoria della scheda (le finestre Risultati lette, 52 leggiPrelievo):
  // la finestra della stessa riga; per un referto di laboratorio, una finestra letta della stessa richiesta.
  function icoValori(tab, ep, d) {
    const buono = (v) => !!v && Array.isArray(v.rows) && v.rows.length > 0;
    if (d.accesso) {
      const v = tab.get(`ris.${ep || "x"}.${d.accesso}`, null);
      if (buono(v)) return v;
    }
    if (d.via === "risultati" || !d.rid) return null;
    let meglio = null;
    for (const k of tab.keys(`ris.${ep || "x"}.`)) {
      const v = tab.get(k, null);
      if (buono(v) && v.meta && v.meta.rid === d.rid && (!meglio || (v.ts || 0) > (meglio.ts || 0))) meglio = v;
    }
    return meglio;
  }
  // (3.98.7) …e se questa scheda non l'ha letta (un'altra scheda, il telefono, «Aggiorna da solo», una pagina
  // ricaricata dopo che il referto ha tolto la finestra): la COPIA SALVATA, dove ogni prelievo sa di che richiesta
  // è — la colonna con lo stesso accesso (la finestra della riga) o, per un referto di laboratorio, lo stesso numero
  // di richiesta. Mai per nome e ora. `st`: la tabella del pannello (datiEsiti). → { rows, ts } come icoValori, o null.
  function icoDaCopia(st, d) {
    if (!st || !Array.isArray(st.date)) return null;
    const i = st.date.findIndex((c) => c && ((d.accesso && String(c.id || "") === String(d.accesso)) || (d.via !== "risultati" && d.rid && String(c.rid || "") === String(d.rid))));
    if (i < 0) return null;
    const rows = (st.righe || []).filter((r) => r.valori[i] && r.valori[i].v).map((r) => {
      const v = r.valori[i];
      return { nome: r.etichetta || r.nome, valore: v.v, um: v.um || "", range: v.range || "", stato: v.parziale || st.date[i].parziale ? "parziale" : "",
        // (il gestionale e il portale non coincidono: tutt'e due, in vista — 3.98.7)
        ...(v.altro && v.altro.v ? { altro: { v: v.altro.v, stato: v.altro.stato || 0 } } : {}) };
    });
    const ts = Math.max(0, ...(st.righe || []).map((r) => Number(r.valori[i] && r.valori[i].ts) || 0));
    return rows.length ? { rows, ts, copia: true } : null;
  }
  // le righe da mostrare: nome, valore, unità, intervallo; fuori norma come la Tabella (outOfRange: -1, 0, +1)
  const icoRighe = (rows) => (rows || []).filter((r) => r && r.nome && String(r.valore ?? "").trim()).map((r) => ({
    nome: String(r.nome).replace(/\s+/g, " ").trim(), v: String(r.valore).trim(), um: String(r.um || "").trim(), range: String(r.range || "").trim(),
    stato: outOfRange(r.valore, r.range), parz: /parz/i.test(r.stato || ""), ...(r.altro ? { altro: r.altro } : {}) }));
  // Quante colonne: tutte le righe in vista senza scorrere. `largo`, `alto`: lo spazio per il riquadro.
  // Prima la scrittura normale, poi un passo più piccola; se nemmeno così, scorre (l'ultima risorsa).
  // (una colonna non va oltre ICO_MAX_RIGHE righe se di lato c'è posto per un'altra: un riquadro largo si legge meglio di una striscia)
  function icoColonne({ n = 0, largo = 0, alto = 0 } = {}) {
    const k0 = Math.max(1, n);
    for (const k of [0, 1]) {
      const h = ICO_RIGA[k], c = ICO_COL[k];
      const perCol = Math.max(1, Math.floor((alto - ICO_TESTA - ICO_PAD_V) / h));
      const minimo = Math.max(1, Math.ceil(k0 / perCol)), massimo = Math.floor((largo - ICO_PAD_H) / c);
      const cols = Math.min(Math.max(minimo, Math.ceil(k0 / ICO_MAX_RIGHE)), Math.max(minimo, massimo));
      if (minimo <= massimo) {
        const righe = Math.ceil(k0 / cols);
        return { cols, righe, piccolo: k === 1, scorre: false, w: cols * c + ICO_PAD_H, h: ICO_TESTA + ICO_PAD_V + righe * h };
      }
    }
    const cols = Math.max(1, Math.floor((largo - ICO_PAD_H) / ICO_COL[1]));
    const righe = Math.ceil(k0 / cols);
    return { cols, righe, piccolo: true, scorre: true, w: Math.min(Math.max(largo, ICO_COL[1] + ICO_PAD_H), cols * ICO_COL[1] + ICO_PAD_H), h: Math.max(0, alto) };
  }
  // Lo spazio libero accanto all'icona `r` (un rettangolo dello schermo), a destra e a sinistra.
  const icoSpazi = (r, vw) => ({ destra: Math.floor(vw - ICO_MARGINE - (r.right + ICO_GAP)), sinistra: Math.floor(r.left - ICO_GAP - ICO_MARGINE) });
  // Dove va il riquadro largo `w` e alto `h`: accanto all'icona, a destra se ci sta (o se a destra c'è più posto),
  // se no a sinistra, mai sopra l'icona; in altezza centrato sull'icona e dentro lo schermo (`pieno`: tutta
  // l'altezza, 8 px sopra e sotto). `freccia`: dove punta la freccia, dall'alto del riquadro.
  function icoPosto({ icona: r, w = 0, h = 0, vw = 0, vh = 0, pieno = false, lato = "" } = {}) {
    const s = icoSpazi(r, vw);
    const verso = lato || (s.destra >= w || s.destra >= s.sinistra ? "destra" : "sinistra");
    const W = Math.max(0, Math.min(w, verso === "destra" ? s.destra : s.sinistra));
    const H = Math.max(0, Math.min(pieno ? vh - 2 * ICO_MARGINE : h, vh - 2 * ICO_MARGINE));
    const cy = (r.top + r.bottom) / 2;
    const top = pieno ? ICO_MARGINE : Math.round(Math.min(Math.max(ICO_MARGINE, cy - H / 2), vh - ICO_MARGINE - H));
    const left = verso === "destra" ? Math.round(r.right + ICO_GAP) : Math.round(r.left - ICO_GAP - W);
    return { lato: verso, left, top, w: W, h: H, freccia: Math.round(Math.min(Math.max(12, cy - top), Math.max(12, H - 12))) };
  }
  // Il laboratorio: le colonne e il lato insieme. Prima il lato in cui tutto ci sta senza rimpicciolire, poi quello
  // in cui ci sta più piccolo; se no il lato più largo, che scorre.
  function icoPostoLab({ icona, n, vw, vh }) {
    const s = icoSpazi(icona, vw), alto = vh - 2 * ICO_MARGINE;
    const prova = ["destra", "sinistra"].map((lato) => ({ lato, c: icoColonne({ n, largo: s[lato], alto }) }));
    const scelta = prova.find((p) => !p.c.scorre && !p.c.piccolo) || prova.find((p) => !p.c.scorre)
      || (s.destra >= s.sinistra ? prova[0] : prova[1]);
    return { colonne: scelta.c, posto: icoPosto({ icona, w: scelta.c.w, h: scelta.c.h, vw, vh, lato: scelta.lato }) };
  }
  // La pagina di un referto a tutta altezza: la larghezza viene dal formato (`ratio`: larghezza/altezza),
  // mai oltre lo spazio a lato dell'icona (allora la pagina si rimpicciolisce, intera).
  function icoPostoPagina({ icona, ratio = ICO_A4, testa = 0, vw, vh }) {
    const s = icoSpazi(icona, vw), area = vh - 2 * ICO_MARGINE - testa;
    const w = Math.round(area * ratio) + 2;
    const lato = s.destra >= w || s.destra >= s.sinistra ? "destra" : "sinistra";
    return icoPosto({ icona, w, h: vh, vw, vh, pieno: true, lato });
  }
  // Aprire, al passaggio: il puntatore fermo, dopo un movimento vero, nessun tasto da 1,5 s, nessun bottone premuto.
  const icoPuoAprire = ({ vero = false, tasti = 0, tasto = 0, ora = Date.now() } = {}) => !!vero && !tasti && ora - tasto >= ICO_TASTO_MS;

  // ---- il resto: si monta e si guarda solo con la Tabella esami accesa, dove può esserci
  const icoAcceso = (panel) => tabellaAccesa() && tabellaPossibile(panel) && !extPersa();
  // In fondo a ogni render() del pannello: le ascoltatrici (una volta), e il riquadro aperto aggiornato — o tolto.
  function iconeEsami(panel) {
    try {
      icoPunto.panel = panel;
      if (!icoAcceso(panel)) return icoChiudi();   // (spenta: niente nella pagina, e il passaggio non guarda niente)
      icoAscolta();
      if (ICA) { ICA.panel = panel; icoDisegna(); }
    } catch (e) {
      try { panel.log(`${now()}  Anteprima icone: ${e && e.message}`); } catch { /* niente */ }
    }
  }
  function icoAscolta() {
    if (icoAscolta.fatto) return;
    icoAscolta.fatto = true;
    addEventListener("mousemove", icoMosso, { capture: true, passive: true });
    addEventListener("mousedown", (e) => {
      icoPunto.tasti = e.buttons || 1;
      clearTimeout(icoPunto.tAp); icoPunto.tAp = 0;
      if (!ICA || icoNostro(e)) return;
      // un clic fuori (anche sull'icona, che apre la finestra del gestionale come sempre): si chiude, e il clic va alla pagina
      icoPunto.blocco = ICA.a;
      icoChiudi();
    }, true);
    addEventListener("mouseup", (e) => { icoPunto.tasti = e.buttons || 0; }, true);
    addEventListener("keydown", (e) => {
      icoPunto.tasto = Date.now();
      if (icoPunto.tAp) { clearTimeout(icoPunto.tAp); icoPunto.tAp = 0; }
      if (e.key === "Escape" && ICA) icoChiudi();
    }, { capture: true, passive: true });
    // uno scorrimento della pagina (non del riquadro): si chiude, e per aprire serve di nuovo un movimento vero
    addEventListener("scroll", (e) => {
      if (icoNostro(e)) return;
      icoPunto.ancora = null; icoPunto.vero = false;
      clearTimeout(icoPunto.tAp); icoPunto.tAp = 0;
      if (ICA) icoChiudi();
    }, { capture: true, passive: true });
    addEventListener("resize", () => { if (ICA) icoChiudi(); }, { passive: true });
    document.documentElement.addEventListener("mouseleave", () => { icoPunto.x = icoPunto.y = -9999; clearTimeout(icoPunto.tAp); icoPunto.tAp = 0; if (ICA) icoArmaChiusura(); });
    window.addEventListener("storage", (ev) => { if (ev.key === NS + TAB_ON && !tabellaAccesa()) icoChiudi(); });
  }
  const icoNostro = (e) => !!ICA && (e.composedPath ? e.composedPath() : []).includes(ICA.host);
  // l'icona della pagina sotto il puntatore (un'<img> o il suo <a>), se è una che si guarda
  function icoIconaDa(t) {
    if (!t || t.nodeType !== 1 || !t.closest) return null;
    const a = t.closest("a[title]");
    if (!a || (a.getAttribute("title") !== "Visualizza Risultati" && a.getAttribute("title") !== "REFERTO")) return null;
    const tr = a.closest("tr");
    return tr && tr.getAttribute("id") === "RICH" ? a : null;
  }
  const icoRett = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const icoDentro = (r, x, y, pad = 0) => !!r && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
  // dentro l'icona, il ponte fra l'icona e il riquadro, o il riquadro
  function icoPuntoDentro(x = icoPunto.x, y = icoPunto.y) {
    if (!ICA || !ICA.posto) return false;
    const r = ICA.rect, p = ICA.posto;
    if (icoDentro(r, x, y, ICO_TOLLERA)) return true;
    const pr = { left: p.left, top: p.top, right: p.left + p.w, bottom: p.top + p.h };
    if (icoDentro(pr, x, y, 2)) return true;
    const ponte = p.lato === "destra" ? { left: r.right, right: p.left } : { left: p.left + p.w, right: r.left };
    const fy = p.top + p.freccia;
    return icoDentro({ ...ponte, top: Math.min(r.top, fy - 12), bottom: Math.max(r.bottom, fy + 12) }, x, y, 2);
  }
  function icoMosso(e) {
    const x = e.clientX, y = e.clientY, t = e.timeStamp || performance.now(), P = icoPunto;
    const v = P.t && t > P.t ? Math.hypot(x - P.x, y - P.y) / (t - P.t) : Infinity;
    if (!P.ancora) P.ancora = { x, y };
    else if (!P.vero && Math.hypot(x - P.ancora.x, y - P.ancora.y) >= ICO_VERO_PX) P.vero = true;
    P.x = x; P.y = y; P.t = t; P.tasti = e.buttons || 0;
    const panel = P.panel;
    if (!panel || !icoAcceso(panel)) { clearTimeout(P.tAp); P.tAp = 0; return; }
    if (ICA) {
      if (icoPuntoDentro(x, y)) { clearTimeout(P.tCh); P.tCh = 0; }
      else icoArmaChiusura();
    }
    if (icoNostro(e)) return;
    const a = icoIconaDa(e.target);
    if (a !== P.su) { P.su = a; if (P.blocco && P.blocco !== a) P.blocco = null; clearTimeout(P.tAp); P.tAp = 0; }
    if (!a || (ICA && ICA.a === a) || P.blocco === a) return;
    // fermo: il tempo riparte a ogni movimento svelto; un movimento lento non lo ferma
    if (v >= ICO_LENTO || !P.tAp) { clearTimeout(P.tAp); P.tAp = setTimeout(icoProvaApri, ICO_FERMO_MS); }
  }
  function icoProvaApri() {
    const P = icoPunto, a = P.su;
    P.tAp = 0;
    if (!a || !a.isConnected || !P.panel || !icoAcceso(P.panel) || (ICA && ICA.a === a) || P.blocco === a) return;
    if (!icoPuoAprire({ vero: P.vero, tasti: P.tasti, tasto: P.tasto })) return;
    if (!icoDentro(icoRett(a), P.x, P.y, ICO_TOLLERA)) return;
    const d = icoRichiesta(a, location.href);
    if (!d) return;
    icoApri(P.panel, a, d);
  }
  function icoArmaChiusura() {
    if (!ICA || icoPunto.tCh) return;
    icoPunto.tCh = setTimeout(() => {
      icoPunto.tCh = 0;
      if (ICA && !icoPuntoDentro()) icoChiudi();
    }, ICO_FUORI_MS);
  }
  function icoChiudi() {
    clearTimeout(icoPunto.tCh); icoPunto.tCh = 0;
    if (!ICA) return;
    const x = ICA;
    ICA = null;
    x.gen = -1;
    if (x.pdf) Promise.resolve(x.pdf.destroy()).catch(() => {});
    x.host.remove();
  }
  // Un altro riquadro aperto si chiude; questo si monta (un ospite, appeso a <html>: mai in un <form>).
  function icoApri(panel, a, d) {
    icoChiudi();
    const host = document.createElement("div");
    host.id = ICO_ID;
    host.setAttribute("data-psassist", "icone");
    // (fuori dal flusso: la pagina non si muove; sopra la Tabella esami, sotto il visore dei referti)
    host.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;margin:0;padding:0;border:0;z-index:2147483600;contain:layout style";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${COLORS}${ICO_CSS}</style><div class="anello" aria-hidden="true"></div><div class="ponte" aria-hidden="true"></div>`
      + `<div class="pop" role="tooltip"><i class="frc" aria-hidden="true"></i><div class="dentro"></div></div>`;
    ICA = { host, root, a, d, panel, chiave: d.chiave, firma: "", gen: 0, legge: false, errore: "", rect: icoRett(a), posto: null,
      pop: root.querySelector(".pop"), dentro: root.querySelector(".dentro"), anello: root.querySelector(".anello"), ponte: root.querySelector(".ponte") };
    icoLega(root);
    document.documentElement.appendChild(host);
    icoDisegna();
  }
  // Il clic sul riquadro non sposta il fuoco (chi scriveva continua a scrivere); «⭳ Leggi» è il solo comando.
  function icoLega(root) {
    root.addEventListener("mousedown", (e) => e.preventDefault(), true);
    for (const t of ["keydown", "keypress", "keyup"]) root.addEventListener(t, (e) => e.stopPropagation());
    root.addEventListener("click", (e) => {
      const b = e.target.closest && e.target.closest("[data-ico]");
      if (!b || b.disabled || !ICA) return;
      if (b.getAttribute("data-ico") === "leggi") icoLeggi(ICA.panel, ICA.d);
    });
  }

  // Che cosa si mostra, dalla memoria e basta: nessuna lettura.
  function icoModello(panel, d) {
    if (d.tipo === "lab") {
      const v = icoValori(tabStore, panel.episodeId, d) || (typeof panel.datiEsiti === "function" ? icoDaCopia(panel.datiEsiti(), d) : null);
      if (v) return { vista: "lab", righe: icoRighe(v.rows), letto: v.ts || 0, scartate: (v.scartate || []).length };
      if (d.via === "risultati") {
        const busy = panel.refBusy?.[d.accesso] === true || !!(panel._refreshAll);
        return { vista: "manca", cosa: "valori", busy, rotto: panel.rottiTab && panel.rottiTab.has(d.accesso) };
      }
    }
    const e = (panel.esiti || []).find((x) => x.kind === "referto" && x.id === d.referto);
    if (!e) return { vista: "manca", cosa: "sparito" };
    const t0 = tabStore.get(panel.txtKey(e.id), null);
    const t = panel.testoDi(e);
    if ((t0 && t0.altro) || (t && t.stato === "altro")) return { vista: "grave", e };
    if ((panel.refCache || {})[e.id] || icoSalvati.has(e.id)) return { vista: "pdf", e, t };
    if (t && t.stato === "testo") return { vista: "testo", e, t };
    const busy = panel.refBusy?.[e.id] === true || !!(panel.refCoda && panel.refCoda.has(e.id));
    return { vista: "manca", cosa: d.tipo === "lab" ? "referto lab" : "referto", e, busy, rotto: typeof panel.refBusy?.[e.id] === "string" ? panel.refBusy[e.id] : "" };
  }

  // «⭳ Leggi»: il gesto del medico, per QUESTA voce, coi lettori di sempre e i loro cancelli.
  async function icoLeggi(panel, d) {
    const x = ICA;
    if (!x || x.legge) return;
    const m = icoModello(panel, d);
    if (m.vista !== "manca" || m.busy || m.cosa === "sparito") return;
    x.legge = true; x.errore = "";
    icoDisegna();
    try {
      if (m.cosa === "valori") {
        const e = (panel.esiti || []).find((y) => y.kind === "valori" && y.id === d.accesso);
        if (!e) throw new StopError("Non più nella pagina", "ricarica la pagina");
        panel.refBusy = { ...(panel.refBusy || {}), [e.id]: true };
        try {
          const mai = !tabStore.get(panel.vistoKey(e.id), null);
          await panel.leggiPrelievo(e, { baseline: mai });
          panel.rottiTab.delete(e.id);
          panel.log(`${now()}  Anteprima icone: ${e.when || "senza data"} · ${shortLabel(e.label)} — valori letti dalla sua finestra Risultati («⭳ Leggi»)`);
        } catch (err) {
          panel.rottiTab.add(e.id);
          throw err;
        } finally { panel.refBusy[e.id] = false; }
      } else {
        const e = m.e;
        const r = await panel.inFila(e, () => panel.scaricaReferto(e));
        panel.refBusy[e.id] = false;
        if (!r || !r.salvato) throw new StopError("Referto non salvato", (r && r.perche) || "riprova");
        icoSalvati.add(e.id);
        const t0 = tabStore.get(panel.txtKey(e.id), null);
        if (!t0 || t0.altro) await panel.leggiTesto(e, r.buf, { soloIdentita: !testoAuto(e) }).catch(() => null);
        panel.log(`${now()}  Anteprima icone: ${shortLabel(e.label)} — salvato su questo PC («⭳ Leggi»)`);
      }
    } catch (err) {
      const testo = `${(err && (err.head || err.message)) || "non letto"}${err && err.body ? ` — ${err.body}` : ""}`;
      if (m.cosa !== "valori" && m.e) panel.refertoRotto(m.e, err);
      if (ICA === x) x.errore = testo;
    } finally {
      x.legge = false;
      panel.render();
      if (ICA === x) icoDisegna();
    }
  }

  // ---- il disegno
  function icoDisegna() {
    const x = ICA;
    if (!x || !x.host.isConnected) return;
    if (!x.a.isConnected) return icoChiudi();
    const m = icoModello(x.panel, x.d);
    // (il PDF disegnato non si ridisegna a ogni render del pannello: solo se cambia quello che si mostra)
    const firma = JSON.stringify([m.vista, m.cosa || "", m.busy || false, m.rotto || "", x.legge, x.errore, m.vista === "lab" ? [m.letto, m.righe.length] : 0,
      m.vista === "testo" ? m.t.righe.length : 0]);
    if (firma === x.firma) return;
    x.firma = firma;
    x.gen++;
    if (x.pdf) { Promise.resolve(x.pdf.destroy()).catch(() => {}); x.pdf = null; }
    x.rect = icoRett(x.a);
    x.pop.className = `pop v-${m.vista}`;
    if (m.vista === "lab") return icoLab(x, m);
    if (m.vista === "pdf") return icoPdf(x, m);
    if (m.vista === "testo") return icoTesto(x, m);
    if (m.vista === "grave") {
      x.dentro.innerHTML = `${icoTestaHtml(x, m)}<div class="msg grave" role="alert">${esc(GRAVE_ALTRO)}</div>`;
      return icoMetti(x, icoPosto({ icona: x.rect, w: 380, h: x.dentro.scrollHeight + 2, vw: innerWidth, vh: innerHeight }));
    }
    return icoManca(x, m);
  }
  // L'intestazione: che cosa e di quando; per i valori «letti alle HH:MM».
  function icoTestaHtml(x, m) {
    const d = x.d;
    const tipo = m.e ? TIPO_BREVE(m.e) : "LAB";
    const nome = m.e ? shortLabel(m.e.label || "") : d.esami.join(", ");
    const quando = d.quando ? `richiesta ${esc(d.quando)}` : "";
    const letti = m.vista === "lab" && m.letto ? `<span class="letti${Date.now() - m.letto > 3600e3 ? " vecchia" : ""}">letti alle ${hhmm(m.letto)}</span>` : "";
    const nota = m.vista === "pdf" ? `<span class="letti">PDF salvato su questo PC</span>`
      : m.vista === "testo" ? `<span class="letti">${m.t.copia ? `testo letto alle ${hhmm(m.t.copia)}` : "testo letto"}${m.t.verificato === false ? " · intestazione non verificata" : ""}</span>` : "";
    return `<div class="testa"><span class="tipo">${esc(tipo)}</span><span class="nome" title="${esc(nome)}">${esc(nome)}</span>${quando ? `<span class="quando">${quando}</span>` : ""}${letti}${nota}</div>`;
  }
  // Mette il riquadro al suo posto, con l'anello sull'icona, il ponte e la freccia verso di lei.
  function icoMetti(x, p) {
    x.posto = p;
    const r = x.rect;
    Object.assign(x.pop.style, { left: p.left + "px", top: p.top + "px", width: p.w + "px", height: p.h + "px" });
    x.pop.classList.toggle("asx", p.lato === "sinistra");
    x.pop.style.setProperty("--frc", p.freccia + "px");
    Object.assign(x.anello.style, { left: r.left - 4 + "px", top: r.top - 4 + "px", width: r.width + 8 + "px", height: r.height + 8 + "px" });
    // il ponte: dall'anello alla punta della freccia, all'altezza dell'icona
    const cy = Math.round((r.top + r.bottom) / 2);
    const da = p.lato === "destra" ? r.right + 4 : p.left + p.w + 7, a = p.lato === "destra" ? p.left - 7 : r.left - 4;
    Object.assign(x.ponte.style, { left: Math.min(da, a) + "px", width: Math.max(0, Math.abs(a - da)) + "px", top: cy - 1 + "px", height: "2px" });
  }

  // il laboratorio: le righe in colonne, quante servono per vederle tutte
  function icoLab(x, m) {
    const n = m.righe.length;
    const { colonne: c, posto } = icoPostoLab({ icona: x.rect, n, vw: innerWidth, vh: innerHeight });
    const per = Math.max(1, c.righe);
    const riga = (r) => `<div class="r${r.stato ? " fuori" : ""}${r.parz ? " parz" : ""}${r.altro ? " due" : ""}" title="${esc(`${r.nome} ${r.v}${r.um ? " " + r.um : ""}${r.range ? ` · intervallo ${r.range}` : ""}${r.parz ? " · parziale" : ""}`)}">`
      + `<span class="n">${esc(r.nome)}</span><span class="v">${esc(r.v)}${r.stato ? `<b>${r.stato < 0 ? "↓" : "↑"}</b>` : ""}${
        r.altro ? `<small class="alt2${r.altro.stato ? " fuori" : ""}">portale ${esc(r.altro.v)}${r.altro.stato ? (r.altro.stato < 0 ? "↓" : "↑") : ""}</small>` : ""}</span><span class="u">${esc(r.um)}</span><span class="g">${esc(r.range)}</span></div>`;
    const colonne = [];
    for (let i = 0; i < n; i += per) colonne.push(`<div class="col">${m.righe.slice(i, i + per).map(riga).join("")}</div>`);
    const fuori = m.righe.filter((r) => r.stato).length;
    const meta = `<span class="conto">${n} ${n === 1 ? "valore" : "valori"}${fuori ? ` · <b>${fuori} fuori norma</b>` : ""}${m.righe.some((r) => r.parz) ? " · <i>in corsivo i parziali</i>" : ""}</span>`;
    x.dentro.innerHTML = icoTestaHtml(x, m).replace(/<\/div>$/, meta + "</div>")
      + `<div class="corpo${c.scorre ? " scorre" : ""}" style="--cols:${c.cols};--rh:${ICO_RIGA[c.piccolo ? 1 : 0]}px"><div class="cols${c.piccolo ? " piccolo" : ""}">${colonne.join("")}</div></div>`;
    icoMetti(x, posto);
  }
  // «Non ancora letto»: piccolo, con «⭳ Leggi» (o «Leggo…», o com'è andata)
  function icoManca(x, m) {
    const valori = m.cosa === "valori";
    const frase = m.cosa === "sparito" ? "Questo referto non è più nella pagina: ricaricala."
      : valori ? "I valori di questa richiesta non sono ancora stati letti dalla sua finestra Risultati."
      : m.cosa === "referto lab" ? "Né i valori di questa richiesta né il suo referto sono su questo PC."
      : "Il referto non è ancora salvato su questo PC.";
    const motore = typeof motoreAltrove === "function" && motoreAltrove();
    const stato = x.legge || m.busy
      ? `<div class="stato run" role="status"><i></i>${motore ? `Aspetto che finisca ${esc(chiTieneMotore())}, poi leggo…` : m.busy && !x.legge && valori && x.panel._refreshAll ? "Il pannello sta leggendo i valori…" : "Leggo…"}</div>`
      : x.errore || m.rotto ? `<div class="stato err" role="alert">Non letto: ${esc(x.errore || m.rotto)}</div>` : "";
    const bottone = m.cosa === "sparito" || x.legge || m.busy ? ""
      : `<button type="button" class="leggi" data-ico="leggi" title="${esc(valori ? "Legge la finestra Risultati di questa richiesta, come il ↻ degli Esiti" : "Salva il PDF di questo referto su questo PC, come un tocco sul referto negli Esiti")}">${x.errore || m.rotto ? "↻ Riprova" : "⭳ Leggi"}</button>`;
    x.dentro.innerHTML = `${icoTestaHtml(x, m)}<div class="manca"><b>Non ancora letto</b><p>${esc(frase)}</p>${stato}${bottone}</div>`;
    x.pop.style.height = "auto";
    x.pop.style.width = "360px";
    const h = Math.ceil(x.pop.getBoundingClientRect().height) || 150;
    icoMetti(x, icoPosto({ icona: x.rect, w: 360, h, vw: innerWidth, vh: innerHeight }));
  }
  // il testo già letto, come una pagina pulita (senza PDF su questo PC, o se pdf.js non c'è)
  function icoTesto(x, m, nota = "") {
    const righe = (m.t && m.t.righe) || [];
    x.dentro.innerHTML = `${icoTestaHtml(x, m)}<div class="corpo carte"><div class="carta testo">${nota ? `<p class="nota">${esc(nota)}</p>` : ""}${
      righe.map((r) => `<p>${esc(r)}</p>`).join("")}</div></div>`;
    icoMetti(x, icoPostoPagina({ icona: x.rect, testa: icoTestaAlta(x), vw: innerWidth, vh: innerHeight }));
  }
  const icoTestaAlta = (x) => Math.ceil(x.dentro.querySelector(".testa")?.getBoundingClientRect().height || 34) + 1;
  // Il PDF salvato: la copia di questo PC (getRef al service worker: nessuna richiesta al gestionale), di chi è
  // (regola 18: già guardato, o adesso dalla copia), poi le pagine disegnate da pdf.js a tutta altezza.
  async function icoPdf(x, m) {
    const gen = x.gen, e = m.e, panel = x.panel;
    x.dentro.innerHTML = `${icoTestaHtml(x, m)}<div class="corpo carte"><div class="carta vuota"><i></i></div></div>`;
    icoMetti(x, icoPostoPagina({ icona: x.rect, testa: icoTestaAlta(x), vw: innerWidth, vh: innerHeight }));
    const vivo = () => ICA === x && x.gen === gen;
    const g = await ask({ t: "getRef", id: e.id, ep: panel.episodeId }).catch(() => null);
    if (!vivo()) return;
    if (!(g && g.ok && g.data)) {
      // la copia è sparita (pulita, o dimenticata da un'altra scheda): il testo, se c'è; se no «Non ancora letto»
      icoSalvati.delete(e.id);
      if (panel.refCache && panel.refCache[e.id]) panel.refreshRefCache().catch(() => {});
      const t = panel.testoDi(e);
      return t && t.stato === "testo" ? icoTesto(x, { ...m, vista: "testo", t }, "PDF non più su questo PC: il testo letto") : icoManca(x, { vista: "manca", cosa: "referto", e });
    }
    const buf = bufDaB64(g.data);
    const t0 = tabStore.get(panel.txtKey(e.id), null);
    if (!t0) await panel.leggiTesto(e, buf, { soloIdentita: !testoAuto(e) }).catch(() => null);
    if (!vivo()) return;
    const t1 = tabStore.get(panel.txtKey(e.id), null), t = panel.testoDi(e);
    if ((t1 && t1.altro) || (t && t.stato === "altro")) {
      x.dentro.innerHTML = `${icoTestaHtml(x, { ...m, vista: "grave" })}<div class="msg grave" role="alert">${esc(GRAVE_ALTRO)}</div>`;
      return icoMetti(x, icoPosto({ icona: x.rect, w: 380, h: 110, vw: innerWidth, vh: innerHeight }));
    }
    const lib = await pdfjsPronto().catch(() => null);
    if (!vivo()) return;
    if (!lib) return t && t.stato === "testo" ? icoTesto(x, { ...m, vista: "testo", t }) : icoPdfKo(x, m);
    try {
      const doc = x.pdf = await lib.getDocument({ data: new Uint8Array(buf).slice(), isEvalSupported: false, disableFontFace: false,
        useSystemFonts: true, useWorkerFetch: false, disableAutoFetch: true, disableStream: true, verbosity: 0 }).promise;
      if (!vivo()) return;
      const p1 = await doc.getPage(1);
      const v1 = p1.getViewport({ scale: 1 });
      const testa = icoTestaAlta(x);
      const posto = icoPostoPagina({ icona: x.rect, ratio: v1.width / v1.height, testa, vw: innerWidth, vh: innerHeight });
      icoMetti(x, posto);
      const carte = x.dentro.querySelector(".carte");
      carte.innerHTML = "";
      if (doc.numPages > 1) x.dentro.querySelector(".testa").insertAdjacentHTML("beforeend", `<span class="letti">${doc.numPages} pagine · scorri</span>`);
      // ogni pagina alta quanto lo spazio sotto l'intestazione (intera in vista), mai più larga del riquadro
      const altezza = posto.h - testa - 2, larghezza = posto.w - 2, dpr = window.devicePixelRatio || 1;
      for (let n = 1; n <= doc.numPages && vivo(); n++) {
        const p = n === 1 ? p1 : await doc.getPage(n);
        const vn = p.getViewport({ scale: 1 });
        const s = Math.min(altezza / vn.height, larghezza / vn.width);
        const vp = p.getViewport({ scale: s * dpr });
        const c = document.createElement("canvas");
        c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        c.style.width = `${Math.floor(vp.width / dpr)}px`; c.style.height = `${Math.floor(vp.height / dpr)}px`;
        c.setAttribute("aria-label", `Pagina ${n}`);
        carte.appendChild(c);
        await p.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      }
    } catch {
      if (!vivo()) return;
      return t && t.stato === "testo" ? icoTesto(x, { ...m, vista: "testo", t }, "PDF non disegnato: il testo letto") : icoPdfKo(x, m);
    }
  }
  function icoPdfKo(x, m) {
    x.dentro.innerHTML = `${icoTestaHtml(x, m)}<div class="msg">PDF non disegnato qui: aprilo con un clic sull'icona, o con «Apri» nella Tabella esami.</div>`;
    icoMetti(x, icoPosto({ icona: x.rect, w: 380, h: 110, vw: innerWidth, vh: innerHeight }));
  }

  const ICO_CSS = `
    :host { all: initial; contain: layout style; }
    @media print { :host { display: none !important; } }
    * { box-sizing: border-box; }
    .pop { position: absolute; display: flex; flex-direction: column; background: #fff; color: var(--testo); border: 1px solid #C4D0DC; border-radius: 8px;
           box-shadow: 0 14px 34px rgba(16, 24, 40, .20), 0 2px 6px rgba(16, 24, 40, .10); font: 12.5px/1.35 -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
           font-variant-numeric: tabular-nums; text-align: left; animation: icoSu .09s ease-out; }
    @keyframes icoSu { from { opacity: 0; } to { opacity: 1; } }
    @media (prefers-reduced-motion: reduce) { .pop { animation: none; } }
    .dentro { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; overflow: hidden; border-radius: 8px; }
    /* la freccia, verso l'icona */
    .frc { position: absolute; top: calc(var(--frc) - 7px); left: -8px; width: 14px; height: 14px; background: #fff; border-left: 1px solid #C4D0DC; border-bottom: 1px solid #C4D0DC;
           transform: rotate(45deg); }
    .pop.asx .frc { left: auto; right: -8px; border: 0; border-right: 1px solid #C4D0DC; border-top: 1px solid #C4D0DC; }
    /* l'icona: un anello, finché il riquadro è aperto; il ponte dall'anello alla freccia */
    .anello { position: absolute; border: 2px solid var(--azione); border-radius: 6px; box-shadow: 0 0 0 4px rgba(11, 92, 173, .18); pointer-events: none; }
    .ponte { position: absolute; pointer-events: none; background: var(--azione); }
    /* l'intestazione: che cosa, di quando, letti alle */
    .testa { flex: none; display: flex; align-items: baseline; gap: 10px; min-height: 34px; padding: 8px 12px 6px; border-bottom: 1px solid #E3E8EF; background: #F6F8FB;
             white-space: nowrap; overflow: hidden; border-radius: 8px 8px 0 0; }
    .tipo { flex: none; font-size: 11px; font-weight: 700; letter-spacing: .06em; color: #35506B; }
    .nome { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 700; color: #16232E; }
    .quando { flex: none; color: #35506B; }
    .letti, .conto { flex: none; font-size: 11.5px; color: var(--neutro); }
    .letti.vecchia { color: #8A5A00; font-weight: 600; }
    .conto { margin-left: auto; }
    .conto b { color: var(--err); }
    .conto i { font-style: italic; }
    /* il laboratorio: colonne di righe «nome · valore · unità · intervallo», tutte in vista */
    .corpo { flex: 1 1 auto; min-height: 0; overflow: hidden; }
    .corpo.scorre { overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
    .v-lab .corpo { padding: 8px 10px 8px; }
    .cols { display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); column-gap: 0; }
    .col { min-width: 0; padding: 0 8px; }
    .col + .col { border-left: 1px solid #EEF2F6; }
    .r { display: grid; grid-template-columns: minmax(0, 1fr) 62px 50px 80px; column-gap: 6px; align-items: baseline; height: var(--rh); line-height: var(--rh);
         border-bottom: 1px solid #F3F5F8; white-space: nowrap; }
    .n { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: #16232E; }
    .v { text-align: right; font-weight: 600; color: var(--testo); }
    .v b { font-weight: 700; margin-left: 1px; }
    .r.due { height: auto; line-height: 16px; padding: 2px 0; }
    .v .alt2 { display: block; font-size: 11px; font-weight: 400; font-style: normal; color: #4A5B6B; white-space: nowrap; }
    .v .alt2.fuori { color: var(--err); font-weight: 600; }
    .u { color: var(--neutro); font-size: 11px; overflow: hidden; text-overflow: ellipsis; }
    .g { color: #7F8D9A; font-size: 11px; overflow: hidden; text-overflow: ellipsis; }
    .r.fuori .v, .r.fuori .n { color: var(--err); font-weight: 700; }
    .r.parz .v { font-style: italic; }
    .cols.piccolo { font-size: 11.5px; }
    .cols.piccolo .r { grid-template-columns: minmax(0, 1fr) 56px 44px 72px; }
    .cols.piccolo .u, .cols.piccolo .g { font-size: 10.5px; }
    /* il referto: la pagina a tutta altezza; più pagine scorrono */
    .carte { overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; background: #E9EEF3; display: flex; flex-direction: column; align-items: center; gap: 8px;
             border-radius: 0 0 8px 8px; }
    .carte canvas { display: block; flex: none; background: #fff; }
    .carta { flex: none; width: 100%; min-height: 100%; background: #fff; }
    .carta.vuota { display: flex; align-items: center; justify-content: center; }
    .carta.vuota i, .stato.run i { width: 8px; height: 8px; border-radius: 50%; background: var(--azione); animation: psaPulse 1.2s ease-in-out infinite; }
    .carta.testo { padding: 26px 30px; font: 13px/1.5 Georgia, "Times New Roman", serif; color: #1F2933; }
    .carta.testo p { margin: 0 0 4px; white-space: pre-wrap; overflow-wrap: anywhere; }
    .carta.testo .nota { font: 600 11.5px/1.4 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #8A5A00; margin-bottom: 12px; }
    @keyframes psaPulse { 0%, 100% { opacity: .35; } 50% { opacity: 1; } }
    /* «Non ancora letto» */
    .manca { padding: 10px 12px 12px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
    .manca b { font-size: 13px; color: #16232E; }
    .manca p { margin: 0; color: #35506B; }
    .stato { display: flex; align-items: center; gap: 8px; color: #35506B; }
    .stato.err { color: var(--err); font-weight: 600; }
    .leggi { margin-top: 2px; height: 30px; padding: 0 14px; border: 1px solid var(--azione); border-radius: 7px; background: var(--azione); color: #fff;
             font: 700 12.5px/1 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; cursor: pointer; }
    .leggi:hover { background: #094C8F; }
    .msg { padding: 12px; color: #35506B; }
    .msg.grave { color: var(--err); font-weight: 700; }
  `;
