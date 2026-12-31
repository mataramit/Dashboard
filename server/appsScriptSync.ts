// Shared Google Apps Script HTTP sync client (Node.js + Cloudflare Worker compatible)

export interface SheetsSyncStoredConfig {
  enabled: boolean;
  scriptUrl: string;
  scriptSecret: string;
  lastSyncAt?: string;
  lastSyncStatus?: 'ok' | 'error';
  lastSyncMessage?: string;
  lastSyncedSpreadsheetName?: string;
}

export interface SheetsSyncPublicConfig {
  enabled: boolean;
  scriptUrl: string;
  secretConfigured: boolean;
  maskedSecret: string;
  lastSyncAt?: string;
  lastSyncStatus?: 'ok' | 'error';
  lastSyncMessage?: string;
  lastSyncedSpreadsheetName?: string;
}

export interface AppsScriptCallResult {
  ok: boolean;
  app?: 'FO' | 'FO_CARD' | 'WO' | 'MEAL' | 'MOD' | 'DASHBOARD' | 'SALES' | 'HK' | 'TV' | 'FINANCE_FB' | 'HR_PERMIT';
  spreadsheetName?: string;
  syncedCounts?: Record<string, number>;
  payload?: Record<string, unknown>;
  data?: Record<string, unknown>;
  driveFileId?: string;
  driveUrl?: string;
  error?: string;
}

const ALLOWED_GAS_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

export function maskSyncSecret(secret: string | undefined): string {
  const clean = (secret || '').trim();
  if (!clean) return '';
  if (clean.length <= 6) return '••••••';
  return `${clean.slice(0, 3)}••••${clean.slice(-3)}`;
}

export function sanitizeStoredSheetsSync(raw: unknown): SheetsSyncStoredConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const scriptUrl =
    typeof obj.scriptUrl === 'string' ? obj.scriptUrl.trim().slice(0, 400) : '';
  const scriptSecret =
    typeof obj.scriptSecret === 'string'
      ? obj.scriptSecret.trim().slice(0, 200)
      : '';
  const lastSyncStatus =
    obj.lastSyncStatus === 'ok' || obj.lastSyncStatus === 'error'
      ? obj.lastSyncStatus
      : undefined;
  return {
    enabled: Boolean(obj.enabled) && Boolean(scriptUrl),
    scriptUrl,
    scriptSecret,
    lastSyncAt:
      typeof obj.lastSyncAt === 'string' ? obj.lastSyncAt : undefined,
    lastSyncStatus,
    lastSyncMessage:
      typeof obj.lastSyncMessage === 'string'
        ? obj.lastSyncMessage.slice(0, 300)
        : undefined,
    lastSyncedSpreadsheetName:
      typeof obj.lastSyncedSpreadsheetName === 'string'
        ? obj.lastSyncedSpreadsheetName.slice(0, 160)
        : undefined,
  };
}

export function toPublicSheetsSync(
  stored?: SheetsSyncStoredConfig
): SheetsSyncPublicConfig {
  const clean = sanitizeStoredSheetsSync(stored);
  return {
    enabled: clean.enabled,
    scriptUrl: clean.scriptUrl,
    secretConfigured: clean.scriptSecret.length > 0,
    maskedSecret: maskSyncSecret(clean.scriptSecret),
    lastSyncAt: clean.lastSyncAt,
    lastSyncStatus: clean.lastSyncStatus,
    lastSyncMessage: clean.lastSyncMessage,
    lastSyncedSpreadsheetName: clean.lastSyncedSpreadsheetName,
  };
}

/**
 * Validates that URL targets Google Apps Script Web App (/macros/...) over HTTPS only.
 * Blocks SSRF to arbitrary hosts, local loopback, or private IP ranges.
 */
export function validateGoogleAppsScriptUrl(rawUrl: string): URL {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('URL Web App Google Apps Script wajib diisi.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Format URL Web App Google Apps Script tidak valid.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('URL Google Apps Script wajib menggunakan HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URL Google Apps Script tidak boleh mengandung kredensial.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_GAS_HOSTS.has(host)) {
    throw new Error(
      'URL harus berasal dari domain resmi Google Apps Script (script.google.com).'
    );
  }
  if (!parsed.pathname.startsWith('/macros/')) {
    throw new Error(
      'URL harus berupa Web App Google Apps Script (/macros/s/.../exec).'
    );
  }
  return parsed;
}

