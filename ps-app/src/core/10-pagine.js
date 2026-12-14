//@frammento 10-pagine.js — PAGE MODELS: classify, episodio della pagina, SIGLE e sezioni degli analiti, formule, patientModel.
  // ============================================================ PAGE MODELS
  function classify(doc) {
    if (doc.querySelector('form[name="RICHIESTACrea"]')) return "crea";
    if (doc.querySelector('form[name="Prestazioni"]')) return "exam";
    if (doc.querySelector('form[name="AmbulatorioPSO"]') ||
        doc.querySelector('a[title="Richieste Laboratorio"], a[title="Richieste Radiologia"]')) return "patient";
    if (doc.querySelector('input[type="password"]')) return "login";
    return "other";
  }

  // Episode id as stated by the SERVER inside the page (links/forms).
  function findEpisodeIdInDoc(doc) {
    const el = doc.querySelector('a[href*="EPISODIO_ID="], form[action*="EPISODIO_ID="]');
    if (el) {
      const raw = el.getAttribute("href") || el.getAttribute("action") || "";
      const m = /[?&]EPISODIO_ID=([^&]+)/.exec(raw);
      if (m) return decodeURIComponent(m[1]);
    }
    return null;
  }
  function findEpisodeId(doc, baseUrl) {
    return param(baseUrl, "EPISODIO_ID") || findEpisodeIdInDoc(doc);
  }

  // Lab names as they are read at a glance. The LIS writes them out in full
  // ("MCH Cont. Media Hgb"), which is unreadable in a two-line preview: what a
  // doctor scans is the short form and the number.
  const SIGLE = [
    [/^leucociti|^globuli bianchi|^wbc/i, "GB"],
    // l'emoglobina glicata è un'altra grandezza in un'altra unità: non deve
    // mai finire nella riga dell'Hb accanto a un'emoglobina in g/dL
    [/emoglobina\s*glicat|^hba1c|\bhb\s?a1c\b/i, "HbA1c"],
    [/^emoglobina(?!\s*glicat)|^hgb\b|^hb\b|^c?thb\b/i, "Hb"],
    [/^ematocrito|^hct/i, "Ht"], [/^piastrine|^plt/i, "PLT"], [/^eritrociti|globuli rossi|^rbc/i, "GR"],
    [/^mcv|vol\.? glob/i, "MCV"], [/^mchc/i, "MCHC"], [/^mch\b|cont\.? media/i, "MCH"], [/^rdw/i, "RDW"],
    [/^(granulociti\s+)?eosinofil/i, "Eos"], [/^(granulociti\s+)?basofil/i, "Bas"], [/^granulociti|neutrofil/i, "Neu"], [/^linfocit/i, "Lin"], [/^monocit/i, "Mon"],
    [/^eosinofil/i, "Eos"], [/^basofil/i, "Bas"], [/altre popolazioni/i, "Altre"],
    // (la creatinina del POC si scrive «POCT CREATININA»: è creatinina, e sta nella riga della creatinina —
    // se nello stesso prelievo dice un altro numero di quella del laboratorio, le righe restano due)
    [/^(?:poct\s+)?creatinin/i, "Cr"], [/^azotemia|^urea/i, "Az"], [/^sodio|^na\b/i, "Na"], [/^potassio|^k\b/i, "K"],
    [/^cloro|^cl\b/i, "Cl"], [/calcio ioniz/i, "Ca++"], [/^calcio/i, "Ca"], [/^magnesio/i, "Mg"],
    // (la PCR — proteina C reattiva — non è la «PCR» di un test molecolare: «PCR SARS-CoV-2», «PCR HSV DNA»… restano
    // per esteso, mai nella riga della proteina C reattiva)
    [/^glucosio|glicemia/i, "Glu"], [/proteina c reattiva|^pcr\b(?![\s\S]*(?:sars|covid|\bcov\b|virus|viral|\bdna\b|\brna\b|molecol|real[\s-]?time|influenz|\brsv\b|\bhsv\b|\bcmv\b|\bebv\b|\bhiv\b|\bhbv\b|\bhcv\b|tampone|genom|multiplex|batter))/i, "PCR"], [/procalcitonin/i, "PCT"],
    [/troponina/i, "Trop"], [/d.?dimero/i, "DD"], [/^inr/i, "INR"], [/^pt\b|protrombin/i, "PT"],
    // il rapporto del PTT è un'altra grandezza dei secondi: con la stessa
    // sigla le due righe finivano scritte per esteso, e sembravano un doppione
    [/^a?ptt\s*ratio/i, "PTTr"],
    [/^ptt|tromboplastin/i, "PTT"], [/fibrinogeno/i, "Fib"],
    // "indiretta" contiene "diretta": vanno distinte, o la bilirubina diretta
    // e l'indiretta diventano due righe con la stessa etichetta
    [/bilirubina\s+indiretta|bil\.?\s*indiretta/i, "BilI"],
    [/bilirubina\s+diretta|bil\.?\s*diretta/i, "BilD"],
    [/bilirubina/i, "Bil"], [/^got\b|^ast\b/i, "AST"], [/^gpt\b|^alt\b/i, "ALT"],
    [/gamma\s?gt|^ggt/i, "γGT"], [/fosfatasi alc/i, "ALP"], [/^ldh/i, "LDH"],
    // «cK+» è il potassio dell'emogas: senza questa riga la regola del CPK
    // (^ck) lo prendeva, e il potassio compariva come CPK fra gli enzimi
    [/^c?k\s*\+/i, "K"],
    // gli altri nomi dell'emogas, scritti come li scrive l'emogasanalizzatore
    [/^c?na\s*\+/i, "Na"], [/^c?cl\s*-/i, "Cl"], [/^c?ca\s*(?:2\s*\+|\+\+)/i, "Ca++"],
    [/^c?glu\b/i, "Glu"], [/^cLac\b/, "Lac"],   // «LAC» (lupus anticoagulant) non è lattato
    [/\bck\s?-?\s?mb\b/i, "CKMB"], [/^cpk|creatinchinasi|^ck\b(?!\s?-?\s?mb)/i, "CPK"],
    [/^lipasi/i, "Lip"], [/^amilasi/i, "Amy"],
    [/albuminuria|microalbuminur/i, "Albu"], [/^albumin/i, "Alb"],
    [/nt.?pro.?bnp/i, "NTproBNP"], [/^bnp/i, "BNP"], [/^ves\b/i, "VES"],
    [/^ph\b/i, "pH"], [/pco2|pco₂/i, "pCO2"], [/po2\b|po₂/i, "pO2"], [/hco3|bicarbon/i, "HCO3"],
    [/base excess|^be\b|^eb\b|^[as]be\b|^cbase/i, "BE"],
    [/lattico\s+deidrogen|lattato\s+deidrogen/i, "LDH"],   // prima di "lattat"
    [/lattat/i, "Lac"], [/saturaz|^so2/i, "SatO2"],
    [/carbossiemo|^cohb/i, "COHb"], [/metaemo|^methb/i, "MetHb"], [/^tsh/i, "TSH"],
    [/emogas/i, "EGA"], [/^ammonio|ammoniem/i, "NH3"], [/^mioglobin/i, "Mb"],
    // urine dipstick and blood-gas derivatives: names the portal's multi-day
    // table shows and the Risultati window does not
    [/corpi chetonici|^chetoni/i, "Chet"], [/esterasi leucocit/i, "EstLeu"],
    [/peso specifico/i, "PesoSp"], [/urobilinogen/i, "Urob"], [/^nitriti/i, "Nitr"],
    [/anion gap/i, "AG"], [/^ca\+\+/i, "Ca++"],
    [/^fcohb/i, "FCOHb"], [/^fo2hb|^fo₂hb/i, "FO2Hb"], [/^hhb/i, "HHb"],
    [/^shunt/i, "Shunt"], [/^ctco2|^ctco₂/i, "ctCO2"], [/^cto2|^cto₂/i, "ctO2"],
  ];
  // The portal writes the specimen in front of the analyte: S-ALT, P-Sodio,
  // U-Emoglobina, Lcr-Glucosio. Serum, plasma and blood are what a sigla
  // already means, so they drop; every other specimen STAYS in the label,
  // because urine haemoglobin is not haemoglobin and must never read as Hb.
  const CAMPIONE = /^\s*(S|P|B|Sg|Ser|Pl)\s*-\s*/i;
  const CAMPIONE_ALTRO = /^\s*(U|Lcr|Liq|F|Fec|Exp|Esc)\s*-\s*/i;
  // Le sezioni dello storico. La chiave è la SIGLA (l'uscita di sigla()), non
  // il nome del laboratorio: così bastano poche righe invece di un elenco di
  // sinonimi, e l'ordine dentro ogni sezione è l'ordine in cui si leggono.
  // Chi non è in elenco finisce in «Altri»: non si perde niente, mai.
  const SEZIONI = [
    ["Emocromo", ["GB", "Neu", "Lin", "Mon", "Eos", "Bas", "Altre", "Hb", "Ht", "GR", "MCV", "MCH", "MCHC", "RDW", "PLT"]],
    ["Coagulazione", ["PT", "INR", "PTT", "PTTr", "Fib", "DD"]],
    ["Biochim", ["PCR", "PCT", "VES", "Trop", "NTproBNP", "BNP", "CPK", "CKMB", "Mb", "LDH"]],
    ["Organi", ["Cr", "Az", "AST", "ALT", "γGT", "ALP", "Bil", "BilD", "BilI", "Amy", "Lip", "Alb", "NH3"]],
    ["Elettroliti e metabolismo", ["Na", "K", "Cl", "Ca", "Ca++", "Mg", "Glu", "HbA1c", "TSH"]],
    ["Emogas", ["pH", "pCO2", "pO2", "HCO3", "BE", "Lac", "SatO2", "AG", "ctCO2", "ctO2", "COHb", "MetHb", "FCOHb", "FO2Hb", "HHb", "Shunt", "EGA"]],
    ["Urine e altri liquidi", ["Albu", "PesoSp", "Nitr", "Chet", "EstLeu", "Urob"]],
  ];
  const ALTRI = "Altri";
  // sigla → [sezione, posizione dentro la sezione], costruita una volta sola
  const DOVE = (() => {
    const m = new Map();
    SEZIONI.forEach(([sez, sigle]) => sigle.forEach((s, i) => m.set(s, [sez, i])));
    return m;
  })();
  // Un'abbreviazione che porta il campione (U·Hb, Lcr·Glu) non è quell'analita
  // nel sangue: l'emoglobina delle urine non va nell'emocromo. Il campione
  // decide la sezione prima di tutto il resto.
  function sezioneDi(sg) {
    const s = String(sg || "");
    if (s.includes("·")) return ["Urine e altri liquidi", 900];
    return DOVE.get(s) || [ALTRI, 900];
  }
  // L'emogas è un'altra macchina e un altro campione: Hb, Ht, K, Na, Cl, Ca++
  // e glucosio dell'emogas NON sono quelli dell'emocromo o della chimica.
  // Chi li legge li vuole divisi: stanno nella sezione Emogas, su righe loro,
  // e non si fondono mai con gli stessi analiti fatti in laboratorio. Lo dice
  // l'ESAME che li ha prodotti (EGA venosa, emogasanalisi…), non il nome.
  const eEga = (esame) => /EMOGAS|\bEGA\b/i.test(String(esame || ""));
  const ORDINE_EGA = ["pH", "pCO2", "pO2", "HCO3", "BE", "Lac", "SatO2", "Hb", "Ht", "Na", "K", "Cl", "Ca++", "Glu",
    "AG", "ctCO2", "ctO2", "COHb", "MetHb", "FCOHb", "FO2Hb", "HHb", "Shunt", "EGA"];
  // (3.99.4) IL MATERIALE di una riga, dall'esame che l'ha prodotta: le urine («ESAME URINE», «urine»), il liquor,
  // un liquido di versamento, le feci. «Leucociti», «Emoglobina», «Glucosio», «pH» dell'esame urine scritti SENZA
  // il prefisso «U-» non sono quelli del sangue: un pH delle urine letto come pH del sangue è un errore clinico.
  // Prendono il campione come se l'avessero scritto (U·GB, U·pH… come «U-pH» del portale). Un pacchetto di esami
  // di materiali diversi non dice di quale è la riga: «?», una riga a sé (due righe, mai una fusa).
  const MATERIALI = [[/URIN/i, "U"], [/LIQUOR|\bLCR\b/i, "LCR"], [/LIQUID|VERSAMENT|PLEUR|ASCIT|SINOVI|PERITON/i, "LIQ"], [/\bFECI\b|FECAL/i, "FEC"]];
  function materialeDi(esame) {
    const parti = String(esame || "").split(/[;,\n+]|\s[-–]\s/).map((x) => x.trim()).filter(Boolean);
    if (!parti.length) return "";
    const m = parti.map((p) => (MATERIALI.find(([re]) => re.test(p)) || [null, ""])[1]);
    if (m.every((x) => x === m[0])) return m[0];
    return m.some(Boolean) ? "?" : "";
  }
  // la sigla nel suo materiale: «pH» dell'esame urine → «U·pH»; una sigla che porta già il campione resta com'è
  function siglaIn(nome, esame) {
    const sg = sigla(nome), mat = materialeDi(esame);
    return mat && mat !== "?" && !String(sg).includes("·") && siglaCurata(nome) ? mat + "·" + sg : sg;
  }
  // un test molecolare (PCR di un virus, di un batterio): mai la proteina C reattiva
  const MOLECOLARE = /SARS|COVID|\bCOV\b|CORONAVIRUS|VIRUS|VIRAL|\bDNA\b|\bRNA\b|MOLECOL|REAL[\s-]?TIME|INFLUENZ|\bRSV\b|\bHSV\b|\bCMV\b|\bEBV\b|\bHIV\b|\bHBV\b|\bHCV\b|TAMPONE|GENOM|MULTIPLEX|BATTER/i;
  const eMolecolare = (nome, esame) => sigla(nome) === "PCR" && (MOLECOLARE.test(String(nome || "")) || MOLECOLARE.test(String(esame || "")));
  function sezioneRiga(r, sg = sigla(r.nome)) {
    if (eMolecolare(r.nome, r.esame)) return [ALTRI, 900];
    const sgm = siglaIn(r.nome, r.esame);
    if (sgm !== sg && String(sgm).includes("·")) return sezioneDi(sgm);
    const [sez, ord] = eEga(r.esame) && !String(sg).includes("·") ? ["Emogas", 0] : sezioneDi(sg);
    if (sez !== "Emogas") return [sez, ord];
    const i = ORDINE_EGA.indexOf(sg);
    return ["Emogas", i < 0 ? 900 : i];
  }
  const ordineSezioni = [...SEZIONI.map(([n]) => n), "Urine e altri liquidi", ALTRI]
    .filter((n, i, a) => a.indexOf(n) === i);

  function scomponi(nome) {
    const n = String(nome || "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (CAMPIONE.test(n)) return { pre: "", resto: n.replace(CAMPIONE, "") };
    const m = CAMPIONE_ALTRO.exec(n);
    if (m) return { pre: m[1].toUpperCase() + "·", resto: n.slice(m[0].length) };
    return { pre: "", resto: n };
  }
  function sigla(nome) {
    const n = String(nome || "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    const { pre, resto } = scomponi(n);
    for (const [re, s] of SIGLE) if (re.test(resto)) return pre + s;
    // Dropping the prefix only pays off when what is left is a name we KNOW.
    // Otherwise that letter was never a specimen: "S-100" is a protein, not
    // serum 100, and "B-12" is a vitamin. Keep the name whole.
    const w = n.split(/[\s(,]+/).filter(Boolean)[0] || n;   // first word, never a paragraph
    return w.length > 9 ? w.slice(0, 8) + "." : w;
  }
  // An abbreviation this program has NOT been taught is a guess, and a guess
  // that looks like a known sigla is how a doctor reads the wrong analyte.
  // Everywhere a guess is shown it is marked, and counted.
  // «x10» da solo non dice niente: il gestionale perde l'esponente. Per i
  // conteggi cellulari l'unità è una sola in tutti i laboratori italiani —
  // globuli bianchi e piastrine ×10⁹/L (= 10³/µL), globuli rossi ×10¹²/L — e si
  // scrive per esteso SOLO se l'unità è proprio «x10» nuda e l'analita è una
  // di queste sigle curate. Altrimenti resta com'è: mai un'ipotesi.
  const ESPONENTI_CONTEGGI = { GB: 9, Neu: 9, Lin: 9, Mon: 9, Eos: 9, Bas: 9, Altre: 9, PLT: 9, GR: 12 };
  function unitaChiara(um, nome) {
    const u = String(um || "").trim();
    if (!/^[x×*]\s?10$/i.test(u)) return u;
    const e = ESPONENTI_CONTEGGI[sigla(nome)];
    return e ? "×10" + String(e).replace(/\d/g, (c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[c]) + "/L" : u;
  }
  const siglaCurata = (nome) => SIGLE.some(([re]) => re.test(scomponi(nome).resto));
  // Peggio di un nome che non conosciamo: due nomi DIVERSI che nello stesso
  // prelievo escono con la stessa abbreviazione («PTT secondi» e «PTT Ratio»,
  // «Granulociti» e «Granulociti %»). Anche quelli vanno scritti per esteso.
  // (L'Hb dell'emogas e quella dell'emocromo stanno in due sezioni diverse:
  // la stessa sigla non le confonde. Si confondono due righe della STESSA
  // sezione con la stessa sigla — la chiave è quella.)
  const chiaveAmbigua = (r) => sezioneRiga(r)[0] + "|" + sigla(r.nome);
  function sigleAmbigue(rows) {
    const per = new Map();
    for (const r of rows || []) {
      const nome = String(r.nome || "").trim();
      // (una seconda misura dello stesso analita nello stesso prelievo ha già la sua etichetta: etichettaRiga)
      if (!nome || r.etichetta) continue;
      const k = chiaveAmbigua(r);
      const set = per.get(k) || new Set();
      // Due nomi che sono LO STESSO analita («Leucociti» della finestra Risultati, «WBC» del portale) non
      // sono un'ambiguità: hanno la stessa identità (chiaveAnalita) e stanno già in una riga sola. Prima si
      // contavano i nomi: bastava leggere una seconda fonte per far scrivere per esteso mezza tabella.
      set.add(chiaveAnalita(nome, r.esame, umRiga(r)));
      per.set(k, set);
    }
    const out = new Set();
    for (const [k, nomi] of per) if (nomi.size > 1) out.add(k);
    return out;
  }
  // Le righe divise in sezioni, in ordine FISSO. L'ordine non deve dipendere da
  // come il laboratorio ha stampato la tabella: se dipendesse, lo stesso esame
  // cambierebbe posto da un prelievo all'altro e lo si cercherebbe ogni volta.
  // La formula leucocitaria arriva in coppia — «Granulociti» (x10³/µL) e
  // «Granulociti %» — e in tabella erano due righe con lo stesso nome, che il
  // medico leggeva come doppioni (e che, per non confonderle, finivano pure
  // scritte per esteso). Diventano UNA riga: il valore assoluto, e fra
  // parentesi la percentuale. Il fuori range è quello dell'assoluto; una
  // percentuale senza assoluto resta da sola («Altre 5.9%»).
  const FORMULA = new Set(["Neu", "Lin", "Mon", "Eos", "Bas", "Altre"]);
  const ePct = (r) => /%/.test(String(r.nome || "")) || (r.valori || []).some((v) => v && String(v.um || "").trim() === "%");
  function fondiFormula(righe) {
    const coppie = new Map();   // sigla → { abs, pct }
    const out = [];
    for (const r of righe || []) {
      const sg = sigla(r.nome);
      if (!FORMULA.has(sg) || r.etichetta) { out.push(r); continue; }
      const stelo = valKey(String(r.nome).replace(/[%#]/g, " "));   // «Granulociti %» → «granulociti»
      const c = coppie.get(stelo) || {};
      const lato = ePct(r) ? "pct" : "abs";
      // una terza riga con la stessa sigla non si indovina: resta com'è
      if (c[lato]) { out.push(r); continue; }
      c[lato] = r;
      if (!coppie.has(stelo)) { coppie.set(stelo, c); out.push({ segnaposto: stelo }); }
    }
    return out.map((r) => {
      if (!r.segnaposto) return r;
      const { abs, pct } = coppie.get(r.segnaposto);
      if (!abs || !pct) return abs || pct;
      const n = Math.max(abs.valori.length, pct.valori.length);
      const valori = Array.from({ length: n }, (_, i) => {
        const a = abs.valori[i], q = pct.valori[i];
        if (a && a.v) return { ...a, pct: q && q.v ? String(q.v) : "" };
        // solo la percentuale in quel prelievo: il numero porta il suo «%», e
        // l'unità resta quella dell'assoluto per tutta la riga
        if (q && q.v) return { ...q, v: String(q.v) + "%", um: "" };
        return a || q;
      });
      return { ...abs, valori };
    });
  }

  // Lo stesso esame in due prestazioni della stessa richiesta («EMOCROMO» e
  // «EMOCROMO CON FORMULA») dà le stesse righe due volte, a volte col nome
  // scritto in due modi («MCH Cont. Medio Hgb», «… Media Hgb»): in tabella
  // erano doppioni. Due righe della stessa sezione con la stessa sigla
  // diventano una sola se dicono LA STESSA COSA: tutte e due assolute o
  // tutte e due percentuali, almeno un prelievo in comune e lo stesso valore
  // in ognuno. Un solo valore diverso, e restano due (scritte per esteso).
  function fondiDoppioni(righe) {
    const numero = (x) => (/^-?\d+(?:[.,]\d+)?$/.test(x) ? Number(x.replace(",", ".")) : NaN);
    const uguali = (a, b) => a === b || numero(a) === numero(b);   // «131.0» e «131»: lo stesso numero
    const stessa = (a, b) => {
      let comuni = 0;
      for (let i = 0; i < Math.max(a.valori.length, b.valori.length); i++) {
        const x = String(a.valori[i]?.v || "").trim(), y = String(b.valori[i]?.v || "").trim();
        if (!x || !y) continue;
        if (!uguali(x, y)) return false;
        comuni++;
      }
      return comuni > 0;
    };
    const out = [];
    for (const r of righe || []) {
      if (r.etichetta) { out.push({ k: null, r }); continue; }   // (una seconda misura: mai fusa)
      const k = chiaveAmbigua(r) + (ePct(r) ? "|%" : "") + (eEga(r.esame) ? "|ega" : "");
      const gemella = out.find((x) => x.k === k && stessa(x.r, r));
      if (!gemella) { out.push({ k, r }); continue; }
      gemella.r = { ...gemella.r, valori: gemella.r.valori.map((v, i) => (v && v.v ? v : r.valori[i] || v)) };
    }
    return out.map((x) => x.r);
  }
  // le righe come si mostrano: prima via i doppioni, poi la formula in coppia
  const righeTabella = (righe) => fondiFormula(fondiDoppioni(righe));

  function raggruppaStorico(righe) {
    const per = new Map();
    for (const r of righe || []) {
      const sg = sigla(r.nome);
      const [sez, ord] = sezioneRiga(r, sg);
      if (!per.has(sez)) per.set(sez, []);
      per.get(sez).push({ ...r, sg, ord });
    }
    const out = [];
    for (const sez of ordineSezioni) {
      const l = per.get(sez);
      if (!l) continue;
      l.sort((a, b) => (a.ord - b.ord) || String(a.sg).localeCompare(String(b.sg), "it"));
      out.push({ nome: sez, righe: l });
      per.delete(sez);
    }
    for (const [sez, l] of per) out.push({ nome: sez, righe: l });   // mai, ma non si perde
    return out;
  }

  // Chi ha fatto quale valore. Quasi sempre una macchina sola, e allora non si
  // segna niente. Quando sono due o più — l'emocromo del POC e quello del
  // laboratorio — la più frequente resta muta e le altre prendono un segno,
  // spiegato sotto la tabella e sul valore stesso.
  const SEGNI = ["*", "†", "‡", "§"];
  // `simboli` è condiviso da tutta la tabella (esame → segno): così «*» vuol
  // dire lo stesso esame in ogni riga, e la legenda lo spiega una volta sola.
  // (3.98.7) Si confrontano solo i valori della STESSA fonte: il portale e la finestra Risultati chiamano lo stesso
  // esame in due modi («EMOCROMO», «EMOCROMOCITOMETRICO URGENTE»), e da quando le due fonti stanno nella stessa
  // riga ogni valore del portale prendeva un «*» che non diceva niente. Il portale col portale, la finestra con la
  // finestra.
  function provenienze(r, simboli = new Map()) {
    const fonte = (v) => (v.fonte || ("range" in v || "um" in v || "parziale" in v ? "ris" : "portale"));
    const conti = new Map();   // fonte → esame → { n, ultimo }
    (r.valori || []).forEach((v, i) => {
      if (!v || !v.v) return;
      const e = String(v.esame || r.esame || "").trim();
      if (!e) return;
      const conta = conti.get(fonte(v)) || new Map();
      const c = conta.get(e) || { n: 0, ultimo: -1 };
      c.n++; c.ultimo = i;                       // date: dal più vecchio al più recente
      conta.set(e, c);
      conti.set(fonte(v), conta);
    });
    const marchi = new Map(), legenda = [];
    let solita = "";
    for (const [f, conta] of conti) {
      if (conta.size < 2) continue;
      const ord = [...conta.entries()].sort((a, b) => (b[1].n - a[1].n) || (b[1].ultimo - a[1].ultimo));
      solita = solita || ord[0][0];
      ord.slice(1).forEach(([e]) => {
        if (!simboli.has(e)) simboli.set(e, SEGNI[simboli.size] || "•");
        marchi.set(f + "|" + e, simboli.get(e));
        legenda.push({ segno: simboli.get(e), esame: e, solita: ord[0][0] });
      });
    }
    if (!marchi.size) return { solita: "", segno: () => "", legenda: [] };
    return {
      solita,
      segno: (v) => (v ? marchi.get(fonte(v) + "|" + String(v.esame || r.esame || "").trim()) || "" : ""),
      legenda,
    };
  }

  const nomiInattesi = (rows) => {
    const out = [];
    for (const r of rows || []) {
      const n = String(r.nome || "").trim();
      if (n && !siglaCurata(n) && !out.includes(n)) out.push(n);
    }
    return out;
  };

  // ---- L'IDENTITÀ DI UN ANALITA, una per tutto il programma (3.98.7)
  // Il medico: «manca la troponina… e se clicco Visualizza esami cambia tutti gli esami». Le due fonti — il
  // portale e la finestra Risultati — scrivono lo stesso analita con nomi diversi («WBC», «Leucociti»,
  // «S-Creatinina», «P- POCT CREATININA»): per nome erano due righe, e la regola delle sigle ambigue le
  // scriveva per esteso tutte e due. L'identità è la SIGLA curata (con il campione che la cambia: U·Hb,
  // l'emogas a parte, la percentuale della formula a parte); un nome che l'elenco non conosce resta sé stesso
  // (valKey: «S-100» resta intero) e finisce in «Altri», mai perso. La usano la fusione (fondiStorico) e la
  // presentazione (presentaLab, etichettaRiga): lo stesso analita ha lo stesso nome, lo stesso gruppo e la
  // stessa unità prima e dopo ogni lettura.
  const umRiga = (r) => String(((r && r.valori) || []).find((v) => v && v.um)?.um || "").trim();
  // (3.99.4) …e il MATERIALE: l'esame urine (U·pH, U·GB), il liquor, un versamento (materialeDi); un pacchetto di
  // materiali diversi «|?», a sé. Un test molecolare («PCR» di un virus) non è la proteina C reattiva: per esteso.
  // La troponina I e la T restano una riga (un ospedale, un dosaggio), col nome che il laboratorio le dà (etichettaRiga).
  function chiaveAnalita(nome, esame, um = "") {
    const n = String(nome || "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    if (!n) return "";
    const ega = eEga(esame) ? "|ega" : "";
    const mat = materialeDi(esame);
    if (!siglaCurata(n) || eMolecolare(n, esame)) return "n:" + valKey(n) + ega + (mat ? "|" + mat : "");
    const sg = siglaIn(n, esame);
    const pct = FORMULA.has(sigla(n)) && (/%/.test(n) || String(um || "").trim() === "%");
    return "s:" + sg + (pct ? "|%" : "") + ega + (mat === "?" ? "|?" : "");
  }
  // (3.98.7) Il secondo valore, quando le due fonti non coincidono: «portale 12.2↑» — sempre in vista, mai solo
  // in un tooltip, finché una registrazione vera non dice quale delle due vale (la finestra è «parziale»).
  const frecciaDi = (s) => (s ? (s < 0 ? "↓" : "↑") : "");
  const testoAltro = (a) => (a && a.v ? `${a.fonte === "portale" || !a.fonte ? "portale" : a.fonte} ${a.v}${frecciaDi(a.stato)}` : "");
  // Il nome che si legge in tabella: la sigla; un nome fuori elenco per esteso (sottolineato a puntini);
  // una seconda misura dello stesso analita nello stesso prelievo con la SUA etichetta («GB · 2ª misura»,
  // «Hb · tHb»), mai due righe anonime. `ambS`: le sigle ambigue rimaste (sigleAmbigue) — dopo la fusione
  // per identità non ne resta quasi nessuna.
  const rigaGrezza = (r, ambS) => !r.etichetta && (!siglaCurata(r.nome) || !!(ambS && ambS.has(chiaveAmbigua(r))));
  function etichettaRiga(r, ambS) {
    if (r.etichetta) return r.etichetta;
    const nome = String(r.nome || "").replace(/\s+/g, " ").trim();
    // (la troponina: il nome che il laboratorio le dà — «Troponina I hs», «Troponina T hs» — mai solo «Trop»)
    if (!rigaGrezza(r, ambS) && sigla(nome) === "Trop") return nome;
    // (un test molecolare: per esteso, con il suo esame se il nome da solo dice «PCR»)
    if (eMolecolare(nome, r.esame)) return MOLECOLARE.test(nome) ? nome : `${nome} · ${String(r.esame || "").replace(/\s+/g, " ").trim().slice(0, 40)}`;
    // (un pacchetto di materiali diversi — emocromo ed esame urine — non dice di quale è la riga: il nome e il pacchetto)
    if (materialeDi(r.esame) === "?") return `${nome} (${String(r.esame || "").replace(/\s+/g, " ").trim().slice(0, 50)})`;
    if (!rigaGrezza(r, ambS)) return siglaIn(nome, r.esame);
    return nome + (eEga(r.esame) && ambS && ambS.has(chiaveAmbigua(r)) ? " (EGA)" : "");
  }

  // ---- comparing draws -----------------------------------------------------
  // The identity of an analyte across draws: the same name however the
  // laboratory spelled it. Rows of two draws meet on this key.
  // Il campione neutro (S-, P-, B-…) non fa l'identità, come per sigla(): «S-Sodio» del portale
  // e «Sodio» della finestra Risultati sono lo stesso analita — solo se il resto è un nome noto
  // («S-100» resta intero), e U-/Lcr- restano. pCO₂ = pCO2, «Linfociti%» = «Linfociti %».
  const valKey = (nome) => { const n = String(nome || "").replace(/&nbsp;/g, " ").normalize("NFKC"), { pre, resto } = scomponi(n); return (siglaCurata(n) ? pre + resto : n).replace(/[^a-zà-ù0-9%+]+/gi, " ").replace(/\s*%\s*/g, " % ").trim().toLowerCase(); };

  // First ~160 chars of visible page text, for the log when a page is unexpected.
  function snippet(doc) {
    return (doc.body?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 160);
  }

  // Fail-closed episode pinning: crea/exam pages ALWAYS carry EPISODIO_ID in
  // the audited system, so a page without one is itself an anomaly.
  // IMPORTANT: trust the DOCUMENT first — the response URL only echoes the id
  // WE requested, so it is not independent evidence of what the server served.
  function assertSameEpisode(doc, episodeId, what) {
    const found = findEpisodeIdInDoc(doc);
    if (!found) {
      throw restaQui(new StopError(`Episodio non identificabile nella pagina "${what}"`, "Interrotto per sicurezza."));
    }
    if (episodeId && found !== episodeId) {
      throw restaQui(new StopError(`La pagina "${what}" appartiene a un altro episodio (${found} ≠ ${episodeId})`, "Interrotto per sicurezza."));
    }
  }
  // Un errore dopo il quale la scheda NON va portata sul carrello: un episodio
  // che non torna (quel carrello potrebbe essere di un altro paziente), la
  // sessione scaduta, un'altra scheda al lavoro sulla stessa richiesta.
  const restaQui = (err) => { err.restaQui = true; return err; };
  // Uno stop dopo il quale il giro ritenta da solo, una volta: un elenco
  // venuto male (la riga che non si vede, l'elenco di un'altra risorsa).
  const ritentabile = (err) => { err.ritentabile = true; return err; };

  // (3.99.3) La pagina di UN paziente, certa, anche senza i pulsanti delle richieste (un login che non ordina, la build
  // Infermeria): il modulo della scheda clinica (form AmbulatorioPSO con MVPG=PsoEpisodioClinicoAmbulatorio e il suo
  // EPISODIO_ID), l'indirizzo che non dice un altro episodio, e nessun altro episodio nominato nella pagina (una lista
  // ne nomina tanti). → { ep, tipo } o { motivo, tipo }. `tipo`: l'MVPG della pagina; nel motivo solo nomi di pagine e
  // di moduli, mai un dato del paziente.
  const PAGINA_SCHEDA = "PsoEpisodioClinicoAmbulatorio";
  function paginaPaziente(doc, baseUrl) {
    const mvpgUrl = param(baseUrl, "MVPG") || "";
    const f = doc.querySelector('form[name="AmbulatorioPSO"]');
    let mvpgForm = "", epForm = "";
    try { const u = new URL(f ? f.getAttribute("action") || "" : "", baseUrl); mvpgForm = u.searchParams.get("MVPG") || ""; epForm = u.searchParams.get("EPISODIO_ID") || ""; } catch { /* sotto */ }
    const tipo = mvpgUrl || mvpgForm || "";
    const nome = `pagina «${tipo || "senza MVPG"}»`;
    if (!f) return { motivo: `${nome} senza il modulo AmbulatorioPSO della scheda clinica: questa pagina non la conosco`, tipo };
    if (mvpgForm !== PAGINA_SCHEDA) return { motivo: `${nome}: il modulo AmbulatorioPSO non è della scheda clinica (MVPG «${mvpgForm || "nessuno"}»)`, tipo };
    if (!epForm) return { motivo: `${nome}: il modulo AmbulatorioPSO senza EPISODIO_ID`, tipo };
    const epUrl = param(baseUrl, "EPISODIO_ID");
    if (epUrl && epUrl !== epForm) return { motivo: `${nome}: l'episodio dell'indirizzo non è quello del modulo`, tipo };
    // gli episodi che la pagina nomina: nei link, nelle azioni dei moduli, negli onclick (window.open(…)), nei campi
    // nascosti EPISODIO_ID — uno diverso, e la pagina non è certa
    const altro = (v) => { let x = ""; try { x = decodeURIComponent(v); } catch { x = v; } return !!x && x !== epForm; };
    for (const el of doc.querySelectorAll('a[href*="EPISODIO_ID="], form[action*="EPISODIO_ID="], [onclick*="EPISODIO_ID="]')) {
      for (const at of ["href", "action", "onclick"]) {
        for (const m of String(el.getAttribute(at) || "").matchAll(/[?&]EPISODIO_ID=([^&#'"\s;)]*)/g)) if (altro(m[1])) return { motivo: `${nome}: la pagina nomina più di un episodio`, tipo };
      }
    }
    for (const el of doc.querySelectorAll('input[name="EPISODIO_ID"]')) if (altro(String(el.getAttribute("value") ?? el.value ?? "").trim())) return { motivo: `${nome}: un campo EPISODIO_ID della pagina dice un altro episodio`, tipo };
    return { ep: epForm, tipo: tipo || mvpgForm };
  }

  // (Fix 3.99.3) Un pulsante della barra del gestionale («Richieste Laboratorio», «Apri Terapia»…) ACCESO: quando il
  // gestionale mostra il paziente in sola lettura (un login che non può, o un paziente di un'altra area — anche al medico)
  // i pulsanti NON mancano: ci sono, spenti — `class="myButtonDisable" disabled href="#"`, grigi —; acceso è
  // `class="myButton"` con l'indirizzo della pagina dopo. Spento: la classe myButtonDisable, l'attributo disabled, o un
  // href che non porta da nessuna parte («#», vuoto, javascript:), o aria-disabled="true". Lo stesso giudizio per tutti
  // (patientModel: gli ordini, le Richieste, la Tabella esami; linkTerapia e terapiaSpenta, 85-terapia.js: la terapia).
  function pulsanteAcceso(a) {
    if (!a) return false;
    const href = String(a.getAttribute("href") || "").trim();
    return !(a.classList && a.classList.contains("myButtonDisable")) && !a.hasAttribute("disabled") && a.getAttribute("aria-disabled") !== "true"
      && !!href && !/^#/.test(href) && !/^javascript:/i.test(href);
  }
  // Patient page: entry links to open a new richiesta — solo da un pulsante acceso. `spente`: i pulsanti ci sono, ma
  // tutti spenti (la pagina in sola lettura): la pagina di un paziente che da qui non si può ordinare.
  function patientModel(doc, baseUrl) {
    const trovati = [];
    const link = (title) => {
      const a = doc.querySelector(`a[title="${title}"]`);
      if (a) trovati.push(a);
      return pulsanteAcceso(a) ? absUrl(a, "href", baseUrl) : null;
    };
    const labUrl = link("Richieste Laboratorio"), radioUrl = link("Richieste Radiologia");
    return { labUrl, radioUrl, ...(trovati.length && !labUrl && !radioUrl ? { spente: true } : {}) };
  }

