# Panduan Pindah ke Cloudflare (100% Gratis Tanpa Kartu Kredit) — Aston Inn Mataram - Dashboard

Aplikasi ini sudah disiapkan agar berjalan **100% gratis di Cloudflare** (tanpa perlu PC server menyala 24 jam dan **tanpa perlu mengaktifkan Cloudflare R2 / memasukkan kartu kredit**) melalui **Cloudflare Workers + Durable Objects + Google Drive + GitHub Actions**.

## 1. Penyimpanan Media Foto & Video di Google Drive
- Semua foto dan video **Digital Signage** diunggah langsung ke **Google Drive** Anda di folder `Aston Inn Mataram - Signage Media` (kapasitas mengikuti penyimpanan Google Drive Anda, misalnya 8 TB).
- TV Google / browser akan memutar media melalui proxy `/api/signage/gdrive/:fileId` di Cloudflare Worker secara otomatis.

## 2. Siapkan Token & Account ID untuk GitHub
1. Masuk ke [Cloudflare Dashboard](https://dash.cloudflare.com/) (akun gratis sudah cukup, **tidak perlu menu R2**).
2. Salin **Account ID** Anda (ada di sidebar kanan halaman **Workers & Pages**).
3. Buka **My Profile -> API Tokens -> Create Token** -> pilih template **Edit Cloudflare Workers**.
   - Pastikan izin mencakup **Workers Scripts: Edit** dan **Account Settings: Read**.
4. Push project ini ke repository GitHub Anda (branch `main`).
5. Di GitHub repository, buka **Settings -> Secrets and variables -> Actions -> New repository secret**, lalu tambahkan:
   - `CLOUDFLARE_API_TOKEN` = API Token dari langkah 3
   - `CLOUDFLARE_ACCOUNT_ID` = Account ID dari langkah 2

Setiap kali ada push ke branch `main` (atau klik **Run workflow** di tab **Actions**), GitHub otomatis melakukan `npm run build` dan deploy ke Cloudflare!

## 3. Set Secret API Key di Cloudflare Worker
Setelah deploy pertama selesai, buka **Cloudflare Dashboard -> Workers & Pages -> `aston-inn-mataram-dashboard` -> Settings -> Variables and Secrets**:
- `GEMINI_API_KEY` *(Secret)*: API key Gemini untuk penerjemah suara/teks.
- `SESSION_SECRET` *(Secret, disarankan)*: string acak panjang (min. 32 karakter) untuk keamanan cookie login.

*(Alternatif lewat terminal lokal: `npx wrangler secret put GEMINI_API_KEY` dan `npx wrangler secret put SESSION_SECRET`)*

## 4. Daftarkan Domain Cloudflare di Firebase Authentication
Agar **Login dengan Google** & **Upload ke Google Drive** berfungsi di domain `.workers.dev` (atau custom domain hotel Anda):
1. Buka **Firebase Console** -> project **gen-lang-client-0452296922** -> **Authentication** -> **Settings** -> **Authorized domains**.
2. Klik **Add domain**, lalu masukkan domain Worker Anda (contoh: `aston-inn-mataram-dashboard.<subdomain>.workers.dev` atau domain custom hotel).

## 5. Catatan Armada TV & Remote PC
- **Armada TV (APK)**: Default URL di project `android-tv-agent` sudah diarahkan ke `https://aston-inn-mataram-dashboard.mataramit.workers.dev` (serta otomatis mendukung akhiran `/ris`). Build ulang APK via `android-tv-agent/build-apk.bat` atau Android Studio lalu hubungkan menggunakan Pairing Code tanpa PC server lokal.
- **Remote PC**: Signaling WebRTC (`/ws`) berjalan di Durable Object `AstonHubDO`, jadi cukup buka dashboard di PC manapun tanpa server lokal.
