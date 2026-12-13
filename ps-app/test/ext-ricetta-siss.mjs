#!/usr/bin/env node
/*
 * «Apri SISS prescrizioni» (3.98) con l'estensione VERA: dalle Dimissioni del
 * pannello sulla pagina del paziente fino al paziente aperto nel Prescrittivo
 * Regionale, e lì si ferma: la ricetta la fa il medico (niente più ricerca dei
 * farmaci, preferiti o compilazione da parte nostra).
 * Il SISS è finto, costruito qui sulla forma delle istantanee anonimizzate di
 * una registrazione vera (un'app Angular a viste: dashboard → «Nuova
 * Prescrizione» → identificazione → compilazione con la ricerca a tendina →
 * Anteprima con «STATO: BOZZA», Salva, Registra, STAMPA RE). Conta ogni clic
 * su Registra, Salva, Stampa, Cancella e Anteprima: da noi, zero. Tutto inventato;
 * i nomi del SISS li risolve Chromium su un piccolo server HTTPS qui
 * (--host-resolver-rules), il gestionale è il simulatore di sempre.
 *   node test/ext-ricetta-siss.mjs
 */
import { chromium } from "playwright";
import { createMock } from "./sa4pso-mock.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { rmSync, existsSync, statSync, mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import https from "node:https";

// (mai la rete vera: nessun proxy, ogni nome risolto in locale — il gestionale finto passa dalle route di Playwright)
const RETE_CHIUSA = ["--proxy-server=direct://", "--host-resolver-rules=MAP * 127.0.0.1"];
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const EXT = join(root, "extension");
const PROFILE = join("/tmp", "psa-ricetta-" + process.pid);
const OUT = join("/tmp", "psa-ricetta-cert-" + process.pid);
const FOTO = process.env.PSA_FOTO || "";   // una cartella: lì le fotografie del pannello e del SISS
mkdirSync(OUT, { recursive: true });
function chromiumPath() {
  for (const p of ["/opt/pw-browsers/chromium-1194/chrome-linux/chrome", "/opt/pw-browsers/chromium"]) {
    if (existsSync(p) && statSync(p).isFile()) return p;
  }
  return undefined;
}
let fail = 0;
const check = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const sospendi = (ms) => new Promise((res) => setTimeout(res, ms));
async function finche(fn, timeout = 30000) {
  for (const t0 = Date.now(); Date.now() - t0 < timeout; await sospendi(200)) if (await fn().catch(() => false)) return true;
  return false;
}
console.log("Apri SISS prescrizioni: dalle Dimissioni al paziente aperto nel Prescrittivo");

// ------------------------------------------------------ i dati (inventati)
const PZ = { cog: "ROSSI", nom: "MARIO", cf: "RSSMRA58E17Z999Y", nato: "17/05/1958", tessera: "000TS058" };
const ALTRO = { cog: "VERDI", nom: "GINO", cf: "VRDGNI40A01Z999K", nato: "01/01/1940", tessera: "000TS040" };
const MENU = "dcss.cgi.crs.lombardia.it", PR = "operatorisiss.servizirl.it";
const AIC = "039785098", DESCR = "AUGMENTIN*OS 12BUST875MG+125MG";
// la tendina della ricerca: tante confezioni con la stessa descrizione, codici diversi (come nel SISS)
const FARMACI = [
  ["039785086", DESCR], [AIC, DESCR], ["037954106", DESCR], ["052594013", DESCR],
  ["026089464", "AUGMENTIN*OS SOSP FL35ML+SIR"], ["039785050", "AUGMENTIN*12CPR RIV875MG+125MG"],
  ["034329012", "TACHIPIRINA*30CPR 500MG"], ["89.7", "VISITA GENERALE"], ["89.01", "VISITA SUCCESSIVA ALLA PRIMA"],
];
// (`registrazioni`: le prepare-register-request arrivate. Il SISS vero le manda
// da sé all'Anteprima — registrazione del medico, reg1 — e la ricetta resta in
// BOZZA; `registraAllaRicerca`: un SISS che registrasse mentre cerca il paziente)
const srvStato = { paziente: PZ, cercati: [], identificazioni: 0, registraAllaRicerca: false, registrazioni: 0, perAnteprima: 0 };

