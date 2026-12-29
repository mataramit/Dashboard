@echo off
setlocal
title Update Server - Aston Inn Mataram Dashboard (astonim.my.id)

cd /d "%~dp0"

echo ========================================================
echo   Update Server Lokal - Aston Inn Mataram Dashboard
echo   Folder : %CD%
echo ========================================================
echo.

where git >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Git belum terpasang atau belum masuk ke PATH Windows.
  pause
  exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js belum terpasang atau belum masuk ke PATH Windows.
  pause
  exit /b 1
)

where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm belum terpasang atau belum masuk ke PATH Windows.
  pause
  exit /b 1
)

echo [1/4] Menarik update terbaru dari GitHub...
git pull
if errorlevel 1 (
  echo.
  echo [ERROR] Gagal menjalankan git pull.
  echo Pastikan koneksi internet aktif dan tidak ada konflik file lokal.
  echo Folder data\ dan file .env tidak disentuh.
  pause
  exit /b 1
)
echo.

echo [2/4] Memperbarui dependencies...
call npm.cmd install
if errorlevel 1 (
  echo [INFO] Mencoba ulang dengan --legacy-peer-deps...
  call npm.cmd install --legacy-peer-deps
  if errorlevel 1 (
    echo.
    echo [ERROR] Gagal menjalankan npm install. Server lama tetap berjalan.
    pause
    exit /b 1
  )
)
echo.

echo [3/4] Build frontend production...
call npm.cmd run build
if errorlevel 1 (
  echo.
  echo [ERROR] Gagal menjalankan npm run build. Server lama tetap berjalan.
  pause
  exit /b 1
)
echo.

echo [4/4] Me-restart server...
where pm2.cmd >nul 2>nul
if errorlevel 1 goto no_pm2

call pm2.cmd describe astonim-dashboard >nul 2>nul
if errorlevel 1 (
  echo [INFO] Menjalankan server pertama kali dengan PM2...
  call pm2.cmd start ecosystem.config.cjs
) else (
  echo [INFO] Restart proses PM2 astonim-dashboard...
  call pm2.cmd restart astonim-dashboard --update-env
)

if errorlevel 1 (
  echo.
  echo [ERROR] Gagal menjalankan atau me-restart PM2.
  pause
  exit /b 1
)

call pm2.cmd save >nul 2>nul
echo.
call pm2.cmd status astonim-dashboard
goto done

:no_pm2
echo [INFO] PM2 tidak ditemukan di komputer ini.
echo File sudah diperbarui dan selesai di-build.
echo Tutup jendela server lama jika masih terbuka, lalu klik ganda start-local-server.bat.

:done
echo.
echo ========================================================
echo   Update selesai! Server siap diakses di:
echo   https://astonim.my.id
echo ========================================================
echo.
pause
