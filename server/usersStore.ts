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
import {
  resolveDefaultApprovalEmailConfig,
  sanitizeApprovalEmailConfig,
  toPublicApprovalEmailConfig,
  type ApprovalEmailPublicConfig,
  type ApprovalEmailStoredConfig,
} from './approvalEmailService.ts';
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
import {
  MAX_BIOMETRIC_CREDENTIALS_PER_USER,
  toPublicBiometricCredential,
  type BiometricCredentialRecord,
  type PublicBiometricCredential,
} from './biometricUtils.ts';

export type MenuPermissionKey =
  | 'signage'
  | 'dashboard-tv'
  | 'fo'
  | 'fo-fuel'
  | 'fo-car-log'
  | 'fo-car-checklist'
  | 'fo-offer-handle'
  | 'fo-card'
  | 'fo-settings'
  | 'workorder'
  | 'meal'
  | 'meal-canteen'
  | 'meal-hr'
  | 'mod'
  | 'mod-settings'
  | 'hk-pa'
  | 'hk-leader'
  | 'hk-room'
  | 'hk-room-leader'
  | 'hk-settings'
  | 'sales-call'
  | 'sales-admin'
  | 'finance-fb-in'
  | 'finance-fb-out'
  | 'finance-fb-adjust'
  | 'finance-fb-settings'
  | 'kitchen-store'
  | 'finance-gstore-in'
  | 'finance-gstore-out'
  | 'finance-gstore-adjust'
  | 'hr-permit'
  | 'hr-dept-head'
  | 'hr-approver'
  | 'hr-security'
  | 'it-speedtest'
  | 'it-wifi'
  | 'users';

export const ALL_MENU_PERMISSIONS: MenuPermissionKey[] = [
  'signage',
  'dashboard-tv',
  'fo',
  'fo-fuel',
  'fo-car-log',
  'fo-car-checklist',
  'fo-offer-handle',
  'fo-card',
  'fo-settings',
  'workorder',
  'meal',
  'meal-canteen',
  'meal-hr',
  'mod',
  'mod-settings',
  'hk-pa',
  'hk-leader',
  'hk-room',
  'hk-room-leader',
  'hk-settings',
  'sales-call',
  'sales-admin',
  'finance-fb-in',
  'finance-fb-out',
  'finance-fb-adjust',
  'finance-fb-settings',
  'kitchen-store',
  'finance-gstore-in',
  'finance-gstore-out',
  'finance-gstore-adjust',
  'hr-permit',
  'hr-dept-head',
  'hr-approver',
  'hr-security',
  'it-speedtest',
  'it-wifi',
  'users',
];

export const OWNER_ADMIN_EMAIL = 'mataramit@astonhotelsinternational.com';
export const DEFAULT_OWNER_USERNAME = 'admin';
export const DEFAULT_DASHBOARD_SHEETS_URL =
  'https://script.google.com/macros/s/AKfycbw6DrITPYbQW3rGknzUlhC1h7yAkfyydah3TFoI5aH9GO6bjQ6CC-zt4ps8ix0NwCPvrA/exec';

export type UserAuthType = 'staff';
export type AccessRequestStatus = 'pending' | 'approved' | 'rejected';

export interface UserAccessRecord {
  id: string;
  authType?: UserAuthType | string;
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
  biometricCredentials?: BiometricCredentialRecord[];
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export type PublicUserAccessRecord = Omit<
  UserAccessRecord,
  'passwordHash' | 'passwordSalt' | 'biometricCredentials'
> & {
  hasPassword: boolean;
  biometricCount?: number;
};

export interface AccessRequestRecord {
  id: string;
  status: AccessRequestStatus;
  authType: UserAuthType | string;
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
  seenAppUpdateIds?: Record<string, string[]>;
  approvalEmailConfig?: ApprovalEmailStoredConfig;
  approvalEmailUsedNonces?: string[];
  approvalGroupResults?: Record<
    string,
    { by: string; decision: 'approve' | 'reject'; at: string }
  >;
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
  authType?: UserAuthType | string;
  email?: string;
  username?: string;
  id?: string;
}): string {
  if (user.username) {
    return `staff:${normalizeUsername(user.username)}`;
  }
  if (user.email) {
    return `email:${normalizeEmail(user.email)}`;
  }
  return `id:${String(user.id || '').toLowerCase()}`;
}

export function toPublicUserRecord(
  user: UserAccessRecord
): PublicUserAccessRecord {
  const { passwordHash, passwordSalt, biometricCredentials, ...pub } = user;
  return {
    ...pub,
    authType: 'staff',
    hasPassword: Boolean(passwordHash && passwordSalt),
    biometricCount: Array.isArray(biometricCredentials)
      ? biometricCredentials.length
      : 0,
  };
}