function validateRedirectTarget(locationHeader: string, baseUrl: string): URL {
  let target: URL;
  try {
    target = new URL(locationHeader, baseUrl);
  } catch {
    throw new Error('URL pengalihan Google Apps Script tidak valid.');
  }
  if (target.protocol !== 'https:') {
    throw new Error('Pengalihan Google Apps Script wajib HTTPS.');
  }
  if (!ALLOWED_GAS_HOSTS.has(target.hostname.toLowerCase())) {
    throw new Error('Pengalihan URL keluar dari domain resmi Google Apps Script.');
  }
  return target;
}

function extractHtmlDiagnosticMessage(rawText: string, status: number): string {
  const trimmed = (rawText || '').trim();
  const titleMatch = trimmed.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const cleanTitle = titleMatch
    ? titleMatch[1].replace(/\s+/g, ' ').trim()
    : '';
  const stripped = trimmed
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();

  const lower = `${cleanTitle} ${stripped}`.toLowerCase();
  if (
    lower.includes('sign in') ||
    lower.includes('servicelogin') ||
    lower.includes('accounts.google.com') ||
    lower.includes('you need access') ||
    lower.includes('minta akses') ||
    lower.includes('masuk - akun google')
  ) {
    return 'Google Apps Script meminta login Google. Pastikan saat Deploy Web App memilih "Execute as: Me" dan "Who has access: Anyone" (serta cek kebijakan domain Google Workspace bila memakai email kantor).';
  }
  if (
    lower.includes('script function not found') ||
    lower.includes('fungsi skrip tidak ditemukan')
  ) {
    return 'Fungsi doPost/doGet belum ditemukan di Apps Script. Pastikan kode sudah ditempel & disimpan (Ctrl+S), lalu buat Deploy > New deployment > Web app.';
  }
  if (lower.includes('sorry, unable to open the file')) {
    return 'Google Apps Script gagal dibuka sementara (kemungkinan batas kuota akun atau URL deployment salah/kedaluwarsa). Coba Deploy ulang Web App (/exec).';
  }

  const detail = cleanTitle || stripped.slice(0, 140);
  if (detail) {
    return `Respons Google Apps Script bukan JSON valid (HTTP ${status}: ${detail}). Pastikan URL berakhiran /exec dan akses "Anyone".`;
  }
  return 'Respons Google Apps Script bukan JSON valid. Pastikan deploy Web App (bukan editor URL /dev) dan akses "Anyone".';
}

export async function callGoogleAppsScript(options: {
  scriptUrl: string;
  scriptSecret: string;
  action:
    | 'ping'
    | 'sync_all'
    | 'fetch_all'
    | 'pull_all'
    | 'sync_sales_call'
    | 'delete_sales_call'
    | 'delete_submission'
    | 'delete_permit'
    | 'delete_room_inspection'
    | 'delete_article'
    | 'delete_movement'
    | 'delete_card_log';
  payload?: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<AppsScriptCallResult> {
  const safeUrl = validateGoogleAppsScriptUrl(options.scriptUrl);
  const timeoutMs =
    options.timeoutMs ?? (options.action === 'ping' ? 15000 : 25000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const bodyText = JSON.stringify({
      secret: options.scriptSecret || '',
      action: options.action,
      payload: options.payload ?? {},
    });

    let response = await fetch(safeUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
        Accept: 'application/json',
      },
      body: bodyText,
      redirect: 'manual',
      signal: controller.signal,
    });

    // Follow Google Apps Script 302 redirect to script.googleusercontent.com safely
    let hops = 0;
    while (
      (response.status === 301 ||
        response.status === 302 ||
        response.status === 303 ||
        response.status === 307 ||
        response.status === 308) &&
      hops < 4
    ) {
      const location = response.headers.get('location');
      if (!location) break;
      const nextUrl = validateRedirectTarget(location, response.url || safeUrl.toString());
      hops += 1;
      response = await fetch(nextUrl.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'manual',
        signal: controller.signal,
      });
    }

    const text = await response.text();
    if (!response.ok) {
      throw new Error(
        `Google Apps Script merespons HTTP ${response.status}. Pastikan Web App sudah di-deploy dengan akses "Anyone".`
      );
    }

    let parsed: AppsScriptCallResult;
    try {
      parsed = JSON.parse(text) as AppsScriptCallResult;
    } catch {
      throw new Error(extractHtmlDiagnosticMessage(text, response.status));
    }

    if (!parsed || !parsed.ok) {
      throw new Error(
        parsed?.error || 'Google Apps Script mengembalikan status gagal.'
      );
    }

    return parsed;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Koneksi ke Google Apps Script timeout. Coba lagi.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
