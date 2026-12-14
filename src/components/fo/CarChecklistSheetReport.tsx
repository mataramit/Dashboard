import React from 'react';
import type { jsPDF as JsPdfType } from 'jspdf';
import type {
  FoCarChecklist,
  FoCarChecklistItems,
  FoCarCheckTimeSlot,
  FoFuelMeterLevel,
} from '../../services/foClient';
import { sanitizePdfText } from '../../utils/reportExporter';

export interface OfficialChecklistItemRow {
  key: keyof FoCarChecklistItems;
  label: string;
}

export interface OfficialChecklistGroup {
  no: number;
  title: string;
  items: OfficialChecklistItemRow[];
}

export const OFFICIAL_CAR_CHECKLIST_GROUPS: OfficialChecklistGroup[] = [
  {
    no: 1,
    title: 'Body Check',
    items: [
      { key: 'bodyInside', label: 'Inside (Dalam)' },
      { key: 'bodyOutside', label: 'Outside (Luar)' },
    ],
  },
  {
    no: 2,
    title: 'Water',
    items: [
      { key: 'waterAccu', label: 'Accu (Aki)' },
      { key: 'waterRadiator', label: 'Radiator' },
      { key: 'waterWasherGlass', label: 'Washer Glass' },
    ],
  },
  {
    no: 3,
    title: 'Oil',
    items: [
      { key: 'oilEngine', label: 'Engine' },
      { key: 'oilPowerSteering', label: 'Power Steering' },
      { key: 'oilBreak', label: 'Break' },
    ],
  },
  {
    no: 4,
    title: 'Tire Condition',
    items: [
      { key: 'tireWheel', label: 'Wheel' },
      { key: 'tireSpareWheel', label: 'Spare Wheel' },
    ],
  },
  {
    no: 5,
    title: 'Lamp',
    items: [
      { key: 'lampMain', label: 'Main Lamp' },
      { key: 'lampSignLR', label: 'Sign Lamp (Left and Right)' },
      { key: 'lampBreak', label: 'Break Lamp' },
      { key: 'lampFog', label: 'Fog Lamp' },
    ],
  },
  {
    no: 6,
    title: 'Accessories / Documentation',
    items: [
      { key: 'accStnk', label: 'STNK' },
      { key: 'accKmReport', label: 'KM Report' },
      { key: 'accTapeRadio', label: 'Tape Radio' },
      { key: 'accAirFreshener', label: 'Air Freshener' },
      { key: 'accTriangle', label: 'Triangle' },
      { key: 'accUmbrella', label: 'Umbrella' },
      { key: 'accKanebo', label: 'Kanebo' },
      { key: 'accSapu', label: 'Broom (Sapu)' },
      { key: 'accTrash', label: 'Trash' },
    ],
  },
  {
    no: 7,
    title: 'Tool Kit',
    items: [
      { key: 'toolHydrolicKey', label: 'Hydrolic & Key' },
      { key: 'toolKunciPas10', label: 'Wrench size 10 (Kunci pas 10)' },
      { key: 'toolKunciPas12', label: 'Wrench size 12 (Kunci pas 12)' },
      { key: 'toolBox', label: 'Tool Kit Box' },
      { key: 'toolObeng', label: 'Screwdriver +/- (Obeng +/-)' },
    ],
  },
];

export interface DailyCarChecklistSheet {
  key: string;
  checkDate: string;
  formattedDate: string;
  plateNumber: string;
  carType: string;
  lastServiceKm: number;
  nextServiceKm: number;
  shifts: {
    Morning?: FoCarChecklist;
    Afternoon?: FoCarChecklist;
    Night?: FoCarChecklist;
  };
}

const FUEL_LEVELS: FoFuelMeterLevel[] = ['E', '1/4', '1/2', '3/4', 'F'];
const SHIFTS: Array<{ key: FoCarCheckTimeSlot; short: 'M' | 'A' | 'N' }> = [
  { key: 'Morning', short: 'M' },
  { key: 'Afternoon', short: 'A' },
  { key: 'Night', short: 'N' },
];

function formatFormDate(checkDate: string, fallbackIso?: string): string {
  const raw = checkDate || (fallbackIso ? fallbackIso.slice(0, 10) : '');
  const parts = raw.split('-');
  if (parts.length === 3) {
    const y = Number(parts[0]);
    const m = Number(parts[1]);
    const d = Number(parts[2]);
    if (y && m && d) {
      return `${m}/${d}/${y}`;
    }
  }
  return raw || '-';
}

function formatKmNumber(val?: number | null): string {
  if (val === undefined || val === null || !Number.isFinite(val)) return '';
  return Math.round(val).toLocaleString('en-US');
}

export function groupChecklistsToDailySheets(
  checklists: FoCarChecklist[]
): DailyCarChecklistSheet[] {
  const map = new Map<string, DailyCarChecklistSheet>();

  const sorted = checklists
    .slice()
    .sort(
      (a, b) =>
        b.checkDate.localeCompare(a.checkDate) ||
        b.submittedAt.localeCompare(a.submittedAt)
    );

  for (const row of sorted) {
    const plate = (row.plateNumber || row.carType || '-').trim();
    const dateKey = row.checkDate || row.submittedAt.slice(0, 10);
    const key = `${dateKey}::${plate.toUpperCase()}`;

    let sheet = map.get(key);
    if (!sheet) {
      sheet = {
        key,
        checkDate: dateKey,
        formattedDate: formatFormDate(dateKey, row.submittedAt),
        plateNumber: plate,
        carType: row.carType || '-',
        lastServiceKm: row.lastServiceKm || 0,
        nextServiceKm: row.nextServiceKm || 0,
        shifts: {},
      };
      map.set(key, sheet);
    }

    const slot = row.timeCheck;
    const existing = sheet.shifts[slot];
    if (!existing || row.submittedAt > existing.submittedAt) {
      sheet.shifts[slot] = row;
    }

    if (row.lastServiceKm > 0 && sheet.lastServiceKm <= 0) {
      sheet.lastServiceKm = row.lastServiceKm;
    }
    if (row.nextServiceKm > 0 && sheet.nextServiceKm <= 0) {
      sheet.nextServiceKm = row.nextServiceKm;
    }
  }

  return Array.from(map.values()).sort(
    (a, b) =>
      b.checkDate.localeCompare(a.checkDate) ||
      a.plateNumber.localeCompare(b.plateNumber)
  );
}

