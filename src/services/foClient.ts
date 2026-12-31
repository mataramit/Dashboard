import { authFetch } from './authClient';

export type OfferHandleStatus = 'pending' | 'in_progress' | 'done';
export type WorkOrderStatus = 'pending' | 'in_progress' | 'done';
export type CarLogDirection = 'IN' | 'OUT';
export type FoCarChecklistValue = 'Good' | 'Poor' | 'Add';
export type FoFuelMeterLevel = 'E' | '1/4' | '1/2' | '3/4' | 'F';
export type FoCarCheckTimeSlot = 'Morning' | 'Afternoon' | 'Night';
export type FoHistoryCategory =
  | 'fuel'
  | 'car_log'
  | 'car_checklist'
  | 'offer_handle'
  | 'work_order'
  | 'card'
  | 'settings';

export type FoCardShift = 'Morning' | 'Afternoon' | 'Night';

export interface FoCardInventoryLog {
  id: string;
  dateWita: string;
  shift: FoCardShift;
  guestCount: number;
  foDeskCount: number;
  fomSpareCount: number;
  totalCounted: number;
  baselineTotal: number;
  lostCount: number;
  notes?: string;
  actorKey: string;
  actorName: string;
  actorDepartment: string;
  submittedAt: string;
}

export interface FoCardConfig {
  totalBaselineCards: number;
  sheetsSync: SheetsSyncConfig;
  updatedAt: string;
}

export interface FoCardDailyStat {
  dateWita: string;
  label: string;
  shortDay: string;
  shiftsRecorded: number;
  guestCount: number;
  foDeskCount: number;
  fomSpareCount: number;
  totalCounted: number;
  baselineTotal: number;
  lostCount: number;
  latestShift: FoCardShift | '';
  latestActorName?: string;
  latestSubmittedAt?: string;
}

export interface FoFuelType {
  id: string;
  name: string;
  pricePerLiter: number;
  updatedAt: string;
}

export interface FoVehicle {
  id: string;
  name: string;
  plateNumber: string;
  fuelTypeId: string;
  initialKm: number;
  lastKm: number;
  createdAt: string;
  updatedAt: string;
}

export type WaGatewayProvider = 'none' | 'fonnte' | 'webhook' | 'meta_cloud';

export interface FoWaGatewayConfig {
  enabled: boolean;
  provider: WaGatewayProvider;
  apiUrl: string;
  phoneNumberId: string;
  tokenConfigured: boolean;
  maskedToken: string;
}

export interface FoWaGatewayUpdateInput {
  enabled?: boolean;
  provider?: WaGatewayProvider;
  apiUrl?: string;
  phoneNumberId?: string;
  apiToken?: string;
  clearToken?: boolean;
}

export interface FoOfferWaRecipientResult {
  name: string;
  whatsappNumber: string;
  sent: boolean;
  waMeUrl: string;
  error?: string;
}

export interface FoOfferWaDispatch {
  status: 'sent' | 'partial' | 'failed' | 'manual_wa_link' | 'no_admin';
  provider: WaGatewayProvider;
  department: string;
  messagePreview: string;
  recipients: FoOfferWaRecipientResult[];
  dispatchedAt: string;
}

export interface SheetsSyncConfig {
  enabled: boolean;
  scriptUrl: string;
  secretConfigured: boolean;
  maskedSecret: string;
  lastSyncedSpreadsheetName?: string;
  lastSyncAt?: string;
  lastSyncStatus?: 'ok' | 'error';
  lastSyncMessage?: string;
}

export interface SheetsSyncUpdateInput {
  enabled?: boolean;
  scriptUrl?: string;
  scriptSecret?: string;
  clearSecret?: boolean;
}

export interface SheetsSyncActionResult {
  ok: boolean;
  message?: string;
  spreadsheetName?: string;
  syncedCounts?: Record<string, number>;
  restoredCounts?: Record<string, number>;
  sheetsSync?: SheetsSyncConfig;
  state?: FoStateResponse;
}

export interface FoSettings {
  vehicles: FoVehicle[];
  fuelTypes: FoFuelType[];
  offerCategories: string[];
  departments: string[];
  priorities: string[];
  whatsappGateway?: FoWaGatewayConfig;
  sheetsSync?: SheetsSyncConfig;
  woSheetsSync?: SheetsSyncConfig;
  updatedAt: string;
}

