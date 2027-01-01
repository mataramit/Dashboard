export type WaGatewayProvider = 'none' | 'fonnte' | 'webhook' | 'meta_cloud';

export interface FoWaGatewayStoredConfig {
  enabled: boolean;
  provider: WaGatewayProvider;
  apiUrl?: string;
  apiToken?: string;
  phoneNumberId?: string;
}

export interface FoWaGatewayPublicConfig {
  enabled: boolean;
  provider: WaGatewayProvider;
  apiUrl: string;
  phoneNumberId: string;
  tokenConfigured: boolean;
  maskedToken: string;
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

export interface WaDispatchAdminTarget {
  displayName: string;
  whatsappNumber: string;
}

export interface WaDispatchOfferPayload {
  id: string;
  roomNumber: string;
  guestName: string;
  detail: string;
  category: string;
  department: string;
  priority: string;
  createdByName: string;
  createdByDepartment: string;
}

export interface WaDispatchWorkOrderPayload {
  id: string;
  roomNumber?: string;
  title?: string;
  detail: string;
  category: string;
  department: string;
  priority: string;
  createdByName: string;
  createdByDepartment: string;
  createdByWhatsapp?: string;
}

export function maskWaToken(token?: string): string {
  const clean = (token || '').trim();
  if (!clean) return '';
  if (clean.length <= 4) return '••••';
  return `••••${clean.slice(-4)}`;
}

export function normalizeWaDigits(raw?: string): string {
  if (!raw) return '';
  let digits = raw.replace(/\D/g, '').slice(0, 20);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  return digits.slice(0, 18);
}

export function buildWaMeUrl(phoneDigits: string, message: string): string {
  const digits = normalizeWaDigits(phoneDigits);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function buildOfferHandleWaMessage(
  offer: WaDispatchOfferPayload,
  portalUrl?: string
): string {
  const guestTarget = [
    offer.roomNumber ? `Kamar ${offer.roomNumber}` : '',
    offer.guestName ? `Tamu ${offer.guestName}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const lines = [
    `*ASTON INN MATARAM - OFFER HANDLE BARU*`,
    `Departemen: *${offer.department}*`,
    `Prioritas: *${offer.priority}* · Kategori: ${offer.category}`,
    `Tamu / Kamar: ${guestTarget || '-'}`,
    `Detail Permintaan: ${offer.detail}`,
    `Diinput oleh: ${offer.createdByName} (${offer.createdByDepartment || '-'})`,
    `Mohon segera klik *Acknowledge* dan perbarui status (Proses / Done) di menu FO -> Offer Handle.`,
  ];

  if (portalUrl) {
    lines.push(`Buka Dashboard: ${portalUrl}`);
  }
  return lines.join('\n');
}

export function buildWorkOrderWaMessage(
  wo: WaDispatchWorkOrderPayload,
  portalUrl?: string
): string {
  const creatorWa = wo.createdByWhatsapp ? ` · WA +${wo.createdByWhatsapp}` : '';
  const lines = [
    `*ASTON INN MATARAM - WORK ORDER BARU*`,
    `Departemen Tujuan: *${wo.department}*`,
    `Prioritas: *${wo.priority}* · Kategori: ${wo.category}`,
  ];
  if (wo.roomNumber) {
    lines.push(`Kamar / Lokasi: ${wo.roomNumber}`);
  }
  if (wo.title) {
    lines.push(`Judul: ${wo.title}`);
  }
  lines.push(`Detail Pekerjaan: ${wo.detail}`);
  lines.push(
    `Pembuat Order: ${wo.createdByName} (${wo.createdByDepartment || '-'})${creatorWa}`
  );
  lines.push(
    `Mohon segera ditindaklanjuti dan perbarui status (Proses / Done) di menu *Work Order*.`
  );
  if (portalUrl) {
    lines.push(`Buka Dashboard: ${portalUrl}`);
  }
  return lines.join('\n');
}

function resolveEffectiveGateway(
  stored: FoWaGatewayStoredConfig | undefined,
  envFallback?: {
    fonnteToken?: string;
    webhookUrl?: string;
    webhookToken?: string;
  }
): {
  enabled: boolean;
  provider: WaGatewayProvider;
  apiUrl: string;
  apiToken: string;
  phoneNumberId: string;
} {
  if (stored?.enabled && stored.provider !== 'none') {
    const token = (stored.apiToken || '').trim();
    const apiUrl = (stored.apiUrl || '').trim();
    const phoneNumberId = (stored.phoneNumberId || '').trim();
    if (stored.provider === 'fonnte') {
      return {
        enabled: Boolean(token),
        provider: 'fonnte',
        apiUrl: apiUrl || 'https://api.fonnte.com/send',
        apiToken: token,
        phoneNumberId,
      };
    }
    if (stored.provider === 'webhook') {
      return {
        enabled: Boolean(apiUrl),
        provider: 'webhook',
        apiUrl,
        apiToken: token,
        phoneNumberId,
      };
    }
    if (stored.provider === 'meta_cloud') {
      return {
        enabled: Boolean(token && phoneNumberId),
        provider: 'meta_cloud',
        apiUrl:
          apiUrl ||
          `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}/messages`,
        apiToken: token,
        phoneNumberId,
      };
    }
  }

  // Fallback to server environment secrets if configured
  const envFonnte = (envFallback?.fonnteToken || '').trim();
  if (envFonnte) {
    return {
      enabled: true,
      provider: 'fonnte',
      apiUrl: 'https://api.fonnte.com/send',
      apiToken: envFonnte,
      phoneNumberId: '',
    };
  }
  const envWebhookUrl = (envFallback?.webhookUrl || '').trim();
  if (envWebhookUrl) {
    return {
      enabled: true,
      provider: 'webhook',
      apiUrl: envWebhookUrl,
      apiToken: (envFallback?.webhookToken || '').trim(),
      phoneNumberId: '',
    };
  }

  return {
    enabled: false,
    provider: 'none',
    apiUrl: '',
    apiToken: '',
    phoneNumberId: '',
  };
}

function isLocalLoopbackUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '::1';
  } catch {
    return rawUrl.includes('127.0.0.1') || rawUrl.includes('localhost');
  }
}

function summarizeErrorBody(rawText: string): string {
  const cleaned = rawText
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 160);
}

async function sendSingleGatewayMessage(params: {
  provider: Exclude<WaGatewayProvider, 'none'>;
  apiUrl: string;
  apiToken: string;
  phoneNumberId: string;
  targetPhone: string;
  message: string;
  metadata?: Record<string, unknown>;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    if (params.provider === 'fonnte') {
      const form = new URLSearchParams();
      form.set('target', params.targetPhone);
      form.set('message', params.message);
      form.set('countryCode', '62');
      const res = await fetch(params.apiUrl || 'https://api.fonnte.com/send', {
        method: 'POST',
        headers: {
          Authorization: params.apiToken,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(8000),
      });
      const rawText = await res.text().catch(() => '');
      let json: { status?: boolean; reason?: string; detail?: string; message?: string } = {};
      try {
        json = JSON.parse(rawText) as typeof json;
      } catch {
        // Non-JSON response
      }
      if (!res.ok || json.status === false) {
        const snippet = summarizeErrorBody(rawText);
        return {
          ok: false,
          error:
            json.reason ||
            json.detail ||
            json.message ||
            (snippet ? `HTTP ${res.status}: ${snippet}` : `HTTP ${res.status}`),
        };
      }
      return { ok: true };
    }

    if (params.provider === 'meta_cloud') {
      const res = await fetch(params.apiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: params.targetPhone,
          type: 'text',
          text: { body: params.message },
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return {
          ok: false,
          error: summarizeErrorBody(txt) || `HTTP ${res.status}`,
        };
      }
      return { ok: true };
    }

    // Custom webhook / local wa-bot
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (params.apiToken) {
      headers.Authorization = `Bearer ${params.apiToken}`;
    }
    const res = await fetch(params.apiUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        phone: params.targetPhone,
        message: params.message,
        ...(params.metadata || {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const rawText = await res.text().catch(() => '');
      let json: { error?: string; message?: string; reason?: string } = {};
      try {
        json = JSON.parse(rawText) as typeof json;
      } catch {
        // Non-JSON response (e.g. Cloudflare / proxy HTML 403 page)
      }
      const jsonErr =
        (typeof json.error === 'string' && json.error.trim()) ||
        (typeof json.message === 'string' && json.message.trim()) ||
        (typeof json.reason === 'string' && json.reason.trim()) ||
        '';
      if (jsonErr) {
        return { ok: false, error: jsonErr };
      }
      const snippet = summarizeErrorBody(rawText);
      const isLocalTarget = isLocalLoopbackUrl(params.apiUrl);
      if (res.status === 403) {
        if (isLocalTarget) {
          return {
            ok: false,
            error: `HTTP 403 saat menghubungi ${params.apiUrl}. Anda sedang membuka dashboard versi cloud (Cloudflare Worker / preview), bukan server lokal PC hotel. Buka https://astonim.my.id untuk memakai Bot WA lokal 127.0.0.1:3010.`,
          };
        }
        return {
          ok: false,
          error: `HTTP 403 dari ${params.apiUrl}${snippet ? ` (${snippet})` : ''}. Request ditolak oleh Cloudflare / firewall / proxy atau token tidak sesuai.`,
        };
      }
      return {
        ok: false,
        error: snippet ? `HTTP ${res.status}: ${snippet}` : `HTTP ${res.status}`,
      };
    }
    return { ok: true };
  } catch (err) {
    const rawMsg =
      err instanceof Error ? err.message : 'Koneksi gateway WhatsApp gagal.';
    const lower = rawMsg.toLowerCase();
    const isLocalTarget = isLocalLoopbackUrl(params.apiUrl);
    if (
      lower.includes('fetch failed') ||
      lower.includes('econnrefused') ||
      lower.includes('network')
    ) {
      return {
        ok: false,
        error: isLocalTarget
          ? `Tidak bisa terhubung ke Bot WA lokal (${params.apiUrl}). Pastikan jendela wa-bot\\start-wa-bot.bat sedang berjalan & QR sudah discan di server lokal (tes dari https://astonim.my.id, bukan halaman preview cloud).`
          : `Tidak bisa terhubung ke gateway WhatsApp (${params.apiUrl}). Cek koneksi internet atau URL endpoint.`,
      };
    }
    return {
      ok: false,
      error: rawMsg,
    };
  }
}

