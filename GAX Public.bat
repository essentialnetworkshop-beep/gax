@echo off
rem ============================================================
rem  GAX PUBLIC - met l'application en ligne grace au tunnel
rem  Cloudflare gratuit (https://xxx.trycloudflare.com)
rem  La URL est affichee dans cette fenetre et copiee dans
rem  "URL PUBLIQUE.txt". Elle reste valide tant que cette
rem  fenetre est ouverte ET que la machine est allumee.
rem ============================================================
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Node.js n'est pas installe. Installe-le sur nodejs.org
  pause
  exit /b 1
)

where cloudflared >nul 2>nul
if errorlevel 1 (
  echo [INFO] cloudflared introuvable dans PATH, tentative du dossier local...
  set "CF=tools\cloudflared.exe"
  if not exist "%CF%" (
    echo [INFO] Telechargement de cloudflared (1ere fois seulement)...
    if not exist tools mkdir tools
    powershell -NoProfile -Command "Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile '%~dp0tools\cloudflared.exe'"
    if errorlevel 1 ( echo [ERREUR] Telechargement impossible. Pause & pause & exit /b 1 )
  )
)

echo [1/3] demarrage du serveur GAX sur le port 4399...
start /min node server.js
timeout /t 3 /nobreak >nul

echo [2/3] ouverture du tunnel public Cloudflare...
if exist "tools\cloudflared.exe" ( set "CF=tools\cloudflared.exe" ) else ( set "CF=cloudflared" )
del tunnel.log tunnel-err.log >nul 2>nul
start /min "%CF%" tunnel --url http://localhost:4399 --no-autoupdate

echo [3/3] attente de la URL publique (10 a 30 secondes)...
set "TRIES=24"
:loop
set /a TRIES-=1
if %TRIES% LSS 0 (
  echo [ATTENTION] pas d'URL. Voir tunnel-err.log.
  pause
  exit /b 1
)
for /f "tokens=*" %%a in ('findstr /r "https://[a-z0-9-]*\.trycloudflare\.com" tunnel-err.log 2^>nul') do set "URL=%%a"
if defined URL goto goturl
timeout /t 5 /nobreak >nul
goto loop

:goturl
echo.
echo ============================================================
echo   APPLICATION PUBLIQUE SUR INTERNET :
echo.
echo   %URL%
echo ============================================================
echo.
echo  %URL% > "URL PUBLIQUE.txt"
echo  Le lien a ete egalement ecrit dans "URL PUBLIQUE.txt".
echo  A partager librement : il fonctionne depuis n'importe quel
echo  appareil (telephone, PC), meme sans compte Cloudflare.
echo.
echo  Attention : le lien reste valide tant que cette fenetre
echo  est OUVERTE et que la machine est allumee.
echo  Pour arreter tout : double-cliquer "GAX Private.bat".
echo.
echo  Appuyez sur une touche pour ouvrir le navigateur...
pause >nul
start "" "%URL%"
rem Laisse la fenetre ouverte pour maintenir le tunnel
echo.
echo  [Tunnel actif - ne pas fermer cette fenetre]
pause
