import React, { useCallback, useEffect, useState } from 'react';
import { Check, Clock, Gamepad2, Loader2, X } from 'lucide-react';
import {
  fetchArcadeInvitesApi,
  respondArcadeInviteApi,
  type ArcadeGameType,
  type ArcadeRoomDto,
  type ArcadeRoomInviteDto,
} from '../../services/arcadeClient';
import { useAppLocale } from '../../i18n/LocaleContext';

function gameLabel(game: ArcadeGameType, isEn: boolean): string {
  if (game === 'uno') return 'UNO';
  if (game === 'trivia') return 'Trivia';
  return isEn ? 'Guess Picture' : 'Tebak Gambar';
}

interface ArcadeInviteToastProps {
  enabled: boolean;
  onAcceptRoom: (room: ArcadeRoomDto) => void;
}

export const ArcadeInviteToast: React.FC<ArcadeInviteToastProps> = ({
  enabled,
  onAcceptRoom,
}) => {
  const { locale, t } = useAppLocale();
  const isEn = locale === 'en';
  const [invites, setInvites] = useState<ArcadeRoomInviteDto[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);

  const loadInvites = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await fetchArcadeInvitesApi();
      setServerOffsetMs(res.serverNow - Date.now());
      setInvites(res.incoming);
    } catch {
      // Silent retry next cycle
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setInvites([]);
      return;
    }
    void loadInvites();
    const poll = window.setInterval(() => {
      void loadInvites();
    }, 8000);

    const onWsInvite = (evt: Event) => {
      const detail = (evt as CustomEvent<{ invite?: ArcadeRoomInviteDto; serverNow?: number }>).detail;
      if (!detail?.invite) return;
      if (typeof detail.serverNow === 'number') {
        setServerOffsetMs(detail.serverNow - Date.now());
      }
      setInvites((prev) => {
        const filtered = prev.filter((x) => x.id !== detail.invite!.id);
        return [detail.invite!, ...filtered];
      });
    };

    window.addEventListener('aston:arcade-invite', onWsInvite);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener('aston:arcade-invite', onWsInvite);
    };
  }, [enabled, loadInvites]);

  useEffect(() => {
    if (invites.length === 0) return;
    const tick = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      setInvites((prev) => prev.filter((inv) => inv.expiresAtMs > current + serverOffsetMs));
    }, 1000);
    return () => window.clearInterval(tick);
  }, [invites.length, serverOffsetMs]);

  const handleRespond = async (invite: ArcadeRoomInviteDto, decision: 'accept' | 'decline') => {
    if (busyId) return;
    setBusyId(invite.id);
    setErrorMsg(null);
    try {
      const res = await respondArcadeInviteApi(invite.id, decision);
      setInvites((prev) => prev.filter((x) => x.id !== invite.id));
      if (decision === 'accept' && res.room) {
        onAcceptRoom(res.room);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('Gagal memproses undangan.', 'Failed to process invite.')
      );
      setInvites((prev) => prev.filter((x) => x.id !== invite.id));
    } finally {
      setBusyId(null);
    }
  };

  if (!enabled || invites.length === 0) return null;

  const activeInvite = invites[0];
  const remainSec = Math.max(
    0,
    Math.ceil((activeInvite.expiresAtMs - (nowMs + serverOffsetMs)) / 1000)
  );
  const pct = Math.max(0, Math.min(100, (remainSec / 60) * 100));

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label={t('Undangan Break Arcade', 'Break Arcade Invitation')}
      className="print:hidden fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[360px] z-50 rounded-2xl border border-[#D4A853]/70 bg-[#0B1B36]/98 shadow-2xl shadow-black/70 overflow-hidden"
    >
      <div className="h-1 w-full bg-[#132B52]">
        <div
          className="h-full bg-[#D4A853] transition-all duration-1000 linear"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/45 flex items-center justify-center shrink-0">
              <Gamepad2 className="w-4 h-4 text-[#E7C675]" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">
                {t('Undangan Break Arcade', 'Break Arcade Invite')}
              </p>
              <p className="text-[11px] text-[#E7C675] font-semibold truncate">
                {gameLabel(activeInvite.game, isEn)} ·{' '}
                <span className="font-mono">{activeInvite.roomCode}</span>
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 rounded-lg bg-[#132B52] border border-[#254578] px-2 py-0.5 text-[10px] font-bold text-slate-200 tabular-nums shrink-0">
            <Clock className="w-3 h-3 text-[#E7C675]" />
            {remainSec}s
          </span>
        </div>

        <p className="text-xs text-slate-200 leading-snug">
          <strong>{activeInvite.inviterName}</strong>{' '}
          <span className="text-slate-400">({activeInvite.inviterDepartment})</span>{' '}
          {t('mengundang Anda bergabung ke room', 'invited you to join room')}{' '}
          <strong className="font-mono text-[#E7C675]">{activeInvite.roomCode}</strong>.
        </p>

        {errorMsg && (
          <p className="text-[11px] text-rose-200 bg-rose-500/15 border border-rose-400/35 rounded-lg px-2.5 py-1.5">
            {errorMsg}
          </p>
        )}

        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            disabled={busyId === activeInvite.id}
            onClick={() => void handleRespond(activeInvite, 'accept')}
            className="flex-1 min-h-[36px] rounded-xl bg-[#D4A853] hover:bg-[#E7C675] disabled:opacity-60 text-[#081428] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {busyId === activeInvite.id ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>{t('Terima', 'Accept')}</span>
          </button>

          <button
            type="button"
            disabled={busyId === activeInvite.id}
            onClick={() => void handleRespond(activeInvite, 'decline')}
            className="flex-1 min-h-[36px] rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-60 text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>{t('Tolak', 'Decline')}</span>
          </button>
        </div>

        {invites.length > 1 && (
          <p className="text-[10px] text-slate-400 text-center">
            {t(
              `+${invites.length - 1} undangan lainnya menunggu`,
              `+${invites.length - 1} more invite(s) waiting`
            )}
          </p>
        )}
      </div>
    </div>
  );
};
