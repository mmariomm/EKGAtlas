#!/usr/bin/env node
/*
 * Il ponte, senza browser: la cifratura (HKDF, AES-GCM, numeri d'ordine,
 * dati autenticati, il codice dell'associazione), la logica del ripetitore,
 * il Worker del sito con un ambiente finto, la configurazione di Cloudflare, e il service worker del PC (ponte-sw.js) in
 * una vm, con un telefono finto: le regole della sessione una per una.
 *   node test/ponte-cripto.mjs
 */
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let fail = 0;
const check = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const errore = async (p) => { try { await p; return "nessuno"; } catch (e) { return e.codice || e.message; } };
const sospendi = (ms) => new Promise((r) => setTimeout(r, ms));
const leggi = (f) => readFileSync(join(root, f), "utf8");
const leggiSe = (f) => { try { return leggi(f); } catch { return ""; } };
// un blocco che si rompe a metà è un controllo fallito, non la fine della prova
const blocco = (fn) => fn().catch((e) => check(false, `blocco interrotto: ${e && e.message || e}`));

await import(join(root, "../public/ponte/cripto.js"));
const P = globalThis.PonteCripto;

console.log("\nponte: la cifratura");
check(leggi("extension/ponte-cripto.js") === leggi("../public/ponte/cripto.js"),
  "l'estensione e il telefono usano lo stesso file (extension/ponte-cripto.js = public/ponte/cripto.js)");
const K = P.casuale(32), K2 = P.casuale(32);
const a = await P.chiaviCoppia(K), a2 = await P.chiaviCoppia(new Uint8Array(K)), b = await P.chiaviCoppia(K2);
check(/^[0-9a-f]{32}$/.test(a.stanza) && a.stanza === a2.stanza && a.stanza !== b.stanza,
  `la stanza viene da K (stessa K, stessa stanza; un'altra K, un'altra): ${a.stanza}`);
check(await errore(P.chiaviCoppia(P.casuale(31))) !== "nessuno", "una chiave che non è di 32 byte non vale");
const cod = await P.codice(K);
check(/^\d{3} \d{3}$/.test(cod) && cod === await P.codice(new Uint8Array(K)) && cod !== await P.codice(K2),
  `il codice dell'associazione: sei cifre da K, uguali sul PC e sul telefono solo con la stessa chiave (${cod})`);

// il saluto, nei due versi, con le sue chiavi
const s1 = await P.sigilla(a.salutoTel, P.TIPO.SALUTO_TEL, 0, { v: 1, n: "abc" });
check((await P.apri(a.salutoTel, s1, P.TIPO.SALUTO_TEL)).dati.n === "abc", "il saluto del telefono si apre con la chiave di quel verso");
check(await errore(P.apri(a.salutoPc, s1, P.TIPO.SALUTO_TEL)) === "chiave", "…e non con quella dell'altro verso");
check(await errore(P.apri(b.salutoTel, s1, P.TIPO.SALUTO_TEL)) === "chiave", "…né con quella di un'altra associazione");
check(await errore(P.apri(a.salutoTel, s1, P.TIPO.SALUTO_PC)) === "tipo", "un tipo inatteso si scarta prima di decifrare");

// la sessione: due numeri casuali, chiavi nuove
const nT = P.casuale(16), nP = P.casuale(16);
const sTel = P.canaleTel(await P.chiaviSessione(K, nT, nP));
const sPc = P.canalePc(await P.chiaviSessione(K, nT, nP));
const f1 = await sTel.cifra({ cmd: "pazienti", id: 1 });
check((await sPc.decifra(f1)).cmd === "pazienti", "telefono → PC: decifrato con le chiavi della sessione");
check((await sTel.decifra(await sPc.cifra({ re: 1, ok: true }))).ok === true, "PC → telefono: anche");
check(await errore(sPc.decifra(f1)) === "ripetuto", "lo stesso messaggio due volte: il secondo si scarta (ripetuto)");
const f2 = await sTel.cifra({ id: 2 }), f3 = await sTel.cifra({ id: 3 });
check((await sPc.decifra(f3)).id === 3 && await errore(sPc.decifra(f2)) === "ripetuto",
  "arrivato dopo uno più nuovo: scartato (il numero d'ordine cresce sempre)");
await sTel.cifra({ id: 4 });   // perso per strada
check((await sPc.decifra(await sTel.cifra({ id: 5 }))).id === 5, "un messaggio perso per strada non blocca i successivi");
const altra = P.canalePc(await P.chiaviSessione(K, P.casuale(16), nP));
check(await errore(altra.decifra(await sTel.cifra({ id: 6 }))) === "chiave", "un'altra sessione (un altro numero casuale) ha chiavi sue");
check(await errore(P.canalePc(await P.chiaviSessione(K2, nT, nP)).decifra(await sTel.cifra({ id: 7 }))) === "chiave",
  "un'altra associazione con gli stessi numeri: niente");
// «ripetuto» si decide DOPO aver decifrato: il primo messaggio (n. 1) di una
// sessione nuova, arrivato alla sessione vecchia (già al n. 7), non è «ripetuto»
// ma «non è mio» — e chi lo riceve prova la sessione nuova
const nuovaTel = P.canaleTel(await P.chiaviSessione(K, P.casuale(16), nP));
check(await errore(sPc.decifra(await nuovaTel.cifra({ id: 1, cmd: "ciao" }))) === "chiave",
  "il n. 1 di un'altra sessione non passa per «ripetuto» (solo un messaggio decifrato può esserlo)");

// manomissioni: testata (AAD), testo cifrato, versione
const buono = await sTel.cifra({ id: 8, cmd: "nota", testo: "ROSSI" });
const cambia = (f, i, x) => { const g = new Uint8Array(f); g[i] ^= x; return g; };
check(await errore(sPc.decifra(cambia(buono, 9, 0x40))) === "chiave", "un numero d'ordine cambiato rompe l'autenticazione (è nei dati autenticati)");
check(await errore(sPc.decifra(cambia(buono, buono.length - 3, 1))) === "chiave", "un byte del testo cifrato cambiato: scartato");
check(await errore(sPc.decifra(cambia(buono, 0, 0x7))) === "versione", "un'altra versione: scartata");
check(await errore(sPc.decifra(buono.subarray(0, 20))) !== "nessuno", "un messaggio troncato: scartato");
check((await sPc.decifra(buono)).testo === "ROSSI", "e l'originale passa ancora, dopo i tentativi falliti");
const x1 = await P.sigilla(a.salutoTel, 1, 0, { n: 1 }), x2 = await P.sigilla(a.salutoTel, 1, 0, { n: 1 });
check(Buffer.compare(Buffer.from(x1), Buffer.from(x2)) !== 0, "lo stesso messaggio cifrato due volte non è mai uguale (IV casuale)");
check(!Buffer.from(buono).toString("latin1").includes("ROSSI") && !Buffer.from(buono).toString("latin1").includes("nota"), "dentro il messaggio non si legge niente in chiaro");
// in parallelo: escono in ordine
const tanti = await Promise.all([1, 2, 3, 4, 5].map((i) => sTel.cifra({ id: 100 + i })));
let inOrdine = true;
for (const f of tanti) inOrdine = inOrdine && !!(await sPc.decifra(f).catch(() => null));
check(inOrdine, "cinque messaggi cifrati insieme escono in ordine: nessuno scartato dall'altra parte");

// il frammento del QR
const fr = P.frammento(K, 1893456000000);
const letto = P.leggiFrammento("#" + fr);
check(letto && letto.scade === 1893456000000 && Buffer.compare(Buffer.from(letto.k), Buffer.from(K)) === 0, `il frammento del QR torna com'era (#${fr.slice(0, 12)}…)`);
check(P.leggiFrammento("#k=abc&scade=1") === null && P.leggiFrammento("#k=" + P.b64u(K)) === null && P.leggiFrammento("") === null,
  "un frammento monco o sbagliato non vale");

console.log("\nponte: la logica del ripetitore");
const L = await import(join(root, "../worker/ponte-logica.js"));
const { Stanza, PONTE, leggiStanza, intestazioniApp } = L;
check(leggiStanza("https://x/ponte/ws?r=" + a.stanza + "&ruolo=pc").ok && !leggiStanza("https://x/ponte/ws?r=zz&ruolo=pc").ok
  && !leggiStanza("https://x/ponte/ws?r=" + a.stanza + "&ruolo=altro").ok, "la stanza è 32 cifre esadecimali, il ruolo pc o tel");
