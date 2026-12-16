=== ASTON MATARAM DASHBOARD + WIFI HARDWARE ANALYZER (.APK) ===

Kenapa pakai APK ini?
- Membuka langsung seluruh Dashboard Aston Inn Mataram (FO, WO, Meal, MOD, Sales, IT).
- Membaca chip Wi-Fi Android secara langsung: RSSI dBm asli, SSID, BSSID/MAC AP,
  Link Speed (Mbps), Frekuensi (MHz), Channel (Ch), dan daftar Wi-Fi sekitar.
- Karena isi layarnya langsung memuat website dashboard, pembaruan fitur web
  berikutnya otomatis ikut tampil tanpa perlu build ulang APK.

Cara 1 (Paling Praktis - Tanpa Install Android Studio di Laptop):
1. Push repository ini ke GitHub Anda.
2. Buka tab "Actions" di GitHub -> pilih "Build Android WiFi APK".
3. Klik "Run workflow", tunggu ~2 menit hingga selesai.
4. Download artifact "Aston-Mataram-Dashboard-WiFi-apk" lalu kirim ke HP Android dan install.

Cara 2 (Compile Sendiri di Laptop Windows):
1. Buka Android Studio -> Open -> pilih folder "android-wifi-app".
2. Tunggu Gradle Sync selesai -> klik Build -> Build APK(s).
   (Atau klik ganda build-apk.bat jika Gradle & Android SDK sudah ada di PATH).
3. Ambil file hasil compile di:
   app\build\outputs\apk\debug\app-debug.apk

Catatan Penggunaan di HP Android:
- Saat membuka menu IT -> WiFi Signal di dalam APK, ketuk "Aktifkan Izin Wi-Fi & Lokasi"
  dan pastikan GPS/Lokasi HP dalam keadaan ON (aturan wajib Android 9+ agar SSID,
  BSSID, Channel, dan RSSI dBm asli terbaca).
