import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  approveAccessRequest,
  createOrUpdateUserAccess,
  deleteUserAccess,
  fetchUsersDirectory,
  formatFirebaseAuthError,
  normalizeWhatsAppDisplay,
  pullDashboardSheetsNow,
  rejectAccessRequest,
  syncDashboardSheetsNow,
  testDashboardSheetsConnection,
  updateDashboardSheetsConfig,
  updateUserAccess,
  type AccessRequestDto,
  type MenuPermissionKey,
  type UserAccessRecordDto,
  type UserAuthType,
} from '../services/authClient';
import {
  deleteGmailUserAccess,
  saveGmailUserAccess,
  subscribeAllUserAccess,
} from '../services/firebaseUsersService';
import type { SheetsSyncConfig } from '../services/foClient';
import type { SupportedLocale } from '../types/fleet';
import { FeatureManualButton } from './FeatureManualButton';
import { SpreadsheetSyncPanel } from './SpreadsheetSyncPanel';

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
  'fo-car-checklist',
  'fo-offer-handle',
  'fo-settings',
];

function getCanonicalUserKey(u: UserAccessRecordDto): string {
  const mode: UserAuthType =
    u.authType ?? (u.username ? 'staff' : 'google');
  if (mode === 'staff' && u.username) {
    return `staff:${u.username.trim().toLowerCase()}`;
  }
  return `google:${u.email.trim().toLowerCase()}`;
}

function hasEffectivePermission(
  permissions: MenuPermissionKey[],
  key: MenuPermissionKey
): boolean {
  if (permissions.includes(key)) return true;
  if (FO_SUB_PERMISSIONS.includes(key) && permissions.includes('fo')) {
    return true;
  }
  return false;
}

