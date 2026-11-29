/*
 * PS Assist — UNA presa WebSocket verso il ripetitore del ponte (/ponte/ws):
 * il battito, i tentativi, fino a quando tenerla. La stessa per il ponte
 * verso l'iPhone (ruolo `pc`) e per la stazione di stampa (`medico`,
 * `stazione`, e le stanze dell'abbinamento).
 *
 * Di solito vive nel documento fuori schermo (fuori.html, fuori.js), che
 * sopravvive ai riavvii del service worker: così una presa si apre una volta e
 * resta, invece di rifarsi a ogni risveglio. Su un Chrome senza
 * chrome.offscreen vive nel service worker (fuori-sw.js, il ripiego), come
 * fino alla 3.86.
 *
 * Le regole, le stesse ovunque:
 *   - battito: «ping» ogni 30 secondi (il ripetitore risponde «pong» da sé,
 *     senza svegliarsi); senza «pong» entro 15 secondi la presa è morta, e si
 *     riprova;
 *   - caduta: si riprova dopo 1 secondo, poi il doppio ogni volta, col caso
 *     (±50 %: un ripetitore che torna non si vede arrivare tutti insieme), e
 *     mai più di 1 minuto fra un tentativo e l'altro (prima fino a 5 minuti:
 *     dopo un guasto della rete, il PC e la stazione tornavano su anche 6
 *     minuti dopo la rete); il conto ricomincia da capo solo dopo una
 *     presa rimasta su 2 minuti (una che cade ogni minuto non fa ripartire da
 *     1 secondo);
 *   - apertura: una presa che in 15 secondi non si è aperta si chiude, e si
 *     riprova (una rete appena tornata può lasciarla appesa);
 *   - `adesso()` (la rete che torna, l'evento «online»): il tentativo in
 *     programma si fa subito, e una presa che sembra aperta si sente col
 *     battito; una richiesta `subito` "ora" (una pagina del gestionale che si
 *     carica: il ponte serve adesso) lo stesso, senza toccare un 4403;
 *   - 4001 (un'altra presa dello stesso ruolo ha preso il suo posto): nessun
 *     tentativo fino alla prossima richiesta (tieni);
 *   - 4403 (il ripetitore non vuole questa presa): ferma, «Scollegato»; solo
 *     un'altra stanza o una richiesta `subito` (un gesto) la riprova;
 *   - mai due: la vecchia si chiude (1000) prima di aprirne un'altra;
 *   - `fino`: l'ora oltre la quale non serve più, e si chiude da sé (null:
 *     finché qualcuno non dice altro). La decide il service worker (quando
 *     serve: ponte-sw.js, stazione-sw.js); qui si rispetta anche se lui dorme.
 *   - l'entrata (3.87): il ripetitore manda una sfida, e la presa risponde con
 *     la prova della chiave d'entrata (HMAC-SHA256). Le chiavi d'entrata
 *     arrivano dal service worker nel frammento dell'indirizzo
 *     (`#p=<chiavi per la prova>&c=<la propria>&a=<quelle dell'altro ruolo>`),
 *     che resta qui: alla rete va l'indirizzo senza frammento, e nessun
 *     segreto viaggia mai nell'indirizzo. Una chiave dell'altro ruolo può
 *     portare la sua scadenza (`chiave~ms`: la stanza la tiene fino ad allora);
 *     `q=` sono quelle che si danno alla stanza solo se la sfida dice che la
 *     prova è ormai obbligo (`obbligo`: dopo il taglio, l'altro ruolo senza la
 *     sua chiave aspetterebbe per sempre). `registrata`: la stanza ha detto di
 *     tenere la chiave propria (`c`) — solo allora si butta quella di prima.
 */
