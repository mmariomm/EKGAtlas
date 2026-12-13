/*
 * PS Assist — «Ricetta SISS», la parte del service worker (importata da bg.js).
 *
 * Il pannello (Dimissioni → «Apri SISS prescrizioni», sulla pagina del
 * paziente) chiede di aprire il Prescrittivo Regionale per QUEL paziente. Qui
 * la richiesta si consegna a UNA scheda del Prescrittivo già aperta e già
 * entrata, dove ricetta-siss.js fa come una persona Home → «Nuova
 * Prescrizione» → il codice fiscale → Cerca, controlla che l'intestazione del
 * SISS sia il paziente del gestionale, e si ferma lì con la scheda davanti: la
 * ricetta la fa il medico, a mano (3.98: niente più farmaci scelti dal pannello
 * né scritti da noi). Se una scheda così non c'è, il menu del SISS davanti per
 * entrare con la carta, e «Prescrittivo Regionale» premuto dal suo link.
 * Registra, Salva, Stampa: mai.
 *
 * Una richiesta alla volta, in storage.session «ricetta» (muore col browser; il
 * codice fiscale e il nome si tolgono appena finisce). La consegna alla
 * scheda è UNA (`consegnata`): una scheda che chiede di nuovo — si è ricaricata
 * a metà — non riparte, si ferma e lo dice. La stessa domanda due volte (stesso
 * id) è la stessa richiesta. Nessuna richiesta al SISS da qui: solo messaggi
 * alle schede.
 */

