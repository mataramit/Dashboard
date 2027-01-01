import React, { useCallback, useMemo, useState } from 'react';
import { Calendar, FileSpreadsheet, Search } from 'lucide-react';
import {
  getWitaDateString,
  getWitaMonthStartDateString,
  isWithinWitaDateRange,
  type FoCarChecklist,
  type FoCarLog,
  type FoFuelLog,
  type FoOfferHandle,
  type FoVehicle,
  type FoWorkOrder,
} from '../../services/foClient';
import type { ReportExportPayload } from '../../utils/reportExporter';
import {
  ALL_CAR_CHECKLIST_COLUMNS,
  buildPlateDateMatrix,
  carChecklistToCsvRow40,
} from '../fo/FoCarChecklistPanel';
import {
  buildCarChecklistOfficialPdf,
  CarChecklistSheetReport,
} from '../fo/CarChecklistSheetReport';
import { ReportExportActions } from './ReportExportActions';
import { ReportDatePicker } from '../common/ReportDatePicker';
import { useAppLocale } from '../../i18n/LocaleContext';
import { validateWitaDateRange } from '../../utils/witaDateRange';

export type ReportModuleKey =
  | 'fuel'
  | 'car_log'
  | 'car_checklist'
  | 'offer_handle'
  | 'work_order';

export interface ReportModuleOption {
  key: ReportModuleKey;
  label: string;
}

interface OperationalReportPrintViewProps {
  availableModules: ReportModuleOption[];
  defaultModule?: ReportModuleKey;
  fuelLogs?: FoFuelLog[];
  carLogs?: FoCarLog[];
  carChecklists?: FoCarChecklist[];
  vehicles?: FoVehicle[];
  offerHandles?: FoOfferHandle[];
  workOrders?: FoWorkOrder[];
  operatorName?: string;
  hideModuleSelector?: boolean;
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Math.round(value || 0));
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatDateRangeLabel(startDate: string, endDate: string): string {
  const fmt = (d: string) => {
    if (!d) return '-';
    const [y, m, day] = d.split('-');
    return `${day}/${m}/${y}`;
  };
  return `${fmt(startDate)} s/d ${fmt(endDate)}`;
}

function formatStatusLabel(status: string): string {
  if (status === 'in_progress') return 'Proses';
  if (status === 'done') return 'Done';
  return 'Pending';
}

export const OperationalReportPrintView: React.FC<
  OperationalReportPrintViewProps
