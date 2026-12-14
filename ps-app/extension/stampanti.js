// La stampa automatica, nella pagina delle impostazioni: il solo posto dove
// si scelgono le stampanti. Le stampanti le chiede il service worker
// all'aiutante di Windows (native messaging); le scelte stanno in
// chrome.storage.local, `stampa` = { etichette, a4, ruota, provata }, e si
// salvano appena fatte. L'A4, finché non la scegli, è la predefinita di
// Windows; l'etichettatrice, se fra le stampanti ce n'è UNA sola che si chiama
// Zebra, ZDesigner, TSC o Citizen. Scelte tutte e due, la stampa è automatica —
// niente interruttore: il dialogo del browser resta il ripiego, senza aiutante
// o senza le due stampanti. «Prova» sull'etichettatrice stampa due etichette
// (esami e paziente) e chiede se sono uscite intere: `provata` è la risposta,
// legata al nome di quella etichettatrice (un'altra non è provata: va come sempre). `ruota`
// (se SumatraPDF gira le etichette larghe) non si sceglie più: la cambia un
// «No: la prima» alla domanda. In fondo, la
// stazione di stampa collegata a questo PC; dove stampano gli ordini («Stampa
// su: PC · Infermeria», `dove`) si sceglie nel menu ⋯ del pannello.
// (Un modulo: i nomi qui non toccano quelli di portale.js.)
const $ = (id) => document.getElementById(id);
const sel = { etichette: $("setic"), a4: $("sa4") };
// i nomi delle etichettatrici (come ruotaDi in bg.js)
const ETICHETTATRICE = /zebra|zdesigner|tsc|citizen/i;
const PAZIENTE_DIALOGO = "Le etichette del paziente su questa stampante escono col dialogo di stampa: la Prova le ha date storte o tagliate";
const PROVA_FACOLTATIVA = "Facoltativo: «Prova» accanto all'etichettatrice stampa due etichette e chiede se sono uscite intere. Senza, le etichette escono da sole come sempre.";
let stampanti = [];   // quelle dell'aiutante; [] = aiutante non raggiungibile
let motivo = "";      // perché, se non è raggiungibile

const leggi = async () => (await chrome.storage.local.get("stampa")).stampa || {};
const salva = async (parte) => chrome.storage.local.set({ stampa: { ...(await leggi()), ...parte } });
const dice = (testo, ok) => { const m = $("sm"); m.textContent = testo; m.className = "msg " + (ok ? "ok" : "ko"); };

