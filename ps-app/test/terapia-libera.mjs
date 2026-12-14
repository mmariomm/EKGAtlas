#!/usr/bin/env node
/*
 * Il motore della Terapia (riempiTerapia, rilettaTer: 85-terapia.js) col farmaco scritto a mano (3.98.3), sulla
 * pagina Terapia d'esempio (test/fixtures/terapie.mjs), in Chromium semplice: niente estensione, niente rete (un
 * indirizzo .invalid servito dalla prova). Si prova: la descrizione scritta così com'è, senza cercare né scegliere
 * nella tendina; la tendina che la pagina apre da sé chiusa senza scegliere (e una che non si chiude: tocca al
 * medico); (3.99.4) le scatole del telefono — lette dalla pagina (terapieLette → campi), riempite come il medico
 * (terIniziali, terRiempiDose, terVoce: il pezzo vero di 54-tabella-esami.js) e scritte (scatoleTer): la via EV di
 * partenza o scelta, la frequenza com'è nella sua scatola, VELOCITA (una colonna che le pagine d'esempio prima non
 * avevano), mai un campo tecnico; la diluizione vuota, e quella che la pagina mette da sé rimessa vuota; la
 * rilettura che si ferma su qualunque differenza; il controllo dopo «Conferma» (76-ponte-gestionale.js,
 * stessaTerapiaConf) che trova la stessa descrizione, forza compresa.
 *   node test/terapia-libera.mjs
 */
import { chromium } from "playwright";
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PS = join(dirname(fileURLToPath(import.meta.url)), "..");
const { paginaTerapie } = await import(pathToFileURL(join(PS, "test/fixtures/terapie.mjs")).href);
const FRAM = readFileSync(join(PS, "src/core/85-terapia.js"), "utf8").replace(/^\/\/@frammento.*\n/, "");
const S54 = readFileSync(join(PS, "src/core/54-tabella-esami.js"), "utf8");
const LIB = S54.slice(S54.indexOf("  // ---- la riga della terapia: QUESTO pezzo"), S54.indexOf("  // ---- fine della riga della terapia ----"));
const S76 = readFileSync(join(PS, "src/core/76-ponte-gestionale.js"), "utf8");

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const chromiumPath = () => ["/opt/pw-browsers/chromium-1194/chrome-linux/chrome", "/opt/pw-browsers/chromium"].find((p) => existsSync(p) && statSync(p).isFile());

// La tendina: jQuery UI 1.8 senza jQuery, come in test/ext-terapia.mjs (keydown → mezzo secondo → la XHR → le voci).
// `apre`: la pagina cerca anche su «input» (come un autocomplete più nuovo): la tendina si apre da sola.
// `ostinata`: Esc non la chiude. `riscrive`: la pagina cambia la descrizione al «change». `dil`: la pagina ha già
// scelto una diluizione da sé (la voce 1 «selected» nella riga nuova).
const tendina = (o) => `<script>
(function () {
  window.__tendina = 0; window.__scelte = []; window.__esc = 0;
  var inp = document.getElementById("DESCRIZIONE");
  inp.className += " ui-autocomplete-input";
  var ul = document.createElement("ul");
  ul.className = "ui-autocomplete ui-menu ui-widget ui-widget-content ui-corner-all";
  ul.style.cssText = "z-index: 1; position: absolute; display: none; background: #fff; border: 1px solid #888; list-style: none; padding: 2px; margin: 0;";
  document.body.appendChild(ul);
  var term, timer, voci = [], attiva = null;
  function chiudi() { ul.style.display = "none"; attiva = null; }
  function parti() { clearTimeout(timer); timer = setTimeout(function () { if (term != inp.value) cerca(); }, 500); }
  inp.addEventListener("keydown", function (e) {
    if ([33, 34, 38, 40, 13, 108, 9, 27].indexOf(e.keyCode) >= 0) { if (e.keyCode === 27) { window.__esc++; ${o.ostinata ? "" : "inp.value = term; chiudi();"} } return; }
    parti();
  });
  ${o.apre ? 'inp.addEventListener("input", parti);' : ""}
  ${o.riscrive ? 'inp.addEventListener("change", function () { inp.value = inp.value + " FL"; });' : ""}
  function cerca() {
    term = inp.value; window.__tendina++;
    inp.classList.add("ui-autocomplete-loading");
    setTimeout(function () {
      voci = [{ label: "FUROSEMIDE 20 MG/2 ML FL", value: "FUROSEMIDE 20 MG/2 ML FL", id: "5501" }];
      ul.innerHTML = "";
      voci.forEach(function (v, i) {
        var li = document.createElement("li"); li.className = "ui-menu-item";
        var a = document.createElement("a"); a.textContent = v.label;
        a.addEventListener("mouseover", function () { attiva = i; });
        li.appendChild(a); ul.appendChild(li);
      });
      var r = inp.getBoundingClientRect();
      ul.style.left = r.left + "px"; ul.style.top = (r.bottom + scrollY) + "px"; ul.style.display = "block";
      inp.classList.remove("ui-autocomplete-loading");
    }, 300);
  }
  ul.addEventListener("click", function (e) {
    var v = voci[attiva]; if (!v) return;
    inp.value = v.value; document.getElementById("CODICE").value = v.id; document.getElementById("PRINCIPIO_ATTIVO").value = v.id;
    window.__scelte.push(v.value); chiudi();
  });
  ${o.dil ? 'var d = document.querySelector("[name^=TERAPIA_DILUIZIONE_ID_]"); d.options[1].defaultSelected = true; d.selectedIndex = 1;' : ""}
})();
</script>`;

