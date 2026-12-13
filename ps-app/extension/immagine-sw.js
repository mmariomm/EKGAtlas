/*
 * «Vedi» sul telefono: la PRIMA immagine di uno studio radiologico, copiata
 * dallo schermo del PC (la scelta del medico, «Copiare lo schermo»). Nel service
 * worker, dopo ponte-sw.js (importScripts in bg.js): vede pt, ponteSuScheda,
 * ponteArgomenti, ponteNota, PONTE_PDF_PEZZO, ponteMisura…
 *
 * Il giro, una volta per tocco (il numero `rq` del telefono, i 30 secondi di una ristampa):
 *  1. il telefono non sa l'indirizzo né il numero dello studio: ha un GETTONE
 *     (ponteImmTok: SHA-256 di un sale nuovo per sessione, l'episodio e lo studio;
 *     16 caratteri) che il PC dà con gli esiti (ponteOffriImmagini) e che il
 *     telefono rimanda con l'episodio;
 *  2. una scheda del gestionale rilegge la pagina di QUEL paziente (come la
 *     ristampa: 75-ponte.js, ponteImmagine) e dà le sue fotocamere
 *     (immaginiModel: il link della pagina, mai costruito, mai ritoccato); qui si
 *     cerca quella del gettone;
 *  3. quel link, così com'è, in una finestra sua (chrome.windows.create), SENZA
 *     fuoco e per metà FUORI dallo schermo: sotto il bordo basso della finestra
 *     dove il medico lavora (chrome.windows.getLastFocused: niente permessi nuovi).
 *     Del tutto fuori non si può: Chrome rifiuta una finestra che non sta per
 *     almeno metà su uno schermo (WindowBoundsIntersectDisplays, windows_api.cc).
 *     Se rifiuta anche così, dove la mette lui; se la sposta, va bene lo stesso
 *     (il registro lo dice). Davanti da subito solo se dal telefono ha chiesto
 *     «Riprova mostrando la finestra sul PC» (`davanti`). Il numero della
 *     finestra in storage.session;
 *  3b. una finestra dietro le altre Chrome la crede nascosta: niente
 *     requestAnimationFrame, la pagina «hidden», e il visualizzatore si ferma al
 *     primo pezzo. Nella scheda di QUELLA finestra soltanto (il numero della
 *     scheda che windows.create ci ha dato, e la sua finestra che è la nostra),
 *     appena è sulla pagina del visualizzatore, nel mondo della pagina
 *     (world MAIN, injectImmediately) una protesi dei tempi (ponteImmProtesi): un
 *     requestAnimationFrame che non scatta in 50 ms parte da un setTimeout (una
 *     volta), la pagina si dice visibile e col fuoco. Nient'altro: niente letto,
 *     niente chiesto al visualizzatore;
 *  4. la sua scheda deve arrivare sulla pagina del visualizzatore
 *     (PONTE_IMM_HOST, che è nel manifest, e PONTE_IMM_PAGINA) entro
 *     PONTE_IMM_TEMPI.arrivo: altrove, o tardi, ci si ferma; lo studio che il
 *     visualizzatore dice (accessionNumber nel suo indirizzo) dev'essere uno solo
 *     e non cambiare fino alla copia; se è uguale al REFERTO_ID del link per ora
 *     si annota soltanto (segnaErrore «immagine studio»: uguale/diverso/manca e
 *     le lunghezze, mai i valori);
 *  5. dentro la pagina (chrome.scripting.executeScript, solo in quella scheda:
 *     ponteImmLeggi) si guardano i <canvas> visibili grandi almeno la metà del più
 *     grande, copiati in un canvas nostro — mai getContext sul loro —, e si sceglie
 *     quello col disegno più esteso: non vuoto, non uniforme, INTERO (non «a
 *     pezzo», PONTE_IMM_PEZZO) e FERMO da almeno PONTE_IMM_TEMPI.fermo (la stessa
 *     impronta a ogni sguardo: in una finestra che Chrome crede nascosta i timer
 *     del visualizzatore battono al più una volta al secondo, e un disegno a bande
 *     si ferma un secondo fra una banda e l'altra). Poi JPEG ritagliato al disegno
 *     (via i bordi neri, con un margine), 0,85, lato lungo al più 1600 px — solo
 *     se il ritaglio è una lastra (PONTE_IMM_LASTRA: non oltre 5:1, lato corto da
 *     200 px, non quasi nera, non tutta di un tono); se no si guarda ancora.
 *     Un canvas che non si lascia leggere è un errore, non un altro giro;
 *  5b. la RISERVA: se fuori schermo non è venuta una lastra entro
 *     PONTE_IMM_TEMPI.primo (a pezzo, non una lastra, vuota, niente disegno), la
 *     stessa finestra va DAVANTI, in mezzo alla finestra del medico, per al più
 *     PONTE_IMM_TEMPI.attimo; il telefono dice «Riprovo mostrando la finestra sul
 *     PC…». Poi la finestra si chiude e il fuoco torna alla finestra e alla scheda
 *     dov'era il medico (ricordate prima di aprire). Niente lastra nemmeno così:
 *     «La lastra non si è lasciata copiare», e `dati.pezzo` (sul telefono resta
 *     «Riprova mostrando la finestra sul PC»). Una riga nel registro per ogni
 *     «Vedi» (ponteImmRegistra: il Registro del ponte e il registro.txt delle
 *     registrazioni): l'esito, la strada (fuori schermo / dietro / davanti),
 *     dove e quanto grande era la finestra, e i numeri del disegno — mai nome,
 *     studio o indirizzo;
 *  6. la finestra si chiude SEMPRE (finally), anche su un errore, a sessione
 *     chiusa (ponteImmFerma, da ponteFine) e, dopo un riavvio del service worker,
 *     quella rimasta (ponteImmAvvio);
 *  7. il JPEG resta solo nella memoria di questa sessione (s.immFoto) e il
 *     telefono lo prende a pezzi (immaginePezzo) come un referto PDF, dentro la
 *     stessa sessione cifrata.
 * Nessuna richiesta del PC al visualizzatore o alle sue API, nessun permesso
 * nuovo (scripting e l'host del visualizzatore ci sono già), niente
 * captureVisibleTab. Nel registro: «immagine mandata al telefono» o il perché —
 * mai il nome, il numero dello studio o l'indirizzo.
 */