const RIC = "ricetta";
const RIC_PR = "https://operatorisiss.servizirl.it";
const RIC_PR_URL = RIC_PR + "/prescrittivoRegionale/*";
const RIC_MENU = "https://dcss.cgi.crs.lombardia.it/menusiss/";
const RIC_ATTIVI = new Set(["attesa", "login", "identifico"]);
const RIC_CF = /^[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/;
let ricFila = Promise.resolve();
const ricInFila = (fn) => (ricFila = ricFila.then(fn, fn));
const ricLeggi = async () => (await chrome.storage.session.get(RIC))[RIC] || null;
const ricScrivi = (j) => chrome.storage.session.set({ [RIC]: j });
const ricCorto = (s, n = 160) => String(s == null ? "" : s).slice(0, n);
const dalPrescrittivo = (u) => { try { const x = new URL(u); return x.origin === RIC_PR && x.pathname.startsWith("/prescrittivoRegionale/"); } catch { return false; } };
// Fino alla 3.97 qui stavano anche i «Preferiti» del SISS (farmaci visti in un'Anteprima, mai il paziente):
// servivano a farli scrivere dal pannello, che non lo fa più. Via dalla memoria, a ogni avvio (non c'è più chi li scrive).
try { chrome.storage.local.remove("ricetta.preferiti.v1").catch(() => {}); } catch { /* niente */ }

// Quanto può restare ferma una richiesta prima di scadere: il login con la
// carta ha 10 minuti, un passo dell'identificazione 3 (la scheda scrive a ogni passo).
function ricScaduta(j) {
  if (!j || !RIC_ATTIVI.has(j.stato)) return false;
  const lim = j.stato === "login" || j.stato === "attesa" ? 10 * 60e3 : 3 * 60e3;
  return Date.now() - (j.agg || 0) > lim;
}
// La traccia del giro (traccia-sw.js): un passo del service worker. Mai il paziente: codici,
// numeri, stati, le frasi del nostro codice. Se la traccia non c'è o non si scrive, niente.
function ricT(j, fase, testo, dati = null) {
  try { if (j && j.id && typeof tracciaSw === "function") tracciaSw("ricetta", j.id, fase, testo, dati); } catch { /* la ricetta va avanti */ }
}
// L'ultima parola: il paziente se ne va dalla memoria, resta l'esito per il pannello.
function ricChiudi(j, stato, testo, tono = "warn") {
  j.stato = stato; j.vista = { testo: ricCorto(testo, 240), tono }; j.agg = j.fine = Date.now();
  delete j.cf; delete j.nome;
  // la traccia: l'esito, la frase per il medico, e il «dopo» sulla scheda del SISS (se c'è)
  try { if (typeof tracciaFine === "function") tracciaFine("ricetta", j.id, { esito: stato, frase: j.vista.testo, scheda: j.worker ?? null }); } catch { /* niente */ }
}
// Le schede del Prescrittivo, una per una: entrata? ha già una ricetta? il
// medico ci sta scrivendo? La prima libera vince.
async function ricTrova() {
  const tabs = await chrome.tabs.query({ url: RIC_PR_URL }).catch(() => []);
  const r = { tab: null, occupata: null, scrive: null, viste: [] };
  for (const t of tabs) {
    const s = await allaScheda(t.id, { t: "ricettaStato" }, 3000);
    r.viste.push(s ? `${ricCorto(s.vista, 20)}${s.dentro ? " dentro" : " fuori"}${s.occupata ? " occupata" : ""}${s.scrive ? " scrive" : ""}` : "non risponde");
    if (!s || !s.dentro) continue;
    if (s.occupata) { r.occupata = r.occupata || t; continue; }
    if (s.scrive) { r.scrive = r.scrive || t; continue; }
    r.tab = t; break;
  }
  return r;
}
// Il menu del SISS davanti al medico, perché entri con la carta: quello già
// aperto, se c'è, altrimenti una scheda nuova. Nessun campo si tocca.
async function ricMenuDavanti(j) {
  const [m] = await chrome.tabs.query({ url: RIC_MENU + "*" }).catch(() => []);
  const t = m ? await chrome.tabs.update(m.id, { active: true }).catch(() => null) : await chrome.tabs.create({ url: RIC_MENU, active: true }).catch(() => null);
  if (t && t.windowId != null) chrome.windows.update(t.windowId, { focused: true }).catch(() => {});
  j.menu = t ? t.id : null;
  j.menuVoce = 0;
  ricT(j, "menu", m ? "il menu del SISS era già aperto: lo porto davanti" : "apro il menu del SISS in una scheda nuova", { aperto: !!t });
  if (t && m) setTimeout(() => ricMenuPremi(t.id), 0);   // (già aperto: forse già entrato)
}
// «Prescrittivo Regionale» nel menu del SISS, premuto da sé: solo per la
// ricetta che aspetta il login e solo nel menu che ha aperto lei, una volta.
// La voce la si trova dal testo che il medico vede; se il menu c'è (il medico
// è entrato) ma la voce no, entro pochi secondi: non si indovina, lo si dice
// e la preme lui. Il link si apre com'è scritto nella pagina (mai un indirizzo
// fatto da noi), e solo se porta al Prescrittivo; altrimenti un clic sulla voce.
function ricMenuVoce(premi) {
  const norm = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
  const voci = () => [...document.querySelectorAll("a, button, [role=button], [role=menuitem]")]
    .filter((el) => /^PRESCRITTIVO REGIONALE\b/.test(norm(el.textContent)));
  const menu = () => !!document.querySelector("a.list-item") || voci().length > 0;
  return new Promise((ok) => {
    const t0 = Date.now();
    const giro = () => {
      const l = voci();
      if (l.length === 1) {
        const a = l[0];
        let href = "";
        try { const u = new URL(a.href || "", location.href); if (u.origin === "https://operatorisiss.servizirl.it" && u.pathname.startsWith("/prescrittivoRegionale/")) href = u.href; } catch { /* niente */ }
        if (premi && !href) a.click();
        return ok({ menu: true, trovata: true, href, premuta: premi && !href });
      }
      if (!menu() && Date.now() - t0 > 1500) return ok({ menu: false });
      if (Date.now() - t0 > 5000) return ok({ menu: true, trovata: false, doppie: l.length > 1 });
      setTimeout(giro, 250);
    };
    giro();
  });
}
function ricMenuPremi(tabId) {
  return ricInFila(async () => {
    const j = await ricLeggi();
    if (!j || j.stato !== "login" || j.menu !== tabId || j.menuVoce || ricScaduta(j)) return;
    // una scheda del Prescrittivo c'è già (il medico ci sta entrando): niente
    if ((await chrome.tabs.query({ url: RIC_PR_URL }).catch(() => [])).length) return;
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: ricMenuVoce, args: [false] }).catch(() => []);
    const x = r && r.result;
    ricT(j, "menu", "cerco la voce «Prescrittivo Regionale» nel menu (a, button, [role=button], [role=menuitem])", x ? { menu: !!x.menu, trovata: !!x.trovata, doppie: !!x.doppie, link: x.href ? "al Prescrittivo" : "nessuno" } : { risposta: "nessuna" });
    if (!x || !x.menu) return;   // ancora l'accesso: si riprova al prossimo caricamento
    if (!x.trovata) {
      j.menuVoce = -1; j.agg = Date.now();
      j.vista = { testo: "Nel menu del SISS non trovo «Prescrittivo Regionale»: aprilo tu, poi continuo da solo", tono: "warn" };
      await ricScrivi(j);
      return;
    }
    j.menuVoce = Date.now();
    j.vista = { testo: "Apro il Prescrittivo Regionale dal menu del SISS…", tono: "run" };
    await ricScrivi(j);
    if (x.href) await chrome.tabs.create({ url: x.href, active: true, openerTabId: tabId }).catch(() => null);
    else await chrome.scripting.executeScript({ target: { tabId }, func: ricMenuVoce, args: [true] }).catch(() => null);
  });
}
chrome.tabs.onUpdated.addListener((id, info, tab) => {
  if ((info.status === "complete" || info.url) && String((tab && tab.url) || "").startsWith(RIC_MENU)) ricMenuPremi(id).catch(() => {});
});
// Cerca la scheda e le dà la richiesta; se non c'è, il menu del SISS e si
// aspetta (riprovo da solo: una scheda del Prescrittivo che entra lo dice).
async function ricAvvia(j) {
  const r = await ricTrova();
  ricT(j, "scheda", "cerco una scheda del Prescrittivo già entrata (chrome.tabs.query + «ricettaStato»)", { schede: r.viste.length, stati: r.viste, libera: !!r.tab });
  if (r.tab) {
    try { if (typeof tracciaAggiungi === "function") tracciaAggiungi("ricetta", j.id, [PsaTraccia.passo("scheda", "consegno la richiesta a questa scheda del SISS")], r.tab.id); } catch { /* niente */ }
    j.worker = r.tab.id; j.stato = "identifico"; j.agg = Date.now();
    j.vista = { testo: "Apro una ricetta nuova nel SISS…", tono: "run" };
    await ricScrivi(j);
    allaScheda(r.tab.id, { t: "ricettaSveglia", id: j.id });
    return;
  }
  if (r.occupata) ricChiudi(j, "fermo", "Il SISS ha già una ricetta aperta: finiscila (o chiudila) e riprova. Niente è stato scritto.");
  else if (r.scrive) ricChiudi(j, "fermo", "Stai scrivendo nel SISS: riprova quando hai finito. Niente è stato scritto.");
  else {
    if (j.stato !== "login") await ricMenuDavanti(j);
    j.stato = "login"; j.agg = j.agg || Date.now();
    j.vista = { testo: "Entra nel SISS con la carta, poi riprovo da solo", tono: "warn" };
  }
  await ricScrivi(j);
}
// La scheda del SISS davanti (e la sua finestra).
async function ricDavanti(id) {
  const t = await chrome.tabs.update(id, { active: true }).catch(() => null);
  if (t && t.windowId != null) chrome.windows.update(t.windowId, { focused: true }).catch(() => {});
}
// (con un nome: i test lo chiamano due volte con la stessa domanda)
function ricMessaggio(msg, sender, reply) {
  if (!msg || typeof msg !== "object" || typeof msg.t !== "string" || !msg.t.startsWith("ricetta")) return;
  const tab = sender && sender.tab;
  const fai = (fn) => { ricInFila(fn).catch((e) => reply({ ok: false, why: ricCorto(e && e.message || e, 80) })); return true; };
  const daGestionale = !!tab && sulGestionale(sender.url);
  const daSiss = !!tab && dalPrescrittivo(sender.url);

  // ---- dal pannello (la pagina del paziente) ------------------------------
  if (["ricettaNuova", "ricettaFerma", "ricettaApri"].includes(msg.t) && !daGestionale) return reply({ ok: false, why: "non dal gestionale" }), true;
  // «apri il SISS» dalla striscia: la scheda del SISS di questa richiesta, davanti (un tocco del medico)
  if (msg.t === "ricettaApri") return fai(async () => {
    const j = await ricLeggi();
    if (!j || j.id !== msg.id || j.worker == null) return reply({ ok: false });
    ricT(j, "tocco", "il medico tocca «Apri il SISS» sulla striscia");
    await ricDavanti(j.worker);
    reply({ ok: true });
  });
  // «Apri SISS prescrizioni»: il paziente (codice fiscale e nome) e basta
  if (msg.t === "ricettaNuova") return fai(async () => {
    const x = msg.job || {};
    const id = ricCorto(x.id, 40);
    const cur = await ricLeggi();
    // la stessa domanda due volte (la risposta si è persa, un doppio tocco): una richiesta sola
    if (cur && cur.id === id) return reply({ ok: true, gia: true, ricetta: cur });
    if (cur && RIC_ATTIVI.has(cur.stato) && !ricScaduta(cur)) return reply({ ok: false, why: "C'è già una ricetta in preparazione nel SISS: aspetta che finisca" });
    const cf = ricCorto(x.cf, 16).toUpperCase(), nome = ricCorto(x.nome, 80).replace(/\s+/g, " ").trim();
    if (!id || !RIC_CF.test(cf) || !nome) return reply({ ok: false, why: "manca il codice fiscale o il nome del paziente" });
    const j = { id, ep: ricCorto(x.ep, 20), opener: tab.id, cf, nome, stato: "attesa", ts: Date.now(), agg: Date.now(),
      vista: { testo: "Cerco il SISS…", tono: "run" } };
    // la traccia comincia qui: il tocco del medico (mai il paziente: codice fiscale e nome no)
    try {
      if (typeof tracciaInizia === "function") {
        tracciaInizia("ricetta", id, tab.id, [PsaTraccia.passo("tocco", "il medico tocca «Apri SISS prescrizioni»", { versione: chrome.runtime.getManifest().version })]);
      }
    } catch { /* la richiesta va avanti */ }
    await ricScrivi(j);
    reply({ ok: true, ricetta: j });
    await ricAvvia(j);
  });
  const attiva = async () => {
    const j = await ricLeggi();
    if (!j || j.id !== msg.id) return null;
    if (ricScaduta(j)) { ricChiudi(j, "fermo", "Scaduta: il SISS non ha risposto in tempo. Riprova."); await ricScrivi(j); return null; }
    return RIC_ATTIVI.has(j.stato) ? j : null;
  };
  if (msg.t === "ricettaFerma") return fai(async () => {
    const j = await attiva();
    if (!j) return reply({ ok: false });
    const w = j.worker;
    ricT(j, "tocco", "il medico tocca ⏹ (ferma la richiesta)", { stato: j.stato });
    ricChiudi(j, "fermo", "Fermata da te: quello che è già scritto resta nel SISS.");
    await ricScrivi(j);
    reply({ ok: true });
    if (w != null) allaScheda(w, { t: "ricettaFerma", id: j.id });
  });

  // ---- dal Prescrittivo (ricetta-siss.js) ---------------------------------
  if (!daSiss) return;
  // una scheda del Prescrittivo è entrata (o ha cambiato vista): c'è una richiesta che aspettava il login?
  if (msg.t === "ricettaQui") return fai(async () => {
    reply({ ok: true });
    const j = await ricLeggi();
    if (j && j.stato === "login" && msg.dentro && !ricScaduta(j)) { ricT(j, "login", "una scheda del Prescrittivo è entrata: riparto da lì", { vista: ricCorto(msg.vista, 20) }); await ricAvvia(j); }
    // la scheda che aveva la richiesta è ripartita da capo (ricaricata): non riparte, lo si dice
    else if (j && j.worker === tab.id && j.consegnata && Number(msg.nata) > j.consegnata && RIC_ATTIVI.has(j.stato)) {
      ricT(j, "consegna", "la scheda del SISS è ripartita da capo (ricaricata) durante il giro", { vista: ricCorto(msg.vista, 20) });
      ricChiudi(j, "fermo", "La pagina del SISS si è ricaricata a metà: controlla nel SISS e, se serve, rifai «Apri SISS prescrizioni».");
      await ricScrivi(j);
      segnaErrore("ricetta", { passo: "consegna", motivo: "scheda del SISS ricaricata a metà" });
    }
  });
  // «chi sono?»: la richiesta va a questa scheda UNA volta
  if (msg.t === "ricettaChi") return fai(async () => {
    const j = await ricLeggi();
    if (!j || j.worker !== tab.id || !RIC_ATTIVI.has(j.stato)) return reply({ ok: true });
    if (j.consegnata) {
      ricT(j, "consegna", "la scheda chiede di nuovo la richiesta: si è ricaricata a metà");
      ricChiudi(j, "fermo", "La pagina del SISS si è ricaricata a metà: controlla nel SISS e, se serve, rifai «Apri SISS prescrizioni».");
      await ricScrivi(j);
      segnaErrore("ricetta", { passo: "consegna", motivo: "scheda del SISS ricaricata a metà" });
      return reply({ ok: true });
    }
    j.consegnata = Date.now(); j.agg = Date.now();
    ricT(j, "consegna", "la scheda del SISS riceve la richiesta (una volta sola)");
    await ricScrivi(j);
    reply({ ok: true, lavoro: { id: j.id, cf: j.cf, nome: j.nome } });
  });
  const suo = async () => {
    const j = await ricLeggi();
    return j && j.id === msg.id && j.worker === tab.id && RIC_ATTIVI.has(j.stato) ? j : null;
  };
  // a che punto è
  if (msg.t === "ricettaPasso") return fai(async () => {
    const j = await suo();
    if (!j) return reply({ ok: false, fermo: true });
    j.agg = Date.now();
    if (msg.testo) { j.vista = { testo: ricCorto(msg.testo, 200), tono: "run" }; ricT(j, "mostrato", `il pannello dice: «${j.vista.testo}»`); }
    await ricScrivi(j);
    reply({ ok: true });
  });
  // l'ultima parola della scheda: il paziente identificato («aperta»: la ricetta la fa il medico), o fermo/errore (dove e perché)
  if (msg.t === "ricettaFine") return fai(async () => {
    const j = await suo();
    if (!j) return reply({ ok: false });
    const esito = msg.esito === "aperta" ? "aperta" : msg.esito === "errore" ? "errore" : "fermo";
    const testo = esito === "aperta" ? "Paziente identificato nel SISS: la ricetta la fai lì" : ricCorto(msg.testo, 240) || "Fermato: completa tu nel SISS";
    ricT(j, "fine", "la scheda del SISS dà l'ultima parola", { esito: msg.esito, passo: ricCorto(msg.passo, 40) || "—", grave: !!msg.grave });
    ricChiudi(j, esito, testo, esito === "aperta" ? "ok" : esito === "errore" ? "err" : "warn");
    if (msg.grave) j.grave = true;
    await ricScrivi(j);
    reply({ ok: true });
    const d = msg.dati && typeof msg.dati === "object" ? { cf: ricCorto(msg.dati.cf, 10), nome: ricCorto(msg.dati.nome, 10) } : {};
    if (esito !== "aperta") segnaErrore("ricetta", { esito, passo: ricCorto(msg.passo, 40), motivo: ricCorto(msg.testo, 160), ...(msg.grave ? { grave: true, ...d } : {}) });
    // la scheda del SISS davanti al medico: tocca a lui (un errore grave lo
    // dice il pannello, forte, dove sta lui). SEMPRE, anche se intanto scrive
    // nel gestionale: «Apri SISS prescrizioni» l'ha toccato lui (decisione del
    // medico, 3.94.4). Se non arriva davanti, la striscia dice «Apri il SISS»,
    // e un tocco la porta
    if (esito === "errore") return;
    await ricDavanti(tab.id);
  });
  // (lo stato di questa scheda la chiede il service worker, ricTrova: qui niente)
}
chrome.runtime.onMessage.addListener(ricMessaggio);
// La seconda guardia. Noi Registra non lo premiamo mai, e qui la scheda del
// SISS non fa che identificare il paziente; ma se, mentre lo fa per noi,
// chiedesse al SISS di REGISTRARE (un bottone che fa più di quel che dice,
// un'app cambiata), lo si vede — webRequest, solo osservare: niente si blocca
// né si cambia — e lo si dice forte, fermando la scheda. Dopo, la ricetta è
// del medico: quello che fa lui nel SISS non è un allarme.
const RIC_REGISTRA = /\/prescriptions\/(?:prepare-register-request|register-prescriptions)/;
try {
  chrome.webRequest.onBeforeRequest.addListener((d) => {
    if (!RIC_REGISTRA.test(d.url || "")) return;
    ricInFila(async () => {
      const j = await ricLeggi();
      // (solo mentre la scheda lavora per noi: identifica)
      if (!j || j.worker !== d.tabId || !j.consegnata || j.stato !== "identifico") return;
      ricT(j, "guardia", "la scheda del SISS chiede di registrare mentre identifichiamo il paziente", { indirizzo: String(d.url || "").split("?")[0].replace(/^https:\/\/[^/]+/, "").slice(0, 120) });
      ricChiudi(j, "errore", "Attenzione: il SISS sta registrando la ricetta, e non l'ho chiesto io. Controlla subito nel SISS.", "err");
      j.grave = true;
      await ricScrivi(j);
      segnaErrore("ricetta", { esito: "errore", passo: "registrazione", grave: true, motivo: "il SISS ha chiesto una registrazione durante l'identificazione" });
      allaScheda(d.tabId, { t: "ricettaFerma", id: j.id });
    }).catch(() => {});
  }, { urls: [RIC_PR + "/prescrittivoRegionale/*"] });
} catch { /* senza webRequest resta la prima guardia: il bottone giusto, riletto */ }
// la scheda del SISS chiusa a metà: la richiesta finisce lì, e lo si dice
chrome.tabs.onRemoved.addListener((id) => ricInFila(async () => {
  const j = await ricLeggi();
  if (j && j.worker === id && RIC_ATTIVI.has(j.stato)) { ricT(j, "scheda", "la scheda del SISS si è chiusa durante il giro"); ricChiudi(j, "fermo", "La scheda del SISS si è chiusa prima di identificare il paziente: niente è stato registrato."); await ricScrivi(j); }
}).catch(() => {}));
