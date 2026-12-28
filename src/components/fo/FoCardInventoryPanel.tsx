import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  KeyRound,
  Loader2,
  Plus,
  Search,
  Trash2,
  TrendingDown,
  UserCheck,
  Users,
  Briefcase,
  Building2,
} from 'lucide-react';
import {
  createCardInventoryLog,
  deleteCardInventoryLog,
  getWitaDateString,
  type FoCardConfig,
  type FoCardDailyStat,
  type FoCardInventoryLog,
  type FoCardShift,
  type FoStateResponse,
} from '../../services/foClient';

interface FoCardInventoryPanelProps {
  actorName?: string;
  cardConfig?: FoCardConfig;
  cardLogs?: FoCardInventoryLog[];
  cardDailyStats?: FoCardDailyStat[];
  onStateUpdated: (next: FoStateResponse) => void;
}

const SHIFT_OPTIONS: Array<{ key: FoCardShift; label: string; timeHint: string }> = [
  { key: 'Morning', label: 'Pagi', timeHint: '07:00 – 15:00' },
  { key: 'Afternoon', label: 'Sore', timeHint: '15:00 – 23:00' },
  { key: 'Night', label: 'Malam', timeHint: '23:00 – 07:00' },
];

function getShiftLabel(shift: FoCardShift | ''): string {
  if (shift === 'Morning') return 'Pagi';
  if (shift === 'Afternoon') return 'Sore';
  if (shift === 'Night') return 'Malam';
  return 'Belum diisi';
}

function getDefaultShiftByWitaHour(): FoCardShift {
  try {
    const hourStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Makassar',
      hour: '2-digit',
      hour12: false,
    }).format(new Date());
    const h = Number(hourStr);
    if (h >= 7 && h < 15) return 'Morning';
    if (h >= 15 && h < 23) return 'Afternoon';
    return 'Night';
  } catch {
    return 'Morning';
  }
}

function formatWitaTime(iso: string): string {
  try {
    return `${new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso))} WITA`;
  } catch {
    return iso;
  }
}

function formatCurrentWitaPosting(): string {
  try {
    return `${new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date())} WITA`;
  } catch {
    return new Date().toLocaleString('id-ID');
  }
}

function buildFallback7Days(
  logs: FoCardInventoryLog[],
  baselineDefault: number
): FoCardDailyStat[] {
  const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const shiftRank: Record<FoCardShift, number> = { Morning: 1, Afternoon: 2, Night: 3 };
  const nowWita = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const out: FoCardDailyStat[] = [];

  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(
      Date.UTC(nowWita.getUTCFullYear(), nowWita.getUTCMonth(), nowWita.getUTCDate() - offset)
    );
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    const dateWita = `${y}-${m}-${day}`;
    const shortDay = dayNames[d.getUTCDay()];
    const label = `${shortDay}, ${d.getUTCDate()} ${monthNames[d.getUTCMonth()]}`;
    const dayLogs = logs
      .filter((l) => l.dateWita === dateWita)
      .sort((a, b) => {
        const diff = (shiftRank[b.shift] || 0) - (shiftRank[a.shift] || 0);
        if (diff !== 0) return diff;
        return (b.submittedAt || '').localeCompare(a.submittedAt || '');
      });
    const latest = dayLogs[0];
    if (latest) {
      out.push({
        dateWita,
        label,
        shortDay,
        shiftsRecorded: dayLogs.length,
        guestCount: latest.guestCount,
        foDeskCount: latest.foDeskCount,
        fomSpareCount: latest.fomSpareCount,
        totalCounted: latest.totalCounted,
        baselineTotal: latest.baselineTotal,
        lostCount: latest.lostCount,
        latestShift: latest.shift,
        latestActorName: latest.actorName,
        latestSubmittedAt: latest.submittedAt,
      });
    } else {
      out.push({
        dateWita,
        label,
        shortDay,
        shiftsRecorded: 0,
        guestCount: 0,
        foDeskCount: 0,
        fomSpareCount: 0,
        totalCounted: 0,
        baselineTotal: baselineDefault,
        lostCount: 0,
        latestShift: '',
      });
    }
  }
  return out;
}

