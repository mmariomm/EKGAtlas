//@frammento 78-diagnosi.js — La diagnosi ICD-10 nelle Dimissioni: il catalogo (file a sé dell'estensione, icd10/icd10-im.json),
//@ la ricerca per parole, «copia il codice», «Le tue», i conteggi per giorno (⋯ → Diagnosi), i nomi dei campi della dimissione.
  // ======================================================= DIAGNOSI ICD-10
  // Il medico scrive la diagnosi d'uscita nella pagina di dimissione del
  // gestionale, come CODICE in una casella di testo. In cima alla scheda
  // Dimissioni c'è una casella «Diagnosi ICD-10…»: si scrivono più parole
  // (ordine libero, senza maiuscole né accenti) e restano le voci del catalogo
  // che le contengono tutte — nel testo, nelle inclusioni, o in testa al codice
  // («M75», «m751» senza punto). Un tocco su una riga COPIA il codice (lo
  // incolla lui nel gestionale): PS Assist qui non scrive niente nel gestionale.
  // A ogni copia si annota solo il codice e il testo («Le tue») e +1 nel conto
  // di oggi (⋯ → Diagnosi): mai il paziente, mai l'episodio. Non sono dati del
  // turno: «Dimentica i dati…» non li tocca (RESET_VIA non li nomina).
  //
  // Il catalogo è l'ICD-10-IM (Ministero della Salute e Regione FVG, licenza
  // CC BY-NC-ND 4.0: i testi vanno ALLA LETTERA, con la citazione). Sta in un
  // file suo dell'estensione (tools/icd10.mjs lo prepara), mai in content.js:
  // il pannello lo legge UNA volta per pagina, alla prima ricerca. Se non c'è
  // (non incorporato, o il bookmarklet): «Catalogo ICD-10 non installato».
  //   { v: 1, nome, versione, citazione, licenza, fonte, voci: [[codice, testo, icd9, inclusioni?]] }
  //   (inclusioni: le righe separate da «\n», come nel catalogo)

  // ---------------------------------------------------- le funzioni pure
  // (test/nodo/diagnosi-cerca.mjs le prende da qui fino a «fine delle funzioni pure»)
  const ICD10_FILE = "icd10/icd10-im.json";
  const DIAG_TUE = "diag.tue.v1";        // localStorage: { codice: { c, d, n, ts } } — del medico, non del turno
  const DIAG_GIORNI = "diag.giorni.v1";  // localStorage: { "AAAA-MM-GG": { codice: { n, d } } } — solo conteggi
  const DIAG_CAMPI = "diag.campi.v1";    // localStorage: l'impronta dei campi della dimissione già scritta nel Registro
  const DIAG_TUE_MAX = 300;              // «Le tue» tenute (se ne mostrano DIAG_CHIP)
  const DIAG_CHIP = 8;
  const DIAG_GIORNI_MAX = 400;           // giorni di conteggi tenuti
  const ICD_MAX = 40;                    // righe a schermo
  const DIAG_PERIODI = [["Oggi", 1], ["Ultimi 7 giorni", 7], ["Ultimi 30 giorni", 30]];

  // maiuscolo, senza accenti (una lettera resta una lettera: diagPosizioni ci conta)
  const diagNorm = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  // Le parole scritte: { o: com'è scritta (maiuscola), n: normalizzata }, ≥2 caratteri, senza doppioni. Si spezza
  // su tutto quello che non è lettera, cifra o punto (il punto dei codici); l'apostrofo spezza («dell'arto»).
  function diagParole(q) {
    const out = [], visti = new Set();
    for (const t of String(q ?? "").toUpperCase().split(/[^\p{L}\p{N}.*]+/u)) {
      const o = t.replace(/\*/g, "").replace(/^\.+|\.+$/g, "");
      const n = diagNorm(o);
      if (n.length < 2 || visti.has(n)) continue;
      visti.add(n);
      out.push({ o, n });
    }
    return out;
  }
  // il codice senza punto né asterisco, per cercarlo come lo si scrive («m751» → M75.1)
  const icdCodiceN = (c) => diagNorm(c).replace(/[^A-Z0-9]/g, "");
  // Dove evidenziare: gli intervalli [da, a) nel testo ORIGINALE delle parole trovate (senza accenti né maiuscole).
  function diagPosizioni(testo, parole) {
    const s = String(testo ?? "");
    let n = "";
    const da = [];   // da[k]: l'indice in s del carattere k di n
    for (let i = 0; i < s.length; i++) { const c = diagNorm(s[i]); for (let k = 0; k < c.length; k++) { n += c[k]; da.push(i); } }
    const out = [];
    for (const p of parole) {
      if (!p.n) continue;
      for (let k = n.indexOf(p.n); k >= 0; k = n.indexOf(p.n, k + p.n.length)) out.push([da[k], da[k + p.n.length - 1] + 1]);
    }
    out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const fusi = [];
    for (const x of out) { const u = fusi[fusi.length - 1]; if (u && x[0] <= u[1]) u[1] = Math.max(u[1], x[1]); else fusi.push(x.slice()); }
    return fusi;
  }
  const icdEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // il testo con le parole trovate in <mark> (HTML già sicuro)
  function icdEvidenzia(testo, parole) {
    const s = String(testo ?? "");
    let out = "", da = 0;
    for (const [a, b] of diagPosizioni(s, parole)) { out += icdEsc(s.slice(da, a)) + `<mark>${icdEsc(s.slice(a, b))}</mark>`; da = b; }
    return out + icdEsc(s.slice(da));
  }

  // Il catalogo letto, controllato e preparato UNA volta: il testo normalizzato di ogni voce (codice, testo,
  // inclusioni), così ogni tasto è solo un giro di `includes`. null se il file non è un catalogo.
  function icdPrepara(cat) {
    if (!cat || typeof cat !== "object" || cat.v !== 1 || !Array.isArray(cat.voci)) return null;
    const voci = [], cod = [], txt = [], inc = [];
    for (const v of cat.voci) {
      if (!Array.isArray(v) || typeof v[0] !== "string" || typeof v[1] !== "string" || !v[0]) continue;
      const x = { c: v[0], t: v[1], i9: typeof v[2] === "string" ? v[2] : "", inc: typeof v[3] === "string" ? v[3] : "" };
      voci.push(x);
      cod.push(icdCodiceN(x.c));
      txt.push(diagNorm(x.t));
      inc.push(diagNorm(x.inc));
    }
    if (!voci.length) return null;
    const per = new Map(voci.map((x, k) => [x.c, k]));
    return { voci, cod, txt, inc, per, nome: String(cat.nome || "ICD-10"), versione: String(cat.versione || ""), citazione: String(cat.citazione || ""), licenza: String(cat.licenza || "") };
  }
  // Le righe delle inclusioni da mostrare: una riga che finisce coi due punti («Lussazione di:») è la testa
  // della riga dopo, e va con lei («Lussazione di: spalla»); il testo resta quello del catalogo.
  function icdRigheInc(inc) {
    const l = String(inc || "").split("\n"), out = [];
    for (let k = 0; k < l.length; k++) {
      if (/:\s*$/.test(l[k]) && k + 1 < l.length && !/:\s*$/.test(l[k + 1])) { out.push(`${l[k].trimEnd()} ${l[k + 1]}`); k++; }
      else if (l[k].trim()) out.push(l[k]);
    }
    return out;
  }
  // La ricerca. Ogni parola deve esserci: in testa al codice (senza punto), nel testo o nelle inclusioni.
  // L'ordine: prima «Le tue» (le più usate), poi le voci trovate senza le inclusioni (codice o testo), poi le
  // altre; dentro ogni gruppo, come nel catalogo (per codice). → { righe: [{ k, tua, inc: [righe che hanno
  // fatto trovare la voce] }], totale }
  function icdCerca(prep, q, tue, max = ICD_MAX) {
    const parole = diagParole(q);
    if (!prep || !parole.length) return { righe: [], totale: 0, parole };
    const pc = parole.map((p) => icdCodiceN(p.n));
    const gruppi = [[], [], []];
    const T = tue && typeof tue === "object" ? tue : {};
    const tueK = new Set(Object.keys(T));
    for (let k = 0; k < prep.voci.length; k++) {
      const c = prep.cod[k], t = prep.txt[k], inc = prep.inc[k];
      let senzaInc = true, ok = true;
      for (let w = 0; w < parole.length; w++) {
        if ((pc[w] && c.startsWith(pc[w])) || t.includes(parole[w].n)) continue;
        if (inc && inc.includes(parole[w].n)) { senzaInc = false; continue; }
        ok = false; break;
      }
      if (!ok) continue;
      gruppi[tueK.has(prep.voci[k].c) ? 0 : senzaInc ? 1 : 2].push(k);
    }
    const n = (k) => (T[prep.voci[k].c]?.n || 0);
    gruppi[0].sort((a, b) => n(b) - n(a) || a - b);
    const tutte = gruppi.flat(), totale = tutte.length;
    const righe = tutte.slice(0, max).map((k) => {
      const x = prep.voci[k];
      // le righe delle inclusioni con una parola che il testo e il codice non hanno
      const fuori = parole.filter((p, w) => !(pc[w] && prep.cod[k].startsWith(pc[w])) && !prep.txt[k].includes(p.n));
      const inc = fuori.length && x.inc ? [...new Set(icdRigheInc(x.inc))].filter((r) => { const rn = diagNorm(r); return fuori.some((p) => rn.includes(p.n)); }).slice(0, 2) : [];
      return { k, tua: tueK.has(x.c), inc };
    });
    return { righe, totale, parole };
  }

  // il giorno locale, «AAAA-MM-GG», e `n` giorni prima (col calendario: l'ora legale non sposta il giorno)
  function diagGiorno(ms) { const d = new Date(ms), p = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
  function diagGiorniPrima(ms, n) { const d = new Date(ms); d.setDate(d.getDate() - n); return d.getTime(); }
  // Una copia: +1 nelle «Le tue» e nel conteggio di oggi. Solo codice e testo.
  // Torna { tue, giorni } nuovi (i giorni oltre DIAG_GIORNI_MAX via), o null se non c'è un codice.
  function diagAnnota(tue, giorni, scelta, ora) {
    const c = String(scelta?.codice || "").trim().slice(0, 16);
    if (!c) return null;
    const d = String(scelta?.desc || "").replace(/\s+/g, " ").trim().slice(0, 300);
    const t = { ...(tue && typeof tue === "object" ? tue : {}) };
    const p = t[c] || {};
    t[c] = { c, d: d || p.d || "", n: (p.n || 0) + 1, ts: ora };
    const ks = Object.keys(t);
    if (ks.length > DIAG_TUE_MAX) ks.sort((a, b) => (t[a].n || 0) - (t[b].n || 0) || (t[a].ts || 0) - (t[b].ts || 0)).slice(0, ks.length - DIAG_TUE_MAX).forEach((k) => delete t[k]);
    const soglia = diagGiorno(diagGiorniPrima(ora, DIAG_GIORNI_MAX - 1));
    const g = {};
    for (const [k, v] of Object.entries(giorni && typeof giorni === "object" ? giorni : {})) if (k >= soglia && v && typeof v === "object") g[k] = v;
    const oggi = diagGiorno(ora), gg = { ...(g[oggi] || {}) }, x = gg[c] || {};
    gg[c] = { n: (x.n || 0) + 1, d: d || x.d || "" };
    g[oggi] = gg;
    return { tue: t, giorni: g };
  }
  // «Le tue» a casella vuota: le più usate, a parità le più recenti
  function diagChip(tue, n = DIAG_CHIP) {
    return Object.values(tue && typeof tue === "object" ? tue : {}).filter((v) => v && v.c)
      .sort((a, b) => (b.n || 0) - (a.n || 0) || (b.ts || 0) - (a.ts || 0)).slice(0, n);
  }
  // i conteggi degli ultimi `n` giorni (oggi compreso): [{ c, d, n }], le più copiate in cima
  function diagConta(giorni, ora, n) {
    const da = diagGiorno(diagGiorniPrima(ora, n - 1)), a = diagGiorno(ora), m = new Map();
    for (const [k, v] of Object.entries(giorni && typeof giorni === "object" ? giorni : {})) {
      if (k < da || k > a || !v || typeof v !== "object") continue;
      for (const [c, x] of Object.entries(v)) {
        const y = m.get(c) || { c, d: "", n: 0 };
        y.n += Number(x?.n) || 0;
        if (x?.d) y.d = x.d;
        m.set(c, y);
      }
    }
    return [...m.values()].filter((x) => x.n > 0).sort((p, q) => q.n - p.n || p.c.localeCompare(q.c));
  }
  // «Copia» della vista Diagnosi: le stesse righe, in testo
  function diagTestoCopia(giorni, ora) {
    const righe = [`Diagnosi copiate da PS Assist · ${diagGiorno(ora)}`];
    for (const [nome, n] of DIAG_PERIODI) {
      const l = diagConta(giorni, ora, n);
      righe.push("", `${nome} (${l.reduce((s, x) => s + x.n, 0)})`, ...(l.length ? l.map((x) => `${x.n}\t${x.c}\t${x.d}`) : ["—"]));
    }
    return righe.join("\n");
  }
  // I campi della pagina di dimissione, per capire dal PC vero qual è la casella della diagnosi (la fase dopo):
  // SOLO nomi tecnici — tag, tipo, name, id — e l'etichetta se è corta e fatta da etichetta; MAI un valore.
  //   campi: [{ tag, tipo, name, id, etichetta }]  →  «input:text name=X id=Y «Diagnosi» · select name=Z …»
  function diagCampiRiga(campi) {
    const pulita = (s, n) => String(s || "").replace(/[\s"«»]+/g, " ").trim().slice(0, n);
    return campi.slice(0, 60).map((c) => [`${pulita(c.tag, 10)}${c.tipo ? ":" + pulita(c.tipo, 12) : ""}`, c.name ? `name=${pulita(c.name, 40)}` : "",
      c.id ? `id=${pulita(c.id, 40)}` : "", c.etichetta ? `«${pulita(c.etichetta, 30)}»` : ""].filter(Boolean).join(" ")).join(" · ");
  }
  // ------------------------------------------- fine delle funzioni pure

  // Il catalogo: una promessa per pagina (si legge alla prima ricerca). Risolve al catalogo preparato, o a null
  // (non installato, o il bookmarklet: nessun file dell'estensione).
  let ICD10 = null;
  function icd10Carica() {
    if (ICD10) return ICD10;
    ICD10 = (async () => {
      if (!hasExt()) return null;
      try {
        const r = await fetch(chrome.runtime.getURL(ICD10_FILE));
        if (!r.ok) return null;
        return icdPrepara(await r.json());
      } catch { return null; }
    })();
    return ICD10;
  }
  // Una copia del medico: «Le tue» e il conto di oggi
  function diagCopiata(codice, testo) {
    const n = diagAnnota(store.get(DIAG_TUE, {}), store.get(DIAG_GIORNI, {}), { codice, desc: testo }, Date.now());
    if (n) { store.set(DIAG_TUE, n.tue); store.set(DIAG_GIORNI, n.giorni); }
  }
  // La pagina di dimissione del gestionale: i nomi dei suoi campi nel Registro, la prima volta che si vedono così
  // (un'impronta in memoria: la stessa pagina non lo riscrive).
  function campiDimissione(panel) {
    try {
      const campi = [];
      for (const el of document.querySelectorAll("form input, form select, form textarea")) {
        const tag = el.tagName.toLowerCase(), tipo = tag === "input" ? (el.getAttribute("type") || "text").toLowerCase() : "";
        if (tag === "input" && !["text", "search", ""].includes(tipo)) continue;
        // l'etichetta: <label for>, o la cella prima che finisce coi due punti (un'etichetta, non un dato)
        let et = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent || "" : "";
        if (!et) { const td = el.closest("td")?.previousElementSibling; const t = (td?.textContent || "").replace(/\s+/g, " ").trim(); if (/:$/.test(t) && t.length <= 30) et = t; }
        campi.push({ tag, tipo: tag === "input" ? tipo || "text" : "", name: el.getAttribute("name") || "", id: el.id || "", etichetta: et.replace(/\s+/g, " ").trim().length <= 30 ? et : "" });
      }
      const riga = diagCampiRiga(campi);
      const impronta = `${campi.length}:${riga.length}:${[...riga].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)}`;
      if (store.get(DIAG_CAMPI, "") === impronta) return;
      store.set(DIAG_CAMPI, impronta);
      panel?.log(`${now()} — campi della dimissione (${campi.length}): ${riga || "nessuno"}`);
      segnaErrore("dimissioneCampi", { campi: campi.length, riga: riga.slice(0, 1500) });
    } catch { /* solo informativo */ }
  }
