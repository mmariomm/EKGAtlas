/*
 * PS Assist — «Ricetta SISS», nella scheda del Prescrittivo Regionale.
 *
 * Fa qualcosa SOLO per una ricetta che il service worker le consegna
 * (ricetta-sw.js: «chi sono?», una volta sola). Allora guida l'app come una
 * persona, attraverso la sua interfaccia — mai una richiesta fatta da noi:
 *   Home → «Nuova Prescrizione» → identificazione col codice fiscale → Cerca
 *   → l'intestazione del SISS deve essere il paziente del gestionale (Cognome,
 *   Nome, Id personale = CF), o «Errore grave» e stop → ogni farmaco scritto
 *   nella ricerca del SISS e scelto col suo codice esatto → Quantità,
 *   «Non sostituibile» → quesito → ANTEPRIMA, e qui si ferma.
 * Registra, Salva, Stampa, Cancella: mai (clicca() li rifiuta). Le pagine di
 * accesso, la carta, il PIN: mai toccati. Ogni passo si rilegge dal DOM; una
 * cosa che non torna ferma tutto e dice dove, lasciando quello che è scritto.
 * Il medico che scrive in questa scheda ferma la compilazione.
 *
 * Fuori da una ricetta: dice al service worker quando la scheda è entrata
 * (per la ricetta che aspettava il login) e, su ogni Anteprima, quali farmaci
 * mostra (codice, descrizione, quantità: i preferiti del pannello).
 */
