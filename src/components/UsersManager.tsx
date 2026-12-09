import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  KeyRound,
  Loader2,
  MessageCircle,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  createOrUpdateUserAccess,
  deleteUserAccess,
  fetchUsersDirectory,
  formatFirebaseAuthError,
  normalizeWhatsAppDisplay,
  updateUserAccess,
  type MenuPermissionKey,
  type UserAccessRecordDto,
  type UserAuthType,
} from '../services/authClient';
import {
  deleteGmailUserAccess,
  saveGmailUserAccess,
  subscribeAllUserAccess,
  updateGmailUserAccess,
} from '../services/firebaseUsersService';
import type { SupportedLocale } from '../types/fleet';
import { FeatureManualButton } from './FeatureManualButton';

interface UsersManagerProps {
  currentUserEmail?: string;
  onUsersChanged?: () => void;
  locale?: SupportedLocale;
}

const DEFAULT_DEPARTMENTS = [
  'Front Office',
  'Housekeeping',
  'Engineering',
  'F&B Service',
  'F&B Kitchen',
  'Finance',
  'Sales & Marketing',
  'HRD',
  'Kantin',
  'Security',
  'IT',
];

const FO_SUB_PERMISSIONS: MenuPermissionKey[] = [
  'fo-fuel',
  'fo-car-log',
  'fo-offer-handle',
  'fo-settings',
];

function hasEffectivePermission(
  permissions: MenuPermissionKey[],
  key: MenuPermissionKey
): boolean {
  if (permissions.includes(key)) return true;
  if (
    FO_SUB_PERMISSIONS.includes(key) &&
    permissions.includes('fo')
  ) {
    return true;
  }
  return false;
}

function toggleGranularPermission(
  current: MenuPermissionKey[],
  key: MenuPermissionKey
): MenuPermissionKey[] {
  const nextSet = new Set<MenuPermissionKey>(current);
  // Expand legacy 'fo' into granular sub-permissions before modifying any FO sub-permission
  if (FO_SUB_PERMISSIONS.includes(key) && nextSet.has('fo')) {
    nextSet.delete('fo');
    for (const sub of FO_SUB_PERMISSIONS) {
      nextSet.add(sub);
    }
  }
  if (nextSet.has(key)) {
    nextSet.delete(key);
  } else {
    nextSet.add(key);
  }
  return Array.from(nextSet);
}

const MENU_OPTIONS: Array<{
  key: MenuPermissionKey;
  label: string;
  desc: string;
}> = [
  {
    key: 'signage',
    label: 'Signage',
    desc: 'Kelola layar TV & promo media',
  },
  {
    key: 'dashboard-tv',
    label: 'TV',
    desc: 'Kelola armada Google TV',
  },
  {
    key: 'fo-fuel',
    label: 'FO · BBM',
    desc: 'Isi bahan bakar & struk Drive',
  },
  {
    key: 'fo-car-log',
    label: 'FO · Car Log',
    desc: 'Keluar/masuk kendaraan hotel',
  },
  {
    key: 'fo-offer-handle',
    label: 'FO · Offer Handle',
    desc: 'Permintaan tamu internal FO',
  },
  {
    key: 'fo-settings',
    label: 'FO · Pengaturan',
    desc: 'Kendaraan, harga BBM & Gateway WA',
  },
  {
    key: 'workorder',
    label: 'Work Order',
    desc: 'Buat & update order antar departemen',
  },
  {
    key: 'meal',
    label: 'Meal · Karyawan',
    desc: 'Scan QR absen makan & isi feedback',
  },
  {
    key: 'meal-canteen',
    label: 'Meal · Ibu Kantin',
    desc: 'Lihat daftar absen makan hari ini',
  },
  {
    key: 'meal-hr',
    label: 'Meal · HR',
    desc: 'QR, section, feedback, edit/hapus & laporan',
  },
  {
    key: 'mod',
    label: 'MOD',
    desc: 'Checklist & inspeksi Manager on Duty',
  },
  {
    key: 'mod-settings',
    label: 'MOD · Pengaturan',
    desc: 'Atur objek verifikasi, QR & Spreadsheet MOD',
  },
  {
    key: 'remote',
    label: 'Remote',
    desc: 'Akses remote layar & transfer file',
  },
  {
    key: 'users',
    label: 'Pengguna',
    desc: 'Kelola akun, dept & hak akses',
  },
];

