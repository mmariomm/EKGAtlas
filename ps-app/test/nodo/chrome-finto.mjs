/*
 * Un chrome.storage finto, per le prove di test/nodo/ (niente browser).
 *
 *   const disco = discoNuovo();              // quello che resta: local e session
 *   const sw = swNuovo(disco, opz);          // un service worker: un contesto vm col suo chrome
 *   sw.carica("extension/archivio.js");      // i file, come importScripts
 *   sw.riavvia()                             // il service worker muore: la memoria va, il disco resta;
 *                                            // una set già chiamata dal vecchio è scritta (Chrome la scrive
 *                                            // alla chiamata): si perde solo la risposta
 *
 * opz.ritardo(op, area, chiavi) → giri di setImmediate prima che get/set risponda (0: subito).
 *   Sono giri, non millisecondi: lo stesso ordine a ogni corsa (niente orologio vero).
 * opz.guasto(op, area, chiavi) → vero: quella get/set rifiuta (la memoria piena o rotta).
 * opz.chrome() / opz.globali(): le altre API di chrome e gli altri nomi del service worker (a ogni riavvio, nuovi).
 * opz.traccia(op, area, chiavi, valori?) → ogni set/remove/clear riuscita, alla chiamata (chi vuole l'ordine dei passi).
 * L'ora: sw.ora (un numero, in ms) — chi carica il codice la passa a chi la vuole.
 *
 * Le altre API finte, da mettere in opz.chrome() (come in Chrome: promesse, e ognuna col suo comportamento):
 *   sveglieFinte(ora)        chrome.alarms: create (stesso nome: la sostituisce; `when`, `delayInMinutes`,
 *                            `periodInMinutes`), get, getAll, clear, onAlarm; .scatta() fa suonare quelle
 *                            arrivate a ora() (una sola volta, se non periodiche). Una per avvio di Chrome:
 *                            nuova (vuota) = Chrome riavviato, che le sveglie le può perdere.
 *   aiutanteFinto(risponde)  chrome.runtime.sendNativeMessage(host, msg): la risposta di risponde(msg, host);
 *                            un errore lanciato lì è il rifiuto di Chrome (es. «Specified native messaging host
 *                            not found.»). .chiesti: le domande.
 *   gestioneFinta(dopo)      chrome.management.uninstallSelf(opzioni): si toglie (dopo() alla chiamata, per
 *                            guardare com'era il disco); .tolta, .opzioni.
 *   finestreFinte(o)         chrome.windows (create, update, remove, get), chrome.tabs (get, onUpdated, onRemoved)
 *                            e chrome.scripting.executeScript, per le finestre aperte dall'estensione:
 *                            - create({ url, … }) dà { id, focused, type, tabs: [{ id, windowId, url: "", pendingUrl, status }] };
 *                              poi la scheda segue o.percorso(url) — [{ url, status }], un passo ogni o.passo ms —
 *                              e ogni cambio è un tabs.onUpdated (id, info, tab), come in Chrome;
 *                            - update/remove/get di una finestra che non c'è rifiutano («No window with id: …»),
 *                              come tabs.get di una scheda che non c'è; remove toglie anche la sua scheda (onRemoved);
 *                            - executeScript({ target: { tabId }, func, args }): la funzione va SERIALIZZATA
 *                              (func.toString()) e gira in un contesto suo, con le sole cose della pagina che
 *                              o.pagina(scheda) dà (location, document, getComputedStyle…) — niente di chi la
 *                              chiama, come in Chrome; una funzione async si aspetta; [{ frameId: 0, result }].
 *                            .finestre (Map), .schede (Map), .chiamate: { create, update, remove, script } (le domande).
 */
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const leggi = (f) => readFileSync(join(root, f), "utf8");

export const discoNuovo = () => ({ local: {}, session: {}, scritture: 0 });
// (come chrome.storage: JSON — un campo undefined sparisce, una Date diventa stringa)
const clona = (o) => JSON.parse(JSON.stringify(o));
export const giri = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