(function (g) {
  "use strict";
  // (i test possono accorciarli: fuori.js, «fuoriRegola»)
  const PRESA = { battito: 30e3, pong: 15e3, primo: 1e3, max: 60e3, tenuta: 120e3, apre: 15e3 };
  const ora = () => Date.now();
  // l'indirizzo per la rete (senza frammento) e le chiavi d'entrata del frammento
  const B64U = /^[A-Za-z0-9_-]{43}$/;
  function entrata(url) {
    const i = url.indexOf("#");
    if (i < 0) return { rete: url, prova: [], chiave: "", altro: [], obbligo: [] };
    const q = new URLSearchParams(url.slice(i + 1));
    const lista = (x) => String(q.get(x) || "").split(",").filter((c) => B64U.test(c)).slice(0, 4);
    // (chiave, o chiave~scadenza: { c, fino })
    const conFino = (x) => String(q.get(x) || "").split(",").map((t) => /^([A-Za-z0-9_-]{43})(?:~(\d{1,15}))?$/.exec(t))
      .filter(Boolean).map((m) => (m[2] ? { c: m[1], fino: Number(m[2]) } : m[1])).slice(0, 3);
    const c = String(q.get("c") || "");
    return { rete: url.slice(0, i), prova: lista("p"), chiave: B64U.test(c) ? c : "", altro: conFino("a"), obbligo: conFino("q") };
  }
  const soloProve = (u1, u2) => {
    const a = entrata(u1), b = entrata(u2), s = JSON.stringify;
    return a.rete === b.rete && a.chiave === b.chiave && s(a.altro) === s(b.altro);
  };
  const b64u = (b) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const daB64u = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((t.length + 3) % 4)), (c) => c.charCodeAt(0));
  async function prova(chiave, sfida) {
    const k = await g.crypto.subtle.importKey("raw", daB64u(chiave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return b64u(new Uint8Array(await g.crypto.subtle.sign("HMAC", k, new TextEncoder().encode("ps-ponte/entra|" + sfida))));
  }
  const TETTO = 2 ** 31 - 1;   // (setTimeout non va oltre)

  class PresaWs {
    // eventi: { dati(ArrayBuffer), stato(stato) }
    constructor(nome, eventi = {}) {
      Object.assign(this, { nome, eventi, url: "", ws: null, su: false, pari: false, registrata: false, fino: 0, fermo: 0, aperta: 0, ver: 0,
        tentativi: 0, prossimo: 0, entrate: 0, codice: 0, tRiprova: 0, tPong: 0, tFino: 0, tApre: 0 });
      this.tBattito = setInterval(() => this.battito(), PRESA.battito);
    }
    // tenuta: aperta, in apertura, o in attesa del prossimo tentativo
    get tenuta() { return !!this.url; }
    // Com'è adesso, con un numero che cresce a ogni sguardo (`ver`): chi lo riceve per due strade
    // (la risposta a «tieni», un messaggio) tiene il più nuovo, mai uno vecchio arrivato dopo.
    stato() {
      return { nome: this.nome, url: this.url, su: this.su, pari: this.pari, registrata: this.registrata, fino: this.fino, fermo: this.fermo, codice: this.codice,
        collego: !!this.ws && !this.su, prossimo: this.prossimo, aperta: this.aperta, entrate: this.entrate, ver: ++this.ver };
    }
    dici() { try { this.eventi.stato && this.eventi.stato(this.stato()); } catch { /* chi ascolta non c'è più */ } }
    // Serve verso `url` fino a `fino` (ms; null = senza scadenza; 0 o passato = chiudi).
    // Ogni richiesta toglie il fermo di un 4001; `subito` non aspetta il prossimo tentativo, e (true: un gesto) riprova
    // anche dopo un 4403 — "ora" (una pagina del gestionale che si carica) no.
    tieni(url, fino, subito = false) {
      if (!url || fino === 0 || (fino != null && !(fino > ora()))) return this.chiudi();
      clearTimeout(this.tFino); this.tFino = 0;
      this.fino = fino == null ? null : fino;
      if (fino != null) this.tFino = setTimeout(() => { this.tFino = 0; if (this.fino != null && this.fino <= ora() + 50) this.chiudi(); }, Math.min(TETTO, fino - ora()));
      // (cambiano solo le chiavi con cui si prova, `p`/`q`, su una presa già entrata: valgono solo per entrare —
      // la prossima volta; questa resta, e non si perde niente di quello che passa adesso)
      if (url !== this.url && this.su && this.registrata && soloProve(url, this.url)) this.url = url;
      if (url !== this.url) {
        this.chiudiPresa();
        clearTimeout(this.tRiprova); this.tRiprova = 0; this.prossimo = 0;
        Object.assign(this, { url, tentativi: 0, fermo: 0, codice: 0 });
      }
      if (this.fermo === 4403 && subito !== true) return this.dici();
      if (this.ws) return this.dici();                        // aperta, o si sta aprendo
      if (this.tRiprova && !subito) return this.dici();       // un tentativo già in programma: si aspetta lui
      this.fermo = 0;
      this.apri();
    }
    // non serve più: chiusa, e nessun tentativo
    chiudi() {
      clearTimeout(this.tFino); this.tFino = 0;
      clearTimeout(this.tRiprova); this.tRiprova = 0;
      const cera = !!this.url || !!this.ws;
      Object.assign(this, { url: "", fino: 0, prossimo: 0, tentativi: 0, fermo: 0 });
      this.chiudiPresa();
      if (cera) this.dici();
    }
    // La rete è tornata («online»): il tentativo in programma, subito; una presa che sembra aperta, sentita col
    // battito (se è morta col guasto, il «pong» non torna e si rifà). Un 4001 o un 4403 restano com'erano.
    adesso() {
      if (!this.url) return;
      if (this.ws) { if (this.su) this.battito(); return; }
      if (this.fermo) return;
      this.apri();
      this.dici();
    }
    chiudiPresa() {
      const ws = this.ws;
      this.ws = null; this.su = false; this.pari = false; this.registrata = false; this.aperta = 0;
      clearTimeout(this.tPong); this.tPong = 0;
      clearTimeout(this.tApre); this.tApre = 0;
      if (ws) {
        ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
        try { ws.close(1000, "fine"); } catch { /* già chiusa */ }
      }
    }
    apri() {
      clearTimeout(this.tRiprova); this.tRiprova = 0; this.prossimo = 0;
      this.chiudiPresa();
      let ws;
      const e = entrata(this.url);
      try { ws = new WebSocket(e.rete); } catch { this.riprova(); this.dici(); return; }
      ws.binaryType = "arraybuffer";
      this.ws = ws; this.entrate++;
      // (non si apre entro `apre`: chiusa, e si riprova)
      this.tApre = setTimeout(() => { this.tApre = 0; if (this.ws === ws && !this.su) this.caduta(0); }, PRESA.apre);
      ws.onopen = () => { if (this.ws !== ws) return; clearTimeout(this.tApre); this.tApre = 0; this.su = true; this.aperta = ora(); this.codice = 0; this.dici(); };
      ws.onmessage = (ev) => {
        if (this.ws !== ws) return;
        if (ev.data === "pong") { clearTimeout(this.tPong); this.tPong = 0; return; }
        if (typeof ev.data === "string") {
          let m = null;
          try { m = JSON.parse(ev.data); } catch { return; }
          if (m && typeof m.pari === "boolean" && m.pari !== this.pari) { this.pari = m.pari; this.dici(); }
          // entrata: la stanza tiene la chiave propria (l'aveva già, o l'ha appena scritta)
          if (m && typeof m.entrato === "number" && e.chiave) { const r = m.registrata !== false; if (r !== this.registrata) { this.registrata = r; this.dici(); } }
          // la sfida dell'entrata: la prova con ogni chiave che si ha, e (il PC) le chiavi da tenere
          if (m && typeof m.sfida === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(m.sfida) && (e.prova.length || e.chiave)) {
            Promise.all([...new Set([e.chiave, ...e.prova].filter(Boolean))].map((c) => prova(c, m.sfida))).then((l) => {
              if (this.ws !== ws || ws.readyState !== 1) return;
              const altro = e.altro.length ? e.altro : m.obbligo ? e.obbligo : [];
              ws.send(JSON.stringify({ prova: l, ...(e.chiave ? { chiave: e.chiave } : {}), ...(altro.length ? { altro } : {}) }));
            }).catch(() => {});
          }
          return;
        }
        try { this.eventi.dati && this.eventi.dati(ev.data); } catch { /* chi ascolta non c'è più */ }
      };
      ws.onclose = (ev) => {
        if (this.ws !== ws) return;
        this.caduta(ev && ev.code);
      };
    }
    // caduta (o morta senza dirlo): si riprova, se serve ancora e se il ripetitore non ha detto di no
    caduta(codice) {
      const durata = this.aperta ? ora() - this.aperta : 0;
      this.chiudiPresa();
      this.codice = codice || 0;
      if (durata >= PRESA.tenuta) this.tentativi = 0;
      if (codice === 4001 || codice === 4403) this.fermo = codice;
      else this.riprova();
      this.dici();
    }
    riprova() {
      clearTimeout(this.tRiprova); this.tRiprova = 0; this.prossimo = 0;
      if (!this.url) return;
      // (il caso porta l'attesa fino a 1,5 volte: il tetto della base è 2/3 di `max`, e l'attesa non lo passa mai)
      const b = Math.min(PRESA.max / 1.5, PRESA.primo * 2 ** Math.min(this.tentativi++, 20));
      const ms = Math.max(50, Math.round(b * (0.5 + Math.random())));
      this.prossimo = ora() + ms;
      this.tRiprova = setTimeout(() => {
        this.tRiprova = 0; this.prossimo = 0;
        if (this.url && !this.ws) { this.apri(); this.dici(); }
      }, ms);
    }
    manda(f) {
      const ws = this.ws;
      if (!ws || !this.su || ws.readyState !== 1) return false;
      try { ws.send(f); return true; } catch { return false; }
    }
    battito() {
      const ws = this.ws;
      if (!ws || !this.su || ws.readyState !== 1 || this.tPong) return;
      try { ws.send("ping"); } catch { return; }
      this.tPong = setTimeout(() => { this.tPong = 0; if (this.ws === ws) this.caduta(0); }, PRESA.pong);
    }
    // (i test accorciano il battito: l'intervallo si rifà)
    ribatti() { clearInterval(this.tBattito); this.tBattito = setInterval(() => this.battito(), PRESA.battito); }
  }

  g.PRESA = PRESA;
  g.PresaWs = PresaWs;
})(globalThis);
