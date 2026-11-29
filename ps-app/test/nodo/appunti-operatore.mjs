#!/usr/bin/env node
/*
 * «Da rivedere» su un PC del PS che usano in tanti: i pin si aprono dal pannello solo con l'operatore del gestionale
 * che aveva il PC quando la chiave è arrivata (extension/appunti-sw.js, appPuoQui). Sui pezzi veri: appunti-sw.js
 * (con ponte-cripto.js e cassa.js) in una vm sul chrome finto, il ripetitore con la logica vera (worker/ponte-logica.js).
 *   - un altro utente, il PC in pausa per il cambio turno, nessun nome letto: niente letture, scritture, «Togli» o
 *     «Elimina tutti», e nemmeno la copia sul PC — una frase, nessun dato;
 *   - una chiave della 3.93 senza operatore: la prima lettura dell'operatore dell'associazione lo segna; un altro no.
 * Pin inventati, nessuna rete. (npm run test:nodo)
 */
import { webcrypto } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { discoNuovo, swNuovo } from "./chrome-finto.mjs";
import { Appunti, leggiAppunti, appuntiNuovo } from "../../../worker/ponte-logica.js";

const qui = dirname(fileURLToPath(import.meta.url));
let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
await import(join(qui, "../../../public/ponte/cripto.js"));
const P = globalThis.PonteCripto;
const b64 = (u) => P.b64u(u);

// il ripetitore: la logica vera degli appunti, in memoria
const ids = new Map();
const posta = (testo) => {
  const m = leggiAppunti(testo);
  if (!m) return { stato: 400, corpo: "{}" };
  if (!ids.has(m.id)) ids.set(m.id, { tiene: new Map(), conti: new Map() });
  const x = ids.get(m.id);
  const ap = new Appunti({ leggi: (k) => x.tiene.get(k) ?? null, scrivi: (k, v) => x.tiene.set(k, v), svuota: () => x.tiene.clear(), conti: x.conti });
  const r = ap.richiesta(m, Date.now(), appuntiNuovo(m) && !!m.stanza);
  if (!x.tiene.size) ids.delete(m.id);
  return r;
};
const fetchFinto = async (url, o) => { const r = posta(o.body); await new Promise((f) => setTimeout(f, 2)); return { status: r.stato, json: async () => JSON.parse(r.corpo) }; };
const lassu = async (raw) => Object.values((await P.appuntiFai(await P.appuntiChiavi(raw),
  (b) => fetchFinto("", { body: b }).then(async (r) => ({ stato: r.status, json: await r.json() })))).doc.pin).map((p) => p.cognome).sort().join(",");

