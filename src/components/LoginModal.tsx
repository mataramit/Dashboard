import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Building2,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import {
  changeMyPassword,
  fetchAccessRequestDepartments,
  fetchAuthSession,
  loginWithStaffCredentials,
  logoutAuthSession,
  setupOwnerCredentials,
  updateMyProfile,
  type SessionStatusResponse,
} from '../services/authClient';

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  session: SessionStatusResponse | null;
  onSessionChange: (nextSession: SessionStatusResponse) => void;
  onLoginSuccess?: (nextSession: SessionStatusResponse) => void;
  onOpenRequestAccess?: () => void;
}

type AccountTabMode = 'overview' | 'profile' | 'password';

const FALLBACK_DEPARTMENTS = [
  'Front Office',
  'Housekeeping',
  'Engineering',
  'F&B Service',
  'F&B Kitchen',
  'Finance / Accounting',
  'Sales & Marketing',
  'HRD',
  'IT',
  'Security',
  'Management / MOD',
];

async function compressAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    throw new Error('Pilih file gambar JPG, PNG, WEBP, atau GIF.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Ukuran file gambar maksimal 10 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      el.src = objectUrl;
    });

    const targetSize = 160;
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar.');
    }

    const srcSize = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - srcSize) / 2));
    const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - srcSize) / 2));

    ctx.fillStyle = '#0E2242';
    ctx.fillRect(0, 0, targetSize, targetSize);
    ctx.drawImage(img, sx, sy, srcSize, srcSize, 0, 0, targetSize, targetSize);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (dataUrl.length > 155_000) {
      return canvas.toDataURL('image/jpeg', 0.65);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const LoginModal: React.FC<LoginModalProps> = ({
  open,
  onClose,
  session,
  onSessionChange,
  onLoginSuccess,
  onOpenRequestAccess,
}) => {
  const [accountTab, setAccountTab] = useState<AccountTabMode>('overview');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-time Admin Utama activation state
  const [setupUsername, setSetupUsername] = useState('admin');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Profile editor state
  const [departments, setDepartments] = useState<string[]>(FALLBACK_DEPARTMENTS);
  const [profileName, setProfileName] = useState('');
  const [profileDept, setProfileDept] = useState('');
  const [profileWa, setProfileWa] = useState('');
  const [profileContactEmail, setProfileContactEmail] = useState('');
  const [profileAvatar, setProfileAvatar] = useState<string>('');
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  // Password change state
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const user = session?.user ?? null;
  const needsOwnerSetup = !user && Boolean(session?.ownerNeedsPasswordSetup);

  useEffect(() => {
    if (!open) {
      setErrorMsg(null);
      setSuccessMsg(null);
      setIsLoading(false);
      setPassword('');
      setShowPassword(false);
      setSetupPassword('');
      setSetupConfirmPassword('');
      setShowSetupPassword(false);
      setAccountTab('overview');
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setShowCurrentPw(false);
      setShowNewPw(false);
      return;
    }

    if (session?.ownerSuggestedUsername) {
      setSetupUsername(session.ownerSuggestedUsername);
    }

    if (user) {
      setProfileName(user.name || '');
      setProfileDept(user.department || '');
      setProfileWa(user.whatsappNumber || '');
      setProfileContactEmail(user.contactEmail || '');
      setProfileAvatar(user.picture || '');
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose, session?.ownerSuggestedUsername, user]);

  useEffect(() => {
    if (!open || !user?.isRegistered) return;
    let active = true;
    void fetchAccessRequestDepartments()
      .then((list) => {
        if (active && list.length > 0) {
          setDepartments(list);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, user?.isRegistered]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      setErrorMsg('Masukkan username dan kata sandi.');
      return;
    }

    setIsLoading(true);
    try {
      const updated = await loginWithStaffCredentials(cleanUsername, password);
      onSessionChange(updated);
      setPassword('');
      onLoginSuccess?.(updated);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Username atau kata sandi salah.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleOwnerActivation = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const cleanUsername = setupUsername.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
      setErrorMsg(
        'Username minimal 3 karakter (huruf, angka, titik, garis bawah, atau hubung).'
      );
      return;
    }
    if (setupPassword.length < 4) {
      setErrorMsg('Kata sandi minimal 4 karakter.');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setErrorMsg('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setIsLoading(true);
    try {
      const updated = await setupOwnerCredentials(cleanUsername, setupPassword);
      onSessionChange(updated);
      setSetupPassword('');
      setSetupConfirmPassword('');
      onLoginSuccess?.(updated);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal mengaktifkan akun Admin Utama.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await logoutAuthSession();
      const fresh = await fetchAuthSession();
      onSessionChange(fresh);
      onClose();
    } catch {
      onSessionChange({
        authenticated: false,
        ownerNeedsPasswordSetup: Boolean(session?.ownerNeedsPasswordSetup),
        ownerSuggestedUsername: session?.ownerSuggestedUsername,
        user: null,
      });
      onClose();
    } finally {
      setIsLoading(false);
    }
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setProcessingPhoto(true);
    try {
      const compressed = await compressAvatarFile(file);
      setProfileAvatar(compressed);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memproses foto profil.'
      );
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !user) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!profileName.trim()) {
      setErrorMsg('Nama lengkap wajib diisi.');
      return;
    }

    setSavingProfile(true);
    try {
      const updatedUser = await updateMyProfile({
        displayName: profileName.trim(),
        department: profileDept.trim(),
        whatsappNumber: profileWa.trim(),
        contactEmail: profileContactEmail.trim(),
        avatarUrl: profileAvatar,
      });
      onSessionChange({
        ...session,
        user: updatedUser,
      });
      setSuccessMsg('Profil & foto Anda berhasil disimpan.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memperbarui profil.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!currentPw || !newPw) {
      setErrorMsg('Kata sandi saat ini dan kata sandi baru wajib diisi.');
      return;
    }
    if (newPw.trim().length < 4) {
      setErrorMsg('Kata sandi baru minimal 4 karakter.');
      return;
    }
    if (newPw !== confirmPw) {
      setErrorMsg('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    setSavingPassword(true);
    try {
      await changeMyPassword(currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setSuccessMsg('Kata sandi Anda berhasil diperbarui.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengubah kata sandi.'
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const displayHandle = user
    ? `@${user.username || (user.email ? user.email.split('@')[0] : 'user')}`
    : '';

  const identitySubtitle = user
    ? user.isOwner
      ? `Admin Utama · ${displayHandle}`
      : `Karyawan · ${displayHandle}`
    : needsOwnerSetup
      ? 'Atur username dan kata sandi awal untuk akun Admin Utama.'
      : 'Masuk menggunakan username dan kata sandi Anda.';

  const deptOptions = Array.from(
    new Set([
      ...departments,
      ...(profileDept.trim() ? [profileDept.trim()] : []),
    ])
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-[#040B18]/75 backdrop-blur-xs p-2 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="aston-login-modal-title"
    >
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md rounded-2xl bg-[#0E2242] shadow-2xl border border-[#254578] flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-3rem)] overflow-hidden text-slate-100">
        {/* Header */}
        <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3 border-b border-[#1E3A63] flex items-start justify-between gap-3 shrink-0 bg-[#0E2242]">
          <div className="min-w-0">
            <h2
              id="aston-login-modal-title"
              className="font-display text-base sm:text-lg font-bold text-white leading-snug"
            >
              {user
                ? 'Akun Pengguna'
                : needsOwnerSetup
                  ? 'Aktivasi Akun Admin Utama'
                  : 'Login Aston Inn Mataram - Dashboard'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-300 leading-snug truncate">
              {identitySubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela akun"
            className="min-h-[40px] min-w-[40px] -mr-1 -mt-1 flex items-center justify-center rounded-lg text-slate-400 hover:bg-[#132B52] hover:text-white shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {errorMsg && (
            <div className="rounded-xl border border-red-400/35 bg-red-500/15 p-3 text-xs sm:text-sm text-red-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
              <p className="leading-snug min-w-0">{errorMsg}</p>
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 p-3 text-xs sm:text-sm text-emerald-200 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
              <p className="leading-snug min-w-0">{successMsg}</p>
            </div>
          )}

          {user ? (
            <div className="space-y-4">
              {/* Account Sub-navigation for registered active users */}
              {user.isRegistered && user.isActive && (
                <div
                  role="tablist"
                  aria-label="Pengaturan Akun"
                  className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#071122] border border-[#1E3A63]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={accountTab === 'overview'}
                    onClick={() => {
                      setAccountTab('overview');
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className={`min-h-[38px] px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap flex items-center justify-center gap-1 ${
                      accountTab === 'overview'
                        ? 'bg-[#D4A853] text-[#081428]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Ringkasan</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={accountTab === 'profile'}
                    onClick={() => {
                      setAccountTab('profile');
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className={`min-h-[38px] px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap flex items-center justify-center gap-1 ${
                      accountTab === 'profile'
                        ? 'bg-[#D4A853] text-[#081428]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <UserCog className="w-3.5 h-3.5 shrink-0" />
                    <span>Edit Profil</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={accountTab === 'password'}
                    onClick={() => {
                      setAccountTab('password');
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className={`min-h-[38px] px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap flex items-center justify-center gap-1 ${
                      accountTab === 'password'
                        ? 'bg-[#D4A853] text-[#081428]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>Password</span>
                  </button>
                </div>
              )}

              {(!user.isRegistered || !user.isActive || accountTab === 'overview') && (
                <>
                  {/* Signed-in profile summary */}
                  <div className="rounded-xl border border-[#254578] bg-[#132B52] p-4 flex items-center gap-3.5">
                    {user.picture ? (
                      <img
                        src={user.picture}
                        alt={user.name || user.username || 'Profil'}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-full object-cover border border-[#254578] shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-[#081428] text-[#E7C675] flex items-center justify-center font-bold text-base shrink-0 border border-[#254578]">
                        {(user.name || user.username || user.email || 'U')
                          .charAt(0)
                          .toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-semibold text-sm text-white truncate">
                          {user.name || user.username || 'Pengguna'}
                        </p>
                        {user.isOwner && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-[#D4A853] text-[#081428]">
                            <ShieldCheck className="w-3 h-3" />
                            Admin Utama
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-300">
                        <span className="truncate">{displayHandle}</span>
                        {user.department && (
                          <>
                            <span aria-hidden="true" className="text-slate-500">
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1 text-[#E7C675] font-medium">
                              <Building2 className="w-3 h-3 shrink-0" />
                              {user.department}
                            </span>
                          </>
                        )}
                      </div>
                      {user.whatsappNumber && (
                        <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                          WA: {user.whatsappNumber}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Access status (shown only if pending/inactive) */}
                  {(!user.isRegistered || !user.isActive) && (
                    <div className="rounded-xl border border-amber-400/35 bg-amber-500/15 p-3.5 text-xs sm:text-sm text-amber-200 space-y-2.5">
                      <div className="space-y-1">
                        <p className="font-semibold">Akses Menu Belum Aktif</p>
                        <p className="text-xs text-amber-200/90 leading-relaxed">
                          {!user.isRegistered
                            ? 'Akun Anda belum terdaftar. Ajukan permintaan akses agar Admin dapat menyetujui dan mengaktifkan menu Anda.'
                            : 'Akun Anda sedang menunggu aktivasi atau dinonaktifkan oleh admin utama.'}
                        </p>
                      </div>
                      {!user.isRegistered && onOpenRequestAccess && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenRequestAccess();
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold whitespace-nowrap"
                        >
                          <UserPlus className="w-3.5 h-3.5 shrink-0" />
                          <span>Ajukan Request Access</span>
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}

              {user.isRegistered && user.isActive && accountTab === 'profile' && (
                <form onSubmit={handleSaveProfile} className="space-y-3.5">
                  {/* Avatar Picker */}
                  <div className="rounded-xl border border-[#254578] bg-[#132B52] p-3.5 flex items-center gap-3.5">
                    {profileAvatar ? (
                      <img
                        src={profileAvatar}
                        alt={profileName || user.name || 'Profil'}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-full object-cover border-2 border-[#D4A853] shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-full bg-[#081428] text-[#E7C675] flex items-center justify-center font-bold text-xl shrink-0 border-2 border-[#254578]">
                        {(profileName || user.name || user.username || 'U')
                          .charAt(0)
                          .toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="text-xs font-semibold text-white">
                        Foto Profil
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold cursor-pointer whitespace-nowrap">
                          {processingPhoto ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <Camera className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{profileAvatar ? 'Ganti Foto' : 'Upload Foto'}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            onChange={handleAvatarSelected}
                            className="sr-only"
                            disabled={processingPhoto || savingProfile}
                          />
                        </label>
                        {profileAvatar && (
                          <button
                            type="button"
                            onClick={() => setProfileAvatar('')}
                            disabled={savingProfile}
                            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1.5 rounded-lg border border-red-400/35 bg-red-500/10 hover:bg-red-500/20 text-red-200 text-xs font-medium whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Hapus</span>
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        Otomatis dikompres agar ringan di server &amp; spreadsheet.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="self-profile-name"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Nama Lengkap
                    </label>
                    <input
                      id="self-profile-name"
                      type="text"
                      required
                      maxLength={100}
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="self-profile-dept"
                        className="block text-xs font-semibold text-slate-300"
                      >
                        Departemen
                      </label>
                      <select
                        id="self-profile-dept"
                        value={profileDept}
                        onChange={(e) => setProfileDept(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                      >
                        <option value="">-- Pilih Departemen --</option>
                        {deptOptions.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="self-profile-wa"
                        className="block text-xs font-semibold text-slate-300"
                      >
                        Nomor WhatsApp
                      </label>
                      <input
                        id="self-profile-wa"
                        type="tel"
                        value={profileWa}
                        onChange={(e) => setProfileWa(e.target.value)}
                        placeholder="081234567890"
                        className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="self-profile-email"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Email Kontak (Opsional)
                    </label>
                    <input
                      id="self-profile-email"
                      type="email"
                      value={profileContactEmail}
                      onChange={(e) => setProfileContactEmail(e.target.value)}
                      placeholder="nama@email.com"
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingProfile || processingPhoto}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] font-bold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    {savingProfile ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <Save className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {savingProfile ? 'Menyimpan...' : 'Simpan Profil & Foto'}
                    </span>
                  </button>
                </form>
              )}

              {user.isRegistered && user.isActive && accountTab === 'password' && (
                <form onSubmit={handleChangePassword} className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="self-current-password"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Kata Sandi Saat Ini
                    </label>
                    <div className="relative">
                      <input
                        id="self-current-password"
                        type={showCurrentPw ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={currentPw}
                        onChange={(e) => setCurrentPw(e.target.value)}
                        placeholder="Masukkan kata sandi saat ini"
                        className="w-full min-h-[42px] pl-3.5 pr-11 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPw((v) => !v)}
                        aria-label={
                          showCurrentPw
                            ? 'Sembunyikan kata sandi saat ini'
                            : 'Tampilkan kata sandi saat ini'
                        }
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
                      >
                        {showCurrentPw ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="self-new-password"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Kata Sandi Baru (min. 4 karakter)
                    </label>
                    <div className="relative">
                      <input
                        id="self-new-password"
                        type={showNewPw ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={4}
                        value={newPw}
                        onChange={(e) => setNewPw(e.target.value)}
                        placeholder="Masukkan kata sandi baru"
                        className="w-full min-h-[42px] pl-3.5 pr-11 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw((v) => !v)}
                        aria-label={
                          showNewPw
                            ? 'Sembunyikan kata sandi baru'
                            : 'Tampilkan kata sandi baru'
                        }
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
                      >
                        {showNewPw ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="self-confirm-password"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Ulangi Kata Sandi Baru
                    </label>
                    <input
                      id="self-confirm-password"
                      type={showNewPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={4}
                      value={confirmPw}
                      onChange={(e) => setConfirmPw(e.target.value)}
                      placeholder="Ketik ulang kata sandi baru"
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] font-bold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    {savingPassword ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <KeyRound className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {savingPassword
                        ? 'Memperbarui...'
                        : 'Simpan Kata Sandi Baru'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          ) : needsOwnerSetup ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#D4A853]/45 bg-[#D4A853]/10 p-3.5 text-xs text-slate-200 leading-relaxed flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#E7C675] shrink-0 mt-0.5" />
                <p>
                  Login Google telah dinonaktifkan. Buat username dan kata sandi
                  awal untuk mengaktifkan akun <strong className="text-white">Admin Utama</strong>.
                </p>
              </div>

              <form onSubmit={handleOwnerActivation} className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="owner-setup-username"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Username Admin Utama
                  </label>
                  <input
                    id="owner-setup-username"
                    type="text"
                    autoComplete="username"
                    required
                    value={setupUsername}
                    onChange={(e) => setSetupUsername(e.target.value)}
                    placeholder="contoh: admin"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="owner-setup-password"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Kata Sandi Baru (min. 4 karakter)
                  </label>
                  <div className="relative">
                    <input
                      id="owner-setup-password"
                      type={showSetupPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={4}
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      placeholder="Buat kata sandi admin"
                      className="w-full min-h-[44px] pl-3.5 pr-11 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSetupPassword((v) => !v)}
                      aria-label={
                        showSetupPassword
                          ? 'Sembunyikan kata sandi'
                          : 'Tampilkan kata sandi'
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
                    >
                      {showSetupPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="owner-setup-confirm"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Ulangi Kata Sandi
                  </label>
                  <input
                    id="owner-setup-confirm"
                    type={showSetupPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={4}
                    value={setupConfirmPassword}
                    onChange={(e) => setSetupConfirmPassword(e.target.value)}
                    placeholder="Ketik ulang kata sandi"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] font-bold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {isLoading
                      ? 'Mengaktifkan...'
                      : 'Aktifkan & Masuk sebagai Admin'}
                  </span>
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleStaffLogin} className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="staff-login-username"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Username
                  </label>
                  <input
                    id="staff-login-username"
                    type="text"
                    autoComplete="username"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="contoh: admin atau lia.finance"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="staff-login-password"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <input
                      id="staff-login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="w-full min-h-[44px] pl-3.5 pr-11 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30 focus:border-[#D4A853]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword
                          ? 'Sembunyikan kata sandi'
                          : 'Tampilkan kata sandi'
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] font-bold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <KeyRound className="w-4 h-4 shrink-0" />
                  )}
                  <span>{isLoading ? 'Memverifikasi...' : 'Masuk'}</span>
                </button>
              </form>

              {onOpenRequestAccess && (
                <div className="pt-2 border-t border-[#1E3A63] flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">Belum terdaftar di dashboard?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenRequestAccess();
                    }}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#E7C675] hover:underline whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Request Access</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 pb-4 sm:pb-5 pt-3 border-t border-[#1E3A63] flex items-center justify-end gap-2.5 shrink-0 bg-[#0E2242]">
          {user ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs sm:text-sm font-medium text-slate-200 hover:bg-[#193768] whitespace-nowrap"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Keluar</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[42px] rounded-xl border border-[#254578] bg-[#132B52] text-xs sm:text-sm font-medium text-slate-200 hover:bg-[#193768]"
            >
              Tutup
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
