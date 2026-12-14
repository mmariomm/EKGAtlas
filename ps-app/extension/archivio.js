/*
 * archivio.js — i registri «per numero» del service worker, scritti una volta sola.
 *
 * Caricato con importScripts (bg.js) prima di chi lo usa: ponte-sw.js e
 * stazione-sw.js. È un'espressione sola, senza const/let globali: caricato due
 * volte (lo chiedono il ponte e la stazione) non si rompe e non si rifà.
 *
 * Un REGISTRO è una chiave di chrome.storage (local o session) che tiene un
 * oggetto { numero: { …, ts } }: le scritture del telefono e dei fogli fatte una
 * volta sola (il numero `rq`), con la loro fase («corso», «inviato», «fatto») e
 * l'esito. Lo stesso giro c'era, copiato a mano, in ogni posto che ne aveva
 * bisogno; qui una volta:
 *   - una FILA per chiave: le scritture una dietro l'altra (leggi, cambia,
 *     scrivi), mai due a metà sopra la stessa chiave;
 *   - `scrivi(rq, x)`: fonde x nel record che c'è, con `ts` di adesso; poi tiene
 *     lui (sempre: anche con l'orologio tornato indietro) e, degli altri più
 *     giovani di `ms`, gli `n − 1` più recenti. Se la
 *     scrittura non riesce, la promessa la rifiuta (chi annota «inviato» PRIMA
 *     di fare non deve credere di averlo annotato), e la fila va avanti;
 *   - `tutti()` / `leggi(rq)`: una lettura com'è adesso (una mappa senza
 *     prototipo: «__proto__» è un numero come gli altri; fuori dalla fila,
 *     come prima). Un errore di lettura rifiuta: chi legge prima di fare, non fa;
 *   - `cambia(fn)`: un giro a mano nella stessa fila (fn torna vero → si scrive).
 *     fn è SINCRONA e non rientra nella fila (scrivi/cambia della stessa
 *     chiave): aspetterebbe sé stessa per sempre. Chi lo fa ha un errore
 *     subito, e niente scritto; una fn che torna una promessa, lo stesso.
 *
 * E `cambia(area, chiave, fn)`: lo stesso giro a mano, nella stessa fila, su una
 * chiave che non è un registro (un elenco: «Ultimi fogli» della stazione):
 * fn(valore) sincrona torna il valore nuovo, o undefined (niente da scrivere).
 *
 * E i NOMI delle chiavi che un file scrive e un altro legge (CHIAVE): chi le
 * legge da un altro file usa il nome, non la stringa ricopiata.
 *
 * E le STAZIONI DI STAMPA di questo PC (fino a quattro: stazione-sw.js le
 * collega e le scrive in `stazione.coppie`), lette così da tutti: `stazioni(o)`
 * da quello che storage.local ha dato, `stazioniLeggi()` da sé. Una coppia di
 * prima (una sola, `stazione.coppia`) che stazione-sw.js non ha ancora portato
 * nell'elenco vale come la prima dell'elenco. `staNomi`: il nome che si mostra
 * (due col nome uguale: «Infermeria 482», le ultime tre cifre del codice).
 * `staScelta`: la stazione che il medico ha scelto («Stampa su»), o null.
 * `staDecidi`: DOVE STAMPANO GLI ORDINI, la regola sola (la scelta, il ripiego, i nomi, chi risponde, l'avviso),
 * che il service worker pubblica per il pannello e per il telefono.
 */
