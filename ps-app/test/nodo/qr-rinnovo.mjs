#!/usr/bin/env node
/*
 * Il QR che non scade a metà del rinnovo (la causa 1 dell'«iPhone che ha dovuto rifare il QR dopo un'ora»): il
 * telefono entra col QR, va in sottofondo prima di finire il rinnovo della chiave, e torna dopo la finestra del QR.
 * Prima, la stanza aveva la chiave del QR con la scadenza della finestra: 4403, «Scollegato · Serve un QR nuovo».
 *
 * Qui, senza browser e senza rete: il service worker VERO (extension/ponte-sw.js, coi file che carica prima) in una
 * vm, sul chrome.storage finto di chrome-finto.mjs, con l'orologio e i timer in mano al test; la presa è finta (si
 * guarda l'indirizzo che il PC le dà: le chiavi d'entrata per la stanza, `a=`). Il telefono lo fa il test, con le
 * chiavi vere (saluto, sessione, «rinnova», saluto con K'). E le righe del telefono (public/ponte/app.js: rinnova,
 * inVolo) lette dal file. Dati inventati. (npm run test:nodo)
 *   - nessun telefono entrato nella finestra: il QR scade come sempre (la stanza, «rinnova»);
 *   - entrato e non rinnovato: la chiave del QR resta per la stanza fino a 24 ore dal QR, «rinnova» si fa fuori dalla
 *     finestra solo nella sessione di quel telefono; un altro `dev` con la stessa chiave: «altro telefono»;
 *   - il rinnovo a metà (K' fatta, il saluto con lei perso): la stanza ha anche la chiave d'entrata di K';
 *   - il registro: una riga per il QR tenuto aperto, una per il rinnovo in ritardo — niente del paziente.
 */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { discoNuovo, swNuovo, giri } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const GEST = "https://smarthealth.multimedica.it/sa4pso/";
const MIN = 60e3, ORA = 3600e3;
// (la crittografia vera lavora fuori dal giro degli eventi: qualche millisecondo vero, non solo giri)
const calma = async (ms = 40) => { await giri(5); await new Promise((r) => setTimeout(r, ms)); await giri(5); };

