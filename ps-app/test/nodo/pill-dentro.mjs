#!/usr/bin/env node
/*
 * La pill (con la striscia, i suoi bottoni e la riga del foglio «POC» sotto) e la finestra del pannello: sempre
 * tutte dentro la pagina che si vede (3.97.1). La foto del medico: zoom grande o finestra stretta, la pill
 * marrone «! Fogli NO… / la stamp…» e il bottoncino «POC» tagliati dal bordo destro, accanto alla barra di
 * scorrimento: la posizione salvata (trascinata in una finestra larga) si fermava a innerWidth − 80 — barra
 * compresa — e la striscia è larga 380 px.
 * Le funzioni VERE (vistaPagina, dentroVista in 41-pannello-base.js; dentroSchermo in 53-panel-finestra.js),
 * su una pagina finta che fa i conti del posto come Chrome (left/right/top in px o vw, larghezza in vw):
 *   1366×768 e 1024×600, a zoom 100, 150, 200 %, con e senza la barra di scorrimento (15 px);
 *   la pill all'angolo, la pill salvata a destra in una finestra larga, la finestra «Affianca»;
 *   la finestra che si stringe a pagina aperta (resize, anche lo zoom); la posizione salvata non cambia.
 * (npm run test:nodo; la prova nel browser vero: scratchpad/pill-fuori.mjs, vedi il resoconto della 3.97.1)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const core = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "core");
const leggi = (f) => readFileSync(join(core, f), "utf8");
const taglia = (src, da, a) => {
  const i = src.indexOf(da), j = src.indexOf(a, i + 1);
  if (i < 0 || j < 0) throw new Error(`${da}: non trovato`);
  return src.slice(i, j);
};
const GEO = taglia(leggi("41-pannello-base.js"), "  function vistaPagina(", "  const PASSAGGIO_APRE_MS");
const DENTRO = taglia(leggi("53-panel-finestra.js"), "    dentroSchermo() {", "    // Trascinare: la pill");

// ---- una pagina finta: la finestra (innerWidth/Height), la barra di scorrimento, i riquadri che si piazzano da soli
function pagina({ iw, ih, barra = 0, quirks = true }) {
  const win = { innerWidth: iw, innerHeight: ih };
  const cw = () => win.innerWidth - barra;
  const radice = { clientWidth: 0, clientHeight: 0 };
  Object.defineProperty(radice, "clientWidth", { get: () => cw() });
  Object.defineProperty(radice, "clientHeight", { get: () => win.innerHeight });
  // (in quirks la misura è del <body>; la radice ha quella della pagina intera: se la si leggesse, sarebbe sbagliata)
  const document = quirks ? { compatMode: "BackCompat", body: radice, documentElement: { clientWidth: 4000, clientHeight: 4000 } }
    : { compatMode: "CSS1Compat", documentElement: radice };
  const px = (v) => {
    if (v == null || v === "" || v === "auto") return null;
    const m = /^(-?[\d.]+)(px|vw|vh)$/.exec(String(v).trim());
    if (!m) throw new Error("unità: " + v);
    return m[2] === "px" ? +m[1] : m[2] === "vw" ? (+m[1] * win.innerWidth) / 100 : (+m[1] * win.innerHeight) / 100;
  };
  // un .wrap: fixed; di partenza in alto a destra (right 10 px, dentro la barra: come un fixed vero)
  function wrap({ stile = "", w, h, win: finestra = false, figli = [] }) {
    const style = {};
    const leggiStile = (s) => { for (const k of Object.keys(style)) delete style[k]; for (const p of s.split(";")) { const [k, v] = p.split(":").map((x) => x && x.trim()); if (k) style[k] = v; } };
    leggiStile(stile);
    const scrivi = () => Object.entries(style).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}: ${v};`).join(" ");
    const el = {
      dataset: {}, style: new Proxy(style, { set: (o, k, v) => { o[k] = v; return true; } }),
      classList: { contains: (c) => (c === "win" ? finestra : false) },
      getAttribute: (k) => (k === "style" ? scrivi() : null),
      setAttribute: (k, v) => { if (k === "style") leggiStile(v); },
      getBoundingClientRect() {
        const larg = px(style.width) ?? w, alt = px(style.height) ?? h;
        const l = px(style.left), r = px(style.right);
        const left = l != null ? l : cw() - (r ?? 10) - larg;
        const top = px(style.top) ?? 10;
        return { left, top, right: left + larg, bottom: top + alt, width: larg, height: alt };
      },
      querySelectorAll: () => figli.map((f) => ({ classList: { contains: (c) => c === f.classe }, getBoundingClientRect: () => {
        const r = el.getBoundingClientRect();
        return { left: r.left + f.dx, top: r.top + f.dy, right: r.left + f.dx + f.w, bottom: r.top + f.dy + f.h, width: f.w, height: f.h };
      } })),
    };
    return el;
  }
  return { win, document, wrap, cw };
}
function crea(p) {
  return new Function("window", "document", "innerWidth", "innerHeight", "TABELLONE", `${GEO}\nreturn { vistaPagina, dentroVista, BORDO_PILL, metodo: { ${DENTRO} } };`)(
    p.win, p.document, p.win.innerWidth, p.win.innerHeight, false);
}

console.log("\npill-dentro (a) · le parti pure");
{
  const p = pagina({ iw: 911, ih: 512, barra: 15 });
  const G = crea(p);
  check(G.vistaPagina().w === 896 && G.vistaPagina().h === 512, "la vista: senza la barra di scorrimento (in quirks dal <body>)");
  const q = pagina({ iw: 911, ih: 512, barra: 15, quirks: false });
  check(crea(q).vistaPagina().w === 896, "…e in una pagina normale dalla radice");
  const v = { w: 896, h: 512 };
  check(JSON.stringify(G.dentroVista({ left: 831, top: 60, w: 380, h: 96 }, v)) === JSON.stringify({ left: 508, top: 60 }), "salvata oltre il bordo: spostata quanto basta, a 8 px dal bordo");
  check(JSON.stringify(G.dentroVista({ left: 100, top: 60, w: 380, h: 96 }, v)) === JSON.stringify({ left: 100, top: 60 }), "già dentro: non si muove");
  check(G.dentroVista({ left: -40, top: -5, w: 100, h: 40 }, v).left === 8 && G.dentroVista({ left: -40, top: -5, w: 100, h: 40 }, v).top === 8, "oltre il bordo sinistro o in alto: dentro");
  check(G.dentroVista({ left: 300, top: 0, w: 2000, h: 40 }, v).left === 8, "più larga della vista: dal margine sinistro");
}

console.log("\npill-dentro (b) · la pill e la finestra, alle misure e agli zoom del PS");
{
  // la striscia: la pill (380 × 70), «Ristampa» accanto, la riga del foglio «POC» sotto (168 × 26)
  const figliPill = [{ classe: "strip", dx: 0, dy: 0, w: 380, h: 70 }, { classe: "pill", dx: 0, dy: 0, w: 380, h: 70 }, { classe: "pjobs", dx: 0, dy: 74, w: 168, h: 26 }];
  for (const [W, H] of [[1366, 768], [1024, 600]]) {
    for (const z of [1, 1.5, 2]) {
      for (const barra of [15, 0]) {
        const iw = Math.round(W / z), ih = Math.round(H / z);
        const fuori = [];
        for (const [nome, stile] of [["all'angolo", ""], ["salvata a destra (1250 px, da una finestra larga)", "left:1250px;top:60px;right:auto;"], ["salvata oltre il bordo in basso", "left:600px;top:2000px;right:auto;"]]) {
          const p = pagina({ iw, ih, barra });
          const G = crea(p);
          const w = p.wrap({ stile, w: 380, h: 100, figli: figliPill });
          G.metodo.root = { querySelectorAll: () => [w] };
          G.metodo.dentroSchermo();
          const r = w.getBoundingClientRect();
          const tutto = { l: r.left, t: r.top, r: r.left + 380, b: r.top + 100 };
          if (!(tutto.l >= 8 - 0.5 && tutto.t >= 8 - 0.5 && tutto.r <= p.cw() - 8 + 0.5 && tutto.b <= ih - 8 + 0.5)) fuori.push(`${nome}: ${Math.round(tutto.l)}–${Math.round(tutto.r)} di ${p.cw()}`);
        }
        // la finestra «Affianca» (x 0.63, larga almeno 380 px): mai oltre il bordo, mai più grande della vista
        const p = pagina({ iw, ih, barra });
        const G = crea(p);
        const larga = Math.max(0.36, 380 / iw), alta = Math.max(0.96, 320 / ih);
        const f = p.wrap({ stile: `left:63vw;top:2vh;width:${larga * 100}vw;height:${alta * 100}vh;right:auto;`, w: 0, h: 0, win: true });
        G.metodo.root = { querySelectorAll: () => [f] };
        G.metodo.dentroSchermo();
        const q = f.getBoundingClientRect();
        if (!(q.left >= -0.5 && q.top >= -0.5 && q.right <= p.cw() + 0.5 && q.bottom <= ih + 0.5)) fuori.push(`finestra: ${Math.round(q.left)}–${Math.round(q.right)} × ${Math.round(q.top)}–${Math.round(q.bottom)} di ${p.cw()}×${ih}`);
        check(!fuori.length, `${W}×${H} a ${Math.round(z * 100)} %, ${barra ? "con" : "senza"} la barra (vista ${iw - barra}×${ih}): pill all'angolo, pill salvata, finestra — tutte dentro${fuori.length ? ` — FUORI: ${fuori.join("; ")}` : ""}`);
      }
    }
  }
}

console.log("\npill-dentro (c) · la finestra si stringe a pagina aperta, e si riallarga");
{
  const p = pagina({ iw: 1366, ih: 768, barra: 15 });
  const G = crea(p);
  const w = p.wrap({ stile: "left:900px;top:60px;right:auto;", w: 380, h: 100 });
  G.metodo.root = { querySelectorAll: () => [w] };
  G.metodo.dentroSchermo();
  check(w.getBoundingClientRect().left === 900, "larga: la pill è dove l'hai messa");
  p.win.innerWidth = 683; p.win.innerHeight = 384;   // zoom 200 %: Chrome manda «resize»
  G.metodo.dentroSchermo();
  const r = w.getBoundingClientRect();
  check(r.right <= 668 - 8 + 0.5 && r.left >= 8, `stretta: rientra (${Math.round(r.left)}–${Math.round(r.right)} di 668)`);
  p.win.innerWidth = 1366; p.win.innerHeight = 768;
  G.metodo.dentroSchermo();
  check(w.getBoundingClientRect().left === 900, "di nuovo larga: torna dove l'avevi messa (la posizione salvata non si tocca)");
  const S = leggi("42-panel-classe.js"), V = leggi("45-panel-viste.js"), F = leggi("53-panel-finestra.js");
  check(/addEventListener\("resize", \(\) => \{ try \{ this\.dentroSchermo\(\); \}/.test(S), "a ogni «resize» (anche lo zoom), di nuovo dentro");
  check(/this\.dentroSchermo\(\);/.test(taglia(V, "    render() {", "    // A che punto è il giro")), "a ogni disegno, di nuovo dentro");
  check(/const p = dentroVista\(\{ left: ox \+ ev\.clientX - sx/.test(F) && !/vw - 80/.test(F), "trascinata: si ferma dentro la pagina vera (mai più innerWidth − 80)");
}

console.log(`\npill-dentro: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
