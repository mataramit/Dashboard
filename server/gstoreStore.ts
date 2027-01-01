import fs from 'node:fs';
import path from 'node:path';
import {
  callGoogleAppsScript,
  sanitizeStoredSheetsSync,
  toPublicSheetsSync,
  validateGoogleAppsScriptUrl,
  type SheetsSyncPublicConfig,
  type SheetsSyncStoredConfig,
} from './appsScriptSync';

export interface GStoreActor {
  userKey: string;
  displayName: string;
  department: string;
}

export type GStoreStockStatus = 'safe' | 'low' | 'out';

export interface GStoreItem {
  id: string;
  name: string;
  normalizedName: string;
  qty: number;
  /** Optional minimum stock limit (`null` means no limit configured). */
  minLimit: number | null;
  /** Computed server-side: `out` (qty===0), `low` (qty>0 && qty<=minLimit), else `safe`. */
  stockStatus?: GStoreStockStatus;
  lastInDate?: string;
  lastOutDate?: string;
  createdAt: string;
  updatedAt: string;
  updatedAtWita?: string;
  updatedByName: string;
  updatedByDepartment?: string;
  updatedByKey?: string;
}

export type GStoreLogAction = 'in' | 'out' | 'adjust' | 'delete' | 'restock_request';
export type GStoreLogSource = 'manual' | 'doc_pr_po' | 'doc_sr' | 'qr';

export interface GStoreLog {
  id: string;
  action: GStoreLogAction;
  source: GStoreLogSource;
  transactionDate?: string;
  itemId: string;
  itemName: string;
  delta: number;
  qtyAfter: number;
  actorKey: string;
  actorName: string;
  actorDepartment: string;
  note?: string;
  timestamp: string;
  timeWita: string;
  isAfterHours?: boolean;
}

export interface GStoreLowStockAlert {
  itemId: string;
  itemName: string;
  qty: number;
  minLimit: number;
  stockStatus: 'low' | 'out';
  cooldownActive: boolean;
  lastAlertAt?: string;
}

export interface GStoreDatabaseState {
  version: number;
  items: GStoreItem[];
  logs: GStoreLog[];
  lowStockAlertSentAt?: Record<string, string>;
  sheetsSync?: SheetsSyncStoredConfig;
}

export interface GStoreSnapshot {
  todayDate: string;
  isAfterHoursNow: boolean;
  items: GStoreItem[];
  logs: GStoreLog[];
  lowStockAlerts: GStoreLowStockAlert[];
  summary: {
    totalItems: number;
    totalQty: number;
    todayInQty: number;
    todayOutQty: number;
    afterHoursOutCount: number;
    lowStockCount: number;
    outWithLimitCount: number;
    outNoLimitCount: number;
  };
  sheetsSync?: SheetsSyncPublicConfig;
}

export interface GStoreBatchEntry {
  name: string;
  qty: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'gstore.json');
const DEFAULT_GSTORE_SHEETS_URL =
  'https://script.google.com/macros/s/AKfycbyRq0C1rOQxgA261IQM_aQp0fL2k6cQpPfwuoygOG--Xhbiaf99ECOjrQAlhFRxems__w/exec';
const MAX_ITEMS = 1200;
const MAX_LOGS = 1500;
export const GSTORE_LOW_STOCK_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours anti-spam cooldown

export function computeGStoreStockStatus(
  qty: number,
  minLimit: number | null | undefined
): GStoreStockStatus {
  const safeQty = Number.isFinite(qty) ? qty : 0;
  if (safeQty <= 0) return 'out';
  if (typeof minLimit === 'number' && Number.isFinite(minLimit) && minLimit >= 0 && safeQty <= minLimit) {
    return 'low';
  }
  return 'safe';
}

export function sanitizeMinLimit(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.min(999_999, Math.round(num * 100) / 100);
}

function formatDateIdFromIso(isoDate?: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '-';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

function sanitizeTransactionDate(raw: unknown, fallbackDateStr: string): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return fallbackDateStr;
}

function randomId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

export function getGStoreWitaNow(date: Date = new Date()): {
  dateStr: string;
  timeStr: string;
  hour: number;
  iso: string;
} {
  const iso = date.toISOString();
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Makassar',
    hour: '2-digit',
    hour12: false,
  }).format(date);
  const hourParsed = Number.parseInt(hourStr, 10);
  const hour = Number.isFinite(hourParsed) ? hourParsed % 24 : 0;
  const timeStr = `${new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)} WITA`;
  return { dateStr, timeStr, hour, iso };
}

/** After-hours checkout window: 19:00 WITA through 07:59 WITA (19:00–08:00). */
export function isGStoreAfterHoursWita(date: Date = new Date()): boolean {
  const { hour } = getGStoreWitaNow(date);
  return hour >= 19 || hour < 8;
}

export function normalizeGStoreItemName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isGStoreDefaultNoticeUser(user: {
  isOwner?: boolean;
  isActive?: boolean;
  permissions: string[];
}): boolean {
  if (user.isActive === false) return false;
  if (user.isOwner) return true;
  return (
    user.permissions.includes('finance-gstore-in') ||
    user.permissions.includes('finance-gstore-out') ||
    user.permissions.includes('finance-gstore-adjust')
  );
}

