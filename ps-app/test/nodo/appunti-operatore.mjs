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

console.log(ko ? `\nappunti-operatore: ${ko} FALLITI (${ok} ok)` : `\nappunti-operatore: tutto ok (${ok})`);
process.exit(ko ? 1 : 0);
