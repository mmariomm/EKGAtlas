#!/usr/bin/env node
/*
 * La Stampa Infermeria vale 12 ore dall'installazione, poi si toglie da sola (extension/infermeria-sw.js,
 * «12 ore e poi via»). Il service worker VERO della build solo stazione (stazione-sw.js coi file che carica
 * prima, infermeria-sw.js, registro-sw.js, e `ospite` com'è in bg.js) in una vm, sul chrome.storage finto
 * di chrome-finto.mjs, con le sveglie di Chrome, l'aiutante di stampa e management.uninstallSelf finti, e
 * un orologio finto (Date.now). Nessuna rete: fetch è finto (installata.json, il registro), le prese pure.
 * (npm run test:nodo)
 */
import { webcrypto } from "node:crypto";
import { discoNuovo, swNuovo, giri, leggi, sveglieFinte, aiutanteFinto, gestioneFinta } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
const ORA = 1_760_000_000_000;   // (ottobre 2025)
const H = 3600e3, DURATA = 12 * H;
const STAZIONE = "chrome-extension://afheakecoidbgjomgfnjmnkblgfhehbl/";

// `ospite` (e le sue costanti) di bg.js, com'è: sopra sendNativeMessage
const BG = leggi("extension/bg.js");
const OSPITE_SRC = BG.slice(BG.indexOf("const OSPITE = "), BG.indexOf("// Le copie dell'etichetta anagrafica"));
if (!OSPITE_SRC.includes("async function ospite(")) throw new Error("ospite non trovato in bg.js");