// Le prese finte: `battito` è l'ultimo «ping» (quello che su Cloudflare dice
// getWebSocketAutoResponseTimestamp); `chiusi` ogni chiusura che il ripetitore
// MANDA sulla rete (a una presa morta resterebbe in sospeso).
const finto = () => {
  const prese = [];
  const io = {
    prese, inviati: [], chiusi: [],
    tutte: () => prese.filter((p) => !p.uscita), aperta: (p) => p.aperta,
    invia: (p, d) => io.inviati.push([p.nome, d]),
    chiudi: (p, c, perche) => { p.aperta = false; io.chiusi.push([p.nome, c, perche]); },
    leggi: (p) => p.st || null, scrivi: (p, s) => { p.st = s; }, battito: (p) => p.battito || 0,
  };
  const nuova = (nome) => { const p = { nome, aperta: true }; prese.push(p); return p; };
  // (l'altro capo chiude, o cade: la presa esce dall'elenco)
  const esce = (st, p, ora) => { p.aperta = false; st.esce(p, ora); p.uscita = true; };
  return { io, nuova, esce, st: new Stanza(io) };
};
check(PONTE.inattivoMs >= 75e3 && PONTE.vivoMs >= 45e3 && PONTE.vivoMs < PONTE.inattivoMs && !("prossimaSveglia" in L) && !/sveglia/i.test(Object.keys(PONTE).join()),
  "i client battono ogni 30 s: muta dopo 75 (due battiti e mezzo), viva fino a 45 (uno può tardare); nessuna sveglia del ripetitore");
{
  const { io, nuova, esce, st } = finto();
  const pc = nuova("pc"), tel = nuova("tel");
  st.entra(pc, "pc", 0);
  check(JSON.stringify(io.inviati) === JSON.stringify([["pc", '{"pari":false}']]), "il PC entra da solo: «dall'altra parte non c'è nessuno»");
  st.entra(tel, "tel", 0);
  check(io.inviati.slice(1).map((x) => x.join(" ")).join(" | ") === 'tel {"pari":true} | pc {"pari":true}', "entra il telefono: lo sanno tutti e due");
  io.inviati.length = 0;
  const dati = new Uint8Array([1, 2, 3]);
  st.messaggio(tel, dati, 1);
  st.messaggio(tel, "ciao in chiaro", 2);
  check(io.inviati.length === 1 && io.inviati[0][0] === "pc" && io.inviati[0][1] === dati, "il binario passa all'altra presa così com'è; il testo non passa");
  const tel2 = nuova("tel2");
  st.entra(tel2, "tel", 3);
  check(JSON.stringify(io.chiusi) === JSON.stringify([["tel", 4001, "sostituita"]]) && io.inviati.some(([n, d]) => n === "tel2" && d === '{"pari":true}')
    && !io.inviati.some(([, d]) => d === '{"pari":false}'),
    "un'altra scheda del telefono entra: la vecchia, che si sentiva, riceve la chiusura subito (4001, «Aperto su un altro dispositivo»); il PC non vede mai «nessuno»");
  io.inviati.length = 0;
  st.messaggio(pc, dati, 4);
  check(io.inviati.length === 1 && io.inviati[0][0] === "tel2", "il PC parla: arriva alla presa nuova, non alla vecchia");
  esce(st, tel, 6);
  check(io.inviati.length === 1, "…e la vecchia che esce non dice al PC «non c'è più nessuno»");
  // il PC che si rifà (il suo service worker ripartito): la presa vecchia è morta (zitta da più di 30 s) — ritirata, nessuna chiusura sulla rete
  const pcVecchio = pc, pc2 = nuova("pc2");
  pcVecchio.battito = 5;
  io.inviati.length = 0;
  st.entra(pc2, "pc", 5 + PONTE.vivoMs + 1);
  check(pcVecchio.st.via === 4001 && io.chiusi.length === 1 && !io.inviati.some(([, d]) => d === '{"pari":false}') && io.inviati.some(([n, d]) => n === "tel2" && d === '{"pari":true}'),
    "il PC che si rifà ritira la presa vecchia (4001) senza mandarle niente: fuori dai conti; il telefono vede solo «c'è»");
  st.messaggio(pcVecchio, dati, 8);
  check(JSON.stringify(io.chiusi.at(-1)) === JSON.stringify(["pc", 4001, "sostituita"]), "se la presa vecchia invece parla (era viva), la chiusura le arriva allora, 4001");
  st.messaggio(tel2, new Uint8Array(PONTE.frameMax + 1), 7);
  check(io.chiusi.some(([n, c]) => n === "tel2" && c === 1009) && io.inviati.some(([n, d]) => n === "pc2" && d === '{"pari":false}'),
    "un messaggio oltre 1 MB chiude la presa (1009), e il PC lo sa subito");
  io.inviati.length = 0;
  esce(st, tel2, 8);
  check(io.inviati.length === 0, "(quando poi la chiusura torna, non lo si ridice)");
  const tel3 = nuova("tel3");
  st.entra(tel3, "tel", 9);
  io.inviati.length = 0;
  esce(st, tel3, 10);
  check(JSON.stringify(io.inviati) === JSON.stringify([["pc2", '{"pari":false}']]), "il telefono esce: il PC lo sa");
}
// il telefono in sottofondo (zitto da più di 30 s) che un'altra scheda sostituisce: ritirato, senza
// chiusure (forse è già morto); quando torna e parla, «Aperto su un altro dispositivo» gli arriva allora
{
  const { io, nuova, st } = finto();
  const pc = nuova("pc"), telA = nuova("telA"), telB = nuova("telB"), dati = new Uint8Array([7]);
  st.entra(pc, "pc", 0); st.entra(telA, "tel", 0);
  telA.battito = 10e3; pc.battito = 40e3;
  st.entra(telB, "tel", 10e3 + PONTE.vivoMs + 1);
  check(telA.st.via === 4001 && !io.chiusi.length, "un telefono zitto da più di 30 s, sostituito da un'altra scheda: ritirato senza chiusure sulla rete");
  st.messaggio(telA, dati, 10e3 + PONTE.vivoMs + 2);
  check(JSON.stringify(io.chiusi) === JSON.stringify([["telA", 4001, "sostituita"]]), "…torna e parla: 4001 adesso («Aperto su un altro dispositivo»)");
}
// la stazione di stampa: la stessa logica, i ruoli `medico` e `stazione` (fra loro, mai col telefono)
{
  check(leggiStanza("https://x/ponte/ws?r=" + a.stanza + "&ruolo=medico").ok && leggiStanza("https://x/ponte/ws?r=" + a.stanza + "&ruolo=stazione").ok,
    "la stanza della stazione di stampa: i ruoli «medico» e «stazione»");
  const { io, nuova, st } = finto();
  const med = nuova("medico"), sta = nuova("stazione"), tel = nuova("tel");
  st.entra(med, "medico", 0);
  st.entra(tel, "tel", 0);
  check(io.inviati.every(([, d]) => d === '{"pari":false}'), "un telefono nella stanza del medico non è «l'altra parte»");
  st.entra(sta, "stazione", 0);
  io.inviati.length = 0;
  const dati = new Uint8Array([4, 5, 6]);
  st.messaggio(sta, dati, 1);
  check(io.inviati.length === 1 && io.inviati[0][0] === "medico" && io.inviati[0][1] === dati, "il binario della stazione va al PC del medico, e a nessun altro");
}
{
  const { io, nuova, st } = finto();
  const pc = nuova("pc");
  st.entra(pc, "pc", 0);
  for (let i = 0; i <= PONTE.alMinuto; i++) st.messaggio(pc, new Uint8Array(1), 1000);
  check(io.chiusi.some(([n, c]) => n === "pc" && c === 1008), `più di ${PONTE.alMinuto} messaggi in un minuto: chiusa (1008)`);
}
// Chi entra come «pc» o «stazione» al posto di una presa viva (un estraneo che
// conosce solo il numero della stanza): quella vera riceve subito la chiusura
// (4001) e riprova da sé — mai ritirata in silenzio, sorda per sempre col suo
// battito che il ripetitore risponde da solo.
{
  for (const ruolo of ["pc", "stazione"]) {
    const { io, nuova, st } = finto();
    const vera = nuova("vera");
    st.entra(vera, ruolo, 0);
    vera.battito = 50e3;
    const estranea = nuova("estranea");
    st.entra(estranea, ruolo, 60e3);
    check(JSON.stringify(io.chiusi) === JSON.stringify([["vera", 4001, "sostituita"]]),
      `${ruolo}: chi entra al posto della presa viva (ha battuto 10 s fa) la chiude subito, 4001: la vera riprova e si riprende il posto (${JSON.stringify(io.chiusi)})`);
  }
}
// Prese vecchie dello stesso ruolo ancora aperte per il ripetitore (morte senza
// dirlo: un service worker fermato, una rete caduta): chi entra le ritira TUTTE,
// non solo la prima, senza mandare chiusure; l'altra parte vede solo «c'è».
{
  const { io, nuova, st } = finto();
  const tel = nuova("tel");
  st.entra(tel, "tel", 0);
  const vecchie = [nuova("pc1"), nuova("pc2"), nuova("pc3")];
  for (const v of vecchie) { v.st = { ruolo: "pc", inizio: 0, n: 0, ultimo: 0 }; v.battito = 10e3; }   // (entrate senza che nessuna ritirasse l'altra; zitte da 50 s)
  io.inviati.length = 0;
  const nuovaPc = nuova("pc4");
  tel.battito = 50e3;
  st.entra(nuovaPc, "pc", 60e3);
  check(vecchie.every((v) => v.st.via === 4001) && !io.chiusi.length && st.presa("pc", null, 60e3) === nuovaPc,
    "entra un PC con tre prese vecchie del PC ancora aperte: le ritira tutte e tre, nessuna chiusura sulla rete, conta solo la nuova");
  check(!io.inviati.some(([n, d]) => n === "tel" && d === '{"pari":false}') && io.inviati.some(([n, d]) => n === "tel" && d === '{"pari":true}'),
    "il telefono non vede mai «non c'è più nessuno»: solo «c'è»");
}
// Il telefono muto (iOS che lo sospende, un PC in sospensione): chi entra dall'altra parte
// NON lo ritira e non gli manda chiusure. Quando batte di nuovo è ancora in stanza, e i
// messaggi passano (ritirarlo senza dirglielo lo lascerebbe sordo per sempre).
{
  const { io, nuova, st } = finto();
  const tel = nuova("tel"), pc = nuova("pc");
  st.entra(tel, "tel", 0);
  tel.battito = 10e3;
  const dopo = 10e3 + PONTE.inattivoMs + 1;
  st.entra(pc, "pc", dopo);
  check(!tel.st.via && !io.chiusi.length && io.inviati.at(-1)[0] === "tel" && io.inviati.at(-1)[1] === '{"pari":true}',
    "il PC entra 75 s dopo l'ultimo battito del telefono: il telefono resta in stanza (nessuna chiusura), e sa che il PC c'è");
  io.inviati.length = 0;
  st.messaggio(tel, new Uint8Array([9]), dopo + 1);
  check(!io.chiusi.length && io.inviati.some(([n]) => n === "pc"), "il telefono torna e parla: il messaggio arriva al PC, nessuna chiusura");
}
// (3.90) Il PC muto (addormentato, una rete caduta senza dirlo): al telefono che entra si dice assente — e solo
// questo: la presa del PC resta in stanza, niente chiusure, e appena batte di nuovo il telefono che rientra lo trova.
{
  const { io, nuova, st } = finto();
  const pc = nuova("pc"), tel = nuova("tel"), tel2 = nuova("tel2"), tel3 = nuova("tel3"), dati = new Uint8Array([5]);
  st.entra(pc, "pc", 0);
  pc.battito = 10e3;
  st.entra(tel, "tel", 10e3 + PONTE.inattivoMs - 1);
  check(io.inviati.some(([n, d]) => n === "tel" && d === '{"pari":true}'), "il telefono entra: il PC ha battuto meno di 75 s fa, c'è");
  io.inviati.length = 0;
  st.entra(tel2, "tel", 10e3 + PONTE.inattivoMs + 1);
  check(io.inviati.some(([n, d]) => n === "tel2" && d === '{"pari":false}') && !io.inviati.some(([n, d]) => n === "tel2" && d === '{"pari":true}'),
    "il telefono rientra: il PC tace da più di 75 s (nemmeno il battito), «non c'è»");
  check(!pc.st.via && !io.chiusi.some(([n]) => n === "pc") && st.presa("pc") === pc, "…ma la presa del PC resta in stanza: nessuna chiusura, non ritirata");
  io.inviati.length = 0;
  st.messaggio(pc, dati, 10e3 + PONTE.inattivoMs + 2);
  check(io.inviati.length === 1 && io.inviati[0][0] === "tel2", "il PC si risveglia e parla: arriva al telefono");
  pc.battito = 10e3 + PONTE.inattivoMs + 3;
  io.inviati.length = 0;
  st.entra(tel3, "tel", 10e3 + PONTE.inattivoMs + 5);
  check(io.inviati.some(([n, d]) => n === "tel3" && d === '{"pari":true}'), "il PC batte di nuovo: il telefono che rientra lo trova");
  // il PC che entra con un telefono muto: lo sa come prima (solo il telefono rientra da sé)
  const b = finto();
  const t = b.nuova("tel"), p = b.nuova("pc");
  b.st.entra(t, "tel", 0);
  b.st.entra(p, "pc", PONTE.inattivoMs + 10e3);
  check(b.io.inviati.some(([n, d]) => n === "pc" && d === '{"pari":true}'), "(il PC che entra con un telefono muto: «c'è», come prima)");
}
// Il client della 3.85.2 sui PC dove Chrome ferma il service worker: si rifà
// ogni ~85 secondi, e la presa vecchia muore — con la chiusura che arriva, o
// senza. Un giorno: il ripetitore non manda mai una chiusura a una presa morta
// (resterebbe in sospeso, fino a 15 minuti, e terrebbe sveglio il Durable
// Object), non si sveglia da solo, e il PC del medico sente la stazione quando c'è.
for (const muore of ["con la chiusura", "senza dirlo"]) {
  const { io, nuova, esce, st } = finto();
  const med = nuova("medico");
  st.entra(med, "medico", 0);
  let risvegli = 1, vista = 0;
  const giorno = 24 * 3600e3, ciclo = 85e3;
  let n = 0;
  for (let t = 0; t < giorno; t += ciclo, n++) {
    med.battito = t;   // (il PC del medico batte sempre)
    const p = nuova("sta" + n);
    st.entra(p, "stazione", t); risvegli++;
    p.battito = t + 20e3;   // un battito, poi il service worker si ferma (~35 s dopo)
    med.battito = t + 30e3;
    if (st.presa("stazione", null, t + 30e3) === p) vista++;
    if (muore === "con la chiusura") { esce(st, p, t + 35e3); risvegli++; }
    // senza: Cloudflare le butta quando la connessione cade (su Cloudflare, il P99 delle prese: 2.400 s)
    else for (const v of io.prese) if (!v.uscita && v !== med && v.st && t - v.st.inizio > 2400e3) { esce(st, v, t); risvegli++; }
  }
  const lasciate = io.prese.filter((p) => !p.uscita && p.st?.via).length;
  check(!io.chiusi.length && risvegli <= 1 + 2 * n && vista === n,
    `3.85.2 che si rifà ogni 85 s per un giorno, la presa vecchia che muore ${muore}: ${n} entrate, ${risvegli} risvegli del Durable Object (entrate e uscite, nessuna sveglia), 0 chiusure mandate a prese morte (prima: una a ogni entrata), la stazione vista ogni volta che c'è${muore === "senza dirlo" ? `; ritirate in attesa che Cloudflare le butti: ${lasciate}` : ""}`);
}
// Se Cloudflare non buttasse mai le prese morte: al più ritirateMax ritirate, le più vecchie si chiudono
{
  const { io, nuova, st } = finto();
  for (let i = 0; i < 100; i++) { const p = nuova("pc" + i); st.entra(p, "pc", i * 85e3); p.battito = i * 85e3 + 20e3; }
  const ritirate = io.prese.filter((p) => p.st?.via && !p.st.chiusa).length;
  const tetto = Math.min(99, PONTE.ritirateMax);
  check(ritirate === tetto && io.chiusi.length === 99 - tetto && PONTE.ritirateMax >= 1000,
    `100 prese del PC mai buttate: ${ritirate} ritirate al più, le ${io.chiusi.length} più vecchie chiuse davvero`);
}
check(!("eco" in L) && !("intestazioniSalute" in L) && !/eco|salute/i.test(Object.keys(PONTE).join()),
  "niente più prova d'eco né «salute»: il ripetitore fa solo il ripetitore");
check(/connect-src 'self' wss:\/\/ekg\.example\.dev;/.test(intestazioniApp("https://ekg.example.dev/ponte/")["content-security-policy"]),
  "l'app del telefono può parlare solo col suo sito");

console.log("\nponte: il Worker del sito (con un ambiente finto)");
// «cloudflare:workers» esiste solo su Cloudflare: qui una classe vuota
register("data:text/javascript," + encodeURIComponent(`
  export async function resolve(s, c, next) {
    if (s === "cloudflare:workers") return { url: "data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }", shortCircuit: true };
    return next(s, c);
  }`));
const worker = (await import(join(root, "../worker/index.js"))).default;
const chiamate = [];
const ambiente = (extra = {}) => ({
  ASSETS: { fetch: async (req) => { chiamate.push(["assets", new URL(req.url).pathname]); return new Response("file", { status: 200, headers: { "content-type": "text/html", etag: "x" } }); } },
  PONTE: {
    idFromName: (n) => ({ nome: n }),
    get: (id) => ({ fetch: async () => { chiamate.push(["stanza", id.nome]); return new Response("stanza"); } }),
  },
  ...extra,
});
const chiedi = (path, init, env = ambiente(), host = "https://ekg.example.dev") => worker.fetch(new Request(host + path, init), env, {});
let r = await chiedi("/");
check(r.status === 200 && chiamate.at(-1)[1] === "/" && !r.headers.get("content-security-policy"), "il sito: «/» va ai file statici, come prima, senza intestazioni nuove");
r = await chiedi("/api/metrics", { method: "POST", body: JSON.stringify({ e: "visit", i: "x" }) });
check(r.status === 204, "POST /api/metrics: il gestore delle metriche di sempre (204)");
r = await chiedi("/ponte/");
check(chiamate.at(-1)[1] === "/ponte/" && /frame-ancestors 'none'/.test(r.headers.get("content-security-policy") || "")
  && r.headers.get("referrer-policy") === "no-referrer" && r.headers.get("etag") === "x", "/ponte/: i file dell'app, con le sue intestazioni di sicurezza");
let n0 = chiamate.length;
r = await chiedi("/ponte/manca.js");
check(r.status === 404 && chiamate.length === n0, "un file che l'app non ha, sotto /ponte/: 404, mai la pagina del sito");
for (const via2 of ["/ponte/eco", "/ponte/salute"]) {
  r = await chiedi(via2, { headers: { upgrade: "websocket" } });
  check(r.status === 404 && chiamate.length === n0, `${via2}: non c'è più (404)`);
}
r = await chiedi("/ponte/ws?r=" + a.stanza + "&ruolo=pc");
check(r.status === 426, "/ponte/ws senza WebSocket: 426");
r = await chiedi("/ponte/ws?r=nonvalida&ruolo=pc", { headers: { upgrade: "websocket" } });
check(r.status === 400 && chiamate.length === n0, "/ponte/ws con una stanza non valida: 400, e nessun Durable Object svegliato");
r = await chiedi("/ponte/ws?r=" + a.stanza + "&ruolo=tel", { headers: { upgrade: "websocket" } });
check(chiamate.at(-1)[0] === "stanza" && chiamate.at(-1)[1] === a.stanza, "/ponte/ws: alla stanza giusta (un Durable Object per stanza)");

