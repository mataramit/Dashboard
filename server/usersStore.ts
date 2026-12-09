import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { hashPasswordPbkdf2, verifyPasswordPbkdf2 } from './passwordHash.ts';

export type MenuPermissionKey =
  | 'signage'
  | 'dashboard-tv'
  | 'fo'
  | 'fo-fuel'
  | 'fo-car-log'
  | 'fo-offer-handle'
  | 'fo-settings'
  | 'workorder'
  | 'meal'
  | 'meal-canteen'
  | 'meal-hr'
  | 'mod'
  | 'mod-settings'
  | 'remote'
  | 'users';

export const ALL_MENU_PERMISSIONS: MenuPermissionKey[] = [
  'signage',
  'dashboard-tv',
  'fo',
  'fo-fuel',
  'fo-car-log',
  'fo-offer-handle',
  'fo-settings',
  'workorder',
  'meal',
  'meal-canteen',
  'meal-hr',
  'mod',
  'mod-settings',
  'remote',
  'users',
];

export const OWNER_ADMIN_EMAIL = 'mataramit@astonhotelsinternational.com';

export type UserAuthType = 'google' | 'staff';

export interface UserAccessRecord {
  id: string;
  authType?: UserAuthType;
  email: string;
  username?: string;
  passwordHash?: string;
  passwordSalt?: string;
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

export type PublicUserAccessRecord = Omit<
  UserAccessRecord,
  'passwordHash' | 'passwordSalt'
>;

interface UsersDatabase {
  users: UserAccessRecord[];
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

export function toPublicUserRecord(
  user: UserAccessRecord
): PublicUserAccessRecord {
  const { passwordHash: _h, passwordSalt: _s, ...pub } = user;
  return {
    ...pub,
    authType: pub.authType ?? (pub.username ? 'staff' : 'google'),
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
  };
}

function saveDatabase(db: UsersDatabase): void {
  ensureDataDir();
  const tmpFile = `${USERS_DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, USERS_DB_FILE);
}

function ensureOwnerInvariant(db: UsersDatabase): UsersDatabase {
  const now = new Date().toISOString();
  let changed = false;
  const idx = db.users.findIndex(
    (u) => normalizeEmail(u.email) === OWNER_ADMIN_EMAIL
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

  findUserByEmail(email: string): UserAccessRecord | null {
    const target = normalizeEmail(email);
    if (!target) return null;
    const db = loadDatabase();
    return db.users.find((u) => normalizeEmail(u.email) === target) ?? null;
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
    }
  ): Promise<PublicUserAccessRecord | null> {
    const db = loadDatabase();
    const targetEmail = normalizeEmail(id);
    const targetUsername = normalizeUsername(id);
    const idx = db.users.findIndex(
      (u) =>
        u.id === id ||
        normalizeEmail(u.email) === targetEmail ||
        (u.username && normalizeUsername(u.username) === targetUsername)
    );
    if (idx === -1) return null;

    const existing = db.users[idx];
    const isOwner =
      existing.isOwner || normalizeEmail(existing.email) === OWNER_ADMIN_EMAIL;

    const nextPermissions =
      patch.permissions !== undefined
        ? sanitizePermissions(patch.permissions)
        : existing.permissions;

    if (isOwner && !nextPermissions.includes('users')) {
      nextPermissions.push('users');
    }

    let nextPasswordHash = existing.passwordHash;
    let nextPasswordSalt = existing.passwordSalt;
    if (
      patch.password !== undefined &&
      patch.password.trim() &&
      (existing.authType === 'staff' || existing.username)
    ) {
      if (patch.password.trim().length < 4) {
        throw new Error('Password karyawan minimal 4 karakter.');
      }
      const hashed = await hashPasswordPbkdf2(patch.password.trim());
      nextPasswordHash = hashed.hashHex;
      nextPasswordSalt = hashed.saltHex;
    }

    let nextUsername = existing.username;
    if (
      patch.username !== undefined &&
      (existing.authType === 'staff' || existing.username)
    ) {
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
      (u) => normalizeEmail(u.email) === cleanEmail
    );
    if (idx === -1) return null;

    const existing = db.users[idx];
    const now = new Date().toISOString();
    const updated: UserAccessRecord = {
      ...existing,
      avatarUrl: profile.picture || existing.avatarUrl,
      displayName:
        existing.displayName === existing.email.split('@')[0] && profile.name
          ? profile.name.slice(0, 100)
          : existing.displayName,
      lastLoginAt: now,
      updatedAt: now,
    };
    db.users[idx] = updated;
    saveDatabase(db);
    return toPublicUserRecord(updated);
  },

  deleteUser(id: string): boolean {
    const db = loadDatabase();
    const targetEmail = normalizeEmail(id);
    const idx = db.users.findIndex(
      (u) => u.id === id || normalizeEmail(u.email) === targetEmail
    );
    if (idx === -1) return false;
    const target = db.users[idx];
    if (
      target.isOwner ||
      normalizeEmail(target.email) === OWNER_ADMIN_EMAIL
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
};