// ------------------------------------------------------ il SISS finto
const menu = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Menu SISS</title></head><body>
  <div>Servizi Socio Sanitari Operatore</div><div>Operatore: OPERATORE PROVA Ruolo: MEDICO</div>
  <a class="list-item" id="prreg" target="_blank" href="https://${PR}/prescrittivoRegionale/pages/dashboard">Prescrittivo Regionale (PRREG) Produzione</a></body></html>`;
// L'app: le viste dalla rotta (pushState), i dati della ricetta in memoria,
// una rotella (app-loader) mentre «parla col server», la tendina della
// ricerca nel cdk-overlay-container come Angular Material.
const spa = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Prescrittivo Regionale</title><base href="/prescrittivoRegionale/">
<style>.cdk-overlay-container{position:fixed;inset:0;pointer-events:none}.cdk-overlay-pane{pointer-events:auto;background:#fff;position:absolute;top:330px;left:90px;width:520px;border:1px solid #888;max-height:260px;overflow:auto}
mat-option{display:block;padding:6px 10px;cursor:pointer}mat-option:hover{background:#eef}.spinner-container{position:fixed;inset:0;background:rgba(52,52,52,.3)}
body{font:14px sans-serif;margin:0}#layout-header{background:#0b3d6b;color:#fff;padding:8px 14px;display:flex;gap:16px;align-items:center}#layout-header a{color:#fff}
.content-page{padding:14px 20px}mat-card{display:inline-block;border:1px solid #ccc;padding:20px;margin:6px;cursor:pointer}td,th{border-bottom:1px solid #ddd;padding:4px 8px;text-align:left}
app-sticky-bottom-toolbar{display:block;margin-top:16px}fieldset{border:1px solid #bbb}.npri-very-bold{font-weight:800}</style></head>
<body><app-root ng-version="7.2.16"><div class="cursor"><app-loader></app-loader><router-outlet></router-outlet>
<app-pages><app-layout><div id="layout"><div id="layout-header"><app-header>
  <app-breadcrumb><ol class="breadcrumb"><li class="breadcrumb-item"><a routerlink="/pages/dashboard" type="button" href="/prescrittivoRegionale/pages/dashboard"> Home </a></li></ol></app-breadcrumb>
  <app-header-user><div class="user-container"><div class="data"><span class="name">Operatore 41</span> <span class="role">Medico</span></div></div></app-header-user>
  <app-header-logout><button title="Logout" class="mat-button">⎋</button></app-header-logout></app-header></div>
  <div class="content-page" id="vista"></div></div></app-layout></app-pages></div></app-root>
<div class="cdk-overlay-container"></div>
<script>
const R = "/prescrittivoRegionale/pages/";
const C = window.__clic = { registra: 0, salva: 0, stampa: 0, cancella: 0, elimina: 0, nuova: 0, cercaPaziente: 0, anteprima: 0 };
let paz = null, farmaci = [], quesito = "";
let visite = [];
window.__ricetta = () => ({ vista: location.pathname, paz, farmaci: farmaci.map((f) => ({ ...f })), visite: visite.map((v) => ({ ...v })), quesito, ricerca: (document.getElementById("ricerca") || {}).value || "" });
const vista = document.getElementById("vista"), ov = document.querySelector(".cdk-overlay-container");
const rotella = (ms) => new Promise((ok) => { document.querySelector("app-loader").innerHTML = '<div class="spinner-container"><mat-spinner role="progressbar"></mat-spinner></div>';
  setTimeout(() => { document.querySelector("app-loader").innerHTML = ""; ok(); }, ms); });
const va = (p) => { history.pushState({}, "", R + p); disegna(); };
// i clic sui bottoni che non si devono premere mai, contati (veri o no)
document.addEventListener("click", (e) => {
  const b = e.target.closest("button, mat-card, a"); if (!b) return;
  const t = (b.textContent || "").trim(), tip = b.getAttribute("mattooltip") || "";
  if (/^Registra$/.test(t)) C.registra++; if (/^Salva$/.test(t) || /Salva/.test(tip)) C.salva++;
  if (/STAMPA/i.test(t)) C.stampa++; if (/^Cancella$/.test(t) || /Cancella/.test(tip)) C.cancella++; if (/^Elimina/.test(tip)) C.elimina++;
}, true);
function intestazione() {
  return '<app-prescription-patient><div><mat-accordion><mat-expansion-panel><mat-expansion-panel-header role="button"><span class="mat-content">'
    + '<span> Cognome: <span class="npri-very-bold">' + paz.cog + '</span></span> <span> Nome: <span class="npri-very-bold">' + paz.nom + '</span></span>'
    + ' <span> Sesso: <span class="npri-very-bold">M</span></span> <span> Data di nascita: <span class="npri-very-bold">' + paz.nato + '</span></span></span></mat-expansion-panel-header>'
    + '<div class="mat-expansion-panel-content" style="height:0;visibility:hidden"><div class="mat-expansion-panel-body"><div>'
    + '<span> Id personale: <span class="npri-very-bold">' + paz.cf + '</span></span> <span> Tessera: <span class="npri-very-bold">' + paz.tessera + '</span></span>'
    + '</div></div></div></mat-expansion-panel></mat-accordion></div></app-prescription-patient>';
}
function tabellaFarmaci(dove) {
  if (!farmaci.length) return '<div class="text-center"><span class="npri-very-bold"> Nessuna prestazione specialistica o farmaco selezionati </span></div>';
  return '<app-prescription-drugs-home><app-prescription-drugs><div class="table-container"><table class="mat-table" role="grid"><thead><tr class="mat-header-row">'
    + '<th class="mat-column-code">Codice farmaco</th><th class="mat-column-description">Descrizione farmaco</th><th class="mat-column-quantity">Quantità</th><th class="mat-column-substitutability">Sostituibile</th><th></th></tr></thead><tbody>'
    + farmaci.map((f, i) => '<tr class="mat-row" role="row"><td class="mat-cell mat-column-code"><div class="ellipsis"><mat-icon class="fa fa-barcode"></mat-icon> ' + f.codice + ' </div></td>'
      + '<td class="mat-cell mat-column-description"><div class="ellipsis"> ' + f.descr + ' </div></td>'
      + '<td class="mat-cell mat-column-quantity"><mat-form-field><input data-i="' + i + '" formcontrolname="quantity" matinput max="999" min="1" name="quantity" onfocus="this.blur()" placeholder="Quantità" type="number" value="' + f.qta + '"></mat-form-field></td>'
      + '<td class="mat-cell mat-column-substitutability"><div><div><mat-radio-group formcontrolname="substitutability" role="radiogroup">'
      + '<mat-radio-button class="mat-radio-button' + (f.ns ? '' : ' mat-radio-checked') + '"><label class="mat-radio-label"><div class="mat-radio-container"><input class="mat-radio-input cdk-visually-hidden" type="radio" name="sost' + dove + i + '" data-i="' + i + '" value="S"' + (f.ns ? '' : ' checked') + '></div><div class="mat-radio-label-content"> Sostituibile </div></label></mat-radio-button>'
      + '<mat-radio-button class="mat-radio-button' + (f.ns ? ' mat-radio-checked' : '') + '"><label class="mat-radio-label"><div class="mat-radio-container"><input class="mat-radio-input cdk-visually-hidden" type="radio" name="sost' + dove + i + '" data-i="' + i + '" value="N"' + (f.ns ? ' checked' : '') + '></div><div class="mat-radio-label-content"> Non sostituibile </div></label></mat-radio-button>'
      + '</mat-radio-group></div><div></div></div></td>'
      + ('<td class="mat-cell mat-column-note"><input data-i="' + i + '" formcontrolname="note" placeholder="Note" type="text" value="' + (f.note || '').replace(/"/g, "&quot;") + '"></td>')
      + '<td><button mat-icon-button mattooltip="Elimina il farmaco" type="button" class="mat-icon-button">🗑</button></td></tr>').join("")
    + '</tbody></table></div></app-prescription-drugs></app-prescription-drugs-home>';
}
function legaTabella() {
  vista.querySelectorAll("input[formcontrolname=note]").forEach((q) => { const f = () => { farmaci[q.dataset.i].note = q.value; }; q.addEventListener("input", f); q.addEventListener("change", f); });
  vista.querySelectorAll("input[formcontrolname=quantity]").forEach((q) => { const f = () => { farmaci[q.dataset.i].qta = Number(q.value) || 1; }; q.addEventListener("input", f); q.addEventListener("change", f); });
  vista.querySelectorAll("input[type=radio]").forEach((r) => r.addEventListener("change", () => {
    farmaci[r.dataset.i].ns = r.value === "N";
    r.closest("mat-radio-group").querySelectorAll("mat-radio-button").forEach((b) => b.classList.toggle("mat-radio-checked", b.contains(r)));
  }));
}
function disegna() {
  const p = location.pathname;
  ov.innerHTML = "";
  if (/dashboard$/.test(p)) {
    vista.innerHTML = '<app-dashboard><div class="dashboard-container"><div class="function-container"><mat-card class="mat-card" tabindex="0" id="nuova"><mat-card-title></mat-card-title><p>Nuova Prescrizione</p></mat-card></div>'
      + '<div class="function-container"><mat-card class="mat-card" tabindex="0"><p>Ricerca Prescrizioni</p></mat-card></div></div></app-dashboard>';
    document.getElementById("nuova").onclick = () => { C.nuova++; paz = null; farmaci = []; visite = []; quesito = ""; va("prescription/patient-identify"); };
  } else if (/patient-identify$/.test(p)) {
    vista.innerHTML = '<app-prescription><app-prescription-patient-identifier><mat-accordion><app-patient-search-filters><form novalidate>'
      + '<input autocomplete="off" formcontrolname="idCard" id="idCard" matinput name="idCard" placeholder="ID Personale (CF/STP/TEAM/Altro)" type="text">'
      + '<input formcontrolname="patientLastName" id="patientLastName" placeholder="Cognome" type="text"><input formcontrolname="patientFirstName" id="patientFirstName" placeholder="Nome" type="text">'
      + '<mat-action-list><button mat-raised-button type="button" class="mat-raised-button"><span class="mat-button-wrapper">Cancella</span></button>'
      + '<button mat-raised-button type="submit" class="mat-raised-button" id="cerca" disabled><span class="mat-button-wrapper">Cerca</span></button></mat-action-list></form></app-patient-search-filters></mat-accordion></app-prescription-patient-identifier></app-prescription>';
    const id = document.getElementById("idCard"), cerca = document.getElementById("cerca");
    id.addEventListener("input", () => { cerca.disabled = id.value.trim().length < 16; });
    vista.querySelector("form").onsubmit = (e) => e.preventDefault();
    cerca.onclick = async () => {
      C.cercaPaziente++;
      // (la prova della seconda guardia: un SISS che registrasse mentre identifica il paziente per noi)
      if (window.__registraAllaRicerca) fetch("/prescrittivoRegionale/prescription/rest/prescriptions/prepare-register-request", { method: "POST", body: "{}" });
      const r = await fetch("/prescrittivoRegionale/api/patients?idCard=" + encodeURIComponent(id.value));
      await rotella(400);
      paz = await r.json();
      va("prescription/editing");
    };
  } else if (/editing$/.test(p) && paz) {
    vista.innerHTML = '<app-prescription><app-prescription-create-home>' + intestazione()
      + '<mat-tab-group><div role="tab">Prescrizione medica</div><div role="tab">Storico paziente</div></mat-tab-group><app-prescription-create><form class="form">'
      + '<app-prescription-list><app-prescription-patient-assistance><mat-select formcontrolname="patientAssistanceTypeCode" role="listbox"><div class="mat-select-value"><span class="mat-select-value-text"><span>Assistiti SSN</span></span></div></mat-select></app-prescription-patient-assistance>'
      + '<app-prescription-type><mat-select formcontrolname="prescriptionType" role="listbox"><div class="mat-select-value"><span class="mat-select-value-text"><span>Specialistica/Farmaceutica</span></span></div></mat-select></app-prescription-type>'
      + '<app-prescription-priority><mat-select formcontrolname="priorityCode" placeholder="Priorità" role="listbox"><div class="mat-select-value"><span class="mat-select-value-text"><span>Programmabile - Da eseguire entro 120gg</span></span></div></mat-select></app-prescription-priority>'
      + '<app-prescription-diagnostic-question><input autocomplete="off" formcontrolname="diagnosticQuestionText" matinput name="diagnosticQuestionText" placeholder="Quesito diagnostico testuale" type="text" maxlength="256" id="quesito"></app-prescription-diagnostic-question>'
      + '<app-prescription-fast-searches><app-prescription-regional-specialties-search><input autocomplete="off" matinput type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" id="ricerca" placeholder="Ricerca specialistica/farmaco"></app-prescription-regional-specialties-search></app-prescription-fast-searches>'
      + tabellaFarmaci("e")
      + (visite.length ? '<app-prescription-specialties-home><table class="mat-table"><tbody>' + visite.map((v) => '<tr class="mat-row"><td class="mat-cell"> ' + v.codice + ' </td><td class="mat-cell"> ' + v.descr + ' </td>'
        + '<td><mat-select formcontrolname="priorityCode" placeholder="Priorità"></mat-select></td><td><input formcontrolname="duration" placeholder="Durata" value=""></td></tr>').join("") + '</tbody></table></app-prescription-specialties-home>' : "")
      + '</app-prescription-list>'
      + '<app-sticky-bottom-toolbar><button class="btn-sm mat-raised-button" type="button" id="anteprima"' + (farmaci.length || visite.length ? "" : " disabled") + '><span class="mat-button-wrapper"> Anteprima </span></button>'
      + '<button class="btn-sm mat-raised-button" type="button" id="salva"><span class="mat-button-wrapper"> Salva </span></button>'
      + '<button class="btn-sm mat-raised-button" type="button" id="registra"><span class="mat-button-wrapper"> Registra </span></button></app-sticky-bottom-toolbar>'
      + '</form></app-prescription-create></app-prescription-create-home></app-prescription>';
    legaTabella();
    const q = document.getElementById("quesito");
    q.value = quesito;
    q.addEventListener("input", () => { quesito = q.value; });
    const box = document.getElementById("ricerca");
    let t = null;
    box.addEventListener("input", () => {
      clearTimeout(t);
      if (box.value.trim().length < 3) { ov.innerHTML = ""; return; }
      if (document.activeElement !== box) return;   // come Material: la tendina si apre solo col fuoco
      t = setTimeout(async () => {
        const r = await fetch("/prescrittivoRegionale/api/search?q=" + encodeURIComponent(box.value));
        const l = await r.json();
        box.setAttribute("aria-expanded", "true");
        ov.innerHTML = '<div class="cdk-overlay-connected-position-bounding-box"><div class="cdk-overlay-pane"><div class="mat-autocomplete-panel mat-autocomplete-visible" role="listbox">'
          + l.map((x, i) => '<mat-option class="mat-option" role="option" data-i="' + i + '"><span class="mat-option-text"> ' + x[0] + ' - ' + x[1] + ' </span></mat-option>').join("") + '</div></div></div>';
        ov.querySelectorAll("mat-option").forEach((o) => o.addEventListener("click", async () => {
          const x = l[o.dataset.i];
          ov.innerHTML = ""; box.setAttribute("aria-expanded", "false");
          await rotella(300);
          if (/^\\d{9}$/.test(x[0])) farmaci.push({ codice: x[0], descr: x[1], qta: 1, ns: false });
          else visite.push({ codice: x[0], descr: x[1] });
          disegna();
        }));
      }, 300);
    });
    box.addEventListener("keydown", (e) => { if (e.key === "Escape") { ov.innerHTML = ""; box.setAttribute("aria-expanded", "false"); } });
    document.getElementById("anteprima").onclick = async () => {
      C.anteprima++;
      // come il SISS vero (reg1): l'Anteprima chiama da sé partition,
      // prepare-register-request e register-prescriptions-by-client-response,
      // e la ricetta resta in BOZZA
      const rest = "/prescrittivoRegionale/prescription/rest/prescriptions/";
      document.querySelector("app-loader").innerHTML = '<div class="spinner-container"></div>';
      for (const x of ["partition", "checkIfAlreadyRegisteredWithDifferentPriority", "prepare-register-request", "register-prescriptions-by-client-response", "check-prescription-error", "prepare-print-request"])
        await fetch(rest + x, { method: "POST", body: "{}" }).catch(() => {});
      await rotella(300); va("prescription/editing/preview");
    };
  } else if (/preview$/.test(p) && paz) {
    vista.innerHTML = '<app-prescription><app-prescription-previews-home>' + intestazione() + '<app-prescription-previews><form class="form"><div id="prescription-previews-container">'
      + '<p class="float-child">N. prescrizioni specialistiche: 0</p><p class="float-child">N. prescrizioni farmaceutiche: 1</p>'
      + '<app-prescription-preview><app-fieldset><fieldset class="fieldset"><legend>Prescrizione farmaceutica</legend><div class="grid-container">'
      + '<span class="npri-primary npri-bold"> STATO: BOZZA </span>'
      + '<button class="icon-btn-sm mat-icon-button" mattooltip="Cancella prescrizione" type="button">🗑</button><button class="icon-btn-sm mat-icon-button" mattooltip="Salva prescrizione" type="button">💾</button>'
      + '<input formcontrolname="diagnosticQuestionText" name="diagnosticQuestionText" placeholder="Quesito diagnostico testuale" type="text" value="' + quesito.replace(/"/g, "&quot;") + '">'
      + tabellaFarmaci("p") + '</div></fieldset></app-fieldset></app-prescription-preview>'
      + '<button class="btn-sm mat-raised-button" type="button" id="indietro"><span class="mat-button-wrapper"> Indietro </span></button>'
      + '<button class="btn-sm mat-raised-button" type="button" id="salvap"><span class="mat-button-wrapper"> Salva </span></button>'
      + '<button class="btn-sm mat-raised-button" type="button" id="registrap"><span class="mat-button-wrapper"> Registra </span></button>'
      + '<button class="btn-sm mat-raised-button" type="button" id="stampap"><span class="mat-button-wrapper"> STAMPA RE </span></button>'
      + '</div></form></app-prescription-previews></app-prescription-previews-home></app-prescription>';
    legaTabella();
  } else {
    va("dashboard");
  }
}
addEventListener("popstate", disegna);
disegna();
</script></body></html>`;

