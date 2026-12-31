# PS Assist — installa la stampa automatica per QUESTO utente di Windows (con
# -Togli la toglie; -Zitto: senza aprire chrome://extensions). Niente
# amministratore: l'aiutante, questo script e
# SumatraPDF portable vanno in %LOCALAPPDATA%\PSAssist\stampa, e una chiave nel
# registro dell'utente (HKCU) dice a Chrome e a Edge dov'è. Rilanciarlo
# aggiorna la copia. Si lancia con un doppio clic su installa.cmd; si toglie
# con disinstalla.cmd (anche quello copiato in %LOCALAPPDATA%\PSAssist\stampa).
# Guarda i blocchi noti e li dice tutti insieme, ognuno in una riga con che
# cosa chiedere all'IT. (Un criterio che impone gli script firmati non lascia
# partire nemmeno questo script: lo guarda prima installa.cmd.)
# Copia anche l'estensione dello zip in %LOCALAPPDATA%\PSAssist\estensione: caricata
# da lì (una volta, in chrome://extensions), si aggiorna da sola
# attraverso l'aiutante, che tiene la versione di prima in estensione.prima
# (con -Ripristina, cioè ripristina.cmd, torna quella).
# (3.99.4) Una build sola per cartella: sopra la Stampa Infermeria non si installa la build intera, né il contrario (prima
# «3 - Disinstalla»). La Stampa Infermeria chiede il nome della postazione e se resta installata; se no si toglie da sola
# alle 20:30 (la prima che viene, almeno un'ora dopo l'installazione): tutto in estensione\installata.json.
# (3.99.5) La build intera chiede il nome di questo PC (Invio: niente cambia), per riconoscerlo nell'elenco dei dispositivi
# sul telefono: anche lui in installata.json. Il nome del computer in Windows non si legge e non si propone.
# -Togli -Controlla: solo i controlli, senza cancellare (l'aiutante li fa prima di rispondere al telefono); -Solo
# completa|infermeria: chi chiede di togliere (l'aiutante, per una delle due build) non toglie la cartella dell'altra.
# Com'è andata una disinstallazione si annota in %TEMP%\psassist-disinstalla.log (fuori dalla cartella che va via).
# Per le prove su Windows (test/windows/prova.ps1), solo variabili d'ambiente che nessun PC ha: PSA_PROVA_SENZA_CHROME (non
# apre Chrome, non tocca gli appunti), PSA_NOME e PSA_TIENI (le risposte alle domande).
param([switch]$Togli, [switch]$Ripristina, [switch]$Zitto, [switch]$Controlla, [ValidateSet('', 'completa', 'infermeria')][string]$Solo = '')

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$QUI = $PSScriptRoot
$NOME = 'it.psassist.stampa'
# Le estensioni che possono chiamare l'aiutante: PS Assist, nelle sue due build.
# L'ID viene dalla chiave nel manifest, ed è lo stesso su ogni PC, in Chrome e in
# Edge. Un PC ha una build sola, ma autorizzare tutte e due non fa male e tiene
# un unico installa.cmd: la completa e la «Lettura e stampa» (sola lettura).
$ID = 'jhhlgabilanhhnncahahclcjbefaofij'           # PS Assist (completa)
$ID_LETTURA = 'afheakecoidbgjomgfnjmnkblgfhehbl'   # PS Assist · Lettura e stampa (sola lettura)
# La chiave della build «Stampa Infermeria» (tools/lettura.mjs): con lei, il passo guidato in fondo.
$KEY_INFERMERIA = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAytiHbR7RsveimO0o29OJhpUmE25bk0Zt0PWqQl0RJmuKf6vmBsZVMTzB4pd6rCJaSIOQjXj45Q7UcsHvv4KEybD/HSkwIKhdlVUuCJXdwymp7DQf6Ez5vP0QwjkjiI0JinWicVYWJbzDbkN+Xtj7ANugrFpNkcoDXYFwxjzZ1myt4iQ31YftT0oKeC7laW2i20cYt4Ial4e3OcNgHu+Pa8uPFDdLx2zcA4Xv0QXKh7VICL0DJPQL15/Oobp3kRzc05AhJGSa9sLUH5934bkKfkWOyto7QbgU5kcWqgEE17gWfc/JnueFXYo5XTK6R7RiiIZ4z5Tw1lVsOicZ2w5GgwIDAQAB'
# (l'aiutante legge la risposta di -Controlla in UTF-8)
if ($Controlla) { try { [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false } catch { } }

# Com'è andata una disinstallazione, in %TEMP% (la cartella che si toglie non c'è più per dirlo): l'ora, chi l'ha chiesta,
# l'esito, il motivo. Nessun dato di pazienti. Al più 64 KB (poi le righe più vecchie vanno via).
function AnnotaTogli([string]$riga) {
  if (-not $Togli -or $Controlla) { return }
  try {
    $f = Join-Path ([IO.Path]::GetTempPath()) 'psassist-disinstalla.log'
    $chi = if ($Solo) { "aiutante ($Solo)" } elseif ($Zitto) { 'senza finestre' } else { 'a mano' }
    $t = ''
    if ([IO.File]::Exists($f)) { $t = [IO.File]::ReadAllText($f); if ($t.Length -gt 48KB) { $t = $t.Substring($t.Length - 32KB) } }
    $t += ('{0:yyyy-MM-dd HH:mm:ss}  {1}  {2}' -f (Get-Date), $chi, $riga) + "`r`n"
    [IO.File]::WriteAllText($f, $t, (New-Object Text.UTF8Encoding $true))
  } catch { }
}
function Fine([bool]$ok, [string]$testo) {
  Write-Host ''
  if ($ok) { Write-Host "Fatto. $testo" -ForegroundColor Green }
  else { Write-Host "Non riuscito: $testo" -ForegroundColor Red }
  AnnotaTogli $(if ($ok) { "tolta: $testo" } else { "NON tolta: $testo" })
  exit $(if ($ok) { 0 } else { 1 })
}

# (3.97.0) Senza LOCALAPPDATA niente: nessun percorso si costruisce da una variabile vuota (né per installare, né per togliere).
if (-not ([string]$env:LOCALAPPDATA).Trim()) { Write-Host ''; Write-Host 'Non riuscito: la variabile LOCALAPPDATA è vuota. Non tocco niente.' -ForegroundColor Red; AnnotaTogli 'NON tolta: LOCALAPPDATA vuota'; exit 1 }
$CASA = Join-Path $env:LOCALAPPDATA 'PSAssist'
$DOVE = Join-Path $CASA 'stampa'
$EST = Join-Path $CASA 'estensione'
# (scritte per intero: -Togli cancella queste due e nient'altro del registro)
$CHIAVI = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\it.psassist.stampa', 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\it.psassist.stampa'
# SumatraPDF portable, 64 bit, 3.6.1: le impronte sono quelle di questa versione,
# e un file diverso non si usa.
$ZIP_NOME = 'SumatraPDF-3.6.1-64.zip'
$ZIP_URL = "https://www.sumatrapdfreader.org/dl/rel/3.6.1/$ZIP_NOME"
$ZIP_SHA256 = '98B33A518D42986856D225064B0CD2D3643ECF78CBF84AB873D26CC51877A544'
$EXE_SHA256 = '719F689B34F47BE8CA105CE8484948474DAFDE0E106BAB599E4A89326070C3D0'
# AppLocker e WDAC guardano anche i .cmd: la regola va sulla cartella intera
$CARTELLA_IT = "consentire (AppLocker/WDAC) la cartella $DOVE intera: host.cmd, host.ps1, installa.ps1, disinstalla.cmd, SumatraPDF.exe (regola per percorso o per hash)"

# 0. PowerShell in modalità limitata (AppLocker/WDAC): qui non si va avanti, e
# l'aiutante non potrebbe nemmeno rispondere a Chrome.
if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') {
  Write-Host "PowerShell su questo PC è in modalità limitata ($($ExecutionContext.SessionState.LanguageMode)): una regola dell'IT blocca gli script, e l'aiutante di stampa non potrebbe rispondere."
  Write-Host "  Da chiedere all'IT: $CARTELLA_IT, con gli script in modalità FullLanguage."
  Fine $false 'PowerShell in modalità limitata.'
}

