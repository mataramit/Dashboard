/**
 * Pure Web Crypto Web Push sender (RFC 8292 VAPID ES256 + RFC 8291 aes128gcm).
 * Runs identically on Node.js (v20+) and Cloudflare Workers without any Node-only dependencies.
 */

export interface VapidKeyPairStored {
  publicKey: string; // Base64url 65-byte uncompressed P-256 point
  privateJwk: JsonWebKey;
  createdAt: string;
}

export interface PushSubscriptionKeys {
  p256dh: string;
  auth: string;
}

export interface PushSubscriptionRecord {
  id: string;
  actorKey: string;
  endpoint: string;
  keys: PushSubscriptionKeys;
  userAgent?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WebPushMessagePayload {
  id?: string;
  title: string;
  body: string;
  category?:
    | 'access_request'
    | 'work_order'
    | 'fo_offer'
    | 'meal_feedback'
    | 'mod_report'
    | 'hk_pa'
    | 'sales_call'
    | 'tv_alert'
    | 'system';
  severity?: 'info' | 'warning' | 'urgent';
  tag?: string;
  targetTab?:
    | 'dashboard'
    | 'fo'
    | 'workorder'
    | 'meal'
    | 'mod'
    | 'hk'
    | 'sales'
    | 'hr'
    | 'it';
  targetSubTab?:
    | 'signage'
    | 'dashboard-tv'
    | 'users'
    | 'offer-handle'
    | 'pa'
    | 'room'
    | 'leader'
    | 'report'
    | 'permit'
    | 'settings';
  timestamp?: string;
  requireInteraction?: boolean;
}

export interface WebPushSendResult {
  endpoint: string;
  ok: boolean;
  status?: number;
  expired?: boolean;
  error?: string;
}

const textEncoder = new TextEncoder();

export function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const clean = base64Url.trim().replace(/-/g, '+').replace(/_/g, '/');
  if (!clean) {
    throw new Error('Base64url string kosong.');
  }
  const padLen = (4 - (clean.length % 4)) % 4;
  const padded = clean + '='.repeat(padLen);
  const binary = atob(padded);
  const buf = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function concatUint8Arrays(
  ...arrays: Uint8Array[]
): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (const a of arrays) total += a.length;
  const buf = new ArrayBuffer(total);
  const out = new Uint8Array(buf);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

function utf8Bytes(str: string): Uint8Array<ArrayBuffer> {
  const raw = textEncoder.encode(str);
  const buf = new ArrayBuffer(raw.byteLength);
  const out = new Uint8Array(buf);
  out.set(raw);
  return out;
}

function derEcdsaToRaw64(der: Uint8Array): Uint8Array<ArrayBuffer> {
  if (der.length === 64) {
    const copy = new Uint8Array(new ArrayBuffer(64));
    copy.set(der);
    return copy;
  }
  if (der.length < 8 || der[0] !== 0x30) {
    throw new Error('Format tanda tangan ECDSA tidak valid.');
  }
  let offset = 2;
  if (der[1] & 0x80) {
    const lenBytes = der[1] & 0x7f;
    offset = 2 + lenBytes;
  }
  if (der[offset] !== 0x02) throw new Error('ASN.1 ECDSA R tidak valid.');
  const rLen = der[offset + 1];
  const rStart = offset + 2;
  const rBytes = der.subarray(rStart, rStart + rLen);
  offset = rStart + rLen;

  if (der[offset] !== 0x02) throw new Error('ASN.1 ECDSA S tidak valid.');
  const sLen = der[offset + 1];
  const sStart = offset + 2;
  const sBytes = der.subarray(sStart, sStart + sLen);

  const out = new Uint8Array(new ArrayBuffer(64));
  const copyPadded = (src: Uint8Array, destOffset: number) => {
    const trimmed = src.length > 32 ? src.subarray(src.length - 32) : src;
    out.set(trimmed, destOffset + (32 - trimmed.length));
  };
  copyPadded(rBytes, 0);
  copyPadded(sBytes, 32);
  return out;
}

async function hmacSha256(
  keyBytes: Uint8Array<ArrayBuffer>,
  message: Uint8Array<ArrayBuffer>
): Promise<Uint8Array<ArrayBuffer>> {
  const effectiveKey =
    keyBytes.length > 0 ? keyBytes : new Uint8Array(new ArrayBuffer(32));
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    effectiveKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, message);
  return new Uint8Array(sig);
}

