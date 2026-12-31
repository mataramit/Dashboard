import { authFetch } from './authClient';
import type {
  FoWaGatewayConfig,
  FoWaGatewayUpdateInput,
  WaGatewayProvider,
} from './foClient';

export interface LocalWaBotHealth {
  ok: boolean;
  reachable: boolean;
  localBot: boolean;
  localOnly?: boolean;
  port?: number;
  connected?: boolean;
  phone?: string | null;
  qrPending?: boolean;
  message?: string;
  baileysVersion?: string | null;
  waVersion?: string | null;
  nodeVersion?: string | null;
  lastError?: string | null;
}

export async function fetchItWaGatewayConfig(): Promise<FoWaGatewayConfig> {
  const res = await authFetch('/api/it/wa-gateway/config');
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memuat konfigurasi Gateway WhatsApp.');
  }
  return data.config as FoWaGatewayConfig;
}

export async function saveItWaGatewayConfig(
  payload: FoWaGatewayUpdateInput
): Promise<FoWaGatewayConfig> {
  const res = await authFetch('/api/it/wa-gateway/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      data.error || 'Gagal menyimpan konfigurasi Gateway WhatsApp.'
    );
  }
  return data.config as FoWaGatewayConfig;
}

export async function testItWaGateway(payload: {
  phone: string;
  provider?: WaGatewayProvider;
  apiUrl?: string;
  apiToken?: string;
  phoneNumberId?: string;
}): Promise<{
  ok: boolean;
  provider: WaGatewayProvider;
  targetPhone: string;
  message: string;
}> {
  const res = await authFetch('/api/it/wa-gateway/test', {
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

export async function fetchLocalWaBotHealth(): Promise<LocalWaBotHealth> {
  const res = await authFetch('/api/it/wa-gateway/health');
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal mengecek status Bot WA lokal.');
  }
  return data as LocalWaBotHealth;
}

export async function resetLocalWaBotAuth(): Promise<{
  ok: boolean;
  message: string;
}> {
  const res = await authFetch('/api/it/wa-gateway/reset-auth', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal mereset sesi Bot WA lokal.');
  }
  return data as { ok: boolean; message: string };
}

export type WaNotificationCategory =
  | 'hk_pa'
  | 'hk_room'
  | 'hr_permit_hr'
  | 'hr_permit_security'
  | 'kitchen_expiry'
  | 'gstore_notice';

export interface WaNotificationRules {
  recipients: Record<WaNotificationCategory, string[]>;
  kitchenExpiryDays: number[];
  updatedAt?: string;
}

export interface WaSelectableUser {
  key: string;
  name: string;
  department: string;
  whatsappNumber: string;
  hasWhatsapp: boolean;
}

export async function fetchWaNotificationRules(): Promise<{
  rules: WaNotificationRules;
  users: WaSelectableUser[];
}> {
  const res = await authFetch('/api/it/wa-gateway/notification-rules');
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memuat aturan notifikasi WhatsApp.');
  }
  return {
    rules: data.rules as WaNotificationRules,
    users: (Array.isArray(data.users) ? data.users : []) as WaSelectableUser[],
  };
}

export async function saveWaNotificationRules(payload: {
  recipients: Record<WaNotificationCategory, string[]>;
  kitchenExpiryDays: number[];
}): Promise<WaNotificationRules> {
  const res = await authFetch('/api/it/wa-gateway/notification-rules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyimpan aturan notifikasi WhatsApp.');
  }
  return data.rules as WaNotificationRules;
}