// Un PC dell'infermeria: Chrome (le sveglie restano fra un avvio del service worker e l'altro, finché
// Chrome non si chiude), il file installata.json, l'aiutante, il registro, quello che succede (`passi`).
function pc({ solo = true, file = { da: "installa.cmd" }, aiutante = (m) => (m.t === "togli" ? { ok: true } : { ok: true, versione: "4" }) } = {}) {
  const T = { ora: ORA, file, solo, passi: [], registro: [], disco: discoNuovo(), cassa: new Map() };
  T.sveglie = sveglieFinte(() => T.ora);
  T.nativo = aiutanteFinto((m, host) => { if (m.t === "togli") T.passi.push("togli"); return T.aiutante(m, host); });
  T.aiutante = aiutante;
  T.gestione = gestioneFinta(() => {
    T.passi.push("uninstallSelf");
    T.allaFine = { local: JSON.parse(JSON.stringify(T.disco.local)), session: JSON.parse(JSON.stringify(T.disco.session)), cassa: T.cassa.size };
  });
  T.chiudiChrome = () => { T.sveglie = sveglieFinte(() => T.ora); };
  class DataFinta extends Date { static now() { return T.ora; } }
  class PresaFinta { constructor() { this.readyState = 3; } send() {} close() {} addEventListener() {} }
  const ev = { addListener() {} };
  const fetchFinto = async (url, o = {}) => {
    const u = String(url);
    if (u === "chrome-extension://abc/installata.json") {
      if (T.file == null) return { ok: false, status: 404, json: async () => { throw new Error("404"); } };
      const testo = JSON.stringify(T.file);
      return { ok: true, status: 200, json: async () => JSON.parse(testo) };
    }
    if (u === "https://ripetitore.finto/ponte/registro") {
      const corpo = JSON.parse(o.body);
      T.registro.push(corpo);
      if (corpo.via) T.passi.push("registro via");
      return { ok: true, status: 200 };
    }
    throw new Error("fetch fuori dalla prova: " + u);
  };
  const opz = {
    traccia: (op, area, chiavi, valori) => {
      if (op === "clear") T.passi.push(`clear ${area}`);
      if (op === "set" && area === "local" && valori && valori["stazione.qui"] && valori["stazione.qui"].revoca) T.passi.push("scollega");
    },
    chrome: () => ({
      runtime: { id: "abc", onMessage: ev, onStartup: ev, onInstalled: ev, getURL: (p) => "chrome-extension://abc/" + p, getManifest: () => ({ version: "3.90.2" }),
        getContexts: async () => [], getPlatformInfo: async () => ({}), sendNativeMessage: (h, m) => T.nativo.sendNativeMessage(h, m) },
      tabs: { query: async () => [], sendMessage: async () => null, create: async () => ({}), get: async () => null, onRemoved: ev, onUpdated: ev },
      alarms: {
        create: (...a) => T.sveglie.create(...a), get: (...a) => T.sveglie.get(...a), clear: (...a) => T.sveglie.clear(...a),
        onAlarm: { addListener: (f) => T.sveglie.onAlarm.addListener(f) },
      },
      action: { onClicked: ev, setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
      management: T.gestione,
    }),
    globali: () => ({
      WebSocket: PresaFinta, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, setInterval: () => 0, clearInterval: () => {},
      self: { PSA_SOLO_STAZIONE: T.solo, PSA_SOLA_LETTURA: T.solo }, Date: DataFinta, fetch: fetchFinto, AbortSignal,
      PSA_CASSA: T.cassa, PONTE_HOST_FISSO: "", indexedDB: undefined,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n),
      stampaPdf: async (tipo, pdf, s, ruota, copie) => ({ ok: true, esito: "stampato", stampante: "finta-" + tipo, copie }),
      ruotaDi: () => 0, altaDi: () => "", fuoriRipiego: () => false, psaGestionale: async () => false,
      ponteIndirizzo: async () => "https://ripetitore.finto",
      pt: { coppia: null }, ponteCaricato: Promise.resolve(), ponteVia: async () => {},
      // (3.99.3) le schede del gestionale (disinstalla-sw.js, disPagine) e la Cache Storage dell'estensione
      disPagine: async () => { T.passi.push("pagine"); return 1; },
      caches: { keys: async () => ["psassist-cache"], delete: async (k) => { T.passi.push("cache " + k); return true; } },
    }),
  };
  // una stazione collegata a un PC del medico (la chiave nella cassa), già annunciata nel registro, con le stampanti
  T.semina = async () => {
    T.cassa.set("stazione.qui", { id: "q1", k: await webcrypto.subtle.importKey("raw", new Uint8Array(32).fill(7), "HKDF", false, ["deriveBits"]) });
    Object.assign(T.disco.local, {
      "stazione.qui": { id: "q1", dal: ORA - H, codice: "123456", conferma: true },
      "registro.id": "AAAAAAAAAAAAAAAAAAAAAA", "registro.ultimo": { ts: ORA - H, firma: "x" },
      stampa: { etichette: "Zebra", a4: "HP" },
      // (3.99.3) un referto salvato dalla Tabella esami
      "ref:R1": { data: "JVBERi0", ts: ORA - H, size: 5, ep: "700003" },
    });
    // (3.99.3) la mappa condivisa, in storage.session
    T.disco.session["stazione.mappa"] = { m: { cols: 40, rows: 24, mappe: [], pazienti: [{ ep: "700003", nome: "VERDI L.", triage: "", dove: "tray" }] }, ts: ORA - 60e3, coda: [], rifiuti: [] };
  };
  // il service worker che parte (all'avvio di Chrome, a un risveglio)
  T.avvia = async () => {
    if (T.sw) T.sw.vivo = false;
    T.sw = swNuovo(T.disco, opz);
    for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js", "stazione-sw.js"]) T.sw.carica("extension/" + f);
    T.sw.codice(OSPITE_SRC, "bg.js (ospite)");
    T.sw.carica("extension/infermeria-sw.js").carica("extension/registro-sw.js");
    await giri(60);
    return T.sw;
  };
  T.suona = async () => { T.sveglie.scatta(); await giri(60); };
  T.tolta = () => T.gestione.tolta;
  return T;
}
const prima = (T, a, b) => T.passi.indexOf(a) >= 0 && T.passi.indexOf(a) < T.passi.indexOf(b);

