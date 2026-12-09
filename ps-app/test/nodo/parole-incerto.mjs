#!/usr/bin/env node
/*
 * Le parole dell'incerto e dell'errore sul telefono. Una sola frase per «inviato, il PC non ha risposto in tempo»
 * (nonSo / nonSoParti di public/ponte/app.js, lette dal file e fatte girare), e niente testo tecnico del PC
 * («Errore sul PC: <JavaScript>», «pagina di partenza inattesa», «rifiutato», un messaggio grezzo del PDF) che
 * arrivi com'è: parole, e il perché tecnico solo al Registro. Senza browser. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const ps = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const leggi = (f) => readFileSync(join(ps, f), "utf8");
const APP = leggi("../public/ponte/app.js"), P75 = leggi("src/core/75-ponte.js"), BG = leggi("extension/bg.js"), P70 = leggi("src/core/70-stampa.js");
const pezzo = (da, a) => { const i = APP.indexOf(da), j = APP.indexOf(a, i + 1); if (i < 0 || j < 0) throw new Error("non trovato: " + da); return APP.slice(i, j); };
const { nonSo, nonSoParti } = new Function(pezzo("  const nonSoParti", "  // «Stampa sul PC» sulla carta") + "\nreturn { nonSo, nonSoParti };")();

// ---- (a) una frase sola
check(nonSo("l'ordine") === "Non so se l'ordine è andato a buon fine: il PC non ha risposto. Guardalo sul PC prima di rifarlo.", "maschile: la frase del medico, parola per parola");
check(nonSo("la ristampa", true) === "Non so se la ristampa è andata a buon fine: il PC non ha risposto. Guardala sul PC prima di rifarla.", "femminile: andata / Guardala / rifarla");
check(nonSo("lo spostamento") === "Non so se lo spostamento è andato a buon fine: il PC non ha risposto. Guardalo sul PC prima di rifarlo.", "lo spostamento");
const x = nonSoParti("l'etichetta", true);
check(x.titolo === "Non so se l'etichetta è andata a buon fine" && x.testo === "il PC non ha risposto. Guardala sul PC prima di rifarla.", "una carta con titolo e testo: la stessa frase, divisa ai due punti");
for (const vecchia of ["Incerto", "il PC non ha ancora risposto", "Aspetto il PC", "aspetto il PC", "è appena risponde", "non so se è stampat", "Non so se è stampat", "è partita: guarda", "è partito: controlla", "guarda la stampante prima"])
  check(!APP.includes(vecchia), `app.js: niente più «${vecchia}»`);
check(/nonSo\("lo spostamento"\)/.test(APP) && /nonSo\("l'accettazione", true\)/.test(APP) && /nonSo\("la terapia", true\)/.test(APP) && /nonSo\("l'ordine"\)/.test(APP), "ordine, terapia, accettazione, spostamento: tutti dalla stessa frase");

// (3.96.4) il cambio di PC con una scrittura in volo: una frase sola, del medico — niente «incerto», niente tecnico
const cambioNo = (/const CAMBIO_NO = "([^"]*)";/.exec(APP) || [])[1];
check(cambioNo === "Finisce l'invio in corso, poi puoi cambiare PC" && !/incert|errore|rq|scrittura|sessione/i.test(cambioNo) && /avviso\(CAMBIO_NO, "warn"\)/.test(APP),
  `il cambio di PC con un invio in corso: «${cambioNo}» (un avviso, non un errore)`);

// ---- (b) il tecnico non arriva al telefono
check(!P75.includes("Errore sul PC"), "75-ponte.js: niente «Errore sul PC: <messaggio>» al telefono");
// (un'eccezione a metà di un comando: non si sa a che punto era — mai «Niente inviato», che resta ai rifiuti certi)
check(/PONTE_ERRORE = "Il PC ha avuto un errore\. Guarda sul PC com'è andata prima di rifarlo; se continua, ricarica la pagina del gestionale sul PC\."/.test(P75)
  && /reply\(\{ ok: false, errore: PONTE_ERRORE \}\)/.test(P75) && !/reply\(\{ ok: false, errore: PONTE_NIENTE \}\)/.test(P75), "75-ponte.js: l'eccezione non dice «Niente inviato»: dice di guardare sul PC com'è andata");
check(nonSo("la ristampa", true, true) === "Non so se la ristampa è andata a buon fine: il PC non ha risposto. Guarda la stampante prima di rifarla.", "una stampa: dove guardare è la stampante");
check(/PANNELLO && PANNELLO\.log\(`\$\{now\(\)\}  iPhone · errore \(\$\{m\.cmd\}\): \$\{e\?\.head \|\| e\?\.message \|\| e\}`\)/.test(P75), "75-ponte.js: il messaggio tecnico va nel Registro del PC");
check(!P75.includes('? r.why || "rifiutato"') && /registro: `ordine non partito: \$\{r\.tecnico \|\| r\.why \|\| "rifiutato"\}`/.test(P75), "75-ponte.js: «rifiutato» solo nel Registro");
check(P75.includes("Non so se l'ordine è andato a buon fine: il PC non ha risposto. Guardalo sul PC prima di rifarlo.") && P75.includes("Non so se la stampa è andata a buon fine: il PC non ha risposto. Guarda la stampante prima di rifarla."), "75-ponte.js: gli incerti con la stessa frase (l'ordine senza risposta, la stampa)");
check(!BG.includes('why: "pagina di partenza inattesa"') && BG.includes('tecnico: "pagina di partenza inattesa"'), "bg.js: «pagina di partenza inattesa» è `tecnico`, non `why`");
check(!/why: "la scheda di sottofondo non si apre: "/.test(BG) && /tecnico: "la scheda di sottofondo non si apre: "/.test(BG), "bg.js: il messaggio grezzo della scheda di sottofondo è `tecnico`");
check((BG.match(/why: "Niente inviato: il PC ha avuto un errore\. Riprova; se continua, ricarica la pagina del gestionale sul PC\."/g) || []).length === 2, "bg.js: tutte e due le risposte dicono «Niente inviato…»");
check(/ok: false, why: "Niente inviato: il PC ha avuto un errore[^"]*", tecnico: String\(e\?\.head \|\| e\?\.message \|\| e\)/.test(P70) && /pdf\.tecnico \|\| pdf\.why/.test(BG), "70-stampa.js: il PDF non letto dice «Niente inviato…»; il tecnico va al giornale errori di bg.js");
check(/r\.tecnico \|\| r\.why/.test(leggi("src/core/44-panel-ordine.js")), "44-panel-ordine.js: il Registro della pagina continua a dire il perché tecnico");

console.log(`\nparole-incerto: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
