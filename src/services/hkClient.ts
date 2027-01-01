import type {
  HkPaAreaTemplate,
  HkPaPhotoMode,
  HkPaQuestionTemplate,
  HkPaQuestionType,
  HkShiftKey,
} from '../data/hkPaTemplate';
import type {
  HkRoomInspectionSubmission,
  HkRoomQuestionTemplate,
  HkRoomSectionTemplate,
} from '../data/hkRoomTemplate';
import { authFetch } from './authClient';
import type { SheetsSyncConfig } from './foClient';

export type HkShiftStatus =
  | 'not_started'
  | 'in_progress'
  | 'pending_approval'
  | 'approved';

export type HkHistoryCategory =
  | 'pa_submit'
  | 'pa_approve'
  | 'pa_reopen'
  | 'pa_delete'
  | 'pa_settings'
  | 'room_submit'
  | 'room_approve'
  | 'room_reopen'
  | 'room_delete'
  | 'room_settings'
  | 'sheets_sync';

export interface HkPaAnswerEntry {
  questionId: string;
  questionLabelSnapshot?: string;
  questionTypeSnapshot?: HkPaQuestionType;
  yesNo?: 'yes' | 'no' | null;
  textValue?: string;
  remark?: string;
  photoId: string;
  photoFileName?: string;
  driveFileId?: string;
  driveUrl?: string;
}

export interface HkPaAreaSubmission {
  id: string;
  reportDate: string;
  shift: HkShiftKey;
  areaId: string;
  areaNoSnapshot: number;
  areaTitleSnapshot: string;
  staffKey: string;
  staffName: string;
  staffDepartment: string;
  submittedAt: string;
  submittedTimeWita: string;
  submittedAtLabelWita: string;
  answers: Record<string, HkPaAnswerEntry>;
}

export interface HkPaShiftApproval {
  id: string;
  reportDate: string;
  shift: HkShiftKey;
  status: 'approved';
  submittedAreaCount: number;
  totalAreaCount: number;
  approvedByKey: string;
  approvedByName: string;
  approvedByDepartment: string;
  approvedAt: string;
  approvedTimeWita: string;
  approvedAtLabelWita: string;
  leaderNote?: string;
}

export interface HkShiftContributorSummary {
  staffKey: string;
  staffName: string;
  staffDepartment: string;
  areaCount: number;
  firstSubmittedTimeWita: string;
  lastSubmittedTimeWita: string;
  lastSubmittedAt: string;
}

export interface HkShiftTimeRange {
  start: string;
  end: string;
}

export type HkShiftSchedule = Record<HkShiftKey, HkShiftTimeRange>;

export interface HkShiftSummary {
  reportDate: string;
  shift: HkShiftKey;
  shiftLabel: string;
  shiftShortLabel: string;
  status: HkShiftStatus;
  submittedCount: number;
  totalAreas: number;
  yesCount: number;
  noCount: number;
  approval: HkPaShiftApproval | null;
  contributors: HkShiftContributorSummary[];
  lastSubmittedAt?: string;
  lastSubmittedTimeWita?: string;
  lastSubmittedBy?: string;
  startTimeWita?: string;
  endTimeWita?: string;
  windowLabel?: string;
  cutoffTimeWita?: string;
  cutoffIso?: string;
  isLockedByCutoff?: boolean;
}

export interface HkHistoryEntry {
  id: string;
  category: HkHistoryCategory;
  action: string;
  summary: string;
  reason?: string;
  actorKey: string;
  actorName: string;
  actorDepartment: string;
  timestamp: string;
  relatedId?: string;
}

export interface HkSnapshot {
  todayDate: string;
  selectedDate: string;
  defaultWorkDate?: string;
  defaultShift?: HkShiftKey;
  overnightPendingShift?: HkShiftSummary | null;
  shiftSchedule?: HkShiftSchedule;
  currentTimeWita: string;
  areas: HkPaAreaTemplate[];
  submissions: HkPaAreaSubmission[];
  approvals: HkPaShiftApproval[];
  shiftSummaries: Record<HkShiftKey, HkShiftSummary>;
  recentPendingShifts: HkShiftSummary[];
  reportSubmissions: HkPaAreaSubmission[];
  reportApprovals: HkPaShiftApproval[];
  paDatesWithData?: Record<string, number>;
  roomSections: HkRoomSectionTemplate[];
  roomInspections: HkRoomInspectionSubmission[];
  pendingRoomApprovalsCount: number;
  history: HkHistoryEntry[];
  sheetsSync: SheetsSyncConfig | null;
}