async function hkdfExtract(
  salt: Uint8Array<ArrayBuffer>,
  ikm: Uint8Array<ArrayBuffer>
): Promise<Uint8Array<ArrayBuffer>> {
  return hmacSha256(salt, ikm);
}

async function hkdfExpand(
  prk: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  length: number
): Promise<Uint8Array<ArrayBuffer>> {
  if (length > 32) {
    throw new Error('HKDF expand panjang > 32 byte tidak didukung.');
  }
  const input = concatUint8Arrays(info, new Uint8Array([0x01]));
  const block = await hmacSha256(prk, input);
  const out = new Uint8Array(new ArrayBuffer(length));
  out.set(block.subarray(0, length));
  return out;
}

/**
 * SSRF & malformed-URL check for browser PushSubscription endpoints.
 */
export function validatePushEndpointUrl(endpointRaw: string): {
  valid: boolean;
  reason?: string;
  url?: URL;
} {
  if (typeof endpointRaw !== 'string') {
    return { valid: false, reason: 'Endpoint push wajib berupa string.' };
  }
  const trimmed = endpointRaw.trim();
  if (!trimmed || trimmed.length > 2000) {
    return { valid: false, reason: 'Panjang endpoint push tidak valid.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'URL endpoint push tidak valid.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Endpoint push wajib menggunakan HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Endpoint push tidak boleh mengandung kredensial.' };
  }
  if (parsed.port && parsed.port !== '443') {
    return { valid: false, reason: 'Port endpoint push tidak diizinkan.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.startsWith('[') ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) ||
    !host.includes('.')
  ) {
    return { valid: false, reason: 'Host endpoint push tidak diizinkan.' };
  }
  return { valid: true, url: parsed };
}

export function validatePushSubscriptionInput(input: unknown): {
  valid: boolean;
  endpoint?: string;
  keys?: PushSubscriptionKeys;
  error?: string;
} {
  if (!input || typeof input !== 'object') {
    return { valid: false, error: 'Data subscription tidak valid.' };
  }
  const obj = input as Record<string, unknown>;
  const endpointRaw = typeof obj.endpoint === 'string' ? obj.endpoint.trim() : '';
  const urlCheck = validatePushEndpointUrl(endpointRaw);
  if (!urlCheck.valid) {
    return { valid: false, error: urlCheck.reason || 'Endpoint push tidak valid.' };
  }
  const rawKeys =
    obj.keys && typeof obj.keys === 'object'
      ? (obj.keys as Record<string, unknown>)
      : null;
  const p256dh = typeof rawKeys?.p256dh === 'string' ? rawKeys.p256dh.trim() : '';
  const auth = typeof rawKeys?.auth === 'string' ? rawKeys.auth.trim() : '';
  if (!p256dh || !auth) {
    return { valid: false, error: 'Kunci enkripsi push (p256dh & auth) wajib ada.' };
  }
  try {
    const p256Bytes = base64UrlToUint8Array(p256dh);
    const authBytes = base64UrlToUint8Array(auth);
    if (p256Bytes.length !== 65 || p256Bytes[0] !== 0x04) {
      return { valid: false, error: 'Kunci p256dh bukan titik P-256 uncompressed yang valid.' };
    }
    if (authBytes.length < 16) {
      return { valid: false, error: 'Kunci auth push terlalu pendek.' };
    }
  } catch {
    return { valid: false, error: 'Format kunci push tidak valid.' };
  }
  return {
    valid: true,
    endpoint: endpointRaw,
    keys: { p256dh, auth },
  };
}

export function isValidStoredVapidKeys(
  raw: unknown
): raw is VapidKeyPairStored {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Partial<VapidKeyPairStored>;
  if (typeof obj.publicKey !== 'string' || !obj.publicKey.trim()) return false;
  if (!obj.privateJwk || typeof obj.privateJwk !== 'object') return false;
  const jwk = obj.privateJwk as JsonWebKey;
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.d !== 'string') {
    return false;
  }
  try {
    const pubBytes = base64UrlToUint8Array(obj.publicKey);
    return pubBytes.length === 65 && pubBytes[0] === 0x04;
  } catch {
    return false;
  }
}

export async function generateVapidKeyPair(): Promise<VapidKeyPairStored> {
  const keyPair = (await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  )) as CryptoKeyPair;
  const publicRaw = new Uint8Array(
    (await crypto.subtle.exportKey('raw', keyPair.publicKey)) as ArrayBuffer
  );
  const privateJwk = (await crypto.subtle.exportKey(
    'jwk',
    keyPair.privateKey
  )) as JsonWebKey;
  return {
    publicKey: uint8ArrayToBase64Url(publicRaw),
    privateJwk,
    createdAt: new Date().toISOString(),
  };
}

async function createVapidJwt(params: {
  audienceOrigin: string;
  subject: string;
  privateJwk: JsonWebKey;
}): Promise<string> {
  const header = uint8ArrayToBase64Url(
    utf8Bytes(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  );
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;
  const payload = uint8ArrayToBase64Url(
    utf8Bytes(
      JSON.stringify({
        aud: params.audienceOrigin,
        exp,
        sub: params.subject,
      })
    )
  );
  const signingInput = `${header}.${payload}`;
  const signingKey = await crypto.subtle.importKey(
    'jwk',
    params.privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const rawSigBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    utf8Bytes(signingInput)
  );
  const rawSig = derEcdsaToRaw64(new Uint8Array(rawSigBuf));
  return `${signingInput}.${uint8ArrayToBase64Url(rawSig)}`;
}

/**
 * Encrypts a UTF-8 JSON payload per RFC 8291 (aes128gcm content coding).
 */
export async function encryptWebPushPayload(params: {
  p256dh: string;
  auth: string;
  plaintext: string;
}): Promise<Uint8Array<ArrayBuffer>> {
  const userPublicBytes = base64UrlToUint8Array(params.p256dh);
  const authSecretBytes = base64UrlToUint8Array(params.auth);

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    userPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );

  const ephemeralKeyPair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )) as CryptoKeyPair;

  const asPublicRaw = new Uint8Array(
    (await crypto.subtle.exportKey(
      'raw',
      ephemeralKeyPair.publicKey
    )) as ArrayBuffer
  );

  const ecdhParams = {
    name: 'ECDH',
    public: uaPublicKey,
  } as unknown as Parameters<typeof crypto.subtle.deriveBits>[0];

  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      ecdhParams,
      ephemeralKeyPair.privateKey,
      256
    )
  );

  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);

  // IKM = HKDF(salt = auth_secret, ikm = ecdh_secret, info = "WebPush: info\0" || ua_pub || as_pub, L=32)
  const prkKey = await hkdfExtract(authSecretBytes, sharedSecret);
  const keyInfo = concatUint8Arrays(
    utf8Bytes('WebPush: info\u0000'),
    userPublicBytes,
    asPublicRaw
  );
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  // CEK (16 bytes) & Nonce (12 bytes) from PRK = HKDF-Extract(salt, ikm)
  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(
    prk,
    utf8Bytes('Content-Encoding: aes128gcm\u0000'),
    16
  );
  const nonce = await hkdfExpand(
    prk,
    utf8Bytes('Content-Encoding: nonce\u0000'),
    12
  );

  // Record plaintext + final-record padding delimiter (0x02)
  const plaintextRecord = concatUint8Arrays(
    utf8Bytes(params.plaintext),
    new Uint8Array([0x02])
  );

  const aesKey = await crypto.subtle.importKey(
    'raw',
    cek,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, tagLength: 128 },
      aesKey,
      plaintextRecord
    )
  );

  // aes128gcm header: salt(16) || rs(uint32 BE = 4096)(4) || idlen(uint8 = 65)(1) || keyid(65)
  const rsBytes = new Uint8Array([0x00, 0x00, 0x10, 0x00]);
  const idLenBytes = new Uint8Array([asPublicRaw.length]);

  return concatUint8Arrays(salt, rsBytes, idLenBytes, asPublicRaw, ciphertext);
}

