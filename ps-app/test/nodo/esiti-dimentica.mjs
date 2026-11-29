#!/usr/bin/env node
/*
 * Gli esiti che il service worker tiene un minuto (ponteEsitiRiuso, dalla 3.93) dopo «Dimentica i dati…» e dopo
 * il logout del gestionale (ponteAzzera): non si ridanno più. Prima restavano in memoria fino a un minuto, e una
 * domanda «esiti» del telefono (ricollegato) riceveva la tabella e i testi di prima senza che nessuno guardasse
 * se il paziente c'era ancora. Il codice VERO di ponte-sw.js, con un chrome finto. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const PS = readFileSync(process.env.SRC_PONTE_SW || join(radice, "ps-app/extension/ponte-sw.js"), "utf8");
const taglia = (src, da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${da}: non trovato`);
  return src.slice(i, j);
};
const azzera = taglia(PS, "async function ponteAzzera(", "async function ponteChiSono(");
const blocco = taglia(PS, "const PONTE_ESITI_RIUSO = ", "// I PDF dei referti salvati sul PC");

const mem = { local: {}, session: { "ponte.operatore": { nome: "X" } } };
const area = (m) => ({ get: async (k) => ({ [k]: m[k] }), set: async (o) => { Object.assign(m, o); }, remove: async (k) => { for (const x of [].concat(k)) delete m[x]; } });
const chrome = { storage: { local: area(mem.local), session: area(mem.session) } };
let ora = 1_800_000_000_000;
let lascia = null;   // la pagina del paziente, trattenuta: un controllo partito prima di «Dimentica»
const F = new Function("chrome", "PONTE_AZZERATO", "PONTE_OPERATORE", "ponteSuScheda", "ponteConLista", "ponteOffriPdf", "ponteInvia", "ponteOccupato",
  "ponteNota", "ponteScriviStato", "ponteOra", "corto", "ponteEpDi", "PONTE_OCCUPATO",
  azzera + blocco + "\nreturn { ponteAzzera, ponteEsitiDomanda, ponteEsitiRiuso, ponteEsitiPieni };")(
  chrome, "ponte.azzerato", "ponte.operatore",
  async (cmd, a) => (a.copia ? { ok: false, senzaCopia: true } : lascia ? new Promise((r) => { lascia = r; }) : { ok: true, dati: { ep: a.ep, tabella: { Hb: 9 }, referti: [{ id: "r1", testo: "ROSSI" }] } }),
  async (d, a, fai) => fai(a), async (s, r) => r, async () => {}, async () => false, () => {}, async () => {},
  () => ora, (x) => String(x || ""), (r, ep) => ep, "occupato");

console.log("\nesiti-dimentica · gli esiti tenuti un minuto non sopravvivono a «Dimentica i dati…» né al logout");
const r1 = await F.ponteEsitiDomanda({}, { cmd: "esiti", ep: "E7" }, { ep: "E7", copia: true });
check(r1.ok && r1.dati.tabella && F.ponteEsitiRiuso("E7"), "(un controllo appena fatto si tiene un minuto)");
await F.ponteAzzera();
check(F.ponteEsitiRiuso("E7") === null, "«Dimentica i dati…» / logout: gli esiti tenuti in memoria vanno via subito");
check(!("ponte.operatore" in mem.session) && Number(mem.local["ponte.azzerato"]) === 1, "(e come prima: chi era nel gestionale via, il contatore avanza)");
// un controllo partito prima e finito dopo: non si tiene
lascia = true;
const inVolo = F.ponteEsitiPieni({}, { cmd: "esiti", ep: "E8" }, { ep: "E8" });
await new Promise((r) => setTimeout(r, 0));
await F.ponteAzzera();
lascia({ ok: true, dati: { ep: "E8", tabella: { Hb: 9 }, referti: [] } });
lascia = null;
await inVolo;
check(F.ponteEsitiRiuso("E8") === null, "un controllo partito prima di «Dimentica» e finito dopo: non si tiene");
const r2 = await F.ponteEsitiDomanda({}, { cmd: "esiti", ep: "E8" }, { ep: "E8", copia: true });
check(r2.ok && F.ponteEsitiRiuso("E8"), "dopo, i controlli nuovi si tengono come sempre");

console.log(`\nesiti-dimentica: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
