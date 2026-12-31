# Stampa automatica (Windows, senza amministratore)

Con questa cartella installata, PS Assist stampa **da solo e senza dialogo**: le etichette
all'**etichettatrice**, le liste esami, le prenotazioni RX e i consensi all'**A4**. Lo fa anche
per un ordine in sottofondo, col medico su un altro paziente o lontano dal PC.

**In Windows non resta acceso niente.** Non c'è un programma che gira, né un'icona vicino
all'orologio: Chrome avvia l'aiutante solo per il secondo in cui stampa un foglio, e l'aiutante
esce appena ha finito. Non c'è niente da chiudere. Non c'è un interruttore: scelte le due
stampanti (nel pannello, **⋯ → Impostazioni**), la stampa è automatica; per tornare al dialogo di
stampa, `disinstalla.cmd`.

## 0. Prima di tutto: avvisa l'IT

A ogni foglio, Chrome avvia `cmd.exe`, che avvia PowerShell con `-ExecutionPolicy Bypass`, che
avvia `SumatraPDF.exe` da una cartella dell'utente. A un antivirus aziendale (EDR) questa catena
somiglia a un programma malevolo: può bloccarla, o aprire un allarme a ogni stampa. Prima di
installare, manda all'IT le due sezioni qui sotto, **«Che cosa vede l'IT»** e **«Cosa chiedere
all'IT»**: si inoltrano così come sono. Se qualcosa viene bloccato, PS Assist continua a
funzionare col dialogo di stampa.

## Installare (una volta)

1. **Sblocca ed estrai** lo zip di PS Assist: tasto destro sullo zip → **Proprietà** → spunta
   **Annulla blocco** → OK; poi tasto destro → «Estrai tutto…». (Senza «Annulla blocco», Windows
   ferma `installa.cmd` con «Windows ha protetto il PC».) Da dentro lo zip
   `installa.cmd` non parte, e lo dice («Estrai prima lo zip»). La cartella estratta può stare
   dove vuoi, anche in Download: quello che serve viene copiato in
   `%LOCALAPPDATA%\PSAssist\stampa` (non in Documenti, che in ospedale spesso sta su un server o
   su OneDrive).
2. Doppio clic su **`installa.cmd`** nella cartella `stampa`. Non chiede l'amministratore.
   - Guarda prima se un criterio di gruppo impone gli script firmati (`AllSigned`): lì nessuno
     script di PS Assist parte, e lo dice, con che cosa chiedere all'IT.
   - Toglie alla cartella il segno «scaricato da Internet» (`Unblock-File`), che bloccherebbe
     gli script.
   - Copia `host.cmd`, `host.ps1`, `installa.ps1`, `disinstalla.cmd` e `ripristina.cmd` in
     `%LOCALAPPDATA%\PSAssist\stampa`.
   - Chiede il **nome di questo PC** (3.99.5; per esempio «Ambulatorio 2»), per riconoscerlo sull'iPhone in ⋯ →
     Dispositivi: va in `estensione\installata.json` (`"nome"`) e l'estensione lo prende una volta; poi si cambia nel
     pannello, ⋯ → iPhone → «Questo PC». Con Invio niente cambia. Il nome del computer in Windows non si legge e non si
     manda.
   - Copia l'estensione dello zip in `%LOCALAPPDATA%\PSAssist\estensione` (mai indietro: una più
     nuova già lì resta), e alla fine dice di caricarla **una volta** da lì in `chrome://extensions`
     («Carica estensione non pacchettizzata»). Da lì si aggiorna da sola.
   - **SumatraPDF**: è già in questa cartella (`SumatraPDF.exe`, l'ufficiale 3.6.1, software
     libero GPLv3: vedi `SumatraPDF-LEGGIMI.txt`), quindi non si scarica niente. Se mancasse, lo
     prende da `SumatraPDF-3.6.1-64.zip` in questa cartella o in Download, e solo alla fine dal
     sito ufficiale. In ogni caso controlla l'impronta SHA-256, e un file diverso non lo usa.
   - Guarda i **blocchi noti** (PowerShell in modalità limitata, criteri di Chrome e di Edge
     sugli aiutanti, il prompt dei comandi vietato, SumatraPDF che non arriva o non parte) e li
     dice **tutti insieme**, ognuno in una riga in italiano con che cosa chiedere all'IT: un
     elenco solo da inoltrare.
   - Scrive il «manifest» dell'aiutante e le due chiavi nel registro dell'utente (HKCU) che lo
     indicano a Chrome e a Edge (solo con SumatraPDF al suo posto).

   Finisce con **«Fatto»** o con **«Non riuscito:»** e il motivo. Rilanciato (per esempio da
   uno zip più nuovo), aggiorna la copia.
