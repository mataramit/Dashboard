import type { SheetsSyncConfig } from './foClient';
import { authFetch } from './authClient';
import type {
  ModPhotoConditionMode,
  ModQuestionTemplate,
  ModQuestionType,
  ModSectionTemplate,
  ModSubSectionTemplate,
  ModVerificationType,
} from '../data/modTemplate';

import type { ModScheduleEntry } from '../utils/modScheduleUtils';

export type { ModScheduleEntry };

export type ModHistoryCategory =
  | 'mod_submit'
  | 'mod_target_update'
  | 'mod_qr_regenerate'
  | 'mod_submission_delete'
  | 'mod_template_update'
  | 'mod_schedule_update'
  | 'sheets_sync';

export interface ModTargetConfig {
  subSectionId: string;
  subNo: number;
  sectionId: string;
  verificationType: ModVerificationType;
  targetLabel: string;
  targetDescription: string;
  expectedCode?: string;
  activeDayOffset?: 0 | 1;
  activeStartTime?: string;
  activeEndTime?: string;
  qrConfigured: boolean;
  qrToken?: string;
  qrVersion: number;
  referenceImageUrl?: string;
  referenceImageFileId?: string;
  referenceImageFileName?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ModAssignableUser {
  userKey: string;
  displayName: string;
  department: string;
}

export interface ModAnswerEntry {
  yesNo?: 'yes' | 'no' | null;
  remark?: string;
  textValue?: string;
  photoUrl?: string;
  photoFileName?: string;
  photoDriveFileId?: string;
}

export interface ModSubSectionSubmission {
  id: string;
  reportDate: string;
  sectionId: string;
  subSectionId: string;
  subNo: number;
  status: 'done';
  staffKey: string;
  staffName: string;
  staffDepartment: string;
  submittedAt: string;
  submittedTimeWita: string;
  verifiedAt: string;
  verificationMethod: ModVerificationType;
  verificationSummary: string;
  answers: Record<string, ModAnswerEntry>;
}

export interface ModHistoryEntry {
  id: string;
  category: ModHistoryCategory;
  action: string;
  summary: string;
  reason?: string;
  actorKey: string;
  actorName: string;
  actorDepartment: string;
  timestamp: string;
  relatedId?: string;
}

export interface ModSnapshot {
  todayDate: string;
  selectedDate: string;
  currentTimeWita: string;
  sections: ModSectionTemplate[];
  targets: Record<string, ModTargetConfig>;
  schedules: ModScheduleEntry[];
  scheduleForSelectedDate: ModScheduleEntry | null;
  assignableUsers?: ModAssignableUser[];
  submissions: ModSubSectionSubmission[];
  reportSubmissions: ModSubSectionSubmission[];
  history: ModHistoryEntry[];
  sheetsSync: SheetsSyncConfig | null;
}

export interface ModVerificationReceipt {
  verified: boolean;
  verificationToken?: string;
  verifiedAt?: string;
  confidence?: number;
  detectedSummary: string;
  reason: string;
  model?: string;
}

async function parseJsonOrThrow<T>(res: Response, fallbackError: string): Promise<T> {
  const data = (await res.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!res.ok) {
    throw new Error(data?.error || `${fallbackError} (HTTP ${res.status})`);
  }
  if (!data) {
    throw new Error(fallbackError);
  }
  return data;
}

export async function fetchModState(date?: string): Promise<ModSnapshot> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : '';
  const res = await authFetch(`/api/mod/state${qs}`);
  return parseJsonOrThrow<ModSnapshot>(res, 'Gagal memuat data MOD.');
}

export async function verifyModQr(
  subSectionId: string,
  qrCode: string,
  reportDate?: string
): Promise<ModVerificationReceipt> {
  const res = await authFetch('/api/mod/verify-qr', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subSectionId, qrCode, reportDate }),
  });
  return parseJsonOrThrow<ModVerificationReceipt>(
    res,
    'Gagal memverifikasi QR Code area MOD.'
  );
}

export async function verifyModCapture(
  subSectionId: string,
  imageBase64: string,
  mimeType = 'image/jpeg',
  reportDate?: string
): Promise<ModVerificationReceipt> {
  const res = await authFetch('/api/mod/verify-capture', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subSectionId, imageBase64, mimeType, reportDate }),
  });
  return parseJsonOrThrow<ModVerificationReceipt>(
    res,
    'Gagal memverifikasi objek kamera belakang MOD.'
  );
}

