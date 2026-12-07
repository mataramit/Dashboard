@echo off
setlocal
title DisplayGrid Fleet Server (Port 3000)

if exist "%~dp0package.json" (
  cd /d "%~dp0"
) else (
  cd /d "C:\AIM-Dashboard"
)

echo ==================================================
echo   DisplayGrid Hotel Google TV Fleet Server
echo   Folder : %CD%
echo   URL    : http://localhost:3000
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js belum terpasang atau belum masuk ke PATH Windows.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INFO] Menginstal dependensi pertama kali...
  call npm.cmd install --legacy-peer-deps
  if errorlevel 1 (
    echo [ERROR] Gagal menjalankan npm install.
    pause
    exit /b 1
  )
)

echo [INFO] Menjalankan DisplayGrid Server...
echo [INFO] Buka browser ke http://localhost:3000
echo [INFO] Jangan tutup jendela ini selama dashboard digunakan.
echo.
call npm.cmd run dev
if errorlevel 1 (
  echo.
  echo [ERROR] Server berhenti dengan error.
  pause
)