const CERT = join(OUT, "cert");
mkdirSync(CERT, { recursive: true });
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-subj", `/CN=${PR}`, "-addext", `subjectAltName=DNS:${PR},DNS:${MENU}`, "-days", "1",
  "-keyout", join(CERT, "k.pem"), "-out", join(CERT, "c.pem")], { stdio: "ignore" });
const srv = https.createServer({ key: readFileSync(join(CERT, "k.pem")), cert: readFileSync(join(CERT, "c.pem")) }, (req, res) => {
  const host = String(req.headers.host || "").split(":")[0], u = new URL(req.url, "https://x");
  const html = (b) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(b); };
  const json = (o) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  if (host === MENU && u.pathname.startsWith("/menusiss/")) return html(menu);
  if (host === PR && u.pathname.startsWith("/prescrittivoRegionale/pages/")) return html(spa.replace("<script>", `<script>window.__registraAllaRicerca = ${srvStato.registraAllaRicerca};`));
  if (host === PR && /\/prescriptions\/prepare-register-request$/.test(u.pathname)) { srvStato.registrazioni++; req.resume(); return json({}); }
  if (host === PR && /\/prescriptions\/(?:partition|checkIfAlreadyRegisteredWithDifferentPriority|register-prescriptions-by-client-response|check-prescription-error|prepare-print-request)$/.test(u.pathname)) {
    if (u.pathname.endsWith("/partition")) srvStato.perAnteprima++;
    req.resume(); return json({});
  }
  if (host === PR && u.pathname === "/prescrittivoRegionale/api/patients") { srvStato.identificazioni++; return json(srvStato.paziente); }
  if (host === PR && u.pathname === "/prescrittivoRegionale/api/search") {
    const q = (u.searchParams.get("q") || "").toUpperCase();
    srvStato.cercati.push(q);
    const l = FARMACI.filter(([c, d]) => d.includes(q) || c === q);
    // (come il SISS: fra i farmaci anche una prestazione)
    return json(l.length && !l.some(([c]) => c === "89.7") ? [...l, FARMACI.find(([c]) => c === "89.7")] : l);
  }
  res.writeHead(404); res.end();
});
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const porta = srv.address().port;

