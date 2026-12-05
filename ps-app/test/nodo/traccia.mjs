#!/usr/bin/env node
/*
 * La traccia di un giro della ricetta SISS e della terapia (extension/traccia.js, traccia-sw.js):
 * il medico la manda al posto di una registrazione per dire DOVE si rompe un giro. Qui, senza
 * browser:
 *  - le funzioni pure: una riga per passo, l'ora; codici fiscali, date, email e le parole del nome
 *    del paziente → segnaposto; un testo libero solo come lunghezza; i numeri lunghi via dagli
 *    identificativi (un episodio nel nome di una tabella) ma i codici dei farmaci restano; i tetti
 *    di righe e di byte (si toglie il mezzo: l'inizio e la fine restano);
 *  - il service worker VERO (traccia-sw.js in una vm, chrome-finto.mjs): un giro comincia, prende
 *    i passi del suo id e non quelli di un altro, l'esito apre il «dopo» sulla scheda del SISS, la
 *    scheda giusta lo sa (tracciaQui), e chiusa la traccia va nelle Registrazioni (uno zip
 *    automatico «Ricetta: …» con testi/traccia-ricetta.txt, o dentro l'incidente che aspetta) e
 *    nella copia; senza mai il nome né il codice fiscale. (npm run test:nodo)
 */
import vm from "node:vm";
import { discoNuovo, swNuovo, leggi, giri } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };

const NOME = "ROSSI MARIO", CF = "RSSMRA58E17Z999Y";
const ctx = vm.createContext({});
vm.runInContext(leggi("extension/traccia.js"), ctx, { filename: "traccia.js" });
const P = ctx.PsaTraccia;

