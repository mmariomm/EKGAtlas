/*
 * PS Assist — il diario delle icone degli esami (passivo, locale, anonimo).
 *
 * Per decidere come tenere aggiornati gli esami dei pazienti del medico con
 * meno richieste possibili servono fatti che solo il gestionale vero mostra:
 * che icone porta la lista dell'area accanto a ogni paziente, come cambiano,
 * quanto spesso la lista si ricarica e perché, se «il mio paziente» si
 * riconosce con certezza. Questo file li ANNOTA, senza chiedere niente:
 *   - nella pagina (content script del gestionale, finestra principale): a ogni
 *     pagina che il medico carica — liste, pagina del paziente, finestra
 *     Risultati — legge il DOM che c'è già, dopo il caricamento, quando il
 *     browser è libero (requestIdleCallback), a tempo limitato; pagine troppo
 *     grandi solo nell'intestazione. Nessuna richiesta, nessun permesso nuovo,
 *     nessuno script nel mondo della pagina. Manda al service worker una
 *     struttura senza nomi né testo: nomi di file delle icone, tipi di link,
 *     identificativi grezzi (che il service worker trasforma subito in
 *     impronte), i codici del catalogo fra parentesi, e la «forma» dei titoli
 *     delle icone che non conosciamo, senza lunghezze (una corsa di maiuscole
 *     → A+, di minuscole → a+, di cifre → 9+; una sola resta A/a/9; al più 20).
 *     Il nome dell'operatore si confronta QUI con i medici della lista e della
 *     pagina: escono solo conteggi e forme, mai un nome.
 *   - nel service worker (importato da bg.js): le impronte (HMAC-SHA-256 con
 *     un sale casuale tenuto in storage.local, cambiato ogni giorno e mai
 *     esportato: 8 caratteri esadecimali), il diario in storage.local a
 *     fette di un'ora (24 ore, al più 4000 voci, le più vecchie se ne vanno),
 *     e il testo per lo zip di ogni Registrazione (testi/icone-esami.txt: un
 *     riassunto in testa, poi una riga per pagina).
 *   - le funzioni pure (estrai, impronte, testo) stanno in globalThis.DiarioIcone:
 *     le provano test/nodo/diario-icone.mjs sulle pagine di esempio.
 * Spento da ⋯ → Registrazioni («Diario delle icone degli esami»): niente si
 * annota, e quello che c'era si cancella.
 */
