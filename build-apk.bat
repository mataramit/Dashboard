@echo off
setlocal
cd /d "%~dp0"

echo ==================================================
echo   Build DisplayGridAgent.apk (Android TV Agent)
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
  echo Silakan buka folder ini di Android Studio:
  echo   1. File -^> Open -^> pilih folder android-tv-agent
  echo   2. Tunggu Gradle Sync selesai
  echo   3. Klik Build -^> Build App Bundle(s) / APK(s) -^> Build APK(s)
  echo   4. File APK siap di: app\build\outputs\apk\debug\app-debug.apk
  pause
  exit /b 1
)

call gradle assembleDebug
if errorlevel 1 (
  echo [ERROR] Build APK gagal. Pastikan Android SDK (API 34) & JDK 17 terpasang.
  pause
  exit /b 1
)

copy /Y "app\build\outputs\apk\debug\app-debug.apk" "DisplayGridAgent.apk" >nul
echo.
echo [SUKSES] File APK siap dipasang ke Google TV:
echo   %CD%\DisplayGridAgent.apk
echo.
pause
