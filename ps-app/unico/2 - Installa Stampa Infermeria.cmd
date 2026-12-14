@echo off
rem PS Assist - installa la Stampa Infermeria, solo per questo utente, senza
rem amministratore. E' "Installa Stampa Infermeria.cmd" di ps-assist-lettura.zip,
rem cosi' com'e', dalla cartella pacchetto\infermeria (accanto ha l'estensione e
rem stampa: non scarica niente). Tutto in %LOCALAPPDATA%\PSAssist; si toglie da
rem sola alle 20:30, se non resta installata. Guida: pacchetto\infermeria\LEGGIMI.txt.
setlocal
if not exist "%~dp0pacchetto\infermeria\Installa Stampa Infermeria.cmd" goto estrai
if not exist "%~dp0pacchetto\infermeria\stampa\installa.ps1" goto estrai
if not exist "%~dp0pacchetto\infermeria\extension\manifest.json" goto estrai
call "%~dp0pacchetto\infermeria\Installa Stampa Infermeria.cmd"
exit /b

:estrai
echo.
echo Prima estrai tutto lo zip, poi riapri questo file.
echo.
echo Tasto destro sullo zip, "Estrai tutto...", poi doppio clic su questo file nella cartella estratta.
echo.
pause
exit /b 1
