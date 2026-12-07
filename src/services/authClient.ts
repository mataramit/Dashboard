import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { ensureOwnerOrRecordLogin } from './firebaseUsersService';

export type MenuPermissionKey = 'signage' | 'dashboard-tv' | 'remote' | 'users';

export interface AuthUserSession {
  email: string;
  name: string;
  picture?: string;
  isRegistered: boolean;
  isActive: boolean;
  isOwner: boolean;
  permissions: MenuPermissionKey[];
}

export interface SessionStatusResponse {
  authenticated: boolean;
  firebaseAuthEnabled?: boolean;
  googleOAuthConfigured: boolean;
  callbackUrls: string[];
  user: AuthUserSession | null;
}

export interface UserAccessRecordDto {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  isActive: boolean;
  isOwner: boolean;
  permissions: MenuPermissionKey[];
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

// Stored strictly in JS memory (never localStorage or sessionStorage)
let inMemoryBearerToken: string | null = null;
let inMemoryDriveAccessToken: string | null = null;

export function setInMemoryAuthToken(token: string | null): void {
  inMemoryBearerToken = token;
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryBearerToken;
}

export function setInMemoryDriveAccessToken(token: string | null): void {
  inMemoryDriveAccessToken = token;
}

export function getInMemoryDriveAccessToken(): string | null {
  return inMemoryDriveAccessToken;
}

export function clearInMemoryDriveAccessToken(): void {
  inMemoryDriveAccessToken = null;
}

export function getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(extra ?? {}),
  };
  if (inMemoryBearerToken) {
    headers.Authorization = `Bearer ${inMemoryBearerToken}`;
  }
  return headers;
}

export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const existingHeaders =
    init.headers instanceof Headers
      ? Object.fromEntries(init.headers.entries())
      : Array.isArray(init.headers)
        ? Object.fromEntries(init.headers)
        : (init.headers as Record<string, string> | undefined);

  return fetch(input, {
    ...init,
    credentials: 'include',
    headers: getAuthHeaders(existingHeaders),
  });
}

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Proses login Google dibatalkan.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Jendela popup login Google diblokir oleh browser. Izinkan popup lalu coba lagi.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Domain situs ini belum terdaftar di Authorized Domains Firebase Authentication.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Gagal terhubung ke layanan login Google. Periksa koneksi internet Anda.';
  }
  if (err instanceof Error && err.message) {
    if (err.message.startsWith('{') && err.message.includes('operationType')) {
      try {
        const parsed = JSON.parse(err.message) as { error?: string };
        if (parsed.error) return parsed.error;
      } catch {
        // Ignore JSON parse fallback
      }
    }
    return err.message;
  }
  return 'Gagal login dengan Google.';
}

export async function fetchAuthSession(): Promise<SessionStatusResponse> {
  const res = await authFetch('/api/auth/session', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Gagal memeriksa status login.');
  }
  return res.json() as Promise<SessionStatusResponse>;
}

export async function syncSessionWithBackend(
  idToken: string
): Promise<SessionStatusResponse> {
  const res = await authFetch('/api/auth/firebase-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyinkronkan sesi Google.');
  }
  if (typeof data.token === 'string' && data.token) {
    setInMemoryAuthToken(data.token);
  }
  return {
    authenticated: Boolean(data.authenticated),
    firebaseAuthEnabled: Boolean(data.firebaseAuthEnabled),
    googleOAuthConfigured: Boolean(data.googleOAuthConfigured),
    callbackUrls: Array.isArray(data.callbackUrls) ? data.callbackUrls : [],
    user: data.user ?? null,
  };
}

export async function signInWithFirebaseGoogle(): Promise<SessionStatusResponse> {
  const credential = await signInWithPopup(auth, googleProvider);
  const oauthCredential = GoogleAuthProvider.credentialFromResult(credential);
  if (oauthCredential?.accessToken) {
    setInMemoryDriveAccessToken(oauthCredential.accessToken);
  }
  if (credential.user.emailVerified) {
    await ensureOwnerOrRecordLogin(credential.user);
  }
  const idToken = await credential.user.getIdToken();
  return syncSessionWithBackend(idToken);
}

export async function connectGoogleDriveWithPopup(): Promise<string> {
  const credential = await signInWithPopup(auth, googleProvider);
  const oauthCredential = GoogleAuthProvider.credentialFromResult(credential);
  const accessToken = oauthCredential?.accessToken;
  if (!accessToken) {
    throw new Error(
      'Izin akses Google Drive tidak diterima. Pastikan Anda mencentang izin Google Drive saat login.'
    );
  }
  setInMemoryDriveAccessToken(accessToken);
  if (credential.user.emailVerified) {
    await ensureOwnerOrRecordLogin(credential.user).catch(() => undefined);
    const idToken = await credential.user.getIdToken();
    await syncSessionWithBackend(idToken).catch(() => undefined);
  }
  return accessToken;
}

export async function logoutAuthSession(): Promise<void> {
  try {
    await signOut(auth).catch(() => undefined);
    await authFetch('/api/auth/logout', { method: 'POST' });
  } finally {
    setInMemoryAuthToken(null);
    clearInMemoryDriveAccessToken();
  }
}

export async function fetchUsersList(): Promise<UserAccessRecordDto[]> {
  const res = await authFetch('/api/users', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memuat daftar pengguna.');
  }
  return Array.isArray(data.users) ? data.users : [];
}

export async function createOrUpdateUserAccess(payload: {
  email: string;
  displayName: string;
  permissions: MenuPermissionKey[];
  isActive: boolean;
}): Promise<UserAccessRecordDto> {
  const res = await authFetch('/api/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyimpan data pengguna.');
  }
  return data.user as UserAccessRecordDto;
}

export async function updateUserAccess(
  id: string,
  patch: {
    displayName?: string;
    permissions?: MenuPermissionKey[];
    isActive?: boolean;
  }
): Promise<UserAccessRecordDto> {
  const res = await authFetch(`/api/users/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memperbarui akses pengguna.');
  }
  return data.user as UserAccessRecordDto;
}

export async function deleteUserAccess(id: string): Promise<void> {
  const res = await authFetch(`/api/users/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menghapus pengguna.');
  }
}
