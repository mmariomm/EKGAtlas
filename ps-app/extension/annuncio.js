// L'ultimo annuncio al registro dei PC, in una riga (3.99.5): per la pagina iPhone («Questo PC») e per quella della
// stazione. L'ora e l'esito li scrive registro-sw.js in `registro.prova` (storage.local); qui solo le parole.
// → { ok: true | false | null, testo } ("" = niente da dire)
function annuncioRiga(prova, { no = false, ora = Date.now() } = {}) {
  const p = prova && typeof prova === "object" && Number.isFinite(prova.ts) ? prova : null;
  if (!p) return { ok: null, testo: no ? "" : "Non ancora annunciato al server." };
  const d = new Date(p.ts), o = new Date(ora), hh = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const alle = d.toDateString() === o.toDateString() ? `alle ${hh}` : `il ${d.getDate()}/${d.getMonth() + 1} alle ${hh}`;
  if (p.inCorso && ora - p.ts >= 0 && ora - p.ts < 30e3) return { ok: null, testo: "Mi annuncio al server…" };
  if (!p.ok) return { ok: false, testo: `${p.via ? "Uscita dalla lista non riuscita" : "Annuncio non riuscito"} ${alle}: ${String(p.perche || "non so perché").slice(0, 120)}. Riprovo da solo.` };
  return { ok: true, testo: p.via ? `Tolto dalla lista ${alle}.` : `Annunciato al server ${alle}.` };
}
// La riga `#id` della pagina, seguita: a ogni tentativo nuovo si riscrive.
function annuncioSegui(id) {
  const mostra = async () => {
    const o = await chrome.storage.local.get(["registro.prova", "registro.no"]).catch(() => ({}));
    const r = annuncioRiga(o["registro.prova"], { no: o["registro.no"] === true }), el = document.getElementById(id);
    el.textContent = r.testo; el.hidden = !r.testo;
    el.classList.toggle("ko", r.ok === false);
  };
  chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && (ch["registro.prova"] || ch["registro.no"])) mostra(); });
  return mostra();
}