export function sveglieFinte(ora) {
  const tutte = new Map(), ascolta = [];
  const a = {
    create: async (nome, info = {}) => {
      if (typeof nome === "object") { info = nome; nome = ""; }
      const t = ora();
      const when = info.when != null ? info.when : t + (info.delayInMinutes ?? info.periodInMinutes ?? 0) * 60e3;
      tutte.set(nome, { name: nome, scheduledTime: when, ...(info.periodInMinutes ? { periodInMinutes: info.periodInMinutes } : {}) });
    },
    get: async (nome = "") => (tutte.has(nome) ? { ...tutte.get(nome) } : undefined),
    getAll: async () => [...tutte.values()].map((x) => ({ ...x })),
    clear: async (nome = "") => tutte.delete(nome),
    clearAll: async () => { const c = tutte.size > 0; tutte.clear(); return c; },
    onAlarm: { addListener: (f) => ascolta.push(f) },
    scatta: () => {
      const t = ora();
      for (const x of [...tutte.values()]) {
        if (x.scheduledTime > t) continue;
        if (x.periodInMinutes) tutte.set(x.name, { ...x, scheduledTime: t + x.periodInMinutes * 60e3 });
        else tutte.delete(x.name);
        for (const f of ascolta) f({ ...x });
      }
    },
    tutte,
  };
  return a;
}
export function aiutanteFinto(risponde) {
  const f = {
    chiesti: [],
    sendNativeMessage: async (host, msg) => {
      f.chiesti.push(JSON.parse(JSON.stringify(msg)));
      await giri(1);
      return risponde(msg, host);
    },
  };
  return f;
}
export function gestioneFinta(dopo) {
  const g = {
    tolta: false, opzioni: null,
    uninstallSelf: async (o) => { g.opzioni = o || {}; g.tolta = true; if (dopo) dopo(); },
    getSelf: async () => ({ id: "abc", installType: "development" }),
  };
  return g;
}

export function finestreFinte(o = {}) {
  const finestre = new Map(), schede = new Map(), suUpd = [], suRem = [];
  const chiamate = { create: [], update: [], remove: [], script: [] };
  let idW = 100, idT = 500;
  const nessuna = (cosa, id) => Promise.reject(new Error(`No ${cosa} with id: ${id}.`));
  const avanza = (t, passi) => {
    if (!passi.length || !schede.has(t.id)) return;
    setTimeout(() => {
      if (!schede.has(t.id)) return;
      const [p, ...resto] = passi, info = {};
      if (p.url !== undefined && p.url !== t.url) { t.url = p.url; info.url = p.url; delete t.pendingUrl; }
      if (p.status && p.status !== t.status) { t.status = p.status; info.status = p.status; }
      if (Object.keys(info).length) for (const f of suUpd) f(t.id, info, { ...t });
      avanza(t, resto);
    }, o.passo ?? 20);
  };
  const f = {
    finestre, schede, chiamate,
    windows: {
      create: async (info) => {
        chiamate.create.push(JSON.parse(JSON.stringify(info)));
        await giri(1);
        // (o.rifiuta(info): Chrome dice di no — es. «Invalid value for bounds…»; o.sposta(info): dove la mette davvero)
        if (o.rifiuta && o.rifiuta(info)) throw new Error("Invalid value for bounds. Bounds must be at least 50% within visible screen space.");
        const dove = o.sposta ? o.sposta(info) : info;
        const w = { id: idW++, focused: !!info.focused, type: info.type || "normal", left: dove.left ?? 10, top: dove.top ?? 10, width: info.width ?? 800, height: info.height ?? 600 };
        const t = { id: idT++, windowId: w.id, url: "", pendingUrl: info.url, status: "loading" };
        finestre.set(w.id, w); schede.set(t.id, t);
        avanza(t, o.percorso ? o.percorso(info.url) : []);
        return { ...w, tabs: [{ ...t }] };
      },
      update: async (id, info) => {
        chiamate.update.push({ id, ...info });
        if (!finestre.has(id)) return nessuna("window", id);
        Object.assign(finestre.get(id), info);
        return { ...finestre.get(id) };
      },
      remove: async (id) => {
        chiamate.remove.push(id);
        if (!finestre.has(id)) return nessuna("window", id);
        finestre.delete(id);
        for (const [k, t] of schede) if (t.windowId === id) { schede.delete(k); for (const g of suRem) g(k, { windowId: id, isWindowClosing: true }); }
      },
      get: async (id) => (finestre.has(id) ? { ...finestre.get(id) } : nessuna("window", id)),
      getLastFocused: async () => (o.ultima ? { ...o.ultima } : null),   // (o.ultima: la finestra normale dove lavora il medico)
    },
    tabs: {
      get: async (id) => (schede.has(id) ? { ...schede.get(id) } : nessuna("tab", id)),
      onUpdated: { addListener: (g) => suUpd.push(g) },
      onRemoved: { addListener: (g) => suRem.push(g) },
    },
    scripting: {
      executeScript: async ({ target, func, args = [], world, injectImmediately }) => {
        chiamate.script.push({ tabId: target && target.tabId, args: JSON.parse(JSON.stringify(args)), func: func && func.name, world: world || "ISOLATED", ...(injectImmediately ? { subito: true } : {}) });
        const t = schede.get(target && target.tabId);
        if (!t) throw new Error(`No tab with id: ${target && target.tabId}.`);
        const g = o.pagina ? o.pagina({ ...t }) : null;
        if (!g) throw new Error("Cannot access contents of the page.");
        const ctx = vm.createContext({ ...g });
        const fn = vm.runInContext("(" + func.toString() + ")", ctx);
        const result = await fn(...JSON.parse(JSON.stringify(args)));
        return [{ frameId: 0, result: result === undefined ? null : JSON.parse(JSON.stringify(result)) }];
      },
    },
  };
  return f;
}

