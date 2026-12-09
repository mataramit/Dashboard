@echo off
setlocal
title DisplayGrid Hotel ADB Relay

if exist "%~dp0hotel-adb-relay.mjs" (
  cd /d "%~dp0"
) else (
  cd /d "C:\AIM-Dashboard"
)

if exist "C:\platform-tools\adb.exe" (
  set "PATH=C:\platform-tools;%PATH%"
)

echo ==================================================
echo   DisplayGrid Hotel LAN ADB Relay
echo   Folder : %CD%
echo   Server : https://aston-inn-mataram-dashboard.mataramit.workers.dev
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js belum terpasang atau belum masuk ke PATH Windows.
  pause
  exit /b 1
)

where adb >nul 2>nul
if errorlevel 1 (
  echo [WARNING] adb.exe tidak ditemukan di PATH atau C:\platform-tools
  echo Pastikan Android Platform Tools sudah diekstrak ke C:\platform-tools
  echo.
)

if not exist "hotel-adb-relay.mjs" (
  echo [ERROR] File hotel-adb-relay.mjs tidak ditemukan di %CD%
  pause
  exit /b 1
)

echo [INFO] Mode Auto-Sync aktif: membaca daftar TV dari Cloudflare Dashboard
echo [INFO] Tekan Ctrl+C untuk berhenti.
echo.
node hotel-adb-relay.mjs --server https://aston-inn-mataram-dashboard.mataramit.workers.dev %*
echo.
pause