// lo stato in una parola (e perché), le due tendine, i bottoni
async function mostra() {
  const { stampa: s = {}, stampaEsito: e = null, "stampa.alias": al = null } = await chrome.storage.local.get(["stampa", "stampaEsito", "stampa.alias"]);
  // (3.98.5) i nomi che il medico ha dato a queste stampanti: nei testi l'alias, col nome vero tra parentesi
  const PAx = globalThis.PsaArchivio;
  const vedi = (t) => (PAx ? PAx.stNeiTesti(t, PAx.stCoppie(al)) : String(t || ""));
  const pronta = !!(s.etichette && s.a4);
  // (la prova delle etichette confermata, per QUESTA etichettatrice)
  const provata = s.provata && s.provata.nome === s.etichette ? s.provata : null;
  const persa = stampanti.length ? [s.etichette, s.a4].find((x) => x && !stampanti.includes(x)) : "";
  const [testo, tono, perche] = !stampanti.length
    ? (/non è installato/.test(motivo) ? ["non installata", "", motivo] : ["errore", "ko", motivo])
    : persa ? ["errore", "ko", vedi(`La stampante «${persa}» non c'è più su questo PC: scegline un'altra.`)]
    : !pronta ? ["scegli le due stampanti", "warn", "Finché non ci sono tutt'e due, i fogli passano dal dialogo di stampa."]
    // (la Prova è un di più, non un cancello: senza, tutte le etichette escono da sole come sempre — lo si dice piano)
    : ["attiva", "ok", e && e.ok === false ? `L'ultima stampa ${e.esito === "sconosciuto" ? "ha un esito sconosciuto" : "non è uscita"}: ${vedi(e.why)}`
      : !provata ? PROVA_FACOLTATIVA : provata.alta === "no" ? PAZIENTE_DIALOGO : ""];
  $("sst").textContent = `Stampa automatica: ${testo}`;
  $("sst").className = "stato " + tono;
  $("sperche").textContent = perche;
  $("sperche").hidden = !perche;
  for (const [tipo, el] of Object.entries(sel)) {
    const scelta = s[tipo] || "";
    // quella scelta e sparita dal PC si vede lo stesso, segnata
    const nomi = scelta && !stampanti.includes(scelta) ? [scelta, ...stampanti] : stampanti;
    el.replaceChildren(new Option("— scegli —", ""), ...nomi.map((n) => new Option(stampanti.includes(n) ? n : `${n} (non trovata)`, n)));
    el.value = scelta;
    el.disabled = !stampanti.length;
  }
  for (const b of document.querySelectorAll("[data-prova]")) b.disabled = !stampanti.length || !sel[b.dataset.prova].value;
  $("sinst").open = !stampanti.length;
  // (3.98.5) sotto ogni tendina, il nome che il medico ha dato a quella stampante («Rinomina»)
  for (const tipo of ["etichette", "a4"]) {
    const box = $("snome-" + tipo), reale = s[tipo] || "";
    if (!box || !PAx) continue;
    if (stRin && document.activeElement && box.contains(document.activeElement)) continue;   // (mai sopra chi scrive)
    box.hidden = !reale;
    box.replaceChildren(...(reale ? nomeStampante({ sta: "", tipo, nome: reale, alias: PAx.stAlias(al, tipo, reale) }, mostra) : []));
  }
}
// (3.98.5) «Rinomina» una stampante — di questo PC (`sta` vuoto) o di una stazione: un nome solo su questo PC e sul
// telefono, mai il suo nome in Windows né quale stampante si usa (stazione-sw.js, stampanteRinomina). Vuoto: torna il suo.
let stRin = "";
const stMsg = {};   // la chiave della stampante → l'errore dell'ultimo tentativo
function nomeStampante(x, ridisegna) {
  const k = `${x.sta || "qui"}|${x.tipo}`;
  const crea = (tag, props = {}, ...figli) => { const e = Object.assign(document.createElement(tag), props); e.append(...figli); return e; };
  const dove = crea("p", {}, ...(x.alias ? ["Nome qui: ", crea("b", { textContent: x.alias }), ` · in Windows: ${x.nome}`] : [`Nome qui: quello di Windows, «${x.nome}»`]));
  const err = stMsg[k] ? [crea("p", { className: "perche", textContent: stMsg[k] })] : [];
  if (stRin !== k) {
    const b = crea("button", { className: "sec", textContent: "Rinomina" });
    b.addEventListener("click", () => { stRin = k; delete stMsg[k]; ridisegna(); });
    return [dove, ...err, b];
  }
  const campo = crea("input", { type: "text", maxLength: 40, value: x.alias || "", placeholder: x.nome, ariaLabel: `Il nome di «${x.nome}» su questo PC` });
  const fatto = async (testo) => {
    stRin = "";
    const r = await chrome.runtime.sendMessage({ t: "stazioneStampanteRinomina", ...(x.sta ? { sta: x.sta } : {}), tipo: x.tipo, stampante: x.nome, nome: testo }).catch(() => null);
    if (r && r.ok) delete stMsg[k]; else stMsg[k] = (r && (r.errore || r.why)) || "Non salvato: nessuna risposta";
    ridisegna();
  };
  const salvaN = crea("button", { className: "sec", textContent: "Salva" });
  salvaN.addEventListener("click", () => fatto(campo.value));
  campo.addEventListener("keydown", (ev) => { if (ev.key === "Enter") fatto(campo.value); if (ev.key === "Escape") { stRin = ""; ridisegna(); } });
  const suo = crea("button", { className: "sec", textContent: "Il suo nome" });
  suo.addEventListener("click", () => fatto(""));
  const annulla = crea("button", { className: "sec", textContent: "Annulla" });
  annulla.addEventListener("click", () => { stRin = ""; ridisegna(); });
  setTimeout(() => campo.focus(), 0);
  return [dove, crea("p", {}, campo), crea("p", { className: "hint", textContent: `Il nome vale solo su questo PC e sul telefono: in Windows resta «${x.nome}», e si stampa sempre lì. Vuoto, torna il suo.` }), ...err, salvaN, suo, annulla];
}