const PONTE_IMM_HOST = "mmeviewer.multimedica.root.lan";   // il visualizzatore (nel manifest: host_permissions)
const PONTE_IMM_PAGINA = "/e4cure/eviewer/viewer";          // la sua pagina, dove disegna lo studio
const PONTE_IMM_FINESTRA = "ponte.immagine.finestra";       // storage.session: { win, ts } — solo il numero della finestra
// `primo`: fino a quando (dall'inizio) si prova con la finestra fuori schermo; `attimo`: quanto resta davanti la
// riserva; `max`: il tetto con la finestra davanti chiesta dal telefono; `fermo`: quanto il disegno dev'essere
// fermo prima di copiarlo; `guarda`: fra uno sguardo e l'altro.
// `vivo`: ogni quanto, durante l'attesa, il telefono riceve un segno di vita col passo di adesso (3.95.4).
// `quiete`: prima di portare davanti la finestra della riserva, tanto senza un tocco nel gestionale (al più `quieteMax`).
const PONTE_IMM_TEMPI = { arrivo: 15e3, primo: 22e3, attimo: 7e3, max: 40e3, fermo: 1500, guarda: 500, onda: 400, raf: 50, vivo: 2000, quiete: 5e3, quieteMax: 45e3 };
const PONTE_IMM_BYTE = 3 * 1024 * 1024;   // il JPEG al più tanto: oltre, «Immagine troppo grande»
const PONTE_IMM_LATO = 1600;              // il lato lungo, in pixel, al più
const PONTE_IMM_QUALITA = 0.85;
// (3.98.2) Il peso: un'anteprima («Non per la diagnosi») sta sotto 1,5 MB. Il JPEG si fa a 0,85; se pesa di più, di
// nuovo a 0,72 e poi a 0,6 (stesse misure); sopra PONTE_IMM_BYTE comunque no. Sempre JPEG baseline (il codificatore
// di Chrome non ne fa altri): ogni iPhone lo apre.
const PONTE_IMM_PESO = 1.5 * 1024 * 1024;
const PONTE_IMM_QUALITA_POI = [0.72, 0.6];
const PONTE_IMM_TIENI = 90e3;             // l'immagine aspetta i pezzi del telefono al più tanto (in memoria)
const PONTE_IMM_FINESTRA_MISURE = { width: 1400, height: 950 };
// «A pezzo»: il riquadro del disegno (le colonne e le righe dove almeno il 10% dei punti non è il fondo)
// sotto questa parte del canvas in larghezza E in altezza. Una lastra intera, adattata alla finestra, la
// riempie in almeno una direzione (~90–100%: un torace verticale in un canvas orizzontale è ~100% in altezza
// e ~50% in larghezza); un primo pezzo (una tessera, un rettangolo in un angolo) è piccolo in tutte e due.
// 55%: sopra il 50% di una lastra in un pannello diviso a metà, sotto il 60–80% di una lastra con un bordo largo.
const PONTE_IMM_PEZZO = 0.55;
// Non è una lastra, quello che si sta per mandare (il ritaglio, prima del JPEG): proporzioni oltre 5:1 (una
// striscia: una barra degli strumenti, un canvas secondario, una riga sola disegnata), il lato corto sotto
// 200 px del canvas, una luminanza media sotto 20 su 255 (quasi tutta nera), o uno scarto sotto 8 (tutta di
// un tono). Una lastra adattata alla finestra è ~1:1–1:2, centinaia di pixel, grigia e piena di toni. Dal PC
// vero (3.95.1) arrivava una striscia nera di 22:1 «riuscita»: con la finestra dietro (coperta) Chrome su
// Windows la tratta da nascosta e il visualizzatore non dimensiona né disegna la sua vista.
const PONTE_IMM_LASTRA = { rapporto: 5, lato: 200, nera: 20, uniforme: 8 };
// Le stesse proporzioni, sulle misure (w, h) di un JPEG già fatto: una copia tenuta che non le rispetta non si serve.
const ponteImmNonLastra = (w, h) => !(w > 0 && h > 0) ? false
  : Math.max(w, h) > PONTE_IMM_LASTRA.rapporto * Math.min(w, h);
// Le copie già fatte (la scelta del medico: una radiografia vista una volta si rivede subito): in
// storage.session — la memoria del browser, mai il disco; se ne va chiudendo Chrome —, per episodio e
// studio, al più 6 e 4 MB in tutto, ognuna 2 ore. Si serve una copia solo dopo aver riletto la pagina di
// QUEL paziente e trovato lo studio del gettone (come sempre); «Ricopia» (`nuova`) la rifà. Mai una copia
// fatta da sola. «Dimentica i dati…» e il logout le tolgono (ponteImmDimentica). Una scrittura rifiutata
// (memoria piena): niente copia, e il giro di sempre la prossima volta.
const PONTE_IMM_COPIE = "ponte.imm.copie";   // storage.session: { "<ep>|<studio>": { b, size, w, h, ts } }
const PONTE_IMM_COPIE_MAX = { n: 6, byte: 4 * 1024 * 1024, ms: 2 * 3600e3 };
let ponteImmFilaCopie = Promise.resolve();
const ponteImmCopieCambia = (fn) => (ponteImmFilaCopie = ponteImmFilaCopie.then(fn, fn));
const ponteImmChiaveCopia = (ep, id) => `${ep}|${id}`;
// quelle ancora buone: non scadute, dalla più nuova, dentro il tetto (numero e byte)
function ponteImmCopieVive(m, ora = ponteOra()) {
  const l = Object.entries(m && typeof m === "object" ? m : {})
    .filter(([, x]) => x && typeof x.b === "string" && Number.isFinite(x.ts) && ora - x.ts >= 0 && ora - x.ts < PONTE_IMM_COPIE_MAX.ms)
    .sort((a, b) => b[1].ts - a[1].ts);
  const out = {};
  let byte = 0, n = 0;
  for (const [k, x] of l) {
    if (n >= PONTE_IMM_COPIE_MAX.n || byte + (x.size || 0) > PONTE_IMM_COPIE_MAX.byte) continue;
    out[k] = x; byte += x.size || 0; n++;
  }
  return out;
}
async function ponteImmCopiaLeggi(ep, id) {
  const m = (await chrome.storage.session.get(PONTE_IMM_COPIE).catch(() => ({})))[PONTE_IMM_COPIE];
  const x = ponteImmCopieVive(m)[ponteImmChiaveCopia(ep, id)];
  // (3.95.3: una striscia tenuta prima di questo controllo non si serve più: si ricopia)
  // (3.98.2: e nemmeno una copia che non è un JPEG intero delle misure che dice, o col lato corto sotto 200 px)
  if (!(x && /^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(x.b) && ponteMisura(x.b) === x.size && x.size <= PONTE_IMM_BYTE && !ponteImmNonLastra(x.w, x.h))) return null;
  const t = ponteImmTesta(x.b);
  return t.ok && t.w === x.w && t.h === x.h && Math.min(t.w, t.h) >= PONTE_IMM_LASTRA.lato ? x : null;
}
// (3.98.2) Il JPEG che sta per partire, guardato dentro: comincia come un JPEG (FF D8 FF), finisce come un JPEG
// (FF D9), e il suo SOF dice le misure. { ok, w, h, sof: "baseline" | "progressivo" | "altro" } o { ok: false, perche }.
// Il telefono rifà gli stessi controlli su quello che ricompone, e li confronta con `w`, `h`, `tipo`, `size`.
function ponteImmTesta(b) {
  try {
    if (typeof b !== "string" || b.length < 8 || b.length % 4) return { ok: false, perche: "base64" };
    const bin = (s) => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
    const u = bin(b.slice(0, 65536)), coda = bin(b.slice(-8));
    if (!(u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff)) return { ok: false, perche: "non è un JPEG" };
    if (!(coda[coda.length - 2] === 0xff && coda[coda.length - 1] === 0xd9)) return { ok: false, perche: "JPEG tronco" };
    for (let i = 2; i + 9 < u.length;) {
      if (u[i] !== 0xff) return { ok: false, perche: "JPEG storto" };
      const m = u[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        const h = (u[i + 5] << 8) | u[i + 6], w = (u[i + 7] << 8) | u[i + 8];
        if (!(w > 0 && h > 0)) return { ok: false, perche: "JPEG senza misure" };
        return { ok: true, w, h, sof: m === 0xc0 || m === 0xc1 ? "baseline" : m === 0xc2 ? "progressivo" : "altro" };
      }
      i += 2 + ((u[i + 2] << 8) | u[i + 3]);
    }
    return { ok: false, perche: "JPEG senza misure" };
  } catch { return { ok: false, perche: "base64" }; }
}
function ponteImmCopiaTieni(ep, id, x) {
  return ponteImmCopieCambia(async () => {
    const m = (await chrome.storage.session.get(PONTE_IMM_COPIE).catch(() => ({})))[PONTE_IMM_COPIE];
    const v = ponteImmCopieVive({ ...(m || {}), [ponteImmChiaveCopia(ep, id)]: x });
    try { await chrome.storage.session.set({ [PONTE_IMM_COPIE]: v }); return v[ponteImmChiaveCopia(ep, id)] === x; }
    catch { await chrome.storage.session.remove(PONTE_IMM_COPIE).catch(() => {}); return false; }   // (piena: niente copie, il giro di sempre)
  });
}
// «Dimentica i dati…» e il logout: via tutte
function ponteImmDimentica() {
  return ponteImmCopieCambia(() => chrome.storage.session.remove(PONTE_IMM_COPIE).catch(() => {}));
}
const PONTE_IMM_FRASI = {
  link: "Sulla pagina del paziente non c'è più il link alle immagini",
  aperto: "Il visualizzatore non si è aperto",
  grande: "Immagine troppo grande",
  chiusa: "La finestra del visualizzatore si è chiusa sul PC",
  letta: "Il visualizzatore non lascia copiare l'immagine",
  fine: "Sessione chiusa: immagine non mandata",
  gettone: "Immagine non disponibile: riapri gli esiti",
  cambiato: "Il visualizzatore ha cambiato studio: immagine non mandata",
  chi: "Non so quale studio ha aperto il visualizzatore: immagine non mandata",
  lastra: "La lastra non si è lasciata copiare",
  storta: "L'immagine copiata sul PC non è venuta bene: riprova",
};
const ponteImmSoloStazione = () => typeof self !== "undefined" && self.PSA_SOLO_STAZIONE === true;
// l'host del visualizzatore è fra quelli del manifest (la build della stazione non ne ha: lì «Vedi» non c'è)
function ponteImmPermesso() {
  try {
    const h = chrome.runtime.getManifest().host_permissions || [];
    return h.some((x) => x === `http://${PONTE_IMM_HOST}/*` || x === `https://${PONTE_IMM_HOST}/*`);
  } catch { return false; }
}
// il rinvio del gestionale (il link della fotocamera) e la pagina del visualizzatore
function ponteImmRinvio(u) {
  try { const x = new URL(u); return sulGestionale(u) && /\/Sa4ViewerExtRedirect\.do$/.test(x.pathname); } catch { return false; }
}
function ponteImmVisore(u) {
  try { const x = new URL(u); return (x.protocol === "http:" || x.protocol === "https:") && x.hostname === PONTE_IMM_HOST && x.pathname === PONTE_IMM_PAGINA; } catch { return false; }
}
// Lo studio che il visualizzatore dice di aver aperto: gli accessionNumber del suo indirizzo (di solito uno).
// Se c'è, dev'essere uno solo e non deve CAMBIARE fra l'arrivo, gli sguardi e la copia (un visualizzatore
// che passa a un altro studio a metà: niente). Che sia uguale al REFERTO_ID della fotocamera non lo si sa
// ancora (le pagine di prova non lo dicono): per ora lo si annota soltanto, una volta per lettura, coi soli
// numeri delle lunghezze (ponteImmAnnotaStudio) — mai i valori.
function ponteImmStudi(u) {
  try { return new URL(u).searchParams.getAll("accessionNumber"); } catch { return []; }
}
function ponteImmAnnotaStudio(viewer, referto) {
  const esito = !viewer ? "manca" : viewer === referto ? "uguale" : "diverso";
  if (typeof segnaErrore === "function") segnaErrore("immagine studio", { esito, lungViewer: String(viewer || "").length, lungReferto: String(referto || "").length });
}