export function buildGStoreOutNoticeMessage(params: {
  items: GStoreBatchEntry[];
  actorName: string;
  actorDepartment: string;
  timeWita: string;
  transactionDate?: string;
  viaQr: boolean;
  afterHours: boolean;
  note?: string;
}): string {
  const header = params.afterHours
    ? '*PEMBERITAHUAN GSTORE — AMBIL BARANG (19:00–08:00)*'
    : '*PEMBERITAHUAN GSTORE — AMBIL BARANG (SCAN QR)*';
  const lines = [
    header,
    `Pengambil  : *${params.actorName}* (${params.actorDepartment || '-'})`,
    ...(params.transactionDate
      ? [`Tgl Keluar : *${formatDateIdFromIso(params.transactionDate)}*`]
      : []),
    `Waktu Input: ${params.timeWita}`,
    `Metode     : ${params.viaQr ? 'Scan QR Code GStore' : 'Input Langsung'}`,
    '',
    'Daftar Barang Keluar:',
  ];
  for (const it of params.items.slice(0, 30)) {
    lines.push(`• ${it.name} — Qty: *${it.qty}*`);
  }
  if (params.items.length > 30) {
    lines.push(`...dan ${params.items.length - 30} item lainnya.`);
  }
  if (params.note) {
    lines.push('', `Catatan: ${params.note}`);
  }
  lines.push('', 'Pesan ini hanya sebagai pemberitahuan (tanpa perlu approval).');
  return lines.join('\n');
}

export function buildGStoreOutNoticeHtml(params: {
  items: GStoreBatchEntry[];
  actorName: string;
  actorDepartment: string;
  timeWita: string;
  transactionDate?: string;
  viaQr: boolean;
  afterHours: boolean;
  note?: string;
  portalUrl?: string;
}): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const rowsHtml = params.items
    .map(
      (it, idx) =>
        `<tr>
          <td style="padding:8px;border:1px solid #cbd5e1;text-align:center;">${idx + 1}</td>
          <td style="padding:8px;border:1px solid #cbd5e1;">${esc(it.name)}</td>
          <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;font-weight:700;">${it.qty}</td>
        </tr>`
    )
    .join('');
  return `
  <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;color:#0f172a;">
    <h2 style="margin:0 0 8px;color:#0E2242;">${params.afterHours ? 'Pemberitahuan GStore — Pengeluaran Barang (19:00–08:00)' : 'Pemberitahuan GStore — Pengeluaran Barang (QR)'}</h2>
    <p style="margin:0 0 12px;font-size:13px;color:#334155;">
      <strong>Pengambil:</strong> ${esc(params.actorName)} (${esc(params.actorDepartment || '-')})<br/>
      ${params.transactionDate ? `<strong>Tgl Keluar Fisik:</strong> ${esc(formatDateIdFromIso(params.transactionDate))}<br/>` : ''}
      <strong>Waktu Input:</strong> ${esc(params.timeWita)}<br/>
      <strong>Metode:</strong> ${params.viaQr ? 'Scan QR Code GStore' : 'Input Langsung'}
    </p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;">
      <thead>
        <tr style="background:#0E2242;color:#fff;">
          <th style="padding:8px;border:1px solid #0E2242;width:44px;">No</th>
          <th style="padding:8px;border:1px solid #0E2242;text-align:left;">Nama Item / Artikel</th>
          <th style="padding:8px;border:1px solid #0E2242;width:80px;text-align:right;">Qty</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    ${params.note ? `<p style="margin:12px 0 0;font-size:12px;color:#475569;"><strong>Catatan:</strong> ${esc(params.note)}</p>` : ''}
    <p style="margin:14px 0 0;font-size:12px;color:#64748b;">Pesan ini hanya sebagai pemberitahuan otomatis (tidak memerlukan approval).${params.portalUrl ? ` <a href="${esc(params.portalUrl)}">Buka Aplikasi</a>` : ''}</p>
  </div>`;
}

function resolveDefaultGStoreSheetsSync(
  raw?: Partial<SheetsSyncStoredConfig>
): SheetsSyncStoredConfig {
  const sanitized = sanitizeStoredSheetsSync(raw);
  if (sanitized.scriptUrl) return sanitized;
  return sanitizeStoredSheetsSync({
    ...sanitized,
    enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : true,
    scriptUrl: DEFAULT_GSTORE_SHEETS_URL,
  });
}

function createEmptyState(): GStoreDatabaseState {
  return {
    version: 1,
    items: [],
    logs: [],
    lowStockAlertSentAt: {},
    sheetsSync: resolveDefaultGStoreSheetsSync(undefined),
  };
}

function assertValidActor(actor: GStoreActor): GStoreActor {
  const userKey = sanitizeText(actor?.userKey, 160);
  const displayName = sanitizeText(actor?.displayName, 120);
  const department = sanitizeText(actor?.department, 80) || '-';
  if (!userKey || !displayName) {
    throw new Error(
      'Identitas pengguna tidak valid. Silakan login ulang sebelum menyimpan data GStore.'
    );
  }
  return { userKey, displayName, department };
}

