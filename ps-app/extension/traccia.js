/*
 * PS Assist — la TRACCIA di un giro della ricetta SISS e della terapia: le
 * funzioni pure (niente chrome, niente DOM), le stesse ovunque — nel service
 * worker (traccia-sw.js, che la tiene e la salva), nella scheda del SISS
 * (ricetta-siss.js) e nel gestionale (content.js, 85-terapia.js), che la
 * scrivono. Le prove di test/nodo/traccia.mjs la caricano così com'è.
 *
 * Una traccia è una riga per passo, con l'ora al millesimo: che cosa PS Assist
 * ha cercato e con che selettore, quanti elementi ha trovato, che cosa offriva
 * una tendina (i farmaci: testi e codici, non dati del paziente) e che cosa ha
 * scelto e perché, il valore riletto di un campo, ogni attesa scaduta, l'esito
 * e la frase mostrata al medico; poi, per qualche minuto, che cosa fa il medico
 * a mano. RISERVATEZZA PER COSTRUZIONE: chi scrive un passo passa i valori da
 * qui — `pulisci` toglie codici fiscali, date e le parole del nome del paziente
 * che chi scrive conosce; un testo libero (un quesito, una nota, il codice
 * fiscale scritto nel SISS) non si scrive mai: `lunghezza`. Gli identificativi
 * (name, id) perdono i numeri lunghi (un episodio nel nome di una tabella).
 */