// ---------------------------------------------------------------- il PC: ponte-sw.js vero
async function pcVero({ usata, dev, ora0 }) {
  const disco = discoNuovo();
  const timer = new Map();
  let nt = 0;
  const mandati = [];
  const sw = swNuovo(disco, {
    ora: ora0,
    chrome: () => ({
      runtime: { id: "abc", onMessage: { addListener() {} }, onStartup: { addListener() {} }, onInstalled: { addListener() {} }, getURL: (p) => "chrome-extension://abc/" + p,
        getManifest: () => ({ version: "3.95.0" }), getContexts: async () => [], sendMessage: async () => null },
      tabs: { query: async () => [{ id: 7, url: GEST + "menuPsoEpisodio.do", active: true, windowId: 1 }], sendMessage: async () => null, create: async () => ({}), update: async () => ({}),
        get: async () => null, remove: async () => {}, onRemoved: { addListener() {} }, onUpdated: { addListener() {} } },
      windows: { getLastFocused: async () => null },
      alarms: { get: async () => null, create() {}, clear: async () => true, onAlarm: { addListener() {} } },
    }),
    globali: () => ({
      crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, self: {}, setInterval: () => 0, clearInterval: () => {},
      // (i timer: in mano al test — scattano quando l'orologio finto li passa, con `scatta`)
      setTimeout: (f, ms = 0) => { const id = ++nt; timer.set(id, { f, quando: sw.ora + ms }); return id; },
      clearTimeout: (id) => { timer.delete(id); },
      PSA_CASSA: new Map(), PONTE_HOST_FISSO: "",
      ordLeggi: async () => [], sulGestionale: (u) => String(u || "").startsWith(GEST), leggibileOrd: () => true,
      corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n), KEY: (id) => "ref:" + id, REF_TTL: 6e5, stampaScelte: async () => ({ attiva: true }),
      ospite: async () => ({ ok: true }), stampaPdf: async () => ({ ok: true, esito: "stampato" }), ruotaDi: () => 0, altaDi: () => "", STAMPA_PDF_MAX: 15e6,
    }),
  });
  sw.codice("Date.now = () => __ora;");
  for (const f of ["ponte-cripto.js", "presa.js", "fuori-sw.js", "cassa.js", "archivio.js"]) sw.carica("extension/" + f);
  // l'associazione: il QR fatto alle ora0 (la chiave nella cassa, la coppia su disco — come ponteAssocia)
  // (i byte nel contesto della vm: un Uint8Array di qui non è un Uint8Array di là)
  const raw = sw.ev("globalThis.__raw = PonteCripto.casuale(32)");
  const ids = await sw.ev(`(async () => {
    const K = await PonteCripto.chiaveDa(__raw), stanza = (await PonteCripto.chiaviCoppia(__raw)).stanza;
    await cassaScrivi("ponte", { id: "c1", k: K, qr: K });
    return { stanza };
  })()`);
  disco.local["ponte.host"] = "http://localhost:9";
  disco.local["ponte.coppia"] = { id: "c1", gen: 0, stanza: ids.stanza, creata: ora0, usata, dev, nTel: "", telProva: true, suQr: true, rinnovaOk: true };
  sw.carica("extension/ponte-sw.js");
  // la presa: finta (l'indirizzo che il PC le dà, e quello che manda); il documento fuori schermo c'è (niente ripiego)
  sw.ctx.__mandati = mandati;
  sw.codice(`FUORI.ripiego = false;
    globalThis.__servite = [];
    pt.presa = { url: "", su: true, fermo: 0, tenuta: true,
      servi: async (u) => { __servite.push(u); pt.presa.url = u; }, ferma: async () => { pt.presa.url = ""; },
      manda: async (f) => { __mandati.push(new Uint8Array(f)); return true; }, pronta: async () => true };`);
  await sw.ev("ponteCaricato");
  await sw.ev("ponteAvvia()");
  sw.raw = raw;
  sw.mandati = mandati;
  // l'orologio avanti di `ms`, e i timer arrivati scattano (in ordine)
  sw.avanti = async (ms) => {
    sw.ora += ms;
    for (;;) {
      const pronti = [...timer.entries()].filter(([, t]) => t.quando <= sw.ora).sort((a, b) => a[1].quando - b[1].quando);
      if (!pronti.length) break;
      for (const [id, t] of pronti) { timer.delete(id); t.f(); }
      await calma();
    }
    await calma();
  };
  sw.url = () => sw.ev("ponteUrlPresa()");
  sw.registro = () => sw.ev("pt.registro.map((r) => r.testo)");
  return sw;
}
// le chiavi d'entrata del telefono che il PC dà alla stanza (`a=` o `q=`), con la loro scadenza
const telStanza = (u) => {
  const h = new URLSearchParams(String(u).split("#")[1] || "");
  return String(h.get("a") || h.get("q") || "").split(",").filter(Boolean).map((t) => { const [c, f] = t.split("~"); return { c, fino: f ? Number(f) : null }; });
};

