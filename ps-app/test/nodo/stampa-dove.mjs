#!/usr/bin/env node
/*
 * «Dove stampa» è deciso in un posto solo (PsaArchivio.staDecidi, pubblicato dal service worker): la stampantina
 * del pannello, il bottone dell'ordine, dove va una Conferma (70-stampa.js → bg.js, stampaDove), l'etichetta
 * libera (etichetta-sw.js) e il telefono (il `stampa` del catalogo, public/ponte/app.js) lo mostrano e basta.
 * È un riordino: per ogni situazione della tabella le parole e le destinazioni devono essere QUELLE di prima.
 * «Prima» è un'istantanea presa facendo girare il codice di e710668 (3.93.0) sugli stessi ingressi, accanto:
 * stampa-dove.json (`node test/nodo/stampa-dove.mjs --istantanea`, da git, la rifà). (npm run test:nodo)
 */
process.env.TZ = "Europe/Rome";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const radice = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const BASE = "e710668";
const FILE = { archivio: "ps-app/extension/archivio.js", bg: "ps-app/extension/bg.js", ponte: "ps-app/extension/ponte-sw.js", eti: "ps-app/extension/etichetta-sw.js",
  classe: "ps-app/src/core/42-panel-classe.js", stampa: "ps-app/src/core/70-stampa.js", app: "public/ponte/app.js" };
const daDisco = (f) => readFileSync(join(radice, f), "utf8");
const daGit = (f) => execFileSync("git", ["show", `${BASE}:${f}`], { cwd: radice, encoding: "utf8", maxBuffer: 64e6 });
const fra = (s, da, a) => { const i = s.indexOf(da), j = s.indexOf(a, i + 1); if (i < 0 || j < 0) throw new Error("non trovato: " + da); return s.slice(i, j); };

// l'orologio fermo: le ore («si toglie alle 20:15») sono le stesse a ogni corsa
const ORA = Date.UTC(2026, 10, 29, 13, 0, 0);
Date.now = () => ORA;
const H = 3600e3;

