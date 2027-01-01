import { authFetch } from './authClient';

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

export interface KitchenStoreItemView {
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

export interface KitchenScanResponse {
  ok: boolean;
  mode?: 'created' | 'incremented';
  item: KitchenStoreItemView;
  scan: {
    itemName: string;
    prepDate: string | null;
    prepTime: string;
    rawPrepText: string;
    expiryDate: string | null;
    rawExpiryText: string;
    notes: string;
    confidence: 'high' | 'medium' | 'low';
  };
  snapshot: KitchenStoreSnapshot;
}

export async function compressKitchenLabelImage(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca gambar. Coba pilih foto lain.'));
      el.src = objectUrl;
    });
    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    let quality = 0.78;
    let out = canvas.toDataURL('image/jpeg', quality);
    while (out.length > 220_000 && quality > 0.35) {
      quality -= 0.1;
      out = canvas.toDataURL('image/jpeg', quality);
    }
    return out;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function parseKitchenJson<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data?.error || fallback);
  }
  return data;
}

export async function fetchKitchenStoreState(): Promise<KitchenStoreSnapshot> {
  const res = await authFetch('/api/finance/kitchen/state', { cache: 'no-store' });
  const json = await parseKitchenJson<{ snapshot: KitchenStoreSnapshot }>(
    res,
    'Gagal memuat data Kitchen Store.'
  );
  return json.snapshot;
}

export interface KitchenScanPreviewResponse {
  ok: boolean;
  previewOnly: true;
  scan: KitchenScanResponse['scan'];
}

export async function scanKitchenLabelIn(photoDataUrl: string): Promise<KitchenScanResponse> {
  const res = await authFetch('/api/finance/kitchen/scan-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ photoDataUrl }),
  });
  return parseKitchenJson<KitchenScanResponse>(res, 'Gagal memproses foto label masuk.');
}

export async function scanKitchenLabelInPreview(
  photoDataUrl: string
): Promise<KitchenScanPreviewResponse> {
  const res = await authFetch('/api/finance/kitchen/scan-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ photoDataUrl, previewOnly: true }),
  });
  return parseKitchenJson<KitchenScanPreviewResponse>(res, 'Gagal membaca foto label masuk.');
}

export async function scanKitchenLabelOut(photoDataUrl: string): Promise<KitchenScanResponse> {
  const res = await authFetch('/api/finance/kitchen/scan-out', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ photoDataUrl }),
  });
  return parseKitchenJson<KitchenScanResponse>(res, 'Gagal memproses foto label keluar.');
}

export async function scanKitchenLabelOutPreview(
  photoDataUrl: string
): Promise<KitchenScanPreviewResponse> {
  const res = await authFetch('/api/finance/kitchen/scan-out', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ photoDataUrl, previewOnly: true }),
  });
  return parseKitchenJson<KitchenScanPreviewResponse>(res, 'Gagal membaca foto label keluar.');
}

export async function submitKitchenManualIn(payload: {
  itemName: string;
  expiryDate?: string | null;
  prepDate?: string | null;
  prepTime?: string;
  rawPrepText?: string;
  rawExpiryText?: string;
  qty: number;
  notes?: string;
  photoDataUrl?: string;
  confidence?: 'high' | 'medium' | 'low';
  source: 'manual' | 'scan';
}): Promise<{
  ok: boolean;
  mode: 'created' | 'incremented';
  item: KitchenStoreItemView;
  snapshot: KitchenStoreSnapshot;
}> {
  const res = await authFetch('/api/finance/kitchen/manual-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseKitchenJson(res, 'Gagal menyimpan barang masuk Kitchen Store.');
}

export async function submitKitchenManualOut(payload: {
  itemName: string;
  expiryDate?: string | null;
  qty: number;
  source: 'manual' | 'scan';
}): Promise<{
  ok: boolean;
  item: KitchenStoreItemView;
  snapshot: KitchenStoreSnapshot;
}> {
  const res = await authFetch('/api/finance/kitchen/manual-out', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseKitchenJson(res, 'Gagal menyimpan barang keluar Kitchen Store.');
}

export async function updateKitchenItem(
  id: string,
  patch: {
    itemName?: string;
    prepDate?: string | null;
    expiryDate?: string | null;
    qty?: number;
    notes?: string;
  }
): Promise<KitchenStoreSnapshot> {
  const res = await authFetch(`/api/finance/kitchen/items/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const json = await parseKitchenJson<{ snapshot: KitchenStoreSnapshot }>(
    res,
    'Gagal memperbarui item Kitchen Store.'
  );
  return json.snapshot;
}

export async function deleteKitchenItem(id: string): Promise<KitchenStoreSnapshot> {
  const res = await authFetch(`/api/finance/kitchen/items/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  const json = await parseKitchenJson<{ snapshot: KitchenStoreSnapshot }>(
    res,
    'Gagal menghapus item Kitchen Store.'
  );
  return json.snapshot;
}
