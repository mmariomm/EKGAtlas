/*
 * PS Assist — «Aggiorna da solo · i miei pazienti» (importato da bg.js, dopo ponte-sw.js).
 *
 * Deciso dal medico (dicembre 2026, regola 15 del README): gli esami e i referti dei SUOI pazienti si
 * tengono aggiornati da soli, con meno richieste possibili. Spento di norma (⋯ → Nel gestionale).
 *
 * Le pagine (src/core/27-segue-esami.js) raccolgono gratis, a ogni lista dell'area e a ogni pagina del
 * paziente letta, lo stato degli esami di tutti, e mandano qui un RIASSUNTO: chi è connesso e se si sa chi
 * è nella colonna Medico, i suoi pazienti con quello che aspettano (quando dovrebbe essere pronto, secondo i
 * tempi veri), gli arrivi da leggere, le finestre Risultati a metà, l'ultima lista dell'area. Qui si decide
 * se e quando chiedere UNA lettura, e a una scheda viva del gestionale si chiede di farla (segueEsegui: una
 * GET, coi controlli di sempre). Tre letture, in quest'ordine:
 *   1. «ris» a metà: la finestra Risultati con valori ancora vuoti o «parziale», 6 minuti dopo, poi ogni 8;
 *   2. un ARRIVO di un suo paziente: la sua pagina (1 GET), poi solo le finestre Risultati che la copia non ha
 *      (1 GET piccola ciascuna), poi i referti nuovi non di laboratorio (al più 3 GET ciascuno: il rinvio e due
 *      passi che sono documenti), una volta; un passo che non riesce 2 volte esce dal giro («solo a mano»), e il
 *      paziente torna a leggersi come gli altri;
 *   3. la LISTA dell'area, la stessa che la sua scheda ha caricato (solo `menuPso.do?MVPG=PsoPazientiAmbulatorio`),
 *      quando un esame dovrebbe essere pronto e nessuna lista si è caricata da 5 minuti — e solo finché l'esame non
 *      aspetta da più del suo tempo atteso più un'ora (dopo, «non più seguito»: 27, segDovuto).
 * Il tetto: una lettura al minuto (più 0–15 secondi a caso), al più 30 GET l'ora (ogni GET conta, anche i passi
 * di un referto), una alla volta (anche fra le schede: 27, SEG_CORRE). Mai con un
 * ordine al lavoro o in coda, un carrello aperto, il medico che scrive, una scheda del gestionale che si
 * carica, la scheda dietro del telefono al lavoro, il telefono in pausa per il cambio turno; mai dopo 20
 * minuti senza un suo gesto nel gestionale; mai dopo una risposta che non è la pagina attesa (l'accesso, un
 * «Denied», un rinvio fuori dall'ospedale, HTTP 401/403: fermo finché il medico non carica lui una pagina normale,
 * con la testata). Fallite: per paziente 5 → 10 → 20 → 40 minuti; tre di fila, tutto fermo 15 minuti. Una pagina
 * di un altro episodio, o una lettura di identità dubbia: quel paziente fuori per il turno, e il registro degli
 * errori lo dice.
 * La parte pura (decidi, dopo, gli indirizzi) sta in globalThis.Segue: la provano test/nodo/segue-*.mjs.
 */
