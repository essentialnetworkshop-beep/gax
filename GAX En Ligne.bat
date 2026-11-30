@echo off
cd /d "%~dp0"
set "CF="
where cloudflared >nul 2>nul && set "CF=cloudflared"
if not exist "tools\cloudflared.exe" (
  if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" set "CF=C:\Program Files (x86)\cloudflared\cloudflared.exe"
) else set "CF=tools\cloudflared.exe"

rem --- token ?
set "OK=0"
if exist "token.txt" (
  node -e "try{let t=require('fs').readFileSync('token.txt','utf8').trim();const m=t.match(/eyJ[A-Za-z0-9+\/=]+/);if(!m)throw new Error('no token');t=m[0];const p=t.padEnd(t.length+(4-t.length%4)%4,'=');const j=JSON.parse(Buffer.from(p,'base64').toString('utf8'));const c={AccountTag:j.a,TunnelSecret:j.s,TunnelID:j.t,Endpoint:''};require('fs').mkdirSync('C:/cf-gax',{recursive:true});require('fs').writeFileSync('C:/cf-gax/gax-cred.json',JSON.stringify(c));console.log('credentials OK - tunnel '+c.TunnelID)}catch(e){console.log('ERREUR: '+e.message);process.exit(1)}"
  if not errorlevel 1 set "OK=1"
)
if "%OK%"=="0" (
  echo [ERREUR] token manquant ou invalide.
  echo  1) Copie le token du dashboard (Zero Trust - Tunnels - GAX - bouton copier)
  echo  2) Double-clique "GAX Coller Token.bat"
  echo  3) Relance "GAX En Ligne.bat"
  pause
  exit /b 1
)

rem --- serveur local ---
echo [1/4] Serveur GAX local...
curl -s http://localhost:4399/healthz >nul 2>nul
if errorlevel 1 (
  start /min node server.js
  echo      demarrage du serveur...
  timeout /t 4 /nobreak >nul
) else ( echo      deja en cours )

rem --- tunnel ---
echo [2/4] Demarrage du tunnel (fond, sans admin)...
taskkill /f /im cloudflared.exe >nul 2>nul
timeout /t 2 /nobreak >nul
start /min "%CF%" --no-autoupdate tunnel run --credentials-file "C:\cf-gax\gax-cred.json"
echo      en attente de la connexion a Cloudflare (25 s)...
timeout /t 25 /nobreak >nul

rem --- test ---
echo [3/4] Test de https://gax.essential-network.fr/healthz ...
del gax-test.txt >nul 2>nul
curl -s https://gax.essential-network.fr/healthz -o gax-test.txt 2>nul
set "HC="
if exist gax-test.txt ( set /p HC= < gax-test.txt )
if "%HC%"=="" (
  for /f "tokens=*" %%a in ('curl -s -o NUL -w "%%{http_code}" https://gax.essential-network.fr/healthz 2^>nul') do set "HC=%%a"
)
if "%HC%"=="200" (
  echo [4/4] EN LIGNE !
  echo.
  echo  ============================================================
  echo    GAX EST PUBLIQUE :  https://gax.essential-network.fr
  echo  ============================================================
  echo.
  start "" "https://gax.essential-network.fr"
) else (
  echo [4/4] Reponse : %HC% - pas encore en ligne.
  echo  Si c'est une erreur de token ("Invalid tunnel secret"), c'est que
  echo  le dashboard a re-genere le token : recopie-le (bouton copier),
  echo  relance "GAX Coller Token.bat" puis ce .bat.
)
echo.
pause
