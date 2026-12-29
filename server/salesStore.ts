import fs from 'fs';
import path from 'path';
import {
  callGoogleAppsScript,
  sanitizeStoredSheetsSync,
  toPublicSheetsSync,
  validateGoogleAppsScriptUrl,
  type SheetsSyncPublicConfig,
  type SheetsSyncStoredConfig,
} from './appsScriptSync';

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

export interface SalesDatabaseState {
  calls: SalesCallRecord[];
  sheetsSync?: SheetsSyncStoredConfig;
}

export interface SalesActorInfo {
  userKey: string;
  displayName: string;
  department: string;
}

interface SalesStoreOptions {
  skipDisk?: boolean;
  initialState?: SalesDatabaseState | null;
  onChange?: (state: SalesDatabaseState) => void;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SALES_DB_FILE = path.join(DATA_DIR, 'sales-db.json');
const SALES_PHOTOS_DIR = path.join(DATA_DIR, 'sales-photos');
const MAX_SALES_CALLS = 1500;
const MAX_PHOTO_BYTES = 950 * 1024; // ~950 KB JPEG max
const DEFAULT_SALES_SHEETS_URL =
  'https://script.google.com/macros/s/AKfycbxApL3evlkE9d6INfYfCIw-pV1IuKUoWM4nfKux-3F2dl4Nhdw0edHroKFTPabwsjPIhw/exec';

const IS_CLOUDFLARE_RUNTIME =
  typeof (globalThis as Record<string, unknown>).WebSocketPair !== 'undefined' ||
  (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers');

export async function reverseGeocodeCoordinates(
  lat: number,
  lng: number
): Promise<{ address: string; shortLabel: string } | null> {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }

  // 1. OpenStreetMap Nominatim (with required User-Agent)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat.toFixed(6)
      )}&lon=${encodeURIComponent(lng.toFixed(6))}&zoom=18&addressdetails=1&accept-language=id`,
      {
        headers: {
          'User-Agent': 'AstonInnMataramDashboard/1.0 (Hotel Operations)',
          Accept: 'application/json',
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (res.ok) {
      const geo = (await res.json()) as {
        name?: string;
        display_name?: string;
        address?: {
          amenity?: string;
          building?: string;
          office?: string;
          shop?: string;
          tourism?: string;
          road?: string;
          neighbourhood?: string;
          suburb?: string;
          village?: string;
          city_district?: string;
          city?: string;
          town?: string;
          county?: string;
          state?: string;
        };
      };
      const addr = geo.address ?? {};
      const place =
        geo.name ||
        addr.amenity ||
        addr.building ||
        addr.office ||
        addr.shop ||
        addr.tourism ||
        '';
      const street = addr.road || '';
      const area =
        addr.suburb ||
        addr.village ||
        addr.neighbourhood ||
        addr.city_district ||
        '';
      const city = addr.city || addr.town || addr.county || '';
      const state = addr.state || '';

      const ordered = [place, street, area, city, state]
        .map((s) => s.trim())
        .filter((s, idx, arr) => Boolean(s) && arr.indexOf(s) === idx);
      const joined = ordered.join(', ').slice(0, 240);
      const fallback = (geo.display_name || '').trim().slice(0, 240);
      const address = joined || fallback;
      if (address) {
        const shortLabel =
          [place, street || area, city]
            .map((s) => s.trim())
            .filter((s, idx, arr) => Boolean(s) && arr.indexOf(s) === idx)
            .join(', ')
            .slice(0, 120) || address.slice(0, 120);
        return { address, shortLabel };
      }
    }
  } catch {
    // Fallback below
  }

  // 2. BigDataCloud free reverse geocode fallback
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
        lat.toFixed(6)
      )}&longitude=${encodeURIComponent(lng.toFixed(6))}&localityLanguage=id`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (res.ok) {
      const geo = (await res.json()) as {
        locality?: string;
        city?: string;
        principalSubdivision?: string;
      };
      const parts = [geo.locality, geo.city, geo.principalSubdivision]
        .map((s) => (s || '').trim())
        .filter((s, idx, arr) => Boolean(s) && arr.indexOf(s) === idx);
      if (parts.length > 0) {
        const address = parts.join(', ').slice(0, 240);
        return { address, shortLabel: address.slice(0, 120) };
      }
    }
  } catch {
    // No reverse geocode available
  }

  return null;
}