3. Nel pannello: menu **⋯ → Impostazioni → Stampa automatica**. Premi **Ricontrolla**: se
   fra le stampanti c'è una sola Zebra, ZDesigner, TSC o Citizen è già scelta come
   **Etichettatrice** (se no sceglila), e l'**A4** è la stampante predefinita di Windows
   (cambiala se serve). Premi **Prova** per tutt'e due. La prova delle etichette sono **due
   etichette**, sempre le stesse (vedi sotto, «Le etichette alte e quelle larghe»), e poi una
   domanda: **«Hanno la cornice intera sui quattro lati e la freccia in su?»** La Prova è
   **facoltativa**: scelte le due stampanti lo stato è **«Stampa automatica: attiva»**, e senza la
   Prova tutte le etichette, anche quella del paziente, escono da sole con le opzioni di sempre
   (come prima della 3.92); sotto, piano, «Facoltativo: «Prova» …».
4. **Prima di usarla sui pazienti: un'etichetta vera.** Su un paziente con una richiesta già
   confermata, nella sezione **Stampa** del pannello, ristampa le sue etichette. Controlla che
   l'etichetta sia dritta e intera, e **leggi il codice a barre col lettore del laboratorio**.
   Se esce di traverso o tagliata, rifai la **Prova** e rispondi «No».

Da lì in poi la stampantina accanto al menu **⋯** dice che è accesa (passandoci sopra: dove va
cosa). Diventa **rossa** se l'ultimo foglio non è uscito o ha un esito sconosciuto, e lo dice.
Se l'aiutante non c'è più (disinstallato, o vietato da un criterio), accanto c'è scritto
**«non installata»**.

### Le etichette alte e quelle larghe

