#!/usr/bin/env node
/*
 * (3.99.3) extension/content.js è quello di src/core? Fra un rilascio e l'altro i commit di lavoro non portano la build
 * (è la regola: la rifà il rilascio), quindi qui non si chiede che sia identica — quello lo fa `npm run verifica-build`
 * al rilascio, che rifà la build e fallisce se quella committata è diversa. Qui le due cose che non possono aspettare:
 *  - content.js, il manifest e src/core dicono la STESSA versione (un rilascio con la build vecchia si vede subito);
 *  - se il manifest della Stampa Infermeria (tools/lettura.mjs) mette content.js nel gestionale, quel content.js
 *    dev'essere uno che conosce la build Infermeria (bootInfermeria): mai una build intera vecchia iniettata lì.
 * Fra un rilascio e l'altro (la versione di src/core già più avanti di content.js) la prova lo dice e salta.
 * (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { manifestLettura } from "../../tools/lettura.mjs";
import { leggiCore } from "../../tools/frammenti.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const content = readFileSync(join(root, "extension/content.js"), "utf8");
const manifest = JSON.parse(readFileSync(join(root, "extension/manifest.json"), "utf8"));
const core = leggiCore(root);
const vC = /const VERSION = "([^"]+)"/.exec(content)?.[1], vS = /const VERSION = "([^"]+)"/.exec(core)?.[1];
console.log("\nbuild-allineata: extension/content.js e src/core");
check(vS === manifest.version, `src/core e il manifest: la stessa versione (${vS}, ${manifest.version})`);
if (vC !== vS) console.log(`  (content.js è della ${vC}, src/core della ${vS}: fra un rilascio e l'altro — la rifà il rilascio, e verifica-build la controlla)`);
else {
  check(true, `content.js della stessa versione (${vC})`);
  const inf = manifestLettura(manifest);
  const inietta = (inf.content_scripts || []).some((c) => (c.js || []).includes("content.js"));
  check(!inietta || /function bootInfermeria\(\)/.test(content) && /const INFERMERIA = /.test(content),
    "la Stampa Infermeria inietta content.js nel gestionale: è un content.js che conosce la build Infermeria (bootInfermeria)");
}
console.log(`\nbuild-allineata: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
