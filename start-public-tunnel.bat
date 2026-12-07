@echo off
setlocal
title DisplayGrid Internet Tunnel (Untuk Akses TV Lintas VLAN / Internet)

if exist "%~dp0package.json" (
  cd /d "%~dp0"
) else (
  cd /d "C:\AIM-Dashboard"
)

echo ==================================================
echo   DisplayGrid Internet Tunnel (Port 3000)
echo   Agar TV dari VLAN berbeda bisa akses PC Server
echo ==================================================
echo.

where cloudflared >nul 2>nul
if errorlevel 1 (
  echo [INFO] cloudflared belum terpasang di PC Server ini.
  echo Cara pasang cepat di Windows ^(buka Command Prompt sebagai Admin^):
  echo   winget install Cloudflare.cloudflared
  echo.
  echo Atau gunakan domain/IP publik PC Server Anda dengan Port Forwarding port 3000.
  pause
  exit /b 1
)

echo [INFO] Membuka URL HTTPS publik untuk http://localhost:3000 ...
echo [INFO] Salin URL https://....trycloudflare.com yang muncul di bawah
echo        lalu masukkan ke aplikasi DisplayGrid TV Agent di Google TV.
echo.
cloudflared tunnel --url http://localhost:3000
pause
