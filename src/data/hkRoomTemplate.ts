export interface HkRoomQuestionTemplate {
  id: string;
  label: string;
}

export interface HkRoomSectionTemplate {
  id: string;
  no: number;
  title: string;
  questions: HkRoomQuestionTemplate[];
}

export type HkRoomInspectionStatus = 'pending_approval' | 'approved';

export interface HkRoomItemPhoto {
  photoId: string;
  fileName?: string;
  driveFileId?: string;
  driveUrl?: string;
}

export interface HkRoomItemAnswer {
  questionId: string;
  sectionId: string;
  sectionNoSnapshot: number;
  sectionTitleSnapshot: string;
  questionLabelSnapshot: string;
  status: 'yes' | 'no';
  remark?: string;
  photos?: HkRoomItemPhoto[];
}

export interface HkRoomInspectionSubmission {
  id: string;
  reportDate: string; // YYYY-MM-DD WITA
  roomNumber: string;
  checkedByKey: string;
  checkedByName: string;
  checkedByDepartment: string;
  submittedAt: string; // ISO UTC
  submittedTimeWita: string; // HH:mm WITA
  submittedAtLabelWita: string;
  status: HkRoomInspectionStatus;
  answers: Record<string, HkRoomItemAnswer>;
  orderedItems: HkRoomItemAnswer[];
  yesCount: number;
  noCount: number;
  photoId?: string;
  photoFileName?: string;
  driveFileId?: string;
  driveUrl?: string;
  approvedAt?: string;
  approvedDate?: string;
  approvedTimeWita?: string;
  approvedAtLabelWita?: string;
  approvedByKey?: string;
  approvedByName?: string;
  approvedByDepartment?: string;
  leaderNote?: string;
}

export const DEFAULT_HK_ROOM_SECTIONS: HkRoomSectionTemplate[] = [
  {
    id: 'room-sec-approach',
    no: 1,
    title: 'Inspection Approach',
    questions: [
      { id: 'room-sec-approach-q1', label: 'Follow standard room setup' },
      {
        id: 'room-sec-approach-q2',
        label: 'Inspect systematically: entrance/bedroom/ bathroom',
      },
      {
        id: 'room-sec-approach-q3',
        label: 'Do not rush—final check defines guest perception',
      },
    ],
  },
  {
    id: 'room-sec-cleanliness',
    no: 2,
    title: 'Cleanliness & Condition',
    questions: [
      { id: 'room-sec-cleanliness-q1', label: 'Dust-free surfaces' },
      {
        id: 'room-sec-cleanliness-q2',
        label: 'Floors vacuumed/mopped, no debris',
      },
      { id: 'room-sec-cleanliness-q3', label: 'Windows & mirrors spotless' },
      { id: 'room-sec-cleanliness-q4', label: 'No unpleasant odors' },
    ],
  },
  {
    id: 'room-sec-entrance',
    no: 3,
    title: 'Entrance & First Impression',
    questions: [
      {
        id: 'room-sec-entrance-q1',
        label: 'Door clean, undamaged, smooth operation',
      },
      { id: 'room-sec-entrance-q2', label: 'Light switches are working' },
      { id: 'room-sec-entrance-q3', label: 'The room feels fresh on entry' },
    ],
  },
  {
    id: 'room-sec-ambience',
    no: 4,
    title: 'Ambience & Comfort',
    questions: [
      { id: 'room-sec-ambience-q1', label: 'AC set to 18–20°C' },
      { id: 'room-sec-ambience-q2', label: 'Lighting welcoming' },
      {
        id: 'room-sec-ambience-q3',
        label: 'Curtains/blinds positioned correctly',
      },
      { id: 'room-sec-ambience-q4', label: 'Immediate comfort' },
    ],
  },
  {
    id: 'room-sec-noise',
    no: 5,
    title: 'Noise & Maintenance',
    questions: [
      { id: 'room-sec-noise-q1', label: 'No noise disturbance' },
      { id: 'room-sec-noise-q2', label: 'AC quiet' },
      {
        id: 'room-sec-noise-q3',
        label: 'No flickering lights or loose fixtures',
      },
      { id: 'room-sec-noise-q4', label: 'Report issues immediately' },
    ],
  },
  {
    id: 'room-sec-equipment',
    no: 6,
    title: 'Equipment & Connectivity',
    questions: [
      {
        id: 'room-sec-equipment-q1',
        label: 'Safe, TV, remote, phone working',
      },
      { id: 'room-sec-equipment-q2', label: 'WiFi connected' },
      { id: 'room-sec-equipment-q3', label: 'TV casting/channels working' },
      {
        id: 'room-sec-equipment-q4',
        label: 'Google Nest responsive (if applicable)',
      },
    ],
  },
  {
    id: 'room-sec-bedroom',
    no: 7,
    title: 'Bedroom Setup',
    questions: [
      { id: 'room-sec-bedroom-q1', label: 'Bed neatly made' },
      { id: 'room-sec-bedroom-q2', label: 'Furniture clean' },
      {
        id: 'room-sec-bedroom-q3',
        label: 'Rack, desk, and bench in good condition',
      },
    ],
  },
  {
    id: 'room-sec-bathroom',
    no: 8,
    title: 'Bathroom Inspection',
    questions: [
      { id: 'room-sec-bathroom-q1', label: 'Spotless, no mildew' },
      { id: 'room-sec-bathroom-q2', label: 'Toilet, shower/tub clean' },
      { id: 'room-sec-bathroom-q3', label: 'Towels fresh and arranged' },
    ],
  },
  {
    id: 'room-sec-amenities',
    no: 9,
    title: 'Amenities & Preferences',
    questions: [
      { id: 'room-sec-amenities-q1', label: 'Amenities complete' },
      {
        id: 'room-sec-amenities-q2',
        label: 'Correct hangers, laundry bag, stationery',
      },
      { id: 'room-sec-amenities-q3', label: 'Guest requests fulfilled' },
      { id: 'room-sec-amenities-q4', label: 'Extra items arranged' },
    ],
  },
  {
    id: 'room-sec-safety',
    no: 10,
    title: 'Safety & Presentation',
    questions: [
      { id: 'room-sec-safety-q1', label: 'Neutral scent' },
      {
        id: 'room-sec-safety-q2',
        label: 'Smoke detector & emergency info in place',
      },
      { id: 'room-sec-safety-q3', label: 'No hazards' },
      { id: 'room-sec-safety-q4', label: 'Room neat and uncluttered' },
    ],
  },
  {
    id: 'room-sec-final',
    no: 11,
    title: 'Final Check & Close',
    questions: [
      { id: 'room-sec-final-q1', label: 'Pause for 5 seconds at the entrance' },
      { id: 'room-sec-final-q2', label: 'Adjust from guest view' },
      { id: 'room-sec-final-q3', label: 'Lights off' },
      { id: 'room-sec-final-q4', label: 'Door locked' },
    ],
  },
];

export function cloneDefaultHkRoomSections(): HkRoomSectionTemplate[] {
  return DEFAULT_HK_ROOM_SECTIONS.map((sec, sIdx) => ({
    id: sec.id,
    no: sIdx + 1,
    title: sec.title,
    questions: sec.questions.map((q) => ({ id: q.id, label: q.label })),
  }));
}
