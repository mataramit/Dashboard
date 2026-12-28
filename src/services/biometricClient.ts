import {
  getAuthHeaders,
  setInMemoryAuthToken,
  type AuthUserSession,
  type SessionStatusResponse,
} from './authClient';

export const BIOMETRIC_HINT_STORAGE_KEY = 'aston_biometric_hint_v1';

export type BiometricMode = 'webauthn' | 'android-native';

export interface BiometricDeviceRecord {
  id: string;
  mode: BiometricMode;
  alg: 'ES256' | 'RS256';
  deviceLabel: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface StoredBiometricHint {
  mode: BiometricMode;
  credentialId: string;
  username: string;
  displayName: string;
  alias?: string;
}

export interface BiometricSupportInfo {
  supported: boolean;
  mode: BiometricMode | null;
  deviceLabel: string;
  reason?: string;
}

interface AndroidBiometricBridge {
  isBiometricSupported?: () => boolean;
  getBiometricStatusJson?: () => string;
  saveBiometricHint?: (
    credentialId: string,
    username: string,
    displayName: string,
    alias: string
  ) => void;
  clearBiometricEnrollment?: (deleteKey: boolean) => void;
  startBiometricEnroll?: (
    challengeBase64Url: string,
    alias: string,
    title: string,
    subtitle: string
  ) => void;
  startBiometricSign?: (
    challengeBase64Url: string,
    alias: string,
    title: string,
    subtitle: string
  ) => void;
}

interface AndroidBiometricResultDetail {
  ok: boolean;
  cancelled?: boolean;
  error?: string;
  signature?: string;
  alias?: string;
  deviceModel?: string;
  publicKeySpki?: string;
}

function getAndroidBridge(): AndroidBiometricBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (
    window as unknown as { AstonAndroidWifi?: AndroidBiometricBridge }
  ).AstonAndroidWifi;
  if (
    bridge &&
    typeof bridge.isBiometricSupported === 'function' &&
    typeof bridge.startBiometricEnroll === 'function' &&
    typeof bridge.startBiometricSign === 'function'
  ) {
    return bridge;
  }
  return null;
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBuffer(base64url: string): ArrayBuffer {
  const clean = (base64url || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (clean.length % 4)) % 4;
  const binary = atob(clean + '='.repeat(padLen));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out.buffer;
}

function utf8ToBuffer(text: string): ArrayBuffer {
  return new TextEncoder().encode(text).buffer;
}

function generateRandomId(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return bufferToBase64Url(bytes.buffer);
}

function inferBrowserDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Perangkat Ini';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone (Face ID / Touch ID)';
  if (/iPad/i.test(ua)) return 'iPad (Biometrik)';
  if (/Android/i.test(ua)) {
    const modelMatch = ua.match(/Android [^;]+;\s*([^)]+)\)/i);
    const model = modelMatch?.[1]?.split('Build')[0]?.trim();
    return model ? `HP Android (${model.slice(0, 40)})` : 'HP Android';
  }
  if (/Mac OS X/i.test(ua)) return 'Mac (Touch ID)';
  if (/Windows/i.test(ua)) return 'Windows Hello';
  return 'Browser / Perangkat Ini';
}

