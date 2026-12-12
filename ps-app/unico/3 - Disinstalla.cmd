@echo off
rem PS Assist - toglie PS Assist da questo PC, per questo utente, quale che sia la
rem build (PC completo o Stampa Infermeria): installa.ps1 -Togli di questo zip
rem (pacchetto\completo\stampa), lo stesso di disinstalla.cmd. Via la cartella
rem %LOCALAPPDATA%\PSAssist (solo se e' proprio la nostra), le due chiavi
rem dell'aiutante nel registro dell'utente e i fogli temporanei; poi controlla che
rem non resti niente, e apre chrome://extensions: l'estensione si toglie li'.
rem Si lavora da %TEMP%, tutto su una riga, come disinstalla.cmd.
setlocal
if not exist "%~dp0pacchetto\completo\stampa\installa.ps1" goto estrai
cd /d "%TEMP%" & "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0pacchetto\completo\stampa\installa.ps1" -Togli & echo. & pause & exit /b

:estrai
echo.
echo Prima estrai tutto lo zip, poi riapri questo file.
echo.
echo Tasto destro sullo zip, "Estrai tutto...", poi doppio clic su questo file nella cartella estratta.
echo.
pause
exit /b 1