// il gestionale: il simulatore, con il riquadro del paziente (nome e codice
// fiscale inventati) come nelle pagine vere — il mock non lo ha, si aggiunge qui
const RIQUADRO = `<table><tr><td title="ARANCIONE"><font style="font-size: 120%; font-weight: bolder; ">Box</font><br><font style="font-size: 150%; font-weight: bolder; ">${PZ.cog} ${PZ.nom}</font><br><font style="font-size: 120%; font-weight: bolder; ">${PZ.nato} (68) M<br>${PZ.cf}</font></td></tr></table>`;
const A = createMock({});
const ctx = await chromium.launchPersistentContext(PROFILE, {
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || chromiumPath(),
  viewport: { width: 1366, height: 800 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, ...(process.env.PSA_CHROMIUM_ARGS || "").split(/\s+/).filter(Boolean), ...RETE_CHIUSA,
    `--host-resolver-rules=MAP ${MENU} 127.0.0.1:${porta}, MAP ${PR} 127.0.0.1:${porta}`, "--ignore-certificate-errors", "--no-proxy-server"],
});
await ctx.route("https://smarthealth.multimedica.it/**", async (r) => {
  const req = r.request();
  let out = A.handle({ method: req.method(), url: req.url(), bodyBuffer: req.postDataBuffer() });
  let h = 0;
  while (out.status === 302 && h++ < 5) out = A.handle({ method: "GET", url: new URL(out.headers.location, req.url()).href });
  let body = out.body;
  if (Buffer.isBuffer(body) && /html/.test(out.headers["content-type"] || "")) {   // (win1252: si legge come latin1)
    const t = body.toString("latin1");
    if (/title="Richieste Laboratorio"/.test(t)) body = Buffer.from(t.replace("</body>", `${RIQUADRO}</body>`), "latin1");
  }
  try { await r.fulfill({ status: out.status, headers: out.headers, body }); } catch { /* scheda chiusa */ }
});
let sw = ctx.serviceWorkers()[0];
if (!sw) sw = await ctx.waitForEvent("serviceworker", { timeout: 15000 });
const ricetta = () => sw.evaluate(() => chrome.storage.session.get("ricetta").then((o) => o.ricetta || null));
const errori = () => sw.evaluate(() => chrome.storage.local.get("errori.v1").then((o) => (o["errori.v1"] || []).filter((x) => x.tipo === "ricetta")));
const schedeSiss = () => sw.evaluate(() => chrome.tabs.query({ url: "https://operatorisiss.servizirl.it/*" }).then((l) => l.map((t) => ({ id: t.id, active: t.active, url: t.url }))));
const schedeMenu = () => sw.evaluate(() => chrome.tabs.query({ url: "https://dcss.cgi.crs.lombardia.it/*" }).then((l) => l.map((t) => ({ id: t.id, active: t.active }))));
const $p = (sel) => doc.locator(`#psassist-host ${sel}`);
const statoPannello = () => $p("#ricstato").innerText().catch(() => "");