globalThis.PsaArchivio = globalThis.PsaArchivio || (function () {
  // Le chiavi lette fuori dal file che le scrive. (area: dove stanno; chi: chi le scrive)
  const CHIAVE = Object.freeze({
    stazioneCoppia: "stazione.coppia",   // local · fino alla 3.9x la stazione (una sola): stazione-sw.js la porta in stazioneCoppie, e la lascia per chi torna indietro
    stazioneCoppie: "stazione.coppie",   // local · stazione-sw.js (STA.coppie): { [id]: coppia } — lette da tutti con stazioni() qui sotto
    stazioneAvviso: "stazione.avviso",   // local · stazione-sw.js (STA.avviso): { ts, testo } una stazione tolta da sé — letta dal pannello, stampanti.js
    stazionePubblico: "stazione",        // session · stazione-sw.js (STA.pubblico) — letta da ponte-sw.js, stampanti.js
    stampa: "stampa",                    // local · stampanti.js — le scelte di stampa, lette da bg.js, ponte-sw.js, etichetta-sw.js
    stampaAlias: "stampa.alias",         // local · stazione-sw.js (3.98.5: stampanteRinomina) — i nomi che il medico dà alle stampanti di QUESTO PC
    stampaScelta: "stampa.scelta",       // session · bg.js (stampaPubblica): dove stampano gli ordini, deciso (staDecidi) — letta dal pannello
    aggiornaUltima: "aggiornaUltima",    // local · aggiorna.js — letta da ponte-sw.js, ponte.js
    stazioneTolte: "stazione.tolte",     // local · stazione-sw.js (3.96.7: le stazioni che si sono tolte da sole) — letta da stampanti.js
    stazioneSentite: "stazione.sentite", // local · stazione-sw.js (STA.sentite): { [id]: ts } l'ultima volta che ognuna si è fatta sentire — letta da staNomi
    ponteOrdini: "ponte.ordini",         // session · ponte-sw.js — ripulita da bg.js
    ponteValori: "ponte.valori",         // session · ponte-sw.js — letta da bg.js
    ordini: "ordini",                    // session · bg.js (ORD) — letta da registra.js, ponte-sw.js (onChanged)
  });
  const AREE = new Set(["local", "session"]);
  const FILE = new Map();   // area+chiave → la coda delle scritture (in memoria: muore col service worker, la chiave no)
  const DENTRO = new Set(); // area+chiave → la funzione di un `cambia` sta girando adesso (per chi rientra nella fila)
  // (senza prototipo: «__proto__» è un numero come gli altri — passa /^[\w-]{8,40}$/ — mai il prototipo della mappa)
  const mappa = (v) => Object.assign(Object.create(null), v);

  // la fila di una chiave (chi rientra dalla funzione di un `cambia` aspetterebbe sé stesso per sempre: errore subito)
  function inFila(k, fn) {
    if (DENTRO.has(k)) throw new Error(`archivio: ${k} — un cambia rientra nella sua stessa fila (la fermerebbe per sempre): niente fatto`);
    const p = (FILE.get(k) || Promise.resolve()).then(fn); FILE.set(k, p.catch(() => {})); return p;
  }
  // un giro a mano su una chiave qualsiasi, nella sua fila: fn(valore) SINCRONA → il valore nuovo
  // (undefined: niente da scrivere). Leggi, cambia, scrivi: mai due a metà sopra la stessa chiave.
  function cambia(area, chiave, fn) {
    if (!AREE.has(area) || typeof chiave !== "string" || !chiave) throw new Error("archivio: cambia vuole area (local|session) e chiave");
    const k = area + " " + chiave;
    return inFila(k, async () => {
      const v = (await chrome.storage[area].get(chiave))[chiave];
      let r;
      DENTRO.add(k);
      try { r = fn(v); } finally { DENTRO.delete(k); }
      if (r && typeof r.then === "function") { r.then(null, () => {}); throw new Error(`archivio: ${k} — cambia vuole una funzione sincrona (una che aspetta, se rientra nella sua fila, la ferma per sempre): niente fatto`); }
      if (r !== undefined) await chrome.storage[area].set({ [chiave]: r });
    });
  }

  function registro(o) {
    const { area, chiave, n, ms } = o || {};
    const ora = (o && o.ora) || (() => Date.now());
    if (!AREE.has(area) || typeof chiave !== "string" || !chiave || !Number.isInteger(n) || n < 1 || !(ms > 0)) {
      throw new Error("archivio: un registro vuole area (local|session), chiave, n e ms");
    }
    const deposito = () => chrome.storage[area];
    // (la fila è della CHIAVE, non di chi la chiede: due registri sulla stessa chiave fanno la stessa fila)
    const k = area + " " + chiave;
    const tutti = async () => mappa((await deposito().get(chiave))[chiave]);
    // (i più giovani di `ms`, e di quelli gli `n` più recenti: lo stesso giro dei registri del ponte — ma quello
    // appena scritto resta sempre: con l'orologio tornato indietro sarebbe l'ultimo, e prende il posto dell'n-esimo)
    const tieni = (m, rq) => {
      const l = Object.entries(m).filter(([, y]) => ora() - y.ts < ms).sort((a, b) => b[1].ts - a[1].ts);
      const i = l.findIndex(([k]) => k === rq);
      if (i >= n) l.splice(n - 1, 0, l.splice(i, 1)[0]);
      return Object.fromEntries(l.slice(0, n));
    };
    async function scriviOra(rq, x) {
      const m = await tutti();
      m[rq] = { ...(m[rq] || {}), ...x, ts: ora() };
      await deposito().set({ [chiave]: tieni(m, rq) });
    }
    return {
      chiave, area,
      tutti,
      leggi: async (rq) => (await tutti())[rq],
      scrivi: (rq, x) => inFila(k, () => scriviOra(rq, x)),
      // (fn sincrona, vedi cambia qui sopra: torna vero → si scrive la mappa cambiata)
      cambia: (fn) => cambia(area, chiave, (v) => {
        const m = mappa(v), si = fn(m);
        return si && typeof si.then === "function" ? si : si ? m : undefined;
      }),
    };
  }

  // ------------------------------------------------- le stazioni di stampa
  const STA_MAX = 4;                    // quante stazioni per PC
  const STA_FINO_MARGINE = 10 * 60e3;   // una stazione che ha detto quando si toglie: dopo, e un po' di margine, non c'è più
  const staScaduta = (c, ora = Date.now()) => Number.isFinite(c && c.fino) && ora > c.fino + STA_FINO_MARGINE;
  // le stazioni di questo PC, in ordine d'arrivo: `tutte` anche le scollegate (che aspettano di dirlo) e le scadute
  function stazioni(o, { tutte = false, ora = Date.now() } = {}) {
    const m = o && o[CHIAVE.stazioneCoppie];
    let l = [];
    if (m && typeof m === "object" && !Array.isArray(m)) l = Object.values(m).filter((c) => c && typeof c === "object" && typeof c.id === "string" && c.id);
    else {
      const c = o && o[CHIAVE.stazioneCoppia];
      if (c && typeof c === "object") l = [{ ...c, id: typeof c.id === "string" ? c.id : "", cassa: CHIAVE.stazioneCoppia }];
    }
    l.sort((a, b) => (Number(a.dal) || 0) - (Number(b.dal) || 0));
    return tutte ? l : l.filter((c) => !c.revoca && !staScaduta(c, ora));
  }
  async function stazioniLeggi(opz) {
    return stazioni(await chrome.storage.local.get([CHIAVE.stazioneCoppie, CHIAVE.stazioneCoppia]), opz);
  }
  const staPulito = (t) => String(t || "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  const staNome = (c) => staPulito(c && c.nome) || "Infermeria";
  // il nome che si mostra: quello che il medico le ha dato su questo PC (`alias`), se no il suo (quello della sua
  // pagina); con due nomi mostrati uguali, le ultime tre cifre del codice (lo stesso sulla sua pagina).
  // (3.99.4) Le tre cifre solo fra stazioni VIVE adesso: una che non c'è più (scollegata, scaduta, che non si sente da
  // STA_VIVA — la Stampa Infermeria reinstallata è una stazione nuova, la vecchia resta ricordata qualche giorno)
  // non le fa mettere a una viva: la viva tiene il suo nome, e le cifre le prende quella che non c'è più (nelle liste
  // le due restano distinte). `sentite`: { [id]: ts } (CHIAVE.stazioneSentite); senza, ognuna conta come viva.
  const STA_VIVA = 24 * 3600e3;
  function staNomi(l, { sentite = null, ora = Date.now() } = {}) {
    const mostra = (c) => staPulito(c && c.alias) || staNome(c);
    const s = sentite && typeof sentite === "object" ? sentite : null;
    const viva = (c) => !c.revoca && !staScaduta(c, ora) && (!s || ora - Math.max(Number(s[c.id]) || 0, Number(c.dal) || 0) < STA_VIVA);
    const vive = new Map(), tutte = new Map();
    for (const c of l) {
      const k = mostra(c).toLowerCase();
      tutte.set(k, (tutte.get(k) || 0) + 1);
      if (viva(c)) vive.set(k, (vive.get(k) || 0) + 1);
    }
    return l.map((c) => {
      const nome = staNome(c), m = mostra(c), k = m.toLowerCase(), cifre = String(c.codice || "").replace(/\D/g, "").slice(-3);
      const doppia = viva(c) ? vive.get(k) > 1 : tutte.get(k) > 1;
      return { ...c, nome, etichetta: doppia && cifre ? `${m} ${cifre}` : m };
    });
  }
  // le stazioni (come stazioniLeggi) coi nomi da mostrare: quelle di storage.local, con quando si sono fatte sentire
  async function staNomiLeggi(opz) {
    const o = await chrome.storage.local.get([CHIAVE.stazioneCoppie, CHIAVE.stazioneCoppia, CHIAVE.stazioneSentite]);
    return staNomi(stazioni(o, opz), { sentite: o[CHIAVE.stazioneSentite] });
  }
  // la scelta del medico (`stampa.dove`, `stampa.doveSta`) fra le stazioni `l` (attive): la stazione, o null (questo PC).
  // Una scelta di prima (senza `doveSta`) vale solo con una stazione sola.
  function staScelta(stampa, l) {
    const s = stampa || {};
    if (s.dove !== "stazione") return null;
    if (typeof s.doveSta === "string" && s.doveSta) return l.find((c) => c.id === s.doveSta) || null;
    return l.length === 1 ? l[0] : null;
  }
  // DOVE STAMPANO GLI ORDINI, deciso qui e solo qui: la scelta del medico (`stampa.dove`, `stampa.doveSta`) fra le
  // stazioni che ci sono adesso (non scollegate, non oltre `fino`), il ripiego su questo PC, i nomi (l'alias, le tre
  // cifre di due nomi uguali), chi risponde, se questo PC stampa da solo o col dialogo, e l'avviso «si è tolta».
  // Il service worker la pubblica com'è — `stampa.scelta` in storage.session (bg.js, stampaPubblica) per il pannello
  // e 70-stampa.js, il `stampa` del catalogo per il telefono (ponte-sw.js) — e la segue lui (bg.js stampaDove,
  // etichetta-sw.js): le pagine la mostrano e rimandano solo la scelta del medico (un numero, o «qui»).
  // `o`: quello che storage.local ha dato (stampa, le stazioni, l'avviso); `presenti`: { id: vero } chi risponde
  // adesso (la sessione delle stazioni, stazione-sw.js).
  //   dest «stazione» | «qui» · sta: il numero della scelta · nome: il suo nome mostrato (o, su questo PC, quello
  //   della prima stazione: il catalogo lo dice così) · vista: il numero di quel nome · presente · pronta: questo PC
  //   ha le due stampanti · dialogo: si stampa qui, col dialogo · avviso: { testo, ts, fino } · tutte: le stazioni
  const STA_AVVISO_DURA = 12 * 3600e3;   // l'avviso «si è tolta da sola» si dice mezza giornata
  function staDecidi(o, { presenti = null, ora = Date.now() } = {}) {
    const s = (o && o[CHIAVE.stampa]) || {};
    const tutte = staNomi(stazioni(o, { ora }), { sentite: o && o[CHIAVE.stazioneSentite], ora }).map((c) => ({ id: c.id, nome: c.nome, etichetta: c.etichetta,
      presente: !!(presenti && presenti[c.id]), ...(Number.isFinite(c.fino) ? { fino: c.fino } : {}), ...(c.tieni === true ? { tieni: true } : {}) }));
    // (3.98.5) e le stampanti, col nome che il medico ha dato loro: quelle di questo PC e quelle che ogni stazione ha detto
    const nomiSta = new Map(stazioni(o, { ora }).map((c) => [c.id, stDiStazione(c)]));
    for (const x of tutte) { const n = nomiSta.get(x.id); if (n) x.stampanti = n; }
    const c = staScelta(s, tutte), v = c || tutte[0] || null;
    const pronta = !!(s.etichette && s.a4);
    const av = o && o[CHIAVE.stazioneAvviso], avTs = Number(av && av.ts) || 0;
    const avviso = av && typeof av.testo === "string" && av.testo && ora - avTs < STA_AVVISO_DURA ? { testo: av.testo, ts: avTs, fino: avTs + STA_AVVISO_DURA } : null;
    return { dest: c ? "stazione" : "qui", sta: c ? c.id : "", nome: v ? v.etichetta : "", vista: v ? v.id : "", presente: !!(c && c.presente),
      pronta, dialogo: !c && !pronta, avviso, tutte, stampanti: stDiQui(o) };
  }
  // le chiavi di storage.local da cui dipende (chi la legge da sé, chi la ripubblica quando cambiano)
  const STA_DECIDI_CHIAVI = Object.freeze([CHIAVE.stampa, CHIAVE.stazioneCoppie, CHIAVE.stazioneCoppia, CHIAVE.stazioneAvviso, CHIAVE.stampaAlias]);
  // (CHIAVE.stazioneSentite non è fra queste: chi si fa sentire non rifà la scelta; staDecidiOra la legge in più, per staNomi)

  // ------------------------------------------------- il nome delle stampanti (3.98.5)
  // Il medico può dare un nome suo a una stampante («Sala rossa etichette»): un nome da mostrare e basta — mai il nome
  // vero in Windows, mai quale stampante si usa. Legato alla stampante VERA (il tipo di foglio e il suo nome in Windows):
  // per questo PC in `stampa.alias` (storage.local), per una stazione nella sua coppia (`stAlias`), con le stampanti che
  // la stazione ha detto (`stampanti`: { etichette, a4 }, nella risposta al saluto). Tutti e due così:
  //   { etichette: [[nome vero, alias], …], a4: [[…], …] }   (al più ST_ALIAS_MAX per tipo: l'ultimo dato per primo)
  // Se la stampante vera cambia, l'alias NON passa a quella nuova: la nuova si mostra col suo nome (e se torna quella di
  // prima, torna il suo alias). Vuoto: via. Le regole del nome sono quelle di «Rinomina» delle stazioni (staPulito).
  // Nei testi (gli esiti, gli errori) l'alias va prima e il nome vero tra parentesi: niente nascosto. Il giornale delle
  // stampe, il Registro e le registrazioni tengono il nome vero.
  const ST_TIPI = Object.freeze(["etichette", "a4"]);
  const ST_ALIAS_MAX = 4;
  const stTipo = (t) => (t === "etichette" || t === "etichetta" ? "etichette" : t === "a4" ? "a4" : "");
  // il nome vero, come lo dice Windows (niente caratteri di controllo; quello che il PC tiene già: al più 80)
  const stReale = (n) => String(n == null ? "" : n).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, "").trim().slice(0, 80);
  const stLista = (m, tipo) => {
    const t = stTipo(tipo), l = m && typeof m === "object" && t ? m[t] : null;
    return Array.isArray(l) ? l.filter((y) => Array.isArray(y) && typeof y[0] === "string" && y[0] && typeof y[1] === "string" && y[1]) : [];
  };
  // l'alias di quella stampante (il tipo e il nome vero), o ""
  function stAlias(m, tipo, reale) {
    const r = stReale(reale);
    const y = r ? stLista(m, tipo).find((z) => z[0] === r) : null;
    return y ? staPulito(y[1]) : "";
  }
  // la mappa nuova, con l'alias di quella stampante (vuoto, o uguale al nome vero: via)
  function stAliasMetti(m, tipo, reale, alias) {
    const t = stTipo(tipo), r = stReale(reale), a = staPulito(alias);
    const out = {};
    for (const k of ST_TIPI) { const l = stLista(m, k); if (l.length) out[k] = l.slice(0, ST_ALIAS_MAX).map((y) => [y[0], y[1]]); }
    if (!t || !r) return out;
    const resto = (out[t] || []).filter((y) => y[0] !== r);
    const l = a && a.toLowerCase() !== r.toLowerCase() ? [[r, a], ...resto].slice(0, ST_ALIAS_MAX) : resto;
    if (l.length) out[t] = l; else delete out[t];
    return out;
  }
  // come si mostra: «Sala rossa etichette (Zebra ZD421)», o il nome vero
  const stMostra = (reale, alias) => (alias ? `${alias} (${reale})` : String(reale || ""));
  // una stampante: { nome: il vero, alias? }, o null
  const stUna = (m, tipo, reale) => { const r = stReale(reale); if (!r) return null; const a = stAlias(m, tipo, r); return { nome: r, ...(a ? { alias: a } : {}) }; };
  // le stampanti di questo PC (le scelte, `stampa`), coi loro nomi
  function stDiQui(o) {
    const s = (o && o[CHIAVE.stampa]) || {}, m = o && o[CHIAVE.stampaAlias];
    return { etichette: stUna(m, "etichette", s.etichette), a4: stUna(m, "a4", s.a4) };
  }
  // quelle di una stazione (quello che ha detto): null se non le ha dette (una stazione di prima della 3.98.5)
  function stDiStazione(c) {
    const s = c && c.stampanti && typeof c.stampanti === "object" ? c.stampanti : null;
    if (!s) return null;
    return { etichette: stUna(c.stAlias, "etichette", s.etichette), a4: stUna(c.stAlias, "a4", s.a4) };
  }
  // In un testo (un esito, un errore della stampante): «Zebra ZD421» → «Sala rossa etichette» (Zebra ZD421), e
  // «su Zebra ZD421» → «su Sala rossa etichette (Zebra ZD421)». `coppie`: [[nome vero, alias], …]. Una volta sola per
  // nome (un nome già seguito dal suo alias non si tocca), il nome intero (non dentro un altro nome).
  const stEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function stNeiTesti(testo, coppie) {
    const t = String(testo == null ? "" : testo);
    const l = (Array.isArray(coppie) ? coppie : []).filter((y) => Array.isArray(y) && y[0] && y[1]).sort((a, b) => b[0].length - a[0].length);
    if (!t || !l.length) return t;
    const alias = new Map(l.map((y) => [y[0], y[1]]));
    const nomi = l.map((y) => stEsc(y[0])).join("|");
    const re = new RegExp(`«(${nomi})»|(?<![\\p{L}\\p{N}])(${nomi})(?![\\p{L}\\p{N}])`, "gu");
    return t.replace(re, (m, a, b, i, tutto) => {
      const r = a || b, x = alias.get(r);
      // (già detto: «Sala rossa etichette (Zebra ZD421)» — il nome vero tra parentesi resta com'è)
      if (!a && tutto[i - 1] === "(" && tutto[i + r.length] === ")") return m;
      return a ? `«${x}» (${r})` : `${x} (${r})`;
    });
  }
  // tutte le coppie [nome vero, alias] di una mappa (di un tipo, o di tutti)
  const stCoppie = (m, tipo = "") => (tipo ? stLista(m, tipo) : ST_TIPI.flatMap((t) => stLista(m, t))).map((y) => [y[0], staPulito(y[1])]).filter((y) => y[1]);

  // ------------------------------------------------- come sta un apparecchio (3.96.7)
  // Per «Dispositivi»: le Impostazioni di questo PC (stampanti.js) — le stesse regole e le stesse parole del telefono
  // (public/ponte/app.js, salute). Da quello che già si sa, senza chiedere niente a nessuno:
  //   x.vivo adesso c'è · x.ultimo l'ultimo segno di vita (ms, 0 = mai) · x.ver la versione · x.agg { v, da?, quando, auto }
  //   x.tolta { quando, come: "tolta" | "scaduta" | "telefono" }: la stazione si è tolta da sola (andandosene l'ha detto, o l'ora che
  //   aveva detto è passata), o il medico l'ha disinstallata dal telefono (3.96.9) · ref la versione più nuova che si conosce · fem: una stazione (femminile), o un PC.
  // → { stato: { tono, testo } | null, vita: { tono, testo }, agg }. «disinstallata» SOLO col segno esplicito.
  const SILENZIO = 24 * 3600e3;
  const hhmm = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  function quando(t, dal = false) {
    const d = new Date(t), o = new Date(), g = (x) => Math.round(new Date(x.getFullYear(), x.getMonth(), x.getDate()) / 864e5);
    const n = g(o) - g(d);
    const gg = n === 0 ? (dal ? "da oggi" : "oggi") : n === 1 ? (dal ? "da ieri" : "ieri") : n === -1 ? (dal ? "da domani" : "domani")
      : `${dal ? "dal" : "il"} ${d.getDate()}/${d.getMonth() + 1}`;
    return `${gg} alle ${hhmm(t)}`;
  }
  const verN = (v) => String(v || "").split(".").map((x) => Number(x) || 0);
  function verCmp(a, b) { const x = verN(a), y = verN(b); for (let i = 0; i < 4; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; }
  const verMinor = (v) => verN(v).slice(0, 2).join(".");
  const giorniDi = (ms) => { const n = Math.max(1, Math.floor(ms / 864e5)); return n === 1 ? "1 giorno" : `${n} giorni`; };
  function salute(x, ref, ora = Date.now(), fem = true) {
    const o = (f, m) => (fem ? f : m);
    const agg = x.agg && (!x.ver || x.agg.v === x.ver)
      ? `${x.agg.auto ? o("aggiornata da sola", "aggiornato da solo") : o("aggiornata", "aggiornato")} ${quando(x.agg.quando)}${x.agg.da ? ` (${x.agg.da} → ${x.agg.v})` : ""}` : "";
    if (x.tolta) {
      const q = quando(x.tolta.quando);
      // (3.96.9) disinstallata dal telefono («Disinstalla» in Dispositivi): il segno esplicito che si aspettava
      if (x.tolta.come === "telefono") return { stato: { tono: "no", testo: "disinstallata" }, vita: { tono: "", testo: `disinstallata dal telefono ${q}` }, agg };
      return x.tolta.come === "tolta"
        ? { stato: { tono: "no", testo: o("disinstallata", "disinstallato") }, vita: { tono: "", testo: `${o("si è tolta", "si è tolto")} da sola ${q}, all'ora scelta all'installazione` }, agg }
        : { stato: { tono: "no", testo: "scaduta" }, vita: { tono: "", testo: `doveva togliersi da sola ${q} (l'ora scelta all'installazione): da allora non si sente` }, agg };
    }
    const fa = x.ultimo ? ora - x.ultimo : Infinity, zitta = !x.vivo && !!x.ultimo && fa >= SILENZIO;
    const vita = x.vivo ? { tono: "ok", testo: o("viva ora", "vivo ora") }
      : !x.ultimo ? { tono: "", testo: "nessun segno di vita, finora" }
      : zitta ? { tono: "warn", testo: `non si sente ${quando(x.ultimo, true)} — ${o("spenta o disinstallata", "spento o disinstallato")}, non lo so` }
      : { tono: "", testo: `ultimo segno di vita: ${quando(x.ultimo)}` };
    let stato = null;
    if (zitta) stato = { tono: "warn", testo: `${o("silenziosa", "silenzioso")} da ${giorniDi(fa)}` };
    else if (x.ver && ref && verCmp(x.ver, ref) < 0) {
      stato = verMinor(x.ver) !== verMinor(ref) ? { tono: "warn", testo: `${o("non aggiornata", "non aggiornato")} (${o("ferma", "fermo")} alla ${x.ver})` }
        : { tono: "", testo: `${o("non ancora aggiornata", "non ancora aggiornato")} (c'è la ${ref})` };
    } else if (x.vivo || x.ultimo) stato = { tono: "ok", testo: o("attiva", "attivo") };
    return { stato, vita, agg };
  }

  return Object.freeze({ CHIAVE, registro, cambia, STA_MAX, STA_FINO_MARGINE, staScaduta, stazioni, stazioniLeggi, staNomi, staNomiLeggi, staScelta, staPulito, staDecidi, STA_DECIDI_CHIAVI,
    ST_TIPI, stTipo, stReale, stAlias, stAliasMetti, stMostra, stDiQui, stDiStazione, stNeiTesti, stCoppie,
    salute, quando, verCmp });
})();
