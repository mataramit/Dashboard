const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const DERIVED_KEY_BITS = 256;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim().toLowerCase();
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-f]+$/.test(clean)) {
    return new Uint8Array(new ArrayBuffer(0));
  }
  const out = new Uint8Array(new ArrayBuffer(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function getWebCrypto(): Crypto {
  return crypto;
}

export function generateRandomSaltHex(byteLength = SALT_BYTES): string {
  const bytes = new Uint8Array(byteLength);
  getWebCrypto().getRandomValues(bytes);
  return toHex(bytes);
}

export async function hashPasswordPbkdf2(
  password: string,
  saltHex?: string
): Promise<{ saltHex: string; hashHex: string }> {
  const salt = saltHex || generateRandomSaltHex(SALT_BYTES);
  const saltBytes = fromHex(salt);
  if (saltBytes.length === 0) {
    throw new Error('Salt password tidak valid.');
  }

  const encoder = new TextEncoder();
  const webCrypto = getWebCrypto();
  const baseKey = await webCrypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derivedBits = await webCrypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    DERIVED_KEY_BITS
  );

  return {
    saltHex: salt,
    hashHex: toHex(new Uint8Array(derivedBits)),
  };
}

export async function verifyPasswordPbkdf2(
  password: string,
  saltHex: string,
  expectedHashHex: string
): Promise<boolean> {
  if (!password || !saltHex || !expectedHashHex) return false;
  try {
    const { hashHex } = await hashPasswordPbkdf2(password, saltHex);
    const a = fromHex(hashHex);
    const b = fromHex(expectedHashHex);
    if (a.length === 0 || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= a[i] ^ b[i];
    }
    return diff === 0;
  } catch {
    return false;
  }
}