const doc = await ctx.newPage();
await doc.goto(A.patientUrl);
await doc.waitForSelector("#psassist-host", { state: "attached", timeout: 15000 });
if (!(await $p(".card").count())) { await $p("#expand").click(); await doc.waitForSelector("#psassist-host .card", { timeout: 8000 }); }
await $p("#menubtn").click();
check(await $p("#ricmenu").count() === 0 && !/Ricetta SISS/.test(await $p(".menu").innerText()), "nel menu ⋯ la «Ricetta SISS» non c'è più: sta solo nelle Dimissioni");
await $p("#menubtn").click();
// la sezione Dimissioni lo offre, ed è l'unico posto: chi va a casa porta la ricetta
await $p('[data-seg="dimissioni"]').click();
check(await $p("#dimricetta").count() === 1 && (await $p("#dimricetta").innerText()).trim() === "Apri SISS prescrizioni" && await $p("#dimricetta.btn.primary").count() === 1,
  "nelle Dimissioni c'è «Apri SISS prescrizioni», un bottone primario");
check(/Si apre la pagina delle prescrizioni del SISS: la ricetta la fai lì/.test(await $p(".ricetta").innerText()), "…con la riga «Si apre la pagina delle prescrizioni del SISS: la ricetta la fai lì»");
check(await $p("#ricq, #riccerca, .ricpref, .ricchip, #ricprepara, #ricquesito").count() === 0 && !/Cerca nel SISS|Prepara nel SISS|Preferiti/.test(await $p(".ricetta").innerText()),
  "niente più ricerca dei farmaci, preferiti, quesito né «Prepara nel SISS»");