# Il primo collegamento (junction, symlink: un «reparse point») in $dir, $dir compresa; '' se non ce n'è. Non entra nei
# collegamenti (li trova e si ferma): Remove-Item -Recurse di PowerShell 5.1 li può seguire, e cancellare quello a cui portano.
function Collegamento([string]$dir) {
  $pila = New-Object System.Collections.Stack
  $pila.Push((Get-Item -LiteralPath $dir -Force))
  while ($pila.Count) {
    $x = $pila.Pop()
    if ($x.Attributes -band [IO.FileAttributes]::ReparsePoint) { return $x.FullName }
    if ($x.PSIsContainer) { foreach ($y in @(Get-ChildItem -LiteralPath $x.FullName -Force)) { $pila.Push($y) } }
  }
  ''
}
# (3.99.4) Ogni cancellazione di una cartella passa di qui: prima Collegamento (un collegamento dentro: non si cancella
# niente, e lo si dice), poi Remove-Item; un errore non si nasconde. (Il 5.1 a volte lascia una cartella «non vuota» per
# un attimo, mentre Windows finisce di togliere i file: si riprova due volte.)
function Via([string]$dir) {
  if (-not (Test-Path -LiteralPath $dir)) { return }
  $c = Collegamento $dir
  if ($c) { throw "non cancello $dir`: dentro c'è un collegamento (junction o symlink): $c" }
  for ($i = 1; ; $i++) {
    try { Remove-Item -LiteralPath $dir -Recurse -Force; return }
    catch { if (-not (Test-Path -LiteralPath $dir)) { return }; if ($i -ge 3) { throw }; Start-Sleep -Milliseconds 300 }
  }
}
function Versione([string]$v) { $x = $null; if ([version]::TryParse($v, [ref]$x)) { $x } else { [version]'0.0' } }
function VersioneIn([string]$dir) { try { [string](Get-Content -LiteralPath (Join-Path $dir 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version } catch { '' } }
# (3.99.4) Quale build c'è in quella cartella: 'infermeria' (la chiave della Stampa Infermeria), 'completa' (un'altra
# chiave: la build intera), '' (nessun manifest leggibile).
function Build([string]$dir) {
  try { $k = [string](Get-Content -LiteralPath (Join-Path $dir 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json).key } catch { return '' }
  if ($k -eq $KEY_INFERMERIA) { 'infermeria' } else { 'completa' }
}
function BuildNome([string]$b) { if ($b -eq 'infermeria') { 'PS Assist · Stampa Infermeria' } else { 'PS Assist (PC completo del medico)' } }
# (3.99.4) La Stampa Infermeria si toglie da sola alla prima 20:30 (ora di questo PC) almeno un'ora dopo `$ora`: installata
# alle 19:29, alle 20:30 di oggi; alle 19:45 o alle 20:31, alle 20:30 di domani. Un istante fisso (scritto in installata.json):
# cambiare l'ora o il fuso del PC dopo non lo sposta. (test/windows/prova.ps1 la prova a varie ore.)
function Alle2030([datetime]$ora) {
  $t = $ora.Date.AddHours(20).AddMinutes(30)
  if (($t - $ora).TotalMinutes -lt 60) { $t = $ora.Date.AddDays(1).AddHours(20).AddMinutes(30) }
  $t
}
function Millisecondi([datetime]$t) { [long](($t.ToUniversalTime().Ticks - 621355968000000000) / 10000) }
function DaMillisecondi([long]$ms) { [DateTimeOffset]::FromUnixTimeMilliseconds($ms).LocalDateTime }
function Giorno([datetime]$t) {
  $g = if ($t.Date -eq (Get-Date).Date) { 'oggi' } elseif ($t.Date -eq (Get-Date).Date.AddDays(1)) { 'domani' } else { '' }
  ('{0} {1:dd\/MM}' -f $g, $t).Trim()
}
# Un nome scritto dal medico, come quelli delle stazioni: niente caratteri di controllo, spazi semplici, al più 40 caratteri
function NomePulito([string]$r) {
  $n = (([string]$r -replace '[\u0000-\u001f\u007f-\u009f\u2028\u2029]', ' ') -replace '\s+', ' ').Trim()
  if ($n.Length -gt 40) { $n = $n.Substring(0, 40).TrimEnd(); if ($n.Length -and [char]::IsHighSurrogate($n[$n.Length - 1])) { $n = $n.Substring(0, $n.Length - 1) } }
  $n
}
function Installata([string]$dir) { try { Get-Content -LiteralPath (Join-Path $dir 'installata.json') -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $null } }

# ---- togliere ----------------------------------------------------------------
# (3.97.0: lo chiede anche il telefono, attraverso l'aiutante, per tutt'e due le build.) Prima i controlli, e solo se passano
# tutti si cancella: una cartella sola, <LOCALAPPDATA>\PSAssist, che deve essere proprio quella, con i nostri file dentro e
# nessun collegamento; le due chiavi del registro scritte qui sopra; i nostri file temporanei psassist-*.
if ($Togli) {
  $base = ([string]$env:LOCALAPPDATA).TrimEnd('\', '/')
  $tolgo = [IO.Path]::Combine($base, 'PSAssist')
  # un percorso locale intero: in Windows «C:\…» (mai \\server\…); altrove «/…» (solo le prove, test/stampa-host.mjs)
  $locale = if ([IO.Path]::DirectorySeparatorChar -eq '\') { $base -match '^[A-Za-z]:\\[^\\]' } else { $base -match '^/[^/]' }
  $no = ''
  try {
    if (-not $locale -or [IO.Path]::GetFullPath($tolgo) -ne $tolgo -or $tolgo -ne $CASA -or (Split-Path -Leaf $tolgo) -ne 'PSAssist') { $no = "la cartella da togliere non è proprio <LOCALAPPDATA>\PSAssist ($tolgo)" }
    elseif (Test-Path -LiteralPath $tolgo) {
      # i nostri file, dentro: se non ci sono, quella cartella non l'abbiamo fatta noi
      $segni = @((Join-Path (Join-Path $tolgo 'stampa') 'installa.ps1'), (Join-Path (Join-Path $tolgo 'stampa') 'host.ps1'))
      if (@($segni | Where-Object { -not [IO.File]::Exists($_) }).Count) { $no = "in $tolgo non ci sono i file di PS Assist (stampa\installa.ps1, stampa\host.ps1)" }
      else {
        $c = Collegamento $tolgo
        if ($c) { $no = "in $tolgo c'è un collegamento (junction o symlink): $c" }
        elseif ($Solo) {
          # (3.99.4) chi chiede per una build non toglie l'altra: le due build sullo stesso utente di Windows
          foreach ($e in 'estensione', 'estensione.prima', 'estensione.nuova') {
            $b = Build (Join-Path $tolgo $e)
            if ($b -and $b -ne $Solo) { $no = "in $(Join-Path $tolgo $e) c'è $(BuildNome $b), non $(BuildNome $Solo)"; break }
          }
        }
      }
    }
  } catch { $no = "non riesco a guardare dentro $tolgo ($($_.Exception.Message))" }
  if ($no) { Fine $false "non cancello niente: $no. Guarda che cosa c'è e toglila a mano." }
  if ($Controlla) { Write-Host 'Controlli passati: si può togliere.'; exit 0 }
  # (dopo la 3.99.4) Una riga prima di cancellare, l'esito («tolta» o «NON tolta», da Fine) dopo: fra le due passa il giro
  # dei file temporanei, e il registro non deve tacere su una disinstallazione in corso.
  AnnotaTogli "inizio: controlli passati, tolgo $tolgo e le due chiavi"
  # (ogni pezzo per conto suo, e ogni errore detto: quello che non va via lo dice anche il controllo, sotto)
  $errori = @()
  foreach ($k in $CHIAVI) { try { if (Test-Path -Path $k) { Remove-Item -Path $k -Recurse -Force } } catch { $errori += "$k ($($_.Exception.Message))" } }
  # l'aiutante, SumatraPDF e le sue impostazioni, il registro delle stampe, l'estensione. I due segni
  # (stampa\installa.ps1 e stampa\host.ps1) per ultimi: un file bloccato a metà lascia una cartella che si riconosce,
  # e disinstalla.cmd, rilanciato, la toglie.
  if (Test-Path -LiteralPath $tolgo) {
    $st = Join-Path $tolgo 'stampa'
    foreach ($x in @(Get-ChildItem -LiteralPath $tolgo -Force | Where-Object { $_.Name -ne 'stampa' })) { try { Via $x.FullName } catch { $errori += "$($x.FullName) ($($_.Exception.Message))" } }
    if (Test-Path -LiteralPath $st) { foreach ($x in @(Get-ChildItem -LiteralPath $st -Force | Where-Object { $_.Name -ne 'installa.ps1' -and $_.Name -ne 'host.ps1' })) { try { Via $x.FullName } catch { $errori += "$($x.FullName) ($($_.Exception.Message))" } } }
    if (-not $errori.Count) { try { Via $tolgo } catch { $errori += "$tolgo ($($_.Exception.Message))" } }
  }
  # i fogli temporanei di una stampa interrotta (etichette di pazienti), e quello che resta di un aggiornamento fermato a metà
  # (anche lì, niente che passi per un collegamento)
  Get-ChildItem -LiteralPath ([IO.Path]::GetTempPath()) -Filter 'psassist-*.pdf' -ErrorAction SilentlyContinue | Where-Object { -not $_.PSIsContainer } | ForEach-Object { $f = $_.FullName; try { Remove-Item -LiteralPath $f -Force } catch { $errori += "$f ($($_.Exception.Message))" } }
  Get-ChildItem -LiteralPath ([IO.Path]::GetTempPath()) -Filter 'psassist-agg-*' -ErrorAction SilentlyContinue | ForEach-Object { $f = $_.FullName; try { Via $f } catch { $errori += "$f ($($_.Exception.Message))" } }
  $resta = @($CHIAVI | Where-Object { Test-Path -Path $_ }) + @(if (Test-Path -LiteralPath $tolgo) { $tolgo }) +
    @(Get-ChildItem -LiteralPath ([IO.Path]::GetTempPath()) -Filter 'psassist-*.pdf' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
  if ($resta.Count) { Fine $false ("resta ancora: {0}{1}. Chiudi Chrome e Edge e rilancia disinstalla.cmd." -f ($resta -join ', '), $(if ($errori.Count) { " (errori: $($errori -join '; '))" } else { '' })) }
  # L'estensione caricata in Chrome (o Edge) da uno script non si toglie: si apre la pagina, e lo si dice.
  if (-not $Zitto -and -not $env:PSA_PROVA_SENZA_CHROME) { try { Start-Process -FilePath 'chrome' -ArgumentList 'chrome://extensions' -ErrorAction Stop } catch { } }
  Write-Host ''
  Write-Host "Ultimo passo, in Chrome (si è aperta la pagina chrome://extensions; se no, scrivila nella barra degli indirizzi):" -ForegroundColor Yellow
  Write-Host "  su «PS Assist · Stampa Infermeria» (o «PS Assist») premi Rimuovi. In Edge: edge://extensions."
  Fine $true "La stampa automatica è tolta: PS Assist torna al dialogo di stampa. Ora puoi cancellare la cartella dello zip. (Se caricavi l'estensione da $EST, toglila anche da chrome://extensions.)"
}

# ---- ripristinare (ripristina.cmd) -------------------------------------------
# La versione di prima dell'ultimo aggiornamento: estensione.prima torna
# estensione. Quella di prima non si tocca finché non è al suo posto.
if ($Ripristina) {
  $prima = Join-Path $CASA 'estensione.prima'
  $v = VersioneIn $prima
  if (-not $v) { Fine $false "non c'è una versione di prima da rimettere ($prima)." }
  $bOra = Build $EST; $bPrima = Build $prima
  if ($bOra -and $bOra -ne $bPrima) { Fine $false "in $prima c'è $(BuildNome $bPrima), in $EST $(BuildNome $bOra): non le scambio." }
  try {
    Via $EST
    Rename-Item -LiteralPath $prima -NewName 'estensione'
  } catch { Fine $false "la cartella $EST è in uso ($($_.Exception.Message)): chiudi Chrome e Edge e rilancia ripristina.cmd." }
  Fine $true "Rimessa la $v in $EST. In chrome://extensions premi ⟳ su PS Assist (o chiudi e riapri Chrome)."
}

# ---- installare --------------------------------------------------------------
# L'estensione dello zip (la cartella extension accanto a questa) e la build che c'è già: una build sola per cartella.
$zipEst = Join-Path (Split-Path $QUI) 'extension'
$vZip = VersioneIn $zipEst
$bZip = if ($vZip) { Build $zipEst } else { '' }
if ($bZip -and $QUI -ne $DOVE) {
  foreach ($e in 'estensione', 'estensione.prima') {
    $b = Build (Join-Path $CASA $e)
    if ($b -and $b -ne $bZip) {
      Write-Host ''
      Write-Host "Su questo utente di Windows c'è già $(BuildNome $b) ($(Join-Path $CASA $e))." -ForegroundColor Yellow
      Write-Host "  Le due build non stanno nella stessa cartella: prima toglila con «3 - Disinstalla» (o disinstalla.cmd), poi rilancia questa installazione."
      Fine $false "non installo $(BuildNome $bZip) sopra $(BuildNome $b). Non ho toccato niente."
    }
  }
}
# La Stampa Infermeria: il nome della postazione e se resta installata (le risposte, anche le vecchie, in installata.json)
$infermeria = $bZip -eq 'infermeria' -and $QUI -ne $DOVE
$prima = Installata $EST
$scelta = $null
if ($infermeria) {
  $nomePrima = if ($prima -and $prima.nome) { [string]$prima.nome } else { '' }
  $predefinito = if ($nomePrima) { $nomePrima } else { 'Infermeria' }
  $r = $env:PSA_NOME
  if ($null -eq $r) { Write-Host ''; try { $r = Read-Host "Nome di questa postazione (Invio: $predefinito)" } catch { $r = '' } }
  $n = NomePulito $r
  if (-not $n) { $n = $predefinito }
  $t = $env:PSA_TIENI
  if ($null -eq $t) { try { $t = Read-Host 'Resta installata anche dopo le 20:30? s = resta, Invio = no (si toglie da sola alle 20:30)' } catch { $t = '' } }
  $tieni = ([string]$t).Trim() -match '^(s|si|sì|y|yes)$'
  $ora = Get-Date
  $scelta = [ordered]@{ nome = $n; tieni = $tieni; scade = $(if ($tieni) { $null } else { Alle2030 $ora }) }
}

# (3.99.5) Il PC completo del medico: il nome, per riconoscerlo sul telefono (⋯ → Dispositivi). Invio: niente cambia.
$nomePc = ''
if ($bZip -eq 'completa' -and $QUI -ne $DOVE) {
  $r = $env:PSA_NOME
  if ($null -eq $r -and -not $Zitto) {
    Write-Host ''
    Write-Host "Il nome serve a riconoscere questo PC sull'iPhone, in Dispositivi (Invio: resta com'è)."
    try { $r = Read-Host 'Nome di questo PC (per esempio: Ambulatorio 2)' } catch { $r = '' }
  }
  $nomePc = NomePulito $r
}

# 1. La copia di lavoro: sempre la stessa cartella, nel profilo dell'utente
# (non Documenti, che spesso sta su un server o su OneDrive).
Write-Host "Copio l'aiutante in $DOVE..."
$null = New-Item -ItemType Directory -Path $DOVE -Force
if ($QUI -ne $DOVE) {
  foreach ($f in 'host.cmd', 'host.ps1', 'installa.ps1', 'disinstalla.cmd', 'ripristina.cmd') { Copy-Item -LiteralPath (Join-Path $QUI $f) -Destination $DOVE -Force }
}
# L'estensione dello zip, se non è più vecchia di quella già installata: copiata sopra, e via i file che la versione
# dello zip non ha più (installata.json resta: lo si riscrive qui sotto); manifest.json per ultimo.
# installata.json dice all'estensione che gira da qui, e che l'aggiornamento può scambiare questa cartella; con
# «quando», l'ora di questa installazione, e (la Stampa Infermeria) nome, tieni e scade; (la build intera) nome, se c'è:
# l'estensione lo prende una volta (poi vale quello che il medico le dà nella pagina iPhone). Con Invio resta quello di
# prima, con l'ora in cui era stato dato (nomeDi): l'estensione, che l'ha già preso, non lo riprende.
# Riscritto anche quando lo zip è più vecchio (l'estensione resta quella): le risposte di adesso valgono.
function Specchio([string]$da, [string]$a) {
  $null = New-Item -ItemType Directory -Path $a -Force
  $c = Collegamento $a
  if ($c) { throw "in $a c'è un collegamento (junction o symlink): $c" }
  Get-ChildItem -LiteralPath $da -Force | Where-Object { $_.Name -ne 'manifest.json' } | Copy-Item -Destination $a -Recurse -Force
  $base = (Get-Item -LiteralPath $a -Force).FullName.TrimEnd('\', '/')
  foreach ($x in @(Get-ChildItem -LiteralPath $a -Recurse -Force | Sort-Object { $_.FullName.Length } -Descending)) {
    $rel = $x.FullName.Substring($base.Length).TrimStart('\', '/')
    if ($rel -eq 'installata.json' -or $rel -eq 'manifest.json') { continue }
    if (-not (Test-Path -LiteralPath (Join-Path $da $rel))) { Via $x.FullName }
  }
  Copy-Item -LiteralPath (Join-Path $da 'manifest.json') -Destination $a -Force
}
if ($vZip -and $QUI -ne $DOVE) {
  $vOra = VersioneIn $EST
  if ((Versione $vZip) -ge (Versione $vOra)) {
    Write-Host "Copio l'estensione ($vZip) in $EST..."
    try { Specchio $zipEst $EST } catch { Fine $false "l'estensione non si copia in $EST ($($_.Exception.Message)): chiudi Chrome e Edge e rilancia l'installazione." }
  } else { Write-Host "Lascio l'estensione $vOra in ${EST}: lo zip ha la $vZip, più vecchia." }
  $quando = [ordered]@{ da = 'installa.cmd'; quando = (Millisecondi (Get-Date)) }
  if ($scelta) {
    $quando.nome = $scelta.nome
    $quando.tieni = $scelta.tieni
    if (-not $scelta.tieni) { $quando.scade = Millisecondi $scelta.scade }
  } elseif ($nomePc) { $quando.nome = $nomePc }
  elseif ($prima -and $prima.nome) {
    $quando.nome = [string]$prima.nome
    $quando.nomeDi = [long]$(if ($prima.nomeDi) { $prima.nomeDi } else { $prima.quando })
  }
  [IO.File]::WriteAllText((Join-Path $EST 'installata.json'), ($quando | ConvertTo-Json -Compress), (New-Object Text.UTF8Encoding $false))
}

# 2. I blocchi noti, ognuno in una riga con quello che va chiesto all'IT:
# tutti, anche se SumatraPDF non arriva, così l'IT ha un elenco solo.
$blocchi = @()
function Blocco([string]$cosa, [string]$it) { $script:blocchi += [pscustomobject]@{ cosa = $cosa; it = $it } }
function Valore([string]$chiave, [string]$nome) { try { (Get-ItemProperty -Path $chiave -Name $nome -ErrorAction Stop).$nome } catch { $null } }
function Elenco([string]$chiave) {
  try { @((Get-ItemProperty -Path $chiave -ErrorAction Stop).PSObject.Properties | Where-Object { $_.Name -match '^\d+$' } | ForEach-Object { [string]$_.Value }) } catch { @() }
}
foreach ($b in @(@{ nome = 'Chrome'; chiave = 'Google\Chrome' }, @{ nome = 'Edge'; chiave = 'Microsoft\Edge' })) {
  foreach ($radice in 'HKLM:', 'HKCU:') {
    $pol = "$radice\SOFTWARE\Policies\$($b.chiave)"
    if ((Valore $pol 'NativeMessagingUserLevelHosts') -eq 0) {
      Blocco "$($b.nome) non accetta aiutanti installati dall'utente (criterio NativeMessagingUserLevelHosts disattivato)" "registrare $NOME in HKLM\SOFTWARE\$($b.chiave)\NativeMessagingHosts\$NOME col percorso di $DOVE\$NOME.json, o permettere gli aiutanti dell'utente"
    }
    # (i nomi di prima dei criteri, che i modelli di criteri vecchi usano ancora)
    $no = @(Elenco "$pol\NativeMessagingBlocklist") + @(Elenco "$pol\NativeMessagingBlacklist")
    if (($no -contains '*' -or $no -contains $NOME) -and (@(Elenco "$pol\NativeMessagingAllowlist") + @(Elenco "$pol\NativeMessagingWhitelist")) -notcontains $NOME) {
      Blocco "$($b.nome) vieta gli aiutanti (criterio NativeMessagingBlocklist)" "aggiungere $NOME a NativeMessagingAllowlist"
    }
  }
}
foreach ($radice in 'HKCU:', 'HKLM:') {
  if ((Valore "$radice\SOFTWARE\Policies\Microsoft\Windows\System" 'DisableCMD') -eq 1) {
    Blocco 'il prompt dei comandi è vietato anche agli script (criterio DisableCMD = 1): Chrome avvia l''aiutante con cmd.exe' "impostare DisableCMD = 2 (vieta il prompt, lascia gli script), o nessun criterio"
  }
}

# 3. SumatraPDF: c'è già, giusto; o dallo zip (in questa cartella o in
# Download, se l'hai scaricato col browser); o, solo se manca, dal sito.
function Giusto([string]$f, [string]$sha) { (Test-Path -LiteralPath $f) -and (Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash -eq $sha }
$exe = Join-Path $DOVE 'SumatraPDF.exe'
if (-not (Giusto $exe $EXE_SHA256)) {
  if (Giusto (Join-Path $QUI 'SumatraPDF.exe') $EXE_SHA256) { Copy-Item -LiteralPath (Join-Path $QUI 'SumatraPDF.exe') -Destination $exe -Force }
  else {
    $zip = @((Join-Path $QUI $ZIP_NOME), (Join-Path (Join-Path $env:USERPROFILE 'Downloads') $ZIP_NOME)) | Where-Object { Giusto $_ $ZIP_SHA256 } | Select-Object -First 1
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ('psassist-sumatra-{0}' -f [guid]::NewGuid().ToString('N'))
    try {
      if ($zip) { Write-Host "Uso $zip (impronta controllata)." }
      else {
        Write-Host 'Scarico SumatraPDF (portable, 64 bit) dal sito ufficiale...'
        $zip = "$tmp.zip"
        try {
          [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
          try { [Net.WebRequest]::DefaultWebProxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials } catch { }   # il proxy dell'ospedale, se c'è
          Invoke-WebRequest -Uri $ZIP_URL -OutFile $zip -UseBasicParsing
        } catch { throw "il download non è riuscito ($($_.Exception.Message))" }
        if (-not (Giusto $zip $ZIP_SHA256)) { throw 'il file scaricato non è quello atteso (impronta SHA-256 diversa)' }
      }
      Expand-Archive -LiteralPath $zip -DestinationPath $tmp
      $dentro = Get-ChildItem -LiteralPath $tmp -Filter 'SumatraPDF*.exe' | Select-Object -First 1
      if (-not $dentro -or -not (Giusto $dentro.FullName $EXE_SHA256)) { throw 'nello zip non c''è il SumatraPDF atteso' }
      Move-Item -LiteralPath $dentro.FullName -Destination $exe -Force
    } catch {
      Write-Host "SumatraPDF: $($_.Exception.Message)."
      Write-Host "Scaricalo col browser: $ZIP_URL (passa anche da files.sumatrapdfreader.org)."
      Write-Host "Lascia $ZIP_NOME in Download (o in questa cartella) e rilancia installa.cmd: lo uso se l'impronta SHA-256 è $ZIP_SHA256."
      Blocco "manca SumatraPDF.exe: $($_.Exception.Message)" "se il proxy lo blocca, consentire www.sumatrapdfreader.org e files.sumatrapdfreader.org, o darmi $ZIP_NOME (SHA-256 $ZIP_SHA256)"
    } finally {
      if ($zip -eq "$tmp.zip") { Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue }
      try { Via $tmp } catch { }
    }
  }
}

if (Giusto $exe $EXE_SHA256) {
  # SumatraPDF parte davvero? (un file che non c'è: deve uscire subito, senza stampare niente)
  try {
    $prova = Start-Process -FilePath $exe -ArgumentList '-print-to', '"PS Assist prova"', '-silent', ('"{0}"' -f (Join-Path ([IO.Path]::GetTempPath()) 'psassist-nessuno.pdf')) -PassThru -WindowStyle Hidden
    if (-not $prova.WaitForExit(15000)) { try { $prova.Kill() } catch { }; throw 'non ha finito in 15 secondi' }
  } catch {
    Blocco "SumatraPDF.exe non parte da $DOVE ($($_.Exception.Message))" "$CARTELLA_IT; SumatraPDF.exe 3.6.1, firmato «Krzysztof Kowalczyk», SHA-256 $EXE_SHA256"
  }

  # 4. Il «manifest» dell'aiutante, nella copia, e la chiave che lo indica a
  # Chrome e a Edge (solo per questo utente). Senza SumatraPDF no: Chrome
  # crederebbe di avere un aiutante che non può stampare.
  $json = Join-Path $DOVE "$NOME.json"
  $manifest = [ordered]@{
    name = $NOME
    description = 'PS Assist: stampa automatica'
    path = 'host.cmd'
    type = 'stdio'
    allowed_origins = @("chrome-extension://$ID/", "chrome-extension://$ID_LETTURA/")
  }
  [IO.File]::WriteAllText($json, ($manifest | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
  foreach ($k in $CHIAVI) { $null = New-Item -Path $k -Value $json -Force }
}

# La build «Stampa Infermeria» (la chiave della mini): il passo che resta, guidato. Chrome non lascia
# caricare un'estensione da uno script senza amministratore: la si carica una volta, a mano.
$infermeria = $false
try { $infermeria = [string](Get-Content -LiteralPath (Join-Path $EST 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json).key -eq $KEY_INFERMERIA } catch { }
if ($infermeria -and -not $blocchi.Count) {
  if (-not $env:PSA_PROVA_SENZA_CHROME) {
    try { Set-Clipboard -Value $EST } catch { }
    try { Start-Process -FilePath 'chrome' -ArgumentList 'chrome://extensions' -ErrorAction Stop } catch { }
  }
  Write-Host ''
  Write-Host 'Ultimo passo, una volta sola, in Chrome (si è aperta la pagina chrome://extensions; se no, scrivila nella barra degli indirizzi):' -ForegroundColor Yellow
  Write-Host '  1. in alto a destra accendi «Modalità sviluppatore»;'
  Write-Host '  2. premi «Carica estensione non pacchettizzata»;'
  Write-Host "  3. nella casella in basso «Cartella» incolla (Ctrl+V) $EST e premi «Seleziona cartella»."
  Write-Host '  Si apre da sola la pagina «PS Assist · Stampa Infermeria»: il QR da inquadrare col telefono del medico e le due stampanti.'
} elseif (VersioneIn $EST) {
  Write-Host ''
  Write-Host "Una volta sola: in chrome://extensions «Carica estensione non pacchettizzata» → $EST (non la cartella dello zip). Da lì si aggiorna da sola."
  if ($nomePc) { Write-Host "Nome di questo PC: «$nomePc» (si cambia nel pannello: ⋯ → iPhone → «Questo PC»)." -ForegroundColor Yellow }
}
if ($blocchi.Count) {
  Write-Host ''
  Write-Host 'Qui la stampa automatica non può funzionare finché l''IT non toglie questi blocchi:' -ForegroundColor Yellow
  foreach ($x in $blocchi) { Write-Host "- $($x.cosa)."; Write-Host "  Da chiedere all'IT: $($x.it)." }
  Fine $false ('{0} da togliere (qui sopra). PS Assist intanto usa il dialogo di stampa.' -f $(if ($blocchi.Count -eq 1) { '1 blocco' } else { "$($blocchi.Count) blocchi" }))
}
if ($infermeria) {
  # quello che c'è scritto in installata.json, adesso: il nome, e se resta o a che ora si toglie (e che cosa è cambiato)
  $ins = Installata $EST
  Write-Host ''
  Write-Host "Nome della postazione: «$($ins.nome)»." -ForegroundColor Yellow
  if ($ins.tieni -eq $true) { Write-Host 'Resta installata: non si toglie da sola. Si toglie dal telefono del medico (Disinstalla) o con «3 - Disinstalla».' -ForegroundColor Yellow }
  elseif ($ins.scade) { $t = DaMillisecondi ([long]$ins.scade); Write-Host "Si toglie da sola alle $($t.ToString('HH\:mm')) di $(Giorno $t). Rilanciare l'installazione cambia nome e scelta, e rifà l'ora." -ForegroundColor Yellow }
  if ($prima) {
    $cambi = @()
    if ($prima.nome -and [string]$prima.nome -ne [string]$ins.nome) { $cambi += "il nome era «$($prima.nome)»" }
    $eraTieni = $prima.tieni -eq $true
    if ($eraTieni -ne ($ins.tieni -eq $true)) { $cambi += $(if ($eraTieni) { 'prima restava installata' } else { 'prima si toglieva da sola' }) }
    if ($cambi.Count) { Write-Host ("Cambiato: {0}." -f ($cambi -join '; ')) }
  }
  Fine $true 'Poi, nella pagina della stazione: collegala (il QR, dal telefono del medico: ⋯ → Scansiona il QR) e scegli le due stampanti, con la prova.'
}
Fine $true "Torna su PS Assist: menu ⋯ → Impostazioni → Stampa automatica. Scegli l'etichettatrice e l'A4, e premi «Prova» su tutt'e due."