// ------------------------------------------------------------------ le situazioni
const sta = (id, nome, x = {}) => ({ id, nome, codice: x.codice || "100" + id.slice(-3).padStart(3, "0"), dal: x.dal || ORA - 5 * H, via: "tel", ...x });
const PR = { etichette: "Zebra ZD421", a4: "HP A4" };
const SITUAZIONI = [
  ["nessuna stazione", { stampa: { ...PR } }],
  ["nessuna stazione, senza stampanti qui", { stampa: {} }],
  ["una stazione, scelta", { stampa: { ...PR, dove: "stazione", doveSta: "aaaaaaaa" }, coppie: [sta("aaaaaaaa", "Infermeria")], presenti: ["aaaaaaaa"] }],
  ["una stazione, non scelta", { stampa: { ...PR, dove: "qui" }, coppie: [sta("aaaaaaaa", "Infermeria")], presenti: ["aaaaaaaa"] }],
  ["una stazione, scelta di prima (senza doveSta)", { stampa: { ...PR, dove: "stazione" }, coppie: [sta("aaaaaaaa", "Infermeria")], presenti: ["aaaaaaaa"] }],
  ["due stazioni, una scelta", { stampa: { ...PR, dove: "stazione", doveSta: "bbbbbbbb" }, coppie: [sta("aaaaaaaa", "Infermeria", { fino: ORA + 7 * H }), sta("bbbbbbbb", "PC Sala 2", { dal: ORA - 4 * H })], presenti: ["aaaaaaaa", "bbbbbbbb"] }],
  ["due stazioni, nessuna scelta", { stampa: { ...PR, dove: "qui" }, coppie: [sta("aaaaaaaa", "Infermeria"), sta("bbbbbbbb", "PC Sala 2", { dal: ORA - 4 * H })], presenti: ["aaaaaaaa"] }],
  ["due stazioni, scelta di prima (senza doveSta)", { stampa: { ...PR, dove: "stazione" }, coppie: [sta("aaaaaaaa", "Infermeria"), sta("bbbbbbbb", "PC Sala 2", { dal: ORA - 4 * H })], presenti: ["aaaaaaaa", "bbbbbbbb"] }],
  ["la scelta scollegata (revocata), ne resta un'altra", { stampa: { ...PR, dove: "stazione", doveSta: "aaaaaaaa" }, coppie: [sta("aaaaaaaa", "Infermeria", { revoca: ORA - H }), sta("bbbbbbbb", "PC Sala 2", { dal: ORA - 4 * H })], presenti: ["bbbbbbbb"] }],
  ["la scelta scollegata, l'unica", { stampa: { ...PR, dove: "stazione", doveSta: "aaaaaaaa" }, coppie: [sta("aaaaaaaa", "Infermeria", { revoca: ORA - H })], presenti: [] }],
  ["la scelta oltre `fino` (si è tolta), con l'avviso", { stampa: { ...PR, dove: "stazione", doveSta: "aaaaaaaa" }, coppie: [sta("aaaaaaaa", "Infermeria", { fino: ORA - H })], presenti: [],
    avviso: { ts: ORA - 0.5 * H, testo: "Infermeria si è tolta da sola: ora si stampa su questo PC" } }],
  ["l'avviso di ieri (oltre le 12 ore)", { stampa: { ...PR, dove: "qui" }, avviso: { ts: ORA - 13 * H, testo: "Infermeria si è tolta da sola: ora si stampa su questo PC" } }],
  ["la scelta che non risponde", { stampa: { ...PR, dove: "stazione", doveSta: "aaaaaaaa" }, coppie: [sta("aaaaaaaa", "Infermeria"), sta("bbbbbbbb", "PC Sala 2", { dal: ORA - 4 * H })], presenti: ["bbbbbbbb"] }],
  ["una sola, che non risponde", { stampa: { ...PR, dove: "stazione", doveSta: "aaaaaaaa" }, coppie: [sta("aaaaaaaa", "Infermeria")], presenti: [] }],
  ["un alias (il nome dato su questo PC)", { stampa: { ...PR, dove: "stazione", doveSta: "aaaaaaaa" }, coppie: [sta("aaaaaaaa", "Infermeria", { alias: "OBI" })], presenti: ["aaaaaaaa"] }],
  ["due nomi uguali (le ultime tre cifre)", { stampa: { ...PR, dove: "stazione", doveSta: "bbbbbbbb" }, coppie: [sta("aaaaaaaa", "Infermeria", { codice: "123482" }), sta("bbbbbbbb", "Infermeria", { codice: "555123", dal: ORA - 4 * H })], presenti: ["aaaaaaaa", "bbbbbbbb"] }],
  ["questo PC senza stampanti, scelto", { stampa: { dove: "qui" }, coppie: [sta("aaaaaaaa", "Infermeria")], presenti: ["aaaaaaaa"] }],
  ["questo PC senza stampanti, una stazione scelta", { stampa: { dove: "stazione", doveSta: "aaaaaaaa" }, coppie: [sta("aaaaaaaa", "Infermeria")], presenti: ["aaaaaaaa"] }],
];
// le memorie del telefono (per questo PC): niente, «qui», «stazione» (con una sola), una stazione, una che non c'è più
const MEMORIE = ["", "qui", "stazione", "sta:aaaaaaaa", "sta:bbbbbbbb", "sta:zzzzzzzz"];

