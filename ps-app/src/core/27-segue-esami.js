//@frammento 27-segue-esami.js — AGGIORNA DA SOLO · I MIEI PAZIENTI: lo stato degli esami raccolto gratis (la lista dell'area
//@ e ogni pagina del paziente letta), i tempi veri (tempi.v1), «chi sei» nella colonna Medico, la riga sotto ogni paziente,
//@ il riassunto per il service worker (extension/segue-sw.js) e le letture che lui chiede (lista, paziente, Risultati, referto).
  // ===================================================== AGGIORNA DA SOLO
  // Deciso dal medico (dicembre 2026; regola 15 del README, com'è adesso):
  // gli esami e i referti dei SUOI pazienti si tengono aggiornati da soli, con
  // meno richieste possibili. Qui la parte della pagina:
  //  1. RACCOLTA, gratis. Ogni lista dell'area che il medico carica porta, riga
  //     per riga, le icone degli esami di tutti (le legge il diario delle icone:
  //     DiarioIcone.listaEsami, un lettore solo); ogni pagina del paziente letta
  //     — da lui, dal telefono, da una lettura da sé — porta le sue richieste
  //     (richiestePagina, 26). Da lì, per richiesta: il tipo, «in attesa» /
  //     «risultati» / «refertato», quando l'abbiamo vista la prima volta e
  //     quando è cambiata, i codici del catalogo (stato.v1, `seg`). Una riga
  //     della lista si lega a un paziente solo per numero: l'episodio del suo
  //     link, uguale al PSO_ID di ogni sua icona, un assistito solo; se no si
  //     salta. Mai per nome.
  //  2. I TEMPI VERI (tempi.v1): per tipo (POC, laboratorio, ECG/consulenza,
  //     immagini) gli ultimi 40 minuti fra «in attesa» e «pronto», solo se
  //     l'avvistamento prima era al più 10 minuti prima. Niente del paziente.
  //  3. CHI SEI: il codice con cui si entra nel gestionale («A+») non è il nome
  //     della colonna Medico («COGNOME NOME»). Lo si impara solo da un gesto
  //     suo: la «Presa in carico» cliccata da lui in questa scheda, e la pagina
  //     dopo con una presa in carico nuova in cima — quel NOMINATIVO è lui. O a
  //     mano (⋯: «Chi sei nella colonna Medico?»). Per codice: un altro utente
  //     non è mappato, e niente parte da sé.
  //  4. Il RIASSUNTO per il service worker (segueRiassunto) e le LETTURE che
  //     lui chiede (segueEsegui): una GET alla volta, da una scheda viva del
  //     gestionale, con fetchDoc/fetchPdf (l'origine, il cancello del motore)
  //     e solo indirizzi che il gestionale ha dato.
  const SEG_CHI = "segue.chi.v1";         // { [codice dell'operatore]: { nome, ts, via: "presa"|"scelta" } } — per PC, resta
  const SEG_MEDICI = "segue.medici.v1";   // { ts, nomi } i medici dell'ultima lista (per la scelta a mano); se ne va col turno
  const SEG_LISTA = "segue.lista.v1";     // { ts, url, k, semplice } l'ultima lista dell'area caricata (sua o nostra)
  const SEG_TEMPI = "tempi.v1";           // { poc: [min], lab: [...], ecg: [...], img: [...] } — senza pazienti, resta
  const SEG_PRESA = "segue.presa.v1";     // (tabStore) la «Presa in carico» cliccata qui: { ep, ts, op, n, ultimo }
  const SEG_TIPI = ["poc", "lab", "ecg", "img"];
  const SEG_TEMPI_N = 40, SEG_TEMPI_MIN = 8;
  const SEG_TEMPI_DEF = { poc: 15, lab: 40, ecg: 10, img: 60 };
  const SEG_CAMPIONE_MS = 10 * 60e3;      // un campione solo se l'avvistamento prima era al più 10 minuti prima
  const SEG_PRESA_MS = 10 * 60e3;
  const SEG_PARZ_PRIMA = 6 * 60e3, SEG_PARZ_OGNI = 8 * 60e3, SEG_PARZ_MAX = 45 * 60e3, SEG_PARZ_UGUALI = 2;
  const SEG_R_MAX = 60, SEG_F_MAX = 60;
  // (3.99.4) Un esame «in attesa» guida la rilettura della lista solo fino al suo tempo atteso più un'ora: dopo
  // (una lastra in ritardo, una richiesta annullata) non si rilegge più niente per lui — la riga sotto il paziente
  // dice «non più seguito», e ↻ Rileggi resta.
  const SEG_ATT_OLTRE = 60 * 60e3;
  let SEG_OP = "";                        // il codice dell'operatore della testata di questa pagina

  // ---- la parte pura (test/nodo/segue-*.mjs)
  // «Rossi  mario» → «ROSSI MARIO»: maiuscole e spazi, l'ordine resta (uguale «esattamente», normalizzato)
  const segNorm = (t) => String(t || "").replace(/\s+/g, " ").trim().toUpperCase();
  // l'impronta del nome di un medico (FNV-1a): nello stato non si tiene il nome, solo questa
  function segImpronta(t) {
    const s = segNorm(t);
    if (!s) return "";
    let h = 0x811c9dc5;
    for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
    return "m" + h.toString(36);
  }
  const segPoc = (codici, nomi) => (codici || []).some((c) => /^POC/i.test(c)) || (nomi || []).some((n) => /\bPOC/i.test(n));
  // il tipo di una richiesta dall'icona della lista (e dai codici del titolo)
  function segTipoIcona(b, codici, nomi, prima) {
    if (b === "radiologia.png") return "img";
    if (b === "consulenza.png") return "ecg";
    if (b === "laboratorio.png" || b === "prenotata.gif") return segPoc(codici, nomi) ? "poc" : "lab";
    if (b === "erogata.gif") return (prima && prima.t) || (segPoc(codici, nomi) ? "poc" : "lab");
    return (prima && prima.t) || "";
  }
  const SEG_STATO_ICONA = { "laboratorio.png": "att", "radiologia.png": "att", "consulenza.png": "att", "prenotata.gif": "att", "erogata.gif": "ris" };
  const segRango = (st) => (st === "att" ? 0 : st === "ris" ? 1 : st === "ref" ? 2 : -1);
  const segPronto = (st) => st === "ris" || st === "ref";
  // il tipo di un referto dal suo sistema: LIS laboratorio, RIS immagini, il resto «altro» (ECG, consulenze)
  const segTipoRef = (sis, b) => (/LIS/i.test(sis || "") ? "lab" : /RIS/i.test(sis || "") || b === "foto.png" ? "img" : "ecg");
  // Le righe della lista (DiarioIcone.listaEsami) → per episodio quello che la riga dice; le righe che non si
  // legano con certezza si saltano, col perché.
  function segRaccoltoLista(righe) {
    const tenute = new Map(), scarti = [], doppi = new Set();
    for (const r of righe || []) {
      const ep = String((r && r.ep) || "");
      const icone = ((r && r.icone) || []).filter((i) => i && !i.altra);
      const rcs = icone.filter((i) => i.k === "rcs" && SEG_STATO_ICONA[i.b]), ref = icone.filter((i) => i.k === "ref" && i.f);
      const assistiti = new Set(icone.filter((i) => i.k === "rcs" || i.k === "ref").map((i) => i.as).filter(Boolean));
      let perche = "";
      if (!ep || !/^[\w.-]{1,40}$/.test(ep)) perche = "senza episodio";
      else if (rcs.some((i) => i.p !== ep)) perche = "un'icona di un altro episodio";
      else if (assistiti.size > 1) perche = "due assistiti nella stessa riga";
      else if (rcs.some((i) => !/^\d{1,15}$/.test(String(i.r || "")))) perche = "una richiesta senza numero";
      if (perche) { scarti.push(perche); continue; }
      if (tenute.has(ep)) { doppi.add(ep); continue; }
      const rich = {};
      for (const i of rcs) {
        const st = SEG_STATO_ICONA[i.b], prima = rich[i.r];
        const t = segTipoIcona(i.b, i.c, i.nomi, prima);
        // (la stessa richiesta due volte: conta la meno avanti — un prelievo pronto e uno no è «a metà»)
        if (prima && segRango(prima.st) <= segRango(st)) continue;
        rich[i.r] = { t: t || (prima && prima.t) || "lab", st, c: (i.c || []).slice(0, 12), nomi: (i.nomi || []).slice(0, 8) };
      }
      const refs = {};
      for (const i of ref) refs[i.f] = { s: String(i.s || "").slice(0, 20), b: i.b === "foto.png" ? "img" : "ref" };
      tenute.set(ep, { ep, medico: segNorm(r.medico || ""), rich, ref: refs });
    }
    for (const ep of doppi) { tenute.delete(ep); scarti.push("due righe dello stesso episodio"); }
    return { righe: [...tenute.values()], scarti };
  }
  // Le richieste della pagina del paziente (richiestePagina) → la stessa forma
  function segVistaPagina(righe) {
    const rich = {};
    for (const r of righe || []) {
      if (!r || !r.rid) continue;
      const tipi = (r.esami || []).map((e) => e[0]), nomi = (r.esami || []).map((e) => e[1]);
      const t = tipi.includes("img") ? "img" : tipi.includes("ecg") ? "ecg" : segPoc([], nomi) ? "poc" : "lab";
      const st = r.fatto === "referto" ? "ref" : r.fatto === "risultati" ? "ris" : "att";
      const prima = rich[r.rid];
      if (prima && segRango(prima.st) <= segRango(st)) continue;
      rich[r.rid] = { t, st, nomi: nomi.slice(0, 8), ...(r.ts ? { rp: r.ts } : {}) };
    }
    return { rich };
  }
  // Un avvistamento (una lista, o una pagina del paziente) sopra quello che si sapeva. Restituisce lo stato
  // nuovo, gli ARRIVI (in attesa → pronto, un referto o un'immagine nuova, una richiesta nuova già pronta) e i
  // campioni dei tempi. La prima volta che si vede un paziente è il riferimento: niente arrivi.
  // `fonte`: "lista" (le icone che spariscono contano: il referto è arrivato) o "pagina".
  function segAvvista(seg0, vista, ora, fonte = "lista") {
    const prima = seg0 && typeof seg0 === "object" ? seg0 : {};
    const seg = { ...prima, r: { ...(prima.r || {}) }, f: { ...(prima.f || {}) } };
    const base = !prima.prima;
    const arrivi = [], campioni = [];
    const campiona = (p, ts) => { if (p.st === "att" && ts - (p.v || 0) <= SEG_CAMPIONE_MS && SEG_TIPI.includes(p.t)) campioni.push({ t: p.t, min: (ts - (p.rp || p.p || ts)) / 60e3 }); };
    // i referti e le immagini nuove (solo la lista li porta per numero)
    let refNuovi = 0;
    for (const [id, v] of Object.entries((vista && vista.ref) || {})) {
      if (seg.f[id]) continue;
      seg.f[id] = { s: v.s || "", b: v.b || "ref", p: ora };
      refNuovi++;
      if (!base) arrivi.push({ ref: id, t: segTipoRef(v.s, v.b) });
    }
    const viste = (vista && vista.rich) || {};
    for (const [rid, v] of Object.entries(viste)) {
      const p = seg.r[rid];
      if (!p) {
        seg.r[rid] = { t: v.t, st: v.st, c: v.c || [], n: v.nomi || [], p: ora, x: ora, v: ora, ...(v.rp ? { rp: v.rp } : {}) };
        if (!base && segPronto(v.st)) arrivi.push({ rid, da: "", a: v.st, t: v.t });
        continue;
      }
      const n = { ...p, v: ora, t: p.t || v.t, ...(v.c && v.c.length ? { c: v.c } : {}), ...(v.nomi && v.nomi.length ? { n: v.nomi } : {}), ...(v.rp ? { rp: v.rp } : {}) };
      // solo avanti: la lista può restare indietro di un momento sul diario (mai pronto in uno e in attesa nell'altro)
      if (segRango(v.st) > segRango(p.st)) {
        campiona(p, ora);
        n.st = v.st; n.x = ora;
        if (!base) arrivi.push({ rid, da: p.st, a: v.st, t: n.t });
      }
      seg.r[rid] = n;
    }
    // Nella lista una richiesta refertata perde la sua icona e compare il referto (visto nel diario di un turno
    // vero: 84 + 74 + 22 casi, nessuno contrario): sparita, con un referto o un'immagine nuova da quando la si era
    // vista, è «refertata»; sparita e basta, senza niente di nuovo, non si dice: fuori dal conto.
    if (fonte === "lista") {
      const ultimoRef = Math.max(0, ...Object.values(seg.f).map((x) => x.p || 0));
      for (const [rid, p] of Object.entries(seg.r)) {
        if (viste[rid] || (p.st !== "att" && p.st !== "ris")) continue;
        if (refNuovi || ultimoRef > (p.v || 0)) {
          campiona(p, ora);
          seg.r[rid] = { ...p, st: "ref", x: ora, via: 1 };
          if (!base) arrivi.push({ rid, da: p.st, a: "ref", t: p.t });
        } else seg.r[rid] = { ...p, st: "via", x: ora };
      }
      seg.lista = ora;
    } else seg.pag = ora;
    if (!seg.prima) seg.prima = ora;
    if (vista && typeof vista.med === "string") seg[fonte === "lista" ? "medL" : "medP"] = { h: segImpronta(vista.med), ts: ora };
    if (arrivi.length) seg.arr = ora;
    const pota = (o, max) => Object.fromEntries(Object.entries(o).sort((a, b) => (b[1].v || b[1].p || 0) - (a[1].v || a[1].p || 0)).slice(0, max));
    seg.r = pota(seg.r, SEG_R_MAX);
    seg.f = pota(seg.f, SEG_F_MAX);
    return { seg, arrivi, campioni };
  }
  // È suo? La colonna Medico della lista, o l'ultima presa in carico della pagina: la più recente delle due.
  function segMio(seg, h) {
    if (!seg || !h) return false;
    const l = seg.medL, p = seg.medP;
    const ultima = !l ? p : !p ? l : (p.ts || 0) > (l.ts || 0) ? p : l;
    return !!ultima && !!ultima.h && ultima.h === h;
  }
  // I tempi: gli ultimi 40 per tipo, in minuti
  function segTempiAggiungi(tempi, campioni) {
    const t = { ...(tempi && typeof tempi === "object" ? tempi : {}) };
    for (const c of campioni || []) {
      if (!SEG_TIPI.includes(c.t) || !(c.min > 0 && c.min < 600)) continue;
      t[c.t] = [...(Array.isArray(t[c.t]) ? t[c.t] : []), Math.round(c.min * 10) / 10].slice(-SEG_TEMPI_N);
    }
    return t;
  }
  function segTempoAtteso(tempi, tipo) {
    const l = tempi && Array.isArray(tempi[tipo]) ? tempi[tipo].filter((x) => Number.isFinite(x)) : [];
    if (l.length < SEG_TEMPI_MIN) return SEG_TEMPI_DEF[tipo] ?? SEG_TEMPI_DEF.lab;
    const o = [...l].sort((a, b) => a - b), m = o.length >> 1;
    return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
  }
  // un esame in attesa da troppo (il suo tempo atteso più un'ora): non guida più nessuna lettura
  const segAttesaFinita = (r, tempi, ora) => r.st === "att" && ora - (r.rp || r.p || 0) > segTempoAtteso(tempi, r.t) * 60e3 + SEG_ATT_OLTRE;
  // quando un esame in attesa dovrebbe essere pronto (il primo): 0 se niente aspetta (o aspetta da troppo)
  function segDovuto(seg, tempi, ora = Date.now()) {
    let d = 0;
    for (const r of Object.values((seg && seg.r) || {})) {
      if (r.st !== "att" || segAttesaFinita(r, tempi, ora)) continue;
      const t = (r.rp || r.p || 0) + segTempoAtteso(tempi, r.t) * 60e3;
      if (!d || t < d) d = t;
    }
    return d;
  }
  // Le finestre Risultati a metà da rileggere: la prima volta 6 minuti dopo, poi ogni 8; basta quando è completa,
  // quando arriva il referto del laboratorio, dopo due letture uguali, o dopo 45 minuti.
  function segParziali(seg, ora) {
    const out = [];
    const refLab = Object.values((seg && seg.f) || {}).filter((f) => segTipoRef(f.s, f.b) === "lab").map((f) => f.p || 0);
    for (const [a, m] of Object.entries((seg && seg.ris) || {})) {
      if (!m || !m.parz || !m.url) continue;
      const da = m.da || m.ts || 0;
      if ((m.uguali || 0) >= SEG_PARZ_UGUALI || ora - da > SEG_PARZ_MAX || refLab.some((p) => p > da)) continue;
      out.push({ a, url: m.url, quando: (m.ts || 0) + ((m.n || 1) <= 1 ? SEG_PARZ_PRIMA : SEG_PARZ_OGNI) });
    }
    return out;
  }
  // Una finestra Risultati letta (da chiunque: l'apertura, ↻ Rileggi, il telefono, una lettura da sé): il segno
  // che vale per tutti. `parz`: un analita senza valore, o «parziale».
  function segRisSegna(m0, rows, url, ora, meta) {
    const righe = Array.isArray(rows) ? rows : [];
    const parz = righe.some((r) => !String((r && r.valore) ?? "").trim() || /parz/i.test(String((r && r.stato) || "")));
    const h = JSON.stringify(righe.map((r) => [r && r.nome, r && r.valore, r && r.stato]));
    const m = m0 || {};
    const uguali = m.parz && parz && m.h === h ? (m.uguali || 0) + 1 : 0;
    const mt = meta || m.meta;   // (la data e il nome del prelievo, dalla pagina: la colonna giusta nella scheda clinica)
    return { ts: ora, parz, h, url: url || m.url || "", ...(mt ? { meta: mt } : {}), ...(parz ? { da: m.parz ? m.da || m.ts || ora : ora, n: m.parz ? (m.n || 1) + 1 : 1, uguali } : {}) };
  }
  // Chi sei, dalla «Presa in carico»: il segno lasciato dal clic (ep, codice, quante prese e l'ultima) e la
  // pagina dopo. Il nome solo se la pagina è dello stesso episodio e dello stesso codice, entro 10 minuti, e
  // in cima c'è una presa in carico che prima non c'era.
  function segImparaPresa(segno, pag, ora) {
    if (!segno || !pag || ora - (segno.ts || 0) > SEG_PRESA_MS || ora < (segno.ts || 0)) return "";
    if (!pag.ep || pag.ep !== segno.ep || !pag.op || pag.op !== segno.op) return "";
    const prese = (pag.prese || []).filter((p) => p && p.ts && segNorm(p.nome));
    if (prese.length <= (segno.n || 0)) return "";
    const ultima = prese.reduce((a, b) => (b.ts > a.ts ? b : a));
    if (segno.ultimo && ultima.ts <= segno.ultimo) return "";
    const nome = segNorm(ultima.nome);
    const parole = nome.split(" ").length;
    return parole >= 2 && parole <= 4 && nome.length <= 60 ? nome : "";
  }
  // La riga sotto il paziente: in attesa (dal tempo della richiesta), pronti (all'ora in cui li abbiamo visti).
  // Gli arrivi dopo l'ultima apertura del medico in evidenza. Testo e HTML (lo stile dei segni Lab · ECG · RX).
  const SEG_NOME = { poc: "POC", lab: "Lab", ecg: "ECG", img: "RX" };
  const SEG_CLASSE = { poc: "lab", lab: "lab", ecg: "ecg", img: "img" };
  function segEtichetta(r) {
    const nomi = (r.n || []).map((x) => nomeEsame(x).replace(/\s*\([A-Za-z0-9]{1,12}\)\s*$/, "")).filter(Boolean);
    if (r.t === "img" && nomi.length) {
      // «TC TORACE SENZA MDC» → «TC torace»: le prime due parole che dicono che cosa (non «senza», «mdc», i numeri)
      const w = nomi[0].split(" ").filter((x) => x && !/^(SENZA|CON|MDC|MEZZO|CONTRASTO|IN|DI|DEL|DELLA|E|\d+)$/i.test(x)).slice(0, 2).map((x, i) => (x.length <= 3 && /^[A-Z0-9-]+$/.test(x) ? x : i ? x.toLowerCase() : x[0] + x.slice(1).toLowerCase()));
      return w.join(" ") + (nomi.length > 1 ? ` +${nomi.length - 1}` : "");
    }
    if (r.t === "ecg") return nomi.some((x) => /ELETTROCARDIOGRAMM|\bECG\b/i.test(x)) || !nomi.length ? "ECG" : "Consulenza";
    return SEG_NOME[r.t] || "Lab";
  }
  function segLinea(s, ora = Date.now(), tempi = null) {
    const seg = s && s.seg;
    // (i tempi veri di questo PC: quando un'attesa è «troppa» — la parte pura li riceve, la pagina li legge)
    if (!tempi) { try { tempi = typeof store !== "undefined" ? store.get(SEG_TEMPI, {}) : {}; } catch { tempi = {}; } }
    if (!seg || !seg.r) return null;
    const visto = Math.max(seg.visto || 0, 0);
    const att = [], pronti = [];
    for (const r of Object.values(seg.r)) {
      const nome = segEtichetta(r);
      if (r.st === "att") att.push({ nome, t: r.t, da: r.rp || r.p || 0, finita: segAttesaFinita(r, tempi, ora) });
      else if (segPronto(r.st)) pronti.push({ nome, t: r.t, st: r.st, x: r.x || 0, nuovo: (r.x || 0) > visto && (seg.prima || 0) < (r.x || 0) });
    }
    if (!att.length && !pronti.length) return null;
    att.sort((a, b) => a.da - b.da);
    pronti.sort((a, b) => b.x - a.x);
    const parola = (p) => (p.st === "ref" ? (p.t === "img" ? "refertata" : "refertato") : p.t === "img" ? "immagini" : "pronto");
    const fine = (x) => (x.finita ? ", non più seguito" : "");
    const a = att.slice(0, 3).map((x) => `${x.nome}${x.da ? ` (da ${minDa(x.da, ora)} min${fine(x)})` : x.finita ? " (non più seguito)" : ""}`);
    const pr = pronti.slice(0, 3).map((p) => `✓ ${p.nome} ${parola(p)}${p.x ? ` ${hhmm(p.x)}` : ""}`);
    const testo = [att.length ? `in attesa: ${a.join(" · ")}${att.length > 3 ? ` +${att.length - 3}` : ""}` : "", pr.join(" · ")].filter(Boolean).join(" · ");
    const nuovo = pronti.some((p) => p.nuovo);
    const html = `<span class="esl${nuovo ? " nuovo" : ""}" title="${esc(testo)}">${
      att.length ? `<span class="eslw">in attesa:</span> ${att.slice(0, 3).map((x) => `<span class="eslx es-${SEG_CLASSE[x.t] || "lab"} att"${x.finita ? ` title="in attesa da troppo: non più seguito da sé (↻ Rileggi legge sempre)"` : ""}>${esc(x.nome)}${x.da ? ` <i>${attesaTesto(minDa(x.da, ora))}${x.finita ? " · non più seguito" : ""}</i>` : ""}</span>`).join(" ")}${att.length > 3 ? ` +${att.length - 3}` : ""}` : ""}${
      att.length && pronti.length ? `<span class="eslsep">·</span>` : ""}${
      pronti.slice(0, 3).map((p) => `<span class="eslx es-${SEG_CLASSE[p.t] || "lab"} ok${p.nuovo ? " nuovo" : ""}">✓ ${esc(p.nome)} ${parola(p)}${p.x ? ` <i>${hhmm(p.x)}</i>` : ""}</span>`).join(" ")}</span>`;
    return { testo, html, nuovo };
  }

  // ---- la memoria (localStorage del gestionale: tutte le schede)
  const segChi = () => { const c = store.get(SEG_CHI, {}); return c && typeof c === "object" && !Array.isArray(c) ? c : {}; };
  const segNomeMio = (op = SEG_OP) => (op && segChi()[op] && segChi()[op].nome) || "";
  function segScriviChi(op, nome, via) {
    if (!op) return false;
    const c = segChi();
    if (nome) c[op] = { nome: segNorm(nome).slice(0, 60), ts: Date.now(), via };
    else delete c[op];
    return store.set(SEG_CHI, c);
  }
  // Più pazienti nello stesso giro (una lista): una lettura e una scrittura sola di stato.v1
  function segScriviStati(fn) {
    const tutti = statoTutti(), ora = Date.now();
    let cambiati = 0;
    for (const ep of fn.eps) {
      const s = fn.cambia(ep, { ...(tutti[ep] || {}) });
      if (!s) continue;
      tutti[ep] = { ...s, agg: ora };
      cambiati++;
    }
    if (!cambiati) return 0;
    const tieni = Object.entries(tutti).sort((a, b) => (b[1].agg || 0) - (a[1].agg || 0)).slice(0, PATIENTS_MAX);
    store.set(STATO, Object.fromEntries(tieni));
    return cambiati;
  }
  function segTempiMetti(campioni) {
    if (!campioni || !campioni.length) return;
    store.set(SEG_TEMPI, segTempiAggiungi(store.get(SEG_TEMPI, {}), campioni));
  }
  // la testata: «Salve! Sei connesso come Utente Medico: A+» (come reportOperatore)
  function segOperatore(doc = document) {
    try {
      const giro = doc.body && doc.createTreeWalker ? doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT) : null;
      for (let n = giro && giro.nextNode(), k = 0; n && k < 4000; n = giro.nextNode(), k++) {
        if (!/connesso come/i.test(n.nodeValue)) continue;
        const m = /connesso come[^:]*:\s*([^<\n]{1,60})/i.exec(n.nodeValue);
        return m ? m[1].replace(/\s+/g, " ").trim() : "";
      }
    } catch { /* niente */ }
    return "";
  }
  // le prese in carico della pagina del paziente (tr#EPME): quando e chi
  function segPrese(doc) {
    return [...doc.querySelectorAll('tr[id="EPME"]')].map((tr) => ({ ts: (istanteRiga(tr) || {}).ts || 0, nome: tr.querySelector('input[name="NOMINATIVO"]')?.value || "" }));
  }

  // ---- la raccolta
  // Una lista dell'area (la sua, caricata; o la nostra, letta): lo stato di tutti i pazienti noti della lista.
  function segRaccogliLista(doc, url, via) {
    const DI = globalThis.DiarioIcone;
    if (!DI || typeof DI.listaEsami !== "function") return null;
    const ora = Date.now();
    const { righe, scarti } = segRaccoltoLista(DI.listaEsami(doc));
    const noti = new Set(tuttiPazienti().map((p) => p.ep));
    const tenute = righe.filter((r) => noti.has(r.ep));
    let arrivi = 0;
    const campioni = [];
    segScriviStati({ eps: tenute.map((r) => r.ep), cambia: (ep, s) => {
      const r = tenute.find((x) => x.ep === ep);
      const x = segAvvista(s.seg, { rich: r.rich, ref: r.ref, med: r.medico }, ora, "lista");
      arrivi += x.arrivi.length;
      campioni.push(...x.campioni);
      return { ...s, seg: x.seg };
    } });
    segTempiMetti(campioni);
    const medici = [...new Set(righe.map((r) => r.medico).filter((m) => m && m.split(" ").length >= 2))].slice(0, 20);
    if (via === "pagina") store.set(SEG_MEDICI, { ts: ora, nomi: medici });
    const testa = areaInTesta(doc);
    let semplice = false;
    try { const u = new URL(url); semplice = /\/menuPso\.do$/i.test(u.pathname) && [...u.searchParams.keys()].join() === "MVPG" && u.searchParams.get("MVPG") === "PsoPazientiAmbulatorio"; } catch { /* no */ }
    // (la nostra lettura non cambia «quale lista»: è la sua)
    const prima = store.get(SEG_LISTA, null);
    store.set(SEG_LISTA, via === "pagina" ? { ts: ora, url: semplice ? url : "", k: testa ? testa.k : "", semplice } : { ...(prima || {}), ts: ora });
    return { n: tenute.length, saltate: righe.length - tenute.length + scarti.length, scarti, arrivi, campioni: campioni.length };
  }
  // La pagina di un paziente letta (da chiunque): dentro leggiStatoPagina (26), con le sue righe già lette.
  function segRaccogliPagina(s, righe, doc, ora) {
    const prese = segPrese(doc).filter((p) => p.ts);
    const ultima = prese.length ? prese.reduce((a, b) => (b.ts > a.ts ? b : a)) : null;
    const x = segAvvista(s.seg, { ...segVistaPagina(righe), ...(ultima ? { med: ultima.nome } : {}) }, ora, "pagina");
    segTempiMetti(x.campioni);
    return x.seg;
  }
  // Il medico ha aperto la pagina (davanti, non una lettura dietro): gli arrivi non sono più «nuovi»
  function segVisto(ep) { if (ep) scriviStato(ep, (s) => (s.seg ? { ...s, seg: { ...s.seg, visto: Date.now() } } : null)); }
  // Una finestra Risultati letta (52 leggiPrelievo, e le nostre)
  function segRisLetto(ep, a, rows, url, meta) {
    if (!ep || !a) return;
    scriviStato(ep, (s) => {
      const seg = { ...(s.seg || {}) }, ris = { ...(seg.ris || {}) };
      ris[a] = segRisSegna(ris[a], rows, url, Date.now(), meta);
      const tieni = Object.entries(ris).sort((x, y) => (y[1].ts || 0) - (x[1].ts || 0)).slice(0, 20);
      return { ...s, seg: { ...seg, ris: Object.fromEntries(tieni) } };
    });
  }

  // ---- per il service worker: il riassunto, dopo ogni pagina
  function segueRiassunto(ora = Date.now()) {
    const op = SEG_OP, nome = segNomeMio(op), h = nome ? segImpronta(nome) : "";
    const tempi = store.get(SEG_TEMPI, {}), miei = [];
    if (h) for (const p of tuttiPazienti()) {
      if (!p || !p.ep || p.arch || !p.url) continue;
      const s = statoDi(p.ep), seg = s && s.seg;
      if (!segMio(seg, h)) continue;
      const pend = Object.values(seg.r || {}).filter((r) => r.st === "att").length;
      miei.push({ ep: p.ep, url: p.url, pend, parz: segParziali(seg, ora), dovuto: segDovuto(seg, tempi, ora),
        arr: (seg.arr || 0) > (s.letto || 0) ? seg.arr : 0, letto: s.letto || 0 });
    }
    const L = store.get(SEG_LISTA, null);
    return { op, mappato: !!nome, miei: miei.slice(0, 40), lista: L ? { ts: L.ts || 0, url: L.semplice ? L.url || "" : "", k: L.k || "" } : null };
  }
  let SEG_SW = null;   // l'ultima risposta del service worker: lo stato dell'interruttore, per il menu
  function segueDi(extra = {}) {
    if (!hasExt()) return Promise.resolve(null);
    return ask({ t: "segueRiassunto", r: segueRiassunto(), ...extra }).then((r) => { if (r && r.ok) SEG_SW = r.stato || null; return r; }).catch(() => null);
  }

  // ---- all'avvio di ogni pagina del gestionale (le schede del medico, non quelle di un ordine o del telefono)
  function segueQui(doc, url, pageType) {
    try {
      if (pageType === "login") { segueDi({ pagina: "login" }); return; }
      // Una pagina senza la testata («Sei connesso come…»: la finestra Risultati aperta a parte, la pagina della
      // dimissione, un «Denied») non dice niente di chi è connesso: niente cambia — né chi sei, né il riassunto,
      // né il «riparto» dopo una pagina inattesa (quello lo dà solo una pagina normale, con la testata).
      const op = segOperatore(doc);
      if (!op) return;
      SEG_OP = op;
      const ep = pageType === "patient" ? findEpisodeId(doc, url) : "";
      // la «Presa in carico» di prima, in questa scheda: la pagina dopo dice chi sei
      const segno = tabStore.get(SEG_PRESA, null);
      if (segno) {
        const mvpg = mvpgDi(doc, url);
        if (ep && !eListaArea(doc, url)) {
          const nome = segImparaPresa(segno, { ep, op: SEG_OP, prese: segPrese(doc) }, Date.now());
          if (nome && segScriviChi(SEG_OP, nome, "presa")) { try { PANNELLO?.log(`${now()}  Aggiorna da solo: imparato chi sei nella colonna Medico, dalla tua presa in carico`); } catch { /* niente */ } }
          tabStore.del(SEG_PRESA);
        } else if (!/PsoEpisodioMedico/i.test(mvpg || url)) tabStore.del(SEG_PRESA);
      }
      let lista = false;
      if (eListaArea(doc, url)) lista = !!segRaccogliLista(doc, url, "pagina");
      if (ep && !eListaArea(doc, url)) segVisto(ep);
      segueDi({ pagina: "ok", ...(lista ? { lista: true } : {}) });
    } catch (e) { segnaErrore("aggiorna da solo", { dove: "avvio", perche: String(e && e.message || e).slice(0, 160) }); }
  }
  // Dall'avvio della pagina (bootGestionale, le schede del medico): dopo che la pagina ha letto quello che
  // legge (lo stato del paziente), e quando il diario delle icone c'è (un content script suo, caricato dopo).
  function segueAvvia(pageType) {
    if (!hasExt()) return;
    if (pageType !== "login") { seguePresaAscolta(); segueInputAscolta(); segueAscolta(); }
    let giri = 0;
    const vai = () => {
      if (pageType !== "login" && eListaArea(document, location.href) && !globalThis.DiarioIcone && ++giri < 10) return setTimeout(vai, 200);
      segueQui(document, location.href, pageType);
    };
    setTimeout(vai, 0);
  }
  // la «Presa in carico» cliccata da lui (un clic vero, in questa scheda): il segno per la pagina dopo
  function seguePresaAscolta() {
    const segna = () => {
      const ep = findEpisodeId(document, location.href);
      if (!ep || !SEG_OP) return;
      const prese = segPrese(document).filter((p) => p.ts);
      tabStore.set(SEG_PRESA, { ep, ts: Date.now(), op: SEG_OP, n: prese.length, ultimo: Math.max(0, ...prese.map((p) => p.ts)) });
    };
    document.addEventListener("click", (e) => {
      if (!e.isTrusted) return;
      const t = e.target && e.target.closest ? e.target.closest('input[name="PresaCarico"], button[name="PresaCarico"], a[href*="PsoEpisodioMedicoInserisci"], [onclick*="PsoEpisodioMedicoInserisci"]') : null;
      if (t) segna();
    }, true);
  }
  // i suoi gesti nelle schede del gestionale: il service worker non legge da sé dopo 20 minuti senza niente
  let segInputUltimo = 0;
  function segueInputAscolta() {
    const dici = (e) => {
      if (!e.isTrusted || !hasExt()) return;
      const ora = Date.now(), scrive = e.type === "keydown" && eCampo(e.target);
      if (!scrive && ora - segInputUltimo < 30e3) return;
      if (scrive && ora - segInputUltimo < 5e3) return;
      segInputUltimo = ora;
      ask({ t: "segueInput", ...(scrive ? { scrive: true } : {}) }).catch(() => {});
    };
    document.addEventListener("pointerdown", dici, { capture: true, passive: true });
    document.addEventListener("keydown", dici, { capture: true, passive: true });
  }

  // ---- le letture che chiede il service worker: da questa scheda, contate GET per GET
  const segSA = (u, path) => { try { const x = new URL(u, location.href); return x.origin === location.origin && path.test(x.pathname) && !/[?&](ccsForm|Insert|Delete|Update)=/i.test(x.search) ? x : null; } catch { return null; } };
  function segueUrlBuono(j) {
    if (!j || typeof j.url !== "string") return false;
    if (j.k === "lista") { const x = segSA(j.url, /\/menuPso\.do$/i); return !!x && [...x.searchParams.keys()].join() === "MVPG" && x.searchParams.get("MVPG") === "PsoPazientiAmbulatorio"; }
    if (j.k === "paziente") { const x = segSA(j.url, /\/menuPsoEpisodio\.do$/i); return !!x && x.searchParams.get("MVPG") === "PsoEpisodioClinicoAmbulatorio" && !!j.ep && x.searchParams.get("EPISODIO_ID") === j.ep; }
    if (j.k === "ris") { const x = segSA(j.url, /RcsAccessiRisultatiElenco\.do$/i); return !!x && !!j.a && x.searchParams.get("RCS_ACCESSO_ID") === j.a; }
    if (j.k === "ref") { const x = segSA(j.url, /Sa4ViewerExtRedirect\.do$/i); return !!x && !!j.id && x.searchParams.get("REFERTO_ID") === j.id; }
    return false;
  }
  // (3.99.4) UNA lettura alla volta fra TUTTE le schede del gestionale (il segno nella memoria del PC: un segno di
  // più di 3 minuti è di una scheda chiusa a metà, e non vale), e ogni lettura ha 75 secondi in tutto: allo
  // scadere la GET in volo si interrompe e nessun'altra parte (il service worker aspetta 90 secondi: quando lui
  // dice «non ha risposto in tempo», di qui non parte più niente). Così due letture non si sovrappongono mai.
  const SEG_CORRE = "segue.corre.v1", SEG_CORRE_MS = 3 * 60e3, SEG_SCADENZA = 75e3;
  // un referto letto da sé: al più 2 passi dopo il rinvio (3 GET), e solo documenti (fetchPdf `stretto`)
  const SEG_REF_PASSI = 2;
  // Una risposta che non è la pagina attesa — l'accesso, «Denied», un rinvio fuori dall'ospedale (o la rete che
  // non arriva), HTTP 401/403/407 — ferma TUTTO «Aggiorna da solo» finché il medico non carica lui una pagina
  // normale del gestionale (segueQui, con la testata). Mai riprovare contro una sessione scaduta.
  const segFermati = (perche, req = 1) => ({ ok: false, req, login: true, fermo: true, esito: `${perche}: fermo finché non apri tu una pagina del gestionale` });
  // (TypeError: solo quello di fetch — la rete, o un rinvio verso un'altra origine che il browser non lascia leggere)
  const segErroreFerma = (e) => !!e && (((e instanceof TypeError || e.name === "TypeError") && /fetch|network|load failed/i.test(String(e.message || "")))
    || /fuori dall'ospedale|su un altro server|Sessione scaduta|Non raggiungibile|HTTP 40[137]\b/i.test(String(e.head || e.message || "")));
  const segGet = (url, conta) => { conta.get++; return fetchDoc(url, { signal: conta.signal }); };
  async function segueEsegui(j) {
    if (LAVORO || PONTE_VALORI || PONTE_CARTELLA || PONTE_TERAPIA || PONTE_ACCETTA || PONTE_LISTA) return { no: "lavoro" };
    // (una scheda senza la testata — la finestra Risultati aperta a parte — non sa chi è connesso: un'altra scheda)
    if (!SEG_OP) return { no: "testata" };
    if (classify(document) === "login") return { no: "login", login: true };
    if (staScrivendo(true)) return { no: "scrive" };
    if (motoreOvunque()) return { no: "motore" };
    if (!segueUrlBuono(j)) return { ok: false, req: 0, scarta: true, esito: "indirizzo inatteso: niente letto" };
    const c = store.get(SEG_CORRE, null), ora = Date.now();
    if (c && ora - (c.ts || 0) < SEG_CORRE_MS && ora >= (c.ts || 0)) return { no: "corre" };
    const io = ora.toString(36) + Math.random().toString(36).slice(2, 8);
    store.set(SEG_CORRE, { ts: ora, io });
    const ctl = new AbortController();
    const tid = setTimeout(() => ctl.abort(new DOMException("Timeout", "TimeoutError")), SEG_SCADENZA);
    const conta = { get: 0, n: 0, max: SEG_REF_PASSI, signal: ctl.signal };
    try {
      if (j.k === "lista") return await segueLeggiLista(j, conta);
      if (j.k === "paziente") return await segueLeggiPaziente(j, conta);
      if (j.k === "ris") return await segueLeggiRis(j, conta);
      if (j.k === "ref") return await segueLeggiRef(j, conta);
      return { ok: false, req: 0, scarta: true, esito: "lettura sconosciuta" };
    } catch (e) {
      const req = Math.max(1, conta.get);
      if (segErroreFerma(e)) return segFermati(`risposta inattesa (${String(e?.head || e?.message || e).slice(0, 60)})`, req);
      return { ok: false, req, esito: `non riuscita (${String(e?.head || e?.message || e).slice(0, 80)})` };
    } finally {
      clearTimeout(tid);
      if ((store.get(SEG_CORRE, null) || {}).io === io) store.del(SEG_CORRE);
    }
  }
  async function segueLeggiLista(j, conta) {
    const prima = store.get(SEG_LISTA, null);
    const { doc, url } = await segGet(j.url, conta);
    if (classify(doc) === "login") return segFermati("il gestionale chiede l'accesso", conta.get);
    if (!eListaArea(doc, url)) return segFermati("non è arrivata la lista dell'area", conta.get);
    const testa = areaInTesta(doc);
    // (rileggerla non cambia l'area: se la testata dice un'altra area, qualcuno l'ha cambiata — niente si scrive)
    if (!testa || !prima || !prima.k || testa.k !== prima.k) return { ok: false, req: conta.get, area: true, esito: "la lista dice un'altra area: niente letto" };
    const r = segRaccogliLista(doc, url, "lettura");
    if (!r) return { ok: false, req: conta.get, esito: "la lista non si legge (manca il diario delle icone)" };
    return { ok: true, req: conta.get, esito: `lista letta: ${r.n} pazienti${r.arrivi ? `, ${r.arrivi} arrivi` : ", niente di nuovo"}${r.saltate ? `, ${r.saltate} righe saltate` : ""}` };
  }
  async function segueLeggiPaziente(j, conta) {
    const s0 = statoDi(j.ep);
    // (letta dopo l'arrivo — da lui, dal telefono, da un'altra lettura: non si rilegge)
    if (s0 && (s0.letto || 0) >= (j.dal || 0) && j.dal) return { ok: true, req: 0, saltato: true, esito: "già letta dopo l'arrivo", poi: await segueCosaManca(j.ep, null, "").catch(() => []) };
    const { doc, url } = await segGet(j.url, conta);
    if (classify(doc) === "login") return segFermati("il gestionale chiede l'accesso", conta.get);
    const ep = findEpisodeId(doc, url);
    if (classify(doc) === "patient" && ep && ep !== j.ep) {
      segnaErrore("aggiorna da solo", { motivo: "la pagina letta è di un altro episodio", chiesto: j.ep, avuto: ep });
      return { ok: false, req: conta.get, altro: true, esito: "ERRORE: la pagina è di un altro episodio — paziente tolto dalle letture da sé per il turno" };
    }
    if (classify(doc) !== "patient" || ep !== j.ep) return segFermati("il gestionale non ha dato la pagina del paziente", conta.get);
    leggiStatoPagina(j.ep, doc, url);
    const poi = await segueCosaManca(j.ep, doc, url);
    return { ok: true, req: conta.get, poi, esito: `pagina letta; da leggere: ${poi.filter((x) => x.k === "ris").length} finestre Risultati, ${poi.filter((x) => x.k === "ref").length} referti` };
  }
  // Che cosa la copia di questo PC non ha ancora, della pagina appena letta: le finestre Risultati non lette
  // (né da noi, né da una lettura riuscita con questa firma del laboratorio; una letta a metà la rilegge il
  // giro dei parziali, segParziali) e i referti non di laboratorio non
  // ancora salvati. Senza la pagina (già letta da altri): quello che si era annotato.
  async function segueCosaManca(ep, doc, url) {
    if (!doc) {
      const s = statoDi(ep);
      return Array.isArray(s?.seg?.poi) ? s.seg.poi : [];
    }
    const es = esitiModel(doc, url).filter((e) => !e.storico);
    const firma = firmaLab(doc, url);
    const prima = (store.get(AUTO_CARICA, {}) || {})[ep] || {};
    const marks = (statoDi(ep)?.seg?.ris) || {};
    const ris = prima.lab === firma ? [] : es.filter((e) => e.kind === "valori" && !marks[e.id]).map((e) => ({ k: "ris", ep, a: e.id, url: e.url, meta: risMeta(e) }));
    const refAll = es.filter((e) => e.kind === "referto" && refertoTipo(e) !== "lab" && riprovaDaSolo(ep, e.id) && !nelPortale(e));
    const lr = hasExt() && refAll.length ? (await ask({ t: "listRef", ep, ids: refAll.map((e) => e.id) }).catch(() => null)) || {} : {};
    const salvati = lr.cached || {};
    const ref = refAll.filter((e) => !salvati[e.id]).slice(0, 6).map((e) => ({ k: "ref", ep, id: e.id, url: e.url, sistema: String(e.sistema || "").slice(0, 20), label: String(e.label || "").slice(0, 120), when: e.when || "" }));
    // il laboratorio è letto tutto quando ogni finestra è letta e ogni referto del laboratorio era già nella lettura di prima
    let refLabPrima = [];
    try { refLabPrima = JSON.parse(prima.lab || "{}").ref || []; } catch { /* niente */ }
    const refLab = es.filter((e) => e.kind === "referto" && refertoTipo(e) === "lab").map((e) => e.id);
    const lab = { firma, ris: ris.map((x) => x.a), ok: refLab.every((id) => refLabPrima.includes(id)) };
    const poi = [...ris, ...ref];
    scriviStato(ep, (s) => ({ ...s, seg: { ...(s.seg || {}), poi, lab } }));
    if (!ris.length && lab.ok && prima.lab !== firma && es.some((e) => e.kind === "valori")) labLetto(ep, firma);
    return poi;
  }
  // ---- CHI È, in una lettura da sé (3.99.4). Una lettura da sé gira in una scheda che può mostrare un ALTRO
  // paziente: niente della sua identità viene dalla pagina di quella scheda (nomeInPagina, la sua chiave). Viene
  // dal LAVORO: l'episodio per cui è stata chiesta, e il nome che l'elenco dei pazienti (la lista dell'area, la
  // sua pagina) ha dato a quell'episodio. La scheda clinica in cui va: quella già legata all'episodio (p.pk,
  // segnaChiave); se no quella che viene dall'episodio — il codice fiscale della finestra, se no il suo nome.
  // Mai «nome:» della pagina aperta. Un dubbio: niente si scrive, e il perché.
  function segChiaveLettura(p, cf) {
    const nome = normNome(p && p.name);
    if (!p || !nome) return { no: "l'episodio non ha un nome nell'elenco dei pazienti" };
    const pk = String(p.pk || "");
    if (cf) {
      if (pk.startsWith("cf:") && pk !== "cf:" + cf) return { no: "il codice fiscale della finestra non è quello della scheda dell'episodio" };
      return { chiave: "cf:" + cf, nome: String(p.name).trim() };
    }
    if (pk.startsWith("cf:")) return { chiave: pk, nome: String(p.name).trim() };
    if (pk && pk !== "nome:" + nome) return { no: "la scheda dell'episodio porta un altro nome" };
    return { chiave: "nome:" + nome, nome: String(p.name).trim() };
  }
  // Una lettura da sé si AGGIUNGE a una scheda salvata, mai la sostituisce: solo se la scheda è di questo paziente
  // con certezza — letta per lo stesso episodio (ep o epRis), o con lo stesso codice fiscale e un nome in comune —
  // e niente la contraddice (un altro codice fiscale, un nome che non c'entra). Se no: false, e niente si scrive.
  function segStessaScheda(vecchio, ep, cf, nome) {
    if (!vecchio) return true;
    if (vecchio.cf && cf && vecchio.cf !== cf) return false;
    const suo = chiavePaziente(vecchio.paziente);
    if (!nomiCompatibili(suo, { nome })) return false;
    if (String(vecchio.ep || "") === String(ep) || String(vecchio.epRis || "") === String(ep)) return true;
    return !!(vecchio.cf && cf && vecchio.cf === cf && suo && normNome(nome));
  }
  // il dubbio sull'identità: nel registro degli errori (solo numeri, mai il nome), e il paziente esce dalle letture da sé
  function segDubbio(j, perche, req) {
    segnaErrore("identita", { ts: Date.now(), ep: String(j.ep), accesso: String(j.a || j.id || ""), da: "aggiorna da solo", motivo: perche });
    return { ok: false, req, altro: true, esito: `ERRORE: ${perche} — niente salvato, paziente tolto dalle letture da sé per il turno` };
  }
  async function segueLeggiRis(j, conta) {
    const s = statoDi(j.ep), m = s?.seg?.ris?.[j.a];
    // (letta da poco da qualcun altro, e completa: niente)
    if (m && !m.parz && !j.parz) return { ok: true, req: 0, saltato: true, esito: "finestra Risultati già letta", ...segRisDopo(j) };
    if (j.parz && m && Date.now() - (m.ts || 0) < SEG_PARZ_PRIMA - 30e3) return { ok: true, req: 0, saltato: true, esito: "finestra Risultati appena letta da un'altra parte", ...segRisDopo(j) };
    // chi è: dal lavoro, prima di chiedere niente
    const p = tuttiPazienti().find((x) => x && x.ep === j.ep);
    if (!p || !normNome(p.name)) return { ok: false, req: 0, scarta: true, esito: "non so di chi è l'episodio: niente letto" };
    const { doc } = await segGet(j.url, conta);
    if (classify(doc) === "login") return segFermati("il gestionale chiede l'accesso", conta.get);
    // (una finestra Risultati è una tabella del gestionale, anche senza valori: senza nemmeno quella è un'altra pagina)
    if (!doc.querySelector("td.AFCDataTD")) return segFermati("non è arrivata una finestra Risultati", conta.get);
    const { rows, scartate } = parseRisultati(doc);
    if (!rows.length) return { ok: false, req: conta.get, esito: "la finestra Risultati non ha valori" };
    const cf = cfImpronta(doc);
    const id = segChiaveLettura(p, cf);
    if (id.no) return segDubbio(j, id.no, conta.get);
    // (la data e il nome del prelievo come li dava la pagina: il passo dell'arrivo li porta, una rilettura li ritrova)
    const meta = { id: j.a, url: j.url, label: "", exams: [], when: "", ts: 0, rid: "", ...(j.meta && typeof j.meta === "object" ? j.meta : m?.meta || {}), id: j.a, url: j.url };
    // (l'episodio: le letture dello stesso episodio si sommano nella scheda — unisciStorico, 3.98.7; il nome: dal lavoro)
    const t = prelievoComeTabella({ ...meta, ep: j.ep, nome: id.nome }, rows, cf, scartate);
    if (!t) return { ok: false, req: conta.get, esito: "la finestra Risultati non ha valori" };
    let rifiutata = false;
    const r = await mettiInScheda(id.chiave, t, (vecchio, nuovo) => {
      if (segStessaScheda(vecchio, j.ep, cf, id.nome)) return vecchio ? fondiStorico(vecchio, nuovo) : nuovo;
      rifiutata = true;
      return null;   // (niente si scrive: putStorico senza dati non tocca la scheda)
    }).catch(() => null);
    if (rifiutata) return segDubbio(j, "la scheda salvata sotto quella chiave è di un altro episodio o di un altro paziente", conta.get);
    if (!r || !r.ok) return { ok: false, req: conta.get, esito: "finestra Risultati letta ma non salvata" };
    segnaChiave(j.ep, id.chiave);
    segRisLetto(j.ep, j.a, rows, j.url, meta);
    const parz = statoDi(j.ep)?.seg?.ris?.[j.a]?.parz;
    return { ok: true, req: conta.get, esito: `finestra Risultati letta: ${rows.length} valori${parz ? ", a metà" : ", completa"}`, ...segRisDopo(j) };
  }
  // dopo l'ultima finestra del giro: il laboratorio è letto (la firma della pagina), nessuno lo rilegge
  function segRisDopo(j) {
    const s = statoDi(j.ep), lab = s?.seg?.lab, marks = s?.seg?.ris || {};
    if (lab && lab.firma && lab.ok && (lab.ris || []).every((a) => marks[a])) {
      labLetto(j.ep, lab.firma);
      togliFallito(j.ep, "lab");
      scriviStato(j.ep, (x) => ({ ...x, seg: { ...(x.seg || {}), lab: null } }));
      return { labLetto: true };
    }
    return {};
  }
  async function segueLeggiRef(j, conta) {
    if (!riprovaDaSolo(j.ep, j.id)) return { ok: true, req: 0, saltato: true, esito: "referto già provato: solo a mano" };
    const lr = (await ask({ t: "listRef", ep: j.ep, ids: [j.id] }).catch(() => null)) || {};
    if ((lr.cached || {})[j.id]) return { ok: true, req: 0, saltato: true, esito: "referto già salvato" };
    // chi è: dal lavoro (l'episodio, e il nome e la chiave che l'elenco dei pazienti gli dà), mai dalla pagina aperta
    const p = tuttiPazienti().find((x) => x && x.ep === j.ep);
    if (!p || !normNome(p.name)) return { ok: false, req: 0, scarta: true, esito: "non so di chi è l'episodio: niente letto" };
    const e = { id: j.id, url: j.url, sistema: j.sistema || "", label: j.label || "", when: j.when || "" };
    let buf;
    // (`stretto`: solo il rinvio della pagina e poi documenti — mai un link, un modulo, uno script; ogni GET contata in `conta`)
    try { buf = await (await fetchPdf(j.url, { signal: conta.signal, stretto: true, budget: conta })).blob.arrayBuffer(); } catch (err) {
      if (err && err.portale) { segnaPortale(e); return { ok: true, req: Math.max(1, conta.get), finito: true, esito: "il referto sta nel portale: si legge aprendo il paziente" }; }
      segnaFallito(j.ep, j.id);
      throw err;
    }
    const cfImp = String(p.pk || "").startsWith("cf:") ? p.pk.slice(3) : "";
    const righe = ((await testoPdf(buf).catch(() => null)) || {}).righe || [];
    const id = righe.length ? identitaReferto(righe, { cf: "", cfImp, nome: p.name || "", nascita: "" }) : { esito: "vuoto" };
    if (id.esito === "altro") {
      segnaFallito(j.ep, j.id, { altro: true });
      segnaErrore("identita", { ts: Date.now(), ep: String(j.ep), referto: j.id, via: id.via || "", da: "aggiorna da solo" });
      return { ok: true, req: conta.get, finito: true, esito: "ERRORE GRAVE: il PDF è di un altro paziente — non tenuto" };
    }
    const res = await ask({ t: "cacheRef", id: j.id, ep: j.ep, pk: p.pk || "", data: bufB64(buf), size: buf.byteLength });
    if (!(res && res.ok)) return { ok: false, req: conta.get, esito: `referto non salvato (${(res && res.why) || "memoria"})` };
    if (buf.byteLength) ask({ t: "chiRef", id: j.id, ep: j.ep, chi: id.esito === "ok" ? "ok" : id.esito === "vuoto" ? "vuoto" : "nv", size: buf.byteLength }).catch(() => {});
    togliFallito(j.ep, j.id);
    // il testo di un ECG o di una radiografia nella scheda del paziente: aprendolo è già lì — solo nella scheda di
    // questo episodio (segStessaScheda), mai in quella di un omonimo
    if (righe.length && testoAuto(e)) {
      const mostra = refertoMostrato(e, righe, { nome: p.name || "" });
      const chiave = p.pk || "nome:" + normNome(p.name);
      if (mostra.length && chiave !== "nome:") {
        const vuota = { paziente: { idMPI: "", cognome: "", nome: p.name || "" }, cf: cfImp, epRis: String(j.ep), periodo: "", date: [], righe: [], scartate: [], letto: Date.now() };
        let rifiutata = false;
        await mettiInScheda(chiave, null, (vecchio) => {
          if (!segStessaScheda(vecchio, j.ep, cfImp, p.name)) { rifiutata = true; return null; }
          return refertoInScheda(vecchio, vuota, { id: j.id, quando: j.when || "", titolo: shortLabel(j.label || ""),
            sistema: j.sistema || "", testo: mostra.slice(0, 200).join("\n").slice(0, 20000), mostrato: true, letto: Date.now(), verificato: id.esito === "ok", ep: String(j.ep) });
        }).catch(() => {});
        if (rifiutata) segnaErrore("identita", { ts: Date.now(), ep: String(j.ep), referto: j.id, da: "aggiorna da solo", motivo: "testo del referto non messo in una scheda di un altro episodio" });
      }
    }
    return { ok: true, req: conta.get, esito: `referto salvato${id.esito === "ok" ? " (intestazione verificata)" : ""}` };
  }
  function segueAscolta() {
    try {
      chrome.runtime.onMessage.addListener((m, s, reply) => {
        if (!m || m.t !== "segueEsegui" || (s && s.tab)) return;   // solo dal service worker
        const j = m.job || {};
        segueEsegui(j).then((r) => {
          // una riga nel Registro di questa scheda, senza il paziente
          if (r && !r.no) { try { PANNELLO?.log(`${now()}  Aggiorna da solo · ${SEGUE_COSA[j.k] || j.k} (${String(j.perche || "").slice(0, 60)}): ${r.esito || (r.ok ? "fatto" : "non riuscita")}`); } catch { /* niente */ } }
          // e dopo, il riassunto nuovo (lo stato è cambiato)
          reply({ ...r, riassunto: segueRiassunto() });
        }, (e) => reply({ ok: false, req: 1, esito: String(e?.message || e).slice(0, 80), riassunto: segueRiassunto() }));
        return true;
      });
    } catch { /* niente estensione */ }
  }
  const SEGUE_COSA = { lista: "lista dell'area", paziente: "pagina del paziente", ris: "finestra Risultati", ref: "referto" };
