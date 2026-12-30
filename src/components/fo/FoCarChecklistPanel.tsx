import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Save,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  connectGoogleDriveWithPopup,
  getInMemoryDriveAccessToken,
} from '../../services/authClient';
import { ReportDatePicker } from '../common/ReportDatePicker';
import {
  createCarChecklist,
  deleteCarChecklist,
  getWitaDateString,
  getWitaMonthStartDateString,
  type FoCarCheckTimeSlot,
  type FoCarChecklist,
  type FoCarChecklistItems,
  type FoCarChecklistValue,
  type FoFuelMeterLevel,
  type FoStateResponse,
  type FoVehicle,
} from '../../services/foClient';
import { uploadCarChecklistPhotoToGoogleDrive } from '../../services/googleDriveFoService';
import { GoogleDriveAuthExpiredError } from '../../services/googleDriveSignageService';

export interface CarChecklistItemDef {
  key: keyof FoCarChecklistItems;
  label: string;
  csvHeader: string;
}

export interface CarChecklistSectionDef {
  title: string;
  items: CarChecklistItemDef[];
}

export const CAR_CHECKLIST_SECTIONS: CarChecklistSectionDef[] = [
  {
    title: 'Body Check',
    items: [
      { key: 'bodyInside', label: 'Inside', csvHeader: 'Body Check (Inside)' },
      { key: 'bodyOutside', label: 'Outside', csvHeader: 'Body Check (Outside)' },
    ],
  },
  {
    title: 'Water',
    items: [
      { key: 'waterAccu', label: 'Accu', csvHeader: 'Water (Accu)' },
      { key: 'waterRadiator', label: 'Radiator', csvHeader: 'Water (Radiator)' },
      {
        key: 'waterWasherGlass',
        label: 'Washer Glass',
        csvHeader: 'Water (Washer Glass)',
      },
    ],
  },
  {
    title: 'Oil',
    items: [
      { key: 'oilEngine', label: 'Engine', csvHeader: 'Oil (Engine)' },
      {
        key: 'oilPowerSteering',
        label: 'Power Steering',
        csvHeader: 'Oil (Power Steering)',
      },
      { key: 'oilBreak', label: 'Break', csvHeader: 'Oil (Break)' },
    ],
  },
  {
    title: 'Tire Condition',
    items: [
      { key: 'tireWheel', label: 'Wheel', csvHeader: 'Tire Condition (Wheel)' },
      {
        key: 'tireSpareWheel',
        label: 'Spare Wheel',
        csvHeader: 'Tire Condition (Spare Wheel)',
      },
    ],
  },
  {
    title: 'Lamp',
    items: [
      { key: 'lampMain', label: 'Main Lamp', csvHeader: 'Lamp (Main Lamp)' },
      {
        key: 'lampSignLR',
        label: 'Sign Lamp L&R',
        csvHeader: 'Lamp (Sign Lamp L&R)',
      },
      { key: 'lampBreak', label: 'Break Lamp', csvHeader: 'Lamp (Break Lamp)' },
      { key: 'lampFog', label: 'Fog Lamp', csvHeader: 'Lamp (Fog Lamp)' },
    ],
  },
  {
    title: 'Accessories / Doc',
    items: [
      { key: 'accStnk', label: 'STNK', csvHeader: 'Accessories / Doc (STNK)' },
      {
        key: 'accKmReport',
        label: 'KM Report',
        csvHeader: 'Accessories / Doc (KM Report)',
      },
      {
        key: 'accTapeRadio',
        label: 'Tape Radio',
        csvHeader: 'Accessories / Doc (Tape Radio)',
      },
      {
        key: 'accAirFreshener',
        label: 'Air Freshener',
        csvHeader: 'Accessories / Doc (Air Freshener)',
      },
      {
        key: 'accTriangle',
        label: 'Triangle',
        csvHeader: 'Accessories / Doc (Triangle)',
      },
      {
        key: 'accUmbrella',
        label: 'Umbrella',
        csvHeader: 'Accessories / Doc (Umbrella)',
      },
      {
        key: 'accKanebo',
        label: 'Kanebo',
        csvHeader: 'Accessories / Doc (Kanebo)',
      },
      { key: 'accSapu', label: 'Sapu', csvHeader: 'Accessories / Doc (Sapu)' },
      {
        key: 'accTrash',
        label: 'Trash',
        csvHeader: 'Accessories / Doc (Trash)',
      },
    ],
  },
  {
    title: 'Tool Kit',
    items: [
      {
        key: 'toolHydrolicKey',
        label: 'Hydrolic & Key',
        csvHeader: 'Tool Kit (Hydrolic & Key)',
      },
      {
        key: 'toolKunciPas10',
        label: 'Kunci Pas 10',
        csvHeader: 'Tool Kit (Kunci Pas 10)',
      },
      {
        key: 'toolKunciPas12',
        label: 'Kunci Pas 12',
        csvHeader: 'Tool Kit (Kunci Pas 12)',
      },
      { key: 'toolBox', label: 'Box', csvHeader: 'Tool Kit (Box)' },
      {
        key: 'toolObeng',
        label: 'Obeng + / -',
        csvHeader: 'Tool Kit (Obeng + / -)',
      },
    ],
  },
];

