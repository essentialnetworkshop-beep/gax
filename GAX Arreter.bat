@echo off
echo [1/3] Arret du service tunnel Cloudflare...
net stop cloudflared >nul 2>nul
echo [2/3] Arret du serveur GAX (port 4399)...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr "LISTENING" ^| findstr ":4399 "') do taskkill /f /pid %%a >nul 2>nul
echo [3/3] Pour relancer plus tard : "GAX Lancer.bat"
echo Termine. L'application n'est plus en ligne.
pause
