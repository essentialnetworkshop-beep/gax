@echo off
rem ============================================================
rem  GAX LANCER - demarre le serveur GAX + le tunnel Cloudflare
rem  (le tunnel est un service Windows installe par
rem   "GAX Installer Tunnel.bat" - le PC ne doit etre eteint
rem   que si tu veux vraiment tout arreter)
rem  Resultat : https://gax.essential-network.fr
rem ============================================================
cd /d "%~dp0"

echo [1/3] Serveur GAX local (port 4399)...
where node >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Node.js n'est pas installe. Installe-le sur nodejs.org
  pause
  exit /b 1
)
curl -s http://localhost:4399/healthz >nul 2>nul
if errorlevel 1 (
  start /min node server.js
  echo    ... demarrage serveur
  timeout /t 4 /nobreak >nul
) else (
  echo    ... deja en cours
)

echo [2/3] Service tunnel Cloudflare...
sc query cloudflared >nul 2>nul
if errorlevel 1 (
  echo    [INFO] service non installe - relance "GAX Installer Tunnel.bat"
) else (
  net start cloudflared >nul 2>nul
  echo    ... service tunnel actif
)

echo [3/3] Application publique :
echo        https://gax.essential-network.fr
start "" "https://gax.essential-network.fr"
pause
