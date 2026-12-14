import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  callGoogleAppsScript,
  sanitizeStoredSheetsSync,
  toPublicSheetsSync,
  validateGoogleAppsScriptUrl,
  type SheetsSyncPublicConfig,
  type SheetsSyncStoredConfig,
} from './appsScriptSync.ts';
import { hashPasswordPbkdf2, verifyPasswordPbkdf2 } from './passwordHash.ts';
import {
  generateVapidKeyPair,
  isValidStoredVapidKeys,
  selectMatchingPushSubscriptions,
  validatePushSubscriptionInput,
  type PushSubscriptionRecord,
  type VapidKeyPairStored,
} from './webPush.ts';
import type { SignageEvent, SignageScreen } from '../src/types';
import type { SalesCallRecord } from './salesStore.ts';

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

export const ALL_MENU_PERMISSIONS: MenuPermissionKey[] = [
  'signage',
  'dashboard-tv',
  'fo',
  'fo-fuel',
  'fo-car-log',
  'fo-car-checklist',
  'fo-offer-handle',
  'fo-settings',
  'workorder',
  'meal',
  'meal-canteen',
  'meal-hr',
  'mod',
  'mod-settings',
  'sales-call',
  'sales-admin',
  'it-speedtest',
  'it-wifi',
  'remote',
  'users',
];

export const OWNER_ADMIN_EMAIL = 'mataramit@astonhotelsinternational.com';
export const DEFAULT_DASHBOARD_SHEETS_URL =
  'https://script.google.com/macros/s/AKfycbw6DrITPYbQW3rGknzUlhC1h7yAkfyydah3TFoI5aH9GO6bjQ6CC-zt4ps8ix0NwCPvrA/exec';

export type UserAuthType = 'google' | 'staff';
export type AccessRequestStatus = 'pending' | 'approved' | 'rejected';

export interface UserAccessRecord {
  id: string;
  authType?: UserAuthType;
  email: string;
  contactEmail?: string;
  username?: string;
  passwordHash?: string;
  passwordSalt?: string;
  displayName: string;
  department?: string;
  whatsappNumber?: string;
  isDepartmentAdmin?: boolean;
  avatarUrl?: string;
  profileUpdatedAt?: string;
  isActive: boolean;
  isOwner: boolean;
  permissions: MenuPermissionKey[];
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export type PublicUserAccessRecord = Omit<
  UserAccessRecord,
  'passwordHash' | 'passwordSalt'
>;

export interface AccessRequestRecord {
  id: string;
  status: AccessRequestStatus;
  authType: UserAuthType;
  email?: string;
  contactEmail?: string;
  username?: string;
  passwordHash?: string;
  passwordSalt?: string;
  displayName: string;
  department: string;
  whatsappNumber: string;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectReason?: string;
}

export type PublicAccessRequestRecord = Omit<
  AccessRequestRecord,
  'passwordHash' | 'passwordSalt'
>;

export interface UserNotificationReadEntry {
  readIds: string[];
  readAllBefore?: string;
}

interface UsersDatabase {
  users: UserAccessRecord[];
  accessRequests: AccessRequestRecord[];
  sheetsSync?: SheetsSyncStoredConfig;
  notificationReads?: Record<string, UserNotificationReadEntry>;
  vapidKeys?: VapidKeyPairStored;
  pushSubscriptions?: PushSubscriptionRecord[];
}

export interface DashboardSyncSnapshotProvider {
  getSignage: () => { screens: SignageScreen[]; events: SignageEvent[] };
  restoreSignage?: (data: {
    screens?: SignageScreen[];
    events?: SignageEvent[];
  }) => void;
  getSalesCalls?: () => SalesCallRecord[];
  restoreSalesCalls?: (calls: SalesCallRecord[]) => number;
  readSalesPhotoBase64?: (
    photoId: string
  ) => Promise<string | null> | string | null;
  onSalesDrivePhotoUploaded?: (
    callId: string,
    driveFileId: string,
    driveUrl: string
  ) => void;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const USERS_DB_FILE = path.join(DATA_DIR, 'users-db.json');
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-z0-9._-]{3,40}$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().slice(0, 40);
}

export function isValidEmailFormat(email: string): boolean {
  return email.length <= 200 && EMAIL_REGEX.test(email);
}

export function isValidUsernameFormat(username: string): boolean {
  return USERNAME_REGEX.test(username);
}

export function sanitizeDepartment(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim().slice(0, 80);
  return clean || undefined;
}

export function normalizeWhatsAppNumber(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let digits = raw.replace(/\D/g, '').slice(0, 20);
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  }
  return digits.slice(0, 18);
}

export function isValidWhatsAppNumber(normalized: string): boolean {
  return /^[1-9][0-9]{7,16}$/.test(normalized);
}

export function sanitizeAvatarUrlInput(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') {
    throw new Error('Format foto profil tidak valid.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    if (trimmed.length > 160_000) {
      throw new Error('Ukuran foto profil terlalu besar. Pilih foto yang lebih kecil.');
    }
    return trimmed;
  }
  if (
    (trimmed.startsWith('https://') || trimmed.startsWith('/uploads/')) &&
    trimmed.length <= 600
  ) {
    return trimmed;
  }
  throw new Error('Format foto profil harus berupa gambar JPG, PNG, WEBP, atau GIF.');
}

export function sanitizePermissions(raw: unknown): MenuPermissionKey[] {
  if (!Array.isArray(raw)) return [];
  const validSet = new Set<MenuPermissionKey>();
  for (const item of raw) {
    if (
      typeof item === 'string' &&
      (ALL_MENU_PERMISSIONS as string[]).includes(item)
    ) {
      validSet.add(item as MenuPermissionKey);
    }
  }
  return ALL_MENU_PERMISSIONS.filter((p) => validSet.has(p));
}

export function getCanonicalUserIdentityKey(user: {
  authType?: UserAuthType;
  email?: string;
  username?: string;
  id?: string;
}): string {
  const isStaff = user.authType === 'staff' || Boolean(user.username);
  if (isStaff && user.username) {
    return `staff:${normalizeUsername(user.username)}`;
  }
  if (user.email) {
    return `google:${normalizeEmail(user.email)}`;
  }
  return `id:${String(user.id || '').toLowerCase()}`;
}

export function toPublicUserRecord(
  user: UserAccessRecord
): PublicUserAccessRecord {
  const { passwordHash: _h, passwordSalt: _s, ...pub } = user;
  return {
    ...pub,
    authType: pub.authType ?? (pub.username ? 'staff' : 'google'),
  };
}

export function toPublicAccessRequest(
  reqItem: AccessRequestRecord
): PublicAccessRequestRecord {
  const { passwordHash: _h, passwordSalt: _s, ...pub } = reqItem;
  return pub;
}

