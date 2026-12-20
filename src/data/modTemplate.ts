export type ModQuestionType = 'yes_no' | 'text' | 'photo';

export type ModVerificationType = 'photo' | 'code' | 'qr' | 'none';

export type ModPhotoConditionMode =
  | 'always_optional'
  | 'always_required'
  | 'required_if_yes'
  | 'required_if_no'
  | 'required_yes_disable_no'
  | 'required_no_disable_yes'
  | 'disabled_if_no'
  | 'disabled_if_yes';

export const MOD_PHOTO_CONDITION_OPTIONS: ReadonlyArray<{
  value: ModPhotoConditionMode;
  label: string;
  shortLabel: string;
}> = [
  { value: 'always_optional', label: 'Opsional (selalu aktif)', shortLabel: 'Opsional' },
  { value: 'always_required', label: 'Wajib (selalu aktif)', shortLabel: 'Wajib' },
  { value: 'required_if_yes', label: 'Wajib jika jawaban acuan = Ya', shortLabel: 'Wajib jika Ya' },
  { value: 'required_if_no', label: 'Wajib jika jawaban acuan = Tidak', shortLabel: 'Wajib jika Tidak' },
  {
    value: 'required_yes_disable_no',
    label: 'Wajib jika Ya, nonaktif jika Tidak',
    shortLabel: 'Wajib Ya · Nonaktif Tidak',
  },
  {
    value: 'required_no_disable_yes',
    label: 'Wajib jika Tidak, nonaktif jika Ya',
    shortLabel: 'Wajib Tidak · Nonaktif Ya',
  },
  {
    value: 'disabled_if_no',
    label: 'Opsional jika Ya, nonaktif jika Tidak',
    shortLabel: 'Opsional · Nonaktif Tidak',
  },
  {
    value: 'disabled_if_yes',
    label: 'Opsional jika Tidak, nonaktif jika Ya',
    shortLabel: 'Opsional · Nonaktif Ya',
  },
] as const;

const MOD_PHOTO_CONDITION_SET = new Set<string>(
  MOD_PHOTO_CONDITION_OPTIONS.map((o) => o.value)
);

export interface ModQuestionTemplate {
  id: string;
  label: string;
  type: ModQuestionType;
  maxSizeMb?: number;
  required?: boolean;
  photoConditionMode?: ModPhotoConditionMode;
  photoDependsOnQuestionId?: string;
}

export function normalizeModPhotoConditionMode(
  raw: unknown,
  fallbackRequired?: boolean
): ModPhotoConditionMode {
  if (typeof raw === 'string' && MOD_PHOTO_CONDITION_SET.has(raw)) {
    return raw as ModPhotoConditionMode;
  }
  return fallbackRequired ? 'always_required' : 'always_optional';
}

export function getModPhotoConditionShortLabel(
  question: Pick<ModQuestionTemplate, 'photoConditionMode' | 'required'>
): string {
  const mode = normalizeModPhotoConditionMode(
    question.photoConditionMode,
    question.required
  );
  return (
    MOD_PHOTO_CONDITION_OPTIONS.find((o) => o.value === mode)?.shortLabel ??
    'Opsional'
  );
}

export interface ModResolvedPhotoRequirement {
  mode: ModPhotoConditionMode;
  isConditional: boolean;
  required: boolean;
  disabled: boolean;
  dependsOnQuestionId?: string;
  dependsOnLabel?: string;
  dependsOnAnswer?: 'yes' | 'no';
  hint: string;
}

export function findModPhotoReferenceQuestion(
  subQuestions: readonly ModQuestionTemplate[],
  photoQuestion: ModQuestionTemplate
): ModQuestionTemplate | undefined {
  const explicitId = (photoQuestion.photoDependsOnQuestionId || '').trim();
  if (explicitId) {
    const found = subQuestions.find(
      (item) => item.id === explicitId && item.type === 'yes_no'
    );
    if (found) return found;
  }
  // Automatic fallback: closest preceding Yes/No question in the same sub-section
  const idx = subQuestions.findIndex((item) => item.id === photoQuestion.id);
  const limit = idx >= 0 ? idx : subQuestions.length;
  for (let i = limit - 1; i >= 0; i -= 1) {
    if (subQuestions[i]?.type === 'yes_no') {
      return subQuestions[i];
    }
  }
  return undefined;
}

export function resolveModPhotoRequirement(
  subQuestions: readonly ModQuestionTemplate[],
  photoQuestion: ModQuestionTemplate,
  answers: Record<string, { yesNo?: 'yes' | 'no' | null } | undefined>
): ModResolvedPhotoRequirement {
  const mode = normalizeModPhotoConditionMode(
    photoQuestion.photoConditionMode,
    photoQuestion.required
  );

  if (mode === 'always_required') {
    return {
      mode,
      isConditional: false,
      required: true,
      disabled: false,
      hint: 'Foto wajib diunggah.',
    };
  }
  if (mode === 'always_optional') {
    return {
      mode,
      isConditional: false,
      required: false,
      disabled: false,
      hint: 'Foto bersifat opsional.',
    };
  }

  const refQ = findModPhotoReferenceQuestion(subQuestions, photoQuestion);
  if (!refQ) {
    return {
      mode,
      isConditional: true,
      required: false,
      disabled: false,
      hint: 'Belum ada pertanyaan Yes/No acuan (dianggap opsional).',
    };
  }

  const rawAns = answers[refQ.id]?.yesNo;
  const refAns: 'yes' | 'no' | undefined =
    rawAns === 'yes' || rawAns === 'no' ? rawAns : undefined;
  const shortRef =
    refQ.label.length > 60 ? `${refQ.label.slice(0, 57)}...` : refQ.label;

  let required = false;
  let disabled = false;
  let hint = '';

  switch (mode) {
    case 'required_if_yes':
      required = refAns === 'yes';
      hint =
        refAns === 'yes'
          ? `Wajib karena "${shortRef}" dijawab Yes.`
          : refAns === 'no'
            ? `Opsional karena "${shortRef}" dijawab No.`
            : `Wajib jika "${shortRef}" dijawab Yes.`;
      break;
    case 'required_if_no':
      required = refAns === 'no';
      hint =
        refAns === 'no'
          ? `Wajib karena "${shortRef}" dijawab No.`
          : refAns === 'yes'
            ? `Opsional karena "${shortRef}" dijawab Yes.`
            : `Wajib jika "${shortRef}" dijawab No.`;
      break;
    case 'required_yes_disable_no':
      required = refAns === 'yes';
      disabled = refAns === 'no';
      hint =
        refAns === 'yes'
          ? `Wajib karena "${shortRef}" dijawab Yes.`
          : refAns === 'no'
            ? `Upload foto dinonaktifkan karena "${shortRef}" dijawab No.`
            : `Wajib jika "${shortRef}" dijawab Yes, nonaktif jika No.`;
      break;
    case 'required_no_disable_yes':
      required = refAns === 'no';
      disabled = refAns === 'yes';
      hint =
        refAns === 'no'
          ? `Wajib karena "${shortRef}" dijawab No.`
          : refAns === 'yes'
            ? `Upload foto dinonaktifkan karena "${shortRef}" dijawab Yes.`
            : `Wajib jika "${shortRef}" dijawab No, nonaktif jika Yes.`;
      break;
    case 'disabled_if_no':
      disabled = refAns === 'no';
      hint =
        refAns === 'no'
          ? `Upload foto dinonaktifkan karena "${shortRef}" dijawab No.`
          : `Opsional saat "${shortRef}" dijawab Yes, nonaktif jika No.`;
      break;
    case 'disabled_if_yes':
      disabled = refAns === 'yes';
      hint =
        refAns === 'yes'
          ? `Upload foto dinonaktifkan karena "${shortRef}" dijawab Yes.`
          : `Opsional saat "${shortRef}" dijawab No, nonaktif jika Yes.`;
      break;
  }

  return {
    mode,
    isConditional: true,
    required,
    disabled,
    dependsOnQuestionId: refQ.id,
    dependsOnLabel: refQ.label,
    dependsOnAnswer: refAns,
    hint,
  };
}

