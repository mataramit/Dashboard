import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';

export type MarkedDatesInput =
  | Record<string, number>
  | Set<string>
  | string[];

interface ReportDatePickerProps {
  value: string;
  onChange: (nextDate: string) => void;
  /** Dates that contain data (array, Set, or Record<YYYY-MM-DD, count>). */
  dataDates?: MarkedDatesInput;
  /** Optional ARIA label / modal header. */
  ariaLabel?: string;
  /** Short placeholder when value is empty. */
  placeholder?: string;
  min?: string;
  max?: string;
  clearable?: boolean;
  /** Custom classes for the trigger button. */
  className?: string;
  /** Compact mode for tight inline filter bars. */
  compact?: boolean;
  /** Optional disabled flag. */
  disabled?: boolean;
  /** Optional data-testid / id. */
  id?: string;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const WEEKDAYS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function getTodayWita(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Makassar',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function normalizeDateMap(input?: MarkedDatesInput): Map<string, number> {
  const map = new Map<string, number>();
  if (!input) return map;
  if (input instanceof Set) {
    for (const d of input) {
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) map.set(d, 1);
    }
    return map;
  }
  if (Array.isArray(input)) {
    for (const d of input) {
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
        map.set(d, (map.get(d) ?? 0) + 1);
      }
    }
    return map;
  }
  for (const [d, count] of Object.entries(input)) {
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && count > 0) {
      map.set(d, count);
    }
  }
  return map;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDisplayDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const shortMonths = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ];
  return `${d} ${shortMonths[(m - 1) % 12]} ${y}`;
}

