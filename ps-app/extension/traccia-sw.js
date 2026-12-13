/*
 * PS Assist — la traccia di ogni giro della ricetta SISS e della terapia, la
 * parte del service worker (importata da bg.js, dopo ricetta-sw.js e
 * registra.js; le funzioni pure in traccia.js).
 *
 * UNA traccia per tipo alla volta, in storage.session «tracce.v1» (muore col
 * browser): { ricetta, terapia }, ognuna { id, t0, stato, scheda, passi, … }.
 * La scrivono il service worker stesso (ricetta-sw.js: la consegna, i
 * messaggi, la seconda guardia), la scheda del SISS (ricetta-siss.js) e la
 * pagina del gestionale (85-terapia.js), coi passi già puliti da loro.
 *   - «giro»: dal tocco del medico all'esito (paziente aperto nel SISS, fermo, errore,
 *     «controlla e premi Conferma»…);
 *   - «dopo»: per TRACCIA_DOPO (5 minuti) quello che il medico fa a mano
 *     sulla scheda del giro (`scheda`) — o finché la scheda si chiude;
 *   - poi si chiude: il testo (una riga per passo) va in «tracce.ultime» (⧉ Copia
 *     il resoconto) e nelle Registrazioni: dentro la registrazione a mano se il
 *     medico registra; se no, con la registrazione automatica accesa, uno zip
 *     automatico «Ricetta: …» / «Terapia: …» con la traccia (testi/traccia-<tipo>.txt)
 *     e le pagine tenute intanto — o, se un incidente aspetta il suo zip, dentro
 *     quello (un incidente, uno zip).
 * Tutto qui dentro sta in try/catch: una traccia che non si scrive non ferma
 * mai la ricetta né la terapia.
 */
const TRACCE = "tracce.v1", TRACCE_ULTIME = "tracce.ultime";
let TRACCIA_DOPO = 5 * 60e3;            // dopo il giro: quello che fa il medico, per 5 minuti (i test lo accorciano)
const TRACCIA_FERMA = 25 * 60e3;        // un giro che non scrive più niente da 25 minuti si chiude così com'è
const TRACCIA_PAGINE = 15 * 60e3;       // le pagine tenute per la traccia: al più gli ultimi 15 minuti
const TRACCIA_AL = "traccia-chiudi";
const TRACCIA_TIPI = new Set(["ricetta", "terapia"]);
let tracciaFila = Promise.resolve();
const tracciaInFila = (fn) => (tracciaFila = tracciaFila.then(fn, fn).catch(() => {}));
const tracceLeggi = async () => { try { return (await chrome.storage.session.get(TRACCE))[TRACCE] || {}; } catch { return {}; } };
const tracceScrivi = (o) => chrome.storage.session.set({ [TRACCE]: o }).catch(() => {});
const tracciaVersione = () => { try { return chrome.runtime.getManifest().version; } catch { return ""; } };
// (per registra.js: c'è una traccia aperta? da quando — le pagine da tenere — e se ce n'è una ancora nel giro o nel dopo)
async function tracceAperte() {
  const o = await tracceLeggi();
  return Object.values(o).filter((t) => t && t.id);
}
function tracciaSveglia(o) {
  try {
    const l = Object.values(o).filter((t) => t && t.id);
    if (!l.length) { chrome.alarms?.clear(TRACCIA_AL).catch(() => {}); return; }
    const quando = Math.min(...l.map((t) => (t.stato === "dopo" ? t.fino : (t.agg || t.t0) + TRACCIA_FERMA)));
    chrome.alarms?.create(TRACCIA_AL, { when: Math.max(Date.now() + 1000, quando + 500) });
  } catch { /* senza sveglia: la chiude il prossimo passo, o il prossimo giro */ }
}

