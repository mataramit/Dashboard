import { authFetch } from './authClient';
import type { SheetsSyncConfig } from './foClient';

export type FbMovementType = 'in' | 'out' | 'adjust';

export interface FbArticle {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  minStock: number;
  unitCost: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}

export interface FbMovement {
  id: string;
  type: FbMovementType;
  movementDate: string;
  movementTimeWita: string;
  articleId: string;
  skuSnapshot: string;
  nameSnapshot: string;
  unitSnapshot: string;
  qty: number;
  beforeStock: number;
  afterStock: number;
  referenceNo?: string;
  department?: string;
  note?: string;
  actorKey: string;
  actorName: string;
  actorDepartment: string;
  createdAt: string;
}

export interface FinanceSnapshot {
  articles: FbArticle[];
  movements: FbMovement[];
  categories: string[];
  stats: {
    totalArticles: number;
    activeArticles: number;
    lowStockCount: number;
    totalStockValue: number;
    todayDateWita: string;
    todayInCount: number;
    todayOutCount: number;
    totalMovements: number;
    totalAdjustments: number;
  };
  sheetsSync?: SheetsSyncConfig;
}

export interface CsvImportSummary {
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  errors: Array<{ row: number; reason: string }>;
}

async function parseJsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || fallback);
  }
  return data;
}

export async function fetchFinanceState(): Promise<FinanceSnapshot> {
  const res = await authFetch('/api/finance/fb/state', { cache: 'no-store' });
  const data = await parseJsonOrThrow<{ ok: boolean; state: FinanceSnapshot }>(
    res,
    'Gagal memuat data Finance FB Store.'
  );
  return data.state;
}

export async function createFbArticle(payload: {
  sku?: string;
  name: string;
  category: string;
  unit: string;
  currentStock?: number;
  minStock?: number;
  unitCost?: number;
}): Promise<{ ok: boolean; article: FbArticle; state: FinanceSnapshot }> {
  const res = await authFetch('/api/finance/fb/articles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal menambahkan artikel F&B.');
}

export async function updateFbArticle(
  id: string,
  payload: {
    sku?: string;
    name?: string;
    category?: string;
    unit?: string;
    minStock?: number;
    unitCost?: number;
    active?: boolean;
  }
): Promise<{ ok: boolean; article: FbArticle; state: FinanceSnapshot }> {
  const res = await authFetch(
    `/api/finance/fb/articles/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return parseJsonOrThrow(res, 'Gagal memperbarui artikel F&B.');
}

export async function deleteFbArticle(
  id: string
): Promise<{ ok: boolean; state: FinanceSnapshot }> {
  const res = await authFetch(
    `/api/finance/fb/articles/${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
  return parseJsonOrThrow(res, 'Gagal menghapus artikel F&B.');
}

export async function importFbArticlesCsv(payload: {
  csvText: string;
  updateExistingStock: boolean;
}): Promise<{ ok: boolean; summary: CsvImportSummary; state: FinanceSnapshot }> {
  const res = await authFetch('/api/finance/fb/articles/import-csv', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal mengimpor file CSV artikel.');
}

export async function recordFbStockIn(payload: {
  articleId: string;
  qty: number;
  movementDate?: string;
  referenceNo?: string;
  department?: string;
  note?: string;
}): Promise<{
  ok: boolean;
  article: FbArticle;
  movement: FbMovement;
  state: FinanceSnapshot;
}> {
  const res = await authFetch('/api/finance/fb/stock-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal mencatat barang masuk.');
}

export async function recordFbStockOut(payload: {
  articleId: string;
  qty: number;
  movementDate?: string;
  referenceNo?: string;
  department?: string;
  note?: string;
}): Promise<{
  ok: boolean;
  article: FbArticle;
  movement: FbMovement;
  state: FinanceSnapshot;
}> {
  const res = await authFetch('/api/finance/fb/stock-out', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal mencatat barang keluar.');
}

export async function recordFbAdjustment(payload: {
  articleId: string;
  actualStock: number;
  movementDate?: string;
  referenceNo?: string;
  note: string;
}): Promise<{
  ok: boolean;
  article: FbArticle;
  movement: FbMovement;
  state: FinanceSnapshot;
}> {
  const res = await authFetch('/api/finance/fb/adjust', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal menyimpan adjustment stok.');
}

export async function deleteFbMovement(
  id: string
): Promise<{ ok: boolean; state: FinanceSnapshot }> {
  const res = await authFetch(
    `/api/finance/fb/movements/${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
  return parseJsonOrThrow(res, 'Gagal membatalkan mutasi.');
}

export async function downloadFinanceCsvFile(
  endpoint: string,
  filename: string
): Promise<void> {
  const res = await authFetch(endpoint, { cache: 'no-store' });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Gagal mengunduh file CSV.');
  }
  const text = await res.text();
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function updateFinanceSheetsConfig(payload: {
  enabled: boolean;
  scriptUrl: string;
  scriptSecret?: string;
  clearSecret?: boolean;
}): Promise<{ ok: boolean; sheetsSync: SheetsSyncConfig; state: FinanceSnapshot }> {
  const res = await authFetch('/api/finance/fb/sheets/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal menyimpan konfigurasi Spreadsheet Finance.');
}

export async function testFinanceSheetsConnection(): Promise<{
  ok: boolean;
  message: string;
  state: FinanceSnapshot;
}> {
  const res = await authFetch('/api/finance/fb/sheets/test', { method: 'POST' });
  return parseJsonOrThrow(res, 'Gagal menguji koneksi Spreadsheet Finance.');
}

export async function syncFinanceSheetsNow(): Promise<{
  ok: boolean;
  message: string;
  state: FinanceSnapshot;
}> {
  const res = await authFetch('/api/finance/fb/sheets/sync', { method: 'POST' });
  return parseJsonOrThrow(res, 'Gagal sinkronisasi Spreadsheet Finance.');
}

export async function pullFinanceFromSheets(): Promise<{
  ok: boolean;
  message: string;
  state: FinanceSnapshot;
}> {
  const res = await authFetch('/api/finance/fb/sheets/pull', { method: 'POST' });
  return parseJsonOrThrow(res, 'Gagal memulihkan data dari Spreadsheet Finance.');
}