/**
 * 5-view Walk Around Check vehicle outline diagram matching official Aston Inn Mataram form
 * (Top front bumper, Center top-down car, Bottom rear bumper, Left & Right side profiles).
 */
export const WalkAroundCarDiagramSvg: React.FC<{ className?: string }> = ({
  className = 'w-full h-auto max-w-[205px] mx-auto block',
}) => (
  <svg
    viewBox="0 0 220 340"
    className={className}
    role="img"
    aria-label="Diagram Walk Around Check Kendaraan 5 Sisi"
  >
    <g
      fill="none"
      stroke="#334155"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* 1. TOP: Front View / Bumper & Grille */}
      <g transform="translate(65, 8)">
        <rect x="4" y="4" width="82" height="26" rx="5" />
        <line x1="8" y1="11" x2="82" y2="11" />
        <rect x="9" y="14" width="17" height="8" rx="1.5" />
        <rect x="64" y="14" width="17" height="8" rx="1.5" />
        <rect x="30" y="14" width="30" height="8" rx="1.5" />
        <line x1="30" y1="18" x2="60" y2="18" strokeWidth="0.9" />
        <rect x="12" y="25" width="11" height="3" rx="1" />
        <rect x="67" y="25" width="11" height="3" rx="1" />
        <rect x="34" y="24.5" width="22" height="4" rx="1" strokeWidth="0.9" />
      </g>

      {/* 2. CENTER: Top-Down Car Plan View */}
      <g transform="translate(72, 46)">
        {/* Side Mirrors */}
        <path d="M 3 56 L -4 58 L -4 64 L 3 63" />
        <path d="M 73 56 L 80 58 L 80 64 L 73 63" />
        {/* Outer Car Body */}
        <path d="M 12 6 C 24 1, 52 1, 64 6 L 71 20 C 74 36, 75 62, 74 96 L 74 178 C 74 198, 71 214, 66 226 C 55 232, 21 232, 10 226 C 5 214, 2 198, 2 178 L 2 96 C 1 62, 2 36, 5 20 Z" />
        {/* Hood Lines */}
        <path d="M 14 10 L 18 48" strokeWidth="0.95" />
        <path d="M 62 10 L 58 48" strokeWidth="0.95" />
        {/* Front Windshield */}
        <path d="M 13 50 C 26 45, 50 45, 63 50 L 57 78 C 46 75, 30 75, 19 78 Z" />
        {/* Roof & Cabin */}
        <rect x="17" y="84" width="42" height="86" rx="6" />
        <line x1="17" y1="118" x2="59" y2="118" strokeWidth="0.9" />
        <line x1="17" y1="146" x2="59" y2="146" strokeWidth="0.9" />
        {/* Door Pillars */}
        <line x1="5" y1="86" x2="17" y2="90" strokeWidth="0.95" />
        <line x1="71" y1="86" x2="59" y2="90" strokeWidth="0.95" />
        <line x1="5" y1="126" x2="17" y2="126" strokeWidth="0.95" />
        <line x1="71" y1="126" x2="59" y2="126" strokeWidth="0.95" />
        <line x1="6" y1="168" x2="17" y2="165" strokeWidth="0.95" />
        <line x1="70" y1="168" x2="59" y2="165" strokeWidth="0.95" />
        {/* Rear Glass */}
        <path d="M 18 176 C 30 174, 46 174, 58 176 L 63 204 C 48 208, 28 208, 13 204 Z" />
        {/* Rear Trunk & Lamps */}
        <path d="M 11 218 L 22 218 L 22 224 L 11 224 Z" strokeWidth="0.95" />
        <path d="M 54 218 L 65 218 L 65 224 L 54 224 Z" strokeWidth="0.95" />
      </g>

      {/* 3. LEFT SIDE PROFILE (Vertical, Wheels facing left) */}
      <g transform="translate(8, 52)">
        {/* Car Silhouette */}
        <path d="M 42 4 L 46 18 L 46 198 L 42 214 L 30 218 L 26 200 C 20 185, 14 166, 12 146 L 12 84 C 14 64, 22 44, 28 28 L 32 8 Z" />
        {/* Cabin Windows */}
        <path d="M 27 56 L 27 170 L 17 156 L 17 78 Z" />
        <line x1="17" y1="114" x2="27" y2="114" strokeWidth="1" />
        <line x1="19" y1="145" x2="27" y2="145" strokeWidth="0.95" />
        {/* Side Door Lines */}
        <line x1="27" y1="68" x2="43" y2="68" strokeWidth="0.9" />
        <line x1="27" y1="114" x2="43" y2="114" strokeWidth="0.9" />
        <line x1="27" y1="164" x2="43" y2="164" strokeWidth="0.9" />
        {/* Top Wheel (Front Left) */}
        <circle cx="44" cy="40" r="14" fill="#ffffff" />
        <circle cx="44" cy="40" r="8" />
        <circle cx="44" cy="40" r="2.5" />
        {/* Bottom Wheel (Rear Left) */}
        <circle cx="44" cy="178" r="14" fill="#ffffff" />
        <circle cx="44" cy="178" r="8" />
        <circle cx="44" cy="178" r="2.5" />
      </g>

      {/* 4. RIGHT SIDE PROFILE (Vertical, Wheels facing right) */}
      <g transform="translate(154, 52)">
        {/* Car Silhouette */}
        <path d="M 16 4 L 12 18 L 12 198 L 16 214 L 28 218 L 32 200 C 38 185, 44 166, 46 146 L 46 84 C 44 64, 36 44, 30 28 L 26 8 Z" />
        {/* Cabin Windows */}
        <path d="M 31 56 L 31 170 L 41 156 L 41 78 Z" />
        <line x1="31" y1="114" x2="41" y2="114" strokeWidth="1" />
        <line x1="31" y1="145" x2="39" y2="145" strokeWidth="0.95" />
        {/* Side Door Lines */}
        <line x1="15" y1="68" x2="31" y2="68" strokeWidth="0.9" />
        <line x1="15" y1="114" x2="31" y2="114" strokeWidth="0.9" />
        <line x1="15" y1="164" x2="31" y2="164" strokeWidth="0.9" />
        {/* Top Wheel (Front Right) */}
        <circle cx="14" cy="40" r="14" fill="#ffffff" />
        <circle cx="14" cy="40" r="8" />
        <circle cx="14" cy="40" r="2.5" />
        {/* Bottom Wheel (Rear Right) */}
        <circle cx="14" cy="178" r="14" fill="#ffffff" />
        <circle cx="14" cy="178" r="8" />
        <circle cx="14" cy="178" r="2.5" />
      </g>

      {/* 5. BOTTOM: Rear View / Bumper & Taillights */}
      <g transform="translate(65, 294)">
        <rect x="4" y="4" width="82" height="28" rx="5" />
        <line x1="6" y1="10" x2="84" y2="10" />
        <rect x="9" y="13" width="16" height="9" rx="1.5" />
        <rect x="65" y="13" width="16" height="9" rx="1.5" />
        <rect x="33" y="13.5" width="24" height="8" rx="1" />
        <rect x="12" y="25" width="10" height="3" rx="0.8" />
        <rect x="68" y="25" width="10" height="3" rx="0.8" />
      </g>
    </g>
  </svg>
);

