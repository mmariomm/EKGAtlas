#!/usr/bin/env node
/*
 * Il catalogo ICD-10-IM per la casella «Diagnosi ICD-10…» delle Dimissioni (src/core/78-diagnosi.js).
 *
 * Dai file di una fonte produce il catalogo nel formato che il pannello legge, SENZA toccare i testi (la
 * licenza, CC BY-NC-ND 4.0, vuole i testi alla lettera), e accanto il file della citazione e della licenza:
 *
 *   { v: 1, nome, versione, citazione, licenza, fonte, voci: [[codice, testo, icd9, inclusioni?]] }
 *     (le voci nell'ordine della fonte, cioè per codice; inclusioni: le righe separate da «\n», com'erano)
 *
 *   node tools/icd10.mjs --cercacodici <cartella con dx.json e dxd.json> --versione "Gamma 2.1 - Dicembre 2025" [--out <cartella>]
 *   node tools/icd10.mjs --xlsx <file ufficiale .xlsx> …      (il punto d'ingresso c'è; la lettura no, ancora)
 *
 * --out: di partenza `icd10-catalogo/` (fuori dall'estensione, ignorata da git). Per INCORPORARLO
 * nell'estensione: --out extension/icd10 (il pannello lo cerca in icd10/icd10-im.json, risorsa già
 * dichiarata nel manifest) e togliere la riga `extension/icd10/icd10-im.json` da .gitignore. Lo decide il medico:
 * il repository è pubblico.
 *
 * I file della fonte sono DATI di terzi: si leggono con JSON.parse e basta, non si esegue niente di loro.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const NOME = "ICD-10-IM";
const LICENZA = "CC BY-NC-ND 4.0";
const citazione = (versione) => `Ministero della Salute e Regione Autonoma Friuli Venezia Giulia, ICD-10-IM, Classificazione statistica internazionale delle malattie e dei problemi sanitari correlati - Decima revisione – Modifica italiana${versione ? `, versione ${versione}` : ""}`;

// dx.json: [[codice, testo, icd9]]; dxd.json, alla stessa posizione: 0 (niente) o [[titolo, testo]] — si prende «Inclusioni»
export function daCercacodici(dx, dxd) {
  if (!Array.isArray(dx) || !Array.isArray(dxd) || dx.length !== dxd.length) throw new Error("dx.json e dxd.json: due elenchi della stessa lunghezza");
  const visti = new Set();
  return dx.map((v, i) => {
    if (!Array.isArray(v) || v.length < 2 || !v.slice(0, 3).every((x) => typeof x === "string") || !v[0].trim()) throw new Error(`dx.json, voce ${i}: non è [codice, testo, icd9]`);
    if (visti.has(v[0])) throw new Error(`dx.json: codice ripetuto ${v[0]}`);
    visti.add(v[0]);
    const d = Array.isArray(dxd[i]) ? dxd[i] : [];
    const inc = d.filter((x) => Array.isArray(x) && x[0] === "Inclusioni" && typeof x[1] === "string").map((x) => x[1]).join("\n");
    const voce = [v[0], v[1], typeof v[2] === "string" ? v[2] : ""];
    if (inc) voce.push(inc);
    return voce;
  });
}
export function catalogo(voci, { versione = "", fonte = "" } = {}) {
  return { v: 1, nome: NOME, versione, citazione: citazione(versione), licenza: LICENZA, fonte, voci };
}
export const testoLicenza = (versione) => `${citazione(versione)}.

Licenza: Creative Commons Attribuzione - Non commerciale - Non opere derivate 4.0 Internazionale (${LICENZA})
https://creativecommons.org/licenses/by-nc-nd/4.0/deed.it

I testi delle voci sono riportati alla lettera, senza modifiche. PS Assist li usa solo per cercarli e
copiarne il codice; non sono in vendita né in un prodotto commerciale.
`;

if (import.meta.url === `file://${process.argv[1]}`) {
  const versione = arg("--versione") || "";
  const out = resolve(root, arg("--out") || "icd10-catalogo");
  let voci, fonte;
  if (arg("--cercacodici")) {
    const dir = resolve(arg("--cercacodici"));
    voci = daCercacodici(JSON.parse(readFileSync(join(dir, "dx.json"), "utf8")), JSON.parse(readFileSync(join(dir, "dxd.json"), "utf8")));
    fonte = "copia di lavoro (dx.json, dxd.json) degli elenchi ufficiali";
  } else if (arg("--xlsx")) {
    // TODO (quando ci sarà il file ufficiale): leggere le colonne codice / descrizione / ICD-9-CM / inclusioni
    // dello XLSX e dare le stesse voci di daCercacodici. Senza dipendenze nuove: uno XLSX è uno zip di XML.
    console.error("--xlsx: non ancora. Per ora: --cercacodici <cartella>.");
    process.exit(2);
  } else {
    console.error("uso: node tools/icd10.mjs --cercacodici <cartella> --versione \"…\" [--out <cartella>]");
    process.exit(2);
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "icd10-im.json"), JSON.stringify(catalogo(voci, { versione, fonte })));
  writeFileSync(join(out, "LICENZA-ICD10-IM.txt"), testoLicenza(versione));
  console.log(`${voci.length} voci (${voci.filter((v) => v[3]).length} con inclusioni) → ${join(out, "icd10-im.json")} + LICENZA-ICD10-IM.txt`);
}
