@echo off
title Aston Inn Mataram - Auto WA Bot (Gratis)
cd /d "%~dp0"

echo ====================================================
echo   ASTON INN MATARAM - AUTO WA BOT (LOKAL GRATIS)
echo ====================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js belum terpasang di komputer ini.
  echo Silakan install Node.js LTS terlebih dahulu.
  pause
  exit /b 1
)

if not exist "node_modules\@whiskeysockets\baileys" (
  echo [1/2] Mengunduh paket WA Bot (hanya sekali pertama kali)...
  call npm install
  if errorlevel 1 (
    echo [ERROR] Gagal menginstall paket wa-bot.
    pause
    exit /b 1
  )
) else (
  echo [1/2] Paket WA Bot sudah siap.
)

echo [2/2] Menyalakan Bot WhatsApp lokal di http://127.0.0.1:3010 ...
echo       Membuka halaman QR di browser...
start "" cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:3010/qr"

node server.js
echo.
echo Bot WhatsApp berhenti. Tekan tombol apa saja untuk menutup jendela ini.
pause