const ORIGIN = "http://gestionale.invalid";
// (solo nel giro col browser — prove-browser.yml, tools/prove.mjs —, mai in npm run test:nodo: lì Chromium non c'è)
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || chromiumPath(),
  args: ["--proxy-server=direct://", "--host-resolver-rules=MAP * ~NOTFOUND", ...(process.env.PSA_CHROMIUM_ARGS || "").split(/\s+/).filter(Boolean)] });
const page = await browser.newPage();
let corrente = "";
await page.route(`${ORIGIN}/**`, (r) => r.fulfill({ status: 200, headers: { "content-type": "text/html" }, body: corrente }));
const EP = "700001", NOME = "ROSSI MARIO";
const libero = new Function("esc", `${LIB}\nreturn { terIniziali, terRiempiDose, terVoce };`)((x) => String(x));
// il comando come lo manda il telefono o «Farmaci» (3.99.4): le scatole lette dalla pagina aperta (terapieLette → campi),
// la descrizione scritta (Dose e Unità la seguono), poi quello che il medico cambia nelle scatole (`cambia`)
const campiPagina = () => page.evaluate(() => window.__M.terapieLette(window.__M.formTerapia(), "700001").campi);
const voceDi = async (testo, cambia = () => {}, campiDi = (c) => c) => {
  const campi = campiDi(await campiPagina()), v = libero.terIniziali(campi);
  v.DESCRIZIONE = testo; libero.terRiempiDose(campi, v, new Set());
  cambia(v, (k, t) => campi.find((c) => c.k === k).opz.find((o) => o.t === t));
  return libero.terVoce(campi, v);
};

async function apri(o = {}, salvate = []) {
  corrente = paginaTerapie({ ep: EP, nome: NOME, salvate, coda: tendina(o) });
  await page.goto(`${ORIGIN}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioTerapieImposta&MODALITA=PRESCRIZIONE&EPISODIO_ID=${EP}`);
  // il motore com'è in 85-terapia.js, con i pezzi di fuori finti (nessuna traccia, nessun ordine al lavoro)
  await page.evaluate((src) => {
    const finti = { param: (u, k) => new URL(u, location.href).searchParams.get(k), hasExt: () => false, ask: async () => ({}), store: { get: (k, d) => d, set() {} }, tabStore: { get: (k, d) => d, set() {}, del() {} },
      segnaErrore() {}, nomeInPagina: () => "ROSSI MARIO", statoDi: () => null, nomeBreve: (n) => n, etaDaCf: () => null, esc: (s) => s, sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      scrittura: { tasto: 0 }, osservaScrittura() {}, motoreAltrove: () => false, cancelloMotore: async () => {}, copiaTesto: async () => true,
      chrome: { storage: { session: { get: async () => ({}) } } } };
    const f = new Function(...Object.keys(finti), `let ORDINI_VIVI = [], MOTORE_SW = null, LAVORO = null, PONTE_VALORI = null, PONTE_CARTELLA = null, PONTE_TERAPIA = null;\n${src}
      return { riempiTerapia, rilettaTer, righeTerapia, formTerapia, terapieLette, ugualeTer, normTer, stessaTerapiaConf };`);
    window.__M = f(...Object.values(finti));
  }, FRAM);
}
const giro = (voce) => page.evaluate(async (v) => {
  const M = window.__M, form = M.formTerapia(), n = M.righeTerapia(form).find((r) => !r.salvata).n;
  const r = await M.riempiTerapia(form, v, Date.now());
  const val = (k) => { const el = form.querySelector(`[name="${k}_${n}"]`); return el.type === "checkbox" ? el.checked : el.value; };
  return { r, riletta: r.ok ? M.rilettaTer(form, n, v) : null, n,
    campi: { DESCRIZIONE: val("DESCRIZIONE"), CODICE: val("CODICE"), QUANTITA: val("QUANTITA"), UM: val("UM"), VIA: val("SOMMINISTRAZIONE_VIA"), DIL: val("TERAPIA_DILUIZIONE_ID"), DURATA: val("DURATA"), NOTE: val("NOTE"), FREQ: val("FREQUENZA"), AB: val("AL_BISOGNO"), VEL: val("VELOCITA"), ORA: val("PRESC_DATA") },
    tendina: window.__tendina, scelte: window.__scelte.slice(), esc: window.__esc, aperta: [...document.querySelectorAll("ul.ui-autocomplete")].some((u) => getComputedStyle(u).display !== "none") };
}, voce);
const fuori = (x) => JSON.stringify(x);

