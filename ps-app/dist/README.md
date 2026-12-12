# PS Assist — download

**Ultima versione, sempre aggiornata (link fisso):**

- ZIP pronto: https://github.com/mmariomm/EKGAtlas/raw/main/ps-app/dist/ps-assist-latest.zip
- Versione corrente: vedi `VERSION.txt` in questa cartella, o il piè di pagina del pannello.

## Uno zip per tutt'e due (dalla 3.97.0)

- **Link corto:** https://ekg-atlas.whirly.workers.dev/ps (porta allo zip qui sotto)
- ZIP: https://github.com/mmariomm/EKGAtlas/raw/main/ps-app/dist/ps-assist.zip

Dentro, in cima, solo quattro file (tutto il resto sta in `pacchetto\`). Si estrae tutto lo zip, poi:

- `1 - Installa PC completo del medico.cmd` — la build intera, col suo `stampa\installa.cmd` di sempre: l'aiutante di
  stampa e l'estensione in `%LOCALAPPDATA%\PSAssist` (si carica una volta da `%LOCALAPPDATA%\PSAssist\estensione`, e da
  lì si aggiorna da sola e si disinstalla tutta dal telefono);
- `2 - Installa Stampa Infermeria.cmd` — la Stampa Infermeria, col suo «Installa Stampa Infermeria.cmd» di sempre;
- `3 - Disinstalla.cmd` — toglie l'una o l'altra (`installa.ps1 -Togli` di questo zip);
- `LEGGIMI.txt`.

Gli zip di prima restano quelli, con gli stessi nomi: i PC installati si aggiornano da lì.

- `ps-assist-latest.zip` — la build intera (l'aggiornamento automatico dei PC del medico);
- `ps-assist-lettura.zip` — la Stampa Infermeria (l'aggiornamento automatico delle stazioni).

## Come si installa a mano (Chrome/Edge), dallo zip della build intera

1. Scarica lo ZIP dal link qui sopra ed estrailo.
2. Apri `chrome://extensions`, attiva **Modalità sviluppatore**.
3. **Carica estensione non pacchettizzata** → scegli la cartella `extension`.

## Come si aggiorna

Scarica di nuovo lo ZIP (stesso link), sostituisci i file nella **stessa** cartella,
poi premi **"⟳ ricarica estensione"** nel piè di pagina del pannello.

Guida completa e note di sicurezza: `../README.md`.