async function dispatchWhatsAppMessage(params: {
  department: string;
  message: string;
  admins: WaDispatchAdminTarget[];
  gateway?: FoWaGatewayStoredConfig;
  envFallback?: {
    fonnteToken?: string;
    webhookUrl?: string;
    webhookToken?: string;
  };
  metadata?: Record<string, unknown>;
}): Promise<FoOfferWaDispatch> {
  const now = new Date().toISOString();
  const effective = resolveEffectiveGateway(params.gateway, params.envFallback);

  if (params.admins.length === 0) {
    return {
      status: 'no_admin',
      provider: effective.provider,
      department: params.department,
      messagePreview: params.message,
      recipients: [],
      dispatchedAt: now,
    };
  }

  if (!effective.enabled || effective.provider === 'none') {
    return {
      status: 'manual_wa_link',
      provider: 'none',
      department: params.department,
      messagePreview: params.message,
      recipients: params.admins.map((admin) => ({
        name: admin.displayName,
        whatsappNumber: admin.whatsappNumber,
        sent: false,
        waMeUrl: buildWaMeUrl(admin.whatsappNumber, params.message),
      })),
      dispatchedAt: now,
    };
  }

  const results = await Promise.all(
    params.admins.map(async (admin): Promise<FoOfferWaRecipientResult> => {
      const delivery = await sendSingleGatewayMessage({
        provider: effective.provider as Exclude<WaGatewayProvider, 'none'>,
        apiUrl: effective.apiUrl,
        apiToken: effective.apiToken,
        phoneNumberId: effective.phoneNumberId,
        targetPhone: admin.whatsappNumber,
        message: params.message,
        metadata: params.metadata,
      });
      return {
        name: admin.displayName,
        whatsappNumber: admin.whatsappNumber,
        sent: delivery.ok,
        waMeUrl: buildWaMeUrl(admin.whatsappNumber, params.message),
        ...(delivery.error ? { error: delivery.error } : {}),
      };
    })
  );

  const sentCount = results.filter((r) => r.sent).length;
  const status: FoOfferWaDispatch['status'] =
    sentCount === results.length
      ? 'sent'
      : sentCount > 0
        ? 'partial'
        : 'failed';

  return {
    status,
    provider: effective.provider,
    department: params.department,
    messagePreview: params.message,
    recipients: results,
    dispatchedAt: now,
  };
}