// il PC: il gestionale dice chi c'è (ponteOperatoreOra), l'associazione è del dottor Rossi
let chi = "ROSSI MARIO";
const coppia = { id: "c1", operatore: "Rossi Mario" };
let ascolta = null;
const sw = swNuovo(discoNuovo(), {
  chrome: () => ({ runtime: { onMessage: { addListener(f) { ascolta = f; } } } }),
  globali: () => ({
    crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, AbortSignal, PSA_CASSA: new Map(), fetch: fetchFinto,
    pt: { coppia, entra: { pc: b64(P.casuale(32)), tel: b64(P.casuale(32)) } }, ponteStanza: () => "ab".repeat(16),
    ponteIndirizzo: async () => "https://ripetitore.finto", ponteSuScheda: async () => null, ponteNota: () => {}, ponteScriviStato: async () => {},
    sulGestionale: () => true, corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n),
    ponteOperatoreOra: async () => chi, ponteChi: (n) => String(n || "").replace(/\s+/g, " ").trim().toUpperCase(),
  }),
});
for (const f of ["ponte-cripto.js", "cassa.js", "appunti-sw.js"]) sw.carica("extension/" + f);
const pannello = (m) => new Promise((f) => { if (ascolta({ t: "appunti", ...m }, { tab: { id: 1 }, url: "https://gestionale.finto/x" }, f) !== true) f(null); });
const nomi = (r) => Object.values((r && r.pin) || {}).map((p) => p.cognome).sort().join(",");
// (un altro utente o la pausa: «I pin sono del medico…»; nessun nome letto: «Non so chi è entrato…ricarica la pagina»)
const NON_TUO = /^(I pin sono del medico che ha associato l'iPhone: con un altro utente del gestionale non si aprono|Non so chi è entrato nel gestionale su questo PC: ricarica la pagina del gestionale e riprova)$/;
const rifiuto = (r) => !!r && r.ok === false && NON_TUO.test(r.errore || "") && !nomi(r);

const A = P.casuale(32);
await sw.ev(`appuntiDalTel(${JSON.stringify({ k: b64(A), g: 0 })})`);   // (la chiave dal telefono del medico)
const pin = { paziente: "VERDI ANNA", cognome: "VERDI", nome: "ANNA", cf: "VRDNNA80A41F205X", nota: "rivedere ECG" };
check((await pannello({ azione: "aggiungi", pin })).ok && (await lassu(A)) === "VERDI", "il medico nel gestionale: il pin si aggiunge");
check((await sw.ev("cassaLeggi('appunti')")).operatore === "Rossi Mario", "…l'operatore è segnato accanto alla chiave");
const k = Object.keys((await pannello({ azione: "leggi", forza: true })).pin || {})[0] || "x";

for (const [caso, prima] of [["un altro utente nel gestionale", () => { chi = "BIANCHI LUCA"; }],
  ["il PC in pausa per il cambio turno", () => { chi = "ROSSI MARIO"; coppia.pausa = { ts: 1, operatore: "BIANCHI LUCA" }; }],
  ["nessun nome letto dalla testata", () => { chi = ""; delete coppia.pausa; }]]) {
  prima();
  const l = await pannello({ azione: "leggi", forza: true }), c = await pannello({ azione: "copia" });
  check(rifiuto(l) && rifiuto(c), `${caso}: né i pin né la copia sul PC — una frase, nessun dato`);
  check(/^Non so chi/.test(l.errore) === (chi === ""), `${caso}: la frase dice il perché giusto (un altro utente / non si sa chi c'è)`);
  const a = await pannello({ azione: "aggiungi", pin: { ...pin, cf: "", paziente: "NERI ADA", cognome: "NERI" } });
  const t = await pannello({ azione: "togli", k }), e = await pannello({ azione: "elimina" });
  check(rifiuto(a) && rifiuto(t) && rifiuto(e) && (await lassu(A)) === "VERDI" && nomi(await sw.ev("appCopia()")) === "VERDI",
    `${caso}: niente aggiunto, tolto o eliminato (lassù e sul PC c'è ancora il pin)`);
}
chi = "rossi  mario";
check(nomi(await pannello({ azione: "leggi", forza: true })) === "VERDI", "torna il medico: i pin si rivedono");

// una chiave della 3.93: niente operatore accanto
const senza = async () => { const x = { ...(await sw.ev("cassaLeggi('appunti')")) }; delete x.operatore; await sw.ev("cassaScrivi")("appunti", x); sw.ev("appTenuta = null"); };
await senza();
chi = "BIANCHI LUCA";
check(rifiuto(await pannello({ azione: "leggi", forza: true })) && !(await sw.ev("cassaLeggi('appunti')")).operatore,
  "3.93, senza operatore: un altro utente non li apre (e non diventano suoi)");
chi = "ROSSI MARIO";
check(nomi(await pannello({ azione: "leggi", forza: true })) === "VERDI" && (await sw.ev("cassaLeggi('appunti')")).operatore === "Rossi Mario",
  "…l'operatore dell'associazione sì, e da allora è segnato");
await senza();
coppia.operatore = "";
check(rifiuto(await pannello({ azione: "leggi", forza: true })), "3.93, senza operatore né nell'associazione: niente (chiuso)");
coppia.operatore = "Rossi Mario";

// (3) una chiave della 3.93 senza operatore, e l'iPhone scollegato: chiusi, col perché giusto e la via d'uscita
sw.ev("pt").coppia = null;
const r3 = await pannello({ azione: "leggi", forza: true });
check(r3 && r3.ok === false && r3.errore === "Per riaprire i pin associa di nuovo l'iPhone: sono legati al telefono che li ha creati" && !nomi(r3)
  && !(await sw.ev("cassaLeggi('appunti')")).operatore, "3.93 senza operatore e senza associazione: chiusi, «associa di nuovo l'iPhone» (non «un altro utente»), e nessuno se li prende");
sw.ev("pt").coppia = coppia;
check(nomi(await pannello({ azione: "leggi", forza: true })) === "VERDI" && (await sw.ev("cassaLeggi('appunti')")).operatore === "Rossi Mario",
  "…riassociato dal medico: si riaprono, e la chiave è sua");

// (2) un collega fa «Nuovo QR» col suo iPhone su questo PC: la chiave dei pin del medico non gli va
const dalTel = (d) => sw.ev(`appuntiDalTel(${JSON.stringify(d)})`);
chi = "BIANCHI LUCA";
check((await sw.ev("appuntiRuotaServe()")) === false, "«Nuovo QR» fatto da un altro utente sull'associazione del medico: i pin non cambiano chiave (il telefono di prima è del medico)");
coppia.operatore = "BIANCHI LUCA";
const r2 = await dalTel({ k: "" });
check(r2.ok && r2.dati.k === "", "il telefono del collega chiede la chiave: come se il PC non l'avesse");
const KB = P.casuale(32);
const r2b = await dalTel({ k: b64(KB), g: 0 });
const tieneA = b64(await sw.ev("PonteCripto").appuntiSvolgi(await sw.ev("cassaLeggi('appunti')")));
check(r2b.ok && r2b.dati.k === b64(KB) && tieneA === b64(A) && (await sw.ev("cassaLeggi('appunti')")).operatore === "Rossi Mario" && (await lassu(A)) === "VERDI" && (await lassu(KB)) === "",
  "…si fa la sua: il PC non la prende, non unisce — i pin del medico restano lassù sotto la sua chiave, quella del collega è vuota");
const p2 = await sw.ev(`appuntiPinDalTel(${JSON.stringify({ ep: "1", nota: "x" })})`);
check(p2 && p2.ok === false && /di un altro medico/.test(p2.errore || "") && (await lassu(A)) === "VERDI", "…e dal suo iPhone non si aggiungono pin a quelli del medico");
// una chiave della 3.93 senza operatore: prima che il collega faccia il suo QR (ponteAssocia, ponteVia) la si segna
// del medico dell'associazione di adesso — e poi al telefono del collega non va
coppia.operatore = "Rossi Mario";
await senza();
coppia.usata = true;   // (un telefono è entrato con questa associazione)
await sw.ev("appuntiTimbra()");
check((await sw.ev("cassaLeggi('appunti')")).operatore === "Rossi Mario", "3.93 senza operatore: «Nuovo QR» o «Revoca» la segnano prima del medico dell'associazione che se ne va");
coppia.operatore = "BIANCHI LUCA";
const r2c = await dalTel({ k: "" });
check(r2c.dati.k === "" && (await sw.ev("cassaLeggi('appunti')")).operatore === "Rossi Mario", "…e al telefono del collega associato dopo non va (né diventa sua)");
coppia.operatore = "Rossi Mario"; chi = "ROSSI MARIO";
const r2d = await dalTel({ k: "" });
check(r2d.dati.k === b64(A) && (await sw.ev("cassaLeggi('appunti')")).operatore === "Rossi Mario", "il medico che si riassocia: la sua chiave torna al suo telefono");
check((await sw.ev("appuntiRuotaServe()")) === true, "…e un «Nuovo QR» fatto da lui cambia la chiave, come sempre");

// (1) il nome di chi è nel gestionale: via al logout (la pagina d'accesso) e con «Dimentica i dati…» — sul ponte vero
{
  class PresaFinta { constructor() { this.readyState = 3; } send() {} close() {} addEventListener() {} }
  const pc = swNuovo(discoNuovo(), {
    chrome: () => ({
      runtime: { id: "abc", onMessage: { addListener() {} }, onStartup: { addListener() {} }, onInstalled: { addListener() {} },
        getURL: (x) => "chrome-extension://abc/" + x, getManifest: () => ({ version: "3.94.0" }), getContexts: async () => [] },
      tabs: { query: async () => [], sendMessage: async () => null, create: async () => ({}), update: async () => ({}), get: async () => null, remove: async () => {},
        onRemoved: { addListener() {} }, onUpdated: { addListener() {} } },
      windows: { getLastFocused: async () => null },
      alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: { addListener() {} } },
    }),
    globali: () => ({
      WebSocket: PresaFinta, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, AbortSignal, self: {}, setInterval: () => 0, clearInterval: () => {},
      fetch: fetchFinto, PSA_CASSA: new Map(), PONTE_HOST_FISSO: "https://ripetitore.finto", ordLeggi: async () => [], sulGestionale: () => true, leggibileOrd: () => true,
      corto: (x, n = 160) => String(x == null ? "" : x).slice(0, n), KEY: (id) => "ref:" + id, REF_TTL: 6e5, stampaScelte: async () => ({ attiva: true }),
    }),
  });
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "ponte-sw.js", "appunti-sw.js"]) pc.carica("extension/" + f);
  await pc.ev("ponteCaricato");
  const dalGestionale = (m) => new Promise((f) => { if (pc.ev("ponteDaPagina")(m, { tab: { id: 7 }, url: "https://gestionale.finto/x" }, f) !== true) f(null); });
  // (il PC del medico: associato da lui, con la chiave dei pin sua)
  await dalGestionale({ t: "ponteOperatore", nome: "ROSSI MARIO" });
  const c0 = { id: "c9", gen: 0, stanza: "cd".repeat(16), creata: 1, usata: true, dev: "d", nTel: "", operatore: "ROSSI MARIO" };
  await pc.ev("chrome.storage.local").set({ "ponte.coppia": c0 }); pc.ev("pt").coppia = c0;
  await pc.ev(`appuntiDalTel(${JSON.stringify({ k: b64(P.casuale(32)), g: 0 })})`);
  const puo = () => pc.ev("appPuoQui()");
  check((await puo()) === true && (await pc.ev("ponteOperatoreOra()")) === "ROSSI MARIO", "(il medico nel gestionale: i pin si aprono)");
  await dalGestionale({ t: "ponteLogin" });
  check((await pc.ev("ponteOperatoreOra()")) === "" && (await puo()) === "ignoto",
    "la pagina d'accesso del gestionale (logout): il nome di chi è uscito va via — i pin non si aprono finché la testata non dice chi è entrato");
  check(!(await pc.ev("ponteChiSono()")).operatore && !(await pc.ev("pt")).coppia.pausa, "…il telefono non vede più un nome, e la pausa del cambio turno non scatta da sola");
  await dalGestionale({ t: "ponteOperatore", nome: "BIANCHI LUCA" });
  check((await puo()) === "altro" && !!pc.ev("pt").coppia.pausa, "entra un altro: «un altro utente», e il telefono va in pausa (come prima)");
  await dalGestionale({ t: "ponteOperatore", nome: "ROSSI MARIO" });
  check((await puo()) === true, "torna il medico: si riaprono");
  await pc.ev("ponteDimentica()");
  check((await pc.ev("ponteOperatoreOra()")) === "" && (await puo()) === "ignoto", "«Dimentica i dati…»: anche lì il nome va via");
}

console.log(ko ? `\nappunti-operatore: ${ko} FALLITI (${ok} ok)` : `\nappunti-operatore: tutto ok (${ok})`);
process.exit(ko ? 1 : 0);
