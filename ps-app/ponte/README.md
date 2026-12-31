# Ponte — il pannello sull'iPhone

Il medico lascia il PC per qualche minuto (al massimo una ventina) e dal telefono, anche in 5G,
vuole: **vedere i pazienti**, **gli esiti** di uno (valori e referti), **ordinare esami**, scrivere
**una nota o un promemoria**. Il Ponte fa esattamente questo, e niente di più: tutto succede sul PC
dell'ospedale, con l'estensione e le pagine del gestionale di sempre; il telefono è un telecomando
cifrato.

```
 iPhone (Safari)                il Worker di EKG Atlas (workers.dev)     PC dell'ospedale (Chrome)
 /ponte/  app  ── wss:443 ──►   /ponte/ws  ripetitore  ◄── wss:443 ──   estensione: la presa nel documento
                               (un Durable Object per stanza:            │ fuori schermo, le chiavi nel
                                passa byte cifrati, non li legge,        │ service worker
                                non li tiene)                            ▼ chrome.tabs.sendMessage
                                                                        una scheda del gestionale:
                                                                         il codice di sempre
```

## Per il medico

**Una volta sola.** Sul PC, nel pannello: **⋯ → iPhone → Associa l'iPhone**. Compare un QR,
con accanto un **codice di sei cifre** («482 913»): lo inquadri dall'app PS Assist (**⋯ → Scansiona il QR**; con la Fotocamera
solo se l'app non è sulla Home) e
si apre il pannello, già collegato, e per un momento lo stesso codice («Associato · codice 482 913»: dopo
non serve, e non si vede più). L'associazione
**non scade**: dura finché non la togli (**«Scollega l'iPhone»** sul PC, ⋯ → iPhone; **«Scollega»** nel ⋯ del telefono — due tocchi: il primo
arma, «Scollego? Tocca di nuovo: servirà un QR nuovo», e un doppio tocco per sbaglio non vale —, o un QR nuovo), e vale per **quel telefono solo**: il
primo che entra. Un altro telefono che inquadra lo stesso QR si sente dire «Il PC è associato a un
altro telefono», con **«Usa questo telefono»**: due tocchi (il primo arma, «Usa questo telefono? Tocca
di nuovo»; un doppio tocco per sbaglio non vale) e quel telefono diventa l'associato (il primo esce,
come con «Scollega l'iPhone» e un'associazione nuova; resta senza scadenza). Niente codice da ricordare: lo può
chiedere solo un telefono che ha la chiave del QR. Capita soprattutto col proprio telefono: il QR
aperto con la Fotocamera (Safari) e poi l'icona della Home, che ha una memoria sua. Sul PC la pagina ⋯ → iPhone dice
«iPhone cambiato alle 14:32». Il QR si rivede con «Mostra il QR» solo nei primi due minuti e solo finché nessun
telefono è entrato; dopo, «Associa» ne fa uno nuovo (e il telefono di prima esce). Conviene
aggiungerlo alla schermata Home (Condividi → Aggiungi alla schermata Home): l'icona riapre il pannello.

Il QR si inquadra anche **dall'app**: **⋯ → 📷 Scansiona il QR**, sempre,
e senza un'associazione buona (nessuna, QR scaduto, chiusa, revocata, o un altro telefono al suo posto,
e accanto a «Riprova» quando il PC non è raggiungibile) un bottone **«Scansiona il QR»**: apre la fotocamera
nella pagina. Un QR solo per tutto: il QR dice che cos'è — un PC o una
stazione di stampa. Serve
all'app della schermata Home, che ha una memoria sua: il QR letto con la Fotocamera si apre in Safari,
e lì la chiave non arriva. Senza fotocamera: «Fotocamera non disponibile: inquadra il QR con la
Fotocamera dell'iPhone».

Il link del QR vale per il primo scambio solo pochi minuti (5) e una volta sola: dopo, serve un QR nuovo.

**Più PC per telefono** (3.96.4, al più 5). Il telefono lavora con **un** PC alla volta, e ne ricorda fino a cinque: il QR
di un altro PC si **aggiunge**, chiedendolo prima («Aggiungo «Box 3»?», col codice da guardare sul PC); lo stesso PC
inquadrato di nuovo rifà solo la sua riga. Ogni PC ha la **sua chiave**: una non apre gli altri. Restano tutti finché non
li scolleghi (3.96.7: l'app chiusa, un PC spento per giorni, un QR nuovo — nessuno se ne va da sé); quale usare si sceglie
in **⋯ → Dispositivi** («Usa questo»), e, aprendo l'app, se quello di sempre non risponde e un altro è acceso, il telefono
passa a quello da solo (più sotto, «Il PC da usare»). Per riga, «Scollega» toglie quel PC con **due tocchi** («Scollego?
Tocca di nuovo»).

Il **PC di sola lettura** (la build mini fino alla 3.87, 👁️) non c'è più: dalla 3.88 la mini è solo
[stazione di stampa](#la-stazione-di-stampa). Dalla 3.90 l'app del telefono non ne ha più traccia: una
riga di un PC di sola lettura rimasta sul telefono se ne va da sola all'apertura, con la sua chiave; il
`kind` che un PC dice al saluto non conta (un PC 3.87 ancora di sola lettura rifiuta le scritture da sé).

**Poi.** Apri il pannello dall'iPhone: si collega da solo, niente QR. L'elenco si rilegge
da solo ogni volta che torni sull'app («Aggiornato alle 14:32»), e se eri su un paziente anche i suoi
esiti (un referto arrivato intanto): riletture che l'app fa da sé, e che non tengono aperta la
sessione. Vedi:

- **Pazienti** — in una carta sola chi è in lista e chi è nella stanza (col suo posto), gli episodi
  precedenti a parte; la striscia del triage, la nota, il promemoria più vicino, e lo stato della riga
  del tabellone del PC (`stato`: il cuore, quello che aspetta per tipo col suo tempo o ✓, il pallino
  del letto, «letto alle …» nel titolo; niente se il PC non sa). Il nome non si tronca
  mai: il posto e il promemoria vanno a capo.
- **Il paziente** — in testa il nome intero, l'età e il posto: «ROSSI MARIO · 77 anni · OBI 2» (su
  un episodio precedente lo dice sotto; due pazienti con lo stesso nome hanno il ⚠ e il segno che li
  distingue, come nell'elenco: «⚠ ROSSI MARIO · …9001 · 77 anni · OBI 2»). Sotto il nome, su ogni scheda, le **allergie** con le parole del PC («Allergie: nega», «non compilate»,
  «non lette», o il testo, in rosso; anche nel riepilogo della Terapia — e rilette con la cartella: aperta,
  riletta o salvata dal telefono, la riga dice quello che dice il campo Allergie) e il **Da fare** in una riga —
  «○ 11:30 ecg di controllo · +2» (senza voci, «○ + nota»): un tocco apre la lista del paziente con
  il campo «+ nota». Poi le schede **Richieste · Esiti · Cartella**, nell'ordine del PC (resta
  quella che hai scelto l'ultima volta; la prima volta gli Esiti), ognuna col suo colore: Richieste blu,
  Esiti verde-acqua, le altre neutre.
- **Esiti** — la tabella dei Valori che il PC ha per quel paziente, con l'ora in cui il PC li ha letti
  («Letti sul PC alle 08:02», in ambra dopo un'ora; «● 3 nuovi» = i valori nuovi dall'ultima volta che il medico li ha guardati sul PC, e «nuovo» sui referti non ancora aperti; una colonna con valori parziali lo dice
  nella testata: «07:28 · parziale»), e i referti, col testo di quelli già letti sul PC — e di un ECG o
  di una radiografia che il PC ha salvato ma la cui pagina se n'era già andata, letto lì dalla copia
  salvata —; quelli del laboratorio (emogas, emocromo…) a parte, in fondo, sotto «Laboratorio» (con la
  tabella dei valori non ci sono: quello che dicono è già lì). Mai aperto sul PC: una riga, «Mai aperto
  sul PC: niente di salvato.». **↻ Rileggi** fa sul PC il «⭳ Carica i valori» di sempre, in una scheda
  di sottofondo che si chiude da sola — i valori e poi i referti non ancora caricati — e porta qui il
  risultato, tutto con una risposta. Un referto che il PC ha **salvato come PDF** ha un tasto «PDF»: il
  telefono lo chiede a pezzi (comando `pdf`, ~390 KB l'uno, una risposta per pezzo) dentro la stessa
  sessione cifrata, li ricompone controllando la misura e il «%PDF», e lo apre nel visore del
  telefono da un `blob:` in memoria — mai su disco (né localStorage, né Cache, né IndexedDB), mai da
  un indirizzo di rete, mai nel service worker dell'app; il blob si revoca a finestra chiusa, al PDF
  dopo, uscendo. Il PC offre solo copie salvate per lo stesso episodio di cui si è guardato di chi
  sono (`chi` sulla copia, da qualunque scheda: una copia ripresa nasce senza) e che non sono di un
  altro paziente (è leggendole che lo si scopre, e la copia si toglie) — anche di una TC o di una
  visita, il cui testo non si legge: una mai guardata la guardano gli esiti stessi, dalla copia —, e
  dà solo quelle offerte nella sessione (`ponteCopia` rifiuta le altre). Oltre 15 MB: «PDF troppo grande: aprilo sul PC».
- **Richieste** — il quesito (i tre pacchetti in testa, e i quesiti che sul PC hanno imparato il loro pacchetto), i profili e gli esami, in pillole che vanno
  a capo (alte almeno 44 pt; scelto = pieno). Accanto al nome di un esame, come nelle Richieste del PC e con
  le stesse parole: **«✓ 11:40»** le richieste già tornate (verde), **«40′»** quella in attesa (ambra, rosso
  oltre la seconda soglia), grigio con «letto 11:02» se la lettura è vecchia — un doppione si vede prima di
  sceglierlo. Il PC lo manda col catalogo (`ultimi`, per paziente), riletto aprendo le Richieste e quando
  un ordine del telefono finisce; i minuti li conta il telefono. Con quesito mancante il bottone resta spento, ma un
  tocco porta il cursore sul quesito. Il
  bottone chiede conferma **col nome intero, l'età e il posto** («Ordino 2 esami per ROSSI MARIO ·
  77 anni · OBI 2? Tocca di nuovo»; per un omonimo «⚠ Ordino …», col segno); un secondo tocco entro
  800 ms (un doppio tocco per sbaglio) non conta. Poi l'ordine fa sul PC il giro di sempre — la scheda dell'ordine,
  tutti i controlli, la conferma provata. Il telefono dice a che punto è («esame 2 di 6») e come
  finisce, con le parole che `bg.js` scrive per la striscia del PC (`pubblico`) — tranne dove al
  telefono serve un'altra frase: «Confermata · etichette al PC» invece di «Etichette NON stampate · tocca Stampa», «Etichette
  forse stampate: guarda Zebra ZD421 prima di ristamparle dal PC» invece del perché tecnico. Il
  titolo della carta è una delle tre parole di un ordine — «Confermata», «Da controllare», «Non partita» — e sotto la stampa («Stampato su Zebra ZD421», «Mandato a Zebra ZD421» in ambra),
  l'ora c'è una volta, e una carta finita bene se ne va da sola dopo due minuti. Un ordine
  finito male resta in fondo alla lista, e in testa alla pagina di ogni altro paziente
  («Non partita · BIANCHI ANNA»: toccalo e sei sul paziente), finché non lo chiudi con ✕. La carta
  nomina i suoi esami, in breve («TROPONINA US, EMOCROMO POC»): due ordini dello stesso paziente
  non sono due carte uguali. Se la stazione di stampa non risponde, la carta ha **Stampa sul PC**: lo
  stesso tocco di «Stampa qui» sul PC, una volta (solo se il PC stampa da solo; mai per un foglio «forse stampato»: si guarda lì). E se il PC non ha la
  stampa automatica, Ristampa, 🖨️ e Stampa PDF verso il PC sono spenti e lo dicono prima del tocco
  (`catalogo.stampa.auto`); impostata o tolta sul PC, il telefono collegato lo sa subito (l'evento
  `stampa`), senza riaprire.
  Sul PC la striscia dell'ordine dice **«dall'iPhone»**. La radiologia, come
  dal pannello, si conferma e si stampa da sola: un secondo ordine, dopo quello del laboratorio — e il laboratorio è un
  ordine per erogatore (POC, Urgenze…), come dal pannello: il gestionale non ne vuole due nella stessa richiesta. Su un episodio precedente
  non si ordina («Episodio precedente: per ordinare apri quello di oggi»); a un paziente dimesso sul
  PC non arriva niente («Dimesso sul PC: niente inviato»).
- **Se la rete perde la risposta** (ascensore, 5G): il telefono non sa se l'ordine è partito, e lo
  dice — «Non so se l'ordine è partito: controlla qui sopra prima di rifarlo». La selezione se ne va
  e il bottone aspetta che il PC dica a che punto sono gli ordini. Se intanto il telefono si è
  ricollegato e vede l'ordine nato sul PC, il bottone smette di aspettare e l'allarme non c'è: lo
  dice già la carta. L'ordine ha un numero fatto dal
  telefono quando arma «Conferma»: rimandato, è lo stesso ordine, e il PC lo manda una volta sola.
- **Senza rete** «Conferma e stampa» resta usabile: l'ordine va **in coda** («In coda · 0:24», il conto
  alla rovescia) e parte appena torna il collegamento. Se non parte entro **30 secondi dal tocco**
  scade: il telefono non lo rimanda più, la carta dice «Scaduta: non inviata» (toccata, la scelta torna
  e il bottone chiede di nuovo conferma). Lo controlla anche il PC: l'ordine porta l'ora del tocco
  sull'orologio del PC (il telefono misura lo scarto fra i due orologi al saluto, e lo tiene in
  memoria), e arrivato più di 30 secondi dopo — trattenuto per strada, rimandato tardi — non si fa.
  Uno arrivato in tempo va come sempre.
