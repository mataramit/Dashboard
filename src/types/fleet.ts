export type DeviceStatus = 'online' | 'warning' | 'offline';

export type SupportedLocale = 'id' | 'en' | 'ja' | 'es' | 'de';

export interface InstalledApp {
  packageName: string;
  name: string;
  version: string;
  sizeMb: number;
  dataSizeMb?: number;
  hasUserAccountData?: boolean;
  category: 'system' | 'signage' | 'productivity' | 'media' | 'unauthorized';
  removable: boolean;
  lastUsed: string;
}

export interface KioskLockPolicy {
  settingsLocked: boolean;
  blockSystemSettings: boolean;
  blockPlayStore: boolean;
  blockWifiChange: boolean;
  blockAppInstall: boolean;
  blockUsbDebug: boolean;
  blockVolumeAndInput: boolean;
  adminPin: string;
  updatedAt: string;
}

export interface NetworkTelemetry {
  connected: boolean;
  interfaceType: 'Wi-Fi 6 (5 GHz)' | 'Wi-Fi 5 (2.4 GHz)' | 'Ethernet' | 'Disconnected';
  ssid: string;
  security: 'WPA3-Enterprise' | 'WPA2-PSK' | 'WPA3-PSK' | '802.1X' | 'None';
  rssiDbm: number;
  signalPercent: number;
  linkSpeedMbps: number;
  latencyMs: number;
  packetLossPercent: number;
  ipAddress: string;
  macAddress: string;
  gateway: string;
  lastChecked: string;
}

export interface MemoryStorageTelemetry {
  ramTotalMb: number;
  ramUsedMb: number;
  ramPercent: number;
  storageTotalGb: number;
  storageUsedGb: number;
  storagePercent: number;
  cacheMb: number;
}

export interface DashboardPreviewMetrics {
  title: string;
  kpiPrimaryLabel: string;
  kpiPrimaryValue: string;
  kpiDelta: string;
  sourceApiName: string;
  lastSyncedAt: string;
  refreshIntervalSec: number;
}

export interface PendingAgentCommand {
  id: string;
  type:
    | 'reboot'
    | 'clear_cache'
    | 'clear_app_data'
    | 'checkout_reset'
    | 'refresh_dashboard'
    | 'switch_wifi'
    | 'uninstall_app'
    | 'lock_policy'
    | 'push_dashboard';
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface TVDevice {
  id: string;
  name: string;
  location: string;
  floor: string;
  groupId: string;
  model: string;
  osVersion: string;
  serialNumber: string;
  connectionMode: 'real' | 'simulated';
  pairingCode?: string;
  enrolledAt?: string;
  agentVersion?: string;
  adbTarget?: string;
  status: DeviceStatus;
  statusReason?: string;
  uptimeHours: number;
  temperatureC: number;
  activeScheduleId: string | null;
  activeDashboard: DashboardPreviewMetrics;
  memoryStorage: MemoryStorageTelemetry;
  network: NetworkTelemetry;
  lockPolicy: KioskLockPolicy;
  installedApps: InstalledApp[];
  lastHeartbeat: string;
}

export interface ScreenGroup {
  id: string;
  name: string;
  floorZone: string;
  description: string;
  defaultSsid: string;
  defaultDashboardTitle: string;
  enforceSettingsLock: boolean;
  createdAt: string;
}

export interface ContentSchedule {
  id: string;
  name: string;
  dashboardTitle: string;
  contentUrl: string;
  dataSourceId: string;
  targetType: 'group' | 'device';
  targetIds: string[];
  startTime: string;
  endTime: string;
  days: string[];
  refreshIntervalSec: number;
  priority: 'normal' | 'high' | 'override';
  active: boolean;
  lastPushedAt: string;
}

export type LogCategory = 'network' | 'apps' | 'security' | 'schedule' | 'system' | 'api';

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  category: LogCategory;
  severity: 'info' | 'warning' | 'critical';
  deviceId: string | null;
  deviceName: string | null;
  actor: string;
  action: string;
  details: string;
}

export interface AlertNotification {
  id: string;
  timestamp: string;
  deviceId: string;
  deviceName: string;
  groupName: string;
  type: 'offline' | 'weak_signal' | 'high_memory' | 'low_storage' | 'settings_unlocked' | 'unauthorized_app';
  severity: 'warning' | 'critical';
  message: string;
  acknowledged: boolean;
}

export interface ApiDataSource {
  id: string;
  name: string;
  provider: string;
  endpointUrl: string;
  method: 'GET' | 'WEBHOOK';
  authHeader: string;
  syncIntervalSec: number;
  status: 'connected' | 'syncing' | 'error';
  lastSyncAt: string;
  recordsSynced: number;
  mappedMetricLabel: string;
  latestPayload: Record<string, string | number>;
}

export interface FleetAnalytics {
  uptimeHistory24h: Array<{ hour: string; onlineCount: number; warningCount: number; offlineCount: number }>;
  groupScreenHours: Array<{ groupId: string; groupName: string; hoursToday: number; deviceCount: number }>;
  topApps: Array<{ packageName: string; name: string; installCount: number; category: InstalledApp['category']; totalMb: number }>;
  signalDistribution: { excellent: number; good: number; fair: number; weak: number; disconnected: number };
  ramDistribution: { optimal: number; moderate: number; high: number };
  storageDistribution: { optimal: number; moderate: number; critical: number };
}

export interface FleetSheetsSyncConfig {
  enabled: boolean;
  scriptUrl: string;
  secretConfigured: boolean;
  maskedSecret: string;
  lastSyncAt?: string;
  lastSyncStatus?: 'ok' | 'error';
  lastSyncMessage?: string;
  lastSyncedSpreadsheetName?: string;
}

export interface FleetSnapshot {
  devices: TVDevice[];
  groups: ScreenGroup[];
  schedules: ContentSchedule[];
  logs: ActivityLogEntry[];
  alerts: AlertNotification[];
  integrations: ApiDataSource[];
  analytics: FleetAnalytics;
  sheetsSync?: FleetSheetsSyncConfig | null;
  serverTime: string;
}
