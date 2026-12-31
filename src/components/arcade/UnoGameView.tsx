import React, { useState } from 'react';
import {
  BookOpen,
  Layers,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Trophy,
  X,
} from 'lucide-react';
import {
  sendUnoActionApi,
  type ArcadeRoomDto,
  type UnoCardDto,
  type UnoColor,
} from '../../services/arcadeClient';
import { playArcadeSound } from './arcadeSound';

interface UnoGameViewProps {
  room: ArcadeRoomDto;
  myUserId: string;
  muted: boolean;
  onRoomUpdate: (room: ArcadeRoomDto) => void;
  onError: (msg: string) => void;
}

const COLOR_STYLES: Record<UnoColor, string> = {
  red: 'bg-rose-600 border-rose-300 text-white',
  yellow: 'bg-amber-400 border-amber-200 text-slate-950',
  green: 'bg-emerald-600 border-emerald-300 text-white',
  blue: 'bg-sky-600 border-sky-300 text-white',
  wild: 'bg-gradient-to-br from-rose-500 via-amber-400 to-sky-500 border-white text-white',
};

const COLOR_DOT: Record<Exclude<UnoColor, 'wild'>, string> = {
  red: 'bg-rose-500',
  yellow: 'bg-amber-400',
  green: 'bg-emerald-500',
  blue: 'bg-sky-500',
};

const COLOR_LABEL: Record<Exclude<UnoColor, 'wild'>, string> = {
  red: 'Merah',
  yellow: 'Kuning',
  green: 'Hijau',
  blue: 'Biru',
};

function cardFaceText(value: string): string {
  switch (value) {
    case 'skip':
      return 'SKIP';
    case 'reverse':
      return 'REV';
    case 'draw2':
      return '+2';
    case 'wild':
      return 'WILD';
    case 'wild4':
      return '+4';
    default:
      return value;
  }
}

function beginnerTooltip(card: UnoCardDto): string {
  switch (card.value) {
    case 'skip':
      return 'Melompati giliran pemain berikutnya.';
    case 'reverse':
      return 'Membalik arah giliran permainan (atau lanjut lagi jika hanya 2 pemain).';
    case 'draw2':
      return 'Memaksa pemain berikutnya ambil 2 kartu (bisa ditumpuk +2/+4).';
    case 'wild':
      return 'Boleh dimainkan kapan saja dan Anda bebas memilih warna baru.';
    case 'wild4':
      return 'Ubah warna sekaligus memaksa pemain berikutnya ambil 4 kartu.';
    default:
      return 'Cocokkan warna atau angka dengan kartu paling atas di meja.';
  }
}

