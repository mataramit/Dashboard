import { GoogleGenAI } from '@google/genai';
import type { MenuPermissionKey } from './usersStore.ts';
import type { FleetStore } from './fleetStore.ts';
import type { FoStore } from './foStore.ts';
import type { HkStore } from './hkStore.ts';
import type { MealStore } from './mealStore.ts';
import type { ModStore } from './modStore.ts';
import type { SalesStore } from './salesStore.ts';

export interface AstonUserContext {
  userKey: string;
  name: string;
  username?: string;
  department: string;
  whatsappNumber?: string;
  isOwner: boolean;
  permissions: MenuPermissionKey[];
}

export interface AstonSignageSnapshot {
  screens: Array<{
    id: string;
    slug: string;
    screenName: string;
    location: string;
    isEnabled: boolean;
    orientation?: string;
  }>;
  events: Array<{
    id: string;
    title: string;
    isEnabled: boolean;
    startDate?: string;
    endDate?: string;
    startTime?: string;
    endTime?: string;
    screenIds?: string[];
  }>;
}

export interface AstonRemoteDirectoryEntry {
  deskId: string;
  deviceName: string;
  osName: string;
  online: boolean;
  isHosting: boolean;
  autoAccept: boolean;
  lastSeen: number;
}

export interface AstonUsersSummarySnapshot {
  users: Array<{
    id: string;
    displayName: string;
    username?: string;
    department?: string;
    isActive: boolean;
    isOwner: boolean;
    permissions: MenuPermissionKey[];
  }>;
  pendingRequests: Array<{
    id: string;
    displayName: string;
    department?: string;
    status: string;
    requestedAt?: string;
  }>;
}

export interface AstonStores {
  foStore: FoStore;
  modStore: ModStore;
  hkStore: HkStore;
  mealStore: MealStore;
  salesStore: SalesStore;
  fleetStore?: FleetStore;
  signageSnapshot?: AstonSignageSnapshot;
  remoteDirectory?: AstonRemoteDirectoryEntry[];
  usersSummary?: AstonUsersSummarySnapshot;
}

export interface AstonChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

export type AstonNavTargetTab =
  | 'dashboard'
  | 'fo'
  | 'workorder'
  | 'meal'
  | 'mod'
  | 'hk'
  | 'sales'
  | 'it';

export interface AstonNavTarget {
  tab: AstonNavTargetTab;
  subTab?: string;
  date?: string;
  label: string;
}

export interface AstonReportKpi {
  label: string;
  value: string;
  tone?: 'default' | 'emerald' | 'amber' | 'rose' | 'sky';
}

export interface AstonReportRow {
  primary: string;
  secondary?: string;
  badge?: string;
  badgeTone?: 'default' | 'emerald' | 'amber' | 'rose' | 'sky';
  meta?: string;
  linkUrl?: string;
  linkLabel?: string;
}

export interface AstonReportCard {
  id: string;
  kind:
    | 'mod_report'
    | 'hk_report'
    | 'fo_fuel'
    | 'fo_car_log'
    | 'fo_car_checklist'
    | 'fo_offers'
    | 'workorder'
    | 'meal'
    | 'sales'
    | 'tv_status'
    | 'signage'
    | 'speedtest_live'
    | 'signal_live'
    | 'pms_status'
    | 'remote_hosts'
    | 'users_access'
    | 'menu_link'
    | 'access_summary';
  title: string;
  subtitle: string;
  kpis: AstonReportKpi[];
  rows: AstonReportRow[];
  emptyMessage?: string;
  footerNote?: string;
  navTarget?: AstonNavTarget;
}

export interface AstonPendingActionField {
  key: string;
  label: string;
  value: string;
  editable?: boolean;
  inputType?: 'text' | 'number' | 'select';
  options?: Array<{ value: string; label: string }>;
  required?: boolean;
}

export type AstonActionType =
  | 'fo_fuel_log'
  | 'fo_car_log'
  | 'fo_offer_handle'
  | 'work_order';

export interface AstonPendingAction {
  id: string;
  actionType: AstonActionType;
  title: string;
  subtitle: string;
  readyToSubmit: boolean;
  requiresPhotoHint?: boolean;
  warnings: string[];
  missingFields: string[];
  payload: Record<string, unknown>;
  fields: AstonPendingActionField[];
  summaryLine?: string;
}

export interface AstonChatResult {
  reply: string;
  cards: AstonReportCard[];
  pendingActions: AstonPendingAction[];
  suggestions: string[];
  modelUsed: string;
}

const WITA_OFFSET_MS = 8 * 60 * 60 * 1000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_CHAT_IMAGE_BYTES = 1_200_000;

export function getAstonWitaNow(): {
  date: string;
  timeShort: string;
  iso: string;
  year: number;
} {
  const wita = new Date(Date.now() + WITA_OFFSET_MS);
  const year = wita.getUTCFullYear();
  const month = String(wita.getUTCMonth() + 1).padStart(2, '0');
  const day = String(wita.getUTCDate()).padStart(2, '0');
  const hour = String(wita.getUTCHours()).padStart(2, '0');
  const min = String(wita.getUTCMinutes()).padStart(2, '0');
  return {
    date: `${year}-${month}-${day}`,
    timeShort: `${hour}:${min}`,
    iso: new Date().toISOString(),
    year,
  };
}

function makeAstonId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}`;
}

export function isValidAstonPhotoId(photoId: string): boolean {
  return /^astp-[a-z0-9]{6,32}$/i.test(photoId.trim());
}

export function decodeAstonPhotoDataUrl(rawDataUrl: string): {
  bytes: Uint8Array;
  base64: string;
  mimeType: string;
} {
  const trimmed = rawDataUrl.trim();
  const match = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new Error('Format foto harus berupa JPG, PNG, atau WEBP.');
  }
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    throw new Error('Format foto tidak didukung.');
  }
  const base64 = match[2].replace(/\s+/g, '');
  if (!base64) {
    throw new Error('Data foto kosong.');
  }
  const binary = atob(base64);
  if (binary.length === 0 || binary.length > MAX_CHAT_IMAGE_BYTES) {
    throw new Error('Ukuran foto terlalu besar (maksimal ~1.2 MB).');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes, base64, mimeType };
}

function formatDateIdShort(yyyyMmDd: string): string {
  if (!ISO_DATE_RE.test(yyyyMmDd)) return yyyyMmDd;
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'UTC',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(Date.UTC(y, m - 1, d)));
  } catch {
    return yyyyMmDd;
  }
}

function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount || 0).toLocaleString('id-ID')}`;
}

function normalizePlate(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function sanitizeDateParam(raw: unknown, fallback: string): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return ISO_DATE_RE.test(s) ? s : fallback;
}

function getWitaDateFromIso(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + WITA_OFFSET_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
}

