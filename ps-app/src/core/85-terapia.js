//@frammento 85-terapia.js — La terapia: lettura e compilazione della pagina delle terapie del gestionale.
  // ---------------------------------------------------------- la terapia
  // La pagina delle terapie del gestionale: PsoEpisodioTerapieImposta con
  // MODALITA=PRESCRIZIONE, dal pulsante «Terapia» (a[title="Apri Terapia"])
  // della pagina del paziente. Il modulo EpisodioTerapia è una tabella
  // (TerapiaTable<episodio>): le terapie già confermate, ognuna coi suoi
  // TERAPIA_PROG_n ed EPISODIO_ID_n, e in fondo UNA riga nuova, vuota — la sola
  // con la tendina dei farmaci (#DESCRIZIONE, jQuery UI: da 3 lettere, dopo
  // mezzo secondo, chiede a Sa4JsonService.do; scegliere una voce scrive
  // DESCRIZIONE, e CODICE e PRINCIPIO_ATTIVO dall'«id» della voce). Poi
  // QUANTITA (testo, 10), UM e SOMMINISTRAZIONE_VIA (tendine), PRESC_DATA,
  // TERAPIA_DILUIZIONE_ID (tendina), CONTINUA e AL_BISOGNO (spunte), FREQUENZA
  // (4), DURATA (1, «1»), NOTE. «Conferma» (Update) manda il modulo — il
  // TERAPIA_SERIALIZED lo compone la pagina al clic — e il server torna sulla
  // stessa pagina con la riga confermata e una riga nuova (n+1): una terapia
  // per Conferma. Una riga «aggiungi» la pagina non la mostra.
  // Qui: (1) quello che il medico conferma diventa un preferito — farmaco e
  // dose, mai niente del paziente (né note né ora); (2) un giro preparato dal
  // pannello riempie la riga nuova attraverso la pagina — la sua tendina, i
  // suoi campi —, un farmaco per Conferma, e si ferma lì: «Controlla e premi
  // Conferma». Conferma, Chiudi, TERAPIA_SERIALIZED e i campi nascosti non li
  // tocchiamo mai.
  const TERAPIA = "terapia.v1";                  // tabStore: il giro di questa scheda (col nome: muore finito)
  const TERAPIA_PREF = "terapia.preferiti.v1";   // store: farmaco e dose, niente del paziente
  const TERAPIA_TTL = 10 * 60e3, TERAPIA_APRO_MS = 60e3, TERAPIA_PREF_MAX = 60;
  const normTer = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
  const ugualeTer = (a, b) => normTer(a).toUpperCase() === normTer(b).toUpperCase();
  // Dopo «Conferma»: la riga confermata è quella mandata? La pagina che torna può scrivere «0,5» come «0.5», cambiare le
  // maiuscole, gli spazi, «µg» in «mcg»: si confronta così, mai più largo — lo stesso numero, la stessa unità, la
  // stessa via, la stessa descrizione (con le stesse regole).
  const confTer = (s) => normTer(s).toUpperCase().replace(/(\d),(?=\d)/g, "$1.").replace(/[µΜ]G\b/g, "MCG").replace(/\bUG\b/g, "MCG").replace(/\s*\/\s*/g, "/");
  function stessoNumeroTer(a, b) {
    const x = confTer(a).replace(/\s+/g, ""), y = confTer(b).replace(/\s+/g, "");
    if (x === y) return true;
    const num = /^\d+(?:\.\d+)?$/;
    return num.test(x) && num.test(y) && Number(x) === Number(y);
  }
  const stessaTerapiaConf = (r, v) => confTer(r.descr) === confTer(v.descr) && stessoNumeroTer(r.qta, v.qta)
    && confTer(r.um) === confTer(v.um ? v.um.t : "") && confTer(r.via) === confTer(v.via ? v.via.t : "");
  // (3.99.4) la descrizione come va nella riga, per ⋯ → Terapia del pannello (51-panel-schede.js, «＋ inserito così»): quella
  // di un farmaco scritto a mano in maiuscolo come le scritte del gestionale (libAlto, 54), gli spazi in fila. Stava nel pezzo
  // «farmaco scritto a mano» condiviso col telefono, che la 3.99.4 ha tolto: il pannello la usa ancora, ed è qui.
  const farmacoTesto = (v) => (v && v.nuovo ? libAlto(String(v.descr == null ? "" : v.descr).replace(/\s+/g, " ").trim()) : (v && v.descr) || "");
  const eTerapie = (url = location.href) => param(url, "MVPG") === "PsoEpisodioTerapieImposta";
  // il pulsante «Terapia» (la prescrizione) di QUESTO episodio, uno solo — o i suoi uguali
  // (un pulsante spento — il paziente in sola lettura: class="myButtonDisable", disabled, href="#" — non si preme mai;
  // acceso o spento lo dice pulsanteAcceso, 10-pagine.js: lo stesso giudizio degli ordini e della Tabella)
  function linkTerapia(ep) {
    const l = ep ? [...document.querySelectorAll('a[href*="PsoEpisodioTerapieImposta"]')].filter((a) =>
      param(a.href, "MVPG") === "PsoEpisodioTerapieImposta" && param(a.href, "MODALITA") === "PRESCRIZIONE" && param(a.href, "EPISODIO_ID") === ep) : [];
    return l.length && l.every((a) => a.href === l[0].href && pulsanteAcceso(a)) ? l[0] : null;
  }
  // Senza un pulsante «Terapia» da premere: c'è, ma spento? Quando il gestionale mostra il paziente in sola lettura
  // la barra ha ancora i suoi pulsanti, grigi: <a title="Apri Terapia" class="myButtonDisable" disabled href="#">.
  // Solo «Apri Terapia» (o un link di prescrizione di questo episodio) spento: un altro pulsante grigio non dice niente.
  function terapiaSpenta(ep) {
    return [...document.querySelectorAll("a")].some((a) => !pulsanteAcceso(a) && (normTer(a.getAttribute("title")) === "Apri Terapia"
      || (param(a.href || "", "MVPG") === "PsoEpisodioTerapieImposta" && param(a.href || "", "EPISODIO_ID") === ep)));
  }
  // la frase al medico (la scheda dietro, il telefono, «Farmaci»): il vero, in breve
  const TERAPIA_SPENTA = "il gestionale mostra questo paziente in sola lettura: il pulsante «Terapia» è spento. Aprilo sul PC: se è grigio anche lì, non dipende da PS Assist.";
  function formTerapia(doc = document) {
    const f = doc.querySelector('form[name="EpisodioTerapia"]');
    return f && param(new URL(f.getAttribute("action") || "", location.href).href, "MODALITA") === "PRESCRIZIONE" ? f : null;
  }
  const campoTer = (form, k, n) => [...form.elements].find((el) => el.name === `${k}_${n}`) || null;
  function righeTerapia(form) {
    const out = [];
    for (const el of form.elements) {
      const m = /^DESCRIZIONE_(\d+)$/.exec(el.name || "");
      if (m) out.push({ n: m[1], descr: el, salvata: !!normTer(campoTer(form, "TERAPIA_PROG", m[1])?.value) });
    }
    return out;
  }
  // una riga com'è scritta: farmaco e dose (le tendine col valore E la scritta)
  function rigaTerapia(form, n) {
    const v = (k, max) => normTer(campoTer(form, k, n)?.value).slice(0, max);
    const sel = (k) => { const o = campoTer(form, k, n)?.selectedOptions?.[0]; return o && o.value ? { v: o.value, t: normTer(o.text) } : null; };
    return { descr: v("DESCRIZIONE", 200), codice: v("CODICE", 40), qta: v("QUANTITA", 10), um: sel("UM"), via: sel("SOMMINISTRAZIONE_VIA"),
      dil: sel("TERAPIA_DILUIZIONE_ID"), continua: !!campoTer(form, "CONTINUA", n)?.checked, bisogno: !!campoTer(form, "AL_BISOGNO", n)?.checked,
      freq: v("FREQUENZA", 4), durata: v("DURATA", 2) };
  }
  // Di chi è la pagina delle terapie: l'episodio dell'indirizzo e del modulo, il
  // nome in testa. "" se è di `ep` e `nome`, se no il perché (Errore grave).
  function terapiaDiChi(form, ep, nome) {
    const epForm = param(new URL(form.getAttribute("action") || "", location.href).href, "EPISODIO_ID") || "";
    if ((param(location.href, "EPISODIO_ID") || "") !== ep || epForm !== ep) return "episodio diverso";
    const n = nomeInPagina();
    return n && ugualeTer(n, nome) ? "" : "nome diverso";
  }
  // Le terapie confermate e le voci delle tendine, per il telefono: solo
  // quello che la pagina mostra di ogni riga (mai le note, mai i nascosti), e
  // il TERAPIA_PROG che la distingue.
  // Le voci di una tendina, per il telefono: tutte, fino a OPZ_TER_MAX (una lista vera è di qualche decina); una voce
  // dal valore o dalla scritta troppo lunghi non si manda (tagliata, il gestionale non la riconoscerebbe più): in
  // `taglio` si dice che la lista non è intera, e il telefono lo dice al medico invece di tacere un'unità che manca.
  const OPZ_TER_MAX = 400, OPZ_TER_V = 80, OPZ_TER_T = 160;
  function vociTer(el) {
    const tutte = [...((el && el.options) || [])].filter((o) => o.value);
    const buone = tutte.filter((o) => o.value.length <= OPZ_TER_V && normTer(o.text).length <= OPZ_TER_T).slice(0, OPZ_TER_MAX);
    return { opz: buone.map((o) => ({ v: o.value, t: normTer(o.text) })), taglio: buone.length < tutte.length };
  }
  // I campi della riga nuova, come la pagina li mostra (3.99.4, deciso dal medico: «dammi tutte le scatole»): ogni
  // `<NOME>_<n>` del modulo, nell'ordine della pagina, col suo nome, la scritta (la <label>, l'intestazione della sua
  // colonna, o il title della cella quando l'intestazione è una sigla: «C» → «Continua»), il tipo, le voci di una
  // tendina, il valore che la pagina mette da sé, se è obbligatorio. Non si mandano — la pagina li tiene com'è — i
  // nascosti, quelli in sola lettura o spenti, i bottoni e i tecnici (TECNICI_TER: chi è la riga, il codice del farmaco
  // della tendina). Un tipo che non si sa scrivere (né testo, né tendina, né spunta, né scelta) si mostra lo stesso, `sola`.
  const TECNICI_TER = new Set(["TERAPIA_PROG", "EPISODIO_ID", "ORIGINE", "CODICE", "PRINCIPIO_ATTIVO", "TERAPIA_SERIALIZED"]);
  const TESTO_TER = /^(text|search|number|tel|textarea|date|time|datetime-local)$/;
  function titoloColonnaTer(el) {
    try {
      const td = el.closest("td"), tr = td && td.parentElement, tab = td && td.closest('table[id^="TerapiaTable"]');
      if (!tr || !tab) return "";
      // (solo le celle: la pagina vera ha un <input type="hidden"> fra due <td> della riga — PRINCIPIO_ATTIVO_n —, e il
      // browser lo lascia figlio della riga; contato come una colonna, ogni scritta dopo la Descrizione slittava di una)
      const celle = (riga) => [...riga.children].filter((c) => c.tagName === "TD" || c.tagName === "TH");
      const col = (cella) => celle(cella.parentElement).slice(0, celle(cella.parentElement).indexOf(cella)).reduce((s, c) => s + (Number(c.getAttribute("colspan")) || 1), 0);
      const i = col(td), testa = tab.rows && tab.rows[0];
      if (!testa || testa === tr) return "";
      let k = 0;
      for (const c of celle(testa)) { if (k === i) return normTer(c.textContent).slice(0, 40); k += Number(c.getAttribute("colspan")) || 1; if (k > i) return ""; }
      return "";
    } catch { return ""; }
  }
  function scrittaCampoTer(el, k) {
    const lab = el.labels && el.labels[0] ? normTer(el.labels[0].textContent).slice(0, 40) : "";
    if (lab) return lab;
    const testa = titoloColonnaTer(el), td = el.closest && el.closest("td"), tt = normTer(el.title || (td && td.getAttribute("title")) || "");
    const titolo = tt && !/[()]/.test(tt) ? tt.slice(0, 40) : "";
    return (testa && (testa.length > 3 || !titolo) ? testa : titolo || testa) || k;
  }
  function campiRigaTer(form, n) {
    const out = [], visti = new Set();
    for (const el of form.elements) {
      const m = new RegExp(`^([A-Z][A-Z0-9_]*)_${n}$`).exec(el.name || "");
      if (!m || visti.has(m[1])) continue;
      const k = m[1], tipo = el.tagName === "SELECT" ? "tendina" : el.type === "checkbox" ? "spunta" : el.type === "radio" ? "scelta" : TESTO_TER.test(el.type || el.tagName.toLowerCase()) ? "testo" : el.type || "";
      if (TECNICI_TER.has(k) || el.type === "hidden" || /^(submit|button|reset|image)$/.test(el.type) || el.tagName === "BUTTON" || el.readOnly || el.disabled) continue;
      visti.add(k);
      const c = { k, l: scrittaCampoTer(el, k), tipo, obbl: !!el.required || el.getAttribute("aria-required") === "true" };
      if (tipo === "testo") { c.max = el.maxLength > 0 ? el.maxLength : 0; c.val = normTer(el.value).slice(0, 200); }
      else if (tipo === "spunta") c.val = !!el.checked;
      else if (tipo === "tendina") {
        const v = vociTer(el), o = el.selectedOptions && el.selectedOptions[0];
        Object.assign(c, v, { vuota: [...el.options].some((x) => x.value === ""), val: o && o.value ? { v: o.value, t: normTer(o.text) } : null });
        if (c.val && !c.opz.some((y) => y.v === c.val.v)) c.taglio = true;
      } else if (tipo === "scelta") {
        // (una scelta fra pulsanti tondi: come una tendina, una voce per pulsante)
        const tondi = [...form.elements].filter((x) => x.name === el.name && x.type === "radio" && !x.disabled);
        const voce = (x) => ({ v: String(x.value).slice(0, OPZ_TER_V), t: normTer((x.labels && x.labels[0] && x.labels[0].textContent) || x.title || x.value).slice(0, OPZ_TER_T) });
        const s = tondi.find((x) => x.checked);
        Object.assign(c, { tipo: "tendina", scelta: true, opz: tondi.map(voce), vuota: false, val: s ? voce(s) : null });
      } else { c.sola = true; c.val = normTer(el.value).slice(0, 200); }
      out.push(c);
    }
    return out.slice(0, 40);
  }
  function terapieLette(form, ep) {
    const righe = righeTerapia(form), nuova = righe.find((r) => !r.salvata);
    const opz = (k) => vociTer(nuova ? campoTer(form, k, nuova.n) : null).opz;
    return {
      ep, letto: Date.now(),
      righe: righe.filter((r) => r.salvata).slice(-200).map((r) => {
        const x = rigaTerapia(form, r.n);
        return { prog: normTer(campoTer(form, "TERAPIA_PROG", r.n)?.value).slice(0, 20), descr: x.descr, qta: x.qta, um: x.um?.t || "", via: x.via?.t || "", dil: x.dil?.t || "",
          continua: x.continua, bisogno: x.bisogno, freq: x.freq, ora: normTer(campoTer(form, "PRESC_DATA", r.n)?.value).slice(0, 11) };
      }),
      // (\`bisogno\`: come la pagina chiama la spunta AL_BISOGNO della riga nuova — la sua <label>, il title, o quello
      // della sua cella: «Al bisogno»; il farmaco scritto a mano la spunta solo se si chiama proprio così)
      opz: { um: opz("UM"), via: opz("SOMMINISTRAZIONE_VIA"), dil: opz("TERAPIA_DILUIZIONE_ID"), bisogno: etichettaSpuntaTer(form, nuova) },
      // (3.99.4) le scatole della riga nuova: il telefono e «Farmaci» le disegnano da qui (campiRigaTer)
      campi: nuova ? campiRigaTer(form, nuova.n) : [],
    };
  }
  function etichettaSpuntaTer(form, nuova) {
    const el = nuova ? campoTer(form, "AL_BISOGNO", nuova.n) : null;
    return el ? normTer((el.labels && el.labels[0] && el.labels[0].textContent) || el.title || (el.closest("td") && el.closest("td").getAttribute("title")) || "").slice(0, 40) : "";
  }
  const chiaveTer = (p) => JSON.stringify([normTer(p.descr).toUpperCase(), p.codice || "", p.qta || "", p.um?.v || "", p.via?.v || "", p.dil?.v || "",
    !!p.continua, !!p.bisogno, p.freq || "", p.durata || ""]);
  const terapiaPreferiti = () => { const l = store.get(TERAPIA_PREF, []); return Array.isArray(l) ? l.filter((p) => p && p.descr) : []; };
  // i preferiti: lo stesso farmaco con la stessa dose è uno solo, i più usati in cima
  function imparaTerapia(righe) {
    if (!righe.length) return;
    const l = terapiaPreferiti();
    for (const r of righe) {
      const x = l.find((p) => chiaveTer(p) === chiaveTer(r));
      // (`nuovo`: scritto a mano, senza la tendina — il preferito si riscrive così, mai cercato nella tendina)
      if (x) { x.n = (x.n || 0) + 1; x.ts = Date.now(); if (r.nuovo) x.nuovo = true; } else l.push({ ...r, ...(r.nuovo ? { nuovo: true } : {}), n: 1, ts: Date.now() });
      // come il gestionale scrive QUESTO farmaco (la scelta del medico): vale per ogni sua dose
      if (r.label) for (const p of l) {
        if (!ugualeTer(p.descr, r.descr) || (p.codice || "") !== (r.codice || "")) continue;
        p.label = r.label;
        if (r.termine) p.termine = r.termine; else delete p.termine;
      }
    }
    l.sort((a, b) => (b.n || 0) - (a.n || 0) || (b.ts || 0) - (a.ts || 0));
    store.set(TERAPIA_PREF, l.slice(0, TERAPIA_PREF_MAX));
  }
  // Come il gestionale scrive un farmaco, imparato dal medico. Nella tendina la
  // voce mostra la sua scritta (item.label di jQuery UI), e scelta mette nel
  // campo un'altra cosa (item.value) — quella che la riga salvata tiene e che
  // il preferito impara: le due possono non essere uguali. Così, quando il
  // medico sceglie LUI una voce nella riga nuova (il suo clic, il suo Invio o
  // Tab), si tiene: la scritta della voce, quello che aveva scritto per
  // trovarla, e dopo la scelta il campo e il CODICE. Alla sua Conferma il
  // preferito li prende, se la riga è ancora quella scelta. Solo il farmaco e
  // come si scrive: niente del paziente.
  let TERMINE_TER = "", SCELTA_TER = null;
  const ATTIVA_TER = ".ui-state-active, .ui-state-focus, .ui-state-hover, #ui-active-menuitem";
  function osservaTendinaTer(form) {
    if (osservaTendinaTer.su) return;
    osservaTendinaTer.su = true;
    const riga = () => {
      const l = righeTerapia(form).filter((r) => !r.salvata), d = document.getElementById("DESCRIZIONE");
      return l.length === 1 && l[0].descr === d ? l[0] : null;
    };
    const prendi = (li) => {
      const r = riga(), label = normTer(li && li.textContent).slice(0, 200);
      if (!r || !label) return;
      const s = { n: r.n, label, termine: TERMINE_TER.length >= 3 ? TERMINE_TER : "" };
      SCELTA_TER = null;
      // (campo e CODICE li scrive il «select» della pagina, dopo questo evento)
      const leggi = () => {
        if (SCELTA_TER && SCELTA_TER !== s) return;
        s.valore = normTer(r.descr.value).slice(0, 200);
        s.codice = normTer(campoTer(form, "CODICE", r.n)?.value).slice(0, 40);
        SCELTA_TER = s.valore ? s : null;
      };
      setTimeout(leggi, 0);
      setTimeout(() => { if (SCELTA_TER === s) leggi(); }, 400);
    };
    // quello che scrive lui nel campo (le frecce della tendina lo cambiano senza «input»: non contano)
    document.addEventListener("input", (e) => {
      if (e.isTrusted && e.target && e.target.id === "DESCRIZIONE") { TERMINE_TER = normTer(e.target.value).slice(0, 60); SCELTA_TER = null; }
    }, { capture: true, passive: true });
    document.addEventListener("click", (e) => {
      const li = e.isTrusted && e.target && e.target.closest ? e.target.closest("ul.ui-autocomplete li.ui-menu-item") : null;
      if (li && visibileTer(li.closest("ul.ui-autocomplete"))) prendi(li);
    }, true);
    document.addEventListener("keydown", (e) => {
      if (!e.isTrusted || (e.key !== "Enter" && e.key !== "Tab") || !e.target || e.target.id !== "DESCRIZIONE") return;
      const menu = [...document.querySelectorAll("ul.ui-autocomplete")].filter(visibileTer);
      const att = menu.length === 1 ? [...menu[0].querySelectorAll("li.ui-menu-item")].filter((li) => li.matches(ATTIVA_TER) || li.querySelector(ATTIVA_TER)) : [];
      if (att.length === 1) prendi(att[0]);
    }, { capture: true, passive: true });   // (3.98.6: passivi; la pagina si guarda solo a Invio o Tab nel campo del farmaco, mai a ogni lettera)
  }
  // la riga confermata, con la scelta del medico se è ancora quella (stesso campo, stesso CODICE)
  function conSceltaTer(x, n) {
    const s = SCELTA_TER;
    if (!s || s.n !== n || !s.valore || !ugualeTer(x.descr, s.valore) || s.codice !== (x.codice || "")) return x;
    return { ...x, label: s.label, ...(s.termine ? { termine: s.termine } : {}) };
  }
  // come si scrive il farmaco da riempire: dal preferito, o da un altro preferito con lo stesso farmaco
  // (il telefono manda farmaco e dose, non questo)
  function comeScrittoTer(v) {
    const p = v.label ? v : terapiaPreferiti().find((p) => p.label && ugualeTer(p.descr, v.descr) && (p.codice || "") === (v.codice || ""));
    return { label: p ? normTer(p.label).slice(0, 200) : "", termine: p ? normTer(p.termine).slice(0, 60) : "" };
  }
  // la scritta di una voce è il farmaco, o comincia col farmaco e poi un separatore («… FL», «…(MARCA)»)
  function iniziaTer(t, descr) {
    const a = normTer(t).toUpperCase(), b = normTer(descr).toUpperCase();
    return !!b && (a === b || (a.startsWith(b) && /^[\s\-–—(\[,;:/*.+]/.test(a.slice(b.length))));
  }
  // Nel registro degli errori, quando la voce non si trova o non entra: solo
  // numeri (quante voci, quante uguali / che cominciano / che contengono, le
  // lunghezze), mai il farmaco.
  function segnaVoceTer(r, dove) {
    if (!r || !r.conta || !["voce non trovata", "voci uguali", "voce non entrata"].includes(r.perche)) return;
    segnaErrore("terapia voce", { perche: r.perche, dove, ...r.conta });
  }
  // ---- la traccia del giro (traccia.js, traccia-sw.js: ⋯ → Registrazioni, «⧉ Copia il resoconto»)
  // Ogni passo del giro preparato dal pannello, pulito qui: che cosa ha letto
  // dalla pagina (le righe come le ha capite, e il loro testo), che cosa
  // offriva la tendina e che cosa ha scelto e perché, ogni campo scritto e
  // riletto, ogni attesa, l'esito e la frase mostrata; poi quello che fa il
  // medico sulla pagina. Mai il nome del paziente (`nomi`), mai le note né
  // l'ora (la lunghezza), mai l'episodio. Una traccia che non si scrive non
  // ferma mai il giro.
  const TR_TER = { id: "", nomi: [], fino: 0, forma: "" };
  const trTer = () => (hasExt() && typeof globalThis.PsaTraccia === "object" ? globalThis.PsaTraccia : null);
  function terT(fase, testo, dati = null) {
    try {
      const P = trTer();
      if (!P || !TR_TER.id) return;
      const nomi = [...TR_TER.nomi, ...P.nomiDa(nomeInPagina() || "")];
      ask({ t: "tracciaPassi", tipo: "terapia", id: TR_TER.id, passi: [P.passo(fase, testo, dati, nomi)] }).catch(() => {});
    } catch { /* il giro va avanti */ }
  }
  // il giro comincia (dal pannello, al tocco del medico)
  function terapiaIniziaT(g, a) {
    try {
      const P = trTer();
      if (!P || !g) return Promise.resolve();
      TR_TER.id = g.id; TR_TER.nomi = P.nomiDa(g.nome); TR_TER.fino = 0;
      const voci = g.voci.map((v) => `${v.descr}${v.nuovo ? " (scritto a mano: così com'è, senza la tendina)" : ""}${` · ${[v.qta, v.um && v.um.t, v.via && v.via.t, v.dil && v.dil.t, v.freq && `freq ${v.freq}`, v.durata && `durata ${v.durata}`, v.continua && "continua", v.bisogno && "al bisogno", v.label && `scritta imparata «${v.label}»`, v.termine && `cercato con «${v.termine}»`, v.codice && `codice ${v.codice}`].filter(Boolean).join(" · ")}`}`);
      const p = P.passo("tocco", "il medico tocca «Prepara nel gestionale» (⋯ → Terapia)", { voci, pulsante: a ? `a[title="${a.getAttribute("title") || ""}"] MVPG=${param(a.href, "MVPG")} MODALITA=${param(a.href, "MODALITA")}` : "—" }, TR_TER.nomi);
      return ask({ t: "tracciaInizia", tipo: "terapia", id: g.id, passi: [p] }).catch(() => {});
    } catch { return Promise.resolve(); }
  }
  // l'esito del giro: comincia il «dopo» su questa scheda (per qualche minuto: quello che fa il medico)
  function terapiaFineT(g, esito, frase = "") {
    try {
      const P = trTer();
      if (!P || !g || !g.id) return;
      if (!TR_TER.id) { TR_TER.id = g.id; TR_TER.nomi = P.nomiDa(g.nome || ""); }
      ask({ t: "tracciaFine", tipo: "terapia", id: g.id, esito, frase: P.pulisci(frase, [...TR_TER.nomi, ...P.nomiDa(nomeInPagina() || "")], 300) }).catch(() => {});
      TR_TER.fino = Date.now() + 6 * 60e3;
    } catch { /* niente */ }
  }
  // una cella di testo della pagina: corta resta, lunga (una nota?) solo la lunghezza
  const cellaT = (t) => { const x = normTer(t); return x.length <= 60 ? x : `«${x.length} car.»`; };
  // l'etichetta di un campo: la sua <label>, il title, o l'intestazione della sua colonna
  function etichettaTer(el) {
    try {
      if (el.labels && el.labels[0]) return normTer(el.labels[0].textContent).slice(0, 40);
      if (el.title) return normTer(el.title).slice(0, 40);
      const td = el.closest("td"), tr = td && td.parentElement, tab = td && td.closest("table");
      if (!tr || !tab) return "";
      const i = [...tr.children].indexOf(td);
      const th = [...tab.querySelectorAll("tr")].map((r) => r.children[i]).find((c) => c && c.tagName === "TH");
      return th ? normTer(th.textContent).slice(0, 40) : "";
    } catch { return ""; }
  }
  // Che cosa ha letto dalla pagina: ogni riga come l'ha capita (farmaco, dose, via, frequenza…) e il suo
  // testo grezzo (le celle senza i campi; una cella lunga solo come lunghezza). Le ultime 12 confermate e la nuova.
  function terapiaLetturaT(form, perche) {
    try {
      const P = trTer();
      if (!P || !TR_TER.id) return;
      const righe = righeTerapia(form), salvate = righe.filter((r) => r.salvata), nuove = righe.filter((r) => !r.salvata);
      terT("lettura", `${perche}: la tabella ${form.querySelector('table[id^="TerapiaTable"]') ? "TerapiaTable…" : "(nessuna TerapiaTable)"} ha ${righe.length} righe (DESCRIZIONE_n): ${salvate.length} confermate (TERAPIA_PROG_n pieno), ${nuove.length} nuove`,
        { tendina: !!document.getElementById("DESCRIZIONE"), autocomplete: !!document.getElementById("DESCRIZIONE")?.classList.contains("ui-autocomplete-input") });
      for (const r of [...salvate.slice(-12), ...nuove]) {
        const x = rigaTerapia(form, r.n), tr = r.descr.closest("tr");
        let grezzo = [];
        if (tr) {
          const c = tr.cloneNode(true);
          c.querySelectorAll("select, textarea, input, script, style").forEach((e) => e.remove());
          grezzo = [...c.children].map((td) => cellaT(td.textContent)).filter(Boolean);
        }
        const campi = [...form.elements].filter((el) => el.name && el.name.endsWith("_" + r.n)).map((el) => {
          const k = el.name.slice(0, -(String(r.n).length + 1));
          if (k === "EPISODIO_ID") return `${k}=«episodio»`;
          if (/^(NOTE|PRESC_DATA)$/.test(k)) return `${k}=${P.lunghezza(el.value)}`;
          if (el.type === "checkbox") return `${k}=${el.checked ? "sì" : "no"}`;
          if (el.tagName === "SELECT") { const o = el.selectedOptions[0]; return `${k}=${o ? `${o.value}|${normTer(o.text)}` : "—"}`; }
          return `${k}${el.type === "hidden" ? "(nascosto)" : ""}=«${normTer(el.value).slice(0, 60)}»`;
        });
        terT("riga", `riga ${r.n}${r.salvata ? " (confermata)" : " (la nuova)"}: «${x.descr || "vuota"}»`, { codice: x.codice || "—", qta: x.qta || "—", um: x.um ? x.um.t : "—", via: x.via ? x.via.t : "—",
          dil: x.dil ? x.dil.t : "—", continua: x.continua, bisogno: x.bisogno, freq: x.freq || "—", durata: x.durata || "—", campi, grezzo });
      }
    } catch { /* niente */ }
  }
  // La forma della pagina, una volta per giro: i campi della riga nuova e i bottoni del modulo, senza valori.
  function terapiaFormaT(form) {
    try {
      const P = trTer();
      if (!P || !TR_TER.id || TR_TER.forma === TR_TER.id) return;
      TR_TER.forma = TR_TER.id;
      const nuova = righeTerapia(form).find((r) => !r.salvata), n = nuova ? nuova.n : null;
      const el = [...form.elements].filter((x) => (n && (x.name || "").endsWith("_" + n)) || /^(submit|button|reset|image)$/.test(x.type) || x.tagName === "BUTTON");
      const righe = el.slice(0, 80).map((x) => P.descrivi({ tag: x.tagName, type: x.type, name: n ? String(x.name || "").replace(new RegExp(`_${n}$`), "_n") : x.name, id: x.id,
        etich: /^(submit|button|reset)$/.test(x.type) ? x.value : etichettaTer(x) }));
      const link = [...new Set([...form.querySelectorAll("a[title], img[title]")].map((a) => normTer(a.getAttribute("title")).slice(0, 30)).filter(Boolean))].slice(0, 20);
      terT("forma", `la pagina Terapia: la riga nuova (n=${n ?? "—"}) e i bottoni del modulo EpisodioTerapia, senza valori`, { elementi: righe, link,
        azione: `MVPG=${param(new URL(form.getAttribute("action") || "", location.href).href, "MVPG")} MODALITA=${param(new URL(form.getAttribute("action") || "", location.href).href, "MODALITA")}` });
    } catch { /* niente */ }
  }
  // Quello che fa il medico sulla pagina Terapia, finché la traccia è aperta (il giro, e qualche minuto dopo):
  // quale campo, quale bottone, quale voce della tendina; i campi del farmaco e della dose col valore, le note e l'ora no.
  const CHIARO_TER = /^(DESCRIZIONE|QUANTITA|UM|SOMMINISTRAZIONE_VIA|TERAPIA_DILUIZIONE_ID|FREQUENZA|DURATA|CONTINUA|AL_BISOGNO)(?:_\d+)?$/;
  function osservaMedicoTer() {
    if (osservaMedicoTer.su) return;
    osservaMedicoTer.su = true;
    const attivo = () => !!TR_TER.id && (!TR_TER.fino || Date.now() < TR_TER.fino);
    const P = () => trTer();
    const chi = (el) => P().descrivi({ tag: el.tagName, type: el.type, name: el.name, id: el.id, etich: etichettaTer(el) });
    document.addEventListener("click", (e) => {
      try {
        if (!e.isTrusted || !attivo() || !P() || !e.target || !e.target.closest) return;
        const li = e.target.closest("ul.ui-autocomplete li.ui-menu-item");
        if (li) return terT("medico", `sceglie nella tendina dei farmaci: «${normTer(li.textContent).slice(0, 100)}»`);
        const el = e.target.closest("input, button, a, select, textarea, img[title]");
        if (!el) return;
        if (el.tagName === "INPUT" && /^(submit|button|image)$/.test(el.type)) return terT("medico", `preme ${chi(el)} «${normTer(el.value).slice(0, 30)}»`);
        if (el.tagName === "BUTTON" || el.tagName === "A" || el.tagName === "IMG") return terT("medico", `clic su ${el.tagName.toLowerCase()} «${normTer(el.getAttribute("title") || el.textContent).slice(0, 30)}»`);
        if (el.type === "checkbox") setTimeout(() => terT("medico", `spunta ${chi(el)}: ${el.checked ? "sì" : "no"}`), 0);
      } catch { /* niente */ }
    }, true);
    document.addEventListener("change", (e) => {
      try {
        const el = e.target;
        if (!e.isTrusted || !attivo() || !P() || !el || !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || el.type === "checkbox") return;
        const v = el.tagName === "SELECT" ? normTer(el.selectedOptions[0]?.text) : el.value;
        terT("medico", `scrive in ${chi(el)}: ${P().valore(v, CHIARO_TER.test(el.name || el.id || ""))}`);
      } catch { /* niente */ }
    }, true);
    document.addEventListener("keydown", (e) => {
      try {
        if (!e.isTrusted || !attivo() || (e.key !== "Enter" && e.key !== "Tab") || !e.target || e.target.id !== "DESCRIZIONE") return;
        const att = [...document.querySelectorAll("ul.ui-autocomplete li.ui-menu-item")].filter((li) => visibileTer(li) && (li.matches(ATTIVA_TER) || li.querySelector(ATTIVA_TER)));
        terT("medico", `${e.key} nella tendina dei farmaci${att.length === 1 ? `: «${normTer(att[0].textContent).slice(0, 100)}»` : ""}`);
      } catch { /* niente */ }
    }, { capture: true, passive: true });
  }
  // la fine di un giro che merita il resoconto: fermo, errore, o tocca al medico — mai un giro riuscito
  const resocontoTer = (fine) => fine === "fermo" || fine === "errore" || fine === "tocca al medico";
  // la riga in fondo alla pagina, da sola, finché il giro è qui
  // Chi è il paziente della pagina, come nell'intestazione del pannello: COGNOME N., l'età,
  // le allergie (sulla pagina della terapia non c'è il campo: sono quelle lette dal pannello).
  function terapiaChi(ep, nome) {
    const p = (store.get("patients.v1", []) || []).find((x) => x && String(x.ep) === String(ep));
    const eta = p && Number.isInteger(p.eta) ? p.eta : p && String(p.pk || "").startsWith("cf:") ? etaDaCf(p.pk.slice(3)) : null;
    const all = statoDi(ep)?.anag?.allergie;
    const a = !all ? "Allergie: non lette" : all.nega ? "Allergie: nega" : all.testo ? `Allergie: ${all.testo}` : "Allergie: non compilate";
    return `${nomeBreve(nome) || nome}${eta != null ? ` · ${eta}` : ""} · ${a}`;
  }
  // (`azione`: un bottone in più, { testo, fai, resta }; `titolo`: di che cosa parla — la Terapia, o la cartella dal telefono)
  // (`resta`: il tocco non toglie la striscia — «⧉ Copia il resoconto» cambia solo la sua scritta: il messaggio clinico resta)
  function terapiaDice(tono, testo, azione = null, titolo = "Terapia") {
    let h = document.getElementById("psassist-terapia");
    if (!h) {
      h = document.createElement("div");
      h.id = "psassist-terapia";
      h.attachShadow({ mode: "open" });
      document.documentElement.appendChild(h);
    }
    const fondo = { err: "#B3261E", warn: "#8A5300", ok: "#1E6B3A" }[tono] || "#0B5CAD";
    h.shadowRoot.innerHTML = `<style>.b{position:fixed;left:12px;bottom:12px;z-index:2147483647;max-width:min(560px,92vw);background:${fondo};color:#fff;border-radius:10px;
      padding:10px 12px;font:13px/1.45 -apple-system,'Segoe UI',Roboto,Arial,sans-serif;box-shadow:0 6px 20px rgba(9,42,74,.35);display:flex;gap:10px;align-items:flex-start}
      button{border:1px solid rgba(255,255,255,.5);background:transparent;color:#fff;border-radius:7px;padding:2px 8px;font:inherit;cursor:pointer;flex:none}
      button:disabled{cursor:default;opacity:.85}
      #via{min-width:32px;min-height:32px;padding:0;display:grid;place-items:center}</style>
      <div class="b" role="${tono === "err" ? "alert" : "status"}" data-tono="${esc(tono)}"><span><b>PS Assist · ${esc(titolo)}</b> — ${esc(testo)}</span>${azione ? `<button id="fai">${esc(azione.testo)}</button>` : ""}<button id="via" aria-label="Chiudi">✕</button></div>`;
    h.shadowRoot.getElementById("via").addEventListener("click", () => h.remove());
    if (azione) h.shadowRoot.getElementById("fai").addEventListener("click", (e) => { if (!azione.resta) h.remove(); azione.fai(e.currentTarget); });
  }
  // le richieste di questa pagina (la tendina) aspettano un ordine che lavora altrove
  async function terapiaAspetta() {
    try {
      const o = await chrome.storage.session.get(["ordini", "motore"]);
      if (Array.isArray(o && o.ordini)) ORDINI_VIVI = o.ordini;
      MOTORE_SW = (o && o.motore) || null;
    } catch { /* resta quello che si sa */ }
    if (!motoreAltrove()) return true;
    terapiaDice("run", "Aspetto che finisca l'ordine in corso in un'altra scheda…");
    await cancelloMotore();
    return !motoreAltrove();
  }
  const visibileTer = (el) => getComputedStyle(el).display !== "none" && el.getClientRects().length > 0;
  // Scrive nella tendina della pagina e aspetta la sua risposta (la rotella,
  // ui-autocomplete-loading, che compare e se ne va): le voci della tendina,
  // [] se non ne ha, null se non risponde.
  async function tendinaTerapia(d, q) {
    let partita = false, finita = false;
    const giro = () => { if (d.classList.contains("ui-autocomplete-loading")) partita = true; else if (partita) finita = true; };
    const oss = new MutationObserver((rr) => { if (rr.some((r) => /\bui-autocomplete-loading\b/.test(r.oldValue || ""))) partita = true; giro(); });
    oss.observe(d, { attributes: true, attributeFilter: ["class"], attributeOldValue: true });
    try {
      d.focus();
      d.value = q;
      d.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true }));
      d.dispatchEvent(new Event("input", { bubbles: true }));
      d.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true }));
      for (const t0 = Date.now(); !finita && Date.now() - t0 < (partita ? 12e3 : 3e3);) await sleep(100);
    } finally { oss.disconnect(); }
    tendinaTerapia.ultima = { partita, finita };
    if (!finita) return null;
    await sleep(60);
    const menu = [...document.querySelectorAll("ul.ui-autocomplete")].filter(visibileTer);
    tendinaTerapia.ultima.menu = menu.length;
    return menu.length > 1 ? null : menu.length ? [...menu[0].querySelectorAll("li.ui-menu-item")] : [];
  }
  // la voce si sceglie come col mouse: sopra (la tendina la fa sua), poi il clic
  function sceltaTendina(li) {
    const t = li.querySelector("a") || li.firstElementChild || li;
    const m = (tipo, bolle = true) => t.dispatchEvent(new MouseEvent(tipo, { bubbles: bolle, cancelable: true, composed: true, button: 0 }));
    m("mouseover"); m("mouseenter", false); m("mousemove"); m("mousedown"); m("mouseup"); m("click");
  }
  // un campo visibile della riga: testo, tendina ({v, t}: valore e scritta, tutt'e due; VUOTA_TER: la sua voce vuota), spunta
  const VUOTA_TER = Object.freeze({ v: "", t: "" });
  function scriviTer(el, val) {
    const avvisa = () => { el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };
    if (el.type === "checkbox") { if (el.checked !== !!val) el.click(); return el.checked === !!val; }
    if (el.tagName === "SELECT") {
      const o = val === VUOTA_TER ? [...el.options].find((x) => x.value === "") : [...el.options].find((x) => x.value === val.v && ugualeTer(x.text, val.t));
      if (!o) return false;
      if (!o.selected) { o.selected = true; avvisa(); }
      return o.selected;
    }
    const s = String(val ?? "");
    if (el.maxLength > 0 && s.length > el.maxLength) return false;
    if (el.value !== s) { el.value = s; avvisa(); }
    return el.value === s;
  }
  // (una tendina senza «selected» parte dalla prima voce)
  const cambiatoTer = (el) => el.tagName === "SELECT" ? el.selectedIndex !== Math.max(0, [...el.options].map((o) => o.defaultSelected).lastIndexOf(true))
    : el.type === "checkbox" || el.type === "radio" ? el.checked !== el.defaultChecked : el.value !== el.defaultValue;
  const NOMI_TER = { QUANTITA: "la quantità", UM: "l'unità", SOMMINISTRAZIONE_VIA: "la via", TERAPIA_DILUIZIONE_ID: "la diluizione",
    CONTINUA: "«continua»", AL_BISOGNO: "«al bisogno»", FREQUENZA: "la frequenza", DURATA: "la durata" };
  // (3.99.4) Le scatole del telefono e di «Farmaci» (`v.campi`: { NOME: valore }, solo quelle che il medico ha
  // lasciato diverse da come la pagina le mette): ognuna nel suo campo `<NOME>_n`, nell'ordine della pagina. Un nome
  // tecnico, o un campo che la riga non ha (o nascosto, in sola lettura, spento): stop, niente scritto. Il resto
  // della riga resta com'è (rilettaTer lo controlla).
  const valoreScatolaTer = (x) => (x && typeof x === "object" && x.v === "" ? VUOTA_TER : x);
  function elementiScatolaTer(form, n, k) {
    return [...form.elements].filter((el) => el.name === `${k}_${n}` && el.type !== "hidden" && !el.readOnly && !el.disabled && !/^(submit|button|reset|image)$/.test(el.type));
  }
  function scriviScatolaTer(form, n, k, val) {
    const l = elementiScatolaTer(form, n, k);
    if (l.length && l.every((el) => el.type === "radio")) {
      const r = l.find((el) => el.value === (val && val.v));
      if (!r) return false;
      if (!r.checked) r.click();
      return r.checked;
    }
    return l.length === 1 && scriviTer(l[0], valoreScatolaTer(val));
  }
  function scatolaUgualeTer(form, n, k, val) {
    const l = elementiScatolaTer(form, n, k);
    if (l.length && l.every((el) => el.type === "radio")) { const r = l.find((el) => el.checked); return (r ? r.value : "") === ((val && val.v) || ""); }
    const el = l[0], x = valoreScatolaTer(val);
    if (l.length !== 1) return false;
    return el.type === "checkbox" ? el.checked === !!x : el.tagName === "SELECT" ? (x === VUOTA_TER ? el.value === "" : !!x && el.value === x.v && ugualeTer(el.selectedOptions[0]?.text, x.t)) : el.value === String(x ?? "");
  }
  async function scatoleTer(form, n, v, scrive) {
    for (const k of Object.keys(v.campi)) {
      if (TECNICI_TER.has(k) || k === "DESCRIZIONE" || !elementiScatolaTer(form, n, k).length) {
        terT("scrivo", `${k}_${n}: nella riga non c'è un campo da scrivere con questo nome`, { ok: false });
        return { stop: `il campo ${k} non c'è nella riga della pagina: niente scritto` };
      }
    }
    const fatti = new Set();
    for (const el of form.elements) {
      const m = new RegExp(`^([A-Z][A-Z0-9_]*)_${n}$`).exec(el.name || "");
      if (!m || !(m[1] in v.campi) || fatti.has(m[1]) || el.type === "hidden") continue;
      const k = m[1], val = v.campi[k];
      fatti.add(k);
      if (scrive()) return { stop: "stai scrivendo nella pagina: mi fermo" };
      const fatto = scriviScatolaTer(form, n, k, val);
      // (nella traccia il valore solo dei campi del farmaco e della dose: le note, l'ora e un campo che non conosciamo, la lunghezza)
      const chiaro = /^(QUANTITA|UM|SOMMINISTRAZIONE_VIA|TERAPIA_DILUIZIONE_ID|FREQUENZA|DURATA|CONTINUA|AL_BISOGNO)$/.test(k) || typeof val !== "string";
      terT("scrivo", `${k}_${n} (${el.tagName.toLowerCase()}${el.type ? "[" + el.type + "]" : ""})`, { voluto: !chiaro ? `(${val.length} caratteri)` : val && typeof val === "object" ? `${val.v}|${val.t}` : val,
        riletto: !chiaro ? `(${String(el.value || "").length} caratteri)` : el.type === "checkbox" ? el.checked : el.tagName === "SELECT" ? `${el.value}|${normTer(el.selectedOptions[0]?.text)}` : el.type === "radio" ? "scelta" : el.value, ok: fatto });
      if (!fatto) {
        const nome = NOMI_TER[k] || `il campo «${scrittaCampoTer(el, k)}»`, s = `${nome}${chiaro ? ` «${val && typeof val === "object" ? val.t || "vuota" : val === true ? "sì" : val === false ? "no" : val}»` : ""} non si lascia scrivere`;
        return { tocca: `${s}: completa tu e premi Conferma`, breve: s, perche: "campo non scritto" };
      }
    }
    return null;
  }
  // la riga riletta, scatola per scatola: quelle scritte col loro valore, ogni altro campo visibile com'era
  function rilettaScatoleTer(form, n, v) {
    for (const k of Object.keys(v.campi)) if (!scatolaUgualeTer(form, n, k, v.campi[k])) return NOMI_TER[k] || `il campo ${k}`;
    for (const el of form.elements) {
      const m = new RegExp(`^([A-Z][A-Z0-9_]*)_${n}$`).exec(el.name || "");
      if (!m || m[1] === "DESCRIZIONE" || m[1] in v.campi || el.type === "hidden" || /^(submit|button|reset|image)$/.test(el.type)) continue;
      if (cambiatoTer(el)) return NOMI_TER[m[1]] || (m[1] === "NOTE" ? "le note" : m[1] === "PRESC_DATA" ? "l'ora" : `il campo ${m[1]}`);
    }
    return "";
  }
  // La dose, nei campi della riga (niente note, niente ora): null se scritti, se no { tocca } o { stop }.
  // Un farmaco scritto a mano (`nuovo`) scrive anche la diluizione vuota, esplicita: quella che la pagina avesse
  // messo da sé torna vuota (la diluizione non si mette mai di serie).
  async function campiTer(form, n, v, scrive) {
    if (v.campi) return scatoleTer(form, n, v, scrive);
    const passi =[["QUANTITA", v.qta], ["UM", v.um], ["SOMMINISTRAZIONE_VIA", v.via], ["TERAPIA_DILUIZIONE_ID", v.nuovo && !v.dil ? VUOTA_TER : v.dil],
      ["CONTINUA", v.continua], ["AL_BISOGNO", v.bisogno], ["FREQUENZA", v.freq], ["DURATA", v.durata]];
    for (const [k, val] of passi) {
      if (val == null || val === false || (k !== "QUANTITA" && k !== "FREQUENZA" && k !== "DURATA" && !val)) continue;
      const el = campoTer(form, k, n);
      if (scrive()) return { stop: "stai scrivendo nella pagina: mi fermo" };
      const scritta = `${NOMI_TER[k]} «${val === VUOTA_TER ? "vuota" : typeof val === "object" ? val.t : val === true ? "sì" : val}» non si lascia scrivere`;
      const fatto = !!el && scriviTer(el, val);
      terT("scrivo", `${k}_${n}${el ? ` (${el.tagName.toLowerCase()}${el.type ? "[" + el.type + "]" : ""})` : " — il campo non c'è"}`, { voluto: val === VUOTA_TER ? "(vuota)" : typeof val === "object" ? `${val.v}|${val.t}` : val,
        riletto: !el ? "—" : el.type === "checkbox" ? el.checked : el.tagName === "SELECT" ? `${el.value}|${normTer(el.selectedOptions[0]?.text)}` : el.value,
        ...(el && el.tagName === "SELECT" && !fatto ? { voci: [...el.options].map((o) => `${o.value}|${normTer(o.text)}`).slice(0, 30) } : {}), ok: fatto });
      if (!fatto) return { tocca: `${scritta}: completa tu e premi Conferma`, breve: scritta, perche: "campo non scritto" };
    }
    return null;
  }
  // le tendine dei farmaci della pagina aperte adesso (ul.ui-autocomplete visibili)
  const tendineAperteTer = () => [...document.querySelectorAll("ul.ui-autocomplete")].filter(visibileTer);
  // i nascosti che la scelta di una voce della tendina scrive: CODICE_n e i PRINCIPIO_ATTIVO_n (sono due)
  const codiciTer = (form, n) => [...form.elements].filter((el) => el.name === `CODICE_${n}` || el.name === `PRINCIPIO_ATTIVO_${n}`).map((el) => normTer(el.value)).filter(Boolean);
  // Se la pagina apre la sua tendina (mezzo secondo dopo, con la rotella mentre chiede), si chiude SENZA scegliere:
  // Esc, come una persona (jQuery UI chiude e lascia il testo). true se alla fine nessuna è aperta.
  async function chiudiTendinaTer(d) {
    for (const t0 = Date.now(); Date.now() - t0 < 8000;) {
      await sleep(100);
      if (Date.now() - t0 >= 900 && !d.classList.contains("ui-autocomplete-loading")) break;
    }
    for (let k = 0; k < 3 && tendineAperteTer().length; k++) {
      const e = new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true });
      Object.defineProperty(e, "keyCode", { get: () => 27 });
      Object.defineProperty(e, "which", { get: () => 27 });
      d.dispatchEvent(e);
      await sleep(200);
    }
    return !tendineAperteTer().length && !d.classList.contains("ui-autocomplete-loading");
  }
  // Un farmaco scritto a mano (v.nuovo): la descrizione si scrive così com'è nel campo — il suo autocomplete è
  // solo un suggerimento, e non si cerca né si sceglie niente. La tendina che la pagina aprisse si chiude senza
  // scegliere; CODICE e PRINCIPIO_ATTIVO restano vuoti. null se è scritta, se no { tocca } o { stop }.
  async function liberoTer(form, n, d, v, scrive) {
    const testo = normTer(v.descr);
    terT("farmaco", `«${testo}»: scritto a mano — lo scrivo in #DESCRIZIONE così com'è, senza cercare né scegliere nella tendina`, { lunghezza: testo.length, codice: "(nessuno)" });
    if (testo.length < 3 || (d.maxLength > 0 && testo.length > d.maxLength)) return { stop: "la descrizione del farmaco non entra nel campo" };
    if (!(await terapiaAspetta())) { terT("attesa", "un ordine lavora in un'altra scheda: la riga aspetta, e non ha finito"); return { stop: "un ordine sta ancora lavorando in un'altra scheda: riprova fra poco" }; }
    if (scrive()) { terT("medico", "il medico scrive nella pagina (un tasto vero dopo l'inizio): mi fermo"); return { stop: "stai scrivendo nella pagina: mi fermo" }; }
    d.value = testo;
    d.dispatchEvent(new Event("input", { bubbles: true }));
    d.dispatchEvent(new Event("change", { bubbles: true }));
    const aperte = tendineAperteTer().length, chiusa = await chiudiTendinaTer(d), cod = codiciTer(form, n);
    terT("riletto", "scritto a mano: #DESCRIZIONE, CODICE_n e PRINCIPIO_ATTIVO_n, e la tendina della pagina", { descrizione: normTer(d.value).slice(0, 100), voluta: testo,
      uguale: d.value === testo, codici: cod.length ? cod : "vuoti", tendina: chiusa ? (aperte ? "aperta dalla pagina, chiusa senza scegliere" : "chiusa") : "aperta" });
    if (!chiusa) return { tocca: "la tendina della pagina si è aperta e non si chiude: controlla il farmaco, completa la dose e premi Conferma", breve: "la tendina della pagina sul PC è rimasta aperta", perche: "tendina aperta" };
    if (d.value !== testo || cod.length) return { tocca: `nella riga non c'è «${testo}» così com'è scritto: controlla il farmaco, completa la dose e premi Conferma`,
      breve: `nella riga sul PC non c'è «${testo}» così com'è scritto`, perche: "voce non entrata" };
    return null;
  }
  // Riempie la riga nuova con un farmaco: { ok } fatto, { tocca } a metà e
  // tocca al medico (la riga resta com'è), { stop } niente da fare qui.
  async function riempiTerapia(form, v, inizio) {
    const nuove = righeTerapia(form).filter((r) => !r.salvata);
    terT("cerco", "la riga nuova: DESCRIZIONE_n senza TERAPIA_PROG_n", { nuove: nuove.length, n: nuove.length ? nuove.map((r) => r.n) : "—" });
    if (nuove.length !== 1) return { stop: "la riga nuova della pagina non c'è" };
    const n = nuove[0].n, d = nuove[0].descr;
    terT("cerco", "la tendina dei farmaci: #DESCRIZIONE, con la classe ui-autocomplete-input (jQuery UI)", { stessoCampo: document.getElementById("DESCRIZIONE") === d, autocomplete: d.classList.contains("ui-autocomplete-input") });
    if (document.getElementById("DESCRIZIONE") !== d || !d.classList.contains("ui-autocomplete-input")) return { stop: "la tendina dei farmaci della pagina non è pronta" };
    const giaScritti = [...form.elements].filter((el) => el.name && el.name.endsWith("_" + n) && el.type !== "hidden" && cambiatoTer(el)).map((el) => el.name);
    if (giaScritti.length) terT("riga", "nella riga nuova c'è già qualcosa (diverso dal valore iniziale): non la tocco", { campi: giaScritti });
    if ([...form.elements].some((el) => el.name && el.name.endsWith("_" + n) && el.type !== "hidden" && cambiatoTer(el))) return { stop: "nella riga nuova c'è già scritto qualcosa: non la tocco" };
    const scrive = () => scrittura.tasto > inizio;   // il medico scrive nella pagina: si lascia a lui
    // 0. un farmaco scritto a mano: la descrizione così com'è, senza la tendina; poi i campi
    if (v.nuovo) {
      const x = await liberoTer(form, n, d, v, scrive);
      if (x) return x;
      const c = await campiTer(form, n, v, scrive);
      if (c) return c;
      return { ok: true, testo: v.qta || v.um || v.via ? "controlla e premi Conferma" : "scrivi la dose e la via, poi controlla e premi Conferma" };
    }
    // 1. il farmaco, dalla tendina della pagina: una voce sola, e scelta deve mettere nella
    // riga lo stesso farmaco (il campo) e lo stesso CODICE che il preferito ha imparato.
    // Le ricerche, dalla più stretta alla più larga: quello che il medico aveva scritto per
    // trovarla, se lo si è imparato; il nome intero; il nome fino alla prima minuscola (il
    // gestionale porta il termine in maiuscolo: «SF 500cc» cerca «SF 500CC» e non trova la
    // sua voce, «SF 500» sì); poi il nome accorciato parola per parola. La voce: quella con
    // la scritta imparata dalla scelta del medico; senza (un preferito di prima), la sola
    // che è il farmaco o comincia col farmaco e un separatore. Due: le sceglie il medico.
    const nome = normTer(v.descr), minus = nome.search(/[a-zà-ÿ]/), parole = nome.split(/[\s*]+/);
    const come = comeScrittoTer(v);
    const cerca = [come.termine, nome, minus > 0 ? nome.slice(0, minus).trim() : "", ...parole.map((_, i) => parole.slice(0, parole.length - i).join(" "))]
      .filter((x, k, a) => x && x.length >= 3 && a.indexOf(x) === k).slice(0, come.termine ? 5 : 4);
    const conta = { label: !!come.label, lt: come.termine.length, ld: nome.length, ricerche: [] };
    const giusta = (t) => come.label ? ugualeTer(t, come.label) : iniziaTer(t, nome);
    const criterio = come.label ? `uguale alla scritta imparata «${come.label}»` : `uguale a «${nome}», o che comincia con «${nome}» e poi un separatore`;
    terT("farmaco", `«${v.descr}»: le ricerche da provare, dalla più stretta`, { ricerche: cerca, criterio, imparato: come.label ? "sì" : "no", termine: come.termine || "—", codice: v.codice || "—" });
    for (const q of cerca) {
      if (!(await terapiaAspetta())) { terT("attesa", "un ordine lavora in un'altra scheda: la tendina aspetta, e non ha finito"); return { stop: "un ordine sta ancora lavorando in un'altra scheda: riprova fra poco" }; }
      if (scrive()) { terT("medico", "il medico scrive nella pagina (un tasto vero dopo l'inizio): mi fermo"); return { stop: "stai scrivendo nella pagina: mi fermo" }; }
      const t0 = Date.now();
      const voci = await tendinaTerapia(d, q);
      const ul = tendinaTerapia.ultima || {};
      if (voci === null) {
        terT("scaduta", `scritto «${q}» in #DESCRIZIONE: la tendina non risponde`, { ms: Date.now() - t0, rotellaPartita: !!ul.partita, rotellaFinita: !!ul.finita, menuVisibili: ul.menu ?? "—", riletto: normTer(d.value).slice(0, 60) });
        return { stop: "la tendina dei farmaci non risponde" };
      }
      const testi = voci.map((li) => normTer(li.textContent)), su = nome.toUpperCase();
      terT("tendina", `scritto «${q}» in #DESCRIZIONE: la tendina (ul.ui-autocomplete li.ui-menu-item) offre ${voci.length} voci`, { ms: Date.now() - t0, voci: testi.map((t) => t.slice(0, 100)),
        buone: testi.filter((t) => giusta(t)).length, uguali: testi.filter((t) => ugualeTer(t, nome)).length, iniziano: testi.filter((t) => iniziaTer(t, nome)).length, contengono: testi.filter((t) => t.toUpperCase().includes(su)).length });
      conta.ricerche.push({ lq: q.length, voci: voci.length, uguali: testi.filter((t) => ugualeTer(t, nome)).length,
        iniziano: testi.filter((t) => iniziaTer(t, nome)).length, contengono: testi.filter((t) => t.toUpperCase().includes(su)).length,
        ...(come.label ? { comeLabel: testi.filter((t) => ugualeTer(t, come.label)).length } : {}) });
      const buone = voci.filter((_, k) => giusta(testi[k]));
      terT("scelta", buone.length === 1 ? `scelgo «${normTer(buone[0].textContent).slice(0, 100)}» (${criterio}: l'unica)` : buone.length ? `${buone.length} voci vanno bene (${criterio}): la sceglie il medico` : `nessuna voce ${criterio}: provo la ricerca dopo`);
      if (buone.length > 1) return { tocca: `nella tendina ci sono più voci «${v.descr}»: scegli tu quella giusta, completa la dose e premi Conferma`, breve: `nella tendina ci sono più voci «${v.descr}»: va scelta sul PC`, perche: "voci uguali", conta };
      if (!buone.length) continue;
      sceltaTendina(buone[0]);
      for (let k = 0; k < 20 && !ugualeTer(d.value, v.descr); k++) await sleep(50);
      terT("riletto", "dopo la scelta: #DESCRIZIONE e CODICE_n della riga", { descrizione: normTer(d.value).slice(0, 100), voluta: v.descr, uguale: ugualeTer(d.value, v.descr),
        codice: normTer(campoTer(form, "CODICE", n)?.value) || "—", codiceVoluto: v.codice || "(nessuno)", principio: normTer(campoTer(form, "PRINCIPIO_ATTIVO", n)?.value).slice(0, 60) || "—" });
      if (!ugualeTer(d.value, v.descr) || (v.codice && normTer(campoTer(form, "CODICE", n)?.value) !== v.codice)) {
        // (nella riga può essere rimasta un'altra voce: lo si dice chiaro, e resta al medico — mai una seconda scelta qui)
        const altra = !!normTer(d.value);
        return { tocca: altra ? `nella riga è entrata una voce diversa da «${v.descr}»: controlla il farmaco, sceglilo tu nella tendina, completa la dose e premi Conferma`
          : `la voce «${v.descr}» non è entrata nella riga: sceglila tu nella tendina, completa la dose e premi Conferma`,
        breve: altra ? `nella riga sul PC è entrata una voce diversa da «${v.descr}»: va corretta sul PC` : `la voce «${v.descr}» non è entrata nella riga`, perche: "voce non entrata", conta };
      }
      // 2. la dose, nei campi della riga (niente note, niente ora)
      const c = await campiTer(form, n, v, scrive);
      if (c) return c;
      return { ok: true, testo: "controlla e premi Conferma" };
    }
    return { tocca: `«${v.descr}» non l'ho ritrovato nella tendina. Sceglilo tu nella tendina, scrivi la dose e premi Conferma: da quella volta PS Assist lo ritrova da solo`,
    breve: `«${v.descr}» non è nella tendina: sceglilo tu sul PC e premi Conferma, da quella volta PS Assist lo ritrova da solo`, perche: "voce non trovata", conta };
  }
  // La riga nuova riletta campo per campo contro il farmaco scelto (dal
  // telefono): "" se è quella, se no che cosa non torna. Quello che non si
  // scriveva dev'essere com'era (le note e l'ora sempre).
  function rilettaTer(form, n, v) {
    const x = rigaTerapia(form, n);
    // (scritto a mano: la descrizione proprio quella, forza compresa; nessun codice; nessuna tendina aperta)
    if (v.nuovo ? x.descr !== normTer(v.descr) || codiciTer(form, n).length > 0 || tendineAperteTer().length > 0
      : !ugualeTer(x.descr, v.descr) || (v.codice && x.codice !== v.codice)) return "il farmaco";
    if (v.campi) return rilettaScatoleTer(form, n, v);
    const passi = [["QUANTITA", v.qta], ["UM", v.um], ["SOMMINISTRAZIONE_VIA", v.via], ["TERAPIA_DILUIZIONE_ID", v.nuovo && !v.dil ? VUOTA_TER : v.dil],
      ["CONTINUA", v.continua], ["AL_BISOGNO", v.bisogno], ["FREQUENZA", v.freq], ["DURATA", v.durata], ["NOTE", null], ["PRESC_DATA", null]];
    for (const [k, val] of passi) {
      const el = campoTer(form, k, n);
      // (come riempiTerapia: i testi si scrivono anche vuoti, tendine e spunte solo se ci sono)
      const scritto = !(val == null || val === false || (k !== "QUANTITA" && k !== "FREQUENZA" && k !== "DURATA" && !val));
      const ok = !!el && (!scritto ? !cambiatoTer(el) : el.type === "checkbox" ? el.checked
        : el.tagName === "SELECT" ? (val === VUOTA_TER ? el.value === "" : el.value === val.v && ugualeTer(el.selectedOptions[0]?.text, val.t)) : el.value === String(val));
      if (!ok) return NOMI_TER[k] || (k === "NOTE" ? "le note" : "l'ora");
    }
    return "";
  }
  // In una scheda del medico: la Terapia di quel paziente è sua adesso? Il
  // giro del pannello, o la pagina delle terapie con qualcosa di cambiato.
  function terapiaSporca(ep) {
    if (LAVORO || PONTE_VALORI || PONTE_CARTELLA || PONTE_TERAPIA || typeof ep !== "string" || !ep) return false;
    const j = tabStore.get(TERAPIA, null);
    if (j && j.ep === ep) return true;
    const f = eTerapie() && param(location.href, "EPISODIO_ID") === ep ? formTerapia() : null;
    return !!f && [...f.elements].some((el) => el.name && el.type !== "hidden" && cambiatoTer(el));
  }
  // Sulla pagina delle terapie: quello che il medico conferma si impara, e un
  // giro preparato dal pannello va avanti di una riga per Conferma.
  async function terapiaQui() {
    if (!hasExt() || !eTerapie()) return;
    const form = formTerapia();
    const j = tabStore.get(TERAPIA, null);
    // la traccia: il giro di questa scheda, o (finito il giro) i suoi minuti «dopo» — lo dice il service worker
    if (j) { TR_TER.id = j.id; TR_TER.nomi = trTer() ? trTer().nomiDa(j.nome) : []; }
    else ask({ t: "tracciaQui", tipo: "terapia" }).then((r) => {
      if (!r || !r.ok || tabStore.get(TERAPIA, null)) return;
      TR_TER.id = String(r.id || ""); TR_TER.fino = r.stato === "dopo" ? r.fino : 0;
      terT("pagina", "la pagina Terapia si è aperta di nuovo su questa scheda (dopo il giro)", { modulo: !!form });
      if (form) terapiaLetturaT(form, "la pagina riaperta");
      osservaMedicoTer();
    }).catch(() => {});
    // (una frase al medico: anche nella traccia; `fine`: il giro finisce qui)
    // (`perTraccia`: la stessa frase senza chi è il paziente — nome, età, allergie —, per la traccia)
    const dice = (tono, testo, fine = null, perTraccia = testo) => {
      terT("mostrato", `la striscia della Terapia dice (${tono}): «${perTraccia}»`);
      if (fine && j) terapiaFineT(j, fine, perTraccia);
      // «⧉ Copia il resoconto» solo quando il giro non è andato liscio: fermo, errore, o tocca al medico
      return terapiaDice(tono, testo, j && trTer() && resocontoTer(fine) ? { testo: "⧉ Copia il resoconto", resta: true, fai: (b) => terapiaCopiaResoconto(b) } : null);
    };
    if (j) {
      osservaMedicoTer();
      terT("pagina", "la pagina Terapia (PsoEpisodioTerapieImposta) è aperta", { fase: j.fase, farmaco: `${(j.i || 0) + 1} di ${j.voci ? j.voci.length : 0}`, modulo: form ? "form[name=EpisodioTerapia] con MODALITA=PRESCRIZIONE" : "non c'è",
        MODALITA: param(location.href, "MODALITA") || "—", eta: Math.round((Date.now() - (j.ts || 0)) / 1000) + " s" });
    }
    if (!form) {
      if (j) { tabStore.del(TERAPIA); dice("warn", "questa non è la pagina della prescrizione: non ho scritto niente.", "fermo"); }
      return;
    }
    const ep = param(location.href, "EPISODIO_ID") || "";
    // quello che la pagina mostra, per il telefono (il service worker lo tiene solo con un iPhone associato)
    if (ep && form.querySelector('table[id^="TerapiaTable"]')?.id === "TerapiaTable" + ep
      && param(new URL(form.getAttribute("action") || "", location.href).href, "EPISODIO_ID") === ep) ask({ t: "ponteTerapieLette", ep, lettura: terapieLette(form, ep) });
    osservaTendinaTer(form);   // la voce che il medico sceglie lui nella tendina: come si scrive quel farmaco
    // Conferma del medico: le righe nuove scritte diventano preferiti (si
    // legge e basta: l'invio è il suo, mai fermato). Chiudi chiude il giro.
    window.addEventListener("submit", (ev) => {
      if (ev.target !== form || ev.defaultPrevented) return;
      const g = tabStore.get(TERAPIA, null);
      try {
        if (TR_TER.id && (!TR_TER.fino || Date.now() < TR_TER.fino)) {
          const nv = righeTerapia(form).filter((r) => !r.salvata);
          terT("medico", `invia il modulo con «${normTer(ev.submitter ? ev.submitter.value : "?").slice(0, 20)}» (${ev.submitter ? ev.submitter.name : "senza bottone"})`, {
            righeNuove: nv.map((r) => { const x = rigaTerapia(form, r.n); return `${r.n}: «${x.descr || "vuota"}» ${[x.qta, x.um && x.um.t, x.via && x.via.t, x.dil && x.dil.t, x.freq && `freq ${x.freq}`, x.durata && `durata ${x.durata}`, x.continua && "continua", x.bisogno && "al bisogno", x.codice && `codice ${x.codice}`].filter(Boolean).join(" · ")}`; }) });
        }
      } catch { /* niente */ }
      if (!ev.submitter || ev.submitter.name !== "Update") { if (g) { terapiaFineT(g, "chiusa dal medico", "il medico ha premuto un altro bottone del modulo (Chiudi?)"); tabStore.del(TERAPIA); } return; }
      const righe = righeTerapia(form), nuove = righe.filter((r) => !r.salvata && normTer(r.descr.value));
      // (il farmaco del giro scritto a mano, confermato così com'era — stessa descrizione, nessun codice —: il preferito lo ricorda scritto a mano)
      const vg = g && g.ep === ep && Array.isArray(g.voci) ? g.voci[g.i || 0] : null;
      const aMano = (x) => (vg && vg.nuovo && !x.codice && normTer(x.descr) === normTer(vg.descr) ? { ...x, nuovo: true } : x);
      try { imparaTerapia(nuove.map((r) => aMano(conSceltaTer(rigaTerapia(form, r.n), r.n)))); } catch { /* memoria piena: nessun preferito */ }
      if (g && g.ep === ep) tabStore.set(TERAPIA, { ...g, fase: "attesa", ts: Date.now(),
        confermata: { descr: nuove.length ? normTer(nuove[0].descr.value) : "", salvate: righe.filter((r) => r.salvata).length } });
    });
    if (!j) return;
    if (!Array.isArray(j.voci) || !j.voci.length || Date.now() - (j.ts || 0) > (j.fase === "apro" ? TERAPIA_APRO_MS : TERAPIA_TTL)) {
      terT("scaduto", "il giro è scaduto (o vuoto): non faccio niente", { fase: j.fase, eta: Math.round((Date.now() - (j.ts || 0)) / 1000) + " s" });
      terapiaFineT(j, "scaduto", "");
      tabStore.del(TERAPIA); return;
    }
    // di chi è la pagina: l'episodio dell'indirizzo e del modulo, il nome in testa
    const altro = terapiaDiChi(form, j.ep, j.nome);
    terT("controllo", "di chi è la pagina: l'episodio dell'indirizzo e del modulo, il nome in testa", { esito: altro || "è del paziente" });
    if (altro) {
      tabStore.del(TERAPIA);
      segnaErrore("terapia", { grave: true, perche: altro });
      return dice("err", "Errore grave: questa pagina delle terapie è di un altro paziente — non ho scritto niente.", "errore");
    }
    const tab = form.querySelector('table[id^="TerapiaTable"]');
    terT("cerco", "la tabella table[id^=TerapiaTable] dell'episodio", { trovata: !!tab, suaDelEpisodio: !!tab && tab.id === "TerapiaTable" + j.ep });
    if (!tab || tab.id !== "TerapiaTable" + j.ep) { tabStore.del(TERAPIA); return dice("warn", "non riconosco la tabella delle terapie: non ho scritto niente.", "fermo"); }
    terapiaFormaT(form);
    terapiaLetturaT(form, j.fase === "apro" ? "la pagina appena aperta" : "la pagina tornata dopo la Conferma");
    let i = j.i || 0;
    if (j.fase !== "apro") {
      const c = j.confermata, resto = j.voci.length - i - 1;
      const restano = resto > 0 ? ` ${resto === 1 ? "L'ultimo farmaco non l'ho preparato" : `Gli ultimi ${resto} farmaci non li ho preparati`}.` : "";
      if (!c) { tabStore.del(TERAPIA); return dice("warn", `la pagina si è ricaricata senza Conferma: non riscrivo niente.${restano}`, "fermo"); }
      const salvate = righeTerapia(form).filter((r) => r.salvata);
      terT("controllo", `la Conferma di «${c.descr || "?"}»: le confermate erano ${c.salvate}, ora ${salvate.length}`, { fraLeConfermate: salvate.some((r) => ugualeTer(r.descr.value, c.descr)) });
      if (!(salvate.length > c.salvate && salvate.some((r) => ugualeTer(r.descr.value, c.descr)))) {
        tabStore.del(TERAPIA);
        return dice("warn", `non vedo «${c.descr || "la terapia"}» fra le terapie confermate: controlla la pagina.${restano}`, "fermo");
      }
      i++;
      if (i >= j.voci.length) { tabStore.del(TERAPIA); return dice("ok", j.voci.length === 1 ? "confermata." : `fatto: ${j.voci.length} terapie confermate.`, "confermate"); }
    }
    const g = { ...j, i, fase: "scrivo", confermata: null, ts: Date.now() };
    tabStore.set(TERAPIA, g);
    osservaScrittura();
    const v = g.voci[i], dove = `${g.voci.length > 1 ? `${i + 1} di ${g.voci.length} · ` : ""}${v.descr}`;
    terapiaDice("run", `scrivo ${dove}…`);
    terT("farmaco", `scrivo ${dove} nella riga nuova`);
    const r = await riempiTerapia(form, v, Date.now()).catch((e) => { terT("errore", "un errore inatteso nel riempire la riga", { messaggio: String(e && e.message || e).slice(0, 160) }); return { stop: "errore nel riempire la riga" }; });
    const ora = tabStore.get(TERAPIA, null);
    terT("riga", r.ok ? "riga scritta" : r.stop ? `fermato: ${r.stop}` : `a metà: ${r.perche || ""}`, { esito: r.ok ? "ok" : r.stop ? "stop" : "tocca al medico", perche: r.perche || "—", conta: r.conta || "—" });
    if (!ora || ora.id !== g.id || ora.fase !== "scrivo") { terT("controllo", "intanto il medico ha premuto Conferma o Chiudi: decide la pagina dopo"); return; }   // (Conferma o Chiudi premuti intanto: decide la pagina dopo)
    if (r.stop) { tabStore.del(TERAPIA); return dice("warn", `fermato su ${dove}: ${r.stop}.`, "fermo"); }
    segnaVoceTer(r, "pc");
    tabStore.set(TERAPIA, { ...ora, fase: "attesa", ts: Date.now() });
    const ultimo = g.voci.length - i - 1 <= 0;
    const frase = `${dove}: ${r.ok ? r.testo : r.tocca}.${g.voci.length - i - 1 > 0 ? " Dopo la Conferma preparo il successivo." : ""}`;
    dice(r.ok ? "ok" : "warn", `${terapiaChi(g.ep, g.nome)} — ${frase}`,
      // (l'ultimo farmaco, scritto o lasciato al medico: il giro della traccia finisce qui — la Conferma la vede il «dopo»)
      ultimo ? (r.ok ? "scritto: controlla e premi Conferma" : "tocca al medico") : null, `«chi è» — ${frase}`);
  }
  // ⧉ Copia il resoconto: la traccia del giro (aperta o l'ultima), negli appunti — già senza il paziente. Il tocco
  // cambia solo la scritta del bottone: la striscia (un errore rosso, un «tocca a te») resta com'è.
  async function terapiaCopiaResoconto(btn) {
    if (btn) btn.disabled = true;
    const r = await ask({ t: "tracciaTesto", tipo: "terapia" });
    const ok = !!(r && r.ok && r.testo) && await copiaTesto(r.testo);
    if (btn) {
      btn.textContent = ok ? "✓ Copiato" : "Resoconto non copiato";
      btn.title = ok ? "Il resoconto del giro è negli appunti: incollalo in una mail o in un messaggio (non ha dati del paziente)" : "Il resoconto non c'è, o gli appunti non l'hanno preso";
      if (!ok) btn.disabled = false;
    }
  }


