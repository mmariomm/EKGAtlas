/*
 * PS Assist — l'ANNUNCIO al registro dei PC (importato da bg.js, dopo ponte-sw.js e stazione-sw.js).
 *
 * Sul telefono, ⋯ → Dispositivi elenca anche gli altri PC con PS Assist, associati o no (il registro del
 * ripetitore: worker/ponte-logica.js, «il registro»). Per comparire lì questo PC si annuncia: un POST
 * piccolo (testo, ~250 byte) verso /ponte/registro dello stesso ripetitore del ponte — NESSUNA presa,
 * nessuna sveglia, nessun documento fuori schermo.
 *
 * Che cosa dice, e solo questo: un numero a caso dell'installazione (registro.id; il telefono non lo vede),
 * il nome del PC (quello che il medico gli dà sulla pagina iPhone, ponte.nomePc, o uno generato), il tipo
 * (`pc`, `lettura` per la build «Lettura e stampa» fino alla 3.87, `stazione` per la build «Stampa Infermeria»), la versione, e tre impronte opache (SHA-256, 16 byte):
 *   tel   della stanza del telefono associato (se un telefono è entrato davvero): il telefono, che conosce la
 *         stanza, si riconosce; chi legge senza conoscerla vede solo «associato a un altro telefono».
 *         È la stanza che nasce dalla chiave di adesso (ponte-sw.js, ponteStanzaDellaChiave): rinnovata la
 *         chiave, il telefono conosce solo lei. Quella del QR solo se il ponte non la sa dire.
 *   sta   { nome, tag }: la stazione di stampa dove stampa questo PC (tag: dal codice di sei cifre della coppia) — con più
 *         stazioni, quella scelta («Stampa su»), o la prima
 *   stas  [{ nome, tag }]: solo con due o più stazioni, tutte (fino a 4). Un ripetitore che non lo conosce risponde 400:
 *         si rimanda senza (come prima)
 *   stz   { nome, tag? }: questo PC È una stazione di stampa (lo stesso tag, se è collegata a un PC del medico)
 * Mai pazienti, mai chi è nel gestionale, mai chiavi, mai il numero della stanza.
 *
 * Quando, sul PC del medico: al più ogni 30 minuti, e solo con una scheda del gestionale aperta (non sulla pagina
 * d'accesso) o la pagina iPhone aperta — lo si guarda quando una pagina del gestionale si carica (ponteSveglia) o la
 * pagina iPhone chiede il suo stato: di notte, a gestionale chiuso, niente. Mai da un orologio.
 * Sulla Stampa Infermeria (3.99.5): quando la si USA — un foglio stampato, la Tabella esami che legge un paziente, un
 * giro della mappa condivisa (annUso) —, all'avvio di Chrome e con la sua pagina aperta, sempre al più ogni 30 minuti.
 * In più, solo lì, un segno di vita a tempo: alla sveglia dell'aggiornamento (`psassist-aggiorna`, che c'è già:
 * aggiorna.js) se l'ultimo annuncio RIUSCITO è più vecchio di 12 ore (ANN_VIVA). Senza, una stazione che resta
 * installata e accesa ma poco usata spariva dal registro dopo 7 giorni.
 * Su tutt'e due, subito (ma al più uno ogni 15 secondi) quando si installa o si aggiorna e quando cambia quello che
 * l'annuncio dice (un'associazione fatta o tolta, il nome). «Non comparire nella lista» (pagina iPhone,
 * registro.no): un ultimo POST che toglie la riga, e poi più niente.
 * Un annuncio che non riesce (la rete, un no del server) non conta come fatto: si riprova al gesto dopo (sulla stazione
 * anche alla sveglia), non prima di 5 minuti. L'ultimo tentativo — l'ora, com'è andato, perché — resta in ANN.prova: lo
 * mostrano la pagina iPhone («Questo PC») e quella della stazione, e un no va nel Registro (mai un paziente).
 * Per l'IT dell'ospedale: al più 48 POST HTTPS piccoli al giorno per PC acceso giorno e notte col gestionale
 * aperto (in pratica uno ogni 30 minuti di lavoro; una stazione accesa e ferma: due al giorno), verso lo stesso host del
 * ponte — niente di nuovo da permettere.
 */