export const UnoGameView: React.FC<UnoGameViewProps> = ({
  room,
  myUserId,
  muted,
  onRoomUpdate,
  onError,
}) => {
  const uno = room.uno;
  const [rulebookOpen, setRulebookOpen] = useState(false);
  const [pendingWildCard, setPendingWildCard] = useState<string | null>(null);
  const [hoveredTip, setHoveredTip] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!uno) return null;

  const isMyTurn = uno.currentTurnUserId === myUserId && room.status === 'playing';
  const validSet = new Set(uno.validCardIds);
  const turnPlayer = room.players.find((p) => p.userId === uno.currentTurnUserId);
  const winnerPlayer = uno.winnerUserId
    ? room.players.find((p) => p.userId === uno.winnerUserId)
    : undefined;

  const runAction = async (action: {
    type: 'play' | 'draw' | 'pass' | 'call_uno';
    cardId?: string;
    chosenColor?: string;
  }) => {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await sendUnoActionApi(room.code, action);
      playArcadeSound(action.type === 'play' ? 'click' : 'turn', muted);
      onRoomUpdate(updated);
    } catch (err) {
      playArcadeSound('error', muted);
      onError(err instanceof Error ? err.message : 'Langkah UNO ditolak.');
    } finally {
      setBusy(false);
    }
  };

  const handleCardClick = (card: UnoCardDto) => {
    if (!isMyTurn || !validSet.has(card.id)) {
      setHoveredTip(beginnerTooltip(card));
      return;
    }
    if (card.color === 'wild') {
      setPendingWildCard(card.id);
      return;
    }
    void runAction({ type: 'play', cardId: card.id });
  };

  return (
    <div className="space-y-4">
      {/* Top Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1E3A63] bg-[#091830] px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs text-slate-200">
          {uno.direction === 1 ? (
            <RotateCw className="w-4 h-4 text-[#E5C158]" />
          ) : (
            <RotateCcw className="w-4 h-4 text-[#E5C158]" />
          )}
          <span>
            Giliran:{' '}
            <strong className={isMyTurn ? 'text-emerald-300' : 'text-white'}>
              {isMyTurn ? 'Anda!' : turnPlayer?.name || '-'}
            </strong>
          </span>
          {uno.pendingDrawCount > 0 && (
            <span className="rounded-lg bg-rose-500/20 border border-rose-400/40 px-2 py-0.5 text-[11px] font-bold text-rose-200">
              Tumpukan +{uno.pendingDrawCount}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setRulebookOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C4E80] bg-[#0E2242] hover:bg-[#16315B] px-2.5 py-1 text-[11px] font-semibold text-slate-200 cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5 text-[#E5C158]" />
          Rulebook Singkat
        </button>
      </div>

      {/* Opponents */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {room.players.map((pl) => {
          const active = pl.userId === uno.currentTurnUserId && room.status === 'playing';
          const calledUno = uno.unoCalledBy.includes(pl.userId);
          return (
            <div
              key={pl.userId}
              className={`rounded-xl border px-3 py-2 ${
                active
                  ? 'border-[#C9A227] bg-[#C9A227]/15'
                  : 'border-[#1E3A63] bg-[#091830]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <p className="text-xs font-bold text-white truncate">
                  {pl.name}
                  {pl.userId === myUserId ? ' (Anda)' : ''}
                </p>
                {calledUno && (
                  <span className="rounded bg-rose-500 px-1.5 py-0.5 text-[9px] font-black text-white">
                    UNO!
                  </span>
                )}
              </div>
              <p className="text-[10px] text-slate-400 truncate">{pl.department}</p>
              <p className="text-[11px] font-semibold text-[#E5C158] mt-1 inline-flex items-center gap-1">
                <Layers className="w-3 h-3" />
                {pl.cardCount} kartu
              </p>
            </div>
          );
        })}
      </div>

      {/* Center Table */}
      <div className="rounded-2xl border border-[#1E3A63] bg-[#0B1D39] p-5 flex flex-col items-center gap-3">
        <div className="flex items-center gap-5">
          {/* Draw Deck */}
          <button
            type="button"
            disabled={!isMyTurn || busy || (uno.hasDrawnThisTurn && uno.pendingDrawCount === 0)}
            onClick={() => void runAction({ type: 'draw' })}
            className="w-20 h-28 sm:w-24 sm:h-32 rounded-2xl border-2 border-[#C9A227] bg-[#091830] hover:bg-[#132C52] disabled:opacity-50 flex flex-col items-center justify-center gap-1 shadow-lg cursor-pointer"
          >
            <span className="font-display text-sm font-black text-[#E5C158]">
              {uno.pendingDrawCount > 0 ? `+${uno.pendingDrawCount}` : 'AMBIL'}
            </span>
            <span className="text-[10px] text-slate-400">{uno.deckCount} sisa</span>
          </button>

          {/* Discard Top Card */}
          <div className="flex flex-col items-center gap-1.5">
            <div
              className={`w-20 h-28 sm:w-24 sm:h-32 rounded-2xl border-2 flex flex-col items-center justify-center shadow-xl font-black ${COLOR_STYLES[uno.topCard.color]}`}
            >
              <span className="text-2xl sm:text-3xl tracking-tight drop-shadow">
                {cardFaceText(uno.topCard.value)}
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
              <span className={`w-2.5 h-2.5 rounded-full ${COLOR_DOT[uno.activeColor]}`} />
              Warna aktif: {COLOR_LABEL[uno.activeColor]}
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-300 text-center">{uno.lastActionText}</p>

        {/* Action controls during my turn */}
        {room.status === 'playing' && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {isMyTurn && uno.hasDrawnThisTurn && uno.pendingDrawCount === 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ type: 'pass' })}
                className="rounded-xl border border-slate-400/40 bg-slate-700/40 hover:bg-slate-600/50 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                Lewat Giliran
              </button>
            )}
            {uno.myHand.length <= 2 && !uno.unoCalledBy.includes(myUserId) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ type: 'call_uno' })}
                className="rounded-xl bg-rose-600 hover:bg-rose-500 px-3.5 py-1.5 text-xs font-black text-white shadow cursor-pointer"
              >
                Teriak UNO!
              </button>
            )}
          </div>
        )}

        {/* Finished State */}
        {room.status === 'finished' && (
          <div className="w-full max-w-md rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-4 text-center space-y-2">
            <Trophy className="w-8 h-8 text-[#E5C158] mx-auto" />
            <p className="text-sm font-bold text-white">
              Pemenang: {winnerPlayer?.name || '-'} ({winnerPlayer?.department || '-'})
            </p>
            {room.invalidForLeaderboard && (
              <p className="text-[11px] text-amber-200 inline-flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                {room.invalidReason || 'Match tidak masuk papan skor.'}
              </p>
            )}
            {!room.invalidForLeaderboard && room.antiFarmBlocked && (
              <p className="text-[11px] text-amber-200">
                {room.invalidReason}
              </p>
            )}
            <div className="space-y-1 pt-1">
              {uno.placements.map((pid, idx) => {
                const pl = room.players.find((p) => p.userId === pid);
                return (
                  <div
                    key={pid}
                    className="flex items-center justify-between text-xs bg-[#091830] rounded-lg px-3 py-1.5"
                  >
                    <span className="text-slate-100">
                      #{idx + 1} {pl?.name || pid}
                    </span>
                    <span className="font-bold text-[#E5C158]">
                      +{pl?.awardedPoints ?? 0} poin
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Beginner 1-sentence Tooltip */}
      {hoveredTip && (
        <div className="rounded-lg border border-sky-400/35 bg-sky-500/10 px-3 py-1.5 text-[11px] text-sky-100">
          Info kartu: {hoveredTip}
        </div>
      )}

      {/* My Hand */}
      {room.status === 'playing' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-300">
            <span>
              Kartu Anda ({uno.myHand.length}) —{' '}
              <span className="text-emerald-300 font-semibold">
                {isMyTurn
                  ? `${validSet.size} kartu valid ditandai cahaya hijau`
                  : 'Menunggu giliran pemain lain'}
              </span>
            </span>
          </div>
          <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
            {uno.myHand.map((card) => {
              const playable = isMyTurn && validSet.has(card.id);
              return (
                <button
                  key={card.id}
                  type="button"
                  title={beginnerTooltip(card)}
                  onMouseEnter={() => setHoveredTip(beginnerTooltip(card))}
                  onFocus={() => setHoveredTip(beginnerTooltip(card))}
                  onClick={() => handleCardClick(card)}
                  className={`relative w-14 h-20 sm:w-16 sm:h-24 rounded-xl border-2 font-black text-base sm:text-lg flex items-center justify-center transition-transform cursor-pointer ${
                    COLOR_STYLES[card.color]
                  } ${
                    playable
                      ? 'ring-2 ring-emerald-300 ring-offset-2 ring-offset-[#0E2242] -translate-y-1.5 shadow-lg hover:-translate-y-2.5'
                      : 'opacity-55 hover:opacity-80'
                  }`}
                >
                  {cardFaceText(card.value)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Wild Color Picker Modal */}
      {pendingWildCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-xs rounded-2xl border border-[#2C4E80] bg-[#0E2242] p-5 space-y-3 text-center">
            <h3 className="text-sm font-bold text-white">Pilih Warna Baru</h3>
            <div className="grid grid-cols-2 gap-2.5">
              {(['red', 'yellow', 'green', 'blue'] as const).map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => {
                    const cid = pendingWildCard;
                    setPendingWildCard(null);
                    void runAction({ type: 'play', cardId: cid, chosenColor: col });
                  }}
                  className={`rounded-xl py-3 text-xs font-bold border-2 cursor-pointer ${COLOR_STYLES[col]}`}
                >
                  {COLOR_LABEL[col]}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingWildCard(null)}
              className="w-full rounded-xl border border-slate-500/40 py-2 text-xs text-slate-300 cursor-pointer"
            >
              Batal
            </button>
          </div>
        </div>
      )}

      {/* Brief Rulebook Modal */}
      {rulebookOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#2C4E80] bg-[#0E2242] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Rulebook Singkat UNO</h3>
              <button
                type="button"
                onClick={() => setRulebookOpen(false)}
                className="p-1 text-slate-300 hover:bg-white/10 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="text-xs text-slate-200 space-y-2 list-disc pl-4">
              <li>Habiskan semua kartu di tangan Anda paling cepat untuk menang.</li>
              <li>Mainkan kartu yang warnanya atau angkanya sama dengan kartu atas meja. Kartu yang valid otomatis menyala hijau.</li>
              <li><strong>Skip</strong>: lewati pemain berikutnya. <strong>Rev</strong>: balik arah giliran. <strong>+2 / +4</strong>: paksa lawan ambil kartu (bisa ditumpuk).</li>
              <li><strong>Wild</strong>: ganti warna aktif bebas.</li>
              <li>Jika tersisa <strong>2 kartu</strong> sebelum membuang 1 kartu, tekan tombol <strong>Teriak UNO!</strong> agar tidak kena penalti +1 kartu.</li>
              <li>Jika tidak punya kartu valid, klik tumpukan <strong>AMBIL</strong>. Jika kartu yang baru diambil valid, Anda boleh memainkannya atau klik Lewat.</li>
            </ul>
            <button
              type="button"
              onClick={() => setRulebookOpen(false)}
              className="w-full rounded-xl bg-[#C9A227] py-2 text-xs font-bold text-[#0B1D39] cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