export const FLAT_CAR_CHECKLIST_ITEMS: CarChecklistItemDef[] =
  CAR_CHECKLIST_SECTIONS.flatMap((sec) => sec.items);

export const ALL_CAR_CHECKLIST_COLUMNS: string[] = [
  'Timestamp',
  'Date',
  'Time Check',
  'Plat Number',
  'Car Type:',
  'Last Service (KM)',
  'Next Service (KM)',
  'Actual KM',
  'Replacement',
  'Fuel Meter',
  ...FLAT_CAR_CHECKLIST_ITEMS.map((item) => item.csvHeader),
  'Note',
  'Picture',
];

const FUEL_METER_LEVELS: FoFuelMeterLevel[] = ['E', '1/4', '1/2', '3/4', 'F'];
const TIME_SLOTS: FoCarCheckTimeSlot[] = ['Morning', 'Afternoon', 'Night'];
const CHECKLIST_VALUES: FoCarChecklistValue[] = ['Good', 'Poor', 'Add'];

export function createDefaultCarChecklistItems(): FoCarChecklistItems {
  return {
    bodyInside: 'Good',
    bodyOutside: 'Good',
    waterAccu: 'Good',
    waterRadiator: 'Good',
    waterWasherGlass: 'Good',
    oilEngine: 'Good',
    oilPowerSteering: 'Good',
    oilBreak: 'Good',
    tireWheel: 'Good',
    tireSpareWheel: 'Good',
    lampMain: 'Good',
    lampSignLR: 'Good',
    lampBreak: 'Good',
    lampFog: 'Good',
    accStnk: 'Good',
    accKmReport: 'Good',
    accTapeRadio: 'Good',
    accAirFreshener: 'Good',
    accTriangle: 'Good',
    accUmbrella: 'Good',
    accKanebo: 'Good',
    accSapu: 'Good',
    accTrash: 'Good',
    toolHydrolicKey: 'Good',
    toolKunciPas10: 'Good',
    toolKunciPas12: 'Good',
    toolBox: 'Good',
    toolObeng: 'Good',
  };
}

function detectWitaTimeSlot(nowMs = Date.now()): FoCarCheckTimeSlot {
  const shifted = new Date(nowMs + 8 * 60 * 60 * 1000);
  const hour = shifted.getUTCHours();
  if (hour >= 5 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 18) return 'Afternoon';
  return 'Night';
}

export function formatChecklistCsvTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  const shifted = new Date((Number.isNaN(ms) ? Date.now() : ms) + 8 * 60 * 60 * 1000);
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const year = shifted.getUTCFullYear();
  const h = shifted.getUTCHours();
  const m = String(shifted.getUTCMinutes()).padStart(2, '0');
  const s = String(shifted.getUTCSeconds()).padStart(2, '0');
  return `${month}/${day}/${year} ${h}:${m}:${s}`;
}

export function formatChecklistCsvDate(
  checkDate: string,
  fallbackIso?: string
): string {
  const raw = checkDate || (fallbackIso ? getWitaDateString(fallbackIso) : '');
  const parts = raw.split('-');
  if (parts.length === 3) {
    const year = Number(parts[0]);
    const month = Number(parts[1]);
    const day = Number(parts[2]);
    if (year && month && day) {
      return `${month}/${day}/${year}`;
    }
  }
  return raw || '-';
}

