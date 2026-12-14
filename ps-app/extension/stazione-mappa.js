// (3.99.3) La pagina della stazione: la vista «Mappa» (la mappa del PS condivisa dal PC del medico, quando il medico
// l'ha accesa per questa stazione) e, nella Stampa Infermeria, l'interruttore «Tabella esami nel gestionale».
//
// La mappa arriva dal PC del medico (stazione-sw.js, cmd «mappa») e sta in storage.session («stazione.mappa»): qui si
// legge e si disegna, con lo stesso aspetto di quella del medico (i letti e le aree sulle loro celle, il nome e la
// striscia del triage). Si trascina un paziente in un posto: lo spostamento va in coda (stazioneSposta) e si vede
// subito, col segno «in attesa»; il PC del medico lo fa al suo giro dopo e dice com'è andata — rifiutato: «Non
// applicata: <motivo>», e il paziente torna dov'era (la mappa che arriva è quella vera). Con la mappa vecchia (il PC
// del medico non risponde da un minuto) si vede «non aggiornata dalle HH:MM» e non si trascina.
// (Fix 3.99.3) Da due minuti senza una mappa nuova i nomi non si mostrano più: «Mappa non aggiornata» finché ne arriva
// una (il service worker li toglie anche da storage.session: stzMappaControlla; qui non si aspetta lui, che può dormire).
// Uno spostamento che il PC del medico non ha fatto in due minuti: «Spostamento non fatto: il PC del medico non
// rispondeva».
// Le regole del ridisegno (3.99.0): mai sotto un trascinamento (si ridisegna quando finisce), mai sopra chi scrive.
/* global chiedi, hhmm, el, $ */
(() => {
  const K = "stazione.mappa", VECCHIA = 60e3, SCADE = 2 * 60e3, RIFIUTO_MS = 15e3, SCADUTO_MS = 2 * 60e3;
  const INF = self.PSA_INFERMERIA === true;
  let dati = null, stazione = null, vista = "", trascina = null, daRifare = false, rifiutoVisto = "";

  // ---- l'interruttore della Tabella esami (solo la Stampa Infermeria): chrome.storage.local «infermeria.tabella»
  if (INF) {
    $("tabsec").hidden = false;
    chrome.storage.local.get("infermeria.tabella").then((o) => { $("tabon").checked = o["infermeria.tabella"] === true; }).catch(() => {});
    $("tabon").addEventListener("change", () => { chrome.storage.local.set({ "infermeria.tabella": $("tabon").checked }).catch(() => {}); });
    chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch["infermeria.tabella"]) $("tabon").checked = ch["infermeria.tabella"].newValue === true; });
  }

  // ---- le due viste
  const scegli = (v) => {
    vista = v;
    $("vstampa").setAttribute("aria-pressed", String(v !== "mappa"));
    $("vmappa").setAttribute("aria-pressed", String(v === "mappa"));
    $("mapbox").hidden = v !== "mappa";
    $("stampabox").hidden = v === "mappa";
    disegna();
  };
  $("vstampa").addEventListener("click", () => scegli("stampa"));
  $("vmappa").addEventListener("click", () => scegli("mappa"));

  const fresca = () => !!(dati && dati.m && Date.now() - (dati.ts || 0) < VECCHIA && stazione && stazione.qui && stazione.qui.pc);
  const triage = (t) => (["ROSSO", "ARANCIONE", "AZZURRO", "VERDE", "BIANCO"].includes(t) ? ` tri t-${t.toLowerCase()}` : "");

  function chip(p, attesa) {
    const c = el("div", { className: `stp${triage(p.triage)}${attesa ? " attesa" : ""}`, title: attesa ? `${p.nome} — in attesa del PC del medico` : p.nome });
    c.dataset.ep = p.ep;
    c.append(el("span", { className: "stpn", textContent: p.nome || "paziente" }));
    if (attesa) c.append(el("span", { className: "ora", textContent: "⏳ in attesa" }));
    return c;
  }
  // dove si vede un paziente: lo spostamento in coda vince (si vede subito, col segno)
  function posti() {
    const m = dati.m, coda = new Map((dati.coda || []).map((a) => [a.ep, a]));
    return m.pazienti.map((p) => (coda.has(p.ep) ? { ...p, dove: coda.get(p.ep).dove, attesa: true } : p));
  }

  // «Non applicata: <motivo>», o (uno spostamento scaduto) il suo testo: l'ultimo rifiuto, per un po'
  function rifiuto() {
    const r = ((dati && dati.rifiuti) || []).slice(-1)[0];
    const mostra = !!r && Date.now() - (r.ts || 0) < (r.scaduta ? SCADUTO_MS : RIFIUTO_MS);
    if (mostra && r.aid !== rifiutoVisto) setTimeout(disegna, (r.scaduta ? SCADUTO_MS : RIFIUTO_MS) + 100);
    if (mostra) rifiutoVisto = r.aid;
    const chi = r && dati.m ? (dati.m.pazienti.find((p) => p.ep === r.ep) || {}).nome : "";
    $("mrif").textContent = !mostra ? "" : r.testo ? `${r.testo}${chi ? ` (${chi})` : ""}` : `Non applicata${chi ? ` (${chi})` : ""}: ${r.motivo}`;
    $("mrif").className = mostra ? "msg mrif ko" : "msg mrif";
  }
  function disegna() {
    if (vista !== "mappa") return;
    if (trascina) { daRifare = true; return; }   // (mai sotto il dito)
    const box = $("mappe");
    const s = $("mstato");
    // (Fix 3.99.3) senza una mappa nuova da due minuti: niente nomi, anche se il service worker non li ha ancora tolti
    const scaduta = !!(dati && dati.m) && Date.now() - (dati.ts || 0) > SCADE;
    if (!dati || !dati.m || scaduta) {
      s.className = scaduta || (dati && dati.via === "vecchia") ? "mstato vecchia" : "mstato";
      s.textContent = scaduta || (dati && dati.via === "vecchia")
        ? `Mappa non aggiornata${dati.ts ? ` dalle ${hhmm(dati.ts)}` : ""}: il PC del medico non risponde. I pazienti tornano qui quando arriva una mappa nuova.`
        : dati && dati.via === "pausa" ? "Ferma: sul PC del medico è entrato un altro utente." : dati && dati.via === "spenta" ? "Il medico non la condivide più con questa stazione."
        : "Il medico non la condivide con questa stazione (si accende sul suo PC: Impostazioni → Stazione di stampa).";
      box.replaceChildren();
      rifiuto();
      return;
    }
    const ok = fresca();
    s.className = ok ? "mstato" : "mstato vecchia";
    s.textContent = ok ? `aggiornata alle ${hhmm(dati.ts)} · trascina un paziente nel suo posto` : `non aggiornata dalle ${hhmm(dati.ts)} · il PC del medico non risponde: per ora non si sposta niente`;
    rifiuto();
    const tutti = posti();
    const largo = Math.max(320, box.clientWidth || $("mapbox").clientWidth - 52);
    const parti = [];
    for (const m of dati.m.mappe) {
      const rett = [...m.letti, ...m.aree];
      if (!rett.length) continue;
      const c0 = Math.min(...rett.map((q) => q.c)), r0 = Math.min(...rett.map((q) => q.r));
      const cols = Math.max(...rett.map((q) => q.c + q.w)) - c0, rows = Math.max(...rett.map((q) => q.r + q.h)) - r0;
      const ux = Math.max(14, Math.min(72, Math.floor(largo / cols))), uy = Math.max(12, Math.min(60, Math.round(ux * 0.8)));
      const plan = el("div", { className: "plan" });
      plan.style.height = `${rows * uy}px`;
      plan.style.width = `${cols * ux}px`;
      const metti = (n, q) => { Object.assign(n.style, { left: `${(q.c - c0) * ux + 3}px`, top: `${(q.r - r0) * uy + 3}px`, width: `${q.w * ux - 6}px`, height: `${q.h * uy - 6}px` }); };
      for (const a of m.aree) {
        const dove = `area:${a.id}@${m.k}`, dentro = tutti.filter((p) => p.dove === dove);
        const n = el("div", { className: "starea" }, el("div", { className: "stname", textContent: a.nome }), el("div", { className: "starbody" }, ...dentro.map((p) => chip(p, p.attesa))));
        n.dataset.dove = dove;
        metti(n, a);
        plan.append(n);
      }
      for (const l of m.letti) {
        const dove = `letto:${l.id}@${m.k}`, p = tutti.find((x) => x.dove === dove);
        const n = el("div", { className: `stbed${p ? " occ" : ""}` }, el("div", { className: "stname", textContent: l.nome }), ...(p ? [chip(p, p.attesa)] : []));
        n.dataset.dove = dove;
        metti(n, l);
        plan.append(n);
      }
      parti.push(el("div", { className: "mnome", textContent: m.nome || "Mappa" }), plan);
    }
    const senza = tutti.filter((p) => p.dove === "tray");
    const tray = el("div", { className: "tray" }, el("div", { className: "stname", textContent: `Senza posto${senza.length ? ` · ${senza.length}` : ""}` }), el("div", { className: "starbody" }, ...senza.map((p) => chip(p, p.attesa))));
    tray.dataset.dove = "tray";
    parti.push(tray);
    box.replaceChildren(...parti);
    box.classList.toggle("ferma", !ok);
  }

  // ---- trascinare un paziente in un posto
  const meta = (x, y) => { const t = document.elementFromPoint(x, y); return t && t.closest ? t.closest("[data-dove]") : null; };
  document.addEventListener("pointerdown", (e) => {
    const c = e.target.closest && e.target.closest("#mappe .stp");
    if (!c || !fresca() || e.button !== 0) return;
    const p = dati.m.pazienti.find((x) => x.ep === c.dataset.ep);
    if (!p || (dati.coda || []).some((a) => a.ep === p.ep)) return;
    e.preventDefault();
    const g = el("div", { className: "ghost", textContent: p.nome });
    document.body.append(g);
    trascina = { p, g, sopra: null, x0: e.clientX, y0: e.clientY };
    document.documentElement.classList.add("trascino");
    const muovi = (ev) => {
      g.style.left = `${ev.clientX + 12}px`; g.style.top = `${ev.clientY + 10}px`;
      const t = meta(ev.clientX, ev.clientY);
      if (t !== trascina.sopra) { trascina.sopra?.classList.remove("over"); t?.classList.add("over"); trascina.sopra = t; }
    };
    const fine = async (ev) => {
      document.removeEventListener("pointermove", muovi);
      document.removeEventListener("pointerup", fine);
      document.removeEventListener("pointercancel", fine);
      const t = trascina.sopra;
      t?.classList.remove("over");
      g.remove();
      document.documentElement.classList.remove("trascino");
      const x = trascina;
      trascina = null;
      if (ev.type === "pointerup" && t && t.dataset.dove && t.dataset.dove !== x.p.dove) {
        // si vede subito, col segno; poi decide il PC del medico
        dati = { ...dati, coda: [...(dati.coda || []), { aid: "locale", ep: x.p.ep, dove: t.dataset.dove }] };
        disegna();
        const r = await chiedi({ t: "stazioneSposta", ep: x.p.ep, dove: t.dataset.dove });
        if (!r || !r.ok) {
          // (non è partito: torna dov'era, e il perché — qui, senza rileggere: la stazione non ha scritto niente)
          dati = { ...dati, coda: (dati.coda || []).filter((a) => a.aid !== "locale"), rifiuti: [...(dati.rifiuti || []), { aid: "locale" + Date.now(), ep: x.p.ep, motivo: (r && r.why) || "la stazione non risponde", ts: Date.now() }] };
          disegna();
          return;
        }
        leggi();
        return;
      }
      if (daRifare) { daRifare = false; disegna(); }
    };
    muovi(e);
    document.addEventListener("pointermove", muovi);
    document.addEventListener("pointerup", fine);
    document.addEventListener("pointercancel", fine);
  });

  async function leggi() {
    const o = await chrome.storage.session.get([K, "stazione.stato"]).catch(() => ({}));
    const prima = !!(dati && dati.m);
    dati = o[K] && typeof o[K] === "object" ? o[K] : null;
    stazione = o["stazione.stato"] || stazione;
    const c = !!(dati && dati.m);
    $("viste").hidden = !c && !(dati && dati.via);
    if (!vista) scegli(c ? "mappa" : "stampa");
    else if (!c && vista === "mappa" && !(dati && dati.via)) scegli("stampa");
    else disegna();
    if (c && !prima && vista === "stampa") $("vmappa").textContent = "Mappa ●";
  }
  chrome.storage.onChanged.addListener((ch, area) => { if (area === "session" && (ch[K] || ch["stazione.stato"])) leggi(); });
  setInterval(() => { if (vista === "mappa") disegna(); }, 15e3);   // («non aggiornata»: anche senza niente di nuovo)
  window.addEventListener("resize", () => disegna());
  leggi();
})();
