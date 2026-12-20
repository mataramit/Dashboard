export type HkShiftKey = 'pagi' | 'sore' | 'malam';

export interface HkShiftMeta {
  key: HkShiftKey;
  label: string;
  shortLabel: string;
  windowLabel: string;
}

export const HK_SHIFTS: readonly HkShiftMeta[] = [
  {
    key: 'pagi',
    label: 'Section Pagi',
    shortLabel: 'Pagi',
    windowLabel: 'Shift Pagi (07:00 - 15:00 WITA)',
  },
  {
    key: 'sore',
    label: 'Section Sore',
    shortLabel: 'Sore',
    windowLabel: 'Shift Sore (15:00 - 23:00 WITA)',
  },
  {
    key: 'malam',
    label: 'Section Malam',
    shortLabel: 'Malam',
    windowLabel: 'Shift Malam (23:00 - 07:00 WITA)',
  },
] as const;

export const HK_SHIFT_KEYS: readonly HkShiftKey[] = ['pagi', 'sore', 'malam'];

export function getHkShiftMeta(shift: HkShiftKey): HkShiftMeta {
  return HK_SHIFTS.find((s) => s.key === shift) ?? HK_SHIFTS[0];
}

export interface HkPaQuestionTemplate {
  id: string;
  label: string;
  photoRequired: boolean;
}

export interface HkPaAreaTemplate {
  id: string;
  no: number;
  title: string;
  questions: HkPaQuestionTemplate[];
}