/* global ponteIndirizzo, psaGestionale, PonteCripto, ponteNota, ponteCaricato, ponteScriviStato, segnaErrore */

const ANN = {
  id: "registro.id",            // storage.local: il numero a caso dell'installazione (16 byte, base64url)
  ultimo: "registro.ultimo",    // storage.local: { ts, firma, via? } l'ultimo annuncio RIUSCITO (fino alla 3.99.4 anche uno fallito, con firma "")
  prova: "registro.prova",      // storage.local: { ts, ok, perche?, firma, via?, inCorso? } l'ultimo tentativo, riuscito o no (3.99.5)
  installata: "registro.installata",   // storage.local: l'ora (`nomeDi` o `quando`) del nome di installata.json già preso (3.99.5, build intera)
  no: "registro.no",            // storage.local: true = «Non comparire nella lista»
};
const ANN_OGNI = 30 * 60e3;     // al più un annuncio ogni tanto (se non cambia niente)
const ANN_MIN = 15e3;           // e, se qualcosa cambia, al più uno ogni 15 secondi (un'associazione scrive più volte di fila)
const ANN_RIPROVA = 5 * 60e3;   // non riuscito: si riprova al prossimo gesto (sulla stazione anche alla sveglia), dopo tanto
const ANN_VIVA = 12 * 3600e3;   // (solo la Stampa Infermeria) il segno di vita a tempo: al più uno ogni tanto
const ANN_RETE = 20e3;          // la risposta del server si aspetta al più tanto
const ANN_USO = 60e3;           // (la stazione che si usa: si guarda se è ora di annunciarsi al più una volta al minuto)
const ANN_SVEGLIA = "psassist-aggiorna";   // la sveglia di aggiorna.js (AGG_ALLARME), ogni quarto d'ora: nessuna sveglia in più
const ANN_CHIAVI = ["ponte.nomePc", "ponte.coppia", PsaArchivio.CHIAVE.stazioneCoppia, PsaArchivio.CHIAVE.stazioneCoppie, "stazione.qui", "stazione.nome", "stampa", ANN.no];
const annOra = () => Date.now();
// da quanto: Infinity senza un'ora, o con un'ora nel futuro (l'orologio del PC tornato indietro: quell'ora non vale più)
const annEta = (ts, ora) => (Number.isFinite(ts) && ts > 0 && ts <= ora ? ora - ts : Infinity);
// La build «Stampa Infermeria» (solo stazione, self.PSA_SOLO_STAZIONE): si annuncia come `stazione`. Lì non
// c'è pagina iPhone, e una pagina del gestionale che si carica non la sveglia: si annuncia quando la si usa (annUso), all'avvio
// di Chrome, con la sua pagina aperta, e — al più ogni 12 ore — alla sveglia dell'aggiornamento.
const annStazione = () => self.PSA_SOLO_STAZIONE === true;
const annKind = () => (annStazione() ? "stazione" : self.PSA_SOLA_LETTURA === true ? "lettura" : "pc");
const annB64u = (b) => PonteCripto.b64u(b);
async function annImpronta(etichetta, s) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ps-registro/${etichetta}|${s}`)));
  return annB64u(h.subarray(0, 16));
}
async function annId() {
  const o = await chrome.storage.local.get(ANN.id);
  if (typeof o[ANN.id] === "string" && /^[A-Za-z0-9_-]{22}$/.test(o[ANN.id])) return o[ANN.id];
  const id = annB64u(crypto.getRandomValues(new Uint8Array(16)));
  await chrome.storage.local.set({ [ANN.id]: id });
  return id;
}
// il nome generato: il tipo e quattro segni dell'id (sempre gli stessi per questo PC)
function annNomeGenerato(id) {
  const s = id.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 4);
  return `${annStazione() ? "Stampa Infermeria" : self.PSA_SOLA_LETTURA === true ? "Lettura e stampa" : "PC"} ${s}`;
}
// Quello che l'annuncio dice adesso (senza l'ora)
async function annAnnuncio() {
  const id = await annId();
  const o = await chrome.storage.local.get(ANN_CHIAVI);
  const n = annStazione() ? o["stazione.nome"] : o["ponte.nomePc"];   // (la stazione: il nome che le dà la sua pagina)
  const nome = typeof n === "string" && n.trim() ? n.replace(/\s+/g, " ").trim().slice(0, 40) : annNomeGenerato(id);
  let ver = "";
  try { ver = String(chrome.runtime.getManifest().version || ""); } catch { /* niente */ }
  const a = { v: 1, id, nome, kind: annKind(), ...(/^\d{1,4}(\.\d{1,6}){0,3}$/.test(ver) ? { ver } : {}) };
  const c = o["ponte.coppia"];
  // associato davvero: un telefono è entrato (non un QR ancora sullo schermo)
  if (c && c.usata && /^[0-9a-f]{32}$/.test(c.stanza || "")) {
    // (la stanza della chiave di adesso: dopo il rinnovo il telefono conosce solo lei; se non si sa, quella del QR)
    const ora = typeof ponteStanzaDellaChiave === "function" ? await ponteStanzaDellaChiave(c.id).catch(() => "") : "";
    a.tel = await annImpronta("tel", ora || c.stanza);
  }
  const codice = (x) => String(x || "").replace(/\D/g, "");
  const l = PsaArchivio.staNomi(PsaArchivio.stazioni(o), { sentite: o && o[PsaArchivio.CHIAVE.stazioneSentite] }).filter((c) => codice(c.codice).length === 6);
  const riga = async (c) => ({ nome: String(c.etichetta).slice(0, 40), tag: await annImpronta("sta", codice(c.codice)) });
  if (l.length) a.sta = await riga(PsaArchivio.staScelta(o.stampa, l) || l[0]);
  if (l.length > 1) a.stas = await Promise.all(l.slice(0, PsaArchivio.STA_MAX).map(riga));
  const q = o["stazione.qui"];
  if (q && !q.revoca) {
    a.stz = { nome: String(o["stazione.nome"] || "Infermeria").replace(/\s+/g, " ").trim().slice(0, 40) || "Infermeria",
      ...(q.conferma && codice(q.codice).length === 6 ? { tag: await annImpronta("sta", codice(q.codice)) } : {}) };
  }
  return { a, no: o[ANN.no] === true };
}
// Il nome chiesto all'installazione (3.99.5: installa.ps1 lo scrive in installata.json, `nome`; niente, se si è premuto
// Invio): diventa il nome di questo PC, una volta per nome dato (`quando`, o `nomeDi` se l'installazione si è rilanciata con Invio) — poi
// vale quello della pagina iPhone, finché l'installazione non si rilancia con un nome. Il nome del computer in Windows non si legge e non si manda mai.
// (La Stampa Infermeria lo fa in infermeria-sw.js, infScadenza: lì è il nome della stazione.)
async function annNomeInstallato() {
  if (annStazione()) return;
  const r = await fetch(chrome.runtime.getURL("installata.json"), { cache: "no-store" });
  const f = r && r.ok ? await r.json() : null;
  const nome = f && typeof f.nome === "string" ? PsaArchivio.staPulito(f.nome) : "", q = f && Number(f.nomeDi || f.quando);
  if (!nome || !(q > 0) || (await chrome.storage.local.get(ANN.installata))[ANN.installata] === q) return;
  await chrome.storage.local.set({ [ANN.installata]: q, "ponte.nomePc": nome });
}
const annNomePronto = annNomeInstallato().catch(() => { /* nessuna installazione (una cartella estratta), o il file non si legge */ });
// Un POST al registro: { ok: true }, o { ok: false, perche } con parole per chi legge
async function annManda(host, corpo) {
  const stop = typeof AbortController === "function" ? new AbortController() : null;
  const t = stop && setTimeout(() => stop.abort(), ANN_RETE);
  let r;
  try {
    r = await fetch(`${host}/ponte/registro`, { method: "POST", body: JSON.stringify(corpo), headers: { "content-type": "text/plain" },
      credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", ...(stop ? { signal: stop.signal } : {}) });
  } catch { return { ok: false, perche: stop && stop.signal.aborted ? "il server non risponde" : "la rete non arriva al server" }; }
  finally { clearTimeout(t); }
  // (un ripetitore di prima non conosce `stas`, e dice di no a tutto l'annuncio: lo si rimanda senza)
  if (r.status === 400 && corpo && corpo.stas) { const { stas, ...senza } = corpo; return annManda(host, senza); }
  if (r.ok) return { ok: true };
  return { ok: false, perche: { 400: "il server non accetta l'annuncio (400)", 403: "la rete o il server lo rifiuta (403)", 407: "il proxy della rete chiede un accesso (407)",
    429: "troppi annunci dalla rete dell'ospedale (429)", 507: "l'elenco sul server è pieno (507)" }[r.status]
    || (r.status >= 500 ? `il server non è disponibile (${r.status})` : `il server ha risposto ${r.status}`) };
}
// Un tentativo: prima si scrive che è partito (il service worker che muore a metà non lo conta come fatto), poi com'è andato.
async function annTenta(host, corpo, firma) {
  const via = corpo.via === true ? { via: true } : {};
  const o = await chrome.storage.local.get(ANN.prova), prima = o[ANN.prova] || null;
  await chrome.storage.local.set({ [ANN.prova]: { ts: annOra(), ok: false, inCorso: true, perche: "interrotto", firma, ...via } });
  const r = await annManda(host, corpo), ts = annOra();
  await chrome.storage.local.set({ [ANN.prova]: { ts, ok: r.ok, ...(r.ok ? {} : { perche: r.perche }), firma, ...via },
    ...(r.ok ? { [ANN.ultimo]: { ts, ...(corpo.via === true ? via : { firma }) } } : {}) });
  annNota(r, prima);
  return { fatto: r.ok, ts, ...via, ...(r.ok ? {} : { perche: r.perche, fallito: true }) };
}
// Il Registro: un no, una volta per motivo (non a ogni tentativo), e quando torna a riuscire. Sul PC del medico quello del
// ponte (⋯ → iPhone); sulla stazione gli errori del service worker. Mai un paziente: il motivo e basta.
function annNota(r, prima) {
  const era = !!prima && prima.ok === false && !prima.inCorso;
  if (r.ok ? !era : era && prima.perche === r.perche) return;
  const testo = r.ok ? "Annuncio all'elenco dei dispositivi: di nuovo riuscito" : `Annuncio all'elenco dei dispositivi non riuscito: ${r.perche}`;
  try {
    if (typeof ponteNota === "function") {
      (async () => { if (typeof ponteCaricato !== "undefined") await ponteCaricato; ponteNota(testo); if (typeof ponteScriviStato === "function") await ponteScriviStato(); })().catch(() => {});
    } else if (!r.ok && typeof segnaErrore === "function") segnaErrore("registro dei PC", { perche: r.perche });
  } catch { /* il Registro non c'è: resta ANN.prova */ }
}
// `evento`: install, aggiornamento, associazione o nome cambiati — non aspetta i 30 minuti né una pagina aperta.
// `aperta`: chi chiama sa già che una pagina che conta è aperta (la stazione, la pagina iPhone).
// `orologio`: la sveglia (solo la stazione): vale solo se l'ultimo annuncio riuscito è di più di 12 ore fa.
// `forza`: «Prova la rete» — l'annuncio adesso, comunque (uno uguale riuscito da meno di 15 secondi basta).
let annFila = Promise.resolve(), annTimer = 0;
function annForse(o = {}) {
  const p = annFila.then(() => annForseOra(o));
  annFila = p.catch(() => {});
  return p;
}
let annSpento = false;   // la Stampa Infermeria che si toglie (infermeria-sw.js): fuori dal registro, e poi più niente
async function annForseOra({ evento = false, aperta = false, orologio = false, forza = false }) {
  if (annSpento) return { fatto: false, perche: "spento" };
  const host = typeof ponteIndirizzo === "function" ? await ponteIndirizzo() : "";
  if (!host) return { fatto: false, perche: "host" };
  await annNomePronto;
  const { a, no } = await annAnnuncio();
  const o = await chrome.storage.local.get([ANN.ultimo, ANN.prova]);
  const u = o[ANN.ultimo] && (o[ANN.ultimo].via || o[ANN.ultimo].firma) ? o[ANN.ultimo] : null, t = o[ANN.prova] || null;
  const ora = annOra(), firma = JSON.stringify(a), fa = annEta(u && u.ts, ora);
  const ko = !!t && t.ok === false, koFa = ko ? annEta(t.ts, ora) : Infinity;   // (l'ultimo tentativo non è riuscito, e da quanto)
  if (no) {
    // (mai annunciato, o già tolto: niente da togliere — un tentativo non riuscito può essere arrivato lo stesso)
    if (u ? u.via && !(ko && !t.via) : !t || (t.via && t.ok)) return { fatto: false, perche: "fuori dalla lista" };
    if (!evento && !forza && ko && t.via && koFa < ANN_RIPROVA) return { fatto: false, perche: "presto" };
    return annTenta(host, { v: 1, id: a.id, via: true }, "");
  }
  const cambiato = !u || u.via || u.firma !== firma;
  if (forza) return !cambiato && fa < ANN_MIN ? { fatto: true, ts: u.ts } : annTenta(host, a, firma);
  if (orologio && fa < ANN_VIVA) return { fatto: false, perche: "presto" };
  // lo stesso annuncio, non riuscito da poco: si aspetta
  if (ko && t.firma === firma && koFa < ANN_RIPROVA) return { fatto: false, perche: "presto" };
  // qualcosa è cambiato da poco dopo l'ultimo: fra un momento (se il service worker c'è ancora; se no, al prossimo gesto)
  const daPoco = Math.min(fa, koFa);
  if (cambiato && daPoco < ANN_MIN) {
    clearTimeout(annTimer);
    annTimer = setTimeout(() => { annForse({ evento: true }).catch(() => {}); }, ANN_MIN - daPoco + 500);
    return { fatto: false, perche: "presto" };
  }
  if (!cambiato && fa < ANN_OGNI) return { fatto: false, perche: "presto" };
  // il giro dei 30 minuti (o un cambio senza evento): solo con il gestionale o la pagina della stazione aperti
  if (!evento && !aperta && !annStazione() && !(typeof psaGestionale === "function" && await psaGestionale())) return { fatto: false, perche: "niente aperto" };
  return annTenta(host, a, firma);
}
// La stazione usata davvero (stazione-sw.js: un foglio stampato, un giro della mappa; infermeria-sw.js: la Tabella che
// legge un paziente). Sul PC del medico niente: lì basta il gestionale aperto.
let annUsoTs = 0;
function annUso() {
  const ora = annOra();
  if (!annStazione() || annEta(annUsoTs, ora) < ANN_USO) return;
  annUsoTs = ora;
  annForse().catch(() => {});
}
// I gesti: una pagina del gestionale che si carica (ponteSveglia), la pagina della stazione o quella iPhone
// che chiedono il loro stato. Non risponde a niente: ascolta e basta (le risposte le danno ponte-sw.js e stazione-sw.js) —
// tranne a «Prova la rete» (ponte-prova.js, `registroProva`): l'annuncio, adesso, e com'è andato.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || typeof msg !== "object" || typeof msg.t !== "string") return;
  const pagina = !!sender && typeof sender.url === "string" && sender.url.startsWith(chrome.runtime.getURL(""));
  if (msg.t === "registroProva") {
    if (!pagina) return reply({ ok: false, why: "non da qui" }), undefined;
    annForse({ forza: true }).then((r) => reply({ ok: true, ...r }), () => reply({ ok: false }));
    return true;
  }
  if (msg.t === "ponteSveglia" && self.PSA_INFERMERIA !== true) annForse().catch(() => {});   // (la build Infermeria: le pagine del gestionale non svegliano niente)
  else if (pagina && (msg.t === "stazioneStato" || msg.t === "ponteStato")) annForse({ aperta: true }).catch(() => {});
});
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === "local" && ANN_CHIAVI.some((k) => k in ch)) annForse({ evento: true }).catch(() => {});
});
chrome.runtime.onInstalled?.addListener(() => { annForse({ evento: true }).catch(() => {}); });
// la stazione dell'infermeria: all'avvio di Chrome (il giro dei 30 minuti), e alla sveglia dell'aggiornamento che c'è già
// (il segno di vita: solo se l'ultimo annuncio riuscito è di più di 12 ore fa)
if (annStazione()) {
  chrome.runtime.onStartup?.addListener(() => { annForse().catch(() => {}); });
  chrome.alarms?.onAlarm.addListener((x) => { if (x && x.name === ANN_SVEGLIA) annForse({ orologio: true }).catch(() => {}); });
}
