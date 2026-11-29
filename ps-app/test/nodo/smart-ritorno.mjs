#!/usr/bin/env node
/*
 * Chi torna in PS entro 24 ore non è l'episodio di ieri. Il difetto: dimesso alle 22:00
 * (archiviato da qui, o a mano), di nuovo nella lista smart alle 10:00 — applicaSmart lo
 * riconosceva per nome e nascita e riportava fra i vivi l'episodio vecchio, con i suoi
 * «Lab ✓ ECG ✓» e il suo Da fare (archiviato a mano: non compariva affatto). Ora: la riga
 * con l'ingresso DOPO l'archiviazione è un paziente nuovo (una voce smart sua); la stessa
 * permanenza (ingresso prima, o ingresso che non si legge) resta come sempre.
 * Senza browser: applicaSmart VERA (src/core/24-segue-gestionale.js). (npm run test:nodo)
 */
import { leggi } from "./chrome-finto.mjs";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };

const SRC = leggi("src/core/24-segue-gestionale.js");
const pezzo = (testa) => {
  const da = SRC.indexOf(testa), a = SRC.indexOf("\n  }\n", da) + 4;
  if (da < 0 || a < da) throw new Error(`${testa.trim()} non trovata`);
  return SRC.slice(da, a);
};
const codice = pezzo("  function chiaveSmart(") + pezzo("  function fondiSmart(") + pezzo("  function applicaSmart(");

function giro(pazienti) {
  const mem = new Map([["patients.v1", JSON.parse(JSON.stringify(pazienti))], ["aree", { membri: {}, viste: {} }], ["posti", {}], ["dafare.v1", {}]]);
  const appoggi = {
    store: { get: (k, f) => (mem.has(k) ? mem.get(k) : f), set: (k, v) => { mem.set(k, v); return true; } },
    PATIENTS_TTL: 24 * 3600e3, PATIENTS_MAX: 150, AREE: "aree", TRIAGE_COLORI: ["Rosso", "Giallo", "Verde"],
    vistoTs: (p) => Math.max(p?.ts || 0, p?.lista || 0), areeLeggi: () => mem.get("aree"),
    normNome: (t) => String(t || "").toUpperCase().trim(), chiaveArea: (t) => String(t || "").toLowerCase(),
    spazi: (t) => String(t || "").trim(), rigaDi: () => ({}), dimettiUsciti: () => [],
    TUTTI_I_POSTI: () => ["posti"], PROM: "dafare.v1",
  };
  const [applica, fondi] = new Function(...Object.keys(appoggi), codice + "\nreturn [applicaSmart, fondiSmart];")(...Object.values(appoggi));
  return { applica, fondi, mem, lista: () => mem.get("patients.v1") };
}

const ora = Date.now(), H = 3600e3;
const ieri = { ep: "EP-IERI", name: "ROSSI MARIO", nato: "n1", url: "u-ieri", ts: ora - 14 * H, lista: ora - 12 * H };
const riga = (arrivo) => ({ nome: "ROSSI MARIO", nato: "n1", area: "Alta", triage: "Giallo", ...(arrivo != null ? { arrivo } : {}) });

console.log("\napplicaSmart: chi torna è un paziente nuovo, non l'episodio di ieri");
check(codice.includes("function applicaSmart(") && codice.includes("function chiaveSmart("), "in 24-segue-gestionale.js: applicaSmart e chiaveSmart");
for (const [come, arch] of [["archiviato da qui", { arch: true, archTs: ora - 12 * H, archAuto: ora - 12 * H }], ["archiviato a mano", { arch: true, archTs: ora - 12 * H }]]) {
  const g = giro([{ ...ieri, ...arch }]);
  const r = g.applica([riga(ora - 1 * H)], false);
  const l = g.lista(), vecchio = l.find((p) => p.ep === "EP-IERI"), nuovo = l.find((p) => p.ep !== "EP-IERI");
  check(vecchio.arch && !!nuovo && nuovo.smart && !nuovo.url && r.nuovi === 1,
    `${come}, di nuovo in lista un'ora fa: quello di ieri resta archiviato, e c'è una voce nuova (${JSON.stringify(l.map((p) => [p.ep, !!p.arch]))})`);
  // il giro dopo: si riconosce la voce nuova, non se ne fa un'altra, e ieri resta dov'è
  const g2 = giro(l);
  g2.applica([riga(ora - 1 * H)], false);
  check(g2.lista().length === 2 && g2.lista().find((p) => p.ep === "EP-IERI").arch, `${come}, giro dopo: sempre due voci, ieri archiviato`);
}
{
  const g = giro([{ ...ieri, arch: true, archTs: ora - 12 * H, archAuto: ora - 12 * H }]);
  g.applica([riga(ora - 20 * H)], false);
  const l = g.lista();
  check(l.length === 1 && !l[0].arch, "la stessa permanenza (ingresso prima dell'uscita decisa da qui): di nuovo fra i vivi, come sempre");
}
{
  const g = giro([{ ...ieri, arch: true, archTs: ora - 12 * H, archAuto: ora - 12 * H }]);
  g.applica([riga(null)], false);
  const l = g.lista();
  check(l.length === 1 && !l[0].arch, "senza l'ora d'ingresso: come sempre (si riporta)");
}
{
  // tornato (voce smart nuova, col letto e il Da fare di oggi); il medico apre la pagina dell'episodio di ieri
  // (rememberPatient → fondiSmart con l'episodio di ieri): la voce di oggi non passa a ieri
  const g = giro([{ ...ieri, arch: true, archTs: ora - 12 * H, archAuto: ora - 12 * H }]);
  g.applica([riga(ora - 1 * H)], false);
  const oggi = g.lista().find((p) => p.ep !== "EP-IERI");
  g.mem.set("posti", { [oggi.ep]: { tipo: "letto", id: "L3" } });
  g.mem.set("dafare.v1", { [oggi.ep]: [{ id: "x", testo: "emocromo" }] });
  const tutti = g.lista();
  const s = g.fondi(tutti, "EP-IERI", "ROSSI MARIO", "n1");
  check(!s && tutti.some((p) => p.ep === oggi.ep) && g.mem.get("posti")[oggi.ep] && !g.mem.get("posti")["EP-IERI"] && g.mem.get("dafare.v1")[oggi.ep],
    `aperto l'episodio di ieri: la voce di oggi resta sua, col suo letto e il suo Da fare (${JSON.stringify({ posti: g.mem.get("posti"), eps: tutti.map((p) => p.ep) })})`);
}

console.log(`\n${ko ? "SMART-RITORNO: " + ko + " NON VANNO" : "SMART-RITORNO: TUTTO OK"} (${ok} controlli)`);
process.exit(ko ? 1 : 0);