- **Cartella** — la terza scheda: Anamnesi, Anamnesi remota, Farmaci, Allergie, Esame obiettivo,
  come li ha letti il PC dalla pagina del paziente («Letto sul PC alle 08:02», in ambra dopo un'ora;
  **↻ Rileggi** la rilegge). Si scrive un campo solo se la pagina lo lascia scrivere (né `readonly`
  né `disabled`, né `JPSOReadonly`: l'esame obiettivo di un altro medico, per esempio, si legge e
  basta). Scritto qualcosa, compare un **Salva** solo, in fondo: «Salvo sul PC…», poi «Salvato» o
  il perché. Se intanto il testo sul PC è cambiato: «Cambiato sul PC: ricarica», e non parte niente;
  se il medico ha un testo non salvato in quella pagina sul PC: «Sul PC c'è un testo non salvato in
  questa pagina». Una pagina di quel paziente aperta sul PC si ricarica da sola (era di prima: il suo
  «Conferma» rimanderebbe i testi vecchi); se intanto qualcuno ci ha scritto, no — si perderebbe —: dice
  «Aggiornato dal telefono · Ricarica», e il suo «Conferma» è fermo (niente inviato, e lo dice) finché
  non la si ricarica.
- **Nota e promemoria** — la nota del paziente (si salva uscendo dal campo) e i promemoria
  («11:30 tropo», «tra 2h ECG»): sul PC sono voci di **Da fare**, la lista del pannello. La nota è
  la prima voce aperta senza ora (scritta cambia quella, o ne fa una in cima; vuota la toglie), i
  promemoria le voci aperte con l'ora. **✓ Fatto** aspetta 5 secondi, con **Annulla**, prima di
  spuntarlo sul PC.
