# Panduan Pindah ke Cloudflare via GitHub — Aston Inn Mataram - Dashboard

Aplikasi ini sudah disiapkan agar berjalan **100% di Cloudflare** (tanpa perlu PC server menyala 24 jam) melalui **Cloudflare Workers + Durable Objects + R2 Storage + GitHub Actions**.

## 1. Buat R2 Bucket untuk Media Digital Signage (Gratis hingga 10 GB)
1. Masuk ke [Cloudflare Dashboard](https://dash.cloudflare.com/) -> **R2 Object Storage** -> **Create bucket**.
2. Beri nama persis: `aston-signage-media`.
3. Klik **Create bucket**.

## 2. Siapkan Token & Account ID untuk GitHub
1. Di Cloudflare Dashboard, salin **Account ID** Anda (ada di sidebar kanan halaman Workers & Pages atau R2).
2. Buka **My Profile -> API Tokens -> Create Token** -> pilih template **Edit Cloudflare Workers**.
   - Pastikan izin mencakup **Workers Scripts: Edit**, **Workers R2 Storage: Edit**, dan **Account Settings: Read**.
3. Push project ini ke repository GitHub Anda (branch `main`).
4. Di GitHub repository, buka **Settings -> Secrets and variables -> Actions -> New repository secret**, lalu tambahkan:
   - `CLOUDFLARE_API_TOKEN` = API Token dari langkah 2
   - `CLOUDFLARE_ACCOUNT_ID` = Account ID dari langkah 1

Setiap kali ada push ke branch `main` (atau klik **Run workflow** di tab **Actions**), GitHub otomatis melakukan `npm run build` dan deploy ke Cloudflare!

## 3. Set Secret API Key di Cloudflare Worker
Setelah deploy pertama selesai, buka **Cloudflare Dashboard -> Workers & Pages -> `aston-inn-mataram-dashboard` -> Settings -> Variables and Secrets**:
- `GEMINI_API_KEY` *(Secret)*: API key Gemini untuk penerjemah suara/teks.
- `SESSION_SECRET` *(Secret, disarankan)*: string acak panjang (min. 32 karakter) untuk keamanan cookie login.

*(Alternatif lewat terminal lokal: `npx wrangler secret put GEMINI_API_KEY` dan `npx wrangler secret put SESSION_SECRET`)*

## 4. Daftarkan Domain Cloudflare di Firebase Authentication
Agar **Login dengan Google** berfungsi di domain `.workers.dev` (atau custom domain hotel Anda):
1. Buka **Firebase Console** -> project **gen-lang-client-0452296922** -> **Authentication** -> **Settings** -> **Authorized domains**.
2. Klik **Add domain**, lalu masukkan domain Worker Anda (contoh: `aston-inn-mataram-dashboard.<subdomain>.workers.dev` atau domain custom hotel).

## 5. Catatan Armada TV & Remote PC
- **Armada TV (APK)**: Karena TV Android berkomunikasi outbound via HTTPS ke `/api/agent/pair`, `/api/agent/heartbeat`, dan `/api/agent/ack`, ubah URL server di pengaturan APK ke URL Cloudflare Worker Anda — tidak perlu PC server lokal lagi.
- **Remote PC**: Signaling WebRTC (`/ws`) dan relay sudah berjalan di Durable Object `AstonHubDO`, jadi cukup buka dashboard di PC manapun tanpa server lokal.
