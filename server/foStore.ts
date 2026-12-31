import fs from 'fs';
import path from 'path';
import {
  maskWaToken,
  type FoOfferWaDispatch,
  type FoWaGatewayPublicConfig,
  type FoWaGatewayStoredConfig,
  type WaGatewayProvider,
} from './waNotifier.ts';
import {
  callGoogleAppsScript,
  sanitizeStoredSheetsSync,
  toPublicSheetsSync,
  validateGoogleAppsScriptUrl,
  type SheetsSyncPublicConfig,
  type SheetsSyncStoredConfig,
} from './appsScriptSync.ts';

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
  sheetsSync?: SheetsSyncStoredConfig;
  updatedAt: string;
}

export interface FoCardPublicConfig {
  totalBaselineCards: number;
  sheetsSync: SheetsSyncPublicConfig;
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

export type WaNotificationCategory =
  | 'hk_pa'
  | 'hk_room'
  | 'hr_permit_hr'
  | 'hr_permit_security'
  | 'kitchen_expiry'
  | 'gstore_notice';

export const WA_NOTIFICATION_CATEGORIES: WaNotificationCategory[] = [
  'hk_pa',
  'hk_room',
  'hr_permit_hr',
  'hr_permit_security',
  'kitchen_expiry',
  'gstore_notice',
];

export const DEFAULT_KITCHEN_EXPIRY_DAYS = [7, 3, 1, 0];

export interface WaNotificationRulesConfig {
  recipients: Record<WaNotificationCategory, string[]>;
  kitchenExpiryDays: number[];
  updatedAt?: string;
}

export interface FoSettings {
  vehicles: FoVehicle[];
  fuelTypes: FoFuelType[];
  offerCategories: string[];
  departments: string[];
  priorities: string[];
  whatsappGateway?: FoWaGatewayStoredConfig;
  waNotificationRules?: WaNotificationRulesConfig;
  sheetsSync?: SheetsSyncStoredConfig;
  woSheetsSync?: SheetsSyncStoredConfig;
  updatedAt: string;
}

export interface FoPublicSettings
  extends Omit<FoSettings, 'whatsappGateway' | 'sheetsSync' | 'woSheetsSync'> {
  whatsappGateway: FoWaGatewayPublicConfig;
  sheetsSync: SheetsSyncPublicConfig;
  woSheetsSync: SheetsSyncPublicConfig;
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

export interface FoDatabaseState {
  settings: FoSettings;
  fuelLogs: FoFuelLog[];
  carLogs: FoCarLog[];
  carChecklists: FoCarChecklist[];
  offerHandles: FoOfferHandle[];
  workOrders: FoWorkOrder[];
  cardConfig?: FoCardConfig;
  cardLogs?: FoCardInventoryLog[];
  history: FoHistoryEntry[];
}

export interface FoActorInfo {
  key: string;
  name: string;
  department: string;
  whatsappNumber?: string;
  isOwner?: boolean;
}

export interface FoStoreOptions {
  skipDisk?: boolean;
  initialState?: Partial<FoDatabaseState>;
  onChange?: (state: FoDatabaseState) => void;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const FO_DB_FILE = path.join(DATA_DIR, 'fo-db.json');

const WITA_OFFSET_MS = 8 * 60 * 60 * 1000;
const CYCLE_ROLLOVER_HOUR_MS = 2 * 60 * 60 * 1000; // 02:00 AM WITA

/**
 * Operational day cycle key for Aston Inn Mataram (WITA UTC+8).
 * Rolls over at 02:00 AM local WITA time.
 */
export function getMataramCycleKey(tsMs = Date.now()): string {
  const shifted = new Date(tsMs + WITA_OFFSET_MS - CYCLE_ROLLOVER_HOUR_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

export const DEFAULT_DEPARTMENTS = [
  'Front Office',
  'Finance',
  'Engineering',
  'Housekeeping',
  'F&B',
  'Sales & Marketing',
  'HRD',
  'IT',
  'Security',
];

export const DEFAULT_OFFER_CATEGORIES = [
  'Housekeeping',
  'Engineering',
  'Room Service',
  'Transport',
  'Concierge',
  'Complaint',
  'Other',
];

export const DEFAULT_PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'];

export function createInitialFoState(): FoDatabaseState {
  const now = new Date().toISOString();
  const fuelTypes: FoFuelType[] = [
    { id: 'fuel-pertalite', name: 'Pertalite', pricePerLiter: 10000, updatedAt: now },
    { id: 'fuel-pertamax', name: 'Pertamax', pricePerLiter: 12950, updatedAt: now },
    { id: 'fuel-dexlite', name: 'Dexlite', pricePerLiter: 14550, updatedAt: now },
    { id: 'fuel-pertamina-dex', name: 'Pertamina Dex', pricePerLiter: 15100, updatedAt: now },
    { id: 'fuel-biosolar', name: 'Bio Solar', pricePerLiter: 6800, updatedAt: now },
  ];
  const vehicles: FoVehicle[] = [
    {
      id: 'veh-innova-ops',
      name: 'Toyota Innova Reborn Ops',
      plateNumber: 'DR 1001 AM',
      fuelTypeId: 'fuel-dexlite',
      initialKm: 42500,
      lastKm: 42500,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'veh-avanza-shuttle',
      name: 'Toyota Avanza Guest Shuttle',
      plateNumber: 'DR 1002 AM',
      fuelTypeId: 'fuel-pertamax',
      initialKm: 28100,
      lastKm: 28100,
      createdAt: now,
      updatedAt: now,
    },
  ];
  return {
    settings: {
      vehicles,
      fuelTypes,
      offerCategories: [...DEFAULT_OFFER_CATEGORIES],
      departments: [...DEFAULT_DEPARTMENTS],
      priorities: [...DEFAULT_PRIORITIES],
      whatsappGateway: {
        enabled: false,
        provider: 'none',
        apiUrl: '',
        apiToken: '',
        phoneNumberId: '',
      },
      sheetsSync: {
        enabled: true,
        scriptUrl:
          'https://script.google.com/macros/s/AKfycbwFRu8APtoMHbN3yExz-TD1ggsun903O5rBB6I2Fiq3e-JxvWhsjsYrsEFF2DLJg7f_/exec',
        scriptSecret: '',
      },
      woSheetsSync: {
        enabled: true,
        scriptUrl:
          'https://script.google.com/macros/s/AKfycbxekphNvMDIy4ak1tJX_cmdwOubD9RIbbniC1ebt1QZ-D4wssZIvxzOG4zqDTNVQDUF/exec',
        scriptSecret: '',
      },
      updatedAt: now,
    },
    fuelLogs: [],
    carLogs: [],
    carChecklists: [],
    offerHandles: [],
    workOrders: [],
    cardConfig: {
      totalBaselineCards: 300,
      sheetsSync: {
        enabled: true,
        scriptUrl:
          'https://script.google.com/macros/s/AKfycbzNuiqag69U3kaK3X8oeFqa_JnOWDd1exyoO-2_AhVTnIi2h-zFwik3Rlo0TNtrelM/exec',
        scriptSecret: '',
      },
      updatedAt: now,
    },
    cardLogs: [],
    history: [],
  };
}

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

function cleanStringList(input: unknown, fallback: string[], maxLen = 60): string[] {
  if (!Array.isArray(input)) return [...fallback];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.length > 0 ? out : [...fallback];
}

function hydrateState(raw?: Partial<FoDatabaseState>): FoDatabaseState {
  const base = createInitialFoState();
  if (!raw || typeof raw !== 'object') return base;

  const settingsRaw = raw.settings;
  const fuelTypes: FoFuelType[] =
    Array.isArray(settingsRaw?.fuelTypes) && settingsRaw.fuelTypes.length > 0
      ? settingsRaw.fuelTypes
          .filter((f) => f && typeof f.name === 'string' && f.name.trim())
          .map((f) => ({
            id: typeof f.id === 'string' && f.id.trim() ? f.id.trim() : makeId('fuel'),
            name: f.name.trim().slice(0, 60),
            pricePerLiter: Math.max(100, Number(f.pricePerLiter) || 10000),
            updatedAt: typeof f.updatedAt === 'string' ? f.updatedAt : base.settings.updatedAt,
          }))
      : base.settings.fuelTypes;

  const defaultFuelId = fuelTypes[0]?.id || 'fuel-pertalite';
  const vehicles: FoVehicle[] =
    Array.isArray(settingsRaw?.vehicles)
      ? settingsRaw.vehicles
          .filter((v) => v && typeof v.name === 'string' && v.name.trim())
          .map((v) => {
            const initKm = Math.max(0, Math.round(Number(v.initialKm) || 0));
            const lastKm = Math.max(initKm, Math.round(Number(v.lastKm) || initKm));
            return {
              id: typeof v.id === 'string' && v.id.trim() ? v.id.trim() : makeId('veh'),
              name: v.name.trim().slice(0, 80),
              plateNumber: typeof v.plateNumber === 'string' ? v.plateNumber.trim().slice(0, 32) : '',
              fuelTypeId:
                typeof v.fuelTypeId === 'string' && fuelTypes.some((f) => f.id === v.fuelTypeId)
                  ? v.fuelTypeId
                  : defaultFuelId,
              initialKm: initKm,
              lastKm,
              createdAt: typeof v.createdAt === 'string' ? v.createdAt : base.settings.updatedAt,
              updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : base.settings.updatedAt,
            };
          })
      : base.settings.vehicles;

  return {
    settings: {
      vehicles,
      fuelTypes,
      offerCategories: cleanStringList(settingsRaw?.offerCategories, DEFAULT_OFFER_CATEGORIES),
      departments: cleanStringList(settingsRaw?.departments, DEFAULT_DEPARTMENTS),
      priorities: cleanStringList(settingsRaw?.priorities, DEFAULT_PRIORITIES),
      whatsappGateway: sanitizeStoredGateway(settingsRaw?.whatsappGateway),
      waNotificationRules: sanitizeWaNotificationRules(settingsRaw?.waNotificationRules),
      sheetsSync:
        settingsRaw?.sheetsSync !== undefined
          ? sanitizeStoredSheetsSync(settingsRaw.sheetsSync)
          : base.settings.sheetsSync,
      woSheetsSync: (() => {
        const sanitized = sanitizeStoredSheetsSync(settingsRaw?.woSheetsSync);
        if (!sanitized.scriptUrl && base.settings.woSheetsSync?.scriptUrl) {
          return {
            ...sanitized,
            enabled: base.settings.woSheetsSync.enabled,
            scriptUrl: base.settings.woSheetsSync.scriptUrl,
          };
        }
        return sanitized;
      })(),
      updatedAt:
        typeof settingsRaw?.updatedAt === 'string'
          ? settingsRaw.updatedAt
          : base.settings.updatedAt,
    },
    fuelLogs: Array.isArray(raw.fuelLogs) ? raw.fuelLogs : [],
    carLogs: Array.isArray(raw.carLogs) ? raw.carLogs : [],
    carChecklists: Array.isArray(raw.carChecklists) ? raw.carChecklists : [],
    offerHandles: Array.isArray(raw.offerHandles) ? raw.offerHandles : [],
    workOrders: Array.isArray(raw.workOrders) ? raw.workOrders : [],
    cardConfig: {
      totalBaselineCards: Math.max(
        0,
        Math.round(Number(raw.cardConfig?.totalBaselineCards ?? base.cardConfig?.totalBaselineCards ?? 300))
      ),
      sheetsSync: (() => {
        const sanitized = sanitizeStoredSheetsSync(raw.cardConfig?.sheetsSync);
        if (!sanitized.scriptUrl && base.cardConfig?.sheetsSync?.scriptUrl) {
          return {
            ...sanitized,
            enabled: base.cardConfig.sheetsSync.enabled,
            scriptUrl: base.cardConfig.sheetsSync.scriptUrl,
          };
        }
        return sanitized;
      })(),
      updatedAt:
        typeof raw.cardConfig?.updatedAt === 'string'
          ? raw.cardConfig.updatedAt
          : base.settings.updatedAt,
    },
    cardLogs: Array.isArray(raw.cardLogs) ? raw.cardLogs : [],
    history: Array.isArray(raw.history) ? raw.history : [],
  };
}

function sanitizeWaRecipientKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().toLowerCase().slice(0, 160);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 40) break;
  }
  return out;
}

function sanitizeKitchenExpiryDays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [...DEFAULT_KITCHEN_EXPIRY_DAYS];
  const seen = new Set<number>();
  const out: number[] = [];
  for (const val of raw) {
    const num = Number(val);
    if (!Number.isFinite(num)) continue;
    const d = Math.round(num);
    if (d < 0 || d > 60 || seen.has(d)) continue;
    seen.add(d);
    out.push(d);
  }
  out.sort((a, b) => b - a);
  return out.length > 0 ? out.slice(0, 10) : [...DEFAULT_KITCHEN_EXPIRY_DAYS];
}

export function sanitizeWaNotificationRules(
  raw: unknown
): WaNotificationRulesConfig {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const recRaw =
    obj.recipients && typeof obj.recipients === 'object'
      ? (obj.recipients as Record<string, unknown>)
      : {};
  const recipients: Record<WaNotificationCategory, string[]> = {
    hk_pa: sanitizeWaRecipientKeys(recRaw.hk_pa),
    hk_room: sanitizeWaRecipientKeys(recRaw.hk_room),
    hr_permit_hr: sanitizeWaRecipientKeys(recRaw.hr_permit_hr),
    hr_permit_security: sanitizeWaRecipientKeys(recRaw.hr_permit_security),
    kitchen_expiry: sanitizeWaRecipientKeys(recRaw.kitchen_expiry),
    gstore_notice: sanitizeWaRecipientKeys(recRaw.gstore_notice),
  };
  return {
    recipients,
    kitchenExpiryDays: sanitizeKitchenExpiryDays(obj.kitchenExpiryDays),
    ...(typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
      ? { updatedAt: obj.updatedAt.trim() }
      : {}),
  };
}

function sanitizeGatewayProvider(raw: unknown): WaGatewayProvider {
  if (raw === 'fonnte' || raw === 'webhook' || raw === 'meta_cloud') {
    return raw;
  }
  return 'none';
}

function sanitizeWoPhotoDataUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim();
  if (!clean) return '';
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(clean)) return '';
  if (clean.length > 360_000) return '';
  return clean;
}

