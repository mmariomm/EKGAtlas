//@frammento 48b-esiti-compatta.js — Panel (segue): la vista «Compatta» dei valori (tabellaCompatta, la sua barra),
//@  la scelta fra «Classica» e «Compatta» (tabellaEsiti) e l'interruttore. La Classica resta tabellaStorico, in 48.
    // Quale vista dei valori: per PC (store), la Compatta se nessuno ha scelto.
    vistaEsiti() {
      return store.get("esiti.vista.v1", "compatta") === "classica" ? "classica" : "compatta";
    }
    // La tabella dei valori nella vista scelta. La Compatta che inciampa non
    // lascia il medico senza valori: si torna alla Classica, che c'è sempre.
    tabellaEsiti(st, nov = null, segni = {}) {
      if (this.vistaEsiti() === "compatta") {
        try { return { ...this.tabellaCompatta(st, nov, segni), compatta: true }; } catch (e) {
          try { this.log?.(`Vista compatta non disegnata (${e && e.message}): uso la classica`); } catch { /* niente */ }
        }
      }
      return { ...this.tabellaStorico(st, nov, segni), compatta: false };
    }

    // LA VISTA COMPATTA. Le stesse righe, le stesse sezioni nello stesso
    // ordine, le stesse celle (data-cella: i segni del medico sono quelli
    // della Classica) — cambia solo come stanno sulla pagina:
    //  · UNA serie di colonne per tutta la vista, il prelievo più recente a
    //    sinistra: lo stesso prelievo sta nella stessa colonna in ogni sezione,
    //    anche dove lì non ha valori (la cella resta bianca);
    //  · le sezioni sono blocchi in colonne di giornale (CSS columns), così
    //    riempiono il pannello senza buchi;
    //  · rosso pieno, con la freccia, per ogni valore fuori range, in ogni
    //    prelievo (deciso dal medico); i valori nel range dei prelievi vecchi
    //    sono più piccoli e grigi. Fuori range è quello che dice il
    //    laboratorio (v.stato): nessuna soglia nostra.
    tabellaCompatta(st, nov = null, segni = {}) {
      const col = st.date.map((d, i) => ({ ...d, i })).reverse();   // il più recente a sinistra
      let conParz = false, conAltro = false;   // (per la legenda: ci sono valori parziali, o valori diversi dal portale?)
      const tutte = righeTabella(st.righe);
      const ambS = sigleAmbigue(tutte);
      const inatteso = (r) => rigaGrezza(r, ambS);
      const simboli = new Map();
      const alterata = (r) => r.valori.some((v) => v && v.v && v.stato);
      const gruppi = raggruppaStorico(tutte)
        .map((g) => ({ ...g, righe: g.righe.filter((r) => !this.soloAlterati || alterata(r)) }))
        .filter((g) => g.righe.length);
      // la colonna: u = ultimo prelievo, p = il precedente, v = i più vecchi
      const tipo = (k) => (k === 0 ? "u" : k === 1 ? "p" : "v");
      // «x10^9/L» del laboratorio si legge ×10⁹/L (solo la scrittura: l'unità è quella)
      const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
      const unita = (u) => String(u || "").replace(/^[x×*]\s?10\s?\^\s?(\d+)/i, (_, e) => "×10" + e.replace(/\d/g, (c) => SUP[c]));

      const d0 = new Date();
      const oggi = `${String(d0.getDate()).padStart(2, "0")}/${String(d0.getMonth() + 1).padStart(2, "0")}/${d0.getFullYear()}`;
      // in testa a ogni colonna, su UNA riga: l'ora se il prelievo è di oggi,
      // se no la data (con l'ora solo sull'ultimo: è la colonna larga; delle
      // altre l'ora è nel passaggio del mouse). «ultimo» accanto all'ora di oggi.
      const testa = col.map((c, k) => {
        const t = tipo(k), diOggi = c.data === oggi;
        const quando = c.ignota ? "?" : diOggi ? c.ora || "oggi" : t !== "u" || !c.ora ? c.data.slice(0, 5) : `${c.data.slice(0, 5)} ${c.ora}`;
        const tip = [k === 0 ? "ultimo prelievo" : "", c.ignota ? "Il gestionale non dà data e ora per questo prelievo" : c.label, c.titolo,
          c.parziale ? "parziale: il laboratorio non ha ancora finito questo prelievo" : ""].filter(Boolean).join(" · ");
        // (un prelievo tutto parziale lo dice qui, una volta — non una «p» su ogni valore)
        return `<th class="c${t}" title="${esc(tip)}">${esc(quando)}${c.parziale ? `<small class="pzc">parziale</small>` : k === 0 && diOggi && !c.ignota ? `<small>ultimo</small>` : ""}</th>`;
      }).join("");
      const colg = `<colgroup><col class="ccn">${col.map((c, k) => `<col class="cc${tipo(k)}">`).join("")}</colgroup>`;

      const riga = (r) => {
        const p = provenienze(r, simboli);
        const um = unita(unitaChiara((r.valori.find((v) => v && v.um) || {}).um || "", r.nome));
        const celle = col.map((c, k) => {
          const t = tipo(k);
          const v0 = r.valori[c.i] || { v: "", stato: 0 };
          if (!v0.v) return `<td class="c${t}"></td>`;
          // (parziale lo dice la testa della colonna, se lo è tutta; il valore solo se è parziale lui e gli altri no)
          const v = c.parziale && v0.parziale ? { ...v0, parziale: false } : v0;
          if (v.parziale) conParz = true;
          if (v.altro) conAltro = true;
          const sg = p.segno(v);
          const daChi = String(v.esame || r.esame || "").trim();
          const n = nov && nov.get(chiaveCol(c))?.get(valKey(r.nome));
          // la stessa identità della cella che usa la Classica: i segni passano da una vista all'altra
          const cella = chiaveCol(c) + "|" + valKey(r.nome) + (eEga(r.esame) ? "|ega" : "") + (!r.mnem && r.nome === r.esame ? "|#" + (r.pos ?? 0) : "");
          const segno = segni[cella] === 2 ? " marca2" : segni[cella] === 1 ? " marca1" : "";
          // La legenda della Compatta sta SUL valore segnato (deciso dal medico): passandoci sopra, subito,
          // cosa vuol dire il segno — «parziale: …», «fatto con …» —, poi unità e range. Le altre celle
          // tengono il title di sempre (unità, range, novità).
          const prov = sg && daChi ? `${sg} fatto con ${daChi}${p.solita ? " — gli altri con " + p.solita : ""}` : "";
          // il portale dice un altro valore: tutt'e due in vista, nella cella — prima la finestra Risultati, sotto il
          // portale, più leggero ma leggibile, con la sua freccia e il suo rosso (nessuno dei due nascosto)
          const altro = v.altro ? testoAltro(v.altro) : "";
          const spiega = v.parziale || prov || altro ? [v.parziale ? "parziale: il laboratorio non ha ancora finito" : "", altro, prov,
            [v.um, v.range].filter(Boolean).join(" · "), v.pct ? v.pct + "%" : "",
            n === "nuovo" ? "nuovo dall'ultima lettura" : n === "cambiato" ? "aggiornato dall'ultima lettura" : ""].filter(Boolean).join("\n") : "";
          const tip = spiega ? "" : [v.um, v.range, v.pct ? v.pct + "%" : "",
            n === "nuovo" ? "nuovo dall'ultima lettura" : n === "cambiato" ? "aggiornato dall'ultima lettura" : ""].filter(Boolean).join(" · ");
          // il fuori range è rosso pieno con la freccia in OGNI prelievo: un valore alterato di ieri
          // non deve sembrare normale. L'ultimo si riconosce dalla colonna (fondo, testa, corpo), non dal rosso.
          const freccia = v.stato ? (v.stato < 0 ? "↓" : "↑") : "";
          // attaccati al numero, nell'angolo della freccia (le cifre restano in colonna): «p» parziale, il segno di provenienza
          // (la «p» la scrive lo stile: il testo della cella resta il valore, anche copiato)
          const apici = `${v.parziale ? `<b class="pz" aria-label="parziale"></b>` : ""}${sg ? `<b class="prov" aria-label="${esc(prov)}">${esc(sg)}</b>` : ""}`;
          return `<td class="c${t}${v.stato ? " fuori" : ""}${altro ? " due" : ""}${v.parziale ? " parz" : ""}${n === "nuovo" ? " nuovo" : n === "cambiato" ? " agg" : ""}${segno}" data-cella="${esc(cella)}"${
            spiega ? ` data-spiega="${esc(spiega)}"` : tip ? ` title="${esc(tip)}"` : ""}><span class="val">${esc(v.v)}${k === 0 && v.pct ? `<span class="pct"> ${esc(v.pct)}%</span>` : ""}<i class="fr">${freccia}${
            apici ? `<sup class="ap">${apici}</sup>` : ""}</i></span>${altro ? `<span class="alt2${v.altro.stato ? " fuori" : ""}">${esc(altro)}</span>` : ""}</td>`;
        }).join("");
        const nome = etichettaRiga(r, ambS);
        return `<tr><th class="ctn${inatteso(r) ? " grezza" : ""}" title="${esc(r.nome)}${r.esame && r.esame !== r.nome ? " — " + esc(r.esame) : ""}${
          r.mnem ? " · " + esc(r.mnem) : ""}${um ? " (" + esc(um) + ")" : ""}"><span class="ctnm">${esc(nome)}</span>${um ? `<span class="ctum">${esc(um)}</span>` : ""}</th>${celle}</tr>`;
      };
      const blocchi = gruppi.map((g) => `<table class="ctb" aria-label="${esc(g.nome)}">${colg}<thead><tr><th class="ctn cts" title="${esc(g.nome)}">${esc(g.nome)}</th>${testa}</tr></thead><tbody>${
        g.righe.map(riga).join("")}</tbody></table>`).join("");
      // quanto è larga, al minimo, una colonna di giornale: il nome e i numeri
      // (fino a tre prelievi le sezioni stanno su tre colonne; da quattro su due)
      const n = col.length;
      // (le larghezze delle colonne sono quelle di col.ccu/ccp/ccv nello stile; --ctn è quella del nome
      // quando il pannello è stretto e la tabella scorre di lato: lì l'ultimo resta fermo accanto al nome)
      const numeri = 78 + (n > 1 ? 58 : 0) + Math.max(0, n - 2) * 52;
      const largo = Math.max(n === 1 ? 260 : 300, 132 + numeri);   // (un prelievo solo: colonne più strette, una in più)
      const nRighe = gruppi.reduce((x, g) => x + g.righe.length, 0);
      return {
        html: `<div class="sttab ctv" style="--ctw:${largo}px;--ctn:${largo - numeri}px">${blocchi}</div>`,
        legenda: [...simboli].map(([esame, segno]) => ({ segno, esame })),
        nRighe, nCol: n, nTot: tutte.length, nAlt: tutte.filter(alterata).length, conParz, conAltro,
      };
    }

    // La barra in cima alla vista compatta: i valori fuori range (uno per
    // analita, il più recente da qualunque fonte), poi i comandi. Una riga sola.
    chipCompatti(st) {
      const ORDINE = ["K", "Na", "Hb", "pH", "Lac", "Trop", "Glu", "Cr", "INR", "PLT"];
      const righe = raggruppaStorico(righeTabella(st.righe)).flatMap((g) => g.righe);   // l'ordine della tabella
      const per = new Map();
      const num = (x) => { const s = String(x || "").replace(",", ".").replace(/%$/, "").trim(); return /^-?\d+(?:\.\d+)?$/.test(s) ? s : null; };
      const dec = (s) => (s.split(".")[1] || "").length;
      righe.forEach((r, pos) => {
        let i = r.valori.length - 1;
        while (i >= 0 && !(r.valori[i] && r.valori[i].v)) i--;
        if (i < 0) return;
        const s = siglaCurata(r.nome) ? sigla(r.nome) : String(r.nome).replace(/\s+/g, " ").trim().split(" ")[0];
        const nuda = s.replace(/^[A-Z]·/, "");
        const ega = eEga(r.esame);
        const x = per.get(nuda);
        // il più recente vince; nello stesso prelievo, il laboratorio prima dell'emogas
        if (x && (x.i > i || (x.i === i && (!x.ega || ega)))) return;
        let k = i - 1;
        while (k >= 0 && !(r.valori[k] && r.valori[k].v)) k--;
        const v = r.valori[i], prima = k >= 0 ? r.valori[k] : null;
        let delta = "";
        const a = num(v.v), b = prima && num(prima.v);
        if (a != null && b != null) {
          const d = Number(a) - Number(b), cifre = Math.max(dec(a), dec(b));
          if (Math.abs(d) >= Math.pow(10, -cifre) / 2) delta = (d > 0 ? "+" : "−") + Math.abs(d).toFixed(cifre);
        }
        // (le due fonti che non coincidono: tutt'e due, e fuori norma se lo è una delle due — il secondo valore non
        // è un risultato in più: la tendenza, «prima», resta quella dei valori della finestra)
        const alt = v.altro && v.altro.v ? { v: v.altro.v, stato: v.altro.stato || 0 } : null;
        per.set(nuda, { sigla: s, nuda, nome: r.nome, v: v.v, stato: v.stato, ...(alt ? { altro: alt } : {}), ega, i, pos: x ? Math.min(x.pos, pos) : pos, delta,
          um: unitaChiara(v.um || "", r.nome), range: v.range || "", prima: prima ? prima.v : "", d: st.date[i], dp: k >= 0 ? st.date[k] : null });
      });
      const ord = (x) => { const j = ORDINE.indexOf(x.nuda); return j < 0 ? 100 + x.pos : j; };
      return [...per.values()].filter((x) => x.stato || (x.altro && x.altro.stato)).sort((a, b) => ord(a) - ord(b));
    }
    barraCompatta(st, t, { nuovi = "", rileggi = "", extra = "" } = {}) {
      const quando = (d) => (!d ? "" : d.ignota ? "ora ignota" : d.label || `${d.data || ""} ${d.ora || ""}`.trim());
      // (passandoci sopra, subito: il valore, quando, il range, quello di prima; «EGA» dice cosa vuol dire)
      const chips = this.chipCompatti(st).map((x) => `<span class="ctc" data-spiega="${esc([
        `${x.sigla} ${x.v}${x.um ? " " + x.um : ""}${x.d ? " — " + quando(x.d) : ""}`, x.altro ? `portale ${x.altro.v}${frecciaDi(x.altro.stato)}: il gestionale e il portale non coincidono` : "",
        x.ega ? "EGA: dall'emogasanalisi, non dal laboratorio" : "",
        x.range ? "range " + x.range : "", x.prima ? `prima ${x.prima}${x.dp ? " — " + quando(x.dp) : ""}` : ""].filter(Boolean).join("\n"))}" data-testo="${esc(`${x.sigla} ${x.v}${x.altro ? " / " + x.altro.v : ""}`)}"><b>${esc(x.sigla)}</b>${
        x.ega ? `<sup aria-label="dall'emogasanalisi">EGA</sup>` : ""} <span class="ctcv">${esc(x.v)}${frecciaDi(x.stato)}${x.altro ? ` / ${esc(x.altro.v)}${frecciaDi(x.altro.stato)}` : ""}</span>${x.delta ? `<span class="ctcd">${esc(x.delta)}</span>` : ""}</span>`);
      const conti = `${t.nTot} ${t.nTot === 1 ? "esame" : "esami"} · ${t.nCol} ${t.nCol === 1 ? "prelievo" : "prelievi"}`;
      const filtro = `<button type="button" class="ctf${this.soloAlterati ? " on" : ""}" id="storfiltro" aria-pressed="${this.soloAlterati ? "true" : "false"}" title="${esc(
        `${conti} (tocca un valore per segnarlo: giallo, poi arancio, poi via)${this.soloAlterati ? ` — ne mostro ${t.nAlt}, quelli con almeno un valore fuori range: un tocco, tutti` : " — un tocco: solo quelli con almeno un valore fuori range"}`)}">solo alterati${
        this.soloAlterati ? ` <span class="ctfn">${t.nAlt}/${t.nTot}</span>` : ""}</button>`;
      return `<div class="ctbar" role="toolbar" aria-label="Valori">
          <div class="ctchips">${
            chips.length ? chips.join("") : `<span class="ctok">Ultimi valori nel range</span>`}<span class="ctpiu" hidden></span></div>
          ${nuovi}${extra}${filtro}${this.interruttoreVista(true)}${rileggi}
        </div>${this.avvisoVista()}`;
    }
    // «Classica | Compatta»: allo stesso posto nelle due viste
    interruttoreVista(compatta) {
      return `<span class="ctsw" role="group" aria-label="Come mostrare i valori" title="Come mostrare i valori">${
        ["classica", "compatta"].map((v) => `<button type="button" data-vista="${v}" aria-pressed="${(v === "compatta") === compatta ? "true" : "false"}">${v === "classica" ? "Classica" : "Compatta"}</button>`).join("")}</span>`;
    }
    // La prima volta che la Compatta si vede, sotto l'interruttore, una riga: «Torni alla vista
    // classica da qui». Resta un minuto (o finché la si chiude, o si usa l'interruttore), poi mai più.
    avvisoVista() {
      const k = "esiti.vista.avviso.v1";
      let a = store.get(k, null);
      if (!a) { a = { ts: Date.now() }; store.set(k, a); }
      return !a.chiuso && Date.now() - (a.ts || 0) < 60e3
        ? `<div class="ctavvr"><span class="ctavv" role="note">Torni alla vista classica da qui<button type="button" id="vistaok" aria-label="Chiudi">×</button></span></div>` : "";
    }
    // Il fumetto del pannello: passandoci sopra (o col fuoco) un elemento con data-spiega, subito —
    // non il title del browser, che arriva dopo un secondo (e intanto si tace, per non fare due fumetti:
    // il title torna al suo posto quando il fumetto si chiude). Lo usano la legenda della Compatta
    // (un valore segnato, un fuori range in cima) e le chip Allergie/Attenzione dell'intestazione.
    legaSpiega() {
      const rimetti = (el) => { if (el && el.dataset.titolo != null) { el.setAttribute("title", el.dataset.titolo); delete el.dataset.titolo; } };
      const chiudi = () => { clearTimeout(this._spT); rimetti(this._spEl); this._spEl = null; this.root.querySelector(".ctspiega")?.remove(); };
      chiudi();
      const apri = (el) => {
        const wrap = this.root.querySelector(".wrap");
        if (!wrap || !el.isConnected) return;
        const box = document.createElement("div");
        box.className = "ctspiega";
        box.setAttribute("role", "tooltip");
        for (const riga of String(el.getAttribute("data-spiega") || "").split("\n")) {
          const d = document.createElement("div");
          d.textContent = riga;
          box.appendChild(d);
        }
        wrap.appendChild(box);
        // sotto l'elemento (sopra, se sotto non c'è posto), sempre dentro la finestra
        const wr = wrap.getBoundingClientRect(), ar = el.getBoundingClientRect(), g = 6;
        const w = box.offsetWidth, h = box.offsetHeight;
        const x = Math.max(g, Math.min(innerWidth - w - g, ar.left));
        const y = ar.bottom + g + h <= innerHeight - g ? ar.bottom + g : ar.top - g - h;
        box.style.left = x - wr.left + "px";
        box.style.top = y - wr.top + "px";
      };
      const entra = (el, subito) => {
        if (!el || el === this._spEl) return;
        chiudi();
        this._spEl = el;
        if (el.hasAttribute("title")) { el.dataset.titolo = el.getAttribute("title"); el.removeAttribute("title"); }
        this._spT = setTimeout(() => { if (this._spEl === el) apri(el); }, subito ? 0 : 60);
      };
      for (const box of this.root.querySelectorAll(".esiti.ctvon, .hdavs")) {
        box.addEventListener("pointerover", (ev) => entra(ev.target?.closest?.("[data-spiega]"), false));
        box.addEventListener("pointerout", (ev) => {
          const el = ev.target?.closest?.("[data-spiega]");
          if (el && el === this._spEl && !el.contains(ev.relatedTarget) && el !== this.root.activeElement) chiudi();
        });
        box.addEventListener("focusin", (ev) => entra(ev.target?.closest?.("[data-spiega]"), true));
        box.addEventListener("focusout", (ev) => { if (ev.target === this._spEl) chiudi(); });
        box.addEventListener("pointerdown", chiudi, true);
      }
    }
    // dopo il disegno: l'interruttore, l'avviso, e quanti valori stanno nella barra
    legaVistaEsiti() {
      this.root.querySelectorAll("[data-vista]").forEach((b) => b.addEventListener("click", () => {
        const v = b.getAttribute("data-vista");
        if (v === this.vistaEsiti()) return;
        store.set("esiti.vista.v1", v);
        const a = store.get("esiti.vista.avviso.v1", null);
        if (a && !a.chiuso) store.set("esiti.vista.avviso.v1", { ...a, chiuso: true });
        this.render();
      }));
      this.root.querySelector("#vistaok")?.addEventListener("click", (e) => {
        e.stopPropagation();
        store.set("esiti.vista.avviso.v1", { ...(store.get("esiti.vista.avviso.v1", null) || {}), chiuso: true });
        e.currentTarget.closest(".ctavvr")?.remove();
      });
      this.legaSpiega();
      const box = this.root.querySelector(".ctchips");
      if (this._ctRO) { this._ctRO.disconnect(); this._ctRO = null; }
      if (!box) return;
      // quanti ne stanno in una riga; gli altri in «+N», scritti nel passaggio del mouse
      const adatta = () => {
        const chips = [...box.querySelectorAll(".ctc")], piu = box.querySelector(".ctpiu");
        if (!piu) return;
        chips.forEach((c) => { c.hidden = false; });
        piu.hidden = true;
        if (box.scrollWidth <= box.clientWidth + 1) return;
        piu.hidden = false;
        let n = chips.length;
        while (n > 0 && box.scrollWidth > box.clientWidth + 1) {
          chips[--n].hidden = true;
          piu.textContent = `+${chips.length - n} altri`;
        }
        piu.title = chips.slice(n).map((c) => c.getAttribute("data-testo")).join(", ");
      };
      adatta();
      if (typeof ResizeObserver !== "undefined") { this._ctRO = new ResizeObserver(() => adatta()); this._ctRO.observe(box); }
    }
