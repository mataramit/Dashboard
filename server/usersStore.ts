import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type MenuPermissionKey = 'signage' | 'dashboard-tv' | 'remote' | 'users';

export const ALL_MENU_PERMISSIONS: MenuPermissionKey[] = [
  'signage',
  'dashboard-tv',
  'remote',
  'users',
];

export const OWNER_ADMIN_EMAIL = 'mataramit@astonhotelsinternational.com';

export interface UserAccessRecord {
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

interface UsersDatabase {
  users: UserAccessRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const USERS_DB_FILE = path.join(DATA_DIR, 'users-db.json');
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  return email.length <= 200 && EMAIL_REGEX.test(email);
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
        email: OWNER_ADMIN_EMAIL,
        displayName: 'Aston Inn Mataram IT',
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
      email: OWNER_ADMIN_EMAIL,
      displayName: 'Aston Inn Mataram IT',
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
    if (!perms.has('users')) {
      perms.add('users');
      changed = true;
    }
    if (
      !perms.has('remote') &&
      perms.has('signage') &&
      perms.has('dashboard-tv') &&
      perms.has('users')
    ) {
      perms.add('remote');
      changed = true;
    }
    if (!owner.isOwner || !owner.isActive) {
      changed = true;
    }
    if (changed) {
      db.users[idx] = {
        ...owner,
        email: OWNER_ADMIN_EMAIL,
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
  listUsers(): UserAccessRecord[] {
    return loadDatabase().users;
  },

  findUserByEmail(email: string): UserAccessRecord | null {
    const target = normalizeEmail(email);
    if (!target) return null;
    const db = loadDatabase();
    return db.users.find((u) => normalizeEmail(u.email) === target) ?? null;
  },

  upsertUser(input: {
    email: string;
    displayName: string;
    permissions: MenuPermissionKey[];
    isActive: boolean;
  }): UserAccessRecord {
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

    const existingIdx = db.users.findIndex(
      (u) => normalizeEmail(u.email) === email
    );

    if (existingIdx !== -1) {
      const existing = db.users[existingIdx];
      const updated: UserAccessRecord = {
        ...existing,
        email,
        displayName:
          input.displayName.trim().slice(0, 100) || existing.displayName,
        isOwner,
        isActive: isOwner ? true : Boolean(input.isActive),
        permissions: cleanPerms,
        updatedAt: now,
      };
      db.users[existingIdx] = updated;
      saveDatabase(db);
      return updated;
    }

    const created: UserAccessRecord = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      email,
      displayName:
        input.displayName.trim().slice(0, 100) || email.split('@')[0],
      isActive: isOwner ? true : Boolean(input.isActive),
      isOwner,
      permissions: cleanPerms,
      createdAt: now,
      updatedAt: now,
    };
    db.users.push(created);
    saveDatabase(db);
    return created;
  },

  updateUser(
    id: string,
    patch: {
      displayName?: string;
      permissions?: MenuPermissionKey[];
      isActive?: boolean;
    }
  ): UserAccessRecord | null {
    const db = loadDatabase();
    const targetEmail = normalizeEmail(id);
    const idx = db.users.findIndex(
      (u) => u.id === id || normalizeEmail(u.email) === targetEmail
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

    const updated: UserAccessRecord = {
      ...existing,
      displayName:
        patch.displayName !== undefined
          ? patch.displayName.trim().slice(0, 100) || existing.displayName
          : existing.displayName,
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
    return updated;
  },

  recordUserLogin(
    email: string,
    profile: { name?: string; picture?: string }
  ): UserAccessRecord | null {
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
    return updated;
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
    const idx = db.users.findIndex((u) => normalizeEmail(u.email) === target);
    if (idx === -1) return false;
    if (db.users[idx].isOwner) return false;
    db.users.splice(idx, 1);
    saveDatabase(db);
    return true;
  },
};
