# Come si lavora in questo repository

## Fable pensa, Opus 5.5 fa (regola di default)

Deciso dal medico il 5 dicembre 2026, e vale da allora: **Fable solo dove serve davvero,
Opus 5.5 per tutto il resto.** Non è per risparmiare token: è per usare il modello di punta
solo sul lavoro che lo richiede.

1. **Lead / orchestratore — Fable** (il modello della sessione). Tiene per sé soltanto:
   capire la richiesta, pianificare e spezzare il lavoro, le decisioni di architettura, la
   diagnosi dei problemi difficili, il giudizio su quello che torna dai sub-agent, e parlare
   col medico.
2. **Tutto il resto — sub-agent Opus 5.5.** Scrivere e modificare il codice, le prove, le
   schermate, leggere i sorgenti e i registri in lungo, le ricerche nel repository, i giri
   di build, il lavoro meccanico di un rilascio. Ogni sub-agent si lancia con lo strumento
   `Agent` e **`model: "opus"`**, sempre: niente Sonnet, niente Fable per i sub-agent. Riceve
   un compito delimitato, con i file e le regole che gli servono.
3. **Verifica — di nuovo il lead.** Rilegge il risultato (il diff, i numeri, le immagini),
   cerca i casi limite, decide se va o se torna indietro.

Più sotto-compiti indipendenti si lanciano **nello stesso messaggio**, così girano in
parallelo.

**Cosa il lead fa ancora da sé.** Solo quello che è parte del decidere o del verificare e
costa due comandi: guardare un diff, un `git merge` di un lavoro già riletto, leggere
l'esito di un giro. Se diventa più di così — una modifica al codice anche piccola, una
caccia in un registro, una prova da adeguare — va a un sub-agent Opus 5.5.

Nota pratica: il modello **della sessione** lo sceglie il medico con `/model` (o aprendo la
sessione): io non posso cambiarlo. Se la sessione gira su Opus 5.5, la regola per i
sub-agent non cambia: `model: "opus"`.

## Il progetto

Il lavoro vero sta in `ps-app/` (PS Assist, estensione Chrome MV3 + bookmarklet per il
Pronto Soccorso). Sorgente unico `ps-app/src/core/` (frammenti, in ordine in `tools/frammenti.mjs`) → `extension/content.js` e
bookmarklet via `npm run build`. `npm test` fa girare tutta la suite; `npm run dist`
rifà lo zip. Le regole di sicurezza sono in `ps-app/README.md` — si leggono prima di
toccare il motore delle richieste.

## I Miei Turni

La pagina dei turni del PS non sta più qui: vive nel suo repository privato,
`mmariomm/imieiturni`. Non va riportata dentro EKG Atlas e non va agganciata al suo deploy —
contiene nomi reali di colleghi, e questo sito è pubblico.
