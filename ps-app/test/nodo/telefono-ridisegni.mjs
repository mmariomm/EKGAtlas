#!/usr/bin/env node
/*
 * Il telefono associato a un PC che non c'è («Spento», come in ext-registro): la schermata senza sessione
 * («Mi collego al PC…», «PC non raggiungibile») si ridisegna solo quando cambia. Il difetto: il telefono rifà la
 * presa ogni 4–60 secondi (presenza, GIRO_MS) e ogni volta ridisegnava la stessa schermata, con bottoni nuovi al
 * posto di quelli sotto il dito («Dispositivi», «Riprova»): in ext-registro il clic su «Dispositivi» non trovava
 * mai il bottone fermo.
 *
 * Senza browser: public/ponte/app.js e cripto.js VERI in una vm, con un documento finto che conta gli innerHTML,
 * contro il ripetitore Node VERO (ponte/relay-node.mjs) su loopback. I timer dell'app vanno 20 volte più svelti
 * (4 s del giro = 200 ms). (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import WebSocket from "ws";
import { avviaRelay } from "../../ponte/relay-node.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const PIU_SVELTO = 20;

console.log("\nun PC che non c'è: la schermata senza sessione non si ridisegna uguale");
const relay = await avviaRelay({});
try {
  const disegni = [];
  let html = "";
  const app = { set innerHTML(v) { disegni.push({ h1: (/<h1>([^<]*)/.exec(v) || [])[1] || "", uguale: v === html }); html = v; }, get innerHTML() { return html; },
    querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, appendChild() {} };
  const altro = () => ({ addEventListener() {}, files: [], value: "", style: {}, classList: { add() {}, remove() {}, toggle() {} } });
  const nulla = { addEventListener() {}, removeEventListener() {} };
  const document = { ...nulla, getElementById: (id) => (id === "app" ? app : altro()), visibilityState: "visible", activeElement: null,
    documentElement: { classList: { toggle() {} } }, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ set innerHTML(v) {}, firstElementChild: null }) };
  const ls = new Map();
  const ctx = {
    document, window: { ...nulla, scrollTo() {}, isSecureContext: false, matchMedia: () => ({ matches: false, addEventListener() {} }) },
    navigator: { onLine: true }, history: { replaceState() {} },
    location: { protocol: "http:", host: new URL(relay.url).host, hash: "", pathname: "/ponte/", search: "", href: relay.url + "/ponte/", reload() {} },
    localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k), clear: () => ls.clear() },
    crypto: webcrypto, TextEncoder, TextDecoder, console, URL, URLSearchParams, WebSocket, fetch, Blob, atob, btoa, performance,
    setTimeout: (f, ms = 0, ...a) => setTimeout(f, ms / PIU_SVELTO, ...a), setInterval: (f, ms = 0, ...a) => setInterval(f, ms / PIU_SVELTO, ...a), clearTimeout, clearInterval,
    getComputedStyle: () => ({ lineHeight: "23" }), addEventListener() {}, removeEventListener() {},
  };
  ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(radice, "public/ponte/cripto.js"), "utf8"), ctx);
  const P = ctx.PonteCripto;
  ls.set("psassist.ponte.pcs.v1", JSON.stringify({ v: [{ k: P.b64u(P.casuale(32)), dev: "telefonofinto0002", id: "pcX", kind: "completo", nome: "Spento" }], attivo: "pcX" }));
  vm.runInContext(readFileSync(join(radice, "public/ponte/app.js"), "utf8"), ctx);
  await new Promise((f) => setTimeout(f, 2000));   // (40 secondi dell'app: il giro della presa almeno 4 volte)
  check(disegni.some((d) => d.h1 === "PC non raggiungibile"), `la schermata «PC non raggiungibile» c'è (${disegni.map((d) => d.h1).join(" → ")})`);
  check(disegni.length >= 2 && !disegni.some((d) => d.uguale), `ogni ridisegno cambia qualcosa: niente ridisegni uguali mentre la presa si rifà (${disegni.length} ridisegni, ${disegni.filter((d) => d.uguale).length} uguali)`);
  const APP = readFileSync(join(radice, "public/ponte/app.js"), "utf8");
  check(/const senza = S\.fase !== "pronta" && S\.vista\.nome !== "dispositivi";\n\s*if \(senza && tutto === disegnata\) return;/.test(APP), "solo le schermate senza sessione (in sessione i ritocchi, ritoccaCta e ritoccaRiep, cambiano la pagina fuori da render)");
} finally {
  await relay.chiudi?.();
}
console.log(`\ntelefono-ridisegni: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
