import crypto from 'crypto';

export type ApprovalEmailTargetType =
  | 'access_request'
  | 'hk_pa'
  | 'hk_room'
  | 'hr_permit_dept'
  | 'hr_permit_hr'
  | 'hr_permit_security'
  | 'kitchen_used';

export interface ApprovalEmailStoredConfig {
  enabled: boolean;
  scriptUrl: string;
  secretToken?: string;
  appBaseUrl?: string;
  extraLeaderEmails?: string;
}

export interface ApprovalEmailPublicConfig {
  enabled: boolean;
  scriptUrl: string;
  secretConfigured: boolean;
  appBaseUrl: string;
  extraLeaderEmails: string;
}

export interface ApprovalEmailTokenPayload {
  jti: string;
  groupId?: string;
  decision?: 'approve' | 'reject';
  channel?: 'wa' | 'email';
  type: ApprovalEmailTargetType;
  targetId: string;
  /** For hk_pa: `${reportDate}__${shift}` */
  meta?: string;
  approverName: string;
  approverEmail: string;
  summary: string;
  exp: number; // unix epoch ms
}

export const DEFAULT_APPROVAL_EMAIL_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycby0heSdjcmyFh0fGpGWWeJGo71F2A1ZEEdDP1-0IU9_dT4FfRTOjJ-fnqZNWKeDtUFhIw/exec';
export const DEFAULT_APPROVAL_EMAIL_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1_-uTfRNMceh7q6jvBxLj2uXiaUwvgtNRyju1Avsvk-8/edit?usp=sharing';

const DEFAULT_BASE_URL = 'https://astonim.my.id';
const TOKEN_TTL_MS = 72 * 60 * 60 * 1000; // 72 jam
const ALLOWED_SCRIPT_HOSTS = new Set(['script.google.com', 'script.googleusercontent.com']);

let fallbackSigningKey: string | null = null;
function getSigningKey(storedSecret?: string): string {
  const fromConfig = (storedSecret || '').trim();
  if (fromConfig.length >= 16) return fromConfig;
  const fromEnv =
    (typeof process !== 'undefined' && process.env?.APPROVAL_EMAIL_SECRET) || '';
  if (fromEnv.trim().length >= 16) return fromEnv.trim();
  if (!fallbackSigningKey) {
    fallbackSigningKey = crypto.randomBytes(32).toString('hex');
  }
  return fallbackSigningKey;
}

export function sanitizeApprovalEmailConfig(
  raw: Partial<ApprovalEmailStoredConfig> | undefined
): ApprovalEmailStoredConfig {
  const scriptUrl = typeof raw?.scriptUrl === 'string' ? raw.scriptUrl.trim().slice(0, 500) : '';
  const secretToken =
    typeof raw?.secretToken === 'string' ? raw.secretToken.trim().slice(0, 200) : '';
  const rawBase =
    typeof raw?.appBaseUrl === 'string' ? raw.appBaseUrl.trim().replace(/\/+$/, '') : '';
  const appBaseUrl =
    rawBase && /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(rawBase)
      ? rawBase
      : DEFAULT_BASE_URL;
  const extraLeaderEmails =
    typeof raw?.extraLeaderEmails === 'string'
      ? raw.extraLeaderEmails.trim().slice(0, 500)
      : '';
  return {
    enabled: Boolean(raw?.enabled),
    scriptUrl,
    ...(secretToken ? { secretToken } : {}),
    appBaseUrl,
    ...(extraLeaderEmails ? { extraLeaderEmails } : {}),
  };
}

export function resolveDefaultApprovalEmailConfig(
  raw: Partial<ApprovalEmailStoredConfig> | undefined
): ApprovalEmailStoredConfig {
  if (!raw || (typeof raw.scriptUrl !== 'string' || !raw.scriptUrl.trim())) {
    const base = sanitizeApprovalEmailConfig(raw);
    return {
      ...base,
      enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : true,
      scriptUrl: DEFAULT_APPROVAL_EMAIL_SCRIPT_URL,
      appBaseUrl: base.appBaseUrl || DEFAULT_BASE_URL,
    };
  }
  return sanitizeApprovalEmailConfig(raw);
}

