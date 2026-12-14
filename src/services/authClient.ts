import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { ensureOwnerOrRecordLogin } from './firebaseUsersService';
import type { SheetsSyncConfig } from './foClient';

export type MenuPermissionKey =
  | 'signage'
  | 'dashboard-tv'
  | 'fo'
  | 'fo-fuel'
  | 'fo-car-log'
  | 'fo-car-checklist'
  | 'fo-offer-handle'
  | 'fo-settings'
  | 'workorder'
  | 'meal'
  | 'meal-canteen'
  | 'meal-hr'
  | 'mod'
  | 'mod-settings'
  | 'sales-call'
  | 'sales-admin'
  | 'it-speedtest'
  | 'it-wifi'
  | 'remote'
  | 'users';

export type UserAuthType = 'google' | 'staff';
export type AccessRequestStatus = 'pending' | 'approved' | 'rejected';

export interface AuthUserSession {
  email: string;
  contactEmail?: string;
  name: string;
  picture?: string;
  authType?: UserAuthType;
  username?: string;
  department?: string;
  whatsappNumber?: string;
  isDepartmentAdmin?: boolean;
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
  pendingAccessRequestsCount?: number;
  token?: string;
  user: AuthUserSession | null;
}

export interface UserAccessRecordDto {
  id: string;
  authType?: UserAuthType;
  email: string;
  contactEmail?: string;
  username?: string;
  displayName: string;
  department?: string;
  whatsappNumber?: string;
  isDepartmentAdmin?: boolean;
  avatarUrl?: string;
  isActive: boolean;
  isOwner: boolean;
  permissions: MenuPermissionKey[];
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface AccessRequestDto {
  id: string;
  status: AccessRequestStatus;
  authType: UserAuthType;
  email?: string;
  contactEmail?: string;
  username?: string;
  displayName: string;
  department: string;
  whatsappNumber: string;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectReason?: string;
}

export function normalizeWhatsAppDisplay(raw?: string): string {
  if (!raw) return '';
  let digits = raw.replace(/\D/g, '').slice(0, 20);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  return digits.slice(0, 18);
}

// Stored strictly in JS memory (never localStorage or sessionStorage)
let inMemoryBearerToken: string | null = null;
let inMemoryDriveAccessToken: string | null = null;
let activeAuthMode: UserAuthType | null = null;
let drivePopupLinking = false;

export function setInMemoryAuthToken(token: string | null): void {
  inMemoryBearerToken = token;
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryBearerToken;
}

export function setActiveAuthMode(mode: UserAuthType | null): void {
  activeAuthMode = mode;
}

export function getActiveAuthMode(): UserAuthType | null {
  return activeAuthMode;
}

export function isDriveLinkPopupActive(): boolean {
  return drivePopupLinking;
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
  return 'Gagal login.';
}

export async function fetchAuthSession(): Promise<SessionStatusResponse> {
  const res = await authFetch('/api/auth/session', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Gagal memeriksa status login.');
  }
  const data = (await res.json()) as SessionStatusResponse;
  if (data.authenticated && data.user) {
    if (typeof data.token === 'string' && data.token) {
      setInMemoryAuthToken(data.token);
    }
    setActiveAuthMode(
      data.user.authType ?? (data.user.username ? 'staff' : 'google')
    );
  } else {
    setInMemoryAuthToken(null);
    setActiveAuthMode(null);
  }
  return data;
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
  setActiveAuthMode('google');
  return {
    authenticated: Boolean(data.authenticated),
    firebaseAuthEnabled: Boolean(data.firebaseAuthEnabled),
    googleOAuthConfigured: Boolean(data.googleOAuthConfigured),
    callbackUrls: Array.isArray(data.callbackUrls) ? data.callbackUrls : [],
    pendingAccessRequestsCount:
      typeof data.pendingAccessRequestsCount === 'number'
        ? data.pendingAccessRequestsCount
        : 0,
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
    await ensureOwnerOrRecordLogin(credential.user).catch(() => undefined);
  }
  const idToken = await credential.user.getIdToken();
  return syncSessionWithBackend(idToken);
}

export async function loginWithStaffCredentials(
  username: string,
  password: string
): Promise<SessionStatusResponse> {
  const res = await authFetch('/api/auth/staff-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: username.trim(), password }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Username atau password karyawan salah.');
  }
  if (typeof data.token === 'string' && data.token) {
    setInMemoryAuthToken(data.token);
  }
  setActiveAuthMode('staff');
  return {
    authenticated: Boolean(data.authenticated),
    firebaseAuthEnabled: Boolean(data.firebaseAuthEnabled),
    googleOAuthConfigured: Boolean(data.googleOAuthConfigured),
    callbackUrls: Array.isArray(data.callbackUrls) ? data.callbackUrls : [],
    pendingAccessRequestsCount:
      typeof data.pendingAccessRequestsCount === 'number'
        ? data.pendingAccessRequestsCount
        : 0,
    user: data.user ?? null,
  };
}

/**
 * Connects Google Drive access token via popup.
 * If currently signed in as a username/password staff user, keeps their staff
 * session intact without overwriting it with the Drive popup Google profile.
 */
