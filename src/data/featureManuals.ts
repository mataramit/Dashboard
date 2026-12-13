import {
  Briefcase,
  ClipboardList,
  Languages,
  Monitor,
  ScreenShare,
  ShieldCheck,
  Tv,
  Users,
  Utensils,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { SupportedLocale } from '../types/fleet';

export type ManualFeatureKey =
  | 'dashboard'
  | 'signage'
  | 'dashboard-tv'
  | 'fo'
  | 'workorder'
  | 'meal'
  | 'mod'
  | 'sales'
  | 'remote'
  | 'users';

export interface FeatureManualStep {
  heading: string;
  detail: string;
}

export interface FeatureManualContent {
  key: ManualFeatureKey;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  steps: FeatureManualStep[];
  notes?: string[];
}

const MANUALS_ID: Record<ManualFeatureKey, FeatureManualContent> = {
  dashboard: {
    key: 'dashboard',
    title: 'Manual Dashboard',
    subtitle: 'Status PMS hotel, penerjemah suara 2 arah, dan host berbagi layar / remote.',
    icon: Languages,
    steps: [
      {
        heading: '1. Pantau Server PMS Hotel',
        detail:
          'Kartu atas menampilkan latensi server apse1.pms.sentec.io secara berkala. Tekan ikon refresh untuk mengecek ulang koneksi seketika.',
      },
      {
        heading: '2. Penerjemah Suara 2 Arah (Jeda 2 Detik)',
        detail:
          'Pilih Bahasa 1 dan Bahasa 2, lalu ketuk Mulai Bicara. Setelah berhenti berbicara 2 detik, hasil terjemahan langsung dibacakan dan mikrofon otomatis berganti mendengarkan lawan bicara.',
      },
      {
        heading: '3. Host Berbagi Layar & Agent Kendali OS',
        detail:
          'Setiap perangkat di Dashboard mendapat 9-digit ID Perangkat & sandi. Agar tim IT bisa menggerakkan mouse dan mengetik langsung di sistem Windows/Mac/Linux perangkat ini, jalankan Agent Kendali OS (.bat / .mjs) yang bisa diunduh langsung pada kartu Host di bawah.',
      },
    ],
    notes: [
      'Untuk memasang ke layar utama HP, gunakan tombol Pasang / Install App atau menu bagikan pada browser.',
    ],
  },
  signage: {
    key: 'signage',
    title: 'Manual Digital Signage',
    subtitle: 'Kelola layar TV lobi/restoran beserta jadwal slide foto dan video promo live.',
    icon: Tv,
    steps: [
      {
        heading: '1. Daftarkan Screen TV',
        detail:
          'Pada tab Screen & Link TV, klik Tambah Screen lalu isi Nama Properti, Lokasi, Nama Screen, orientasi (Landscape/Portrait), dan mode skala gambar.',
      },
      {
        heading: '2. Salin Link TV (/tv/...)',
        detail:
          'Salin tautan khusus setiap screen dan buka di browser Google TV / Smart TV hotel tanpa perlu login, atau tekan Pratinjau TV untuk menguji langsung.',
      },
      {
        heading: '3. Buat Event / Promo & Upload Media',
        detail:
          'Buka tab Event & Promo lalu klik Buat Event / Promo. Unggah foto (JPG, PNG, WEBP, GIF) atau video (MP4, WEBM, MOV maks. 150 MB), atur durasi foto, transisi, dan tanggal tayang.',
      },
      {
        heading: '4. Pilih Screen Tujuan & Tayangkan Live',
        detail:
          'Centang screen yang menampilkan promo lalu klik Simpan & Tayangkan Live. Layar TV yang terhubung langsung memperbarui tampilan secara real-time.',
      },
    ],
    notes: [
      'Di preview development (ais-dev), gunakan tombol Pratinjau TV karena membuka tab /tv terpisah dibatasi proxy preview.',
    ],
  },
  'dashboard-tv': {
    key: 'dashboard-tv',
    title: 'Manual TV',
    subtitle: 'Pantau armada Google TV kamar, pairing unit baru, Wi-Fi, kunci PIN, dan reset tamu.',
    icon: Monitor,
    steps: [
      {
        heading: '1. Tambah & Hubungkan TV Nyata',
        detail:
          'Klik Tambah & Connect TV untuk mendaftarkan unit kamar dan memperoleh 6-digit Pairing Code. APK Agent Android TV sudah terhubung otomatis ke https://aston-inn-mataram-dashboard.mataramit.workers.dev — cukup masukkan kode pairing (atau buka /tv?code=KODE).',
      },
      {
        heading: '2. Periksa & Edit Detail Kamar',
        detail:
          'Klik kartu TV atau baris di Daftar Google TV untuk melihat status RAM, penyimpanan, sinyal Wi-Fi, serta mengubah nomor urut, nama kamar, atau alamat IP.',
      },
      {
        heading: '3. Kunci Settings & Ganti Wi-Fi',
        detail:
          'Gunakan sub-tab Grup / Aksi Massal untuk mengunci Google Play Store dan menu Settings TV dengan PIN admin serta memindahkan jaringan Wi-Fi TV secara serentak.',
      },
      {
        heading: '4. Checkout Reset & Koneksi APK / ADB',
        detail:
          'Jalankan Checkout Reset untuk menghapus sesi akun streaming tamu yang check-out tanpa menghapus YouTube & Spotify. Unduh installer APK & skrip ADB di sub-tab Koneksi TV & APK.',
      },
    ],
  },
  fo: {
    key: 'fo',
    title: 'Manual Menu FO',
    subtitle: 'Isi Bahan Bakar (GPS + Struk Google Drive), Car Log, Offer Handle tim FO, Cetak Laporan, Pengaturan & Spreadsheet.',
    icon: ClipboardList,
    steps: [
      {
        heading: '1. Atur Kendaraan, BBM & Spreadsheet FO (Pengaturan)',
        detail:
          'Buka Pengaturan di menu FO untuk mendaftarkan jenis & harga BBM, kendaraan beserta KM awal, master data, Gateway WhatsApp, serta URL Google Apps Script Spreadsheet FO agar seluruh data FO otomatis tersimpan di Google Spreadsheet terpisah.',
      },
      {
        heading: '2. Isi Bahan Bakar + GPS & Struk Google Drive',
        detail:
          'Pilih kendaraan maka KM terakhir, jenis BBM, dan harga/liter terisi otomatis. Masukkan ODO saat ini & nominal beli agar liter terhitung otomatis, tarik koordinat GPS, lalu unggah foto struk ke Google Drive.',
      },
      {
        heading: '3. Car Log & Offer Handle Tim FO',
        detail:
          'Di Car Log, nama dan departemen staf terisi otomatis sesuai akun login—cukup pilih kendaraan, masukkan KM sekarang, dan status OUT/IN. Di Offer Handle, tim FO dapat mencatat permintaan tamu (suara/teks), klik Acknowledge (reset 02:00 WITA), lalu update Proses hingga Done bersama tim FO.',
      },
      {
        heading: '4. Cetak Laporan Periode & History FO',
        detail:
          'Buka tab Cetak Laporan di menu FO untuk memfilter BBM, Car Log, atau Offer Handle dari tanggal sekian ke tanggal sekian lalu mencetaknya. Seluruh aktivitas juga terekam di tab History dan tersinkron ke Spreadsheet FO.',
      },
    ],
  },
  workorder: {
    key: 'workorder',
    title: 'Manual Work Order',
    subtitle: 'Permintaan kerja antar departemen dengan kirim WhatsApp ke Admin Dept & cetak laporan periode.',
    icon: Wrench,
    steps: [
      {
        heading: '1. Buat Work Order & Pilih Departemen Tujuan',
        detail:
          'Pilih departemen tujuan, kategori, prioritas, serta kamar/area opsional, lalu ketik atau rekam suara detail pekerjaan. Identitas pembuat order terisi otomatis dari akun login.',
      },
      {
        heading: '2. Kirim WhatsApp ke Admin Departemen',
        detail:
          'Saat Work Order dikirim, pembuat order mendapat tombol WhatsApp 1-klik ke Admin Departemen terkait (atau dikirim otomatis oleh server jika Gateway WA aktif di Pengaturan FO).',
      },
      {
        heading: '3. Update Status Khusus Departemen Terkait',
        detail:
          'Hanya staf atau Admin Departemen dari departemen tujuan yang bisa mengubah status Pending, Diproses, hingga Selesai beserta catatan penyelesaian.',
      },
      {
        heading: '4. Cetak Laporan Work Order per Tanggal',
        detail:
          'Buka sub-tab Cetak Laporan untuk memilih rentang tanggal awal dan akhir lalu mencetak rekap Work Order.',
      },
    ],
  },
  meal: {
    key: 'meal',
    title: 'Manual Menu Meal (Absensi Makan & Kantin)',
    subtitle: 'Absensi QR otomatis (kamera depan/kode), monitor Ibu Kantin, feedback wajib, laporan & Spreadsheet Meal terpisah.',
    icon: Utensils,
    steps: [
      {
        heading: '1. Scan QR Code Absensi Makan (Otomatis Tercatat)',
        detail:
          'Karyawan wajib login terlebih dahulu sehingga Nama dan Departemen terisi otomatis. Arahkan kamera depan ke QR Code kantin (atau gunakan Input Kode) — begitu QR valid terbaca, absensi makan langsung tercatat sesuai jam & tanggal scan tanpa perlu konfirmasi ulang.',
      },
      {
        heading: '2. Feedback Kantin Wajib Saat Deploy Aktif',
        detail:
          'Saat HR mendeploy survei Feedback Kantin, karyawan tidak dapat melakukan scan absensi makan sebelum mengisi feedback terlebih dahulu. Setiap karyawan hanya dapat mengisi 1 kali per periode deploy feedback.',
      },
      {
        heading: '3. Monitor Ibu Kantin & Pengaturan HR + Spreadsheet Meal',
        detail:
          'Akun Ibu Kantin hanya melihat daftar staff yang sudah absen makan hari ini (urutan terbaru di atas lengkap dengan Jam Submit WITA). HR dapat mengatur section (Siang, Sore, Malam), memperbarui 1 QR Code aktif, edit/hapus data absensi dengan alasan wajib, serta menghubungkan Google Apps Script Spreadsheet Meal terpisah.',
      },
      {
        heading: '4. Laporan Tanggal/Staff, Grafik Feedback & History',
        detail:
          'Cetak laporan absensi makan per rentang tanggal atau per staff. Di laporan Feedback tersedia grafik per pertanyaan & sebaran bintang beserta skor keputusan: >= 80 Kantin Dipertahankan, 60–79 Kualitas Makanan Harus Ditingkatkan, < 60 Sebaiknya Kantin Diganti. Semua aktivitas tercatat di menu History.',
      },
    ],
    notes: [
      'Memperbarui QR Code di menu HR langsung menonaktifkan semua QR Code lama sehingga hanya 1 QR terbaru yang valid.',
    ],
  },
  remote: {
    key: 'remote',
    title: 'Manual Remote PC (IT Control)',
    subtitle: 'Kendali penuh mouse, klik kanan, drag, keyboard & shortcut Windows/Mac/Linux secara terenkripsi.',
    icon: ScreenShare,
    steps: [
      {
        heading: '1. Siapkan Agent Kendali OS di PC Tujuan',
        detail:
          'Agar sesi remote tidak hanya melihat layar (share screen) tetapi bisa menggerakkan kursor, klik kanan, mengetik ke semua aplikasi/CMD/Control Panel, unduh dan jalankan Aston-Remote-Control-Agent.bat (Windows) atau .mjs (Mac/Linux) sekali saja pada PC tujuan.',
      },
      {
        heading: '2. Hubungkan ke PC atau Pilih dari Daftar Kantor',
        detail:
          'Masukkan 9-digit ID Perangkat dan kata sandi dari Dashboard PC tujuan, atau pilih langsung perangkat yang sedang online dari sub-menu Daftar Kantor.',
      },
      {
        heading: '3. Kendali Mouse, Keyboard & Pintasan IT',
        detail:
          'Pastikan tombol Kendali Aktif (hijau) menyala dan indikator Kendali OS Aktif tampil. Klik di dalam layar video untuk langsung menggerakkan kursor, klik kanan, scroll, mengetik keyboard, atau gunakan bilah shortcut cepat (Start, Alt+Tab, Win+R, Task Mgr, Ctrl+C/V).',
      },
      {
        heading: '4. Kualitas Stream, Clipboard & File Terenkripsi',
        detail:
          'Atur preset HD / Normal / Hemat Data sesuai koneksi jaringan, kirim/salin clipboard ke PC tujuan, kunci input layar lokal jika diperlukan, atau kirim file melalui kanal AES-256-GCM.',
      },
    ],
    notes: [
      'Jika PC tujuan belum menjalankan Agent Kendali OS, panel sesi otomatis menampilkan status "Hanya Lihat" dan kursor virtual tetap terlihat tanpa menggerakkan OS.',
      'Agent lokal hanya mendengarkan koneksi loopback 127.0.0.1:47892 dan hanya meneruskan input setelah sesi WebRTC terotentikasi.',
    ],
  },
  mod: {
    key: 'mod',
    title: 'Manual Manager on Duty (MOD)',
    subtitle: 'Panduan lengkap inspeksi 18 section MOD, jadwal petugas harian, jam aktif checklist, verifikasi kamera live, dan ekspor laporan.',
    icon: ShieldCheck,
    steps: [
      {
        heading: '1. Pilih Tanggal, Filter Kategori & Sub-Section',
        detail:
          'Login terlebih dahulu lalu buka menu MOD. Jika Admin menetapkan petugas MOD pada tanggal tersebut, hanya petugas terjadwal yang dapat memproses checklist (user lain melihat pesan nama petugas terjadwal). Gunakan filter Semua, Belum Dikerjakan, Sudah Masuk Waktu, atau Done untuk mencari checklist dengan cepat.',
      },
      {
        heading: '2. Verifikasi 2 Tahap Otomatis (Tanpa Upload/Capture Manual)',
        detail:
          'Pastikan sub-section sedang berada dalam Jam Aktif (WITA) yang ditetapkan Admin. Klik Mulai Verifikasi: di sub-section pertama dalam satu Section, kamera depan memindai wajah secara otomatis (1x selfie per section). Berikutnya kamera belakang terbuka — cukup arahkan ke objek/kode/QR target hingga progres mencapai 100% secara otomatis tanpa tombol capture atau upload.',
      },
      {
        heading: '3. Isi Checklist, Remark & Lampiran Foto (Google Drive)',
        detail:
          'Setelah verifikasi berhasil, daftar pertanyaan inspeksi terbuka. Pilih Yes/No, isi Remark atau teks temuan, dan unggah foto lampiran (maks. 10 MB otomatis tersimpan di Google Drive). Klik Submit untuk mencatat jam selesai (WITA) ke kolom Time pada MOD Report.',
      },
      {
        heading: '4. Laporan Resmi, Jadwal H+1 (Section 18) & Pengaturan Admin',
        detail:
          'Buka tab MOD Report & PDF untuk melihat 1 laporan lengkap (termasuk Section 18 Handover yang dikerjakan H+1 setelah closing/occupancy fix) lalu ekspor PDF, Excel, GSheet, atau Print. Admin Pengaturan MOD dapat menetapkan jadwal petugas MOD harian, mengatur Hari Pelaksanaan (Hari H vs H+1) & Jam Aktif (WITA) tiap sub-section, mengedit Section/Sub-Section/Pertanyaan, mengatur target/QR acak, melihat History audit, dan menyinkronkan Google Spreadsheet MOD.',
      },
    ],
    notes: [
      'Selfie kamera depan cukup 1 kali per Section per hari per petugas, dan kamera belakang cukup diarahkan langsung ke area target (progress 0%–100% otomatis).',
      'Section 18 (Handover to next MOD) default aktif di hari H+1 (hari berikutnya setelah closing) dan tetap masuk ke dalam 1 laporan tanggal MOD hari sebelumnya.',
      'Jika suatu tanggal sudah dijadwalkan untuk Staff A, user lain berizin MOD tidak dapat memproses checklist pada tanggal tersebut.',
    ],
  },
  sales: {
    key: 'sales',
    title: 'Manual Sales Call (Kunjungan & Foto Geotag)',
    subtitle: 'Catat kunjungan sales dengan nama user otomatis, lokasi sales call, serta foto kamera ber-watermark GPS, nama lokasi & jam WITA.',
    icon: Briefcase,
    steps: [
      {
        heading: '1. Nama Sales Otomatis & Lokasi Sales Call',
        detail:
          'Buka menu Sales Call setelah login. Kolom Nama Sales otomatis terisi sesuai nama akun yang sedang login dan tidak dapat dipalsukan. Isi Lokasi Sales Call (misalnya nama instansi, kantor, atau perusahaan) serta PIC dan catatan kunjungan bila perlu.',
      },
      {
        heading: '2. Ambil Koordinat GPS & Nama Area',
        detail:
          'Ketuk tombol Perbarui GPS (atau otomatis saat kamera dibuka) untuk membaca koordinat lintang/bujur serta mendeteksi nama jalan/kecamatan/kota lokasi kunjungan secara otomatis.',
      },
      {
        heading: '3. Take Picture Wajib Selfie (Kamera Depan)',
        detail:
          'Ketuk Buka Kamera Selfie (Take Picture) untuk memotret wajib lewat kamera depan (upload foto dari folder/galeri dinonaktifkan). Sistem otomatis menanamkan watermark permanen pada foto berisi jam/tanggal WITA, nama sales, lokasi sales call yang diisi, nama area GPS, serta koordinat geotag.',
      },
      {
        heading: '4. Simpan Otomatis ke GSheet & Google Drive + Laporan',
        detail:
          'Ketuk Simpan Kunjungan Sales Call. Data otomatis masuk ke sheet SalesCalls pada Spreadsheet Dashboard dan fotonya otomatis diunggah ke folder Google Drive "Aston Inn Mataram - Sales Call Photos" (folder dibuat otomatis oleh script). User Sales dapat melihat riwayat kunjungannya sendiri, sedangkan Admin Sales dapat memantau seluruh tim serta mengekspor PDF, Excel, GSheet, atau Print.',
      },
    ],
    notes: [
      'Jika Anda mengedit teks Lokasi Sales Call atau memperbarui GPS sebelum disimpan, watermark pada foto otomatis diperbarui.',
    ],
  },
  users: {
    key: 'users',
    title: 'Manual Pengguna & Akses',
    subtitle: 'Kelola akun Google & karyawan beserta departemen, peran Admin Departemen, nomor WhatsApp, dan izin menu.',
    icon: Users,
    steps: [
      {
        heading: '1. Login Admin (Google) atau Karyawan (Username)',
        detail:
          'Admin masuk menggunakan akun Google terdaftar, sedangkan karyawan dapat masuk menggunakan username dan kata sandi pada modal Login.',
      },
      {
        heading: '2. Tambah Akun, Departemen & Nomor WhatsApp Wajib',
        detail:
          'Klik Tambah Akun, pilih mode Karyawan atau Admin (Google), isi nama, departemen, nomor WhatsApp (wajib untuk semua user), serta centang apakah menjadi Admin Departemen dan menu yang diizinkan.',
      },
      {
        heading: '3. Atur Admin Departemen & Akses Sub-Menu FO / Work Order / Meal',
        detail:
          'Pilih akses per sub-menu FO (BBM, Car Log, Offer Handle, Pengaturan), Work Order, dan Meal (Karyawan, Ibu Kantin, HR). Aktifkan Admin Dept pada perwakilan tiap departemen agar menerima notifikasi WhatsApp Work Order.',
      },
      {
        heading: '4. Nonaktifkan atau Hapus Akses',
        detail:
          'Klik tombol Aktif/Nonaktif untuk menangguhkan akses sementara tanpa menghapus data akun, atau tekan ikon tempat sampah untuk menghapus akun.',
      },
    ],
  },
};

const MANUALS_EN: Record<ManualFeatureKey, FeatureManualContent> = {
  dashboard: {
    key: 'dashboard',
    title: 'Dashboard Manual',
    subtitle: 'Hotel PMS latency monitor, 2-way voice translator, and screen-share host card.',
    icon: Languages,
    steps: [
      {
        heading: '1. Monitor Hotel PMS Server',
        detail:
          'The top banner tracks apse1.pms.sentec.io reachability automatically. Tap refresh anytime for an immediate latency check.',
      },
      {
        heading: '2. 2-Way Voice Translator (2s Pause)',
        detail:
          'Pick Language 1 and Language 2, then tap Start Speaking. After a 2-second silence pause, the reply is translated, spoken aloud, and listening switches automatically.',
      },
      {
        heading: '3. Screen Share Host & OS Control Agent',
        detail:
          'Every device opening Dashboard receives a 9-digit Device ID and passcode. To allow IT technicians to move the OS cursor and type into any desktop app, run the downloaded OS Control Agent (.bat / .mjs) from the host card below.',
      },
    ],
  },
  signage: {
    key: 'signage',
    title: 'Digital Signage Manual',
    subtitle: 'Manage lobby/restaurant TV screens and live photo/video promo playlists.',
    icon: Tv,
    steps: [
      {
        heading: '1. Register TV Screens',
        detail:
          'In Screens & TV Links, click Add Screen and configure Property, Location, Screen Name, orientation, and media fit mode.',
      },
      {
        heading: '2. Copy Direct TV Links (/tv/...)',
        detail:
          'Copy each screen URL to open login-free on any Smart TV browser, or click Preview TV to test locally.',
      },
      {
        heading: '3. Create Events & Upload Media',
        detail:
          'Switch to Events & Promos, click Create Event / Promo, upload images or videos (up to 150 MB), and adjust duration, transition, and schedule dates.',
      },
      {
        heading: '4. Assign Screens & Go Live',
        detail:
          'Check target screens and click Save & Go Live. Connected displays update automatically in real time.',
      },
    ],
  },
  'dashboard-tv': {
    key: 'dashboard-tv',
    title: 'TV Manual',
    subtitle: 'Monitor guest room Google TVs, pair new devices, enforce PIN locks, and run checkout resets.',
    icon: Monitor,
    steps: [
      {
        heading: '1. Add & Pair Real TVs',
        detail:
          'Click Add & Connect TV to generate a 6-digit Pairing Code. The Android TV APK Agent is pre-configured for https://aston-inn-mataram-dashboard.mataramit.workers.dev — just enter the pairing code (or open /tv?code=CODE).',
      },
      {
        heading: '2. Inspect & Edit Rooms',
        detail:
          'Click any device tile or table row to inspect RAM, storage, Wi-Fi signal, and update room number, name, or IP.',
      },
      {
        heading: '3. Lock Settings & Switch Wi-Fi',
        detail:
          'Use Screen Groups or bulk table actions to lock Play Store and Settings behind an admin PIN or push Wi-Fi SSID updates.',
      },
      {
        heading: '4. Checkout Reset & APK / ADB Tools',
        detail:
          'Trigger Checkout Reset to clear guest streaming logins while keeping YouTube and Spotify intact. Download APK and ADB scripts in TV Connect & APK.',
      },
    ],
  },
  fo: {
    key: 'fo',
    title: 'FO Operations Manual',
    subtitle: 'Fuel refills (GPS + Drive receipt), Car Log, FO-team Offer Handle, Printable Reports & Spreadsheet Sync.',
    icon: ClipboardList,
    steps: [
      {
        heading: '1. Configure Vehicles, Fuel Prices & FO Spreadsheet',
        detail:
          'Open FO Settings first to configure fuel types and IDR/liter prices, fleet vehicles with initial odometer KM, master lists, WhatsApp Gateway, and a dedicated FO Google Apps Script Web App URL for separate Spreadsheet storage.',
      },
      {
        heading: '2. Fuel Refill with Geotagging & Google Drive',
        detail:
          'Select a vehicle to auto-load last KM, fuel type, and price/liter. Enter current odometer and total IDR amount for automatic liter calculation, capture GPS location, and upload the receipt photo to Google Drive.',
      },
      {
        heading: '3. Car Log & FO-Team Offer Handle',
        detail:
          'Car Log auto-fills your name and department—just pick the vehicle, enter current KM, and choose OUT or IN. Offer Handle lets FO staff record guest requests (voice or text), Acknowledge daily after 02:00 AM WITA, and advance status together to Done.',
      },
      {
        heading: '4. Printable Date-Range Reports & Audit History',
        detail:
          'Open Print Report inside FO to filter Fuel, Car Log, or Offer Handle by start/end date and print cleanly. Every action is logged in History and synced to the FO Spreadsheet.',
      },
    ],
  },
  workorder: {
    key: 'workorder',
    title: 'Work Order Manual',
    subtitle: 'Cross-department work orders with creator WhatsApp alerts and department-locked status updates.',
    icon: Wrench,
    steps: [
      {
        heading: '1. Create Work Order & Pick Target Department',
        detail:
          'Select the target department, category, priority, optional room/area, and enter or voice-record the work detail. Your creator name, department, and WhatsApp number are attached automatically.',
      },
      {
        heading: '2. Send WhatsApp to Target Department Admin',
        detail:
          'After submitting, the creator gets 1-tap WhatsApp buttons addressed to the target Department Admins (or automatic server delivery when WA Gateway is enabled in FO Settings).',
      },
      {
        heading: '3. Department-Scoped Status Updates',
        detail:
          'Only staff or admins belonging to the target department can advance status from Pending to In Progress and Done with optional completion notes.',
      },
      {
        heading: '4. Print Date-Range Work Order Reports',
        detail:
          'Switch to the Print Report sub-tab to pick a start and end date and print the Work Order summary.',
      },
    ],
  },
  meal: {
    key: 'meal',
    title: 'Meal Attendance & Canteen Manual',
    subtitle: 'Instant QR check-in (front camera/code), live Canteen monitor, mandatory feedback, reports & Meal Spreadsheet sync.',
    icon: Utensils,
    steps: [
      {
        heading: '1. Instant QR Code Check-In (No Extra Confirm)',
        detail:
          'Employees must sign in first so Name and Department fill automatically. Scan the canteen QR Code using the front camera (or enter the code manually)—as soon as a valid QR is recognized, meal attendance records immediately with server date & time.',
      },
      {
        heading: '2. Mandatory Feedback Gate When Deployed',
        detail:
          'Whenever HR deploys a Canteen Feedback campaign, employees must submit their feedback before QR meal scanning is unlocked. Each user can submit once per deployed campaign.',
      },
      {
        heading: '3. Canteen Monitor, HR Controls & Meal Spreadsheet',
        detail:
          'Ibu Kantin accounts see today’s check-ins sorted newest-first with exact submission time. HR manages meal sections, regenerates the single valid QR code, edits/deletes records with a mandatory reason, and connects a dedicated Meal Google Apps Script Spreadsheet.',
      },
      {
        heading: '4. Date/Staff Reports, Feedback Charts & Decision Rubric',
        detail:
          'Print attendance reports by date range or by individual staff. Feedback reports include charts and a 0–100 decision score: >= 80 Retain Canteen, 60–79 Improve Food Quality, < 60 Replace Canteen. All events are logged in History.',
      },
    ],
  },
  remote: {
    key: 'remote',
    title: 'Remote PC Control Manual',
    subtitle: 'Full OS-level mouse, right-click, drag, keyboard & IT shortcuts over encrypted WebRTC.',
    icon: ScreenShare,
    steps: [
      {
        heading: '1. Run the OS Control Agent on Target PC',
        detail:
          'To go beyond view-only screen sharing and actually move the mouse, right-click, and type into Windows/macOS/Linux apps, run Aston-Remote-Control-Agent.bat (Windows) or .mjs (Mac/Linux) once on the target PC.',
      },
      {
        heading: '2. Connect by 9-Digit ID or Office Directory',
        detail:
          'Enter the 9-digit Device ID and passcode shown on the target Dashboard, or select an online unit directly from Office Directory.',
      },
      {
        heading: '3. Mouse, Keyboard & IT Quick Shortcuts',
        detail:
          'Keep Control On enabled and verify OS Control Active is green. Click inside the remote desktop viewport to control cursor, right-click, scroll, type, or trigger Start / Alt+Tab / Win+R / Task Mgr / Ctrl+C / Ctrl+V.',
      },
      {
        heading: '4. Stream Quality, Clipboard & Encrypted Files',
        detail:
          'Switch between HD / Balanced / Data Saver profiles, sync clipboard text, lock local input if needed, or send files over AES-256-GCM.',
      },
    ],
    notes: [
      'Without the local OS Agent running on the target PC, the session stays in View-Only mode with a virtual laser pointer.',
    ],
  },
  mod: {
    key: 'mod',
    title: 'Manager on Duty (MOD) Manual',
    subtitle: 'Complete guide to 18 MOD sections, daily MOD roster, active checklist hours, continuous live camera verification, and reports.',
    icon: ShieldCheck,
    steps: [
      {
        heading: '1. Pick Date, Filter Categories & Sub-Section',
        detail:
          'Sign in and open MOD. If an Admin has assigned a MOD officer for that date, only the assigned user can execute the checklist (other MOD users see who is scheduled). Use Semua, Belum Dikerjakan (Pending), Sudah Masuk Waktu (Active Now), or Done filters to browse items quickly.',
      },
      {
        heading: '2. Hands-Free 2-Stage Camera Verification',
        detail:
          'Ensure the sub-section is within its configured WITA Active Hours, then tap Start Verification. On the first sub-section of a Section, the front camera verifies your face automatically once. Next, point the rear camera steadily at the target area, code, or QR until progress reaches 100% automatically—no manual capture or upload needed.',
      },
      {
        heading: '3. Fill Checklist, Remarks & Photo Attachments',
        detail:
          'Once verified, complete Yes/No questions, remarks, text inputs, and photo uploads (up to 10 MB saved to Google Drive), then submit to record the live WITA completion timestamp.',
      },
      {
        heading: '4. Official Report, H+1 Handover & Admin Settings',
        detail:
          'Open MOD Report & PDF to view the unified 1-date report (including Section 18 Handover completed H+1 after closing/night audit) and export via PDF, Excel, GSheet, or Print. MOD Settings Admins can assign who is MOD per date, set Day Offset (Same Day vs Next Day H+1) and Active Hours (WITA) per sub-section, customize Sections/Sub-Sections/Questions, configure targets/QRs, inspect History, and sync the dedicated MOD Spreadsheet.',
      },
    ],
    notes: [
      'Only 1 front-camera selfie is needed per Section per day; rear-camera verification completes automatically as you point at the target.',
      'Section 18 (Handover to next MOD) defaults to H+1 (Next Day after closing) while still saving into the same single MOD report.',
    ],
  },
  sales: {
    key: 'sales',
    title: 'Sales Call Manual (Field Visit & Geotagged Photo)',
    subtitle: 'Log sales calls with auto-filled user name, client location input, and camera photos watermarked with GPS, place name & WITA timestamp.',
    icon: Briefcase,
    steps: [
      {
        heading: '1. Auto-Filled Sales Rep & Visit Location',
        detail:
          'Open Sales Call while signed in. Your Sales Name fills automatically from your logged-in profile. Enter the Sales Call Location (company, office, or client site) plus optional PIC contact and notes.',
      },
      {
        heading: '2. Capture GPS Geotag & Resolved Area Name',
        detail:
          'Tap Refresh GPS (also fetched automatically when taking a picture) to read your coordinates and resolve the street/district/city location name.',
      },
      {
        heading: '3. Mandatory Front-Camera Selfie with Watermark',
        detail:
          'Tap Open Selfie Camera (Take Picture) to capture directly with the front camera (folder/gallery upload is disabled). The app burns a clear watermark directly onto the photo displaying the WITA date & time, sales rep name, entered Sales Call location, resolved GPS area name, and exact geotag coordinates.',
      },
      {
        heading: '4. Auto-Sync to Dashboard GSheet & Google Drive + Reports',
        detail:
          'Tap Save Sales Call. Records sync automatically to the SalesCalls tab in the Dashboard Google Spreadsheet and photos upload automatically into the "Aston Inn Mataram - Sales Call Photos" Google Drive folder (auto-created by the script). Sales reps can view their own history, while Sales Admins can monitor all team calls and export PDF, Excel, GSheet, or Print reports.',
      },
    ],
    notes: [
      'Editing the Sales Call Location or refreshing GPS before saving automatically updates the photo watermark.',
    ],
  },
  users: {
    key: 'users',
    title: 'Users & Access Manual',
    subtitle: 'Control Google admins, staff accounts, departments, WhatsApp numbers, and department admin roles.',
    icon: Users,
    steps: [
      {
        heading: '1. Google Admin or Staff Login',
        detail:
          'Admins sign in with their registered Google account, while employees sign in with username and password.',
      },
      {
        heading: '2. Register Account, Department & WhatsApp Number',
        detail:
          'Click Add Account, pick Staff or Google Admin, enter name, department, required WhatsApp number, Department Admin role if applicable, and allowed menus.',
      },
      {
        heading: '3. Assign Department Admins & Granular Menu Access',
        detail:
          'Grant individual FO sub-menus (Fuel, Car Log, Offer Handle, Settings), Work Order, and Meal roles (Employee, Ibu Kantin, HR). Mark Department Admin per department so they receive Work Order WhatsApp alerts.',
      },
      {
        heading: '4. Suspend or Remove Access',
        detail:
          'Toggle Active/Inactive to temporarily suspend access without deleting the record, or use the trash icon to remove it.',
      },
    ],
  },
};

export function getFeatureManual(
  feature: ManualFeatureKey,
  locale: SupportedLocale = 'id'
): FeatureManualContent {
  return locale === 'id' ? MANUALS_ID[feature] : MANUALS_EN[feature];
}
