@echo off
rem ============================================================
rem  GAX INSTALLER TUNNEL - installe (ou remplace) le service
rem  Windows cloudflared avec le token Cloudflare
rem  (dossier GAX App\token.txt)
rem  Demande une confirmation administrateur (UAC)
rem ============================================================
cd /d "%~dp0"

rem --- elevation admin ---
net session >nul 2>nul
if errorlevel 1 (
  echo [INFO] Redemarrage en administrateur...
  powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath '%~f0'"
  exit /b 0
)

set "CF="
where cloudflared >nul 2>nul && set "CF=cloudflared"
if not exist "tools\cloudflared.exe" (
  if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" set "CF=C:\Program Files (x86)\cloudflared\cloudflared.exe"
) else set "CF=tools\cloudflared.exe"

if "%CF%"=="" (
  echo [ERREUR] cloudflared introuvable.
  echo          Installe-le : https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/downloads/
  pause
  exit /b 1
)

if not exist "token.txt" (
  echo [ERREUR] token.txt introuvable dans %cd%
  echo          Copie-le depuis le dashboard :
  echo          Zero Trust - Tunnels - GAX - Run the installer
  echo          puis garde le jeton (une seule ligne) dans token.txt
  pause
  exit /b 1
)

set /p TOKEN=<token.txt
echo [1/4] Suppression de l'ancien service (s'il existe)...
"%CF%" service uninstall >nul 2>nul
echo [2/4] Installation du service cloudflared...
"%CF%" service install %TOKEN%
if errorlevel 1 (
  echo.
  echo [ERREUR] L'installation a echoue. Si le token est invalide ou expire :
  echo          1. Dashboard - Zero Trust - Tunnels - GAX
  echo          2. Recopie le jeton du bloc "Run the installer" (bouton copier)
  echo          3. Remplace le contenu de token.txt par le nouveau jeton
  echo          4. Relance ce .bat
  pause
  exit /b 1
)

echo [3/4] Demarrage du service...
net start cloudflared
timeout /t 3 /nobreak >nul

echo [4/4] Verification...
"%CF%" service status 2>nul
echo.
echo ============================================================
echo  TUNNEL INSTALLE ET DEMARRE !
echo  https://gax.essential-network.fr
echo ============================================================
echo.
echo  Le tunnel est maintenant un service Windows : il se relance
echo  tout seul au demarrage du PC (tant que le serveur GAX
echo  tourne - utilise "GAX Lancer.bat").
echo.
pause
