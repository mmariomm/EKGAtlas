# PS Assist — la prova su Windows VERO (Windows PowerShell 5.1) degli script di stampa/ e dei lanciatori dello zip:
# l'installazione col doppio clic (le due build), «estrai prima», l'aggiornamento dell'aiutante (anche interrotto a metà),
# la disinstallazione (a mano, senza finestre, dal telefono attraverso l'aiutante) e i suoi rifiuti, la politica degli
# script «Restricted», un file bloccato, le domande della Stampa Infermeria (nome, «resta installata», le 20:30) e quella della build intera (il nome del PC).
#
# Tutto in un recinto: LOCALAPPDATA, TEMP e TMP dei processi figli puntano a cartelle nuove sotto -Radice (il profilo vero
# non si tocca). Le sole cose fuori dal recinto sono le due chiavi HKCU dell'aiutante (Software\Google\Chrome e
# Software\Microsoft\Edge\NativeMessagingHosts\it.psassist.stampa): se ci sono già, la prova non parte (-Forza per
# andare avanti lo stesso), e alla fine non ci sono più. Niente Chrome (PSA_PROVA_SENZA_CHROME), niente rete.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File test\windows\prova.ps1 -Pacchetto ps-assist.zip -Aggiornamento aggiornamento-99.zip
# (i due zip li fa test/windows/prepara.mjs, dopo npm run dist)
param(
  [Parameter(Mandatory = $true)][string]$Pacchetto,
  [Parameter(Mandatory = $true)][string]$Aggiornamento,
  [string]$Radice = '',
  [switch]$Forza
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ($PSVersionTable.PSVersion.Major -ne 5) { throw "questa prova è per Windows PowerShell 5.1 (questo è $($PSVersionTable.PSVersion))" }
$Pacchetto = (Resolve-Path -LiteralPath $Pacchetto).Path
$Aggiornamento = (Resolve-Path -LiteralPath $Aggiornamento).Path
if (-not $Radice) { $Radice = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { [IO.Path]::GetTempPath() } }

$CHIAVI = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\it.psassist.stampa', 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\it.psassist.stampa'
$COMPLETA = 'chrome-extension://jhhlgabilanhhnncahahclcjbefaofij/'
$STAZIONE = 'chrome-extension://afheakecoidbgjomgfnjmnkblgfhehbl/'
$PS = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'

$script:ko = 0; $script:si = 0
# (lo stdin dei processi figli: .NET lo apre con la codifica della console, e se è UTF-8 «con BOM» ci scrive EF BB BF prima
# di tutto — l'aiutante leggerebbe una lunghezza sbagliata. Chrome manda solo i byte: così anche qui)
try { [Console]::InputEncoding = New-Object Text.UTF8Encoding $false } catch { }
function Check([bool]$c, [string]$m) { if ($c) { $script:si++; Write-Host "  OK  $m" } else { $script:ko++; Write-Host "  NO  $m" -ForegroundColor Red } }
function Titolo([string]$t) { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }
function Breve([string]$t) { $r = @($t -split "`r?`n" | Where-Object { $_.Trim() }); ($r | Select-Object -Last 4) -join ' / ' }

if (-not $Forza -and @($CHIAVI | Where-Object { Test-Path -Path $_ }).Count) { throw "le chiavi dell'aiutante ci sono già in HKCU (un PS Assist vero?): non tocco niente. -Forza per andare avanti" }

# ---- il recinto ------------------------------------------------------------------------------------------------
$S = Join-Path $Radice ('psa prova ' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$PROFILO = Join-Path $S "Utente D'Àngelo"
$LAD = Join-Path $PROFILO 'AppData\Local'
$TMPD = Join-Path $LAD 'Temp'
$CASA = Join-Path $LAD 'PSAssist'
$EST = Join-Path $CASA 'estensione'
$PRIMA = Join-Path $CASA 'estensione.prima'
$STAMPA = Join-Path $CASA 'stampa'
$ZIPDIR = Join-Path $S "Scaricati dall'ò\ps assist"
$LOGDIS = Join-Path $TMPD 'psassist-disinstalla.log'
foreach ($d in $LAD, $TMPD, $ZIPDIR, (Join-Path $LAD 'Vicino')) { $null = New-Item -ItemType Directory -Path $d -Force }
$CANARINI = @((Join-Path $PROFILO 'canarino.txt'), (Join-Path $LAD 'canarino.txt'), (Join-Path $LAD 'Vicino\canarino.txt'), (Join-Path $TMPD 'canarino.txt'))
foreach ($c in $CANARINI) { [IO.File]::WriteAllText($c, 'resta') }
function Canarini { @($CANARINI | Where-Object { -not [IO.File]::Exists($_) -or [IO.File]::ReadAllText($_) -ne 'resta' }).Count -eq 0 }
$collegamenti = New-Object System.Collections.ArrayList
$processi = New-Object System.Collections.ArrayList

$envPrima = @{}
foreach ($k in 'LOCALAPPDATA', 'TEMP', 'TMP', 'PSA_PROVA_SENZA_CHROME', 'PSA_NOME', 'PSA_TIENI', 'PSA_PROVA_FERMA', 'PSExecutionPolicyPreference') { $envPrima[$k] = [Environment]::GetEnvironmentVariable($k) }
# (dopo la 3.99.4) Giù un processo e tutto il suo albero. taskkill /T può dire «could not be terminated» per un figlio che
# sta già uscendo da solo: con $ErrorActionPreference = 'Stop' quella riga su stderr diventava un errore che fermava la
# prova intera (successo una volta, in CI, a metà degli aggiornamenti uccisi). Qui non si ferma niente: chi deve sapere
# se il processo è finito lo guarda dopo (WaitForExit).
function GiuAlbero([int]$id) { try { $ErrorActionPreference = 'Continue'; & taskkill.exe /T /F /PID $id 2>&1 | Out-Null } catch { } }
function Ambiente([hashtable]$a) { foreach ($k in $a.Keys) { [Environment]::SetEnvironmentVariable($k, $a[$k]) } }

# ---- gli attrezzi ----------------------------------------------------------------------------------------------
# Un .cmd come lo apre un doppio clic (cmd.exe /c ""file" ", dalla sua cartella); stdin chiuso: «pause» passa.
function Lancia([string]$cmd, [int]$secondi = 240, [hashtable]$amb = @{}) {
  $si = New-Object Diagnostics.ProcessStartInfo
  $si.FileName = $env:ComSpec
  $si.Arguments = '/c ""' + $cmd + '" "'
  $si.WorkingDirectory = Split-Path $cmd
  $si.UseShellExecute = $false
  $si.RedirectStandardInput = $true; $si.RedirectStandardOutput = $true; $si.RedirectStandardError = $true
  foreach ($k in $amb.Keys) { if ($null -eq $amb[$k]) { $si.EnvironmentVariables.Remove($k) } else { $si.EnvironmentVariables[$k] = $amb[$k] } }
  $p = [Diagnostics.Process]::Start($si)
  $p.StandardInput.Close()
  $o = $p.StandardOutput.ReadToEndAsync(); $e = $p.StandardError.ReadToEndAsync()
  if (-not $p.WaitForExit($secondi * 1000)) { GiuAlbero $p.Id; return [pscustomobject]@{ codice = -1; testo = "(fermato dopo $secondi s) " } }
  $null = $o.Wait(30000); $null = $e.Wait(30000)
  [pscustomobject]@{ codice = $p.ExitCode; testo = [string]$o.Result + [string]$e.Result }
}
# Un .ps1 con powershell.exe (come lo chiamano i .cmd e l'aiutante), con l'ambiente cambiato per lui solo.
function Script([string]$file, [string[]]$argomenti, [hashtable]$amb = @{}, [switch]$SenzaBypass) {
  $si = New-Object Diagnostics.ProcessStartInfo
  $si.FileName = $PS
  $a = @('-NoLogo', '-NoProfile', '-NonInteractive') + $(if ($SenzaBypass) { @() } else { @('-ExecutionPolicy', 'Bypass') }) + @('-File', ('"{0}"' -f $file)) + $argomenti
  $si.Arguments = $a -join ' '
  $si.WorkingDirectory = $TMPD
  $si.UseShellExecute = $false
  $si.RedirectStandardInput = $true; $si.RedirectStandardOutput = $true; $si.RedirectStandardError = $true
  foreach ($k in $amb.Keys) { if ($null -eq $amb[$k]) { $si.EnvironmentVariables.Remove($k) } else { $si.EnvironmentVariables[$k] = $amb[$k] } }
  $p = [Diagnostics.Process]::Start($si)
  $p.StandardInput.Close()
  $o = $p.StandardOutput.ReadToEndAsync(); $e = $p.StandardError.ReadToEndAsync()
  if (-not $p.WaitForExit(120000)) { GiuAlbero $p.Id }
  $null = $o.Wait(30000); $null = $e.Wait(30000)
  [pscustomobject]@{ codice = $p.ExitCode; testo = [string]$o.Result + [string]$e.Result }
}
# Una domanda all'aiutante come la fa Chrome: cmd.exe /d /s /c ""host.cmd" <origine> --parent-window=0", 4 byte di
# lunghezza + JSON su stdin (che resta aperto fino alla risposta). -Uccidi: dopo tanti ms, giù tutto l'albero dei processi.
function Chiedi([string]$json, [string]$origine = $COMPLETA, [int]$secondi = 90, [string]$ferma = '', [int]$Uccidi = 0) {
  $hostCmd = Join-Path $STAMPA 'host.cmd'
  $si = New-Object Diagnostics.ProcessStartInfo
  $si.FileName = $env:ComSpec
  $si.Arguments = '/d /s /c ""' + $hostCmd + '" ' + $origine + ' --parent-window=0"'
  $si.WorkingDirectory = $STAMPA
  $si.UseShellExecute = $false
  $si.RedirectStandardInput = $true; $si.RedirectStandardOutput = $true; $si.RedirectStandardError = $true
  if ($ferma) { $si.EnvironmentVariables['PSA_PROVA_FERMA'] = $ferma }
  $t0 = Get-Date
  $p = [Diagnostics.Process]::Start($si)
  $err = $p.StandardError.ReadToEndAsync()
  $b = [Text.Encoding]::UTF8.GetBytes($json)
  $tutto = New-Object byte[] ($b.Length + 4)
  [Array]::Copy([BitConverter]::GetBytes([int32]$b.Length), 0, $tutto, 0, 4)
  [Array]::Copy($b, 0, $tutto, 4, $b.Length)
  # (i byte e basta, come Chrome; un aiutante ucciso mentre legge: la scrittura si ferma, la prova no)
  try { $p.StandardInput.BaseStream.Write($tutto, 0, $tutto.Length); $p.StandardInput.BaseStream.Flush() } catch { }
  $out = $p.StandardOutput.BaseStream
  $testa = New-Object byte[] 4
  $leggi = $out.ReadAsync($testa, 0, 4)
  $limite = if ($Uccidi) { $Uccidi } else { $secondi * 1000 }
  $risposta = $null
  if ($leggi.Wait($limite) -and $leggi.Result -eq 4) {
    $n = [BitConverter]::ToInt32($testa, 0)
    $buf = New-Object byte[] $n; $letti = 0
    while ($letti -lt $n) { $k = $out.Read($buf, $letti, $n - $letti); if ($k -le 0) { break }; $letti += $k }
    try { $risposta = [Text.Encoding]::UTF8.GetString($buf, 0, $letti) | ConvertFrom-Json } catch { }
  }
  $ucciso = $false
  if ($Uccidi -and -not $p.HasExited -and -not $risposta) { GiuAlbero $p.Id; $ucciso = $true }
  try { $p.StandardInput.Close() } catch { }
  if (-not $p.WaitForExit(60000)) { GiuAlbero $p.Id }
  [pscustomobject]@{ r = $risposta; s = ((Get-Date) - $t0).TotalSeconds; ucciso = $ucciso; err = $(if ($err.Wait(5000)) { $err.Result } else { '' }) }
}
function ZipMessaggio([string]$zip, [string]$versione) { '{"t":"aggiorna","versione":"' + $versione + '","zip":"' + [Convert]::ToBase64String([IO.File]::ReadAllBytes($zip)) + '"}' }
# L'impronta di un albero di file (percorso relativo e SHA-256 di ognuno), installata.json esclusa: due versioni intere
# sono uguali solo se hanno gli stessi file, con lo stesso contenuto.
function Albero([string]$dir) {
  if (-not (Test-Path -LiteralPath $dir)) { return '(non c''è)' }
  $base = (Get-Item -LiteralPath $dir -Force).FullName.TrimEnd('\')
  $righe = @(Get-ChildItem -LiteralPath $dir -Recurse -Force -File | Where-Object { $_.Name -ne 'installata.json' -or $_.DirectoryName -ne $base } |
    ForEach-Object { '{0}|{1}' -f $_.FullName.Substring($base.Length + 1), (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash } | Sort-Object)
  $sha = [Security.Cryptography.SHA256]::Create()
  [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($righe -join "`n"))).Replace('-', '').Substring(0, 16) + " ($($righe.Count) file)"
}
# Tutto quello che c'è in una cartella (anche installata.json, anche i registri): per dire «non ha toccato niente».
function Tutto([string]$dir) {
  if (-not (Test-Path -LiteralPath $dir)) { return '(non c''è)' }
  $base = (Get-Item -LiteralPath $dir -Force).FullName.TrimEnd('\')
  $righe = @(Get-ChildItem -LiteralPath $dir -Recurse -Force | Where-Object { $_.Name -notlike 'stampa.log*' } | ForEach-Object {
    if ($_.PSIsContainer) { 'D|' + $_.FullName.Substring($base.Length) } else { 'F|{0}|{1}' -f $_.FullName.Substring($base.Length), (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash } } | Sort-Object)
  $righe -join "`n"
}
function Chiavi { @($CHIAVI | Where-Object { Test-Path -Path $_ }).Count }
function ValoreChiave([string]$k) { try { (Get-Item -Path $k).GetValue('') } catch { $null } }
function Json([string]$f) { try { Get-Content -LiteralPath $f -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $null } }
function Versione([string]$dir) { $m = Json (Join-Path $dir 'manifest.json'); if ($m) { [string]$m.version } else { '' } }
function Aspetta([scriptblock]$cond, [int]$secondi) { $fino = (Get-Date).AddSeconds($secondi); while ((Get-Date) -lt $fino) { if (& $cond) { return $true }; Start-Sleep -Milliseconds 500 }; [bool](& $cond) }
function Collega([string]$link, [string]$dove) { & cmd.exe /d /c "mklink /J `"$link`" `"$dove`"" | Out-Null; $null = $collegamenti.Add($link); Test-Path -LiteralPath $link }
function Scollega([string]$link) { if (Test-Path -LiteralPath $link) { [IO.Directory]::Delete($link) } }
# la regola delle 20:30, scritta qui di nuovo (non presa da installa.ps1): la prima 20:30 almeno un'ora dopo
function Attesa2030([datetime]$t) { $x = $t.Date.AddHours(20.5); if (($x - $t).TotalMinutes -lt 60) { $x = $x.AddDays(1) }; $x }
function DaMs([long]$ms) { [DateTimeOffset]::FromUnixTimeMilliseconds($ms).LocalDateTime }
# (dopo la 3.99.4) Il registro delle disinstallazioni: quante righe di quel tipo («aiutante (infermeria)  tolta», …). La riga
# dell'esito la scrive il processo che toglie DOPO aver cancellato (prima guarda i file temporanei): la cartella sparisce un
# attimo prima. Chi la vuole la aspetta (al più `$secondi`), non la legge al volo — così era fallita una volta, in CI.
function RigheLog([string]$re) { if (-not [IO.File]::Exists($LOGDIS)) { return 0 }; ([regex]::Matches([IO.File]::ReadAllText($LOGDIS), $re)).Count }
function AspettaRiga([string]$re, [int]$prima, [int]$secondi = 30) { $null = Aspetta { (RigheLog $re) -gt $prima } $secondi; if ([IO.File]::Exists($LOGDIS)) { [IO.File]::ReadAllText($LOGDIS) } else { '' } }

$L1 = Join-Path $ZIPDIR '1 - Installa PC completo del medico.cmd'
$L2 = Join-Path $ZIPDIR '2 - Installa Stampa Infermeria.cmd'
$L3 = Join-Path $ZIPDIR '3 - Disinstalla.cmd'
$INF_ENV = @{ PSA_NOME = 'Infermeria'; PSA_TIENI = 'n' }

try {
  Ambiente @{ LOCALAPPDATA = $LAD; TEMP = $TMPD; TMP = $TMPD; PSA_PROVA_SENZA_CHROME = '1'; PSA_NOME = ' ' }   # (PSA_NOME: alla domanda del nome, Invio)
  Titolo "Windows PowerShell $($PSVersionTable.PSVersion), $([Environment]::OSVersion.VersionString); recinto: $S"
  Write-Host "  (console: input $([Console]::InputEncoding.WebName), output $([Console]::OutputEncoding.WebName); politica: $(Get-ExecutionPolicy))"
  Expand-Archive -LiteralPath $Pacchetto -DestinationPath $ZIPDIR
  $AGG = Join-Path $S 'agg'
  Expand-Archive -LiteralPath $Aggiornamento -DestinationPath $AGG
  $ZC = Join-Path $ZIPDIR 'pacchetto\completo\extension'
  $ZI = Join-Path $ZIPDIR 'pacchetto\infermeria\extension'
  $alberoC = Albero $ZC; $alberoI = Albero $ZI; $alberoN = Albero (Join-Path $AGG 'extension')
  $vZip = Versione $ZC
  Check ((Test-Path -LiteralPath $L1) -and (Test-Path -LiteralPath $L2) -and (Test-Path -LiteralPath $L3) -and $vZip) "ps-assist.zip estratto in una cartella con spazio, lettera accentata e apostrofo ($ZIPDIR), versione $vZip"

  # ---- 1. da dentro lo zip (non estratto): «estrai prima» -----------------------------------------------------
  Titolo 'Un lanciatore aperto senza estrarre lo zip'
  $DENTRO = Join-Path $S 'dentro lo zip'
  $null = New-Item -ItemType Directory -Path (Join-Path $DENTRO 'stampa') -Force
  foreach ($f in $L1, $L2, $L3) { Copy-Item -LiteralPath $f -Destination $DENTRO }
  Copy-Item -LiteralPath (Join-Path $ZIPDIR 'pacchetto\completo\stampa\installa.cmd') -Destination (Join-Path $DENTRO 'stampa')
  foreach ($f in @(Get-ChildItem -LiteralPath $DENTRO -Filter '*.cmd') + @(Get-Item -LiteralPath (Join-Path $DENTRO 'stampa\installa.cmd'))) {
    $r = Lancia $f.FullName 60
    Check ($r.codice -eq 1 -and $r.testo -match 'estrai|Estrai' -and -not (Test-Path -LiteralPath $CASA) -and -not (Chiavi)) "«$($f.Name)» da solo: si ferma con «estrai prima», codice 1, niente installato (got $($r.codice): $(Breve $r.testo))"
  }

  # ---- 2. la build intera col doppio clic ------------------------------------------------------------------
  Titolo 'Installa: «1 - Installa PC completo del medico.cmd»'
  $r = Lancia $L1
  Check ($r.testo -match 'Fatto\.' -and $r.codice -eq 0) "finisce con «Fatto», codice 0 (got $($r.codice): $(Breve $r.testo))"
  Check ($r.testo -notmatch 'Exception|CategoryInfo|FullyQualifiedErrorId') "nessun errore di PowerShell lungo la strada (il controllo dei criteri in installa.cmd compreso) (got $(Breve (($r.testo -split "`r?`n" | Where-Object { $_ -match 'Exception|ErrorId' }) -join ' / ')))"
  Check (@(@('host.cmd', 'host.ps1', 'installa.ps1', 'disinstalla.cmd', 'ripristina.cmd', 'SumatraPDF.exe', 'it.psassist.stampa.json') | Where-Object { -not (Test-Path -LiteralPath (Join-Path $STAMPA $_)) }).Count -eq 0) "in PSAssist\stampa: l'aiutante, gli script, SumatraPDF, il manifest dell'aiutante"
  $man = Json (Join-Path $STAMPA 'it.psassist.stampa.json')
  Check ($man -and $man.path -eq 'host.cmd' -and $man.type -eq 'stdio' -and (@($man.allowed_origins) -join ',') -eq "$COMPLETA,$STAZIONE") "il manifest dell'aiutante: host.cmd, i due ID ($(@($man.allowed_origins) -join ','))"
  Check ((ValoreChiave $CHIAVI[0]) -eq (Join-Path $STAMPA 'it.psassist.stampa.json') -and (ValoreChiave $CHIAVI[1]) -eq (Join-Path $STAMPA 'it.psassist.stampa.json')) "le due chiavi HKCU (Chrome, Edge) puntano al manifest nel recinto"
  Check ((Albero $EST) -eq $alberoC) "PSAssist\estensione è la build intera dello zip, file per file ($(Albero $EST) = $alberoC)"
  $ins = Json (Join-Path $EST 'installata.json')
  Check ($ins -and $ins.da -eq 'installa.cmd' -and [math]::Abs(((DaMs $ins.quando) - (Get-Date)).TotalMinutes) -lt 10 -and -not $ins.nome -and $null -eq $ins.scade) "installata.json: da installa.cmd, «quando» adesso, niente nome né scadenza ($(Get-Content -LiteralPath (Join-Path $EST 'installata.json') -Raw))"
  # due volte, e i file che lo zip non ha più vanno via
  [IO.File]::WriteAllText((Join-Path $EST 'vecchio-file.js'), '// di una versione di prima')
  $null = New-Item -ItemType Directory -Path (Join-Path $EST 'cartella-vecchia') -Force; [IO.File]::WriteAllText((Join-Path $EST 'cartella-vecchia\x.js'), '//')
  $r = Lancia $L1
  Check ($r.testo -match 'Fatto\.' -and (Albero $EST) -eq $alberoC -and (Chiavi) -eq 2) "rilanciata: «Fatto», e i file che lo zip non ha (vecchio-file.js, cartella-vecchia) non ci sono più (got $(Breve $r.testo))"
  # (3.99.5) il nome di questo PC: pulito e corto come quello delle postazioni; con Invio resta com'era; senza risposta
  # (nessuna variabile, stdin chiuso) l'installazione finisce lo stesso
  $lungo = "  Ambulatorio   2   Pronto  Soccorso e ancora un nome molto lungo  "
  $atteso = 'Ambulatorio 2 Pronto Soccorso e ancora un nome molto lungo'.Substring(0, 40).TrimEnd()
  $r = Lancia $L1 240 @{ PSA_NOME = $lungo }
  $ins = Json (Join-Path $EST 'installata.json')
  Check ($r.testo -match 'Fatto\.' -and $ins.nome -eq $atteso -and $null -eq $ins.scade -and $null -eq $ins.tieni -and -not $ins.nomeDi -and $r.testo -match [regex]::Escape($atteso)) "il nome del PC: in installata.json, pulito e di 40 caratteri al più ($($ins.nome)), e detto alla fine (got $(Breve $r.testo))"
  $dato = [long]$ins.quando
  $r = Lancia $L1 240 @{ PSA_NOME = ' ' }
  $ins = Json (Join-Path $EST 'installata.json')
  Check ($r.testo -match 'Fatto\.' -and $ins.nome -eq $atteso -and [long]$ins.nomeDi -eq $dato -and [long]$ins.quando -gt $dato) "rilanciata con Invio: il nome resta, con l'ora in cui era stato dato (nomeDi $($ins.nomeDi))"
  $r = Lancia $L1 240 @{ PSA_NOME = $null }
  Check ($r.codice -eq 0 -and $r.testo -match 'Fatto\.' -and (Json (Join-Path $EST 'installata.json')).nome -eq $atteso) "la domanda vera («Nome di questo PC»), senza nessuno che risponde: finisce lo stesso, il nome resta (got $($r.codice): $(Breve $r.testo))"
  Check ((Get-Content -LiteralPath (Join-Path $EST 'installata.json') -Raw -Encoding UTF8) -notmatch [regex]::Escape([Environment]::MachineName)) "il nome del computer in Windows non c'è"
  # l'altra build sopra: no
  $foto = Tutto $CASA
  $r = Lancia $L2 240 $INF_ENV
  Check ($r.testo -match '3 - Disinstalla' -and $r.testo -match 'Non riuscito' -and (Tutto $CASA) -eq $foto) "la Stampa Infermeria sopra la build intera: rifiutata, dice «3 - Disinstalla», niente toccato (got $(Breve $r.testo))"

  # ---- 3. l'aggiornamento dell'aiutante ----------------------------------------------------------------------
  Titolo "L'aggiornamento (host.ps1, «aggiorna»)"
  $COPIA = Join-Path $S 'copia-installata'
  Copy-Item -LiteralPath $CASA -Destination $COPIA -Recurse
  $insTesto = [IO.File]::ReadAllText((Join-Path $EST 'installata.json'))
  function Rimetti {
    foreach ($x in @(Get-ChildItem -LiteralPath $CASA -Force -Filter 'estensione*') + @(Get-ChildItem -LiteralPath $CASA -Force -Filter 'aggiornamento.*')) { Remove-Item -LiteralPath $x.FullName -Recurse -Force }
    Copy-Item -LiteralPath (Join-Path $COPIA 'estensione') -Destination $CASA -Recurse
    Copy-Item -LiteralPath (Join-Path $COPIA 'stampa\host.ps1') -Destination $STAMPA -Force
  }
  $alberoV = Albero $EST
  $vNuova = Versione (Join-Path $AGG 'extension')
  $msg = ZipMessaggio $Aggiornamento $vNuova
  $c = Chiedi '{"t":"chi"}'
  Check ($c.r -and $c.r.ok -and $c.r.versione -eq '5' -and $c.r.estensione -eq $vZip -and $c.r.cartella -eq $EST) "chi: l'aiutante risponde (versione 5, estensione $vZip, cartella nel recinto) in $([math]::Round($c.s, 1)) s (got $($c.r | ConvertTo-Json -Compress) $($c.err))"
  $a = Chiedi $msg
  $durata = $a.s
  Check ($a.r -and $a.r.ok -and $a.r.versione -eq $vNuova) "aggiorna: ok, $vNuova, in $([math]::Round($a.s, 1)) s (got $($a.r | ConvertTo-Json -Compress) $($a.err))"
  Check ((Albero $EST) -eq $alberoN -and -not (Test-Path -LiteralPath (Join-Path $EST 'qr.js')) -and (Test-Path -LiteralPath (Join-Path $EST 'nuovo-99.txt'))) "estensione: la nuova intera ($(Albero $EST) = $alberoN), qr.js (tolto nella nuova) non c'è, nuovo-99.txt sì"
  Check ((Albero $PRIMA) -eq $alberoV -and [IO.File]::ReadAllText((Join-Path $EST 'installata.json')) -eq $insTesto) "estensione.prima: quella di prima, intera; installata.json passato com'era"
  Check ([IO.File]::ReadAllText((Join-Path $STAMPA 'host.ps1')) -match '# prova-aggiornamento 99' -and -not (Test-Path -LiteralPath (Join-Path $CASA 'estensione.nuova')) -and -not @(Get-ChildItem -LiteralPath $TMPD -Filter 'psassist-agg-*').Count) "host.ps1 nuovo; niente estensione.nuova, niente psassist-agg-* in TEMP"

  # interrotto a metà, nei due punti che contano: la copia della nuova, fra le due rinomine
  Rimetti
  $a = Chiedi $msg -ferma 'copia'
  Check (-not $a.r -and (Albero $EST) -eq $alberoV -and (Test-Path -LiteralPath (Join-Path $CASA 'estensione.nuova'))) "ucciso durante la copia della nuova: nessuna risposta, la cartella installata intatta, estensione.nuova a metà"
  $c = Chiedi '{"t":"chi"}'
  Check ($c.r -and $c.r.estensione -eq $vZip -and (Albero $EST) -eq $alberoV -and -not (Test-Path -LiteralPath (Join-Path $CASA 'estensione.nuova'))) "…al prossimo avvio: la versione di prima, intera; estensione.nuova via (got $($c.r | ConvertTo-Json -Compress))"
  Rimetti
  $a = Chiedi $msg -ferma 'scambio'
  Check (-not $a.r -and -not (Test-Path -LiteralPath (Join-Path $EST 'manifest.json'))) "ucciso fra le due rinomine: nessuna risposta, e in quel momento estensione non c'è (il caso da riparare)"
  $c = Chiedi '{"t":"chi"}'
  Check ($c.r -and $c.r.estensione -eq $vNuova -and (Albero $EST) -eq $alberoN -and (Albero $PRIMA) -eq $alberoV) "…al prossimo avvio: lo scambio finito, la nuova intera, la vecchia in estensione.prima (got $($c.r | ConvertTo-Json -Compress))"
  # la cartella in uso (un processo che ci lavora dentro): non si rinomina, la nuova si copia sopra — senza i file vecchi
  Rimetti
  $blocco = Start-Process -FilePath $env:ComSpec -ArgumentList '/c', 'ping -n 300 127.0.0.1 >nul' -WorkingDirectory (Join-Path $EST 'pdfjs') -WindowStyle Hidden -PassThru
  $null = $processi.Add($blocco)
  Start-Sleep -Seconds 1
  $a = Chiedi $msg
  Check ($a.r -and $a.r.ok -and (Albero $EST) -eq $alberoN -and (Albero $PRIMA) -eq $alberoV -and -not (Test-Path -LiteralPath (Join-Path $CASA 'aggiornamento.a-meta'))) "cartella in uso: aggiornata copiandoci sopra, identica alla nuova (qr.js via), la vecchia in estensione.prima (got $($a.r | ConvertTo-Json -Compress))"
  GiuAlbero $blocco.Id; Start-Sleep -Seconds 1
  Rimetti
  $blocco = Start-Process -FilePath $env:ComSpec -ArgumentList '/c', 'ping -n 300 127.0.0.1 >nul' -WorkingDirectory (Join-Path $EST 'pdfjs') -WindowStyle Hidden -PassThru
  $null = $processi.Add($blocco)
  Start-Sleep -Seconds 1
  $a = Chiedi $msg -ferma 'sopra'
  $c = Chiedi '{"t":"chi"}'
  Check (-not $a.r -and $c.r -and $c.r.estensione -eq $vNuova -and (Albero $EST) -eq $alberoN -and -not (Test-Path -LiteralPath (Join-Path $CASA 'aggiornamento.a-meta'))) "cartella in uso e ucciso prima di copiarci sopra: al prossimo avvio la copia si rifà, intera (got $($c.r | ConvertTo-Json -Compress))"
  GiuAlbero $blocco.Id; Start-Sleep -Seconds 1
  # uccisi a caso, dall'avvio a quasi la fine: dopo, al prossimo avvio, una versione intera, la vecchia o la nuova
  $esiti = @()
  foreach ($frazione in 0.1, 0.25, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95) {
    Rimetti
    $ms = [int][math]::Max(200, $durata * 1000 * $frazione)
    $a = Chiedi $msg -Uccidi $ms
    $c = Chiedi '{"t":"chi"}'
    $al = Albero $EST
    $quale = if ($al -eq $alberoV) { 'vecchia' } elseif ($al -eq $alberoN) { 'nuova' } else { "ROTTA $al" }
    $esiti += "$ms ms: $quale"
    Check (($quale -eq 'vecchia' -or $quale -eq 'nuova') -and $c.r -and $c.r.estensione -eq $(if ($quale -eq 'nuova') { $vNuova } else { $vZip })) "ucciso dopo $ms ms (su $([math]::Round($durata, 1)) s): al prossimo avvio la $quale, intera, e «chi» la dice"
  }
  Rimetti

  # ---- 4. disinstallare: i rifiuti ---------------------------------------------------------------------------
  Titolo 'Disinstallare: i rifiuti (non si cancella niente)'
  $FUORI = Join-Path $S 'fuori'
  $null = New-Item -ItemType Directory -Path $FUORI -Force
  [IO.File]::WriteAllText((Join-Path $FUORI 'canarino.txt'), 'resta')
  $ins = Join-Path $STAMPA 'installa.ps1'
  Check (Collega (Join-Path $EST 'collegamento') $FUORI) '(un collegamento, junction, in estensione, verso una cartella fuori col suo canarino)'
  $foto = Tutto $CASA
  $t = Chiedi '{"t":"togli"}'
  Start-Sleep -Seconds 13
  Check ($t.r -and $t.r.ok -eq $false -and [string]$t.r.why -match 'collegamento' -and (Tutto $CASA) -eq $foto -and (Chiavi) -eq 2 -and [IO.File]::Exists((Join-Path $FUORI 'canarino.txt')) -and (Canarini)) "dal telefono, con un collegamento dentro: ok:false col motivo, niente cancellato, il canarino dietro il collegamento c'è (got $($t.r | ConvertTo-Json -Compress))"
  $r = Script $ins @('-Togli', '-Zitto')
  Check ($r.codice -eq 1 -and $r.testo -match 'non cancello niente' -and (Tutto $CASA) -eq $foto -and [IO.File]::Exists((Join-Path $FUORI 'canarino.txt'))) "installa.ps1 -Togli -Zitto, lo stesso: codice 1, niente cancellato (got $(Breve $r.testo))"
  Scollega (Join-Path $EST 'collegamento')
  $foto = Tutto $CASA
  Check ((Get-Content -LiteralPath $LOGDIS -Raw -Encoding UTF8) -match 'NON tolta: .*collegamento') "il rifiuto è annotato in %TEMP%\psassist-disinstalla.log"
  $r = Script $ins @('-Togli', '-Zitto') @{ LOCALAPPDATA = $null }
  Check ($r.codice -eq 1 -and $r.testo -match 'LOCALAPPDATA' -and (Tutto $CASA) -eq $foto -and (Chiavi) -eq 2) "LOCALAPPDATA vuota: codice 1, niente toccato (got $(Breve $r.testo))"
  $r = Script $ins @('-Togli', '-Zitto') @{ LOCALAPPDATA = (Join-Path $LAD '..\Local') }
  Check ($r.codice -eq 1 -and $r.testo -match 'non cancello niente' -and (Tutto $CASA) -eq $foto -and (Chiavi) -eq 2) "LOCALAPPDATA con «..»: non è proprio <LOCALAPPDATA>\PSAssist, niente toccato (got $(Breve $r.testo))"
  $ALTROVE = Join-Path $S 'altrove'
  $null = New-Item -ItemType Directory -Path (Join-Path $ALTROVE 'PSAssist') -Force
  [IO.File]::WriteAllText((Join-Path $ALTROVE 'PSAssist\canarino.txt'), 'resta')
  $r = Script $ins @('-Togli', '-Zitto') @{ LOCALAPPDATA = $ALTROVE }
  Check ($r.codice -eq 1 -and $r.testo -match 'non ci sono i file di PS Assist' -and [IO.File]::Exists((Join-Path $ALTROVE 'PSAssist\canarino.txt')) -and (Chiavi) -eq 2) "un PSAssist che non è nostro (senza stampa\installa.ps1 e host.ps1): niente toccato (got $(Breve $r.testo))"
  $t = Chiedi '{"t":"togli"}' $STAZIONE
  Start-Sleep -Seconds 13
  Check ($t.r -and $t.r.ok -eq $false -and [string]$t.r.why -match 'Stampa Infermeria' -and (Tutto $CASA) -eq $foto -and (Chiavi) -eq 2) "la Stampa Infermeria che chiede di togliere la build intera: ok:false, l'altra build non si cancella (got $($t.r | ConvertTo-Json -Compress))"
  $r = Script $ins @('-Togli', '-Zitto', '-Solo', 'infermeria')
  Check ($r.codice -eq 1 -and (Tutto $CASA) -eq $foto) "installa.ps1 -Togli -Solo infermeria sulla build intera: codice 1, niente toccato"
  # un file bloccato (Chrome che lo tiene aperto): non dice «Fatto», dice che cosa resta, e la cartella si riconosce ancora
  $f = [IO.File]::Open((Join-Path $EST 'manifest.json'), 'Open', 'Read', 'None')
  try { $r = Script $ins @('-Togli', '-Zitto') } finally { $f.Close() }
  Check ($r.codice -eq 1 -and $r.testo -match 'resta ancora' -and (Test-Path -LiteralPath (Join-Path $STAMPA 'installa.ps1')) -and (Test-Path -LiteralPath (Join-Path $STAMPA 'host.ps1')) -and (Canarini)) "un file bloccato: codice 1, «resta ancora», e i due segni (stampa\installa.ps1, host.ps1) ci sono ancora (got $(Breve $r.testo))"
  $r = Script $ins @('-Togli', '-Zitto')
  Check ($r.codice -eq 0 -and -not (Test-Path -LiteralPath $CASA) -and -not (Chiavi) -and (Canarini)) "…sbloccato, rilanciato: tolto tutto (got $(Breve $r.testo))"

  # ---- 5. disinstallare davvero ------------------------------------------------------------------------------
  Titolo 'Disinstallare: tre strade'
  $r = Lancia $L1
  Check ($r.testo -match 'Fatto\.' -and (Chiavi) -eq 2) '(reinstallata)'
  $r = Script (Join-Path $STAMPA 'installa.ps1') @('-Togli', '-Zitto')
  Check ($r.codice -eq 0 -and -not (Test-Path -LiteralPath $CASA) -and -not (Chiavi) -and (Canarini) -and (Get-Content -LiteralPath $LOGDIS -Raw -Encoding UTF8) -match 'senza finestre  tolta') "installa.ps1 -Togli -Zitto (la copia installata, che cancella sé stessa): via PSAssist e le due chiavi, i canarini ci sono, annotato (got $(Breve $r.testo))"
  $r = Lancia $L1
  $n0 = RigheLog 'aiutante \(completa\)  tolta'; $i0 = RigheLog 'aiutante \(completa\)  inizio: '
  $t = Chiedi '{"t":"togli"}'
  $via = Aspetta { -not (Test-Path -LiteralPath $CASA) } 60
  $logd = AspettaRiga 'aiutante \(completa\)  tolta' $n0
  Check ($t.r -and $t.r.ok -and $via -and -not (Chiavi) -and (Canarini) -and (RigheLog 'aiutante \(completa\)  tolta') -gt $n0 -and (RigheLog 'aiutante \(completa\)  inizio: ') -gt $i0) "dal telefono («togli», build intera): ok, e entro 60 s via PSAssist e le chiavi, annotato in TEMP («inizio», poi «tolta») (got $($t.r | ConvertTo-Json -Compress); registro=[$(Breve (($logd -split "`n" | Select-Object -Last 3) -join ' | '))])"
  $r = Lancia $L1
  $r = Lancia $L3
  Check ($r.testo -match 'Fatto\.' -and -not (Test-Path -LiteralPath $CASA) -and -not (Chiavi) -and (Canarini)) "«3 - Disinstalla.cmd»: «Fatto», via tutto (got $(Breve $r.testo))"

  # ---- 6. la Stampa Infermeria -------------------------------------------------------------------------------
  Titolo 'La Stampa Infermeria: «2 - Installa Stampa Infermeria.cmd»'
  $lungo = "  Infermeria   Pronto  Soccorso OBI e ancora un nome molto lungo  "
  $r = Lancia $L2 240 @{ PSA_NOME = $lungo; PSA_TIENI = 'n' }
  $ins = Json (Join-Path $EST 'installata.json')
  $atteso = (($lungo -replace '\s+', ' ').Trim()).Substring(0, 40).TrimEnd()
  Check ($r.testo -match 'Fatto\.' -and (Albero $EST) -eq $alberoI -and (Chiavi) -eq 2) "installata: «Fatto», l'estensione è la Stampa Infermeria dello zip (got $(Breve $r.testo))"
  Check ($ins -and $ins.nome -eq $atteso -and $ins.tieni -eq $false) "installata.json: il nome pulito e corto ($($ins.nome)), tieni: false"
  $q = DaMs $ins.quando; $sc = DaMs $ins.scade
  Check ($ins.scade -and $sc -eq (Attesa2030 $q) -and $sc.ToString('HH\:mm') -eq '20:30') "scade: la prima 20:30 almeno un'ora dopo l'installazione ($q -> $sc)"
  Check ($r.testo -match 'Si toglie da sola alle 20:30') "e lo dice: «Si toglie da sola alle 20:30 di …»"
  $foto = Tutto $CASA
  $r = Lancia $L1
  Check ($r.testo -match '3 - Disinstalla' -and (Tutto $CASA) -eq $foto) "la build intera sopra la Stampa Infermeria: rifiutata, niente toccato (got $(Breve $r.testo))"
  $r = Lancia $L2 240 @{ PSA_NOME = 'Sala Rossa'; PSA_TIENI = 's' }
  $ins = Json (Join-Path $EST 'installata.json')
  Check ($ins.nome -eq 'Sala Rossa' -and $ins.tieni -eq $true -and $null -eq $ins.scade -and $r.testo -match 'Resta installata' -and $r.testo -match 'Cambiato') "rilanciata con «resta» e un altro nome: installata.json cambiato, e dice che cosa è cambiato (got $(Breve $r.testo))"
  $r = Lancia $L2 240 @{ PSA_NOME = ' '; PSA_TIENI = 'no' }
  $ins = Json (Join-Path $EST 'installata.json')
  Check ($ins.nome -eq 'Sala Rossa' -and $ins.tieni -eq $false -and $ins.scade) "rilanciata con Invio al nome: resta «Sala Rossa»; «no»: di nuovo la scadenza"
  # (E) uno zip più vecchio di quella installata (la stazione si è aggiornata da sola): l'estensione resta, l'ora è vera
  $m = Get-Content -LiteralPath (Join-Path $EST 'manifest.json') -Raw -Encoding UTF8
  [IO.File]::WriteAllText((Join-Path $EST 'manifest.json'), ($m -replace '"version":\s*"[^"]+"', '"version": "99.0.0"'))
  $r = Lancia $L2 240 $INF_ENV
  $ins = Json (Join-Path $EST 'installata.json')
  $sc = DaMs $ins.scade
  Check ($r.testo -match "Lascio l'estensione 99\.0\.0" -and (Versione $EST) -eq '99.0.0' -and $sc -eq (Attesa2030 (DaMs $ins.quando)) -and $r.testo -match ("Si toglie da sola alle 20:30 di [^ ]* ?" + $sc.ToString('dd\/MM'))) "uno zip più vecchio: «Lascio l'estensione 99.0.0», e l'ora detta è quella scritta in installata.json ($sc) (got $(Breve $r.testo))"
  # la regola delle 20:30, provata a più ore (la funzione di installa.ps1, presa dal file)
  $tk = $null; $er = $null
  $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $STAMPA 'installa.ps1'), [ref]$tk, [ref]$er)
  $fn = $ast.FindAll({ param($x) $x -is [Management.Automation.Language.FunctionDefinitionAst] -and $x.Name -eq 'Alle2030' }, $true) | Select-Object -First 1
  . ([scriptblock]::Create($fn.Extent.Text))
  $g = [datetime]'2026-12-14'
  foreach ($caso in @(@('08:00', 0), @('19:29', 0), @('19:30', 0), @('19:45', 1), @('20:29', 1), @('20:30', 1), @('20:31', 1), @('23:59', 1), @('00:10', 0))) {
    $t = $g.Add([timespan]::Parse($caso[0])); $x = Alle2030 $t
    Check ($x -eq $g.AddDays($caso[1]).AddHours(20.5)) "installata alle $($caso[0]): si toglie alle 20:30 di $(if ($caso[1]) { 'domani' } else { 'oggi' }) (got $x)"
  }
  # dal telefono: la build intera non toglie la Stampa Infermeria; lei sì
  $foto = Tutto $CASA
  $t = Chiedi '{"t":"togli"}' $COMPLETA
  Start-Sleep -Seconds 13
  Check ($t.r -and $t.r.ok -eq $false -and (Tutto $CASA) -eq $foto) "la build intera che chiede di togliere la Stampa Infermeria: ok:false, niente toccato (got $($t.r | ConvertTo-Json -Compress))"
  $n0 = RigheLog 'aiutante \(infermeria\)  tolta'; $i0 = RigheLog 'aiutante \(infermeria\)  inizio: '
  $t = Chiedi '{"t":"togli"}' $STAZIONE
  $via = Aspetta { -not (Test-Path -LiteralPath $CASA) } 60
  $logd = AspettaRiga 'aiutante \(infermeria\)  tolta' $n0
  $resta = if (Test-Path -LiteralPath $CASA) { @(Get-ChildItem -LiteralPath $CASA -Recurse -Force -ErrorAction SilentlyContinue | Select-Object -First 5 | ForEach-Object { $_.FullName.Substring($CASA.Length) }) -join ', ' } else { '' }
  # (sul no, che cosa manca: la cartella e quello che c'è ancora dentro, le chiavi, i canarini, le ultime righe del registro)
  Check ($t.r -and $t.r.ok -and $via -and -not (Chiavi) -and (Canarini) -and (RigheLog 'aiutante \(infermeria\)  tolta') -gt $n0 -and (RigheLog 'aiutante \(infermeria\)  inizio: ') -gt $i0) "la Stampa Infermeria si toglie (le 20:30, o «Disinstalla»): ok, e via tutto entro 60 s, annotato («inizio», poi «tolta», aspettata al più 30 s) (got $($t.r | ConvertTo-Json -Compress); via=$via chiavi=$(Chiavi) canarini=$(Canarini) resta=[$resta] registro=[$(Breve (($logd -split "`n" | Select-Object -Last 4) -join ' | '))])"

  # ---- 7. la politica degli script «Restricted» (com'è di solito su Windows 10/11), simulata per il processo --
  Titolo 'Con la politica degli script «Restricted» (PSExecutionPolicyPreference, per i processi figli)'
  Ambiente @{ PSExecutionPolicyPreference = 'Restricted' }
  $r = Script (Join-Path $ZIPDIR 'pacchetto\completo\stampa\installa.ps1') @() -SenzaBypass
  Check ($r.codice -ne 0 -and -not (Test-Path -LiteralPath $CASA)) "(la simulazione morde: installa.ps1 senza -ExecutionPolicy Bypass non parte)"
  $r = Lancia $L1
  Check ($r.testo -match 'Fatto\.' -and (Chiavi) -eq 2) "«1 - Installa…» va lo stesso (-ExecutionPolicy Bypass) (got $(Breve $r.testo))"
  $c = Chiedi '{"t":"chi"}'
  Check ($c.r -and $c.r.ok) "l'aiutante risponde (got $($c.r | ConvertTo-Json -Compress) $($c.err))"
  $t = Chiedi '{"t":"togli"}'
  $via = Aspetta { -not (Test-Path -LiteralPath $CASA) } 60
  Check ($t.r -and $t.r.ok -and $via -and -not (Chiavi)) "e «togli» dal telefono toglie tutto (got $($t.r | ConvertTo-Json -Compress))"
  Ambiente @{ PSExecutionPolicyPreference = $envPrima['PSExecutionPolicyPreference'] }
  Write-Host ''
  Write-Host "(aggiornamento ucciso a caso: $($esiti -join '; '))"
} catch {
  $script:ko++
  Write-Host "ERRORE della prova: $($_.Exception.Message) ($($_.InvocationInfo.PositionMessage))" -ForegroundColor Red
} finally {
  Ambiente $envPrima
  foreach ($p in $processi) { GiuAlbero $p.Id }
  foreach ($l in $collegamenti) { try { Scollega $l } catch { } }
  foreach ($k in $CHIAVI) { if (Test-Path -Path $k) { Remove-Item -Path $k -Recurse -Force } }
  Check (-not (Chiavi)) 'alla fine: le due chiavi HKCU non ci sono'
  if (-not $env:PSA_TIENI_RECINTO) { try { Remove-Item -LiteralPath $S -Recurse -Force } catch { Write-Host "(il recinto $S non si toglie: $($_.Exception.Message))" } }
}
Write-Host ''
if ($script:ko) { Write-Host "PROVA WINDOWS: $($script:ko) NO, $($script:si) OK" -ForegroundColor Red; exit 1 }
Write-Host "PROVA WINDOWS: TUTTO OK ($($script:si))" -ForegroundColor Green
exit 0
