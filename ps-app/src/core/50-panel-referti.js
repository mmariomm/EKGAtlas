//@frammento 50-panel-referti.js — Panel (segue): storico in sottofondo, caricamento dei valori, lettura/scarico/salvataggio dei referti,
//@ autoCarica, visore.
    // l'impronta del codice fiscale di QUESTO episodio, presa dai prelievi
    // che il pannello ha già letto: nessuna richiesta in più
    cfEpisodio() {
      for (const k of tabStore.keys(`ris.${this.episodeId || "x"}.`)) {
        const v = tabStore.get(k, null);
        if (v && v.cf) return v.cf;
      }
      return "";
    }

    // Il link «Storico Dati Clinici» di QUESTA pagina, come ce l'ha il
    // gestionale: mai un indirizzo costruito.
    linkStorico() {
      const a = document.querySelector('a[href*="MODALITA=CLINICA"]');
      if (!a) return "";
      try { const u = new URL(a.href, location.href); return u.origin === location.origin ? u.href : ""; } catch { return ""; }
    }
    // «⭳ Carica i valori» apre anche lo storico del portale, in una scheda di
    // sottofondo che si chiude da sola: la stessa pagina che si apre col link,
    // letta come sempre. Se non arriva, lo si dice — e il link a mano resta.
    async storicoInSottofondo() {
      if (!hasExt() || this._sotto || !this.episodeId || !this.nomePaziente()) return;
      const url = this.linkStorico();
      if (!url) { this.log(`${now()}  portale: su questa pagina non c'è il link «Storico Dati Clinici»`); return; }
      this._sotto = { t0: Date.now() };
      this.render();
      let s = { esito: "" };
      try {
        const r = await ask({ t: "apriStoricoSotto", url, ep: this.episodeId, nome: this.nomePaziente() });
        if (!r || !r.ok) { s = { esito: "rifiutato", why: r && r.why }; return; }
        // l'orologio parte adesso: il service worker può aver tenuto la
        // risposta finché il portale era libero (una lettura alla volta) o il
        // motore lavorava. Poi la scheda ha 30 secondi per arrivare alla
        // tabella e uno al più per leggerla: la tabella si scorre a passi (il
        // portale disegna solo le colonne in vista)
        this._sotto.t0 = Date.now();
        while (Date.now() - this._sotto.t0 < 95000) {
          await sleep(800);
          s = await ask({ t: "esitoSotto", tabId: r.tabId });
          if (!s || !s.ok || (s.esito !== "attesa" && s.esito !== "lettura")) break;
        }
      } finally {
        this._sotto = null;
        // ancora «in lettura» allo scadere: quello che è arrivato è arrivato
        if (s && s.esito === "lettura") s = { ...s, esito: "letto" };
        if (s && s.esito === "letto") {
          this.log(`${now()}  storico del portale letto in sottofondo: ${s.esami} esami · ${s.prelievi} prelievi`);
          this.notaPortale = "";
          this._labLetto = Date.now();   // (letto, anche senza niente: il Lab vuoto dice quando)
          await this.caricaStorico();
        } else {
          const perche = {
            login: "il portale chiede di entrare", tempo: "la tabella non è comparsa in 30 secondi",
            altrove: "il portale si è aperto a un indirizzo che l'estensione non conosce (aggiungi l'indirizzo del portale)",
            nonportale: "il link dello storico non ha aperto il portale",
            altro: "il portale ha aperto un altro paziente: non lo attribuisco", chiusa: "la scheda del portale è stata chiusa",
            rifiutato: (s && s.why) || "non aperto",
          }[s && s.esito] || "nessuna risposta";
          this.log(`${now()}  storico del portale in sottofondo: ${perche}`);
          this.notaPortale = perche;
        }
        this.render();
      }
      return !!(s && s.esito === "letto");
    }

    // «⭳ Carica i valori» e ↻ Rileggi. (3.98.7) La FINESTRA RISULTATI di una richiesta è la fonte dei suoi
    // valori: è quello che il medico stesso vede nel gestionale. Prima, col portale, le finestre si leggevano
    // solo se il portale non rispondeva — e il portale non aveva la troponina che la finestra mostrava: la
    // tabella sembrava completa e non lo era. Adesso si leggono sempre le finestre che la copia non ha per
    // intero (mai lette, lette a metà, la lettura non riuscita: finestreMancanti), una piccola GET ciascuna,
    // dal link della pagina, coi cancelli di sempre (cancelloMotore, la pausa fra l'una e l'altra), anche
    // quando il portale ha già dato i valori; poi il portale (con l'estensione e il link) dà la storia.
    // Dice se i valori sono arrivati (una finestra, o lo storico).
    // (riuscita: la firma del laboratorio di quando è partita — labLetto —, e l'ora della lettura)
    async caricaValori(opts = {}) {
      const ep = this.epLettura(), firma = hasExt() && ep && this.pageType === "patient" ? firmaLab(document, location.href) : null;
      const letto = await this.leggiValori(opts);
      if (letto) {
        this._labLetto = Date.now();
        this._autoEsito = null;   // (riuscita: l'errore della lettura da sé, nella barra della Tabella, non vale più)
        if (firma != null && this.epLettura() === ep) this.labLettoQui(ep, firma);
      }
      return letto;
    }
    async leggiValori(opts = {}) {
      const finestre = this.finestreMancanti({ incomplete: true });
      let lette = false;
      if (finestre.length) {
        this.log(`${now()}  leggo ${finestre.length === 1 ? "la finestra Risultati" : `${finestre.length} finestre Risultati`} che la copia non ha per intero, una alla volta`);
        lette = !!(await this.reloadTuttiValori({ ...opts, soli: finestre }));
      }
      // Senza il portale, un laboratorio tutto refertato (o tutto già letto) non ha finestre da leggere: è una
      // lettura riuscita (la firma si scrive). Prima reloadTuttiValori, senza prelievi aperti, non rispondeva
      // niente: «non letto», la firma mai scritta, e ogni ritorno sul paziente — anche dal telefono — rileggeva
      // un laboratorio finito e immutato (dopo 2 e 10 minuti, e da capo).
      if (!this.conPortale()) return finestre.length ? lette : true;
      if (opts.ferma && opts.ferma()) return lette;
      const storico = await this.storicoInSottofondo();
      return lette || !!storico;
    }
    conPortale() { return !INFERMERIA && !this.soloQui() && this.pageType !== "vista" && hasExt() && !!this.nomePaziente() && !!this.linkStorico(); }

    async caricaStorico() {
      if (INFERMERIA || this.soloQui()) return;   // (né la build Infermeria, né una pagina «solo Esami»: niente archivio del PC)   // (la build Infermeria: niente scheda clinica né portale)
      // (anche su una pagina «altra» del suo paziente: la scheda in archivio, da leggere e basta)
      if (!(this.pageType === "patient" || (this.pageType === "vista" && this.epDiQuesta())) || !hasExt()) return;
      const prima = (this.storico?.letto || 0) + "|" + this.storicoAltri;
      // schedaMia() ha già deciso l'identità: qui non si ricontrolla, o la
      // regola finirebbe scritta in due posti e prima o poi in due modi
      const dati = await this.schedaMia();
      // rifiutare è giusto, rifiutare in silenzio no: il medico quella tabella
      // l'ha letta un minuto prima e deve sapere perché non è qui
      this.storico = dati && dati.righe ? dati : null;
      if (this.storico) this.storicoAltri = "";
      // si ridisegna solo se è cambiato qualcosa, e mai sopra una schermata in
      // cui si sta scrivendo: tornare su questa scheda non deve costare il cursore
      if ((this.storico?.letto || 0) + "|" + this.storicoAltri === prima) return;
      if (this.view === "dimtesto" || this.view === "dimimport" || this.view === "eotesto") return;
      if (this.root.activeElement && ["dfin", "riffiltro"].includes(this.root.activeElement.id)) return;
      this.render();
    }

    async refreshRefCache() {
      if (this.soloQui()) return;   // (una pagina «solo Esami»: le copie salvate dal medico non si mostrano qui)
      const ids = this.refertiMostrati().map((e) => e.id);
      if (!hasExt() || !ids.length) return;
      const r = await ask({ t: "listRef", ep: this.episodeId, ids });
      if (r && r.ok) { this.refCache = r.cached || {}; this.render(); this.estraiSalvati(); }
    }

    // Il testo dei PDF già salvati si legge SEMPRE, dalla copia su questo
    // computer: nessuna richiesta a nessuno, uno alla volta, appena si sa che
    // ci sono. Così il medico non deve toccare un referto per leggerlo.
    async estraiSalvati() {
      if (!hasExt() || this._estraggo) return;
      this._estraggo = true;
      try {
        for (const e of this.refertiMostrati()) {
          // (il testo da solo: di ECG e radiografie; il resto si apre nel visore)
          if (!testoAuto(e) || !(this.refCache || {})[e.id] || tabStore.get(this.txtKey(e.id), null) || this.refBusy?.[e.id] === true) continue;
          const g = await ask({ t: "getRef", id: e.id, ep: this.episodeId }).catch(() => null);
          if (!(g && g.ok && g.data)) continue;
          await this.leggiTesto(e, bufDaB64(g.data)).catch(() => null);
          this.render();
        }
      } finally { this._estraggo = false; }
    }

    // Chi è il paziente di questa pagina, per confrontarlo col referto: il
    // codice fiscale del riquadro (o l'impronta di quello dei prelievi), il
    // nome e la data di nascita. Niente di questo si tiene.
    identitaPaz() {
      const cf = this.pageType === "patient" ? cfInRiquadro(document) : "";
      return { cf, cfImp: this.cfEpisodio() || (cf ? impronta(cf) : ""), nome: this.nomePaziente(), nascita: nascitaInPagina(document) };
    }

    // Dal PDF al testo, e prima di tutto: di chi è. Un PDF intestato a un altro
    // paziente non lascia il suo testo, e la sua copia non resta sotto questo
    // referto.
    // soloIdentita: di TC, ecografie, RM e visite non si tiene il testo (si
    // aprono nel visore): si guarda solo di chi è.
    // Il PDF scelto — da salvare, mostrare, stampare o mandare al telefono — è
    // di un altro paziente: vuol dire che il pannello ha sbagliato. Non si
    // tiene e non si mostra, e lo si dice forte: sulla riga, sulla striscia, e
    // in un piccolo registro locale da allegare a una registrazione (episodio,
    // referto, ora, su che cosa non torna e le impronte — mai un nome).
    erroreIdentita(e, id, righe) {
      const testo = (righe || []).join(" ").toUpperCase();
      const cfs = [...new Set(testo.match(new RegExp(CF_UNO.source, "g")) || [])].slice(0, 3);
      const date = [...new Set(testo.match(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/g) || [])].slice(0, 3);
      const chi = this.identitaPaz();
      // (della nascita solo se torna: le date sono poche, la loro impronta si rovescia in un attimo)
      const lette = date.map(improntaNascita).filter(Boolean), sua = improntaNascita(chi.nascita);
      const voce = { ts: Date.now(), ep: String(this.episodeId || ""), referto: e.id, via: id.via || "",
        cfLetti: cfs.map(impronta), cfPaziente: chi.cfImp || "", nascita: !lette.length || !sua ? "non confrontate" : lette.includes(sua) ? "uguali" : "diverse" };
      segnaErrore("identita", voce);
      this.log(`${now()}  ERRORE GRAVE: il PDF di ${shortLabel(e.label)} (referto ${e.id}) è di un altro paziente (${voce.via}) — non tenuto, non mostrato · impronte CF ${voce.cfLetti.join(",") || "—"} contro ${voce.cfPaziente || "—"} · date di nascita ${voce.nascita}`);
      this.segnala({ tag: "Errore grave", testo: GRAVE_ALTRO, tono: "err", paziente: this.nomePaziente() || "", ...this.avvisoVisto() });
    }
    async leggiTesto(e, buf, { soloIdentita = false } = {}) {
      const size = buf?.byteLength || 0;   // (prima del lettore: la copia letta, per chiRef)
      const letto = await testoPdf(buf);
      const righe = letto.righe;
      if (!righe.length) {
        // Un PDF senza testo (una scansione): di chi è non si sa, quindi al telefono non va. La copia lo ricorda
        // («vuoto»), così il telefono dice «aprilo sul PC» e non lo rilegge a ogni apertura degli esiti.
        if (hasExt() && size) ask({ t: "chiRef", id: e.id, ep: this.episodeId, chi: "vuoto", size }).catch(() => {});
        return { vuoto: true, letto };
      }
      const id = identitaReferto(righe, this.identitaPaz());
      // Guardato di chi è, e non è di un altro: lo sa la copia salvata (chiRef: senza, al telefono non
      // va), e un «di un altro paziente» di prima — una copia vecchia — non vale più per questa.
      if (id.esito !== "altro") {
        if (this.fallitoDi(this.episodeId, e.id)?.altro) this.togliFallitoQui(this.episodeId, e.id);
        if (hasExt() && size) ask({ t: "chiRef", id: e.id, ep: this.episodeId, chi: id.esito === "ok" ? "ok" : "nv", size }).catch(() => {});
      }
      if (id.esito === "altro") {
        tabStore.set(this.txtKey(e.id), { ts: Date.now(), altro: true });
        this.fallitoQui(this.episodeId, e.id, { altro: true });   // (da solo non si riprende più)
        if (hasExt()) {
          await ask({ t: "delRef", id: e.id, ep: this.episodeId }).catch(() => {});
          const c = { ...(this.refCache || {}) };
          delete c[e.id];
          this.refCache = c;
        }
        await this.togliRefertoDaScheda(e.id);   // (e il suo testo salvato: mai più mostrato come copia)
        this.erroreIdentita(e, id, righe);
        return { altro: true, letto };
      }
      if (soloIdentita) {
        const t0 = tabStore.get(this.txtKey(e.id), null);
        if (!t0 || t0.altro) tabStore.set(this.txtKey(e.id), { ts: Date.now(), soloId: true });
        this.log(`${now()}  ${shortLabel(e.label)}: salvato, si apre nel visore (${id.esito === "ok" ? `intestazione verificata: ${id.via}` : "intestazione non verificata"})`);
        return { soloId: true, letto };
      }
      tabStore.set(this.txtKey(e.id), { ts: Date.now(), righe });
      // nella scheda del paziente va quello che si mostra: di un ECG, il referto scritto
      const mostra = refertoMostrato(e, righe, this.identitaPaz());
      if (mostra.length) this.archiviaReferto(e, mostra, id.esito === "ok");
      this.log(`${now()}  ${shortLabel(e.label)}: testo letto (${righe.length} righe, ${letto.lettore}${letto.motivo ? `; ${letto.motivo}` : ""}${id.esito === "ok" ? `; intestazione verificata: ${id.via}` : "; intestazione non verificata"})`);
      return { righe, letto };
    }

    // Cosa si mostra di un referto letto. L'identità si ricontrolla a ogni
    // disegno: il codice fiscale del paziente può arrivare dopo il testo.
    // Non letto in questa scheda: il testo salvato nella scheda del paziente (testoSalvato), subito, con
    // l'ora in cui è stato letto (`copia`) — finché il PDF di questa scheda non lo rilegge. Mai di un
    // referto segnato di un altro paziente; mai se il testo stesso sembra di un altro (allora si rilegge il PDF).
    testoDi(e) {
      const t = tabStore.get(this.txtKey(e.id), null);
      if (!t) return this.testoCopia(e);
      if (t.soloId) return null;
      if (t.altro) return { stato: "altro" };
      const righe = t.righe || [];
      const id = identitaReferto(righe, this.identitaPaz());
      if (id.esito === "altro") return { stato: "altro" };
      const verificato = id.esito === "ok";
      if (refertoTipo(e) === "ecg") {
        const s = refertoScrittoEcg(righe);
        return s.righe.length ? { stato: "testo", righe: s.righe, verificato } : { stato: "macchina", verificato };
      }
      return { stato: "testo", righe: refertoScrittoRx(righe, this.identitaPaz()).righe, verificato };
    }

    testoCopia(e) {
      if (!testoAuto(e)) return null;
      const c = testoSalvato(this.storico, e.id, !!fallito(this.episodeId, e.id)?.altro);
      if (!c || identitaReferto(c.righe, this.identitaPaz()).esito === "altro") return null;
      return { stato: "testo", righe: c.righe, verificato: c.verificato, copia: c.letto };
    }

    // In fila per scaricare: al massimo due insieme (un tocco e «Salva» stanno
    // nella stessa fila). Chi aspetta lo dice la sua riga.
    inFila(e, fn) {
      this.refCoda = this.refCoda || new Set();
      this.refCoda.add(e.id);
      this.render();
      return scaricaRef(async () => {
        this.refCoda.delete(e.id);
        this.refBusy = { ...(this.refBusy || {}), [e.id]: true };
        this.render();
        const r = await fn();
        // preso: niente più da riprovare — tranne «di un altro paziente», che lo toglie solo la
        // lettura di questa copia (leggiTesto), mai il fatto di averla presa
        if (r && r.salvato && !this.fallitoDi(this.episodeId, e.id)?.altro) this.togliFallitoQui(this.episodeId, e.id);
        return r;
      }).finally(() => this.refCoda.delete(e.id));
    }

    // Il PDF di un referto: la copia salvata se c'è; se no lo si prende — dal
    // portale se il sistema sta là, se no dal gestionale (e, non riuscendo,
    // dal service worker) — e lo si tiene. Lo chiama solo un gesto del medico:
    // un tocco sul referto o «Salva i referti». Mai da solo.
    async scaricaReferto(e) {
      const id = e.id, ep = this.episodeId, pk = this.chiavePaz();
      if (hasExt() && (this.refCache || {})[id]) {
        const g = await ask({ t: "getRef", id, ep });
        if (g && g.ok && g.data) return { buf: bufDaB64(g.data), salvato: true };
      }
      let buf = null;
      try {
        // un sistema che si è già visto stare nel portale (ECG, RIS) ci va
        // diretto: chiedere di nuovo il link al gestionale solo per scoprire
        // che rimanda là sarebbe una richiesta in più
        if (!INFERMERIA && !this.soloQui() && nelPortale(e)) return { buf: await this.refertoDalPortale(e), salvato: true };
        buf = await (await fetchPdf(e.url, {})).blob.arrayBuffer();
      } catch (err) {
        if (err?.name === "AbortError" || !hasExt()) throw err;
        // (3.99.3) la build Infermeria, e una pagina «solo Esami» della build del medico: né il portale (una scheda dietro),
        // né il service worker che segue l'indirizzo
        if (INFERMERIA || this.soloQui()) throw err && err.portale ? new StopError("Il referto sta nel portale", "si apre dall'icona del gestionale") : err;
        if (err && err.portale) {
          segnaPortale(e);
          return { buf: await this.refertoDalPortale(e), salvato: true };
        }
        // dal pannello no: ci prova il service worker, e se neanche lui il
        // perché dei due tentativi resta sul pallino e nella diagnosi
        const r = await ask({ t: "cacheRef", id, url: e.url, ep, pk });
        const g = r && r.ok ? await ask({ t: "getRef", id, ep }) : null;
        if (!(g && g.ok && g.data)) {
          err.diag = `${err.diag ? `${err.diag} · ` : ""}service worker: ${(r && r.why) || "non riuscito"}`;
          throw err;
        }
        this.refCache = { ...(this.refCache || {}), [id]: r.size || 1 };
        return { buf: bufDaB64(g.data), salvato: true };
      }
      if (!hasExt()) return { buf, salvato: false };
      // (la build Infermeria senza sapere chi è nel gestionale, o una pagina «solo Esami» della build del medico: letto,
      // mostrato in questa pagina, e non tenuto — niente copia per il PC né per il telefono)
      if ((INFERMERIA && !INF_OP) || this.soloQui()) return { buf, salvato: true, soloQui: true };
      const res = await ask({ t: "cacheRef", id, ep, pk, data: bufB64(buf), size: buf.byteLength });
      if (res && res.ok) {
        this.refCache = { ...(this.refCache || {}), [id]: res.size || 1 };
        return { buf, salvato: true };
      }
      return { buf, salvato: false, perche: `memoria: ${(res && res.why) || "non riuscito"}` };
    }

    // Il perché di un referto non letto: sul pallino, nella diagnosi e nel Registro.
    refertoRotto(e, err) {
      const why = `${(err && (err.head || err.message)) || "non letto"}${err && err.body ? ` — ${err.body}` : ""}${err && err.diag ? ` [${err.diag}]` : ""}`;
      this.refBusy = { ...(this.refBusy || {}), [e.id]: why };
      this.fallitoQui(this.episodeId, e.id);
      this.log(`${now()}  ${shortLabel(e.label)}: referto non letto (${why})`);
      // (Fix 3.99.3) la build Infermeria e una pagina «solo Esami» letta da un altro: nel registro degli errori niente che
      // dica il paziente — né l'episodio, né il numero del referto, né l'indirizzo o la pagina della diagnosi (e nella
      // build Infermeria il service worker non lo scrive nemmeno su disco: bg.js segnaErrore)
      if (INFERMERIA || this.soloQui()) {
        segnaErrore("referto", { sistema: String(e.sistema || "").slice(0, 20), motivo: String((err && (err.head || err.message)) || "non letto").slice(0, 120) });
        return;
      }
      this.segnaDiagnosi({ cosa: `referto ${shortLabel(e.label)} (${e.sistema || "?"})`, url: e.url, html: (err && err.html) || "", diag: why, quando: now() });
      segnaErrore("referto", { episodio: this.episodeId || "", referto: e.id, sistema: e.sistema || "", motivo: why.slice(0, 200) });
    }

    // ↻ Rileggi e «⭳ Carica i valori» (e da soli, all'apertura): quelli non ancora salvati
    // (mai il laboratorio), due alla volta con una pausa a caso prima di
    // ognuno, e di ognuno si legge subito il testo (dalla copia appena presa).
    // Il pannello non salva MAI da solo: lo decide il medico, con uno di
    // questi bottoni o con un tocco su un referto.
    // (da solo — auto — non quelli già falliti di recente: vedi riprovaDaSolo)
    async saveAllReferti({ ferma, aspetta, auto = false } = {}) {
      if (!hasExt() || this._salva) return;   // due clic non sono due salvataggi
      const todo = this.refertiMostrati().filter((e) => !(this.refCache || {})[e.id]
        && this.refBusy?.[e.id] !== true && !(this.refCoda && this.refCoda.has(e.id)) && (!auto || this.riprovaLetturaQui(this.episodeId, e.id)));
      if (!todo.length) return;
      this._salva = { fatti: 0, totale: todo.length };
      this.refBusy = this.refBusy || {};
      const pausa = () => sleep(PAUSA_REF[0] + Math.random() * (PAUSA_REF[1] - PAUSA_REF[0]));
      // lasciato il paziente, chi è ancora in fila non parte più
      const LASCIATO = {};
      try {
        await Promise.all(todo.map((e) => (aspetta ? aspetta() : Promise.resolve()).then(() => this.inFila(e, () => pausa().then(async () => {
          if (aspetta) await aspetta();   // un ordine partito intanto: si aspetta che finisca
          if (ferma && ferma()) throw LASCIATO;
          return this.scaricaReferto(e);
        })).then(async (r) => {
          if (!r.salvato) {
            this.refBusy[e.id] = r.perche || "non salvato";
            this.fallitoQui(this.episodeId, e.id);
            this.log(`${now()}  referto non salvato (${shortLabel(e.label)}): ${this.refBusy[e.id]}`);
            return;
          }
          this.refBusy[e.id] = false;
          // di chi è, sempre; il testo solo di ECG e radiografie (segnato di un altro paziente: questa
          // copia è nuova, si riguarda — il segno resta finché una lettura non dice altro)
          const t = tabStore.get(this.txtKey(e.id), null);
          if (!t || t.altro) await this.leggiTesto(e, r.buf, { soloIdentita: !testoAuto(e) }).catch(() => null);
        }, (err) => { if (err === LASCIATO) this.refBusy[e.id] = false; else this.refertoRotto(e, err); }).finally(() => {
          if (this._salva) this._salva.fatti++;
          this.render();
        }))));
      } finally {
        // senza il finally una sola eccezione spegneva «Salva» per tutta la
        // vita della scheda, e i pallini restavano a girare
        this._salva = null;
        this.render();
      }
    }

    // dopo i valori, i referti: i già salvati (anche da un'altra scheda) no
    async caricaReferti(opts) {
      if (!hasExt() || this._salva) return;
      await this.refreshRefCache().catch(() => {});
      return this.saveAllReferti(opts);
    }

    // Aprire un paziente carica DA SÉ quello che la pagina mostra e il
    // pannello non ha ancora: è «⭳ Carica i valori» senza il tocco — i valori
    // (lo storico del portale, o le finestre Risultati) e poi i referti che non
    // sono di laboratorio, due alla volta con la pausa a caso, quelli già
    // salvati mai più, l'identità controllata come sempre. Solo quando c'è
    // qualcosa di nuovo: un referto non ancora salvato (una volta, più una
    // riprova; salvato non cambia più); i valori secondo serveLab (mai letti,
    // la firma cambiata, a metà da più di 30 minuti). Mai mentre un ordine si
    // prepara, parte, si conferma o stampa (di qualunque paziente): aspetta e
    // riprende da sé. Si ferma se il medico lascia il paziente.
    // (`referti: false`: solo i valori — il ⟳ del tabellone, che rilegge dietro chi è stato aperto: lo stato e il laboratorio, niente PDF)
    // (`apertura`: la chiamata dell'avvio della pagina — con la Tabella esami accesa decide anche lei, una volta per pagina: tabellaApertura)
    async autoCarica({ referti = true, apertura = false } = {}) {
      // (3.99.3) la build Infermeria: all'apertura MAI un referto — solo i valori, dalle finestre Risultati
      if (INFERMERIA) referti = false;
      const ep = this.epLettura();
      if (!hasExt() || !ep || this._auto || this._salva || this._refreshAll || this._sotto) return;
      if (this.ordineInCorso()) return this.autoDopoOrdine({ referti, apertura });
      await Promise.all([this.refreshRefCache().catch(() => {}), this.caricaStorico().catch(() => {})]);
      if (this.epLettura() !== ep || this._auto || this._salva || this._refreshAll || this._sotto) return;
      const tutti = this.autoTutti();
      const prima = tutti[ep] || {};
      const ora = Date.now();
      const firma = firmaLab(document, location.href);
      const labInPagina = this.esiti.some((e) => !e.storico && (e.kind === "valori" || refertoTipo(e) === "lab"));
      const aMeta = this.esiti.some((e) => e.kind === "valori" && !e.storico);   // la finestra Risultati: il laboratorio non ha finito
      const cambiato = labInPagina && firma !== prima.lab;
      // (la regola sola — serveLab: mai letto, la firma cambiata, a metà da più di 30 minuti; una riprova sola)
      const leggiLab = this.serveLabQui(ep, firma, labInPagina, aMeta, ora);
      const perServe = !prima.lab ? "mai letti" : cambiato ? "la pagina è cambiata" : "a metà, letti più di 30 minuti fa";
      // …e con la Tabella esami accesa, all'apertura: anche quando la copia che la Tabella mostra non ha quello che la
      // pagina mostra (letturaApertura, 54) — una volta per pagina, detto nel Registro, mai ripetuta dalle ricariche
      const tab = apertura ? this.aperturaTabella({ ep, firma, labInPagina, serve: leggiLab, perServe, prima }) : null;
      const leggiVal = tab ? tab.leggi : leggiLab;
      const daSalvare = !referti ? [] : this.refertiMostrati().filter((e) => !(this.refCache || {})[e.id] && this.riprovaLetturaQui(ep, e.id));
      if (!leggiVal && !daSalvare.length) return;
      for (const k of Object.keys(tutti)) if (ora - (tutti[k]?.ts || 0) > 24 * 3600e3) delete tutti[k];
      // la firma del laboratorio si scrive solo a lettura riuscita (qui sotto):
      // una lettura fallita non deve sembrare fatta
      tutti[ep] = { ...prima, ts: ora, ...(leggiVal ? { parz: ora } : {}) };
      this.autoScrivi(tutti);
      const au = this._auto = { ep, nLab: leggiVal ? (this.conPortale() ? 1 : 0) + this.finestreMancanti({ incomplete: true }).length : 0,
        nRef: daSalvare.length, labFatto: !leggiVal, stop: false };
      const ferma = () => au.stop || this.epLettura() !== ep;
      // un ordine partito intanto: chi è già in volo finisce, il resto aspetta
      const aspetta = async () => { while (this.ordineInCorso() && !ferma()) await sleep(2000); };
      const via = () => { au.stop = true; };
      window.addEventListener("pagehide", via, { once: true });
      this.log(`${now()}  apertura: carico da solo ${[leggiVal ? `i valori (${tab && tab.codice !== "serve" ? tab.motivo.replace(/^sì: /, "") : perServe})` : "", daSalvare.length ? `${daSalvare.length} referti` : ""].filter(Boolean).join(" e ")}`);
      if (leggiVal) this._autoEsito = null;
      this.render();
      let letto = false;
      try {
        if (leggiVal) {
          await aspetta();
          if (!ferma()) letto = await this.caricaValori({ ferma, aspetta }).catch(() => false);
          if (letto) {
            this.labLettoQui(ep, firma);
            this.togliFallitoQui(ep, "lab");
          } else if (!ferma()) {
            this.fallitoQui(ep, "lab", { firma });   // (una pagina cambiata: si riconta da uno — segnaFallito)
            // (la Tabella lo dice nella barra, col perché e «↻ Riprova»)
            this._autoEsito = this.notaPortale ? `Valori non letti: ${this.notaPortale}` : "Valori non letti";
          }
          if (tab && !ferma()) this.aperturaFine(ep, firma, letto);
        }
        au.labFatto = true;
        if (!ferma() && referti) await this.caricaReferti({ ferma, aspetta, auto: true });
      } finally {
        window.removeEventListener("pagehide", via);
        if (this._auto === au) this._auto = null;
        this.render();
      }
      return { lab: leggiVal, letto };
    }
    fermaAuto() { if (this._auto) this._auto.stop = true; }
    // (Fix 3.99.3) Il segno delle letture da sé (autoCarica.v1: la firma del laboratorio letta, «letti alle») e quelle non
    // riuscite (autoFalliti.v1) sono del MEDICO: nel localStorage del gestionale, per tutte le sue schede. Una pagina
    // «solo Esami» letta da un altro (soloQui) non lascia lì niente: un'infermiera che apre il paziente sul PC del medico
    // segnava la firma come letta, e poi il medico, aprendolo, non leggeva da sé (serveLab: la stessa firma) e la Tabella
    // diceva «letti alle» con l'ora di lei. Lì i segni stanno nella scheda (tabStore, sessionStorage: come i valori letti;
    // la pagina d'accesso li toglie), con la stessa regola (serveLab, riprovaDaSolo).
    autoTutti() { return this.soloQui() ? (tabStore.get(AUTO_QUI, null) || {}) : (store.get(AUTO_CARICA, {}) || {}); }
    autoScrivi(t) { if (this.soloQui()) tabStore.set(AUTO_QUI, t); else store.set(AUTO_CARICA, t); }
    labLettoQui(ep, firma, ora = Date.now()) {
      if (!this.soloQui()) return labLetto(ep, firma, ora);
      if (!ep || typeof firma !== "string") return;
      const t = this.autoTutti();
      t[ep] = { ...(t[ep] || {}), ts: ora, lab: firma, parz: ora, letto: ora };
      this.autoScrivi(t);
    }
    fallitoQui(ep, id, extra = {}) {
      if (!this.soloQui()) return segnaFallito(ep, id, extra);
      if (!ep || !id) return;
      const f = tabStore.get(FALLITI_QUI, null) || {}, k = ep + "|" + id;
      const r0 = f[k], r = r0 && extra.firma !== undefined && r0.firma !== extra.firma ? null : r0;
      f[k] = { ...(r || {}), ts: Date.now(), n: ((r && r.n) || 0) + 1, ...extra };
      tabStore.set(FALLITI_QUI, f);
    }
    togliFallitoQui(ep, id) {
      if (!this.soloQui()) return togliFallito(ep, id);
      const f = tabStore.get(FALLITI_QUI, null) || {};
      if (f[ep + "|" + id]) { delete f[ep + "|" + id]; tabStore.set(FALLITI_QUI, f); }
    }
    fallitoDi(ep, id) { return this.soloQui() ? (tabStore.get(FALLITI_QUI, null) || {})[ep + "|" + id] || null : fallito(ep, id); }
    // (3.99.4: «riprovaLetturaQui», non «riprovaQui»: quel nome è già di «↻ Riprova i mancanti» degli ordini, 44-panel-ordine.js —
    // con lo stesso nome nella stessa classe questo lo copriva, e gli ordini si rompevano)
    riprovaLetturaQui(ep, id, firma, ora = Date.now()) {
      if (!this.soloQui()) return riprovaDaSolo(ep, id, firma, ora);
      const r = this.fallitoDi(ep, id);
      if (!r) return true;
      if (r.altro) return false;
      if (firma !== undefined && r.firma !== firma) return true;
      return r.n === 1 && ora - (r.ts || 0) >= RIPROVA_MS;
    }
    serveLabQui(ep, firma, labInPagina, aMeta, ora = Date.now()) {
      if (!this.soloQui()) return serveLab(ep, firma, labInPagina, aMeta, ora);
      const prima = this.autoTutti()[ep] || {};
      return !!labInPagina && (firma !== prima.lab || (!!aMeta && ora - (prima.parz || 0) >= PARZ_MS)) && this.riprovaLetturaQui(ep, "lab", firma, ora);
    }
    // (la Tabella esami, 54: la decisione all'apertura e il suo segno — qui solo il ponte verso le sue funzioni)
    aperturaTabella(x) { return tabellaApertura(this, x); }
    aperturaFine(ep, firma, letto) { tabellaAperturaFine(ep, firma, letto); }
    // Un ordine al lavoro, di qualunque paziente: il motore che gira (o un giro
    // da riprendere), una scheda d'ordine viva, una conferma in sospeso, i fogli
    // che passano alla stampa.
    // (un motore che manda, qui o altrove; non un ordine in coda o le etichette che aspettano)
    ordineInCorso() { return this.giroQui() || motoreOvunque() || !!tabStore.get("confirm.v1", null) || wizardOpen; }
    // …finito l'ordine, il caricamento riparte da sé
    autoDopoOrdine(opts = {}) {
      if (this._autoAttende) return;
      this._autoAttende = setInterval(() => {
        if (this.ordineInCorso()) return;
        clearInterval(this._autoAttende); this._autoAttende = null;
        this.autoCarica(opts).catch(() => {});
      }, 3000);
    }

    txtKey(id) { return `reftxt.${this.episodeId || "x"}.${id}`; }

    // Il referto sta nel portale (ECG, radiologia): si apre col link del
    // gestionale — lo stesso clic del medico — in una scheda DIETRO. Là la
    // pagina lo scarica e lo mostra da sé, e lo script del portale ne passa
    // una copia; la scheda si chiude. Nessuna richiesta nostra.
    async refertoDalPortale(e) {
      if (INFERMERIA || this.soloQui()) throw new StopError("Non in questa build", "il portale");
      // con chi è e cosa si è chiesto: là, fra i PDF che il portale mostra, si tiene il suo
      const chi = this.identitaPaz();
      const r = await ask({ t: "apriRefertoSotto", url: e.url, id: e.id, ep: this.episodeId, pk: this.chiavePaz(),
        nome: chi.nome, cfImp: chi.cfImp, nascita: chi.nascita, titolo: shortLabel(e.label || "") });
      if (!r || !r.ok) throw new StopError("Portale non aperto", (r && r.why) || "estensione non raggiungibile");
      // (intanto l'ha preso un'altra scheda, o il telefono: è già fra i salvati)
      let s = r.salvato ? { ok: true, esito: "letto" } : null;
      if (!r.salvato) {
        this.log(`${now()}  ${shortLabel(e.label)}: lo apro nel portale, in una scheda dietro`);
        // quanto aspetta il service worker: 30 secondi, e 10 per un PDF in ritardo
        const fine = Date.now() + 42e3;
        while (Date.now() < fine) {
          await sleep(900);
          s = await ask({ t: "esitoSotto", tabId: r.tabId });
          if (!s || !s.ok || (s.esito !== "attesa" && s.esito !== "lettura" && !(s.esito === "tempo" && s.tardi))) break;
        }
      }
      if (!s || !s.ok || s.esito !== "letto") {
        const perche = {
          login: "il portale chiede di entrare: aprilo una volta e fai l'accesso",
          tempo: "il portale non l'ha mostrato in tempo", attesa: "il portale non l'ha mostrato in tempo",
          nonportale: "il link non ha portato al portale (sessione del gestionale?)",
          nonTrovato: "il portale l'ha aperto, ma il PDF non si vede da qui",
          altro: "il portale ha mostrato solo referti di un altro paziente: non tenuti",
          chiusa: "la scheda del portale è stata chiusa", altrove: "la scheda del portale è andata altrove",
        }[s && s.esito] || (s && s.esito) || "nessuna risposta dall'estensione";
        const x = new StopError("Referto non letto dal portale", perche);
        if (s && s.diag) x.diag = s.diag;
        throw x;
      }
      const g = await ask({ t: "getRef", id: e.id, ep: this.episodeId });
      if (!(g && g.ok && g.data)) throw new StopError("Referto letto ma non ritrovato", "riprova");
      this.refCache = { ...(this.refCache || {}), [e.id]: Math.round(g.data.length * 3 / 4) || 1 };
      return Uint8Array.from(atob(g.data), (c) => c.charCodeAt(0)).buffer;
    }

    // Un tocco su un referto lo apre LÌ, sotto la sua riga: il testo di
    // radiologia ed ECG (dell'ECG solo il referto scritto). Se non c'è ancora,
    // il tocco è il gesto che lo prende: in fila (due alla volta), lo tiene e
    // ne legge il testo. Un secondo tocco lo richiude. Gli altri documenti,
    // senza testo, si aprono nella loro scheda; il PDF è sempre a un tocco
    // (↗ PDF), anche quando il testo non esce.
    // Il referto senza testo nel pannello: salvato si apre nel visore; se non
    // lo è ancora lo si prende (la stessa fila, due alla volta), si guarda di
    // chi è, e poi il visore. Non riuscendo, il documento del gestionale.
    async apriNelVisore(e) {
      if ((this.refCache || {})[e.id]) return this.openReferto(e.id);
      if (this.refBusy?.[e.id] === true || (this.refCoda && this.refCoda.has(e.id))) return;
      try {
        const r = await this.inFila(e, () => this.scaricaReferto(e));
        this.refBusy[e.id] = false;
        this.render();
        if (!(await this.vediReferto(e, r.buf, true))) return this.openReferto(e.id);
      } catch (err) {
        this.refertoRotto(e, err);
        this.render();
        return this.openReferto(e.id);
      }
    }
    async espandi(id) {
      const e = this.esiti.find((x) => x.id === id);
      if (!e) return;
      if (!this.soloQui()) segnaVisti(this.episodeId, [id]);   // (Fix 3.99.3: «visto» è del medico — mai da una pagina «solo Esami» di un altro)
      // TC, ecografie, RM, visite: niente testo, il PDF nel visore (preso prima, se manca)
      if (hasExt() && !testoAuto(e)) return this.apriNelVisore(e);
      if (this.espanso === undefined) this.espanso = this._autoAperto || null;   // da qui decide il medico
      if (this.espanso === id) { this.espanso = null; this.render(); return; }
      const tipo = refertoTipo(e);
      const t0 = tabStore.get(this.txtKey(id), null);
      const testo = t0 && !t0.soloId ? t0 : null;   // salvato senza testo: il tocco lo legge
      // non letto la volta scorsa: il documento si apre, invece del testo che non c'è
      if (!testo && typeof this.refBusy?.[id] === "string") return this.openReferto(id);
      if (!testo && tipo !== "rx" && tipo !== "ecg") return this.openReferto(id);
      this.espanso = id;
      this.render();
      if (testo || this.refBusy?.[id] === true || (this.refCoda && this.refCoda.has(id))) return;
      try {
        const r = await this.inFila(e, () => this.scaricaReferto(e));
        const l = await this.leggiTesto(e, r.buf);
        this.refBusy[id] = false;
        if (l.vuoto) {
          // I referti sono PDF di testo: se il testo non esce lo sbaglio è del
          // lettore. Si apre il PDF, e la diagnosi dice com'è fatto (la
          // struttura, mai il contenuto) per correggerlo.
          const diag = `${l.letto.motivo ? `${l.letto.motivo} · ` : ""}${pdfDiag(r.buf)}`;
          this.segnaDiagnosi({ cosa: `referto ${shortLabel(e.label)} (${e.sistema || "?"})`, url: e.url, html: "", diag, quando: now() });
          this.log(`${now()}  ${shortLabel(e.label)}: testo non letto — si apre il PDF [${diag}]`);
          if (this.espanso === id) this.espanso = null;
          this.render();
          return this.openReferto(id);
        }
      } catch (err) {
        // Non letto: si dice perché (sul pallino e nel Registro) e il
        // documento si apre lo stesso, con lo stesso tocco — non al secondo.
        this.refertoRotto(e, err);
        if (this.espanso === id) this.espanso = null;
        this.render();
        return this.openReferto(id);
      }
      this.render();
    }

    // The list shows only WHAT, never the text: at discharge the doctor knows
    // which sheet he wants, and reading it here would only cost him a scroll.
    // «Aperti»: prima di scrivere la dimissione, una riga sola con quello che
    // è ancora aperto — esami in attesa (con l'ora della richiesta), referti
    // non arrivati o non visti, promemoria, valori segnati o nuovi fuori
    // range. Solo quando c'è qualcosa, non blocca niente, e dice di quando è
    // la lettura. Copre quello che il pannello sa: la pagina del paziente e
    // gli ordini partiti da qui («ordinati da qui» se la pagina non l'ha letta).
    apertiHtml() {
      const ep = this.epDiQuesta();
      if (!ep) return "";
      const st = statoEsami(statoDi(ep));
      const voci = [];
      if (st) {
        for (const e of st.esami.filter((x) => !x.fatto).sort((a, b) => (a.ts || 0) - (b.ts || 0))) {
          voci.push(`${frase(e.label)}${e.tipo === "lab" ? "" : " non refertato"}${e.ts ? ` (${hhmm(e.ts)})` : ""}`);
        }
        for (const e of st.nuovi) if (e.tipo !== "lab") voci.push(`${frase(e.label)}: referto da leggere`);
      }
      const daFare = dfAperte(ep).length;
      if (daFare) voci.push(`Da fare: ${daFare}`);
      const segnati = Object.keys(leggiSegni(this.chiaveNota())).length;
      if (segnati) voci.push(segnati === 1 ? "1 valore segnato" : `${segnati} valori segnati`);
      if (st && st.valoriFuoriTot) voci.push(`${st.valoriFuoriTot === 1 ? "1 valore nuovo" : `${st.valoriFuoriTot} valori nuovi`} fuori range, non letti`);
      if (!voci.length) return "";
      const MAX = 8, vedi = voci.length > MAX ? [...voci.slice(0, MAX - 1), `e altri ${voci.length - MAX + 1}`] : voci;
      const coda = [st && st.soloQui && st.esami.length ? "ordinati da qui" : "", st && st.letto ? `letto alle ${hhmm(st.letto)}` : ""].filter(Boolean);
      return `<div class="aperti" role="status" title="${esc(voci.join("\n"))}"><b>Aperti:</b> ${vedi.map(esc).join(" · ")}${
        coda.length ? ` <span class="apl">· ${esc(coda.join(" · "))}</span>` : ""}</div>`;
    }