// ---- 1. il SISS non è aperto: il menu, e il messaggio (come faceva la ricerca)
const nuovaScheda = ctx.waitForEvent("page", { timeout: 10000 }).catch(() => null);
await $p("#dimricetta").click();
const nuovaPr = ctx.waitForEvent("page", { predicate: (p) => p.url().includes("/prescrittivoRegionale/"), timeout: 20000 }).catch(() => null);
const pMenu = await nuovaScheda;
check(!!pMenu && (await schedeMenu()).length === 1, "non c'è un Prescrittivo aperto: il menu del SISS si apre");
check(await $p(".seg.vmenu").count() === 0 && await $p("#dimricetta").count() === 1, "il pannello resta nelle Dimissioni (nessuna schermata «Ricetta SISS»)");

// ---- 2. il medico è entrato: «Prescrittivo Regionale» lo preme PS Assist, il paziente si apre, e basta
await pMenu.waitForLoadState();
const siss = await nuovaPr;
check(!!siss && (await schedeSiss()).length === 1 && (await schedeMenu()).length === 1, "«Prescrittivo Regionale» premuto da sé nel menu: una scheda del Prescrittivo, nessun clic tuo");
await siss.waitForLoadState();
const sissStato = () => siss.evaluate(() => window.__ricetta());
const clic = () => siss.evaluate(() => ({ ...window.__clic }));
check(await finche(async () => (await sissStato()).vista.endsWith("/editing") && (await sissStato()).paz, 25000), "entrato: «Nuova Prescrizione», il codice fiscale nell'identificazione, Cerca → la ricetta del paziente");
check(await finche(async () => /Paziente identificato nel SISS: la ricetta la fai lì/.test(await statoPannello()), 8000) && await $p("#ricstato.ok").count() === 1, `il pannello: «${await statoPannello()}»`);
check(await finche(async () => (await schedeSiss()).find((t) => /editing$/.test(t.url))?.active, 5000), "la scheda del SISS è davanti al medico");
await sospendi(1500);
const f2 = await sissStato(), c2 = await clic();
check(f2.farmaci.length === 0 && f2.visite.length === 0 && f2.quesito === "" && f2.ricerca === "" && srvStato.cercati.length === 0,
  "nel SISS niente scritto oltre al codice fiscale: nessun farmaco, nessun quesito, la ricerca vuota e mai usata");
check(c2.nuova === 1 && c2.cercaPaziente === 1 && c2.anteprima === 0 && c2.registra === 0 && c2.salva === 0 && c2.stampa === 0 && c2.cancella === 0 && c2.elimina === 0,
  `una «Nuova Prescrizione», un'identificazione; Anteprima, Registra, Salva, Stampa, Cancella: mai premuti (${JSON.stringify(c2)})`);
