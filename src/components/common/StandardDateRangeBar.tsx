import React, { useMemo } from 'react';
import { AlertCircle, Calendar, Info, RotateCcw } from 'lucide-react';
import { ReportDatePicker } from './ReportDatePicker';
import type { MarkedDatesInput } from './ReportDatePicker';
import { useAppLocale } from '../../i18n/LocaleContext';
import {
  getWitaDaysAgoIso,
  getWitaMonthStartIso,
  getWitaTodayIso,
  MAX_REPORT_RANGE_DAYS,
  validateWitaDateRange,
} from '../../utils/witaDateRange';

export interface StandardDateRangeBarProps {
  from: string;
  to: string;
  onChangeFrom: (next: string) => void;
  onChangeTo: (next: string) => void;
  /** Optional marked dates containing records. */
  dataDates?: MarkedDatesInput;
  /** Optional clearable flag (default true). */
  clearable?: boolean;
  /** Show snapshot vs history note for stock reports. */
  snapshotNote?: boolean;
  /** Optional compact styling. */
  compact?: boolean;
  /** Optional extra right-side slot. */
  rightSlot?: React.ReactNode;
}

export const StandardDateRangeBar: React.FC<StandardDateRangeBarProps> = ({
  from,
  to,
  onChangeFrom,
  onChangeTo,
  dataDates,
  clearable = true,
  snapshotNote = false,
  compact = false,
  rightSlot,
}) => {
  const { locale, t } = useAppLocale();
  const validation = useMemo(
    () => validateWitaDateRange(from, to, locale),
    [from, to, locale]
  );

  const today = useMemo(() => getWitaTodayIso(), []);
  const monthStart = useMemo(() => getWitaMonthStartIso(), []);
  const last7Start = useMemo(() => getWitaDaysAgoIso(6), []);
  const last30Start = useMemo(() => getWitaDaysAgoIso(29), []);

  const applyPreset = (nextFrom: string, nextTo: string) => {
    onChangeFrom(nextFrom);
    onChangeTo(nextTo);
  };

  return (
    <div className={`space-y-2 print:hidden ${compact ? 'text-[11px]' : 'text-xs'}`}>
      <div className="flex flex-wrap items-end justify-between gap-2.5">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[140px]">
            <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3 h-3 text-[#E5C158]" />
                {t('Dari Tanggal (WITA)', 'From Date (WITA)')}
              </span>
            </label>
            <ReportDatePicker
              ariaLabel={t('Dari Tanggal (WITA)', 'From Date (WITA)')}
              value={from}
              onChange={onChangeFrom}
              dataDates={dataDates}
              clearable={clearable}
              compact={compact}
              placeholder={t('Pilih awal', 'Select start')}
              className="w-full"
            />
          </div>

          <div className="min-w-[140px]">
            <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3 h-3 text-[#E5C158]" />
                {t('Sampai Tanggal (WITA)', 'To Date (WITA)')}
              </span>
            </label>
            <ReportDatePicker
              ariaLabel={t('Sampai Tanggal (WITA)', 'To Date (WITA)')}
              value={to}
              onChange={onChangeTo}
              dataDates={dataDates}
              clearable={clearable}
              compact={compact}
              placeholder={t('Pilih akhir', 'Select end')}
              className="w-full"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset(today, today)}
              className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                from === today && to === today
                  ? 'bg-[#C9A227] border-[#C9A227] text-[#0B1D39]'
                  : 'bg-[#0B1D39] border-[#254578] text-slate-200 hover:bg-[#132C52]'
              }`}
            >
              {t('Hari Ini', 'Today')}
            </button>
            <button
              type="button"
              onClick={() => applyPreset(last7Start, today)}
              className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                from === last7Start && to === today
                  ? 'bg-[#C9A227] border-[#C9A227] text-[#0B1D39]'
                  : 'bg-[#0B1D39] border-[#254578] text-slate-200 hover:bg-[#132C52]'
              }`}
            >
              {t('7 Hari', '7 Days')}
            </button>
            <button
              type="button"
              onClick={() => applyPreset(last30Start, today)}
              className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                from === last30Start && to === today
                  ? 'bg-[#C9A227] border-[#C9A227] text-[#0B1D39]'
                  : 'bg-[#0B1D39] border-[#254578] text-slate-200 hover:bg-[#132C52]'
              }`}
            >
              {t('30 Hari', '30 Days')}
            </button>
            <button
              type="button"
              onClick={() => applyPreset(monthStart, today)}
              className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                from === monthStart && to === today
                  ? 'bg-[#C9A227] border-[#C9A227] text-[#0B1D39]'
                  : 'bg-[#0B1D39] border-[#254578] text-slate-200 hover:bg-[#132C52]'
              }`}
            >
              {t('Bulan Ini', 'This Month')}
            </button>
            {clearable && (from || to) && (
              <button
                type="button"
                onClick={() => applyPreset('', '')}
                className="min-h-[34px] px-2.5 rounded-lg border border-[#254578] bg-[#0B1D39] text-slate-300 hover:text-white hover:bg-[#132C52] inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                title={t('Reset rentang tanggal', 'Reset date range')}
              >
                <RotateCcw className="w-3 h-3" />
                {t('Reset', 'Reset')}
              </button>
            )}
          </div>
        </div>

        {rightSlot ? <div className="shrink-0">{rightSlot}</div> : null}
      </div>

      {!validation.valid && validation.error && (
        <div className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-[11px] text-rose-100 flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
          <span>{validation.error}</span>
        </div>
      )}

      {validation.valid && (from || to) && (
        <p className="text-[10px] text-slate-400">
          {t(
            `Zona waktu Asia/Makassar (WITA) · Batas rentang aman maks. ${MAX_REPORT_RANGE_DAYS} hari${
              validation.days ? ` · Terpilih ${validation.days} hari` : ''
            }.`,
            `Timezone Asia/Makassar (WITA) · Safe max range ${MAX_REPORT_RANGE_DAYS} days${
              validation.days ? ` · Selected ${validation.days} days` : ''
            }.`
          )}
        </p>
      )}

      {snapshotNote && (
        <div className="rounded-lg border border-sky-400/35 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-100 flex items-start gap-2">
          <Info className="w-3.5 h-3.5 text-sky-300 shrink-0 mt-0.5" />
          <span>
            {t(
              'Pemisahan data: Tabel Posisi Stok menampilkan snapshot stok saat ini (real-time), sedangkan tabel Riwayat Mutasi difilter sesuai rentang tanggal yang dipilih.',
              'Data separation: Stock Position table shows the live current stock snapshot, while the Mutation History table is filtered by the selected date range.'
            )}
          </span>
        </div>
      )}
    </div>
  );
};