// Il Durable Object vero (worker/ponte.js) con un ctx finto: niente sveglie e
// niente disco, nessuna chiusura mandata dopo una presa caduta o sostituita.
await blocco(async () => {
  const { PonteStanza } = await import(join(root, "../worker/ponte.js"));
  const g = globalThis, prima = { R: g.Response, P: g.WebSocketPair, Q: g.WebSocketRequestResponsePair };
  const disco = [], prese = [], battiti = new Map();
  const presaFinta = (nome) => ({ nome, readyState: 1, att: null, mandati: [], chiusa: null,
    send(d) { this.mandati.push(d); }, close(c, r) { this.chiusa = [c, r]; this.readyState = 2; },
    serializeAttachment(s) { this.att = structuredClone(s); }, deserializeAttachment() { return this.att; } });
  g.WebSocketPair = function () { return { 0: presaFinta("client"), 1: presaFinta("server" + prese.length) }; };
  g.WebSocketRequestResponsePair = function (q, r) { this.q = q; this.r = r; };
  g.Response = class { constructor(b, i = {}) { this.status = i.status; this.webSocket = i.webSocket; } };
  const ctx = {
    auto: null, setWebSocketAutoResponse(p) { this.auto = p; },
    acceptWebSocket(w, tags) { w.tags = tags; prese.push(w); },
    getWebSockets(tag) { return prese.filter((w) => !w.uscita && (!tag || w.tags.includes(tag))); },
    getWebSocketAutoResponseTimestamp(w) { return battiti.has(w) ? new Date(battiti.get(w)) : null; },
    // (lo SQLite del Durable Object, con l'API sincrona: le chiavi d'entrata; tutto il resto — sveglie, l'API
    // asincrona — si conta, e non deve servire)
    storage: new Proxy({ kv: (() => { const m = new Map(); return { get: (k) => m.get(k), put: (k, v) => { m.set(k, structuredClone(v)); } }; })() },
      { get: (o, k) => (k in o ? o[k] : async () => { disco.push(String(k)); return null; }) }),
  };
  try {
    const d = new PonteStanza(ctx, {});
    const entra = (ruolo) => d.fetch(new Request(`https://x/ponte/ws?r=${a.stanza}&ruolo=${ruolo}`));
    const r1 = await entra("pc");
    check(r1.status === 101 && ctx.auto && ctx.auto.q === "ping" && ctx.auto.r === "pong" && prese[0].att?.ruolo === "pc" && prese[0].mandati[0] === '{"pari":false}',
      "il Durable Object: la presa entra (101), il battito lo risponde Cloudflare («ping» → «pong»)");
    battiti.set(prese[0], Date.now() - 50e3);
    prese[0].att = { ...prese[0].att, inizio: Date.now() - 50e3, ultimo: Date.now() - 50e3 };
    await entra("pc");   // il service worker del PC è ripartito: la presa vecchia è morta (zitta da 50 s), e nessuno l'ha detto
    check(prese[0].att.via === 4001 && prese[0].chiusa === null && prese[1].att.ruolo === "pc", "un PC che si rifà: la presa vecchia ritirata, nessuna chiusura mandata");
    const tel = await entra("tel");
    check(tel.status === 101 && prese[2].mandati[0] === '{"pari":true}' && prese[1].mandati.at(-1) === '{"pari":true}' && !prese[0].mandati.includes('{"pari":true}'),
      "entra il telefono: lui e il PC nuovo lo sanno; la presa ritirata non riceve niente");
    prese[1].uscita = true;
    d.webSocketClose(prese[1], 1006, "", false);
    check(prese[1].chiusa === null && prese[2].mandati.at(-1) === '{"pari":false}', "la presa del PC cade (1006): il telefono lo sa, e nessuna chiusura mandata a chi non c'è più");
    d.webSocketClose(prese[2], 1001, "", true);
    check(prese[2].chiusa === null, "un service worker fermato da Chrome chiude con 1001: nessuna chiusura mandata indietro (la risposta la dà Cloudflare, web_socket_auto_reply_to_close)");
    // il telefono addormentato da 10 minuti (in tasca): la sveglia rimasta da prima non lo tocca
    prese[2].att = { ...prese[2].att, ultimo: Date.now() - 10 * 60e3 }; battiti.set(prese[2], Date.now() - 10 * 60e3);
    await d.alarm();
    check(!prese[2].att.via && prese[2].chiusa === null, "la sveglia rimasta dalla versione di prima non ritira e non chiude niente (un telefono addormentato resta in stanza)");
    check(disco.length === 0, `niente sveglie e niente disco: nessuna chiamata a storage (${disco.join(", ") || "nessuna"})`);
  } finally { g.Response = prima.R; g.WebSocketPair = prima.P; g.WebSocketRequestResponsePair = prima.Q; }
});

console.log("\nponte: la configurazione di Cloudflare");
const jsonc = (t) => JSON.parse(t.replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, ""));
const cfg = jsonc(readFileSync(join(root, "../wrangler.jsonc"), "utf8"));
check(cfg.main === "worker/index.js" && cfg.migrations.some((m) => (m.new_sqlite_classes || []).includes("PonteStanza"))
  && cfg.assets.not_found_handling === "single-page-application", "wrangler.jsonc: il Worker, il Durable Object su SQLite, il sito resta una SPA");
// (tutti e tre su SQLite, ognuno col suo binding: senza, il registro e i pin rispondono 503)
const legati = Object.fromEntries((cfg.durable_objects.bindings || []).map((b) => [b.name, b.class_name]));
const suSqlite = (c) => cfg.migrations.some((m) => (m.new_sqlite_classes || []).includes(c));
check(legati.PONTE === "PonteStanza" && legati.REGISTRO === "PonteRegistro" && legati.APPUNTI === "PonteAppunti" && ["PonteStanza", "PonteRegistro", "PonteAppunti"].every(suSqlite),
  `wrangler.jsonc: PonteStanza, PonteRegistro e PonteAppunti legati e su SQLite (${JSON.stringify(legati)})`);
check(String(cfg.compatibility_date) >= "2026-04-07", `compatibility_date ${cfg.compatibility_date}: dal 2026-04-07 Cloudflare risponde da sé alle chiusure (web_socket_auto_reply_to_close), e il Durable Object non manda ws.close()`);
check(cfg.observability.logs && cfg.observability.logs.invocation_logs === false, "nessuna riga di log per richiesta: l'indirizzo della presa porta la stanza");
check(JSON.stringify(cfg.assets.run_worker_first) === '["/ponte/*","/api/*"]',
  "il Worker si sveglia solo per /ponte/ e /api/: le pagine del sito arrivano dai file statici");
check(!cfg.vars?.PONTE_HOSTNAME && !leggiSe("../wrangler.ponte.jsonc") && !("instrada" in L) && !/PONTE_HOSTNAME/.test(leggi("../worker/index.js")),
  "un Worker solo, quello del sito sul suo workers.dev: niente nome a sé, niente Worker a parte");

console.log("\nponte: l'indirizzo fissato nella build");
const { origineDelPonte } = await import(join(root, "ponte/host.mjs"));
check(origineDelPonte("ekg-atlas.esempio.workers.dev\n") === "https://ekg-atlas.esempio.workers.dev" && origineDelPonte("# commento\nhttps://ekg-atlas.esempio.workers.dev/ponte/") === "https://ekg-atlas.esempio.workers.dev"
  && origineDelPonte("# solo commenti\n\n") === "", "ponte/host.txt: il nome del Worker, o un indirizzo https, diventa l'origine; vuoto, «da configurare»");
const prova = (t) => errore((async () => origineDelPonte(t))());
check(await prova("http://ponte.example.org") !== "nessuno" && await prova("ponte example") !== "nessuno",
  "un indirizzo non https, o storto, ferma la build");
const fisso = /const PONTE_HOST_FISSO = (".*?");/.exec(leggiSe("extension/ponte-host.js"));
check(!!fisso && JSON.parse(fisso[1]) === origineDelPonte(leggi("ponte/host.txt")), `extension/ponte-host.js è quello di ponte/host.txt (${fisso && fisso[1]})`);
check(!/id="host"|id="salva"/.test(leggi("extension/ponte.html")) && !/ponteOrigine|ponteHost\b|indirizzo cambiato/.test(leggi("extension/ponte-sw.js") + leggi("extension/ponte.js")),
  "nessuna pagina può cambiare l'indirizzo del ponte: niente campo, niente «salva»");

