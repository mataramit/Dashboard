@echo off
setlocal EnableExtensions
title Aston Inn Mataram - Auto WA Bot
cd /d "%~dp0"

echo ====================================================
echo   ASTON INN MATARAM - AUTO WA BOT (LOKAL GRATIS)
echo ====================================================
echo Folder: %CD%
echo.

where node >nul 2>nul
if errorlevel 1 goto NO_NODE

where npm.cmd >nul 2>nul
if errorlevel 1 goto NO_NPM

echo Node.js terdeteksi:
node -v
echo.

if exist "node_modules\@whiskeysockets\baileys\package.json" goto RUN_BOT

echo [1/2] Mengunduh paket WA Bot - hanya sekali pertama kali...
echo       Harap tunggu 1-2 menit sampai selesai.
echo.
call npm.cmd install --no-audit --no-fund
if errorlevel 1 goto INSTALL_FAIL
echo.
echo [1/2] Paket WA Bot berhasil diinstall!
echo.

:RUN_BOT
echo [2/2] Menyalakan Bot WhatsApp lokal di http://127.0.0.1:3010 ...
echo       Membuka halaman QR: http://127.0.0.1:3010/qr
echo       Biarkan jendela ini tetap terbuka selama bot aktif.
echo.
start "" "http://127.0.0.1:3010/qr"
node server.js
echo.
echo [INFO] Bot WhatsApp berhenti.
goto DONE

:NO_NODE
echo [ERROR] Node.js belum terpasang atau belum masuk PATH Windows.
echo         Silakan install Node.js LTS dari https://nodejs.org
echo.
goto DONE

:NO_NPM
echo [ERROR] npm.cmd belum ditemukan di PATH Windows.
echo         Pastikan Node.js LTS terpasang dengan benar.
echo.
goto DONE

:INSTALL_FAIL
echo.
echo [ERROR] Gagal menginstall paket wa-bot.
echo         Pastikan internet server aktif lalu jalankan ulang file ini.
echo.
goto DONE

:DONE
echo Tekan tombol apa saja untuk menutup jendela ini...
pause >nul
endlocal
