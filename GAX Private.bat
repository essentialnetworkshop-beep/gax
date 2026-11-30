@echo off
rem Arrete le serveur GAX et le tunnel public
echo [1/2] fermeture du tunnel cloudflared...
taskkill /f /im cloudflared.exe >nul 2>nul
echo [2/2] arret du serveur GAX (port 4399)...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr "LISTENING" ^| findstr ":4399 "') do taskkill /f /pid %%a >nul 2>nul
echo.
echo Termine. L'application n'est plus accessible depuis internet.
pause