export async function connectGoogleDriveWithPopup(): Promise<string> {
  const isStaffSession = activeAuthMode === 'staff';
  drivePopupLinking = isStaffSession;
  try {
    const credential = await signInWithPopup(auth, googleProvider);
    const oauthCredential = GoogleAuthProvider.credentialFromResult(credential);
    const accessToken = oauthCredential?.accessToken;
    if (!accessToken) {
      throw new Error(
        'Izin akses Google Drive tidak diterima. Pastikan Anda mencentang izin Google Drive saat login.'
      );
    }
    setInMemoryDriveAccessToken(accessToken);

    if (isStaffSession) {
      await signOut(auth).catch(() => undefined);
    } else if (credential.user.emailVerified) {
      await ensureOwnerOrRecordLogin(credential.user).catch(() => undefined);
      const idToken = await credential.user.getIdToken();
      await syncSessionWithBackend(idToken).catch(() => undefined);
    }
    return accessToken;
  } finally {
    drivePopupLinking = false;
  }
}

export async function logoutAuthSession(): Promise<void> {
  try {
    await signOut(auth).catch(() => undefined);
    await authFetch('/api/auth/logout', { method: 'POST' });
  } finally {
    setInMemoryAuthToken(null);
    setActiveAuthMode(null);
    clearInMemoryDriveAccessToken();
  }
}

export async function fetchUsersDirectory(): Promise<{
  users: UserAccessRecordDto[];
  departments: string[];
  accessRequests: AccessRequestDto[];
  pendingAccessRequestsCount: number;
  sheetsSync: SheetsSyncConfig | null;
}> {
  const res = await authFetch('/api/users', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memuat daftar pengguna.');
  }
  return {
    users: Array.isArray(data.users) ? data.users : [],
    departments: Array.isArray(data.departments) ? data.departments : [],
    accessRequests: Array.isArray(data.accessRequests) ? data.accessRequests : [],
    pendingAccessRequestsCount:
      typeof data.pendingAccessRequestsCount === 'number'
        ? data.pendingAccessRequestsCount
        : 0,
    sheetsSync: data.sheetsSync ?? null,
  };
}

export async function fetchUsersList(): Promise<UserAccessRecordDto[]> {
  const dir = await fetchUsersDirectory();
  return dir.users;
}

export async function createOrUpdateUserAccess(payload: {
  authType?: UserAuthType;
  email?: string;
  contactEmail?: string;
  username?: string;
  password?: string;
  displayName: string;
  department?: string;
  whatsappNumber: string;
  isDepartmentAdmin?: boolean;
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
    department?: string;
    whatsappNumber?: string;
    isDepartmentAdmin?: boolean;
    permissions?: MenuPermissionKey[];
    isActive?: boolean;
    username?: string;
    password?: string;
    email?: string;
    contactEmail?: string;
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

export async function fetchAccessRequestDepartments(): Promise<string[]> {
  const res = await authFetch('/api/access-requests/departments', {
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok) {
    return [];
  }
  return Array.isArray(data.departments) ? data.departments : [];
}

export async function submitAccessRequest(payload: {
  authType: UserAuthType;
  email?: string;
  contactEmail?: string;
  username?: string;
  password?: string;
  displayName: string;
  department: string;
  whatsappNumber: string;
}): Promise<AccessRequestDto> {
  const res = await authFetch('/api/access-requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal mengirim permintaan akses.');
  }
  return data.request as AccessRequestDto;
}

export async function approveAccessRequest(id: string): Promise<{
  request: AccessRequestDto;
  user: UserAccessRecordDto;
  pendingCount: number;
}> {
  const res = await authFetch(
    `/api/access-requests/${encodeURIComponent(id)}/approve`,
    { method: 'POST' }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyetujui permintaan akses.');
  }
  return {
    request: data.request as AccessRequestDto,
    user: data.user as UserAccessRecordDto,
    pendingCount:
      typeof data.pendingCount === 'number' ? data.pendingCount : 0,
  };
}

export async function rejectAccessRequest(
  id: string,
  reason?: string
): Promise<{
  request: AccessRequestDto;
  pendingCount: number;
}> {
  const res = await authFetch(
    `/api/access-requests/${encodeURIComponent(id)}/reject`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menolak permintaan akses.');
  }
  return {
    request: data.request as AccessRequestDto,
    pendingCount:
      typeof data.pendingCount === 'number' ? data.pendingCount : 0,
  };
}

export async function updateDashboardSheetsConfig(patch: {
  enabled?: boolean;
  scriptUrl?: string;
  scriptSecret?: string;
  clearSecret?: boolean;
}): Promise<SheetsSyncConfig> {
  const res = await authFetch('/api/dashboard/sheets/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      data.error || 'Gagal menyimpan konfigurasi Spreadsheet Dashboard.'
    );
  }
  return data.sheetsSync as SheetsSyncConfig;
}

export async function testDashboardSheetsConnection(override?: {
  scriptUrl?: string;
  scriptSecret?: string;
}): Promise<{
  spreadsheetName: string;
  sheetsSync: SheetsSyncConfig;
}> {
  const res = await authFetch('/api/dashboard/sheets/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(override ?? {}),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      data.error || 'Gagal menguji koneksi Spreadsheet Dashboard.'
    );
  }
  return {
    spreadsheetName: data.spreadsheetName || '',
    sheetsSync: data.sheetsSync as SheetsSyncConfig,
  };
}

