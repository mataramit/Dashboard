import {
  ClipboardList,
  Languages,
  Monitor,
  ScreenShare,
  Tv,
  Users,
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
          'Klik Tambah & Connect TV untuk mendaftarkan unit kamar dan memperoleh 6-digit Pairing Code. Masukkan URL server & kode pada aplikasi APK Agent TV atau buka /tv?code=KODE.',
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
    subtitle: 'Isi Bahan Bakar (GPS + Struk Google Drive), Car Log, Offer Handle tim FO, Cetak Laporan & Pengaturan.',
    icon: ClipboardList,
    steps: [
      {
        heading: '1. Atur Kendaraan, BBM & Master Data (Pengaturan)',
        detail:
          'Buka Pengaturan di menu FO untuk mendaftarkan jenis & harga bahan bakar per liter, unit kendaraan beserta KM awal, kategori, departemen, prioritas, serta konfigurasi Gateway WhatsApp untuk Work Order.',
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
          'Buka tab Cetak Laporan di menu FO untuk memfilter BBM, Car Log, atau Offer Handle dari tanggal sekian ke tanggal sekian lalu mencetaknya. Seluruh aktivitas juga terekam di tab History.',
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
        heading: '3. Atur Admin Departemen & Akses Sub-Menu FO / Work Order',
        detail:
          'Pilih akses per sub-menu FO (BBM, Car Log, Offer Handle, Pengaturan) dan menu Work Order. Aktifkan Admin Dept pada perwakilan tiap departemen agar nomor WhatsApp mereka menerima notifikasi saat Work Order dikirim ke departemen tersebut.',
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
          'Click Add & Connect TV to generate a 6-digit Pairing Code, then enter it inside the TV APK Agent or open /tv?code=CODE.',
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
    subtitle: 'Fuel refills (GPS + Drive receipt), Car Log, FO-team Offer Handle, Printable Reports & Settings.',
    icon: ClipboardList,
    steps: [
      {
        heading: '1. Configure Vehicles, Fuel Prices & WA Gateway',
        detail:
          'Open FO Settings first to configure fuel types and IDR/liter prices, fleet vehicles with initial odometer KM, master lists, and optional WhatsApp Gateway credentials for Work Order alerts.',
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
          'Open Print Report inside FO to filter Fuel, Car Log, or Offer Handle by start/end date and print cleanly. Every action is also logged in History.',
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
          'Grant individual FO sub-menus (Fuel, Car Log, Offer Handle, Settings) plus Work Order access. Mark Department Admin on representatives per department so they receive Work Order WhatsApp alerts.',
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
