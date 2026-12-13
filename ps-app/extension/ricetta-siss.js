/*
 * PS Assist — «Ricetta SISS», nella scheda del Prescrittivo Regionale.
 *
 * Fa qualcosa SOLO per una richiesta che il service worker le consegna
 * (ricetta-sw.js: «chi sono?», una volta sola) — il medico ha toccato «Apri
 * SISS prescrizioni» nel pannello. Allora guida l'app come una persona,
 * attraverso la sua interfaccia — mai una richiesta fatta da noi:
 *   Home → «Nuova Prescrizione» → identificazione col codice fiscale → Cerca
 *   → l'intestazione del SISS deve essere il paziente del gestionale (Cognome,
 *   Nome, Id personale = CF), o «Errore grave» e stop → e qui si ferma: la
 *   ricetta la fa il medico, a mano (3.98: nessun farmaco cercato, scelto o
 *   scritto da noi).
 * Registra, Salva, Stampa, Cancella: mai (clicca() li rifiuta). Le pagine di
 * accesso, la carta, il PIN: mai toccati. Ogni passo si rilegge dal DOM; una
 * cosa che non torna ferma tutto e dice dove. Il medico che scrive in questa
 * scheda ferma il giro.
 *
 * Fuori da un giro: dice al service worker quando la scheda è entrata (per la
 * richiesta che aspettava il login).
 */
