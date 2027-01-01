import fs from 'node:fs';
import path from 'node:path';
import type { KitchenLabelScanResult } from './kitchenLabelReader.ts';

export interface KitchenStoreActor {
  userKey: string;
  displayName: string;
  department: string;
}

export interface KitchenStoreLog {
  id: string;
  action: 'in' | 'out' | 'adjust' | 'delete';
  itemId: string;
  itemName: string;
  expiryDate: string | null;
  delta: number;
  qtyAfter: number;
  actorKey: string;
  actorName: string;
  note?: string;
  timestamp: string;
  timeWita: string;
}

export interface KitchenStoreItem {
  id: string;
  itemName: string;
  normalizedName: string;
  prepDate?: string | null;
  prepTime?: string;
  rawPrepText?: string;
  expiryDate: string | null;
  rawExpiryText?: string;
  notes?: string;
  qty: number;
  photoDataUrl: string;
  confidence?: 'high' | 'medium' | 'low';
  status: 'active' | 'used';
  createdAt: string;
  createdTimeWita: string;
  createdByKey: string;
  createdByName: string;
  updatedAt: string;
  updatedTimeWita: string;
  updatedByName: string;
}

export interface KitchenStoreDatabaseState {
  version: number;
  items: KitchenStoreItem[];
  logs: KitchenStoreLog[];
  waReminderSentKeys?: string[];
}

export interface KitchenStoreItemView extends KitchenStoreItem {
  daysLeft: number | null;
  expiryStatus: 'expired' | 'urgent' | 'safe' | 'unknown';
}

export interface KitchenStoreSnapshot {
  todayDate: string;
  items: KitchenStoreItemView[];
  logs: KitchenStoreLog[];
  summary: {
    totalActiveItems: number;
    totalActiveQty: number;
    expiredCount: number;
    expiringSoonCount: number;
    safeCount: number;
  };
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'kitchen-store.json');
const MAX_ITEMS = 600;
const MAX_LOGS = 800;

function randomId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

export function getKitchenWitaNow(date: Date = new Date()): {
  dateStr: string;
  timeStr: string;
  iso: string;
} {
  const iso = date.toISOString();
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  const timeStr = `${new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)} WITA`;
  return { dateStr, timeStr, iso };
}

export function getKitchenWitaHour(date: Date = new Date()): number {
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Makassar',
    hour: '2-digit',
    hour12: false,
  }).format(date);
  const parsed = Number.parseInt(hourStr, 10);
  return Number.isFinite(parsed) ? parsed % 24 : 0;
}

export function isKitchenReminderLeader(user: {
  isOwner?: boolean;
  isDepartmentAdmin?: boolean;
  department?: string;
  permissions: string[];
}): boolean {
  if (user.isOwner) return true;
  if (
    user.permissions.includes('finance-fb-settings') ||
    user.permissions.includes('finance-fb-adjust')
  ) {
    return true;
  }
  if (
    user.isDepartmentAdmin &&
    /\b(f\s*&\s*b|fb|food|beverage|kitchen|culinary|dapur)\b/i.test(
      user.department || ''
    )
  ) {
    return true;
  }
  return false;
}