(function (g) {
  "use strict";
  // ---------------------------------------------------------------- costanti
  const VERSIONE = 1;
  const ORA = 3600e3, GIORNO = 24 * ORA;
  const VOCI_MAX = 4000, FETTA_MAX = 1200;
  const DEC_MAX = 3e6;                 // un HTML più grande: solo l'intestazione
  const TEMPO_MAX = 120;               // ms di lettura: oltre, il resto si lascia (tronca)
  const RIGHE_MAX = 120, ICONE_MAX = 40, DIARIO_MAX = 150, CODICI_MAX = 30;
  const PAIO_MS = 3 * 60e3;            // lista e diario «insieme»: entro 3 minuti
  // le icone degli esami (richiesta e documento)
  const ESAME = new Set(["laboratorio.png", "radiologia.png", "consulenza.png", "erogata.gif", "referto.gif", "foto.png", "diaweb.gif"]);
  const TIPO_ESAME = { "laboratorio.png": "lab", "radiologia.png": "rad", "consulenza.png": "cons" };

  // ---------------------------------------------------------------- utilità
  const spazi = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  // la forma di un titolo, senza le lunghezze: ogni corsa di maiuscole → «A+», di minuscole → «a+», di
  // cifre → «9+» (una sola resta «A», «a», «9»: le iniziali contano); segni e spazi come sono; al più 20
  function maschera(t) {
    const s = String(t == null ? "" : t).slice(0, 400).replace(/\r?\n/g, "/").replace(/\s+/g, " ").trim();
    let out = "", prima = "", n = 0;
    const chiudi = () => { if (prima) out += n > 1 ? prima + "+" : prima; };
    for (const c of s) {
      const k = /\p{L}/u.test(c) ? (c !== c.toLowerCase() && c === c.toUpperCase() ? "A" : "a") : /\p{N}/u.test(c) ? "9" : "";
      if (k && k === prima) { n++; continue; }
      chiudi();
      if (k) { prima = k; n = 1; } else { prima = ""; n = 0; out += c; }
      if (out.length >= 20) break;
    }
    if (out.length < 20) chiudi();
    return out.slice(0, 20);
  }
  // il nome del file di un'icona: «../Themes/AFC/images/laboratorio.png?x» → «laboratorio.png»
  function nomeIcona(src) {
    const s = String(src || "").trim();
    if (/^data:/i.test(s)) return "data:";
    const b = s.split(/[?#]/)[0].split(/[/\\:]/).pop() || "";
    return /^[\w.()-]{1,40}$/.test(b) ? b : b ? "?" : "";
  }
  // un parametro da un indirizzo scritto in un attributo (href o onclick, già decodificato)
  function param(s, k) {
    const m = new RegExp(`(?:[?&]|&amp;)${k}=([^&'"#\\s)]*)`).exec(String(s || ""));
    if (!m) return "";
    try { return decodeURIComponent(m[1]); } catch { return m[1]; }
  }
  function tipoLink(s) {
    const t = String(s || "");
    if (!t.trim() || /^\s*(?:javascript:void\(0\);?|#)\s*$/i.test(t)) return "-";
    if (/RcsSession\.do/i.test(t)) return "rcs";
    if (/Sa4ViewerExtRedirect\.do/i.test(t)) return "ref";
    if (/RcsAccessiRisultatiElenco\.do/i.test(t)) return "ris";
    if (/jasperservlet|Stampa\w*\.do/i.test(t)) return "stampa";
    if (/MVPG=/i.test(t)) return "pso";
    return "altro";
  }
  // il link di un'icona: il suo <a> (onclick prima, poi href), al più fino alla riga
  function linkDi(img, fine) {
    for (let el = img; el && el !== fine; el = el.parentElement) {
      if (el.tagName === "A") {
        const oc = el.getAttribute("onclick") || "", h = el.getAttribute("href") || "";
        return { a: el, s: /window\.open|location/i.test(oc) ? oc : `${h} ${oc}` };
      }
    }
    return { a: null, s: "" };
  }
  const titoloDi = (img, a) => img.getAttribute("title") || img.getAttribute("alt") || (a && a.getAttribute("title")) || "";
  // i codici del catalogo fra parentesi, uno per nome («0-297 NT PRO-BNP (2040)»), e quanti nomi
  function codici(t) {
    const pezzi = String(t || "").split(/\r?\n|;/).map(spazi).filter(Boolean);
    const c = [];
    for (const p of pezzi) {
      const m = /\(([A-Za-z0-9]{1,12})\)\s*$/.exec(p);
      if (m && c.length < CODICI_MAX) c.push(m[1]);
    }
    return { c, n: pezzi.length };
  }
  function haClasse(el, cl) { return (" " + (el.getAttribute("class") || "") + " ").includes(" " + cl + " "); }
  function dentro(el, set) { for (let x = el; x; x = x.parentElement) if (set.has(x)) return x; return null; }

  // ---------------------------------------------------------------- i nomi
  // Si confrontano qui e non escono: conteggi e forme.
  const TITOLI = new Set(["DR", "DOTT", "DOTTSSA", "DOTTOR", "DOTTORE", "DOTTORESSA", "DRSSA", "PROF", "PROFSSA", "MED", "SIG", "SIGRA"]);
  function parole(s) {
    return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[.'’]/g, "").split(/[^A-Z0-9]+/)
      .filter((w) => w && !TITOLI.has(w));
  }
  // «normalizzato»: maiuscole, accenti, spazi, titoli, ordine delle parole
  const norma = (s) => parole(s).sort().join(" ");
  // «compatibile»: ogni parola del più corto è una parola (o l'iniziale di una parola) del più lungo, e almeno una parola intera di 3+ lettere
  function compatibile(a, b) {
    let x = parole(a), y = parole(b);
    if (!x.length || !y.length) return false;
    if (x.length > y.length) [x, y] = [y, x];
    const usate = new Set();
    let intera = false;
    for (const w of x) {
      let i = y.findIndex((v, j) => !usate.has(j) && v === w);
      if (i >= 0) { if (w.length >= 3) intera = true; }
      else i = w.length === 1 ? y.findIndex((v, j) => !usate.has(j) && v[0] === w) : -1;
      if (i < 0) return false;
      usate.add(i);
    }
    return intera;
  }
  // un confronto: 1 (lo stesso, normalizzato), "~" (compatibile), 0, "?" (manca uno dei due)
  function stesso(op, v) {
    if (!spazi(op) || !spazi(v)) return "?";
    if (norma(op) === norma(v)) return 1;
    return compatibile(op, v) ? "~" : 0;
  }
  // un gruppo di nomi della pagina contro l'operatore: quanti, quanti uguali così come sono,
  // dopo la normalizzazione, compatibili; e le forme (al più 6, con quante volte)
  function gruppoNomi(op, valori) {
    const v = valori.map(spazi).filter(Boolean);
    if (!v.length) return null;
    const o = spazi(op), forme = {};
    let e = 0, z = 0, c = 0;
    for (const x of v) {
      if (o && x === o) e++;
      if (o && norma(x) === norma(o)) z++;
      if (o && compatibile(x, o)) c++;
      const m = maschera(x);
      forme[m] = (forme[m] || 0) + 1;
    }
    const top = Object.entries(forme).sort((a, b) => b[1] - a[1]).slice(0, 6);
    return { n: v.length, e, z, c, m: top };
  }
  // chi è connesso: «Salve! Sei connesso come Utente Medico: NOME» (come reportOperatore, 80-avvio.js)
  function operatoreDi(doc) {
    let testo = "";
    try {
      if (doc.createTreeWalker && doc.body && typeof NodeFilter !== "undefined") {
        const giro = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
        for (let n = giro.nextNode(), k = 0; n && k < 4000; n = giro.nextNode(), k++) if (/connesso come/i.test(n.nodeValue)) { testo = n.nodeValue; break; }
      } else {
        for (const t of ["b", "strong", "font", "span", "td"]) {
          const el = [...doc.querySelectorAll(t)].find((x) => /connesso come/i.test(x.textContent || "") && (x.textContent || "").length < 300);
          if (el) { testo = el.textContent; break; }
        }
      }
    } catch { /* niente */ }
    const m = /connesso come[^:]*:\s*([^<\n]{1,60})/i.exec(testo);
    return m ? spazi(m[1]) : "";
  }

  // ---------------------------------------------------------------- la pagina
  function mvpgDi(doc, url) {
    const m = param(url, "MVPG");
    if (m && !param(url, "ccsForm")) return m;
    for (const f of doc.querySelectorAll("form")) {
      const n = f.getAttribute("name") || "";
      if (!/^(PazientiFiltro|AmbulatorioPSO)$/.test(n)) continue;
      const x = param(f.getAttribute("action") || "", "MVPG");
      if (x) return x;
    }
    return m;
  }
  function tipoDi(doc, url) {
    let k = mvpgDi(doc, url);
    if (!k) {
      let p = "";
      try { p = new URL(url).pathname; } catch { p = String(url || "").split(/[?#]/)[0]; }
      const m = /\/([\w-]+)\.do\b/.exec(p);
      k = m ? m[1] : p.split("/").filter(Boolean).pop() || "?";
    }
    return String(k).replace(/[^\w.-]/g, "_").slice(0, 60);
  }
  // l'HTML ha un suo refresh o suoi orologi? (meta refresh, script, onfocus/onload del body)
  function orologi(doc) {
    let meta = null;
    for (const m of doc.querySelectorAll("meta")) {
      if (!/^refresh$/i.test(m.getAttribute("http-equiv") || "")) continue;
      const n = parseFloat(m.getAttribute("content") || "");
      meta = Number.isFinite(n) ? Math.round(n) : -1;
    }
    const t = new Set();
    let testo = "";
    for (const s of doc.querySelectorAll("script")) { if (!s.getAttribute("src")) testo += (s.textContent || "").slice(0, 200e3) + "\n"; if (testo.length > 600e3) break; }
    const body = doc.querySelector("body");
    const ev = body ? `${body.getAttribute("onfocus") || ""} ${body.getAttribute("onload") || ""}` : "";
    for (const [k, re] of [["setTimeout", /\bsetTimeout\s*\(/], ["setInterval", /\bsetInterval\s*\(/], ["reload", /location\.reload\s*\(|location\.href\s*=|location\.replace\s*\(/],
      ["refreshOnFocus", /refreshOnFocus/]]) if (re.test(testo) || re.test(ev)) t.add(k);
    if (body && body.getAttribute("onfocus")) t.add("onfocus");
    if (body && body.getAttribute("onload")) t.add("onload");
    return { meta, timer: [...t] };
  }

  // Le righe dei pazienti di una lista: ogni linguetta (.myLinguetta) è un
  // paziente, la sua riga è il <tr> che la contiene (fuori dalla linguetta);
  // le icone di una riga sono quelle che stanno in quella riga e in nessuna
  // riga di paziente più interna.
  // `piu` (solo per il pannello: 27-segue-esami.js, listaEsami qui sotto — mai per il diario): ogni icona
  // porta anche il suo PSO_ID e ASSISTITO_ID grezzi e i nomi degli esami del titolo, per riconoscere la riga
  // con certezza e scrivere lo stato degli esami. Il diario non lo chiede, e impronte() non lo farebbe passare.
  function righeLista(doc, op, scade, piu = false) {
    const linguette = [...doc.querySelectorAll("div")].filter((d) => haClasse(d, "myLinguetta"));
    if (!linguette.length) return null;
    const righe = new Map();   // tr → riga
    for (const d of linguette) {
      const tr = d.parentElement && d.parentElement.closest("tr");
      if (tr && !righe.has(tr) && righe.size < RIGHE_MAX) righe.set(tr, { tr, ling: d, icone: [], altre: {}, ids: {} });
    }
    const lingSet = new Set(linguette);
    let tronca = false;
    for (const img of doc.querySelectorAll("img")) {
      if (Date.now() > scade) { tronca = true; break; }
      if (dentro(img, lingSet)) continue;
      let tr = null;
      for (let x = img.parentElement; x; x = x.parentElement) if (x.tagName === "TR" && righe.has(x)) { tr = x; break; }
      if (!tr) continue;
      const r = righe.get(tr);
      const b = nomeIcona(img.getAttribute("src"));
      const { a, s } = linkDi(img, tr);
      const k = tipoLink(s);
      // la cella della riga che la contiene (il «gruppo»)
      let cella = img;
      while (cella.parentElement && cella.parentElement !== tr) cella = cella.parentElement;
      const x = [...tr.children].indexOf(cella);
      const esame = ESAME.has(b) || k === "rcs" || k === "ref" || k === "ris";
      r.icone.push({ img, b, k, s, a, x, esame });
    }
    const out = [];
    for (const r of righe.values()) {
      const gruppi = new Set(r.icone.filter((i) => i.esame).map((i) => i.x));
      const seq = [];
      let ep = "", pz = "", as = "";
      for (const a of r.tr.querySelectorAll("a")) { const h = a.getAttribute("href") || ""; if (!ep && /EPISODIO_ID=/.test(h)) ep = param(h, "EPISODIO_ID"); }
      for (const i of r.icone) {
        if (i.k === "rcs" || i.k === "ref") { pz = pz || param(i.s, "PSO_ID"); as = as || param(i.s, "ASSISTITO_ID"); }
        if (i.esame) {
          if (seq.length >= ICONE_MAX) continue;
          const t = titoloDi(i.img, i.a), cod = codici(t);
          const v = { b: i.b, k: i.k, x: i.x };
          if (i.k === "rcs") { v.r = param(i.s, "RICHIESTA_ID"); const br = param(i.s, "BRANCA"); if (/^\d{1,4}$/.test(br)) v.br = br; }
          if (i.k === "ref") { v.f = param(i.s, "REFERTO_ID"); v.s = param(i.s, "REFERTO_SISTEMA"); }
          if (i.k === "ris") v.a = param(i.s, "RCS_ACCESSO_ID");
          if (cod.c.length) { v.c = cod.c; v.n = cod.n; } else if (t) v.m = maschera(t);
          if (piu) {
            v.p = i.k === "rcs" ? param(i.s, "PSO_ID") : "";
            v.as = i.k === "rcs" || i.k === "ref" ? param(i.s, "ASSISTITO_ID") : "";
            v.nomi = String(t || "").split(/\r?\n|;/).map(spazi).filter(Boolean).slice(0, CODICI_MAX);
          }
          seq.push(v);
        } else if (gruppi.has(i.x)) {
          if (seq.length >= ICONE_MAX) continue;
          const t = titoloDi(i.img, i.a);
          seq.push({ b: i.b, k: i.k, x: i.x, altra: 1, ...(t ? { m: maschera(t) } : {}) });
        } else r.altre[i.b] = (r.altre[i.b] || 0) + 1;
      }
      // in carico a chi è connesso? il MEDICO della riga, e il titolo della presa in carico
      const medico = [...r.tr.querySelectorAll("td")].find((td) => td.getAttribute("name") === "MEDICO");
      const presa = r.icone.find((i) => i.b === "presa_in_carico.png");
      const mt = medico ? spazi(medico.textContent) : "";
      const pt = presa ? spazi(titoloDi(presa.img, presa.a)) : "";
      const daM = mt ? stesso(op, mt) : "?";
      const daP = !pt ? "?" : /prendi in carico/i.test(pt) ? 0 : stesso(op, pt);
      const mio = daM === 1 || daP === 1 ? 1 : daM === "~" || daP === "~" ? "~" : daM === 0 || daP === 0 ? (op ? 0 : "?") : "?";
      out.push({ ep, pz, as, mio, fonte: `${mt ? "M" : ""}${pt ? "P" : ""}` || "-", icone: seq, altre: r.altre, medico: mt, presa: pt && !/prendi in carico/i.test(pt) ? pt : "" });
    }
    return { righe: out, tronca };
  }
  // il medico di una riga della lista smart: la cella dopo la linguetta che ha un <label> (il testo senza il label)
  function mediciSmart(doc) {
    const out = [];
    for (const d of doc.querySelectorAll("div")) {
      if (!haClasse(d, "myLinguetta")) continue;
      const td = d.parentElement, tr = td && td.parentElement;
      if (!td || td.tagName !== "TD" || !tr || tr.tagName !== "TR") continue;
      const celle = [...tr.children], i = celle.indexOf(td);
      const c = celle.slice(i + 1).find((x) => x.querySelector("label")) || celle[i + 3];
      if (!c) continue;
      let t = c.textContent || "";
      for (const l of c.querySelectorAll("label")) t = t.replace(l.textContent || "", " ");
      if (spazi(t)) out.push(spazi(t));
    }
    return out;
  }
  // la data di una riga del diario: DATA_ORD, se no la prima cella che la porta (come istanteRiga, 14-storico-risultati.js)
  function istante(s) {
    const t = spazi(s);
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2})[:.](\d{2})/.exec(t);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})[ ,T]+(\d{1,2})[:.](\d{2})/.exec(t);
    if (m) return Date.UTC(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1], +m[4], +m[5]);
    return null;
  }
  function istanteRiga(tr) {
    for (const i of tr.querySelectorAll("input")) if (i.getAttribute("name") === "DATA_ORD") { const x = istante(i.getAttribute("value")); if (x != null) return x; break; }
    for (const td of tr.children) { const x = istante(td.textContent); if (x != null) return x; }
    return null;
  }
  const valoreInput = (tr, nome) => { for (const i of tr.querySelectorAll("input")) if (i.getAttribute("name") === nome) return i.getAttribute("value") || ""; return ""; };
  // la pagina del paziente: ogni riga di richiesta del diario (TIPO=RICH), e l'ultima presa in carico
  function diario(doc, op, scade) {
    const righe = [...doc.querySelectorAll("tr")].filter((tr) => tr.getAttribute("id") === "RICH" || valoreInput(tr, "TIPO") === "RICH");
    const out = [];
    let tronca = false, pz = "";
    for (const tr of righe) {
      if (Date.now() > scade) { tronca = true; break; }
      if (out.length >= DIARIO_MAX) break;
      const celle = [...tr.children];
      const prima = celle[0];
      const v = { t: "", r: "", st: [] };
      for (const img of tr.querySelectorAll("img")) {
        const b = nomeIcona(img.getAttribute("src"));
        const { a, s } = linkDi(img, tr);
        const k = tipoLink(s);
        let cella = img;
        while (cella.parentElement && cella.parentElement !== tr) cella = cella.parentElement;
        if (cella === prima) {
          if (k === "rcs" && !v.r) {
            v.t = b; v.r = param(s, "RICHIESTA_ID"); pz = pz || param(s, "PSO_ID");
            const prog = param(s, "RICHIESTA_PROG"), br = param(s, "BRANCA");
            if (/^\d{1,3}$/.test(prog)) v.prog = prog;
            if (/^\d{1,4}$/.test(br)) v.br = br;
          }
          continue;
        }
        if (v.st.length >= 12) continue;
        const x = { b, k };
        if (k === "ref") { x.f = param(s, "REFERTO_ID"); x.s = param(s, "REFERTO_SISTEMA"); }
        if (k === "ris") x.a = param(s, "RCS_ACCESSO_ID");
        if (!ESAME.has(b)) { const t = titoloDi(img, a); if (t) x.m = maschera(t); }
        v.st.push(x);
      }
      const descr = valoreInput(tr, "DESCRIZIONE_TITLE") || (celle[2] && celle[2].getAttribute("title")) || "";
      const cod = codici(descr);
      if (cod.c.length) { v.c = cod.c; v.n = cod.n; }
      v.ts = istanteRiga(tr);
      out.push(v);
    }
    const t0 = Math.min(...out.map((x) => x.ts).filter((x) => x != null));
    for (const v of out) { v.min = v.ts != null && Number.isFinite(t0) ? Math.round((v.ts - t0) / 60e3) : null; delete v.ts; }
    // le prese in carico (tr#EPME): l'ultima, è di chi è connesso?
    const prese = [...doc.querySelectorAll("tr")].filter((tr) => tr.getAttribute("id") === "EPME" || valoreInput(tr, "TIPO") === "EPME")
      .map((tr, i) => ({ i, ts: istanteRiga(tr), nome: spazi(valoreInput(tr, "NOMINATIVO")) }));
    let presa = null;
    if (prese.length) {
      const conTs = prese.filter((p) => p.ts != null);
      const ultima = conTs.length ? conTs.reduce((a, b) => (b.ts > a.ts ? b : a)) : prese[0];
      presa = { mio: stesso(op, ultima.nome), n: prese.length };
    }
    return { diario: out, presa, prese: prese.map((p) => p.nome), pz, tronca };
  }
  // la finestra Risultati: quante righe di analiti hanno un valore, quante no, quante «parziale»
  function risultati(doc, url) {
    let con = 0, senza = 0, parz = 0, sez = 0;
    for (const td of doc.querySelectorAll("td")) {
      if (!haClasse(td, "AFCColumnTD") || spazi(td.textContent) !== "Valore") continue;
      const testa = td.parentElement;
      if (!testa || !testa.parentElement) continue;
      const col = [...testa.children].map((c) => spazi(c.textContent).toLowerCase());
      const iv = col.indexOf("valore"), is = col.findIndex((c) => c === "stato");
      sez++;
      let dopo = false;
      for (const tr of testa.parentElement.children) {
        if (tr === testa) { dopo = true; continue; }
        if (!dopo || tr.tagName !== "TR") continue;
        const c = [...tr.children];
        if (c.length <= iv || !c.every((x) => x.tagName === "TD")) continue;
        if (c.some((x) => haClasse(x, "AFCColumnTD"))) break;
        const val = spazi(c[iv] && c[iv].textContent);
        if (val) con++; else senza++;
        if (is >= 0 && /parzial/i.test(spazi(c[is] && c[is].textContent))) parz++;
      }
    }
    let acc = param(url, "RCS_ACCESSO_ID");
    if (!acc) for (const a of doc.querySelectorAll("a")) { acc = param(a.getAttribute("href") || "", "RCS_ACCESSO_ID"); if (acc) break; }
    return { a: acc, con, senza, parz, sez };
  }
  const contoLista = (doc) => {
    for (const a of doc.querySelectorAll("a")) {
      if (!haClasse(a, "shiny-button-selected")) continue;
      const m = /\((\d+)\)\s*$/.exec(spazi(a.textContent));
      if (m) return Number(m[1]);
    }
    return null;
  };

  // Tutto quello che si annota di una pagina, ancora con gli identificativi
  // grezzi (il service worker li trasforma in impronte prima di tenerli) e
  // senza un nome: i nomi si confrontano qui. `ctx`: { operatore, scade }.
  function estrai(doc, url, ctx = {}) {
    const op = spazi(ctx.operatore != null ? ctx.operatore : operatoreDi(doc));
    const scade = ctx.scade || Date.now() + TEMPO_MAX;
    const k = tipoDi(doc, url);
    const rec = { v: VERSIONE, k, cl: "altro", ...orologi(doc) };
    const nomi = {};
    if (/RcsAccessiRisultatiElenco/i.test(k)) { rec.cl = "risultati"; rec.ris = risultati(doc, url); }
    const lista = righeLista(doc, op, scade);
    if (lista && lista.righe.length) {
      rec.cl = "lista";
      rec.conto = contoLista(doc);
      rec.righe = lista.righe.map(({ medico, presa, ...r }) => r);
      if (lista.tronca) rec.tronca = 1;
      const m = gruppoNomi(op, lista.righe.map((r) => r.medico));
      if (m) nomi.MEDICO = m;
      const p = gruppoNomi(op, lista.righe.map((r) => r.presa));
      if (p) nomi.PRESA = p;
      if (/PsoPazientiSmart/i.test(k)) { const s = gruppoNomi(op, mediciSmart(doc)); if (s) nomi.SMART = s; }
    }
    if (rec.cl === "altro") {
      const d = diario(doc, op, scade);
      if (d.diario.length || d.presa || /PsoEpisodioClinicoAmbulatorio/i.test(k)) {
        rec.cl = "paziente";
        rec.ep = param(url, "EPISODIO_ID") || (() => { for (const f of doc.querySelectorAll("form")) { const x = param(f.getAttribute("action") || "", "EPISODIO_ID"); if (x) return x; } return ""; })();
        rec.pz = d.pz;
        rec.diario = d.diario;
        if (d.presa) rec.presa = d.presa;
        if (d.tronca) rec.tronca = 1;
        const e = gruppoNomi(op, d.prese);
        if (e) nomi.EPME = e;
      }
    }
    rec.op = op ? maschera(op) : "";
    if (Object.keys(nomi).length) rec.nomi = nomi;
    return rec;
  }

  // ---------------------------------------------------------------- impronte
  // Dal grezzo alla voce del diario: ogni identificativo diventa un'impronta
  // (hash8: una funzione asincrona stringa → 8 esadecimali), ogni altra cosa
  // passa da un filtro che lascia solo la sua forma — niente testo può
  // arrivare nel diario, nemmeno se la pagina mandasse altro.
  const B = (x) => (/^[\w.()-]{1,40}$/.test(String(x || "")) ? String(x) : x ? "?" : "");
  const K = (x) => (["rcs", "ref", "ris", "stampa", "pso", "altro", "-"].includes(x) ? x : "altro");
  const M = (x) => String(x || "").replace(/[^Aa9 \p{P}\p{S}]/gu, "?").slice(0, 20);
  const C = (l) => (Array.isArray(l) ? l.filter((c) => /^[A-Za-z0-9]{1,12}$/.test(String(c))).slice(0, CODICI_MAX).map(String) : []);
  const N = (x, max = 1e9) => (x != null && x !== "" && Number.isFinite(Number(x)) ? Math.max(-max, Math.min(max, Math.round(Number(x)))) : null);
  const MIO = (x) => (x === 1 || x === 0 || x === "~" ? x : "?");
  const corto = (x, re) => (re.test(String(x || "")) ? String(x) : "");
  async function impronte(gr, hash8) {
    const ids = new Map();
    const h = async (x) => {
      const s = String(x == null ? "" : x).trim().slice(0, 120);
      if (!s) return "";
      if (!ids.has(s)) ids.set(s, hash8(s));
      return ids.get(s);
    };
    const o = { v: VERSIONE, k: String(gr.k || "?").replace(/[^\w.-]/g, "_").slice(0, 60), cl: ["lista", "paziente", "risultati", "altro"].includes(gr.cl) ? gr.cl : "altro" };
    if (gr.meta != null) o.meta = N(gr.meta, 1e6);
    o.timer = (Array.isArray(gr.timer) ? gr.timer : []).filter((t) => ["setTimeout", "setInterval", "reload", "refreshOnFocus", "onfocus", "onload"].includes(t));
    if (gr.tronca) o.tronca = 1;
    if (gr.grande) o.grande = 1;
    o.op = M(gr.op);
    if (gr.conto != null) o.conto = N(gr.conto, 1e4);
    if (Array.isArray(gr.righe)) {
      o.righe = [];
      for (const r of gr.righe.slice(0, RIGHE_MAX)) {
        const icone = [];
        for (const i of (Array.isArray(r.icone) ? r.icone : []).slice(0, ICONE_MAX)) {
          const v = { b: B(i.b), k: K(i.k), x: N(i.x, 99) };
          if (i.altra) v.altra = 1;
          if (i.r) v.r = await h(i.r);
          if (i.f) v.f = await h(i.f);
          if (i.s) v.s = await h(i.s);
          if (i.a) v.a = await h(i.a);
          if (i.br) v.br = corto(i.br, /^\d{1,4}$/);
          const c = C(i.c);
          if (c.length) { v.c = c; v.n = N(i.n, 999); }
          if (i.m) v.m = M(i.m);
          icone.push(v);
        }
        const altre = {};
        for (const [b, n] of Object.entries(r.altre && typeof r.altre === "object" ? r.altre : {}).slice(0, 30)) altre[B(b)] = N(n, 999);
        o.righe.push({ ep: await h(r.ep), pz: await h(r.pz), as: await h(r.as), mio: MIO(r.mio), fonte: corto(r.fonte, /^(M|P|MP|-)$/) || "-", icone, altre });
      }
    }
    if (Array.isArray(gr.diario)) {
      o.ep = await h(gr.ep); o.pz = await h(gr.pz);
      o.diario = [];
      for (const d of gr.diario.slice(0, DIARIO_MAX)) {
        const st = [];
        for (const x of (Array.isArray(d.st) ? d.st : []).slice(0, 12)) {
          const v = { b: B(x.b), k: K(x.k) };
          if (x.f) v.f = await h(x.f);
          if (x.s) v.s = await h(x.s);
          if (x.a) v.a = await h(x.a);
          if (x.m) v.m = M(x.m);
          st.push(v);
        }
        const v = { t: B(d.t), r: await h(d.r), min: N(d.min, 1e6), st };
        if (d.prog) v.prog = corto(d.prog, /^\d{1,3}$/);
        if (d.br) v.br = corto(d.br, /^\d{1,4}$/);
        const c = C(d.c);
        if (c.length) { v.c = c; v.n = N(d.n, 999); }
        o.diario.push(v);
      }
      if (gr.presa) o.presa = { mio: MIO(gr.presa.mio), n: N(gr.presa.n, 999) };
    }
    if (gr.ris) o.ris = { a: await h(gr.ris.a), con: N(gr.ris.con, 1e4), senza: N(gr.ris.senza, 1e4), parz: N(gr.ris.parz, 1e4), sez: N(gr.ris.sez, 99) };
    if (gr.nomi && typeof gr.nomi === "object") {
      o.nomi = {};
      for (const gk of ["MEDICO", "PRESA", "SMART", "EPME"]) {
        const x = gr.nomi[gk];
        if (!x) continue;
        o.nomi[gk] = { n: N(x.n, 1e4), e: N(x.e, 1e4), z: N(x.z, 1e4), c: N(x.c, 1e4), m: (Array.isArray(x.m) ? x.m : []).slice(0, 6).map(([m, n]) => [M(m), N(n, 1e4)]) };
      }
    }
    // la navigazione: tutti numeri e parole scelte qui
    const nv = gr.nav && typeof gr.nav === "object" ? gr.nav : {};
    o.nav = {
      t: ["navigate", "reload", "back_forward", "prerender"].includes(nv.t) ? nv.t : "?",
      via: ["clic", "fuoco", "modulo", "tasto", "ricarica", "indietro", "da sé", "nuova", "?"].includes(nv.via) ? nv.via : "?",
      dt: N(nv.dt, 1e7), dur: N(nv.dur, 1e7), tx: N(nv.tx, 1e10), enc: N(nv.enc, 1e10), dec: N(nv.dec, 1e10), ttfb: N(nv.ttfb, 1e7),
      vis: nv.vis === "hidden" ? "hidden" : nv.vis === "visible" ? "visible" : "?", fuoco: nv.fuoco ? 1 : 0, popup: nv.popup ? 1 : 0,
      da: String(nv.da || "").replace(/[^\w.-]/g, "_").slice(0, 60), cue: {},
    };
    for (const c of ["clic", "fuoco", "invio", "tasto", "uscita"]) if (nv.cue && nv.cue[c] != null) o.nav.cue[c] = N(nv.cue[c], 1e7);
    if (gr.ms != null) o.ms = N(gr.ms, 1e6);
    return o;
  }

  // ---------------------------------------------------------------- il testo
  const p2 = (n) => String(n).padStart(2, "0");
  const ora = (ts) => { const d = new Date(ts); return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; };
  const kb = (b) => (b == null ? "?" : `${(b / 1024).toFixed(1).replace(".", ",")}KB`);
  const mediana = (l) => { const v = l.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2); };
  const quant = (l, q) => { const v = l.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return v.length ? v[Math.min(v.length - 1, Math.floor(q * v.length))] : null; };
  const sec = (s) => (s == null ? "?" : s < 120 ? `${s}s` : s < 7200 ? `${Math.round(s / 60)}′` : `${(s / 3600).toFixed(1).replace(".", ",")}h`);
  const durata = (ms) => (ms == null ? "?" : `${ms}ms`);
  const conta = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
  const elenco = (o, max = 40) => Object.entries(o).sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, max).map(([k, n]) => `${k} ${n}`).join(" · ");
  const forme = (m) => (m || []).map(([f, n]) => `«${f}»×${n}`).join(" ");

  function iconaTesto(i) {
    let s = `${i.b}${i.k !== "-" ? ` ${i.k}` : ""}`;
    if (i.r) s += ` r=${i.r}`;
    if (i.f) s += ` f=${i.f}`;
    if (i.s) s += ` s=${i.s}`;
    if (i.a) s += ` a=${i.a}`;
    if (i.br) s += ` br${i.br}`;
    if (i.c) s += ` (${i.c.join(",")}; ${i.n} nomi)`;
    if (i.m != null) s += ` «${i.m}»`;
    return s;
  }
  function nomiTesto(n) {
    if (!n) return "";
    return Object.entries(n).map(([g, x]) => `${g} ${x.n}: uguali ${x.e} · normalizzati ${x.z} · compatibili ${x.c} ${forme(x.m)}`).join(" | ");
  }
  function rigaTesto(v) {
    const n = v.nav || {};
    const cue = Object.entries(n.cue || {}).map(([k, x]) => `${k} ${x}ms`).join(", ");
    let s = `${ora(v.ts)} ${v.cl} ${v.k} · scheda ${v.tab ?? "?"} · ${n.t}/${n.via}${cue ? ` (${cue})` : ""} · dopo ${sec(n.dt)} · ${durata(n.dur)} · ttfb ${durata(n.ttfb)} · tx ${kb(n.tx)} · enc ${kb(n.enc)}`
      + ` · ${n.vis}${n.fuoco ? "+fuoco" : ""}${n.popup ? " · finestra" : ""}${n.da ? ` · da ${n.da}` : ""} · meta ${v.meta == null ? "-" : v.meta} · orologi ${(v.timer || []).join(",") || "-"}`
      + ` · lettura ${durata(v.ms)}${v.tronca ? " · TRONCA" : ""}${v.grande ? " · GRANDE (solo intestazione)" : ""} · sale ${v.sg ?? "?"}`;
    if (v.op != null && (v.nomi || v.cl !== "altro")) s += ` · operatore «${v.op || "?"}»`;
    if (v.nomi) s += ` · nomi: ${nomiTesto(v.nomi)}`;
    if (v.eq) s += " · UGUALE alla precedente (stessa scheda, stesso tipo)";
    if (v.righe) {
      s += ` · ${v.righe.length} righe${v.conto != null ? ` (la lista dice ${v.conto})` : ""}`;
      v.righe.forEach((r, i) => {
        const altre = elenco(r.altre || {}, 20);
        s += ` ‖ #${i + 1} ep=${r.ep || "-"} pz=${r.pz || "-"} mio=${r.mio}(${r.fonte}): ${r.icone.map(iconaTesto).join(" · ") || "nessuna icona d'esame"}${altre ? ` [altre: ${altre}]` : ""}`;
      });
    }
    if (v.diario) {
      s += ` · ep=${v.ep || "-"} pz=${v.pz || "-"} · ${v.diario.length} richieste${v.presa ? ` · ultima presa in carico: mio=${v.presa.mio} (${v.presa.n} prese)` : ""}`;
      v.diario.forEach((d, i) => {
        s += ` ‖ #${i + 1} ${d.t || "?"} r=${d.r || "-"}${d.prog ? ` prog${d.prog}` : ""}${d.br ? ` br${d.br}` : ""} +${d.min == null ? "?" : d.min}′${d.c ? ` (${d.c.join(",")}; ${d.n} nomi)` : ""}: ${d.st.map(iconaTesto).join(" · ") || "nessuna icona di stato"}`;
      });
    }
    if (v.ris) s += ` · accesso a=${v.ris.a || "-"}: ${v.ris.con} con valore, ${v.ris.senza} senza, ${v.ris.parz} parziali (${v.ris.sez} tabelle)`;
    return s;
  }

  // Le voci «uguale alla precedente» riprendono righe e diario dalla precedente della stessa scheda e tipo.
  function espandi(voci) {
    const ultimo = new Map(), out = [];
    for (const v of voci) {
      const ch = `${v.tab}|${v.k}`;
      if (v.eq) {
        const p = ultimo.get(ch);
        out.push(p ? { ...p, ts: v.ts, nav: v.nav, ms: v.ms, eq: 1, sg: v.sg, tab: v.tab } : v);
        continue;
      }
      if (v.righe || v.diario || v.ris) ultimo.set(ch, v);
      out.push(v);
    }
    return out;
  }
  // lo «stato» di una richiesta nel diario: le icone di stato, senza le stampe
  const statoDiario = (d) => d.st.filter((x) => x.k !== "stampa").map((x) => x.b).join("+") || "—";
  const tipoBreve = (b) => TIPO_ESAME[b] || "?";

  function riassunto(voci0) {
    const voci = espandi(voci0);
    const L = [];
    if (!voci.length) return ["Nessuna pagina annotata nelle ultime 24 ore."];
    L.push(`Pagine annotate: ${voci.length}, dalle ${ora(voci[0].ts)} alle ${ora(voci[voci.length - 1].ts)} (ultime 24 ore).`);
    // 1. caricamenti per tipo di pagina
    L.push("", "CARICAMENTI PER TIPO DI PAGINA (n · come · mediane: durata, tx, enc, lettura)");
    const perK = {};
    for (const v of voci) (perK[v.k] = perK[v.k] || []).push(v);
    for (const [k, l] of Object.entries(perK).sort((a, b) => b[1].length - a[1].length)) {
      const via = {};
      for (const v of l) conta(via, `${v.nav?.t}/${v.nav?.via}`);
      const nasc = l.filter((v) => v.nav?.vis === "hidden").length, ug = l.filter((v) => v.eq).length;
      L.push(`  ${k} (${l[0].cl}): ${l.length} · ${elenco(via)} · ${durata(mediana(l.map((v) => v.nav?.dur)))} · tx ${kb(mediana(l.map((v) => v.nav?.tx)))} · enc ${kb(mediana(l.map((v) => v.nav?.enc)))}`
        + ` · lettura ${durata(mediana(l.map((v) => v.ms)))} (max ${durata(Math.max(...l.map((v) => v.ms || 0)))})${nasc ? ` · ${nasc} in schede nascoste` : ""}${ug ? ` · ${ug} uguali alla precedente` : ""}`
        + `${l.some((v) => v.meta != null) ? ` · meta refresh ${[...new Set(l.map((v) => v.meta).filter((x) => x != null))].join(",")}s` : ""}`
        + `${l.some((v) => v.timer?.length) ? ` · orologi ${[...new Set(l.flatMap((v) => v.timer || []))].join(",")}` : ""}`);
    }
    // 2. intervalli fra due caricamenti di una lista (stessa scheda)
    L.push("", "LISTE: SECONDI DAL CARICAMENTO PRECEDENTE DELLO STESSO TIPO, NELLA STESSA SCHEDA");
    for (const [k, l] of Object.entries(perK)) {
      if (l[0].cl !== "lista") continue;
      const dt = l.map((v) => v.nav?.dt).filter((x) => x != null);
      if (!dt.length) { L.push(`  ${k}: nessun intervallo (${l.length} caricamenti, ognuno il primo della sua scheda)`); continue; }
      const fasce = { "<10s": 0, "10-30s": 0, "30-60s": 0, "1-2′": 0, "2-5′": 0, "5-15′": 0, "15-60′": 0, ">1h": 0 };
      for (const s of dt) conta(fasce, s < 10 ? "<10s" : s < 30 ? "10-30s" : s < 60 ? "30-60s" : s < 120 ? "1-2′" : s < 300 ? "2-5′" : s < 900 ? "5-15′" : s < 3600 ? "15-60′" : ">1h");
      const perVia = {};
      for (const v of l) if (v.nav?.dt != null) (perVia[v.nav.via] = perVia[v.nav.via] || []).push(v.nav.dt);
      L.push(`  ${k}: ${dt.length} intervalli · min ${sec(Math.min(...dt))} · 25% ${sec(quant(dt, 0.25))} · mediana ${sec(mediana(dt))} · 75% ${sec(quant(dt, 0.75))} · max ${sec(Math.max(...dt))}`);
      L.push(`    fasce: ${Object.entries(fasce).filter(([, n]) => n).map(([f, n]) => `${f} ${n}`).join(" · ")}`);
      L.push(`    per come: ${Object.entries(perVia).map(([w, x]) => `${w} ${x.length} (mediana ${sec(mediana(x))})`).join(" · ")}`);
    }
    // 3. icone viste
    L.push("", "ICONE VISTE (quante volte; nella lista: d'esame / altre del gruppo / altre della riga; nel diario: tipo / stato)");
    const ic = { lista: {}, gruppo: {}, riga: {}, tipo: {}, stato: {} };
    for (const v of voci) {
      for (const r of v.righe || []) {
        for (const i of r.icone) conta(i.altra ? ic.gruppo : ic.lista, `${i.b}${i.k !== "-" ? "/" + i.k : ""}${i.altra && i.m != null ? ` «${i.m}»` : ""}`);
        for (const [b, n] of Object.entries(r.altre || {})) conta(ic.riga, b, n);
      }
      for (const d of v.diario || []) { conta(ic.tipo, d.t || "?"); for (const x of d.st) conta(ic.stato, `${x.b}/${x.k}${x.m != null ? ` «${x.m}»` : ""}`); }
    }
    for (const [n, o] of [["lista, d'esame", ic.lista], ["lista, altre nel gruppo", ic.gruppo], ["lista, altre nella riga", ic.riga], ["diario, tipo", ic.tipo], ["diario, stato", ic.stato]]) {
      L.push(`  ${n}: ${elenco(o, 60) || "—"}`);
    }
    // 4. accordo lista ⇄ diario, entro 3 minuti
    L.push("", "LISTA ⇄ DIARIO, STESSA RICHIESTA ENTRO 3 MINUTI (stato nella lista → stato nel diario: quante volte)");
    const liste = voci.filter((v) => v.righe), pazienti = voci.filter((v) => v.diario);
    const tavola = {};
    let coppie = 0;
    for (const p of pazienti) {
      let migliore = null;
      for (const l of liste) {
        if (l.sg !== p.sg || Math.abs(l.ts - p.ts) > PAIO_MS) continue;
        const riga = l.righe.find((r) => (p.pz && r.pz === p.pz) || (p.ep && r.ep === p.ep));
        if (riga && (!migliore || Math.abs(l.ts - p.ts) < Math.abs(migliore.l.ts - p.ts))) migliore = { l, riga };
      }
      if (!migliore) continue;
      for (const d of p.diario) {
        if (!d.r) continue;
        const ref = new Set(d.st.map((x) => x.f).filter(Boolean));
        const req = migliore.riga.icone.filter((i) => i.r === d.r).map((i) => i.b);
        const doc = migliore.riga.icone.filter((i) => i.f && ref.has(i.f)).map((i) => i.b);
        const sx = `${req.join("+") || "assente"}${doc.length ? " + " + doc.join("+") : ""}`;
        conta(tavola, `${tipoBreve(d.t)}: ${sx} → ${statoDiario(d)}`);
        coppie++;
      }
    }
    if (!coppie) L.push("  nessuna coppia (serve aprire un paziente entro 3 minuti da una lista che lo mostra)");
    else for (const [k, n] of Object.entries(tavola).sort((a, b) => b[1] - a[1])) L.push(`  ${k}: ${n}`);
    // 5. dal primo avvistamento a ogni cambio di stato, per tipo
    L.push("", "DAL PRIMO AVVISTAMENTO DI UNA RICHIESTA A OGNI CAMBIO DI STATO (per tipo e fonte; minuti: mediana di quando si è visto il nuovo stato, mediana dell'incertezza, cioè del tempo dall'avvistamento prima)");
    const storie = new Map();   // sg|r → { tipo, avv: [{ts, fonte, stato}] }
    const storia = (sg, r) => { const c = `${sg}|${r}`; if (!storie.has(c)) storie.set(c, { tipo: "?", avv: [] }); return storie.get(c); };
    for (const v of voci) {
      for (const r of v.righe || []) {
        const per = new Map();
        for (const i of r.icone) if (i.r) { if (!per.has(i.r)) per.set(i.r, []); per.get(i.r).push(i.b); }
        for (const [rid, bs] of per) {
          const s = storia(v.sg, rid);
          for (const b of bs) if (TIPO_ESAME[b] && s.tipo === "?") s.tipo = TIPO_ESAME[b];
          s.avv.push({ ts: v.ts, fonte: "lista", stato: bs.join("+") });
        }
      }
      for (const d of v.diario || []) {
        if (!d.r) continue;
        const s = storia(v.sg, d.r);
        if (TIPO_ESAME[d.t]) s.tipo = TIPO_ESAME[d.t];
        s.avv.push({ ts: v.ts, fonte: "diario", stato: statoDiario(d) });
      }
    }
    const cambi = {};
    for (const s of storie.values()) {
      s.avv.sort((a, b) => a.ts - b.ts);
      const primo = s.avv[0].ts;
      for (const fonte of ["lista", "diario"]) {
        const l = s.avv.filter((x) => x.fonte === fonte);
        for (let i = 1; i < l.length; i++) {
          if (l[i].stato === l[i - 1].stato) continue;
          const c = `${s.tipo} · ${fonte} · ${l[i - 1].stato} → ${l[i].stato}`;
          (cambi[c] = cambi[c] || []).push({ entro: (l[i].ts - primo) / 60e3, inc: (l[i].ts - l[i - 1].ts) / 60e3 });
        }
      }
    }
    const nStorie = storie.size;
    L.push(`  richieste seguite: ${nStorie} (${[...storie.values()].filter((s) => s.avv.length > 1).length} viste più di una volta)`);
    if (!Object.keys(cambi).length) L.push("  nessun cambio di stato visto");
    for (const [c, l] of Object.entries(cambi).sort((a, b) => b[1].length - a[1].length)) {
      L.push(`  ${c}: ${l.length} · entro ${Math.round(mediana(l.map((x) => x.entro * 10)) / 10)}′ · incertezza ${Math.round(mediana(l.map((x) => x.inc * 10)) / 10)}′`);
    }
    // 6. «il mio paziente»: si riconosce?
    L.push("", "RICONOSCERE I PROPRI PAZIENTI (righe delle liste per mio=1/~/0/? e fonte; nomi confrontati con l'operatore, per gruppo)");
    const mio = {}, gruppi = {}, opForme = {};
    for (const v of voci0) {
      if (v.op) conta(opForme, v.op);
      for (const r of v.righe || []) conta(mio, `mio=${r.mio} (${r.fonte})`);
      if (v.presa) conta(mio, `paziente: ultima presa mio=${v.presa.mio}`);
      for (const [gk, x] of Object.entries(v.nomi || {})) {
        const t = gruppi[gk] = gruppi[gk] || { pagine: 0, n: 0, e: 0, z: 0, c: 0, m: {} };
        t.pagine++; t.n += x.n || 0; t.e += x.e || 0; t.z += x.z || 0; t.c += x.c || 0;
        for (const [f, n] of x.m || []) conta(t.m, f, n);
      }
    }
    L.push(`  righe: ${elenco(mio) || "—"}`);
    L.push(`  forma dell'operatore: ${Object.keys(opForme).map((f) => `«${f}»`).join(" ") || "non letta"}`);
    for (const [gk, t] of Object.entries(gruppi)) {
      L.push(`  ${gk}: ${t.pagine} pagine, ${t.n} nomi · uguali ${t.e} · normalizzati ${t.z} · compatibili ${t.c} · forme ${Object.entries(t.m).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([f, n]) => `«${f}»×${n}`).join(" ")}`);
    }
    // 7. finestre Risultati
    const ris = voci.filter((v) => v.ris);
    if (ris.length) {
      L.push("", "FINESTRE RISULTATI");
      L.push(`  ${ris.length} aperture · analiti con valore (mediana) ${mediana(ris.map((v) => v.ris.con))} · senza ${mediana(ris.map((v) => v.ris.senza))} · parziali ${mediana(ris.map((v) => v.ris.parz))}`
        + ` · con qualche parziale ${ris.filter((v) => v.ris.parz > 0).length} · tutte senza valore ${ris.filter((v) => v.ris.con === 0).length}`);
    }
    const tronche = voci0.filter((v) => v.tronca).length, grandi = voci0.filter((v) => v.grande).length;
    if (tronche || grandi) L.push("", `LETTURE INCOMPLETE: ${tronche} tronche (oltre ${TEMPO_MAX} ms), ${grandi} pagine troppo grandi (solo intestazione)`);
    return L;
  }

  // Il file testi/icone-esami.txt: la testa, il riassunto, poi una riga per pagina.
  function testo(voci, { attivo = true, ora: adesso = Date.now() } = {}) {
    const v = (Array.isArray(voci) ? voci : []).filter((x) => x && x.ts >= adesso - GIORNO).sort((a, b) => a.ts - b.ts);
    const testa = [
      "DIARIO DELLE ICONE DEGLI ESAMI — PS Assist",
      "Ogni pagina del gestionale che il medico ha caricato, letta dal DOM che c'era già: nessuna richiesta in più.",
      "Niente nomi, niente testo, niente identificativi: impronte di 8 caratteri (sale casuale di questo PC, cambiato ogni giorno, mai esportato),",
      "nomi di file delle icone, codici del catalogo fra parentesi, e la forma dei titoli senza lunghezze (A+ maiuscole, a+ minuscole, 9+ cifre; una sola resta A, a, 9). Ore locali.",
      `Stato: ${attivo ? "attivo" : "spento"}.`,
      "",
      "═══ RIASSUNTO ═══",
    ];
    const righe = v.map(rigaTesto);
    return [...testa, ...riassunto(v), "", `═══ PAGINE (${v.length}) ═══`, ...righe, ""].join("\n");
  }

  // La lista dell'area per il pannello (lo stato degli esami di tutti, «Aggiorna da solo»): le stesse righe del
  // diario, con il MEDICO della riga, gli identificativi grezzi e i nomi degli esami. Resta nella pagina:
  // non va al diario, né al service worker. (Il terzo lettore delle icone non c'è: è questo.)
  const listaEsami = (doc) => { const l = righeLista(doc, "", Date.now() + 300, true); return l ? l.righe : []; };
  g.DiarioIcone = { estrai, impronte, testo, riassunto, maschera, nomeIcona, codici, compatibile, norma, operatoreDi, tipoLink, listaEsami, VERSIONE, GIORNO, VOCI_MAX };

  // ================================================================ nella pagina
  const nellaPagina = typeof document !== "undefined" && typeof window !== "undefined" && typeof chrome !== "undefined" && !!(chrome.runtime && chrome.runtime.id);
  if (nellaPagina && !g.__psaDiarioIcone) {
    g.__psaDiarioIcone = true;
    try { avviaPagina(); } catch { /* il diario non ferma mai una pagina */ }
  }
  function avviaPagina() {
    let inAlto = false;
    try { inAlto = window.top === window; } catch { inAlto = false; }
    if (!inAlto || !/^https?:$/.test(location.protocol)) return;
    const K_USCITA = "psa.icone.uscita", K_ULTIME = "psa.icone.ultime";
    const ss = (() => { try { return window.sessionStorage; } catch { return null; } })();
    const leggiSS = (k) => { try { return JSON.parse(ss && ss.getItem(k) || "null"); } catch { return null; } };
    const scriviSS = (k, v) => { try { if (ss) ss.setItem(k, JSON.stringify(v)); } catch { /* piena o bloccata: niente */ } };
    // i segni del gesto che fa lasciare questa pagina (al prossimo caricamento dicono «come»)
    const segno = { clic: 0, fuoco: 0, invio: 0, tasto: 0 };
    const opz = { capture: true, passive: true };
    addEventListener("pointerdown", () => { segno.clic = Date.now(); }, opz);
    addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === "F5" || ((e.ctrlKey || e.metaKey) && /^r$/i.test(e.key))) segno.tasto = Date.now(); }, opz);
    addEventListener("submit", () => { segno.invio = Date.now(); }, opz);
    window.addEventListener("focus", () => { segno.fuoco = Date.now(); }, { passive: true });
    let kQui = "";
    addEventListener("pagehide", () => {
      const ora0 = Date.now(), fa = (t) => (t ? ora0 - t : null);
      scriviSS(K_USCITA, { ts: ora0, k: kQui, clic: fa(segno.clic), fuoco: fa(segno.fuoco), invio: fa(segno.invio), tasto: fa(segno.tasto) });
    }, opz);
    const via = () => { setTimeout(() => { try { annota(); } catch { /* niente */ } }, 0); };
    const dopoCarico = () => {
      if (typeof requestIdleCallback === "function") requestIdleCallback(via, { timeout: 4000 });
      else setTimeout(via, 300);
    };
    if (document.readyState === "complete") dopoCarico();
    else addEventListener("load", () => setTimeout(dopoCarico, 0), { once: true });

    async function annota() {
      const o = await chrome.storage.local.get("icone.attivo").catch(() => ({}));
      if (o && o["icone.attivo"] === false) return;
      const t0 = performance.now(), adesso = Date.now();
      const nav = (performance.getEntriesByType && performance.getEntriesByType("navigation")[0]) || {};
      const k = tipoDi(document, location.href);
      kQui = k;
      // l'uscita della pagina di prima in questa scheda (se è di poco prima che questa partisse)
      const u = leggiSS(K_USCITA);
      try { if (ss) ss.removeItem(K_USCITA); } catch { /* niente */ }
      const inizio = performance.timeOrigin || (adesso - performance.now());
      const uscita = u && typeof u.ts === "number" && inizio - u.ts > -2000 && inizio - u.ts < 30e3 ? u : null;
      const cue = {};
      if (uscita) {
        cue.uscita = Math.round(inizio - uscita.ts);
        for (const c of ["clic", "fuoco", "invio", "tasto"]) if (typeof uscita[c] === "number" && uscita[c] < 10e3) cue[c] = uscita[c];
      }
      const vicino = (c) => cue[c] != null && cue[c] < 3000;
      const t = nav.type || "?";
      let come = "?";
      if (t === "back_forward") come = "indietro";
      else if (!uscita) come = t === "reload" ? "ricarica" : "nuova";
      else if (vicino("invio")) come = "modulo";
      else if (vicino("fuoco") && (!vicino("clic") || cue.fuoco < cue.clic)) come = "fuoco";
      else if (vicino("clic")) come = "clic";
      else if (vicino("tasto")) come = "tasto";
      else come = t === "reload" ? "ricarica" : "da sé";
      const ultime = leggiSS(K_ULTIME) || {};
      const dt = typeof ultime[k] === "number" ? Math.round((adesso - ultime[k]) / 1000) : null;
      ultime[k] = adesso;
      scriviSS(K_ULTIME, ultime);
      let da = "";
      try { if (document.referrer && new URL(document.referrer).origin === location.origin) da = tipoDi({ querySelectorAll: () => [] }, document.referrer); } catch { /* niente */ }
      const navOut = {
        t, via: come, dt, cue, da,
        dur: Number.isFinite(nav.duration) && nav.duration > 0 ? Math.round(nav.duration) : null,
        tx: nav.transferSize ?? null, enc: nav.encodedBodySize ?? null, dec: nav.decodedBodySize ?? null,
        ttfb: nav.responseStart && nav.requestStart ? Math.round(nav.responseStart - nav.requestStart) : null,
        vis: document.visibilityState, fuoco: document.hasFocus(), popup: !!window.opener,
      };
      let gr;
      const grande = (nav.decodedBodySize || 0) > DEC_MAX || document.getElementsByTagName("*").length > 60000;
      if (grande) gr = { v: VERSIONE, k, cl: "altro", grande: 1, ...orologi(document) };
      else gr = estrai(document, location.href, { scade: Date.now() + TEMPO_MAX });
      gr.nav = navOut;
      gr.ms = Math.round(performance.now() - t0);
      try { chrome.runtime.sendMessage({ t: "iconeDiario", g: gr }, () => void chrome.runtime.lastError); } catch { /* estensione ricaricata */ }
    }
  }

  // ================================================================ nel service worker
  const nelSw = typeof importScripts === "function" && typeof document === "undefined" && typeof chrome !== "undefined" && !!(chrome.storage && chrome.storage.local);
  if (nelSw) avviaSw();
  function avviaSw() {
    const K_ATTIVO = "icone.attivo", K_SALE = "icone.sale", K_ORE = "icone.ore", FETTA = (h) => `icone.o.${h}`;
    let chiave = null;   // { g, da, key }
    const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, "0")).join("");
    async function sale() {
      const adesso = Date.now();
      if (chiave && adesso - chiave.da < GIORNO) return chiave;
      const o = await chrome.storage.local.get(K_SALE);
      let s = o[K_SALE];
      if (!s || typeof s.k !== "string" || !(adesso - s.da < GIORNO) || s.da > adesso + 60e3) {
        const u = new Uint8Array(32);
        crypto.getRandomValues(u);
        s = { k: hex(u), da: adesso, g: ((s && s.g) || 0) + 1 };
        await chrome.storage.local.set({ [K_SALE]: s });
      }
      const raw = new Uint8Array(s.k.match(/../g).map((x) => parseInt(x, 16)));
      const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      chiave = { g: s.g, da: s.da, key };
      return chiave;
    }
    const hash8 = (key) => async (s) => hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(s))).slice(0, 4));
    const ultimo = new Map();   // scheda|tipo → impronta del contenuto (per «uguale alla precedente»)
    let coda = Promise.resolve();
    async function metti(gr, tab) {
      const s = await sale();
      const v = await impronte(gr, hash8(s.key));
      v.ts = Date.now(); v.tab = Number.isInteger(tab) ? tab : null; v.sg = s.g;
      // una lista o un paziente identici all'ultima volta, nella stessa scheda: solo l'intestazione
      if (v.righe || v.diario || v.ris) {
        const corpo = JSON.stringify([v.righe, v.diario, v.ris, v.presa, v.nomi, v.conto, v.ep, v.pz, v.op]);
        const ch = `${v.tab}|${v.k}`;
        if (ultimo.get(ch) === corpo) { for (const x of ["righe", "diario", "ris", "presa", "nomi", "conto", "ep", "pz"]) delete v[x]; v.eq = 1; }
        else ultimo.set(ch, corpo);
      }
      const h = Math.floor(v.ts / ORA);
      const o = await chrome.storage.local.get([K_ORE, FETTA(h)]);
      const ore = o[K_ORE] && typeof o[K_ORE] === "object" ? o[K_ORE] : {};
      const fetta = Array.isArray(o[FETTA(h)]) ? o[FETTA(h)] : [];
      if (fetta.length >= FETTA_MAX) fetta.shift();
      fetta.push(v);
      ore[h] = fetta.length;
      // 24 ore, al più VOCI_MAX voci: le fette più vecchie se ne vanno
      const via = [];
      const tutte = Object.keys(ore).map(Number).sort((a, b) => a - b);
      let tot = tutte.reduce((n, x) => n + (ore[x] || 0), 0);
      for (const x of tutte) {
        if (x === h) break;
        if (x >= Math.floor((v.ts - GIORNO) / ORA) && tot <= VOCI_MAX) break;
        tot -= ore[x] || 0; delete ore[x]; via.push(FETTA(x));
      }
      await chrome.storage.local.set({ [FETTA(h)]: fetta, [K_ORE]: ore });
      if (via.length) await chrome.storage.local.remove(via);
    }
    async function voci() {
      const o = await chrome.storage.local.get(K_ORE);
      const ore = o[K_ORE] && typeof o[K_ORE] === "object" ? Object.keys(o[K_ORE]) : [];
      if (!ore.length) return [];
      const f = await chrome.storage.local.get(ore.map((h) => FETTA(h)));
      const da = Date.now() - GIORNO;
      return Object.values(f).flatMap((x) => (Array.isArray(x) ? x : [])).filter((v) => v && v.ts >= da).sort((a, b) => a.ts - b.ts);
    }
    async function cancella() {
      const tutte = Object.keys(await chrome.storage.local.get(null)).filter((k) => k === K_ORE || k.startsWith("icone.o."));
      ultimo.clear();
      if (tutte.length) await chrome.storage.local.remove(tutte);
    }
    const attivo = async () => (await chrome.storage.local.get(K_ATTIVO))[K_ATTIVO] !== false;
    // per lo zip di una Registrazione (registra.js, regSalvaOra): il testo, sempre
    async function testoZip() {
      const on = await attivo();
      return testo(on ? await voci() : [], { attivo: on });
    }
    // «Dimentica i dati…» (bg.js, resetPazienti): il diario e il sale, nella stessa fila delle scritture
    function dimentica() {
      coda = coda.catch(() => {}).then(async () => { await cancella(); chiave = null; await chrome.storage.local.remove(K_SALE); });
      return coda;
    }
    async function stato() {
      const o = await chrome.storage.local.get([K_ATTIVO, K_ORE]);
      const ore = o[K_ORE] && typeof o[K_ORE] === "object" ? o[K_ORE] : {};
      return { attivo: o[K_ATTIVO] !== false, n: Object.values(ore).reduce((n, x) => n + (Number(x) || 0), 0) };
    }
    // il gestionale: SA4 di bg.js (che importa questo file)
    const sulGestionaleIc = (u) => { try { return typeof SA4 === "string" && new URL(u).origin === SA4; } catch { return false; } };
    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
      if (!msg || typeof msg !== "object" || typeof msg.t !== "string" || !msg.t.startsWith("icone")) return;
      const pagina = !!sender && !!sender.tab && sulGestionaleIc(sender.url);
      const estensione = !!sender && String(sender.url || "").startsWith(chrome.runtime.getURL(""));
      if (msg.t === "iconeDiario") {
        if (!pagina || !msg.g || typeof msg.g !== "object") return reply({ ok: false }), true;
        if (JSON.stringify(msg.g).length > 400e3) return reply({ ok: false, why: "troppo" }), true;
        const tab = sender.tab.id;
        coda = coda.then(async () => { if (await attivo()) await metti(msg.g, tab); }).catch((e) => { g.DiarioIcone.ultimoErrore = String(e && e.stack || e).slice(0, 300); });
        return reply({ ok: true }), true;
      }
      if (!pagina && !estensione) return reply({ ok: false, why: "non da qui" }), true;
      if (msg.t === "iconeStato") { stato().then((x) => reply({ ok: true, ...x }), () => reply({ ok: false })); return true; }
      if (msg.t === "iconeAttiva") {
        const on = msg.acceso !== false;
        coda = coda.then(async () => { await chrome.storage.local.set({ [K_ATTIVO]: on }); if (!on) await cancella(); });
        coda.then(() => reply({ ok: true, attivo: on }), (e) => reply({ ok: false, why: String(e && e.message || e).slice(0, 120) }));
        return true;
      }
      return reply({ ok: false }), true;
    });
    g.DiarioIcone.sw = { testoZip, stato, voci, cancella, dimentica, metti: (gr, tab) => (coda = coda.then(() => metti(gr, tab))) };
  }
})(globalThis);