Le etichette hanno due forme. Quelle degli **esami** sono più larghe che alte (50×37 mm);
quella del **paziente** (l'etichetta anagrafica) è più alta che larga (37×50 mm). SumatraPDF
3.6.1 si comporta così (`Print.cpp`):

- con `noscale` stampa la pagina alla sua misura vera, **dall'angolo in alto a sinistra** della
  carta, senza centrarla;
- la sua rotazione automatica gira di 90° **solo le pagine più larghe che alte**: una pagina più
  alta che larga non la gira mai, con o senza `disable-auto-rotation`. Per questo
  l'etichetta del paziente, su un rotolo da 50×37, usciva tagliata;
- `landscape` la gira di 90° (e lascia la carta del driver com'è).

Che cosa fa l'aiutante, per ogni etichetta, guardando la misura della prima pagina:

- **più larga che alta, o di misura che non legge**: come sempre. `noscale,disable-auto-rotation`
  per le etichettatrici che si chiamano Zebra, ZDesigner, TSC o Citizen, `noscale` per le altre
  (per esempio Dymo), che SumatraPDF può girare;
- **più alta che larga**, secondo la risposta alla prova su **quella** etichettatrice (`alta`):
  - **«Sì, a posto»** (`alta: gira`): `noscale,landscape,disable-auto-rotation`, girata;
  - **«la seconda no»** (`alta: no`): non stampa niente e dice «etichetta più alta che larga: la Prova
    su questa stampante l'ha data storta o tagliata»: sul PC del medico l'etichetta passa dal dialogo di
    stampa («L'etichetta del paziente qui esce col dialogo: la Prova su questa etichettatrice l'ha data
    storta o tagliata»); alla stazione e dal telefono è «NON stampata», col perché;
  - **prova non fatta** (o fatta su un'altra etichettatrice; `alta` assente): le opzioni di sempre,
    come un'etichetta larga — com'era prima della 3.92. Un aiutante 3.92–3.94.1 ancora installato
    rifiuta, senza `gira`, prima di avviare SumatraPDF («…non è ancora stata provata»): PS Assist
    allora la rimanda **una volta** con `alta: gira`, finché quel PC non rilancia `installa.cmd`.

**La prova** delle etichette stampa sempre le stesse due, mai la misura dell'ultima etichetta
vera: **PROVA 1/2 - etichetta esami** (50×37 mm, come le etichette degli esami) e **PROVA 2/2 -
etichetta paziente** (37×50 mm, girata). Ognuna ha una cornice a 1 mm dal bordo sui quattro
lati, una freccia verso l'alto con «ALTO», il nome della stampante e l'ora. Poi la domanda:

- **«Sì, a posto»**: la prova vale per **quella** etichettatrice (col suo nome: scegliendone
  un'altra non è provata, e va con le opzioni di sempre). Da qui l'etichetta del paziente esce da sola, girata;
- **«No»** → «Quale è uscita storta o tagliata?»: **la prima** (o **tutt'e due**) → le etichette
  larghe si girano al contrario (`noscale` ↔ `noscale,disable-auto-rotation`) e la prova si rifà
  da sola; **la seconda** sola → su questa stampante l'etichetta del paziente esce col dialogo di
  stampa, sempre.

La stazione di stampa ha la stessa prova, sulla sua pagina, e la sua risposta.

Il registro dell'aiutante annota, per ogni foglio, la misura della prima pagina («50x37 mm») e le
opzioni usate: niente del contenuto.

### L'ID dell'estensione è fisso

L'ID di PS Assist è **`jhhlgabilanhhnncahahclcjbefaofij`**, in Chrome e in Edge, su ogni PC e da
qualunque cartella. Viene dalla chiave (`"key"`) in `extension/manifest.json`, e l'aiutante
accetta solo lui. Così non c'è un ID da cercare né da incollare, e spostare la cartella
dell'estensione non rompe niente.

**Una volta sola, l'ID cambia.** Chi usava PS Assist da prima di questa versione (fino alla
3.52) aveva un ID calcolato dalla cartella. Col nuovo ID Chrome lo tratta come un'estensione
nuova, e la **memoria dell'estensione ricomincia da zero**. Va rifatto:

- le **stampanti** (menu ⋯ → Impostazioni → Stampa automatica);
- l'**indirizzo del portale** dei referti, col suo permesso (impostazioni);
- l'**archivio** delle schede cliniche e i **referti salvati**: si ricostruiscono rileggendo i
  pazienti;
- il **Ponte** verso l'iPhone, se lo usi: un QR nuovo.

Non cambia niente di quello che sta nella pagina del gestionale: pazienti conosciuti, stanza,
promemoria, catalogo appreso.

Per caricarla: in `chrome://extensions` (o `edge://extensions`) premi ⟳ su PS Assist. Se l'ID
mostrato non è `jhhlgabilanhhnncahahclcjbefaofij`, o PS Assist non si ricarica, **rimuovila** e
caricala di nuovo con **Carica estensione non pacchettizzata**, scegliendo la cartella
`extension` della versione nuova. Poi rilancia `installa.cmd`.

## Che cosa fa, e che cosa no

- Riceve dall'estensione **un PDF alla volta**, che PS Assist ha già preso dal gestionale come
  sempre, e il nome della stampante scelta per quel tipo di foglio.
- Controlla che sia davvero un PDF e che non sia enorme; che quella stampante esista su questo
  PC (l'elenco dello spooler di Windows, `InstalledPrinters`); che non risulti spenta o offline
  (`WorkOffline`, `PrinterStatus`); e che il suo nome non contenga virgolette e non finisca con
  `\`, che romperebbero la riga di comando.
- Lo scrive in un file temporaneo dal nome casuale e lo manda alla stampante con **SumatraPDF**
  (`-print-to "<stampante>" -silent`: le etichette alla loro misura vera, l'A4 adattato al
  foglio). Le copie dell'etichetta anagrafica (×3), dalla **versione 4**: un PDF, un lavoro solo,
  `-print-settings "…,3x"` (un intero da 1 a 10, se no una copia), e un esito per tutte; la
  risposta ridice le copie e la versione. Le fa il driver della stampante: la prima volta, conta
  che ne escano tante quante. Poi guarda la coda di Windows — 10 secondi per un'etichetta (un'etichettatrice di
  rete è lenta), 4 per l'A4 —, **cancella il file** e dice com'è andata. Tutto entro 35
  secondi; l'estensione ne aspetta al massimo 90.
- **L'esito, detto per quello che si sa:**

  | Esito | Che cosa vuol dire | Che cosa fa PS Assist |
  |---|---|---|
  | «Stampato su Zebra ZD421 alle 14:32» | il foglio è uscito dalla coda di Windows, senza errori: **«stampato» vuol dire questo, «uscito dalla coda di Windows»**, non «sulla carta, intero» (quello si vede solo davanti alla stampante) | il foglio dopo |
  | «Mandato a Zebra ZD421» | finita l'attesa è ancora nella coda: Windows l'ha preso, non si sa se è uscito | il foglio dopo, e lo dice in ambra |
  | Non riuscito | non è partito niente: aiutante non installato o bloccato, stampante sparita, spenta o offline (anche un foglio fermo in errore o in pausa prima di stampare: si toglie dalla coda), PDF non valido, SumatraPDF che dice di no | **quel** foglio passa dal dialogo di stampa, con una riga che dice perché |
  | «Esito della stampa sconosciuto» | nessuna risposta, tempo scaduto, SumatraPDF fermato a metà, la stampante fermata in errore **mentre stampava** (`Printing`, o una pagina già stampata: una parte può essere uscita, o restare nella memoria della stampante e uscire dopo): il foglio **può essere uscito** | **mai** un secondo foglio da solo: controlla la stampante, e se non c'è, **Ristampa** |

- Risponde anche a due domande: «ci sei?» (la versione: la 4 fa le copie in un lavoro solo) e
  «che stampanti ci sono?». Un aiutante nuovo arriva con l'aggiornamento da sé, che rinnova
  `host.ps1` insieme all'estensione; chi carica l'estensione dalla cartella dello zip (non da
  `%LOCALAPPDATA%\PSAssist\estensione`) rilancia `installa.cmd` dello zip nuovo. (Con una regola
  AppLocker/WDAC **per hash**, il nuovo `host.ps1` va riconsentito; per percorso, niente.)
- **L'aggiornamento da sé**: dice che versione c'è in `%LOCALAPPDATA%\PSAssist\estensione`, e riceve
  lo zip nuovo, che ha scaricato **Chrome** (l'aiutante non usa la rete). Lo apre in
  `%TEMP%\psassist-agg-*`, controlla che sia di PS Assist (la stessa chiave nel manifest) e più
  nuovo, mette la cartella vecchia in `estensione.prima` (una sola) e la nuova al suo posto
  (`manifest.json` per ultimo: a metà copia la versione detta è ancora la vecchia), e
  rinnova i suoi file (SumatraPDF solo se l'impronta è quella attesa). Se la versione nuova non
  parte: doppio clic su **`ripristina.cmd`**, poi ⟳ su PS Assist in `chrome://extensions`: quella
  versione non torna da sé, una più nuova sì.
- **Dove scrive, e basta:** in `%LOCALAPPDATA%\PSAssist` (`estensione`, `estensione.prima`,
  `stampa`, il registro delle stampe), in `%TEMP%` (`psassist-*`, tolti sempre, anche quando va
  storto) e le due chiavi HKCU qui sotto.
- **Non** fa nient'altro: non usa la rete, non esegue altri programmi (fuori da SumatraPDF e, solo
  per la Stampa Infermeria alle sue 20:30, o per «Disinstalla» dal telefono, `installa.ps1 -Togli`), non legge altri file
  (fuori dai suoi e dalla cartella dell'estensione).
  Annota soltanto, in `%LOCALAPPDATA%\PSAssist\stampa.log`, *che cosa* è uscito e *dove*
  («stampa etichette -> Zebra ZD421: stampato (12 KB, 1.4 s, 50x37 mm, noscale,disable-auto-rotation)»)
  — mai il contenuto, mai un nome di paziente; a 256 KB ricomincia, tenendo solo il file
  precedente (`stampa.log.1`).
- A ogni avvio cancella dalla cartella temporanea i fogli `psassist-*.pdf` rimasti da più di 10
  minuti: quelli di una stampa interrotta (PC spento a metà, sessione chiusa).
- Un'etichetta inceppata o la carta finita si vedono solo davanti alla stampante: per questo
  **Ristampa** c'è sempre.

## Togliere

Doppio clic su **`disinstalla.cmd`**: quello in `%LOCALAPPDATA%\PSAssist\stampa` (lo zip non
serve più), o quello della cartella estratta dallo zip. Lo fa PowerShell, non
`reg.exe`: toglie le due chiavi del registro dell'utente, la cartella `%LOCALAPPDATA%\PSAssist`
(l'aiutante, SumatraPDF e le sue impostazioni, il registro delle stampe, `estensione` ed
`estensione.prima`: se Chrome la caricava da lì, toglila anche da `chrome://extensions`) e i fogli temporanei
`psassist-*.pdf` rimasti. Poi **controlla**: dice «Fatto» solo se non resta niente, se no dice che
cosa resta. Dopo puoi cancellare la cartella dello zip. PS Assist torna al dialogo di stampa.

**Dal telefono** (3.96.9: ⋯ → Dispositivi, «Disinstalla»): PS Assist si toglie da Chrome e cancella i suoi dati da
sé. Le cartelle su disco le toglie l'aiutante (`{t:"togli"}`, lo stesso `installa.ps1 -Togli -Zitto`). Dalla 3.97.0
(l'aiutante 5) la domanda la accetta dalle **due** build, coi due ID scritti per intero in `host.ps1` (la Stampa
Infermeria `afheakecoidbgjomgfnjmnkblgfhehbl`, la build intera `jhhlgabilanhhnncahahclcjbefaofij`), e da nessun altro.
Un aiutante di prima la accetta solo dalla Stampa Infermeria: sul PC del medico la cartella resta, e il telefono lo dice
(si toglie con `disinstalla.cmd`). L'aiutante nuovo arriva da solo con l'aggiornamento automatico (l'aiutante copia i
file nuovi di `stampa\` accanto a sé), o rilanciando `installa.cmd`. Restano comunque i file nella cartella Download, e
una build intera caricata da uno zip estratto invece che da `%LOCALAPPDATA%\PSAssist\estensione`: quella cartella si
cancella a mano (il telefono lo dice, prima e dopo).

**Prima di cancellare, `-Togli` guarda** (3.97.0), e se qualcosa non torna non cancella niente e dice perché:
`LOCALAPPDATA` non vuota (se no lo script non parte nemmeno: nessun percorso nasce da una variabile vuota); la cartella
è esattamente `<LOCALAPPDATA>\PSAssist` (un percorso locale intero, senza `..`, lo stesso che usa l'installazione);
dentro ci sono i nostri file, `stampa\installa.ps1` e `stampa\host.ps1`; e da nessuna parte dentro c'è un collegamento
(junction o symlink: `Remove-Item -Recurse` di Windows PowerShell 5.1 li può seguire, e cancellare quello a cui
portano). Poi toglie solo quella cartella, le due chiavi HKCU scritte per intero, e i suoi `psassist-*` in `%TEMP%`
(anche lì, niente attraverso un collegamento); e controlla che cosa resta.

### La Stampa Infermeria si toglie da sola alle 20:30 (o resta, se all'installazione si è scelto così)

Solo la build «Stampa Infermeria» (`ps-assist-lettura.zip`, l'ID `afheakecoidbgjomgfnjmnkblgfhehbl`);
mai PS Assist sul PC del medico. `installa.ps1` chiede il **nome della postazione** (Invio: «Infermeria»; al più 40
caratteri, niente caratteri di controllo: diventa il nome della stazione, che il PC del medico mostra se lì non l'hanno
rinominata) e se **resta installata** (Invio: no), e scrive in `estensione\installata.json` l'ora dell'installazione
(`"quando"`), `"nome"`, `"tieni"` e, se non resta, `"scade"`: la prima **20:30** (ora di quel PC) almeno un'ora dopo
l'installazione — installata alle 19:29, le 20:30 di oggi; alle 19:45 o alle 20:31, quelle di domani. È un istante
fisso: cambiare dopo l'ora o il fuso di Windows non lo sposta, l'aggiornamento automatico copia `installata.json` com'è
(l'ora non si sposta), e un orologio tornato indietro di più di un giorno la fa togliere subito (mai più tardi del
dovuto). Con «resta installata» non si toglie mai da sola: solo con «Disinstalla» dal telefono o dal PC del medico, o
con «3 - Disinstalla». All'ora fissata l'estensione fa da sé, in quest'ordine (ogni
passo anche se quello prima non è riuscito): finisce il foglio che sta arrivando o stampando (al più
3 minuti; intanto non ne prende di nuovi); si **scollega** dal PC del medico (che lo sa subito, se è
collegato; se no, la prossima volta dice «Infermeria non risponde») ed esce dal registro dei PC;
**cancella la sua memoria** (`chrome.storage` e le chiavi nell'IndexedDB); chiede all'aiutante di
togliersi: l'aiutante fa prima i controlli (`installa.ps1 -Togli -Controlla -Solo infermeria`: la cartella è proprio
quella, con i nostri file, senza collegamenti, e con dentro QUESTA build — mai quella del medico; un no torna indietro col
suo motivo), poi risponde «ok» e, 10 secondi dopo, da `%TEMP%` e senza finestre, fa
`installa.ps1 -Togli -Zitto -Solo infermeria` (lo stesso di `disinstalla.cmd`: le due chiavi HKCU, la cartella
`%LOCALAPPDATA%\PSAssist`, i fogli temporanei; senza aprire `chrome://extensions`); per ultimo **si
toglie da Chrome** (`chrome.management.uninstallSelf`, senza dialogo), anche se l'aiutante non c'è o
dice di no. L'aiutante accetta quella domanda solo da quell'ID (e, dalla 3.97.0, da quello della build
intera, per «Disinstalla» dal telefono): `host.cmd` gli passa l'origine che Chrome dà a ogni chiamata. Nient'altro: né la cronologia del browser, né i registri di Windows.
Com'è andata la cancellazione si annota in `%TEMP%\psassist-disinstalla.log` (fuori dalla cartella che va via;
nessun dato di pazienti): una riga «inizio» prima di cancellare, e l'esito («tolta» o «NON tolta») alla fine. Rilanciare l'installazione cambia nome e scelta, e rifà l'ora (anche con uno zip più vecchio
di quella installata: l'estensione resta, `installata.json` no). Senza `"scade"` (un'installazione di prima) le 20:30 si
contano da `"quando"`; senza `installata.json` (l'estensione caricata senza `installa.cmd`) dalla prima volta che gira
questa versione; una stazione della 3.99.3 che si aggiorna tiene l'ora che aveva (12 ore dall'installazione). **Il limite:** serve Chrome aperto. Se alla scadenza Chrome è chiuso (o il PC è
spento), si toglie la prima volta che Chrome si riapre; fino ad allora i file restano lì. E una
stazione installata prima di questa versione e aggiornata da sola ha ancora il `host.cmd` di prima,
che l'origine non la passa: lì l'aiutante dice di no, l'estensione si toglie lo stesso, e la cartella
`%LOCALAPPDATA%\PSAssist` resta finché non si rilancia l'installazione o `disinstalla.cmd`.

## Che cosa vede l'IT

- **A ogni foglio** (e a «ci sei?», «che stampanti ci sono?») questa catena di processi, che
  finisce in pochi secondi:
  ```
  chrome.exe (o msedge.exe)
  └─ cmd.exe /d /s /c ""%LOCALAPPDATA%\PSAssist\stampa\host.cmd" chrome-extension://jhhlgabilanhhnncahahclcjbefaofij/ --parent-window=<n>" < \\.\pipe\chrome.nativeMessaging.in.<n> > \\.\pipe\chrome.nativeMessaging.out.<n>
     └─ C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe -NoLogo -NoProfile -NonInteractive -InputFormat None -ExecutionPolicy Bypass -File "%LOCALAPPDATA%\PSAssist\stampa\host.ps1" "chrome-extension://jhhlgabilanhhnncahahclcjbefaofij/"
        └─ %LOCALAPPDATA%\PSAssist\stampa\SumatraPDF.exe -print-to "<stampante>" -print-settings "noscale,disable-auto-rotation" -silent "%TEMP%\psassist-<guid>.pdf"
  ```
  (`-print-settings` è `noscale` per le etichette che si possono girare,
  `noscale,landscape,disable-auto-rotation` per l'etichetta del paziente su un'etichettatrice
  provata, `fit` per l'A4.) Il PDF
  passa per stdin, il file temporaneo vive il tempo della stampa. `-ExecutionPolicy Bypass` vale
  solo per quel processo, e non scavalca un criterio di gruppo.
- **All'installazione**, da `installa.cmd`: `powershell.exe -NoLogo -NoProfile -Command
  "Get-ExecutionPolicy -Scope MachinePolicy; Get-ExecutionPolicy -Scope UserPolicy"` (un
  criterio che impone gli script firmati?), `powershell.exe -NoLogo -NoProfile -Command
  "Get-ChildItem -LiteralPath '<cartella>' | Unblock-File"`, poi `powershell.exe -NoLogo
  -NoProfile -ExecutionPolicy Bypass -File installa.ps1`, che copia i file, se serve scarica lo
  zip di SumatraPDF (`Invoke-WebRequest` da `www.sumatrapdfreader.org`, che rimanda a
  `files.sumatrapdfreader.org`) e lo estrae (`Expand-Archive`), e fa partire una volta
  SumatraPDF su un file che non c'è (`-print-to "PS Assist prova" -silent
  "%TEMP%\psassist-nessuno.pdf"`: esce subito, non stampa niente).
- **Sul PC dell'infermeria** («Installa Stampa Infermeria.cmd», in cima a `ps-assist-lettura.zip`):
  prima lo stesso controllo dei criteri, poi `powershell.exe -NoLogo -NoProfile -ExecutionPolicy
  Bypass -Command` che legge il resto dello stesso file (il testo PowerShell in fondo al `.cmd`). Se
  accanto non c'è il pacchetto, `Invoke-WebRequest` di
  `https://raw.githubusercontent.com/mmariomm/EKGAtlas/main/ps-app/dist/ps-assist-lettura.zip` in
  `%TEMP%\psassist-inf-<guid>` (controllata la chiave del manifest), `Unblock-File`, poi
  `installa.ps1` come sopra; la cartella temporanea si toglie. Alla fine `chrome://extensions`, per
  caricare l'estensione a mano. Niente all'avvio di Windows, nessun collegamento.
- **Sul PC dell'infermeria, alle 20:30** (una volta; mai, se resta installata): l'aiutante, chiamato come sopra,
  avvia `installa.ps1 -Togli -Zitto -Controlla -Solo infermeria` (i controlli, senza cancellare) e poi, nascosto,
  `powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command
  "Start-Sleep -Seconds 10; & '%LOCALAPPDATA%\PSAssist\stampa\installa.ps1' -Togli -Zitto -Solo infermeria"` (da
  `%TEMP%`), che toglie le due chiavi HKCU e la cartella `%LOCALAPPDATA%\PSAssist`.
- **I file**, tutti in `%LOCALAPPDATA%\PSAssist\stampa`: `host.cmd`, `host.ps1` (lo script,
  leggibile in pochi minuti), `installa.ps1`, `disinstalla.cmd`, `it.psassist.stampa.json` e
  **`SumatraPDF.exe`** portable 3.6.1, 64 bit:
  - `SumatraPDF.exe`: SHA-256 `719F689B34F47BE8CA105CE8484948474DAFDE0E106BAB599E4A89326070C3D0`,
    firmato Authenticode «Krzysztof Kowalczyk» (certificato Certum);
  - lo zip da cui viene, `SumatraPDF-3.6.1-64.zip`: SHA-256
    `98B33A518D42986856D225064B0CD2D3643ECF78CBF84AB873D26CC51877A544`.

  Accanto, `%LOCALAPPDATA%\PSAssist\stampa.log` (cosa e dove, mai il contenuto), e
  `estensione` / `estensione.prima` (PS Assist e la sua versione di prima, per l'aggiornamento).
- **Due chiavi nel registro dell'utente**, una per browser:
  `HKCU\Software\Google\Chrome\NativeMessagingHosts\it.psassist.stampa` e
  `HKCU\Software\Microsoft\Edge\NativeMessagingHosts\it.psassist.stampa`. Il valore predefinito
  è il percorso di `it.psassist.stampa.json`, che dice il programma (`host.cmd`) e l'unica
  estensione che può chiamarlo: `chrome-extension://jhhlgabilanhhnncahahclcjbefaofij/`.
- Niente servizi, niente attività pianificate, niente in esecuzione fra una stampa e l'altra,
  niente rete dall'aiutante.

## Cosa chiedere all'IT (inoltrabile così com'è)

1. **La cartella.** Consentire (AppLocker/WDAC, regola per percorso o per hash) la cartella
   `%LOCALAPPDATA%\PSAssist\stampa` **intera**: `host.cmd`, `host.ps1`, `installa.ps1`,
   `disinstalla.cmd` e `SumatraPDF.exe` 3.6.1 (firmato «Krzysztof Kowalczyk», Certum, SHA-256
   `719F689B34F47BE8CA105CE8484948474DAFDE0E106BAB599E4A89326070C3D0`). Le regole sugli script
   valgono anche per i `.cmd`: senza `host.cmd` ogni stampa finisce «l'aiutante di stampa si è
   chiuso senza rispondere».
2. **Script PowerShell.** `host.ps1` e `installa.ps1` di quella cartella in modalità
   FullLanguage, anche se un criterio di gruppo impone `AllSigned` (o firmarli con il
   certificato aziendale).
3. **Chrome/Edge.** Se `NativeMessagingUserLevelHosts` è disattivato o `NativeMessagingBlocklist`
   (nei modelli di criteri vecchi `NativeMessagingBlacklist`) contiene `*`: aggiungere
   `it.psassist.stampa` a `NativeMessagingAllowlist`. Se necessario,
   registrarlo in HKLM, cioè `HKLM\SOFTWARE\Google\Chrome\NativeMessagingHosts\it.psassist.stampa`
   (e la chiave equivalente sotto `Microsoft\Edge`), con il percorso del file
   `it.psassist.stampa.json`.
4. **Prompt dei comandi.** Chrome avvia l'aiutante sempre con `cmd.exe`. Il criterio «Impedisci
   accesso al prompt dei comandi» non deve bloccare anche gli script batch: `DisableCMD` = 2,
   oppure nessun criterio.
5. **Antivirus/EDR.** A ogni stampa è normale questa catena: `chrome.exe → cmd.exe /d /s /c
   …\PSAssist\stampa\host.cmd → C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe
   -NoLogo -NoProfile -NonInteractive -InputFormat None -ExecutionPolicy Bypass -File
   …\PSAssist\stampa\host.ps1 chrome-extension://<id>/ → SumatraPDF.exe -print-to "<stampante>" -print-settings
   "<opzioni>" -silent %TEMP%\psassist-<guid>.pdf`. Chiedo di metterla in esclusione, così da
   non generare allarmi né blocchi.
6. **Download.** Se il proxy lo blocca, fornirmi `SumatraPDF-3.6.1-64.zip` (SHA-256
   `98B33A518D42986856D225064B0CD2D3643ECF78CBF84AB873D26CC51877A544`), che arriva da
   `www.sumatrapdfreader.org` e poi da `files.sumatrapdfreader.org`.
7. **Ponte (rete), solo se si usa l'iPhone.** Consentire dal browser una WebSocket in uscita verso
   `wss://ekg-atlas.whirly.workers.dev/ponte/ws` (TCP 443), con l'upgrade WebSocket attraverso
   il proxy. È un indirizzo `*.workers.dev` (Cloudflare): molti filtri web lo bloccano per
   categoria, va consentito questo nome. È una connessione sola e lunga (finché il gestionale è
   aperto, per ore; e 2 minuti dopo) con un battito ogni 30 secondi (~60 byte); a gestionale chiuso,
   e di notte, nessuna connessione. Va lasciata senza un limite di durata inferiore a un'ora e, se
   possibile, esclusa dall'ispezione TLS: il contenuto è comunque cifrato da un capo all'altro.
   Con le stazioni di stampa dell'infermeria, una connessione in più per stazione collegata (fino a
   quattro), allo stesso indirizzo e con lo stesso battito.

## Se non funziona: i blocchi noti

`installa.cmd` li cerca da solo e li dice tutti insieme, uno per riga, con che cosa chiedere
all'IT (i punti qui sopra).

- **Un criterio che impone `AllSigned`**: nessuno script di PS Assist parte. `installa.cmd` lo
  dice prima di cominciare. → punto 2.
- **PowerShell in modalità limitata** (AppLocker/WDAC con regole sugli script): l'aiutante non
  potrebbe rispondere. → punti 1 e 2.
- **Chrome o Edge che non accettano aiutanti dell'utente** (`NativeMessagingUserLevelHosts`
  disattivato, o `NativeMessagingBlocklist` con `*`): la pagina Impostazioni → Stampa automatica dice «non installata»
  (o «Chrome non permette di usare l'aiutante di stampa») anche dopo «Fatto», e la stampantina
  lo ripete. Si vede in `chrome://policy`. → punto 3.
- **Il prompt dei comandi vietato anche agli script** (`DisableCMD` = 1). → punto 4.
- **SumatraPDF che non parte** dalla cartella dell'utente. → punto 1.
- **Il download bloccato** dal proxy: `installa.cmd` lo dice, coi due indirizzi e l'impronta,
  insieme agli altri blocchi. Scarica lo zip col browser, lascialo in Download e rilancia
  `installa.cmd`. → punto 6.
- **L'antivirus che ferma l'aiutante a metà**: la stampa dice «l'aiutante di stampa si è chiuso
  senza rispondere» con **esito sconosciuto** (il foglio può essere uscito), o «non è partito
  (Windows l'ha bloccato)». → punto 5.

In tutti questi casi PS Assist continua a funzionare come prima, col dialogo di stampa.