export function carChecklistToCsvRow40(
  row: FoCarChecklist
): Array<string | number> {
  return [
    formatChecklistCsvTimestamp(row.submittedAt),
    formatChecklistCsvDate(row.checkDate, row.submittedAt),
    row.timeCheck,
    row.plateNumber,
    row.carType,
    row.lastServiceKm,
    row.nextServiceKm,
    row.actualKm,
    row.replacement || 'Tidak ada',
    row.fuelMeter,
    ...FLAT_CAR_CHECKLIST_ITEMS.map((item) => row.items[item.key] || 'Good'),
    row.note || '',
    row.pictureDriveUrl || '',
  ];
}

export function buildPlateDateMatrix(
  checklists: FoCarChecklist[],
  vehicles: FoVehicle[]
): { plates: string[]; columns: string[][] } {
  const plateOrder: string[] = [];
  const seen = new Set<string>();

  for (const v of vehicles) {
    const plate = (v.plateNumber || v.name).trim();
    if (!plate) continue;
    const key = plate.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    plateOrder.push(plate);
  }
  for (const c of checklists) {
    const plate = (c.plateNumber || c.carType).trim();
    if (!plate) continue;
    const key = plate.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    plateOrder.push(plate);
  }

  const columns = plateOrder.map((plate) => {
    const plateUpper = plate.toUpperCase();
    const dates = checklists
      .filter((c) => (c.plateNumber || c.carType).trim().toUpperCase() === plateUpper)
      .slice()
      .sort((a, b) => b.checkDate.localeCompare(a.checkDate) || b.submittedAt.localeCompare(a.submittedAt))
      .map((c) => formatChecklistCsvDate(c.checkDate, c.submittedAt));
    return dates;
  });

  return { plates: plateOrder, columns };
}

