# Bot Auto-WA Lokal Gratis — Aston Inn Mataram

Bot WhatsApp Web berbasis **Baileys** (gratis tanpa biaya bulanan/kuota, ringan tanpa Chrome) yang berjalan langsung di PC server lokal hotel.

## Cara Pasang Otomatis (Tanpa Jendela CMD)
1. Cukup klik dua kali **`update-server.bat`** di root folder proyek.
   - Script otomatis menginstall paket `wa-bot`, lalu menjalankan **`astonim-wa-bot`** di belakang layar bersama **`astonim-dashboard`** melalui **PM2** (tidak perlu membuka jendela CMD lagi).
2. Buka **`http://127.0.0.1:3010/qr`** (cukup sekali jika belum pernah scan).
   - Di HP nomor WA operasional hotel: buka **WhatsApp → Perangkat Tertaut → Tautkan Perangkat**, lalu scan QR code.
   - Sesi tersimpan otomatis di `wa-bot\auth_info\` (tidak perlu scan ulang setiap restart/update).
   - Cek status kapan saja di **`http://127.0.0.1:3010/health`** (`"connected": true`).
3. Di Dashboard Aplikasi (`https://astonim.my.id`), buka **Front Office → Pengaturan → WhatsApp Gateway**:
   - Centang **Aktifkan Kirim Otomatis**
   - Provider: **Bot WA Lokal Gratis (wa-bot) / Webhook POST**
   - Endpoint URL: `http://127.0.0.1:3010/send`
   - Klik **Simpan**, lalu uji dengan tombol **Kirim WA Tes**.
4. Pastikan di **IT → Users**, setiap admin departemen sudah dicentang **Admin Departemen** dan memiliki nomor WhatsApp aktif. Jika ada 2+ admin dalam 1 departemen, semuanya otomatis menerima pesan.

*(Alternatif manual tanpa PM2: jalankan `wa-bot\start-wa-bot.bat`.)*

## Keamanan
- Secara default bot hanya mendengarkan di **`127.0.0.1:3010`** (tidak bisa diakses dari internet luar).
- Opsional: set environment variable `WA_BOT_SECRET=token-rahasia-anda` sebelum menjalankan bot, lalu isi token yang sama pada kolom **API Token / Secret** di Pengaturan WA dashboard.
- Folder `wa-bot/auth_info/` sudah masuk `.gitignore` agar sesi login WhatsApp tidak ikut ter-push ke GitHub.

## Catatan
- Biarkan jendela `start-wa-bot.bat` tetap terbuka (atau minimize) selama jam operasional server.
- Gunakan nomor WA operasional hotel (jangan spam berlebihan) agar akun tetap aman dari pembatasan WhatsApp.
