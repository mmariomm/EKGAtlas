// La stampa automatica, nella pagina delle impostazioni: il solo posto dove
// si scelgono le stampanti. Le stampanti le chiede il service worker
// all'aiutante di Windows (native messaging); le scelte stanno in
// chrome.storage.local, `stampa` = { etichette, a4, ruota }, e si salvano
// appena fatte. L'A4, finché non la scegli, è la predefinita di Windows;
// scelte tutte e due, la stampa è automatica — niente interruttore: il
// dialogo del browser resta il ripiego, senza aiutante o senza le due
// stampanti. `ruota`: se SumatraPDF può girare un'etichetta più larga che
// alta — di partenza no per Zebra, ZDesigner, TSC e Citizen, sì per le altre
// (dal nome non si sa di più: la pagina di prova lo mostra). In fondo, la
// stazione di stampa collegata a questo PC; dove stampano gli ordini («Stampa
// su: PC · Infermeria», `dove`) si sceglie nel menu ⋯ del pannello.
// (Un modulo: i nomi qui non toccano quelli di portale.js.)
const $ = (id) => document.getElementById(id);
const sel = { etichette: $("setic"), a4: $("sa4") };
// come in bg.js: la rotazione scelta, o quella di partenza per quel nome
const ruotaDi = (s) => (s.ruota === "no" || s.ruota === "auto" ? s.ruota : /zebra|zdesigner|tsc|citizen/i.test(s.etichette || "") ? "no" : "auto");
let stampanti = [];   // quelle dell'aiutante; [] = aiutante non raggiungibile
let motivo = "";      // perché, se non è raggiungibile

const leggi = async () => (await chrome.storage.local.get("stampa")).stampa || {};
const salva = async (parte) => chrome.storage.local.set({ stampa: { ...(await leggi()), ...parte } });
const dice = (testo, ok) => { const m = $("sm"); m.textContent = testo; m.className = "msg " + (ok ? "ok" : "ko"); };

// lo stato in una parola (e perché), le due tendine, i bottoni
async function mostra() {
  const { stampa: s = {}, stampaEsito: e = null } = await chrome.storage.local.get(["stampa", "stampaEsito"]);
  const pronta = !!(s.etichette && s.a4);
  const persa = stampanti.length ? [s.etichette, s.a4].find((x) => x && !stampanti.includes(x)) : "";
  const [testo, tono, perche] = !stampanti.length
    ? (/non è installato/.test(motivo) ? ["non installata", "", motivo] : ["errore", "ko", motivo])
    : persa ? ["errore", "ko", `La stampante «${persa}» non c'è più su questo PC: scegline un'altra.`]
    : !pronta ? ["scegli le due stampanti", "warn", "Finché non ci sono tutt'e due, i fogli passano dal dialogo di stampa."]
    : ["attiva", "ok", e && e.ok === false ? `L'ultima stampa ${e.esito === "sconosciuto" ? "ha un esito sconosciuto" : "non è uscita"}: ${e.why}` : ""];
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
  $("sruota").value = ruotaDi(s);
  $("sruota").disabled = !stampanti.length || !s.etichette;
  $("sinst").open = !stampanti.length;
}

// chiede all'aiutante se c'è e che stampanti vede
async function controlla() {
  $("sst").textContent = "Stampa automatica: controllo…";
  $("sst").className = "stato";
  const r = await chrome.runtime.sendMessage({ t: "stampaStato" }).catch((e) => ({ ok: false, why: String(e && e.message || e) }));
  stampanti = r && r.ok ? r.stampanti : [];
  motivo = r && r.ok ? "" : (r && r.why) || "nessuna risposta";
  if (r && r.ok && !(await leggi()).a4 && stampanti.includes(r.predefinita)) await salva({ a4: r.predefinita });
  await mostra();
}

