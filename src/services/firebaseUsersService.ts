import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { MenuPermissionKey, UserAccessRecordDto } from './authClient';

export const OWNER_ADMIN_EMAIL = 'mataramit@astonhotelsinternational.com';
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

const EMAIL_KEY_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export function normalizeEmailKey(raw: string): string {
  return raw.trim().toLowerCase().slice(0, 200);
}

export function isValidEmailKey(email: string): boolean {
  return email.length >= 5 && email.length <= 200 && EMAIL_KEY_REGEX.test(email);
}

export function sanitizePermissions(raw: unknown): MenuPermissionKey[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<MenuPermissionKey>();
  for (const item of raw) {
    if (
      typeof item === 'string' &&
      (ALL_MENU_PERMISSIONS as string[]).includes(item)
    ) {
      valid.add(item as MenuPermissionKey);
    }
  }
  return ALL_MENU_PERMISSIONS.filter((p) => valid.has(p));
}

function sanitizeDisplayName(raw: string | null | undefined, email: string): string {
  const clean = (raw ?? '').trim().slice(0, 100);
  if (clean.length >= 1) return clean;
  const prefix = email.split('@')[0] || 'Staf';
  return prefix.slice(0, 100);
}

function sanitizeAvatarUrl(raw: string | null | undefined): string | undefined {
  const clean = (raw ?? '').trim().slice(0, 500);
  return clean ? clean : undefined;
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: unknown }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val) {
    return val;
  }
  return new Date().toISOString();
}

function docToUserAccessDto(
  docId: string,
  data: Record<string, unknown>
): UserAccessRecordDto {
  const email = normalizeEmailKey(
    typeof data.email === 'string' ? data.email : docId
  );
  const isOwner = email === OWNER_ADMIN_EMAIL || Boolean(data.isOwner);
  const perms = sanitizePermissions(data.permissions);
  if (isOwner && !perms.includes('users')) {
    perms.push('users');
  }
  return {
    id: email,
    email,
    displayName: sanitizeDisplayName(
      typeof data.displayName === 'string' ? data.displayName : undefined,
      email
    ),
    avatarUrl:
      typeof data.avatarUrl === 'string' ? data.avatarUrl : undefined,
    department:
      typeof data.department === 'string' && data.department.trim()
        ? data.department.trim().slice(0, 80)
        : undefined,
    whatsappNumber:
      typeof data.whatsappNumber === 'string' && data.whatsappNumber.trim()
        ? data.whatsappNumber.replace(/\D/g, '').slice(0, 20)
        : undefined,
    isDepartmentAdmin: Boolean(data.isDepartmentAdmin),
    isActive: isOwner ? true : Boolean(data.isActive),
    isOwner,
    permissions: perms,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    lastLoginAt: data.lastLoginAt ? timestampToIso(data.lastLoginAt) : undefined,
  };
}