export interface ModSubSectionTemplate {
  id: string;
  no: number;
  pdfHeaderNo?: number;
  sectionId: string;
  title: string;
  pdfTitle: string;
  instruction: string;
  defaultVerificationType: ModVerificationType;
  defaultTargetLabel: string;
  defaultTargetDescription: string;
  defaultExpectedCode?: string;
  defaultActiveDayOffset?: 0 | 1;
  defaultActiveStartTime?: string;
  defaultActiveEndTime?: string;
  questions: ModQuestionTemplate[];
}

export interface ModSectionTemplate {
  id: string;
  order: number;
  title: string;
  subSections: ModSubSectionTemplate[];
}

function makeCorridorQuestions(floorLabel: string, prefix: string): ModQuestionTemplate[] {
  return [
    { id: `${prefix}_lighting`, label: `Corridor ${floorLabel} lighting good?`, type: 'yes_no' },
    { id: `${prefix}_clean`, label: `Corridor ${floorLabel} cleanliness?`, type: 'yes_no' },
    { id: `${prefix}_rs`, label: `Corridor ${floorLabel} Room service clearance?`, type: 'yes_no' },
    { id: `${prefix}_defect`, label: `Corridor ${floorLabel} free defect?`, type: 'yes_no' },
    { id: `${prefix}_carpet`, label: `Corridor ${floorLabel} carpet in good condition?`, type: 'yes_no' },
    { id: `${prefix}_music`, label: `Archipelago music ON at corridor ${floorLabel}?`, type: 'yes_no' },
    { id: `${prefix}_pantry`, label: `Housekeeping pantry ${floorLabel} neat, tidy and cleanliness?`, type: 'yes_no' },
    {
      id: `${prefix}_apar`,
      label: `APAR ${floorLabel} (random) in clean condition and always checked (check papper checklist)?`,
      type: 'yes_no',
    },
    {
      id: `${prefix}_pic`,
      label: `Picture ${floorLabel} corridor (Maximum file size 10 Mb)`,
      type: 'photo',
      maxSizeMb: 10,
    },
  ];
}

function makeDispenserQuestions(floorLabel: string, prefix: string): ModQuestionTemplate[] {
  return [
    {
      id: `${prefix}_center`,
      label: `Corridor ${floorLabel} water dispenser (Center) clean and water below/more than half a gallon?`,
      type: 'yes_no',
    },
    {
      id: `${prefix}_north`,
      label: `Corridor ${floorLabel} water dispenser (North) clean and water below/more than half a gallon?`,
      type: 'yes_no',
    },
    {
      id: `${prefix}_south`,
      label: `Corridor ${floorLabel} water dispenser (South) clean and water below/more than half a gallon?`,
      type: 'yes_no',
    },
  ];
}

function makeSpotCheckQuestions(prefix: string): ModQuestionTemplate[] {
  return [
    { id: `${prefix}_pic_name`, label: 'Type PIC name who pick up the call', type: 'text' },
    { id: `${prefix}_rings`, label: 'How many rings PIC need to pick up the call?', type: 'text' },
    { id: `${prefix}_remark_rings`, label: 'Remark for rings', type: 'text' },
  ];
}

function makeGuestCommentQuestions(prefix: string, vipLabel = false): ModQuestionTemplate[] {
  return [
    {
      id: `${prefix}_guest_name`,
      label: vipLabel ? 'Guest name / VIP Guest' : 'Guest Name',
      type: 'text',
    },
    { id: `${prefix}_room_no`, label: 'Room Number', type: 'text' },
    { id: `${prefix}_comment`, label: vipLabel ? 'Guest comment' : 'Comment', type: 'text' },
  ];
}

function makeStairQuestions(prefix: string): ModQuestionTemplate[] {
  return [
    { id: `${prefix}_8f`, label: '8th floor emergency stair is clean and clear?', type: 'yes_no' },
    { id: `${prefix}_7f`, label: '7th floor emergency stair is clean and clear?', type: 'yes_no' },
    { id: `${prefix}_6f`, label: '6th floor emergency stair is clean and clear?', type: 'yes_no' },
    { id: `${prefix}_5f`, label: '5th floor emergency stair is clean and clear?', type: 'yes_no' },
    { id: `${prefix}_3f`, label: '3rd floor emergency stair is clean and clear?', type: 'yes_no' },
    { id: `${prefix}_2f`, label: '2nd floor emergency stair is clean and clear?', type: 'yes_no' },
    { id: `${prefix}_1f`, label: '1st floor emergency stair is clean and clear?', type: 'yes_no' },
  ];
}

