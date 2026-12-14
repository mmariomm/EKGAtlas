#!/usr/bin/env node
/*
 * Il registratore (3.99.4), con l'anonimizzazione VERA (extension/registra-anonimo.js):
 *  · gli errori dell'estensione: ogni identificativo, qualunque sia il nome del campo — «Aggiorna da solo» scrive
 *    `chiesto`, `avuto`, `accesso` — esce rimappato, anche se nessuna pagina registrata lo mostrava; le misure
 *    (tempi, byte, conti) e le ore restano;
 *  · le immagini dentro le pagine (data:image, anche piccole: un QR, un codice a barre, un SVG col testo): mai i loro
 *    byte, al loro posto un'immagine neutra dello stesso tipo.
 * Dati inventati. (npm run test:nodo)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let ko = 0, ok = 0;
const check = (c, m) => { if (c) { ok++; console.log("  ✓ " + m); } else { ko++; console.log("  ✗ " + m); } };
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
await import(join(root, "extension/registra-anonimo.js"));
const { anonimizza } = globalThis.RegistraAnonimo;
const vocabolario = JSON.parse(readFileSync(join(root, "extension/registra-vocabolario.json"), "utf8"));
const G = "https://smarthealth.multimedica.it";
const T = Date.UTC(2026, 11, 14, 10, 0, 0);

console.log("\nregistra-errori (a) · gli errori: ogni identificativo, qualunque sia il nome del campo");
{
  const r = anonimizza({ versione: "9.9.9", inizio: T, fine: T + 60e3, origini: { gestionale: G }, flusso: [], pdf: [], schede: [], clic: [], pagine: [],
    errori: [
      { ts: T - 5000e3, tipo: "aggiorna da solo", versione: "9.9.9", pagina: "PsoEpisodioClinicoAmbulatorio", dati: { motivo: "la pagina letta è di un altro episodio", chiesto: "4471203", avuto: "4471299" } },
      { ts: T - 4000e3, tipo: "identita", versione: "9.9.9", pagina: "", dati: { ts: T - 4000e3, ep: "4471203", accesso: "98765432", da: "aggiorna da solo", motivo: "una scheda di un altro episodio" } },
      { ts: T - 3000e3, tipo: "qualcosa", versione: "9.9.9", pagina: "", dati: { nuovoCampo: 5512, altro: "AB12C34567", durata: 30000, byte: 1508323, ora: "10:30", n: 4, versione: "3.99.4" } },
    ] }, { vocabolario, sfasamento: 30 });
  const testo = r.files["errori.json"] || "", e = JSON.parse(testo || "{}").errori || [];
  check(!/4471203|4471299|98765432|5512|AB12C34567/.test(testo), "nessun numero vero: né «chiesto»/«avuto» (episodi), né «accesso», né un campo dal nome nuovo");
  check(e.length === 3 && String(e[0].dati.chiesto) !== String(e[0].dati.avuto) && String(e[1].dati.ep) === String(e[0].dati.chiesto), `lo stesso episodio, lo stesso numero finto in ogni voce (${e[0].dati.chiesto} · ${e[1].dati.ep})`);
  check(e[2].dati.durata === 30000 && e[2].dati.byte === 1508323 && e[2].dati.ora === "10:30" && e[2].dati.n === 4 && e[2].dati.versione === "3.99.4" && e[1].dati.ts === T - 4000e3,
    "le misure restano: una durata, i byte, un'ora, un conto, la versione, l'istante");
  check(e[0].dati.motivo === "la pagina letta è di un altro episodio" && e[1].dati.da === "aggiorna da solo", "e il testo dell'errore resta intero");
}

console.log("\nregistra-errori (b) · le immagini dentro le pagine: un'immagine neutra dello stesso tipo, mai i byte");
{
  // (un «QR» piccolo inventato: i byte stanno sotto gli 8 KB; un SVG con un codice fiscale scritto dentro)
  const qr = "data:image/png;base64," + Buffer.from("PNG-QR-VRDCRL50C12F205Z-VERDONE-CARLO").toString("base64");
  const svg = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><text>VRDCRL50C12F205Z</text></svg>').toString("base64");
  const gif = "data:image/gif;base64," + Buffer.from("GIF89a-barcode-120595").toString("base64");
  const html = `<!DOCTYPE html><html><head><title>Paziente</title><style>.b{background:url(${gif})}</style></head><body>
    <img src="${qr}" alt=""><img src="${svg}"><div class="b">x</div><a href="${gif}">g</a></body></html>`;
  const r = anonimizza({ versione: "9.9.9", inizio: T, fine: T + 60e3, origini: { gestionale: G }, flusso: [], pdf: [], schede: [], clic: [], errori: [],
    pagine: [{ ts: T + 1000, url: `${G}/sa4pso/restrict/menuPsoEpisodio.do?MVPG=PsoEpisodioClinicoAmbulatorio&EPISODIO_ID=120595`, html, scheda: 1 }] }, { vocabolario, sfasamento: 30 });
  const pag = Object.entries(r.files).filter(([k]) => /^pagine\//.test(k)).map(([, v]) => v).join("\n");
  const b64 = (s) => s.split(",")[1];
  check(pag.length > 0 && ![qr, svg, gif].some((x) => pag.includes(b64(x))), "nessuno dei byte delle immagini (QR, SVG col codice fiscale, codice a barre) esce");
  check(/<img src="data:image\/png;base64,iVBORw0KGgo/.test(pag) && /<img src="data:image\/svg\+xml,/.test(pag) && /url\("data:image\/gif;base64,R0lGOD/.test(pag), "al loro posto un PNG, un SVG, un GIF neutri: lo stesso tipo, la pagina resta com'era");
}

console.log(`\nregistra-errori: ${ok} ✓, ${ko} ✗`);
process.exit(ko ? 1 : 0);
