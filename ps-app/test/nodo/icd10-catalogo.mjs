#!/usr/bin/env node
/*
 * Il catalogo ICD-10-IM e il suo strumento (tools/icd10.py).
 *  1. Lo strumento su due xlsx FINTI minuscoli (voci inventate), costruiti qui: i terminali, il titolo com'era
 *     nella cella, i padri, due ICD-9 in una cella, i segni «dal 2027» / «fino al 2026», le citazioni, e gli
 *     stessi byte due volte. (Serve python3; senza, la parte si salta dicendolo.)
 *  2. Il catalogo VERO committato (extension/icd10/icd10-im.json): solo fatti — 13.554 terminali + 121 «fino al
 *     2026», nessun codice doppio, le citazioni e la licenza; cinque voci a campione uguali alla cella dell'xlsx
 *     ufficiale, se è sul disco (ICD10_ELENCO, ICD10_SPECIALE; se no si salta dicendolo).
 * (npm run test:nodo)
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const APP = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const STRUMENTO = join(APP, "tools/icd10.py");
const py = (args, opts = {}) => spawnSync("python3", ["-I", "-B", ...args], { encoding: "utf8", ...opts });
const conPython = py(["-c", "print(1)"]).status === 0;

console.log("\nicd10-catalogo · lo strumento su due xlsx finti");
if (!conPython) console.log("  (python3 non c'è: parte saltata)");
else {
  const d = mkdtempSync(join(tmpdir(), "icd10-"));
  try {
    // due xlsx minimi (celle in linea), con la forma dei file ufficiali: riga 1 titolo, 2 nota, 3 intestazioni
    const FAI = `
import json, sys, zipfile
def xlsx(path, righe):
    def cella(r, c, v):
        ref = chr(65 + c) + str(r)
        v = (v or '').replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
        return '<c r="%s" t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>' % (ref, v)
    rows = ''.join('<row r="%d">%s</row>' % (i + 1, ''.join(cella(i + 1, c, v) for c, v in enumerate(r) if v is not None)) for i, r in enumerate(righe))
    ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
    with zipfile.ZipFile(path, 'w') as z:
        z.writestr('xl/workbook.xml', '<workbook xmlns="%s" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="F" sheetId="1" r:id="rId1"/></sheets></workbook>' % ns)
        z.writestr('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
        z.writestr('xl/worksheets/sheet1.xml', '<worksheet xmlns="%s"><sheetData>%s</sheetData></worksheet>' % (ns, rows))
a = json.loads(sys.argv[1])
xlsx(a['elenco'], a['righeElenco']); xlsx(a['speciale'], a['righeSpeciale'])
`;
    const V = "01/01/2027 - 31/12/2028";
    const H = ["Identificativo", "Codice", "Titolo ", "Tipo", "Padre", "Dettaglio IM", "Codice Terminale\n0 = no    1 = si ", "Codice Daga", "Codice Asterisco", "Definizioni", "Inclusioni",
      "Esclusioni", "Codici associati", "Note generali", "Suggerimenti", "Modificatori", "Periodo di validità"];
    const r = (id, c, t, tipo, padre, term, inc = "", esc = "") => [id, c, t, tipo, padre, "x", term, "0", "0", "", inc, esc, "", null, null, null, V];
    const righeElenco = [
      ["Elenco sistematico ICD-10-IM, versione 2099 (Prova 1.0 - 1° gennaio 2099)"],
      ['Nota inventata. Va citato? Sì: il presente documento va citato come segue: "Autore inventato, Elenco di prova, versione 2099. Licenza: CC BY-NC-ND 4.0"'],
      H,
      r("1", "XXI", "Capitolo inventato", "chapter", "K00-K99", "0"),
      r("2", "K30-K32", "Blocco inventato", "block", "XXI", "0"),
      r("3", "K30", "Categoria inventata", "cat 3", "K30-K32", "0", "Gomito che cede"),
      r("4", "K30.1", "Sottocategoria inventata", "cat 4", "K30", "0", "Frattura dell’olecrano S.A.I.", "un'esclusione che non deve entrare"),
      r("5", "K30.10", " Rottura di prova, \nchiusa ", "cat 5", "K30.1", "1"),
      r("6", "K30.11", "Rottura di prova, aperta", "cat 5 ", "K30.1", "1"),
      r("7", "K31.0", "Asma di prova misto", "cat 4", "K30-K32", "1", "Combinazione inventata"),
      r("8", "K32.0", "Vecchio terminale inventato", "cat 4", "K30-K32", "0"),
      r("9", "K32.00", "Nuovo terminale inventato", "cat 5", "K32.0", "1"),
      r("10", "W01.0", "Causa esterna inventata", "cat 4", "K30-K32", "1"),
    ];
    const righeSpeciale = [
      ["TABELLA DI TRANSCODIFICA SPECIALE INVENTATA, Versione 2099"],
      ['Nota inventata: va citato come segue: "Autore inventato, Transcodifica di prova, versione 2099. Licenza: CC BY-NC-ND 4.0"'],
      ["Codice Identificativo", "Codice ICD-10-IM, versione 2099", "Titolo ICD-10-IM", "Codice ICD-9-CM", "Titolo ICD-9-CM", "Periodo di validità"],
      ["a", "K30.10", "x", "930.0", "y", V], ["b", "K30.11", "x", "930.1", "y", V], ["c", "K31.0", "x", "493.00;493.10", "y", V], ["d", "K32.00", "x", "410.00", "y", V],
    ];
    const elenco = join(d, "elenco.xlsx"), speciale = join(d, "speciale.xlsx"), gamma = join(d, "gamma.txt");
    const f = py(["-c", FAI, JSON.stringify({ elenco, speciale, righeElenco, righeSpeciale })]);
    if (f.status !== 0) throw new Error(f.stderr);
    writeFileSync(gamma, "K30.10\nK30.11\nK31.0\nK32.0\nK99.9\n");   // K32.0 terminale nella gamma; K99.9 non c'è più
    const gira = (out) => py([STRUMENTO, "--elenco", elenco, "--speciale", speciale, "--gamma-codici", gamma, "--out", out]);
    const g1 = gira(join(d, "a")), g2 = gira(join(d, "b"));
    check(g1.status === 0 && g2.status === 0, `lo strumento gira (${(g1.stdout || g1.stderr).trim()})`);
    const testo = readFileSync(join(d, "a/icd10-im.json"), "utf8");
    check(testo === readFileSync(join(d, "b/icd10-im.json"), "utf8"), "stessi ingressi → stessi byte");
    const cat = JSON.parse(testo);
    const per = Object.fromEntries(cat.voci.map((v) => [v[0], v]));
    check(cat.voci.map((v) => v[0]).join() === "K30.10,K30.11,K31.0,K32.0,K32.00,W01.0", "i terminali, più il vecchio terminale ancora esistente, nell'ordine del file");
    check(per["K30.10"][1] === " Rottura di prova, \nchiusa ", "il titolo com'era nella cella (NBSP, a capo, spazi)");
    check(per["K30.10"][4] === "K30.1" && JSON.stringify(cat.padri) === '{"K30":["Gomito che cede",""],"K30.1":["Frattura dell’olecrano S.A.I.","K30"],"K32.0":["",""]}',
      "i padri (non capitoli né blocchi) con le loro inclusioni, senza esclusioni");
    check(per["K31.0"][2] === "493.00;493.10" && per["K31.0"][3] === "Combinazione inventata", "l'ICD-9 com'è nella cella (due codici), le inclusioni sue");
    check(per["K30.10"][5] === 0 && per["K32.00"][5] === 1 && per["K32.0"][5] === 2 && per["W01.0"][5] === 0 && per["K32.0"][2] === "",
      "i segni: nuovo «dal 2027», vecchio non più terminale «fino al 2026», le cause esterne mai «nuove»");
    check(cat.citazioni.elenco === "Autore inventato, Elenco di prova, versione 2099. Licenza: CC BY-NC-ND 4.0" && /Transcodifica di prova/.test(cat.citazioni.transcodifica)
      && cat.versione === "2099 (Prova 1.0 - 1° gennaio 2099)" && cat.validita === V && cat.passaggio === "2027-01-01" && cat.licenzaUrl.includes("by-nc-nd/4.0"),
      "in testa: versione, validità, le due citazioni esatte, la licenza col suo indirizzo");
    check(/Autore inventato, Elenco di prova/.test(readFileSync(join(d, "a/LICENZA-ICD10-IM.txt"), "utf8")), "accanto, LICENZA-ICD10-IM.txt con le citazioni");
  } catch (e) { check(false, "lo strumento: " + e.message); }
  finally { rmSync(d, { recursive: true, force: true }); }
}

console.log("\nicd10-catalogo · il catalogo vero committato (solo fatti)");
const FILE = join(APP, "extension/icd10/icd10-im.json");
const cat = JSON.parse(readFileSync(FILE, "utf8"));
const conta = (s) => cat.voci.filter((v) => v[5] === s).length;
check(cat.v === 2 && conta(0) + conta(1) === 13554 && conta(2) === 121, `13.554 terminali (${conta(1)} «dal 2027») + 121 «fino al 2026» (got ${conta(0) + conta(1)} + ${conta(2)})`);
check(new Set(cat.voci.map((v) => v[0])).size === cat.voci.length, "nessun codice doppio");
check(cat.voci.every((v) => !v[4] || cat.padri[v[4]]), "ogni padre nominato c'è");
check(/Elenco sistematico ICD-10-IM, versione 2025 \(Delta 1\.0/.test(cat.citazioni.elenco) && /transcodifica speciale/i.test(cat.citazioni.transcodifica)
  && cat.licenza === "CC BY-NC-ND 4.0" && cat.licenzaUrl === "https://creativecommons.org/licenses/by-nc-nd/4.0/", "le due citazioni e la licenza");
check(existsSync(join(APP, "extension/icd10/LICENZA-ICD10-IM.txt")), "accanto, LICENZA-ICD10-IM.txt");
check(cat.voci.find((v) => v[0] === "J45.8")?.[2] === "493.00;493.10", "J45.8: due ICD-9");
const ELENCO = process.env.ICD10_ELENCO || "/root/.claude/uploads/489213ea-3621-581d-ba5b-643886b3ad63/6d9d4e50-ElencoSist_ICD10IM_v2025-Delta1.0.xlsx";
if (!conPython || !existsSync(ELENCO)) console.log("  (l'xlsx ufficiale non è sul disco, o manca python3: il confronto a campione si salta)");
else {
  const CAMPIONE = ["S72.00", "I21.029", "F10.500", "J45.8", "A49.0"];
  const r = py(["-c", `
import json, sys
sys.path.insert(0, sys.argv[1])
from icd10 import righe_xlsx
cod = set(json.loads(sys.argv[3]))
out = {v[1]: [v[2] or '', v[10] or ''] for _, v in righe_xlsx(sys.argv[2])[3:] if len(v) > 10 and v[1] in cod}
print(json.dumps(out, ensure_ascii=False))`, join(APP, "tools"), ELENCO, JSON.stringify(CAMPIONE)]);
  const celle = r.status === 0 ? JSON.parse(r.stdout) : {};
  for (const c of CAMPIONE) {
    const v = cat.voci.find((x) => x[0] === c);
    check(v && celle[c] && v[1] === celle[c][0] && v[3] === celle[c][1], `${c}: titolo e inclusioni uguali alla cella dell'xlsx`);
  }
}

console.log(`\nicd10-catalogo: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