const FormCheckboxCell: React.FC<{ checked: boolean; title?: string }> = ({
  checked,
  title,
}) => (
  <td
    className="border border-slate-700 text-center align-middle p-0.5 w-[22px]"
    title={title}
  >
    <span
      className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-[2px] border text-[9px] leading-none font-bold ${
        checked
          ? 'bg-slate-600 border-slate-700 text-white'
          : 'bg-white border-slate-500 text-transparent'
      }`}
    >
      {checked ? '✓' : ''}
    </span>
  </td>
);

interface CarChecklistSheetReportProps {
  checklists: FoCarChecklist[];
}

export const CarChecklistSheetReport: React.FC<
  CarChecklistSheetReportProps
> = ({ checklists }) => {
  const sheets = React.useMemo(
    () => groupChecklistsToDailySheets(checklists),
    [checklists]
  );

  if (sheets.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-slate-400 print:text-slate-600">
        Tidak ada catatan Car Checklist pada rentang tanggal ini.
      </div>
    );
  }

  return (
    <div className="space-y-6 p-3 sm:p-4 bg-[#071122] print:bg-white print:p-0">
      {/* Force Portrait A4 while printing official Car Checklist sheets */}
      <style media="print">{`@page { size: A4 portrait; margin: 7mm; }`}</style>

      {sheets.map((sheet, sheetIdx) => {
        const morning = sheet.shifts.Morning;
        const afternoon = sheet.shifts.Afternoon;
        const night = sheet.shifts.Night;
        const shiftList = [
          { short: 'M', record: morning },
          { short: 'A', record: afternoon },
          { short: 'N', record: night },
        ] as const;

        const bodyCheck = OFFICIAL_CAR_CHECKLIST_GROUPS[0];
        const remainingGroups = OFFICIAL_CAR_CHECKLIST_GROUPS.slice(1);

        return (
          <div
            key={sheet.key}
            className={`overflow-x-auto max-w-full print:overflow-visible ${
              sheetIdx < sheets.length - 1 ? 'print:break-after-page' : ''
            }`}
          >
            <div className="min-w-[720px] max-w-[820px] mx-auto bg-white text-slate-900 border-2 border-slate-900 shadow-lg print:shadow-none print:min-w-0 print:w-full font-sans text-[10.5px] leading-tight">
              {/* Top Form Banner */}
              <div className="text-center font-bold text-sm tracking-wide py-1 border-b border-slate-900 bg-white text-slate-900">
                CAR CHECKLIST
              </div>

              {/* Header: Aston Logo + Date / Plat Number / Car Type */}
              <div className="grid grid-cols-12 border-b border-slate-900">
                <div className="col-span-8 p-2 flex items-center border-r border-slate-900 bg-white">
                  <img
                    src="/assets/aistudio/images_fb1ab1e8.jpeg"
                    alt="Aston Inn Mataram"
                    className="h-12 w-auto object-contain"
                  />
                </div>
                <div className="col-span-4 grid grid-cols-12 text-[10px]">
                  <div className="col-span-5 px-2 py-1 font-bold border-b border-r border-slate-700 bg-slate-50 flex items-center">
                    DATE
                  </div>
                  <div className="col-span-7 px-2 py-1 font-semibold border-b border-slate-700 tabular-nums flex items-center">
                    {sheet.formattedDate}
                  </div>
                  <div className="col-span-5 px-2 py-1 font-bold border-b border-r border-slate-700 bg-slate-50 flex items-center">
                    PLAT NUMBER
                  </div>
                  <div className="col-span-7 px-2 py-1 font-bold border-b border-slate-700 flex items-center">
                    {sheet.plateNumber}
                  </div>
                  <div className="col-span-5 px-2 py-1 font-bold border-r border-slate-700 bg-slate-50 flex items-center">
                    CAR TYPE
                  </div>
                  <div className="col-span-7 px-2 py-1 font-medium flex items-center">
                    {sheet.carType}
                  </div>
                </div>
              </div>

              {/* Main 13-Column Form + Right Panel */}
              <div className="grid grid-cols-12">
                {/* Left 8/12: 7 Groups / 28 Checklist Items */}
                <div className="col-span-8 border-r border-slate-900">
                  <table className="w-full border-collapse text-[10px]">
                    <thead>
                      <tr>
                        <th
                          rowSpan={3}
                          className="border border-slate-700 px-1 py-1 text-center font-bold w-[24px] bg-slate-50"
                        >
                          NO
                        </th>
                        <th
                          rowSpan={3}
                          className="border border-slate-700 px-2 py-1 text-center font-bold bg-slate-50"
                        >
                          SUBJECT
                        </th>
                        <th
                          colSpan={9}
                          className="border border-slate-700 py-0.5 text-center font-bold bg-slate-50"
                        >
                          CONDITION
                        </th>
                      </tr>
                      <tr>
                        <th
                          colSpan={3}
                          className="border border-slate-700 py-0.5 text-center font-bold bg-slate-50"
                        >
                          M
                        </th>
                        <th
                          colSpan={3}
                          className="border border-slate-700 py-0.5 text-center font-bold bg-slate-50"
                        >
                          A
                        </th>
                        <th
                          colSpan={3}
                          className="border border-slate-700 py-0.5 text-center font-bold bg-slate-50"
                        >
                          N
                        </th>
                      </tr>
                      <tr className="text-[7.5px] font-bold bg-slate-50">
                        {SHIFTS.map((s) => (
                          <React.Fragment key={s.key}>
                            <th className="border border-slate-700 py-0.5 px-0.5 text-center">
                              GOOD
                            </th>
                            <th className="border border-slate-700 py-0.5 px-0.5 text-center">
                              POOR
                            </th>
                            <th className="border border-slate-700 py-0.5 px-0.5 text-center">
                              ADD
                            </th>
                          </React.Fragment>
                        ))}
                      </tr>
                    </thead>

                    <tbody>
                      {/* Group 1 through 7 */}
                      {[bodyCheck, ...remainingGroups].map((group) => (
                        <React.Fragment key={group.no}>
                          <tr className="bg-slate-50/70">
                            <td className="border border-slate-700 px-1 py-0.5 text-center font-bold">
                              {group.no}
                            </td>
                            <td className="border border-slate-700 px-1.5 py-0.5 font-bold">
                              {group.title}
                            </td>
                            <td colSpan={9} className="border border-slate-700" />
                          </tr>
                          {group.items.map((item) => (
                            <tr key={item.key}>
                              <td className="border-x border-slate-700" />
                              <td className="border border-slate-700 px-1.5 py-[2px] text-slate-800">
                                {item.label}
                              </td>
                              {SHIFTS.map((s) => {
                                const val = sheet.shifts[s.key]?.items[item.key];
                                return (
                                  <React.Fragment key={`${item.key}-${s.key}`}>
                                    <FormCheckboxCell
                                      checked={val === 'Good'}
                                      title={`${item.label} (${s.key}): Good`}
                                    />
                                    <FormCheckboxCell
                                      checked={val === 'Poor'}
                                      title={`${item.label} (${s.key}): Poor`}
                                    />
                                    <FormCheckboxCell
                                      checked={val === 'Add'}
                                      title={`${item.label} (${s.key}): Add`}
                                    />
                                  </React.Fragment>
                                );
                              })}
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Right 4/12: Service KM, Actual KM, Replacement, Fuel Meter, Walk Around Check */}
                <div className="col-span-4 flex flex-col">
                  {/* LAST SERVICE */}
                  <div className="border-b border-slate-700 text-center font-bold py-0.5 bg-slate-50 text-[10px]">
                    LAST SERVICE
                  </div>
                  <div className="grid grid-cols-12 border-b border-slate-700 text-[10px]">
                    <div className="col-span-2 px-1.5 py-0.5 font-semibold border-r border-slate-700">
                      KM
                    </div>
                    <div className="col-span-10 px-2 py-0.5 font-semibold tabular-nums">
                      {formatKmNumber(sheet.lastServiceKm)}
                    </div>
                  </div>

                  {/* NEXT SERVICE */}
                  <div className="border-b border-slate-700 text-center font-bold py-0.5 bg-slate-50 text-[10px]">
                    NEXT SERVICE
                  </div>
                  <div className="grid grid-cols-12 border-b border-slate-700 text-[10px]">
                    <div className="col-span-2 px-1.5 py-0.5 font-semibold border-r border-slate-700">
                      KM
                    </div>
                    <div className="col-span-10 px-2 py-0.5 font-semibold tabular-nums">
                      {formatKmNumber(sheet.nextServiceKm)}
                    </div>
                  </div>

                  {/* ACTUAL KM & REPLACEMENT */}
                  <div className="grid grid-cols-12 border-b border-slate-700 bg-slate-50 text-[9.5px] font-bold text-center">
                    <div className="col-span-6 py-0.5 border-r border-slate-700">
                      ACTUAL KM
                    </div>
                    <div className="col-span-6 py-0.5">REPLACEMENT</div>
                  </div>
                  {shiftList.map(({ short, record }) => (
                    <div
                      key={`km-${short}`}
                      className="grid grid-cols-12 border-b border-slate-700 text-[10px] min-h-[20px]"
                    >
                      <div className="col-span-2 px-1 py-0.5 font-bold border-r border-slate-700 text-center">
                        {short}
                      </div>
                      <div className="col-span-4 px-1.5 py-0.5 border-r border-slate-700 font-semibold tabular-nums text-center">
                        {record ? formatKmNumber(record.actualKm) : ''}
                      </div>
                      <div className="col-span-6 px-1.5 py-0.5 text-[9.5px] truncate">
                        {record &&
                        record.replacement &&
                        record.replacement !== 'Tidak ada'
                          ? record.replacement
                          : record
                            ? record.replacement
                            : ''}
                      </div>
                    </div>
                  ))}

                  {/* FUEL METER */}
                  <div className="border-b border-slate-700 text-center font-bold py-0.5 bg-slate-50 text-[10px]">
                    FUEL METER
                  </div>
                  {shiftList.map(({ short, record }) => (
                    <div
                      key={`fuel-${short}`}
                      className="grid grid-cols-6 border-b border-slate-700 text-[10px]"
                    >
                      <div className="px-1 py-0.5 font-bold border-r border-slate-700 text-center">
                        {short}
                      </div>
                      {FUEL_LEVELS.map((lvl) => {
                        const checked = record?.fuelMeter === lvl;
                        return (
                          <div
                            key={`${short}-${lvl}`}
                            className="border-r last:border-r-0 border-slate-700 py-0.5 flex items-center justify-center"
                          >
                            <span
                              className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-[2px] border text-[9px] leading-none font-bold ${
                                checked
                                  ? 'bg-slate-600 border-slate-700 text-white'
                                  : 'bg-white border-slate-500 text-transparent'
                              }`}
                            >
                              {checked ? '✓' : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                  <div className="grid grid-cols-6 border-b border-slate-700 text-[9.5px] font-bold text-center bg-slate-50">
                    <div className="border-r border-slate-700 py-0.5" />
                    {FUEL_LEVELS.map((lvl) => (
                      <div
                        key={`lbl-${lvl}`}
                        className="border-r last:border-r-0 border-slate-700 py-0.5"
                      >
                        {lvl}
                      </div>
                    ))}
                  </div>

                  {/* WALK AROUND CHECK DIAGRAM */}
                  <div className="border-b border-slate-700 text-center font-bold py-0.5 bg-slate-50 text-[10px]">
                    WALK AROUND CHECK
                  </div>
                  <div className="flex-1 p-2 flex items-center justify-center bg-white">
                    <WalkAroundCarDiagramSvg />
                  </div>
                </div>
              </div>

              {/* Bottom Footer: Note (Optional) & Picture (Optional) */}
              <div className="border-t border-slate-900">
                <div className="px-2 py-0.5 font-bold bg-slate-50 border-b border-slate-700 text-[10px]">
                  Note (Optional)
                </div>
                {shiftList.map(({ short, record }) => (
                  <div
                    key={`note-${short}`}
                    className="grid grid-cols-12 border-b border-slate-700 text-[10px] min-h-[20px]"
                  >
                    <div className="col-span-1 px-1.5 py-0.5 font-bold border-r border-slate-700 text-center w-[28px]">
                      {short}
                    </div>
                    <div className="col-span-11 px-2 py-0.5 text-slate-800 break-words">
                      {record?.note ? (
                        <span>
                          {record.note}
                          {record.inspectorName ? (
                            <span className="text-slate-500">
                              {' '}
                              ({record.inspectorName})
                            </span>
                          ) : null}
                        </span>
                      ) : record?.inspectorName ? (
                        <span className="text-slate-400">
                          Petugas: {record.inspectorName}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ))}

                <div className="px-2 py-0.5 font-bold bg-slate-50 border-b border-slate-700 text-[10px]">
                  Picture (Optional)
                </div>
                {shiftList.map(({ short, record }) => (
                  <div
                    key={`pic-${short}`}
                    className="grid grid-cols-12 border-b last:border-b-0 border-slate-700 text-[10px] min-h-[20px]"
                  >
                    <div className="col-span-1 px-1.5 py-0.5 font-bold border-r border-slate-700 text-center w-[28px]">
                      {short}
                    </div>
                    <div className="col-span-11 px-2 py-0.5 text-slate-800 flex items-center gap-2 flex-wrap">
                      {record?.pictureDriveUrl ? (
                        <>
                          <a
                            href={record.pictureDriveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-700 underline print:text-slate-800 print:no-underline font-medium"
                          >
                            {record.pictureFileName || 'Foto Google Drive'}
                          </a>
                          <span className="text-[9px] text-slate-500 hidden print:inline">
                            ({record.pictureDriveUrl})
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

async function loadImageAsJpegDataUrl(src: string): Promise<string | null> {
  try {
    const resp = await fetch(src);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function drawCheckbox(
  doc: JsPdfType,
  cx: number,
  cy: number,
  checked: boolean
) {
  const s = 2.6;
  const x = cx - s / 2;
  const y = cy - s / 2;
  if (checked) {
    doc.setFillColor(100, 116, 139);
    doc.setDrawColor(51, 65, 85);
    doc.setLineWidth(0.22);
    doc.rect(x, y, s, s, 'FD');
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.45);
    doc.line(x + 0.55, y + 1.35, x + 1.1, y + 2.0);
    doc.line(x + 1.1, y + 2.0, x + 2.1, y + 0.65);
  } else {
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.22);
    doc.rect(x, y, s, s, 'S');
  }
}

function drawWalkAroundCarPdf(
  doc: JsPdfType,
  bx: number,
  by: number,
  bw: number,
  bh: number
) {
  // Fit 220x340 diagram space centered inside (bx, by, bw, bh)
  const scale = Math.min((bw - 4) / 220, (bh - 4) / 340);
  const ox = bx + (bw - 220 * scale) / 2;
  const oy = by + (bh - 340 * scale) / 2;
  const px = (x: number) => ox + x * scale;
  const py = (y: number) => oy + y * scale;
  const sc = (v: number) => v * scale;

  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.22);

  // 1. Front bumper view (x=65, y=8)
  doc.roundedRect(px(69), py(12), sc(82), sc(26), sc(4), sc(4), 'S');
  doc.line(px(73), py(19), px(147), py(19));
  doc.rect(px(74), py(22), sc(17), sc(8), 'S');
  doc.rect(px(129), py(22), sc(17), sc(8), 'S');
  doc.rect(px(95), py(22), sc(30), sc(8), 'S');
  doc.line(px(95), py(26), px(125), py(26));
  doc.rect(px(99), py(32.5), sc(22), sc(4), 'S');

  // 2. Center Top-Down Car (x=72, y=46)
  // Body outline
  doc.roundedRect(px(74), py(48), sc(72), sc(226), sc(12), sc(12), 'S');
  // Side mirrors
  doc.rect(px(68), py(102), sc(6), sc(7), 'S');
  doc.rect(px(146), py(102), sc(6), sc(7), 'S');
  // Hood creases
  doc.line(px(86), py(56), px(90), py(94));
  doc.line(px(134), py(56), px(130), py(94));
  // Front windshield
  doc.rect(px(87), py(96), sc(46), sc(26), 'S');
  // Roof
  doc.roundedRect(px(89), py(130), sc(42), sc(84), sc(5), sc(5), 'S');
  doc.line(px(89), py(164), px(131), py(164));
  doc.line(px(89), py(192), px(131), py(192));
  // Door pillars
  doc.line(px(74), py(132), px(89), py(136));
  doc.line(px(146), py(132), px(131), py(136));
  doc.line(px(74), py(172), px(89), py(172));
  doc.line(px(146), py(172), px(131), py(172));
  doc.line(px(74), py(214), px(89), py(211));
  doc.line(px(146), py(214), px(131), py(211));
  // Rear window
  doc.rect(px(87), py(222), sc(46), sc(28), 'S');
  // Taillights
  doc.rect(px(83), py(264), sc(11), sc(6), 'S');
  doc.rect(px(126), py(264), sc(11), sc(6), 'S');

  // 3. Left Side Profile (x=8, y=52)
  doc.roundedRect(px(20), py(56), sc(34), sc(212), sc(6), sc(6), 'S');
  doc.rect(px(25), py(108), sc(10), sc(114), 'S');
  doc.line(px(25), py(166), px(54), py(166));
  doc.line(px(25), py(197), px(35), py(197));
  doc.setFillColor(255, 255, 255);
  doc.circle(px(52), py(92), sc(13), 'FD');
  doc.circle(px(52), py(92), sc(7.5), 'S');
  doc.circle(px(52), py(230), sc(13), 'FD');
  doc.circle(px(52), py(230), sc(7.5), 'S');

  // 4. Right Side Profile (x=154, y=52)
  doc.roundedRect(px(166), py(56), sc(34), sc(212), sc(6), sc(6), 'S');
  doc.rect(px(185), py(108), sc(10), sc(114), 'S');
  doc.line(px(166), py(166), px(195), py(166));
  doc.line(px(185), py(197), px(195), py(197));
  doc.setFillColor(255, 255, 255);
  doc.circle(px(168), py(92), sc(13), 'FD');
  doc.circle(px(168), py(92), sc(7.5), 'S');
  doc.circle(px(168), py(230), sc(13), 'FD');
  doc.circle(px(168), py(230), sc(7.5), 'S');

  // 5. Rear Bumper View (x=65, y=294)
  doc.roundedRect(px(69), py(298), sc(82), sc(28), sc(4), sc(4), 'S');
  doc.line(px(71), py(304), px(149), py(304));
  doc.rect(px(74), py(307), sc(16), sc(9), 'S');
  doc.rect(px(130), py(307), sc(16), sc(9), 'S');
  doc.rect(px(98), py(307.5), sc(24), sc(8), 'S');
}

export async function buildCarChecklistOfficialPdf(
  doc: JsPdfType,
  checklists: FoCarChecklist[]
): Promise<void> {
  const sheets = groupChecklistsToDailySheets(checklists);
  const logoDataUrl = await loadImageAsJpegDataUrl(
    '/assets/aistudio/images_fb1ab1e8.jpeg'
  );

  if (sheets.length === 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text('CAR CHECKLIST - ASTON INN MATARAM', 14, 20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text('Tidak ada catatan Car Checklist pada rentang tanggal ini.', 14, 30);
    return;
  }

  const x0 = 8;
  const totalW = 194; // A4 portrait width 210mm - 2*8mm
  const leftW = 132;
  const rightX = x0 + leftW;
  const rightW = totalW - leftW; // 62mm

  sheets.forEach((sheet, idx) => {
    if (idx > 0) doc.addPage();

    let y = 7;
    const titleH = 6;
    const headerH = 16.5;

    // Outer top border + CAR CHECKLIST banner
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.rect(x0, y, totalW, titleH, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text('CAR CHECKLIST', x0 + totalW / 2, y + 4.3, { align: 'center' });
    y += titleH;

    // Header: Logo Left (leftW) + Date / Plat / Car Type Right (rightW)
    doc.rect(x0, y, leftW, headerH, 'S');
    doc.rect(rightX, y, rightW, headerH, 'S');
    if (logoDataUrl) {
      doc.addImage(logoDataUrl, 'JPEG', x0 + 3, y + 1.5, 42, 13.5);
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(51, 65, 85);
      doc.text('ASTON INN MATARAM', x0 + 5, y + 10);
    }

    const metaRowH = headerH / 3;
    const metaLabelW = 24;
    const metaRows = [
      ['DATE', sheet.formattedDate],
      ['PLAT NUMBER', sheet.plateNumber],
      ['CAR TYPE', sheet.carType],
    ];
    metaRows.forEach(([lbl, val], rIdx) => {
      const ry = y + rIdx * metaRowH;
      if (rIdx > 0) doc.line(rightX, ry, rightX + rightW, ry);
      doc.line(rightX + metaLabelW, ry, rightX + metaLabelW, ry + metaRowH);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(15, 23, 42);
      doc.text(lbl, rightX + 1.5, ry + 3.9);
      doc.setFont('helvetica', rIdx === 1 ? 'bold' : 'normal');
      doc.setFontSize(7);
      doc.text(sanitizePdfText(val).slice(0, 26), rightX + metaLabelW + 1.5, ry + 3.9);
    });
    y += headerH;

    // Main Table Geometry
    const mainTop = y;
    const noW = 7;
    const subW = 44;
    const condX = x0 + noW + subW;
    const cellW = (leftW - noW - subW) / 9; // 9mm each checkbox col
    const headH = 12; // 3 rows x 4mm

    // Draw Left Table Headers
    doc.setFillColor(248, 250, 252);
    doc.rect(x0, mainTop, leftW, headH, 'F');
    doc.setDrawColor(51, 65, 85);
    doc.setLineWidth(0.2);

    // NO & SUBJECT boxes
    doc.rect(x0, mainTop, noW, headH, 'S');
    doc.rect(x0 + noW, mainTop, subW, headH, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text('NO', x0 + noW / 2, mainTop + 7, { align: 'center' });
    doc.text('SUBJECT', x0 + noW + subW / 2, mainTop + 7, { align: 'center' });

    // CONDITION header
    doc.rect(condX, mainTop, cellW * 9, 4, 'S');
    doc.setFontSize(6.5);
    doc.text('CONDITION', condX + (cellW * 9) / 2, mainTop + 2.8, { align: 'center' });

    // M | A | N header
    ['M', 'A', 'N'].forEach((sLbl, sIdx) => {
      const sx = condX + sIdx * cellW * 3;
      doc.rect(sx, mainTop + 4, cellW * 3, 4, 'S');
      doc.text(sLbl, sx + cellW * 1.5, mainTop + 6.8, { align: 'center' });

      ['GOOD', 'POOR', 'ADD'].forEach((subLbl, cIdx) => {
        const cx = sx + cIdx * cellW;
        doc.rect(cx, mainTop + 8, cellW, 4, 'S');
        doc.setFontSize(5.3);
        doc.text(subLbl, cx + cellW / 2, mainTop + 10.7, { align: 'center' });
      });
      doc.setFontSize(6.5);
    });

    // Left 35 Rows (7 group titles + 28 items)
    const rowH = 5.6;
    let rowY = mainTop + headH;
    const shiftRecords = [
      sheet.shifts.Morning,
      sheet.shifts.Afternoon,
      sheet.shifts.Night,
    ];

    OFFICIAL_CAR_CHECKLIST_GROUPS.forEach((group) => {
      // Group header row
      doc.setFillColor(248, 250, 252);
      doc.rect(x0, rowY, noW, rowH, 'FD');
      doc.rect(x0 + noW, rowY, subW, rowH, 'FD');
      doc.rect(condX, rowY, cellW * 9, rowH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(15, 23, 42);
      doc.text(String(group.no), x0 + noW / 2, rowY + 3.9, { align: 'center' });
      doc.text(sanitizePdfText(group.title), x0 + noW + 1.5, rowY + 3.9);
      rowY += rowH;

      // Item rows
      group.items.forEach((item) => {
        doc.rect(x0, rowY, noW, rowH, 'S');
        doc.rect(x0 + noW, rowY, subW, rowH, 'S');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.3);
        doc.setTextColor(30, 41, 59);
        doc.text(sanitizePdfText(item.label), x0 + noW + 1.5, rowY + 3.8);

        shiftRecords.forEach((rec, sIdx) => {
          const val = rec?.items[item.key];
          (['Good', 'Poor', 'Add'] as const).forEach((target, cIdx) => {
            const cx = condX + (sIdx * 3 + cIdx) * cellW;
            doc.rect(cx, rowY, cellW, rowH, 'S');
            drawCheckbox(doc, cx + cellW / 2, rowY + rowH / 2, val === target);
          });
        });
        rowY += rowH;
      });
    });

    const mainBottom = rowY; // mainTop + 12 + 35*5.6 = mainTop + 208

    // Right Side Panel (fills mainTop .. mainBottom cleanly)
    let ry = mainTop;
    const drawRightHeader = (label: string, h = 4.6) => {
      doc.setFillColor(248, 250, 252);
      doc.rect(rightX, ry, rightW, h, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(15, 23, 42);
      doc.text(label, rightX + rightW / 2, ry + 3.3, { align: 'center' });
      ry += h;
    };

    // LAST SERVICE
    drawRightHeader('LAST SERVICE');
    doc.rect(rightX, ry, 10, 4.8, 'S');
    doc.rect(rightX + 10, ry, rightW - 10, 4.8, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.text('KM', rightX + 1.5, ry + 3.4);
    doc.setFont('helvetica', 'normal');
    doc.text(formatKmNumber(sheet.lastServiceKm), rightX + 12, ry + 3.4);
    ry += 4.8;

    // NEXT SERVICE
    drawRightHeader('NEXT SERVICE');
    doc.rect(rightX, ry, 10, 4.8, 'S');
    doc.rect(rightX + 10, ry, rightW - 10, 4.8, 'S');
    doc.setFont('helvetica', 'bold');
    doc.text('KM', rightX + 1.5, ry + 3.4);
    doc.setFont('helvetica', 'normal');
    doc.text(formatKmNumber(sheet.nextServiceKm), rightX + 12, ry + 3.4);
    ry += 4.8;

    // ACTUAL KM | REPLACEMENT
    const actW = 30;
    const repW = rightW - actW;
    doc.setFillColor(248, 250, 252);
    doc.rect(rightX, ry, actW, 4.6, 'FD');
    doc.rect(rightX + actW, ry, repW, 4.6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.text('ACTUAL KM', rightX + actW / 2, ry + 3.3, { align: 'center' });
    doc.text('REPLACEMENT', rightX + actW + repW / 2, ry + 3.3, { align: 'center' });
    ry += 4.6;

    (['M', 'A', 'N'] as const).forEach((sLbl, sIdx) => {
      const rec = shiftRecords[sIdx];
      doc.rect(rightX, ry, 7, 4.8, 'S');
      doc.rect(rightX + 7, ry, actW - 7, 4.8, 'S');
      doc.rect(rightX + actW, ry, repW, 4.8, 'S');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.4);
      doc.text(sLbl, rightX + 3.5, ry + 3.4, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      if (rec) {
        doc.text(formatKmNumber(rec.actualKm), rightX + 8.5, ry + 3.4);
        doc.text(sanitizePdfText(rec.replacement || '').slice(0, 18), rightX + actW + 1.5, ry + 3.4);
      }
      ry += 4.8;
    });

    // FUEL METER
    drawRightHeader('FUEL METER');
    const fuelLabelW = 8;
    const fuelCellW = (rightW - fuelLabelW) / 5;
    (['M', 'A', 'N'] as const).forEach((sLbl, sIdx) => {
      const rec = shiftRecords[sIdx];
      doc.rect(rightX, ry, fuelLabelW, 5.2, 'S');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.4);
      doc.text(sLbl, rightX + fuelLabelW / 2, ry + 3.6, { align: 'center' });
      FUEL_LEVELS.forEach((lvl, fIdx) => {
        const fx = rightX + fuelLabelW + fIdx * fuelCellW;
        doc.rect(fx, ry, fuelCellW, 5.2, 'S');
        drawCheckbox(doc, fx + fuelCellW / 2, ry + 2.6, rec?.fuelMeter === lvl);
      });
      ry += 5.2;
    });

    // Fuel Meter Scale Row
    doc.setFillColor(248, 250, 252);
    doc.rect(rightX, ry, fuelLabelW, 4.6, 'FD');
    FUEL_LEVELS.forEach((lvl, fIdx) => {
      const fx = rightX + fuelLabelW + fIdx * fuelCellW;
      doc.rect(fx, ry, fuelCellW, 4.6, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.text(lvl, fx + fuelCellW / 2, ry + 3.3, { align: 'center' });
    });
    ry += 4.6;

    // WALK AROUND CHECK
    drawRightHeader('WALK AROUND CHECK');
    const diagramH = Math.max(40, mainBottom - ry);
    doc.rect(rightX, ry, rightW, diagramH, 'S');
    drawWalkAroundCarPdf(doc, rightX, ry, rightW, diagramH);

    // Bottom Section: Note (Optional) & Picture (Optional)
    let fy = mainBottom;
    const footerRows = [
      {
        heading: 'Note (Optional)',
        getVal: (rec?: FoCarChecklist) =>
          rec?.note
            ? `${rec.note}${rec.inspectorName ? ` (${rec.inspectorName})` : ''}`
            : rec?.inspectorName
              ? `Petugas: ${rec.inspectorName}`
              : '',
      },
      {
        heading: 'Picture (Optional)',
        getVal: (rec?: FoCarChecklist) =>
          rec?.pictureDriveUrl
            ? `${rec.pictureFileName || 'Foto Drive'} (${rec.pictureDriveUrl})`
            : '',
      },
    ];

    footerRows.forEach((sec) => {
      doc.setFillColor(248, 250, 252);
      doc.rect(x0, fy, totalW, 4.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(15, 23, 42);
      doc.text(sec.heading, x0 + 2, fy + 3.4);
      fy += 4.8;

      (['M', 'A', 'N'] as const).forEach((sLbl, sIdx) => {
        const rec = shiftRecords[sIdx];
        doc.rect(x0, fy, noW, 5.2, 'S');
        doc.rect(x0 + noW, fy, totalW - noW, 5.2, 'S');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.4);
        doc.text(sLbl, x0 + noW / 2, fy + 3.6, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.3);
        const val = sanitizePdfText(sec.getVal(rec)).slice(0, 130);
        if (val) {
          doc.text(val, x0 + noW + 2, fy + 3.6);
        }
        fy += 5.2;
      });
    });

    // Outer thick border around whole sheet
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.45);
    doc.rect(x0, 7, totalW, fy - 7, 'S');
  });
}