// ---------------------------------------------------------------- il telefono: le chiavi vere, nel contesto del PC
// (PonteCripto è lo stesso file sui due lati: ext/ponte-cripto.js; qui si usa quello caricato nella vm)
async function telefono(sw, dev) {
  const P = sw.ev("PonteCripto");
  const t = { dev, k: sw.raw, prossima: null };
  t.entra = async (k = t.k) => (await P.chiaviEntra(k)).tel;
  // il saluto con `k`: la risposta del PC (aperta), o null
  t.saluta = async (k = t.k) => {
    const ch = await P.chiaviCoppia(k), n = P.casuale(16);
    const prima = sw.mandati.length;
    await sw.ev("ponteRicevi")((await P.sigilla(ch.salutoTel, P.TIPO.SALUTO_TEL, 0, { v: 1, n: P.b64u(n), dev, entra: 1 })).buffer);
    await calma();
    for (const f of sw.mandati.slice(prima)) {
      try { const m = (await P.apri(ch.salutoPc, f, P.TIPO.SALUTO_PC)).dati; if (m.eco === P.b64u(n)) { if (m.n) { t.canale = P.canaleTel(await P.chiaviSessione(k, n, P.daB64u(m.n))); t.nTel = P.b64u(n); t.nPc = m.n; } return m; } } catch { /* altro */ }
    }
    return null;
  };
  let id = 0;
  // un comando nella sessione: la risposta del PC, o null
  t.chiedi = async (cmd, args = {}) => {
    const mio = ++id, prima = sw.mandati.length;
    await sw.ev("ponteRicevi")((await t.canale.cifra({ id: mio, cmd, ...args })).buffer);
    for (let i = 0; i < 40; i++) {
      await calma();
      for (const f of sw.mandati.slice(prima)) { try { const r = await t.canale.decifra(f); if (r.re === mio) return r; } catch { /* altro */ } }
    }
    return null;
  };
  // «rinnova»: l'ECDH nella sessione, e K' fatta qui (come app.js)
  t.rinnova = async (stanzaQr) => {
    const e = await P.coppiaEcdh();
    const r = await t.chiedi("rinnova", { pub: P.b64u(e.pub), rq: P.b64u(P.casuale(12)) });
    if (!r || !r.ok) return r;
    const pubPc = P.daB64u(r.dati.pub);
    t.prossima = await P.rinnova(await P.chiaveDa(t.k), e.privata, pubPc, e.pub, pubPc, P.legameDi(t.nTel, t.nPc, stanzaQr));
    return r;
  };
  return t;
}
const DEV = "telefono-del-medico-01", ALTRO = "telefono-di-un-altro-9";

console.log("\nil QR che non scade a metà del rinnovo (ponte-sw.js)");
const T0 = 1_760_000_000_000;

// ---- 1. nessun telefono entrato nella finestra: il QR scade come sempre
{
  const sw = await pcVero({ usata: false, dev: "", ora0: T0 });
  const kTel = await (await telefono(sw, DEV)).entra();
  await sw.avanti(MIN);
  const a1 = telStanza(sw.url());
  check(a1.length === 1 && a1[0].c === kTel && a1[0].fino === T0 + 6 * MIN, "nella finestra: la chiave del QR va alla stanza con la scadenza della finestra (6 minuti dal QR)");
  await sw.avanti(6 * MIN);
  check(!telStanza(sw.url()).length && sw.ev("ponteQrLungo()") === false, "nessuno entrato, finita la finestra: la stanza non ha più nessuna chiave del telefono — il QR scade come prima");
  const r = await sw.ev("ponteRinnova")({ pub: "x".repeat(87) });
  const fuori = await sw.ev(`(async () => { pt.sessione = { nTel: PonteCripto.b64u(PonteCripto.casuale(16)), nPc: PonteCripto.b64u(PonteCripto.casuale(16)) };
    const e = await PonteCripto.coppiaEcdh(); return ponteRinnova({ pub: PonteCripto.b64u(e.pub) }); })()`);
  check(r && !r.ok && fuori && !fuori.ok && fuori.errore === "Rinnovo non previsto", "…e «rinnova» fuori dalla finestra: «Rinnovo non previsto»");
  // un saluto con la chiave del QR, fuori dalla finestra e senza un telefono entrato: nessuna risposta
  const t = await telefono(sw, DEV);
  check(await t.saluta() === null && !sw.ev("pt.attesa"), "…e un saluto con la chiave del QR (chi l'ha fotografato): nessuna risposta, nessuna sessione");
  check(!sw.registro().some((x) => /resta valido solo per lui/.test(x)), "…e nel registro nessuna riga sul QR tenuto aperto");
}

