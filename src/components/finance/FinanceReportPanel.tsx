import React, { useCallback, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  FileSpreadsheet,
  Package,
  Search,
} from 'lucide-react';
import type {
  FbArticle,
  FbMovement,
  FbMovementType,
} from '../../services/financeClient';
import type { ReportExportPayload } from '../../utils/reportExporter';
import { ReportExportActions } from '../reports/ReportExportActions';
import { StandardDateRangeBar } from '../common/StandardDateRangeBar';
import { useAppLocale } from '../../i18n/LocaleContext';
import { validateWitaDateRange } from '../../utils/witaDateRange';

interface FinanceReportPanelProps {
  articles: FbArticle[];
  movements: FbMovement[];
  categories: string[];
}

type FinanceReportSource = 'stock' | 'movements';
type StockSortKey = 'name_asc' | 'name_desc' | 'stock_asc' | 'stock_desc' | 'value_desc';
type MovementSortKey = 'newest' | 'oldest' | 'name_asc' | 'qty_desc' | 'actor_asc';

function formatNumber(n: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(n);
}

function formatRupiah(n: number): string {
  return `Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(
    Math.round(n)
  )}`;
}

function formatWita(iso?: string): string {
  if (!iso) return '-';
  try {
    return (
      new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Makassar',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(iso)) + ' WITA'
    );
  } catch {
    return iso;
  }
}