export function toPublicApprovalEmailConfig(
  cfg: ApprovalEmailStoredConfig | undefined
): ApprovalEmailPublicConfig {
  const clean = sanitizeApprovalEmailConfig(cfg);
  return {
    enabled: clean.enabled,
    scriptUrl: clean.scriptUrl,
    secretConfigured: Boolean(clean.secretToken),
    appBaseUrl: clean.appBaseUrl || DEFAULT_BASE_URL,
    extraLeaderEmails: clean.extraLeaderEmails || '',
  };
}

export function isValidAppsScriptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_SCRIPT_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function parseEmailList(raw?: string): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(/[,;\s]+/)) {
    const clean = part.trim().toLowerCase();
    if (
      clean &&
      clean.length <= 200 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) &&
      !out.includes(clean)
    ) {
      out.push(clean);
    }
  }
  return out;
}

export function escapeHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function base64UrlEncode(buf: Buffer | string): string {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(str: string): string {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

export function signApprovalToken(
  payload: Omit<ApprovalEmailTokenPayload, 'jti' | 'exp'>,
  storedSecret?: string
): string {
  const full: ApprovalEmailTokenPayload = {
    ...payload,
    jti: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const bodyB64 = base64UrlEncode(JSON.stringify(full));
  const sig = crypto
    .createHmac('sha256', getSigningKey(storedSecret))
    .update(bodyB64)
    .digest();
  return `${bodyB64}.${base64UrlEncode(sig)}`;
}

export function verifyApprovalToken(
  token: string,
  storedSecret?: string
): { ok: true; payload: ApprovalEmailTokenPayload } | { ok: false; error: string } {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 2) {
    return { ok: false, error: 'Tautan approval tidak valid.' };
  }
  const [bodyB64, sigB64] = parts;
  const expected = crypto
    .createHmac('sha256', getSigningKey(storedSecret))
    .update(bodyB64)
    .digest();
  let actual: Buffer;
  try {
    const padded = sigB64.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    actual = Buffer.from(padded + '='.repeat(padLen), 'base64');
  } catch {
    return { ok: false, error: 'Format tanda tangan token tidak valid.' };
  }
  if (
    expected.length !== actual.length ||
    !crypto.timingSafeEqual(expected, actual)
  ) {
    return { ok: false, error: 'Tautan approval tidak dikenali atau sudah diubah.' };
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(bodyB64)) as ApprovalEmailTokenPayload;
    if (!parsed || typeof parsed.jti !== 'string' || typeof parsed.exp !== 'number') {
      return { ok: false, error: 'Isi token approval tidak lengkap.' };
    }
    if (Date.now() > parsed.exp) {
      return {
        ok: false,
        error: 'Tautan approval sudah kedaluwarsa (lebih dari 72 jam). Silakan approve langsung di aplikasi.',
      };
    }
    return { ok: true, payload: parsed };
  } catch {
    return { ok: false, error: 'Gagal membaca data token approval.' };
  }
}

export function buildApprovalEmailHtml(params: {
  title: string;
  badge: string;
  rows: Array<{ label: string; value: string }>;
  approveUrl: string;
  openAppUrl: string;
  note?: string;
  captureBlock?: string;
}): { htmlBody: string; textBody: string } {
  const rowsHtml = params.rows
    .map(
      (r) => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;width:36%;font-weight:600;">${escapeHtml(r.label)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;">${escapeHtml(r.value)}</td>
      </tr>`
    )
    .join('');

  const safeApprove = escapeHtml(params.approveUrl);
  const safeOpen = escapeHtml(params.openAppUrl);

  const htmlBody = `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #cbd5e1;">
    <tr>
      <td style="background:#0B1B36;padding:20px 24px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#E7C675;text-transform:uppercase;">${escapeHtml(params.badge)}</div>
        <div style="font-size:18px;font-weight:700;color:#ffffff;margin-top:4px;">${escapeHtml(params.title)}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 24px;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
          ${rowsHtml}
        </table>
        ${
          params.captureBlock
            ? `<pre style="margin:14px 0 0;padding:12px 14px;border-radius:10px;background:#f8fafc;border:1px solid #cbd5e1;color:#0f172a;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word;">${escapeHtml(params.captureBlock)}</pre>`
            : ''
        }
        ${
          params.note
            ? `<p style="font-size:12px;color:#475569;margin:14px 0 0;line-height:1.5;">${escapeHtml(params.note)}</p>`
            : ''
        }
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:22px;">
          <tr>
            <td style="padding-right:10px;">
              <a href="${safeApprove}" style="display:inline-block;padding:12px 22px;background:#D4A853;color:#081428;text-decoration:none;font-weight:700;font-size:13px;border-radius:10px;">Setujui (Approve)</a>
            </td>
            <td>
              <a href="${safeOpen}" style="display:inline-block;padding:12px 18px;background:#e2e8f0;color:#0f172a;text-decoration:none;font-weight:600;font-size:13px;border-radius:10px;">Buka di Aplikasi</a>
            </td>
          </tr>
        </table>
        <p style="font-size:11px;color:#64748b;margin:18px 0 0;line-height:1.5;">
          Tautan approval berlaku selama 72 jam dan hanya dapat digunakan 1 kali. Demi keamanan, Anda akan melihat halaman konfirmasi singkat sebelum persetujuan disimpan.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:12px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
        Aston Inn Mataram Dashboard · Notifikasi Email Approval Otomatis
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textBody = [
    `${params.badge}: ${params.title}`,
    '',
    ...params.rows.map((r) => `${r.label}: ${r.value}`),
    ...(params.captureBlock ? ['', params.captureBlock] : []),
    '',
    `Setujui (Approve): ${params.approveUrl}`,
    `Buka di Aplikasi: ${params.openAppUrl}`,
  ].join('\n');

  return { htmlBody, textBody };
}

export function buildApprovalWaMessage(params: {
  badge: string;
  title: string;
  rows: Array<{ label: string; value: string }>;
  approveUrl: string;
  rejectUrl: string;
  openAppUrl: string;
  note?: string;
  captureBlock?: string;
}): string {
  const headerLines = [
    `*ASTON INN MATARAM — ${params.badge.toUpperCase()}*`,
    `*${params.title}*`,
    '',
    ...params.rows.map((r) => `• ${r.label}: ${r.value}`),
  ];
  const footerLines: string[] = [];
  if (params.note) {
    footerLines.push('', params.note);
  }
  footerLines.push(
    '',
    'Klik salah satu tautan di bawah (siapa cepat approve, dia yang tercatat):',
    '',
    `✅ *APPROVE / SETUJUI:*`,
    params.approveUrl,
    '',
    `❌ *UNAPPROVE / TOLAK:*`,
    params.rejectUrl,
    '',
    `Buka Dashboard: ${params.openAppUrl}`
  );
  const headerText = headerLines.join('\n');
  const footerText = footerLines.join('\n');
  const maxCaptureLen = Math.max(0, 3850 - headerText.length - footerText.length - 4);
  let captureSection = '';
  if (params.captureBlock && maxCaptureLen > 40) {
    const trimmed =
      params.captureBlock.length > maxCaptureLen
        ? `${params.captureBlock.slice(0, maxCaptureLen - 20).trimEnd()}\n... (ringkasan dipotong)`
        : params.captureBlock;
    captureSection = `\n\n${trimmed}`;
  }
  return `${headerText}${captureSection}\n${footerText}`;
}

function buildOpenDashboardBlock(rawAppUrl: string): string {
  const safeFallbackUrl =
    rawAppUrl && /^https?:\/\//i.test(rawAppUrl) ? rawAppUrl : DEFAULT_BASE_URL;
  let androidIntentUrl = '';
  try {
    const parsed = new URL(safeFallbackUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      const scheme = parsed.protocol.slice(0, -1);
      const pathAndQuery = `${parsed.pathname || '/'}${parsed.search || ''}`;
      androidIntentUrl = `intent://${parsed.host}${pathAndQuery}#Intent;scheme=${scheme};package=com.astonmataram.wifi;S.browser_fallback_url=${encodeURIComponent(safeFallbackUrl)};end`;
    }
  } catch {
    androidIntentUrl = '';
  }
  const safeAppUrl = escapeHtml(safeFallbackUrl);
  const safeIntentAttr = escapeHtml(androidIntentUrl);
  return `
    <div style="margin-top:20px;">
      <a id="open-dashboard-link" href="${safeAppUrl}" data-android-intent="${safeIntentAttr}" style="display:inline-block;padding:10px 18px;border-radius:10px;background:#132B52;border:1px solid #254578;color:#e2e8f0;text-decoration:none;font-size:12px;font-weight:600;">
        Buka Dashboard Aplikasi
      </a>
      <p id="open-dashboard-hint" style="display:none;margin:8px 0 0;font-size:11px;color:#94a3b8;">
        Di HP Android, tombol ini otomatis membuka aplikasi terpasang (jika ada).
      </p>
    </div>
    <script>
      (function () {
        var el = document.getElementById('open-dashboard-link');
        if (!el) return;
        var ua = navigator.userAgent || '';
        var isAndroid = /Android/i.test(ua);
        var isInsideApk = Boolean(window.AstonWifiBridge) || /; wv\\)/i.test(ua);
        var intentUrl = el.getAttribute('data-android-intent') || '';
        if (isAndroid && !isInsideApk && intentUrl.indexOf('intent://') === 0) {
          el.setAttribute('href', intentUrl);
          var hint = document.getElementById('open-dashboard-hint');
          if (hint) hint.style.display = 'block';
        }
      })();
    </script>`;
}

export function renderApprovalResultPage(params: {
  ok: boolean;
  title: string;
  message: string;
  appUrl?: string;
  actionToken?: string;
  decision?: 'approve' | 'reject';
  summary?: string;
  approverName?: string;
}): string {
  const safeTitle = escapeHtml(params.title);
  const safeMsg = escapeHtml(params.message);
  const isReject = params.decision === 'reject';
  const btnBg = isReject ? '#dc2626' : '#D4A853';
  const btnColor = isReject ? '#ffffff' : '#081428';
  const btnLabel = isReject
    ? 'Konfirmasi Unapprove / Tolak Sekarang'
    : 'Konfirmasi Approve Sekarang';
  const confirmForm = params.actionToken
    ? `
      <div style="margin:16px 0;padding:14px;border-radius:10px;background:#0B1B36;border:1px solid #254578;text-align:left;font-size:13px;color:#e2e8f0;line-height:1.5;">
        <div><strong>Ringkasan:</strong> ${escapeHtml(params.summary || '-')}</div>
        <div style="margin-top:6px;"><strong>Diproses sebagai:</strong> ${escapeHtml(params.approverName || 'Leader')}</div>
      </div>
      <form method="POST" action="/api/approval-link/execute" style="margin-top:18px;">
        <input type="hidden" name="token" value="${escapeHtml(params.actionToken)}" />
        <button type="submit" style="width:100%;min-height:46px;border:none;border-radius:12px;background:${btnBg};color:${btnColor};font-size:14px;font-weight:700;cursor:pointer;">
          ${btnLabel}
        </button>
      </form>`
    : '';

  const accent = params.actionToken
    ? isReject
      ? '#f87171'
      : '#E7C675'
    : params.ok
      ? '#34d399'
      : '#f87171';

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeTitle} — Aston Inn Mataram</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#071122;font-family:system-ui,-apple-system,sans-serif;color:#f8fafc;">
  <div style="width:100%;max-width:460px;background:#0E2242;border:1px solid #254578;border-radius:18px;padding:28px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.45);">
    <div style="font-size:11px;font-weight:700;letter-spacing:1.2px;color:#E7C675;text-transform:uppercase;">Aston Inn Mataram</div>
    <h1 style="font-size:20px;font-weight:700;margin:10px 0 8px;color:${accent};">${safeTitle}</h1>
    <p style="font-size:13px;color:#cbd5e1;line-height:1.6;margin:0;">${safeMsg}</p>
    ${confirmForm}
    ${buildOpenDashboardBlock(params.appUrl || DEFAULT_BASE_URL)}
  </div>
</body>
</html>`;
}

export function renderKitchenUsedConfirmPage(params: {
  itemName: string;
  expiryDate: string | null;
  actionToken: string;
  appUrl?: string;
}): string {
  const safeName = escapeHtml(params.itemName || 'Item Kitchen Store');
  const safeExp = escapeHtml(params.expiryDate || '-');
  const safeToken = escapeHtml(params.actionToken);
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Konfirmasi Sudah Digunakan — Aston Inn Mataram</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#071122;font-family:system-ui,-apple-system,sans-serif;color:#f8fafc;">
  <div style="width:100%;max-width:460px;background:#0E2242;border:1px solid #254578;border-radius:18px;padding:28px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.45);">
    <div style="font-size:11px;font-weight:700;letter-spacing:1.2px;color:#E7C675;text-transform:uppercase;">Aston Inn Mataram · Kitchen Store</div>
    <h1 style="font-size:20px;font-weight:700;margin:10px 0 8px;color:#34d399;">Tandai Sudah Digunakan?</h1>
    <p style="font-size:13px;color:#cbd5e1;line-height:1.6;margin:0;">Konfirmasi bahwa bahan berikut sudah digunakan agar tidak lagi memicu pengingat expired.</p>
    <div style="margin-top:16px;padding:14px;border-radius:12px;background:#0B1B36;border:1px solid #254578;text-align:left;font-size:13px;color:#e2e8f0;">
      <div><strong>Nama Item:</strong> ${safeName}</div>
      <div style="margin-top:6px;"><strong>Use By / Exp:</strong> ${safeExp}</div>
    </div>
    <form method="POST" action="/api/kitchen/mark-used/execute" style="margin-top:18px;">
      <input type="hidden" name="token" value="${safeToken}" />
      <button type="submit" style="width:100%;min-height:46px;border:none;border-radius:12px;background:#34d399;color:#071122;font-size:14px;font-weight:700;cursor:pointer;">
        Ya, Tandai Sudah Digunakan (Stok = 0)
      </button>
    </form>
    ${buildOpenDashboardBlock(params.appUrl || DEFAULT_BASE_URL)}
  </div>
</body>
</html>`;
}

export async function sendViaApprovalAppsScript(params: {
  config: ApprovalEmailStoredConfig;
  to: string[];
  subject: string;
  htmlBody: string;
  textBody: string;
}): Promise<{ ok: boolean; sentCount?: number; error?: string }> {
  const cfg = sanitizeApprovalEmailConfig(params.config);
  if (!cfg.enabled) {
    return { ok: false, error: 'Email approval belum diaktifkan.' };
  }
  if (!cfg.scriptUrl || !isValidAppsScriptUrl(cfg.scriptUrl)) {
    return {
      ok: false,
      error: 'URL Google Apps Script tidak valid (harus https://script.google.com/...).',
    };
  }
  const recipients = Array.from(
    new Set(
      params.to
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
    )
  );
  if (recipients.length === 0) {
    return { ok: false, error: 'Tidak ada alamat email leader tujuan.' };
  }
  try {
    const res = await fetch(cfg.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'sendApprovalEmail',
        ...(cfg.secretToken ? { secret: cfg.secretToken } : {}),
        to: recipients,
        subject: params.subject,
        htmlBody: params.htmlBody,
        textBody: params.textBody,
      }),
      signal: AbortSignal.timeout(12000),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      sentCount?: number;
      error?: string;
    };
    if (!res.ok || json.ok === false) {
      return { ok: false, error: json.error || `HTTP ${res.status}` };
    }
    return { ok: true, sentCount: json.sentCount ?? recipients.length };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menghubungi Google Apps Script.',
    };
  }
}