function toggleGranularPermission(
  current: MenuPermissionKey[],
  key: MenuPermissionKey
): MenuPermissionKey[] {
  const nextSet = new Set<MenuPermissionKey>(current);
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
    key: 'fo-car-checklist',
    label: 'FO · Car Checklist',
    desc: 'Inspeksi harian & kondisi mobil operasional',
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
    label: 'WO',
    desc: 'Buat & update WO antar departemen',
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
    key: 'sales-call',
    label: 'Sales · Sales Call',
    desc: 'Input kunjungan, foto geotag watermark & riwayat sendiri',
  },
  {
    key: 'sales-admin',
    label: 'Sales · Admin',
    desc: 'Lihat semua kunjungan Sales Call, notifikasi, hapus & ekspor laporan',
  },
  {
    key: 'signage',
    label: 'IT · Signage',
    desc: 'Kelola layar TV & promo media',
  },
  {
    key: 'dashboard-tv',
    label: 'IT · TV',
    desc: 'Kelola armada Google TV',
  },
  {
    key: 'it-speedtest',
    label: 'IT · Speedtest',
    desc: 'Uji Ping, Download & Upload server pilihan',
  },
  {
    key: 'it-wifi',
    label: 'IT · WiFi Signal',
    desc: 'Scan kekuatan sinyal dBm & channel WiFi',
  },
  {
    key: 'remote',
    label: 'IT · Remote',
    desc: 'Akses remote layar & transfer file',
  },
  {
    key: 'users',
    label: 'IT · Pengguna',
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
  const [accessRequests, setAccessRequests] = useState<AccessRequestDto[]>([]);
  const [showRequestHistory, setShowRequestHistory] = useState(false);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [requestBusyId, setRequestBusyId] = useState<string | null>(null);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [collapsedDepts, setCollapsedDepts] = useState<Record<string, boolean>>({});

  // Add Form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [authTypeInput, setAuthTypeInput] = useState<UserAuthType>('staff');
  const [emailInput, setEmailInput] = useState('');
  const [contactEmailInput, setContactEmailInput] = useState('');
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

  // Full Edit User inline panel state
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editContactEmail, setEditContactEmail] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editDepartment, setEditDepartment] = useState('Front Office');
  const [editCustomDepartment, setEditCustomDepartment] = useState('');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editIsDeptAdmin, setEditIsDeptAdmin] = useState(false);
  const [editIsActive, setEditIsActive] = useState(true);
  const [editPermissions, setEditPermissions] = useState<MenuPermissionKey[]>([]);
  const [editSubmitting, setEditSubmitting] = useState(false);

  // Dashboard Google Sheets sync state
  const [sheetsConfig, setSheetsConfig] = useState<SheetsSyncConfig | null>(null);
  const [sheetsEnabled, setSheetsEnabled] = useState(false);
  const [sheetsUrl, setSheetsUrl] = useState('');
  const [sheetsSecret, setSheetsSecret] = useState('');
  const [sheetsClearSecret, setSheetsClearSecret] = useState(false);
  const [savingSheetsConfig, setSavingSheetsConfig] = useState(false);
  const [testingSheets, setTestingSheets] = useState(false);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [pullingSheets, setPullingSheets] = useState(false);
  const [sheetsBanner, setSheetsBanner] = useState<string | null>(null);

  const applySheetsConfig = useCallback((cfg: SheetsSyncConfig | null) => {
    setSheetsConfig(cfg);
    if (cfg) {
      setSheetsEnabled(cfg.enabled);
      setSheetsUrl(cfg.scriptUrl || '');
      setSheetsClearSecret(false);
    }
  }, []);

  const loadDirectory = useCallback(async () => {
    try {
      const dir = await fetchUsersDirectory();
      setBackendUsers(dir.users);
      setAccessRequests(dir.accessRequests);
      applySheetsConfig(dir.sheetsSync);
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
  }, [applySheetsConfig]);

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
        setLoading(false);
      }
    );
    return () => {
      unsubscribe();
    };
  }, [loadDirectory, refreshKey]);

  // Combine backend directory (authoritative) with Firestore using canonical identity keys (never duplicates)
  const users = useMemo(() => {
    const map = new Map<string, UserAccessRecordDto>();
    for (const u of firestoreUsers) {
      const normalized: UserAccessRecordDto = {
        ...u,
        authType: u.authType ?? 'google',
      };
      map.set(getCanonicalUserKey(normalized), normalized);
    }
    for (const u of backendUsers) {
      const key = getCanonicalUserKey(u);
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
          avatarUrl: u.avatarUrl || fsMatch.avatarUrl,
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

  const pendingRequests = useMemo(
    () => accessRequests.filter((r) => r.status === 'pending'),
    [accessRequests]
  );

  const historyRequests = useMemo(
    () => accessRequests.filter((r) => r.status !== 'pending'),
    [accessRequests]
  );

  const usersByDepartment = useMemo(() => {
    const groups = new Map<string, UserAccessRecordDto[]>();
    for (const user of users) {
      const dept = (user.department || '').trim() || 'Tanpa Departemen';
      const bucket = groups.get(dept);
      if (bucket) {
        bucket.push(user);
      } else {
        groups.set(dept, [user]);
      }
    }
    return Array.from(groups.entries())
      .map(([department, members]) => ({
        department,
        members: members
          .slice()
          .sort((a, b) => a.displayName.localeCompare(b.displayName, 'id')),
      }))
      .sort((a, b) => {
        if (a.department === 'Tanpa Departemen') return 1;
        if (b.department === 'Tanpa Departemen') return -1;
        return a.department.localeCompare(b.department, 'id');
      });
  }, [users]);

  const startEditingUser = useCallback(
    (user: UserAccessRecordDto) => {
      if (editingUserId === user.id) {
        setEditingUserId(null);
        return;
      }
      setEditingUserId(user.id);
      setConfirmDeleteId(null);
      setEditDisplayName(user.displayName);
      setEditUsername(user.username || '');
      setEditEmail(user.email);
      setEditContactEmail(user.contactEmail || '');
      setEditPassword('');
      const dept = user.department || '';
      if (dept && !departments.includes(dept)) {
        setEditDepartment('__custom__');
        setEditCustomDepartment(dept);
      } else {
        setEditDepartment(dept || 'Front Office');
        setEditCustomDepartment('');
      }
      setEditWhatsapp(user.whatsappNumber || '');
      setEditIsDeptAdmin(Boolean(user.isDepartmentAdmin));
      setEditIsActive(user.isActive);
      setEditPermissions([...user.permissions]);
      setError(null);
    },
    [departments, editingUserId]
  );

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
      if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanEmail)) {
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
    const cleanContactEmail = contactEmailInput.trim().toLowerCase();
    if (
      cleanContactEmail &&
      !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanContactEmail)
    ) {
      setError('Format email tidak valid. Kosongkan jika tidak diperlukan.');
      return;
    }

    setSubmitting(true);
    try {
      await createOrUpdateUserAccess({
        authType: 'staff',
        username: cleanUsername,
        password: passwordInput,
        contactEmail: cleanContactEmail || undefined,
        displayName: nameInput.trim() || cleanUsername,
        department: resolvedFormDepartment,
        whatsappNumber: normalizedWa,
        isDepartmentAdmin: isDeptAdminInput,
        permissions: permInputs,
        isActive: activeInput,
      });

      setUsernameInput('');
      setPasswordInput('');
      setContactEmailInput('');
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

  const handleSaveEditedUser = async (
    e: React.FormEvent,
    user: UserAccessRecordDto
  ) => {
    e.preventDefault();
    setError(null);
    const isStaff = (user.authType ?? 'google') === 'staff';
    const resolvedDept =
      editDepartment === '__custom__'
        ? editCustomDepartment.trim()
        : editDepartment.trim();
    if (!resolvedDept) {
      setError('Departemen wajib dipilih atau diisi.');
      return;
    }
    const normalizedWa = normalizeWhatsAppDisplay(editWhatsapp);
    if (!/^[1-9][0-9]{7,16}$/.test(normalizedWa)) {
      setError(
        'Nomor WhatsApp wajib valid (8–16 digit, contoh: 081234567890).'
      );
      return;
    }
    if (!editDisplayName.trim()) {
      setError('Nama lengkap wajib diisi.');
      return;
    }
    if (isStaff) {
      const cleanUsername = editUsername.trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
        setError(
          'Username minimal 3 karakter (huruf, angka, titik, garis bawah, atau hubung).'
        );
        return;
      }
      if (editPassword && editPassword.length < 4) {
        setError('Kata sandi baru minimal 4 karakter.');
        return;
      }
      const cleanContactEmail = editContactEmail.trim().toLowerCase();
      if (
        cleanContactEmail &&
        !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanContactEmail)
      ) {
        setError('Format email tidak valid. Kosongkan jika tidak diperlukan.');
        return;
      }
    } else if (!user.isOwner) {
      const cleanEmail = editEmail.trim().toLowerCase();
      if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanEmail)) {
        setError('Format email Google tidak valid.');
        return;
      }
    }

    setEditSubmitting(true);
    try {
      const updated = await updateUserAccess(user.id, {
        displayName: editDisplayName.trim(),
        department: resolvedDept,
        whatsappNumber: normalizedWa,
        isDepartmentAdmin: editIsDeptAdmin,
        isActive: user.isOwner ? true : editIsActive,
        permissions: editPermissions,
        ...(isStaff
          ? {
              username: editUsername.trim().toLowerCase(),
              contactEmail: editContactEmail.trim().toLowerCase(),
              ...(editPassword ? { password: editPassword } : {}),
            }
          : !user.isOwner
            ? { email: editEmail.trim().toLowerCase() }
            : {}),
      });

      if (!isStaff && auth.currentUser?.uid) {
        await saveGmailUserAccess({
          email: updated.email,
          displayName: updated.displayName,
          department: updated.department,
          whatsappNumber: updated.whatsappNumber,
          isDepartmentAdmin: updated.isDepartmentAdmin,
          permissions: updated.permissions,
          isActive: updated.isActive,
          actorUid: auth.currentUser.uid,
        }).catch(() => undefined);
      }

      setEditingUserId(null);
      setEditPassword('');
      await loadDirectory();
      onUsersChanged?.();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleApproveRequest = async (req: AccessRequestDto) => {
    setRequestBusyId(req.id);
    setError(null);
    setRequestNotice(null);
    try {
      const res = await approveAccessRequest(req.id);
      if (res.user.authType === 'google' && auth.currentUser?.uid) {
        await saveGmailUserAccess({
          email: res.user.email,
          displayName: res.user.displayName,
          department: res.user.department,
          whatsappNumber: res.user.whatsappNumber,
          isDepartmentAdmin: false,
          permissions: res.user.permissions,
          isActive: res.user.isActive,
          actorUid: auth.currentUser.uid,
        }).catch(() => undefined);
      }
      await loadDirectory();
      onUsersChanged?.();
      setRequestNotice(
        `Akun ${res.user.displayName} disetujui dan otomatis dibuat. Silakan centang hak akses menu di bawah.`
      );
      // Open inline Edit User panel immediately so Admin ticks menu access
      const deptKey = (res.user.department || '').trim() || 'Tanpa Departemen';
      setCollapsedDepts((prev) => ({ ...prev, [deptKey]: false }));
      setEditingUserId(res.user.id);
      setEditDisplayName(res.user.displayName);
      setEditUsername(res.user.username || '');
      setEditEmail(res.user.email);
      setEditContactEmail(res.user.contactEmail || '');
      setEditPassword('');
      const dept = res.user.department || '';
      if (dept && !departments.includes(dept)) {
        setEditDepartment('__custom__');
        setEditCustomDepartment(dept);
      } else {
        setEditDepartment(dept || 'Front Office');
        setEditCustomDepartment('');
      }
      setEditWhatsapp(res.user.whatsappNumber || '');
      setEditIsDeptAdmin(Boolean(res.user.isDepartmentAdmin));
      setEditIsActive(res.user.isActive);
      setEditPermissions([...res.user.permissions]);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setRequestBusyId(null);
    }
  };

  const handleRejectRequest = async (req: AccessRequestDto) => {
    setRequestBusyId(req.id);
    setError(null);
    setRequestNotice(null);
    try {
      await rejectAccessRequest(req.id, rejectReason.trim() || undefined);
      setRejectingId(null);
      setRejectReason('');
      await loadDirectory();
      onUsersChanged?.();
      setRequestNotice(`Permintaan akses dari ${req.displayName} telah ditolak.`);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setRequestBusyId(null);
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
      if (editingUserId === user.id) setEditingUserId(null);
      await loadDirectory();
      onUsersChanged?.();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header Card */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-xl font-bold text-white">
              Pengguna, Departemen &amp; Hak Akses Menu
            </h1>
            <p className="text-xs text-slate-300 mt-0.5">
              Kelola akun Google (Admin) dan Username/Password (Karyawan), persetujuan Request Access, nomor WhatsApp wajib, dan sinkronisasi Spreadsheet Dashboard.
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
        <div className="rounded-2xl border border-red-400/35 bg-red-500/15 p-3.5 sm:p-4 text-xs sm:text-sm text-red-200 flex items-center justify-between gap-3">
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

      {requestNotice && (
        <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/15 p-3.5 sm:p-4 text-xs sm:text-sm text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            <span className="leading-snug">{requestNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setRequestNotice(null)}
            aria-label="Tutup notifikasi permintaan"
            className="text-emerald-300 hover:text-white p-1 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Permintaan Akses Masuk (Request Access Notification) */}
      {(pendingRequests.length > 0 || historyRequests.length > 0) && (
        <section
          aria-label="Permintaan Akses Masuk"
          className={`rounded-2xl border overflow-hidden ${
            pendingRequests.length > 0
              ? 'bg-[#0E2242] border-[#D4A853]/60'
              : 'bg-[#0E2242] border-[#1E3A63]'
          }`}
        >
          <div className="px-4 sm:px-6 py-3.5 border-b border-[#1E3A63] bg-[#071122] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Bell
                className={`w-4 h-4 shrink-0 ${
                  pendingRequests.length > 0
                    ? 'text-[#E7C675]'
                    : 'text-slate-400'
                }`}
              />
              <h2 className="text-xs sm:text-sm font-bold text-white">
                Permintaan Akses Masuk
              </h2>
              {pendingRequests.length > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-[#D4A853] text-[#081428] text-[11px] font-bold tabular-nums">
                  {pendingRequests.length} Menunggu
                </span>
              )}
            </div>

            {historyRequests.length > 0 && (
              <button
                type="button"
                onClick={() => setShowRequestHistory((v) => !v)}
                className="text-xs text-[#E7C675] hover:underline font-medium"
              >
                {showRequestHistory
                  ? 'Sembunyikan Riwayat'
                  : `Riwayat (${historyRequests.length})`}
              </button>
            )}
          </div>

          {pendingRequests.length === 0 ? (
            !showRequestHistory && (
              <div className="px-4 sm:px-6 py-3 text-xs text-slate-400">
                Tidak ada permintaan akses yang menunggu persetujuan.
              </div>
            )
          ) : (
            <div className="divide-y divide-[#1E3A63]">
              {pendingRequests.map((req) => {
                const busy = requestBusyId === req.id;
                return (
                  <div
                    key={req.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-white">
                          {req.displayName}
                        </span>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#132B52] border border-[#254578] text-[#E7C675]">
                          {req.department}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                        <span>
                          {req.authType === 'staff'
                            ? `Karyawan · @${req.username}`
                            : `Gmail · ${req.email}`}
                        </span>
                        {req.authType === 'staff' && req.contactEmail && (
                          <span className="inline-flex items-center gap-1 text-slate-300">
                            <Mail className="w-3 h-3 text-slate-400" />
                            {req.contactEmail}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-emerald-300 tabular-nums">
                          <Phone className="w-3 h-3" />
                          +{req.whatsappNumber}
                        </span>
                        <span className="text-slate-400 tabular-nums">
                          {new Date(req.createdAt).toLocaleString('id-ID')}
                        </span>
                      </div>

                      {rejectingId === req.id && (
                        <div className="pt-2 flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="Alasan penolakan (opsional)"
                            className="flex-1 min-w-[200px] min-h-[36px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRejectRequest(req)}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold whitespace-nowrap"
                          >
                            Konfirmasi Tolak
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingId(null);
                              setRejectReason('');
                            }}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-slate-200"
                          >
                            Batal
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleApproveRequest(req)}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap"
                      >
                        {busy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>Setujui</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setRejectingId(rejectingId === req.id ? null : req.id);
                          setRejectReason('');
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl border border-red-400/40 bg-red-500/15 hover:bg-red-500/25 disabled:opacity-60 text-red-200 text-xs font-semibold whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Tolak</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {showRequestHistory && historyRequests.length > 0 && (
            <div className="border-t border-[#1E3A63] bg-[#071122]/60 divide-y divide-[#1E3A63]">
              {historyRequests.slice(0, 15).map((req) => (
                <div
                  key={req.id}
                  className="px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-white">
                      {req.displayName}
                    </span>{' '}
                    <span className="text-slate-400">
                      (
                      {req.authType === 'staff'
                        ? `@${req.username}`
                        : req.email}{' '}
                      · {req.department})
                    </span>
                    {req.rejectReason && (
                      <span className="block text-[11px] text-red-300 mt-0.5">
                        Alasan: {req.rejectReason}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        req.status === 'approved'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                          : 'bg-red-500/20 text-red-300 border border-red-400/30'
                      }`}
                    >
                      {req.status === 'approved' ? 'Disetujui' : 'Ditolak'}
                    </span>
                    {req.reviewedAt && (
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {new Date(req.reviewedAt).toLocaleDateString('id-ID')}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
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

                <div className="space-y-1.5">
                  <label
                    htmlFor="user-contact-email-input"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Email (Opsional)
                  </label>
                  <input
                    id="user-contact-email-input"
                    type="email"
                    value={contactEmailInput}
                    onChange={(e) => setContactEmailInput(e.target.value)}
                    placeholder="contoh: lia@gmail.com (opsional)"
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

      {/* Users List Grouped by Department (Names + Edit/Delete Only) */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#1E3A63] bg-[#071122] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
          <span>
            Total terdaftar:{' '}
            <strong className="text-white tabular-nums">
              {users.length} akun · {usersByDepartment.length} departemen
            </strong>
          </span>
          <span className="text-slate-400">
            Klik Edit untuk melihat detail akun &amp; mengatur hak akses menu
          </span>
        </div>

        {loading && users.length === 0 ? (
          <div className="p-6 space-y-3">
            <div className="h-12 bg-[#132B52] rounded-xl animate-pulse" />
            <div className="h-12 bg-[#132B52] rounded-xl animate-pulse" />
          </div>
        ) : (
          <div className="divide-y divide-[#1E3A63]">
            {usersByDepartment.map(({ department, members }) => {
              const isCollapsed = Boolean(collapsedDepts[department]);
              return (
                <div key={department}>
                  {/* Department Group Header */}
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedDepts((prev) => ({
                        ...prev,
                        [department]: !prev[department],
                      }))
                    }
                    className="w-full px-4 sm:px-6 py-2.5 bg-[#0B1B36] hover:bg-[#102548] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Building2 className="w-4 h-4 text-[#E7C675] shrink-0" />
                      <span className="font-display text-xs sm:text-sm font-bold text-white truncate">
                        {department}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-300 tabular-nums shrink-0">
                        ({members.length})
                      </span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                        isCollapsed ? '-rotate-90' : ''
                      }`}
                    />
                  </button>

                  {!isCollapsed && (
                    <div className="divide-y divide-[#1E3A63]/70">
                      {members.map((user) => {
                        const isSelf =
                          Boolean(currentUserEmail) &&
                          user.email.toLowerCase() ===
                            currentUserEmail?.toLowerCase() &&
                          (user.authType ?? 'google') === 'google';
                        const isBusy = savingId === user.id;
                        const isStaff = (user.authType ?? 'google') === 'staff';
                        const isEditingThis = editingUserId === user.id;

                        return (
                          <div
                            key={getCanonicalUserKey(user)}
                            className="px-4 sm:px-6 py-2.5 space-y-3 hover:bg-[#132B52]/35 transition-colors"
                          >
                            {/* Compact Row: Name + Edit & Delete */}
                            <div className="flex items-center justify-between gap-3 min-w-0">
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                {user.avatarUrl ? (
                                  <img
                                    src={user.avatarUrl}
                                    alt={user.displayName}
                                    referrerPolicy="no-referrer"
                                    className="w-8 h-8 rounded-full object-cover border border-[#254578] shrink-0"
                                  />
                                ) : (
                                  <div className="w-8 h-8 rounded-full bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center font-bold text-xs shrink-0">
                                    {(
                                      user.displayName ||
                                      user.username ||
                                      user.email
                                    )
                                      .charAt(0)
                                      .toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0 flex items-center gap-2 flex-wrap">
                                  <span
                                    className={`text-sm font-medium truncate ${
                                      user.isActive
                                        ? 'text-white'
                                        : 'text-slate-400 line-through'
                                    }`}
                                  >
                                    {user.displayName}
                                  </span>
                                  {!user.isActive && (
                                    <span className="text-[10px] font-semibold text-slate-400">
                                      (Nonaktif)
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => startEditingUser(user)}
                                  className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                                    isEditingThis
                                      ? 'border-[#D4A853] bg-[#D4A853]/20 text-[#E7C675]'
                                      : 'border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768]'
                                  }`}
                                >
                                  <Pencil className="w-3.5 h-3.5 text-[#E7C675]" />
                                  <span>{isEditingThis ? 'Tutup' : 'Edit'}</span>
                                </button>

                                {!user.isOwner &&
                                  !isSelf &&
                                  (confirmDeleteId === user.id ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          void handleDeleteUser(user)
                                        }
                                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
                                      >
                                        {isBusy ? (
                                          <Loader2 className="w-3.5 h-3.5 animate-spin inline" />
                                        ) : (
                                          'Hapus'
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="min-h-[34px] px-2 py-1 rounded-lg border border-[#254578] bg-[#132B52] text-xs text-slate-200 hover:bg-[#193768] cursor-pointer"
                                      >
                                        Batal
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(user.id)}
                                      aria-label={`Hapus ${user.displayName}`}
                                      className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg border border-[#254578] bg-[#132B52] text-slate-300 hover:text-red-300 hover:border-red-400/40 hover:bg-red-500/20 transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  ))}
                              </div>
                            </div>

                            {/* Full Edit User Inline Panel (Shown Only When Editing) */}
                            {isEditingThis && (
                              <form
                                onSubmit={(e) =>
                                  void handleSaveEditedUser(e, user)
                                }
                                className="rounded-2xl border border-[#D4A853]/45 bg-[#071122] p-4 space-y-4"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E3A63]">
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-xs sm:text-sm font-bold text-[#E7C675]">
                                        Edit Pengguna: {user.displayName}
                                      </span>
                                      {user.isOwner && (
                                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-[#D4A853] text-[#081428]">
                                          <ShieldCheck className="w-3 h-3" />
                                          Admin Utama
                                        </span>
                                      )}
                                      {isSelf && (
                                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/20 text-[#E7C675] border border-amber-400/35">
                                          Anda
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-400">
                                      {isStaff
                                        ? `Karyawan · @${user.username || user.email.split('@')[0]}`
                                        : `Google · ${user.email}`}{' '}
                                      ·{' '}
                                      {user.lastLoginAt
                                        ? `Login: ${new Date(user.lastLoginAt).toLocaleString('id-ID')}`
                                        : 'Belum pernah login'}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setEditingUserId(null)}
                                    className="text-slate-400 hover:text-white p-1"
                                    aria-label="Tutup panel edit"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                                  <div className="space-y-1">
                                    <label className="block text-[11px] font-semibold text-slate-300">
                                      Nama Lengkap
                                    </label>
                                    <input
                                      type="text"
                                      required
                                      value={editDisplayName}
                                      onChange={(e) =>
                                        setEditDisplayName(e.target.value)
                                      }
                                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs sm:text-sm text-white focus:outline-none focus:border-[#D4A853]"
                                    />
                                  </div>

                                  {isStaff ? (
                                    <>
                                      <div className="space-y-1">
                                        <label className="block text-[11px] font-semibold text-slate-300">
                                          Username Login
                                        </label>
                                        <input
                                          type="text"
                                          required
                                          value={editUsername}
                                          onChange={(e) =>
                                            setEditUsername(e.target.value)
                                          }
                                          className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs sm:text-sm text-white focus:outline-none focus:border-[#D4A853]"
                                        />
                                      </div>
                                      <div className="space-y-1">
                                        <label className="block text-[11px] font-semibold text-slate-300">
                                          Email (Opsional)
                                        </label>
                                        <input
                                          type="email"
                                          value={editContactEmail}
                                          onChange={(e) =>
                                            setEditContactEmail(e.target.value)
                                          }
                                          placeholder="Kosongkan jika tidak perlu"
                                          className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                                        />
                                      </div>
                                      <div className="space-y-1">
                                        <label className="block text-[11px] font-semibold text-slate-300">
                                          Kata Sandi Baru (Opsional)
                                        </label>
                                        <input
                                          type="password"
                                          value={editPassword}
                                          onChange={(e) =>
                                            setEditPassword(e.target.value)
                                          }
                                          placeholder="Kosongkan jika tetap"
                                          className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                                        />
                                      </div>
                                    </>
                                  ) : (
                                    <div className="space-y-1">
                                      <label className="block text-[11px] font-semibold text-slate-300">
                                        Email Google / Gmail
                                      </label>
                                      <input
                                        type="email"
                                        required
                                        disabled={user.isOwner}
                                        value={editEmail}
                                        onChange={(e) =>
                                          setEditEmail(e.target.value)
                                        }
                                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] disabled:opacity-60 text-xs sm:text-sm text-white focus:outline-none focus:border-[#D4A853]"
                                      />
                                    </div>
                                  )}

                                  <div className="space-y-1">
                                    <label className="block text-[11px] font-semibold text-slate-300">
                                      Departemen
                                    </label>
                                    <select
                                      value={editDepartment}
                                      onChange={(e) =>
                                        setEditDepartment(e.target.value)
                                      }
                                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs sm:text-sm text-white focus:outline-none focus:border-[#D4A853]"
                                    >
                                      {departments.map((dept) => (
                                        <option key={dept} value={dept}>
                                          {dept}
                                        </option>
                                      ))}
                                      <option value="__custom__">
                                        + Tulis Departemen Lain...
                                      </option>
                                    </select>
                                  </div>

                                  {editDepartment === '__custom__' && (
                                    <div className="space-y-1">
                                      <label className="block text-[11px] font-semibold text-slate-300">
                                        Nama Departemen Baru
                                      </label>
                                      <input
                                        type="text"
                                        required
                                        value={editCustomDepartment}
                                        onChange={(e) =>
                                          setEditCustomDepartment(e.target.value)
                                        }
                                        className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs sm:text-sm text-white focus:outline-none focus:border-[#D4A853]"
                                      />
                                    </div>
                                  )}

                                  <div className="space-y-1">
                                    <label className="block text-[11px] font-semibold text-slate-300">
                                      Nomor WhatsApp (Wajib)
                                    </label>
                                    <input
                                      type="tel"
                                      required
                                      value={editWhatsapp}
                                      onChange={(e) =>
                                        setEditWhatsapp(e.target.value)
                                      }
                                      placeholder="081234567890"
                                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs sm:text-sm text-white tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                                    />
                                  </div>
                                </div>

                                <div className="space-y-2">
                                  <p className="text-[11px] font-semibold text-slate-300">
                                    Akses Menu ({editPermissions.length} dipilih)
                                  </p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                    {MENU_OPTIONS.map((opt) => {
                                      const checked = hasEffectivePermission(
                                        editPermissions,
                                        opt.key
                                      );
                                      const locked =
                                        user.isOwner && opt.key === 'users';
                                      return (
                                        <label
                                          key={opt.key}
                                          className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs select-none ${
                                            locked
                                              ? 'border-[#1E3A63] bg-[#0E2242] text-slate-400 cursor-not-allowed'
                                              : checked
                                                ? 'border-[#D4A853] bg-[#D4A853]/15 text-white cursor-pointer'
                                                : 'border-[#254578] bg-[#132B52] text-slate-300 hover:bg-[#193768] cursor-pointer'
                                          }`}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={checked}
                                            disabled={locked}
                                            onChange={() =>
                                              setEditPermissions((prev) =>
                                                toggleGranularPermission(
                                                  prev,
                                                  opt.key
                                                )
                                              )
                                            }
                                            className="mt-0.5 w-4 h-4 accent-[#D4A853] rounded shrink-0"
                                          />
                                          <div className="min-w-0">
                                            <span className="block font-bold">
                                              {opt.label}
                                            </span>
                                            <span className="block text-[11px] text-slate-400 leading-snug">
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
                                    <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        disabled={user.isOwner}
                                        checked={
                                          user.isOwner ? true : editIsActive
                                        }
                                        onChange={(e) =>
                                          setEditIsActive(e.target.checked)
                                        }
                                        className="w-4 h-4 accent-[#D4A853] rounded"
                                      />
                                      <span>Akun Aktif</span>
                                    </label>
                                    <label className="inline-flex items-center gap-2 text-xs text-[#E7C675] font-medium cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={editIsDeptAdmin}
                                        onChange={(e) =>
                                          setEditIsDeptAdmin(e.target.checked)
                                        }
                                        className="w-4 h-4 accent-[#D4A853] rounded"
                                      />
                                      <span>Admin Departemen (WA)</span>
                                    </label>
                                  </div>

                                  <div className="flex items-center gap-2 self-end sm:self-auto">
                                    <button
                                      type="button"
                                      onClick={() => setEditingUserId(null)}
                                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-medium text-slate-200 hover:bg-[#193768]"
                                    >
                                      Batal
                                    </button>
                                    <button
                                      type="submit"
                                      disabled={editSubmitting}
                                      className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] text-xs font-bold whitespace-nowrap"
                                    >
                                      {editSubmitting ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <Check className="w-3.5 h-3.5" />
                                      )}
                                      <span>Simpan Perubahan</span>
                                    </button>
                                  </div>
                                </div>
                              </form>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Dedicated Dashboard Google Spreadsheet Sync */}
      {sheetsBanner && (
        <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/15 p-3.5 text-xs text-emerald-200 flex items-center justify-between gap-3">
          <span>{sheetsBanner}</span>
          <button
            type="button"
            onClick={() => setSheetsBanner(null)}
            className="text-emerald-300 hover:text-white p-1"
            aria-label="Tutup pemberitahuan spreadsheet"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <SpreadsheetSyncPanel
        mode="dashboard"
        config={sheetsConfig}
        enabled={sheetsEnabled}
        webAppUrl={sheetsUrl}
        secretInput={sheetsSecret}
        clearSecret={sheetsClearSecret}
        onEnabledChange={setSheetsEnabled}
        onWebAppUrlChange={setSheetsUrl}
        onSecretInputChange={setSheetsSecret}
        onClearSecretChange={setSheetsClearSecret}
        onSaveConfig={async () => {
          setSavingSheetsConfig(true);
          setError(null);
          setSheetsBanner(null);
          try {
            const updated = await updateDashboardSheetsConfig({
              enabled: sheetsEnabled,
              scriptUrl: sheetsUrl,
              ...(sheetsSecret.trim() ? { scriptSecret: sheetsSecret.trim() } : {}),
              clearSecret: sheetsClearSecret,
            });
            applySheetsConfig(updated);
            setSheetsSecret('');
            setSheetsBanner('Konfigurasi Spreadsheet Dashboard berhasil disimpan.');
          } catch (err) {
            setError(formatFirebaseAuthError(err));
          } finally {
            setSavingSheetsConfig(false);
          }
        }}
        onTestConnection={async () => {
          setTestingSheets(true);
          setError(null);
          setSheetsBanner(null);
          try {
            const res = await testDashboardSheetsConnection({
              scriptUrl: sheetsUrl,
              ...(sheetsSecret.trim() ? { scriptSecret: sheetsSecret.trim() } : {}),
            });
            applySheetsConfig(res.sheetsSync);
            setSheetsBanner(
              `Koneksi berhasil ke Spreadsheet "${res.spreadsheetName}".`
            );
          } catch (err) {
            setError(formatFirebaseAuthError(err));
          } finally {
            setTestingSheets(false);
          }
        }}
        onSyncNow={async () => {
          setSyncingSheets(true);
          setError(null);
          setSheetsBanner(null);
          try {
            const res = await syncDashboardSheetsNow();
            applySheetsConfig(res.sheetsSync);
            setSheetsBanner(
              `Sinkronisasi Dashboard selesai ke "${res.spreadsheetName}".`
            );
          } catch (err) {
            setError(formatFirebaseAuthError(err));
          } finally {
            setSyncingSheets(false);
          }
        }}
        onPullFromSheets={async () => {
          setPullingSheets(true);
          setError(null);
          setSheetsBanner(null);
          try {
            const res = await pullDashboardSheetsNow();
            applySheetsConfig(res.sheetsSync);
            await loadDirectory();
            onUsersChanged?.();
            setSheetsBanner(
              `Data berhasil dipulihkan dari "${res.spreadsheetName}".`
            );
          } catch (err) {
            setError(formatFirebaseAuthError(err));
          } finally {
            setPullingSheets(false);
          }
        }}
        savingConfig={savingSheetsConfig}
        testingConnection={testingSheets}
        syncingNow={syncingSheets}
        pullingNow={pullingSheets}
      />
    </div>
  );
};