export interface HkAnswerDraft {
  yesNo: 'yes' | 'no' | null;
  textValue?: string;
  remark: string;
  photoDataUrl?: string;
  photoId?: string;
  photoFileName?: string;
}

const hkPhotoObjectUrlCache = new Map<string, string>();
const hkPhotoPendingMap = new Map<string, Promise<string>>();
const hkPhotoDataUrlCache = new Map<string, string>();

async function parseJsonOrThrow<T>(
  res: Response,
  fallbackError: string
): Promise<T> {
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

export async function compressHkPhotoToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error('File gambar tidak dapat dibaca atau rusak.'));
      el.src = objectUrl;
    });

    const maxDim = 960;
    const scale = Math.min(
      1,
      maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
    );
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    let quality = 0.78;
    let out = canvas.toDataURL('image/jpeg', quality);
    while (out.length > 160_000 && quality > 0.36) {
      quality -= 0.1;
      out = canvas.toDataURL('image/jpeg', quality);
    }
    return out;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function loadHkPhotoObjectUrl(photoId: string): Promise<string> {
  const cleanId = photoId.trim();
  const cached = hkPhotoDataUrlCache.get(cleanId) || hkPhotoObjectUrlCache.get(cleanId);
  if (cached) return cached;

  const existing = hkPhotoPendingMap.get(cleanId);
  if (existing) return existing;

  const promise = fetchHkPhotoDataUrl(cleanId).finally(() => {
    hkPhotoPendingMap.delete(cleanId);
  });

  hkPhotoPendingMap.set(cleanId, promise);
  return promise;
}

export async function fetchHkPhotoDataUrl(photoId: string): Promise<string> {
  const cleanId = photoId.trim();
  const cached = hkPhotoDataUrlCache.get(cleanId);
  if (cached) return cached;

  const res = await authFetch(
    `/api/hk/photos/${encodeURIComponent(cleanId)}`,
    { cache: 'no-store' }
  );
  if (!res.ok) {
    throw new Error('Gagal memuat foto bukti PA.');
  }
  const blob = await res.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Gagal membaca foto bukti.'));
    reader.readAsDataURL(blob);
  });
  if (dataUrl && dataUrl.startsWith('data:image/')) {
    hkPhotoDataUrlCache.set(cleanId, dataUrl);
  }
  return dataUrl;
}

export async function fetchHkState(
  date?: string,
  range?: { startDate?: string; endDate?: string }
): Promise<HkSnapshot> {
  const params = new URLSearchParams();
  if (date) params.set('date', date);
  if (range?.startDate) params.set('startDate', range.startDate);
  if (range?.endDate) params.set('endDate', range.endDate);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await authFetch(`/api/hk/state${qs}`, { cache: 'no-store' });
  return parseJsonOrThrow<HkSnapshot>(
    res,
    'Gagal memuat data HK Public Area.'
  );
}

