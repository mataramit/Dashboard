import { authFetch } from './authClient';
import type { SheetsSyncConfig, SheetsSyncUpdateInput } from './foClient';

export interface SalesCallRecord {
  id: string;
  salesKey: string;
  salesName: string;
  salesDepartment: string;
  clientLocation: string;
  contactPerson?: string;
  notes?: string;
  latitude: number | null;
  longitude: number | null;
  gpsAccuracyMeters: number | null;
  gpsAddress?: string;
  photoId: string;
  driveFileId?: string;
  driveUrl?: string;
  capturedAt: string;
  capturedTimeWita: string;
  createdAt: string;
}

export interface SalesCallsResponse {
  ok: boolean;
  isAdmin: boolean;
  salesName: string;
  salesDepartment: string;
  calls: SalesCallRecord[];
}

export interface ReverseGeocodeResult {
  address: string;
  shortLabel: string;
}

const photoBlobUrlCache = new Map<string, string>();
const photoPendingMap = new Map<string, Promise<string>>();

export async function fetchSalesCalls(): Promise<SalesCallsResponse> {
  const res = await authFetch('/api/sales/calls', { cache: 'no-store' });
  const data = (await res.json()) as Partial<SalesCallsResponse> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memuat daftar Sales Call.');
  }
  return {
    ok: true,
    isAdmin: Boolean(data.isAdmin),
    salesName: data.salesName || 'Sales',
    salesDepartment: data.salesDepartment || 'Sales & Marketing',
    calls: Array.isArray(data.calls) ? data.calls : [],
  };
}

export async function reverseGeocodeCoords(
  lat: number,
  lng: number
): Promise<ReverseGeocodeResult> {
  const res = await authFetch(
    `/api/sales/reverse-geocode?lat=${encodeURIComponent(
      String(lat)
    )}&lng=${encodeURIComponent(String(lng))}`,
    { cache: 'no-store' }
  );
  const data = (await res.json().catch(() => ({}))) as {
    address?: string;
    shortLabel?: string;
  };
  if (!res.ok) {
    return { address: '', shortLabel: '' };
  }
  return {
    address: typeof data.address === 'string' ? data.address : '',
    shortLabel: typeof data.shortLabel === 'string' ? data.shortLabel : '',
  };
}

export async function createSalesCall(payload: {
  clientLocation: string;
  contactPerson?: string;
  notes?: string;
  latitude: number | null;
  longitude: number | null;
  gpsAccuracyMeters: number | null;
  gpsAddress?: string;
  capturedAt: string;
  photoDataUrl: string;
}): Promise<{ call: SalesCallRecord; calls: SalesCallRecord[] }> {
  const res = await authFetch('/api/sales/calls', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    call?: SalesCallRecord;
    calls?: SalesCallRecord[];
    error?: string;
  };
  if (!res.ok || !data.call) {
    throw new Error(data.error || 'Gagal menyimpan catatan Sales Call.');
  }
  return {
    call: data.call,
    calls: Array.isArray(data.calls) ? data.calls : [],
  };
}

export async function deleteSalesCall(id: string): Promise<SalesCallRecord[]> {
  const res = await authFetch(
    `/api/sales/calls/${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
  const data = (await res.json()) as {
    ok?: boolean;
    calls?: SalesCallRecord[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menghapus catatan Sales Call.');
  }
  return Array.isArray(data.calls) ? data.calls : [];
}

export async function loadSalesPhotoObjectUrl(photoId: string): Promise<string> {
  const cached = photoBlobUrlCache.get(photoId);
  if (cached) return cached;

  const existing = photoPendingMap.get(photoId);
  if (existing) return existing;

  const promise = (async () => {
    const res = await authFetch(
      `/api/sales/photos/${encodeURIComponent(photoId)}`,
      { cache: 'force-cache' }
    );
    if (!res.ok) {
      throw new Error('Gagal memuat foto Sales Call.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    photoBlobUrlCache.set(photoId, url);
    return url;
  })().finally(() => {
    photoPendingMap.delete(photoId);
  });

  photoPendingMap.set(photoId, promise);
  return promise;
}

export async function fetchSalesSheetsConfig(): Promise<SheetsSyncConfig> {
  const res = await authFetch('/api/sales/sheets-config', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memuat konfigurasi Spreadsheet Sales.');
  }
  return data.sheetsSync as SheetsSyncConfig;
}

export async function saveSalesSheetsConfig(
  payload: SheetsSyncUpdateInput
): Promise<SheetsSyncConfig> {
  const res = await authFetch('/api/sales/sheets-config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyimpan konfigurasi Spreadsheet Sales.');
  }
  return data.sheetsSync as SheetsSyncConfig;
}

export async function testSalesSheetsConnection(): Promise<{
  ok: boolean;
  spreadsheetName?: string;
  sheetsSync: SheetsSyncConfig;
}> {
  const res = await authFetch('/api/sales/sheets/test', { method: 'POST' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menguji koneksi Spreadsheet Sales.');
  }
  return data as { ok: boolean; spreadsheetName?: string; sheetsSync: SheetsSyncConfig };
}

export async function syncSalesSheetsNow(): Promise<{
  ok: boolean;
  spreadsheetName?: string;
  syncedCounts?: Record<string, number>;
  sheetsSync: SheetsSyncConfig;
}> {
  const res = await authFetch('/api/sales/sheets/sync', { method: 'POST' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyinkronkan data Sales Call ke Spreadsheet.');
  }
  return data as {
    ok: boolean;
    spreadsheetName?: string;
    syncedCounts?: Record<string, number>;
    sheetsSync: SheetsSyncConfig;
  };
}

export async function pullSalesSheets(): Promise<{
  ok: boolean;
  spreadsheetName?: string;
  restoredCounts?: Record<string, number>;
  sheetsSync: SheetsSyncConfig;
}> {
  const res = await authFetch('/api/sales/sheets/pull', { method: 'POST' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memulihkan data Sales Call dari Spreadsheet.');
  }
  return data as {
    ok: boolean;
    spreadsheetName?: string;
    restoredCounts?: Record<string, number>;
    sheetsSync: SheetsSyncConfig;
  };
}

