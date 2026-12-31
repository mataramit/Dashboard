import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, ShieldAlert, Trophy, XCircle } from 'lucide-react';
import { sendTriviaAnswerApi, type ArcadeRoomDto } from '../../services/arcadeClient';
import { playArcadeSound } from './arcadeSound';

interface TriviaGameViewProps {
  room: ArcadeRoomDto;
  myUserId: string;
  muted: boolean;
  onRoomUpdate: (room: ArcadeRoomDto) => void;
  onError: (msg: string) => void;
}

export const TriviaGameView: React.FC<TriviaGameViewProps> = ({
  room,
  myUserId,
  muted,
  onRoomUpdate,
  onError,
}) => {
  const tr = room.trivia;
  const [submitting, setSubmitting] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 200);
    return () => window.clearInterval(id);
  }, []);

  if (!tr) return null;

  const targetEnd = tr.phase === 'question' ? tr.roundEndsAt : tr.revealEndsAt;
  const skew = room.serverNow ? nowMs - room.serverNow : 0;
  const approxServerNow = nowMs - Math.min(Math.max(skew, -5000), 5000);
  const remainSec = Math.max(0, Math.ceil((targetEnd - approxServerNow) / 1000));
  const durationSec = tr.phase === 'question' ? 15 : 4;
  const pct = Math.max(0, Math.min(100, (remainSec / durationSec) * 100));

  const ranked = [...room.players]
    .map((p) => ({
      ...p,
      triviaScore: tr.totals[p.userId]?.score ?? p.score ?? 0,
      correctCount: tr.totals[p.userId]?.correctCount ?? 0,
    }))
    .sort((a, b) => b.triviaScore - a.triviaScore || b.correctCount - a.correctCount);

  const handleChoose = async (idx: number) => {
    if (submitting || tr.phase !== 'question' || tr.myAnswer) return;
    setSubmitting(true);
    try {
      const updated = await sendTriviaAnswerApi(room.code, idx);
      playArcadeSound('click', muted);
      onRoomUpdate(updated);
    } catch (err) {
      playArcadeSound('error', muted);
      onError(err instanceof Error ? err.message : 'Gagal mengirim jawaban.');
    } finally {
      setSubmitting(false);
    }
  };

  if (room.status === 'finished') {
    const winner = ranked[0];
    return (
      <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-5 space-y-4 text-center">
        <Trophy className="w-10 h-10 text-[#E5C158] mx-auto" />
        <div>
          <h3 className="text-base font-bold text-white">Trivia Selesai!</h3>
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
                #{idx + 1} <strong>{pl.name}</strong> ({pl.department}) · {pl.correctCount} benar
              </span>
              <span className="font-bold text-[#E5C158]">
                {pl.triviaScore} pts (+{pl.awardedPoints})
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const q = tr.question;
  if (!q) return null;

  return (
    <div className="space-y-4">
      {/* Header & Server Timer */}
      <div className="rounded-xl border border-[#1E3A63] bg-[#091830] p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-200">
            Soal {tr.currentIndex + 1} / {tr.totalQuestions} ·{' '}
            <span className="text-[#E5C158]">{q.category}</span>
          </span>
          <span className="inline-flex items-center gap-1 font-mono font-bold text-white">
            <Clock className="w-3.5 h-3.5 text-[#E5C158]" />
            {remainSec}s
          </span>
        </div>
        <div className="h-2 rounded-full bg-[#0E2242] overflow-hidden">
          <div
            className={`h-full transition-all duration-200 ${
              tr.phase === 'reveal'
                ? 'bg-emerald-400'
                : remainSec <= 4
                  ? 'bg-rose-500'
                  : 'bg-[#C9A227]'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="text-[11px] text-slate-400">
          {tr.phase === 'reveal'
            ? 'Menampilkan jawaban benar — bersiap soal berikutnya...'
            : `${tr.answeredCount} / ${room.players.length} pemain sudah menjawab`}
        </p>
      </div>

      {/* Question Card */}
      <div className="rounded-2xl border border-[#1E3A63] bg-[#0B1D39] p-5 space-y-4">
        <h3 className="text-sm sm:text-base font-bold text-white leading-relaxed">
          {q.question}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {q.options.map((opt, idx) => {
            const isMine = tr.myAnswer?.optionIndex === idx;
            const isReveal = tr.phase === 'reveal';
            const isCorrect = isReveal && q.correctIndex === idx;
            const isWrongPick = isReveal && isMine && q.correctIndex !== idx;

            let btnStyle =
              'border-[#2C4E80] bg-[#0E2242] text-slate-100 hover:bg-[#163460]';
            if (isCorrect) {
              btnStyle = 'border-emerald-400 bg-emerald-500/20 text-emerald-100';
            } else if (isWrongPick) {
              btnStyle = 'border-rose-400 bg-rose-500/20 text-rose-100';
            } else if (isMine && !isReveal) {
              btnStyle = 'border-[#C9A227] bg-[#C9A227]/20 text-white';
            }

            return (
              <button
                key={idx}
                type="button"
                disabled={submitting || Boolean(tr.myAnswer) || isReveal}
                onClick={() => void handleChoose(idx)}
                className={`rounded-xl border px-3.5 py-3 text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:cursor-default ${btnStyle}`}
              >
                <span>
                  <span className="font-mono text-[#E5C158] mr-1.5">
                    {String.fromCharCode(65 + idx)}.
                  </span>
                  {opt}
                </span>
                {isCorrect && <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />}
                {isWrongPick && <XCircle className="w-4 h-4 text-rose-300 shrink-0" />}
              </button>
            );
          })}
        </div>

        {tr.phase === 'reveal' && tr.myAnswer && (
          <p
            className={`text-xs font-semibold ${
              tr.myAnswer.correct ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {tr.myAnswer.correct
              ? `Benar! +${tr.myAnswer.pointsEarned} poin (termasuk bonus kecepatan).`
              : 'Jawaban kurang tepat untuk soal ini.'}
          </p>
        )}
      </div>

      {/* Live Standings */}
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
              {pl.triviaScore} pts
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};
