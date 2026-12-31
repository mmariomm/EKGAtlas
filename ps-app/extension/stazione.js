// La pagina della STAZIONE DI STAMPA (il PC dell'infermeria): il QR per
// collegarla al PC del medico (lo inquadra l'app dell'iPhone), il suo nome, le
// due stampanti con la prova, gli ultimi fogli (ora, tipo, pagine, esito:
// niente pazienti) e «Scollega». Le chiavi stanno nel service worker
// (stazione-sw.js): qui solo quello che si vede.
/* global qrcodegen, annuncioSegui */
const $ = (id) => document.getElementById(id);
const hhmm = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const chiedi = (m) => chrome.runtime.sendMessage(m).catch(() => null);
const el = (tag, props = {}, ...figli) => { const x = Object.assign(document.createElement(tag), props); x.append(...figli); return x; };
let senzaStampante = false, stato = null, armata = false, tArmata = 0, qrDi = "", tQr = 0, ultimo = null;
// La build «Stampa Infermeria» (solo stazione): la pagina è solo il QR, le stampanti e lo stato
// (con l'ultimo foglio): niente nome, niente elenco. Serve a collegarla; la stazione lavora senza.
const SOLO = self.PSA_SOLO_STAZIONE === true;
if (SOLO) {
  document.documentElement.classList.add("solo");
  document.title = "PS Assist · Stampa Infermeria";
  $("sottotitolo").textContent = "· Stampa Infermeria";
  $("piede").textContent = "Questa pagina serve solo a collegarla e a scegliere le stampanti: puoi chiuderla. La stazione stampa da sola, finché Chrome è aperto.";
}
const frase = (x) => {
  const cosa = x.tipo === "etichette" ? "Etichette" : "A4";
  const pag = x.pagine ? ` · ${x.pagine === 1 ? "1 pagina" : `${x.pagine} pagine`}` : "";
  const copie = x.copie > 1 ? ` ×${x.copie}` : "";
  const esito = { stampato: `Stampato su ${x.stampante}`, mandato: `In coda su ${x.stampante}: guarda che esca`, fallito: "Non stampato", sconosciuto: "Forse stampato: guarda lì prima di ristamparlo" }[x.esito] || x.esito;
  return `${cosa}${pag}${copie} · ${esito}`;
};

