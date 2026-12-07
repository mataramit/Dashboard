import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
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
  formatFirebaseAuthError,
  type MenuPermissionKey,
  type UserAccessRecordDto,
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
    label: 'Dashboard TV',
    desc: 'Kelola armada Google TV',
  },
  {
    key: 'remote',
    label: 'Remote',
    desc: 'Akses remote layar & transfer file',
  },
  {
    key: 'users',
    label: 'Pengguna',
    desc: 'Kelola akun & hak akses menu',
  },
];

export const UsersManager: React.FC<UsersManagerProps> = ({
  currentUserEmail,
  onUsersChanged,
  locale = 'id',
}) => {
  const [users, setUsers] = useState<UserAccessRecordDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Add Form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [permInputs, setPermInputs] = useState<MenuPermissionKey[]>(['signage']);
  const [activeInput, setActiveInput] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setLoading(true);
    const unsubscribe = subscribeAllUserAccess(
      (list) => {
        setUsers(list);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(formatFirebaseAuthError(err));
        setLoading(false);
      }
    );
    return () => {
      unsubscribe();
    };
  }, [refreshKey]);

  const toggleFormPermission = (key: MenuPermissionKey) => {
    setPermInputs((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Masukkan alamat Gmail / Google yang valid.');
      return;
    }
    const actorUid = auth.currentUser?.uid;
    if (!actorUid) {
      setError('Sesi Google Firebase belum aktif. Silakan login ulang.');
      return;
    }

    setSubmitting(true);
    try {
      const saved = await saveGmailUserAccess({
        email: cleanEmail,
        displayName: nameInput.trim(),
        permissions: permInputs,
        isActive: activeInput,
        actorUid,
      });
      await createOrUpdateUserAccess({
        email: saved.email,
        displayName: saved.displayName,
        permissions: saved.permissions,
        isActive: saved.isActive,
      }).catch(() => undefined);

      setEmailInput('');
      setNameInput('');
      setPermInputs(['signage']);
      setActiveInput(true);
      setShowAddForm(false);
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

    const hasPerm = user.permissions.includes(permKey);
    const nextPerms = hasPerm
      ? user.permissions.filter((p) => p !== permKey)
      : [...user.permissions, permKey];

    setSavingId(user.id);
    setError(null);
    try {
      const updated = await updateGmailUserAccess(user.email, {
        permissions: nextPerms,
      });
      await createOrUpdateUserAccess({
        email: updated.email,
        displayName: updated.displayName,
        permissions: updated.permissions,
        isActive: updated.isActive,
      }).catch(() => undefined);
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
      const updated = await updateGmailUserAccess(user.email, {
        isActive: !user.isActive,
      });
      await createOrUpdateUserAccess({
        email: updated.email,
        displayName: updated.displayName,
        permissions: updated.permissions,
        isActive: updated.isActive,
      }).catch(() => undefined);
      onUsersChanged?.();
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
      await deleteGmailUserAccess(user.email);
      await deleteUserAccess(user.email).catch(() => undefined);
      setConfirmDeleteId(null);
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
              Pengguna &amp; Hak Akses Menu
            </h1>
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
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs sm:text-sm font-bold whitespace-nowrap"
          >
            {showAddForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showAddForm ? 'Tutup Form' : 'Tambah Gmail'}</span>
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
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <UserPlus className="w-4 h-4 text-[#E7C675]" />
            <span>Tambah / Perbarui Gmail</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="user-email-input"
                className="block text-xs font-semibold text-slate-300"
              >
                Email Gmail / Google
              </label>
              <input
                id="user-email-input"
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="staf.fo@gmail.com"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="user-name-input"
                className="block text-xs font-semibold text-slate-300"
              >
                Nama / Jabatan
              </label>
              <input
                id="user-name-input"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Front Office"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-300">
              Menu yang Diizinkan
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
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
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={activeInput}
                onChange={(e) => setActiveInput(e.target.checked)}
                className="w-4 h-4 accent-[#D4A853] rounded"
              />
              <span>Aktif</span>
            </label>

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
                className="inline-flex items-center gap-1.5 min-h-[40px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] text-xs font-bold"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                <span>Simpan</span>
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
            <strong className="text-white">{users.length} akun</strong>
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

              return (
                <div
                  key={user.id}
                  className="p-4 sm:px-6 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#132B52]/50 transition-colors"
                >
                  {/* Identity */}
                  <div className="flex items-start sm:items-center gap-3 min-w-0 lg:w-72 shrink-0">
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.displayName}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover border border-[#254578] shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center font-bold text-sm shrink-0">
                        {(user.displayName || user.email).charAt(0).toUpperCase()}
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
                        {isSelf && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/20 text-[#E7C675] border border-amber-400/35">
                            Anda
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-300 truncate mt-0.5">
                        {user.email}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {user.lastLoginAt
                          ? `Login: ${new Date(user.lastLoginAt).toLocaleString('id-ID')}`
                          : 'Belum pernah login'}
                      </p>
                    </div>
                  </div>

                  {/* Per-menu checkboxes */}
                  <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 flex-1">
                    {MENU_OPTIONS.map((opt) => {
                      const checked = user.permissions.includes(opt.key);
                      const locked = user.isOwner && opt.key === 'users';
                      return (
                        <label
                          key={opt.key}
                          className={`inline-flex items-center gap-2 min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors select-none ${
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

                  {/* Status toggle & delete */}
                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={user.isOwner || isBusy}
                      onClick={() => void handleToggleUserActive(user)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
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

                    {!user.isOwner && !isSelf && (
                      confirmDeleteId === user.id ? (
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
                          aria-label={`Hapus akses ${user.email}`}
                          className="min-h-[36px] min-w-[36px] p-2 rounded-xl border border-[#254578] bg-[#132B52] text-slate-300 hover:text-red-300 hover:border-red-400/40 hover:bg-red-500/20 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
