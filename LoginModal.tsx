import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  fetchAuthSession,
  formatFirebaseAuthError,
  loginWithStaffCredentials,
  logoutAuthSession,
  signInWithFirebaseGoogle,
  type MenuPermissionKey,
  type SessionStatusResponse,
} from '../services/authClient';

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  session: SessionStatusResponse | null;
  onSessionChange: (nextSession: SessionStatusResponse) => void;
  onOpenRequestAccess?: () => void;
}

type LoginTabMode = 'staff' | 'admin';

const MENU_LABELS: Record<MenuPermissionKey, string> = {
  signage: 'Signage',
  'dashboard-tv': 'TV',
  fo: 'FO (Semua)',
  'fo-fuel': 'FO · BBM',
  'fo-car-log': 'FO · Car Log',
  'fo-offer-handle': 'FO · Offer Handle',
  'fo-settings': 'FO · Pengaturan',
  workorder: 'Work Order',
  meal: 'Meal · Karyawan',
  'meal-canteen': 'Meal · Ibu Kantin',
  'meal-hr': 'Meal · HR',
  mod: 'MOD',
  'mod-settings': 'MOD · Pengaturan',
  remote: 'Remote',
  users: 'Pengguna',
};

export const LoginModal: React.FC<LoginModalProps> = ({
  open,
  onClose,
  session,
  onSessionChange,
  onOpenRequestAccess,
}) => {
  const [loginMode, setLoginMode] = useState<LoginTabMode>('staff');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setErrorMsg(null);
      setIsLoading(false);
      setPassword('');
      setShowPassword(false);
      return;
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
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const user = session?.user ?? null;

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      setErrorMsg('Masukkan username dan password karyawan.');
      return;
    }

    setIsLoading(true);
    try {
      const updated = await loginWithStaffCredentials(cleanUsername, password);
      onSessionChange(updated);
      setPassword('');
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Username atau password karyawan salah.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const updated = await signInWithFirebaseGoogle();
      onSessionChange(updated);
      if (updated.user?.isRegistered && updated.user?.isActive) {
        onClose();
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      await logoutAuthSession();
      const fresh = await fetchAuthSession();
      onSessionChange(fresh);
      onClose();
    } catch {
      onSessionChange({
        authenticated: false,
        firebaseAuthEnabled: Boolean(session?.firebaseAuthEnabled),
        googleOAuthConfigured: Boolean(session?.googleOAuthConfigured),
        callbackUrls: session?.callbackUrls ?? [],
        user: null,
      });
      onClose();
    } finally {
      setIsLoading(false);
    }
  };

  const identitySubtitle = user
    ? user.authType === 'staff'
      ? `Karyawan · @${user.username || user.email.split('@')[0]}`
      : user.email
    : loginMode === 'staff'
      ? 'Login karyawan menggunakan username dan kata sandi.'
      : 'Login admin menggunakan akun Google terdaftar.';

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
              {user ? 'Akun Pengguna' : 'Login Aston Inn Mataram - Dashboard'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-300 leading-snug truncate">
              {identitySubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela login"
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

          {user ? (
            <div className="space-y-4">
              {/* Signed-in profile card */}
              <div className="rounded-xl border border-[#254578] bg-[#132B52] p-4 flex items-center gap-3.5">
                {user.picture ? (
                  <img
                    src={user.picture}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-[#254578] shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-[#081428] text-[#E7C675] flex items-center justify-center font-bold text-base shrink-0 border border-[#254578]">
                    {(user.name || user.username || user.email)
                      .charAt(0)
                      .toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-semibold text-sm text-white truncate">
                      {user.name}
                    </p>
                    {user.isOwner && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-[#D4A853] text-[#081428]">
                        <ShieldCheck className="w-3 h-3" />
                        Admin Utama
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-300">
                    <span className="truncate">
                      {user.authType === 'staff'
                        ? `@${user.username || user.email.split('@')[0]}`
                        : user.email}
                    </span>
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
                </div>
              </div>

              {/* Access status */}
              {!user.isRegistered || !user.isActive ? (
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
              ) : (
                <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                    <UserCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                    <span>Menu Diizinkan</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="text-xs px-2.5 py-1 rounded-lg bg-[#132B52] border border-[#254578] text-slate-200 font-medium">
                      Dashboard
                    </span>
                    {user.permissions.map((perm) => (
                      <span
                        key={perm}
                        className="text-xs px-2.5 py-1 rounded-lg bg-[#132B52] border border-[#D4A853]/40 text-[#E7C675] font-semibold"
                      >
                        {MENU_LABELS[perm]}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* 2 Login Options Switcher: Karyawan (User/Password) vs Admin (Google) */}
              <div
                role="tablist"
                aria-label="Pilihan metode login"
                className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#071122] border border-[#1E3A63]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginMode === 'staff'}
                  onClick={() => {
                    setLoginMode('staff');
                    setErrorMsg(null);
                  }}
                  className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
                    loginMode === 'staff'
                      ? 'bg-[#D4A853] text-[#081428]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  <span>Karyawan</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={loginMode === 'admin'}
                  onClick={() => {
                    setLoginMode('admin');
                    setErrorMsg(null);
                  }}
                  className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
                    loginMode === 'admin'
                      ? 'bg-[#D4A853] text-[#081428]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Admin (Google)</span>
                </button>
              </div>

              {loginMode === 'staff' ? (
                <form onSubmit={handleStaffLogin} className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="staff-login-username"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      Username Karyawan
                    </label>
                    <input
                      id="staff-login-username"
                      type="text"
                      autoComplete="username"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="contoh: lia.finance"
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
                    <span>
                      {isLoading ? 'Memverifikasi...' : 'Masuk Karyawan'}
                    </span>
                  </button>
                </form>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Khusus Admin / Supervisor yang terdaftar menggunakan akun
                    Google.
                  </p>
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={isLoading}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] font-bold text-sm flex items-center justify-center gap-2.5 shadow-sm transition-colors whitespace-nowrap"
                  >
                    <svg
                      className="w-4 h-4 shrink-0"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        fill="#EA4335"
                        d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.31-2.04 3.02l3.3 2.56c1.92-1.77 3.03-4.38 3.03-7.48 0-.72-.06-1.41-.19-2.08H12z"
                      />
                      <path
                        fill="#4285F4"
                        d="M12 22c2.7 0 4.97-.9 6.63-2.44l-3.3-2.56c-.91.61-2.08.97-3.33.97-2.56 0-4.73-1.73-5.51-4.05H3.08v2.64A9.99 9.99 0 0 0 12 22z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M6.49 13.92A5.98 5.98 0 0 1 6.18 12c0-.66.11-1.31.31-1.92V7.44H3.08A9.99 9.99 0 0 0 2 12c0 1.61.39 3.14 1.08 4.56l3.41-2.64z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 6.03c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.96 3.04 14.7 2 12 2 8.09 2 4.71 4.24 3.08 7.44l3.41 2.64c.78-2.32 2.95-4.05 5.51-4.05z"
                      />
                    </svg>
                    <span>
                      {isLoading
                        ? 'Menghubungkan...'
                        : 'Masuk dengan Google (Admin)'}
                    </span>
                  </button>
                </div>
              )}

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