export async function sendWebPushNotification(params: {
  vapidKeys: VapidKeyPairStored;
  subscription: Pick<PushSubscriptionRecord, 'endpoint' | 'keys'>;
  payload: WebPushMessagePayload;
  subject?: string;
}): Promise<WebPushSendResult> {
  const { vapidKeys, subscription, payload } = params;
  const check = validatePushEndpointUrl(subscription.endpoint);
  if (!check.valid || !check.url) {
    return {
      endpoint: subscription.endpoint,
      ok: false,
      expired: true,
      error: check.reason || 'Endpoint push tidak valid.',
    };
  }

  try {
    const jwt = await createVapidJwt({
      audienceOrigin: check.url.origin,
      subject: params.subject || 'mailto:mataramit@astonhotelsinternational.com',
      privateJwk: vapidKeys.privateJwk,
    });

    const jsonText = JSON.stringify({
      ...payload,
      timestamp: payload.timestamp || new Date().toISOString(),
    });
    const encryptedBody = await encryptWebPushPayload({
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      plaintext: jsonText,
    });

    const headers: Record<string, string> = {
      Authorization: `vapid t=${jwt}, k=${vapidKeys.publicKey}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    };

    if (payload.tag) {
      const cleanTopic = payload.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
      if (cleanTopic) {
        headers.Topic = cleanTopic;
      }
    }

    const res = await fetch(subscription.endpoint, {
      method: 'POST',
      headers,
      body: encryptedBody,
    });

    if (res.status >= 200 && res.status < 300) {
      return { endpoint: subscription.endpoint, ok: true, status: res.status };
    }

    const errText = await res.text().catch(() => '');
    const lowerErr = errText.toLowerCase();
    const expired =
      res.status === 404 ||
      res.status === 410 ||
      ((res.status === 400 || res.status === 401 || res.status === 403) &&
        (lowerErr.includes('vapid') ||
          lowerErr.includes('notregistered') ||
          lowerErr.includes('invalidsubscription') ||
          lowerErr.includes('baddevicetoken') ||
          lowerErr.includes('unregistered')));
    return {
      endpoint: subscription.endpoint,
      ok: false,
      status: res.status,
      expired,
      error: errText ? `HTTP ${res.status}: ${errText.slice(0, 160)}` : `HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      endpoint: subscription.endpoint,
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal mengirim Web Push.',
    };
  }
}