export interface FoFuelLog {
  id: string;
  vehicleId: string;
  vehicleName: string;
  plateNumber: string;
  fuelTypeId: string;
  fuelTypeName: string;
  pricePerLiter: number;
  previousKm: number;
  currentKm: number;
  totalAmountIdr: number;
  liters: number;
  locationLabel: string;
  latitude: number | null;
  longitude: number | null;
  receiptDriveFileId?: string;
  receiptDriveUrl?: string;
  receiptFileName?: string;
  operatorKey: string;
  operatorName: string;
  operatorDepartment: string;
  submittedAt: string;
}

export interface FoCarLog {
  id: string;
  vehicleId: string;
  vehicleName: string;
  plateNumber: string;
  department: string;
  driverName: string;
  driverKey: string;
  previousKm: number;
  currentKm: number;
  direction: CarLogDirection;
  notes?: string;
  submittedAt: string;
}

export interface FoCarChecklistItems {
  bodyInside: FoCarChecklistValue;
  bodyOutside: FoCarChecklistValue;
  waterAccu: FoCarChecklistValue;
  waterRadiator: FoCarChecklistValue;
  waterWasherGlass: FoCarChecklistValue;
  oilEngine: FoCarChecklistValue;
  oilPowerSteering: FoCarChecklistValue;
  oilBreak: FoCarChecklistValue;
  tireWheel: FoCarChecklistValue;
  tireSpareWheel: FoCarChecklistValue;
  lampMain: FoCarChecklistValue;
  lampSignLR: FoCarChecklistValue;
  lampBreak: FoCarChecklistValue;
  lampFog: FoCarChecklistValue;
  accStnk: FoCarChecklistValue;
  accKmReport: FoCarChecklistValue;
  accTapeRadio: FoCarChecklistValue;
  accAirFreshener: FoCarChecklistValue;
  accTriangle: FoCarChecklistValue;
  accUmbrella: FoCarChecklistValue;
  accKanebo: FoCarChecklistValue;
  accSapu: FoCarChecklistValue;
  accTrash: FoCarChecklistValue;
  toolHydrolicKey: FoCarChecklistValue;
  toolKunciPas10: FoCarChecklistValue;
  toolKunciPas12: FoCarChecklistValue;
  toolBox: FoCarChecklistValue;
  toolObeng: FoCarChecklistValue;
}

export interface FoCarChecklist {
  id: string;
  vehicleId: string;
  plateNumber: string;
  carType: string;
  checkDate: string;
  timeCheck: FoCarCheckTimeSlot;
  lastServiceKm: number;
  nextServiceKm: number;
  actualKm: number;
  replacement: string;
  fuelMeter: FoFuelMeterLevel;
  items: FoCarChecklistItems;
  note?: string;
  pictureDriveFileId?: string;
  pictureDriveUrl?: string;
  pictureFileName?: string;
  inspectorKey: string;
  inspectorName: string;
  inspectorDepartment: string;
  submittedAt: string;
}

export interface FoOfferAck {
  userKey: string;
  userName: string;
  department: string;
  cycleKey: string;
  acknowledgedAt: string;
}

export interface FoOfferHandle {
  id: string;
  roomNumber: string;
  guestName: string;
  detail: string;
  category: string;
  department: string;
  priority: string;
  status: OfferHandleStatus;
  createdByKey: string;
  createdByName: string;
  createdByDepartment: string;
  createdAt: string;
  updatedAt: string;
  createdCycleKey: string;
  doneAt?: string;
  acks: FoOfferAck[];
  waDispatch?: FoOfferWaDispatch;
}

export interface FoWorkOrder {
  id: string;
  roomNumber: string;
  title: string;
  detail: string;
  category: string;
  department: string;
  priority: string;
  status: WorkOrderStatus;
  statusNote?: string;
  createdByKey: string;
  createdByName: string;
  createdByDepartment: string;
  createdByWhatsapp?: string;
  createdAt: string;
  updatedAt: string;
  updatedByName?: string;
  doneAt?: string;
  photoDataUrl?: string;
  progressPhotoDataUrl?: string;
  donePhotoDataUrl?: string;
  waDispatch?: FoOfferWaDispatch;
}

export interface FoHistoryEntry {
  id: string;
  category: FoHistoryCategory;
  action: string;
  summary: string;
  actorKey: string;
  actorName: string;
  actorDepartment: string;
  timestamp: string;
  relatedId?: string;
}

export interface FoStateResponse {
  settings: FoSettings;
  fuelLogs: FoFuelLog[];
  carLogs: FoCarLog[];
  carChecklists?: FoCarChecklist[];
  offerHandles: FoOfferHandle[];
  workOrders?: FoWorkOrder[];
  cardConfig?: FoCardConfig;
  cardLogs?: FoCardInventoryLog[];
  cardDailyStats?: FoCardDailyStat[];
  history: FoHistoryEntry[];
  currentCycleKey: string;
}

