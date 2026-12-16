import type { SessionTokenPayload } from './types';

export const SESSION_COOKIE_NAME = 'aston_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function base64UrlToUint8Array(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signSessionToken(
  payload: SessionTokenPayload,
  secret: string
): Promise<string> {
  const encoded = uint8ArrayToBase64Url(
    new TextEncoder().encode(JSON.stringify(payload))
  );
  const key = await importHmacKey(secret);
  const sigBuf = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(encoded)
  );
  const signature = uint8ArrayToBase64Url(new Uint8Array(sigBuf));
  return `${encoded}.${signature}`;
}

export async function verifySessionToken(
  token: string,
  secret: string
): Promise<SessionTokenPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;

  try {
    const key = await importHmacKey(secret);
    const validSig = await crypto.subtle.verify(
      'HMAC',
      key,
      base64UrlToUint8Array(signature),
      new TextEncoder().encode(encoded)
    );
    if (!validSig) return null;

    const decodedJson = new TextDecoder().decode(base64UrlToUint8Array(encoded));
    const parsed = JSON.parse(decodedJson) as Partial<SessionTokenPayload>;
    if (
      typeof parsed.email !== 'string' ||
      !parsed.email ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }

    return {
      email: parsed.email.trim().toLowerCase(),
      name:
        typeof parsed.name === 'string' && parsed.name
          ? parsed.name
          : parsed.email,
      picture: typeof parsed.picture === 'string' ? parsed.picture : undefined,
      authType: 'staff',
      username: typeof parsed.username === 'string' ? parsed.username : undefined,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function parseCookieHeader(
  raw: string | null | undefined
): Record<string, string> {
  if (!raw) return {};
  const result: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function isHttpsRequest(request: Request): boolean {
  const forwarded = request.headers.get('x-forwarded-proto');
  if (forwarded) {
    return forwarded.split(',')[0].trim().toLowerCase() === 'https';
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return true;
  }
}

export function buildSessionSetCookieHeader(
  token: string,
  isHttps = true
): string {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  if (isHttps) {
    return `${SESSION_COOKIE_NAME}=${encodeURIComponent(
      token
    )}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`;
  }
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(
    token
  )}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

export function buildSessionClearCookieHeader(isHttps = true): string {
  if (isHttps) {
    return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`;
  }
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function passesCsrfCheck(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const xRequestedWith = request.headers.get('x-requested-with');
  if (xRequestedWith && xRequestedWith.trim().length > 0) {
    return true;
  }
  const expectedHost =
    request.headers.get('x-forwarded-host')?.split(',')[0].trim() ||
    request.headers.get('host') ||
    '';
  const origin =
    request.headers.get('origin') || request.headers.get('referer');
  if (!origin) return false;
  try {
    return new URL(origin).host === expectedHost;
  } catch {
    return false;
  }
}


export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(input)
  );
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashPasscodeWeb(
  passcode: string,
  saltHex: string
): Promise<string> {
  return sha256Hex(`${saltHex}:${passcode}`);
}

export function randomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