export const UsersManager: React.FC<UsersManagerProps> = ({
  currentUserEmail,
  onUsersChanged,
  locale = 'id',
}) => {
  const [backendUsers, setBackendUsers] = useState<UserAccessRecordDto[]>([]);
  const [firestoreUsers, setFirestoreUsers] = useState<UserAccessRecordDto[]>([]);
  const [departments, setDepartments] = useState<string[]>(DEFAULT_DEPARTMENTS);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [resetPasswordUserId, setResetPasswordUserId] = useState<string | null>(
    null
  );
  const [resetPasswordValue, setResetPasswordValue] = useState('');

  // Add Form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [authTypeInput, setAuthTypeInput] = useState<UserAuthType>('staff');
  const [emailInput, setEmailInput] = useState('');
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [departmentInput, setDepartmentInput] = useState('Front Office');
  const [customDepartmentInput, setCustomDepartmentInput] = useState('');
  const [whatsappInput, setWhatsappInput] = useState('');
  const [isDeptAdminInput, setIsDeptAdminInput] = useState(false);
  const [permInputs, setPermInputs] = useState<MenuPermissionKey[]>([
    'workorder',
    'fo-fuel',
    'fo-car-log',
  ]);
  const [activeInput, setActiveInput] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [editingWaId, setEditingWaId] = useState<string | null>(null);
  const [editingWaValue, setEditingWaValue] = useState('');

  const loadDirectory = useCallback(async () => {
    try {
      const dir = await fetchUsersDirectory();
      setBackendUsers(dir.users);
      if (dir.departments.length > 0) {
        const merged = Array.from(
          new Set([...dir.departments, ...DEFAULT_DEPARTMENTS])
        );
        setDepartments(merged);
      }
      setError(null);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void loadDirectory();

    if (!auth.currentUser) {
      setFirestoreUsers([]);
      return;
    }

    const unsubscribe = subscribeAllUserAccess(
      (list) => {
        setFirestoreUsers(list);
        setLoading(false);
      },
      () => {
        // Backend directory already covers users list if Firestore is unreachable
        setLoading(false);
      }
    );
    return () => {
      unsubscribe();
    };
  }, [loadDirectory, refreshKey]);

  // Combine backend directory (authoritative for staff & merged Google users) with Firestore updates
  const users = useMemo(() => {
    const map = new Map<string, UserAccessRecordDto>();
    for (const u of firestoreUsers) {
      map.set(u.id.toLowerCase(), { ...u, authType: u.authType ?? 'google' });
    }
    for (const u of backendUsers) {
      const key = u.id.toLowerCase();
      const fsMatch = map.get(key);
      if (fsMatch && (u.authType ?? 'google') === 'google') {
        map.set(key, {
          ...fsMatch,
          ...u,
          department: u.department || fsMatch.department,
          whatsappNumber: u.whatsappNumber || fsMatch.whatsappNumber,
          isDepartmentAdmin:
            u.isDepartmentAdmin !== undefined
              ? u.isDepartmentAdmin
              : fsMatch.isDepartmentAdmin,
          avatarUrl: fsMatch.avatarUrl || u.avatarUrl,
          lastLoginAt: u.lastLoginAt || fsMatch.lastLoginAt,
        });
      } else {
        map.set(key, u);
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
      const aStaff = (a.authType ?? 'google') === 'staff';
      const bStaff = (b.authType ?? 'google') === 'staff';
      if (aStaff !== bStaff) return aStaff ? 1 : -1;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [backendUsers, firestoreUsers]);

  const toggleFormPermission = (key: MenuPermissionKey) => {
    setPermInputs((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const resolvedFormDepartment =
    departmentInput === '__custom__'
      ? customDepartmentInput.trim()
      : departmentInput.trim();

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!resolvedFormDepartment) {
      setError('Pilih atau masukkan departemen karyawan.');
      return;
    }

    const normalizedWa = normalizeWhatsAppDisplay(whatsappInput);
    if (!/^[1-9][0-9]{7,16}$/.test(normalizedWa)) {
      setError(
        'Nomor WhatsApp wajib diisi dengan format valid (8–16 digit, contoh: 081234567890).'
      );
      return;
    }

    if (authTypeInput === 'google') {
      const cleanEmail = emailInput.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        setError('Masukkan alamat Gmail / Google yang valid.');
        return;
      }

      setSubmitting(true);
      try {
        if (auth.currentUser?.uid) {
          await saveGmailUserAccess({
            email: cleanEmail,
            displayName: nameInput.trim(),
            department: resolvedFormDepartment,
            whatsappNumber: normalizedWa,
            isDepartmentAdmin: isDeptAdminInput,
            permissions: permInputs,
            isActive: activeInput,
            actorUid: auth.currentUser.uid,
          }).catch(() => undefined);
        }

        await createOrUpdateUserAccess({
          authType: 'google',
          email: cleanEmail,
          displayName: nameInput.trim() || cleanEmail.split('@')[0],
          department: resolvedFormDepartment,
          whatsappNumber: normalizedWa,
          isDepartmentAdmin: isDeptAdminInput,
          permissions: permInputs,
          isActive: activeInput,
        });

        setEmailInput('');
        setNameInput('');
        setCustomDepartmentInput('');
        setWhatsappInput('');
        setIsDeptAdminInput(false);
        setPermInputs(['workorder', 'fo-fuel', 'fo-car-log']);
        setActiveInput(true);
        setShowAddForm(false);
        await loadDirectory();
        onUsersChanged?.();
      } catch (err) {
        setError(formatFirebaseAuthError(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Staff username/password account
    const cleanUsername = usernameInput.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
      setError(
        'Username minimal 3 karakter (huruf, angka, titik, garis bawah, atau hubung).'
      );
      return;
    }
    if (passwordInput.length < 4) {
      setError('Kata sandi karyawan minimal 4 karakter.');
      return;
    }

    setSubmitting(true);
    try {
      await createOrUpdateUserAccess({
        authType: 'staff',
        username: cleanUsername,
        password: passwordInput,
        displayName: nameInput.trim() || cleanUsername,
        department: resolvedFormDepartment,
        whatsappNumber: normalizedWa,
        isDepartmentAdmin: isDeptAdminInput,
        permissions: permInputs,
        isActive: activeInput,
      });

      setUsernameInput('');
      setPasswordInput('');
      setNameInput('');
      setCustomDepartmentInput('');
      setWhatsappInput('');
      setIsDeptAdminInput(false);
      setPermInputs(['workorder', 'fo-fuel', 'fo-car-log']);
      setActiveInput(true);
      setShowAddForm(false);
      await loadDirectory();
      onUsersChanged?.();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleUserPermission = async (
    user: UserAccessRecordDto,
    permKey: MenuPermissionKey
  ) => {
    if (user.isOwner && permKey === 'users') return;

    const nextPerms = toggleGranularPermission(user.permissions, permKey);

    setSavingId(user.id);
    setError(null);
    try {
      const isGoogle = (user.authType ?? 'google') === 'google';
      if (isGoogle && auth.currentUser?.uid) {
        await updateGmailUserAccess(user.email, {
          permissions: nextPerms,
        }).catch(() => undefined);
      }
      await updateUserAccess(user.id, { permissions: nextPerms });
      await loadDirectory();
      onUsersChanged?.();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleChangeUserDepartment = async (
    user: UserAccessRecordDto,
    nextDepartment: string
  ) => {
    const cleanDept = nextDepartment.trim();
    if (!cleanDept || cleanDept === (user.department || '')) return;

    setSavingId(user.id);
    setError(null);
    try {
      const isGoogle = (user.authType ?? 'google') === 'google';
      if (isGoogle && auth.currentUser?.uid) {
        await updateGmailUserAccess(user.email, {
          department: cleanDept,
        }).catch(() => undefined);
      }
      await updateUserAccess(user.id, { department: cleanDept });
      await loadDirectory();
      onUsersChanged?.();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleDepartmentAdmin = async (user: UserAccessRecordDto) => {
    const nextVal = !user.isDepartmentAdmin;
    if (nextVal) {
      const normalizedWa = normalizeWhatsAppDisplay(user.whatsappNumber);
      if (!/^[1-9][0-9]{7,16}$/.test(normalizedWa)) {
        setError(
          `Isi nomor WhatsApp untuk ${user.displayName} terlebih dahulu sebelum menjadikannya Admin Departemen.`
        );
        setEditingWaId(user.id);
        setEditingWaValue(user.whatsappNumber || '');
        return;
      }
    }

    setSavingId(user.id);
    setError(null);
    try {
      const isGoogle = (user.authType ?? 'google') === 'google';
      if (isGoogle && auth.currentUser?.uid) {
        await updateGmailUserAccess(user.email, {
          isDepartmentAdmin: nextVal,
        }).catch(() => undefined);
      }
      await updateUserAccess(user.id, { isDepartmentAdmin: nextVal });
      await loadDirectory();
      onUsersChanged?.();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveUserWhatsApp = async (user: UserAccessRecordDto) => {
    const normalizedWa = normalizeWhatsAppDisplay(editingWaValue);
    if (!/^[1-9][0-9]{7,16}$/.test(normalizedWa)) {
      setError(
        'Nomor WhatsApp wajib valid (8–16 digit, contoh: 081234567890).'
      );
      return;
    }

    setSavingId(user.id);
    setError(null);
    try {
      const isGoogle = (user.authType ?? 'google') === 'google';
      if (isGoogle && auth.currentUser?.uid) {
        await updateGmailUserAccess(user.email, {
          whatsappNumber: normalizedWa,
        }).catch(() => undefined);
      }
      await updateUserAccess(user.id, { whatsappNumber: normalizedWa });
      setEditingWaId(null);
      setEditingWaValue('');
      await loadDirectory();
      onUsersChanged?.();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleUserActive = async (user: UserAccessRecordDto) => {
    if (user.isOwner) return;
    setSavingId(user.id);
    setError(null);
    try {
      const isGoogle = (user.authType ?? 'google') === 'google';
      if (isGoogle && auth.currentUser?.uid) {
        await updateGmailUserAccess(user.email, {
          isActive: !user.isActive,
        }).catch(() => undefined);
      }
      await updateUserAccess(user.id, { isActive: !user.isActive });
      await loadDirectory();
      onUsersChanged?.();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleResetStaffPassword = async (user: UserAccessRecordDto) => {
    if (resetPasswordValue.length < 4) {
      setError('Password baru minimal 4 karakter.');
      return;
    }
    setSavingId(user.id);
    setError(null);
    try {
      await updateUserAccess(user.id, { password: resetPasswordValue });
      setResetPasswordUserId(null);
      setResetPasswordValue('');
      await loadDirectory();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteUser = async (user: UserAccessRecordDto) => {
    setSavingId(user.id);
    setError(null);
    try {
      const isGoogle = (user.authType ?? 'google') === 'google';
      if (isGoogle && auth.currentUser?.uid) {
        await deleteGmailUserAccess(user.email).catch(() => undefined);
      }
      await deleteUserAccess(user.id);
      setConfirmDeleteId(null);
      await loadDirectory();
      onUsersChanged?.();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-bold text-white">
              Pengguna, Departemen &amp; Hak Akses Menu
            </h1>
            <p className="text-xs text-slate-300 mt-0.5">
              Kelola akun Google (Admin) dan Username/Password (Karyawan), nomor WhatsApp wajib, serta Admin Departemen penerima notifikasi Work Order.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <FeatureManualButton feature="users" locale={locale} />
          <button
            type="button"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={loading}
            aria-label="Muat ulang daftar pengguna"
            className="min-h-[40px] min-w-[40px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768] inline-flex items-center justify-center"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs sm:text-sm font-bold whitespace-nowrap shrink-0"
          >
            {showAddForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showAddForm ? 'Tutup Form' : 'Tambah Akun'}</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-red-400/35 bg-red-500/15 p-4 text-xs sm:text-sm text-red-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-300 shrink-0" />
            <span className="leading-snug">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Tutup pesan error"
            className="text-red-300 hover:text-white p-1 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Add User Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateUser}
          className="bg-[#0E2242] border border-[#D4A853]/45 rounded-2xl p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <UserPlus className="w-4 h-4 text-[#E7C675]" />
              <span>Tambah / Perbarui Akun Staf &amp; Admin</span>
            </div>

            <div className="inline-flex p-1 rounded-xl bg-[#071122] border border-[#1E3A63] self-start">
              <button
                type="button"
                onClick={() => setAuthTypeInput('staff')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  authTypeInput === 'staff'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Karyawan (Username)
              </button>
              <button
                type="button"
                onClick={() => setAuthTypeInput('google')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  authTypeInput === 'google'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Admin (Google)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {authTypeInput === 'google' ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="user-email-input"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Email Google / Gmail
                </label>
                <input
                  id="user-email-input"
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="admin.fo@gmail.com"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                />
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="user-username-input"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Username Login
                  </label>
                  <input
                    id="user-username-input"
                    type="text"
                    required
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    placeholder="contoh: lia.finance"
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="user-password-input"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Kata Sandi Awal
                  </label>
                  <input
                    id="user-password-input"
                    type="password"
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Min. 4 karakter"
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="user-name-input"
                className="block text-xs font-semibold text-slate-300"
              >
                Nama Lengkap Staf
              </label>
              <input
                id="user-name-input"
                type="text"
                required
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Contoh: Lia"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="user-dept-select"
                className="block text-xs font-semibold text-slate-300"
              >
                Departemen
              </label>
              <select
                id="user-dept-select"
                value={departmentInput}
                onChange={(e) => setDepartmentInput(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
              >
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
                <option value="__custom__">+ Tulis Departemen Lain...</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="user-wa-input"
                className="block text-xs font-semibold text-slate-300"
              >
                Nomor WhatsApp (Wajib)
              </label>
              <input
                id="user-wa-input"
                type="tel"
                required
                value={whatsappInput}
                onChange={(e) => setWhatsappInput(e.target.value)}
                placeholder="081234567890 / 62812..."
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white tabular-nums placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
              />
            </div>

            {departmentInput === '__custom__' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="user-dept-custom"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Nama Departemen Baru
                </label>
                <input
                  id="user-dept-custom"
                  type="text"
                  required
                  value={customDepartmentInput}
                  onChange={(e) => setCustomDepartmentInput(e.target.value)}
                  placeholder="Contoh: Accounting"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                />
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-300">
              Menu yang Diizinkan
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {MENU_OPTIONS.map((opt) => {
                const checked = permInputs.includes(opt.key);
                return (
                  <label
                    key={opt.key}
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                      checked
                        ? 'border-[#D4A853] bg-[#D4A853]/15'
                        : 'border-[#254578] bg-[#132B52] hover:bg-[#193768]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleFormPermission(opt.key)}
                      className="mt-0.5 w-4 h-4 accent-[#D4A853] rounded shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="block text-xs font-bold text-white">
                        {opt.label}
                      </span>
                      <span className="block text-[11px] text-slate-300 leading-snug mt-0.5">
                        {opt.desc}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#1E3A63]">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeInput}
                  onChange={(e) => setActiveInput(e.target.checked)}
                  className="w-4 h-4 accent-[#D4A853] rounded"
                />
                <span>Akun Aktif</span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#E7C675] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDeptAdminInput}
                  onChange={(e) => setIsDeptAdminInput(e.target.checked)}
                  className="w-4 h-4 accent-[#D4A853] rounded"
                />
                <span>
                  Admin Departemen (Penerima Notifikasi WA Work Order)
                </span>
              </label>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-medium text-slate-200 hover:bg-[#193768]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] text-xs font-bold whitespace-nowrap"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                <span>Simpan Akun</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Users List */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#1E3A63] bg-[#071122] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
          <span>
            Total terdaftar:{' '}
            <strong className="text-white tabular-nums">{users.length} akun</strong>
          </span>
          <span className="text-slate-400">
            Departemen pengguna otomatis terisi pada Car Log &amp; Isi Bahan Bakar
          </span>
        </div>

        {loading && users.length === 0 ? (
          <div className="p-6 space-y-3">
            <div className="h-12 bg-[#132B52] rounded-xl animate-pulse" />
            <div className="h-12 bg-[#132B52] rounded-xl animate-pulse" />
          </div>
        ) : (
          <div className="divide-y divide-[#1E3A63]">
            {users.map((user) => {
              const isSelf =
                Boolean(currentUserEmail) &&
                user.email.toLowerCase() === currentUserEmail?.toLowerCase();
              const isBusy = savingId === user.id;
              const isStaff = (user.authType ?? 'google') === 'staff';
              const deptOptions = Array.from(
                new Set([
                  ...(user.department ? [user.department] : []),
                  ...departments,
                ])
              );

              return (
                <div
                  key={user.id}
                  className="p-4 sm:px-6 sm:py-4 space-y-3 hover:bg-[#132B52]/40 transition-colors"
                >
                  <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                    {/* Identity */}
                    <div className="flex items-start sm:items-center gap-3 min-w-0 xl:w-72 shrink-0">
                      {user.avatarUrl ? (
                        <img
                          src={user.avatarUrl}
                          alt={user.displayName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover border border-[#254578] shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center font-bold text-sm shrink-0">
                          {(user.displayName || user.username || user.email)
                            .charAt(0)
                            .toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-sm text-white truncate">
                            {user.displayName}
                          </span>
                          {user.isOwner && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-[#D4A853] text-[#081428]">
                              <ShieldCheck className="w-3 h-3" />
                              Admin Utama
                            </span>
                          )}
                          {user.isDepartmentAdmin && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/35">
                              <MessageCircle className="w-3 h-3" />
                              Admin Dept
                            </span>
                          )}
                          {isSelf && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/20 text-[#E7C675] border border-amber-400/35">
                              Anda
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-300 truncate mt-0.5">
                          {isStaff
                            ? `Karyawan · @${user.username || user.email.split('@')[0]}`
                            : `Google · ${user.email}`}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          {user.whatsappNumber ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300 tabular-nums">
                              <Phone className="w-3 h-3" />
                              +{user.whatsappNumber}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-amber-300 font-semibold">
                              <Phone className="w-3 h-3" />
                              Wajib isi nomor WA
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWaId(
                                editingWaId === user.id ? null : user.id
                              );
                              setEditingWaValue(user.whatsappNumber || '');
                            }}
                            className="text-[11px] text-[#E7C675] hover:underline font-medium"
                          >
                            {editingWaId === user.id
                              ? 'Tutup'
                              : user.whatsappNumber
                                ? 'Ubah WA'
                                : 'Isi WA'}
                          </button>
                          <span className="text-[11px] text-slate-500">·</span>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {user.lastLoginAt
                              ? `Login: ${new Date(user.lastLoginAt).toLocaleString('id-ID')}`
                              : 'Belum pernah login'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Department Selector + Admin Dept Role */}
                    <div className="xl:w-48 shrink-0 space-y-2">
                      <label className="sr-only" htmlFor={`dept-${user.id}`}>
                        Departemen {user.displayName}
                      </label>
                      <div className="relative flex items-center">
                        <Building2 className="w-3.5 h-3.5 text-[#E7C675] absolute left-3 pointer-events-none" />
                        <select
                          id={`dept-${user.id}`}
                          disabled={isBusy}
                          value={user.department || ''}
                          onChange={(e) =>
                            void handleChangeUserDepartment(user, e.target.value)
                          }
                          className="w-full min-h-[38px] pl-8 pr-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-medium text-white focus:outline-none focus:border-[#D4A853]"
                        >
                          {!user.department && (
                            <option value="">Pilih Departemen</option>
                          )}
                          {deptOptions.map((dept) => (
                            <option key={dept} value={dept}>
                              {dept}
                            </option>
                          ))}
                        </select>
                      </div>
                      <label className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-200 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          disabled={isBusy}
                          checked={Boolean(user.isDepartmentAdmin)}
                          onChange={() => void handleToggleDepartmentAdmin(user)}
                          className="w-3.5 h-3.5 accent-[#D4A853] rounded shrink-0"
                        />
                        <span>Admin Departemen (WA)</span>
                      </label>
                    </div>

                    {/* Per-menu checkboxes */}
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      {MENU_OPTIONS.map((opt) => {
                        const checked = hasEffectivePermission(
                          user.permissions,
                          opt.key
                        );
                        const locked = user.isOwner && opt.key === 'users';
                        return (
                          <label
                            key={opt.key}
                            className={`inline-flex items-center gap-2 min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors select-none whitespace-nowrap shrink-0 ${
                              locked
                                ? 'border-[#1E3A63] bg-[#071122] text-slate-400 cursor-not-allowed'
                                : checked
                                  ? 'border-[#D4A853] bg-[#D4A853]/15 text-white cursor-pointer'
                                  : 'border-[#254578] bg-[#132B52] text-slate-300 hover:bg-[#193768] cursor-pointer'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={locked || isBusy}
                              onChange={() =>
                                void handleToggleUserPermission(user, opt.key)
                              }
                              className="w-4 h-4 accent-[#D4A853] rounded shrink-0"
                            />
                            <span>{opt.label}</span>
                          </label>
                        );
                      })}
                    </div>

                    {/* Status toggle, password reset & delete */}
                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
                      {isStaff && (
                        <button
                          type="button"
                          onClick={() => {
                            setResetPasswordUserId(
                              resetPasswordUserId === user.id ? null : user.id
                            );
                            setResetPasswordValue('');
                          }}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-medium text-slate-200 hover:bg-[#193768] inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-[#E7C675]" />
                          <span>Ubah Sandi</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={user.isOwner || isBusy}
                        onClick={() => void handleToggleUserActive(user)}
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                          user.isActive
                            ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                            : 'border-[#254578] bg-[#132B52] text-slate-400 hover:bg-[#193768]'
                        } disabled:opacity-60`}
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" />
                        ) : null}
                        {user.isActive ? 'Aktif' : 'Nonaktif'}
                      </button>

                      {!user.isOwner &&
                        !isSelf &&
                        (confirmDeleteId === user.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteUser(user)}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-slate-200 hover:bg-[#193768]"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(user.id)}
                            aria-label={`Hapus akses ${user.displayName}`}
                            className="min-h-[36px] min-w-[36px] p-2 rounded-xl border border-[#254578] bg-[#132B52] text-slate-300 hover:text-red-300 hover:border-red-400/40 hover:bg-red-500/20 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ))}
                    </div>
                  </div>

                  {editingWaId === user.id && (
                    <div className="pt-2 border-t border-[#1E3A63] flex flex-wrap items-center gap-2">
                      <input
                        type="tel"
                        value={editingWaValue}
                        onChange={(e) => setEditingWaValue(e.target.value)}
                        placeholder="Nomor WhatsApp (mis. 081234567890)"
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSaveUserWhatsApp(user)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold whitespace-nowrap"
                      >
                        Simpan WA
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingWaId(null);
                          setEditingWaValue('');
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-slate-200 hover:bg-[#193768]"
                      >
                        Batal
                      </button>
                    </div>
                  )}

                  {isStaff && resetPasswordUserId === user.id && (
                    <div className="pt-2 border-t border-[#1E3A63] flex flex-wrap items-center gap-2">
                      <input
                        type="password"
                        value={resetPasswordValue}
                        onChange={(e) => setResetPasswordValue(e.target.value)}
                        placeholder={`Kata sandi baru untuk @${user.username}`}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleResetStaffPassword(user)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold whitespace-nowrap"
                      >
                        Simpan Sandi
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetPasswordUserId(null);
                          setResetPasswordValue('');
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-slate-200 hover:bg-[#193768]"
                      >
                        Batal
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