export interface OffersSnapshotResponse {
  offerHandles: FoOfferHandle[];
  departments: string[];
  offerCategories: string[];
  priorities: string[];
  currentCycleKey: string;
}

export interface WorkOrdersSnapshotResponse {
  workOrders: FoWorkOrder[];
  departments: string[];
  offerCategories: string[];
  priorities: string[];
}

const WITA_OFFSET_MS = 8 * 60 * 60 * 1000;
const CYCLE_ROLLOVER_HOUR_MS = 2 * 60 * 60 * 1000; // 02:00 AM WITA

export function getMataramCycleKey(tsMs = Date.now()): string {
  const shifted = new Date(tsMs + WITA_OFFSET_MS - CYCLE_ROLLOVER_HOUR_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWitaDateString(input: string | number = Date.now()): string {
  const ms = typeof input === 'number' ? input : Date.parse(input);
  const safeMs = Number.isNaN(ms) ? Date.now() : ms;
  const shifted = new Date(safeMs + WITA_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWitaMonthStartDateString(tsMs = Date.now()): string {
  const today = getWitaDateString(tsMs);
  return `${today.slice(0, 7)}-01`;
}

export function isWithinWitaDateRange(
  isoDate: string,
  startDate: string,
  endDate: string
): boolean {
  const d = getWitaDateString(isoDate);
  if (startDate && d < startDate) return false;
  if (endDate && d > endDate) return false;
  return true;
}

export function isOfferOverdueOrNewCycle(
  offer: Pick<FoOfferHandle, 'status' | 'createdAt' | 'createdCycleKey'>,
  nowMs = Date.now()
): boolean {
  if (offer.status === 'done') return false;
  const currentCycle = getMataramCycleKey(nowMs);
  if (currentCycle > offer.createdCycleKey) {
    return true;
  }
  const createdMs = Date.parse(offer.createdAt);
  if (!Number.isNaN(createdMs) && nowMs - createdMs >= 24 * 60 * 60 * 1000) {
    return true;
  }
  return false;
}

export function buildActorKeyFromSessionUser(user?: {
  authType?: 'staff' | string;
  username?: string;
  email?: string;
} | null): string {
  if (!user) return '';
  if (user.username && user.username.trim()) {
    return `staff:${user.username.trim().toLowerCase()}`;
  }
  if (user.email && user.email.trim()) {
    return `staff:${user.email.trim().toLowerCase()}`;
  }
  return '';
}

export function hasUserAckedCycle(
  offer: FoOfferHandle,
  actorKey: string,
  cycleKey: string
): boolean {
  if (!actorKey) return false;
  return offer.acks.some(
    (a) => a.userKey === actorKey && a.cycleKey === cycleKey
  );
}

export async function fetchActiveOffers(): Promise<OffersSnapshotResponse> {
  const res = await authFetch('/api/fo/offers', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memuat daftar Offer Handle.');
  }
  return data as OffersSnapshotResponse;
}

export async function acknowledgeOfferHandle(
  id: string
): Promise<OffersSnapshotResponse & { offer: FoOfferHandle }> {
  const res = await authFetch(
    `/api/fo/offers/${encodeURIComponent(id)}/acknowledge`,
    { method: 'POST' }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal melakukan Acknowledge.');
  }
  return data;
}

export async function updateOfferHandleStatus(
  id: string,
  status: OfferHandleStatus
): Promise<OffersSnapshotResponse & { offer: FoOfferHandle }> {
  const res = await authFetch(
    `/api/fo/offers/${encodeURIComponent(id)}/status`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memperbarui status Offer Handle.');
  }
  return data;
}

export async function fetchFoState(): Promise<FoStateResponse> {
  const res = await authFetch('/api/fo/state', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memuat data operasional FO.');
  }
  return data as FoStateResponse;
}

export async function saveFoSettings(payload: {
  vehicles?: Array<{
    id?: string;
    name: string;
    plateNumber?: string;
    fuelTypeId: string;
    initialKm?: number;
    lastKm?: number;
  }>;
  fuelTypes?: Array<{
    id?: string;
    name: string;
    pricePerLiter: number;
  }>;
  offerCategories?: string[];
  departments?: string[];
  priorities?: string[];
  whatsappGateway?: FoWaGatewayUpdateInput;
  sheetsSync?: SheetsSyncUpdateInput;
}): Promise<FoStateResponse> {
  const res = await authFetch('/api/fo/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyimpan pengaturan FO.');
  }
  return data.state as FoStateResponse;
}

export async function testFoSheetsConnection(): Promise<SheetsSyncActionResult> {
  const res = await authFetch('/api/fo/sheets/test', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menguji koneksi Spreadsheet FO.');
  }
  return data as SheetsSyncActionResult;
}

export async function syncFoSheetsNow(): Promise<SheetsSyncActionResult> {
  const res = await authFetch('/api/fo/sheets/sync', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyinkronkan data FO ke Spreadsheet.');
  }
  return data as SheetsSyncActionResult;
}

export async function pullFoSheets(): Promise<SheetsSyncActionResult> {
  const res = await authFetch('/api/fo/sheets/pull', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memulihkan data FO dari Spreadsheet.');
  }
  return data as SheetsSyncActionResult;
}

export async function createFuelLog(payload: {
  vehicleId: string;
  currentKm: number;
  totalAmountIdr: number;
  locationLabel?: string;
  latitude?: number | null;
  longitude?: number | null;
  receiptDriveFileId?: string;
  receiptDriveUrl?: string;
  receiptFileName?: string;
}): Promise<FoStateResponse> {
  const res = await authFetch('/api/fo/fuel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyimpan data isi bahan bakar.');
  }
  return data.state as FoStateResponse;
}

export async function createCarLog(payload: {
  vehicleId: string;
  currentKm: number;
  direction: CarLogDirection;
  department?: string;
  notes?: string;
}): Promise<FoStateResponse> {
  const res = await authFetch('/api/fo/car-logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyimpan Car Log.');
  }
  return data.state as FoStateResponse;
}

export async function createCarChecklist(payload: {
  vehicleId: string;
  checkDate?: string;
  timeCheck?: FoCarCheckTimeSlot;
  lastServiceKm?: number;
  nextServiceKm?: number;
  actualKm: number;
  replacement?: string;
  fuelMeter?: FoFuelMeterLevel;
  items: FoCarChecklistItems;
  note?: string;
  pictureDriveFileId?: string;
  pictureDriveUrl?: string;
  pictureFileName?: string;
}): Promise<{ state: FoStateResponse; checklist: FoCarChecklist }> {
  const res = await authFetch('/api/fo/car-checklists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyimpan Car Checklist.');
  }
  return {
    state: data.state as FoStateResponse,
    checklist: data.checklist as FoCarChecklist,
  };
}