function normalizeGStoreItem(raw: unknown): GStoreItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeText(obj.id, 80);
  const name = sanitizeText(obj.name, 160);
  if (!id || !name) return null;
  const qtyNum = Number(obj.qty);
  const qty = Number.isFinite(qtyNum) && qtyNum >= 0 ? Math.round(qtyNum * 100) / 100 : 0;
  const minLimit = sanitizeMinLimit(obj.minLimit ?? obj.min_limit);
  const updatedAt = sanitizeText(obj.updatedAt, 60) || new Date().toISOString();
  const createdAt = sanitizeText(obj.createdAt, 60) || updatedAt;
  return {
    id,
    name,
    normalizedName: sanitizeText(obj.normalizedName, 160) || normalizeGStoreItemName(name),
    qty,
    minLimit,
    stockStatus: computeGStoreStockStatus(qty, minLimit),
    lastInDate: /^\d{4}-\d{2}-\d{2}$/.test(String(obj.lastInDate || ''))
      ? String(obj.lastInDate)
      : undefined,
    lastOutDate: /^\d{4}-\d{2}-\d{2}$/.test(String(obj.lastOutDate || ''))
      ? String(obj.lastOutDate)
      : undefined,
    createdAt,
    updatedAt,
    updatedAtWita: sanitizeText(obj.updatedAtWita, 60) || undefined,
    updatedByName: sanitizeText(obj.updatedByName, 120) || 'Tidak tercatat',
    updatedByDepartment: sanitizeText(obj.updatedByDepartment, 80) || undefined,
    updatedByKey: sanitizeText(obj.updatedByKey, 160) || undefined,
  };
}

function normalizeGStoreLog(raw: unknown): GStoreLog | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeText(obj.id, 80);
  const itemName = sanitizeText(obj.itemName, 160);
  if (!id || !itemName) return null;
  const rawAction = String(obj.action || 'in');
  const action: GStoreLogAction =
    rawAction === 'out' ||
    rawAction === 'adjust' ||
    rawAction === 'delete' ||
    rawAction === 'restock_request'
      ? rawAction
      : 'in';
  const rawSource = String(obj.source || 'manual');
  const source: GStoreLogSource =
    rawSource === 'doc_pr_po' || rawSource === 'doc_sr' || rawSource === 'qr'
      ? rawSource
      : 'manual';
  const deltaNum = Number(obj.delta);
  const qtyAfterNum = Number(obj.qtyAfter);
  const timestamp = sanitizeText(obj.timestamp, 60) || new Date().toISOString();
  return {
    id,
    action,
    source,
    transactionDate: /^\d{4}-\d{2}-\d{2}$/.test(String(obj.transactionDate || ''))
      ? String(obj.transactionDate)
      : undefined,
    itemId: sanitizeText(obj.itemId, 80),
    itemName,
    delta: Number.isFinite(deltaNum) ? Math.round(deltaNum * 100) / 100 : 0,
    qtyAfter: Number.isFinite(qtyAfterNum) ? Math.round(qtyAfterNum * 100) / 100 : 0,
    actorKey: sanitizeText(obj.actorKey, 160) || 'unknown',
    actorName: sanitizeText(obj.actorName, 120) || 'Tidak tercatat',
    actorDepartment: sanitizeText(obj.actorDepartment, 80) || '-',
    note: sanitizeText(obj.note, 200) || undefined,
    timestamp,
    timeWita: sanitizeText(obj.timeWita, 60) || timestamp,
    isAfterHours: Boolean(obj.isAfterHours),
  };
}