console.log("\ninfermeria-sw.js: prima della scadenza, niente");
{
  const T = pc({ file: { da: "installa.cmd", quando: ORA - H } });
  await T.semina();
  await T.avvia();
  const o = T.disco.local["infermeria.orologio"];
  check(o && o.inizio === ORA - H && o.scade === ORA - H + DURATA, "l'inizio è `quando` di installata.json, la scadenza 12 ore dopo");
  const s = await T.sveglie.get("infermeria-togli");
  check(s && s.scheduledTime === ORA - H + DURATA, "una sveglia di Chrome alla scadenza");
  T.ora = ORA - H + DURATA - 60e3;
  await T.suona();
  await T.avvia();
  check(!T.tolta() && !T.nativo.chiesti.some((m) => m.t === "togli") && T.disco.local["stazione.qui"] && T.cassa.size === 1,
    "un minuto prima (sveglie e un riavvio): niente tolto, niente chiesto all'aiutante");
}

console.log("\ninfermeria-sw.js: alla scadenza, i quattro passi in ordine");
{
  const T = pc({ file: { da: "installa.cmd", quando: ORA } });
  await T.semina();
  await T.avvia();
  T.ora = ORA + DURATA;
  await T.suona();
  await attendi(50); await giri(60);
  check(T.tolta(), "l'estensione si toglie da Chrome (uninstallSelf)");
  check(T.gestione.opzioni && !T.gestione.opzioni.showConfirmDialog, "senza dialogo");
  check(prima(T, "scollega", "registro via") && prima(T, "registro via", "clear local") && prima(T, "clear local", "clear session")
    && prima(T, "clear session", "togli") && prima(T, "togli", "uninstallSelf"), `in ordine: ${T.passi.join(" → ")}`);
  check(T.registro.some((x) => x.via === true && x.id === "AAAAAAAAAAAAAAAAAAAAAA") && !T.registro.some((x) => !x.via), "fuori dal registro dei PC, e nessun annuncio nuovo");
  const f = T.allaFine || {};
  check(f.local && Object.keys(f.local).every((k) => k === "infermeria.tolta") && Object.keys(f.session).length === 0 && f.cassa === 0,
    `al momento di togliersi: storage.local (${Object.keys(f.local || {}).join(",")}), storage.session e la cassa vuoti`);
  const t = T.nativo.chiesti.find((m) => m.t === "togli");
  check(t && Object.keys(t).length === 1, "all'aiutante: {t:\"togli\"}, nient'altro");
  check(prima(T, "pagine", "clear local") && T.passi.includes("cache psassist-cache") && !("ref:R1" in (f.local || {})) && !("stazione.mappa" in (f.session || {})),
    "(3.99.3) le schede del gestionale pulite prima, la Cache Storage, i referti salvati e la mappa: via");
}

console.log("\ninfermeria-sw.js: un foglio in stampa alla scadenza si finisce prima");
{
  const T = pc({ file: { da: "installa.cmd", quando: ORA } });
  await T.semina();
  const sw = await T.avvia();
  sw.ev(`stz.stampa.set("rq-in-stampa", new Promise(() => {}))`);
  T.ora = ORA + DURATA;
  await T.suona();
  await attendi(50); await giri(30);
  check(!T.tolta() && !T.passi.includes("clear local") && !T.passi.includes("scollega"), "con un foglio in stampa: si aspetta (niente scollegato, niente tolto)");
  const pdf = btoa("%PDF-1.4 /Type /Page");
  const r = await sw.ev("stzStampa")({ rq: "foglio-nuovo-01", tipo: "a4", copie: 1, i: 0, n: 1, size: Math.floor(pdf.length * 3 / 4) - (pdf.endsWith("==") ? 2 : pdf.endsWith("=") ? 1 : 0), b: pdf });
  check(r && r.ok === false && /si sta togliendo/.test(r.errore || ""), `un foglio nuovo, intanto, non si prende (${r && r.errore})`);
  sw.ev(`stz.stampa.delete("rq-in-stampa")`);   // finito
  await attendi(2600); await giri(60);
  check(T.tolta() && prima(T, "scollega", "uninstallSelf"), "finito il foglio: via, coi passi di sempre");
}