export async function dispatchOfferHandleWhatsApp(params: {
  offer: WaDispatchOfferPayload;
  admins: WaDispatchAdminTarget[];
  gateway?: FoWaGatewayStoredConfig;
  envFallback?: {
    fonnteToken?: string;
    webhookUrl?: string;
    webhookToken?: string;
  };
  portalUrl?: string;
}): Promise<FoOfferWaDispatch> {
  const message = buildOfferHandleWaMessage(params.offer, params.portalUrl);
  return dispatchWhatsAppMessage({
    department: params.offer.department,
    message,
    admins: params.admins,
    gateway: params.gateway,
    envFallback: params.envFallback,
    metadata: { offer: params.offer },
  });
}

export async function dispatchWorkOrderWhatsApp(params: {
  workOrder: WaDispatchWorkOrderPayload;
  admins: WaDispatchAdminTarget[];
  gateway?: FoWaGatewayStoredConfig;
  envFallback?: {
    fonnteToken?: string;
    webhookUrl?: string;
    webhookToken?: string;
  };
  portalUrl?: string;
}): Promise<FoOfferWaDispatch> {
  const message = buildWorkOrderWaMessage(params.workOrder, params.portalUrl);
  return dispatchWhatsAppMessage({
    department: params.workOrder.department,
    message,
    admins: params.admins,
    gateway: params.gateway,
    envFallback: params.envFallback,
    metadata: { workOrder: params.workOrder },
  });
}

