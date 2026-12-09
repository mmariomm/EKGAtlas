#!/usr/bin/env node
/*
 * Un promemoria «… per <paziente>» va a quel paziente (perChi). La funzione è la STESSA nel pannello
 * (src/core/28-note-dafare.js) e sul telefono (public/ponte/app.js): qui si controlla che i due testi
 * siano identici, e come riconosce il paziente. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const qui = dirname(fileURLToPath(import.meta.url));
const pezzo = (f) => {
  const s = readFileSync(f, "utf8"), da = s.indexOf("  // ---- perChi:"), a = s.indexOf("  // ---- fine perChi", da);
  if (da < 0 || a < da) throw new Error("perChi non trovata in " + f);
  return s.slice(da, a);
};
const pc = pezzo(join(qui, "..", "..", "src", "core", "28-note-dafare.js"));
const tel = pezzo(join(qui, "..", "..", "..", "public", "ponte", "app.js"));
console.log("\nperChi: la stessa sul PC e sul telefono");
check(pc === tel, "il testo della funzione è identico nei due file");
const perChi = new Function(`${pc}\nreturn perChi;`)();

const PAZ = [
  { ep: "1", nome: "ROSSI MARIO" }, { ep: "2", nome: "ROSSI GIOVANNI" }, { ep: "3", nome: "BIANCHI ANNA" },
  { ep: "4", nome: "D'ANGELO PAOLO" }, { ep: "5", nome: "DE LUCA ANNA MARIA" }, { ep: "6", nome: "VERDI LUCÌA" },
  { ep: "7", nome: "PERRONE GINO" },
];
const r = (t) => { const x = perChi(t, PAZ); return x ? x.candidati.join(",") : "-"; };
console.log("\nchi è il paziente");
check(r("Richiamare radiologia per Bianchi") === "3", "«… per Bianchi»: basta il cognome");
check(r("ECG di controllo per rossi mario") === "1", "cognome e nome restringono (due Rossi, uno solo Mario)");
check(r("ECG di controllo per Rossi") === "1,2", "due Rossi: tutti e due, si sceglie");
check(r("ECG per ROSSI M.") === "1", "l'iniziale del nome restringe («ROSSI M.»)");
check(r("emocromo per Mario Rossi") === "1", "col nome davanti («Mario Rossi»)");
check(r("Per Bianchi: emocromo alle 14") === "3", "«per» a inizio frase, e parole dopo il nome");
check(r("valutare perfusione Bianchi") === "-", "«per» dentro una parola («perfusione») non conta");
check(r("chiamare Perrone") === "-" && r("chiamare per Perrone") === "7", "«Perrone»: è un nome, non un «per»");
check(r("consulenza per D'Angelo") === "4" && r("consulenza per dangelo") === "4" && r("consulenza per d angelo") === "4", "apostrofi: «D'Angelo» = «dangelo» = «d angelo»");
check(r("rx per De Luca") === "5" && r("rx per Luca") === "-", "cognome composto: «De Luca» sì, «Luca» da solo no");
check(r("prelievo per verdi lucia") === "6", "senza badare agli accenti («LUCÌA»)");
check(r("tropo per Neri") === "-" && r("tropo di controllo") === "-" && r("tropo per") === "-" && r("per le 14 per Neri") === "-", "nessuna corrispondenza, nessun «per», «per» in fondo: niente");
check(r("chiamare per Bianchi per le 14") === "3", "«per le 14» non è nessuno: vale il «per» prima («… per Bianchi per le 14»)");
check(r("chiamare per Rossi mario per le 14") === "1" && r("chiamare per Rossi per le 14") === "1,2", "…anche con due Rossi: la scelta, come senza «per le 14»");
check(r("per le 14 per Bianchi") === "3", "«per le 14 per Bianchi»: l'ultimo «per» è il paziente");
check(r("per Bianchi per Verdi lucia") === "6", "due pazienti nominati: vale l'ultimo che torna");
check(r("ECG per Ros") === "-", "un pezzo di cognome non basta («Ros»)");
check(perChi("ECG per Rossi", [{ ep: "1", nome: "ROSSI MARIO" }, { ep: "1", nome: "ROSSI MARIO" }]).candidati.length === 1, "lo stesso episodio due volte: uno");
check(perChi("ECG per rossi mario", PAZ).chi === "rossi mario", "dice quali parole ha riconosciuto");

// ---- il Da fare in ogni schermata (punto 2): nell'intestazione del PC, dove non c'è quello di un
// paziente né il Da fare del tabellone, l'icona di tutti; sul telefono la striscia sopra le schede
console.log("\nil Da fare in ogni schermata");
const leggi = (...p) => readFileSync(join(qui, ...p), "utf8");
const V45 = leggi("..", "..", "src", "core", "45-panel-viste.js"), V53 = leggi("..", "..", "src", "core", "53-panel-finestra.js"), V49 = leggi("..", "..", "src", "core", "49-panel-dafare.js");
check(/\$\{idp && this\.epDiQuesta\(\) \? `<span class="hdpaz">[^\n]*\n\s*\$\{!\(idp && this\.epDiQuesta\(\)\) && !inStanza && !TABELLONE \? `<span class="hdpaz" id="dftuttiw">\$\{this\.dfTuttiIcona\(\)\}<\/span>`/.test(V45),
  "PC: l'intestazione ha sempre un Da fare — quello del paziente, o (fuori dai Pazienti e dal tabellone) quello di tutti");
check(/#dftuttiw"\)\?\.addEventListener\("click"[^\n]*store\.set\(MODO, "dafare"\); this\.setView\("home"\)/.test(V53) && /const tw = this\.root\.querySelector\("#dftuttiw"\)/.test(V49),
  "PC: un tocco apre Pazienti · Da fare, e l'icona si rifà da sola (promTick)");
const APP = leggi("..", "..", "..", "public", "ponte", "app.js");
const vp = APP.slice(APP.indexOf("  function vistaPaziente()"), APP.indexOf("  function vistaPaziente()") + 2000);
check(/\$\{dfRiga\(p\)\}[^\n]*<div class="seg" role="tablist">/.test(vp) && !/S\.scheda === "[a-z]+" \? dfRiga/.test(vp),
  "telefono: la striscia dei Da fare del paziente sta sopra le schede, in ogni scheda");

console.log(`\ndafare-per: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
