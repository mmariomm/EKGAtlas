//@frammento 79-diagnosi-pagina.js — «Ricerca diagnosi nella dimissione»: un campo di ricerca nostro su ogni riga di
//@  diagnosi della pagina di dimissione (un ospite col suo Shadow DOM), che scrive il codice nella casella di quella riga.
  // ==================================================== Ricerca diagnosi nella pagina
  // Deciso dal medico: acceso (⋯ → «Nel gestionale · Ricerca diagnosi nella
  // dimissione», per PC, spento di default), nella pagina di dimissione del
  // gestionale accanto a ogni casella del codice (DIAGNOSI_1 «Diagnosi
  // principale», DIAGNOSI_2 «Diagnosi secondaria»…) c'è un campo «Cerca
  // diagnosi…»: la stessa ricerca della vista Diagnosi del pannello (icdCerca,
  // lo stesso catalogo dal service worker, chiesto al primo fuoco), i
  // risultati in una tendina sovrapposta. Un clic (o Invio sulla voce
  // evidenziata) scrive il codice nella casella DI QUELLA RIGA — anche se è
  // piena — come la 3.94.6 (diagScriviCasella: setter nativo, input, change,
  // blur), lo copia, lo conta fra «Le tue», e lascia accanto «I21.000 ·
  // titolo — salva tu la pagina». Salva sempre il medico: niente invii, niente
  // LOV, nessuna richiesta, mai _DESCR, DIAGNOSI_ID_n o il testo libero.
  //
  // L'ospite sta nella cella della casella, in fondo (dopo la lista del
  // gestionale e il campo nascosto): nessun <tr> nuovo, nessun nodo del
  // gestionale toccato. La cella è «nowrap»: se accanto la tabella si
  // allargherebbe, l'ospite va a capo, sotto le caselle. Il campo sta nello
  // Shadow DOM: non è del modulo, e i suoi tasti non arrivano alla pagina.
  // Spento, nella pagina non c'è niente. Solo nell'estensione.
  const DPAG_ON = "diagPagina.v1";   // store (questo PC): acceso? (spento di default)
  const DPAG_ATTR = "diagnosi";      // data-psassist degli ospiti (il registratore non li registra)
  const DPAG_MAX = 40;
  let DPAG = [];                     // [{ host, root, name, campo, tendina, nota, sel, righe }]
  const dpagNonMontate = new Set();  // le righe non montate: il Registro lo dice una volta per pagina
  let dpagAscolta = false;

  const diagPaginaAccesa = () => store.get(DPAG_ON, false) === true;
  function diagPaginaPossibile(panel) {
    return !!panel && hasExt() && !SOLA_LETTURA && !TABELLONE && !LAVORO && !PONTE_VALORI && IN_PSO && !extPersa();
  }
  function diagPaginaTogli() {
    for (const x of DPAG) x.host.remove();
    DPAG = [];
  }

  // In fondo a ogni render() del pannello: monta quello che manca, o toglie tutto.
  function diagnosiPagina(panel) {
    try {
      if (!dpagAscolta) {
        dpagAscolta = true;
        window.addEventListener("storage", (ev) => { if (ev.key === NS + DPAG_ON) diagnosiPagina(panel); });   // acceso o spento da un'altra scheda
      }
      if (!diagPaginaPossibile(panel) || !diagPaginaAccesa()) return diagPaginaTogli();
      DPAG = DPAG.filter((x) => x.host.isConnected);
      for (const c of diagCaselleDom()) {
        if (DPAG.some((x) => x.name === c.name)) continue;
        const descr = document.getElementsByName(c.name + "_DESCR")[0] || null;
        const td = c.el.closest("td");
        const no = diagPagMontabile({ casella: !!c.el, descr: !!descr, stessaCella: !!td && !!descr && descr.closest("td") === td });
        if (no) {
          if (!dpagNonMontate.has(c.name)) { dpagNonMontate.add(c.name); panel.log(`${now()}  Ricerca diagnosi: ${c.name} — ${no}, non la metto`); }
          continue;
        }
        dpagMonta(panel, c, td);
      }
    } catch (e) {
      try { panel.log(`${now()}  Ricerca diagnosi: ${e && e.message}`); } catch { /* niente */ }
    }
  }

  function dpagMonta(panel, c, td) {
    const tab = td.closest("table");
    const prima = tab ? tab.getBoundingClientRect().width : 0;
    const host = document.createElement("span");
    host.id = `psassist-diagpag-${c.n}`;
    host.setAttribute("data-psassist", DPAG_ATTR);
    host.style.cssText = "display:inline-block;vertical-align:middle;margin:0 0 0 6px;padding:0;border:0";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${COLORS}${DPAG_CSS}</style><span class="dp"><input class="dpq" type="text" autocomplete="off" spellcheck="false"
        placeholder="Cerca diagnosi…" aria-label="PS Assist: cerca la diagnosi per ${esc(c.etichetta)}" title="PS Assist: più parole in qualsiasi ordine, o il codice. Un clic sulla voce scrive il codice in «${esc(c.etichetta)}» (salva tu la pagina)"><span class="dpnota" hidden></span></span>
      <div class="dpt" role="listbox" hidden></div>`;
    const x = { host, root, name: c.name, n: c.n, etichetta: c.etichetta, campo: root.querySelector(".dpq"), tendina: root.querySelector(".dpt"),
      nota: root.querySelector(".dpnota"), sel: 0, righe: [] };
    x.tab = tab; x.tabW = prima;
    DPAG.push(x);
    td.appendChild(host);
    dpagAdatta(x);
    dpagLega(panel, x);
  }

  // La cella è «nowrap»: se accanto la tabella si allarga, l'ospite va a capo sotto le caselle.
  function dpagAdatta(x, forza = false) {
    if (x.aCapo || (!forza && (!x.tab || x.tab.getBoundingClientRect().width <= x.tabW + 1))) return;
    x.aCapo = true;
    x.host.style.cssText = "display:block;margin:3px 0 0;padding:0;border:0";
  }
  // lo spazio per la riga dopo la scelta: dal campo al bordo della cella (la riga si accorcia coi puntini, la
  // tabella non si allarga)
  function dpagSpazio(x) {
    const td = x.host.closest("td");
    if (!td) return 300;
    const cs = getComputedStyle(td);
    const destra = td.getBoundingClientRect().right - (parseFloat(cs.paddingRight) || 0) - (parseFloat(cs.borderRightWidth) || 0);
    return Math.floor(destra - x.campo.getBoundingClientRect().right - 12);
  }

  // le voci da mostrare: la stessa ricerca della vista Diagnosi (a campo vuoto «Le tue»)
  function dpagVoci(panel, q) {
    const tue = store.get(DIAG_TUE, {}) || {};
    if (!diagParole(q).length) return { titolo: "Le tue", righe: diagChip(tue).map((v) => ({ c: v.c, t: v.d, i9: "", etichetta: "", tua: true, inc: [] })), parole: [], altre: 0 };
    if (!panel._icd) return { stato: panel._icdStato === "assente" ? ICD_MANCA : "Carico il catalogo ICD-10…", righe: [], parole: [] };
    const r = icdCerca(panel._icd, q, tue, DPAG_MAX);
    return { righe: r.righe.map(({ k, tua, etichetta, inc, sopra }) => ({ ...panel._icd.voci[k], tua, etichetta, inc: inc.length ? inc : sopra })), parole: r.parole,
      altre: r.totale - r.righe.length, stato: r.totale ? "" : ICD_NESSUNA };
  }

  function dpagDisegna(panel, x) {
    const v = dpagVoci(panel, x.campo.value);
    x.righe = v.righe;
    if (x.sel >= v.righe.length) x.sel = 0;
    const riga = (y, i) => `<div class="dpr${i === x.sel ? " sel" : ""}${y.tua ? " tua" : ""}" role="option" aria-selected="${i === x.sel}" data-dpi="${i}" title="${esc(`Scrivi ${y.c} in «${x.etichetta}»`)}">
        <b class="dpc">${esc(y.c)}</b><span class="dpx">${icdEvidenzia(y.t, v.parole)}${
        y.etichetta ? `<span class="dps${/^fino/.test(y.etichetta) ? " fino" : ""}">${esc(y.etichetta)}</span>` : ""}${
        y.i9 ? `<span class="dp9">ICD-9 ${esc(icdNove(y.i9))}</span>` : ""}${
        y.inc && y.inc.length ? `<span class="dpinc">${y.inc.map((r) => icdEvidenzia(r, v.parole)).join("<br>")}</span>` : ""}</span></div>`;
    const html = (v.titolo && v.righe.length ? `<div class="dph">${esc(v.titolo)}</div>` : "")
      + v.righe.map(riga).join("")
      + (v.stato ? `<div class="dpv">${esc(v.stato)}</div>` : "")
      + (v.altre > 0 ? `<div class="dpv">altre ${v.altre}: aggiungi una parola</div>` : "");
    x.tendina.innerHTML = html;
    x.tendina.hidden = !html;
    dpagPosto(x);
    x.tendina.querySelector(".dpr.sel")?.scrollIntoView({ block: "nearest" });
  }
  // La tendina è sovrapposta (position: fixed), sotto il campo; sopra se sotto non c'è posto. Larga quanto serve a
  // leggere, mai oltre la finestra.
  function dpagPosto(x) {
    if (x.tendina.hidden) return;
    const r = x.campo.getBoundingClientRect();
    const w = Math.min(560, innerWidth - 16), left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
    const sotto = innerHeight - r.bottom - 8, sopra = r.top - 8;
    const su = sotto < 220 && sopra > sotto;
    const h = Math.max(120, Math.min(360, su ? sopra : sotto));
    Object.assign(x.tendina.style, { left: left + "px", width: w + "px", maxHeight: h + "px",
      top: su ? "" : r.bottom + 3 + "px", bottom: su ? innerHeight - r.top + 3 + "px" : "" });
  }
  // «Cerco…» al posto delle voci (le voci di un testo che non c'è più non si scelgono); aperta, se era chiusa — la
  // misura del posto una volta sola, al primo tasto, non a ogni tasto
  function dpagCerco(x) {
    if (x.tendina.firstElementChild?.classList.contains("dpcerco")) return;
    x.tendina.innerHTML = `<div class="dpv dpcerco" role="status">Cerco…</div>`;
    x.righe = [];
    if (x.tendina.hidden) { x.tendina.hidden = false; dpagPosto(x); }
  }
  function dpagChiudi(x) { x.tendina.hidden = true; x.tendina.innerHTML = ""; x.sel = 0; }

  function dpagLega(panel, x) {
    // il catalogo si chiede al primo fuoco; la tendina si apre a un clic, con ↓ o scrivendo — non passando col Tab
    const carica = () => {
      if (!panel._icd && panel._icdStato !== "assente") {
        panel._icdStato = "carica";
        icd10Carica().then((p) => { panel._icd = p; panel._icdStato = p ? "ok" : "assente"; if (!x.tendina.hidden) dpagDisegna(panel, x); });
      }
    };
    x.campo.addEventListener("focus", carica);
    x.campo.addEventListener("mousedown", () => { carica(); setTimeout(() => { if (x.tendina.hidden) dpagDisegna(panel, x); }, 0); });
    // (3.98.6) un tasto: il testo, e «Cerco…» nella tendina; la ricerca nel catalogo mezzo secondo dopo l'ultimo
    // tasto (una risposta per un testo vecchio non si mostra). A campo vuoto «Le tue», subito.
    const cerca = (x.cerca = dopoPausa((vale) => { if (vale() && x.campo.isConnected) dpagDisegna(panel, x); }));
    x.campo.addEventListener("input", () => {
      x.sel = 0;
      if (!x.nota.hidden) x.nota.hidden = true;
      if (!diagParole(x.campo.value).length) { cerca.annulla(); dpagDisegna(panel, x); return; }
      dpagCerco(x);
      cerca();
    });
    x.campo.addEventListener("blur", () => setTimeout(() => { if (!x.root.activeElement) { x.cerca?.annulla(); dpagChiudi(x); } }, 120));
    // i tasti restano qui: né Invio al modulo, né le scorciatoie della pagina
    const ferma = (e) => e.stopPropagation();
    x.campo.addEventListener("keyup", ferma);
    x.campo.addEventListener("keypress", ferma);
    x.campo.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (!["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(e.key)) return;
      e.preventDefault();
      // (prima della pausa: la ricerca adesso, sul testo scritto — mai la voce di un testo vecchio; Esc la lascia)
      if (e.key === "Escape") cerca.annulla(); else if (cerca.inAttesa()) cerca.ora();
      // ↓ a tendina chiusa la apre (e basta)
      if (e.key === "ArrowDown" && x.tendina.hidden) { carica(); x.sel = 0; return dpagDisegna(panel, x); }
      const t = diagPagTasto(e.key, x.righe.length, x.sel, !x.campo.value);
      x.sel = t.sel;
      if (t.azione === "scegli") return dpagScegli(panel, x, x.sel);
      if (t.azione === "chiudi") { dpagChiudi(x); x.campo.blur(); return; }
      if (t.azione === "svuota") x.campo.value = "";
      dpagDisegna(panel, x);
    });
    // un clic sulla tendina non toglie il fuoco al campo (la tendina non si chiude prima del clic)
    x.tendina.addEventListener("mousedown", (e) => e.preventDefault());
    x.tendina.addEventListener("click", (e) => {
      const r = e.target.closest?.("[data-dpi]");
      if (r) dpagScegli(panel, x, Number(r.getAttribute("data-dpi")));
    });
    const riposiziona = () => { for (const y of DPAG) dpagPosto(y); };
    addEventListener("scroll", riposiziona, { capture: true, passive: true });
    addEventListener("resize", riposiziona, { passive: true });
  }

  // La scelta: il codice nella casella di QUELLA riga (sostituisce), negli appunti, fra «Le tue»; la nota accanto.
  async function dpagScegli(panel, x, i) {
    const y = x.righe[i];
    if (!y) return;
    const el = document.getElementsByName(x.name)[0];
    dpagChiudi(x);
    x.campo.value = "";
    x.campo.blur();   // (il fuoco resta libero: il medico continua nella pagina)
    let ok = false, prima = "";
    if (el && !el.readOnly && !el.disabled) {
      const r = diagScriviCasella(el, y.c);
      ok = r.ok; prima = r.prima;
      // nel Registro: il nome del campo e il codice, nient'altro (come dal pannello)
      panel.log(`${now()} — diagnosi: ${x.name} ${ok ? "←" : "non scritto:"} ${y.c}`);
    }
    const copiato = await copiaTesto(y.c);
    if (ok || copiato) diagCopiata(y.c, y.t);
    // corta, mai troncata: il titolo della voce sta nel title
    x.nota.textContent = diagPagNota(y.c, { ok, copiato, prima });
    x.nota.title = `${y.c} · ${icdPulito(y.t)}`;
    x.nota.classList.toggle("ko", !ok);
    x.nota.hidden = false;
    // accanto non ci sta (la tabella si allargherebbe): l'ospite va a capo, sotto le caselle
    if (!x.aCapo && x.nota.getBoundingClientRect().width > dpagSpazio(x) + 12) dpagAdatta(x, true);
  }

  // lo stile: la famiglia della Tabella esami (pulito, un accento), alto come le caselle del gestionale
  const DPAG_CSS = `
    :host { all: initial; }
    @media print { :host { display: none !important; } }
    .dp { display: inline-flex; align-items: center; gap: 8px; max-width: 100%; font-family: -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
    .dp .dpq { flex: none; box-sizing: border-box; width: 240px; height: 21px; padding: 0 8px; border: 1px solid #B7C3CF; border-radius: 4px; background: #fff;
           color: var(--testo); font: 12px/19px -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
    .dp .dpq::placeholder { color: #8796A5; }
    .dp .dpq:focus { outline: none; border-color: var(--azione); box-shadow: 0 0 0 2px rgba(11,92,173,.18); }
    .dpnota { white-space: nowrap; color: var(--ok); font: 600 12px/1.3 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
    .dpnota.ko { color: var(--att); }
    .dpt { position: fixed; z-index: 2147483646; box-sizing: border-box; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin;
           background: #fff; border: 1px solid #D5DEE8; border-radius: 8px; box-shadow: 0 10px 28px rgba(11,44,80,.18); padding: 4px;
           font: 12.5px/1.35 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: var(--testo); text-align: left; white-space: normal; }
    .dph { padding: 4px 8px 2px; font-size: 10.5px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: var(--neutro); }
    .dpr { display: flex; gap: 10px; align-items: baseline; padding: 5px 8px; border-radius: 5px; cursor: pointer; }
    .dpr.sel, .dpr:hover { background: var(--info-f); }
    .dpc { flex: none; min-width: 58px; color: var(--azione); font-weight: 800; font-variant-numeric: tabular-nums; }
    .dpr.tua .dpc::after { content: "★"; margin-left: 3px; font-size: 9px; color: var(--att); vertical-align: 1px; }
    .dpx { min-width: 0; }
    .dpx mark { background: #FFE08A; color: inherit; border-radius: 2px; }
    .dps { margin-left: 8px; padding: 0 6px; border-radius: 999px; font-size: 10.5px; font-weight: 600; white-space: nowrap; background: var(--info-f); color: var(--info); }
    .dps.fino { background: var(--att-f); color: var(--att); }
    .dp9 { margin-left: 8px; font-size: 11px; color: var(--neutro); white-space: nowrap; }
    .dpinc { display: block; margin-top: 1px; font-size: 11.5px; color: var(--neutro); }
    .dpv { padding: 6px 8px; font-size: 12px; color: var(--neutro); }
  `;
