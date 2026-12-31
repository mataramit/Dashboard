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