// Un giro nuovo: quello di prima dello stesso tipo, se c'è ancora, si chiude e si salva.
function tracciaInizia(tipo, id, scheda, passi = []) {
  if (!TRACCIA_TIPI.has(tipo) || !id || typeof PsaTraccia === "undefined") return Promise.resolve();
  return tracciaInFila(async () => {
    const o = await tracceLeggi();
    if (o[tipo] && o[tipo].id === PsaTraccia.ident(id).slice(0, 40)) return;   // (la stessa domanda due volte)
    if (o[tipo]) await tracciaChiudiDentro(o, tipo, "un giro nuovo");
    // (l'inizio è il passo più vecchio: il tocco nella pagina viene un attimo prima che arrivi qui)
    const t = PsaTraccia.nuova(tipo, id, Math.min(Date.now(), ...passi.map((p) => Number(p && p.ts) || Infinity)));
    t.scheda = scheda ?? null;
    PsaTraccia.aggiungi(t, passi);
    o[tipo] = t;
    await tracceScrivi(o);
    tracciaSveglia(o);
  });
}
// dei passi in più (dal service worker o da una scheda): solo nella traccia di quel giro
function tracciaAggiungi(tipo, id, passi, scheda = null) {
  if (!TRACCIA_TIPI.has(tipo) || typeof PsaTraccia === "undefined") return Promise.resolve();
  return tracciaInFila(async () => {
    const o = await tracceLeggi(), t = o[tipo];
    if (!t || (id && t.id !== PsaTraccia.ident(id).slice(0, 40))) return;
    PsaTraccia.aggiungi(t, passi);
    t.agg = Date.now();
    if (scheda != null && t.stato === "giro") t.scheda = scheda;
    await tracceScrivi(o);
    tracciaSveglia(o);
  });
}
// un passo del service worker stesso (ricetta-sw.js)
const tracciaSw = (tipo, id, fase, testo, dati = null) => {
  try { return tracciaAggiungi(tipo, id, [PsaTraccia.passo(fase, testo, dati)]); } catch { return Promise.resolve(); }
};
// L'esito del giro: comincia il «dopo» sulla scheda `scheda` (quella dove il medico continua a mano).
// Senza una scheda da guardare la traccia si chiude subito.
function tracciaFine(tipo, id, { esito = "", frase = "", scheda = null } = {}) {
  if (!TRACCIA_TIPI.has(tipo) || typeof PsaTraccia === "undefined") return Promise.resolve();
  return tracciaInFila(async () => {
    const o = await tracceLeggi(), t = o[tipo];
    if (!t || (id && t.id !== PsaTraccia.ident(id).slice(0, 40)) || t.stato === "dopo") return;
    t.esito = PsaTraccia.pulisci(esito, [], 40);
    t.frase = PsaTraccia.pulisci(frase, [], 300);
    t.fine = Date.now();
    if (scheda != null) t.scheda = scheda;
    PsaTraccia.aggiungi(t, [PsaTraccia.passo("esito", `${t.esito}${t.frase ? ` — mostrato: «${t.frase}»` : ""}`)]);
    if (t.scheda == null) { await tracciaChiudiDentro(o, tipo, "nessuna scheda da guardare"); await tracceScrivi(o); tracciaSveglia(o); return; }
    t.stato = "dopo"; t.fino = Date.now() + TRACCIA_DOPO;
    PsaTraccia.aggiungi(t, [PsaTraccia.passo("dopo", `da qui, per ${Math.round(TRACCIA_DOPO / 60e3)} minuti, quello che fai a mano su questa scheda`)]);
    await tracceScrivi(o);
    tracciaSveglia(o);
  });
}
// Chiude la traccia `tipo` di `o` (dentro la fila): il testo, l'ultima per la copia, la registrazione.
async function tracciaChiudiDentro(o, tipo, come) {
  const t = o[tipo];
  if (!t) return;
  delete o[tipo];
  try {
    t.chiusa = Date.now(); t.comeChiusa = come;
    const testo = PsaTraccia.testo(t, tracciaVersione());
    const u = (await chrome.storage.session.get(TRACCE_ULTIME).catch(() => ({})))[TRACCE_ULTIME] || {};
    u[tipo] = { id: t.id, ts: t.chiusa, testo };
    await chrome.storage.session.set({ [TRACCE_ULTIME]: u }).catch(() => {});
    await tracciaRegistra(t, testo).catch(() => {});
  } catch { /* una traccia che non si salva: il giro è già finito, niente altro da fare */ }
}
function tracciaChiudi(tipo, come) {
  return tracciaInFila(async () => {
    const o = await tracceLeggi();
    if (!o[tipo]) return;
    await tracciaChiudiDentro(o, tipo, come);
    await tracceScrivi(o);
    tracciaSveglia(o);
  });
}
// Nelle Registrazioni (registra.js): dentro quella a mano; se no uno zip automatico — o dentro
// l'incidente che aspetta il suo zip. Con la registrazione automatica spenta, solo la copia.
async function tracciaRegistra(t, testo) {
  if (typeof regSalvaOra !== "function") return;
  await regPronto;
  const nome = `traccia-${t.tipo}.txt`, Tipo = t.tipo === "terapia" ? "Terapia" : "Ricetta";
  if (regAttiva()) { regAccoda("tracce", { ts: Date.now(), nome, testo }); return; }
  if (!regAuto) return;
  const da = Math.max((t.t0 || Date.now()) - 30e3, Date.now() - TRACCIA_PAGINE);
  const inc = (await chrome.storage.session.get(REG_INC).catch(() => ({})))[REG_INC];
  if (inc) {   // un incidente aspetta il suo zip: la traccia va lì (e le pagine da quando è cominciato il giro)
    inc.tracce = [...(Array.isArray(inc.tracce) ? inc.tracce : []), { nome, testo }].slice(-4);
    inc.da = Math.min(Number(inc.da) || inc.ts - REG_FINESTRA, da);
    await chrome.storage.session.set({ [REG_INC]: inc });
    return;
  }
  const esito = String(t.esito || "senza esito").replace(/[^\p{L}\s'-]/gu, "").trim().slice(0, 30) || "senza esito";
  regInFila(() => regSalvaOra({ fonte: REG_SC, da, motivo: "auto", errore: `${Tipo}: ${esito} · traccia del giro`, quando: t.t0, testi: [{ nome, testo }],
    st: { versione: tracciaVersione(), inizio: da, fine: Date.now(), comeFinita: `automatica: la traccia di un giro della ${t.tipo === "terapia" ? "Terapia" : "ricetta SISS"} (e le pagine tenute intanto)`, origini: regOrigini() } })
    .catch((e) => { try { segnaErrore("registra", { motivo: corto(e && e.message || e, 140), traccia: t.tipo }); } catch { /* niente */ } }));
}
// la sveglia: i «dopo» finiti e i giri fermi da troppo si chiudono
async function tracciaControlla() {
  await tracciaInFila(async () => {
    const o = await tracceLeggi();
    let n = 0;
    for (const tipo of Object.keys(o)) {
      const t = o[tipo];
      if (!t || !t.id) { delete o[tipo]; continue; }
      if (t.stato === "dopo" && Date.now() >= t.fino) { await tracciaChiudiDentro(o, tipo, `${Math.round(TRACCIA_DOPO / 60e3)} minuti dopo il giro`); n++; }
      else if (t.stato !== "dopo" && Date.now() - (t.agg || t.t0) >= TRACCIA_FERMA) { await tracciaChiudiDentro(o, tipo, "il giro non è andato avanti"); n++; }
    }
    if (n) await tracceScrivi(o);
    tracciaSveglia(o);
  });
}
chrome.alarms?.onAlarm.addListener((a) => { if (a.name === TRACCIA_AL) tracciaControlla().catch(() => {}); });
// la scheda del «dopo» chiusa: la traccia si chiude adesso
chrome.tabs.onRemoved.addListener((id) => {
  tracceLeggi().then((o) => {
    for (const t of Object.values(o)) {
      if (t && t.scheda === id) {
        tracciaAggiungi(t.tipo, t.id, [PsaTraccia.passo("scheda", t.stato === "dopo" ? "la scheda è stata chiusa" : "la scheda del giro è stata chiusa durante il giro")])
          .then(() => (t.stato === "dopo" ? tracciaChiudi(t.tipo, "scheda chiusa") : null));
      }
    }
  }).catch(() => {});
});

// i messaggi delle schede: passi, l'esito, «sono la scheda del dopo?», il testo da copiare
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || typeof msg !== "object" || typeof msg.t !== "string" || !msg.t.startsWith("traccia")) return;
  const tab = sender && sender.tab, url = (sender && sender.url) || "";
  const daGest = !!tab && sulGestionale(url);
  const daSiss = !!tab && typeof dalPrescrittivo === "function" && dalPrescrittivo(url);
  const tipo = String(msg.tipo || "");
  if ((!daGest && !daSiss) || !TRACCIA_TIPI.has(tipo) || (tipo === "terapia" && !daGest) || (tipo === "ricetta" && msg.t !== "tracciaTesto" && !daSiss)) {
    reply({ ok: false }); return;
  }
  const passi = Array.isArray(msg.passi) ? msg.passi.slice(0, 200) : [];
  if (msg.t === "tracciaInizia") { tracciaInizia(tipo, String(msg.id || ""), tab.id, passi).then(() => reply({ ok: true })); return true; }
  if (msg.t === "tracciaPassi") { tracciaAggiungi(tipo, String(msg.id || ""), passi).then(() => reply({ ok: true })); return true; }
  if (msg.t === "tracciaFine") {
    tracciaAggiungi(tipo, String(msg.id || ""), passi)
      .then(() => tracciaFine(tipo, String(msg.id || ""), { esito: msg.esito, frase: msg.frase, scheda: tab.id })).then(() => reply({ ok: true }));
    return true;
  }
  // una pagina appena aperta: è la scheda di un giro (o del suo «dopo»)? allora guarda quello che fa il medico
  if (msg.t === "tracciaQui") {
    tracceLeggi().then((o) => { const t = o[tipo]; reply(t && t.scheda === tab.id ? { ok: true, id: t.id, stato: t.stato, fino: t.fino || 0 } : { ok: false }); });
    return true;
  }
  // ⧉ Copia il resoconto (dal gestionale): la traccia aperta di quel tipo, se no l'ultima chiusa
  if (msg.t === "tracciaTesto") {
    if (!daGest) { reply({ ok: false }); return; }
    Promise.all([tracceLeggi(), chrome.storage.session.get(TRACCE_ULTIME).catch(() => ({}))]).then(([o, u]) => {
      const t = o[tipo], ult = (u[TRACCE_ULTIME] || {})[tipo];
      reply(t ? { ok: true, testo: PsaTraccia.testo(t, tracciaVersione()), aperta: true } : ult ? { ok: true, testo: ult.testo, ts: ult.ts } : { ok: false });
    });
    return true;
  }
  reply({ ok: false });
});
