import fs from 'fs';
import path from 'path';
import type {
  ActivityLogEntry,
  AlertNotification,
  ApiDataSource,
  ContentSchedule,
  DeviceStatus,
  FleetAnalytics,
  FleetSnapshot,
  InstalledApp,
  KioskLockPolicy,
  LogCategory,
  PendingAgentCommand,
  ScreenGroup,
  TVDevice,
} from '../src/types/fleet.ts';
import {
  callGoogleAppsScript,
  sanitizeStoredSheetsSync,
  toPublicSheetsSync,
  validateGoogleAppsScriptUrl,
  type SheetsSyncPublicConfig,
  type SheetsSyncStoredConfig,
} from './appsScriptSync.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'fleet-state.json');

export const TV_OFFLINE_ALERT_THRESHOLD_MS = 7 * 24 * 60 * 60 * 1000;
export const TV_OFFLINE_7D_ALERT_PREFIX = 'alt-offline-7d-';

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const rand = seededRandom(20261130);

const TV_MODELS = [
  { model: 'Sony Bravia XR-65A80L', os: 'Google TV 14', ramMb: 4096, storageGb: 32 },
  { model: 'TCL 55C745 QLED Google TV', os: 'Google TV 12', ramMb: 3072, storageGb: 32 },
  { model: 'Hisense 75U7K Mini-LED', os: 'Google TV 12', ramMb: 3072, storageGb: 16 },
  { model: 'Chromecast with Google TV 4K', os: 'Android TV 12', ramMb: 2048, storageGb: 16 },
  { model: 'Philips 55OLED808 Google TV', os: 'Google TV 14', ramMb: 4096, storageGb: 32 },
];

const CORE_APPS: Array<Omit<InstalledApp, 'lastUsed'>> = [
  {
    packageName: 'com.displaygrid.kiosk',
    name: 'DisplayGrid TV Agent',
    version: '4.2.1',
    sizeMb: 148,
    category: 'signage',
    removable: false,
  },
  {
    packageName: 'com.google.android.tvlauncher',
    name: 'Google TV Home',
    version: '7.1.0',
    sizeMb: 215,
    category: 'system',
    removable: false,
  },
  {
    packageName: 'com.google.android.gms',
    name: 'Google Play Services TV',
    version: '24.44.33',
    sizeMb: 490,
    category: 'system',
    removable: false,
  },
  {
    packageName: 'com.android.vending',
    name: 'Google Play Store (TV)',
    version: '43.1.19',
    sizeMb: 128,
    category: 'system',
    removable: false,
  },
  {
    packageName: 'com.android.chrome',
    name: 'Chromium WebView Kiosk',
    version: '130.0.6723',
    sizeMb: 320,
    category: 'productivity',
    removable: false,
  },
];

export function isForceLogoutExcludedPackage(packageName: string): boolean {
  const lower = packageName.toLowerCase();
  return lower.includes('youtube') || lower.includes('spotify');
}

const STREAMING_APPS: Array<Omit<InstalledApp, 'lastUsed'>> = [
  {
    packageName: 'com.google.android.youtube.tv',
    name: 'YouTube',
    version: '4.41.303',
    sizeMb: 184,
    dataSizeMb: 142,
    hasUserAccountData: false,
    category: 'media',
    removable: true,
  },
  {
    packageName: 'com.spotify.tv.android',
    name: 'Spotify',
    version: '1.88.0',
    sizeMb: 132,
    dataSizeMb: 64,
    hasUserAccountData: false,
    category: 'media',
    removable: true,
  },
  {
    packageName: 'com.netflix.ninja',
    name: 'Netflix',
    version: '10.4.2',
    sizeMb: 210,
    dataSizeMb: 96,
    hasUserAccountData: true,
    category: 'media',
    removable: true,
  },
  {
    packageName: 'com.disney.disneyplus',
    name: 'Disney+',
    version: '3.12.0',
    sizeMb: 175,
    dataSizeMb: 78,
    hasUserAccountData: true,
    category: 'media',
    removable: true,
  },
  {
    packageName: 'com.tencent.qqlivei18n',
    name: 'WeTV',
    version: '5.14.0',
    sizeMb: 148,
    dataSizeMb: 54,
    hasUserAccountData: true,
    category: 'media',
    removable: true,
  },
  {
    packageName: 'com.amazon.amazonvideo.livingroom',
    name: 'Prime Video',
    version: '6.18.4',
    sizeMb: 162,
    dataSizeMb: 68,
    hasUserAccountData: true,
    category: 'media',
    removable: true,
  },
  {
    packageName: 'com.vidio.android.tv',
    name: 'Vidio',
    version: '4.22.1',
    sizeMb: 118,
    dataSizeMb: 52,
    hasUserAccountData: true,
    category: 'media',
    removable: true,
  },
  {
    packageName: 'com.iqiyi.i18n.tv',
    name: 'iQIYI',
    version: '4.11.0',
    sizeMb: 136,
    dataSizeMb: 48,
    hasUserAccountData: true,
    category: 'media',
    removable: true,
  },
  {
    packageName: 'com.hbo.hbonow',
    name: 'HBO Max',
    version: '53.60.0',
    sizeMb: 168,
    dataSizeMb: 62,
    hasUserAccountData: true,
    category: 'media',
    removable: true,
  },
];

const INITIAL_GROUPS: ScreenGroup[] = [
  {
    id: 'grp-l3-pool-access',
    name: 'Lantai 3 · Pool Access',
    floorZone: 'Lantai 3 · Pool Access',
    description: 'Unit Google TV kamar Lantai 3 dengan akses langsung ke kolam renang (tanpa Pool View).',
    defaultSsid: 'Smart',
    defaultDashboardTitle: 'Guest Room Info · Lantai 3 Pool Access',
    enforceSettingsLock: true,
    createdAt: '2026-08-12T08:00:00Z',
  },
  {
    id: 'grp-l3-city',
    name: 'Lantai 3 · City View',
    floorZone: 'Lantai 3 · City View',
    description: 'Unit Google TV kamar Lantai 3 menghadap pemandangan kota.',
    defaultSsid: 'Smart',
    defaultDashboardTitle: 'Guest Room Info · Lantai 3 City View',
    enforceSettingsLock: true,
    createdAt: '2026-08-12T08:05:00Z',
  },
  {
    id: 'grp-l5-pool',
    name: 'Lantai 5 · Pool View',
    floorZone: 'Lantai 5 · Pool View',
    description: 'Unit Google TV kamar Lantai 5 menghadap kolam renang.',
    defaultSsid: 'Smart',
    defaultDashboardTitle: 'Guest Room Info · Lantai 5 Pool View',
    enforceSettingsLock: true,
    createdAt: '2026-08-12T08:10:00Z',
  },
  {
    id: 'grp-l5-city',
    name: 'Lantai 5 · City View',
    floorZone: 'Lantai 5 · City View',
    description: 'Unit Google TV kamar Lantai 5 menghadap pemandangan kota.',
    defaultSsid: 'Smart',
    defaultDashboardTitle: 'Guest Room Info · Lantai 5 City View',
    enforceSettingsLock: true,
    createdAt: '2026-08-12T08:15:00Z',
  },
  {
    id: 'grp-l6-pool',
    name: 'Lantai 6 · Pool View',
    floorZone: 'Lantai 6 · Pool View',
    description: 'Unit Google TV kamar Lantai 6 menghadap kolam renang.',
    defaultSsid: 'Smart',
    defaultDashboardTitle: 'Guest Room Info · Lantai 6 Pool View',
    enforceSettingsLock: true,
    createdAt: '2026-08-14T09:00:00Z',
  },
  {
    id: 'grp-l6-city',
    name: 'Lantai 6 · City View',
    floorZone: 'Lantai 6 · City View',
    description: 'Unit Google TV kamar Lantai 6 menghadap pemandangan kota.',
    defaultSsid: 'Smart',
    defaultDashboardTitle: 'Guest Room Info · Lantai 6 City View',
    enforceSettingsLock: true,
    createdAt: '2026-08-14T09:05:00Z',
  },
  {
    id: 'grp-l7-pool',
    name: 'Lantai 7 · Pool View',
    floorZone: 'Lantai 7 · Pool View',
    description: 'Unit Google TV kamar Lantai 7 menghadap kolam renang.',
    defaultSsid: 'Smart',
    defaultDashboardTitle: 'Guest Room Info · Lantai 7 Pool View',
    enforceSettingsLock: true,
    createdAt: '2026-08-15T10:30:00Z',
  },
  {
    id: 'grp-l7-city',
    name: 'Lantai 7 · City View',
    floorZone: 'Lantai 7 · City View',
    description: 'Unit Google TV kamar Lantai 7 menghadap pemandangan kota.',
    defaultSsid: 'Smart',
    defaultDashboardTitle: 'Guest Room Info · Lantai 7 City View',
    enforceSettingsLock: true,
    createdAt: '2026-08-15T10:35:00Z',
  },
  {
    id: 'grp-deluxe',
    name: 'Kamar Deluxe',
    floorZone: 'Lantai 3, 5, 6, 7 · Deluxe',
    description: 'Grup kamar tipe Deluxe di seluruh lantai 3, 5, 6, dan 7 (Pool Access / Pool View / City View).',
    defaultSsid: 'Smart',
    defaultDashboardTitle: 'Deluxe Room Entertainment & Kiosk',
    enforceSettingsLock: true,
    createdAt: '2026-08-20T11:00:00Z',
  },
  {
    id: 'grp-suite',
    name: 'Kamar Suite',
    floorZone: 'Lantai 5, 6, 7 · Suite',
    description: 'Grup kamar tipe Suite (Living Room & Master Bedroom TV) di lantai 5, 6, dan 7.',
    defaultSsid: 'Smart',
    defaultDashboardTitle: 'Suite Room Welcome & Concierge TV',
    enforceSettingsLock: true,
    createdAt: '2026-09-01T14:00:00Z',
  },
];

const GROUP_DISTRIBUTION: Array<{
  groupId: string;
  count: number;
  zonePrefix: string;
  floorPool: string[];
  roomBase: number;
  roomTypeLabel: string;
}> = [
  { groupId: 'grp-l3-pool-access', count: 12, zonePrefix: 'Kamar', floorPool: ['L3'], roomBase: 301, roomTypeLabel: 'Pool Access' },
  { groupId: 'grp-l3-city', count: 14, zonePrefix: 'Kamar', floorPool: ['L3'], roomBase: 313, roomTypeLabel: 'City View' },
  { groupId: 'grp-l5-pool', count: 14, zonePrefix: 'Kamar', floorPool: ['L5'], roomBase: 501, roomTypeLabel: 'Pool View' },
  { groupId: 'grp-l5-city', count: 14, zonePrefix: 'Kamar', floorPool: ['L5'], roomBase: 515, roomTypeLabel: 'City View' },
  { groupId: 'grp-l6-pool', count: 14, zonePrefix: 'Kamar', floorPool: ['L6'], roomBase: 601, roomTypeLabel: 'Pool View' },
  { groupId: 'grp-l6-city', count: 14, zonePrefix: 'Kamar', floorPool: ['L6'], roomBase: 615, roomTypeLabel: 'City View' },
  { groupId: 'grp-l7-pool', count: 14, zonePrefix: 'Kamar', floorPool: ['L7'], roomBase: 701, roomTypeLabel: 'Pool View' },
  { groupId: 'grp-l7-city', count: 14, zonePrefix: 'Kamar', floorPool: ['L7'], roomBase: 715, roomTypeLabel: 'City View' },
  { groupId: 'grp-deluxe', count: 12, zonePrefix: 'Deluxe', floorPool: ['L3', 'L5', 'L6', 'L7'], roomBase: 351, roomTypeLabel: 'Deluxe' },
  { groupId: 'grp-suite', count: 8, zonePrefix: 'Suite', floorPool: ['L5', 'L6', 'L7'], roomBase: 751, roomTypeLabel: 'Suite' },
];

