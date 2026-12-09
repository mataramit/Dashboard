=== DISPLAYGRID ANDROID TV AGENT (INTERNET / LINTAS VLAN) ===

Kenapa pakai APK Agent ini?
- TV yang menghubungi server DisplayGrid lewat Internet / HTTPS (outbound),
  jadi TIDAK perlu satu VLAN dan TIDAK butuh ADB Relay saat operasional.
- Berjalan di background (Foreground Service + Auto-Start saat TV nyala).
- Bisa dikontrol penuh dari dashboard selama TV punya koneksi internet.

Cara Compile menjadi file .APK (1x saja):
1. Install Android Studio di PC Windows Anda (otomatis membawa JDK 17 + Android SDK).
2. Buka Android Studio -> Open -> pilih folder "android-tv-agent" ini.
3. Tunggu Gradle Sync selesai, lalu klik menu:
   Build -> Build App Bundle(s) / APK(s) -> Build APK(s)
   (Atau klik ganda build-apk.bat jika Gradle CLI sudah terpasang di PATH).
4. Ambil file hasil compile di:
   app\build\outputs\apk\debug\app-debug.apk

Cara Pasang ke Google TV:
1. Copy file app-debug.apk (bisa rename ke DisplayGridAgent.apk) ke Flashdisk
   atau install via aplikasi "Send Files to TV" / Downloader di Google TV.
2. (Opsional untuk hak penuh Lock Play Store/Settings & Clear Data otomatis):
   Sebelum ada akun Google di TV, jalankan 1x via kabel/ADB:
   adb install -r DisplayGridAgent.apk
   adb shell dpm set-device-owner com.displaygrid.agent/.DisplayGridDeviceAdmin
3. Buka aplikasi "DisplayGrid TV Agent" di TV:
   - URL Server sudah otomatis terisi ke Cloudflare Dashboard:
     https://aston-inn-mataram-dashboard.mataramit.workers.dev
   - Isi 6-Digit Pairing Code yang muncul saat klik "+ Tambah & Connect TV" di Dashboard
   - Klik "Hubungkan TV ke Server". Selesai!
