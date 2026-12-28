// Shared WebAuthn (Passkey) & Android Keystore ECDSA biometric verification helpers
// Compatible with both Node.js 22+ and Cloudflare Workers (Web Crypto API only, zero extra deps).

export type BiometricMode = 'webauthn' | 'android-native';
export type BiometricAlgorithm = 'ES256' | 'RS256';

export interface BiometricCredentialRecord {
  id: string; // base64url credentialId (WebAuthn) or device credentialId (Android)
  mode: BiometricMode;
  alg: BiometricAlgorithm;
  publicKeySpki: string; // base64url-encoded DER SubjectPublicKeyInfo
  signCount: number;
  deviceLabel: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface PublicBiometricCredential {
  id: string;
  mode: BiometricMode;
  alg: BiometricAlgorithm;
  deviceLabel: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface BiometricChallengeRecord {
  id: string;
  challenge: string; // base64url random 32 bytes
  purpose: 'register' | 'login';
  rpId: string;
  origin: string;
  userId?: string;
  createdAt: number;
  expiresAt: number;
}

export interface WebAuthnRpInfo {
  rpId: string;
  origin: string;
  isAllowed: boolean;
}

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_PENDING_CHALLENGES = 500;
const MAX_COSE_BYTES = 16 * 1024;
const MAX_CREDENTIALS_PER_USER = 10;

export const MAX_BIOMETRIC_CREDENTIALS_PER_USER = MAX_CREDENTIALS_PER_USER;

export function toPublicBiometricCredential(
  rec: BiometricCredentialRecord
): PublicBiometricCredential {
  return {
    id: rec.id,
    mode: rec.mode,
    alg: rec.alg,
    deviceLabel: rec.deviceLabel,
    createdAt: rec.createdAt,
    lastUsedAt: rec.lastUsedAt,
  };
}

export function sanitizeDeviceLabel(raw: unknown, fallback = 'Perangkat ini'): string {
  if (typeof raw !== 'string') return fallback;
  const clean = raw
    .replace(/[\r\n\t\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return clean || fallback;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array {
  const clean = (input || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  if (!clean || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) {
    throw new Error('Format base64url tidak valid.');
  }
  const padLen = (4 - (clean.length % 4)) % 4;
  const padded = clean + '='.repeat(padLen);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function deriveWebAuthnRpInfo(
  originHeader: string | null | undefined,
  hostHeader: string | null | undefined
): WebAuthnRpInfo {
  const rawOrigin = (originHeader || '').trim();
  const rawHost = (hostHeader || '').trim();

  let origin = '';
  let rpId = '';

  if (rawOrigin && rawOrigin !== 'null') {
    try {
      const parsed = new URL(rawOrigin);
      const isLocal =
        parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
      if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLocal)) {
        origin = parsed.origin;
        rpId = parsed.hostname.toLowerCase();
      }
    } catch {
      return { rpId: '', origin: '', isAllowed: false };
    }
  } else if (rawHost) {
    const cleanHost = rawHost.split(',')[0].trim();
    const hostname = cleanHost.replace(/:\d+$/, '').toLowerCase();
    const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
    if (hostname) {
      rpId = hostname;
      origin = `${isLocal ? 'http' : 'https'}://${cleanHost}`;
    }
  }

  return {
    rpId,
    origin,
    isAllowed: Boolean(rpId && origin),
  };
}

export class BiometricChallengeStore {
  private readonly items = new Map<string, BiometricChallengeRecord>();

  private prune(now = Date.now()): void {
    for (const [key, val] of this.items.entries()) {
      if (val.expiresAt <= now) {
        this.items.delete(key);
      }
    }
    while (this.items.size >= MAX_PENDING_CHALLENGES) {
      const firstKey = this.items.keys().next().value;
      if (!firstKey) break;
      this.items.delete(firstKey);
    }
  }

  issue(params: {
    purpose: 'register' | 'login';
    rpId: string;
    origin: string;
    userId?: string;
  }): BiometricChallengeRecord {
    const now = Date.now();
    this.prune(now);

    const idBytes = new Uint8Array(18);
    const challengeBytes = new Uint8Array(32);
    crypto.getRandomValues(idBytes);
    crypto.getRandomValues(challengeBytes);

    const record: BiometricChallengeRecord = {
      id: bytesToBase64Url(idBytes),
      challenge: bytesToBase64Url(challengeBytes),
      purpose: params.purpose,
      rpId: params.rpId,
      origin: params.origin,
      userId: params.userId,
      createdAt: now,
      expiresAt: now + CHALLENGE_TTL_MS,
    };
    this.items.set(record.id, record);
    return record;
  }

  /**
   * Atomically retrieves and deletes a challenge so it can never be replayed.
   */
  consume(
    challengeId: string,
    expectedPurpose: 'register' | 'login',
    expectedUserId?: string
  ): BiometricChallengeRecord {
    const now = Date.now();
    this.prune(now);

    const cleanId = (challengeId || '').trim();
    const record = this.items.get(cleanId);
    // Delete immediately regardless of validation outcome to prevent replay
    if (cleanId) {
      this.items.delete(cleanId);
    }

    if (!record) {
      throw new Error('Sesi tantangan biometrik tidak ditemukan atau sudah kedaluwarsa. Coba lagi.');
    }
    if (record.expiresAt <= now) {
      throw new Error('Sesi tantangan biometrik sudah kedaluwarsa. Coba lagi.');
    }
    if (record.purpose !== expectedPurpose) {
      throw new Error('Tujuan tantangan biometrik tidak sesuai.');
    }
    if (expectedUserId && record.userId !== expectedUserId) {
      throw new Error('Tantangan biometrik tidak cocok dengan akun Anda.');
    }
    return record;
  }
}

// ============================================================================
// Minimal safe CBOR decoder for WebAuthn attestationObject & COSE public keys
// ============================================================================
type CborValue =
  | number
  | boolean
  | null
  | string
  | Uint8Array
  | CborValue[]
  | Map<number | string, CborValue>;

class CborReader {
  private offset = 0;

  constructor(private readonly buf: Uint8Array) {}

  get position(): number {
    return this.offset;
  }

  private readByte(): number {
    if (this.offset >= this.buf.length) {
      throw new Error('Data CBOR terpotong.');
    }
    const b = this.buf[this.offset];
    this.offset += 1;
    return b;
  }

  private readBytes(count: number): Uint8Array {
    if (count < 0 || this.offset + count > this.buf.length) {
      throw new Error('Panjang data CBOR melebihi batas.');
    }
    const slice = this.buf.slice(this.offset, this.offset + count);
    this.offset += count;
    return slice;
  }

  private readLength(additional: number): number {
    if (additional < 24) return additional;
    if (additional === 24) return this.readByte();
    if (additional === 25) {
      const b = this.readBytes(2);
      return (b[0] << 8) | b[1];
    }
    if (additional === 26) {
      const b = this.readBytes(4);
      return ((b[0] << 24) >>> 0) + (b[1] << 16) + (b[2] << 8) + b[3];
    }
    throw new Error('Panjang CBOR tidak didukung.');
  }

  readItem(depth = 0): CborValue {
    if (depth > 8) {
      throw new Error('Struktur CBOR terlalu dalam.');
    }
    const initial = this.readByte();
    const major = initial >> 5;
    const additional = initial & 0x1f;

    if (major === 0) {
      return this.readLength(additional);
    }
    if (major === 1) {
      return -1 - this.readLength(additional);
    }
    if (major === 2) {
      const len = this.readLength(additional);
      if (len > MAX_COSE_BYTES) {
        throw new Error('Ukuran byte string CBOR terlalu besar.');
      }
      return this.readBytes(len);
    }
    if (major === 3) {
      const len = this.readLength(additional);
      if (len > MAX_COSE_BYTES) {
        throw new Error('Ukuran teks CBOR terlalu besar.');
      }
      return new TextDecoder().decode(this.readBytes(len));
    }
    if (major === 4) {
      const len = this.readLength(additional);
      if (len > 256) throw new Error('Array CBOR terlalu besar.');
      const arr: CborValue[] = [];
      for (let i = 0; i < len; i += 1) {
        arr.push(this.readItem(depth + 1));
      }
      return arr;
    }
    if (major === 5) {
      const len = this.readLength(additional);
      if (len > 256) throw new Error('Map CBOR terlalu besar.');
      const map = new Map<number | string, CborValue>();
      for (let i = 0; i < len; i += 1) {
        const key = this.readItem(depth + 1);
        const val = this.readItem(depth + 1);
        if (typeof key === 'number' || typeof key === 'string') {
          map.set(key, val);
        }
      }
      return map;
    }
    if (major === 7) {
      if (additional === 20) return false;
      if (additional === 21) return true;
      if (additional === 22 || additional === 23) return null;
      throw new Error('Nilai primitif CBOR tidak didukung.');
    }
    throw new Error('Tipe CBOR tidak didukung.');
  }
}

// ============================================================================
// ASN.1 DER helpers (COSE -> SPKI & DER ECDSA sig -> IEEE P1363 raw r||s)
// ============================================================================
function derLen(length: number): Uint8Array {
  if (length < 0x80) return new Uint8Array([length]);
  if (length < 0x100) return new Uint8Array([0x81, length]);
  return new Uint8Array([0x82, (length >> 8) & 0xff, length & 0xff]);
}

function derWrap(tag: number, ...parts: Uint8Array[]): Uint8Array {
  const contentLen = parts.reduce((sum, p) => sum + p.length, 0);
  const lenBytes = derLen(contentLen);
  const out = new Uint8Array(1 + lenBytes.length + contentLen);
  out[0] = tag;
  out.set(lenBytes, 1);
  let pos = 1 + lenBytes.length;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function derUnsignedInt(raw: Uint8Array): Uint8Array {
  let start = 0;
  while (start < raw.length - 1 && raw[start] === 0) start += 1;
  const trimmed = raw.slice(start);
  if (trimmed[0] & 0x80) {
    const padded = new Uint8Array(trimmed.length + 1);
    padded[0] = 0x00;
    padded.set(trimmed, 1);
    return derWrap(0x02, padded);
  }
  return derWrap(0x02, trimmed);
}

function encodeSpkiFromCoseP256(x: Uint8Array, y: Uint8Array): Uint8Array {
  if (x.length !== 32 || y.length !== 32) {
    throw new Error('Koordinat kunci publik P-256 tidak valid.');
  }
  // AlgorithmIdentifier: id-ecPublicKey (1.2.840.10045.2.1), prime256v1 (1.2.840.10045.3.1.7)
  const algId = new Uint8Array([
    0x30, 0x13,
    0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
    0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07,
  ]);
  const point = new Uint8Array(1 + 32 + 32);
  point[0] = 0x04;
  point.set(x, 1);
  point.set(y, 33);
  const bitString = new Uint8Array(1 + point.length);
  bitString[0] = 0x00;
  bitString.set(point, 1);
  return derWrap(0x30, algId, derWrap(0x03, bitString));
}

function encodeSpkiFromCoseRsa(n: Uint8Array, e: Uint8Array): Uint8Array {
  if (n.length < 256 || e.length < 1) {
    throw new Error('Panjang kunci publik RSA tidak valid.');
  }
  // AlgorithmIdentifier: rsaEncryption (1.2.840.113549.1.1.1), NULL
  const algId = new Uint8Array([
    0x30, 0x0d,
    0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01,
    0x05, 0x00,
  ]);
  const rsaKey = derWrap(0x30, derUnsignedInt(n), derUnsignedInt(e));
  const bitString = new Uint8Array(1 + rsaKey.length);
  bitString[0] = 0x00;
  bitString.set(rsaKey, 1);
  return derWrap(0x30, algId, derWrap(0x03, bitString));
}

function ecdsaDerToRawP1363(sig: Uint8Array, coordLen = 32): Uint8Array {
  // Already IEEE P1363 raw signature
  if (sig.length === coordLen * 2) {
    return sig;
  }
  let pos = 0;
  if (sig.length < 8 || sig[pos++] !== 0x30) {
    throw new Error('Tanda tangan ECDSA tidak valid.');
  }
  let seqLen = sig[pos++];
  if (seqLen & 0x80) {
    const lenBytes = seqLen & 0x7f;
    if (lenBytes === 0 || pos + lenBytes > sig.length) {
      throw new Error('Header panjang tanda tangan ECDSA tidak valid.');
    }
    seqLen = 0;
    for (let i = 0; i < lenBytes; i += 1) {
      seqLen = (seqLen << 8) | sig[pos++];
    }
  }
  if (pos + seqLen > sig.length) {
    throw new Error('Panjang tanda tangan ECDSA tidak valid.');
  }
  const readInt = (): Uint8Array => {
    if (pos + 2 > sig.length || sig[pos++] !== 0x02) {
      throw new Error('Komponen tanda tangan ECDSA tidak valid.');
    }
    const len = sig[pos++];
    if (len === 0 || pos + len > sig.length) {
      throw new Error('Panjang komponen ECDSA tidak valid.');
    }
    const slice = sig.slice(pos, pos + len);
    pos += len;
    const out = new Uint8Array(coordLen);
    let srcStart = 0;
    while (srcStart < slice.length - 1 && slice[srcStart] === 0) srcStart += 1;
    const trimmed = slice.slice(srcStart);
    if (trimmed.length > coordLen) {
      throw new Error('Ukuran komponen ECDSA melebihi batas.');
    }
    out.set(trimmed, coordLen - trimmed.length);
    return out;
  };
  const r = readInt();
  const s = readInt();
  const raw = new Uint8Array(coordLen * 2);
  raw.set(r, 0);
  raw.set(s, coordLen);
  return raw;
}

function parseCosePublicKey(
  coseMap: Map<number | string, CborValue>
): { alg: BiometricAlgorithm; spki: Uint8Array } {
  const kty = coseMap.get(1);
  const alg = coseMap.get(3);

  // EC2 ES256 (P-256)
  if (kty === 2 && alg === -7) {
    const crv = coseMap.get(-1);
    const x = coseMap.get(-2);
    const y = coseMap.get(-3);
    if (crv !== 1 || !(x instanceof Uint8Array) || !(y instanceof Uint8Array)) {
      throw new Error('Kunci biometrik ES256 tidak valid.');
    }
    return { alg: 'ES256', spki: encodeSpkiFromCoseP256(x, y) };
  }

  // RSA RS256
  if (kty === 3 && alg === -257) {
    const n = coseMap.get(-1);
    const e = coseMap.get(-2);
    if (!(n instanceof Uint8Array) || !(e instanceof Uint8Array)) {
      throw new Error('Kunci biometrik RS256 tidak valid.');
    }
    return { alg: 'RS256', spki: encodeSpkiFromCoseRsa(n, e) };
  }

  throw new Error('Algoritma kunci biometrik tidak didukung. Gunakan sidik jari / Passkey standar.');
}

interface ParsedAuthData {
  rpIdHash: Uint8Array;
  flags: number;
  signCount: number;
  credentialId?: Uint8Array;
  coseKey?: Map<number | string, CborValue>;
}

function parseAuthenticatorData(
  authData: Uint8Array,
  expectAttestedCredential: boolean
): ParsedAuthData {
  if (authData.length < 37) {
    throw new Error('AuthenticatorData WebAuthn terlalu pendek.');
  }
  const rpIdHash = authData.slice(0, 32);
  const flags = authData[32];
  const signCount =
    ((authData[33] << 24) >>> 0) +
    (authData[34] << 16) +
    (authData[35] << 8) +
    authData[36];

  const hasAtFlag = (flags & 0x40) !== 0;
  if (!expectAttestedCredential) {
    return { rpIdHash, flags, signCount };
  }
  if (!hasAtFlag || authData.length < 55) {
    throw new Error('Data kredensial biometrik tidak lengkap.');
  }

  // Skip 16-byte AAGUID at offset 37..53
  const credIdLen = (authData[53] << 8) | authData[54];
  const credIdStart = 55;
  const credIdEnd = credIdStart + credIdLen;
  if (credIdLen === 0 || credIdEnd > authData.length) {
    throw new Error('ID kredensial biometrik tidak valid.');
  }
  const credentialId = authData.slice(credIdStart, credIdEnd);

  const coseReader = new CborReader(authData.slice(credIdEnd));
  const coseItem = coseReader.readItem(0);
  if (!(coseItem instanceof Map)) {
    throw new Error('Format kunci publik COSE tidak valid.');
  }

  return {
    rpIdHash,
    flags,
    signCount,
    credentialId,
    coseKey: coseItem,
  };
}

function parseClientDataJson(
  clientDataBytes: Uint8Array,
  expectedType: 'webauthn.create' | 'webauthn.get',
  expectedChallenge: string,
  expectedOrigin: string
): void {
  let parsed: { type?: unknown; challenge?: unknown; origin?: unknown };
  try {
    parsed = JSON.parse(new TextDecoder().decode(clientDataBytes)) as {
      type?: unknown;
      challenge?: unknown;
      origin?: unknown;
    };
  } catch {
    throw new Error('clientDataJSON WebAuthn tidak valid.');
  }
  if (parsed.type !== expectedType) {
    throw new Error('Tipe respons WebAuthn tidak sesuai.');
  }
  if (typeof parsed.challenge !== 'string' || parsed.challenge !== expectedChallenge) {
    throw new Error('Tantangan biometrik tidak cocok.');
  }
  if (typeof parsed.origin !== 'string' || parsed.origin !== expectedOrigin) {
    throw new Error('Origin perangkat tidak cocok dengan server.');
  }
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(bytes));
  return new Uint8Array(digest);
}

async function importPublicKey(
  spkiBase64Url: string,
  alg: BiometricAlgorithm
): Promise<CryptoKey> {
  const spkiBytes = base64UrlToBytes(spkiBase64Url);
  if (alg === 'ES256') {
    return crypto.subtle.importKey(
      'spki',
      toArrayBuffer(spkiBytes),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
  }
  return crypto.subtle.importKey(
    'spki',
    toArrayBuffer(spkiBytes),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
}

async function verifySignatureWithKey(
  key: CryptoKey,
  alg: BiometricAlgorithm,
  signatureBytes: Uint8Array,
  signedPayload: Uint8Array
): Promise<boolean> {
  if (alg === 'ES256') {
    const rawSig = ecdsaDerToRawP1363(signatureBytes, 32);
    return crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      toArrayBuffer(rawSig),
      toArrayBuffer(signedPayload)
    );
  }
  return crypto.subtle.verify(
    { name: 'RSASSA-PKCS1-v1_5' },
    key,
    toArrayBuffer(signatureBytes),
    toArrayBuffer(signedPayload)
  );
}

// ============================================================================
// Public verification entry points
// ============================================================================
export async function verifyWebAuthnRegistration(params: {
  challenge: BiometricChallengeRecord;
  clientDataJSON: string;
  attestationObject: string;
  credentialId: string;
  deviceLabel?: string;
}): Promise<BiometricCredentialRecord> {
  const clientDataBytes = base64UrlToBytes(params.clientDataJSON);
  parseClientDataJson(
    clientDataBytes,
    'webauthn.create',
    params.challenge.challenge,
    params.challenge.origin
  );

  const attBytes = base64UrlToBytes(params.attestationObject);
  const attDecoded = new CborReader(attBytes).readItem(0);
  if (!(attDecoded instanceof Map)) {
    throw new Error('AttestationObject WebAuthn tidak valid.');
  }
  const authData = attDecoded.get('authData');
  if (!(authData instanceof Uint8Array)) {
    throw new Error('AuthenticatorData tidak ditemukan dalam attestation.');
  }

  const parsed = parseAuthenticatorData(authData, true);
  const expectedRpHash = await sha256(utf8Bytes(params.challenge.rpId));
  if (!bytesEqual(parsed.rpIdHash, expectedRpHash)) {
    throw new Error('Domain RP ID biometrik tidak cocok.');
  }

  const userPresent = (parsed.flags & 0x01) !== 0;
  const userVerified = (parsed.flags & 0x04) !== 0;
  if (!userPresent || !userVerified) {
    throw new Error('Verifikasi sidik jari/biometrik diperlukan.');
  }

  if (!parsed.credentialId || !parsed.coseKey) {
    throw new Error('Kredensial biometrik tidak ditemukan.');
  }

  const parsedCredId = bytesToBase64Url(parsed.credentialId);
  if (params.credentialId && params.credentialId !== parsedCredId) {
    throw new Error('ID kredensial biometrik tidak konsisten.');
  }

  const { alg, spki } = parseCosePublicKey(parsed.coseKey);
  const spkiB64 = bytesToBase64Url(spki);
  // Sanity-import key to ensure valid ASN.1 SPKI structure
  await importPublicKey(spkiB64, alg);

  return {
    id: parsedCredId,
    mode: 'webauthn',
    alg,
    publicKeySpki: spkiB64,
    signCount: parsed.signCount,
    deviceLabel: sanitizeDeviceLabel(params.deviceLabel, 'Browser / HP'),
    createdAt: new Date().toISOString(),
  };
}

export async function verifyWebAuthnAssertion(params: {
  challenge: BiometricChallengeRecord;
  credential: BiometricCredentialRecord;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}): Promise<{ nextSignCount: number }> {
  if (params.credential.mode !== 'webauthn') {
    throw new Error('Metode biometrik tidak cocok.');
  }

  const clientDataBytes = base64UrlToBytes(params.clientDataJSON);
  parseClientDataJson(
    clientDataBytes,
    'webauthn.get',
    params.challenge.challenge,
    params.challenge.origin
  );

  const authDataBytes = base64UrlToBytes(params.authenticatorData);
  const parsed = parseAuthenticatorData(authDataBytes, false);

  const expectedRpHash = await sha256(utf8Bytes(params.challenge.rpId));
  if (!bytesEqual(parsed.rpIdHash, expectedRpHash)) {
    throw new Error('Domain RP ID biometrik tidak cocok.');
  }

  const userPresent = (parsed.flags & 0x01) !== 0;
  const userVerified = (parsed.flags & 0x04) !== 0;
  if (!userPresent || !userVerified) {
    throw new Error('Verifikasi sidik jari/biometrik diperlukan.');
  }

  if (
    params.credential.signCount > 0 &&
    parsed.signCount > 0 &&
    parsed.signCount <= params.credential.signCount
  ) {
    throw new Error('Perangkat biometrik terdeteksi tidak valid. Daftarkan ulang sidik jari Anda.');
  }

  const clientDataHash = await sha256(clientDataBytes);
  const signedPayload = new Uint8Array(authDataBytes.length + clientDataHash.length);
  signedPayload.set(authDataBytes, 0);
  signedPayload.set(clientDataHash, authDataBytes.length);

  const signatureBytes = base64UrlToBytes(params.signature);
  const key = await importPublicKey(
    params.credential.publicKeySpki,
    params.credential.alg
  );
  const ok = await verifySignatureWithKey(
    key,
    params.credential.alg,
    signatureBytes,
    signedPayload
  );
  if (!ok) {
    throw new Error('Verifikasi tanda tangan biometrik gagal.');
  }

  return {
    nextSignCount: Math.max(params.credential.signCount, parsed.signCount),
  };
}

export async function verifyAndroidNativeRegistration(params: {
  challenge: BiometricChallengeRecord;
  credentialId: string;
  publicKeySpki: string;
  signature: string;
  deviceLabel?: string;
}): Promise<BiometricCredentialRecord> {
  const cleanId = (params.credentialId || '').trim();
  if (!cleanId || cleanId.length < 16 || cleanId.length > 160 || !/^[A-Za-z0-9_-]+$/.test(cleanId)) {
    throw new Error('ID perangkat biometrik tidak valid.');
  }
  const spkiBytes = base64UrlToBytes(params.publicKeySpki);
  if (spkiBytes.length < 60 || spkiBytes.length > 200) {
    throw new Error('Kunci publik perangkat tidak valid.');
  }
  const normalizedSpki = bytesToBase64Url(spkiBytes);
  const key = await importPublicKey(normalizedSpki, 'ES256');
  const sigBytes = base64UrlToBytes(params.signature);
  const challengeBytes = base64UrlToBytes(params.challenge.challenge);

  const ok = await verifySignatureWithKey(key, 'ES256', sigBytes, challengeBytes);
  if (!ok) {
    throw new Error('Bukti sidik jari perangkat Android tidak valid.');
  }

  return {
    id: cleanId,
    mode: 'android-native',
    alg: 'ES256',
    publicKeySpki: normalizedSpki,
    signCount: 0,
    deviceLabel: sanitizeDeviceLabel(params.deviceLabel, 'Aplikasi Android'),
    createdAt: new Date().toISOString(),
  };
}

export async function verifyAndroidNativeAssertion(params: {
  challenge: BiometricChallengeRecord;
  credential: BiometricCredentialRecord;
  signature: string;
}): Promise<void> {
  if (params.credential.mode !== 'android-native') {
    throw new Error('Metode biometrik tidak cocok.');
  }
  const key = await importPublicKey(params.credential.publicKeySpki, 'ES256');
  const sigBytes = base64UrlToBytes(params.signature);
  const challengeBytes = base64UrlToBytes(params.challenge.challenge);

  const ok = await verifySignatureWithKey(key, 'ES256', sigBytes, challengeBytes);
  if (!ok) {
    throw new Error('Verifikasi sidik jari gagal.');
  }
}