// ------------------------------------------------------------------ chrome finto
const scegli = (o, k) => { if (k == null) return { ...o }; const ks = Array.isArray(k) ? k : [k]; const r = {}; for (const x of ks) if (x in o) r[x] = JSON.parse(JSON.stringify(o[x])); return r; };
const chromeDi = (disco) => ({
  storage: {
    local: { get: async (k) => scegli(disco.local, k), set: async (v) => { Object.assign(disco.local, JSON.parse(JSON.stringify(v))); } },
    session: { get: async (k) => scegli(disco.session, k), set: async (v) => { Object.assign(disco.session, JSON.parse(JSON.stringify(v))); } },
    onChanged: { addListener() {} },
  },
  runtime: { getURL: (p) => "chrome-extension://abc/" + p },
});
const corto = (s, n = 160) => String(s == null ? "" : s).slice(0, n);
const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const testo = (h) => h.replace(/<[^>]+>/g, "|").split("|").map((x) => x.trim()).filter(Boolean).join(" ");
const giri = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

// ------------------------------------------------------------------ una versione, sulle situazioni
async function calcola(F) {
  const fuori = {};
  for (const [nome, x] of SITUAZIONI) {
    const disco = { local: {}, session: {} };
    disco.local.stampa = x.stampa;
    if (x.coppie) disco.local["stazione.coppie"] = Object.fromEntries(x.coppie.map((c) => [c.id, c]));
    if (x.avviso) disco.local["stazione.avviso"] = x.avviso;
    const chrome = chromeDi(disco);
    // il service worker: archivio.js e i pezzi che decidono (bg.js, ponte-sw.js, etichetta-sw.js)
    const sw = vm.createContext({ chrome, corto, console, Date, JSON, Object, Array, Number, String, Map, Set, Promise, Math, RegExp, Error });
    vm.runInContext(F.archivio, sw);
    vm.runInContext(fra(F.bg, "async function stampaDove(", "// «Stampa qui», per un ordine"), sw);
    vm.runInContext(fra(F.ponte, "async function ponteStampaDove()", "// Dove stampano i fogli di un comando del telefono"), sw);
    vm.runInContext(fra(F.eti, "async function etichettaDove()", "async function etichettaAnteprima("), sw);
    vm.runInContext(`var PONTE_K = PsaArchivio.CHIAVE; async function stampaScelte() { const s = (await chrome.storage.local.get("stampa")).stampa; return s && s.etichette && s.a4 ? s : null; }
      async function etichettaMisura() { return [50, 37]; }`, sw);
    // la sessione delle stazioni, come la scrive stazione-sw.js (stmScriviStato): le attive col nome, e chi risponde
    const A = sw.PsaArchivio, att = A.staNomi(A.stazioni(disco.local, { ora: ORA }));
    const tutte = att.map((c) => ({ id: c.id, nome: c.nome, etichetta: c.etichetta, ...(c.alias ? { alias: c.alias } : {}), ...(Number.isFinite(c.fino) ? { fino: c.fino } : {}), dal: c.dal, via: c.via || "", codice: c.codice || "", presente: (x.presenti || []).includes(c.id) }));
    disco.session.stazione = tutte.length ? { nome: tutte[0].etichetta, dal: tutte[0].dal, via: tutte[0].via, codice: tutte[0].codice, presente: tutte[0].presente, registro: [], tutte } : null;
    if (!tutte.length) delete disco.session.stazione;
    // (dopo il riordino: il service worker pubblica la scelta decisa — la stessa lettura che fanno le pagine)
    if (typeof sw.stampaPubblica === "function") await sw.stampaPubblica();
    const conferma = await sw.stampaDove("ricordata");
    const etichetta = await sw.etichettaDove();
    const catalogo = await sw.ponteStampaDove();

    // il pannello: la sua classe vera (42-panel-classe.js), che legge come sempre (seguiStampa)
    const corpo = fra(F.classe, "    // La stazione di stampa (le stampanti dell'infermeria, su un altro PC", "    // L'app si aggiorna da sola");
    const Classe = new Function("esc", "ICO", "hasExt", "chrome", "ask", `return class { ${corpo} };`)(esc, { stampante: "🖨" }, () => true, chrome, async () => ({}));
    const p = new Classe();
    Object.assign(p, { root: { querySelector: () => null, activeElement: null }, render() {}, seguiDoppioClic() {} });
    p.seguiStampa();
    await giri();
    const chipHtml = p.chipStampa(), chip = testo(chipHtml);   // (l'html intero: anche il titolo, «adesso … non risponde», e il rosso)
    p.staPop = true;
    const menuHtml = p.staPopHtml(), menu = testo(menuHtml);
    const bottone = p.stampaDove() === "stazione" ? ` → ${p.nomeStazione()}` : "";   // (48-panel-esiti.js, «Conferma e stampa · 2 esami → Infermeria»)
    // 70-stampa.js: una Conferma va alla stazione? (poi decide bg.js, stampaDove «ricordata»)
    const alla = await new Function("hasExt", "chrome", `${fra(F.stampa, "  async function allaStazione()", "  // I fogli al service worker.")}\nreturn allaStazione;`)(() => true, chrome)();
    const confermaVa = alla ? conferma : { dest: "qui" };

    // il telefono: le sue funzioni vere (app.js), sul catalogo che il PC gli manda
    const tel = {};
    for (const mem of MEMORIE) {
      const S = { catalogo: { stampa: JSON.parse(JSON.stringify(catalogo)) }, coppia: { id: "pc1" } };
      const ls = { getItem: () => JSON.stringify({ pc1: mem }), setItem() {} };
      const f = new Function("S", "localStorage", "esc", "render", "DISP", `${fra(F.app, "  // La stazione di stampa collegata al PC (il suo nome) e dove vanno i fogli:", "  function ctaHtml(p) {")}
        return { staDi, doveDi, doveNome, staArg, stampaNo, doveHtml, foglioDove };`)(S, ls, esc, () => {}, new Map());
      const d = f.doveDi("77");
      tel[mem || "(niente)"] = { chip: testo(f.doveHtml({ ep: "77" })), conferma: f.staDi() && d === "stazione" ? ` → ${f.staDi()}` : "",
        manda: f.staDi() ? { dest: d, ...(d === "stazione" ? f.staArg() : {}) } : {}, no: f.stampaNo(), foglio: testo(f.foglioDove()), foglioHtml: f.foglioDove() };
    }
    fuori[nome] = { chip, chipHtml, menu, menuHtml, bottone, conferma: confermaVa, etichetta: { stazione: etichetta.stazione, ...(etichetta.staId ? { staId: etichetta.staId } : {}) }, catalogo, tel };
  }
  return fuori;
}