// chiede all'aiutante se c'è e che stampanti vede
async function controlla() {
  $("sst").textContent = "Stampa automatica: controllo…";
  $("sst").className = "stato";
  const r = await chrome.runtime.sendMessage({ t: "stampaStato" }).catch((e) => ({ ok: false, why: String(e && e.message || e) }));
  stampanti = r && r.ok ? r.stampanti : [];
  motivo = r && r.ok ? "" : (r && r.why) || "nessuna risposta";
  // (l'etichettatrice, se ce n'è una sola col nome giusto e non è ancora scelta; e mai la stessa come A4)
  const zebre = stampanti.filter((n) => ETICHETTATRICE.test(n));
  if (r && r.ok && !(await leggi()).etichette && zebre.length === 1) await salva({ etichette: zebre[0] });
  if (r && r.ok && !(await leggi()).a4 && stampanti.includes(r.predefinita) && r.predefinita !== (await leggi()).etichette) await salva({ a4: r.predefinita });
  await mostra();
}

// (un'altra etichettatrice: la rotazione torna quella di partenza per il suo nome, e la prova è da rifare)
for (const [tipo, el] of Object.entries(sel)) {
  el.addEventListener("change", () => {
    if (tipo === "etichette") $("sdom").hidden = true;
    salva({ [tipo]: el.value, ...(tipo === "etichette" ? { ruota: undefined, provata: undefined } : {}) });
  });
}
// La prova. L'etichettatrice: due etichette (esami, paziente), poi UNA domanda.
async function prova(tipo) {
  const stampante = sel[tipo].value, b = document.querySelector(`[data-prova="${tipo}"]`);
  b.disabled = true;
  if (tipo === "etichette") $("sdom").hidden = true;
  dice(`Mando ${tipo === "etichette" ? "le due etichette" : "la pagina"} di prova a ${stampante}…`, true);
  const r = await chrome.runtime.sendMessage({ t: "stampaProva", tipo, stampante }).catch(() => null);
  b.disabled = false;
  if (r && r.ok && tipo === "etichette") { $("sm").className = "msg"; return domanda(stampante, 1); }
  dice(r && r.ok ? `Pagina di prova mandata a ${r.stampante}: controlla che sia uscita.`
    : `${r && r.esito === "sconosciuto" ? "Esito sconosciuto" : "Non riuscita"}: ${(r && r.why) || "nessuna risposta"}`, !!(r && r.ok));
}
for (const b of document.querySelectorAll("[data-prova]")) b.addEventListener("click", () => prova(b.dataset.prova));
// «Hanno la cornice intera…?» Sì: fatto. No: quale — la prima (o tutt'e due):
// le etichette larghe si girano al contrario, e la prova si rifà da sola; la
// seconda sola: l'etichetta del paziente, qui, passa dal dialogo.
function domanda(stampante, passo) {
  const box = $("sdom");
  const bottone = (testo, fn) => { const x = document.createElement("button"); x.className = "sec"; x.textContent = testo; x.addEventListener("click", fn); return x; };
  const p = document.createElement("p");
  if (passo === 1) {
    p.textContent = `Prova mandata a ${stampante}: due etichette. Hanno la cornice intera sui quattro lati e la freccia in su?`;
    box.replaceChildren(p, bottone("Sì, a posto", () => rispondi(stampante, "si")), bottone("No", () => domanda(stampante, 2)));
  } else {
    p.textContent = "Quale è uscita storta o tagliata?";
    box.replaceChildren(p, bottone("La prima (esami)", () => rispondi(stampante, "prima")), bottone("La seconda (paziente)", () => rispondi(stampante, "seconda")),
      bottone("Tutt'e due", () => rispondi(stampante, "tutte")));
  }
  box.hidden = false;
}
async function rispondi(stampante, risposta) {
  $("sdom").hidden = true;
  const r = await chrome.runtime.sendMessage({ t: "stampaProvaRisposta", stampante, risposta }).catch(() => null);
  if (!r || !r.ok) return dice(`Non salvato: ${(r && r.why) || "nessuna risposta"}`, false);
  if (risposta === "si") return dice(`Fatto: su ${stampante} escono da sole le etichette degli esami e quelle del paziente.`, true);
  if (risposta === "seconda") return dice(`${PAZIENTE_DIALOGO}.`, true);
  dice("Giro le etichette degli esami al contrario, e rifaccio la prova…", true);
  return prova("etichette");
}
$("sric").addEventListener("click", controlla);
// (3.98.6) Mentre il medico scrive un nome («Rinomina»), la pagina non si ridisegna sotto le sue dita: un ridisegno
// rifaceva il campo col nome di prima, e quello che aveva scritto spariva. Si ridisegna quando lascia il campo.
let rinviati = null;
function dopoIlNome(fn) {
  const a = document.activeElement;
  if (!(a && a.tagName === "INPUT" && a.type === "text" && (stRin || staRinomina))) return fn();
  if (!rinviati) {
    rinviati = new Set();
    a.addEventListener("blur", () => { const l = rinviati; rinviati = null; for (const f of l || []) f(); }, { once: true });
  }
  rinviati.add(fn);
}
// le scelte cambiano anche a ogni stampa (l'esito), e «dove» dal menu ⋯ del pannello
chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && (ch.stampa || ch.stampaEsito || ch["stampa.alias"])) dopoIlNome(() => { mostra(); mostraStazione(); }); });
controlla();