function defaultDashboardSheetsConfig(): SheetsSyncStoredConfig {
  return {
    enabled: true,
    scriptUrl: DEFAULT_DASHBOARD_SHEETS_URL,
    scriptSecret: '',
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function createInitialSeed(): UsersDatabase {
  const now = new Date().toISOString();
  return {
    users: [
      {
        id: 'usr-owner-aston-it',
        authType: 'google',
        email: OWNER_ADMIN_EMAIL,
        displayName: 'Aston Inn Mataram IT',
        department: 'IT',
        isActive: true,
        isOwner: true,
        permissions: [...ALL_MENU_PERMISSIONS],
        createdAt: now,
        updatedAt: now,
      },
    ],
    accessRequests: [],
    sheetsSync: defaultDashboardSheetsConfig(),
  };
}

function saveDatabase(db: UsersDatabase): void {
  ensureDataDir();
  const tmpFile = `${USERS_DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, USERS_DB_FILE);
}

function deduplicateUsersList(users: UserAccessRecord[]): {
  deduped: UserAccessRecord[];
  changed: boolean;
} {
  const map = new Map<string, UserAccessRecord>();
  let changed = false;

  for (const raw of users) {
    if (!raw || typeof raw !== 'object') {
      changed = true;
      continue;
    }
    const authType: UserAuthType =
      raw.authType ?? (raw.username ? 'staff' : 'google');
    const normalized: UserAccessRecord = {
      ...raw,
      authType,
      email: raw.email ? normalizeEmail(raw.email) : '',
      username: raw.username ? normalizeUsername(raw.username) : undefined,
      contactEmail: raw.contactEmail
        ? normalizeEmail(raw.contactEmail)
        : undefined,
      permissions: sanitizePermissions(raw.permissions),
    };
    const key = getCanonicalUserIdentityKey(normalized);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, normalized);
      continue;
    }

    changed = true;
    const preferIncoming =
      normalized.id === 'usr-owner-aston-it' ||
      (normalized.updatedAt || '') > (existing.updatedAt || '');
    const primary = preferIncoming ? normalized : existing;
    const secondary = preferIncoming ? existing : normalized;

    map.set(key, {
      ...secondary,
      ...primary,
      id:
        existing.id === 'usr-owner-aston-it'
          ? 'usr-owner-aston-it'
          : primary.id || secondary.id,
      department: primary.department || secondary.department,
      whatsappNumber: primary.whatsappNumber || secondary.whatsappNumber,
      contactEmail: primary.contactEmail || secondary.contactEmail,
      isDepartmentAdmin:
        primary.isDepartmentAdmin !== undefined
          ? primary.isDepartmentAdmin
          : secondary.isDepartmentAdmin,
      avatarUrl: primary.avatarUrl || secondary.avatarUrl,
      passwordHash: primary.passwordHash || secondary.passwordHash,
      passwordSalt: primary.passwordSalt || secondary.passwordSalt,
      lastLoginAt:
        (primary.lastLoginAt || '') >= (secondary.lastLoginAt || '')
          ? primary.lastLoginAt || secondary.lastLoginAt
          : secondary.lastLoginAt,
      permissions:
        primary.permissions.length > 0
          ? primary.permissions
          : secondary.permissions,
    });
  }

  const deduped = Array.from(map.values());
  if (deduped.length !== users.length) {
    changed = true;
  }
  return { deduped, changed };
}

function ensureOwnerInvariant(db: UsersDatabase): UsersDatabase {
  const now = new Date().toISOString();
  const { deduped, changed: dedupChanged } = deduplicateUsersList(db.users);
  db.users = deduped;
  let changed = dedupChanged;

  if (!Array.isArray(db.accessRequests)) {
    db.accessRequests = [];
    changed = true;
  }
  if (db.sheetsSync === undefined) {
    db.sheetsSync = defaultDashboardSheetsConfig();
    changed = true;
  }

  const idx = db.users.findIndex(
    (u) =>
      (u.authType ?? 'google') === 'google' &&
      normalizeEmail(u.email) === OWNER_ADMIN_EMAIL
  );

  if (idx === -1) {
    db.users.unshift({
      id: 'usr-owner-aston-it',
      authType: 'google',
      email: OWNER_ADMIN_EMAIL,
      displayName: 'Aston Inn Mataram IT',
      department: 'IT',
      isActive: true,
      isOwner: true,
      permissions: [...ALL_MENU_PERMISSIONS],
      createdAt: now,
      updatedAt: now,
    });
    changed = true;
  } else {
    const owner = db.users[idx];
    const perms = new Set<MenuPermissionKey>(owner.permissions);
    for (const p of ALL_MENU_PERMISSIONS) {
      if (!perms.has(p)) {
        perms.add(p);
        changed = true;
      }
    }
    if (!owner.isOwner || !owner.isActive || owner.authType !== 'google') {
      changed = true;
    }
    if (changed) {
      db.users[idx] = {
        ...owner,
        authType: 'google',
        email: OWNER_ADMIN_EMAIL,
        department: owner.department || 'IT',
        isOwner: true,
        isActive: true,
        permissions: ALL_MENU_PERMISSIONS.filter((p) => perms.has(p)),
      };
    }
  }

  if (changed) {
    saveDatabase(db);
  }
  return db;
}

function loadDatabase(): UsersDatabase {
  ensureDataDir();
  if (!fs.existsSync(USERS_DB_FILE)) {
    const seed = createInitialSeed();
    saveDatabase(seed);
    return seed;
  }
  try {
    const raw = fs.readFileSync(USERS_DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<UsersDatabase>;
    const db: UsersDatabase = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      accessRequests: Array.isArray(parsed.accessRequests)
        ? parsed.accessRequests
        : [],
      sheetsSync: (() => {
        const cleaned = sanitizeStoredSheetsSync(parsed.sheetsSync);
        return cleaned.scriptUrl
          ? cleaned
          : { ...cleaned, ...defaultDashboardSheetsConfig() };
      })(),
      notificationReads:
        parsed.notificationReads && typeof parsed.notificationReads === 'object'
          ? parsed.notificationReads
          : {},
      vapidKeys: isValidStoredVapidKeys(parsed.vapidKeys)
        ? parsed.vapidKeys
        : undefined,
      pushSubscriptions: Array.isArray(parsed.pushSubscriptions)
        ? parsed.pushSubscriptions.filter(
            (s): s is PushSubscriptionRecord =>
              Boolean(
                s &&
                  typeof s.actorKey === 'string' &&
                  typeof s.endpoint === 'string' &&
                  s.keys &&
                  typeof s.keys.p256dh === 'string' &&
                  typeof s.keys.auth === 'string'
              )
          )
        : [],
    };
    return ensureOwnerInvariant(db);
  } catch {
    const seed = createInitialSeed();
    saveDatabase(seed);
    return seed;
  }
}

export const usersStore = {
  listUsers(): PublicUserAccessRecord[] {
    return loadDatabase().users.map(toPublicUserRecord);
  },

  listAccessRequests(): PublicAccessRequestRecord[] {
    const db = loadDatabase();
    return [...db.accessRequests]
      .sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      })
      .map(toPublicAccessRequest);
  },

  getPendingAccessRequestsCount(): number {
    return loadDatabase().accessRequests.filter((r) => r.status === 'pending')
      .length;
  },

  findUserByEmail(email: string): UserAccessRecord | null {
    const target = normalizeEmail(email);
    if (!target) return null;
    const db = loadDatabase();
    return (
      db.users.find(
        (u) =>
          (u.authType ?? (u.username ? 'staff' : 'google')) === 'google' &&
          normalizeEmail(u.email) === target
      ) ?? null
    );
  },

  findUserByUsername(username: string): UserAccessRecord | null {
    const target = normalizeUsername(username);
    if (!target) return null;
    const db = loadDatabase();
    return (
      db.users.find(
        (u) =>
          (u.authType === 'staff' || Boolean(u.username)) &&
          normalizeUsername(u.username || '') === target
      ) ?? null
    );
  },

  findUserByIdentity(identity: {
    authType?: UserAuthType;
    email?: string;
    username?: string;
  }): UserAccessRecord | null {
    if (identity.authType === 'staff' || identity.username) {
      const byUsername = this.findUserByUsername(identity.username || '');
      if (byUsername) return byUsername;
    }
    if (identity.email) {
      return this.findUserByEmail(identity.email);
    }
    return null;
  },

  findDepartmentAdmins(department: string): PublicUserAccessRecord[] {
    const cleanTarget = (department || '').trim().toLowerCase();
    if (!cleanTarget) return [];
    const db = loadDatabase();
    return db.users
      .filter((u) => {
        if (!u.isActive || !u.isDepartmentAdmin) return false;
        if ((u.department || '').trim().toLowerCase() !== cleanTarget) return false;
        const wa = normalizeWhatsAppNumber(u.whatsappNumber || '');
        return isValidWhatsAppNumber(wa);
      })
      .map(toPublicUserRecord);
  },

  upsertUser(input: {
    email: string;
    displayName: string;
    department?: string;
    whatsappNumber?: string;
    isDepartmentAdmin?: boolean;
    permissions: MenuPermissionKey[];
    isActive: boolean;
  }): PublicUserAccessRecord {
    const email = normalizeEmail(input.email);
    if (!isValidEmailFormat(email)) {
      throw new Error('Format alamat email Google tidak valid.');
    }

    const db = loadDatabase();
    const now = new Date().toISOString();
    const isOwner = email === OWNER_ADMIN_EMAIL;
    const cleanPerms = sanitizePermissions(input.permissions);
    if (isOwner && !cleanPerms.includes('users')) {
      cleanPerms.push('users');
    }
    const cleanDept = sanitizeDepartment(input.department);
    const cleanWa =
      input.whatsappNumber !== undefined
        ? normalizeWhatsAppNumber(input.whatsappNumber)
        : undefined;
    if (cleanWa !== undefined && cleanWa !== '' && !isValidWhatsAppNumber(cleanWa)) {
      throw new Error('Format nomor WhatsApp tidak valid (contoh: 081234567890).');
    }

    const existingIdx = db.users.findIndex(
      (u) => normalizeEmail(u.email) === email && (u.authType ?? 'google') === 'google'
    );

    if (existingIdx !== -1) {
      const existing = db.users[existingIdx];
      const updated: UserAccessRecord = {
        ...existing,
        authType: 'google',
        email,
        displayName:
          input.displayName.trim().slice(0, 100) || existing.displayName,
        department:
          input.department !== undefined ? cleanDept : existing.department,
        whatsappNumber:
          cleanWa !== undefined ? cleanWa || undefined : existing.whatsappNumber,
        isDepartmentAdmin:
          input.isDepartmentAdmin !== undefined
            ? Boolean(input.isDepartmentAdmin)
            : Boolean(existing.isDepartmentAdmin),
        isOwner,
        isActive: isOwner ? true : Boolean(input.isActive),
        permissions: cleanPerms,
        updatedAt: now,
      };
      db.users[existingIdx] = updated;
      saveDatabase(db);
      return toPublicUserRecord(updated);
    }

    const created: UserAccessRecord = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      authType: 'google',
      email,
      displayName:
        input.displayName.trim().slice(0, 100) || email.split('@')[0],
      department: cleanDept,
      whatsappNumber: cleanWa || undefined,
      isDepartmentAdmin: Boolean(input.isDepartmentAdmin),
      isActive: isOwner ? true : Boolean(input.isActive),
      isOwner,
      permissions: cleanPerms,
      createdAt: now,
      updatedAt: now,
    };
    db.users.push(created);
    saveDatabase(db);
    return toPublicUserRecord(created);
  },

  async upsertStaffUser(input: {
    username: string;
    password?: string;
    contactEmail?: string;
    displayName: string;
    department?: string;
    whatsappNumber?: string;
    isDepartmentAdmin?: boolean;
    permissions: MenuPermissionKey[];
    isActive: boolean;
  }): Promise<PublicUserAccessRecord> {
    const username = normalizeUsername(input.username);
    if (!isValidUsernameFormat(username)) {
      throw new Error(
        'Username karyawan harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).'
      );
    }

    let cleanContactEmail: string | undefined;
    if (input.contactEmail !== undefined) {
      const trimmedEmail = normalizeEmail(input.contactEmail);
      if (trimmedEmail) {
        if (!isValidEmailFormat(trimmedEmail)) {
          throw new Error('Format alamat email karyawan tidak valid.');
        }
        cleanContactEmail = trimmedEmail;
      }
    }

    const db = loadDatabase();
    const now = new Date().toISOString();
    const cleanPerms = sanitizePermissions(input.permissions);
    const cleanDept = sanitizeDepartment(input.department);
    const cleanWa =
      input.whatsappNumber !== undefined
        ? normalizeWhatsAppNumber(input.whatsappNumber)
        : undefined;
    if (cleanWa !== undefined && cleanWa !== '' && !isValidWhatsAppNumber(cleanWa)) {
      throw new Error('Format nomor WhatsApp tidak valid (contoh: 081234567890).');
    }
    const syntheticEmail = `${username}@staff.astonmataram.local`;

    const existingIdx = db.users.findIndex(
      (u) => normalizeUsername(u.username || '') === username
    );

    if (existingIdx !== -1) {
      const existing = db.users[existingIdx];
      let passwordHash = existing.passwordHash;
      let passwordSalt = existing.passwordSalt;
      if (input.password !== undefined && input.password.trim()) {
        if (input.password.trim().length < 4) {
          throw new Error('Password karyawan minimal 4 karakter.');
        }
        const hashed = await hashPasswordPbkdf2(input.password.trim());
        passwordHash = hashed.hashHex;
        passwordSalt = hashed.saltHex;
      }
      const updated: UserAccessRecord = {
        ...existing,
        authType: 'staff',
        username,
        email: existing.email || syntheticEmail,
        contactEmail:
          input.contactEmail !== undefined
            ? cleanContactEmail
            : existing.contactEmail,
        passwordHash,
        passwordSalt,
        displayName:
          input.displayName.trim().slice(0, 100) || existing.displayName,
        department:
          input.department !== undefined ? cleanDept : existing.department,
        whatsappNumber:
          cleanWa !== undefined ? cleanWa || undefined : existing.whatsappNumber,
        isDepartmentAdmin:
          input.isDepartmentAdmin !== undefined
            ? Boolean(input.isDepartmentAdmin)
            : Boolean(existing.isDepartmentAdmin),
        isOwner: false,
        isActive: Boolean(input.isActive),
        permissions: cleanPerms,
        updatedAt: now,
      };
      db.users[existingIdx] = updated;
      saveDatabase(db);
      return toPublicUserRecord(updated);
    }

    const rawPassword = (input.password ?? '').trim();
    if (rawPassword.length < 4) {
      throw new Error('Password karyawan baru wajib diisi (minimal 4 karakter).');
    }
    const hashed = await hashPasswordPbkdf2(rawPassword);

    const created: UserAccessRecord = {
      id: `stf-${crypto.randomUUID().slice(0, 8)}`,
      authType: 'staff',
      username,
      email: syntheticEmail,
      ...(cleanContactEmail ? { contactEmail: cleanContactEmail } : {}),
      passwordHash: hashed.hashHex,
      passwordSalt: hashed.saltHex,
      displayName: input.displayName.trim().slice(0, 100) || username,
      department: cleanDept,
      whatsappNumber: cleanWa || undefined,
      isDepartmentAdmin: Boolean(input.isDepartmentAdmin),
      isActive: Boolean(input.isActive),
      isOwner: false,
      permissions: cleanPerms,
      createdAt: now,
      updatedAt: now,
    };
    db.users.push(created);
    saveDatabase(db);
    return toPublicUserRecord(created);
  },

  async updateUser(
    id: string,
    patch: {
      displayName?: string;
      department?: string;
      whatsappNumber?: string;
      isDepartmentAdmin?: boolean;
      permissions?: MenuPermissionKey[];
      isActive?: boolean;
      password?: string;
      username?: string;
      email?: string;
      contactEmail?: string;
    }
  ): Promise<PublicUserAccessRecord | null> {
    const db = loadDatabase();
    const targetEmail = normalizeEmail(id);
    const targetUsername = normalizeUsername(id);
    const idx = db.users.findIndex(
      (u) =>
        u.id === id ||
        ((u.authType ?? 'google') === 'google' &&
          normalizeEmail(u.email) === targetEmail) ||
        (u.username && normalizeUsername(u.username) === targetUsername)
    );
    if (idx === -1) return null;

    const existing = db.users[idx];
    const isOwner =
      existing.isOwner || normalizeEmail(existing.email) === OWNER_ADMIN_EMAIL;
    const isStaff = existing.authType === 'staff' || Boolean(existing.username);

    const nextPermissions =
      patch.permissions !== undefined
        ? sanitizePermissions(patch.permissions)
        : existing.permissions;

    if (isOwner && !nextPermissions.includes('users')) {
      nextPermissions.push('users');
    }

    let nextPasswordHash = existing.passwordHash;
    let nextPasswordSalt = existing.passwordSalt;
    if (patch.password !== undefined && patch.password.trim() && isStaff) {
      if (patch.password.trim().length < 4) {
        throw new Error('Password karyawan minimal 4 karakter.');
      }
      const hashed = await hashPasswordPbkdf2(patch.password.trim());
      nextPasswordHash = hashed.hashHex;
      nextPasswordSalt = hashed.saltHex;
    }

    let nextUsername = existing.username;
    let nextEmail = existing.email;
    if (patch.username !== undefined && isStaff) {
      const cleanU = normalizeUsername(patch.username);
      if (!isValidUsernameFormat(cleanU)) {
        throw new Error(
          'Username karyawan harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).'
        );
      }
      const duplicate = db.users.some(
        (u, i) => i !== idx && normalizeUsername(u.username || '') === cleanU
      );
      if (duplicate) {
        throw new Error(`Username "${cleanU}" sudah digunakan karyawan lain.`);
      }
      nextUsername = cleanU;
      if (!existing.email || existing.email.endsWith('@staff.astonmataram.local')) {
        nextEmail = `${cleanU}@staff.astonmataram.local`;
      }
    }

    if (patch.email !== undefined && !isStaff) {
      const cleanE = normalizeEmail(patch.email);
      if (!isValidEmailFormat(cleanE)) {
        throw new Error('Format alamat email Google tidak valid.');
      }
      if (isOwner && cleanE !== OWNER_ADMIN_EMAIL) {
        throw new Error('Email Admin Utama tidak dapat diubah.');
      }
      const dupGoogle = db.users.some(
        (u, i) =>
          i !== idx &&
          (u.authType ?? 'google') === 'google' &&
          normalizeEmail(u.email) === cleanE
      );
      if (dupGoogle) {
        throw new Error(`Email Google "${cleanE}" sudah terdaftar.`);
      }
      nextEmail = cleanE;
    }

    let nextContactEmail = existing.contactEmail;
    if (patch.contactEmail !== undefined && isStaff) {
      const cleanContact = normalizeEmail(patch.contactEmail);
      if (!cleanContact) {
        nextContactEmail = undefined;
      } else {
        if (!isValidEmailFormat(cleanContact)) {
          throw new Error('Format alamat email karyawan tidak valid.');
        }
        nextContactEmail = cleanContact;
      }
    }

    let nextWa = existing.whatsappNumber;
    if (patch.whatsappNumber !== undefined) {
      const normalizedWa = normalizeWhatsAppNumber(patch.whatsappNumber);
      if (!isValidWhatsAppNumber(normalizedWa)) {
        throw new Error(
          'Nomor WhatsApp wajib valid (8–16 digit, contoh: 081234567890).'
        );
      }
      nextWa = normalizedWa;
    }

    const updated: UserAccessRecord = {
      ...existing,
      email: nextEmail,
      contactEmail: nextContactEmail,
      username: nextUsername,
      passwordHash: nextPasswordHash,
      passwordSalt: nextPasswordSalt,
      displayName:
        patch.displayName !== undefined
          ? patch.displayName.trim().slice(0, 100) || existing.displayName
          : existing.displayName,
      department:
        patch.department !== undefined
          ? sanitizeDepartment(patch.department)
          : existing.department,
      whatsappNumber: nextWa,
      isDepartmentAdmin:
        patch.isDepartmentAdmin !== undefined
          ? Boolean(patch.isDepartmentAdmin)
          : Boolean(existing.isDepartmentAdmin),
      permissions: nextPermissions,
      isOwner,
      isActive: isOwner
        ? true
        : patch.isActive !== undefined
          ? Boolean(patch.isActive)
          : existing.isActive,
      updatedAt: new Date().toISOString(),
    };

    db.users[idx] = updated;
    saveDatabase(db);
    return toPublicUserRecord(updated);
  },

  async createAccessRequest(input: {
    authType: UserAuthType;
    email?: string;
    contactEmail?: string;
    username?: string;
    password?: string;
    displayName: string;
    department: string;
    whatsappNumber: string;
  }): Promise<PublicAccessRequestRecord> {
    const authType: UserAuthType = input.authType === 'google' ? 'google' : 'staff';
    const displayName = (input.displayName || '').trim().slice(0, 100);
    if (!displayName) {
      throw new Error('Nama lengkap wajib diisi.');
    }
    const department = sanitizeDepartment(input.department);
    if (!department) {
      throw new Error('Departemen wajib dipilih atau diisi.');
    }
    const whatsappNumber = normalizeWhatsAppNumber(input.whatsappNumber);
    if (!isValidWhatsAppNumber(whatsappNumber)) {
      throw new Error(
        'Nomor WhatsApp wajib diisi dan valid (8–16 digit, contoh: 081234567890).'
      );
    }

    const db = loadDatabase();
    const now = new Date().toISOString();

    if (authType === 'google') {
      const cleanEmail = normalizeEmail(input.email || '');
      if (!isValidEmailFormat(cleanEmail)) {
        throw new Error('Masukkan alamat Gmail / Google yang valid.');
      }
      const existsActive = db.users.some(
        (u) =>
          (u.authType ?? 'google') === 'google' &&
          normalizeEmail(u.email) === cleanEmail
      );
      if (existsActive) {
        throw new Error(
          `Akun Google "${cleanEmail}" sudah terdaftar. Silakan langsung Login atau hubungi Admin.`
        );
      }
      const pendingDup = db.accessRequests.some(
        (r) =>
          r.status === 'pending' &&
          r.authType === 'google' &&
          normalizeEmail(r.email || '') === cleanEmail
      );
      if (pendingDup) {
        throw new Error(
          `Permintaan akses untuk "${cleanEmail}" sudah terkirim dan sedang menunggu persetujuan Admin.`
        );
      }

      const created: AccessRequestRecord = {
        id: `req-${crypto.randomUUID().slice(0, 8)}`,
        status: 'pending',
        authType: 'google',
        email: cleanEmail,
        displayName,
        department,
        whatsappNumber,
        createdAt: now,
      };
      db.accessRequests.unshift(created);
      saveDatabase(db);
      return toPublicAccessRequest(created);
    }

    // Staff username & password request
    const username = normalizeUsername(input.username || '');
    if (!isValidUsernameFormat(username)) {
      throw new Error(
        'Username minimal 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau hubung).'
      );
    }
    const rawPassword = (input.password || '').trim();
    if (rawPassword.length < 4) {
      throw new Error('Kata sandi minimal 4 karakter.');
    }

    let cleanContactEmail: string | undefined;
    if (input.contactEmail !== undefined) {
      const trimmed = normalizeEmail(input.contactEmail);
      if (trimmed) {
        if (!isValidEmailFormat(trimmed)) {
          throw new Error('Format alamat email tidak valid.');
        }
        cleanContactEmail = trimmed;
      }
    }

    const existsStaff = db.users.some(
      (u) =>
        (u.authType === 'staff' || Boolean(u.username)) &&
        normalizeUsername(u.username || '') === username
    );
    if (existsStaff) {
      throw new Error(
        `Username "${username}" sudah terdaftar. Silakan langsung Login atau pilih username lain.`
      );
    }
    const pendingStaffDup = db.accessRequests.some(
      (r) =>
        r.status === 'pending' &&
        r.authType === 'staff' &&
        normalizeUsername(r.username || '') === username
    );
    if (pendingStaffDup) {
      throw new Error(
        `Permintaan akses untuk username "${username}" sedang menunggu persetujuan Admin.`
      );
    }

    const hashed = await hashPasswordPbkdf2(rawPassword);
    const created: AccessRequestRecord = {
      id: `req-${crypto.randomUUID().slice(0, 8)}`,
      status: 'pending',
      authType: 'staff',
      username,
      ...(cleanContactEmail ? { contactEmail: cleanContactEmail } : {}),
      passwordHash: hashed.hashHex,
      passwordSalt: hashed.saltHex,
      displayName,
      department,
      whatsappNumber,
      createdAt: now,
    };
    db.accessRequests.unshift(created);
    saveDatabase(db);
    return toPublicAccessRequest(created);
  },

  approveAccessRequest(
    requestId: string,
    reviewerName: string
  ): { request: PublicAccessRequestRecord; user: PublicUserAccessRecord } {
    const db = loadDatabase();
    const idx = db.accessRequests.findIndex((r) => r.id === requestId);
    if (idx === -1) {
      throw new Error('Permintaan akses tidak ditemukan.');
    }
    const reqItem = db.accessRequests[idx];
    if (reqItem.status !== 'pending') {
      throw new Error('Permintaan akses ini sudah diproses sebelumnya.');
    }

    const now = new Date().toISOString();
    let createdUser: UserAccessRecord;

    if (reqItem.authType === 'google') {
      const cleanEmail = normalizeEmail(reqItem.email || '');
      if (!isValidEmailFormat(cleanEmail)) {
        throw new Error('Email permintaan akses tidak valid.');
      }
      const dupIdx = db.users.findIndex(
        (u) =>
          (u.authType ?? 'google') === 'google' &&
          normalizeEmail(u.email) === cleanEmail
      );
      if (dupIdx !== -1) {
        createdUser = {
          ...db.users[dupIdx],
          displayName: reqItem.displayName || db.users[dupIdx].displayName,
          department: reqItem.department || db.users[dupIdx].department,
          whatsappNumber:
            reqItem.whatsappNumber || db.users[dupIdx].whatsappNumber,
          isActive: true,
          updatedAt: now,
        };
        db.users[dupIdx] = createdUser;
      } else {
        createdUser = {
          id: `usr-${crypto.randomUUID().slice(0, 8)}`,
          authType: 'google',
          email: cleanEmail,
          displayName: reqItem.displayName,
          department: reqItem.department,
          whatsappNumber: reqItem.whatsappNumber,
          isDepartmentAdmin: false,
          isActive: true,
          isOwner: cleanEmail === OWNER_ADMIN_EMAIL,
          permissions:
            cleanEmail === OWNER_ADMIN_EMAIL ? [...ALL_MENU_PERMISSIONS] : [],
          createdAt: now,
          updatedAt: now,
        };
        db.users.push(createdUser);
      }
    } else {
      const cleanUsername = normalizeUsername(reqItem.username || '');
      if (!isValidUsernameFormat(cleanUsername)) {
        throw new Error('Username permintaan akses tidak valid.');
      }
      if (!reqItem.passwordHash || !reqItem.passwordSalt) {
        throw new Error('Data kredensial permintaan akses tidak lengkap.');
      }
      const dupIdx = db.users.findIndex(
        (u) => normalizeUsername(u.username || '') === cleanUsername
      );
      if (dupIdx !== -1) {
        createdUser = {
          ...db.users[dupIdx],
          displayName: reqItem.displayName || db.users[dupIdx].displayName,
          contactEmail: reqItem.contactEmail || db.users[dupIdx].contactEmail,
          department: reqItem.department || db.users[dupIdx].department,
          whatsappNumber:
            reqItem.whatsappNumber || db.users[dupIdx].whatsappNumber,
          passwordHash: reqItem.passwordHash,
          passwordSalt: reqItem.passwordSalt,
          isActive: true,
          updatedAt: now,
        };
        db.users[dupIdx] = createdUser;
      } else {
        createdUser = {
          id: `stf-${crypto.randomUUID().slice(0, 8)}`,
          authType: 'staff',
          username: cleanUsername,
          email: `${cleanUsername}@staff.astonmataram.local`,
          ...(reqItem.contactEmail ? { contactEmail: reqItem.contactEmail } : {}),
          passwordHash: reqItem.passwordHash,
          passwordSalt: reqItem.passwordSalt,
          displayName: reqItem.displayName,
          department: reqItem.department,
          whatsappNumber: reqItem.whatsappNumber,
          isDepartmentAdmin: false,
          isActive: true,
          isOwner: false,
          permissions: [],
          createdAt: now,
          updatedAt: now,
        };
        db.users.push(createdUser);
      }
    }

    const updatedReq: AccessRequestRecord = {
      ...reqItem,
      status: 'approved',
      reviewedAt: now,
      reviewedBy: reviewerName || 'Admin',
      passwordHash: undefined,
      passwordSalt: undefined,
    };
    db.accessRequests[idx] = updatedReq;
    saveDatabase(db);

    return {
      request: toPublicAccessRequest(updatedReq),
      user: toPublicUserRecord(createdUser),
    };
  },

  rejectAccessRequest(
    requestId: string,
    reviewerName: string,
    reason?: string
  ): PublicAccessRequestRecord {
    const db = loadDatabase();
    const idx = db.accessRequests.findIndex((r) => r.id === requestId);
    if (idx === -1) {
      throw new Error('Permintaan akses tidak ditemukan.');
    }
    const reqItem = db.accessRequests[idx];
    if (reqItem.status !== 'pending') {
      throw new Error('Permintaan akses ini sudah diproses sebelumnya.');
    }
    const updatedReq: AccessRequestRecord = {
      ...reqItem,
      status: 'rejected',
      reviewedAt: new Date().toISOString(),
      reviewedBy: reviewerName || 'Admin',
      rejectReason:
        typeof reason === 'string' && reason.trim()
          ? reason.trim().slice(0, 200)
          : undefined,
      passwordHash: undefined,
      passwordSalt: undefined,
    };
    db.accessRequests[idx] = updatedReq;
    saveDatabase(db);
    return toPublicAccessRequest(updatedReq);
  },

  async verifyStaffCredentials(
    username: string,
    password: string
  ): Promise<PublicUserAccessRecord | null> {
    const cleanU = normalizeUsername(username);
    if (!cleanU || !password) return null;
    const db = loadDatabase();
    const idx = db.users.findIndex(
      (u) =>
        (u.authType === 'staff' || Boolean(u.username)) &&
        normalizeUsername(u.username || '') === cleanU
    );
    if (idx === -1) return null;
    const user = db.users[idx];
    if (!user.passwordHash || !user.passwordSalt) return null;
    const valid = await verifyPasswordPbkdf2(
      password,
      user.passwordSalt,
      user.passwordHash
    );
    if (!valid) return null;
    const now = new Date().toISOString();
    db.users[idx] = { ...user, lastLoginAt: now, updatedAt: now };
    saveDatabase(db);
    return toPublicUserRecord(db.users[idx]);
  },

  recordUserLogin(
    email: string,
    profile: { name?: string; picture?: string }
  ): PublicUserAccessRecord | null {
    const cleanEmail = normalizeEmail(email);
    const db = loadDatabase();
    const idx = db.users.findIndex(
      (u) =>
        (u.authType ?? (u.username ? 'staff' : 'google')) === 'google' &&
        normalizeEmail(u.email) === cleanEmail
    );
    if (idx === -1) return null;

    const existing = db.users[idx];
    const now = new Date().toISOString();
    const updated: UserAccessRecord = {
      ...existing,
      avatarUrl: existing.profileUpdatedAt
        ? existing.avatarUrl
        : existing.avatarUrl || profile.picture,
      displayName:
        !existing.profileUpdatedAt &&
        existing.displayName === existing.email.split('@')[0] &&
        profile.name
          ? profile.name.slice(0, 100)
          : existing.displayName,
      lastLoginAt: now,
      updatedAt: now,
    };
    db.users[idx] = updated;
    saveDatabase(db);
    return toPublicUserRecord(updated);
  },

  updateSelfProfile(
    identity: { authType?: UserAuthType; email?: string; username?: string },
    input: {
      displayName?: string;
      department?: string;
      whatsappNumber?: string;
      contactEmail?: string;
      avatarUrl?: string;
    }
  ): PublicUserAccessRecord {
    const db = loadDatabase();
    const isStaffMode = identity.authType === 'staff' || Boolean(identity.username);
    const idx = db.users.findIndex((u) => {
      if (isStaffMode && identity.username) {
        return (
          (u.authType === 'staff' || Boolean(u.username)) &&
          normalizeUsername(u.username || '') === normalizeUsername(identity.username)
        );
      }
      if (identity.email) {
        return (
          (u.authType ?? 'google') === 'google' &&
          normalizeEmail(u.email) === normalizeEmail(identity.email)
        );
      }
      return false;
    });

    if (idx === -1) {
      throw new Error('Akun pengguna tidak ditemukan.');
    }

    const existing = db.users[idx];
    const isStaff = existing.authType === 'staff' || Boolean(existing.username);

    let nextDisplayName = existing.displayName;
    if (input.displayName !== undefined) {
      const cleanName = input.displayName.trim().slice(0, 100);
      if (!cleanName) {
        throw new Error('Nama tampilan tidak boleh kosong.');
      }
      nextDisplayName = cleanName;
    }

    let nextDepartment = existing.department;
    if (input.department !== undefined) {
      nextDepartment = sanitizeDepartment(input.department);
    }

    let nextWa = existing.whatsappNumber;
    if (input.whatsappNumber !== undefined) {
      const normalizedWa = normalizeWhatsAppNumber(input.whatsappNumber);
      if (normalizedWa === '') {
        nextWa = undefined;
      } else if (!isValidWhatsAppNumber(normalizedWa)) {
        throw new Error(
          'Format nomor WhatsApp tidak valid (8–16 digit, contoh: 081234567890).'
        );
      } else {
        nextWa = normalizedWa;
      }
    }

    let nextContactEmail = existing.contactEmail;
    if (input.contactEmail !== undefined && isStaff) {
      const trimmedEmail = normalizeEmail(input.contactEmail);
      if (!trimmedEmail) {
        nextContactEmail = undefined;
      } else if (!isValidEmailFormat(trimmedEmail)) {
        throw new Error('Format alamat email tidak valid.');
      } else {
        nextContactEmail = trimmedEmail;
      }
    }

    let nextAvatarUrl = existing.avatarUrl;
    if (input.avatarUrl !== undefined) {
      const sanitizedAvatar = sanitizeAvatarUrlInput(input.avatarUrl);
      nextAvatarUrl = sanitizedAvatar ? sanitizedAvatar : undefined;
    }

    const now = new Date().toISOString();
    const updated: UserAccessRecord = {
      ...existing,
      displayName: nextDisplayName,
      department: nextDepartment,
      whatsappNumber: nextWa,
      contactEmail: nextContactEmail,
      avatarUrl: nextAvatarUrl,
      profileUpdatedAt: now,
      updatedAt: now,
    };

    db.users[idx] = updated;
    saveDatabase(db);
    return toPublicUserRecord(updated);
  },

  async changeSelfPassword(
    identity: { authType?: UserAuthType; email?: string; username?: string },
    currentPassword: string,
    newPassword: string
  ): Promise<PublicUserAccessRecord> {
    const db = loadDatabase();
    const isStaffMode = identity.authType === 'staff' || Boolean(identity.username);
    if (!isStaffMode || !identity.username) {
      throw new Error(
        'Akun Google menggunakan kata sandi Akun Google Anda dan tidak diubah dari sini.'
      );
    }

    const idx = db.users.findIndex(
      (u) =>
        (u.authType === 'staff' || Boolean(u.username)) &&
        normalizeUsername(u.username || '') === normalizeUsername(identity.username || '')
    );
    if (idx === -1) {
      throw new Error('Akun karyawan tidak ditemukan.');
    }

    const existing = db.users[idx];
    if (!existing.passwordHash || !existing.passwordSalt) {
      throw new Error('Kredensial kata sandi akun belum diatur.');
    }

    const currentValid = await verifyPasswordPbkdf2(
      currentPassword,
      existing.passwordSalt,
      existing.passwordHash
    );
    if (!currentValid) {
      throw new Error('Kata sandi saat ini tidak sesuai.');
    }

    const trimmedNew = (newPassword || '').trim();
    if (trimmedNew.length < 4 || trimmedNew.length > 128) {
      throw new Error('Kata sandi baru harus 4–128 karakter.');
    }

    const hashed = await hashPasswordPbkdf2(trimmedNew);
    const now = new Date().toISOString();
    const updated: UserAccessRecord = {
      ...existing,
      passwordHash: hashed.hashHex,
      passwordSalt: hashed.saltHex,
      updatedAt: now,
    };
    db.users[idx] = updated;
    saveDatabase(db);
    return toPublicUserRecord(updated);
  },

  getNotificationReadState(actorKey: string): UserNotificationReadEntry {
    const db = loadDatabase();
    const entry = db.notificationReads?.[actorKey];
    if (!entry) return { readIds: [] };
    return {
      readIds: Array.isArray(entry.readIds) ? entry.readIds : [],
      readAllBefore:
        typeof entry.readAllBefore === 'string' ? entry.readAllBefore : undefined,
    };
  },

  markNotificationsRead(
    actorKey: string,
    opts: { id?: string; markAll?: boolean }
  ): UserNotificationReadEntry {
    const db = loadDatabase();
    if (!db.notificationReads || typeof db.notificationReads !== 'object') {
      db.notificationReads = {};
    }
    const prev = db.notificationReads[actorKey] ?? { readIds: [] };
    const nextIds = Array.isArray(prev.readIds) ? [...prev.readIds] : [];
    let readAllBefore = prev.readAllBefore;

    if (opts.markAll) {
      readAllBefore = new Date().toISOString();
    }
    if (typeof opts.id === 'string' && opts.id.trim()) {
      const cleanId = opts.id.trim().slice(0, 180);
      if (!nextIds.includes(cleanId)) {
        nextIds.unshift(cleanId);
      }
    }

    const nextEntry: UserNotificationReadEntry = {
      readIds: nextIds.slice(0, 250),
      ...(readAllBefore ? { readAllBefore } : {}),
    };
    db.notificationReads[actorKey] = nextEntry;
    saveDatabase(db);
    return nextEntry;
  },

  async getOrCreateVapidKeys(): Promise<VapidKeyPairStored> {
    const db = loadDatabase();
    if (isValidStoredVapidKeys(db.vapidKeys)) {
      return db.vapidKeys;
    }
    const keys = await generateVapidKeyPair();
    const latestDb = loadDatabase();
    if (isValidStoredVapidKeys(latestDb.vapidKeys)) {
      return latestDb.vapidKeys;
    }
    latestDb.vapidKeys = keys;
    saveDatabase(latestDb);
    return keys;
  },

  upsertPushSubscription(
    actorKey: string,
    subInput: unknown,
    userAgent?: string
  ): PushSubscriptionRecord {
    const check = validatePushSubscriptionInput(subInput);
    if (!check.valid || !check.endpoint || !check.keys) {
      throw new Error(check.error || 'Data langganan push tidak valid.');
    }
    const normalizedActorKey = actorKey.trim().toLowerCase();
    const db = loadDatabase();
    const existing = Array.isArray(db.pushSubscriptions)
      ? [...db.pushSubscriptions]
      : [];
    const now = new Date().toISOString();
    const matchIdx = existing.findIndex(
      (s) => s.endpoint === check.endpoint && s.actorKey === normalizedActorKey
    );
    // Also remove stale bindings for the exact same browser endpoint from another user logged in earlier on this browser
    const cleaned = existing.filter(
      (s) =>
        s.endpoint !== check.endpoint || s.actorKey === normalizedActorKey
    );
    const prev = matchIdx >= 0 ? existing[matchIdx] : null;
    const record: PushSubscriptionRecord = {
      id: prev?.id || `push-${crypto.randomUUID().slice(0, 12)}`,
      actorKey: normalizedActorKey,
      endpoint: check.endpoint,
      keys: check.keys,
      ...(userAgent ? { userAgent: userAgent.slice(0, 220) } : prev?.userAgent ? { userAgent: prev.userAgent } : {}),
      createdAt: prev?.createdAt || now,
      updatedAt: now,
    };
    const withoutSelf = cleaned.filter(
      (s) => !(s.endpoint === check.endpoint && s.actorKey === normalizedActorKey)
    );
    const actorSubs = withoutSelf.filter((s) => s.actorKey === normalizedActorKey);
    const otherSubs = withoutSelf.filter((s) => s.actorKey !== normalizedActorKey);
    const cappedActorSubs = [record, ...actorSubs].slice(0, 8);
    db.pushSubscriptions = [...cappedActorSubs, ...otherSubs].slice(0, 400);
    saveDatabase(db);
    return record;
  },

  removePushSubscription(actorKey: string, endpoint?: string): number {
    const normalizedActorKey = actorKey.trim().toLowerCase();
    const db = loadDatabase();
    const existing = Array.isArray(db.pushSubscriptions) ? db.pushSubscriptions : [];
    const next = existing.filter((s) => {
      if (s.actorKey !== normalizedActorKey) return true;
      if (!endpoint) return false;
      return s.endpoint !== endpoint.trim();
    });
    const removed = existing.length - next.length;
    if (removed > 0) {
      db.pushSubscriptions = next;
      saveDatabase(db);
    }
    return removed;
  },

  listPushSubscriptionsForActor(actorKey: string): PushSubscriptionRecord[] {
    const normalizedActorKey = actorKey.trim().toLowerCase();
    const db = loadDatabase();
    return (db.pushSubscriptions ?? []).filter(
      (s) => s.actorKey === normalizedActorKey
    );
  },

  listPushSubscriptionsForUsers(
    predicate: (user: UserAccessRecord, actorKey: string) => boolean,
    excludeActorKey?: string
  ): PushSubscriptionRecord[] {
    const db = loadDatabase();
    return selectMatchingPushSubscriptions(
      db.users,
      db.pushSubscriptions ?? [],
      predicate,
      excludeActorKey
    );
  },

  prunePushSubscriptionsByEndpoints(endpoints: string[]): number {
    if (!endpoints.length) return 0;
    const staleSet = new Set(endpoints.map((e) => e.trim()));
    const db = loadDatabase();
    const existing = Array.isArray(db.pushSubscriptions) ? db.pushSubscriptions : [];
    const next = existing.filter((s) => !staleSet.has(s.endpoint));
    const removed = existing.length - next.length;
    if (removed > 0) {
      db.pushSubscriptions = next;
      saveDatabase(db);
    }
    return removed;
  },

  deleteUser(id: string): boolean {
    const db = loadDatabase();
    const targetEmail = normalizeEmail(id);
    const idx = db.users.findIndex(
      (u) =>
        u.id === id ||
        ((u.authType ?? 'google') === 'google' &&
          normalizeEmail(u.email) === targetEmail)
    );
    if (idx === -1) return false;
    const target = db.users[idx];
    if (
      target.isOwner ||
      ((target.authType ?? 'google') === 'google' &&
        normalizeEmail(target.email) === OWNER_ADMIN_EMAIL)
    ) {
      throw new Error('Akun admin utama tidak dapat dihapus.');
    }
    db.users.splice(idx, 1);
    saveDatabase(db);
    return true;
  },

  deleteUserByEmail(email: string): boolean {
    const target = normalizeEmail(email);
    if (!target || target === OWNER_ADMIN_EMAIL) return false;
    const db = loadDatabase();
    const idx = db.users.findIndex(
      (u) =>
        normalizeEmail(u.email) === target && (u.authType ?? 'google') === 'google'
    );
    if (idx === -1) return false;
    if (db.users[idx].isOwner) return false;
    db.users.splice(idx, 1);
    saveDatabase(db);
    return true;
  },

  // ============================================================================
  // Dedicated Dashboard Google Spreadsheet Sync
  // ============================================================================
  getSheetsSyncStoredConfig(): SheetsSyncStoredConfig {
    return sanitizeStoredSheetsSync(loadDatabase().sheetsSync);
  },

  getSheetsSyncPublicConfig(): SheetsSyncPublicConfig {
    return toPublicSheetsSync(loadDatabase().sheetsSync);
  },

  updateSheetsSyncConfig(input: {
    enabled?: boolean;
    scriptUrl?: string;
    scriptSecret?: string;
    clearSecret?: boolean;
  }): SheetsSyncPublicConfig {
    const db = loadDatabase();
    const prev = sanitizeStoredSheetsSync(db.sheetsSync);
    const nextUrl =
      input.scriptUrl !== undefined
        ? String(input.scriptUrl || '').trim().slice(0, 400)
        : prev.scriptUrl;
    if (nextUrl) {
      validateGoogleAppsScriptUrl(nextUrl);
    }
    const nextSecret = input.clearSecret
      ? ''
      : input.scriptSecret !== undefined && input.scriptSecret.trim()
        ? input.scriptSecret.trim().slice(0, 200)
        : prev.scriptSecret;

    db.sheetsSync = {
      ...prev,
      enabled:
        (input.enabled !== undefined ? Boolean(input.enabled) : prev.enabled) &&
        Boolean(nextUrl),
      scriptUrl: nextUrl,
      scriptSecret: nextSecret,
    };
    saveDatabase(db);
    return toPublicSheetsSync(db.sheetsSync);
  },

  recordSheetsSyncStatus(
    status: 'ok' | 'error',
    message: string,
    spreadsheetName?: string
  ): void {
    const db = loadDatabase();
    const prev = sanitizeStoredSheetsSync(db.sheetsSync);
    db.sheetsSync = {
      ...prev,
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: status,
      lastSyncMessage: message.slice(0, 300),
      lastSyncedSpreadsheetName:
        spreadsheetName || prev.lastSyncedSpreadsheetName,
    };
    saveDatabase(db);
  },

  async testGoogleSheetsConnection(override?: {
    scriptUrl?: string;
    scriptSecret?: string;
  }): Promise<{ spreadsheetName: string; sheetsSync: SheetsSyncPublicConfig }> {
    const saved = this.getSheetsSyncStoredConfig();
    const scriptUrl = (override?.scriptUrl ?? saved.scriptUrl).trim();
    const scriptSecret =
      override?.scriptSecret && override.scriptSecret.trim()
        ? override.scriptSecret.trim()
        : saved.scriptSecret;

    const result = await callGoogleAppsScript({
      scriptUrl,
      scriptSecret,
      action: 'ping',
      timeoutMs: 15000,
    });
    const ssName = result.spreadsheetName || 'Google Spreadsheet Dashboard';
    if (saved.scriptUrl === scriptUrl && scriptUrl) {
      this.recordSheetsSyncStatus('ok', `Terhubung ke "${ssName}".`, ssName);
    }
    return {
      spreadsheetName: ssName,
      sheetsSync: this.getSheetsSyncPublicConfig(),
    };
  },

  async syncToGoogleSheetsNow(
    signageProvider: DashboardSyncSnapshotProvider
  ): Promise<{
    spreadsheetName: string;
    syncedCounts: Record<string, number>;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const cfg = this.getSheetsSyncStoredConfig();
    if (!cfg.scriptUrl) {
      throw new Error(
        'URL Web App Google Apps Script Dashboard belum diisi.'
      );
    }

    const db = loadDatabase();
    const signage = signageProvider.getSignage();
    const salesCalls = signageProvider.getSalesCalls
      ? signageProvider.getSalesCalls()
      : undefined;
    const salesPhotosById: Record<string, string> = {};
    if (salesCalls && signageProvider.readSalesPhotoBase64) {
      let attached = 0;
      for (const sc of salesCalls) {
        if (attached >= 5) break;
        if (sc.driveFileId || !sc.photoId) continue;
        try {
          const b64 = await signageProvider.readSalesPhotoBase64(sc.photoId);
          if (b64) {
            salesPhotosById[sc.id] = b64;
            attached += 1;
          }
        } catch {
          // Skip unreadable photo
        }
      }
    }

    const payload = {
      users: db.users.map(toPublicUserRecord),
      accessRequests: db.accessRequests.map(toPublicAccessRequest),
      ...(salesCalls !== undefined
        ? { salesCalls, salesPhotosById }
        : {}),
      signageScreens: signage.screens,
      signageEvents: signage.events,
      meta: {
        id: 'dashboard-meta-active',
        updatedAt: new Date().toISOString(),
        totalUsers: db.users.length,
        pendingRequests: db.accessRequests.filter((r) => r.status === 'pending')
          .length,
        totalScreens: signage.screens.length,
        totalEvents: signage.events.length,
      },
    };

    try {
      const result = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_all',
        payload,
        timeoutMs: 25000,
      });

      const uploadedMap =
        result.payload?.uploadedDrivePhotos &&
        typeof result.payload.uploadedDrivePhotos === 'object'
          ? (result.payload.uploadedDrivePhotos as Record<
              string,
              { driveFileId?: string; driveUrl?: string }
            >)
          : null;
      if (uploadedMap && signageProvider.onSalesDrivePhotoUploaded) {
        for (const [callId, info] of Object.entries(uploadedMap)) {
          if (info?.driveFileId) {
            signageProvider.onSalesDrivePhotoUploaded(
              callId,
              String(info.driveFileId),
              String(info.driveUrl || '')
            );
          }
        }
      }

      const ssName = result.spreadsheetName || 'Google Spreadsheet Dashboard';
      this.recordSheetsSyncStatus(
        'ok',
        `Sinkronisasi Dashboard ke "${ssName}" berhasil.`,
        ssName
      );
      return {
        spreadsheetName: ssName,
        syncedCounts: result.syncedCounts || {},
        sheetsSync: this.getSheetsSyncPublicConfig(),
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal sinkronisasi ke Spreadsheet Dashboard.';
      this.recordSheetsSyncStatus('error', msg);
      throw new Error(msg);
    }
  },

  async autoSyncToGoogleSheetsIfEnabled(
    signageProvider: DashboardSyncSnapshotProvider
  ): Promise<void> {
    const cfg = this.getSheetsSyncStoredConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return;
    try {
      await this.syncToGoogleSheetsNow(signageProvider);
    } catch {
      // Errors recorded cleanly on sheetsSync
    }
  },

  async syncSalesCallToGoogleSheets(
    call: SalesCallRecord,
    photoBase64?: string,
    photoMimeType = 'image/jpeg'
  ): Promise<{ driveFileId?: string; driveUrl?: string } | null> {
    const cfg = this.getSheetsSyncStoredConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return null;
    try {
      const result = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_sales_call',
        payload: {
          call,
          ...(photoBase64 ? { photoBase64, photoMimeType } : {}),
        },
        timeoutMs: 20000,
      });
      const ssName = result.spreadsheetName || 'Google Spreadsheet Dashboard';
      this.recordSheetsSyncStatus(
        'ok',
        `Sales Call "${call.clientLocation}" tersinkron ke "${ssName}".`,
        ssName
      );
      if (result.driveFileId) {
        return {
          driveFileId: String(result.driveFileId),
          driveUrl: String(result.driveUrl || ''),
        };
      }
      return {};
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal sinkronisasi Sales Call ke Google Sheet / Drive.';
      this.recordSheetsSyncStatus('error', msg);
      return null;
    }
  },

  async deleteSalesCallFromGoogleSheets(call: SalesCallRecord): Promise<void> {
    const cfg = this.getSheetsSyncStoredConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return;
    try {
      const result = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'delete_sales_call',
        payload: {
          id: call.id,
          driveFileId: call.driveFileId || '',
        },
        timeoutMs: 15000,
      });
      const ssName = result.spreadsheetName || 'Google Spreadsheet Dashboard';
      this.recordSheetsSyncStatus(
        'ok',
        `Penghapusan Sales Call tersinkron ke "${ssName}".`,
        ssName
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menghapus Sales Call di Google Sheet.';
      this.recordSheetsSyncStatus('error', msg);
    }
  },

  async pullFromGoogleSheets(
    signageProvider: DashboardSyncSnapshotProvider
  ): Promise<{
    spreadsheetName: string;
    restoredCounts: Record<string, number>;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const cfg = this.getSheetsSyncStoredConfig();
    if (!cfg.scriptUrl) {
      throw new Error(
        'URL Web App Google Apps Script Dashboard belum diisi.'
      );
    }

    const result = await callGoogleAppsScript({
      scriptUrl: cfg.scriptUrl,
      scriptSecret: cfg.scriptSecret,
      action: 'fetch_all',
      timeoutMs: 25000,
    });
    const remote = (result.payload || {}) as Record<string, unknown>;
    const db = loadDatabase();
    const existingById = new Map<string, UserAccessRecord>(
      db.users.map((u) => [u.id, u])
    );
    const existingByIdentity = new Map<string, UserAccessRecord>(
      db.users.map((u) => [getCanonicalUserIdentityKey(u), u])
    );

    let restoredUsers = 0;
    if (Array.isArray(remote.users) && remote.users.length > 0) {
      const nextUsers: UserAccessRecord[] = [];
      for (const item of remote.users) {
        if (!item || typeof item !== 'object') continue;
        const raw = item as Partial<UserAccessRecord>;
        const authType: UserAuthType =
          raw.authType === 'staff' || raw.username ? 'staff' : 'google';
        const key = getCanonicalUserIdentityKey({
          authType,
          email: raw.email,
          username: raw.username,
          id: raw.id,
        });
        const localMatch =
          (raw.id ? existingById.get(raw.id) : undefined) ||
          existingByIdentity.get(key);
        const now = new Date().toISOString();
        nextUsers.push({
          id:
            typeof raw.id === 'string' && raw.id
              ? raw.id
              : localMatch?.id || `usr-${crypto.randomUUID().slice(0, 8)}`,
          authType,
          email: raw.email ? normalizeEmail(raw.email) : localMatch?.email || '',
          ...(raw.contactEmail
            ? { contactEmail: normalizeEmail(raw.contactEmail) }
            : localMatch?.contactEmail
              ? { contactEmail: localMatch.contactEmail }
              : {}),
          ...(raw.username
            ? { username: normalizeUsername(raw.username) }
            : localMatch?.username
              ? { username: localMatch.username }
              : {}),
          passwordHash: localMatch?.passwordHash,
          passwordSalt: localMatch?.passwordSalt,
          displayName:
            typeof raw.displayName === 'string' && raw.displayName.trim()
              ? raw.displayName.trim().slice(0, 100)
              : localMatch?.displayName || 'User',
          department:
            typeof raw.department === 'string'
              ? sanitizeDepartment(raw.department)
              : localMatch?.department,
          whatsappNumber:
            typeof raw.whatsappNumber === 'string' && raw.whatsappNumber
              ? normalizeWhatsAppNumber(raw.whatsappNumber)
              : localMatch?.whatsappNumber,
          isDepartmentAdmin:
            raw.isDepartmentAdmin !== undefined
              ? Boolean(raw.isDepartmentAdmin)
              : Boolean(localMatch?.isDepartmentAdmin),
          avatarUrl:
            typeof raw.avatarUrl === 'string'
              ? raw.avatarUrl
              : localMatch?.avatarUrl,
          isActive:
            raw.isActive !== undefined
              ? Boolean(raw.isActive)
              : localMatch?.isActive ?? true,
          isOwner:
            Boolean(raw.isOwner) ||
            (authType === 'google' &&
              normalizeEmail(raw.email || '') === OWNER_ADMIN_EMAIL),
          permissions: sanitizePermissions(raw.permissions),
          createdAt:
            typeof raw.createdAt === 'string'
              ? raw.createdAt
              : localMatch?.createdAt || now,
          updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
          lastLoginAt:
            typeof raw.lastLoginAt === 'string'
              ? raw.lastLoginAt
              : localMatch?.lastLoginAt,
        });
      }
      db.users = nextUsers;
      restoredUsers = nextUsers.length;
    }

    let restoredRequests = 0;
    if (Array.isArray(remote.accessRequests)) {
      const existingReqMap = new Map<string, AccessRequestRecord>(
        db.accessRequests.map((r) => [r.id, r])
      );
      const nextReqs: AccessRequestRecord[] = [];
      for (const item of remote.accessRequests) {
        if (!item || typeof item !== 'object') continue;
        const raw = item as Partial<AccessRequestRecord>;
        if (!raw.id || !raw.displayName) continue;
        const prevReq = existingReqMap.get(raw.id);
        nextReqs.push({
          id: String(raw.id),
          status:
            raw.status === 'approved' || raw.status === 'rejected'
              ? raw.status
              : 'pending',
          authType: raw.authType === 'google' ? 'google' : 'staff',
          ...(raw.email ? { email: normalizeEmail(raw.email) } : {}),
          ...(raw.contactEmail
            ? { contactEmail: normalizeEmail(raw.contactEmail) }
            : {}),
          ...(raw.username
            ? { username: normalizeUsername(raw.username) }
            : {}),
          passwordHash: prevReq?.passwordHash,
          passwordSalt: prevReq?.passwordSalt,
          displayName: String(raw.displayName).slice(0, 100),
          department: sanitizeDepartment(raw.department) || 'Front Office',
          whatsappNumber: normalizeWhatsAppNumber(raw.whatsappNumber),
          createdAt:
            typeof raw.createdAt === 'string'
              ? raw.createdAt
              : prevReq?.createdAt || new Date().toISOString(),
          reviewedAt:
            typeof raw.reviewedAt === 'string' ? raw.reviewedAt : undefined,
          reviewedBy:
            typeof raw.reviewedBy === 'string' ? raw.reviewedBy : undefined,
          rejectReason:
            typeof raw.rejectReason === 'string' ? raw.rejectReason : undefined,
        });
      }
      db.accessRequests = nextReqs;
      restoredRequests = nextReqs.length;
    }

    ensureOwnerInvariant(db);
    saveDatabase(db);

    let restoredScreens = 0;
    let restoredEvents = 0;
    if (
      signageProvider.restoreSignage &&
      (Array.isArray(remote.signageScreens) ||
        Array.isArray(remote.signageEvents))
    ) {
      const screensArr = Array.isArray(remote.signageScreens)
        ? (remote.signageScreens as SignageScreen[])
        : undefined;
      const eventsArr = Array.isArray(remote.signageEvents)
        ? (remote.signageEvents as SignageEvent[])
        : undefined;
      signageProvider.restoreSignage({
        screens: screensArr,
        events: eventsArr,
      });
      restoredScreens = screensArr?.length ?? 0;
      restoredEvents = eventsArr?.length ?? 0;
    }

    let restoredSalesCalls = 0;
    if (
      signageProvider.restoreSalesCalls &&
      Array.isArray(remote.salesCalls)
    ) {
      restoredSalesCalls = signageProvider.restoreSalesCalls(
        remote.salesCalls as SalesCallRecord[]
      );
    }

    const ssName = result.spreadsheetName || 'Google Spreadsheet Dashboard';
    this.recordSheetsSyncStatus(
      'ok',
      `Data Dashboard berhasil dipulihkan dari "${ssName}".`,
      ssName
    );
    return {
      spreadsheetName: ssName,
      restoredCounts: {
        Users: restoredUsers,
        AccessRequests: restoredRequests,
        SalesCalls: restoredSalesCalls,
        SignageScreens: restoredScreens,
        SignageEvents: restoredEvents,
      },
      sheetsSync: this.getSheetsSyncPublicConfig(),
    };
  },
};