const fonti = (leggi) => Object.fromEntries(Object.entries(FILE).map(([k, f]) => [k, leggi(f)]));
if (process.argv.includes("--istantanea")) {
  console.log(JSON.stringify(await calcola(fonti(daGit)), null, 1));
  process.exit(0);
}

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const ISTANTANEA = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "stampa-dove.json"), "utf8"));
const oraPiena = await calcola(fonti(daDisco));
// (3.98.5) sotto le voci della scelta, le stampanti coi nomi che il medico ha dato loro («Etichette: Zebra ZD421 · A4: HP A4»),
// e nel catalogo del telefono `stampanti`: aggiunte, non cambiate — si tolgono per il confronto con prima, e si guardano a parte
const RIGA_ST = "Etichette: Zebra ZD421 · A4: HP A4";
const senzaSt = (v) => JSON.parse(JSON.stringify(v, (k, x) => (k === "stampanti" || k === "stazioneStampanti" ? undefined
  : typeof x === "string" ? x.replace(/<small class="stst">[^<]*<\/small>/g, "").replace(/<span class="dovest">[^<]*<\/span>/g, "").split(" " + RIGA_ST).join("") : x)));
const ora = senzaSt(oraPiena);
console.log(`\nle stesse parole e le stesse destinazioni di ${BASE}, situazione per situazione (pannello, Conferma, etichetta libera, catalogo, telefono)`);
const stesso = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const [nome] of SITUAZIONI) {
  const a = ISTANTANEA[nome], b = ora[nome];
  if (!a) { check(false, `${nome}: manca nell'istantanea`); continue; }
  const diversi = Object.keys({ ...a, ...b }).filter((k) => !stesso(a[k], b[k]));
  check(!diversi.length, `${nome}: «${b.chip}»${b.bottone ? ` · «…${b.bottone}»` : ""} · Conferma → ${b.conferma.dest}${b.conferma.destNome ? ` (${b.conferma.destNome})` : ""} · telefono «${b.tel["(niente)"].chip}»${
    diversi.length ? `\n      DIVERSI: ${diversi.map((k) => `${k}: prima ${JSON.stringify(a[k])}\n               ora   ${JSON.stringify(b[k])}`).join("\n      ")}` : ""}`);
}