export function getStoredBiometricHint(): StoredBiometricHint | null {
  if (typeof window === 'undefined') return null;

  // Prefer native Android SharedPreferences hint when running inside APK
  const bridge = getAndroidBridge();
  if (bridge?.getBiometricStatusJson) {
    try {
      const parsed = JSON.parse(bridge.getBiometricStatusJson()) as {
        enrolled?: boolean;
        credentialId?: string;
        username?: string;
        displayName?: string;
        alias?: string;
      };
      if (parsed.enrolled && parsed.credentialId) {
        return {
          mode: 'android-native',
          credentialId: parsed.credentialId,
          username: parsed.username || '',
          displayName: parsed.displayName || parsed.username || 'Pengguna',
          alias: parsed.alias,
        };
      }
    } catch {
      // Fall back to localStorage hint
    }
  }

  try {
    const raw = window.localStorage.getItem(BIOMETRIC_HINT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBiometricHint>;
    if (
      (parsed.mode === 'webauthn' || parsed.mode === 'android-native') &&
      typeof parsed.credentialId === 'string' &&
      parsed.credentialId.trim()
    ) {
      return {
        mode: parsed.mode,
        credentialId: parsed.credentialId.trim(),
        username: typeof parsed.username === 'string' ? parsed.username : '',
        displayName:
          typeof parsed.displayName === 'string' && parsed.displayName
            ? parsed.displayName
            : typeof parsed.username === 'string'
              ? parsed.username
              : 'Pengguna',
        alias: typeof parsed.alias === 'string' ? parsed.alias : undefined,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function saveStoredBiometricHint(hint: StoredBiometricHint): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      BIOMETRIC_HINT_STORAGE_KEY,
      JSON.stringify({
        mode: hint.mode,
        credentialId: hint.credentialId,
        username: hint.username,
        displayName: hint.displayName,
        ...(hint.alias ? { alias: hint.alias } : {}),
      })
    );
  } catch {
    // Ignore storage errors
  }
  if (hint.mode === 'android-native') {
    try {
      getAndroidBridge()?.saveBiometricHint?.(
        hint.credentialId,
        hint.username,
        hint.displayName,
        hint.alias || ''
      );
    } catch {
      // Ignore bridge error
    }
  }
}

export function clearStoredBiometricHint(deleteNativeKey = false): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(BIOMETRIC_HINT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  try {
    getAndroidBridge()?.clearBiometricEnrollment?.(deleteNativeKey);
  } catch {
    // Ignore bridge error
  }
}

export async function detectBiometricSupport(): Promise<BiometricSupportInfo> {
  if (typeof window === 'undefined') {
    return { supported: false, mode: null, deviceLabel: 'Perangkat Ini' };
  }

  // 1. Check native Android APK bridge first
  const bridge = getAndroidBridge();
  if (bridge) {
    try {
      const supported = Boolean(bridge.isBiometricSupported?.());
      let deviceLabel = 'Aplikasi Android';
      try {
        const status = JSON.parse(bridge.getBiometricStatusJson?.() || '{}') as {
          deviceModel?: string;
        };
        if (status.deviceModel) {
          deviceLabel = `Android APK (${status.deviceModel.slice(0, 36)})`;
        }
      } catch {
        // Keep default label
      }
      return supported
        ? { supported: true, mode: 'android-native', deviceLabel }
        : {
            supported: false,
            mode: null,
            deviceLabel,
            reason:
              'Aktifkan sidik jari / kunci layar biometrik di Pengaturan HP Anda terlebih dahulu.',
          };
    } catch {
      return {
        supported: false,
        mode: null,
        deviceLabel: 'Aplikasi Android',
        reason: 'Biometrik perangkat tidak tersedia.',
      };
    }
  }

  // 2. Check WebAuthn platform authenticator (Chrome Android, Safari iOS, Edge, etc.)
  const isSecure =
    window.isSecureContext ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';
  if (
    !isSecure ||
    typeof window.PublicKeyCredential === 'undefined' ||
    typeof navigator.credentials?.create !== 'function' ||
    typeof navigator.credentials?.get !== 'function'
  ) {
    const isApk = /AstonMobileAPK/i.test(navigator.userAgent || '');
    return {
      supported: false,
      mode: null,
      deviceLabel: inferBrowserDeviceLabel(),
      reason: isApk
        ? 'Perbarui APK Aston Inn Mataram ke versi 1.2.0 untuk menggunakan login sidik jari native.'
        : 'Browser ini belum mendukung login biometrik (gunakan Chrome/Safari terbaru lewat HTTPS).',
    };
  }

  try {
    const available =
      await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!available) {
      return {
        supported: false,
        mode: null,
        deviceLabel: inferBrowserDeviceLabel(),
        reason:
          'Sensor sidik jari / Face ID belum aktif di perangkat ini.',
      };
    }
    return {
      supported: true,
      mode: 'webauthn',
      deviceLabel: inferBrowserDeviceLabel(),
    };
  } catch {
    return {
      supported: false,
      mode: null,
      deviceLabel: inferBrowserDeviceLabel(),
      reason: 'Tidak dapat memeriksa sensor biometrik perangkat.',
    };
  }
}

function awaitAndroidBiometricEvent(
  trigger: () => void,
  timeoutMs = 90_000
): Promise<AndroidBiometricResultDetail> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener('aston-biometric-result', onEvent);
      fn();
    };
    const onEvent = (ev: Event) => {
      const custom = ev as CustomEvent<AndroidBiometricResultDetail>;
      const detail = custom.detail;
      if (!detail || !detail.ok) {
        finish(() =>
          reject(
            new Error(
              detail?.error || 'Verifikasi sidik jari dibatalkan atau gagal.'
            )
          )
        );
        return;
      }
      finish(() => resolve(detail));
    };
    const timer = window.setTimeout(() => {
      finish(() =>
        reject(new Error('Waktu verifikasi sidik jari habis. Coba lagi.'))
      );
    }, timeoutMs);

    window.addEventListener('aston-biometric-result', onEvent);
    try {
      trigger();
    } catch (err) {
      finish(() =>
        reject(
          err instanceof Error
            ? err
            : new Error('Gagal membuka dialog sidik jari.')
        )
      );
    }
  });
}

