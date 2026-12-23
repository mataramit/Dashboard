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

export type HkPaPhotoMode =
  | 'required'
  | 'required_yes_disable_no'
  | 'required_no_disable_yes'
  | 'optional'
  | 'optional_yes_disable_no'
  | 'optional_no_disable_yes';

export const HK_PA_PHOTO_MODE_OPTIONS: ReadonlyArray<{
  value: HkPaPhotoMode;
  label: string;
  shortLabel: string;
}> = [
  { value: 'required', label: 'Wajib selalu (Yes & No)', shortLabel: 'Foto Wajib' },
  {
    value: 'required_yes_disable_no',
    label: 'Wajib saat Yes, nonaktif saat No',
    shortLabel: 'Wajib Yes · Nonaktif No',
  },
  {
    value: 'required_no_disable_yes',
    label: 'Wajib saat No, nonaktif saat Yes',
    shortLabel: 'Wajib No · Nonaktif Yes',
  },
  { value: 'optional', label: 'Opsional selalu (Yes & No)', shortLabel: 'Foto Opsional' },
  {
    value: 'optional_yes_disable_no',
    label: 'Opsional saat Yes, nonaktif saat No',
    shortLabel: 'Opsional Yes · Nonaktif No',
  },
  {
    value: 'optional_no_disable_yes',
    label: 'Opsional saat No, nonaktif saat Yes',
    shortLabel: 'Opsional No · Nonaktif Yes',
  },
] as const;

const HK_PA_PHOTO_MODE_SET = new Set<string>(
  HK_PA_PHOTO_MODE_OPTIONS.map((o) => o.value)
);

export type HkPaQuestionType = 'yes_no' | 'text';

export const HK_PA_QUESTION_TYPE_OPTIONS: ReadonlyArray<{
  value: HkPaQuestionType;
  label: string;
  shortLabel: string;
}> = [
  { value: 'yes_no', label: 'Pilihan Yes / No', shortLabel: 'Yes/No' },
  { value: 'text', label: 'Isian Teks / Jawaban', shortLabel: 'Isian Teks' },
] as const;

export function normalizeHkPaQuestionType(raw: unknown): HkPaQuestionType {
  return raw === 'text' ? 'text' : 'yes_no';
}

export interface HkPaQuestionTemplate {
  id: string;
  label: string;
  type?: HkPaQuestionType;
  required?: boolean;
  photoRequired: boolean;
  photoMode?: HkPaPhotoMode;
  shifts?: HkShiftKey[];
}

export function normalizeHkPaQuestionShifts(raw: unknown): HkShiftKey[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [...HK_SHIFT_KEYS];
  }
  const set = new Set<HkShiftKey>();
  for (const item of raw) {
    if (item === 'pagi' || item === 'sore' || item === 'malam') {
      set.add(item);
    }
  }
  if (set.size === 0) {
    return [...HK_SHIFT_KEYS];
  }
  return HK_SHIFT_KEYS.filter((k) => set.has(k));
}

export function isHkAllShiftsSelected(shifts?: HkShiftKey[]): boolean {
  if (!Array.isArray(shifts) || shifts.length === 0) return true;
  const set = new Set(shifts);
  return HK_SHIFT_KEYS.every((k) => set.has(k));
}

export function isHkQuestionActiveForShift(
  question: Pick<HkPaQuestionTemplate, 'shifts'>,
  shift: HkShiftKey
): boolean {
  if (!Array.isArray(question.shifts) || question.shifts.length === 0) {
    return true;
  }
  return question.shifts.includes(shift);
}

export function getHkQuestionsForShift(
  area: Pick<HkPaAreaTemplate, 'questions'>,
  shift: HkShiftKey
): HkPaQuestionTemplate[] {
  return area.questions.filter((q) => isHkQuestionActiveForShift(q, shift));
}

export function getHkAreasForShift(
  areas: HkPaAreaTemplate[],
  shift: HkShiftKey
): HkPaAreaTemplate[] {
  return areas.filter((a) => getHkQuestionsForShift(a, shift).length > 0);
}

