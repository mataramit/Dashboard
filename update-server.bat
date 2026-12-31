@echo off
setlocal EnableExtensions
title Update Server - Aston Inn Mataram Dashboard (astonim.my.id)

cd /d "%~dp0"

echo ========================================================
echo   Update Server Lokal - Aston Inn Mataram Dashboard
echo   Folder : %CD%
echo ========================================================
echo.

where git >nul 2>nul
if errorlevel 1 goto no_git

where node >nul 2>nul
if errorlevel 1 goto no_node

where npm.cmd >nul 2>nul
if errorlevel 1 goto no_npm

echo [1/5] Menarik update terbaru dari GitHub...
git pull
if errorlevel 1 goto git_fail
echo.

echo [2/5] Memperbarui dependencies Dashboard...
call npm.cmd install
if errorlevel 1 (
  echo [INFO] Mencoba ulang dengan --legacy-peer-deps...
  call npm.cmd install --legacy-peer-deps
  if errorlevel 1 goto npm_fail
)
echo.

echo [3/5] Memperbarui dependencies Bot Auto-WA...
if not exist "wa-bot\package.json" goto skip_wabot_install
pushd wa-bot
call npm.cmd install --omit=dev --no-audit --no-fund
if errorlevel 1 (
  echo [WARN] Gagal install paket wa-bot. Pastikan Node.js minimal v20.19 LTS dan internet aktif.
) else (
  node -e "const p=require('./node_modules/@whiskeysockets/baileys/package.json'); console.log('[INFO] Baileys terpasang: v'+p.version+' | Node '+process.version);"
)
popd
:skip_wabot_install
echo.

echo [4/5] Build frontend production...
call npm.cmd run build
if errorlevel 1 goto build_fail
echo.

echo [5/5] Menjalankan / Me-restart PM2 Dashboard dan Bot WA...
where pm2.cmd >nul 2>nul
if errorlevel 1 goto no_pm2

call pm2.cmd describe astonim-dashboard >nul 2>nul
if errorlevel 1 (
  echo [INFO] Menjalankan Dashboard pertama kali dengan PM2...
  call pm2.cmd start ecosystem.config.cjs --only astonim-dashboard
) else (
  echo [INFO] Restart PM2 astonim-dashboard...
  call pm2.cmd restart astonim-dashboard --update-env
)
if errorlevel 1 goto pm2_fail

if not exist "wa-bot\node_modules\@whiskeysockets\baileys\package.json" goto skip_wabot_pm2
call pm2.cmd describe astonim-wa-bot >nul 2>nul
if errorlevel 1 (
  echo [INFO] Menjalankan Bot WA otomatis di belakang layar dengan PM2...
  call pm2.cmd start ecosystem.config.cjs --only astonim-wa-bot
) else (
  echo [INFO] Restart PM2 astonim-wa-bot...
  call pm2.cmd restart astonim-wa-bot --update-env
)
:skip_wabot_pm2

call pm2.cmd save >nul 2>nul
echo.
call pm2.cmd status
echo.
if not exist "wa-bot\auth_info\creds.json" echo [INFO] Bot WA belum login. Buka http://127.0.0.1:3010/qr sekali saja untuk scan QR.
goto done

:no_git
echo [ERROR] Git belum terpasang atau belum masuk ke PATH Windows.
goto fail_end

:no_node
echo [ERROR] Node.js belum terpasang atau belum masuk ke PATH Windows.
goto fail_end

:no_npm
echo [ERROR] npm.cmd belum ditemukan di PATH Windows.
goto fail_end

:git_fail
echo.
echo [ERROR] Gagal menjalankan git pull.
echo Pastikan koneksi internet aktif dan tidak ada konflik file lokal.
echo Folder data\, wa-bot\auth_info\, dan file .env tidak disentuh.
goto fail_end

:npm_fail
echo.
echo [ERROR] Gagal menjalankan npm install. Server lama tetap berjalan.
goto fail_end

:build_fail
echo.
echo [ERROR] Gagal menjalankan npm run build. Server lama tetap berjalan.
goto fail_end

:pm2_fail
echo.
echo [ERROR] Gagal menjalankan atau me-restart PM2.
goto fail_end

:no_pm2
echo [INFO] PM2 tidak ditemukan di komputer ini.
echo File sudah diperbarui dan selesai di-build.
echo Tutup jendela server lama jika masih terbuka, lalu jalankan start-local-server.bat.
goto done

:done
echo.
echo ========================================================
echo   Update selesai!
echo   Dashboard : https://astonim.my.id
echo   Status WA : http://127.0.0.1:3010/health
echo   QR WA     : http://127.0.0.1:3010/qr
echo ========================================================
echo.
pause
exit /b 0

:fail_end
echo.
pause
exit /b 1
