import fs from 'fs';
import path from 'path';
import {
  maskWaToken,
  type FoOfferWaDispatch,
  type FoWaGatewayPublicConfig,
  type FoWaGatewayStoredConfig,
  type WaGatewayProvider,
} from './waNotifier.ts';

export type OfferHandleStatus = 'pending' | 'in_progress' | 'done';
export type WorkOrderStatus = 'pending' | 'in_progress' | 'done';
export type CarLogDirection = 'IN' | 'OUT';
export type FoHistoryCategory =
  | 'fuel'
  | 'car_log'
  | 'offer_handle'
  | 'work_order'
  | 'settings';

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

export interface FoSettings {
  vehicles: FoVehicle[];
  fuelTypes: FoFuelType[];
  offerCategories: string[];
  departments: string[];
  priorities: string[];
  whatsappGateway?: FoWaGatewayStoredConfig;
  updatedAt: string;
}

export interface FoPublicSettings extends Omit<FoSettings, 'whatsappGateway'> {
  whatsappGateway: FoWaGatewayPublicConfig;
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
  offerHandles: FoOfferHandle[];
  workOrders: FoWorkOrder[];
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
      updatedAt: now,
    },
    fuelLogs: [],
    carLogs: [],
    offerHandles: [],
    workOrders: [],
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
      updatedAt:
        typeof settingsRaw?.updatedAt === 'string'
          ? settingsRaw.updatedAt
          : base.settings.updatedAt,
    },
    fuelLogs: Array.isArray(raw.fuelLogs) ? raw.fuelLogs : [],
    carLogs: Array.isArray(raw.carLogs) ? raw.carLogs : [],
    offerHandles: Array.isArray(raw.offerHandles) ? raw.offerHandles : [],
    workOrders: Array.isArray(raw.workOrders) ? raw.workOrders : [],
    history: Array.isArray(raw.history) ? raw.history : [],
  };
}

function sanitizeGatewayProvider(raw: unknown): WaGatewayProvider {
  if (raw === 'fonnte' || raw === 'webhook' || raw === 'meta_cloud') {
    return raw;
  }
  return 'none';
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

export class FoStore {
  private state: FoDatabaseState;
  private skipDisk: boolean;
  private onChange?: (state: FoDatabaseState) => void;

  constructor(options: FoStoreOptions = {}) {
    this.skipDisk = Boolean(options.skipDisk);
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
    const { whatsappGateway, ...rest } = this.state.settings;
    return {
      ...rest,
      whatsappGateway: toPublicGatewayConfig(whatsappGateway),
    };
  }

  public getWaGatewayConfig(): FoWaGatewayStoredConfig {
    return sanitizeStoredGateway(this.state.settings.whatsappGateway);
  }

  public getSnapshot() {
    return {
      ...this.state,
      settings: this.getPublicSettings(),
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
    actor: FoActorInfo
  ): FoWorkOrder | null {
    const idx = this.state.workOrders.findIndex((w) => w.id === id);
    if (idx === -1) return null;

    const item = this.state.workOrders[idx];
    this.assertDepartmentWorkOrderAccess(item, actor);
    if (!['pending', 'in_progress', 'done'].includes(status)) {
      throw new Error('Status Work Order tidak valid.');
    }

    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 300) : undefined;
    const now = new Date().toISOString();
    const updated: FoWorkOrder = {
      ...item,
      status,
      ...(cleanNote !== undefined ? { statusNote: cleanNote || undefined } : {}),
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
}

export const foStore = new FoStore();