// ---- 2. entrato nella finestra, in sottofondo prima del rinnovo: torna dopo un'ora, entra e rinnova
{
  const sw = await pcVero({ usata: false, dev: "", ora0: T0 });
  const t = await telefono(sw, DEV), kTel = await t.entra();
  const stanzaQr = sw.ev("pt.coppia.stanza");
  await sw.avanti(30e3);
  const ciao = await t.saluta();
  check(!!(ciao && ciao.n), "il telefono entra col QR nella finestra: il PC risponde al saluto");
  const r0 = await t.chiedi("ciao");
  const c0 = sw.ev("pt.coppia");
  check(!!r0 && c0.usata === true && c0.dev === DEV && sw.ev("ponteQrLungo()") === true, "il primo messaggio della sessione: il telefono è quello dell'associazione (usata, il suo dev)");
  // (nel tempo del saluto l'indirizzo resta quello di sempre: una pagina che chiede lo stato non fa rifare la presa)
  const a1 = telStanza(sw.url());
  check(a1.length === 1 && a1[0].fino === T0 + 6 * MIN, "subito dopo l'entrata, l'indirizzo della presa è quello di sempre (la chiave del QR con la scadenza della finestra)");
  // …e il telefono va in sottofondo: il rinnovo non parte. Passato il tempo del saluto, il PC rientra
  const servite0 = sw.ev("__servite.length");
  await sw.avanti(13e3);
  const a2 = telStanza(sw.ev("pt.presa.url"));
  check(sw.ev("__servite.length") > servite0 && a2.length === 1 && a2[0].c === kTel && a2[0].fino === T0 + 24 * ORA,
    "rinnovo non fatto nel tempo del saluto: il PC rientra, e la stanza tiene la chiave del QR per 24 ore dal QR (non per la finestra)");
  const righe = sw.registro().filter((x) => /resta valido solo per lui/.test(x));
  check(righe.length === 1 && /solo per lui/.test(righe[0]) && /fino a domani alle \d\d:\d\d$/.test(righe[0]) && !!sw.ev("pt.coppia.qrLungo"), `nel registro, una riga (intera): ${JSON.stringify(righe[0] || "")}`);
  await sw.avanti(30 * MIN);
  check(sw.registro().filter((x) => /resta valido solo per lui/.test(x)).length === 1, "…una volta sola (non a ogni battito)");
  await sw.ev("ponteControlla()");
  check(sw.registro().filter((x) => /resta valido solo per lui/.test(x)).length === 1, "…nemmeno con il controllo delle scadenze");
  // un'ora dopo il QR: un altro telefono con la stessa chiave (chi ha fotografato il QR) — «altro telefono»
  await sw.avanti(30 * MIN);
  check(sw.ev("ponteFinestra()") === false && telStanza(sw.url())[0].fino === T0 + 24 * ORA, "un'ora dopo il QR: la finestra è finita, la chiave del QR c'è ancora per la stanza (24 ore)");
  const ladro = await telefono(sw, ALTRO);
  const no = await ladro.saluta();
  check(!!no && no.no === "altro telefono" && !no.n && sw.ev("pt.coppia.dev") === DEV, "un altro telefono con la chiave del QR, un'ora dopo: «altro telefono», nessuna sessione — l'associazione resta del medico");
  const altroCambio = await (async () => {
    const P = sw.ev("PonteCripto"), ch = await P.chiaviCoppia(sw.raw), n = P.casuale(16), prima = sw.mandati.length;
    await sw.ev("ponteRicevi")((await P.sigilla(ch.salutoTel, P.TIPO.SALUTO_TEL, 0, { v: 1, n: P.b64u(n), dev: ALTRO, cambio: true })).buffer);
    await calma();
    for (const f of sw.mandati.slice(prima)) { try { const m = (await P.apri(ch.salutoPc, f, P.TIPO.SALUTO_PC)).dati; if (m.eco === P.b64u(n)) return m; } catch { /* altro */ } }
    return null;
  })();
  check(!!altroCambio && !!altroCambio.no && !altroCambio.n && sw.ev("pt.coppia.dev") === DEV, "…e con «Usa questo telefono»: no anche lui (fuori dalla finestra del QR, come prima)");
  // il telefono del medico torna: entra (la sua chiave c'è), saluta, rinnova
  const ciao2 = await t.saluta();
  check(!!(ciao2 && ciao2.n), "il telefono del medico, riaperto un'ora dopo: il PC risponde al suo saluto (la stessa chiave del QR, il suo dev)");
  await t.chiedi("ciao");
  const r = await t.rinnova(stanzaQr);
  check(!!r && r.ok && !!sw.ev("pt.prossima"), "…e «rinnova», fuori dalla finestra, si fa: nella sessione del telefono entrato col QR");
  // il saluto con K' si perde (il telefono di nuovo in sottofondo): rinnovo a metà
  const kp = await t.entra(t.prossima);
  check(!telStanza(sw.url()).some((x) => x.c === kp), "K' appena fatta: nel tempo del saluto l'indirizzo non cambia (il saluto con K' passa da questa presa)");
  await sw.avanti(13e3);
  const a3 = telStanza(sw.ev("pt.presa.url"));
  check(a3.some((x) => x.c === kp && x.fino === null) && a3.some((x) => x.c === kTel && x.fino === T0 + 24 * ORA),
    "rinnovo a metà: il PC rientra, e la stanza ha la chiave d'entrata di K' accanto a quella del QR");
  // il telefono torna e saluta con K' (è quella che ha salvato): il rinnovo si chiude
  const ciao3 = await t.saluta(t.prossima);
  check(!!(ciao3 && ciao3.n) && sw.ev("pt.coppia.suQr") === false && sw.ev("pt.coppia.rinnovaOk") === false && sw.ev("ponteQrLungo()") === false,
    "…riaperto, saluta con K': il PC la fa sua (la chiave non è più quella del QR)");
  await calma();
  const a4 = telStanza(sw.url());
  check(a4.length === 1 && a4[0].c === kp && a4[0].fino === null, "…e la stanza non ha più la chiave del QR: solo quella di K'");
  check(sw.registro().some((x) => /Associazione finita in ritardo alle \d{1,2}:\d{2}: il QR non apre più niente/.test(x)), "nel registro: «Associazione finita in ritardo alle HH:MM: il QR non apre più niente»");
  check(!sw.registro().some((x) => /ROSSI|BIANCHI|EPISODIO|\b\d{6,}\b/.test(x)), "…e nel registro niente del paziente");
  // dopo il rinnovo, chi ha solo il QR: nessuna risposta
  check(await (await telefono(sw, DEV)).saluta() === null, "dopo il rinnovo, un saluto con la chiave del QR (anche col dev giusto): nessuna risposta");
}