console.log("\n(3.98.5) le stampanti di questo PC, coi loro nomi, sotto «Questo PC · locale» (pannello) e «PC · locale» (telefono)");
{
  const x = oraPiena["nessuna stazione"];
  check(x.menuHtml.includes(`<small class="stst">${RIGA_ST}</small>`) && x.catalogo.stampanti && x.catalogo.stampanti.etichette === "Zebra ZD421"
    && x.tel["(niente)"].foglioHtml.includes(`<span class="dovest">${RIGA_ST}</span>`), `«${RIGA_ST}»: nel menu del pannello e nel foglio «Dove stampa» del telefono`);
  const y = oraPiena["nessuna stazione, senza stampanti qui"];
  check(!/stst|dovest/.test(y.menuHtml + y.tel["(niente)"].foglioHtml), "senza stampanti scelte qui: niente riga");
}

console.log("\nla regola sta in un posto solo: gli altri la leggono");
{
  const F = fonti(daDisco);
  const pezzo = (s, da, a) => fra(s, da, a);
  check(/function staDecidi\(/.test(F.archivio) && (F.archivio.match(/staScelta\(/g) || []).length === 2, "archivio.js: staDecidi, e staScelta si usa solo lì dentro");
  const dove = pezzo(F.bg, "async function stampaDove(", "// «Stampa qui», per un ordine");
  check(/PsaArchivio\.staDecidi\(/.test(dove) && !/staScelta/.test(dove) && /chrome\.storage\.session\.set\(\{ \[K\.stampaScelta\]: sc \}\)/.test(dove),
    "bg.js: stampaDove («ricordata») segue staDecidi, e stampaPubblica la pubblica in `stampa.scelta`");
  check(/staDecidiOra\(\)/.test(pezzo(F.ponte, "async function ponteStampaDove()", "// Dove stampano i fogli di un comando")) && !/staDecidi\(/.test(pezzo(F.ponte, "async function ponteStampaDove()", "// Dove stampano i fogli di un comando")) && !/staScelta/.test(F.ponte),
    "ponte-sw.js: il catalogo del telefono viene da staDecidiOra (bg.js, che legge staDecidi)");
  check(/staDecidiOra\(\)/.test(pezzo(F.eti, "async function etichettaDove()", "async function etichettaAnteprima(")) && !/staScelta/.test(F.eti), "etichetta-sw.js: lo stesso, per l'etichetta libera");
  check((dove.match(/PsaArchivio\.staDecidi\(/g) || []).length === 1 && /async function staDecidiOra\(\)/.test(dove) && (F.bg.match(/PsaArchivio\.staDecidi\(/g) || []).length === 1 && !/stazionePubblico/.test(pezzo(F.ponte, "async function ponteStampaDove()", "// Dove stampano i fogli di un comando") + pezzo(F.eti, "async function etichettaDove()", "async function etichettaAnteprima(")),
    "bg.js: staDecidiOra è l'unico che legge storage e `presenti` e chiama staDecidi; ponte-sw.js ed etichetta-sw.js non rifanno il giro");
  const pan = pezzo(F.classe, "    // La stazione di stampa (le stampanti dell'infermeria, su un altro PC", "    // un tocco su una voce:");
  check(!/doveSta|\.dove\b|staScaduta|STA_FINO|12 \* 3600e3/.test(pan) && /"stampa\.scelta"/.test(F.classe), "42-panel-classe.js: la stampantina legge `stampa.scelta`, e non guarda più `dove`/`doveSta`, `fino`, le 12 ore");
  const alla = pezzo(F.stampa, "  async function allaStazione()", "  // I fogli al service worker.");
  check(/"stampa\.scelta"/.test(alla) && !/\.dove\b|get\("stazione"\)/.test(alla), "70-stampa.js: allaStazione legge la scelta pubblicata");
  const tel = pezzo(F.app, "  // La stazione di stampa collegata al PC (il suo nome) e dove vanno i fogli:", "  function ctaHtml(p) {");
  check((tel.match(/st\.doveSta/g) || []).length === 1 && /s\.nome === st\.stazione/.test(tel) && /function doveRisolta\(\)/.test(tel),
    "app.js: il telefono cerca la sua nell'elenco del PC, se no prende quella del PC (doveRisolta): la sua scelta, o quella che il PC mostra");
  // (l'etichetta libera ha la sua destinazione: verso la stazione anche quando i fogli vanno al PC — con più
  // stazioni il numero serve sempre, se no il PC non indovina e non stampa)
  for (const mem of ["", "qui", "sta:non-c-e-piu"]) {
    const S = { catalogo: { stampa: { stazione: "Infermeria", dove: "qui", doveSta: "", auto: true, anag: true,
      stazioni: [{ id: "s1", nome: "Infermeria", presente: true }, { id: "s2", nome: "OBI", presente: true }] } }, coppia: { id: "pc1" } };
    const ls = { getItem: () => JSON.stringify({ pc1: mem }), setItem() {} };
    const f = new Function("S", "localStorage", "esc", "render", "DISP", `${tel}
      return { doveDi, staArg, staDi };`)(S, ls, (x) => String(x), () => {}, new Map());
    check(f.doveDi("77") === "qui" && f.staArg().sta === "s1" && f.staDi() === "Infermeria",
      `due stazioni, i fogli al PC (memoria «${mem || "niente"}»): la stazione ha comunque il suo numero (${JSON.stringify(f.staArg())})`);
  }
}

console.log("\nla scelta pubblicata segue il tocco del medico (bg.js, stampaPubblica)");
{
  const disco = { local: { stampa: { ...PR, dove: "qui" }, "stazione.coppie": { aaaaaaaa: sta("aaaaaaaa", "Infermeria") } }, session: { stazione: { tutte: [{ id: "aaaaaaaa", presente: true }] } } };
  const sw = vm.createContext({ chrome: chromeDi(disco), corto, console, Date, JSON, Object, Array, Number, String, Map, Set, Promise, Math, RegExp, Error });
  vm.runInContext(daDisco(FILE.archivio), sw);
  vm.runInContext(fra(daDisco(FILE.bg), "async function stampaDove(", "// «Stampa qui», per un ordine"), sw);
  await sw.stampaPubblica();
  const a = disco.session["stampa.scelta"];
  disco.local.stampa = { ...PR, dove: "stazione", doveSta: "aaaaaaaa" };   // (staScegli: scrive solo la scelta)
  await sw.stampaPubblica();
  const b = disco.session["stampa.scelta"];
  check(a && a.dest === "qui" && a.nome === "Infermeria" && b && b.dest === "stazione" && b.sta === "aaaaaaaa" && b.presente === true && b.tutte.length === 1,
    `prima «qui» (${a && a.dest}), dopo il tocco «Infermeria», che risponde (${b && b.dest} ${b && b.sta})`);
}

console.log(`\n${ko ? "STAMPA-DOVE: " + ko + " NON VANNO" : "STAMPA-DOVE: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
