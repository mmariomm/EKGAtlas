@echo off
rem PS Assist - installa il PC completo (medico), solo per questo utente, senza
rem amministratore. E' stampa\installa.cmd della build intera, cosi' com'e', dalla
rem cartella pacchetto\completo: l'aiutante di stampa e SumatraPDF in
rem %LOCALAPPDATA%\PSAssist\stampa, l'estensione in %LOCALAPPDATA%\PSAssist\estensione
rem (da li' si aggiorna da sola, e dal telefono si disinstalla tutta). Poi, una volta,
rem in chrome://extensions: Carica estensione non pacchettizzata, quella cartella.
rem Chiede il nome di questo PC (Invio: niente cambia), per riconoscerlo sul telefono.
rem Niente all'avvio di Windows, nessun collegamento, nessun criterio.
setlocal
if not exist "%~dp0pacchetto\completo\stampa\installa.cmd" goto estrai
if not exist "%~dp0pacchetto\completo\stampa\installa.ps1" goto estrai
if not exist "%~dp0pacchetto\completo\extension\manifest.json" goto estrai
call "%~dp0pacchetto\completo\stampa\installa.cmd"
exit /b

:estrai
echo.
echo Prima estrai tutto lo zip, poi riapri questo file.
echo.
echo Tasto destro sullo zip, "Estrai tutto...", poi doppio clic su questo file nella cartella estratta.
echo.
pause
exit /b 1