export function ReportDatePicker({
  value,
  onChange,
  dataDates,
  ariaLabel = 'Pilih Tanggal',
  placeholder = 'Pilih tanggal',
  min,
  max,
  clearable = false,
  className = '',
  compact = false,
  disabled = false,
  id,
}: ReportDatePickerProps) {
  const [open, setOpen] = useState(false);
  const todayStr = useMemo(() => getTodayWita(), []);
  const dateMap = useMemo(() => normalizeDateMap(dataDates), [dataDates]);

  const initialYm = useMemo(() => {
    const ref = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : todayStr;
    const [y, m] = ref.split('-').map(Number);
    return { year: y, month: m - 1 }; // 0-indexed month
  }, [value, todayStr]);

  const [viewYear, setViewYear] = useState(initialYm.year);
  const [viewMonth, setViewMonth] = useState(initialYm.month);

  useEffect(() => {
    if (open) {
      setViewYear(initialYm.year);
      setViewMonth(initialYm.month);
    }
  }, [open, initialYm.year, initialYm.month]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDayJs = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    // Monday-first offset: Sun(0) -> 6, Mon(1) -> 0, ...
    const offset = (firstDayJs + 6) % 7;
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const cells: Array<{ day: number; iso: string } | null> = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        iso: `${viewYear}-${pad2(viewMonth + 1)}-${pad2(d)}`,
      });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const monthPrefix = `${viewYear}-${pad2(viewMonth + 1)}-`;
  const monthMarkedCount = useMemo(() => {
    let n = 0;
    for (const iso of dateMap.keys()) {
      if (iso.startsWith(monthPrefix)) n++;
    }
    return n;
  }, [dateMap, monthPrefix]);

  const latestMarkedDate = useMemo(() => {
    let latest = '';
    for (const iso of dateMap.keys()) {
      if (min && iso < min) continue;
      if (max && iso > max) continue;
      if (iso > latest) latest = iso;
    }
    return latest;
  }, [dateMap, min, max]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelect = (iso: string) => {
    if (min && iso < min) return;
    if (max && iso > max) return;
    onChange(iso);
    setOpen(false);
  };

  const selectedHasData = value ? dateMap.has(value) : false;

  const modal = open
    ? createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#040B18]/80 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-[360px] bg-[#0E2242] border border-[#2A4C82] rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 py-3.5 bg-[#132B52] border-b border-[#1E3A63] flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E7C675]">
                  {ariaLabel}
                </p>
                <p className="text-base font-bold text-white tabular-nums mt-0.5">
                  {value ? formatDisplayDate(value) : placeholder}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup kalender"
                className="w-8 h-8 rounded-lg bg-[#0B1B36] border border-[#254578] text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Month switcher */}
            <div className="px-4 pt-3.5 pb-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={prevMonth}
                aria-label="Bulan sebelumnya"
                className="w-9 h-9 rounded-xl bg-[#0B1B36] border border-[#254578] text-slate-200 hover:bg-[#193768] inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="text-center">
                <p className="text-sm font-bold text-white">
                  {MONTH_NAMES_ID[viewMonth]} {viewYear}
                </p>
                {dataDates !== undefined && (
                  <p className="text-[10px] text-[#E7C675]/90 tabular-nums">
                    {monthMarkedCount > 0
                      ? `${monthMarkedCount} tanggal ada isi`
                      : 'Belum ada data di bulan ini'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={nextMonth}
                aria-label="Bulan berikutnya"
                className="w-9 h-9 rounded-xl bg-[#0B1B36] border border-[#254578] text-slate-200 hover:bg-[#193768] inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Weekday header */}
            <div className="px-3 grid grid-cols-7 text-center">
              {WEEKDAYS_ID.map((wd) => (
                <div
                  key={wd}
                  className="py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400"
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Day grid */}
            <div className="px-3 pb-3 grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} className="h-10" />;
                }
                const count = dateMap.get(cell.iso) ?? 0;
                const hasData = count > 0;
                const isSelected = value === cell.iso;
                const isToday = todayStr === cell.iso;
                const isDisabled = Boolean(
                  (min && cell.iso < min) || (max && cell.iso > max)
                );

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleSelect(cell.iso)}
                    title={
                      hasData
                        ? `${formatDisplayDate(cell.iso)} · ${count > 1 ? `${count} data` : 'Ada data'}`
                        : formatDisplayDate(cell.iso)
                    }
                    className={`relative h-10 rounded-xl flex flex-col items-center justify-center text-xs tabular-nums transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-[#D4A853] text-[#081428] font-bold shadow-md'
                        : hasData
                          ? 'bg-[#D4A853]/15 border border-[#D4A853]/45 text-[#FDE68A] font-semibold hover:bg-[#D4A853]/25'
                          : isToday
                            ? 'bg-[#132B52] border border-sky-400/50 text-sky-200 font-semibold hover:bg-[#193768]'
                            : 'text-slate-200 hover:bg-[#132B52]'
                    }`}
                  >
                    <span className="leading-none">{cell.day}</span>
                    {hasData && (
                      <span
                        className={`mt-1 w-1.5 h-1.5 rounded-full ${
                          isSelected ? 'bg-[#081428]' : 'bg-[#E7C675]'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Legend & quick actions */}
            <div className="px-4 py-3 bg-[#0B1B36] border-t border-[#1E3A63] space-y-2.5">
              {dataDates !== undefined && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#E7C675] border border-[#D4A853]" />
                    <span>Ada data / isi</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full border border-sky-400/70 bg-[#132B52]" />
                    <span>Hari ini</span>
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelect(todayStr)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#132B52] border border-[#254578] text-[11px] font-semibold text-slate-200 hover:text-white hover:bg-[#193768] cursor-pointer"
                  >
                    Hari Ini
                  </button>
                  {latestMarkedDate && latestMarkedDate !== value && (
                    <button
                      type="button"
                      onClick={() => handleSelect(latestMarkedDate)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#D4A853]/15 border border-[#D4A853]/40 text-[11px] font-semibold text-[#E7C675] hover:bg-[#D4A853]/25 cursor-pointer"
                    >
                      Terbaru
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {clearable && value && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange('');
                        setOpen(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-rose-300 hover:text-rose-200 cursor-pointer"
                    >
                      Hapus
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <>
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        aria-label={ariaLabel}
        className={`inline-flex items-center justify-between gap-2 text-left bg-[#0B1B36] border border-[#254578] hover:border-[#D4A853]/60 text-white rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          compact ? 'min-h-[38px] px-2.5 py-1.5 text-xs' : 'min-h-[40px] px-3 py-2 text-xs sm:text-sm'
        } ${className}`}
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate tabular-nums">
          <Calendar className="w-3.5 h-3.5 text-[#E7C675] shrink-0" />
          <span className={value ? 'text-white font-medium truncate' : 'text-slate-400 truncate'}>
            {value ? formatDisplayDate(value) : placeholder}
          </span>
        </span>
        {selectedHasData && (
          <span
            title="Tanggal ini memiliki data"
            className="w-2 h-2 rounded-full bg-[#E7C675] shrink-0"
          />
        )}
      </button>
      {modal}
    </>
  );
}