function sanitizeStoredGateway(raw: unknown): FoWaGatewayStoredConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const provider = sanitizeGatewayProvider(obj.provider);
  return {
    enabled: Boolean(obj.enabled) && provider !== 'none',
    provider,
    apiUrl: typeof obj.apiUrl === 'string' ? obj.apiUrl.trim().slice(0, 300) : '',
    apiToken: typeof obj.apiToken === 'string' ? obj.apiToken.trim().slice(0, 500) : '',
    phoneNumberId:
      typeof obj.phoneNumberId === 'string'
        ? obj.phoneNumberId.trim().slice(0, 100)
        : '',
  };
}

function toPublicGatewayConfig(
  stored?: FoWaGatewayStoredConfig
): FoWaGatewayPublicConfig {
  const clean = sanitizeStoredGateway(stored);
  const token = (clean.apiToken || '').trim();
  return {
    enabled: clean.enabled,
    provider: clean.provider,
    apiUrl: clean.apiUrl || '',
    phoneNumberId: clean.phoneNumberId || '',
    tokenConfigured: token.length > 0,
    maskedToken: maskWaToken(token),
  };
}

const IS_CLOUDFLARE_RUNTIME =
  typeof (globalThis as Record<string, unknown>).WebSocketPair !== 'undefined' ||
  (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers');

export class FoStore {
  private state: FoDatabaseState;
  private skipDisk: boolean;
  private onChange?: (state: FoDatabaseState) => void;

  constructor(options: FoStoreOptions = {}) {
    this.skipDisk = Boolean(options.skipDisk) || IS_CLOUDFLARE_RUNTIME;
    this.onChange = options.onChange;
    if (options.initialState) {
      this.state = hydrateState(options.initialState);
    } else if (!this.skipDisk) {
      this.state = this.loadFromDisk();
    } else {
      this.state = createInitialFoState();
    }
  }

  private loadFromDisk(): FoDatabaseState {
    if (this.skipDisk) {
      return createInitialFoState();
    }
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(FO_DB_FILE)) {
      const init = createInitialFoState();
      this.writeToDisk(init);
      return init;
    }
    try {
      const raw = fs.readFileSync(FO_DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<FoDatabaseState>;
      return hydrateState(parsed);
    } catch {
      const init = createInitialFoState();
      this.writeToDisk(init);
      return init;
    }
  }

  private writeToDisk(state: FoDatabaseState): void {
    if (this.skipDisk) return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${FO_DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf-8');
    fs.renameSync(tmp, FO_DB_FILE);
  }

  private persist(): void {
    if (!this.skipDisk) {
      this.writeToDisk(this.state);
    }
    this.onChange?.(this.state);
  }

  private appendHistory(entry: Omit<FoHistoryEntry, 'id' | 'timestamp'> & { timestamp?: string }): void {
    this.state.history.unshift({
      id: makeId('hist'),
      category: entry.category,
      action: entry.action,
      summary: entry.summary,
      actorKey: entry.actorKey,
      actorName: entry.actorName,
      actorDepartment: entry.actorDepartment || '-',
      timestamp: entry.timestamp || new Date().toISOString(),
      relatedId: entry.relatedId,
    });
    if (this.state.history.length > 800) {
      this.state.history.length = 800;
    }
  }

  public replaceState(raw: Partial<FoDatabaseState>): void {
    this.state = hydrateState(raw);
  }

  public getRawState(): FoDatabaseState {
    return this.state;
  }

  public getPublicSettings(): FoPublicSettings {
    const { whatsappGateway, sheetsSync, woSheetsSync, ...rest } = this.state.settings;
    return {
      ...rest,
      whatsappGateway: toPublicGatewayConfig(whatsappGateway),
      sheetsSync: toPublicSheetsSync(sheetsSync),
      woSheetsSync: toPublicSheetsSync(woSheetsSync),
    };
  }

  public getWaGatewayConfig(): FoWaGatewayStoredConfig {
    return sanitizeStoredGateway(this.state.settings.whatsappGateway);
  }

  public getPublicWaGatewayConfig(): FoWaGatewayPublicConfig {
    return toPublicGatewayConfig(this.state.settings.whatsappGateway);
  }

  public updateWaGatewayConfig(
    input: {
      enabled?: boolean;
      provider?: WaGatewayProvider;
      apiUrl?: string;
      apiToken?: string;
      phoneNumberId?: string;
      clearToken?: boolean;
    },
    actor?: FoActorInfo
  ): FoWaGatewayPublicConfig {
    const prev = sanitizeStoredGateway(this.state.settings.whatsappGateway);
    const provider =
      input.provider !== undefined
        ? sanitizeGatewayProvider(input.provider)
        : prev.provider;
    const nextToken = input.clearToken
      ? ''
      : typeof input.apiToken === 'string' && input.apiToken.trim()
        ? input.apiToken.trim().slice(0, 500)
        : prev.apiToken || '';
    const nextApiUrl =
      typeof input.apiUrl === 'string'
        ? input.apiUrl.trim().slice(0, 300)
        : prev.apiUrl || '';
    if (nextApiUrl) {
      let parsed: URL;
      try {
        parsed = new URL(nextApiUrl);
      } catch {
        throw new Error('Endpoint URL Gateway WhatsApp tidak valid.');
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Endpoint URL Gateway harus diawali http:// atau https://.');
      }
    }
    const nextGateway: FoWaGatewayStoredConfig = {
      enabled:
        input.enabled !== undefined
          ? Boolean(input.enabled) && provider !== 'none'
          : prev.enabled && provider !== 'none',
      provider,
      apiUrl: nextApiUrl,
      phoneNumberId:
        typeof input.phoneNumberId === 'string'
          ? input.phoneNumberId.trim().slice(0, 100)
          : prev.phoneNumberId || '',
      apiToken: nextToken,
    };
    const now = new Date().toISOString();
    this.state.settings = {
      ...this.state.settings,
      whatsappGateway: nextGateway,
      updatedAt: now,
    };
    if (actor) {
      this.appendHistory({
        category: 'settings',
        action: 'UPDATE_WA_GATEWAY',
        summary: `Gateway WhatsApp diperbarui (provider: ${nextGateway.provider}, aktif: ${nextGateway.enabled ? 'Ya' : 'Tidak'}).`,
        actorKey: actor.key,
        actorName: actor.name,
        actorDepartment: actor.department,
        timestamp: now,
      });
    }
    this.persist();
    return toPublicGatewayConfig(nextGateway);
  }

  public getWaNotificationRules(): WaNotificationRulesConfig {
    return sanitizeWaNotificationRules(this.state.settings.waNotificationRules);
  }

  public updateWaNotificationRules(
    input: {
      recipients?: Partial<Record<WaNotificationCategory, string[]>>;
      kitchenExpiryDays?: number[];
    },
    actor?: FoActorInfo
  ): WaNotificationRulesConfig {
    const prev = sanitizeWaNotificationRules(this.state.settings.waNotificationRules);
    const mergedRecipients: Record<WaNotificationCategory, string[]> = {
      hk_pa:
        input.recipients?.hk_pa !== undefined
          ? sanitizeWaRecipientKeys(input.recipients.hk_pa)
          : prev.recipients.hk_pa,
      hk_room:
        input.recipients?.hk_room !== undefined
          ? sanitizeWaRecipientKeys(input.recipients.hk_room)
          : prev.recipients.hk_room,
      hr_permit_hr:
        input.recipients?.hr_permit_hr !== undefined
          ? sanitizeWaRecipientKeys(input.recipients.hr_permit_hr)
          : prev.recipients.hr_permit_hr,
      hr_permit_security:
        input.recipients?.hr_permit_security !== undefined
          ? sanitizeWaRecipientKeys(input.recipients.hr_permit_security)
          : prev.recipients.hr_permit_security,
      kitchen_expiry:
        input.recipients?.kitchen_expiry !== undefined
          ? sanitizeWaRecipientKeys(input.recipients.kitchen_expiry)
          : prev.recipients.kitchen_expiry,
      gstore_notice:
        input.recipients?.gstore_notice !== undefined
          ? sanitizeWaRecipientKeys(input.recipients.gstore_notice)
          : prev.recipients.gstore_notice,
    };
    const nextRules: WaNotificationRulesConfig = {
      recipients: mergedRecipients,
      kitchenExpiryDays:
        input.kitchenExpiryDays !== undefined
          ? sanitizeKitchenExpiryDays(input.kitchenExpiryDays)
          : prev.kitchenExpiryDays,
      updatedAt: new Date().toISOString(),
    };
    this.state.settings = {
      ...this.state.settings,
      waNotificationRules: nextRules,
      updatedAt: nextRules.updatedAt!,
    };
    if (actor) {
      this.appendHistory({
        category: 'settings',
        action: 'UPDATE_WA_RULES',
        summary: `Aturan penerima notifikasi WA diperbarui (expired kitchen: ${nextRules.kitchenExpiryDays
          .map((d) => (d === 0 ? 'Hari H' : `H-${d}`))
          .join(', ')}).`,
        actorKey: actor.key,
        actorName: actor.name,
        actorDepartment: actor.department,
        timestamp: nextRules.updatedAt!,
      });
    }
    this.persist();
    return nextRules;
  }

  public getSheetsSyncConfig(): SheetsSyncStoredConfig {
    return sanitizeStoredSheetsSync(this.state.settings.sheetsSync);
  }

  public getWoSheetsSyncConfig(): SheetsSyncStoredConfig {
    return sanitizeStoredSheetsSync(this.state.settings.woSheetsSync);
  }

  public getPublicCardConfig(): FoCardPublicConfig {
    const cfg = this.state.cardConfig;
    return {
      totalBaselineCards: Math.max(0, Math.round(Number(cfg?.totalBaselineCards ?? 300))),
      sheetsSync: toPublicSheetsSync(cfg?.sheetsSync),
      updatedAt: cfg?.updatedAt || this.state.settings.updatedAt,
    };
  }

  public getCardSheetsSyncConfig(): SheetsSyncStoredConfig {
    return sanitizeStoredSheetsSync(this.state.cardConfig?.sheetsSync);
  }

  public getCardStats7Days(): FoCardDailyStat[] {
    const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const shiftRank: Record<FoCardShift, number> = {
      Morning: 1,
      Afternoon: 2,
      Night: 3,
    };
    const nowWita = new Date(Date.now() + WITA_OFFSET_MS);
    const logs = Array.isArray(this.state.cardLogs) ? this.state.cardLogs : [];
    const baselineDefault = Math.max(0, Math.round(Number(this.state.cardConfig?.totalBaselineCards ?? 300)));

    const stats: FoCardDailyStat[] = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(Date.UTC(
        nowWita.getUTCFullYear(),
        nowWita.getUTCMonth(),
        nowWita.getUTCDate() - offset
      ));
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      const dateWita = `${y}-${m}-${day}`;
      const shortDay = dayNames[d.getUTCDay()];
      const label = `${shortDay}, ${d.getUTCDate()} ${monthNames[d.getUTCMonth()]}`;

      const dayLogs = logs
        .filter((l) => l.dateWita === dateWita)
        .sort((a, b) => {
          const rankDiff = (shiftRank[b.shift] || 0) - (shiftRank[a.shift] || 0);
          if (rankDiff !== 0) return rankDiff;
          return (b.submittedAt || '').localeCompare(a.submittedAt || '');
        });

      const latest = dayLogs[0];
      if (latest) {
        stats.push({
          dateWita,
          label,
          shortDay,
          shiftsRecorded: dayLogs.length,
          guestCount: latest.guestCount,
          foDeskCount: latest.foDeskCount,
          fomSpareCount: latest.fomSpareCount,
          totalCounted: latest.totalCounted,
          baselineTotal: latest.baselineTotal,
          lostCount: latest.lostCount,
          latestShift: latest.shift,
          latestActorName: latest.actorName,
          latestSubmittedAt: latest.submittedAt,
        });
      } else {
        stats.push({
          dateWita,
          label,
          shortDay,
          shiftsRecorded: 0,
          guestCount: 0,
          foDeskCount: 0,
          fomSpareCount: 0,
          totalCounted: 0,
          baselineTotal: baselineDefault,
          lostCount: 0,
          latestShift: '',
        });
      }
    }
    return stats;
  }

  public getSnapshot() {
    return {
      ...this.state,
      settings: this.getPublicSettings(),
      cardConfig: this.getPublicCardConfig(),
      cardLogs: Array.isArray(this.state.cardLogs) ? this.state.cardLogs : [],
      cardDailyStats: this.getCardStats7Days(),
      currentCycleKey: getMataramCycleKey(),
    };
  }

  public getOffersSnapshot() {
    return {
      offerHandles: this.state.offerHandles,
      departments: this.state.settings.departments,
      offerCategories: this.state.settings.offerCategories,
      priorities: this.state.settings.priorities,
      currentCycleKey: getMataramCycleKey(),
    };
  }

  public getWorkOrdersSnapshot() {
    return {
      workOrders: this.state.workOrders,
      departments: this.state.settings.departments,
      offerCategories: this.state.settings.offerCategories,
      priorities: this.state.settings.priorities,
    };
  }

  public getDepartments(): string[] {
    return [...this.state.settings.departments];
  }

  public updateSettings(
    input: {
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
      whatsappGateway?: {
        enabled?: boolean;
        provider?: WaGatewayProvider;
        apiUrl?: string;
        phoneNumberId?: string;
        apiToken?: string;
        clearToken?: boolean;
      };
      sheetsSync?: {
        enabled?: boolean;
        scriptUrl?: string;
        scriptSecret?: string;
        clearSecret?: boolean;
      };
    },
    actor: FoActorInfo
  ): FoPublicSettings {
    const now = new Date().toISOString();
    const prev = this.state.settings;

    const nextFuelTypes: FoFuelType[] = Array.isArray(input.fuelTypes)
      ? input.fuelTypes
          .filter((f) => f && typeof f.name === 'string' && f.name.trim())
          .map((f) => {
            const price = Number(f.pricePerLiter);
            if (!Number.isFinite(price) || price <= 0) {
              throw new Error(`Harga bahan bakar "${f.name}" harus lebih dari 0.`);
            }
            return {
              id: typeof f.id === 'string' && f.id.trim() ? f.id.trim() : makeId('fuel'),
              name: f.name.trim().slice(0, 60),
              pricePerLiter: Math.round(price),
              updatedAt: now,
            };
          })
      : prev.fuelTypes;

    if (nextFuelTypes.length === 0) {
      throw new Error('Minimal harus ada 1 jenis bahan bakar di pengaturan.');
    }

    const validFuelIds = new Set(nextFuelTypes.map((f) => f.id));
    const fallbackFuelId = nextFuelTypes[0].id;

    const nextVehicles: FoVehicle[] = Array.isArray(input.vehicles)
      ? input.vehicles
          .filter((v) => v && typeof v.name === 'string' && v.name.trim())
          .map((v) => {
            const existing = prev.vehicles.find((pv) => pv.id === v.id);
            const initKm = Math.max(0, Math.round(Number(v.initialKm) || 0));
            const rawLastKm =
              v.lastKm !== undefined
                ? Math.round(Number(v.lastKm) || 0)
                : existing
                  ? existing.lastKm
                  : initKm;
            return {
              id: typeof v.id === 'string' && v.id.trim() ? v.id.trim() : makeId('veh'),
              name: v.name.trim().slice(0, 80),
              plateNumber: typeof v.plateNumber === 'string' ? v.plateNumber.trim().toUpperCase().slice(0, 32) : '',
              fuelTypeId: validFuelIds.has(v.fuelTypeId) ? v.fuelTypeId : fallbackFuelId,
              initialKm: initKm,
              lastKm: Math.max(initKm, rawLastKm),
              createdAt: existing?.createdAt || now,
              updatedAt: now,
            };
          })
      : prev.vehicles;

    let nextGateway = sanitizeStoredGateway(prev.whatsappGateway);
    if (input.whatsappGateway && typeof input.whatsappGateway === 'object') {
      const gwIn = input.whatsappGateway;
      const provider =
        gwIn.provider !== undefined
          ? sanitizeGatewayProvider(gwIn.provider)
          : nextGateway.provider;
      const nextToken = gwIn.clearToken
        ? ''
        : typeof gwIn.apiToken === 'string' && gwIn.apiToken.trim()
          ? gwIn.apiToken.trim().slice(0, 500)
          : nextGateway.apiToken || '';
      nextGateway = {
        enabled:
          gwIn.enabled !== undefined
            ? Boolean(gwIn.enabled) && provider !== 'none'
            : nextGateway.enabled && provider !== 'none',
        provider,
        apiUrl:
          typeof gwIn.apiUrl === 'string'
            ? gwIn.apiUrl.trim().slice(0, 300)
            : nextGateway.apiUrl || '',
        phoneNumberId:
          typeof gwIn.phoneNumberId === 'string'
            ? gwIn.phoneNumberId.trim().slice(0, 100)
            : nextGateway.phoneNumberId || '',
        apiToken: nextToken,
      };
    }

    let nextSheetsSync = sanitizeStoredSheetsSync(prev.sheetsSync);
    if (input.sheetsSync && typeof input.sheetsSync === 'object') {
      const ssIn = input.sheetsSync;
      const nextUrl =
        ssIn.scriptUrl !== undefined
          ? String(ssIn.scriptUrl || '').trim().slice(0, 400)
          : nextSheetsSync.scriptUrl;
      if (nextUrl) {
        validateGoogleAppsScriptUrl(nextUrl);
      }
      const nextSecret = ssIn.clearSecret
        ? ''
        : typeof ssIn.scriptSecret === 'string' && ssIn.scriptSecret.trim()
          ? ssIn.scriptSecret.trim().slice(0, 200)
          : nextSheetsSync.scriptSecret;
      nextSheetsSync = {
        ...nextSheetsSync,
        enabled:
          ssIn.enabled !== undefined
            ? Boolean(ssIn.enabled) && Boolean(nextUrl)
            : nextSheetsSync.enabled && Boolean(nextUrl),
        scriptUrl: nextUrl,
        scriptSecret: nextSecret,
      };
    }

    this.state.settings = {
      vehicles: nextVehicles,
      fuelTypes: nextFuelTypes,
      offerCategories:
        input.offerCategories !== undefined
          ? cleanStringList(input.offerCategories, DEFAULT_OFFER_CATEGORIES)
          : prev.offerCategories,
      departments:
        input.departments !== undefined
          ? cleanStringList(input.departments, DEFAULT_DEPARTMENTS)
          : prev.departments,
      priorities:
        input.priorities !== undefined
          ? cleanStringList(input.priorities, DEFAULT_PRIORITIES)
          : prev.priorities,
      whatsappGateway: nextGateway,
      sheetsSync: nextSheetsSync,
      updatedAt: now,
    };

    this.appendHistory({
      category: 'settings',
      action: 'UPDATE_SETTINGS',
      summary: `Pengaturan FO diperbarui (${nextVehicles.length} kendaraan, ${nextFuelTypes.length} BBM, ${this.state.settings.departments.length} departemen).`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
      timestamp: now,
    });

    this.persist();
    return this.getPublicSettings();
  }

  private buildSheetsSyncPayload(): Record<string, unknown> {
    const { whatsappGateway: _wg, sheetsSync: _ss, ...safeSettings } =
      this.state.settings;
    return {
      settings: safeSettings,
      fuelLogs: this.state.fuelLogs,
      carLogs: this.state.carLogs,
      carChecklists: this.state.carChecklists,
      offerHandles: this.state.offerHandles,
      workOrders: this.state.workOrders,
      history: this.state.history,
    };
  }

  private recordSheetsSyncStatus(
    status: 'ok' | 'error',
    message: string,
    spreadsheetName?: string
  ): void {
    const prevSync = sanitizeStoredSheetsSync(this.state.settings.sheetsSync);
    this.state.settings = {
      ...this.state.settings,
      sheetsSync: {
        ...prevSync,
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: status,
        lastSyncMessage: message.slice(0, 300),
        lastSyncedSpreadsheetName:
          spreadsheetName || prevSync.lastSyncedSpreadsheetName,
      },
    };
    this.persist();
  }

  public async testGoogleSheetsConnection(override?: {
    scriptUrl?: string;
    scriptSecret?: string;
  }): Promise<{ spreadsheetName: string; sheetsSync: SheetsSyncPublicConfig }> {
    const saved = this.getSheetsSyncConfig();
    const scriptUrl = (override?.scriptUrl ?? saved.scriptUrl).trim();
    const scriptSecret =
      override?.scriptSecret && override.scriptSecret.trim()
        ? override.scriptSecret.trim()
        : saved.scriptSecret;

    const result = await callGoogleAppsScript({
      scriptUrl,
      scriptSecret,
      action: 'ping',
    });
    if (result.app && result.app !== 'FO') {
      throw new Error(
        `Script yang terpasang adalah untuk menu ${result.app}, bukan Google Script khusus FO.`
      );
    }
    const ssName = result.spreadsheetName || 'Spreadsheet FO';
    if (saved.scriptUrl === scriptUrl && scriptUrl) {
      this.recordSheetsSyncStatus('ok', `Terhubung ke "${ssName}".`, ssName);
    }
    return {
      spreadsheetName: ssName,
      sheetsSync: this.getPublicSettings().sheetsSync,
    };
  }

  public async syncToGoogleSheetsNow(actor?: FoActorInfo): Promise<{
    spreadsheetName: string;
    syncedCounts: Record<string, number>;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.scriptUrl) {
      throw new Error(
        'URL Web App Google Apps Script FO belum diisi di Pengaturan FO.'
      );
    }
    try {
      const result = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_all',
        payload: this.buildSheetsSyncPayload(),
        timeoutMs: 20000,
      });
      if (result.app && result.app !== 'FO') {
        throw new Error(
          `Script tujuan adalah milik menu ${result.app}, bukan FO.`
        );
      }
      const ssName = result.spreadsheetName || 'Spreadsheet FO';
      if (actor) {
        this.appendHistory({
          category: 'settings',
          action: 'SHEETS_SYNC',
          summary: `Sinkronisasi data FO & Work Order ke Google Spreadsheet "${ssName}" berhasil.`,
          actorKey: actor.key,
          actorName: actor.name,
          actorDepartment: actor.department,
        });
      }
      this.recordSheetsSyncStatus(
        'ok',
        `Tersinkron ke "${ssName}".`,
        ssName
      );
      return {
        spreadsheetName: ssName,
        syncedCounts: result.syncedCounts || {},
        sheetsSync: this.getPublicSettings().sheetsSync,
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal sinkronisasi Spreadsheet FO.';
      this.recordSheetsSyncStatus('error', msg);
      throw err;
    }
  }

  public async autoSyncToGoogleSheetsIfEnabled(): Promise<void> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return;
    try {
      await this.syncToGoogleSheetsNow();
    } catch {
      // Errors already captured in sheetsSync.lastSyncMessage
    }
  }

  public async pullFromGoogleSheets(actor: FoActorInfo): Promise<{
    spreadsheetName: string;
    restoredCounts: Record<string, number>;
  }> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.scriptUrl) {
      throw new Error(
        'URL Web App Google Apps Script FO belum diisi di Pengaturan FO.'
      );
    }

    const result = await callGoogleAppsScript({
      scriptUrl: cfg.scriptUrl,
      scriptSecret: cfg.scriptSecret,
      action: 'fetch_all',
      timeoutMs: 20000,
    });
    if (result.app && result.app !== 'FO') {
      throw new Error(
        `Script tujuan adalah milik menu ${result.app}, bukan FO.`
      );
    }

    const payload = (result.payload || {}) as Partial<FoDatabaseState>;
    const mergeById = <T extends { id: string }>(
      existing: T[],
      incoming: unknown,
      sortFn: (a: T, b: T) => number,
      limit: number
    ): { merged: T[]; added: number } => {
      const list = Array.isArray(incoming) ? (incoming as T[]) : [];
      const map = new Map<string, T>();
      for (const item of existing) {
        if (item && item.id) map.set(item.id, item);
      }
      let added = 0;
      for (const item of list) {
        if (item && typeof item.id === 'string' && item.id) {
          if (!map.has(item.id)) added += 1;
          map.set(item.id, item);
        }
      }
      return {
        merged: Array.from(map.values()).sort(sortFn).slice(0, limit),
        added,
      };
    };

    const fuelRes = mergeById(
      this.state.fuelLogs,
      payload.fuelLogs,
      (a, b) => b.submittedAt.localeCompare(a.submittedAt),
      500
    );
    const carRes = mergeById(
      this.state.carLogs,
      payload.carLogs,
      (a, b) => b.submittedAt.localeCompare(a.submittedAt),
      500
    );
    const checklistRes = mergeById(
      this.state.carChecklists,
      payload.carChecklists,
      (a, b) => b.submittedAt.localeCompare(a.submittedAt),
      800
    );
    const offerRes = mergeById(
      this.state.offerHandles,
      payload.offerHandles,
      (a, b) => b.createdAt.localeCompare(a.createdAt),
      500
    );
    const woRes = mergeById(
      this.state.workOrders,
      payload.workOrders,
      (a, b) => b.createdAt.localeCompare(a.createdAt),
      600
    );
    const histRes = mergeById(
      this.state.history,
      payload.history,
      (a, b) => b.timestamp.localeCompare(a.timestamp),
      800
    );

    this.state.fuelLogs = fuelRes.merged;
    this.state.carLogs = carRes.merged;
    this.state.carChecklists = checklistRes.merged;
    this.state.offerHandles = offerRes.merged;
    this.state.workOrders = woRes.merged;
    this.state.history = histRes.merged;

    const ssName = result.spreadsheetName || 'Spreadsheet FO';
    this.appendHistory({
      category: 'settings',
      action: 'SHEETS_RESTORE',
      summary: `Memulihkan data FO dari Google Spreadsheet "${ssName}" (+${fuelRes.added} BBM, +${carRes.added} Car Log, +${checklistRes.added} Car Checklist, +${offerRes.added} Offer Handle, +${woRes.added} Work Order).`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
    });
    this.recordSheetsSyncStatus(
      'ok',
      `Data dipulihkan dari "${ssName}".`,
      ssName
    );

    return {
      spreadsheetName: ssName,
      restoredCounts: {
        fuelLogs: fuelRes.merged.length,
        carLogs: carRes.merged.length,
        carChecklists: checklistRes.merged.length,
        offerHandles: offerRes.merged.length,
        workOrders: woRes.merged.length,
        history: histRes.merged.length,
      },
    };
  }

  public createFuelLog(
    input: {
      vehicleId: string;
      currentKm: number;
      totalAmountIdr: number;
      locationLabel?: string;
      latitude?: number | null;
      longitude?: number | null;
      receiptDriveFileId?: string;
      receiptDriveUrl?: string;
      receiptFileName?: string;
    },
    actor: FoActorInfo
  ): FoFuelLog {
    const vehicleIdx = this.state.settings.vehicles.findIndex(
      (v) => v.id === input.vehicleId
    );
    if (vehicleIdx === -1) {
      throw new Error('Kendaraan tidak ditemukan di pengaturan.');
    }
    const vehicle = this.state.settings.vehicles[vehicleIdx];
    const fuelType =
      this.state.settings.fuelTypes.find((f) => f.id === vehicle.fuelTypeId) ??
      this.state.settings.fuelTypes[0];
    if (!fuelType) {
      throw new Error('Jenis bahan bakar belum dikonfigurasi.');
    }

    const latestVehicleFuel = this.state.fuelLogs.find(
      (l) => l.vehicleId === vehicle.id
    );
    const previousKm = latestVehicleFuel
      ? Math.max(latestVehicleFuel.currentKm, vehicle.lastKm)
      : vehicle.lastKm;

    const currentKm = Math.round(Number(input.currentKm));
    if (!Number.isFinite(currentKm) || currentKm < 0) {
      throw new Error('Odo/KM pengisian tidak valid.');
    }
    if (currentKm < previousKm) {
      throw new Error(
        `Odo/KM saat ini (${currentKm}) tidak boleh lebih kecil dari KM pengisian terakhir (${previousKm}).`
      );
    }

    const totalAmountIdr = Math.round(Number(input.totalAmountIdr));
    if (!Number.isFinite(totalAmountIdr) || totalAmountIdr <= 0) {
      throw new Error('Total harga beli BBM (Rp) wajib lebih dari 0.');
    }

    const liters = Math.round((totalAmountIdr / fuelType.pricePerLiter) * 100) / 100;
    const now = new Date().toISOString();

    const lat =
      typeof input.latitude === 'number' && Number.isFinite(input.latitude)
        ? Math.round(input.latitude * 1_000_000) / 1_000_000
        : null;
    const lng =
      typeof input.longitude === 'number' && Number.isFinite(input.longitude)
        ? Math.round(input.longitude * 1_000_000) / 1_000_000
        : null;

    const locationLabel =
      typeof input.locationLabel === 'string' && input.locationLabel.trim()
        ? input.locationLabel.trim().slice(0, 180)
        : lat !== null && lng !== null
          ? `${lat}, ${lng}`
          : 'Lokasi belum ditandai';

    const log: FoFuelLog = {
      id: makeId('bbm'),
      vehicleId: vehicle.id,
      vehicleName: vehicle.name,
      plateNumber: vehicle.plateNumber,
      fuelTypeId: fuelType.id,
      fuelTypeName: fuelType.name,
      pricePerLiter: fuelType.pricePerLiter,
      previousKm,
      currentKm,
      totalAmountIdr,
      liters,
      locationLabel,
      latitude: lat,
      longitude: lng,
      receiptDriveFileId: input.receiptDriveFileId?.trim().slice(0, 120) || undefined,
      receiptDriveUrl: input.receiptDriveUrl?.trim().slice(0, 400) || undefined,
      receiptFileName: input.receiptFileName?.trim().slice(0, 160) || undefined,
      operatorKey: actor.key,
      operatorName: actor.name,
      operatorDepartment: actor.department || '-',
      submittedAt: now,
    };

    this.state.fuelLogs.unshift(log);
    if (this.state.fuelLogs.length > 500) {
      this.state.fuelLogs.length = 500;
    }

    this.state.settings.vehicles[vehicleIdx] = {
      ...vehicle,
      lastKm: Math.max(vehicle.lastKm, currentKm),
      updatedAt: now,
    };

    this.appendHistory({
      category: 'fuel',
      action: 'FUEL_REFILL',
      summary: `${vehicle.name} (${vehicle.plateNumber || '-'}) isi ${fuelType.name} ${liters} L (Rp ${totalAmountIdr.toLocaleString('id-ID')}) | Odo ${previousKm} -> ${currentKm} KM.`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
      timestamp: now,
      relatedId: log.id,
    });

    this.persist();
    return log;
  }

  public createCarLog(
    input: {
      vehicleId: string;
      currentKm: number;
      direction: CarLogDirection;
      department?: string;
      notes?: string;
    },
    actor: FoActorInfo
  ): FoCarLog {
    const vehicleIdx = this.state.settings.vehicles.findIndex(
      (v) => v.id === input.vehicleId
    );
    if (vehicleIdx === -1) {
      throw new Error('Kendaraan tidak ditemukan di pengaturan.');
    }
    const vehicle = this.state.settings.vehicles[vehicleIdx];
    const previousKm = vehicle.lastKm;
    const currentKm = Math.round(Number(input.currentKm));

    if (!Number.isFinite(currentKm) || currentKm < 0) {
      throw new Error('Odo/KM saat ini tidak valid.');
    }
    if (currentKm < previousKm) {
      throw new Error(
        `KM saat ini (${currentKm}) tidak boleh lebih kecil dari KM terakhir kendaraan (${previousKm}).`
      );
    }

    const direction: CarLogDirection = input.direction === 'IN' ? 'IN' : 'OUT';
    const resolvedDept =
      (actor.department && actor.department !== '-' ? actor.department : '') ||
      (typeof input.department === 'string' ? input.department.trim().slice(0, 80) : '') ||
      'Umum';

    const now = new Date().toISOString();
    const log: FoCarLog = {
      id: makeId('car'),
      vehicleId: vehicle.id,
      vehicleName: vehicle.name,
      plateNumber: vehicle.plateNumber,
      department: resolvedDept,
      driverName: actor.name,
      driverKey: actor.key,
      previousKm,
      currentKm,
      direction,
      notes: typeof input.notes === 'string' ? input.notes.trim().slice(0, 200) || undefined : undefined,
      submittedAt: now,
    };

    this.state.carLogs.unshift(log);
    if (this.state.carLogs.length > 500) {
      this.state.carLogs.length = 500;
    }

    this.state.settings.vehicles[vehicleIdx] = {
      ...vehicle,
      lastKm: Math.max(vehicle.lastKm, currentKm),
      updatedAt: now,
    };

    this.appendHistory({
      category: 'car_log',
      action: direction === 'OUT' ? 'CAR_OUT' : 'CAR_IN',
      summary: `${vehicle.name} (${vehicle.plateNumber || '-'}) ${direction === 'OUT' ? 'KELUAR (OUT)' : 'MASUK (IN)'} hotel oleh ${actor.name} (${resolvedDept}) pada KM ${currentKm.toLocaleString('id-ID')}.`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: resolvedDept,
      timestamp: now,
      relatedId: log.id,
    });

    this.persist();
    return log;
  }

  public createCarChecklist(
    input: {
      vehicleId: string;
      checkDate?: string;
      timeCheck?: FoCarCheckTimeSlot;
      lastServiceKm?: number;
      nextServiceKm?: number;
      actualKm: number;
      replacement?: string;
      fuelMeter?: FoFuelMeterLevel;
      items?: Partial<FoCarChecklistItems>;
      note?: string;
      pictureDriveFileId?: string;
      pictureDriveUrl?: string;
      pictureFileName?: string;
    },
    actor: FoActorInfo
  ): FoCarChecklist {
    const vehicleIdx = this.state.settings.vehicles.findIndex(
      (v) => v.id === input.vehicleId
    );
    if (vehicleIdx === -1) {
      throw new Error('Kendaraan tidak ditemukan di pengaturan FO.');
    }
    const vehicle = this.state.settings.vehicles[vehicleIdx];

    const actualKm = Math.round(Number(input.actualKm));
    if (!Number.isFinite(actualKm) || actualKm < 0) {
      throw new Error('Actual KM wajib diisi dengan angka yang valid.');
    }

    const latestForVehicle = this.state.carChecklists.find(
      (c) => c.vehicleId === vehicle.id
    );
    const defaultLastSvc = latestForVehicle?.lastServiceKm ?? vehicle.initialKm;
    const rawLastSvc = Number(input.lastServiceKm);
    const lastServiceKm =
      Number.isFinite(rawLastSvc) && rawLastSvc >= 0
        ? Math.round(rawLastSvc)
        : defaultLastSvc;

    const rawNextSvc = Number(input.nextServiceKm);
    const nextServiceKm =
      Number.isFinite(rawNextSvc) && rawNextSvc >= 0
        ? Math.round(rawNextSvc)
        : latestForVehicle?.nextServiceKm ?? lastServiceKm + 10000;

    const nowMs = Date.now();
    const witaShifted = new Date(nowMs + WITA_OFFSET_MS);
    const defaultDate = `${witaShifted.getUTCFullYear()}-${String(
      witaShifted.getUTCMonth() + 1
    ).padStart(2, '0')}-${String(witaShifted.getUTCDate()).padStart(2, '0')}`;
    const checkDate =
      typeof input.checkDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.checkDate.trim())
        ? input.checkDate.trim()
        : defaultDate;

    const witaHour = witaShifted.getUTCHours();
    const defaultTimeCheck: FoCarCheckTimeSlot =
      witaHour >= 5 && witaHour < 12
        ? 'Morning'
        : witaHour >= 12 && witaHour < 18
          ? 'Afternoon'
          : 'Night';
    const timeCheck: FoCarCheckTimeSlot =
      input.timeCheck === 'Morning' ||
      input.timeCheck === 'Afternoon' ||
      input.timeCheck === 'Night'
        ? input.timeCheck
        : defaultTimeCheck;

    const fuelMeter: FoFuelMeterLevel =
      input.fuelMeter === 'E' ||
      input.fuelMeter === '1/4' ||
      input.fuelMeter === '1/2' ||
      input.fuelMeter === '3/4' ||
      input.fuelMeter === 'F'
        ? input.fuelMeter
        : '1/2';

    const cleanVal = (raw: unknown): FoCarChecklistValue =>
      raw === 'Poor' || raw === 'Add' ? raw : 'Good';

    const rawItems = (input.items && typeof input.items === 'object'
      ? input.items
      : {}) as Partial<FoCarChecklistItems>;

    const items: FoCarChecklistItems = {
      bodyInside: cleanVal(rawItems.bodyInside),
      bodyOutside: cleanVal(rawItems.bodyOutside),
      waterAccu: cleanVal(rawItems.waterAccu),
      waterRadiator: cleanVal(rawItems.waterRadiator),
      waterWasherGlass: cleanVal(rawItems.waterWasherGlass),
      oilEngine: cleanVal(rawItems.oilEngine),
      oilPowerSteering: cleanVal(rawItems.oilPowerSteering),
      oilBreak: cleanVal(rawItems.oilBreak),
      tireWheel: cleanVal(rawItems.tireWheel),
      tireSpareWheel: cleanVal(rawItems.tireSpareWheel),
      lampMain: cleanVal(rawItems.lampMain),
      lampSignLR: cleanVal(rawItems.lampSignLR),
      lampBreak: cleanVal(rawItems.lampBreak),
      lampFog: cleanVal(rawItems.lampFog),
      accStnk: cleanVal(rawItems.accStnk),
      accKmReport: cleanVal(rawItems.accKmReport),
      accTapeRadio: cleanVal(rawItems.accTapeRadio),
      accAirFreshener: cleanVal(rawItems.accAirFreshener),
      accTriangle: cleanVal(rawItems.accTriangle),
      accUmbrella: cleanVal(rawItems.accUmbrella),
      accKanebo: cleanVal(rawItems.accKanebo),
      accSapu: cleanVal(rawItems.accSapu),
      accTrash: cleanVal(rawItems.accTrash),
      toolHydrolicKey: cleanVal(rawItems.toolHydrolicKey),
      toolKunciPas10: cleanVal(rawItems.toolKunciPas10),
      toolKunciPas12: cleanVal(rawItems.toolKunciPas12),
      toolBox: cleanVal(rawItems.toolBox),
      toolObeng: cleanVal(rawItems.toolObeng),
    };

    const replacement =
      typeof input.replacement === 'string' && input.replacement.trim()
        ? input.replacement.trim().slice(0, 120)
        : 'Tidak ada';

    const now = new Date(nowMs).toISOString();
    const checklist: FoCarChecklist = {
      id: makeId('chk'),
      vehicleId: vehicle.id,
      plateNumber: (vehicle.plateNumber || vehicle.name).trim(),
      carType: vehicle.name,
      checkDate,
      timeCheck,
      lastServiceKm,
      nextServiceKm,
      actualKm,
      replacement,
      fuelMeter,
      items,
      note:
        typeof input.note === 'string' && input.note.trim()
          ? input.note.trim().slice(0, 600)
          : undefined,
      pictureDriveFileId:
        typeof input.pictureDriveFileId === 'string' && input.pictureDriveFileId.trim()
          ? input.pictureDriveFileId.trim().slice(0, 120)
          : undefined,
      pictureDriveUrl:
        typeof input.pictureDriveUrl === 'string' && input.pictureDriveUrl.trim()
          ? input.pictureDriveUrl.trim().slice(0, 400)
          : undefined,
      pictureFileName:
        typeof input.pictureFileName === 'string' && input.pictureFileName.trim()
          ? input.pictureFileName.trim().slice(0, 160)
          : undefined,
      inspectorKey: actor.key,
      inspectorName: actor.name,
      inspectorDepartment: actor.department || '-',
      submittedAt: now,
    };

    this.state.carChecklists.unshift(checklist);
    if (this.state.carChecklists.length > 800) {
      this.state.carChecklists.length = 800;
    }

    this.state.settings.vehicles[vehicleIdx] = {
      ...vehicle,
      lastKm: Math.max(vehicle.lastKm, actualKm),
      updatedAt: now,
    };

    const allVals = Object.values(items);
    const poorCount = allVals.filter((v) => v === 'Poor').length;
    const addCount = allVals.filter((v) => v === 'Add').length;

    this.appendHistory({
      category: 'car_checklist',
      action: 'CAR_CHECKLIST_CREATED',
      summary: `Car Checklist ${checklist.plateNumber} (${checklist.carType}) · ${timeCheck} · KM ${actualKm.toLocaleString('id-ID')} · Fuel ${fuelMeter} · ${poorCount} Poor, ${addCount} Add.`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
      timestamp: now,
      relatedId: checklist.id,
    });

    this.persist();
    return checklist;
  }

  public deleteCarChecklist(id: string, actor: FoActorInfo): boolean {
    const idx = this.state.carChecklists.findIndex((c) => c.id === id);
    if (idx === -1) return false;
    const [removed] = this.state.carChecklists.splice(idx, 1);

    this.appendHistory({
      category: 'car_checklist',
      action: 'CAR_CHECKLIST_DELETED',
      summary: `Car Checklist ${removed.plateNumber} (${removed.checkDate}) dihapus oleh ${actor.name}.`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
      timestamp: new Date().toISOString(),
      relatedId: removed.id,
    });

    this.persist();
    return true;
  }

  public createOfferHandle(
    input: {
      roomNumber?: string;
      guestName?: string;
      detail: string;
      category?: string;
      department?: string;
      priority?: string;
    },
    actor: FoActorInfo
  ): FoOfferHandle {
    const roomNumber = (input.roomNumber ?? '').trim().slice(0, 40);
    const guestName = (input.guestName ?? '').trim().slice(0, 100);
    if (!roomNumber && !guestName) {
      throw new Error('Isi minimal Nomor Kamar atau Nama Tamu.');
    }
    const detail = (input.detail ?? '').trim().slice(0, 1500);
    if (!detail) {
      throw new Error('Detail permintaan wajib diisi.');
    }

    const category =
      (input.category ?? '').trim().slice(0, 60) ||
      this.state.settings.offerCategories[0] ||
      'Other';
    const department =
      (input.department ?? '').trim().slice(0, 80) ||
      this.state.settings.departments[0] ||
      'Front Office';
    const priority =
      (input.priority ?? '').trim().slice(0, 40) ||
      this.state.settings.priorities[1] ||
      this.state.settings.priorities[0] ||
      'Normal';

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const cycleKey = getMataramCycleKey(nowMs);

    const item: FoOfferHandle = {
      id: makeId('off'),
      roomNumber,
      guestName,
      detail,
      category,
      department,
      priority,
      status: 'pending',
      createdByKey: actor.key,
      createdByName: actor.name,
      createdByDepartment: actor.department || '-',
      createdAt: now,
      updatedAt: now,
      createdCycleKey: cycleKey,
      acks: [],
    };

    this.state.offerHandles.unshift(item);
    if (this.state.offerHandles.length > 500) {
      this.state.offerHandles.length = 500;
    }

    const targetLabel = [
      roomNumber ? `Kamar ${roomNumber}` : '',
      guestName ? `Tamu ${guestName}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    this.appendHistory({
      category: 'offer_handle',
      action: 'OFFER_CREATED',
      summary: `Offer Handle baru (${targetLabel}) -> ${department} [${priority} / ${category}]: ${detail.slice(0, 90)}`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
      timestamp: now,
      relatedId: item.id,
    });

    this.persist();
    return item;
  }

  public attachOfferWaDispatch(
    offerId: string,
    dispatch: FoOfferWaDispatch,
    actor: FoActorInfo
  ): FoOfferHandle | null {
    const idx = this.state.offerHandles.findIndex((o) => o.id === offerId);
    if (idx === -1) return null;

    const updated: FoOfferHandle = {
      ...this.state.offerHandles[idx],
      waDispatch: dispatch,
    };
    this.state.offerHandles[idx] = updated;

    const sentCount = dispatch.recipients.filter((r) => r.sent).length;
    if (dispatch.status === 'sent' || dispatch.status === 'partial') {
      this.appendHistory({
        category: 'offer_handle',
        action: 'OFFER_WA_NOTIFY',
        summary: `Notifikasi WhatsApp terkirim ke ${sentCount}/${dispatch.recipients.length} Admin Dept. ${dispatch.department}.`,
        actorKey: actor.key,
        actorName: actor.name,
        actorDepartment: actor.department,
        timestamp: dispatch.dispatchedAt,
        relatedId: offerId,
      });
    } else if (dispatch.status === 'failed') {
      this.appendHistory({
        category: 'offer_handle',
        action: 'OFFER_WA_FAILED',
        summary: `Gagal mengirim WA otomatis ke Admin Dept. ${dispatch.department} (${dispatch.recipients[0]?.error || 'cek gateway'}).`,
        actorKey: actor.key,
        actorName: actor.name,
        actorDepartment: actor.department,
        timestamp: dispatch.dispatchedAt,
        relatedId: offerId,
      });
    }

    this.persist();
    return updated;
  }

  public acknowledgeOfferHandle(
    id: string,
    actor: FoActorInfo
  ): FoOfferHandle | null {
    const idx = this.state.offerHandles.findIndex((o) => o.id === id);
    if (idx === -1) return null;

    const item = this.state.offerHandles[idx];
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const cycleKey = getMataramCycleKey(nowMs);

    const alreadyAcked = item.acks.some(
      (a) => a.userKey === actor.key && a.cycleKey === cycleKey
    );
    if (!alreadyAcked) {
      const updated: FoOfferHandle = {
        ...item,
        updatedAt: now,
        acks: [
          ...item.acks,
          {
            userKey: actor.key,
            userName: actor.name,
            department: actor.department || '-',
            cycleKey,
            acknowledgedAt: now,
          },
        ],
      };
      this.state.offerHandles[idx] = updated;

      const targetLabel = [
        item.roomNumber ? `Kamar ${item.roomNumber}` : '',
        item.guestName ? item.guestName : '',
      ]
        .filter(Boolean)
        .join(' · ');

      this.appendHistory({
        category: 'offer_handle',
        action: 'OFFER_ACKNOWLEDGE',
        summary: `${actor.name} (${actor.department || '-'}) melakukan Acknowledge Offer Handle (${targetLabel}) siklus ${cycleKey}.`,
        actorKey: actor.key,
        actorName: actor.name,
        actorDepartment: actor.department,
        timestamp: now,
        relatedId: item.id,
      });

      this.persist();
      return updated;
    }

    return item;
  }

  public updateOfferHandleStatus(
    id: string,
    status: OfferHandleStatus,
    actor: FoActorInfo
  ): FoOfferHandle | null {
    const idx = this.state.offerHandles.findIndex((o) => o.id === id);
    if (idx === -1) return null;

    const item = this.state.offerHandles[idx];
    if (!['pending', 'in_progress', 'done'].includes(status)) {
      throw new Error('Status Offer Handle tidak valid.');
    }

    const cycleKey = getMataramCycleKey();
    const hasAckedToday = item.acks.some(
      (a) => a.userKey === actor.key && a.cycleKey === cycleKey
    );
    if (!hasAckedToday) {
      throw new Error(
        'Anda harus mengklik Acknowledge terlebih dahulu pada siklus hari ini (reset tiap 02:00 WITA) sebelum mengubah status.'
      );
    }

    const now = new Date().toISOString();
    const updated: FoOfferHandle = {
      ...item,
      status,
      updatedAt: now,
      doneAt: status === 'done' ? now : undefined,
    };
    this.state.offerHandles[idx] = updated;

    const targetLabel = [
      item.roomNumber ? `Kamar ${item.roomNumber}` : '',
      item.guestName ? item.guestName : '',
    ]
      .filter(Boolean)
      .join(' · ');

    this.appendHistory({
      category: 'offer_handle',
      action: 'OFFER_STATUS',
      summary: `Status Offer Handle (${targetLabel}) diubah menjadi "${status}" oleh ${actor.name}.`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
      timestamp: now,
      relatedId: item.id,
    });

    this.persist();
    return updated;
  }

  public deleteOfferHandle(id: string, actor: FoActorInfo): boolean {
    const idx = this.state.offerHandles.findIndex((o) => o.id === id);
    if (idx === -1) return false;
    const [removed] = this.state.offerHandles.splice(idx, 1);

    this.appendHistory({
      category: 'offer_handle',
      action: 'OFFER_DELETED',
      summary: `Offer Handle (${removed.roomNumber || removed.guestName || removed.id}) dihapus oleh ${actor.name}.`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
      timestamp: new Date().toISOString(),
      relatedId: removed.id,
    });

    this.persist();
    return true;
  }

  // ==========================================================================
  // Work Orders (Submitted by staff, status updated by target department)
  // ==========================================================================
  public createWorkOrder(
    input: {
      roomNumber?: string;
      title?: string;
      detail: string;
      category?: string;
      department: string;
      priority?: string;
      photoDataUrl?: string;
    },
    actor: FoActorInfo
  ): FoWorkOrder {
    const roomNumber = typeof input.roomNumber === 'string' ? input.roomNumber.trim().slice(0, 50) : '';
    const title = typeof input.title === 'string' ? input.title.trim().slice(0, 120) : '';
    const detail = typeof input.detail === 'string' ? input.detail.trim().slice(0, 2000) : '';
    if (!detail) {
      throw new Error('Detail pekerjaan Work Order wajib diisi.');
    }
    const department =
      typeof input.department === 'string' && input.department.trim()
        ? input.department.trim().slice(0, 80)
        : '';
    if (!department) {
      throw new Error('Departemen tujuan Work Order wajib dipilih.');
    }

    const category =
      typeof input.category === 'string' && input.category.trim()
        ? input.category.trim().slice(0, 60)
        : this.state.settings.offerCategories[0] || 'Engineering';
    const priority =
      typeof input.priority === 'string' && input.priority.trim()
        ? input.priority.trim().slice(0, 40)
        : this.state.settings.priorities[1] || 'Normal';

    const cleanPhoto = sanitizeWoPhotoDataUrl(input.photoDataUrl);
    const now = new Date().toISOString();
    const item: FoWorkOrder = {
      id: makeId('wo'),
      roomNumber,
      title,
      detail,
      category,
      department,
      priority,
      status: 'pending',
      createdByKey: actor.key,
      createdByName: actor.name,
      createdByDepartment: actor.department || '-',
      ...(actor.whatsappNumber ? { createdByWhatsapp: actor.whatsappNumber } : {}),
      ...(cleanPhoto ? { photoDataUrl: cleanPhoto } : {}),
      createdAt: now,
      updatedAt: now,
    };

    this.state.workOrders.unshift(item);
    if (this.state.workOrders.length > 600) {
      this.state.workOrders.length = 600;
    }

    const locLabel = roomNumber ? ` (${roomNumber})` : '';
    this.appendHistory({
      category: 'work_order',
      action: 'WORK_ORDER_CREATED',
      summary: `Work Order baru${locLabel} -> Dept. ${department} [${priority} / ${category}]: ${detail.slice(0, 90)}`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
      timestamp: now,
      relatedId: item.id,
    });

    this.persist();
    return item;
  }

  public attachWorkOrderWaDispatch(
    workOrderId: string,
    dispatch: FoOfferWaDispatch,
    actor: FoActorInfo
  ): FoWorkOrder | null {
    const idx = this.state.workOrders.findIndex((w) => w.id === workOrderId);
    if (idx === -1) return null;

    const updated: FoWorkOrder = {
      ...this.state.workOrders[idx],
      waDispatch: dispatch,
    };
    this.state.workOrders[idx] = updated;

    const sentCount = dispatch.recipients.filter((r) => r.sent).length;
    if (dispatch.status === 'sent' || dispatch.status === 'partial') {
      this.appendHistory({
        category: 'work_order',
        action: 'WO_WA_NOTIFY',
        summary: `Notifikasi WA Work Order terkirim ke ${sentCount}/${dispatch.recipients.length} Admin Dept. ${dispatch.department}.`,
        actorKey: actor.key,
        actorName: actor.name,
        actorDepartment: actor.department,
        timestamp: dispatch.dispatchedAt,
        relatedId: workOrderId,
      });
    } else if (dispatch.status === 'failed') {
      this.appendHistory({
        category: 'work_order',
        action: 'WO_WA_FAILED',
        summary: `Gagal mengirim WA otomatis Work Order ke Dept. ${dispatch.department} (${dispatch.recipients[0]?.error || 'cek gateway'}).`,
        actorKey: actor.key,
        actorName: actor.name,
        actorDepartment: actor.department,
        timestamp: dispatch.dispatchedAt,
        relatedId: workOrderId,
      });
    }

    this.persist();
    return updated;
  }

  private assertDepartmentWorkOrderAccess(
    item: FoWorkOrder,
    actor: FoActorInfo
  ): void {
    if (actor.isOwner) return;
    const actorDept = (actor.department || '').trim().toLowerCase();
    const targetDept = (item.department || '').trim().toLowerCase();
    if (!targetDept) return;
    if (!actorDept || actorDept === '-' || actorDept !== targetDept) {
      throw new Error(
        `Akses terbatas: hanya staf/admin departemen ${item.department} yang dapat mengubah status Work Order ini.`
      );
    }
  }

  public updateWorkOrderStatus(
    id: string,
    status: WorkOrderStatus,
    note: string | undefined,
    actor: FoActorInfo,
    photoDataUrl?: string
  ): FoWorkOrder | null {
    const idx = this.state.workOrders.findIndex((w) => w.id === id);
    if (idx === -1) return null;

    const item = this.state.workOrders[idx];
    this.assertDepartmentWorkOrderAccess(item, actor);
    if (!['pending', 'in_progress', 'done'].includes(status)) {
      throw new Error('Status Work Order tidak valid.');
    }

    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 300) : undefined;
    const cleanPhoto = sanitizeWoPhotoDataUrl(photoDataUrl);
    const now = new Date().toISOString();
    const updated: FoWorkOrder = {
      ...item,
      status,
      ...(cleanNote !== undefined ? { statusNote: cleanNote || undefined } : {}),
      ...(status === 'in_progress' && cleanPhoto
        ? { progressPhotoDataUrl: cleanPhoto }
        : {}),
      ...(status === 'done' && cleanPhoto
        ? { donePhotoDataUrl: cleanPhoto }
        : {}),
      updatedAt: now,
      updatedByName: actor.name,
      doneAt: status === 'done' ? now : undefined,
    };
    this.state.workOrders[idx] = updated;

    this.appendHistory({
      category: 'work_order',
      action: 'WORK_ORDER_STATUS',
      summary: `Status Work Order Dept. ${item.department}${item.roomNumber ? ` (${item.roomNumber})` : ''} diubah ke "${status}" oleh ${actor.name}.`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
      timestamp: now,
      relatedId: item.id,
    });

    this.persist();
    return updated;
  }

  public deleteWorkOrder(id: string, actor: FoActorInfo): boolean {
    const idx = this.state.workOrders.findIndex((w) => w.id === id);
    if (idx === -1) return false;
    const item = this.state.workOrders[idx];
    const sameDept =
      actor.department &&
      actor.department.trim().toLowerCase() === item.department.trim().toLowerCase();
    if (!actor.isOwner && actor.key !== item.createdByKey && !sameDept) {
      throw new Error(
        `Akses terbatas: hanya pembuat order, Dept. ${item.department}, atau admin yang dapat menghapus Work Order ini.`
      );
    }
    const [removed] = this.state.workOrders.splice(idx, 1);

    this.appendHistory({
      category: 'work_order',
      action: 'WORK_ORDER_DELETED',
      summary: `Work Order (${removed.department}${removed.roomNumber ? ` · ${removed.roomNumber}` : ''}) dihapus oleh ${actor.name}.`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
      timestamp: new Date().toISOString(),
      relatedId: removed.id,
    });

    this.persist();
    return true;
  }

  // --------------------------------------------------------------------------
  // FO Key Card Inventory (Shift Handover & 7-Day Lost Card Tracking)
  // --------------------------------------------------------------------------
  public updateCardConfig(
    input: {
      totalBaselineCards?: number;
      sheetsSync?: {
        enabled?: boolean;
        scriptUrl?: string;
        scriptSecret?: string;
        clearSecret?: boolean;
      };
    },
    actor: FoActorInfo
  ): FoCardPublicConfig {
    const now = new Date().toISOString();
    const prevCfg = this.state.cardConfig || {
      totalBaselineCards: 300,
      sheetsSync: { enabled: false, scriptUrl: '', scriptSecret: '' },
      updatedAt: now,
    };

    let nextBaseline = Math.max(0, Math.round(Number(prevCfg.totalBaselineCards ?? 300)));
    if (input.totalBaselineCards !== undefined) {
      const parsed = Number(input.totalBaselineCards);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100000) {
        throw new Error('Total baseline kartu kamar tidak valid (0 - 100.000).');
      }
      nextBaseline = Math.round(parsed);
    }

    let nextSheetsSync = sanitizeStoredSheetsSync(prevCfg.sheetsSync);
    if (input.sheetsSync && typeof input.sheetsSync === 'object') {
      const ssIn = input.sheetsSync;
      const nextUrl =
        ssIn.scriptUrl !== undefined
          ? String(ssIn.scriptUrl || '').trim().slice(0, 400)
          : nextSheetsSync.scriptUrl;
      if (nextUrl) {
        validateGoogleAppsScriptUrl(nextUrl);
      }
      const nextSecret = ssIn.clearSecret
        ? ''
        : typeof ssIn.scriptSecret === 'string' && ssIn.scriptSecret.trim()
          ? ssIn.scriptSecret.trim().slice(0, 200)
          : nextSheetsSync.scriptSecret;
      nextSheetsSync = {
        ...nextSheetsSync,
        enabled:
          ssIn.enabled !== undefined
            ? Boolean(ssIn.enabled) && Boolean(nextUrl)
            : nextSheetsSync.enabled && Boolean(nextUrl),
        scriptUrl: nextUrl,
        scriptSecret: nextSecret,
      };
    }

    this.state.cardConfig = {
      totalBaselineCards: nextBaseline,
      sheetsSync: nextSheetsSync,
      updatedAt: now,
    };

    this.appendHistory({
      category: 'card',
      action: 'CARD_CONFIG_UPDATED',
      summary: `Pengaturan FO Card diperbarui (baseline ${nextBaseline} kartu).`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
      timestamp: now,
    });

    this.persist();
    return this.getPublicCardConfig();
  }

  public addCardInventoryLog(
    input: {
      dateWita?: string;
      shift: FoCardShift;
      guestCount: number;
      foDeskCount: number;
      fomSpareCount: number;
      notes?: string;
    },
    actor: FoActorInfo
  ): FoCardInventoryLog {
    const validShifts: FoCardShift[] = ['Morning', 'Afternoon', 'Night'];
    if (!validShifts.includes(input.shift)) {
      throw new Error('Shift tidak valid. Pilih Morning, Afternoon, atau Night.');
    }

    const nowMs = Date.now();
    const wita = new Date(nowMs + WITA_OFFSET_MS);
    const defaultDate = `${wita.getUTCFullYear()}-${String(wita.getUTCMonth() + 1).padStart(2, '0')}-${String(wita.getUTCDate()).padStart(2, '0')}`;
    const rawDate = typeof input.dateWita === 'string' ? input.dateWita.trim() : '';
    const dateWita = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : defaultDate;

    const toNonNegInt = (val: unknown, label: string): number => {
      const n = Number(val);
      if (!Number.isFinite(n) || n < 0 || n > 100000) {
        throw new Error(`${label} harus berupa angka 0 atau lebih.`);
      }
      return Math.round(n);
    };

    const guestCount = toNonNegInt(input.guestCount, 'Jumlah kartu dibawa tamu');
    const foDeskCount = toNonNegInt(input.foDeskCount, 'Jumlah kartu di FO Desk');
    const fomSpareCount = toNonNegInt(input.fomSpareCount, 'Jumlah kartu spare di FOM');
    const totalCounted = guestCount + foDeskCount + fomSpareCount;
    const baselineTotal = Math.max(0, Math.round(Number(this.state.cardConfig?.totalBaselineCards ?? 300)));
    const lostCount = baselineTotal - totalCounted;
    const notes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 400) : '';
    const now = new Date(nowMs).toISOString();

    if (!Array.isArray(this.state.cardLogs)) {
      this.state.cardLogs = [];
    }

    const log: FoCardInventoryLog = {
      id: makeId('card'),
      dateWita,
      shift: input.shift,
      guestCount,
      foDeskCount,
      fomSpareCount,
      totalCounted,
      baselineTotal,
      lostCount,
      notes: notes || undefined,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department || 'Front Office',
      submittedAt: now,
    };

    this.state.cardLogs.unshift(log);
    if (this.state.cardLogs.length > 2000) {
      this.state.cardLogs.length = 2000;
    }

    this.state.cardLogs.sort((a, b) => {
      const d = (b.dateWita || '').localeCompare(a.dateWita || '');
      if (d !== 0) return d;
      return (b.submittedAt || '').localeCompare(a.submittedAt || '');
    });

    const shiftLabel =
      input.shift === 'Morning' ? 'Pagi' : input.shift === 'Afternoon' ? 'Sore' : 'Malam';
    const selisihText =
      lostCount > 0 ? `hilang ${lostCount}` : lostCount < 0 ? `lebih ${Math.abs(lostCount)}` : 'pas';
    this.appendHistory({
      category: 'card',
      action: 'CARD_LOG_CREATED',
      summary: `FO Card ${dateWita} shift ${shiftLabel}: Tamu ${guestCount}, FO ${foDeskCount}, Spare FOM ${fomSpareCount} (total ${totalCounted}/${baselineTotal}, ${selisihText}).`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
      timestamp: now,
      relatedId: log.id,
    });

    this.persist();
    return log;
  }

  public deleteCardInventoryLog(id: string, actor: FoActorInfo): boolean {
    if (!Array.isArray(this.state.cardLogs)) return false;
    const idx = this.state.cardLogs.findIndex((l) => l.id === id);
    if (idx === -1) return false;
    const [removed] = this.state.cardLogs.splice(idx, 1);

    this.appendHistory({
      category: 'card',
      action: 'CARD_LOG_DELETED',
      summary: `Data FO Card ${removed.dateWita} (${removed.shift}) dihapus oleh ${actor.name}.`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
      timestamp: new Date().toISOString(),
      relatedId: removed.id,
    });

    this.persist();
    return true;
  }

  private recordCardSheetsSyncStatus(
    status: 'ok' | 'error',
    message: string,
    spreadsheetName?: string
  ): void {
    const prevCfg = this.state.cardConfig || {
      totalBaselineCards: 300,
      sheetsSync: { enabled: false, scriptUrl: '', scriptSecret: '' },
      updatedAt: new Date().toISOString(),
    };
    const prevSync = sanitizeStoredSheetsSync(prevCfg.sheetsSync);
    this.state.cardConfig = {
      ...prevCfg,
      sheetsSync: {
        ...prevSync,
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: status,
        lastSyncMessage: message.slice(0, 300),
        lastSyncedSpreadsheetName: spreadsheetName || prevSync.lastSyncedSpreadsheetName,
      },
    };
    this.persist();
  }

  public async testCardSheetsConnection(): Promise<{
    spreadsheetName: string;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const saved = this.getCardSheetsSyncConfig();
    if (!saved.scriptUrl) {
      throw new Error('URL Web App Google Apps Script FO Card belum diisi.');
    }
    const result = await callGoogleAppsScript({
      scriptUrl: saved.scriptUrl,
      scriptSecret: saved.scriptSecret,
      action: 'ping',
    });
    if (result.app && result.app !== 'FO_CARD') {
      throw new Error(
        `Script yang terpasang adalah untuk ${result.app}, bukan script khusus FO_CARD.`
      );
    }
    const ssName = result.spreadsheetName || 'Spreadsheet FO Card';
    this.recordCardSheetsSyncStatus('ok', `Terhubung ke "${ssName}".`, ssName);
    return {
      spreadsheetName: ssName,
      sheetsSync: this.getPublicCardConfig().sheetsSync,
    };
  }

  public async syncCardSheetsNow(actor?: FoActorInfo): Promise<{
    spreadsheetName: string;
    syncedCounts: Record<string, number>;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const cfg = this.getCardSheetsSyncConfig();
    if (!cfg.scriptUrl) {
      throw new Error('URL Web App Google Apps Script FO Card belum diisi.');
    }
    const logs = Array.isArray(this.state.cardLogs) ? this.state.cardLogs : [];
    const dailyStats = this.getCardStats7Days();
    const meta = {
      id: 'fo-card-meta',
      updatedAt: new Date().toISOString(),
      totalBaselineCards: Math.max(0, Math.round(Number(this.state.cardConfig?.totalBaselineCards ?? 300))),
      totalLogs: logs.length,
      latestLostCount: logs[0]?.lostCount ?? 0,
    };
    try {
      const result = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_all',
        payload: {
          cardLogs: logs,
          dailyStats,
          meta,
        },
        timeoutMs: 20000,
      });
      if (result.app && result.app !== 'FO_CARD') {
        throw new Error(
          `Script tujuan adalah milik ${result.app}, bukan FO_CARD.`
        );
      }
      const ssName = result.spreadsheetName || 'Spreadsheet FO Card';
      if (actor) {
        this.appendHistory({
          category: 'card',
          action: 'CARD_SHEETS_SYNC',
          summary: `Sinkronisasi FO Card ke Spreadsheet "${ssName}" berhasil (${logs.length} log).`,
          actorKey: actor.key,
          actorName: actor.name,
          actorDepartment: actor.department,
        });
      }
      this.recordCardSheetsSyncStatus('ok', `Tersinkron ke "${ssName}".`, ssName);
      return {
        spreadsheetName: ssName,
        syncedCounts: result.syncedCounts || {},
        sheetsSync: this.getPublicCardConfig().sheetsSync,
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal sinkronisasi Spreadsheet FO Card.';
      this.recordCardSheetsSyncStatus('error', msg);
      throw err;
    }
  }

  public async autoSyncCardSheetsIfEnabled(): Promise<void> {
    const cfg = this.getCardSheetsSyncConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return;
    try {
      await this.syncCardSheetsNow();
    } catch {
      // Captured in cardConfig.sheetsSync.lastSyncMessage
    }
  }

  public async pullCardSheetsFromGoogle(actor: FoActorInfo): Promise<{
    spreadsheetName: string;
    restoredCounts: Record<string, number>;
  }> {
    const cfg = this.getCardSheetsSyncConfig();
    if (!cfg.scriptUrl) {
      throw new Error('URL Web App Google Apps Script FO Card belum diisi.');
    }
    const result = await callGoogleAppsScript({
      scriptUrl: cfg.scriptUrl,
      scriptSecret: cfg.scriptSecret,
      action: 'pull_all',
      timeoutMs: 20000,
    });
    if (result.app && result.app !== 'FO_CARD') {
      throw new Error(`Script tujuan adalah milik ${result.app}, bukan FO_CARD.`);
    }
    const payload = (result.payload || {}) as {
      cardLogs?: unknown;
      meta?: { totalBaselineCards?: unknown } | null;
    };
    const existing = Array.isArray(this.state.cardLogs) ? this.state.cardLogs : [];
    const incoming = Array.isArray(payload.cardLogs) ? (payload.cardLogs as FoCardInventoryLog[]) : [];
    const byId = new Map<string, FoCardInventoryLog>();
    for (const item of existing) {
      if (item && item.id) byId.set(item.id, item);
    }
    let added = 0;
    for (const item of incoming) {
      if (item && typeof item.id === 'string' && item.id) {
        if (!byId.has(item.id)) added += 1;
        byId.set(item.id, item);
      }
    }
    this.state.cardLogs = Array.from(byId.values())
      .sort((a, b) => {
        const d = (b.dateWita || '').localeCompare(a.dateWita || '');
        if (d !== 0) return d;
        return (b.submittedAt || '').localeCompare(a.submittedAt || '');
      })
      .slice(0, 2000);

    if (payload.meta && Number.isFinite(Number(payload.meta.totalBaselineCards))) {
      const nextBaseline = Math.max(0, Math.round(Number(payload.meta.totalBaselineCards)));
      this.state.cardConfig = {
        totalBaselineCards: nextBaseline,
        sheetsSync: this.state.cardConfig?.sheetsSync,
        updatedAt: new Date().toISOString(),
      };
    }

    const ssName = result.spreadsheetName || 'Spreadsheet FO Card';
    this.appendHistory({
      category: 'card',
      action: 'CARD_SHEETS_RESTORE',
      summary: `Memulihkan data FO Card dari "${ssName}" (+${added} log baru).`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
    });
    this.recordCardSheetsSyncStatus('ok', `Data dipulihkan dari "${ssName}".`, ssName);

    return {
      spreadsheetName: ssName,
      restoredCounts: { cardLogs: this.state.cardLogs.length, added },
    };
  }

  // --------------------------------------------------------------------------
  // Dedicated Work Order (WO) Google Spreadsheet Sync
  // --------------------------------------------------------------------------
  public updateWoSheetsConfig(
    input: {
      enabled?: boolean;
      scriptUrl?: string;
      scriptSecret?: string;
      clearSecret?: boolean;
    },
    actor: FoActorInfo
  ): SheetsSyncPublicConfig {
    const prev = sanitizeStoredSheetsSync(this.state.settings.woSheetsSync);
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

    this.state.settings.woSheetsSync = {
      ...prev,
      enabled: nextEnabled,
      scriptUrl: nextUrl,
      scriptSecret: nextSecret,
    };
    this.state.settings.updatedAt = new Date().toISOString();
    this.appendHistory({
      category: 'settings',
      action: 'WO_SHEETS_CONFIG',
      summary: `Memperbarui konfigurasi Spreadsheet khusus Work Order (auto-sync: ${nextEnabled ? 'aktif' : 'nonaktif'}).`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
    });
    this.persist();
    return toPublicSheetsSync(this.state.settings.woSheetsSync);
  }

  private recordWoSheetsSyncStatus(
    status: 'ok' | 'error',
    message: string,
    spreadsheetName?: string
  ): void {
    const prev = sanitizeStoredSheetsSync(this.state.settings.woSheetsSync);
    this.state.settings.woSheetsSync = {
      ...prev,
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: status,
      lastSyncMessage: message.slice(0, 300),
      lastSyncedSpreadsheetName: spreadsheetName || prev.lastSyncedSpreadsheetName,
    };
    this.persist();
  }

  public async testWoSheetsConnection(): Promise<{
    spreadsheetName: string;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const saved = this.getWoSheetsSyncConfig();
    if (!saved.scriptUrl) {
      throw new Error('URL Web App Google Apps Script Work Order belum diisi.');
    }
    const result = await callGoogleAppsScript({
      scriptUrl: saved.scriptUrl,
      scriptSecret: saved.scriptSecret,
      action: 'ping',
    });
    if (result.app && result.app !== 'WO') {
      throw new Error(
        `Script yang terpasang adalah untuk ${result.app}, bukan script khusus WO.`
      );
    }
    const ssName = result.spreadsheetName || 'Spreadsheet Work Order';
    this.recordWoSheetsSyncStatus('ok', `Terhubung ke "${ssName}".`, ssName);
    return {
      spreadsheetName: ssName,
      sheetsSync: toPublicSheetsSync(this.state.settings.woSheetsSync),
    };
  }

  public async syncWoSheetsNow(actor?: FoActorInfo): Promise<{
    spreadsheetName: string;
    syncedCounts: Record<string, number>;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const cfg = this.getWoSheetsSyncConfig();
    if (!cfg.scriptUrl) {
      throw new Error('URL Web App Google Apps Script Work Order belum diisi.');
    }
    const workOrders = Array.isArray(this.state.workOrders) ? this.state.workOrders : [];
    const history = (Array.isArray(this.state.history) ? this.state.history : []).filter(
      (h) => h && (h.category === 'work_order' || String(h.action || '').startsWith('WO_'))
    );
    const meta = {
      id: 'wo-meta',
      updatedAt: new Date().toISOString(),
      totalWorkOrders: workOrders.length,
      openCount: workOrders.filter((w) => w.status === 'pending').length,
      inProgressCount: workOrders.filter((w) => w.status === 'in_progress').length,
      doneCount: workOrders.filter((w) => w.status === 'done').length,
      totalHistory: history.length,
    };
    try {
      const result = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_all',
        payload: { workOrders, history, meta },
        timeoutMs: 25000,
      });
      if (result.app && result.app !== 'WO') {
        throw new Error(`Script tujuan adalah milik ${result.app}, bukan WO.`);
      }
      const ssName = result.spreadsheetName || 'Spreadsheet Work Order';
      if (actor) {
        this.appendHistory({
          category: 'work_order',
          action: 'WO_SHEETS_SYNC',
          summary: `Sinkronisasi Work Order ke Spreadsheet "${ssName}" berhasil (${workOrders.length} WO).`,
          actorKey: actor.key,
          actorName: actor.name,
          actorDepartment: actor.department,
        });
      }
      this.recordWoSheetsSyncStatus('ok', `Tersinkron ke "${ssName}".`, ssName);
      return {
        spreadsheetName: ssName,
        syncedCounts: result.syncedCounts || {},
        sheetsSync: toPublicSheetsSync(this.state.settings.woSheetsSync),
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal sinkronisasi Spreadsheet Work Order.';
      this.recordWoSheetsSyncStatus('error', msg);
      throw err;
    }
  }

  public async autoSyncWoSheetsIfEnabled(): Promise<void> {
    const cfg = this.getWoSheetsSyncConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return;
    try {
      await this.syncWoSheetsNow();
    } catch {
      // Captured in settings.woSheetsSync.lastSyncMessage
    }
  }

  public async pullWoSheetsFromGoogle(actor: FoActorInfo): Promise<{
    spreadsheetName: string;
    restoredCounts: Record<string, number>;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const cfg = this.getWoSheetsSyncConfig();
    if (!cfg.scriptUrl) {
      throw new Error('URL Web App Google Apps Script Work Order belum diisi.');
    }
    const result = await callGoogleAppsScript({
      scriptUrl: cfg.scriptUrl,
      scriptSecret: cfg.scriptSecret,
      action: 'pull_all',
      timeoutMs: 25000,
    });
    if (result.app && result.app !== 'WO') {
      throw new Error(`Script tujuan adalah milik ${result.app}, bukan WO.`);
    }
    const payload = (result.payload || {}) as {
      workOrders?: unknown;
      history?: unknown;
    };
    const existing = Array.isArray(this.state.workOrders) ? this.state.workOrders : [];
    const incoming = Array.isArray(payload.workOrders)
      ? (payload.workOrders as FoWorkOrder[])
      : [];
    const byId = new Map<string, FoWorkOrder>();
    for (const item of existing) {
      if (item && item.id) byId.set(item.id, item);
    }
    let added = 0;
    for (const item of incoming) {
      if (item && typeof item.id === 'string' && item.id) {
        if (!byId.has(item.id)) added += 1;
        byId.set(item.id, item);
      }
    }
    this.state.workOrders = Array.from(byId.values())
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 1500);

    const ssName = result.spreadsheetName || 'Spreadsheet Work Order';
    this.appendHistory({
      category: 'work_order',
      action: 'WO_SHEETS_RESTORE',
      summary: `Memulihkan data Work Order dari "${ssName}" (${this.state.workOrders.length} WO, +${added} baru).`,
      actorKey: actor.key,
      actorName: actor.name,
      actorDepartment: actor.department,
    });
    this.recordWoSheetsSyncStatus('ok', `Data dipulihkan dari "${ssName}".`, ssName);
    return {
      spreadsheetName: ssName,
      restoredCounts: { workOrders: this.state.workOrders.length, added },
      sheetsSync: toPublicSheetsSync(this.state.settings.woSheetsSync),
    };
  }
}

export const foStore = IS_CLOUDFLARE_RUNTIME
  ? (undefined as unknown as FoStore)
  : new FoStore();