export const DEFAULT_HK_PA_AREAS: HkPaAreaTemplate[] = [
  {
    id: 'pa-lobby',
    no: 1,
    title: 'Lobby',
    questions: [
      { id: 'pa-lobby-1', label: 'Lobby Duster', photoRequired: true },
      {
        id: 'pa-lobby-2',
        label: 'Dusting furniture & dekorasi',
        photoRequired: true,
      },
      { id: 'pa-lobby-3', label: 'Check sofa spot', photoRequired: true },
    ],
  },
  {
    id: 'pa-resepsionis',
    no: 2,
    title: 'Resepsionis area',
    questions: [
      {
        id: 'pa-resepsionis-1',
        label: 'Bersihkan counter pintu kaca reception',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-lift',
    no: 3,
    title: 'Lift area',
    questions: [
      {
        id: 'pa-lift-1',
        label: 'Bersihkan lift interior & tombol',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-toilet-lt1-male',
    no: 4,
    title: 'Public Toilet Lantai 1 Male',
    questions: [
      {
        id: 'pa-toilet-lt1-male-1',
        label: 'Cleaning toilet bowl & urinal',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-toilet-lt1-female',
    no: 5,
    title: 'Toilet Umum lt 1 Female',
    questions: [
      {
        id: 'pa-toilet-lt1-female-1',
        label: 'Refill tissue & amenities',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-koridor-umum',
    no: 6,
    title: 'Koridor Umum',
    questions: [
      { id: 'pa-koridor-umum-1', label: 'Vacuum/mop koridor', photoRequired: true },
      {
        id: 'pa-koridor-umum-2',
        label: 'Dusting dekorasi & lampu',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-restaurant-entrance',
    no: 7,
    title: 'Restaurant Entrance',
    questions: [
      {
        id: 'pa-restaurant-entrance-1',
        label: 'Bersihkan kaca & pintu masuk',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-parkir-depan',
    no: 8,
    title: 'Area Parkir Depan',
    questions: [
      {
        id: 'pa-parkir-depan-1',
        label: 'Sweeping area entrance',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-meeting-lt1',
    no: 9,
    title: 'Meeting Room Lt1',
    questions: [
      { id: 'pa-meeting-lt1-1', label: 'Semeti meeting room', photoRequired: true },
      { id: 'pa-meeting-lt1-2', label: 'Sire meeting room', photoRequired: true },
    ],
  },
  {
    id: 'pa-meeting-lt2',
    no: 10,
    title: 'Meeting Room Lt2',
    questions: [
      { id: 'pa-meeting-lt2-1', label: 'Sekotong meeting room', photoRequired: true },
      { id: 'pa-meeting-lt2-2', label: 'Senggigi ballroom', photoRequired: true },
    ],
  },
  {
    id: 'pa-toilet-lt2-male',
    no: 11,
    title: 'Public Toilet lt 2 Male',
    questions: [
      {
        id: 'pa-toilet-lt2-male-1',
        label: 'Cleaning toilet bowl & urinal',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-toilet-lt2-female',
    no: 12,
    title: 'Public Toilet lt 2 Female',
    questions: [
      {
        id: 'pa-toilet-lt2-female-1',
        label: 'Refill tissue & amenities',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-meeting-lt8',
    no: 13,
    title: 'Meeting Room Lt8',
    questions: [
      {
        id: 'pa-meeting-lt8-1',
        label: 'Sembalun meeting room',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-toilet-lt8-male',
    no: 14,
    title: 'Public Toilet lt 8 Male',
    questions: [
      {
        id: 'pa-toilet-lt8-male-1',
        label: 'Cleaning toilet bowl & urinal',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-toilet-lt8-female',
    no: 15,
    title: 'Public Toilet lt 8 Female',
    questions: [
      {
        id: 'pa-toilet-lt8-female-1',
        label: 'Refill tissue & amenities',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-smoking-area',
    no: 16,
    title: 'Smoking Area',
    questions: [
      {
        id: 'pa-smoking-area-1',
        label: 'Bersihkan asbak & meja',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-back-office',
    no: 17,
    title: 'Back Office Public Area',
    questions: [
      {
        id: 'pa-back-office-1',
        label: 'Pembersihan gudang & chemical area',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-corridor-lt3',
    no: 18,
    title: 'Corridor LT3',
    questions: [
      {
        id: 'pa-corridor-lt3-1',
        label: 'Vacuum & dusting list',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-toilet-lt3-male',
    no: 19,
    title: 'Public Toilet lt 3 Male',
    questions: [
      {
        id: 'pa-toilet-lt3-male-1',
        label: 'Cleaning toilet bowl & urinal',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-toilet-lt3-female',
    no: 20,
    title: 'Public Toilet lt 3 Female',
    questions: [
      {
        id: 'pa-toilet-lt3-female-1',
        label: 'Refill tissue & amenities',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-pool-area',
    no: 21,
    title: 'Pool Area',
    questions: [
      { id: 'pa-pool-area-1', label: 'Pool Area', photoRequired: true },
    ],
  },
  {
    id: 'pa-gym-spa',
    no: 22,
    title: 'Gym & SPA',
    questions: [{ id: 'pa-gym-spa-1', label: 'Gym & SPA', photoRequired: true }],
  },
  {
    id: 'pa-corridor-lt5',
    no: 23,
    title: 'Corridor LT5',
    questions: [
      {
        id: 'pa-corridor-lt5-1',
        label: 'Vacuum & dusting list',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-corridor-lt6',
    no: 24,
    title: 'Corridor LT6',
    questions: [
      {
        id: 'pa-corridor-lt6-1',
        label: 'Vacuum & dusting list',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-corridor-lt7',
    no: 25,
    title: 'Corridor LT7',
    questions: [
      {
        id: 'pa-corridor-lt7-1',
        label: 'Vacuum & dusting list',
        photoRequired: true,
      },
    ],
  },
  {
    id: 'pa-musholla',
    no: 26,
    title: 'Musholla/Public Prayer Room',
    questions: [
      {
        id: 'pa-musholla-1',
        label: 'Vacuum & dusting list',
        photoRequired: true,
      },
    ],
  },
];

export function cloneDefaultHkPaAreas(): HkPaAreaTemplate[] {
  return DEFAULT_HK_PA_AREAS.map((area) => ({
    ...area,
    questions: area.questions.map((q) => ({ ...q })),
  }));
}