export function toPublicAccessRequest(
  reqItem: AccessRequestRecord
): PublicAccessRequestRecord {
  const { passwordHash: _h, passwordSalt: _s, ...pub } = reqItem;
  return {
    ...pub,
    authType: 'staff',
  };
}

function deriveUniqueUsername(
  seedSource: string,
  usedUsernames: Set<string>,
  fallbackPrefix = 'user'
): string {
  let base = seedSource
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
  if (base.length < 3) {
    base = `${fallbackPrefix}${base}`.replace(/[^a-z0-9._-]/g, '');
  }
  if (base.length < 3) {
    base = `${fallbackPrefix}01`;
  }
  base = base.slice(0, 34);
  let candidate = base;
  let counter = 2;
  while (usedUsernames.has(candidate) || !isValidUsernameFormat(candidate)) {
    const suffix = String(counter++);
    candidate = `${base.slice(0, 40 - suffix.length)}${suffix}`;
  }
  usedUsernames.add(candidate);
  return candidate;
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
        authType: 'staff',
        username: DEFAULT_OWNER_USERNAME,
        email: `${DEFAULT_OWNER_USERNAME}@staff.astonmataram.local`,
        contactEmail: OWNER_ADMIN_EMAIL,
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

function isOwnerRecord(user: Partial<UserAccessRecord>): boolean {
  return Boolean(
    user.id === 'usr-owner-aston-it' ||
      Boolean(user.isOwner) ||
      normalizeEmail(user.email || '') === OWNER_ADMIN_EMAIL
  );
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
    const normalized: UserAccessRecord = {
      ...raw,
      authType: 'staff',
      email: raw.email ? normalizeEmail(raw.email) : '',
      username: raw.username ? normalizeUsername(raw.username) : undefined,
      contactEmail: raw.contactEmail
        ? normalizeEmail(raw.contactEmail)
        : undefined,
      permissions: sanitizePermissions(raw.permissions),
    };
    if (raw.authType !== 'staff') {
      changed = true;
    }
    const key = getCanonicalUserIdentityKey(normalized);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, normalized);
      continue;
    }

    changed = true;
    const preferIncoming =
      isOwnerRecord(normalized) ||
      (normalized.updatedAt || '') > (existing.updatedAt || '');
    const primary = preferIncoming ? normalized : existing;
    const secondary = preferIncoming ? existing : normalized;

    map.set(key, {
      ...secondary,
      ...primary,
      authType: 'staff',
      id:
        isOwnerRecord(existing) || isOwnerRecord(primary)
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

  let ownerIdx = db.users.findIndex((u) => u.id === 'usr-owner-aston-it');
  if (ownerIdx === -1) {
    ownerIdx = db.users.findIndex((u) => isOwnerRecord(u));
  }
  if (ownerIdx === -1) {
    db.users.unshift({
      id: 'usr-owner-aston-it',
      authType: 'staff',
      username: DEFAULT_OWNER_USERNAME,
      email: `${DEFAULT_OWNER_USERNAME}@staff.astonmataram.local`,
      contactEmail: OWNER_ADMIN_EMAIL,
      displayName: 'Aston Inn Mataram IT',
      department: 'IT',
      isActive: true,
      isOwner: true,
      permissions: [...ALL_MENU_PERMISSIONS],
      createdAt: now,
      updatedAt: now,
    });
    ownerIdx = 0;
    changed = true;
  }

  const usedUsernames = new Set<string>();
  const owner = db.users[ownerIdx];
  const ownerPerms = new Set<MenuPermissionKey>(owner.permissions);
  for (const p of ALL_MENU_PERMISSIONS) {
    if (!ownerPerms.has(p)) {
      ownerPerms.add(p);
      changed = true;
    }
  }
  const cleanOwnerUsername =
    owner.username && isValidUsernameFormat(normalizeUsername(owner.username))
      ? normalizeUsername(owner.username)
      : DEFAULT_OWNER_USERNAME;
  usedUsernames.add(cleanOwnerUsername);

  const ownerContactEmail =
    owner.contactEmail ||
    (owner.email && !owner.email.endsWith('@staff.astonmataram.local')
      ? normalizeEmail(owner.email)
      : OWNER_ADMIN_EMAIL);

  if (
    owner.id !== 'usr-owner-aston-it' ||
    !owner.isOwner ||
    !owner.isActive ||
    owner.authType !== 'staff' ||
    owner.username !== cleanOwnerUsername ||
    owner.contactEmail !== ownerContactEmail
  ) {
    changed = true;
  }

  db.users[ownerIdx] = {
    ...owner,
    id: 'usr-owner-aston-it',
    authType: 'staff',
    username: cleanOwnerUsername,
    email: `${cleanOwnerUsername}@staff.astonmataram.local`,
    ...(ownerContactEmail ? { contactEmail: ownerContactEmail } : {}),
    department: owner.department || 'IT',
    isOwner: true,
    isActive: true,
    permissions: ALL_MENU_PERMISSIONS.filter((p) => ownerPerms.has(p)),
  };

  for (let i = 0; i < db.users.length; i++) {
    if (i === ownerIdx) continue;
    const u = db.users[i];
    const currentU =
      u.username && isValidUsernameFormat(normalizeUsername(u.username))
        ? normalizeUsername(u.username)
        : '';
    const nextUsername =
      currentU && !usedUsernames.has(currentU)
        ? (() => {
            usedUsernames.add(currentU);
            return currentU;
          })()
        : deriveUniqueUsername(
            u.username || u.email?.split('@')[0] || u.displayName || u.id,
            usedUsernames
          );
    const nextContactEmail =
      u.contactEmail ||
      (u.email &&
      isValidEmailFormat(normalizeEmail(u.email)) &&
      !normalizeEmail(u.email).endsWith('@staff.astonmataram.local')
        ? normalizeEmail(u.email)
        : undefined);
    const nextEmail = `${nextUsername}@staff.astonmataram.local`;
    if (
      u.authType !== 'staff' ||
      u.username !== nextUsername ||
      u.isOwner !== false ||
      u.contactEmail !== nextContactEmail ||
      u.email !== nextEmail
    ) {
      changed = true;
      db.users[i] = {
        ...u,
        authType: 'staff',
        username: nextUsername,
        email: nextEmail,
        ...(nextContactEmail ? { contactEmail: nextContactEmail } : {}),
        isOwner: false,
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
      seenAppUpdateIds:
        parsed.seenAppUpdateIds && typeof parsed.seenAppUpdateIds === 'object'
          ? parsed.seenAppUpdateIds
          : {},
      approvalEmailConfig: resolveDefaultApprovalEmailConfig(
        parsed.approvalEmailConfig
      ),
      approvalEmailUsedNonces: Array.isArray(parsed.approvalEmailUsedNonces)
        ? parsed.approvalEmailUsedNonces.filter((n) => typeof n === 'string').slice(0, 500)
        : [],
      approvalGroupResults:
        parsed.approvalGroupResults && typeof parsed.approvalGroupResults === 'object'
          ? parsed.approvalGroupResults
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

  needsOwnerPasswordSetup(): boolean {
    const db = loadDatabase();
    const owner =
      db.users.find((u) => u.id === 'usr-owner-aston-it') ||
      db.users.find((u) => isOwnerRecord(u));
    return Boolean(!owner || !owner.passwordHash || !owner.passwordSalt);
  },

  isUnseededDatabase(): boolean {
    const db = loadDatabase();
    return !db.users.some((u) => Boolean(u.passwordHash && u.passwordSalt));
  },

  async applyEnvDefaultAdminPasswordIfNeeded(
    envUsername?: string,
    envPassword?: string
  ): Promise<void> {
    const cleanPassword = (envPassword || '').trim();
    if (cleanPassword.length < 4) return;
    const db = loadDatabase();
    let idx = db.users.findIndex((u) => u.id === 'usr-owner-aston-it');
    if (idx === -1) {
      idx = db.users.findIndex((u) => isOwnerRecord(u));
    }
    if (idx === -1) return;
    const owner = db.users[idx];
    if (owner.passwordHash && owner.passwordSalt) return;

    let nextUsername = owner.username || DEFAULT_OWNER_USERNAME;
    if (envUsername && isValidUsernameFormat(normalizeUsername(envUsername))) {
      const candidate = normalizeUsername(envUsername);
      const conflict = db.users.some(
        (u, i) => i !== idx && normalizeUsername(u.username || '') === candidate
      );
      if (!conflict) {
        nextUsername = candidate;
      }
    }
    const hashed = await hashPasswordPbkdf2(cleanPassword);
    db.users[idx] = {
      ...owner,
      username: nextUsername,
      email: `${nextUsername}@staff.astonmataram.local`,
      passwordHash: hashed.hashHex,
      passwordSalt: hashed.saltHex,
      updatedAt: new Date().toISOString(),
    };
    saveDatabase(db);
  },

  findUserById(id: string): UserAccessRecord | null {
    const targetId = String(id || '').trim();
    if (!targetId) return null;
    const db = loadDatabase();
    return db.users.find((u) => u.id === targetId) ?? null;
  },

  findUserByUsername(username: string): UserAccessRecord | null {
    const target = normalizeUsername(username);
    if (!target) return null;
    const db = loadDatabase();
    return (
      db.users.find((u) => normalizeUsername(u.username || '') === target) ??
      null
    );
  },

  findUserByIdentity(identity: {
    authType?: UserAuthType | string;
    email?: string;
    username?: string;
    id?: string;
  }): UserAccessRecord | null {
    if (identity.username) {
      const byUsername = this.findUserByUsername(identity.username);
      if (byUsername) return byUsername;
    }
    if (identity.id) {
      const byId = this.findUserById(identity.id);
      if (byId) return byId;
    }
    if (identity.email) {
      const targetEmail = normalizeEmail(identity.email);
      const db = loadDatabase();
      return (
        db.users.find(
          (u) =>
            normalizeEmail(u.email) === targetEmail ||
            normalizeEmail(u.contactEmail || '') === targetEmail
        ) ?? null
      );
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
        (u.username && normalizeUsername(u.username) === targetUsername) ||
        (targetEmail && normalizeEmail(u.email) === targetEmail)
    );
    if (idx === -1) return null;

    const existing = db.users[idx];
    const isOwner = isOwnerRecord(existing);

    const nextPermissions =
      patch.permissions !== undefined
        ? sanitizePermissions(patch.permissions)
        : existing.permissions;

    if (isOwner && !nextPermissions.includes('users')) {
      nextPermissions.push('users');
    }

    let nextPasswordHash = existing.passwordHash;
    let nextPasswordSalt = existing.passwordSalt;
    if (patch.password !== undefined && patch.password.trim()) {
      if (patch.password.trim().length < 4) {
        throw new Error('Password karyawan minimal 4 karakter.');
      }
      const hashed = await hashPasswordPbkdf2(patch.password.trim());
      nextPasswordHash = hashed.hashHex;
      nextPasswordSalt = hashed.saltHex;
    }

    let nextUsername = existing.username;
    let nextEmail = existing.email;
    if (patch.username !== undefined) {
      const cleanU = normalizeUsername(patch.username);
      if (!isValidUsernameFormat(cleanU)) {
        throw new Error(
          'Username harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).'
        );
      }
      const duplicate = db.users.some(
        (u, i) => i !== idx && normalizeUsername(u.username || '') === cleanU
      );
      if (duplicate) {
        throw new Error(`Username "${cleanU}" sudah digunakan karyawan lain.`);
      }
      nextUsername = cleanU;
      nextEmail = `${cleanU}@staff.astonmataram.local`;
    }

    let nextContactEmail = existing.contactEmail;
    if (patch.contactEmail !== undefined) {
      const cleanContact = normalizeEmail(patch.contactEmail);
      if (!cleanContact) {
        nextContactEmail = undefined;
      } else {
        if (!isValidEmailFormat(cleanContact)) {
          throw new Error('Format alamat email tidak valid.');
        }
        nextContactEmail = cleanContact;
      }
    } else if (patch.email !== undefined) {
      const cleanContact = normalizeEmail(patch.email);
      if (cleanContact && isValidEmailFormat(cleanContact) && !cleanContact.endsWith('@staff.astonmataram.local')) {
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
      authType: 'staff',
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
    authType?: UserAuthType | string;
    email?: string;
    contactEmail?: string;
    username?: string;
    password?: string;
    displayName: string;
    department: string;
    whatsappNumber: string;
  }): Promise<PublicAccessRequestRecord> {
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

    const rawContactInput = (input.contactEmail ?? input.email ?? '').trim();
    const cleanContactEmail = normalizeEmail(rawContactInput);
    if (!cleanContactEmail || !isValidEmailFormat(cleanContactEmail)) {
      throw new Error(
        'Email kontak wajib diisi dengan format yang valid (contoh: budi@email.com).'
      );
    }

    const existsStaff = db.users.some(
      (u) => normalizeUsername(u.username || '') === username
    );
    if (existsStaff) {
      throw new Error(
        `Username "${username}" sudah terdaftar. Silakan langsung Login atau pilih username lain.`
      );
    }
    const pendingStaffDup = db.accessRequests.some(
      (r) =>
        r.status === 'pending' &&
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

  updateAccessRequest(
    requestId: string,
    patch: {
      displayName?: string;
      username?: string;
      department?: string;
      whatsappNumber?: string;
      contactEmail?: string;
    }
  ): PublicAccessRequestRecord {
    const db = loadDatabase();
    const idx = db.accessRequests.findIndex((r) => r.id === requestId);
    if (idx === -1) {
      throw new Error('Permintaan akses tidak ditemukan.');
    }
    const existing = db.accessRequests[idx];
    if (existing.status !== 'pending') {
      throw new Error('Hanya permintaan berstatus Pending yang dapat diedit.');
    }

    const displayName =
      patch.displayName !== undefined
        ? patch.displayName.trim().slice(0, 100)
        : existing.displayName;
    if (!displayName) throw new Error('Nama lengkap wajib diisi.');

    const department =
      patch.department !== undefined
        ? patch.department.trim().slice(0, 80)
        : existing.department;
    if (!department) throw new Error('Departemen wajib diisi.');

    const whatsappNumber =
      patch.whatsappNumber !== undefined
        ? normalizeWhatsAppNumber(patch.whatsappNumber)
        : existing.whatsappNumber;
    if (!isValidWhatsAppNumber(whatsappNumber)) {
      throw new Error('Nomor WhatsApp wajib valid (8–16 digit).');
    }

    const contactEmail =
      patch.contactEmail !== undefined
        ? normalizeEmail(patch.contactEmail)
        : existing.contactEmail || existing.email || '';
    if (!contactEmail || !isValidEmailFormat(contactEmail)) {
      throw new Error('Email kontak wajib valid.');
    }

    const username =
      patch.username !== undefined
        ? normalizeUsername(patch.username)
        : existing.username || '';
    if (!isValidUsernameFormat(username)) {
      throw new Error(
        'Username minimal 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau hubung).'
      );
    }

    const dupUser = db.users.some(
      (u) => normalizeUsername(u.username || '') === username
    );
    if (dupUser) {
      throw new Error(`Username "${username}" sudah digunakan akun aktif.`);
    }
    const dupReq = db.accessRequests.some(
      (r) =>
        r.id !== requestId &&
        r.status === 'pending' &&
        normalizeUsername(r.username || '') === username
    );
    if (dupReq) {
      throw new Error(`Username "${username}" sudah dipakai permintaan pending lain.`);
    }

    const updated: AccessRequestRecord = {
      ...existing,
      displayName,
      username,
      department,
      whatsappNumber,
      contactEmail,
    };
    db.accessRequests[idx] = updated;
    saveDatabase(db);
    return toPublicAccessRequest(updated);
  },

  getApprovalEmailConfig(): ApprovalEmailStoredConfig {
    const db = loadDatabase();
    return resolveDefaultApprovalEmailConfig(db.approvalEmailConfig);
  },

  getApprovalEmailPublicConfig(): ApprovalEmailPublicConfig {
    return toPublicApprovalEmailConfig(this.getApprovalEmailConfig());
  },

  saveApprovalEmailConfig(
    patch: Partial<ApprovalEmailStoredConfig> & { clearSecret?: boolean }
  ): ApprovalEmailPublicConfig {
    const db = loadDatabase();
    const prev = resolveDefaultApprovalEmailConfig(db.approvalEmailConfig);
    const nextSecret = patch.clearSecret
      ? ''
      : typeof patch.secretToken === 'string' && patch.secretToken.trim()
        ? patch.secretToken.trim()
        : prev.secretToken || '';
    const next = sanitizeApprovalEmailConfig({
      enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : prev.enabled,
      scriptUrl:
        patch.scriptUrl !== undefined ? patch.scriptUrl : prev.scriptUrl,
      secretToken: nextSecret,
      appBaseUrl:
        patch.appBaseUrl !== undefined ? patch.appBaseUrl : prev.appBaseUrl,
      extraLeaderEmails:
        patch.extraLeaderEmails !== undefined
          ? patch.extraLeaderEmails
          : prev.extraLeaderEmails,
    });
    db.approvalEmailConfig = next;
    saveDatabase(db);
    return toPublicApprovalEmailConfig(next);
  },

  isApprovalNonceUsed(jti: string): boolean {
    const db = loadDatabase();
    return Boolean(db.approvalEmailUsedNonces?.includes(jti));
  },

  markApprovalNonceUsed(jti: string): void {
    const db = loadDatabase();
    const list = Array.isArray(db.approvalEmailUsedNonces)
      ? [...db.approvalEmailUsedNonces]
      : [];
    if (!list.includes(jti)) {
      list.unshift(jti);
    }
    db.approvalEmailUsedNonces = list.slice(0, 500);
    saveDatabase(db);
  },

  getApprovalGroupResult(
    groupId: string
  ): { by: string; decision: 'approve' | 'reject'; at: string } | null {
    if (!groupId) return null;
    const db = loadDatabase();
    return db.approvalGroupResults?.[groupId] ?? null;
  },

  markApprovalGroupResult(
    groupId: string,
    info: { by: string; decision: 'approve' | 'reject'; at: string }
  ): void {
    if (!groupId) return;
    const db = loadDatabase();
    const map: Record<
      string,
      { by: string; decision: 'approve' | 'reject'; at: string }
    > = {
      ...(db.approvalGroupResults ?? {}),
      [groupId]: info,
    };
    const entries = Object.entries(map)
      .sort((a, b) => String(b[1]?.at || '').localeCompare(String(a[1]?.at || '')))
      .slice(0, 300);
    db.approvalGroupResults = Object.fromEntries(entries);
    saveDatabase(db);
  },

  findApprovalLeaderEmails(
    matcher: (user: PublicUserAccessRecord) => boolean
  ): Array<{ email: string; name: string }> {
    const db = loadDatabase();
    const results: Array<{ email: string; name: string }> = [];
    const seen = new Set<string>();
    for (const raw of db.users) {
      if (!raw.isActive) continue;
      const pub = toPublicUserRecord(raw);
      if (!matcher(pub)) continue;
      const candidate = normalizeEmail(raw.contactEmail || '');
      const fallback = normalizeEmail(raw.email || '');
      const validEmail =
        candidate && isValidEmailFormat(candidate)
          ? candidate
          : fallback &&
              isValidEmailFormat(fallback) &&
              !fallback.endsWith('.local')
            ? fallback
            : '';
      if (validEmail && !seen.has(validEmail)) {
        seen.add(validEmail);
        results.push({ email: validEmail, name: raw.displayName || raw.username || 'Leader' });
      }
    }
    return results;
  },

  findApprovalLeaderPhones(
    matcher: (user: PublicUserAccessRecord) => boolean
  ): Array<{ phone: string; name: string; email: string }> {
    const db = loadDatabase();
    const results: Array<{ phone: string; name: string; email: string }> = [];
    const seen = new Set<string>();
    for (const raw of db.users) {
      if (!raw.isActive) continue;
      const pub = toPublicUserRecord(raw);
      if (!matcher(pub)) continue;
      const digits = String(raw.whatsappNumber || '').replace(/\D/g, '');
      const normalized = digits.startsWith('0')
        ? `62${digits.slice(1)}`
        : digits;
      if (normalized.length < 8 || normalized.length > 16) continue;
      if (!seen.has(normalized)) {
        seen.add(normalized);
        results.push({
          phone: normalized,
          name: raw.displayName || raw.username || 'Leader',
          email: raw.contactEmail || raw.email || '',
        });
      }
    }
    return results;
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
    let createdUser: UserAccessRecord;
    if (dupIdx !== -1) {
      createdUser = {
        ...db.users[dupIdx],
        authType: 'staff',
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

    const updatedReq: AccessRequestRecord = {
      ...reqItem,
      authType: 'staff',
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
      (u) => normalizeUsername(u.username || '') === cleanU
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

  updateSelfProfile(
    identity: { authType?: UserAuthType | string; email?: string; username?: string },
    input: {
      displayName?: string;
      department?: string;
      whatsappNumber?: string;
      contactEmail?: string;
      avatarUrl?: string;
    }
  ): PublicUserAccessRecord {
    const db = loadDatabase();
    const idx = db.users.findIndex((u) => {
      if (identity.username) {
        return (
          normalizeUsername(u.username || '') ===
          normalizeUsername(identity.username)
        );
      }
      if (identity.email) {
        return (
          normalizeEmail(u.email) === normalizeEmail(identity.email) ||
          normalizeEmail(u.contactEmail || '') === normalizeEmail(identity.email)
        );
      }
      return false;
    });

    if (idx === -1) {
      throw new Error('Akun pengguna tidak ditemukan.');
    }

    const existing = db.users[idx];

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
    if (input.contactEmail !== undefined) {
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
    identity: { authType?: UserAuthType | string; email?: string; username?: string },
    currentPassword: string,
    newPassword: string
  ): Promise<PublicUserAccessRecord> {
    const db = loadDatabase();
    const idx = db.users.findIndex((u) => {
      if (identity.username) {
        return (
          normalizeUsername(u.username || '') ===
          normalizeUsername(identity.username)
        );
      }
      if (identity.email) {
        return (
          normalizeEmail(u.email) === normalizeEmail(identity.email) ||
          normalizeEmail(u.contactEmail || '') === normalizeEmail(identity.email)
        );
      }
      return false;
    });
    if (idx === -1) {
      throw new Error('Akun pengguna tidak ditemukan.');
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

  getSeenAppUpdateIds(actorKey: string): string[] {
    const db = loadDatabase();
    const list = db.seenAppUpdateIds?.[actorKey];
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : [];
  },

  markAppUpdatesSeen(actorKey: string, ids: string[]): string[] {
    const db = loadDatabase();
    if (!db.seenAppUpdateIds || typeof db.seenAppUpdateIds !== 'object') {
      db.seenAppUpdateIds = {};
    }
    const prev = Array.isArray(db.seenAppUpdateIds[actorKey])
      ? [...db.seenAppUpdateIds[actorKey]]
      : [];
    for (const raw of ids) {
      if (typeof raw !== 'string') continue;
      const clean = raw.trim().slice(0, 120);
      if (clean && !prev.includes(clean)) {
        prev.unshift(clean);
      }
    }
    const next = prev.slice(0, 200);
    db.seenAppUpdateIds[actorKey] = next;
    saveDatabase(db);
    return next;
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
    const targetUsername = normalizeUsername(id);
    const idx = db.users.findIndex(
      (u) =>
        u.id === id ||
        (u.username && normalizeUsername(u.username) === targetUsername)
    );
    if (idx === -1) return false;
    const target = db.users[idx];
    if (isOwnerRecord(target)) {
      throw new Error('Akun admin utama tidak dapat dihapus.');
    }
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
      users: db.users.map((u) => ({
        ...u,
        authType: 'staff',
      })),
      accessRequests: db.accessRequests.map((r) => ({
        ...r,
        authType: 'staff',
      })),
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
    signageProvider: DashboardSyncSnapshotProvider,
    timeoutMs = 25000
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
      timeoutMs,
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
        const key = getCanonicalUserIdentityKey({
          authType: 'staff',
          email: raw.email,
          username: raw.username,
          id: raw.id,
        });
        const localMatch =
          (raw.id ? existingById.get(raw.id) : undefined) ||
          existingByIdentity.get(key) ||
          (raw.contactEmail
            ? db.users.find(
                (u) =>
                  normalizeEmail(u.contactEmail || '') ===
                  normalizeEmail(raw.contactEmail || '')
              )
            : undefined);
        const now = new Date().toISOString();
        const rawContact =
          typeof raw.contactEmail === 'string' && raw.contactEmail
            ? normalizeEmail(raw.contactEmail)
            : raw.email && !normalizeEmail(raw.email).endsWith('@staff.astonmataram.local')
              ? normalizeEmail(raw.email)
              : localMatch?.contactEmail;
        let incomingHash =
          typeof raw.passwordHash === 'string' && raw.passwordHash
            ? raw.passwordHash
            : undefined;
        let incomingSalt =
          typeof raw.passwordSalt === 'string' && raw.passwordSalt
            ? raw.passwordSalt
            : undefined;
        if (!incomingHash || !incomingSalt) {
          const sheetPwdRaw =
            typeof (raw as { sheetPassword?: unknown }).sheetPassword === 'string'
              ? (raw as { sheetPassword: string }).sheetPassword.trim()
              : typeof (raw as { password?: unknown }).password === 'string'
                ? (raw as { password: string }).password.trim()
                : '';
          if (sheetPwdRaw.length >= 4) {
            const hashed = await hashPasswordPbkdf2(sheetPwdRaw);
            incomingHash = hashed.hashHex;
            incomingSalt = hashed.saltHex;
          }
        }
        const preferIncomingAuth =
          Boolean(incomingHash && incomingSalt) &&
          (!localMatch?.passwordHash ||
            !localMatch?.passwordSalt ||
            String(raw.updatedAt || '') >= String(localMatch.updatedAt || ''));

        nextUsers.push({
          id:
            typeof raw.id === 'string' && raw.id
              ? raw.id
              : localMatch?.id || `stf-${crypto.randomUUID().slice(0, 8)}`,
          authType: 'staff',
          email: raw.email ? normalizeEmail(raw.email) : localMatch?.email || '',
          ...(rawContact ? { contactEmail: rawContact } : {}),
          ...(raw.username
            ? { username: normalizeUsername(raw.username) }
            : localMatch?.username
              ? { username: localMatch.username }
              : {}),
          passwordHash: preferIncomingAuth
            ? incomingHash
            : localMatch?.passwordHash || incomingHash,
          passwordSalt: preferIncomingAuth
            ? incomingSalt
            : localMatch?.passwordSalt || incomingSalt,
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
          isOwner: Boolean(raw.isOwner) || isOwnerRecord(raw),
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
          authType: 'staff',
          ...(raw.email ? { email: normalizeEmail(raw.email) } : {}),
          ...(raw.contactEmail
            ? { contactEmail: normalizeEmail(raw.contactEmail) }
            : {}),
          ...(raw.username
            ? { username: normalizeUsername(raw.username) }
            : {}),
          passwordHash:
            typeof raw.passwordHash === 'string' && raw.passwordHash
              ? raw.passwordHash
              : prevReq?.passwordHash,
          passwordSalt:
            typeof raw.passwordSalt === 'string' && raw.passwordSalt
              ? raw.passwordSalt
              : prevReq?.passwordSalt,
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

  listUserBiometrics(identity: {
    authType?: UserAuthType | string;
    email?: string;
    username?: string;
  }): PublicBiometricCredential[] {
    const db = loadDatabase();
    const user = db.users.find((u) => {
      if (identity.username) {
        return (
          normalizeUsername(u.username || '') ===
          normalizeUsername(identity.username)
        );
      }
      if (identity.email) {
        return (
          normalizeEmail(u.email) === normalizeEmail(identity.email) ||
          normalizeEmail(u.contactEmail || '') === normalizeEmail(identity.email)
        );
      }
      return false;
    });
    if (!user || !Array.isArray(user.biometricCredentials)) return [];
    return user.biometricCredentials.map(toPublicBiometricCredential);
  },

  addUserBiometric(
    identity: { authType?: UserAuthType | string; email?: string; username?: string },
    credential: BiometricCredentialRecord
  ): PublicBiometricCredential[] {
    const db = loadDatabase();
    const idx = db.users.findIndex((u) => {
      if (identity.username) {
        return (
          normalizeUsername(u.username || '') ===
          normalizeUsername(identity.username)
        );
      }
      if (identity.email) {
        return (
          normalizeEmail(u.email) === normalizeEmail(identity.email) ||
          normalizeEmail(u.contactEmail || '') === normalizeEmail(identity.email)
        );
      }
      return false;
    });
    if (idx === -1) {
      throw new Error('Akun pengguna tidak ditemukan.');
    }
    const existing = Array.isArray(db.users[idx].biometricCredentials)
      ? db.users[idx].biometricCredentials!.filter((c) => c.id !== credential.id)
      : [];
    // Also ensure credential ID is not bound to another account
    for (let i = 0; i < db.users.length; i += 1) {
      if (i === idx || !Array.isArray(db.users[i].biometricCredentials)) continue;
      const filtered = db.users[i].biometricCredentials!.filter(
        (c) => c.id !== credential.id
      );
      if (filtered.length !== db.users[i].biometricCredentials!.length) {
        db.users[i] = { ...db.users[i], biometricCredentials: filtered };
      }
    }
    const nextList = [credential, ...existing].slice(
      0,
      MAX_BIOMETRIC_CREDENTIALS_PER_USER
    );
    db.users[idx] = {
      ...db.users[idx],
      biometricCredentials: nextList,
      updatedAt: new Date().toISOString(),
    };
    saveDatabase(db);
    return nextList.map(toPublicBiometricCredential);
  },

  removeUserBiometric(
    identity: { authType?: UserAuthType | string; email?: string; username?: string },
    credentialId: string
  ): PublicBiometricCredential[] {
    const cleanId = (credentialId || '').trim();
    if (!cleanId) {
      throw new Error('ID kredensial biometrik wajib diisi.');
    }
    const db = loadDatabase();
    const idx = db.users.findIndex((u) => {
      if (identity.username) {
        return (
          normalizeUsername(u.username || '') ===
          normalizeUsername(identity.username)
        );
      }
      if (identity.email) {
        return (
          normalizeEmail(u.email) === normalizeEmail(identity.email) ||
          normalizeEmail(u.contactEmail || '') === normalizeEmail(identity.email)
        );
      }
      return false;
    });
    if (idx === -1) {
      throw new Error('Akun pengguna tidak ditemukan.');
    }
    const current = Array.isArray(db.users[idx].biometricCredentials)
      ? db.users[idx].biometricCredentials!
      : [];
    const nextList = current.filter((c) => c.id !== cleanId);
    if (nextList.length !== current.length) {
      db.users[idx] = {
        ...db.users[idx],
        biometricCredentials: nextList,
        updatedAt: new Date().toISOString(),
      };
      saveDatabase(db);
    }
    return nextList.map(toPublicBiometricCredential);
  },

  findUserByBiometricCredentialId(credentialId: string): {
    user: UserAccessRecord;
    credential: BiometricCredentialRecord;
  } | null {
    const cleanId = (credentialId || '').trim();
    if (!cleanId) return null;
    const db = loadDatabase();
    for (const user of db.users) {
      if (!Array.isArray(user.biometricCredentials)) continue;
      const found = user.biometricCredentials.find((c) => c.id === cleanId);
      if (found) {
        return { user, credential: found };
      }
    }
    return null;
  },

  recordBiometricLoginSuccess(
    userId: string,
    credentialId: string,
    nextSignCount?: number
  ): PublicUserAccessRecord | null {
    const db = loadDatabase();
    const idx = db.users.findIndex((u) => u.id === userId);
    if (idx === -1) return null;
    const now = new Date().toISOString();
    const user = db.users[idx];
    const nextCreds = Array.isArray(user.biometricCredentials)
      ? user.biometricCredentials.map((c) =>
          c.id === credentialId
            ? {
                ...c,
                lastUsedAt: now,
                ...(typeof nextSignCount === 'number'
                  ? { signCount: Math.max(c.signCount, nextSignCount) }
                  : {}),
              }
            : c
        )
      : [];
    db.users[idx] = {
      ...user,
      biometricCredentials: nextCreds,
      lastLoginAt: now,
      updatedAt: now,
    };
    saveDatabase(db);
    return toPublicUserRecord(db.users[idx]);
  },
};