export async function syncDashboardSheetsNow(): Promise<{
  spreadsheetName: string;
  syncedCounts: Record<string, number>;
  sheetsSync: SheetsSyncConfig;
}> {
  const res = await authFetch('/api/dashboard/sheets/sync', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      data.error || 'Gagal sinkronisasi data ke Spreadsheet Dashboard.'
    );
  }
  return {
    spreadsheetName: data.spreadsheetName || '',
    syncedCounts: data.syncedCounts || {},
    sheetsSync: data.sheetsSync as SheetsSyncConfig,
  };
}

export async function pullDashboardSheetsNow(): Promise<{
  spreadsheetName: string;
  restoredCounts: Record<string, number>;
  sheetsSync: SheetsSyncConfig;
}> {
  const res = await authFetch('/api/dashboard/sheets/pull', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      data.error || 'Gagal memulihkan data dari Spreadsheet Dashboard.'
    );
  }
  return {
    spreadsheetName: data.spreadsheetName || '',
    restoredCounts: data.restoredCounts || {},
    sheetsSync: data.sheetsSync as SheetsSyncConfig,
  };
}

export type NotificationCategory =
  | 'access_request'
  | 'work_order'
  | 'fo_offer'
  | 'meal_feedback'
  | 'mod_report'
  | 'sales_call'
  | 'tv_alert';

export type NotificationSeverity = 'info' | 'warning' | 'urgent';

export type NotificationTargetTab =
  | 'dashboard'
  | 'fo'
  | 'workorder'
  | 'meal'
  | 'mod'
  | 'sales'
  | 'it';

export type NotificationTargetSubTab =
  | 'signage'
  | 'dashboard-tv'
  | 'remote'
  | 'users'
  | 'offer-handle';

export interface UserNotificationItem {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  timestamp: string;
  isRead: boolean;
  targetTab: NotificationTargetTab;
  targetSubTab?: NotificationTargetSubTab;
}

export interface NotificationsListResponse {
  notifications: UserNotificationItem[];
  unreadCount: number;
}

export async function updateMyProfile(payload: {
  displayName?: string;
  department?: string;
  whatsappNumber?: string;
  contactEmail?: string;
  avatarUrl?: string;
}): Promise<AuthUserSession> {
  const res = await authFetch('/api/auth/profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memperbarui profil.');
  }
  return data.user as AuthUserSession;
}

export async function changeMyPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const res = await authFetch('/api/auth/password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memperbarui kata sandi.');
  }
}

export async function fetchUserNotifications(): Promise<NotificationsListResponse> {
  const res = await authFetch('/api/notifications', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memuat notifikasi.');
  }
  return {
    notifications: Array.isArray(data.notifications) ? data.notifications : [],
    unreadCount: typeof data.unreadCount === 'number' ? data.unreadCount : 0,
  };
}

export async function markUserNotificationsRead(opts: {
  id?: string;
  markAll?: boolean;
}): Promise<NotificationsListResponse> {
  const res = await authFetch('/api/notifications/read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(opts),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menandai notifikasi.');
  }
  return {
    notifications: Array.isArray(data.notifications) ? data.notifications : [],
    unreadCount: typeof data.unreadCount === 'number' ? data.unreadCount : 0,
  };
}

export function urlBase64ToUint8Array(
  base64String: string
): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window
    .btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export async function fetchVapidPublicKey(): Promise<string> {
  const res = await authFetch('/api/push/public-key', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || typeof data.publicKey !== 'string' || !data.publicKey) {
    throw new Error(data.error || 'Gagal mengambil kunci push server.');
  }
  return data.publicKey;
}

export async function verifyPushEndpoint(endpoint: string): Promise<{
  registered: boolean;
  vapidPublicKey: string;
}> {
  const res = await authFetch('/api/push/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memverifikasi status notifikasi HP.');
  }
  return {
    registered: Boolean(data.registered),
    vapidPublicKey:
      typeof data.vapidPublicKey === 'string' ? data.vapidPublicKey : '',
  };
}

export async function registerPushSubscription(
  subscription: PushSubscriptionJSON
): Promise<void> {
  const res = await authFetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal mendaftarkan perangkat notifikasi HP.');
  }
}

export async function unregisterPushSubscription(
  endpoint?: string
): Promise<void> {
  const res = await authFetch('/api/push/unsubscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memutus notifikasi perangkat.');
  }
}

export async function sendTestPushNotification(): Promise<{
  sentCount: number;
  failedCount: number;
}> {
  const res = await authFetch('/api/push/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal mengirim tes notifikasi HP.');
  }
  return {
    sentCount: typeof data.sentCount === 'number' ? data.sentCount : 0,
    failedCount: typeof data.failedCount === 'number' ? data.failedCount : 0,
  };
}