(function (g) {
  "use strict";
  const C = {
    GAP: 60e3, JITTER: 15e3, ORA: 3600e3, MAX_ORA: 30, QUIETA: 5 * 60e3, INATTIVO: 20 * 60e3, SCRIVE: 20e3, PASSO_MAX: 2,
    BACKOFF: [5, 10, 20, 40].map((m) => m * 60e3), FALLITI: 3, FERMO: 15 * 60e3, ESCLUSO: 12 * 3600e3,
    CORRE: 2 * 60e3, RISPOSTA: 90e3, REGISTRO: 60, CONTROLLO: 2 * 60e3, MIN_SVEGLIA: 30e3,
  };
  const hh = (t) => { const d = new Date(t || 0); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

  // ---- gli indirizzi: solo quelli che il gestionale ha dato, della sua origine, nella forma attesa
  function urlBuono(j, origine) {
    if (!j || typeof j.url !== "string") return false;
    let x;
    try { x = new URL(j.url); } catch { return false; }
    if (x.origin !== origine || /[?&](ccsForm|Insert|Delete|Update)=/i.test(x.search)) return false;
    const p = x.searchParams;
    if (j.k === "lista") return /\/menuPso\.do$/i.test(x.pathname) && [...p.keys()].join() === "MVPG" && p.get("MVPG") === "PsoPazientiAmbulatorio";
    if (j.k === "paziente") return /\/menuPsoEpisodio\.do$/i.test(x.pathname) && p.get("MVPG") === "PsoEpisodioClinicoAmbulatorio" && !!j.ep && p.get("EPISODIO_ID") === j.ep;
    if (j.k === "ris") return /RcsAccessiRisultatiElenco\.do$/i.test(x.pathname) && !!j.a && p.get("RCS_ACCESSO_ID") === j.a;
    if (j.k === "ref") return /Sa4ViewerExtRedirect\.do$/i.test(x.pathname) && !!j.id && p.get("REFERTO_ID") === j.id;
    return false;
  }

  // ---- perché adesso non si legge niente (in pausa): "" se si può
  function pausa(x, ora) {
    if (x.ordine) return "un ordine sta lavorando o aspetta in coda";
    if (x.carrello) return "c'è un carrello aperto";
    if (x.scrive && ora - x.scrive < C.SCRIVE) return "stai scrivendo";
    if (x.caricando) return "una pagina del gestionale si sta caricando";
    if (x.telefono) return "la scheda dietro del telefono sta leggendo";
    if (x.pausa) return "il PC è in pausa (un altro utente nel gestionale)";
    return "";
  }
  const chiave = (j) => (j.k === "lista" ? "lista" : j.ep);
  // un passo (una finestra Risultati, un referto) di un paziente: il suo segno per «solo a mano»
  const segnoPasso = (ep, p) => `${ep}|${p.k}|${p.a || p.id || ""}`;
  // Le letture che servono adesso o più avanti, in ordine: a metà > arrivi > lista. `quando`: da quando.
  function candidati(x, ora) {
    const out = [];
    const fuori = (k) => { const b = (x.backoff || {})[k]; return (b && b.fino > ora) || (x.esclusi || {})[k] > ora - C.ESCLUSO; };
    const miei = Array.isArray(x.miei) ? x.miei : [];
    const mano = x.mano || {};
    for (const m of miei) {
      if (fuori(m.ep)) continue;
      for (const z of m.parz || []) if (!mano[segnoPasso(m.ep, { k: "ris", a: z.a })]) out.push({ k: "ris", ep: m.ep, a: z.a, url: z.url, parz: true, quando: z.quando || 0, prio: 0, perche: "valori a metà" });
    }
    for (const m of miei) {
      if (fuori(m.ep)) continue;
      const passi = ((x.passi || {})[m.ep] || []).filter((p) => !mano[segnoPasso(m.ep, p)]);
      if (passi.length) { out.push({ ...passi[0], quando: 0, prio: 1, perche: "arrivato un risultato" }); continue; }
      if (m.arr && m.arr > (m.letto || 0)) out.push({ k: "paziente", ep: m.ep, url: m.url, dal: m.arr, quando: 0, prio: 1, perche: "arrivato un risultato" });
    }
    const aspetta = miei.filter((m) => m.pend > 0 || (m.parz || []).length);
    const L = x.lista;
    if (aspetta.length && L && L.url && !fuori("lista")) {
      const dovuti = aspetta.map((m) => m.dovuto || 0).filter(Boolean);
      const dovuto = dovuti.length ? Math.min(...dovuti) : 0;
      const quieta = (L.ts || 0) + C.QUIETA;
      if (dovuto) out.push({ k: "lista", url: L.url, quando: Math.max(dovuto, quieta), prio: 2, perche: "un esame dovrebbe essere pronto" });
    }
    return out.sort((a, b) => a.prio - b.prio || a.quando - b.quando);
  }
  // LA DECISIONE, pura: { fai: la lettura o null, perche, quando (la prossima occasione, 0 = nessuna) }
  function decidi(x, ora) {
    const no = (perche, quando = 0) => ({ fai: null, perche, quando });
    if (!x.acceso) return no("spento");
    if (!x.schede) return no("nessuna scheda del gestionale aperta");
    if (x.login) return no("il gestionale non ha dato la pagina attesa (l'accesso, «Denied», fuori dall'ospedale): riparto quando apri tu una pagina normale");
    if (!x.op) return no("non so chi è connesso al gestionale");
    if (!x.mappato) return no("non so chi sei nella colonna Medico: ⋯ → «Chi sei nella colonna Medico?», o prendi in carico un paziente");
    if (x.corre && ora - x.corre < C.CORRE) return no("una lettura è già in corso", x.corre + C.CORRE);
    const p = pausa(x, ora);
    if (p) return no(`in pausa: ${p}`, ora + C.MIN_SVEGLIA);
    if (x.fermoFino > ora) return no(`tre letture non riuscite di fila: fermo fino alle ${hh(x.fermoFino)}`, x.fermoFino);
    if (ora - (x.input || 0) > C.INATTIVO) return no("nessun tuo gesto nel gestionale da 20 minuti");
    const tutti = candidati(x, ora);
    const pronti = tutti.filter((c) => c.quando <= ora);
    if (!pronti.length) {
      const miei = Array.isArray(x.miei) ? x.miei : [];
      if (!miei.length) return no("nessun tuo paziente riconosciuto");
      if (!miei.some((m) => m.pend > 0 || (m.parz || []).length || m.arr)) return no("niente in attesa per i tuoi pazienti");
      if (!tutti.length) return no(x.lista && x.lista.url ? "niente da leggere adesso" : "apri una volta la lista dell'area (quella non filtrata)");
      const prossimo = Math.min(...tutti.map((c) => c.quando));
      return no(`la prossima lettura non prima delle ${hh(prossimo)}`, prossimo);
    }
    const ultime = (x.storia || []).filter((t) => ora - t < C.ORA);
    if (ultime.length >= C.MAX_ORA) return no("30 richieste nell'ultima ora: aspetto", Math.min(...ultime) + C.ORA);
    if ((x.prossimo || 0) > ora) return no("una lettura al minuto", x.prossimo);
    const { quando, prio, ...fai } = pronti[0];
    return { fai, perche: fai.perche, quando: 0 };
  }
  // Dopo una lettura (la risposta della scheda): lo stato nuovo, e la riga del Registro (senza paziente).
  function dopo(x0, job, r, ora, caso = Math.random()) {
    const vivi = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, t]) => ora - (Number(t) || 0) < C.ESCLUSO));
    const x = { ...x0, storia: [...(x0.storia || [])].filter((t) => ora - t < C.ORA), backoff: { ...(x0.backoff || {}) }, passi: { ...(x0.passi || {}) }, esclusi: { ...(x0.esclusi || {}) },
      mano: vivi(x0.mano), tent: { ...(x0.tent || {}) } };
    delete x.corre;
    if (!r || r.no) return { x: { ...x, prossimo: Math.max(x.prossimo || 0, ora + 10e3) }, riga: "" };
    // (ogni GET conta nel tetto dell'ora: un referto con i suoi passi sono fino a 3)
    const req = Number.isFinite(r.req) ? Math.max(0, Math.min(10, Math.floor(r.req))) : 1;
    if (req > 0) { for (let i = 0; i < req; i++) x.storia.push(ora); x.prossimo = ora + C.GAP + Math.floor(Math.max(0, Math.min(1, caso)) * C.JITTER); x.ultima = ora; }
    const passo = job.k === "ris" || job.k === "ref" ? segnoPasso(job.ep, job) : "";
    let mano = false;
    const togli = () => {
      if (job.k === "paziente") return;
      const l = (x.passi[job.ep] || []).filter((p) => !(p.k === job.k && (p.a || p.id) === (job.a || job.id)));
      if (l.length) x.passi[job.ep] = l; else delete x.passi[job.ep];
    };
    if (r.ok) {
      x.falliti = 0;
      delete x.backoff[chiave(job)];
      if (passo) delete x.tent[passo];
      togli();
      if (job.k === "paziente") {
        const poi = (Array.isArray(r.poi) ? r.poi : []).filter((p) => p && p.ep === job.ep && (p.k === "ris" || p.k === "ref") && JSON.stringify(p).length < 4000 && !x.mano[segnoPasso(job.ep, p)]).slice(0, 10);
        if (poi.length) x.passi[job.ep] = poi; else delete x.passi[job.ep];
        // (la pagina è letta per quell'arrivo: anche prima che il riassunto nuovo lo dica, non la si rilegge)
        if (Array.isArray(x.miei)) x.miei = x.miei.map((m) => (m && m.ep === job.ep ? { ...m, letto: Math.max(Number(m.letto) || 0, Number(job.dal) || 0, Number(m.arr) || 0) } : m));
      }
      if (job.k === "lista" && x.lista) x.lista = { ...x.lista, ts: ora };
    } else if (r.login) x.login = true;
    else if (r.altro) { x.esclusi[job.ep] = ora; delete x.passi[job.ep]; }
    else if (r.scarta || r.area) { togli(); if (r.area && job.k === "lista") x.lista = { ...(x.lista || {}), url: "" }; }
    else if (req > 0) {
      const k = chiave(job), b = x.backoff[k], n = ((b && b.n) || 0) + 1;
      x.backoff[k] = { n, fino: ora + C.BACKOFF[Math.min(n, C.BACKOFF.length) - 1] };
      x.falliti = (x.falliti || 0) + 1;
      if (x.falliti >= C.FALLITI) { x.fermoFino = ora + C.FERMO; x.falliti = 0; }
      // Una finestra Risultati (o un referto) che non si lascia leggere — senza valori, un errore HTTP —: dopo
      // PASSO_MAX volte esce dal giro, «solo a mano» (↻ Rileggi), e il paziente torna a leggersi come gli altri
      // (un arrivo nuovo rilegge la sua pagina; quel passo non torna più da sé per il turno).
      if (passo) {
        x.tent[passo] = (x.tent[passo] || 0) + 1;
        if (x.tent[passo] >= C.PASSO_MAX) { delete x.tent[passo]; x.mano[passo] = ora; togli(); mano = true; }
      }
    }
    const tieni = (o, max) => Object.fromEntries(Object.entries(o).slice(-max));
    x.tent = tieni(x.tent, 60); x.mano = tieni(x.mano, 60);
    const cosa = { lista: "lista dell'area", paziente: "pagina del paziente", ris: "finestra Risultati", ref: "referto" }[job.k] || job.k;
    const riga = `${hh(ora)} ${cosa} (${job.perche || ""}): ${r.esito || (r.ok ? "fatto" : "non riuscita")}${req ? (req > 1 ? ` · ${req} richieste` : "") : " · nessuna richiesta"}${
      mano ? ` · non riuscita ${C.PASSO_MAX} volte: solo a mano (↻ Rileggi)` : ""}`;
    return { x, riga };
  }
  // la riga di stato dell'interruttore
  function statoTesto(x, d, ora) {
    const ultime = (x.storia || []).filter((t) => ora - t < C.ORA).length;
    const n = Array.isArray(x.miei) ? x.miei.length : 0;
    if (!x.acceso) return { acceso: false, testo: "Spento: niente si legge da sé" };
    const fermo = !d.fai && d.perche && !/^la prossima lettura|^niente in attesa|^niente da leggere|^una lettura al minuto|^una lettura è già/.test(d.perche);
    return { acceso: true, miei: n, ora: ultime, ultima: x.ultima || 0, perche: d.perche || "",
      testo: fermo ? `Fermo: ${d.perche}` : `riconosco ${n} ${n === 1 ? "paziente tuo" : "pazienti tuoi"} · ${ultime} ${ultime === 1 ? "richiesta" : "richieste"} nell'ultima ora${x.ultima ? ` · ultima ${hh(x.ultima)}` : ""}${
        !d.fai && d.perche ? ` · ${d.perche}` : ""}` };
  }
  g.Segue = { decidi, dopo, candidati, pausa, urlBuono, statoTesto, C };

  // ================================================== nel service worker
  const nelSw = typeof importScripts === "function" && typeof document === "undefined" && typeof chrome !== "undefined" && !!(chrome.storage && chrome.storage.session);
  if (!nelSw) return;
  const K = { stato: "segue.stato", acceso: "segue.acceso", registro: "segue.registro" };
  const SVEGLIA = "segue";
  let fila = Promise.resolve();
  const inFila = (fn) => (fila = fila.then(fn, fn));
  const leggiStato = async () => { const o = await chrome.storage.session.get(K.stato).catch(() => ({})); return (o && o[K.stato]) || {}; };
  const scriviStato = (x) => chrome.storage.session.set({ [K.stato]: x }).catch(() => {});
  const acceso = async () => (await chrome.storage.local.get(K.acceso).catch(() => ({})))[K.acceso] === true;
  const origine = () => (typeof SA4 === "string" ? SA4 : "");
  const sulGest = (u) => { try { return new URL(u).origin === origine(); } catch { return false; } };
  async function registra(riga) {
    if (!riga) return;
    const o = await chrome.storage.session.get(K.registro).catch(() => ({}));
    const l = Array.isArray(o && o[K.registro]) ? o[K.registro] : [];
    l.push(riga);
    await chrome.storage.session.set({ [K.registro]: l.slice(-C.REGISTRO) }).catch(() => {});
    try { if (typeof ponteNota === "function") ponteNota(`Aggiorna da solo · ${riga}`); } catch { /* niente */ }
  }
  // quello che il service worker sa adesso, per la decisione
  async function raccogli(x) {
    const schede = (await chrome.tabs.query({}).catch(() => [])).filter((t) => sulGest(t.url || t.pendingUrl) && !t.discarded);
    const l = typeof ordLeggi === "function" ? await ordLeggi().catch(() => []) : [];
    const ordine = (typeof occupato === "function" && occupato(l)) || l.some((o) => o && o.stato === "coda") || (typeof motoreAlLavoro === "function" && motoreAlLavoro(l));
    const carrello = typeof carrelloAperto === "function" ? await carrelloAperto().catch(() => false) : false;
    const caricando = schede.some((t) => t.status === "loading");
    let telefono = false;
    // (le schede dietro del telefono: i nomi di ponte-sw.js, se c'è — dichiarati lì, non su globalThis)
    const dietro = [typeof ponteValoriTutti === "function" && ponteValoriTutti, typeof ponteCartelleTutte === "function" && ponteCartelleTutte,
      typeof ponteTerapieTutte === "function" && ponteTerapieTutte, typeof ponteAccetteTutte === "function" && ponteAccetteTutte,
      typeof ponteListeTutte === "function" && ponteListeTutte].filter(Boolean);
    for (const f of dietro) { try { if (Object.keys(await f()).length) telefono = true; } catch { /* niente */ } }
    try { if (typeof sottoVive === "function" && (await sottoVive()).length) telefono = true; } catch { /* niente */ }
    let ppausa = false;
    try { ppausa = typeof pt === "object" && !!(pt && pt.coppia && pt.coppia.pausa); } catch { /* niente */ }
    return { ...x, acceso: await acceso(), schede: schede.length ? schede.length : 0, tabs: schede, ordine: !!ordine, carrello: !!carrello, caricando, telefono, pausa: ppausa };
  }
  async function sveglia(quando) {
    if (!chrome.alarms) return;
    if (!quando) { await chrome.alarms.clear(SVEGLIA).catch(() => {}); return; }
    await chrome.alarms.create(SVEGLIA, { when: Math.max(Date.now() + C.MIN_SVEGLIA, quando) }).catch(() => {});
  }
  // (un riassunto nuovo: la sveglia si anticipa, mai si rimanda — le sue pagine ogni 20 secondi non la spingono in là per sempre)
  async function svegliaEntro(quando) {
    if (!chrome.alarms) return;
    const a = await chrome.alarms.get(SVEGLIA).catch(() => null);
    if (!a || a.scheduledTime > Math.max(Date.now() + C.MIN_SVEGLIA, quando)) await sveglia(quando);
  }
  // la scheda che legge: una del gestionale, carica, non di un ordine né del telefono; prima quella davanti
  async function scheda(tabs) {
    let l = tabs;
    try { if (typeof ponteSchede === "function") { const ok = new Set((await ponteSchede()).map((t) => t.id)); l = tabs.filter((t) => ok.has(t.id)); } } catch { /* niente */ }
    return l.filter((t) => t.status !== "loading").sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || (b.lastAccessed || 0) - (a.lastAccessed || 0));
  }
  async function giro() {
    const ora = Date.now();
    const x0 = await leggiStato();
    const x = await raccogli(x0);
    const d = decidi(x, ora);
    if (!d.fai) {
      await sveglia(x.acceso ? (d.quando || ora + C.CONTROLLO) : 0);
      await scriviStato({ ...x0, perche: d.perche });
      return d;
    }
    const job = d.fai;
    if (!urlBuono(job, origine())) {
      const { x: x1, riga } = dopo(x0, job, { ok: false, req: 0, scarta: true, esito: "indirizzo inatteso: niente letto" }, ora);
      await scriviStato(x1); await registra(riga); await sveglia(ora + C.MIN_SVEGLIA);
      return d;
    }
    await scriviStato({ ...x0, corre: ora, perche: d.perche });
    let r = null;
    for (const t of await scheda(x.tabs || [])) {
      r = await Promise.race([chrome.tabs.sendMessage(t.id, { t: "segueEsegui", job }).catch(() => null),
        new Promise((res) => setTimeout(() => res({ ok: false, req: 1, esito: "la scheda non ha risposto in tempo" }), C.RISPOSTA))]);
      if (r && (r.no === "lavoro" || r.no === "testata")) continue;   // (una scheda di un ordine o del telefono, o senza la testata: la prossima)
      if (r) break;
    }
    if (!r) r = { no: "nessuna scheda pronta" };
    const x2 = await leggiStato();   // (un riassunto arrivato intanto)
    const merged = r.riassunto ? { ...x2, ...riassuntoIn(r.riassunto) } : x2;
    const { x: x1, riga } = dopo({ ...merged, corre: 0 }, job, r, Date.now());
    if (r.login) x1.login = true;
    await scriviStato(x1);
    await registra(riga);
    if (r.altro && typeof segnaErrore === "function") { try { segnaErrore("aggiorna da solo", { motivo: "pagina di un altro episodio o lettura di identità dubbia: paziente tolto per il turno" }); } catch { /* niente */ } }
    const d2 = decidi(await raccogli(x1), Date.now());
    await sveglia(d2.fai ? Date.now() + C.MIN_SVEGLIA : d2.quando || Date.now() + C.CONTROLLO);
    return d;
  }
  const riassuntoIn = (r) => {
    const out = {};
    if (!r || typeof r !== "object") return out;
    out.op = typeof r.op === "string" ? r.op.slice(0, 60) : "";
    out.mappato = !!r.mappato;
    out.miei = (Array.isArray(r.miei) ? r.miei : []).slice(0, 40).filter((m) => m && typeof m.ep === "string").map((m) => ({
      ep: m.ep.slice(0, 40), url: String(m.url || "").slice(0, 400), pend: Number(m.pend) || 0, dovuto: Number(m.dovuto) || 0, arr: Number(m.arr) || 0, letto: Number(m.letto) || 0,
      parz: (Array.isArray(m.parz) ? m.parz : []).slice(0, 6).map((z) => ({ a: String(z.a || "").slice(0, 40), url: String(z.url || "").slice(0, 400), quando: Number(z.quando) || 0 })) }));
    if (r.lista && typeof r.lista === "object") out.lista = { ts: Number(r.lista.ts) || 0, url: String(r.lista.url || "").slice(0, 400), k: String(r.lista.k || "").slice(0, 48) };
    return out;
  };
  async function statoPubblico() {
    const x = await raccogli(await leggiStato());
    const reg = (await chrome.storage.session.get(K.registro).catch(() => ({})))[K.registro] || [];
    return { ...statoTesto(x, decidi(x, Date.now()), Date.now()), registro: reg.slice(-8) };
  }
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || typeof msg !== "object" || typeof msg.t !== "string" || !msg.t.startsWith("segue")) return;
    const pagina = !!sender && !!sender.tab && sulGest(sender.url);
    const estensione = !!sender && String(sender.url || "").startsWith(chrome.runtime.getURL(""));
    if (!pagina && !estensione) return reply({ ok: false, why: "non da qui" }), true;
    if (msg.t === "segueRiassunto") {
      inFila(async () => {
        const x = await leggiStato(), ora = Date.now();
        const y = { ...x, ...riassuntoIn(msg.r) };
        if (msg.pagina === "login") y.login = true;
        else if (msg.pagina === "ok") y.login = false;
        // (una lista dell'area caricata da lui: è una lettura di tutti, gratis — la lista da sé aspetta 5 minuti)
        if (msg.lista && y.lista) y.lista = { ...y.lista, ts: Math.max(y.lista.ts || 0, ora - 5e3) };
        await scriviStato(y);
        if (await acceso()) await svegliaEntro(ora + C.MIN_SVEGLIA);
        return statoPubblico();
      }).then((stato) => reply({ ok: true, stato }), () => reply({ ok: false }));
      return true;
    }
    if (msg.t === "segueInput") {
      inFila(async () => {
        const x = await leggiStato(), ora = Date.now();
        await scriviStato({ ...x, input: ora, ...(msg.scrive ? { scrive: ora } : {}) });
      }).then(() => reply({ ok: true }), () => reply({ ok: false }));
      return true;
    }
    if (msg.t === "segueAccendi") {
      inFila(async () => {
        const on = msg.acceso === true;
        await chrome.storage.local.set({ [K.acceso]: on });
        if (!on) await sveglia(0); else await sveglia(Date.now() + C.MIN_SVEGLIA);
        await registra(`${hh(Date.now())} ${on ? "acceso" : "spento"} dal menu`);
        return statoPubblico();
      }).then((stato) => reply({ ok: true, stato }), () => reply({ ok: false }));
      return true;
    }
    if (msg.t === "segueStato") { inFila(statoPubblico).then((stato) => reply({ ok: true, stato }), () => reply({ ok: false })); return true; }
    return reply({ ok: false }), true;
  });
  chrome.alarms?.onAlarm.addListener((a) => { if (a && a.name === SVEGLIA) inFila(() => giro()).catch(() => {}); });
  g.Segue.sw = { giro: () => inFila(giro), leggiStato, statoPubblico };
})(globalThis);
