import {
  Languages,
  Monitor,
  ScreenShare,
  Tv,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { SupportedLocale } from '../types/fleet';

export type ManualFeatureKey =
  | 'dashboard'
  | 'signage'
  | 'dashboard-tv'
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
    subtitle: 'Status PMS hotel, penerjemah suara 2 detik, dan host berbagi layar.',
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
        heading: '3. Mode Sekali Bicara, Ganti Arah & Ketik',
        detail:
          'Gunakan Sekali Bicara untuk satu kalimat saja, tekan tombol Ganti ke Bahasa di atas kotak suara untuk memindah giliran manual, atau ketuk Ketik untuk memasukkan teks.',
      },
      {
        heading: '4. Host Berbagi Layar & Agent Kendali OS',
        detail:
          'Setiap perangkat di Dashboard mendapat 9-digit ID Perangkat & sandi. Agar tim IT bisa menggerakkan mouse dan mengetik langsung di sistem Windows/Mac/Linux perangkat ini, jalankan Agent Kendali OS (.bat / .mjs) yang bisa diunduh langsung pada kartu Host di bawah.',
      },
    ],
    notes: [
      'Riwayat percakapan penerjemah bersifat sementara dan otomatis hilang saat tab ditutup.',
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
    title: 'Manual Dashboard TV',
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
    subtitle: 'Kelola daftar Gmail staf yang diizinkan mengakses masing-masing menu admin.',
    icon: Users,
    steps: [
      {
        heading: '1. Login dengan Akun Google Staf',
        detail:
          'Staf menekan tombol Login di pojok kanan atas dan masuk menggunakan akun Google / Gmail yang sudah didaftarkan.',
      },
      {
        heading: '2. Tambah Email Gmail Baru',
        detail:
          'Klik Tambah Gmail, isi alamat email Google staf serta nama/jabatannya, lalu pilih menu awal yang diizinkan.',
      },
      {
        heading: '3. Atur Izin Per Menu',
        detail:
          'Centang Signage, Dashboard TV, Remote, atau Pengguna di baris akun staf. Perubahan berlaku real-time pada sesi staf yang sedang login.',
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
    subtitle: 'Hotel PMS latency monitor, 2-second voice translator, and screen-share host card.',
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
        heading: '3. Single Turn, Manual Switch & Typing',
        detail:
          'Use Single Turn for one phrase at a time, tap the Switch button above the speech panel to flip active listening manually, or tap Type for keyboard translation.',
      },
      {
        heading: '4. Screen Share Host & OS Control Agent',
        detail:
          'Every device opening Dashboard receives a 9-digit Device ID and passcode. To allow IT technicians to move the OS cursor and type into any desktop app, run the downloaded OS Control Agent (.bat / .mjs) from the host card below.',
      },
    ],
    notes: [
      'Conversation history is temporary and clears when the browser tab closes.',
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
    title: 'TV Fleet Manual',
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
    subtitle: 'Control which staff Gmail accounts can access restricted dashboard menus.',
    icon: Users,
    steps: [
      {
        heading: '1. Google Sign-In',
        detail:
          'Staff members click Login in the top header and authenticate with their registered Google / Gmail account.',
      },
      {
        heading: '2. Register Staff Gmail',
        detail:
          'Click Add Gmail, enter the staff email and role/name, and check their initial allowed menus.',
      },
      {
        heading: '3. Toggle Per-Menu Access',
        detail:
          'Check or uncheck Signage, TV Fleet, Remote, or Users on any row. Updates sync live to active sessions.',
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