(() => {
  if (window.__psaRicetta || window.top !== window) return;
  window.__psaRicetta = true;
  const ask = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(m, (r) => { void chrome.runtime.lastError; res(r || null); }); } catch { res(null); }
  });
  // I tempi. La scheda del SISS di solito è dietro, e da tanto: Chrome ne
  // rallenta i timer (anche a uno al minuto, se sono in fila). Qui si aspetta
  // sui cambiamenti della pagina (MutationObserver), col timer solo di riserva.
  const cambio = (ms) => new Promise((r) => {
    let t = null;
    const mo = new MutationObserver(() => { mo.disconnect(); clearTimeout(t); r(); });
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    t = setTimeout(() => { mo.disconnect(); r(); }, ms);
  });
  const testo = (el) => String((el && el.textContent) || "").replace(/\s+/g, " ").trim();
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // ------------------------------------------------------------ la traccia
  // Ogni passo del giro va nella traccia (traccia-sw.js), già pulito qui
  // (traccia.js): mai il nome o il codice fiscale del paziente (`trNomi`, e
  // quelli dell'intestazione del SISS), mai un testo libero (il codice fiscale
  // scritto: solo la lunghezza). Sì: i selettori, quanti elementi, le attese
  // scadute. Poi, finito il giro, quello che fa il medico su questa scheda
  // (`osserva`). Mai un errore da qui: il giro va avanti comunque.
  const TR = globalThis.PsaTraccia || null;
  let trId = "", trNomi = [], osserva = null, trForma = false;
  function trNomiPagina() {
    try { const h = intestazione(); if (h) for (const w of TR.nomiDa(`${h.cognome} ${h.nome}`, h.cf)) if (!trNomi.includes(w)) trNomi.push(w); } catch { /* niente */ }
    return trNomi;
  }
  function T(fase, testo, dati = null) {
    try {
      if (!TR || !trId) return;
      const p = TR.passo(fase, testo, dati, trNomiPagina());
      chrome.runtime.sendMessage({ t: "tracciaPassi", tipo: "ricetta", id: trId, passi: [p] }, () => void chrome.runtime.lastError);
    } catch { /* la traccia non c'è: niente */ }
  }
  // un testo della pagina che può portare un identificativo (un dialogo: un NRE, un numero di pratica)
  const senzaNumeri = (t) => String(t || "").replace(/\d{5,}/g, "#");
  // un elemento descritto senza il suo valore: tag, type, formcontrolname, name, id, la colonna, l'etichetta
  function desc(el) {
    if (!el || !el.tagName) return {};
    const tag = el.tagName.toLowerCase(), bottone = /^(button|a|mat-option|mat-radio-button|mat-checkbox|mat-card)$/.test(tag) || el.getAttribute("role") === "button";
    const campo = el.closest("mat-form-field");
    const etich = el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.getAttribute("mattooltip") || el.getAttribute("title")
      || (campo && testo($("mat-label, label", campo))) || (!bottone ? ""
        // (sulla pagina d'identificazione un link o una carta può essere un paziente: solo quanto è lungo)
        : vista() === "identifica" && /^(a|mat-card)$/.test(tag) ? `${testo(el).length} car.` : tag === "mat-card" ? testo($("p", el)).slice(0, 40) : testo(el).slice(0, 40));
    const col = (el.closest("td, th") && [...el.closest("td, th").classList].find((c) => c.startsWith("mat-column-"))) || "";
    return { tag, type: el.getAttribute("type") || "", fc: el.getAttribute("formcontrolname") || "", name: el.getAttribute("name") || "", id: el.id || "",
      cls: col, etich: senzaNumeri(etich) };
  }
  // La forma della vista: i campi e i bottoni, senza valori (una volta per giro, e dove si ferma)
  function forma(perche) {
    try {
      if (!TR) return;
      const radice = $("app-root") || document.body;
      const el = $$("input, select, textarea, mat-select, button, mat-radio-button, mat-checkbox, mat-card, [role=button]", radice)
        .filter((x) => !x.closest(".cdk-overlay-container") || x.closest("mat-dialog-container")).slice(0, 150);
      const righe = el.map((x) => TR.descrivi(desc(x), trNomiPagina()));
      for (let i = 0; i < Math.max(1, righe.length); i += 30) {
        T("forma", `la pagina (${perche}): vista «${vista()}», ${righe.length} campi e bottoni${righe.length > 30 ? ` (${i / 30 + 1}/${Math.ceil(righe.length / 30)})` : ""}`, { elementi: righe.slice(i, i + 30) });
      }
    } catch { /* niente */ }
  }

  // ------------------------------------------------------------ le viste
  const vista = () => {
    const p = location.pathname;
    if (/\/pages\/prescription\/editing\/preview/.test(p)) return "anteprima";
    if (/\/pages\/prescription\/editing/.test(p)) return "editing";
    if (/\/pages\/prescription\/patient-identify/.test(p)) return "identifica";
    if (/\/pages\/dashboard/.test(p)) return "dashboard";
    if (/\/login\b|\/pile-api\//.test(p)) return "accesso";
    return "altro";
  };
  // entrato: l'app disegnata con l'operatore in alto (la pagina d'accesso non ce l'ha)
  const dentro = () => vista() !== "accesso" && !!$("app-layout app-header-user");
  const libero = () => !$("app-loader .spinner-container");
  const dialogo = () => $(".cdk-overlay-container mat-dialog-container");
  const ricercaBox = () => $("app-prescription-regional-specialties-search input") || $('input[placeholder="Ricerca specialistica/farmaco"]');
  const quesitoBox = () => $("app-prescription-create app-prescription-diagnostic-question input[formcontrolname=diagnosticQuestionText]");
  const righeFarmaci = (r = document) => $$("app-prescription-drugs tbody tr", r).filter((tr) => $("td.mat-column-code", tr));
  // c'è già una ricetta qui? (una scheda così non si usa: è del medico)
  const conContenuto = () => vista() === "anteprima"
    || (vista() === "editing" && (righeFarmaci().length > 0 || !!(quesitoBox()?.value || "").trim() || !!(ricercaBox()?.value || "").trim()));

  // il medico sta scrivendo qui? (solo i suoi tasti veri: i nostri eventi non
  // sono «isTrusted». Non «input»: quello di una casella premuta da noi lo è)
  let suoTasto = 0;
  for (const ev of ["keydown", "paste"]) document.addEventListener(ev, (e) => { if (e.isTrusted) suoTasto = Date.now(); }, true);
  const scrive = () => Date.now() - suoTasto < 4000;

  // ------------------------------------------------------------ i gesti
  // Un clic solo dove serve: mai su un bottone che registra, salva, stampa,
  // cancella o esce. Il controllo guarda il testo, il tooltip e l'etichetta.
  // (una voce della tendina è un farmaco: il suo nome può contenere qualunque parola)
  const VIETATO = /\b(registra|salva|stampa|cancella|elimina|annulla|invia|firma|logout|esci)/i;
  function clicca(el) {
    if (!el) throw new Error("niente da premere");
    const b = el.closest("button, a, mat-card, mat-option, mat-radio-button, [role=button]") || el;
    const etich = [testo(b), b.getAttribute("mattooltip"), b.getAttribute("title"), b.getAttribute("aria-label")].filter(Boolean).join(" ");
    if (b.tagName !== "MAT-OPTION" && VIETATO.test(etich)) throw new Error(`non premo «${etich.slice(0, 40)}»`);
    el.click();
  }
  // Un campo di Angular: il valore col setter nativo, poi gli eventi che l'app ascolta
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  function scrivi(el, v) {
    el.focus();
    setter.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const lascia = (el) => { el.dispatchEvent(new Event("blur")); el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); el.blur(); };
  // aspetta che una cosa sia vera, con l'app libera (niente rotella)
  async function finche(fn, ms = 15000, cosa = "") {
    const t0 = Date.now();
    for (; Date.now() - t0 < ms; await cambio(400)) {
      if (fermata) throw new Fermo("fermata da te");
      if (scrive()) { T("medico", "il medico scrive in questa scheda (un tasto vero negli ultimi 4 s): mi fermo", { aspettavo: cosa || "—" }); throw new Fermo("stai scrivendo nel SISS: completa tu"); }
      if (!libero()) continue;
      const x = fn();
      if (x) { if (cosa) T("atteso", `${cosa}: sì, dopo ${Date.now() - t0} ms`); return x; }
    }
    T("scaduta", `attesa scaduta dopo ${ms} ms: ${cosa || "?"}`, { vista: vista(), rotella: !libero(), dialogo: !!dialogo() });
    return null;
  }
  class Fermo extends Error {}

  // ------------------------------------------------------------ il giro
  let lavoro = null, fermata = false;
  const passo = (t, extra = {}) => ask({ t: "ricettaPasso", id: lavoro.id, testo: t, ...extra });
  const fine = (esito, testo, extra = {}) => ask({ t: "ricettaFine", id: lavoro.id, esito, testo, ...extra });

  async function aIdentifica() {
    T("inizio", "la scheda del SISS comincia il giro", { vista: vista(), dentro: dentro(), url: location.pathname.slice(0, 80) });
    if (vista() === "identifica" && $("#idCard")) return;
    if (vista() !== "dashboard") {
      const home = $('a[href$="/prescrittivoRegionale/pages/dashboard"]');
      T("cerco", "il link «Home»: a[href$=\"/prescrittivoRegionale/pages/dashboard\"]", { trovati: $$('a[href$="/prescrittivoRegionale/pages/dashboard"]').length });
      if (!home) throw new Fermo("Fermato su «Home»: non trovo il link nel SISS");
      clicca(home);
      if (!await finche(() => vista() === "dashboard", 15000, "la vista «dashboard» dopo Home")) throw new Fermo("Fermato su «Home»: il SISS non torna alla pagina iniziale");
    }
    const card = await finche(() => $$("mat-card").find((c) => testo($("p", c)) === "Nuova Prescrizione"), 15000, "la mat-card «Nuova Prescrizione»");
    T("cerco", "mat-card con <p> «Nuova Prescrizione»", { carte: $$("mat-card").map((c) => testo($("p", c)).slice(0, 40)), trovata: !!card });
    if (!card) throw new Fermo("Fermato su «Nuova Prescrizione»: non la trovo nel SISS");
    clicca(card);
    if (!await finche(() => vista() === "identifica" && $("#idCard"), 15000, "la vista «identifica» con #idCard")) throw new Fermo("Fermato su «Nuova Prescrizione»: la pagina di identificazione non si apre");
  }
  // il paziente dell'intestazione: «Cognome: X», «Nome: Y», «Id personale: CF»
  function intestazione() {
    const r = $("app-prescription-patient");
    if (!r) return null;
    const campo = (et) => {
      const s = $$("span", r).find((x) => new RegExp(`^${et}:`).test(testo(x).replace(/^\s+/, "")) && $(".npri-very-bold", x));
      return s ? testo($(".npri-very-bold", s)) : "";
    };
    return { cognome: campo("Cognome"), nome: campo("Nome"), cf: campo("Id personale").toUpperCase() };
  }
  const parole = (s) => norm(s).split(" ").filter(Boolean).sort().join(" ");

  async function identifica() {
    await aIdentifica();
    await passo("Identifico il paziente nel SISS…");
    const box = $("#idCard");
    scrivi(box, lavoro.cf);
    lascia(box);
    T("scrivo", "il codice fiscale in #idCard (ID Personale)", { campo: TR ? TR.descrivi(desc(box)) : "", riletto: box.value === lavoro.cf ? "uguale" : `diverso ${TR ? TR.lunghezza(box.value) : ""}` });
    if (box.value !== lavoro.cf) throw new Fermo("Fermato su «ID Personale»: il codice fiscale non si è scritto");
    const cerca = await finche(() => $$("app-patient-search-filters button[type=submit]").find((b) => testo(b) === "Cerca" && !b.disabled), 8000, "il bottone «Cerca» acceso (app-patient-search-filters button[type=submit])");
    T("cerco", "app-patient-search-filters button[type=submit] «Cerca»", { bottoni: $$("app-patient-search-filters button[type=submit]").map((b) => `${testo(b).slice(0, 20)}${b.disabled ? " (spento)" : ""}`) });
    if (!cerca) throw new Fermo("Fermato su «Cerca» paziente: il SISS non lo lascia premere");
    clicca(cerca);
    const ok = await finche(() => vista() === "editing" && intestazione()?.cf, 30000, "la vista «editing» con l'intestazione del paziente");
    if (!ok) {
      const d = dialogo();
      T("identifica", "il paziente non si apre", { vista: vista(), dialogo: d ? senzaNumeri(testo(d)).slice(0, 200) : "nessuno", intestazione: !!$("app-prescription-patient") });
      throw new Fermo(d ? "Fermato sull'identificazione: il SISS mostra un messaggio — leggilo tu"
        : "Fermato sull'identificazione: il SISS non ha aperto la ricetta del paziente — scegli tu il paziente");
    }
    const h = intestazione();
    const cfOk = h.cf === lavoro.cf, nomeOk = parole(`${h.cognome} ${h.nome}`) === parole(lavoro.nome);
    T("identifica", "l'intestazione del SISS (app-prescription-patient: Cognome, Nome, Id personale) contro il paziente del gestionale", { cf: cfOk ? "uguale" : "diverso", nome: nomeOk ? "uguale" : "diverso" });
    if (!trForma) { trForma = true; forma("dopo l'identificazione"); }
    if (!cfOk || !nomeOk) {
      const e = new Fermo("Errore grave: il SISS mostra un altro paziente. Non ho scritto niente: controlla nel SISS.");
      e.grave = true; e.passo = "paziente"; e.dati = { cf: cfOk ? "uguale" : "diverso", nome: nomeOk ? "uguale" : "diverso" };
      throw e;
    }
  }

  // Il giro: l'identificazione, e la scheda è del medico (il service worker la porta davanti).
  async function gira() {
    try {
      await identifica();
      await fine("aperta");
    } catch (e) {
      T("fermo", e instanceof Fermo ? "il giro si ferma" : "un errore inatteso nel giro", { messaggio: senzaNumeri(String(e && e.message || e)).slice(0, 200), grave: !!(e && e.grave), fermataDaTe: fermata, vista: vista() });
      forma("dove si è fermato");
      if (fermata) return;
      const t = e instanceof Fermo ? e.message : `Fermato: ${String(e && e.message || e).slice(0, 120)} — completa tu nel SISS`;
      await fine(e && e.grave ? "errore" : "fermo", t, { grave: !!(e && e.grave), passo: (e && e.passo) || "identificazione", dati: (e && e.dati) || null });
    } finally {
      lavoro = null;
      // da qui il «dopo»: quello che fa il medico su questa scheda, finché il service worker tiene aperta la traccia
      if (osserva && !osserva.fino) osserva.fino = Date.now() + 6 * 60e3;
      ask({ t: "tracciaQui", tipo: "ricetta" }).then((r) => { if (r && r.ok && osserva && r.id === osserva.id && r.fino) osserva.fino = r.fino; }).catch(() => {});
    }
  }

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (!m || typeof m !== "object") return;
    if (m.t === "ricettaStato") { reply({ vista: vista(), dentro: dentro(), occupata: !lavoro && conContenuto(), scrive: scrive() }); return; }
    if (m.t === "ricettaSveglia") {
      reply({ ok: true });
      if (lavoro) return;
      ask({ t: "ricettaChi" }).then((r) => {
        if (!r || !r.lavoro || lavoro) return;
        lavoro = r.lavoro; fermata = false;
        try { trId = String(lavoro.id || ""); trNomi = TR ? TR.nomiDa(lavoro.nome, lavoro.cf) : []; trForma = false; osserva = { id: trId, fino: 0 }; osservaGesti(); } catch { /* niente */ }
        gira();
      });
      return;
    }
    if (m.t === "ricettaFerma") { reply({ ok: true }); if (lavoro && lavoro.id === m.id) fermata = true; return; }
  });

  // ------------------------------------------------------------ il medico, a mano
  // Sulla scheda del giro (anche mentre lavora: i nostri eventi non sono «isTrusted»)
  // e per qualche minuto dopo: che cosa tocca il medico. Bottoni e voci delle
  // tendine col loro testo (parole dell'app, farmaci col codice); i campi col
  // valore solo se sono di farmaco o di posologia (la ricerca, quantità,
  // posologia), se no la lunghezza; mai una riga della pagina d'identificazione.
  const attivo = () => !!osserva && !!trId && (!osserva.fino || Date.now() < osserva.fino);
  let tendinaDi = "";
  const CHIARO = /posolog|dos|freq|durat|quant/i;
  function osservaGesti() {
    if (osservaGesti.su || !TR) return;
    osservaGesti.su = true;
    document.addEventListener("click", (e) => {
      try {
        if (!e.isTrusted || !attivo() || !e.target || !e.target.closest) return;
        const el = e.target.closest("button, a, mat-option, [role=option], mat-radio-button, mat-checkbox, mat-select, [role=button], mat-card, input, textarea, select");
        if (!el) { T("medico", `clic su ${e.target.tagName ? e.target.tagName.toLowerCase() : "?"}`, { dove: vista() }); return; }
        const tag = el.tagName.toLowerCase();
        if (tag === "mat-select") tendinaDi = el.getAttribute("formcontrolname") || "";
        if (/^(input|textarea|select)$/.test(tag) && !/^(radio|checkbox|submit|button)$/.test(el.type)) return;   // (il valore lo dice «change»)
        const t = senzaNumeri(testo(el));
        let quale = "";
        if (tag === "mat-option" || el.getAttribute("role") === "option") {
          const farmaco = /^\S+\s+-\s+/.test(testo(el));
          quale = farmaco ? `«${TR.pulisci(testo(el), trNomiPagina(), 100)}»`
            : vista() !== "identifica" && !/esenz|exempt/i.test(tendinaDi) && t.length <= 40 ? `«${TR.pulisci(t, trNomiPagina(), 40)}»` : TR.lunghezza(t);
          T("medico", `sceglie una voce${tendinaDi ? ` della tendina ${tendinaDi}` : ""}: ${quale}`, { dove: vista() });
          return;
        }
        const etich = vista() === "identifica" && /^(a|mat-card)$/.test(tag) ? TR.lunghezza(t) : `«${TR.pulisci(t, trNomiPagina(), 40)}»`;
        T("medico", `clic: ${TR.descrivi({ ...desc(el), etich: "" })} ${etich}`, { dove: vista() });
        if (/^(mat-radio-button|mat-checkbox)$/.test(tag) || el.type === "radio" || el.type === "checkbox") {
          setTimeout(() => { const i = el.querySelector?.("input") || el; T("medico", `…ora ${i.checked ? "spuntato" : "non spuntato"}`); }, 0);
        }
      } catch { /* niente */ }
    }, true);
    document.addEventListener("change", (e) => {
      try {
        if (!e.isTrusted || !attivo() || !e.target || !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
        const el = e.target;
        if (/^(radio|checkbox)$/.test(el.type)) return;
        const fc = el.getAttribute("formcontrolname") || "";
        const chiaro = el === ricercaBox() || CHIARO.test(fc) || (el.tagName === "SELECT");
        T("medico", `scrive in ${TR.descrivi(desc(el))}: ${el.id === "idCard" || fc === "diagnosticQuestionText" ? TR.lunghezza(el.value) : TR.valore(el.value, chiaro, trNomiPagina())}`, { dove: vista() });
      } catch { /* niente */ }
    }, true);
  }
  // una pagina appena aperta (o ricaricata): è la scheda di un giro, o del suo «dopo»?
  ask({ t: "tracciaQui", tipo: "ricetta" }).then((r) => {
    if (!r || !r.ok || lavoro) return;
    trId = String(r.id || ""); osserva = { id: trId, fino: r.stato === "dopo" ? r.fino : 0 };
    T("pagina", "la pagina del SISS si è aperta (o ricaricata) su questa scheda", { vista: vista(), dentro: dentro(), stato: r.stato });
    osservaGesti();
  }).catch(() => {});
  let vistaT = "", dialogoT = false;

  // ------------------------------------------------------------ fuori dal giro
  // La vista cambia senza ricaricare (pushState): la si guarda ogni tanto.
  // Entrata → lo si dice (una richiesta aspettava il login).
  let ultima = "", nata = Date.now();   // (quando è nata questa pagina: la prima volta lo si dice)
  setInterval(() => {
    try {
      if (attivo()) {
        const vv = vista(), d = !!dialogo();
        if (vv !== vistaT) { vistaT = vv; T("vista", `la vista è «${vv}»`, vv === "anteprima" ? { stato: (/STATO:\s*([A-Z]+)/.exec(testo($("app-prescription-previews"))) || [, "—"])[1] } : null); }
        if (d !== dialogoT) { dialogoT = d; T("dialogo", d ? "il SISS apre un dialogo" : "il dialogo si chiude", d ? { testo: senzaNumeri(testo(dialogo())).slice(0, 200) } : null); }
      }
    } catch { /* niente */ }
    const v = `${vista()}|${dentro()}`;
    if (v !== ultima) { ultima = v; if (dentro()) { ask({ t: "ricettaQui", vista: vista(), dentro: true, nata }); nata = 0; } }
  }, 500);
})();