export function buildKitchenExpiryWaMessage(
  items: KitchenStoreItemView[],
  todayDate: string,
  portalUrl?: string,
  options?: {
    markUsedLinks?: Record<string, string>;
    daysBeforeList?: number[];
  }
): string {
  const sorted = [...items].sort((a, b) => {
    const da = a.daysLeft ?? 9999;
    const db = b.daysLeft ?? 9999;
    return da - db;
  });
  const expiredCount = sorted.filter((i) => i.expiryStatus === 'expired').length;
  const urgentCount = sorted.length - expiredCount;
  const rulesLabel =
    options?.daysBeforeList && options.daysBeforeList.length > 0
      ? options.daysBeforeList
          .slice()
          .sort((a, b) => b - a)
          .map((d) => (d === 0 ? 'Hari H' : `H-${d}`))
          .join(', ')
      : 'H-7';

  const lines: string[] = [
    '*PENGINGAT EXPIRED — KITCHEN STORE*',
    `Tanggal: ${todayDate} (WITA) · Aturan: ${rulesLabel}`,
    `Total: ${expiredCount} Expired · ${urgentCount} Segera Expired`,
    '',
  ];

  const maxLines = 15;
  for (const it of sorted.slice(0, maxLines)) {
    const statusLabel =
      it.expiryStatus === 'expired'
        ? `EXPIRED${it.daysLeft !== null && it.daysLeft < 0 ? ` (${Math.abs(it.daysLeft)} hr lalu)` : ''}`
        : it.daysLeft === 0
          ? 'EXPIRED HARI INI'
          : `H-${it.daysLeft}`;
    const prepInfo = it.prepDate ? ` · Prep: ${it.prepDate}` : '';
    lines.push(
      `• *${it.itemName}* (Qty: ${it.qty})${prepInfo} — Use By: ${it.expiryDate || '-'} [${statusLabel}]`
    );
    const usedLink = options?.markUsedLinks?.[it.id];
    if (usedLink) {
      lines.push(`  Sudah digunakan? Klik: ${usedLink}`);
    }
  }
  if (sorted.length > maxLines) {
    lines.push(`...dan ${sorted.length - maxLines} item lainnya.`);
  }
  lines.push('');
  lines.push(
    'Klik tautan "Sudah digunakan" di atas jika barang sudah dipakai agar tidak muncul lagi.'
  );
  if (portalUrl) {
    lines.push(`Buka Kitchen Store: ${portalUrl}`);
  }
  return lines.join('\n');
}

export function normalizeKitchenItemName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeDaysLeft(expiryDate: string | null, todayDate: string): number | null {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return null;
  const expMs = Date.parse(`${expiryDate}T00:00:00Z`);
  const todayMs = Date.parse(`${todayDate}T00:00:00Z`);
  if (!Number.isFinite(expMs) || !Number.isFinite(todayMs)) return null;
  return Math.round((expMs - todayMs) / (24 * 60 * 60 * 1000));
}

function classifyExpiry(daysLeft: number | null): 'expired' | 'urgent' | 'safe' | 'unknown' {
  if (daysLeft === null) return 'unknown';
  if (daysLeft < 0) return 'expired';
  if (daysLeft <= 7) return 'urgent';
  return 'safe';
}

function safeThumbnail(dataUrl: string): string {
  const clean = (dataUrl || '').trim();
  if (!clean.startsWith('data:image/')) return '';
  // Keep compact stored thumbnail (under ~280 KB text)
  if (clean.length > 290_000) return '';
  return clean;
}

function createEmptyState(): KitchenStoreDatabaseState {
  return { version: 1, items: [], logs: [], waReminderSentKeys: [] };
}

export class KitchenStore {
  private state: KitchenStoreDatabaseState;
  private skipDisk: boolean;
  private onChange?: (state: KitchenStoreDatabaseState) => void;

  constructor(options?: {
    skipDisk?: boolean;
    initialState?: KitchenStoreDatabaseState | null;
    onChange?: (state: KitchenStoreDatabaseState) => void;
  }) {
    this.skipDisk = Boolean(options?.skipDisk);
    this.onChange = options?.onChange;
    if (options?.initialState && Array.isArray(options.initialState.items)) {
      this.state = {
        ...options.initialState,
        waReminderSentKeys: Array.isArray(options.initialState.waReminderSentKeys)
          ? options.initialState.waReminderSentKeys
          : [],
      };
    } else if (!this.skipDisk) {
      this.state = this.loadFromDisk();
    } else {
      this.state = createEmptyState();
    }
  }