console.log("\ninfermeria-sw.js: un foglio bloccato non tiene lì la stazione più di qualche minuto");
{
  const T = pc({ file: { da: "installa.cmd", quando: ORA } });
  await T.semina();
  const sw = await T.avvia();
  sw.ev(`stz.inCorso.set("rq-a-meta", { n: 3, parti: [] })`);   // arrivato a metà, e il resto mai
  T.ora = ORA + DURATA;
  await T.suona();
  T.ora += 2 * 60e3;
  await attendi(2300); await giri(30);
  check(!T.tolta(), "due minuti dopo: ancora si aspetta");
  T.ora += 61e3;   // oltre i 3 minuti
  await attendi(2300); await giri(60);
  check(T.tolta() && T.passi.includes("clear local"), "oltre i 3 minuti: via lo stesso");
}

for (const [nome, aiutante] of [
  ["l'aiutante che non c'è", () => { throw new Error("Specified native messaging host not found."); }],
  ["l'aiutante che dice di no", (m) => (m.t === "togli" ? { ok: false, esito: "fallito", why: "domanda sconosciuta" } : { ok: true })],
]) {
  console.log(`\ninfermeria-sw.js: ${nome}`);
  const T = pc({ file: { da: "installa.cmd", quando: ORA }, aiutante });
  await T.semina();
  await T.avvia();
  T.ora = ORA + DURATA + 1;
  await T.suona();
  await attendi(50); await giri(60);
  check(T.nativo.chiesti.some((m) => m.t === "togli"), "gli si è chiesto");
  check(T.passi.includes("clear local") && T.passi.includes("clear session") && T.allaFine && T.allaFine.cassa === 0, "la memoria dell'estensione è vuota lo stesso");
  check(T.tolta(), "e l'estensione si toglie lo stesso");
}

