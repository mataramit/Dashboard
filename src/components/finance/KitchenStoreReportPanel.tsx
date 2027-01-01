import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download, Printer, Search } from 'lucide-react';
import type { KitchenStoreSnapshot } from '../../services/kitchenClient';
import { StandardDateRangeBar } from '../common/StandardDateRangeBar';
import { useAppLocale } from '../../i18n/LocaleContext';
import {
  extractWitaIsoDate,
  formatShortDateByLocale,
  formatWitaDateTimeByLocale,
  getWitaMonthStartIso,
  getWitaTodayIso,
  isIsoDateInRange,
  triggerCsvDownload,
  validateWitaDateRange,
} from '../../utils/witaDateRange';

interface KitchenStoreReportPanelProps {
  snapshot: KitchenStoreSnapshot | null;
}

export const KitchenStoreReportPanel: React.FC<KitchenStoreReportPanelProps> = ({
  snapshot,
}) => {
  const { locale, t } = useAppLocale();
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState(() => getWitaMonthStartIso());
  const [toDate, setToDate] = useState(() => getWitaTodayIso());

  const rangeCheck = useMemo(
    () => validateWitaDateRange(fromDate, toDate, locale),
    [fromDate, toDate, locale]
  );

  const items = snapshot?.items ?? [];
  const logs = snapshot?.logs ?? [];

  const logDates = useMemo(() => {
    const out: string[] = [];
    for (const lg of logs) {
      const d = extractWitaIsoDate(lg.timestamp);
      if (d) out.push(d);
    }
    return out;
  }, [logs]);

  const activeItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (it.status !== 'active' || it.qty <= 0) return false;
      if (!q) return true;
      return (
        it.itemName.toLowerCase().includes(q) ||
        (it.expiryDate || '').includes(q) ||
        (it.notes || '').toLowerCase().includes(q)
      );
    });
  }, [items, search]);

  const urgentItems = useMemo(
    () =>
      activeItems.filter(
        (it) => it.expiryStatus === 'expired' || it.expiryStatus === 'urgent'
      ),
    [activeItems]
  );

  const filteredLogs = useMemo(() => {
    if (!rangeCheck.valid) return [];
    const q = search.trim().toLowerCase();
    return logs.filter((lg) => {
      const d = extractWitaIsoDate(lg.timestamp);
      if (!isIsoDateInRange(d, fromDate, toDate)) return false;
      if (!q) return true;
      return (
        lg.itemName.toLowerCase().includes(q) ||
        lg.actorName.toLowerCase().includes(q) ||
        (lg.note || '').toLowerCase().includes(q)
      );
    });
  }, [logs, rangeCheck.valid, fromDate, toDate, search]);

  const totals = useMemo(() => {
    const totalActiveUnits = activeItems.reduce((sum, it) => sum + (it.qty || 0), 0);
    const expiredCount = urgentItems.filter((it) => it.expiryStatus === 'expired').length;
    const h7Count = urgentItems.filter((it) => it.expiryStatus === 'urgent').length;
    let totalIn = 0;
    let totalOut = 0;
    for (const lg of filteredLogs) {
      if (lg.action === 'in') totalIn += Math.abs(lg.delta || 1);
      if (lg.action === 'out') totalOut += Math.abs(lg.delta || 1);
    }
    return {
      totalActiveUnits: Math.round(totalActiveUnits * 100) / 100,
      expiredCount,
      h7Count,
      totalIn: Math.round(totalIn * 100) / 100,
      totalOut: Math.round(totalOut * 100) / 100,
    };
  }, [activeItems, urgentItems, filteredLogs]);

  const printedAtWita = formatWitaDateTimeByLocale(new Date(), locale);

  const handleExportCsv = () => {
    if (!rangeCheck.valid) return;
    const headers = [
      t('Bagian', 'Section'),
      t('Nama Item', 'Item Name'),
      t('Qty / Delta', 'Qty / Delta'),
      'PREP',
      t('Use By / Expired', 'Use By / Expired'),
      t('Status', 'Status'),
      t('Oleh / Waktu', 'By / Time'),
      t('Catatan', 'Notes'),
    ];
    const rows: Array<Array<string | number | boolean | null | undefined>> = [];

    for (const it of urgentItems) {
      rows.push([
        'H-7_EXPIRED',
        it.itemName,
        it.qty,
        it.prepDate || '-',
        it.expiryDate || '-',
        it.expiryStatus === 'expired' ? 'EXPIRED' : `H-${it.daysLeft ?? 0}`,
        `${it.updatedByName} (${it.updatedTimeWita})`,
        it.notes || '',
      ]);
    }
    for (const it of activeItems) {
      rows.push([
        t('STOK_AKTIF', 'ACTIVE_STOCK'),
        it.itemName,
        it.qty,
        it.prepDate || '-',
        it.expiryDate || '-',
        it.expiryStatus.toUpperCase(),
        `${it.updatedByName} (${it.updatedTimeWita})`,
        it.notes || '',
      ]);
    }
    for (const lg of filteredLogs) {
      rows.push([
        t('MUTASI', 'MOVEMENT'),
        lg.itemName,
        lg.delta,
        '-',
        lg.expiryDate || '-',
        lg.action.toUpperCase(),
        `${lg.actorName} (${lg.timeWita})`,
        lg.note || '',
      ]);
    }

    triggerCsvDownload(
      `kitchen_store_report_${fromDate || 'all'}_${toDate || 'all'}.csv`,
      headers,
      rows
    );
  };

  return (
    <div className="space-y-4">
      <div className="print:hidden rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">
              {t('Laporan & Cetak Kitchen Store', 'Kitchen Store Print Report')}
            </h2>
            <p className="text-[11px] text-slate-300">
              {t(
                'Rekap stok aktif, mutasi masuk/keluar, dan item H-7 / Expired.',
                'Active stock recap, in/out movements, and H-7 / Expired items.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!rangeCheck.valid}
              className="min-h-[36px] px-3 rounded-xl border border-[#2C4E80] bg-[#0B1D39] hover:bg-[#14305A] disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#E5C158]" />
              {t('Ekspor CSV', 'Export CSV')}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!rangeCheck.valid}
              className="min-h-[36px] px-3.5 rounded-xl bg-[#C9A227] hover:bg-[#d8b33b] disabled:opacity-50 text-xs font-bold text-[#0B1D39] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {t('Cetak Laporan', 'Print Report')}
            </button>
          </div>
        </div>

        <StandardDateRangeBar
          from={fromDate}
          to={toDate}
          onChangeFrom={setFromDate}
          onChangeTo={setToDate}
          dataDates={logDates}
          snapshotNote
        />

        <div className="relative max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Filter nama bahan / tgl exp / pelaku...', 'Filter item / expiry / actor...')}
            className="w-full rounded-xl border border-[#244372] bg-[#091830] pl-8 pr-3 py-2 text-xs text-white placeholder-slate-400 focus:border-[#C9A227] focus:outline-none"
          />
        </div>
      </div>

      {/* Printable sheet */}
      <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-5 print:border-slate-300 print:bg-white print:text-slate-900 print:rounded-none">
        <div className="border-b border-[#1E3A63] pb-3 print:border-slate-300 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#E5C158] print:text-slate-600">
              ASTON INN MATARAM
            </p>
            <h3 className="text-base sm:text-lg font-bold text-white print:text-slate-900">
              {t('Laporan Kitchen Store', 'Kitchen Store Report')}
            </h3>
            <p className="text-[11px] text-slate-300 print:text-slate-600">
              {t('Rentang Mutasi:', 'Movement Range:')}{' '}
              <strong>
                {fromDate ? formatShortDateByLocale(fromDate, locale) : t('Awal', 'Start')} –{' '}
                {toDate ? formatShortDateByLocale(toDate, locale) : t('Sekarang', 'Now')}
              </strong>
            </p>
          </div>
          <p className="text-[10px] text-slate-400 print:text-slate-600 tabular-nums">
            {t('Dicetak:', 'Printed:')} {printedAtWita}
          </p>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-[#1E3A63] bg-[#091830] p-3 print:border-slate-300 print:bg-slate-50">
            <p className="text-[10px] uppercase font-semibold text-slate-400 print:text-slate-600">
              {t('SKU Aktif / Unit', 'Active SKUs / Units')}
            </p>
            <p className="text-lg font-bold text-white print:text-slate-900 tabular-nums">
              {activeItems.length} / {totals.totalActiveUnits}
            </p>
          </div>
          <div className="rounded-xl border border-rose-400/35 bg-rose-500/10 p-3 print:border-rose-600/40 print:bg-rose-50">
            <p className="text-[10px] uppercase font-semibold text-rose-200 print:text-rose-800">
              Expired
            </p>
            <p className="text-lg font-bold text-white print:text-slate-900 tabular-nums">
              {totals.expiredCount}
            </p>
          </div>
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 print:border-amber-600/40 print:bg-amber-50">
            <p className="text-[10px] uppercase font-semibold text-amber-200 print:text-amber-800">
              {t('Mendekati Exp (≤ H-7)', 'Expiring Soon (≤ H-7)')}
            </p>
            <p className="text-lg font-bold text-white print:text-slate-900 tabular-nums">
              {totals.h7Count}
            </p>
          </div>
          <div className="rounded-xl border border-[#1E3A63] bg-[#091830] p-3 print:border-slate-300 print:bg-slate-50">
            <p className="text-[10px] uppercase font-semibold text-slate-400 print:text-slate-600">
              {t('Mutasi Masuk / Keluar', 'In / Out Movements')}
            </p>
            <p className="text-lg font-bold text-emerald-300 print:text-slate-900 tabular-nums">
              +{totals.totalIn} / -{totals.totalOut}
            </p>
          </div>
        </div>

        {/* Section 1: H-7 / Expired */}
        <section className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-amber-200 print:text-amber-900 inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            {t('1. Item Prioritas (H-7 / Expired)', '1. Priority Items (H-7 / Expired)')}
          </h4>
          <div className="rounded-xl border border-[#1E3A63] print:border-slate-300 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0B1D39] text-slate-300 print:bg-slate-100 print:text-slate-800">
                <tr>
                  <th className="px-3 py-2 font-semibold">{t('Nama Bahan', 'Item Name')}</th>
                  <th className="px-3 py-2 font-semibold text-right w-20">Qty</th>
                  <th className="px-3 py-2 font-semibold w-28">PREP</th>
                  <th className="px-3 py-2 font-semibold w-28">Use By / Exp</th>
                  <th className="px-3 py-2 font-semibold w-32">{t('Status', 'Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63]/70 print:divide-slate-200">
                {urgentItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-5 text-center text-slate-400 print:text-slate-600">
                      {t('Tidak ada item H-7 atau Expired.', 'No H-7 or Expired items.')}
                    </td>
                  </tr>
                ) : (
                  urgentItems.map((it) => (
                    <tr key={it.id} className="print:break-inside-avoid">
                      <td className="px-3 py-2 font-semibold text-white print:text-slate-900">
                        {it.itemName}
                      </td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums">{it.qty}</td>
                      <td className="px-3 py-2 tabular-nums text-slate-300 print:text-slate-700">
                        {it.prepDate ? formatShortDateByLocale(it.prepDate, locale) : '-'}
                      </td>
                      <td className="px-3 py-2 tabular-nums font-semibold">
                        {it.expiryDate ? formatShortDateByLocale(it.expiryDate, locale) : '-'}
                      </td>
                      <td className="px-3 py-2 font-bold text-[10px]">
                        {it.expiryStatus === 'expired'
                          ? t(
                              `EXPIRED (${Math.abs(it.daysLeft ?? 0)} hr)`,
                              `EXPIRED (${Math.abs(it.daysLeft ?? 0)} d)`
                            )
                          : it.daysLeft === 0
                            ? t('EXP HARI INI', 'EXP TODAY')
                            : `H-${it.daysLeft}`}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 2: Active Stock Recap */}
        <section className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-200 print:text-slate-800">
            {t('2. Rekap Stok Aktif Saat Ini (Snapshot)', '2. Active Stock Recap (Snapshot)')}
          </h4>
          <div className="rounded-xl border border-[#1E3A63] print:border-slate-300 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0B1D39] text-slate-300 print:bg-slate-100 print:text-slate-800">
                <tr>
                  <th className="px-3 py-2 font-semibold w-10">#</th>
                  <th className="px-3 py-2 font-semibold">{t('Nama Bahan', 'Item Name')}</th>
                  <th className="px-3 py-2 font-semibold text-right w-20">Qty</th>
                  <th className="px-3 py-2 font-semibold w-28">PREP</th>
                  <th className="px-3 py-2 font-semibold w-28">Use By / Exp</th>
                  <th className="px-3 py-2 font-semibold">{t('Catatan', 'Notes')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63]/70 print:divide-slate-200">
                {activeItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-5 text-center text-slate-400 print:text-slate-600">
                      {t('Belum ada stok aktif.', 'No active stock.')}
                    </td>
                  </tr>
                ) : (
                  activeItems.map((it, idx) => (
                    <tr key={it.id} className="print:break-inside-avoid">
                      <td className="px-3 py-2 text-slate-400 print:text-slate-600 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2 font-semibold text-white print:text-slate-900">
                        {it.itemName}
                      </td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums">{it.qty}</td>
                      <td className="px-3 py-2 tabular-nums text-slate-300 print:text-slate-700">
                        {it.prepDate ? formatShortDateByLocale(it.prepDate, locale) : '-'}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-slate-300 print:text-slate-700">
                        {it.expiryDate ? formatShortDateByLocale(it.expiryDate, locale) : '-'}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-300 print:text-slate-700">
                        {it.notes || '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 3: Movements in Date Range */}
        <section className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-200 print:text-slate-800">
            {t(
              '3. Mutasi Masuk / Keluar (Rentang Tanggal)',
              '3. In / Out Movements (Date Range)'
            )}
          </h4>
          <div className="rounded-xl border border-[#1E3A63] print:border-slate-300 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0B1D39] text-slate-300 print:bg-slate-100 print:text-slate-800">
                <tr>
                  <th className="px-3 py-2 font-semibold whitespace-nowrap">{t('Waktu (WITA)', 'Time (WITA)')}</th>
                  <th className="px-3 py-2 font-semibold whitespace-nowrap">{t('Aksi', 'Action')}</th>
                  <th className="px-3 py-2 font-semibold">{t('Nama Bahan', 'Item Name')}</th>
                  <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">Delta</th>
                  <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">{t('Sisa', 'After')}</th>
                  <th className="px-3 py-2 font-semibold">{t('Oleh', 'By')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63]/70 print:divide-slate-200">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-5 text-center text-slate-400 print:text-slate-600">
                      {t(
                        'Tidak ada mutasi pada rentang tanggal yang dipilih.',
                        'No movements in the selected date range.'
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((lg) => (
                    <tr key={lg.id} className="print:break-inside-avoid">
                      <td className="px-3 py-2 text-[10px] tabular-nums text-slate-300 print:text-slate-700 whitespace-nowrap">
                        {lg.timeWita}
                      </td>
                      <td className="px-3 py-2 font-bold text-[10px] uppercase whitespace-nowrap">
                        {lg.action === 'in'
                          ? t('Masuk', 'In')
                          : lg.action === 'out'
                            ? t('Keluar', 'Out')
                            : lg.action === 'delete'
                              ? t('Hapus', 'Delete')
                              : t('Edit', 'Edit')}
                      </td>
                      <td className="px-3 py-2 font-semibold text-white print:text-slate-900">
                        {lg.itemName}
                      </td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums">
                        {lg.delta > 0 ? `+${lg.delta}` : lg.delta}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-300 print:text-slate-700">
                        {lg.qtyAfter}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-300 print:text-slate-700">
                        {lg.actorName}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