export async function submitHkPaArea(
  areaId: string,
  payload: {
    reportDate: string;
    shift: HkShiftKey;
    answers: Record<
      string,
      {
        yesNo?: 'yes' | 'no' | null;
        textValue?: string;
        remark?: string;
        photoDataUrl?: string;
        photoId?: string;
        photoFileName?: string;
      }
    >;
  }
): Promise<{
  ok: boolean;
  submission: HkPaAreaSubmission;
  shiftSummary: HkShiftSummary;
  state: HkSnapshot;
}> {
  const res = await authFetch(
    `/api/hk/pa/areas/${encodeURIComponent(areaId)}/submit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return parseJsonOrThrow(res, 'Gagal menyimpan area HK PA.');
}

export async function deleteHkPaSubmission(
  submissionId: string,
  opts?: { date?: string; reason?: string }
): Promise<{ ok: boolean; state: HkSnapshot }> {
  const qs = opts?.date ? `?date=${encodeURIComponent(opts.date)}` : '';
  const res = await authFetch(
    `/api/hk/pa/submissions/${encodeURIComponent(submissionId)}${qs}`,
    {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: opts?.reason }),
    }
  );
  return parseJsonOrThrow(res, 'Gagal menghapus submission PA.');
}

export async function approveHkPaShift(payload: {
  reportDate: string;
  targetDate?: string;
  shift: HkShiftKey;
  leaderNote?: string;
}): Promise<{
  ok: boolean;
  approval: HkPaShiftApproval;
  shiftSummary: HkShiftSummary;
  movedCount?: number;
  skippedCount?: number;
  state: HkSnapshot;
}> {
  const res = await authFetch('/api/hk/pa/approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal melakukan approval shift PA.');
}

export async function moveHkPaShiftDate(payload: {
  sourceDate: string;
  targetDate: string;
  shift: HkShiftKey;
  targetShift?: HkShiftKey;
  submissionIds?: string[];
  reason?: string;
  focusDate?: string;
}): Promise<{
  ok: boolean;
  movedCount: number;
  skippedCount: number;
  movedApproval: boolean;
  sourceSummary: HkShiftSummary;
  targetSummary: HkShiftSummary;
  state: HkSnapshot;
}> {
  const res = await authFetch('/api/hk/pa/move-date', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal memindahkan tanggal section PA.');
}

export async function reopenHkPaShift(payload: {
  reportDate: string;
  shift: HkShiftKey;
  reason?: string;
}): Promise<{
  ok: boolean;
  shiftSummary: HkShiftSummary;
  state: HkSnapshot;
}> {
  const res = await authFetch('/api/hk/pa/reopen', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal membuka kembali status shift PA.');
}

export async function createHkPaArea(payload: {
  title: string;
  initialQuestionLabel?: string;
  photoRequired?: boolean;
}): Promise<{ ok: boolean; area: HkPaAreaTemplate; state: HkSnapshot }> {
  const res = await authFetch('/api/hk/settings/areas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal menambah area PA.');
}

export async function updateHkPaArea(
  areaId: string,
  patch: { title?: string; direction?: 'up' | 'down' }
): Promise<{ ok: boolean; area: HkPaAreaTemplate; state: HkSnapshot }> {
  const res = await authFetch(
    `/api/hk/settings/areas/${encodeURIComponent(areaId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  return parseJsonOrThrow(res, 'Gagal memperbarui area PA.');
}

export async function deleteHkPaArea(
  areaId: string
): Promise<{ ok: boolean; state: HkSnapshot }> {
  const res = await authFetch(
    `/api/hk/settings/areas/${encodeURIComponent(areaId)}`,
    { method: 'DELETE' }
  );
  return parseJsonOrThrow(res, 'Gagal menghapus area PA.');
}

export async function updateHkShiftSchedule(
  schedule: Partial<HkShiftSchedule>
): Promise<{
  ok: boolean;
  shiftSchedule: HkShiftSchedule;
  state: HkSnapshot;
}> {
  const res = await authFetch('/api/hk/settings/shifts', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(schedule),
  });
  return parseJsonOrThrow(res, 'Gagal menyimpan jam shift HK PA.');
}

export async function createHkPaQuestion(
  areaId: string,
  payload: {
    label: string;
    type?: HkPaQuestionType;
    required?: boolean;
    photoRequired?: boolean;
    photoMode?: HkPaPhotoMode;
    shifts?: HkShiftKey[];
  }
): Promise<{
  ok: boolean;
  question: HkPaQuestionTemplate;
  state: HkSnapshot;
}> {
  const res = await authFetch(
    `/api/hk/settings/areas/${encodeURIComponent(areaId)}/questions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return parseJsonOrThrow(res, 'Gagal menambah pertanyaan PA.');
}

export async function updateHkPaQuestion(
  areaId: string,
  questionId: string,
  patch: {
    label?: string;
    type?: HkPaQuestionType;
    required?: boolean;
    photoRequired?: boolean;
    photoMode?: HkPaPhotoMode;
    shifts?: HkShiftKey[];
  }
): Promise<{
  ok: boolean;
  question: HkPaQuestionTemplate;
  state: HkSnapshot;
}> {
  const res = await authFetch(
    `/api/hk/settings/areas/${encodeURIComponent(areaId)}/questions/${encodeURIComponent(questionId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  return parseJsonOrThrow(res, 'Gagal memperbarui pertanyaan PA.');
}

export async function moveHkPaQuestion(
  areaId: string,
  questionId: string,
  direction: 'up' | 'down'
): Promise<{
  ok: boolean;
  questions: HkPaQuestionTemplate[];
  state: HkSnapshot;
}> {
  const res = await authFetch(
    `/api/hk/settings/areas/${encodeURIComponent(areaId)}/questions/${encodeURIComponent(questionId)}/move`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ direction }),
    }
  );
  return parseJsonOrThrow(res, 'Gagal memindahkan urutan pertanyaan PA.');
}

export async function deleteHkPaQuestion(
  areaId: string,
  questionId: string
): Promise<{ ok: boolean; state: HkSnapshot }> {
  const res = await authFetch(
    `/api/hk/settings/areas/${encodeURIComponent(areaId)}/questions/${encodeURIComponent(questionId)}`,
    { method: 'DELETE' }
  );
  return parseJsonOrThrow(res, 'Gagal menghapus pertanyaan PA.');
}

export async function updateHkSheetsConfig(payload: {
  enabled?: boolean;
  scriptUrl?: string;
  scriptSecret?: string;
  clearSecret?: boolean;
}): Promise<{ ok: boolean; sheetsSync: SheetsSyncConfig; state: HkSnapshot }> {
  const res = await authFetch('/api/hk/settings/sheets/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal menyimpan konfigurasi Spreadsheet HK.');
}

export async function testHkSheetsConnection(override?: {
  scriptUrl?: string;
  scriptSecret?: string;
}): Promise<{
  ok: boolean;
  message: string;
  spreadsheetName?: string;
  state: HkSnapshot;
}> {
  const res = await authFetch('/api/hk/settings/sheets/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(override ?? {}),
  });
  return parseJsonOrThrow(res, 'Gagal menguji koneksi Spreadsheet HK.');
}

export async function syncHkSheetsNow(): Promise<{
  ok: boolean;
  message: string;
  spreadsheetName?: string;
  state: HkSnapshot;
}> {
  const res = await authFetch('/api/hk/settings/sheets/sync', {
    method: 'POST',
  });
  return parseJsonOrThrow(res, 'Gagal menyinkronkan data ke Spreadsheet HK.');
}

export async function pullHkFromSheets(): Promise<{
  ok: boolean;
  message: string;
  spreadsheetName?: string;
  state: HkSnapshot;
}> {
  const res = await authFetch('/api/hk/settings/sheets/pull', {
    method: 'POST',
  });
  return parseJsonOrThrow(res, 'Gagal memulihkan data dari Spreadsheet HK.');
}

// ============================================================================
// Room Inspection Client APIs
// ============================================================================

export async function submitHkRoomInspection(payload: {
  roomNumber: string;
  answers: Record<
    string,
    {
      status: 'yes' | 'no';
      remark?: string;
      photos?: Array<{ dataUrl: string; fileName?: string }>;
    }
  >;
  photoDataUrl?: string;
  photoFileName?: string;
}): Promise<{
  ok: boolean;
  inspection: HkRoomInspectionSubmission;
  createdWorkOrdersCount?: number;
  state: HkSnapshot;
}> {
  const res = await authFetch('/api/hk/room/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal menyimpan Room Inspection.');
}

export async function approveHkRoomInspection(
  id: string,
  leaderNote?: string
): Promise<{
  ok: boolean;
  inspection: HkRoomInspectionSubmission;
  state: HkSnapshot;
}> {
  const res = await authFetch(
    `/api/hk/room/${encodeURIComponent(id)}/approve`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leaderNote }),
    }
  );
  return parseJsonOrThrow(res, 'Gagal menyetujui Room Inspection.');
}

