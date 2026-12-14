/*
 * Un DOM finto, quanto basta per far girare SENZA browser le funzioni vere che leggono e scrivono la riga della
 * pagina Terapia (campiRigaTer, scatoleTer, rilettaScatoleTer… in src/core/85-terapia.js) e quelle che guardano la
 * barra dei pulsanti della pagina del paziente (linkTerapia, terapiaSpenta): i tag, gli attributi, il testo; i campi
 * di un modulo (value, checked, le voci di una tendina, readOnly, disabled, maxLength, i valori «di partenza»);
 * closest e querySelectorAll per pochi selettori. Come il browser, quello che non sta in una tabella (un <input
 * hidden> fra due <td>) esce dalla riga (in un browser va prima della tabella; qui nel modulo).
 */
const VUOTI = new Set(["input", "img", "br", "hr", "meta", "link", "col", "area", "base", "wbr"]);
const TABELLA = new Set(["table", "tbody", "thead", "tfoot", "tr"]);
const DENTRO_TABELLA = { table: ["tbody", "thead", "tfoot", "tr", "caption", "colgroup"], tbody: ["tr"], thead: ["tr"], tfoot: ["tr"], tr: ["td", "th"] };
const deent = (s) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

class Nodo {
  constructor(tag, attrs, padre) {
    this.tag = tag; this.attrs = attrs; this.padre = padre; this.figli = [];
    if (tag === "input") { this._v = attrs.value ?? ""; this._c = "checked" in attrs; }
    if (tag === "textarea") this._v = null;
    this.eventi = [];
  }
  get tagName() { return this.tag.toUpperCase(); }
  get parentElement() { return this.padre && this.padre.tag ? this.padre : null; }
  get children() { return this.figli.filter((f) => typeof f !== "string"); }
  getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; }
  hasAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n); }
  get textContent() { return this.figli.map((f) => (typeof f === "string" ? f : f.textContent)).join(""); }
  get id() { return this.attrs.id || ""; }
  get name() { return this.attrs.name || ""; }
  get title() { return this.attrs.title || ""; }
  get className() { return this.attrs.class || ""; }
  get classList() { const c = (this.attrs.class || "").split(/\s+/); return { contains: (x) => c.includes(x) }; }
  get href() { return this.attrs.href == null ? "" : new URL(this.attrs.href, "https://g.invalid/sa4pso/restrict/menuPsoEpisodio.do").href; }
  get type() { return this.tag === "input" ? (this.attrs.type || "text").toLowerCase() : this.tag === "select" ? "select-one" : this.tag === "textarea" ? "textarea" : this.tag === "button" ? (this.attrs.type || "submit") : undefined; }
  get readOnly() { return "readonly" in this.attrs; }
  get disabled() { return "disabled" in this.attrs; }
  get required() { return "required" in this.attrs; }
  get maxLength() { return this.attrs.maxlength != null ? Number(this.attrs.maxlength) : -1; }
  get labels() { return []; }
  // i valori
  get defaultValue() { return this.tag === "textarea" ? this.textContent : this.attrs.value ?? ""; }
  get value() {
    if (this.tag === "select") { const o = this.selectedOptions[0]; return o ? o.value : ""; }
    if (this.tag === "option") return this.attrs.value ?? this.textContent;
    if (this.tag === "textarea") return this._v ?? this.textContent;
    return this._v;
  }
  set value(v) {
    if (this.tag === "select") { for (const o of this.options) o._s = o.value === String(v); return; }
    this._v = String(v);
  }
  get checked() { return this._c; }
  set checked(v) { this._c = !!v; }
  get defaultChecked() { return "checked" in this.attrs; }
  get text() { return this.textContent; }
  get defaultSelected() { return "selected" in this.attrs; }
  get selected() {
    const s = this.closest("select"), l = s ? s.options : [this];
    if (l.some((o) => o._s !== undefined)) return !!this._s;
    const d = l.map((o) => o.defaultSelected).lastIndexOf(true);
    return l.indexOf(this) === Math.max(0, d);
  }
  set selected(v) { const s = this.closest("select"); for (const o of s.options) o._s = o === this ? !!v : (v ? false : o.selected); }
  get options() { return [...this.discendenti()].filter((x) => x.tag === "option"); }
  get selectedOptions() { return this.options.filter((o) => o.selected); }
  get selectedIndex() { return this.options.findIndex((o) => o.selected); }
  get rows() { return [...this.discendenti()].filter((x) => x.tag === "tr" && x.closest("table") === this); }
  get elements() { return [...this.discendenti()].filter((x) => ["input", "select", "textarea", "button"].includes(x.tag)); }
  click() { this.eventi.push("click"); if (this.type === "checkbox") this._c = !this._c; else if (this.type === "radio") { for (const r of this.closest("form").elements.filter((x) => x.name === this.name)) r._c = r === this; } }
  dispatchEvent(e) { this.eventi.push(e && e.type); return true; }
  *discendenti() { for (const f of this.figli) if (typeof f !== "string") { yield f; yield* f.discendenti(); } }
  // i selettori che servono: tag, tag[attr], tag[attr="x"], tag[attr^="x"], tag[attr*="x"], #id, .classe
  combacia(sel) {
    return sel.split(",").some((one) => {
      const m = /^([a-z][a-z0-9]*)?(?:#([\w-]+))?(?:\.([\w-]+))?((?:\[[^\]]+\])*)$/.exec(one.trim());
      if (!m) throw new Error(`il DOM finto non sa leggere «${one}»`);
      if (m[1] && this.tag !== m[1]) return false;
      if (m[2] && this.id !== m[2]) return false;
      if (m[3] && !this.classList.contains(m[3])) return false;
      for (const a of m[4].matchAll(/\[([\w-]+)(?:([\^*]?=)"([^"]*)")?\]/g)) {
        const v = this.getAttribute(a[1]);
        if (v == null) return false;
        if (a[2] === "=" && v !== a[3]) return false;
        if (a[2] === "^=" && !v.startsWith(a[3])) return false;
        if (a[2] === "*=" && !v.includes(a[3])) return false;
      }
      return true;
    });
  }
  querySelectorAll(sel) { return [...this.discendenti()].filter((el) => el.combacia(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getElementById(id) { return this.querySelector("#" + id); }
  closest(sel) { for (let el = this; el && el.tag; el = el.padre) if (el.combacia(sel)) return el; return null; }
}

export function parse(html) {
  const doc = new Nodo("", {}, null);
  let cur = doc;
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/gi;
  let last = 0, m;
  while ((m = re.exec(html))) {
    if (m.index > last && !TABELLA.has(cur.tag)) cur.figli.push(deent(html.slice(last, m.index)));
    last = re.lastIndex;
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      let x = cur;
      while (x && x.tag && x.tag !== tag) x = x.padre;
      if (x && x.tag) cur = x.padre;
      continue;
    }
    const attrs = {};
    for (const a of m[3].matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = deent(a[2] ?? a[3] ?? a[4] ?? "");
    // (come il browser: un elemento che non sta lì dove è scritto, dentro una tabella, va fuori — qui nel modulo, o prima della tabella)
    let padre = cur;
    if (DENTRO_TABELLA[cur.tag] && !DENTRO_TABELLA[cur.tag].includes(tag)) padre = cur.closest("form") || cur.closest("table")?.padre || cur;
    const el = new Nodo(tag, attrs, padre);
    padre.figli.push(el);
    if (tag === "script" || tag === "style") {
      const fine = html.toLowerCase().indexOf(`</${tag}`, re.lastIndex), f = fine < 0 ? html.length : fine;
      el.figli.push(html.slice(re.lastIndex, f));
      re.lastIndex = last = html.indexOf(">", f) + 1 || html.length;
      continue;
    }
    if (!VUOTI.has(tag) && !m[4] && padre === cur) cur = el;
    else if (!VUOTI.has(tag) && !m[4]) cur = el;
  }
  return doc;
}

// Le funzioni VERE di un frammento (src/core/*.js), prese per nome così come sono scritte: `function x(…) {…}` fino
// alla sua «  }» e `const x = …` fino alla dichiarazione dopo. `prima`: il codice che fa da contorno (terT, param…).
export function pezzi(src, nomi, prima = "") {
  const testa = /\n  (?:async function |function |const |let )/g;
  const uno = (nome) => {
    const re = new RegExp(`\\n  (?:async function ${nome}\\(|function ${nome}\\(|const ${nome} = |let ${nome} = )`);
    const m = re.exec(src);
    if (!m) throw new Error("non trovato nel frammento: " + nome);
    const i = m.index + 1;
    if (/function /.test(m[0])) return src.slice(i, src.indexOf("\n  }\n", i) + 4);
    testa.lastIndex = i + 2;
    let j = src.length;
    for (let x; (x = testa.exec(src));) { j = x.index + 1; break; }
    // (fino alla prossima dichiarazione, senza i commenti che la precedono)
    const pezzo = src.slice(i, j);
    return pezzo.replace(/(\n  \/\/[^\n]*)+\n?$/, "\n");
  };
  return new Function(`${prima}\n${nomi.map(uno).join("\n")}\nreturn { ${nomi.join(", ")} };`)();
}
