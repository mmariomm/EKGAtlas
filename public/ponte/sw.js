// PS Assist sull'iPhone — il service worker: tiene SOLO il guscio dell'app
// (i suoi file), così si apre subito anche con la rete lenta. I dati dei
// pazienti non passano mai di qui: viaggiano cifrati sulla presa del ponte e
// restano nella memoria della pagina.
// Il nome della cassa cambia con le versioni che cambiano il guscio (3.99.0: app.js e app.css insieme — la coda
// del gestionale e i tasti): un sw.js diverso si reinstalla, scarica tutto il guscio nuovo in una volta e butta la
// cassa vecchia, così app.js nuovo non si apre mai con l'app.css di prima (la rete lenta, i 3 secondi qui sotto).
const CASSA = "ponte-guscio-3.99.2";
const GUSCIO = ["./", "app.js", "app.css", "cripto.js", "etichetta.js", "jsqr.min.js", "manifest.webmanifest", "icona.svg", "icona-180.png", "icona-192.png", "icona-512.png"];
const DEL_GUSCIO = new Set(GUSCIO.map((f) => new URL(f, self.registration.scope).pathname));
// (3.99.4) Le GENERAZIONI del guscio. Fino alla 3.99.3 ogni file si serviva da sé (prima la rete, la copia dopo 3
// secondi) e il service worker di prima scriveva i file nuovi nella sua cassa: con la rete lenta, app.js nuovo con
// app.css vecchio, o il contrario. Adesso i file valgono solo tutti insieme: una generazione è il guscio intero, scaricato
// per intero e confrontato con quello che c'è; solo se è arrivato TUTTO e qualcosa è cambiato si scrive come
// generazione nuova, e poi una scrittura sola (l'interruttore, QUALE) la fa valere. La pagina riceve il suo HTML con i
// suoi file segnati della sua generazione (`app.js?g=4`, `app.css?g=4`…): quello che chiede, lo ha da quella, anche se
// intanto ne è arrivata un'altra. Una generazione nuova lo dice alle pagine aperte (`{ t: "nuova" }`): la barra
// «Nuova versione pronta — tocca per aggiornare» (app.js), mai un ricaricamento da sé. Si tengono l'ultima e quella prima.
const SCOPO = self.registration.scope;
const PAGINA = new URL("./", SCOPO).pathname;
const QUALE = new URL("__generazione", SCOPO).href;
const SEGNATI = /(src|href)="(app\.js|app\.css|cripto\.js|etichetta\.js)"/g;
const ATTESA = 3000;
const chiave = (f, g) => { const u = new URL(f, SCOPO); u.search = `?g=${g}`; return u.href; };
let attuale = 0;
async function generazione(c) {
  if (attuale) return attuale;
  const r = await c.match(QUALE);
  const n = r ? Number(await r.text()) : 0;
  attuale = Number.isSafeInteger(n) && n > 0 ? n : 0;
  return attuale;
}
const uguali = (a, b) => {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};
// il guscio dalla rete, tutto: confrontato con la generazione di adesso; diverso → la generazione dopo. Uno che non
// arriva (o non è del nostro sito): niente cambia. Una volta per volta (due aperture insieme: lo stesso giro).
let giro = null;
function aggiorna() { return giro || (giro = aggiornaOra().finally(() => { giro = null; })); }
async function aggiornaOra() {
  const c = await caches.open(CASSA);
  const g = await generazione(c);
  const nuovi = await Promise.all(GUSCIO.map(async (f) => {
    const r = await fetch(new Request(new URL(f, SCOPO).href, { cache: "no-cache", credentials: "same-origin" }));
    if (!r.ok || r.type !== "basic") throw new Error(`${f}: ${r.status}`);
    return [f, r, await r.clone().arrayBuffer()];
  }));
  let cambiato = !g;
  for (const [f, , b] of nuovi) {
    if (cambiato) break;
    const v = await c.match(chiave(f, g));
    if (!v || !uguali(b, await v.arrayBuffer())) cambiato = true;
  }
  if (!cambiato) return false;
  const n = g + 1;
  for (const [f, r] of nuovi) await c.put(chiave(f, n), r);
  await c.put(QUALE, new Response(String(n)));   // (l'interruttore: da qui vale la generazione nuova, tutta)
  attuale = n;
  // via le generazioni più vecchie di quella prima (e i file della cassa di prima della 3.99.4, senza generazione)
  for (const k of await c.keys()) {
    if (k.url === QUALE) continue;
    const m = /[?&]g=(\d+)$/.exec(k.url);
    if (!m || Number(m[1]) < n - 1) await c.delete(k);
  }
  if (g) for (const cl of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) cl.postMessage({ t: "nuova", g: n });
  return true;
}

self.addEventListener("install", (e) => {
  // (il guscio intero, o niente: un sw.js nuovo con la rete che cade resta da installare, e vale quello di prima)
  e.waitUntil(aggiornaOra().then(() => self.skipWaiting()));
});
// (caches.keys() sono TUTTE le casse del sito, e qui c'è anche EKG Atlas con le sue: via solo le casse del guscio del
// telefono — il nome comincia con «ponte-guscio-» — che non sono quella di adesso)
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((k) => Promise.all(k.filter((x) => x.startsWith("ponte-guscio-") && x !== CASSA).map((x) => caches.delete(x))))
    .then(() => self.clients.claim()));
});
// L'HTML: si guarda la rete (al più 3 secondi: con la rete lenta l'app si apre lo stesso, con quello che ha, e la
// generazione nuova, se arriva, lo dice dopo), poi la pagina della generazione di adesso, coi suoi file segnati.
async function pagina(req) {
  const c = await caches.open(CASSA);
  await Promise.race([aggiorna().catch(() => false), new Promise((ok) => setTimeout(ok, ATTESA))]);
  const g = await generazione(c);
  const copia = g ? await c.match(chiave("./", g)) : null;
  if (!copia) return fetch(req);
  const testo = (await copia.text()).replace(SEGNATI, (x, a, f) => `${a}="${f}?g=${g}"`);
  // (le intestazioni della copia — la Content-Security-Policy compresa —, tranne la lunghezza e la compressione: il corpo
  // riscritto ha un'altra lunghezza, ed è testo semplice)
  const h = new Headers(copia.headers);
  h.delete("content-length"); h.delete("content-encoding");
  return new Response(testo, { status: copia.status, statusText: copia.statusText, headers: h });
}
// Un file del guscio: quello della generazione che la pagina ha segnato (`?g=`), se c'è ancora; se no (o senza segno:
// il manifesto, le icone, jsqr caricato dopo) quello della generazione di adesso; nessuno, la rete.
async function file(req, u) {
  const c = await caches.open(CASSA);
  const segnata = Number(u.searchParams.get("g"));
  const g = await generazione(c);
  const base = new URL(u.pathname, SCOPO).href;
  const copia = (segnata > 0 && await c.match(chiave(base, segnata))) || (g && await c.match(chiave(base, g)));
  return copia || fetch(req);
}
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== self.location.origin || !DEL_GUSCIO.has(u.pathname)) return;
  if (u.pathname === PAGINA || e.request.mode === "navigate") {
    e.respondWith(pagina(e.request).catch(() => fetch(e.request)));
    e.waitUntil(aggiorna().catch(() => {}));
    return;
  }
  e.respondWith(file(e.request, u).catch(() => fetch(e.request)));
});