function getWitaTimeFromIso(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + WITA_OFFSET_MS);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(
    d.getUTCMinutes()
  ).padStart(2, '0')} WITA`;
}

export function getUserAccessFlags(user: AstonUserContext) {
  const has = (perm: MenuPermissionKey) =>
    user.isOwner || user.permissions.includes(perm);
  return {
    canMod: has('mod') || has('mod-settings'),
    canModSettings: has('mod-settings'),
    canHk: has('hk-pa') || has('hk-leader') || has('hk-settings'),
    canHkLeader: has('hk-leader') || has('hk-settings'),
    canHkRoom: has('hk-room') || has('hk-room-leader') || has('hk-settings'),
    canHkRoomLeader: has('hk-room-leader') || has('hk-settings'),
    canFoFuel: has('fo') || has('fo-fuel'),
    canFoCarLog: has('fo') || has('fo-car-log'),
    canFoChecklist: has('fo') || has('fo-car-checklist'),
    canFoOffers: has('fo') || has('fo-offer-handle'),
    canFoSettings: has('fo-settings'),
    canWorkOrder: has('workorder'),
    canMeal: has('meal') || has('meal-canteen') || has('meal-hr'),
    canMealHr: has('meal-hr'),
    canMealCanteen: has('meal-canteen'),
    canSales: has('sales-call') || has('sales-admin'),
    canSalesAdmin: has('sales-admin'),
    canSignage: has('signage'),
    canDashboardTv: has('dashboard-tv'),
    canTv: has('dashboard-tv') || has('signage'),
    canSpeedtest: has('it-speedtest'),
    canWifi: has('it-wifi'),
    canRemote: has('remote'),
    canUsers: has('users'),
  };
}

export function buildAccessibleModuleLabels(user: AstonUserContext): string[] {
  const f = getUserAccessFlags(user);
  const labels: string[] = ['Dashboard & Status PMS'];
  if (f.canMod) labels.push('MOD Report');
  if (f.canHk) labels.push('HK Public Area');
  if (f.canFoFuel) labels.push('FO BBM / Fuel');
  if (f.canFoCarLog) labels.push('FO Car Log');
  if (f.canFoChecklist) labels.push('FO Car Checklist');
  if (f.canFoOffers) labels.push('FO Offer Handle');
  if (f.canWorkOrder) labels.push('Work Order');
  if (f.canMealHr) labels.push('Meal HR');
  else if (f.canMealCanteen) labels.push('Meal Kantin');
  else if (f.canMeal) labels.push('Meal Pribadi');
  if (f.canSalesAdmin) labels.push('Sales Admin');
  else if (f.canSales) labels.push('Sales Call');
  if (f.canSignage) labels.push('Digital Signage');
  if (f.canDashboardTv) labels.push('Dashboard TV');
  if (f.canSpeedtest) labels.push('Speed Test');
  if (f.canWifi) labels.push('Cek Kualitas Sinyal WiFi');
  if (f.canRemote) labels.push('Remote Desk');
  if (f.canUsers) labels.push('Manajemen User');
  return labels;
}

export function buildPersonalizedSuggestions(user: AstonUserContext): string[] {
  const f = getUserAccessFlags(user);
  const out: string[] = [];
  if (f.canSpeedtest) out.push('Lakukan speed test sekarang');
  if (f.canWifi) out.push('Cek kualitas signal WiFi');
  if (f.canMod) out.push('Tunjukkan report MOD hari ini');
  if (f.canHk) out.push('Cek laporan HK PA hari ini');
  if (f.canFoFuel) out.push('Isi bahan bakar kendaraan');
  if (f.canFoCarLog) out.push('Catat mobil keluar/masuk');
  if (f.canFoChecklist) out.push('Lihat Car Checklist terbaru');
  if (f.canWorkOrder) out.push('Buat Work Order baru');
  if (f.canFoOffers) out.push('Lihat Offer Handle yang pending');
  if (f.canMealHr) out.push('Rekap makan karyawan hari ini');
  if (f.canSales) out.push('Lihat laporan Sales Call terbaru');
  if (f.canDashboardTv) out.push('Cek status TV kamar online');
  if (f.canSignage) out.push('Cek layar Digital Signage');
  if (f.canRemote) out.push('Cek perangkat Remote Desk online');
  if (f.canUsers) out.push('Cek permintaan akses user baru');
  out.push('Cek status server PMS');
  return out.slice(0, 6);
}

type ToolDeclaration = {
  type: 'function';
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

function buildToolsForUser(user: AstonUserContext): ToolDeclaration[] {
  const f = getUserAccessFlags(user);
  const tools: ToolDeclaration[] = [
    {
      type: 'function',
      name: 'get_my_access_summary',
      description: 'Tampilkan daftar modul dan izin akses yang dimiliki akun pengguna saat ini.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
    {
      type: 'function',
      name: 'check_pms_status',
      description:
        'Cek status dan latensi real-time server Sentec PMS (apse1.pms.sentec.io) langsung dari perangkat pengguna.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
    {
      type: 'function',
      name: 'open_menu_page',
      description:
        'Tampilkan kartu pintasan navigasi untuk langsung membuka halaman menu atau submenu tertentu sesuai izin pengguna (dashboard, fo, workorder, meal, mod, hk, sales, it).',
      parameters: {
        type: 'object',
        properties: {
          tab: {
            type: 'string',
            description: 'Tab utama: dashboard, fo, workorder, meal, mod, hk, sales, atau it.',
          },
          subTab: {
            type: 'string',
            description:
              'Sub-menu opsional (fo: fuel/car-log/car-checklist/offer-handle/reports/history/settings; mod: checklist/report/history/settings; hk: pa/leader/report/settings; it: signage/dashboard-tv/it-speedtest/it-wifi/remote/users).',
          },
          label: {
            type: 'string',
            description: 'Label tombol singkat (misal Buka Menu Pengaturan FO).',
          },
        },
        required: ['tab'],
      },
    },
  ];

  if (f.canMod) {
    tools.push({
      type: 'function',
      name: 'get_mod_report',
      description:
        'Ambil laporan inspeksi MOD (Manager on Duty) untuk tanggal tertentu (format YYYY-MM-DD).',
      parameters: {
        type: 'object',
        properties: {
          date: {
            type: 'string',
            description: 'Tanggal laporan MOD dalam format YYYY-MM-DD (misal 2026-12-30).',
          },
        },
        required: ['date'],
      },
    });
  }

  if (f.canHk) {
    tools.push({
      type: 'function',
      name: 'get_hk_report',
      description:
        'Ambil laporan Housekeeping Public Area (HK PA) per tanggal atau rentang tanggal dan opsional filter shift.',
      parameters: {
        type: 'object',
        properties: {
          startDate: {
            type: 'string',
            description: 'Tanggal mulai (YYYY-MM-DD).',
          },
          endDate: {
            type: 'string',
            description: 'Tanggal akhir (YYYY-MM-DD). Sama dengan startDate untuk laporan harian.',
          },
          shift: {
            type: 'string',
            description: 'Filter shift: all, pagi, sore, atau malam.',
          },
        },
        required: ['startDate'],
      },
    });
  }

  if (f.canFoFuel) {
    tools.push(
      {
        type: 'function',
        name: 'get_fo_fuel_report',
        description: 'Ambil laporan pengisian BBM / bahan bakar kendaraan operasional hotel.',
        parameters: {
          type: 'object',
          properties: {
            startDate: { type: 'string', description: 'Tanggal mulai opsional (YYYY-MM-DD).' },
            endDate: { type: 'string', description: 'Tanggal akhir opsional (YYYY-MM-DD).' },
            plateOrName: {
              type: 'string',
              description: 'Filter opsional berdasarkan plat nomor atau nama kendaraan.',
            },
          },
        },
      },
      {
        type: 'function',
        name: 'prepare_fo_fuel_log',
        description:
          'Siapkan draf kartu konfirmasi input pengisian bahan bakar (BBM) kendaraan operasional. Gunakan ketika user ingin mengisi/mencatat BBM, termasuk jika user mengirim foto struk/odometer.',
        parameters: {
          type: 'object',
          properties: {
            plateOrName: {
              type: 'string',
              description: 'Plat nomor atau nama kendaraan (misal DR 1234 AB atau Avanza).',
            },
            currentKm: {
              type: 'number',
              description: 'Angka odometer/KM kendaraan saat pengisian BBM.',
            },
            totalAmountIdr: {
              type: 'number',
              description: 'Total harga pembelian BBM dalam Rupiah (misal 300000).',
            },
            locationLabel: {
              type: 'string',
              description: 'Nama SPBU atau lokasi pengisian BBM (opsional).',
            },
          },
        },
      }
    );
  }

  if (f.canFoCarLog) {
    tools.push(
      {
        type: 'function',
        name: 'get_fo_car_log_report',
        description: 'Ambil laporan Car Log (riwayat kendaraan keluar/masuk hotel).',
        parameters: {
          type: 'object',
          properties: {
            startDate: { type: 'string', description: 'Tanggal mulai opsional (YYYY-MM-DD).' },
            endDate: { type: 'string', description: 'Tanggal akhir opsional (YYYY-MM-DD).' },
            plateOrName: { type: 'string', description: 'Filter plat/nama kendaraan (opsional).' },
          },
        },
      },
      {
        type: 'function',
        name: 'prepare_fo_car_log',
        description:
          'Siapkan draf kartu konfirmasi pencatatan Car Log (mobil keluar OUT atau masuk IN).',
        parameters: {
          type: 'object',
          properties: {
            plateOrName: {
              type: 'string',
              description: 'Plat nomor atau nama kendaraan.',
            },
            currentKm: {
              type: 'number',
              description: 'KM/odometer saat ini.',
            },
            direction: {
              type: 'string',
              description: 'Arah kendaraan: OUT (keluar) atau IN (masuk).',
            },
            notes: {
              type: 'string',
              description: 'Keperluan/tujuan perjalanan (opsional).',
            },
          },
        },
      }
    );
  }

  if (f.canFoOffers) {
    tools.push(
      {
        type: 'function',
        name: 'get_fo_offers_report',
        description: 'Ambil daftar Offer Handle / permintaan tamu Front Office.',
        parameters: {
          type: 'object',
          properties: {
            status: {
              type: 'string',
              description: 'Filter status: all, pending, in_progress, atau done.',
            },
          },
        },
      },
      {
        type: 'function',
        name: 'prepare_fo_offer_handle',
        description: 'Siapkan draf kartu konfirmasi input Offer Handle / permintaan tamu baru.',
        parameters: {
          type: 'object',
          properties: {
            roomNumber: { type: 'string', description: 'Nomor kamar tamu.' },
            guestName: { type: 'string', description: 'Nama tamu.' },
            detail: { type: 'string', description: 'Detail permintaan atau keluhan tamu.' },
            department: { type: 'string', description: 'Departemen tujuan (opsional).' },
            priority: { type: 'string', description: 'Prioritas (opsional).' },
          },
          required: ['detail'],
        },
      }
    );
  }

  if (f.canFoChecklist) {
    tools.push({
      type: 'function',
      name: 'get_fo_car_checklist_report',
      description: 'Ambil laporan hasil pemeriksaan harian kendaraan (FO Car Checklist).',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'Filter tanggal opsional (YYYY-MM-DD).' },
          plateOrName: { type: 'string', description: 'Filter plat/nama kendaraan (opsional).' },
        },
      },
    });
  }

  if (f.canWorkOrder) {
    tools.push(
      {
        type: 'function',
        name: 'get_workorders_report',
        description: 'Ambil laporan Work Order lintas departemen.',
        parameters: {
          type: 'object',
          properties: {
            status: {
              type: 'string',
              description: 'Filter status: all, pending, in_progress, atau done.',
            },
            department: {
              type: 'string',
              description: 'Filter departemen tujuan opsional.',
            },
          },
        },
      },
      {
        type: 'function',
        name: 'prepare_work_order',
        description: 'Siapkan draf kartu konfirmasi pembuatan Work Order baru.',
        parameters: {
          type: 'object',
          properties: {
            roomNumber: { type: 'string', description: 'Nomor kamar atau lokasi area.' },
            title: { type: 'string', description: 'Judul singkat pekerjaan.' },
            detail: { type: 'string', description: 'Detail pekerjaan Work Order.' },
            department: { type: 'string', description: 'Departemen tujuan (misal Engineering, HK, IT).' },
            priority: { type: 'string', description: 'Prioritas (Low, Normal, High, Urgent).' },
          },
          required: ['detail', 'department'],
        },
      }
    );
  }

  if (f.canMeal) {
    tools.push({
      type: 'function',
      name: 'get_meal_report',
      description: 'Ambil ringkasan data absensi makan karyawan (Meal / Kantin) sesuai izin akun.',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'Tanggal opsional (YYYY-MM-DD).' },
        },
      },
    });
  }

  if (f.canSales) {
    tools.push({
      type: 'function',
      name: 'get_sales_report',
      description: 'Ambil laporan aktivitas kunjungan Sales Call (sesuai hak akses user).',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'Filter tanggal opsional (YYYY-MM-DD).' },
        },
      },
    });
  }

  if (f.canDashboardTv && !tools.some((t) => t.name === 'get_tv_status_report')) {
    tools.push({
      type: 'function',
      name: 'get_tv_status_report',
      description: 'Cek ringkasan status TV kamar / Android TV.',
      parameters: {
        type: 'object',
        properties: {},
      },
    });
  }

  if (f.canSignage) {
    tools.push({
      type: 'function',
      name: 'get_signage_report',
      description: 'Cek daftar layar Digital Signage TV lobi/area umum dan jadwal konten event aktif.',
      parameters: {
        type: 'object',
        properties: {},
      },
    });
  }

  if (f.canSpeedtest) {
    tools.push({
      type: 'function',
      name: 'run_speedtest',
      description:
        'Jalankan uji kecepatan internet (Speed Test: Ping, Jitter, Download Mbps, Upload Mbps) secara langsung di dalam kartu chat perangkat pengguna.',
      parameters: {
        type: 'object',
        properties: {
          serverPreference: {
            type: 'string',
            description: 'Preferensi server opsional: auto, sg-mlab, dps-mlab, jkt-mlab, cf-edge, atau app-edge.',
          },
        },
      },
    });
  }

  if (f.canWifi) {
    tools.push({
      type: 'function',
      name: 'check_signal_quality',
      description:
        'Ukur kualitas sinyal WiFi / jaringan secara langsung (dBm, SSID, channel, band 2.4/5GHz, link speed di Android APK; atau latency/jitter/packet loss/estimasi dBm di browser).',
      parameters: {
        type: 'object',
        properties: {},
      },
    });
  }

  if (f.canRemote) {
    tools.push({
      type: 'function',
      name: 'get_remote_hosts_status',
      description: 'Cek daftar komputer / perangkat Remote Desk beserta status online dan hosting.',
      parameters: {
        type: 'object',
        properties: {},
      },
    });
  }

  if (f.canUsers) {
    tools.push({
      type: 'function',
      name: 'get_users_access_report',
      description: 'Cek daftar akun pengguna aktif dan permintaan akses baru yang menunggu persetujuan Admin.',
      parameters: {
        type: 'object',
        properties: {
          filter: {
            type: 'string',
            description: 'Filter opsional: all, pending, atau active.',
          },
        },
      },
    });
  }

  return tools;
}

function matchVehicle(
  vehicles: ReturnType<FoStore['getSnapshot']>['settings']['vehicles'],
  query: string
) {
  const raw = query.trim();
  if (!raw) return null;
  const qNorm = normalizePlate(raw);
  const qLower = raw.toLowerCase();

  const exactId = vehicles.find((v) => v.id === raw);
  if (exactId) return exactId;

  const exactPlate = vehicles.find((v) => normalizePlate(v.plateNumber || '') === qNorm && qNorm.length > 0);
  if (exactPlate) return exactPlate;

  const partialPlate = vehicles.find(
    (v) => qNorm.length >= 2 && normalizePlate(v.plateNumber || '').includes(qNorm)
  );
  if (partialPlate) return partialPlate;

  const nameMatch = vehicles.find(
    (v) =>
      v.name.toLowerCase().includes(qLower) ||
      `${v.name} ${v.plateNumber || ''}`.toLowerCase().includes(qLower)
  );
  return nameMatch || null;
}

function buildSystemInstruction(user: AstonUserContext, stores: AstonStores, hasPhoto: boolean): string {
  const now = getAstonWitaNow();
  const flags = getUserAccessFlags(user);
  const moduleLabels = buildAccessibleModuleLabels(user);
  const lines = [
    `Anda adalah Aston, Asisten AI resmi untuk Aston Inn Mataram - Dashboard.`,
    `Waktu server saat ini (WITA UTC+8): ${now.date} pukul ${now.timeShort} WITA.`,
    `Pengguna saat ini: ${user.name} (Departemen: ${user.department || '-'}, Owner: ${user.isOwner ? 'Ya' : 'Tidak'}).`,
    `Modul yang DIIZINKAN untuk akun ini: ${moduleLabels.length > 0 ? moduleLabels.join(', ') : 'Tidak ada modul khusus'}.`,
    ``,
    `ATURAN KETAT:`,
    `1. Jawab selalu dalam Bahasa Indonesia yang ramah, ringkas, jelas, dan profesional sebagai "Aston".`,
    `2. JANGAN PERNAH membocorkan, menebak, atau mengarang data dari modul yang TIDAK ada dalam daftar izin pengguna di atas. Jika pengguna meminta laporan atau input di luar akses akunnya, tolak dengan sopan dan sebutkan izin apa yang diperlukan (atau sarankan menghubungi Admin).`,
    `3. Untuk pertanyaan tanggal alami seperti "30 desember", "kemarin", "hari ini", "minggu lalu", konversikan selalu ke format YYYY-MM-DD menggunakan tahun aktif ${now.year} (kecuali user menyebut tahun lain).`,
    `4. Saat user meminta laporan (contoh: "tunjukkan report MOD tanggal 30 desember", "lihat car checklist", "cek signage", "cek user baru", "cek remote desk"), SELALU panggil tool laporan yang sesuai agar kartu visual interaktif langsung muncul di layar chat user.`,
    `5. Saat user meminta melakukan **speed test** / tes kecepatan internet, panggil tool run_speedtest agar kartu Speed Test langsung berjalan di dalam chat. Saat user meminta cek **kualitas signal / sinyal WiFi / analisis jaringan**, panggil tool check_signal_quality. Saat user meminta cek **status PMS**, panggil check_pms_status.`,
    `6. Saat user meminta membuka menu atau halaman tertentu (contoh: "buka menu settings FO", "buka halaman HK leader", "buka menu users"), panggil open_menu_page dengan tab dan subTab yang sesuai izin akunnya.`,
    `7. Saat user ingin INPUT data (seperti isi bahan bakar BBM, catat mobil keluar/masuk, buat offer handle, atau buat work order), SELALU panggil tool prepare_* yang sesuai untuk memunculkan kartu konfirmasi interaktif sebelum menyimpan ke database.`,
    `8. Jangan pernah mengarang angka laporan, hasil speed test, kekuatan sinyal, nama petugas, atau status — selalu gunakan tool.`,
    `9. Gunakan format bullet singkat bila perlu, tanpa heading berlebihan karena UI sudah menampilkan kartu interaktif yang rapi.`,
  ];

  if (hasPhoto) {
    lines.push(
      `8. Pengguna melampirkan sebuah FOTO pada pesan ini. Jika foto tersebut adalah struk BBM, meteran odometer/KM, atau plat kendaraan, baca angkanya dengan teliti (total rupiah, angka KM, plat nomor jika terlihat) lalu sertakan ke argumen tool prepare_fo_fuel_log / prepare_fo_car_log!`
    );
  }

  if (flags.canFoFuel || flags.canFoCarLog) {
    const vehicles = stores.foStore.getSnapshot().settings.vehicles;
    if (vehicles.length > 0) {
      const list = vehicles
        .map((v) => `${v.name} (Plat: ${v.plateNumber || '-'}, KM terakhir: ${v.lastKm})`)
        .join('; ');
      lines.push(`Daftar kendaraan operasional yang terdaftar: ${list}.`);
    }
  }

  if (flags.canWorkOrder || flags.canFoOffers) {
    const snap = stores.foStore.getSnapshot();
    lines.push(`Daftar departemen aktif: ${snap.settings.departments.join(', ')}.`);
    lines.push(`Daftar prioritas: ${snap.settings.priorities.join(', ')}.`);
  }

  return lines.join('\n');
}

function executeAstonTool(
  callName: string,
  rawArgs: unknown,
  user: AstonUserContext,
  stores: AstonStores,
  hasPhoto: boolean
): {
  modelOutput: Record<string, unknown>;
  card?: AstonReportCard;
  pendingAction?: AstonPendingAction;
} {
  const args =
    rawArgs && typeof rawArgs === 'object' ? (rawArgs as Record<string, unknown>) : {};
  const flags = getUserAccessFlags(user);
  const now = getAstonWitaNow();

  if (callName === 'get_my_access_summary') {
    const labels = buildAccessibleModuleLabels(user);
    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'access_summary',
      title: 'Hak Akses Akun Anda',
      subtitle: `${user.name} · ${user.department || 'Umum'}`,
      kpis: [
        { label: 'Total Modul Aktif', value: String(labels.length), tone: 'sky' },
        {
          label: 'Status Akun',
          value: user.isOwner ? 'Owner / Admin Utama' : 'Aktif Terdaftar',
          tone: 'emerald',
        },
      ],
      rows: labels.map((lbl) => ({
        primary: lbl,
        badge: 'Diizinkan',
        badgeTone: 'emerald',
      })),
      emptyMessage: 'Belum ada izin modul khusus pada akun ini.',
    };
    return {
      modelOutput: { name: user.name, department: user.department, isOwner: user.isOwner, modules: labels },
      card,
    };
  }

  if (callName === 'check_pms_status') {
    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'pms_status',
      title: 'Status Server Sentec PMS',
      subtitle: 'Pengukuran langsung ke apse1.pms.sentec.io',
      kpis: [],
      rows: [],
      navTarget: { tab: 'dashboard', label: 'Buka Dashboard' },
    };
    return {
      modelOutput: {
        liveCardStarted: true,
        host: 'apse1.pms.sentec.io',
        note: 'Kartu pengecekan latensi Sentec PMS langsung ditampilkan dan berjalan otomatis di perangkat pengguna.',
      },
      card,
    };
  }

  if (callName === 'open_menu_page') {
    const rawTab = String(args.tab || 'dashboard').trim().toLowerCase() as AstonNavTargetTab;
    const rawSub = typeof args.subTab === 'string' && args.subTab.trim() ? args.subTab.trim().toLowerCase() : undefined;
    const allowedByPerm: Record<AstonNavTargetTab, boolean> = {
      dashboard: true,
      fo: flags.canFoFuel || flags.canFoCarLog || flags.canFoChecklist || flags.canFoOffers || flags.canFoSettings,
      workorder: flags.canWorkOrder,
      meal: flags.canMeal,
      mod: flags.canMod,
      hk: flags.canHk,
      sales: flags.canSales,
      it: flags.canSignage || flags.canDashboardTv || flags.canSpeedtest || flags.canWifi || flags.canRemote || flags.canUsers,
    };
    if (!allowedByPerm[rawTab]) {
      return {
        modelOutput: { error: `Akses ditolak: akun tidak memiliki izin membuka menu "${rawTab}".` },
      };
    }
    const labelMap: Record<AstonNavTargetTab, string> = {
      dashboard: 'Buka Dashboard',
      fo: 'Buka Menu FO',
      workorder: 'Buka Work Order',
      meal: 'Buka Menu Meal',
      mod: 'Buka Menu MOD',
      hk: 'Buka Menu HK',
      sales: 'Buka Menu Sales',
      it: 'Buka Menu IT',
    };
    const label =
      typeof args.label === 'string' && args.label.trim()
        ? args.label.trim().slice(0, 48)
        : rawSub
          ? `${labelMap[rawTab]} (${rawSub})`
          : labelMap[rawTab];
    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'menu_link',
      title: label,
      subtitle: `Pintasan langsung ke ${rawTab.toUpperCase()}${rawSub ? ` · ${rawSub}` : ''}`,
      kpis: [],
      rows: [],
      navTarget: { tab: rawTab, subTab: rawSub, label },
    };
    return {
      modelOutput: { ok: true, tab: rawTab, subTab: rawSub || null, label },
      card,
    };
  }

  if (callName === 'get_mod_report') {
    if (!flags.canMod) {
      return {
        modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin MOD Report.' },
      };
    }
    const date = sanitizeDateParam(args.date, now.date);
    const snap = stores.modStore.getSnapshot(date, flags.canModSettings);
    const totalSubs = snap.sections.reduce((acc, s) => acc + s.subSections.length, 0);
    const bySubId = new Map(snap.reportSubmissions.map((s) => [s.subSectionId, s]));
    let doneCount = 0;
    let yesCount = 0;
    let noCount = 0;

    const rows: AstonReportRow[] = [];
    for (const sec of snap.sections) {
      let secDone = 0;
      const staffSet = new Set<string>();
      for (const sub of sec.subSections) {
        const entry = bySubId.get(sub.id);
        if (entry) {
          secDone += 1;
          doneCount += 1;
          staffSet.add(`${entry.staffName} (${entry.submittedTimeWita})`);
          for (const ans of Object.values(entry.answers || {})) {
            if (ans.yesNo === 'yes') yesCount += 1;
            else if (ans.yesNo === 'no') noCount += 1;
          }
        }
      }
      const totalInSec = sec.subSections.length;
      const secStatus =
        totalInSec > 0 && secDone === totalInSec
          ? { badge: `${secDone}/${totalInSec} Done`, tone: 'emerald' as const }
          : secDone > 0
            ? { badge: `${secDone}/${totalInSec} Progress`, tone: 'amber' as const }
            : { badge: `0/${totalInSec} Belum`, tone: 'default' as const };
      rows.push({
        primary: sec.title,
        secondary:
          staffSet.size > 0
            ? Array.from(staffSet).slice(0, 3).join(', ')
            : 'Belum ada submit pada tanggal ini',
        badge: secStatus.badge,
        badgeTone: secStatus.tone,
      });
    }

    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'mod_report',
      title: `Laporan MOD · ${formatDateIdShort(date)}`,
      subtitle: snap.scheduleForSelectedDate
        ? `MOD Terjadwal: ${snap.scheduleForSelectedDate.assignedUserName}`
        : 'Inspeksi Manager on Duty',
      kpis: [
        {
          label: 'Sub-Section Done',
          value: `${doneCount}/${totalSubs}`,
          tone: doneCount >= totalSubs && totalSubs > 0 ? 'emerald' : doneCount > 0 ? 'amber' : 'default',
        },
        { label: 'Hasil Yes', value: String(yesCount), tone: 'emerald' },
        { label: 'Temuan No', value: String(noCount), tone: noCount > 0 ? 'rose' : 'default' },
      ],
      rows,
      emptyMessage: `Belum ada data inspeksi MOD pada ${formatDateIdShort(date)}.`,
      navTarget: {
        tab: 'mod',
        subTab: 'report',
        date,
        label: 'Buka Laporan Lengkap MOD',
      },
    };

    return {
      modelOutput: {
        date,
        doneCount,
        totalSubs,
        yesCount,
        noCount,
        scheduledMod: snap.scheduleForSelectedDate?.assignedUserName || null,
        sections: rows.map((r) => ({ title: r.primary, status: r.badge, staff: r.secondary })),
      },
      card,
    };
  }

  if (callName === 'get_hk_report') {
    if (!flags.canHk) {
      return {
        modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin HK Public Area.' },
      };
    }
    const startDate = sanitizeDateParam(args.startDate, now.date);
    const endDateRaw = sanitizeDateParam(args.endDate, startDate);
    const [normStart, normEnd] = startDate <= endDateRaw ? [startDate, endDateRaw] : [endDateRaw, startDate];
    const shiftFilter =
      args.shift === 'pagi' || args.shift === 'sore' || args.shift === 'malam'
        ? args.shift
        : 'all';

    const snap = stores.hkStore.getSnapshot(normStart, flags.canHkLeader, {
      startDate: normStart,
      endDate: normEnd,
    });
    const activeAreaIds = new Set(snap.areas.map((a) => a.id));
    const totalAreas = snap.areas.length;
    const isSingle = normStart === normEnd;

    let totalYes = 0;
    let totalNo = 0;
    let totalSubs = 0;
    const rows: AstonReportRow[] = [];

    if (isSingle) {
      const shiftKeys: Array<'pagi' | 'sore' | 'malam'> =
        shiftFilter === 'pagi' || shiftFilter === 'sore' || shiftFilter === 'malam'
          ? [shiftFilter]
          : ['pagi', 'sore', 'malam'];
      for (const sKey of shiftKeys) {
        const sum = snap.shiftSummaries[sKey];
        totalYes += sum.yesCount;
        totalNo += sum.noCount;
        totalSubs += sum.submittedCount;
        const badgeTone =
          sum.status === 'approved'
            ? 'emerald'
            : sum.status === 'pending_approval'
              ? 'amber'
              : sum.status === 'in_progress'
                ? 'sky'
                : 'default';
        const badge =
          sum.status === 'approved'
            ? 'Done / Approved'
            : sum.status === 'pending_approval'
              ? 'Pending Approval'
              : sum.status === 'in_progress'
                ? `Progress (${sum.submittedCount}/${sum.totalAreas})`
                : 'Belum Mulai';
        rows.push({
          primary: sum.shiftLabel,
          secondary: sum.approval
            ? `Approved oleh ${sum.approval.approvedByName} (${sum.approval.approvedTimeWita})`
            : sum.contributors.length > 0
              ? sum.contributors.map((c) => `${c.staffName} (${c.areaCount} area)`).join(', ')
              : 'Belum ada petugas submit',
          badge,
          badgeTone,
          meta: `${sum.yesCount} Yes · ${sum.noCount} No`,
        });
      }
    } else {
      const grouped = new Map<string, { date: string; shift: string; count: number; yes: number; no: number }>();
      for (const sub of snap.reportSubmissions) {
        if (shiftFilter !== 'all' && sub.shift !== shiftFilter) continue;
        const key = `${sub.reportDate}__${sub.shift}`;
        const prev = grouped.get(key) ?? {
          date: sub.reportDate,
          shift: sub.shift,
          count: 0,
          yes: 0,
          no: 0,
        };
        if (activeAreaIds.has(sub.areaId)) prev.count += 1;
        totalSubs += 1;
        for (const ans of Object.values(sub.answers || {})) {
          if (ans.yesNo === 'yes') {
            prev.yes += 1;
            totalYes += 1;
          } else if (ans.yesNo === 'no') {
            prev.no += 1;
            totalNo += 1;
          }
        }
        grouped.set(key, prev);
      }
      const approvalMap = new Map(
        snap.reportApprovals.map((a) => [`${a.reportDate}__${a.shift}`, a])
      );
      for (const [key, g] of Array.from(grouped.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
        const app = approvalMap.get(key);
        rows.push({
          primary: `${formatDateIdShort(g.date)} · Shift ${g.shift.toUpperCase()}`,
          secondary: app
            ? `Approved oleh ${app.approvedByName}`
            : `${g.count}/${totalAreas} area disubmit`,
          badge: app ? 'Approved' : g.count >= totalAreas ? 'Pending Approval' : 'Progress',
          badgeTone: app ? 'emerald' : g.count >= totalAreas ? 'amber' : 'sky',
          meta: `${g.yes} Yes · ${g.no} No`,
        });
      }
    }

    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'hk_report',
      title: isSingle
        ? `Laporan HK PA · ${formatDateIdShort(normStart)}`
        : `Laporan HK PA · ${formatDateIdShort(normStart)} – ${formatDateIdShort(normEnd)}`,
      subtitle: shiftFilter === 'all' ? 'Semua Shift (Pagi, Sore, Malam)' : `Shift ${shiftFilter.toUpperCase()}`,
      kpis: [
        { label: 'Area Disubmit', value: String(totalSubs), tone: 'sky' },
        { label: 'Yes', value: String(totalYes), tone: 'emerald' },
        { label: 'Temuan No', value: String(totalNo), tone: totalNo > 0 ? 'rose' : 'default' },
      ],
      rows: rows.slice(0, 12),
      emptyMessage: 'Belum ada laporan HK Public Area pada periode tersebut.',
      navTarget: {
        tab: 'hk',
        subTab: 'report',
        date: normStart,
        label: 'Buka Laporan HK PA',
      },
    };

    return {
      modelOutput: {
        startDate: normStart,
        endDate: normEnd,
        shiftFilter,
        totalAreasSubmitted: totalSubs,
        totalYes,
        totalNo,
        rows: rows.slice(0, 12).map((r) => ({ title: r.primary, badge: r.badge, meta: r.meta, note: r.secondary })),
      },
      card,
    };
  }

  if (callName === 'get_fo_fuel_report') {
    if (!flags.canFoFuel) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin FO Fuel / BBM.' } };
    }
    const snap = stores.foStore.getSnapshot();
    const start = typeof args.startDate === 'string' && ISO_DATE_RE.test(args.startDate) ? args.startDate : '';
    const end = typeof args.endDate === 'string' && ISO_DATE_RE.test(args.endDate) ? args.endDate : '';
    const plateQuery = typeof args.plateOrName === 'string' ? args.plateOrName.trim() : '';
    const plateNorm = normalizePlate(plateQuery);

    const filtered = snap.fuelLogs.filter((log) => {
      const logDate = getWitaDateFromIso(log.submittedAt);
      if (start && logDate < start) return false;
      if (end && logDate > end) return false;
      if (plateNorm) {
        const matchP = normalizePlate(log.plateNumber || '').includes(plateNorm);
        const matchN = log.vehicleName.toLowerCase().includes(plateQuery.toLowerCase());
        if (!matchP && !matchN) return false;
      }
      return true;
    });

    const totalLiters = filtered.reduce((acc, l) => acc + (l.liters || 0), 0);
    const totalRp = filtered.reduce((acc, l) => acc + (l.totalAmountIdr || 0), 0);

    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'fo_fuel',
      title: 'Laporan Pengisian BBM Kendaraan',
      subtitle:
        start || end
          ? `Periode ${start ? formatDateIdShort(start) : 'awal'} – ${end ? formatDateIdShort(end) : 'sekarang'}`
          : 'Riwayat pengisian BBM terbaru',
      kpis: [
        { label: 'Total Transaksi', value: String(filtered.length), tone: 'sky' },
        { label: 'Total Liter', value: `${totalLiters.toFixed(1)} L`, tone: 'emerald' },
        { label: 'Total Biaya', value: formatRupiah(totalRp), tone: 'amber' },
      ],
      rows: filtered.slice(0, 8).map((l) => ({
        primary: `${l.vehicleName} (${l.plateNumber || '-'})`,
        secondary: `${formatDateIdShort(getWitaDateFromIso(l.submittedAt))} · Odo ${l.previousKm} → ${l.currentKm} KM · ${l.operatorName}`,
        badge: `${l.liters} L`,
        badgeTone: 'sky',
        meta: formatRupiah(l.totalAmountIdr),
        ...(l.receiptDriveUrl
          ? {
              linkUrl: l.receiptDriveUrl,
              linkLabel: l.receiptDriveUrl.startsWith('/api/aston/photos/') ? 'Lihat Foto' : 'Drive',
            }
          : {}),
      })),
      emptyMessage: 'Belum ada transaksi pengisian BBM yang sesuai filter.',
      navTarget: { tab: 'fo', subTab: 'fuel', label: 'Buka Menu BBM' },
    };

    return {
      modelOutput: {
        count: filtered.length,
        totalLiters: Number(totalLiters.toFixed(2)),
        totalAmountIdr: totalRp,
        recent: filtered.slice(0, 8).map((l) => ({
          date: getWitaDateFromIso(l.submittedAt),
          vehicle: l.vehicleName,
          plate: l.plateNumber,
          km: `${l.previousKm}->${l.currentKm}`,
          liters: l.liters,
          totalRp: l.totalAmountIdr,
          operator: l.operatorName,
        })),
      },
      card,
    };
  }

  if (callName === 'prepare_fo_fuel_log') {
    if (!flags.canFoFuel) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin input BBM.' } };
    }
    const snap = stores.foStore.getSnapshot();
    const vehicles = snap.settings.vehicles;
    const plateOrName = typeof args.plateOrName === 'string' ? args.plateOrName.trim() : '';
    const matchedVehicle = matchVehicle(vehicles, plateOrName);
    const fuelType = matchedVehicle
      ? snap.settings.fuelTypes.find((f) => f.id === matchedVehicle.fuelTypeId) ?? snap.settings.fuelTypes[0]
      : snap.settings.fuelTypes[0];

    const latestFuel = matchedVehicle
      ? snap.fuelLogs.find((l) => l.vehicleId === matchedVehicle.id)
      : undefined;
    const prevKm = matchedVehicle
      ? latestFuel
        ? Math.max(latestFuel.currentKm, matchedVehicle.lastKm)
        : matchedVehicle.lastKm
      : 0;

    const currentKm = Number.isFinite(Number(args.currentKm)) && Number(args.currentKm) > 0
      ? Math.round(Number(args.currentKm))
      : 0;
    const totalAmountIdr = Number.isFinite(Number(args.totalAmountIdr)) && Number(args.totalAmountIdr) > 0
      ? Math.round(Number(args.totalAmountIdr))
      : 0;
    const locationLabel = typeof args.locationLabel === 'string' ? args.locationLabel.trim() : '';

    const warnings: string[] = [];
    const missingFields: string[] = [];
    if (!matchedVehicle) {
      missingFields.push('Kendaraan');
      if (plateOrName) {
        warnings.push(`Plat/nama "${plateOrName}" belum cocok otomatis — pilih kendaraan dari dropdown di bawah.`);
      }
    }
    if (!currentKm) {
      missingFields.push('Odo / KM Saat Ini');
    } else if (matchedVehicle && currentKm < prevKm) {
      warnings.push(`KM saat ini (${currentKm}) lebih kecil dari KM terakhir kendaraan (${prevKm}).`);
    }
    if (!totalAmountIdr) {
      missingFields.push('Total Harga BBM (Rp)');
    }

    const estLiters =
      totalAmountIdr > 0 && fuelType?.pricePerLiter
        ? Math.round((totalAmountIdr / fuelType.pricePerLiter) * 100) / 100
        : 0;

    const pendingAction: AstonPendingAction = {
      id: makeAstonId('act'),
      actionType: 'fo_fuel_log',
      title: 'Konfirmasi Input Bahan Bakar (BBM)',
      subtitle: matchedVehicle
        ? `${matchedVehicle.name} (${matchedVehicle.plateNumber || '-'}) · KM terakhir ${prevKm.toLocaleString('id-ID')}`
        : 'Pilih kendaraan operasional lalu lengkapi detail pengisian BBM.',
      readyToSubmit:
        Boolean(matchedVehicle) &&
        currentKm >= prevKm &&
        currentKm > 0 &&
        totalAmountIdr > 0,
      requiresPhotoHint: !hasPhoto,
      warnings,
      missingFields,
      payload: {
        vehicleId: matchedVehicle?.id || vehicles[0]?.id || '',
        currentKm: currentKm || '',
        totalAmountIdr: totalAmountIdr || '',
        locationLabel: locationLabel || '',
      },
      summaryLine:
        matchedVehicle && estLiters > 0
          ? `Estimasi: ${estLiters} L ${fuelType?.name || 'BBM'} (${formatRupiah(fuelType?.pricePerLiter || 0)}/L)`
          : undefined,
      fields: [
        {
          key: 'vehicleId',
          label: 'Kendaraan / Plat Nomor',
          value: matchedVehicle?.id || vehicles[0]?.id || '',
          editable: true,
          inputType: 'select',
          required: true,
          options: vehicles.map((v) => ({
            value: v.id,
            label: `${v.name} (${v.plateNumber || '-'}) — KM ${v.lastKm}`,
          })),
        },
        {
          key: 'currentKm',
          label: `KM / Odometer Saat Ini${matchedVehicle ? ` (min ${prevKm})` : ''}`,
          value: currentKm ? String(currentKm) : '',
          editable: true,
          inputType: 'number',
          required: true,
        },
        {
          key: 'totalAmountIdr',
          label: 'Total Harga BBM (Rp)',
          value: totalAmountIdr ? String(totalAmountIdr) : '',
          editable: true,
          inputType: 'number',
          required: true,
        },
        {
          key: 'locationLabel',
          label: 'Lokasi / SPBU (opsional)',
          value: locationLabel,
          editable: true,
          inputType: 'text',
        },
      ],
    };

    return {
      modelOutput: {
        prepared: true,
        vehicleFound: Boolean(matchedVehicle),
        matchedVehicle: matchedVehicle ? `${matchedVehicle.name} (${matchedVehicle.plateNumber})` : null,
        previousKm: prevKm,
        currentKm: currentKm || null,
        totalAmountIdr: totalAmountIdr || null,
        estimatedLiters: estLiters,
        hasAttachedPhoto: hasPhoto,
        warnings,
        missingFields,
      },
      pendingAction,
    };
  }

  if (callName === 'get_fo_car_log_report') {
    if (!flags.canFoCarLog) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin FO Car Log.' } };
    }
    const snap = stores.foStore.getSnapshot();
    const start = typeof args.startDate === 'string' && ISO_DATE_RE.test(args.startDate) ? args.startDate : '';
    const end = typeof args.endDate === 'string' && ISO_DATE_RE.test(args.endDate) ? args.endDate : '';
    const plateQuery = typeof args.plateOrName === 'string' ? args.plateOrName.trim() : '';
    const plateNorm = normalizePlate(plateQuery);

    const filtered = snap.carLogs.filter((l) => {
      const d = getWitaDateFromIso(l.submittedAt);
      if (start && d < start) return false;
      if (end && d > end) return false;
      if (plateNorm) {
        if (
          !normalizePlate(l.plateNumber || '').includes(plateNorm) &&
          !l.vehicleName.toLowerCase().includes(plateQuery.toLowerCase())
        ) {
          return false;
        }
      }
      return true;
    });
    const outCount = filtered.filter((l) => l.direction === 'OUT').length;
    const inCount = filtered.filter((l) => l.direction === 'IN').length;

    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'fo_car_log',
      title: 'Laporan Car Log Kendaraan',
      subtitle: `${filtered.length} riwayat terbaru`,
      kpis: [
        { label: 'Total Log', value: String(filtered.length), tone: 'sky' },
        { label: 'Keluar (OUT)', value: String(outCount), tone: 'amber' },
        { label: 'Masuk (IN)', value: String(inCount), tone: 'emerald' },
      ],
      rows: filtered.slice(0, 8).map((l) => ({
        primary: `${l.vehicleName} (${l.plateNumber || '-'})`,
        secondary: `${l.driverName} · Odo ${l.previousKm} → ${l.currentKm} KM${l.notes ? ` · ${l.notes}` : ''}`,
        badge: l.direction,
        badgeTone: l.direction === 'OUT' ? 'amber' : 'emerald',
        meta: getWitaTimeFromIso(l.submittedAt),
      })),
      emptyMessage: 'Belum ada riwayat Car Log yang sesuai filter.',
      navTarget: { tab: 'fo', subTab: 'car-log', label: 'Buka Menu Car Log' },
    };

    return {
      modelOutput: { count: filtered.length, outCount, inCount },
      card,
    };
  }

  if (callName === 'prepare_fo_car_log') {
    if (!flags.canFoCarLog) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin input Car Log.' } };
    }
    const vehicles = stores.foStore.getSnapshot().settings.vehicles;
    const plateOrName = typeof args.plateOrName === 'string' ? args.plateOrName.trim() : '';
    const matchedVehicle = matchVehicle(vehicles, plateOrName);
    const direction = String(args.direction || 'OUT').toUpperCase() === 'IN' ? 'IN' : 'OUT';
    const currentKm = Number.isFinite(Number(args.currentKm)) && Number(args.currentKm) > 0
      ? Math.round(Number(args.currentKm))
      : 0;
    const notes = typeof args.notes === 'string' ? args.notes.trim() : '';
    const prevKm = matchedVehicle?.lastKm ?? 0;

    const warnings: string[] = [];
    const missingFields: string[] = [];
    if (!matchedVehicle) missingFields.push('Kendaraan');
    if (!currentKm) missingFields.push('KM Saat Ini');
    else if (matchedVehicle && currentKm < prevKm) {
      warnings.push(`KM saat ini (${currentKm}) lebih kecil dari KM terakhir (${prevKm}).`);
    }

    const pendingAction: AstonPendingAction = {
      id: makeAstonId('act'),
      actionType: 'fo_car_log',
      title: `Konfirmasi Car Log (${direction === 'OUT' ? 'Keluar' : 'Masuk'})`,
      subtitle: matchedVehicle
        ? `${matchedVehicle.name} (${matchedVehicle.plateNumber || '-'}) · KM terakhir ${prevKm}`
        : 'Pilih kendaraan operasional terlebih dahulu.',
      readyToSubmit: Boolean(matchedVehicle) && currentKm >= prevKm && currentKm > 0,
      warnings,
      missingFields,
      payload: {
        vehicleId: matchedVehicle?.id || vehicles[0]?.id || '',
        direction,
        currentKm: currentKm || '',
        notes,
      },
      fields: [
        {
          key: 'vehicleId',
          label: 'Kendaraan',
          value: matchedVehicle?.id || vehicles[0]?.id || '',
          editable: true,
          inputType: 'select',
          required: true,
          options: vehicles.map((v) => ({
            value: v.id,
            label: `${v.name} (${v.plateNumber || '-'}) — KM ${v.lastKm}`,
          })),
        },
        {
          key: 'direction',
          label: 'Arah',
          value: direction,
          editable: true,
          inputType: 'select',
          required: true,
          options: [
            { value: 'OUT', label: 'OUT (Keluar)' },
            { value: 'IN', label: 'IN (Masuk)' },
          ],
        },
        {
          key: 'currentKm',
          label: 'KM / Odometer Saat Ini',
          value: currentKm ? String(currentKm) : '',
          editable: true,
          inputType: 'number',
          required: true,
        },
        {
          key: 'notes',
          label: 'Tujuan / Catatan',
          value: notes,
          editable: true,
          inputType: 'text',
        },
      ],
    };

    return {
      modelOutput: { prepared: true, matchedVehicle: matchedVehicle?.name || null, direction, currentKm: currentKm || null },
      pendingAction,
    };
  }

  if (callName === 'get_fo_offers_report') {
    if (!flags.canFoOffers) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin Offer Handle.' } };
    }
    const statusFilter =
      args.status === 'pending' || args.status === 'in_progress' || args.status === 'done'
        ? args.status
        : 'all';
    const all = stores.foStore.getSnapshot().offerHandles;
    const filtered = statusFilter === 'all' ? all : all.filter((o) => o.status === statusFilter);
    const pending = all.filter((o) => o.status === 'pending').length;
    const inProg = all.filter((o) => o.status === 'in_progress').length;
    const done = all.filter((o) => o.status === 'done').length;

    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'fo_offers',
      title: 'Laporan Offer Handle Tamu',
      subtitle: statusFilter === 'all' ? 'Semua status permintaan tamu' : `Filter status: ${statusFilter}`,
      kpis: [
        { label: 'Pending', value: String(pending), tone: pending > 0 ? 'amber' : 'default' },
        { label: 'Proses', value: String(inProg), tone: 'sky' },
        { label: 'Done', value: String(done), tone: 'emerald' },
      ],
      rows: filtered.slice(0, 8).map((o) => ({
        primary: `${o.roomNumber ? `Kamar ${o.roomNumber}` : ''}${o.roomNumber && o.guestName ? ' · ' : ''}${o.guestName || ''}`,
        secondary: `${o.detail} (${o.department})`,
        badge: o.status.toUpperCase(),
        badgeTone: o.status === 'done' ? 'emerald' : o.status === 'in_progress' ? 'sky' : 'amber',
        meta: o.priority,
      })),
      emptyMessage: 'Tidak ada Offer Handle pada filter ini.',
      navTarget: { tab: 'fo', subTab: 'offer-handle', label: 'Buka Offer Handle' },
    };

    return { modelOutput: { pending, inProgress: inProg, done, count: filtered.length }, card };
  }

  if (callName === 'prepare_fo_offer_handle') {
    if (!flags.canFoOffers) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin input Offer Handle.' } };
    }
    const settings = stores.foStore.getSnapshot().settings;
    const roomNumber = typeof args.roomNumber === 'string' ? args.roomNumber.trim() : '';
    const guestName = typeof args.guestName === 'string' ? args.guestName.trim() : '';
    const detail = typeof args.detail === 'string' ? args.detail.trim() : '';
    const department =
      typeof args.department === 'string' && args.department.trim()
        ? args.department.trim()
        : settings.departments[0] || 'Front Office';
    const priority =
      typeof args.priority === 'string' && args.priority.trim()
        ? args.priority.trim()
        : settings.priorities[1] || 'Normal';

    const missingFields: string[] = [];
    if (!roomNumber && !guestName) missingFields.push('No. Kamar atau Nama Tamu');
    if (!detail) missingFields.push('Detail Permintaan');

    const pendingAction: AstonPendingAction = {
      id: makeAstonId('act'),
      actionType: 'fo_offer_handle',
      title: 'Konfirmasi Offer Handle Baru',
      subtitle: 'Pastikan detail permintaan tamu sudah sesuai.',
      readyToSubmit: Boolean((roomNumber || guestName) && detail),
      warnings: [],
      missingFields,
      payload: { roomNumber, guestName, detail, department, priority },
      fields: [
        { key: 'roomNumber', label: 'Nomor Kamar', value: roomNumber, editable: true, inputType: 'text' },
        { key: 'guestName', label: 'Nama Tamu', value: guestName, editable: true, inputType: 'text' },
        { key: 'detail', label: 'Detail Permintaan', value: detail, editable: true, inputType: 'text', required: true },
        {
          key: 'department',
          label: 'Departemen',
          value: department,
          editable: true,
          inputType: 'select',
          options: settings.departments.map((d) => ({ value: d, label: d })),
        },
        {
          key: 'priority',
          label: 'Prioritas',
          value: priority,
          editable: true,
          inputType: 'select',
          options: settings.priorities.map((p) => ({ value: p, label: p })),
        },
      ],
    };

    return { modelOutput: { prepared: true, missingFields }, pendingAction };
  }

  if (callName === 'get_fo_car_checklist_report') {
    if (!flags.canFoChecklist) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin FO Car Checklist.' } };
    }
    const snap = stores.foStore.getSnapshot();
    const dateFilter = typeof args.date === 'string' && ISO_DATE_RE.test(args.date) ? args.date : '';
    const plateQuery = typeof args.plateOrName === 'string' ? args.plateOrName.trim() : '';
    const plateNorm = normalizePlate(plateQuery);
    const filtered = (snap.carChecklists || []).filter((c) => {
      if (dateFilter && c.checkDate !== dateFilter) return false;
      if (plateNorm) {
        const mp = normalizePlate(c.plateNumber || '').includes(plateNorm);
        const mn = (c.carType || '').toLowerCase().includes(plateQuery.toLowerCase());
        if (!mp && !mn) return false;
      }
      return true;
    });

    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'fo_car_checklist',
      title: 'Laporan Car Checklist Kendaraan',
      subtitle: dateFilter ? formatDateIdShort(dateFilter) : `${filtered.length} pemeriksaan terbaru`,
      kpis: [
        { label: 'Total Cek', value: String(filtered.length), tone: 'sky' },
      ],
      rows: filtered.slice(0, 8).map((c) => {
        const values = Object.values(c.items || {});
        const badCount = values.filter((v) => v === 'Poor' || v === 'Add').length;
        return {
          primary: `${c.carType || 'Kendaraan'} (${c.plateNumber || '-'})`,
          secondary: `${formatDateIdShort(c.checkDate)} · Shift ${c.timeCheck} · KM ${c.actualKm.toLocaleString('id-ID')} · Fuel ${c.fuelMeter} · ${c.inspectorName}`,
          badge: badCount > 0 ? `${badCount} Catatan` : 'Lengkap',
          badgeTone: badCount > 0 ? 'amber' : 'emerald',
        };
      }),
      emptyMessage: 'Belum ada data Car Checklist sesuai filter.',
      navTarget: { tab: 'fo', subTab: 'car-checklist', label: 'Buka Car Checklist' },
    };

    return {
      modelOutput: { count: filtered.length, recent: filtered.slice(0, 6).map((c) => ({ plate: c.plateNumber, date: c.checkDate, km: c.actualKm, fuel: c.fuelMeter, inspector: c.inspectorName })) },
      card,
    };
  }

  if (callName === 'get_workorders_report') {
    if (!flags.canWorkOrder) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin Work Order.' } };
    }
    const statusFilter =
      args.status === 'pending' || args.status === 'in_progress' || args.status === 'done'
        ? args.status
        : 'all';
    const deptFilter = typeof args.department === 'string' ? args.department.trim().toLowerCase() : '';
    const all = stores.foStore.getWorkOrdersSnapshot().workOrders;
    const filtered = all.filter((w) => {
      if (statusFilter !== 'all' && w.status !== statusFilter) return false;
      if (deptFilter && !w.department.toLowerCase().includes(deptFilter)) return false;
      return true;
    });
    const pending = all.filter((w) => w.status === 'pending').length;
    const inProg = all.filter((w) => w.status === 'in_progress').length;
    const done = all.filter((w) => w.status === 'done').length;

    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'workorder',
      title: 'Laporan Work Order',
      subtitle: `${filtered.length} tiket sesuai filter`,
      kpis: [
        { label: 'Pending', value: String(pending), tone: pending > 0 ? 'amber' : 'default' },
        { label: 'Proses', value: String(inProg), tone: 'sky' },
        { label: 'Done', value: String(done), tone: 'emerald' },
      ],
      rows: filtered.slice(0, 8).map((w) => ({
        primary: w.title || w.detail.slice(0, 50),
        secondary: `${w.roomNumber ? `Area ${w.roomNumber} · ` : ''}${w.department} · oleh ${w.createdByName}`,
        badge: w.status.toUpperCase(),
        badgeTone: w.status === 'done' ? 'emerald' : w.status === 'in_progress' ? 'sky' : 'amber',
        meta: w.priority,
      })),
      emptyMessage: 'Tidak ada Work Order sesuai filter.',
      navTarget: { tab: 'workorder', label: 'Buka Work Order' },
    };

    return { modelOutput: { pending, inProgress: inProg, done, count: filtered.length }, card };
  }

  if (callName === 'prepare_work_order') {
    if (!flags.canWorkOrder) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin membuat Work Order.' } };
    }
    const woSnap = stores.foStore.getWorkOrdersSnapshot();
    const roomNumber = typeof args.roomNumber === 'string' ? args.roomNumber.trim() : '';
    const title = typeof args.title === 'string' ? args.title.trim() : '';
    const detail = typeof args.detail === 'string' ? args.detail.trim() : '';
    const rawDept = typeof args.department === 'string' ? args.department.trim() : '';
    const matchedDept =
      woSnap.departments.find((d) => d.toLowerCase().includes(rawDept.toLowerCase())) ||
      rawDept ||
      woSnap.departments[0] ||
      'Engineering';
    const priority =
      typeof args.priority === 'string' && args.priority.trim()
        ? args.priority.trim()
        : woSnap.priorities[1] || 'Normal';

    const pendingAction: AstonPendingAction = {
      id: makeAstonId('act'),
      actionType: 'work_order',
      title: 'Konfirmasi Buat Work Order Baru',
      subtitle: 'Notifikasi otomatis akan dikirim ke departemen tujuan.',
      readyToSubmit: Boolean(detail && matchedDept),
      warnings: [],
      missingFields: detail ? [] : ['Detail Pekerjaan'],
      payload: { roomNumber, title: title || detail.slice(0, 60), detail, department: matchedDept, priority },
      fields: [
        { key: 'title', label: 'Judul Singkat', value: title || detail.slice(0, 60), editable: true, inputType: 'text' },
        { key: 'roomNumber', label: 'Kamar / Area', value: roomNumber, editable: true, inputType: 'text' },
        { key: 'detail', label: 'Detail Pekerjaan', value: detail, editable: true, inputType: 'text', required: true },
        {
          key: 'department',
          label: 'Departemen Tujuan',
          value: matchedDept,
          editable: true,
          inputType: 'select',
          required: true,
          options: woSnap.departments.map((d) => ({ value: d, label: d })),
        },
        {
          key: 'priority',
          label: 'Prioritas',
          value: priority,
          editable: true,
          inputType: 'select',
          options: woSnap.priorities.map((p) => ({ value: p, label: p })),
        },
      ],
    };

    return { modelOutput: { prepared: true, department: matchedDept, priority }, pendingAction };
  }

  if (callName === 'get_meal_report') {
    if (!flags.canMeal) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin Meal.' } };
    }
    const targetDate = sanitizeDateParam(args.date, now.date);
    const snap = stores.mealStore.getSnapshotForActor(
      { userKey: user.userKey, displayName: user.name, department: user.department },
      {
        isStaff: true,
        isCanteen: flags.canMealCanteen,
        isHr: flags.canMealHr,
      }
    );

    if (flags.canMealHr) {
      const list = (snap.attendances || []).filter((a) => a.mealDate === targetDate);
      const bySec = new Map<string, number>();
      for (const a of list) bySec.set(a.sectionName, (bySec.get(a.sectionName) || 0) + 1);
      const card: AstonReportCard = {
        id: makeAstonId('card'),
        kind: 'meal',
        title: `Rekap Meal Karyawan · ${formatDateIdShort(targetDate)}`,
        subtitle: 'Ringkasan absensi kantin (Akses HR)',
        kpis: [
          { label: 'Total Makan', value: `${list.length} porsi`, tone: 'emerald' },
          { label: 'Total Sesi', value: String(bySec.size), tone: 'sky' },
        ],
        rows: Array.from(bySec.entries()).map(([name, cnt]) => ({
          primary: name,
          badge: `${cnt} orang`,
          badgeTone: 'emerald',
        })),
        emptyMessage: `Belum ada absensi makan pada ${formatDateIdShort(targetDate)}.`,
        navTarget: { tab: 'meal', label: 'Buka Menu Meal' },
      };
      return { modelOutput: { date: targetDate, total: list.length, bySection: Object.fromEntries(bySec) }, card };
    }

    const mine = (snap.myAttendances || []).filter((a) => a.mealDate === targetDate);
    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'meal',
      title: `Riwayat Makan Saya · ${formatDateIdShort(targetDate)}`,
      subtitle: user.name,
      kpis: [{ label: 'Status Scan', value: mine.length > 0 ? `${mine.length}x` : 'Belum', tone: mine.length > 0 ? 'emerald' : 'default' }],
      rows: mine.map((m) => ({
        primary: m.sectionName,
        secondary: `Scan pukul ${m.mealTime} WITA`,
        badge: 'Tercatat',
        badgeTone: 'emerald',
      })),
      emptyMessage: `Anda belum melakukan scan makan pada ${formatDateIdShort(targetDate)}.`,
      navTarget: { tab: 'meal', label: 'Buka Menu Meal' },
    };
    return { modelOutput: { date: targetDate, myMealCount: mine.length }, card };
  }

  if (callName === 'get_sales_report') {
    if (!flags.canSales) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin Sales Call.' } };
    }
    const targetDate = typeof args.date === 'string' && ISO_DATE_RE.test(args.date) ? args.date : '';
    const calls = stores.salesStore.listCalls({
      actorKey: user.userKey,
      isAdmin: flags.canSalesAdmin,
    });
    const filtered = targetDate
      ? calls.filter((c) => getWitaDateFromIso(c.capturedAt) === targetDate)
      : calls;

    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'sales',
      title: flags.canSalesAdmin ? 'Laporan Sales Call Tim' : 'Riwayat Sales Call Saya',
      subtitle: targetDate ? formatDateIdShort(targetDate) : 'Kunjungan terbaru',
      kpis: [{ label: 'Total Kunjungan', value: String(filtered.length), tone: 'sky' }],
      rows: filtered.slice(0, 8).map((c) => ({
        primary: c.clientLocation,
        secondary: `${c.salesName}${c.contactPerson ? ` · PIC: ${c.contactPerson}` : ''}`,
        meta: c.capturedTimeWita,
      })),
      emptyMessage: 'Belum ada data Sales Call.',
      navTarget: { tab: 'sales', label: 'Buka Menu Sales' },
    };
    return { modelOutput: { count: filtered.length, isAdminView: flags.canSalesAdmin }, card };
  }

  if (callName === 'get_tv_status_report') {
    if (!flags.canDashboardTv || !stores.fleetStore) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin Dashboard TV.' } };
    }
    const snap = stores.fleetStore.getSnapshot();
    const online = snap.devices.filter((d) => d.status === 'online').length;
    const offline = snap.devices.length - online;
    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'tv_status',
      title: 'Status Armada TV Kamar',
      subtitle: `${snap.devices.length} perangkat terdaftar`,
      kpis: [
        { label: 'Online', value: String(online), tone: 'emerald' },
        { label: 'Offline', value: String(offline), tone: offline > 0 ? 'rose' : 'default' },
      ],
      rows: snap.devices.slice(0, 8).map((d) => ({
        primary: d.name || d.location || d.id,
        secondary: [d.location, d.model, d.network?.ipAddress].filter(Boolean).join(' · ') || '-',
        badge: d.status === 'online' ? 'Online' : 'Offline',
        badgeTone: d.status === 'online' ? 'emerald' : 'rose',
      })),
      emptyMessage: 'Belum ada perangkat TV yang terdaftar.',
      navTarget: { tab: 'it', subTab: 'dashboard-tv', label: 'Buka Dashboard TV' },
    };
    return { modelOutput: { total: snap.devices.length, online, offline }, card };
  }

  if (callName === 'get_signage_report') {
    if (!flags.canSignage || !stores.signageSnapshot) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin Digital Signage.' } };
    }
    const { screens, events } = stores.signageSnapshot;
    const activeScreens = screens.filter((s) => s.isEnabled).length;
    const activeEvents = events.filter((e) => e.isEnabled).length;
    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'signage',
      title: 'Laporan Digital Signage TV',
      subtitle: `${screens.length} layar · ${events.length} jadwal event`,
      kpis: [
        { label: 'Layar Aktif', value: `${activeScreens}/${screens.length}`, tone: 'emerald' },
        { label: 'Event Aktif', value: `${activeEvents}/${events.length}`, tone: 'sky' },
      ],
      rows: [
        ...screens.slice(0, 5).map((s) => ({
          primary: s.screenName,
          secondary: `${s.location} · /tv/${s.slug}`,
          badge: s.isEnabled ? 'Aktif' : 'Off',
          badgeTone: s.isEnabled ? ('emerald' as const) : ('default' as const),
        })),
        ...events.slice(0, 4).map((e) => ({
          primary: `Event: ${e.title}`,
          secondary: `${e.startDate || '-'} s/d ${e.endDate || '-'}${e.startTime ? ` (${e.startTime}–${e.endTime || '-'})` : ''}`,
          badge: e.isEnabled ? 'Tayang' : 'Pause',
          badgeTone: e.isEnabled ? ('sky' as const) : ('amber' as const),
        })),
      ],
      emptyMessage: 'Belum ada layar atau event signage terdaftar.',
      navTarget: { tab: 'it', subTab: 'signage', label: 'Buka Signage' },
    };
    return {
      modelOutput: {
        totalScreens: screens.length,
        activeScreens,
        totalEvents: events.length,
        activeEvents,
      },
      card,
    };
  }

  if (callName === 'run_speedtest') {
    if (!flags.canSpeedtest) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin Speed Test.' } };
    }
    const pref = typeof args.serverPreference === 'string' ? args.serverPreference.trim() : 'auto';
    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'speedtest_live',
      title: 'Speed Test Internet Langsung',
      subtitle: pref && pref !== 'auto' ? `Preferensi server: ${pref}` : 'Otomatis memilih server terdekat',
      kpis: [],
      rows: [],
      footerNote: pref,
      navTarget: { tab: 'it', subTab: 'it-speedtest', label: 'Buka Speedtest' },
    };
    return {
      modelOutput: {
        liveCardStarted: true,
        serverPreference: pref,
        note: 'Kartu Speed Test interaktif sedang dijalankan langsung pada perangkat pengguna untuk mengukur Ping, Jitter, Download, dan Upload secara real-time.',
      },
      card,
    };
  }

  if (callName === 'check_signal_quality') {
    if (!flags.canWifi) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin WiFi / Cek Sinyal.' } };
    }
    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'signal_live',
      title: 'Cek Kualitas Sinyal WiFi',
      subtitle: 'Pengukuran langsung dari perangkat pengguna',
      kpis: [],
      rows: [],
      navTarget: { tab: 'it', subTab: 'it-wifi', label: 'Buka WiFi Signal' },
    };
    return {
      modelOutput: {
        liveCardStarted: true,
        note: 'Kartu analisis sinyal WiFi interaktif ditampilkan dan langsung mengukur kualitas sinyal dari perangkat pengguna (hardware RSSI di Android APK atau estimasi latency/jitter/packet loss di browser).',
      },
      card,
    };
  }

  if (callName === 'get_remote_hosts_status') {
    if (!flags.canRemote) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin Remote Desk.' } };
    }
    const list = stores.remoteDirectory ?? [];
    const online = list.filter((d) => d.online).length;
    const hosting = list.filter((d) => d.isHosting).length;
    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'remote_hosts',
      title: 'Status Perangkat Remote Desk',
      subtitle: `${list.length} host terdaftar di direktori`,
      kpis: [
        { label: 'Online', value: String(online), tone: 'emerald' },
        { label: 'Hosting', value: String(hosting), tone: 'sky' },
      ],
      rows: list.slice(0, 8).map((d) => ({
        primary: d.deviceName || d.deskId,
        secondary: `ID ${d.deskId} · ${d.osName || 'OS'}${d.autoAccept ? ' · Auto-Accept' : ''}`,
        badge: d.isHosting ? 'Hosting' : d.online ? 'Online' : 'Offline',
        badgeTone: d.isHosting ? 'sky' : d.online ? 'emerald' : 'default',
      })),
      emptyMessage: 'Belum ada perangkat Remote Desk yang online atau terdaftar.',
      navTarget: { tab: 'it', subTab: 'remote', label: 'Buka Remote Desk' },
    };
    return { modelOutput: { total: list.length, online, hosting }, card };
  }

  if (callName === 'get_users_access_report') {
    if (!flags.canUsers || !stores.usersSummary) {
      return { modelOutput: { error: 'Akses ditolak: akun tidak memiliki izin Manajemen User.' } };
    }
    const filter = typeof args.filter === 'string' ? args.filter.toLowerCase() : 'all';
    const { users, pendingRequests } = stores.usersSummary;
    const activeUsers = users.filter((u) => u.isActive).length;
    const pendingList = pendingRequests.filter((r) => r.status === 'pending');

    const rows: AstonReportRow[] = [];
    if (filter === 'pending' || filter === 'all') {
      for (const req of pendingList.slice(0, 6)) {
        rows.push({
          primary: `Permintaan: ${req.displayName}`,
          secondary: `Dept: ${req.department || '-'}`,
          badge: 'Pending',
          badgeTone: 'amber',
        });
      }
    }
    if (filter !== 'pending') {
      for (const u of users.slice(0, 8)) {
        rows.push({
          primary: u.displayName || u.username || u.id,
          secondary: `${u.department || '-'} · ${u.isOwner ? 'Owner' : `${u.permissions.length} izin`}`,
          badge: u.isActive ? 'Aktif' : 'Nonaktif',
          badgeTone: u.isActive ? 'emerald' : 'rose',
        });
      }
    }

    const card: AstonReportCard = {
      id: makeAstonId('card'),
      kind: 'users_access',
      title: 'Manajemen Akun & Akses User',
      subtitle: `${users.length} akun · ${pendingList.length} permintaan baru`,
      kpis: [
        { label: 'User Aktif', value: `${activeUsers}/${users.length}`, tone: 'emerald' },
        { label: 'Pending Akses', value: String(pendingList.length), tone: pendingList.length > 0 ? 'amber' : 'default' },
      ],
      rows: rows.slice(0, 10),
      emptyMessage: 'Tidak ada data user sesuai filter.',
      navTarget: { tab: 'it', subTab: 'users', label: 'Buka Manajemen User' },
    };
    return {
      modelOutput: {
        totalUsers: users.length,
        activeUsers,
        pendingAccessRequests: pendingList.length,
      },
      card,
    };
  }

  return { modelOutput: { error: `Tool tidak dikenali: ${callName}` } };
}

export async function runAstonChat(params: {
  apiKey: string;
  user: AstonUserContext;
  stores: AstonStores;
  messages: AstonChatMessageInput[];
  photoDataUrl?: string;
  photoFileName?: string;
}): Promise<AstonChatResult> {
  const apiKey = (params.apiKey || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Asisten AI Aston memerlukan GEMINI_API_KEY. Silakan periksa pengaturan API key di panel Settings > Secrets.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const cleanMessages = params.messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
    .slice(-12)
    .map((m) => ({
      role: m.role,
      text: m.text.trim().slice(0, 2000),
    }));

  const hasPhoto = Boolean(params.photoDataUrl && params.photoDataUrl.trim().startsWith('data:image/'));
  let photoBlock: { type: 'image'; mime_type: string; data: string } | null = null;
  if (hasPhoto && params.photoDataUrl) {
    const decoded = decodeAstonPhotoDataUrl(params.photoDataUrl);
    photoBlock = {
      type: 'image',
      mime_type: decoded.mimeType,
      data: decoded.base64,
    };
  }

  const tools = buildToolsForUser(params.user);
  const systemInstruction = buildSystemInstruction(params.user, params.stores, hasPhoto);

  // Build stateless input history with user_input / model_output turns
  const historyBlocks: unknown[] = [];
  for (let i = 0; i < cleanMessages.length; i += 1) {
    const msg = cleanMessages[i];
    const isLastUser = i === cleanMessages.length - 1 && msg.role === 'user';
    if (msg.role === 'user') {
      const content: unknown[] = [];
      if (isLastUser && photoBlock) {
        content.push(photoBlock);
      }
      content.push({ type: 'text', text: msg.text });
      historyBlocks.push({ type: 'user_input', content });
    } else {
      historyBlocks.push({
        type: 'model_output',
        content: [{ type: 'text', text: msg.text }],
      });
    }
  }

  if (historyBlocks.length === 0 && photoBlock) {
    historyBlocks.push({
      type: 'user_input',
      content: [photoBlock, { type: 'text', text: 'Tolong bantu periksa foto ini.' }],
    });
  }

  const cards: AstonReportCard[] = [];
  const pendingActions: AstonPendingAction[] = [];
  const modelName = 'gemini-helium';

  let conversationInput: unknown[] = historyBlocks;
  let finalReply = '';

  for (let round = 0; round < 3; round += 1) {
    const interaction = await ai.interactions.create({
      model: modelName,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      input: conversationInput as any,
      system_instruction: systemInstruction,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      tools: tools as any,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const steps = interaction.steps ?? [];
    const functionCalls = steps.filter(
      (s): s is Extract<typeof s, { type: 'function_call' }> => s.type === 'function_call'
    );

    if (functionCalls.length === 0) {
      finalReply = (interaction.output_text || '').trim();
      break;
    }

    const resultSteps = functionCalls.map((call) => {
      const executed = executeAstonTool(
        call.name,
        call.arguments,
        params.user,
        params.stores,
        hasPhoto
      );
      if (executed.card) cards.push(executed.card);
      if (executed.pendingAction) pendingActions.push(executed.pendingAction);
      return {
        type: 'function_result' as const,
        call_id: call.id,
        name: call.name,
        result: JSON.stringify(executed.modelOutput),
      };
    });

    conversationInput = [...conversationInput, ...steps, ...resultSteps];
    if (interaction.output_text && round === 2) {
      finalReply = interaction.output_text.trim();
    }
  }

  if (!finalReply) {
    if (pendingActions.length > 0) {
      finalReply =
        'Siap! Aston sudah menyiapkan draf konfirmasi di bawah ini. Silakan periksa kembali datanya lalu tekan **Simpan Sekarang**.';
    } else if (cards.length > 0) {
      finalReply = 'Berikut laporan yang Aston temukan sesuai hak akses akun Anda.';
    } else {
      finalReply = 'Maaf, Aston belum bisa memproses permintaan itu. Coba ulangi dengan kalimat lebih spesifik ya.';
    }
  }

  return {
    reply: finalReply,
    cards,
    pendingActions,
    suggestions: buildPersonalizedSuggestions(params.user),
    modelUsed: modelName,
  };
}