// Le stazioni di stampa collegate (stazione-sw.js: le collega l'iPhone, col QR
// della stazione; fino a quattro): una riga ciascuna, com'è, «Rinomina» (il
// nome solo su questo PC: vuoto, torna il suo) e «Scollega» (due tocchi). Dove
// stampano gli ordini si sceglie nel menu ⋯ del pannello («Stampa su»), non qui.
const hhmm = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
let staArmata = "", staRinomina = "";
const el = (tag, props = {}, ...figli) => { const e = Object.assign(document.createElement(tag), props); e.append(...figli); return e; };
// (3.96.7) Come sta ogni stazione — la versione, l'ultimo aggiornamento, l'ultimo segno di vita, «attiva», «silenziosa da
// 3 giorni», «non aggiornata…», e «disinstallata» SOLO per quella che andandosene l'ha detto — con le regole e le parole
// del telefono (archivio.js, PsaArchivio.salute); sotto, quelle che si sono tolte da sole da poco (stazione-sw.js), e
// questo PC (la versione e l'ultimo aggiornamento, aggiorna.js). Si guarda e basta: nessun comando in più.
const PA = globalThis.PsaArchivio || null;
const salute = (x, ref, fem = true) => (PA && PA.salute ? PA.salute(x, ref, Date.now(), fem) : null);
const verMax = (l) => l.filter((v) => typeof v === "string" && /^\d/.test(v)).sort((a, b) => (PA && PA.verCmp ? PA.verCmp(b, a) : 0))[0] || "";
const aggDi = (a) => (a && typeof a === "object" && typeof a.v === "string" && Number.isFinite(a.quando) ? a : null);
function righeSalute(h) {
  if (!h) return [];
  const p = el("p", { className: "hint salute" });
  if (h.stato) p.append(el("span", { className: "pill " + (h.stato.tono || "no"), textContent: h.stato.testo }), " ");
  p.append(el("span", { className: h.vita.tono === "warn" ? "warn" : "", textContent: h.vita.testo }));
  return [p, ...(h.agg ? [el("p", { className: "hint", textContent: h.agg })] : [])];
}
async function mostraStazione() {
  const sta = (await chrome.storage.session.get("stazione").catch(() => ({}))).stazione || null;
  const o = await chrome.storage.local.get(["stazione.avviso", "stazione.tolte", "aggiornaUltima"]).catch(() => ({}));
  const av = o["stazione.avviso"];
  $("staavviso").hidden = !(av && Date.now() - (av.ts || 0) < 12 * 3600e3);
  $("staavviso").textContent = av ? av.testo : "";
  const mia = chrome.runtime.getManifest().version;
  const tolte = (Array.isArray(o["stazione.tolte"]) ? o["stazione.tolte"] : []).filter((y) => y && Date.now() - (Number(y.ts) || 0) < 7 * 864e5);
  const l = sta ? (Array.isArray(sta.tutte) ? sta.tutte : [{ id: "", etichetta: sta.nome, nome: sta.nome, dal: sta.dal, via: sta.via, codice: sta.codice, presente: sta.presente }]) : [];
  const ref = verMax([mia, ...l.map((x) => x.ver)]);
  // questo PC: la versione, e l'ultimo aggiornamento se è di questa versione
  const u = o.aggiornaUltima, hq = salute({ vivo: true, ultimo: Date.now(), ver: mia, agg: u && u.v === mia ? aggDi({ ...u, auto: u.auto !== false }) : null }, "", false);
  $("questopc").textContent = `Questo PC: PS Assist ${mia}${hq && hq.agg ? ` · ${hq.agg}` : ""}.`;
  $("stasi").hidden = !sta && !tolte.length;
  $("stano").hidden = !!sta;
  if (!sta && !tolte.length) return;
  if ((staRinomina || stRin) && document.activeElement && document.activeElement.matches && document.activeElement.matches(".starig input") && !mostraStazione.forza) return;   // (mai sopra chi scrive)
  const tolteEl = tolte.map((y) => {
    const h = salute({ ver: y.ver, tolta: { quando: Number(y.ts) || 0, come: y.come === "tolta" || y.come === "telefono" ? y.come : "scaduta" } }, ref);
    return el("div", { className: "starig tolta" }, el("span", { className: "stato", textContent: `${y.nome || "Infermeria"}${y.ver ? ` · v${y.ver}` : ""}` }), ...righeSalute(h));
  });
  $("stalista").replaceChildren(...l.map((x) => {
    const nome = x.etichetta || x.nome;
    const stato = el("span", { className: "stato " + (x.presente ? "ok" : "warn"), textContent: `${nome} · collegata ${x.via === "telefono" ? "dal telefono " : ""}alle ${hhmm(x.dal)}` });
    // (3.96.7) che cosa è, e la versione: una riga sua (la prima resta com'era)
    const chi = [x.solo === true ? "Stampa Infermeria" : x.solo === false ? "un PC intero che fa da stazione" : "", x.ver ? `PS Assist ${x.ver}` : ""].filter(Boolean).join(" · ");
    const riga = el("p", { className: "hint", textContent: `${x.presente ? "Risponde adesso" : "Adesso non risponde (Chrome chiuso su quel PC, o la rete)"} · codice ${x.codice}, lo stesso sulla stazione.${x.alias ? ` Sulla sua pagina si chiama «${x.nome}».` : ""}${x.tieni === true ? " Resta installata: non si toglie da sola." : Number.isFinite(x.fino) && x.fino > Date.now() ? ` Si toglie da sola ${PA ? PA.quando(x.fino) : `alle ${hhmm(x.fino)}`}.` : ""}` });
    riga.style.marginTop = "8px";
    const h = salute({ vivo: !!x.presente, ultimo: x.presente ? Date.now() : Number(x.sentito) || 0, ver: x.ver || "", agg: aggDi(x.agg) }, ref);
    const via = el("button", { className: "via", textContent: staArmata === (x.id || "uno") ? `Scollego? Gli ordini non stamperanno più in ${nome}` : "Scollega" });
    via.style.marginLeft = "0";
    via.addEventListener("click", async () => {
      const k = x.id || "uno";
      if (staArmata !== k) { staArmata = k; setTimeout(() => { if (staArmata === k) { staArmata = ""; mostraStazione(); } }, 5000); return mostraStazione(); }
      staArmata = "";
      await chrome.runtime.sendMessage({ t: "stazioneScollega", ruolo: "medico", ...(x.id ? { id: x.id } : {}) }).catch(() => null);
      mostraStazione();
    });
    const box = el("div", { className: "starig" }, stato, riga, ...(chi ? [el("p", { className: "hint", textContent: chi })] : []), ...righeSalute(h));
    // (3.98.5) le sue stampanti, come le ha dette lei, col nome che il medico ha dato a ognuna — «Rinomina»
    if (x.id && x.stampanti) {
      for (const [tipo, parola] of [["etichette", "Etichette"], ["a4", "A4"]]) {
        const y = x.stampanti[tipo];
        if (!y || !y.nome) continue;
        box.append(el("div", { className: "stastp stnome" }, el("p", {}, el("b", { textContent: `${nome} · ${parola}: ${y.alias ? `${y.alias} (${y.nome})` : y.nome}` })),
          ...nomeStampante({ sta: x.id, tipo, nome: y.nome, alias: y.alias || "" }, () => { mostraStazione.forza = true; mostraStazione().finally(() => { mostraStazione.forza = false; }); })));
      }
    } else if (x.id && x.ver) box.append(el("p", { className: "hint", textContent: "Le sue stampanti: questa stazione non le dice — aggiornala per vederle e dar loro un nome." }));
    if (x.id && staRinomina === x.id) {
      const campo = el("input", { type: "text", maxLength: 40, value: x.alias || "", placeholder: x.nome, ariaLabel: `Il nome di «${nome}» su questo PC` });
      const fatto = async (testo) => { staRinomina = ""; await chrome.runtime.sendMessage({ t: "stazioneRinomina", id: x.id, nome: testo }).catch(() => null); mostraStazione(); };
      const salvaN = el("button", { className: "sec", textContent: "Salva" });
      salvaN.addEventListener("click", () => fatto(campo.value));
      campo.addEventListener("keydown", (e) => { if (e.key === "Enter") fatto(campo.value); if (e.key === "Escape") { staRinomina = ""; mostraStazione(); } });
      const torna = el("button", { className: "sec", textContent: "Il suo nome" });
      torna.addEventListener("click", () => fatto(""));
      box.append(el("p", {}, campo), el("p", { className: "hint", textContent: "Il nome vale solo su questo PC e sul telefono: sulla stazione resta il suo. Vuoto, torna il suo." }), salvaN, torna);
      setTimeout(() => campo.focus(), 0);
    } else if (x.id) {
      const rin = el("button", { className: "sec", textContent: "Rinomina" });
      rin.addEventListener("click", () => { staRinomina = x.id; mostraStazione(); });
      box.append(rin);
    }
    // (3.99.3) «Mappa condivisa»: la mappa del PS anche sulla pagina di questa stazione, dove l'infermiera sposta i pazienti
    // (il PC del medico li fa, coi controlli della coda del telefono). Spenta di default, per stazione.
    if (x.id) {
      const si = el("input", { type: "checkbox", checked: x.mappa === true });
      si.style.cssText = "width:auto;margin:0 8px 0 0;vertical-align:-2px";
      si.addEventListener("change", async () => {
        si.disabled = true;
        const r = await chrome.runtime.sendMessage({ t: "stazioneMappa", id: x.id, si: si.checked }).catch(() => null);
        if (!r || !r.ok) si.checked = !si.checked;
        si.disabled = false;
      });
      const lab = el("label", { className: "stamappa" }, si, el("b", { textContent: "Mappa condivisa" }));
      lab.style.cssText = "display:block;margin:10px 0 2px;font-weight:600;cursor:pointer";
      box.append(lab, el("p", { className: "hint", textContent: x.mappa === true
        ? `La mappa del PS si vede sulla pagina di ${nome}, e lì si spostano i pazienti: ogni spostamento lo fa questo PC, se nel frattempo nessuno l'ha cambiato. Viaggiano solo il nome, il triage e il posto.`
        : `Spenta: ${nome} non vede la mappa. Accesa, la vede sulla sua pagina (nome, triage e posto: nient'altro) e può spostare i pazienti.` }));
    }
    box.append(via);
    return box;
  }), ...tolteEl);
}
chrome.storage.onChanged.addListener((ch, area) => { if ((area === "session" && ch.stazione) || (area === "local" && (ch["stazione.avviso"] || ch["stazione.tolte"]))) dopoIlNome(mostraStazione); });
mostraStazione();