function formatWebAuthnError(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: string }).name);
    if (name === 'NotAllowedError' || name === 'AbortError') {
      return 'Verifikasi sidik jari dibatalkan atau tidak diizinkan.';
    }
    if (name === 'InvalidStateError') {
      return 'Perangkat ini sudah terdaftar untuk login biometrik.';
    }
    if (name === 'SecurityError') {
      return 'Domain / HTTPS tidak diizinkan untuk biometrik.';
    }
    if (name === 'NotSupportedError') {
      return 'Sensor biometrik tidak didukung di browser ini.';
    }
  }
  if (err instanceof Error && err.message) return err.message;
  return 'Verifikasi biometrik gagal.';
}

export async function fetchBiometricCredentials(): Promise<BiometricDeviceRecord[]> {
  const res = await fetch('/api/auth/biometric/status', {
    credentials: 'include',
    cache: 'no-store',
    headers: getAuthHeaders(),
  });
  const data = (await res.json().catch(() => ({}))) as {
    credentials?: BiometricDeviceRecord[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memuat status biometrik.');
  }
  return Array.isArray(data.credentials) ? data.credentials : [];
}

export async function registerDeviceBiometric(
  user: AuthUserSession
): Promise<{
  credentials: BiometricDeviceRecord[];
  hint: StoredBiometricHint;
}> {
  const support = await detectBiometricSupport();
  if (!support.supported || !support.mode) {
    throw new Error(
      support.reason || 'Biometrik tidak tersedia di perangkat ini.'
    );
  }

  // 1. Request single-use registration challenge from server
  const optRes = await fetch('/api/auth/biometric/register/options', {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  const optData = (await optRes.json().catch(() => ({}))) as {
    challengeId: string;
    challenge: string;
    rpId: string;
    rpName: string;
    user: { id: string; name: string; displayName: string };
    excludeCredentialIds?: string[];
    error?: string;
  };
  if (!optRes.ok) {
    if (optRes.status === 404) {
      throw new Error(
        'Server backend belum diperbarui untuk fitur sidik jari. Silakan push & deploy ulang Cloudflare Worker/server terlebih dahulu.'
      );
    }
    throw new Error(optData.error || 'Gagal menyiapkan pendaftaran biometrik.');
  }

  if (support.mode === 'android-native') {
    const bridge = getAndroidBridge();
    if (!bridge) {
      throw new Error('Bridge biometrik Android tidak tersedia.');
    }
    const credentialId = generateRandomId();
    const rawAlias = `${user.username || user.email || 'user'}_${Date.now()}`;
    const result = await awaitAndroidBiometricEvent(() => {
      bridge.startBiometricEnroll?.(
        optData.challenge,
        rawAlias,
        'Aktifkan Login Sidik Jari',
        `Tautkan akun ${user.name || user.username || 'Anda'} ke perangkat ini`
      );
    });

    const verifyRes = await fetch('/api/auth/biometric/register/verify', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        challengeId: optData.challengeId,
        mode: 'android-native',
        credentialId,
        publicKeySpki: result.publicKeySpki || '',
        signature: result.signature || '',
        deviceLabel: result.deviceModel
          ? `Android APK (${result.deviceModel.slice(0, 36)})`
          : support.deviceLabel,
      }),
    });
    const verifyData = (await verifyRes.json().catch(() => ({}))) as {
      credentialId?: string;
      username?: string;
      displayName?: string;
      credentials?: BiometricDeviceRecord[];
      error?: string;
    };
    if (!verifyRes.ok) {
      throw new Error(
        verifyData.error || 'Gagal menyimpan pendaftaran sidik jari.'
      );
    }

    const hint: StoredBiometricHint = {
      mode: 'android-native',
      credentialId: verifyData.credentialId || credentialId,
      username: verifyData.username || user.username || '',
      displayName: verifyData.displayName || user.name || user.username || 'Pengguna',
      alias: result.alias || `aston_bio_${rawAlias.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 80)}`,
    };
    saveStoredBiometricHint(hint);
    return {
      credentials: Array.isArray(verifyData.credentials)
        ? verifyData.credentials
        : [],
      hint,
    };
  }

  // WebAuthn Platform Authenticator (Chrome/Safari/Edge Passkey)
  let created: PublicKeyCredential | null;
  try {
    created = (await navigator.credentials.create({
      publicKey: {
        challenge: base64UrlToBuffer(optData.challenge),
        rp: {
          id: optData.rpId,
          name: optData.rpName || 'Aston Inn Mataram Dashboard',
        },
        user: {
          id: utf8ToBuffer(optData.user.id),
          name: optData.user.name,
          displayName: optData.user.displayName,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60_000,
        attestation: 'none',
        excludeCredentials: (optData.excludeCredentialIds || []).map((id) => ({
          type: 'public-key' as const,
          id: base64UrlToBuffer(id),
        })),
      },
    })) as PublicKeyCredential | null;
  } catch (err) {
    throw new Error(formatWebAuthnError(err));
  }

  if (!created) {
    throw new Error('Pendaftaran biometrik dibatalkan.');
  }
  const attResponse = created.response as AuthenticatorAttestationResponse;
  const credentialId = bufferToBase64Url(created.rawId);
  const clientDataJSON = bufferToBase64Url(attResponse.clientDataJSON);
  const attestationObject = bufferToBase64Url(attResponse.attestationObject);

  const verifyRes = await fetch('/api/auth/biometric/register/verify', {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      challengeId: optData.challengeId,
      mode: 'webauthn',
      credentialId,
      clientDataJSON,
      attestationObject,
      deviceLabel: support.deviceLabel,
    }),
  });
  const verifyData = (await verifyRes.json().catch(() => ({}))) as {
    credentialId?: string;
    username?: string;
    displayName?: string;
    credentials?: BiometricDeviceRecord[];
    error?: string;
  };
  if (!verifyRes.ok) {
    throw new Error(
      verifyData.error || 'Gagal menyimpan pendaftaran biometrik.'
    );
  }

  const hint: StoredBiometricHint = {
    mode: 'webauthn',
    credentialId: verifyData.credentialId || credentialId,
    username: verifyData.username || user.username || '',
    displayName: verifyData.displayName || user.name || user.username || 'Pengguna',
  };
  saveStoredBiometricHint(hint);
  return {
    credentials: Array.isArray(verifyData.credentials)
      ? verifyData.credentials
      : [],
    hint,
  };
}