// ------------------------------------------------------------ i gettoni
async function ponteImmTok(s, ep, id) {
  if (!s.immSale) s.immSale = PonteCripto.b64u(PonteCripto.casuale(16));
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`imm|${s.immSale}|${ep}|${id}`));
  return PonteCripto.b64u(new Uint8Array(h).subarray(0, 12));
}
// Gli esiti per il telefono: al posto del numero dello studio, il suo gettone.
async function ponteOffriImmagini(s, r, ep) {
  const l = r && r.dati && Array.isArray(r.dati.immagini) ? r.dati.immagini : [];
  if (r && r.dati) delete r.dati.immagini;
  if (!r || !r.ok || !ep || ponteImmSoloStazione() || !ponteImmPermesso()) return r;
  const out = [];
  s.immTok = s.immTok || new Set();
  for (const x of l.slice(0, 12)) {
    if (!x || typeof x.id !== "string" || !x.id) continue;
    const tok = await ponteImmTok(s, ep, x.id);
    s.immTok.add(tok);
    // (`passi`: questo PC dice al telefono a che punto è, e batte un segno di vita: il telefono può dire «il PC non risponde»)
    out.push({ tok, passi: 1, titolo: corto(x.label, 80), quando: corto(x.when, 20),
      ...(typeof x.ref === "string" && x.ref ? { ref: corto(x.ref, 80) } : {}), ...(x.attesa ? { attesa: 1 } : {}) });
  }
  while (s.immTok.size > 100) s.immTok.delete(s.immTok.values().next().value);
  if (out.length) { r.dati.immagini = out; ponteSessioneSalva().catch(() => {}); }
  return r;
}

// ------------------------------------------------------------ la finestra
let ponteImmLavoro = null;   // quello in corso: { s, win, fermo, inizio } — uno alla volta
const ponteImmOnde = new Map();   // scheda → chi aspetta un suo cambio (tabs.onUpdated)
chrome.tabs.onUpdated.addListener((id) => { const f = ponteImmOnde.get(id); if (f) f(); });
function ponteImmOnda(tab, ms) {
  return new Promise((ok) => {
    const fine = () => { clearTimeout(t); if (ponteImmOnde.get(tab) === fine) ponteImmOnde.delete(tab); ok(); };
    const t = setTimeout(fine, ms);
    ponteImmOnde.set(tab, fine);
  });
}
async function ponteImmChiudi(win) {
  if (win != null) await chrome.windows.remove(win).catch(() => {});
  await chrome.storage.session.remove(PONTE_IMM_FINESTRA).catch(() => {});
}
// Il service worker ripartito: una finestra rimasta da quello di prima si chiude (prima di aprirne un'altra).
const ponteImmAvvio = (async () => {
  const x = (await chrome.storage.session.get(PONTE_IMM_FINESTRA).catch(() => ({})))[PONTE_IMM_FINESTRA];
  if (x) await ponteImmChiudi(Number.isSafeInteger(x.win) ? x.win : null);
})().catch(() => {});
// La sessione col telefono finisce (ponteFine, anche da «Dimentica i dati…»): quello in corso si ferma e la sua finestra si chiude.
async function ponteImmFerma() {
  const l = ponteImmLavoro;
  if (!l) return;
  l.fermo = true;
  if (l.win != null) await ponteImmChiudi(l.win);
}