export function isAllowedWaGatewayUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:') {
      const host = parsed.hostname.toLowerCase();
      return host === '127.0.0.1' || host === 'localhost' || host === '::1';
    }
    return false;
  } catch {
    return false;
  }
}

export async function testWhatsAppGateway(params: {
  targetPhone: string;
  message?: string;
  gateway?: FoWaGatewayStoredConfig;
  envFallback?: {
    fonnteToken?: string;
    webhookUrl?: string;
    webhookToken?: string;
  };
}): Promise<{ ok: boolean; provider: WaGatewayProvider; targetPhone: string; error?: string }> {
  const digits = normalizeWaDigits(params.targetPhone);
  if (digits.length < 8 || digits.length > 16) {
    return {
      ok: false,
      provider: 'none',
      targetPhone: digits,
      error: 'Nomor WhatsApp tujuan tes tidak valid (8–16 digit, contoh: 081234567890).',
    };
  }

  const effective = resolveEffectiveGateway(
    params.gateway ? { ...params.gateway, enabled: true } : undefined,
    params.envFallback
  );
  if (!effective.enabled || effective.provider === 'none') {
    return {
      ok: false,
      provider: 'none',
      targetPhone: digits,
      error: 'Provider WhatsApp Gateway belum dikonfigurasi. Pilih provider dan isi URL/Token terlebih dahulu.',
    };
  }

  if (effective.apiUrl && !isAllowedWaGatewayUrl(effective.apiUrl)) {
    return {
      ok: false,
      provider: effective.provider,
      targetPhone: digits,
      error: 'URL Gateway harus memakai https:// (atau http://127.0.0.1 / localhost untuk bot WA lokal).',
    };
  }

  const text =
    (params.message || '').trim() ||
    `*ASTON INN MATARAM — TES AUTO WA*\nKoneksi WhatsApp Gateway (${effective.provider}) berhasil!\nWaktu: ${new Date().toLocaleString('id-ID')}`;

  const result = await sendSingleGatewayMessage({
    provider: effective.provider as Exclude<WaGatewayProvider, 'none'>,
    apiUrl: effective.apiUrl,
    apiToken: effective.apiToken,
    phoneNumberId: effective.phoneNumberId,
    targetPhone: digits,
    message: text,
    metadata: { test: true },
  });

  return {
    ok: result.ok,
    provider: effective.provider,
    targetPhone: digits,
    ...(result.error ? { error: result.error } : {}),
  };
}

export async function sendDirectWhatsAppText(params: {
  targetPhone: string;
  message: string;
  gateway?: FoWaGatewayStoredConfig;
  envFallback?: {
    fonnteToken?: string;
    webhookUrl?: string;
    webhookToken?: string;
  };
  metadata?: Record<string, unknown>;
}): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const digits = normalizeWaDigits(params.targetPhone);
  if (digits.length < 8 || digits.length > 16) {
    return { ok: false, skipped: true, error: 'Nomor WhatsApp tidak valid.' };
  }
  const effective = resolveEffectiveGateway(params.gateway, params.envFallback);
  if (!effective.enabled || effective.provider === 'none') {
    return { ok: false, skipped: true, error: 'WA Gateway belum aktif.' };
  }
  if (effective.apiUrl && !isAllowedWaGatewayUrl(effective.apiUrl)) {
    return { ok: false, skipped: true, error: 'URL WA Gateway tidak diizinkan.' };
  }
  return sendSingleGatewayMessage({
    provider: effective.provider as Exclude<WaGatewayProvider, 'none'>,
    apiUrl: effective.apiUrl,
    apiToken: effective.apiToken,
    phoneNumberId: effective.phoneNumberId,
    targetPhone: digits,
    message: params.message,
    metadata: params.metadata,
  });
}

