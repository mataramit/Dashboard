@echo off
setlocal EnableDelayedExpansion
title DisplayGrid TV Provisioning via ADB (Install APK + Device Owner)

echo ==============================================================
echo   DisplayGrid Hotel Google TV - Provisioning ADB (1x per TV)
echo ==============================================================
echo.

rem --- 1. Cari adb.exe (PATH, C:\platform-tools, Android Studio SDK) ---
set "ADB_BIN="
where adb >nul 2>nul
if not errorlevel 1 (
  set "ADB_BIN=adb"
) else if exist "C:\platform-tools\adb.exe" (
  set "ADB_BIN=C:\platform-tools\adb.exe"
) else if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" (
  set "ADB_BIN=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
) else if exist "%USERPROFILE%\Downloads\platform-tools\adb.exe" (
  set "ADB_BIN=%USERPROFILE%\Downloads\platform-tools\adb.exe"
)

if "%ADB_BIN%"=="" (
  echo [ERROR] adb.exe tidak ditemukan!
  echo Pastikan Android Studio / Android SDK Platform Tools sudah terpasang,
  echo atau ekstrak platform-tools ke C:\platform-tools
  echo.
  pause
  exit /b 1
)
echo [OK] Menggunakan ADB: %ADB_BIN%

rem --- 2. Cari file APK hasil build ---
set "APK_PATH="
if exist "%~dp0DisplayGridAgent.apk" (
  set "APK_PATH=%~dp0DisplayGridAgent.apk"
) else if exist "%~dp0app\build\outputs\apk\debug\app-debug.apk" (
  set "APK_PATH=%~dp0app\build\outputs\apk\debug\app-debug.apk"
) else if exist "%~dp0android-tv-agent\DisplayGridAgent.apk" (
  set "APK_PATH=%~dp0android-tv-agent\DisplayGridAgent.apk"
) else if exist "%~dp0android-tv-agent\app\build\outputs\apk\debug\app-debug.apk" (
  set "APK_PATH=%~dp0android-tv-agent\app\build\outputs\apk\debug\app-debug.apk"
)

if "%APK_PATH%"=="" (
  echo [ERROR] File APK belum ditemukan!
  echo Jalankan Build -^> Build APK(s) di Android Studio atau build-apk.bat dulu
  echo sampai menghasilkan app\build\outputs\apk\debug\app-debug.apk atau DisplayGridAgent.apk.
  echo.
  pause
  exit /b 1
)
echo [OK] Menggunakan APK: %APK_PATH%
echo.

rem --- 3. Target IP TV & Pairing Code ---
set "TV_INPUT=%~1"
if "%TV_INPUT%"=="" (
  set /p TV_INPUT="Masukkan IP Google TV (mis. 192.168.50.101) atau tekan ENTER jika sudah adb connect: "
)

set "PAIR_CODE=%~2"
if "%PAIR_CODE%"=="" (
  set /p PAIR_CODE="Masukkan 6-Digit Pairing Code dari Dashboard (opsional, tekan ENTER untuk lewati): "
)

set "ADB_TARGET="
if not "%TV_INPUT%"=="" (
  echo "%TV_INPUT%" | findstr ":" >nul
  if errorlevel 1 (
    set "TV_TARGET=%TV_INPUT%:5555"
  ) else (
    set "TV_TARGET=%TV_INPUT%"
  )
  echo.
  echo [1/4] Menghubungkan ADB ke !TV_TARGET! ...
  echo (Jika muncul pop-up "Allow USB/Network debugging?" di layar TV, pilih Always allow ^& OK)
  "%ADB_BIN%" connect !TV_TARGET!
  set "ADB_TARGET=-s !TV_TARGET!"
) else (
  echo.
  echo [1/4] Mengecek perangkat ADB yang sudah terhubung...
  "%ADB_BIN%" devices
)

echo.
echo [2/4] Menginstall DisplayGrid TV Agent APK ke Google TV...
"%ADB_BIN%" %ADB_TARGET% install -r "%APK_PATH%"
if errorlevel 1 (
  echo.
  echo [ERROR] Gagal install APK ke TV.
  echo Pastikan ADB sudah Allow/Authorized di layar TV dan koneksi ke TV aktif.
  pause
  exit /b 1
)

echo.
echo [3/4] Mengecek hak kontrol penuh (Device Owner / ADB Lokal)...
"%ADB_BIN%" %ADB_TARGET% shell dpm set-device-owner com.displaygrid.agent/.DisplayGridDeviceAdmin >nul 2>nul
if errorlevel 1 (
  echo [INFO] TV sudah memiliki akun Google - menggunakan mode ADB Lokal ^(tanpa hapus akun / reset^).
  "%ADB_BIN%" %ADB_TARGET% shell setprop persist.adb.tcp.port 5555 >nul 2>nul
) else (
  echo [OK] Device Owner berhasil diaktifkan permanen di TV ini!
)

echo.
echo [4/4] Membuka aplikasi DisplayGrid TV Agent di layar TV...
if not "%PAIR_CODE%"=="" (
  "%ADB_BIN%" %ADB_TARGET% shell am start -n com.displaygrid.agent/.MainActivity --es pairingCode "%PAIR_CODE%" --ez initLocalAdb true
) else (
  "%ADB_BIN%" %ADB_TARGET% shell am start -n com.displaygrid.agent/.MainActivity --ez initLocalAdb true
)

echo.
echo ==============================================================
echo   SELESAI!
echo   - Jika muncul pop-up "Allow USB debugging?" di layar TV,
echo     centang "Always allow from this computer" lalu klik Allow/OK.
echo   - Setelah status "ADB Lokal AKTIF", laptop/ADB boleh dicabut.
echo   - URL Server Cloudflare sudah otomatis terisi:
echo     https://aston-inn-mataram-dashboard.mataramit.workers.dev
echo   - Masukkan 6-digit Pairing Code lalu klik "Hubungkan TV ke Server".
echo ==============================================================
echo.
pause