export const FinanceReportPanel: React.FC<FinanceReportPanelProps> = ({
  articles,
  movements,
  categories,
}) => {
  const { locale, t } = useAppLocale();
  const [source, setSource] = useState<FinanceReportSource>('stock');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [hideZeroNoLimit, setHideZeroNoLimit] = useState(true);
  const [stockSort, setStockSort] = useState<StockSortKey>('name_asc');

  const [movementType, setMovementType] = useState<'all' | FbMovementType>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [movementSort, setMovementSort] = useState<MovementSortKey>('newest');

  const rangeCheck = useMemo(
    () => validateWitaDateRange(startDate, endDate, locale),
    [startDate, endDate, locale]
  );

  const { filteredStock, hiddenZeroCount, lowOrOutCount } = useMemo(() => {
    const q = search.trim().toLowerCase();
    let hiddenZero = 0;
    let lowOrOut = 0;
    const rows = articles
      .filter((a) => {
        if (!a.active) return false;
        if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
        const hasMinLimit = a.minStock > 0;
        if (q) {
          const hit =
            a.name.toLowerCase().includes(q) ||
            a.sku.toLowerCase().includes(q) ||
            a.category.toLowerCase().includes(q);
          if (!hit) return false;
        }
        if (onlyLowStock && !(a.currentStock === 0 || (hasMinLimit && a.currentStock <= a.minStock))) {
          return false;
        }
        if (hideZeroNoLimit && a.currentStock === 0 && !hasMinLimit) {
          hiddenZero += 1;
          return false;
        }
        if (a.currentStock === 0 || (hasMinLimit && a.currentStock <= a.minStock)) {
          lowOrOut += 1;
        }
        return true;
      })
      .slice()
      .sort((a, b) => {
        switch (stockSort) {
          case 'name_desc':
            return b.name.localeCompare(a.name, locale);
          case 'stock_asc':
            return a.currentStock - b.currentStock;
          case 'stock_desc':
            return b.currentStock - a.currentStock;
          case 'value_desc':
            return b.currentStock * b.unitCost - a.currentStock * a.unitCost;
          default:
            return a.name.localeCompare(b.name, locale);
        }
      });
    return { filteredStock: rows, hiddenZeroCount: hiddenZero, lowOrOutCount: lowOrOut };
  }, [articles, categoryFilter, hideZeroNoLimit, locale, onlyLowStock, search, stockSort]);

  const filteredMovements = useMemo(() => {
    if (!rangeCheck.valid) return [];
    const q = search.trim().toLowerCase();
    return movements
      .filter((m) => {
        if (movementType !== 'all' && m.type !== movementType) return false;
        if (startDate && m.movementDate < startDate) return false;
        if (endDate && m.movementDate > endDate) return false;
        if (!q) return true;
        return (
          m.nameSnapshot.toLowerCase().includes(q) ||
          m.skuSnapshot.toLowerCase().includes(q) ||
          (m.actorName || '').toLowerCase().includes(q) ||
          (m.department || '').toLowerCase().includes(q) ||
          (m.referenceNo || '').toLowerCase().includes(q) ||
          (m.note || '').toLowerCase().includes(q)
        );
      })
      .slice()
      .sort((a, b) => {
        switch (movementSort) {
          case 'oldest':
            return (a.createdAt || a.movementDate).localeCompare(
              b.createdAt || b.movementDate
            );
          case 'name_asc':
            return a.nameSnapshot.localeCompare(b.nameSnapshot, 'id');
          case 'qty_desc':
            return Math.abs(b.qty) - Math.abs(a.qty);
          case 'actor_asc':
            return (a.actorName || '').localeCompare(b.actorName || '', 'id');
          default:
            return (b.createdAt || b.movementDate).localeCompare(
              a.createdAt || a.movementDate
            );
        }
      });
  }, [endDate, movementSort, movementType, movements, rangeCheck.valid, search, startDate]);

  const totalStockValue = useMemo(
    () =>
      filteredStock.reduce((sum, a) => sum + Math.max(0, a.currentStock * a.unitCost), 0),
    [filteredStock]
  );

  const buildExportPayload = useCallback((): ReportExportPayload => {
    if (source === 'stock') {
      return {
        title: 'Laporan Stok Artikel FB Store - Aston Inn Mataram',
        subtitle: 'Rekap posisi stok aktif F&B Store',
        fileBaseName: `Laporan_Stok_FB_Store_${new Date().toISOString().slice(0, 10)}`,
        pdfOrientation: 'landscape',
        metaLines: [
          `Kategori: ${categoryFilter === 'all' ? 'Semua' : categoryFilter}`,
          onlyLowStock ? 'Filter: Hanya Stok Menipis' : 'Filter: Semua Artikel Aktif',
          search.trim() ? `Kata Kunci: ${search.trim()}` : '',
        ].filter(Boolean),
        summaryMetrics: [
          { label: 'Total Artikel', value: String(filteredStock.length) },
          { label: 'Nilai Persediaan', value: formatRupiah(totalStockValue) },
        ],
        sheets: [
          {
            name: 'Stok Artikel',
            columns: [
              'SKU',
              'Nama Artikel',
              'Kategori',
              'Satuan',
              'Stok Saat Ini',
              'Min Stok',
              'Harga Satuan',
              'Total Nilai',
              'Update Oleh',
              'Waktu Update',
            ],
            rows: filteredStock.map((a) => [
              a.sku,
              a.name,
              a.category,
              a.unit,
              a.currentStock,
              a.minStock,
              a.unitCost,
              a.currentStock * a.unitCost,
              a.updatedBy || '-',
              formatWita(a.updatedAt),
            ]),
          },
        ],
      };
    }

    return {
      title: 'Laporan Riwayat Transaksi FB Store - Aston Inn Mataram',
      subtitle: 'Barang Masuk, Barang Keluar, & Adjustment Stok',
      fileBaseName: `Laporan_Transaksi_FB_Store_${new Date().toISOString().slice(0, 10)}`,
      pdfOrientation: 'landscape',
      metaLines: [
        `Tipe: ${movementType === 'all' ? 'Semua' : movementType.toUpperCase()}`,
        startDate || endDate
          ? `Periode: ${startDate || 'Awal'} s/d ${endDate || 'Sekarang'}`
          : 'Periode: Semua Tanggal',
        search.trim() ? `Kata Kunci: ${search.trim()}` : '',
      ].filter(Boolean),
      summaryMetrics: [
        { label: 'Total Transaksi', value: String(filteredMovements.length) },
      ],
      sheets: [
        {
          name: 'Riwayat Transaksi',
          columns: [
            'Tanggal',
            'Tipe',
            'SKU',
            'Nama Artikel',
            'Qty',
            'Stok Awal',
            'Stok Akhir',
            'Departemen',
            'Referensi',
            'Catatan',
            'Diinput Oleh',
            'Waktu Posting',
          ],
          rows: filteredMovements.map((m) => [
            m.movementDate,
            m.type === 'in' ? 'MASUK' : m.type === 'out' ? 'KELUAR' : 'ADJUST',
            m.skuSnapshot,
            m.nameSnapshot,
            m.qty,
            m.beforeStock,
            m.afterStock,
            m.department || '-',
            m.referenceNo || '-',
            m.note || '-',
            m.actorName || '-',
            formatWita(m.createdAt),
          ]),
        },
      ],
    };
  }, [
    categoryFilter,
    endDate,
    filteredMovements,
    filteredStock,
    movementType,
    onlyLowStock,
    search,
    source,
    startDate,
    totalStockValue,
  ]);

  const currentCount =
    source === 'stock' ? filteredStock.length : filteredMovements.length;

  return (
    <div className="space-y-4">
      {/* Unified Header + Selector */}
      <section className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/40 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4.5 h-4.5 text-[#E7C675]" />
            </div>
            <div>
              <h2 className="font-display text-sm sm:text-base font-bold text-white">
                Report F&amp;B · FB Store
              </h2>
              <p className="text-[11px] text-slate-300">
                Pilih jenis laporan · Mendukung filter, sort by, download Excel, PDF, &amp; Print
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSource('stock')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                source === 'stock'
                  ? 'bg-[#D4A853] text-[#081428]'
                  : 'bg-[#132B52] text-slate-200 border border-[#254578] hover:bg-[#193768]'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Stok Artikel</span>
            </button>
            <button
              type="button"
              onClick={() => setSource('movements')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                source === 'movements'
                  ? 'bg-[#D4A853] text-[#081428]'
                  : 'bg-[#132B52] text-slate-200 border border-[#254578] hover:bg-[#193768]'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Riwayat Transaksi</span>
            </button>
          </div>
        </div>

        {/* Filter & Sort Toolbar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-3 border-t border-[#1E3A63]">
          <div className="relative">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Cari
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  source === 'stock'
                    ? 'Nama, SKU, kategori...'
                    : 'Artikel, user, dept, ref...'
                }
                className="w-full min-h-[38px] pl-8 pr-3 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
              />
            </div>
          </div>

          {source === 'stock' ? (
            <>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Kategori
                </label>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                >
                  <option value="all">Semua Kategori</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Urutkan (Sort By)
                </label>
                <select
                  value={stockSort}
                  onChange={(e) => setStockSort(e.target.value as StockSortKey)}
                  className="w-full min-h-[38px] px-2.5 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                >
                  <option value="name_asc">Nama Artikel (A–Z)</option>
                  <option value="name_desc">Nama Artikel (Z–A)</option>
                  <option value="stock_asc">Stok Terkecil</option>
                  <option value="stock_desc">Stok Terbesar</option>
                  <option value="value_desc">Nilai Persediaan Terbesar</option>
                </select>
              </div>
              <div className="flex flex-col gap-1.5 justify-end">
                <label className="min-h-[34px] w-full px-3 rounded-xl bg-[#0B1B36] border border-[#254578] flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyLowStock}
                    onChange={(e) => setOnlyLowStock(e.target.checked)}
                    className="accent-[#D4A853]"
                  />
                  <span>{t('Hanya Menipis / Habis', 'Low / Out Only')}</span>
                </label>
                <label className="min-h-[34px] w-full px-3 rounded-xl bg-[#0B1B36] border border-[#254578] flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hideZeroNoLimit}
                    onChange={(e) => setHideZeroNoLimit(e.target.checked)}
                    className="accent-[#D4A853]"
                  />
                  <span>{t('Sembunyikan stok 0 tanpa min_limit', 'Hide 0-stock without min_limit')}</span>
                </label>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Tipe Transaksi
                </label>
                <select
                  value={movementType}
                  onChange={(e) =>
                    setMovementType(e.target.value as 'all' | FbMovementType)
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                >
                  <option value="all">Semua Tipe</option>
                  <option value="in">Barang Masuk</option>
                  <option value="out">Barang Keluar</option>
                  <option value="adjust">Adjustment</option>
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-2">
                <StandardDateRangeBar
                  from={startDate}
                  to={endDate}
                  onChangeFrom={setStartDate}
                  onChangeTo={setEndDate}
                  dataDates={movements.map((m) => m.movementDate)}
                  compact
                  snapshotNote
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Urutkan (Sort By)
                </label>
                <select
                  value={movementSort}
                  onChange={(e) =>
                    setMovementSort(e.target.value as MovementSortKey)
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-xl bg-[#0B1B36] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
                >
                  <option value="newest">Terbaru</option>
                  <option value="oldest">Terlama</option>
                  <option value="name_asc">Nama Artikel (A–Z)</option>
                  <option value="qty_desc">Qty Terbesar</option>
                  <option value="actor_asc">Nama User (A–Z)</option>
                </select>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1E3A63]">
          <div className="text-xs text-slate-300 tabular-nums">
            {t('Total ditampilkan:', 'Shown:')}{' '}
            <strong className="text-white">{currentCount}</strong>{' '}
            {source === 'stock' ? (
              <>
                {t('SKU', 'SKUs')} · {t('Menipis/Habis:', 'Low/Out:')}{' '}
                <strong className="text-amber-300">{lowOrOutCount}</strong> ·{' '}
                {t('Stok 0 disembunyikan:', 'Hidden 0-stock:')}{' '}
                <strong className="text-slate-200">{hiddenZeroCount}</strong> ·{' '}
                {t('Nilai:', 'Value:')}{' '}
                <strong className="text-[#E7C675]">
                  {formatRupiah(totalStockValue)}
                </strong>
              </>
            ) : (
              t('transaksi', 'movements')
            )}
          </div>

          <ReportExportActions
            buildExportPayload={buildExportPayload}
            printJobTitle={`${t('Laporan FB Store', 'FB Store Report')} - ${source === 'stock' ? t('Stok Artikel', 'Stock Snapshot') : t('Riwayat Transaksi', 'Movement History')}`}
            disabled={currentCount === 0 || (source === 'movements' && !rangeCheck.valid)}
            disabledReason={t('Belum ada data yang sesuai filter untuk diekspor.', 'No matching data to export.')}
          />
        </div>
      </section>

      {/* Printable Report Table */}
      <section className="bg-[#0E2242] print:bg-white border border-[#1E3A63] print:border-slate-300 rounded-2xl print:rounded-none overflow-hidden print:text-slate-900">
        <div className="hidden print:block px-4 py-3 border-b border-slate-300">
          <h2 className="text-base font-bold text-slate-900">
            Aston Inn Mataram — Laporan FB Store (
            {source === 'stock' ? 'Stok Artikel' : 'Riwayat Transaksi'})
          </h2>
          <p className="text-xs text-slate-600">
            Total: {currentCount}{' '}
            {source === 'stock'
              ? `artikel | Nilai Persediaan: ${formatRupiah(totalStockValue)}`
              : 'transaksi'}
          </p>
        </div>

        <div className="overflow-x-auto">
          {source === 'stock' ? (
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0B1B36] print:bg-slate-100 text-slate-300 print:text-slate-700 border-b border-[#1E3A63] print:border-slate-300">
                <tr>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">SKU</th>
                  <th className="px-3 py-2.5 font-semibold">Artikel</th>
                  <th className="px-3 py-2.5 font-semibold">Kategori</th>
                  <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                    Stok
                  </th>
                  <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                    Min
                  </th>
                  <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                    Harga
                  </th>
                  <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                    Nilai
                  </th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">
                    Update Oleh / Waktu
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63] print:divide-slate-200">
                {filteredStock.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-8 text-center text-slate-400"
                    >
                      Tidak ada artikel yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  filteredStock.map((a) => {
                    const isLow = a.minStock > 0 && a.currentStock <= a.minStock;
                    return (
                      <tr key={a.id} className="hover:bg-[#132B52]/40">
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-300 print:text-slate-700 whitespace-nowrap">
                          {a.sku}
                        </td>
                        <td className="px-3 py-2 font-semibold text-white print:text-slate-900">
                          {a.name}
                        </td>
                        <td className="px-3 py-2 text-slate-300 print:text-slate-700">
                          {a.category}
                        </td>
                        <td
                          className={`px-3 py-2 text-right tabular-nums font-bold whitespace-nowrap ${
                            isLow
                              ? 'text-rose-300 print:text-rose-700'
                              : 'text-emerald-300 print:text-slate-900'
                          }`}
                        >
                          {formatNumber(a.currentStock)} {a.unit}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-400 print:text-slate-600">
                          {formatNumber(a.minStock)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-300 print:text-slate-700 whitespace-nowrap">
                          {formatRupiah(a.unitCost)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-[#E7C675] print:text-slate-900 font-semibold whitespace-nowrap">
                          {formatRupiah(a.currentStock * a.unitCost)}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-300 print:text-slate-600 whitespace-nowrap">
                          {a.updatedBy || '-'} · {formatWita(a.updatedAt)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-[#0B1B36] print:bg-slate-100 text-slate-300 print:text-slate-700 border-b border-[#1E3A63] print:border-slate-300">
                <tr>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">
                    Tanggal
                  </th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Tipe</th>
                  <th className="px-3 py-2.5 font-semibold">Artikel</th>
                  <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                    Qty
                  </th>
                  <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                    Awal → Akhir
                  </th>
                  <th className="px-3 py-2.5 font-semibold">Dept / Ref</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">
                    User / Waktu Posting
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63] print:divide-slate-200">
                {filteredMovements.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-slate-400"
                    >
                      Tidak ada transaksi yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  filteredMovements.map((m) => (
                    <tr key={m.id} className="hover:bg-[#132B52]/40">
                      <td className="px-3 py-2 tabular-nums text-slate-200 print:text-slate-800 whitespace-nowrap">
                        {m.movementDate}
                      </td>
                      <td className="px-3 py-2 font-bold whitespace-nowrap">
                        <span
                          className={
                            m.type === 'in'
                              ? 'text-emerald-300 print:text-emerald-800'
                              : m.type === 'out'
                                ? 'text-amber-300 print:text-amber-800'
                                : 'text-sky-300 print:text-sky-800'
                          }
                        >
                          {m.type === 'in'
                            ? 'MASUK'
                            : m.type === 'out'
                              ? 'KELUAR'
                              : 'ADJUST'}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-semibold text-white print:text-slate-900">
                        {m.nameSnapshot}{' '}
                        <span className="font-mono text-[10px] text-slate-400">
                          ({m.skuSnapshot})
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-bold whitespace-nowrap">
                        {m.type === 'in'
                          ? `+${formatNumber(m.qty)}`
                          : m.type === 'out'
                            ? `-${formatNumber(m.qty)}`
                            : `${m.qty > 0 ? '+' : ''}${formatNumber(m.qty)}`}{' '}
                        {m.unitSnapshot}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-300 print:text-slate-700 whitespace-nowrap">
                        {formatNumber(m.beforeStock)} → {formatNumber(m.afterStock)}
                      </td>
                      <td className="px-3 py-2 text-slate-300 print:text-slate-700">
                        {m.department || m.referenceNo || m.note || '-'}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-300 print:text-slate-600 whitespace-nowrap">
                        {m.actorName || '-'} · {formatWita(m.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};