export async function deleteCarChecklist(id: string): Promise<FoStateResponse> {
  const res = await authFetch(
    `/api/fo/car-checklists/${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menghapus Car Checklist.');
  }
  return data.state as FoStateResponse;
}

export async function createOfferHandle(payload: {
  roomNumber?: string;
  guestName?: string;
  detail: string;
  category?: string;
  department?: string;
  priority?: string;
}): Promise<{
  state: FoStateResponse;
  offer: FoOfferHandle;
  waNotification?: FoOfferWaDispatch;
}> {
  const res = await authFetch('/api/fo/offers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal membuat Offer Handle.');
  }
  return {
    state: data.state as FoStateResponse,
    offer: data.offer as FoOfferHandle,
    waNotification: data.waNotification as FoOfferWaDispatch | undefined,
  };
}

export async function deleteOfferHandle(id: string): Promise<FoStateResponse> {
  const res = await authFetch(`/api/fo/offers/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menghapus Offer Handle.');
  }
  return data.state as FoStateResponse;
}

export async function fetchWorkOrders(): Promise<WorkOrdersSnapshotResponse> {
  const res = await authFetch('/api/workorders', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memuat daftar Work Order.');
  }
  return data as WorkOrdersSnapshotResponse;
}

export async function compressWoPhotoToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File harus berupa gambar (JPG, PNG, atau WebP).');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Format gambar tidak dapat diproses.'));
    el.src = dataUrl;
  });

  const maxSide = 960;
  let { width, height } = img;
  if (width > maxSide || height > maxSide) {
    const ratio = Math.min(maxSide / width, maxSide / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan foto.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.72;
  let out = canvas.toDataURL('image/jpeg', quality);
  while (out.length > 340_000 && quality > 0.35) {
    quality -= 0.1;
    out = canvas.toDataURL('image/jpeg', quality);
  }
  if (out.length > 360_000) {
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.max(1, Math.round(width * 0.7));
    smallCanvas.height = Math.max(1, Math.round(height * 0.7));
    const sCtx = smallCanvas.getContext('2d');
    if (sCtx) {
      sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
      out = smallCanvas.toDataURL('image/jpeg', 0.6);
    }
  }
  if (out.length > 360_000) {
    throw new Error('Ukuran foto terlalu besar setelah dikompres. Coba foto lain.');
  }
  return out;
}

export async function createWorkOrder(payload: {
  roomNumber?: string;
  title?: string;
  detail: string;
  category?: string;
  department: string;
  priority?: string;
  photoDataUrl?: string;
}): Promise<
  WorkOrdersSnapshotResponse & {
    workOrder: FoWorkOrder;
    waNotification?: FoOfferWaDispatch;
  }
> {
  const res = await authFetch('/api/workorders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal membuat Work Order.');
  }
  return data;
}