console.log("\nLa traccia: le funzioni pure");
{
  const nomi = P.nomiDa("Rossi Mário", CF);
  check(nomi.includes("ROSSI") && nomi.includes("MARIO") && nomi.includes(CF), `le parole del nome (senza accenti) e il codice fiscale (${nomi.join(", ")})`);
  const t = P.pulisci(`ROSSI Mario, nato il 17/05/1958, ${CF}, mario.rossi@posta.it: AUGMENTIN*OS 039785098`, nomi);
  check(!/ROSSI|Mario|17\/05|RSSMRA|posta\.it/i.test(t) && /«paziente»/.test(t) && /«CF»/.test(t) && /«data»/.test(t) && /«email»/.test(t),
    `nome, data, codice fiscale, email → segnaposto («${t}»)`);
  check(/AUGMENTIN\*OS 039785098/.test(t), "il farmaco e il suo codice AIC restano");
  check(P.pulisci("x".repeat(500)).length <= 121, "un testo lungo si accorcia");
  check(P.lunghezza("faringotonsillite acuta") === "«23 car.»" && P.valore("dolore toracico da 3 giorni", false) === "«27 car.»" && P.valore("1 cp ogni 8 ore", true) === "«1 cp ogni 8 ore»",
    "un testo libero solo come lunghezza; un campo di posologia col suo valore");
  check(P.ident("TerapiaTable700001") === "TerapiaTable#" && P.ident("QUANTITA_3") === "QUANTITA_3", "gli identificativi perdono i numeri lunghi (un episodio), non i loro numeri corti");
  const d = P.descrivi({ tag: "INPUT", type: "text", name: "QUANTITA_3", id: "", fc: "", etich: "Quantità" });
  check(d === "input[text] name=QUANTITA_3 «Quantità»", `un campo descritto senza il valore (${d})`);
  const p = P.passo("tendina", `scritto «augmentin»: per ${NOME}`, { voci: Array.from({ length: 40 }, (_, i) => `0397850${String(i).padStart(2, "0")} - AUGMENTIN`), ok: true, n: 3 }, P.nomiDa(NOME, CF), 1000);
  check(p.fase === "tendina" && !/ROSSI|MARIO/.test(p.testo) && /voci=\[40\] 039785000 - AUGMENTIN/.test(p.dati) && /…altre 10/.test(p.dati) && /ok=sì · n=3/.test(p.dati),
    `un passo: i dati in una riga, al più 30 voci (${p.dati.slice(0, 60)}… ${p.dati.slice(-30)})`);
  const r = P.rinormalizza({ ts: 5, fase: "x y", testo: `scrivo ${CF} il 01/02/2000`, dati: `cf=${CF}` });
  check(!/RSSMRA|01\/02/.test(r.testo + r.dati), "un passo da un messaggio si ripulisce di nuovo (CF, date)");

  // i tetti: le righe e i byte; si toglie il mezzo
  const t2 = P.nuova("ricetta", "ric-1", 0);
  P.aggiungi(t2, Array.from({ length: 1200 }, (_, i) => ({ ts: i, fase: "passo", testo: `passo ${i}`, dati: "" })));
  check(t2.passi.length === P.RIGHE_MAX && t2.tolte === 1200 - P.RIGHE_MAX && t2.passi[0].testo === "passo 0" && t2.passi[P.TESTA - 1].testo === `passo ${P.TESTA - 1}` && t2.passi.at(-1).testo === "passo 1199",
    `al più ${P.RIGHE_MAX} righe: le prime ${P.TESTA} e le ultime restano (${t2.passi.length}, ${t2.tolte} tolte)`);
  const t3 = P.nuova("terapia", "ter-1", 0);
  P.aggiungi(t3, Array.from({ length: 400 }, (_, i) => ({ ts: i, fase: "riga", testo: "t", dati: "x".repeat(2000) })));
  const testo3 = P.testo(t3, "9.9.9");
  check(t3.byte <= P.BYTE_MAX && t3.tolte > 0 && Buffer.byteLength(testo3) < P.BYTE_MAX + 10e3, `e al più ${P.BYTE_MAX / 1024} KB (${Math.round(t3.byte / 1024)} KB, ${t3.tolte} tolte)`);
  check(/passi nel mezzo tolti/.test(testo3), "e il testo lo dice");

  const t4 = P.nuova("ricetta", "ric-2", Date.UTC(2026, 11, 5, 9, 30));
  P.aggiungi(t4, [P.passo("tocco", "il medico tocca «Prepara nel SISS»", null, [], t4.t0), P.passo("scrivo", "Quantità", { voluto: 2, riletto: "2" }, [], t4.t0 + 1234)]);
  t4.esito = "anteprima"; t4.frase = "Ricetta pronta in Anteprima nel SISS";
  const righe = P.testo(t4, "3.94.5").trim().split("\n");
  check(/^PS Assist 3\.94\.5 · traccia della ricetta SISS/.test(righe[0]) && /esito: anteprima · frase mostrata: «Ricetta pronta/.test(righe[2]),
    "l'intestazione: versione, tipo, esito e la frase mostrata");
  check(righe.length === 7 && /^\d\d:\d\d:\d\d\.\d{3}\s+\+0\.000s\s+tocco\s+il medico tocca/.test(righe[5]) && /\+1\.234s\s+scrivo\s+Quantità\s+· voluto=2 · riletto=2$/.test(righe[6]),
    `una riga per passo, l'ora al millesimo e i secondi dall'inizio (${righe[6]})`);
}

