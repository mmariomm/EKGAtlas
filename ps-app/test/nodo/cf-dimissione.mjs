#!/usr/bin/env node
/*
 * L'icona che copia il codice fiscale, sulla pagina di DIMISSIONE (3.98): la sua testata è il riquadro del
 * paziente, lo stesso blocco della pagina del paziente, e lì il pannello mette la stessa icona (iconaCf).
 * Qui, senza browser: la pagina d'esempio esempi-gestionale/dimissione.html ha quella testata (nome, codice
 * fiscale, «x di y») FUORI dal modulo ConclusioneEpisodio; il sorgente monta l'icona sulla dimissione; l'icona e
 * la sua regola di stampa portano data-psassist="cf", e il registratore (registra-pagina.js) le salta.
 * Nel browser (Chromium, sull'esempio: una, copia il codice fiscale, niente invii, niente in stampa, saltata dal
 * registratore, una anche dopo un secondo avvio e un ricarico): test/run.mjs, «codice fiscale nella dimissione».
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const leggi = (f) => readFileSync(join(root, f), "utf8");
const CF = "SMPRSS80A01F205X";   // quello inventato (tools/verifica-esempi.mjs)

console.log("\ncf-dimissione · l'icona del codice fiscale sulla pagina di dimissione");
// ---- la pagina d'esempio
const ES = leggi("esempi-gestionale/dimissione.html");
const td = (/<td align="left" title="(ROSSO|ARANCIONE|GIALLO|VERDE|AZZURRO|BIANCO)">([\s\S]*?)<\/td>/.exec(ES) || []);
check(td[2] && /^<font style="font-size: 150%; font-weight: bolder; ">[^<]+<\/font><br><font style="font-size: 120%; font-weight: bolder; ">([A-Z0-9]{16})<\/font><br><font style="font-size: 140%;[^"]*">[^<]* di [^<]*<\/font>$/.test(td[2]),
  "l'esempio ha la testata del paziente: nome (150%), codice fiscale (120%), «x di y» (140%)");
check(td[2] && td[2].includes(CF), "…col codice fiscale inventato");
const form = ES.indexOf('<form name="ConclusioneEpisodio"'), fine = ES.indexOf("</form>");
check(form > 0 && fine > form && ES.indexOf(td[0]) < form, "la testata sta fuori dal modulo ConclusioneEpisodio");
check(["DIAGNOSI", "DIAGNOSI_1", "DIAGNOSI_1_DESCR", "DIAGNOSI_ID_1", "DIAGNOSI_2", "DIAGNOSI_2_DESCR", "DIAGNOSI_ID_2", "Button_Update"].every((n) => ES.slice(form, fine).includes(`name="${n}"`)),
  "il modulo è quello delle prove di run.mjs (le caselle della diagnosi, Salva)");
check(!/<script\b|https?:\/\//i.test(ES), "niente script né indirizzi esterni");

// ---- il sorgente: chi monta l'icona, e com'è fatta
const AVVIO = leggi("src/core/80-avvio.js"), AREE = leggi("src/core/22-pazienti-aree.js");
const vista = AVVIO.slice(AVVIO.indexOf("function bootVista()"), AVVIO.indexOf("\n  }\n", AVVIO.indexOf("function bootVista()")));
check(/if \(\/\^PsoEpisodioConclusione\/\.test\(param\(location\.href, "MVPG"\) \|\| ""\)\) \{[\s\S]*?iconaCf\(document\);[\s\S]*?\}/.test(vista), "bootVista: sulla pagina di dimissione si monta l'icona (iconaCf)");
const icona = AREE.slice(AREE.indexOf("function iconaCf("), AREE.indexOf("\n  }\n", AREE.indexOf("function iconaCf(")));
check(/r\.querySelector\("\.psassist-cf"\)\) return;/.test(icona), "una sola: se nel riquadro c'è già, niente");
check(/createElement\("span"\)/.test(icona) && !/createElement\("(button|input|a)"\)/.test(icona) && /setAttribute\("data-psassist", "cf"\)/.test(icona), "uno <span> (niente che invii un modulo), con data-psassist=\"cf\"");
check(/copiaTesto\(cf\)/.test(icona) && /e\.preventDefault\(\); e\.stopPropagation\(\)/.test(icona), "copia il codice fiscale trovato, e il clic si ferma lì");
check(/@media print \{ \.psassist-cf \{ display: none !important; \} \}/.test(AREE) && /st\.setAttribute\("data-psassist", "cf"\)/.test(AREE), "in stampa non c'è (la regola è nostra anche lei: data-psassist=\"cf\")");

// ---- il registratore la salta
const REG = leggi("extension/registra-pagina.js");
const NOI = (/const NOI = "([^"]+)"/.exec(REG) || [])[1] || "";
const nostro = new Function("n", `return ${(/const nostro = \(n\) => ([^\n]+)/.exec(REG) || [])[1] || "false"}`);
const el = (attr) => ({ nodeType: 1, id: attr.id || "", getAttribute: (k) => attr[k] ?? null });
check(NOI.split(/,\s*/).includes("[data-psassist='cf']"), "NOI (fuori dall'istantanea) comprende [data-psassist='cf']");
check(nostro(el({ "data-psassist": "cf" })) && nostro(el({ id: "psassist-cf-stampa", "data-psassist": "cf" })) && !nostro(el({ "data-psassist": "altro" })), "nostro(): i cambi dell'icona e della regola di stampa non contano");

console.log(`cf-dimissione: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