export async function updateWorkOrderStatus(
  id: string,
  status: WorkOrderStatus,
  note?: string,
  photoDataUrl?: string
): Promise<WorkOrdersSnapshotResponse & { workOrder: FoWorkOrder }> {
  const res = await authFetch(`/api/workorders/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status,
      ...(note !== undefined ? { note } : {}),
      ...(photoDataUrl ? { photoDataUrl } : {}),
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memperbarui status Work Order.');
  }
  return data;
}

export async function deleteWorkOrder(
  id: string
): Promise<WorkOrdersSnapshotResponse> {
  const res = await authFetch(`/api/workorders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menghapus Work Order.');
  }
  return data;
}

export async function createCardInventoryLog(payload: {
  dateWita?: string;
  shift: FoCardShift;
  guestCount: number;
  foDeskCount: number;
  fomSpareCount: number;
  notes?: string;
}): Promise<{ state: FoStateResponse; log: FoCardInventoryLog }> {
  const res = await authFetch('/api/fo/card-logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyimpan inventaris kartu kamar.');
  }
  return {
    state: data.state as FoStateResponse,
    log: data.log as FoCardInventoryLog,
  };
}

export async function deleteCardInventoryLog(id: string): Promise<FoStateResponse> {
  const res = await authFetch(`/api/fo/card-logs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menghapus data inventaris kartu kamar.');
  }
  return data.state as FoStateResponse;
}

export async function saveCardConfig(payload: {
  totalBaselineCards?: number;
  sheetsSync?: SheetsSyncUpdateInput;
}): Promise<FoStateResponse> {
  const res = await authFetch('/api/fo/card-config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyimpan pengaturan FO Card.');
  }
  return data.state as FoStateResponse;
}

export async function testCardSheetsConnection(): Promise<SheetsSyncActionResult> {
  const res = await authFetch('/api/fo/card-sheets/test', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menguji koneksi Spreadsheet FO Card.');
  }
  return data as SheetsSyncActionResult;
}

export async function syncCardSheetsNow(): Promise<SheetsSyncActionResult> {
  const res = await authFetch('/api/fo/card-sheets/sync', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyinkronkan data FO Card ke Spreadsheet.');
  }
  return data as SheetsSyncActionResult;
}

export async function pullCardSheets(): Promise<SheetsSyncActionResult> {
  const res = await authFetch('/api/fo/card-sheets/pull', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memulihkan data FO Card dari Spreadsheet.');
  }
  return data as SheetsSyncActionResult;
}

export async function saveWoSheetsConfig(
  payload: SheetsSyncUpdateInput
): Promise<{ ok: boolean; sheetsSync: SheetsSyncConfig; state: FoStateResponse }> {
  const res = await authFetch('/api/fo/wo-sheets-config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyimpan konfigurasi Spreadsheet Work Order.');
  }
  return data as { ok: boolean; sheetsSync: SheetsSyncConfig; state: FoStateResponse };
}

export async function testWoSheetsConnection(): Promise<SheetsSyncActionResult> {
  const res = await authFetch('/api/fo/wo-sheets/test', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menguji koneksi Spreadsheet Work Order.');
  }
  return data as SheetsSyncActionResult;
}

export async function syncWoSheetsNow(): Promise<SheetsSyncActionResult> {
  const res = await authFetch('/api/fo/wo-sheets/sync', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyinkronkan Work Order ke Spreadsheet.');
  }
  return data as SheetsSyncActionResult;
}

export async function pullWoSheets(): Promise<SheetsSyncActionResult> {
  const res = await authFetch('/api/fo/wo-sheets/pull', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memulihkan Work Order dari Spreadsheet.');
  }
  return data as SheetsSyncActionResult;
}

export async function testFoWaGateway(payload: {
  phone: string;
  provider?: WaGatewayProvider;
  apiUrl?: string;
  apiToken?: string;
  phoneNumberId?: string;
}): Promise<{ ok: boolean; provider: WaGatewayProvider; targetPhone: string; message: string }> {
  const res = await authFetch('/api/fo/wa/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal mengirim pesan WhatsApp tes.');
  }
  return data as {
    ok: boolean;
    provider: WaGatewayProvider;
    targetPhone: string;
    message: string;
  };
}
