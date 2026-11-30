@echo off
rem ============================================================
rem  GAX COLLER TOKEN
rem  1) Copie le token dans le dashboard :
rem     Zero Trust > Tunnels > GAX > "Run the installer" > bouton copier
rem  2) Double-clique ce fichier
rem  => le token va dans token.txt (pret pour le .bat "GAX En Ligne")
rem ============================================================
cd /d "%~dp0"
powershell -NoProfile -Command "$t=(Get-Clipboard).Trim(); if($t -notmatch 'eyJ') { Write-Host '[ERREUR] Le presse-papier ne contient pas un token cloudflared (devoir commencer par eyJ). Copie-le d'abord depuis le dashboard.'; Read-Host 'Appuyer Entree' ; exit 1 }; Set-Content -Path '%cd%\token.txt' -Value $t -Encoding ascii; Write-Host '[OK] Token ecrit dans token.txt'; Write-Host '     Double-clique maintenant GAX En Ligne.bat' ; Read-Host 'Appuyer Entree'"