function randomId(prefix: string): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${raw}`;
}

export function formatWitaDateTimeLabel(iso: string): string {
  try {
    return `${new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(iso))} WITA`;
  } catch {
    return iso;
  }
}

export function decodeBase64PhotoDataUrl(dataUrl: string): {
  bytes: Uint8Array;
  mimeType: string;
} {
  const clean = typeof dataUrl === 'string' ? dataUrl.trim() : '';
  const match = clean.match(
    /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (!match) {
    throw new Error(
      'Foto Sales Call wajib diambil terlebih dahulu (format JPG/PNG/WEBP).'
    );
  }
  const mimeType =
    match[1].toLowerCase() === 'image/jpg'
      ? 'image/jpeg'
      : match[1].toLowerCase();
  const base64Clean = match[2].replace(/\s+/g, '');
  const binary = atob(base64Clean);
  if (binary.length === 0) {
    throw new Error('File foto Sales Call kosong.');
  }
  if (binary.length > MAX_PHOTO_BYTES) {
    throw new Error('Ukuran foto terlalu besar. Coba ulangi pengambilan foto.');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes, mimeType };
}

export function encodeBytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function sanitizeNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function sanitizeState(raw: Partial<SalesDatabaseState> | null | undefined): SalesDatabaseState {
  const calls = Array.isArray(raw?.calls)
    ? raw.calls
        .filter((c): c is SalesCallRecord =>
          Boolean(
            c &&
              typeof c === 'object' &&
              typeof c.id === 'string' &&
              typeof c.salesKey === 'string' &&
              typeof c.clientLocation === 'string' &&
              typeof c.photoId === 'string'
          )
        )
        .slice(0, MAX_SALES_CALLS)
    : [];
  const sanitizedSheets = sanitizeStoredSheetsSync(raw?.sheetsSync);
  const sheetsSync: SheetsSyncStoredConfig = sanitizedSheets.scriptUrl
    ? sanitizedSheets
    : {
        ...sanitizedSheets,
        enabled: true,
        scriptUrl: DEFAULT_SALES_SHEETS_URL,
      };
  return {
    calls,
    sheetsSync,
  };
}

export class SalesStore {
  private readonly skipDisk: boolean;
  private readonly onChange?: (state: SalesDatabaseState) => void;
  private state: SalesDatabaseState;

  constructor(opts: SalesStoreOptions = {}) {
    this.skipDisk = Boolean(opts.skipDisk) || IS_CLOUDFLARE_RUNTIME;
    this.onChange = opts.onChange;
    if (opts.initialState) {
      this.state = sanitizeState(opts.initialState);
    } else if (!this.skipDisk) {
      this.state = this.loadFromDisk();
    } else {
      this.state = sanitizeState({ calls: [] });
    }
  }

  private loadFromDisk(): SalesDatabaseState {
    try {
      if (fs.existsSync(SALES_DB_FILE)) {
        const parsed = JSON.parse(
          fs.readFileSync(SALES_DB_FILE, 'utf8')
        ) as Partial<SalesDatabaseState>;
        return sanitizeState(parsed);
      }
    } catch {
      // Fallback to empty DB
    }
    return sanitizeState({ calls: [] });
  }

  private saveState(): void {
    if (!this.skipDisk) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(SALES_DB_FILE, JSON.stringify(this.state, null, 2), 'utf8');
    }
    this.onChange?.(this.state);
  }

  getRawState(): SalesDatabaseState {
    return this.state;
  }

  listCalls(opts: { actorKey: string; isAdmin: boolean }): SalesCallRecord[] {
    if (opts.isAdmin) {
      return [...this.state.calls];
    }
    const cleanKey = opts.actorKey.trim().toLowerCase();
    return this.state.calls.filter(
      (c) => c.salesKey.trim().toLowerCase() === cleanKey
    );
  }

  getCallById(id: string): SalesCallRecord | null {
    return this.state.calls.find((c) => c.id === id) ?? null;
  }

  getCallByPhotoId(photoId: string): SalesCallRecord | null {
    return this.state.calls.find((c) => c.photoId === photoId) ?? null;
  }

  createCall(
    input: {
      clientLocation?: string;
      contactPerson?: string;
      notes?: string;
      latitude?: unknown;
      longitude?: unknown;
      gpsAccuracyMeters?: unknown;
      gpsAddress?: string;
      capturedAt?: string;
      photoDataUrl?: string;
    },
    actor: SalesActorInfo
  ): {
    record: SalesCallRecord;
    photoBytes: Uint8Array;
    photoMimeType: string;
    prunedPhotoIds: string[];
  } {
    const clientLocation = (input.clientLocation ?? '').trim().slice(0, 180);
    if (clientLocation.length < 2) {
      throw new Error('Lokasi Sales Call wajib diisi (minimal 2 karakter).');
    }

    const decoded = decodeBase64PhotoDataUrl(input.photoDataUrl ?? '');

    const rawLat = sanitizeNumber(input.latitude);
    const rawLng = sanitizeNumber(input.longitude);
    const hasCoords =
      rawLat !== null &&
      rawLng !== null &&
      rawLat >= -90 &&
      rawLat <= 90 &&
      rawLng >= -180 &&
      rawLng <= 180;
    const latitude = hasCoords ? Number(rawLat.toFixed(6)) : null;
    const longitude = hasCoords ? Number(rawLng.toFixed(6)) : null;

    const rawAcc = sanitizeNumber(input.gpsAccuracyMeters);
    const gpsAccuracyMeters =
      rawAcc !== null && rawAcc >= 0 && rawAcc <= 50000
        ? Math.round(rawAcc)
        : null;

    const gpsAddress = (input.gpsAddress ?? '').trim().slice(0, 240);
    const contactPerson = (input.contactPerson ?? '').trim().slice(0, 120);
    const notes = (input.notes ?? '').trim().slice(0, 1000);

    const parsedCaptureMs = input.capturedAt ? Date.parse(input.capturedAt) : NaN;
    const capturedAt = Number.isFinite(parsedCaptureMs)
      ? new Date(parsedCaptureMs).toISOString()
      : new Date().toISOString();
    const createdAt = new Date().toISOString();
    const photoId = randomId('scphoto');

    const record: SalesCallRecord = {
      id: randomId('sc'),
      salesKey: actor.userKey.trim().toLowerCase(),
      salesName: (actor.displayName || 'Sales').trim().slice(0, 100),
      salesDepartment: (actor.department || 'Sales & Marketing')
        .trim()
        .slice(0, 80),
      clientLocation,
      ...(contactPerson ? { contactPerson } : {}),
      ...(notes ? { notes } : {}),
      latitude,
      longitude,
      gpsAccuracyMeters,
      ...(gpsAddress ? { gpsAddress } : {}),
      photoId,
      capturedAt,
      capturedTimeWita: formatWitaDateTimeLabel(capturedAt),
      createdAt,
    };

    if (!this.skipDisk) {
      fs.mkdirSync(SALES_PHOTOS_DIR, { recursive: true });
      fs.writeFileSync(
        path.join(SALES_PHOTOS_DIR, `${photoId}.jpg`),
        decoded.bytes
      );
    }

    this.state.calls.unshift(record);
    const prunedPhotoIds: string[] = [];
    if (this.state.calls.length > MAX_SALES_CALLS) {
      const removed = this.state.calls.splice(MAX_SALES_CALLS);
      for (const r of removed) {
        prunedPhotoIds.push(r.photoId);
        if (!this.skipDisk) {
          this.deleteDiskPhoto(r.photoId);
        }
      }
    }
    this.saveState();

    return {
      record,
      photoBytes: decoded.bytes,
      photoMimeType: decoded.mimeType,
      prunedPhotoIds,
    };
  }

  deleteCall(
    id: string,
    opts: { actorKey: string; isAdmin: boolean }
  ): SalesCallRecord | null {
    const idx = this.state.calls.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    const existing = this.state.calls[idx];
    const cleanKey = opts.actorKey.trim().toLowerCase();
    if (!opts.isAdmin && existing.salesKey.trim().toLowerCase() !== cleanKey) {
      throw new Error('Anda hanya dapat menghapus catatan Sales Call milik Anda sendiri.');
    }
    const [removed] = this.state.calls.splice(idx, 1);
    if (!this.skipDisk) {
      this.deleteDiskPhoto(removed.photoId);
    }
    this.saveState();
    return removed;
  }

  setDriveFileInfo(
    callId: string,
    driveFileId: string,
    driveUrl: string
  ): SalesCallRecord | null {
    const cleanId = (driveFileId || '').trim();
    const cleanUrl = (driveUrl || '').trim();
    if (!cleanId) return null;
    const idx = this.state.calls.findIndex((c) => c.id === callId);
    if (idx === -1) return null;
    const updated: SalesCallRecord = {
      ...this.state.calls[idx],
      driveFileId: cleanId,
      ...(cleanUrl ? { driveUrl: cleanUrl } : {}),
    };
    this.state.calls[idx] = updated;
    this.saveState();
    return updated;
  }

  restoreCalls(incoming: SalesCallRecord[]): number {
    if (!Array.isArray(incoming)) return 0;
    const existingById = new Map<string, SalesCallRecord>(
      this.state.calls.map((c) => [c.id, c])
    );
    const seen = new Set<string>();
    const nextCalls: SalesCallRecord[] = [];
    for (const item of incoming) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof item.id !== 'string' ||
        !item.id.trim() ||
        typeof item.salesKey !== 'string' ||
        typeof item.clientLocation !== 'string' ||
        typeof item.photoId !== 'string'
      ) {
        continue;
      }
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const prev = existingById.get(item.id);
      const driveFileId =
        typeof item.driveFileId === 'string' && item.driveFileId.trim()
          ? item.driveFileId.trim()
          : prev?.driveFileId;
      const driveUrl =
        typeof item.driveUrl === 'string' && item.driveUrl.trim()
          ? item.driveUrl.trim()
          : prev?.driveUrl;
      nextCalls.push({
        ...item,
        latitude: sanitizeNumber(item.latitude),
        longitude: sanitizeNumber(item.longitude),
        gpsAccuracyMeters: sanitizeNumber(item.gpsAccuracyMeters),
        ...(driveFileId ? { driveFileId } : {}),
        ...(driveUrl ? { driveUrl } : {}),
      });
    }
    nextCalls.sort((a, b) =>
      String(b.capturedAt || b.createdAt || '').localeCompare(
        String(a.capturedAt || a.createdAt || '')
      )
    );
    this.state.calls = nextCalls.slice(0, MAX_SALES_CALLS);
    this.saveState();
    return this.state.calls.length;
  }

  readDiskPhoto(photoId: string): Uint8Array | null {
    if (this.skipDisk) return null;
    if (!/^[a-z0-9_-]{4,64}$/i.test(photoId)) return null;
    const filePath = path.join(SALES_PHOTOS_DIR, `${photoId}.jpg`);
    try {
      if (!fs.existsSync(filePath)) return null;
      return new Uint8Array(fs.readFileSync(filePath));
    } catch {
      return null;
    }
  }

  private deleteDiskPhoto(photoId: string): void {
    if (!/^[a-z0-9_-]{4,64}$/i.test(photoId)) return;
    const filePath = path.join(SALES_PHOTOS_DIR, `${photoId}.jpg`);
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // Ignore cleanup errors
    }
  }

  // --------------------------------------------------------------------------
  // Dedicated Sales Call Google Spreadsheet Sync (+ Drive Photo Upload)
  // --------------------------------------------------------------------------
  getSheetsSyncConfig(): SheetsSyncStoredConfig {
    return sanitizeStoredSheetsSync(this.state.sheetsSync);
  }

  getPublicSheetsSyncConfig(): SheetsSyncPublicConfig {
    return toPublicSheetsSync(this.state.sheetsSync);
  }

  updateSheetsConfig(input: {
    enabled?: boolean;
    scriptUrl?: string;
    scriptSecret?: string;
    clearSecret?: boolean;
  }): SheetsSyncPublicConfig {
    const prev = this.getSheetsSyncConfig();
    const nextUrl =
      input.scriptUrl !== undefined
        ? String(input.scriptUrl || '').trim().slice(0, 400)
        : prev.scriptUrl;
    if (nextUrl) {
      validateGoogleAppsScriptUrl(nextUrl);
    }
    const nextSecret = input.clearSecret
      ? ''
      : typeof input.scriptSecret === 'string' && input.scriptSecret.trim()
        ? input.scriptSecret.trim().slice(0, 200)
        : prev.scriptSecret;
    const nextEnabled =
      input.enabled !== undefined
        ? Boolean(input.enabled) && Boolean(nextUrl)
        : prev.enabled && Boolean(nextUrl);

    this.state.sheetsSync = {
      ...prev,
      enabled: nextEnabled,
      scriptUrl: nextUrl,
      scriptSecret: nextSecret,
    };
    this.saveState();
    return this.getPublicSheetsSyncConfig();
  }

  private recordSheetsSyncStatus(
    status: 'ok' | 'error',
    message: string,
    spreadsheetName?: string
  ): void {
    const prev = this.getSheetsSyncConfig();
    this.state.sheetsSync = {
      ...prev,
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: status,
      lastSyncMessage: message.slice(0, 300),
      lastSyncedSpreadsheetName: spreadsheetName || prev.lastSyncedSpreadsheetName,
    };
    this.saveState();
  }

  async testSheetsConnection(): Promise<{
    spreadsheetName: string;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.scriptUrl) {
      throw new Error('URL Web App Google Apps Script Sales Call belum diisi.');
    }
    const result = await callGoogleAppsScript({
      scriptUrl: cfg.scriptUrl,
      scriptSecret: cfg.scriptSecret,
      action: 'ping',
    });
    if (result.app && result.app !== 'SALES' && result.app !== 'DASHBOARD') {
      throw new Error(
        `Script yang terpasang adalah untuk ${result.app}, bukan script khusus SALES.`
      );
    }
    const ssName = result.spreadsheetName || 'Spreadsheet Sales Call';
    this.recordSheetsSyncStatus('ok', `Terhubung ke "${ssName}".`, ssName);
    return {
      spreadsheetName: ssName,
      sheetsSync: this.getPublicSheetsSyncConfig(),
    };
  }

  async syncSingleCallToDedicatedSheets(
    call: SalesCallRecord,
    photoBase64?: string,
    photoMimeType = 'image/jpeg'
  ): Promise<{ driveFileId?: string; driveUrl?: string } | null> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return null;
    try {
      const result = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_sales_call',
        payload: {
          call,
          ...(photoBase64 ? { photoBase64, photoMimeType } : {}),
        },
        timeoutMs: 25000,
      });
      this.recordSheetsSyncStatus(
        'ok',
        `Tersinkron Sales Call "${call.clientLocation}".`,
        result.spreadsheetName
      );
      return {
        driveFileId: result.driveFileId || undefined,
        driveUrl: result.driveUrl || undefined,
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal sinkronisasi Sales Call.';
      this.recordSheetsSyncStatus('error', msg);
      return null;
    }
  }

  async deleteCallFromDedicatedSheets(
    id: string,
    driveFileId?: string
  ): Promise<void> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return;
    try {
      await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'delete_sales_call',
        payload: { id, driveFileId: driveFileId || '' },
      });
    } catch {
      // Ignore cleanup errors
    }
  }

  async syncAllToSheetsNow(
    readPhotoBase64?: (photoId: string) => Promise<string | null>
  ): Promise<{
    spreadsheetName: string;
    syncedCounts: Record<string, number>;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.scriptUrl) {
      throw new Error('URL Web App Google Apps Script Sales Call belum diisi.');
    }
    const salesPhotosById: Record<string, string> = {};
    for (const c of this.state.calls) {
      if (c.driveFileId) continue;
      let b64: string | null = null;
      if (readPhotoBase64) {
        b64 = await readPhotoBase64(c.photoId);
      } else {
        const bytes = this.readDiskPhoto(c.photoId);
        if (bytes) b64 = encodeBytesToBase64(bytes);
      }
      if (b64) {
        salesPhotosById[c.id] = b64;
      }
    }
    const meta = {
      id: 'sales-meta',
      updatedAt: new Date().toISOString(),
      totalCalls: this.state.calls.length,
      totalWithPhotoDrive: this.state.calls.filter((c) => Boolean(c.driveFileId)).length,
    };
    try {
      const result = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_all',
        payload: {
          salesCalls: this.state.calls,
          salesPhotosById,
          meta,
        },
        timeoutMs: 30000,
      });
      const uploaded = (result.payload?.uploadedDrivePhotos ?? {}) as Record<
        string,
        { driveFileId?: string; driveUrl?: string }
      >;
      for (const [callId, info] of Object.entries(uploaded)) {
        if (info?.driveFileId) {
          this.setDriveFileInfo(callId, info.driveFileId, info.driveUrl || '');
        }
      }
      const ssName = result.spreadsheetName || 'Spreadsheet Sales Call';
      this.recordSheetsSyncStatus('ok', `Tersinkron ke "${ssName}".`, ssName);
      return {
        spreadsheetName: ssName,
        syncedCounts: result.syncedCounts || {},
        sheetsSync: this.getPublicSheetsSyncConfig(),
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal sinkronisasi Spreadsheet Sales Call.';
      this.recordSheetsSyncStatus('error', msg);
      throw err;
    }
  }

  async pullFromGoogleSheets(): Promise<{
    spreadsheetName: string;
    restoredCounts: Record<string, number>;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.scriptUrl) {
      throw new Error('URL Web App Google Apps Script Sales Call belum diisi.');
    }
    const result = await callGoogleAppsScript({
      scriptUrl: cfg.scriptUrl,
      scriptSecret: cfg.scriptSecret,
      action: 'pull_all',
      timeoutMs: 25000,
    });
    const rawList = result.payload?.salesCalls;
    const restoredCount = Array.isArray(rawList)
      ? this.restoreCalls(rawList as SalesCallRecord[])
      : 0;
    const ssName = result.spreadsheetName || 'Spreadsheet Sales Call';
    this.recordSheetsSyncStatus(
      'ok',
      `Data dipulihkan dari "${ssName}" (${restoredCount} Sales Call).`,
      ssName
    );
    return {
      spreadsheetName: ssName,
      restoredCounts: { salesCalls: restoredCount },
      sheetsSync: this.getPublicSheetsSyncConfig(),
    };
  }
}

export const salesStore = IS_CLOUDFLARE_RUNTIME
  ? (undefined as unknown as SalesStore)
  : new SalesStore();