export async function reopenHkRoomInspection(
  id: string,
  reason?: string
): Promise<{
  ok: boolean;
  inspection: HkRoomInspectionSubmission;
  state: HkSnapshot;
}> {
  const res = await authFetch(
    `/api/hk/room/${encodeURIComponent(id)}/reopen`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    }
  );
  return parseJsonOrThrow(res, 'Gagal membuka kembali Room Inspection.');
}

export async function deleteHkRoomInspection(
  id: string,
  reason?: string
): Promise<{ ok: boolean; state: HkSnapshot }> {
  const res = await authFetch(`/api/hk/room/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  });
  return parseJsonOrThrow(res, 'Gagal menghapus Room Inspection.');
}

export async function createHkRoomSection(payload: {
  title: string;
  initialQuestionLabel?: string;
}): Promise<{
  ok: boolean;
  section: HkRoomSectionTemplate;
  state: HkSnapshot;
}> {
  const res = await authFetch('/api/hk/settings/room/sections', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, 'Gagal menambah kategori Room Inspection.');
}

export async function updateHkRoomSection(
  sectionId: string,
  patch: { title?: string; direction?: 'up' | 'down' }
): Promise<{
  ok: boolean;
  section: HkRoomSectionTemplate;
  state: HkSnapshot;
}> {
  const res = await authFetch(
    `/api/hk/settings/room/sections/${encodeURIComponent(sectionId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  return parseJsonOrThrow(res, 'Gagal memperbarui kategori Room Inspection.');
}

export async function deleteHkRoomSection(
  sectionId: string
): Promise<{ ok: boolean; state: HkSnapshot }> {
  const res = await authFetch(
    `/api/hk/settings/room/sections/${encodeURIComponent(sectionId)}`,
    { method: 'DELETE' }
  );
  return parseJsonOrThrow(res, 'Gagal menghapus kategori Room Inspection.');
}

export async function createHkRoomQuestion(
  sectionId: string,
  payload: { label: string }
): Promise<{
  ok: boolean;
  question: HkRoomQuestionTemplate;
  state: HkSnapshot;
}> {
  const res = await authFetch(
    `/api/hk/settings/room/sections/${encodeURIComponent(sectionId)}/questions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return parseJsonOrThrow(res, 'Gagal menambah pertanyaan Room Inspection.');
}

export async function updateHkRoomQuestion(
  sectionId: string,
  questionId: string,
  patch: { label: string }
): Promise<{
  ok: boolean;
  question: HkRoomQuestionTemplate;
  state: HkSnapshot;
}> {
  const res = await authFetch(
    `/api/hk/settings/room/sections/${encodeURIComponent(sectionId)}/questions/${encodeURIComponent(questionId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  return parseJsonOrThrow(res, 'Gagal memperbarui pertanyaan Room Inspection.');
}

export async function moveHkRoomQuestion(
  sectionId: string,
  questionId: string,
  direction: 'up' | 'down'
): Promise<{
  ok: boolean;
  questions: HkRoomQuestionTemplate[];
  state: HkSnapshot;
}> {
  const res = await authFetch(
    `/api/hk/settings/room/sections/${encodeURIComponent(sectionId)}/questions/${encodeURIComponent(questionId)}/move`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ direction }),
    }
  );
  return parseJsonOrThrow(
    res,
    'Gagal mengubah urutan pertanyaan Room Inspection.'
  );
}

export async function deleteHkRoomQuestion(
  sectionId: string,
  questionId: string
): Promise<{ ok: boolean; state: HkSnapshot }> {
  const res = await authFetch(
    `/api/hk/settings/room/sections/${encodeURIComponent(sectionId)}/questions/${encodeURIComponent(questionId)}`,
    { method: 'DELETE' }
  );
  return parseJsonOrThrow(res, 'Gagal menghapus pertanyaan Room Inspection.');
}


