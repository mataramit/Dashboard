import { authFetch } from './authClient';
import type { SheetsSyncConfig } from './foClient';

export type GStoreStockStatus = 'safe' | 'low' | 'out';

export interface GStoreItem {
  id: string;
  name: string;
  normalizedName: string;
  qty: number;
  minLimit: number | null;
  stockStatus?: GStoreStockStatus;
  createdAt: string;
  updatedAt: string;
  updatedAtWita?: string;
  updatedByName: string;
  updatedByDepartment?: string;
  updatedByKey?: string;
  lastInDate?: string;
  lastOutDate?: string;
}

export type GStoreLogAction = 'in' | 'out' | 'adjust' | 'delete' | 'restock_request';
export type GStoreLogSource = 'manual' | 'doc_pr_po' | 'doc_sr' | 'qr';

export interface GStoreLog {
  id: string;
  action: GStoreLogAction;
  source: GStoreLogSource;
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
  transactionDate?: string;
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
}

export interface GStoreBatchEntry {
  name: string;
  qty: number;
}

export interface GStoreNoticeStatus {
  waSent: number;
  emailSent: boolean;
}

async function handleJson<T>(res: Response, fallbackMsg: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || fallbackMsg);
  }
  return data;
}

/**
 * Convert an uploaded photo or PDF to a base64 data URL strictly for transient
 * server-side extraction. Files are never persisted to storage.
 */
export async function fileToGStoreDataUrl(file: File): Promise<string> {
  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const MAX_BYTES = 4 * 1024 * 1024;

  if (isPdf) {
    if (file.size > MAX_BYTES) {
      throw new Error('Ukuran PDF maksimal 4 MB.');
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(
            reader.result.startsWith('data:application/pdf')
              ? reader.result
              : reader.result.replace(/^data:[^;]+;/, 'data:application/pdf;')
          );
        } else {
          reject(new Error('Gagal membaca file PDF.'));
        }
      };
      reader.onerror = () => reject(new Error('Gagal membaca file PDF.'));
      reader.readAsDataURL(file);
    });
  }

  // Image: compress in canvas so mobile camera photos stay fast and under 4 MB
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Gagal membaca file foto.'));
    };
    reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Format foto tidak didukung.'));
    el.src = rawUrl;
  });

  const maxDim = 1400;
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    const scale = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawUrl;
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.84);
}

export async function fetchGStoreState(): Promise<GStoreSnapshot> {
  const res = await authFetch('/api/finance/gstore/state', { cache: 'no-store' });
  const data = await handleJson<{ snapshot: GStoreSnapshot }>(
    res,
    'Gagal memuat data GStore.'
  );
  return data.snapshot;
}

export async function scanGStoreDoc(params: {
  kind: 'in' | 'out';
  dataUrl: string;
}): Promise<{ docType: 'PR' | 'PO' | 'SR' | 'OTHER'; items: GStoreBatchEntry[] }> {
  const res = await authFetch('/api/finance/gstore/scan-doc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return handleJson<{
    docType: 'PR' | 'PO' | 'SR' | 'OTHER';
    items: GStoreBatchEntry[];
  }>(res, 'Gagal membaca dokumen PR/PO/SR.');
}

export async function submitGStoreIn(params: {
  items: GStoreBatchEntry[];
  source: 'manual' | 'doc_pr_po';
  note?: string;
  transactionDate?: string;
}): Promise<{
  applied: GStoreBatchEntry[];
  actorName: string;
  actorDepartment: string;
  transactionDate: string;
  timeWita: string;
  snapshot: GStoreSnapshot;
}> {
  const res = await authFetch('/api/finance/gstore/in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return handleJson(res, 'Gagal menyimpan barang masuk GStore.');
}

export async function submitGStoreOut(params: {
  items: GStoreBatchEntry[];
  source: 'manual' | 'doc_sr';
  note?: string;
  transactionDate?: string;
}): Promise<{
  applied: GStoreBatchEntry[];
  actorName: string;
  actorDepartment: string;
  transactionDate: string;
  isAfterHours: boolean;
  timeWita: string;
  noticeStatus: GStoreNoticeStatus;
  snapshot: GStoreSnapshot;
}> {
  const res = await authFetch('/api/finance/gstore/out', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return handleJson(res, 'Gagal menyimpan barang keluar GStore.');
}

export async function submitGStoreQrCheckout(params: {
  items: GStoreBatchEntry[];
  note?: string;
  transactionDate?: string;
}): Promise<{
  applied: GStoreBatchEntry[];
  actorName: string;
  actorDepartment: string;
  transactionDate: string;
  isAfterHours: boolean;
  timeWita: string;
  noticeStatus: GStoreNoticeStatus;
}> {
  const res = await authFetch('/api/finance/gstore/qr-checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return handleJson(res, 'Gagal mencatat pengambilan barang GStore.');
}

export async function updateGStoreItem(
  id: string,
  patch: { name?: string; qty?: number; minLimit?: number | null }
): Promise<GStoreSnapshot> {
  const res = await authFetch(
    `/api/finance/gstore/items/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  const data = await handleJson<{ snapshot: GStoreSnapshot }>(
    res,
    'Gagal memperbarui item GStore.'
  );
  return data.snapshot;
}

export async function submitGStoreRestockRequest(params: {
  itemId: string;
  requestedQty?: number;
  note?: string;
}): Promise<{
  ok: boolean;
  item: GStoreItem;
  log: GStoreLog;
  noticeStatus: GStoreNoticeStatus;
  snapshot: GStoreSnapshot;
}> {
  const res = await authFetch('/api/finance/gstore/restock-request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return handleJson(res, 'Gagal mengajukan restock item GStore.');
}

export async function deleteGStoreItem(id: string): Promise<GStoreSnapshot> {
  const res = await authFetch(
    `/api/finance/gstore/items/${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
  const data = await handleJson<{ snapshot: GStoreSnapshot }>(
    res,
    'Gagal menghapus item GStore.'
  );
  return data.snapshot;
}

export async function saveGStoreSheetsConfig(payload: {
  enabled?: boolean;
  scriptUrl?: string;
  scriptSecret?: string;
  clearSecret?: boolean;
}): Promise<{ ok: boolean; sheetsSync: SheetsSyncConfig }> {
  const res = await authFetch('/api/finance/gstore/sheets/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res, 'Gagal menyimpan konfigurasi Spreadsheet GStore.');
}

export async function testGStoreSheetsConnection(override?: {
  scriptUrl?: string;
  scriptSecret?: string;
}): Promise<{ ok: boolean; spreadsheetName?: string; sheetsSync: SheetsSyncConfig }> {
  const res = await authFetch('/api/finance/gstore/sheets/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(override || {}),
  });
  return handleJson(res, 'Gagal menguji koneksi Spreadsheet GStore.');
}

export async function syncGStoreSheetsNow(): Promise<{
  ok: boolean;
  spreadsheetName?: string;
  sheetsSync: SheetsSyncConfig;
}> {
  const res = await authFetch('/api/finance/gstore/sheets/sync', {
    method: 'POST',
  });
  return handleJson(res, 'Gagal menyinkronkan data GStore ke Spreadsheet.');
}

export async function pullGStoreFromSheets(): Promise<{
  ok: boolean;
  importedItems: number;
  importedLogs: number;
  spreadsheetName?: string;
  sheetsSync: SheetsSyncConfig;
}> {
  const res = await authFetch('/api/finance/gstore/sheets/pull', {
    method: 'POST',
  });
  return handleJson(res, 'Gagal menarik data GStore dari Spreadsheet.');
}