  private loadFromDisk(): KitchenStoreDatabaseState {
    try {
      if (!fs.existsSync(DB_FILE)) return createEmptyState();
      const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')) as Partial<KitchenStoreDatabaseState>;
      return {
        version: 1,
        items: Array.isArray(raw.items) ? raw.items : [],
        logs: Array.isArray(raw.logs) ? raw.logs : [],
        waReminderSentKeys: Array.isArray(raw.waReminderSentKeys)
          ? raw.waReminderSentKeys.slice(-400)
          : [],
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

  getRawState(): KitchenStoreDatabaseState {
    return this.state;
  }

  hasWaReminderBeenSent(key: string): boolean {
    return Array.isArray(this.state.waReminderSentKeys)
      ? this.state.waReminderSentKeys.includes(key)
      : false;
  }

  markWaRemindersSent(keys: string[]): void {
    if (!keys.length) return;
    const prev = Array.isArray(this.state.waReminderSentKeys)
      ? this.state.waReminderSentKeys
      : [];
    const merged = Array.from(new Set([...prev, ...keys]));
    this.state.waReminderSentKeys = merged.slice(-400);
    this.persist();
  }

  getSnapshot(): KitchenStoreSnapshot {
    const { dateStr: todayDate } = getKitchenWitaNow();
    const views: KitchenStoreItemView[] = this.state.items.map((item) => {
      const daysLeft = computeDaysLeft(item.expiryDate, todayDate);
      return {
        ...item,
        daysLeft,
        expiryStatus: classifyExpiry(daysLeft),
      };
    });

    // Sort active items first, soonest expiry on top
    views.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      if (a.daysLeft !== null && b.daysLeft !== null && a.daysLeft !== b.daysLeft) {
        return a.daysLeft - b.daysLeft;
      }
      if (a.daysLeft !== null && b.daysLeft === null) return -1;
      if (a.daysLeft === null && b.daysLeft !== null) return 1;
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });

    const active = views.filter((i) => i.status === 'active' && i.qty > 0);
    return {
      todayDate,
      items: views,
      logs: this.state.logs.slice(0, 120),
      summary: {
        totalActiveItems: active.length,
        totalActiveQty: active.reduce((sum, i) => sum + i.qty, 0),
        expiredCount: active.filter((i) => i.expiryStatus === 'expired').length,
        expiringSoonCount: active.filter((i) => i.expiryStatus === 'urgent').length,
        safeCount: active.filter((i) => i.expiryStatus === 'safe' || i.expiryStatus === 'unknown').length,
      },
    };
  }

  processPhotoIn(params: {
    photoDataUrl: string;
    scan: KitchenLabelScanResult;
    actor: KitchenStoreActor;
    qty?: number;
    notePrefix?: string;
  }): { item: KitchenStoreItemView; mode: 'created' | 'incremented'; snapshot: KitchenStoreSnapshot } {
    const now = getKitchenWitaNow();
    const normalized = normalizeKitchenItemName(params.scan.itemName);
    if (!normalized) {
      throw new Error('Nama bahan tidak valid.');
    }
    const delta = Math.max(1, Math.min(9999, Math.round(Number(params.qty) || 1)));
    const sourceLabel = params.notePrefix || 'Scan label masuk';

    const existing = this.state.items.find(
      (it) =>
        it.status === 'active' &&
        it.normalizedName === normalized &&
        (it.expiryDate || null) === (params.scan.expiryDate || null)
    );

    let target: KitchenStoreItem;
    let mode: 'created' | 'incremented';

    if (existing) {
      existing.qty += delta;
      existing.updatedAt = now.iso;
      existing.updatedTimeWita = now.timeStr;
      existing.updatedByName = params.actor.displayName;
      if (params.photoDataUrl && safeThumbnail(params.photoDataUrl)) {
        existing.photoDataUrl = safeThumbnail(params.photoDataUrl);
      }
      if (params.scan.prepDate) existing.prepDate = params.scan.prepDate;
      if (params.scan.prepTime) existing.prepTime = params.scan.prepTime;
      if (params.scan.rawPrepText) existing.rawPrepText = params.scan.rawPrepText;
      if (params.scan.notes) existing.notes = params.scan.notes;
      target = existing;
      mode = 'incremented';
    } else {
      target = {
        id: randomId('kit'),
        itemName: params.scan.itemName.trim().slice(0, 120),
        normalizedName: normalized,
        prepDate: params.scan.prepDate || null,
        prepTime: params.scan.prepTime || undefined,
        rawPrepText: params.scan.rawPrepText || undefined,
        expiryDate: params.scan.expiryDate,
        rawExpiryText: params.scan.rawExpiryText || undefined,
        notes: params.scan.notes || undefined,
        qty: delta,
        photoDataUrl: safeThumbnail(params.photoDataUrl),
        confidence: params.scan.confidence,
        status: 'active',
        createdAt: now.iso,
        createdTimeWita: now.timeStr,
        createdByKey: params.actor.userKey,
        createdByName: params.actor.displayName,
        updatedAt: now.iso,
        updatedTimeWita: now.timeStr,
        updatedByName: params.actor.displayName,
      };
      this.state.items.unshift(target);
      mode = 'created';
    }

    this.state.logs.unshift({
      id: randomId('klog'),
      action: 'in',
      itemId: target.id,
      itemName: target.itemName,
      expiryDate: target.expiryDate,
      delta,
      qtyAfter: target.qty,
      actorKey: params.actor.userKey,
      actorName: params.actor.displayName,
      note:
        mode === 'incremented'
          ? `${sourceLabel} (+${delta} ke stok sama)`
          : `${sourceLabel} (item baru, qty ${delta})`,
      timestamp: now.iso,
      timeWita: now.timeStr,
    });

    this.persist();
    const snapshot = this.getSnapshot();
    const view = snapshot.items.find((i) => i.id === target.id)!;
    return { item: view, mode, snapshot };
  }

  processPhotoOut(params: {
    scan: KitchenLabelScanResult;
    actor: KitchenStoreActor;
    qty?: number;
    notePrefix?: string;
  }): { item: KitchenStoreItemView; snapshot: KitchenStoreSnapshot } {
    const now = getKitchenWitaNow();
    const normalized = normalizeKitchenItemName(params.scan.itemName);
    if (!normalized) {
      throw new Error('Nama bahan tidak valid.');
    }
    const delta = Math.max(1, Math.min(9999, Math.round(Number(params.qty) || 1)));
    const sourceLabel = params.notePrefix || 'Scan label keluar';

    const activeItems = this.state.items.filter(
      (it) => it.status === 'active' && it.qty > 0
    );

    // 1. Exact normalized name + exact expiry date
    let matched = activeItems.find(
      (it) =>
        it.normalizedName === normalized &&
        (it.expiryDate || null) === (params.scan.expiryDate || null)
    );

    // 2. FEFO fallback: exact normalized name, earliest expiry date
    if (!matched) {
      const sameName = activeItems
        .filter((it) => it.normalizedName === normalized)
        .sort((a, b) => (a.expiryDate || '9999-99-99').localeCompare(b.expiryDate || '9999-99-99'));
      matched = sameName[0];
    }

    // 3. Fuzzy token / substring match fallback (handles slight OCR differences on handwritten labels)
    if (!matched) {
      const tokens = normalized.split(' ').filter((t) => t.length >= 3);
      const fuzzy = activeItems
        .filter((it) => {
          if (it.normalizedName.includes(normalized) || normalized.includes(it.normalizedName)) {
            return true;
          }
          if (tokens.length === 0) return false;
          const overlap = tokens.filter((t) => it.normalizedName.includes(t)).length;
          return overlap >= Math.max(1, Math.ceil(tokens.length * 0.6));
        })
        .sort((a, b) => (a.expiryDate || '9999-99-99').localeCompare(b.expiryDate || '9999-99-99'));
      matched = fuzzy[0];
    }

    if (!matched) {
      throw new Error(
        `Item "${params.scan.itemName}"${params.scan.expiryDate ? ` (Exp: ${params.scan.expiryDate})` : ''} tidak ditemukan di stok aktif Kitchen Store.`
      );
    }

    const removedQty = Math.min(matched.qty, delta);
    matched.qty = Math.max(0, matched.qty - delta);
    matched.status = matched.qty === 0 ? 'used' : 'active';
    matched.updatedAt = now.iso;
    matched.updatedTimeWita = now.timeStr;
    matched.updatedByName = params.actor.displayName;

    this.state.logs.unshift({
      id: randomId('klog'),
      action: 'out',
      itemId: matched.id,
      itemName: matched.itemName,
      expiryDate: matched.expiryDate,
      delta: -removedQty,
      qtyAfter: matched.qty,
      actorKey: params.actor.userKey,
      actorName: params.actor.displayName,
      note:
        matched.qty === 0
          ? `${sourceLabel} (habis terpakai)`
          : `${sourceLabel} (-${removedQty})`,
      timestamp: now.iso,
      timeWita: now.timeStr,
    });

    this.persist();
    const snapshot = this.getSnapshot();
    const view = snapshot.items.find((i) => i.id === matched!.id)!;
    return { item: view, snapshot };
  }

  updateItem(
    id: string,
    patch: {
      itemName?: string;
      prepDate?: string | null;
      expiryDate?: string | null;
      qty?: number;
      notes?: string;
    },
    actor: KitchenStoreActor
  ): KitchenStoreSnapshot {
    const item = this.state.items.find((i) => i.id === id);
    if (!item) {
      throw new Error('Item Kitchen Store tidak ditemukan.');
    }
    const now = getKitchenWitaNow();
    const prevQty = item.qty;

    if (typeof patch.itemName === 'string' && patch.itemName.trim()) {
      item.itemName = patch.itemName.trim().slice(0, 120);
      item.normalizedName = normalizeKitchenItemName(item.itemName);
    }
    if (patch.prepDate === null || patch.prepDate === '') {
      item.prepDate = null;
    } else if (typeof patch.prepDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(patch.prepDate.trim())) {
      item.prepDate = patch.prepDate.trim();
    }
    if (patch.expiryDate === null || patch.expiryDate === '') {
      item.expiryDate = null;
    } else if (typeof patch.expiryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(patch.expiryDate.trim())) {
      item.expiryDate = patch.expiryDate.trim();
    }
    if (typeof patch.notes === 'string') {
      item.notes = patch.notes.trim().slice(0, 200) || undefined;
    }
    if (typeof patch.qty === 'number' && Number.isFinite(patch.qty)) {
      item.qty = Math.max(0, Math.min(9999, Math.round(patch.qty)));
      item.status = item.qty === 0 ? 'used' : 'active';
    }
    item.updatedAt = now.iso;
    item.updatedTimeWita = now.timeStr;
    item.updatedByName = actor.displayName;

    this.state.logs.unshift({
      id: randomId('klog'),
      action: 'adjust',
      itemId: item.id,
      itemName: item.itemName,
      expiryDate: item.expiryDate,
      delta: item.qty - prevQty,
      qtyAfter: item.qty,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      note: 'Koreksi manual',
      timestamp: now.iso,
      timeWita: now.timeStr,
    });

    this.persist();
    return this.getSnapshot();
  }

  markItemUsedById(id: string, actor: KitchenStoreActor): KitchenStoreItemView {
    const item = this.state.items.find((i) => i.id === id);
    if (!item) {
      throw new Error('Item Kitchen Store tidak ditemukan.');
    }
    if (item.status === 'used' || item.qty <= 0) {
      const snapAlready = this.getSnapshot();
      const existingView = snapAlready.items.find((i) => i.id === id)!;
      return existingView;
    }
    const now = getKitchenWitaNow();
    const prevQty = item.qty;
    item.qty = 0;
    item.status = 'used';
    item.updatedAt = now.iso;
    item.updatedTimeWita = now.timeStr;
    item.updatedByName = actor.displayName;

    this.state.logs.unshift({
      id: randomId('klog'),
      action: 'out',
      itemId: item.id,
      itemName: item.itemName,
      expiryDate: item.expiryDate,
      delta: -prevQty,
      qtyAfter: 0,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      note: 'Ditandai sudah digunakan via tautan WhatsApp',
      timestamp: now.iso,
      timeWita: now.timeStr,
    });

    this.persist();
    const snapshot = this.getSnapshot();
    return snapshot.items.find((i) => i.id === item.id)!;
  }

  deleteItem(id: string, actor: KitchenStoreActor): KitchenStoreSnapshot {
    const idx = this.state.items.findIndex((i) => i.id === id);
    if (idx === -1) {
      throw new Error('Item Kitchen Store tidak ditemukan.');
    }
    const [removed] = this.state.items.splice(idx, 1);
    const now = getKitchenWitaNow();
    this.state.logs.unshift({
      id: randomId('klog'),
      action: 'delete',
      itemId: removed.id,
      itemName: removed.itemName,
      expiryDate: removed.expiryDate,
      delta: -removed.qty,
      qtyAfter: 0,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      note: 'Item dihapus manual',
      timestamp: now.iso,
      timeWita: now.timeStr,
    });
    this.persist();
    return this.getSnapshot();
  }
}

export const kitchenStore = new KitchenStore();