// Dentro la pagina del visualizzatore (executeScript: questa funzione va da sola,
// senza niente di qui intorno). Uno sguardo: { via } non è la pagina del
// visualizzatore; { altro } il visualizzatore dice (accessionNumber) più di uno studio, o
// uno diverso da `acc` (quello fissato all'arrivo); ogni sguardo riporta il suo (`acc`);
// { niente } nessun canvas visibile; { vuota } c'è ma è vuoto o tutto uguale;
// { firma } disegnato. Con `prendi` (la firma di prima): se è ancora quella, il JPEG
// ({ jpeg, w, h }); se no { cambiata }. { errore } un canvas che non si lascia leggere
// (sporcato da un'altra origine, o altro); { grande } oltre `byte`.
// Il canvas della pagina non si tocca mai con getContext: preso per primo, un
// contesto «2d» ruberebbe il canvas al visualizzatore che non l'ha ancora preparato
// (WebGL), e il disegno non arriverebbe mai. Lo si copia (drawImage) in un canvas
// nostro e si guarda quello: vale per un canvas 2d e per uno WebGL che tiene il
// disegno; uno WebGL che non lo tiene viene vuoto, e vuoto non si manda.
// Fra i canvas visibili grandi almeno la metà del più grande (al più 4): quello col
// disegno più esteso (uno strato trasparente sopra l'immagine non la nasconde, un
// pannello col solo primo pezzo non passa davanti a quello intero; la striscia delle
// miniature non passa mai). Ogni sguardo dice anche `pezzo` (il disegno è piccolo in
// tutte e due le direzioni: PONTE_IMM_PEZZO, passato come `o.pezzo`) e `d`, soli
// numeri per il registro: quanti canvas, le misure dei primi 3 (canvas e schermo),
// quale scelto (1, 2…), quanta parte ne copre il disegno (% in larghezza e altezza).
// La copia (`prendi`) è ritagliata al riquadro del disegno, con un margine del 2%.
async function ponteImmLeggi(o) {
  const no = (e) => ({ errore: e && e.name === "SecurityError" ? "sporca" : "illeggibile" });
  try {
    if (location.hostname !== o.host || location.pathname !== o.pagina) return { via: true };
    const acc = new URLSearchParams(location.search).getAll("accessionNumber");
    if (acc.length > 1 || (o.acc && acc.length === 1 && acc[0] !== o.acc)) return { altro: true };
    const studio = acc[0] || "";
    const vis = [];
    for (const el of document.querySelectorAll("canvas")) {
      const r = el.getBoundingClientRect(), st = getComputedStyle(el);
      if (r.width < 1 || r.height < 1 || st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) continue;
      if (el.width < 64 || el.height < 64) continue;   // (non una miniatura)
      vis.push({ el, area: r.width * r.height, rw: r.width, rh: r.height });
    }
    if (!vis.length) return { niente: true };
    vis.sort((a, b) => b.area - a.area);
    const n0 = (x) => Math.max(0, Math.min(99999, Math.round(Number(x) || 0)));
    const d = { n: vis.length, m: vis.slice(0, 3).map((v) => [n0(v.el.width), n0(v.el.height), n0(v.rw), n0(v.rh)]), s: 0, cx: 0, cy: 0 };
    // uno sguardo: la copia (al più 512 px di lato) e la sua impronta; ~40 000 punti, ognuno nel suo colore a
    // grana grossa (trasparente: uno solo) — vuoto o uniforme se un colore ne ha più del 99%
    const guarda = (el) => {
      const W = el.width, H = el.height, k = Math.min(1, 512 / Math.max(W, H));
      const w = Math.max(1, Math.round(W * k)), hh = Math.max(1, Math.round(H * k));
      const t = document.createElement("canvas");
      t.width = w; t.height = hh;
      const tg = t.getContext("2d");
      tg.drawImage(el, 0, 0, w, hh);
      const px = tg.getImageData(0, 0, w, hh).data;
      const passo = Math.max(1, Math.floor(Math.sqrt(w * hh / 40000)));
      const nx = Math.ceil(w / passo), ny = Math.ceil(hh / passo), cls = new Int32Array(nx * ny);
      const conta = new Map();
      let h = 2166136261, n = 0, piu = 0, fondo = 0;
      for (let y = 0, j = 0; y < hh; y += passo, j++) {
        for (let x = 0, q0 = 0; x < w; x += passo, q0++) {
          const i = (y * w + x) * 4;
          n++;
          const k0 = px[i + 3] < 8 ? -1 : ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
          cls[j * nx + q0] = k0;
          const v = (conta.get(k0) || 0) + 1;
          conta.set(k0, v);
          if (v > piu) { piu = v; fondo = k0; }
          for (let q = 0; q < 4; q++) h = Math.imul(h ^ px[i + q], 16777619);
        }
      }
      if (piu > n * 0.99) return null;
      // il riquadro del disegno: le colonne (e le righe) dove almeno il 10% dei punti non è il fondo (il
      // colore che ha più punti) — una scritta in un angolo non basta a farne una colonna «disegnata»
      const col = new Int32Array(nx), riga = new Int32Array(ny);
      for (let j = 0; j < ny; j++) for (let q = 0; q < nx; q++) if (cls[j * nx + q] !== fondo) { col[q]++; riga[j]++; }
      const estremi = (a, lung, tot) => {
        let i0 = -1, i1 = -1;
        for (let i = 0; i < a.length; i++) if (a[i] >= tot * 0.1) { if (i0 < 0) i0 = i; i1 = i; }
        return i0 < 0 ? [0, 0] : [Math.min(1, i0 * passo / lung), Math.min(1, (i1 + 1) * passo / lung)];
      };
      const [x0, x1] = estremi(col, w, ny), [y0, y1] = estremi(riga, hh, nx);
      return { firma: `${W}x${H}:${(h >>> 0).toString(36)}`, bx: [x0, y0, x1, y1], fx: x1 - x0, fy: y1 - y0 };
    };
    let c = null, g = null, scelto = 0;
    for (let i = 0; i < vis.length && i < 4; i++) {
      const v = vis[i];
      if (v.area * 2 < vis[0].area) break;
      let f;
      try { f = guarda(v.el); } catch (e) { return no(e); }
      if (f && (!g || f.fx * f.fy > g.fx * g.fy)) { c = v.el; g = f; scelto = i + 1; }
    }
    if (!c) return { vuota: true, acc: studio, d };
    Object.assign(d, { s: scelto, cx: n0(g.fx * 100), cy: n0(g.fy * 100) });
    const pezzo = g.fx < o.pezzo && g.fy < o.pezzo, firma = g.firma;
    const W = c.width, H = c.height;
    if (!o.prendi) return { firma, acc: studio, d, ...(pezzo ? { pezzo: true } : {}) };
    if (o.prendi !== firma) return { cambiata: true, firma, d };
    if (pezzo) return { pezzo: true, firma, d };
    // ritagliata al disegno (via i bordi neri), con un margine del 2%; il lato lungo al più o.lato
    const sx = Math.max(0, Math.floor((g.bx[0] - 0.02) * W)), sy = Math.max(0, Math.floor((g.bx[1] - 0.02) * H));
    const sw = Math.max(1, Math.min(W, Math.ceil((g.bx[2] + 0.02) * W)) - sx), sh = Math.max(1, Math.min(H, Math.ceil((g.bx[3] + 0.02) * H)) - sy);
    const k = Math.min(1, o.lato / Math.max(sw, sh)), w = Math.max(1, Math.round(sw * k)), hh = Math.max(1, Math.round(sh * k));
    const t = document.createElement("canvas");
    t.width = w; t.height = hh;
    const tg = t.getContext("2d");
    tg.fillStyle = "#000"; tg.fillRect(0, 0, w, hh);
    tg.drawImage(c, sx, sy, sw, sh, 0, 0, w, hh);
    // è una lastra? le proporzioni e il lato corto del ritaglio, poi i toni di quello che si manderebbe
    const L = o.lastra, rit = { rw: sw, rh: sh };
    if (Math.max(sw, sh) > L.rapporto * Math.min(sw, sh)) return { scarta: "proporzioni", firma, d, ...rit };
    if (Math.min(sw, sh) < L.lato) return { scarta: "piccola", firma, d, ...rit };
    let fx;
    try { fx = tg.getImageData(0, 0, w, hh).data; } catch (e) { return no(e); }
    const pz = Math.max(1, Math.floor(Math.sqrt(w * hh / 40000)));
    let somma = 0, quad = 0, nn = 0;
    for (let y = 0; y < hh; y += pz) for (let x = 0; x < w; x += pz) {
      const i = (y * w + x) * 4, lu = 0.299 * fx[i] + 0.587 * fx[i + 1] + 0.114 * fx[i + 2];
      somma += lu; quad += lu * lu; nn++;
    }
    const media = somma / nn, scarto = Math.sqrt(Math.max(0, quad / nn - media * media));
    if (media < L.nera) return { scarta: "nera", firma, d, ...rit };
    if (scarto < L.uniforme) return { scarta: "uniforme", firma, d, ...rit };
    // JPEG a o.qualita; più pesante di o.peso: di nuovo, più leggero (o.poi), finché sta sotto
    let blob = null, q = 0;
    for (const qq of [o.qualita, ...(Array.isArray(o.poi) ? o.poi : [])]) {
      try { blob = await new Promise((ok, ko) => { try { t.toBlob(ok, "image/jpeg", qq); } catch (e) { ko(e); } }); } catch (e) { return no(e); }
      if (!blob) return no(null);
      q = qq;
      if (!(o.peso > 0) || blob.size <= o.peso) break;
    }
    if (blob.size > o.byte) return { grande: true };
    const u = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    // (per il registro: la qualità usata e i numeri della guardia — la luce media e lo scarto, 0–255)
    return { jpeg: btoa(s), w, h: hh, firma, d, q, luce: Math.round(media), scarto: Math.round(scarto), ...rit };
  } catch (e) { return no(e); }
}
// La protesi dei tempi, nel mondo della pagina del visualizzatore (executeScript, world MAIN: questa
// funzione va da sola). Una volta per documento (il segno sta in un Symbol della finestra); ogni chiamata
// dice { messa, nuova, n }: `n` i richiami di requestAnimationFrame partiti dal setTimeout — se il numero
// cresce, il rAF vero non scattava (la finestra creduta nascosta). Non legge e non cambia niente della
// pagina: solo i tempi del browser e quello che la pagina sa di essere vista.
function ponteImmProtesi(o) {
  try {
    const K = Symbol.for("psassist.protesi.tempi");
    if (window[K]) return { messa: true, nuova: false, n: window[K].n() };
    const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
    const st = window.setTimeout.bind(window), ct = window.clearTimeout.bind(window);
    const attesi = new Map();
    let id = 0, daTimeout = 0;
    window.requestAnimationFrame = function (cb) {
      const mio = ++id;
      let fatto = false, r = 0, t = 0;
      const vai = (ts, dalTimeout) => {
        if (fatto) return;
        fatto = true; attesi.delete(mio); caf(r); ct(t);
        if (dalTimeout) daTimeout++;
        cb(ts);
      };
      r = raf((ts) => vai(ts, false));
      t = st(() => vai(performance.now(), true), o.ms);
      attesi.set(mio, () => { fatto = true; caf(r); ct(t); });
      return mio;
    };
    window.cancelAnimationFrame = function (x) { const f = attesi.get(x); if (f) { attesi.delete(x); f(); } };
    Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => "visible" });
    Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: () => false });
    Document.prototype.hasFocus = function () { return true; };
    // nessun «visibilitychange» (verso «hidden»: la pagina si dice sempre visibile)
    window.addEventListener("visibilitychange", (e) => e.stopImmediatePropagation(), true);
    Object.defineProperty(window, K, { value: { n: () => daTimeout } });
    return { messa: true, nuova: true, n: 0 };
  } catch { return { messa: false, nuova: false, n: 0 }; }
}
// La protesi, solo nella scheda della NOSTRA finestra (il numero dato da windows.create, e la sua finestra
// dev'essere la nostra) e solo sulla pagina del visualizzatore. { messa, n } o null.
async function ponteImmProtesiMetti(l, tab) {
  const t = await chrome.tabs.get(tab).catch(() => null);
  if (!t || l.win == null || t.windowId !== l.win || tab !== l.tab || !ponteImmVisore(t.url || "")) return null;
  try {
    const r = await chrome.scripting.executeScript({ target: { tabId: tab }, world: "MAIN", injectImmediately: true,
      func: ponteImmProtesi, args: [{ ms: PONTE_IMM_TEMPI.raf }] });
    const x = r && r[0] && r[0].result;
    if (!x || typeof x !== "object" || !x.messa) return null;
    l.protesi = true;
    l.raf = Math.max(Number(l.raf) || 0, Math.max(0, Math.round(Number(x.n) || 0)));
    return x;
  } catch { return null; }
}
async function ponteImmInietta(tab, opz) {
  try {
    const r = await chrome.scripting.executeScript({ target: { tabId: tab }, func: ponteImmLeggi,
      args: [{ host: PONTE_IMM_HOST, pagina: PONTE_IMM_PAGINA, acc: (ponteImmLavoro && ponteImmLavoro.vAcc) || "", pezzo: PONTE_IMM_PEZZO, lastra: PONTE_IMM_LASTRA, lato: PONTE_IMM_LATO, qualita: PONTE_IMM_QUALITA, poi: PONTE_IMM_QUALITA_POI, peso: PONTE_IMM_PESO, byte: PONTE_IMM_BYTE, prendi: "", ...opz }] });
    return r && r[0] && r[0].result && typeof r[0].result === "object" ? r[0].result : null;
  } catch { return null; }
}
// La scheda arriva sulla pagina del visualizzatore (passando dal rinvio del gestionale): sì, o perché no.
async function ponteImmArrivo(l, tab) {
  for (;;) {
    if (l.fermo) return { ok: false, errore: PONTE_IMM_FRASI.fine };
    const t = await chrome.tabs.get(tab).catch(() => null);
    if (!t) return { ok: false, errore: PONTE_IMM_FRASI.chiusa };
    const u = t.url || "";
    if (ponteImmVisore(u)) await ponteImmProtesiMetti(l, tab);   // (appena è lì, prima che disegni)
    if (t.status === "complete" && ponteImmVisore(u)) {
      // lo studio che dice: uno solo (o nessuno), fissato qui; uguale al REFERTO_ID o no, solo annotato
      const acc = ponteImmStudi(u);
      if (acc.length > 1) return { ok: false, errore: PONTE_IMM_FRASI.chi };
      l.vAcc = acc[0] || "";
      ponteImmAnnotaStudio(l.vAcc, l.acc);
      return { ok: true };
    }
    // finita su un'altra pagina (il login del gestionale, un errore, un altro sito): stop
    if (t.status === "complete" && u && !ponteImmVisore(u) && !ponteImmRinvio(u)) return { ok: false, errore: PONTE_IMM_FRASI.aperto };
    if (ponteOra() - l.inizio >= PONTE_IMM_TEMPI.arrivo) return { ok: false, errore: PONTE_IMM_FRASI.aperto };
    await ponteImmOnda(tab, PONTE_IMM_TEMPI.onda);
  }
}
// La riga di soli numeri per il registro (e per segnaErrore quando va male): quanti canvas, le misure dei
// primi 3 (canvas/schermo), quale scelto, quanto ne copre il disegno, la protesi e i richiami dal setTimeout, se la finestra era davanti (chiesto dal telefono),
// quanti sguardi, quanti millisecondi. Mai nome, studio o indirizzo: solo numeri, rifatti qui.
function ponteImmMisure(x) {
  const n = (v) => Math.max(0, Math.min(99999, Math.round(Number(v) || 0)));
  const d = x.d && typeof x.d === "object" ? x.d : {};
  const m = (Array.isArray(d.m) ? d.m : []).slice(0, 3).map((a) => (Array.isArray(a) ? `${n(a[0])}×${n(a[1])}/${n(a[2])}×${n(a[3])}` : "?"));
  const mot = ["nera", "uniforme", "proporzioni", "piccola"].includes(x.scarta) ? x.scarta : "";
  const rit = Array.isArray(x.rit) ? `${n(x.rit[0])}×${n(x.rit[1])}` : "";
  return { testo: `canvas ${n(d.n)}${m.length ? ` (${m.join(", ")})` : ""} · scelto ${n(d.s)} · disegno ${n(d.cx)}%×${n(d.cy)}%${rit ? ` · ritaglio ${rit}` : ""}${mot ? ` · non è una lastra: ${mot}` : ""} · protesi ${x.protesi ? 1 : 0} · rAF da timeout ${n(x.raf)} · davanti ${x.davanti ? 1 : 0} · sguardi ${n(x.sguardi)} · ${n(x.ms)} ms`,
    dati: { canvas: n(d.n), misure: m, scelto: n(d.s), largo: n(d.cx), alto: n(d.cy), ...(rit ? { ritaglio: rit } : {}), ...(mot ? { motivo: mot } : {}), protesi: x.protesi ? 1 : 0, raf: n(x.raf), davanti: x.davanti ? 1 : 0, sguardi: n(x.sguardi), ms: n(x.ms) } };
}
// Sulla pagina, fino a `entro`: si guarda finché il disegno c'è, è intero, è FERMO da PONTE_IMM_TEMPI.fermo e
// il ritaglio è una lastra. Allo scadere: { riserva: true, perche } — perché no: «a pezzo», nera, uniforme,
// proporzioni, piccola, vuota, nessun disegno. Gli sguardi e i numeri dell'ultimo in `conti`.
async function ponteImmGuarda(l, tab, entro, conti) {
  let prima = "", dal = 0, perche = "", vuoti = 0;
  for (;;) {
    if (l.fermo) return { ok: false, errore: PONTE_IMM_FRASI.fine };
    if (ponteOra() >= entro) return { ok: false, riserva: true, perche: perche || "nessun disegno" };
    await ponteImmProtesiMetti(l, tab);   // (una pagina ricaricata la riprende; e il conto dei richiami)
    const r = await ponteImmInietta(tab, {});
    conti.sguardi++;
    if (r && r.d) conti.d = r.d;
    if (!r) return { ok: false, errore: (await chrome.tabs.get(tab).catch(() => null)) ? PONTE_IMM_FRASI.aperto : PONTE_IMM_FRASI.chiusa };
    if (r.via) return { ok: false, errore: PONTE_IMM_FRASI.aperto };
    if (r.altro) return { ok: false, errore: PONTE_IMM_FRASI.cambiato };
    if (r.errore) return { ok: false, errore: PONTE_IMM_FRASI.letta };
    if (!l.vAcc && r.acc) l.vAcc = r.acc;   // (arrivato senza numero, e ora c'è: da qui non deve cambiare)
    vuoti = r.vuota ? vuoti + 1 : 0;
    if (!r.firma) { prima = ""; perche = vuoti >= 3 ? "vuota" : ""; }
    else {
      if (r.firma !== prima) { prima = r.firma; dal = ponteOra(); }
      if (r.pezzo) perche = "pezzo";
      // fermo da abbastanza, e intero: la copia (che ricontrolla l'impronta, e se è una lastra)
      else if (ponteOra() - dal >= PONTE_IMM_TEMPI.fermo) {
        const fase = l.fase;
        ponteImmPasso(l, "copio");
        const c = await ponteImmInietta(tab, { prendi: r.firma });
        if (!(c && c.jpeg)) ponteImmPasso(l, fase);
        if (c && c.d) conti.d = c.d;
        if (c && c.rw) conti.rit = [c.rw, c.rh];
        conti.scarta = (c && c.scarta) || "";
        if (c && c.jpeg) return { ok: true, b: c.jpeg, w: c.w, h: c.h, q: c.q, luce: c.luce, scarto: c.scarto };
        if (c && c.scarta) perche = c.scarta;
        else if (c && c.pezzo) perche = "pezzo";
        else if (c && c.cambiata) prima = "";
        else if (c && c.grande) return { ok: false, errore: PONTE_IMM_FRASI.grande };
        else if (!c || c.via) return { ok: false, errore: PONTE_IMM_FRASI.aperto };
        else if (c.altro) return { ok: false, errore: PONTE_IMM_FRASI.cambiato };
        else if (c.errore) return { ok: false, errore: PONTE_IMM_FRASI.letta };
      } else perche = perche === "pezzo" ? "" : perche;
    }
    await attendi(PONTE_IMM_TEMPI.guarda);
  }
}
// L'ultimo tocco al PC: un tasto o un clic nel gestionale (lo stesso «tocco» che ferma il dialogo di stampa e
// l'aggiornamento: psassist:tocco.v1 nella memoria del gestionale, letto da una sua scheda). 0 se non si sa
// (nessuna scheda che risponde): allora è quiete.
async function ponteImmUltimoTocco() {
  if (typeof SA4 === "undefined") return 0;
  const schede = await chrome.tabs.query({ url: SA4 + "/*" }).catch(() => []);
  for (const t of schede) {
    if (!t || t.discarded || t.status === "unloaded" || !Number.isSafeInteger(t.id)) continue;
    const r = await Promise.race([
      chrome.scripting.executeScript({ target: { tabId: t.id }, injectImmediately: true,
        func: () => { try { return Number(localStorage.getItem("psassist:tocco.v1")) || 0; } catch { return 0; } } }).catch(() => null),
      new Promise((ok) => setTimeout(() => ok(null), 2000)),
    ]);
    const tocco = r && r[0] && Number(r[0].result);
    if (Number.isFinite(tocco) && tocco > 0) return tocco;
  }
  return 0;
}
// Prima della riserva davanti: PONTE_IMM_TEMPI.quiete senza un tocco al PC (chi scrive nel gestionale non si vede
// rubare i tasti), al più quieteMax. Intanto si continua a guardare la finestra (dov'è: fuori schermo): se la lastra
// viene da sé, si copia e basta. { quiete: true, atteso } — si può andare davanti; { ok: true, … } la lastra; o
// { quiete: false, atteso } (nessuna quiete: decide il telefono); o un errore della lettura.
async function ponteImmAspettaQuiete(l, tab, conti) {
  const dal = ponteOra();
  let detto = false;
  for (;;) {
    if (l.fermo) return { ok: false, errore: PONTE_IMM_FRASI.fine };
    const tocco = await ponteImmUltimoTocco(), ora = ponteOra();
    if (!tocco || ora - tocco >= PONTE_IMM_TEMPI.quiete) return { quiete: true, atteso: ora - dal };
    if (ora - dal >= PONTE_IMM_TEMPI.quieteMax) return { quiete: false, atteso: ora - dal };
    if (!detto) { detto = true; ponteImmPasso(l, "quiete"); }   // (sul telefono: «Mostro la finestra sul PC appena nessuno lo usa…»)
    // intanto la finestra resta dov'è e si guarda: fino al prossimo controllo della quiete
    const f = await ponteImmGuarda(l, tab, Math.min(dal + PONTE_IMM_TEMPI.quieteMax, ponteOra() + Math.max(PONTE_IMM_TEMPI.guarda, PONTE_IMM_TEMPI.quiete - (ora - tocco))), conti);
    if (f.ok || !f.riserva) return f;
  }
}
// Dove lavora il medico: l'ultima finestra normale col fuoco, la sua scheda attiva e le sue misure (per metterci
// sotto la nostra, e per ridargli il fuoco dopo). Niente permessi nuovi: windows e tabs.query senza indirizzi.
async function ponteImmDove() {
  try {
    const w = await chrome.windows.getLastFocused({ windowTypes: ["normal"] });
    if (!w || !Number.isSafeInteger(w.id) || ![w.left, w.top, w.width, w.height].every(Number.isFinite)) return null;
    const t = (await chrome.tabs.query({ active: true, windowId: w.id }).catch(() => []))[0];
    return { win: w.id, tab: t && Number.isSafeInteger(t.id) ? t.id : null, b: { left: w.left, top: w.top, width: w.width, height: w.height } };
  } catch { return null; }
}
// Per metà sotto il bordo basso della finestra del medico, in orizzontale al suo centro (più di metà fuori Chrome
// non la lascia); e davanti, in mezzo a lei.
function ponteImmFuori(b) {
  const W = PONTE_IMM_FINESTRA_MISURE.width, H = PONTE_IMM_FINESTRA_MISURE.height;
  return { left: Math.round(b.left + Math.max(0, (b.width - W) / 2)), top: Math.round(b.top + b.height - H / 2) };
}
function ponteImmCentro(b) {
  const W = PONTE_IMM_FINESTRA_MISURE.width, H = PONTE_IMM_FINESTRA_MISURE.height;
  return { left: Math.round(b.left + Math.max(0, (b.width - W) / 2)), top: Math.round(b.top + Math.max(0, (b.height - H) / 2)) };
}
// Una riga nel Registro del ponte e, se una registrazione è in corso, nel registro.txt del suo zip (è nostra, e
// di soli numeri e parole fisse: niente nome, studio, indirizzo).
function ponteImmRegistra(riga) {
  // (come ponteNota, ma la riga è lunga: fino a 400 caratteri)
  pt.registro.push({ ts: ponteOra(), testo: corto(riga, 600) });
  if (pt.registro.length > 60) pt.registro.splice(0, pt.registro.length - 60);
  try {
    if (typeof regAccoda === "function" && typeof regCattura === "function" && typeof regPronto !== "undefined") {
      regPronto.then(() => { if (regCattura()) regAccoda("registro", { ts: Date.now(), scheda: "ponte-immagine", righe: [riga] }); }).catch(() => {});
    }
  } catch { /* il registratore non c'è: basta il Registro del ponte */ }
}
// «JPEG baseline 1100×835 · 212 KB»: quello che parte, in soli numeri (come la riga sotto l'immagine sul telefono)
function ponteImmFatti(x) {
  const n = (v) => Math.max(0, Math.min(99999, Math.round(Number(v) || 0)));
  const tipo = x.tipo === "image/png" ? "PNG" : "JPEG", sof = ["baseline", "progressivo"].includes(x.sof) ? ` ${x.sof}` : "";
  return `${tipo}${sof} ${n(x.w)}×${n(x.h)} · ${Math.max(1, Math.round((Number(x.size) || 0) / 1024))} KB`;
}
const ponteImmIntero = (v) => Math.max(-99999, Math.min(99999, Math.round(Number(v) || 0)));
// Il link della pagina, così com'è, in una finestra sua (fuori schermo, poi la riserva davanti); l'immagine, o
// perché no. La finestra si chiude sempre, e il fuoco torna dov'era se l'abbiamo preso.
async function ponteImmCopia(l, url, studio) {
  await ponteImmAvvio;
  l.acc = String(studio || "");
  const dove = await ponteImmDove(), conti = { d: null, sguardi: 0 }, dal = ponteOra();
  let pos = !l.davanti && dove ? ponteImmFuori(dove.b) : null, strada = l.davanti ? "davanti (chiesto)" : pos ? "fuori schermo" : "dietro", w;
  const crea = (p) => chrome.windows.create({ url, type: "popup", focused: !!l.davanti, ...PONTE_IMM_FINESTRA_MISURE, ...(p || {}) });
  try { w = await crea(pos); }
  catch {
    if (!pos) return { ok: false, errore: PONTE_IMM_FRASI.aperto };
    pos = null; strada = "dietro (fuori schermo rifiutata)";   // (Chrome non l'ha voluta lì: dove la mette lui)
    try { w = await crea(null); } catch { return { ok: false, errore: PONTE_IMM_FRASI.aperto }; }
  }
  l.win = w && Number.isSafeInteger(w.id) ? w.id : null;
  l.tab = w && w.tabs && w.tabs[0] && Number.isSafeInteger(w.tabs[0].id) ? w.tabs[0].id : null;
  ponteImmPasso(l, "carica");   // (sul telefono: «Il visualizzatore carica lo studio…»)
  let f = { ok: false, errore: PONTE_IMM_FRASI.aperto }, posto = null;
  try {
    if (l.win == null) return f;
    await chrome.storage.session.set({ [PONTE_IMM_FINESTRA]: { win: l.win, ts: ponteOra() } }).catch(() => {});
    const tab = l.tab;
    if (tab == null) return f;
    const g = await chrome.windows.get(l.win).catch(() => null);
    if (g) posto = { left: g.left, top: g.top, width: g.width, height: g.height, spostata: !!pos && (g.left !== pos.left || g.top !== pos.top) };
    const a = await ponteImmArrivo(l, tab);
    if (!a.ok) return (f = a);
    ponteImmPasso(l, "aspetto");   // (sul telefono: «Aspetto che la lastra sia disegnata…»)
    f = await ponteImmGuarda(l, tab, l.inizio + (l.davanti ? PONTE_IMM_TEMPI.max : PONTE_IMM_TEMPI.primo), conti);
    // la riserva: davanti per un attimo, in mezzo alla finestra del medico — ma prima 5 s senza un tocco al PC
    // (la finestra davanti non ruba i tasti a chi scrive nel gestionale); nessuna quiete in 45 s: decide il telefono,
    // con «Mostra sul PC e riprova». Intanto la lettura va avanti.
    let q = null;
    if (!f.ok && f.riserva && !l.davanti && !l.fermo) {
      conti.perchePrima = f.perche;
      q = await ponteImmAspettaQuiete(l, tab, conti);
      if (q.ok || (!q.quiete && q.quiete !== false)) f = q;   // (la lastra è venuta da sé, o un errore della lettura)
    }
    // (nel Registro quanto ha aspettato: «dietro → quiete al PC in 3 s → davanti per un attimo», o «dietro → nessuna quiete al PC in 45 s»)
    if (q && q.quiete === false) strada += ` → nessuna quiete al PC in ${Math.round(q.atteso / 1000)} s`;
    if (q && q.quiete === true && !l.fermo) {
      l.riserva = true;
      strada += ` → quiete al PC in ${Math.round(q.atteso / 1000)} s → davanti per un attimo`;
      ponteImmPasso(l, "davanti");   // (sul telefono: «Riprovo mostrando la finestra sul PC…»)
      const c = dove ? ponteImmCentro(dove.b) : null;
      await chrome.windows.update(l.win, { focused: true, ...(c || {}) }).catch(() => chrome.windows.update(l.win, { focused: true }).catch(() => {}));
      f = await ponteImmGuarda(l, tab, ponteOra() + PONTE_IMM_TEMPI.attimo, conti);
    }
    // (`davanti`: la lastra non è venuta nemmeno con la finestra davanti — la riserva, o «Mostra sul PC» chiesto)
    if (!f.ok && f.riserva) f = { ok: false, errore: PONTE_IMM_FRASI.lastra, pezzo: true, davanti: !!(l.riserva || l.davanti), perche: f.perche };
    // (3.98.2) quello che parte è un JPEG intero, delle misure del ritaglio: se no, niente (e il perché nel registro)
    if (f.ok && typeof f.b === "string" && ponteMisura(f.b) > PONTE_IMM_BYTE) f = { ok: false, errore: PONTE_IMM_FRASI.grande };
    if (f.ok) {
      const t = ponteImmTesta(f.b);
      f.testa = t;
      if (!t.ok || t.w !== Number(f.w) || t.h !== Number(f.h)) f = { ok: false, errore: PONTE_IMM_FRASI.storta, testa: t, w: f.w, h: f.h };
    }
    return f;
  } finally {
    await ponteImmChiudi(l.win);
    // il fuoco torna dov'era il medico (solo se l'abbiamo preso noi)
    if ((l.riserva || l.davanti) && dove) {
      await chrome.windows.update(dove.win, { focused: true }).catch(() => {});
      if (dove.tab != null) await chrome.tabs.update(dove.tab, { active: true }).catch(() => {});
    }
    const mi = ponteImmMisure({ ...conti, protesi: !!l.protesi, raf: l.raf || 0, davanti: !!(l.riserva || l.davanti), ms: ponteOra() - dal });
    const n = ponteImmIntero, pz = posto ? `${n(posto.left)},${n(posto.top)} ${n(posto.width)}×${n(posto.height)}${posto.spostata ? " (spostata da Chrome)" : ""}` : "?";
    const perche = ["pezzo", "nera", "uniforme", "proporzioni", "piccola", "vuota", "nessun disegno"];
    const pp = perche.includes(conti.perchePrima) ? conti.perchePrima : "", pf = perche.includes(f.perche) ? f.perche : "";
    const esito = f.ok ? "copiata" : "non copiata";
    // (3.98.2) quello che è partito: tipo, misure, peso, qualità, e il verdetto della guardia coi suoi numeri;
    // o perché il JPEG fatto non andava
    const t = f.testa || {};
    const mandata = f.ok ? ` · ${ponteImmFatti({ tipo: "image/jpeg", w: f.w, h: f.h, size: ponteMisura(f.b), sof: t.sof })} · qualità ${String(Number(f.q) || 0).replace(".", ",")} · guardia: lastra (luce ${n(f.luce)}, scarto ${n(f.scarto)})`
      : f.errore === PONTE_IMM_FRASI.storta ? ` · JPEG non mandato: ${t.ok ? `misure ${n(t.w)}×${n(t.h)} invece di ${n(f.w)}×${n(f.h)}` : corto(t.perche || "?", 40)}` : "";
    ponteImmRegistra(`iPhone · immagine ${esito}${mandata} · strada ${strada}${pp ? ` (fuori schermo: ${pp})` : ""}${pf ? ` · ${pf}` : ""} · finestra ${pz} · misure: ${mi.testo}`);
    if (!f.ok && typeof segnaErrore === "function") segnaErrore("immagine copia", { errore: corto(f.errore, 120), strada: corto(strada, 60), ...(pp ? { primo: pp } : {}), ...(pf ? { perche: pf } : {}), ...mi.dati });
  }
}

