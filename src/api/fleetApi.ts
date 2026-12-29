import { authFetch } from '../services/authClient';
import type {
  ApiDataSource,
  ContentSchedule,
  FleetSheetsSyncConfig,
  FleetSnapshot,
  KioskLockPolicy,
  PendingAgentCommand,
  ScreenGroup,
  TVDevice,
} from '../types/fleet';

export class FleetHttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'FleetHttpError';
    this.status = status;
  }
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await authFetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new FleetHttpError(err.error || `Request failed (${res.status})`, res.status);
  }
  return res.json() as Promise<T>;
}

async function publicRequestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new FleetHttpError(err.error || `Request failed (${res.status})`, res.status);
  }
  return res.json() as Promise<T>;
}

export const fleetApi = {
  getFleet: () => requestJson<FleetSnapshot>('/api/fleet'),

  enrollRealTv: (payload: {
    id?: string;
    name: string;
    location: string;
    floor: string;
    groupId: string;
    model: string;
    adbTarget?: string;
  }) =>
    requestJson<{ ok: boolean; device: TVDevice }>('/api/devices/enroll', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  clearDemoDevices: () =>
    requestJson<{ ok: boolean; removed: number }>('/api/devices/clear-demo', {
      method: 'POST',
    }),

  seedDemoDevices: () =>
    requestJson<{ ok: boolean; added: number }>('/api/devices/seed-demo', {
      method: 'POST',
    }),

  pairAgent: (payload: {
    pairingCode: string;
    agentVersion?: string;
    model?: string;
    osVersion?: string;
    ramTotalMb?: number;
    ramUsedMb?: number;
  }) =>
    publicRequestJson<{ ok: boolean; device: TVDevice }>('/api/agent/pair', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  sendHeartbeat: (payload: {
    deviceId: string;
    ramTotalMb?: number;
    ramUsedMb?: number;
    latencyMs?: number;
    linkSpeedMbps?: number;
  }) =>
    publicRequestJson<{ ok: boolean; device: TVDevice; commands: PendingAgentCommand[] }>(
      '/api/agent/heartbeat',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  ackCommand: (deviceId: string, commandId: string, resultMessage: string) =>
    publicRequestJson<{ ok: boolean }>('/api/agent/ack', {
      method: 'POST',
      body: JSON.stringify({ deviceId, commandId, resultMessage }),
    }),

  testAdbConnect: (ipAddress: string) =>
    requestJson<{ adbAvailable?: boolean; output?: string; error?: string }>('/api/adb/test', {
      method: 'POST',
      body: JSON.stringify({ ipAddress }),
    }),

  updateDevice: (
    deviceId: string,
    payload: {
      newId?: string;
      name?: string;
      location?: string;
      floor?: string;
      groupId?: string;
      model?: string;
      ipAddress?: string;
      adbTarget?: string;
    }
  ) =>
    requestJson<{ ok: boolean; device: TVDevice }>(
      `/api/devices/${encodeURIComponent(deviceId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  deleteDevice: (deviceId: string) =>
    requestJson<{ ok: boolean; deletedId: string }>(
      `/api/devices/${encodeURIComponent(deviceId)}`,
      { method: 'DELETE' }
    ),

  bulkDeleteDevices: (deviceIds: string[]) =>
    requestJson<{ ok: boolean; deletedCount: number }>('/api/fleet/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ deviceIds }),
    }),

  switchWifi: (
    deviceId: string,
    payload: {
      ssid: string;
      security: TVDevice['network']['security'];
      band: '5 GHz' | '2.4 GHz';
      passphrase?: string;
    }
  ) =>
    requestJson<{ ok: boolean; device: TVDevice }>(
      `/api/devices/${encodeURIComponent(deviceId)}/wifi`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  bulkSwitchWifi: (
    deviceIds: string[],
    payload: {
      ssid: string;
      security: TVDevice['network']['security'];
      band: '5 GHz' | '2.4 GHz';
      passphrase?: string;
    }
  ) =>
    requestJson<{ ok: boolean; updatedCount: number }>('/api/fleet/bulk-wifi', {
      method: 'POST',
      body: JSON.stringify({ deviceIds, ...payload }),
    }),

  updateLockPolicy: (deviceId: string, policy: Partial<KioskLockPolicy>) =>
    requestJson<{ ok: boolean; device: TVDevice }>(
      `/api/devices/${encodeURIComponent(deviceId)}/lock`,
      {
        method: 'POST',
        body: JSON.stringify(policy),
      }
    ),

  bulkLockPolicy: (deviceIds: string[], policy: Partial<KioskLockPolicy>) =>
    requestJson<{ ok: boolean; updatedCount: number }>('/api/fleet/bulk-lock', {
      method: 'POST',
      body: JSON.stringify({ deviceIds, policy }),
    }),

  uninstallApp: (deviceId: string, packageName: string) =>
    requestJson<{ ok: boolean; removedCount: number; reclaimedMb: number }>(
      `/api/devices/${encodeURIComponent(deviceId)}/apps/${encodeURIComponent(packageName)}`,
      { method: 'DELETE' }
    ),

  bulkUninstallApp: (deviceIds: string[], packageName: string) =>
    requestJson<{ ok: boolean; removedCount: number; reclaimedMb: number }>(
      '/api/fleet/bulk-uninstall',
      {
        method: 'POST',
        body: JSON.stringify({ deviceIds, packageName }),
      }
    ),

  clearAppData: (deviceId: string, packageName: string) =>
    requestJson<{ ok: boolean; clearedCount: number; reclaimedMb: number }>(
      `/api/devices/${encodeURIComponent(deviceId)}/apps/${encodeURIComponent(packageName)}/clear-data`,
      { method: 'POST' }
    ),

  bulkClearAppData: (deviceIds: string[], packageName: string) =>
    requestJson<{ ok: boolean; clearedCount: number; reclaimedMb: number }>(
      '/api/fleet/bulk-clear-data',
      {
        method: 'POST',
        body: JSON.stringify({ deviceIds, packageName }),
      }
    ),

  checkoutReset: (deviceId: string) =>
    requestJson<{ ok: boolean; devicesReset: number; appsCleared: number; reclaimedMb: number }>(
      `/api/devices/${encodeURIComponent(deviceId)}/checkout-reset`,
      { method: 'POST' }
    ),

  bulkCheckoutReset: (deviceIds: string[]) =>
    requestJson<{ ok: boolean; devicesReset: number; appsCleared: number; reclaimedMb: number }>(
      '/api/fleet/bulk-checkout-reset',
      {
        method: 'POST',
        body: JSON.stringify({ deviceIds }),
      }
    ),

  deviceAction: (
    deviceId: string,
    action: 'reboot' | 'clear_cache' | 'refresh_dashboard' | 'simulate_fault' | 'restore_online'
  ) =>
    requestJson<{ ok: boolean; device: TVDevice }>(
      `/api/devices/${encodeURIComponent(deviceId)}/action`,
      {
        method: 'POST',
        body: JSON.stringify({ action }),
      }
    ),

  bulkDeviceAction: (
    deviceIds: string[],
    action: 'reboot' | 'clear_cache' | 'refresh_dashboard' | 'simulate_fault' | 'restore_online'
  ) =>
    requestJson<{ ok: boolean; updatedCount: number }>('/api/fleet/bulk-action', {
      method: 'POST',
      body: JSON.stringify({ deviceIds, action }),
    }),

  assignGroup: (deviceIds: string[], groupId: string) =>
    requestJson<{ ok: boolean }>('/api/fleet/assign-group', {
      method: 'POST',
      body: JSON.stringify({ deviceIds, groupId }),
    }),

  createGroup: (payload: Omit<ScreenGroup, 'id' | 'createdAt'>) =>
    requestJson<{ ok: boolean; group: ScreenGroup }>('/api/groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateGroup: (
    groupId: string,
    payload: Partial<Omit<ScreenGroup, 'id' | 'createdAt'>>
  ) =>
    requestJson<{ ok: boolean; group: ScreenGroup }>(
      `/api/groups/${encodeURIComponent(groupId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  deleteGroup: (groupId: string) =>
    requestJson<{ ok: boolean; reassignedCount: number; fallbackGroupId: string }>(
      `/api/groups/${encodeURIComponent(groupId)}`,
      { method: 'DELETE' }
    ),

  applyGroupPolicy: (
    groupId: string,
    payload: {
      enforceSettingsLock?: boolean;
      ssid?: string;
      band?: '5 GHz' | '2.4 GHz';
      passphrase?: string;
      dashboardTitle?: string;
    }
  ) =>
    requestJson<{ ok: boolean }>(`/api/groups/${encodeURIComponent(groupId)}/policy`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createSchedule: (payload: Omit<ContentSchedule, 'id' | 'lastPushedAt'>) =>
    requestJson<{ ok: boolean; schedule: ContentSchedule }>('/api/schedules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleSchedule: (scheduleId: string) =>
    requestJson<{ ok: boolean }>(`/api/schedules/${encodeURIComponent(scheduleId)}/toggle`, {
      method: 'POST',
    }),

  pushSchedule: (scheduleId: string) =>
    requestJson<{ ok: boolean; pushedCount: number }>(
      `/api/schedules/${encodeURIComponent(scheduleId)}/push`,
      {
        method: 'POST',
      }
    ),

  deleteSchedule: (scheduleId: string) =>
    requestJson<{ ok: boolean }>(`/api/schedules/${encodeURIComponent(scheduleId)}`, {
      method: 'DELETE',
    }),

  acknowledgeAlert: (alertId: string) =>
    requestJson<{ ok: boolean }>(`/api/alerts/${encodeURIComponent(alertId)}/acknowledge`, {
      method: 'POST',
    }),

  acknowledgeAllAlerts: () =>
    requestJson<{ ok: boolean }>('/api/alerts/acknowledge-all', {
      method: 'POST',
    }),

  createIntegration: (
    payload: Omit<ApiDataSource, 'id' | 'status' | 'lastSyncAt' | 'recordsSynced' | 'latestPayload'>
  ) =>
    requestJson<{ ok: boolean; integration: ApiDataSource }>('/api/integrations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  syncIntegration: (integrationId: string, payload?: Record<string, string | number>) =>
    requestJson<{ ok: boolean; integration: ApiDataSource }>(
      `/api/integrations/${encodeURIComponent(integrationId)}/sync`,
      {
        method: 'POST',
        body: JSON.stringify({ payload }),
      }
    ),

  pushWebhookKpi: (integrationId: string, payload: Record<string, string | number>) =>
    requestJson<{ ok: boolean; message: string; latestPayload: Record<string, string | number> }>(
      '/api/webhook/kpi-push',
      {
        method: 'POST',
        body: JSON.stringify({ integrationId, payload }),
      }
    ),

  updateSheetsConfig: (payload: {
    enabled?: boolean;
    scriptUrl?: string;
    scriptSecret?: string;
    clearSecret?: boolean;
  }) =>
    requestJson<{ ok: boolean; sheetsSync: FleetSheetsSyncConfig; state: FleetSnapshot }>(
      '/api/fleet/sheets/config',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),

  testSheetsConnection: (payload?: { scriptUrl?: string; scriptSecret?: string }) =>
    requestJson<{ ok: boolean; message: string; spreadsheetName?: string; state: FleetSnapshot }>(
      '/api/fleet/sheets/test',
      {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
      }
    ),

  syncSheetsNow: () =>
    requestJson<{ ok: boolean; message: string; spreadsheetName?: string; state: FleetSnapshot }>(
      '/api/fleet/sheets/sync',
      {
        method: 'POST',
      }
    ),

  pullFromSheets: () =>
    requestJson<{ ok: boolean; message: string; spreadsheetName?: string; state: FleetSnapshot }>(
      '/api/fleet/sheets/pull',
      {
        method: 'POST',
      }
    ),
};