console.log("\ninfermeria-sw.js: la build intera (PSA_SOLO_STAZIONE falso), mai");
{
  const T = pc({ solo: false, file: { da: "installa.cmd", quando: ORA - 30 * H } });
  await T.semina();
  await T.avvia();
  T.ora = ORA + 48 * H;
  await T.sveglie.create("infermeria-togli", { when: ORA });
  await T.suona();
  await T.avvia();
  await attendi(50); await giri(30);
  check(!T.tolta() && !T.nativo.chiesti.some((m) => m.t === "togli") && !T.passi.length, "niente tolto, niente chiesto, niente scritto");
  check(!("infermeria.orologio" in T.disco.local) && T.disco.local["stazione.qui"] && T.cassa.size === 1, "nemmeno l'orologio; il collegamento resta");
  check(/if \(self\.PSA_SOLO_STAZIONE === true\) \{\n {2}try \{ importScripts\("infermeria-sw\.js"\); \}/.test(BG), "e bg.js carica infermeria-sw.js solo nella build solo stazione");
}

for (const [nome, file] of [["senza `quando` (un'installazione di prima che si aggiorna)", { da: "installa.cmd" }], ["senza installata.json (caricata senza l'installazione)", null]]) {
  console.log(`\ninfermeria-sw.js: ${nome}`);
  const T = pc({ file });
  await T.semina();
  await T.avvia();
  check(T.disco.local["infermeria.orologio"] && T.disco.local["infermeria.orologio"].inizio === ORA, "l'inizio: la prima volta che gira");
  T.ora = ORA + 11 * H;
  await T.avvia();
  check(!T.tolta() && T.disco.local["infermeria.orologio"].inizio === ORA, "11 ore dopo, riavviata: lo stesso inizio, niente tolto");
  T.ora = ORA + DURATA + 1e3;
  await T.avvia();
  await attendi(50); await giri(60);
  check(T.tolta(), "12 ore dopo la prima volta: via");
}

console.log("\ninfermeria-sw.js: `quando` nel futuro (l'orologio di Windows avanti)");
{
  const T = pc({ file: { da: "installa.cmd", quando: ORA + 5 * H } });
  await T.semina();
  await T.avvia();
  check(T.disco.local["infermeria.orologio"].inizio === ORA, "l'inizio: la prima volta che gira, non il futuro");
  T.ora = ORA + 6 * H;   // ora quel `quando` è passato
  await T.avvia();
  check(T.disco.local["infermeria.orologio"].inizio === ORA, "diventato passato, non sposta niente");
  T.ora = ORA + DURATA + 1e3;
  await T.avvia();
  await attendi(50); await giri(60);
  check(T.tolta(), "via a prima volta + 12 ore, non più tardi");
}

console.log("\ninfermeria-sw.js: l'installazione rilanciata fa ripartire le 12 ore");
{
  const T = pc({ file: { da: "installa.cmd", quando: ORA } });
  await T.semina();
  T.ora = ORA + H;
  await T.avvia();
  T.ora = ORA + 11 * H;
  T.file = { da: "installa.cmd", quando: ORA + 11 * H };   // installa.ps1 di nuovo
  await T.avvia();
  const o = T.disco.local["infermeria.orologio"];
  check(o.inizio === ORA + 11 * H && (await T.sveglie.get("infermeria-togli")).scheduledTime === ORA + 23 * H, "l'inizio e la sveglia: dal nuovo `quando`");
  T.ora = ORA + DURATA + 1e3;
  await T.suona();
  await T.avvia();
  await attendi(50); await giri(30);
  check(!T.tolta(), "alla scadenza di prima: niente");
  T.ora = ORA + 23 * H;
  await T.suona();
  await attendi(50); await giri(60);
  check(T.tolta(), "alla scadenza nuova: via");
}

console.log("\ninfermeria-sw.js: Chrome chiuso a cavallo della scadenza");
{
  const T = pc({ file: { da: "installa.cmd", quando: ORA } });
  await T.semina();
  await T.avvia();
  T.chiudiChrome();   // le sveglie, perse
  T.ora = ORA + 20 * H;
  await T.avvia();    // Chrome riaperto il giorno dopo
  await attendi(50); await giri(60);
  check(T.tolta() && prima(T, "scollega", "togli"), "al primo avvio dopo la scadenza: via");
}

console.log("\nhost.ps1 / host.cmd: «togli» solo dalla Stampa Infermeria");
{
  const host = leggi("stampa/host.ps1"), cmd = leggi("stampa/host.cmd");
  check(/-File "%~dp0host\.ps1" "%~1"\r\n/.test(cmd), "host.cmd passa a host.ps1 l'origine di chi chiama (%1)");
  check(host.includes(`$STAZIONE = '${STAZIONE}'`) && /'togli' \{[\s\S]*?if \(\$ORIGINE -cne \$STAZIONE -and \$ORIGINE -cne \$COMPLETA\) \{ throw 'domanda sconosciuta' \}/.test(host),
    "host.ps1: un'altra origine ha «domanda sconosciuta» (dalla 3.97.0 le origini accettate sono due: la stazione e la build intera, test/nodo/disinstalla.mjs)");
  check(/'togli' \{[\s\S]*?-Togli -Zitto[\s\S]*?-WorkingDirectory \$TEMP -WindowStyle Hidden[\s\S]*?Rispondi @\{ ok = \$true \}/.test(host), "installa.ps1 -Togli -Zitto da %TEMP%, senza finestre, poi «ok»");
  const ins = leggi("stampa/installa.ps1");
  check(/if \(-not \$Zitto -and -not \$env:PSA_PROVA_SENZA_CHROME\) \{ try \{ Start-Process -FilePath 'chrome' -ArgumentList 'chrome:\/\/extensions'/.test(ins) && /quando = \(Millisecondi \(Get-Date\)\)/.test(ins), "installa.ps1: -Zitto non apre chrome://extensions; installata.json con «quando»");
}

console.log(`\n${ko ? "INFERMERIA-12ORE: " + ko + " NON VANNO" : "INFERMERIA-12ORE: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
