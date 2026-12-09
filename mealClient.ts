import { authFetch } from './authClient';
import type { SheetsSyncConfig, SheetsSyncUpdateInput } from './foClient';

export type { SheetsSyncConfig, SheetsSyncUpdateInput } from './foClient';

export type MealFeedbackQuestionType = 'rating' | 'yes_no' | 'text';

export type MealHistoryCategory =
  | 'meal_scan'
  | 'attendance_edit'
  | 'attendance_delete'
  | 'qr_regenerate'
  | 'section_update'
  | 'feedback_question_update'
  | 'feedback_deploy'
  | 'feedback_submit'
  | 'sheets_sync';

export type MealDecisionCode = 'no_data' | 'retain' | 'improve' | 'replace';

export interface MealSection {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
  sortOrder: number;
}

export interface MealQrConfig {
  token: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
}

export interface MealAttendanceRecord {
  id: string;
  staffKey: string;
  staffName: string;
  department: string;
  sectionId: string;
  sectionName: string;
  mealDate: string;
  mealTime: string;
  scannedAt: string;
  qrVersion: number;
  editedAt?: string;
  editedBy?: string;
  editReason?: string;
}

export interface MealFeedbackQuestion {
  id: string;
  prompt: string;
  type: MealFeedbackQuestionType;
  required: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MealFeedbackCampaign {
  id: string;
  title: string;
  isActive: boolean;
  deployedAt: string;
  deployedBy: string;
  closedAt?: string;
  closedBy?: string;
  questions: MealFeedbackQuestion[];
}

export interface MealFeedbackAnswer {
  questionId: string;
  questionPrompt: string;
  type: MealFeedbackQuestionType;
  ratingValue?: number;
  yesNoValue?: 'ya' | 'tidak';
  textValue?: string;
}

export interface MealFeedbackSubmission {
  id: string;
  campaignId: string;
  userKey: string;
  userName: string;
  department: string;
  submittedAt: string;
  answers: MealFeedbackAnswer[];
}

export interface MealHistoryEntry {
  id: string;
  category: MealHistoryCategory;
  action: string;
  summary: string;
  reason?: string;
  actorKey: string;
  actorName: string;
  actorDepartment: string;
  timestamp: string;
  relatedId?: string;
}

export interface MealFeedbackQuestionStat {
  questionId: string;
  prompt: string;
  type: MealFeedbackQuestionType;
  responseCount: number;
  averageRating: number | null;
  scorePoints: number | null;
  ratingCounts: Record<1 | 2 | 3 | 4 | 5, number>;
  yesCount: number;
  noCount: number;
  textResponses: Array<{
    userName: string;
    department: string;
    submittedAt: string;
    text: string;
  }>;
}

export interface MealFeedbackAnalytics {
  campaignId: string;
  campaignTitle: string;
  totalResponses: number;
  totalRatingsCount: number;
  overallAvgRating: number;
  overallScorePoints: number;
  ratingDistribution: Record<1 | 2 | 3 | 4 | 5, number>;
  decision: {
    code: MealDecisionCode;
    label: string;
    recommendation: string;
  };
  questionStats: MealFeedbackQuestionStat[];
}

export interface MealRoleSnapshot {
  todayDate: string;
  currentTimeWita: string;
  activeSectionId: string | null;
  sections: MealSection[];
  qrConfig: MealQrConfig | null;
  todayAttendances: MealAttendanceRecord[];
  attendances: MealAttendanceRecord[];
  myAttendances: MealAttendanceRecord[];
  feedbackQuestions: MealFeedbackQuestion[];
  activeCampaign: MealFeedbackCampaign | null;
  hasSubmittedActiveCampaign: boolean;
  campaigns: MealFeedbackCampaign[];
  submissions: MealFeedbackSubmission[];
  analytics: MealFeedbackAnalytics | null;
  allCampaignAnalytics: MealFeedbackAnalytics[];
  history: MealHistoryEntry[];
  sheetsSync: SheetsSyncConfig | null;
}

export class MealScanError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

export async function fetchMealState(): Promise<MealRoleSnapshot> {
  const res = await authFetch('/api/meal/state', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memuat data menu Meal.');
  }
  return data as MealRoleSnapshot;
}

export async function submitMealQrScan(payload: {
  qrCode: string;
  sectionId?: string;
}): Promise<{ attendance: MealAttendanceRecord; state: MealRoleSnapshot }> {
  const res = await authFetch('/api/meal/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new MealScanError(
      data.error || 'Gagal mencatat absensi makan.',
      typeof data.code === 'string' ? data.code : undefined
    );
  }
  return {
    attendance: data.attendance as MealAttendanceRecord,
    state: data.state as MealRoleSnapshot,
  };
}