const job1 = await ricetta();
check(job1 && job1.stato === "aperta" && !job1.cf && !job1.nome && !("voci" in job1) && !(await errori()).length, "finito: il codice fiscale e il nome non restano nella memoria dell'estensione, nessun errore");
// la striscia degli ordini (a pannello aperto, il chip in intestazione) lo dice anche lei, con «Apri il SISS»
await doc.bringToFront();
const rigaRic = () => doc.evaluate(() => (document.getElementById("psassist-host")?.shadowRoot?.querySelector(".gchip, .pill.run")?.dataset?.riga
  || document.getElementById("psassist-host")?.shadowRoot?.querySelector(".pill.run")?.innerText || "").replace(/\s+/g, " "));
check(await finche(async () => /Ricetta.*Paziente identificato nel SISS/.test(await rigaRic()), 5000), `la striscia: «Ricetta · Paziente identificato nel SISS…» (${await rigaRic()})`);
check(await finche(async () => !(await schedeSiss()).find((t) => /editing$/.test(t.url))?.active, 5000), "tornato al gestionale: la scheda del SISS è dietro");
const az = await $p("#gchipaz, #strazione").innerText().catch(() => "");
check(az.trim() === "Apri il SISS", `sulla striscia «Apri il SISS» (${az})`);
await $p("#gchipaz, #strazione").click();
check(await finche(async () => (await schedeSiss()).find((t) => /editing$/.test(t.url))?.active, 5000), "un tocco su «Apri il SISS»: la scheda del SISS davanti");
// la traccia del giro (⋯ → Registrazioni, «Resoconto dell'ultimo giro ⧉»): dal tocco al paziente aperto — e niente del paziente
const trRic = () => sw.evaluate(() => tracceLeggi().then((o) => (o.ricetta ? PsaTraccia.testo(o.ricetta) : "")));
await finche(async () => /\besito\s+aperta/.test(await trRic()), 5000);
const tr1 = await trRic();
const fasiRic = ["tocco", "scheda", "consegna", "identifica", "forma", "esito"].filter((f) => !new RegExp(`\\+\\d+\\.\\d{3}s\\s+${f}\\s`).test(tr1));
check(!fasiRic.length && /Apri SISS prescrizioni/.test(tr1) && !/\+\d+\.\d{3}s\s+(tendina|scelta|riga|anteprima)\s/.test(tr1) && !tr1.includes(PZ.cf) && !/ROSSI|MARIO/.test(tr1),
  `la traccia del giro: i passi chiave${fasiRic.length ? ` (mancano: ${fasiRic.join(", ")})` : ""}, nessuna tendina; niente nome né codice fiscale (${tr1.split("\n").length} righe)`);
if (FOTO) { await siss.bringToFront(); await siss.screenshot({ path: join(FOTO, "ricetta-siss-aperta.png") }); }
if (FOTO) { await doc.bringToFront(); await $p(".card").screenshot({ path: join(FOTO, "ricetta-pannello-aperta.png") }); }

// ---- 3. la ricetta la fa il medico, a mano, fino all'Anteprima (il SISS chiama prepare-register-request): è sua, nessun allarme
const reg3 = srvStato.registrazioni, err3 = (await errori()).length;
await siss.bringToFront();
await siss.locator("#ricerca").click();
await siss.keyboard.type("AUGMENTIN", { delay: 40 });
await siss.locator(`mat-option:has-text("${AIC}")`).first().click();
await siss.waitForFunction(() => !document.getElementById("anteprima").disabled, null, { timeout: 10000 });
await siss.locator("#anteprima").click();
await siss.waitForFunction(() => /preview$/.test(location.pathname), null, { timeout: 10000 });
await sospendi(1000);
await doc.bringToFront();
check(srvStato.registrazioni === reg3 + 1 && (await errori()).length === err3 && await $p("#ricstato.err").count() === 0 && (await ricetta())?.stato === "aperta",
  "il medico fa da sé fino all'Anteprima: nessun rosso, nessun errore nel registro");
check(!(await sw.evaluate(() => chrome.storage.local.get("ricetta.preferiti.v1").then((o) => "ricetta.preferiti.v1" in o))), "e niente «preferiti» imparati dall'Anteprima");

// ---- 4. la stessa richiesta due volte: una sola. Lo stesso id dal pannello (la risposta persa), e
// un secondo tocco col SISS che ha la ricetta del medico aperta: non si tocca
const docTab = await sw.evaluate(() => chrome.tabs.query({ url: "https://smarthealth.multimedica.it/*" }).then((l) => l[0]));
const rimanda = await sw.evaluate(([tab, id]) => new Promise((ok) => ricMessaggio({ t: "ricettaNuova", job: { id, ep: "999001", cf: "RSSMRA58E17Z999Y", nome: "ROSSI MARIO" } },
  { tab, url: tab.url }, ok)), [docTab, job1.id]);
check(rimanda && rimanda.ok && rimanda.gia, "la stessa domanda (stesso id) un'altra volta: è la stessa richiesta, non ne parte un'altra");
await $p("#dimricetta").click();
check(await finche(async () => /già una ricetta aperta/.test(await statoPannello()), 8000), `un secondo tocco col SISS sull'Anteprima del medico: non si tocca (${await statoPannello()})`);
const c4 = await clic();
check(c4.nuova === 1 && c4.cercaPaziente === 1 && srvStato.identificazioni === 1 && (await sissStato()).farmaci.length === 1 && c4.registra === 0, "nessuna seconda «Nuova Prescrizione»: la ricetta del medico resta com'è");

