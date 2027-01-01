import React, { useMemo, useState } from 'react';
import { Download, EyeOff, Printer, Search } from 'lucide-react';
import type { GStoreItem, GStoreSnapshot, GStoreStockStatus } from '../../services/gstoreClient';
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

interface GStoreReportPanelProps {
  snapshot: GStoreSnapshot | null;
}

function getStockStatus(item: GStoreItem): GStoreStockStatus {
  if (item.stockStatus) return item.stockStatus;
  if (item.qty <= 0) return 'out';
  if (item.minLimit !== null && item.minLimit !== undefined && item.qty <= item.minLimit) {
    return 'low';
  }
  return 'safe';
}

export const GStoreReportPanel: React.FC<GStoreReportPanelProps> = ({ snapshot }) => {
  const { locale, t } = useAppLocale();
  const [search, setSearch] = useState('');
  const [hideZeroNoLimit, setHideZeroNoLimit] = useState(true);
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
      const d = lg.transactionDate || extractWitaIsoDate(lg.timestamp);
      if (d) out.push(d);
    }
    return out;
  }, [logs]);

  const { visibleItems, hiddenZeroCount, totalUnits, lowOrOutCount, lowCount, outCount } =
    useMemo(() => {
      const q = search.trim().toLowerCase();
      const matchingQuery = items.filter((it) =>
        q ? it.name.toLowerCase().includes(q) : true
      );

      let hiddenZero = 0;
      const shown: GStoreItem[] = [];
      let units = 0;
      let low = 0;
      let out = 0;

      for (const it of matchingQuery) {
        const hasMinLimit = it.minLimit !== null && it.minLimit !== undefined;
        if (hideZeroNoLimit && it.qty <= 0 && !hasMinLimit) {
          hiddenZero += 1;
          continue;
        }
        shown.push(it);
        units += Number(it.qty) || 0;
        const status = getStockStatus(it);
        if (status === 'low') low += 1;
        else if (status === 'out') out += 1;
      }

      return {
        visibleItems: shown,
        hiddenZeroCount: hiddenZero,
        totalUnits: Math.round(units * 100) / 100,
        lowOrOutCount: low + out,
        lowCount: low,
        outCount: out,
      };
    }, [items, search, hideZeroNoLimit]);

  const filteredLogs = useMemo(() => {
    if (!rangeCheck.valid) return [];
    const q = search.trim().toLowerCase();
    return logs.filter((lg) => {
      const effectiveDate = lg.transactionDate || extractWitaIsoDate(lg.timestamp);
      if (!isIsoDateInRange(effectiveDate, fromDate, toDate)) return false;
      if (!q) return true;
      return (
        lg.itemName.toLowerCase().includes(q) ||
        lg.actorName.toLowerCase().includes(q) ||
        (lg.note || '').toLowerCase().includes(q)
      );
    });
  }, [logs, rangeCheck.valid, fromDate, toDate, search]);

  const logTotals = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    for (const lg of filteredLogs) {
      if (lg.action === 'in') totalIn += Math.abs(lg.delta);
      if (lg.action === 'out') totalOut += Math.abs(lg.delta);
    }
    return {
      totalIn: Math.round(totalIn * 100) / 100,
      totalOut: Math.round(totalOut * 100) / 100,
    };
  }, [filteredLogs]);

  const printedAtWita = formatWitaDateTimeByLocale(new Date(), locale);

  const handleExportCsv = () => {
    if (!rangeCheck.valid) return;
    const headers = [
      t('Jenis', 'Section'),
      t('Nama Item', 'Item Name'),
      t('Qty / Delta', 'Qty / Delta'),
      'min_limit',
      t('Status', 'Status'),
      t('Tanggal Transaksi', 'Transaction Date'),
      t('Oleh', 'By'),
      t('Catatan', 'Notes'),
    ];
    const rows: Array<Array<string | number | boolean | null | undefined>> = [];

    // Summary metadata rows
    rows.push([
      t('RINGKASAN', 'SUMMARY'),
      t('Total SKU Tampil', 'Total SKUs Shown'),
      visibleItems.length,
      '',
      '',
      `${fromDate || '-'} s/d ${toDate || '-'}`,
      '',
      t(`Stok 0 disembunyikan: ${hiddenZeroCount}`, `Hidden zero-stock: ${hiddenZeroCount}`),
    ]);
    rows.push([
      t('RINGKASAN', 'SUMMARY'),
      t('Total Unit', 'Total Units'),
      totalUnits,
      '',
      t(`Menipis/Habis: ${lowOrOutCount}`, `Low/Out: ${lowOrOutCount}`),
      '',
      '',
      '',
    ]);

    for (const it of visibleItems) {
      const st = getStockStatus(it);
      const stLabel =
        st === 'out'
          ? t('Habis', 'Out')
          : st === 'low'
            ? t('Menipis', 'Low')
            : t('Aman', 'Safe');
      rows.push([
        t('SNAPSHOT_STOK', 'STOCK_SNAPSHOT'),
        it.name,
        it.qty,
        it.minLimit ?? '',
        stLabel,
        it.lastOutDate || it.lastInDate || '-',
        it.updatedByName || '-',
        '',
      ]);
    }

    for (const lg of filteredLogs) {
      rows.push([
        t('MUTASI', 'MOVEMENT'),
        lg.itemName,
        lg.delta,
        '',
        lg.action.toUpperCase(),
        lg.transactionDate || extractWitaIsoDate(lg.timestamp),
        `${lg.actorName} (${lg.actorDepartment})`,
        lg.note || '',
      ]);
    }

    const fileBase = `gstore_report_${fromDate || 'all'}_${toDate || 'all'}.csv`;
    triggerCsvDownload(fileBase, headers, rows);
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="print:hidden rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">
              {t(
                'Laporan Total Stock & Mutasi — General Store',
                'Total Stock & Movement Report — General Store'
              )}
            </h2>
            <p className="text-[11px] text-slate-300">
              {t(
                'Ringkasan angka di layar dan hasil cetak identik. Mendukung ekspor CSV & @media print.',
                'Summary figures match identically between screen and print. Supports CSV export & @media print.'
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

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Filter nama item / pelaku / catatan...', 'Filter item / actor / note...')}
              className="w-full rounded-xl border border-[#244372] bg-[#091830] pl-8 pr-3 py-2 text-xs text-white placeholder-slate-400 focus:border-[#C9A227] focus:outline-none"
            />
          </div>

          <label className="min-h-[36px] px-3 rounded-xl border border-[#244372] bg-[#091830] inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={hideZeroNoLimit}
              onChange={(e) => setHideZeroNoLimit(e.target.checked)}
              className="accent-[#C9A227]"
            />
            <EyeOff className="w-3.5 h-3.5 text-slate-300" />
            <span>
              {t(
                'Sembunyikan stok 0 kecuali yang punya min_limit',
                'Hide zero stock unless min_limit is set'
              )}
            </span>
          </label>
        </div>
      </div>

      {/* Printable Report Sheet */}
      <div className="gstore-print-sheet rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-5 print:border-slate-300 print:bg-white print:text-slate-900 print:rounded-none">
        {/* Print Header */}
        <div className="border-b border-[#1E3A63] pb-3 print:border-slate-300 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#E5C158] print:text-slate-600">
              ASTON INN MATARAM
            </p>
            <h3 className="text-base sm:text-lg font-bold text-white print:text-slate-900">
              {t('Laporan Total Stock — General Store', 'Total Stock Report — General Store')}
            </h3>
            <p className="text-[11px] text-slate-300 print:text-slate-600">
              {t('Rentang Mutasi:', 'Movement Range:')}{' '}
              <strong>
                {fromDate ? formatShortDateByLocale(fromDate, locale) : t('Awal', 'Start')} –{' '}
                {toDate ? formatShortDateByLocale(toDate, locale) : t('Sekarang', 'Now')}
              </strong>{' '}
              · {t('Filter Stok 0:', 'Zero-Stock Filter:')}{' '}
              {hideZeroNoLimit
                ? t('Sembunyikan tanpa min_limit', 'Hide without min_limit')
                : t('Tampilkan semua', 'Show all')}
            </p>
          </div>
          <p className="text-[10px] text-slate-400 print:text-slate-600 tabular-nums">
            {t('Dicetak:', 'Printed:')} {printedAtWita}
          </p>
        </div>

        {/* Consistent Summary KPIs (Screen == Print) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-[#1E3A63] bg-[#091830] p-3 print:border-slate-300 print:bg-slate-50">
            <p className="text-[10px] uppercase font-semibold text-slate-400 print:text-slate-600">
              {t('Total SKU Tampil', 'Total SKUs Shown')}
            </p>
            <p className="text-lg font-bold text-white print:text-slate-900 tabular-nums">
              {visibleItems.length}
            </p>
          </div>
          <div className="rounded-xl border border-[#1E3A63] bg-[#091830] p-3 print:border-slate-300 print:bg-slate-50">
            <p className="text-[10px] uppercase font-semibold text-slate-400 print:text-slate-600">
              {t('Total Unit', 'Total Units')}
            </p>
            <p className="text-lg font-bold text-[#E5C158] print:text-slate-900 tabular-nums">
              {totalUnits}
            </p>
          </div>
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 print:border-amber-600/40 print:bg-amber-50">
            <p className="text-[10px] uppercase font-semibold text-amber-200 print:text-amber-800">
              {t('Menipis / Habis', 'Low / Out')}
            </p>
            <p className="text-lg font-bold text-white print:text-slate-900 tabular-nums">
              {lowOrOutCount}{' '}
              <span className="text-[11px] font-medium text-amber-200 print:text-amber-800">
                ({lowCount}/{outCount})
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-[#1E3A63] bg-[#091830] p-3 print:border-slate-300 print:bg-slate-50">
            <p className="text-[10px] uppercase font-semibold text-slate-400 print:text-slate-600">
              {t('Stok 0 Disembunyikan', 'Hidden Zero-Stock')}
            </p>
            <p className="text-lg font-bold text-slate-200 print:text-slate-900 tabular-nums">
              {hiddenZeroCount}
            </p>
          </div>
        </div>

        {/* Section 1: Current Stock Snapshot */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-200 print:text-slate-800">
              {t(
                '1. Posisi Stok Saat Ini (Snapshot Real-Time)',
                '1. Current Stock Position (Real-Time Snapshot)'
              )}
            </h4>
            <span className="text-[10px] text-slate-400 print:text-slate-600">
              {t(
                'Tidak berubah oleh filter tanggal mutasi',
                'Unaffected by the movement date range filter'
              )}
            </span>
          </div>

          <div className="rounded-xl border border-[#1E3A63] print:border-slate-300 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0B1D39] text-slate-300 print:bg-slate-100 print:text-slate-800">
                <tr>
                  <th className="px-3 py-2 font-semibold w-10">#</th>
                  <th className="px-3 py-2 font-semibold">{t('Nama Item', 'Item Name')}</th>
                  <th className="px-3 py-2 font-semibold text-right w-24">{t('Stok', 'Stock')}</th>
                  <th className="px-3 py-2 font-semibold text-right w-24">min_limit</th>
                  <th className="px-3 py-2 font-semibold w-28">{t('Status', 'Status')}</th>
                  <th className="px-3 py-2 font-semibold w-36">
                    {t('Tgl Masuk / Keluar', 'In / Out Date')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63]/70 print:divide-slate-200">
                {visibleItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-slate-400 print:text-slate-600">
                      {t('Tidak ada item stok yang ditampilkan.', 'No stock items to display.')}
                    </td>
                  </tr>
                ) : (
                  visibleItems.map((it, idx) => {
                    const st = getStockStatus(it);
                    return (
                      <tr key={it.id} className="print:break-inside-avoid">
                        <td className="px-3 py-2 text-slate-400 print:text-slate-600 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 font-semibold text-white print:text-slate-900">
                          {it.name}
                        </td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums text-[#E5C158] print:text-slate-900">
                          {it.qty}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-300 print:text-slate-700">
                          {it.minLimit ?? '-'}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                              st === 'out'
                                ? 'border-rose-400/40 bg-rose-500/20 text-rose-200 print:border-rose-600 print:bg-rose-50 print:text-rose-800'
                                : st === 'low'
                                  ? 'border-amber-400/40 bg-amber-500/20 text-amber-200 print:border-amber-600 print:bg-amber-50 print:text-amber-800'
                                  : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200 print:border-emerald-600 print:bg-emerald-50 print:text-emerald-800'
                            }`}
                          >
                            {st === 'out'
                              ? t('Habis', 'Out')
                              : st === 'low'
                                ? t('Menipis', 'Low')
                                : t('Aman', 'Safe')}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-[10px] text-slate-300 print:text-slate-700 tabular-nums">
                          <div>{t('Masuk', 'In')}: {it.lastInDate ? formatShortDateByLocale(it.lastInDate, locale) : '-'}</div>
                          <div>{t('Keluar', 'Out')}: {it.lastOutDate ? formatShortDateByLocale(it.lastOutDate, locale) : '-'}</div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 2: Movements in Selected Date Range */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-200 print:text-slate-800">
              {t(
                '2. Riwayat Mutasi dalam Rentang Tanggal',
                '2. Movement History in Selected Date Range'
              )}
            </h4>
            <span className="text-[11px] font-semibold tabular-nums text-slate-300 print:text-slate-700">
              {filteredLogs.length} {t('entri', 'entries')} · +{logTotals.totalIn} / -{logTotals.totalOut}
            </span>
          </div>

          <div className="rounded-xl border border-[#1E3A63] print:border-slate-300 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0B1D39] text-slate-300 print:bg-slate-100 print:text-slate-800">
                <tr>
                  <th className="px-3 py-2 font-semibold whitespace-nowrap">{t('Tanggal', 'Date')}</th>
                  <th className="px-3 py-2 font-semibold whitespace-nowrap">{t('Aksi', 'Action')}</th>
                  <th className="px-3 py-2 font-semibold">{t('Item', 'Item')}</th>
                  <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">{t('Qty', 'Qty')}</th>
                  <th className="px-3 py-2 font-semibold">{t('Oleh', 'By')}</th>
                  <th className="px-3 py-2 font-semibold">{t('Catatan', 'Notes')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63]/70 print:divide-slate-200">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-slate-400 print:text-slate-600">
                      {t(
                        'Tidak ada mutasi pada rentang tanggal yang dipilih.',
                        'No movements in the selected date range.'
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((lg) => (
                    <tr key={lg.id} className="print:break-inside-avoid">
                      <td className="px-3 py-2 tabular-nums text-slate-300 print:text-slate-700 whitespace-nowrap">
                        {formatShortDateByLocale(
                          lg.transactionDate || extractWitaIsoDate(lg.timestamp),
                          locale
                        )}
                      </td>
                      <td className="px-3 py-2 font-bold whitespace-nowrap uppercase text-[10px]">
                        {lg.action === 'in'
                          ? t('Masuk', 'In')
                          : lg.action === 'out'
                            ? t('Keluar', 'Out')
                            : lg.action === 'restock_request'
                              ? t('Restock', 'Restock')
                              : lg.action === 'delete'
                                ? t('Hapus', 'Delete')
                                : t('Koreksi', 'Adjust')}
                      </td>
                      <td className="px-3 py-2 font-semibold text-white print:text-slate-900">
                        {lg.itemName}
                      </td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums whitespace-nowrap">
                        {lg.delta > 0 ? `+${lg.delta}` : lg.delta}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-300 print:text-slate-700">
                        {lg.actorName} ({lg.actorDepartment})
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-300 print:text-slate-700">
                        {lg.note || '-'}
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
