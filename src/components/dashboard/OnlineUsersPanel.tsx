import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Loader2,
  Lock,
  LogIn,
  RefreshCw,
  Settings,
  Users,
} from 'lucide-react';
import { useAppLocale } from '../../i18n/LocaleContext';
import { authFetch } from '../../services/authClient';

interface OnlineUserDto {
  id: string;
  displayName: string;
  department: string;
  roleLabel: string;
  status: 'active' | 'idle';
  lastActivityIso: string;
  lastActivityWita: string;
}

interface OnlinePresenceResponse {
  ok: boolean;
  restrictedView: boolean;
  users: OnlineUserDto[];
  totalOnline: number;
  activeCount: number;
  idleCount: number;
  updatedAtIso: string;
  updatedAtWita: string;
}

interface OnlineUsersPanelProps {
  isAuthenticated: boolean;
  canManageUsers?: boolean;
  onOpenLogin?: () => void;
  onOpenManageUsers?: () => void;
}

export const OnlineUsersPanel: React.FC<OnlineUsersPanelProps> = ({
  isAuthenticated,
  canManageUsers = false,
  onOpenLogin,
  onOpenManageUsers,
}) => {
  const { t } = useAppLocale();
  const [snapshot, setSnapshot] = useState<OnlinePresenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOnline = useCallback(async () => {
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/presence/online', { cache: 'no-store' });
      if (res.status === 401 || res.status === 403) {
        setSnapshot(null);
        setErrorMsg(
          t(
            'Akses status pengguna online khusus IT / Admin.',
            'Online users status is restricted to IT / Admin access.'
          )
        );
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as OnlinePresenceResponse;
      if (!json || !json.ok) throw new Error('Invalid response');
      setSnapshot(json);
    } catch {
      setErrorMsg(
        t(
          'Tidak dapat memuat status pengguna online saat ini.',
          'Unable to load online users status right now.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadOnline();
    const timer = window.setInterval(() => {
      void loadOnline();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [isAuthenticated, loadOnline]);

  return (
    <section
      aria-label={t('Pengguna Online', 'Online Users')}
      className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#E7C675] shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-white">
              {t('Pengguna & Status Online', 'Users & Online Status')}
            </h2>
          </div>
          <p className="text-[11px] text-slate-300 mt-0.5 tabular-nums">
            {snapshot?.updatedAtWita
              ? t(
                  `Diperbarui ${snapshot.updatedAtWita} · Zona waktu WITA`,
                  `Updated ${snapshot.updatedAtWita} · WITA timezone`
                )
              : t(
                  'Status sesi aktif real-time (Asia/Makassar / WITA)',
                  'Real-time active session status (Asia/Makassar / WITA)'
                )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canManageUsers && onOpenManageUsers && (
            <button
              type="button"
              onClick={onOpenManageUsers}
              className="min-h-[34px] px-3 py-1.5 rounded-xl border border-[#D4A853]/50 bg-[#D4A853]/15 hover:bg-[#D4A853]/25 text-xs font-semibold text-[#E7C675] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{t('Kelola Pengguna', 'Manage Users')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadOnline();
            }}
            disabled={loading}
            className="min-h-[34px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-60 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E7C675]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-[#E7C675]" />
            )}
            <span>{t('Muat Ulang', 'Refresh')}</span>
          </button>
        </div>
      </div>

      {/* KPI counts */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-xl border border-[#1E3A63] bg-[#081428] px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">
            {t('Total Online', 'Total Online')}
          </p>
          <p className="text-lg font-extrabold text-white tabular-nums mt-0.5">
            {snapshot ? snapshot.totalOnline : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wide text-emerald-200/80">
            {t('Aktif', 'Active')}
          </p>
          <p className="text-lg font-extrabold text-emerald-300 tabular-nums mt-0.5">
            {snapshot ? snapshot.activeCount : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wide text-amber-200/80">
            {t('Idle', 'Idle')}
          </p>
          <p className="text-lg font-extrabold text-amber-300 tabular-nums mt-0.5">
            {snapshot ? snapshot.idleCount : '—'}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-100">
          {errorMsg}
        </div>
      )}

      {loading && !snapshot ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-[#E7C675]" />
          <span>{t('Memuat status pengguna...', 'Loading user status...')}</span>
        </div>
      ) : snapshot?.restrictedView || !isAuthenticated ? (
        <div className="rounded-xl border border-[#254578] bg-[#081428] p-5 text-center space-y-2.5">
          <Lock className="w-6 h-6 text-[#E7C675] mx-auto" />
          <p className="text-xs sm:text-sm font-semibold text-white">
            {t(
              'Masuk untuk melihat daftar nama pengguna yang sedang online.',
              'Sign in to view the names of users currently online.'
            )}
          </p>
          <p className="text-[11px] text-slate-400 max-w-md mx-auto">
            {t(
              'Demi privasi staf, detail nama dan departemen hanya ditampilkan kepada akun yang sudah login.',
              'For staff privacy, names and department details are only shown to signed-in accounts.'
            )}
          </p>
          {onOpenLogin && (
            <button
              type="button"
              onClick={onOpenLogin}
              className="mt-1 min-h-[36px] px-4 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E7C675] text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{t('Login', 'Sign In')}</span>
            </button>
          )}
        </div>
      ) : snapshot && snapshot.users.length > 0 ? (
        <div className="divide-y divide-[#1E3A63] rounded-xl border border-[#1E3A63] bg-[#081428] overflow-hidden">
          {snapshot.users.map((u) => {
            const isActive = u.status === 'active';
            return (
              <div
                key={u.id}
                className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      isActive
                        ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
                        : 'bg-amber-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-white truncate">
                      {u.displayName}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {u.roleLabel}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 text-[11px] shrink-0">
                  <span
                    className={`px-2 py-0.5 rounded-full border font-semibold ${
                      isActive
                        ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                        : 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                    }`}
                  >
                    {isActive ? t('Aktif', 'Active') : t('Idle', 'Idle')}
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-300 tabular-nums">
                    <Clock className="w-3 h-3 text-slate-400" />
                    {u.lastActivityWita}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-[#1E3A63] bg-[#081428] p-5 text-center space-y-1">
          <Users className="w-6 h-6 text-slate-500 mx-auto" />
          <p className="text-xs font-semibold text-slate-200">
            {t('Belum ada pengguna online saat ini.', 'No users are currently online.')}
          </p>
          <p className="text-[11px] text-slate-400">
            {t(
              'Daftar akan terisi otomatis saat staf aktif membuka dashboard.',
              'The list updates automatically as staff actively use the dashboard.'
            )}
          </p>
        </div>
      )}
    </section>
  );
};