console.log("1. scritto a mano: la descrizione così com'è, senza la tendina");
await apri();
let x = await giro(await voceDi("furosemide 20mg"));
check(x.r.ok && x.riletta === "" && x.campi.DESCRIZIONE === "FUROSEMIDE 20MG" && x.campi.CODICE === "" && x.campi.QUANTITA === "20" && x.campi.UM === "mg" && x.campi.VIA === "ev" && x.campi.DIL === "" && x.campi.NOTE === "" && x.campi.DURATA === "1",
  `«furosemide 20mg»: DESCRIZIONE «FUROSEMIDE 20MG», nessun codice, dose 20 mg, via ev (di serie), diluizione vuota, durata e note come la pagina, riletta uguale (${fuori(x.campi)})`);
check(x.tendina === 0 && x.scelte.length === 0 && !x.aperta, `…la tendina della pagina mai cercata, niente scelto (${x.tendina} ricerche)`);
await apri();
x = await giro(await voceDi("ceftriaxone 2 g ev in 100 ml sf", (v, voce) => { v.TERAPIA_DILUIZIONE_ID = voce("TERAPIA_DILUIZIONE_ID", "fisiologica 100 ml"); }));
check(x.r.ok && x.riletta === "" && x.campi.DESCRIZIONE === "CEFTRIAXONE 2 G EV IN 100 ML SF" && x.campi.QUANTITA === "2" && x.campi.UM === "g" && x.campi.VIA === "ev" && x.campi.DIL === "1",
  `«ceftriaxone 2 g ev in 100 ml sf», la diluizione scelta nella sua scatola: la descrizione intera (niente letto dal testo), la diluizione «fisiologica 100 ml» (voce 1) (${fuori(x.campi)})`);
// «SF 500cc» (3.98.4: cc È ml), come l'ha scritto il medico dal telefono: dose 500 · ml · EV — inserito così, mai la tendina
await apri();
x = await giro(await voceDi("SF 500cc"));
check(x.r.ok && x.riletta === "" && x.campi.DESCRIZIONE === "SF 500CC" && x.campi.CODICE === "" && x.campi.QUANTITA === "500" && x.campi.UM === "ml" && x.campi.VIA === "ev" && x.campi.DIL === ""
  && x.tendina === 0 && x.scelte.length === 0 && !/tendina/.test(JSON.stringify(x.r)),
  `«SF 500cc»: DESCRIZIONE «SF 500CC», dose 500 ml, via ev, nessuna ricerca nella tendina, niente «non è nella tendina» (${fuori(x.campi)})`);
