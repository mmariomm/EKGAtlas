#!/usr/bin/env node
/* L'OBI della mappa del PS: da sinistra OBI 1, 2, 3, 4 (src/core/32-pianta.js, STANZA_PS); una stanza salvata
   con l'OBI ancora al contrario come la pianta di prima si raddrizza (obiInOrdine), una disegnata dal medico no.
   Senza browser. (npm run test:nodo) */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "core", "32-pianta.js"), "utf8");
const { STANZA_PS, obiInOrdine } = new Function(SRC.slice(SRC.indexOf("  const PIANTA"), SRC.indexOf("  function migraStanza"))
  + "\nreturn { STANZA_PS, obiInOrdine };")();
const fila = (s) => s.letti.filter((l) => /^obi/.test(l.id)).sort((a, b) => a.c - b.c).map((l) => `${l.nome}@${l.c}`).join(" ");
check(fila(STANZA_PS) === "OBI 1@0 OBI 2@5 OBI 3@10 OBI 4@15", `la pianta di partenza: da sinistra OBI 1, 2, 3, 4 (got: ${fila(STANZA_PS)})`);
check(STANZA_PS.letti.filter((l) => /^obi/.test(l.id)).every((l) => l.r === 0), "l'OBI resta sulla prima riga");
check(obiInOrdine(STANZA_PS) === null, "la pianta di oggi non si tocca");
// la stanza salvata con la pianta di prima (OBI 4 a sinistra), più una sedia aggiunta dal medico e un nome cambiato
const prima = { letti: [{ id: "obi4", c: 0, r: 0, nome: "OBI 4" }, { id: "obi3", c: 5, r: 0, nome: "OBI 3" }, { id: "obi2", c: 10, r: 0, nome: "OBI 2" },
  { id: "obi1", c: 15, r: 0, nome: "OB1" }, { id: "oss1", c: 22, r: 0, nome: "OSS 1" }, { id: "s1", c: 21, r: 9, nome: "Sedia 1", forma: "sedia" }],
  aree: [{ id: "attesa2", c: 0, r: 6, w: 20, h: 5, nome: "Sala attesa 2" }] };
const dopo = obiInOrdine(prima);
check(!!dopo && fila(dopo) === "OB1@0 OBI 2@5 OBI 3@10 OBI 4@15", `salvata al contrario: si raddrizza, i nomi restano (got: ${dopo && fila(dopo)})`);
check(!!dopo && JSON.stringify(dopo.letti.filter((l) => !/^obi/.test(l.id))) === JSON.stringify(prima.letti.filter((l) => !/^obi/.test(l.id)))
  && JSON.stringify(dopo.aree) === JSON.stringify(prima.aree), "il resto della stanza non cambia");
check(obiInOrdine(dopo) === null, "una seconda volta: niente");
const mossa = { ...prima, letti: prima.letti.map((l) => (l.id === "obi2" ? { ...l, r: 12 } : l)) };
check(obiInOrdine(mossa) === null, "un letto dell'OBI spostato dal medico: la sua stanza non si tocca");
check(obiInOrdine({ ...prima, letti: prima.letti.filter((l) => l.id !== "obi3") }) === null && obiInOrdine(null) === null, "ne manca uno, o niente di salvato: niente");
console.log(`\npianta-obi: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