export const FoCardInventoryPanel: React.FC<FoCardInventoryPanelProps> = ({
  actorName,
  cardConfig,
  cardLogs = [],
  cardDailyStats,
  onStateUpdated,
}) => {
  const displayActorName = (actorName || '').trim() || 'User Login';
  const baselineTotal = Math.max(0, Math.round(Number(cardConfig?.totalBaselineCards ?? 300)));

  const dailyStats = useMemo(
    () =>
      Array.isArray(cardDailyStats) && cardDailyStats.length === 7
        ? cardDailyStats
        : buildFallback7Days(cardLogs, baselineTotal),
    [baselineTotal, cardDailyStats, cardLogs]
  );

  // Entry form state
  const [dateWita, setDateWita] = useState<string>(() => getWitaDateString());
  const [shift, setShift] = useState<FoCardShift>(() => getDefaultShiftByWitaHour());
  const [guestInput, setGuestInput] = useState('');
  const [foDeskInput, setFoDeskInput] = useState('');
  const [fomSpareInput, setFomSpareInput] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [postingClock, setPostingClock] = useState<string>(() => formatCurrentWitaPosting());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setPostingClock(formatCurrentWitaPosting());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  // UI feedback
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Interactive chart selected day index
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(6);

  // History filters & inline delete confirmation
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyShiftFilter, setHistoryShiftFilter] = useState<'all' | FoCardShift>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Live preview of current form input
  const parsedGuest = Math.max(0, Math.round(Number(guestInput || 0) || 0));
  const parsedFo = Math.max(0, Math.round(Number(foDeskInput || 0) || 0));
  const parsedFom = Math.max(0, Math.round(Number(fomSpareInput || 0) || 0));
  const hasAnyCountInput =
    guestInput.trim() !== '' || foDeskInput.trim() !== '' || fomSpareInput.trim() !== '';
  const previewTotal = parsedGuest + parsedFo + parsedFom;
  const previewLost = baselineTotal - previewTotal;

  // Derived 7-day & latest metrics
  const latestLog = cardLogs[0] ?? null;
  const recordedDays = dailyStats.filter((d) => d.shiftsRecorded > 0);
  const latestStat =
    recordedDays.length > 0 ? recordedDays[recordedDays.length - 1] : null;
  const maxLostDay = useMemo(() => {
    return recordedDays.reduce<FoCardDailyStat | null>(
      (acc, cur) => (!acc || cur.lostCount > acc.lostCount ? cur : acc),
      null
    );
  }, [recordedDays]);
  const avgLost7Days = useMemo(() => {
    if (recordedDays.length === 0) return 0;
    const sum = recordedDays.reduce((acc, d) => acc + Math.max(0, d.lostCount), 0);
    return sum / recordedDays.length;
  }, [recordedDays]);
  const selectedDay = dailyStats[selectedDayIdx] ?? dailyStats[dailyStats.length - 1];

  // Chart scaling
  const chartMaxVal = useMemo(() => {
    const peak = Math.max(
      baselineTotal,
      ...dailyStats.map((d) => d.totalCounted),
      10
    );
    return Math.ceil((peak * 1.12) / 10) * 10;
  }, [baselineTotal, dailyStats]);

  const filteredLogs = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return cardLogs.filter((log) => {
      if (historyShiftFilter !== 'all' && log.shift !== historyShiftFilter) {
        return false;
      }
      if (!q) return true;
      return (
        log.dateWita.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q) ||
        (log.notes || '').toLowerCase().includes(q) ||
        getShiftLabel(log.shift).toLowerCase().includes(q)
      );
    });
  }, [cardLogs, historyQuery, historyShiftFilter]);

  const showSuccess = (msg: string) => {
    setError(null);
    setSuccessMsg(msg);
    window.setTimeout(() => {
      setSuccessMsg((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasAnyCountInput) {
      setError('Isi minimal satu kolom jumlah kartu sebelum menyimpan.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { state } = await createCardInventoryLog({
        dateWita,
        shift,
        guestCount: parsedGuest,
        foDeskCount: parsedFo,
        fomSpareCount: parsedFom,
        notes: notes.trim() || undefined,
      });
      onStateUpdated(state);
      setGuestInput('');
      setFoDeskInput('');
      setFomSpareInput('');
      setNotes('');
      const idx = (state.cardDailyStats ?? []).findIndex((d) => d.dateWita === dateWita);
      if (idx >= 0) setSelectedDayIdx(idx);
      showSuccess(
        `Inventaris kartu ${dateWita} (Shift ${getShiftLabel(shift)}) berhasil disimpan.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan inventaris kartu kamar.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteLog = async (id: string) => {
    setDeletingId(id);
    setError(null);
    try {
      const next = await deleteCardInventoryLog(id);
      onStateUpdated(next);
      setConfirmDeleteId(null);
      showSuccess('Catatan inventaris kartu dihapus.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menghapus catatan kartu.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const baselineLinePct = Math.min(100, (baselineTotal / chartMaxVal) * 100);
  const currentLost = latestLog?.lostCount ?? 0;

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-[#D4A853]">
            <KeyRound className="h-3.5 w-3.5" />
            <span>Front Office · Key Card Control</span>
          </div>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-white sm:text-2xl">
            Inventaris Kartu Kamar
          </h2>
          <p className="mt-0.5 text-sm text-slate-400">
            Serah terima jumlah kartu tiap pergantian shift & pantauan kehilangan harian 7 hari terakhir.
          </p>
        </div>
      </div>

      {/* Inline alerts */}
      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* KPI Summary Strip — Single-elevation, hairline grid, tabular numerals */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#254578]/80 bg-[#0E2242] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Baseline Kartu</span>
            <CreditCard className="h-3.5 w-3.5 text-[#D4A853]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-white sm:text-3xl">
            {baselineTotal}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Total stok standar hotel
          </div>
        </div>

        <div className="rounded-2xl border border-[#254578]/80 bg-[#0E2242] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Tercatat Terakhir</span>
            <CheckCircle2 className="h-3.5 w-3.5 text-sky-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-white sm:text-3xl">
            {latestLog ? latestLog.totalCounted : '—'}
          </div>
          <div className="mt-1 truncate text-xs text-slate-400 tabular-nums">
            {latestLog
              ? `Tamu ${latestLog.guestCount} · FO ${latestLog.foDeskCount} · FOM ${latestLog.fomSpareCount}`
              : 'Belum ada input shift'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#254578]/80 bg-[#0E2242] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Status Selisih</span>
            <TrendingDown
              className={`h-3.5 w-3.5 ${
                !latestLog
                  ? 'text-slate-500'
                  : currentLost > 0
                  ? 'text-rose-400'
                  : currentLost < 0
                  ? 'text-amber-400'
                  : 'text-emerald-400'
              }`}
            />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums sm:text-3xl ${
              !latestLog
                ? 'text-slate-500'
                : currentLost > 0
                ? 'text-rose-400'
                : currentLost < 0
                ? 'text-amber-300'
                : 'text-emerald-400'
            }`}
          >
            {!latestLog
              ? '—'
              : currentLost > 0
              ? `−${currentLost}`
              : currentLost < 0
              ? `+${Math.abs(currentLost)}`
              : '0'}
          </div>
          <div
            className={`mt-1 text-xs font-medium ${
              !latestLog
                ? 'text-slate-500'
                : currentLost > 0
                ? 'text-rose-300'
                : currentLost < 0
                ? 'text-amber-200'
                : 'text-emerald-300'
            }`}
          >
            {!latestLog
              ? 'Menunggu serah terima'
              : currentLost > 0
              ? `${currentLost} kartu hilang / selisih`
              : currentLost < 0
              ? `Lebih ${Math.abs(currentLost)} dari baseline`
              : 'Lengkap sesuai baseline'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#254578]/80 bg-[#0E2242] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Rata-rata Hilang 7H</span>
            <Calendar className="h-3.5 w-3.5 text-[#D4A853]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-white sm:text-3xl">
            {recordedDays.length > 0 ? avgLost7Days.toFixed(1) : '—'}
          </div>
          <div className="mt-1 truncate text-xs text-slate-400 tabular-nums">
            {maxLostDay && maxLostDay.lostCount > 0
              ? `Tertinggi: ${maxLostDay.lostCount} (${maxLostDay.shortDay})`
              : `${recordedDays.length}/7 hari terisi`}
          </div>
        </div>
      </div>

      {/* Main Split: 7-Day Visual Chart + Shift Input Form */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* 7-Day Statistics & Stacked Chart */}
        <section className="rounded-2xl border border-[#254578]/80 bg-[#0E2242] p-4 sm:p-5 xl:col-span-7">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Statistik Harian 7 Hari Terakhir
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Posisi terakhir per hari (Malam → Sore → Pagi) dibanding baseline{' '}
                <span className="font-mono text-slate-200 tabular-nums">{baselineTotal}</span> kartu.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#D4A853]" />
                Tamu
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" />
                FO Desk
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-teal-400" />
                FOM Spare
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-3 border-t border-dashed border-rose-400" />
                Hilang
              </span>
            </div>
          </div>

          {/* Custom Responsive Stacked Bar Chart */}
          <div className="relative mt-6">
            <div className="relative h-56 w-full pb-1 pt-4">
              {/* Horizontal subtle guide lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
                <div
                  key={ratio}
                  className="pointer-events-none absolute inset-x-0 flex items-center"
                  style={{ bottom: `${ratio * 100}%` }}
                >
                  <div className="w-full border-t border-[#1E3A63]/70" />
                </div>
              ))}

              {/* Baseline dashed reference line */}
              {baselineTotal > 0 && (
                <div
                  className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-[#E7C675]/80"
                  style={{ bottom: `${baselineLinePct}%` }}
                >
                  <span className="absolute -top-5 right-0 font-mono text-[10px] font-medium tabular-nums text-[#E7C675]">
                    Baseline {baselineTotal}
                  </span>
                </div>
              )}

              {/* 7 Daily Bars */}
              <div className="relative z-20 grid h-full grid-cols-7 items-end gap-2 sm:gap-3.5">
                {dailyStats.map((day, idx) => {
                  const hasData = day.shiftsRecorded > 0;
                  const isSelected = idx === selectedDayIdx;
                  const guestPct = hasData ? (day.guestCount / chartMaxVal) * 100 : 0;
                  const foPct = hasData ? (day.foDeskCount / chartMaxVal) * 100 : 0;
                  const fomPct = hasData ? (day.fomSpareCount / chartMaxVal) * 100 : 0;
                  const lostGapPct =
                    hasData && day.lostCount > 0
                      ? Math.max(0, (day.lostCount / chartMaxVal) * 100)
                      : 0;

                  return (
                    <button
                      key={day.dateWita}
                      type="button"
                      onClick={() => setSelectedDayIdx(idx)}
                      className="group flex h-full flex-col items-center justify-end focus:outline-none"
                      aria-label={`Detail ${day.label}`}
                    >
                      {/* Top value readout */}
                      <span
                        className={`mb-1.5 font-mono text-[10px] font-medium tabular-nums transition ${
                          !hasData
                            ? 'text-slate-600'
                            : day.lostCount > 0
                            ? 'text-rose-300'
                            : 'text-emerald-300'
                        }`}
                      >
                        {!hasData
                          ? '—'
                          : day.lostCount > 0
                          ? `−${day.lostCount}`
                          : day.lostCount < 0
                          ? `+${Math.abs(day.lostCount)}`
                          : 'OK'}
                      </span>

                      {/* Bar track */}
                      <div
                        className={`relative flex h-full w-full max-w-[44px] flex-col justify-end overflow-hidden rounded-t-lg transition ${
                          isSelected
                            ? 'bg-[#1A3560]/90 ring-1 ring-[#D4A853]/70'
                            : 'bg-[#132B52]/55 group-hover:bg-[#1A3560]/70'
                        }`}
                      >
                        {hasData ? (
                          <>
                            {lostGapPct > 0 && (
                              <div
                                className="w-full border-x border-t border-dashed border-rose-400/75 bg-rose-500/15"
                                style={{ height: `${lostGapPct}%` }}
                              />
                            )}
                            {fomPct > 0 && (
                              <div
                                className="w-full bg-teal-400 transition-all duration-300"
                                style={{ height: `${fomPct}%` }}
                              />
                            )}
                            {foPct > 0 && (
                              <div
                                className="w-full bg-sky-400 transition-all duration-300"
                                style={{ height: `${foPct}%` }}
                              />
                            )}
                            {guestPct > 0 && (
                              <div
                                className="w-full bg-[#D4A853] transition-all duration-300"
                                style={{ height: `${guestPct}%` }}
                              />
                            )}
                          </>
                        ) : (
                          <div className="h-1 w-full bg-[#254578]/60" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Day axis labels */}
            <div className="mt-2 grid grid-cols-7 gap-2 sm:gap-3.5">
              {dailyStats.map((day, idx) => {
                const isSelected = idx === selectedDayIdx;
                const dayNum = day.dateWita.slice(8, 10);
                return (
                  <button
                    key={day.dateWita}
                    type="button"
                    onClick={() => setSelectedDayIdx(idx)}
                    className={`rounded-lg py-1 text-center transition ${
                      isSelected
                        ? 'bg-[#1A3560] text-[#E7C675]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="text-[11px] font-medium leading-tight">{day.shortDay}</div>
                    <div className="font-mono text-[10px] tabular-nums opacity-75">{dayNum}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Detail Readout */}
          {selectedDay && (
            <div className="mt-5 rounded-xl border border-[#254578]/70 bg-[#081428]/70 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A63]/70 pb-2.5">
                <div className="text-sm font-medium text-white">
                  {selectedDay.label}
                  <span className="ml-2 text-xs font-normal text-slate-400">
                    {selectedDay.shiftsRecorded > 0
                      ? `· ${selectedDay.shiftsRecorded} shift tercatat · terakhir ${getShiftLabel(selectedDay.latestShift)}`
                      : '· Belum ada laporan shift'}
                  </span>
                </div>
                {selectedDay.shiftsRecorded > 0 && (
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      selectedDay.lostCount > 0
                        ? 'text-rose-400'
                        : selectedDay.lostCount < 0
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                    }`}
                  >
                    {selectedDay.lostCount > 0
                      ? `Hilang ${selectedDay.lostCount} kartu`
                      : selectedDay.lostCount < 0
                      ? `Lebih ${Math.abs(selectedDay.lostCount)} kartu`
                      : 'Selisih 0 (Lengkap)'}
                  </span>
                )}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <div className="text-[11px] text-slate-400">Dibawa Tamu</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#E7C675]">
                    {selectedDay.shiftsRecorded > 0 ? selectedDay.guestCount : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Di FO Desk</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-sky-300">
                    {selectedDay.shiftsRecorded > 0 ? selectedDay.foDeskCount : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Spare FOM</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-teal-300">
                    {selectedDay.shiftsRecorded > 0 ? selectedDay.fomSpareCount : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Total / Baseline</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-white">
                    {selectedDay.shiftsRecorded > 0
                      ? `${selectedDay.totalCounted} / ${selectedDay.baselineTotal}`
                      : `— / ${selectedDay.baselineTotal}`}
                  </div>
                </div>
              </div>

              {selectedDay.shiftsRecorded > 0 &&
                (selectedDay.latestActorName || selectedDay.latestSubmittedAt) && (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#1E3A63]/70 pt-2.5 text-[11px] text-slate-300">
                    {selectedDay.latestActorName && (
                      <span className="inline-flex items-center gap-1.5">
                        <UserCheck className="h-3.5 w-3.5 text-[#E7C675]" />
                        <span>
                          Diposting oleh{' '}
                          <strong className="font-semibold text-white">
                            {selectedDay.latestActorName}
                          </strong>
                        </span>
                      </span>
                    )}
                    {selectedDay.latestSubmittedAt && (
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-400">
                        <Clock className="h-3.5 w-3.5 text-sky-400" />
                        <span>{formatWitaTime(selectedDay.latestSubmittedAt)}</span>
                      </span>
                    )}
                  </div>
                )}
            </div>
          )}

          {/* Compact 7-day table */}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[460px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#254578]/70 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3 font-medium">Hari</th>
                  <th className="px-2 py-2 text-right font-medium">Tamu</th>
                  <th className="px-2 py-2 text-right font-medium">FO</th>
                  <th className="px-2 py-2 text-right font-medium">FOM</th>
                  <th className="px-2 py-2 text-right font-medium">Total</th>
                  <th className="py-2 pl-2 text-right font-medium">Selisih</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63]/50 font-mono tabular-nums">
                {dailyStats.map((d, idx) => {
                  const active = idx === selectedDayIdx;
                  return (
                    <tr
                      key={d.dateWita}
                      onClick={() => setSelectedDayIdx(idx)}
                      className={`cursor-pointer transition ${
                        active ? 'bg-[#1A3560]/60' : 'hover:bg-[#132B52]/60'
                      }`}
                    >
                      <td className="py-2 pr-3 font-sans text-slate-200">
                        {d.label}
                        {d.shiftsRecorded > 0 && (
                          <span className="ml-1.5 text-[10px] text-slate-500">
                            {getShiftLabel(d.latestShift)}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right text-slate-300">
                        {d.shiftsRecorded > 0 ? d.guestCount : '—'}
                      </td>
                      <td className="px-2 py-2 text-right text-slate-300">
                        {d.shiftsRecorded > 0 ? d.foDeskCount : '—'}
                      </td>
                      <td className="px-2 py-2 text-right text-slate-300">
                        {d.shiftsRecorded > 0 ? d.fomSpareCount : '—'}
                      </td>
                      <td className="px-2 py-2 text-right font-medium text-white">
                        {d.shiftsRecorded > 0 ? d.totalCounted : '—'}
                      </td>
                      <td
                        className={`py-2 pl-2 text-right font-semibold ${
                          d.shiftsRecorded === 0
                            ? 'text-slate-600'
                            : d.lostCount > 0
                            ? 'text-rose-400'
                            : d.lostCount < 0
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                        }`}
                      >
                        {d.shiftsRecorded === 0
                          ? '—'
                          : d.lostCount > 0
                          ? `Hilang ${d.lostCount}`
                          : d.lostCount < 0
                          ? `+${Math.abs(d.lostCount)}`
                          : 'Pas'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Shift Handover Entry Form */}
        <section className="rounded-2xl border border-[#254578]/80 bg-[#0E2242] p-4 sm:p-5 xl:col-span-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-white">
              Input Serah Terima Shift
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Catat distribusi fisik kartu kamar setiap pergantian shift.
            </p>
          </div>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#254578]/80 bg-[#081428]/80 px-3.5 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-200">
              <UserCheck className="h-3.5 w-3.5 shrink-0 text-[#E7C675]" />
              <span className="text-slate-400">Petugas:</span>
              <strong className="font-semibold text-white">{displayActorName}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-slate-300">
              <Clock className="h-3.5 w-3.5 shrink-0 text-sky-400" />
              <span>{postingClock}</span>
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Tanggal (WITA)
                </label>
                <input
                  type="date"
                  value={dateWita}
                  onChange={(e) => setDateWita(e.target.value)}
                  required
                  className="mt-1.5 w-full rounded-xl border border-[#254578] bg-[#081428] px-3 py-2.5 text-sm text-white outline-none focus:border-[#D4A853]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Shift
                </label>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {SHIFT_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setShift(opt.key)}
                      title={opt.timeHint}
                      className={`rounded-xl border px-2 py-2.5 text-xs font-medium transition ${
                        shift === opt.key
                          ? 'border-[#D4A853] bg-[#D4A853]/15 text-[#E7C675]'
                          : 'border-[#254578] bg-[#081428] text-slate-300 hover:border-[#3A639E]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="flex items-center justify-between text-xs font-medium text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-[#D4A853]" />
                    Dibawa Tamu (In-House)
                  </span>
                  <span className="text-[11px] font-normal text-slate-500">kartu</span>
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  inputMode="numeric"
                  value={guestInput}
                  onChange={(e) => setGuestInput(e.target.value)}
                  placeholder="Contoh: 142"
                  className="mt-1.5 w-full rounded-xl border border-[#254578] bg-[#081428] px-3.5 py-2.5 font-mono text-base tabular-nums text-white outline-none focus:border-[#D4A853]"
                />
              </div>

              <div>
                <label className="flex items-center justify-between text-xs font-medium text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-sky-400" />
                    Di FO Desk (Ready / Rak)
                  </span>
                  <span className="text-[11px] font-normal text-slate-500">kartu</span>
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  inputMode="numeric"
                  value={foDeskInput}
                  onChange={(e) => setFoDeskInput(e.target.value)}
                  placeholder="Contoh: 118"
                  className="mt-1.5 w-full rounded-xl border border-[#254578] bg-[#081428] px-3.5 py-2.5 font-mono text-base tabular-nums text-white outline-none focus:border-sky-400"
                />
              </div>

              <div>
                <label className="flex items-center justify-between text-xs font-medium text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Briefcase className="h-3.5 w-3.5 text-teal-400" />
                    Spare di FOM
                  </span>
                  <span className="text-[11px] font-normal text-slate-500">kartu</span>
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  inputMode="numeric"
                  value={fomSpareInput}
                  onChange={(e) => setFomSpareInput(e.target.value)}
                  placeholder="Contoh: 35"
                  className="mt-1.5 w-full rounded-xl border border-[#254578] bg-[#081428] px-3.5 py-2.5 font-mono text-base tabular-nums text-white outline-none focus:border-teal-400"
                />
              </div>
            </div>

            {/* Live Calculation Preview */}
            <div className="rounded-xl border border-[#254578]/70 bg-[#081428]/80 px-4 py-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Total Terhitung</span>
                <span className="font-mono text-base font-semibold tabular-nums text-white">
                  {hasAnyCountInput ? previewTotal : 0} / {baselineTotal}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between border-t border-[#1E3A63]/70 pt-2 text-xs">
                <span className="text-slate-400">Estimasi Selisih</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    !hasAnyCountInput
                      ? 'text-slate-500'
                      : previewLost > 0
                      ? 'text-rose-400'
                      : previewLost < 0
                      ? 'text-amber-300'
                      : 'text-emerald-400'
                  }`}
                >
                  {!hasAnyCountInput
                    ? '—'
                    : previewLost > 0
                    ? `Hilang ${previewLost} kartu`
                    : previewLost < 0
                    ? `Lebih ${Math.abs(previewLost)} kartu`
                    : 'Pas (0 hilang)'}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Catatan Serah Terima (Opsional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={400}
                placeholder="Mis. 2 kartu kamar 304 terbawa tamu check-out..."
                className="mt-1.5 w-full resize-none rounded-xl border border-[#254578] bg-[#081428] px-3.5 py-2 text-sm text-white outline-none focus:border-[#D4A853]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4A853] px-4 py-3 text-sm font-semibold text-[#081428] transition hover:bg-[#E7C675] disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>Simpan Inventaris Shift</span>
            </button>
          </form>
        </section>
      </div>

      {/* History Log Table */}
      <section className="rounded-2xl border border-[#254578]/80 bg-[#0E2242] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Riwayat Input Shift
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {cardLogs.length} catatan tersimpan
              {latestStat ? ` · update terakhir ${latestStat.label}` : ''}.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select
              value={historyShiftFilter}
              onChange={(e) => setHistoryShiftFilter(e.target.value as 'all' | FoCardShift)}
              className="rounded-xl border border-[#254578] bg-[#081428] px-3 py-2 text-xs text-slate-200 outline-none focus:border-[#D4A853]"
            >
              <option value="all">Semua Shift</option>
              <option value="Morning">Pagi</option>
              <option value="Afternoon">Sore</option>
              <option value="Night">Malam</option>
            </select>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder="Cari tanggal / staf / catatan..."
                className="w-full rounded-xl border border-[#254578] bg-[#081428] py-2 pl-8 pr-3 text-xs text-white outline-none focus:border-[#D4A853] sm:w-56"
              />
            </div>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-[#254578] bg-[#081428]/50 px-4 py-10 text-center">
            <KeyRound className="mx-auto h-7 w-7 text-slate-600" />
            <p className="mt-2 text-sm font-medium text-slate-300">
              Belum ada data inventaris kartu kamar
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Gunakan form Input Serah Terima Shift di atas untuk mulai mencatat jumlah kartu.
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#254578]/70 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Tanggal · Shift</th>
                  <th className="px-2 py-2.5 text-right font-medium">Tamu</th>
                  <th className="px-2 py-2.5 text-right font-medium">FO Desk</th>
                  <th className="px-2 py-2.5 text-right font-medium">Spare FOM</th>
                  <th className="px-2 py-2.5 text-right font-medium">Total</th>
                  <th className="px-2 py-2.5 text-right font-medium">Selisih</th>
                  <th className="px-3 py-2.5 font-medium">Petugas & Catatan</th>
                  <th className="py-2.5 pl-2 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63]/50">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#132B52]/50">
                    <td className="whitespace-nowrap py-3 pr-3">
                      <div className="font-mono font-medium text-white tabular-nums">
                        {log.dateWita}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Shift {getShiftLabel(log.shift)} · {formatWitaTime(log.submittedAt)}
                      </div>
                    </td>
                    <td className="px-2 py-3 text-right font-mono tabular-nums text-[#E7C675]">
                      {log.guestCount}
                    </td>
                    <td className="px-2 py-3 text-right font-mono tabular-nums text-sky-300">
                      {log.foDeskCount}
                    </td>
                    <td className="px-2 py-3 text-right font-mono tabular-nums text-teal-300">
                      {log.fomSpareCount}
                    </td>
                    <td className="px-2 py-3 text-right font-mono font-medium tabular-nums text-white">
                      {log.totalCounted}
                      <span className="text-slate-500">/{log.baselineTotal}</span>
                    </td>
                    <td
                      className={`whitespace-nowrap px-2 py-3 text-right font-mono font-semibold tabular-nums ${
                        log.lostCount > 0
                          ? 'text-rose-400'
                          : log.lostCount < 0
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                      }`}
                    >
                      {log.lostCount > 0
                        ? `Hilang ${log.lostCount}`
                        : log.lostCount < 0
                        ? `Lebih ${Math.abs(log.lostCount)}`
                        : 'Pas'}
                    </td>
                    <td className="max-w-[220px] px-3 py-3">
                      <div className="truncate font-medium text-slate-200">
                        {log.actorName}
                      </div>
                      {log.notes && (
                        <div className="truncate text-[11px] text-slate-400" title={log.notes}>
                          {log.notes}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap py-3 pl-2 text-right">
                      {confirmDeleteId === log.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === log.id}
                            onClick={() => handleDeleteLog(log.id)}
                            className="rounded-lg bg-rose-500/20 px-2 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/30 disabled:opacity-50"
                          >
                            {deletingId === log.id ? '...' : 'Hapus'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg bg-[#1A3560] px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(log.id)}
                          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-400"
                          title="Hapus catatan"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
