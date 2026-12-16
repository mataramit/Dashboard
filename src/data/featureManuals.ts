import {
  Briefcase,
  ClipboardList,
  Gauge,
  Languages,
  Monitor,
  ScreenShare,
  ServerCog,
  ShieldCheck,
  Tv,
  Users,
  Utensils,
  Wifi,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { SupportedLocale } from '../types/fleet';

export type ManualFeatureKey =
  | 'dashboard'
  | 'it'
  | 'it-speedtest'
  | 'it-wifi'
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
        heading: '3. Converter File ke PDF Offline',
        detail:
          'Gunakan menu File ke PDF untuk menggabungkan gambar, Excel/CSV, atau DOCX menjadi 1 dokumen PDF langsung di perangkat.',
      },
      {
        heading: '4. Host Remote PC',
        detail:
          'Buka tab Remote PC untuk melihat 9-digit ID Perangkat dan kata sandi sementara, atau mengunduh Agent Kendali OS agar PC bisa dikendalikan oleh tim IT.',
      },
    ],
    notes: [
      'Menu Speedtest dan WiFi Signal kini berada di dalam menu IT dengan izin akses terpisah.',
      'Untuk memasang ke layar utama HP, gunakan tombol Pasang / Install App atau menu bagikan pada browser.',
    ],
  },
  it: {
    key: 'it',
    title: 'Manual Menu IT',
    subtitle: 'Pusat perangkat kerja IT: Signage, Google TV, Speedtest, WiFi Signal, Remote PC, dan Pengguna.',
    icon: ServerCog,
    steps: [
      {
        heading: '1. Hak Akses Khusus per Sub-Menu IT',
        detail:
          'Setiap sub-menu di dalam IT (Signage, TV, Speedtest, WiFi Signal, Remote PC, dan Pengguna) memiliki izin masing-masing yang dapat diatur di menu Pengguna.',
      },
      {
        heading: '2. Signage & Manajemen Google TV',
        detail:
          'Kelola layar Digital Signage lobi/restoran beserta jadwal event dan pantau atau reset unit Google TV kamar secara terpusat.',
      },
      {
        heading: '3. Diagnostik Jaringan (Speedtest & WiFi Signal)',
        detail:
          'Uji kecepatan internet menuju Singapore atau server terdekat melalui Speedtest, serta ukur RSSI dBm dan kepadatan channel Wi-Fi melalui WiFi Signal.',
      },
      {
        heading: '4. Kendali Jarak Jauh & Manajemen Akun',
        detail:
          'Gunakan Remote PC untuk membantu staf kantor dari jarak jauh dan Pengguna untuk mengatur departemen serta izin akses menu.',
      },
    ],
  },
  'it-speedtest': {
    key: 'it-speedtest',
    title: 'Manual Speedtest (Menu IT)',
    subtitle: 'Uji kecepatan Ping, Jitter, Download, dan Upload secara real-time tanpa menyimpan riwayat.',
    icon: Gauge,
    steps: [
      {
        heading: '1. Server Default & Rekomendasi Singapore',
        detail:
          'Saat dibuka, sistem otomatis mencari server terdekat dengan latensi terendah. Server Singapore ditandai sebagai Rekomendasi untuk benchmark koneksi internasional hotel.',
      },
      {
        heading: '2. Pilih Server Manual Jika Diperlukan',
        detail:
          'Ketuk tombol ganti server untuk memilih endpoint pengujian lain sesuai kebutuhan pengecekan ISP atau rute trafik.',
      },
      {
        heading: '3. Mulai Pengujian Langsung',
        detail:
          'Tekan Mulai Test untuk menjalankan pengukuran Ping, Jitter, Download, dan Upload secara berurutan dengan jarum meteran langsung.',
      },
    ],
    notes: [
      'Sesuai kebutuhan operasional, hasil Speedtest hanya tampil di layar saat pengukuran dan tidak disimpan ke database maupun riwayat.',
    ],
  },
  'it-wifi': {
    key: 'it-wifi',
    title: 'Manual WiFi Signal Analyzer',
    subtitle: 'Pembacaan RSSI dBm, SSID, Link Speed & Channel asli lewat APK Android Aston Mataram, dengan mode estimasi otomatis di browser.',
    icon: Wifi,
    steps: [
      {
        heading: '1. Mode Chip HP Asli (Via APK Android)',
        detail:
          'Buka dashboard lewat APK Aston Mataram (project tersedia di folder android-wifi-app / GitHub Actions). Izinkan akses Lokasi & pastikan GPS aktif agar chip Wi-Fi HP terbaca langsung: RSSI dBm presisi, SSID, BSSID/MAC, Link Speed Mbps, Frekuensi, dan Channel.',
      },
      {
        heading: '2. Tab Meter, Channel, Grafik & List AP Sekitar',
        detail:
          'Pada mode APK, tab Channel menampilkan spektrum 2.4 GHz & 5 GHz untuk mengecek bentrok channel, tab Grafik memantau perubahan dBm real-time, dan tab List menampilkan daftar seluruh Wi-Fi di sekitar beserta kekuatannya.',
      },
      {
        heading: '3. Mode Browser Biasa (Tanpa APK)',
        detail:
          'Jika dibuka dari Chrome/Safari biasa tanpa APK, sistem otomatis berjalan dalam mode estimasi dari kalibrasi baseline server karena browser memblokir akses langsung ke chip Wi-Fi HP.',
      },
    ],
    notes: [
      'Gunakan workflow GitHub Actions "Build Android WiFi APK" atau Android Studio pada folder android-wifi-app untuk menghasilkan file .apk siap pasang.',
    ],
  },
  signage: {
    key: 'signage',
    title: 'Manual Digital Signage',
    subtitle: 'Kelola layar TV lobi/restoran beserta jadwal tanggal, jam tayang harian, dan slide foto/video live.',
    icon: Tv,
    steps: [
      {
        heading: '1. Daftarkan Screen & Salin Link TV (/tv/...)',
        detail:
          'Pada tab Screen & Link TV, klik Tambah Screen lalu atur Lokasi, Nama Screen, orientasi, dan mode skala. Salin Link TV untuk dibuka di browser Smart TV tanpa login, atau pakai Pratinjau TV.',
      },
      {
        heading: '2. Buat Event & Upload Foto/Video ke Drive',
        detail:
          'Di tab Event & Promo, unggah foto (JPG, PNG, WEBP, GIF), video (MP4 H.264 / MOV / WEBM), atau kombinasi keduanya. Slide berputar otomatis dan mengulang dari awal tanpa henti (loop).',
      },
      {
        heading: '3. Jadwal Tanggal & Jam Tayang Harian (WITA)',
        detail:
          'Isi Tgl Mulai/Selesai dan Jam Mulai/Selesai (opsional). Contoh: Event A tgl 1–10 jam 08:00–14:00, lalu Event B tgl 5–10 jam 14:00–22:00 di TV yang sama; pada pukul 14:00 tampilan otomatis berganti ke Event B.',
      },
      {
        heading: '4. Jam Bertemu / Overlap Slide Bergantian',
        detail:
          'Jika dua event punya jam yang bertemu (contoh: Event A 08:00–16:00 dan Event B 14:00–23:59 pada TV yang sama), maka selama pukul 14:00–16:00 slide Event A dan Event B otomatis tampil bergantian.',
      },
    ],
    notes: [
      'Kosongkan kolom tanggal atau jam jika event ingin tayang terus 24 jam tanpa batas.',
      'Untuk video di browser Smart TV, disarankan format MP4 codec H.264 agar tidak layar hitam.',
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
    subtitle: 'Isi Bahan Bakar, Car Log, Car Checklist (28 Item), Offer Handle tim FO, Cetak Laporan & Spreadsheet.',
    icon: ClipboardList,
    steps: [
      {
        heading: '1. Atur Kendaraan, Plat & Spreadsheet FO (Pengaturan)',
        detail:
          'Buka Pengaturan di menu FO untuk mendaftarkan jenis & harga BBM, kendaraan beserta Plat Number & KM awal, master data, Gateway WhatsApp, serta URL Google Apps Script Spreadsheet FO agar seluruh data FO termasuk Car Checklist tersimpan di Google Spreadsheet terpisah.',
      },
      {
        heading: '2. Isi Bahan Bakar + GPS & Struk Google Drive',
        detail:
          'Pilih kendaraan maka KM terakhir, jenis BBM, dan harga/liter terisi otomatis. Masukkan ODO saat ini & nominal beli agar liter terhitung otomatis, tarik koordinat GPS, lalu unggah foto struk ke Google Drive.',
      },
      {
        heading: '3. Car Log & Car Checklist',
        detail:
          'Car Log mencatat status OUT/IN dan KM otomatis. Pada tab Car Checklist, pilih Plat Number dari setup IT (Car Type, Last/Next Service otomatis terisi), pilih Time Check & Fuel Meter, lalu tekan Set Semua Good dan cukup ubah item yang Poor atau Add sebelum menyimpan.',
      },
      {
        heading: '4. Offer Handle, Form Resmi Car Checklist & History FO',
        detail:
          'Tim FO mengelola Offer Handle (reset Acknowledge 02:00 WITA). Pada Cetak Laporan Car Checklist tersedia formulir resmi M/A/N lengkap dengan diagram Walk Around Check mobil untuk PDF & Print, serta ekspor CSV/Excel 40 kolom + Rekap Tanggal per Plat.',
      },
    ],
  },
  workorder: {
    key: 'workorder',
    title: 'Manual WO (Work Order)',
    subtitle: 'Permintaan kerja antar departemen dengan kirim WhatsApp ke Admin Dept & cetak laporan periode.',
    icon: Wrench,
    steps: [
      {
        heading: '1. Buat WO & Pilih Departemen Tujuan',
        detail:
          'Pilih departemen tujuan, kategori, prioritas, serta kamar/area opsional, lalu ketik atau rekam suara detail pekerjaan. Identitas pembuat order terisi otomatis dari akun login.',
      },
      {
        heading: '2. Kirim WhatsApp ke Admin Departemen',
        detail:
          'Saat WO dikirim, pembuat order mendapat tombol WhatsApp 1-klik ke Admin Departemen terkait (atau dikirim otomatis oleh server jika Gateway WA aktif di Pengaturan FO).',
      },
      {
        heading: '3. Update Status Khusus Departemen Terkait',
        detail:
          'Hanya staf atau Admin Departemen dari departemen tujuan yang bisa mengubah status Pending, Diproses, hingga Selesai beserta catatan penyelesaian.',
      },
      {
        heading: '4. Cetak Laporan WO per Tanggal',
        detail:
          'Buka sub-tab Cetak Laporan untuk memilih rentang tanggal awal dan akhir lalu mencetak rekap WO.',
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
    title: 'Manual Sales · Sales Call (Kunjungan & Foto Geotag)',
    subtitle: 'Akses sub-menu Sales Call di dalam menu Sales untuk mencatat kunjungan, lokasi, serta foto kamera ber-watermark GPS & jam WITA.',
    icon: Briefcase,
    steps: [
      {
        heading: '1. Buka Menu Sales > Sales Call',
        detail:
          'Buka menu Sales lalu pilih sub-menu Sales Call setelah login. Kolom Nama Sales otomatis terisi sesuai nama akun yang sedang login dan tidak dapat dipalsukan. Isi Lokasi Sales Call (misalnya nama instansi, kantor, atau perusahaan) serta PIC dan catatan kunjungan bila perlu.',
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
    subtitle: 'Kelola akun pengguna, username & kata sandi, departemen, peran Admin Departemen, nomor WhatsApp, dan izin menu.',
    icon: Users,
    steps: [
      {
        heading: '1. Login Menggunakan Username & Kata Sandi',
        detail:
          'Seluruh pengguna termasuk Admin Utama dan karyawan masuk melalui jendela Login menggunakan username dan kata sandi masing-masing.',
      },
      {
        heading: '2. Tambah Akun, Departemen & Nomor WhatsApp Wajib',
        detail:
          'Klik Tambah Akun, isi username, kata sandi awal, nama lengkap, departemen, nomor WhatsApp (wajib untuk semua user), serta centang Admin Departemen dan menu yang diizinkan.',
      },
      {
        heading: '3. Atur Admin Departemen & Akses Sub-Menu FO / Work Order / Meal',
        detail:
          'Pilih akses per sub-menu FO (BBM, Car Log, Offer Handle, Pengaturan), Work Order, dan Meal (Karyawan, Ibu Kantin, HR). Aktifkan Admin Dept pada perwakilan tiap departemen agar menerima notifikasi WhatsApp Work Order.',
      },
      {
        heading: '4. Edit Akun, Reset Kata Sandi atau Hapus Akses',
        detail:
          'Klik tombol Edit di samping nama pengguna untuk melihat atau mengubah hak akses menu, mengatur kata sandi baru, menonaktifkan akun sementara, atau menghapus akun.',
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
        heading: '3. Offline File to PDF Converter',
        detail:
          'Use File to PDF to merge images, Excel/CSV, or DOCX into one PDF directly inside your browser.',
      },
      {
        heading: '4. Remote PC Host Card',
        detail:
          'Open the Remote PC tab to view your 9-digit Device ID and temporary passcode or download the OS Control Agent for IT support.',
      },
    ],
    notes: [
      'Speedtest and WiFi Signal live inside the IT menu with separate per-tool access permissions.',
    ],
  },
  it: {
    key: 'it',
    title: 'IT Menu Manual',
    subtitle: 'Centralized IT tools: Signage, Google TV, Speedtest, WiFi Signal, Remote PC, and User permissions.',
    icon: ServerCog,
    steps: [
      {
        heading: '1. Granular Per-Tool Permissions',
        detail:
          'Each sub-menu inside IT (Signage, TV, Speedtest, WiFi Signal, Remote PC, and Users) can be granted individually in the Users menu.',
      },
      {
        heading: '2. Signage & Google TV Fleet',
        detail:
          'Manage lobby/restaurant Digital Signage slides and schedules or inspect and reset guest room Google TVs.',
      },
      {
        heading: '3. Network Diagnostics (Speedtest & WiFi Signal)',
        detail:
          'Benchmark internet throughput toward Singapore or the nearest server with Speedtest, and inspect RSSI dBm and channel congestion with WiFi Signal.',
      },
      {
        heading: '4. Remote Support & Account Control',
        detail:
          'Assist staff devices through Remote PC and manage departmental user roles in Users.',
      },
    ],
  },
  'it-speedtest': {
    key: 'it-speedtest',
    title: 'Speedtest Manual (IT Menu)',
    subtitle: 'Measure live Ping, Jitter, Download, and Upload speeds without saving history.',
    icon: Gauge,
    steps: [
      {
        heading: '1. Nearest Default & Singapore Recommended',
        detail:
          'On open, the test automatically picks the lowest-latency nearby server while marking Singapore as Recommended for international route checks.',
      },
      {
        heading: '2. Switch Servers Manually',
        detail:
          'Pick any listed server anytime to compare ISP routes or target endpoints.',
      },
      {
        heading: '3. Run Live Throughput Test',
        detail:
          'Tap Start Test to run real-time Ping, Jitter, Download, and Upload measurements on the live gauge.',
      },
    ],
    notes: [
      'Results are shown live only and are never saved to any database or history list.',
    ],
  },
  'it-wifi': {
    key: 'it-wifi',
    title: 'WiFi Signal Analyzer Manual',
    subtitle: 'Reads real phone RSSI dBm, SSID, Link Speed & Channel via the Aston Mataram Android APK, with automatic browser fallback.',
    icon: Wifi,
    steps: [
      {
        heading: '1. Real Phone Hardware Mode (Android APK)',
        detail:
          'Open the dashboard using the Aston Mataram Android APK (project in android-wifi-app / GitHub Actions). Grant Location permission and turn GPS on to read native Wi-Fi chip RSSI dBm, SSID, BSSID/MAC, Link Speed Mbps, Frequency, and Channel.',
      },
      {
        heading: '2. Meter, Channel Spectrum, Graph & Nearby AP List',
        detail:
          'In APK mode, the Channel tab plots 2.4 GHz & 5 GHz channel overlap, Graph records live RSSI changes, and List displays all nearby Wi-Fi networks sorted by signal strength.',
      },
      {
        heading: '3. Standard Browser Fallback',
        detail:
          'When opened in Chrome or Safari without the APK, the panel runs an automatic server-baseline latency estimate because web browsers block direct hardware Wi-Fi access.',
      },
    ],
    notes: [
      'Run the "Build Android WiFi APK" GitHub Actions workflow or open android-wifi-app in Android Studio to compile the .apk file.',
    ],
  },
  signage: {
    key: 'signage',
    title: 'Digital Signage Manual',
    subtitle: 'Manage lobby/restaurant TV screens, date/hour schedules, and looping photo/video playlists.',
    icon: Tv,
    steps: [
      {
        heading: '1. Register TV Screens & Links (/tv/...)',
        detail:
          'In Screens & TV Links, add each display with Location, Screen Name, orientation, and fit mode. Copy its login-free /tv/ URL to open on any Smart TV browser.',
      },
      {
        heading: '2. Upload Mixed Photo & Video Slides',
        detail:
          'In Events & Promos, upload photos, videos (MP4 H.264 recommended), or mixed slides to Google Drive. Active slides loop continuously from end back to start.',
      },
      {
        heading: '3. Date & Daily Time-of-Day Scheduling (WITA)',
        detail:
          'Set optional Start/End Dates and Start/End Times. For example, Event A on days 1–10 at 08:00–14:00 and Event B on days 5–10 at 14:00–22:00 switch automatically at 14:00.',
      },
      {
        heading: '4. Overlapping Windows Alternate Slides',
        detail:
          'If two active events overlap (e.g., Event A 08:00–16:00 and Event B 14:00–23:59 on the same TV), their slides automatically alternate from 14:00 to 16:00.',
      },
    ],
    notes: [
      'Leave dates or hours empty to keep an event active 24/7 with no expiration.',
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
    subtitle: 'Fuel refills, Car Log, 28-item Car Checklist, FO-team Offer Handle, Printable Reports & Spreadsheet Sync.',
    icon: ClipboardList,
    steps: [
      {
        heading: '1. Configure Vehicles, Plate Numbers & FO Spreadsheet',
        detail:
          'Open FO Settings first to configure fuel types, fleet vehicles with Plat Numbers and initial odometer KM, master lists, WhatsApp Gateway, and a dedicated FO Google Apps Script Web App URL.',
      },
      {
        heading: '2. Fuel Refill with Geotagging & Google Drive',
        detail:
          'Select a vehicle to auto-load last KM, fuel type, and price/liter. Enter current odometer and total IDR amount for automatic liter calculation, capture GPS location, and upload the receipt photo to Google Drive.',
      },
      {
        heading: '3. Car Log & Fast 28-Item Car Checklist',
        detail:
          'Car Log records OUT/IN movements automatically. In Car Checklist, select any IT-configured Plat Number (auto-filling Car Type & service KM), pick Time Check & Fuel Meter, tap Set All Good, and only toggle Poor or Add items before saving.',
      },
      {
        heading: '4. Offer Handle, Official Car Checklist Form & Reports',
        detail:
          'Manage FO Offer Handles (daily 02:00 AM WITA Acknowledge reset) and export Car Checklist reports as the official M/A/N form with the Walk Around Check car diagram via PDF & Print, or 40-column Excel/CSV/Google Sheet.',
      },
    ],
  },
  workorder: {
    key: 'workorder',
    title: 'WO (Work Order) Manual',
    subtitle: 'Cross-department work orders with creator WhatsApp alerts and department-locked status updates.',
    icon: Wrench,
    steps: [
      {
        heading: '1. Create WO & Pick Target Department',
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
        heading: '4. Print Date-Range WO Reports',
        detail:
          'Switch to the Print Report sub-tab to pick a start and end date and print the WO summary.',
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
    title: 'Sales · Sales Call Manual (Field Visit & Geotagged Photo)',
    subtitle: 'Open Sales Call inside the Sales menu to log visits with auto-filled user name, client location, and watermarked camera photos.',
    icon: Briefcase,
    steps: [
      {
        heading: '1. Open Menu Sales > Sales Call',
        detail:
          'Open the Sales menu and select the Sales Call sub-menu while signed in. Your Sales Name fills automatically from your logged-in profile. Enter the Sales Call Location (company, office, or client site) plus optional PIC contact and notes.',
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
    subtitle: 'Control user accounts, username & password credentials, departments, WhatsApp numbers, and department admin roles.',
    icon: Users,
    steps: [
      {
        heading: '1. Username & Password Sign-In',
        detail:
          'All users including the Main Admin and staff sign in through the Login modal using their username and password.',
      },
      {
        heading: '2. Register Account, Department & WhatsApp Number',
        detail:
          'Click Add Account, enter username, initial password, full name, department, required WhatsApp number, Department Admin role if applicable, and allowed menus.',
      },
      {
        heading: '3. Assign Department Admins & Granular Menu Access',
        detail:
          'Grant individual FO sub-menus (Fuel, Car Log, Offer Handle, Settings), Work Order, and Meal roles (Employee, Ibu Kantin, HR). Mark Department Admin per department so they receive Work Order WhatsApp alerts.',
      },
      {
        heading: '4. Edit Access, Reset Password or Remove Account',
        detail:
          'Click Edit next to any user to view or change menu permissions, set a new password, suspend access, or remove the account.',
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