export async function ensureOwnerOrRecordLogin(
  firebaseUser: User
): Promise<UserAccessRecordDto | null> {
  const rawEmail = firebaseUser.email;
  if (!rawEmail) return null;
  const email = normalizeEmailKey(rawEmail);
  if (!isValidEmailKey(email)) return null;

  const path = `userAccess/${email}`;
  const ref = doc(db, 'userAccess', email);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      if (email === OWNER_ADMIN_EMAIL && firebaseUser.emailVerified) {
        const displayName = sanitizeDisplayName(firebaseUser.displayName, email);
        const avatarUrl = sanitizeAvatarUrl(firebaseUser.photoURL);
        await setDoc(ref, {
          email,
          displayName,
          ...(avatarUrl ? { avatarUrl } : {}),
          isActive: true,
          isOwner: true,
          permissions: [...ALL_MENU_PERMISSIONS],
          createdByUid: firebaseUser.uid.slice(0, 128),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
        });
        const fresh = await getDoc(ref);
        if (fresh.exists()) {
          return docToUserAccessDto(
            fresh.id,
            fresh.data() as Record<string, unknown>
          );
        }
      }
      return null;
    }

    const existingData = snap.data() as Record<string, unknown>;
    const currentDto = docToUserAccessDto(snap.id, existingData);
    const avatarUrl = sanitizeAvatarUrl(firebaseUser.photoURL);
    const patch: Record<string, unknown> = {
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (
      currentDto.isOwner &&
      !ALL_MENU_PERMISSIONS.every((p) => currentDto.permissions.includes(p))
    ) {
      patch.permissions = [...ALL_MENU_PERMISSIONS];
      currentDto.permissions = [...ALL_MENU_PERMISSIONS];
    }
    if (avatarUrl && !existingData.avatarUrl) {
      patch.avatarUrl = avatarUrl;
    }
    if (
      currentDto.displayName === email.split('@')[0] &&
      firebaseUser.displayName
    ) {
      patch.displayName = sanitizeDisplayName(firebaseUser.displayName, email);
    }

    await updateDoc(ref, patch);
    return currentDto;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeMyUserAccess(
  email: string,
  onData: (record: UserAccessRecordDto | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanEmail = normalizeEmailKey(email);
  const path = `userAccess/${cleanEmail}`;
  const ref = doc(db, 'userAccess', cleanEmail);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(docToUserAccessDto(snap.id, snap.data() as Record<string, unknown>));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export function subscribeAllUserAccess(
  onData: (records: UserAccessRecordDto[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'userAccess';
  const colRef = collection(db, path);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const list = snapshot.docs.map((d) =>
        docToUserAccessDto(d.id, d.data() as Record<string, unknown>)
      );
      list.sort((a, b) => {
        if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
        return a.email.localeCompare(b.email);
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

function sanitizeWaNumberForFirestore(raw: string | undefined): string {
  if (!raw) return '';
  let digits = raw.replace(/\D/g, '').slice(0, 20);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  return digits.slice(0, 18);
}

export async function saveGmailUserAccess(input: {
  email: string;
  displayName: string;
  department?: string;
  whatsappNumber?: string;
  isDepartmentAdmin?: boolean;
  permissions: MenuPermissionKey[];
  isActive: boolean;
  actorUid: string;
}): Promise<UserAccessRecordDto> {
  const email = normalizeEmailKey(input.email);
  if (!isValidEmailKey(email)) {
    throw new Error('Format alamat Gmail / Google tidak valid.');
  }

  const isOwner = email === OWNER_ADMIN_EMAIL;
  const permissions = sanitizePermissions(input.permissions);
  if (isOwner && !permissions.includes('users')) {
    permissions.push('users');
  }

  const displayName = sanitizeDisplayName(input.displayName, email);
  const department = (input.department ?? '').trim().slice(0, 80);
  const whatsappNumber = sanitizeWaNumberForFirestore(input.whatsappNumber);
  const isDepartmentAdmin = Boolean(input.isDepartmentAdmin);
  const isActive = isOwner ? true : Boolean(input.isActive);
  const path = `userAccess/${email}`;
  const ref = doc(db, 'userAccess', email);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        displayName,
        department,
        ...(whatsappNumber ? { whatsappNumber } : {}),
        isDepartmentAdmin,
        permissions,
        isActive,
        isOwner,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        email,
        displayName,
        ...(department ? { department } : {}),
        ...(whatsappNumber ? { whatsappNumber } : {}),
        isDepartmentAdmin,
        isActive,
        isOwner,
        permissions,
        createdByUid: input.actorUid.slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const updatedSnap = await getDoc(ref);
    if (updatedSnap.exists()) {
      return docToUserAccessDto(
        updatedSnap.id,
        updatedSnap.data() as Record<string, unknown>
      );
    }
    return {
      id: email,
      email,
      displayName,
      department: department || undefined,
      whatsappNumber: whatsappNumber || undefined,
      isDepartmentAdmin,
      isActive,
      isOwner,
      permissions,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateGmailUserAccess(
  emailKey: string,
  patch: {
    displayName?: string;
    department?: string;
    whatsappNumber?: string;
    isDepartmentAdmin?: boolean;
    permissions?: MenuPermissionKey[];
    isActive?: boolean;
  }
): Promise<UserAccessRecordDto> {
  const email = normalizeEmailKey(emailKey);
  const isOwner = email === OWNER_ADMIN_EMAIL;
  const path = `userAccess/${email}`;
  const ref = doc(db, 'userAccess', email);

  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.displayName !== undefined) {
    updatePayload.displayName = sanitizeDisplayName(patch.displayName, email);
  }
  if (patch.department !== undefined) {
    updatePayload.department = patch.department.trim().slice(0, 80);
  }
  if (patch.whatsappNumber !== undefined) {
    updatePayload.whatsappNumber = sanitizeWaNumberForFirestore(patch.whatsappNumber);
  }
  if (patch.isDepartmentAdmin !== undefined) {
    updatePayload.isDepartmentAdmin = Boolean(patch.isDepartmentAdmin);
  }
  if (patch.permissions !== undefined) {
    const cleanPerms = sanitizePermissions(patch.permissions);
    if (isOwner && !cleanPerms.includes('users')) {
      cleanPerms.push('users');
    }
    updatePayload.permissions = cleanPerms;
  }
  if (patch.isActive !== undefined) {
    updatePayload.isActive = isOwner ? true : Boolean(patch.isActive);
  }
  if (isOwner) {
    updatePayload.isOwner = true;
    updatePayload.isActive = true;
  }

  try {
    await updateDoc(ref, updatePayload);
    const updatedSnap = await getDoc(ref);
    if (!updatedSnap.exists()) {
      throw new Error('Data pengguna tidak ditemukan di Firestore.');
    }
    return docToUserAccessDto(
      updatedSnap.id,
      updatedSnap.data() as Record<string, unknown>
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGmailUserAccess(emailKey: string): Promise<void> {
  const email = normalizeEmailKey(emailKey);
  if (email === OWNER_ADMIN_EMAIL) {
    throw new Error('Akun admin utama tidak dapat dihapus.');
  }
  const path = `userAccess/${email}`;
  const ref = doc(db, 'userAccess', email);
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