function escapeCsvCell(value: string | number | undefined | null): string {
  const str = value == null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCarChecklistCsvString(
  checklists: FoCarChecklist[],
  vehicles: FoVehicle[]
): string {
  const { plates, columns } = buildPlateDateMatrix(checklists, vehicles);
  const headerRow = [...ALL_CAR_CHECKLIST_COLUMNS, 'Column 41', ...plates];
  const subHeaderDatesCount = Math.max(
    checklists.length,
    ...columns.map((col) => col.length + 1),
    1
  );

  const lines: string[] = [headerRow.map(escapeCsvCell).join(',')];

  for (let i = 0; i < subHeaderDatesCount; i++) {
    const baseCols =
      i < checklists.length
        ? carChecklistToCsvRow40(checklists[i])
        : new Array<string>(ALL_CAR_CHECKLIST_COLUMNS.length).fill('');
    const spacer = '';
    const plateCols =
      i === 0
        ? plates.map(() => 'Date')
        : plates.map((_, idx) => columns[idx]?.[i - 1] ?? '');
    lines.push([...baseCols, spacer, ...plateCols].map(escapeCsvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

interface FoCarChecklistPanelProps {
  vehicles: FoVehicle[];
  checklists: FoCarChecklist[];
  operatorName: string;
  onStateUpdated: (nextState: FoStateResponse) => void;
  onOpenReportsTab?: () => void;
}

export const FoCarChecklistPanel: React.FC<FoCarChecklistPanelProps> = ({
  vehicles,
  checklists,
  operatorName,
  onStateUpdated,
  onOpenReportsTab,
}) => {
  const [vehicleId, setVehicleId] = useState('');
  const [checkDate, setCheckDate] = useState(() => getWitaDateString());
  const [timeCheck, setTimeCheck] = useState<FoCarCheckTimeSlot>(() =>
    detectWitaTimeSlot()
  );
  const [lastServiceKm, setLastServiceKm] = useState('');
  const [nextServiceKm, setNextServiceKm] = useState('');
  const [actualKm, setActualKm] = useState('');
  const [replacement, setReplacement] = useState('Tidak ada');
  const [fuelMeter, setFuelMeter] = useState<FoFuelMeterLevel>('1/2');
  const [items, setItems] = useState<FoCarChecklistItems>(() =>
    createDefaultCarChecklistItems()
  );
  const [note, setNote] = useState('');

  // Optional Photo upload to Drive
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [uploadedPhoto, setUploadedPhoto] = useState<{
    fileId: string;
    fileName: string;
    previewUrl: string;
  } | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Report & History filters
  const [filterStartDate, setFilterStartDate] = useState(() =>
    getWitaMonthStartDateString()
  );
  const [filterEndDate, setFilterEndDate] = useState(() => getWitaDateString());
  const [filterPlate, setFilterPlate] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (vehicles.length === 0) return;
    if (!vehicleId || !vehicles.some((v) => v.id === vehicleId)) {
      setVehicleId(vehicles[0].id);
    }
  }, [vehicleId, vehicles]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === vehicleId) ?? vehicles[0] ?? null,
    [vehicleId, vehicles]
  );

  // Sync Last Service / Next Service / Actual KM suggestion when changing Plat Number
  useEffect(() => {
    if (!selectedVehicle) return;
    const prevCheck = checklists.find((c) => c.vehicleId === selectedVehicle.id);
    const defaultLast = prevCheck?.lastServiceKm ?? selectedVehicle.initialKm;
    const defaultNext = prevCheck?.nextServiceKm ?? defaultLast + 10000;
    setLastServiceKm(String(defaultLast));
    setNextServiceKm(String(defaultNext));
    setActualKm(String(selectedVehicle.lastKm));
  }, [selectedVehicle?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
      }
    };
  }, [photoPreviewUrl]);

  const counts = useMemo(() => {
    const vals = Object.values(items) as FoCarChecklistValue[];
    return {
      good: vals.filter((v) => v === 'Good').length,
      poor: vals.filter((v) => v === 'Poor').length,
      add: vals.filter((v) => v === 'Add').length,
    };
  }, [items]);

  const handleSetAllGood = () => {
    setItems(createDefaultCarChecklistItems());
  };

  const handleItemChange = (
    key: keyof FoCarChecklistItems,
    value: FoCarChecklistValue
  ) => {
    setItems((prev) => ({ ...prev, [key]: value }));
  };

  const handleSelectPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
    setUploadedPhoto(null);
    setError(null);
  };

  const uploadPhotoNow = async (
    fileToUpload: File
  ): Promise<{ fileId: string; fileName: string; previewUrl: string }> => {
    let token = getInMemoryDriveAccessToken();
    if (!token) {
      token = await connectGoogleDriveWithPopup();
    }
    try {
      return await uploadCarChecklistPhotoToGoogleDrive(fileToUpload, token, {
        plateNumber: selectedVehicle?.plateNumber,
        carType: selectedVehicle?.name,
      });
    } catch (err) {
      if (err instanceof GoogleDriveAuthExpiredError) {
        const freshToken = await connectGoogleDriveWithPopup();
        return await uploadCarChecklistPhotoToGoogleDrive(
          fileToUpload,
          freshToken,
          {
            plateNumber: selectedVehicle?.plateNumber,
            carType: selectedVehicle?.name,
          }
        );
      }
      throw err;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) {
      setError(
        'Belum ada kendaraan yang disetup oleh IT di Pengaturan FO.'
      );
      return;
    }
    const numActualKm = Number(actualKm);
    if (!Number.isFinite(numActualKm) || numActualKm < 0) {
      setError('Actual KM wajib diisi dengan angka yang valid.');
      return;
    }

    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      let photoMeta = uploadedPhoto;
      if (photoFile && !photoMeta) {
        setUploadingPhoto(true);
        try {
          photoMeta = await uploadPhotoNow(photoFile);
          setUploadedPhoto(photoMeta);
        } finally {
          setUploadingPhoto(false);
        }
      }

      const { state: nextState, checklist } = await createCarChecklist({
        vehicleId: selectedVehicle.id,
        checkDate,
        timeCheck,
        lastServiceKm: Number(lastServiceKm) || 0,
        nextServiceKm: Number(nextServiceKm) || 0,
        actualKm: numActualKm,
        replacement: replacement.trim() || 'Tidak ada',
        fuelMeter,
        items,
        note: note.trim() || undefined,
        pictureDriveFileId: photoMeta?.fileId,
        pictureDriveUrl: photoMeta?.previewUrl,
        pictureFileName: photoMeta?.fileName,
      });

      onStateUpdated(nextState);
      setNote('');
      setReplacement('Tidak ada');
      setPhotoFile(null);
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
        setPhotoPreviewUrl(null);
      }
      setUploadedPhoto(null);
      setItems(createDefaultCarChecklistItems());
      setSuccessMsg(
        `Car Checklist ${checklist.plateNumber} (${checklist.carType}) tersimpan & tersinkron.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan Car Checklist.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setError(null);
    try {
      const nextState = await deleteCarChecklist(id);
      onStateUpdated(nextState);
      setConfirmDeleteId(null);
      if (expandedId === id) setExpandedId(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menghapus Car Checklist.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const plateFilterOptions = useMemo(() => {
    const set = new Set<string>();
    vehicles.forEach((v) => {
      const p = (v.plateNumber || v.name).trim();
      if (p) set.add(p);
    });
    checklists.forEach((c) => {
      const p = (c.plateNumber || c.carType).trim();
      if (p) set.add(p);
    });
    return Array.from(set);
  }, [checklists, vehicles]);

  const filteredChecklists = useMemo(() => {
    const start =
      filterStartDate && filterEndDate && filterStartDate > filterEndDate
        ? filterEndDate
        : filterStartDate;
    const end =
      filterStartDate && filterEndDate && filterStartDate > filterEndDate
        ? filterStartDate
        : filterEndDate;

    return checklists.filter((row) => {
      const rowDate = row.checkDate || getWitaDateString(row.submittedAt);
      if (start && rowDate < start) return false;
      if (end && rowDate > end) return false;
      if (
        filterPlate !== 'all' &&
        row.plateNumber.trim().toUpperCase() !== filterPlate.trim().toUpperCase()
      ) {
        return false;
      }
      return true;
    });
  }, [checklists, filterEndDate, filterPlate, filterStartDate]);

  const plateDateSummary = useMemo(
    () => buildPlateDateMatrix(filteredChecklists, vehicles),
    [filteredChecklists, vehicles]
  );

  const handleDownloadCsv = () => {
    const csv = buildCarChecklistCsvString(filteredChecklists, vehicles);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CAR_CHECKLIST_${filterStartDate || 'all'}_to_${filterEndDate || 'now'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-400/35 bg-red-500/15 p-3.5 text-xs sm:text-sm text-red-200 flex items-center gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-400/35 bg-emerald-500/15 p-3.5 text-xs sm:text-sm text-emerald-200 flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* FORM CHECKLIST */}
      <form
        onSubmit={handleSubmit}
        className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-6 space-y-5 min-w-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A63] pb-3">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-white">
              Car Checklist
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Default semua item <strong className="text-emerald-300">Good</strong> — cukup ubah item yang <strong className="text-red-300">Poor</strong> atau <strong className="text-amber-300">Add</strong>. Nopol sinkron dengan Pengaturan FO.
            </p>
          </div>
          <span className="text-xs text-[#E7C675] font-semibold">
            Petugas: {operatorName}
          </span>
        </div>

        {vehicles.length === 0 ? (
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/15 p-4 text-xs text-amber-100">
            Belum ada data kendaraan / nopol. Minta tim IT menambahkan daftar kendaraan di tab Pengaturan FO.
          </div>
        ) : (
          <>
            {/* Baris 1: Plat Number, Car Type (auto), Tanggal, Time Check */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="chk-plat-select"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Plat Number (Setup IT)
                </label>
                <select
                  id="chk-plat-select"
                  value={selectedVehicle?.id || ''}
                  onChange={(e) => setVehicleId(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm font-semibold text-white focus:outline-none focus:border-[#D4A853]"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plateNumber || v.name} — {v.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-300">
                  Car Type (Otomatis)
                </span>
                <div className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#1E3A63] bg-[#071122] text-sm font-bold text-[#E7C675] flex items-center truncate">
                  {selectedVehicle?.name || '-'}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="chk-date"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Date
                </label>
                <input
                  id="chk-date"
                  type="date"
                  required
                  value={checkDate}
                  onChange={(e) => setCheckDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white tabular-nums focus:outline-none focus:border-[#D4A853]"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-300">
                  Time Check
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {TIME_SLOTS.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setTimeCheck(slot)}
                      className={`min-h-[44px] px-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        timeCheck === slot
                          ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                          : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Baris 2: Actual KM, Last Service, Next Service, Fuel Meter, Replacement */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="chk-actual-km"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Actual KM
                </label>
                <input
                  id="chk-actual-km"
                  type="number"
                  min={0}
                  required
                  value={actualKm}
                  onChange={(e) => setActualKm(e.target.value)}
                  placeholder={`Terakhir ${selectedVehicle?.lastKm ?? 0}`}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm font-bold text-white tabular-nums focus:outline-none focus:border-[#D4A853]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="chk-last-svc"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Last Service (KM)
                </label>
                <input
                  id="chk-last-svc"
                  type="number"
                  min={0}
                  required
                  value={lastServiceKm}
                  onChange={(e) => setLastServiceKm(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white tabular-nums focus:outline-none focus:border-[#D4A853]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <label
                    htmlFor="chk-next-svc"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Next Service (KM)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const base = Number(lastServiceKm) || 0;
                      setNextServiceKm(String(base + 10000));
                    }}
                    className="text-[11px] font-semibold text-[#E7C675] hover:underline cursor-pointer"
                  >
                    +10rb KM
                  </button>
                </div>
                <input
                  id="chk-next-svc"
                  type="number"
                  min={0}
                  required
                  value={nextServiceKm}
                  onChange={(e) => setNextServiceKm(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white tabular-nums focus:outline-none focus:border-[#D4A853]"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-300">
                  Fuel Meter
                </span>
                <div className="grid grid-cols-5 gap-1">
                  {FUEL_METER_LEVELS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setFuelMeter(lvl)}
                      className={`min-h-[44px] rounded-xl text-xs font-bold border transition-colors cursor-pointer tabular-nums ${
                        fuelMeter === lvl
                          ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                          : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="chk-replacement"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Replacement
                </label>
                <input
                  id="chk-replacement"
                  type="text"
                  value={replacement}
                  onChange={(e) => setReplacement(e.target.value)}
                  placeholder="Tidak ada"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
              </div>
            </div>

            {/* Bar Status + Reset Semua Good */}
            <div className="rounded-xl border border-[#1E3A63] bg-[#071122] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                <span className="font-semibold text-emerald-300">
                  Good: {counts.good}
                </span>
                <span className="font-semibold text-red-300">
                  Poor: {counts.poor}
                </span>
                <span className="font-semibold text-amber-300">
                  Add: {counts.add}
                </span>
              </div>
              <button
                type="button"
                onClick={handleSetAllGood}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-bold text-emerald-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Set Semua Good</span>
              </button>
            </div>

            {/* 7 Grup Item Checklist (28 item) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {CAR_CHECKLIST_SECTIONS.map((section) => (
                <div
                  key={section.title}
                  className="rounded-xl border border-[#1E3A63] bg-[#071122]/80 overflow-hidden"
                >
                  <div className="px-3.5 py-2 border-b border-[#1E3A63] bg-[#0A1933] flex items-center justify-between">
                    <span className="text-xs font-bold text-[#E7C675] flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5" />
                      <span>{section.title}</span>
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {section.items.length} item
                    </span>
                  </div>
                  <div className="divide-y divide-[#1E3A63]/70">
                    {section.items.map((item) => {
                      const val = items[item.key];
                      return (
                        <div
                          key={item.key}
                          className="px-3.5 py-2 flex items-center justify-between gap-2"
                        >
                          <span className="text-xs font-medium text-slate-100 truncate">
                            {item.label}
                          </span>
                          <div className="inline-flex items-center gap-1 shrink-0">
                            {CHECKLIST_VALUES.map((opt) => {
                              const active = val === opt;
                              const activeClass =
                                opt === 'Good'
                                  ? 'bg-emerald-500 border-emerald-500 text-[#04120B]'
                                  : opt === 'Poor'
                                    ? 'bg-red-500 border-red-500 text-white'
                                    : 'bg-amber-400 border-amber-400 text-[#1A1000]';
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => handleItemChange(item.key, opt)}
                                  className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                                    active
                                      ? activeClass
                                      : 'bg-[#132B52] border-[#254578] text-slate-300 hover:text-white'
                                  }`}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Note & Optional Picture */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="chk-note"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Note / Catatan Kondisi
                </label>
                <textarea
                  id="chk-note"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Contoh: Mobil dalam kondisi aman / lecet bumper sudah dilaporkan..."
                  className="w-full px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-300">
                  Picture (Opsional · Tersimpan ke Google Drive)
                </span>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label
                    htmlFor="chk-photo-input"
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-[#E7C675]" />
                    <span>
                      {photoFile ? 'Ganti Foto Kendaraan' : 'Ambil / Pilih Foto'}
                    </span>
                  </label>
                  <input
                    id="chk-photo-input"
                    type="file"
                    accept="image/*"
                    onChange={handleSelectPhoto}
                    className="sr-only"
                  />

                  {photoPreviewUrl && (
                    <img
                      src={photoPreviewUrl}
                      alt="Pratinjau foto checklist"
                      className="w-11 h-11 rounded-lg object-cover border border-[#254578]"
                    />
                  )}
                  {photoFile && (
                    <span className="text-xs text-slate-300 truncate max-w-[180px]">
                      {photoFile.name}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-[#1E3A63] flex justify-end">
              <button
                type="submit"
                disabled={submitting || uploadingPhoto}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-60 text-[#081428] text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                {submitting || uploadingPhoto ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>
                  {uploadingPhoto
                    ? 'Mengunggah Foto...'
                    : submitting
                      ? 'Menyimpan...'
                      : 'Simpan Car Checklist'}
                </span>
              </button>
            </div>
          </>
        )}
      </form>

      {/* REPORT & HISTORY CAR CHECKLIST */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[#1E3A63] bg-[#071122] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                Report &amp; Riwayat Car Checklist ({filteredChecklists.length})
              </h3>
              <p className="text-xs text-slate-400">
                Format ekspor CSV &amp; laporan sesuai standar template 40 kolom + rekap tanggal per plat.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadCsv}
                disabled={filteredChecklists.length === 0}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-50 text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download CSV</span>
              </button>
              {onOpenReportsTab && (
                <button
                  type="button"
                  onClick={onOpenReportsTab}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-xs font-semibold text-[#E7C675] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>PDF / Excel / Print</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="flex items-center gap-2">
              <label
                htmlFor="chk-filter-start"
                className="text-[11px] text-slate-400 shrink-0"
              >
                Dari
              </label>
              <ReportDatePicker
                id="chk-filter-start"
                ariaLabel="Dari Tanggal Car Checklist"
                value={filterStartDate}
                dataDates={checklists.map(
                  (r) => r.checkDate || getWitaDateString(r.submittedAt)
                )}
                compact
                clearable
                placeholder="Semua awal"
                onChange={setFilterStartDate}
                className="w-full"
              />
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="chk-filter-end"
                className="text-[11px] text-slate-400 shrink-0"
              >
                Sampai
              </label>
              <ReportDatePicker
                id="chk-filter-end"
                ariaLabel="Sampai Tanggal Car Checklist"
                value={filterEndDate}
                dataDates={checklists.map(
                  (r) => r.checkDate || getWitaDateString(r.submittedAt)
                )}
                compact
                clearable
                placeholder="Semua akhir"
                onChange={setFilterEndDate}
                className="w-full"
              />
            </div>
            <select
              aria-label="Filter Plat Kendaraan"
              value={filterPlate}
              onChange={(e) => setFilterPlate(e.target.value)}
              className="w-full min-h-[38px] px-3 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-white"
            >
              <option value="all">Semua Plat Number</option>
              {plateFilterOptions.map((plate) => (
                <option key={plate} value={plate}>
                  {plate}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Rekap Tanggal Cek per Plat (seperti kolom kanan CSV) */}
        {plateDateSummary.plates.length > 0 && (
          <div className="px-4 sm:px-6 py-3 border-b border-[#1E3A63] bg-[#0A1933]/70">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Rekap Tanggal Cek per Plat Number
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {plateDateSummary.plates.map((plate, idx) => {
                const dates = plateDateSummary.columns[idx] ?? [];
                return (
                  <div
                    key={plate}
                    className="rounded-xl border border-[#1E3A63] bg-[#071122] px-3 py-2"
                  >
                    <div className="text-xs font-bold text-[#E7C675] truncate">
                      {plate}
                    </div>
                    <div className="text-[11px] text-slate-200 tabular-nums mt-0.5">
                      {dates.length > 0
                        ? `Terakhir: ${dates[0]} (${dates.length}x)`
                        : 'Belum dicek'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {filteredChecklists.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Belum ada catatan Car Checklist pada filter tanggal ini.
          </div>
        ) : (
          <div className="divide-y divide-[#1E3A63]">
            {filteredChecklists.map((row) => {
              const poorItems = FLAT_CAR_CHECKLIST_ITEMS.filter(
                (it) => row.items[it.key] === 'Poor'
              );
              const addItems = FLAT_CAR_CHECKLIST_ITEMS.filter(
                (it) => row.items[it.key] === 'Add'
              );
              const isExpanded = expandedId === row.id;

              return (
                <div key={row.id} className="p-4 sm:px-6 space-y-2.5">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs">
                        <span className="font-bold text-white">
                          {row.plateNumber}
                        </span>
                        <span aria-hidden="true" className="text-slate-500">
                          ·
                        </span>
                        <span className="text-[#E7C675] font-semibold">
                          {row.carType}
                        </span>
                        <span aria-hidden="true" className="text-slate-500">
                          ·
                        </span>
                        <span className="text-slate-200 tabular-nums">
                          {formatChecklistCsvDate(row.checkDate, row.submittedAt)} ({row.timeCheck})
                        </span>
                        <span aria-hidden="true" className="text-slate-500">
                          ·
                        </span>
                        <span className="text-slate-300 tabular-nums">
                          Fuel {row.fuelMeter}
                        </span>
                      </div>

                      <div className="text-xs text-slate-300 tabular-nums">
                        Actual KM: <strong className="text-white">{row.actualKm.toLocaleString('id-ID')}</strong>
                        {' · '}Last Svc: {row.lastServiceKm.toLocaleString('id-ID')}
                        {' · '}Next Svc: {row.nextServiceKm.toLocaleString('id-ID')}
                        {row.replacement && row.replacement !== 'Tidak ada'
                          ? ` · Replacement: ${row.replacement}`
                          : ''}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {poorItems.length === 0 && addItems.length === 0 ? (
                          <span className="text-emerald-300 font-semibold inline-flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" />
                            <span>Semua 28 item Good</span>
                          </span>
                        ) : (
                          <>
                            {poorItems.length > 0 && (
                              <span className="text-red-300 font-semibold">
                                Poor ({poorItems.length}):{' '}
                                {poorItems.map((i) => i.label).join(', ')}
                              </span>
                            )}
                            {addItems.length > 0 && (
                              <span className="text-amber-300 font-semibold">
                                Add ({addItems.length}):{' '}
                                {addItems.map((i) => i.label).join(', ')}
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      {row.note && (
                        <p className="text-xs text-slate-200 break-words">
                          Note: {row.note}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-400">
                        Dicek oleh {row.inspectorName}
                        {row.inspectorDepartment && row.inspectorDepartment !== '-'
                          ? ` (${row.inspectorDepartment})`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {row.pictureDriveUrl && (
                        <a
                          href={row.pictureDriveUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-semibold text-[#E7C675] inline-flex items-center gap-1.5"
                        >
                          <span>Foto Drive</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : row.id)
                        }
                        className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>{isExpanded ? 'Tutup' : '28 Item'}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {confirmDeleteId === row.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === row.id}
                            onClick={() => void handleDelete(row.id)}
                            className="min-h-[36px] px-3 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
                          >
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[36px] px-2.5 rounded-xl border border-[#254578] bg-[#132B52] text-xs text-slate-200 cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(row.id)}
                          aria-label="Hapus Car Checklist"
                          className="min-h-[36px] min-w-[36px] p-2 rounded-xl border border-[#254578] bg-[#132B52] text-slate-300 hover:text-red-300 hover:bg-red-500/20 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-[#1E3A63]">
                      {CAR_CHECKLIST_SECTIONS.map((sec) => (
                        <div
                          key={sec.title}
                          className="rounded-xl border border-[#1E3A63] bg-[#071122] p-2.5 space-y-1"
                        >
                          <div className="text-[11px] font-bold text-[#E7C675]">
                            {sec.title}
                          </div>
                          {sec.items.map((it) => {
                            const val = row.items[it.key];
                            const color =
                              val === 'Good'
                                ? 'text-emerald-300'
                                : val === 'Poor'
                                  ? 'text-red-300 font-bold'
                                  : 'text-amber-300 font-bold';
                            return (
                              <div
                                key={it.key}
                                className="flex items-center justify-between gap-2 text-[11px]"
                              >
                                <span className="text-slate-300 truncate">
                                  {it.label}
                                </span>
                                <span className={color}>{val}</span>
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