> = ({
  availableModules,
  defaultModule,
  fuelLogs = [],
  carLogs = [],
  carChecklists = [],
  vehicles = [],
  offerHandles = [],
  workOrders = [],
  operatorName = 'Staf',
  hideModuleSelector = false,
}) => {
  const todayWita = useMemo(() => getWitaDateString(), []);
  const monthStartWita = useMemo(() => getWitaMonthStartDateString(), []);

  const [selectedModule, setSelectedModule] = useState<ReportModuleKey>(
    () => defaultModule ?? availableModules[0]?.key ?? 'fuel'
  );
  const [startDate, setStartDate] = useState<string>(monthStartWita);
  const [endDate, setEndDate] = useState<string>(todayWita);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'in_progress' | 'done'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name_asc' | 'value_desc' | 'status'>('newest');

  const activeModule = useMemo(() => {
    if (availableModules.some((m) => m.key === selectedModule)) {
      return selectedModule;
    }
    return availableModules[0]?.key ?? 'fuel';
  }, [availableModules, selectedModule]);

  const { locale, t } = useAppLocale();
  const rangeCheck = useMemo(
    () => validateWitaDateRange(startDate, endDate, locale),
    [startDate, endDate, locale]
  );

  const normalizedRange = useMemo(() => {
    if (!rangeCheck.valid) {
      return { start: '9999-12-31', end: '0000-01-01' };
    }
    if (startDate && endDate && startDate > endDate) {
      return { start: endDate, end: startDate };
    }
    return { start: startDate, end: endDate };
  }, [endDate, rangeCheck.valid, startDate]);

  const queryLower = searchQuery.trim().toLowerCase();

  const activeDataDates = useMemo(() => {
    const map: Record<string, number> = {};
    const add = (d: string | undefined) => {
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
        map[d] = (map[d] ?? 0) + 1;
      }
    };
    if (activeModule === 'fuel') {
      for (const item of fuelLogs) add(getWitaDateString(item.submittedAt));
    } else if (activeModule === 'car_log') {
      for (const item of carLogs) add(getWitaDateString(item.submittedAt));
    } else if (activeModule === 'car_checklist') {
      for (const item of carChecklists) {
        add(item.checkDate || getWitaDateString(item.submittedAt));
      }
    } else if (activeModule === 'offer_handle') {
      for (const item of offerHandles) {
        add(getWitaDateString(item.createdAt));
      }
    } else if (activeModule === 'work_order') {
      for (const item of workOrders) add(getWitaDateString(item.createdAt));
    }
    return map;
  }, [activeModule, carChecklists, carLogs, fuelLogs, offerHandles, workOrders]);

  const filteredFuel = useMemo(
    () =>
      fuelLogs
        .filter((item) => {
          if (
            !isWithinWitaDateRange(
              item.submittedAt,
              normalizedRange.start,
              normalizedRange.end
            )
          ) {
            return false;
          }
          if (!queryLower) return true;
          return (
            item.vehicleName.toLowerCase().includes(queryLower) ||
            item.plateNumber.toLowerCase().includes(queryLower) ||
            item.fuelTypeName.toLowerCase().includes(queryLower) ||
            item.operatorName.toLowerCase().includes(queryLower) ||
            item.locationLabel.toLowerCase().includes(queryLower)
          );
        })
        .slice()
        .sort((a, b) => {
          if (sortBy === 'oldest') return a.submittedAt.localeCompare(b.submittedAt);
          if (sortBy === 'name_asc') return a.vehicleName.localeCompare(b.vehicleName, 'id');
          if (sortBy === 'value_desc') return (b.totalAmountIdr || 0) - (a.totalAmountIdr || 0);
          return b.submittedAt.localeCompare(a.submittedAt);
        }),
    [fuelLogs, normalizedRange.end, normalizedRange.start, queryLower, sortBy]
  );

  const filteredCarLogs = useMemo(
    () =>
      carLogs
        .filter((item) => {
          if (
            !isWithinWitaDateRange(
              item.submittedAt,
              normalizedRange.start,
              normalizedRange.end
            )
          ) {
            return false;
          }
          if (!queryLower) return true;
          return (
            item.vehicleName.toLowerCase().includes(queryLower) ||
            item.plateNumber.toLowerCase().includes(queryLower) ||
            item.driverName.toLowerCase().includes(queryLower) ||
            item.department.toLowerCase().includes(queryLower) ||
            (item.notes || '').toLowerCase().includes(queryLower)
          );
        })
        .slice()
        .sort((a, b) => {
          if (sortBy === 'oldest') return a.submittedAt.localeCompare(b.submittedAt);
          if (sortBy === 'name_asc') return a.driverName.localeCompare(b.driverName, 'id');
          if (sortBy === 'value_desc') return (b.currentKm || 0) - (a.currentKm || 0);
          if (sortBy === 'status') return a.direction.localeCompare(b.direction);
          return b.submittedAt.localeCompare(a.submittedAt);
        }),
    [carLogs, normalizedRange.end, normalizedRange.start, queryLower, sortBy]
  );

  const filteredCarChecklists = useMemo(
    () =>
      carChecklists
        .filter((item) => {
          const d = item.checkDate || getWitaDateString(item.submittedAt);
          if (normalizedRange.start && d < normalizedRange.start) return false;
          if (normalizedRange.end && d > normalizedRange.end) return false;
          if (!queryLower) return true;
          return (
            item.plateNumber.toLowerCase().includes(queryLower) ||
            item.carType.toLowerCase().includes(queryLower) ||
            item.inspectorName.toLowerCase().includes(queryLower) ||
            (item.note || '').toLowerCase().includes(queryLower)
          );
        })
        .slice()
        .sort((a, b) => {
          if (sortBy === 'oldest') return (a.checkDate || a.submittedAt).localeCompare(b.checkDate || b.submittedAt);
          if (sortBy === 'name_asc') return a.plateNumber.localeCompare(b.plateNumber, 'id');
          return (b.checkDate || b.submittedAt).localeCompare(a.checkDate || a.submittedAt);
        }),
    [carChecklists, normalizedRange.end, normalizedRange.start, queryLower, sortBy]
  );

  const checklistPlateMatrix = useMemo(
    () => buildPlateDateMatrix(filteredCarChecklists, vehicles),
    [filteredCarChecklists, vehicles]
  );

  const filteredOffers = useMemo(
    () =>
      offerHandles
        .filter((item) => {
          if (
            !isWithinWitaDateRange(
              item.createdAt,
              normalizedRange.start,
              normalizedRange.end
            )
          ) {
            return false;
          }
          if (statusFilter !== 'all' && item.status !== statusFilter) return false;
          if (!queryLower) return true;
          return (
            item.roomNumber.toLowerCase().includes(queryLower) ||
            item.guestName.toLowerCase().includes(queryLower) ||
            item.detail.toLowerCase().includes(queryLower) ||
            item.category.toLowerCase().includes(queryLower) ||
            item.department.toLowerCase().includes(queryLower) ||
            item.createdByName.toLowerCase().includes(queryLower)
          );
        })
        .slice()
        .sort((a, b) => {
          if (sortBy === 'oldest') return a.createdAt.localeCompare(b.createdAt);
          if (sortBy === 'name_asc') return a.department.localeCompare(b.department, 'id');
          if (sortBy === 'status') return a.status.localeCompare(b.status);
          return b.createdAt.localeCompare(a.createdAt);
        }),
    [normalizedRange.end, normalizedRange.start, offerHandles, queryLower, sortBy, statusFilter]
  );

  const filteredWorkOrders = useMemo(
    () =>
      workOrders
        .filter((item) => {
          if (
            !isWithinWitaDateRange(
              item.createdAt,
              normalizedRange.start,
              normalizedRange.end
            )
          ) {
            return false;
          }
          if (statusFilter !== 'all' && item.status !== statusFilter) return false;
          if (!queryLower) return true;
          return (
            item.roomNumber.toLowerCase().includes(queryLower) ||
            item.title.toLowerCase().includes(queryLower) ||
            item.detail.toLowerCase().includes(queryLower) ||
            item.category.toLowerCase().includes(queryLower) ||
            item.department.toLowerCase().includes(queryLower) ||
            item.createdByName.toLowerCase().includes(queryLower)
          );
        })
        .slice()
        .sort((a, b) => {
          if (sortBy === 'oldest') return a.createdAt.localeCompare(b.createdAt);
          if (sortBy === 'name_asc') return a.department.localeCompare(b.department, 'id');
          if (sortBy === 'status') return a.status.localeCompare(b.status);
          return b.createdAt.localeCompare(a.createdAt);
        }),
    [normalizedRange.end, normalizedRange.start, queryLower, sortBy, statusFilter, workOrders]
  );

  const applyPreset = (preset: 'today' | '7d' | 'month') => {
    const today = getWitaDateString();
    if (preset === 'today') {
      setStartDate(today);
      setEndDate(today);
      return;
    }
    if (preset === '7d') {
      const sevenDaysAgo = getWitaDateString(
        Date.now() - 6 * 24 * 60 * 60 * 1000
      );
      setStartDate(sevenDaysAgo);
      setEndDate(today);
      return;
    }
    setStartDate(getWitaMonthStartDateString());
    setEndDate(today);
  };

  const activeLabel =
    availableModules.find((m) => m.key === activeModule)?.label || 'Laporan';

  const summaryCards = useMemo(() => {
    if (activeModule === 'fuel') {
      const totalLiters = filteredFuel.reduce((acc, l) => acc + l.liters, 0);
      const totalIdr = filteredFuel.reduce(
        (acc, l) => acc + l.totalAmountIdr,
        0
      );
      return [
        { label: 'Total Pengisian', value: `${filteredFuel.length}x` },
        { label: 'Total Liter', value: `${totalLiters.toFixed(2)} L` },
        { label: 'Total Biaya BBM', value: formatRupiah(totalIdr) },
      ];
    }
    if (activeModule === 'car_log') {
      const outCount = filteredCarLogs.filter((l) => l.direction === 'OUT').length;
      const inCount = filteredCarLogs.filter((l) => l.direction === 'IN').length;
      return [
        { label: 'Total Aktivitas', value: `${filteredCarLogs.length}` },
        { label: 'Keluar Hotel (OUT)', value: `${outCount}` },
        { label: 'Masuk Hotel (IN)', value: `${inCount}` },
      ];
    }
    if (activeModule === 'car_checklist') {
      let poorTotal = 0;
      let addTotal = 0;
      for (const row of filteredCarChecklists) {
        const vals = Object.values(row.items);
        poorTotal += vals.filter((v) => v === 'Poor').length;
        addTotal += vals.filter((v) => v === 'Add').length;
      }
      return [
        { label: 'Total Checklist', value: `${filteredCarChecklists.length}x` },
        { label: 'Temuan Poor', value: `${poorTotal}` },
        { label: 'Perlu Add', value: `${addTotal}` },
      ];
    }
    const list =
      activeModule === 'offer_handle' ? filteredOffers : filteredWorkOrders;
    const pending = list.filter((i) => i.status === 'pending').length;
    const progress = list.filter((i) => i.status === 'in_progress').length;
    const done = list.filter((i) => i.status === 'done').length;
    return [
      { label: 'Total Catatan', value: `${list.length}` },
      { label: 'Pending / Proses', value: `${pending} / ${progress}` },
      { label: 'Selesai (Done)', value: `${done}` },
    ];
  }, [
    activeModule,
    filteredCarChecklists,
    filteredCarLogs,
    filteredFuel,
    filteredOffers,
    filteredWorkOrders,
  ]);

  const buildExportPayload = useCallback((): ReportExportPayload => {
    const rangeText = formatDateRangeLabel(
      normalizedRange.start,
      normalizedRange.end
    );
    const metaLines = [
      `Periode: ${rangeText} (WITA)`,
      `Dicetak oleh: ${operatorName}`,
      searchQuery.trim() ? `Filter Kata Kunci: ${searchQuery.trim()}` : '',
    ].filter(Boolean);

    if (activeModule === 'fuel') {
      return {
        title: `Laporan ${activeLabel}`,
        subtitle: `Aston Inn Mataram (${rangeText})`,
        fileBaseName: `Laporan_BBM_${normalizedRange.start}_to_${normalizedRange.end}`,
        metaLines,
        summaryMetrics: summaryCards,
        sheets: [
          {
            name: 'Laporan BBM',
            columns: [
              'Tanggal',
              'Kendaraan',
              'Plat',
              'Jenis BBM',
              'KM Awal',
              'KM Akhir',
              'Liter',
              'Nominal (IDR)',
              'Lokasi GPS',
              'Petugas',
            ],
            rows: filteredFuel.map((row) => [
              formatDateTime(row.submittedAt),
              row.vehicleName,
              row.plateNumber || '-',
              row.fuelTypeName,
              row.previousKm,
              row.currentKm,
              Number(row.liters.toFixed(2)),
              Math.round(row.totalAmountIdr),
              row.locationLabel || '-',
              row.operatorName,
            ]),
          },
        ],
      };
    }

    if (activeModule === 'car_log') {
      return {
        title: `Laporan ${activeLabel}`,
        subtitle: `Aston Inn Mataram (${rangeText})`,
        fileBaseName: `Laporan_Car_Log_${normalizedRange.start}_to_${normalizedRange.end}`,
        metaLines,
        summaryMetrics: summaryCards,
        sheets: [
          {
            name: 'Car Log',
            columns: [
              'Tanggal',
              'Kendaraan',
              'Plat',
              'Status',
              'KM Awal',
              'KM Kini',
              'Pengguna',
              'Departemen',
              'Catatan',
            ],
            rows: filteredCarLogs.map((row) => [
              formatDateTime(row.submittedAt),
              row.vehicleName,
              row.plateNumber || '-',
              row.direction,
              row.previousKm,
              row.currentKm,
              row.driverName,
              row.department,
              row.notes || '-',
            ]),
          },
        ],
      };
    }

    if (activeModule === 'car_checklist') {
      const maxDates = Math.max(
        1,
        ...checklistPlateMatrix.columns.map((col) => col.length)
      );
      const matrixRows: Array<Array<string | number>> = [];
      for (let i = 0; i < maxDates; i++) {
        matrixRows.push(
          checklistPlateMatrix.plates.map(
            (_, colIdx) => checklistPlateMatrix.columns[colIdx]?.[i] ?? ''
          )
        );
      }

      return {
        title: `Laporan ${activeLabel}`,
        subtitle: `Aston Inn Mataram (${rangeText})`,
        fileBaseName: `CAR_CHECKLIST_${normalizedRange.start}_to_${normalizedRange.end}`,
        metaLines,
        summaryMetrics: summaryCards,
        pdfOrientation: 'portrait',
        buildCustomPdf: (doc) =>
          buildCarChecklistOfficialPdf(doc, filteredCarChecklists),
        sheets: [
          {
            name: 'Car Checklist',
            columns: ALL_CAR_CHECKLIST_COLUMNS,
            rows: filteredCarChecklists.map((row) => carChecklistToCsvRow40(row)),
          },
          ...(checklistPlateMatrix.plates.length > 0
            ? [
                {
                  name: 'Rekap Tanggal per Plat',
                  columns: checklistPlateMatrix.plates,
                  rows: matrixRows,
                },
              ]
            : []),
        ],
      };
    }

    if (activeModule === 'offer_handle') {
      return {
        title: `Laporan ${activeLabel}`,
        subtitle: `Aston Inn Mataram (${rangeText})`,
        fileBaseName: `Laporan_Offer_Handle_${normalizedRange.start}_to_${normalizedRange.end}`,
        metaLines,
        summaryMetrics: summaryCards,
        sheets: [
          {
            name: 'Offer Handle',
            columns: [
              'Tanggal',
              'Kamar',
              'Tamu',
              'Kategori',
              'Departemen',
              'Prioritas',
              'Detail Permintaan',
              'Status',
              'Pelapor',
            ],
            rows: filteredOffers.map((row) => [
              formatDateTime(row.createdAt),
              row.roomNumber || '-',
              row.guestName || '-',
              row.category,
              row.department,
              row.priority,
              row.detail,
              formatStatusLabel(row.status),
              row.createdByName,
            ]),
          },
        ],
      };
    }

    return {
      title: `Laporan ${activeLabel}`,
      subtitle: `Aston Inn Mataram (${rangeText})`,
      fileBaseName: `Laporan_WO_${normalizedRange.start}_to_${normalizedRange.end}`,
      metaLines,
      summaryMetrics: summaryCards,
      sheets: [
        {
          name: 'WO',
          columns: [
            'Tanggal',
            'Kamar / Lokasi',
            'Judul',
            'Dept Tujuan',
            'Kategori',
            'Prioritas',
            'Detail Pekerjaan',
            'Status',
            'Catatan Status',
            'Diupdate Oleh',
            'Pembuat Order',
            'Dept Pembuat',
          ],
          rows: filteredWorkOrders.map((row) => [
            formatDateTime(row.createdAt),
            row.roomNumber || '-',
            row.title || '-',
            row.department,
            row.category,
            row.priority,
            row.detail,
            formatStatusLabel(row.status),
            row.statusNote || '-',
            row.updatedByName || '-',
            row.createdByName,
            row.createdByDepartment || '-',
          ]),
        },
      ],
    };
  }, [
    activeLabel,
    activeModule,
    checklistPlateMatrix.columns,
    checklistPlateMatrix.plates,
    filteredCarChecklists,
    filteredCarLogs,
    filteredFuel,
    filteredOffers,
    filteredWorkOrders,
    normalizedRange.end,
    normalizedRange.start,
    operatorName,
    searchQuery,
    summaryCards,
  ]);

  if (availableModules.length === 0) {
    return (
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-6 text-center text-xs text-slate-300">
        Anda belum memiliki izin modul untuk mencetak laporan.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Screen Filter Toolbar (Hidden on Print) */}
      <section className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-[#E7C675] shrink-0" />
            <h2 className="font-display text-base sm:text-lg font-bold text-white">
              Laporan {activeLabel}
            </h2>
          </div>

          <ReportExportActions buildExportPayload={buildExportPayload} />
        </div>

        {!hideModuleSelector && availableModules.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {availableModules.map((mod) => (
              <button
                key={mod.key}
                type="button"
                onClick={() => setSelectedModule(mod.key)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                  activeModule === mod.key
                    ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                    : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
                }`}
              >
                {mod.label}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div className="space-y-1">
            <label
              htmlFor="report-start-date"
              className="block text-[11px] font-semibold text-slate-300"
            >
              Dari Tanggal
            </label>
            <ReportDatePicker
              id="report-start-date"
              ariaLabel="Dari Tanggal Laporan"
              value={startDate}
              dataDates={activeDataDates}
              onChange={setStartDate}
              className="w-full"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="report-end-date"
              className="block text-[11px] font-semibold text-slate-300"
            >
              {t('Sampai Tanggal (WITA)', 'To Date (WITA)')}
            </label>
            <ReportDatePicker
              id="report-end-date"
              ariaLabel={t('Sampai Tanggal Laporan', 'Report End Date')}
              value={endDate}
              dataDates={activeDataDates}
              onChange={setEndDate}
              className="w-full"
            />
          </div>

          {!rangeCheck.valid && rangeCheck.error && (
            <div className="sm:col-span-2 lg:col-span-4 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
              {rangeCheck.error}
            </div>
          )}

          <div className="space-y-1">
            <span className="block text-[11px] font-semibold text-slate-300">
              Pintasan Periode
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset('today')}
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-[11px] font-medium text-slate-200 hover:bg-[#193768]"
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => applyPreset('7d')}
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-[11px] font-medium text-slate-200 hover:bg-[#193768]"
              >
                7 Hari
              </button>
              <button
                type="button"
                onClick={() => applyPreset('month')}
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-[11px] font-medium text-slate-200 hover:bg-[#193768]"
              >
                Bulan Ini
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="report-search-q"
              className="block text-[11px] font-semibold text-slate-300"
            >
              Filter Kata Kunci (Opsional)
            </label>
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                id="report-search-q"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari dept, kamar, kendaraan..."
                className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="report-sort-by"
              className="block text-[11px] font-semibold text-slate-300"
            >
              Urutkan (Sort By)
            </label>
            <select
              id="report-sort-by"
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as
                    | 'newest'
                    | 'oldest'
                    | 'name_asc'
                    | 'value_desc'
                    | 'status'
                )
              }
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white focus:outline-none focus:border-[#D4A853]"
            >
              <option value="newest">Terbaru</option>
              <option value="oldest">Terlama</option>
              <option value="name_asc">Nama / Dept / Unit (A–Z)</option>
              {(activeModule === 'fuel' || activeModule === 'car_log') && (
                <option value="value_desc">
                  {activeModule === 'fuel' ? 'Nominal Terbesar' : 'KM Terbesar'}
                </option>
              )}
              {(activeModule === 'offer_handle' ||
                activeModule === 'work_order' ||
                activeModule === 'car_log') && (
                <option value="status">Status / Arah</option>
              )}
            </select>
          </div>

          {(activeModule === 'offer_handle' || activeModule === 'work_order') && (
            <div className="space-y-1">
              <label
                htmlFor="report-status-filter"
                className="block text-[11px] font-semibold text-slate-300"
              >
                Filter Status
              </label>
              <select
                id="report-status-filter"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as 'all' | 'pending' | 'in_progress' | 'done'
                  )
                }
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white focus:outline-none focus:border-[#D4A853]"
              >
                <option value="all">Semua Status</option>
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="done">Done</option>
              </select>
            </div>
          )}
        </div>
      </section>

      {/* Printable Report Sheet */}
      <section
        className={`bg-[#0E2242] print:bg-white border border-[#1E3A63] rounded-2xl print:rounded-none overflow-hidden print:text-slate-900 ${
          activeModule === 'car_checklist'
            ? 'print:border-0'
            : 'print:border-slate-300'
        }`}
      >
        {/* Letterhead (hidden on print for Car Checklist because the official form includes its own Aston header) */}
        <div
          className={`px-4 sm:px-6 py-4 border-b border-[#1E3A63] print:border-slate-300 bg-[#071122] print:bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            activeModule === 'car_checklist' ? 'print:hidden' : ''
          }`}
        >
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#E7C675] print:text-slate-600">
              Aston Inn Mataram — Laporan Operasional
            </p>
            <h3 className="font-display text-base sm:text-lg font-bold text-white print:text-slate-900">
              Laporan {activeLabel}
            </h3>
            <p className="text-xs text-slate-300 print:text-slate-700 mt-0.5 tabular-nums">
              Periode:{' '}
              <strong>
                {formatDateRangeLabel(normalizedRange.start, normalizedRange.end)}
              </strong>{' '}
              (WITA)
            </p>
          </div>
          <div className="text-[11px] text-slate-300 print:text-slate-700 sm:text-right tabular-nums">
            <p>
              Dicetak oleh: <strong>{operatorName}</strong>
            </p>
            <p>Waktu cetak: {formatDateTime(new Date().toISOString())}</p>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div
          className={`grid grid-cols-3 border-b border-[#1E3A63] print:border-slate-300 divide-x divide-[#1E3A63] print:divide-slate-300 ${
            activeModule === 'car_checklist' ? 'print:hidden' : ''
          }`}
        >
          {summaryCards.map((card) => (
            <div key={card.label} className="px-4 py-3">
              <p className="text-[11px] text-slate-400 print:text-slate-600">
                {card.label}
              </p>
              <p className="text-sm sm:text-base font-bold text-white print:text-slate-900 tabular-nums mt-0.5">
                {card.value}
              </p>
            </div>
          ))}
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto print:overflow-visible">
          {activeModule === 'fuel' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#071122] print:bg-slate-100 text-slate-300 print:text-slate-800 border-b border-[#1E3A63] print:border-slate-300">
                  <th className="py-2.5 px-3 font-semibold">Tanggal</th>
                  <th className="py-2.5 px-3 font-semibold">Kendaraan</th>
                  <th className="py-2.5 px-3 font-semibold">BBM</th>
                  <th className="py-2.5 px-3 font-semibold">KM Awal → Akhir</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Liter</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Nominal</th>
                  <th className="py-2.5 px-3 font-semibold">Lokasi GPS</th>
                  <th className="py-2.5 px-3 font-semibold">Petugas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63] print:divide-slate-200">
                {filteredFuel.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-6 px-4 text-center text-slate-400 print:text-slate-500"
                    >
                      Tidak ada data pengisian BBM pada rentang tanggal ini.
                    </td>
                  </tr>
                ) : (
                  filteredFuel.map((row) => (
                    <tr key={row.id} className="align-top">
                      <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-200 print:text-slate-900">
                        {formatDateTime(row.submittedAt)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-100 print:text-slate-900">
                        <div className="font-semibold">{row.vehicleName}</div>
                        {row.plateNumber && (
                          <div className="text-[11px] text-slate-400 print:text-slate-600">
                            {row.plateNumber}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 print:text-slate-900">
                        {row.fuelTypeName}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-200 print:text-slate-900">
                        {row.previousKm.toLocaleString('id-ID')} →{' '}
                        {row.currentKm.toLocaleString('id-ID')} km
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums text-slate-100 print:text-slate-900">
                        {row.liters.toFixed(2)} L
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums font-semibold text-[#E7C675] print:text-slate-900">
                        {formatRupiah(row.totalAmountIdr)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300 print:text-slate-700 max-w-[180px]">
                        {row.locationLabel || '-'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 print:text-slate-900">
                        {row.operatorName}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeModule === 'car_log' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#071122] print:bg-slate-100 text-slate-300 print:text-slate-800 border-b border-[#1E3A63] print:border-slate-300">
                  <th className="py-2.5 px-3 font-semibold">Tanggal</th>
                  <th className="py-2.5 px-3 font-semibold">Kendaraan</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">KM Awal → Kini</th>
                  <th className="py-2.5 px-3 font-semibold">Pengguna</th>
                  <th className="py-2.5 px-3 font-semibold">Departemen</th>
                  <th className="py-2.5 px-3 font-semibold">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63] print:divide-slate-200">
                {filteredCarLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-6 px-4 text-center text-slate-400 print:text-slate-500"
                    >
                      Tidak ada catatan Car Log pada rentang tanggal ini.
                    </td>
                  </tr>
                ) : (
                  filteredCarLogs.map((row) => (
                    <tr key={row.id} className="align-top">
                      <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-200 print:text-slate-900">
                        {formatDateTime(row.submittedAt)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-100 print:text-slate-900">
                        <div className="font-semibold">{row.vehicleName}</div>
                        {row.plateNumber && (
                          <div className="text-[11px] text-slate-400 print:text-slate-600">
                            {row.plateNumber}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-[#E7C675] print:text-slate-900">
                        {row.direction}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-200 print:text-slate-900">
                        {row.previousKm.toLocaleString('id-ID')} →{' '}
                        {row.currentKm.toLocaleString('id-ID')} km
                      </td>
                      <td className="py-2.5 px-3 text-slate-100 print:text-slate-900">
                        {row.driverName}
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 print:text-slate-900">
                        {row.department}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300 print:text-slate-700">
                        {row.notes || '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeModule === 'car_checklist' && (
            <div className="space-y-3">
              {checklistPlateMatrix.plates.length > 0 && (
                <div className="print:hidden grid grid-cols-2 sm:grid-cols-4 gap-2 px-3 pt-3 sm:px-4">
                  {checklistPlateMatrix.plates.map((plate, idx) => {
                    const dates = checklistPlateMatrix.columns[idx] ?? [];
                    return (
                      <div
                        key={plate}
                        className="rounded-xl border border-[#1E3A63] bg-[#071122] px-3 py-2"
                      >
                        <div className="text-[11px] font-bold text-[#E7C675]">
                          {plate}
                        </div>
                        <div className="text-[11px] text-slate-300 tabular-nums">
                          {dates.length > 0
                            ? `Terakhir: ${dates[0]} (${dates.length}x)`
                            : 'Belum dicek'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <CarChecklistSheetReport checklists={filteredCarChecklists} />
            </div>
          )}

          {activeModule === 'offer_handle' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#071122] print:bg-slate-100 text-slate-300 print:text-slate-800 border-b border-[#1E3A63] print:border-slate-300">
                  <th className="py-2.5 px-3 font-semibold">Tanggal</th>
                  <th className="py-2.5 px-3 font-semibold">Kamar / Tamu</th>
                  <th className="py-2.5 px-3 font-semibold">Kategori &amp; Dept</th>
                  <th className="py-2.5 px-3 font-semibold">Prioritas</th>
                  <th className="py-2.5 px-3 font-semibold">Detail Permintaan</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Pelapor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63] print:divide-slate-200">
                {filteredOffers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-6 px-4 text-center text-slate-400 print:text-slate-500"
                    >
                      Tidak ada Offer Handle pada rentang tanggal ini.
                    </td>
                  </tr>
                ) : (
                  filteredOffers.map((row) => (
                    <tr key={row.id} className="align-top">
                      <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-200 print:text-slate-900">
                        {formatDateTime(row.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-100 print:text-slate-900 font-semibold">
                        {[
                          row.roomNumber ? `Kamar ${row.roomNumber}` : '',
                          row.guestName,
                        ]
                          .filter(Boolean)
                          .join(' · ') || '-'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 print:text-slate-900">
                        <div>{row.category}</div>
                        <div className="text-[11px] text-slate-400 print:text-slate-600">
                          {row.department}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 print:text-slate-900">
                        {row.priority}
                      </td>
                      <td className="py-2.5 px-3 text-slate-100 print:text-slate-900 max-w-xs">
                        {row.detail}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-[#E7C675] print:text-slate-900">
                        {formatStatusLabel(row.status)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 print:text-slate-900">
                        {row.createdByName}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeModule === 'work_order' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#071122] print:bg-slate-100 text-slate-300 print:text-slate-800 border-b border-[#1E3A63] print:border-slate-300">
                  <th className="py-2.5 px-3 font-semibold">Tanggal</th>
                  <th className="py-2.5 px-3 font-semibold">Lokasi / Judul</th>
                  <th className="py-2.5 px-3 font-semibold">Dept. Tujuan</th>
                  <th className="py-2.5 px-3 font-semibold">Prioritas</th>
                  <th className="py-2.5 px-3 font-semibold">Detail Pekerjaan</th>
                  <th className="py-2.5 px-3 font-semibold">Foto</th>
                  <th className="py-2.5 px-3 font-semibold">Status &amp; Catatan</th>
                  <th className="py-2.5 px-3 font-semibold">Pembuat Order</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3A63] print:divide-slate-200">
                {filteredWorkOrders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-6 px-4 text-center text-slate-400 print:text-slate-500"
                    >
                      Tidak ada WO pada rentang tanggal ini.
                    </td>
                  </tr>
                ) : (
                  filteredWorkOrders.map((row) => (
                    <tr key={row.id} className="align-top">
                      <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-200 print:text-slate-900">
                        {formatDateTime(row.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-100 print:text-slate-900">
                        <div className="font-semibold">
                          {row.roomNumber || row.title || '-'}
                        </div>
                        {row.roomNumber && row.title && (
                          <div className="text-[11px] text-slate-400 print:text-slate-600">
                            {row.title}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 print:text-slate-900">
                        <div className="font-semibold">{row.department}</div>
                        <div className="text-[11px] text-slate-400 print:text-slate-600">
                          {row.category}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 print:text-slate-900">
                        {row.priority}
                      </td>
                      <td className="py-2.5 px-3 text-slate-100 print:text-slate-900 max-w-xs">
                        {row.detail}
                      </td>
                      <td className="py-2.5 px-3 text-slate-100 print:text-slate-900">
                        {row.photoDataUrl ||
                        row.progressPhotoDataUrl ||
                        row.donePhotoDataUrl ? (
                          <div className="flex flex-wrap gap-1.5">
                            {row.photoDataUrl && (
                              <div className="flex flex-col items-start gap-0.5">
                                <img
                                  src={row.photoDataUrl}
                                  alt="Foto laporan WO"
                                  className="w-16 h-16 rounded-lg object-cover border border-[#254578] print:border-slate-300"
                                />
                                <span className="text-[9px] text-slate-400 print:text-slate-600">
                                  Laporan
                                </span>
                              </div>
                            )}
                            {row.progressPhotoDataUrl && (
                              <div className="flex flex-col items-start gap-0.5">
                                <img
                                  src={row.progressPhotoDataUrl}
                                  alt="Foto proses WO"
                                  className="w-16 h-16 rounded-lg object-cover border border-amber-400/40 print:border-slate-300"
                                />
                                <span className="text-[9px] text-amber-300 print:text-slate-600">
                                  Proses
                                </span>
                              </div>
                            )}
                            {row.donePhotoDataUrl && (
                              <div className="flex flex-col items-start gap-0.5">
                                <img
                                  src={row.donePhotoDataUrl}
                                  alt="Foto selesai WO"
                                  className="w-16 h-16 rounded-lg object-cover border border-emerald-400/40 print:border-slate-300"
                                />
                                <span className="text-[9px] text-emerald-300 print:text-slate-600">
                                  Selesai
                                </span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-500 print:text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-100 print:text-slate-900">
                        <div className="font-bold text-[#E7C675] print:text-slate-900">
                          {formatStatusLabel(row.status)}
                        </div>
                        {row.statusNote && (
                          <div className="text-[11px] text-slate-300 print:text-slate-600">
                            {row.statusNote}
                          </div>
                        )}
                        {row.updatedByName && (
                          <div className="text-[11px] text-slate-400 print:text-slate-500">
                            Oleh {row.updatedByName}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 print:text-slate-900">
                        <div>{row.createdByName}</div>
                        <div className="text-[11px] text-slate-400 print:text-slate-600">
                          {row.createdByDepartment}
                        </div>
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