// ---- 3. il tetto delle 24 ore
{
  const sw = await pcVero({ usata: true, dev: DEV, ora0: T0 });
  await sw.avanti(23 * ORA);
  check(sw.ev("ponteQrLungo()") === true && telStanza(sw.url())[0].fino === T0 + 24 * ORA, "entrato e mai rinnovato: 23 ore dopo, la chiave del QR c'è ancora (fino a 24 ore dal QR)");
  await sw.avanti(ORA + 1000);
  check(sw.ev("ponteQrLungo()") === false && !telStanza(sw.url()).length, "24 ore dopo il QR: la stanza non ha più la chiave del QR (serve un QR nuovo)");
  const fuori = await sw.ev(`(async () => { pt.sessione = { nTel: PonteCripto.b64u(PonteCripto.casuale(16)), nPc: PonteCripto.b64u(PonteCripto.casuale(16)) };
    const e = await PonteCripto.coppiaEcdh(); return ponteRinnova({ pub: PonteCripto.b64u(e.pub) }); })()`);
  check(fuori && !fuori.ok && fuori.errore === "Rinnovo non previsto", "…e «rinnova»: «Rinnovo non previsto»");
}

// ---- 4. il rientro perso col service worker: il controllo delle scadenze lo rifà (e solo se il PC è sul ponte)
{
  const sw = await pcVero({ usata: true, dev: DEV, ora0: T0 });
  await sw.avanti(10 * MIN);
  sw.ev("pt.presa.url = ''");
  await sw.ev("ponteControlla()");
  check(sw.registro().filter((x) => /resta valido solo per lui/.test(x)).length === 1 && sw.ev("pt.presa.url") === "",
    "service worker ripartito fuori dalla finestra: il controllo delle scadenze scrive la riga; la presa chiusa (PC non sul ponte) non si riapre per questo");
  sw.ev("pt.presa.url = 'ws://localhost:9/ponte/ws?r=x&ruolo=pc#c=y'");
  await sw.ev("ponteControlla()");
  check(telStanza(sw.ev("pt.presa.url"))[0]?.fino === T0 + 24 * ORA, "…e la presa aperta senza la chiave del QR per 24 ore: il PC rientra con lei");
}