export async function sendWebPushBroadcast(params: {
  vapidKeys: VapidKeyPairStored;
  subscriptions: PushSubscriptionRecord[];
  payload: WebPushMessagePayload;
  subject?: string;
}): Promise<{
  sentCount: number;
  failedCount: number;
  expiredEndpoints: string[];
  results: WebPushSendResult[];
}> {
  if (params.subscriptions.length === 0) {
    return { sentCount: 0, failedCount: 0, expiredEndpoints: [], results: [] };
  }

  // Deduplicate by endpoint so a user with multiple redundant entries gets 1 notification per device
  const uniqueSubs = Array.from(
    new Map(params.subscriptions.map((s) => [s.endpoint, s])).values()
  );

  const results = await Promise.all(
    uniqueSubs.map((sub) =>
      sendWebPushNotification({
        vapidKeys: params.vapidKeys,
        subscription: sub,
        payload: params.payload,
        subject: params.subject,
      })
    )
  );

  const expiredEndpoints: string[] = [];
  let sentCount = 0;
  let failedCount = 0;
  for (const r of results) {
    if (r.ok) {
      sentCount++;
    } else {
      failedCount++;
      if (r.expired) {
        expiredEndpoints.push(r.endpoint);
      }
    }
  }

  return { sentCount, failedCount, expiredEndpoints, results };
}