export async function submitModSubSection(
  subSectionId: string,
  payload: {
    reportDate: string;
    verificationToken: string;
    answers: Record<string, ModAnswerEntry>;
  }
): Promise<{ ok: boolean; submission: ModSubSectionSubmission; state: ModSnapshot }> {
  const res = await authFetch(
    `/api/mod/subsections/${encodeURIComponent(subSectionId)}/submit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return parseJsonOrThrow<{
    ok: boolean;
    submission: ModSubSectionSubmission;
    state: ModSnapshot;
  }>(res, 'Gagal menyimpan data inspeksi MOD.');
}

export async function deleteModSubmission(
  submissionId: string,
  reason: string,
  date?: string
): Promise<{ ok: boolean; state: ModSnapshot }> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : '';
  const res = await authFetch(
    `/api/mod/submissions/${encodeURIComponent(submissionId)}${qs}`,
    {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    }
  );
  return parseJsonOrThrow<{ ok: boolean; state: ModSnapshot }>(
    res,
    'Gagal menghapus data sub-section MOD.'
  );
}

export async function createModSection(title: string): Promise<{
  ok: boolean;
  section: ModSectionTemplate;
  state: ModSnapshot;
}> {
  const res = await authFetch('/api/mod/settings/sections', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  return parseJsonOrThrow(res, 'Gagal menambahkan Section MOD.');
}

export async function updateModSection(
  sectionId: string,
  patch: { title?: string; direction?: 'up' | 'down' }
): Promise<{
  ok: boolean;
  section: ModSectionTemplate;
  state: ModSnapshot;
}> {
  const res = await authFetch(
    `/api/mod/settings/sections/${encodeURIComponent(sectionId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  return parseJsonOrThrow(res, 'Gagal memperbarui Section MOD.');
}

export async function deleteModSection(
  sectionId: string,
  reason: string
): Promise<{ ok: boolean; state: ModSnapshot }> {
  const res = await authFetch(
    `/api/mod/settings/sections/${encodeURIComponent(sectionId)}`,
    {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    }
  );
  return parseJsonOrThrow(res, 'Gagal menghapus Section MOD.');
}

export async function createModSubSection(
  sectionId: string,
  payload: {
    no?: number;
    title: string;
    pdfTitle?: string;
    instruction?: string;
    verificationType?: ModVerificationType;
    targetLabel?: string;
    targetDescription?: string;
    expectedCode?: string;
    initialQuestionLabel?: string;
    initialQuestionType?: ModQuestionType;
    initialQuestionRequired?: boolean;
  }
): Promise<{
  ok: boolean;
  subSection: ModSubSectionTemplate;
  state: ModSnapshot;
}> {
  const res = await authFetch(
    `/api/mod/settings/sections/${encodeURIComponent(sectionId)}/subsections`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return parseJsonOrThrow(res, 'Gagal menambahkan Sub-Section MOD.');
}

export async function updateModSubSection(
  subSectionId: string,
  patch: {
    sectionId?: string;
    no?: number;
    title?: string;
    pdfTitle?: string;
    instruction?: string;
  }
): Promise<{
  ok: boolean;
  subSection: ModSubSectionTemplate;
  state: ModSnapshot;
}> {
  const res = await authFetch(
    `/api/mod/settings/subsections/${encodeURIComponent(subSectionId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  return parseJsonOrThrow(res, 'Gagal memperbarui Sub-Section MOD.');
}

export async function deleteModSubSection(
  subSectionId: string,
  reason: string
): Promise<{ ok: boolean; state: ModSnapshot }> {
  const res = await authFetch(
    `/api/mod/settings/subsections/${encodeURIComponent(subSectionId)}`,
    {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    }
  );
  return parseJsonOrThrow(res, 'Gagal menghapus Sub-Section MOD.');
}

export async function createModQuestion(
  subSectionId: string,
  payload: {
    label: string;
    type: ModQuestionType;
    maxSizeMb?: number;
    required?: boolean;
    photoConditionMode?: ModPhotoConditionMode;
    photoDependsOnQuestionId?: string;
  }
): Promise<{
  ok: boolean;
  question: ModQuestionTemplate;
  state: ModSnapshot;
}> {
  const res = await authFetch(
    `/api/mod/settings/subsections/${encodeURIComponent(subSectionId)}/questions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return parseJsonOrThrow(res, 'Gagal menambahkan pertanyaan MOD.');
}

export async function updateModQuestion(
  subSectionId: string,
  questionId: string,
  patch: {
    label?: string;
    type?: ModQuestionType;
    maxSizeMb?: number;
    required?: boolean;
    photoConditionMode?: ModPhotoConditionMode;
    photoDependsOnQuestionId?: string;
  }
): Promise<{
  ok: boolean;
  question: ModQuestionTemplate;
  state: ModSnapshot;
}> {
  const res = await authFetch(
    `/api/mod/settings/subsections/${encodeURIComponent(subSectionId)}/questions/${encodeURIComponent(questionId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  return parseJsonOrThrow(res, 'Gagal memperbarui pertanyaan MOD.');
}

export async function moveModQuestion(
  subSectionId: string,
  questionId: string,
  direction: 'up' | 'down'
): Promise<{
  ok: boolean;
  questions: ModQuestionTemplate[];
  state: ModSnapshot;
}> {
  const res = await authFetch(
    `/api/mod/settings/subsections/${encodeURIComponent(subSectionId)}/questions/${encodeURIComponent(questionId)}/move`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ direction }),
    }
  );
  return parseJsonOrThrow(res, 'Gagal memindahkan urutan pertanyaan MOD.');
}

export async function deleteModQuestion(
  subSectionId: string,
  questionId: string,
  reason?: string
): Promise<{ ok: boolean; state: ModSnapshot }> {
  const res = await authFetch(
    `/api/mod/settings/subsections/${encodeURIComponent(subSectionId)}/questions/${encodeURIComponent(questionId)}`,
    {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    }
  );
  return parseJsonOrThrow(res, 'Gagal menghapus pertanyaan MOD.');
}

export async function updateModTargetConfig(
  subSectionId: string,
  patch: {
    verificationType?: ModVerificationType;
    targetLabel?: string;
    targetDescription?: string;
    expectedCode?: string;
    activeDayOffset?: 0 | 1;
    activeStartTime?: string;
    activeEndTime?: string;
    referenceImageUrl?: string;
    referenceImageFileId?: string;
    referenceImageFileName?: string;
    clearReferenceImage?: boolean;
  }
): Promise<{ ok: boolean; target: ModTargetConfig; state: ModSnapshot }> {
  const res = await authFetch(
    `/api/mod/settings/targets/${encodeURIComponent(subSectionId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  return parseJsonOrThrow<{
    ok: boolean;
    target: ModTargetConfig;
    state: ModSnapshot;
  }>(res, 'Gagal memperbarui target verifikasi MOD.');
}

export async function saveModSchedule(payload: {
  date: string;
  assignedUserKey: string;
  assignedUserName?: string;
  assignedDepartment?: string;
}): Promise<{ ok: boolean; schedule: ModScheduleEntry; state: ModSnapshot }> {
  const res = await authFetch('/api/mod/settings/schedule', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{
    ok: boolean;
    schedule: ModScheduleEntry;
    state: ModSnapshot;
  }>(res, 'Gagal menyimpan jadwal MOD.');
}

export async function deleteModSchedule(
  date: string,
  selectedDate?: string
): Promise<{ ok: boolean; state: ModSnapshot }> {
  const qs = selectedDate ? `?date=${encodeURIComponent(selectedDate)}` : '';
  const res = await authFetch(
    `/api/mod/settings/schedule/${encodeURIComponent(date)}${qs}`,
    { method: 'DELETE' }
  );
  return parseJsonOrThrow<{ ok: boolean; state: ModSnapshot }>(
    res,
    'Gagal menghapus jadwal MOD.'
  );
}

export async function regenerateModTargetQr(
  subSectionId: string
): Promise<{ ok: boolean; target: ModTargetConfig; state: ModSnapshot }> {
  const res = await authFetch(
    `/api/mod/settings/targets/${encodeURIComponent(subSectionId)}/qr`,
    { method: 'POST' }
  );
  return parseJsonOrThrow<{
    ok: boolean;
    target: ModTargetConfig;
    state: ModSnapshot;
  }>(res, 'Gagal memperbarui QR Code acak MOD.');
}

export async function saveModSheetsConfig(payload: {
  enabled: boolean;
  scriptUrl: string;
  scriptSecret?: string;
  clearSecret?: boolean;
}): Promise<{ ok: boolean; sheetsSync: SheetsSyncConfig; state: ModSnapshot }> {
  const res = await authFetch('/api/mod/settings/sheets/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{
    ok: boolean;
    sheetsSync: SheetsSyncConfig;
    state: ModSnapshot;
  }>(res, 'Gagal menyimpan konfigurasi Spreadsheet MOD.');
}

export async function testModSheetsConnection(payload?: {
  scriptUrl?: string;
  scriptSecret?: string;
}): Promise<{
  ok: boolean;
  message: string;
  spreadsheetName?: string;
  state: ModSnapshot;
}> {
  const res = await authFetch('/api/mod/settings/sheets/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
  return parseJsonOrThrow<{
    ok: boolean;
    message: string;
    spreadsheetName?: string;
    state: ModSnapshot;
  }>(res, 'Gagal menguji koneksi Spreadsheet MOD.');
}

export async function syncModSheetsNow(): Promise<{
  ok: boolean;
  message: string;
  spreadsheetName?: string;
  state: ModSnapshot;
}> {
  const res = await authFetch('/api/mod/settings/sheets/sync', {
    method: 'POST',
  });
  return parseJsonOrThrow<{
    ok: boolean;
    message: string;
    spreadsheetName?: string;
    state: ModSnapshot;
  }>(res, 'Gagal sinkronisasi ke Spreadsheet MOD.');
}

export async function pullModSheets(): Promise<{
  ok: boolean;
  message: string;
  spreadsheetName?: string;
  state: ModSnapshot;
}> {
  const res = await authFetch('/api/mod/settings/sheets/pull', {
    method: 'POST',
  });
  return parseJsonOrThrow<{
    ok: boolean;
    message: string;
    spreadsheetName?: string;
    state: ModSnapshot;
  }>(res, 'Gagal memulihkan data dari Spreadsheet MOD.');
}