function disegnaQr(url) {
  if (qrDi === url) return;
  qrDi = url;
  const qr = qrcodegen.QrCode.encodeText(url, qrcodegen.QrCode.Ecc.MEDIUM);
  const bordo = 4, n = qr.size + bordo * 2;
  let d = "";
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.getModule(x, y)) d += `M${x + bordo},${y + bordo}h1v1h-1z`;
  $("qr").innerHTML = `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

function mostra() {
  const s = stato;
  if (!s) {
    $("stato").className = "stato warn";
    $("stato").replaceChildren(el("b", { textContent: "L'estensione non risponde" }), el("span", { className: "riga", textContent: "Ricaricala da chrome://extensions e riapri questa pagina." }));
    return;
  }
  const q = s.qui, o = s.offerta;
  // UNA riga di verdetto: pronta, o che cosa manca (nell'ordine: il collegamento, una stampante, la rete)
  const manca = !(q && q.conferma) ? "il collegamento" : senzaStampante ? "una stampante" : q.su === false ? "la rete" : "";
  $("intro").textContent = `Questo PC stampa da solo le etichette e i fogli degli ordini del medico.${q && q.conferma ? "" : " Chiama il medico: deve inquadrare questo codice col suo iPhone."}`;
  const [cls, testa, ...righe] = !s.host ? ["warn", "Ponte da configurare", "In questa versione di PS Assist manca l'indirizzo del ponte (ponte/host.txt): la stazione non si può collegare."]
    : q && q.conferma ? [manca ? "warn" : "ok", manca ? `Non ancora pronta: manca ${manca}.` : "Pronta: stampa qui le etichette e i fogli del medico.", `Collegata al PC del medico dalle ${hhmm(q.dal)} · codice ${q.codice}, lo stesso sul PC del medico`,
      ...(SOLO && q.su === false ? ["Non in linea: riprovo da sola: controlla la rete."] : []),
      q.pc ? "Il PC del medico è collegato adesso: i fogli dei suoi ordini escono qui." : "Il PC del medico adesso non è collegato: i fogli arrivano quando c'è.",
      ...(SOLO ? [ultimo ? `Ultimo foglio: ${hhmm(ultimo.ts)} · ${frase(ultimo)}` : "Ultimo foglio: ancora niente."] : [])]
    : q ? ["", "Mi collego al PC del medico…", ""]
    : ["warn", "Non ancora pronta: manca il collegamento.", o ? "" : "Preparo il QR…"];
  $("stato").className = "stato " + cls;
  $("stato").replaceChildren(el("b", { textContent: testa }), ...righe.filter(Boolean).map((t) => el("span", { className: "riga", textContent: t })));
  $("qrsec").hidden = !o;
  if (o) {
    disegnaQr(o.qr);
    $("qrcodice").textContent = o.codice;
    const resta = Math.max(0, Math.round((o.scade - Date.now()) / 1000));
    $("qrscade").textContent = `Vale ancora ${Math.floor(resta / 60)}:${String(resta % 60).padStart(2, "0")}, poi ne compare un altro.`;
  }
  if (document.activeElement !== $("nome")) $("nome").value = s.nome || "Infermeria";
  $("scollega").hidden = !q;
  $("scollega").textContent = armata ? "Scollego? Il PC del medico non stamperà più qui" : "Scollega";
}
function mostraLavori(l) {
  const r = [...(l || [])].reverse();
  ultimo = r[0] || null;
  $("lavori").replaceChildren(...(r.length ? r.map((x) => {
    return el("li", { className: x.esito === "fallito" ? "ko" : x.esito === "stampato" ? "" : "warn" }, el("time", { textContent: hhmm(x.ts) }), el("span", { textContent: frase(x) }));
  }) : [el("li", { className: "vuoto", textContent: "Ancora niente." })]));
}
async function aggiorna() {
  const r = await chiedi({ t: "stazioneStato" });
  stato = r && r.ok ? r.stazione : null;
  // senza collegamento, un QR (nuovo se quello di adesso scade fra meno di un minuto)
  if (stato && stato.host && !stato.qui && (!stato.offerta || stato.offerta.scade - Date.now() < 60e3)) {
    const o = await chiedi({ t: "stazioneOfferta" });
    if (o && o.ok) stato = o.stazione;
  }
  if (r && r.ok) mostraLavori(r.lavori);
  mostra();
  if (!document.hidden) chiedi({ t: "stazioneVisto" });   // guardata: il puntino sull'icona si spegne
}
// il conto alla rovescia del QR, e un QR nuovo quando serve
clearInterval(tQr);
tQr = setInterval(() => { if (stato && stato.offerta) { if (stato.offerta.scade - Date.now() < 60e3) aggiorna(); else mostra(); } }, 1000);
// e lo stato ogni minuto, anche se niente cambia: prima di Chrome 116 (niente getContexts) è così che la
// stazione sa che questa pagina è aperta, e resta sul ponte (stazione-sw.js, stzPagina)
setInterval(aggiorna, 60e3);
chrome.storage.onChanged.addListener((ch, area) => {
  if ((area === "session" && ch["stazione.stato"]) || (area === "local" && (ch["stazione.lavori"] || ch["stazione.qui"]))) aggiorna();
});

// il nome
const salvaNome = async () => {
  const r = await chiedi({ t: "stazioneNome", nome: $("nome").value });
  if (r && r.ok) { stato = r.stazione; mostra(); }
};
$("nome").addEventListener("change", salvaNome);
$("nome").addEventListener("keydown", (e) => { if (e.key === "Enter") $("nome").blur(); });

// «Scollega», due tocchi
$("scollega").addEventListener("click", async () => {
  if (!armata) { armata = true; clearTimeout(tArmata); tArmata = setTimeout(() => { armata = false; mostra(); }, 5000); mostra(); return; }
  armata = false;
  await chiedi({ t: "stazioneScollega", ruolo: "stazione" });
  aggiorna();
});

// Le stampanti: quelle che l'aiutante di questo PC vede; le scelte stanno dove
// le tiene la stampa automatica (`stampa`: etichette, a4), e si salvano subito.
const sel = { etichette: $("setic"), a4: $("sa4") };
const leggiScelte = async () => (await chrome.storage.local.get("stampa")).stampa || {};
const dice = (testo, ok) => { $("sm").textContent = testo; $("sm").className = "msg " + (ok ? "ok" : "ko"); };
async function stampanti() {
  const r = await chiedi({ t: "stampaStato" });
  const nomi = r && r.ok ? r.stampanti : [];
  const s = await leggiScelte();
  if (r && r.ok && !s.a4 && nomi.includes(r.predefinita)) await chrome.storage.local.set({ stampa: { ...s, a4: r.predefinita } });
  const scelte = await leggiScelte();
  for (const [tipo, x] of Object.entries(sel)) {
    const scelta = scelte[tipo] || "";
    const tutte = scelta && !nomi.includes(scelta) ? [scelta, ...nomi] : nomi;
    x.replaceChildren(new Option("— scegli —", ""), ...tutte.map((n) => new Option(nomi.includes(n) ? n : `${n} (non trovata)`, n)));
    x.value = scelta;
    x.disabled = !nomi.length;
  }
  for (const b of document.querySelectorAll("[data-prova]")) b.disabled = !nomi.length || !sel[b.dataset.prova].value;
  const manca = !nomi.length ? (r && r.why) || "l'aiutante di stampa non risponde"
    : !scelte.etichette || !scelte.a4 ? "Scegli le due stampanti: i fogli arrivano qui e vanno a quella del loro tipo." : "";
  const era = senzaStampante;
  senzaStampante = !nomi.length || !scelte.etichette || !scelte.a4;
  if (era !== senzaStampante && stato) mostra();
  $("sst").hidden = !manca;
  $("sst").className = "stato warn";
  $("sst").textContent = !nomi.length ? `Stampa automatica non installata su questo PC: ${manca}. ${SOLO ? "Installala con «Installa Stampa Infermeria.cmd» (vedi LEGGIMI.txt)" : "Installala dalla cartella «stampa» dello zip (installa.cmd)"}, poi riapri questa pagina.` : manca;
}
for (const [tipo, x] of Object.entries(sel)) x.addEventListener("change", async () => { await chrome.storage.local.set({ stampa: { ...(await leggiScelte()), [tipo]: x.value } }); stampanti(); });
// La prova (come nelle impostazioni del PC, stampanti.js): l'etichettatrice stampa due etichette (esami,
// paziente) e chiede se sono uscite intere; la risposta vale per QUESTA etichettatrice (bg.js, stampaProvaRisposta).
const provaDomanda = el("div", { className: "msg" });   // (nascosta: «msg» senza «ok»)
$("sm").after(provaDomanda);
async function prova(tipo) {
  const stampante = sel[tipo].value, b = document.querySelector(`[data-prova="${tipo}"]`);
  b.disabled = true;
  provaDomanda.className = "msg";
  dice(`Mando ${tipo === "etichette" ? "le due etichette" : "la pagina"} di prova a ${stampante}…`, true);
  const r = await chiedi({ t: "stampaProva", tipo, stampante });
  b.disabled = false;
  if (r && r.ok && tipo === "etichette") { $("sm").className = "msg"; return provaChiedi(stampante, 1); }
  dice(r && r.ok ? `Pagina di prova mandata a ${r.stampante}: controlla che sia uscita.`
    : `${r && r.esito === "sconosciuto" ? "Esito sconosciuto" : "Non riuscita"}: ${(r && r.why) || "nessuna risposta"}`, !!(r && r.ok));
}
function provaChiedi(stampante, passo) {
  const bottone = (testo, risposta) => {
    const x = el("button", { className: "quiet", textContent: testo });
    x.style.margin = "8px 8px 0 0";
    x.addEventListener("click", () => (risposta ? provaRispondi(stampante, risposta) : provaChiedi(stampante, 2)));
    return x;
  };
  provaDomanda.replaceChildren(...(passo === 1
    ? [el("div", { textContent: `Prova mandata a ${stampante}: due etichette. Hanno la cornice intera sui quattro lati e la freccia in su?` }), bottone("Sì, a posto", "si"), bottone("No", "")]
    : [el("div", { textContent: "Quale è uscita storta o tagliata?" }), bottone("La prima (esami)", "prima"), bottone("La seconda (paziente)", "seconda"), bottone("Tutt'e due", "tutte")]));
  provaDomanda.className = "msg ok";
}
async function provaRispondi(stampante, risposta) {
  provaDomanda.className = "msg";
  const r = await chiedi({ t: "stampaProvaRisposta", stampante, risposta });
  if (!r || !r.ok) return dice(`Non salvato: ${(r && r.why) || "nessuna risposta"}`, false);
  if (risposta === "si") return dice(`Fatto: su ${stampante} escono da sole le etichette degli esami e quelle del paziente.`, true);
  if (risposta === "seconda") return dice("Le etichette del paziente su questa stampante non escono da sole: il PC del medico le dirà NON stampate, con «Stampa qui».", true);
  dice("Giro le etichette degli esami al contrario, e rifaccio la prova…", true);
  return prova("etichette");
}
for (const b of document.querySelectorAll("[data-prova]")) b.addEventListener("click", () => prova(b.dataset.prova));

// La Stampa Infermeria si toglie da sola alle 20:30 scelte all'installazione, o resta (infermeria-sw.js): una riga sotto il verdetto.
const GIORNI = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
function giorno(t, ora = Date.now()) {
  const d = new Date(t), oggi = new Date(ora), dom = new Date(ora);
  dom.setDate(dom.getDate() + 1);
  if (d.toDateString() === oggi.toDateString()) return "oggi";
  if (d.toDateString() === dom.toDateString()) return "domani";
  return `${GIORNI[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
}
async function tempo() {
  if (!SOLO) return;
  const o = ((await chrome.storage.local.get("infermeria.orologio").catch(() => ({})))["infermeria.orologio"]) || null;
  const tieni = !!o && o.tieni === true;
  const scade = !tieni && o && Number.isFinite(o.scade) ? o.scade : 0;
  $("tempo").hidden = !scade && !tieni;
  $("tempo").textContent = tieni ? "Resta installata: non si toglie da sola (si toglie dal telefono del medico, o con «3 - Disinstalla»)."
    : !scade ? "" : scade <= Date.now() ? "Si sta togliendo da sola: dopo non serve fare niente."
    : `Si toglie da sola alle ${hhmm(scade)} di ${giorno(scade)}: dopo non serve fare niente.`;
}
chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch["infermeria.orologio"]) tempo(); });

document.addEventListener("visibilitychange", () => { if (!document.hidden) chiedi({ t: "stazioneVisto" }); });
aggiorna();
stampanti();
tempo();
annuncioSegui("annrow");   // («Annunciato al server alle …», o perché no: registro-sw.js)