export interface PushTargetUserLike {
  authType?: 'staff' | string;
  email: string;
  username?: string;
  department?: string;
  isDepartmentAdmin?: boolean;
  isActive: boolean;
  isOwner: boolean;
  permissions: string[];
}

export function normalizeDepartmentAlias(raw?: string): string {
  const clean = (raw || '')
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!clean) return '';
  if (clean === 'fo' || clean === 'front office' || clean === 'frontoffice') {
    return 'front office';
  }
  if (clean === 'hk' || clean === 'housekeeping' || clean === 'house keeping') {
    return 'housekeeping';
  }
  if (clean === 'eng' || clean === 'engineering' || clean === 'maintenance') {
    return 'engineering';
  }
  if (
    clean === 'it' ||
    clean === 'information technology' ||
    clean === 'edp'
  ) {
    return 'it';
  }
  if (
    clean === 'hr' ||
    clean === 'hrd' ||
    clean === 'human resources' ||
    clean === 'human resource'
  ) {
    return 'hr';
  }
  if (
    clean === 'fbs' ||
    clean === 'f and b service' ||
    clean === 'fb service' ||
    clean === 'food and beverage service'
  ) {
    return 'f and b service';
  }
  if (
    clean === 'fbp' ||
    clean === 'f and b product' ||
    clean === 'fb product' ||
    clean === 'kitchen' ||
    clean === 'culinary'
  ) {
    return 'f and b product';
  }
  if (clean === 'f and b' || clean === 'fb') {
    return 'f and b';
  }
  if (clean === 'sales' || clean === 'sales and marketing' || clean === 'marketing') {
    return 'sales and marketing';
  }
  if (clean === 'acc' || clean === 'accounting' || clean === 'finance') {
    return 'accounting';
  }
  if (clean === 'sec' || clean === 'security') {
    return 'security';
  }
  return clean;
}

export function doesDepartmentMatch(a?: string, b?: string): boolean {
  const na = normalizeDepartmentAlias(a);
  const nb = normalizeDepartmentAlias(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if ((na === 'f and b' && nb.startsWith('f and b')) || (nb === 'f and b' && na.startsWith('f and b'))) {
    return true;
  }
  return false;
}

export function getPushActorKey(user: {
  authType?: 'staff' | string;
  email?: string;
  username?: string;
}): string {
  if (user.username && user.username.trim()) {
    return `staff:${user.username.trim().toLowerCase()}`;
  }
  return `staff:${(user.email || '').trim().toLowerCase()}`;
}

export function selectMatchingPushSubscriptions<T extends PushTargetUserLike>(
  users: T[],
  subscriptions: PushSubscriptionRecord[],
  predicate: (user: T, actorKey: string) => boolean,
  excludeActorKey?: string
): PushSubscriptionRecord[] {
  if (!subscriptions.length || !users.length) return [];
  const targetKeys = new Set<string>();
  const excluded = excludeActorKey ? excludeActorKey.trim().toLowerCase() : '';
  for (const user of users) {
    if (!user.isActive) continue;
    const key = getPushActorKey(user);
    if (excluded && key === excluded) continue;
    if (predicate(user, key)) {
      targetKeys.add(key);
    }
  }
  if (targetKeys.size === 0) return [];
  return subscriptions.filter((sub) => targetKeys.has(sub.actorKey));
}

