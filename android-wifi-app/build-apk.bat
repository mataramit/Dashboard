@echo off
setlocal
cd /d "%~dp0"

echo ==================================================
echo   Build Aston-Mataram-Dashboard-WiFi.apk
echo ==================================================
echo.

if not defined ANDROID_HOME (
  if exist "%LOCALAPPDATA%\Android\Sdk" (
    set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
  )
)

where gradle >nul 2>nul
if errorlevel 1 (
  echo [INFO] Gradle CLI belum ditemukan di PATH.
  echo Cara termudah:
  echo   1. Buka Android Studio -> File -> Open -> pilih folder "android-wifi-app"
  echo   2. Tunggu Gradle Sync selesai
  echo   3. Klik Build -> Build App Bundle(s) / APK(s) -> Build APK(s)
  echo   4. Atau jalankan workflow GitHub Actions "Build Android WiFi APK" untuk download APK langsung.
  pause
  exit /b 1
)

call gradle assembleDebug
if errorlevel 1 (
  echo [ERROR] Build APK gagal. Pastikan Android SDK (API 34) & JDK 17 terpasang.
  pause
  exit /b 1
)

copy /Y "app\build\outputs\apk\debug\app-debug.apk" "Aston-Mataram-Dashboard-WiFi.apk" >nul
echo.
echo [SUKSES] File APK siap di-install ke HP Android:
echo   %CD%\Aston-Mataram-Dashboard-WiFi.apk
echo.
pause