export async function submitMealFeedback(payload: {
  campaignId?: string;
  answers: Array<{
    questionId: string;
    ratingValue?: number;
    yesNoValue?: 'ya' | 'tidak';
    textValue?: string;
  }>;
}): Promise<MealRoleSnapshot> {
  const res = await authFetch('/api/meal/feedback/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal mengirim feedback kantin.');
  }
  return data.state as MealRoleSnapshot;
}

export async function regenerateMealQr(): Promise<MealRoleSnapshot> {
  const res = await authFetch('/api/meal/hr/qr/regenerate', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memperbarui QR Code.');
  }
  return data.state as MealRoleSnapshot;
}

export async function saveMealSections(
  sections: Array<{
    id?: string;
    name: string;
    startTime: string;
    endTime: string;
    isActive?: boolean;
  }>
): Promise<MealRoleSnapshot> {
  const res = await authFetch('/api/meal/hr/sections', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sections }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyimpan pengaturan section makan.');
  }
  return data.state as MealRoleSnapshot;
}

export async function updateMealAttendance(
  id: string,
  patch: {
    sectionId?: string;
    mealDate?: string;
    mealTime?: string;
    staffName?: string;
    department?: string;
    reason: string;
  }
): Promise<MealRoleSnapshot> {
  const res = await authFetch(`/api/meal/hr/attendance/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal mengubah data absensi makan.');
  }
  return data.state as MealRoleSnapshot;
}

export async function deleteMealAttendance(
  id: string,
  reason: string
): Promise<MealRoleSnapshot> {
  const res = await authFetch(`/api/meal/hr/attendance/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menghapus data absensi makan.');
  }
  return data.state as MealRoleSnapshot;
}

export async function createMealFeedbackQuestion(payload: {
  prompt: string;
  type: MealFeedbackQuestionType;
  required?: boolean;
}): Promise<MealRoleSnapshot> {
  const res = await authFetch('/api/meal/hr/feedback/questions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menambahkan pertanyaan feedback.');
  }
  return data.state as MealRoleSnapshot;
}

export async function updateMealFeedbackQuestion(
  id: string,
  patch: {
    prompt?: string;
    type?: MealFeedbackQuestionType;
    required?: boolean;
  }
): Promise<MealRoleSnapshot> {
  const res = await authFetch(
    `/api/meal/hr/feedback/questions/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memperbarui pertanyaan feedback.');
  }
  return data.state as MealRoleSnapshot;
}

export async function deleteMealFeedbackQuestion(
  id: string
): Promise<MealRoleSnapshot> {
  const res = await authFetch(
    `/api/meal/hr/feedback/questions/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menghapus pertanyaan feedback.');
  }
  return data.state as MealRoleSnapshot;
}

export async function deployMealFeedbackCampaign(
  title?: string
): Promise<MealRoleSnapshot> {
  const res = await authFetch('/api/meal/hr/feedback/deploy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal men-deploy survei feedback kantin.');
  }
  return data.state as MealRoleSnapshot;
}

export async function closeMealFeedbackCampaign(
  id: string
): Promise<MealRoleSnapshot> {
  const res = await authFetch(
    `/api/meal/hr/feedback/campaigns/${encodeURIComponent(id)}/close`,
    {
      method: 'POST',
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menutup survei feedback.');
  }
  return data.state as MealRoleSnapshot;
}

export interface MealSheetsActionResult {
  ok: boolean;
  message?: string;
  spreadsheetName?: string;
  syncedCounts?: Record<string, number>;
  restoredCounts?: Record<string, number>;
  state?: MealRoleSnapshot;
}

export async function saveMealSheetsConfig(
  payload: SheetsSyncUpdateInput
): Promise<MealRoleSnapshot> {
  const res = await authFetch('/api/meal/hr/sheets/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyimpan konfigurasi Spreadsheet Meal.');
  }
  return data.state as MealRoleSnapshot;
}

export async function testMealSheetsConnection(): Promise<MealSheetsActionResult> {
  const res = await authFetch('/api/meal/hr/sheets/test', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menguji koneksi Spreadsheet Meal.');
  }
  return data as MealSheetsActionResult;
}

export async function syncMealSheetsNow(): Promise<MealSheetsActionResult> {
  const res = await authFetch('/api/meal/hr/sheets/sync', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal menyinkronkan data Meal ke Spreadsheet.');
  }
  return data as MealSheetsActionResult;
}

export async function pullMealSheets(): Promise<MealSheetsActionResult> {
  const res = await authFetch('/api/meal/hr/sheets/pull', {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gagal memulihkan data Meal dari Spreadsheet.');
  }
  return data as MealSheetsActionResult;
}