await apri();
x = await giro(await voceDi("ketoprofene 160 mg im", (v, voce) => { v.SOMMINISTRAZIONE_VIA = voce("SOMMINISTRAZIONE_VIA", "im"); }));
check(x.r.ok && x.riletta === "" && x.campi.VIA === "im" && x.campi.DIL === "" && x.campi.DESCRIZIONE === "KETOPROFENE 160 MG IM", `la via scelta nella sua tendina: im (la descrizione com'è scritta) (${fuori(x.campi)})`);
await apri();
x = await giro(await voceDi("furosemide 20mg", () => {}, (cc) => cc.map((c) => (c.k === "SOMMINISTRAZIONE_VIA" ? { ...c, opz: c.opz.filter((o) => o.t !== "ev") } : c))));
check(x.r.ok && x.riletta === "" && x.campi.VIA === "" && x.campi.DIL === "" && x.campi.QUANTITA === "20",
  `senza UNA voce «EV» fra le vie (solo «ev lenta», «ev inf»): la via resta vuota (sul telefono «Conferma» è spento finché non la sceglie) (${fuori(x.campi)})`);
await apri();
x = await giro(await voceDi("sf 500 ml", (v) => { v.VELOCITA = "100"; }));
check(x.r.ok && x.riletta === "" && x.campi.VEL === "100" && x.campi.NOTE === "" && x.campi.ORA === "" && x.campi.CODICE === "",
  `VELOCITA, che la pagina d'esempio prima non aveva: scritta (100), e riletta; note, ora e codice come la pagina (${fuori(x.campi)})`);
await apri();
x = await giro({ ...(await voceDi("sf 500 ml")), campi: { CODICE: "5501", QUANTITA: "500" } });
check(!x.r.ok && /CODICE/.test(x.r.stop || "") && x.campi.CODICE === "" && x.campi.QUANTITA === "", `un campo tecnico mandato (CODICE): «${x.r.stop}» — niente scritto`);

// la frequenza è la sua scatola: com'è scritta lì, mai letta dalla descrizione; «al bisogno» la sua spunta
await apri();
x = await giro(await voceDi("paracetamolo 1 g os ogni 8 ore al bisogno"));
check(x.r.ok && x.riletta === "" && x.campi.DESCRIZIONE === "PARACETAMOLO 1 G OS OGNI 8 ORE AL BISOGNO" && x.campi.FREQ === "" && x.campi.AB === false,
  `«… ogni 8 ore al bisogno» nella descrizione: resta lì, la Frequenza e la spunta come la pagina (${fuori(x.campi)})`);
await apri();
x = await giro(await voceDi("paracetamolo 1 g", (v) => { v.FREQUENZA = "8"; v.AL_BISOGNO = true; }));
check(x.r.ok && x.riletta === "" && x.campi.FREQ === "8" && x.campi.AB === true && x.campi.DURATA === "1", `la scatola Frequenza «8» e la spunta: scritte così (${fuori(x.campi)})`);

console.log("\n2. la tendina che la pagina apre da sé: chiusa senza scegliere");
await apri({ apre: true });
x = await giro(await voceDi("furosemide 20mg"));
check(x.r.ok && x.riletta === "" && x.tendina >= 1 && x.esc >= 1 && x.scelte.length === 0 && !x.aperta && x.campi.DESCRIZIONE === "FUROSEMIDE 20MG" && x.campi.CODICE === "",
  `la pagina cerca e apre la tendina: chiusa con Esc (${x.esc}), nessuna voce scelta, la descrizione e il codice come scritti (${fuori(x.campi)})`);
await apri({ apre: true, ostinata: true });
x = await giro(await voceDi("furosemide 20mg"));
check(!x.r.ok && /tendina della pagina si è aperta e non si chiude/.test(x.r.tocca || "") && x.scelte.length === 0 && x.campi.QUANTITA === "",
  `una tendina che non si chiude: «${x.r.tocca}» — tocca al medico, niente scelto, la dose non scritta`);

console.log("\n3. la diluizione: mai di serie; quella che la pagina mette da sé torna vuota");
await apri({ dil: true });
const prima = await page.evaluate(() => document.querySelector("[name^=TERAPIA_DILUIZIONE_ID_]:not([name$='_0'])").value);
x = await giro(await voceDi("furosemide 20mg"));
check(prima === "1" && x.r.ok && x.riletta === "" && x.campi.DIL === "", `la pagina aveva scelto la diluizione «${prima}»: rimessa vuota e riletta vuota (${x.campi.DIL || "vuota"})`);