export async function removeDeviceBiometric(
  credentialId: string
): Promise<BiometricDeviceRecord[]> {
  const res = await fetch(
    `/api/auth/biometric/${encodeURIComponent(credentialId)}`,
    {
      method: 'DELETE',
      credentials: 'include',
      cache: 'no-store',
      headers: getAuthHeaders(),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    credentials?: BiometricDeviceRecord[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menghapus perangkat biometrik.');
  }
  const currentHint = getStoredBiometricHint();
  if (currentHint && currentHint.credentialId === credentialId) {
    clearStoredBiometricHint(true);
  }
  return Array.isArray(data.credentials) ? data.credentials : [];
}

export async function loginWithDeviceBiometric(): Promise<SessionStatusResponse> {
  const hint = getStoredBiometricHint();
  const support = await detectBiometricSupport();
  if (!support.supported || !support.mode) {
    throw new Error(
      support.reason || 'Login biometrik tidak tersedia di perangkat ini.'
    );
  }

  if (support.mode === 'android-native' && !hint?.credentialId) {
    throw new Error(
      'Belum ada sidik jari yang diaktifkan di HP ini. Masuk dulu pakai username & password lalu aktifkan di menu Profil.'
    );
  }

  // 1. Fetch single-use login challenge
  const optRes = await fetch('/api/auth/biometric/login/options', {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      credentialId: hint?.credentialId || '',
    }),
  });
  const optData = (await optRes.json().catch(() => ({}))) as {
    challengeId: string;
    challenge: string;
    rpId: string;
    allowCredentialIds?: string[];
    error?: string;
  };
  if (!optRes.ok) {
    throw new Error(optData.error || 'Gagal menyiapkan verifikasi sidik jari.');
  }

  let verifyPayload: Record<string, string>;
  if (support.mode === 'android-native' && hint) {
    const bridge = getAndroidBridge();
    if (!bridge) {
      throw new Error('Bridge biometrik Android tidak tersedia.');
    }
    const result = await awaitAndroidBiometricEvent(() => {
      bridge.startBiometricSign?.(
        optData.challenge,
        hint.alias || '',
        'Masuk dengan Sidik Jari',
        hint.username
          ? `Akun: @${hint.username}`
          : 'Aston Inn Mataram Dashboard'
      );
    });
    verifyPayload = {
      challengeId: optData.challengeId,
      mode: 'android-native',
      credentialId: hint.credentialId,
      signature: result.signature || '',
    };
  } else {
    let assertion: PublicKeyCredential | null;
    try {
      assertion = (await navigator.credentials.get({
        publicKey: {
          challenge: base64UrlToBuffer(optData.challenge),
          rpId: optData.rpId,
          userVerification: 'required',
          timeout: 60_000,
          ...(hint?.mode === 'webauthn' && hint.credentialId
            ? {
                allowCredentials: [
                  {
                    type: 'public-key' as const,
                    id: base64UrlToBuffer(hint.credentialId),
                  },
                ],
              }
            : {}),
        },
      })) as PublicKeyCredential | null;
    } catch (err) {
      throw new Error(formatWebAuthnError(err));
    }
    if (!assertion) {
      throw new Error('Login biometrik dibatalkan.');
    }
    const resObj = assertion.response as AuthenticatorAssertionResponse;
    verifyPayload = {
      challengeId: optData.challengeId,
      mode: 'webauthn',
      credentialId: bufferToBase64Url(assertion.rawId),
      clientDataJSON: bufferToBase64Url(resObj.clientDataJSON),
      authenticatorData: bufferToBase64Url(resObj.authenticatorData),
      signature: bufferToBase64Url(resObj.signature),
    };
  }

  const verifyRes = await fetch('/api/auth/biometric/login/verify', {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(verifyPayload),
  });
  const data = (await verifyRes.json().catch(() => ({}))) as SessionStatusResponse & {
    error?: string;
  };
  if (!verifyRes.ok) {
    throw new Error(data.error || 'Verifikasi sidik jari gagal.');
  }
  if (typeof data.token === 'string' && data.token) {
    setInMemoryAuthToken(data.token);
  }
  return {
    authenticated: Boolean(data.authenticated),
    ownerNeedsPasswordSetup: Boolean(data.ownerNeedsPasswordSetup),
    pendingAccessRequestsCount:
      typeof data.pendingAccessRequestsCount === 'number'
        ? data.pendingAccessRequestsCount
        : 0,
    token: typeof data.token === 'string' ? data.token : undefined,
    user: data.user ?? null,
  };
}