const INITIAL_INTEGRATIONS: ApiDataSource[] = [];

const INITIAL_SCHEDULES: ContentSchedule[] = [
  {
    id: 'sch-01',
    name: 'Hotel Guest Room Welcome & Wi-Fi Portal',
    dashboardTitle: 'Guest Room Info & Hotel Facilities',
    contentUrl: 'https://tv-portal.hotel.internal/welcome',
    dataSourceId: 'api-erp',
    targetType: 'group',
    targetIds: ['grp-l3-pool-access', 'grp-l3-city', 'grp-l5-pool', 'grp-l5-city'],
    startTime: '00:00',
    endTime: '23:59',
    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    refreshIntervalSec: 60,
    priority: 'high',
    active: true,
    lastPushedAt: new Date(Date.now() - 1800_000).toISOString(),
  },
];

function signalFromRssi(rssi: number): number {
  if (rssi >= -45) return 96;
  if (rssi <= -95) return 8;
  return Math.round(((rssi + 95) / 50) * 88 + 8);
}

function makeMac(index: number): string {
  const hex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `D4:8A:FC:${hex((index * 7 + 13) % 256)}:${hex((index * 19 + 41) % 256)}:${hex((index * 31 + 7) % 256)}`;
}

function makePairingCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function getGroupDashboardMeta(groupId: string): {
  title: string;
  kpiLabel: string;
  kpiValue: string;
  delta: string;
  sourceApiName: string;
  scheduleId: string;
} {
  const grp = INITIAL_GROUPS.find((g) => g.id === groupId);
  return {
    title: grp?.defaultDashboardTitle ?? 'Hotel Room Google TV',
    kpiLabel: 'VLAN Status',
    kpiValue: 'TV Ready',
    delta: grp?.floorZone ?? 'TV VLAN 50',
    sourceApiName: 'DisplayGrid VLAN Controller',
    scheduleId: 'sch-01',
  };
}

export interface PersistedFleetState {
  devices: TVDevice[];
  groups: ScreenGroup[];
  schedules: ContentSchedule[];
  logs: ActivityLogEntry[];
  alerts: AlertNotification[];
  integrations: ApiDataSource[];
  commandQueue: Record<string, PendingAgentCommand[]>;
  sheetsSync?: SheetsSyncStoredConfig;
}

export interface FleetStoreAdapterOptions {
  skipDisk?: boolean;
  initialState?: PersistedFleetState | null;
  onSave?: (state: PersistedFleetState) => void;
}