console.log("\n4. la rilettura: qualunque cosa diversa, stop");
await apri({ riscrive: true });
x = await giro(await voceDi("furosemide 20mg"));
check(!x.r.ok && /non c'è «FUROSEMIDE 20MG» così com'è scritto/.test(x.r.tocca || ""), `la pagina cambia la descrizione al «change» («${x.campi.DESCRIZIONE}»): «${x.r.tocca}»`);
await apri();
const diversa = await page.evaluate(async (v) => {
  const M = window.__M, form = M.formTerapia(), n = M.righeTerapia(form).find((r) => !r.salvata).n;
  const r = await M.riempiTerapia(form, v, Date.now());
  const out = { ok: r.ok };
  form.querySelector(`[name="QUANTITA_${n}"]`).value = "40"; out.qta = M.rilettaTer(form, n, v);
  form.querySelector(`[name="QUANTITA_${n}"]`).value = "20"; form.querySelector(`[name="TERAPIA_DILUIZIONE_ID_${n}"]`).value = "2"; out.dil = M.rilettaTer(form, n, v);
  form.querySelector(`[name="TERAPIA_DILUIZIONE_ID_${n}"]`).value = ""; form.querySelector(`[name="CODICE_${n}"]`).value = "5501"; out.codice = M.rilettaTer(form, n, v);
  form.querySelector(`[name="CODICE_${n}"]`).value = ""; form.querySelector(`[name="DESCRIZIONE_${n}"]`).value = "FUROSEMIDE"; out.descr = M.rilettaTer(form, n, v);
  form.querySelector(`[name="DESCRIZIONE_${n}"]`).value = "FUROSEMIDE 20MG"; document.querySelector("ul.ui-autocomplete").style.display = "block"; document.querySelector("ul.ui-autocomplete").innerHTML = "<li class='ui-menu-item'><a>x</a></li>"; out.aperta = M.rilettaTer(form, n, v);
  document.querySelector("ul.ui-autocomplete").style.display = "none"; out.dopo = M.rilettaTer(form, n, v);
  return out;
}, await voceDi("furosemide 20mg"));
check(diversa.ok && diversa.qta === "la quantità" && diversa.dil === "la diluizione" && diversa.codice === "il farmaco" && diversa.descr === "il farmaco" && diversa.aperta === "il farmaco" && diversa.dopo === "",
  `riletta la riga: la dose cambiata, una diluizione, un codice, la forza tolta dalla descrizione, una tendina aperta → stop (${fuori(diversa)}); tutto a posto → ""`);

console.log("\n5. il controllo dopo «Conferma»: la stessa descrizione, forza compresa");
await apri({}, [{ descr: "FUROSEMIDE 20MG", qta: "20", um: "mg", via: "ev", dil: "", continua: false, bisogno: false, freq: "24", durata: "1", prog: "201" },
  { descr: "FUROSEMIDE 20 MG/2 ML FL", qta: "20", um: "mg", via: "ev", dil: "", continua: false, bisogno: false, freq: "24", durata: "1", prog: "202" }]);
// il controllo di 76-ponte-gestionale.js, quello vero (la riga nuova fra le confermate con descrizione, dose, unità e via uguali)
const prova = S76.slice(S76.indexOf("      const riga = lettura.righe.find("), S76.indexOf("      terT(\"controllo\", riga ?"));
check(/stessaTerapiaConf\(r, v\)/.test(prova), "in 76-ponte-gestionale.js il controllo dopo «Conferma» confronta la descrizione intera (stessaTerapiaConf)");
const dopo = await page.evaluate(({ v, prova }) => {
  const M = window.__M, lettura = M.terapieLette(M.formTerapia(), "700001");
  const trova = (prima) => { const c = { prima }; return new Function("lettura", "c", "v", "stessaTerapiaConf", `const prima = new Set(c.prima || []);\n${prova}\nreturn riga || null;`)(lettura, c, v, M.stessaTerapiaConf); };
  return { solo202: trova(["201"]), tutte: trova([]), nessuna: trova(["201", "202"]) };
}, { v: await voceDi("furosemide 20mg"), prova });
check(dopo.tutte && dopo.tutte.prog === "201" && dopo.solo202 === null && dopo.nessuna === null,
  `trova «FUROSEMIDE 20MG» nuova (201); non la scambia per «FUROSEMIDE 20 MG/2 ML FL» (202) (${fuori({ tutte: dopo.tutte && dopo.tutte.prog, solo202: dopo.solo202 })})`);

await browser.close();
console.log(`\nterapia-libera: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
