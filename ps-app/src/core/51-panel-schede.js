//@frammento 51-panel-schede.js — Panel (segue): le schede del menu — dimissioni (con «Apri SISS prescrizioni»), iPhone, consegne, etichetta, registrazioni, terapia.
    viewDimissioni() {
      const tutte = dimissioni();
      const chiavi = Object.keys(tutte);
      // I fogli rivisti stanno in cima, gli altri sotto una riga che lo dice:
      // così si vede a colpo d'occhio dove si è già messo mano.
      let stacco = false;
      const righe = chiavi.map((k) => {
        const d = tutte[k];
        let sep = "";
        if (!d.mio && !d.rivisto && !stacco && chiavi.some((x) => tutte[x].rivisto)) {
          stacco = true;
          sep = `<div class="dsep"><span>non ancora rivisti</span></div>`;
        }
        const n = d.testo.split("\n").filter((r) => r.trim()).length;
        const segno = d.mio ? `<span class="dtuo" title="Un foglio scritto da te">tuo</span>`
          : d.aggiornato ? `<span class="dmod agg" title="L'originale è cambiato dopo la tua modifica">⟳</span>`
          : d.modificato ? `<span class="dmod" title="Testo modificato da te">•</span>` : "";
        return `${sep}
        <div class="drow">
          <button class="dcopia" data-dcopy="${esc(k)}" title="Copia negli appunti il foglio «${esc(d.nome)}»"
                  aria-label="Copia il foglio ${esc(d.nome)}">
            <span class="dnome">${esc(d.nome)}${segno}</span>
            <span class="dmeta">${n} righe</span><span class="dico">⧉</span>
          </button>
          <button class="dbtn" data-dedit="${esc(k)}" title="Modifica il testo di «${esc(d.nome)}»"
                  aria-label="Modifica il foglio ${esc(d.nome)}">✎</button>
        </div>`;
      }).join("");
      // sotto i fogli i moduli di consenso (la stessa riga), e le deleghe per il
      // ritiro, che si danno a chi va a casa: sempre aperte, in un riquadro loro
      // (un altro sfondo), così non si confondono coi consensi da firmare
      const consensi = CONSENSI.filter((c) => !c.gruppo), ritiro = CONSENSI.filter((c) => c.gruppo === "ritiro");
      return `
        ${this.icdHtml()}
        ${this.apertiHtml()}
        ${this.ricettaPossibile() ? this.ricettaHtml() : ""}
        <div class="sec">
          <div class="lbl">Fogli di dimissione (${chiavi.length})</div>
          <div class="dlist">${righe}
            <button type="button" class="dnuovo" id="dimnuovo" title="Scrivi un foglio tuo: resta in cima all'elenco, su questo computer"><span class="dplus" aria-hidden="true">+</span>Nuovo foglio di dimissione</button>
          </div>
          <div class="dfile"><button type="button" class="mini" id="dimexport" title="Salva i tuoi testi in un file JSON (e negli appunti): per un altro PC, o una copia">${icoIn("esporta", 13)}Esporta i fogli</button><button type="button" class="mini" id="dimimport" title="Rimetti i testi di un JSON esportato (o salvato da dimissioni.html)">${icoIn("importa", 13)}Importa i fogli…</button></div>
        </div>
        <div class="sec consensi">
          <div class="lbl" title="${esc(this.notaModuli())}">Moduli di consenso (${consensi.length})</div>
          <div class="mlist">${consensi.map((c) => this.rigaModulo(c)).join("")}</div>
        </div>
        ${ritiro.length ? `
        <div class="sec ritiro" id="ritiro">
          <div class="lbl" title="${esc(this.notaModuli())}">Moduli per il ritiro (${ritiro.length})</div>
          <div class="mlist">${ritiro.map((c) => this.rigaModulo(c)).join("")}</div>
        </div>` : ""}`;
    }

    // The editor keeps a draft in tabStore at every keystroke: the EHR retitles
    // the page (which re-renders the panel) and reloads it under the doctor's
    // hands, and a rewritten sheet must never die to something he did not do.
    dimDraftKey(k) { return "dimdraft." + k; }
    viewDimTesto() {
      const k = this.viewId;
      // un foglio nuovo non è ancora nell'elenco: nasce vuoto, nome compreso
      const nuovo = k === DIM_NUOVO;
      const d = nuovo ? { nome: "", testo: "", mio: true, nuovo: true } : dimissioni()[k];
      if (!d) return `<div class="hint">Testo non disponibile.</div>`;
      const bozza = tabStore.get(this.dimDraftKey(k), null);
      const testo = bozza && typeof bozza.testo === "string" ? bozza.testo : d.testo;
      const nome = bozza && typeof bozza.nome === "string" ? bozza.nome : d.nome;
      const bottoni = `
            <button class="mini" id="dimcopy" title="Copia questo testo senza salvarlo">⧉ Copia</button>
            <button class="mini" id="dimsave" title="${nuovo ? "Aggiungi questo foglio ai tuoi" : "Tieni questo testo per le prossime dimissioni"}">✓ Salva</button>
            ${d.modificato && !nuovo ? `<button class="mini${this.armatoDi("dimreset:" + this.viewId) ? " armato" : ""}" id="dimreset" title="${d.mio ? "Elimina questo foglio" : "Butta le tue modifiche e riprendi l'originale"}">${this.armatoDi("dimreset:" + this.viewId) ? (d.mio ? DIM_VIA_ARMATO : EO_RESET_ARMATO) : d.mio ? "✕ Elimina" : "↺ Originale"}</button>` : ""}`;
      // i fogli tuoi si possono anche rinominare; quelli del pannello no
      const testa = d.mio
        ? `<div class="dhd"><input class="dtit" id="dimnome" type="text" maxlength="60" value="${esc(nome)}" spellcheck="false" autocomplete="off"
             placeholder="Nome del foglio — es. Lombalgia acuta" aria-label="Nome del foglio">${bottoni}</div>`
        : `<div class="lbl">${esc(d.nome)}${bottoni}</div>`;
      return `
        <div class="sec">
          ${testa}
          ${d.aggiornato ? `<div class="banner warn">L'originale è cambiato dopo la tua modifica: ↺ Originale per la versione nuova.</div>` : ""}
          ${!nuovo && (testo !== d.testo || nome !== d.nome) ? `<div class="banner ok">Bozza non salvata.</div>` : ""}
          <textarea class="dedit" id="dimarea" spellcheck="false" aria-label="Testo del foglio ${esc(nome || "nuovo")}"
            placeholder="Terapia, controlli, quando tornare">${esc(testo)}</textarea>
          <div class="hint">Niente dati del paziente: è un modello.</div>
        </div>`;
    }

    // ⋯ → iPhone: la pagina «iPhone» dell'estensione (ponte.html: il QR, il
    // codice, Associa, Revoca, Prova la rete) dentro il pannello, in una
    // cornice. Una cornice e non un disegno del pannello: la pagina del
    // gestionale può leggere l'ombra del pannello (è aperta), non una cornice
    // dell'estensione — e il QR porta la chiave dell'associazione. Se la
    // cornice non si apre (una pagina fuori dalle origini del gestionale, un
    // blocco), la pagina va in una scheda come prima, e il pannello lo dice.
    viewIphone() {
      if (!this._ponteNo) return `<div class="ponteslot" id="ponteslot"></div>`;
      return `<div class="sec ponteno">
        <div class="banner warn"><b>Qui la pagina dell'iPhone non si apre nel pannello</b>${this._ponteNo === "scheda"
          ? "L'ho aperta in una scheda sua, accanto a questa." : this._ponteNo === "apro" ? "La apro in una scheda sua…"
          : "E nemmeno in una scheda: ricarica la pagina e riprova."}</div>
        <button class="btn ghost" id="ponteapri">Aprila in una scheda</button></div>`;
    }
    ponteCornice() {
      if (this._ponte) return this._ponte;
      const f = document.createElement("iframe");
      f.id = "pontecornice";
      f.title = "Il pannello sull'iPhone";
      const c = this._ponte = { f, pronto: false, timer: 0 };
      // la pagina dice «pronto» appena parte; caricata senza dirlo (bloccata, una pagina d'errore) o mai caricata: in una scheda
      const aspetta = (ms) => { clearTimeout(c.timer); c.timer = setTimeout(() => { if (this._ponte === c && !c.pronto) this.ponteInScheda(); }, ms); };
      f.addEventListener("load", () => { if (!c.pronto) aspetta(1500); });
      aspetta(8000);
      if (!this._ponteAscolta) {
        this._ponteAscolta = true;
        let mia = "";
        try { mia = new URL(chrome.runtime.getURL("")).origin; } catch { /* estensione ricaricata */ }
        // solo la nostra cornice (la pagina non può fingersi lei), e solo due parole: nessun dato passa di qui
        window.addEventListener("message", (e) => {
          const p = this._ponte;
          if (!p || !mia || e.origin !== mia || e.source !== p.f.contentWindow || !e.data) return;
          if (e.data.psassistPonte === "pronto") { p.pronto = true; clearTimeout(p.timer); }
          else if (e.data.psassistPonte === "esc" && !this.collapsed) this.riduci();
        });
      }
      try { f.src = chrome.runtime.getURL("ponte.html") + (this._ponteDove || ""); this._ponteDove = ""; } catch { aspetta(0); }
      return c;
    }
    // Il ridisegno rifà l'ombra da capo: la cornice si mette da parte prima
    // (nell'host, fuori dall'ombra: c'è ma non si vede) e torna al suo posto
    // dopo; ridotto il pannello, aspetta lì. moveBefore la sposta senza
    // ricaricarla (il QR resta davanti); dove non c'è, si ricarica.
    ponteParcheggia() {
      const f = this._ponte && this._ponte.f;
      if (!f || !f.isConnected || f.parentNode === this.host || typeof this.host.moveBefore !== "function") return;
      try { this.host.moveBefore(f, null); } catch { /* si ricaricherà */ }
    }
    ponteRimetti() {
      const posto = this.root.querySelector("#ponteslot");
      if (!posto) { if (this.view !== "iphone" || this._ponteNo) this.ponteChiudi(); return; }
      const f = this.ponteCornice().f;
      if (f.parentNode === posto) return;
      if (f.isConnected && typeof posto.moveBefore === "function") { try { posto.moveBefore(f, null); return; } catch { /* sotto */ } }
      posto.append(f);
    }
    ponteChiudi() {
      const c = this._ponte;
      if (!c) return;
      this._ponte = null;
      clearTimeout(c.timer);
      c.f.remove();
    }
    async ponteInScheda() {
      this.ponteChiudi();
      this._ponteNo = "apro";
      if (this.view === "iphone") this.render();
      const r = await ask({ t: "ponteApri" });
      this._ponteNo = r && r.ok ? "scheda" : "no";
      if (this.view === "iphone") this.render();
    }

    // ⋯ → Consegne: al cambio turno, una riga per paziente nell'ordine del
    // tabellone — il posto, COGNOME N. ed età, da quanto è in PS, quello che
    // aspetta (Lab · ECG · RX col tempo, come la riga corta del tabellone), le
    // cose da fare aperte. Solo quello che il tabellone sa già: niente da
    // leggere, niente di salvato. «Copia» dà le stesse righe in testo,
    // «Stampa» le manda al dialogo di stampa: solo al tocco, portano dei nomi.
    consegne(ora = Date.now()) {
      const m = this.pazModello();
      return inOrdineTabellone(m).filter(({ i }) => !i.prec).map(({ i }) => {
        const { p } = i, st = statoEsami(statoDi(p.ep), ora), aspetta = inAttesa(st, ora);
        const eta = Number.isInteger(p.eta) ? p.eta : String(p.pk || "").startsWith("cf:") ? etaDaCf(p.pk.slice(3)) : null;
        const df = dfAperte(p.ep, m.df).map((x) => (x.t != null ? `${hhmm(x.t)} ${x.testo}` : x.testo));
        // (una lettura vecchia lo dice: l'attesa è contata da allora)
        const parti = [this.nomePosto(m, i), `${i.breve}${i.coda}${eta != null ? ` ${eta}` : ""}`, p.arrivo ? `in PS ${attesaTesto(minDa(p.arrivo, ora))}` : "",
          aspetta.length ? `Aperti: ${aspetta.map((x) => `${x.nome}${x.tempo ? " " + x.tempo : ""}`).join(", ")}${st.vecchio ? ` (letto ${hhmm(st.letto)})` : ""}` : "",
          df.length ? `Da fare: ${df.join("; ")}` : ""];
        return { parti, chi: 1, testo: parti.filter(Boolean).join(" · ") };
      });
    }
    // ⋯ → Etichetta: poche righe scritte dal medico, sull'etichettatrice di
    // questo PC e/o in Infermeria (la stazione collegata). L'anteprima e il PDF
    // li fa l'estensione dalla stessa impaginazione (etichetta.js): l'anteprima
    // è alla misura vera, e il PDF è lei. «Stampa» manda, «Annulla» no. Un
    // numero (rid) per stampa: rimandata (la risposta persa), non stampa due
    // volte. Il testo resta solo qui, finché la schermata è aperta.
    apriEtichetta() {
      if (!this._eti) this._eti = { testo: "", copie: 1, dest: "", ant: null, occ: false, esito: null, rid: "" };
      this.setView("etichetta");
      this.etiAnteprima();
    }
    etiAnteprima() {
      const e = this._eti;
      if (!e) return;
      const testo = e.testo, n = (e.nAnt = (e.nAnt || 0) + 1);
      ask({ t: "etichettaAnteprima", testo }).then((r) => {
        if (this._eti !== e || e.nAnt !== n || e.testo !== testo) return;   // (per un testo che non c'è più: via)
        e.ant = r && (r.ok || r.errore) ? r : { ok: false, errore: "PS Assist non risponde: ricarica la pagina" };
        const d = (r && r.dove) || {};
        if (!e.dest || (e.dest !== "stazione" && !d.qui) || (e.dest !== "qui" && !d.stazione)) e.dest = this.etiDestIniziale(d);
        if (this.view !== "etichetta") return;
        // (mentre si scrive: solo l'anteprima e Stampa, il campo non si ridisegna)
        const box = this.root.getElementById("etiant");
        if (box && this.root.activeElement && this.root.activeElement.id === "etitesto") {
          box.innerHTML = this.etiAntHtml();
          const b = this.root.getElementById("etistampa");
          if (b) b.disabled = !this.etiPronta();
        } else this.render();
      });
    }
    // la sua partenza: dove stampa già il resto (la scelta della stampantina), se lì c'è una stampante; se no la prima che c'è
    etiDestIniziale(d) { const g = this.stampaDove(); return d[g] ? g : d.qui ? "qui" : d.stazione ? "stazione" : ""; }
    etiPronta() { const e = this._eti; return !!(e && e.ant && e.ant.ok && e.dest && !e.occ); }
    etiAntHtml() {
      const e = this._eti, a = e && e.ant;
      if (!a) return `<small>Preparo l'anteprima…</small>`;
      if (!a.ok) return `<div class="etierr" role="alert">${esc(a.errore || "Anteprima non disponibile")}</div>`;
      const mm = (pt) => Math.round(pt * 25.4 / 72);
      return `${a.svg}<small>${mm(a.misura[0])}×${mm(a.misura[1])} mm · ${a.righe} ${a.righe === 1 ? "riga" : "righe"} · corpo ${String(a.corpo).replace(".", ",")} pt · così esce</small>`;
    }
    viewEtichetta() {
      const e = this._eti || (this._eti = { testo: "", copie: 1, dest: "", ant: null, occ: false, esito: null, rid: "" });
      const d = (e.ant && e.ant.dove) || {};
      // (3.98.5) il posto, poi il foglio, poi la stampante col nome che il medico le ha dato: «Questo PC · Etichette: Sala rossa etichette (Zebra ZD421)»
      const dove = [d.qui ? ["qui", `Questo PC · Etichette: ${d.quiNome || d.qui}`] : null, d.stazione ? ["stazione", d.staStampante ? `${d.stazione} · Etichette: ${d.staStampante}` : d.stazione] : null, d.qui && d.stazione ? ["entrambi", "Tutt'e due"] : null].filter(Boolean);
      const x = e.esito;
      return `
        <div class="sec eti">
          <div class="lbl">Testo · al massimo 4 righe da 32 caratteri</div>
          <textarea id="etitesto" rows="4" maxlength="200" spellcheck="false" autocomplete="off" placeholder="Scrivi qui: ogni riga va a capo così">${esc(e.testo)}</textarea>
          <div class="etiant" id="etiant" aria-live="polite">${this.etiAntHtml()}</div>
          <div class="etirow"><label for="eticopie">Copie</label><input id="eticopie" type="number" min="1" max="10" step="1" value="${e.copie}">
            ${dove.length ? `<span>Su</span>${dove.map(([k, t]) => `<button type="button" class="mini${e.dest === k ? " on" : ""}" data-etidove="${k}" aria-pressed="${e.dest === k}">${esc(t)}</button>`).join("")}`
              : e.ant ? `<span class="etierr">Nessuna etichettatrice: impostala in ⋯ → Impostazioni, o collega una stazione di stampa</span>` : ""}</div>
          <div class="etiaz"><button class="btn primary" id="etistampa"${this.etiPronta() ? "" : " disabled"}>${e.occ ? "Stampo…" : "Stampa"}</button><button class="btn" id="etiannulla">Annulla</button></div>
          ${x ? `<div class="ricstato ${esc(x.tono === "run" ? "" : x.tono)}" id="etiesito" role="status"><b>${esc(x.titolo)}</b>${x.testo ? ` · ${esc(x.testo)}` : ""}</div>` : ""}
        </div>`;
    }
    legaEtichetta($) {
      const e = this._eti;
      if (!e) return;
      const t = $("#etitesto");
      if (t) {
        t.addEventListener("input", () => {
          e.testo = t.value; e.sel = [t.selectionStart, t.selectionEnd]; e.rid = ""; e.esito = null;
          clearTimeout(this._etiT); this._etiT = setTimeout(() => this.etiAnteprima(), CERCA_PAUSA_MS);   // (la chiede al PC: dopo la pausa)
        });
        t.addEventListener("focus", () => { e.fuoco = true; });
        // (un ridisegno toglie il campo e lo rimette, col cursore: lì il fuoco non si è perso)
        t.addEventListener("blur", () => setTimeout(() => { e.fuoco = !!(this.root.activeElement && this.root.activeElement.id === "etitesto"); }, 0));
        if (e.fuoco) { t.focus(); if (e.sel) try { t.setSelectionRange(e.sel[0], e.sel[1]); } catch { /* ignore */ } }
      }
      $("#eticopie")?.addEventListener("change", (ev) => {
        const n = Math.trunc(Number(ev.target.value));
        e.copie = n >= 1 && n <= 10 ? n : Math.min(10, Math.max(1, n || 1)); e.rid = "";
        this.render();
      });
      for (const b of this.root.querySelectorAll("[data-etidove]")) b.addEventListener("click", () => { e.dest = b.dataset.etidove; e.rid = ""; this.render(); });
      $("#etiannulla")?.addEventListener("click", () => { this._eti = null; this.tornaDaVista(); });
      $("#etistampa")?.addEventListener("click", () => this.etiStampa());
    }
    async etiStampa() {
      const e = this._eti;
      if (!this.etiPronta()) return;
      // (un numero per stampa: lo stesso se la risposta di prima si era persa — il PC non la rifà)
      if (!e.rid) e.rid = "et" + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
      e.occ = true; e.esito = { tono: "run", titolo: e.dest === "stazione" ? `Stampo in ${(e.ant.dove || {}).stazione || "Infermeria"}…` : "Stampo…", testo: "" };
      this.render();
      const r = await ask({ t: "etichettaStampa", testo: e.testo, copie: e.copie, dest: e.dest, rid: e.rid, misura: e.ant.misura, ...((e.ant.dove || {}).staId ? { sta: e.ant.dove.staId } : {}) });
      e.occ = false;
      if (this._eti !== e) return;
      if (r.perso) e.esito = { tono: "warn", titolo: "Non so se è stampata", testo: "guarda la stampante; Stampa di nuovo non la rifà se è già partita" };
      else if (!r.ok) { e.esito = { tono: "err", titolo: r.errore || "Etichetta NON stampata", testo: "" }; e.rid = ""; if (r.misura) this.etiAnteprima(); }
      else {
        e.esito = r.dati;
        if (!r.gia && r.nota) this.log(`${now()}  ${r.nota}`);
        e.rid = "";   // (finita: un altro Stampa è un'altra etichetta)
      }
      this.render();
    }
    viewConsegne() {
      const righe = this.consegne();
      if (!righe.length) return `<div class="sec"><div class="hint">Nessun paziente nel tabellone.</div></div>`;
      return `
        <div class="sec consegne">
          <div class="lbl">Pazienti (${righe.length})<button class="mini" id="conscopia" title="Le stesse righe, in testo, negli appunti">⧉ Copia</button><button class="mini" id="consstampa" title="Queste righe al dialogo di stampa">Stampa</button></div>
          <div class="conslist">${righe.map((r) => `<div class="consr">${r.parti.map((x, k) => (!x ? "" : k === r.chi ? `<b>${esc(x)}</b>` : esc(x))).filter(Boolean).join(" · ")}</div>`).join("")}</div>
        </div>`;
    }

    // In cima alle Dimissioni, la diagnosi ICD-10 (78-diagnosi.js): la casella e il suo elenco. L'elenco si rifà a
    // ogni tasto SENZA ridisegnare il pannello (icdAggiorna); un tocco su una riga copia il codice.
    icdHtml() {
      return `<div class="sec icd">
          <input id="icdq" class="icdq" type="text" autocomplete="off" spellcheck="false" value="${esc(this._icdQ || "")}"
            placeholder="Diagnosi ICD-10… parole in qualsiasi ordine, o il codice" aria-label="Cerca una diagnosi ICD-10"
            title="Più parole, in qualsiasi ordine (testo, inclusioni) o il codice anche senza punto. ↑↓ scorre, Invio copia il codice, Esc svuota.">
          <div class="icdris" id="icdris">${this.icdRisHtml()}</div>
        </div>`;
    }
    icdRisHtml() {
      const q = this._icdQ || "", tue = store.get(DIAG_TUE, {}) || {};
      const sel = this._icdSel || 0;
      // sulla pagina di dimissione: un bottone per casella del codice («Princ.», «Sec.», o «1ª»), che scrive lì anche se è piena
      const cas = diagCaselleDom();
      const bottoni = (i, codice) => cas.map((c, k) => `<button type="button" class="icdcas" data-icdcas="${i}" data-cas="${k}" aria-label="${esc(`Scrivi ${codice} in ${c.etichetta}`)}"
        title="${esc(`Scrivi ${codice} in «${c.etichetta}» (se c'è già un codice, lo sostituisce)`)}">${esc(diagSigla(c.etichetta, c.n))}</button>`).join("");
      const tocco = (c) => (cas.length ? `Copia ${c} e scrivilo nella prima casella vuota` : `Copia ${c}`);
      const riga = (x, i, { parole = [], inc = [], sopra = [], tua = false, via = false, etichetta = "" } = {}) => `
        <div class="icdr${i === sel ? " sel" : ""}${tua ? " tua" : ""}">
          <button type="button" class="icdc" data-icdi="${i}" title="${esc(tocco(x.c))}">
            <b class="icdcod">${esc(x.c)}</b><span class="icdt">${icdEvidenzia(x.t, parole)}</span>${
            etichetta ? `<span class="icdseg${/^fino/.test(etichetta) ? " fino" : ""}">${esc(etichetta)}</span>` : ""}${
            x.i9 ? `<span class="icd9">ICD-9 ${esc(icdNove(x.i9))}</span>` : ""}${
            inc.length ? `<span class="icdinc">${inc.map((r) => icdEvidenzia(r, parole)).join("<br>")}</span>` : ""}${
            sopra.length ? `<span class="icdinc"><i>dal livello sopra:</i> ${sopra.map((r) => icdEvidenzia(r, parole)).join("<br>")}</span>` : ""}
          </button>
          ${bottoni(i, x.c)}<button type="button" class="icdtx" data-icdtesto="${i}" title="Copia codice e testo (solo negli appunti)">+ testo</button>${
          via ? `<button type="button" class="icdvia" data-icdvia="${esc(x.c)}" title="Togli dalle tue" aria-label="Togli ${esc(x.c)} dalle tue">✕</button>` : ""}
        </div>`;
      // (sulla pagina di dimissione, sopra l'elenco: dove va un tocco)
      const dove = cas.length ? `<div class="icddove">Tocca una voce: va nella prima casella vuota</div>` : "";
      if (!diagParole(q).length) {
        const l = diagChip(tue);
        this._icdRighe = l.map((v) => ({ c: v.c, t: v.d }));
        return l.length ? `${dove}<div class="icdtit">Le tue</div>${l.map((v, i) => riga({ c: v.c, t: v.d }, i, { via: true })).join("")}` : "";
      }
      this._icdRighe = [];
      if (!this._icd) {
        if (this._icdStato !== "assente") this.icdCarica();
        return `<div class="hint">${this._icdStato === "assente" ? ICD_MANCA : "Carico il catalogo ICD-10…"}</div>`;
      }
      // (3.98.6) la ricerca si fa dopo la pausa, una volta per testo: le frecce e i ridisegni rifanno solo l'elenco
      const c = this._icdCache;
      const r = c && c.q === q && c.cat === this._icd ? c.r : (this._icdCache = { q, cat: this._icd, r: icdCerca(this._icd, q, tue) }).r;
      this._icdRighe = r.righe.map(({ k }) => ({ c: this._icd.voci[k].c, t: this._icd.voci[k].t }));
      if (!r.totale) return `<div class="hint">${ICD_NESSUNA}</div>`;
      const I = this._icd;
      return dove + r.righe.map(({ k, inc, sopra, tua, etichetta }, i) => riga(I.voci[k], i, { parole: r.parole, inc, sopra, tua, etichetta })).join("")
        + (r.totale > r.righe.length ? `<div class="hint icdaltre">altre ${r.totale - r.righe.length}: aggiungi una parola</div>` : "")
        // la citazione breve e la licenza; il testo intero delle due citazioni nel title
        + `<div class="icdfonte" title="${esc([...I.citazioni, I.licenzaUrl].filter(Boolean).join("\n\n"))}">${esc(`${I.nome}, versione ${I.versione}`)} · Ministero della Salute e Regione Autonoma Friuli-Venezia Giulia${I.licenza ? ` · ${esc(I.licenza)}` : ""}</div>`;
    }
    icdCarica() {
      if (this._icdStato === "carica") return;
      this._icdStato = "carica";
      icd10Carica().then((p) => { this._icd = p; this._icdStato = p ? "ok" : "assente"; this.icdAggiorna(); });
    }
    icdAggiorna() {
      const el = this.root.querySelector("#icdris");
      if (!el) return;
      el.innerHTML = this.icdRisHtml();
      el.querySelector(".icdr.sel")?.scrollIntoView({ block: "nearest" });
    }
    // Un tocco su una voce: copia il codice e, sulla pagina di dimissione (le caselle DIAGNOSI_n ci sono), lo
    // scrive anche nella prima casella vuota — o in quella del suo bottone «1ª»/«2ª» (`scelta`), anche se piena.
    // «+ testo» (conTesto) copia e basta. Il pannello si riduce come dopo ogni copia; la pill dice dov'è finito.
    async icdCopia(i, conTesto, scelta = -1) {
      const x = (this._icdRighe || [])[i];
      if (!x) return;
      const ok = await copiaTesto(conTesto ? `${x.c} ${x.t}` : x.c);
      const b = this.root.querySelector(`[data-icdi="${i}"]`);
      let avviso = "", scritto = false;
      if (!conTesto) {
        const caselle = diagCaselleDom();
        if (caselle.length) {
          const k = diagDove(caselle, scelta);
          if (k < 0) avviso = diagDetto(x.c, null, { piene: true });
          else {
            const r = diagScriviCasella(caselle[k].el, x.c);
            scritto = r.ok;
            avviso = diagDetto(x.c, caselle[k], { prima: r.prima, ok: r.ok });
            // nel Registro: il nome del campo e il codice, nient'altro
            this.log(`${now()} — diagnosi: ${caselle[k].name} ${r.ok ? "←" : "non scritto:"} ${x.c}`);
          }
        }
      }
      if (ok || scritto) {
        if (ok) diagCopiata(x.c, x.t);
        this._icdCache = null;   // («Le tue» sono cambiate)
        b?.closest(".icdr")?.classList.add("fatto");   // «✓ copiato» sulla riga, finché il pannello si riduce
        if (b && avviso) b.title = avviso;
        // riaperto, la casella è vuota e mostra «Le tue»: pronta per un'altra diagnosi
        this._icdQ = ""; this._icdSel = 0;
      } else if (b) b.title = "Non copiato: riprova";
      this.dopoCopia(ok || scritto, avviso ? { avviso, fuoco: false, ms: 8000 } : {});
    }
    legaIcd($) {
      const q = $("#icdq");
      if (!q) return;
      q.addEventListener("focus", () => { this._icdFocus = true; if (!this._icd && this._icdStato !== "assente") this.icdCarica(); });
      q.addEventListener("blur", () => { if (!this._staccando) this._icdFocus = false; });
      // (3.98.6) un tasto: il testo e «Cerco…» sopra l'elenco; la ricerca nel catalogo (migliaia di voci) mezzo
      // secondo dopo l'ultimo tasto, e una per testo. A casella vuota «Le tue» subito (sono poche).
      const cerca = (q._cerca = dopoPausa((vale) => { if (vale() && q.isConnected) this.icdAggiorna(); }));
      q.addEventListener("input", () => {
        this._icdQ = q.value; this._icdSel = 0;
        if (!diagParole(q.value).length) { cerca.annulla(); this.icdAggiorna(); return; }
        this.acCerco(this.root.querySelector("#icdris"));
        cerca();
      });
      q.addEventListener("keydown", (e) => {
        // (Invio o una freccia prima della pausa: la ricerca adesso, sul testo scritto — mai la voce di un testo vecchio)
        if ((e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter") && cerca.inAttesa()) cerca.ora();
        const n = (this._icdRighe || []).length;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          if (!n) return;
          e.preventDefault();
          this._icdSel = ((this._icdSel || 0) + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
          this.icdAggiorna();
        } else if (e.key === "Enter") {
          e.preventDefault();
          if (n) this.icdCopia(Math.min(this._icdSel || 0, n - 1), false);
        } else if (e.key === "Escape") {
          // piena: Esc la svuota; vuota: Esc fa quello che fa sul pannello (lo riduce alla pill)
          e.preventDefault(); e.stopPropagation();
          cerca.annulla();
          if (!q.value) { this.riduci(); return; }
          q.value = this._icdQ = ""; this._icdSel = 0; this.icdAggiorna();
        }
      });
      $("#icdris")?.addEventListener("click", (e) => {
        const v = e.target.closest?.("[data-icdvia]"), c = e.target.closest?.("[data-icdi]"), t = e.target.closest?.("[data-icdtesto]"), k = e.target.closest?.("[data-icdcas]");
        if (k) this.icdCopia(Number(k.getAttribute("data-icdcas")), false, Number(k.getAttribute("data-cas")));
        else if (v) {
          const tue = { ...(store.get(DIAG_TUE, {}) || {}) };
          delete tue[v.getAttribute("data-icdvia")];
          store.set(DIAG_TUE, tue);
          this._icdCache = null;
          this.icdAggiorna();
        } else if (t) this.icdCopia(Number(t.getAttribute("data-icdtesto")), true);
        else if (c) this.icdCopia(Number(c.getAttribute("data-icdi")), false);
      });
      // il fuoco: alla casella se l'aveva prima del ridisegno, o quando le Dimissioni si aprono sulla pagina di
      // dimissione del gestionale (pageType «vista»); e solo se è libero (mai tolto a un campo della pagina)
      if ((this._icdFocus || (!this._icdVisto && this.pageType === "vista")) && this.fuocoLibero()) {
        q.focus({ preventScroll: true });
        q.setSelectionRange(q.value.length, q.value.length);
      }
      this._icdVisto = true;
    }

    // ⋯ → Diagnosi: quante volte ogni diagnosi è stata copiata dalla casella in cima alle Dimissioni
    // (78-diagnosi.js): oggi, 7 giorni, 30 giorni. Solo codici e conteggi di questo PC, niente pazienti.
    diagN() { return Object.keys(store.get(DIAG_GIORNI, {}) || {}).length; }
    viewDiagnosi() {
      const g = store.get(DIAG_GIORNI, {}) || {}, ora = Date.now();
      const sez = DIAG_PERIODI.map(([nome, n]) => {
        const l = diagConta(g, ora, n), tot = l.reduce((s, x) => s + x.n, 0);
        return `<div class="lbl">${esc(nome)} (${tot})${n === 1 ? `<button class="mini" id="diagcopia" title="Oggi, 7 e 30 giorni, in testo, negli appunti">⧉ Copia</button>` : ""}</div>
          ${l.length ? `<div class="diaglist">${l.map((x) => `<div class="diagr"><span class="diagn">${x.n}</span><b>${esc(x.c)}</b><span class="diagd">${esc(x.d)}</span></div>`).join("")}</div>`
            : `<div class="hint diagvuoto">Nessuna.</div>`}`;
      }).join("");
      return `<div class="sec diagnosi">${sez}
        <div class="hint">Conta le diagnosi copiate da qui (la casella in cima alle Dimissioni), non quelle salvate nella dimissione: una diagnosi copiata due volte conta due. Solo su questo PC, solo il codice: nessun paziente. Tenute 400 giorni.</div>
      </div>`;
    }

    // ⋯ → Registrazioni (registra.js nel service worker). In testa la
    // registrazione a mano (Registra / Ferma e salva: anonimizzata e salvata
    // QUI, nell'estensione — nessuna scheda, nessuno scarico), poi la
    // registrazione automatica (gli ultimi 3 minuti, salvati da soli quando un
    // ordine finisce male), poi gli zip salvati: quando, quanto, a mano o
    // automatica e perché, il controllo; per ognuno il riepilogo, «Scarica sul
    // PC» e «Cancella» (due tocchi). Gli stessi zip li vede e scarica l'iPhone.
    // Niente pazienti: solo i nomi degli zip e i loro numeri.
    apriRegistrazioni() { this.setView("registrazioni"); if (hasExt()) this.caricaRegistrazioni(); }
    caricaRegistrazioni() {
      if (this._regCarica) { this._regDiNuovo = true; return; }
      this._regCarica = ask({ t: "registraLista" }).then((r) => {
        this._regCarica = null;
        if (r && r.ok) { this.regLista = r; this.reg = r.stato || null; }
        else if (!this.regLista) this.regLista = { ok: false };
        if (this._regDiNuovo) { this._regDiNuovo = false; return this.caricaRegistrazioni(); }
        if (this.view === "registrazioni" && !this.root.activeElement?.matches?.("textarea, input:not([type=checkbox])")) this.render();
      });
    }
    viewRegistrazioni() {
      // in fondo, chiuso, il Registro delle operazioni di questa scheda (⧉ Copia, senza il quesito); senza
      // l'estensione (il preferito) c'è solo lui, aperto
      const copiaTit = hasExt() && !TABELLONE
        ? "Copia il registro negli appunti, pseudonimizzato come le registrazioni: nomi, codici fiscali, date e numeri dei casi diventano finti, il quesito viene omesso. Il resto resta: rileggilo prima di mandarlo."
        : "Copia il registro negli appunti: i nomi dei pazienti che il pannello conosce e i codici fiscali vengono tolti, il quesito viene omesso. Il resto resta com'è: rileggilo prima di mandarlo.";
      const registro = `<details class="sec reg" id="registro"${this.registroAperto || !hasExt() ? " open" : ""}><summary>Registro <button class="mini" id="copylog" title="${esc(copiaTit)}">⧉ Copia</button></summary><div class="log" aria-live="polite">${esc(this.logLines.join("\n"))}</div></details>`;
      if (!hasExt()) return registro;
      const L = this.regLista;
      if (!L) { this.caricaRegistrazioni(); return `<div class="sec"><div class="hint">Leggo le registrazioni…</div></div>${registro}`; }
      if (!L.ok) return `<div class="sec"><div class="hint">PS Assist non risponde: ricarica la pagina e riprova.</div></div>${registro}`;
      const r = this.reg, occ = this.regOcc || "";
      const kb = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
      const giorno = (ts) => { const d = new Date(ts); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`; };
      const min = Math.round((L.finestra || 180000) / 60000);
      let testa;
      if (r && r.stato === "rec" && Date.now() < r.scade) {
        testa = `<div class="tnow regnow"><span class="recchip">● REC</span><span class="tlab">dalle ${esc(hhmm(r.inizio))} · si ferma e si salva da sola alle ${esc(hhmm(r.scade))}</span>
          <button class="btn primary" id="regferma"${occ ? " disabled" : ""}>${occ === "ferma" ? "Salvo…" : "Ferma e salva"}</button></div>`;
      } else if ((r && r.salvo && Date.now() - r.salvo < 5 * 60e3) || occ === "ferma" || occ === "salva") {
        testa = `<div class="tnow regnow"><span class="tlab">Salvo la registrazione: anonimizzo e controllo, qui su questo PC…</span></div>`;
      } else if (r && r.stato === "fermo") {
        const armata = this.armatoDi("reg:grezzo");
        testa = `<div class="regko" role="alert">Registrazione ferma ma non salvata${r.errore ? `: ${esc(r.errore)}` : ""}.</div>
          <button class="btn primary" id="regsalva">Salva di nuovo</button><button class="btn ghost${armata ? " armato" : ""}" id="regbutta">${armata ? "La cancello? Tocca di nuovo" : "Cancellala da questo PC"}</button>`;
      } else {
        testa = `<button class="btn ghost" id="regvia"><span class="recpt" aria-hidden="true">●</span> Registra</button>
          <div class="hint">Le pagine, le richieste e i PDF di questa sessione, per al più 60 minuti. «Ferma e salva» la anonimizza e la salva qui, nell'estensione: la vedi qui sotto e dall'iPhone.</div>`;
      }
      const auto = L.auto !== false;
      const righe = (L.lista || []).map((z) => {
        const armata = this.armatoDi("reg:" + z.id), aperta = this.regRiep === z.id, scarica = occ === "pc:" + z.id;
        return `<div class="regrow" data-zip="${esc(z.id)}">
          <div class="rr1"><b>${esc(giorno(z.quando || z.ts))} ${esc(hhmm(z.quando || z.ts))}</b><span class="regtag${z.motivo === "auto" ? " auto" : ""}">${z.motivo === "auto" ? "automatica" : "a mano"}</span><span class="rkb">${esc(kb(z.byte))}</span></div>
          ${z.motivo === "auto" && z.errore ? `<div class="rr2">${esc(z.errore)}</div>` : ""}
          <div class="rr3"><span class="${z.controllo ? "rok" : "rko"}">${z.controllo ? "controllo superato" : `restano ${z.punti} dati da controllare`}</span> · ${esc(z.nome)}</div>
          <div class="rr4"><button class="mini" data-regriep="${esc(z.id)}" aria-expanded="${aperta}">Riepilogo</button><button class="mini" data-regpc="${esc(z.id)}"${scarica ? " disabled" : ""}>${scarica ? "Scarico…" : "Scarica"}</button><button class="mini via${armata ? " armato" : ""}" data-regvia="${esc(z.id)}">${armata ? "Cancello? Tocca di nuovo" : "Cancella"}</button></div>
          ${aperta ? `<pre class="regriep">${esc(z.riepilogo || "")}</pre>` : ""}
        </div>`;
      }).join("");
      const tot = (L.lista || []).reduce((n, z) => n + (z.byte || 0), 0);
      return `
        <div class="sec registrazioni">
          ${testa}
          <label class="regauto"><input type="checkbox" id="regauto" role="switch"${auto ? " checked" : ""}><span><b>Registrazione automatica</b> · ${auto ? "accesa" : "spenta"}</span></label>
          <div class="hint">${auto ? `Tiene in memoria gli ultimi ${min} minuti di lavoro (su questo PC; spariscono chiudendo il browser) e, quando un ordine finisce male, li salva da sola, anonimizzati.`
            : "Spenta: niente in memoria, niente salvato da solo."}${r && r.stato === "rec" ? " Mentre registri a mano, vale la tua." : ""}</div>
          ${L.icone ? `<label class="regauto"><input type="checkbox" id="regicone" role="switch"${L.icone.attivo ? " checked" : ""}><span><b>Diario delle icone degli esami</b>: ${L.icone.attivo
            ? "attivo — nessun nome, nessuna richiesta in più; finisce nella prossima registrazione" : "spento"}</span></label>` : ""}
          <div class="lbl">Salvate (${(L.lista || []).length})${tot ? `<span class="ttot">${esc(kb(tot))}</span>` : ""}</div>
          ${righe ? `<div class="reglist">${righe}</div>` : `<div class="hint">Nessuna registrazione salvata.</div>`}
          ${(L.lista || []).length > 1 ? `<button class="mini via${this.armatoDi("reg:*") ? " armato" : ""}" id="regtutte">${this.armatoDi("reg:*")
            ? `Cancello tutte le ${(L.lista || []).length} registrazioni? Tocca di nuovo` : "Cancella tutto"}</button>` : ""}
          <div class="hint">Al più 30 zip e 300 MB: oltre, se ne vanno i più vecchi, prima gli automatici. Ogni zip porta anche il Registro e le diagnosi di quei minuti.</div>
        </div>${registro}`;
    }
    legaRegistrazioni($) {
      const dopo = (x, ok, no) => {
        this.regOcc = "";
        this.message = x && x.ok ? ok(x) : (no || ((y) => `Non riuscito: ${(y && y.why) || "PS Assist non risponde: ricarica la pagina"}`))(x);
        this.caricaRegistrazioni();
        this.render();
      };
      const fatto = (x) => {
        const z = x.zip || {};
        const quanto = z.byte >= 1048576 ? `${(z.byte / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round((z.byte || 0) / 1024))} KB`;
        const cosa = `${z.nome} (${quanto}) — ${z.pagine} pagine, ${z.richieste} richieste, ${z.pdf} PDF`;
        return z.controllo ? { ok: `Salvata: ${cosa}. Controllo superato.` } : `Salvata, ma restano ${z.punti} dati da controllare: guarda il riepilogo prima di mandarla. ${cosa}.`;
      };
      $("#regvia")?.addEventListener("click", async () => {
        const x = await ask({ t: "registraVia" });
        dopo(x, () => ({ ok: "Registro questa sessione (al più 60 minuti). Quando hai finito: Ferma e salva." }));
      });
      $("#regferma")?.addEventListener("click", async () => {
        this.regOcc = "ferma"; this.render();
        dopo(await ask({ t: "registraFerma" }), fatto);
      });
      $("#regsalva")?.addEventListener("click", async () => {
        this.regOcc = "salva"; this.render();
        dopo(await ask({ t: "registraSalva" }), fatto);
      });
      // due tocchi, per il grezzo non salvato e per ogni zip (dueTocchi)
      const arma = (id) => this.dueTocchi("reg:" + id, () => { if (this.view === "registrazioni") this.render(); });
      $("#regbutta")?.addEventListener("click", async () => {
        if (!arma("grezzo")) return;
        dopo(await ask({ t: "registraButta" }), () => ({ ok: "Registrazione cancellata da questo PC." }));
      });
      // il diario delle icone degli esami (diario-icone.js): spento, niente si annota e quello che c'era se ne va
      $("#regicone")?.addEventListener("change", async (e) => {
        const x = await ask({ t: "iconeAttiva", acceso: e.target.checked });
        dopo(x, (y) => ({ ok: y.attivo ? "Diario delle icone degli esami attivo." : "Diario delle icone degli esami spento: quello che aveva annotato è cancellato." }));
      });
      $("#regauto")?.addEventListener("change", async (e) => {
        const x = await ask({ t: "registraAuto", acceso: e.target.checked });
        dopo(x, (y) => ({ ok: y.auto ? "Registrazione automatica accesa." : "Registrazione automatica spenta: quello che aveva in memoria è cancellato." }));
      });
      this.root.querySelectorAll("[data-regriep]").forEach((b) => b.addEventListener("click", () => {
        const id = b.getAttribute("data-regriep");
        this.regRiep = this.regRiep === id ? null : id;
        this.render();
      }));
      this.root.querySelectorAll("[data-regvia]").forEach((b) => b.addEventListener("click", async () => {
        const id = b.getAttribute("data-regvia");
        if (!arma(id)) return;
        const nome = ((this.regLista && this.regLista.lista) || []).find((z) => z.id === id)?.nome || "la registrazione";
        dopo(await ask({ t: "registraCancella", id }), () => ({ ok: `Cancellata: ${nome}.` }));
      }));
      $("#regtutte")?.addEventListener("click", async () => {
        if (!arma("*")) return;
        dopo(await ask({ t: "registraCancellaTutte" }), (y) => ({ ok: `Cancellate ${y.n} registrazioni.` }));
      });
      this.root.querySelectorAll("[data-regpc]").forEach((b) => b.addEventListener("click", () => this.scaricaRegistrazione(b.getAttribute("data-regpc"))));
    }
    // «Scarica»: lo zip a pezzi dal service worker, un file nei Download
    async scaricaRegistrazione(id) {
      if (this.regOcc) return;
      this.regOcc = "pc:" + id; this.render();
      const parti = [];
      let nome = "", n = 1, err = "";
      for (let i = 0; i < n; i++) {
        const x = await ask({ t: "registraPezzo", id, i });
        if (!(x && x.ok && typeof x.b === "string")) { err = (x && x.why) || "il registratore non risponde"; break; }
        n = x.n; nome = x.nome;
        const bin = atob(x.b), u = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
        parti.push(u);
      }
      this.regOcc = "";
      if (err) { this.message = `Non scaricata: ${err}.`; this.render(); return; }
      const url = URL.createObjectURL(new Blob(parti, { type: "application/zip" }));
      const a = document.createElement("a");
      a.href = url; a.download = nome;
      document.documentElement.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      this.message = { ok: `Nei Download: ${nome}.` };
      this.render();
    }

    // Dimissioni → «Apri SISS prescrizioni» (3.98, al posto della ricerca dei
    // farmaci: la ricetta la fa il medico, nel SISS). Lo stesso giro che la
    // ricerca faceva partire (ricetta-sw.js, ricetta-siss.js): la scheda del
    // Prescrittivo già entrata, o il menu del SISS davanti per entrare con la
    // carta e «Prescrittivo Regionale» dal suo link; lì Nuova Prescrizione, il
    // codice fiscale, l'intestazione controllata — e la scheda davanti al
    // medico. Nessun farmaco scelto né scritto da noi. Qui niente del paziente
    // resta: codice fiscale e nome partono col tocco, e il service worker li
    // butta appena la richiesta finisce.
    // (anche sulle altre pagine del paziente, la dimissione per prima: il codice fiscale lo dà la sua testata)
    ricettaPossibile() { return hasExt() && (this.pageType === "patient" || this.pageType === "vista") && !!this.epDiQuesta() && !TABELLONE; }
    seguiRicetta() {
      this.ricJob = null;
      const leggi = () => chrome.storage.session.get("ricetta").catch(() => ({})).then((a) => {
        const prima = JSON.stringify(this.ricJob);
        this.ricJob = a.ricetta || null;
        if (this.view === "dimissioni" && JSON.stringify(this.ricJob) !== prima) this.ricRidisegna();
        this.stripRicetta();
      }).catch(() => {});
      try {
        leggi();
        chrome.storage.onChanged.addListener((ch, area) => { if (area === "session" && ch.ricetta) leggi(); });
      } catch { /* senza la memoria dell'estensione niente ricetta */ }
    }
    // il ridisegno non toglie il campo sotto le dita (la ricerca della diagnosi, nella stessa scheda)
    ricRidisegna() {
      const a = this.root.activeElement, id = a && a.id, sel = a && typeof a.selectionStart === "number" ? [a.selectionStart, a.selectionEnd] : null;
      this.render();
      const el = id && this.root.getElementById ? this.root.getElementById(id) : null;
      if (el && el !== this.root.activeElement) { el.focus({ preventScroll: true }); if (sel) { try { el.setSelectionRange(sel[0], sel[1]); } catch { /* niente */ } } }
    }
    ricAttiva(j) { return !!j && ["attesa", "login", "identifico"].includes(j.stato); }
    // La richiesta al SISS parla nella stessa striscia degli ordini (e, a
    // pannello aperto, nel chip in intestazione): a che punto è, e ⏹ la ferma;
    // finita, com'è andata sulla pagina di quel paziente — il paziente aperto
    // nel SISS, «apri il SISS» (la scheda del SISS viene davanti da sola; il
    // tocco serve se non ci è arrivata, o se sei tornato qui). Gli ordini
    // vengono prima: la ricetta prende la striscia quando non ha altro da dire.
    stripRicetta() {
      if (LAVORO || TABELLONE) return;
      const j = this.ricJob;
      const mia = !!(this.striscia && this.striscia.daRicetta);
      if (this.runState || (this.striscia && !mia)) return;
      const attiva = this.ricAttiva(j);
      const finita = !!j && !attiva && !!j.fine && Date.now() - j.fine < 10 * 60e3 && j.ep === this.epDiQuesta() && this._ricLetta !== j.id;
      if (!attiva && !finita) { if (mia) { this._firmaRic = ""; this.segnala(null); } return; }
      const v = j.vista || {};
      const tono = j.grave || j.stato === "errore" ? "err" : attiva ? (j.stato === "login" ? "warn" : "run") : j.stato === "fermo" ? "warn" : "ok";
      const s = { tag: "Ricetta", testo: v.testo || "", tono,
        paziente: j.nome || (finita ? nomeInPagina() : ""), daRicetta: j.id,
        ...(attiva ? { onStop: () => ask({ t: "ricettaFerma", id: j.id }), ferma: true, titoloStop: "Ferma" }
          : { onStop: () => { this._ricLetta = j.id; this._firmaRic = ""; this.segnala(null); }, titoloStop: "Chiudi l'avviso" }),
        ...(j.worker != null && (j.stato === "aperta" || j.stato === "identifico" || j.stato === "fermo")
          ? { azione: { label: "Apri il SISS", titolo: "Porta davanti la scheda del SISS", fn: () => ask({ t: "ricettaApri", id: j.id }) } } : {}) };
      const firma = JSON.stringify(s);
      if (mia && firma === this._firmaRic) return;
      this._firmaRic = firma;
      this.segnala(s);
    }
    // il codice fiscale del riquadro del paziente, uno solo (le righe separate da <br>: testo per testo)
    ricCf() {
      const r = riquadroPaziente(document);
      if (!r) return "";
      const parti = [], giro = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
      for (let n = giro.nextNode(); n; n = giro.nextNode()) parti.push(n.nodeValue);
      const tutti = [...new Set(parti.join(" ").toUpperCase().match(new RegExp(CF_UNO.source, "g")) || [])];
      return tutti.length === 1 ? tutti[0] : "";
    }
    // la richiesta di QUESTO paziente (l'episodio), o nessuna
    ricQui() { const j = this.ricJob; return j && j.ep === this.epDiQuesta() ? j : null; }
    // Il riquadro nelle Dimissioni: il bottone, la riga che dice che cosa fa, e
    // com'è andata (le frasi di sempre: senza codice fiscale, un'altra in
    // corso, «Entra nel SISS con la carta…», fermo, errore).
    ricettaHtml() {
      const j = this.ricQui(), altro = this.ricAttiva(this.ricJob) && !j;
      const attiva = this.ricAttiva(j);
      const cf = this.ricCf();
      const puo = !!cf && !altro && !attiva;
      const tono = !j ? "" : j.grave || j.stato === "errore" ? "err" : (j.vista && j.vista.tono) || "";
      return `
        <div class="sec ricetta">
          <div class="lbl">Ricetta SISS</div>
          <button type="button" class="btn primary" id="dimricetta"${puo ? "" : " disabled"} title="Il Prescrittivo Regionale del SISS, col paziente già cercato: la ricetta (e Registra) li fai tu">Apri SISS prescrizioni</button>
          <div class="ricnota">Si apre la pagina delle prescrizioni del SISS: la ricetta la fai lì</div>
          ${!cf ? `<div class="ricstato warn">Codice fiscale non trovato nella pagina: la ricetta si fa a mano nel SISS.</div>` : ""}
          ${altro ? `<div class="ricstato warn">C'è una ricetta in preparazione nel SISS per un altro paziente: aspetta che finisca.</div>` : ""}
          ${j && j.vista ? `<div class="ricstato ${esc(tono)}" id="ricstato" role="status">${esc(j.vista.testo)}${attiva ? ` <button type="button" class="ricbtn" id="ricferma">Ferma</button>` : ""}</div>` : ""}
          ${j && !attiva && j.fine ? `<button type="button" class="ricreso" id="riccopia" title="La traccia di questo giro, passo per passo, negli appunti: senza dati del paziente (anche in ⋯ → Registrazioni)">Resoconto dell'ultimo giro ⧉</button>` : ""}
        </div>`;
    }
    legaRicetta($) {
      $("#dimricetta")?.addEventListener("click", () => this.ricApri());
      $("#ricferma")?.addEventListener("click", () => { const j = this.ricQui(); if (j) ask({ t: "ricettaFerma", id: j.id }); });
      $("#riccopia")?.addEventListener("click", (e) => this.copiaResoconto("ricetta", e.currentTarget));
    }
    // ⧉ Copia il resoconto: la traccia del giro (traccia-sw.js), già senza il paziente, negli appunti
    async copiaResoconto(tipo, btn) {
      const r = await ask({ t: "tracciaTesto", tipo });
      const ok = !!(r && r.ok && r.testo) && await copiaTesto(r.testo);
      if (btn) btn.textContent = ok ? `✓ Copiato${r.aperta ? " (il giro è ancora aperto: manca la fine)" : ""}` : "Il resoconto non c'è";
      return ok;
    }
    ricNuovoId() { return "ric-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8); }
    async ricChiedi(msg) {
      const x = await ask(msg);
      if (!(x && x.ok)) { this.message = (x && x.why) || "PS Assist non risponde: ricarica la pagina e riprova."; this.ricRidisegna(); }
      return x;
    }
    // «Apri SISS prescrizioni»: la stessa richiesta che partiva dalla ricerca, senza farmaci
    async ricApri() {
      if (this._ricVia && Date.now() - this._ricVia < 1500) return;   // (un doppio tocco è un tocco)
      this._ricVia = Date.now();
      this.message = null;
      const cf = this.ricCf(), nome = nomeInPagina();
      if (!cf || !nome || this.ricAttiva(this.ricJob)) return this.ricRidisegna();
      return this.ricChiedi({ t: "ricettaNuova", job: { id: this.ricNuovoId(), ep: this.epDiQuesta(), cf, nome } });
    }

    // ⋯ → Terapia. I farmaci da mettere nella pagina Terapia del gestionale
    // (vedi «la terapia», terapiaQui): i preferiti — farmaco e dose come li
    // hai confermati in quella pagina, i più usati in cima — o un farmaco
    // nuovo, scritto a mano: va nella riga così, senza la tendina. «Prepara nel gestionale»
    // apre la pagina col suo pulsante e riempie la riga nuova, un farmaco per
    // Conferma; Conferma la premi tu, sempre.
    terapiaPossibile() { return hasExt() && !TABELLONE && this.pageType === "patient" && !!this.epDiQuesta(); }
    // il pulsante «Terapia» di QUESTO paziente, uno solo
    terapiaLink() { return linkTerapia(this.epDiQuesta()); }
    terRidisegna() {
      const a = this.root.activeElement, id = a && a.id, sel = a && typeof a.selectionStart === "number" ? [a.selectionStart, a.selectionEnd] : null;
      this.render();
      const el = id && /^ter/.test(id) && this.root.getElementById ? this.root.getElementById(id) : null;
      if (el) { el.focus({ preventScroll: true }); if (sel) { try { el.setSelectionRange(sel[0], sel[1]); } catch { /* niente */ } } }
    }
    terDose(p) {
      return [p.qta && `${p.qta}${p.um ? " " + p.um.t : ""}`, !p.qta && p.um && p.um.t, p.via && p.via.t, p.dil && p.dil.t,
        p.freq && `freq. ${p.freq}`, p.durata && `durata ${p.durata}`, p.continua && "continua", p.bisogno && "al bisogno"].filter(Boolean).join(" · ");
    }
    // i preferiti che tornano col testo scritto, e «＋ inserito così»: rifatti da soli mentre si scrive (3.98.6: la
    // casella resta quella — terRisultati, una volta per fotogramma; il testo scritto non si tocca, si confronta in maiuscolo)
    terRisHtml() {
      const t = this.ter, pref = terapiaPreferiti(), q = normTer(t.q).toUpperCase(), dose = (p) => this.terDose(p);
      const scelte = new Set(t.voci.map(chiaveTer));
      const lista = (q ? pref.filter((p) => normTer(p.descr).toUpperCase().includes(q)) : pref).slice(0, 30);
      const righe = lista.map((p) => { const k = chiaveTer(p); return `<button class="ricrisv${scelte.has(k) ? " on" : ""}" data-terpref="${esc(k)}" aria-pressed="${scelte.has(k)}" title="${esc(p.descr)} — ${esc(dose(p) || "senza dose")}"><b>${esc(p.descr)}</b> ${esc(dose(p))}</button>`; }).join("");
      const nuovo = q.length >= 3 && !lista.some((p) => normTer(p.descr).toUpperCase() === q);
      return `${righe || `<span class="ricnota">${pref.length ? `Nessun preferito con «${esc(t.q)}».` : "Ancora nessuno: si imparano da soli da quello che confermi nella pagina Terapia del gestionale."}</span>`}
            ${nuovo ? `<button class="ricrisv" id="ternuovo" title="Lo scrivo così nella riga nuova della pagina Terapia, senza la tendina: la dose la scrivi tu">＋ «${esc(farmacoTesto({ descr: t.q, nuovo: true }))}»: inserito così, senza la tendina</button>` : ""}`;
    }
    viewTerapia() {
      const t = this.ter || (this.ter = { voci: [], q: "" });
      const dose = (p) => this.terDose(p);
      const voci = t.voci.map((v, i) => `
        <div class="ricv"><span class="ricvd" title="${esc(v.descr)}">${i + 1}. ${esc(v.descr)} <i>${esc(v.nuovo ? "scritto a mano, senza la tendina: la dose la scrivi tu" : dose(v))}</i></span>
          <button class="ricx" data-tervia="${i}" title="Togli" aria-label="Togli ${esc(v.descr)}">✕</button></div>`).join("");
      const link = this.terapiaLink();
      return `
        <div class="sec ricetta">
          ${link ? "" : `<div class="ricstato warn">Il pulsante «Terapia» del gestionale non c'è in questa pagina: la terapia si scrive a mano.</div>`}
          <div class="lbl">Preferiti</div>
          <div class="riccerca"><input id="terq" type="search" autocomplete="off" spellcheck="false" value="${esc(t.q)}" placeholder="Cerca un farmaco…" aria-label="Cerca fra i preferiti, o un farmaco nuovo"></div>
          <div class="ricris" id="terris">${this.terRisHtml()}</div>
          <div class="lbl">Da preparare${t.voci.length ? ` (${t.voci.length})` : ""}</div>
          <div class="ricvoci">${voci || `<span class="ricnota">Scegli un preferito, o cerca un farmaco.</span>`}</div>
          <button class="btn primary" id="terprepara" style="margin-top:10px"${link && t.voci.length && !this.giroQui() ? "" : " disabled"}>Prepara nel gestionale</button>
          <div class="ricnota">Apro la pagina Terapia del gestionale e scrivo un farmaco nella riga nuova: lo controlli e premi tu Conferma; dopo la Conferma preparo il successivo. Conferma non la premo mai.</div>
          <button class="ricreso" id="tercopia"${this._terTraccia ? "" : " hidden"} title="La traccia dell'ultimo giro, passo per passo, negli appunti: senza dati del paziente (anche in ⋯ → Registrazioni)">Resoconto dell'ultimo giro ⧉</button>
        </div>`;
    }
    legaTerapia($) {
      const t = this.ter;
      if (!t) return;
      // (3.98.6) un tasto: il testo, e l'elenco sotto rifatto al prossimo fotogramma — mai il pannello, mai la casella
      const ris = (this._terRis || (this._terRis = perFotogramma(() => { const el = this.root.querySelector("#terris"); if (el && this.ter) el.innerHTML = this.terRisHtml(); })));
      $("#terq")?.addEventListener("input", (e) => { t.q = e.target.value; ris(); });
      // (i tocchi sull'elenco: ascoltati dal suo contenitore, che resta mentre l'elenco si rifà)
      $("#terris")?.addEventListener("click", (e) => {
        const nuovo = e.target.closest?.("#ternuovo"), b = e.target.closest?.("[data-terpref]");
        if (nuovo) {
          const d = normTer(t.q).slice(0, 200);
          if (d.length >= 3 && t.voci.length < 10) t.voci.push({ descr: farmacoTesto({ descr: d, nuovo: true }), nuovo: true });   // (scritto a mano: così com'è, in maiuscolo)
          t.q = ""; this.terRidisegna();
        } else if (b) {
          const k = b.getAttribute("data-terpref"), p = terapiaPreferiti().find((x) => chiaveTer(x) === k);
          if (t.voci.some((v) => chiaveTer(v) === k)) t.voci = t.voci.filter((v) => chiaveTer(v) !== k);
          else if (p && t.voci.length < 10) { const { n, ts, ...v } = p; t.voci.push(v); }
          this.terRidisegna();
        }
      });
      this.root.querySelectorAll("[data-tervia]").forEach((b) => b.addEventListener("click", () => { t.voci.splice(Number(b.getAttribute("data-tervia")), 1); this.terRidisegna(); }));
      $("#terprepara")?.addEventListener("click", () => this.terPrepara());
      $("#tercopia")?.addEventListener("click", (e) => this.copiaResoconto("terapia", e.currentTarget));
      // (il resoconto si offre solo se c'è una traccia: lo dice il service worker, e il bottone si mostra da sé)
      const tc = $("#tercopia");
      if (tc) ask({ t: "tracciaTesto", tipo: "terapia" }).then((r) => {
        this._terTraccia = !!(r && r.ok && r.testo);
        if (tc.isConnected) tc.hidden = !this._terTraccia;
      }).catch(() => {});
    }
    // apre la pagina Terapia col suo pulsante; il resto lo fa terapiaQui, là
    async terPrepara() {
      const t = this.ter;
      if (!t || !t.voci.length || this._terVia || this.giroQui()) return;
      const a = this.terapiaLink(), ep = this.epDiQuesta(), nome = nomeInPagina();
      if (!a || !ep || !nome) { this.message = "Il pulsante «Terapia» o il nome del paziente non ci sono in questa pagina."; return this.render(); }
      const perche = staScrivendo();
      if (perche) { this.message = `Prima finisci nella pagina (${perche}), poi «Prepara nel gestionale».`; return this.render(); }
      this._terVia = true;
      try {
        if (motoreAltrove()) { this.message = "Aspetto che finisca l'ordine in corso in un'altra scheda…"; this.render(); await cancelloMotore(); }
        if (motoreAltrove()) { this.message = "Un ordine sta ancora lavorando in un'altra scheda: riprova fra poco."; return this.render(); }
        if (this.terapiaLink() !== a || this.epDiQuesta() !== ep) return;
        const intanto = staScrivendo();   // (intanto hai cominciato a scrivere nella pagina?)
        if (intanto) { this.message = `Prima finisci nella pagina (${intanto}), poi «Prepara nel gestionale».`; return this.render(); }
        const giro = { id: "ter-" + Date.now().toString(36), ep, nome, voci: t.voci.map((v) => ({ ...v })), i: 0, fase: "apro", ts: Date.now() };
        tabStore.set(TERAPIA, giro);
        this.message = { ok: "Apro la pagina Terapia del gestionale…" };
        this.render();
        terapiaIniziaT(giro, a);   // (la traccia del giro comincia qui: il messaggio parte prima del clic, senza aspettarlo)
        a.click();
      } finally { this._terVia = false; }
    }