function sanitizeQty(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100) / 100;
}

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export class GStoreStore {
  private state: GStoreDatabaseState;
  private skipDisk: boolean;
  private onChange?: (state: GStoreDatabaseState) => void;
  private syncInFlight = false;

  constructor(options?: {
    skipDisk?: boolean;
    initialState?: GStoreDatabaseState | null;
    onChange?: (state: GStoreDatabaseState) => void;
  }) {
    this.skipDisk = Boolean(options?.skipDisk);
    this.onChange = options?.onChange;
    if (options?.initialState && Array.isArray(options.initialState.items)) {
      this.state = {
        version: 1,
        items: options.initialState.items
          .map(normalizeGStoreItem)
          .filter((x): x is GStoreItem => x !== null),
        logs: Array.isArray(options.initialState.logs)
          ? options.initialState.logs
              .map(normalizeGStoreLog)
              .filter((x): x is GStoreLog => x !== null)
          : [],
        lowStockAlertSentAt:
          options.initialState.lowStockAlertSentAt &&
          typeof options.initialState.lowStockAlertSentAt === 'object'
            ? options.initialState.lowStockAlertSentAt
            : {},
        sheetsSync: resolveDefaultGStoreSheetsSync(options.initialState.sheetsSync),
      };
    } else if (!this.skipDisk) {
      this.state = this.loadFromDisk();
    } else {
      this.state = createEmptyState();
    }
  }

  private loadFromDisk(): GStoreDatabaseState {
    try {
      if (!fs.existsSync(DB_FILE)) return createEmptyState();
      const raw = JSON.parse(
        fs.readFileSync(DB_FILE, 'utf-8')
      ) as Partial<GStoreDatabaseState>;
      return {
        version: 1,
        items: Array.isArray(raw.items)
          ? raw.items
              .map(normalizeGStoreItem)
              .filter((x): x is GStoreItem => x !== null)
          : [],
        logs: Array.isArray(raw.logs)
          ? raw.logs
              .map(normalizeGStoreLog)
              .filter((x): x is GStoreLog => x !== null)
          : [],
        lowStockAlertSentAt:
          raw.lowStockAlertSentAt && typeof raw.lowStockAlertSentAt === 'object'
            ? raw.lowStockAlertSentAt
            : {},
        sheetsSync: resolveDefaultGStoreSheetsSync(raw.sheetsSync),
      };
    } catch {
      return createEmptyState();
    }
  }

  private persist(): void {
    this.state.items = this.state.items.slice(0, MAX_ITEMS);
    this.state.logs = this.state.logs.slice(0, MAX_LOGS);
    if (!this.skipDisk) {
      try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        const tmp = `${DB_FILE}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf-8');
        fs.renameSync(tmp, DB_FILE);
      } catch {
        // Ignore transient fs errors
      }
    }
    this.onChange?.(this.state);
  }

  getRawState(): GStoreDatabaseState {
    return this.state;
  }

  getSnapshot(includeSheetsConfig = false): GStoreSnapshot {
    const now = getGStoreWitaNow();
    const nowMs = Date.now();
    const alertMap = this.state.lowStockAlertSentAt || {};
    const sortedItems = [...this.state.items]
      .map((it) => {
        const minLimit = sanitizeMinLimit(it.minLimit);
        return {
          ...it,
          minLimit,
          stockStatus: computeGStoreStockStatus(it.qty, minLimit),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'id', { sensitivity: 'base' }));

    const todayPrefix = now.iso.slice(0, 10);
    let todayInQty = 0;
    let todayOutQty = 0;
    let afterHoursOutCount = 0;
    for (const lg of this.state.logs) {
      if (lg.timestamp.slice(0, 10) === todayPrefix) {
        if (lg.action === 'in') todayInQty += Math.max(0, lg.delta);
        if (lg.action === 'out') {
          todayOutQty += Math.abs(Math.min(0, lg.delta));
          if (lg.isAfterHours) afterHoursOutCount += 1;
        }
      }
    }

    let lowStockCount = 0;
    let outWithLimitCount = 0;
    let outNoLimitCount = 0;
    const lowStockAlerts: GStoreLowStockAlert[] = [];

    for (const it of sortedItems) {
      if (it.stockStatus === 'low' && it.minLimit !== null) {
        lowStockCount += 1;
        const lastAlertAt = alertMap[it.id];
        const lastMs = lastAlertAt ? Date.parse(lastAlertAt) : NaN;
        const cooldownActive =
          Number.isFinite(lastMs) && nowMs - lastMs < GSTORE_LOW_STOCK_COOLDOWN_MS;
        lowStockAlerts.push({
          itemId: it.id,
          itemName: it.name,
          qty: it.qty,
          minLimit: it.minLimit,
          stockStatus: 'low',
          cooldownActive,
          lastAlertAt,
        });
      } else if (it.stockStatus === 'out') {
        if (it.minLimit !== null) {
          outWithLimitCount += 1;
          const lastAlertAt = alertMap[it.id];
          const lastMs = lastAlertAt ? Date.parse(lastAlertAt) : NaN;
          const cooldownActive =
            Number.isFinite(lastMs) && nowMs - lastMs < GSTORE_LOW_STOCK_COOLDOWN_MS;
          lowStockAlerts.push({
            itemId: it.id,
            itemName: it.name,
            qty: it.qty,
            minLimit: it.minLimit,
            stockStatus: 'out',
            cooldownActive,
            lastAlertAt,
          });
        } else {
          outNoLimitCount += 1;
        }
      }
    }

    return {
      todayDate: now.dateStr,
      isAfterHoursNow: isGStoreAfterHoursWita(),
      items: sortedItems,
      logs: this.state.logs.slice(0, 500),
      lowStockAlerts,
      summary: {
        totalItems: sortedItems.length,
        totalQty:
          Math.round(
            sortedItems.reduce((sum, it) => sum + (Number(it.qty) || 0), 0) * 100
          ) / 100,
        todayInQty: Math.round(todayInQty * 100) / 100,
        todayOutQty: Math.round(todayOutQty * 100) / 100,
        afterHoursOutCount,
        lowStockCount,
        outWithLimitCount,
        outNoLimitCount,
      },
      ...(includeSheetsConfig
        ? { sheetsSync: toPublicSheetsSync(this.state.sheetsSync) }
        : {}),
    };
  }

  collectPendingLowStockAlerts(itemIds?: string[]): GStoreLowStockAlert[] {
    const snap = this.getSnapshot();
    const idSet = itemIds && itemIds.length > 0 ? new Set(itemIds) : null;
    return snap.lowStockAlerts.filter((a) => {
      if (idSet && !idSet.has(a.itemId)) return false;
      return !a.cooldownActive;
    });
  }

  markLowStockAlertsSent(itemIds: string[]): void {
    if (!itemIds.length) return;
    const nowIso = new Date().toISOString();
    const map = { ...(this.state.lowStockAlertSentAt || {}) };
    for (const id of itemIds) {
      map[id] = nowIso;
    }
    this.state.lowStockAlertSentAt = map;
    this.persist();
  }

  recordBatchIn(params: {
    entries: GStoreBatchEntry[];
    source: 'manual' | 'doc_pr_po';
    transactionDate?: string;
    note?: string;
    actor: GStoreActor;
  }): {
    applied: GStoreBatchEntry[];
    actorName: string;
    actorDepartment: string;
    transactionDate: string;
    timeWita: string;
    snapshot: GStoreSnapshot;
  } {
    const actor = assertValidActor(params.actor);
    const cleaned = this.cleanEntries(params.entries);
    if (cleaned.length === 0) {
      throw new Error('Tambahkan minimal 1 item dengan nama dan qty > 0.');
    }
    const now = getGStoreWitaNow();
    const transactionDate = sanitizeTransactionDate(
      params.transactionDate,
      now.dateStr
    );
    const cleanNote = sanitizeText(params.note, 200);

    for (const entry of cleaned) {
      const normalized = normalizeGStoreItemName(entry.name);
      if (!normalized) continue;
      let existing = this.state.items.find((i) => i.normalizedName === normalized);
      if (existing) {
        existing.qty = Math.round((existing.qty + entry.qty) * 100) / 100;
        existing.lastInDate = transactionDate;
        existing.updatedAt = now.iso;
        existing.updatedAtWita = now.timeStr;
        existing.updatedByName = actor.displayName;
        existing.updatedByDepartment = actor.department;
        existing.updatedByKey = actor.userKey;
      } else {
        existing = {
          id: randomId('gst'),
          name: entry.name,
          normalizedName: normalized,
          qty: entry.qty,
          minLimit: null,
          stockStatus: computeGStoreStockStatus(entry.qty, null),
          lastInDate: transactionDate,
          createdAt: now.iso,
          updatedAt: now.iso,
          updatedAtWita: now.timeStr,
          updatedByName: actor.displayName,
          updatedByDepartment: actor.department,
          updatedByKey: actor.userKey,
        };
        this.state.items.unshift(existing);
      }
      // Clear cooldown when stock is replenished safely above minLimit
      if (
        existing.minLimit !== null &&
        existing.qty > existing.minLimit &&
        this.state.lowStockAlertSentAt?.[existing.id]
      ) {
        delete this.state.lowStockAlertSentAt[existing.id];
      }
      existing.stockStatus = computeGStoreStockStatus(existing.qty, existing.minLimit);

      this.state.logs.unshift({
        id: randomId('glog'),
        action: 'in',
        source: params.source,
        transactionDate,
        itemId: existing.id,
        itemName: existing.name,
        delta: entry.qty,
        qtyAfter: existing.qty,
        actorKey: actor.userKey,
        actorName: actor.displayName,
        actorDepartment: actor.department,
        note:
          cleanNote ||
          (params.source === 'doc_pr_po'
            ? 'Barang masuk dari PR/PO'
            : 'Barang masuk manual'),
        timestamp: now.iso,
        timeWita: now.timeStr,
      });
    }

    this.persist();
    return {
      applied: cleaned,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      transactionDate,
      timeWita: now.timeStr,
      snapshot: this.getSnapshot(),
    };
  }

  recordBatchOut(params: {
    entries: GStoreBatchEntry[];
    source: 'manual' | 'doc_sr' | 'qr';
    transactionDate?: string;
    note?: string;
    actor: GStoreActor;
  }): {
    applied: GStoreBatchEntry[];
    actorName: string;
    actorDepartment: string;
    transactionDate: string;
    isAfterHours: boolean;
    timeWita: string;
    affectedItemIds: string[];
    snapshot: GStoreSnapshot;
  } {
    const actor = assertValidActor(params.actor);
    const cleaned = this.cleanEntries(params.entries);
    if (cleaned.length === 0) {
      throw new Error('Tambahkan minimal 1 item dengan nama dan qty > 0.');
    }
    const nowDate = new Date();
    const now = getGStoreWitaNow(nowDate);
    const transactionDate = sanitizeTransactionDate(
      params.transactionDate,
      now.dateStr
    );
    const isAfterHours = isGStoreAfterHoursWita(nowDate);
    const cleanNote = sanitizeText(params.note, 200);

    const affectedItemIds: string[] = [];
    for (const entry of cleaned) {
      const normalized = normalizeGStoreItemName(entry.name);
      if (!normalized) continue;
      let existing = this.state.items.find((i) => i.normalizedName === normalized);
      if (!existing) {
        // Auto-create item with qty 0 so after-hours / SR checkout is never blocked
        existing = {
          id: randomId('gst'),
          name: entry.name,
          normalizedName: normalized,
          qty: 0,
          minLimit: null,
          stockStatus: 'out',
          lastOutDate: transactionDate,
          createdAt: now.iso,
          updatedAt: now.iso,
          updatedAtWita: now.timeStr,
          updatedByName: actor.displayName,
          updatedByDepartment: actor.department,
          updatedByKey: actor.userKey,
        };
        this.state.items.unshift(existing);
      } else {
        existing.qty = Math.max(
          0,
          Math.round((existing.qty - entry.qty) * 100) / 100
        );
        existing.minLimit = sanitizeMinLimit(existing.minLimit);
        existing.stockStatus = computeGStoreStockStatus(existing.qty, existing.minLimit);
        existing.lastOutDate = transactionDate;
        existing.updatedAt = now.iso;
        existing.updatedAtWita = now.timeStr;
        existing.updatedByName = actor.displayName;
        existing.updatedByDepartment = actor.department;
        existing.updatedByKey = actor.userKey;
      }
      affectedItemIds.push(existing.id);

      this.state.logs.unshift({
        id: randomId('glog'),
        action: 'out',
        source: params.source,
        transactionDate,
        itemId: existing.id,
        itemName: existing.name,
        delta: -entry.qty,
        qtyAfter: existing.qty,
        actorKey: actor.userKey,
        actorName: actor.displayName,
        actorDepartment: actor.department,
        note:
          cleanNote ||
          (params.source === 'qr'
            ? 'Ambil barang via QR Code'
            : params.source === 'doc_sr'
              ? 'Barang keluar dari Store Requisition'
              : 'Barang keluar manual'),
        timestamp: now.iso,
        timeWita: now.timeStr,
        isAfterHours,
      });
    }

    this.persist();
    return {
      applied: cleaned,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      transactionDate,
      isAfterHours,
      timeWita: now.timeStr,
      affectedItemIds,
      snapshot: this.getSnapshot(),
    };
  }

  updateItem(
    id: string,
    patch: { name?: string; qty?: number; minLimit?: number | null },
    rawActor: GStoreActor
  ): GStoreSnapshot {
    const actor = assertValidActor(rawActor);
    const item = this.state.items.find((i) => i.id === id);
    if (!item) throw new Error('Item GStore tidak ditemukan.');
    const now = getGStoreWitaNow();
    const prevQty = item.qty;
    const prevMin = item.minLimit;
    if (typeof patch.name === 'string' && patch.name.trim()) {
      item.name = sanitizeText(patch.name, 160);
      item.normalizedName = normalizeGStoreItemName(item.name);
    }
    if (typeof patch.qty === 'number' && Number.isFinite(patch.qty)) {
      item.qty = Math.max(0, Math.min(999_999, Math.round(patch.qty * 100) / 100));
    }
    if (patch.minLimit !== undefined) {
      item.minLimit = sanitizeMinLimit(patch.minLimit);
      if (item.minLimit === null || item.qty > item.minLimit) {
        if (this.state.lowStockAlertSentAt?.[item.id]) {
          delete this.state.lowStockAlertSentAt[item.id];
        }
      }
    }
    item.stockStatus = computeGStoreStockStatus(item.qty, item.minLimit);
    item.updatedAt = now.iso;
    item.updatedAtWita = now.timeStr;
    item.updatedByName = actor.displayName;
    item.updatedByDepartment = actor.department;
    item.updatedByKey = actor.userKey;
    const minNote =
      patch.minLimit !== undefined && item.minLimit !== prevMin
        ? ` (min_limit: ${item.minLimit === null ? 'none' : item.minLimit})`
        : '';
    this.state.logs.unshift({
      id: randomId('glog'),
      action: 'adjust',
      source: 'manual',
      itemId: item.id,
      itemName: item.name,
      delta: Math.round((item.qty - prevQty) * 100) / 100,
      qtyAfter: item.qty,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      note: `Koreksi manual GStore${minNote}`,
      timestamp: now.iso,
      timeWita: now.timeStr,
    });
    this.persist();
    return this.getSnapshot();
  }

  recordRestockRequest(params: {
    itemId: string;
    requestedQty?: number;
    note?: string;
    actor: GStoreActor;
  }): {
    item: GStoreItem;
    log: GStoreLog;
    snapshot: GStoreSnapshot;
  } {
    const actor = assertValidActor(params.actor);
    const item = this.state.items.find((i) => i.id === params.itemId);
    if (!item) throw new Error('Item GStore tidak ditemukan.');
    const now = getGStoreWitaNow();
    const minLimit = sanitizeMinLimit(item.minLimit);
    const suggestedQty =
      typeof params.requestedQty === 'number' && Number.isFinite(params.requestedQty) && params.requestedQty > 0
        ? Math.round(params.requestedQty * 100) / 100
        : minLimit !== null
          ? Math.max(1, Math.round((minLimit - item.qty) * 100) / 100)
          : 1;
    const noteClean = sanitizeText(params.note, 240);
    const log: GStoreLog = {
      id: randomId('glog'),
      action: 'restock_request',
      source: 'manual',
      transactionDate: now.dateStr,
      itemId: item.id,
      itemName: item.name,
      delta: suggestedQty,
      qtyAfter: item.qty,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      note:
        noteClean ||
        `Ajukan Restock: Qty ${suggestedQty} (Sisa: ${item.qty}, Min Limit: ${minLimit ?? '-'})`,
      timestamp: now.iso,
      timeWita: now.timeStr,
    };
    this.state.logs.unshift(log);
    this.persist();
    return {
      item: { ...item, minLimit, stockStatus: computeGStoreStockStatus(item.qty, minLimit) },
      log,
      snapshot: this.getSnapshot(),
    };
  }

  deleteItem(id: string, rawActor: GStoreActor): GStoreSnapshot {
    const actor = assertValidActor(rawActor);
    const idx = this.state.items.findIndex((i) => i.id === id);
    if (idx === -1) throw new Error('Item GStore tidak ditemukan.');
    const [removed] = this.state.items.splice(idx, 1);
    const now = getGStoreWitaNow();
    this.state.logs.unshift({
      id: randomId('glog'),
      action: 'delete',
      source: 'manual',
      itemId: removed.id,
      itemName: removed.name,
      delta: -removed.qty,
      qtyAfter: 0,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      note: 'Item dihapus manual',
      timestamp: now.iso,
      timeWita: now.timeStr,
    });
    this.persist();
    return this.getSnapshot();
  }

  // --------------------------------------------------------------------------
  // Google Sheets Sync (dedicated Finance · GStore Spreadsheet)
  // --------------------------------------------------------------------------
  getSheetsSyncConfig(): SheetsSyncStoredConfig {
    return sanitizeStoredSheetsSync(this.state.sheetsSync);
  }

  getPublicSheetsSyncConfig(): SheetsSyncPublicConfig {
    return toPublicSheetsSync(this.state.sheetsSync);
  }

  updateSheetsSyncConfig(input: {
    enabled?: boolean;
    scriptUrl?: string;
    webAppUrl?: string;
    scriptSecret?: string;
    secretKey?: string;
    clearSecret?: boolean;
  }): SheetsSyncPublicConfig {
    const current = this.getSheetsSyncConfig();
    const rawUrl =
      typeof input.scriptUrl === 'string'
        ? input.scriptUrl
        : typeof input.webAppUrl === 'string'
          ? input.webAppUrl
          : current.scriptUrl;
    const nextUrl = rawUrl.trim();
    if (nextUrl) {
      validateGoogleAppsScriptUrl(nextUrl);
    }
    const rawSecret =
      typeof input.scriptSecret === 'string'
        ? input.scriptSecret
        : typeof input.secretKey === 'string'
          ? input.secretKey
          : undefined;
    const nextSecret = input.clearSecret
      ? ''
      : rawSecret !== undefined && rawSecret.trim()
        ? rawSecret.trim()
        : current.scriptSecret;

    this.state.sheetsSync = sanitizeStoredSheetsSync({
      ...current,
      enabled: typeof input.enabled === 'boolean' ? input.enabled : current.enabled,
      scriptUrl: nextUrl,
      scriptSecret: nextSecret,
    });
    this.persist();
    return toPublicSheetsSync(this.state.sheetsSync);
  }

  async testGoogleSheetsConnection(override?: {
    scriptUrl?: string;
    scriptSecret?: string;
  }): Promise<{
    ok: boolean;
    spreadsheetName?: string;
    sheetsSync: SheetsSyncPublicConfig;
    error?: string;
  }> {
    const current = this.getSheetsSyncConfig();
    const targetUrl = (override?.scriptUrl || current.scriptUrl || '').trim();
    const targetSecret =
      override?.scriptSecret !== undefined && override.scriptSecret.trim()
        ? override.scriptSecret.trim()
        : current.scriptSecret;
    if (!targetUrl) {
      return {
        ok: false,
        sheetsSync: toPublicSheetsSync(current),
        error: 'URL Web App Google Apps Script GStore belum diisi.',
      };
    }
    try {
      validateGoogleAppsScriptUrl(targetUrl);
      const res = await callGoogleAppsScript({
        scriptUrl: targetUrl,
        scriptSecret: targetSecret,
        action: 'ping',
        payload: {},
      });
      if (!res.ok) {
        return {
          ok: false,
          sheetsSync: toPublicSheetsSync(current),
          error: res.error || 'Ping gagal.',
        };
      }
      return {
        ok: true,
        spreadsheetName:
          typeof res.spreadsheetName === 'string'
            ? res.spreadsheetName
            : 'Finance GStore Sheet',
        sheetsSync: toPublicSheetsSync(current),
      };
    } catch (err) {
      return {
        ok: false,
        sheetsSync: toPublicSheetsSync(current),
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menghubungi Google Sheets GStore.',
      };
    }
  }

  async syncToGoogleSheetsNow(): Promise<{
    ok: boolean;
    spreadsheetName?: string;
    syncedCounts?: Record<string, number>;
    sheetsSync: SheetsSyncPublicConfig;
    error?: string;
  }> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.scriptUrl) {
      return {
        ok: false,
        sheetsSync: toPublicSheetsSync(cfg),
        error: 'URL Web App Google Apps Script GStore belum diisi.',
      };
    }
    if (this.syncInFlight) {
      return {
        ok: false,
        sheetsSync: toPublicSheetsSync(cfg),
        error: 'Sinkronisasi GStore sedang berlangsung.',
      };
    }
    this.syncInFlight = true;
    try {
      const snap = this.getSnapshot();
      const res = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_all',
        payload: {
          items: this.state.items,
          logs: this.state.logs,
          meta: {
            id: 'gstore-meta',
            updatedAt: new Date().toISOString(),
            ...snap.summary,
            totalLogs: this.state.logs.length,
          },
        },
      });
      if (!res.ok) {
        this.state.sheetsSync = sanitizeStoredSheetsSync({
          ...cfg,
          lastSyncStatus: 'error',
          lastSyncMessage: (res.error || 'Sinkronisasi GStore gagal.').slice(0, 300),
        });
        this.persist();
        return {
          ok: false,
          sheetsSync: toPublicSheetsSync(this.state.sheetsSync),
          error: this.state.sheetsSync.lastSyncMessage,
        };
      }
      this.state.sheetsSync = sanitizeStoredSheetsSync({
        ...cfg,
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: 'ok',
        lastSyncMessage: `Tersinkron ${this.state.items.length} item & ${this.state.logs.length} log`,
        lastSyncedSpreadsheetName:
          typeof res.spreadsheetName === 'string' && res.spreadsheetName.trim()
            ? res.spreadsheetName.trim().slice(0, 160)
            : cfg.lastSyncedSpreadsheetName,
      });
      this.persist();
      return {
        ok: true,
        spreadsheetName:
          typeof res.spreadsheetName === 'string' ? res.spreadsheetName : undefined,
        syncedCounts: (res.syncedCounts as Record<string, number> | undefined) || undefined,
        sheetsSync: toPublicSheetsSync(this.state.sheetsSync),
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal sinkronisasi ke Google Sheets GStore.';
      this.state.sheetsSync = sanitizeStoredSheetsSync({
        ...cfg,
        lastSyncStatus: 'error',
        lastSyncMessage: msg.slice(0, 300),
      });
      this.persist();
      return {
        ok: false,
        sheetsSync: toPublicSheetsSync(this.state.sheetsSync),
        error: msg,
      };
    } finally {
      this.syncInFlight = false;
    }
  }

  async autoSyncToGoogleSheetsIfEnabled(): Promise<void> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return;
    await this.syncToGoogleSheetsNow().catch(() => {});
  }

  async pullFromGoogleSheets(): Promise<{
    ok: boolean;
    importedItems: number;
    importedLogs: number;
    spreadsheetName?: string;
    sheetsSync: SheetsSyncPublicConfig;
    error?: string;
  }> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.scriptUrl) {
      return {
        ok: false,
        importedItems: 0,
        importedLogs: 0,
        sheetsSync: toPublicSheetsSync(cfg),
        error: 'URL Web App Google Apps Script GStore belum diisi.',
      };
    }
    try {
      const res = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'fetch_all',
        payload: {},
      });
      if (!res.ok) {
        return {
          ok: false,
          importedItems: 0,
          importedLogs: 0,
          sheetsSync: toPublicSheetsSync(cfg),
          error: res.error || 'Gagal menarik data dari Google Sheets GStore.',
        };
      }
      const payload = (res.payload || {}) as Record<string, unknown>;
      const items = Array.isArray(payload.items)
        ? payload.items
            .map(normalizeGStoreItem)
            .filter((x): x is GStoreItem => x !== null)
            .slice(0, MAX_ITEMS)
        : [];
      const logs = Array.isArray(payload.logs)
        ? payload.logs
            .map(normalizeGStoreLog)
            .filter((x): x is GStoreLog => x !== null)
            .slice(0, MAX_LOGS)
        : [];
      this.state.items = items;
      this.state.logs = logs;
      this.state.sheetsSync = sanitizeStoredSheetsSync({
        ...cfg,
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: 'ok',
        lastSyncMessage: `Ditarik ${items.length} item & ${logs.length} log dari Spreadsheet`,
        lastSyncedSpreadsheetName:
          typeof res.spreadsheetName === 'string' && res.spreadsheetName.trim()
            ? res.spreadsheetName.trim().slice(0, 160)
            : cfg.lastSyncedSpreadsheetName,
      });
      this.persist();
      return {
        ok: true,
        importedItems: items.length,
        importedLogs: logs.length,
        spreadsheetName:
          typeof res.spreadsheetName === 'string' ? res.spreadsheetName : undefined,
        sheetsSync: toPublicSheetsSync(this.state.sheetsSync),
      };
    } catch (err) {
      return {
        ok: false,
        importedItems: 0,
        importedLogs: 0,
        sheetsSync: toPublicSheetsSync(cfg),
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memulihkan data dari Google Sheets GStore.',
      };
    }
  }

  private cleanEntries(entries: GStoreBatchEntry[]): GStoreBatchEntry[] {
    if (!Array.isArray(entries)) return [];
    const out: GStoreBatchEntry[] = [];
    for (const row of entries) {
      if (!row || typeof row !== 'object') continue;
      const name = sanitizeText(row.name, 160);
      const qty = sanitizeQty(row.qty);
      if (!name || qty <= 0) continue;
      out.push({ name, qty });
      if (out.length >= 150) break;
    }
    return out;
  }
}

export const gstoreStore = new GStoreStore();