// ---- 5. il SISS mostra un altro paziente: Errore grave, niente scritto
srvStato.paziente = ALTRO;
await siss.goto(`https://${PR}/prescrittivoRegionale/pages/dashboard`);
await siss.waitForLoadState();
await doc.bringToFront();
await sospendi(1800);   // (un secondo tocco entro un secondo e mezzo è un doppio tocco: non conta)
await $p("#dimricetta").click();
check(await finche(async () => /Errore grave: il SISS mostra un altro paziente/.test(await statoPannello()), 25000), `un altro paziente nell'intestazione del SISS: «${await statoPannello()}»`);
check(await $p("#ricstato.err").count() === 1, "detto forte (rosso)");
const dopo = await sissStato();
check(dopo.vista.endsWith("/editing") && dopo.paz && dopo.paz.cf === ALTRO.cf && dopo.farmaci.length === 0 && dopo.quesito === "" && dopo.ricerca === "", "nel SISS niente scritto dopo: nessun farmaco, nessun quesito, la ricerca vuota");
check(await finche(async () => (await errori()).some((e) => e.dati && e.dati.grave && e.dati.cf === "diverso" && e.dati.passo === "paziente"), 5000), "nel registro degli errori (senza il codice fiscale)");
check(!JSON.stringify(await errori()).includes(ALTRO.cf) && !JSON.stringify(await errori()).includes(PZ.cf), "il registro non ha codici fiscali");
const c5 = await clic();
check(c5.registra === 0 && c5.salva === 0 && c5.stampa === 0, "e nemmeno qui Registra, Salva o Stampa");

// ---- 6. di nuovo il paziente giusto, mentre il medico scrive nel gestionale: la scheda del SISS gli viene davanti lo stesso
// (il tocco l'ha dato lui — decisione del medico, 3.94.4)
srvStato.paziente = PZ;
await siss.goto(`https://${PR}/prescrittivoRegionale/pages/dashboard`);
await siss.waitForLoadState();
await doc.bringToFront();
await sospendi(1600);
await $p("#dimricetta").click();
await doc.evaluate(() => { if (!document.getElementById("campogest")) { const i = document.createElement("input"); i.id = "campogest"; document.body.prepend(i); } });
await doc.locator("#campogest").click();
let scrive = true;
const tasti = (async () => { while (scrive) { await doc.keyboard.type("a").catch(() => {}); await sospendi(250); } })();
check(await finche(async () => (await ricetta())?.stato === "aperta" && (await sissStato()).paz?.cf === PZ.cf, 30000), "di nuovo: il paziente aperto nel SISS");
await sospendi(1500);
check(await finche(async () => (await schedeSiss()).find((t) => /editing$/.test(t.url))?.active, 5000), "anche mentre scrivi nel gestionale la scheda del SISS viene davanti da sola");
scrive = false; await tasti;
await doc.bringToFront();
await doc.evaluate(() => document.getElementById("campogest")?.blur());
// (il clic nel campo del gestionale ha fatto richiudere il pannello «al passaggio»: lo si riapre)
if (!(await $p(".card").count())) { await $p("#expand").click(); await doc.waitForSelector("#psassist-host .card #dimricetta", { timeout: 8000 }); }
const c6 = await clic();
check(c6.registra === 0 && c6.salva === 0 && c6.stampa === 0 && c6.cancella === 0 && c6.anteprima === 0 && (await sissStato()).farmaci.length === 0,
  `nessun farmaco, e di nuovo nessun Registra, Salva, Stampa, Anteprima (${JSON.stringify(c6)})`);

// ---- 7. la seconda guardia: un SISS che chiedesse di registrare MENTRE identifica il paziente per noi → detto forte
srvStato.registraAllaRicerca = true;
await siss.goto(`https://${PR}/prescrittivoRegionale/pages/dashboard`);
await siss.waitForLoadState();
await doc.bringToFront();
await sospendi(1600);
const reg7 = srvStato.registrazioni;
await $p("#dimricetta").click();
check(await finche(async () => /il SISS sta registrando la ricetta, e non l'ho chiesto io/.test(await statoPannello()), 30000) && await $p("#ricstato.err").count() === 1,
  `se il SISS chiedesse di registrare durante l'identificazione: «${await statoPannello()}», in rosso`);
check(srvStato.registrazioni === reg7 + 1 && (await clic()).registra === 0
  && await finche(async () => (await errori()).some((e) => e.dati && e.dati.passo === "registrazione" && e.dati.grave), 5000),
  "vista dal flusso delle richieste (solo osservato), nel registro degli errori; Registra mai premuto da noi");
srvStato.registraAllaRicerca = false;

// ---- 8. dopo un ricarico: il bottone c'è, e nessuna schermata «Ricetta SISS» da ricordare
await doc.reload();
await doc.waitForSelector("#psassist-host", { state: "attached", timeout: 15000 });
if (!(await $p(".card").count())) { await $p("#expand").click(); await doc.waitForSelector("#psassist-host .card", { timeout: 8000 }); }
await $p('[data-seg="dimissioni"]').click();
check(await $p("#dimricetta").count() === 1 && await $p("#dimricetta").isEnabled(), "dopo un ricarico «Apri SISS prescrizioni» c'è, acceso");

await ctx.close();
srv.close();
rmSync(PROFILE, { recursive: true, force: true });
rmSync(OUT, { recursive: true, force: true });
console.log(fail ? `\n${fail} FAILURE(S)` : "\nAPRI SISS PRESCRIZIONI: TUTTO OK");
process.exit(fail ? 1 : 0);