// ===========================================================================
console.log("\nponte: il service worker del PC (ponte-sw.js in una vm, con un telefono finto)");
const EXT = (f) => leggi("extension/" + f);
const GEST = "https://smarthealth.multimedica.it/sa4pso/";
// Un PC finto: chrome.* in memoria, una WebSocket finta che registra, le
// schede del gestionale che rispondono come dice `scheda`. `sessione` è
// storage.session: lo stesso oggetto dato a un secondo PC finto è il service
// worker che riparte.
// (la cassa delle chiavi, cassa.js: l'IndexedDB del service worker; qui una mappa, la stessa per lo stesso «disco»)
const cassaDel = new WeakMap();
async function pcFinto({ sessione = {}, locale = {}, scheda = null, gest = null, solaLettura = false, cassa = null } = {}) {
  if (!cassa) cassa = cassaDel.get(locale) || new Map();
  cassaDel.set(locale, cassa);
  const prese = [], comandi = [], schede = [], tolte = [], ascolta = { msg: [], cambi: [], via: [] };
  class Presa {
    constructor(url) { this.url = url; this.readyState = 0; this.inviati = []; prese.push(this); setTimeout(() => { if (this.readyState === 0) { this.readyState = 1; this.onopen?.(); } }, 0); }
    send(d) { this.inviati.push(d); }
    close() { this.readyState = 3; }
  }
  const area = (obj, nome) => ({
    get: async (k) => { const o = {}; for (const x of k == null ? Object.keys(obj) : [].concat(k)) if (x in obj) o[x] = structuredClone(obj[x]); return o; },
    set: async (o) => {
      const ch = {};
      for (const [k, v] of Object.entries(o)) { ch[k] = { oldValue: obj[k], newValue: structuredClone(v) }; obj[k] = structuredClone(v); }
      for (const f of ascolta.cambi) f(ch, nome);
    },
    remove: async (k) => { for (const x of [].concat(k)) delete obj[x]; },
  });
  // (il motore della stampa di bg.js, finto: quello che gli arriva, e che l'id è già stato visto)
  const stampate = new Map();
  const davanti = { id: 7, url: GEST + "menuPsoEpisodio.do?EPISODIO_ID=1", active: true, windowId: 1, index: 0 };
  const chrome = {
    storage: { local: area(locale, "local"), session: area(sessione, "session"), onChanged: { addListener: (f) => ascolta.cambi.push(f) } },
    runtime: { onMessage: { addListener: (f) => ascolta.msg.push(f) }, onStartup: { addListener() {} }, getURL: (p) => "chrome-extension://abc/" + p },
    tabs: {
      query: async () => gest || [davanti],
      sendMessage: async (id, m) => { comandi.push({ ...m, scheda: id }); return scheda ? scheda(m, sessione, id) : { ok: true, dati: [] }; },
      create: async (o) => { const t = { id: 90 + schede.length, active: false, ...o }; schede.push(t); return t; },
      update: async () => ({}),
      get: async (id) => schede.find((t) => t.id === id) || null,
      remove: async (id) => { tolte.push(id); },
      onRemoved: { addListener: (f) => ascolta.via.push(f) },
      onUpdated: { addListener() {} },
    },
    windows: { getLastFocused: async () => null },
  };
  const ctx = vm.createContext({
    chrome, WebSocket: Presa, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, URLSearchParams, console, structuredClone,
    self: { PSA_SOLA_LETTURA: !!solaLettura },   // la build mini (sola lettura): il ponte rifiuta le scritture
    PSA_CASSA: cassa,
    setTimeout, clearTimeout, setInterval: () => 0, __salto: 0,
    ordLeggi: async () => sessione.ordini || [], sulGestionale: (u) => String(u || "").startsWith(GEST), leggibileOrd: () => true,
    corto: (s, n = 160) => String(s == null ? "" : s).slice(0, n),
    // (le tre parole di un ordine finito, di bg.js)
    CONFERMATA: "Confermata", DA_CONTROLLARE: "Da controllare", NON_PARTITA: "Non partita",
    GUARDA: "guarda le sue richieste: se c'è, Ristampa; se no, apri il carrello",
    KEY: (id) => "ref:" + id, REF_TTL: 6e5,
    stampaScelte: async () => ({ attiva: true }),
    stampaTelVista: async (rid) => stampate.has(rid),
    stampaDalTel: async (rid, pdf, dest, nome) => {
      if (stampate.has(rid)) return { ok: true, gia: true };
      stampate.set(rid, { pdf, dest, nome });
      (sessione.ordini = sessione.ordini || []).push({ id: "pdftel" + rid, paziente: nome, stato: "avviso", pubblico: { titolo: "Stampato su HP A4", testo: "" },
        fogli: [{ stato: "stampato", stampante: "HP A4" }] });
      return { ok: true, id: "pdftel" + rid };
    },
  });
  vm.runInContext('const PONTE_HOST_FISSO = "https://ponte.example.org";' + "\nDate.now = ((v) => () => v() + globalThis.__salto)(Date.now);", ctx);
  vm.runInContext(EXT("ponte-cripto.js"), ctx);
  // (la presa: senza chrome.offscreen qui, nel ripiego — la presa sta nel service worker, la stessa di presa.js)
  vm.runInContext(EXT("presa.js"), ctx);
  vm.runInContext(EXT("fuori-sw.js"), ctx);
  vm.runInContext(EXT("cassa.js"), ctx);
  vm.runInContext(EXT("archivio.js"), ctx);   // (i registri per numero e i nomi delle chiavi: bg.js lo carica prima del ponte)
  // (dove stampano gli ordini: la funzione vera di bg.js, staDecidiOra — ponteStampaDove la chiama)
  { const bg = EXT("bg.js"), a = bg.indexOf("async function staDecidiOra()"), z = bg.indexOf("// …e la pubblica, decisa", a);
    if (a < 0 || z < a) throw new Error("staDecidiOra non trovata in extension/bg.js");
    vm.runInContext(bg.slice(a, z), ctx); }
  vm.runInContext(EXT("ponte-sw.js"), ctx);
  const ev = (codice) => vm.runInContext(codice, ctx);
  await ev("ponteCaricato");
  await sospendi(20);
  const presa = () => prese.at(-1);
  const pc = {
    ctx, ev, prese, presa, comandi, schede, tolte, sessione, locale, stampate, cassa,
    pt: () => ev("pt"),
    chiudiScheda: (id) => { for (const f of ascolta.via) f(id); },
    salta: (ms) => { ctx.__salto += ms; },
    // dal ripetitore al PC (e la fila del PC finita)
    consegna: async (u8) => { presa().onmessage({ data: u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) }); await sospendi(15); await ev("pt.fila"); await sospendi(15); },
    testo: async (t) => { presa().onmessage({ data: t }); await sospendi(15); await ev("pt.fila"); },
    // quello che il PC ha mandato da allora, in binario
    tira: () => prese.flatMap((p) => p.inviati.splice(0)).filter((x) => typeof x !== "string").map((x) => new Uint8Array(x)),
    // una pagina dell'estensione (o una scheda del gestionale) che chiede
    pagina: (m, sender = { url: "chrome-extension://abc/ponte.html" }) => new Promise((ok) => {
      let fatto = false;
      for (const f of ascolta.msg) f(m, sender, (x) => { if (!fatto) { fatto = true; ok(x); } });
      setTimeout(() => { if (!fatto) ok(undefined); }, 3000);
    }),
  };
  return pc;
}
// Un telefono finto: saluta col suo numero, apre la sessione, chiede.
async function telFinto(pc, k, dev) {
  const ch = await P.chiaviCoppia(k);
  const nTel = P.casuale(16);
  const saluto = await P.sigilla(ch.salutoTel, P.TIPO.SALUTO_TEL, 0, { v: 1, n: P.b64u(nTel), dev });
  await pc.consegna(saluto);
  let r = null;
  for (const f of pc.tira()) { try { const x = (await P.apri(ch.salutoPc, f, P.TIPO.SALUTO_PC)).dati; if (x.eco === P.b64u(nTel)) r = x; } catch { /* altro */ } }
  const t = { ch, nTel: P.b64u(nTel), risposta: r, canale: r && r.n ? P.canaleTel(await P.chiaviSessione(k, nTel, P.daB64u(r.n))) : null };
  // un comando, e quello che torna (le risposte e gli eventi cifrati; il resto com'è)
  t.leggi = async (frames) => {
    const out = [];
    for (const x of frames) { try { out.push(await t.canale.decifra(x)); } catch { out.push({ grezzo: x }); } }
    return out;
  };
  // (il PC risponde quando ha finito: si aspetta la sua risposta, o un saluto, al massimo un secondo e mezzo)
  t.manda = async (obj) => {
    // (un ordine porta l'ora del tocco, sull'orologio del PC: come il telefono vero)
    if (obj.cmd === "ordina" && !("nato" in obj)) obj = { ...obj, nato: Date.now() + pc.ctx.__salto };
    await pc.consegna(await t.canale.cifra(obj));
    const out = [];
    for (const t0 = Date.now(); Date.now() - t0 < 1500; await sospendi(10)) {
      out.push(...await t.leggi(pc.tira()));
      if (out.some((x) => x.re === obj.id || x.grezzo)) break;
    }
    return out;
  };
  return t;
}
const kDalQr = (qr) => P.leggiFrammento(new URL(qr).hash).k;
const DEV = P.b64u(P.casuale(16)), DEV2 = P.b64u(P.casuale(16));
await blocco(async () => {
  const pc = await pcFinto({ locale: { "ponte.coppia": { k: "vecchia", scade: Date.now() + 3600e3 } } });
  check(pc.ev("ponteRelay()") === "spento" && !pc.prese.length && !("ponte.coppia" in pc.locale), "senza associazione il PC non apre niente (e una chiave rovinata su disco se ne va)");
  const r1 = await pc.pagina({ t: "ponteAssocia" });
  await sospendi(30);
  const k = r1 && r1.qr ? kDalQr(r1.qr) : null;
  check(!!k && r1.qr.startsWith("https://ponte.example.org/ponte/#k=") && pc.presa()?.url === `wss://ponte.example.org/ponte/ws?r=${(await P.chiaviCoppia(k)).stanza}&ruolo=pc`,
    "«Associa»: il QR porta al ponte fissato nella build, e il PC entra nella stanza di quella chiave");
  check(r1.codice === await P.codice(k), `accanto al QR, il codice dell'associazione (${r1.codice})`);
  check((await pc.pagina({ t: "ponteStato" })).qr === r1.qr, "nei primi due minuti «Mostra il QR» rivede lo stesso QR");
  pc.salta(3 * 60e3);
  check((await pc.pagina({ t: "ponteStato" })).qr === "", "dopo due minuti non si rivede più (serve un QR nuovo)");
  pc.salta(-3 * 60e3);
  check((await pc.pagina({ t: "ponteStato" }, { url: GEST + "x", tab: { id: 7 } })).ok === false, "una scheda del gestionale non ha il QR");
  pc.locale["ponte.host"] = "https://altro.example.org";
  await pc.ev("ponteAvvia()");
  check(pc.pt().host === "https://ponte.example.org", "un indirizzo scritto in storage.local non cambia il ponte…");
  pc.locale["ponte.host"] = "http://localhost:8787";
  await pc.ev("ponteAvvia()");
  check(pc.pt().host === "http://localhost:8787", "…a meno che sia questo PC (http://localhost: le prove)");
  delete pc.locale["ponte.host"];
  await pc.ev("ponteAvvia()");
  await sospendi(30);

  // il primo telefono che entra è quello dell'associazione
  const t1 = await telFinto(pc, k, DEV);
  check(!!t1.canale && !!pc.pt().attesa, "il telefono saluta (col suo numero): il PC risponde al suo saluto");
  const c1 = await t1.manda({ id: 1, cmd: "ciao" });
  check(c1[0] && c1[0].ok && !!pc.pt().sessione, "il primo messaggio apre la sessione");
  check(pc.locale["ponte.coppia"].dev === DEV && pc.locale["ponte.coppia"].usata === true, "l'associazione è legata a quel telefono");
  check((await pc.pagina({ t: "ponteStato" })).qr === "", "e il QR non si rivede più, nemmeno nei due minuti");
  const intruso = await telFinto(pc, k, DEV2);
  check(!intruso.canale && intruso.risposta && intruso.risposta.no && !pc.pt().attesa,
    "un altro telefono con lo stesso QR: il PC dice di no (e nessuna sessione nuova)");
  check(/altro telefono/.test(pc.pt().registro.map((x) => x.testo).join("\n")), "e il registro del ponte lo dice");

  // il browser si chiude e si riapre: storage.session è vuoto, storage.local (il disco) no
  const pcR = await pcFinto({ locale: structuredClone(pc.locale), cassa: pc.cassa });
  await sospendi(30);
  check(!!pcR.pt().coppia && pcR.presa()?.url === pc.presa().url, "il browser chiuso e riaperto: l'associazione c'è ancora (storage.local), e il PC rientra nella sua stanza");
  const tR = await telFinto(pcR, k, DEV);
  check(!!tR.canale && (await tR.manda({ id: 1, cmd: "ciao" })).some((x) => x.re === 1 && x.ok), "lo stesso telefono riapre, senza QR");
  check(!(await telFinto(pcR, k, DEV2)).canale, "un altro telefono no, nemmeno dopo");
  pcR.salta(14 * 3600e3);
  await pcR.ev("ponteControlla()");
  check(!!pcR.pt().coppia && ("ponte.coppia" in pcR.locale), "dopo 14 ore l'associazione non scade più: la chiave resta (in RAM e sul disco)");
  // (finita la finestra del QR, la chiave d'entrata del telefono che è ancora quella del QR non si dà più alla stanza:
  // l'indirizzo cambia, e la presa si rifà — P2-8)
  for (let i = 0; i < 50 && pcR.presa()?.readyState !== 1; i++) await sospendi(20);
  check(!pcR.pt().sessione && pcR.presa().readyState === 1, "la sessione ferma da oltre 3 minuti si chiude (inattività), ma il PC resta nella stanza, raggiungibile");

  // la pagina del telefono si ricarica mentre la sessione vecchia è viva
  for (let i = 2; i <= 6; i++) await t1.manda({ id: i, cmd: "pazienti" });
  const t2 = await telFinto(pc, k, DEV);
  const c2 = await t2.manda({ id: 1, cmd: "ciao" });
  check(c2[0] && c2[0].ok && pc.pt().sessione && pc.pt().sessione.n === 1, "il telefono ricaricato apre subito una sessione nuova (il suo n. 1 non è «ripetuto»)");
  // il vecchio canale non vale più
  const vecchio = await t1.manda({ id: 7, cmd: "pazienti" });
  check(!vecchio.some((x) => x.re === 7), "e la sessione vecchia non risponde più");

  // messaggi non validi: si ignorano, la sessione resta
  for (let i = 0; i < 6; i++) await pc.consegna(new Uint8Array([1, 3, 0, 0, 0, 0, 0, 0, 0, 99 + i, ...P.casuale(40)]));
  check(!!pc.pt().sessione && (await t2.manda({ id: 2, cmd: "pazienti" })).some((x) => x.re === 2 && x.ok),
    "sei messaggi non validi di fila (chi non ha le chiavi): ignorati, la sessione resta e risponde");

  // i 3 minuti: contano solo i comandi del medico
  pc.pt().sessione.ultimo = Date.now() - 2.5 * 60e3;
  await t2.manda({ id: 3, cmd: "ordini" });
  await t2.manda({ id: 4, cmd: "pazienti", auto: true });
  check(Date.now() - pc.pt().sessione.ultimo > 2 * 60e3, "«ordini» e i comandi che l'app manda da sé non tengono aperta la sessione");
  await t2.manda({ id: 5, cmd: "pazienti" });
  check(Date.now() - pc.pt().sessione.ultimo < 5000, "un comando del medico sì");
  pc.pt().sessione.ultimo = Date.now() - 3.5 * 60e3;
  await t2.manda({ id: 6, cmd: "ordini" });
  await pc.ev("ponteControlla()");
  check(!pc.pt().sessione && pc.pt().fine && pc.pt().fine.perche === "inattivo" && pc.pt().fine.testo === "3 minuti senza comandi",
    "3 minuti senza comandi del medico: chiusa, anche se l'app ha chiesto «ordini»");

  // l'ordine: il numero lo dà il telefono
  const t3 = await telFinto(pc, k, DEV);
  await t3.manda({ id: 1, cmd: "ciao" });
  pc.comandi.length = 0;
  const senza = await t3.manda({ id: 2, cmd: "ordina", ep: "1", esami: ["lab:A1"], quesito: "q" });
  check(senza[0] && senza[0].ok === false && !pc.comandi.length, "un ordine senza numero (oid) non arriva a nessuna scheda");
  await t3.manda({ id: 3, cmd: "ordina", ep: "1", oid: "abcDEF12_-", esami: ["lab:A1", "lab:../x"], quesito: "q".repeat(500), url: "https://male/", piano: {} });
  await t3.manda({ id: 4, cmd: "ordina", ep: "1", oid: "abcDEF12_-", esami: ["lab:A1"], quesito: "q" });
  const ord = pc.comandi.filter((m) => m.cmd === "ordina");
  check(ord.length === 2 && ord.every((m) => m.args.id === "telabcDEF12_-"), "la stessa conferma due volte: lo stesso ordine, «tel»+oid (e bg.js lo manda una volta: ordiniVisti)");
  check(JSON.stringify(ord[0].args.esami) === '["lab:A1"]' && ord[0].args.quesito.length === 300 && !("url" in ord[0].args) && !("piano" in ord[0].args),
    "gli argomenti dell'ordine passano solo controllati");
  await t3.manda({ id: 5, cmd: "ordina", ep: "1", oid: "x<y>", esami: ["lab:A1"], quesito: "q" });
  check(pc.comandi.filter((m) => m.cmd === "ordina").length === 2, "un oid storto non passa");

  // «riparti»: legato alla sessione di cui parla
  await t3.manda({ id: 6, cmd: "esci" });
  check(!pc.pt().sessione, "«esci»: sessione chiusa");
  const dopo = await t3.manda({ id: 7, cmd: "pazienti" });
  let rip = null;
  for (const x of dopo) if (x.grezzo) { try { rip = (await P.apri(t3.ch.salutoPc, x.grezzo, P.TIPO.SALUTO_PC)).dati; } catch { /* altro */ } }
  check(rip && rip.riparti && rip.eco === t3.nTel && /Chiusa dall'iPhone/.test(rip.testo || ""),
    "dati per una sessione che non c'è: «riparti», col numero del saluto di QUELLA sessione (un altro telefono, o la stessa ripetuta dopo, lo ignora) e la frase");

  // il battito: senza «pong» la presa si rifà
  const prima = pc.prese.length, morta = pc.presa();
  pc.ev("PRESA.pong = 40; pt.presa.locale.battito()");
  check(morta.inviati.includes("ping"), "il battito: un «ping»");
  await sospendi(120);
  check(morta.readyState === 3, "nessun «pong» entro l'attesa: la presa vecchia è morta, e si chiude");
  for (let i = 0; i < 40 && pc.prese.length === prima; i++) await sospendi(50);
  await sospendi(20);
  check(pc.prese.length === prima + 1 && pc.presa().readyState === 1, "…e se ne apre un'altra, al primo tentativo (un secondo, col caso)");
  const viva = pc.presa();
  pc.ev("pt.presa.locale.battito()");
  await pc.testo("pong");
  await sospendi(80);
  check(pc.presa() === viva, "col «pong» resta quella");
  pc.ev("PRESA.pong = 15e3");

  // il gestionale torna alla pagina d'accesso: via la sessione, non l'associazione
  const t4 = await telFinto(pc, k, DEV);
  await t4.manda({ id: 1, cmd: "ciao" });
  check(!!pc.pt().sessione, "(una sessione aperta)");
  check((await pc.pagina({ t: "ponteLogin" }, { url: "https://altro.example/", tab: { id: 3 } })).ok === false && !!pc.pt().sessione, "«pagina d'accesso» da chi non è il gestionale: niente");
  const fineL = pc.pagina({ t: "ponteLogin" }, { url: GEST + "login.do", tab: { id: 7 } });
  await fineL;
  await sospendi(30);
  const evL = await t4.leggi(pc.tira());
  check(!pc.pt().sessione && pc.locale["ponte.coppia"]?.stanza === (await P.chiaviCoppia(k)).stanza && !("k" in pc.locale["ponte.coppia"]) && !!pc.pt().coppia,
    "una scheda del gestionale alla pagina d'accesso: la sessione si chiude, l'associazione resta (la chiave nella cassa, non su storage.local)");
  check(evL.some((x) => x.evento === "fine" && x.perche === "login" && /pagina d'accesso/.test(x.testo)), "e il telefono lo sa, con la frase");
  const t5 = await telFinto(pc, k, DEV);
  check((await t5.manda({ id: 1, cmd: "ciao" })).some((x) => x.re === 1 && x.ok), "rientrati nel gestionale, lo stesso telefono riapre: la stessa associazione, niente QR nuovo");
});
// (3.90) Il telefono chiuso per i 3 minuti si riapre da sé: «esci» della sessione di prima e il saluto nuovo partono
// insieme (cifrati in parallelo: possono arrivare in qualsiasi ordine). Se la sessione nuova nasce mentre il PC
// risponde ancora all'«esci», l'«esci» chiude solo la SUA sessione — mai quella nuova (ext-ponte, «a 4 minuti
// dall'ultimo comando…», rossa una volta ogni tanto: il telefono restava su una sessione chiusa dal PC).
await blocco(async () => {
  const pc = await pcFinto();
  const k = kDalQr((await pc.pagina({ t: "ponteAssocia" })).qr);
  await sospendi(30);
  const t1 = await telFinto(pc, k, DEV);
  await t1.manda({ id: 1, cmd: "ciao" });
  const s1 = pc.pt().sessione;
  // la risposta all'«esci» tarda (la cifratura, il service worker sotto carico): intanto il saluto nuovo e il primo
  // messaggio della sessione nuova
  let lascia = null;
  const fermo = new Promise((ok) => { lascia = ok; });
  const cifra = s1.canale.cifra.bind(s1.canale);
  s1.canale.cifra = async (o) => { if (o && o.re === 2) await fermo; return cifra(o); };
  await pc.consegna(await t1.canale.cifra({ id: 2, cmd: "esci", auto: true }));
  const t2 = await telFinto(pc, k, DEV);
  const ciao = await t2.manda({ id: 1, cmd: "ciao" });
  const s2 = pc.pt().sessione;
  lascia();
  await sospendi(100);
  check(ciao.some((x) => x.re === 1 && x.ok) && s2 && s2 !== s1 && pc.pt().sessione === s2 && !pc.pt().fine,
    "«esci» della sessione di prima, arrivato prima del saluto nuovo e finito dopo: chiude solo la sua — la sessione nuova resta");
  const dopo = await t2.manda({ id: 2, cmd: "pazienti" });
  check(dopo.some((x) => x.re === 2 && x.ok) && !dopo.some((x) => x.evento === "fine"), "…e risponde, senza un «fine»");
});
// Un PC lasciato acceso senza il gestionale (la notte, il PC delle infermiere):
// non sta sul ponte, e non ci torna a ogni risveglio del service worker. Con
// la 3.85.2 ogni avvio apriva una presa: con Chrome che lo ferma ogni ~85 s,
// 42 all'ora. Il gestionale aperto lo riporta sul ponte; chiuso, ci resta 10 minuti.
await blocco(async () => {
  const sessione = {}, gest = [];
  const pc = await pcFinto({ sessione, gest });
  const k = kDalQr((await pc.pagina({ t: "ponteAssocia" })).qr);
  await sospendi(30);
  check(pc.prese.length === 1 && pc.presa().readyState === 1, "«Associa» senza gestionale aperto: il PC sta sul ponte per il QR");
  const t = await telFinto(pc, k, DEV);
  await t.manda({ id: 1, cmd: "ciao" });
  check(!!pc.pt().sessione, "(il telefono entra: una sessione)");
  pc.salta(4 * 60e3);
  await pc.ev("ponteControlla()");
  // (niente serve più dalla fine del «ciao»: il QR è usato, nessuna scheda del gestionale — i 2 minuti sono passati)
  check(!pc.pt().sessione && pc.presa().readyState === 3 && pc.ev("ponteRelay()") === "riposo" && !!pc.locale["ponte.coppia"],
    "3 minuti senza comandi, nessuna scheda del gestionale: la sessione si chiude e il PC lascia il ponte (ws.close: 2 minuti dopo l'ultimo comando); l'associazione resta");
  check(/lascia il ponte/.test(pc.pt().registro.map((x) => x.testo).join("\n")), "il registro del ponte lo dice");
  // un'ora: il service worker riparte ogni 85 s (Chrome che lo ferma), senza gestionale
  let aperte = 0;
  for (let i = 0; i < 42; i++) {
    const pcI = await pcFinto({ sessione, gest, locale: pc.locale });
    pcI.salta(4 * 60e3 + i * 85e3);
    await pcI.ev("ponteControlla()");
    aperte += pcI.prese.length;
  }
  check(aperte === 0, `un'ora di risvegli del service worker (42, uno ogni 85 s) senza gestionale: ${aperte} prese aperte (3.85.2: 42)`);
  // il medico apre il gestionale: il PC torna sul ponte (la scheda lo sveglia)
  gest.push({ id: 7, url: GEST + "menuPsoEpisodio.do?EPISODIO_ID=1", active: true, windowId: 1, index: 0 });
  const pcG = await pcFinto({ sessione, gest, locale: pc.locale });
  await sospendi(30);
  check(pcG.prese.length === 1 && pcG.presa().readyState === 1, "una scheda del gestionale aperta: il PC sta sul ponte");
  await pcG.pagina({ t: "ponteSveglia" }, { url: GEST + "x", tab: { id: 7 } });
  check(pcG.prese.length === 1, "le schede che svegliano non aprono prese in più (una sola, sempre)");
  // chiusa: resta 2 minuti, poi lascia il ponte
  gest.length = 0;
  pcG.chiudiScheda(7);
  await sospendi(30);
  pcG.salta(60e3);
  await pcG.ev("ponteControlla()");
  check(pcG.presa().readyState === 1, "chiuso il gestionale, il PC resta sul ponte ancora per un po' (1 minuto: sì)");
  pcG.salta(70e3);
  await pcG.ev("ponteControlla()");
  check(pcG.presa().readyState === 3 && pcG.prese.length === 1, "…e dopo 2 minuti lo lascia, senza riprovare");
  // il ponte giù col gestionale aperto: i tentativi si diradano fino a 1 minuto, e una presa che cade
  // subito dopo essersi aperta non fa ripartire il conto
  // (la presa: presa.js, la stessa del documento fuori schermo; il caso a metà, ±0)
  const b = await pcG.ev(`(() => { const p = new PresaWs("prova"); p.url = "wss://x/ponte/ws?r=1"; const v = []; const s = setTimeout; const m = Math.random;
    Math.random = () => 0.5; globalThis.setTimeout = (f, ms) => { v.push(ms); return 0; };
    try { for (let i = 0; i < 12; i++) p.riprova(); } finally { globalThis.setTimeout = s; Math.random = m; }
    return v; })()`);
  // (col caso a metà l'attesa è la base, che si ferma a 40 s: col caso tutto, 60 — mai più di 1 minuto)
  check(b[0] === 1000 && b[4] === 16000 && Math.max(...b) === 40000, `i tentativi arrivano a 40 s, ±50 % (${b.map((x) => Math.round(x / 1000) + " s").join(", ")})`);
});
await blocco(async () => {
  // «Aggiorna i valori»: la scheda annotata in storage.session; il service
  // worker riparte a metà, e lei si chiude lo stesso, alla sua ora
  const sessione = {};
  const scheda = (m) => (m.cmd === "aggiornaValori" ? { ok: true, dati: { url: GEST + "menuPsoEpisodio.do?EPISODIO_ID=1", paziente: "ROSSI" } } : { ok: true, dati: [] });
  const pc = await pcFinto({ sessione, scheda });
  const k = kDalQr((await pc.pagina({ t: "ponteAssocia" })).qr);
  await sospendi(30);
  const t = await telFinto(pc, k, DEV);
  await t.manda({ id: 1, cmd: "ciao" });
  t.manda({ id: 2, cmd: "aggiornaValori", ep: "1" });   // non torna: la scheda non finisce mai
  await sospendi(80);
  const id = pc.schede[0] && pc.schede[0].id;
  check(!!id && sessione["ponte.valori"] && sessione["ponte.valori"][id] && sessione["ponte.valori"][id].ep === "1", "la scheda dei valori è annotata in storage.session");
  check((await pc.ev(`ponteLavoroDi(${id})`)).ponteValori.ep === "1", "e lei sa chi è (per bg.js: «chi sono?»)");
  const pc2 = await pcFinto({ sessione, scheda });   // il service worker riparte: niente in memoria
  pc2.schede.push({ id, active: false });
  await pc2.ev("ponteControlla()");
  check(!pc2.tolte.includes(id), "ripartito, la scheda resta finché ha tempo");
  pc2.salta(160e3);
  await pc2.ev("ponteControlla()");
  check(pc2.tolte.includes(id) && !(sessione["ponte.valori"] || {})[id], "passato il tempo, il service worker nuovo la riconosce e la chiude");
  // il medico chiude la scheda dei valori: il telefono lo sa subito, e l'appunto se ne va
  const t2 = await telFinto(pc2, kDalQr((await pc2.pagina({ t: "ponteAssocia" })).qr), DEV);
  await t2.manda({ id: 1, cmd: "ciao" });
  const chiusa = t2.manda({ id: 2, cmd: "aggiornaValori", ep: "1" });
  await sospendi(80);
  const id2 = pc2.schede.at(-1).id;
  pc2.chiudiScheda(id2);
  const r2 = (await chiusa).find((x) => x.re === 2);
  check(r2 && r2.ok === false && /^Valori non aggiornati: .*chiusa/.test(r2.errore) &&!(sessione["ponte.valori"] || {})[id2],
    `chiusa la scheda dei valori: il telefono lo sa subito (${r2 && r2.errore}), e l'appunto se ne va`);
});
await blocco(async () => {
  // la scheda tarda oltre l'attesa: «non si sa», e l'ordine che nasce lo stesso arriva al telefono
  const oid = "lento123";
  let crea = null;
  const scheda = async (m, sessione) => {
    if (m.cmd !== "ordina") return { ok: true, dati: [] };
    crea = sospendi(120).then(async () => {
      const l = [...(sessione.ordini || []), { id: m.args.id + "l", ep: "1", paziente: "ROSSI MARIO", n: 1, stato: "coda", ts: Date.now(), pubblico: { tono: "run", titolo: "In coda", testo: "parte fra poco", dettaglio: "" } }];
      await pc.ev("chrome").storage.session.set({ ordini: l });
    });
    await crea;
    return { ok: true, dati: { ordini: [{ id: m.args.id + "l", ep: "1", paziente: "ROSSI MARIO", n: 1 }] } };
  };
  const pc = await pcFinto({ scheda });
  const k = kDalQr((await pc.pagina({ t: "ponteAssocia" })).qr);
  await sospendi(30);
  const t = await telFinto(pc, k, DEV);
  await t.manda({ id: 1, cmd: "ciao" });
  pc.ev("PONTE_ATTESA.ordina = 30");
  const r = await t.manda({ id: 2, cmd: "ordina", ep: "1", oid, esami: ["lab:A1"], quesito: "q" });
  const risp = r.find((x) => x.re === 2);
  check(risp && risp.ok === false && risp.incerto === true, "la scheda tace oltre l'attesa: la risposta è «non si sa» (incerto), mai un no");
  await crea; await sospendi(80);
  const ev = await t.leggi(pc.tira());
  const visto = ev.find((x) => x.evento === "ordine" && x.ordine.id === "tel" + oid + "l");
  check(!!visto && visto.ordine.titolo === "In coda" && visto.ordine.tono === "run", "l'ordine nato dopo l'attesa arriva al telefono, con le parole di bg.js (pubblico)");
  const lista = await t.manda({ id: 3, cmd: "ordini" });
  check(lista[0] && lista[0].dati.some((o) => o.id === "tel" + oid + "l"), "ed è nella lista degli ordini");
  // sparisce da «ordini» mentre le etichette aspettavano: una scheda del PC le ha prese
  const ses = (await pc.ev("chrome").storage.session.get("ordini")).ordini;
  ses[0].stato = "stampa"; ses[0].pubblico = { tono: "ok", titolo: "Confermata", testo: "Etichette pronte sul PC", dettaglio: "Quesito: il tuo" };
  await pc.ev("chrome").storage.session.set({ ordini: ses });
  await sospendi(60);
  await pc.ev("chrome").storage.session.set({ ordini: [] });
  await sospendi(60);
  const ev2 = await t.leggi(pc.tira());
  const ultimo = ev2.filter((x) => x.evento === "ordine").at(-1);
  check(ultimo && ultimo.ordine.titolo === "Confermata" && ultimo.ordine.testo === "Etichette prese in stampa sul PC" && ultimo.ordine.tono === "ok" && ultimo.ordine.fine === true,
    "sparito da «ordini» mentre le etichette aspettavano: «Confermata · Etichette prese in stampa sul PC», finito e verde");
  check(ultimo && !/il tuo/.test(ultimo.ordine.dettaglio), `e mai «Quesito: il tuo», la frase del PC (${ultimo && ultimo.ordine.dettaglio})`);
  // le parole sono quelle di bg.js, e dove il telefono dice altro (`tel`), le sue
  // la carta di un ordine nomina i suoi esami; «Stampa sul PC» solo per la stazione che non ha stampato;
  // e il catalogo dice se il PC stampa da solo (il telefono spegne le stampe col perché, prima del tocco)
  const carta = await pc.ev(`ponteStatoOrdine({ id: "telcarta1l", ep: "1", paziente: "ROSSI MARIO", n: 2, ts: 1 },
    { id: "telcarta1l", stato: "stampa", dest: "stazione", nomi: ["TROPONINA US", "EMOCROMO POC"], stampa: { jobs: [{ name: "Etichette" }] },
      fogli: [{ stato: "fallito", stazione: true, nonRisponde: true }], pubblico: { tono: "warn", titolo: "Confermata", testo: "Infermeria non risponde" } })`);
  const cartaQui = await pc.ev(`ponteStatoOrdine({ id: "telcarta2l", ep: "1", n: 1, ts: 1 }, { id: "telcarta2l", stato: "avviso", dest: "qui", nomi: ["PCR"],
      stampa: { jobs: [{ name: "Etichette" }] }, fogli: [{ stato: "fallito" }], pubblico: { tono: "warn", titolo: "Confermata", testo: "Stampa interrotta" } })`);
  check(JSON.stringify(carta.esami) === JSON.stringify(["TROPONINA US", "EMOCROMO POC"]) && carta.qui === true && !cartaQui.qui && JSON.stringify(cartaQui.esami) === '["PCR"]',
    `la carta nomina gli esami, e «Stampa sul PC» c'è solo quando la stazione non ha stampato (${JSON.stringify([carta.esami, carta.qui, cartaQui.qui])})`);
  const cartaForse = await pc.ev(`ponteStatoOrdine({ id: "telcarta3l", ep: "1", n: 1, ts: 1 }, { id: "telcarta3l", stato: "avviso", dest: "stazione", nomi: ["PCR"],
      stampa: { jobs: [{ name: "Etichette" }, { name: "Lista" }] }, fogli: [{ stato: "sconosciuto", stazione: true }, { stato: "fallito", stazione: true }],
      pubblico: { tono: "warn", titolo: "Confermata", testo: "Etichette forse stampate in Infermeria" } })`);
  check(!cartaForse.qui, `un foglio «forse stampato» in Infermeria: dal telefono niente «Stampa sul PC» — si guarda lì, si decide al PC (${JSON.stringify(cartaForse.qui)})`);
  const dove = await pc.ev("ponteStampaDove()");
  check(dove.auto === true, `catalogo.stampa dice se il PC stampa da solo (got ${JSON.stringify(dove)})`);
  pc.ev("PONTE_ATTESA.ordina = 25e3");
  crea = null;
  const r2 = await t.manda({ id: 4, cmd: "ordina", ep: "1", oid: "veloce12", esami: ["lab:A1"], quesito: "dolore toracico" });
  await crea; await sospendi(60);
  const ses2 = (await pc.ev("chrome").storage.session.get("ordini")).ordini;
  const mio = ses2.find((x) => x.id === "telveloce12l");
  mio.stato = "avviso";
  mio.pubblico = { tono: "warn", titolo: "Esito della stampa sconosciuto", testo: "controlla Zebra ZD421: SumatraPDF non ha finito", dettaglio: "Quesito: «dolore toracico»",
    tel: { tono: "warn", titolo: "Etichette forse stampate", testo: "guarda Zebra ZD421 prima di ristamparle dal PC", dettaglio: "1 esame confermato" } };
  await pc.ev("chrome").storage.session.set({ ordini: ses2 });
  await sospendi(80);
  const ev3 = (await t.leggi(pc.tira())).filter((x) => x.evento === "ordine" && x.ordine.id === "telveloce12l").at(-1);
  check(r2.some((x) => x.re === 4 && x.ok) && ev3 && ev3.ordine.titolo === "Etichette forse stampate" && ev3.ordine.testo === "guarda Zebra ZD421 prima di ristamparle dal PC"
    && ev3.ordine.dettaglio === "1 esame confermato" && ev3.ordine.tono === "warn" && ev3.ordine.fine === true,
  `al telefono le parole di bg.js per il telefono (pubblico.tel), non quelle del PC (${ev3 && JSON.stringify([ev3.ordine.titolo, ev3.ordine.testo])})`);
  const sw = EXT("ponte-sw.js");
  check(!/PONTE_TITOLI|PONTE_TONI|ponteResto|quesiti|il tuo/.test(sw),
    "ponte-sw.js non riscrive niente: niente parole sue per un ordine senza «pubblico», niente «Quesito: il tuo» da sostituire (lo fa bg.js)");
});
await blocco(async () => {
  // Un ordine o un promemoria non si rimanda alla scheda dopo quando la prima
  // tace oltre l'attesa: può averlo fatto lei, e sarebbero due.
  const gest = [
    { id: 7, url: GEST + "menuPsoEpisodio.do?EPISODIO_ID=1", active: true, windowId: 1, index: 0 },
    { id: 8, url: GEST + "menuPsoEpisodio.do?EPISODIO_ID=2", active: false, windowId: 1, index: 1 },
  ];
  const fatti = [];
  const scheda = async (m, _s, id) => {
    if (!["promemoria", "ordina", "nota"].includes(m.cmd)) return { ok: true, dati: [] };
    if (id === 7) await sospendi(300);   // una scheda occupata, o rallentata da Chrome
    fatti.push(`${m.cmd}@${id}`);
    return { ok: true, dati: m.cmd === "ordina" ? { ordini: [] } : { ep: "1" } };
  };
  const pc = await pcFinto({ scheda, gest });
  const k = kDalQr((await pc.pagina({ t: "ponteAssocia" })).qr);
  await sospendi(30);
  const t = await telFinto(pc, k, DEV);
  await t.manda({ id: 1, cmd: "ciao" });
  pc.ev("PONTE_ATTESA.altro = 80; PONTE_ATTESA.ordina = 80");
  const r = (await t.manda({ id: 2, cmd: "promemoria", ep: "1", testo: "11:30 tropo" })).find((x) => x.re === 2);
  check(r && r.ok === false && r.incerto === true && /guarda i promemoria prima di rifarlo/.test(r.errore),
    `il promemoria: la scheda tace oltre l'attesa → «non si sa», e lo si dice (${r && r.errore})`);
  await t.manda({ id: 3, cmd: "ordina", ep: "1", oid: "unavolta12", esami: ["lab:A1"], quesito: "q" });
  await sospendi(500);
  const a = (cmd) => pc.comandi.filter((m) => m.cmd === cmd).map((m) => m.scheda);
  check(JSON.stringify(a("promemoria")) === "[7]" && JSON.stringify(a("ordina")) === "[7]" && JSON.stringify(fatti) === '["promemoria@7","ordina@7"]',
    `e non va alla scheda dopo: un promemoria, un ordine, una scheda sola (${JSON.stringify(fatti)})`);
  // una nota si può rifare: la scheda dopo la scrive (la stessa nota due volte è una nota)
  await t.manda({ id: 4, cmd: "nota", ep: "1", testo: "x" });
  await sospendi(400);
  check(JSON.stringify(a("nota")) === "[7,8]", `una nota sì, alla scheda dopo (${JSON.stringify(a("nota"))})`);
});
await blocco(async () => {
  // PS Assist si è aggiornato da sé: le schede del gestionale aperte prima hanno
  // il pannello vecchio, che non risponde più (chrome.tabs.sendMessage: «Receiving
  // end does not exist»). Il telefono dice che cosa fare, non «non risponde».
  const orfana = () => { throw new Error("Could not establish connection. Receiving end does not exist."); };
  const prova = async (locale, solaLettura = false) => {
    const pc = await pcFinto({ scheda: orfana, locale, solaLettura });
    const k = kDalQr((await pc.pagina({ t: "ponteAssocia" })).qr);
    await sospendi(30);
    const t = await telFinto(pc, k, DEV);
    await t.manda({ id: 1, cmd: "ciao" });
    return ((await t.manda({ id: 2, cmd: "pazienti" })).find((x) => x.re === 2) || {}).errore || "";
  };
  let e = await prova({ aggiornaUltima: { v: "3.85.3", quando: Date.now() - 20 * 60e3 } });
  check(e === "PS Assist si è aggiornato: sul PC tocca «Ricarica la pagina»", `aggiornata 20 minuti fa, nessuna scheda risponde: «sul PC tocca Ricarica la pagina» (${e})`);
  e = await prova({ aggiornaUltima: { v: "3.85.3", quando: Date.now() - 20 * 60e3 } }, true);
  check(e === "PS Assist si è aggiornato: sul PC ricarica la pagina del gestionale", `la build mini (niente pillola): «ricarica la pagina del gestionale» (${e})`);
  e = await prova({ aggiornaUltima: { v: "3.85.3", quando: Date.now() - 2 * 864e5 } });
  check(e === "Il gestionale sul PC non risponde: ricarica la sua pagina", `aggiornata due giorni fa: «non risponde», come sempre (${e})`);
  e = await prova({});
  check(e === "Il gestionale sul PC non risponde: ricarica la sua pagina", `mai aggiornata: lo stesso (${e})`);
});
await blocco(async () => {
  // Una scrittura rimandata dopo una presa caduta (stesso rq, messaggio nuovo):
  // mentre va e quando è finita, il PC non la rifà — risponde com'è andata.
  const fatti = [];
  const scheda = async (m) => {
    if (m.cmd !== "promemoria") return { ok: true, dati: [] };
    await sospendi(300);
    fatti.push(m.args.testo);
    return { ok: true, dati: { ep: "1", n: fatti.length } };
  };
  const pc = await pcFinto({ scheda });
  const k = kDalQr((await pc.pagina({ t: "ponteAssocia" })).qr);
  await sospendi(30);
  const t = await telFinto(pc, k, DEV);
  await t.manda({ id: 1, cmd: "ciao" });
  const prom = (id) => ({ id, cmd: "promemoria", ep: "1", testo: "11:30 tropo", rq: "rqprova12345" });
  await pc.consegna(await t.canale.cifra(prom(2)));     // la prima: la scheda ci mette 300 ms
  const r3 = (await t.manda(prom(3))).find((x) => x.re === 3);   // rimandata mentre va
  await sospendi(400);
  const r4 = (await t.manda(prom(4))).find((x) => x.re === 4);   // rimandata a cose fatte
  const r5 = (await t.manda({ ...prom(5), rq: "rqaltra12345" })).find((x) => x.re === 5);
  check(r3 && r3.ok && r3.dati.n === 1 && r4 && r4.ok && r4.dati.n === 1 && r5 && r5.dati.n === 2 && fatti.length === 2,
    `una scrittura rimandata col suo numero (rq), mentre va o a cose fatte: fatta una volta, e la risposta di quella volta (${fatti.length} fatte; un numero nuovo è un'altra)`);
  // un ordine vale 30 secondi dal tocco (sull'orologio del PC): arrivato dopo, o senza l'ora, non si fa — e rimandato, nemmeno
  const ordina = (id, rq, nato) => ({ id, cmd: "ordina", ep: "1", oid: "scade" + rq, esami: ["lab:A1"], quesito: "q", rq: "rqordine" + rq, ...(nato === undefined ? {} : { nato }) });
  const tardi = (await t.manda(ordina(6, "tardi1", Date.now() - 31e3))).find((x) => x.re === 6);
  const tardi2 = (await t.manda(ordina(7, "tardi1", Date.now()))).find((x) => x.re === 7);
  const futuro = (await t.manda(ordina(8, "futuro", Date.now() + 5 * 60e3))).find((x) => x.re === 8);
  const senzaOra = (await t.manda({ ...ordina(9, "senza"), nato: null })).find((x) => x.re === 9);
  const ordiniFatti = pc.comandi.filter((m) => m.cmd === "ordina").length;
  const inTempo = (await t.manda(ordina(10, "intempo", Date.now() - 25e3))).find((x) => x.re === 10);
  check([tardi, tardi2, futuro, senzaOra].every((r) => r && r.ok === false && r.scaduto === true && r.errore === "Scaduta: non inviata") && ordiniFatti === 0
    && pc.comandi.filter((m) => m.cmd === "ordina").length === 1 && inTempo && inTempo.ok,
    "un ordine arrivato più di 30 secondi dopo il tocco (o con un'ora che non torna): «Scaduta: non inviata», a nessuna scheda — rimandato, nemmeno; a 25 secondi, sì");
});
await blocco(async () => {
  // Le parole di un ordine (ordPubblico, in bg.js): il titolo è com'è andata,
  // l'ora una volta, il PC e il telefono ognuno con le sue.
  const ovunque = () => new Proxy(function () {}, { get: (_, k) => (k === "then" ? undefined : ovunque()), apply: () => ovunque() });
  const ctx = vm.createContext({ chrome: ovunque(), console: { error() {}, log() {}, warn() {} }, setTimeout, clearTimeout, setInterval: () => 0, URL,
    importScripts: () => {}, self: ovunque(), fetch: ovunque() });
  vm.runInContext(EXT("bg.js"), ctx);
  const ora = new Date(2026, 9, 27, 14, 32).getTime();
  const fogli = (...l) => l.map(([tipo, stato, stampante, why = ""]) => ({ name: tipo === "etichette" ? "Etichette provette" : "Lista esami", tipo, stato, stampante, why }));
  const rec = (id, stato, f, extra = {}) => ({ id, ep: "1", paziente: "ROSSI MARIO", stato, agg: ora, fogli: f, quesito: id.startsWith("tel") ? "dolore toracico" : "",
    stampa: { jobs: f.map((x) => ({ name: x.name })), riassunto: "2 esami confermati", quesito: "Quesito: il tuo" }, ...extra });
  const pub = (r) => vm.runInContext(`ordPubblico(${JSON.stringify(r)})`, ctx);
  const tutto = (p) => [p.titolo, p.testo, p.dettaglio].join(" | ");
  // etichette che nessuno prende: «Confermata» solo per un ordine; una ristampa, un consenso, l'etichetta anagrafica dicono com'è andata
  const ns = (r) => vm.runInContext(`(() => { const r = ${JSON.stringify(r)}; nonStampate(r, "nessuno le ha prese"); return r.vista; })()`, ctx);
  const nsOrd = ns({ id: "pc1", confermata: ora, stato: "stampa", stampa: { tag: "Confermata", jobs: [] } });
  const nsRis = ns({ id: "rist1", stato: "stampa", stampa: { tag: "Stampa", jobs: [{ name: "Etichette provette", printer: "etichettatrice" }] } });
  check(nsOrd.tag === "Confermata" && nsOrd.testo === "Etichette NON stampate" && nsRis.tag === "Etichette NON stampate" && nsRis.testo === "nessuno le ha prese",
    `etichette non prese: «Confermata · Etichette NON stampate» per un ordine, «Etichette NON stampate» e basta per una ristampa (${JSON.stringify([nsOrd, nsRis])})`);
  // un consenso, un PDF: mai «Etichette» — il nome del foglio
  const nsCons = ns({ id: "cons1", stato: "stampa", stampa: { tag: "Stampa", jobs: [{ name: "Consenso informato TC", printer: "stampante normale" }] } });
  const nsDue = ns({ id: "rist2", stato: "stampa", stampa: { tag: "Stampa", jobs: [{ name: "Lista esami", printer: "stampante normale" }, { name: "Richiesta radiologia", printer: "stampante normale" }] } });
  check(nsCons.tag === "NON stampato: Consenso informato TC" && nsDue.tag === "Fogli NON stampati" && !/Etichette/.test(nsCons.tag + nsDue.tag),
    `un consenso o dei fogli A4 non presi: col loro nome, mai «Etichette NON stampate» (${JSON.stringify([nsCons.tag, nsDue.tag])})`);
  // la scheda di «Conferma di nuovo» che non parte: la richiesta c'è, coi suoi esami — «apri il carrello e premi Conferma», mai «niente inviato»
  const np = (r) => vm.runInContext(`nonPartito(${JSON.stringify(r)}, "la scheda dell'ordine non ha risposto")`, ctx);
  check(np({ riconfermata: true }).testo === "apri il carrello e premi Conferma" && /niente premuto/.test(np({ riconfermata: true }).quesito) && np({}).testo === "niente inviato: riprova",
    `«Conferma di nuovo» che non parte: «Non partita · apri il carrello e premi Conferma»; un ordine nuovo: «niente inviato: riprova» (${JSON.stringify([np({ riconfermata: true }), np({})])})`);
  const ok = pub(rec("pc1", "avviso", fogli(["etichette", "stampato", "Zebra ZD421"], ["a4", "stampato", "HP LaserJet A4"])));
  check(ok.tono === "ok" && ok.titolo === "Stampato su Zebra ZD421 e HP LaserJet A4" && ok.testo === "2 esami confermati alle 14:32" && (tutto(ok).match(/14:32/g) || []).length === 1 && !ok.tel,
    `stampato: il titolo è com'è andata («Stampato su Zebra ZD421 e HP LaserJet A4»), l'ora una volta (${tutto(ok)})`);
  const telOk = pub(rec("telabc12345l", "avviso", fogli(["etichette", "stampato", "Zebra ZD421"])));
  check(!/Quesito/.test(tutto(telOk)) && !/Quesito/.test(tutto(ok)) && /avvisa chi preleva/.test(telOk.dettaglio),
    `il quesito non sta sulla striscia, né del PC né del telefono (${tutto(ok)} // ${telOk.dettaglio})`);
  // un ordine confermato: il titolo è «Confermata», la stampa la frase sotto
  const conf = pub(rec("pc5", "avviso", fogli(["etichette", "stampato", "Zebra ZD421"], ["a4", "stampato", "HP LaserJet A4"]), { confermata: ora }));
  check(conf.tono === "ok" && conf.titolo === "Confermata" && conf.testo === "Stampato su Zebra ZD421 e HP LaserJet A4" && conf.dettaglio === "2 esami confermati alle 14:32",
    `un ordine: «Confermata · Stampato su Zebra ZD421 e HP LaserJet A4», i conti sotto (${tutto(conf)})`);
  const confRotta = pub(rec("pc6", "avviso", fogli(["etichette", "stampato", "Zebra ZD421"], ["a4", "attesa", ""]), { confermata: ora, interrotta: "la scheda dell'ordine si è chiusa" }));
  check(confRotta.tono === "warn" && confRotta.titolo === "Confermata" && confRotta.testo === "Stampa interrotta" && /non usciti: Lista esami/.test(confRotta.dettaglio),
    `…e una stampa interrotta: «Confermata», in ambra, «Stampa interrotta» sotto (${tutto(confRotta)})`);
  const nonPartita = pub({ id: "pc7", ep: "1", stato: "errore", agg: ora, vista: { tag: "Non partita", testo: "niente inviato: riprova", tono: "err", quesito: "la scheda per l'ordine non si è aperta" },
    resto: { mancano: ["TROPONINA US"], controllare: [], nel: [] } });
  const chiusaMeta = pub({ id: "pc8", ep: "1", stato: "chiusa", agg: ora, vista: {}, resto: { mancano: [], controllare: ["EMOCROMO"], nel: ["TROPONINA US"] } });
  const chiusaPrima = pub({ id: "pc9", ep: "1", stato: "chiusa", agg: ora, vista: {}, resto: { mancano: ["EMOCROMO"], controllare: [], nel: ["TROPONINA US"] } });
  check(nonPartita.titolo === "Non partita" && nonPartita.tono === "err" && nonPartita.testo === "niente inviato: riprova" && /non si è aperta/.test(nonPartita.dettaglio)
    && chiusaMeta.titolo === "Da controllare" && chiusaMeta.tono === "warn" && chiusaPrima.titolo === "Non partita" && /Mancano: EMOCROMO/.test(chiusaPrima.dettaglio),
    `tre parole: «Non partita · niente inviato», la scheda chiusa dopo l'ultimo invio «Da controllare», prima «Non partita» (${[nonPartita, chiusaMeta, chiusaPrima].map(tutto).join(" // ")})`);
  const mandato = pub(rec("pc2", "avviso", fogli(["etichette", "mandato", "Zebra ZD421"], ["a4", "stampato", "HP LaserJet A4"])));
  check(mandato.tono === "warn" && mandato.titolo === "In coda su Zebra ZD421: guarda che esca" && /nella coda di Windows/.test(mandato.dettaglio),
    `«Mandato»: in ambra, mai il verde di «Stampato» — è solo nella coda di Windows (${mandato.tono}: ${tutto(mandato)})`);
  const ignoto = pub(rec("telabc12345l", "avviso", fogli(["etichette", "sconosciuto", "Zebra ZD421", "SumatraPDF non ha finito in 24 secondi: il foglio può essere uscito lo stesso"], ["a4", "stampato", "HP LaserJet A4"])));
  check(ignoto.tono === "warn" && ignoto.titolo === "Etichette forse stampate su Zebra ZD421" && ignoto.testo === "guarda lì prima di ristamparle" && /SumatraPDF non ha finito/.test(ignoto.dettaglio),
    `forse stampate, sul PC: dove, l'invito, e perché (${tutto(ignoto)})`);
  check(ignoto.tel && ignoto.tel.titolo === "Etichette forse stampate su Zebra ZD421" && ignoto.tel.testo === "guarda lì prima di ristamparle" && !/SumatraPDF|Ristampa/.test(tutto(ignoto.tel)),
    `…e sul telefono: lo stesso titolo e lo stesso invito, senza gergo (${ignoto.tel && tutto(ignoto.tel)})`);
  const aspetta = pub(rec("telabc12345l", "stampa", fogli(["etichette", "attesa", ""])));
  check(aspetta.titolo === "Etichette NON stampate" && aspetta.testo === "tocca Stampa" && !/aspettano qualcuno/.test(tutto(aspetta))
    && aspetta.tel && aspetta.tel.titolo === "Confermata" && aspetta.tel.testo === "etichette al PC" && !/NON stampate|tocca Stampa|striscia|aspettano/.test(tutto(aspetta.tel)),
  `le etichette di un ordine dal telefono: il PC dice «tocca Stampa», il telefono «Confermata · etichette al PC» (non un allarme) — ognuno la sua (${tutto(aspetta)} // ${aspetta.tel && tutto(aspetta.tel)})`);
  const rotta = pub(rec("telabc12345l", "stampa", fogli(["etichette", "fallito", "Zebra ZD421", "la stampante (o il suo driver) ha dato errore"], ["a4", "stampato", "HP LaserJet A4"])));
  check((tutto(rotta).match(/ha dato errore/g) || []).length === 1 && !/aspettano qualcuno/.test(tutto(rotta)) && /aspettano qualcuno al PC/.test(tutto(rotta.tel)),
    `un'etichetta che non esce: il perché una volta sola, non «Zebra ZD421 ha dato errore · la stampante ha dato errore» (${tutto(rotta)})`);
  const spenta = pub(rec("pc3", "stampa", fogli(["etichette", "fallito", "Zebra ZD421", "la stampante «Zebra ZD421» risulta spenta o offline"])));
  check(spenta.titolo === "Etichette NON stampate" && spenta.testo === "la stampante «Zebra ZD421» risulta spenta o offline" && !spenta.tel,
    `…e il perché vero, non «ha dato errore» per una stampante spenta (${tutto(spenta)})`);
  const interrotta = pub(rec("pc4", "avviso", fogli(["etichette", "stampato", "Zebra ZD421"], ["a4", "attesa", ""]), { interrotta: "la scheda dell'ordine si è chiusa" }));
  check(interrotta.titolo === "Stampa interrotta" && /non usciti: Lista esami/.test(interrotta.testo) && /si è chiusa · 2 esami confermati/.test(interrotta.dettaglio),
    `stampa interrotta: il titolo lo dice, non «Confermata» (${tutto(interrotta)})`);
});
await blocco(async () => {
  // un errore nel ponte non ferma il service worker
  const ovunque = () => new Proxy(function () {}, { get: (_, k) => (k === "then" ? undefined : ovunque()), apply: () => ovunque() });
  const ctx = vm.createContext({ chrome: ovunque(), console: { error() {}, log() {}, warn() {} }, setTimeout, clearTimeout, setInterval: () => 0, URL,
    importScripts: () => { throw new Error("ponte rotto"); }, self: ovunque(), fetch: ovunque() });
  let rotto = "";
  try { vm.runInContext(EXT("bg.js"), ctx); } catch (e) { rotto = e.message; }
  check(!rotto, `un errore nel codice del ponte non ferma bg.js (ordini, referti, stampe)${rotto ? ": " + rotto : ""}`);
});
await blocco(async () => {
  // il telefono aspetta «Aggiorna i valori» almeno quanto il PC, al peggio (anche in fila dietro
  // una pagina del ⟳ del tabellone: le schede dietro sono una alla volta)
  const n = (re, t) => Number(re.exec(t)[1]);
  const sw = EXT("ponte-sw.js"), app = leggi("../public/ponte/app.js");
  const pcMax = n(/PONTE_VALORI_MAX = ([\d.e]+);/, sw) + n(/esiti: ([\d.e]+)/, sw) + n(/altro: ([\d.e]+)/, sw) + n(/PONTE_TABELLONE_MAX = ([\d.e]+);/, sw);
  const tel = n(/ATTESA_VALORI = ([\d.e]+);/, app);
  check(tel >= pcMax && tel <= pcMax + 30e3, `«Aggiorna i valori»: il telefono aspetta ${tel / 1000} s, il PC al peggio ${pcMax / 1000} s`);
});

// La build mini (sola lettura): il ponte risponde alle letture e alla ristampa,
// e rifiuta OGNI scrittura del gestionale — «Questo PC è in sola lettura» —,
// mandata grezza nel canale (non solo dai bottoni nascosti del telefono).
await blocco(async () => {
  const pc = await pcFinto({ solaLettura: true });
  const r1 = await pc.pagina({ t: "ponteAssocia" });
  await sospendi(30);
  const k = kDalQr(r1.qr);
  const t = await telFinto(pc, k, DEV);
  const c = await t.manda({ id: 1, cmd: "ciao" });
  const ciao = c.find((x) => x.re === 1);
  check(ciao && ciao.ok && ciao.dati && ciao.dati.kind === "lettura", `il saluto dice al telefono che il PC è di sola lettura (kind: ${ciao && ciao.dati && ciao.dati.kind})`);
  // una lettura passa e arriva alla scheda del gestionale
  pc.comandi.length = 0;
  const letto = await t.manda({ id: 2, cmd: "pazienti" });
  check(letto.some((x) => x.re === 2 && x.ok) && pc.comandi.some((m) => m.cmd === "pazienti"), "una lettura (pazienti) passa e arriva alla scheda");
  check((await t.manda({ id: 3, cmd: "ristampe", ep: "1" })).some((x) => x.re === 3 && x.ok), "anche la ristampa (ristampe) passa: legge la pagina e stampa, non scrive");
  // «visto» (un referto aperto, gli esiti guardati sul telefono) scrive solo la memoria dell'estensione: passa anche qui
  check((await t.manda({ id: 4, cmd: "visto", ep: "1", ids: ["r1"] })).some((x) => x.re === 4 && x.ok) && pc.comandi.some((m) => m.cmd === "visto" && m.args?.ids?.[0] === "r1"),
    "anche «visto» passa: i referti visti sul telefono, nella memoria dell'estensione — niente nel gestionale");
  // ogni scrittura del gestionale è rifiutata sul PC, e non raggiunge nessuna scheda
  const scritture = [
    { cmd: "ordina", ep: "1", oid: "abcDEF12_-", esami: ["lab:A1"], quesito: "q" },
    { cmd: "cartellaSalva", ep: "1", campi: { ANAMNESI: { prima: "a", dopo: "b" } } },
    { cmd: "terapiaAggiungi", ep: "1", voce: "x", visti: [] },
    { cmd: "accetta", ep: "1" },
    { cmd: "areaApri", ep: "1", rq: "rq-area-prova-01" },   // (passa il gestionale a un'altra area: cambia la sessione)
    { cmd: "nota", ep: "1", testo: "x" },
    { cmd: "promemoria", ep: "1", testo: "11:30 x" },
    { cmd: "fatto", ep: "1", pid: "p1" },
    { cmd: "dfAggiungi", ep: "1", testo: "x" },
    { cmd: "dfSpunta", ep: "1", pid: "p1" },
    { cmd: "dfTogli", ep: "1", pid: "p1" },
    { cmd: "posto", ep: "1", dove: "letto:obi2" },
    { cmd: "stazioneCollega", sta: "x", nome: "Inf" },
    // (l'etichetta libera stampa: il mini la rifiuta, anche con rq e fresca)
    { cmd: "etichetta", rq: "rq-etichetta-prova-01", testo: "x", copie: 1, dest: "qui", rid: "etprova00001", nato: Date.now() },
  ];
  pc.comandi.length = 0;
  let tutte = true, id = 10;
  for (const s of scritture) {
    const mio = id++;
    const out = await t.manda({ id: mio, ...s });
    const re = out.find((x) => x.re === mio);
    const ok = re && re.ok === false && re.solaLettura === true && /sola lettura/i.test(re.errore || "");
    if (!ok) { tutte = false; console.log(`    (${s.cmd}: ${JSON.stringify(re)})`); }
  }
  check(tutte, "ogni scrittura del gestionale è rifiutata, grezza nel canale: «Questo PC è in sola lettura»");
  check(!pc.comandi.some((m) => scritture.some((s) => s.cmd === m.cmd)), "…e nessuna scrittura raggiunge una scheda del gestionale");
  // cercare un farmaco nella tendina serve solo ad aggiungerlo: qui no — e solo una ricerca tiene aperta la scheda della Terapia
  const cerca = (await t.manda({ id: 40, cmd: "terapiaCerca", ep: "1", q: "para" })).find((x) => x.re === 40);
  check(cerca && cerca.ok === false && cerca.solaLettura === true && !pc.comandi.some((m) => m.cmd === "terapiaCerca"),
    "anche «terapiaCerca» è rifiutato: sul PC di sola lettura nessuna scheda della Terapia resta aperta (una lettura sola si chiude)");
});
// «🖨️» su un referto (stampaReferto): STAMPA, non scrive: passa anche dal muro del mini; ma solo
// un referto offerto al telefono in questa sessione (la stessa lista di quando lo apre), e una stampa per numero
await blocco(async () => {
  const pdf64 = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n").toString("base64");
  // (`chi`: la copia di cui il PC ha guardato di chi è; «mai» no — salvata e mai guardata: non si offre, anche se la pagina dice pdf)
  const pc = await pcFinto({ solaLettura: true, locale: { "ref:r1": { ep: "1", data: pdf64, ts: Date.now(), chi: "ok" }, "ref:altro": { ep: "1", data: pdf64, ts: Date.now(), chi: "ok" },
    "ref:mai": { ep: "1", data: pdf64, ts: Date.now() } },
    scheda: (m) => (m.cmd === "esiti" ? { ok: true, dati: { referti: [{ id: "r1", pdf: true }, { id: "mai", pdf: true }] } } : { ok: true, dati: [] }) });
  const r1 = await pc.pagina({ t: "ponteAssocia" });
  await sospendi(30);
  const t = await telFinto(pc, kDalQr(r1.qr), DEV);
  await t.manda({ id: 1, cmd: "ciao" });
  const rispo = async (id, o) => (await t.manda({ id, cmd: "stampaReferto", ...o })).find((x) => x.re === id);
  // senza che gli esiti l'abbiano offerto: no
  const prima = await rispo(2, { ep: "1", ref: "r1", rid: "ridRef0001", dest: "qui" });
  check(prima && prima.ok === false && !prima.solaLettura && !pc.stampate.size, `un referto non ancora offerto al telefono: rifiutato, niente stampato (${prima && prima.errore})`);
  const esiti = await t.manda({ id: 3, cmd: "esiti", ep: "1" });
  check(esiti.some((x) => x.re === 3 && x.ok && x.dati.referti[0].pdf > 0), "gli esiti offrono il referto r1");
  check(esiti.some((x) => x.re === 3 && x.ok && x.dati.referti[1] && !x.dati.referti[1].pdf), "…e non quello mai guardato (di chi è non lo sa nessuno): niente «PDF»");
  // uno non elencato (c'è la copia sul PC, ma non è fra quelli offerti): no
  const fuori = await rispo(4, { ep: "1", ref: "altro", rid: "ridRef0002", dest: "qui" });
  check(fuori && fuori.ok === false && !fuori.solaLettura && !pc.stampate.size, `un referto non elencato in questa sessione: rifiutato (${fuori && fuori.errore})`);
  // di un altro episodio: no
  const altroEp = await rispo(5, { ep: "2", ref: "r1", rid: "ridRef0003", dest: "qui" });
  check(altroEp && altroEp.ok === false && !pc.stampate.size, "lo stesso referto con un altro episodio: rifiutato");
  // l'elencato: passa il muro del mini, un foglio, i byte sono la copia salvata sul PC
  const bene = await rispo(6, { ep: "1", ref: "r1", rid: "ridRef0004", dest: "qui" });
  check(bene && bene.ok === true && !bene.solaLettura && bene.dati.tono === "ok" && pc.stampate.size === 1, `elencato: passa dal muro del mini e stampa (${JSON.stringify(bene)})`);
  const st = pc.stampate.get("ridRef0004");
  check(st && st.pdf === pdf64 && st.dest === "qui" && st.nome === "Referto dall'iPhone", "i byte sono quelli della copia sul PC (non del telefono), col nome «Referto dall'iPhone»");
  // lo stesso numero rimandato: com'è andata, nessuna seconda stampa
  const ancora = await rispo(7, { ep: "1", ref: "r1", rid: "ridRef0004", dest: "qui" });
  check(ancora && ancora.ok === true && pc.stampate.size === 1, "lo stesso numero rimandato: nessuna seconda stampa");
  // un numero storto, una destinazione che non c'è: niente
  const storto = await rispo(8, { ep: "1", ref: "r1", rid: "x", dest: "qui" });
  const senzaSta = await rispo(9, { ep: "1", ref: "r1", rid: "ridRef0005", dest: "stazione" });
  check(storto && storto.ok === false && senzaSta && senzaSta.ok === false && /stazione/i.test(senzaSta.errore) && pc.stampate.size === 1, "un numero storto, o la stazione che non è collegata: rifiutato, niente stampato");
  // quello mai guardato: niente stampa nemmeno chiedendola
  const mai = await rispo(10, { ep: "1", ref: "mai", rid: "ridRef0009", dest: "qui" });
  check(mai && mai.ok === false && pc.stampate.size === 1, `una copia di cui non si è guardato di chi è: niente stampa (${mai && mai.errore})`);
  const reg = pc.pt().registro.map((x) => x.testo).join(" | ");
  check(/iPhone · un referto stampato su HP A4/.test(reg) && !/ROSSI|ENCEFALO|r1|altro/.test(reg), `il registro dice «un referto stampato», senza testo del paziente (${reg})`);
});
// Un PC NORMALE (non sola lettura): le scritture passano come sempre (controprova)
await blocco(async () => {
  const pc = await pcFinto();   // build normale
  const r1 = await pc.pagina({ t: "ponteAssocia" });
  await sospendi(30);
  const t = await telFinto(pc, kDalQr(r1.qr), DEV);
  await t.manda({ id: 1, cmd: "ciao" });
  pc.comandi.length = 0;
  const nota = await t.manda({ id: 2, cmd: "nota", ep: "1", testo: "x", rq: "rqnota01" });
  check(!nota.some((x) => x.re === 2 && x.solaLettura), "sul PC normale una scrittura (nota) non è bloccata da «sola lettura»");
});

// ⋯ → Dispositivi sul telefono: chi è questo PC (il tipo, il nome, la versione) e la sua stazione di
// stampa (il nome, se c'è adesso, l'ultimo foglio). Nella sessione con `dispositivo` (una lettura, che
// non tiene aperta la sessione), e — per un PC che non è quello attivo — al saluto «sonda» del telefono
// dell'associazione: la stessa risposta, senza una sessione dopo, e qui non cambia niente.
await blocco(async () => {
  const ora = Date.now();
  const pc = await pcFinto({
    locale: { "stazione.coppia": { k: "x", nome: "Infermeria", dal: ora - 864e5, via: "telefono", codice: "123 456" } },
    sessione: {
      stazione: { nome: "Infermeria", presente: true },
      "ponte.operatore": { nome: "DOTT. CHIARA NERI", ts: ora },
      // il giornale delle stampe (bg.js): l'ultimo foglio FINITO mandato alla stazione è quello di 4 minuti fa
      ordini: [
        { id: "telAAAA1111l", fogli: [{ stato: "stampato", stazione: true, ts: ora - 9 * 60e3 }, { stato: "fallito", stazione: true, nonRisponde: true, ts: ora - 4 * 60e3 }] },
        { id: "telBBBB2222l", fogli: [{ stato: "stampato", ts: ora - 60e3 }, { stato: "attesa", stazione: true, ts: ora - 30e3 }] },
      ],
    },
  });
  pc.ctx.chrome.runtime.getManifest = () => ({ version: "3.85.3" });
  const r1 = await pc.pagina({ t: "ponteAssocia" });
  await sospendi(30);
  const k = kDalQr(r1.qr);
  const t = await telFinto(pc, k, DEV);
  const ciao = (await t.manda({ id: 1, cmd: "ciao" })).find((x) => x.re === 1);
  check(ciao && ciao.ok && ciao.dati.versione === "3.85.3", `il saluto «ciao» dice anche la versione di PS Assist sul PC (${ciao && ciao.dati && ciao.dati.versione})`);
  pc.pt().sessione.ultimo = Date.now() - 2 * 60e3;
  const d = (await t.manda({ id: 2, cmd: "dispositivo" })).find((x) => x.re === 2);
  const dd = d && d.ok && d.dati;
  check(dd && dd.kind === "completo" && dd.nome === "PC completo" && dd.versione === "3.85.3" && dd.stazione && dd.stazione.nome === "Infermeria" && dd.stazione.presente === true
    && dd.stazione.ultimo.esito === "fallito" && dd.stazione.ultimo.nonRisponde === true && Math.abs(dd.stazione.ultimo.fa - 4 * 60e3) < 5000,
    `«dispositivo»: il tipo, il nome, la versione, e la stazione col suo ultimo foglio finito (non quello che aspetta, non uno del PC) (${JSON.stringify(dd)})`);
  check(dd && !("operatore" in dd) && !/NERI|CHIARA/.test(JSON.stringify(dd)), "…e niente di chi è loggato nel gestionale: lì non serve");
  // (3.96.4) e le due stampanti del PC (Dispositivi sul telefono): solo in «dispositivo», nella sessione — la sonda no
  check(dd && dd.stampanti && typeof dd.stampanti === "object" && "etichette" in dd.stampanti && "a4" in dd.stampanti,
    `«dispositivo» porta anche le stampanti del PC, etichette e A4 (${JSON.stringify(dd && dd.stampanti)})`);
  check(Date.now() - pc.pt().sessione.ultimo > 100e3, "«dispositivo» non tiene aperta la sessione (lo manda l'app da sé)");

  // il saluto «sonda»: la stessa risposta, e nessuna sessione — né nuova, né al posto di quella che c'è
  const sonda = async (dev) => {
    const n = P.b64u(P.casuale(16));
    pc.tira();
    await pc.consegna(await P.sigilla(t.ch.salutoTel, P.TIPO.SALUTO_TEL, 0, { v: 1, n, dev, sonda: true }));
    for (const f of pc.tira()) { try { const x = (await P.apri(t.ch.salutoPc, f, P.TIPO.SALUTO_PC)).dati; if (x.eco === n) return x; } catch { /* altro */ } }
    return null;
  };
  const sessione = pc.pt().sessione, registro = pc.pt().registro.length, coppia = JSON.stringify(pc.locale["ponte.coppia"]);
  const s1 = await sonda(DEV);
  const senzaFa = (x) => JSON.stringify(x, (k, v) => (k === "fa" ? Math.round(v / 60e3) : v));   // (i millisecondi passati intanto)
  const { stampanti: _st, ...ddSonda } = dd || {};
  check(s1 && s1.sonda && !s1.n && !s1.no && !("stampanti" in s1.sonda) && senzaFa(s1.sonda) === senzaFa(ddSonda),
    `la sonda del telefono dell'associazione: la stessa risposta di «dispositivo» (senza le stampanti), e niente numero di sessione (${JSON.stringify(s1)})`);
  check(pc.pt().sessione === sessione && !pc.pt().attesa && pc.pt().registro.length === registro && JSON.stringify(pc.locale["ponte.coppia"]) === coppia,
    "…e sul PC non cambia niente: la sessione di prima resta, nessuna attesa, niente nel registro, l'associazione com'era");
  check((await t.manda({ id: 3, cmd: "pazienti" })).some((x) => x.re === 3 && x.ok), "la sessione di prima risponde ancora");
  const s2 = await sonda(DEV2);
  check(s2 && s2.no && !s2.sonda, "la sonda di un altro telefono, anche con la chiave: «no», e niente di questo PC");
  // la stazione scollegata (o mai collegata): niente stazione
  pc.locale["stazione.coppia"].revoca = Date.now();
  const d2 = (await t.manda({ id: 4, cmd: "dispositivo" })).find((x) => x.re === 4);
  check(d2 && d2.ok && d2.dati.stazione === null, "con la stazione scollegata: «stazione: null»");
});
// La build mini: «dispositivo» è una lettura e passa il muro della sola lettura; la sonda pure
await blocco(async () => {
  const pc = await pcFinto({ solaLettura: true });
  const r1 = await pc.pagina({ t: "ponteAssocia" });
  await sospendi(30);
  const t = await telFinto(pc, kDalQr(r1.qr), DEV);
  await t.manda({ id: 1, cmd: "ciao" });
  const d = (await t.manda({ id: 2, cmd: "dispositivo" })).find((x) => x.re === 2);
  check(d && d.ok && d.dati.kind === "lettura" && d.dati.nome === "Sola lettura" && d.dati.stazione === null && !("versione" in d.dati),
    `sul PC di sola lettura «dispositivo» risponde (kind: lettura; senza manifest, niente versione) (${JSON.stringify(d)})`);
});

// La presa del telefono: solo con l'app davanti, chiusa pulita (1000) in sottofondo con 20 s di grazia per un comando
// che aspetta la risposta; la rincorsa da 1 s a 300 s con ±50 % di caso, da capo solo dopo 2 minuti di presa tenuta;
// 4001 non si riprova da sé, 4403 ferma e dice «Scollegato»; il protocollo sul filo non cambia.
await blocco(async () => {
  const app = leggi("../public/ponte/app.js");
  const n = (re) => Number(re.exec(app)[1]);
  const min = n(/RIPROVA_MIN = ([\d.e]+),/), max = n(/RIPROVA_MAX = ([\d.e]+);/);
  check(min === 1e3 && max === 300e3 && n(/SU_STABILE = ([\d.e]+);/) === 120e3 && n(/GRAZIA = ([\d.e]+);/) === 20e3,
    "il telefono: rincorsa da 1 s a 300 s, da capo dopo 2 minuti di presa tenuta, 20 s di grazia in sottofondo");
  // la rincorsa com'è scritta in riprova(): b = min(max, min·2^k), attesa = b·(0.5 + caso)
  const attesa = (k, caso) => Math.round(Math.min(max, min * 2 ** k) * (0.5 + caso));
  check(attesa(0, 0) === 500 && attesa(0, 1) === 1500 && attesa(30, 0) === 150e3 && attesa(30, 1) === 450e3,
    "…±50 %: il primo tentativo fra 0,5 e 1,5 s, a regime fra 150 e 450 s");
  check(/const b = Math\.min\(RIPROVA_MAX, RIPROVA_MIN \* 2 \*\* Math\.min\(S\.tentativi\+\+, 12\)\);\s*S\.tRiprova = setTimeout\(collega, Math\.round\(b \* \(0\.5 \+ Math\.random\(\)\)\)\);/.test(app),
    "…e riprova() è proprio quella formula");
  check(/function collega\(\) \{\s*if \([^\n]*!davantiOra\(\)\) return;/.test(app), "collega() non apre niente con l'app in sottofondo");
  check(/S\.tStabile = setTimeout\(\(\) => \{ S\.tentativi = 0; \}, SU_STABILE\)/.test(app) && (app.match(/S\.tentativi = 0/g) || []).length === 1,
    "i tentativi tornano a zero in un posto solo: dopo SU_STABILE di presa tenuta (non all'apertura, non al ritorno)");
  check(/ws\.close\(1000\)/.test(/function chiudiPresa\(\) \{[\s\S]*?\n  \}/.exec(app)[0]), "in sottofondo la presa si chiude con 1000");
  check(/addEventListener\("pageshow", davanti\)/.test(app) && /addEventListener\("pagehide", \(\) => sottofondo\(true\)\)/.test(app),
    "si apre su visibilitychange, pageshow e online; si chiude su visibilitychange e pagehide");
  check(/e\.code === 4001\) return altrove\(\)/.test(app) && /e\.code === 4403\) return scollegato\(\)/.test(app) && /case "scollegato":[\s\S]{0,120}"Scollegato"/.test(app),
    "4001: nessun tentativo da sé; 4403: ci si ferma e si legge «Scollegato»");
  // (3.90) un'azione principale per schermata: «Non raggiungo il ponte» e «PC non raggiungibile» Riprova (il QR quieto);
  // «Scollegato» prima «Serve un QR nuovo» e Scansiona (Riprova quieto)
  const pcScr = /case "pc":([\s\S]*?)case "altrove":/.exec(app)[1], scoll = /case "scollegato":([\s\S]*?)case "chiusa":/.exec(app)[1];
  const principali = (t) => (t.match(/class="grande"|scansiona\(\)/g) || []).length;
  check(principali(pcScr) === 2 && (pcScr.match(/scansiona\(true\)/g) || []).length === 2 && /"PC non raggiungibile"/.test(pcScr)
    && principali(scoll) === 1 && /\$\{scansiona\(\)\}/.test(scoll) && /grande quiet" data-a="riapri"/.test(scoll) && /Serve un QR nuovo/.test(scoll),
    "un bottone principale per schermata: Riprova su «Non raggiungo il ponte» e «PC non raggiungibile», «Scansiona il QR» su «Scollegato» (che dice prima «Serve un QR nuovo»)");
  check(/const BATTITO = 30e3, PONG = 15e3;/.test(app), "il battito: ogni 30 s, morta dopo 15 s senza «pong» (come nel progetto)");
});

// L'etichetta libera: una scrittura (stampa) — mai fra le letture del mini, fra le scritture del telefono —, e
// l'impaginazione UNA (lo stesso file sui due lati): l'anteprima (SVG) e il PDF hanno la stessa misura, le stesse
// righe, lo stesso corpo e gli stessi punti; il testo sta sempre dentro i margini.
await blocco(async () => {
  console.log("\nponte: l'etichetta libera");
  const sw = leggi("extension/ponte-sw.js"), app = leggi("../public/ponte/app.js");
  const lettura = /const PONTE_LETTURA = new Set\(\[([\s\S]*?)\]\);/.exec(sw)[1];
  check(!/"etichetta"/.test(lettura), "«etichetta» NON è in PONTE_LETTURA: il mini la rifiuta");
  check(/chiedi\("etichetta", [^\n]*\n\s*\{ rq: e\.rq,/.test(app) && !/SCRITTURE_TEL|solaLettura\(\)/.test(app),
    "…e il telefono la manda come scrittura (col suo rq, mai rifatta da «occupato»); niente più muro della sola lettura sul telefono");
  check(!/"etichetta"/.test(/const PONTE_RQ_PROPRI = new Set\(\[([^\]]*)\]\)/.exec(sw)[1]), "…col suo rq nel giro comune: rimandata dopo un riavvio, «non si sa», mai rifatta");
  check(leggi("extension/etichetta.js") === leggi("../public/ponte/etichetta.js"), "l'estensione e il telefono impaginano con lo stesso file (extension/etichetta.js = public/ponte/etichetta.js)");
  await import(join(root, "../public/ponte/etichetta.js"));
  const E = globalThis.PSEtichetta;
  const testi = ["X", "ROSSI MARIO", "ROSSI MARIO 01/02/1950\nProvetta extra · ore 14:30\nàèìòù °C (urg.)\nWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW", "iiiiiiiiiiiiiiii\n\n  rientro  "];
  let tutte = true;
  for (const m of [[142, 71], [283, 142], [113, 57]]) for (const t of testi) {
    const imp = E.impagina(t, m);
    // (su un'etichetta piccola, troppo testo: si dice, non si stampa piccolissimo né tagliato)
    if (!imp.ok) { if (!/Troppo testo/.test(imp.errore) || m[0] > 142) { tutte = false; console.log(`    (${m}: ${imp.errore})`); } continue; }
    const pdf = Buffer.from(E.pdf(imp), "base64").toString("latin1"), svg = E.svg(imp);
    const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf), vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
    const pr = [...pdf.matchAll(/BT \/F1 ([\d.]+) Tf ([\d.]+) ([\d.]+) Td \(((?:\\.|[^\\)])*)\) Tj ET/g)].map((x) => ({ c: +x[1], x: +x[2], y: +x[3], t: x[4].replace(/\\(.)/g, "$1") }));
    const sr = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*font-size="([\d.]+)"[^>]*textLength="([\d.]+)"[^>]*>([^<]*)<\/text>/g)]
      .map((x) => ({ x: +x[1], y: +x[2], c: +x[3], l: +x[4], t: x[5].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&") }));
    const piene = imp.righe.filter((r) => r.t.trim());
    const ok = imp.ok && box && vb && +box[1] === imp.w && +box[2] === imp.h && +vb[1] === imp.w && +vb[2] === imp.h
      && pr.length === piene.length && sr.length === piene.length
      && pr.every((p, i) => p.c === imp.corpo && sr[i].c === imp.corpo && p.x === sr[i].x && Math.abs(imp.h - p.y - sr[i].y) < 0.011 && p.t === sr[i].t && p.t === piene[i].t
        && p.x >= imp.margine - 0.01 && p.x + sr[i].l <= imp.w - imp.margine + 0.02 && p.y - 0.25 * imp.corpo >= imp.margine - 0.2 && p.y + 0.75 * imp.corpo <= imp.h - imp.margine + 0.2);
    if (!ok) { tutte = false; console.log(`    (${m} «${t.replace(/\n/g, "⏎")}»: ${JSON.stringify({ imp, pr, sr })})`); }
  }
  check(tutte, "per ogni misura e testo: il PDF e l'anteprima hanno la stessa pagina, le stesse righe, lo stesso corpo e gli stessi punti, e niente esce dai margini");
  const lungo = E.impagina("x".repeat(E.MAX_CAR + 1)), tante = E.impagina("a\nb\nc\nd\ne"), vuoto = E.impagina(" \n "), strano = E.impagina("€ ☃ ñ");
  check(!lungo.ok && /32 caratteri/.test(lungo.errore) && !tante.ok && /4 righe/.test(tante.errore) && !vuoto.ok && strano.ok && strano.righe[0].t === "? ? ñ",
    `i limiti: ${E.MAX_RIGHE} righe da ${E.MAX_CAR}, niente vuoto; quello che Helvetica non sa scrivere diventa «?» (anche nell'anteprima) (got «${strano.righe && strano.righe[0].t}»)`);
  check(E.impagina("ROSSI").corpo > E.impagina("ROSSI MARIO 01/02/1950 PROVETTA").corpo && E.impagina("A").corpo <= 28, "il testo si adatta: corto, grande (al più 28 pt); lungo, più piccolo — mai tagliato");
});

console.log(fail ? `\nPONTE-CRIPTO: ${fail} CHECK FALLITI\n` : "\nPONTE-CRIPTO: TUTTO OK\n");
process.exit(fail ? 1 : 0);
