const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function arrayBufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface EcdhIdentity {
  keyPair: CryptoKeyPair;
  publicKeyJwk: JsonWebKey;
}

export async function generateEcdhIdentity(): Promise<EcdhIdentity> {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey']
  );
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  return { keyPair, publicKeyJwk };
}

export async function deriveSharedSessionKey(
  localPrivateKey: CryptoKey,
  localPublicKeyJwk: JsonWebKey,
  remotePublicKeyJwk: JsonWebKey
): Promise<{ aesKey: CryptoKey; safetyFingerprint: string }> {
  const remotePublicKey = await crypto.subtle.importKey(
    'jwk',
    remotePublicKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const aesKey = await crypto.subtle.deriveKey(
    { name: 'ECDH', public: remotePublicKey },
    localPrivateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  const pairTokens = [
    `${localPublicKeyJwk.x ?? ''}.${localPublicKeyJwk.y ?? ''}`,
    `${remotePublicKeyJwk.x ?? ''}.${remotePublicKeyJwk.y ?? ''}`,
  ].sort();

  const digest = await crypto.subtle.digest(
    'SHA-256',
    textEncoder.encode(pairTokens.join('|'))
  );
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 6)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('');

  const safetyFingerprint = `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
  return { aesKey, safetyFingerprint };
}

export async function encryptBytes(
  aesKey: CryptoKey,
  data: Uint8Array
): Promise<{ ivB64: string; cipherB64: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plainCopy = new Uint8Array(data.byteLength);
  plainCopy.set(data);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    plainCopy
  );
  return {
    ivB64: arrayBufferToBase64(iv),
    cipherB64: arrayBufferToBase64(encrypted),
  };
}

export async function decryptBytes(
  aesKey: CryptoKey,
  ivB64: string,
  cipherB64: string
): Promise<Uint8Array> {
  const iv = base64ToUint8Array(ivB64);
  const ivCopy = new Uint8Array(iv.byteLength);
  ivCopy.set(iv);
  const cipher = base64ToUint8Array(cipherB64);
  const cipherCopy = new Uint8Array(cipher.byteLength);
  cipherCopy.set(cipher);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivCopy },
    aesKey,
    cipherCopy
  );
  return new Uint8Array(decrypted);
}

export async function encryptJson(
  aesKey: CryptoKey,
  payload: unknown
): Promise<{ ivB64: string; cipherB64: string }> {
  const bytes = textEncoder.encode(JSON.stringify(payload));
  return encryptBytes(aesKey, bytes);
}

export async function decryptJson<T = unknown>(
  aesKey: CryptoKey,
  ivB64: string,
  cipherB64: string
): Promise<T> {
  const bytes = await decryptBytes(aesKey, ivB64, cipherB64);
  return JSON.parse(textDecoder.decode(bytes)) as T;
}

export async function computeSha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const view = data instanceof Uint8Array ? data : new Uint8Array(data);
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  const hash = await crypto.subtle.digest('SHA-256', copy);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