// ---------------------------------------------------------------- il service worker
console.log("\nLa traccia nel service worker: il giro, il «dopo», le Registrazioni");
{
  const ascolta = [], rimosse = [], salvati = [], accodati = [];
  const SISS = "https://operatorisiss.servizirl.it/prescrittivoRegionale/pages/prescription/editing";
  const GEST = "https://smarthealth.multimedica.it/sa4pso/restrict/menuPsoEpisodio.do";
  const disco = discoNuovo();
  const sw = swNuovo(disco, {
    chrome: () => ({
      runtime: { getManifest: () => ({ version: "3.94.5" }), onMessage: { addListener: (f) => ascolta.push(f) } },
      tabs: { onRemoved: { addListener: (f) => rimosse.push(f) } },
      alarms: { create() {}, clear: async () => true, onAlarm: { addListener() {} } },
    }),
    globali: () => ({
      sulGestionale: (u) => String(u).startsWith("https://smarthealth.multimedica.it/"),
      dalPrescrittivo: (u) => String(u).startsWith("https://operatorisiss.servizirl.it/prescrittivoRegionale/"),
      regSalvaOra: async (o) => { salvati.push(o); return {}; }, regPronto: Promise.resolve(), regAttiva: () => false, regAuto: true,
      regAccoda: (k, x) => accodati.push([k, x]), regInFila: (fn) => fn(), regOrigini: () => ({}), REG_INC: "registra.incidente", REG_SC: "scorre", REG_FINESTRA: 180e3,
      segnaErrore() {}, corto: (s, n) => String(s).slice(0, n),
    }),
  });
  sw.carica("extension/traccia.js").carica("extension/traccia-sw.js");
  const manda = (msg, url, tabId) => new Promise((res) => { let r; for (const f of ascolta) r = f(msg, { tab: { id: tabId }, url }, res) || r; if (!r) res(undefined); });
  const aspetta = async () => { await giri(30); await sw.ev("tracciaFila"); await giri(30); };
  const nomi = P.nomiDa(NOME, CF);

  await sw.ev(`tracciaInizia("ricetta", "ric-a", 3, [PsaTraccia.passo("tocco", "il medico tocca «Prepara nel SISS»")])`);
  await sw.ev(`tracciaSw("ricetta", "ric-a", "scheda", "cerco una scheda", { schede: 1 })`);
  await aspetta();
  // un giro che comincia da una pagina: il tocco è di un attimo prima che arrivi al service worker (+0.000s, non «+-0.012s»)
  await manda({ t: "tracciaInizia", tipo: "terapia", id: "ter-0", passi: [P.passo("tocco", "il medico tocca «Prepara nel gestionale»", null, [], Date.now() - 40)] }, GEST, 5);
  await aspetta();
  check(/\+0\.000s\s+tocco\s/.test(await sw.ev(`tracceLeggi().then((o) => PsaTraccia.testo(o.terapia))`)), "il tocco arrivato dalla pagina è l'inizio del giro (+0.000s)");
  await sw.ev(`tracciaChiudi("terapia", "prova")`);
  await aspetta();
  // dalla scheda del SISS: passi già puliti là (con il nome che quella scheda conosce)
  await manda({ t: "tracciaPassi", tipo: "ricetta", id: "ric-a", passi: [P.passo("identifica", `intestazione di ${NOME} (${CF})`, { cf: "uguale" }, nomi)] }, SISS, 7);
  // un altro giro, e un mittente che non è il SISS: non entrano
  await manda({ t: "tracciaPassi", tipo: "ricetta", id: "ric-b", passi: [P.passo("altro", "di un altro giro")] }, SISS, 7);
  await manda({ t: "tracciaPassi", tipo: "ricetta", id: "ric-a", passi: [P.passo("altro", "da una pagina qualunque")] }, "https://esempio.it/", 9);
  await aspetta();
  let t = (disco.session["tracce.v1"] || {}).ricetta;
  check(t && t.id === "ric-a" && t.passi.length === 3 && t.stato === "giro", `il giro: i passi del suo id, dal service worker e dalla scheda del SISS (${t && t.passi.map((p) => p.fase).join(", ")})`);
  check(!JSON.stringify(t).includes("ROSSI") && !JSON.stringify(t).includes(CF), "e nella memoria niente nome né codice fiscale");
  // l'esito: il «dopo» sulla scheda del SISS
  await sw.ev(`tracciaFine("ricetta", "ric-a", { esito: "anteprima", frase: "Ricetta pronta in Anteprima nel SISS: controlla e premi tu Registra", scheda: 7 })`);
  await aspetta();
  t = disco.session["tracce.v1"].ricetta;
  check(t.stato === "dopo" && t.scheda === 7 && t.fino > Date.now() + 60e3 && t.passi.some((p) => p.fase === "esito"), "l'esito: comincia il «dopo» sulla scheda del SISS, per qualche minuto");
  const qui = await manda({ t: "tracciaQui", tipo: "ricetta" }, SISS, 7), altrove = await manda({ t: "tracciaQui", tipo: "ricetta" }, SISS, 8);
  check(qui && qui.ok && qui.id === "ric-a" && qui.stato === "dopo" && altrove && !altrove.ok, "la scheda del giro lo sa (tracciaQui), un'altra scheda no");
  await manda({ t: "tracciaPassi", tipo: "ricetta", id: "ric-a", passi: [P.passo("medico", "clic: button «Registra»")] }, SISS, 7);
  const copiaAperta = await manda({ t: "tracciaTesto", tipo: "ricetta" }, GEST, 3);
  check(copiaAperta && copiaAperta.ok && copiaAperta.aperta && /button «Registra»/.test(copiaAperta.testo), "⧉ Copia il resoconto: la traccia ancora aperta, col «dopo» fin qui");
  check(!(await manda({ t: "tracciaTesto", tipo: "ricetta" }, SISS, 7)).ok, "…solo dal gestionale");
  // chiusa: nella copia e in uno zip automatico
  sw.ev("TRACCIA_DOPO = 0");
  await sw.ev(`(() => { const o = null; return tracciaInFila(async () => { const o = await tracceLeggi(); o.ricetta.fino = Date.now() - 1; await tracceScrivi(o); }); })()`);
  await sw.ev("tracciaControlla()");
  await aspetta();
  const ult = (disco.session["tracce.ultime"] || {}).ricetta;
  check(!(disco.session["tracce.v1"] || {}).ricetta && ult && /esito: anteprima/.test(ult.testo) && /chiusa .*5 minuti dopo il giro|chiusa .*minuti dopo il giro/.test(ult.testo),
    "finiti i minuti del «dopo» la traccia si chiude, e resta l'ultima per la copia");
  const z = salvati.at(-1);
  check(z && z.motivo === "auto" && /^Ricetta: anteprima · traccia del giro$/.test(z.errore) && z.testi.length === 1 && z.testi[0].nome === "traccia-ricetta.txt",
    `uno zip automatico «${z && z.errore}» con testi/traccia-ricetta.txt`);
  check(!/ROSSI|MARIO|RSSMRA/.test(z.testi[0].testo) && /intestazione di «paziente» «paziente» \(«CF»\)/.test(z.testi[0].testo) && z.testi[0].testo.split("\n").filter((l) => /^\d\d:\d\d/.test(l)).length >= 6,
    "il testo: una riga per passo, e mai il nome né il codice fiscale");
  console.log(z.testi[0].testo.split("\n").map((l) => "      " + l).join("\n"));

  // un incidente che aspetta il suo zip: la traccia della terapia va lì (un incidente, uno zip)
  disco.session["registra.incidente"] = { ts: Date.now() - 1000, motivi: ["Terapia: errore"] };
  const n0 = salvati.length;
  await manda({ t: "tracciaInizia", tipo: "terapia", id: "ter-x", passi: [P.passo("tocco", "il medico tocca «Prepara nel gestionale»")] }, GEST, 4);
  await manda({ t: "tracciaInizia", tipo: "terapia", id: "ter-x", passi: [P.passo("tocco", "di nuovo")] }, SISS, 4);   // (dal SISS no)
  await manda({ t: "tracciaFine", tipo: "terapia", id: "ter-x", esito: "fermo", frase: "fermato su PARACETAMOLO: la tendina dei farmaci non risponde." }, GEST, 4);
  await aspetta();
  check((disco.session["tracce.v1"] || {}).terapia?.stato === "dopo", "la terapia: il giro dal gestionale, il «dopo» sulla stessa scheda");
  for (const f of rimosse) f(4);   // la scheda si chiude: la traccia si chiude adesso
  await aspetta(); await aspetta();
  const inc = disco.session["registra.incidente"];
  check(!(disco.session["tracce.v1"] || {}).terapia && salvati.length === n0 && inc.tracce?.length === 1 && inc.tracce[0].nome === "traccia-terapia.txt" && /scheda chiusa/.test(inc.tracce[0].testo),
    "scheda chiusa: la traccia si chiude, e va nell'incidente che aspetta (nessuno zip in più)");
  check((await sw.ev("tracceAperte()")).length === 0, "e nessuna traccia resta aperta (registra.js non aspetta più)");
}

console.log(`\ntraccia: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