(() => {
  if (window.__psaRicetta || window.top !== window) return;
  window.__psaRicetta = true;
  const ask = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(m, (r) => { void chrome.runtime.lastError; res(r || null); }); } catch { res(null); }
  });
  // I tempi. La scheda del SISS di solito è dietro, e da tanto: Chrome ne
  // rallenta i timer (anche a uno al minuto, se sono in fila). Qui si aspetta
  // sui cambiamenti della pagina (MutationObserver), col timer solo di riserva,
  // e le pause brevi passano dai messaggi (MessageChannel), che non rallentano.
  const tick = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  async function dorme(ms) { for (const fine = Date.now() + ms; Date.now() < fine;) await tick(); }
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
  // quelli dell'intestazione del SISS), mai un testo libero (il quesito, il
  // codice fiscale scritto: solo la lunghezza). Sì: i selettori, quanti
  // elementi, le voci della tendina (codice e descrizione dei farmaci), quale
  // si è scelta e perché, i valori riletti di quantità e posologia, le attese
  // scadute. Poi, finito il giro, quello che fa il medico su questa scheda
  // (`osserva`). Mai un errore da qui: la ricetta va avanti comunque.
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
  const codiceRiga = (tr) => (testo($("td.mat-column-code", tr)).match(/\b\d{6,10}\b/) || [""])[0];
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
  function scrivi(el, v, { tasti = false } = {}) {
    el.focus();
    if (tasti) {
      for (let i = 1; i <= v.length; i++) {
        setter.call(el, v.slice(0, i));
        el.dispatchEvent(new KeyboardEvent("keydown", { key: v[i - 1], bubbles: true }));
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new KeyboardEvent("keyup", { key: v[i - 1], bubbles: true }));
      }
    } else {
      setter.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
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

  // ------------------------------------------------------------ la ricetta
  let lavoro = null, fermata = false, cercate = 0, compilando = false;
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
    T("cerco", "la casella della ricerca: app-prescription-regional-specialties-search input, o input[placeholder=\"Ricerca specialistica/farmaco\"]", { trovata: !!ricercaBox() });
    if (!ricercaBox()) throw new Fermo("Fermato sulla ricerca: non trovo «Ricerca specialistica/farmaco»");
  }

  // le voci della tendina della ricerca: «039785098 - AUGMENTIN*OS …»
  const opzioni = () => $$(".cdk-overlay-container mat-option").map((o) => {
    const m = /^(\S+)\s+-\s+(.+)$/.exec(testo($(".mat-option-text", o) || o));
    return m ? { el: o, codice: m[1], descr: m[2] } : null;
  }).filter(Boolean);
  const chiudiTendina = (box) => { box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true })); };
  async function digita(q) {
    const box = ricercaBox();
    if (!box) throw new Fermo("Fermato sulla ricerca: il campo non c'è più");
    scrivi(box, "");
    scrivi(box, q, { tasti: true });
    // la tendina, ferma per un attimo (le voci arrivano dal SISS)
    let prima = -1, da = Date.now();
    const t0 = Date.now();
    await finche(() => {
      const n = opzioni().length;
      if (n !== prima) { prima = n; da = Date.now(); }
      return n > 0 && Date.now() - da >= 600;
    }, 12000, `le voci della tendina per «${q}» (ferme da 600 ms)`);
    const l = opzioni(), grezze = $$(".cdk-overlay-container mat-option").length;
    T("tendina", `scritto «${q}» nella ricerca (a tasti): la tendina offre ${l.length} voci`, { ms: Date.now() - t0, matOption: grezze, nonLette: grezze - l.length,
      riletto: box.value === q ? "uguale" : `diverso «${box.value.slice(0, 40)}»`, voci: l.map((o) => `${o.codice} - ${o.descr}`) });
    return box;
  }
  async function svuota(box) { chiudiTendina(box); scrivi(box, ""); lascia(box); await dorme(200); }

  async function cerca(c) {
    cercate = c.n;
    const box = await digita(c.q);
    const tutte = opzioni();
    // (farmaci e visite/esami: il service worker li distingue dal codice)
    const voci = tutte.map((o) => ({ codice: o.codice, descr: o.descr }));
    await svuota(box);
    await ask({ t: "ricettaRisultati", id: lavoro.id, q: c.q, n: c.n, voci, altri: 0, why: tutte.length ? "" : "il SISS non ha trovato niente" });
  }

  // Una visita o un esame: la stessa ricerca, la voce col codice esatto. La
  // tabella delle prestazioni non è nelle registrazioni: si controlla che la
  // tendina si sia chiusa e che il codice ora compaia nella ricetta (fuori
  // dalla tendina), dove prima non c'era. Priorità, durata, quantità: no —
  // li mette il medico.
  const nelModulo = (codice) => {
    const f = $("app-prescription-create");
    return !!f && testo(f).split(/[\s,;:()\[\]|]+/).some((t) => t.replace(/[-.]+$/, "") === codice);
  };
  async function aggiungiVisita(v) {
    if (nelModulo(v.codice)) throw new Fermo(`Fermato su ${v.descr || v.codice}: è già nella ricetta del SISS`);
    await passo(`Cerco ${v.descr || v.codice} nel SISS…`);
    const prove = [...new Set([v.cerca, v.codice].map((x) => String(x || "").trim()).filter(Boolean))];
    let scelta = null, box = null;
    for (const q of prove) {
      box = await digita(q);
      scelta = opzioni().find((o) => o.codice === v.codice);
      if (scelta) break;
      await svuota(box);
    }
    T("scelta", scelta ? `la visita ${v.codice}: trovata (uguaglianza esatta del codice)` : `nessuna voce col codice ${v.codice}`, { prove: prove.length });
    if (!scelta) throw new Fermo(`Fermato su ${v.descr || v.codice}: la ricerca del SISS non la trova col codice ${v.codice} — aggiungila tu`);
    clicca(scelta.el);
    const ok = await finche(() => (dialogo() ? "dialogo" : !opzioni().length && nelModulo(v.codice) ? "si" : null), 15000, `la visita ${v.codice} nel modulo (app-prescription-create)`);
    if (ok === "dialogo") throw new Fermo(`Fermato su ${v.descr || v.codice}: il SISS mostra un messaggio — leggilo tu`);
    if (!ok) throw new Fermo(`Fermato su ${v.descr || v.codice}: scelta nella ricerca, ma non compare nella ricetta del SISS`);
    if (box && box.value) await svuota(box);
  }

  async function aggiungi(v) {
    if (v.tipo === "visita") return aggiungiVisita(v);
    const gia = righeFarmaci().filter((tr) => codiceRiga(tr) === v.codice).length;
    T("farmaco", `${v.codice} ${v.descr || ""}: lo cerco`, { qta: v.qta, ns: v.ns, campi: Object.keys(v.campi || {}), righePrima: righeFarmaci().length, giaNellaRicetta: gia });
    if (gia) throw new Fermo(`Fermato su ${v.descr || v.codice}: è già nella ricetta del SISS`);
    await passo(`Cerco ${v.descr || v.codice} nel SISS…`);
    const prove = [...new Set([v.cerca, v.codice].map((x) => String(x || "").trim()).filter(Boolean))];
    let scelta = null, box = null;
    for (const q of prove) {
      box = await digita(q);
      const l = opzioni();
      scelta = l.find((o) => o.codice === v.codice);
      T("scelta", scelta ? `la voce col codice ${v.codice}: trovata (uguaglianza esatta del codice)` : `nessuna voce col codice ${v.codice} per «${q}»`,
        { stessoCodice: l.filter((o) => o.codice === v.codice).length, stessaDescrizione: l.filter((o) => norm(o.descr) === norm(v.descr)).length, voci: l.length, posizione: scelta ? l.indexOf(scelta) + 1 : 0 });
      if (scelta) break;
      await svuota(box);
    }
    if (!scelta) throw new Fermo(`Fermato su ${v.descr || v.codice}: la ricerca del SISS non lo trova col codice ${v.codice} — aggiungilo tu`);
    clicca(scelta.el);
    const riga = await finche(() => righeFarmaci().find((tr) => codiceRiga(tr) === v.codice) || (dialogo() ? "dialogo" : null), 15000, `la riga di ${v.codice} nella tabella (app-prescription-drugs tbody tr con td.mat-column-code)`);
    T("riga", riga && riga !== "dialogo" ? `la riga di ${v.codice} c'è` : `la riga di ${v.codice} non c'è`,
      { righe: righeFarmaci().length, codici: righeFarmaci().map(codiceRiga), dialogo: riga === "dialogo" ? senzaNumeri(testo(dialogo())).slice(0, 200) : "—", tendinaAperta: opzioni().length });
    if (riga === "dialogo") throw new Fermo(`Fermato su ${v.descr || v.codice}: il SISS mostra un messaggio — leggilo tu`);
    if (!riga) throw new Fermo(`Fermato su ${v.descr || v.codice}: scelto nella ricerca, ma non compare nella ricetta del SISS`);
    if (box && box.value) await svuota(box);
    // Quantità
    if (v.qta !== 1 || $("input[formcontrolname=quantity]", riga)?.value !== "1") {
      const qb = $("input[formcontrolname=quantity]", riga);
      if (!qb) throw new Fermo(`Fermato su «Quantità» di ${v.descr}: il campo non c'è`);
      setter.call(qb, String(v.qta));
      qb.dispatchEvent(new Event("input", { bubbles: true }));
      qb.dispatchEvent(new Event("change", { bubbles: true }));
      await dorme(150);
      T("scrivo", `Quantità di ${v.codice}: input[formcontrolname=quantity]`, { voluto: v.qta, riletto: qb.value });
      if (qb.value !== String(v.qta)) throw new Fermo(`Fermato su «Quantità» di ${v.descr}: il SISS non ha preso ${v.qta}`);
    }
    // Sostituibile / Non sostituibile
    if (v.ns) {
      const cella = $("td.mat-column-substitutability", riga);
      const rb = cella && $$("mat-radio-button", cella).find((r) => /^non sostituibile$/i.test(testo(r)));
      const inp = rb && $("input[type=radio]", rb);
      if (!inp) throw new Fermo(`Fermato su «Non sostituibile» di ${v.descr}: la scelta non c'è`);
      const campi = $$("input:not([type=radio]), mat-select, textarea", cella).length;
      clicca(inp);
      const preso = await finche(() => inp.checked && rb.classList.contains("mat-radio-checked"), 5000, `«Non sostituibile» di ${v.codice} spuntato`);
      T("scrivo", `«Non sostituibile» di ${v.codice}: td.mat-column-substitutability mat-radio-button`, { preso: !!preso, campiPrima: campi, campiDopo: $$("input:not([type=radio]), mat-select, textarea", cella).length });
      if (!preso) throw new Fermo(`Fermato su «Non sostituibile» di ${v.descr}: il SISS non l'ha presa`);
      await dorme(300);
      if ($$("input:not([type=radio]), mat-select, textarea", cella).length > campi) {
        throw new Fermo(`Fermato su «Non sostituibile» di ${v.descr}: il SISS chiede la motivazione — sceglila tu, poi Anteprima`);
      }
    }
    // i campi imparati (posologia, note…): ognuno nel suo campo della riga, o stop
    for (const [k, val] of Object.entries(v.campi || {})) {
      const el = $$("input, textarea", riga).find((x) => x.getAttribute("formcontrolname") === k && x.type !== "radio" && x.type !== "checkbox");
      const chiaro = /posolog|dos|freq|durat|quant/i.test(k);
      T("cerco", `il campo «${k}» nella riga di ${v.codice} (input/textarea[formcontrolname=${k}])`, { trovato: !!el, campiDellaRiga: $$("input, textarea", riga).map((x) => x.getAttribute("formcontrolname") || x.type).filter(Boolean) });
      if (!el) throw new Fermo(`Fermato su «${k}» di ${v.descr}: il campo non c'è nel SISS — scrivi tu «${val}»`);
      const set = el.tagName === "TEXTAREA" ? Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set : setter;
      el.focus();
      set.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      lascia(el);
      await dorme(150);
      T("scrivo", `«${k}» di ${v.codice}`, { voluto: TR ? TR.valore(val, chiaro) : "", riletto: TR ? TR.valore(el.value, chiaro) : "", uguale: el.value === val });
      if (el.value !== val) throw new Fermo(`Fermato su «${k}» di ${v.descr}: il SISS non ha preso «${val}»`);
    }
  }

  async function compila(voci, quesito) {
    compilando = true;
    const visite = voci.some((v) => v.tipo === "visita");
    // Tipo prescrizione: deve poter avere quello che si mette (di norma «Specialistica/Farmaceutica»)
    const tipo = testo($("mat-select[formcontrolname=prescriptionType] .mat-select-value"));
    const serve = visite ? /specialistica/i : /farmaceutica/i;
    T("compilo", `«Tipo prescrizione» (mat-select[formcontrolname=prescriptionType]): «${tipo.slice(0, 40) || "vuoto"}»`, { serve: visite ? "specialistica" : "farmaceutica", va: serve.test(tipo), voci: voci.length });
    if (!serve.test(tipo)) throw new Fermo(`Fermato su «Tipo prescrizione»: è «${tipo || "vuoto"}», non ${visite ? "specialistica" : "farmaceutica"} — sceglila tu`);
    for (const v of voci) await aggiungi(v);
    if (quesito) {
      const q = quesitoBox();
      if (!q) throw new Fermo("Fermato sul quesito: il campo «Quesito diagnostico testuale» non c'è");
      scrivi(q, quesito.slice(0, 256));
      lascia(q);
      await dorme(150);
      T("scrivo", "il quesito in input[formcontrolname=diagnosticQuestionText] (il testo non si registra)", { voluto: TR ? TR.lunghezza(quesito.slice(0, 256)) : "", riletto: TR ? TR.lunghezza(q.value) : "", uguale: q.value === quesito.slice(0, 256) });
      if (q.value !== quesito.slice(0, 256)) throw new Fermo("Fermato sul quesito: il SISS non l'ha preso");
    }
    // con una visita l'Anteprima NON si preme: quesito e durata li mette il medico
    if (visite) {
      if (!voci.every((v) => v.tipo !== "visita" || nelModulo(v.codice))) throw new Fermo("Fermato: nella ricetta del SISS non vedo tutte le visite scelte — controlla tu");
      return "inserite";
    }
    // la ricetta è quella e basta: i farmaci scelti, nessuno in più
    const codici = righeFarmaci().map(codiceRiga).sort().join(",");
    T("controllo", "i farmaci nella ricetta del SISS contro quelli scelti", { nelSiss: codici || "—", scelti: voci.map((v) => v.codice).sort().join(","), uguali: codici === voci.map((v) => v.codice).sort().join(",") });
    if (codici !== voci.map((v) => v.codice).sort().join(",")) throw new Fermo("Fermato prima dell'Anteprima: nella ricetta del SISS ci sono farmaci diversi da quelli scelti");
    const ant = await finche(() => $$("app-sticky-bottom-toolbar button").find((b) => testo(b) === "Anteprima" && !b.disabled), 8000, "il bottone «Anteprima» acceso (app-sticky-bottom-toolbar button)");
    T("cerco", "app-sticky-bottom-toolbar button «Anteprima»", { bottoni: $$("app-sticky-bottom-toolbar button").map((b) => `${testo(b).slice(0, 20)}${b.disabled ? " (spento)" : ""}`) });
    if (!ant) throw new Fermo("Fermato su «Anteprima»: il SISS non la lascia premere (manca qualcosa?)");
    // Il SISS vero, all'Anteprima, chiama da sé partition, prepare-register-request
    // e register-prescriptions-by-client-response (con la carta), e mostra la
    // ricetta in BOZZA: lo si dice al service worker PRIMA del clic, così la
    // seconda guardia non le scambia per un Registra. Che non abbia registrato
    // davvero lo dice la pagina dopo: «STATO: BOZZA», mai «REGISTRATA» né un NRE.
    const detto = await passo("Anteprima…", { anteprima: true });
    if (!detto || !detto.ok) throw new Fermo("Fermato prima dell'Anteprima: l'estensione non risponde — premi tu Anteprima");
    clicca(ant);
    const statoAnt = () => { const pv = $("app-prescription-previews"); return pv ? testo(pv) : ""; };
    const registrata = (t) => /STATO:\s*REGISTRAT|\bNRE:\s*\S/i.test(t);
    const fatto = await finche(() => {
      if (dialogo()) return "dialogo";
      if (vista() !== "anteprima") return null;
      const t = statoAnt();
      return registrata(t) ? "registrata" : /STATO:\s*BOZZA/.test(t) ? "si" : null;
    }, 30000, "l'Anteprima con «STATO: BOZZA» (app-prescription-previews)");
    T("anteprima", "dopo il clic su Anteprima", { esito: fatto || "niente", vista: vista(), stato: (/STATO:\s*([A-Z]+)/.exec(statoAnt()) || [, "—"])[1], dialogo: dialogo() ? senzaNumeri(testo(dialogo())).slice(0, 200) : "—" });
    if (fatto === "registrata") {
      const e = new Fermo("Attenzione: all'Anteprima il SISS ha registrato la ricetta (STATO: REGISTRATA). Controlla subito nel SISS.");
      e.grave = true; e.passo = "anteprima"; throw e;
    }
    if (fatto !== "si") {
      const d = dialogo();
      if (d && /stampa|nre|registrat/i.test(testo(d))) {
        const e = new Fermo("Attenzione: il SISS dice di aver registrato la ricetta. Controlla subito nel SISS.");
        e.grave = true; e.passo = "anteprima"; throw e;
      }
      throw new Fermo(d ? "Fermato sull'Anteprima: il SISS mostra un messaggio — leggilo tu" : "Fermato sull'Anteprima: non si è aperta");
    }
    const visti = righeFarmaci($("app-prescription-previews")).map(codiceRiga);
    T("controllo", "i farmaci che l'Anteprima mostra", { visti, scelti: voci.map((v) => v.codice) });
    if (!voci.every((v) => visti.includes(v.codice))) throw new Fermo("Fermato sull'Anteprima: non mostra tutti i farmaci scelti — controlla tu");
  }

  // Il giro: identificazione, poi i comandi del pannello (una ricerca, i
  // farmaci) finché non c'è l'Anteprima.
  async function gira() {
    try {
      await identifica();
      for (;;) {
        campanello = false;
        const r = await ask({ t: "ricettaPronto", id: lavoro.id });
        if (!r || !r.ok) return;   // fermata, scaduta: il pannello lo dice già
        if (r.voci) {
          const esito = await compila(r.voci, r.quesito);
          await fine(esito === "inserite" ? "inserite" : "anteprima");
          return;
        }
        if (r.cerca && r.cerca.n > cercate) { await cerca(r.cerca); continue; }
        // aspetta un comando (ricettaComando), al più 20 minuti — uno arrivato
        // mentre si chiedeva non si perde
        if (campanello) continue;
        await new Promise((res) => { sveglia = res; setTimeout(res, 20 * 60e3); });
        sveglia = null;
        if (fermata) return;
      }
    } catch (e) {
      T("fermo", e instanceof Fermo ? "il giro si ferma" : "un errore inatteso nel giro", { messaggio: senzaNumeri(String(e && e.message || e)).slice(0, 200), grave: !!(e && e.grave), fermataDaTe: fermata, vista: vista() });
      forma("dove si è fermato");
      if (fermata) return;
      const t = e instanceof Fermo ? e.message : `Fermato: ${String(e && e.message || e).slice(0, 120)} — completa tu nel SISS`;
      await fine(e && e.grave ? "errore" : "fermo", t, { grave: !!(e && e.grave), passo: (e && e.passo) || (compilando ? "compilazione" : "identificazione"), dati: (e && e.dati) || null });
    } finally {
      lavoro = null;
      // da qui il «dopo»: quello che fa il medico su questa scheda, finché il service worker tiene aperta la traccia
      if (osserva && !osserva.fino) osserva.fino = Date.now() + 6 * 60e3;
      ask({ t: "tracciaQui", tipo: "ricetta" }).then((r) => { if (r && r.ok && osserva && r.id === osserva.id && r.fino) osserva.fino = r.fino; }).catch(() => {});
    }
  }
  let sveglia = null, campanello = false;

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (!m || typeof m !== "object") return;
    if (m.t === "ricettaStato") { reply({ vista: vista(), dentro: dentro(), occupata: !lavoro && conContenuto(), scrive: scrive() }); return; }
    if (m.t === "ricettaSveglia") {
      reply({ ok: true });
      if (lavoro) return;
      ask({ t: "ricettaChi" }).then((r) => {
        if (!r || !r.lavoro || lavoro) return;
        lavoro = r.lavoro; fermata = false; cercate = 0; compilando = false;
        try { trId = String(lavoro.id || ""); trNomi = TR ? TR.nomiDa(lavoro.nome, lavoro.cf) : []; trForma = false; osserva = { id: trId, fino: 0 }; osservaGesti(); } catch { /* niente */ }
        gira();
      });
      return;
    }
    if (m.t === "ricettaComando") { reply({ ok: true }); if (lavoro && lavoro.id === m.id) { campanello = true; if (sveglia) sveglia(); } return; }
    if (m.t === "ricettaFerma") { reply({ ok: true }); if (lavoro && lavoro.id === m.id) { fermata = true; if (sveglia) sveglia(); } return; }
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

  // ------------------------------------------------------------ fuori dalla ricetta
  // La vista cambia senza ricaricare (pushState): la si guarda ogni tanto.
  // Entrata → lo si dice (una ricetta aspettava il login). Un'Anteprima → i
  // farmaci che mostra diventano i preferiti (niente del paziente).
  let ultima = "", imparato = "", nata = Date.now();
  // Una riga di farmaco come la lascia il medico: quantità, «non sostituibile»,
  // e i campi di testo della riga (posologia, note), per nome del campo. Mai
  // un valore che contenga il nome o il codice fiscale dell'intestazione.
  function rigaImparata(tr) {
    const h = intestazione() || {};
    const suoi = [h.cf, ...norm(`${h.cognome || ""} ${h.nome || ""}`).split(" ")].filter((x) => x && x.length >= 3).map(norm);
    const campi = {}, visti = [];
    for (const el of $$("input, textarea", tr)) {
      const k = el.getAttribute("formcontrolname") || "";
      if (!k || /^(quantity|substitutability)$/.test(k) || el.type === "radio" || el.type === "checkbox" || el.type === "hidden") continue;
      if (!visti.includes(k)) visti.push(k);   // (il campo c'è: vuoto vuol dire tolto)
      const t = String(el.value || "").replace(/\s+/g, " ").trim();
      if (!t || suoi.some((x) => norm(t).split(" ").includes(x))) continue;
      campi[k] = t.slice(0, 120);
    }
    const ns = !!$$("td.mat-column-substitutability mat-radio-button", tr).find((r) => /^non sostituibile$/i.test(testo(r)) && $("input[type=radio]", r)?.checked);
    return { codice: codiceRiga(tr), descr: testo($("td.mat-column-description", tr)), qta: Number($("input[formcontrolname=quantity]", tr)?.value) || 1, ns, campi, visti };
  }
  // il medico preme Anteprima da sé (fuori da una nostra ricetta): la ricetta
  // com'era scritta, per i farmaci frequenti (l'Anteprima può non mostrare i campi)
  let scritta = {};
  document.addEventListener("click", (e) => {
    if (!e.isTrusted || lavoro || vista() !== "editing") return;
    const b = e.target && e.target.closest && e.target.closest("button");
    if (!b || testo(b) !== "Anteprima") return;
    scritta = {};
    for (const tr of righeFarmaci()) { const x = rigaImparata(tr); if (x.codice) scritta[x.codice] = x; }
  }, true);   // (quando è nata questa pagina: la prima volta lo si dice)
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
    // una ricetta che aspettava le scelte del pannello, e il medico è andato
    // avanti da sé fino all'Anteprima: la ricetta è sua, questa finisce qui
    if (lavoro && sveglia && !fermata && vista() === "anteprima") {
      fermata = true;
      ask({ t: "ricettaFine", id: lavoro.id, esito: "anteprima" });
      sveglia();
    }
    if (vista() === "anteprima" && libero()) {
      const pv = $("app-prescription-previews");
      const voci = pv ? righeFarmaci(pv).map((tr) => {
        const x = rigaImparata(tr), w = scritta[x.codice];
        return w ? { ...x, ns: x.ns || w.ns, campi: { ...w.campi, ...x.campi }, visti: [...new Set([...(w.visti || []), ...(x.visti || [])])] } : x;
      }).filter((x) => /^\d{9}$/.test(x.codice) && x.descr) : [];
      const firma = location.href + "|" + voci.map((x) => `${x.codice}:${x.qta}`).join(",");
      if (voci.length && firma !== imparato) { imparato = firma; ask({ t: "ricettaImpara", voci }); }
    } else { imparato = ""; if (vista() !== "editing") scritta = {}; }
  }, 500);
})();
