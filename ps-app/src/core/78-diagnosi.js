//@frammento 78-diagnosi.js — La diagnosi ICD-10 nelle Dimissioni: il catalogo ICD-10-IM (extension/icd10/icd10-im.json, dal
//@ service worker), la ricerca per parole, «copia il codice», «Le tue», i conteggi per giorno (⋯ → Diagnosi), i campi della dimissione.
  // ======================================================= DIAGNOSI ICD-10
  // Il medico scrive la diagnosi d'uscita nella pagina di dimissione del
  // gestionale, come CODICE in una casella di testo (ce ne sono tre: la
  // principale e altre due). In cima alla scheda Dimissioni c'è una casella
  // «Diagnosi ICD-10…»: si scrivono più parole (ordine libero, senza maiuscole
  // né accenti) e restano le voci del catalogo che le contengono tutte — nel
  // titolo, nelle inclusioni (sue o dei livelli sopra), o in testa al codice
  // («M75», «m751» senza punto). Un tocco su una riga COPIA il codice (lo
  // incolla lui nel gestionale): PS Assist qui non scrive niente nel gestionale.
  // Dopo una copia il pannello resta aperto, così se ne copiano due o tre di fila.
  // A ogni copia si annota solo il codice e il titolo («Le tue») e +1 nel conto
  // di oggi (⋯ → Diagnosi): mai il paziente, mai l'episodio. Non sono dati del
  // turno: «Dimentica i dati…» non li tocca (RESET_VIA non li nomina).
  //
  // Il catalogo è l'ICD-10-IM del Ministero della Salute e della Regione FVG
  // (licenza CC BY-NC-ND 4.0: i testi ALLA LETTERA, con la citazione),
  // preparato da tools/icd10.py dai due file ufficiali. Sta nel pacchetto
  // dell'estensione, NON accessibile alle pagine: lo dà il service worker
  // (messaggio «icd10», solo al pannello del gestionale), una volta per pagina,
  // alla prima ricerca. Senza (il bookmarklet): «Catalogo ICD-10 non installato».
  //   { v: 2, nome, versione, validita, passaggio, citazioni: { elenco, transcodifica }, licenza, licenzaUrl,
  //     padri: { codice: [inclusioni, padre] }, voci: [[codice, titolo, icd9, inclusioni, padre, segno]] }
  //   (titoli e inclusioni com'erano nella cella: spazi, NBSP e a capo si puliscono qui, per mostrare e cercare)
  // Il passaggio di versione: la Delta vale dal 1° gennaio 2027. Fino ad allora una voce nuova (segno 1) porta
  // «dal 1° gen 2027» e sta dopo le altre, una che c'era e non è più terminale (segno 2) «fino al 31 dic 2026»;
  // dal 1° gennaio 2027 (data del PC) le prime sono normali e le seconde non si mostrano più (icdSegno).

  // ---------------------------------------------------- le funzioni pure
  // (test/nodo/diagnosi-cerca.mjs le prende da qui fino a «fine delle funzioni pure»)
  const DIAG_TUE = "diag.tue.v1";        // localStorage: { codice: { c, d, n, ts } } — del medico, non del turno
  const DIAG_GIORNI = "diag.giorni.v1";  // localStorage: { "AAAA-MM-GG": { codice: { n, d } } } — solo conteggi
  const DIAG_CAMPI = "diag.campi.v1";    // localStorage: l'impronta dei campi della dimissione già scritta nel Registro
  const DIAG_TUE_MAX = 300;              // «Le tue» tenute (se ne mostrano DIAG_CHIP)
  const DIAG_CHIP = 8;
  const DIAG_GIORNI_MAX = 400;           // giorni di conteggi tenuti
  const ICD_MAX = 40;                    // righe a schermo
  const DIAG_PERIODI = [["Oggi", 1], ["Ultimi 7 giorni", 7], ["Ultimi 30 giorni", 30]];
  // le frasi della ricerca, uguali nel pannello e nella pagina
  const ICD_NESSUNA = "Nessuna voce con tutte queste parole: togline una.";
  const ICD_MANCA = "Manca il catalogo ICD-10: usa la lente del gestionale.";

  // maiuscolo, senza accenti (una lettera resta una lettera: diagPosizioni ci conta)
  const diagNorm = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  // un testo del catalogo per mostrarlo e cercarlo: NBSP, a capo e spazi doppi diventano uno spazio, i bordi via
  const icdPulito = (t) => String(t ?? "").replace(/[\s ]+/g, " ").trim();
  // Il titolo di una voce come lo vede il medico: pulito, e senza «(+ possibile)». Nell'Elenco sistematico
  // ICD-10-IM (3825 voci, sempre in coda al titolo) è il segno del sistema croce/asterisco — la croce † scritta «+»:
  // la voce PUÒ fare da codice d'eziologia accanto a un codice asterisco. Non vuol dire diagnosi «possibile», e al
  // medico in PS non serve (decisione del medico, 3.98): si toglie dove si mostra, si cerca, si copia e si
  // annota; il catalogo resta alla lettera (la licenza vuole i testi senza modifiche) e il codice non cambia.
  // «(+)» da solo (75 voci: la croce sempre) resta. Anche le «Le tue» annotate prima passano di qui.
  const icdTitolo = (t) => icdPulito(String(t ?? "").replace(/\s*\(\s*\+\s*possibile\s*\)/gi, " "));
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
  // Le righe di una cella d'inclusioni, pulite per mostrarle: una riga che finisce coi due punti («Lussazione
  // di:») è la testa della riga dopo, e va con lei («Lussazione di: spalla»); le righe vuote via, niente doppioni.
  function icdRigheInc(inc) {
    const l = String(inc || "").split("\n").map(icdPulito).filter(Boolean), out = [];
    for (let k = 0; k < l.length; k++) {
      if (/:$/.test(l[k]) && k + 1 < l.length && !/:$/.test(l[k + 1])) { out.push(`${l[k]} ${l[k + 1]}`); k++; }
      else out.push(l[k]);
    }
    return [...new Set(out)];
  }

  // La data del passaggio («2027-01-01») come istante locale; NaN se non c'è
  const icdPassaggio = (p) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(p || "")); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : NaN; };
  // Il segno di una voce, alla data `ora`: { vedi, etichetta, dopo } (dopo: in fondo ai risultati)
  function icdSegno(segno, ora, passaggio) {
    const prima = !(ora >= icdPassaggio(passaggio));   // (senza una data di passaggio: ancora prima)
    if (segno === 1) return prima ? { vedi: true, etichetta: "dal 1° gen 2027", dopo: true } : { vedi: true, etichetta: "", dopo: false };
    if (segno === 2) return prima ? { vedi: true, etichetta: "fino al 31 dic 2026", dopo: false } : { vedi: false, etichetta: "", dopo: false };
    return { vedi: true, etichetta: "", dopo: false };
  }

  // Il catalogo letto, controllato e preparato UNA volta: il testo normalizzato di ogni voce (codice, titolo,
  // inclusioni sue, inclusioni dei livelli sopra), così ogni tasto è solo un giro di `includes`. null se il
  // file non è un catalogo.
  function icdPrepara(cat) {
    if (!cat || typeof cat !== "object" || cat.v !== 2 || !Array.isArray(cat.voci)) return null;
    const padri = cat.padri && typeof cat.padri === "object" ? cat.padri : {};
    const voci = [], cod = [], txt = [], inc = [], sopra = [];
    for (const v of cat.voci) {
      if (!Array.isArray(v) || typeof v[0] !== "string" || typeof v[1] !== "string" || !v[0]) continue;
      // le inclusioni dei livelli sopra (cat 3/4/5…): S72.0 «Frattura dell'anca S.A.I.» vale anche per S72.00
      const su = [];
      for (let p = typeof v[4] === "string" ? v[4] : "", giri = 0; p && padri[p] && giri < 8; p = padri[p][1], giri++) {
        if (typeof padri[p][0] === "string" && padri[p][0].trim()) su.push(padri[p][0]);
      }
      const x = { c: v[0], t: icdTitolo(v[1]), i9: typeof v[2] === "string" ? v[2] : "", inc: typeof v[3] === "string" ? v[3] : "",
        su: su.join("\n"), segno: v[5] === 1 || v[5] === 2 ? v[5] : 0 };
      voci.push(x);
      cod.push(icdCodiceN(x.c));
      txt.push(diagNorm(x.t));
      inc.push(diagNorm(icdPulito(x.inc)));
      sopra.push(diagNorm(icdPulito(x.su)));
    }
    if (!voci.length) return null;
    const s = (x) => (typeof x === "string" ? x : "");
    return { voci, cod, txt, inc, sopra, nome: s(cat.nome) || "ICD-10", versione: s(cat.versione), passaggio: s(cat.passaggio),
      citazioni: [s(cat.citazioni?.elenco), s(cat.citazioni?.transcodifica)].filter(Boolean), licenza: s(cat.licenza), licenzaUrl: s(cat.licenzaUrl) };
  }
  // La ricerca. Ogni parola deve esserci: in testa al codice (senza punto), nel titolo o nelle inclusioni (sue o
  // dei livelli sopra). L'ordine: prima «Le tue» (le più usate), poi le voci trovate senza le inclusioni (codice o
  // titolo), poi le altre; prima del passaggio le voci «dal 2027» dopo tutte; dentro ogni gruppo, come nel
  // catalogo (per codice). → { righe: [{ k, tua, etichetta, inc: [sue righe che l'hanno fatta trovare],
  // sopra: [righe dei livelli sopra] }], totale }
  function icdCerca(prep, q, tue, max = ICD_MAX, ora = Date.now()) {
    const parole = diagParole(q);
    if (!prep || !parole.length) return { righe: [], totale: 0, parole };
    const pc = parole.map((p) => icdCodiceN(p.n));
    const gruppi = [[], [], [], []];
    const T = tue && typeof tue === "object" ? tue : {};
    const segni = [0, 1, 2].map((s) => icdSegno(s, ora, prep.passaggio));
    for (let k = 0; k < prep.voci.length; k++) {
      const sg = segni[prep.voci[k].segno];
      if (!sg.vedi) continue;
      const c = prep.cod[k], t = prep.txt[k], inc = prep.inc[k], su = prep.sopra[k];
      let senzaInc = true, ok = true;
      for (let w = 0; w < parole.length; w++) {
        if ((pc[w] && c.startsWith(pc[w])) || t.includes(parole[w].n)) continue;
        if ((inc && inc.includes(parole[w].n)) || (su && su.includes(parole[w].n))) { senzaInc = false; continue; }
        ok = false; break;
      }
      if (!ok) continue;
      gruppi[T[prep.voci[k].c] ? 0 : sg.dopo ? 3 : senzaInc ? 1 : 2].push(k);
    }
    const n = (k) => (T[prep.voci[k].c]?.n || 0);
    gruppi[0].sort((a, b) => n(b) - n(a) || a - b);
    const tutte = gruppi.flat(), totale = tutte.length;
    const righe = tutte.slice(0, max).map((k) => {
      const x = prep.voci[k];
      // le righe delle inclusioni con una parola che il codice e il titolo non hanno
      const fuori = parole.filter((p, w) => !(pc[w] && prep.cod[k].startsWith(pc[w])) && !prep.txt[k].includes(p.n));
      const scegli = (cella) => (fuori.length && cella ? icdRigheInc(cella).filter((r) => { const rn = diagNorm(r); return fuori.some((p) => rn.includes(p.n)); }).slice(0, 2) : []);
      const inc = scegli(x.inc);
      return { k, tua: !!T[x.c], etichetta: segni[x.segno].etichetta, inc, sopra: inc.length ? [] : scegli(x.su) };
    });
    return { righe, totale, parole };
  }
  // l'ICD-9 com'è nel file, più codici («493.00;493.10») separati per leggerli
  const icdNove = (s) => String(s || "").split(";").map((x) => x.trim()).filter(Boolean).join(" · ");

  // il giorno locale, «AAAA-MM-GG», e `n` giorni prima (col calendario: l'ora legale non sposta il giorno)
  function diagGiorno(ms) { const d = new Date(ms), p = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
  function diagGiorniPrima(ms, n) { const d = new Date(ms); d.setDate(d.getDate() - n); return d.getTime(); }
  // Una copia: +1 nelle «Le tue» e nel conteggio di oggi. Solo codice e testo.
  // Torna { tue, giorni } nuovi (i giorni oltre DIAG_GIORNI_MAX via), o null se non c'è un codice.
  function diagAnnota(tue, giorni, scelta, ora) {
    const c = String(scelta?.codice || "").trim().slice(0, 16);
    if (!c) return null;
    const d = icdTitolo(scelta?.desc).slice(0, 300);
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
      .sort((a, b) => (b.n || 0) - (a.n || 0) || (b.ts || 0) - (a.ts || 0)).slice(0, n).map((v) => ({ ...v, d: icdTitolo(v.d) }));
  }
  // i conteggi degli ultimi `n` giorni (oggi compreso): [{ c, d, n }], le più copiate in cima
  function diagConta(giorni, ora, n) {
    const da = diagGiorno(diagGiorniPrima(ora, n - 1)), a = diagGiorno(ora), m = new Map();
    for (const [k, v] of Object.entries(giorni && typeof giorni === "object" ? giorni : {})) {
      if (k < da || k > a || !v || typeof v !== "object") continue;
      for (const [c, x] of Object.entries(v)) {
        const y = m.get(c) || { c, d: "", n: 0 };
        y.n += Number(x?.n) || 0;
        if (x?.d) y.d = icdTitolo(x.d);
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

  // Le caselle del CODICE di diagnosi nella pagina di dimissione (DIAGNOSI_1 «Diagnosi Principale», DIAGNOSI_2
  // «Diagnosi Secondaria»…), riconosciute dalla forma, non dal nome della pagina. Mai DIAGNOSI_1_DESCR (la
  // descrizione la mette il server al salvataggio), mai DIAGNOSI_ID_n, mai il testo libero DIAGNOSI.
  const DIAG_CASELLA = /^DIAGNOSI_(\d+)$/;
  // l'etichetta della riga («Diagnosi Principale * » → «Diagnosi principale»), o «1ª diagnosi»
  function diagEtichetta(didascalia, n) {
    const t = String(didascalia || "").replace(/\*/g, "").replace(/[\s ]+/g, " ").trim();
    return t && t.length <= 40 ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : `${n}ª diagnosi`;
  }
  //   campi: [{ name, valore, didascalia }]  →  [{ name, n, valore, etichetta }] per numero (il primo di ogni nome)
  function diagCaselle(campi) {
    const visti = new Set();
    return campi.map((c) => {
      const m = DIAG_CASELLA.exec(String(c?.name || ""));
      if (!m || visti.has(c.name)) return null;
      visti.add(c.name);
      return { name: c.name, n: +m[1], valore: String(c.valore ?? ""), etichetta: diagEtichetta(c.didascalia, +m[1]) };
    }).filter(Boolean).sort((a, b) => a.n - b.n);
  }
  // dove va un tocco: la casella scelta col suo bottone («1ª», «2ª»: anche se è piena), se no la prima vuota; -1 nessuna
  function diagDove(caselle, scelta = -1) {
    if (scelta >= 0) return scelta < caselle.length ? scelta : -1;
    return caselle.findIndex((c) => !c.valore.trim());
  }
  // quello che il medico legge dopo il tocco (mai dati del paziente: il codice di prima sì, è quello che ha sostituito)
  // (sulla pill: corto, al più ~32–36 caratteri, mai troncato — «✓ I21.9 in Principale · era R07.4»; se non ci sta, senza «era»)
  function diagDetto(codice, casella, { prima = "", ok = true, piene = false } = {}) {
    if (piene || !casella) return "Caselle piene: codice copiato";
    if (!ok) return "Non scritto: incolla (Ctrl+V)";
    const p = String(prima || "").trim();
    const base = `✓ ${codice} in ${diagNomeBreve(casella.etichetta, casella.n)}`;
    const era = p && p !== codice ? ` · era ${p}` : "";
    return (base + era).length <= 36 ? base + era : base;
  }
  // il nome corto della casella: «Diagnosi principale» → «Principale» (se resta lungo: «1ª»)
  function diagNomeBreve(etichetta, n) {
    const t = String(etichetta || "").replace(/^diagnosi\s+/i, "").trim();
    return t && t.length <= 12 && !/ª/.test(t) ? t.charAt(0).toUpperCase() + t.slice(1) : `${n || 1}ª`;
  }
  // la sigla del bottone di una casella nella vista Diagnosi: «Princ.», «Sec.», o «1ª»/«2ª»
  function diagSigla(etichetta, n) {
    if (/princip/i.test(etichetta || "")) return "Princ.";
    if (/second/i.test(etichetta || "")) return "Sec.";
    return `${n || 1}ª`;
  }

  // ---- la ricerca DENTRO la pagina di dimissione (79-diagnosi-pagina.js): un campo nostro su ogni riga di diagnosi
  // Una riga si monta solo se ha la casella del codice, la sua _DESCR, e tutte e due nella stessa cella.
  //   → "" (sì) o il motivo del no, per il Registro
  function diagPagMontabile({ casella, descr, stessaCella }) {
    if (!casella) return "nessuna casella del codice";
    if (!descr) return "nessuna casella della descrizione";
    if (!stessaCella) return "codice e descrizione non nella stessa cella";
    return "";
  }
  // I tasti nel campo: ↑/↓ scorrono le voci (in giro), Invio sceglie quella evidenziata, Esc chiude (o svuota).
  //   → { sel, azione: "" | "scegli" | "chiudi" | "svuota" }
  function diagPagTasto(tasto, n, sel, vuoto) {
    if (tasto === "ArrowDown") return { sel: n ? (sel + 1) % n : 0, azione: "" };
    if (tasto === "ArrowUp") return { sel: n ? (sel + n - 1) % n : 0, azione: "" };
    if (tasto === "Enter") return { sel, azione: n ? "scegli" : "" };
    if (tasto === "Escape") return { sel: 0, azione: vuoto ? "chiudi" : "svuota" };
    return { sel, azione: "" };
  }
  // la riga che resta accanto al campo dopo la scelta (il _DESCR del gestionale arriva solo al salvataggio)
  // (corta: non si tronca mai; il titolo della voce va nel title)
  function diagPagNota(codice, { ok = true, copiato = true, prima = "" } = {}) {
    if (!ok) return copiato ? "Non scritto: incolla con Ctrl+V (il codice è negli appunti)" : `Non scritto né copiato: scrivi ${codice} a mano`;
    const p = String(prima || "").trim();
    return `✓ ${codice} scritto${p && p !== codice ? ` (era ${p})` : ""} — premi Salva`;
  }
  // ------------------------------------------- fine delle funzioni pure

  // Il catalogo: una promessa per pagina (si chiede alla prima ricerca). Lo dà il service worker (bg.js, «icd10»):
  // il file non è accessibile alle pagine, che non devono vederlo né sapere che l'estensione c'è. Risolve al
  // catalogo preparato, o a null (non installato, o il bookmarklet). Una risposta che non arriva non resta
  // in memoria: la ricerca dopo richiede.
  let ICD10 = null;
  function icd10Carica() {
    if (ICD10) return ICD10;
    const p = (async () => {
      if (!hasExt()) return null;
      const r = await ask({ t: "icd10" });
      if (!(r && r.ok && typeof r.testo === "string")) { if (r && r.perso) ICD10 = null; return null; }
      try { return icdPrepara(JSON.parse(r.testo)); } catch { return null; }
    })();
    ICD10 = p;
    return p;
  }
  // Una copia del medico: «Le tue» e il conto di oggi
  // Le caselle del codice in QUESTA pagina (solo dentro /sa4pso/): visibili, scrivibili, coi loro elementi.
  function diagCaselleDom(doc = document) {
    if (!IN_PSO) return [];
    const campi = [];
    for (const el of doc.querySelectorAll('input[name^="DIAGNOSI_"]')) {
      if (!DIAG_CASELLA.test(el.name)) continue;
      const tipo = (el.getAttribute("type") || "text").toLowerCase();
      if (!["text", "search", ""].includes(tipo) || el.readOnly || el.disabled || !el.getClientRects().length) continue;
      const tr = el.closest("tr"), td = el.closest("td");
      const cap = tr ? tr.querySelector(".AFCFieldCaptionTD") || (tr.cells[0] && tr.cells[0] !== td ? tr.cells[0] : null) : null;
      campi.push({ el, name: el.name, valore: el.value, didascalia: cap ? cap.textContent : "" });
    }
    return diagCaselle(campi).map((c) => ({ ...c, el: campi.find((x) => x.name === c.name).el }));
  }
  // Scrivere un codice in una casella come se l'avesse digitato il medico: il fuoco, il valore col setter nativo,
  // «input» e «change», poi via il fuoco. Nient'altro: niente invio del modulo, niente bottoni, niente richieste.
  // Torna { prima, ok } — ok: la pagina, riletta, ha davvero quel codice.
  function diagScriviCasella(el, codice) {
    const prima = el.value;
    try {
      el.focus({ preventScroll: true });
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, codice);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.blur();
    } catch { /* la rilettura sotto lo dice */ }
    return { prima, ok: el.value === codice };
  }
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