export const MOD_SECTIONS_TEMPLATE: ModSectionTemplate[] = [
  {
    id: 'sec_project',
    order: 1,
    title: 'Project',
    subSections: [
      {
        id: 'sub_1',
        no: 1,
        sectionId: 'sec_project',
        title: 'Project (8AM-12PM)',
        pdfTitle: 'Project (8AM-12PM)',
        instruction: 'Check all departement operation and make sure running well.',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Area Proyek / Papan Operasional Departemen',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area proyek departemen (atau papan catatan OO Room / unit AC yang sedang dikerjakan).',
        questions: [
          { id: 'q_1_hk', label: 'Housekeeping project Room maintenance (OO)', type: 'yes_no' },
          { id: 'q_1_eng', label: 'Engineering project Project cleaning AC', type: 'yes_no' },
          { id: 'q_1_fb', label: 'Food and beverage project Set up dinner', type: 'yes_no' },
          { id: 'q_1_oo625', label: 'Room O/O (out of order) 625', type: 'yes_no' },
        ],
      },
    ],
  },
  {
    id: 'sec_breakfast',
    order: 2,
    title: 'Breakfast',
    subSections: [
      {
        id: 'sub_2',
        no: 2,
        sectionId: 'sec_breakfast',
        title: 'Breakfast (7-10 AM)',
        pdfTitle: 'Breakfast (7-10 AM)',
        instruction:
          'You need to check all stall has set with standard set up, check restaurant cleanliness and make sure all operational smoothly',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Area Buffet Stall / Restoran Lumbung',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area stall sarapan atau suasana Lumbung Restaurant.',
        questions: [
          { id: 'q_2_std', label: 'Breakfast set up meet standard?', type: 'yes_no' },
          { id: 'q_2_clean', label: 'Lumbung Restaurant cleanliness indoor/outdoor', type: 'yes_no' },
          { id: 'q_2_pic', label: 'Pictures breakfast section', type: 'photo', maxSizeMb: 10 },
        ],
      },
      {
        id: 'sub_3',
        no: 3,
        sectionId: 'sec_breakfast',
        title: 'Guest Comment (7-10AM) — Tamu #1',
        pdfTitle: 'Guest Comment (7-10AM)',
        instruction:
          'You have to at least courtessy with 3 guest rooms/tables. You may have breakfast with the guest. Max you allowed to treat them coffee as courtesy.',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Nomor Meja / Area Makan Tamu Sarapan #1',
        defaultTargetDescription:
          'Arahkan kamera belakang ke nomor meja restoran atau area tamu sarapan yang sedang disapa.',
        questions: makeGuestCommentQuestions('q_3'),
      },
      {
        id: 'sub_4',
        no: 4,
        sectionId: 'sec_breakfast',
        title: 'Guest Comment (7-10AM) — Tamu #2',
        pdfTitle: '',
        instruction: '',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Nomor Meja / Area Makan Tamu Sarapan #2',
        defaultTargetDescription:
          'Arahkan kamera belakang ke nomor meja atau area restoran tamu sarapan ke-2.',
        questions: makeGuestCommentQuestions('q_4'),
      },
      {
        id: 'sub_5',
        no: 5,
        sectionId: 'sec_breakfast',
        title: 'Guest Comment (7-10AM) — Tamu #3',
        pdfTitle: '',
        instruction: '',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Nomor Meja / Area Makan Tamu Sarapan #3',
        defaultTargetDescription:
          'Arahkan kamera belakang ke nomor meja atau area restoran tamu sarapan ke-3.',
        questions: makeGuestCommentQuestions('q_5'),
      },
    ],
  },
  {
    id: 'sec_lobby',
    order: 3,
    title: 'Lobby Area (1st Floor)',
    subSections: [
      {
        id: 'sub_6',
        no: 6,
        sectionId: 'sec_lobby',
        title: 'Lobby Area (8AM-4PM)',
        pdfTitle: 'Lobby Area (8AM-4PM)',
        instruction: 'Check lobby area and lift',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Area Lobby / Meja Resepsionis / Pintu Lift Lantai 1',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area lobby utama, meja Front Office, atau pintu lift lantai 1.',
        questions: [
          { id: 'q_6_aroma', label: 'Aromatherapy at Lobby ON?', type: 'yes_no' },
          { id: 'q_6_music', label: 'Archipelago music ON? (check at PC FO Desk)', type: 'yes_no' },
          { id: 'q_6_lobby_clean', label: 'Lobby cleanliness?', type: 'yes_no' },
          { id: 'q_6_lift_clean', label: 'Lift cleanliness', type: 'yes_no' },
          {
            id: 'q_6_lift_east',
            label: 'Lift east emergency button normal? (wait until FO respond)',
            type: 'yes_no',
          },
          {
            id: 'q_6_lift_west',
            label: 'Lift west emergency button normal? (wait until FO respond)',
            type: 'yes_no',
          },
          { id: 'q_6_promo', label: 'Lift promo items good and updated?', type: 'yes_no' },
          {
            id: 'q_6_pic',
            label: 'Picture lobby section (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_7',
        no: 7,
        sectionId: 'sec_lobby',
        title: 'Room Control (8AM-5PM)',
        pdfTitle: 'Room Control (8AM-5PM)',
        instruction:
          "Check room control temperature and humidity. You need to check and see temperature device inside room control Don't forget to lock the room control after you go out",
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Alat Pengukur Suhu & Kelembaban / Panel Room Control',
        defaultTargetDescription:
          'Arahkan kamera belakang ke perangkat thermo-hygrometer atau panel di dalam Room Control.',
        questions: [
          {
            id: 'q_7_apar',
            label: 'APAR sales office in clean condition and always checked (check papper checklist)?',
            type: 'yes_no',
          },
          { id: 'q_7_neat', label: 'Room control neat, tidy and clean condition?', type: 'yes_no' },
          {
            id: 'q_7_temp',
            label: 'Is room temperature between 20 - 24 degrees Celsius?',
            type: 'yes_no',
          },
          { id: 'q_7_hum', label: 'Is room humidity between 40% to 60%?', type: 'yes_no' },
          {
            id: 'q_7_pic',
            label: 'Take picture temperature and humidity device (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_8',
        no: 8,
        sectionId: 'sec_lobby',
        title: 'Sire Meeting Room (8AM-10PM)',
        pdfTitle: 'Sire Meeting Room (8AM-10PM)',
        instruction: 'Check Sire meeting room condition and make sure all condition is good',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Ruang Meeting Sire (Pintu / Interior Meja & Kursi)',
        defaultTargetDescription:
          'Arahkan kamera belakang ke papan nama pintu atau bagian dalam Sire Meeting Room.',
        questions: [
          { id: 'q_8_clean', label: 'Cleanliness and odor free?', type: 'yes_no' },
          { id: 'q_8_ac', label: 'AC / lighting good?', type: 'yes_no' },
          { id: 'q_8_setup', label: 'Meet standard set up?', type: 'yes_no' },
          {
            id: 'q_8_pic',
            label: 'Picture Sire Meeting Room (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_9',
        no: 9,
        sectionId: 'sec_lobby',
        title: 'Semeti Meeting Room (8AM-10PM)',
        pdfTitle: 'Semeti Meeting Room (8AM-10PM)',
        instruction: 'Check Semeti meeting room condition and make sure all condition is good',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Ruang Meeting Semeti',
        defaultTargetDescription:
          'Arahkan kamera belakang ke papan nama atau area dalam Semeti Meeting Room.',
        questions: [
          { id: 'q_9_clean', label: 'Cleanliness and odor free?', type: 'yes_no' },
          { id: 'q_9_ac', label: 'AC / lighting good?', type: 'yes_no' },
          { id: 'q_9_setup', label: 'Meet standard set up?', type: 'yes_no' },
          {
            id: 'q_9_pic',
            label: 'Picture Semeti Meeting Room (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_10',
        no: 10,
        sectionId: 'sec_lobby',
        title: 'Public Toilet (11AM-7PM)',
        pdfTitle: 'Public Toilet (11AM-7PM)',
        instruction: 'Check toilet cleanliness and make sure no puddle',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Area Wastafel Toilet Lantai 1 / Banquet Store',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area Public Toilet lantai 1 atau pintu Banquet Store.',
        questions: [
          { id: 'q_10_bq', label: 'Banquet store (FB Office) cleanliness and odor free', type: 'yes_no' },
          {
            id: 'q_10_toilet',
            label: 'Toilet 1st floor cleanliness, below/more than half tissue, soap, and odor free?',
            type: 'yes_no',
          },
          {
            id: 'q_10_pic',
            label: 'Picture Banquet Store and Toilet 1F (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_11',
        no: 11,
        sectionId: 'sec_lobby',
        title: 'Room Genzet (10AM-6PM)',
        pdfTitle: 'Room Genzet (10AM-6PM)',
        instruction: 'Check room genzet cleanliness and voltage. Make sure you go with engineering staf.',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Panel / Unit Mesin Ruang Genset',
        defaultTargetDescription:
          'Arahkan kamera belakang ke mesin genset atau panel indikator tegangan (24V-28V).',
        questions: [
          { id: 'q_11_clean', label: 'Cleanliness and odor free?', type: 'yes_no' },
          { id: 'q_11_volt', label: 'Voltage betwen 24V-28V', type: 'yes_no' },
          { id: 'q_11_out', label: 'Outdoor genzet room clean condition?', type: 'yes_no' },
          {
            id: 'q_11_pic',
            label: 'Picture Genzet Room (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
    ],
  },
  {
    id: 'sec_2f',
    order: 4,
    title: '2nd Floor',
    subSections: [
      {
        id: 'sub_12',
        no: 12,
        sectionId: 'sec_2f',
        title: 'Senggigi Ballroom',
        pdfTitle: 'Senggigi Ballroom',
        instruction:
          'Check Senggigi Ballroom condition and videotron. you can turning on videotron to make sure LED condition is good',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Senggigi Ballroom / Layar Videotron LED',
        defaultTargetDescription:
          'Arahkan kamera belakang ke interior Senggigi Ballroom atau panel layar Videotron.',
        questions: [
          { id: 'q_12_clean', label: 'Cleanliness and odor free?', type: 'yes_no' },
          { id: 'q_12_ac', label: 'AC / lighting good?', type: 'yes_no' },
          { id: 'q_12_setup', label: 'Meet standard set up?', type: 'yes_no' },
          { id: 'q_12_video', label: 'Videotron panel and electricity good?', type: 'yes_no' },
          {
            id: 'q_12_pic',
            label: 'Picture Senggigi Ballroom (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_13',
        no: 13,
        sectionId: 'sec_2f',
        title: 'Sekotong Meeting Room',
        pdfTitle: 'Sekotong Meeting Room',
        instruction: 'Check Sekotong meeting room condition and make sure all condition is good',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Ruang Meeting Sekotong Lantai 2',
        defaultTargetDescription:
          'Arahkan kamera belakang ke papan nama pintu atau ruangan dalam Sekotong Meeting Room.',
        questions: [
          { id: 'q_13_clean', label: 'Cleanliness and odor free?', type: 'yes_no' },
          { id: 'q_13_ac', label: 'AC / lighting good?', type: 'yes_no' },
          { id: 'q_13_setup', label: 'Meet standard set up?', type: 'yes_no' },
          {
            id: 'q_13_pic',
            label: 'Picture Sekotong Meeting Room (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_14',
        no: 14,
        sectionId: 'sec_2f',
        title: '2nd Floor Area',
        pdfTitle: '2nd Floor Area',
        instruction:
          'Check foyer condition, mushola, public toilet, pastry and banquet store. Make sure you check detail every area.',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Area Foyer Lantai 2 / Mushola / Pastry / APAR',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area foyer lantai 2, mushola, atau APAR Pastry.',
        questions: [
          { id: 'q_14_mushola', label: 'Mushola cleanliness, neat, tidy and odor free?', type: 'yes_no' },
          {
            id: 'q_14_bq_side',
            label: 'Banquet store side of mushola cleanliness, neat, tidy and odor free?',
            type: 'yes_no',
          },
          { id: 'q_14_2f', label: '2nd floor area is cleanliness?', type: 'yes_no' },
          {
            id: 'q_14_pic1',
            label: 'Picture mushola, banquet store, and 2nd floor area (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
          { id: 'q_14_bq_clean', label: 'Banquet store cleanliness and odor free', type: 'yes_no' },
          {
            id: 'q_14_toilet',
            label: 'Toilet 2nd floor cleanliness, below/more than half tissue, soap, and odor free?',
            type: 'yes_no',
          },
          {
            id: 'q_14_apar',
            label: 'APAR pastry in clean condition and always checked (check papper checklist)?',
            type: 'yes_no',
          },
          { id: 'q_14_pastry', label: 'Pastry cleanliness and odor free', type: 'yes_no' },
          {
            id: 'q_14_pic2',
            label: 'Picture Banquet Store, Toilet 2F, and Pastry (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_15',
        no: 15,
        sectionId: 'sec_2f',
        title: 'Seger Meeting Room',
        pdfTitle: 'Seger Meeting Room',
        instruction: 'Check Seger meeting room condition and public toilet Seger meeting room',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Ruang Meeting Seger Lantai 2',
        defaultTargetDescription:
          'Arahkan kamera belakang ke papan nama pintu atau interior Seger Meeting Room.',
        questions: [
          { id: 'q_15_clean', label: 'Cleanliness and odor free?', type: 'yes_no' },
          { id: 'q_15_ac', label: 'AC / lighting good?', type: 'yes_no' },
          { id: 'q_15_setup', label: 'Meet standard set up?', type: 'yes_no' },
          { id: 'q_15_toilet', label: 'Toilet Seger cleanliness and odor free?', type: 'yes_no' },
          { id: 'q_15_foyer', label: 'Foyer Seger cleanliness and odor free?', type: 'yes_no' },
          {
            id: 'q_15_pic',
            label: 'Picture Seger Meeting Room (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
    ],
  },
  {
    id: 'sec_basement',
    order: 5,
    title: 'Basement Area',
    subSections: [
      {
        id: 'sub_16',
        no: 16,
        sectionId: 'sec_basement',
        title: 'Gas Room',
        pdfTitle: 'Gas Room',
        instruction: 'Check gas room condition, gas stock and parking car area',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Tabung / Ruang Gas & Area Parkir Mobil Basement',
        defaultTargetDescription:
          'Arahkan kamera belakang ke rak tabung gas atau papan penanda Gas Room basement.',
        questions: [
          { id: 'q_16_clean', label: 'Clean condition?', type: 'yes_no' },
          { id: 'q_16_stock', label: 'Gas botol stock?', type: 'yes_no' },
          { id: 'q_16_park', label: 'Parking lot cars cleanliness?', type: 'yes_no' },
          { id: 'q_16_pic', label: 'Picture Gas Room (Maximum file size 10 Mb)', type: 'photo', maxSizeMb: 10 },
        ],
      },
      {
        id: 'sub_17',
        no: 17,
        sectionId: 'sec_basement',
        title: 'Garbage Room',
        pdfTitle: 'Garbage Room',
        instruction: 'Check garbage room, parking motorcycle, and smooking area',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Area Garbage Room / Smoking Area / Parkir Motor',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area Garbage Room atau area smoking/parkir motor basement.',
        questions: [
          { id: 'q_17_clean', label: 'Garbage room clean condition?', type: 'yes_no' },
          { id: 'q_17_vendor', label: 'Garbage has been take out by vendor?', type: 'yes_no' },
          { id: 'q_17_smoke', label: 'Smooking area in clean condition?', type: 'yes_no' },
          { id: 'q_17_moto', label: 'Motorcycle parking area in clean condition?', type: 'yes_no' },
          {
            id: 'q_17_pic',
            label: 'Picture Garbage and smooking area (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_18',
        no: 18,
        sectionId: 'sec_basement',
        title: 'Office Area Basement',
        pdfTitle: 'Office Area Basement',
        instruction: 'Check all office area',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Papan ERT / Kantor Security, Engineering, atau HK Basement',
        defaultTargetDescription:
          'Arahkan kamera belakang ke papan Emergency Response Team (ERT) atau koridor kantor basement.',
        questions: [
          { id: 'q_18_sec', label: 'Security office is clean condition?', type: 'yes_no' },
          { id: 'q_18_eng', label: 'Engineering office clean condition?', type: 'yes_no' },
          { id: 'q_18_hk', label: 'Housekeeping office clean condition?', type: 'yes_no' },
          {
            id: 'q_18_apar',
            label: 'Check 1 APAR at basement area (random) to make sure APAR in clean condition and always checked (check papper checklist)?',
            type: 'yes_no',
          },
          { id: 'q_18_corr', label: 'Corridor basement and stair to 1st floor clean condition?', type: 'yes_no' },
          {
            id: 'q_18_pic_office',
            label: 'Picture basement office (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
          { id: 'q_18_ert_upd', label: 'ERT has been update (no blank data)?', type: 'yes_no' },
          { id: 'q_18_ert_val', label: 'ERT data is valid, check schedule staff and contact PIC?', type: 'yes_no' },
          { id: 'q_18_pic_ert', label: 'Picture ERT (Maximum file size 10 Mb)', type: 'photo', maxSizeMb: 10 },
        ],
      },
      {
        id: 'sub_19',
        no: 19,
        sectionId: 'sec_basement',
        title: 'Canteen Area',
        pdfTitle: 'Canteen Area',
        instruction: 'Check canteen area and locker cleanliness',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Area Kantin Karyawan / Meja Lauk / Loker',
        defaultTargetDescription:
          'Arahkan kamera belakang ke ruang kantin karyawan atau area loker staf.',
        questions: [
          { id: 'q_19_clean', label: 'Canteen in clean condition and odor free?', type: 'yes_no' },
          { id: 'q_19_menu', label: 'Describe menu', type: 'text' },
          { id: 'q_19_locker_m', label: 'Locker male in clean condition', type: 'yes_no' },
          { id: 'q_19_locker_f', label: 'Locker female in clean condition', type: 'yes_no' },
          {
            id: 'q_19_pic',
            label: 'Picture canteen and locker (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_20',
        no: 20,
        sectionId: 'sec_basement',
        title: 'Toilet Staf',
        pdfTitle: 'Toilet Staf',
        instruction: 'Check toilet staf and musholla',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Mushola & Toilet Staf Basement',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area mushola atau wastafel/pintu toilet staf basement.',
        questions: [
          { id: 'q_20_mushola', label: 'Mushola in clean condition and odor free?', type: 'yes_no' },
          { id: 'q_20_toilet', label: 'Toilet in clean condition and odor free?', type: 'yes_no' },
          {
            id: 'q_20_pic',
            label: 'Picture mushola and toilet (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
    ],
  },
  {
    id: 'sec_monitor_cio',
    order: 6,
    title: 'Monitor check in/ check out',
    subSections: [
      {
        id: 'sub_21',
        no: 21,
        sectionId: 'sec_monitor_cio',
        title: 'Monitor check in/check out (11AM-3PM) — Tamu #1',
        pdfTitle: 'Monitor check in/check out (11AM-3PM)',
        instruction:
          'Welcoming and escorting at least 3 arrival guest (specially SUITE & VIP) you must introduce yourself as the Manager on Duty.',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Area Lobby Check-in / Pintu Kamar Tamu Kedatangan #1',
        defaultTargetDescription:
          'Arahkan kamera belakang ke meja FO Check-in atau lorong pengantaran tamu Suite/VIP #1.',
        questions: makeGuestCommentQuestions('q_21', true),
      },
      {
        id: 'sub_22',
        no: 22,
        sectionId: 'sec_monitor_cio',
        title: 'Monitor check in/check out — Tamu #2',
        pdfTitle: '',
        instruction: '',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Area Lobby Check-in / Pengantaran Tamu #2',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area FO Check-in atau pintu kamar tamu kedatangan ke-2.',
        questions: makeGuestCommentQuestions('q_22', true),
      },
      {
        id: 'sub_23',
        no: 23,
        sectionId: 'sec_monitor_cio',
        title: 'Monitor check in/check out — Tamu #3',
        pdfTitle: '',
        instruction: '',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Area Lobby Check-in / Pengantaran Tamu #3',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area FO Check-in atau pintu kamar tamu kedatangan ke-3.',
        questions: makeGuestCommentQuestions('q_23', true),
      },
    ],
  },
  {
    id: 'sec_3room_ea',
    order: 7,
    title: 'Check 3 Room E/A',
    subSections: [
      {
        id: 'sub_24',
        no: 24,
        sectionId: 'sec_3room_ea',
        title: 'Check 3 Room E/A (9AM-2PM) — Kamar #1',
        pdfTitle: 'Check 3 Room E/A (9AM-2PM)',
        instruction:
          'Check 3 rooms E/A random. You can ask room number to FO or joining with HKS for update room status to VCC',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Nomor Pintu Kamar / Interior Kamar E/A #1',
        defaultTargetDescription:
          'Arahkan kamera belakang ke angka nomor pintu kamar yang diperiksa atau interior tempat tidur/kamar mandi.',
        questions: [
          { id: 'q_24_room', label: 'Room number', type: 'text' },
          {
            id: 'q_24_defect',
            label: 'Free from defect (TV Channel, wifi, water preasure, lighting, painting & furniture)?',
            type: 'yes_no',
          },
          {
            id: 'q_24_clean',
            label: 'Cleanliness (linen, towel, toilet bowl, under bed, mini bar, kettle jug)?',
            type: 'yes_no',
          },
          { id: 'q_24_odor', label: 'Room odor (bathroom and bedroom)?', type: 'yes_no' },
          {
            id: 'q_24_pic',
            label: 'Picture 3 rooms E/A (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_25',
        no: 25,
        sectionId: 'sec_3room_ea',
        title: 'Check 3 Room E/A — Kamar #2',
        pdfTitle: '',
        instruction: '',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Nomor Pintu Kamar / Interior Kamar E/A #2',
        defaultTargetDescription:
          'Arahkan kamera belakang ke angka nomor pintu kamar ke-2 atau kondisi dalam kamar.',
        questions: [
          { id: 'q_25_room', label: 'Room number', type: 'text' },
          {
            id: 'q_25_defect',
            label: 'Defect (TV Channel, wifi, water preasure, lighting, painting & furniture)?',
            type: 'yes_no',
          },
          {
            id: 'q_25_clean',
            label: 'Cleanliness (linen, towel, toilet bowl, under bed, mini bar, kettle jug)?',
            type: 'yes_no',
          },
          { id: 'q_25_odor', label: 'Room odor (bathroom and bedroom)?', type: 'yes_no' },
          {
            id: 'q_25_pic',
            label: 'Picture 3 rooms E/A (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_26',
        no: 26,
        sectionId: 'sec_3room_ea',
        title: 'Check 3 Room E/A — Kamar #3',
        pdfTitle: '',
        instruction: '',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Nomor Pintu Kamar / Interior Kamar E/A #3',
        defaultTargetDescription:
          'Arahkan kamera belakang ke angka nomor pintu kamar ke-3 atau kondisi dalam kamar.',
        questions: [
          { id: 'q_26_room', label: 'Room number', type: 'text' },
          {
            id: 'q_26_defect',
            label: 'Defect (TV Channel, wifi, water preasure, lighting, painting & furniture)?',
            type: 'yes_no',
          },
          {
            id: 'q_26_clean',
            label: 'Cleanliness (linen, towel, toilet bowl, under bed, mini bar, kettle jug)?',
            type: 'yes_no',
          },
          { id: 'q_26_odor', label: 'Room odor (bathroom and bedroom)?', type: 'yes_no' },
          {
            id: 'q_26_pic',
            label: 'Picture 3 rooms E/A (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
    ],
  },
  {
    id: 'sec_spot_check',
    order: 8,
    title: 'Spot Check',
    subSections: [
      {
        id: 'sub_27',
        no: 27,
        sectionId: 'sec_spot_check',
        title: 'Front Office',
        pdfTitle: 'Front Office',
        instruction: '',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Pesawat Telepon / Meja Front Office',
        defaultTargetDescription:
          'Arahkan kamera belakang ke pesawat telepon saat melakukan panggilan spot check Front Office.',
        questions: makeSpotCheckQuestions('q_27'),
      },
      {
        id: 'sub_28',
        no: 28,
        sectionId: 'sec_spot_check',
        title: 'Lumbung restaurant',
        pdfTitle: 'Lumbung restaurant',
        instruction: '',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Pesawat Telepon Spot Check ke Lumbung Restaurant',
        defaultTargetDescription:
          'Arahkan kamera belakang ke telepon atau kasir Lumbung Restaurant saat uji dering.',
        questions: makeSpotCheckQuestions('q_28'),
      },
      {
        id: 'sub_29',
        no: 29,
        sectionId: 'sec_spot_check',
        title: 'Segara Pool Bar',
        pdfTitle: 'Segara Pool Bar',
        instruction: '',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Pesawat Telepon / Area Segara Pool Bar',
        defaultTargetDescription:
          'Arahkan kamera belakang ke pesawat telepon atau counter Segara Pool Bar saat spot check.',
        questions: makeSpotCheckQuestions('q_29'),
      },
      {
        id: 'sub_30',
        no: 30,
        sectionId: 'sec_spot_check',
        title: 'SPA',
        pdfTitle: 'SPA',
        instruction: '',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Pesawat Telepon / Area Resepsionis SPA',
        defaultTargetDescription:
          'Arahkan kamera belakang ke pesawat telepon atau meja SPA saat spot check dering.',
        questions: makeSpotCheckQuestions('q_30'),
      },
    ],
  },
  {
    id: 'sec_3f',
    order: 9,
    title: '3rd Floor',
    subSections: [
      {
        id: 'sub_31',
        no: 31,
        sectionId: 'sec_3f',
        title: 'Corridor area 3rd floor',
        pdfTitle: 'Corridor area 3rd floor',
        instruction:
          'Check all corridor area with 1 random apar. take picture while you find something not standard',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Koridor Lantai 3 / APAR / Pantry Lantai 3',
        defaultTargetDescription:
          'Arahkan kamera belakang ke lorong koridor lantai 3 atau tabung APAR lantai 3.',
        questions: makeCorridorQuestions('3rd floor', 'q_31'),
      },
      {
        id: 'sub_32',
        no: 32,
        sectionId: 'sec_3f',
        title: 'Galoon dispenser corridor 3rd floor',
        pdfTitle: 'Galoon dispenser corridor 3rd floor',
        instruction:
          'Check all galoon must be clean, water more than half galoon, and dispenser can work properly.',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Dispenser & Galon Air Koridor Lantai 3',
        defaultTargetDescription:
          'Arahkan kamera belakang ke unit dispenser air dan ketinggian galon di koridor lantai 3.',
        questions: makeDispenserQuestions('3rd floor', 'q_32'),
      },
      {
        id: 'sub_33',
        no: 33,
        sectionId: 'sec_3f',
        title: 'Pool area',
        pdfTitle: 'Pool area',
        instruction: 'Check all pool, public toilet, SPA, and Gym.',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Kolam Renang / Pool Deck / Area SPA & Gym',
        defaultTargetDescription:
          'Arahkan kamera belakang ke kolam renang, Segara Pool Deck & Bar, atau ruang Gym/SPA.',
        questions: [
          { id: 'q_33_toilet', label: 'Toilet and pool counter cleanliness and odor free?', type: 'yes_no' },
          { id: 'q_33_shower', label: 'Shower outdoor can work properly?', type: 'yes_no' },
          {
            id: 'q_33_pic_toilet',
            label: 'Picture toilet and pool counter (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
          { id: 'q_33_deck_clean', label: 'Pool deck and BAR cleanliness?', type: 'yes_no' },
          { id: 'q_33_deck_ac', label: 'Pool deck and BAR AC/lighting good?', type: 'yes_no' },
          { id: 'q_33_deck_std', label: 'Pool deck and BAR meet standard set up?', type: 'yes_no' },
          {
            id: 'q_33_pic_deck',
            label: 'Picture Pool deck and BAR (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
          { id: 'q_33_spa_clean', label: 'Room spa and gym cleanliness?', type: 'yes_no' },
          { id: 'q_33_spa_ac', label: 'Room spa and gym AC/lighting good?', type: 'yes_no' },
          { id: 'q_33_spa_std', label: 'Room spa and gym meet standard set up?', type: 'yes_no' },
          {
            id: 'q_33_pic_spa',
            label: 'Picture Room spa and gym (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_34',
        no: 34,
        sectionId: 'sec_3f',
        title: 'Setangi Meeting Room',
        pdfTitle: 'Setangi Meeting Room',
        instruction: 'Check Setangi meeting room and mushola near Setangi meeting room',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Ruang Meeting Setangi & Mushola Lantai 3',
        defaultTargetDescription:
          'Arahkan kamera belakang ke pintu atau interior Setangi Meeting Room / mushola terdekat.',
        questions: [
          { id: 'q_34_clean', label: 'Cleanliness and odor free?', type: 'yes_no' },
          { id: 'q_34_ac', label: 'AC / lighting good?', type: 'yes_no' },
          { id: 'q_34_setup', label: 'Meet standard set up?', type: 'yes_no' },
          { id: 'q_34_mushola', label: 'Mushola cleanliness and odor free?', type: 'yes_no' },
          { id: 'q_34_foyer', label: 'Foyer Setangi cleanliness and odor free?', type: 'yes_no' },
          {
            id: 'q_34_pic',
            label: 'Picture Setangi Meeting Room (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
    ],
  },
  {
    id: 'sec_5f',
    order: 10,
    title: '5th Floor',
    subSections: [
      {
        id: 'sub_35',
        no: 35,
        sectionId: 'sec_5f',
        title: 'Corridor area 5th floor',
        pdfTitle: 'Corridor area 5th floor',
        instruction:
          'Check all corridor area with 1 random apar. take picture while you find something not standard',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Koridor Lantai 5 / APAR / Pantry Lantai 5',
        defaultTargetDescription:
          'Arahkan kamera belakang ke koridor lantai 5 atau kartu cek APAR lantai 5.',
        questions: makeCorridorQuestions('5th floor', 'q_35'),
      },
      {
        id: 'sub_36',
        no: 36,
        sectionId: 'sec_5f',
        title: 'Galoon dispenser corridor 5th floor',
        pdfTitle: 'Galoon dispenser corridor 5th floor',
        instruction:
          'Check all galoon must be clean, water more than half galoon, and dispenser can work properly.',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Dispenser & Galon Air Koridor Lantai 5',
        defaultTargetDescription:
          'Arahkan kamera belakang ke dispenser air dan isi galon di koridor lantai 5.',
        questions: makeDispenserQuestions('5th floor', 'q_36'),
      },
    ],
  },
  {
    id: 'sec_6f',
    order: 11,
    title: '6th Floor',
    subSections: [
      {
        id: 'sub_37',
        no: 37,
        sectionId: 'sec_6f',
        title: 'Corridor area 6th floor',
        pdfTitle: 'Corridor area 6th floor',
        instruction:
          'Check all corridor area with 1 random apar. take picture while you find something not standard',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Koridor Lantai 6 / APAR / Pantry Lantai 6',
        defaultTargetDescription:
          'Arahkan kamera belakang ke koridor lantai 6 atau tabung APAR lantai 6.',
        questions: makeCorridorQuestions('6th floor', 'q_37'),
      },
      {
        id: 'sub_38',
        no: 38,
        sectionId: 'sec_6f',
        title: 'Galoon dispenser corridor 6th floor',
        pdfTitle: 'Galoon dispenser corridor 6th floor',
        instruction:
          'Check all galoon must be clean, water more than half galoon, and dispenser can work properly.',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Dispenser & Galon Air Koridor Lantai 6',
        defaultTargetDescription:
          'Arahkan kamera belakang ke unit dispenser air galon koridor lantai 6.',
        questions: makeDispenserQuestions('6th floor', 'q_38'),
      },
    ],
  },
  {
    id: 'sec_7f',
    order: 12,
    title: '7th Floor',
    subSections: [
      {
        id: 'sub_39',
        no: 39,
        sectionId: 'sec_7f',
        title: 'Corridor area 7th floor',
        pdfTitle: 'Corridor area 7th floor',
        instruction:
          'Check all corridor area with 1 random apar. take picture while you find something not standard',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Koridor Lantai 7 / APAR / Pantry Lantai 7',
        defaultTargetDescription:
          'Arahkan kamera belakang ke lorong koridor lantai 7 atau APAR lantai 7.',
        questions: makeCorridorQuestions('7th floor', 'q_39'),
      },
      {
        id: 'sub_40',
        no: 40,
        pdfHeaderNo: 41,
        sectionId: 'sec_7f',
        title: 'Galoon dispenser corridor 7th floor',
        pdfTitle: 'Galoon dispenser corridor 7th floor',
        instruction:
          'Check all galoon must be clean, water more than half galoon, and dispenser can work properly.',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Dispenser & Galon Air Koridor Lantai 7',
        defaultTargetDescription:
          'Arahkan kamera belakang ke dispenser air dan isi galon di koridor lantai 7.',
        questions: makeDispenserQuestions('7th floor', 'q_41'),
      },
    ],
  },
  {
    id: 'sec_8f',
    order: 13,
    title: '8th Floor',
    subSections: [
      {
        id: 'sub_42',
        no: 42,
        sectionId: 'sec_8f',
        title: 'Sembalun Ballroom',
        pdfTitle: 'Sembalun Ballroom',
        instruction:
          'Check Sembalun Ballroom condition and videotron. you can turning on videotron to make sure LED condition is good',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Sembalun Ballroom Lantai 8 / Layar Videotron',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area Sembalun Ballroom lantai 8 atau layar Videotron LED.',
        questions: [
          { id: 'q_42_clean', label: 'Cleanliness and odor free?', type: 'yes_no' },
          { id: 'q_42_ac', label: 'AC / lighting good?', type: 'yes_no' },
          { id: 'q_42_setup', label: 'Meet standard set up?', type: 'yes_no' },
          { id: 'q_42_video', label: 'Videotron panel and electricity good?', type: 'yes_no' },
          {
            id: 'q_42_pic',
            label: 'Picture Sembalun Ballroom (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_43',
        no: 43,
        sectionId: 'sec_8f',
        title: 'Foyer Area',
        pdfTitle: 'Foyer Area',
        instruction: 'Check foyer area with inclusive public toilet, banquet store, and apar condition',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Foyer Lantai 8 / Public Toilet / Store 8F',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area foyer lantai 8, APAR, atau toilet lantai 8.',
        questions: [
          { id: 'q_43_foyer', label: 'Foyer in clean condition and meet set up standard?', type: 'yes_no' },
          {
            id: 'q_43_apar',
            label: 'APAR 8th floor (random) in clean condition and always checked (check papper checklist)?',
            type: 'yes_no',
          },
          { id: 'q_43_bq', label: 'Banquet store cleanliness?', type: 'yes_no' },
          { id: 'q_43_store', label: 'Store 8F neat, tidy and cleanliness?', type: 'yes_no' },
          { id: 'q_43_toilet', label: 'Toilet 8th floor cleanliness', type: 'yes_no' },
          {
            id: 'q_43_pic',
            label: 'Picture public area 8f (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
      {
        id: 'sub_44',
        no: 44,
        sectionId: 'sec_8f',
        title: 'Room Heat Pump',
        pdfTitle: 'Room Heat Pump',
        instruction: 'Check heat pump room at 8floor',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Ruang Heat Pump Lantai 8 / Display Suhu 45-50°C',
        defaultTargetDescription:
          'Arahkan kamera belakang ke mesin Heat Pump atau layar suhu (45-50°C) di lantai 8.',
        questions: [
          { id: 'q_44_clean', label: 'Clean condition?', type: 'yes_no' },
          { id: 'q_44_temp', label: 'Temperature heat pump 45-50 degrees celcius', type: 'yes_no' },
          { id: 'q_44_out', label: 'Outdoor heat pump room cleanliness?', type: 'yes_no' },
          {
            id: 'q_44_pic',
            label: 'Picture heat pump (Maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
    ],
  },
  {
    id: 'sec_stairs',
    order: 14,
    title: 'Emergency Stair',
    subSections: [
      {
        id: 'sub_45',
        no: 45,
        sectionId: 'sec_stairs',
        title: 'Emergency Stair East',
        pdfTitle: 'Emergency Stair East',
        instruction:
          'Check emergency stair east area from south Sembalun ballroom side to 1st floor. Emergency stair must be clear and clean condition',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Tangga Darurat Timur (Sisi Sembalun Ballroom)',
        defaultTargetDescription:
          'Arahkan kamera belakang ke pintu atau anak tangga darurat sisi timur.',
        questions: makeStairQuestions('q_45'),
      },
      {
        id: 'sub_46',
        no: 46,
        sectionId: 'sec_stairs',
        title: 'Emergency Stair West',
        pdfTitle: 'Emergency Stair West',
        instruction:
          'Check emergency stair west area from west side heat pump to 1st floor. Emergency stair must be clear and clean condition',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Tangga Darurat Barat (Sisi Heat Pump)',
        defaultTargetDescription:
          'Arahkan kamera belakang ke pintu atau anak tangga darurat sisi barat.',
        questions: makeStairQuestions('q_46'),
      },
    ],
  },
  {
    id: 'sec_dinner',
    order: 15,
    title: 'Dinner',
    subSections: [
      {
        id: 'sub_47',
        no: 47,
        sectionId: 'sec_dinner',
        title: 'Dinner Lumbung Restaurant',
        pdfTitle: 'Dinner Lumbung Restaurant',
        instruction:
          'You have to at least courtesy with 3 guest rooms/ tables. You may have dinner with the guest.',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Set Up Dinner Lumbung Restaurant',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area meja / stall makan malam di Lumbung Restaurant.',
        questions: [
          { id: 'q_47_std', label: 'Dinner set up meet standard?', type: 'yes_no' },
          { id: 'q_47_clean', label: 'Lumbung Restaurant cleanliness indoor/outdoor', type: 'yes_no' },
          { id: 'q_47_pic', label: 'Pictures dinner lumbung section', type: 'photo', maxSizeMb: 10 },
        ],
      },
      {
        id: 'sub_48',
        no: 48,
        sectionId: 'sec_dinner',
        title: 'Dinner Segara Pool Bar (7PM-10PM)',
        pdfTitle: 'Dinner Segara Pool Bar (7PM-10PM)',
        instruction:
          'You have to at least courtesy with 3 guest rooms/ tables. You may have dinner with the guest.',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Set Up Dinner Segara Pool Bar',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area bar / meja makan malam di Segara Pool Bar.',
        questions: [
          { id: 'q_48_std', label: 'Segara pool bar set up meet standard?', type: 'yes_no' },
          { id: 'q_48_clean', label: 'Segara pool bar cleanliness?', type: 'yes_no' },
          { id: 'q_48_pic', label: 'Pictures dinner section', type: 'photo', maxSizeMb: 10 },
        ],
      },
      {
        id: 'sub_49',
        no: 49,
        sectionId: 'sec_dinner',
        title: 'Dinner Guest Comment — Tamu #1',
        pdfTitle: '',
        instruction: '',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Nomor Meja / Area Tamu Makan Malam #1',
        defaultTargetDescription:
          'Arahkan kamera belakang ke meja makan malam atau area tamu courtesy ke-1.',
        questions: makeGuestCommentQuestions('q_49'),
      },
      {
        id: 'sub_50',
        no: 50,
        sectionId: 'sec_dinner',
        title: 'Dinner Guest Comment — Tamu #2',
        pdfTitle: '',
        instruction: '',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Nomor Meja / Area Tamu Makan Malam #2',
        defaultTargetDescription:
          'Arahkan kamera belakang ke meja makan malam atau area tamu courtesy ke-2.',
        questions: makeGuestCommentQuestions('q_50'),
      },
      {
        id: 'sub_51',
        no: 51,
        sectionId: 'sec_dinner',
        title: 'Dinner Guest Comment — Tamu #3',
        pdfTitle: '',
        instruction: '',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Nomor Meja / Area Tamu Makan Malam #3',
        defaultTargetDescription:
          'Arahkan kamera belakang ke meja makan malam atau area tamu courtesy ke-3.',
        questions: makeGuestCommentQuestions('q_51'),
      },
    ],
  },
  {
    id: 'sec_night',
    order: 16,
    title: 'Night Check',
    subSections: [
      {
        id: 'sub_52',
        no: 52,
        sectionId: 'sec_night',
        title: 'Night Check (10PM-12PM)',
        pdfTitle: 'Night Check (10PM-12PM)',
        instruction: 'Chek all area hotel to make sure everything is good, safe and orderly',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Lampu Luar Hotel / Taman / Area Parkir Malam',
        defaultTargetDescription:
          'Arahkan kamera belakang ke area pencahayaan luar hotel, taman, dapur/APAR, atau parkir malam.',
        questions: [
          { id: 'q_52_music', label: 'Archipelago music muted at 11 PM - 7 AM?', type: 'yes_no' },
          {
            id: 'q_52_apar',
            label: 'APAR kitchen in clean condition and always checked (check papper checklist)?',
            type: 'yes_no',
          },
          { id: 'q_52_light', label: 'Lighting outside hotel is good?', type: 'yes_no' },
          { id: 'q_52_garden', label: 'Hotel garden area is good and clean?', type: 'yes_no' },
          { id: 'q_52_park', label: 'Parking area (Basement and front hotel) well organized?', type: 'yes_no' },
          {
            id: 'q_52_pic',
            label: 'Picture night check section (maximum file size 10 Mb)',
            type: 'photo',
            maxSizeMb: 10,
          },
        ],
      },
    ],
  },
  {
    id: 'sec_room_mod',
    order: 17,
    title: 'Room of MOD',
    subSections: [
      {
        id: 'sub_53',
        no: 53,
        sectionId: 'sec_room_mod',
        title: 'Room of MOD',
        pdfTitle: 'Room of MOD',
        instruction: 'Check condition room of MOD and give review if something wrong or not standardize',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Nomor Pintu / Interior Kamar Tugas MOD',
        defaultTargetDescription:
          'Arahkan kamera belakang ke nomor pintu kamar tempat MOD bertugas/menginap atau interior kamar.',
        questions: [
          { id: 'q_53_room', label: 'Room Number', type: 'text' },
          {
            id: 'q_53_defect',
            label: 'Free from defect (TV Channel, wifi, water preasure, lighting, painting & furniture)?',
            type: 'yes_no',
          },
          {
            id: 'q_53_clean',
            label: 'Cleanliness (linen, towel, toilet bowl, under bed, mini bar, kettle jug)?',
            type: 'yes_no',
          },
          { id: 'q_53_odor', label: 'Room odor (bathroom and bedroom)?', type: 'yes_no' },
          { id: 'q_53_remark', label: 'Additional Remark', type: 'text' },
          { id: 'q_53_pic', label: 'Additional Picture', type: 'photo', maxSizeMb: 10 },
        ],
      },
    ],
  },
  {
    id: 'sec_handover',
    order: 18,
    title: 'Handover to next MOD',
    subSections: [
      {
        id: 'sub_54',
        no: 54,
        sectionId: 'sec_handover',
        title: 'Handover to next MOD (12PM-2AM)',
        pdfTitle: 'Handover to next MOD (12PM-2AM)',
        instruction:
          'Check all data from system or you can ask to night shift before you finishing this MOD report',
        defaultVerificationType: 'photo',
        defaultTargetLabel: 'Layar PMS / Buku Log Shift Malam Front Office',
        defaultTargetDescription:
          'Arahkan kamera belakang ke layar monitor FO / buku handover shift malam.',
        defaultActiveDayOffset: 1,
        questions: [
          { id: 'q_54_occ_last', label: 'Occupancy last night', type: 'text' },
          { id: 'q_54_occ_fc', label: 'Occupancy forecast today', type: 'text' },
          { id: 'q_54_avail', label: 'Room availability today', type: 'text' },
          { id: 'q_54_arr', label: 'Average room rate today', type: 'text' },
          { id: 'q_54_next_mod', label: 'Name of next MOD', type: 'text' },
        ],
      },
    ],
  },
];

export const ALL_MOD_SUBSECTIONS: ModSubSectionTemplate[] =
  MOD_SECTIONS_TEMPLATE.flatMap((s) => s.subSections);

export const MOD_SUBSECTION_MAP = new Map<string, ModSubSectionTemplate>(
  ALL_MOD_SUBSECTIONS.map((sub) => [sub.id, sub])
);

export function findModSubSectionTemplate(
  subSectionId: string
): ModSubSectionTemplate | undefined {
  return MOD_SUBSECTION_MAP.get(subSectionId);
}

export function findModSectionTemplate(
  sectionId: string
): ModSectionTemplate | undefined {
  return MOD_SECTIONS_TEMPLATE.find((sec) => sec.id === sectionId);
}