- **Scansiona il QR** (⋯) — il QR di una [stazione di stampa](#la-stazione-di-stampa):
  una carta con il suo nome e il codice, **Collega**, «Collegata al PC». Sopra «Conferma e stampa»,
  poi, «Stampa: PC · Infermeria»: parte dalla scelta del PC e **si ricorda**, per ogni PC associato (sul
  telefono, `psassist.ponte.dove.v1`) — l'ultima toccata vale per ordini, ristampe, «Stampa PDF» e il
  🖨️ dei referti. Senza stazione la scelta non c'è.
- **Richieste fatte** (in fondo alle Richieste) — tutte le richieste che la pagina del paziente sa
  stampare, anche quelle non fatte da PS Assist, ognuna con **Ristampa**: etichette e foglio, dove
  dice «Stampa: PC · Infermeria», con le parole di un ordine («Stampato su …», «Infermeria non
  risponde»). Se la richiesta ha etichette **e** foglio, il tocco apre la scelta **🏷️ Etichette ·
  📄 Foglio · Entrambi** (`quali`); con un genere solo stampa subito. Un doppio tocco è una ristampa
  sola. Solo stampa: niente Conferma, niente Registra.
- **🖨️ su un referto PDF** (Esiti) — stampa quel referto, dalla copia salvata sul PC, dove dice
  «Stampa: PC · Infermeria» (comando `stampaReferto`). Una stampa alla volta, nella stessa carta di «Stampa PDF».
- **Stampa PDF** (⋯) — un PDF del telefono esce dalla stampante A4 del PC, con la stampa
  automatica (mai un dialogo: davanti al PC può non esserci nessuno; senza, «Sul PC la stampa
  automatica non è impostata»). Mentre va, «Invio… 40%»; poi le parole del PC: «Stampato su HP
  LaserJet A4», «Mandato a …» in ambra, o l'errore. Al massimo 15 MB. Sul PC il registro del ponte
  dice «PDF dall'iPhone stampato su …».
- **Registrazioni** (⋯) — gli zip che il PC ha salvato (⋯ → Registrazioni sul PC: registrate a mano, o
  automatiche dopo un ordine finito male), già anonimizzati e controllati: quando, quanto, a mano o
  automatica e perché, «controllo superato» o «restano N dati da controllare». Niente pazienti.
  **Scarica** lo chiede a pezzi (comando `registrazione`, ~390 KB l'uno, come i PDF dei referti) dentro la
  stessa sessione cifrata, li ricompone controllando la misura e l'intestazione dello zip e lo tiene
  in memoria (mai su disco) finché la sessione è aperta; poi **Condividi…** apre il foglio di
  condivisione di iOS (`navigator.share` con il file: per mandarlo all'app di Claude), o, dove non c'è,
  **Salva** lo scarica come un file. Al più 100 MB («Troppo grande per il telefono: scaricala sul
  PC»). **Cancella** chiede «Cancello dal PC? Tocca di nuovo» e la toglie dal PC. Il PC dà e
  cancella solo quelle elencate nella sessione; il registro del ponte annota elenco, scarico e
  cancellazione.
- **Dispositivi** (⋯) — prima le **postazioni infermiere** (le stazioni di stampa dei PC di questo telefono), poi i
  **PC associati a questo telefono**, una riga ciascuno, l'attivo in cima — anche quando è uno solo (3.96.7). Un PC: il
  nome, la versione di PS Assist, e com'è adesso — «Collegato ora» (la sessione viva), «Acceso ora» (la sonda di poco fa),
  «Spento · visto acceso l'ultima volta ieri alle 14:32» (l'ultimo messaggio vero che il telefono ha avuto da lui: la
  risposta al saluto, una risposta, la sonda — mai il «c'è» del ripetitore da solo; «non ancora visto» se mai) —, come sta
  («attivo», «silenzioso da 3 giorni», «non aggiornato (fermo alla 3.95.4)») e il suo ultimo aggiornamento («aggiornato da
  solo ieri alle 08:12 (3.96.6 → 3.96.7)»), con **Usa questo**. Ogni riga (un PC, una postazione del PC in uso, un altro
  PC del registro; le stampanti no) trascinata a sinistra scopre **Dimentica** (3.96.8): un PC se ne va dal telefono con
  tutto quello che il telefono ne teneva, e lo sa (`scollega`; se non risponde, lo si dice) — e il PC toglie anche la sua
  chiave dei pin e la copia in chiaro, se il telefono ha mostrato la stessa chiave (3.99.4: [i pin](#i-pin-da-rivedere)); una postazione la scollega il
  PC (`stazioneScollega`); un altro PC si nasconde qui finché non si associa di nuovo. Un PC del telefono, o una Stampa
  Infermeria del PC in uso, scopre anche **Disinstalla** (3.96.9): un foglio con la conferma, poi `disinstalla` (al PC,
  nella sessione o in una breve) o `stazioneDisinstalla` (al PC in uso, che la passa alla stazione nel canale della coppia:
  `disinstalla`, poi `disinstallaEsito`); il PC risponde sì e poi manda i passi come evento `disinstalla` (`{passi:
  {ricevuto, registro, disco, dati, pagine?, chrome}, fine?}`). Una postazione: che cosa è (Stampa
  Infermeria, o un PC intero che fa da stazione), la versione, «viva ora» o l'ultimo segno di vita, come sta («attiva»,
  «silenziosa da N giorni — spenta o disinstallata, non lo so», «non aggiornata…»; «disinstallata» SOLO se andandosene
  l'ha detto al suo PC: la Stampa Infermeria che si toglie da sola, ricordata 7 giorni), l'ultimo aggiornamento, l'ultimo
  foglio, quando si toglie da sola. Il PC della sessione lo dice nella sessione; gli altri il telefono li prova con una
  **presa breve per PC** che si chiude subito (la sonda: il saluto cifrato con la sua chiave, senza una sessione dopo) —
  aprendo l'app e tornandoci (al più una al minuto per PC), aprendo questa pagina (riaperta entro 20 secondi, la
  risposta di prima) e ogni 30 secondi finché resta davanti: mai in sottofondo, perché ogni presa sveglia il ripetitore.
  Sul PC la sonda non cambia niente (né il registro del ponte, né l'associazione, né la sessione, né la pagina iPhone).
  Sotto, **Altri PC con PS Assist**: le righe del [registro dei PC](#il-registro-dei-pc) che non sono di questo telefono
  («PC medico», «Postazione infermieri», «Lettura e stampa» per una mini 3.87 che si annuncia ancora; «senza nome (AB12)»
  un PC a cui nessuno l'ha dato), con «Associato a un altro telefono» o «Non associato» quando si sa, e quando si è
  annunciato. Sotto, **«N nascosti · Mostra»**: le righe tolte con «Dimentica» — un altro PC, o un PC di questo telefono e le
  sue postazioni —, ognuna con «Rimetti nell'elenco» (sul telefono solo impronte opache). Il registro si legge solo con
  Dispositivi davanti: aprendolo, tornando sull'app, e quando l'elenco ha più di 3 minuti (non riuscito: di nuovo dopo un
  minuto); una lettura che non riesce lascia l'elenco di prima con «Elenco delle HH:MM — non aggiornato: <perché>» — la
  rete, il server, o l'orologio dell'iPhone a più di 5 minuti da quello del ripetitore (lo dice l'intestazione `Date` del 403).
- **Il PC da usare** (3.96.7) — aprendo l'app, o tornandoci, ci si ricollega da sé al PC usato per ultimo; se quello non
  risponde in 6 secondi (12 se il ripetitore dice che c'è: il saluto sta arrivando) e un altro PC di questo telefono è
  acceso, si passa a quello — fra gli accesi, il più recente usato (l'ultima sessione) — e lo si dice una volta:
  «Collegato a «Box 3» — «Box 7» non risponde». Mai con un invio in corso (si aspetta che finisca, al più un minuto), mai
  sotto chi sta scrivendo o scegliendo (esami scelti, la cartella, un foglio aperto, il ⋯, Dispositivi): lì solo l'avviso,
  con «Usa «Box 3»». Al più un cambio da sé al minuto. Il paziente dov'eri si riapre sul PC nuovo, se lui lo ha.
- **Da rivedere** (⋯, e il 📌 nella testata di un paziente) — i [pin](#i-pin-da-rivedere): un paziente da
  rivedere fra qualche giorno, con una nota. Si leggono anche col PC non raggiungibile; il 🗑️ di una
  riga lo toglie.

Il **⋯** tiene solo quello che non c'è altrove: i PC (con due o più), **Stampa PDF**, **Etichetta**,
**Scansiona il QR**, **Dispositivi**, **Da rivedere**, **Registrazioni** e **Scollega** (due tocchi: la
chiave di questo PC via dal telefono, servirà un QR nuovo).
L'elenco si rilegge da solo a ogni ritorno sull'app, e la sessione finisce da sola: niente «Aggiorna»,
niente «Chiudi sessione».

Di notte l'app è scura, come il telefono. Ogni bottone è grande almeno 44 punti. Sul telefono c'è
solo quello che serve: niente etichette di sezione, conteggi o testi di contorno (vedi «L'app del
telefono», più sotto).

**Sul PC si vede.** Finché una sessione è aperta, in ogni scheda del gestionale — pannello aperto o
ridotto a pill — c'è **«iPhone collegato · Scollega»**: chi passa davanti al PC lo sa, e con un tocco
la chiude. Ogni comando del telefono finisce nel **Registro** del pannello («iPhone · ordine di 2
esami per ROSSI MARIO…»), e la pagina ⋯ → iPhone ha il registro del ponte (sessioni aperte e
chiuse, comandi, un altro telefono rifiutato).

**La copia sul telefono (3.94.3, decisione del medico).** Aprendo l'app non c'è più «Mi collego al PC…»: si vede
subito l'ultima copia di quello che il PC ha mandato — l'elenco (pazienti, aree, posti, triage, Da fare), la mappa
se c'era, le copie degli esiti dei pazienti aperti (coi testi dei referti) e il paziente dov'eri —, e intanto ci si
collega. In testa un'icona dice il collegamento, con tre forme: un anello che gira (mi collego), un punto pieno
verde (collegato), un anello vuoto ambra (non collegato: PC non raggiungibile, senza rete, gestionale chiuso o da
riaprire, sessione chiusa — un tocco riprova e dice perché); con la copia, accanto, «dati delle HH:MM». Appena il
PC risponde i suoi dati prendono il posto della copia, mai fusi. La copia è in sola lettura: quello che vuole il
PC, toccato, prova a collegarsi (al più 8 secondi) e se ci riesce va avanti, se no «PC non raggiungibile: niente
fatto» — mai in coda per dopo. Sta nella cassa del telefono (IndexedDB, «copia:<PC>»), cifrata (AES-GCM) con una
chiave non estraibile che sta lì accanto, di UN PC: passando a un altro PC si vede solo la sua. Vale 12 ore
dall'ultima risposta del PC, poi si cancella da sé; si cancella anche scollegando quel PC dal telefono, quando il
ponte non riconosce più il telefono (4403), quando il PC ha fatto «Dimentica i dati…», e con **⋯ → Cancella i
dati salvati** (due tocchi: tutte, con la chiave; non si risalva fino alla sessione dopo). Senza IndexedDB
niente su disco.

**Quello che il medico ha aperto (3.95, decisione del medico).** Nella copia restano anche i PDF dei referti aperti
con «PDF» e le radiografie viste con «Vedi»: i byte come sono arrivati dal PC, mai scaricati da sé per riempirla.
Uno per riga nella cassa, «copia.file:<PC>:<episodio>:<p|i>:<id>» (il referto; per una radiografia un'impronta di
chi è — referto, titolo, ora —, mai il gettone della sessione), cifrati con la chiave della copia e con la riga nei
dati autenticati: sotto un altro PC o un altro episodio non si aprono. Un indice in chiaro («copia.indice»: l'ora
d'arrivo e la misura, niente del contenuto) tiene i tetti: 12 ore dall'arrivo, al più 40 file e 150 MB in tutto
(oltre, via i più vecchi); una cassa piena non dice niente, quella copia semplicemente non c'è. Si cancellano con la
copia (scollegando quel PC, 4403, «Dimentica i dati…» del PC, «Cancella i dati salvati») e quando il paziente non è
più nell'elenco del PC. «PDF» e «Vedi» li aprono da lì, con o senza PC, senza chiederli di nuovo al PC («copia
delle HH:MM»); «Ricopia» rifà la radiografia dal PC. Senza la copia, senza PC: come sempre (prova a collegarsi,
poi «PC non raggiungibile: niente fatto»). La cartella e la terapia lette non si tengono: riaperte, il PC le
rileggerebbe da sé (la terapia aprirebbe la sua pagina senza un tocco).

**La sessione finisce** dopo **3 minuti senza comandi del medico** (quello che l'app chiede da sé —
rileggere l'elenco, gli ordini — non conta; un tocco con l'app davanti sì (anche quello che comincia a
scorrere; uno «scroll» da solo no: lo fa anche il ridisegno, che rimette la mappa dov'era), al più uno al
minuto: `tocco`, che sul PC sposta l'orologio dei 3 minuti e basta — il telefono in mano non si chiude, uno
lasciato lì sì), con «Scollega» sul PC,
con la revoca, se l'estensione o il browser si riavviano (il service worker che Chrome ferma e riavvia no: la
sessione continua), o se **una scheda del gestionale torna
alla pagina d'accesso** (senza il gestionale il ponte non fa niente). Il telefono lo dice («Sessione
chiusa», «Il gestionale sul PC è tornato alla pagina d'accesso») e cancella dallo schermo tutto quello
che sapeva dei pazienti, avvisi compresi — tranne per i 3 minuti e l'estensione riavviata (3.94.3): lì quello che
si vedeva resta come copia, l'icona dice «non collegato», e al primo tocco o tornando sull'app ci si ricollega; **Riapri** ne apre un'altra
con un tocco, senza QR. Chiusa per i 3 minuti, tornando sull'app (o se lo era già in sottofondo) se ne
apre un'altra da sola, senza passare da «Sessione chiusa»: ricollegarsi è questione di un attimo. L'estensione
del PC riavviata (Chrome, il PC che dorme, un aggiornamento) non la chiude nessuno: il telefono se ne accorge al
primo messaggio e si ricollega da solo, senza «Sessione chiusa». In tutti e due i casi, se eri su un
paziente, si riapre lì, sulla stessa scheda: del paziente resta in memoria (mai su disco) solo quale era e la
scheda, e si riapre solo dopo che il PC ha risposto e se è ancora nel suo elenco — da sé, non un tocco: la sua
pagina sul PC non si apre per questo (niente «apri»), e i 10 minuti fra una lettura da sé e l'altra valgono
anche dopo il ricollegamento. L'associazione resta: rientrato nel gestionale, o riaperto il browser del PC,
il telefono riprende con la stessa chiave. **«Scollega l'iPhone»** (sulla pagina ⋯ → iPhone, due tocchi)
e la chiave di quel telefono non apre più niente: per rientrare serve un QR nuovo.

Il pannello aperto su un altro telefono o in un'altra scheda prende il posto di questo, che si ferma
(«Aperto su un altro dispositivo · Riprendi qui») e non fa a gara per riprenderselo.

Per scelta del medico non c'è un secondo sblocco (Face ID) dentro l'app: il telefono è sempre con
lui e si sblocca già col suo Face ID; basta avere la chiave del QR.

## Messa in servizio (una volta)

**1. L'indirizzo del ponte** si scrive una volta, in `ps-app/ponte/host.txt` (una riga, il nome del
Worker di EKG Atlas: `ekg-atlas.whirly.workers.dev`), e `npm run dist` lo fissa nell'estensione
(`extension/ponte-host.js`, generato da `tools/build.mjs`). Nessuna pagina lo può cambiare: non c'è un
campo da riempire, e chi passa davanti al PC non può mandare il telefono altrove. Con `host.txt` vuoto
la pagina ⋯ → iPhone dice «Ponte da configurare». (Per le prove, e solo verso questo
PC, `chrome.storage.local` `"ponte.host"` può dire `http://localhost:…`: vedi «Provare in casa».)

**2. Il ponte si pubblica con il sito EKG Atlas**, nello stesso Worker di Cloudflare:

```bash
# dalla radice del repository
npm install
npm run deploy        # = vite build + wrangler deploy (sito + ponte)
```

Risponde sull'indirizzo `workers.dev` del Worker, lo stesso del sito: niente dominio personalizzato,
niente secondo Worker.

Che cosa entra nel deploy:

| File | Che cosa |
|---|---|
| `worker/index.js` | l'ingresso del Worker: `/ponte/…` al ponte, il resto a `worker/metrics.js` (il gestore di sempre) |
| `worker/ponte.js` | il ripetitore: i Durable Object `PonteStanza` (`/ponte/ws`), `PonteRegistro` (`/ponte/registro`, il [registro dei PC](#il-registro-dei-pc)) e `PonteAppunti` (`/ponte/appunti`, i [pin](#i-pin-da-rivedere)), e i file dell'app del telefono, solo quelli, con le loro intestazioni di sicurezza |
| `worker/ponte-logica.js` | la logica del ripetitore, senza Cloudflare (la stanza, il ruolo, il registro, i pin, i file dell'app): la stessa che usa il ripetitore Node dei test |
| `public/ponte/` | l'app del telefono (`index.html`, `app.js`, `app.css`, `cripto.js`, `jsqr.min.js`, `sw.js`, manifest, icone): Vite la copia in `dist/ponte/` |
| `wrangler.jsonc` | `main: worker/index.js`; i binding `PONTE`, `REGISTRO` e `APPUNTI` e le loro migrazioni `new_sqlite_classes` (Durable Object su SQLite: va anche col piano gratuito; controllato da `ponte-cripto`); `run_worker_first` solo per `/ponte/*` e `/api/*`: le pagine del sito arrivano dai file statici senza svegliare il Worker; i log senza una riga per richiesta (`invocation_logs: false`) |
| `vite.config.ts` | il service worker del sito resta fuori da `/ponte/` (né in cache né nel suo ripiego di navigazione) |

Il sito resta com'era: le sue pagine, il ripiego SPA e `POST /api/metrics` (stessi codici di
risposta di prima). Un file che l'app del telefono non ha, sotto `/ponte/`, è un 404, mai la pagina
del sito. Nell'app pubblica c'è **solo codice**. Sul ripetitore i messaggi dei pazienti passano cifrati e
non restano; **restano**, cifrati da un capo all'altro, i [pin «Da rivedere»](#i-pin-da-rivedere) del
medico (anche con nomi di pazienti: Cloudflare vede solo byte), e il [registro dei PC](#il-registro-dei-pc)
(nessun paziente). Il dettaglio per l'IT: [Che cosa resta su Cloudflare](#che-cosa-resta-su-cloudflare).

**Contro gli abusi.** Il Worker rifiuta una stanza malformata (non 32 cifre esadecimali, o un ruolo
che non è `pc`/`tel` o, per la [stazione di stampa](#la-stazione-di-stampa), `medico`/`stazione`) prima di svegliare un Durable Object, e il ripetitore chiude una presa che
manda più di 1200 messaggi al minuto o oltre 1 MB. (Uno script che apre prese a raffica consuma la
quota giornaliera del piano gratuito, la stessa di `/api/metrics`; una regola di limitazione della
frequenza di Cloudflare vorrebbe un dominio proprio: su `workers.dev` non c'è.)

> Un telefono che aveva già aperto EKG Atlas **prima** di questo deploy ha in memoria il service
> worker vecchio del sito, che risponde a ogni pagina con EKG Atlas: la prima volta che si apre il QR
> può comparire EKG Atlas invece del pannello. Il service worker del sito si aggiorna da solo in quel
> momento: si inquadra di nuovo il QR (o si ricarica) e da lì in poi va.

**Prova la rete** (⋯ → iPhone → «Prova la rete», o `extension/ponte-prova.html`): dal PC
dell'ospedale, con l'estensione vera, sulla strada vera del ponte. Entra in una stanza di prova — un
numero casuale, buttato alla fine — sia come PC sia come telefono, sulla presa `/ponte/ws`, e dice
quanto ci mette ad aprirsi e quanto un messaggio a fare il giro; poi fa l'annuncio al [registro dei PC](#il-registro-dei-pc)
e dice se è riuscito, o perché no (3.99.5: è un POST, un'altra strada della presa). **Tieni aperto 15 minuti** la tiene
aperta con un battito ogni 20 secondi (più spesso del ponte, che ne fa uno ogni 30) e dice quando e perché è caduta, col
codice di chiusura. Nessun altro sito, nessun UDP. «Copia il risultato» lo mette negli appunti con un
blocco **«Per l'IT»**, da mandare così com'è.

## Che cosa vede l'IT

Dal Chrome del PC esce **una** connessione (due con una [stazione di stampa](#la-stazione-di-stampa) collegata, e una dal PC della stazione, uguali): una WebSocket su HTTPS, `wss://ekg-atlas.whirly.workers.dev/ponte/ws`,
**TCP 443**, solo in uscita, che deve passare il proxy (l'upgrade a WebSocket). È un indirizzo
`*.workers.dev` (Cloudflare): molti filtri web lo bloccano per categoria, e va consentito questo nome. C'è solo
**mentre il gestionale è aperto** su quel PC (non sulla pagina d'accesso), con un QR sullo schermo o con un
comando del telefono che lavora, e per **2 minuti** dopo: a gestionale chiuso nessun PC tiene connessioni verso
il ponte, né la notte né a ogni risveglio dell'estensione. Mentre c'è è **una sola sessione TLS, lunga, per
ore**, con un battito ogni **30 secondi** (un piccolo «ping», ~60 byte): non va chiusa per inattività né per
durata; i messaggi veri passano solo quando il telefono o la stampa si usano. Caduta, si riprova sempre più
di rado: da 1 secondo, il doppio ogni volta, fino a 5 minuti fra un tentativo e l'altro, col caso (±50 %); il
conto ricomincia solo dopo una connessione rimasta su 2 minuti. Rifiutata dal ripetitore (codice 4403): niente
nuovi tentativi, e la pagina ⋯ → iPhone dice «Scollegato». Nessuna porta in entrata, nessun UDP, nessun altro host. Dentro il TLS i messaggi sono cifrati
una seconda volta, da un capo all'altro (AES-256-GCM): né l'IT né Cloudflare possono leggerli. Conviene
anzi **escluderlo dall'ispezione TLS**: l'indirizzo della presa porta il numero della stanza (`?r=…`), e un
proxy che ispeziona lo vede — con quello chiunque può occupare il posto del PC (non leggere né scrivere
niente: solo farlo tacere). Il gestionale non vede niente di nuovo: le
pagine che l'estensione apre o legge per un comando sono le stesse, con le stesse richieste, di quando
il medico usa il pannello.

Verso **lo stesso host**, oltre alla presa, partono due tipi di **POST HTTPS** piccoli (testo, senza
cookie né credenziali), niente di nuovo da permettere:

- **`/ponte/registro`** — l'annuncio del PC al [registro dei PC](#il-registro-dei-pc): al più **uno ogni
  30 minuti** di lavoro (sul PC del medico solo con il gestionale o la pagina iPhone aperti; sulla postazione quando
  stampa, legge un paziente o riceve la mappa, o con la sua pagina aperta), più uno subito quando cambia quello che dice
  (un'associazione fatta o tolta, il nome). Al più 48 al giorno per PC. Una postazione accesa che nessuno usa: due al
  giorno, uno ogni 12 ore. Uno non riuscito si riprova, non prima di 5 minuti.
  Sulla pagina ⋯ → iPhone, «Non comparire nella lista» toglie la riga e smette di annunciare.
- **`/ponte/appunti`** — i [pin «Da rivedere»](#i-pin-da-rivedere): una lettura quando il pannello la
  chiede (le pagine aperte entro 30 secondi l'una dall'altra ne fanno una sola), una scrittura a ogni
  pin aggiunto o tolto. Dal telefono: una lettura all'apertura e su «Da rivedere».

### Che cosa resta su Cloudflare

I messaggi del ponte e i fogli della stazione **passano** cifrati e non restano. **Restano**, nei Durable
Object su SQLite del Worker (finché qualcuno non li toglie):

| Che cosa | Dove | Che cosa c'è | Per quanto | Come si toglie |
|---|---|---|---|---|
| **La stanza** di ogni coppia | `PonteStanza`, una per stanza | le chiavi d'entrata (HMAC) di PC, telefono e stazione, per provare chi entra; nessun messaggio, nessun paziente | nessuna scadenza; le sostituisce ogni nuova chiave (un rinnovo, un QR nuovo) | da sole non aprono niente: servono solo a entrare in quella stanza |
| **Il registro dei PC** | `PonteRegistro`, uno | per PC: un numero a caso dell'installazione, il nome del PC, il tipo, la versione, tre impronte opache (SHA-256) e quando si è annunciato; **nessun paziente**, nessun utente del gestionale, nessuna chiave | 7 giorni dall'ultimo annuncio; al più 500 righe | «Non comparire nella lista» (⋯ → iPhone sul PC) |
| **I pin «Da rivedere»** del medico | `PonteAppunti`, uno per medico | **un solo valore cifrato** (AES-256-GCM) con, per ogni pin: cognome e nome, codice fiscale e data di nascita (quando il PC li sa), l'indirizzo della pagina del paziente, la nota e la data; più un numero opaco, la chiave della prova (HMAC: dice chi può leggere e scrivere, non apre niente) e un contatore | **nessuna scadenza**: un pin lo toglie il medico | un pin: 🗑️ su «Da rivedere» (PC o telefono); **tutti**: sul PC ⋯ → **Da rivedere** → **«Elimina tutti i pin…»** (due tocchi): il valore lassù se ne va |

La chiave dei pin la crea il telefono e la danno solo i dispositivi del medico, dentro la sessione
cifrata: **né Cloudflare né l'IT possono leggerli**; senza la chiave non si risale nemmeno al medico.
Una copia in chiaro dei pin resta anche sul PC (`storage.local` dell'estensione, per vederli senza rete):
«Dimentica i dati…» non la tocca (i pin non sono del turno): se ne va, con quella lassù, solo con
«Elimina tutti…» di Da rivedere.

### Il registro dei PC

Ogni PS Assist (PC del medico, stazione di stampa) si **annuncia** al ripetitore (`registro-sw.js`):
il suo nome, il tipo (`pc`, `stazione`; `lettura` per una mini 3.87 non ancora aggiornata), la versione,
un numero a caso dell'installazione e tre impronte opache — della stanza del telefono associato (`tel`),
della stazione dove stampa (`sta`), della stazione che è (`stz`). **Mai pazienti, mai chi è nel
gestionale, mai chiavi, mai il numero della stanza.** Il nome è quello dato all'installazione o in ⋯ → iPhone →
«Questo PC» (mai quello del computer in Windows). Al più ogni 30 minuti, quando il PC si usa: quello del medico solo con una
pagina aperta (mai di notte a gestionale chiuso, mai da un orologio), la Stampa Infermeria quando stampa, quando la Tabella
legge un paziente, a un giro della mappa, con la sua pagina aperta o all'avvio di Chrome. (3.99.5) Solo la Stampa
Infermeria, in più, **un segno di vita ogni 12 ore al più** dalla sveglia dell'aggiornamento: resta installata per
settimane, e ferma usciva dal registro dopo 7 giorni. Un annuncio non riuscito non conta come fatto: si riprova (non prima di 5
minuti), l'ora e il perché dell'ultimo tentativo stanno sotto il nome del PC e sulla pagina della stazione, e un no va
nel Registro. Lo legge solo un telefono associato, provando di avere
la chiave d'entrata di una sua stanza (un HMAC sull'ora), da ⋯ → Dispositivi: così il telefono riconosce i
suoi PC (dalle impronte). **Per intero** (versione, impronte, da quanto, al millisecondo) escono solo le righe
della stanza provata: il PC la cui impronta `tel` è quella stanza, e le stazioni legate a lui dal tag (3.94; con
più PC il telefono prova la stanza di ognuno). Una stanza la può creare chiunque: le altre righe escono solo col
nome, il tipo e `quando` — «adesso» (questa mezz'ora o la prima), «oggi» (24 ore), «giorni» — contato dalla fine
della mezz'ora dell'annuncio, in ordine di fascia e d'impronta: letto a intervalli, non dice quando lavora chi. Una riga
non annunciata da 7 giorni se ne va; il registro tiene al più 500 righe, e il Worker conta gli annunci e le
righe nuove per IP (un IPv6 per il suo /64: così anche le letture e gli id nuovi dei pin). «Non comparire nella lista» (⋯ → iPhone sul PC) toglie la riga e smette di annunciare.

### I pin «Da rivedere»

Un **pin** (📌 sul PC e sul telefono) è un paziente da rivedere fra qualche giorno, con una nota. Sta sul
ripetitore (`/ponte/appunti`, `appunti-sw.js`) **cifrato** con la chiave degli appunti, che il telefono
crea e dà ai suoi PC dentro la sessione cifrata (perso il telefono, un PC la ridà al nuovo). Il
ripetitore vede un numero opaco e byte; le scritture sono compare-and-set (409 se un altro dispositivo ha
scritto intanto: si rilegge, si unisce pin per pin, si riscrive). **La chiave dei pin ha una
generazione**: un numero piccolo accanto a lei (nella cassa del PC e del telefono, e con lei nella sessione
cifrata); senza, 0. Cresce di uno a ogni cambio di chiave per una revoca (qui sotto). **Due chiavi
diverse** non si sostituiscono mai a occhi chiusi: il PC legge le due copie lassù. **Generazioni diverse:
vince sempre la più alta**, da qualunque parte stia — la sua chiave è quella di tutti e due, i pin
dell'altra copia passano dentro di lei (pin per pin: vince la modifica più recente, niente cade), e poi
l'altra copia si toglie; mai si unisce sotto la chiave di una generazione più bassa. **La stessa
generazione** (un telefono nuovo associato prima a un PC che non aveva chiave, e ne ha fatta una; poi il PC
che ha i pin): se una copia non ha pin vince l'altra (nessun pin da nessuna parte: quella del telefono); se
ne hanno tutte e due, si uniscono sotto la chiave del PC. La copia che perde si toglie solo dopo che
l'unione è scritta e riletta, e solo se intanto nessuno ci ha scritto (`elimina` con la versione:
compare-and-set). Il telefono prende la chiave (e la generazione) che il PC gli risponde. Nel Registro:
«pin: chiavi riunite, N pin». Ripetitore non raggiungibile in quel momento: niente cambia, ognuno tiene la
sua, si riprova alla sessione dopo.

**«Scollega l'iPhone», il cambio di telefono** («Usa questo telefono») **e un «Nuovo QR» al posto di
un'associazione che un telefono ha usato cambiano anche la chiave dei pin** (il primo QR di un PC che non
ha mai avuto un telefono, e «Scollega», no): il telefono di prima la ha, e con lei leggerebbe i pin (nome,
codice fiscale, nascita, note, anche quelli futuri) da ovunque, e li potrebbe togliere. Il PC fa una chiave
nuova della generazione dopo, scrive i pin sotto il suo id lassù, li rilegge, e solo allora toglie l'id di
prima; il prossimo telefono che si associa la riceve. Registro: «pin: chiave cambiata, N pin». **Che cosa
garantisce «Scollega l'iPhone»**: l'associazione si toglie sempre, subito — lo spostamento dei pin ha al più 8
secondi; oltre, o senza ripetitore, l'associazione si toglie lo stesso e lo spostamento resta da fare (la
chiave nuova aspetta nella cassa: Registro «pin: chiave da cambiare, ponte non raggiungibile») e si fa alla
prima occasione con un'associazione — una lettura dei pin, o il prossimo telefono che si associa, prima di
dargli la chiave (il nuovo id lassù lo crea solo chi prova una stanza). Fatto lo spostamento, il telefono
revocato non legge più niente da questo PC. **Il limite, onesto**: gli altri PC del medico hanno ancora la
chiave di prima finché non incontrano il telefono nuovo, e intanto ci lavorano come sempre — i pin fatti lì
in quel tempo stanno sotto la chiave di prima, e il telefono revocato li può leggere fino ad allora.
Quando un PC così incontra il telefono, la generazione più alta vince: passa alla chiave nuova, i suoi pin
ci entrano, la copia di prima si toglie e non torna (nemmeno se poi incontra di nuovo l'altro PC). Un
telefono perso associato anche a un altro PC va revocato anche lì. **«Dimentica» (o «Scollega il PC») sul telefono
non è una revoca** (3.99.4): il telefono è quello del medico, e spostare i pin sotto una chiave che ha solo il PC gli
toglierebbe i suoi. Il PC invece toglie la SUA copia — la chiave dei pin e `appunti.copia` — senza spostare niente, e
solo quando non si perde niente: il telefono di quell'associazione gli ha mostrato la stessa chiave (`appuntiChiave`:
segnato accanto alla chiave nella cassa, `tel`) e nessuno spostamento di una revoca è a metà. Se no restano su quel PC
(Registro: «pin: restano su questo PC — il telefono non ha mostrato di avere la stessa chiave»). **Non scadono**: un pin lo toglie il
medico (🗑️), e **«Elimina tutti i pin…»** (sul PC, ⋯ → Da rivedere, due tocchi) toglie anche il valore
lassù. Nel registro del pannello: «pin aggiunto/tolto», mai il nome, la nota o il codice fiscale.

## Come è fatto

**La chiave.** `K`, 32 byte casuali, nasce nel service worker del PC a ogni «Associa l'iPhone». Va
al telefono **solo nel frammento** del QR: `https://ekg-atlas.whirly.workers.dev/ponte/#k=<base64url>&scade=<ms>` (la fine del link, pochi minuti: non dell'associazione) — il
frammento non viaggia mai verso un server. L'app lo legge, lo toglie dalla barra e dalla
cronologia, e tiene `K` in IndexedDB come **CryptoKey non estraibile** (3.87: si usa, i suoi byte non
escono più, nemmeno per uno script del sito) e, in `localStorage`, un numero casuale suo (`dev`), il tipo
e il nome del PC e il numero della stanza — niente di segreto. Sul PC `K` sta nella **cassa** (`cassa.js`:
l'IndexedDB del service worker, CryptoKey non estraibile), mai in `chrome.storage` (che gli script
delle pagine leggono); in `chrome.storage.local` (`ponte.coppia`) restano solo l'id della chiave, la
stanza e i conti. Fino alla revoca, senza scadenza: regge il browser chiuso e riaperto, il logout e il
rientro; la pagina d'accesso del gestionale chiude la sessione, non l'associazione. Il QR si rivede
solo nei primi due minuti e prima che un telefono entri; il primo che entra lega l'associazione al
suo `dev` (`ponte.coppia.dev`), e il PC risponde «no» al saluto di ogni altro — salvo `cambio`, qui sotto.

**La chiave si rinnova (3.87).** Il QR non è una chiave per sempre: alla prima sessione il telefono
manda `rinnova` con la chiave pubblica di un ECDH P-256, il PC risponde con la sua, e da `K` e dal
segreto dell'ECDH (HKDF, «rinnova») nasce `K'`, che il QR non contiene. Il primo saluto con `K'` la fa
diventare LA chiave, sui due lati; `K` resta solo per la **finestra del QR** (5 minuti + 1 dal QR) e
poi se ne va. Una foto del QR, o `K` copiata dopo, non aprono più niente. Le associazioni di prima
(con `K` in `storage.local` o in `localStorage`) si spostano nelle casse al primo avvio e si
rinnovano alla prima sessione, da sole.

Il rinnovo è **legato alla sessione** in cui si chiede: nel sale dell'HKDF ci sono anche i due numeri
del saluto (`nTel`, `nPc`) e il numero della stanza del QR (`PonteCripto.legameDi`; info «rinnova 2»).
Il PC lo fa **solo** nella sessione che segue il QR (nella sua finestra, `coppia.rinnovaOk`) o, per
una coppia migrata dalla 3.86, finché non si è rinnovata; fatto, non si rifà. Il telefono lo chiede
solo da una presa a cui la stanza ha detto «entrato» (ha provato una chiave d'entrata che il PC le ha
dato). Chiesto il rinnovo, il telefono saluta solo con `K'`: una risposta con `K` non la fa buttare
(si resta chiusi verso `K'`), e se `K'` non si salva nella cassa il rinnovo non si fa.

**Rinnovata, la coppia cambia stanza** (rev-s2 P2-1). Nella finestra del QR il PC sta nella stanza del
QR (lì si cambia telefono); fuori, in quella che nasce dalla chiave di adesso
(`chiaviCoppia(K).stanza`). Finché la chiave è quella del QR — o, per una coppia migrata, quella della
3.86 — sono la stessa; rinnovata, il PC passa (una coppia migrata subito, una nuova a fine finestra)
a una stanza che nessuno ha mai visto in un indirizzo, e ci entra per primo: la sua chiave d'entrata e
quella del telefono le registra lui. Il numero di prima, visto negli indirizzi di mesi, non porta più
a nessuno. Il telefono cerca il PC nella stanza più probabile e, se non c'è, nell'altra (sempre più di
rado); trovato nella stanza nuova, resta lì.

*Una via più forte, per dopo.* Si potrebbe far nascere la stanza dalla chiave d'entrata del PC
(`stanza = SHA-256("ps-ponte/stanza|" + chiave del PC)`, 16 byte) e far controllare al ripetitore,
alla prima registrazione, che la chiave portata dia proprio quel numero: registrarsi per primi
vorrebbe dire conoscere `K`, per ogni stanza. Non l'abbiamo fatto adesso perché cambia il numero della
stanza dei QR nuovi (un'app del telefono 3.86 ancora in cache non troverebbe il PC) e, finché le
stanze della 3.86 ci sono, il ripetitore dovrebbe accettare ancora le altre. Dopo il taglio, quando
tutte le coppie sono passate a una stanza nuova, è un cambio piccolo (ripetitore e `cripto.js`).

**L'entrata nella stanza (3.87).** Il ripetitore manda a chi entra una sfida; il client risponde con
HMAC-SHA256 della sfida con la sua **chiave d'entrata** (da `K`, per ruolo: `chiaviEntra`), che non
viaggia mai nell'indirizzo. La stanza tiene le chiavi d'entrata la prima volta: il PC registra la sua e
dà quella del telefono (dal saluto in cui il telefono dice `entra: 1`, o subito per un QR nuovo); le
cambia, provando con quelle di prima, quando la chiave si rinnova. Chi sa solo il numero della stanza
non entra, non butta fuori nessuno, non allaga. I client della 3.86 (senza prova) entrano come prima
finché il loro ruolo non ha una chiave (il passaggio, `PONTE.senzaProva`, e il log lo conta).

Le regole della stanza (`worker/ponte-logica.js`, rev-s2):

- **La propria chiave la registra solo il capo** (il PC, il PC del medico); quelle del telefono e
  della stazione gliele dà lui (`altro`). Dopo il taglio la sfida dice `obbligo: 1`, e la presa del
  capo dà alla stanza anche le chiavi che ha nel frammento come `q=` (quelle dell'altro ruolo, quando
  non sa ancora se l'altro sa provare). Un telefono o una stazione che entra quando la sua chiave non
  c'è ancora **aspetta** (niente 4403, niente scadenza, al più quattro per ruolo): quando il capo la dà,
  ha una sfida nuova.
- **Le entrate al minuto si contano dopo la prova** (o, nel passaggio, all'entrata senza prova): chi sa
  solo il numero della stanza non consuma il conto di chi ha la chiave. Quelle che devono ancora
  provare sono al più quattro per ruolo; oltre, esce la più vecchia.
- **Le chiavi che vengono dal QR scadono da sole**: il PC le dà come `chiave~ms` (la fine della
  finestra) e la stanza tiene la scadenza con loro; finita la finestra non contano — anche col PC
  spento. Un ruolo con chiavi solo scadute deve provare lo stesso.
- **Senza archivio la stanza è chiusa**: un Durable Object senza SQLite, o un archivio che non risponde,
  chiude chi entra con 1011 e lo grida nei log; mai una memoria al suo posto (che, al risveglio vuota,
  lascerebbe registrare il primo che passa).
- La risposta `{entrato, registrata}` dice al PC se la stanza ha scritto la sua chiave nuova: solo
  allora butta quella di prima (`vecchia`, mai a un'ora).

### Il taglio (`PONTE.senzaProva = false`): la lista

Il taglio chiude la stanza a chi non prova. Si fa **dopo** che tutte le coppie sono passate alla 3.87,
in quest'ordine:

1. **Estensione e app del telefono 3.87 su tutti i PC e i telefoni.** L'app del telefono si aggiorna
   da sé alla prima apertura con rete; l'estensione con il suo canale. Il log del Worker non deve più
   contare righe `entrata senza prova` per qualche giorno di turni normali (Workers Logs: `ponte`).
2. **Ogni PC associato è entrato almeno una volta con la 3.87** (la sua chiave d'entrata è nella
   stanza) e ogni telefono ha salutato con la 3.87 (la stanza ha la sua chiave). Una coppia migrata che
   ha fatto la sua prima sessione 3.87 si è anche rinnovata ed è passata alla stanza nuova.
3. **Le stazioni di stampa**: ognuna ha salutato il PC del medico con la 3.87 (`staProva`). Una
   stazione che non l'ha fatto, dopo il taglio, aspetta che il medico entri (il PC le dà la chiave con
   `q=`): non resta fuori, ma conviene vederla funzionare prima.
4. **I Durable Object hanno l'SQLite** (`new_sqlite_classes` in `wrangler.jsonc` per `PonteStanza`,
   `PonteRegistro` e `PonteAppunti`, controllato da `ponte-cripto`): senza, la stanza è chiusa per tutti
   (1011), e il registro e i pin rispondono 503.
5. Allora `PONTE.senzaProva = false` in `worker/ponte-logica.js`, il test `ponte-sicurezza` aggiornato
   («il taglio non è ancora arrivato»), e il deploy del Worker. Un telefono o una stazione di una
   coppia che non era mai passata (punto 2) aspetta: quando entra il suo PC, entra anche lui.
6. Dopo il taglio: un PC che riceve 4403 («Scollegato») non ha più la sua chiave nella stanza — serve
   un QR nuovo. La via più forte della stanza che nasce dalla chiave (sopra) si può fare adesso.

**«Usa questo telefono».** Il telefono rifiutato tiene la chiave del QR e può rimandare il saluto con
un campo in più, `cambio: true` (stesso messaggio cifrato di ogni saluto, con `salutoTel`: senza la
chiave non si apre e il PC non risponde nemmeno). **Solo nella finestra del QR** (3.87: la Fotocamera,
poi l'app della Home, entro pochi minuti); dopo, un QR nuovo. La sessione di prima finisce («Un altro
iPhone ha preso il posto di questo»), `ponte.coppia.dev` passa al nuovo telefono, e il PC lo dice in
vista (la pagina iPhone, la spia del pannello, il Registro). Un saluto di cambio già visto (rimandato
da chi sta in mezzo) non vale due volte. Il vecchio telefono, se rientra nella finestra, trova
«associato a un altro telefono» e può riprendersi il posto allo stesso modo. (Fuori dalla finestra, o
con un PC di prima che voleva un codice, il telefono dice «Non cambiato: sul PC ⋯ → iPhone → Associa
l'iPhone, e inquadra il QR nuovo».)

**Da K, con HKDF-SHA256** (sale `ps-ponte/1`, WebCrypto, nessuna libreria — `public/ponte/cripto.js`,
copiato tale e quale in `extension/ponte-cripto.js` da `npm run build`, e un test controlla che
siano uguali):

- la **stanza** sul ripetitore: 16 byte in esadecimale (`info "stanza"`); il ripetitore la vede, ma
  da lì non si risale a K;
- il **codice dell'associazione**: 4 byte (`info "codice"`), sei cifre, accanto al QR e sul telefono;
- due chiavi AES-256-GCM di **saluto**, una per verso (`"saluto tel>pc"`, `"saluto pc>tel"`);
- per ogni sessione, due chiavi AES-256-GCM, una per verso, da K e da **due numeri casuali di 16
  byte, uno del telefono e uno del PC** (sale `ps-ponte/1 ‖ nTel ‖ nPc`, `"sessione tel>pc"`,
  `"sessione pc>tel"`): ogni sessione ha chiavi sue.

**Un messaggio** è binario: `[versione 1][tipo][numero d'ordine, 8 byte][IV, 12 byte casuali][testo
cifrato + tag]`. Tipo 1/2 = saluto del telefono/del PC, 3/4 = dati dal telefono/dal PC. I primi 10
byte sono dati autenticati (AAD). Il numero d'ordine cresce sempre, per verso: un messaggio ripetuto,
o arrivato dopo uno più nuovo, si scarta — e lo si decide **dopo** averlo decifrato, mai dalla testata
da sola: un messaggio di un'altra sessione non è «ripetuto», è «non mio», e chi lo riceve prova la
sessione nuova (così la pagina del telefono ricaricata rientra subito). Quello che non si apre con le
nostre chiavi si ignora e basta: chi non ha le chiavi non chiude niente. Dentro, JSON: `{id, cmd,
auto?, …}` dal telefono, `{re, ok, dati | errore}` e gli eventi `{evento: "ordine" | "fine" |
"avviso", …}` dal PC. In testo il ripetitore dice solo `{"pari": true|false}` (c'è qualcuno
dall'altra parte?) e risponde `pong` al battito.

**La sessione.** Il telefono manda il saluto (`{v, n: nTel, dev}`), il PC risponde (`{v, n: nPc, eco:
nTel, scade, ora}` — `ora` è l'orologio del PC, per lo scarto —, o `{v, eco, no}` a un telefono che non è quello dell'associazione: il telefono accetta
solo la risposta al *suo* saluto), e il primo messaggio cifrato con le chiavi nuove apre la sessione
sul PC. Un saluto da solo non chiude la sessione che c'è: la sostituisce solo una sessione nuova che
ha parlato. Il service worker che Chrome ferma e riavvia (su Chrome 109 mezzo minuto dopo ogni risveglio)
la ritrova: in `storage.session` (la memoria del browser, mai il disco) ci sono i due numeri del saluto, i
numeri d'ordine visti e mandati, i referti offerti e le registrazioni elencate in quella sessione, e le
ultime scritture (`rq`) con la loro risposta — mai le chiavi, che si rifanno da K. Il numero d'ordine di un
messaggio si annota prima di eseguirlo, una scrittura «sta andando» prima di cominciare: rimandata dopo un
riavvio, una scrittura fatta ha la sua risposta, una a metà «non si sa» — mai una seconda volta. Se il PC
riceve dati per una sessione che non conosce (il browser riaperto, l'estensione aggiornata: le chiavi di
sessione non ci sono più) risponde con un saluto «riparti»
che porta il `nTel` dell'ultima sessione e la frase del perché: il telefono lo accetta solo se parla
della *sua* sessione (ripetuto più tardi non chiude niente) e chiude; se il perché è il riavvio
(`riavvio`), si ricollega da solo — nessuno l'ha chiusa —, se no offre «Riapri». La fine di una
sessione porta la sua frase («Chiusa dal PC con «Scollega»»): il telefono la mostra così com'è.

**La sonda** (⋯ → Dispositivi, per un PC della lista che non è quello della sessione). Il telefono entra
nella stanza di quel PC con una presa sua, breve: se il ripetitore dice `{"pari": false}` il PC non c'è,
e la presa si chiude. Se c'è, il telefono manda un saluto come gli altri, con la chiave di quel PC e il
suo `dev`, più `sonda: true`; il PC risponde `{v, eco, sonda: {kind, nome, versione, stazione}}` — quello
che dà il comando `dispositivo` — e nient'altro: niente `n`, quindi nessuna sessione, e sul PC non cambia
niente (né l'attesa di un saluto, né il telefono dell'associazione, né il registro). A un altro
telefono, `{v, eco, no}` come sempre. Avuta la risposta (o dopo 6 secondi) la presa si chiude
(`close(1000)`). Un PC più vecchio risponde alla sonda come a un saluto qualunque: c'è, e il telefono
non ne sa di più (l'attesa del saluto, sul PC, scade da sola).

**Vivi o morti.** Tutte e due le parti battono ogni 30 secondi: il PC sempre, il telefono
mentre l'app è davanti e subito quando ci torna. Se il `pong` non torna entro 15 secondi (il telefono)
la presa è morta anche se sembra aperta (un proxy che la lascia cadere senza dirlo), e se ne apre
un'altra; il telefono la rifà anche quando una risposta non arriva in tempo. Una presa chiusa dal
ripetitore perché un'altra dello stesso ruolo ha preso il suo posto (codice 4001) non si riapre da sola;
una chiusa con 4403 (il ponte non riconosce più il telefono) ferma l'app su «Scollegato», con «Riprova».

**Il telefono tiene la presa solo con l'app davanti.** La apre quando l'app torna visibile
(`visibilitychange`, `pageshow`) o quando torna la rete (`online`); la chiude, pulita (`close(1000)`),
quando va in sottofondo (`visibilitychange` → nascosta) o la pagina se ne va (`pagehide`: subito, la
pagina sta per congelarsi). Con un comando che aspetta ancora la sua risposta (un ordine, una stampa, un
salvataggio, «accetta») la chiusura aspetta quella risposta, al più 20 secondi: la risposta che il medico
aspetta non si perde. Quello che resta senza risposta si rimanda al ritorno con lo stesso numero
(`rimanda`, vedi sotto), e la sessione riprende da sola sul paziente dov'era, senza «Sessione chiusa»: il
ritorno non apre niente sul PC (niente «apri», nessuna pagina). Nessun tentativo parte da solo con l'app
in sottofondo. Il protocollo sul filo non cambia: un PC 3.86 e il ripetitore di prima vanno come prima.

**Una rete che va e viene** (ascensore, 5G, wifi↔5G, rete lenta). Il telefono tiene una presa sola:
caduta, la riapre dopo circa 1 secondo e poi raddoppia, fino a 300 secondi (±50 % di caso: tanti
telefoni non tornano tutti insieme); la rincorsa riparte da 1 secondo solo dopo 2 minuti di presa
tenuta. Subito (senza aspettare) quando torna la rete (`online`) o l'app (`visibilitychange`,
`pageshow`). Una presa che
non si apre in 12 secondi si rifà; il «pong» aspetta anche i byte già per strada, contati a 50 kbit/s,
come le attese dei pezzi di PDF. Quello che resta senza risposta si rimanda da solo sulla presa nuova:
le letture si rifanno, le scritture (ordine, nota, promemoria, «Fatto», cartella, i pezzi di «Stampa
un PDF») portano un numero (`rq`) che il PC ricorda per la sessione, e rimandate non si rifanno: il PC
risponde com'è andata. Passato il tempo il telefono dice che non sa («Non so se il Da fare è
salvato: aspetto il PC»), continua a rimandarla per 10 minuti e, quando il PC risponde, lo dice. Un PDF,
nei due versi, riprende dal pezzo dove era, e si lascia perdere dopo un tempo che cresce con la misura.
Senza rete la testata dice «Senza rete», quello che il telefono ha in memoria resta e quello che va
chiesto al PC è in grigio, finché il collegamento non torna. L'app stessa si apre dalla sua copia se la
rete non risponde in 3 secondi. Sul telefono non resta niente di più.

**I 3 minuti** contano solo i comandi del medico: quelli che l'app manda da sé (`auto`, e `ciao`, `dispositivo`,
`ordini`) non tengono aperta la sessione, né sul PC né sul telefono.

**Dove gira.** Il ponte sta nel **service worker** dell'estensione (`extension/ponte-sw.js`,
importato da `bg.js` dentro un `try`: un errore nel ponte spegne il ponte, non gli ordini, i referti
o le stampe), la **presa** nel **documento fuori schermo** (`extension/fuori.html`, `fuori.js`,
`presa.js`; dal service worker `fuori-sw.js`): su Chrome 109 (i PC con Windows 7/8) niente tiene
sveglio il service worker — le chiamate all'estensione contano dalla 110, il traffico di una WebSocket
dalla 116 — e Chrome lo ferma mezzo minuto dopo ogni risveglio; una presa sua moriva con lui e si
rifaceva al risveglio dopo, ogni minuto. Il documento fuori schermo c'è da Chrome 109 (permesso
`offscreen`, già nel manifest), sopravvive ai riavvii del service worker e tiene la presa, il battito, i
tentativi e la chiusura alla sua ora; è un tubo e basta (niente chiavi, niente in chiaro), e sveglia il
service worker solo quando arriva un messaggio. È **uno solo** per l'estensione (una regola di Chrome):
lo stesso fa lo zip del registratore, che non lo chiude mai sotto una presa. Quando serve lo dicono le
pagine: una pagina del gestionale che si apre (`ponteSveglia`, una volta), una che va alla pagina
d'accesso (`ponteLogin`), una scheda chiusa o che cambia indirizzo, un QR, un comando — mai un risveglio
del service worker, mai una sveglia. Senza `chrome.offscreen` (o se il documento non si apre) la presa
sta nel service worker come fino alla 3.86, e le schede del gestionale lo risvegliano ogni 30 secondi. I dati dei pazienti stanno dove stavano (il `localStorage` del gestionale,
l'archivio dell'estensione) e il motore sta nel content script: il service worker passa ogni comando
decifrato a **una** scheda viva del gestionale (prima quella davanti al medico; mai la scheda di un
ordine o dei valori in sottofondo), che lo esegue col codice di sempre (`src/core/75-ponte.js` e `76-ponte-gestionale.js`, sezione PONTE)
e risponde. Nessuna scheda del gestionale: «Apri il gestionale sul PC». Gestionale sulla pagina
d'accesso: «Gestionale da riaprire». Una scheda che tace oltre l'attesa può star lavorando ancora: per
un ordine la risposta è «non si sa», mai un no, e l'ordine che nasce lo stesso arriva al telefono; un
ordine o un promemoria non passa poi alla scheda dopo (sarebbero due). Mai un silenzio.

**I comandi** (e solo questi, con argomenti controllati uno per uno): `pazienti`, `esiti(ep)`
(con `leggi`: «apri» o «nuovi», quando il PC ha da leggere da sé), `aggiornaValori(ep, modo?)`
(`modo`: «auto», «apri» — partito da sé dopo un `leggi`), `visto(ep, ids?, valori?, fino?)` (referti
aperti ed esiti guardati sul telefono: solo la memoria dell'estensione, anche sul PC di sola lettura), `richieste` (il catalogo, con `ultimi`: per paziente ed esame quello che il PC scrive accanto al nome — ore tornate, in attesa da quando, rosso da quando; con una stazione di stampa collegata, `stampa: {stazione, dove}`), `ordina(ep, oid, esami, quesito, mio, nato, dest?)`, `nota(ep,
testo)`, `promemoria(ep, testo)`, `fatto(ep, id)`, `cartella(ep, rileggi?)`, `cartellaSalva(ep, campi: {NOME:
{prima, dopo}})`, `terapie(ep, rileggi?)`, `terapiaCerca(ep, q)`, `terapiaAggiungi(ep, rq, voce, visti)`, `terapiaFine` (il foglio «＋ Farmaco» chiuso), `accetta(k | ep, rq)`, `areaApri(ep, rq)`, `ristampe(ep)` (per richiesta anche `et` e `fo`: quante etichette e quanti fogli), `ristampa(ep, rid, oid, dest?, quali?)` (`quali`: `etichette` | `foglio` | `tutto`), `pdf(ep, ref, i)`, `stampa(rid, i, n, size, b)`, `stampaReferto(ep, ref, rid, dest?)`, `stazioneCollega(sta, nome)`, `stazioneRinomina(sta?, nome)`, `stazioneScollega(sta?, nome)`
(3.96.8, «Dimentica» in Dispositivi: come «Scollega» nelle Impostazioni; senza `sta` solo la stazione che c'è, e solo col nome che il
telefono ha mostrato), `esitoScrittura(di, numero, nato, rid?, oid?)` (3.99.4, «Chiedi al PC» su una scrittura della coda finita in dubbio: una
lettura dei registri — `ponte.scritte`, `ponte.terapia.rq`, `ponte.accetta.rq`, gli ordini nati —, senza porta dei minuti,
mai la scrittura; `{ esito: "fatto" | "no" | "mai" | "dubbio" | "corso" | "ignoto", errore? }`; il numero è `numero`, non
`rq`, che ne farebbe una scrittura), `disinstalla(rq)` e `stazioneDisinstalla(sta?, nome, rq)` (3.96.9, «Disinstalla» in Dispositivi: il sì
subito, poi i passi come evento `disinstalla`; una stazione di prima → `{ok:false, errore:"Comando sconosciuto", dati:{chi:"stazione"}}`),
più `ciao`/`esci`/`tocco`/`ordini` per la sessione e lo stato degli ordini, e `dispositivo` (⋯ → Dispositivi: `{kind, nome,
versione, stazione: {nome, presente, ultimo: {esito, fa}} | null}` — `presente` è la stazione nella sua stanza adesso,
`ultimo` l'ultimo foglio finito mandato lì, dal giornale delle stampe, `fa` i millisecondi da allora —; dalla 3.97.0 anche
`togli: "tutto" | "aiutante" | "no"`, che cosa farebbe «Disinstalla» col disco, per la conferma sul telefono; una lettura, anche
sulla build mini; `ciao` dice anche `versione`). Niente navigazione libera, niente script, niente appunti. L'ordine passa per
`ordineNuovo` come «Conferma e stampa», col numero `"tel" + oid` (l'`oid` lo fa il telefono quando
arma «Conferma», `^[\w-]{8,24}$`: chiesto due volte, è un ordine solo — `ordiniVisti` in `bg.js`),
con tutti i controlli del motore — episodio, richiesta, presidio, carrello identico alla ricevuta,
conferma provata. Niente ordini né promemoria su un episodio precedente, niente comandi per un
paziente dimesso (archiviato) sul PC. L'età la annota il pannello quando il medico apre la pagina
del paziente (`patients.v1`, `eta`): dalla testata della scheda («17/05/1949 (77) M»), se no dal
codice fiscale; il numero, mai la data. Gli esiti leggono una volta la pagina del paziente (solo
lettura, e solo se è del suo episodio) e la sua scheda clinica scelta con la stessa regola d'identità del pannello,
con l'ora in cui il PC l'ha letta; i testi dei referti si prendono per numero di referto, quello della
pagina di quel paziente. Un referto salvato (la copia la tiene il service worker) ma mai guardato —
la pagina che l'aveva chiesto se n'era già andata — si guarda lì, dalla copia, con lo stesso controllo
di chi è del pannello (di un altro paziente: niente testo, niente PDF, e la copia via); di un ECG o di
una radiografia il testo va nella scheda del paziente. «Aggiorna i valori» risponde quando la sua scheda ha finito — valori e
referti —, o allo scadere con i valori letti. «Aggiorna i valori» annota la sua scheda di sottofondo in `storage.session`
(`ponte.valori`): anche se il service worker si ferma a metà, la si riconosce, scade e si chiude. La
scheda vuota finisce di nascere (al più 2 secondi) prima di andare sulla pagina: partita subito, il
browser spesso non dice dove sta andando mentre la pagina arriva, e una pagina lenta sembrerebbe persa
— chiesta due volte. Una scheda ancora vuota dopo 6 secondi — né arrivata né in arrivo sul gestionale, e nessuna pagina ha
chiesto «chi sono?», come la scheda vuota di un ordine: la navigazione si è persa per strada — si
rimanda all'indirizzo del paziente una volta (lo stesso gesto: la pagina non era mai arrivata). Il
telefono aspetta 260 secondi, più del caso peggiore del PC (anche in fila dietro una pagina del ⟳ del
tabellone).

**La cartella.** Il modulo `AmbulatorioPSO` della pagina del paziente (`ANAMNESI`,
`MALATTIE_PREGRESSE`, `FARMACI_ASSUNTI`, `ALLERGIE`, `ESAME_OBIETTIVO`). Ogni volta che il medico
apre la pagina, con un iPhone associato, la scheda manda i cinque testi (come la pagina li ha
caricati) al service worker, che li tiene in `storage.session` (`ponte.cartella`: in memoria, al
massimo 40 pazienti, via a fine sessione); `cartella` dà quella lettura, o con `rileggi` la pagina
riletta (una GET, come gli esiti), sempre con `allergie` (le parole del PC: la riga sotto il nome). Ogni
pagina letta — riletta, o ricaricata dopo un salvataggio — rinfresca anche le allergie che il PC sa del
paziente (`anag`): una verità sola per il campo, la riga sotto il nome e il riepilogo della Terapia. `cartellaSalva`, tutti o nessuno: prima ogni scheda del gestionale
dice se ha un testo non salvato nella cartella di quel paziente (se sì, no: il suo «Conferma»
rimanderebbe il modulo intero coi testi vecchi); poi la pagina si apre in una scheda di sottofondo
(`ponte.cartelle`, come «Aggiorna i valori», i testi solo nella memoria del service worker), che
controlla ogni campo — ancora scrivibile, e uguale a `prima` (spazi e a capo normalizzati) —, scrive
i testi e clicca il **«Conferma»** della pagina (`name="Update"`): il modulo lo manda il browser, mai
un invio costruito a mano. Ricaricata, la scheda rilegge e verifica campo per campo, e si chiude.
Dopo un «Conferma» premuto — provato, provato a metà o incerto: il gestionale può avere già i testi
nuovi — le schede del medico con la pagina di quel paziente (`ponteCartellaAggiornata`): la pagina è di
prima, e da subito il suo «Conferma» della cartella è fermo (`confermaFerma`: clic e invio fermati
prima della pagina); senza niente scritto né un cursore in un campo (della pagina o del pannello: il
fuoco rimasto su un suo tasto non conta) si ricarica da sola (una GET dell'indirizzo del paziente,
senza «#…»: con quello sarebbe solo un salto nella stessa pagina); se
no la pill (col cursore in un campo del pannello, appena lo si lascia), e il «Conferma» resta fermo
finché non la si ricarica.
Rimandato dopo una risposta persa, lo stesso salvataggio trova `prima` cambiato e non parte due
volte. Nel registro degli errori (`segnaErrore`) solo il perché e i nomi dei campi, mai un testo.

**La Terapia.** La pagina Terapia del gestionale (`PsoEpisodioTerapieImposta`), sempre da una scheda
di sottofondo (`ponte.terapie`, una sola) aperta sulla pagina del paziente, che preme il suo
pulsante «Terapia» e fa il lavoro chiesto (`ponteTerapiaQui` in `src/core/76-ponte-gestionale.js`). Una lettura sola si
chiude. Finita bene una ricerca (cioè col foglio «＋ Farmaco» aperto sul telefono; un PC di sola
lettura non cerca), la scheda resta ferma sulla pagina Terapia (`fermo`) e il lavoro dopo la riusa
(`ponteTerapiaLavoro`): una ricerca lì dov'è, nella tendina della pagina; un'aggiunta prima rilegge
la pagina col suo pulsante «Prescrizione» (una GET: lo stato di adesso, subito prima di scrivere).
Si chiude dopo un'aggiunta, a ogni dubbio, quando il foglio «＋ Farmaco» si chiude sul
telefono (`terapiaFine`), a fine sessione, per un altro paziente, dopo 2 minuti senza lavoro. Una
scheda in cui il medico entra (la sceglie lui, o Chrome gliela dà chiudendo la sua: `tabs.onActivated`,
il fuoco della finestra) da lì è sua: mai riusata né chiusa dal ponte, e torna una pagina come le altre
(`ponteTerapiaLasciata`: la pill e i controlli, senza ricaricarla — niente di scritto si perde); una
che lavorava finisce il suo lavoro, poi lo stesso. `terapie` dà l'ultima
lettura (`ponte.terapia`: le righe confermate e le voci delle tendine, niente note né nascosti; dalla
pagina aperta dal medico o da una scheda così, con un iPhone associato, via a fine sessione) o, con
`rileggi`, la pagina riletta, più i preferiti del PC; senza `ep` dice solo che il comando c'è (un PC
più vecchio: «Comando sconosciuto», e il telefono non mostra la scheda). `terapiaCerca` scrive `q`
nella tendina della pagina e torna con le scritte delle voci. `terapiaAggiungi` porta il suo numero
`rq` (`ponte.terapia.rq`: la fase e com'è andata, anche dopo un riavvio del service worker), il
farmaco (la scritta della voce e la dose, mai note né ora) e i `TERAPIA_PROG` che il telefono ha
visto: prima ogni scheda del gestionale dice se la Terapia di quel paziente è del medico (il suo
giro, una riga scritta: se sì, no); la scheda scrive la riga come il giro del PC, la rilegge, il
service worker annota «inviato» e solo allora la scheda clicca il **«Conferma»** della pagina; la
pagina che torna si guarda e basta («Confermata», o «incerto»). Lo stesso `rq` non si rifà mai.

**Accetta in ambulatorio.** `accetta` porta il paziente — `k`, la chiave di nome e ora d'arrivo di
una riga del Triage (`chiaveTriage`, la stessa che il comando `triage` manda a ogni riga e che usa
la mappa — non la chiave di nome e nascita; un PC più vecchio non la dà, e il telefono non mostra il
bottone), o `ep`, un paziente noto al PC ancora al triage (`pazienti` lo segna
`accetta`: la sua pagina è quella del triage e nessuna lista dell'ambulatorio l'ha visto dopo) — e
il suo numero `rq` (`ponte.accetta.rq`: la fase e com'è andata). Una scheda del medico dice chi è
e dà l'indirizzo della lista del triage; una scheda di sottofondo (`ponte.accette`, una alla volta;
`ponteAccettaQui` in `src/core/76-ponte-gestionale.js`) apre la lista, trova la riga — una sola: per episodio se il PC lo
conosce, se no per la stessa `chiaveTriage` (nome e arrivo); il suo nome, la sua
freccia dello stesso episodio — e chiede `ponteAccettaInvio`: il service worker annota «inviato»
**prima**, e solo allora la scheda clicca la freccia (`a[name="AccettaAMBU"]`). Dopo si guarda e
basta: la pagina del paziente in ambulatorio, o — tornata sulla lista del triage senza di lui —
la lista dell'ambulatorio aperta col suo link (`ponteAccettaVerifica`); se no «incerto». Il PC lo
ricorda come se l'avesse aperto (la sua pagina) e lo toglie dal Triage del telefono; le pagine di
quel paziente aperte sul PC si ricaricano da sole, o — con un testo scritto lì — dicono «Aggiornato dal
telefono · Ricarica» e fermano il loro «Conferma», come dopo la cartella. Lo stesso `rq` non si
rifà mai. Nel registro del ponte il nome e com'è andata, come per la Terapia; nel registro degli
errori («accetta telefono») solo il perché.

**Chi il PC conosce solo dalla lista smart.** In `pazienti`, ed `esiti` quando dice `mai`, porta
`smart`: `{qui: true}` se la sua area è quella in testa al gestionale, `{altra: true}` se è un'altra,
`{}` se non si sa (con `perche` quando una lettura non è riuscita). Con `qui`, una lettura chiesta col
tocco (`esiti`, `aggiornaValori`, `cartella`, `terapie`; mai una `auto`) apre dietro la lista
dell'area (`ponte.liste`, nella fila delle letture dei valori; `listaChi` chiede a una scheda del
medico chi è e il link della lista), e trovata la sua riga si rifà una volta col suo episodio vero: la
risposta porta `rinomina: {da, a}` (in `dati`), e il telefono passa riga, vista e copie al numero
nuovo. Con `altra`, il telefono offre `areaApri(ep, rq)` — non è una lettura (cambia l'area della
sessione): annotato «inviato» in `ponte.area.rq` prima di darlo alla scheda del medico davanti, che
fa il giro di un clic sulla lista smart e dice com'è finita (`ponteAreaFatto`); risponde `{ep, da,
area}` (l'episodio vero), `gia` se la sua pagina c'era già, o il perché (`cambiata`: passato
all'area, ma il paziente non si apre). Lo stesso `rq` non si rifà mai; la build mini lo rifiuta.

**Un PDF da stampare.** `stampa` è `pdf` al contrario: il telefono manda il file a pezzi (~390 KB,
una risposta per pezzo) con un numero suo, `rid`. Il primo pezzo dice già di no se il file non comincia
con «%PDF», se supera 15 MB o se la stampa automatica è spenta: il resto non parte. Il PC ricompone in
memoria, controlla la misura e lo passa a `stampaDalTel` in `bg.js`: lo stesso motore e lo stesso
giornale delle stampe senza dialogo (il foglio «mandato» prima di partire, `ordiniVisti`), sull'A4.
Lo stesso `rid` rimandato risponde com'è andata e non stampa di nuovo. Il PDF sta solo nella memoria
del service worker finché il foglio non è partito (sul disco va solo il file temporaneo dell'aiutante
di stampa, come per ogni foglio); un riavvio a metà lo perde, e il foglio non parte. Finito, nel
giornale resta «PDF dall'iPhone» con l'esito, senza «Ristampa». La risposta all'ultimo pezzo arriva
a foglio stampato (fino a 110 secondi): le parole sono quelle di `pubblico`.

**Un referto da stampare.** `stampaReferto` `{ep, ref, rid, dest}` stampa un referto già offerto al
telefono in questa sessione (la stessa lista di `pdf`: `s.pdf`), dalla **copia salvata sul PC**, mai da
byte mandati dal telefono. Stesse regole di `stampa` per la destinazione (la stazione collegata, o la
stampa automatica di questo PC), stesso motore (`stampaDalTel`, nome «Referto dall'iPhone») e stesso
giornale: lo stesso `rid` rimandato risponde com'è andata e non stampa di nuovo. È ammesso anche dalla
build mini (stampa, non scrive). Il registro dice «iPhone · un referto stampato su …», senza testo del paziente.

**Gli ordini, raccontati.** Il service worker guarda passare gli ordini del telefono in `ordini`
(`storage.session`) e li racconta con le parole che `bg.js` scrive in ogni record (`pubblico:
{tono, titolo, testo, dettaglio}`, e `pubblico.tel` dove il telefono dice un'altra frase); non
riscrive niente. Il quesito non sta sulla carta (si vede dove si sceglie). Un ordine che
sparisce da `ordini` (le etichette prese da una scheda del PC, ✕ sul PC, tolto dalla coda) resta sul
telefono com'era l'ultima volta, finché non lo si chiude; sparito prima della conferma, «Da
controllare».

**Il ripetitore** (`worker/ponte-logica.js`): al massimo due prese per stanza, una del PC e una del
telefono — o, nella stanza di una stazione di stampa, una del PC del medico e una della stazione (`medico`,
`stazione`): ognuno parla solo col suo pari — (una nuova dello stesso ruolo prende il posto di **tutte** le
vecchie, 4001); inoltra solo il binario, così com'è; messaggi oltre 1 MB o più di 1200 al minuto chiudono la
presa. Un PC muto da 75 secondi (due battiti persi e mezzo: nemmeno il «ping») è **assente** per il
telefono che entra (`Stanza.muta`, in `ammetti`: `pari:false`), e il telefono riprova da sé finché non
torna; la sua presa non si chiude e conta per tutto il resto, finché Cloudflare non la chiude o una nuova
dello stesso ruolo non la sostituisce. Serve dell'app del telefono solo i suoi
file (`FILE_APP`). Dei messaggi niente su disco, niente sveglie, niente nei log (su disco solo le chiavi
d'entrata della stanza): il Durable Object usa l'ibernazione delle
WebSocket, il battito lo risponde Cloudflare senza svegliarlo, e lo svegliano solo una presa che entra, una che
esce e un messaggio cifrato. **Nessuna chiusura a chi non può rispondere**: una presa sostituita (di un PC il
cui service worker è ripartito) si *ritira* — fuori dai conti subito, senza scrivere niente sulla rete —
perché una chiusura mandata a un capo morto resta in sospeso (Cloudflare la tiene fino a 15 minuti) e tiene
sveglio il Durable Object. Se una presa ritirata parla (era viva: un telefono rimasto in sottofondo), la
chiusura le arriva allora; il telefono ancora vivo che un'altra scheda sostituisce la riceve subito.

**L'app del telefono** (`public/ponte/`): meno è meglio (Jakub Krehel). Un elemento resta solo se
migliora quello che il medico fa: chi è il paziente, quando il PC ha letto i valori, a che punto è un
ordine, perché un bottone non va. Niente etichette di sezione («In lista», «Esami», «Referti»),
conteggi, piedi o testi di contorno; lo stato del collegamento compare solo quando manca. Niente
framework; solo il suo codice (CSP `default-src
'self'`, la rete solo verso il suo sito). I dati dei pazienti stanno nella memoria della pagina: mai
in `localStorage`, IndexedDB o nelle cache; il suo service worker tiene solo i file dell'app. Il
manifest ha `display: "standalone"`: l'icona della schermata Home apre l'app a tutto schermo, con una
memoria sua, separata da Safari. Per questo il QR si inquadra **dentro l'app** («Scansiona il QR»):
la chiave resta lì, e l'icona si ricollega da sola, senza scadenza. La chiave di ogni PC sta nella
**lista** (`psassist.ponte.pcs.v1`, con il tipo e il nome che il PC ha detto, la sua versione e quando si è fatto sentire
l'ultima volta, per ⋯ → Dispositivi: niente pazienti): un QR nuovo **aggiunge** quel PC e ci passa (non tocca gli altri),
e si cambia PC dal menu; lo stesso PC riscansionato aggiorna la sua riga, non ne fa una nuova.

**«Scansiona il QR»** apre la fotocamera nella pagina (`getUserMedia`, la fotocamera posteriore; la
`Permissions-Policy` la permette solo a quest'app, il microfono e la posizione a nessuno) e legge i
fotogrammi con **jsQR 1.4.0** (Apache 2.0, `jsqr.min.js`, caricato solo lì). Vale solo un link di
questo stesso sito su `/ponte/#k=…&scade=…` (un QR di un altro sito si ignora), e fa la strada di un
link aperto: le stesse regole, «Usa il codice …» compreso. La fotocamera si spegne appena letto il
codice, o chiusa la vista (✕).

## La stazione di stampa

Le stampanti dell'infermeria (etichettatrice e A4, col cavo sul **suo** PC) per i fogli degli ordini
del medico: per il medico, [README di PS Assist](../README.md#stazione-di-stampa-le-stampanti-dellinfermeria).
Il PC dell'infermeria ha la stessa estensione e lo stesso aiutante di stampa; la sua pagina
«Stazione di stampa» (`extension/stazione.html`) lo fa stazione. Il codice è uno,
`extension/stazione-sw.js`, nel service worker: la parte del PC del medico (`stm`) e quella della
stazione (`stz`). Lo stesso ripetitore e la stessa cifratura del ponte (`ponte-cripto.js`), in
un'altra stanza, coi ruoli `medico` e `stazione`.

**Collegarle (una volta), col telefono.** La stazione fa un'**offerta**, per cinque minuti e per un
PC solo: una chiave ECDH P-256 nuova e un numero casuale `s` di 16 byte. Il QR è un link dell'app del
telefono: `https://…/ponte/#sta=<chiave pubblica>.<s>.<scadenza>&nome=Infermeria` (mai una chiave del
telefono: l'app lo riconosce, e non tocca la sua associazione). Sotto il QR e sulla carta del telefono,
lo stesso codice di sei cifre (da `s` e dalla chiave pubblica). **Collega** manda l'offerta al PC
(comando `stazioneCollega`, una scrittura col suo `rq`). Il PC fa la sua chiave ECDH ed entra nella
stanza dell'abbinamento (`HKDF(s, "abbina stazione")`), dove la stazione aspetta; le manda la sua
chiave pubblica cifrata con `HKDF(s, "abbina medico>stazione")`, e la stazione risponde (`"abbina
stazione>medico"`) col suo nome. Il primo PC vince; lo stesso che rimanda ha la stessa risposta, un
altro «già usata». La chiave della coppia: `K = HKDF(ECDH, sale ps-ponte/1 ‖ s ‖ chiave del medico ‖
chiave della stazione, "stazione")`, nata dalle due parti. Il primo saluto con K la conferma (sulla
stazione, prima, è «mi collego»; scaduta l'offerta senza saluto, non vale); poi tutti e tre dicono lo
stesso codice, da K. Il telefono e il ripetitore vedono l'offerta (o i byte), mai K. (L'app del
telefono, servita dal sito, potrebbe in quei cinque minuti prendere il posto del PC: la stessa fiducia
che le si dà già, «Che cosa protegge».)

**Dopo: il ponte al contrario.** Il PC del medico fa il telefono (saluta con `salutoTel`, chiede con
`canaleTel`), la stazione fa il PC (risponde). Comandi, solo due: `stampa(rq, tipo, copie, i, n,
size, b)` — un foglio a pezzi da ~390 KB, una risposta per pezzo — e `esito(rq)`. La stazione stampa
col suo aiutante solo all'ultimo pezzo, una volta per `rq` (annotato in `stazione.rq`,
`storage.local`, prima di stampare: solo il numero e com'è andata, 200 al più, un giorno), e risponde
con l'esito del suo aiutante (`stampato`, `mandato`, `fallito`, `sconosciuto`). Il PC: nessun pezzo
arrivato (la stazione assente, nessuna risposta al saluto o a un pezzo) → «non risponde», niente
stampato; l'ultimo pezzo senza risposta → `esito` su una sessione nuova; non si sa → «forse
stampato». La stazione non manda mai niente per prima, se non i saluti e «scollegata»: tutto il resto,
sul PC, si scarta (`stm.ignorati`). Un service worker ripartito sulla stazione dice «riparti», e il PC
risaluta (le sessioni della stazione restano in memoria: un foglio dopo l'altro, si rifanno quando serve).
(3.99.5) Il PC saluta anche quando la stazione rientra nella stanza, e prima di dirla scaduta (`stmVerifica`): nella
risposta c'è quando si toglie (`fino`) o che resta (`tieni`), e l'installazione rilanciata là può averlo cambiato.
Le due prese stanno nel documento fuori schermo, come quella del ponte, e ci sono solo quando servono: sul
PC del medico con una scheda del gestionale aperta (non sulla pagina d'accesso) o un foglio in viaggio — il
PC la apre lui per stampare —; sulla stazione con il gestionale aperto, la sua pagina aperta o un foglio in
arrivo; e per 2 minuti dopo. Fuori turno, a gestionale chiuso, niente presa: il PC del medico dice
«Infermeria non risponde» e stampa da sé, o lo propone. Battito ogni 30 secondi; caduta, si riprova sempre
più di rado (da 1 secondo fino a 5 minuti, col caso). Niente sveglia di Chrome ogni minuto (c'era fino alla
3.86): a riaprirle è un cambiamento — una pagina, una scheda, un foglio —, e la pagina «Stazione di stampa»
aperta chiede lo stato ogni minuto (e, ogni mezz'ora, prova l'aiutante di stampa).

**Scollegare**: da tutte e due le parti, due tocchi. Chi scollega non usa più K da subito; l'altro lo
sa adesso (un saluto «revoca» con K), o appena si ricollega: per dirglielo chi ha scollegato tiene K,
solo per quello, al più una settimana.

**Che cosa vede l'IT**: lo stesso host, la stessa presa (`/ponte/ws`, TCP 443): una in più sul PC del
medico e una sul PC dell'infermeria, finché sono collegati. I **fogli degli ordini** — PDF con i nomi dei
pazienti — passano dal ripetitore di Cloudflare, cioè escono dall'ospedale e ci tornano, cifrati da
un capo all'altro (AES-256-GCM): il ripetitore non li legge né li tiene. Con «Stampa: Qui» non passa niente.

**Che cosa resta**: K nella cassa dei due PC (IndexedDB del service worker, non estraibile; la chiave
privata dell'offerta del QR anche lei, finché vale), finché non si scollega (un PC fisso: niente
scadenza). Una stazione già collegata non si sostituisce dal telefono: il PC chiede conferma (la
pagina iPhone); «Scollega l'iPhone» chiede se scollegare anche la stazione che l'iPhone aveva
collegato; un «riparti» della stazione vale solo per la sessione di cui porta il numero. Sulla stazione, del foglio, il numero e com'è andata, e per la sua pagina («Ultimi fogli»,
30) l'ora, il tipo, le pagine, le copie, la stampante — mai un nome; il PDF solo in memoria finché il
suo aiutante non l'ha stampato (e il suo file temporaneo, come per ogni foglio).

## Che cosa protegge, e che cosa no

- **I dati dei pazienti non stanno su nessun server.** Il ripetitore passa byte cifrati e non ne
  tiene nessuno; vede soltanto metadati: gli indirizzi IP (l'uscita dell'ospedale, l'operatore del
  telefono), gli orari, le misure dei messaggi, il numero della stanza e il ruolo. I log del Worker
  non hanno una riga per richiesta (`invocation_logs: false`): l'indirizzo della presa, con la
  stanza, non finisce nella dashboard di Cloudflare.
- **Telefono perso o rubato sbloccato**: l'associazione **non scade** (scelta del medico: un telefono
  solo suo, e nessun Face ID nell'app), quindi chi lo ha in mano e sbloccato può usare il pannello finché
  non lo si revoca. Lo limitano lo sblocco del telefono stesso, la sessione che si chiude dopo 3 minuti
  senza comandi (l'app da sola non la tiene aperta), la spia sul PC, il Registro, e **«Scollega
  l'iPhone»** dal PC (la chiave di quel telefono non apre più niente, e i pin «Da rivedere» passano a una
  chiave che lui non ha — [i pin](#i-pin-da-rivedere): senza ripetitore in quel momento, appena si può):
  se il telefono si perde sbloccato, la prima cosa è **«Scollega l'iPhone»** sul PC, ⋯ → iPhone (su ogni PC a cui era associato).
  Dalla 3.94.3 sul telefono resta anche la copia dell'ultimo elenco, e dalla 3.95 i PDF e le radiografie aperti
  (al più 12 ore, cifrati con una chiave non estraibile, ma leggibili da chi apre l'app sul telefono sbloccato): «Scollega l'iPhone» la cancella solo quando
  il telefono riprova a collegarsi (4403); prima, **⋯ → Cancella i dati salvati** sul telefono.
- **Il QR sullo schermo** vale quanto la chiave, ma per poco e per uno: si rivede solo nei primi due
  minuti, si toglie da solo appena l'iPhone entra, dopo il primo telefono non apre a nessun altro, e
  finita la sua finestra non apre più niente (la chiave si è rinnovata). Nel dubbio, «Scollega l'iPhone». Sul
  telefono, un QR che dice di valere più di 11 minuti (i 5 del QR, fino a 5 di orologio del PC avanti,
  e un margine) non si usa («QR non valido»: un adesivo, un link
  mandato), e uno nuovo che sostituirebbe un PC che c'è chiede prima, col codice da guardare sul PC. Nel pannello (⋯ → iPhone) il QR sta nella pagina dell'estensione, in una
  cornice: la pagina del gestionale vede la cornice ma non ci legge dentro (un'altra origine); si apre
  solo dalle origini del gestionale (`web_accessible_resources`, solo `ponte.html`) e da un indirizzo
  che cambia a ogni avvio del browser (`use_dynamic_url`).
- **«Usa questo telefono»**: la protezione è la chiave del QR, che ha solo chi l'ha inquadrato; i due
  tocchi evitano soltanto un cambio per sbaglio. Un cambio si vede sul PC («iPhone cambiato alle …»,
  nel Registro) e il primo telefono ne esce.
- **PC sbloccato e incustodito**: dà già tutto il gestionale a chi si siede. Il ponte aggiunge che una
  sessione aperta si vede e si chiude con un tocco; il QR di prima non si rivede. La chiave vale
  finché non la si revoca, anche col browser chiuso e riaperto. **Il cambio turno** (3.87): l'associazione
  ricorda chi era entrato nel gestionale (il nome nella testata); se entra un altro utente, il telefono
  è in pausa — niente letture né scritture, «Sul PC è entrato un altro utente: riconferma sul PC» —
  finché il medico non lo riconferma sulla pagina iPhone (o un QR nuovo). Se il PC cambia mano, **«Scollega l'iPhone»**.
- **L'app del telefono divide l'origine con EKG Atlas**: chi può cambiare il sito (l'account Cloudflare, il repository, una sua dipendenza) può usare la chiave e leggere i dati decifrati; il medico lo accetta. Dalla 3.87 la chiave non si copia (CryptoKey non estraibile), e le pagine del sito hanno una CSP stretta (`public/_headers`: solo i loro script).
- **Niente segretezza «in avanti»**: le chiavi di sessione vengono da K e da numeri che viaggiano
  cifrati con chiavi derivate da K. Chi registrasse il traffico di un giorno *e* poi rubasse K di
  quel giorno (dal PC o dal telefono) potrebbe decifrarlo. K vive finché non la si revoca; uno scambio
  ECDH per sessione lo eviterebbe, al prezzo di altro codice.
- **Per scelta del medico non c'è Face ID dentro l'app**: possedere la chiave basta.
- **Chi ha fotografato il QR e sta in mezzo nella prima sessione** (rev-s2 P2-3, il rischio che resta):
  il rinnovo è un ECDH dentro una sessione cifrata con chiavi da `K`. Chi ha `K` (la foto del QR) *e*
  sta in mezzo fra telefono e PC *durante quella sessione* — sul ripetitore, o fra il ripetitore e uno
  dei due — può fare un ECDH con ciascuno e tenersi le due `K'`. Il legame alla sessione (i suoi due
  numeri e la stanza del QR) e il rinnovo solo nella sessione del QR stringono questo a pochi minuti e
  a chi è già in mezzo in quel momento; non lo tolgono: i numeri della sessione non sono segreti per
  chi ha `K`. Lo toglierebbe un confronto a vista fra i due schermi dopo il rinnovo (un codice di `K'`),
  che oggi non c'è. Il QR mostrato solo per due minuti e tolto appena l'iPhone entra resta la difesa.
- **Il ripetitore conosce le chiavi d'entrata** (le HMAC le verifica lui): chi controlla il Worker può
  entrare nelle stanze — ma solo entrare: i dati sono cifrati con chiavi che il ripetitore non vede.
- **«Riconferma l'iPhone»** la può toccare chiunque sia davanti al PC sbloccato, anche l'utente dopo:
  è un'informazione per il medico, non un controllo d'identità.
- **Un'app del telefono 3.86 ancora in cache** che inquadra un QR della 3.87 entra (nel passaggio) ma
  non rinnova la chiave né sa provare: finita la finestra la chiave d'entrata del QR scade nella
  stanza, e quel telefono non entra più (4403, «Scollegato»). Serve un QR nuovo con l'app aggiornata.
- **WebCrypto**: una CryptoKey HKDF non estraibile serve comunque a ricavare bit (`deriveBits`): uno
  script che girasse nell'origine potrebbe usarla finché è lì — non copiarla.
- **Più PC, chiavi separate.** Ogni PC associato ha la
  **sua** chiave e la sua stanza: una non apre gli altri, e il telefono parla con uno alla volta.
  Compromettere un PC — o la sua chiave sul telefono — espone *quel* PC, non gli altri. Un QR nuovo
  **sostituisce** il PC di prima, e prima lo chiede: non toglie di nascosto un'associazione che c'è già.
  Un PC rimasto in lista (il QR di un PC associato a un altro telefono) si dimentica dal menu, con due tocchi.
- **Il PC di sola lettura** (la build mini fino alla 3.87) non c'è più: dalla 3.88 la mini è solo
  stazione di stampa, e dalla 3.90 l'app del telefono non lo conosce più (le sue righe se ne vanno
  all'apertura). Sul PC la bandiera della build (`sola-lettura.js`) resta, e con lei i muri: ogni comando
  di scrittura del gestionale è rifiutato **sul PC** («Questo PC è in sola lettura»), nel service worker
  prima di toccare una scheda — una mini 3.87 non ancora aggiornata non scrive, qualunque cosa chieda il telefono.
- **L'aggiornamento della build mini è senza mani** (non c'è un pannello da cui premere): all'avvio e
  ogni sei ore si guarda GitHub e, se c'è una versione nuova e il PC è libero, si applica da sé — con
  **ogni** controllo di sempre (versione == `VERSION.txt`, **stessa chiave** della build mini,
  cartella installata, aiutante confermato, **host fisso** `raw.githubusercontent.com/mmariomm/EKGAtlas`,
  **mai a metà di una stampa**). Scambia solo la sua cartella, con la sua chiave: non può diventare
  un'altra estensione.
- **La stazione di stampa** riceve i fogli degli ordini e risponde; non comanda e non legge niente.
  Chi ha il telefono sbloccato e associato può collegare una stazione al PC, ma solo inquadrando il suo
  QR (sullo schermo della stazione, cinque minuti): il PC lo dice (⋯ → Impostazioni, il Registro del ponte).
- **Un PDF da stampare** passa cifrato come tutto il resto, e chi ha il telefono sbloccato può far
  uscire fogli dalla stampante A4 del PC (uno per richiesta, al massimo 15 MB): il registro del ponte
  lo dice.

## Provare in casa

```bash
cd ps-app
node ponte/relay-node.mjs 8787     # il ripetitore e l'app: http://localhost:8787/ponte/
```

Nell'estensione, dalla console del suo service worker (`chrome://extensions` → PS Assist → «service
worker»): `chrome.storage.local.set({ "ponte.host": "http://localhost:8787" }).then(ponteAvvia)` —
vale solo un indirizzo `http://localhost` o `127.0.0.1` —, poi ⋯ → iPhone → «Associa l'iPhone», e il
link del QR in un browser. I test: `node test/ponte-cripto.mjs` (cifratura, logica del ripetitore, il
Worker con un ambiente finto, la configurazione di Cloudflare, e il service
worker del PC in una vm con un telefono finto) e `node test/ext-ponte.mjs` (tutto vero: estensione,
gestionale simulato, ripetitore Node, l'app in formato iPhone in un secondo browser, con la sua rete
fra lei e il ripetitore per perdere messaggi), entrambi in `npm test`.
