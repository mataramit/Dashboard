import React, { useEffect, useState } from 'react';
import { Clock, Send, ShieldAlert, Sparkles, Trophy } from 'lucide-react';
import { sendGuessAttemptApi, type ArcadeRoomDto } from '../../services/arcadeClient';
import { playArcadeSound } from './arcadeSound';

interface GuessPictureGameViewProps {
  room: ArcadeRoomDto;
  myUserId: string;
  muted: boolean;
  onRoomUpdate: (room: ArcadeRoomDto) => void;
  onError: (msg: string) => void;
}

export const GuessPictureGameView: React.FC<GuessPictureGameViewProps> = ({
  room,
  myUserId,
  muted,
  onRoomUpdate,
  onError,
}) => {
  const gs = room.guess;
  const [guessText, setGuessText] = useState('');
  const [sending, setSending] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 200);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (gs?.phase === 'guessing') {
      setGuessText('');
    }
  }, [gs?.currentIndex, gs?.phase]);

  if (!gs) return null;

  const targetEnd = gs.phase === 'guessing' ? gs.roundEndsAt : gs.revealEndsAt;
  const skew = room.serverNow ? nowMs - room.serverNow : 0;
  const approxServerNow = nowMs - Math.min(Math.max(skew, -5000), 5000);
  const remainSec = Math.max(0, Math.ceil((targetEnd - approxServerNow) / 1000));
  const durationSec = gs.phase === 'guessing' ? 30 : 4;
  const pct = Math.max(0, Math.min(100, (remainSec / durationSec) * 100));
  const isCoolingDown = nowMs < cooldownUntil;

  const ranked = [...room.players]
    .map((p) => ({
      ...p,
      guessScore: gs.totals[p.userId]?.score ?? p.score ?? 0,
      wins: gs.totals[p.userId]?.wins ?? 0,
    }))
    .sort((a, b) => b.guessScore - a.guessScore || b.wins - a.wins);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = guessText.trim();
    if (!clean || sending || isCoolingDown || gs.phase !== 'guessing') return;
    setSending(true);
    setCooldownUntil(Date.now() + 1000);
    try {
      const res = await sendGuessAttemptApi(room.code, clean);
      setGuessText('');
      if (res.rateLimited) {
        onError('Tunggu 1 detik antar tebakan.');
      } else if (res.correct) {
        playArcadeSound('success', muted);
      } else {
        playArcadeSound('click', muted);
      }
      onRoomUpdate(res.room);
    } catch (err) {
      playArcadeSound('error', muted);
      onError(err instanceof Error ? err.message : 'Gagal mengirim tebakan.');
    } finally {
      setSending(false);
    }
  };

  if (room.status === 'finished') {
    const winner = ranked[0];
    return (
      <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-5 space-y-4 text-center">
        <Trophy className="w-10 h-10 text-[#E5C158] mx-auto" />
        <div>
          <h3 className="text-base font-bold text-white">Tebak Gambar Selesai!</h3>
          <p className="text-xs text-emerald-100">
            Juara: <strong>{winner?.name || '-'}</strong> ({winner?.department || '-'})
          </p>
        </div>
        {(room.invalidForLeaderboard || room.antiFarmBlocked) && (
          <p className="text-[11px] text-amber-200 inline-flex items-center justify-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            {room.invalidReason}
          </p>
        )}
        <div className="space-y-1.5 max-w-md mx-auto">
          {ranked.map((pl, idx) => (
            <div
              key={pl.userId}
              className={`flex items-center justify-between rounded-xl px-3.5 py-2 text-xs ${
                pl.userId === myUserId
                  ? 'bg-[#C9A227]/20 border border-[#C9A227]/60 text-white'
                  : 'bg-[#091830] border border-[#1E3A63] text-slate-200'
              }`}
            >
              <span>
                #{idx + 1} <strong>{pl.name}</strong> ({pl.department}) · {pl.wins} ronde
              </span>
              <span className="font-bold text-[#E5C158]">
                {pl.guessScore} pts (+{pl.awardedPoints})
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const item = gs.item;
  if (!item) return null;

  return (
    <div className="space-y-4">
      {/* Round Timer */}
      <div className="rounded-xl border border-[#1E3A63] bg-[#091830] p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-200">
            Ronde {gs.currentIndex + 1} / {gs.totalRounds} ·{' '}
            <span className="text-[#E5C158]">{item.category}</span>
          </span>
          <span className="inline-flex items-center gap-1 font-mono font-bold text-white">
            <Clock className="w-3.5 h-3.5 text-[#E5C158]" />
            {remainSec}s
          </span>
        </div>
        <div className="h-2 rounded-full bg-[#0E2242] overflow-hidden">
          <div
            className={`h-full transition-all duration-200 ${
              gs.phase === 'reveal'
                ? 'bg-emerald-400'
                : remainSec <= 6
                  ? 'bg-rose-500'
                  : 'bg-[#C9A227]'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Picture + Guess Input */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-4">
        <div className="rounded-2xl border border-[#1E3A63] bg-[#0B1D39] p-4 flex flex-col items-center gap-3">
          <div className="w-full max-w-sm rounded-xl overflow-hidden border border-[#2C4E80] bg-[#091830]">
            <img
              src={item.imageUrl}
              alt="Tebak gambar"
              className="w-full h-auto block"
            />
          </div>
          <p className="text-xs text-slate-300 text-center">
            Petunjuk: <strong className="text-white">{item.hint}</strong>
          </p>

          {gs.phase === 'reveal' && (
            <div className="w-full rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-center space-y-0.5">
              <p className="text-xs text-emerald-100">
                Jawaban benar: <strong className="text-white text-sm">{item.answer}</strong>
              </p>
              {gs.roundWinnerName ? (
                <p className="text-[11px] text-[#E5C158] inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  Tercepat: {gs.roundWinnerName} ({gs.roundWinnerDept}) · +
                  {gs.roundWinnerPoints} pts
                </p>
              ) : (
                <p className="text-[11px] text-slate-300">Waktu habis, tidak ada pemenang ronde.</p>
              )}
            </div>
          )}
        </div>

        {/* Input & Feed */}
        <div className="rounded-2xl border border-[#1E3A63] bg-[#0B1D39] p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <p className="text-xs font-bold text-white">Tebakan Live (Maks 1x / detik)</p>
            <div className="h-44 overflow-y-auto space-y-1.5 pr-1">
              {gs.feed.length === 0 ? (
                <p className="text-[11px] text-slate-400 italic">
                  Belum ada tebakan. Jadilah yang tercepat!
                </p>
              ) : (
                gs.feed.map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] ${
                      entry.correct
                        ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-100 font-bold'
                        : 'bg-[#091830] border border-[#1E3A63] text-slate-200'
                    }`}
                  >
                    <strong className="text-[#E5C158]">{entry.name}:</strong> {entry.text}
                  </div>
                ))
              )}
            </div>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="flex gap-2">
            <input
              type="text"
              value={guessText}
              onChange={(e) => setGuessText(e.target.value)}
              disabled={gs.phase !== 'guessing'}
              placeholder="Ketik tebakan Anda..."
              maxLength={60}
              className="flex-1 min-w-0 rounded-xl border border-[#2C4E80] bg-[#091830] px-3 py-2 text-xs text-white placeholder-slate-400 focus:border-[#C9A227] focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={sending || isCoolingDown || !guessText.trim() || gs.phase !== 'guessing'}
              className="inline-flex items-center gap-1 rounded-xl bg-[#C9A227] hover:bg-[#d8b33b] disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-[#0B1D39] cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Kirim
            </button>
          </form>
        </div>
      </div>

      {/* Live Scores */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {ranked.map((pl, idx) => (
          <div
            key={pl.userId}
            className={`rounded-xl border px-3 py-2 text-xs ${
              pl.userId === myUserId
                ? 'border-[#C9A227]/60 bg-[#C9A227]/10'
                : 'border-[#1E3A63] bg-[#091830]'
            }`}
          >
            <p className="font-bold text-white truncate">
              #{idx + 1} {pl.name}
            </p>
            <p className="text-[10px] text-slate-400 truncate">{pl.department}</p>
            <p className="text-[11px] font-semibold text-[#E5C158] mt-0.5">
              {pl.guessScore} pts ({pl.wins}W)
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};
