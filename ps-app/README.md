# PS Assist — richieste Pronto Soccorso in un click (SA4PSO)

Ricostruito **da zero** (agosto 2026) dopo un re-audit completo delle pagine reali salvate di SA4PSO.
Sostituisce il vecchio script v0.6 ("un esame per ricaricamento di pagina") con un motore molto più
semplice e robusto: guida il server con le **stesse identiche richieste dei click manuali**, tutto da una
sola pagina, verificando ogni passaggio prima del successivo.

> **In sintesi per il medico**: dalla pagina del paziente scrivi il quesito, tocchi i profili
> e gli esami, premi un bottone. La richiesta viene creata, gli esami aggiunti e
> verificati uno a uno nel carrello, e atterri sulla pagina esami reale per premere **Conferma**
> (o lasci che la prema lui, subito: il tuo click su «Conferma e stampa» è la decisione). Dopo la conferma
> ogni foglio compare **in anteprima**, con la stampante su cui va, e si apre da solo il
> **dialogo di stampa** del browser: etichette (etichettatrice), poi lista esami (stampante
> normale) — con la **stampa automatica** niente anteprima né dialogo: escono da sole, e la
> striscia dice dove. Intanto il pannello resta una **striscia nell'angolo** che dice a che punto è; se
> qualcosa va storto diventa rossa e ti lascia sul carrello: lo finisci a mano, o **↻ Riprova i
> mancanti**, o **Svuota il carrello e ricomincia**. Con l'estensione gli esami li manda una
> **scheda di sottofondo** che si apre e si chiude da sola: tu cambi pagina quando vuoi, la
> striscia ti segue, e le etichette si stampano nella scheda dove sei. Con la **stampa
> automatica** (Windows, cartella `stampa/`, senza amministratore) niente dialogo: ogni foglio
> va da solo alla sua stampante — etichette all'etichettatrice, il resto all'A4 — anche se
> l'ordine parte dal telefono e davanti al PC non c'è nessuno.

---

## Installazione (Chrome / Edge, PC ospedale)

Il modo più semplice nel 2026 è l'**estensione dedicata** (niente Tampermonkey: da Chrome 138+ i
gestori di userscript richiedono anche il toggle "Consenti script utente" per estensione — un
passaggio in più che qui non serve).

1. Scarica il progetto da https://github.com/mmariomm/EKGAtlas (**Code → Download ZIP**, branch
   `main`), estrai: ti serve solo `ps-app/extension`.
2. Apri `chrome://extensions` (o `edge://extensions`).
3. Attiva **Modalità sviluppatore** (interruttore in alto a destra).
4. Premi **Carica estensione non pacchettizzata** e seleziona la cartella `ps-app/extension`.
5. Apri SA4PSO: il pannello blu appare in alto a destra sulle pagine di paziente, Nuova
   Richiesta ed esami, **intestato col nome del paziente** su cui stai lavorando (anche da
   minimizzato, così sai sempre per chi stai ordinando). Sulla **lista del pronto soccorso**,
   dove non c'è un paziente aperto, il pannello non mostra alcun esame: lì non si può ordinare.
   La pill c'è su **ogni pagina** del gestionale (la dimissione, le terapie, le stampe, /sa4rcs/…): sulla pagina di un paziente noto apre i suoi Esiti, altrove il tabellone; da lì non si ordina.
   Fuori da /sa4pso/ è solo la pill (niente letto né scritto della pagina); le schede di sottofondo e i PDF restano senza.
   Si **trascina** dall'intestazione e si **ridimensiona** dall'angolo in basso a sinistra
   (posizione e misura restano memorizzate; doppio click sull'intestazione o sull'angolo per
   tornare a com'era). La pill — con la striscia, i suoi bottoni e le righe dei fogli sotto — e la
   finestra stanno **sempre tutte dentro la pagina che si vede**, contro la sua larghezza vera (senza la
   barra di scorrimento), a 8 px dal bordo: a ogni disegno e a ogni cambio di misura o di zoom si riparte
   dalla posizione voluta e la si sposta il meno possibile; quella salvata (da una finestra più larga, o
   trascinata) non cambia, e tornati su una finestra larga è di nuovo lì. Il testo lungo della striscia
   va a capo o finisce coi puntini. (3.97.1: a zoom 150% una pill salvata a destra finiva oltre il bordo.)

**Perché "si aggiorna" a ogni pagina?** Il gestionale è un'app anni 2000: OGNI click ricarica
l'intera pagina — nessuna estensione può impedirlo. Il pannello però **si ricostruisce identico**:
quesito, esami selezionati, sezioni aperte e posizione tornano come li hai lasciati (per lo
stesso paziente, nella stessa scheda), quindi in pratica non te ne accorgi.

**Si aggiorna da sola, senza che tu tocchi niente.** Con la stampa automatica installata
(`stampa\installa.cmd`, qui sotto) l'estensione si carica **una volta** da
`%LOCALAPPDATA%\PSAssist\estensione` (ce la copia `installa.cmd`, e lo dice). Da lì:
- **guarda** `VERSION.txt` su GitHub al più ogni sei ore;
- **scarica** lo zip di una versione più nuova **una volta**, quando il PC non è occupato: lo
  controlla (stessa versione, stessa chiave) e lo tiene sul PC;
- **applica** (ci prova ogni quarto d'ora): l'aiutante di Windows mette la cartella nuova al posto
  della vecchia (che resta in `estensione.prima`) e l'estensione si ricarica, senza riavviare Chrome
  e senza amministratore. **Anche con il gestionale aperto**: le schede già aperte mostrano
  **«Ricarica la pagina»**, un tocco quando vuoi (la pagina non si ricarica mai da sola: lì può
  esserci un testo non mandato). Fino a quel tocco quelle schede non rispondono al telefono, che lo
  dice: «PS Assist si è aggiornato: sul PC tocca «Ricarica la pagina»»;
- **la ferma** un ordine in corso o in coda (anche dal telefono), una stampa o un foglio che arriva
  sulla stazione di stampa, un comando del telefono che lavora in una scheda (valori, cartella,
  terapia, accettazione), il **telefono in uso** (una sessione aperta o finita da meno di 10
  minuti), una registrazione (anche quella automatica che sta per salvarsi), un **testo non
  salvato** in una scheda del gestionale (una cartella, una dimissione riscritta, la terapia a metà,
  il pannello). Nel dubbio (una scheda non risponde) aspetta; una scheda dove PS Assist non entra
  (la pagina d'errore di Chrome, un PDF) non la ferma. Un ordine premuto mentre l'aiutante scambia
  la cartella non parte: **«Non partita»**, si rifà dopo la ricarica; intanto non partono nemmeno
  «Conferma di nuovo», una stampa o un PDF dal telefono, e un giro nella scheda aspetta;
- **subito prima dello scambio** rilegge `VERSION.txt`: se lì c'è ormai un'altra versione (quella di
  prima ritirata, una correzione) non scambia, butta lo zip e scarica quella al giro dopo;
- **se va storto** (lo zip sbagliato, l'aiutante che dice di no o non risponde) quella versione
  aspetta **sei ore**, mai un tentativo a ogni giro. Se l'aiutante non risponde non si ricarica
  (potrebbe essere a metà della copia): dopo, gli chiede che cosa c'è nella cartella, e se è già la
  nuova si ricarica e basta.

Non c'è né un puntino né «Aggiorna app» né «Ricarica»: niente da toccare. Se la versione nuova non
parte, doppio clic su `ripristina.cmd` in `%LOCALAPPDATA%\PSAssist\stampa` e ⟳ in
`chrome://extensions`: quella versione non torna da sé (`aggiornaApplicata` ricorda l'ultima messa),
una più nuova sì. Senza aiutante, o caricata da
un'altra cartella, non si aggiorna da sé: il ⋯ lo dice, in fondo, e come rimediare (sostituire i file
nella STESSA cartella e ⟳ in `chrome://extensions`).
Per sapere se c'è una versione nuova PS Assist legge, al più ogni sei ore, `VERSION.txt` da
`raw.githubusercontent.com` (e lo zip, una volta per versione): richieste senza cookie e senza dati,
l'eccezione dichiarata nella regola 9.

**Stampa automatica** (facoltativa, Windows, niente admin): etichette all'etichettatrice e il resto
all'A4, senza dialogo. Prima si avvisa l'IT, poi si installa una volta dalla cartella `stampa`
dello zip estratto — i passi in [`stampa/README.md`](stampa/README.md) — e si sceglie dal
pannello, menu **⋯ → Impostazioni**.

**L'ID dell'estensione è fisso**: `jhhlgabilanhhnncahahclcjbefaofij`, in Chrome e in Edge, da
qualunque cartella (viene dalla `"key"` del manifest). Spostare la cartella non rompe niente.
**Una volta sola**, passando da una versione che non l'aveva (fino alla 3.52), l'ID cambia e la
memoria dell'estensione ricomincia da zero: vanno rifatte le stampanti, l'indirizzo del portale
(col suo permesso) e, se lo usi, il Ponte; l'archivio delle schede cliniche e i referti salvati
si ricostruiscono rileggendo i pazienti. Quello che sta nella pagina del gestionale (pazienti,
stanza, «Da fare») resta. Se dopo ⟳ in `chrome://extensions` l'ID non è quello, rimuovi PS
Assist e caricala di nuovo («Carica estensione non pacchettizzata»).

### E se non posso? (PC bloccato dall'IT, niente admin)

- La **Modalità sviluppatore NON richiede i permessi di amministratore di Windows**: è
  un'impostazione del profilo browser, normalmente disponibile a qualunque utente. Se però
  l'interruttore è grigio o assente, è una **policy aziendale** del browser (si vede in
  `chrome://policy`, voci tipo `ExtensionSettings` / `ExtensionDeveloperModeSettings`) — e lì
  nessun trucco locale la scavalca.
- **Piano B che funziona sempre, zero installazione: il bookmarklet.**
  1. Apri il file `ps-app/bookmarklet/ps-assist.bookmarklet.txt` e copia **tutto** il contenuto
     (inizia con `javascript:`).
  2. Crea un preferito qualsiasi nella barra dei preferiti → tasto destro → **Modifica** →
     incolla il testo copiato nel campo **URL** → nominalo `PS Assist`.
  3. Su ogni pagina SA4PSO, **un click sul preferito** fa comparire il pannello. Unica
     differenza dall'estensione: dopo un cambio pagina (es. dopo la Conferma) va ricliccato —
     conferma, ripresa del giro e stampa ripartono al click, perché i passaggi di
     consegna vivono nella scheda. Per lo stesso motivo qui il browser continua ad avvisare
     prima di lasciare una pagina mentre il giro sta mandando: senza un click nessuno lo
     riprenderebbe.
- A regime, la strada pulita è chiedere all'IT di consentire l'estensione (cartella locale o
  allowlist aziendale).

---

## Installare la stampa in Infermeria

Sul PC dell'infermeria non serve PS Assist intera: basta la **stazione di stampa**, una build a
parte, «**PS Assist · Stampa Infermeria**». Riceve dal PC del medico le etichette e i fogli A4
degli ordini e li stampa sulle stampanti dell'infermeria, da sola, **finché Chrome è aperto**:
nessuna pagina da tenere aperta. Niente all'avvio di Windows, nessun collegamento sul desktop.
Dalla 3.99.3 (richiesta del medico) fa altre due cose, e solo quelle:

- **Gli esami nel gestionale** — l'interruttore **«Tabella esami nel gestionale»** sulla pagina
  della stazione (spento finché non lo si accende): sulla pagina di un paziente, la **Tabella esami
  con la sola scheda «Esami»**, in sola lettura, **con l'accesso di chi è nel gestionale** (il login
  dell'infermiera). All'apertura legge i valori dalle **finestre Risultati** che la pagina indica (la
  regola di sempre: tutta la tabella, «mancano i risultati di…», un solo stile); i referti (RX, ECG,
  consulenze) li elenca con lo stato che dice il diario («in corso», «refertato alle…») e li legge
  **solo quando l'infermiera preme «⭳ Carica i referti»** su quel paziente (quelli non ancora salvati
  su quel PC, col lettore di sempre e il controllo dell'identità, regola 18): poi il testo nella
  riga e «Apri» nel visore, senza «Stampa». Un referto che sta nel portale non si legge da qui:
  «Il referto si apre dall'icona del gestionale». Niente Richieste, niente Farmaci, niente pannello,
  niente pill, niente anteprime sulle icone, niente «Aggiorna da solo», niente telefono.
- **La mappa condivisa** — se il medico l'accende per quella stazione (sul suo PC: Impostazioni →
  Stazione di stampa → **«Mappa condivisa»**, spenta di default), la pagina della stazione ha una
  vista **«Mappa»**: la stessa mappa del PS del medico (letti, aree, nome, triage), dove
  l'infermiera trascina un paziente nel suo posto. Lo spostamento si vede subito «⏳ in attesa»;
  lo fa il PC del medico al giro dopo (pochi secondi), coi controlli della coda del telefono — se
  intanto qualcuno l'aveva cambiato: «**Non applicata:** <motivo>», e il paziente torna dov'era.
  Col PC del medico lontano: «non aggiornata dalle HH:MM», e non si trascina; dopo 2 minuti senza
  una mappa nuova i nomi spariscono («Mappa non aggiornata», finché ne arriva una), e uno spostamento
  che il PC del medico non ha fatto si toglie: «Spostamento non fatto: il PC del medico non rispondeva».

1. **Installa.** Scarica `ps-app/dist/ps-assist-lettura.zip` (o solo
   `ps-app/infermeria/Installa Stampa Infermeria.cmd`, tasto destro → «Salva link con nome») e fai
   doppio clic su **«Installa Stampa Infermeria.cmd»**: anche da dentro lo zip, senza
   amministratore. Mette l'aiutante di stampa e SumatraPDF (come `stampa\installa.cmd`) e
   l'estensione in `%LOCALAPPDATA%\PSAssist\estensione`; quello che non trova accanto lo scarica
   da GitHub.
2. **Caricala in Chrome, una volta.** Alla fine si apre `chrome://extensions` e il percorso è già
   copiato: «Modalità sviluppatore» → «Carica estensione non pacchettizzata» → Ctrl+V → «Seleziona
   cartella». (È il solo passo a mano: senza amministratore Chrome non lascia caricare un'estensione
   da uno script.) Si apre da sola la pagina della stazione.
3. **Collegala e scegli le stampanti.** Sull'iPhone: **⋯ → Scansiona il QR** sul QR della pagina, e
   «Collega». Poi Etichette e A4, con **Prova**. La pagina si chiude: si riapre dall'icona di PS
   Assist.
4. **Togliere:** doppio clic su **«Disinstalla Stampa Infermeria.cmd»**, poi «Rimuovi» in
   `chrome://extensions` (si apre da sola).

Gli stessi passi, per chi apre lo zip, sono in `LEGGIMI.txt` in cima allo zip.

**Com'è fatta.** Stesse sorgenti della build completa, con una **bandiera** (`extension/sola-lettura.js`:
`PSA_SOLA_LETTURA`, `PSA_SOLO_STAZIONE` e, dalla 3.99.3, `PSA_INFERMERIA` a `true`) e un **manifest a
parte** (`tools/lettura.mjs`): un nome suo, la **chiave fissa della mini** (id
`afheakecoidbgjomgfnjmnkblgfhehbl`), **un solo content script e un solo host**: il gestionale
(`https://smarthealth.multimedica.it/*`, con le stesse esclusioni della build intera:
`jasperserverSAN/*`, `UploadDownload/*`), con `sola-lettura.js` e `content.js` e nient'altro — niente
portale clinico, niente SISS, niente visualizzatore, niente registratore, niente diario delle icone,
niente ricetta, niente traccia, nessun host facoltativo, nessuna risorsa per le pagine; gli stessi
permessi di prima. L'icona e le Opzioni aprono `stazione.html`. Nel gestionale `content.js` parte da
**`bootInfermeria`** (80-avvio.js), prima di tutto il resto: costruisce solo il modello che la Tabella
legge (nessun pannello), e ogni richiesta passa dalla **porta** `infPorta` (05-utili.js, regola 9). Il
service worker non carica il ponte del telefono (`ponte-sw.js`), «Aggiorna da solo» (`segue-sw.js`), il
registratore, il diario delle icone, «Vedi» (`immagine-sw.js`), i pin (`appunti-sw.js`), l'etichetta
libera, la ricetta né la traccia, e accetta solo un **elenco esplicito** di messaggi (`BG_INF_TIPI` in
`bg.js`): tutto il resto è rifiutato prima di ogni ascoltatore. Nella copia
non ci sono le pagine del telefono (`ponte.html`, `azione.html`). La pagina mostra solo il QR, le
due stampanti con la prova e lo stato (collegata dalle…, in linea, il PC del medico collegato,
l'ultimo foglio). La stazione sta sul ripetitore **sempre**, finché Chrome è aperto e lei è
collegata (`staSempre` in `stazione-sw.js`): una presa sola nel documento fuori schermo, col
battito a cui risponde il ripetitore da sé — nessuna riconnessione a vuoto. Si prepara con
`npm run dist`: `dist/ps-assist-lettura.zip` (il nome di sempre), con in cima i due `.cmd` e
`LEGGIMI.txt` (da `infermeria/`).

**Uno zip per tutt'e due** (3.97.0, richiesta del medico): `dist/ps-assist.zip`, link corto
`https://ekg-atlas.whirly.workers.dev/ps` (`public/ps/index.html`, un rimando e basta). In cima solo
`1 - Installa PC completo del medico.cmd`, `2 - Installa Stampa Infermeria.cmd`, `3 - Disinstalla.cmd` e
`LEGGIMI.txt` (da `unico/`); il resto in `pacchetto\completo` (extension + stampa, come
`ps-assist-latest.zip`) e `pacchetto\infermeria` (come `ps-assist-lettura.zip`). I tre `.cmd` guardano che
i file ci siano («Prima estrai tutto lo zip, poi riapri questo file», se no) e chiamano gli installatori di
sempre: `stampa\installa.cmd` (la build intera va così in `%LOCALAPPDATA%\PSAssist\estensione`, non si
carica dalla cartella estratta), «Installa Stampa Infermeria.cmd», `installa.ps1 -Togli`. Gli altri due zip
restano quelli (i PC si aggiornano da lì). `tools/unico.mjs`, `tools/verifica-build.mjs`,
`test/nodo/zip-unico.mjs`.

**Fino alla 3.87 era la mini «Lettura e stampa»**, anche un PC di sola lettura per l'iPhone. Quel
ruolo non c'è più. Una mini già installata **si aggiorna da sola** in questa (stessa chiave, stesso
zip): il collegamento della stazione e le stampanti restano; l'iPhone associato a quel PC come
«sola lettura» si scollega, una volta.

---

## Uso quotidiano

**Due forme, un tocco per passare dall'una all'altra.** Aperto, il pannello è una **finestra al
centro che prende l'85% dello schermo, ma mai più larga di 1150 px** (su uno schermo grande sarebbe
una lenzuolata): intestazione e schede restano ferme, e non si spostano di lato cambiando schermata; scorre solo il
contenuto, che sta su una colonna comoda da leggere (valori e stanza usano tutta la larghezza).
La sposti dall'intestazione, la ridimensioni da **qualsiasi bordo o angolo**; **doppio clic**
sull'intestazione o sull'angolo la rimette al centro, nella misura di partenza. Una finestra che
hai spostato o ridimensionato, e **Affianca**, restano come le hai messe. **—** la riduce alla **pill**, che
resta dove la trascini; il mouse fermo sulla pill (o un tocco) riapre la finestra dove l'avevi lasciata
(vedi *Forma*). Per usare il gestionale sotto, si riduce alla pill: la finestra lo copre quasi tutto, apposta.

**Forma.** **Impostazioni → Il pannello: Al passaggio · Affianca** (`forma` nella memoria
dell'estensione: ogni scheda del gestionale la segue subito; il reset la lascia). **Al
passaggio** è la forma di partenza (l'ha chiesta il medico): il mouse fermo sulla pill per un quarto di
secondo (chi ci passa sopra e basta non la apre) apre la finestra senza togliere la tastiera al
gestionale, e mezzo secondo dopo che il mouse è uscito la richiude — non con il cursore o del testo non
mandato in un campo del pannello, esami scelti, un ordine in partenza o in coda, un giro andato storto,
un trascinamento, il menu ⋯, la lista Da fare o un «Sposta in…» aperti, la Modifica della stanza, la
pagina dell'iPhone (⋯ → iPhone: il mouse dentro non si vede, e col QR la mano va al telefono).
Ripassando si riapre **dove eri**: la stessa schermata, scorsa allo stesso punto. Un clic sulla pill (che
resta, sopra la finestra, e si trascina anche lì; se copre ⋯ e — quelli si fanno in là) la fissa, un
altro la libera, Esc la chiude; la pill che ricompare sotto il mouse fermo non si riapre da sola; col
dito un tocco apre e un tocco chiude. Un clic sulla pill ridotta la apre già fissata: è la «Finestra» di
prima, che non c'è più (chi l'aveva ritrova Al passaggio). **Affianca**: la finestra in una colonna a
destra (il 36% dello schermo), col gestionale visibile a sinistra; si apre e si chiude con un tocco, si
sposta e si ridimensiona (chi aveva «Colonna», o la Finestra messa lì, la ritrova). In tutt'e due **F2**
(non mentre scrivi nel gestionale) la apre **sui Pazienti, col filtro pronto** — F2 · lettere · Invio
apre un paziente — e la richiude. Col preferito (bookmarklet) Impostazioni non c'è: resta Al passaggio.
**Tabellone** (⋯, o la sua icona accanto al ⋯ sulla lista) apre la pagina `tabellone.html` dell'estensione: lo stesso
tabellone a tutta pagina, da fissare o sul secondo schermo. Disegna da uno specchio delle sole
chiavi del tabellone che le schede del gestionale tengono in `chrome.storage.local` a ogni
cambiamento; un tocco su un paziente porta davanti la scheda del gestionale (mai quella di un
ordine) e le fa caricare l'indirizzo **suo**, quello che il gestionale ha dato; un letto spostato lo
scrive quella scheda, nella memoria di sempre. Dal tabellone non si ordina; senza gestionale aperto
si guarda soltanto («—»).

**Si apre da solo solo quando serve.** Una pagina raggiunta cliccando nel gestionale mostra la
pill: lì stai lavorando tu. La finestra si apre da sola quando la pagina l'ha aperta il pannello
(un paziente scelto dall'elenco, Richieste…) o quando ha qualcosa da dirti (un avviso). Un
**giro di esami** no: dalla spedizione alle etichette parla la striscia nell'angolo, e la
finestra la apri tu con un tocco. **Esc** o un clic fuori la riducono; dopo **Copia** si riduce da sola e la pill dice
«✓ Copiato · incolla». Il menu **⋯** è a sezioni, ognuna col suo titolo piccolo, le voci corte due
per riga, ognuna con la sua **icona** (grigia, 16 px) accanto alla parola — salvo iPhone 📱 e Registrazioni ●, che hanno la stessa emoji del menu del telefono; una sezione che su quella
pagina non ha voci non c'è. Ci sta solo quello che serve durante il turno:
- **Paziente** (sulla sua pagina): **Terapia** (solo con l'estensione), **Stampa
  le richieste**; **Apri SISS prescrizioni** sta solo nelle Dimissioni, dove serve;
- **Strumenti**, quelli clinici: **Tabellone** e **iPhone** (il Ponte; solo con l'estensione),
  **Consegne** (vedi sotto); in fondo, sulla stanza, **Modifica la
  stanza**;
- **Questo PC**: **Impostazioni** (una voce, l'ingranaggio, una pagina sola: la forma del pannello,
  le stampanti, la stazione di stampa, l'indirizzo del portale, l'iPhone); dove stampano gli
  ordini si sceglie toccando la **stampantina** in alto nel pannello (**Questo PC · locale** o la
  stazione, solo se ce n'è una collegata: vedi «Stazione di stampa»);
  **Registrazioni** (vedi «Registrazioni») e per ultimo, da solo sulla sua riga e in rosso,
  **Dimentica i dati…** (l'unico comando che cancella: vedi «Chi c'è, e chi è stato dimesso»);

e in fondo la versione (e, solo se la versione nuova da qui non si può applicare, una riga che dice
come rimediare). Le schermate che si aprono dal ⋯ (Consegne, Registrazioni, iPhone, Terapia) dicono dove sei: al posto delle schede **«‹ [icona] Nome»**, e ‹ (o
Esc) torna alla scheda da cui eri venuto. (Il Cronometro e i Riferimenti non ci sono più: i tempi che
il cronometro teneva se ne vanno dalla memoria da soli.)

**Consegne** (menu ⋯), per il cambio turno: una riga per paziente, nell'ordine del tabellone —
`OBI 2 · ROSSI M. 68 · in PS 3h40 · Aperti: Lab 50′, RX 1h40 · Da fare: 13:30 tropo; chiamare la figlia`:
il posto, COGNOME N. ed età, da quanto è in PS, quello che aspetta (per tipo, col tempo, come la
riga corta del tabellone; «(letto 11:02)» se la lettura è vecchia) e le cose da fare aperte.
**⧉ Copia** mette le stesse righe negli appunti, in testo; **Stampa** le manda al dialogo di stampa
del browser da una cornice invisibile (niente scheda nuova), e solo al tocco: portano dei nomi.
Usa quello che il tabellone sa già: niente da leggere, niente di salvato.

Il pannello ha quattro schermate, in **una fila di schede** sempre in cima e nell'ordine in cui si
lavora: **Richieste · Esiti · EO · Dimissioni** (sulla lista del pronto soccorso, dove
non c'è un paziente: **Pazienti · EO · Dimissioni**); i moduli di consenso stanno nelle Dimissioni. Il paziente + episodio stanno nell'intestazione (anche da minimizzato). Sulla pagina «Storico dati clinici»
del portale clinico non c'è pannello: solo una striscia che dice cosa ha letto.

**Due identificativi, su ogni scheda.** L'intestazione dice `ROSSI MARIO · 68 M · ep. 700001 · OBI 1`
— nome, età e sesso (dal riquadro del paziente, se no dal codice fiscale), episodio, posto nella
stanza — anche in **Dimissioni**. Sotto, una riga sola, solo quando c'è qualcosa: le **Allergie**
del gestionale parola per parola, in rosso (`Allergie: nega` se è spuntato «Nega/Non
riferisce»; `Allergie: non lette` se la pagina non le ha lette, `Allergie: non compilate` se il campo c'è ma è vuoto e «Nega» non è spuntato — mai «nessuna») e il riquadro
**Attenzione**, com'è. Le azioni che escono dal pannello nominano il paziente: «**Conferma per
ROSSI M. · 68 M · 6 esami**», «✓ Copiato · ROSSI M.», e la stampa («Stampa 1 di 3 — Etichette ·
ROSSI M. · 68 M»).

### Pazienti (‹ in alto a sinistra)

Aprire un paziente **dal gestionale** porta ai suoi **Esiti**, perché è quasi sempre quello che si
va a fare; ordinare è un tocco più in là — **Richieste** è sempre in cima. Dal pannello, sceglierne
un altro **carica la sua pagina**: il pannello non mostra mai i dati di un paziente diverso da
quello che hai davanti. Il pannello parte da qui solo sulla lista del pronto soccorso, dove non c'è
un paziente aperto; sulla scheda di un paziente parte dagli **Esiti**.

**Il tabellone: in alto le mappe, sotto la lista.** In cima **Alta | Bassa | Entrambe** (i nomi
delle due mappe) e un piccolo **⟳**. *Entrambe*: le due mappe affiancate se lo spazio è largo, una
sopra l'altra se no; sempre in scala, **mai da scorrere di lato**. La scelta resta; finché non ne
fai una, si vede la mappa dell'area in cui lavori. Accanto, **Mappa | Lista | Da fare** (resta). *Da fare*: al posto di mappe e lista, il Da fare di tutti, largo — il generale in cima e poi ogni paziente col suo cognome e il posto (un clic lo apre; passandoci sopra, **+** scrive la prossima nota per lui nello stesso campo). *Mappa*: sotto le mappe la **lista** ha solo chi **non ha ancora un posto** (gli altri sono sulla mappa).
Sempre in vista, in Mappa e in Lista, il **Da fare del tabellone**: accanto alle mappe quando c'è posto,
sopra quando la finestra è stretta — una **colonna sola**, cinque righe al più e poi scorre, così le
mappe non perdono altezza; **Da fare ▾** lo riduce a una barra sottile (e lo ricorda). Una voce, una
riga: `○ 11:42 tropo… ✕`. In cima il **generale**, di nessun paziente: nel campo «Da fare generale…» si scrive e **Invio** aggiunge
(`dafare.generale.v1`, in questo browser e nello specchio del tabellone, mai al telefono; non scade,
una voce spuntata se ne va dopo 5 minuti; «Dimentica i dati…» lo porta via). Sotto, le cose da
fare di **ogni paziente**, nell'ordine del tabellone (l'area, poi l'ordine del gestionale): il
**COGNOME** in grassetto una volta, a sinistra, sulla prima delle sue voci, e le altre sotto; sono le
stesse della sua lista. Dappertutto **un tocco sul testo lo modifica** (Invio salva, Esc lascia
com'era), **✕** (passandoci sopra; al tocco c'è sempre) cancella, la spunta tonda la fa.
*Lista*: niente mappe, **tutti** quelli della vista, per area (Alta, Bassa, OBI, Codici minori) e nell'ordine della lista del gestionale (l'ultima letta intera), col posto in una pillola dopo il nome. La lista prende
quello che le serve, al massimo poco meno di metà, poi scorre dentro. In fondo, chiusi, gli
**Archiviati**.

**Chi va dove** lo dicono l'area e il triage, sullo stesso elenco (non sono liste diverse):
**Alta** = l'area Alta + l'OBI **rosso** o **arancione**; **Bassa** = Bassa, Codici minori e l'OBI
**azzurro, verde o bianco**. L'OBI senza triage sta in tutt'e due, con la **striscia grigia**, e così
chi non ha ancora un'area (o ne ha una che il programma non conosce): nessuno sparisce. *Entrambe*:
tutti. Chi sta in un letto di una mappa si vede nella lista di quella mappa anche se l'area dice
l'altra.

**La riga** dice poco, sempre nello stesso posto: la striscia del **triage**, **nome ed età**, il
**posto**, **da quanto è in PS** (l'ingresso, dalla lista dell'area o dalla smart: «3h40»), il
**cuore** dei parametri vitali e tre segni, **Lab · ECG · RX**, ognuno col suo stato: **grigio** =
chiesto e in attesa, col tempo dalla richiesta («Lab 50′»); **ambra** = tornato in parte («RX
1/2»); **verde** = tornato tutto («Lab ✓»); mai chiesto = niente. Poi l'icona **Da fare** col numero
delle cose aperte, **▾** per scegliere il posto senza trascinare e, passandoci sopra, la **✕** per
toglierlo dall'elenco. **Niente valori e niente testo** nella riga (nemmeno il post-it): quelli
nella scheda che si apre passando sul nome. Ogni cosa ha la sua colonna, uguale per tutte le righe;
una colonna che nessuno usa non occupa niente. L'**episodio precedente** sta in fondo, in grigio, e
nella stanza non va. Nella colonna stretta il nome sta da solo sulla prima riga, il resto sotto.

**La scheda al passaggio.** Il mouse fermo un quarto di secondo **sul nome** (nella riga) o **sul
letto** apre una scheda da leggere — non prende il clic (sotto, il clic apre il paziente come
sempre; ▾ e «Sposta in…» restano), non copre mai il suo letto, si chiude uscendo. Righe solo se
hanno qualcosa, in quest'ordine: `▌ROSSI MARIO 79 M · Rossa · 3h40` · `♥ NEWS 8 · SpO2 88 · FC 132`
(i parametri fuori norma) · i **valori fuori range** dell'ultimo prelievo, `K 5,9↑ Hb 9,1↓` · **ECG**
(`✓ 10:02 «le prime parole del referto»`, o `40′` in ambra) · **RX** (`RX addome 40′`, `RX torace ✓
«…»`) · le sue **cose da fare** aperte, tutte. Valori e referti scritti vengono dalla scheda clinica del paziente (estensione), solo da
quest'ingresso in PS (o dalle ultime 24 ore), con la stessa regola d'identità degli Esiti. Passando
su una riga, il suo letto si accende (e viceversa).

**Il cuore dei parametri vitali** apre la riga di stato, nella lista, nel letto (solo l'icona) e nell'intestazione
accanto agli identificativi: **♥ rosso** se un parametro da solo è nella fascia rossa del NEWS2 —
SpO2 ≤91 (una soglia per tutti), FR ≤8 o ≥25, PAS ≤90 o ≥220, FC ≤40 o ≥131, T ≤35,0, coscienza
non A all'ACVPU o GCS <15 — o se il NEWS2 fa 7 o più; **♥ ambra** per NEWS2 5–6; niente altrimenti.
Accanto al cuore il NEWS2 e i parametri fuori norma (al massimo due, il più lontano prima: «♥ NEWS 7 · SpO2 88»); nel letto solo l'icona.
Il passaggio del mouse elenca le righe dei parametri con l'ora, l'ultima in alto.
Viene dalle righe dei parametri della **pagina del paziente** (`<tr id="VAMI">`: l'ora, poi
«SATURIMETRIA: **96**» e così via; ci sono anche quelli del triage): conta **la riga più recente**
che porta un parametro, quindi il triage solo finché è l'unica; un parametro che quella riga non ha
non si prende da una riga più vecchia e non si inventa — si conta su quello che c'è. **Non lampeggia**: quando
compare fa un impulso solo, di un secondo (nemmeno quello se il sistema chiede meno movimento), poi
resta fermo. Dopo **4 ore** senza una riga più nuova diventa vuoto, con le ore: **«♡ 5h»**. Si legge
con la pagina del paziente, come lo stato degli esami (anche col ⟳, per chi hai aperto in questo
turno): un paziente mai aperto non ha cuore.

**Lo stato degli esami**, su ogni riga: `Lab 3/6 50′` `ECG ✓` `RX 0/1 1h20 ●` — un pezzetto per
tipo, sempre in quest'ordine e ognuno **tinto col colore della sua sezione negli Esiti** (Lab
verde, ECG viola, Imaging magenta); dentro, tornati su chiesti, e se qualcosa aspetta da quanto aspetta il più vecchio: neutro, poi
**ambra**, poi **rosso** (laboratorio 60′/120′, ECG 15′/30′, imaging 90′/180′: le soglie stanno
in cima alla sezione «STATO ESAMI», `src/core/26-stato-esami-vitali.js`). Il **●**, dentro il pezzetto del suo tipo,
dice che è arrivato qualcosa da quando hai guardato i suoi Esiti — nel Lab **rosso** se fra i
valori nuovi non ancora segnati «Letto» ce n'è uno fuori range. Un tipo mai chiesto non c'è; se
non si sa niente non c'è niente (mai un finto 0/0). In un'area, corto: solo quello che aspetta, o
✓. Letto più di mezz'ora fa diventa grigio, e il passaggio del mouse dice «letto alle 11:02» ed
esame per esame.

**Nel letto, solo nome ed età** — niente righe di stato tagliate a metà. In alto a destra, sulla
riga del letto, il **cuore** (solo l'icona) e **un pallino solo**, se c'è qualcosa: **rosso** per
un esame oltre la seconda soglia, valori nuovi **critici** fuori range (solo gli analiti da guardare
per primi: K, Na, Hb, Trop, Lac, pH, Glu, Cr…) o un promemoria passato; **ambra** oltre la prima
soglia o a 15 minuti da un promemoria; **blu** per un risultato nuovo (anche fuori range, se non è critico); un **cerchio
grigio** se qualcosa aspetta e basta. Il resto — esame per esame, il cuore, la prima cosa da fare —
nel passaggio del mouse, e tutto nella riga della lista. Se il letto è piccolo, prima se ne vanno
il nome del letto e i segni; il nome del paziente mai, e senza puntini.
Da dove viene: dalla **pagina del paziente**, quando si apre (dal gestionale, dal pannello, da un
ordine in sottofondo) — ogni richiesta, anche **quelle fatte a mano**, è una riga del gestionale
con l'ora, gli esami e lo stato: un **REFERTO** o la finestra **Visualizza Risultati** = tornato
(anche se qualche valore è ancora parziale), niente = in attesa, annullata = fuori dal conto;
le consulenze non contano, l'ECG sì — e dagli **esami che PS Assist ha messo in carrello**, che
contano «in attesa, ordinati da qui» finché la pagina non elenca la loro richiesta (stesso
numero). Una richiesta ancora da confermare non è un ordine. Ordine e risultato si legano solo
per riga o per numero di richiesta, mai per nome e ora. Niente si legge a tempo: si aggiorna quando
la pagina del paziente si apre (↻ del gestionale compreso, un ordine in sottofondo, il telefono) e
col **⟳** del tabellone, che oltre alla smart **rilegge dietro chi hai aperto in questo turno**
(dodici ore, dal PC o dal telefono): la sua pagina, dal suo indirizzo, un paziente alla volta, mai
mentre un ordine manda esami, e i valori solo se il laboratorio della pagina è cambiato (niente
PDF); la riga, il letto e il pallino «nuovo» si rifanno da soli. Non è «aperto adesso». Chi non hai
aperto in questo turno resta com'è la lista: la sua pagina non si apre senza di te. Il limite: fra un
⟳ e l'altro, un paziente che non apri ha lo stato dell'ultima lettura — per questo il grigio.
**La lista dell'area, invece, lo stato lo porta.** Le pagine di prova dicevano di no, ma la lista vera
dell'Ambulatorio (`MVPG=PsoPazientiAmbulatorio`) ha in ogni riga un gruppo di icone, ognuna un link:
le richieste (`laboratorio.png`, `radiologia.png`, `consulenza.png`, `erogata.gif`, col nome e il codice
degli esami nel titolo, verso `RcsSession.do?…RICHIESTA_ID…`), i documenti (`referto.gif`, `foto.png`,
verso `Sa4ViewerExtRedirect.do?…REFERTO_ID…`), la presa in carico, l'anteprima e icone a orologio
(`0Ora.png`, `3Ora.png`, `6Ora.png`, `12Ora.png`) di cui non sappiamo ancora il significato. La pagina di prova è `esempi-gestionale/lista-ambulatorio.html`
(dati inventati). PS Assist per ora non la usa per lo stato: la osserva soltanto il **diario delle icone
degli esami** (vedi «Registrazioni»), per capire se basta a tenere aggiornati i tuoi pazienti senza
aprirne la pagina.

**La stanza** — una mappa minima, per vedere a colpo d'occhio **dove sta ogni paziente**: i
**letti** e le **sedie** (un paziente ciascuno) e le **aree** senza letto — corridoio, attesa —
dove ne stanno quanti servono. Nelle aree chi ha qualcosa da fare porta l'icona **Da fare** col
numero accanto al nome, e la prima cosa da fare sotto: un tocco sull'icona apre la sua lista, come
nella riga; nel letto c'è il pallino, e la lista si apre dal menu (**Da fare…**).

**Cercare: basta scrivere.** Una lettera, con i Pazienti davanti e il cursore fuori da un campo (o
la **lente** accanto al ⟳, o **F2** da un'altra pagina), apre un filtro sopra la lista, già con quella lettera: la lista tiene solo chi torna, nella stanza gli
altri si spengono. **Invio** apre il paziente se ne torna uno solo; **Esc** (o la ✕) lo toglie.

**La stanza di partenza è quella del PS**, dallo schizzo del medico: da sinistra l'**OBI** (quattro
letti in fila, OBI 4, 3, 2, 1), l'**OSS** (OSS 1 e 2 sopra, OSS 4 e 3 sotto) e la **Sala attesa**,
alta, a destra; la **Sala attesa 2** sotto l'OBI. Le tre stanze sono divise da due celle vuote,
senza muri. Si vede finché non c'è una stanza salvata e si salva al primo cambiamento; una stanza
salvata non viene mai sostituita. Se togli tutto, la stanza resta vuota, con **Disegna la stanza** e
«o riprendi la pianta del PS».

**Le aree.** La lista è divisa per area — **Alta intensità · OBI · Bassa · Codici minori** (un'area
che il programma non riconosce tiene il suo nome) —, ognuna sotto un filo col suo titolo; chi non ha
ancora un'area sta in cima. Chi sta in un'area lo dice **la lista di quell'area nel gestionale**,
quando la apri: chi c'è entra (anche mai aperto), chi non c'è più ne esce; una lista filtrata
aggiunge e basta. Niente si legge da solo. Il **titolo** apre la lista dell'area: se non è la tua,
passa da **PsoPsoImposta**, sceglie l'area nella tendina e preme **Conferma** — quello che faresti a
mano. **Due mappe**: l'**Alta**, dallo
schizzo del medico — in basso il **Box**, i letti **3, 2, 1** e la **Rossa** (Box e Rossa: un letto
nella sua cornice), sopra le **sedie** (tre in fila, la quarta sopra la Rossa), in alto a sinistra le
due barelle di **Attesa barellati** —, e la **Bassa**, quella del PS (OBI, OSS, sale d'attesa).
Ognuna si ritocca con **Modifica** (una alla volta: quella della vista; con *Entrambe*, quella
dell'area). Un paziente ha un posto solo: messo in una mappa, lascia l'altra.
**Chi aspetta al Triage** (la scheda «Triage» della lista smart, quella del telefono) e non è fra i
pazienti sta, di partenza, nella **Sala attesa** della Bassa, col nome corto e «al triage»: un posto di
partenza, mai scritto. Si trascina come gli altri (un tocco non apre niente: non ha una pagina nostra);
portato su un letto o in un'area, quel posto si scrive e vince. Chi è già fra i pazienti ha il suo posto
(o la lista) e non si sposta mai da qui. La lista del Triage letta più di 30 minuti fa non conta.

**Segue il gestionale** (sempre: non c'è più l'interruttore). Ogni lista non filtrata che apri aggiorna chi sta in
quale area, come sempre. In più il pannello legge la **lista smart** — tutto il PS, ogni area col suo
nome e il triage, senza cambiare area — **appena il gestionale è aperto** (la prima pagina dopo
l'accesso, o dopo un «Reset»: la smart non ancora letta; un secondo e mezzo dopo, quando la pagina
è nata), **quando apri l'app sull'iPhone** (o ci torni sopra, o tocchi aggiorna: al più ogni 2
minuti; il telefono richiede l'elenco 25 secondi dopo) e subito col **⟳** — mai da solo a tempo.
Mai mentre un ordine manda esami, né con un **carrello aperto** in una scheda (la creazione di una
richiesta o una sua pagina: chi ordina a mano), perché la smart cambia la richiesta «corrente» della
sessione: rimandata per uno di questi motivi, la prima pagina dopo 2 minuti ci riprova; una scheda
dietro che si è aperta e non ha letto non si riapre da sola (il telefono e il ⟳ sì). La apre **col suo link**, quello dell'icona `elenco_smart.png` della
lista dell'area (`window.open('…menuPsoSmart.do?MVPG=PsoPazientiSmart&PAZIENTI_FILTRO=…')`, annotato
quando lo si vede: mai un indirizzo inventato; finché non c'è, il ⟳ lo dice), in una **scheda dietro**
aperta dal service worker come quelle dei referti: legge, e si chiude; il medico resta dov'è. Della
smart contano le schede dei pazienti di cui il medico risponde — **Ambulatorio** (dove stanno anche
gli OBI) e un'eventuale **OBI** —, non l'attesa del triage né «tutti»: aperta su un'altra, passa
all'Ambulatorio col link della sua scheda. Dopo, passa anche alla scheda **Triage** (col suo link):
le sue righe non entrano fra i pazienti, né nelle aree, né nelle dimissioni — si tengono a parte
(`triage.lista.v1`: nome, età, colore, area, arrivo; niente nascita) per il telefono, e solo se
letta non filtrata e con le righe che dice (una scheda senza il conto si prende com'è); se la scheda non c'è, resta la lista di prima. Le righe non hanno episodio: chi si riconosce (nome e
impronta della nascita, uno solo) prende area e triage della riga; chi no **entra lo stesso**, con
l'impronta per chiave, area e triage — aprirlo passa dalla sua area e dalla sua lista, come un tocco
sulla smart; quando la lista della sua area (o la sua pagina) dà l'episodio, posto, «Da fare» e area
passano a lui.

**Dimesso.** Chi manca da una lettura **intera e riconosciuta** — la smart non filtrata, con le righe
quante dicono le sue schede, o la lista intera di un'area — è **archiviato** e il suo letto si
svuota, con «**ROSSI M. dimesso · Annulla**» per 8 secondi (Annulla lo rimette, al suo letto se è
ancora libero, e per 3 ore non si riarchivia da solo). **Mai** da una lista filtrata o monca, da una
pagina di login o d'errore, da una lista vuota, né quando in un colpo se ne andrebbe **più del 30%**:
allora niente, e nessun avviso. Chi è stato dimesso da qui e ricompare in un elenco torna fra i vivi.

**La lista smart** (tutto il pronto soccorso, nella sua finestra): un tocco su una riga apre il
paziente. Conosciuto — nome e data di nascita, uno solo — la sua cartella, nella scheda del
gestionale; se no si passa alla sua area e lo si apre dalla sua lista, col link della sua riga. Due
uguali: la lista dell'area, e scegli tu. Un indirizzo d'episodio non si costruisce mai.
**Prima il fuoco, poi la pagina**: le pagine del gestionale si ricaricano da sole quando la loro scheda
prende il fuoco (`<body onfocus="refreshOnFocus()">`), e portare davanti la scheda *insieme* alla
navigazione faceva ricaricare la lista di prima sopra PsoPsoImposta — si atterrava sulla lista, senza
area cambiata né paziente aperto. Ora la scheda si porta davanti, si aspetta un attimo, poi si naviga
(e se la pagina ricaricata ha già ripreso il passaggio da sé, non si naviga una seconda volta). E se
si atterra comunque sulla lista dell'area di prima col passaggio a metà, lo si riprende da
PsoPsoImposta, una volta; un «Conferma» perso si ripreme una volta. Il rinvio di PsoPazienti (dopo
«Conferma», 302 a una pagina che rimanda alla lista) si aspetta.

Le mappe sono **griglie di celle uguali** (40 × 24; un letto ne prende 5 × 4, una sedia 4 × 3): allargando o
stringendo la finestra — o allungandosi la lista — crescono o calano tutte insieme, in scala, e **niente si sovrappone**;
non si scorrono mai, né di lato né in giù: a qualunque misura stanno nel loro spazio. Fuori da Modifica si vede solo il
pezzo disegnato: anche una stanza piccola riempie la mappa. Il testo non cambia misura: in un
letto piccolo sparisce prima il nome del letto, coi segni, e il nome del paziente, se è lungo, va a
capo (dopo l'apostrofo, in DELL'ACQUA) invece di perdere l'iniziale; a capo va anche nelle aree. Un letto vuoto è solo il suo nome e un letto disegnato appena; una sedia vuota, il suo nome e una sedia.

La **sedia** è un letto più piccolo e fa tutto quello che fa un letto: un paziente, e chi arriva
prende il posto di chi c'era (che torna in lista); **Sposta in…**, il tocco che apre il
paziente, il nome, la ×.

- **Portare un paziente**: prendi la sua riga e la lasci su un letto, una sedia o un'area; dalla
  stanza lo porti altrove, o di nuovo nella lista (col dito: soglia di 10 px). Ti segue il suo
  nome, accanto al puntatore, mai sopra il letto che miri. Preso dalla stanza, in cima compare
  **Rimetti in lista**, anche quando la lista è vuota: lasciato lì (o sulla lista) torna in lista e il
  letto resta vuoto. Su un letto occupato **il nuovo prende il letto e chi c'era torna in lista** —
  passandoci sopra lo dice: «ROSSI M. → in lista». Premuto e lasciato senza trascinare, per quanto
  a lungo, **apre il paziente**. Un letto o una sedia occupati sono il loro paziente da un bordo
  all'altro: si prende e si tocca dovunque, anche sul nome.
- **Sposta in…**, senza trascinare: tasto destro sul paziente (nella stanza o sulla sua riga), dito
  tenuto premuto, Maiusc+F10 (o il tasto menu), oppure il ▾ della riga. Prima i letti e le sedie
  vuoti, per nome, poi quelli occupati («al posto di ROSSI M.»), le aree, **Rimetti in lista** per
  chi ha già un posto e, a parte, **Da fare…** e **Togli dall'elenco** — l'icona e la ✕ di chi,
  stando nella stanza, non ha più la sua riga; frecce, Invio, Esc.
- **Niente conferme: si annulla.** Ogni spostamento, un letto o un'area eliminati, «Togli
  dall'elenco», «svuota» e la ✕ mostrano per 8 secondi, in fondo, «… · **Annulla**».
- **Modifica** serve a ritoccare la stanza, di solito una volta sola. Ci entri dal menu **⋯ →
  Modifica la stanza**; la lista si toglie di mezzo, così si vede la pianta intera, e la fila delle
  schede diventa la sua barra: **+ Letto**, **+ Sedia**, **+ Area** e **Fine**, su una riga anche
  nella colonna di «Affianca». La pianta ha i puntini, e letti, sedie e aree si trascinano di cella
  in cella; uno nuovo va nel primo posto
  libero (se non ce n'è, lo dice), col nome che segue l'ultimo del suo tipo: dopo «Box 1», «Box 2»;
  la prima sedia è «Sedia 1». Dove un oggetto finirebbe sopra un altro diventa **rosso**, e lasciato lì torna dov'era.
  Un tocco sul **nome** lo cambia (Invio salva, Esc lascia com'era); sull'oggetto scelto la **×** lo
  toglie (chi c'era torna in lista); l'angolo in basso a destra allarga un'area. In Modifica i
  pazienti stanno fermi, in grigio; **Fine** (o Esc) e la lista torna.

**Per non sbagliare paziente.** Due pazienti in elenco con lo **stesso cognome** portano **⚠** e il
nome intero; con lo **stesso nome e cognome**, anche le ultime cifre dell'episodio: «ROSSI MARIO ·
…9001». Passando col mouse su un paziente: nome intero, episodio, quando l'hai aperto, da quando sta
nel suo posto, il triage, la prima cosa da fare. Lo **stesso paziente** (stesso codice fiscale) con due episodi:
il più vecchio è **episodio precedente**, in grigio, in fondo alla lista: nella stanza non va. Il posto **non scade**:
resta finché non sposti il paziente, non lo togli dall'elenco o dall'elenco non esce; se non lo apri
da **12 ore** diventa grigio, dov'è.

**Il triage** è il colore che l'intestazione della scheda mostra quando la apri (ROSSO, ARANCIONE,
AZZURRO, VERDE, BIANCO): una striscia a sinistra del nome, la stessa nella lista e nella stanza (nel
letto la porta il letto), e basta — nella stanza il colore vuol dire solo triage. Le uniche eccezioni
sono il cuore dei parametri vitali e l'icona **Da fare**, piccola in alto a destra, che si fa ambra e
rossa quando un promemoria si avvicina.

**Da fare.** Una lista sola per paziente, a **spunte tonde**: le cose da fare e — con un'ora scritta
dentro — i promemoria. Al posto della nota e dei promemoria di prima: la **nota** è diventata la
prima voce senza ora, i **promemoria** voci con l'ora (la prima apertura dopo l'aggiornamento li porta
lì da soli). Si apre **lì dov'è**, senza un'altra scheda, dall'icona **Da fare** dell'intestazione
(accanto agli identificativi) o della riga, o dal menu di chi sta nella stanza (**Da fare…**). E
sulla scheda del paziente sono **sempre in vista in cima** — sotto le allergie, sopra le schede, su
Richieste, Esiti, EO e Dimissioni —, come la lista dei Pazienti ma **solo le sue**, con il
campo «Aggiungi per ROSSI M…» (Invio aggiunge a lui); **Da fare** lo riduce a una barra (per conto
suo, `paziente.dafare.v1`); senza voci non c'è, e basta l'icona. In
fondo alla lista dell'icona, un campo su una riga: si scrive e **Invio** aggiunge, in fondo alla lista. Ogni voce è una
riga sola, la stessa dappertutto (la lista, il tabellone, il foglietto sotto la pill, la scheda al
passaggio): `○ 11:42 tropo…` — l'ora, se c'è, davanti, ambra e poi rossa come l'icona. **Un tocco sul
testo** lo modifica (Invio salva, Esc lascia com'era), il **cestino** grigio cancella la voce (su una fatta c'è sempre; su una aperta passandoci sopra). **Un tocco sulla
spunta** e la voce è fatta: barrata, resta al suo posto **5 minuti** (un altro tocco la riapre), poi
se ne va (o subito, col cestino). L'ordine lo decidi tu: si **trascina** dalla maniglia ⋮⋮ (col mouse o col dito), o da
tastiera **Alt+↑ / Alt+↓** sulla spunta. La maniglia, **+15′** e ✕ compaiono passandoci sopra (o col
fuoco; al tocco ci sono sempre). La **prima voce aperta** è il post-it: si legge nelle aree
della stanza (nella riga del tabellone c'è solo quante sono). L'icona dice **quante** sono aperte (nell'intestazione della finestra, col blocco in cima ridotto, la **prima** e «+N»; ambra o rossa, la voce che scade col tempo che manca, come la pill: «⏰ −6m tropo»; col blocco aperto, solo quante: le voci sono lì sotto) e cambia colore quando un promemoria si avvicina:
**ambra dai 15 minuti prima**, **rossa quando l'ora è passata** (con un bagliore lento solo nei primi 10 minuti, poi fermo; fermo anche se il
sistema chiede meno movimento); il passaggio del mouse le dice tutte. **Esc**, o un clic fuori, la
chiude: non c'è niente da salvare, ogni gesto è già salvato.

**Con un'ora è un promemoria.** L'orario è il **primo** scritto nel testo, e solo nelle forme che
non si confondono con un valore: un'ora coi due punti, «11:30»; col punto solo dopo «alle», «ore» o
«h» — «alle 9.10», «ore 15.30» —; «11h30», «11h», «alle 14»; o fra quanto, «tra 2h», «+2h», «2h30»,
«90m», «30 min», «30'», «+30′», «tra 45 minuti». Il resto è la cosa da fare. Con una cifra «2h» è
fra quanto, con due «11h» è un'ora. Un numero col punto o la virgola da solo — «Hb 9.10», «K 5,30»,
«PA 120/80» — **non diventa mai un promemoria**: resta una cosa da fare. Un'ora passata da non più di 2 ore
è di oggi (già scaduta), più indietro è di domani: il turno di notte. Mentre scrivi, sotto il campo,
dice quando sarà. Nella lista il promemoria porta la sua ora e **+15′** (da quando era fissato, o da
adesso se è già passato). Ridotto il pannello, la pill mette un segno rosso quando un promemoria è a
10 minuti o è passato — sempre **con la cosa da fare**: «8m · tropo» se è di chi hai davanti,
**«−3m Ferrari · RX polso»** se è di un altro paziente (il suo cognome: un tempo muto accanto al nome
di chi guardi si leggerebbe come suo; il nome intero è nel passaggio del mouse). Un tocco sul segno
apre un menu minuscolo: **✓ Fatto** (sulla pill non c'è dove mostrare l'«Annulla»: lo porta il menu,
per 8 secondi), **+15′** e **Apri** (carica la pagina di quel paziente, con la finestra aperta). I
colori si rifanno da soli ogni 30 secondi, sul posto: niente si ridisegna sotto chi scrive.

Tutto resta **solo in questo browser** (`localStorage`), niente va in rete; lo **stato degli
esami** (`stato.v1`) è per episodio — ore, nomi di esami, mai il nome del paziente —, scade in 24
ore, se ne va con «Dimentica i dati…»; le allergie lette lì dentro se ne vanno anche alla pagina
di login; un altro PC o un altro
profilo Chrome ha la sua stanza. La **stanza disegnata**, una per mappa (`stanza.ps.v1`,
`stanza.alta.v1`: celle intere della griglia, così a ogni misura è la stessa; la sedia è un letto
con `forma: "sedia"`, il Box `"box"`, la barella `"barella"`) resta come i fogli di dimissione: è un
modello, non contiene pazienti. Finché non c'è, si vede quella di partenza, coi suoi id fissi
(«obi1», «rossa»…): chi è messo in OBI 1 ci resta anche prima che la stanza sia salvata. La stanza
di prima (`stanza.v1`, `stanza.posti.v1`) diventa da sola quella del PS, coi suoi posti. **Chi sta
dove** (`stanza.ps.posti.v1`, `stanza.alta.posti.v1`) sono solo numeri di episodio, mai nomi;
**chi sta in quale area** (`aree.v1`) anche; le opzioni dell'area lette in PsoPsoImposta
(`aree.opzioni.v1`) sono un'impostazione. Della data di nascita l'elenco tiene solo un'impronta,
per riconoscere le righe della lista smart. La pagina di
login **non** li cancella: chi viene riaperto dopo una sessione scaduta ritrova il suo letto (il
posto aspetta al massimo un giorno). «Dimentica i dati…» toglie anche i posti. **Da fare** (`dafare.v1`) è per episodio: la cosa da fare e l'ora se c'è,
mai un nome; al massimo 15 voci aperte a paziente; una voce con l'ora scade 12 ore dopo l'ora
fissata, una senza 24 ore dopo l'ultima modifica, una spuntata 5 minuti dopo. Nemmeno queste le
cancella la pagina di login — una sessione scaduta non deve far perdere la troponina delle 11:30 —;
«Dimentica i dati…» sì. I **parametri vitali** letti (l'ultima riga: ora e valori, mai un nome)
stanno con lo stato degli esami, in `stato.v1`, e se ne vanno con lui.
Il **tabellone**: la vista scelta (`tabellone.vista.v1`: `alta`, `bassa`, `entrambe`) e `tabellone.modo.v1` (`mappa`, `lista`; la riga di ognuno nella lista del gestionale è `n` in `aree.v1`) e il link
della lista smart (`smart.url.v1`, com'era nella pagina) sono impostazioni e restano (`segue.v1`,
l'interruttore di prima, se ne va da solo); l'ultima lettura della smart (`smart.sync.v1`: quando,
com'è andata, quante righe, l'ultima riuscita; la pagina d'accesso la dimentica) e l'ultima uscita da annullare (`dimessi.v1`: episodi, «COGNOME N.» e i
posti da rimettere) se ne vanno con «Dimentica i dati…». Chi è noto solo dalla smart sta in
`patients.v1` con una chiave fatta dall'impronta (`sm…`), `smart: true`; l'ingresso in PS è
`arrivo` (un istante, mai una data di nascita). Nella scheda dietro, le schede della smart già
lette stanno in `sessionStorage` (`smart.giro.v1`) e muoiono con lei.

### Richieste
1. **Quesito diagnostico** — casella su una riga, suggerimenti a fianco; dentro lo stesso paziente resta scritto, un paziente nuovo parte vuoto (i recenti sono i chip).
   La **radiologia ha il suo**: casella «Quesito RX» nel gruppo RX. Se è vuota, la richiesta di
   radiologia prende quello sopra; se è scritta, il laboratorio usa quello sopra e la radiologia
   il suo.
   **Il quesito del triage resta, a meno che non scrivi il tuo.** Se il triage ha già compilato il
   quesito della richiesta, di norma parte quello. Ma se nella casella del pannello il quesito
   l'hai **scritto tu, a mano**, vince il tuo (vale anche per il «Quesito RX»). Un chip o un
   pacchetto che riscrive la casella non conta come scritto a mano: lì resta il triage. La
   ricevuta dice quale è partito, in una riga: «Quesito del triage: "…"» oppure «Quesito: il
   tuo». Le strisce no: il quesito si vede dove si sceglie. (Il «⧉ Copia» del Registro il quesito
   lo omette, come sempre.)
   **Tre quesiti sono pacchetti di esami**, sempre i primi chip (anche se l'elenco dei quesiti
   salvato non li ha), e ognuno dice quanti esami porta — «Dolore toracico · 7»: un tocco scrive
   il quesito **e** spunta gli esami che servono quasi sempre.
   - **Dolore toracico** — base (emocromo POC, EGA venosa NEW, creatinina POC), PT e PTT POC,
     troponina US, **RX TORACE 1 PROIEZ.** (una seconda richiesta, di radiologia: il bottone
     diventa «· 2 richieste», vedi sotto).
   - **Dispnea** — base ma con l'**EGA arteriosa NEW** (non la venosa), PT e PTT POC, D-dimero POC,
     troponina US, NT-proBNP (Urgenze: una seconda richiesta, vedi «Una richiesta per erogatore»).
   - **Dolore addominale** — base, EGA venosa, epatico e pancreatico (bilirubina, GPT, GOT,
     GAMMA GT, lipasi), PT e PTT del laboratorio centrale («Fantoli», cioè Urgenze: non il POC) —
     due richieste, POC e Urgenze.

   Il chip scelto è **acceso**. Toccarne **un altro** cambia pacchetto: se ne vanno solo gli
   esami che aveva messo il pacchetto di prima — **quelli che hai scelto tu restano** (anche uno
   che il pacchetto avrebbe messo e c'era già). Toccare **di nuovo** il chip acceso toglie il
   quesito e il suo pacchetto. Un quesito normale (Febbre, Trauma…) scrive solo il quesito, come
   sempre, e lascia andare il pacchetto: gli esami restano, ora sono tuoi. Un esame del pacchetto
   che **non c'è nel catalogo di questa macchina** non viene aggiunto e il pannello lo dice, una
   volta, nel banner e nel Registro: non si inventa mai un codice.
   **Un quesito normale impara il suo pacchetto.** Confermato un ordine il cui quesito l'ha messo un
   chip (non scritto a mano), quel chip si ricorda gli esami — solo i codici, mai di chi — e la volta
   dopo fa come un pacchetto: «Febbre · 5», un tocco scrive il quesito e li spunta, di nuovo li
   toglie. Il prossimo ordine confermato con quel chip li sostituisce (niente da cancellare a mano);
   un esame che il catalogo non ha più si salta. Niente parte senza Conferma. I quesiti scritti da
   te durano un turno, e il loro pacchetto con loro; quelli di partenza (Febbre, Trauma, Sincope,
   Vertigini, Cefalea) lo tengono. Vale anche dal telefono, dove sono chip come gli altri.
   **Una casella sola, «Quesito o esame…».** Quello che scrivi è il quesito; se somiglia a degli
   esami del catalogo (tutti i laboratori), sotto compare una tendina: per prima **«Quesito:
   …»** (Invio: tieni il testo come quesito), poi gli esami. Scelto un esame, nella casella
   **torna il quesito di prima**; Esc fa lo stesso senza scegliere niente. «altri esami…» non
   c'è più (resta solo sulla pagina esami, dove un quesito non c'è).
2. Gli esami stanno in **tre colonne strette** — **POC · Lab · RX** (Lab = le «Urgenze» e il
   laboratorio centrale: per chi ordina sono lo stesso posto) —, **parole da accendere**:
   niente caselle, righe di ~24 px, si tocca la riga intera, scelta è **piena** del colore dei
   comandi. Le uniche etichette sono le tre teste di colonna. La **prima riga di ogni colonna
   sono i suoi profili**: Base PS e Coag POC in POC, Epatico e Coag in Lab. Un profilo che
   raccoglie esami che ci sono anche uno per uno è un espansore — **«Epatico ▸»**: il nome
   prende tutto il profilo, ▸ apre GPT, GOT, GAMMA GT, BILIRUBINA, LIPASI uno per uno (aperto
   da solo se uno di loro è scelto). Poi gli **esami singoli** — fra questi
   **EGA VENOSA NEW** / **EGA ARTERIOSA NEW** (il laboratorio ha rifatto gli emogas: sono i
   codici nuovi, e la vecchia versione si trova solo cercandola), **PT POC** e **PTT POC** (la
   coagulazione che i pacchetti mettono: qui si vede e si toglie) e **SARSCOV** (tampone
   antigenico SARS-CoV-2, laboratorio centrale). Il **quesito RX** compare nella colonna RX
   **solo quando un RX è scelto**. La barra **«Conferma per ROSSI M. · N esami»** (piena, ferma
   in fondo) c'è **solo quando qualcosa è scelto**; **Ctrl+Invio** la preme (lo dice, piccolo,
   dentro la barra), e **solo carrello** le sta accanto, piccolo. Un clic sulla scheda Richieste
   col quesito vuoto mette già il cursore nel quesito. In fondo, quieta, la ristampa:
   **Ristampa** — l'ultimo ordine intero: tutte le sue richieste (una per erogatore), etichette,
   lista esami e RX, una volta ciascuno. Le richieste di prima, una per una: ⋯ → **Stampa le
   richieste** (la sezione Stampa). Per tutto il
   resto: la casella in cima, con la tendina su tutti i laboratori. Lo stesso esame delle
   Urgenze e del laboratorio centrale (le Urgenze ne sono un sottomenu) è **una riga sola**,
   quella delle Urgenze — la stessa che usano i pacchetti. I selezionati restano in alto, una
   riga per laboratorio, con la ✕ al passaggio del mouse.
   In una sede che la versione **- NEW** non ce l'ha ancora, il pannello ordina **quella di
   sempre** e lo scrive nel Registro — e nella ricevuta, accanto all'esame: «EMOGASANALISI VENOSA
   POC *al posto di EGA VENOSA NEW*». Un codice nuovo non deve far fallire un ordine.
   **La seconda sede (OSG)** non ha il laboratorio «Urgenze»: POC e un laboratorio unico. Gli
   esami della colonna Urgenze vanno nella risorsa di questa sede che ha **lo stesso esame** —
   stesso nome o stesso mnemonico LIS — e **mai** in un POC (un altro strumento, un'altra
   provetta): la PCR del bottone finisce nel laboratorio, non fra i POC. Nella tendina si
   vedono solo le risorse della sede in cui sei (prima ogni esame usciva due volte, una per
   sede), e i nomi di reparto funzionano: **PCR** trova «PROTEINA C REATTIVA» (prima trovava
   solo «PCR POC»), e così PCT, EGA, GGT, AST/ALT, BNP, tropo — il laboratorio prima del POC.
   Accanto a ogni esame, **a colori**, **quando è già stato fatto** in questo episodio (l'ora
   della richiesta tornata, in verde: `TROPONINA US ✓ 11:40, 14:30`) o **da quanto aspetta**
   (`EMOCROMO POC 40′`, in ambra; **rosso** oltre la seconda soglia del suo tipo, le stesse
   dei Pazienti) — stessa fonte dello stato dei Pazienti, stesso nome del catalogo; niente
   quando non si sa, e in grigio con «letto 11:02» se la lettura è vecchia. Un pacchetto
   come «Dolore toracico» spunta come sempre: il suffisso fa vedere il doppione, non lo toglie.
3. **Mentre manda, puoi fare altro.** Partito il giro il pannello **resta com'è**: non si
   nasconde da solo (alla Conferma, a un giro nella pagina, a una pagina che si apre con «Non
   confermata», a una stampa). Ridotto, è una **striscia** in un angolo con il nome del paziente e
   a che punto è — in esami, «esame 3 di 6», non in passi — e il ⏹; aperto, la stessa riga è un
   **chip in intestazione** (chi, «esame 2 di 6», ⏹ o «apri il carrello»). I passi — *creo la
   richiesta*, *invio LIPASI*, *controllo il carrello 2/3* — stanno solo nel pannello aperto del
   giro. Sotto ci lavori normalmente: il gestionale non è bloccato e non compare più
   «vuoi lasciare la pagina?».
   **Se navighi, il giro non muore: riprende.** Il motore vive nella pagina e la pagina muore a
   ogni click, quindi il giro è annotato passo per passo e riparte da solo sulla pagina dopo —
   rilegge il carrello dal server, salta quello che c'è già, manda il resto. L'esame che era
   **in volo** nell'istante del cambio pagina **non viene mai rimandato**: si cerca in
   carrello, e se non c'è il giro si ferma e te lo dice (una provetta in più al laboratorio non
   è un dettaglio). Finito un giro **ripreso**, la pagina **non** te la porta via: il carrello
   lo apri col bottone, e le etichette partono quando torni sulla scheda di quel paziente.
   Un tocco sulla striscia apre il pannello intero (passi + Registro), il quadratino rosso
   ferma tutto. **Esc** non ferma mai il giro, nemmeno col pannello aperto (lascerebbe un
   carrello a metà): riduce il pannello, come ovunque; si ferma col **⏹**. Se intanto sei sulla scheda di un altro paziente la striscia diventa **ambra** e
   lo scrive: gli esami restano quelli di chi li hai ordinati.
   **Un ordine finito di un altro paziente non prende il posto della tua pill.** Sulla pagina di
   BIANCHI, l'ordine finito di ROSSI resta un **segno piccolo dentro la pill** — «✓ ROSSI M.»
   («Confermata», o una stampa che non è un ordine), «⚠» (da guardare: anche un carrello pronto da
   confermare), «✕» (non partito) —, con «+1» se gli ordini finiti di altri pazienti sono due
   (due tocchi su Conferma: POC e RX dello stesso tocco sono un ordine solo);
   un tocco lo apre come striscia intera, col suo ⏹/✕/«Ristampa», anche con un ordine che girava già (uno
   che parte dopo il tocco — che lascia la coda dopo, anche se c'era entrato prima — vince lui, col suo ⏹,
   e quello toccato si piega accanto: un tocco, e torna)
   (resta accanto anche a una striscia di questa scheda che non è di un ordine). Il mouse sulla pill la apre come
   sempre (a finestra aperta il segno è un chip in intestazione). Sulla pagina dello stesso
   paziente, e per un ordine che gira, è in coda o aspetta un tocco per le etichette, la striscia
   resta intera.
   **Con l'estensione il giro va in una scheda di sottofondo.** «Conferma e stampa» (e «solo
   carrello») non mandano gli esami dalla tua scheda: l'estensione apre **una seconda scheda,
   accanto e dietro**, sulla pagina vera del paziente — lo stesso indirizzo da cui il giro
   partirebbe (o il carrello della richiesta, per «Riprova» e «Svuota») — e lì il motore di
   sempre fa tutto: crea, aggiunge, verifica, conferma con la prova, prende i fogli. Che sia
   «la scheda dell'ordine» lo sa chiedendolo al service worker col **numero della scheda**:
   nell'indirizzo non c'è niente che il gestionale vedrebbe. È **un esecutore e basta**: non
   diventa mai la tua scheda, nemmeno se ci dai un'occhiata. La tua è libera da subito: cambi
   pagina, apri un altro paziente, e il giro non si ferma. **Ogni scheda del gestionale**
   mostra la stessa striscia — il paziente, «esame 3 di 6» —; un tocco apre il
   **tuo** pannello, ⏹ ferma l'ordine (anche mentre la scheda si apre: allora non parte niente;
   fra una pagina e l'altra il fermo resta segnato, «Fermo chiesto», e vale alla prima parola).
   **Ogni esito arriva a te.** Finito, la scheda dell'ordine si slega e **si chiude da sola** —
   resta, una scheda qualunque, solo se la stai guardando in quel momento. Le etichette si
   stampano dove sei (sotto); «solo carrello», una conferma sospesa o non verificata, un ⏹, **un
   errore** diventano in ogni scheda una striscia con **apri il carrello**: lo apre lì, con la
   ricevuta o col resoconto intero (Riprova, Svuota, Chiudi). ✕ chiude l'avviso. Con l'esito
   arriva anche il **Registro** della scheda dell'ordine (le sue ultime righe): si aggiunge al
   Registro di quel paziente nella tua scheda, sotto «il Registro della scheda dell'ordine», e
   «⧉ Copia» lo copia — il perché di una conferma sospesa o non verificata non muore più con lei.
   **Le etichette non ti saltano addosso.** Vanno nella scheda del gestionale che hai davanti
   (la finestra in primo piano), **una volta sola**, e dicono **di chi sono**. Sulla pagina di
   quel paziente, o sulla lista, il dialogo parte da solo **solo se dalla Conferma non hai
   toccato niente** — un clic o un tasto, nel gestionale o nel pannello, in qualunque scheda: allora
   aspettano un tocco, «Etichette pronte · **Stampa**» (la stampa automatica, senza dialogo, va
   come sempre; un ordine dal telefono aspetta sempre il tocco). E prima di ogni foglio, non solo
   del primo, non mentre scrivi — nel gestionale o in un campo del pannello (cursore in un
   campo, un tasto da poco: aspettano); sulla pagina di un **altro** paziente non si apre da
   solo: «Etichette di ROSSI M. pronte · **Stampa**», un tocco. Senza una scheda del gestionale
   davanti aspettano (mezz'ora; poi «Ristampa», in fondo alle Richieste); la pagina di accesso non
   le butta via.
   **Il gestionale su un'altra area.** L'area è un'impostazione della sessione, e su un'area che
   non è quella del paziente la sua pagina arriva **senza le Richieste**. Se il pannello sa dove
   sta il paziente (la lista della sua area, o la smart), la scheda dell'ordine fa quello che
   faresti tu: **Imposta** → l'area del paziente (una sola opzione, riconosciuta dal nome) →
   **Conferma** → di nuovo la sua pagina (quella che aveva aperto, mai un indirizzo costruito) →
   l'ordine, come sempre. Prima non parte niente. Una volta per ordine, al più due «Conferma» e
   45 secondi: area che in Imposta non c'è, «Conferma» che non passa, Richieste che non ci sono
   nemmeno lì — «Non partita · niente inviato», col perché. Area del paziente che non si sa, o la
   stessa in testa: lo stesso, mai un'area indovinata. Il passaggio vale per **tutte** le schede di
   quella sessione: la striscia lo dice mentre passa («Parte · passo all'area Alta intensità…») e
   l'esito una volta («… · gestionale ora sull'area Alta intensità»); indietro non si torna da
   soli. Lo stesso per gli ordini dal telefono.
   **Un secondo ordine mentre uno gira aspetta in coda** — la striscia dice «+1 in coda» — e
   parte quando il primo ha finito o si è fermato (sulla sua striscia, «In coda», ✕ lo toglie).
   Vale anche, dal PC o dal telefono, mentre una tua scheda manda esami da sé (sotto: «Quando
   non va in sottofondo»); e quel giro, se intanto gira un ordine in sottofondo, aspetta il suo
   turno **prima di partire** — «In coda» — mai a metà. Il motore è uno solo in tutto il browser
   (regola 19).
   **Niente sparisce zitto, anche qui.** Chiusa a metà la scheda dell'ordine, la striscia dice
   «Non partita · apri il carrello» e sotto «la scheda dell'ordine si è chiusa · Mancano: … · Da
   controllare: …» (quello che era in volo, mai fra i mancanti); chiusa dopo l'ultimo invio, la
   Conferma può esserci stata: «Da controllare». Una scheda che non parte entro 45 secondi è un avviso rosso; una che tace
   da tre minuti si interroga: se risponde era lenta, se no «Ordine fermo» — ma finché esiste
   niente è «non mandato», la coda aspetta e ⏹ la chiude (le letture no: referti, lista smart
   e schede di sottofondo non la aspettano). Col browser caduto la scheda
   ripristinata **non** riprende l'ordine di nascosto: vale il segno di sempre.
   **Quando non va in sottofondo**: col bookmarklet, sulla pagina «Nuova richiesta» (il suo
   modulo vivo non si porta altrove), se l'indirizzo del
   paziente non si riapre così com'è, o se la scheda non si apre: il giro lo fa la tua pagina,
   come prima — solo su un no esplicito del service worker. Una risposta persa si richiede con
   lo stesso numero, e l'ordine resta uno; se non risponde proprio, la striscia dice di guardare
   il carrello prima di rifarlo.
   **Chrome e le schede nascoste.** Chrome rallenta le schede che non si vedono: i timer non
   scattano più di una volta al secondo, e dopo **5 minuti** di scheda nascosta possono
   aspettare fino a un minuto. Nel giro diventano almeno di un secondo le pause del motore
   (250 ms fra un invio e l'altro, 1,2 s prima di ogni verifica): un ordine di sei esami ci mette
   qualche secondo in più. Non rallentano le richieste al server, la pagina della conferma
   (aspetta il caricamento, non un timer) e le scadenze, contate sull'orologio. Un ordine dura
   molto meno di 5 minuti, e la scheda è segnata perché la memoria del browser non la scarichi.
   Le etichette non le aspetta la scheda nascosta: arrivano e si stampano nella tua, davanti.
   **Com'è finito un ordine: tre parole sole**, le stesse sulla striscia, nel pannello, sul
   telefono e nel Registro. **Confermata** (verde): c'è la prova; sotto, dove sono andate le
   etichette («Stampato su Zebra ZD421 e HP LaserJet A4»; se la stampa ha un problema la
   striscia è ambra, ma la parola resta «Confermata»). **Da controllare** (ambra): la Conferma è
   partita, la prova no — sotto, «guarda le sue richieste: se c'è, Ristampa; se no, apri il
   carrello». **Non partita** (rossa): il gestionale non l'ha presa, o il giro si è fermato prima
   della Conferma — sotto, l'unica cosa da fare: «Conferma di nuovo», «apri il carrello» o
   «riprova i mancanti». Che cosa manca e il perché stanno in una riga ancora sotto, o nel
   Registro: mai una parola nuova. (Fino alla 3.85: «Non confermata», «Conferma sospesa»,
   «Interrotto», «Errore · completa a mano», «Sessione scaduta», «Scheda chiusa», «Ordine
   incerto», «Non partito»… dodici parole per tre situazioni.)
4. **Un bottone solo: Conferma per ROSSI M. · 68 M · N esami.** Fa tutto da solo e conferma **subito**: il
   click è la decisione, e la conferma parte solo se ogni controllo passa — episodio,
   richiesta, nome dell'ultimo esame, e
   **carrello identico alla ricevuta** (un avanzo di un tentativo precedente la **sospende** e
   la lascia a te: «Non partita · apri il carrello», sul carrello). La finestra del pannello
   **non si apre mai da sola**: la striscia dice «Confermo…» → «Confermata · Aspetto le
   etichette…»; arrivate, le etichette compaiono **in anteprima** con la stampante su cui vanno
   e si apre il dialogo di stampa (vedi «Stampa etichette e lista esami») → «Aspetto la lista
   esami…» → e alla fine il **resoconto, che resta** finché non fai altro: «Confermata · Stampa
   finita», sotto «6 esami confermati 14:32», e accanto un **Ristampa** tranquillo
   (chiuso il dialogo, il browser non dice se hai stampato o annullato). «Stampato», senza
   Ristampa, solo se sei andato avanti tu, «→ Avanti», documento per documento. Con la
   **stampa automatica** non c'è né anteprima né dialogo: «Confermata · Stampo le etichette su
   Zebra ZD421… · foglio 1 di 2», poi «Confermata · Stampato su …» (vedi «Stampa automatica»).
   Accanto al bottone c'è un link, **solo carrello**: aggiunge e verifica gli esami e si atterra
   sul carrello del gestionale con la striscia «✓ N esami in carrello · Conferma dal
   gestionale»: premi **Conferma** lì (le etichette partono lo stesso), o tocca la striscia per
   la **ricevuta** — il carrello e un bottone solo, **Conferma e stampa**. La griglia degli esami
   lì sta dietro un piccolo **+ aggiungi**.
   **«Confermata» solo con una prova**: una pagina dello stesso episodio che elenca i fogli da
   stampare di quella richiesta. Se dopo il clic arriva altro — un errore del server, di nuovo
   il carrello, niente — il pannello legge la pagina del paziente (solo letture, mai un invio).
   **Solo se la Conferma è tornata in fretta** — sotto 1,5 secondi: nel 3.85 l'unica Conferma che il
   gestionale ha ignorato è tornata in due decimi di secondo, quelle vere in 3–14, con la pagina
   delle etichette identica a quella buona — e la pagina del paziente non la elenca, legge anche il
   **carrello** di quella richiesta: se ha ancora tutti i suoi esami e il **suo bottone Conferma**,
   il gestionale non l'ha presa. Allora la striscia è **rossa** in pochi secondi, «Non partita ·
   **Conferma di nuovo**»: un tocco, e la scheda dell'ordine apre quel carrello, rilegge la pagina
   del paziente (se adesso la elenca, niente si preme), guarda il carrello che ha davanti (ancora
   col suo Conferma e con tutti gli esami della ricevuta, se no niente si preme) e preme la
   Conferma vera **una volta**, coi controlli di sempre, poi la stessa prova. Una sola per
   richiesta: se il gestionale non prende nemmeno quella, «Non partita · apri il carrello», e lì
   decidi tu. E mai sopra la tua: ogni Conferma premuta — dal pannello, dal motore o a mano sul
   bottone del gestionale, in qualunque scheda, anche prima che la pagina sia pronta (e lì, su
   una richiesta di PS Assist, la stampa si arma come sempre) — si annota prima che il clic
   parta; se dopo quella ignorata ne hai premuta un'altra (sul carrello, mentre
   il gestionale ci pensa), «Conferma di nuovo» non preme niente e se ne va: «Da controllare»; e
   se la tua l'ha già confermata, non ne stampa le etichette (le stampa la scheda dove l'hai
   premuta): «Confermata», e la Ristampa. Una Conferma tornata **coi suoi tempi** non si giudica dal carrello (com'è il
   carrello di una richiesta già confermata, le registrazioni non lo mostrano), né un carrello
   che non c'è più o senza la sua Conferma: la pagina del paziente si rilegge dopo 2, 4 e 8
   secondi, e se nemmeno così la richiesta risulta la striscia è **ambra**, «Da controllare ·
   guarda le sue richieste: se c'è, Ristampa; se no, apri il carrello», mai verde, mai «Conferma
   di nuovo». Niente viene riconfermato da solo: senza il tuo tocco, mai una seconda Conferma.
   **Nessuna richiesta dimenticata.** Col carrello finito — prima della conferma in sottofondo, e
   alla fine di un giro in revisione — il pannello annota la richiesta — solo numeri:
   richiesta, episodio, ora, quanti esami; mai un nome — e la tiene d'occhio: se dopo **2
   minuti** la pagina di quel paziente che hai davanti non la mostra fra le confermate, la
   striscia dice «Da controllare», sotto «la richiesta delle 14:32 non risulta confermata»: un
   tocco apre il carrello, ✕ la ignora. Vale anche se hai
   cambiato pagina mentre diceva «Confermo…»: la conferma automatica muore con la pagina e non
   riparte da sola più tardi. Vista confermata, il segno se ne va (dopo 12 ore comunque). Al
   server non si chiede niente per questo: si guarda la pagina che hai aperto.
   **Un ordine che non parte si dimentica** («se non parte l'ordine nel carrello, ignoralo»): un
   giro fermato da un errore o da ⏹, o la scheda dell'ordine fermata prima della Conferma, non
   lascia promemoria — né «Da controllare» né «ancora da confermare»: lo dice **una volta** la
   striscia rossa (✕ la chiude). Il promemoria resta solo per un carrello finito e per una
   Conferma premuta e non ancora provata (può essere confermata e non ancora in elenco).
   **Se qualcosa va storto, si finisce a mano nel gestionale.** La striscia diventa **rossa** —
   «Non partita · riprova i mancanti», sotto «Mancano: PTT POC · Da controllare: Troponina»; per
   un ordine in sottofondo «Non partita · apri il carrello → Riprova i mancanti», sotto «TROPONINA
   US: non mandato»; sul carrello di quella richiesta **«Riprova i mancanti» è un tocco sulla
   striscia stessa** — e il perché sta nel resoconto (un ordine che **non è partito** non ha resoconto: il perché lo dice
   la striscia sotto, anche al telefono — «il gestionale non mostra le Richieste: è sull'area Bassa,
   è quella del paziente?» quando la pagina del paziente arriva senza Richieste e la sua area non
   si sa) — e la scheda va
   sul **carrello** della richiesta, sull'erogatore dove il gestionale la tiene (l'ultimo elenco
   che ha dato): una semplice lettura dell'elenco, niente inviato, niente confermato. **Mancano** sono gli esami
   mai partiti: li aggiungi tu. **Da controllare** sono quelli mandati ma non visti in carrello:
   guarda se ci sono prima di aggiungerli — mai due volte. Un tocco sulla striscia: il
   resoconto, corto — il motivo, gli elenchi «Mancano» / «Da controllare» / «Nel carrello», **un'azione
   sola** (↻ Riprova i mancanti, o Apri il carrello) e **Chiudi**; i passi e il Registro stanno
   insieme sotto **Dettagli**, chiuso. Il resoconto non si prende il pannello: è il blocco in
   cima alle **Richieste**, con le schede — si guardano gli Esiti e si torna, «Riprova» è ancora
   lì. Sessione scaduta, episodio che non torna o un'altra
   scheda al lavoro: solo la striscia rossa, la pagina resta quella.
   **…oppure si riprova, solo quello che manca.** Sul carrello di quella richiesta il resoconto
   ha **↻ Riprova i mancanti (N)**: manda **solo** gli esami mai partiti, sulla **stessa**
   richiesta e come il primo giro — in revisione atterra sul carrello, con **Conferma e stampa**
   conferma e stampa la richiesta intera, una volta sola. Il motore rilegge il carrello dal
   server: quelli già entrati li ritrova e **non li rimanda** (e se intanto ne hai tolto uno a
   mano, non lo rimette); quelli **da controllare** restano fuori, in elenco — guardali nel
   carrello prima. Lontano dal carrello c'è prima **Apri il carrello e controlla**: il resoconto
   viaggia con lui, e lì compare «Riprova». Se la richiesta non era ancora nata, «Riprova» è un
   giro normale dalla pagina del paziente. Niente «Riprova» se non manca niente (solo «da
   controllare»), dopo una sessione scaduta, un episodio che non torna, un'altra scheda al
   lavoro, né per le richieste in fila fatte dalla tua pagina — laboratorio + radiologia, o due
   erogatori di laboratorio (col bookmarklet: in sottofondo sono ordini separati, ognuno col suo). **Una volta lo fa da solo:** un esame
   rimasto fuori da un elenco venuto male, con niente «da controllare», si riprova subito — la
   striscia dice «Riprovo 1 esame…» — e il resoconto arriva solo se si ferma ancora.
   **…o si svuota il carrello e si ricomincia.** Sul carrello di quella richiesta il resoconto
   ha anche, più discreto, **Svuota il carrello e ricomincia**. Il primo tocco **legge il carrello
   vero**, tutte le sezioni (solo letture), e chiede coi nomi: «Svuoto 3 esami: EMOCROMO POC,
   TROPONINA US, PCR?»; il secondo fa. Prima legge la pagina del paziente: se la richiesta
   risulta **confermata, non tocca niente**. Poi, per ogni sezione del carrello che ha righe,
   segue il link **«Svuota carrello» del gestionale** — preso dalla pagina esami di quella
   richiesta, e solo se porta la sua RICHIESTA_ID e il suo EPISODIO_ID (e la sua sezione);
   una sezione senza «Svuota» si toglie riga per riga, coi suoi «Elimina». Poi **rilegge ogni
   sezione dal server**: vuoto, rimette **tutta la selezione di partenza e quello che nel
   carrello c'era già** (un esame aggiunto a mano o da un giro di prima torna anche lui, per
   codice) nella stessa richiesta, e va avanti come il primo giro — conferma e stampa, o solo
   carrello. Una riga che non si saprebbe rimettere (il catalogo non la conosce, o oggi ha un
   altro nome) **ferma tutto prima di togliere qualunque cosa**, e il bottone lo dice. Se dopo
   lo svuotamento resta anche una riga: stop, il resoconto dice cosa resta, **niente viene
   rimesso** e niente «Riprova»: si finisce a mano. Il promemoria «non confermata» segue il
   carrello vero: vuoto si toglie, torna quando il carrello rimesso è finito. Vale con e senza estensione
   (anche col bookmarklet). «↻ Riprova i mancanti» resta com'era.
   **Chiudi** (era «Annulla», ma non annullava niente) toglie il resoconto — la pill torna
   quella di sempre — e ti riporta alle Richieste col quesito. La richiesta lasciata a metà resta
   nel gestionale, ma il pannello **non la ricorda**: niente «non confermata», niente riga «ancora
   da confermare». (Una richiesta col carrello finito e non confermata — lasciata in revisione —
   le Richieste la dicono in una riga discreta — «Richiesta delle 14:32 (4 esami) ancora da
   confermare», con «apri il carrello» e «ignora» accanto.) Restano scelti **solo gli esami che mancano davvero**:
   quelli già nel suo carrello (e i «da controllare») non si offrono di nuovo, così il conto sul
   bottone è quello vero.
   **Sul suo carrello la riga ha due azioni**, anche riaperto più tardi (un ricarico, un'altra
   scheda: niente ricevuta né resoconto, e prima era un vicolo cieco): **Conferma e stampa** e
   **Svuota**, a due tocchi. Il primo legge il carrello vero, tutte le sezioni, e chiede coi nomi
   — «Confermo 1 esame: PCR?», «Svuoto 1 esame: PCR?» —; il secondo fa (senza, dopo 8 secondi si
   torna a capo). Conferma preme la Conferma del gestionale, e la stampa parte; Svuota svuota come
   «Svuota il carrello», senza rimettere niente, e la richiesta si dimentica; un carrello letto
   già vuoto si dimentica e basta. Solo se la pagina ha la Conferma.
   **Una Conferma dal pannello, una volta per pagina** (questa e «Conferma per …» della
   ricevuta): premuta — qui o a mano, sulla Conferma del gestionale in quella pagina —, il
   bottone dice «Confermo…», spento, finché la pagina non se ne va — la Conferma vera ci mette
   3–14 s, e un secondo tocco ne manderebbe un'altra. E non preme se un'altra Conferma per la
   stessa richiesta è partita nell'ultimo minuto (da un'altra scheda, `conferme.v1`), il
   carrello non l'ha smentita («Non partita») e la richiesta non ha ancora la sua prova: «Una
   Conferma è già partita: guarda le sue richieste».
   **Mentre scrivi, la pagina non cambia da sola.** Ogni salto di pagina deciso dal pannello
   (errore → carrello, revisione → carrello, conferma sospesa) prima guarda: se hai il cursore
   in un campo del gestionale, hai cambiato un campo, o hai premuto un tasto negli ultimi 15
   secondi, resta dov'è e la striscia dice «… · tocca per il carrello» — un tocco ci porta.
   **Una riga che la pagina non mostra** (l'elenco a volte arriva monco) si **rilegge con la
   ricerca del gestionale**: lo stesso elenco con la casella «Prestazione» compilata — il
   mnemonico LIS fra parentesi se il nome ne ha uno, se no il nome — una sola lettura. Se la riga
   compare, passa per la strada di sempre (nome vivo controllato, un invio solo); se no, l'esame
   finisce fra i «Mancano» e lo aggiungi a mano. Vedi le regole 3 e 4.
   **Una richiesta per erogatore di laboratorio.** Il gestionale non ne vuole due nella stessa
   richiesta: il primo esame del secondo risponde «ORA-20965: AMB_RICHIESTA: Progressivo
   richiesta …-1 già utilizzato» (le due tracce d'errore vere della 3.70.0, POC + Urgenze), e il
   medico, a mano, ne fa sempre una per erogatore. Così fa il pannello: POC, Urgenze, laboratorio
   centrale… una richiesta ciascuno, con lo stesso quesito, nell'ordine delle risorse della
   richiesta (il POC per primo); la radiologia la sua. Il bottone lo dice: **Conferma e stampa ·
   2 richieste** (POC + Urgenze, o laboratorio + radiologia; «Dispnea» e «Dolore addominale» sono
   POC + Urgenze), **· 3 richieste** con anche l'RX. Dopo «Crea» il gestionale è sul primo
   erogatore delle risorse (il POC): per un altro si passa **come fa la pagina**, con la sua
   tendina «Risorsa» — il modulo RisorsaFiltro, all'indirizzo del modulo, col corpo che manda la
   pagina, `RISORSA_ID` e `s_PRESTAZIONE` vuoto — e il server risponde con l'elenco di
   quell'erogatore (se non è di quella richiesta, stop). Un indirizzo con un'altra `RISORSA_ID`
   si legge solo dove la pagina non ha quel modulo. Da un **carrello** si aggiunge solo nel suo
   erogatore (a carrello vuoto, in uno): il resto il bottone lo rifiuta e dice di ordinarlo dalla
   pagina del paziente. Dalla pagina «Nuova richiesta» del gestionale, la prima richiesta è
   quella, e per gli altri erogatori se ne apre una nuova dallo stesso indirizzo.
   Con l'estensione sono **ordini in sottofondo**, uno dopo l'altro, come dal telefono — i
   laboratori, poi la radiologia col suo quesito —, ognuno con i controlli di sempre (la riga in
   carrello, una volta sola, la conferma provata). La tua scheda non si ferma e non si sposta; la
   stampa viene a giri: etichette e liste di ogni laboratorio, poi la prenotazione RX. Col
   bookmarklet (o se la scheda di sottofondo non si apre) le costruisce e le conferma la tua
   pagina, una dopo l'altra, con **una sola** stampa finale: etichette → liste → la prenotazione
   RX; lì le richieste vivono nella memoria del pannello, a metà non si riprendono, e il browser
   avvisa prima di cambiare pagina.
5. **Stampa** (⋯ → «Stampa le richieste»): ogni richiesta con data, ora e la lista compatta degli esami, e «Ristampa». Sull'iPhone la stessa lista è **«Richieste fatte»**, in fondo alle Richieste, con il suo «Ristampa» (comandi `ristampe` e `ristampa`, solo stampa: mai Conferma né Registra).

### Esiti
Il **Workup**, come in Epic: **Lab · ECG · Imaging** in un posto solo, tre sezioni distinte, ognuna
col suo colore sul bordo e nel titolo (il rosso resta **solo** dei valori fuori range; l'ambra è di
ciò che aspetta; il blu dei comandi e di «nuovo»). Il Lab per primo, a tutta larghezza; sotto ECG
e Imaging, affiancati se c'è posto.

**La pill dice cosa c'è di nuovo**, senza un gesto: sulla pagina di un paziente, ridotta, accanto al
nome una scritta corta — il primo valore nuovo fuori range (i più gravi per primi) o, senza, il
referto nuovo (ECG e immagini prima), e quanti sono: «Hb 8,0↓ · 1 nuovo», «RX TORACE · nuovo». Gli
stessi conti della riga in cima agli Esiti; niente di nuovo, niente scritta. Legge solo quello che
il pannello ha già: dalla pill non parte nessuna lettura.

**Aprire un paziente** porta sugli **Esiti se ha qualcosa da guardare** — valori, referti in
pagina o già letti — e sulle **Richieste se non ha ancora niente** (gli Esiti vuoti non servono).
Vale per la pagina appena aperta e per «apri» dalla lista, dalla mappa o da un promemoria.

**Quello che la pagina mostra e il pannello non ha ancora si carica da solo** (con l'estensione),
in sottofondo, appena apri il paziente: è **⭳ Carica i valori** senza il tocco — i valori (lo
storico del portale, o le finestre Risultati) e poi i **referti** che non sono di laboratorio,
**due alla volta al massimo** con la solita pausa a caso, quelli già salvati mai più, l'identità
controllata come sempre. Il **testo** si legge da solo **solo di ECG e radiografie** (dell'ECG
solo il referto scritto del cardiologo: da «Conclusioni» a «Il Medico»); **TC, ecografie, RM,
visite e consulenze** si salvano e basta: un tocco sulla riga li apre nel **visore** (se la
copia non c'è ancora la prende prima, nella stessa fila), mai il testo nel pannello.
**Solo quando c'è qualcosa di nuovo**, mai a orario: un **referto** non ancora salvato (salvato
non cambia più); il **laboratorio** quando la sua **firma** nella pagina cambia. Nelle pagine
vere una richiesta di laboratorio passa da «Prenotata» a «Erogata» (con «Visualizza Risultati»,
cioè una finestra Risultati) a «REFERTO» (il referto del LIS): l'icona di stato col suo titolo,
le finestre Risultati e i referti del laboratorio fanno la firma. Mentre è «Erogata» e i valori
arrivano uno a uno la riga **non cambia**: allora si ricontrolla quando apri il paziente o i
suoi **Esiti**, se l'ultima lettura ha più di **30 minuti** — e l'ora della tabella lo dice,
**«Letti alle 14:32 · parziale»** (↻ lo rilegge subito). È **una regola sola** (`serveLab`) per
tutti: l'apertura sul PC, il telefono, la scheda dietro, il ⟳ del tabellone. Mai per altro: non
uscendo e rientrando, non ricaricando la scheda, non per un PDF che manca. **Mentre un ordine lavora** — di qualunque paziente:
il motore che manda, la scheda dell'ordine, una conferma in sospeso, i fogli che vanno in
stampa — non parte niente di nuovo: quello che è già in volo finisce, il resto aspetta e
riprende da solo appena l'ordine ha finito. Si ferma se lasci il paziente (chi era in fila non
parte). **Quello che da solo non è riuscito** (un referto, i valori) non si ritenta a ogni giro:
da solo **una volta**, dopo 2 minuti (i valori di nuovo se la loro firma nella pagina cambia),
poi solo a richiesta: un tocco o un bottone ci provano sempre; un PDF che si è rivelato di un altro
paziente da solo non si riprende più (un tocco, in quella scheda, ne ridice l'errore; in una scheda nuova lo riscarica e lo ricontrolla). Nessun
orologio che ricontrolla con la pagina aperta: si rilegge aprendo. Mentre lavora, accanto a **↻** c'è un discreto **«↓ 2»** — quanti ne restano —, e se il Lab
non ha ancora una tabella dice **«Leggo i valori…»**; se non c'è proprio niente da leggere (né
prelievi né referti di laboratorio), **«Nessun esame di laboratorio»** (mai se la pagina ha referti di laboratorio) — anche col portale: lo storico resta un
tocco nel ↻ in cima (non il bottone grande), e dopo una lettura che non ha trovato niente dice quando («· letto
14:32»). Non parte mai nella scheda di un ordine, del Ponte, di un giro ripreso o con una
richiesta da confermare.

- **In cima, una riga**: i valori **fuori range** dell'ultimo prelievo di ciascun esame, i più
  gravi per primi (K, Na, Hb, troponina, lattati, pH…), la troponina con la misura precedente e la
  sua ora — `K 5.9↑ · Hb 9.1↓ · Trop 48↑ (12 alle 11:40) · 3 nuovi` —; oltre i sei, «+N». **«N
  nuovi»** conta i valori cambiati dall'ultima lettura e i referti mai aperti: un tocco li segna
  visti. A destra, da solo, **↻ Rileggi**: i valori, poi i referti non ancora salvati (anche quelli
  che da soli non sono riusciti, e quelli di un altro paziente: ripresi, si riguarda di chi sono); mentre lavora dice a che punto è («↻ 1/2…», «↻ referti 2/5…»).
  Niente altro: Salva, ↺ e Diagnosi non ci sono più (i referti si salvano da soli, si dimentica
  con ⋯ → Dimentica i dati…, la diagnosi va nelle Registrazioni).
- **In attesa**: in ogni sezione, ciò che è stato chiesto e non è ancora refertato — dalle righe
  del diario della pagina senza l'icona del referto — una riga sola ciascuna, con un sottile
  segno ambra a sinistra (niente fascia gialla) e **da quanto** aspetta (`1h20 RX TORACE ·
  richiesto 13:10`). Un esame di laboratorio i cui valori **hanno cominciato ad arrivare** (la
  finestra Risultati c'è) non aspetta più: **«parziale 15:11»**, in grigio, **senza orologio** —
  i valori sono già in tabella. Gli orologi di ECG e immagini restano.
- **Refertati**: una riga per referto, con data e ora, **una riga** di testo — le conclusioni se
  ci sono, se no la prima frase del referto, anche scritto tutto in maiuscolo (mai il titolo o la riga dell'esame, né «Quesito: …») e «nuovo» finché non l'hai aperto. Il più recente **non ancora
  letto** che ha un testo (ECG, radiografia) è già **aperto**, finché non ne apri o chiudi uno
  tu. Un tocco apre il **testo lì
  sotto** (un secondo tocco lo richiude), con **⧉ Copia** (ora, esame e paziente in testa, per il
  diario) e **↗ PDF**; **↗ PDF** c'è anche su ogni riga, a un tocco: la copia salvata si apre
  nel **visore** dell'estensione (paziente · esame · data in testa, ✕ o Esc e si torna agli Esiti;
  mai un referto di un altro paziente), altrimenti il documento del gestionale. Nel visore, un
  bottone solo, **Stampa** (già col fuoco: Invio, P o Ctrl+P): con la stampa automatica il PDF va **sull'A4** del medico, dalla
  copia salvata, con lo stesso motore della lista esami (ogni foglio annotato prima di partire,
  una volta sola: un doppio tocco è una stampa); senza, il dialogo di stampa del browser. Dell'**ECG** si mostra **solo il referto scritto** del
  cardiologo, mai le misure o le frasi della macchina; un tracciato senza referto scritto dice
  «Solo il tracciato della macchina». Di una **radiografia** si mostrano la riga dell'esame (titolo,
  data e ora) e il referto fra le due righe di trattini, mai l'anagrafica in testa, la modalità,
  l'operatore o il piè di pagina (stesso taglio sul PC, sul telefono e nella copia); se la struttura
  del PDF non è riconosciuta non si taglia a corpo, ma se ne vanno le righe che sono **certamente**
  cornice — nome e dati anagrafici del paziente (nato il, codice fiscale, sesso, età, episodio:
  solo se dopo l'etichetta c'è un dato, cioè codice fiscale, data, numero, M/F o il suo nome),
  intestazione di ospedale e reparto in testa, «Il Medico … / Dott. …» e il piè di pagina in coda
  (solo se dopo non c'è altro), i trattini — e **mai una riga di cui non si è sicuri** (il
  quesito, il titolo e ogni riga clinica restano, anche scritte in maiuscolo; se tutto sembrasse
  cornice, resta tutto). Gli altri documenti (consulenze…) stanno in **Altri
  documenti**, e si aprono nella loro scheda.
- **Di chi è il referto**: prima di mostrare un testo, il codice fiscale scritto nel PDF (o nome e
  data di nascita) si confronta col paziente. Fra i PDF che il portale mostra, quello rimasto
  aperto di un paziente di prima si scarta in silenzio: è normale. Ma se il PDF **scelto** — da
  salvare, mostrare nel visore, stampare o mandare al telefono — si rivela di un altro paziente,
  vuol dire che il pannello ha sbagliato: non si tiene, non si mostra, e lo si dice forte, in
  rosso, sulla riga e sulla striscia: **«Errore grave: questo PDF è di un altro paziente — non
  mostrato»**, e nel registro degli errori (sotto). Dalla striscia lo toglie il suo ✕ «Visto:
  togli»; la riga, il Registro e il registro degli errori lo tengono. Nel PDF non c'è niente da confrontare: il testo
  si mostra con **«intestazione non verificata»**.

**Lab** è un'unica tabella: gli analiti in riga, raggruppati per sezione fissa (*Emocromo,
Coagulazione, Biochim, Organi, Elettroliti e metabolismo, Emogas, Urine e altri liquidi*, e in
fondo **Altri** — i dettagli più sotto), una colonna per prelievo, **il più recente a sinistra**
(marcato «ultimo»). In cima a ogni colonna: **solo l'ora** se il prelievo è di oggi, **la data**
(27/08) con l'ora sotto se è di un altro giorno; **passando il mouse** sull'intestazione si legge
data e ora per esteso e **gli esami** compresi in quella richiesta.

**Fino a tre prelievi** la tabella lunga e stretta lasciava vuoto il resto del pannello: allora
**ogni sezione è un blocco** (Emocromo, Coagulazione, Organi, Emogas…) con **le stesse ore in
testa**, e i blocchi si affiancano finché c'è posto (una griglia, almeno 230 px l'uno, di più con
due o tre colonne). **Nessuna cornice scorre per conto suo**: scorre il pannello, una volta. Da
**quattro prelievi** in su resta la tabella unica di sempre. La riga in cima e il rosso dei fuori
range non cambiano; i referti (ECG, Imaging) stanno sotto il Lab.

- I nomi sono in **sigla** (`Hb`, `GB`, `PLT`…), con l'**unità fra parentesi accanto al nome**
  (`GB (×10⁹/L)`) e il **range nel tooltip del valore**. Il gestionale scrive «x10» e perde l'esponente:
  per i conteggi cellulari — globuli bianchi e formula, piastrine ×10⁹/L, globuli rossi ×10¹²/L — si scrive per
  esteso; ogni altra unità «x10» nuda resta com'è, mai un'ipotesi.
- La **formula leucocitaria** è una riga per cellula: il valore **assoluto** e fra parentesi la
  **percentuale** — `Neu 4.0 (56%)`. Il laboratorio le manda in coppia («Granulociti» e
  «Granulociti %»), che prima erano due righe con lo stesso nome. Il fuori range è quello
  dell'assoluto; una percentuale che arriva da sola resta da sola. Un nome fuori elenco è scritto **per esteso** e sottolineato a puntini — lo stesso
  vale per un'abbreviazione ambigua — e una riga piccola in cima dice **quanti** (**quali** apre l'elenco).
- **Il Lab sempre per primo**, a tutta larghezza; sotto, **ECG e Imaging fianco a fianco** quando la
  finestra è abbastanza larga (misurata sul contenitore, non sullo schermo: dentro la finestra da
  1150 px sì, nella colonna di «Affianca» no); stretto, uno sotto l'altro.
- La tabella (da quattro prelievi) è **larga quanto i suoi numeri**, non quanto il pannello: se allarghi la finestra i
  valori restano **accanto ai nomi** invece di allontanarsene, e sono allineati a sinistra
  (incolonnati dalle cifre tabulari).
- In rosso c'è **solo il valore**, con ↑ ↓: il nome resta a sinistra, sempre nella stessa colonna.
  Una cella **·** = quel prelievo non ha quell'analita; *in corsivo* = risultato ancora
  **parziale** (il laboratorio non ha finito — c'è una riga che lo ricorda sotto la tabella). Quando lo stesso
  analita arriva da esami diversi — l'emocromo del POC e quello del laboratorio, per dire — chi
  non è «il solito» porta un **asterisco o una croce**, spiegati nella legenda sotto la tabella.
- **⭳ Carica i valori** legge i prelievi non ancora letti: finché non c'è una tabella è **un solo
  bottone grande** al posto della tabella (i dettagli — quanti prelievi, da dove — sono nel passaggio
  del mouse, non in una riga che ripete le stesse parole); fatta la prima lettura è il piccolo
  **↻ Rileggi** in cima, che rilegge **tutti** i prelievi ancora aperti, a passo lento e uno alla volta.
  Con l'estensione il bottone legge **le finestre Risultati che la copia non ha per intero** — una
  piccola richiesta per prelievo, dal link della pagina — e poi **lo storico del portale**, in una
  scheda di sottofondo che si chiude da sola (vedi *Da dove viene la tabella*), per la storia. Fino
  alla 3.98.6 le finestre si leggevano solo se il portale non rispondeva: il portale non aveva la
  troponina che la finestra mostrava, e la tabella sembrava completa (vedi *La tabella completa*). Poi, con l'estensione, salva i **referti** non ancora salvati
  (ECG, immagini, visite: mai il laboratorio — vedi *Salvare i referti*). Con l'estensione lo fa
  già da solo all'apertura del paziente (vedi sopra): il bottone resta per rifarlo subito.
  **solo alterati** / **tutti** filtra le righe.
- Di un prelievo il gestionale può **non dare data e ora** (né nel campo nascosto della riga, né
  a video). Quei valori **non spariscono**: diventano la colonna **?**, in fondo a destra, con
  «ora ignota» sotto e il motivo nel tooltip. Un piccolo «? 1 senza ora» nella riga del titolo lo dice (il perché è nel passaggio del mouse), e il Registro
  elenca ogni prelievo letto con la colonna in cui è finito.
- **Un tocco su un valore lo segna**: giallo; un secondo tocco arancio; un terzo lo spegne. I segni
  sono tuoi, restano col paziente (24 ore, come una voce di «Da fare» senza ora) e sopravvivono al cambio di pagina.
- **Cosa è cambiato dall'ultima volta che hai guardato**: dopo un **↻ Rileggi**, in quel prelievo
  un valore cambiato ha **sfondo azzurro**, e lo stesso vale per un analita comparso da zero. Lo
  conta **«N nuovi»** nella riga in cima (il passaggio del mouse dice «N valori nuovi dall'ultima
  lettura»): un tocco spegne i marchi. La prima lettura di un prelievo è sempre il riferimento:
  non è mai un muro di marchi.
- Un avviso dice quali prelievi non si sono lasciati leggere (il **Registro** dice perché; **↻ Rileggi**
  riprova). Quanti ne mancano da leggere lo dice il passaggio del mouse su **⭳ Carica i valori**.
- La tabella mette insieme due cose: i prelievi letti **in questa scheda del browser** — sempre,
  anche col bookmarklet e senza estensione — e, quando è di questo paziente, la **scheda
  clinica** che l'estensione tiene in archivio (la tabella del portale, e i prelievi letti in
  altre schede). Un prelievo il cui referto è arrivato nel frattempo — e la cui finestra
  Risultati è quindi sparita — **resta in tabella** come colonna: non scompare mai.
- Il pannello **si allarga da solo** quanto serve alle colonne, fino all'**80%** dello schermo in
  larghezza e altezza — mai più stretto di come l'hai già ridimensionato a mano.
- Quando la scheda viene (anche) dal portale, sotto la tabella compare: *«Con lo storico del
  portale, letto per NOME · identità confermata dal paziente da cui l'hai aperta / dal codice fiscale / dal nome»*.
- In memoria c'è **una scheda per ogni paziente visto nelle ultime 24 ore**: è normale, e quelle
  degli altri non si mostrano mai. Se ne parla solo quando dal portale è **appena arrivato** (10
  minuti) uno storico che non è di questo paziente: *«Lo storico appena letto dal portale è di
  NOME, non di questo paziente: non lo mostro»* — di solito il portale era rimasto su un altro.
  Prima lo diceva su ogni paziente ancora senza scheda, e sembrava uno scambio di pazienti.

**I referti di laboratorio** (LIS) **non ci sono** quando la tabella del Lab li può mostrare — c'è
una tabella, o c'è da dove leggerla (estensione e portale) e la lettura non è fallita: lì quello
che dicono è già nei valori. **Senza tabella e senza portale** (il bookmarklet, per dire), o col
portale che la tabella non l'ha data, sono l'unico posto dove si vedono i
risultati finali: allora restano, **chiusi** sotto **«Laboratorio (N)»** in fondo agli Esiti — un
tocco li apre. La scheda **Esiti** non porta nessun numero. Un esito finale non sparisce mai:
«Nessun esito per questo paziente» compare solo quando non c'è davvero niente, nemmeno un referto
o una richiesta in attesa.

- **Il testo** lo legge **pdf.js** — il lettore PDF di Firefox, dentro l'estensione, caricato nella
  scheda solo quando serve: legge quello che legge Firefox (PDF cifrati, oggetti compressi, font di
  ogni tipo, **testo ruotato** come negli ECG in orizzontale). Senza estensione resta il lettore
  interno, più semplice (anche lui legge il testo ruotato). I referti sono **PDF di testo, mai
  immagini**: se il testo non esce è uno sbaglio del lettore, non del referto — il PDF **si tiene**
  lo stesso e si apre, e la **diagnosi** — com'è fatto quel PDF (versione, cifratura, font, filtri:
  **mai il contenuto**) — va da sola nelle Registrazioni, per correggerlo. Se il pannello non lo legge ci
  prova il **service worker**; se neanche lui, il pallino è rosso col motivo — e il documento **si
  apre lo stesso, con lo stesso tocco**.
- **Salvare i referti.** Prima era solo una decisione del medico; ora, **su sua richiesta**, lo fa
  anche l'apertura del paziente (vedi in cima agli Esiti). Lo prende l'apertura, un tocco sul
  referto (il testo è lì sotto, e la copia resta: pallino verde), **↻ Rileggi** o
  **⭳ Carica i valori** (dopo i valori), che prendono tutti quelli non ancora salvati — ECG,
  immagini, visite e consulenze, **mai il laboratorio** — **due alla volta al massimo**, con una
  breve pausa a caso prima di ognuno, gli altri in fila («in fila» sulla loro riga). Di **ECG e
  radiografie** legge subito il testo; di **TC, ecografie, RM, visite** guarda solo **di chi è**
  (un PDF intestato a un altro paziente non resta, e resta segnato per tutte le schede finché una copia
  ripresa non si rivela sua) e lo lascia al visore. Al telefono va solo una copia di cui si è guardato
  di chi è (`chiRef`: lo sa la copia stessa; una ripresa nasce senza). Quelli già salvati non
  si riscaricano. **Il testo di ECG e radiografie già salvati si legge sempre**, appena apri gli
  Esiti, dalla copia su questo computer: nessuna richiesta.
  Le copie si dimenticano con **⋯ → Dimentica i dati…**, o scadono da sole. Un referto che non si lascia
  salvare (pallino rosso, il motivo al passaggio del mouse e nel Registro) resta apribile con un
  tocco.
- **ECG e radiologia nel portale**: se il gestionale rimanda il referto al portale clinico, lo
  stesso link si apre in una scheda dietro; là la pagina mostra il PDF e lo script del portale ne
  passa una copia. Il portale può mostrarne più d'uno (quello rimasto aperto prima, poi il tuo):
  si tiene quello di **questo paziente** e dell'esame chiesto, mai semplicemente il primo; se sono
  tutti di un altro, nessuno, e il pallino rosso lo dice. **Una scheda del portale alla volta, per
  tutto il browser** (referti e storico, di tutte le schede e del telefono): ognuna è un accesso
  nuovo al portale, e chi arriva aspetta in fila che quella prima abbia i suoi dati. Lo stesso
  referto chiesto da due parti si prende una volta sola. Se il portale vuole aprire il PDF in una
  scheda nuova, in una scheda dietro non lo fa (la scheda sa da subito di essere nostra); una che
  sfuggisse non ti passa davanti e si chiude da sola — mai una scheda del portale aperta da te.

> Perché i referti restano fuori dalla tabella dei Valori: referto e prelievo sono due cose
> diverse per il gestionale (un referto per documento, un accesso per prelievo, senza una chiave
> comune) e un abbinamento "a occhio" per nome ed ora prima o poi metterebbe i valori di un
> prelievo sotto il documento di un altro. Meglio due sezioni distinte e oneste che una fusione
> plausibile ma sbagliata.

#### Tabella esami, dentro la pagina del paziente

Un interruttore in cima al menu ⋯ — **Nel gestionale · Tabella esami**, per questo PC, **spento
di default** — mette gli Esiti anche nella pagina del gestionale: dopo la fascia dei filtri del
diario (Tutti · Valutazioni · … · Prestazioni PS) e prima della lista «Data · Descrizione ·
Utente», una barra sempre in vista, su una riga sola: il bottone scuro **▾ Tabella esami**, i
fuori norma («Hb 118↓ · K 3.2↓ · PCR 68↑ … +7»: sigla, valore e freccia; prima i nuovi — lo
stesso «nuovo» del corpo, dall'ultimo sguardo — in grassetto col puntino blu, poi gli altri dal più lontano dall'intervallo;
solo voci intere, poi «+N», che apre), i referti solo se c'è qualcosa («2 referti nuovi · 1 in
corso»), **↻ Rileggi** e, piccolo accanto, «letti alle HH:MM» (ambra oltre un'ora). Aperto: il
laboratorio a tutta larghezza — i fuori norma per primi col valore di prima, poi i gruppi come
nella vista Compatta — e sotto i referti, una riga ciascuno con la conclusione su due righe (un
clic, o il passaggio del mouse, per il testo intero), «in corso» in grigio. Spento, nella pagina
non c'è niente; spegnerlo la toglie subito anche dalle altre schede.
(3.99.3) Su una pagina del paziente coi pulsanti delle richieste **assenti o spenti** (il gestionale la mostra in sola
lettura: un login che non può, o un paziente di un'altra area) la Tabella c'è lo stesso, solo «Esami», se la pagina è
certamente di un paziente; e se nel gestionale non c'è il medico di questo PC (o non si sa) quello che legge resta in
quella scheda (regola 15); nella **Stampa Infermeria**
è la sola cosa che PS Assist fa nel gestionale (vedi «Installare la stampa in Infermeria»).

- **Ridotta, di default.** Il corpo si apre **sopra la pagina** (il diario non si muove), sotto la
  barra o sopra se sotto non c'è posto, alto al massimo `min(560, innerHeight − 200)`, se il
  puntatore resta fermo 400 ms sul bottone o sulla riga dei fuori norma (non sul resto della
  barra) — mai senza un movimento vero del mouse dopo il caricamento o uno scorrimento (il
  gestionale ricarica a ogni salvataggio), mai entro 1,5 s da un tasto, mai col tasto del mouse
  premuto. Si richiude quando il puntatore resta fuori da barra e corpo (12 px di tolleranza)
  300 ms, con un clic fuori (che arriva comunque alla pagina), con Esc, o se la barra esce dallo
  schermo; non col fuoco dentro, un ordine in corso, una terapia che parte da «Farmaci» o del testo selezionato. Dopo una chiusura
  non si riapre finché il puntatore non è uscito ed è rimasto fuori mezzo secondo. Da tastiera:
  il Tab sul bottone non apre; Invio o ↓ sì, Esc chiude. Le prime tre volte, nel corpo, «Passa
  sopra per vedere · clic per tenerla aperta».
- **Tenuta aperta**: un clic sul bottone (o **📌 Tieni aperta** nell'intestazione del corpo) la
  apre dentro la pagina, come prima (il diario scende), finché un altro clic (o **Riduci**) non la
  riduce; si ricorda per questo PC (`tabEsami.fissa.v1`). Tenuta aperta, il passaggio non fa niente.

- **I dati sono quelli del pannello**, letti come li legge il pannello (all'apertura del
  paziente, `autoCarica`): il riquadro non chiede niente. **Carica** — solo da un clic — è il
  ↻ Rileggi degli Esiti: `caricaValori` e poi `caricaReferti`, con i loro limiti; quello che non
  si è lasciato leggere lo dice una riga nella barra («1 referto non letto»).
- **All'apertura, da sé, la lettura di ↻ Rileggi — quando serve, e solo allora** (3.97.1). Aprire la
  pagina è il gesto del medico (regola 15): con la Tabella accesa, i valori salvati si vedono subito e,
  **una volta per caricamento della pagina**, la stessa lettura di ↻ Rileggi (`caricaValori`, poi i
  referti non salvati: nessuna richiesta in più) parte se di questo episodio non si è mai letto niente,
  se la pagina mostra un risultato o un referto che la copia salvata non ha (il laboratorio nella
  pagina e nessun valore nella copia di questa scheda; un risultato chiesto dopo l'ora della copia; la
  firma del laboratorio cambiata), o per la regola del laboratorio a metà (`serveLab`) — uguale col
  pannello aperto, ridotto alla pill o chiuso. Prima decideva solo `serveLab`, che guarda l'ultima
  lettura riuscita di **tutto il PC** (`autoCarica.v1`: anche il telefono, il ⟳, un'altra scheda, o una
  lettura che non aveva trovato niente) e mai se la copia che la Tabella mostra ha davvero i valori:
  «Nessun valore di laboratorio · letti alle 08:59» e niente finché il medico non toccava ↻ Rileggi.
  Nessun orologio; mai ripetuta dalle ricariche al fuoco del gestionale (un segno per scheda in
  `sessionStorage`, `tabEsami.auto.<episodio>`: una lettura interrotta da una ricarica si riprova una
  volta sola, dopo 2 minuti); dopo due fallimenti, solo ↻. La barra dice cosa succede: **«Leggo…»**
  mentre legge, **«Non ancora letti»** se non si è mai letto, **«Nessun valore di laboratorio · letti
  alle HH:MM»** se letti senza niente (l'ora è solo quella di una lettura del laboratorio: mai quella di
  una scheda clinica nata da un referto archiviato), il perché e **«↻ Riprova»** se non è riuscita;
  **↻ Rileggi** legge sempre. Il Registro ha una riga per pagina, senza il paziente: «Tabella esami:
  lettura all'apertura — sì: la pagina ha del laboratorio che la copia di questa scheda non ha ·
  pannello ridotto alla pill · copia vuota · ultima lettura riuscita 08:59 · laboratorio nella pagina sì ·
  portale sì» (o «— no: …» col perché).
- **Apri** c'è solo su un referto già salvato da questo PC (la stessa memoria degli Esiti) e apre
  quella copia nel visore; nessuna richiesta per sapere se c'è. Le immagini (la «lastra») il
  pannello del PC non le tiene: lì nessun comando.
- **L'altezza non salta**: al primo disegno il riquadro prende l'altezza del suo contenuto (con
  un tetto largo, perché il medico non vuole scorrere), poi resta quella finché la pagina è
  aperta — dati nuovi scorrono dentro. La prima apertura di un episodio nella scheda, senza
  niente in memoria, cresce una volta sola: quando finisce la lettura che il pannello fa da sé. Alla ricarica si riadatta, mai sotto l'altezza già avuta
  dallo stesso episodio in quella scheda. Cambiano l'altezza a pagina ferma solo i clic su
  Tabella esami e ↻ Rileggi. (Sovrapposto, la stessa altezza, sotto il suo tetto più basso.)
- Un ospite solo, col suo Shadow DOM, fra le due tabelle: mai dentro un `<form>`, mai una riga
  di tabella del gestionale; chi legge la pagina (il pannello, il telefono, il registratore) non
  lo vede — il registratore lo toglie dalle istantanee come il pannello. Un clic nel riquadro
  non sposta il fuoco: si continua a scrivere dov'eri. Non si stampa. Il punto: la tabella dei
  filtri del diario (da `#ConsegneFiltro`, o dalle spunte `#ALLCHK`/`#EPDICHK` se il modulo non c'è)
  e, nello stesso genitore, la tabella della lista — saltando quello che non si vede (nella pagina
  vera fra le due c'è un `<link>` a un foglio di stile: la 3.95.1 lì si fermava). Fuori da ogni
  `<form>`. Il Registro dice, una riga per pagina, dove l'ha messa o perché no, coi soli nomi di
  tag, id e classi.
- **Due schede, «Esami» e «Richieste»**, nell'intestazione del corpo (si parte sempre da Esami). «Richieste»
  è la scheda Richieste del pannello, non una copia: lo stesso HTML (`viewIdle`), gli stessi gesti
  (`legaRichieste`, la stessa per il pannello e per la pagina), la stessa selezione, lo stesso
  quesito, la stessa Conferma (`launch` → l'ordine in sottofondo di sempre, con i suoi controlli).
  Un esame scelto qui è scelto anche nel pannello. In alto la casella «Quesito o esame…», in mezzo
  il catalogo che scorre, in fondo — sempre in vista — la riga dell'ordine («Invio 3 esami…» →
  «Etichette in stampa…» → «Fatto: 3 esami richiesti · 2 etichette», o l'errore con le parole
  della striscia), il carrello e la Conferma. Cambiare scheda non cambia l'altezza (le Richieste
  hanno un minimo comodo, e il riquadro tiene il più alto dei due).
- **«Farmaci», la terza scheda (3.96.6)**: la **Terapia del telefono, dal PC** — deciso dal medico, per
  provarla da qui esattamente come se venisse dall'iPhone. Lo stesso schermo, in una colonna stretta: chi è e
  le allergie (le parole del PC: `pontePazienti`, `ponteAllergie`), le terapie confermate («Letto sul PC alle
  …», ↻ Rileggi; aprire la scheda è il tocco sulla Terapia del telefono, e legge), **＋ Farmaco** coi preferiti
  e il farmaco scritto a mano («Inserisci: …», 3.98.3 — la tendina del gestionale solo a richiesta, col nome; due
  voci uguali non si scelgono da qui), poi dose, unità, via e
  «Altro», il riepilogo col nome e le allergie — che resta in vista in fondo al corpo — e **«Conferma per ROSSI
  M.»**. Gli stessi comandi del telefono (`terapie`, `terapiaCerca`, `terapiaAggiungi` col suo numero,
  `terapiaFine`: lo stesso oggetto, `farmacoComando`) vanno al service worker (`ponteTerapiaDalPc`), che li fa
  passare per **la stessa strada**, `ponteRisposta`: la sola lettura e la pausa, il paziente controllato nella
  scheda del gestionale (`ponteEsegui`), la scheda dietro sulla pagina del paziente, il **suo** pulsante
  «Terapia», `riempiTerapia`, ogni campo riletto, «inviato» annotato prima del «Conferma» della pagina, il
  controllo dopo, una volta sola per numero. **Non serve un iPhone**, né associato né collegato (senza, il PC
  non tiene l'ultima lettura: ogni lettura è la pagina riletta dietro). La scheda del medico non si muove, non
  si ricarica e non prende il fuoco (la casella lo prende solo se ci clicca; dopo l'invio resta dov'era).
  **Solo per l'episodio della pagina, e solo se è certo**: l'episodio dell'indirizzo, del pannello e del
  riquadro uguali, il paziente nell'elenco del PC, non dimesso, con la sua pagina, e il nome in testa alla
  pagina uguale a quello dell'elenco (lo stesso che la scheda dietro controlla) — se no la scheda lo dice e
  niente parte; il service worker, da parte sua, rifiuta un episodio che non è quello della pagina che lo
  chiede. L'esito nella scheda: **in corso**, **✓ Confermata**, **non confermata** col perché, o **«Non so se
  la terapia è andata a buon fine…»** (tocca al medico guardare: ↻ Rileggi la Terapia, mai un secondo invio);
  sugli ultimi due **⧉ Copia il resoconto**: la traccia del giro, che la scheda del medico apre col numero
  della richiesta e in cui la scheda dietro scrive i suoi passi. Il Registro del ponte dice «Terapia di … da
  «Farmaci» sul PC». Mentre parte, il corpo sovrapposto non si chiude (né col puntatore fuori, né con un clic
  fuori, né con Esc), e l'esito arrivato col puntatore fuori resta finché il puntatore non ci torna sopra.
  Codice: `54-tabella-esami.js` («Farmaci»), `ponte-sw.js` (`ponteTerapiaDalPc`). Prove:
  `test/nodo/tabella-farmaci.mjs`.
- **Il fuoco resta al medico.** Solo la casella lo prende, e solo se ci clicca; voci, bottoni,
  schede e carrello no. Alla Conferma la casella lo lascia, e non va da nessuna parte nostra:
  l'ordine gira in una scheda di sottofondo che nasce dietro, e le etichette di un ordine partito
  dalla pagina non aprono mai da sole il dialogo di stampa (con la stampa automatica escono e
  basta; senza, aspettano un tocco su «Stampa», nella riga dell'ordine o nella striscia). I tasti
  scritti nel riquadro non arrivano alla pagina, e Invio nella casella non invia moduli. La
  Conferma si spegne, col perché, se il pannello ha in mano un altro episodio o sta già mandando.
- **L'anteprima sulle icone del diario** (con la Tabella accesa; spenta, niente). Il puntatore fermo **300 ms**
  sull'icona «Visualizza Risultati» o su quella del referto di una richiesta — mai mentre la attraversa, mai entro
  1,5 s da un tasto, mai col tasto del mouse premuto, e dopo uno scorrimento solo con un movimento vero — apre
  accanto all'icona (a destra, o a sinistra se lì c'è più posto; mai sopra l'icona) un riquadro con la freccia e
  un ponticello verso di lei, e l'icona con un anello finché resta aperto:
  - **laboratorio**: i valori di **quella richiesta soltanto** — nome, valore, unità, intervallo, i fuori norma in
    rosso con la freccia come nella Tabella, i parziali in corsivo — in tante colonne quante servono a vederli
    tutti senza scorrere (al più 24 righe per colonna se c'è posto per un'altra); se non ci stanno, la scrittura un
    passo più piccola; solo alla fine scorre. In testa l'ora della richiesta e «letti alle HH:MM»;
  - **referto** (radiologia, consulenze, ECG): la pagina **a tutta altezza** (8 px sopra e sotto, larga quanto il
    formato della pagina): il PDF salvato su questo PC disegnato da pdf.js come nel visore, dopo il controllo di
    chi è (regola 18); senza PDF, il testo già letto come una pagina pulita. Più pagine scorrono dentro;
  - le immagini (la fotocamera), «Erogata», le stampe: niente.

  L'icona si lega ai dati **solo per la stessa riga o lo stesso numero di richiesta**: «Visualizza Risultati» → la
  finestra Risultati della riga (`RCS_ACCESSO_ID`, i valori letti in questa scheda); il referto → il referto della
  riga (`REFERTO_ID`); il referto di laboratorio → i valori letti dalla finestra Risultati della **stessa
  richiesta** (`RICHIESTA_ID`, che ora la lettura di un prelievo si ricorda), se no il suo PDF come pagina. La
  tabella del portale non dice di che richiesta è un prelievo: da lì non si attribuisce niente (mai per nome e
  ora). **Il passaggio non chiede niente al gestionale**: quello che c'è si mostra subito; il resto è «Non ancora
  letto» con **⭳ Leggi**, il gesto del medico, che legge quella voce coi lettori di sempre (la sua finestra
  Risultati: `leggiPrelievo`; il referto: la fila dei referti e `scaricaReferto`, poi di chi è) e i loro cancelli
  (`cancelloMotore`: con un ordine in corso «Aspetto che finisca…»), e la mostra. Si chiude 250 ms dopo che il
  puntatore ha lasciato icona, ponte e riquadro, con Esc, con uno scorrimento della pagina, con un clic fuori
  (anche sull'icona: la finestra del gestionale si apre come sempre) o quando se ne apre un altro. Non prende il
  fuoco e non ferma il clic dell'icona. Un ospite solo (`#psassist-icone`, Shadow DOM) appeso a `<html>`, fuori
  da ogni `<form>` e dal flusso della pagina, c'è solo mentre è aperto; non si stampa, il registratore non lo
  vede. Codice: `src/core/55-icone-anteprima.js`. Prove: `test/nodo/icone-anteprima.mjs`.
- Solo nell'estensione (nel bookmarklet né il riquadro né la voce del menu); non nella build di sola lettura, non nelle schede di un ordine o del ponte. Codice: `src/core/54-tabella-esami.js`.

### Aggiorna da solo · i miei pazienti

Sotto ogni paziente, nella Lista del pannello (non nella colonna stretta accanto alla mappa, che resta compatta) e sul telefono, una riga quieta dice che cosa aspetta e che
cosa è arrivato: «in attesa: Lab (da 35 min) · TC torace» → «✓ Lab pronto 14:32 · RX refertata 14:40». Viene
dalle icone della lista dell'area che carichi e dalle pagine lette — per **tutti** i pazienti, senza
nessuna richiesta in più. Quello che è arrivato dopo l'ultima volta che hai aperto il paziente resta in
evidenza finché non lo apri.

**⋯ → Nel gestionale · Aggiorna da solo · i miei pazienti** (spento di norma): acceso, gli esami e i referti
dei **tuoi** pazienti si leggono da soli quando arrivano, così aprendoli è già tutto lì — al più una richiesta
al minuto, 30 l'ora (regola 15). Sotto l'interruttore: «riconosco N pazienti tuoi · N richieste nell'ultima
ora · ultima 14:32», o perché è fermo. I tuoi pazienti sono quelli col tuo nome nella colonna Medico: il
nome si impara la prima volta che prendi in carico un paziente («Presa in carico», in quella scheda), o lo
scegli lì sotto («Chi sei nella colonna Medico?», fra i nomi dell'ultima lista); «Non sono io» lo dimentica.
Un altro utente nel gestionale ha il suo: finché non c'è, niente parte. Ogni lettura da sé lascia una riga
nel Registro (che cosa, perché, com'è andata; nessun paziente). Due fatti visti nel diario delle icone di un
turno vero, su cui la raccolta si appoggia: nelle righe della lista l'episodio della riga e il `PSO_ID` delle sue
icone sono lo stesso numero (il controllo resta: una riga che non torna si salta); e una richiesta la cui icona
sparisce mentre compare un `referto.gif` o un `foto.png` è refertata (84 + 74 + 22 casi, nessuno contrario).
Il codice: `src/core/27-segue-esami.js` e
`extension/segue-sw.js`; le prove `test/nodo/segue-*.mjs`.

### Chi c'è, e chi è stato dimesso
Nell'elenco **Pazienti** ogni scheda ha **Dimesso ✓**: il paziente esce dall'elenco principale e
finisce fra gli **Archiviati** (in fondo, con il conteggio). Da lì lo si può **↩ riportare** fra gli
attivi. L'elenco tiene un giorno e centocinquanta pazienti: un turno è di dodici ore; i dati dei
pazienti scadono da soli in 12–24 ore.

**⋯ → Dimentica i dati…** è l'**unico** comando che cancella: due
tocchi («Dimentico tutto? Tocca di nuovo»: vale 6 secondi, poi il bottone torna «Dimentica i dati…»), poi «Dati dei pazienti dimenticati · **Annulla**» per 8 secondi, come per ogni altra cosa
che si può rimpiangere: Annulla rimette tutto com'era (le altre schede e l'estensione si
puliscono finiti gli 8 secondi, o subito se cambi pagina). Via **tutto** quello che sa dei pazienti e del turno — elenco, aree e posti
nelle stanze, stato degli esami, «Da fare», note e segni, valori, referti salvati e il loro testo, schede
cliniche, ordini finiti, richieste da confermare, quesiti, la memoria di ogni scheda aperta, gli
ordini che ricorda il Ponte, le letture di cartella e terapie che il Ponte tiene per l'iPhone e le
sue note coi nomi, la registrazione non salvata e gli ultimi minuti di quella automatica, **gli zip
salvati** (anonimizzati, ma di questo turno), del registro degli errori le voci che portano un paziente
(un episodio, una richiesta, un referto, il testo di una pagina) e, dai numeri delle accettazioni mandate
dal telefono, il nome. **Restano**: stampanti e
stampa automatica, indirizzo del portale, associazione con l'iPhone, fogli di dimissione ed EO,
le stanze, le opzioni delle aree, la finestra; le altre voci del registro degli errori (stampe, Ponte,
registratore, eccezioni); i **numeri** delle terapie e delle accettazioni mandate dal telefono (episodio,
fase, esito — per una terapia la riga del farmaco), perché un rinvio dello stesso numero non rifaccia
mai il clic; la cache del browser (Chrome: la svuota lui, o le sue impostazioni) e gli zip già scaricati. Non c'è mentre questa scheda manda un giro (un
ordine in coda o delle etichette che aspettano non lo tolgono).

**Il nome viene dal riquadro del paziente**, quello colorato in testa alla scheda (episodio, nome,
nascita, codice fiscale, motivo): la sua riga più grande. **Non dal titolo della scheda del
browser**: il gestionale ci scrive il nome su certe pagine e «Pronto Soccorso» su altre, e quel
titolo era entrato in elenco come se fosse un paziente. Il titolo vale solo come ripiego, dove il
riquadro non c'è, e solo se sembra un nome (niente cifre, niente «Pronto Soccorso», «Lista»…); un
«Pronto Soccorso» già in memoria si mostra come «paziente» finché non riapri la sua pagina.
Nel riquadro, **accanto al codice fiscale**, c'è un'icona ⧉: un clic lo copia negli appunti (✓ per
un attimo). È l'unica cosa che il pannello aggiunge alla pagina del gestionale, e il suo clic non
fa scattare il doppio clic del riquadro. C'è anche sulla **pagina di dimissione** (3.98: la sua testata è lo
stesso riquadro). Non è dentro il modulo del gestionale e non lo può inviare, non prende il fuoco, **in stampa
non c'è**, e il registratore la salta come il pannello (`data-psassist="cf"`). Prova:
`test/nodo/cf-dimissione.mjs`, sulla pagina d'esempio `esempi-gestionale/dimissione.html`.

### Nota sul paziente
Non c'è più un campo a parte: la nota è la **prima voce di Da fare** (vedi *Pazienti*), il post-it
che si legge sulla riga. Sulla pagina di un paziente le sue cose da fare sono **sempre in vista**,
senza un tocco, in un posto solo: ridotto il pannello in un foglietto giallo sotto la pill — al più
tre righe (la prima è la nota), poi «+N»; un tocco apre la lista al suo posto —, aperta la finestra
nel blocco **Da fare** in cima alla scheda, e nell'icona dell'intestazione, accanto al nome, solo
quante sono (una volta sola: la stessa riga non si legge due volte; col blocco ridotto, l'icona dice
la prima voce e «+N»). Se non ha niente da
fare, niente. Quelle scritte prima sono diventate voci da sole, sul paziente
giusto: per codice fiscale, o per nome solo se in elenco non c'è un omonimo — una nota di chi non è
in elenco aspetta lì finché scade.

### Modificare i fogli in fretta: `dist/dimissioni.html`
Una **pagina sola**, senza server: si apre col doppio clic e dentro ci sono già gli otto fogli in
servizio. Clicchi un titolo o un testo e scrivi — nessun tasto «modifica», nessuna schermata.
**+ Nuovo foglio**, **↑ ↓** per riordinare, **🗑** per buttarne uno (chiede conferma).
**⬇ Salva** scarica `dimissioni.json` *e* lo copia negli appunti, nella forma esatta che il pannello
importa con **Importa i fogli…** (in fondo ai fogli, in Dimissioni): si passa da lì e i fogli nuovi sono in servizio. Il lavoro a metà resta
nel browser, quindi chiudere la pagina non costa niente; **↺ Originali** rimette i testi spediti.
La pagina sta nello zip e si rigenera con `npm run editor`.

### EO
Un elenco di **esami obiettivi da incollare in cartella**, scritti dal medico e tenuti verbatim.

- **Mio solito base** (in cima, breve, su tre righe) ed **EO generale** (completo, tutto negativo,
  su cinque righe: generale · torace e cuore · addome · arti · neuro e cute): un tocco e il testo
  è negli appunti, con gli a capo.
- **Aggiungi per caso**: una tendina con nove quadri (*dolore toracico, dispnea, dolore addominale,
  cefalea, trauma/caduta, sincope, lombalgia, vertigine, pediatrico*) e quattro **frasi pronte**
  (rettale rifiutata, neuro poco collaborante, NEXUS, segni d'allarme spiegati). **Sceglierne uno lo
  copia da sé**: nessun secondo passaggio.
- Il testo scelto **resta scritto sotto la tendina**, così si vede cosa è finito negli appunti, e
  **⧉ Copia di nuovo** (che compare **solo dopo una scelta**) lo ripete senza doverlo riscegliere. La
  scelta sopravvive al cambio schermata.
- Si usa in due incollate: prima l'EO generale, poi l'aggiunta del caso. I testi sono **uguali per
  tutti i pazienti** — quello che riguarda *questo* paziente si scrive in cartella (lo dice il passaggio
  del mouse su «Aggiungi per caso»: in fondo alla schermata non c'è nessun paragrafo). Nessun dato di
  paziente entra qui (è un controllo del collaudo).

I testi stanno in `src/eo.json` e sono compilati dentro l'estensione: **zero richieste al server**.
**✎ li riscrive dal pannello**, come i fogli di dimissione: accanto all'EO generale e accanto al
caso scelto. La tua versione resta su questo computer e si copia al posto dell'originale; un
**•** accanto al nome (anche nella tendina) dice che è riscritto da te, **⟳** che nel frattempo è
cambiato l'originale. **↺ Originale** (due tocchi) torna al testo di partenza.

### Moduli di consenso (nelle Dimissioni)
Nella schermata **Dimissioni**, sotto i fogli (non c'è più una scheda Consensi), sei moduli da
firmare, dentro l'estensione: **Emocolture**, **HIV Dipendente**, **Lesioni
Animali**, **Antitetano**, **TAC cmdc**, **Emotrasfusione** (il pacchetto trasfusionale:
consenso informato, richiesta emocomponenti, dichiarazione del medico in urgenza).
Le **deleghe per il ritiro** — **Ritiro esami**, **Ritiro referto RX**, **Ritiro cartella e CD**
— non sono consensi: si danno a chi va a casa, e stanno in fondo, sempre
aperte, in un riquadro loro («Moduli per il ritiro», un altro sfondo) sotto i consensi.
Un tocco apre direttamente il dialogo di stampa, come per la lista esami (con la stampa
automatica va dritto all'A4, senza dialogo); un modulo di più pagine
dice **quanta carta esce** prima che tu prema Stampa. (Che i moduli stanno dentro l'estensione e che non
esce nessuna richiesta è nel passaggio del mouse sul titolo dell'elenco, non in un paragrafo.)

I file stanno nella cartella `extension/consensi/`: **niente rete, niente server**. Si aprono anche
se il gestionale è lento o giù, e per stamparli non esce una singola richiesta dal computer (è un
controllo del collaudo). Col preferito (bookmarklet) la sezione c'è ma i PDF no: quelli vivono
nell'estensione.

### Nomi che il pannello non conosce
Le sigle (`Emoglobina` → `Hb`) sono un elenco scritto a mano: fuori da quell'elenco
un'abbreviazione sarebbe **un'ipotesi**, e un'ipotesi che sembra una sigla nota è il modo in cui
si legge l'analita sbagliato. Quindi:

- **due esami che si abbrevierebbero uguale** nello stesso prelievo (`PTT secondi` e `PTT Ratio`,
  `Granulociti` e `Granulociti %`) vengono **scritti per esteso tutti e due**: due righe con la
  stessa etichetta sono peggio di un nome sconosciuto;
- il **campione fa parte del nome**: siero, plasma e sangue non aggiungono niente (`S-ALT` → `ALT`),
  ma ogni altro campione resta scritto nella sigla (`U-Emoglobina` → **`U·Hb`**, `Lcr-Glucosio` →
  `LCR·Glu`). L'emoglobina delle urine non diventerà mai `Hb`;
- un nome fuori elenco è **scritto per esteso** e **sottolineato a puntini**, mai abbreviato a caso;
- niente riga ambra sullo schermo: il dettaglio — **quali** nomi non sono in elenco e **quali righe
  non sono state lette**, con nome e valore — sta nel **Registro**, una volta per ogni
  cambiamento;
- una riga che il lettore rifiuta (niente data, niente range, niente stato: di solito è
  un'intestazione) **non sparisce**: finisce nel Registro, col suo valore. Se è un esame vero lo
  trovi lì e apri la finestra nativa. Lo stesso vale nello Storico per una riga che non sta in
  colonna (meno celle dell'intestazione): non viene indovinata, viene dichiarata.

Vale sia per i valori di un prelievo sia per la tabella dello Storico.

### Da dove viene la tabella (scheda clinica e portale)
Il gestionale ha una pagina che mette **tutti i prelievi affiancati**: dal paziente, a sinistra,
**Storico dati clinici › Tabella**. Il pannello **la legge da lì** — non chiede niente al server,
nemmeno una richiesta in più: legge la tabella che hai già davanti.

- Aprendo quella pagina compare in basso una striscia: *«90 esami · 4 prelievi letti — COGNOME
  NOME»*. Se sposti le colonne o cambi il periodo, **↻ Rileggi** aggiunge i prelievi nuovi a
  quelli già letti (non li sostituisce).
- **Non serve aprirla a mano: ⭳ Carica i valori lo fa da sé.** Il pannello prende il link
  «Storico Dati Clinici» **di questa pagina** — mai un indirizzo costruito, mai una richiesta
  diretta al portale — e l'estensione lo apre in una **scheda di sottofondo**, accanto, senza
  toglierti la vista. Lì la tabella si legge come quando la apri tu; se il portale la tiene
  dietro la voce **Tabella**, la si apre con un clic nell'interfaccia, come faresti tu (solo nelle
  schede aperte così). Il portale disegna **solo le colonne in vista** (quattro prelievi alla
  volta): nella scheda di sottofondo la tabella si **scorre da un capo all'altro**, a passi, come
  faresti tu, e ogni passo aggiunge i prelievi nuovi — così arrivano tutti, non i primi quattro.
  Arrivata la tabella, la scheda **si chiude da sola** — se ci sei andato
  sopra, resta tua. Per chi è lo sa la scheda stessa: la apre il pannello di quel paziente.
  La scheda del portale che hai aperto tu non si tocca. Una tabella che arriva a pezzi si legge
  al più per un minuto. Se in 30 secondi la tabella non arriva
  (il portale chiede di entrare, si apre altrove, mostra un altro paziente) il pannello **dice
  perché** e il link a mano resta. Nessun permesso nuovo per l'estensione.
- **La scheda clinica si fonde, non si sovrascrive.** Il portale, le finestre Risultati e i
  referti letti scrivono nella stessa scheda del paziente: ognuno rilegge quello che c'è, fonde e
  riscrive dicendo da quale revisione è partito — se nel frattempo un altro ha scritto, rilegge e
  rifonde. Prima l'ultimo a scrivere cancellava gli altri: la tabella del portale arrivata dopo i
  Risultati si portava via i prelievi letti e i referti salvati.
- **Lo stesso esame scritto in due modi è una riga sola.** Il portale scrive «S-Sodio», la
  finestra Risultati «Sodio»: erano due righe, e mezza chimica compariva due volte. Il prefisso del
  campione (S-, P-, B-) non fa l'identità quando il resto è un nome noto; U- (urine) resta a
  parte, «S-100» e «B-12» restano interi, pCO₂ = pCO2. Due nomi diversi che nello stesso prelievo
  si contraddicono (S-Sodio e P-Sodio) non si coprono mai. «PTT Ratio» ha una sigla sua (PTTr),
  e «cK+» dell'emogas è potassio, non CPK.
- **Lo stesso esame chiesto due volte è una riga sola.** Con «EMOCROMO» e «EMOCROMO CON FORMULA»
  nella stessa richiesta il portale dà ogni analita due volte, coi valori uguali e a volte col nome
  scritto in due modi («MCH Cont. Medio Hgb», «… Media Hgb»): in tabella erano doppioni. Due righe
  della stessa sezione con la stessa sigla diventano una se dicono la stessa cosa — tutte e due
  assolute o tutte e due percentuali, almeno un prelievo in comune, lo stesso valore in ognuno
  («131» e «131.0» sono lo stesso numero). Un solo valore diverso, e restano due. E le **colonne
  vanno sempre in ordine di tempo**, anche quando il portale le dà dalla più recente: prima
  «ultimo» poteva finire sul prelievo più vecchio.
- **L'emogas resta diviso dal laboratorio.** Hb, Ht, K, Na, Cl, Ca++, glucosio e lattato fatti
  dall'**EGA** non sono quelli dell'emocromo o della chimica: stanno nella sezione **Emogas**, su
  righe loro, accanto a pH e gas — mai nella riga dell'Hb dell'emocromo o del K del laboratorio.
  Lo decide l'**esame** che li ha prodotti (EGA venosa/arteriosa, emogasanalisi), non il nome: anche
  quando il nome è identico («Emoglobina», «B-Potassio»). Nella finestra Risultati di una richiesta
  con emocromo **e** EGA insieme (il Base PS) lo dicono i nomi dell'emogasanalizzatore (cK+, cNa+,
  ctHb, Hctc, cGlu, cLac…). Una tabella salvata prima, con righe miste, si divide da sola alla
  prima lettura.
- Tornando sul paziente, quei prelievi entrano **da soli** nella tabella **Valori** di **Esiti**,
  uniti a quelli letti dalla finestra Risultati del gestionale — niente riga da aprire, niente
  schermata a parte (vedi sopra come si legge la tabella).
- Gli esami sono **divisi in sezioni** e dentro ogni sezione l'ordine è **fisso**: *Emocromo,
  Coagulazione, Biochim* (PCR, PCT, VES, troponina, NT-proBNP, CPK, CK-MB, mioglobina, LDH),
  *Organi, Elettroliti e metabolismo, Emogas, Urine e altri liquidi*, e in fondo **Altri**. Prima l'ordine era quello in cui il laboratorio aveva stampato
  la tabella, e **cambiava da un prelievo all'altro**: lo stesso esame andava cercato ogni volta.
  Un analita che il programma non conosce non si perde: finisce in **Altri**, scritto per esteso.
  Il campione decide per primo — **`U-Emoglobina` va in Urine, mai nell'emocromo**.
- Nella tabella del portale la colonna di sinistra è la **prestazione ordinata** (`ESAME URINE
  COMPLETO`) e quella accanto è l'**analita** (`U-Albumina`, `U-Corpi chetonici`): il pannello legge
  l'analita, altrimenti un pannello di urine diventerebbe diciotto righe con lo stesso nome. Il
  prefisso del campione resta: **`U-Emoglobina` non è l'emoglobina del sangue**, e non viene mai
  fusa con essa.
- **La tabella si vede solo sotto il paziente giusto**, e la prova migliore è la più semplice:
  **il portale lo apri da un link sulla pagina del paziente**. Quel clic dice per chi lo stai
  aprendo, quindi la tabella letta di là si attacca a quell'**episodio** — nessun confronto di
  nomi può essere più sicuro, e non costa una richiesta. Se sei arrivato al portale per un'altra
  strada (un preferito, un'altra scheda), si ricade sulle prove più deboli: SA4PSO scrive il nome
  come una stringa sola (`ROSSI MARIO`), il portale lo dà già separato (`Cognome` + `Nome`), da lì
  l'ordine delle due parole non si deduce, quindi entrambi gli ordini vanno accettati — e con nomi
  di due parole uno scambio resterebbe indistinguibile. Allora, quando c'è, decide il
  **codice fiscale**: il portale lo scrive nel titolo della pagina, il gestionale accanto al nome
  nella finestra Risultati che il pannello legge già per i valori. Ne viaggia solo l'**impronta**,
  mai il codice in chiaro. Le due prove non possono contraddirsi: un codice che combacia accanto a
  un nome che non ha niente in comune fa **rifiutare** la tabella. Se il codice manca da un lato si
  torna al confronto sui nomi. In fondo alla tabella c'è scritto **per chi è stata letta** e **su
  cosa è stata verificata**, così un dubbio si vede invece di restare nascosto. Le due metà della tabella del portale (nomi a sinistra, valori a destra) devono
  combaciare riga per riga: se non combaciano non legge niente, invece di rischiare di attribuire
  un valore all'esame sbagliato.
- Vale solo con l'**estensione** (è lei a portare la tabella da una pagina all'altra), i valori
  stanno **in memoria e non su disco**, scadono dopo 2 ore e spariscono chiudendo il browser.
  Il logout li cancella con tutto il resto.
- Sul portale l'estensione entra **solo nella sezione che contiene quella tabella**
  (`/clin-port/*`) e lì fa una cosa sola: leggerla. **Se l'indirizzo del portale
  è un altro** — un altro IP, un'altra sede — lo aggiungi tu: nel pannello, negli
  Esiti, «Aggiungi l'indirizzo del portale» apre una pagina di impostazioni dove
  incolli l'indirizzo e Chrome chiede il permesso **per quel sito soltanto**.
  Il permesso si chiede da lì e non dal pannello perché Chrome pretende un gesto
  dell'utente, e un gesto non sopravvive al passaggio verso il service worker. Il percorso era ristretto a
  `/clin-port/info-cliniche/*`, ma il portale è una single-page application e
  quel pezzo di indirizzo può stare **dopo il cancelletto**, dove le regole di
  Chrome non guardano: l'estensione non partiva affatto. Se la tabella non
  compare entro sei secondi ora te lo **dice** con una striscia, invece di
  restare muta — «non si vede niente» e «non sto girando» erano indistinguibili. Su qualsiasi altra pagina di
  quel portale — compresa la sua schermata di accesso — **non fa assolutamente niente**, perché
  è un'altra applicazione e le regole scritte per SA4PSO non le si applicano.
- **Una scheda per paziente, da tutt'e due le finestre.** Ogni tabella letta diventa la scheda
  clinica di quel paziente: se non c'era viene creata (la striscia lo dice: *«…— ROSSI MARIO, nuovo
  · 3 pazienti in memoria»*), se c'era i prelievi nuovi si aggiungono ai suoi. E non solo dal
  portale: **ogni prelievo che il pannello legge dalla finestra Risultati del gestionale entra
  nella stessa scheda**, parziali compresi — un valore che il laboratorio non ha finito è in
  *corsivo* e la tabella lo spiega. Lo stesso analita letto dalle due finestre resta **una riga
  sola**.
- Sul paziente aperto il pannello mostra **solo la sua** scheda. Prima di tutto vale il **clic**:
  la tabella letta sul portale aperto **dalla pagina di questo paziente** è sua — ma solo se di là
  c'è **lo stesso nome**, perché il portale cambia paziente senza ricaricare la pagina e la tabella
  di un altro non deve portarsi dietro l'episodio da cui si era partiti (la striscia lo dice:
  *«non è BIANCHI ANNA, da cui l'hai aperta»*). Poi il **codice fiscale** quando c'è: se in
  archivio esiste una scheda con quel codice fiscale è quella, sempre — si ripiega sul nome solo
  se nessuna scheda porta un codice, altrimenti un omonimo senza codice potrebbe vincere su una
  verificata. Le altre schede non attraversano nemmeno il ponte. Letti in un'altra scheda (una dietro:
  il telefono, il ⟳ del tabellone), il codice fiscale resta segnato sull'episodio: la sua pagina aperta
  dopo scrive i referti nella stessa scheda, mai in una nuova «per nome».
- Le schede stanno nella memoria dell'estensione (**su disco**), **sopravvivono alla chiusura del
  browser e al logout** — un turno è di dodici ore e i pazienti sono più di dodici — e **scadono da
  sole 24 ore** dopo l'ultima lettura. Su un PC condiviso: profilo Chrome tuo, e chiudi a fine turno.
- Il portale si apre in un'altra scheda: **non serve ricaricare** la pagina del paziente, basta
  tornarci sopra.

### La tabella completa: una fonte che vale, niente che si perde (3.98.7)
Il medico: «manca la troponina, che c'è se clicco Visualizza Risultati; e se la leggo cambiano tutti gli
esami». Tre cause, tre regole (codice: `14-storico-risultati.js` — `fondiStorico`, `scegliCella`,
`presentaLab` —, `10-pagine.js` — `chiaveAnalita`, `etichettaRiga` —, `48-panel-esiti.js` — `datiEsiti`,
`finestreMancanti`, `schedaMia` —, `50-panel-referti.js` — `leggiValori`; prove: `test/nodo/tabella-completa.mjs`).

- **La finestra Risultati vale.** È quello che il medico stesso vede. Le richieste di laboratorio della
  pagina coi risultati, la cui finestra la copia non ha per intero, si leggono — una GET ciascuna, coi
  cancelli di sempre — all'apertura (la regola della 3.97.1: «finestre», una volta per pagina), con
  ↻ Rileggi e con «⭳ Leggi», anche quando il portale ha già dato i valori; il portale dà la storia.
  Un paziente con due prelievi: all'apertura 2 finestre + 1 portale (prima: 1, il portale); ↻ Rileggi
  rilegge solo le finestre ancora parziali.
- **Niente si perde.** Ogni lettura si somma: per ogni prelievo la copia è l'unione di quello che è
  stato letto (una finestra che risponde con meno righe non toglie quelle che aveva). Le letture dello
  stesso episodio si sommano anche senza codice fiscale; una finestra senza codice fiscale entra nella
  scheda che il pannello già mostra; due schede dello stesso episodio si mostrano insieme.
- **Una presentazione sola.** L'identità di un analita è la sigla curata (`chiaveAnalita`), non il nome
  che ogni fonte gli dà: «Leucociti» e «WBC», «S-Creatinina» e «P- POCT CREATININA» sono una riga, col
  nome corto, lo stesso gruppo e la stessa unità prima e dopo ogni lettura. Un nome fuori elenco resta
  per esteso in «Altri». La provenienza (*, †) si confronta solo dentro la stessa fonte.
- **Due fonti, lo stesso prelievo.** Una colonna del portale allo stesso minuto di una finestra entra
  nella colonna della finestra: valori uguali (101 e 101.0) un valore solo; diversi, **tutt'e due in
  vista** nella stessa cella — la finestra, e sotto «portale 12.2» più leggero, con la sua freccia e il suo
  rosso (quale vale non si sa ancora: la finestra è «parziale»). Nella barra ridotta «GB 12.4↑ / 12.2↑»
  (fuori norma se lo è uno dei due); la nota sotto la tabella: «Due valori: il gestionale e il portale non
  coincidono». Il valore del portale non è un risultato in più: né «nuovo», né la tendenza.
- **Due risultati nella stessa fonte** (l'Hb dell'emocromo e la tHb, una misura ripetuta, S-Sodio e
  P-Sodio): mai fusi, mai persi — «Ht» e «Ht · Hct», «GB» e «GB · 2ª misura». La finestra Risultati dà
  solo nome, valore, unità, range, stato e ora: si distinguono per nome, se no per ordine.
- **Una richiesta, una colonna**: due richieste allo stesso minuto sono due prelievi, e il conto in testa li segue.
- **Parziale**: un prelievo tutto parziale lo dice una volta in testa alla colonna («parziale»); la «p»
  resta solo sul valore parziale fra i definitivi; la legenda sotto la tabella.
- **Completa o no, si vede**: «Mancano i risultati di 1 richiesta: ⭳ Leggi» in cima al laboratorio e
  nella barra ridotta, finché la finestra di una richiesta coi risultati non è letta.
- L'anteprima sulle icone ritrova i valori di una richiesta anche dalla copia salvata (per accesso o
  numero di richiesta, mai per nome e ora); gli Esiti, il telefono e il tabellone usano la stessa presentazione.

### Dimissioni
Proprio in cima, la casella **«Diagnosi ICD-10…»**: più parole in qualsiasi ordine, senza maiuscole né
accenti, restano le voci che le contengono tutte — nel titolo, nelle inclusioni sue o dei livelli sopra
(«frattura anca» trova S72.00 e S72.01 per l'inclusione di S72.0; la riga che l'ha fatta trovare compare
piccola sotto) o in testa al codice, anche senza punto («m751» → M75.1). Prima le tue, poi le voci trovate
nel titolo, poi quelle trovate solo nelle inclusioni; al più 40. **Un tocco copia il codice** e il pannello si
riduce; riaperto, la casella è vuota per un'altra diagnosi. **Sulla pagina di dimissione il tocco lo scrive anche
nella prima casella vuota** (Diagnosi principale, poi secondaria; «1ª»/«2ª» sulla riga scrivono lì, sostituendo):
la pill dice «I21.000 → Diagnosi principale · salva tu la pagina». Salva sempre il medico: niente invii, niente richieste.
Con ⋯ → **Nel gestionale · Ricerca diagnosi nella dimissione** (spenta di default) la stessa ricerca sta anche DENTRO la
pagina di dimissione: un campo «Cerca diagnosi…» accanto a ogni casella del codice; un clic sulla voce scrive il codice in quella casella. «+ testo» copia codice e titolo; ↑↓ scorrono, Invio copia, Esc svuota. Con la casella
vuota, **«Le tue»**: le 8 più copiate (✕ ne toglie una). ⋯ → **Diagnosi** conta le copie per giorno (oggi,
7 e 30 giorni, «Copia» in testo): solo codici, niente pazienti, 400 giorni; «Dimentica i dati…» non le tocca.

Il catalogo è l'**ICD-10-IM versione 2025 (Delta 1.0)** del Ministero della Salute e della Regione FVG
(CC BY-NC-ND 4.0: testi alla lettera, citazione in `extension/icd10/LICENZA-ICD10-IM.txt`), con l'ICD-9-CM
della Transcodifica speciale: `extension/icd10/icd10-im.json`, rifatto dai due xlsx ufficiali con
`python3 -I tools/icd10.py --elenco … --speciale … --gamma-codici tools/icd10-gamma2.1-codici.txt`. Non è
accessibile alle pagine: lo dà il service worker al pannello del gestionale (messaggio `icd10`); col
bookmarklet la casella dice «Catalogo ICD-10 non installato». La Delta vale dal 1° gennaio 2027: fino ad
allora i codici nuovi portano «dal 1° gen 2027» (in fondo ai risultati) e i 121 che nella gamma 2.1 erano
terminali e non lo sono più «fino al 31 dic 2026»; dal 1° gennaio, secondo la data del PC, le etichette
spariscono e i secondi non si mostrano più. Sulla pagina di dimissione, la prima volta, il Registro annota i soli
nomi tecnici dei suoi campi (mai i valori), per la fase in cui si saprà qual è la casella della diagnosi.
**«(+ possibile)» non si mostra** (3.98): in coda a 3825 titoli dell'Elenco è la croce (†, scritta «+») del sistema
croce/asterisco — la voce *può* fare da codice d'eziologia accanto a un codice asterisco; non vuol dire diagnosi
«possibile». Si toglie nei risultati del pannello e della pagina, in «+ testo», in «Le tue» e nei conteggi (anche
in quelle annotate prima), e non si cerca più; il file resta alla lettera e il codice scritto o copiato è lo stesso.
«(+)» da solo (75 voci) resta.

In cima, **una riga sola con quello che è ancora aperto**, solo quando c'è qualcosa:
`Aperti: Troponina ultrasensibile (14:30) · RX torace non refertato (13:05) · Da fare: 2 · letto alle 15:10`
— esami in attesa con l'ora della richiesta, referti non arrivati o arrivati e non visti,
quante cose sono ancora in «Da fare», valori segnati da te o nuovi fuori range non ancora letti. Non blocca niente, dice di
quando è la lettura, e copre quello che il pannello sa (la pagina del paziente e gli ordini partiti
da qui: «ordinati da qui» se la pagina non è stata letta).

Nove **fogli di dimissione** pronti — i **cinque rivisti dal medico** stanno in cima, poi una riga
(*«non ancora rivisti»*) e sotto gli altri: si vede a colpo d'occhio dove si è già messo mano.
Sono scritti per il paziente: dosi per esteso, tetto del paracetamolo, e in fondo a ogni
foglio i motivi per **tornare in Pronto Soccorso**.

- L'elenco mostra **solo la patologia**, mai il testo: al momento della dimissione sai già quale ti
  serve, e leggerlo qui costerebbe solo uno scroll.
- **Un tocco sulla riga copia tutto il foglio** negli appunti, pronto da incollare nel verbale. Il
  bersaglio è la riga intera, non un'icona da 13 px.
- **+ Nuovo foglio di dimissione**, in fondo all'elenco: un nome (*Lombalgia acuta*) e il testo, ✓ Salva.
  I **fogli tuoi** stanno in cima, col segno *tuo*; si copiano come gli altri, ✎ li riscrive o li
  rinomina, ✕ Elimina li toglie (chiede conferma). Due fogli con lo stesso nome non si possono
  avere: nell'elenco non si distinguerebbero. Come tutti i fogli sono **modelli**, senza dati del
  paziente, e restano su questo computer (**Esporta i fogli**, in fondo ai fogli, per portarli su un altro).
- **✎** apre il testo in grande e lo riscrive **per le volte successive**: le modifiche restano su
  quel computer (`localStorage`) — **sopravvivono al logout, alla chiusura del browser e agli
  aggiornamenti del programma**, perché sono tue e non dati di un paziente. Non finiscono nel
  repository e non escono dal computer. Il foglio modificato porta un
  **pallino azzurro** nell'elenco.
- Quello che scrivi è **salvato come bozza a ogni tasto**: se cambi schermata, se il gestionale
  ricarica la pagina o se ti chiamano, al ritorno il testo ti aspetta dov'era.
- Il **copia negli appunti** ha un ripiego (`execCommand`) per le pagine servite in `http://`,
  dove `navigator.clipboard` non esiste: vale per tutti i pulsanti «copia» del pannello.
- Per un foglio **su misura per questo paziente**: modifica e usa **⧉ Copia** *senza salvare*. Nei
  modelli non vanno dati del paziente — e infatti la pulizia al logout li lascia stare, perché sono
  modelli, non dati clinici.
- **↺ Originale** chiede conferma prima di buttare il tuo testo. Se una nuova versione del
  programma corregge un foglio che tu avevi modificato, quel foglio si marca **⟳** e l'editor te lo
  dice: una correzione di dosaggio non può restare invisibile a chi ha personalizzato il testo.
- **Esporta i fogli** — piccolo, in fondo ai fogli — salva i tuoi testi in un file JSON (e negli appunti);
  **Importa i fogli…** li rimette da una
  schermata dove incolli il JSON — entrano **solo i testi diversi dagli originali**, così un
  ripristino non congela per sempre gli altri sette.

### Il pannello sull'iPhone (Ponte)

Sotto le aree, la sezione **«Triage · alle 14:32»**: chi aspetta al triage (le due aree insieme),
come l'ha letto il PC (comando `triage`), dal colore più urgente e a pari colore da chi aspetta da
più tempo; età, attesa e, se nota, l'area; la riga si tocca solo nel suo **«Accetta»** (sotto,
«Accettare in ambulatorio»). Sparisce se è vuota, se è
stata letta più di 30 minuti fa o se il PC (un'estensione più vecchia) non conosce il comando.
Aprendo l'app (o tornandoci) il telefono chiede al PC di rileggere la lista smart
(`triage` con `rileggi`, al più ogni 2 minuti) e richiede l'elenco 25 secondi dopo; il PC la legge
anche da sé, appena il gestionale è aperto. Così nell'elenco del telefono c'è **tutto il PS**, ogni
area, anche chi il PC non ha mai aperto.

**Il triage letto dal PC, a richiesta** (`triageLeggi`). Nella scheda Triage, **«Aggiorna»** fa aprire
al PC la lista del triage — la scheda **«Triage» della lista smart**, quella con tutt'e due le aree —
in una scheda dietro (non attiva, nessun fuoco rubato), letta e chiusa: il telefono mostra «Il PC sta
aprendo il triage…» coi secondi, poi l'elenco con **«aggiornato alle HH:MM»**. Lo stesso, una volta, da
solo, quando il medico **entra** nella scheda (il tocco su «Triage», o l'app aperta lì) e l'elenco ha più
di 5 minuti o non c'è; mai a tempo, mai da un'altra scheda (regola 15). Al server: **una pagina** per
lettura, la scheda «Triage» della smart col **suo link** (annotato quando la smart passa dal PC — aperta
dal medico o letta dietro —, mai costruito, mai con un parametro in più); se il PC ha solo il link della
smart (l'icona `elenco_smart` della lista dell'area), **due**: la smart, e da lì il link della sua
scheda «Triage» (una volta: poi quel link è annotato). Nessun link: «Sul PC apri una volta la lista dei
pazienti nel gestionale: poi da qui si aggiorna da sola quando lo chiedi» (è lei che porta l'icona della smart). **L'area non si tocca**: la smart è tutto il PS
e si apre senza Imposta né lista dell'area, quindi non c'è niente da rimettere; per questo non parte
mentre un'area sta cambiando (dal telefono o nel gestionale). Non parte nemmeno con un ordine al lavoro o
in coda, un carrello aperto, la smart che si rilegge, un'accettazione dal triage, il medico che scrive
nella scheda davanti, il PC in pausa (un altro utente) o la pagina d'accesso: allora «Il PC sta facendo
altro: riprovo tra poco», una riprova dopo 8 secondi, poi il perché e «Riprova». Un doppio tocco è una
lettura sola. È una lettura: non passa dalla coda del telefono; senza rete si vede la copia, «copia delle
HH:MM», senza «Accetta». Una lista filtrata o arrivata a metà non si tiene (resta quella di prima, con
la sua ora). **La linguetta del triage si riconosce dal link, mai dal nome**: è l'`a.shiny-button` (o
`-selected`) della smart col link `PAZIENTI_FILTRO=TRIAGE` (esatto, e nient'altro che `MVPG` e
`PAZIENTI_FILTRO`: i link con `s_PAZINCARICO`, gli ordinamenti e «Chiudi» non sono linguette) — nella smart
vera non si chiama «Triage» (fino alla 3.98.4 la si cercava per nome, e né questa lettura né la rilettura
della smart la trovavano). Arrivati, si è sulla linguetta del triage se quella scelta (`shiny-button-selected`)
ha quel link; intera se il conto «(N)» dell'etichetta torna con le righe, o — senza conto — se il documento è
finito e c'è la tabella dell'elenco (`table.AFCFormTABLE`). Ogni lettura lascia una riga nel registro del
ponte, senza pazienti: linguetta trovata dal link, scelta, righe, conto nell'etichetta (sì/non torna/assente).
Prove: `test/nodo/triage-telefono.mjs`, `test/nodo/triage-linguetta.mjs`.

**Un tocco sul telefono è un clic sul PC.** Aprendo sul telefono un paziente che il PC in questo
turno non ha ancora aperto (dodici ore: dalla lista dell'area, o di un altro turno), il PC apre la
**sua pagina vera in una scheda dietro** — l'indirizzo della riga della lista della sua area, mai
costruito — e fa quello che fa un clic: chi è (l'età, la nascita, «aperto alle …»), la cartella,
lo stato, le allergie, poi i valori e i referti (`aggiornaValori` con `modo: "apri"`). Il telefono
intanto dice **«Apro sul PC… · 14:32»** («dopo l'ordine» se un ordine sta mandando esami: si aspetta
lui), e poi mostra gli esiti, con la riga del paziente rifatta. Un paziente alla volta (una scheda
dietro alla volta, per tutto il browser). Senza il tocco non si apre niente. Chi il PC conosce **solo
dalla lista smart** non ha ancora un indirizzo della sua pagina (la smart non ne porta, e un indirizzo
non si costruisce): lo dà la riga della lista della sua area. **Nell'area su cui è il gestionale**, il
tocco (gli Esiti, ↻ Rileggi, la Cartella, la Terapia) apre dietro la lista dell'area — il link della
pagina, mai costruito — e la legge come quando la apre il medico; la sua riga (nome e nascita, una
sola) gli dà l'episodio e il link, e il telefono lo apre come gli altri. Niente cambia nel gestionale:
la scheda del medico non si muove, l'area resta quella. Come ogni lettura dietro: una alla volta, mai
con un ordine al lavoro o un carrello aperto, mai mentre si rilegge la smart, al più una ogni 10 minuti
per paziente. Due righe uguali, o nessuna: la riga di sempre — «… apri una volta la lista «Alta
intensità» nel gestionale» — col perché; la riga di un altro nome: «Errore grave», niente aperto.
**In un'altra area**, al posto di quella riga c'è **«Passa il PC all'area Bassa e apri ROSSI M.»**: un
tocco, e il PC fa quello che fa un clic sulla sua riga della lista smart, nella scheda del gestionale
davanti al medico — Imposta, l'area, «Conferma», la lista, il link della sua riga. Cambia l'area del
gestionale per tutte le schede: il telefono dice «PC ora sull'area Bassa», la pagina dove il PC
atterra lo dice nel pannello, il registro del ponte pure. Regole: [Perché è robusto](#perché-è-robusto-regole-di-sicurezza-nel-codice), 23.

**Gli esiti si leggono da soli.** Aprendo gli Esiti, il PC rilegge la pagina del paziente (come
sempre) e guarda quello che guarda la sua apertura: la **firma del laboratorio** della pagina non è
quella già letta (mai letto, o cambiata), un laboratorio a metà è stato letto più di 30 minuti fa
(la stessa regola del PC, `serveLab`), un referto non è ancora salvato. Allora il telefono fa da sé il «↻ Rileggi» (`aggiornaValori` con
`modo: "auto"`, che non tiene aperta la sessione) e la tabella dice **«Leggo i valori nuovi sul PC…
· 14:32»** finché la risposta arriva. Solo con gli Esiti davanti (aperto sulle Richieste o sulla
cartella, la sua pagina non si riapre). Il telefono non conta minuti suoi: fa quello che la
risposta del PC dice (`leggi`), una volta per risposta; quello che da solo non è riuscito il PC lo
riprova una volta (dopo 2 minuti, poi basta finché la pagina non cambia), e il telefono lo dice in
una riga piccola. Con il laboratorio a metà: **«Letti sul PC alle 14:32 · parziale»**. **↻ Rileggi** resta, per forzarlo. Dei TC,
ecografie e visite c'è il PDF, non il testo, e il telefono lo dice. Un PDF **senza testo** (una scansione) non va al telefono —
di chi è non si sa —: la copia sul PC ricorda `chi: "vuoto"` (non si rilegge a ogni apertura) e il telefono dice «PDF senza testo: aprilo sul PC».

**Visto qui = visto sul PC.** Aprire un referto sul telefono lo segna visto (`visto` con i suoi
numeri: non è più «nuovo», né qui né nel pannello); gli Esiti con qualcosa di nuovo davanti per 3
secondi (i valori «● N nuovi», o il pallino del tabellone) valgono come la finestra del PC aperta
sugli Esiti: il pallino si spegne, «N nuovi» anche — i valori che il PC aveva già letto quando è
stata scritta la tabella mostrata (`fino`); uno letto dopo resta nuovo, e «N nuovi» con lui. Le
altre schede del gestionale se ne accorgono dalla memoria, anche con la pill ridotta. Solo la memoria
dell'estensione, niente nel gestionale: si può anche dal PC di sola lettura.

Lontano dal PC per qualche minuto, dal telefono: **i pazienti**, **gli esiti** di uno (con
**↻ Rileggi** e l'ora in cui il PC li ha letti), **un ordine** (lo stesso «Conferma e
stampa», con tutti i suoi controlli), **Da fare** (la stessa lista del PC: sotto il nome, su ogni scheda, una riga «○ 11:30 ecg di controllo · +2»; un tocco apre la lista del paziente: ogni voce ha la sua
spunta tonda, l'ora davanti se c'è, il testo; un solo campo **+ nota**, e con un'ora dentro —
«11:30 tropo», «tra 2h ECG» — è un promemoria, se no una cosa da fare. Spuntata, resta barrata fino
a 5 minuti come sul PC; il **cestino** grigio la toglie subito; la spunta di nuovo la riapre. Il
ponte dice `dfAggiungi`, `dfSpunta`, `dfTogli` e, nelle righe dei pazienti, `df`). In **Lista · Mappa ·
Da fare** l'ultima scheda è il Da fare di tutti, per paziente (cognome e posto: un tocco apre il paziente). Nell'elenco ogni riga ha lo stato della riga del tabellone, se il PC lo sa: il **cuore**,
per tipo quello che aspetta col suo tempo («Lab 50′ RX 1h40», l'ambra e il rosso delle soglie) o
**✓** se è tornato tutto, e il **pallino** del letto; «letto alle …» nel titolo, grigio se la
lettura è vecchia. Le schede del paziente sono nell'ordine del PC: **Richieste · Esiti · Cartella ·
Terapia** (si apre sugli Esiti, come prima; «Terapia» solo se il PC la conosce). Accanto al cuore, come sul PC, il NEWS2 e i valori fuori norma
(«♥ NEWS 8 · FR 24 · SpO2 93»). Sotto il nome del paziente una riga **«Parametri 14:10 · PA 120/80 ·
FC 88 · …· NEWS2 2»** dall'ultima lettura del PC (fuori norma in rosso o ambra; da più di 4 ore
grigia, «Parametri di 5 ore fa»); un tocco apre le righe di prima (al massimo 6), un altro le chiude;
niente di nuovo dal gestionale. Tutto succede sul PC, col
gestionale aperto e il codice di sempre: il telefono manda una domanda, una scheda del gestionale la
esegue e risponde. Passa da un ripetitore nel Worker di EKG Atlas (sul suo indirizzo `workers.dev`)
che non può leggere niente: cifrato da un capo all'altro, nessun dato su nessun server.

- **Una volta**: ⋯ → **iPhone** → **Associa l'iPhone**, e si inquadra il QR con la
  fotocamera (accanto, un codice di sei cifre: lo stesso compare sul telefono). **Non scade**: dura
  finché non la togli (**Scollega l'iPhone** sul PC, «Scollega» nel ⋯ del telefono); vale per un
  telefono solo, il primo che entra; il QR vale fino all'ora scritta accanto (due minuti), una volta
  sola; dopo, «Nuovo QR» ne fa uno nuovo (pronto a confermare, in rosso: scollega l'iPhone di adesso). Regge il browser chiuso e riaperto, il logout e il rientro; una scheda del gestionale alla pagina d'accesso chiude la sessione, non
  l'associazione. Telefono perso sbloccato: **Scollega l'iPhone** sul PC.
  La pagina dell'iPhone si apre **dentro il pannello**, al posto del corpo (nessuna scheda nuova): ‹ o
  una scheda la lasciano, ridotto il pannello resta com'era, col QR davanti. È la pagina
  dell'estensione in una cornice, non un disegno del pannello: la pagina del gestionale vede la
  cornice ma non ci legge dentro, e il QR porta la chiave. Dove la cornice non si apre (il pannello su
  un indirizzo diverso da quelli del gestionale, un blocco), la pagina va in una scheda sua come
  prima, e il pannello lo dice.
- **La mappa sul telefono**: in testa all'elenco, **Lista · Mappa · Da fare** (la scelta resta sul
  telefono; nessun dato di pazienti) e, in Mappa, **Alta · Bassa** (si parte da quella che guarda il PC).
  Le stanze sono quelle salvate sul PC (o quelle di partenza), disegnate sulla stessa griglia: intera, la mappa
  sta nella larghezza del telefono (girato, anche nell'altezza della sua cornice), senza niente da scorrere;
  due dita la ingrandiscono (o un tocco su un posto vuoto, un altro la riporta intera), e solo allora scorre
  nella sua cornice. Resta in cima mentre la lista sotto scorre. Un letto
  occupato porta cognome, età, il colore del triage, il cuore e al più un pallino; i vuoti solo il nome; le
  sale d'attesa le etichette dei pazienti — e, di partenza nella Sala attesa della Bassa, chi aspetta al
  Triage (come sul PC; un tocco non lo apre, si trascina). Un tocco apre il paziente; chi non ha posto resta sotto, «Senza
  posto». Il comando `mappa` manda solo la geometria e chi sta dove (episodi; chi è al Triage, per chiave: il
  nome il telefono lo ha dalla riga di `triage`): niente nomi, niente nuove letture del gestionale. **Si modifica**: un nome tenuto premuto (mezzo secondo) si trascina su un letto
  o su un'area, o fuori dalla mappa per tornare fra «Senza posto»; lo fa il PC (lo stesso gesto del
  trascinamento sulla sua mappa: un posto per paziente, un letto uno solo, le aree molti). Si vede subito e il
  prossimo si trascina subito, con la rete o senza: va nella coda qui sotto. Un PC che non lo conosce: mappa in
  sola lettura, o niente scelta, senza errori.
- **L'app si aggiorna, intera, col tuo tocco** (3.99.4). Il service worker del telefono (`public/ponte/sw.js`) tiene il
  guscio dell'app a **generazioni**: aprendo l'app guarda la rete (al più 3 secondi: con la rete lenta l'app si apre con
  quello che ha), scarica tutti i file, e solo se sono arrivati tutti e qualcosa è cambiato li scrive come generazione
  nuova e poi la fa valere con una scrittura sola. La pagina riceve il suo HTML coi suoi file segnati (`app.js?g=4`,
  `app.css?g=4`…) e li ha sempre da quella generazione: **app.js nuovo con app.css vecchio (o il contrario) non si può
  più** (fino alla 3.99.3 ogni file andava da sé, prima la rete e la copia dopo 3 secondi, e il service worker di prima
  scriveva i file nuovi nella sua cassa). Si tengono l'ultima generazione e quella prima. L'HTML è un file del sito
  (`public/ponte/index.html`), non lo fa il Worker: il Worker non cambia. Un'app tenuta aperta in memoria lo sa: in
  fondo, discreta, **«Nuova versione pronta — tocca per aggiornare»**; mai un ricaricamento da sé, e la barra non c'è
  mentre c'è del testo non mandato in un campo (la cartella, il «+ nota», la Terapia, l'etichetta, gli esami scelti) o un
  invio in corso — torna da sola quando non c'è più. La prima installazione del service worker non è una versione nuova.
  Prova: `test/nodo/telefono-guscio.mjs` (sw.js vero; la barra e l'ascolto, i pezzi veri di app.js).
- **La testata, due righe al più su ogni schermata** (3.99.2; dall'iPhone del medico, Dispositivi col PC che non
  risponde: la pillola «PC non raggiungibile aggiornato alle 17:38» stringeva il titolo a una lettera per riga, alta
  700 px). In alto «‹», il titolo, il solo pallino verde del PC, «Da fare» e ⋯ (44 pt, sempre interi nello schermo); il
  titolo prende il resto (a 320 px almeno 132 px), al più due righe e poi i puntini (con la riga piccola sotto, «in uso:
  …» o «Episodio precedente», una riga ciascuno), le parole intere nel `title`. **Uno stato con le parole** («Senza
  rete», «Mi collego…», «Ricollego…», «PC non raggiungibile», «Il PC non risponde», il gestionale chiuso, «aggiornato
  alle …») **scende sempre sulla riga sotto**, con la coda: lì va a capo in due righe o finisce coi puntini, intero nel
  `title`; intero anche nelle parole (3.99.4: «Il gestionale sul PC è chiuso», non più tagliato a 28 lettere,
  «…è chius»). Il nome del PC sulla schermata «… è associato a un altro telefono» si scrive una volta sola (era escapato
  due volte). Prova: `test/nodo/telefono-parole-intere.mjs`. La testata è alta al più 112 px (più la tacca). Lo stesso per i fogli del ⋯ (il titolo in due righe al più,
  «Chiudi» intero) e per le schermate piene (un nome di PC di 40 lettere senza spazi va a capo, non esce). I caratteri
  sono in px: l'app non segue la dimensione del testo di iOS. Prova: `test/telefono-testata.mjs` (le funzioni vere e
  app.css in Chromium: ogni schermata × ogni stato × la coda × 320/360/390/430 px, chiaro e scuro).
- **Senza rete, le modifiche aspettano** (3.97.1, richiesta del medico): il posto sulla mappa e «Da fare» (una voce
  nuova, spuntata, cancellata) non aspettano il PC. Si vedono subito, col segno di un orologio piccolo sul nome o sulla
  voce, e vanno in coda; in testata una riga sola — «3 in attesa di connessione», «Il PC non risponde», «Salvo…»,
  «Salvato» — e un tocco apre la lista (che cosa, quando, per quale PC, «Annulla» su ognuna). Ognuna è **del PC per cui
  l'hai fatta** e va solo a lui: con un altro PC in uso dice «in attesa di «Box 3»», e il cambio di PC (anche da sé)
  non la perde né la sposta; «Dimentica», «Disinstalla», «Scollega il PC» e «Cancella i dati salvati» lo dicono prima
  («3 modifiche non salvate andranno perse»). Più spostamenti dello stesso paziente sono uno (l'ultimo); tornato
  dov'era prima di partire, niente. Parte da sola quando la sessione col suo PC è aperta, **con l'app aperta** (o
  alla prossima apertura): ad app chiusa iOS non fa partire niente. Sul PC (comando `azione`, nella sessione cifrata
  di sempre) ognuna ha il suo numero: fatta o rifiutata **una volta**, rimandata ha la stessa risposta, anche in
  un'altra sessione o dopo un riavvio (`ponte.azioni` in storage.local: numeri ed esiti, mai un nome); e si fa solo
  se quello che il telefono aveva visto è ancora vero — se no «**Non applicata:** spostato sul PC nel frattempo: ora
  è in OBI», «…Letto 4 è stato occupato sul PC nel frattempo», «…la voce non c'è più sul PC», «…non è più
  nell'elenco del PC»: resta in testata finché non tocchi «OK», e a schermo si torna a quello che ha il PC. La coda
  sta nella cassa del telefono come la copia su disco (cifrata con la sua chiave non estraibile; mai in
  localStorage), al più 12 ore. **Le scritture nel gestionale e le stampe non passano di qui**: un ordine, la
  cartella, la terapia, l'accettazione restano come prima (e mentre una di loro aspetta, il resto dell'app va).
  Una modifica mandata più di 10 secondi dopo il tocco porta `daCoda` (per il registro del PC, «dalla coda del
  telefono»): **la porta dei 10 minuti è solo per le scritture nel gestionale** (`PONTE_CODA_SCRITTE`), mai per `azione`.
  Dalla 3.98.5 alla 3.99.3 il telefono mandava `coda: true` e il PC le fermava tutte alla porta («Invio dalla coda non
  valido: niente fatto», e il telefono riprovava per 12 ore): un posto o un «Da fare» fatto senza rete si vedeva sul
  telefono e non arrivava mai. Dalla 3.99.4 arrivano anche a un PC ancora 3.98.5–3.99.3 (che `daCoda` lo ignora).
  Prova: `test/nodo/telefono-coda.mjs` (anche contro il `ponte-sw.js` vero della 3.99.3).
- **Senza PC, anche gli ordini, la terapia, la cartella, l'accettazione e le stampe aspettano** (3.98.5, decisione
  del medico): confermati quando il PC non risponde, vanno nella stessa coda del loro PC (cifrata, col numero di quel
  tocco), e sul paziente compare la carta «**In attesa di invio** · Ordine: 3 esami — dolore toracico», con
  «Parte da sola entro 7 min, se il PC torna»; in testata «2 da inviare al gestionale». Partono **da sole solo se la
  sessione col loro PC torna entro 10 minuti dalla conferma**, con l'app aperta; dopo restano **ferme** — «Ferma: tocca
  per inviare», con **Invia ora** (per una stampa: «Stampa ora · sul PC», o la stazione) ed **Elimina**. Mai fuse, mai
  scavalcate: per paziente nell'ordine della conferma; una finita in dubbio («Da controllare») ferma la fila di quel
  paziente finché non decidi. **Da sola si riprova solo per un intoppo di strada** (3.99.4): il PC non raggiunto, la
  sessione chiusa prima che partisse, il PC occupato con un altro lavoro, il gestionale sul PC chiuso, alla pagina
  d'accesso o da ricaricare — «non adesso», aspetta dentro i suoi minuti. **Quando il PC ha guardato e non l'ha fatta
  adesso** — l'area sbagliata (con «Passa il PC all'area …» sulla carta), il pulsante «Terapia» spento (il paziente in
  sola lettura: sotto), un altro utente nel gestionale (il PC in pausa), la porta dei minuti — **resta ferma**: «**Ferma:** <perché>», con «Invia ora», finché non tocchi; mai da sé
  (fino alla 3.99.3 una terapia sull'area sbagliata si rimandava ogni 3/10/30/60 secondi per 10 minuti, una scheda della
  Terapia dietro a ogni giro, e partiva da sola appena l'area del PC cambiava). Ogni altro no del PC (dimesso, non
  trovato, di sola lettura, un altro nome…): «Non inviata: <perché>», con «OK». **Una scrittura partita** (cifrata e
  messa sulla presa) **e rimasta senza risposta** — il PC che non risponde in tempo, o la sessione che si chiude prima
  della risposta — è «**Da controllare**», mai di nuovo «da inviare»: il PC può averla fatta.
  **«Chiedi al PC»** (su una «Da controllare», 3.99.4) **chiede e basta** (`esitoScrittura`): il PC guarda nei suoi
  registri che durano (`ponte.scritte`, `ponte.terapia.rq`, `ponte.accetta.rq`, gli ordini nati), senza la porta dei
  minuti e senza toccare il gestionale. Fatta → «Inviata (era già fatta)»; finita senza farla → «Non inviata: <perché
  del PC>»; mai arrivata (o fermata prima di ogni clic) → solo allora «**Ferma:** il PC dice che non è stata fatta», con
  «Invia ora»; il PC non lo sa (si era fermato a metà) → resta da controllare; il PC non lo ricorda più (i registri
  tengono 60 voci / 14 ore, `ponte.scritte` 400 / 48 ore) → «**Il PC non lo sa più: controlla nel gestionale**», mai
  «Non inviata». Un PC di prima, che la domanda non la conosce: «Questo PC non sa rispondere (PS Assist di prima):
  controlla nel gestionale». Fino alla 3.99.3 «Chiedi al PC» rimandava la scrittura stessa (`manuale`): una terapia o
  un ordine poteva partire ore dopo da un bottone che diceva «chiedi», e una terapia fatta più di 12 ore prima tornava
  «Non inviata» (la porta delle 12 ore prima del registro della terapia). **Partono da sole solo verso un PC che conta i
  10 minuti** (PS Assist 3.98.5 o dopo: un PC di prima, o di cui il telefono non sa la versione, «Ferma: sul PC c'è PS
  Assist di prima — parte solo col tuo «Invia ora»»), e solo dopo che il «ciao» di quella sessione gli ha detto l'ora
  del telefono (anche la sessione aperta da una chiave rinnovata lo manda, 3.99.4: senza, il PC non saprebbe contare).
  L'ora dell'invio (`coda.ora`) è quella in cui parte davvero, anche dopo aver aspettato la presa. Un PDF in coda
  scaduto (12 ore) se ne va anche dalla cassa (il suo file cifrato). Il campo `__coda` lo mette solo la porta del PC:
  arrivato col messaggio si toglie (un ordine o una stampa non saltano i 30 secondi). Il PC **misura da sé i 10 minuti** (`ponteCodaGate`, solo per le scritture nel gestionale e le stampe): l'età è il suo orologio meno l'ora della conferma
  riportata al suo orologio con lo scarto che il «ciao» di ogni sessione misura; un orologio del telefono cambiato fra
  la conferma e il ritorno dà una conferma nel futuro (ferma) o più vecchia (ferma); cambiato dentro la sessione,
  ferma; oltre 12 ore, mai. E controlla prima di scrivere (il paziente c'è ancora e non è dimesso, la terapia vista, il
  testo di prima della cartella, chi è ancora al triage): se no «**Non inviata:** <perché>», finché non tocchi «OK». Il
  numero dura oltre un riavvio del service worker e di Chrome (`ponte.scritte` in storage.local, e la copia pulita dei
  registri della terapia e dell'accettazione: numeri ed esiti, mai nomi): rimandata, la stessa risposta. Una cartella
  rimandata che il PC ha già così: «già così», niente premuto. Col PC collegato tutto va come prima. Non vanno in coda
  «Passa il PC all'area …» e le letture. Prove: `test/nodo/telefono-coda-gestionale.mjs`, `test/nodo/telefono-coda-presa.mjs`
  (la presa vera: chiedi, spedisci, la sessione chiusa).
- **Ordinare dal telefono**: accanto a ogni esame, come sul PC, «✓ 11:40» se è già tornato e «40′» se è
  in attesa (un doppione si vede prima di sceglierlo); la conferma porta nome intero, età e posto (due righe: «Ordino 2 esami · tocca di nuovo» e, sotto,
  «ROSSI MARIO · 77 anni · OBI 2»; due pazienti con lo stesso nome: «⚠ ROSSI MARIO · …9001 · …», col segno dell'elenco); un doppio tocco non conferma; se la rete perde
  la risposta il telefono dice «Non so se l'ordine è partito» e non lo rifà alla cieca (lo stesso
  ordine rimandato parte una volta sola), a meno che non lo veda già nato sul PC; così anche per la
  radiologia dopo il laboratorio, se il PC non risponde: «Da controllare: radiologia», mai «Non partiti». Niente ordini su un episodio precedente o per un paziente
  dimesso sul PC. Un ordine finito male si vede da ogni pagina del telefono, finché non lo chiudi.
  Sul PC la striscia dice «dall'iPhone». Con una [stazione di stampa](#stazione-di-stampa-le-stampanti-dellinfermeria)
  collegata, sopra il bottone «Stampa: PC · Infermeria»: parte da quella del PC, e **si ricorda** (sul
  telefono, per PC) — l'ultima toccata vale anche per le ristampe, «Stampa PDF» e il **🖨️ accanto a un
  referto PDF** negli Esiti (stampa la copia salvata sul PC, una volta sola per tocco; comando
  `stampaReferto`, solo stampa); la stazione si collega da qui, **⋯ → Scansiona il QR**, inquadrando il suo QR.
  Il ⋯ del telefono tiene solo quello che non c'è altrove: i PC (con due o più), Stampa PDF, Scansiona il
  QR, Registrazioni, **Scollega** (l'elenco si rilegge da solo, la sessione finisce da sola). Nelle «Richieste fatte», **Ristampa** su una richiesta con etichette
  e foglio apre **🏷️ Etichette · 📄 Foglio · Entrambi**. Sotto, **🏷️ Etichetta anagrafica**: il numero si sceglie
  (1–10, un tocco, non un tocco per copia come sul PC), poi **«Stampa 3 etichette»** — sul PC è la stampa del bottone
  del pannello (il «Stampa Bracciale» della pagina, solo se è di quell'episodio; le copie in una stampa, dove dice
  «Stampa: PC · Infermeria»). Comando `anagrafica`, una volta per numero come una ristampa; «non so se è stampata»
  resta in testa finché non la chiudi. Un PC più vecchio: «aggiorna PS Assist sul PC».
- **Vedere la radiografia sul telefono («Vedi»)**, anche prima del referto: negli Esiti, sulla riga «RX · immagini
  pronte · referto non ancora» (e sul referto di una radiologia, se la sua fotocamera è nella stessa cella). Il PC
  **copia lo schermo**: rilegge la pagina di quel paziente, apre il link della sua fotocamera così com'è, in una
  finestra a parte del visualizzatore, **senza fuoco e per metà fuori dallo schermo** (sotto il bordo basso: del
  tutto fuori Chrome non la lascia), aspetta che il disegno sia **fermo** da un secondo e mezzo e che sia una
  lastra (non una striscia, non nera, non tutta di un tono, non minuscola), la copia e **chiude la finestra**. Se
  così non viene, la **riserva**: la stessa finestra **davanti per qualche secondo** (al più 7), poi chiusa, e il
  fuoco torna dove lavoravi; il telefono intanto dice «Riprovo mostrando la finestra sul PC…». Prima di portarla
  davanti, la riserva **aspetta 5 secondi di quiete** al PC (nessun tasto o clic nel gestionale: non si rubano i
  tasti a chi scrive; il telefono dice «Mostro la finestra sul PC appena nessuno lo usa…», e intanto la finestra
  nascosta resta guardata); se in 45 secondi la quiete non viene, niente davanti: decide il telefono, con «Mostra
  sul PC e riprova» (che va davanti subito, senza aspettare). Nel Registro la strada dice quanto ha aspettato
  («dietro → quiete al PC in 3 s → davanti per un attimo»). La finestra si
  chiude sempre, anche se qualcosa va storto (al più una trentina di secondi). Nel Registro (e nel registro.txt
  di una registrazione) una riga per «Vedi»: com'è andata, la strada, dove stava la finestra e i numeri del
  disegno, mai il nome. Mentre aspetti, il foglio dice **a che punto è** il PC («Apro il visualizzatore…», «Il
  visualizzatore carica lo studio…», «Aspetto che la lastra sia disegnata…», «Copio la lastra…», «Invio al
  telefono… 340 KB»), i secondi, e una barra che si muove finché il PC dà segni di vita (uno ogni 2 secondi). Se
  il PC tace da più di 8 secondi: «Il PC non risponde da N s», con «Riprova»; se cade la connessione: «Connessione
  persa · riprendo da solo appena torna» — la richiesta riparte da sola col suo numero e il PC non la rifà. In
  testata, mentre aspetta, c'è «Annulla» al posto di «Chiudi»: chiudere il foglio in qualunque modo (anche
  toccando fuori o cambiando paziente) fa chiudere la finestra del visualizzatore sul PC.
  Il PC non fa nessuna richiesta al visualizzatore e il telefono non sa né l'indirizzo né il numero dello studio
  (un gettone, che vale per quella sessione). L'immagine arriva a pezzi come un PDF e **non si salva da nessuna
  parte**: sta in memoria finché il foglio è aperto (sul PC al più un minuto e mezzo, solo per i pezzi). Limiti: è
  **la prima immagine dello studio**, com'è sullo schermo (JPEG baseline, al più 1600 px; sopra 1,5 MB rifatto a qualità
  0,72 e poi 0,6; mai oltre 3 MB) — «Non per la diagnosi». Il PC controlla il JPEG prima di mandarlo (intero, e il suo
  SOF con le misure del ritaglio) e dice al telefono tipo, misure e byte; nel Registro «immagine copiata · JPEG baseline
  836×835 · 212 KB · qualità 0,85 · guardia: lastra (luce …, scarto …) · strada …» (dalla copia del PC: «immagine dalla
  copia del PC (di N min) · …»). Il telefono la mostra con un indirizzo `data:` (la sua pagina permette `img-src 'self'
  data:`, non `blob:`: fino alla 3.98.1 il `blob:` era bloccato e sull'iPhone restava il riquadro nero col nome
  dell'esame), **la apre prima di mostrarla** (decode, misure uguali a quelle dell'intestazione) e tiene lo stesso
  `<img>` finché il foglio è aperto: un ridisegno lo rimette, non lo rifà. Sotto, piccolo: «836×835 · 212 KB · JPEG».
  Se i byte, il tipo, le misure o la fine non tornano con quelli detti dal PC: «Immagine arrivata incompleta»; se non si
  apre: «Il PC ha mandato un'immagine che il telefono non riesce ad aprire» — tutte e due coi fatti e «Ricopia», e niente
  nella copia del telefono (una copia che non si apre si toglie).
  Se con la finestra nascosta non viene: «Con la finestra nascosta la lastra non si copia.», con «Mostra sul PC e
  riprova» (davanti da subito) e «Riprova»; se non viene nemmeno davanti: «La lastra non si è lasciata copiare,
  nemmeno mostrandola sul PC.», con «Riprova». Nel registro «immagine mandata al telefono» o il perché, mai il nome. Un PC più vecchio: niente «Vedi», o «aggiorna PS Assist sul PC».
- **Cartella dal telefono**: anamnesi, remota, farmaci, allergie ed esame obiettivo, scrivibili dove
  la pagina del paziente li lascia scrivere; «Salva» li scrive col «Conferma» della pagina, in una
  scheda di sottofondo, e rilegge. Mai sopra un testo cambiato sul PC o non ancora salvato in una
  scheda. La pagina di quel paziente aperta sul PC si ricarica da sola (era di prima: il suo «Conferma»
  rimanderebbe i testi vecchi); se intanto ci hai scritto qualcosa, no — si perderebbe —: dice
  «Aggiornato dal telefono · Ricarica», e il suo «Conferma» è fermo finché non la ricarichi.
  Sopra l'esame obiettivo (solo lì, e solo dove si può scrivere) una fila di chip: i tuoi EO di base per nome,
  poi **Altri…** (Casi e Frasi, in un foglio; la ricerca solo se sono più di 15). I testi sono quelli del PC, con
  le tue modifiche (comando `eo`, niente dal gestionale). Un tocco: campo vuoto, ci va il testo; altrimenti in
  fondo, a capo, mai al posto di quello che c'è. È una modifica della bozza come un'altra — parte solo con «Salva» —
  e per 5 secondi **Annulla** toglie esattamente quello inserito. Un PC più vecchio: niente chip.
- **Terapia dal telefono**: le terapie confermate nella pagina Terapia del gestionale, e
  **＋ Farmaco** (i preferiti, o la tendina della pagina cercata dal PC) fino al riepilogo e a
  **«Conferma per ROSSI M.»**: il PC preme il «Conferma» della pagina, in una scheda di sottofondo,
  una volta, e lo verifica — «Confermata», «Non confermata» col perché, o «Incerto: controlla sul
  PC». Tutto in [Terapia](#terapia-dal-pannello-fino-a-conferma-dal-telefono-conferma-col-tuo-tocco).
- **Accettare in ambulatorio dal telefono** (chi aspetta al triage, per prenderlo in carico): su ogni
  riga del Triage, e sulla pagina di un paziente che il PC sa ancora al triage («Al triage»),
  **«Accetta»**. Il primo tocco arma, col nome — «Accetto ROSSI M. in ambulatorio? Tocca di nuovo» —, il
  secondo (entro 6 secondi; un doppio tocco per sbaglio non vale) lo manda. Il PC fa quello che fa il
  medico a mano, in una scheda di sottofondo: la **lista del triage** del gestionale
  (PsoPazientiTriage, quella dell'area in testa: ognuno sta nella lista della sua area), la riga di
  **quel** paziente e la **freccia** della sua riga, «Accetta in ambulatorio» — una volta. Poi
  guarda: la pagina del paziente in ambulatorio (o, tornato sulla lista del triage, la lista
  dell'ambulatorio che lo mostra) è **«In ambulatorio»**, e il telefono lo apre sulla **Cartella**
  (anamnesi, esame obiettivo, Richieste: come ogni altro paziente). Se no: «Non accettato» col
  perché (non è nella lista del triage di quell'area; è al triage per l'altra area, e il gestionale
  è su questa — si passa all'area sul PC e si riprova; nella riga non c'è la freccia), «Errore
  grave» (la riga o la freccia di un altro episodio o di un altro nome: niente cliccato), o
  «Incerto: controlla sul PC» (dopo il clic la pagina non l'ha mostrato): allora niente bottone, e
  non si ripreme. Le regole: [Perché è robusto](#perché-è-robusto-regole-di-sicurezza-nel-codice), 22.
- **Si vede sul PC**: finché il telefono è collegato, ogni scheda mostra **«iPhone collegato ·
  Chiudi la sessione»** (la spia è ferma), e ogni comando va nel **Registro**. Dopo **3 minuti senza comandi** del medico la
  sessione si chiude da sola — un tocco col telefono in mano (anche per scorrere) conta come un comando (al più
  uno al minuto, `tocco`): mentre leggi non si chiude —; tornando sull'app si riapre da sola, sul paziente e sulla scheda dov'eri
  (in memoria, mai su disco, dopo che il PC ha risposto). Riaperto da sé sulla Terapia non la legge (si leggerebbe aprendo una scheda sul PC senza un tocco): «Tocca per leggere la terapia»; né la rilegge tornando sull'app, finché non è stata letta. Così anche se l'estensione sul PC si riavvia: il
  telefono si ricollega da solo, senza «Sessione chiusa».
- **Registrazioni** (⋯ sul telefono): gli zip salvati sul PC (⋯ → Registrazioni), con quando, quanto, a mano o
  automatica e perché, il controllo — niente pazienti. **Scarica** lo porta sul telefono a pezzi, cifrato come
  tutto il resto (al più 100 MB), e lo tiene in memoria; poi **Condividi…** lo passa a iOS (all'app di Claude, a
  File), o, dove non si può, **Salva**. **Cancella** (due tocchi) lo toglie dal PC. Ogni comando nel registro del ponte.
- **Da rivedere** (📌, sul PC e sul telefono): un paziente da rivedere fra qualche giorno, con una nota.
  I pin stanno sul ripetitore del ponte (`/ponte/appunti`) **cifrati da un capo all'altro** (AES-256-GCM,
  con una chiave che hanno solo il telefono e i PC del medico): Cloudflare vede un numero opaco e byte.
  Dentro: cognome e nome, codice fiscale e data di nascita (quando il PC li sa), l'indirizzo della pagina,
  la nota, la data. **Non scadono**: un pin si toglie col suo 🗑️, e **tutti**, anche lassù, con ⋯ → Da
  rivedere → «Elimina tutti i pin…» (due tocchi). Sul PC ne resta una copia in chiaro per vederli senza
  rete (`appunti.copia`): «Dimentica i dati…» non la tocca (i pin non sono del turno); se ne va con «Elimina tutti i pin…», e
  da quel PC con «Dimentica» (o «Scollega il PC») sul telefono, qui sotto. Su un PC che usano in tanti, dal pannello i pin (e la copia) si aprono, cambiano e si eliminano solo con nel gestionale l'operatore che c'era quando la chiave è arrivata: un altro utente, il PC in pausa per il cambio turno o nessun nome letto → «I pin sono del medico che ha associato l'iPhone: con un altro utente del gestionale non si aprono», niente dati. Dettagli: [`ponte/README.md`](ponte/README.md#i-pin-da-rivedere).
- **Il registro dei PC** (⋯ → Dispositivi sul telefono): ogni PS Assist si annuncia al ripetitore
  (`/ponte/registro`, un POST piccolo al più ogni 30 minuti di lavoro; il PC del medico mai a gestionale chiuso, una
  postazione accesa e ferma ogni 12 ore: regola 15) con il nome del PC, il tipo, la versione e tre impronte opache — **nessun paziente**, nessun utente, nessuna
  chiave. Lo legge solo un telefono associato. Una riga non annunciata da 7 giorni se ne va; sulla pagina
  ⋯ → iPhone, «Non comparire nella lista» la toglie. (3.99.5) **Come riconoscere un PC**: il nome lo chiede
  l'installazione del PC completo («Nome di questo PC (per esempio: Ambulatorio 2)»; Invio: niente cambia; il nome del
  computer in Windows non si legge), o si scrive in ⋯ → iPhone → «Questo PC»; a un PC già installato senza nome il
  pannello lo dice una volta, in fondo ai Pazienti («Dai un nome a questo PC…», con la ✕ per non dirlo più). Sul telefono
  ogni riga dice che cos'è, «PC medico» o «Postazione infermieri», e «senza nome (AB12)» se nessuno gliel'ha dato.
  **Se un annuncio non riesce** si vede: «Annunciato al server alle HH:MM» o «Annuncio non riuscito alle HH:MM: …» sotto
  il nome del PC e sulla pagina della stazione, una riga nel Registro, e «Prova la rete» prova anche lui. **L'elenco sul
  telefono** si rilegge aprendo Dispositivi, tornando sull'app e quando ha più di 3 minuti; se non ci riesce resta, con
  «Elenco delle HH:MM — non aggiornato: …» (anche quando il motivo è l'orologio dell'iPhone). Prova:
  `test/nodo/annuncio.mjs`. Dettagli: [`ponte/README.md`](ponte/README.md#il-registro-dei-pc).
- **Più PC su un iPhone** (3.96.4, al più 5): un QR nuovo **aggiunge** un PC, sempre chiedendolo col codice
  da guardare sul PC («Aggiungo «Box 3»?»); lo stesso PC inquadrato di nuovo rifà solo la sua associazione.
  Uno alla volta è in uso (lo dice la riga piccola dell'elenco: «Box 3 · aggiornato alle …»): in **⋯ →
  Dispositivi** ogni PC ha **Usa questo** (e si dimentica trascinando la sua riga a sinistra: **Dimentica**, 3.96.8), e sotto le **Postazioni infermiere** (solo quelle
  installate, connesse o no, con l'ultimo foglio) e le **Stampanti** del PC in uso (etichette e A4, e se
  l'aiutante di stampa le vede). Con un invio in corso il PC non si cambia («Finisce l'invio in corso, poi
  puoi cambiare PC»). **Se perdi il telefono, premi «Scollega l'iPhone» (⋯ → iPhone sul PC) su ognuno dei PC associati.**
- **I PC ricordati, e il ricollegamento da solo** (3.96.7): ogni PC associato resta sul telefono finché non lo
  dimentichi («Dimentica» in Dispositivi, o «Scollega il PC» nel ⋯) — un QR nuovo aggiunge, mai toglie; l'app chiusa e riaperta, un PC spento per giorni: restano. In **⋯ →
  Dispositivi** ognuno ha la sua riga, anche quando è uno solo: «Collegato ora» (quello in uso), «Acceso ora», o
  «Spento · visto acceso l'ultima volta ieri alle 14:32» — l'ultimo messaggio vero che il telefono ha avuto da lui, mai il
  «c'è» del ponte da solo; «non ancora visto» se mai. Aprendo l'app, o tornandoci, il telefono si ricollega da solo al PC
  usato per ultimo; se quello non risponde in 6 secondi (12 se il ponte dice che c'è) e un altro è acceso, passa a quello —
  fra gli accesi, il più recente usato — e lo dice una volta: «Collegato a «Box 3» — «Box 7» non risponde». Mai con un
  invio in corso (aspetta che finisca), mai sotto chi sta scrivendo o scegliendo (esami scelti, la cartella, un foglio
  aperto, il ⋯, Dispositivi): lì lo dice soltanto, con «Usa «Box 3»»; al più un cambio da sé al minuto. Gli altri PC li
  prova con la presa breve di Dispositivi (la sonda) aprendo l'app e tornandoci, e ogni 30 secondi con Dispositivi
  davanti; mai in sottofondo. Sul PC una sonda non lascia niente: né nel registro del ponte, né nell'associazione, né
  nella sessione, né nella pagina iPhone (che dice «il pannello è aperto sull'iPhone» solo per un telefono che resta).
- **Come stanno le postazioni e i PC** (3.96.7, ⋯ → Dispositivi; sul PC, Impostazioni → Stazione di stampa): le
  postazioni infermiere per prime, poi i PC. Per ognuno la versione, «aggiornata da sola il 9/12 alle 08:12 (3.96.5 →
  3.96.6)» (aggiorna.js annota ogni aggiornamento: la versione di prima, quando, se da solo; la stazione lo dice al PC del
  medico nella risposta al suo saluto, cifrata come sempre), l'ultimo segno di vita («viva ora», «ultimo segno di vita:
  ieri alle 22:14») e com'è: «attiva», «silenziosa da 3 giorni» (dopo un giorno senza segni: «spenta o disinstallata, non lo
  so»), «non aggiornata (ferma alla 3.95.4)» (rispetto alla versione più nuova che si conosce). **«Disinstallata» solo con
  un segno esplicito**: la Stampa Infermeria che si toglie da sola (alle 20:30, se non resta installata) lo dice al suo PC andandosene, e resta
  in elenco 7 giorni; passata l'ora che aveva detto senza che il PC l'abbia sentita: «scaduta»; disinstallata dal telefono
  (3.96.9, qui sotto): «disinstallata dal telefono oggi alle 14:32», 7 giorni. Una disinstallazione a mano non la sa
  nessuno. Si guarda e basta: i comandi sono «Dimentica» e «Disinstalla», qui sotto.
- **«Scollega il PC»** (⋯ sul telefono, il PC in uso): due tocchi, come ogni cosa che non si disfa (servirà un QR
  nuovo); un doppio tocco per sbaglio non vale.
- **«Dimentica»** (3.96.8, richiesta del medico; ⋯ → Dispositivi): una riga trascinata a sinistra scopre sul bordo
  destro il bottone rosso **Dimentica**, e un tocco lì lo fa — il gesto e il tocco sono la conferma. Una riga aperta alla
  volta; il dito verso destra, un tocco altrove o la pagina che scorre la richiudono; un trascinamento in verticale fa
  scorrere la pagina e non apre niente (la direzione si decide una volta, nei primi 10 px). Le prime 3 volte una riga dice
  «Trascina a sinistra per dimenticare». Senza dito (VoiceOver, una tastiera) il bottone c'è lo stesso, col suo nome
  («Dimentica «Box 3»»), e il fuoco lo scopre. Mai con un invio in corso («Finisce l'invio in corso, poi puoi
  dimenticarlo»). Che cosa fa:
  - **un PC di questo iPhone**: il telefono butta tutto quello che ha di lui — la chiave (IndexedDB), la sua riga
    (versione, quando si è fatto sentire, quando lo si è usato), la copia su disco e i PDF e le radiografie aperti, dove
    stampava con lui, le sonde — e il PC lo sa («scollega», come il vecchio «Scollega» della riga, che non c'è più: nella
    sessione, o in una breve nella sua stanza, al più 8 secondi). **Il PC toglie anche la sua chiave dei pin «Da
    rivedere» e la copia in chiaro** (`appunti.copia`: nomi, codici fiscali, nascite, note — 3.99.4, «toglie ogni tipo
    di associazione e quant'altro»), **senza spostare i pin**: restano lassù, cifrati, e sul telefono, che li ha. Non
    come una revoca: quella sposta i pin sotto una chiave nuova che ha solo il PC, e qui toglierebbe al medico i suoi pin
    (sul telefono e sugli altri PC). Solo se non si perde niente: il telefono di questa associazione ha mostrato al PC la
    stessa chiave, e nessuno spostamento di una revoca è a metà; se no la chiave e la copia restano su quel PC (il
    Registro: «pin: restano su questo PC…») — lì sono forse le sole che si aprono. Prova: `test/nodo/appunti-chiavi.mjs`, 4.
    Se non risponde: «Dimenticato. Sul PC resta
    l'associazione finché non fai «Scollega l'iPhone» lì o un QR nuovo». Il PC in uso: la presa si chiude pulita e si
    passa a un altro PC acceso (come all'apertura; nessuno acceso: l'ultimo usato, poi il ricollegamento da sé), restando
    in Dispositivi; era l'ultimo: la schermata per associarne uno. Fra gli «Altri PC» non ricompare da solo: la sua riga e quelle
    delle sue postazioni stanno fra i **nascosti**, contate;
  - **una postazione infermiere** (del PC in uso, collegato): il PC la scollega come **Scollega** nelle sue Impostazioni
    (`stazioneScollega` nella sessione → `stmScollega`): sparisce dal telefono e da Impostazioni → Stazione di stampa;
  - **un altro PC con PS Assist** (il registro, sul ripetitore): nascosto su questo iPhone
    finché non lo rimetti: (3.99.5) in fondo agli «Altri PC» **«N nascosti · Mostra»** li elenca col nome, che cosa sono e
    quando si sono visti, ognuno con **«Rimetti nell'elenco»**. Da solo non torna, per quanto si usi: una riga d'altri non
    dice quando si associa di nuovo (sul telefono solo impronte opache del registro, niente nomi — e via anche quelle quando non resta nessun PC; sul
    ripetitore non cambia niente);
  - **le stampanti**: niente da trascinare (sono della loro postazione).
  Prova: `test/nodo/dimentica.mjs`, e per il PC `test/nodo/stazioni.mjs`.
- **«Disinstalla»** (3.96.9, richiesta del medico; ⋯ → Dispositivi): PS Assist via da un PC, dal telefono. La riga
  trascinata a sinistra scopre due bottoni: **Dimentica** (grigio) e, sul bordo destro, **Disinstalla** (rosso). Solo dove
  questo telefono comanda: i **suoi PC** (quello in uso nella sua sessione; gli altri in una sessione breve nella loro
  stanza, come «Dimentica») e le **Stampe Infermeria del PC in uso, collegato** (il PC passa il comando alla stazione nel
  canale cifrato della coppia). Mai fra gli «Altri PC con PS Assist», mai sulle postazioni di un altro PC, mai su un PC
  intero che fa da stazione (ha il suo telefono), mai su un PC ormai di un altro telefono. Non si disfa: il bottone apre un
  foglio — «Disinstallo PS Assist da «Box 7»? Tolgo l'estensione da Chrome e cancello i suoi dati e la sua cartella su quel
  PC. Non si può annullare.» — col bottone rosso **Disinstalla da «Box 7»** e **Annulla**. Mai con un invio in corso
  («Finisce l'invio in corso, poi puoi disinstallarlo»); sul PC, mai con un ordine che lavora o aspetta, né in pausa (un
  altro utente nel gestionale); anche su un PC in sola lettura (3.99.4: togliersi non scrive niente nel gestionale — fino
  alla 3.99.3 il PC lo rifiutava, mentre il telefono lo offriva). Il PC spento: «È
  spento: si può disinstallare solo quando è acceso». Un PC (o una stazione) di prima risponde «Comando sconosciuto»:
  «Prima aggiorna PS Assist su «Box 7»…». Il comando sta nella sessione cifrata di sempre (`disinstalla`,
  `stazioneDisinstalla`: nessun tipo di messaggio nuovo, nessun permesso nuovo). Sul PC, in quest'ordine, e ogni passo
  detto al telefono finché la sessione c'è (`extension/disinstalla-sw.js`): il sì; fuori dal registro dei PC (la strada di
  «Non comparire nella lista»; e le sue stazioni scollegate); le cartelle con l'aiutante di stampa (`{t:"togli"}` =
  `installa.ps1 -Togli -Zitto`, come `disinstalla.cmd`); tutto quello che l'estensione tiene in Chrome (`chrome.storage`,
  IndexedDB — chiavi, registrazioni, zip —, la Cache Storage; nella build intera anche le note del pannello nel sito del
  gestionale, dalle sue schede aperte); per ultimo **via da Chrome** (`chrome.management.uninstallSelf`, senza dialogo).
  Il telefono dice com'è andata davvero, es. «Tolta da Chrome e cancellati i dati. Cartelle su disco: le sta cancellando
  l'aiutante di stampa.» o «… Sul disco resta la cartella di PS Assist: si toglie con disinstalla.cmd su quel PC.» —
  con, quando l'aiutante ha rifiutato prima di cancellare (3.99.4, i controlli di `installa.ps1 -Togli`), il suo perché:
  «… resta la cartella di PS Assist — l'aiutante di stampa non l'ha cancellata: «<perché>»…», corto, come testo (un
  aiutante di prima della 5 fa «togli» solo per la Stampa Infermeria — vedi `stampa/README.md`, «Togliere»). **La
  conferma promette solo quello che succederà** (3.97.0): il PC dice nel `dispositivo` che cosa farebbe col disco
  (`togli`: `"tutto"` — l'aiutante 5 o più, e l'estensione caricata da `%LOCALAPPDATA%\PSAssist\estensione`, cioè con
  `installata.json`; `"aiutante"` — l'aiutante sì, ma la build intera caricata da uno zip estratto, che resta; `"no"` —
  nessun aiutante che lo faccia), senza chiedere niente all'aiutante (l'ultima versione che ha detto); la domanda dice
  «…e la sua cartella», «…la cartella dell'aiutante; quella dello zip estratto resta», «Le cartelle su disco restano», o,
  per un PC di prima che non lo dice, «solo se l'aiutante di stampa di quel PC lo sa fare». E i passi dicono da dove
  girava (`installata`): la cartella di uno zip estratto resta, e lo si dice. I file nei Download (registrazioni, fogli scaricati) restano: l'estensione non ha il
  permesso di toccarli. Poi il PC è dimenticato sul telefono come con «Dimentica», e resta in Dispositivi 7 giorni:
  «disinstallata dal telefono oggi alle 14:32». Prova: `test/nodo/disinstalla.mjs`.
- **Prova la rete** (⋯ → iPhone): dal PC dell'ospedale, sulla presa vera del ponte, in pochi secondi
  dice se si raggiunge e quanto ci mette, e se riesce l'annuncio all'elenco dei dispositivi (3.99.5); «Tieni aperto 15 minuti» dice se e perché cade; il testo da
  copiare ha un blocco «Per l'IT». Si apre in una scheda sua: un quarto d'ora deve reggere i cambi di
  pagina del gestionale.

Come funziona, la messa in servizio (l'indirizzo si fissa una volta in `ponte/host.txt`; il ponte va
col deploy del sito EKG Atlas), che cosa vede l'IT e che cosa
protegge e che cosa no: [`ponte/README.md`](ponte/README.md).

---

## Stampa etichette e lista esami

Dopo la **Conferma** (manuale o automatica) la stampa parte da sola, in sequenza, raggruppando
per stampante. **Mentre un PDF arriva non c'è niente davanti**: a che punto è lo dice la
striscia («Aspetto le etichette…», «Aspetto la lista esami…»; senza pannello, o col pannello
aperto, un riquadrino in alto a destra). **Arrivato il PDF compare la scheda**, com'era
prima: il PDF **in anteprima**, a vista — un'occhiata dice che è la richiesta giusta — e in
testa la **stampante su cui va** («→ etichettatrice», «→ stampante normale»); da quella scheda
si apre subito il **dialogo di stampa** del browser. Alla fine la striscia dice «Confermata · Stampa finita ·
6 esami confermati 14:32» (con **Ristampa**), e **resta** finché non fai altro. Quando l'ordine
l'ha fatto la scheda di sottofondo (con l'estensione), tutto questo succede nella scheda del
gestionale **dove sei** — la finestra in primo piano —, e la scheda e la striscia dicono di chi
sono i fogli. Mai mentre scrivi; e sulla pagina di un **altro** paziente il dialogo non parte da
solo: «Etichette di ROSSI M. pronte · **Stampa**», un tocco. **Un ordine partito dall'iPhone non
apre mai da solo il dialogo**: davanti al PC può non esserci nessuno, e un dialogo aperto su uno
schermo che nessuno guarda è un'etichetta non stampata che sembra stampata. La striscia lo dice
(«Etichette NON stampate · dall'iPhone · tocca Stampa»), il telefono non la fa suonare come un allarme («Confermata · etichette al
PC»), e un tocco su **Stampa** nella striscia del PC le stampa. Così è senza la **stampa automatica**; con lei
non c'è né la scheda né il dialogo: tutti i fogli li stampa il service worker, e la striscia
dice a che punto è (vedi «Stampa automatica», più sotto).

1. **Tutte le etichette provette** — i PDF dell'icona col codice a barre
   (`RcsStampaEtichetteLISHMIMU.do`, che porta al PDF servito da
   `uploaddownloadservlet.rra2`) → **etichettatrice**;
2. poi **tutte le liste esami** — i PDF di "Stampa Richiesta" (`jasperservlet`, URL sempre letto
   dalla pagina perché `BRANCA` cambia per riga) → **stampante normale**;
3. per la **radiologia**, la riga ha l'icona stampante "Stampa Prenotazione Esterna": si stampa
   quel PDF → **stampante normale**.

**Non serve una mano libera**: quando la finestra di stampa del browser si chiude, si **passa da
solo al documento dopo** — come se avessi premuto «→ Avanti»: la scheda si toglie finché quel
documento non arriva, poi torna con la sua anteprima — e dopo l'ultimo la scheda se ne va e la
striscia dice «Confermata · Stampa finita · N esami confermati HH:MM». Come si sa che il dialogo si è chiuso: il
PDF lo stampa il visore di Chrome, che l'evento «afterprint» non lo manda a nessuno (in Chrome
vero si restava ad aspettare «→ Avanti»). Il dialogo, finché è aperto, **si prende il fuoco della
pagina**: fuoco perso dopo la stampa = dialogo aperto, fuoco tornato = chiuso, e si va avanti (lo
si guarda ogni ¼ di secondo; «afterprint», dove arriva, vale lo stesso). Solo se il fuoco c'era
quando la stampa è partita: con un'altra finestra davanti un dialogo non si distingue, e resta
«→ Avanti». Il browser non dice se hai stampato o annullato: si va avanti in tutt'e due i casi,
e per questo la fine dice «Stampa finita», mai «Stampato», con **Ristampa** accanto («Stampato»
lo dice la stampa automatica, che lo sa). Un dialogo che si
chiude all'istante (stampa non disponibile su quel PC) **non** fa saltare la coda: la scheda lo
dice, e **🖨 Stampa** lo riapre. Se la stampa l'hai annullata (Esc, ✕) o un documento non è
uscito, il resoconto resta lo stesso — la richiesta è confermata — con accanto un **Ristampa**
tranquillo che rifà etichette e lista.

**I comandi sono quelli di sempre**, nella scheda: 🖨 Stampa · → Avanti · ↗ Scheda · ✕ Chiudi.
Un documento che non si lascia catturare (un visualizzatore) ha al loro posto un grande
**↗ Apri e stampa** (poi Ctrl+P), con ⧉ Diagnosi (e la diagnosi va anche nelle Registrazioni); un PDF che non arriva lo dice in rosso. Un
tocco sulla striscia mostra la scheda anche mentre il PDF arriva; **✕** — o **Esc**, a scheda
aperta — annulla la stampa e ferma davvero la ricerca del PDF (mentre il PDF arriva un Esc è del
gestionale: una tendina, un campo). Niente velo sulla pagina: il dialogo di stampa del browser è
già lui davanti. Se non finisce (annullata, saltata) la striscia è **ambra**, «Etichette non
stampate · Ristampa», non il ✓ di una stampa uscita.

**Righe multiple**: quando gli esami di una richiesta appartengono a laboratori diversi (POC +
Urgenze, ecc.: le richieste di prima, oggi il pannello ne fa una per erogatore) il LIS la divide in **più righe** — stessa `RICHIESTA_ID`, `RICHIESTA_PROG` 1, 2… —
ognuna col suo PDF etichette e il suo foglio. Si stampano **tutte** ("Etichette — riga 1",
"Etichette — riga 2", poi le liste), mai solo l'ultima.
**Una richiesta per erogatore.** Il gestionale vero, dopo **una** Conferma di un carrello con POC e
laboratorio, fa una richiesta per erogatore, ognuna col suo `RICHIESTA_ID`. Per questo, prima di
ogni giro il pannello fotografa le richieste che la pagina del paziente stampa già (solo i numeri),
e dopo la Conferma stampa quella confermata **e tutte quelle nuove** della pagina — **mai** una che
c'era già. Se le righe sono meno degli erogatori del giro (una richiesta che compare in ritardo), la
pagina si rilegge **una volta**, dopo 4 secondi, e si stampa quello che c'è. Vale anche per la
radiologia.
**Le etichette sono per provetta, non per esame**: 6 esami POC possono dare 5 etichette (una
registrazione vera), e il numero delle etichette da solo non dice se manca qualcosa — lo dice la
lista esami. Una volta (registrazione dell'8 novembre) il gestionale, dopo la Conferma di 5 esami
tutti in carrello, ha messo nella sua riga della pagina del paziente, nella lista esami e nelle
etichette solo i primi 3 inseriti, e così sono rimasti per tutti i cento secondi in cui la pagina è
stata riletta, mentre la stessa richiesta aperta dal modulo Richieste ne aveva 5; un'altra riga non
è mai comparsa. Il pannello stampa quello che il gestionale elenca, e non lo corregge.
Ma se ne accorge, **in silenzio**: quando arrivano i fogli confronta gli esami confermati con quelli
che le righe della pagina elencano per quelle richieste (`DESCRIZIONE_TITLE`, «A;B;C»; le etichette no:
sono per provetta), e se in pagina ce ne sono meno lascia nel registro degli errori una voce
«parziale» (solo i due numeri) che fa partire la **registrazione automatica** — nessun messaggio a te,
la striscia è quella di sempre. Una pagina che non elenca gli esami delle righe non conta.

**La pagina del paziente non si ricarica.** Con l'ordine in sottofondo la pagina che hai davanti è
quella di prima della Conferma: la richiesta nuova non c'è. Prima si ricaricava da sola a stampa
finita (nelle registrazioni vere, tre ricariche in mezzo minuto, e ognuna si portava via
scorrimento e campi); ora no. La scheda dell'ordine ha già letto la pagina del paziente per la
prova: i fogli che quella elenca (solo numeri, indirizzi della pagina e nomi di esami, per
episodio, in memoria condivisa) arrivano al pannello, e **Ristampa** e **Stampa le richieste** vedono la
richiesta nuova; lo stato degli esami (✓, ⏳) lo scrive già la stessa lettura. L'«Aggiorna» del
gestionale resta quello di sempre: un tuo tocco.

**Prima le etichette.** Senza la stampa automatica le etichette le stampa la tua scheda, col
dialogo. Il secondo ordine dello stesso tocco (le Urgenze dopo il POC, l'RX) non parte finché la tua
scheda non ha preso tutti i PDF del primo — li scarica tutti subito, uno dopo l'altro, e lo dice al
service worker (dopo 18 secondi non ne comincia altri, e la coda aspetta al più 40 secondi: a 38 ogni lettura cominciata per quelle etichette — rinvii e corpo del PDF compresi, anche un foglio chiesto dal dialogo — si ferma, e un foglio chiesto dopo passa dal cancello del motore — così si richiede anche quello del dialogo fermato a metà, una volta; se nessuna scheda può prenderli adesso, o quella che li ha presi
si chiude o cambia pagina, la coda non li aspetta).
Sempre un motore alla volta: le pagine del gestionale sono di una sessione sola, e i PDF del primo
ordine aspettavano dietro gli esami del secondo (3,5–8,6 secondi di «Aspetto le etichette…»).

**Un tocco su Conferma, un esito.** Gli ordini nati dallo stesso tocco (una richiesta per
erogatore) finiti tutti dicono **una riga sola**: la parola peggiore (Non partita, poi Da
controllare, poi Confermata), dove sono andati i fogli («Stampato su Zebra ZD421 e HP LaserJet
A4»), e sotto «2 richieste, 7 esami». La sua **Ristampa** rifà i fogli di tutte, una volta
ciascuno, le etichette prima. Col dialogo, la striscia alla fine e la sua Ristampa sono lo stesso
di tutte le richieste di quel tocco.

Sul campo, dopo la Conferma il gestionale **torna alla pagina del paziente**: è lì che la stampa
parte da sola (e se un'installazione mostrasse una pagina intermedia, parte lì se ha i link,
altrimenti aspetta il ritorno sul paziente). Nella scheda di un ordine in sottofondo il ritorno
passa da pagine che il gestionale lascia da sé in un attimo (le etichette LIS, `PsoEpisodio`): da
lì la stampa non parte — i suoi PDF morirebbero con la pagina, «Stampa interrotta» —, parte dal
paziente; una pagina dove la scheda resta più di 3 secondi vale come sempre. **Solo per le richieste di PS Assist**: quelle in cui
il pannello ha mandato esami (o che ha aperto lui), confermate dal pannello o col bottone del
gestionale. Una richiesta fatta tutta a mano nel gestionale, confermata col suo bottone, non
stampa niente da sola. Dalla pagina paziente puoi **ristampare qualsiasi richiesta**: in fondo alle
Richieste **Ristampa** rifà l'ultimo ordine — la richiesta più recente e le altre dello stesso tocco
su Conferma, come le ha annotate chi le ha stampate — la scheda dell'ordine, o la tua: le richieste
stampate insieme dopo una Conferma (fino a quattro: POC, laboratorio, RX; mai a
occhio dall'ora — un'aggiunta di tre minuti dopo è un altro ordine —, e senza annotazione la più recente
sola), etichette prima —, e ⋯ → **Stampa le richieste**
apre la sezione Stampa: ogni richiesta della pagina — **anche quelle non fatte dall'estensione** —
con **data e ora**, la **lista compatta degli esami** e il suo **«Ristampa»** (etichette e foglio
di quella richiesta). Con la stampa automatica, senza dialogo.

**Laboratorio + radiologia insieme**: se confermi una richiesta di laboratorio e poi una di
radiologia prima di tornare alla pagina del paziente, la stampa parte **una volta sola** e in
sequenza: tutte le etichette → tutte le liste → la prenotazione RX.

### Stampa automatica: ogni foglio alla sua stampante, senza dialogo

Una pagina web non può scegliere la stampante né saltare il dialogo: è una barriera del
browser. Per questo c'è un piccolo **aiutante per Windows**, la cartella `stampa/` dello zip:
si installa **una volta, senza amministratore** (doppio clic su `installa.cmd`, tre passi in
[`stampa/README.md`](stampa/README.md)), e poi nel pannello, menu **⋯ → Impostazioni**, si sceglie
quale stampante è l'**Etichettatrice** e quale l'**A4** (di partenza, la predefinita di
Windows), con **Stampa una pagina di prova** per ciascuna. Da lì:

- **le etichette vanno all'etichettatrice, tutto il resto all'A4** — liste esami, prenotazioni
  RX, i moduli di consenso —, da soli, **senza dialogo e senza niente davanti**: né la scheda
  della stampa né l'anteprima. Dopo una conferma, con «Ristampa» (sulla striscia o in fondo alle Richieste) o
  un consenso, la striscia dice «Stampo le etichette su Zebra ZD421… · foglio 1 di 2», poi
  com'è andata, con **Ristampa** accanto (un'etichetta inceppata si vede solo davanti alla
  stampante). **Puoi andare subito su un altro paziente**, o chiudere la scheda: la stampa la
  fa il service worker, coi PDF che gli dà una scheda aperta dietro sulla pagina del paziente
  (senza pannello; finito, si chiude), e nessun foglio si perde né esce due volte. È lo stesso
  motore dell'ordine in sottofondo (qui sotto), con le stesse parole.
- **Le due stampanti lavorano insieme.** I PDF delle etichette e quelli dei fogli A4 (liste,
  prenotazione RX) si prendono insieme, e ogni foglio va alla sua stampante appena c'è; sulla
  stessa stampante l'ordine è quello di sempre (la lista, poi la RX). Se un PDF preso insieme
  all'altro non arriva (un errore, la pagina d'accesso, niente), si riprende **una volta, da solo**,
  quando l'altra stampante ha finito — e il service worker lo annota fra gli errori
  («stampa-parallela»): così si vede se il gestionale vero regge due letture insieme.
- **Sotto la striscia, una riga per foglio**: un'icona e l'erogatore — il cartellino delle
  etichette con «POC» o «Lab», il foglio A4 con «POC», «Lab» o «RX», il braccialetto con «×N» (due
  laboratori nello stesso giro si distinguono, «Urg» e «Lab»); chi legge lo schermo sente le parole
  intere, «Etichette POC», «Lista esami Lab», «Prenotazione RX», «Etichetta anagrafica» — e una
  riga, senza icona, per la richiesta che gira, «Lab · 3/6», «RX · 1/1». Ogni riga ha una barretta
  (arriva → alla stampante → fatto) e un piccolo **✕**: toglie **solo quel foglio**, finché aspetta o
  arriva; dato all'aiutante il ✕ diventa una stampantina che respira (dalla coda di Windows non si
  richiama), poi un ✓ verde, e dopo pochi secondi la riga se ne va. Un foglio non uscito resta
  rosso, con **Ristampa** — anche quello che a stampa interrotta non è mai partito — e, a stampa
  finita, accanto un ✕ grigio, **«Visto: togli»**: un tocco, e quell'ordine non si mostra più —
  né le sue righe, né la striscia, né il «!1» —; niente si ristampa, e nel giornale degli ordini
  (e al telefono) resta com'era. (I nomi stanno tutti in `NOMI_RIGA`, in `src/core/00-intestazione.js`.)
- **Si dice solo quello che si sa.** L'aiutante, dopo aver mandato il foglio, guarda per qualche
  secondo la coda di stampa di Windows:
  - **«Stampato su Zebra ZD421»** (alla fine «Stampato · 6 esami confermati 14:32»): il foglio è
    uscito dalla coda senza errori — stampato, per quanto Windows può dire;
  - **«In coda su Zebra ZD421: guarda che esca»**, in ambra: finita l'attesa (10 secondi per un'etichetta, 4 per
    l'A4) è ancora nella coda; Windows l'ha preso, non si sa se è uscito;
  - **«Etichette forse stampate su Zebra ZD421»** (o «Foglio forse stampato…»: «in Infermeria» per una stazione), con l'invito «guarda lì prima di ristamparle» e **Ristampa**: l'aiutante non ha risposto, il tempo
    è scaduto (lui ha 35 secondi, l'estensione ne aspetta 90), SumatraPDF è stato fermato a metà,
    o la stampante si è fermata in errore **mentre stampava**. Il foglio **può essere uscito**:
    non riparte mai da solo, né dal dialogo. Si controlla la stampante, e se non c'è, **Ristampa**.
- **Un foglio che non è partito passa dal dialogo di sempre, lui solo**, con una riga che dice
  perché («Stampa automatica non riuscita: la stampante «Zebra ZD421» risulta spenta o offline.
  Dal dialogo, stavolta.»). Solo per un no detto prima di stampare: aiutante non installato o
  bloccato, stampante sparita, spenta o offline (prima di stampare, o ferma in errore o in pausa
  nella coda prima di cominciare: il foglio si toglie), PDF non valido, SumatraPDF che dice di no. Gli altri
  fogli escono da soli; quello arriva, finiti loro, alla scheda dove sei — solo allora compare
  un'anteprima. Un esito sconosciuto non passa mai dal dialogo da solo.
- **Un ordine in sottofondo lo stampa il service worker**, appena la conferma è provata: non
  serve una scheda del gestionale davanti, né il fuoco, né un clic — l'ordine può arrivare dal
  telefono con il PC da solo, con il medico su un altro paziente o senza nessuna scheda del
  gestionale aperta. La scheda dell'ordine gli dà i PDF (letti dalla pagina, coi controlli di
  sempre); lui scrive nell'ordine, foglio per foglio, che cosa sta per mandare **prima** di
  mandarlo, e poi com'è andata. Intanto ogni scheda del gestionale lo racconta («Confermata ·
  Stampo le etichette su Zebra ZD421… · foglio 1 di 2», con ⏹), e alla fine dice **«Confermata · Stampato su
  Zebra ZD421 e HP LaserJet · 2 esami confermati alle 14:32»** col nome del paziente,
  **Ristampa** (un tocco: si ristampa lì) e ✕; dopo due minuti un «Stampato» se ne va da solo
  (la Ristampa resta in fondo alle Richieste del paziente). Una volta sola: ogni foglio parte una volta, e
  uno mandato da un service worker che poi è ripartito è «sconosciuto», mai rimandato. Se la
  scheda dell'ordine si ricarica o si chiude a metà, o premi ⏹, i fogli che restano non partono e
  l'ordine finisce **«Confermata · Stampa interrotta»** (in ambra), con **Ristampa** (la richiesta è confermata, e lo
  dice: mai «Non partita · apri il carrello»); **Ristampa** rifà i fogli non usciti. Un foglio
  che non è partito per un no detto arriva alla scheda dove sei, come le etichette di prima, col
  motivo sulla striscia; per un ordine dal telefono aspetta un tocco su **Stampa** («Etichette NON
  stampate · la stampante «Zebra ZD421» risulta spenta o offline»). Accanto, il ✕ **«Annulla: non
  stamparle»**: non si stampano, mai un dialogo; il PC non lo ripete, e l'ordine — anche per il
  telefono — dice «Etichette NON stampate · annullate sul PC» (si stampano dalla sua pagina; una
  stampa che non è di etichette — un consenso, un PDF — col suo nome: «NON stampato: …»).
  Uscite, la striscia di un ordine dal telefono aggiunge «avvisa chi preleva».
- **La striscia è una sola**, e dice la cosa più seria, fra due pari la più nuova: un errore, un
  avviso da leggere, le etichette pronte qui, l'ordine che gira, la coda, le etichette di un
  ordine dal telefono (aspettano un tocco, ma non coprono il resto), e per ultimo un «Stampato».
  Un ordine finito bene non copre mai quello che è venuto dopo; e mentre un ordine **gira** vince
  lui: un errore o un avviso di prima, non letti, si piegano in un **«!1»** rosso accanto (un
  tocco li mostra, e il loro ✕ li chiude). Una riga sotto la striscia che è di un **altro** paziente porta il suo
  cognome («Bianchi · Lab · 1/2»): il suo ✕ ferma il suo ordine.
- **Ogni avviso che resta si toglie con un tocco**, e **quello che aspetta ancora si annulla**:
  un ordine finito in ambra o in rosso ha il ✕ «Chiudi l'avviso»; un foglio che aspetta o arriva,
  il suo ✕ «Togli solo questo»; l'ordine che stampa, il ⏹; la scheda della stampa, ✕ Chiudi (o
  Esc); le etichette pronte, «Non stamparle adesso» o «Annulla: non stamparle». Nuovi, dove non
  c'era niente: il ✕ «Visto: togli» sulle righe dei fogli non usciti, su «Etichette non stampate»
  (la stampa dal dialogo annullata), su «Etichette forse stampate» e su «Errore grave» —
  via dalla striscia; il Registro, e il registro degli errori, lo tengono.
- **Si vede che è accesa**: in intestazione, accanto al menu **⋯**, una stampantina; passandoci
  sopra, «Stampa automatica attiva: etichette su Zebra ZD421, A4 su HP LaserJet». Diventa
  **rossa** se l'ultimo foglio non è uscito o ha un esito sconosciuto, e lo dice; con accanto
  **«non installata»** se l'aiutante non c'è più (lo si chiede all'aiutante al più ogni mezz'ora,
  aprendo il pannello). Un tocco apre le Stampanti.
- **L'etichetta anagrafica**: accanto al nome, se la pagina ha il suo «Stampa Bracciale» (per quell'episodio), un braccialetto: ogni tocco entro 400 ms dall'altro è una copia (fino a 10, «×3»), poi una stampa sola all'etichettatrice, col link della pagina preso una volta, dopo le etichette di un ordine che stampa (intanto il bottone tiene «×N», spento, e la sua riga sotto la pill ha la clessidra: al passaggio è il ✕ che la toglie); un tocco mentre esce non fa niente. Senza stampa automatica apre il PDF come il gestionale.
  **Le copie vanno alla stampante in un foglio solo**: all'aiutante un PDF con «copie: 3», e
  SumatraPDF le fa tutte in un lavoro (`-print-settings "…,3x"`) — un avvio, un'attesa della coda,
  invece di tre. L'esito è uno, e vale per tutte: «Etichetta stampata», «Mandata a…», non uscita
  (al dialogo una volta, «3 copie»), sconosciuto. La striscia dice «3 copie», il giornale
  dell'ordine `copie: 3` su ogni copia, il registro dell'aiutante le opzioni («…,3x»). Serve
  l'aiutante dalla **versione 4** (arriva con l'aggiornamento da sé; l'estensione glielo chiede col
  «ci sei?», e se lo ricorda): con quello di prima, le copie partono una a una come sempre; e un
  aiutante che non ridice «copie: 3» ne ha stampata una: le altre partono dopo, una a una — mai
  «tre» detto per una. La prima volta, tre tocchi e conta che ne escano tre: le copie le fa il
  driver della stampante.
- **Doppio clic sulle icone del gestionale**: con la stampa automatica accesa, le icone di stampa della
  pagina del paziente — le etichette, «Stampa Richiesta», il foglio RX — con **un clic** aprono il PDF come
  sempre (lo stesso link, nella sua finestra: il clic, tenuto 400 ms per vedere se ne arriva un altro, poi
  ridato alla pagina), con **due o tre di fila** (a meno di 400 ms l'uno dall'altro) stampano quel foglio,
  una volta, alla sua stampante, con la sua riga sotto la pill. **«Stampa Bracciale»**: un clic il PDF, due o
  più l'etichetta anagrafica con tante copie quanti i clic (fino a 10): mentre clicchi, accanto all'icona,
  «×2», «×3»… (un segno dell'estensione sopra la pagina, che non la tocca); partita la stampa, una sola, la
  riga sotto la pill «×N». Lo stesso conto del braccialetto nel pannello. Solo i link della pagina, così come sono (stessa origine, il
  servlet giusto, l'etichetta anagrafica di questo episodio); senza la stampa automatica, o un link che non
  è uno di questi, il clic passa subito, com'è.
- **Le etichette dritte**: SumatraPDF gira di 90° le pagine più larghe che alte, e coi driver
  Zebra, ZDesigner, TSC e Citizen l'etichetta uscirebbe di traverso. Nelle Stampanti,
  «Etichette più larghe che alte: non girarle / girale di 90°» (di partenza «non girarle» per
  quei nomi: dal nome non si può sapere di più, e lo dice la riga sotto la scelta — se la pagina di
  prova esce girata o tagliata, si cambia lì). La pagina di prova delle etichette ha la misura di un'etichetta. **Prima di usarla
  sui pazienti**, ristampa un'etichetta vera e leggi il suo codice a barre col lettore del
  laboratorio.
- **Niente interruttore**: scelte le due stampanti, con l'aiutante, la stampa è automatica. Il
  dialogo del browser è il ripiego: senza aiutante, senza una delle due stampanti, o col preferito
  (bookmarklet), tutto è esattamente com'era — il dialogo, «Stampa finita». (Chi l'aveva spenta
  dal ⋯ di prima resta col dialogo: con la scelta vecchia se ne vanno i nomi delle due stampanti,
  finché non le risceglie; una stazione dell'infermeria le tiene.) Le stampanti si
  scelgono solo in **Impostazioni**; dove stampano gli ordini, solo toccando la stampantina in alto nel pannello.
- **In Windows non resta acceso niente.** Nessun programma che gira, nessuna icona: Chrome avvia
  l'aiutante solo per il secondo in cui stampa un foglio, e l'aiutante esce appena ha risposto.
  Non c'è niente da chiudere; per tornare al dialogo di stampa, `disinstalla.cmd`.

### Si può scegliere la stampante senza l'aiutante?

No: nessuna pagina web può impostare la destinazione di stampa. Senza la stampa automatica,
quello che si può fare senza essere amministratori:

- Chrome **ricorda l'ultima stampante usata**, quindi la stampa raggruppa i documenti per
  destinazione (tutte le etichette, poi tutte le liste): al massimo **due cambi per paziente**,
  non uno per foglio.
- **Collegamento con `--kiosk-printing`** (si crea senza admin: tasto destro sull'icona di Chrome
  → Proprietà → aggiungi `--kiosk-printing --user-data-dir="%LOCALAPPDATA%\\ChromeEtichette"`).
  Da quella finestra Chrome stampa **senza dialogo** sulla stampante predefinita di Windows di
  quel profilo. Ha senso solo se quella finestra la usi per le sole etichette — la lista la
  stamperesti da una finestra normale. Fragile: è il ripiego se l'IT blocca l'aiutante.
- Se le liste su carta non ti servono, annulla il secondo dialogo: resta **un solo**
  dialogo per paziente.

### Stazione di stampa: le stampanti dell'infermeria

L'etichettatrice e l'A4 dell'infermiera sono attaccate al **suo** PC, con un cavo: dal PC del
medico non si vedono. Su quel PC c'è la stessa PS Assist, installata come sempre, che fa da
**stazione di stampa**: riceve i fogli degli ordini dal PC del medico (anche quelli partiti dal
telefono), li stampa sulle sue stampanti e dice com'è andata.

- **Una volta, sul PC dell'infermeria**: la build «Stampa Infermeria», come in
  [Installare la stampa in Infermeria](#installare-la-stampa-in-infermeria) (l'icona apre la
  pagina «Stampa Infermeria»: il QR e le stampanti). Oppure, se lì serve anche la build completa:
  l'estensione e la stampa automatica come in [Installazione](#installazione-chrome--edge-pc-ospedale)
  (`stampa\installa.cmd`). Poi le Opzioni dell'estensione (`chrome://extensions` → PS Assist →
  Dettagli → Opzioni) → **«Questo PC fa da stazione di stampa →»**: la pagina **«PS Assist ·
  Stazione di stampa»**. Lì le due stampanti, **Etichette** e **A4**, con **Prova**, e il nome
  («Infermeria»: lo vede il medico). Il gestionale lì non serve; basta Chrome aperto (la pagina può
  restare chiusa).
- **Collegarla, col telefono.** La pagina mostra un **QR** e sotto un codice di sei cifre.
  Sull'iPhone, nell'app: **⋯ → Scansiona il QR**, e si inquadra il QR: una carta «Stazione di
  stampa · Infermeria», con lo stesso codice, e **Collega**. Il telefono passa l'offerta al PC,
  dentro il ponte; il PC e la stazione fanno la loro chiave fra loro. Poi lo dicono tutti e tre: il
  telefono «Collegata al PC», la stazione «Collegata al PC del medico», il PC in **⋯ → Impostazioni**
  «Infermeria · collegata dal telefono alle 14:32», con **Scollega** — e la stazione e il PC lo
  stesso codice. Il QR vale cinque minuti e per un PC solo (poi ne compare un altro); un QR
  scaduto, o di una stazione che non risponde, lo dice e non collega niente; un telefono non
  associato: «Prima associa l'iPhone al PC». Resta collegata finché uno dei due non **scollega** (due
  tocchi, sul PC o sulla stazione): l'altro lo sa subito, o appena si riaccende.
- **Fino a quattro stazioni per PC** (una per area, o un altro PC con PS Assist intera che fa da
  stazione dalla sua pagina «Stazione di stampa»): ognuna si collega col suo QR, come la prima, e si
  aggiunge — non prende il posto di un'altra, e non cambia dove stampa il medico. Ognuna ha la sua
  chiave, la sua stanza e la sua sessione (`stazione.coppie` sul PC del medico; la coppia di prima,
  una sola, ci entra da sé, senza ricollegare). Il nome è quello della sua pagina; due uguali si
  distinguono con le ultime tre cifre del codice («Infermeria 482»). **Rinomina**, nelle Impostazioni
  (una riga per stazione, con **Scollega**; sul telefono la stessa cosa è **Dimentica**, la riga trascinata a sinistra)
  o sul telefono in ⋯ → Dispositivi: un nome solo per il PC
  del medico, che vale dappertutto da questa parte; vuoto, torna il suo. La quinta: «Sul PC ci sono
  già 4 stazioni: scollegane una». La Stampa Infermeria dice al PC quando si toglie (le 20:30 fissate all'installazione; o che resta, `tieni`):
  passata l'ora (e dieci minuti), il PC la toglie da sé dall'elenco, e — se era quella scelta — lo
  dice («Infermeria si è tolta da sola: ora si stampa su questo PC»). (3.99.5) Prima però la saluta: l'installazione
  rilanciata là con «resta installata» cambia l'ora, e qui si sapeva solo al primo foglio. Se risponde, o si è fatta
  sentire dopo quell'ora, resta; se questo PC non arriva al ponte, non lo sa e riprova. E la saluta ogni volta che lei
  rientra sul ponte. Un PC intero non si toglie mai:
  spento, «non risponde».
- **Il nome delle stampanti (3.98.5).** Ogni stazione dice al PC del medico le sue due stampanti (i nomi veri di
  Windows, nella risposta al saluto, cifrata come sempre: niente di nuovo al registro del ripetitore). Sul telefono in
  ⋯ → Dispositivi → **Stampanti** (prima quelle di questo PC, poi «in Sala rossa», quelle di ogni postazione) e nelle
  Impostazioni del PC (sotto le due tendine, e in ogni riga di «Stazione di stampa»), **Rinomina** dà a una stampante un
  nome suo («Sala rossa etichette»): solo un nome da mostrare, sul PC del medico (`stampa.alias` per quelle di questo PC,
  `stAlias` nella coppia di una stazione), legato al tipo di foglio e al nome VERO della stampante — mai il nome in
  Windows, mai quale stampante si usa. Le regole di «Rinomina» delle stazioni (40 caratteri, testo semplice); vuoto,
  torna il suo; sul telefono solo per il PC attivo collegato, mai con un invio in corso, e un PC di prima risponde
  «Prima aggiorna PS Assist su …» (comando `stampanteRinomina`, nella sessione). Se la stampante vera cambia, il nome
  **non** passa alla nuova: la nuova si mostra col suo (e se torna quella di prima, torna il suo nome). Si vede dovunque
  il medico vede quella stampante — Dispositivi, le Impostazioni, la scelta di dove stampare («Questo PC · Etichette:
  Sala rossa etichette (Zebra ZD421)»; sul telefono sotto ogni posto), gli esiti e gli errori: **prima il nome dato, il
  vero tra parentesi** («la stampante «Sala rossa etichette» (Zebra ZD421) risulta spenta o offline»). Il giornale delle
  stampe, il Registro e le registrazioni tengono il nome vero. E il nome che il medico dà a una **stazione** vale anche
  per gli ordini già nati (la striscia, il telefono, «Stampa qui», la Ristampa): il PC li ridice col nome nuovo appena
  cambia.
- **Scegliere dove: la stampantina**, in intestazione, dice sempre dove vanno i fogli —
  «🖨 Questo PC · locale» o «🖨 Infermeria OBI» (rossa quando non risponde) —, e un tocco apre la
  scelta: prima «Questo PC · locale», poi ogni stazione com'è («risponde», «non risponde»,
  «si toglie alle 20:15»), quella di adesso spuntata. Un tocco sceglie e si ricorda; non stampa niente
  e non cambia un ordine già partito. Il bottone dell'ordine lo dice («Conferma e stampa · 2 esami →
  Infermeria OBI»). Vale per le etichette e i fogli A4 di un ordine (e per la loro **Ristampa**) e per
  l'etichetta anagrafica; il resto (consensi, «Stampa le richieste») resta qui. Un PDF dal telefono e un
  referto stampato dal telefono vanno dove dice il telefono.
  Sul telefono, sopra «Conferma e stampa» (e nelle ristampe e nell'etichetta anagrafica), la riga
  **«Stampa 🖨 PC · locale»** o **«Stampa 🖨 Infermeria»**: un tocco apre la stessa scelta, in un
  foglio. Parte da quella del PC, e il telefono si ricorda l'ultima toccata (per PC). Ogni comando
  dice QUALE stazione (`sta`); un telefono di prima non lo dice: con una stazione sola è lei, con più
  «Più stazioni sul PC: chiudi e riapri l'app del telefono. Niente stampato».
- **Com'è andata, per quello che è.** «Stampo le etichette in Infermeria…», poi **«Stampato in
  Infermeria»** solo quando la stazione l'ha detto («Mandato in Infermeria» in ambra, o il suo
  errore). **Prima, non dopo**: quando l'ordine nasce (dal PC o dal telefono) il PC chiede alla
  stazione se c'è — la stessa prova in sola lettura che fa prima di mandare un foglio; non mentre
  un altro ordine le sta mandando fogli —, e se tace
  la striscia lo dice subito, «Infermeria non risponde: stampo qui?», con **Stampa qui**: un tocco,
  e le etichette di quell'ordine le stampa questo PC. La stazione spenta o che non risponde dopo:
  **«Infermeria non risponde»**, con **Stampa qui**: un tocco, e quei fogli escono qui (la stampa
  automatica di questo PC, o il dialogo), una volta. Sul telefono la carta dell'ordine ha lo
  stesso tocco, **Stampa sul PC** (solo se il PC stampa da solo: un dialogo su un PC che nessuno
  guarda non è una stampa). Mai stampati qui da soli, nemmeno per un ordine dal telefono. Il foglio arrivato e la risposta no:
  «Etichette forse stampate in Infermeria: guarda lì prima di ristamparle» — mai rimandato da
  solo, mai due volte, e dal telefono niente «Stampa sul PC»: si guarda lì, si decide al PC. Una stazione che non risponde si dice **in pochi secondi**, «niente mandato»,
  non dopo due minuti di «forse»: se non si sente da un po', il PC la mette alla prova (in sola
  lettura) prima di mandare il foglio, e la stazione tiene sveglio da sé il suo service worker.
  Un foglio che **non è nemmeno partito** (PS Assist si sta aggiornando, la scheda che prende i PDF non
  si apre, la pagina del paziente non c'è): **«Infermeria non ha ricevuto il foglio: niente stampato.»**,
  con **Stampa qui** — la stessa stampa su questo PC, come una richiesta nuova del medico (prima non è
  uscito niente: è una stampa sola) — e, se il no era di passaggio, il più quieto **Riprova in
  Infermeria**. Un tocco solo per striscia. Mentre PS Assist si aggiorna non stampa nemmeno qui: lo dice,
  e «Stampa qui» non c'è. Lo stesso per la scelta del medico (una Conferma verso la stazione): mai qui da
  sola. Sul telefono la stessa frase, come errore del comando; «Stampa 🖨», lì sopra, cambia dove.
- **La stazione riceve fogli e risponde, nient'altro**: non può mandare un comando al PC del medico
  né leggerci niente, e dopo la stampa non tiene niente del foglio. Nella sua pagina, «Ultimi
  fogli»: l'ora, etichette o A4, le pagine, com'è andata — mai un nome.
- **Un puntino rosso sull'icona**, quasi invisibile (il badge più piccolo di Chrome: uno spazio),
  solo quando serve: un foglio non stampato (fallito o esito sconosciuto) dall'ultima occhiata,
  anche se dopo ne sono usciti altri bene, o l'aiutante di stampa non risponde (lo guarda ogni
  mezz'ora). I fogli stampati bene non dicono niente: la carta
  si vede. Si spegne aprendo la pagina della stazione o il popup. Nessuna notifica di Windows,
  nessun permesso in più. La build intera ha ora la sua icona (senza popup: un clic apre la
  stazione); l'icona va **fissata** nella barra (il puzzle) perché il puntino si veda. Nel popup
  della build mini la voce della stazione ha una stampante 🖨️, non un ● rosso (che dice «registra»).

I fogli viaggiano cifrati da un capo all'altro, come i messaggi del ponte, attraverso lo stesso
ripetitore (fuori dall'ospedale e ritorno: lo dice la regola 9). Come è fatto, la chiave, che cosa
vede l'IT: [`ponte/README.md`](ponte/README.md#la-stazione-di-stampa).

---

## Come vengono letti i valori (e cosa fa quando non capisce)

I valori arrivano dall'**HTML** della finestra «Visualizza Risultati», non dal PDF del referto:
la pagina è una tabella dell'applicazione e si legge riga per riga — esame, valore, unità, range,
stato, data — prendendo **solo le celle figlie dirette** della riga (l'intestazione del paziente
sta nella stessa tabella, dentro tabelle annidate, e altrimenti finirebbe tra i risultati). Una
riga è un risultato se lo dimostra: ha una **data di refertazione**, oppure un **range numerico**,
oppure uno **stato** di laboratorio. Il resto viene scartato.

Il giudizio «fuori range» capisce i modi in cui i laboratori scrivono i limiti: `13 - 17`,
`7,35 – 7,45`, `4 - 10 x10^3`, `-2 - +2`, `< 0.5`, `> 60`, `fino a 5`, `inf./sup. a`, e i valori
con modificatore (`<0.01`, `>1000`) o a parole (`NEGATIVO`, `Assente`). Quando **non** capisce —
un range che dipende dal sesso, un formato mai visto, due range nella stessa cella — non inventa:
**non segna nulla** e mostra il valore in nero. È una scelta: meglio un fuori range non evidenziato
che un rosso che non sappiamo giustificare.

Un esame sconosciuto non sparisce mai: se non ha una sigla nota viene scritto **per esteso**,
sottolineato a puntini — mai abbreviato a caso.

**Quando il laboratorio referta**, il gestionale toglie la finestra Risultati e quei valori
sparirebbero con lei. I prelievi già letti in quella scheda **restano nella tabella dei Valori**,
come una colonna in più: sono ciò che il pannello aveva realmente sotto gli occhi, e non vengono
mai attaccati a un referto (niente li collega). Il referto in PDF resta lì accanto, come sempre.

> Il PDF del referto **di laboratorio** non viene letto: quello disegna il testo un glifo alla volta
> con un font ridotto e **senza mappa dei caratteri**, quindi ricavarne «Emoglobina 8.0 g/dL»
> significherebbe indovinare. Gli stessi valori sono già in HTML nella finestra Risultati, ed è da lì
> che si leggono. I referti di **radiologia ed ECG** sono l'opposto — hanno font e mappa veri — e
> infatti quelli il pannello li legge e te li mostra come testo.

---

## Dove finiscono referti e valori

- **Valori** (i prelievi in tabella): letti da `RcsAccessiRisultatiElenco.do`, HTML sullo stesso
  server. Restano in memoria **per la scheda e per quell'episodio**, così la tabella si
  ricostruisce all'istante; **↻ Rileggi** li rilegge tutti, uno alla volta, man mano che il
  laboratorio completa. Chiusa la scheda, spariscono.
- **Referti** (righe LIS/RIS/AMB): il visualizzatore **non è su SA4PSO** — gira su un altro host
  interno e mostra il PDF come `blob:` di quell'origine, quindi una pagina di SA4PSO non può
  leggerlo. È il **service worker** dell'estensione a seguire la catena (redirect → visualizzatore
  → suo endpoint PDF) e a salvare i byte nella memoria dell'estensione, su questa macchina.
  Solo con l'**estensione**: il bookmarklet non può farlo. Se un referto non è
  salvabile resta senza pallino e il **motivo** compare passandoci sopra col mouse (e nel Registro).
  Scadono in **24 ore** (come le schede cliniche: un referto non cambia), massimo 200, e si azzerano al **riavvio** del browser (chiuso, restano su
  disco fino alla prossima apertura); **⋯ → Dimentica i dati…**, subito.

> **Da configurare una volta**: l'host del visualizzatore è dichiarato in
> `extension/manifest.json` → `host_permissions` (oggi `http://10.11.0.151:9080/*`). Se nella tua
> sede è un altro indirizzo, cambialo lì e ricarica l'estensione.

## Registrazioni (una sessione vera, anonimizzata)

Per mandare un problema a chi fa il pannello, ricostruire le pagine di esempio, imparare il flusso
e i tempi veri e costruire una «palestra» che si comporti come il gestionale. Una voce sola nel
menu, **⋯ → Registrazioni**: in cima **● Registra / Ferma e salva**, poi le registrazioni salvate
(**Scarica** c'è sempre, anche con «restano N dati da controllare»), e in fondo, chiuso, il
**Registro** delle operazioni con **⧉ Copia**. Ogni zip porta da sé il Registro dei pannelli di quei
minuti (`testi/registro.txt`, senza il quesito, col testo dei promemoria inventato e ogni numero di 5
cifre o più rimappato come un identificativo) e la **diagnosi** di ogni documento che non si è
lasciato leggere (`testi/diagnosi-N.txt`: la struttura, senza numeri né valori, codici fiscali e date come `[CF]` e `[data]`), anonimizzati come
le pagine e ricontrollati dal cancello. Col preferito (bookmarklet) la voce mostra solo il Registro.
**⧉ Copia** del Registro e **⧉ Diagnosi** (nella stampa) mettono il testo negli appunti — e da lì
finisce in una mail o in una chat: con l'estensione passa prima dallo **stesso anonimizzatore** delle
registrazioni (caricato nel pannello la prima volta, come pdf.js), coi pazienti che il pannello conosce
(la lista, il Triage, il paziente aperto): nomi, codici fiscali, date e numeri dei casi diventano
finti, come in `testi/registro.txt` e `testi/diagnosi-N.txt`, e se il controllo trova qualcosa la
copia lo dice in testa. Senza l'estensione (il preferito) l'anonimizzatore non c'è: vanno via almeno i
nomi che il pannello conosce — interi, girati, una parola sola — come `[paziente N]`, e i codici
fiscali. In tutti e due i casi il resto del testo resta (una frase della pagina, un esame): il
bottone lo dice, e la copia anche — rileggila prima di mandarla.

- **● Registra** (solo con l'**estensione**) fa partire; la pill e
  l'intestazione mostrano **● REC** (un tocco sul ● REC riapre la vista). Lavori come sempre.
  **Ferma e salva** ferma, anonimizza, controlla e **salva lo zip qui, nella memoria
  dell'estensione** (`psassist-registrazione-AAAAMMGG-HHMM.zip`): nessuna scheda, nessuna finestra,
  nessuno scarico — lo fa un documento fuori schermo dell'estensione (`chrome.offscreen`,
  `registra-esporta.html`). Dopo **60 minuti** si ferma e si salva da sola. Il grezzo si cancella
  nello stesso momento in cui lo zip è salvato (se il salvataggio non riesce, resta: «Salva di
  nuovo» o «Cancellala da questo PC»; comunque dopo 12 ore se ne va).
- **Dove il pannello non c'è** (il SISS, il portale, le finestre del referto, l'eViewer) mentre registri
  compare la pill **● Registrando…**: è la stessa pill del pannello ridotto, nello stesso posto in
  alto a destra (solo nella finestra principale, mai nei riquadri); si **trascina**, e resta dove la
  lasci, sito per sito (`storage.local` «registra.pill»), sempre dentro lo schermo. Un clic →
  **Ferma e salva** («Salvo la registrazione…», poi «Salvata: ⋯ → Registrazioni»). Sul gestionale
  resta il ● REC del pannello, senza una seconda pill.
- **Le registrazioni salvate**, nella stessa vista: quando, quanto, **a mano** o **automatica** (e
  perché), il controllo («controllo superato» o «restano N dati da controllare»); per ognuna
  **Riepilogo** (`riepilogo.txt`), **Scarica** (un file nei Download) e **Cancella** (due
  tocchi). Niente pazienti: solo il nome dello zip e i suoi numeri. Le stesse si vedono, si
  scaricano e si cancellano **dall'iPhone** (⋯ → Registrazioni, nel pannello sul telefono). Al più
  **30 zip e 300 MB**: oltre, se ne vanno i più vecchi, prima gli automatici.
- **La registrazione automatica** (accesa di norma; l'interruttore è nella vista): quando non
  registri, l'estensione tiene in memoria **gli ultimi 3 minuti** — stesse pagine, stesse
  esclusioni (credenziali mai), ma nessuna rilettura dalla cache e nessuna pill —, potati di
  continuo e **cancellati quando il browser si chiude** (all'avvio non c'è niente). Quando un
  ordine **finisce male** — la striscia arancione o rossa (un errore, esami che mancano, «Non
  confermata», etichette non stampate o finite nella coda di Windows, una stampa interrotta), un
  ordine fermo, o un «ORA-» del gestionale anche se la richiesta rifatta è riuscita —, quando la
  ricetta SISS si **ferma** o va in errore (non quando il paziente è aperto nel SISS), o a un errore grave della
  Terapia (il motivo dice solo il passo, mai il testo della pagina) — aspetta un
  minuto per vedere com'è finita (intanto i 3 minuti prima non si potano), poi salva **dai 3
  minuti prima a un minuto dopo** come zip **automatico**, anonimizzato e controllato come gli
  altri: un incidente, uno zip. Mentre registri a mano vale la tua. Spenta, quello che aveva in
  memoria se ne va subito. **Quanto costa**: un'istantanea del DOM a ogni pagina che si apre (sul
  SISS al più 15 al minuto) e il flusso osservato, come quando registri; nelle registrazioni vere
  sono 5–20 pagine al minuto di ~45 KB e ~100 KB di flusso al minuto, quindi in memoria, di
  solito, fra 1 e 3 MB; uno zip automatico ne pesa altrettanto. In più un controllo ogni 30
  secondi, solo finché c'è qualcosa da potare.
- **Cosa si registra**, solo sul gestionale, sul portale, sul SISS e sul visualizzatore di immagini: ogni pagina che apri, in ogni scheda
  e finestra (il DOM com'è dopo il caricamento, senza il pannello); il flusso delle richieste,
  solo *osservato* (`chrome.webRequest`: metodo, indirizzo, stato, rinvii, tempi, tipo, scheda,
  e quali le ha fatte l'estensione); il **testo** dei PDF (referti, etichette), con pagine e misura.
  Nessuna richiesta in più al server per le pagine; per un PDF che l'estensione non ha già in
  mano, nella registrazione a mano, **una** rilettura dalla cache del browser (`force-cache`) dello
  stesso indirizzo appena aperto — il riepilogo lo dice.
- **Il registro degli errori** (`errori.json` nello zip, e quanti in `riepilogo.txt`): l'estensione
  annota da sola, in un posto solo (`storage.local`, «errori.v1», al più 500 voci), ogni errore suo
  — un PDF di un altro paziente (impronte di codice fiscale e, della nascita, solo «diverse», mai i dati), un
  ordine fermato o non confermato, un foglio non stampato o l'aiutante che non risponde, un
  referto non preso, un errore del Ponte, un'eccezione del pannello o del service worker. Ogni
  voce: ora, tipo, versione, pagina (solo l'MVPG) e numeri, codici, messaggi del nostro codice —
  **mai nomi, codici fiscali, date di nascita, testo libero**; nello zip passa dall'anonimizzazione
  e dal controllo come il resto. Nello zip a mano vanno quelle dall'ultima registrazione a mano
  salvata (restano sul PC: si sposta solo il segno); in quello automatico, quelle dei suoi minuti.
  «Dimentica i dati…» ne toglie le voci che portano un paziente (un episodio, una richiesta, un
  referto, il testo di una pagina: gli ordini, la ricetta SISS, di chi è un PDF); le altre restano. Sugli errori d'ordine
  più difficili («… non risulta nel carrello», «Conferma non verificata», e il «Riprova i mancanti»
  con com'è finito) la voce porta la **traccia** del giro, quella che il motore ha già sotto gli
  occhi (nessuna richiesta in più): l'ordine, ogni esame col suo codice e la sua risorsa, ogni
  pagina letta o mandata con l'ora, la durata e com'è andata (gli invii, la Conferma, ogni
  rilettura del carrello con i codici che mostrava, la pagina di accesso, un messaggio del
  gestionale), la scheda (sottofondo o del medico, visibile o no) e il tempo totale — per dire se
  è stato il server o il pannello.
- **Cosa non esce mai**: il grezzo resta nella memoria dell'estensione su questo PC (IndexedDB),
  e ne esce solo anonimizzato, nello zip, **qui**, con lo stesso metodo di `tools/esempi.mjs`: ogni
  testo diventa inventato a meno che sia vocabolario del programma (nelle pagine di esempio, nel
  catalogo, un'etichetta della pagina — o visto per almeno **due persone diverse** *e* con la forma di
  un'etichetta: corto, senza numeri lunghi, fatto per almeno metà di parole del vocabolario). Due
  episodi della stessa persona (oggi e uno di prima: lo stesso nome, codice fiscale o assistito) sono
  **una** persona: la sua storia, la via, i parenti non diventano «vocabolario» perché si vedono due
  volte; e una frase che due parenti hanno in comune non resta. Nomi → nomi finti sempre uguali
  per la stessa persona — anche i pazienti che l'estensione conosce (la lista del pannello, quelli
  aperti, chi aspetta al Triage, gli ordini) dove nessuna pagina li mostra, come il Registro di un'altra
  scheda — e **ogni parola di un nome di paziente da sola** (il cognome in una cella, il nome di un
  parente) diventa la stessa parola del suo nome finto, ovunque; i nomi degli analiti che il pannello conosce (le sue sigle) non sono persone; nel
  Registro un COGNOME NOME in maiuscolo senza parole del programma o cliniche diventa un nome finto
  solo lì (mai nelle pagine, né dentro il markup della diagnosi); personale e utenti → `OPERATORE n` / `UTENTEn`; codici fiscali, date di
  nascita, tessere, telefoni, indirizzi, email tolti; anamnesi, esame obiettivo, diario, note,
  allergie → testo inventato della stessa lunghezza; episodi, richieste, referti → altri numeri,
  sempre gli stessi (i collegamenti restano); ospedale e fornitore → `OSPEDALE ESEMPIO`. Dei PDF
  viaggia solo il testo anonimizzato. Niente parte da solo verso nessuno: lo zip lo mandi tu.
- **Il controllo**: prima di scrivere lo zip si rilegge tutto cercando quello che è stato visto
  di vero (codici fiscali, nomi — anche una parola sola di un nome, di 4 lettere o più, che non sia
  del programma —, date di nascita, episodi). Se resta qualcosa lo zip si salva
  **lo stesso**, ma la vista dice «restano N dati da controllare» e lo stesso avviso apre
  `riepilogo.txt`, con il file e il tipo di dato di ognuno — mai il valore: **controlla quei punti
  prima di mandarlo**.
- Dentro: `pagine/NNN-<tipo>.html`, `flusso.json`, `pdf/NNN.json`, `errori.json`, `testi/icone-esami.txt`
  (il diario delle icone degli esami, qui sotto), `riepilogo.txt`
  (cosa è stato registrato, quante sostituzioni per tipo, l'esito del controllo, la versione, le
  icone usate; per uno automatico, dopo che cosa), e `eviewer.json` se c'è il visualizzatore.
- **Il visualizzatore di immagini (eViewer)**, quello che apre la fotocamera «IMMAGINE» del paziente
  (`http://mmeviewer.multimedica.root.lan:18188`, un host, ogni porta, http e https: in `host_permissions`
  e nei content script; con l'aggiornamento da sé Chrome **non chiede niente** — l'estensione non
  pacchettizzata ricaricata ha subito il permesso —, ma una finestra dell'eViewer già aperta va
  riaperta). Si registra come il gestionale — istantanee del DOM (a ogni cambiamento, al più 15 al
  minuto, come sul SISS), il flusso, e in più i **clic** — ma **senza immagini**: le miniature `data:`
  escono già nella pagina, i canvas non hanno pixel, nessun byte d'immagine viene letto. Una sonda nel
  mondo della pagina (`registra-sonda.js`, che conta e basta) dice i contesti dei `<canvas>` (2D/WebGL,
  misura, `preserveDrawingBuffer`), da dove disegnano, i WebSocket e i blob; delle richieste del
  visualizzatore anche misura, `Cache-Control`, ETag/Last-Modified e chi le ha chieste. Anonimizzato
  come il resto, più la sovraimpressione DICOM: `COGNOME^NOME` (anche senza nome noto dal gestionale) →
  nome finto nella stessa forma, nascita spostata (l'età resta), `ID`, accettazione e UID → altri
  sempre uguali, istituto → `OSPEDALE ESEMPIO`, operatori → `OPERATORE n`; il gettone `account` e ogni
  gettone dell'indirizzo → vuoto. Il controllo cerca i nomi veri anche con `^` e girati. In
  `riepilogo.txt` la sezione **Visualizzatore di immagini**: le richieste d'immagine per modello di
  indirizzo (contenuto, misura, cache), canvas, miniature, riquadri, WebSocket, e che richieste fa
  ogni tocco su una miniatura — per decidere come mostrare le radiografie sul telefono.

### Il diario delle icone degli esami

Per decidere come tenere aggiornati gli esami dei tuoi pazienti con meno richieste possibili servono
fatti che solo il gestionale vero mostra: che icone porta la lista dell'area accanto a ogni paziente e
come cambiano, quanto spesso la lista si ricarica e perché, se «il mio paziente» si riconosce con
certezza. Il diario li **annota da solo**, acceso di norma; in **⋯ → Registrazioni** una riga lo dice
(«Diario delle icone degli esami: attivo — nessun nome, nessuna richiesta in più; finisce nella prossima
registrazione») con l'interruttore: spento, niente si annota e quello che c'era si cancella.

- **Che cosa fa**: a ogni pagina del gestionale che carichi (le liste, la pagina del paziente, la finestra
  Risultati; solo la finestra principale) legge **il DOM che c'è già**, dopo il caricamento e quando il
  browser è libero, per al più 120 ms (oltre, il resto si lascia: «TRONCA»); una pagina di più di 3 MB
  solo nell'intestazione. **Nessuna richiesta**, nessun permesso nuovo, nessuno script nel mondo della
  pagina (`extension/diario-icone.js`: un content script in più nel manifest, solo sul gestionale).
- **Che cosa annota**, una voce per pagina: l'ora, il tipo di pagina (l'`MVPG` o il `.do`), come è
  arrivata (`navigate`/`reload`/`back_forward` e il gesto prima di lasciare la pagina di prima: un clic,
  il fuoco della finestra, un modulo, un tasto, o niente), i secondi dal caricamento precedente dello
  stesso tipo nella stessa scheda, durata e misure della navigazione, se la pagina ha un meta refresh o
  orologi suoi. **Nelle liste**, per ogni paziente: le icone del gruppo, in ordine (nome del file, tipo
  di link, impronta di `RICHIESTA_ID` o `REFERTO_ID` e di `REFERTO_SISTEMA`, i codici del catalogo fra
  parentesi e quanti esami), le altre icone del gruppo con la **forma** del titolo, senza lunghezze (una corsa
  di maiuscole → `A+`, di minuscole → `a+`, di cifre → `9+`; una sola resta `A`, `a`, `9`, perché le iniziali
  contano; al più 20 caratteri: per l'orologio che non conosciamo) e se è **in carico a te** (sì, no,
  compatibile, non si sa). **Nella pagina del paziente**, per ogni richiesta del diario: le stesse impronte
  (la stessa richiesta ha la stessa impronta nella lista), i minuti dalla prima richiesta, il tipo, le icone
  di stato in ordine; l'ultima presa in carico, tua o no. **Nella finestra Risultati**: quanti analiti con
  un valore, senza, «parziale».
- **I nomi non escono**: il nome con cui sei connesso si confronta **sul posto** con i medici della lista,
  i titoli della presa in carico, il medico della lista smart e la presa in carico della pagina del
  paziente; restano solo i conteggi (uguali così come sono, dopo la normalizzazione — maiuscole, spazi,
  ordine delle parole, DR/DOTT —, compatibili) e le forme dei due lati («A+ A+ 9», senza lunghezze).
- **Le impronte**: HMAC-SHA-256, 8 caratteri esadecimali, con un sale casuale di questo PC, cambiato ogni
  giorno e mai esportato; **⋯ → Dimentica i dati…** toglie il diario e il sale. In `storage.local`, a fette di un'ora: 24 ore, al più 4000 voci (le più vecchie
  se ne vanno); una lista uguale alla precedente nella stessa scheda tiene solo l'intestazione.
- **Dove finisce**: in **ogni** zip di Registrazione, a mano o automatica, `testi/icone-esami.txt`: le
  ultime 24 ore, una riga per pagina, e in testa un riassunto — caricamenti per tipo di pagina (mediane di
  misura e durata), gli intervalli fra due liste e come sono arrivate, le icone viste, per le richieste
  viste nella lista e nel diario entro 3 minuti la tabella «stato nella lista → stato nel diario», e il
  tempo dal primo avvistamento di una richiesta a ogni cambio di stato, per tipo. Passa dal controllo
  come gli altri testi (senza la ricerca dei nomi in maiuscolo: le forme «A+ A+» non sono persone).

### La traccia di ogni giro della ricetta e della terapia (3.94.5)

Per capire **dove** si rompe un giro senza vedere il sistema vero: ogni «Apri SISS prescrizioni» e ogni
«Prepara nel gestionale» (⋯ → Terapia) lascia una **traccia**, una riga per passo con l'ora al
millesimo — dal tocco del medico all'esito, e poi, per **5 minuti** (o finché la scheda si chiude),
quello che il medico fa **a mano** su quella scheda.

- **Che cosa c'è**: lo stato e la fase; che cosa PS Assist ha cercato e con quale selettore,
  quanti elementi ha trovato; per la Terapia le voci che la tendina offriva (farmaci: codice e
  descrizione) e quale ha scelto e perché (il codice uguale, la scritta uguale o che comincia col farmaco,
  quante andavano bene); il valore riletto di ogni campo scritto (quantità, unità, via, frequenza, durata;
  per il SISS solo «ID Personale», come lunghezza);
  ogni attesa scaduta, ogni «non trovato»; l'esito e la frase mostrata. Per la Terapia anche **che cosa
  ha letto** dalla pagina: ogni riga (le ultime 12 confermate e la nuova) come l'ha capita — farmaco,
  codice, dose, unità, via, diluizione, frequenza, durata — e il suo testo grezzo (le celle, senza i
  campi). Una volta per giro la **forma della pagina**: i campi e i bottoni (tag, type, name, id,
  etichetta), senza valori. Dopo: ogni clic, voce scelta, campo cambiato, Conferma/Registra premuti.
- **Che cosa non c'è mai**: nome, cognome, codice fiscale, data di nascita, episodio (nei nomi dei
  campi i numeri lunghi diventano `#`), email; il quesito, le note, il codice fiscale scritto nel SISS,
  l'ora della prescrizione e ogni testo libero: **solo la lunghezza** («23 car.»). Le parole del nome
  del paziente le toglie chi scrive il passo (le conosce) e ogni passo si ripulisce di nuovo nel
  service worker; al più 500 righe e 120 KB (si toglie il mezzo: l'inizio e la fine restano). Una
  traccia che non si scrive non ferma mai il giro: si osserva e basta, nessuna richiesta in più.
- **Dove finisce**: chiusa la traccia, in **⋯ → Registrazioni** come registrazione **automatica**
  «Ricetta: …» / «Terapia: …» (dentro: `testi/traccia-ricetta.txt` o `testi/traccia-terapia.txt`, e
  le pagine tenute intanto, anonimizzate e controllate come ogni zip) — si scarica anche
  dall'iPhone, come le altre. Se un incidente aspetta il suo zip, la traccia va lì (uno zip solo);
  mentre registri a mano, va nella tua registrazione. Con la registrazione automatica spenta, niente
  zip. **⧉ Copia il resoconto** (sotto «Apri SISS prescrizioni» nelle Dimissioni, a giro finito; in ⋯ →
  Terapia; e sulla striscia della Terapia a fine giro) mette il testo negli appunti, già senza il paziente.
- **«Farmaci» nella Tabella esami (3.96.6)** lascia la sua traccia di tipo Terapia: la apre la scheda del
  medico col numero della richiesta, prima dell'invio; la scheda dietro ci scrive i suoi passi (la pagina, di
  chi è, che cosa ha letto, `riempiTerapia`, la riga riletta, «Conferma», il controllo dopo); l'esito lo scrive
  la scheda del medico. Dal telefono la traccia non c'è: la scheda dietro non ha un numero di traccia, e non
  scrive niente.

### Registra sul SISS (Prescrittivo Regionale)

Per vedere com'è fatta davvero una ricetta: identificazione del paziente, compilazione, Anteprima /
Salva / Registra, e il PDF di **Stampa RE**.

- **Dove**: le due origini del SISS, esatte e solo `https` — il menu operatore
  (`https://dcss.cgi.crs.lombardia.it`, `/menusiss/`) e il Prescrittivo Regionale
  (`https://operatorisiss.servizirl.it`, `/prescrittivoRegionale/`). Sono in `host_permissions` e
  nel content script del registratore: **all'aggiornamento Chrome chiede una volta** il permesso
  per questi due siti (accettalo, o il SISS non si registra). Sul SISS **il pannello di PS Assist
  non c'è**: solo `registra-pagina.js` (che lavora mentre registri, e per gli ultimi 3 minuti della
  registrazione automatica), e la pill ● Registrando… mentre registri a mano.
- **Le viste**: il Prescrittivo è un'app che cambia vista senza ricaricare la pagina. Si fotografa
  il DOM al caricamento, a ogni cambio di vista (pushState/replaceState, popstate, hashchange), quando
  si apre o si chiude un dialogo (Anteprima, l'esito di Registra, le tendine) e dopo 800 ms di
  quiete dopo un cambiamento vero; mai due istantanee uguali, al più 15 al minuto. Con i **valori dei
  campi** (testi, tendine, caselle, radio), anonimizzati come tutto il resto. Nello zip:
  `pagine/NNN-siss-<vista>.html` — `siss-menu`, `siss-patient-identify`, `siss-editing`,
  `siss-anteprima`, `siss-registrata`, `siss-stampa`, `siss-accesso`.
- **Le richieste**: le chiamate alle API del SISS (XHR/fetch) con metodo, indirizzo, stato, rinvii e
  tempi, solo osservate; mai un corpo di risposta. Il PDF di Stampa RE: testo anonimizzato, pagine e
  misura; una rilettura dalla cache solo se non è già in mano, e **mai** se il server l'ha mandato
  `no-store` (sarebbe una seconda stampa: il riepilogo lo dice). Gli host fuori dal SISS che le sue
  pagine chiamano non si registrano: il riepilogo ne dice solo il nome.
- **Le credenziali, mai**: password, PIN, OTP, codice di sblocco (per tipo, nome, etichetta o
  `autocomplete`) — il valore non si legge nemmeno, e nei moduli inviati quei campi non si tengono.
  Una pagina d'accesso (smart card, login, o il SISS fuori dalle due app) si registra **solo nella
  forma**: tag e struttura, senza testo né valori; un dialogo con un campo così, idem.
- **Anonimizzazione in più**: banner dell'operatore («Operatore: … Ruolo: …», «<Nome> Medico») →
  `OPERATORE n`; banner del paziente («Cognome: … Nome: … Sesso: … Data di nascita: …», «Id personale:
  … Tessera: … Id MPI: …») → stessa forma con valori finti, gli stessi nei campi, nei dialoghi e nel
  promemoria; NRE, codice di autenticazione / PIN ricetta, numero di protocollo, contatore PAI, Id MPI,
  tessera → altri della stessa forma, sempre gli stessi (anche negli indirizzi delle API). **Restano**
  le parole dell'app (etichette, pulsanti, voci di menu, priorità), i farmaci (AIC e descrizione), le
  prestazioni, le esenzioni.
- `riepilogo.txt` ha una sezione **SISS**: le viste viste, le istantanee per motivo, le richieste al
  SISS, se c'è il PDF di Stampa RE, i campi di credenziali esclusi, gli host fuori.
- **Limiti**: il metodo è a rifiuto di partenza, ma riconosce le persone dalla forma (nomi in
  maiuscolo, «Dott. …», campi del personale): un nome scritto in modo insolito *dentro una frase
  condivisa da più pazienti* potrebbe sfuggire — per questo, prima di mandarlo, **dai
  un'occhiata** a `riepilogo.txt` e a qualche pagina. Le schede di sottofondo aperte dal
  pannello appaiono come schede qualunque. Permessi: `webRequest` (solo osservare) e, per il SISS,
  i due siti qui sopra. Se le API del Prescrittivo stanno su un altro host, il registratore non le
  vede: il riepilogo ne dice il nome, e si aggiunge.

### Apri SISS prescrizioni (la ricetta la fai tu, nel SISS)

**Dimissioni → Ricetta SISS → Apri SISS prescrizioni**, sulla pagina del paziente (e sulle altre sue
pagine col riquadro in testa, la dimissione per prima), solo con l'estensione. Sotto il bottone: «Si apre
la pagina delle prescrizioni del SISS: la ricetta la fai lì». Dalla 3.98 è **al posto della ricerca dei
farmaci** (decisione del medico: più intuitivo, e la ricetta la fa direttamente nel SISS): niente più
preferiti, ricerca, quantità, quesito né «Prepara nel SISS» nel pannello, e niente più farmaci scritti o
scelti da PS Assist nel SISS. Il bottone apre **la stessa pagina, nello stesso modo**, della ricerca di prima:

- **Dove**: una scheda del Prescrittivo **già aperta e già entrata** (con la carta). Se non c'è, o è
  sulla pagina d'accesso, si porta davanti il menu del SISS (quello già aperto, se c'è, se no una scheda
  nuova) e il riquadro dice «Entra nel SISS con la carta, poi riprovo da solo»: appena entri, nel menu
  «Prescrittivo Regionale» si apre **dal suo link** (mai un indirizzo fatto da noi; se la voce non
  c'è: «Nel menu del SISS non trovo «Prescrittivo Regionale»: aprilo tu, poi continuo da solo»), e
  appena una scheda del Prescrittivo è dentro, riparte da lì. Carta, PIN, login: mai toccati. Una scheda
  con una ricetta già aperta (compilazione con qualcosa scritto, o un'Anteprima) non si usa («Il SISS ha
  già una ricetta aperta: finiscila (o chiudila) e riprova»); nemmeno una dove stai scrivendo.
- **Come**: attraverso l'interfaccia del SISS, come una persona — mai una richiesta fatta da noi.
  Home → «Nuova Prescrizione» → il codice fiscale del riquadro del paziente in «ID Personale» →
  Cerca → **l'intestazione del SISS** (Cognome, Nome, Id personale) deve essere il paziente del
  gestionale, se no **«Errore grave: il SISS mostra un altro paziente»**, nel Registro degli
  errori. Poi **si ferma**, con la scheda del SISS davanti: «Paziente identificato nel SISS: la ricetta
  la fai lì». Farmaci, visite, quesito, Anteprima, Registra, la stampa: tutto tuo. Un passo che non
  torna ferma il giro e il riquadro dice dove («Fermato su …»).
- **Quando non si può**: senza un codice fiscale (uno solo) nel riquadro del paziente il bottone è
  spento — «Codice fiscale non trovato nella pagina: la ricetta si fa a mano nel SISS.»; con una
  richiesta in corso per un altro paziente, spento — «C'è una ricetta in preparazione nel SISS per un
  altro paziente: aspetta che finisca.».
- **A che punto è** lo dicono il riquadro nelle Dimissioni (con **Ferma**, e a giro finito «Resoconto
  dell'ultimo giro ⧉») e la stessa striscia degli ordini (e il chip a pannello aperto): ⏹ la ferma,
  **Apri il SISS** riporta davanti la scheda del SISS se non ci è arrivata o se sei tornato al
  gestionale. Viene davanti **sempre**, anche se intanto scrivi nel gestionale: il bottone l'hai toccato tu.
- **Registra, Salva, Stampa, Cancella non li preme mai.** Seconda guardia: se mentre identifica il
  paziente per noi la scheda del SISS chiedesse al server di *registrare* (lo si vede dal flusso delle
  richieste, solo osservato), il pannello lo dice in rosso — «il SISS sta registrando la ricetta, e non
  l'ho chiesto io» — e il giro si ferma. Finita l'identificazione la scheda è tua: quello che fai nel
  SISS non è un allarme.
- **Una volta sola**: una richiesta alla volta; la scheda del SISS la riceve una volta (si ricarica a
  metà → si ferma e lo dice, non riparte); la stessa richiesta due volte (un doppio tocco) è la stessa.
  Il codice fiscale e il nome stanno solo in `storage.session` e se ne vanno appena il giro finisce.
  I «preferiti» dei farmaci di prima (`ricetta.preferiti.v1`, mai dati del paziente) non servono più:
  si tolgono dalla memoria da soli.

### Terapia (dal pannello fino a Conferma; dal telefono, Conferma col tuo tocco)

**⋯ → Terapia**, sulla pagina del paziente, solo con l'estensione. Scegli i farmaci — i
**preferiti** (farmaco e dose come li hai confermati nella pagina Terapia del gestionale, i più
usati in cima; la casella li cerca) o un farmaco nuovo scritto nella casella («＋ «…»: inserito così,
senza la tendina») — poi **Prepara nel gestionale** (o Ctrl+Invio).

- **Come è fatta la pagina** (PsoEpisodioTerapieImposta, MODALITA=PRESCRIZIONE, dal pulsante
  «Terapia» del paziente, `a[title="Apri Terapia"]`): il modulo `EpisodioTerapia` è una tabella
  (`TerapiaTable<episodio>`) con le terapie già confermate (`TERAPIA_PROG_n`, `EPISODIO_ID_n`
  pieni, l'icona «Duplica») e **una** riga nuova vuota in fondo — la sola con la tendina dei
  farmaci: `#DESCRIZIONE` (`DESCRIZIONE_n`), autocomplete di jQuery UI che da 3 lettere, dopo
  mezzo secondo, chiede a `Sa4JsonService.do?FUNZIONE=…&ALT_PARAMS=…&term=…` (una XHR della
  pagina); scegliere una voce scrive `DESCRIZIONE` e, dall'«id» della voce, `CODICE` e
  `PRINCIPIO_ATTIVO` (nelle registrazioni l'id è vuoto: il farmaco lo dice la scritta). Poi
  `QUANTITA_n` (testo, 10 caratteri), `UM_n` e `SOMMINISTRAZIONE_VIA_n` (tendine: una dozzina di
  voci, valore = scritta), `PRESC_DATA_n` (l'ora), `TERAPIA_DILUIZIONE_ID_n` (tendina, 11 voci
  numerate), `CONTINUA_n` e `AL_BISOGNO_n` (spunte), `FREQUENZA_n` (4 caratteri; vuota, il server
  mette 24), `DURATA_n` (1 carattere, «1»), `NOTE_n`; nascosti `EPISODIO_ID_n`, `TERAPIA_PROG_n`,
  `ORIGINE_n`, `CODICE_n`, `PRINCIPIO_ATTIVO_n` (due). **Conferma** (`Update=Conferma`) manda il
  modulo — `TERAPIA_SERIALIZED` lo compone la pagina al clic, con tutti i campi della tabella — e
  il server (302) torna sulla stessa pagina con la riga confermata e una riga nuova (n+1):
  **una terapia per Conferma**. Una riga «aggiungi» la pagina non la mostra (il codice c'è,
  l'icona no), e la lista «multipla» dei farmaci (`PsoFarmaciLov.do`) è una finestra a parte che
  non usiamo.
- **Come**: attraverso la pagina, come una persona. Si apre col **suo** pulsante «Terapia»; si
  controlla che sia del paziente — l'episodio dell'indirizzo e del modulo, la tabella, il nome in
  testa — se no **«Errore grave: questa pagina delle terapie è di un altro paziente»**, nel
  Registro degli errori, e niente si scrive. Poi il farmaco si scrive nella **tendina della
  pagina** e si sceglie la sua voce con la **stessa scritta**, una sola (due voci uguali: la
  scegli tu); dose, unità, via, diluizione, spunte, frequenza e durata nei campi della riga, e
  ogni campo si rilegge. Note e ora mai. Un farmaco nuovo (scritto a mano) si inserisce così com'è:
  vedi [Le scatole della terapia](#le-scatole-della-terapia-3994). La riga nuova già toccata da te non si tocca; se scrivi nella pagina mentre lavora,
  si ferma.
- **La regola** (dal pannello): si ferma con la riga scritta e «**Controlla e premi Conferma**» in fondo alla
  pagina. **Conferma, Chiudi, i campi nascosti e `TERAPIA_SERIALIZED` non li tocca mai.** Dopo
  la tua Conferma (la pagina torna con la terapia fra le confermate) scrive il farmaco
  successivo nella riga nuova, e così via; una pagina ricaricata senza Conferma, o una Conferma
  che non si vede fra le terapie, ferma il giro e lo dice — niente si riscrive. Chiudi lo chiude;
  ogni altra pagina del gestionale anche.
- **Mai sopra un ordine**: la tendina è una richiesta nella stessa sessione del server, quindi
  l'apertura della pagina e ogni ricerca nella tendina aspettano un ordine che lavora in
  un'altra scheda («Aspetto che finisca l'ordine in corso…»). E non si parte sopra quello che
  stai scrivendo nella pagina del paziente («Prima finisci nella pagina…»).
- **I preferiti** si imparano da soli quando premi Conferma nella pagina Terapia (l'invio si
  legge e basta): la scritta del farmaco, il codice se c'è, quantità, unità, via, diluizione,
  spunte, frequenza, durata — in `localStorage` del gestionale (`terapia.preferiti.v1`, 60 al
  massimo), mai il paziente, le note o l'ora. Il giro in corso (episodio, nome, i farmaci) sta
  solo nella memoria della scheda e se ne va appena finisce.
- **Dal telefono, Conferma la premi tu, col tocco** (scelto dal medico: rivede il riepilogo sul
  telefono e tocca «Conferma»; il PC preme il «Conferma» della pagina). Sul paziente la scheda
  **Terapia**: le terapie confermate, le più recenti in cima, una riga ciascuna (farmaco, dose e
  unità, via, diluizione, continua/al bisogno, frequenza, l'ora), «Letto sul PC alle … · Rileggi».
  **＋ Farmaco** (dalla 3.99.4): **le scatole della riga nuova della pagina Terapia**, una per campo e nell'ordine
  della pagina — vedi [Le scatole della terapia](#le-scatole-della-terapia-3994) —, con sotto la Descrizione i
  preferiti (un tocco: le scatole piene, com'era confermato). Niente ricerca nella tendina dei farmaci. Un riepilogo
  col nome, scatola per scatola, e **«Conferma per ROSSI M.»**: un farmaco per Conferma.
  Il PC fa il giro di sempre in **una scheda di sottofondo** (comandi `terapie`, `terapiaAggiungi`; `terapiaCerca`
  il service worker lo sa ancora fare, ma dalla 3.99.4 né il telefono né «Farmaci» lo chiedono): la pagina del
  paziente, il **suo** pulsante «Terapia» (mai un indirizzo fatto da noi). Per una lettura sola si chiude; tenuta dopo
  una ricerca, prima di aggiungere la pagina si rilegge col suo pulsante
  «Prescrizione», e il controllo di quello che il telefono ha visto si fa su quella. Si chiude dopo
  l'aggiunta, a ogni dubbio, col foglio chiuso sul telefono, o dopo 2 minuti senza lavoro. Se ci entri
  (anche perché Chrome te la mostra chiudendo la tua) è tua: una pagina come le altre, mai riusata né
  chiusa dal telefono, e quello che ci scrivi ferma le sue aggiunte. Gli stessi controlli (un altro paziente: «Errore grave», niente scritto), la voce con la
  stessa scritta (una sola, se no si ferma), ogni campo scritto e **riletto** — qualunque cosa non
  torni: si ferma, niente confermato. Poi **preme il «Conferma» della pagina**
  (`TERAPIA_SERIALIZED` lo compone lei; i nascosti non si toccano) e guarda la pagina che torna:
  la terapia fra le confermate, con un `TERAPIA_PROG` nuovo, farmaco, dose e via uguali, è
  **«Confermata»**; se non si vede, **«Incerto: controlla sul PC»**, e non si ripreme **mai**. «Uguali» (3.99.4,
  `stessaTerapiaConf`) come le scrive la pagina: maiuscole, spazi, la virgola o il punto dei decimali («0,5» e «0.5»),
  µg/mcg/ug — mai più largo: lo stesso numero (25.000 non è 25000), la stessa unità, la stessa via, la stessa
  descrizione. Prima un «0,5» mostrato «0.5» faceva «Incerto» su una terapia salvata. Prova: `test/nodo/terapia-conferma.mjs`.
  **Una volta sola**: la richiesta porta un numero, che il service worker ricorda (in
  `storage.session`) anche dopo un suo riavvio o una scheda che si ricarica — «inviato» si annota
  prima del clic —; lo stesso numero rimandato ha la stessa risposta. Lo stesso farmaco confermato
  dopo l'ultima lettura del telefono ferma tutto («rileggi»). Aspetta un ordine al lavoro (la
  stessa sessione del server); mai sopra il tuo giro del pannello o una pagina Terapia di quel
  paziente toccata sul PC («Non confermata: sul PC la Terapia di questo paziente è aperta e già
  toccata»); una pagina Terapia aperta e ferma lo viene a sapere («confermata dall'iPhone… · Riapri»).
  Ogni no nel Registro degli errori e nella registrazione automatica («Terapia telefono: …»); la
  conferma riuscita impara il preferito, come la tua. L'ultima lettura sta in memoria
  (`storage.session`), solo con un iPhone associato, e se ne va con la sessione del telefono.
  Un PC più vecchio: niente scheda.
- **Il gestionale sul PC su un'altra area (3.98.4)** — segnalato dal medico: l'area è della sessione, e su un'area che
  non è quella del paziente la sua pagina arriva senza i pulsanti dell'episodio — le Richieste (vedi gli ordini) e il
  pulsante «Terapia». La scheda dietro, senza il pulsante, guarda l'area in testa alla pagina (`areaInTesta`) e quella
  del paziente che una lista ha detto (`areeLeggi().membri`): **tutt'e due note e diverse** — mai un'area indovinata —
  e la frase è **«Sul PC è aperta l'area «Alta intensità»: questo paziente è in «Bassa». La terapia si può scrivere
  solo dall'area giusta.»** (`terapiaAltraArea`), per la lettura, la ricerca e l'aggiunta («Non confermata. Sul PC…»);
  se no la frase di sempre («…non c'è il pulsante «Terapia»»). Il service worker ci crede solo se la scheda si è
  fermata **prima** del pulsante (fase `apro`, o `rileggo` per quella tenuta): niente premuto. Sul telefono, sotto,
  **«Passa il PC all'area «Bassa»»** e la riga «Cambia l'area anche nelle schede del gestionale aperte sul PC»: il
  tocco è `areaApri` (con `terapia: true`: la sua pagina il PC ce l'ha, ma non basta) col suo numero, tutti i suoi
  controlli e le sue conferme (regola 23); un'area che il PC non offre, o un no: la ragione di sempre. Passato: «PC
  ora sull'area «Bassa»: premi di nuovo «Conferma»» — **niente si rimanda da sé**; il «Conferma» lo ripreme il
  medico, e porta **lo stesso numero** (`rq`): quel numero il PC non l'ha chiuso (annotato `fase: "area"`, senza
  esito, e la sessione del telefono non tiene la risposta `riprova`), quindi il giro si rifà da capo coi suoi
  controlli, una volta sola. Nella scheda «Farmaci» del PC la stessa frase, senza bottone: il medico è lì. Prova:
  `test/nodo/terapia-area.mjs`.
- **Il paziente in sola lettura (3.99.4)** — segnalato dal medico («nonostante avere l'area giusta»): quando il
  gestionale serve un paziente in sola lettura, la barra ha ancora i suoi pulsanti, ma **spenti** — `<a title="Apri
  Terapia" class="myButtonDisable" disabled href="#" style="color:grey">` (e così le Richieste, il Diario, la
  Dimissione; i campi di testo `readonly`). Senza un pulsante da premere la scheda dietro distingue tre casi
  (`senzaPulsanteTer`, prima di ogni clic) e dice il vero: **un'altra area**, se è certa → la frase dell'area (sopra);
  **il pulsante c'è ma è spento** (`terapiaSpenta`) → **«…il gestionale mostra questo paziente in sola lettura: il
  pulsante «Terapia» è spento. Aprilo sul PC: se è grigio anche lì, non dipende da PS Assist.»**; **il pulsante non
  c'è** → la frase di sempre. Un pulsante spento non si preme **mai** (`linkTerapia` non lo dà, anche se avesse il
  suo indirizzo). Acceso o spento lo dice **un solo giudizio**, `pulsanteAcceso` (10-pagine.js: `myButtonDisable`,
  `disabled`, `aria-disabled="true"`, un href «#», vuoto o `javascript:`), lo stesso degli ordini e della Tabella
  (`patientModel`). Come per l'area, il numero della terapia **resta aperto** (`riprova`, `ponte.terapia.rq` alla fase
  «spento»): niente premuto; dalla coda del telefono «**Ferma:** …», mai da sé, e «Chiedi al PC» risponde «mai fatta».
  Il caso — «altra area», «pulsante spento», «pulsante assente», mai il paziente — va nel Registro
  degli errori («terapia pulsante») e nella traccia, così la prossima registrazione dice quale è stato. Pagina
  d'esempio: `esempi-gestionale/paziente-sola-lettura.html`; prove: `test/nodo/terapia-area.mjs`, e la terapia a
  scatole nella coda del telefono (entro 10 minuti da sola, dopo con «Invia ora», l'area e il pulsante spento «Ferma»,
  «Chiedi al PC») in `test/nodo/telefono-coda-gestionale.mjs`.
- **Le scatole della terapia (3.99.4)** — deciso dal medico: «dammi tutte le scatole da riempire quando inserisco
  terapia, e quella del testo diventa descrizione. Ma non devi cercare o abbinare la descrizione ad un farmaco in
  prontuario». Vedi [Le scatole della terapia](#le-scatole-della-terapia-3994).
- **Dal PC, come dal telefono (3.96.6)**: **«Farmaci»** nella Tabella esami della pagina del paziente è
  questo stesso schermo e manda questi stessi comandi, per la stessa strada (`ponteTerapiaDalPc` →
  `ponteRisposta`), anche senza un iPhone. Vedi [Tabella esami](#tabella-esami-dentro-la-pagina-del-paziente).

### Le scatole della terapia (3.99.4)

Prima (3.98.3) il medico scriveva il farmaco in una casella («furosemide 20mg ev in 100 ml sf») e il programma ne
leggeva via, diluizione, «al bisogno». Il 14 dicembre 2026 il medico ha deciso altrimenti: **«dammi tutte le scatole
da riempire quando inserisco terapia, e quella del testo diventa descrizione. Ma non devi cercare o abbinare la
descrizione ad un farmaco in prontuario.»** — **«la via: niente riconoscimento, una tendina»** — **«le migliaia sono
25000, senza punto»**. Così, nel foglio «＋ Farmaco» del telefono e nella scheda «Farmaci» della Tabella esami (lo
stesso pezzo di codice, `public/ponte/app.js` e `54-tabella-esami.js`, uguale carattere per carattere):

- **Le scatole vengono dalla pagina**, non da una lista scritta nel codice: il PC legge la riga nuova del modulo
  `EpisodioTerapia` (`campiRigaTer`, 85-terapia.js) — ogni campo `<NOME>_n` nell'ordine della pagina, col suo nome,
  la sua scritta (la `<label>`, l'intestazione della colonna, o il `title` della cella quando l'intestazione è una
  sigla: «C» → «Continua», «AB» → «Al bisogno»), il tipo (testo, tendina, spunta; una scelta fra pulsanti tondi come
  una tendina), le voci di una tendina, il valore che la pagina mette da sé, se è obbligatorio — e lo manda con la
  lettura (`campi`). Un campo che la pagina vera ha e noi non conosciamo c'è lo stesso. **Non sono scatole** (e la
  pagina li tiene com'è): i nascosti, quelli in sola lettura o spenti, i bottoni, e i tecnici `TERAPIA_PROG`,
  `EPISODIO_ID`, `ORIGINE` (chi è la riga), `CODICE`, `PRINCIPIO_ATTIVO` (il farmaco scelto nella tendina: qui mai),
  `TERAPIA_SERIALIZED` (il modulo). Un tipo che non si sa scrivere si mostra lo stesso, «si compila sul PC». Nella
  pagina d'esempio: Descrizione, Quantità, UM, Via, Ora, Diluizione, Continua, Al bisogno, Frequenza, Durata,
  Velocità ml/h (una colonna inventata, che la registrazione non aveva: la prova che le scatole vengono dal modulo),
  Note. Le tendine arrivano intere fino a 400 voci (prima 60, e le scritte tagliate a 60 caratteri); oltre, la
  scatola lo dice («Sul PC la lista ha più voci…»), mai un'unità che manca senza dirlo.
- **La Descrizione** è quello che scrive, così com'è (in maiuscolo, come le scritte del gestionale): mai cercata
  nella tendina dei farmaci, mai abbinata a una voce del prontuario, nessun codice. Sotto, i preferiti col suo testo.
- **La via** è la tendina della pagina, **senza riconoscimento dal testo**: parte da **EV** se la tendina ha UNA voce
  che è proprio «EV» (la regola del medico, «di default è ev per via»); se no parte vuota, «Via: da scegliere», e
  **«Conferma» resta spento** finché non la sceglie. **La diluizione parte vuota** (anche se la pagina ne mettesse
  una: allora si scrive vuota). **La frequenza** è la scatola della pagina, com'è (le sue voci se è una tendina, una
  casella se è un testo): mai letta dalla descrizione, niente scelto oltre quello che la pagina mette da sé.
- **Dose e Unità** dalla descrizione, per comodità («furosemide 20mg» → 20 · mg, e la descrizione tiene «20MG»): solo
  se la descrizione ha UNA dose certa con un'unità che è UNA voce della tendina UM (o un suo sinonimo: mcg/µg,
  cp/cpr, cc/cm3 = ml — la stessa unità scritta in un altro modo, mai una conversione); non dopo «in» (la diluizione
  scritta). Le scatole si riempiono in vista, si correggono, e si riempiono di nuovo **solo finché non le ha toccate
  lui**. **Le migliaia si scrivono senza punto**: un numero con un punto o una virgola e poi proprio tre cifre
  («25.000», «1,000», «1.000.000») può voler dire 25 o 25000, e non si legge (la scatola Dose resta vuota). Nella
  scatola Dose non passa: sotto, **«Le migliaia si scrivono senza punto: 25000»**, e «Conferma» spento finché non è un
  numero (intero, coi decimali a virgola o punto come li scrive lui — il campo della pagina li prende così —, o 1/2).
  La regola è una riga sola (`TER_MIGLIAIA`), con la sua prova.
- **Prima di «Conferma» vede ogni scatola col valore che va nella riga** (il riepilogo, nell'ordine della pagina), e
  niente si scrive che non sia in una scatola. Si mandano la descrizione e **solo le scatole il cui valore non è
  quello che la pagina mette da sé** (`terVoce`, `campi`): una scatola lasciata com'era non si scrive (la pagina la
  tiene), una svuotata da lui sì. Un campo che la pagina vuole pieno, vuoto: «Conferma» spento, e dice quale. La
  descrizione e una dose che non tornano («Nella descrizione c'è 20MG, nei campi 40 mg») si dicono, non bloccano.
- **Il comando** è quello di sempre (`terapiaAggiungi`), con la voce `nuovo: true`, senza codice, e `campi` — uguale,
  byte per byte, dal PC e dal telefono. Il service worker lo controlla (`ponteTerapiaVoce`: solo nomi di campi, mai
  un tecnico né la descrizione, valori della forma giusta, solo scritto a mano: se no tutta la terapia è rifiutata).
  Nella pagina (`riempiTerapia` → `liberoTer`, `scatoleTer`): la descrizione in `#DESCRIZIONE` così com'è (la tendina
  che la pagina aprisse si chiude senza scegliere), poi ogni scatola mandata nel suo campo, nell'ordine della pagina;
  un nome tecnico o un campo che la riga non ha: stop, niente scritto. La rilettura (`rilettaScatoleTer`) vuole ogni
  scatola scritta col suo valore e **ogni altro campo visibile com'era**: qualunque differenza, stop, niente
  confermato. Il preferito imparato ricorda che era scritto a mano; un preferito di prima, imparato dalla tendina,
  si scrive anche lui così, come descrizione (mai più la tendina dal telefono o da «Farmaci»: il giro del pannello,
  ⋯ → Terapia, la usa ancora).
- **Un PC di prima** non manda le scatole: il foglio lo dice («aggiorna PS Assist sul PC») e non scrive niente. Le
  scatole rimaste al telefono da una lettura di prima non partono mai verso un PC che dice una versione più vecchia
  della 3.99.4 (né da «Conferma» né dalla coda: «Sul PC c'è PS Assist di prima: aggiorna PS Assist sul PC…»,
  `terPcSa`): un PC 3.99.2 prenderebbe la voce e butterebbe via in silenzio le scatole che non conosce (le note, la
  velocità, l'ora). **Un telefono di prima con un PC 3.99.4**: la voce di prima (la descrizione, dose, unità, via,
  diluizione, le spunte, frequenza e durata; o la voce della tendina) si scrive come l'avrebbe scritta un PC 3.99.2. Le
  prove, coi file della 3.99.2 dalla storia: `test/nodo/telefono-coda-gestionale.mjs` §14.
- Prove: `test/nodo/farmaco-libero.mjs` (le scatole dal modulo, la partenza, Dose e Unità, le migliaia, che cosa si
  manda, la riga scritta e riletta nella pagina d'esempio), `test/nodo/tabella-farmaci.mjs` (il comando uguale, il
  service worker), `test/nodo/terapia-area.mjs`, `test/terapia-libera.mjs` e `test/ext-terapia.mjs` (nel browser).

---

## Perché è robusto (regole di sicurezza nel codice)

1. **Mai doppi ordini**: l'URL di inserimento di un esame viene richiesto **al massimo una volta**.
   La verifica rilegge l'elenco "pulito" (senza parametri di inserimento); se dopo 5 verifiche
   (circa 19 secondi: un gestionale carico mostra l'esame anche dopo 5–10) l'esame non compare, il motore **si ferma** e ti dice esattamente cosa controllare.
   Vale anche **fra una corsa e l'altra**: partendo da una pagina esami il motore **rilegge
   l'elenco dal server** invece di fidarsi di quello che hai sullo schermo. Gli inserimenti
   viaggiano in background, quindi dopo una corsa interrotta la pagina mostra ancora il carrello
   di prima — fidarsene voleva dire leggere «non c'è» un esame che c'era già, e ordinarlo una
   seconda volta. Costa una richiesta, e da quella rilettura arrivano anche i controlli di
   sessione ed episodio che quella strada saltava. C'è un test che lo prova.
   **Il giro riprende, gli invii no.** Ogni passo è annotato nella scheda del browser: che cosa
   è già in carrello, che cosa era **in volo**, che cosa resta. Se la pagina cambia, il giro
   riparte da lì. Quello che era in volo si **cerca** — fino a 3 riletture, col proprio codice,
   col nome identico o con lo stesso mnemonico LIS, **mai** per somiglianza (o «POTASSIO» si
   riconoscerebbe in «POTASSIO URINARIO») — e non si rimanda: se non si trova, stop e messaggio.
   Resta «in volo» finché non lo si ritrova, anche attraverso più interruzioni di fila: non
   scivola mai fra i «già fatti», o un esame mai partito passerebbe per uno tolto a mano e
   sparirebbe in silenzio. Quello che era già entrato si ricontrolla, e se nel frattempo
   qualcuno l'ha tolto dal carrello **non** viene rimesso.
   L'appunto vale 10 minuti e al massimo 12 riprese (il conto si scrive prima di ripartire, così
   vale anche se la ripresa muore subito), muore con la scheda del browser e con il «fine
   turno», e non parte mai da solo dopo uno STOP o un errore che ha già fermato il giro.
   **Una sola scheda alla volta.** Duplicando la scheda, Chrome ne copia anche l'appunto: due
   motori sullo stesso carrello vorrebbe dire due volte lo stesso esame. C'è un **presidio** in
   memoria condivisa — chi ci sta lavorando, su quale richiesta, da quando — che si molla quando
   la pagina se ne va e scade da solo in 25 secondi: la seconda scheda non manda niente e lo
   dice. Il presidio si ricontrolla **prima di ogni invio**, non solo alla partenza.
   **Niente sparisce zitto.** Un giro che nessuno riprenderà — scheda chiusa, browser caduto,
   sessione scaduta — lascia un segno in memoria condivisa: la prima pagina utile dice «un giro
   su X è rimasto a metà: 2 esami non sono stati mandati, 1 è da controllare» (quello in volo non
   è mai «non mandato»). Sulla pagina di login, dove il pannello non nasce nemmeno, compare una
   striscia rossa che lo dice **senza il nome**, perché quella pagina la può avere davanti
   chiunque — e conta gli ordini in sottofondo ancora aperti, che non si buttano via. Se la memoria del browser è piena e l'appunto
   non si riesce a scrivere, il pannello non promette una ripresa che non ci sarà: lo scrive nel
   Registro e il giro torna a comportarsi come prima.
   **Un esame può entrare in carrello con un numero diverso dal suo**: le prestazioni a
   riflesso (BILIRUBINA TOTALE REFLEX) ci mettono l'esame che ne deriva. Il motore fotografa il
   carrello *prima* dell'invio e guarda quale riga è comparsa *dopo*: vale solo se porta il
   **nome** di quello che hai scelto — stesso nome, stesso mnemonico LIS, o l'uno dentro
   l'altro parola per parola. Una riga estranea non conta e il motore si ferma lo stesso.
   E se il server risponde all'inserimento con **una pagina che non è l'elenco**, l'esame è
   entrato lo stesso: si rilegge il carrello (mai un secondo invio) invece di fermarsi al buio.
   **Dopo uno stop si finisce a mano.** La scheda va sul carrello della richiesta — una semplice
   lettura dell'elenco, quello che il gestionale stesso mostra, sull'erogatore dove tiene la
   richiesta (l'ultimo elenco che ha dato: per un altro c'è il «Risorsa» della pagina) — senza inviare né confermare
   niente, e il giro non riparte. La striscia separa **«Mancano»** (mai partiti: da aggiungere)
   da **«Da controllare»** (mandati e non visti in carrello: da guardare, mai da rimandare). Non
   ci va dopo un episodio che non torna, una sessione scaduta o un'altra scheda al lavoro (lì
   resta la striscia rossa), né se il giro ripreso ti ha trovato sulla pagina di un altro
   paziente.
   **Riparte solo quello che manca.** «↻ Riprova i mancanti» c'è soltanto
   sul carrello di quella stessa richiesta (o, se la richiesta non era nata, sulla pagina del
   paziente: lì è un giro nuovo e normale). È un giro dalla pagina esami, quindi il carrello si
   rilegge dal server; quelli già entrati vanno con lui **solo da cercare** — come l'«in volo»
   di una ripresa: mai un secondo invio, e se qualcuno li ha tolti non si rimettono — e i «da
   controllare» non ci sono proprio. Il motore controlla che l'elenco riletto sia di **quella**
   richiesta (`RICHIESTA_ID`): se no, stop prima di qualunque invio. E ogni rilettura di
   verifica vale solo se è l'elenco di quella richiesta e di quella risorsa: un altro elenco
   non dice niente del nostro carrello — si conta il tentativo, lo si scrive nel Registro, e
   la rilettura dopo torna sul nostro (prima, quell'elenco diventava il modello e da lì
   partivano anche le riletture seguenti).
   **Una volta per ordine lo fa da solo**, e solo dopo un elenco venuto male, con esami mai
   partiti e niente «da controllare»: è questo stesso «Riprova» (dal carrello riletto), mai un
   secondo invio — e se si ferma ancora, decide il medico.
   **Svuotare il carrello lo fa il gestionale, e si dimostra.** «Svuota il carrello e
   ricomincia» c'è solo sul carrello di quella richiesta, con due tocchi. Si segue il link
   «Svuota carrello» della pagina (`Delete=Elimina`, `MVPG=RcsRichiestaCarrelloSvuota`, **senza**
   `PRESTAZIONE` — per questo il lettore dell'elenco non lo scambia mai per un esame) solo se la
   sua `RICHIESTA_ID` e il suo `EPISODIO_ID` sono quelli della richiesta, e la `RISORSA_ID`
   quella della sezione; una sezione che non ce l'ha si toglie riga per riga coi suoi
   «Elimina» (con `PRESTAZIONE`). Mai una richiesta confermata (prima si legge la pagina del
   paziente, e il carrello deve avere ancora la sua Conferma), mai un'altra richiesta (ogni
   pagina riletta deve essere di quella `RICHIESTA_ID` e di quell'episodio), il presidio prima
   di ogni invio. **Svuotare non fa sparire niente**: prima di togliere qualunque cosa si legge
   il carrello vero, tutte le sezioni, e quello che c'è senza essere della selezione si rimette
   anche lui — per codice, col nome del catalogo, che dev'essere quello che la riga porta oggi
   (regola 4). Una riga che non si saprebbe rimettere ferma tutto lì, niente toccato. Poi ogni
   sezione si rilegge dal server: una riga rimasta, e niente si rimette — lo dice e si finisce a
   mano. La selezione rimessa è quella **di partenza**, non i numeri in cui il motore l'aveva
   tradotta (un esame a riflesso torna quello scelto, e la riga in cui è entrato non si rimette
   una seconda volta).
   **«Svuota» sulla riga di una richiesta da confermare** è lo stesso percorso, con niente da
   rimettere (e quindi nessuna riga «che non si saprebbe rimettere»): pagina del paziente,
   carrello vero, «Svuota carrello» del gestionale, ogni sezione riletta vuota; solo allora la
   richiesta esce dal promemoria. Gira nella scheda del medico, non in sottofondo (non c'è niente
   da mandare), e non si riprende: cambiando pagina a metà il browser avvisa. Finito, la pagina
   rilegge il carrello (l'elenco pulito, mai un indirizzo con `Delete`). Il suo **«Conferma e
   stampa»** è il clic nativo della regola 5, dopo una lettura del carrello che dice che cosa
   conferma.
   **Nessun salto di pagina sopra chi scrive.** Ogni navigazione decisa dal programma (errore
   → carrello, revisione → carrello, conferma sospesa o rifiutata dalla cornice) passa da un
   solo controllo: cursore in un campo del gestionale, un campo cambiato, un tasto premuto
   negli ultimi 15 secondi → non si va, la striscia dice «… · tocca per il carrello» e un tocco
   ci porta. Un salto deciso da un giro si spegne quando ne parte un altro (non porta via la
   pagina a «Riprova» o a «Svuota» toccati subito), e la scheda di un ordine dopo un errore non
   salta affatto: il resoconto viaggia con la striscia. Dopo una conferma non si ricarica niente
   per cercarne la prova: la prova si legge in sottofondo (regola 5), e dopo un ordine la pagina
   del paziente non si ricarica mai (i fogli nuovi li legge la scheda dell'ordine: vedi «Stampa
   etichette e lista esami»).
2. **Mai il paziente sbagliato**: l'EPISODIO_ID viene fissato all'avvio e ogni pagina ricevuta è
   verificata **dal contenuto che il server dichiara** (non dall'URL richiesto); se manca o non
   corrisponde, stop prima di qualunque invio.
3. **Ogni sede ha i suoi numeri, non i suoi nomi**: gli identificativi di risorsa
   (`LABORATORIO ANALISI POC` è `00660001P` in una sede e un altro numero altrove) e perfino i
   codici delle prestazioni cambiano da presidio a presidio. Il pannello **non si fida dei numeri
   salvati**: se la risorsa scelta non è tra quelle della richiesta la cerca per **nome** (senza
   il suffisso di sede) e usa quella; se il codice di un esame non c'è, lo ritrova per **nome
   esatto** o per il **mnemonico** che il LIS stampa tra parentesi — `(POCT1502)`. Ogni traduzione
   finisce nel Registro, e il controllo del nome vivo resta comunque l'ultimo cancello prima di
   ogni invio. Se il nome non corrisponde a nulla si ferma e **dice cosa offre quella richiesta**,
   invece di un rifiuto muto.
   **Una riga che la pagina non mostra** (l'elenco a volte arriva monco: la riga c'è, ma non si
   vede) si **rilegge con la ricerca del gestionale**, UNA volta: lo stesso elenco con
   `s_PRESTAZIONE` compilato — è lo stato della ricerca, ogni link della pagina lo porta già — e
   una semplice GET. Si cerca il mnemonico LIS fra parentesi se il nome ne ha uno, se no il nome.
   La riga che compare passa per la strada **normale**: nome vivo controllato (regola 4), un
   invio solo, verifica sull'elenco intero. Se non compare, l'esame va fra i «Mancano» e non
   parte niente. Un indirizzo d'inserimento **non si costruisce mai** a mano: una riga che il
   gestionale nasconde apposta resta nascosta. Nel Registro: «riletto con la ricerca del
   gestionale». (Fino alla 3.46 un codice salvato costruiva il link da solo: poteva scavalcare
   il gestionale, e la sua verifica «stretta» non lo era. Tolto, coi suoi appunti.)
4. **Mai l'esame sbagliato**: prima di ogni invio il nome dell'esame sulla riga viva della pagina
   deve coincidere con quello selezionato — se l'ospedale rinumera un codice, il motore si ferma
   e lo dice, invece di ordinare un esame diverso con tutte le spie verdi. Vale anche per la riga
   ritrovata con la ricerca del gestionale (regola 3): ogni invio parte da una riga viva.
5. **La Conferma è sempre un click reale** sulla pagina visibile (il flusso di stampa etichette
   resta quello nativo), è opt-in e **immediata**: nessun conto alla rovescia, perché il tuo
   click su «Conferma e stampa» è già la decisione — ma scatta **solo** se il carrello coincide con la
   ricevuta di ciò che è stato appena aggiunto; ogni differenza la sospende con un messaggio.
   **La pagina della Conferma può essere invisibile.** Viene caricata davvero —
   stessa sessione, stesso modulo, stesso bottone — dentro una cornice nascosta
   invece che davanti agli occhi, e il clic è quello vero sul bottone del
   gestionale: i byte che partono sono gli stessi, perché a serializzare il
   modulo è il browser, non noi. La cornice gira **senza script**
   (`allow-forms allow-same-origin`, mai `allow-scripts` né
   `allow-top-navigation`), così il codice della pagina non può portarsi via la
   scheda del medico. Se il server **vieta di essere incorniciato**, il
   documento non è leggibile: il programma se ne accorge subito (la pagina
   d'errore della cornice non si lascia leggere) e torna alla pagina
   visibile, come prima. **La scheda di un ordine in sottofondo non usa la
   cornice**: è già lei la pagina che nessuno guarda, e va sul carrello vero a
   premere lì la Conferma (la strada della cornice vietata). Una cornice
   dentro una scheda nascosta Chrome la carica col contagocce, e scadeva prima
   che il server avesse finito: «Non confermata» per una richiesta confermata.
   Ogni intoppo — cornice rifiutata, controllo che dice
   di no, stato incerto — finisce sulla pagina vera col motivo scritto (la
   striscia ambra lo annuncia, un tocco lo apre), e la conferma resta al
   medico. C'è un test che prova che in quel caso la richiesta viene
   confermata **una volta sola**.
   **Confermata vuol dire provata.** Dopo il clic vale come prova solo una pagina dello stesso
   episodio che elenca i fogli da stampare di **quella** richiesta (`RICHIESTA_ID`). Un HTTP
   500, il carrello che ricompare, il tempo scaduto, la cornice sparita: «incerta». Allora si
   legge la pagina del paziente (GET, mai un invio) e, se non la elenca ancora, la si rilegge
   dopo 2, 4 e 8 secondi — il LIS può metterci un po' a registrarla: se la elenca, è
   confermata e i fogli si prendono da lì. Solo sulla **strada veloce** — la Conferma tornata in
   meno di 1,5 secondi (`CONFERMA_SOSPETTA`), misurata nella scheda di un ordine dall'ora della
   risposta (`responseStart`: se il browser non la dà, la durata non c'è e la strada è la lenta) — e se la prima
   lettura non la elenca, si legge anche il carrello di quella richiesta (GET dell'elenco,
   `carrelloFermo`): con tutti gli esami della ricevuta e il **suo** bottone Conferma, il
   gestionale non l'ha presa — «Non partita», subito. Altrimenti il carrello non si legge
   affatto per giudicarla (com'è il carrello di una richiesta confermata nessuna registrazione lo
   mostra: si fallisce chiusi), e così per una Conferma della cornice, di cui il tempo non si sa:
   un carrello fermo dopo una Conferma lenta, uno sparito, di un'altra richiesta, senza Conferma,
   o una ricevuta che manca — non si sa, la striscia è ambra, «Da controllare» («guarda le sue
   richieste: se c'è, Ristampa; se no, apri il carrello»). Nessuna seconda conferma parte da
   sola. **«Conferma di nuovo»** (`ordineRiconferma`) c'è solo per «Non partita», parte solo dal
   tocco del medico e **una volta per richiesta** (annotata in `storage.session` prima di partire):
   è un ordine in coda come gli altri, la sua scheda apre quel carrello, rilegge la pagina del
   paziente (se la elenca, niente si preme; le etichette si stampano una volta, se nessuna scheda le ha
   già prese dopo la Conferma smentita — `conferme.v1`, «stampata», scritto dove `maybeAutoPrint` le
   prende — né c'è un'altra Conferma premuta dopo di lei — «premuta»: le stampa la sua scheda —; se
   sì, «Confermata · era già confermata», e la Ristampa resta in fondo alle sue Richieste. Una richiesta che non è più fra le «da confermare» — provata altrove, «Ignora», le 12
   ore — e che la pagina non elenca: il carrello, niente premuto), guarda il carrello **vivo** — la pagina che
   ha davanti: il suo bottone Conferma, e ogni esame della ricevuta per quell'erogatore ancora lì
   col suo «togli»; se no niente si preme, «Non partita · apri il carrello» — e preme la Conferma
   vera con tutti i controlli di `maybeAutoConfirm`; poi la stessa prova. Non presa di nuovo:
   «apri il carrello». Una Conferma in volo il gestionale non la mostra (3–14 s): ogni Conferma
   premuta, in qualunque scheda, si annota **prima del clic** (`armPrintOnConfirm`; prima che ci
   sia, `confermaPresto`, su tutto il documento dall'avvio; nella cornice, `maybeAutoConfirm`) in memoria condivisa — `conferme.v1`, solo richiesta e ora — e al service
   worker (`ordinePremuta`). Se dopo quella smentita dal carrello (`premuta`, nella vista) ne è
   stata premuta un'altra, «Conferma di nuovo» non c'è o non parte: non la offre la scheda
   dell'ordine, il service worker la toglie ovunque (e conta come la volta in più) o la rifiuta, e
   la sua scheda la riguarda subito prima di premere — «Da controllare», niente premuto.
   La lettura del carrello passa dal cancello del motore (regola 19): mentre un altro ordine
   manda esami, aspetta. Prova: `test/ext-sessione.mjs`. La pagina delle etichette LIS che il
   gestionale mostra subito dopo il clic non è una prova: è arrivata identica anche dopo una
   Conferma che non aveva registrato.
   **Ogni no dice perché.** Ogni controllo che ferma la conferma automatica scrive nel
   Registro quale è stato. Un carrello a cui manca una riga che deve avere (l'ultimo esame, o
   meno righe di quelle aggiunte su quella risorsa: l'elenco monco che la verifica
   dell'inserimento conosce già) si **ricarica** — dopo 2, 4 e 8 secondi, una lettura
   dell'elenco pulito — e i controlli ripartono da capo; solo dopo si sospende. Una riga in
   più, una ricevuta che manca, un'altra richiesta: si sospende subito.
   Se la pagina se ne va mentre la cornice lavora, la conferma automatica muore con lei. In ogni caso la richiesta resta annotata (solo
   numeri) finché una pagina del paziente non la mostra confermata: dopo 2 minuti la striscia
   lo dice.
   **Non poter controllare non è come aver controllato**: se la ricevuta manca o è di un'altra
   richiesta, la conferma automatica **si sospende** invece di partire lo stesso. (Fino alla
   3.20 quel caso saltava il controllo e confermava — la Conferma nativa invia la richiesta
   *intera*, quindi era la strada per confermare l'avanzo di un tentativo precedente.)
6. **Il quesito del triage non si sovrascrive per sbaglio**: se il triage l'ha già compilato,
   resta il suo — anche se la casella del pannello ha un quesito messo da un chip, da un
   pacchetto o rimasto dal giro di prima. Lo sostituisce **solo** un quesito che il medico ha
   scritto a mano nel pannello (il campo scritto da noi è segnato come nostro: non blocca i
   salti di pagina come farebbe uno scritto dal medico). La ricevuta e la striscia finale dicono
   quale è partito. (Fino alla 3.49 il quesito del pannello veniva ignorato in silenzio.)
7. **Sessione scaduta riconosciuta**: se compare la pagina di login, stop con messaggio chiaro
   (che dice anche se l'ultimo esame è in stato ambiguo).
8. **Un run non muore in silenzio**: chiudere o cambiare pagina durante un run fa scattare
   l'avviso del browser; i passaggi falliti diventano rossi, quelli mai partiti "non eseguito".
9. **Niente esce dall'ospedale**: ogni richiesta è bloccata a livello di codice se non è diretta
   a una delle **due origini dell'ospedale** — SA4PSO e il portale clinico interno da cui
   arrivano i referti e si legge la tabella multi-prelievo. Nessun altro indirizzo, nessuna
   telemetria; preferenze e catalogo appreso restano nel browser. (Con la stampa automatica il
   PDF va all'aiutante **su questo PC**, che non usa la rete: regola 17.)
   **Un'eccezione sola, voluta e dichiarata: il Ponte verso l'iPhone.** Spento finché la build non
   ha l'indirizzo del ponte (`ponte/host.txt`: nessuna pagina lo cambia) e il medico non associa il
   telefono col QR; allora il service worker
   tiene **una** presa (WSS, 443) verso **un** host, il Worker di EKG Atlas, e ci passano solo messaggi
   cifrati da un capo all'altro (AES-256-GCM, chiavi da HKDF, la chiave del QR mai a un server):
   il sito li inoltra al telefono e non li può leggere né li tiene. Tiene, cifrati da un capo
   all'altro e senza scadenza, solo i **pin «Da rivedere»** del medico (anche nomi di pazienti: il
   sito vede byte; si tolgono con «Elimina tutti i pin…»), e un **registro dei PC** senza pazienti
   (nome, tipo, versione, impronte opache; 7 giorni): [`ponte/README.md`](ponte/README.md#che-cosa-resta-su-cloudflare). Le richieste al gestionale
   restano quelle di sempre, fatte dalle sue schede. La chiave sta in `storage.local` finché
   non la revochi (nessuna scadenza), e vale per un telefono solo. «Scollega l'iPhone», sessione che si
   chiude dopo 3 minuti senza comandi, la spia «iPhone collegato» e il Registro:
   [`ponte/README.md`](ponte/README.md). Lo stesso host e la stessa cifratura per la **stazione
   di stampa** (un'altra stanza del ripetitore, regola 21): i fogli di un ordine, PDF con nomi di
   pazienti, vanno dal PC del medico a quello dell'infermeria passando dal ripetitore — escono
   dall'ospedale e ci tornano, cifrati da un capo all'altro; il ripetitore non li legge né li
   tiene. Solo con una stazione collegata e scelta («Stampa: Infermeria»). (3.99.3) Sullo stesso canale, solo
   se il medico ha acceso **«Mappa condivisa»** per quella stazione, viaggia la **mappa del PS**: per ogni
   paziente l'episodio, il nome come lo mostra la mappa, il colore del triage e il posto, e com'è fatta la
   stanza — nient'altro (né esami, né note, né «Da fare», né età; `staMappaPulita` lo ripulisce sui due PC);
   indietro, gli spostamenti dell'infermiera (episodio, posto, il posto di prima). Regola 21.
   **La build «Stampa Infermeria» nel gestionale (3.99.3):** entra solo in `smarthealth.multimedica.it`
   (un host, un content script) e lì ogni richiesta passa da una porta sola (`infPorta`, `05-utili.js`):
   **solo GET, senza corpo, nell'origine della pagina**, e solo (1) una finestra Risultati che QUESTA pagina
   indica (`…/RcsAccessiRisultatiElenco.do` con il suo `RCS_ACCESSO_ID`, identica al link «Visualizza
   Risultati» di una sua riga), (2) il rinvio di un referto che QUESTA pagina indica
   (`…/Sa4ViewerExtRedirect.do?…`, identico al link «REFERTO» di una sua riga), e solo dopo «⭳ Carica i
   referti», (3) al più due passi dopo quel rinvio, nello stesso sito, solo verso un documento — guardato nel
   **percorso** (`uploaddownloadservlet`, `jasperservlet`, `get_pdf`, `refertostream`, o che finisce in `.pdf`);
   della query vale solo il parametro `mimetype=application/pdf`; un passo con un `MVPG` (una pagina del gestionale) è
   rifiutato comunque (`infDocumento`) —, presi **solo** dal meta refresh e dai `src` di frame, iframe, embed e object —
   mai da un link, un modulo, un `window.open` o il testo di uno script —, mai un modulo che scrive (`ccsForm`,
   `Insert`, `Delete`, `Update`) né un'uscita. Un rinvio HTTP (302) non si segue mai da sé (`redirect: "manual"`):
   la lettura si ferma e lo si annota; così un passo rifiutato. Tutto il resto è un'eccezione, annotata: niente POST, niente
   moduli, niente clic sui bottoni del gestionale, niente schede (nemmeno di sottofondo), niente replica del
   visualizzatore, niente portale (un rinvio fuori dal sito si ferma lì: «Il referto si apre dall'icona del
   gestionale»). Al service worker la pagina chiede solo gli errori, pdf.js e i referti salvati su quel PC
   (coi byte già letti: il service worker non segue indirizzi per lei). Gli errori, in questa build, **mai su disco** e
   senza niente che dica il paziente (né episodio, né numero del referto, né indirizzo): in memoria nel service worker
   (`bgInfErrori`, `segnaErrore` in `bg.js`). pdf.js entra nella scheda con `chrome.scripting.executeScript` (il permesso
   `scripting` e l'host del gestionale, che la build ha): nessuna risorsa aperta alle pagine.
   **E una seconda, per gli aggiornamenti (da sé):** il service worker legge
   `ps-app/dist/VERSION.txt` da `raw.githubusercontent.com` (al più ogni sei ore, e di nuovo subito
   prima di applicare) e, una volta
   per ogni versione nuova, `ps-assist-latest.zip` — due GET senza cookie, senza
   referrer e senza niente dell'ospedale (`aggiorna.js`). Lo zip va all'aiutante su questo PC, che
   controlla chiave e versione del manifest e scambia la cartella dell'estensione; mai con un
   ordine, una stampa, un comando o una sessione del telefono, una registrazione o un testo non
   salvato in corso.
10. **Due schede, due pazienti, zero interferenze**: i passaggi di consegna tra pagina e pagina
   (ricevuta e conferma automatica) vivono nella singola scheda (sessionStorage).
   **La scheda dell'ordine.** Con l'estensione il giro lo fa una scheda di sottofondo, e tutti
   i controlli di sempre sono suoi: episodio, sessione, presidio prima di ogni invio, carrello
   identico alla ricevuta, «Confermata» solo con la prova, l'esame in volo mai rimandato (e
   annunciato al service worker prima di partire: se la scheda muore lì, è da controllare). Chi
   è la scheda dell'ordine lo sa il service worker, per numero di scheda (`storage.session`,
   che muore col browser e non sta su disco), e **solo finché l'ordine gira**: finito, si slega
   — mai l'esito o le etichette di un altro paziente scambiati per i suoi. Parte **una volta
   sola**, un motore alla volta; la coda non va avanti finché la scheda di prima esiste.
   **Sull'area sbagliata** (la pagina del paziente senza Richieste) passa il gestionale a quella
   del paziente come il medico, Imposta e Conferma, solo se la sa (mai indovinata), prima di
   «parto» e una volta per ordine; l'appunto è suo, così una scheda del medico che si carica
   intanto non preme niente. La
   scheda del medico non manda niente: una risposta persa si richiede con lo stesso numero, e
   parte da sé solo su un no esplicito. L'appunto della scheda porta il numero dell'ordine:
   ripristinata dopo un browser caduto, o duplicata, non riprende niente. **Nessun ordine
   resta «in corso» per sempre**: se la scheda dell'ordine si ricarica (lo fa il gestionale da
   sé, o un clic del medico su di lei) quando il giro è già finito ma l'ultima parola non è
   ancora detta, niente da riprendere e nessuna conferma armata, cerca la prova della
   Conferma se era partita da lì (solo letture), se no dice «Da controllare · apri il
   carrello» — e l'ordine finisce, la coda va avanti. Il ⏹ c'è finché l'ordine è in corso e
   lo finisce sempre, tranne quando la Conferma è già partita: allora arriva la prova, o le
   etichette. **Il Registro della scheda dell'ordine** (le ultime 40 righe) viaggia con la sua
   ultima parola, e le schede del medico lo aggiungono al Registro di quel paziente, segnato
   «dalla scheda dell'ordine»: è lì il perché di com'è andata, e «⧉ Copia» lo copia (col
   quesito omesso, come sempre). Le etichette le
   consegna il service worker a **una** scheda (quella davanti, nella finestra in primo piano),
   una volta sola, coi link letti dalla pagina del gestionale e accettati solo dalla sua origine.
   Nessun permesso nuovo per l'estensione. (Con la stampa automatica i fogli li stampa il
   service worker, coi PDF che gli dà la scheda dell'ordine; alla scheda del medico arriva solo
   un foglio che non è partito: regola 17.)
11. Codifica **windows-1252 identica byte per byte** a quella del browser (verificato contro
    Chromium reale, accenti e simboli inclusi).
12. **Stampe solo dai link della pagina**: gli URL dei PDF non vengono mai costruiti a mano
    (`BRANCA` varia per richiesta) e passano gli stessi controlli di origine di tutto il resto.
    La caccia al PDF ha **un tetto solo, sei tentativi in tutto**: oltre quello il documento si
    apre in una scheda e lo stampi da lì. (Il contatore stava dentro la funzione ricorsiva, così
    ogni livello ripartiva da zero e il tetto vero era 6+6×6 = **43 richieste**. Lo stesso
    difetto era rimasto nel service worker, per i referti, ed è corretto anche lì. Ora è uno solo,
    passato ai livelli sotto.) Annullare la stampa (Esc, ✕) **ferma davvero** la caccia; «→ Avanti»
    ferma quella del documento che salti. **Un referto letto da sé** («Aggiorna da solo», che il medico
    non ha cliccato) segue la regola stretta della Stampa Infermeria: dopo il rinvio della pagina, al più
    **due passi**, presi solo dal meta refresh e dai `src` di frame/iframe/embed/object, e solo se sono un
    documento — la stessa prova della Stampa Infermeria, `infDocumento`: il **percorso** (`INF_PDF`, o `.pdf`),
    della query solo `mimetype=application/pdf`, mai un passo con un `MVPG` — e non un indirizzo che scrive o esce — mai un link, un
    modulo, un `window.open`, il testo di uno script, la replica del visualizzatore: al più **3 GET**,
    contate tutte nel tetto.
13. **Un paziente alla volta**: per ordinare devi essere sulla sua pagina, e ogni dato salvato
    (valori, referti, registro, code di conferma) è legato al suo episodio — letto sotto un altro
    episodio semplicemente non esiste. **Una lettura che il medico non ha cliccato** («Aggiorna da
    solo», regola 15) gira in una scheda che può mostrare un ALTRO paziente: la sua identità non viene
    mai dalla pagina di quella scheda (né il nome, né la chiave della scheda clinica), ma dal **lavoro**
    — l'episodio per cui è stata chiesta e il nome che l'elenco dei pazienti (la lista dell'area, la sua
    pagina) dà a quell'episodio. Va solo nella scheda clinica già legata all'episodio, o in quella che
    viene dall'episodio (il codice fiscale della finestra, se no quel nome); si **aggiunge** a una scheda
    salvata dello stesso episodio (o dello stesso codice fiscale con un nome in comune) e **non la
    sostituisce mai**; al minimo dubbio (un altro codice fiscale, un altro nome, una scheda di un altro
    episodio) niente si scrive, la finestra non risulta letta, l'errore va nel registro degli errori e
    quel paziente esce dalle letture da sé per il turno.
14. **Dove finisce il contenuto clinico, detto con precisione.** Dei pazienti *conosciuti*
    restano solo nome, episodio, indirizzo della pagina e colore del triage, al massimo 60 e per 24 ore, con
    **⋯ → Dimentica i dati…** per cancellare tutto. I fogli che la scheda di un ordine ha letto
    sulla pagina del paziente (`stampeFresche.v1`: numeri, indirizzi della pagina, nomi di esami, per
    episodio — perché «Ristampa» veda la richiesta nuova senza ricaricare) se ne vanno col login, con
    «Dimentica i dati…» e dopo 12 ore. **Da fare** sta nel `localStorage`
    (`dafare.v1`) per episodio: la cosa da fare («tropo») e l'ora se c'è, mai un nome; al massimo 15
    voci aperte a paziente, scadono 12 ore dopo l'ora fissata (24 dall'ultima modifica senza ora, 5
    minuti dopo la spunta), la pagina di login non le tocca (sopravvivono a una
    sessione scaduta, come il posto nella stanza), **Dimentica i dati…** le toglie, e non vanno da
    nessuna parte: non c'è una richiesta, né una notifica fuori dal pannello. Ma valori e testi dei referti letti in un turno stanno nel
    `sessionStorage` della scheda: **Chrome lo tiene anche su disco**, nel profilo, per poter
    ripristinare le schede — muore chiudendo la scheda, non prima. I PDF salvati stanno nella
    memoria dell'estensione (su disco), scadono dopo 24 ore, massimo 200, e si azzerano al
    riavvio del browser (fra la chiusura e la prossima apertura restano su disco). Le **schede cliniche** (tabella multi-prelievo, testi dei referti letti)
    stanno nella memoria dell'estensione, quindi **su disco**: un turno dura dodici ore e non si
    può perdere tutto chiudendo il browser. Scadono da sole **24 ore** dopo l'ultima lettura, al
    massimo 200 pazienti. La pagina di login cancella il resto — ma il `sessionStorage` è
    **per scheda**: pulisce la scheda in cui è comparso il login, non le altre schede aperte.
    **⋯ → Dimentica i dati…** toglie tutto questo in una volta, in tutte le schede aperte.
    Su un PC condiviso: usa un profilo Chrome tuo e chiudi il browser a fine turno.
    **Sul PC dell'infermeria (la Stampa Infermeria, 3.99.3)** la Tabella esami non scrive **niente** nel sito del
    gestionale (né `localStorage` né `sessionStorage`): i valori letti, il testo dei referti, il Registro e i **PDF
    dei referti** letti con «⭳ Carica i referti» stanno in memoria nella pagina e, per ritrovarli quando il
    gestionale ricarica, nello **`storage.session` del service worker** (che le pagine del gestionale non
    leggono: in questa build non è aperto a loro; muore con Chrome) — **per episodio e per chi è nel gestionale**
    (un'impronta del nome della testata, `infermeria-sw.js`): un altro utente sullo stesso PC non riceve niente di
    quello che ha letto un altro, rilegge col suo accesso; senza sapere chi è, niente si tiene. Al più 30 episodi
    e 30 referti (24 ore), e **al più 4,5 MB in tutto** (1,5 i valori, 3 i referti; un episodio al più 1 MB, un referto
    3 MB) sui 10 MB di `storage.session`: il resto è dello stato della stazione, che stampa. Il posto si fa **prima** di
    scrivere (i più vecchi per primi), e una scrittura rifiutata dalla memoria piena toglie quello che la Tabella tiene e
    riprova una volta; lo stato della stazione che non si scrive fa lo stesso (`staSess`) e, se nemmeno così, lo dice
    (mai in silenzio). Mai nello specchio del tabellone, mai nella scheda clinica dell'archivio, mai in
    `storage.local`. La **mappa condivisa** sta in memoria e in `storage.session`. Le **20:30** (si toglie
    da sola) e **«Disinstalla»** dal telefono tolgono tutto: le chiavi della Tabella da ogni scheda aperta del
    gestionale (`disPagine`, prima di svuotare) e, se nessuna è aperta ma una si carica prima che
    l'estensione se ne vada, da quella, prima di ogni altra cosa (`bootInfermeria`, `infermeria.tolta`); poi
    `storage.local` (i referti salvati), `storage.session` (la mappa), la cassa, l'IndexedDB e la Cache Storage
    dell'estensione; nel sito del gestionale anche una Cache Storage col nostro nome (oggi nessuna). Niente di
    quello che questa build ha letto resta dopo che se n'è andata — tranne quello che Chrome tiene da sé di
    una scheda chiusa (il `sessionStorage` per ripristinarla: muore col ripristino rifiutato o la sessione).
15. **Niente parte a tempo — tranne «Aggiorna da solo» per i pazienti del medico, col suo tetto —,
    nessuna pagina senza il medico, e niente si inventa.** La pagina di un
    paziente si apre col gesto del medico — un clic sul PC, un tocco sul telefono (la scheda dietro
    del Ponte: «un tocco è un clic») — o, col **⟳** del tabellone, per chi ha aperto in questo turno;
    mai a tempo, mai per chi non ha aperto. Aperto il paziente, quello che la pagina mostra e il
    pannello non ha ancora si legge da sé (Esiti: «si carica da solo»): i valori quando la firma del
    laboratorio cambia, o con **⭳ Carica i valori** che li prende tutti, uno alla volta, insieme
    allo storico del portale aperto in sottofondo dal link della pagina — e quello che ha già
    fallito da solo si ritenta una volta sola, dopo 2 minuti, poi solo a richiesta. **Un PDF si salva** con
    l'apertura del paziente, un tocco sul referto, **↻ Rileggi** o **⭳ Carica i valori** negli
    Esiti, o una lettura di «Aggiorna da solo» per un suo paziente (qui sotto) (mai il laboratorio; mai col ⟳ del tabellone), due alla volta al massimo con una pausa a caso prima di ognuno (gli
    altri in fila, e ↻ dice a che punto è), dal link del gestionale o dal portale
    come sempre, col controllo d'identità della regola 18; il testo dei PDF già
    salvati si legge invece sempre, dalla copia su questo computer, senza chiedere niente. E la tabella
    multi-prelievo viene **letta dalla pagina che hai davanti**, non chiesta all'API che la
    riempie — una chiamata diretta a quel servizio arriverebbe senza l'`Origin` della sua app,
    cioè come una cosa diversa da te che clicchi, e non è quello che questo programma fa. Il **diario delle
    icone degli esami** non legge niente: annota il DOM delle pagine che hai già aperto tu.
    **L'eccezione, decisa dal medico (dicembre 2026): «Aggiorna da solo · i miei pazienti»** (⋯ → Nel
    gestionale; **spento** di norma). Lo stato degli esami di **tutti** si raccoglie sempre e solo gratis: dal
    DOM di ogni lista dell'area che il medico carica — o che legge (c), qui sotto: una richiesta per tutti — (le icone di ogni riga, legate al paziente per numero —
    l'episodio del link della riga uguale al `PSO_ID` di ogni sua icona, un assistito solo; se no la riga si
    salta, mai per nome) e da ogni pagina del paziente letta da chiunque (lui, il telefono, ↻ Rileggi). Acceso,
    e solo per **i suoi pazienti** — quelli che nella colonna Medico della lista, o nell'ultima presa in carico
    della loro pagina (la più recente delle due), portano esattamente (maiuscole e spazi a parte) il nome che
    il programma sa di lui **per il codice con cui è entrato**: imparato dalla sua «Presa in carico» cliccata
    in quella scheda (la pagina dopo, con una presa in carico nuova in cima), o scelto da lui nel menu;
    nessun nome, o un altro utente nel gestionale, e non parte niente —, il service worker chiede a una
    scheda viva del gestionale una **GET** alla volta (`fetchDoc`/`fetchPdf`, col cancello del motore e
    l'origine), solo su indirizzi che il gestionale ha dato e nella loro forma:
    (a) una **finestra Risultati a metà** (un analita senza valore o «parziale»): di nuovo 6 minuti dopo, poi
    ogni 8; basta quando è completa, quando arriva il referto del laboratorio, dopo due letture uguali o dopo
    45 minuti; (b) un **arrivo** (in attesa → risultati, un referto o un'immagine nuova, una richiesta nuova
    già pronta): la sua pagina (se nessuno l'ha letta dopo l'arrivo), poi solo le finestre Risultati che
    nessuno ha letto e che nessuna lettura riuscita con quella firma del laboratorio copre, poi i referti nuovi
    non di laboratorio, una volta ciascuno (identità della regola 18: di un altro paziente, non tenuto; nel
    portale: si lascia all'apertura — mai la scheda del portale da sé); (c) la **lista dell'area**, la stessa
    che la sua scheda ha caricato (solo `menuPso.do?MVPG=PsoPazientiAmbulatorio`, niente filtri), quando un
    suo esame in attesa dovrebbe essere pronto secondo i tempi veri (`tempi.v1`: gli ultimi 40 per tipo; finché
    sono meno di 8, POC 15, laboratorio 40, ECG/consulenza 10, immagini 60 minuti) e nessuna lista si è
    caricata da 5 minuti (il medico: «ogni 5 o 10 minuti»); un esame che aspetta da più del suo tempo
    atteso più un'ora (una lastra in ritardo, una richiesta annullata) non fa più rileggere niente — la riga
    sotto il paziente dice «non più seguito», e ↻ Rileggi resta; se la testata dice un'altra area, niente si
    scrive e la lista da sé si ferma.
    Rileggerla non cambia l'area (si cambia solo da PsoPsoImposta, regola 23) e passa dagli stessi cancelli di
    ogni lettura (regola 19). **Il tetto**: una richiesta automatica al minuto (più 0–15 secondi a caso), al più
    30 l'ora — **ogni GET** conta, anche i passi di un referto (al più 3, regola 12) —, una alla volta, anche
    fra le schede (un segno nella memoria del PC), e ogni lettura ha 75 secondi in tutto: allo scadere la GET in
    volo si interrompe e niente altro parte, prima che il service worker (90 secondi) la dia per persa; in
    quest'ordine: (a), (b), (c). **Mai** con un ordine al lavoro o in coda, un
    carrello aperto, il medico che scrive, una scheda del gestionale che si carica, la scheda dietro del
    telefono al lavoro, il PC in pausa per un altro utente, dopo 20 minuti senza un suo gesto nel gestionale;
    **una risposta che non è la pagina attesa** — la pagina d'accesso, un «Denied», un rinvio fuori
    dall'ospedale (o la rete che non arriva), HTTP 401/403 — lo ferma tutto finché il medico non carica lui
    una pagina normale del gestionale (con la testata «connesso come»: una finestra Risultati aperta a parte,
    la pagina della dimissione, un «Denied» non dicono chi è connesso e non cambiano niente). Non riuscita:
    quel paziente aspetta 5, 10, 20, 40 minuti; tre di fila, tutto fermo 15 minuti; una finestra Risultati
    (o un referto) che non si lascia leggere 2 volte esce dal giro, «solo a mano», e il paziente torna a
    leggersi come gli altri; la pagina di un altro episodio, o una lettura di identità dubbia (regola 13),
    toglie quel paziente per il turno e va nel registro degli errori. **↻ Rileggi** legge sempre, subito, fuori dal tetto. Ogni
    lettura, da qualunque parte, lascia lo stesso segno («letta alle»: la pagina, la finestra Risultati, la
    firma del laboratorio, il PDF salvato): niente si legge due volte, e aprire un suo paziente dopo un arrivo
    già letto non chiede niente al gestionale. Per gli altri pazienti niente parte a tempo, come sempre.
    **L'annuncio al registro dei PC** (`registro-sw.js`; un POST piccolo al ripetitore, mai al gestionale, mai un
    paziente) parte prima di tutto dall'uso: sul PC del medico **solo** da lì (una pagina del gestionale che si carica,
    la pagina iPhone aperta), sulla Stampa Infermeria da un foglio stampato, dalla Tabella che legge un paziente, da un
    giro della mappa condivisa, dalla sua pagina aperta, dall'avvio di Chrome — al più uno ogni 30 minuti, più uno
    subito quando cambia quello che dice. (3.99.5) **In più, solo sulla stazione, un segno di vita a tempo**: al più uno
    ogni 12 ore, dalla sveglia dell'aggiornamento che c'è già, se in mezzo la stazione non si è annunciata — se no una
    postazione accesa e poco usata spariva da Dispositivi dopo 7 giorni. Uno non riuscito non conta come fatto: si
    riprova al gesto dopo (sulla stazione anche alla sveglia), non prima di 5 minuti.
    **La Stampa Infermeria (3.99.3)** legge da sé una cosa sola: aprendo un paziente (con la Tabella accesa
    dalla pagina della stazione), i **valori dalle finestre Risultati** di quella pagina, con la regola di
    sempre (serveLab, letturaApertura: mai letti, la firma cambiata, a metà da più di 30 minuti; una volta per
    pagina), una GET ciascuna, **sotto il login di chi è nel gestionale**. I **referti** mai da soli: solo
    quando l'infermiera preme **«⭳ Carica i referti»** su quel paziente, e solo quelli non ancora salvati su
    quel PC. Niente «Aggiorna da solo», niente lista smart, niente lettura dietro, niente portale, niente a
    tempo. Sulla **pagina della stazione** la mappa condivisa arriva dal PC del medico (lui chiede, la stazione
    risponde, regola 21); la pagina non chiede niente al gestionale.
    **Una pagina in sola lettura, sulla build del medico (3.99.3, corretta).** Due cose separate.
    *Quali schede:* quando il gestionale mostra il paziente in sola lettura i pulsanti «Richieste
    Laboratorio/Radiologia» **ci sono, spenti** (`class="myButtonDisable" disabled href="#"`, grigi; così anche «Apri
    Terapia», «Apri Diario Clinico», «Apri Dimissione»; le caselle readonly) — un login che non può, o un paziente di
    un'altra area, **anche al medico**. Un pulsante conta solo acceso (`pulsanteAcceso`, `patientModel`: lo stesso
    giudizio per gli ordini — `avviaLavoro` dice «le Richieste sono spente» — e per la Tabella). Assenti o spenti, e la
    pagina **certa** (il modulo `AmbulatorioPSO`, `MVPG=PsoEpisodioClinicoAmbulatorio`, col suo episodio; l'indirizzo
    che non ne dice un altro; nessun altro episodio nella pagina: `paginaPaziente`), la Tabella esami c'è con **la sola
    scheda «Esami»** (Richieste e Farmaci non potrebbero funzionare), e all'apertura legge i valori dalle finestre
    Risultati (i referti solo da un clic). *Chi legge* lo dice la testata, non i pulsanti (`chiQuiSw` in
    `stazione-sw.js`, chiesto all'avvio della pagina): il nome «connesso come …» confrontato con l'**operatore
    dell'iPhone associato** (chi era nel gestionale quando l'ha associato o riconfermato: lo stesso segnale che mette
    l'iPhone in pausa), o — senza iPhone — con chi ha acceso la **mappa condivisa** (`mappaOp`). Il medico: la pagina
    legge come una sua (portale, archivio, telefono, come nella 3.99.2), solo senza le schede che non vanno. Un altro —
    **o non si sa** (mai un iPhone associato né una mappa accesa, nessun nome nella testata, nessuna risposta) —:
    quello che legge **resta in quella scheda** (`soloQui`): niente portale in sottofondo, niente nell'archivio del PC,
    niente copie dei referti salvate, niente per il telefono né per «Aggiorna da solo», le copie che il medico ha già
    salvato non si mostrano, e **nessun segno nello stato del medico**: né la firma del laboratorio letta né «letti
    alle» (`autoCarica.v1`), né le riprove (`autoFalliti.v1`), né «visto» sui referti — stanno nella scheda
    (sessionStorage), così il medico, aprendo poi lo stesso paziente, legge da sé come sempre; nel registro degli
    errori niente episodio né referto. Il Registro dice sempre perché: «Tabella esami: montata — pagina coi pulsanti
    delle richieste spenti (sola lettura): solo Esami · il medico nel gestionale (iPhone): letture come sempre · pagina
    «MVPG» · …» (o «nel gestionale non c'è il medico di questo PC / non so se…: letto solo per questa scheda»), o «non
    la metto: …» col nome della pagina e il pezzo che manca.
16. **I fogli di dimissione sono modelli, non cartelle**: sono l'unica cosa che sopravvive alla
    pulizia del logout, proprio perché non contengono il paziente. Per questo l'editor offre
    **⧉ Copia senza salvare** — chi vuole un foglio su misura non è mai costretto a salvarlo — e
    un salvataggio rifiutato dal browser (memoria piena o bloccata) viene **detto**, mai spacciato
    per riuscito.
17. **La stampa automatica fa una cosa sola, e lo dice.** L'unico permesso in più è
    `nativeMessaging`: parlare con **un** programma di questo PC, `it.psassist.stampa`, che
    l'utente ha installato lui (una chiave in HKCU, niente amministratore) e che accetta solo
    questa estensione. A lui va **solo** il PDF che una scheda del gestionale ha preso coi
    controlli di sempre (o un modulo di consenso, dall'estensione), e il nome della stampante
    scelta per quel tipo di foglio; lo porta il service worker, mai la pagina. L'aiutante
    ripete i controlli (è un PDF? non è enorme? quella stampante esiste, ed è accesa?), stampa con
    SumatraPDF, guarda la coda di Windows, cancella il file temporaneo e risponde: non usa la
    rete, non esegue altro, e nel suo registro scrive cosa e dove, mai il contenuto. Chrome lo
    avvia per ogni foglio e lo chiude subito: in Windows non resta acceso niente. L'aiutante
    accetta solo l'ID fisso di PS Assist (la `"key"` del manifest), scritto in `installa.ps1`.
    **Una volta sola, e un motore solo**: ogni stampa automatica è un ordine tenuto dal service
    worker in `storage.session` — in un ordine in sottofondo la stampa dopo la conferma provata è
    un suo passo; una stampa chiesta dalla scheda del medico (dopo una conferma, «Ristampa», un
    consenso) è un ordine che fa solo quello, e la stessa domanda arrivata due volte è una stampa
    sola. Ogni foglio ha il suo esito
    (`attesa`, `mandato`, `stampato`, `fallito`, `sconosciuto`), scritto **prima** di mandarlo — le
    copie dell'etichetta anagrafica, in un lavoro solo, lo hanno insieme, con `copie: N` —; un
    foglio che era in volo quando il service worker è ripartito è «sconosciuto», mai rimandato. La
    scheda dell'ordine dà solo i PDF — per una stampa dalla scheda del medico è una scheda che il
    service worker apre dietro sulla pagina del paziente (un indirizzo da leggere, mai un modulo,
    letto dalla pagina e non costruito), senza pannello; i consensi sono file dell'estensione:
    se si ricarica o si chiude, o col ⏹, i fogli che restano non
    partono («Stampa interrotta», con Ristampa). **Tre esiti, detti per quello che sono**:
    «stampato» solo se Windows l'ha fatto uscire dalla coda, «mandato» (in ambra) se è ancora lì;
    **«sconosciuto»** — nessuna risposta, tempo scaduto (l'aiutante ha 35 secondi, l'estensione
    ne aspetta 90: i tempi sono annidati, e l'estensione non smette mai di aspettare prima che
    l'aiutante abbia finito), SumatraPDF fermato, la stampante fermata in errore mentre stampava
    — non riparte **mai** da solo: si dice, con
    «Ristampa». Solo un no detto prima di stampare (non installato, stampante sparita, spenta o
    offline, PDF non valido, SumatraPDF che rifiuta) rimanda **quel** foglio al dialogo di
    sempre, col motivo scritto; e mai da solo per un ordine dal telefono, che aspetta un tocco al
    PC. Le parole le scrive una funzione sola nel service worker (`ordPubblico`, a ogni
    scrittura dell'ordine): la striscia del PC e il telefono dicono le stesse, salvo dove il
    telefono ha la sua (`tel`: «Confermata · etichette al PC», non «Etichette NON stampate · tocca Stampa»). Non
    configurata (senza aiutante o senza le due stampanti), o col preferito, il percorso è quello di prima, identico.
18. **Il testo di un referto si mostra solo se è di questo paziente.** Ogni testo letto da un PDF
    passa da `identitaReferto`: il codice fiscale scritto nel PDF contro quello del paziente (il
    riquadro della scheda, o l'impronta di quello dei prelievi), o — senza codice — nome **e**
    data di nascita. Se non torna: «Referto di un altro paziente: non mostrato», niente
    anteprima, niente copia, niente scheda clinica, e la copia salvata del PDF si cancella. Se il
    PDF non porta un'intestazione da confrontare si mostra, con **«intestazione non
    verificata»**. Il controllo si rifà a ogni disegno (il codice fiscale può arrivare dopo il
    testo). Nella scheda del portale aperta per un referto non si tiene il primo PDF che passa:
    si raccolgono quelli che la pagina mostra e si tiene quello di questo paziente (e, a parità,
    dell'esame chiesto); se sono tutti di un altro, nessuno.
19. **Mentre un motore manda esami, nient'altro tocca il gestionale.** La richiesta «corrente»
    sta nella **sessione** del gestionale, una per tutte le schede: una pagina del modulo
    richieste aperta a metà ordine (la lista smart riletta dietro, le etichette di un altro
    ordine, un referto, una lettura dal telefono) la cambia sotto il motore, e l'inserimento
    dopo risponde «ORA-20965: AMB_RICHIESTA: Progressivo richiesta …-1 già utilizzato» col
    carrello vuoto (3.70.0: a metà degli esami POC; al primo esame del secondo erogatore è
    invece la richiesta con due erogatori, che il pannello non fa più — vedi «Una richiesta per
    erogatore di laboratorio»). Quindi: ogni lettura dell'estensione (`fetchDoc`, `fetchPdf`)
    aspetta finché un motore lavora in un'**altra** pagina — un ordine in sottofondo che il
    service worker dice partito o in corsa, o il motore di una scheda (un giro della scheda del
    medico, la sua conferma nella cornice, il giro della scheda dell'ordine). **Il motore è uno
    solo in tutto il browser, e lo tiene il service worker**: chi parte lo chiede (`motore` in
    `storage.session`: quale scheda, da quando), lo rinnova ogni 4 secondi finché lavora e lo
    molla alla fine; non rinnovato scade in 15 secondi, e una pagina che se ne va con un giro da
    riprendere non lo molla — lo riprende la stessa scheda. Chi lo chiede mentre lo tiene un
    altro aspetta **prima di partire**, mai a metà; un ordine nuovo, dal PC o dal telefono, va
    in coda. (Col bookmarklet, senza service worker, lo dice il battito `motore.v1` in
    localStorage.) Un ordine «muto» — «Ordine fermo · ⏹ la chiude» — tiene la coda ma non le
    letture. La lista smart non si rilegge (riprova al giro dopo) — e nemmeno con un carrello aperto in
    una scheda, dove il medico ordina a mano —, e lo stesso vale **prima di ogni salto** fra le sue
    schede (`smartAvanti`): un ordine partito o in coda, un motore chiesto, un carrello aperto
    intanto, e si ferma lì con quello che ha letto — mai «intera», nessuno dimesso da una lettura a
    metà. Un motore che parte mentre lei legge la aspetta, al più 30 secondi dalla sua partenza (`SOTTO_MAX`, la sua vita vera); se la sua scheda si chiude, l'ordine in attesa parte subito. Con un
    carrello aperto non si apre nemmeno la pagina di un paziente da leggere dietro (il telefono, il ⟳ del
    tabellone, prima di ognuno): il telefono dice «c'è un carrello aperto sul PC», il ⟳ si ferma lì; le schede
    di sottofondo (referto, storico, telefono) si aprono dopo, e così la scheda che dà i PDF di
    una stampa chiesta dalla scheda del medico; i PDF di una stampa aspettano la fine del motore
    (al più 4 minuti), e il motore dopo aspetta che quei PDF siano presi. Le etichette non vanno a
    una scheda mentre lei stessa manda esami. Le domande del service worker alle schede (ci sei?
    le etichette, il ⏹) non tengono ferma la fila degli ordini: una scheda bloccata non ferma
    gli altri. Un ordine finito resta in memoria quanto serve a chi lo guarda: andato bene, i
    due minuti della striscia; se no mezz'ora. **Un ordine, un
    motore**: il piano lo riceve una scheda sola (`consegnata`), e la scheda vuota che si
    sostituisce dopo 6 secondi è solo quella che il piano non l'ha mai avuto, chiusa prima che
    nasca la nuova. Un «ORA-» nella risposta a un inserimento ferma **subito** quella richiesta,
    senza riletture né altri invii lì dentro. Il cancello copre solo le nostre letture: la
    sessione può perdere il carrello anche per altro (3.71.1 e 3.73.0, ordini di soli esami POC:
    l'«ORA-» a metà, il carrello riletto vuoto) — le pagine del gestionale si ricaricano da sole
    prendendo il fuoco, e il medico intanto clicca. Così una richiesta **nata nel giro** (dalla
    pagina del paziente) si lascia com'è — mai confermata, nessun promemoria — e il giro si rifà
    **da capo una volta**: dopo 2 secondi, «Crea» di nuovo, tutti gli esami di quella richiesta;
    il Registro e la traccia lo dicono, e la riuscita va nel registro degli errori con la traccia
    di tutte e due. Un secondo «ORA-» (o uno in un giro partito dal carrello, o ripreso) è
    l'errore di sempre: la striscia dice «Il gestionale ha risposto: …» (l'esame in volo resta
    «da controllare»), e l'errore va nel registro con la traccia. Prova: `test/ext-sessione.mjs`,
    e `opts.carrelloPerso` di `test/gestionale-vero.mjs`.
20. **Una terapia dal telefono: un «Conferma», una volta, e visto.** È l'unica Conferma che il
    programma preme nella pagina Terapia, perché il medico l'ha scelto: il suo tocco su
    «Conferma per …» dopo il riepilogo. Prima del clic: la pagina aperta col pulsante del
    paziente (o, nella scheda tenuta dalla ricerca, riletta col suo pulsante «Prescrizione» subito
    prima: mai una pagina di prima), l'episodio (indirizzo e modulo), il nome e la tabella — se no «Errore grave» —; la
    voce della tendina con la stessa scritta, una sola; ogni campo riletto (quello non scritto
    com'era, le note e l'ora sempre vuote); nessuna terapia con quel farmaco confermata dopo la
    lettura del telefono; nessun ordine al lavoro; la Terapia di quel paziente non toccata in una
    scheda del medico. Il service worker annota «inviato» (col numero della richiesta, in
    `storage.session`) **prima** di dire alla scheda di cliccare: dopo, la pagina che torna — o
    che si ricarica, o un service worker ripartito — si guarda e basta, e una Conferma che non si
    vede è «Incerto: controlla sul PC», mai rifatta. Prova: `test/ext-terapia.mjs`. **«Farmaci»** nella
    Tabella esami del PC (3.96.6) è lo stesso tocco e la stessa strada (`ponteTerapiaDalPc` → `ponteRisposta`),
    con un controllo in più: solo per l'episodio della pagina da cui parte, e solo se è certo. Prova:
    `test/nodo/tabella-farmaci.mjs`.
21. **La stazione di stampa: fogli in un verso, esiti nell'altro; mai altrove da soli, mai due
    volte.** Dove stampa un ordine si decide quando nasce (`dest` e, con più stazioni, QUALE:
    `destSta`, in `stampaDove` di `bg.js`) e non cambia: un ordine per la stazione che non la trova
    dice «Infermeria non risponde» (o «non è più collegata»), non stampa qui né in un'altra stazione.
    Il numero della stazione viaggia con ogni foglio fino a `stazioneStampa(…, id)`; perso per strada
    (la Ristampa che passa dalla scheda, un riavvio), il foglio non va da nessuna parte: mai la
    stazione scelta adesso al posto di quella dell'ordine. Prova: `test/nodo/stazioni.mjs`.
    **La scelta del medico la decide una funzione sola**, `PsaArchivio.staDecidi` (`archivio.js`): quale
    stazione vale ancora (non scollegata, non oltre `fino`), il ripiego su questo PC, i nomi (l'alias, le
    tre cifre), chi risponde, «col dialogo», l'avviso «si è tolta». `stampaDove` la segue; il service
    worker la pubblica — `stampa.scelta` in `storage.session` per la stampantina, il bottone dell'ordine e
    `70-stampa.js`; il `stampa` del catalogo per il telefono, che tiene solo la sua ultima scelta per PC e
    la cerca nell'elenco del PC. Nessuna pagina la rifà. Prova: `test/nodo/stampa-dove.mjs` (le stesse
    parole e destinazioni della 3.93.0, situazione per situazione). Il motore è lo stesso (`ordStampaFogli`: il foglio «invio» scritto prima di partire, il
    PDF preso dalla pagina coi controlli di sempre); al posto dell'aiutante c'è `stazioneStampa`
    (`stazione-sw.js`): il PDF va a pezzi cifrati alla stazione, che lo stampa col suo aiutante
    solo all'ultimo pezzo, una volta per numero (`rq`, annotato prima di stampare: rimandato,
    risponde com'è andata; dopo un riavvio a metà, «sconosciuto»), e dice il suo esito. Nessun
    pezzo arrivato: «non risponde» (non stampato); l'ultimo arrivato e la risposta no: si chiede
    l'esito su una sessione nuova, e se non si sa, «forse stampato». Un foglio che la stazione non
    ha stampato non va mai da solo all'aiutante di qui né al dialogo (`ordConsegnaStampa` lo
    salta): aspetta **Stampa qui**, un tocco. Dal canale della stazione il PC accetta solo le
    risposte alle sue domande, i saluti e la revoca: un comando, un evento, una risposta a una
    domanda mai fatta si scartano. La chiave nasce fra il PC e la stazione (ECDH): il telefono
    che passa il QR non la conosce. Sulla stazione, del foglio resta solo il numero e com'è andata
    (e, per la sua pagina, l'ora, il tipo, le pagine). Prova: `test/ext-stazione.mjs`.
    **La mappa condivisa (3.99.3): il verso non cambia.** Solo per una stazione per cui il medico ha acceso
    **«Mappa condivisa»** (le sue Impostazioni, spenta di default), il PC del medico le manda la mappa (cmd
    `mappa`, sul canale della stazione) quando cambia e ogni ~20 secondi (5 con la pagina della stazione aperta)
    finché la stazione c'è; la **risposta** della stazione porta i suoi spostamenti in coda `{aid, ep, dove,
    base, eta}` (al più 5; `eta`: da quanti ms, misurato dalla stazione); il PC li fa nella scheda del gestionale (`ponteAzione` di 75-ponte.js, **solo `posto`**: dalla
    stazione nient'altro si accetta), una volta per numero — in un registro **suo** (`stazione.mappa.aid` in
    `storage.session`, al più 300 numeri, 12 ore; mai quello del telefono) —, coi controlli su quello che la
    stazione aveva visto (`base`): il primo vince, un secondo in conflitto (un'altra stazione, il medico sul PC) è
    rifiutato col perché; l'esito torna col giro dopo («Non applicata: <motivo>»), e un giro subito parte solo per
    un esito nuovo (uno spostamento già visto, rimandato, non fa girare niente). Prima di **ogni** spostamento si
    ricontrolla tutto: la mappa ancora accesa per quella stazione, non scollegata, prima della sua ora, il PC non in
    sola lettura né in pausa, lo spostamento fatto da **non più di 2 minuti** (`eta`; senza, rifiutato); e al più **5
    spostamenti ogni 20 secondi** per stazione (gli altri rifiutati, non in coda). Fatto, il PC del medico lo scrive nel
    Registro come «Infermeria <nome della stazione> · posto di …» (mai «iPhone») e lo mostra sulla striscia per un po'. La stazione non manda mai un comando. **La pausa** vale anche senza iPhone: la mappa si accende per chi è
    nel gestionale in quel momento (la testata delle sue pagine), e con un altro nome nella testata (o nessuno da
    un'ora) il PC smette di mandarla e di fare spostamenti finché non torna lui. Il PC smette (e una volta dice alla
    stazione di toglierla — assente in quel momento, al contatto dopo: lo ricorda su disco, `mappaSu` nella coppia,
    anche se il service worker riparte) quando il medico la spegne o in pausa; non manda più a una stazione scollegata,
    dimenticata, disinstallata o arrivata all'ora in cui si toglie (`fino`). Nella mappa solo chi è adesso nella
    lista del PS (né episodi precedenti, né chi non si vede da 12 ore) e chi è al triage sulla mappa. Sulla stazione la mappa sta in memoria e in `storage.session`; «Scollega»,
    la revoca, le 20:30 e «Disinstalla» la tolgono. Vecchia di un minuto: «non aggiornata dalle HH:MM», niente
    trascinamento. **La stazione non si fida di una mappa vecchia:** senza una nuova da 2 minuti toglie i nomi dallo
    schermo e da `storage.session` (resta l'ora dell'ultima) e mostra «Mappa non aggiornata» finché non ne arriva una
    (`stzMappaControlla`, anche con una sveglia di Chrome); uno spostamento in coda che il PC non ha fatto in 2 minuti si
    toglie e l'infermiera lo legge: «Spostamento non fatto: il PC del medico non rispondeva». Prova:
    `test/nodo/mappa-condivisa.mjs`, `test/nodo/infermeria-quota.mjs`.
22. **«Accetta in ambulatorio» dal telefono: la freccia della lista del triage, una volta, e vista.**
    Cambia lo stato del paziente nel gestionale (il medico lo prende in carico): parte solo dal
    secondo tocco col nome, e solo dalla pagina del gestionale. La scheda di sottofondo apre la
    lista del triage (il link della pagina, o la stessa pagina del menu: mai un parametro in più) e
    cerca la riga del paziente — per episodio quando il PC lo conosce, se no per la stessa chiave
    (nome e ora d'arrivo) che il telefono porta e che usa la mappa; una sola —:
    il nome della riga dev'essere il suo, e la freccia (`a[name="AccettaAMBU"]`,
    `MVPG=PsoEpisodioTriageToAmbulatorio`) quella della sua riga, dello stesso episodio e, se il PC
    conosce le aree di Imposta, della risorsa dell'area in testa. Un nome o un episodio che non
    tornano: **«Errore grave»**, nel Registro degli errori senza nomi («accetta telefono»), e niente
    si clicca; ogni altro dubbio, o un ordine al lavoro (la stessa sessione del server), lo stesso:
    niente. L'indirizzo della freccia non si costruisce e non si chiede mai: lo **clicca** la scheda,
    come il medico (è una GET che accetta: una seconda la rifarebbe). Il service worker annota
    «inviato» (col numero della richiesta, `ponte.accetta.rq` in `storage.session`) **prima** del
    clic; dopo, le pagine si guardano e basta — la pagina di passaggio e PsoEpisodio vanno da sole
    (nella registrazione, dal pulsante della pagina del triage, che apre lo stesso indirizzo senza
    la risorsa — una registrazione della freccia non c'è ancora: PsoEpisodioTriageToAmbulatorio →
    PsoEpisodio → la pagina in ambulatorio); «In ambulatorio» solo con la pagina del paziente col modulo dell'ambulatorio, di
    quell'episodio e quel nome, o con la lista dell'ambulatorio che lo mostra; ogni altra cosa è
    «Incerto: controlla sul PC», e lo stesso numero rimandato ha la stessa risposta, mai un secondo
    clic. Prima del clic soltanto, una scheda che il browser lascia scarica si riapre sulla lista,
    una volta (è una lettura). Prova: `test/ext-accetta.mjs`.
23. **«Passa il PC all'area …» dal telefono: il clic del medico sulla lista smart, una volta.** L'area è
    della sessione del gestionale: cambiarla cambia quello che vedono tutte le schede (e una pagina di
    un paziente di un'altra area arriva senza le Richieste). Per questo non la cambia mai una lettura
    — quella dietro della lista dell'area (`ponteListaQui`) legge solo l'area che il gestionale ha già,
    e si ferma se la testata dice un'altra —, ma solo il tocco del medico sul bottone del telefono, e
    solo nella sua scheda del gestionale davanti (mai una di sottofondo): lo stesso giro di un clic
    sulla riga della lista smart (`apriArea`/`areaVaiQui`: un'opzione sola, riconosciuta dal nome; al
    più due «Conferma»; 45 secondi). Mai con un ordine al lavoro o in coda, un carrello aperto, la smart
    che si rilegge, una lettura dietro del telefono, un passaggio d'area già in corso, o qualcosa di
    scritto e non salvato nella pagina; mai sul PC di sola lettura. Un tocco, un numero (`rq`,
    `ponte.area.rq`), annotato «inviato» **prima** di darlo alla scheda: rimandato ha la stessa
    risposta, dopo un riavvio a metà è «incerto», mai un secondo passaggio. Il passaggio lo dicono il
    telefono, il pannello dove si atterra e il registro del ponte; indietro non si torna da soli.
    Lo stesso tocco sotto «Sul PC è aperta l'area …» della Terapia (3.98.4, `terapia: true`): lo stesso giro e gli
    stessi controlli, anche se la pagina del paziente il PC ce l'ha; poi niente si rimanda da sé.
    Prova: `test/ext-area-tel.mjs`, `test/nodo/terapia-area.mjs`.

> **Postazione condivisa**: `localStorage` e la memoria dell'estensione sono legati al **profilo
> Chrome**, non al login dell'ospedale. Usa l'estensione in un profilo tuo. Se il profilo è
> davvero condiviso, non usare **↻ Rileggi** né **⭳ Carica i valori**, né aprire i referti (i PDF resterebbero su disco fino a 24 ore, o al riavvio del browser), e a fine turno **⋯ → Dimentica i dati…**.

---

## Collaudo guidato (prima volta su pazienti reali)

Precondizioni: profilo browser personale (non condiviso), una sola scheda SA4PSO, e per tutta la
prima fase usa **solo** "Crea richiesta e aggiungi" — mai il bottone con conferma.

**In ordine, senza saltare passi:**

1. **Verifica identità.** Apri il paziente in UNA sola scheda. Il pannello deve mostrare nome ed
   episodio identici alla testata SA4PSO. Se l'episodio manca, il pannello si rifiuta da solo:
   non insistere, usa la pagina nativa.
2. **Primo run minimo.** Un solo esame economico e comunque indicato (es. glucosio POC) su un
   paziente che ha già bisogno del prelievo. Quesito reale. **Non toccare il browser** finché non
   atterri sul carrello con la striscia «✓ 1 esame in carrello» (5–20 secondi).
3. **Verifica il nome, non il conteggio.** Sulla pagina esami leggi la riga nel carrello: il
   **nome** deve corrispondere esattamente al chip scelto. (Il motore fa già questo controllo da
   solo prima di ogni invio e si ferma se un codice ha cambiato nome.)
5. **Conferma manuale nativa.** Premi tu Conferma: le etichette compaiono **in anteprima**
   («→ etichettatrice») e si apre il dialogo di stampa — verifica nell'anteprima che il PDF sia
   della **richiesta giusta** e che le etichette riportino il **paziente giusto**, scegli
   l'etichettatrice; chiuso il dialogo arriva la lista, sulla stampante normale. (Esc annulla;
   si rifà dalla sezione "Stampa".) **Con la stampa automatica**, prima di questo passo:
   dalla sezione "Stampa" di un paziente già confermato **ristampa un'etichetta vera** e leggi
   il suo codice a barre col lettore del laboratorio — dritta, intera, leggibile; se no, cambia
   «Etichette più larghe che alte» nelle Stampanti e riprova.
6. **Controllo incrociato in EHR.** Riapri l'episodio: esattamente UNA richiesta nuova, 1 esame,
   quesito/medico/urgenza corretti, nessuna bozza doppia.
7. **Run multiplo con cambio risorsa.** Profilo con POC + Urgenze (es. Base PS + Epatico):
   ripeti i punti 3–5 riga per riga — sono **due** richieste, una per erogatore, e nella
   seconda il passaggio a Urgenze è il «Risorsa» della pagina.
8. **Esercitazione di interruzione.** Lancia un run e premi il quadratino rosso a metà; tocca la
   striscia, leggi il messaggio e controlla il carrello col bottone "Apri il carrello e
   controlla". Regola permanente: **dopo qualsiasi striscia rossa mai rilanciare da capo a occhi
   chiusi** — sei già sul carrello: o si sistema a mano, o **↻ Riprova i mancanti** (solo quelli
   mai partiti, sulla stessa richiesta: la prima volta guarda nel carrello che niente sia
   doppio), e si controllano le bozze sull'episodio.
9. **Radiologia (solo dopo qualche giorno di laboratorio pulito).** Prima apertura nativa di
   "Richieste Radiologia" (apprendimento del catalogo), poi un solo RX torace dal pannello, con
   verifica in radiologia che la richiesta sia arrivata unica e con il quesito giusto.
10. **Auto-conferma (ultima fase, opzionale; laboratorio e radiologia, con gli stessi
    controlli).** È **immediata**: primo uso con 1 esame
    restando davanti allo schermo, e ricontrolla etichette e richiesta appena confermata. Per
    provare il blocco di sicurezza: lascia un esame nel carrello da un tentativo interrotto e
    rilancia — la conferma deve **sospendersi** con il messaggio, non partire.
11. **Regime.** Una scheda per paziente; mai avviare un run e allontanarsi; nella prima settimana,
    a fine turno, scorri le richieste create cercando doppioni o bozze non confermate.

Se un passaggio non torna: il **Registro** (⋯ → Registrazioni, in fondo) elenca ogni azione con l'orario,
inclusi i primi 160 caratteri di qualsiasi pagina inattesa del server e **da quale strada è stato
ottenuto ogni PDF**. Resta scritto anche cambiando pagina (per scheda e per episodio, 2 ore) e il bottone
**⧉ Copia** lo mette negli appunti pronto da incollare — **il quesito diagnostico viene omesso**,
così non escono testi clinici.

---

## Struttura del progetto

```
ps-app/
├── src/core/            ← unica fonte: motore + pannello (zero dipendenze), a frammenti cuciti dalla build (vedi sotto)
├── src/catalog.json     ← catalogo esami verificato (SSG: POC/Urgenze/Centrale/RX · OSG: POC/Centrale)
├── src/dimissioni.json  ← gli otto fogli di dimissione (testi rivisti, nessun dato di paziente)
├── test/fixtures/       ← la tabella dello storico e la pagina Terapia, ricostruite dalla loro forma (dati inventati)
├── extension/           ← estensione MV3 pronta da caricare (content.js è generato)
├── extension/pdfjs/     ← pdf.js 3.11.174 di Mozilla (Apache-2.0), preso tale e quale: legge i referti
├── extension/ponte-*    ← il Ponte verso l'iPhone: la presa nel service worker, la pagina «iPhone»,
│                          la prova della rete; qr.js è il codificatore QR di Project Nayuki (MIT)
├── extension/stazione*  ← la stazione di stampa: stazione-sw.js (service worker: il PC del medico che manda i fogli,
│                          e la stazione che li stampa), stazione.html/.js (la pagina «Stazione di stampa»)
├── extension/tabellone.html ← ⋯ → Tabellone: carica content.js, che lì disegna solo il tabellone (dallo specchio)
├── ponte/               ← il Ponte: README, host.txt (il suo indirizzo, fissato nella build), il
│                          ripetitore Node per test e prove (stessa logica di ../worker/ponte-logica.js);
│                          l'app del telefono sta in ../public/ponte/
├── extension/registra*  ← ⋯ → Registrazioni: registra.js (service worker), registra-pagina.js (nella pagina,
│                          anche sul SISS), registra-pill.js (la pill: regole CSS da COLORS),
│                          registra-db.js (il suo IndexedDB: grezzo, ultimi minuti, zip), registra-esporta.html/.js
│                          (il documento fuori schermo che salva lo zip), registra-anonimo.js (anonimizza e controlla),
│                          registra-sonda.js (nell'eViewer, nel mondo della pagina: canvas, WebSocket, blob — conta e basta)
├── tools/frammenti.mjs  ← l'ordine dei frammenti di src/core/ e leggiCore() (il sorgente intero, cucito)
├── tools/build.mjs      ← genera extension/content.js, il bookmarklet, extension/ponte-cripto.js,
│                          extension/ponte-host.js, extension/registra-pdf.js, registra-pill.js e registra-vocabolario.json
├── tools/icons.mjs      ← genera le icone PNG (niente binari a mano)
├── bookmarklet/         ← piano B per PC bloccati: un preferito, zero installazione (generato)
├── stampa/              ← la stampa automatica per Windows: installa.cmd, l'aiutante host.ps1 e SumatraPDF.exe (ufficiale 3.6.1, GPLv3, nello zip: installa.cmd non scarica più niente); ripristina.cmd
├── extension/ricetta-*  ← Dimissioni → Apri SISS prescrizioni: ricetta-sw.js (service worker: la richiesta, la scheda, il menu),
│                          ricetta-siss.js (nella scheda del Prescrittivo: identifica il paziente e si ferma lì)
├── extension/diario-icone.js ← il diario delle icone degli esami: nella pagina legge il DOM già caricato (nessuna
│                          richiesta), nel service worker impronte, 24 ore in storage.local e testi/icone-esami.txt
├── extension/traccia*   ← la traccia di ogni giro della ricetta e della terapia: traccia.js (le funzioni pure: righe, pulizia,
│                          tetti — anche nelle pagine), traccia-sw.js (service worker: tiene la traccia, il «dopo», la salva)
├── extension/aggiorna*  ← l'aggiornamento da sé: aggiorna.js (service worker: VERSION.txt, lo zip, l'aiutante, la ricarica),
│                          aggiornata.js (la pillola «Ricarica la pagina» nelle schede rimaste col pannello vecchio)
├── tools/verifica-build.mjs ← al rilascio: la build, lo zip e la versione committati sono quelli di adesso
├── esempi-gestionale/   ← pagine vere del gestionale, contenuti inventati (+ come)
├── tools/esempi.mjs     ← genera esempi-gestionale/ dagli originali (che restano fuori)
├── tools/nomi-reali.mjs ← legge i nomi veri da togliere, da un file privato fuori dal repository (che è pubblico)
└── test/                ← simulatore SA4PSO + 108 scenari e2e in Chromium reale (+ storico, referti, ordine in sottofondo, stampa automatica);
                            gestionale-vero.mjs lo avvolge con quello che hanno mostrato le registrazioni vere (il «Risorsa» RisorsaFiltro,
                            l'«ORA-20965» di un secondo erogatore nella stessa richiesta, il carrello perso a metà ordine,
                            il foglio «Stampa Richiesta Radiologia»)
```

### Dove sta il codice (src/core/)

Il pannello è **un file solo** quando gira (`extension/content.js`, un'unica IIFE), ma il sorgente sta
in `src/core/`, a frammenti tagliati dove cambia il lavoro. Non sono moduli: `tools/build.mjs` li cuce
uno dopo l'altro **nell'ordine scritto in `tools/frammenti.mjs`** (nessun glob: un frammento nuovo va
messo nella lista, o la build si ferma), togliendo prima le righe `//@` in cima a ciascuno, che dicono
cosa c'è dentro. Cuciti, sono byte per byte il vecchio `src/core.js`. Chi vuole il sorgente intero
(build, editor, verifica-build, le prove che prendono una funzione così com'è) lo chiede a `leggiCore()`.

| Frammenti | Cosa c'è |
|---|---|
| `00`–`05` | intestazione e regole di sicurezza, CONFIG (VERSION, risorse, pacchetti, segnaposto), utilità (fetch, windows-1252, form) |
| `10`–`16` | modelli delle pagine: paziente, SIGLE, stampa, referti, storico del portale, risultati, esiti e carrello |
| `20`–`32` | magazzino e cancello del motore, pazienti e aree, lista smart, stato esami e vitali, «Aggiorna da solo» (`27`: raccolta gratis, i tempi, chi sei, le letture che chiede `extension/segue-sw.js`), note e Da fare, catalogo, **il motore delle richieste (`30-motore.js`)**, pianta della stanza |
| `40`–`41` | il CSS del pannello (COLORS), icone, ponte verso l'estensione, finestra |
| `42`–`53` | la classe `Panel` (si apre in 42, si chiude in 53): selezione, ordine in sottofondo, viste, tabellone, stanza, esiti, Da fare, referti, schede del menu, EO, finestra e `bind()` |
| `54` | la Tabella esami dentro la pagina del paziente (interruttore nel menu ⋯) |
| `60`–`70` | la Conferma (anche nativa, in cornice), PDF → testo, la stampa (wizard, automatica, stazione) |
| `75`–`76` | il Ponte verso l'iPhone, e il suo lavoro nella scheda dietro |
| `78` | la diagnosi ICD-10 delle Dimissioni: il catalogo (dal service worker), la ricerca, «Le tue», i conteggi |
| `80`–`90` | l'avvio (`boot`, tabellone a tutta pagina, pill su ogni pagina), la terapia, il portale clinico |

Sviluppo:

```bash
cd ps-app
npm install        # solo playwright e ws, solo per i test
npm run build      # rigenera extension/content.js + bookmarklet (+ ponte-cripto.js, ponte-host.js) dopo modifiche a src/
npm run esempi     # rigenera esempi-gestionale/ dagli originali e verifica che sia pulito
npm run dist       # al rilascio: build, fogli di dimissione, dist/ps-assist-latest.zip (con stampa/ e SumatraPDF),
                   # ps-assist-lettura.zip (Stampa Infermeria) e ps-assist.zip (tutt'e due, 3.97.0)
npm run verifica-build   # al rilascio, dopo dist e il commit: build fresca = build committata? zip e versioni giusti?
npm test           # = node tools/prove.mjs: prima la build, poi ogni prova una alla volta (con PSA_CHROMIUM_ARGS), senza
                   # fermarsi alla prima rossa; alla fine una tabella con esito e tempi, uscita 1 se una è rossa.
                   # «SALTATO» (uscita 77, es. stampa-host senza PowerShell) non conta come passata. Parole per
                   # sceglierne alcune (node tools/prove.mjs ponte registro), --log DIR per un file per prova.
                   # 108 scenari e2e + le prove con l'estensione vera (ordine in sottofondo, scheda nascosta, stampa automatica, ponte, registra, aggiorna, tabellone, terapia) + storico + il cancello privacy (+ l'aiutante di Windows, con PowerShell 7: PWSH=…)
                   # + l'ordine in una scheda DAVVERO nascosta: Chrome senza Playwright, CDP grezzo (test/ext-nascosta.mjs; serve openssl)
                   # + il Ponte: 120 controlli senza browser (cifratura, ripetitore, Worker) e 166 dal vivo (test/ext-ponte.mjs)
                   # + la stazione di stampa: due PC veri, il telefono che inquadra il suo QR, gli ordini (test/ext-stazione.mjs)
                   # + le aree, su pagine sintetiche: sezioni, PsoPsoImposta, mappa dell'Alta, lista smart (test/aree.mjs)
                   # + chi il PC conosce solo dalla smart, dal telefono: la lista dell'area letta dietro, «Passa il PC all'area …» (test/ext-area-tel.mjs)
                   # (Chromium che va in crash aprendo un PDF, in un contenitore Linux: PSA_CHROMIUM_ARGS=--disable-features=PdfOopif)
```

I test coprono: percorso felice (con e senza redirect PRG, con verifica **byte-per-byte** del
corpo POST contro la codifica nativa di Chromium), conferma automatica, annullo con Esc e flag
consumato al reload, carrello "in ritardo" (verifica con riletture, un solo invio), esame perso
dal server (hard-stop con **un solo** invio e step successivi mai partiti), **codice rinumerato**
(rifiuto prima dell'invio), sessione scaduta prima e **durante** un inserimento (messaggio di
ambiguità), **cambio episodio a metà run** (zero invii sul paziente sbagliato), quesito
del triage tenuto se non lo tocchi — anche dopo un chip — e sostituito dal tuo se l'hai scritto
(con la riga che dice quale è partito), aggiunte dalla pagina esami con cambio risorsa, rifiuto live di
esami di risorsa sbagliata (CTA disabilitato con motivo), quesito mancante (CTA disabilitato,
si riattiva scrivendo), apprendimento radiologia end-to-end, STOP, il giro in sottofondo **senza
mai la finestra** fino alle etichette (col resoconto che resta e il «Ristampa»), l'errore a metà
(striscia rossa, «Mancano» separati da «Da controllare», il carrello dell'erogatore della richiesta, zero
invii dopo), **↻ Riprova i mancanti** (partono solo quelli mai partiti, contando gli
inserimenti: mai i «da controllare», mai quelli già in carrello o tolti a mano; nello stesso
modo del primo giro — una conferma sola, alla fine — o in revisione sul carrello; due errori
di fila, coi «da controllare» ancora in elenco; lontano dal carrello prima «Apri il carrello»;
senza richiesta nata, un giro normale) e **Chiudi** (il quesito resta, restano scelti solo i
mancanti e il bottone li conta giusti, la pill torna normale, la richiesta lasciata a metà non
resta sorvegliata né la riga in Richieste la dice), **Svuota il carrello e ricomincia** (due tocchi, il
primo legge il carrello vero e dice i nomi; quello che c'era già — un «solo carrello» di prima,
un «+ aggiungi» — rimesso anche lui, e una riga che non si saprebbe rimettere → niente svuotato; il
«Svuota carrello» del gestionale con la richiesta e l'episodio giusti, l'altra richiesta già
confermata intatta, la pagina del paziente letta prima, ogni sezione riletta vuota prima di
rimettere, la selezione intera rimessa e confermata una volta; il «Svuota» che lascia le righe o
risponde HTTP 500 → stop, niente rimesso, niente «Riprova»; senza «Svuota» in pagina, riga per
riga coi suoi «Elimina», e il promemoria che segue il carrello vero; il salto sul carrello di un
errore che non parte sopra un «Riprova» toccato subito), e **la scheda dell'ordine**
con l'estensione vera (`test/ext-ordine.mjs`: la scheda dietro, il medico subito su un altro
paziente con la striscia che racconta, la conferma provata, le etichette che lì aspettano un
tocco — «Etichette di ROSSI M. pronte · Stampa» — e alla fine «Confermata · Stampa finita · Ristampa»;
un'occhiata alla scheda dell'ordine che non la fa tua; la scheda che si chiude da sola, o resta
slegata se la stai guardando quando finisce; l'errore che arriva nella tua scheda col resoconto
intero e «Svuota» coi nomi; l'errore con te sopra — la scheda non salta, e un ordine di un altro
paziente aperto da lì ha le sue etichette, senza toccare l'avviso di prima; ⏹ mentre la scheda si
apre e fra una pagina e l'altra; la scheda chiusa a metà; una scheda zitta mai data per «non
mandata», con la coda ferma; due ordini in coda; la sessione scaduta; la pagina di accesso che
tiene le etichette; il browser che cade; le etichette che aspettano chi scrive e vanno nella
finestra in primo piano; la stessa domanda due volte; nessun giro di controllo con un avviso solo;
la scheda che non si apre → la pagina manda come sempre),
la **stampa automatica** (`test/ext-stampa.mjs`: l'estensione vera con un finto aiutante
registrato come «native messaging host» del profilo di prova — senza aiutante il dialogo di
sempre; la pagina Stampanti, da «non installata» all'elenco, l'A4 predefinita, le pagine di
prova nella misura dell'etichetta, la rotazione, e l'ID fisso; etichette → etichettatrice e lista
→ A4 senza dialogo né anteprima (le stampa il service worker, coi PDF da una scheda aperta
dietro), una volta sola anche chiesta due volte, e i consensi all'A4; una conferma nella scheda del
medico che va subito su un altro paziente; una richiesta fatta a mano, che non stampa; un foglio che non esce → il dialogo col
motivo, lui solo; l'aiutante sparito, che non parte o vietato per quell'ID; niente interruttore (la «spenta» di prima migrata) e la
stampantina rossa; l'ordine in sottofondo stampato dal service worker senza più nessuna scheda
del gestionale aperta, «Stampato su … alle HH:MM · 2 esami confermati» e «Ristampa»; il foglio dell'ordine che non esce, che arriva al medico col motivo, e
lui solo; l'aiutante che non risponde in tempo → «esito sconosciuto», mai il dialogo; la scheda
dell'ordine ricaricata, chiusa o fermata col ⏹ mentre il service worker stampa → «Stampa
interrotta → Ristampa», e la coda che va avanti; il service worker ripartito a metà, col foglio in
volo «sconosciuto»; la consegna dei fogli ripetuta, che stampa una volta; gli ordini dal telefono
che non aprono mai da soli il dialogo; «In coda su»; la stampantina «non installata»; l'ID fisso)
e l'aiutante stesso (`test/stampa-host.mjs`, con PowerShell 7 se c'è, avviato come lo avvia
`host.cmd` e con stdin aperto come lo tiene Chrome: il filo a pezzi, i controlli, la stampante
offline o dal nome impossibile, un SumatraPDF finto con la rotazione giusta, la coda di Windows
— uscito, rimasto, fermo in errore —, SumatraPDF che non finisce → «sconosciuto» entro 40
secondi, i temporanei cancellati, il registro senza contenuto; e `installa.ps1`: la copia in
`%LOCALAPPDATA%`, l'ID fisso, SumatraPDF dallo zip in Download, ogni blocco noto detto in
italiano, il disinstalla che controlla),
il **Workup** degli Esiti (i valori fuori range in cima, Lab · ECG · Imaging, le richieste in
attesa con da quanto, «↗ PDF» su ogni riga, il testo che si apre lì sotto) e i **referti**
(`test/pdftesto.mjs` e `test/ext-referti.mjs`, solo PDF finti: il testo ruotato di un ECG in
orizzontale letto in ordine da pdf.js e dal lettore di casa, dell'ECG solo il referto scritto, il
codice fiscale — o nome e data di nascita — che torna, che non torna o che manca, il portale che
mostra prima il referto di un altro paziente, il testo dei salvati letto senza richieste, mai più
di due scaricamenti insieme e niente salvato da solo),
il resoconto corto (gli elenchi, un'azione sola,
passi e Registro sotto «Dettagli»), la ricevuta con un bottone solo e la griglia dietro
«+ aggiungi», l'emogas tornato alla versione di sempre detto nella ricevuta, «altri esami…»
senza doppioni Urgenze/centrale, la conferma
**senza prova** (HTTP 500 o carrello ripresentato: ambra, mai verde, mai riconfermata), la conferma interrotta da un cambio pagina (la pagina dopo avvisa, passato il
tempo), il medico che scrive nel gestionale (nessun salto di pagina, la pill dice di toccare), la
**riga assente** ritrovata con la ricerca del gestionale — o, se nascosta davvero, nessun invio e
«Mancano» — e la stampa: niente davanti mentre un PDF arriva, poi la scheda col PDF **in
anteprima** e la stampante su cui va, sequenza manuale etichette→lista e download singoli, **richiesta divisa su due laboratori → 4 PDF
(PROG 1 e 2, tutte le righe, BRANCA passato intatto dal DOM)**, **prenotazione radiologica**,
auto-apertura sulla pagina post-conferma, attesa-e-ripartenza al ritorno sulla pagina paziente,
wrapper HTML seguito fino al PDF, conferma manuale nativa che arma la stampa, e i referti:
**zero download prima della spunta PRECARICA**, 3 PDF scaricati una volta ciascuno, ordinamento
per data/ora, apertura istantanea da memoria senza nuove richieste, fallback nativo senza
precarica, link-archivio ignorati. In più il bundle
compilato è stato eseguito contro la **vera pagina paziente salvata**: ogni tipo di riga reale
(lab, radiologia, consulenza/ECG) produce il piano di stampa atteso. Il simulatore fallisce
apposta se `Cancel` viaggia insieme a `Update` (regressioni del serializzatore) e le fixture
sono **anonimizzate**: nessun dato di pazienti reali in questo repo.

## Note dall'audit (per chi metterà mano al codice)

- Le pagine sono `windows-1252`; i POST vanno codificati così (il motore ha un encoder dedicato
  con fallback a riferimenti numerici HTML per i caratteri non rappresentabili).
- I `<select>` del server arrivano con **doppio `selected`** (vince l'ultimo): mai leggere gli
  attributi, sempre le proprietà DOM.
- L'elenco esami è una GET pura: stessa URL con `RISORSA_ID` diverso **mostra** l'elenco di un'altra
  risorsa, ma non sposta la richiesta — il cambio d'erogatore è il modulo `RisorsaFiltro` (POST,
  302 all'elenco), e un inserimento in un erogatore che non è quello della richiesta, o in un
  secondo, risponde «ORA-20965». La URL viene
  ricostruita dai parametri dei link `AFCDataLink` (mai da `response.url`).
- Il link "svuota carrello" ha `Delete=Elimina` **senza** `PRESTAZIONE`: un esame è "nel carrello"
  solo se il suo link ha *entrambi*.
- `extension/portale-pdf.js` (nel mondo della pagina del portale) guarda solo le XHR **asincrone**:
  la sua `send` sta sulla singola richiesta, non sul prototipo. Il portale manda una XHR sincrona a
  `logout.jsp` mentre la pagina si chiude, Chrome la rifiuta («Synchronous XHR in page dismissal»),
  e con la `send` cambiata per tutte quell'errore della pagina finiva fra gli errori dell'estensione.
- Il form Conferma contiene `MVPG=RcsStampaEtichetteLIS` nascosto: confermare via fetch
  ingoierebbe la stampa etichette — per questo la conferma è un click nativo.