// ---------------------------------------------------------------- il telefono: app.js
console.log("\nil telefono (public/ponte/app.js): il rinnovo non è più «auto», e non si chiude per sempre per un guasto");
{
  const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "public/ponte/app.js"), "utf8");
  const da = APP.indexOf("  const RINNOVO_NO = "), a = APP.indexOf("  const manda = (f) =>");
  const iv = /^ {2}const inVolo = .*$/m.exec(APP);
  check(da > 0 && a > da && !!iv, "in app.js: rinnova (con RINNOVO_NO) e inVolo");
  const fai = (errore, { risposta } = {}) => {
    const S = { coppia: { id: "c1", k: "K" }, canale: {}, ws: {}, nSessione: "nT", nPc: "nP", rinnovaNo: "", attese: new Map(), rinnovo: null, rinnovando: false };
    S.entrato = S.ws;
    const chiesti = [];
    const P = { legameDi: () => new Uint8Array(1), coppiaEcdh: async () => ({ pub: new Uint8Array(65), privata: {} }), b64u: () => "pub", daB64u: () => new Uint8Array(65), rinnova: async () => "K2" };
    const chiedi = async (...x) => { chiesti.push(x); if (errore) throw errore; return risposta; };
    const f = new Function("S", "P", "chiedi", "TEMPO", "nuovoRq", "salvaChiave", "chiaviDi", "saluta", "senzaCassa",
      APP.slice(da, a) + "\n" + iv[0] + "\n return { rinnova, inVolo };")(S, P, chiedi, 30e3, () => "rq", async () => {}, async () => {}, () => {}, false);
    return { S, f, chiesti };
  };
  const dalPc = (m, x = {}) => Object.assign(new Error(m), { dalPc: true, ...x });
  for (const [err, no, che] of [
    [Object.assign(new Error("Il PC non ha risposto in tempo"), { tempo: true, inviata: true }), false, "il tempo che scade"],
    [Object.assign(new Error("PC non raggiungibile: niente mandato"), { nonInviata: true }), false, "la rete (niente mandato)"],
    [Object.assign(new Error("Sessione chiusa"), { chiusa: true }), false, "la sessione chiusa"],
    [dalPc("Errore sul PC: guarda il Registro"), false, "un guasto sul PC"],
    [dalPc("Il PC si è riavviato mentre lo faceva", { incerto: true }), false, "un «non si sa» del PC"],
    [dalPc("Rinnovo non previsto"), true, "il PC che dice di no («Rinnovo non previsto»)"],
    [dalPc("Comando sconosciuto"), true, "un PC che non conosce «rinnova»"],
  ]) {
    const { S, f, chiesti } = fai(err);
    await f.rinnova();
    check((S.rinnovaNo === "c1") === no && chiesti.length === 1 && chiesti[0][3] === false && S.rinnovando === false,
      `${che}: ${no ? "non si chiede più (rifiuto esplicito del PC)" : "si riprova alla prossima sessione"} — e «rinnova» non è auto`);
  }
  {
    // durante il rinnovo (fino al saluto con K'), la presa in sottofondo aspetta come per un comando del medico
    const { S, f } = fai(null, { pub: "x" });
    let dentro = null;
    S.coppia = { id: "c1", k: "K" };
    const p = f.rinnova();
    await new Promise((r) => setImmediate(r));
    dentro = f.inVolo();
    S.rinnovo && S.rinnovo.fatto(true);
    await p.catch(() => {});
    check(dentro === true && f.inVolo() === false, "durante il rinnovo inVolo() è vero (la grazia dei 20 secondi in sottofondo); finito, no");
  }
  {
    // la sessione cambiata a metà: niente K' (il legame era della sessione di prima)
    const { S, f } = fai(null, { pub: "x" });
    const p = f.rinnova();
    S.nSessione = "un'altra";
    await p;
    check(!S.coppia.prossima, "la sessione cambiata mentre «rinnova» aspettava: nessuna chiave nuova fatta con il legame di prima");
  }
}

console.log(`\n${ko ? "QR-RINNOVO: " + ko + " NON VANNO" : "QR-RINNOVO: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