// (un'altra etichettatrice: la rotazione torna quella di partenza per il suo nome)
for (const [tipo, el] of Object.entries(sel)) el.addEventListener("change", () => salva({ [tipo]: el.value, ...(tipo === "etichette" ? { ruota: undefined } : {}) }));
$("sruota").addEventListener("change", () => salva({ ruota: $("sruota").value }));
for (const b of document.querySelectorAll("[data-prova]")) {
  b.addEventListener("click", async () => {
    const tipo = b.dataset.prova, stampante = sel[tipo].value;
    b.disabled = true;
    dice(`Mando la pagina di prova a ${stampante}…`, true);
    const r = await chrome.runtime.sendMessage({ t: "stampaProva", tipo, stampante, ...(tipo === "etichette" ? { ruota: $("sruota").value } : {}) }).catch(() => null);
    dice(r && r.ok ? `Pagina di prova ${r.esito === "stampato" ? "stampata su" : "mandata a"} ${r.stampante}: controlla che sia uscita${tipo === "etichette" ? ", dritta e intera" : ""}.`
      : `${r && r.esito === "sconosciuto" ? "Esito sconosciuto" : "Non riuscita"}: ${(r && r.why) || "nessuna risposta"}`, !!(r && r.ok));
    b.disabled = false;
  });
}
$("sric").addEventListener("click", controlla);
// le scelte cambiano anche a ogni stampa (l'esito), e «dove» dal menu ⋯ del pannello
chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && (ch.stampa || ch.stampaEsito)) { mostra(); mostraStazione(); } });
controlla();

// Le stazioni di stampa collegate (stazione-sw.js: le collega l'iPhone, col QR
// della stazione; fino a quattro): una riga ciascuna, com'è, «Rinomina» (il
// nome solo su questo PC: vuoto, torna il suo) e «Scollega» (due tocchi). Dove
// stampano gli ordini si sceglie nel menu ⋯ del pannello («Stampa su»), non qui.
const hhmm = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
let staArmata = "", staRinomina = "";
const el = (tag, props = {}, ...figli) => { const e = Object.assign(document.createElement(tag), props); e.append(...figli); return e; };
async function mostraStazione() {
  const sta = (await chrome.storage.session.get("stazione").catch(() => ({}))).stazione || null;
  const av = (await chrome.storage.local.get("stazione.avviso").catch(() => ({})))["stazione.avviso"];
  $("staavviso").hidden = !(av && Date.now() - (av.ts || 0) < 12 * 3600e3);
  $("staavviso").textContent = av ? av.testo : "";
  $("stasi").hidden = !sta;
  $("stano").hidden = !!sta;
  if (!sta) return;
  const l = Array.isArray(sta.tutte) ? sta.tutte : [{ id: "", etichetta: sta.nome, nome: sta.nome, dal: sta.dal, via: sta.via, codice: sta.codice, presente: sta.presente }];
  if (staRinomina && document.activeElement && document.activeElement.matches && document.activeElement.matches(".starig input") && !mostraStazione.forza) return;   // (mai sopra chi scrive)
  $("stalista").replaceChildren(...l.map((x) => {
    const nome = x.etichetta || x.nome;
    const stato = el("span", { className: "stato " + (x.presente ? "ok" : "warn"), textContent: `${nome} · collegata ${x.via === "telefono" ? "dal telefono " : ""}alle ${hhmm(x.dal)}` });
    const riga = el("p", { className: "hint", textContent: `${x.presente ? "Risponde adesso" : "Adesso non risponde (Chrome chiuso su quel PC, o la rete)"} · codice ${x.codice}, lo stesso sulla stazione.${x.alias ? ` Sulla sua pagina si chiama «${x.nome}».` : ""}` });
    riga.style.marginTop = "8px";
    const via = el("button", { className: "via", textContent: staArmata === (x.id || "uno") ? `Scollego? Gli ordini non stamperanno più in ${nome}` : "Scollega" });
    via.style.marginLeft = "0";
    via.addEventListener("click", async () => {
      const k = x.id || "uno";
      if (staArmata !== k) { staArmata = k; setTimeout(() => { if (staArmata === k) { staArmata = ""; mostraStazione(); } }, 5000); return mostraStazione(); }
      staArmata = "";
      await chrome.runtime.sendMessage({ t: "stazioneScollega", ruolo: "medico", ...(x.id ? { id: x.id } : {}) }).catch(() => null);
      mostraStazione();
    });
    const box = el("div", { className: "starig" }, stato, riga);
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
    box.append(via);
    return box;
  }));
}
chrome.storage.onChanged.addListener((ch, area) => { if ((area === "session" && ch.stazione) || (area === "local" && ch["stazione.avviso"])) mostraStazione(); });
mostraStazione();