(function (g) {
  const RIGHE_MAX = 500, BYTE_MAX = 120 * 1024, TESTA = 250, RIGA_MAX = 2400, CAMPO_MAX = 120, VOCI_MAX = 30;
  const CF_RE = /[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]/gi;
  const DATA_RE = /(?<!\d)\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})(?!\d)/g;
  const MAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const senzaAccenti = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");

  // le parole del nome del paziente (3 lettere o più) e il suo codice fiscale: chi scrive le conosce, e le toglie
  function nomiDa(nome, cf) {
    const p = senzaAccenti(nome).toUpperCase().split(/[^A-Z']+/).filter((w) => w.length >= 3);
    return [...new Set([...p, ...(cf ? [String(cf).toUpperCase()] : [])])].slice(0, 12);
  }
  // un testo che può finire in una traccia: CF, date, email, il nome del paziente → segnaposto; corto
  function pulisci(s, nomi = [], max = CAMPO_MAX) {
    let t = String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
    t = t.replace(CF_RE, "«CF»").replace(MAIL_RE, "«email»").replace(DATA_RE, "«data»");
    for (const w of Array.isArray(nomi) ? nomi : []) {
      if (!w || w.length < 3) continue;
      const lettere = senzaAccenti(w).toUpperCase();
      t = senzaAccenti(t).toUpperCase().includes(lettere)
        ? t.replace(new RegExp(`(?<![A-Za-zÀ-ÿ])${escRe(w)}(?![A-Za-zÀ-ÿ])`, "gi"), "«paziente»")
          .replace(new RegExp(`(?<![A-Za-zÀ-ÿ])${escRe(lettere)}(?![A-Za-zÀ-ÿ])`, "gi"), "«paziente»")
        : t;
    }
    return t.length > max ? t.slice(0, max) + "…" : t;
  }
  // un testo che non si scrive: solo quanto è lungo
  const lunghezza = (s) => `«${String(s ?? "").length} car.»`;
  // un identificativo (name, id, formcontrolname, una classe): senza numeri lunghi, senza spazi
  const ident = (s) => String(s ?? "").replace(/\d{5,}/g, "#").replace(/[^\w.:#\[\]\-]/g, "").slice(0, 60);

  // Un campo o un bottone, descritto senza il suo valore: { tag, type, name, id, fc (formcontrolname),
  // etich (l'etichetta vicina, corta), testo (di un bottone) } → «input[text] name=QUANTITA_3 «Quantità»»
  function descrivi(d, nomi = []) {
    if (!d || typeof d !== "object") return "?";
    const tag = ident(String(d.tag || "?").toLowerCase());
    const tipo = d.type ? `[${ident(String(d.type).toLowerCase())}]` : "";
    const parti = [`${tag}${tipo}`];
    if (d.fc) parti.push(`fc=${ident(d.fc)}`);
    if (d.name) parti.push(`name=${ident(d.name)}`);
    if (d.id) parti.push(`id=${ident(d.id)}`);
    if (d.cls) parti.push(`.${ident(d.cls)}`);
    const e = pulisci(d.etich || d.testo || "", nomi, 40);
    if (e) parti.push(`«${e}»`);
    return parti.join(" ");
  }
  // il valore di un campo: il testo solo se è un campo di farmaco o di posologia (`chiaro`), se no quanto è lungo
  const valore = (v, chiaro, nomi = []) => (chiaro ? `«${pulisci(v, nomi, 80)}»` : lunghezza(v));

  // i dati di un passo, in una riga: k=v · k=[3] a | b | c
  function fmt(v, nomi, d = 0) {
    if (v == null) return "—";
    if (typeof v === "number") return Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : "?";
    if (typeof v === "boolean") return v ? "sì" : "no";
    if (Array.isArray(v)) {
      const l = v.slice(0, VOCI_MAX).map((x) => fmt(x, nomi, d + 1));
      return `[${v.length}]${l.length ? " " + l.join(" | ") : ""}${v.length > VOCI_MAX ? ` | …altre ${v.length - VOCI_MAX}` : ""}`;
    }
    if (typeof v === "object") return d > 2 ? "{…}" : `{${Object.entries(v).slice(0, 16).map(([k, x]) => `${ident(k)}: ${fmt(x, nomi, d + 1)}`).join(", ")}}`;
    return pulisci(v, nomi, 100);
  }
  function datiRiga(o, nomi = []) {
    if (!o || typeof o !== "object") return "";
    const s = Object.entries(o).filter(([, v]) => v !== undefined).slice(0, 24).map(([k, v]) => `${ident(k)}=${fmt(v, nomi)}`).join(" · ");
    return s.length > RIGA_MAX ? s.slice(0, RIGA_MAX) + "…" : s;
  }
  // un passo, già pulito: { ts, fase, testo, dati } (dati: la riga dei dati)
  function passo(fase, testo, dati = null, nomi = [], ts = Date.now()) {
    return { ts: Number(ts) || Date.now(), fase: ident(fase).slice(0, 14) || "passo", testo: pulisci(testo, nomi, 300), dati: datiRiga(dati, nomi) };
  }
  // un passo arrivato da fuori (un messaggio): ripulito di nuovo — CF, date, lunghezze
  function rinormalizza(p) {
    if (!p || typeof p !== "object") return null;
    return { ts: Number(p.ts) || Date.now(), fase: ident(p.fase).slice(0, 14) || "passo", testo: pulisci(p.testo, [], 300),
      dati: (() => { const s = pulisci(p.dati, [], RIGA_MAX); return s; })() };
  }
  const lungRiga = (p) => 40 + String(p.testo || "").length + String(p.dati || "").length;
  // Aggiunge i passi alla traccia, coi tetti: al più RIGHE_MAX righe e BYTE_MAX byte. Oltre si
  // tolgono quelli di MEZZO (le prime TESTA righe e le ultime restano: l'inizio e la fine contano)
  function aggiungi(t, passi) {
    if (!t || !Array.isArray(t.passi)) return t;
    for (const x of Array.isArray(passi) ? passi : []) {
      const p = rinormalizza(x);
      if (!p) continue;
      t.passi.push(p);
      t.byte = (t.byte || 0) + lungRiga(p);
      while (t.passi.length > RIGHE_MAX || (t.byte > BYTE_MAX && t.passi.length > 20)) {
        // (righe grosse: il taglio scende verso la metà, così anche l'inizio si accorcia)
        const i = Math.min(TESTA, Math.floor(t.passi.length / 2));
        const [via] = t.passi.splice(i, 1);
        t.byte -= lungRiga(via);
        t.tolte = (t.tolte || 0) + 1;
        t.taglio = i;
      }
    }
    return t;
  }
  const due = (n, k = 2) => String(n).padStart(k, "0");
  const ora = (ts) => { const d = new Date(ts); return `${due(d.getHours())}:${due(d.getMinutes())}:${due(d.getSeconds())}.${due(d.getMilliseconds(), 3)}`; };
  const giorno = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}`; };
  const NOMI_TIPO = { ricetta: "della ricetta SISS («Apri SISS prescrizioni»)", terapia: "della Terapia («Prepara nel gestionale»)" };
  // il testo per una persona: un'intestazione e una riga per passo
  function testo(t, versione = "") {
    if (!t) return "";
    const t0 = t.t0 || (t.passi[0] && t.passi[0].ts) || 0;
    const righe = [
      `PS Assist ${versione} · traccia ${NOMI_TIPO[t.tipo] || t.tipo} · giro ${ident(t.id)}`,
      `inizio ${giorno(t0)} ${ora(t0)} (ora del PC)${t.fine ? ` · fine del giro ${ora(t.fine)}` : ""}${t.chiusa ? ` · traccia chiusa ${ora(t.chiusa)} (${pulisci(t.comeChiusa || "", [], 60)})` : ""}`,
      `esito: ${pulisci(t.esito || "(non ancora finito)", [], 40)}${t.frase ? ` · frase mostrata: «${pulisci(t.frase, [], 300)}»` : ""}`,
      "una riga per passo: ora, secondi dall'inizio, fase, che cosa — niente del paziente (nomi e codici fiscali «…», testi liberi solo come lunghezza)",
      "-".repeat(60),
    ];
    t.passi.forEach((p, i) => {
      if (i === (t.taglio ?? TESTA) && t.tolte) righe.push(`… ${t.tolte} passi nel mezzo tolti (la traccia ha un tetto) …`);
      const dt = (p.ts - t0) / 1000;
      righe.push(`${ora(p.ts)} ${((dt < 0 ? "-" : "+") + Math.abs(dt).toFixed(3) + "s").padStart(10)}  ${String(p.fase).padEnd(10)} ${p.testo}${p.dati ? `  · ${p.dati}` : ""}`);
    });
    return righe.join("\n") + "\n";
  }
  const nuova = (tipo, id, ts = Date.now()) => ({ tipo: tipo === "terapia" ? "terapia" : "ricetta", id: ident(id).slice(0, 40), t0: ts, agg: ts, stato: "giro", passi: [], byte: 0, tolte: 0 });

  g.PsaTraccia = { RIGHE_MAX, BYTE_MAX, TESTA, nomiDa, pulisci, lunghezza, ident, descrivi, valore, datiRiga, passo, rinormalizza, aggiungi, testo, nuova };
})(globalThis);
