#!/usr/bin/env node
/*
 * Le pill dei profili (Base PS, Epatico, Coag POC, Coag) e la selezione — statoPill in 29-catalogo.js,
 * statoProfili/togglePreset in 43-panel-selezione.js, e la stessa statoPill in public/ponte/app.js.
 * Il medico: «se scelgo "dolore addominale" mi mette la coagulazione del laboratorio centrale, ma la pill
 * non è selezionata, e devo toglierli a mano». «Coag» chiedeva TUTTI e tre i suoi esami per accendersi
 * (PT, PTT, fibrinogeno) e il pacchetto ne mette due; toccarla aggiungeva il fibrinogeno.
 *  · ogni pacchetto-quesito: ogni esame scelto che è di una pill la accende (piena o parziale), e il tocco
 *    sulla pill toglie quegli esami e nient'altro; quello che si ordina (le chiavi) non cambia;
 *  · «Dolore addominale» → «Coag 2/3», un tocco toglie PT e PTT del laboratorio e basta;
 *  · la variante: PT del laboratorio per «Coag POC» conta solo se «Coag» non c'è, e lo dice («lab centrale»);
 *  · un esame di due pill: una pill completa se lo tiene;
 *  · il telefono: la stessa statoPill, testo uguale, e le varianti che gli manda ponteCatalogo.
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const qui = dirname(fileURLToPath(import.meta.url));
const core = join(qui, "..", "..", "src", "core");
const leggi = (f) => readFileSync(join(core, f), "utf8");
const taglia = (src, da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${da}: non trovato`);
  return src.slice(i, j);
};
const CATALOGO = JSON.parse(readFileSync(join(qui, "..", "..", "src", "catalog.json"), "utf8"));
const INTEST = taglia(leggi("00-intestazione.js"), "  const RES = {", "  // Embedded catalog");
const CATAL = leggi("29-catalogo.js");
const SEL = leggi("43-panel-selezione.js");
const METODI = taglia(SEL, "    statoProfili(", "    log(line) {");
const APP = readFileSync(join(qui, "..", "..", "..", "public", "ponte", "app.js"), "utf8");

function mondo(senza = []) {
  const cat = JSON.parse(JSON.stringify(CATALOGO));
  for (const [r, c] of senza) delete cat[r].items[c];
  const memoria = {};
  const store = { get: (k, d) => (k in memoria ? memoria[k] : d), set: (k, v) => { memoria[k] = v; } };
  return new Function("EMBEDDED_CATALOG", "store", `
    ${INTEST}
    const RADIO_SET = [RES.RX, RES.ECO, RES.RMN, RES.TAC];
    const shortLabel = (l) => String(l).replace(/\\s*\\([\\w./-]*\\)\\s*$/, "");
    const encodeW1252Component = encodeURIComponent;
    const pacchettoImparato = () => null;
    const now = () => "";
    ${taglia(leggi("05-utili.js"), "  const esc = ", "\n")}
    ${CATAL}
    class P {
      constructor() { this.selected = new Map(); this.pkgDa = new Set(); this.pacchetto = ""; this._q = ""; }
      persistUi() {} render() {} log() {}
      key(res, code) { return res + ":" + code; }
      isSel(res, code) { return this.selected.has(this.key(res, code)); }
      metti(r, c) { this.selected.set(this.key(r, c), { res: r, code: c }); }
      ${METODI}
    }
    return { P, PRESETS, PACCHETTI, RES, SINGLES, statoPill, variantiPill, fullCatalog };`)(cat, store);
}

const M = mondo();
const { P, PRESETS, PACCHETTI, RES } = M;
const nomeP = (n) => PRESETS.find((p) => p.name === n);
const chiaviDi = (pn) => [...pn.selected.keys()].sort();

console.log("\npill-esami (a) · la causa: «Dolore addominale» e «Coag»");
{
  const pn = new P();
  pn.scegliQuesito("Dolore addominale");
  const st = pn.statoProfili().get(nomeP("Coag"));
  check(pn.isSel(RES.URGENZE, "181") && pn.isSel(RES.URGENZE, "54") && !pn.isSel(RES.URGENZE, "258"), "il pacchetto mette PT 181 e PTT 54 del laboratorio, non il fibrinogeno 258 (come prima)");
  check(st.accesa && !st.piena && st.n === 2 && st.tot === 3 && !st.dove, "«Coag» parziale, 2/3, senza «lab centrale» (è la sua risorsa)");
  check(!pn.statoProfili().get(nomeP("Coag POC")).accesa, "«Coag POC» resta spenta: c'è la pill del laboratorio, i 181/54 sono suoi");
  const html = pn.pillProfilo(nomeP("Coag"), PRESETS.indexOf(nomeP("Coag")), st);
  check(/class="chip preset parz"/.test(html) && /2\/3/.test(html) && /aria-pressed="mixed"/.test(html), "la pill disegnata: .parz, «2/3», aria-pressed mixed");
  const prima = chiaviDi(pn);
  pn.togglePreset(nomeP("Coag"));
  const dopo = chiaviDi(pn);
  check(prima.filter((k) => !dopo.includes(k)).sort().join() === [`${RES.URGENZE}:181`, `${RES.URGENZE}:54`].sort().join() && dopo.every((k) => prima.includes(k)),
    "un tocco toglie PT e PTT del laboratorio, e nient'altro (il fibrinogeno non entra)");
  check(!pn.statoProfili().get(nomeP("Coag")).accesa, "…e «Coag» si spegne");
  pn.togglePreset(nomeP("Coag"));
  check(["181", "54", "258"].every((c) => pn.isSel(RES.URGENZE, c)), "spenta, un tocco mette i suoi tre (come prima)");
  check(pn.statoProfili().get(nomeP("Coag")).piena, "…e si accende piena");
}

console.log("\npill-esami (b) · ogni pacchetto contro ogni pill");
{
  const colpite = [];
  for (const pk of PACCHETTI) {
    const base = new P();
    base.scegliQuesito(pk.q);
    const messe = chiaviDi(base);
    check(messe.join() === pk.items.map(([r, c]) => `${r}:${c}`).sort().join(), `«${pk.q}»: mette esattamente i suoi ${pk.items.length} esami (quello che si ordina non cambia)`);
    const stati = base.statoProfili();
    // ogni esame scelto che è di una pill (anche come variante) la accende
    for (const k of messe) {
      const di = [...stati].filter(([p]) => p.items.some(([r, c]) => `${r}:${c}` === k));
      if (!di.length) continue;
      check(di.some(([, st]) => st.accesa && st.chiavi.includes(k)), `«${pk.q}»: ${k} accende ${di.map(([p]) => p.name).join("/")}`);
    }
    for (const [p, st] of stati) {
      if (!st.accesa) continue;
      if (!st.piena) colpite.push(`${pk.q} → ${p.name} ${st.n}/${st.tot}`);
      const pn = new P();
      pn.scegliQuesito(pk.q);
      const prima = chiaviDi(pn);
      pn.togglePreset(p);
      const dopo = chiaviDi(pn);
      const tolte = prima.filter((k) => !dopo.includes(k)).sort();
      check(tolte.join() === [...st.via].sort().join() && dopo.every((k) => prima.includes(k)) && tolte.length === st.chiavi.length,
        `«${pk.q}» + tocco su «${p.name}» (${st.piena ? "piena" : `${st.n}/${st.tot}`}): toglie ${tolte.length} esami, solo i suoi`);
      check(!pn.statoProfili().get(p).accesa, `…e «${p.name}» si spegne`);
    }
  }
  console.log("    (le pill che prima restavano spente: " + colpite.join("; ") + ")");
  check(colpite.includes("Dolore addominale → Coag 2/3"), "fra le colpite: «Dolore addominale» → «Coag» 2/3");
  check(colpite.includes("Dolore toracico → Coag POC 2/3") && colpite.includes("Dispnea → Coag POC 2/3"), "e «Coag POC» 2/3 per «Dolore toracico» e «Dispnea» (PT, PTT POC; niente fibrinogeno)");
  check(colpite.includes("Dispnea → Base PS 2/3"), "e «Base PS» 2/3 per «Dispnea» (l'EGA arteriosa al posto della venosa: un altro esame, non una variante)");
}

console.log("\npill-esami (c) · la variante: «lab centrale» quando la pill del laboratorio non c'è");
{
  const M2 = mondo([[RES.URGENZE, "258"], [RES.CENTRAL, "258"]]);   // a questo computer manca il fibrinogeno del laboratorio: niente «Coag»
  const pn = new M2.P();
  pn.scegliQuesito("Dolore addominale");
  const stati = pn.statoProfili();
  const coag = M2.PRESETS.find((p) => p.name === "Coag"), poc = M2.PRESETS.find((p) => p.name === "Coag POC");
  check(!stati.has(coag), "«Coag» non si mostra (il catalogo non ha tutti i suoi esami)");
  const st = stati.get(poc);
  check(st.accesa && st.n === 2 && st.tot === 3 && st.dove === "Lab centrale", "«Coag POC» parziale 2/3, «lab centrale»: PT e PTT del laboratorio sono le sue varianti");
  const html = pn.pillProfilo(poc, M2.PRESETS.indexOf(poc), st);
  check(/lab centrale/.test(html) && /2\/3/.test(html) && /title="Ci sono 2 di 3: PT, PTT \(lab centrale\)/.test(html), "sulla pill «· lab centrale», e nel titolo");
  const prima = chiaviDi(pn);
  pn.togglePreset(poc);
  const tolte = prima.filter((k) => !pn.selected.has(k)).sort();
  check(tolte.join() === [`${RES.URGENZE}:181`, `${RES.URGENZE}:54`].sort().join(), "il tocco toglie i 181/54 del laboratorio, nella loro variante");
  check(!pn.isSel(RES.POC, "220") && !pn.isSel(RES.POC, "134"), "…e non mette la coagulazione POC al loro posto");
  // la variante del laboratorio centrale con la pill «Coag» in vista: stessa risorsa corta, nessun «dove»
  const pz = new P();
  pz.metti(RES.CENTRAL, "181");
  const sz = pz.statoProfili().get(nomeP("Coag"));
  check(sz.accesa && sz.n === 1 && !sz.dove && !pz.statoProfili().get(nomeP("Coag POC")).accesa, "PT dal laboratorio (00130001P): «Coag» 1/3, senza «dove» (è lo stesso «Lab centrale»)");
}

console.log("\npill-esami (d) · un esame di due pill");
{
  const { statoPill } = M;
  const A = "L:1", B = "L:2", C = "L:3", D = "L:4";
  const profili = [{ items: [A, B] }, { items: [B, C, D] }];
  let s = statoPill(profili, [A, B], {});
  check(s[0].piena && !s[1].accesa, "X {A,B} completa si tiene B: Y {B,C,D} non si accende per un esame che sta lì per X");
  check(s[0].via.join() === "L:1,L:2", "…e il tocco su X toglie A e B");
  s = statoPill(profili, [A, B, C, D], {});
  check(s[0].piena && s[1].piena, "tutte e due complete: tutte e due accese");
  check(s[0].via.join() === A && s[1].via.join() === [C, D].join(), "…il tocco su una non toglie B da sotto l'altra");
  s = statoPill(profili, [B, C], {});
  check(s[0].accesa && s[1].accesa && s[0].n === 1 && s[1].n === 2, "due parziali: B conta per tutte e due");
  check(s[0].via.join() === B, "…e il tocco su X lo toglie (Y passa da 2/3 a 1/3, in vista)");
  const dentro = [{ items: [A] }, { items: [A, B] }];
  s = statoPill(dentro, [A, B], {});
  check(s[0].piena && s[1].piena && s[0].via.join() === A, "una pill tutta dentro un'altra completa: il tocco toglie lo stesso (non resta bloccata)");
  // esatta prima della variante
  s = statoPill([{ items: ["P:1"] }, { items: ["U:1"] }], ["U:1"], { "U:1": [[0, "P:1", "Lab"]] });
  check(!s[0].accesa && s[1].piena, "un codice che una pill ha proprio: le varianti non contano");
  s = statoPill([{ items: ["P:1", "P:2"] }], ["U:1"], { "U:1": [[0, "P:1", "Lab"]] });
  check(s[0].accesa && s[0].n === 1 && s[0].dove === "Lab" && s[0].via.join() === "U:1", "nessuna pill col codice: la variante accende, col «dove»");
}

console.log("\npill-esami (e) · il telefono: la stessa statoPill, e le varianti da ponteCatalogo");
{
  const blocco = (t) => taglia(t, "  //@statoPill-inizio", "  //@statoPill-fine");
  check(blocco(CATAL) === blocco(APP), "public/ponte/app.js ha la stessa statoPill, riga per riga");
  check(/function togglaProfilo\(ep, pr\)[\s\S]{0,300}st\.accesa\) for \(const k of st\.via\)/.test(APP), "togglaProfilo: accesa o parziale toglie `via`, spenta mette i suoi");
  check(/statoPill\(tutti\.map\(\(p\) => \(\{ items: p\.esami \}\)\), selDi\(ep\)\.esami, c && c\.pillVarianti\)/.test(APP), "il telefono conta i profili di tutti i gruppi insieme, con pillVarianti del PC");
  const PONTE = leggi("75-ponte.js");
  check(/const profili = gruppi\.flatMap\(\(g\) => g\.profili\.map\(\(p\) => \(\{ items: p\.esami \}\)\)\);\s*const pillVarianti = variantiPill\(profili, Object\.keys\(nomi\), cat\);/.test(PONTE),
    "ponteCatalogo: le varianti delle chiavi che il telefono conosce, profili nello stesso ordine del telefono");
  // con l'ordine dei gruppi del telefono: Coag POC (gruppo POC), Coag (gruppo Lab centrale), senza la «Coag» del laboratorio
  const M2 = mondo([[RES.URGENZE, "258"], [RES.CENTRAL, "258"]]);
  const vis = M2.PRESETS.filter((p) => p.items.every(([r, c]) => M2.fullCatalog()[r]?.items?.[c]));
  const profili = vis.map((p) => ({ items: p.items.map(([r, c]) => `${r}:${c}`) }));
  const nomi = [...new Set([...M2.PACCHETTI.flatMap((p) => p.items), ...M2.SINGLES, ...vis.flatMap((p) => p.items)].map(([r, c]) => `${r}:${c}`))];
  const v = M2.variantiPill(profili, nomi);
  const iPoc = vis.findIndex((p) => p.name === "Coag POC");
  check(JSON.stringify(v[`${RES.URGENZE}:181`]) === JSON.stringify([[iPoc, `${RES.POC}:220`, "Lab centrale"]]), "PT 181 del laboratorio → variante di PT POC 220, «Lab centrale»");
  const sel = new Set(M2.PACCHETTI.find((p) => p.q === "Dolore addominale").items.map(([r, c]) => `${r}:${c}`));
  const st = M2.statoPill(profili, sel, v)[iPoc];
  check(st.n === 2 && st.dove === "Lab centrale", "sul telefono, «Dol add»: «Coag POC 2/3 · lab centrale»");
  check(!v[`${RES.RX}:36`], "la radiologia non ha varianti");
}

console.log(`\npill-esami: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
