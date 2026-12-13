//@frammento 29-catalogo.js — Il catalogo imparato dalle pagine, la ricerca degli esami, le risorse, le etichette (examLabel, displayLabel).
  function learnedCatalog() { return store.get("catalog.v1", {}); }
  // Il catalogo si impara dalle pagine vere, MA un nome già noto non viene
  // mai sovrascritto. Il motivo è il controllo anti-esame-sbagliato: quello
  // confronta il nome della riga viva col nome con cui l'esame è stato
  // scelto. Se la stessa pagina potesse riscrivere il catalogo un istante
  // prima del click, il confronto sarebbe fra un valore e se stesso — e non
  // potrebbe più fallire. Un codice che oggi porta un altro nome è proprio
  // l'anomalia che deve fermare tutto: la ferma quel controllo, non si assorbe.
  function learnFrom(model) {
    if (!model.res || !model.exams.length) return;
    const cat = learnedCatalog();
    const entry = cat[model.res] || { label: "", items: {} };
    const opt = model.resOptions.find((o) => o.value === model.res);
    if (opt) entry.label = opt.label;
    const incisi = (EMBEDDED_CATALOG[model.res] || {}).items || {};
    for (const e of model.exams) if (!incisi[e.code] && !entry.items[e.code]) entry.items[e.code] = e.label;
    // gli appunti delle versioni prima (lo schema dell'«aggiungi», BRANCA, i
    // nomi cambiati) servivano solo a mandare un esame col codice salvato:
    // quella strada non c'è più, e nemmeno loro
    delete entry.ins; delete entry.par; delete entry.rinominati;
    entry.ts = Date.now();
    cat[model.res] = entry;
    store.set("catalog.v1", cat);
  }
  // La ricerca del gestionale, quella della casella «Prestazione» sopra la
  // griglia: l'elenco stesso, con s_PRESTAZIONE scritto (ogni link della
  // pagina lo porta già: è lo stato della ricerca). Si cerca per mnemonico LIS
  // se il nome ne ha uno — «(POC1401)» — altrimenti per nome.
  const termineRicerca = (label) => mnemonico(label) || shortLabel(String(label || "")).replace(/\s+/g, " ").trim();
  function urlRicerca(listUrl, termine) {
    if (!listUrl || !termine || !/[?&]s_PRESTAZIONE=/.test(listUrl)) return null;
    return listUrl.replace(/([?&]s_PRESTAZIONE=)[^&#]*/, (m, k) => k + encodeW1252Component(termine));
  }
  // A resource id is site-local: "LABORATORIO ANALISI POC" is 00660001P in one
  // presidio and something else in another, and the same is true of radiology.
  // What travels is the NAME, so that is what we match on — the site suffix
  // ("- SSG (P)") is dropped first. Nothing is ordered on the strength of this
  // alone: the exam's own live name is still checked before every send.
  const chiaveRisorsa = (label) => String(label || "")
    .toUpperCase().replace(/\s+/g, " ")
    .replace(/\s*-\s*[A-Z]{2,5}\s*(\([A-Z]\))?\s*$/, "")
    .replace(/\s*\([A-Z]\)\s*$/, "")
    .trim();
  // the mnemonic the LIS puts in brackets — "EMOCROMOCITOMETRICO URGENTE
  // (POCT1502)" — identifies an exam far better than its numeric code
  const mnemonico = (label) => { const m = /\(([A-Z0-9._-]{3,})\)\s*$/i.exec(String(label || "").trim()); return m ? m[1].toUpperCase() : ""; };
  const normEsame = (s) => String(s || "").replace(/\s+/g, " ").trim().toUpperCase();
  // Lo stesso esame su una riga viva: lo stesso nome (la tipografia non conta:
  // i trattini cambiano da una sede all'altra) o lo stesso mnemonico LIS. Mai
  // per somiglianza. È il cancello prima di ogni invio (regola 4).
  const nomeVivo = (s) => String(s || "").replace(/[–—‐‑‒−]/g, "-").replace(/\s+/g, " ").trim().toUpperCase();
  const stessoNomeVivo = (a, b) => (!!nomeVivo(a) && nomeVivo(a) === nomeVivo(b)) || (!!mnemonico(a) && mnemonico(a) === mnemonico(b));

  // Dove va un esame in QUESTA sede. Le risorse cambiano numero da una sede
  // all'altra (e si riconoscono per nome), ma una sede può anche non avere
  // proprio quella risorsa: a OSG il laboratorio «Urgenze» non esiste, e i
  // suoi esami stanno nel laboratorio unico. Allora vale la risorsa offerta
  // qui che ha lo STESSO esame — stesso nome o stesso mnemonico LIS — e mai un
  // POC per un esame che POC non è (è un altro strumento, un'altra provetta),
  // né il contrario. Nessun esame viene inviato sulla fiducia di questa
  // scelta: il nome vero si ricontrolla sull'elenco vivo prima di ogni invio.
  const ePoc = (label) => /\bPOC\b/i.test(String(label || ""));
  function risorsaQui(it, opzioni, cat) {
    const offerte = new Set(opzioni.map((o) => o.value));
    if (!it.res || offerte.has(it.res)) return it.res ? { res: it.res } : null;
    const nomeRis = (cat[it.res] && cat[it.res].label) || "";
    const atteso = chiaveRisorsa(nomeRis);
    const stessoNome = atteso ? opzioni.find((o) => chiaveRisorsa(o.label) === atteso) : null;
    if (stessoNome) return { res: stessoNome.value, perNome: true, opt: stessoNome };
    const mioPoc = ePoc(nomeRis) || ePoc(it.label);
    const mioNome = normEsame(it.label), mioMn = mnemonico(it.label);
    if (!mioNome || /^ESAME \d+$/.test(mioNome)) return null;
    for (const o of opzioni) {
      if (ePoc(o.label) !== mioPoc) continue;
      const voci = Object.entries((cat[o.value] && cat[o.value].items) || {});
      const hit = voci.find(([, l]) => normEsame(l) === mioNome) || (mioMn ? voci.find(([, l]) => mnemonico(l) === mioMn) : null);
      if (hit) return { res: o.value, code: hit[0], label: hit[1], opt: o };
    }
    return null;
  }
  // Come si chiamano in reparto → come comincia il nome nel catalogo del LIS.
  const ALIAS_RICERCA = {
    PCR: ["PROTEINA C REATTIVA"], PCT: ["PROCALCITONINA"],
    EGA: ["EMOGAS", "EGA "], GGT: ["GAMMA GT"], AST: ["GOT"], ALT: ["GPT"],
    BNP: ["NT PRO-BNP", "NT-PRO", "BNP"], TROPO: ["TROPONINA"], TROP: ["TROPONINA"],
    EMOCROMO: ["EMOCROMOCITOMETRICO"], URINE: ["ESAME URINE"],
  };
  // a parità di nome: urgenze, poi il laboratorio, poi il POC, poi il resto
  function ordineRisorsa(res, cat) {
    const l = chiaveRisorsa((cat[res] && cat[res].label) || "");
    if (/URGENZ/.test(l)) return 0;
    if (/\bPOC\b/.test(l)) return 2;
    if (/^LABORATORIO/.test(l)) return 1;
    return 3;
  }
  // un nome corto per una risorsa che RES_SHORT non conosce (quelle di
  // un'altra sede): «LABORATORIO ANALISI POC - OSG (P)» → «POC»
  function risorsaCorta(res, cat = fullCatalog()) {
    if (RES_SHORT[res]) return RES_SHORT[res];
    const l = chiaveRisorsa((cat[res] && cat[res].label) || "");
    if (!l) return res;
    if (/\bPOC\b/.test(l)) return "POC";
    if (/URGENZ/.test(l)) return "Lab centrale";
    if (/^RADIOLOGIA/.test(l)) return l.replace(/^RADIOLOGIA\s*-?\s*/, "").replace(/RISONANZA MAGNETICA NUCLEARE/, "RMN").trim() || "Radiologia";
    if (/^LABORATORIO/.test(l)) return "Lab centrale";
    return l.slice(0, 18);
  }

  function fullCatalog() {
    const out = {};
    for (const [res, v] of Object.entries(EMBEDDED_CATALOG)) out[res] = { label: v.label, items: { ...v.items } };
    for (const [res, v] of Object.entries(learnedCatalog())) {
      out[res] = out[res] || { label: v.label || res, items: {} };
      if (v.label) out[res].label = v.label;
      Object.assign(out[res].items, v.items);
    }
    return out;
  }
  const examLabel = (res, code) => (fullCatalog()[res]?.items || {})[code] || `esame ${code}`;
  // Il laboratorio affianca al vecchio esame la sua versione «- NEW» e lascia
  // in elenco tutti e due (l'emogas venoso e l'arterioso sono così). Chi
  // ordina vuole il nuovo. Il confronto è sul NOME, non sul numero, che cambia
  // da un ospedale all'altro.
  // NB: si toglie SOLO il mnemonico in fondo — «(POC2117)» — non tutte le
  // parentesi: «EPATITE B (HBSAG) ANTICORPI» e «EPATITE B (HBEAG) ANTICORPI»
  // sono due esami diversi e diventerebbero lo stesso nome.
  const baseEsame = (label) => String(label || "").replace(/&nbsp;/gi, " ").toUpperCase()
    .replace(/\s*\([A-Z]*\d+\)\s*$/, " ").replace(/\s+-\s*NEW\b/g, " ").replace(/\bPOC\b/g, " ")
    .replace(/[^A-Z0-9()]+/g, " ").trim();
  const eNuovo = (label) => /\s-\s*NEW\b/i.test(String(label || "").replace(/&nbsp;/gi, " "));
  // Due nomi che parlano dello stesso esame: identici, stesso mnemonico, o
  // l'uno dentro l'altro parola per parola — «BILIRUBINA TOTALE REFLEX» mette
  // in carrello «BILIRUBINA TOTALE». Serve SOLO a riconoscere la riga che il
  // nostro inserimento ha appena prodotto: nessun esame viene mai scelto o
  // inviato in base a questo.
  const stessoEsame = (a, b) => {
    const x = baseEsame(a), y = baseEsame(b);
    if (!x || !y) return false;
    if (x === y) return true;
    const ma = mnemonico(a), mb = mnemonico(b);
    if (ma && ma === mb) return true;
    const [lungo, corto] = x.length >= y.length ? [x, y] : [y, x];
    return corto.length >= 6 && ` ${lungo} `.includes(` ${corto} `);
  };
  // UI-facing short name (falls back to the catalog label, trimmed of its code)
  const displayLabel = (res, code) => DISPLAY[`${res}:${code}`] || shortLabel(examLabel(res, code));

  // Le pill dei profili (Base PS, Epatico, Coag POC, Coag) dicono quello che
  // c'è nella selezione, comunque ci sia arrivato — un pacchetto-quesito, un
  // altro profilo, a mano, dal telefono. «Dolore addominale» mette PT e PTT
  // del laboratorio (181, 54) ma non il fibrinogeno: «Coag» era spenta (le
  // servivano tutti e tre), e toccarla AGGIUNGEVA il fibrinogeno invece di
  // togliere i due. Ora: tutti i suoi esami = accesa; solo alcuni = parziale,
  // «Coag 2/3»; un tocco su una pill accesa o parziale toglie i suoi esami
  // che ci sono, su una spenta mette i suoi (come prima). Quello che si ordina
  // non cambia: qui si decide solo come si vede la pill e cosa toglie un tocco.
  //
  // La variante: lo stesso esame da un'altra risorsa (PT POC 220 e PT del
  // laboratorio 181 hanno lo stesso nome, tolti «POC» e il mnemonico) conta per
  // la pill SOLO se nessuna pill visibile ha proprio quel codice: con «Coag» e
  // «Coag POC» tutte e due in vista, ognuna conta i suoi; se a questo computer
  // manca «Coag», è «Coag POC» a dire «2/3 · lab centrale».
  //
  // Un esame di due pill: le conta tutte e due — ma una pill COMPLETA se lo
  // tiene. Una pill non completa non lo vede (non si accende per un esame che
  // sta lì per l'altra), e un tocco su una pill non lo toglie mai da sotto
  // un'altra completa. Fra due parziali, sì: tutte e due lo mostrano, e il
  // tocco su una lo toglie (l'altra cambia il suo numero, in vista).
  //
  // statoPill è pura e uguale, riga per riga, in public/ponte/app.js (la
  // prova test/nodo/pill-esami.mjs le confronta): profili = [{ items: [chiavi] }],
  // sel = le chiavi scelte, varianti = { chiave: [[indice pill, chiave della
  // pill che sostituisce, «dove»]] }. Per ogni pill: n/tot, accesa, piena,
  // chiavi (quelle che conta) e via (quelle che un tocco toglie).
  //@statoPill-inizio
  function statoPill(profili, sel, varianti) {
    const scelte = [...sel];
    const conta = profili.map(() => new Map());   // pill → chiave scelta → [chiave della pill, dove]
    for (const k of scelte) {
      const esatte = [];
      profili.forEach((p, i) => { if (p.items.includes(k)) esatte.push([i, k, ""]); });
      // nessuna col codice: le varianti dello stesso posto prima («Lab centrale» per «Coag»), poi le altre
      const vv = ((varianti && varianti[k]) || []).filter(([i]) => profili[i]), stesso = vv.filter(([, , d]) => !d);
      for (const [i, di, dove] of esatte.length ? esatte : stesso.length ? stesso : vv) conta[i].set(k, [di, dove || ""]);
    }
    const coperte = (m) => new Set([...m.values()].map(([di]) => di)).size;
    const piena = conta.map((m, i) => coperte(m) === profili[i].items.length);
    // una pill non completa non vede quello che una completa si tiene
    const tenute = (k, i) => piena.some((pi, j) => pi && j !== i && conta[j].has(k));
    return profili.map((p, i) => {
      const m = new Map([...conta[i]].filter(([k]) => piena[i] || !tenute(k, i)));
      const n = coperte(m), tot = p.items.length;
      const dove = [...m.values()].map(([, d]) => d).find(Boolean) || "";
      // (una pill tutta dentro un'altra completa: il tocco toglie lo stesso, e l'altra si vede farsi parziale)
      const via = [...m.keys()].filter((k) => !tenute(k, i));
      return { n, tot, accesa: n > 0, piena: n > 0 && n === tot, dove, chiavi: [...m.keys()], via: via.length ? via : [...m.keys()] };
    });
  }
  //@statoPill-fine
  // Le varianti delle chiavi scelte, per i profili visibili: un esame di
  // laboratorio con lo stesso nome (baseEsame) di un esame della pill, da
  // un'altra risorsa o con un altro codice. «dove» è il nome corto della sua
  // risorsa quando è diverso da quello della pill («Lab centrale» per una pill POC).
  function variantiPill(profili, chiavi, cat = fullCatalog()) {
    const nome = (k) => { const [r, c] = k.split(":"); return RADIO_SET.includes(r) ? "" : baseEsame((cat[r]?.items || {})[c] || ""); };
    const out = {};
    for (const k of chiavi) {
      const b = nome(k);
      if (!b) continue;
      profili.forEach((p, i) => {
        if (p.items.includes(k)) return;
        const di = p.items.find((x) => nome(x) === b);
        if (!di) return;
        const dove = risorsaCorta(k.split(":")[0], cat), suo = risorsaCorta(di.split(":")[0], cat);
        (out[k] = out[k] || []).push([i, di, dove === suo ? "" : dove]);
      });
    }
    return out;
  }