export function formatHkQuestionShiftsLabel(shifts?: HkShiftKey[]): string {
  const normalized = normalizeHkPaQuestionShifts(shifts);
  if (normalized.length === HK_SHIFT_KEYS.length) {
    return 'Semua Section';
  }
  const labels = normalized.map((k) => getHkShiftMeta(k).shortLabel);
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} & ${labels[1]}`;
  return labels.join(', ');
}

export function normalizeHkPaPhotoMode(
  rawMode: unknown,
  fallbackPhotoRequired = true
): HkPaPhotoMode {
  if (typeof rawMode === 'string' && HK_PA_PHOTO_MODE_SET.has(rawMode)) {
    return rawMode as HkPaPhotoMode;
  }
  return fallbackPhotoRequired ? 'required' : 'optional';
}

export function isHkPhotoModeRequiredFlag(mode: HkPaPhotoMode): boolean {
  return (
    mode === 'required' ||
    mode === 'required_yes_disable_no' ||
    mode === 'required_no_disable_yes'
  );
}

export function getHkPhotoModeShortLabel(
  question: Pick<HkPaQuestionTemplate, 'photoMode' | 'photoRequired' | 'type'>
): string {
  const mode = normalizeHkPaPhotoMode(question.photoMode, question.photoRequired);
  if (normalizeHkPaQuestionType(question.type) === 'text') {
    return isHkPhotoModeRequiredFlag(mode) ? 'Foto Wajib' : 'Foto Opsional';
  }
  return (
    HK_PA_PHOTO_MODE_OPTIONS.find((o) => o.value === mode)?.shortLabel ??
    'Foto Wajib'
  );
}

export function resolveHkPhotoRequirement(
  question: Pick<HkPaQuestionTemplate, 'photoMode' | 'photoRequired' | 'type'>,
  yesNo: 'yes' | 'no' | null | undefined
): {
  mode: HkPaPhotoMode;
  required: boolean;
  disabled: boolean;
  statusLabel: string;
  disabledReason: string;
} {
  const rawMode = normalizeHkPaPhotoMode(question.photoMode, question.photoRequired);
  if (normalizeHkPaQuestionType(question.type) === 'text') {
    const required = isHkPhotoModeRequiredFlag(rawMode);
    return {
      mode: required ? 'required' : 'optional',
      required,
      disabled: false,
      statusLabel: required ? 'Foto Wajib *' : 'Foto Opsional',
      disabledReason: '',
    };
  }
  const mode = rawMode;
  switch (mode) {
    case 'required':
      return {
        mode,
        required: true,
        disabled: false,
        statusLabel: 'Foto Wajib *',
        disabledReason: '',
      };
    case 'optional':
      return {
        mode,
        required: false,
        disabled: false,
        statusLabel: 'Foto Opsional',
        disabledReason: '',
      };
    case 'required_yes_disable_no':
      return {
        mode,
        required: yesNo === 'yes',
        disabled: yesNo === 'no',
        statusLabel:
          yesNo === 'no'
            ? 'Foto Nonaktif (No)'
            : yesNo === 'yes'
              ? 'Foto Wajib *'
              : 'Wajib saat Yes · Nonaktif saat No',
        disabledReason: 'Upload foto dinonaktifkan karena jawaban No.',
      };
    case 'required_no_disable_yes':
      return {
        mode,
        required: yesNo === 'no',
        disabled: yesNo === 'yes',
        statusLabel:
          yesNo === 'yes'
            ? 'Foto Nonaktif (Yes)'
            : yesNo === 'no'
              ? 'Foto Wajib *'
              : 'Wajib saat No · Nonaktif saat Yes',
        disabledReason: 'Upload foto dinonaktifkan karena jawaban Yes.',
      };
    case 'optional_yes_disable_no':
      return {
        mode,
        required: false,
        disabled: yesNo === 'no',
        statusLabel:
          yesNo === 'no'
            ? 'Foto Nonaktif (No)'
            : 'Opsional (Nonaktif saat No)',
        disabledReason: 'Upload foto dinonaktifkan karena jawaban No.',
      };
    case 'optional_no_disable_yes':
      return {
        mode,
        required: false,
        disabled: yesNo === 'yes',
        statusLabel:
          yesNo === 'yes'
            ? 'Foto Nonaktif (Yes)'
            : 'Opsional (Nonaktif saat Yes)',
        disabledReason: 'Upload foto dinonaktifkan karena jawaban Yes.',
      };
  }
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
