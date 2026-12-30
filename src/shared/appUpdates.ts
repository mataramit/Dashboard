export type AppUpdateCategory = 'feature' | 'report' | 'improvement' | 'fix';

export interface AppUpdateItem {
  category: AppUpdateCategory;
  text: string;
}

export interface AppUpdateRelease {
  /** Stable unique ID used to track read state per user on the server. */
  id: string;
  /** Display date in Indonesian format (WITA). */
  date: string;
  title: string;
  summary: string;
  items: AppUpdateItem[];
}

/**
 * Daftar pembaruan aplikasi (urut dari yang paling baru ke paling lama).
 * Tambahkan entri baru dengan `id` unik di paling atas setiap ada rilis baru
 * agar setiap user mendapat popup notifikasi 1× saat login berikutnya.
 */
export const APP_UPDATES: AppUpdateRelease[] = [
  {
    id: '2026-12-30-calendar-gold',
    date: '30 Des 2026',
    title: 'Penanda Tanggal Laporan & Harga Emas Harian',
    summary:
      'Kalender laporan kini menandai tanggal yang sudah berisi data, plus informasi harga emas hari ini di Dashboard.',
    items: [
      {
        category: 'report',
        text: 'Seluruh kalender laporan (HK PA, Room Inspection, FO, Work Order, Meal, MOD, Sales, Finance FB Store) kini menandai tanggal yang ada isinya dengan titik emas serta tombol lompat cepat ke data terbaru.',
      },
      {
        category: 'feature',
        text: 'Di bawah Kata Mutiara Dashboard tampil 1 baris harga emas 1g hari ini: Antam (A), UBS (U), dan Galeri24 (G) yang otomatis diperbarui setiap jam 00:00 WITA.',
      },
    ],
  },
  {
    id: '2026-12-29-tv-alerts',
    date: '29 Des 2026',
    title: 'Penyederhanaan Notifikasi TV',
    summary:
      'Peringatan TV kini jauh lebih tenang tanpa spam notifikasi heartbeat atau putus sesaat.',
    items: [
      {
        category: 'improvement',
        text: 'Notifikasi kehilangan heartbeat TV dan simulasi offline telah dihilangkan.',
      },
      {
        category: 'feature',
        text: 'Notifikasi TV (lonceng & Web Push) hanya muncul 1× jika TV real offline lebih dari 7 hari.',
      },
      {
        category: 'fix',
        text: 'Status Online/Offline di Dashboard TV tetap akurat dan peringatan lama otomatis dibersihkan.',
      },
    ],
  },
  {
    id: '2026-12-29-reports-qr',
    date: '29 Des 2026',
    title: 'Penyatuan Menu Report & Scan QR',
    summary:
      'Semua laporan disatukan per modul dengan filter lengkap serta penambahan akses cepat Scan QR.',
    items: [
      {
        category: 'report',
        text: 'Housekeeping (HK), FO, Work Order, Meal, MOD, Sales, dan Finance FB Store kini masing-masing memiliki 1 menu Report terpadu.',
      },
      {
        category: 'report',
        text: 'Seluruh report mendukung Filter, Sort By, Download Excel, Download PDF, dan Print.',
      },
      {
        category: 'feature',
        text: 'Menu Scan QR (kamera & galeri) dipindahkan ke samping File ke PDF di Dashboard utama dan dapat digunakan tanpa login.',
      },
      {
        category: 'improvement',
        text: 'Tersedia skrip update-server.bat untuk memperbarui server lokal sekali klik.',
      },
    ],
  },
  {
    id: '2026-12-28-database-fbstore',
    date: '28 Des 2026',
    title: 'Database Terpusat & Peningkatan FB Store',
    summary:
      'Pengaturan Google Sheet disatukan di menu IT dan alur input stok FB Store dipercepat.',
    items: [
      {
        category: 'improvement',
        text: 'Seluruh konfigurasi Google Sheet dipusatkan di menu IT → Database.',
      },
      {
        category: 'improvement',
        text: 'Pengaturan HK dikeluarkan dari PA menjadi tab tersendiri di menu Housekeeping.',
      },
      {
        category: 'feature',
        text: 'Work Order dan Sales kini memiliki Google Apps Script & Google Sheet terpisah.',
      },
      {
        category: 'feature',
        text: 'FB Store otomatis mencatat nama user & waktu posting, serta menyediakan Download/Upload CSV untuk Adjustment stok.',
      },
    ],
  },
];

export const APP_UPDATE_CATEGORY_LABEL: Record<AppUpdateCategory, string> = {
  feature: 'Baru',
  report: 'Report',
  improvement: 'Peningkatan',
  fix: 'Perbaikan',
};
