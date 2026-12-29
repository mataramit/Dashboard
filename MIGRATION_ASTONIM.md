# Panduan Migrasi ke Server Lokal `https://astonim.my.id`

Domain: **`astonim.my.id`**
IP Public Hotel: **`36.66.7.114`**
Penyimpanan utama: **Tetap sinkron ke Google Sheets** (semua Apps Script URL & konfigurasi di folder `data/` tetap aktif sama seperti sekarang).

---

## 1. Persiapan PC Server Lokal
1. Install **Node.js LTS** (v20 atau v22) di PC server lokal.
2. Clone / tarik repo GitHub ke folder tetap, misal `C:\astonim-dashboard`.
3. Buat file `.env` di root folder (salin dari `.env.example`):
   ```env
   GEMINI_API_KEY=...
   GOOGLE_TRANSLATE_API_KEY=
   ADMIN_DEFAULT_PASSWORD=...
   APP_URL=https://astonim.my.id
   PORT=3000
   ```
4. Pastikan folder **`data/`** ikut tersimpan (berisi config Google Sheet FO/Card/HK/Meal/MOD/WO/Users/Fleet/Signage).
5. Install & build production:
   ```bash
   npm install
   npm run build
   ```
6. Jalankan server otomatis 24/7 dengan **PM2** (direkomendasikan):
   ```bash
   npm install -g pm2
   pm2 start ecosystem.config.cjs
   pm2 save
   ```
   *(Untuk auto-start saat Windows restart: install `pm2-windows-startup` lalu jalankan `pm2-startup install`. Untuk uji coba manual cukup klik ganda `start-local-server.bat`.)*

---

## 2. Pilih Cara Menghubungkan `astonim.my.id` ke Server Lokal

### Opsi A — Cloudflare Tunnel (Paling Disarankan: Nol Buka Port Router)
1. Tambah domain **`astonim.my.id`** ke akun Cloudflare Gratis → ubah Nameserver di Rumahweb ke Nameserver Cloudflare → tunggu **Active**.
2. Buka **Cloudflare Zero Trust → Networks → Tunnels → Create a tunnel**.
3. Pilih **Cloudflared**, beri nama `astonim-local`, lalu jalankan perintah install yang muncul di PC server lokal.
4. Di tab **Public Hostname**, tambahkan:
   - **Domain:** `astonim.my.id` (Subdomain kosongkan)
   - **Service:** `HTTP` → `127.0.0.1:3000`
5. Selesai! `https://astonim.my.id` langsung aktif dengan SSL HTTPS valid, tanpa port forwarding & tanpa menyentuh kuota Durable Objects.

### Opsi B — Langsung via IP Public `36.66.7.114` + Caddy
*(Pakai ini jika tidak ingin mengganti Nameserver ke Cloudflare.)*
1. Di DNS Management Rumahweb untuk `astonim.my.id`, buat **A record**:
   - Host: `@` → Points to: **`36.66.7.114`**
   - (Opsional) Host: `www` → `36.66.7.114`
2. Di router / MikroTik hotel, buat **Port Forwarding**:
   - TCP **`80`** → `<IP LAN PC Server>:80`
   - TCP **`443`** → `<IP LAN PC Server>:443`
   - **JANGAN** buka port `3000` atau port ADB `5555` ke internet.
3. Install **Caddy** di PC server lokal, lalu jalankan di folder repo (sudah ada file `Caddyfile` siap pakai untuk `astonim.my.id`):
   ```bash
   caddy run --config Caddyfile
   ```
   Caddy otomatis mengambil & memperpanjang sertifikat SSL Let's Encrypt.

---

## 3. Data Tetap di Google Sheets
Semua modul (Users, FO/Card, HK, Work Order, Meal, MOD, TV Fleet, dll.) tetap memakai Google Apps Script & Google Sheet yang sama seperti sekarang:
1. Setelah `https://astonim.my.id` bisa dibuka, login sebagai **IT Admin**.
2. Jika ada data terbaru yang sebelumnya sempat masuk di Cloudflare sebelum pindah, klik tombol **Tarik / Pull dari Google Sheets** di pengaturan masing-masing modul (Users, FO/Card, HK, TV Fleet, dll.) agar cache lokal `data/*.json` langsung 100% sinkron dengan Google Sheet terbaru.
3. Setelah itu setiap perubahan baru akan otomatis tersimpan ke file lokal **dan** di-sync ke Google Sheets seperti biasa.

---

## 4. Update 131 TV & Perangkat Staf
- **Default server URL di seluruh repo & project Android TV Agent (`android-tv-agent`) sudah diubah ke `https://astonim.my.id`** (dengan interval heartbeat aman **60 detik**).
- **131 APK TV:** Build ulang APK dari folder `android-tv-agent` (via Android Studio), lalu update di TV (atau ubah langsung URL server di layar aplikasi TV ke `https://astonim.my.id`). Beda VLAN tetap tembus lewat HTTPS!
- **TV Signage:** Buka `https://astonim.my.id/screen/<slug>` di browser TV Signage.
- **Notifikasi Web Push:** Staf cukup buka `https://astonim.my.id` lalu aktifkan izin notifikasi sekali.
- **Login Sidik Jari / Biometrik:** Karena kredensial biometrik terikat ke domain asal, staf perlu **daftar ulang sidik jari sekali** di `https://astonim.my.id`.

---

## 5. Checklist Keamanan & Stabilitas 24/7
- Pasang **UPS** di PC server lokal + aktifkan *Power On After Power Loss* di BIOS.
- Jadwalkan **backup harian folder `data/`** ke Google Drive (berisi cache lokal & kunci VAPID Web Push).
- Saat ada update kode baru dari GitHub di PC server:
  ```bash
  git pull
  npm install
  npm run build
  pm2 restart astonim-dashboard
  ```
