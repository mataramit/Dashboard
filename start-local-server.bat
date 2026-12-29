@echo off
title Aston Inn Mataram Dashboard - Server Lokal (astonim.my.id)
cd /d "%~dp0"

echo ========================================================
echo   Aston Inn Mataram - Local Server (https://astonim.my.id)
echo ========================================================

if not exist "node_modules" (
  echo [1/3] Menginstall dependencies...
  call npm install
)

if not exist "dist\index.html" (
  echo [2/3] Build frontend production...
  call npm run build
) else (
  echo [2/3] Folder dist\ sudah ada. Jalankan "npm run build" jika ada update frontend.
)

set NODE_ENV=production
set PORT=3000

echo [3/3] Menjalankan server di http://127.0.0.1:3000 ...
echo Data tetap tersinkron otomatis ke Google Sheets sesuai konfigurasi di folder data\.
echo.
call npx tsx server.ts
pause