export function swNuovo(disco, opz = {}) {
  const sw = { vivo: true, ora: opz.ora ?? 1_700_000_000_000, opz, disco };
  const areaFinta = (nome) => {
    const d = () => disco[nome];
    const prima = async (op, chiavi) => {
      await giri(sw.opz.ritardo ? sw.opz.ritardo(op, nome, chiavi) : 0);
      if (sw.opz.guasto && sw.opz.guasto(op, nome, chiavi)) throw new Error(`storage.${nome}.${op}: guasto finto`);
    };
    return {
      get: async (k) => {
        const chiavi = k == null ? Object.keys(d()) : [].concat(k);
        // (letto alla chiamata, come la set scrive alla chiamata: Chrome le fa in ordine — una get chiamata
        // prima di una set non vede la set, anche se la sua risposta arriva dopo)
        const o = {};
        for (const x of chiavi) if (x in d()) o[x] = clona(d()[x]);
        await prima("get", chiavi);
        if (!sw.vivo) return new Promise(() => {});   // morto intanto: nessuna risposta
        return o;
      },
      set: async (o) => {
        const copia = clona(o);   // (com'è adesso: chrome lo serializza alla chiamata)
        // Chrome la scrive alla chiamata (se la memoria la prende), comunque vada il service worker dopo:
        // morto a metà, si perde solo la risposta
        const rotta = !!(sw.opz.guasto && sw.opz.guasto("set", nome, Object.keys(copia)));
        if (!rotta) { Object.assign(d(), copia); disco.scritture++; if (sw.opz.traccia) sw.opz.traccia("set", nome, Object.keys(copia), copia); }
        await giri(sw.opz.ritardo ? sw.opz.ritardo("set", nome, Object.keys(copia)) : 0);
        if (rotta) throw new Error(`storage.${nome}.set: guasto finto`);
        if (!sw.vivo) return new Promise(() => {});   // morto a metà: scritta, ma nessuna risposta
      },
      remove: async (k) => {
        // come set: Chrome la fa alla chiamata, il service worker morto perde solo la risposta
        const ks = [].concat(k);
        const rotta = !!(sw.opz.guasto && sw.opz.guasto("remove", nome, ks));
        if (!rotta) for (const x of ks) delete d()[x];
        if (!rotta && sw.opz.traccia) sw.opz.traccia("remove", nome, ks);
        await giri(sw.opz.ritardo ? sw.opz.ritardo("remove", nome, ks) : 0);
        if (rotta) throw new Error(`storage.${nome}.remove: guasto finto`);
        if (!sw.vivo) return new Promise(() => {});
      },
      // tutta l'area, alla chiamata (come remove)
      clear: async () => {
        const ks = Object.keys(d());
        const rotta = !!(sw.opz.guasto && sw.opz.guasto("clear", nome, ks));
        if (!rotta) { for (const x of ks) delete d()[x]; if (sw.opz.traccia) sw.opz.traccia("clear", nome, ks); }
        await giri(sw.opz.ritardo ? sw.opz.ritardo("clear", nome, ks) : 0);
        if (rotta) throw new Error(`storage.${nome}.clear: guasto finto`);
        if (!sw.vivo) return new Promise(() => {});
      },
    };
  };
  const nuovoContesto = () => {
    // (opz.chrome: le altre API di chrome che servono a chi si carica; opz.globali: il resto del service worker)
    const chrome = { ...(sw.opz.chrome ? sw.opz.chrome() : {}), storage: { local: areaFinta("local"), session: areaFinta("session"), onChanged: { addListener() {} } } };
    const ctx = vm.createContext({ chrome, console, structuredClone, setTimeout, clearTimeout, ...(sw.opz.globali ? sw.opz.globali() : {}) });
    vm.runInContext("globalThis.__sw = null;", ctx);
    Object.defineProperty(ctx, "__ora", { get: () => sw.ora });
    return ctx;
  };
  sw.ctx = nuovoContesto();
  sw.carica = (f) => { vm.runInContext(leggi(f), sw.ctx, { filename: f }); return sw; };
  sw.codice = (c, nome = "codice") => { vm.runInContext(c, sw.ctx, { filename: nome }); return sw; };
  sw.ev = (c) => vm.runInContext(c, sw.ctx);
  // il riavvio: un service worker nuovo sullo stesso disco; quello vecchio non scrive più niente
  sw.riavvia = () => {
    sw.vivo = false;
    const nuovo = swNuovo(disco, { ...sw.opz, ora: sw.ora });
    return nuovo;
  };
  return sw;
}