const IS_CLOUDFLARE_RUNTIME =
  typeof (globalThis as Record<string, unknown>).WebSocketPair !== 'undefined' ||
  (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers');

export const DEFAULT_TV_SHEETS_URL =
  'https://script.google.com/macros/s/AKfycbxXB9yXtBi1zcBFsPVR2wu34YWW9djjJqTUQUG4OeNLRnOWRJdJTmttZwDN0pOBJ4rZ/exec';

function defaultTvSheetsConfig(): SheetsSyncStoredConfig {
  return {
    enabled: true,
    scriptUrl: DEFAULT_TV_SHEETS_URL,
    scriptSecret: '',
  };
}

function hydrateTvSheetsSync(raw: unknown): SheetsSyncStoredConfig {
  const cleaned = sanitizeStoredSheetsSync(raw);
  return cleaned.scriptUrl
    ? cleaned
    : {
        ...cleaned,
        enabled: true,
        scriptUrl: DEFAULT_TV_SHEETS_URL,
      };
}

export class FleetStore {
  private devices: TVDevice[] = [];
  private groups: ScreenGroup[] = INITIAL_GROUPS.map((g) => ({ ...g }));
  private schedules: ContentSchedule[] = INITIAL_SCHEDULES.map((s) => ({ ...s }));
  private logs: ActivityLogEntry[] = [];
  private alerts: AlertNotification[] = [];
  private integrations: ApiDataSource[] = INITIAL_INTEGRATIONS.map((i) => ({ ...i }));
  private commandQueue = new Map<string, PendingAgentCommand[]>();
  private listeners = new Set<(event: string, payload: unknown) => void>();
  private tickCounter = 0;
  private skipDisk: boolean;
  private onSave?: (state: PersistedFleetState) => void;
  private sheetsSync: SheetsSyncStoredConfig = defaultTvSheetsConfig();
  private isAutoSyncing = false;
  private lastAutoSyncAttemptMs = 0;

  constructor(options: FleetStoreAdapterOptions = {}) {
    this.skipDisk = Boolean(options.skipDisk) || IS_CLOUDFLARE_RUNTIME;
    this.onSave = options.onSave;

    const loaded = options.initialState
      ? this.hydrateFromPersisted(options.initialState)
      : !this.skipDisk
        ? this.loadFromDisk()
        : false;

    if (!loaded) {
      this.devices = [];
      this.alerts = [];
      this.appendLog(
        'system',
        'info',
        null,
        'DisplayGrid Server',
        'System Boot',
        'Clean Fleet Ready',
        'Server initialized with 0 demo TVs. Use "Tambah & Connect TV" to enroll real units one by one.'
      );
      this.saveToDisk();
    }
  }

  private loadFromDisk(): boolean {
    if (this.skipDisk) return false;
    try {
      if (!fs.existsSync(STATE_FILE)) return false;
      const raw = fs.readFileSync(STATE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedFleetState;
      return this.hydrateFromPersisted(parsed);
    } catch {
      return false;
    }
  }

  private hydrateFromPersisted(parsed: PersistedFleetState): boolean {
    try {
      if (!parsed || !Array.isArray(parsed.devices) || !Array.isArray(parsed.groups)) {
        return false;
      }

      const hasLegacyGroups = parsed.groups.some(
        (g) => g.id === 'grp-exec' || g.id === 'grp-sales' || g.id === 'grp-noc'
      );

      const hasLegacyApps = parsed.devices.some(
        (d) =>
          d.connectionMode === 'simulated' &&
          (!d.installedApps?.some((a) => a.packageName === 'com.vidio.android.tv') ||
            !d.installedApps?.some((a) => a.packageName === 'com.tencent.qqlivei18n') ||
            !d.installedApps?.some((a) => a.packageName === 'com.iqiyi.i18n.tv') ||
            !d.installedApps?.some((a) => a.packageName === 'com.hbo.hbonow'))
      );

      if (hasLegacyGroups || hasLegacyApps) {
        this.groups = hasLegacyGroups ? INITIAL_GROUPS.map((g) => ({ ...g })) : parsed.groups;
        const realDevices = parsed.devices
          .filter((d) => d.connectionMode === 'real')
          .map((d) => ({
            ...d,
            groupId: this.groups.some((g) => g.id === d.groupId) ? d.groupId : 'grp-l3-pool-access',
            installedApps: (d.installedApps ?? []).map((app) =>
              isForceLogoutExcludedPackage(app.packageName)
                ? { ...app, hasUserAccountData: false }
                : app
            ),
            lockPolicy: {
              ...d.lockPolicy,
              settingsLocked: d.lockPolicy?.blockPlayStore ?? d.lockPolicy?.settingsLocked ?? true,
              blockPlayStore: d.lockPolicy?.blockPlayStore ?? d.lockPolicy?.settingsLocked ?? true,
              blockSystemSettings: false,
              blockWifiChange: false,
              blockAppInstall: false,
              blockUsbDebug: false,
              blockVolumeAndInput: false,
            },
          }));
        this.devices = [...realDevices];
        this.schedules = INITIAL_SCHEDULES.map((s) => ({ ...s }));
        this.logs = parsed.logs ?? [];
        this.alerts = [];
        this.integrations = parsed.integrations ?? INITIAL_INTEGRATIONS.map((i) => ({ ...i }));
        this.commandQueue = new Map(Object.entries(parsed.commandQueue ?? {}));
        this.sheetsSync = hydrateTvSheetsSync(parsed.sheetsSync);
        this.saveToDisk();
        return true;
      }

      this.devices = parsed.devices.map((d) => ({
        ...d,
        installedApps: (d.installedApps ?? []).map((app) =>
          isForceLogoutExcludedPackage(app.packageName)
            ? { ...app, hasUserAccountData: false }
            : app
        ),
        lockPolicy: {
          ...d.lockPolicy,
          settingsLocked: d.lockPolicy?.blockPlayStore ?? d.lockPolicy?.settingsLocked ?? true,
          blockPlayStore: d.lockPolicy?.blockPlayStore ?? d.lockPolicy?.settingsLocked ?? true,
          blockSystemSettings: false,
          blockWifiChange: false,
          blockAppInstall: false,
          blockUsbDebug: false,
          blockVolumeAndInput: false,
        },
      }));
      this.groups = parsed.groups.map((g) =>
        g.defaultSsid === 'HOTEL-TV-VLAN50' ? { ...g, defaultSsid: 'Smart' } : g
      );
      this.schedules = parsed.schedules ?? [];
      this.logs = parsed.logs ?? [];
      this.alerts = (parsed.alerts ?? []).filter((a) =>
        a.id.startsWith(TV_OFFLINE_7D_ALERT_PREFIX)
      );
      this.integrations = parsed.integrations ?? [];
      this.commandQueue = new Map(Object.entries(parsed.commandQueue ?? {}));
      this.sheetsSync = hydrateTvSheetsSync(parsed.sheetsSync);
      return true;
    } catch {
      return false;
    }
  }

  exportPersistedState(): PersistedFleetState {
    return {
      devices: this.devices,
      groups: this.groups,
      schedules: this.schedules,
      logs: this.logs,
      alerts: this.alerts,
      integrations: this.integrations,
      commandQueue: Object.fromEntries(this.commandQueue.entries()),
      sheetsSync: this.sheetsSync,
    };
  }

  private saveToDisk(): void {
    const payload = this.exportPersistedState();
    if (this.onSave) {
      try {
        this.onSave(payload);
      } catch {
        // ignore persistence callback errors
      }
    }
    if (this.skipDisk) return;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(STATE_FILE, JSON.stringify(payload));
    } catch {
      // ignore write issues in read-only edge envs
    }
  }

  private createDemoDevicesList(): TVDevice[] {
    const list: TVDevice[] = [];
    let idx = 1;
    for (const dist of GROUP_DISTRIBUTION) {
      const group = this.groups.find((g) => g.id === dist.groupId) ?? this.groups[0];
      const meta = getGroupDashboardMeta(dist.groupId);

      for (let i = 0; i < dist.count; i++) {
        const id = `TV-${String(idx).padStart(3, '0')}`;
        const spec = TV_MODELS[(idx + i) % TV_MODELS.length];
        const floor = dist.floorPool[i % dist.floorPool.length];

        const isOffline = idx === 19 || idx === 67 || idx === 94 || idx === 118;
        const isWeakSignal = !isOffline && (idx === 42 || idx === 78 || idx === 89);
        const isHighRam = !isOffline && !isWeakSignal && (idx === 14 || idx === 53);
        const isLowStorage = !isOffline && !isWeakSignal && !isHighRam && (idx === 31 || idx === 105);
        const isSettingsUnlocked =
          !group.enforceSettingsLock || idx === 25 || idx === 61 || idx === 112;

        let ramPct = 44 + Math.round(rand() * 30);
        if (isHighRam) ramPct = 91 + Math.round(rand() * 5);
        const ramUsedMb = Math.round((spec.ramMb * ramPct) / 100);

        const apps: InstalledApp[] = [
          ...CORE_APPS.map((a) => ({
            ...a,
            lastUsed: new Date(Date.now() - Math.round(rand() * 1200_000)).toISOString(),
          })),
          ...STREAMING_APPS.map((a) => ({
            ...a,
            lastUsed: new Date(Date.now() - Math.round(rand() * 86400_000)).toISOString(),
          })),
        ];

        const totalAppGb =
          apps.reduce((sum, item) => sum + item.sizeMb, 0) / 1024 + 3.4;
        let storageUsedGb = Number(Math.min(spec.storageGb - 1.2, totalAppGb + rand() * 3.5).toFixed(1));
        if (isLowStorage) {
          storageUsedGb = Number((spec.storageGb * 0.93).toFixed(1));
        }
        const storagePercent = Math.round((storageUsedGb / spec.storageGb) * 100);

        const rssi = isOffline
          ? -99
          : isWeakSignal
            ? -81 - Math.round(rand() * 5)
            : -42 - Math.round(rand() * 24);
        const signalPercent = isOffline ? 0 : signalFromRssi(rssi);

        let status: DeviceStatus = 'online';
        let statusReason: string | undefined;
        if (isOffline) {
          status = 'offline';
          statusReason = 'Heartbeat timeout (>180s) · Wi-Fi disconnected';
        } else if (isWeakSignal) {
          status = 'warning';
          statusReason = `Weak Wi-Fi signal (${rssi} dBm)`;
        } else if (isHighRam) {
          status = 'warning';
          statusReason = `High memory pressure (${ramPct}% RAM)`;
        } else if (isLowStorage) {
          status = 'warning';
          statusReason = `Low storage remaining (${storagePercent}% used)`;
        }

        const roomNumber = dist.roomBase + i;
        const roomSuffix =
          dist.groupId === 'grp-deluxe'
            ? floor === 'L3'
              ? i % 2 === 0
                ? 'Pool Access'
                : 'City View'
              : i % 2 === 0
                ? 'Pool View'
                : 'City View'
            : dist.groupId === 'grp-suite'
              ? i % 2 === 0
                ? 'Pool View'
                : 'City View'
              : dist.roomTypeLabel;

        const lockPolicy: KioskLockPolicy = {
          settingsLocked: !isSettingsUnlocked,
          blockSystemSettings: !isSettingsUnlocked,
          blockPlayStore: !isSettingsUnlocked,
          blockWifiChange: !isSettingsUnlocked,
          blockAppInstall: !isSettingsUnlocked,
          blockUsbDebug: !isSettingsUnlocked,
          blockVolumeAndInput: !isSettingsUnlocked,
          adminPin: '482910',
          updatedAt: new Date(Date.now() - Math.round(rand() * 86400_000 * 5)).toISOString(),
        };

        list.push({
          id,
          name: `${dist.zonePrefix} ${roomNumber} · ${roomSuffix}`,
          location: `${floor} · ${roomSuffix}`,
          floor,
          groupId: dist.groupId,
          model: spec.model,
          osVersion: spec.os,
          serialNumber: `GTV-${20260000 + idx * 17}`,
          connectionMode: 'simulated',
          status,
          statusReason,
          uptimeHours: isOffline ? 0 : Math.round(24 + rand() * 480),
          temperatureC: isOffline ? 24 : Math.round(38 + rand() * 14),
          activeScheduleId: meta.scheduleId,
          activeDashboard: {
            title: meta.title,
            kpiPrimaryLabel: meta.kpiLabel,
            kpiPrimaryValue: meta.kpiValue,
            kpiDelta: meta.delta,
            sourceApiName: meta.sourceApiName,
            lastSyncedAt: new Date(Date.now() - Math.round(rand() * 90_000)).toISOString(),
            refreshIntervalSec: 60,
          },
          memoryStorage: {
            ramTotalMb: spec.ramMb,
            ramUsedMb,
            ramPercent: ramPct,
            storageTotalGb: spec.storageGb,
            storageUsedGb,
            storagePercent,
            cacheMb: Math.round(180 + rand() * 640),
          },
          network: {
            connected: !isOffline,
            interfaceType: isOffline
              ? 'Disconnected'
              : idx % 9 === 0
                ? 'Ethernet'
                : 'Wi-Fi 5 (2.4 GHz)',
            ssid: isOffline ? 'None' : group.defaultSsid,
            security: 'WPA2-PSK',
            rssiDbm: rssi,
            signalPercent,
            linkSpeedMbps: isOffline ? 0 : isWeakSignal ? 72 : idx % 9 === 0 ? 1000 : 300,
            latencyMs: isOffline ? 0 : isWeakSignal ? 64 : 6 + Math.round(rand() * 14),
            packetLossPercent: isOffline ? 100 : isWeakSignal ? 2.4 : 0,
            ipAddress: `192.168.50.${100 + idx}`,
            macAddress: makeMac(idx),
            gateway: '192.168.50.1',
            lastChecked: new Date().toISOString(),
          },
          lockPolicy,
          installedApps: apps,
          lastHeartbeat: isOffline
            ? new Date(Date.now() - 420_000 - Math.round(rand() * 1800_000)).toISOString()
            : new Date(Date.now() - Math.round(rand() * 8_000)).toISOString(),
        });

        idx++;
      }
    }
    return list;
  }

  subscribe(listener: (event: string, payload: unknown) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: string, payload: unknown): void {
    for (const listener of this.listeners) {
      listener(event, payload);
    }
  }

  private appendLog(
    category: LogCategory,
    severity: ActivityLogEntry['severity'],
    deviceId: string | null,
    deviceName: string | null,
    actor: string,
    action: string,
    details: string
  ): ActivityLogEntry {
    const entry: ActivityLogEntry = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      timestamp: new Date().toISOString(),
      category,
      severity,
      deviceId,
      deviceName,
      actor,
      action,
      details,
    };
    this.logs.unshift(entry);
    if (this.logs.length > 250) {
      this.logs.length = 250;
    }
    return entry;
  }

  private queueCommandForRealDevice(
    deviceId: string,
    type: PendingAgentCommand['type'],
    payload: Record<string, unknown>
  ): void {
    const existing = this.commandQueue.get(deviceId) ?? [];
    existing.push({
      id: `cmd-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      type,
      payload,
      createdAt: new Date().toISOString(),
    });
    this.commandQueue.set(deviceId, existing);
  }

  private recomputeDeviceStatus(dev: TVDevice): void {
    if (!dev.network.connected) {
      dev.status = 'offline';
      dev.statusReason =
        dev.connectionMode === 'real' && !dev.enrolledAt
          ? 'Awaiting first TV connection (enter pairing code on TV)'
          : 'Heartbeat timeout · Network disconnected';
      return;
    }
    if (dev.memoryStorage.ramPercent >= 90) {
      dev.status = 'warning';
      dev.statusReason = `High memory pressure (${dev.memoryStorage.ramPercent}% RAM)`;
      return;
    }
    if (dev.memoryStorage.storagePercent >= 90) {
      dev.status = 'warning';
      dev.statusReason = `Low storage remaining (${dev.memoryStorage.storagePercent}% used)`;
      return;
    }
    if (dev.network.interfaceType !== 'Ethernet' && dev.network.rssiDbm < -75) {
      dev.status = 'warning';
      dev.statusReason = `Weak Wi-Fi signal (${dev.network.rssiDbm} dBm)`;
      return;
    }
    dev.status = 'online';
    dev.statusReason = undefined;
  }

  private sortDevicesById(): void {
    this.devices.sort((a, b) =>
      a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: 'base' })
    );
  }

  enrollRealTv(input: {
    id?: string;
    name: string;
    location: string;
    floor: string;
    groupId: string;
    model: string;
    adbTarget?: string;
  }): TVDevice {
    let id: string;
    if (input.id && input.id.trim()) {
      id = input.id.trim().toUpperCase();
      if (this.devices.some((d) => d.id.toUpperCase() === id)) {
        throw new Error(`ID TV "${id}" sudah digunakan oleh perangkat lain`);
      }
    } else {
      const existingNumbers = this.devices
        .map((d) => Number(d.id.replace(/\D/g, '')))
        .filter((n) => !Number.isNaN(n) && n > 0);
      const nextNum = existingNumbers.length > 0 ? Math.max(...existingNumbers) + 1 : 1;
      id = `TV-${String(nextNum).padStart(3, '0')}`;
    }
    const pairingCode = makePairingCode();
    const grp = this.groups.find((g) => g.id === input.groupId) ?? this.groups[0];
    const meta = getGroupDashboardMeta(grp.id);

    const newDevice: TVDevice = {
      id,
      name: input.name,
      location: input.location || 'Lantai 3 · Pool Access',
      floor: input.floor || 'L3',
      groupId: grp.id,
      model: input.model || 'Google TV Device',
      osVersion: 'Google TV / Android TV',
      serialNumber: `PENDING-${pairingCode}`,
      connectionMode: 'real',
      pairingCode,
      adbTarget: input.adbTarget?.trim() || undefined,
      status: 'offline',
      statusReason: 'Awaiting first TV connection (enter pairing code on TV)',
      uptimeHours: 0,
      temperatureC: 32,
      activeScheduleId: meta.scheduleId,
      activeDashboard: {
        title: meta.title,
        kpiPrimaryLabel: meta.kpiLabel,
        kpiPrimaryValue: meta.kpiValue,
        kpiDelta: meta.delta,
        sourceApiName: meta.sourceApiName,
        lastSyncedAt: new Date().toISOString(),
        refreshIntervalSec: 60,
      },
      memoryStorage: {
        ramTotalMb: 2048,
        ramUsedMb: 0,
        ramPercent: 0,
        storageTotalGb: 16,
        storageUsedGb: 0,
        storagePercent: 0,
        cacheMb: 0,
      },
      network: {
        connected: false,
        interfaceType: 'Disconnected',
        ssid: grp.defaultSsid || 'Smart',
        security: 'WPA2-PSK',
        rssiDbm: -99,
        signalPercent: 0,
        linkSpeedMbps: 0,
        latencyMs: 0,
        packetLossPercent: 0,
        ipAddress: input.adbTarget?.split(':')[0] || '0.0.0.0',
        macAddress: 'Pending',
        gateway: '0.0.0.0',
        lastChecked: new Date().toISOString(),
      },
      lockPolicy: {
        settingsLocked: grp.enforceSettingsLock,
        blockSystemSettings: false,
        blockPlayStore: grp.enforceSettingsLock,
        blockWifiChange: false,
        blockAppInstall: false,
        blockUsbDebug: false,
        blockVolumeAndInput: false,
        adminPin: '482910',
        updatedAt: new Date().toISOString(),
      },
      installedApps: CORE_APPS.slice(0, 1).map((a) => ({
        ...a,
        lastUsed: new Date().toISOString(),
      })),
      lastHeartbeat: new Date().toISOString(),
    };

    this.devices.push(newDevice);
    this.sortDevicesById();
    this.appendLog(
      'system',
      'info',
      newDevice.id,
      newDevice.name,
      'Hotel IT Admin',
      'Real TV Slot Registered',
      `Created real device ${newDevice.id} (${newDevice.name}) · Pairing Code: ${pairingCode}`
    );
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return newDevice;
  }

  pairRealTv(input: {
    pairingCode: string;
    agentVersion?: string;
    model?: string;
    osVersion?: string;
    serialNumber?: string;
    ipAddress?: string;
    ssid?: string;
    ramTotalMb?: number;
    ramUsedMb?: number;
    storageTotalGb?: number;
    storageUsedGb?: number;
    installedApps?: InstalledApp[];
  }): TVDevice | null {
    const code = input.pairingCode.trim().toUpperCase();
    const dev = this.devices.find((d) => d.pairingCode === code);
    if (!dev) return null;

    const nowIso = new Date().toISOString();
    dev.connectionMode = 'real';
    dev.enrolledAt = nowIso;
    dev.agentVersion = input.agentVersion || 'Web-Kiosk-1.0';
    if (input.model) dev.model = input.model;
    if (input.osVersion) dev.osVersion = input.osVersion;
    if (input.serialNumber) dev.serialNumber = input.serialNumber;

    dev.network.connected = true;
    dev.network.interfaceType = 'Wi-Fi 5 (2.4 GHz)';
    dev.network.ssid = input.ssid || this.groups.find((g) => g.id === dev.groupId)?.defaultSsid || 'Smart';
    dev.network.rssiDbm = -48;
    dev.network.signalPercent = 92;
    dev.network.linkSpeedMbps = 300;
    dev.network.latencyMs = 12;
    dev.network.packetLossPercent = 0;
    if (input.ipAddress) dev.network.ipAddress = input.ipAddress;
    dev.network.lastChecked = nowIso;

    if (input.ramTotalMb) {
      dev.memoryStorage.ramTotalMb = input.ramTotalMb;
      dev.memoryStorage.ramUsedMb = input.ramUsedMb ?? Math.round(input.ramTotalMb * 0.45);
      dev.memoryStorage.ramPercent = Math.round((dev.memoryStorage.ramUsedMb / dev.memoryStorage.ramTotalMb) * 100);
    } else {
      dev.memoryStorage.ramUsedMb = 920;
      dev.memoryStorage.ramPercent = 45;
    }

    if (input.storageTotalGb) {
      dev.memoryStorage.storageTotalGb = input.storageTotalGb;
      dev.memoryStorage.storageUsedGb = input.storageUsedGb ?? Number((input.storageTotalGb * 0.42).toFixed(1));
      dev.memoryStorage.storagePercent = Math.round((dev.memoryStorage.storageUsedGb / dev.memoryStorage.storageTotalGb) * 100);
    } else {
      dev.memoryStorage.storageUsedGb = 6.4;
      dev.memoryStorage.storagePercent = 40;
    }

    if (Array.isArray(input.installedApps) && input.installedApps.length > 0) {
      dev.installedApps = input.installedApps;
    }

    dev.lastHeartbeat = nowIso;
    this.recomputeDeviceStatus(dev);

    for (const alt of this.alerts) {
      if (alt.deviceId === dev.id && alt.type === 'offline') alt.acknowledged = true;
    }

    this.appendLog(
      'network',
      'info',
      dev.id,
      dev.name,
      'TV Agent',
      'Real Google TV Paired & Online',
      `${dev.id} (${dev.model}) paired live using code ${code} via ${dev.agentVersion}`
    );
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return dev;
  }

  handleAgentHeartbeat(input: {
    deviceId: string;
    ipAddress?: string;
    ssid?: string;
    rssiDbm?: number;
    latencyMs?: number;
    linkSpeedMbps?: number;
    ramUsedMb?: number;
    ramTotalMb?: number;
    storageUsedGb?: number;
    storageTotalGb?: number;
    temperatureC?: number;
    installedApps?: InstalledApp[];
  }): { device: TVDevice; commands: PendingAgentCommand[] } | null {
    const dev = this.devices.find((d) => d.id === input.deviceId);
    if (!dev) return null;

    const nowIso = new Date().toISOString();
    const wasOffline = !dev.network.connected;

    dev.connectionMode = 'real';
    if (!dev.enrolledAt) dev.enrolledAt = nowIso;
    dev.network.connected = true;
    if (dev.network.interfaceType === 'Disconnected') {
      dev.network.interfaceType = 'Wi-Fi 5 (2.4 GHz)';
    }
    if (input.ipAddress) dev.network.ipAddress = input.ipAddress;
    if (input.ssid) {
      dev.network.ssid = input.ssid;
    } else if (!dev.network.ssid || dev.network.ssid === 'Pending Pairing') {
      dev.network.ssid = this.groups.find((g) => g.id === dev.groupId)?.defaultSsid || 'Smart';
    }
    if (typeof input.rssiDbm === 'number') {
      dev.network.rssiDbm = input.rssiDbm;
      dev.network.signalPercent = signalFromRssi(input.rssiDbm);
    } else if (dev.network.signalPercent === 0) {
      dev.network.rssiDbm = -49;
      dev.network.signalPercent = 90;
    }
    if (typeof input.latencyMs === 'number') dev.network.latencyMs = input.latencyMs;
    if (typeof input.linkSpeedMbps === 'number') dev.network.linkSpeedMbps = input.linkSpeedMbps;
    dev.network.lastChecked = nowIso;

    if (typeof input.ramTotalMb === 'number' && input.ramTotalMb > 0) {
      dev.memoryStorage.ramTotalMb = input.ramTotalMb;
    }
    if (typeof input.ramUsedMb === 'number') {
      dev.memoryStorage.ramUsedMb = input.ramUsedMb;
      dev.memoryStorage.ramPercent = Math.round((input.ramUsedMb / Math.max(1, dev.memoryStorage.ramTotalMb)) * 100);
    }
    if (typeof input.storageTotalGb === 'number' && input.storageTotalGb > 0) {
      dev.memoryStorage.storageTotalGb = input.storageTotalGb;
    }
    if (typeof input.storageUsedGb === 'number') {
      dev.memoryStorage.storageUsedGb = input.storageUsedGb;
      dev.memoryStorage.storagePercent = Math.round((input.storageUsedGb / Math.max(1, dev.memoryStorage.storageTotalGb)) * 100);
    }
    if (typeof input.temperatureC === 'number') dev.temperatureC = input.temperatureC;
    if (Array.isArray(input.installedApps) && input.installedApps.length > 0) {
      dev.installedApps = input.installedApps;
    }

    dev.lastHeartbeat = nowIso;
    this.recomputeDeviceStatus(dev);

    if (wasOffline) {
      for (const alt of this.alerts) {
        if (alt.deviceId === dev.id && alt.type === 'offline') alt.acknowledged = true;
      }
      this.appendLog('network', 'info', dev.id, dev.name, 'TV Agent', 'Real TV Reconnected', `${dev.id} heartbeat resumed (${dev.network.ipAddress})`);
    }

    const commands = this.commandQueue.get(dev.id) ?? [];
    if (commands.length > 0) {
      this.commandQueue.set(dev.id, []);
    }

    this.emit('snapshot', this.getSnapshot());
    return { device: dev, commands };
  }

  acknowledgeAgentCommand(deviceId: string, commandId: string, resultMessage: string): void {
    const dev = this.devices.find((d) => d.id === deviceId);
    if (!dev) return;
    this.appendLog(
      'system',
      'info',
      dev.id,
      dev.name,
      'TV Agent ACK',
      'Remote Command Executed on TV',
      `Command ${commandId}: ${resultMessage}`
    );
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
  }

  clearDemoDevices(): number {
    const before = this.devices.length;
    this.devices = this.devices.filter((d) => d.connectionMode === 'real');
    const removed = before - this.devices.length;
    const realIds = new Set(this.devices.map((d) => d.id));
    this.alerts = this.alerts.filter((a) => realIds.has(a.deviceId));
    this.appendLog('system', 'info', null, 'Fleet Reset', 'Hotel IT Admin', 'Cleared Demo Devices', `Removed ${removed} simulated units; keeping ${this.devices.length} real enrolled TV(s)`);
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return removed;
  }

  restoreDemo130(): number {
    const realOnly = this.devices.filter((d) => d.connectionMode === 'real');
    const demos = this.createDemoDevicesList();
    this.devices = [...realOnly, ...demos];
    this.appendLog('system', 'info', null, 'Demo Fleet', 'Hotel IT Admin', 'Restored 130 Demo Units', 'Added 130 sample hotel TVs alongside real enrolled TVs');
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return demos.length;
  }

  deleteDevice(deviceId: string, actor = 'admin@hotel.local'): TVDevice | null {
    const idx = this.devices.findIndex((d) => d.id === deviceId);
    if (idx === -1) return null;
    const [removed] = this.devices.splice(idx, 1);
    this.alerts = this.alerts.filter((a) => a.deviceId !== removed.id);
    this.commandQueue.delete(removed.id);
    this.appendLog(
      'system',
      'info',
      removed.id,
      removed.name,
      actor,
      'TV Deleted',
      `Removed TV "${removed.name}" (${removed.id}) from fleet registry`
    );
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return removed;
  }

  deleteDevices(deviceIds: string[], actor = 'admin@hotel.local'): number {
    const idSet = new Set(deviceIds.map((id) => String(id || '').trim()).filter(Boolean));
    if (idSet.size === 0) return 0;
    const before = this.devices.length;
    const removedNames: string[] = [];
    this.devices = this.devices.filter((d) => {
      if (idSet.has(d.id)) {
        removedNames.push(d.id);
        this.commandQueue.delete(d.id);
        return false;
      }
      return true;
    });
    const removedCount = before - this.devices.length;
    if (removedCount === 0) return 0;
    this.alerts = this.alerts.filter((a) => !idSet.has(a.deviceId));
    this.appendLog(
      'system',
      'info',
      removedCount === 1 ? removedNames[0] : null,
      `${removedCount} unit(s)`,
      actor,
      'TVs Deleted',
      `Removed ${removedCount} TV unit(s) from fleet: ${removedNames.slice(0, 8).join(', ')}${removedNames.length > 8 ? '…' : ''}`
    );
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return removedCount;
  }

  tickTelemetry(): void {
    this.tickCounter++;
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    for (let i = 0; i < this.devices.length; i++) {
      const dev = this.devices[i];

      if (dev.connectionMode === 'real') {
        const lastHbMs = Date.parse(dev.lastHeartbeat);
        const offlineMs = Number.isFinite(lastHbMs) ? now - lastHbMs : 0;

        if (dev.network.connected && offlineMs > 35_000) {
          dev.network.connected = false;
          dev.network.interfaceType = 'Disconnected';
          dev.network.rssiDbm = -99;
          dev.network.signalPercent = 0;
          this.recomputeDeviceStatus(dev);
        }

        if (!dev.network.connected && offlineMs > TV_OFFLINE_ALERT_THRESHOLD_MS) {
          const alertId = `${TV_OFFLINE_7D_ALERT_PREFIX}${dev.id}-${dev.lastHeartbeat}`;
          const alreadyExists = this.alerts.some((a) => a.id === alertId);
          if (!alreadyExists) {
            const offlineDays = Math.floor(offlineMs / (24 * 60 * 60 * 1000));
            const grpName = this.groups.find((g) => g.id === dev.groupId)?.name ?? dev.groupId;
            this.alerts.unshift({
              id: alertId,
              timestamp: nowIso,
              deviceId: dev.id,
              deviceName: dev.name,
              groupName: grpName,
              type: 'offline',
              severity: 'warning',
              message: `TV offline lebih dari 7 hari (${offlineDays} hari) di ${dev.location}`,
              acknowledged: false,
            });
            this.appendLog(
              'system',
              'warning',
              dev.id,
              dev.name,
              'Health Monitor',
              'TV Offline > 7 Hari',
              `${dev.id} tidak aktif selama ${offlineDays} hari di ${dev.location}`
            );
            this.saveToDisk();
          }
        }
        continue;
      }

      if (!dev.network.connected) continue;
      if ((i + this.tickCounter) % 3 === 0) {
        const deltaRam = Math.round((Math.random() - 0.5) * 40);
        const nextRamUsed = Math.max(
          Math.round(dev.memoryStorage.ramTotalMb * 0.28),
          Math.min(Math.round(dev.memoryStorage.ramTotalMb * 0.96), dev.memoryStorage.ramUsedMb + deltaRam)
        );
        dev.memoryStorage.ramUsedMb = nextRamUsed;
        dev.memoryStorage.ramPercent = Math.round((nextRamUsed / dev.memoryStorage.ramTotalMb) * 100);

        if (dev.network.interfaceType !== 'Ethernet') {
          const rssiDelta = Math.round((Math.random() - 0.5) * 4);
          dev.network.rssiDbm = Math.max(-88, Math.min(-36, dev.network.rssiDbm + rssiDelta));
          dev.network.signalPercent = signalFromRssi(dev.network.rssiDbm);
        }
        dev.network.latencyMs = Math.max(3, Math.min(95, dev.network.latencyMs + Math.round((Math.random() - 0.5) * 4)));
        dev.network.lastChecked = nowIso;
        dev.lastHeartbeat = nowIso;
        this.recomputeDeviceStatus(dev);
      }
    }

    if (this.tickCounter % 5 === 0 && this.devices.length > 0) {
      const sample = this.devices[(this.tickCounter * 7) % this.devices.length];
      if (sample.network.connected) {
        this.appendLog(
          'api',
          'info',
          sample.id,
          sample.name,
          'Auto-Sync Agent',
          'Dashboard Metrics Refreshed',
          `${sample.activeDashboard.title} synced (${sample.network.latencyMs}ms · ${sample.network.signalPercent}% signal)`
        );
      }
    }

    this.emit('snapshot', this.getSnapshot());
  }

  computeAnalytics(): FleetAnalytics {
    const total = Math.max(1, this.devices.length);
    const onlineCount = this.devices.filter((d) => d.status === 'online').length;
    const warningCount = this.devices.filter((d) => d.status === 'warning').length;
    const offlineCount = this.devices.filter((d) => d.status === 'offline').length;

    const uptimeHistory24h = Array.from({ length: 12 }, (_, idx) => {
      const hourNum = (new Date().getHours() - (11 - idx) * 2 + 24) % 24;
      const hour = `${String(hourNum).padStart(2, '0')}:00`;
      const variance = idx === 11 || this.devices.length < 10 ? 0 : ((idx * 3) % 5) - 2;
      const off = Math.max(0, offlineCount + (idx === 4 && this.devices.length > 10 ? 2 : 0));
      const warn = Math.max(0, warningCount + variance);
      const on = Math.max(0, this.devices.length - off - warn);
      return { hour, onlineCount: on, warningCount: warn, offlineCount: off };
    });
    uptimeHistory24h[11] = {
      hour: 'Now',
      onlineCount,
      warningCount,
      offlineCount,
    };

    const groupScreenHours = this.groups.map((grp) => {
      const members = this.devices.filter((d) => d.groupId === grp.id);
      const activeMembers = members.filter((d) => d.status !== 'offline').length;
      return {
        groupId: grp.id,
        groupName: grp.name,
        deviceCount: members.length,
        hoursToday: Number((activeMembers * 11.4).toFixed(1)),
      };
    });

    const appMap = new Map<string, { packageName: string; name: string; installCount: number; category: InstalledApp['category']; totalMb: number }>();
    for (const dev of this.devices) {
      for (const app of dev.installedApps) {
        const existing = appMap.get(app.packageName);
        if (existing) {
          existing.installCount++;
          existing.totalMb += app.sizeMb;
        } else {
          appMap.set(app.packageName, {
            packageName: app.packageName,
            name: app.name,
            installCount: 1,
            category: app.category,
            totalMb: app.sizeMb,
          });
        }
      }
    }
    const topApps = Array.from(appMap.values()).sort((a, b) => b.installCount - a.installCount);

    const signalDistribution = {
      excellent: this.devices.filter((d) => d.network.connected && d.network.signalPercent >= 80).length,
      good: this.devices.filter((d) => d.network.connected && d.network.signalPercent >= 60 && d.network.signalPercent < 80).length,
      fair: this.devices.filter((d) => d.network.connected && d.network.signalPercent >= 40 && d.network.signalPercent < 60).length,
      weak: this.devices.filter((d) => d.network.connected && d.network.signalPercent < 40).length,
      disconnected: this.devices.filter((d) => !d.network.connected).length,
    };

    const ramDistribution = {
      optimal: this.devices.filter((d) => d.memoryStorage.ramPercent < 65).length,
      moderate: this.devices.filter((d) => d.memoryStorage.ramPercent >= 65 && d.memoryStorage.ramPercent < 85).length,
      high: this.devices.filter((d) => d.memoryStorage.ramPercent >= 85).length,
    };

    const storageDistribution = {
      optimal: this.devices.filter((d) => d.memoryStorage.storagePercent < 65).length,
      moderate: this.devices.filter((d) => d.memoryStorage.storagePercent >= 65 && d.memoryStorage.storagePercent < 85).length,
      critical: this.devices.filter((d) => d.memoryStorage.storagePercent >= 85).length,
    };

    void total;

    return {
      uptimeHistory24h,
      groupScreenHours,
      topApps,
      signalDistribution,
      ramDistribution,
      storageDistribution,
    };
  }

  getSnapshot(): FleetSnapshot {
    return {
      devices: this.devices,
      groups: this.groups,
      schedules: this.schedules,
      logs: this.logs,
      alerts: this.alerts,
      integrations: this.integrations,
      analytics: this.computeAnalytics(),
      serverTime: new Date().toISOString(),
      sheetsSync: toPublicSheetsSync(this.sheetsSync),
    };
  }

  switchWifi(
    deviceIds: string[],
    ssid: string,
    security: TVDevice['network']['security'],
    band: '5 GHz' | '2.4 GHz' = '2.4 GHz',
    actor = 'admin@hotel.local',
    passphrase = 'brilliant'
  ): TVDevice[] {
    const cleanTargetSsid = String(ssid || '').trim();
    const updated: TVDevice[] = [];
    const blocked: string[] = [];
    for (const id of deviceIds) {
      const dev = this.devices.find((d) => d.id === id);
      if (!dev) continue;
      const prevSsid = dev.network.ssid;
      const hasKnownPrev =
        prevSsid && prevSsid !== 'None' && prevSsid !== 'Pending Pairing';
      const isChangingSsid =
        hasKnownPrev &&
        cleanTargetSsid.toLowerCase() !== prevSsid.trim().toLowerCase();

      if (dev.lockPolicy.blockWifiChange && isChangingSsid) {
        blocked.push(dev.id);
        this.appendLog(
          'security',
          'warning',
          dev.id,
          dev.name,
          actor,
          'Wi-Fi Switch Blocked (Locked)',
          `Blocked Wi-Fi change ${prevSsid} -> ${cleanTargetSsid} because "Kunci Perubahan Wi-Fi & Jaringan" is active.`
        );
        continue;
      }

      if (dev.connectionMode === 'real') {
        this.queueCommandForRealDevice(dev.id, 'switch_wifi', { ssid: cleanTargetSsid, security, band, passphrase });
      }

      dev.network.connected = true;
      dev.network.ssid = ssid;
      dev.network.security = security;
      dev.network.interfaceType = band === '5 GHz' ? 'Wi-Fi 6 (5 GHz)' : 'Wi-Fi 5 (2.4 GHz)';
      dev.network.rssiDbm = band === '5 GHz' ? -46 - Math.floor(Math.random() * 14) : -52 - Math.floor(Math.random() * 14);
      dev.network.signalPercent = signalFromRssi(dev.network.rssiDbm);
      dev.network.linkSpeedMbps = band === '5 GHz' ? 866 : 300;
      dev.network.latencyMs = 7 + Math.floor(Math.random() * 9);
      dev.network.packetLossPercent = 0;
      dev.network.lastChecked = new Date().toISOString();
      dev.lastHeartbeat = new Date().toISOString();
      this.recomputeDeviceStatus(dev);

      for (const alt of this.alerts) {
        if (alt.deviceId === dev.id && (alt.type === 'offline' || alt.type === 'weak_signal')) {
          alt.acknowledged = true;
        }
      }

      this.appendLog(
        'network',
        'info',
        dev.id,
        dev.name,
        actor,
        dev.connectionMode === 'real' ? 'Wi-Fi Command Queued for Real TV' : 'Remote Wi-Fi Switched',
        `Switched SSID ${prevSsid} -> ${ssid} (${dev.network.interfaceType}, ${dev.network.rssiDbm} dBm)`
      );
      updated.push(dev);
    }
    if (blocked.length > 0 && deviceIds.length === 1 && updated.length === 0) {
      this.saveToDisk();
      this.emit('snapshot', this.getSnapshot());
      throw new Error(
        'Perubahan Wi-Fi ditolak karena "Kunci Perubahan Wi-Fi & Jaringan" sedang aktif pada TV ini.'
      );
    }
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return updated;
  }

  updateLockPolicy(
    deviceIds: string[],
    policyPatch: Partial<KioskLockPolicy>,
    actor = 'admin@hotel.local'
  ): TVDevice[] {
    const updated: TVDevice[] = [];
    for (const id of deviceIds) {
      const dev = this.devices.find((d) => d.id === id);
      if (!dev) continue;
      const nextPlayStoreLock =
        typeof policyPatch.blockPlayStore === 'boolean'
          ? policyPatch.blockPlayStore
          : typeof policyPatch.settingsLocked === 'boolean'
            ? policyPatch.settingsLocked
            : dev.lockPolicy.blockPlayStore;
      dev.lockPolicy = {
        ...dev.lockPolicy,
        adminPin:
          typeof policyPatch.adminPin === 'string' && policyPatch.adminPin.trim()
            ? policyPatch.adminPin.trim().slice(0, 8)
            : dev.lockPolicy.adminPin,
        settingsLocked: nextPlayStoreLock,
        blockPlayStore: nextPlayStoreLock,
        blockSystemSettings: false,
        blockWifiChange: false,
        blockAppInstall: false,
        blockUsbDebug: false,
        blockVolumeAndInput: false,
        updatedAt: new Date().toISOString(),
      };
      if (dev.connectionMode === 'real') {
        this.queueCommandForRealDevice(dev.id, 'lock_policy', {
          settingsLocked: dev.lockPolicy.settingsLocked,
          blockPlayStore: dev.lockPolicy.blockPlayStore,
          blockSystemSettings: false,
          blockWifiChange: false,
          blockAppInstall: false,
          blockUsbDebug: false,
          blockVolumeAndInput: false,
        });
      }
      this.appendLog(
        'security',
        dev.lockPolicy.blockPlayStore ? 'info' : 'warning',
        dev.id,
        dev.name,
        actor,
        dev.lockPolicy.blockPlayStore ? 'Google Play Store Locked' : 'Google Play Store Unlocked',
        `Play Store lock=${dev.lockPolicy.blockPlayStore} (System settings & Wi-Fi kept unlocked)`
      );
      updated.push(dev);
    }
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return updated;
  }

  uninstallApp(deviceIds: string[], packageName: string, actor = 'admin@hotel.local'): { removedCount: number; reclaimedMb: number } {
    let removedCount = 0;
    let reclaimedMb = 0;
    for (const id of deviceIds) {
      const dev = this.devices.find((d) => d.id === id);
      if (!dev) continue;
      const appIdx = dev.installedApps.findIndex((a) => a.packageName === packageName && a.removable);
      if (appIdx === -1) continue;
      const [removed] = dev.installedApps.splice(appIdx, 1);
      if (dev.connectionMode === 'real') {
        this.queueCommandForRealDevice(dev.id, 'uninstall_app', { packageName });
      }
      removedCount++;
      reclaimedMb += removed.sizeMb;
      const reclaimedGb = removed.sizeMb / 1024;
      dev.memoryStorage.storageUsedGb = Number(Math.max(2.5, dev.memoryStorage.storageUsedGb - reclaimedGb).toFixed(1));
      dev.memoryStorage.storagePercent = Math.round((dev.memoryStorage.storageUsedGb / dev.memoryStorage.storageTotalGb) * 100);
      this.recomputeDeviceStatus(dev);
      this.appendLog(
        'apps',
        'info',
        dev.id,
        dev.name,
        actor,
        'Remote App Uninstalled',
        `Removed ${removed.name} (${removed.packageName}) · reclaimed ${removed.sizeMb} MB`
      );
    }
    if (removedCount > 0) {
      this.saveToDisk();
      this.emit('snapshot', this.getSnapshot());
    }
    return { removedCount, reclaimedMb };
  }

  clearAppData(
    deviceIds: string[],
    packageName: string,
    actor = 'admin@hotel.local'
  ): { clearedCount: number; reclaimedMb: number } {
    if (isForceLogoutExcludedPackage(packageName)) {
      return { clearedCount: 0, reclaimedMb: 0 };
    }
    let clearedCount = 0;
    let reclaimedMb = 0;
    for (const id of deviceIds) {
      const dev = this.devices.find((d) => d.id === id);
      if (!dev) continue;
      const app = dev.installedApps.find((a) => a.packageName === packageName);
      if (!app) continue;

      const freed = app.dataSizeMb ?? 48;
      app.dataSizeMb = 0;
      app.hasUserAccountData = false;
      reclaimedMb += freed;
      clearedCount++;

      if (dev.connectionMode === 'real') {
        this.queueCommandForRealDevice(dev.id, 'clear_app_data', { packageName });
      }

      dev.memoryStorage.storageUsedGb = Number(
        Math.max(2.5, dev.memoryStorage.storageUsedGb - freed / 1024).toFixed(1)
      );
      dev.memoryStorage.storagePercent = Math.round(
        (dev.memoryStorage.storageUsedGb / Math.max(1, dev.memoryStorage.storageTotalGb)) * 100
      );
      this.recomputeDeviceStatus(dev);

      this.appendLog(
        'apps',
        'info',
        dev.id,
        dev.name,
        actor,
        'App Data Cleared (Force Logout)',
        `Cleared user data & forced account logout for ${app.name} (${packageName}) · freed ${freed} MB`
      );
    }

    if (clearedCount > 0) {
      this.saveToDisk();
      this.emit('snapshot', this.getSnapshot());
    }
    return { clearedCount, reclaimedMb };
  }

  checkoutResetDevices(
    deviceIds: string[],
    actor = 'admin@hotel.local'
  ): { devicesReset: number; appsCleared: number; reclaimedMb: number } {
    let devicesReset = 0;
    let appsCleared = 0;
    let reclaimedMb = 0;

    for (const id of deviceIds) {
      const dev = this.devices.find((d) => d.id === id);
      if (!dev) continue;
      devicesReset++;

      const clearedPackages: string[] = [];
      for (const app of dev.installedApps) {
        if (isForceLogoutExcludedPackage(app.packageName)) continue;
        if (app.category === 'media' || app.category === 'unauthorized' || app.hasUserAccountData) {
          const freed = app.dataSizeMb ?? 32;
          app.dataSizeMb = 0;
          app.hasUserAccountData = false;
          reclaimedMb += freed;
          appsCleared++;
          clearedPackages.push(app.packageName);
        }
      }

      dev.lockPolicy.settingsLocked = true;
      dev.lockPolicy.blockSystemSettings = false;
      dev.lockPolicy.blockPlayStore = true;
      dev.lockPolicy.blockWifiChange = false;
      dev.lockPolicy.blockAppInstall = false;
      dev.lockPolicy.blockUsbDebug = false;
      dev.lockPolicy.blockVolumeAndInput = false;
      dev.lockPolicy.updatedAt = new Date().toISOString();

      if (dev.connectionMode === 'real') {
        this.queueCommandForRealDevice(dev.id, 'checkout_reset', {
          packages: clearedPackages,
          lockPolicy: dev.lockPolicy,
        });
      }

      dev.memoryStorage.storageUsedGb = Number(
        Math.max(2.5, dev.memoryStorage.storageUsedGb - reclaimedMb / 1024 / Math.max(1, devicesReset)).toFixed(1)
      );
      dev.memoryStorage.storagePercent = Math.round(
        (dev.memoryStorage.storageUsedGb / Math.max(1, dev.memoryStorage.storageTotalGb)) * 100
      );
      this.recomputeDeviceStatus(dev);

      this.appendLog(
        'security',
        'info',
        dev.id,
        dev.name,
        actor,
        'Bulk Clear App Data (Force Logout)',
        `Cleared ${clearedPackages.length} app accounts (pm clear, YouTube & Spotify excluded) & enforced Settings + Play Store lock`
      );
    }

    if (devicesReset > 0) {
      this.saveToDisk();
      this.emit('snapshot', this.getSnapshot());
    }
    return { devicesReset, appsCleared, reclaimedMb };
  }

  performDeviceAction(
    deviceIds: string[],
    action: 'reboot' | 'clear_cache' | 'refresh_dashboard' | 'simulate_fault' | 'restore_online',
    actor = 'admin@hotel.local'
  ): TVDevice[] {
    const updated: TVDevice[] = [];
    for (const id of deviceIds) {
      const dev = this.devices.find((d) => d.id === id);
      if (!dev) continue;

      if (dev.connectionMode === 'real' && (action === 'reboot' || action === 'clear_cache' || action === 'refresh_dashboard')) {
        this.queueCommandForRealDevice(dev.id, action, {});
      }

      if (action === 'clear_cache') {
        const freedMb = dev.memoryStorage.cacheMb;
        dev.memoryStorage.cacheMb = 42;
        dev.memoryStorage.ramUsedMb = Math.max(Math.round(dev.memoryStorage.ramTotalMb * 0.35), dev.memoryStorage.ramUsedMb - 420);
        dev.memoryStorage.ramPercent = Math.round((dev.memoryStorage.ramUsedMb / Math.max(1, dev.memoryStorage.ramTotalMb)) * 100);
        dev.memoryStorage.storageUsedGb = Number(Math.max(2.5, dev.memoryStorage.storageUsedGb - freedMb / 1024).toFixed(1));
        dev.memoryStorage.storagePercent = Math.round((dev.memoryStorage.storageUsedGb / Math.max(1, dev.memoryStorage.storageTotalGb)) * 100);
        this.recomputeDeviceStatus(dev);
        this.appendLog('system', 'info', dev.id, dev.name, actor, 'Cache & Memory Cleared', `Freed ${freedMb} MB cache; RAM now ${dev.memoryStorage.ramPercent}%`);
      } else if (action === 'reboot') {
        if (dev.connectionMode === 'simulated') {
          dev.network.connected = true;
          if (dev.network.interfaceType === 'Disconnected') {
            const grp = this.groups.find((g) => g.id === dev.groupId);
            dev.network.interfaceType = 'Wi-Fi 5 (2.4 GHz)';
            dev.network.ssid = grp?.defaultSsid ?? 'Smart';
            dev.network.rssiDbm = -51;
            dev.network.signalPercent = signalFromRssi(-51);
            dev.network.linkSpeedMbps = 300;
            dev.network.latencyMs = 11;
            dev.network.packetLossPercent = 0;
          }
          dev.memoryStorage.ramUsedMb = Math.round(dev.memoryStorage.ramTotalMb * 0.42);
          dev.memoryStorage.ramPercent = 42;
          dev.uptimeHours = 0;
          dev.lastHeartbeat = new Date().toISOString();
          this.recomputeDeviceStatus(dev);
        }
        this.appendLog('system', 'info', dev.id, dev.name, actor, 'Remote Reboot Executed', `${dev.id} reboot command sent`);
      } else if (action === 'refresh_dashboard') {
        dev.activeDashboard.lastSyncedAt = new Date().toISOString();
        this.appendLog('schedule', 'info', dev.id, dev.name, actor, 'Dashboard Reloaded', `Forced refresh of "${dev.activeDashboard.title}"`);
      } else if (action === 'simulate_fault') {
        dev.network.connected = false;
        dev.network.interfaceType = 'Disconnected';
        dev.network.rssiDbm = -99;
        dev.network.signalPercent = 0;
        dev.network.linkSpeedMbps = 0;
        dev.status = 'offline';
        dev.statusReason = 'Simulated network drop / power loss';
        this.appendLog('system', 'info', dev.id, dev.name, 'Fault Monitor', 'Simulated Offline', `${dev.id} disimulasikan offline (tanpa notifikasi)`);
      } else if (action === 'restore_online') {
        const grp = this.groups.find((g) => g.id === dev.groupId);
        dev.network.connected = true;
        dev.network.interfaceType = 'Wi-Fi 5 (2.4 GHz)';
        dev.network.ssid = grp?.defaultSsid ?? 'Smart';
        dev.network.rssiDbm = -48;
        dev.network.signalPercent = signalFromRssi(-48);
        dev.network.linkSpeedMbps = 300;
        dev.network.latencyMs = 9;
        dev.network.packetLossPercent = 0;
        dev.lastHeartbeat = new Date().toISOString();
        this.recomputeDeviceStatus(dev);
        for (const alt of this.alerts) {
          if (alt.deviceId === dev.id) alt.acknowledged = true;
        }
        this.appendLog('network', 'info', dev.id, dev.name, actor, 'Connection Restored', `${dev.id} back online on ${dev.network.ssid}`);
      }
      updated.push(dev);
    }
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return updated;
  }

  updateDeviceDetails(
    deviceId: string,
    updates: {
      newId?: string;
      name?: string;
      location?: string;
      floor?: string;
      groupId?: string;
      model?: string;
      ipAddress?: string;
      adbTarget?: string;
    },
    actor = 'admin@hotel.local'
  ): TVDevice | null {
    const dev = this.devices.find((d) => d.id === deviceId);
    if (!dev) return null;

    const oldId = dev.id;
    const nextId = typeof updates.newId === 'string' ? updates.newId.trim().toUpperCase() : '';
    if (nextId && nextId !== oldId) {
      if (this.devices.some((d) => d.id.toUpperCase() === nextId && d.id !== oldId)) {
        throw new Error(`ID TV "${nextId}" sudah digunakan oleh perangkat lain`);
      }
      const queued = this.commandQueue.get(oldId);
      if (queued) {
        this.commandQueue.set(nextId, queued);
        this.commandQueue.delete(oldId);
      }
      for (const alt of this.alerts) {
        if (alt.deviceId === oldId) {
          alt.deviceId = nextId;
        }
      }
      dev.id = nextId;
    }

    if (typeof updates.name === 'string' && updates.name.trim()) {
      dev.name = updates.name.trim();
    }
    if (typeof updates.location === 'string' && updates.location.trim()) {
      dev.location = updates.location.trim();
    }
    if (typeof updates.floor === 'string' && updates.floor.trim()) {
      dev.floor = updates.floor.trim();
    }
    if (typeof updates.model === 'string' && updates.model.trim()) {
      dev.model = updates.model.trim();
    }
    if (typeof updates.ipAddress === 'string' && updates.ipAddress.trim()) {
      dev.network.ipAddress = updates.ipAddress.trim();
      if (!updates.adbTarget) {
        dev.adbTarget = `${updates.ipAddress.trim()}:5555`;
      }
    }
    if (typeof updates.adbTarget === 'string') {
      dev.adbTarget = updates.adbTarget.trim() || undefined;
    }
    if (typeof updates.groupId === 'string' && updates.groupId !== dev.groupId) {
      const grp = this.groups.find((g) => g.id === updates.groupId);
      if (grp) {
        const meta = getGroupDashboardMeta(grp.id);
        dev.groupId = grp.id;
        dev.activeDashboard.title = grp.defaultDashboardTitle;
        dev.activeDashboard.sourceApiName = meta.sourceApiName;
      }
    }

    this.sortDevicesById();
    this.appendLog(
      'system',
      'info',
      dev.id,
      dev.name,
      actor,
      'TV Room & Info Updated',
      `Updated ${oldId !== dev.id ? `${oldId} -> ${dev.id}` : dev.id} (${dev.name} · ${dev.location} · IP ${dev.network.ipAddress})`
    );
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return dev;
  }

  assignGroup(deviceIds: string[], targetGroupId: string, actor = 'admin@hotel.local'): void {
    const grp = this.groups.find((g) => g.id === targetGroupId);
    if (!grp) return;
    const meta = getGroupDashboardMeta(grp.id);
    for (const id of deviceIds) {
      const dev = this.devices.find((d) => d.id === id);
      if (!dev) continue;
      dev.groupId = grp.id;
      dev.activeDashboard.title = grp.defaultDashboardTitle;
      dev.activeDashboard.sourceApiName = meta.sourceApiName;
      if (dev.connectionMode === 'real') {
        this.queueCommandForRealDevice(dev.id, 'push_dashboard', { ...dev.activeDashboard });
      }
      if (grp.enforceSettingsLock) {
        dev.lockPolicy.settingsLocked = true;
        dev.lockPolicy.blockSystemSettings = false;
        dev.lockPolicy.blockPlayStore = true;
        dev.lockPolicy.blockWifiChange = false;
        dev.lockPolicy.blockAppInstall = false;
        dev.lockPolicy.blockUsbDebug = false;
        dev.lockPolicy.blockVolumeAndInput = false;
        dev.lockPolicy.updatedAt = new Date().toISOString();
      }
    }
    this.appendLog('schedule', 'info', deviceIds.length === 1 ? deviceIds[0] : null, `${deviceIds.length} unit(s)`, actor, 'Screen Group Reassigned', `Moved ${deviceIds.length} device(s) to ${grp.name}`);
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
  }

  createGroup(input: Omit<ScreenGroup, 'id' | 'createdAt'>, actor = 'admin@hotel.local'): ScreenGroup {
    const cleanName = String(input.name || '').trim().slice(0, 80);
    if (!cleanName) {
      throw new Error('Nama daerah / group wajib diisi.');
    }
    const grp: ScreenGroup = {
      ...input,
      name: cleanName,
      floorZone: String(input.floorZone || '').trim().slice(0, 80) || cleanName,
      description: String(input.description || '').trim().slice(0, 240),
      defaultSsid: String(input.defaultSsid || 'Smart').trim().slice(0, 64) || 'Smart',
      defaultDashboardTitle:
        String(input.defaultDashboardTitle || 'Guest Room Info & Kiosk TV').trim().slice(0, 120) ||
        'Guest Room Info & Kiosk TV',
      enforceSettingsLock: Boolean(input.enforceSettingsLock),
      id: `grp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      createdAt: new Date().toISOString(),
    };
    this.groups.push(grp);
    this.appendLog('schedule', 'info', null, grp.name, actor, 'Screen Group Created', `Created group "${grp.name}" (${grp.floorZone})`);
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return grp;
  }

  updateGroup(
    groupId: string,
    payload: Partial<Omit<ScreenGroup, 'id' | 'createdAt'>>,
    actor = 'admin@hotel.local'
  ): ScreenGroup | null {
    const grp = this.groups.find((g) => g.id === groupId);
    if (!grp) return null;
    if (payload.name !== undefined) {
      const cleanName = String(payload.name).trim().slice(0, 80);
      if (!cleanName) throw new Error('Nama daerah / group tidak boleh kosong.');
      grp.name = cleanName;
    }
    if (payload.floorZone !== undefined) {
      grp.floorZone = String(payload.floorZone).trim().slice(0, 80) || grp.name;
    }
    if (payload.description !== undefined) {
      grp.description = String(payload.description).trim().slice(0, 240);
    }
    if (payload.defaultSsid !== undefined) {
      grp.defaultSsid = String(payload.defaultSsid).trim().slice(0, 64) || 'Smart';
    }
    if (payload.defaultDashboardTitle !== undefined) {
      grp.defaultDashboardTitle =
        String(payload.defaultDashboardTitle).trim().slice(0, 120) || grp.defaultDashboardTitle;
    }
    if (typeof payload.enforceSettingsLock === 'boolean') {
      grp.enforceSettingsLock = payload.enforceSettingsLock;
    }
    this.appendLog('schedule', 'info', null, grp.name, actor, 'Screen Group Updated', `Updated group "${grp.name}" (${grp.floorZone})`);
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return grp;
  }

  deleteGroup(
    groupId: string,
    actor = 'admin@hotel.local'
  ): { deleted: boolean; reassignedCount: number; fallbackGroupId: string } {
    if (this.groups.length <= 1) {
      throw new Error('Minimal harus tersisa 1 group / daerah.');
    }
    const idx = this.groups.findIndex((g) => g.id === groupId);
    if (idx === -1) {
      return { deleted: false, reassignedCount: 0, fallbackGroupId: '' };
    }
    const [removed] = this.groups.splice(idx, 1);
    const fallback = this.groups[0];
    let reassignedCount = 0;
    for (const dev of this.devices) {
      if (dev.groupId === removed.id) {
        dev.groupId = fallback.id;
        reassignedCount += 1;
      }
    }
    this.appendLog(
      'schedule',
      'info',
      null,
      removed.name,
      actor,
      'Screen Group Deleted',
      reassignedCount > 0
        ? `Deleted group "${removed.name}" and reassigned ${reassignedCount} TV(s) to "${fallback.name}"`
        : `Deleted empty group "${removed.name}"`
    );
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return { deleted: true, reassignedCount, fallbackGroupId: fallback.id };
  }

  applyGroupPolicy(
    groupId: string,
    payload: { enforceSettingsLock?: boolean; ssid?: string; band?: '5 GHz' | '2.4 GHz'; passphrase?: string; dashboardTitle?: string },
    actor = 'admin@hotel.local'
  ): void {
    const grp = this.groups.find((g) => g.id === groupId);
    if (!grp) return;
    const members = this.devices.filter((d) => d.groupId === groupId).map((d) => d.id);
    if (typeof payload.enforceSettingsLock === 'boolean') {
      grp.enforceSettingsLock = payload.enforceSettingsLock;
      this.updateLockPolicy(
        members,
        {
          settingsLocked: payload.enforceSettingsLock,
          blockSystemSettings: false,
          blockPlayStore: payload.enforceSettingsLock,
          blockWifiChange: false,
          blockAppInstall: false,
          blockUsbDebug: false,
          blockVolumeAndInput: false,
        },
        actor
      );
    }
    if (payload.ssid) {
      grp.defaultSsid = payload.ssid;
      this.switchWifi(members, payload.ssid, 'WPA2-PSK', payload.band ?? '2.4 GHz', actor, payload.passphrase ?? 'brilliant');
    }
    if (payload.dashboardTitle) {
      grp.defaultDashboardTitle = payload.dashboardTitle;
      for (const id of members) {
        const dev = this.devices.find((d) => d.id === id);
        if (dev) {
          dev.activeDashboard.title = payload.dashboardTitle;
          dev.activeDashboard.lastSyncedAt = new Date().toISOString();
          if (dev.connectionMode === 'real') {
            this.queueCommandForRealDevice(dev.id, 'push_dashboard', { ...dev.activeDashboard });
          }
        }
      }
      this.appendLog('schedule', 'info', null, grp.name, actor, 'Group Dashboard Updated', `Applied "${payload.dashboardTitle}" to ${members.length} units`);
    }
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
  }

  createSchedule(input: Omit<ContentSchedule, 'id' | 'lastPushedAt'>, actor = 'admin@hotel.local'): ContentSchedule {
    const sch: ContentSchedule = {
      ...input,
      id: `sch-${Date.now()}`,
      lastPushedAt: new Date().toISOString(),
    };
    this.schedules.unshift(sch);
    if (sch.active) {
      this.pushSchedule(sch.id, actor);
    } else {
      this.saveToDisk();
      this.emit('snapshot', this.getSnapshot());
    }
    return sch;
  }

  toggleSchedule(scheduleId: string, actor = 'admin@hotel.local'): void {
    const sch = this.schedules.find((s) => s.id === scheduleId);
    if (!sch) return;
    sch.active = !sch.active;
    this.appendLog('schedule', 'info', null, sch.name, actor, sch.active ? 'Schedule Activated' : 'Schedule Paused', `${sch.name} (${sch.startTime}-${sch.endTime})`);
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
  }

  deleteSchedule(scheduleId: string, actor = 'admin@hotel.local'): void {
    const idx = this.schedules.findIndex((s) => s.id === scheduleId);
    if (idx === -1) return;
    const [removed] = this.schedules.splice(idx, 1);
    this.appendLog('schedule', 'info', null, removed.name, actor, 'Schedule Deleted', `Removed schedule "${removed.name}"`);
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
  }

  pushSchedule(scheduleId: string, actor = 'admin@hotel.local'): number {
    const sch = this.schedules.find((s) => s.id === scheduleId);
    if (!sch) return 0;
    const ds = this.integrations.find((i) => i.id === sch.dataSourceId);
    let count = 0;
    for (const dev of this.devices) {
      const matches =
        sch.targetType === 'group' ? sch.targetIds.includes(dev.groupId) : sch.targetIds.includes(dev.id);
      if (matches) {
        dev.activeScheduleId = sch.id;
        dev.activeDashboard.title = sch.dashboardTitle;
        dev.activeDashboard.refreshIntervalSec = sch.refreshIntervalSec;
        dev.activeDashboard.sourceApiName = ds?.name ?? dev.activeDashboard.sourceApiName;
        dev.activeDashboard.lastSyncedAt = new Date().toISOString();
        if (dev.connectionMode === 'real') {
          this.queueCommandForRealDevice(dev.id, 'push_dashboard', { ...dev.activeDashboard });
        }
        count++;
      }
    }
    sch.lastPushedAt = new Date().toISOString();
    this.appendLog('schedule', 'info', null, sch.name, actor, 'Content Schedule Pushed', `Pushed "${sch.dashboardTitle}" to ${count} Google TV unit(s)`);
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return count;
  }

  acknowledgeAlert(alertId: string): void {
    const alt = this.alerts.find((a) => a.id === alertId);
    if (!alt) return;
    alt.acknowledged = true;
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
  }

  acknowledgeAllAlerts(): void {
    for (const alt of this.alerts) {
      alt.acknowledged = true;
    }
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
  }

  createIntegration(input: Omit<ApiDataSource, 'id' | 'status' | 'lastSyncAt' | 'recordsSynced' | 'latestPayload'>, actor = 'admin@hotel.local'): ApiDataSource {
    const ds: ApiDataSource = {
      ...input,
      id: `api-${Date.now()}`,
      status: 'connected',
      lastSyncAt: new Date().toISOString(),
      recordsSynced: 120,
      latestPayload: {
        status: 'ok',
        metric: input.mappedMetricLabel,
        value: '98.4%',
        updatedAt: new Date().toISOString(),
      },
    };
    this.integrations.push(ds);
    this.appendLog('api', 'info', null, ds.name, actor, 'API Integration Added', `Connected ${ds.provider} (${ds.endpointUrl})`);
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return ds;
  }

  syncIntegration(integrationId: string, customPayload?: Record<string, string | number>, actor = 'API Sync Engine'): ApiDataSource | null {
    const ds = this.integrations.find((i) => i.id === integrationId);
    if (!ds) return null;

    ds.lastSyncAt = new Date().toISOString();
    ds.status = 'connected';
    ds.recordsSynced += Math.floor(80 + Math.random() * 140);

    if (customPayload && Object.keys(customPayload).length > 0) {
      ds.latestPayload = { ...ds.latestPayload, ...customPayload };
    }

    let syncedDevices = 0;
    const firstMetric = Object.values(ds.latestPayload)[0];
    for (const dev of this.devices) {
      if (dev.activeDashboard.sourceApiName === ds.name && dev.network.connected) {
        dev.activeDashboard.lastSyncedAt = ds.lastSyncAt;
        if (firstMetric !== undefined) {
          dev.activeDashboard.kpiPrimaryValue = String(firstMetric);
        }
        if (dev.connectionMode === 'real') {
          this.queueCommandForRealDevice(dev.id, 'push_dashboard', { ...dev.activeDashboard });
        }
        syncedDevices++;
      }
    }

    this.appendLog('api', 'info', null, ds.name, actor, 'API Data Synced to TVs', `${ds.name} updated ${syncedDevices} active displays`);
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return ds;
  }

  private recordSyncOutcome(
    status: 'ok' | 'error',
    message: string,
    spreadsheetName?: string
  ): void {
    this.sheetsSync = {
      ...this.sheetsSync,
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: status,
      lastSyncMessage: message.slice(0, 300),
      lastSyncedSpreadsheetName:
        spreadsheetName || this.sheetsSync.lastSyncedSpreadsheetName,
    };
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
  }

  private buildSheetsSyncPayload(): Record<string, unknown> {
    const alerts = this.alerts.slice(0, 300);
    const logs = this.logs.slice(0, 400);
    return {
      app: 'TV',
      devices: this.devices,
      groups: this.groups,
      schedules: this.schedules,
      alerts,
      logs,
      integrations: this.integrations,
      meta: {
        id: 'tv-meta-active',
        updatedAt: new Date().toISOString(),
        totalDevices: this.devices.length,
        totalGroups: this.groups.length,
        totalAlerts: alerts.length,
        totalLogs: logs.length,
      },
    };
  }

  updateSheetsSyncConfig(input: {
    enabled?: boolean;
    scriptUrl?: string;
    scriptSecret?: string;
    clearSecret?: boolean;
  }): SheetsSyncPublicConfig {
    let nextUrl = this.sheetsSync.scriptUrl;
    if (typeof input.scriptUrl === 'string') {
      const trimmed = input.scriptUrl.trim();
      if (trimmed) {
        validateGoogleAppsScriptUrl(trimmed);
      }
      nextUrl = trimmed;
    }

    let nextSecret = this.sheetsSync.scriptSecret;
    if (input.clearSecret) {
      nextSecret = '';
    } else if (typeof input.scriptSecret === 'string' && input.scriptSecret.trim()) {
      nextSecret = input.scriptSecret.trim().slice(0, 200);
    }

    const nextEnabled =
      typeof input.enabled === 'boolean'
        ? input.enabled && Boolean(nextUrl)
        : this.sheetsSync.enabled && Boolean(nextUrl);

    this.sheetsSync = {
      ...this.sheetsSync,
      enabled: nextEnabled,
      scriptUrl: nextUrl,
      scriptSecret: nextSecret,
    };
    this.saveToDisk();
    this.emit('snapshot', this.getSnapshot());
    return toPublicSheetsSync(this.sheetsSync);
  }

  async testGoogleSheetsConnection(override?: {
    scriptUrl?: string;
    scriptSecret?: string;
  }): Promise<{ message: string; spreadsheetName?: string }> {
    const targetUrl = (override?.scriptUrl ?? this.sheetsSync.scriptUrl).trim();
    const targetSecret =
      typeof override?.scriptSecret === 'string' && override.scriptSecret.trim()
        ? override.scriptSecret.trim()
        : this.sheetsSync.scriptSecret;
    validateGoogleAppsScriptUrl(targetUrl);

    try {
      const res = await callGoogleAppsScript({
        scriptUrl: targetUrl,
        scriptSecret: targetSecret,
        action: 'ping',
        timeoutMs: 15000,
      });
      const name = res.spreadsheetName || 'Spreadsheet TV';
      const message = `Koneksi berhasil ke "${name}".`;
      this.recordSyncOutcome('ok', message, res.spreadsheetName);
      return { message, spreadsheetName: res.spreadsheetName };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Gagal terhubung ke Google Apps Script TV.';
      this.recordSyncOutcome('error', message);
      throw new Error(message);
    }
  }

  async syncToGoogleSheetsNow(): Promise<{
    message: string;
    spreadsheetName?: string;
  }> {
    const targetUrl = this.sheetsSync.scriptUrl.trim();
    validateGoogleAppsScriptUrl(targetUrl);
    try {
      const res = await callGoogleAppsScript({
        scriptUrl: targetUrl,
        scriptSecret: this.sheetsSync.scriptSecret,
        action: 'sync_all',
        payload: this.buildSheetsSyncPayload(),
        timeoutMs: 30000,
      });
      const name = res.spreadsheetName || 'Spreadsheet TV';
      const message = `Sinkronisasi berhasil (${this.devices.length} TV, ${this.groups.length} grup) ke "${name}".`;
      this.recordSyncOutcome('ok', message, res.spreadsheetName);
      return { message, spreadsheetName: res.spreadsheetName };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Gagal menyinkronkan data TV ke Google Spreadsheet.';
      this.recordSyncOutcome('error', message);
      throw new Error(message);
    }
  }

  async autoSyncToGoogleSheetsIfEnabled(): Promise<void> {
    if (!this.sheetsSync.enabled || !this.sheetsSync.scriptUrl.trim()) return;
    const now = Date.now();
    if (this.isAutoSyncing || now - this.lastAutoSyncAttemptMs < 15_000) return;
    this.isAutoSyncing = true;
    this.lastAutoSyncAttemptMs = now;
    try {
      const res = await callGoogleAppsScript({
        scriptUrl: this.sheetsSync.scriptUrl.trim(),
        scriptSecret: this.sheetsSync.scriptSecret,
        action: 'sync_all',
        payload: this.buildSheetsSyncPayload(),
        timeoutMs: 25000,
      });
      const name = res.spreadsheetName || 'Spreadsheet TV';
      this.recordSyncOutcome(
        'ok',
        `Auto-sync berhasil (${this.devices.length} TV) ke "${name}".`,
        res.spreadsheetName
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Auto-sync ke Google Spreadsheet TV gagal.';
      this.recordSyncOutcome('error', message);
    } finally {
      this.isAutoSyncing = false;
    }
  }

  async pullFromGoogleSheets(): Promise<{
    message: string;
    spreadsheetName?: string;
  }> {
    const targetUrl = this.sheetsSync.scriptUrl.trim();
    validateGoogleAppsScriptUrl(targetUrl);
    try {
      const res = await callGoogleAppsScript({
        scriptUrl: targetUrl,
        scriptSecret: this.sheetsSync.scriptSecret,
        action: 'fetch_all',
        timeoutMs: 30000,
      });
      const payload = (res.payload ?? {}) as Record<string, unknown>;
      const isObjWithId = (v: unknown): v is Record<string, unknown> =>
        Boolean(v && typeof v === 'object' && typeof (v as { id?: unknown }).id === 'string');

      if (Array.isArray(payload.groups)) {
        const validGroups = payload.groups.filter(isObjWithId) as unknown as ScreenGroup[];
        if (validGroups.length > 0) {
          this.groups = validGroups;
        }
      }

      if (Array.isArray(payload.devices)) {
        const validDevices = payload.devices.filter(isObjWithId) as unknown as TVDevice[];
        this.devices = validDevices.map((d) => ({
          ...d,
          installedApps: (d.installedApps ?? []).map((app) =>
            isForceLogoutExcludedPackage(app.packageName)
              ? { ...app, hasUserAccountData: false }
              : app
          ),
          lockPolicy: {
            ...d.lockPolicy,
            settingsLocked: d.lockPolicy?.blockPlayStore ?? d.lockPolicy?.settingsLocked ?? true,
            blockPlayStore: d.lockPolicy?.blockPlayStore ?? d.lockPolicy?.settingsLocked ?? true,
            blockSystemSettings: false,
            blockWifiChange: false,
            blockAppInstall: false,
            blockUsbDebug: false,
            blockVolumeAndInput: false,
          },
        }));
      }

      if (Array.isArray(payload.schedules)) {
        this.schedules = payload.schedules.filter(isObjWithId) as unknown as ContentSchedule[];
      }
      if (Array.isArray(payload.alerts)) {
        this.alerts = (
          payload.alerts.filter(isObjWithId) as unknown as AlertNotification[]
        ).filter((a) => a.id.startsWith(TV_OFFLINE_7D_ALERT_PREFIX));
      }
      if (Array.isArray(payload.logs)) {
        this.logs = payload.logs.filter(isObjWithId) as unknown as ActivityLogEntry[];
      }
      if (Array.isArray(payload.integrations)) {
        const validIntegrations = payload.integrations.filter(isObjWithId) as unknown as ApiDataSource[];
        if (validIntegrations.length > 0) {
          this.integrations = validIntegrations;
        }
      }

      const name = res.spreadsheetName || 'Spreadsheet TV';
      const message = `Berhasil memulihkan ${this.devices.length} TV, ${this.groups.length} grup dari "${name}".`;
      this.recordSyncOutcome('ok', message, res.spreadsheetName);
      return { message, spreadsheetName: res.spreadsheetName };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Gagal memulihkan data TV dari Google Spreadsheet.';
      this.recordSyncOutcome('error', message);
      throw new Error(message);
    }
  }
}

export const fleetStore = IS_CLOUDFLARE_RUNTIME
  ? (undefined as unknown as FleetStore)
  : new FleetStore();