// ------------------------------------------------------------ i comandi
// I passi al telefono (3.95.4): { evento: "immagine", fase, rq } — `rq` è il numero del «Vedi» che il telefono ha
// mandato (lui ignora quelli di un altro), `fase` una parola fra apro / carica / aspetto / copio / davanti; con
// `vivo: 1` il segno di vita che batte ogni PONTE_IMM_TEMPI.vivo col passo di adesso. Mai un nome, uno studio,
// un indirizzo. Un telefono di prima guarda solo «aspetto» e «davanti» (come prima) e ignora il resto; un telefono
// che non ha mandato `rq` non riceve passi.
function ponteImmPasso(l, fase, piu = {}) {
  l.fase = fase;
  if (!l.rq || l.fermo) return;
  ponteInvia(l.s, { evento: "immagine", fase, rq: l.rq, ...piu }).catch(() => {});
}
function ponteImmBatti(l) {
  clearTimeout(l.batti);
  l.batti = setTimeout(() => { if (ponteImmLavoro !== l || l.fermo) return; ponteImmPasso(l, l.fase, { vivo: 1 }); ponteImmBatti(l); }, PONTE_IMM_TEMPI.vivo);
}
// «Annulla» sul telefono: se è il «Vedi» in corso (lo stesso numero, `di`, e la stessa sessione) si ferma e la
// finestra si chiude subito; il «Vedi» risponde «Annullata dal telefono». Se no, niente da fare.
async function ponteImmAnnulla(s, d) {
  const l = ponteImmLavoro, di = typeof d.di === "string" && /^[\w-]{8,40}$/.test(d.di) ? d.di : "";
  if (!l || l.s !== s || !di || l.rq !== di) return { ok: true, dati: { niente: true } };
  l.annullata = true;
  await ponteImmFerma();
  ponteNota("iPhone · immagine annullata dal telefono");
  return { ok: true, dati: {} };
}
function ponteImmNo(errore, piu = {}) {
  ponteNota(`iPhone · immagine non mandata: ${corto(errore, 120)}`);
  ponteScriviStato().catch(() => {});
  return { ok: false, errore, ...piu };
}
async function ponteImmagine(s, d) {
  if (ponteImmSoloStazione() || !ponteImmPermesso()) return { ok: false, errore: "Su questo PC le immagini non si aprono: usa il PC del medico", solaLettura: true };
  // (come una ristampa: arrivata più di 30 secondi dopo il tocco, non si apre niente)
  const eta = ponteOra() - d.nato;
  if (!Number.isFinite(d.nato) || eta > PONTE_ORDINE_MAX || eta < -PONTE_ORDINE_MAX) return { ok: false, scaduto: true, errore: "Arrivata tardi: niente aperto, riprova" };
  const a = ponteArgomenti(d), tok = typeof d.tok === "string" && /^[\w-]{16}$/.test(d.tok) ? d.tok : "";
  if (!a.ep || !tok || !s.immTok || !s.immTok.has(tok)) return { ok: false, errore: PONTE_IMM_FRASI.gettone };
  if (ponteImmLavoro) return { ok: false, errore: "Sto già aprendo un'immagine sul PC: aspetta che finisca" };
  // `davanti`: «Riprova mostrando la finestra sul PC» — solo un vero booleano
  const l = ponteImmLavoro = { s, win: null, tab: null, fermo: false, inizio: 0, davanti: d.davanti === true, protesi: false, raf: 0,
    rq: typeof d.rq === "string" && /^[\w-]{8,40}$/.test(d.rq) ? d.rq : "", fase: "apro", batti: null, annullata: false };
  s.immFoto = null;
  ponteImmPasso(l, "apro");   // (sul telefono: «Apro il visualizzatore sul PC…»; poi un segno di vita ogni 2 secondi)
  ponteImmBatti(l);
  const no = (e, piu) => ponteImmNo(l.annullata ? "Annullata dal telefono" : e, piu);
  try {
    const r = await ponteSuScheda("immagine", { ep: a.ep });
    if (!r || !r.ok) return no((r && r.errore) || PONTE_IMM_FRASI.link, r && r.sessione ? { sessione: true } : {});
    let url = "", studio = "";
    for (const x of (r.dati && Array.isArray(r.dati.immagini) ? r.dati.immagini : [])) {
      if (x && typeof x.id === "string" && x.id && typeof x.url === "string" && await ponteImmTok(s, a.ep, x.id) === tok) { url = x.url; studio = x.id; break; }
    }
    if (!url || !ponteImmRinvio(url)) return no(PONTE_IMM_FRASI.link);
    if (l.fermo || pt.sessione !== s) return no(PONTE_IMM_FRASI.fine);
    // la pagina riletta ha ancora QUESTO studio, di questo episodio: la copia di prima, se c'è (2 ore), con la sua ora
    const gia = d.nuova === true ? null : await ponteImmCopiaLeggi(a.ep, studio).catch(() => null);
    if (gia) {
      if (l.fermo || pt.sessione !== s) return no(PONTE_IMM_FRASI.fine);
      const n = Math.ceil(gia.b.length / PONTE_PDF_PEZZO);
      s.immFoto = { b: gia.b, size: gia.size, n, scade: ponteOra() + PONTE_IMM_TIENI, detta: false };
      // (3.98.2) anche questa strada ha la sua riga: la copia del PC, di quanti minuti fa, cosa parte, la guardia
      // (proporzioni e lato corto rifatti sulle misure del JPEG; luce e scarto erano passati quando fu fatta)
      ponteImmRegistra(`iPhone · immagine dalla copia del PC (di ${Math.max(0, Math.round((ponteOra() - gia.ts) / 60e3))} min) · ${ponteImmFatti({ tipo: "image/jpeg", w: gia.w, h: gia.h, size: gia.size, sof: ponteImmTesta(gia.b).sof })} · guardia: lastra (misure)`);
      return { ok: true, dati: { size: gia.size, n, w: gia.w || 0, h: gia.h || 0, tipo: "image/jpeg", quando: gia.ts, copia: true } };
    }
    l.inizio = ponteOra();
    const f = await ponteImmCopia(l, url, studio);
    if (!f.ok) return no(f.errore, f.pezzo ? { dati: { pezzo: true, ...(f.davanti ? { davanti: true } : {}) } } : {});
    if (l.fermo || pt.sessione !== s) return no(PONTE_IMM_FRASI.fine);
    if (typeof f.b !== "string" || !/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(f.b)) return no(PONTE_IMM_FRASI.letta);
    const size = ponteMisura(f.b);
    if (size > PONTE_IMM_BYTE) return no(PONTE_IMM_FRASI.grande);
    const n = Math.ceil(f.b.length / PONTE_PDF_PEZZO);
    s.immFoto = { b: f.b, size, n, scade: ponteOra() + PONTE_IMM_TIENI, detta: false };
    const quando = ponteOra();
    await ponteImmCopiaTieni(a.ep, studio, { b: f.b, size, w: Number(f.w) || 0, h: Number(f.h) || 0, ts: quando }).catch(() => false);
    // (3.98.2) `tipo`, `w`, `h` e `size`: il telefono li confronta con quello che ricompone («arrivata incompleta»)
    return { ok: true, dati: { size, n, w: Number(f.w) || 0, h: Number(f.h) || 0, tipo: "image/jpeg", quando } };
  } finally {
    clearTimeout(l.batti);
    if (ponteImmLavoro === l) ponteImmLavoro = null;
  }
}
// I pezzi del JPEG, come quelli di un referto PDF (PONTE_PDF_PEZZO caratteri base64 per risposta).
async function ponteImmPezzo(s, d) {
  const x = s.immFoto;
  if (!x || ponteOra() > x.scade) { s.immFoto = null; return { ok: false, errore: "L'immagine non è più sul PC: riprova" }; }
  if (!Number.isSafeInteger(d.i) || d.i < 0 || d.i >= x.n) return { ok: false, errore: "L'immagine non è più sul PC: riprova" };
  if (d.i === x.n - 1 && !x.detta) {
    // l'ultimo pezzo: nel registro, e l'immagine resta qui solo per un pezzo rimandato (20 secondi)
    x.detta = true;
    x.scade = Math.min(x.scade, ponteOra() + 20e3);
    ponteNota("iPhone · immagine mandata al telefono");
    await ponteScriviStato();
  }
  return { ok: true, dati: { size: x.size, n: x.n, i: d.i, b: x.b.slice(d.i * PONTE_PDF_PEZZO, (d.i + 1) * PONTE_PDF_PEZZO) } };
}
