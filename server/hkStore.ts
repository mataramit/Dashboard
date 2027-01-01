import fs from 'fs';
import path from 'path';
import {
  cloneDefaultHkPaAreas,
  formatHkQuestionShiftsLabel,
  getHkAreasForShift,
  getHkQuestionsForShift,
  getHkShiftMeta,
  HK_SHIFT_KEYS,
  isHkAllShiftsSelected,
  isHkPhotoModeRequiredFlag,
  normalizeHkPaPhotoMode,
  normalizeHkPaQuestionShifts,
  normalizeHkPaQuestionType,
  resolveHkPhotoRequirement,
  type HkPaAreaTemplate,
  type HkPaQuestionTemplate,
  type HkPaQuestionType,
  type HkShiftKey,
} from '../src/data/hkPaTemplate.ts';
import {
  cloneDefaultHkRoomSections,
  type HkRoomInspectionSubmission,
  type HkRoomItemAnswer,
  type HkRoomItemPhoto,
  type HkRoomQuestionTemplate,
  type HkRoomSectionTemplate,
} from '../src/data/hkRoomTemplate.ts';
import { encodeBytesToBase64 } from './salesStore.ts';
import {
  callGoogleAppsScript,
  sanitizeStoredSheetsSync,
  toPublicSheetsSync,
  validateGoogleAppsScriptUrl,
  type SheetsSyncPublicConfig,
  type SheetsSyncStoredConfig,
} from './appsScriptSync.ts';

export const DEFAULT_HK_SHEETS_URL =
  'https://script.google.com/macros/s/AKfycbwTjF0cucMFU8-suyVUHsCxEXnyL3ieTZDgpAbfrhIuJ4bk1hJdaSnrvY6Wk7CYx0md/exec';

function defaultHkSheetsConfig(): SheetsSyncStoredConfig {
  return {
    enabled: true,
    scriptUrl: DEFAULT_HK_SHEETS_URL,
    scriptSecret: '',
  };
}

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
  id: string; // `${reportDate}__${shift}__${areaId}`
  reportDate: string; // YYYY-MM-DD WITA
  shift: HkShiftKey;
  areaId: string;
  areaNoSnapshot: number;
  areaTitleSnapshot: string;
  staffKey: string;
  staffName: string;
  staffDepartment: string;
  submittedAt: string; // ISO UTC
  submittedTimeWita: string; // HH:mm WITA
  submittedAtLabelWita: string;
  answers: Record<string, HkPaAnswerEntry>;
}

export interface HkPaShiftApproval {
  id: string; // `${reportDate}__${shift}`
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

export const DEFAULT_HK_SHIFT_SCHEDULE: HkShiftSchedule = {
  pagi: { start: '07:00', end: '15:00' },
  sore: { start: '15:00', end: '23:00' },
  malam: { start: '23:00', end: '07:00' },
};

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

export interface HkDatabaseState {
  areas: HkPaAreaTemplate[];
  submissions: HkPaAreaSubmission[];
  approvals: HkPaShiftApproval[];
  roomSections?: HkRoomSectionTemplate[];
  roomInspections?: HkRoomInspectionSubmission[];
  history: HkHistoryEntry[];
  autoApprovalSentKeys?: string[];
  shiftSchedule?: HkShiftSchedule;
  sheetsSync?: SheetsSyncStoredConfig;
}

export interface HkActorInfo {
  userKey: string;
  displayName: string;
  department: string;
}

export interface HkPendingPhotoUpload {
  photoId: string;
  bytes: Uint8Array;
  base64: string;
  mimeType: string;
}

export interface HkSnapshot {
  todayDate: string;
  selectedDate: string;
  defaultWorkDate: string;
  defaultShift: HkShiftKey;
  overnightPendingShift: HkShiftSummary | null;
  shiftSchedule: HkShiftSchedule;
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
  sheetsSync: SheetsSyncPublicConfig | null;
}

interface HkStoreOptions {
  skipDisk?: boolean;
  initialState?: HkDatabaseState | null;
  onChange?: (state: HkDatabaseState) => void;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const HK_DB_FILE = path.join(DATA_DIR, 'hk-db.json');
const HK_PHOTOS_DIR = path.join(DATA_DIR, 'hk-photos');
const MAX_SUBMISSIONS = 5000;
const MAX_APPROVALS = 1000;
const MAX_ROOM_INSPECTIONS = 3000;
const MAX_HISTORY_ENTRIES = 1500;
const MAX_PHOTO_BYTES = 950 * 1024; // ~950 KB max per evidence photo

const IS_CLOUDFLARE_RUNTIME =
  typeof (globalThis as Record<string, unknown>).WebSocketPair !== 'undefined' ||
  (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers');

function randomId(prefix: string): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${raw}`;
}

export function getHkWitaDateAndTime(date: Date = new Date()): {
  hkDate: string;
  hkTimeFull: string;
  hkTimeShort: string;
  hkLabel: string;
  iso: string;
} {
  const witaMs = date.getTime() + 8 * 60 * 60 * 1000;
  const wita = new Date(witaMs);
  const year = wita.getUTCFullYear();
  const month = String(wita.getUTCMonth() + 1).padStart(2, '0');
  const day = String(wita.getUTCDate()).padStart(2, '0');
  const hh = String(wita.getUTCHours()).padStart(2, '0');
  const mm = String(wita.getUTCMinutes()).padStart(2, '0');
  const ss = String(wita.getUTCSeconds()).padStart(2, '0');
  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ];
  const monLabel = monthNames[wita.getUTCMonth()] || month;
  return {
    hkDate: `${year}-${month}-${day}`,
    hkTimeFull: `${hh}:${mm}:${ss}`,
    hkTimeShort: `${hh}:${mm} WITA`,
    hkLabel: `${day} ${monLabel} ${year}, ${hh}:${mm} WITA`,
    iso: date.toISOString(),
  };
}

function sanitizeDateString(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return fallback;
  return trimmed;
}

export function sanitizeHkShift(raw: unknown): HkShiftKey | null {
  if (raw === 'pagi' || raw === 'sore' || raw === 'malam') return raw;
  return null;
}

function normalizeShiftTimeHHMM(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return fallback;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallback;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function parseHHMMToMinutes(hhmm: string): number {
  const m = String(hhmm || '').match(/^(\d{2}):(\d{2})$/);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

function shiftDateStringWita(dateStr: string, deltaDays: number): string {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateStr;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function cloneDefaultHkShiftSchedule(): HkShiftSchedule {
  return {
    pagi: { ...DEFAULT_HK_SHIFT_SCHEDULE.pagi },
    sore: { ...DEFAULT_HK_SHIFT_SCHEDULE.sore },
    malam: { ...DEFAULT_HK_SHIFT_SCHEDULE.malam },
  };
}

export function sanitizeHkShiftSchedule(raw: unknown): HkShiftSchedule {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const result = cloneDefaultHkShiftSchedule();
  for (const key of HK_SHIFT_KEYS) {
    const entry = obj[key];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const start = normalizeShiftTimeHHMM(rec.start, result[key].start);
    const end = normalizeShiftTimeHHMM(rec.end, result[key].end);
    if (start !== end) {
      result[key] = { start, end };
    }
  }
  return result;
}

export function getDefaultHkDateAndShiftByWita(
  now: Date = new Date(),
  schedule?: HkShiftSchedule
): { reportDate: string; shift: HkShiftKey; todayDate: string } {
  const sched = sanitizeHkShiftSchedule(schedule);
  const witaMs = now.getTime() + 8 * 60 * 60 * 1000;
  const wita = new Date(witaMs);
  const todayDate = getHkWitaDateAndTime(now).hkDate;
  const nowMinutes = wita.getUTCHours() * 60 + wita.getUTCMinutes();

  // Overnight shift (e.g. malam 23:00-07:00): between 00:00 and endTime, default to YESTERDAY's night shift
  for (const key of HK_SHIFT_KEYS) {
    const startMin = parseHHMMToMinutes(sched[key].start);
    const endMin = parseHHMMToMinutes(sched[key].end);
    if (endMin <= startMin && nowMinutes < endMin) {
      return {
        reportDate: shiftDateStringWita(todayDate, -1),
        shift: key,
        todayDate,
      };
    }
  }

  for (const key of HK_SHIFT_KEYS) {
    const startMin = parseHHMMToMinutes(sched[key].start);
    const endMin = parseHHMMToMinutes(sched[key].end);
    if (endMin > startMin) {
      if (nowMinutes >= startMin && nowMinutes < endMin) {
        return { reportDate: todayDate, shift: key, todayDate };
      }
    } else if (nowMinutes >= startMin) {
      return { reportDate: todayDate, shift: key, todayDate };
    }
  }

  return { reportDate: todayDate, shift: 'pagi', todayDate };
}

export interface HkShiftCutoffInfo {
  startTimeWita: string;
  endTimeWita: string;
  windowLabel: string;
  cutoffTimeWita: string;
  cutoffIso: string;
  cutoffMs: number;
  isPastCutoff: boolean;
  isOvernight: boolean;
}

/**
 * Shift end time + 1 hour cutoff in WITA (UTC+8, no DST) using configurable shift schedule.
 * Defaults:
 * - pagi  (07:00 - 15:00) => cutoff 16:00 WITA on reportDate
 * - sore  (15:00 - 23:00) => cutoff 00:00 WITA on reportDate + 1 day
 * - malam (23:00 - 07:00) => cutoff 08:00 WITA on reportDate + 1 day
 */
export function getHkShiftCutoffInfo(
  reportDate: string,
  shift: HkShiftKey,
  now: Date = new Date(),
  schedule?: HkShiftSchedule
): HkShiftCutoffInfo {
  const m = String(reportDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const year = m ? Number(m[1]) : 2026;
  const month = m ? Number(m[2]) : 1;
  const day = m ? Number(m[3]) : 1;

  const sched = sanitizeHkShiftSchedule(schedule);
  const range = sched[shift];
  const startMin = parseHHMMToMinutes(range.start);
  const endMin = parseHHMMToMinutes(range.end);
  const endDayOffset = endMin <= startMin ? 1 : 0;
  const endHourWita = Math.floor(endMin / 60);
  const endMinuteWita = endMin % 60;

  // Convert WITA (UTC+8) end + 1 hour to UTC epoch ms
  const cutoffMs = Date.UTC(
    year,
    month - 1,
    day + endDayOffset,
    endHourWita - 8,
    endMinuteWita + 60,
    0,
    0
  );
  const cutoffWitaDate = new Date(cutoffMs + 8 * 60 * 60 * 1000);
  const cY = cutoffWitaDate.getUTCFullYear();
  const cMo = String(cutoffWitaDate.getUTCMonth() + 1).padStart(2, '0');
  const cDd = String(cutoffWitaDate.getUTCDate()).padStart(2, '0');
  const cHh = String(cutoffWitaDate.getUTCHours()).padStart(2, '0');
  const cMi = String(cutoffWitaDate.getUTCMinutes()).padStart(2, '0');
  const cutoffDateStr = `${cY}-${cMo}-${cDd}`;
  const isDifferentDay = cutoffDateStr !== reportDate;
  const cutoffTimeWita = isDifferentDay
    ? `${cDd}/${cMo} ${cHh}:${cMi} WITA`
    : `${cHh}:${cMi} WITA`;

  return {
    startTimeWita: `${range.start} WITA`,
    endTimeWita: `${range.end} WITA`,
    windowLabel:
      endDayOffset > 0
        ? `${range.start} – ${range.end} WITA (+1 hari)`
        : `${range.start} – ${range.end} WITA`,
    cutoffTimeWita,
    cutoffIso: new Date(cutoffMs).toISOString(),
    cutoffMs,
    isPastCutoff: now.getTime() >= cutoffMs,
    isOvernight: endDayOffset > 0,
  };
}

export function buildHkRoomCaptureBlock(inspection: {
  roomNumber: string;
  reportDate: string;
  checkedByName: string;
  submittedTimeWita: string;
  yesCount: number;
  noCount: number;
  answers?: Record<
    string,
    { yesNo?: string | null; remark?: string; photoId?: string; questionLabelSnapshot?: string }
  >;
}): string {
  const entries = Object.values(inspection.answers || {});
  const totalItems = Math.max(entries.length, inspection.yesCount + inspection.noCount);
  const pct = totalItems > 0 ? Math.round((inspection.yesCount / totalItems) * 100) : 0;
  const filled = Math.max(0, Math.min(10, Math.round(pct / 10)));
  const bar = `${'█'.repeat(filled)}${'░'.repeat(10 - filled)}`;
  const photoCount = entries.filter((a) => Boolean(a?.photoId)).length;
  const noFindings = entries
    .filter((a) => a?.yesNo === 'no')
    .slice(0, 8)
    .map((a) => {
      const label = (a?.questionLabelSnapshot || 'Item').slice(0, 60);
      const rem = a?.remark ? ` — ${a.remark.slice(0, 80)}` : '';
      return `  • ${label}${rem}`;
    });
  const lines = [
    '*📸 Capture Inspeksi Kamar:*',
    `Kamar: ${inspection.roomNumber} (${inspection.reportDate})`,
    `Skor OK: ${bar} ${pct}% (${inspection.yesCount}/${totalItems})`,
    `Hasil: ✓ Yes ${inspection.yesCount} · ✗ No ${inspection.noCount} · 📷 Foto ${photoCount}`,
    `Inspector: ${inspection.checkedByName} (${inspection.submittedTimeWita})`,
  ];
  if (noFindings.length > 0) {
    lines.push('', `*Temuan NO (${inspection.noCount}):*`, ...noFindings);
  }
  return lines.join('\n');
}

function sanitizeShortText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function isSafePhotoId(photoId: string): boolean {
  return /^[a-z0-9_-]{6,72}$/i.test(photoId);
}

function decodeBase64HkPhotoDataUrl(dataUrl: string): {
  bytes: Uint8Array;
  base64: string;
  mimeType: string;
} {
  const clean = typeof dataUrl === 'string' ? dataUrl.trim() : '';
  const match = clean.match(
    /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (!match) {
    throw new Error(
      'Foto wajib berformat gambar JPG, PNG, atau WEBP yang valid.'
    );
  }
  const mimeType =
    match[1].toLowerCase() === 'image/jpg'
      ? 'image/jpeg'
      : match[1].toLowerCase();
  const base64Clean = match[2].replace(/\s+/g, '');
  const binary = atob(base64Clean);
  if (binary.length === 0) {
    throw new Error('Berkas foto tidak boleh kosong.');
  }
  if (binary.length > MAX_PHOTO_BYTES) {
    throw new Error('Ukuran foto terlalu besar. Silakan ulangi pengambilan foto.');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return {
    bytes,
    base64: encodeBytesToBase64(bytes),
    mimeType,
  };
}

function normalizeAreas(raw: unknown): HkPaAreaTemplate[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return cloneDefaultHkPaAreas();
  }
  const seenAreaIds = new Set<string>();
  const normalized: HkPaAreaTemplate[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = sanitizeShortText(rec.id, 80) || randomId('pa-area');
    if (seenAreaIds.has(id)) continue;
    seenAreaIds.add(id);

    const title = sanitizeShortText(rec.title, 120);
    if (!title) continue;

    const rawQuestions = Array.isArray(rec.questions) ? rec.questions : [];
    const seenQIds = new Set<string>();
    const questions: HkPaQuestionTemplate[] = [];
    for (const rq of rawQuestions) {
      if (!rq || typeof rq !== 'object') continue;
      const qRec = rq as Record<string, unknown>;
      const qId = sanitizeShortText(qRec.id, 80) || randomId(`${id}-q`);
      if (seenQIds.has(qId)) continue;
      seenQIds.add(qId);
      const label = sanitizeShortText(qRec.label, 220);
      if (!label) continue;
      const fallbackReq =
        typeof qRec.photoRequired === 'boolean' ? qRec.photoRequired : true;
      const qType = normalizeHkPaQuestionType(qRec.type);
      const rawPhotoMode = normalizeHkPaPhotoMode(qRec.photoMode, fallbackReq);
      const photoMode =
        qType === 'text'
          ? isHkPhotoModeRequiredFlag(rawPhotoMode)
            ? 'required'
            : 'optional'
          : rawPhotoMode;
      const textRequired =
        qType === 'text'
          ? typeof qRec.required === 'boolean'
            ? qRec.required
            : true
          : undefined;
      const normalizedShifts = normalizeHkPaQuestionShifts(qRec.shifts);
      questions.push({
        id: qId,
        label,
        ...(qType === 'text'
          ? { type: 'text' as const, required: textRequired }
          : {}),
        photoRequired: isHkPhotoModeRequiredFlag(photoMode),
        photoMode,
        ...(!isHkAllShiftsSelected(normalizedShifts)
          ? { shifts: normalizedShifts }
          : {}),
      });
    }

    normalized.push({
      id,
      no:
        typeof rec.no === 'number' && Number.isFinite(rec.no) && rec.no > 0
          ? Math.round(rec.no)
          : normalized.length + 1,
      title,
      questions,
    });
  }
  if (normalized.length === 0) {
    return cloneDefaultHkPaAreas();
  }
  return normalized.map((a, idx) => ({ ...a, no: idx + 1 }));
}

function normalizeRoomSections(raw: unknown): HkRoomSectionTemplate[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return cloneDefaultHkRoomSections();
  }
  const seenSectionIds = new Set<string>();
  const normalized: HkRoomSectionTemplate[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = sanitizeShortText(rec.id, 80) || randomId('room-sec');
    if (seenSectionIds.has(id)) continue;
    seenSectionIds.add(id);

    const title = sanitizeShortText(rec.title, 120);
    if (!title) continue;

    const rawQuestions = Array.isArray(rec.questions) ? rec.questions : [];
    const seenQIds = new Set<string>();
    const questions: HkRoomQuestionTemplate[] = [];
    for (const rq of rawQuestions) {
      if (!rq || typeof rq !== 'object') continue;
      const qRec = rq as Record<string, unknown>;
      const qId = sanitizeShortText(qRec.id, 80) || randomId(`${id}-q`);
      if (seenQIds.has(qId)) continue;
      seenQIds.add(qId);
      const label = sanitizeShortText(qRec.label, 240);
      if (!label) continue;
      questions.push({ id: qId, label });
    }

    normalized.push({
      id,
      no:
        typeof rec.no === 'number' && Number.isFinite(rec.no) && rec.no > 0
          ? Math.round(rec.no)
          : normalized.length + 1,
      title,
      questions,
    });
  }
  if (normalized.length === 0) {
    return cloneDefaultHkRoomSections();
  }
  return normalized.map((sec, idx) => ({ ...sec, no: idx + 1 }));
}

function normalizeRoomInspections(raw: unknown): HkRoomInspectionSubmission[] {
  if (!Array.isArray(raw)) return [];
  const out: HkRoomInspectionSubmission[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<HkRoomInspectionSubmission>;
    if (
      typeof r.id !== 'string' ||
      !r.id.trim() ||
      typeof r.reportDate !== 'string' ||
      typeof r.roomNumber !== 'string'
    ) {
      continue;
    }
    const answers =
      r.answers && typeof r.answers === 'object' ? r.answers : {};
    const orderedItems = Array.isArray(r.orderedItems)
      ? r.orderedItems
      : Object.values(answers);
    let yesCount = 0;
    let noCount = 0;
    for (const a of orderedItems) {
      if (a?.status === 'yes') yesCount += 1;
      else if (a?.status === 'no') noCount += 1;
    }
    out.push({
      ...(r as HkRoomInspectionSubmission),
      status: r.status === 'approved' ? 'approved' : 'pending_approval',
      answers,
      orderedItems,
      yesCount: typeof r.yesCount === 'number' ? r.yesCount : yesCount,
      noCount: typeof r.noCount === 'number' ? r.noCount : noCount,
    });
  }
  return out
    .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''))
    .slice(0, MAX_ROOM_INSPECTIONS);
}

export class HkStore {
  private skipDisk: boolean;
  private onChange?: (state: HkDatabaseState) => void;
  private state: HkDatabaseState;

  constructor(options: HkStoreOptions = {}) {
    this.skipDisk = Boolean(options.skipDisk);
    this.onChange = options.onChange;
    if (options.initialState) {
      this.state = this.normalizeState(options.initialState);
    } else if (!this.skipDisk) {
      this.state = this.loadFromDisk();
    } else {
      this.state = {
        areas: cloneDefaultHkPaAreas(),
        submissions: [],
        approvals: [],
        roomSections: cloneDefaultHkRoomSections(),
        roomInspections: [],
        history: [],
        sheetsSync: defaultHkSheetsConfig(),
      };
    }
  }

  private normalizeState(raw: unknown): HkDatabaseState {
    if (!raw || typeof raw !== 'object') {
      return {
        areas: cloneDefaultHkPaAreas(),
        submissions: [],
        approvals: [],
        roomSections: cloneDefaultHkRoomSections(),
        roomInspections: [],
        history: [],
        sheetsSync: defaultHkSheetsConfig(),
      };
    }
    const obj = raw as Partial<HkDatabaseState>;
    const areas = normalizeAreas(obj.areas);
    const submissions = Array.isArray(obj.submissions)
      ? obj.submissions.filter(
          (s): s is HkPaAreaSubmission =>
            Boolean(
              s &&
                typeof s === 'object' &&
                typeof s.id === 'string' &&
                typeof s.reportDate === 'string' &&
                sanitizeHkShift(s.shift) &&
                typeof s.areaId === 'string'
            )
        )
      : [];
    const approvals = Array.isArray(obj.approvals)
      ? obj.approvals.filter(
          (a): a is HkPaShiftApproval =>
            Boolean(
              a &&
                typeof a === 'object' &&
                typeof a.id === 'string' &&
                typeof a.reportDate === 'string' &&
                sanitizeHkShift(a.shift)
            )
        )
      : [];
    const roomSections = normalizeRoomSections(obj.roomSections);
    const roomInspections = normalizeRoomInspections(obj.roomInspections);
    const history = Array.isArray(obj.history)
      ? obj.history.filter(
          (h): h is HkHistoryEntry =>
            Boolean(h && typeof h === 'object' && typeof h.id === 'string')
        )
      : [];
    return {
      areas,
      submissions: submissions.slice(0, MAX_SUBMISSIONS),
      approvals: approvals.slice(0, MAX_APPROVALS),
      roomSections,
      roomInspections,
      history: history.slice(0, MAX_HISTORY_ENTRIES),
      autoApprovalSentKeys: Array.isArray(obj.autoApprovalSentKeys)
        ? obj.autoApprovalSentKeys.filter((k): k is string => typeof k === 'string').slice(0, 400)
        : [],
      shiftSchedule: sanitizeHkShiftSchedule(obj.shiftSchedule),
      sheetsSync: (() => {
        const cleaned = sanitizeStoredSheetsSync(obj.sheetsSync);
        return cleaned.scriptUrl
          ? cleaned
          : {
              ...cleaned,
              enabled: true,
              scriptUrl: DEFAULT_HK_SHEETS_URL,
            };
      })(),
    };
  }

  private loadFromDisk(): HkDatabaseState {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      if (fs.existsSync(HK_DB_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(HK_DB_FILE, 'utf-8'));
        return this.normalizeState(parsed);
      }
    } catch {
      // Fallback to default
    }
    const fresh: HkDatabaseState = {
      areas: cloneDefaultHkPaAreas(),
      submissions: [],
      approvals: [],
      roomSections: cloneDefaultHkRoomSections(),
      roomInspections: [],
      history: [],
      shiftSchedule: cloneDefaultHkShiftSchedule(),
      sheetsSync: defaultHkSheetsConfig(),
    };
    this.saveToDisk(fresh);
    return fresh;
  }

  private saveToDisk(next: HkDatabaseState): void {
    if (this.skipDisk) return;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${HK_DB_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf-8');
      fs.renameSync(tmp, HK_DB_FILE);
    } catch {
      // Ignore write failures cleanly
    }
  }

  private commit(): void {
    if (this.state.submissions.length > MAX_SUBMISSIONS) {
      const removed = this.state.submissions.splice(MAX_SUBMISSIONS);
      for (const r of removed) {
        if (!this.skipDisk) {
          this.deleteSubmissionPhotosFromDisk(r);
        }
      }
    }
    if (this.state.approvals.length > MAX_APPROVALS) {
      this.state.approvals = this.state.approvals.slice(0, MAX_APPROVALS);
    }
    if (
      Array.isArray(this.state.roomInspections) &&
      this.state.roomInspections.length > MAX_ROOM_INSPECTIONS
    ) {
      const removedRooms = this.state.roomInspections.splice(
        MAX_ROOM_INSPECTIONS
      );
      for (const rm of removedRooms) {
        if (!this.skipDisk) {
          const roomPhotoIds = this.collectRoomPhotoIds(rm);
          for (const pid of roomPhotoIds) {
            if (!this.isPhotoReferencedElsewhere(pid, rm.id)) {
              this.deleteDiskPhoto(pid);
            }
          }
        }
      }
    }
    if (this.state.history.length > MAX_HISTORY_ENTRIES) {
      this.state.history = this.state.history.slice(0, MAX_HISTORY_ENTRIES);
    }
    this.saveToDisk(this.state);
    this.onChange?.(this.state);
  }

  private pushHistory(entry: Omit<HkHistoryEntry, 'id' | 'timestamp'>): void {
    this.state.history.unshift({
      id: randomId('hk-hist'),
      timestamp: new Date().toISOString(),
      ...entry,
    });
  }

  private getActiveAreasForShift(shift: HkShiftKey): HkPaAreaTemplate[] {
    return getHkAreasForShift(this.state.areas, shift);
  }

  private resolveDiskPhotoPath(photoId: string): string | null {
    if (!isSafePhotoId(photoId)) return null;
    const baseDir = path.resolve(HK_PHOTOS_DIR);
    const resolved = path.resolve(baseDir, `${photoId}.jpg`);
    if (!resolved.startsWith(baseDir + path.sep)) {
      return null;
    }
    return resolved;
  }

  readDiskPhoto(photoId: string): Uint8Array | null {
    if (this.skipDisk) return null;
    const filePath = this.resolveDiskPhotoPath(photoId);
    if (!filePath) return null;
    try {
      if (!fs.existsSync(filePath)) return null;
      return new Uint8Array(fs.readFileSync(filePath));
    } catch {
      return null;
    }
  }

  private deleteDiskPhoto(photoId: string): void {
    if (this.skipDisk) return;
    const filePath = this.resolveDiskPhotoPath(photoId);
    if (!filePath) return;
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // Ignore cleanup errors
    }
  }

  private deleteSubmissionPhotosFromDisk(sub: HkPaAreaSubmission): void {
    for (const ans of Object.values(sub.answers || {})) {
      if (ans?.photoId && !this.isPhotoReferencedElsewhere(ans.photoId, sub.id)) {
        this.deleteDiskPhoto(ans.photoId);
      }
    }
  }

  private collectRoomPhotoIds(rm: HkRoomInspectionSubmission): string[] {
    const ids = new Set<string>();
    if (rm?.photoId) ids.add(rm.photoId);
    const items = Array.isArray(rm?.orderedItems) && rm.orderedItems.length > 0
      ? rm.orderedItems
      : Object.values(rm?.answers || {});
    for (const it of items) {
      if (Array.isArray(it?.photos)) {
        for (const ph of it.photos) {
          if (ph?.photoId) ids.add(ph.photoId);
        }
      }
    }
    return Array.from(ids);
  }

  private isPhotoReferencedElsewhere(
    photoId: string,
    excludeSubmissionId?: string
  ): boolean {
    for (const sub of this.state.submissions) {
      if (excludeSubmissionId && sub.id === excludeSubmissionId) continue;
      for (const ans of Object.values(sub.answers || {})) {
        if (ans?.photoId === photoId) return true;
      }
    }
    for (const rm of this.state.roomInspections || []) {
      if (excludeSubmissionId && rm.id === excludeSubmissionId) continue;
      if (rm?.photoId === photoId) return true;
      const items = Array.isArray(rm?.orderedItems) && rm.orderedItems.length > 0
        ? rm.orderedItems
        : Object.values(rm?.answers || {});
      for (const it of items) {
        if (Array.isArray(it?.photos) && it.photos.some((p) => p?.photoId === photoId)) {
          return true;
        }
      }
    }
    return false;
  }

  hasPhoto(photoId: string): boolean {
    if (!isSafePhotoId(photoId)) return false;
    return this.isPhotoReferencedElsewhere(photoId);
  }

  findPhotoMeta(photoId: string): { driveFileId?: string; driveUrl?: string } | null {
    if (!isSafePhotoId(photoId)) return null;
    for (const sub of this.state.submissions) {
      for (const ans of Object.values(sub.answers || {})) {
        if (ans?.photoId === photoId) {
          return {
            ...(ans.driveFileId ? { driveFileId: ans.driveFileId } : {}),
            ...(ans.driveUrl ? { driveUrl: ans.driveUrl } : {}),
          };
        }
      }
    }
    for (const rm of this.state.roomInspections || []) {
      if (rm?.photoId === photoId) {
        return {
          ...(rm.driveFileId ? { driveFileId: rm.driveFileId } : {}),
          ...(rm.driveUrl ? { driveUrl: rm.driveUrl } : {}),
        };
      }
      const items =
        Array.isArray(rm?.orderedItems) && rm.orderedItems.length > 0
          ? rm.orderedItems
          : Object.values(rm?.answers || {});
      for (const it of items) {
        if (Array.isArray(it?.photos)) {
          const found = it.photos.find((p) => p?.photoId === photoId);
          if (found) {
            return {
              ...(found.driveFileId ? { driveFileId: found.driveFileId } : {}),
              ...(found.driveUrl ? { driveUrl: found.driveUrl } : {}),
            };
          }
        }
      }
    }
    return null;
  }

  getRawState(): HkDatabaseState {
    return this.state;
  }

  getShiftSchedule(): HkShiftSchedule {
    return sanitizeHkShiftSchedule(this.state.shiftSchedule);
  }

  getShiftCutoffInfo(
    reportDate: string,
    shift: HkShiftKey,
    now: Date = new Date()
  ): HkShiftCutoffInfo {
    return getHkShiftCutoffInfo(reportDate, shift, now, this.getShiftSchedule());
  }

  updateShiftSchedule(
    input: Partial<Record<HkShiftKey, Partial<HkShiftTimeRange>>>,
    actor: HkActorInfo
  ): HkShiftSchedule {
    const current = this.getShiftSchedule();
    const next: HkShiftSchedule = {
      pagi: { ...current.pagi },
      sore: { ...current.sore },
      malam: { ...current.malam },
    };

    for (const key of HK_SHIFT_KEYS) {
      const incoming = input?.[key];
      if (!incoming || typeof incoming !== 'object') continue;
      const start = normalizeShiftTimeHHMM(incoming.start, '');
      const end = normalizeShiftTimeHHMM(incoming.end, '');
      if (!start || !end) {
        throw new Error(
          `Format jam shift ${getHkShiftMeta(key).shortLabel} tidak valid. Gunakan format JJ:MM (contoh 07:00).`
        );
      }
      if (start === end) {
        throw new Error(
          `Jam mulai dan jam selesai shift ${getHkShiftMeta(key).shortLabel} tidak boleh sama.`
        );
      }
      next[key] = { start, end };
    }

    this.state.shiftSchedule = next;
    this.pushHistory({
      category: 'pa_settings',
      action: 'Ubah Jam Shift HK PA',
      summary: `${actor.displayName} memperbarui jam shift: Pagi ${next.pagi.start}–${next.pagi.end}, Sore ${next.sore.start}–${next.sore.end}, Malam ${next.malam.start}–${next.malam.end} WITA`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
    });
    this.commit();
    return next;
  }

  computeShiftSummary(reportDate: string, shift: HkShiftKey): HkShiftSummary {
    const meta = getHkShiftMeta(shift);
    const activeAreas = this.getActiveAreasForShift(shift);
    const activeAreaIdSet = new Set(activeAreas.map((a) => a.id));
    const totalAreas = activeAreas.length;

    const matchingSubs = this.state.submissions.filter(
      (s) => s.reportDate === reportDate && s.shift === shift
    );
    const submittedActiveCount = matchingSubs.filter((s) =>
      activeAreaIdSet.has(s.areaId)
    ).length;
    const submittedCount =
      submittedActiveCount > 0 ? submittedActiveCount : matchingSubs.length;

    const approval =
      this.state.approvals.find(
        (a) => a.reportDate === reportDate && a.shift === shift
      ) ?? null;

    let yesCount = 0;
    let noCount = 0;
    const contributorMap = new Map<
      string,
      HkShiftContributorSummary & { firstIso: string }
    >();

    let lastSub: HkPaAreaSubmission | null = null;
    for (const sub of matchingSubs) {
      if (
        !lastSub ||
        sub.submittedAt.localeCompare(lastSub.submittedAt) > 0
      ) {
        lastSub = sub;
      }
      for (const ans of Object.values(sub.answers || {})) {
        if (ans?.yesNo === 'yes') yesCount += 1;
        else if (ans?.yesNo === 'no') noCount += 1;
      }
      const key = sub.staffKey.toLowerCase();
      const existing = contributorMap.get(key);
      if (!existing) {
        contributorMap.set(key, {
          staffKey: sub.staffKey,
          staffName: sub.staffName,
          staffDepartment: sub.staffDepartment,
          areaCount: 1,
          firstSubmittedTimeWita: sub.submittedTimeWita,
          lastSubmittedTimeWita: sub.submittedTimeWita,
          lastSubmittedAt: sub.submittedAt,
          firstIso: sub.submittedAt,
        });
      } else {
        existing.areaCount += 1;
        if (sub.submittedAt.localeCompare(existing.firstIso) < 0) {
          existing.firstIso = sub.submittedAt;
          existing.firstSubmittedTimeWita = sub.submittedTimeWita;
        }
        if (sub.submittedAt.localeCompare(existing.lastSubmittedAt) > 0) {
          existing.lastSubmittedAt = sub.submittedAt;
          existing.lastSubmittedTimeWita = sub.submittedTimeWita;
        }
      }
    }

    let status: HkShiftStatus = 'not_started';
    if (approval) {
      status = 'approved';
    } else if (matchingSubs.length === 0) {
      status = 'not_started';
    } else if (totalAreas > 0 && submittedActiveCount >= totalAreas) {
      status = 'pending_approval';
    } else {
      status = 'in_progress';
    }

    const contributors = Array.from(contributorMap.values())
      .map(({ firstIso: _ignored, ...rest }) => rest)
      .sort((a, b) => b.lastSubmittedAt.localeCompare(a.lastSubmittedAt));

    const cutoff = getHkShiftCutoffInfo(
      reportDate,
      shift,
      new Date(),
      this.getShiftSchedule()
    );

    return {
      reportDate,
      shift,
      shiftLabel: meta.label,
      shiftShortLabel: meta.shortLabel,
      status,
      submittedCount: matchingSubs.length,
      totalAreas,
      yesCount,
      noCount,
      approval,
      contributors,
      ...(lastSub
        ? {
            lastSubmittedAt: lastSub.submittedAt,
            lastSubmittedTimeWita: lastSub.submittedTimeWita,
            lastSubmittedBy: lastSub.staffName,
          }
        : {}),
      startTimeWita: cutoff.startTimeWita,
      endTimeWita: cutoff.endTimeWita,
      windowLabel: cutoff.windowLabel,
      cutoffTimeWita: cutoff.cutoffTimeWita,
      cutoffIso: cutoff.cutoffIso,
      isLockedByCutoff: cutoff.isPastCutoff,
    };
  }

  hasAutoApprovalBeenSent(key: string): boolean {
    return Boolean(this.state.autoApprovalSentKeys?.includes(key));
  }

  markAutoApprovalSent(key: string): void {
    const list = Array.isArray(this.state.autoApprovalSentKeys)
      ? [...this.state.autoApprovalSentKeys]
      : [];
    if (!list.includes(key)) {
      list.unshift(key);
    }
    this.state.autoApprovalSentKeys = list.slice(0, 400);
    this.commit();
  }

  buildShiftCaptureBlock(reportDate: string, shift: HkShiftKey): string {
    const summary = this.computeShiftSummary(reportDate, shift);
    const activeAreas = this.getActiveAreasForShift(shift);
    const subs = this.state.submissions.filter(
      (s) => s.reportDate === reportDate && s.shift === shift
    );
    const subByArea = new Map<string, HkPaAreaSubmission>();
    let photoCount = 0;
    const noFindings: string[] = [];
    for (const s of subs) {
      subByArea.set(s.areaId, s);
      for (const ans of Object.values(s.answers || {})) {
        if (ans?.photoId) photoCount += 1;
        if (ans?.yesNo === 'no') {
          const areaShort = s.areaTitleSnapshot.slice(0, 28);
          const qShort = (ans.questionLabelSnapshot || 'Item').slice(0, 48);
          const rem = ans.remark ? ` — ${ans.remark.slice(0, 65)}` : '';
          noFindings.push(`  • [${areaShort}] ${qShort}${rem}`);
        }
      }
    }

    const total = Math.max(summary.totalAreas, summary.submittedCount);
    const pct = total > 0 ? Math.round((summary.submittedCount / total) * 100) : 0;
    const filled = Math.max(0, Math.min(10, Math.round(pct / 10)));
    const bar = `${'█'.repeat(filled)}${'░'.repeat(10 - filled)}`;

    const staffLines = summary.contributors
      .slice(0, 6)
      .map(
        (c) =>
          `  • ${c.staffName} (${c.areaCount} area, ${c.firstSubmittedTimeWita}–${c.lastSubmittedTimeWita})`
      );

    const areaLines = activeAreas.slice(0, 24).map((a) => {
      const s = subByArea.get(a.id);
      if (s) {
        let noInArea = 0;
        for (const ans of Object.values(s.answers || {})) {
          if (ans?.yesNo === 'no') noInArea += 1;
        }
        const flag = noInArea > 0 ? ` (${noInArea} NO)` : '';
        return `  ✓ ${a.no}. ${a.title.slice(0, 32)}${flag}`;
      }
      return `  ⏳ ${a.no}. ${a.title.slice(0, 32)}`;
    });

    const lines = [
      `*📊 Capture Progress ${summary.shiftLabel}:*`,
      `${bar} ${summary.submittedCount}/${total} area (${pct}%)`,
      `Hasil: ✓ Yes ${summary.yesCount} · ✗ No ${summary.noCount} · 📷 Foto ${photoCount}`,
      `Batas Edit: ${summary.cutoffTimeWita || '-'} (Otomatis Terkunci)`,
    ];
    if (staffLines.length > 0) {
      lines.push('', '*Petugas & Jam Kerja:*', ...staffLines);
    }
    if (areaLines.length > 0) {
      lines.push('', '*Status Area:*', ...areaLines);
    }
    if (noFindings.length > 0) {
      lines.push('', `*Temuan NO (${summary.noCount}):*`, ...noFindings.slice(0, 10));
      if (noFindings.length > 10) {
        lines.push(`  ... +${noFindings.length - 10} temuan NO lainnya`);
      }
    }
    return lines.join('\n');
  }

  getSnapshot(
    selectedDateParam?: string,
    canManageSettings = false,
    rangeOpts?: {
      startDate?: string;
      endDate?: string;
      includePa?: boolean;
      includeRoom?: boolean;
    }
  ): HkSnapshot {
    const includePa = rangeOpts?.includePa !== false;
    const includeRoom = rangeOpts?.includeRoom !== false;
    const nowDate = new Date();
    const now = getHkWitaDateAndTime(nowDate);
    const todayDate = now.hkDate;
    const shiftSchedule = this.getShiftSchedule();
    const defaultWork = getDefaultHkDateAndShiftByWita(nowDate, shiftSchedule);
    const selectedDate = sanitizeDateString(
      selectedDateParam,
      defaultWork.reportDate
    );
    const yesterdayDate = shiftDateStringWita(todayDate, -1);

    const submissions = this.state.submissions
      .filter((s) => s.reportDate === selectedDate)
      .sort((a, b) => a.areaNoSnapshot - b.areaNoSnapshot);
    const approvals = this.state.approvals.filter(
      (a) => a.reportDate === selectedDate
    );

    const shiftSummaries: Record<HkShiftKey, HkShiftSummary> = {
      pagi: this.computeShiftSummary(selectedDate, 'pagi'),
      sore: this.computeShiftSummary(selectedDate, 'sore'),
      malam: this.computeShiftSummary(selectedDate, 'malam'),
    };

    // Collect recent pending / in-progress shifts across the last 30 distinct reportDates
    const dateShiftPairs = new Map<string, { date: string; shift: HkShiftKey }>();
    dateShiftPairs.set(`${todayDate}__pagi`, { date: todayDate, shift: 'pagi' });
    dateShiftPairs.set(`${todayDate}__sore`, { date: todayDate, shift: 'sore' });
    dateShiftPairs.set(`${todayDate}__malam`, { date: todayDate, shift: 'malam' });
    dateShiftPairs.set(`${yesterdayDate}__malam`, {
      date: yesterdayDate,
      shift: 'malam',
    });
    for (const sub of this.state.submissions.slice(0, 600)) {
      const k = `${sub.reportDate}__${sub.shift}`;
      if (!dateShiftPairs.has(k)) {
        dateShiftPairs.set(k, { date: sub.reportDate, shift: sub.shift });
      }
    }
    const recentPendingShifts: HkShiftSummary[] = [];
    for (const pair of dateShiftPairs.values()) {
      const summary = this.computeShiftSummary(pair.date, pair.shift);
      if (
        summary.status === 'pending_approval' ||
        summary.status === 'in_progress'
      ) {
        recentPendingShifts.push(summary);
      }
    }
    recentPendingShifts.sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'pending_approval' ? -1 : 1;
      }
      if (a.reportDate !== b.reportDate) {
        return b.reportDate.localeCompare(a.reportDate);
      }
      return (
        HK_SHIFT_KEYS.indexOf(a.shift) - HK_SHIFT_KEYS.indexOf(b.shift)
      );
    });

    const rawStart = rangeOpts?.startDate
      ? sanitizeDateString(rangeOpts.startDate, '')
      : '';
    const rawEnd = rangeOpts?.endDate
      ? sanitizeDateString(rangeOpts.endDate, '')
      : '';
    let rangeStart = rawStart;
    let rangeEnd = rawEnd;
    if (rangeStart && rangeEnd && rangeStart > rangeEnd) {
      rangeStart = rawEnd;
      rangeEnd = rawStart;
    }

    const reportSubmissions =
      rangeStart || rangeEnd
        ? this.state.submissions.filter((s) => {
            if (rangeStart && s.reportDate < rangeStart) return false;
            if (rangeEnd && s.reportDate > rangeEnd) return false;
            return true;
          })
        : this.state.submissions.slice(0, 1200);

    const reportApprovals =
      rangeStart || rangeEnd
        ? this.state.approvals.filter((a) => {
            if (rangeStart && a.reportDate < rangeStart) return false;
            if (rangeEnd && a.reportDate > rangeEnd) return false;
            return true;
          })
        : this.state.approvals.slice(0, 400);

    const emptyShiftSummary = (shift: HkShiftKey): HkShiftSummary => {
      const meta = getHkShiftMeta(shift);
      return {
        reportDate: selectedDate,
        shift,
        shiftLabel: meta.label,
        shiftShortLabel: meta.shortLabel,
        totalAreas: 0,
        submittedCount: 0,
        yesCount: 0,
        noCount: 0,
        status: 'not_started',
        contributors: [],
        approval: null,
      };
    };

    const roomSections = includeRoom
      ? this.ensureRoomSections().map((sec) => ({
          ...sec,
          questions: sec.questions.map((q) => ({ ...q })),
        }))
      : [];
    const allRooms = includeRoom ? this.ensureRoomInspections() : [];
    const roomInspections = includeRoom
      ? rangeStart || rangeEnd
        ? allRooms.filter((r) => {
            if (rangeStart && r.reportDate < rangeStart) return false;
            if (rangeEnd && r.reportDate > rangeEnd) return false;
            return true;
          })
        : allRooms.slice(0, 600)
      : [];
    const pendingRoomApprovalsCount = includeRoom
      ? allRooms.filter((r) => r.status === 'pending_approval').length
      : 0;

    // Surface yesterday's overnight shift (e.g. malam 23:00-07:00) reminder during overnight & morning hours
    let overnightPendingShift: HkShiftSummary | null = null;
    if (includePa) {
      const malamStartMin = parseHHMMToMinutes(shiftSchedule.malam.start);
      const malamEndMin = parseHHMMToMinutes(shiftSchedule.malam.end);
      if (malamEndMin <= malamStartMin) {
        const witaNow = new Date(nowDate.getTime() + 8 * 60 * 60 * 1000);
        const nowMin = witaNow.getUTCHours() * 60 + witaNow.getUTCMinutes();
        const yesterdayMalam = this.computeShiftSummary(yesterdayDate, 'malam');
        const stillNeedsAttention =
          yesterdayMalam.status !== 'approved' &&
          (!yesterdayMalam.isLockedByCutoff ||
            yesterdayMalam.submittedCount < yesterdayMalam.totalAreas);
        if (stillNeedsAttention && nowMin < malamEndMin + 180) {
          overnightPendingShift = yesterdayMalam;
        }
      }
    }

    return {
      todayDate,
      selectedDate,
      defaultWorkDate: defaultWork.reportDate,
      defaultShift: defaultWork.shift,
      overnightPendingShift,
      shiftSchedule,
      currentTimeWita: now.hkTimeFull,
      areas: includePa
        ? this.state.areas.map((a) => ({
            ...a,
            questions: a.questions.map((q) => ({ ...q })),
          }))
        : [],
      submissions: includePa ? submissions : [],
      approvals: includePa ? approvals : [],
      shiftSummaries: includePa
        ? shiftSummaries
        : {
            pagi: emptyShiftSummary('pagi'),
            sore: emptyShiftSummary('sore'),
            malam: emptyShiftSummary('malam'),
          },
      recentPendingShifts: includePa ? recentPendingShifts.slice(0, 30) : [],
      reportSubmissions: includePa ? reportSubmissions : [],
      reportApprovals: includePa ? reportApprovals : [],
      paDatesWithData: includePa
        ? this.state.submissions.reduce<Record<string, number>>((acc, s) => {
            if (s.reportDate) acc[s.reportDate] = (acc[s.reportDate] ?? 0) + 1;
            return acc;
          }, {})
        : {},
      roomSections,
      roomInspections,
      pendingRoomApprovalsCount,
      history: this.state.history.slice(0, 200),
      sheetsSync: canManageSettings
        ? toPublicSheetsSync(this.state.sheetsSync)
        : null,
    };
  }

  submitAreaChecklist(
    areaId: string,
    payload: {
      reportDate?: string;
      shift?: unknown;
      answers?: Record<
        string,
        {
          yesNo?: unknown;
          textValue?: unknown;
          remark?: unknown;
          photoDataUrl?: unknown;
          photoId?: unknown;
          photoFileName?: unknown;
        }
      >;
    },
    actor: HkActorInfo,
    opts?: { canBypassCutoff?: boolean }
  ): {
    submission: HkPaAreaSubmission;
    shiftSummary: HkShiftSummary;
    photosToSave: HkPendingPhotoUpload[];
    obsoletePhotoIds: string[];
  } {
    const area = this.state.areas.find((a) => a.id === areaId);
    if (!area) {
      throw new Error('Area HK Public Area tidak ditemukan.');
    }
    if (area.questions.length === 0) {
      throw new Error('Area ini belum memiliki pertanyaan checklist.');
    }

    const shift = sanitizeHkShift(payload.shift);
    if (!shift) {
      throw new Error('Section shift wajib dipilih (Pagi, Sore, atau Malam).');
    }

    const shiftQuestions = getHkQuestionsForShift(area, shift);
    if (shiftQuestions.length === 0) {
      throw new Error(
        `Area "${area.title}" tidak memiliki pertanyaan untuk ${getHkShiftMeta(shift).label}.`
      );
    }

    const now = getHkWitaDateAndTime();
    const reportDate = sanitizeDateString(payload.reportDate, now.hkDate);

    // Prevent edit if shift is already approved by HK Leader
    const existingApproval = this.state.approvals.find(
      (a) => a.reportDate === reportDate && a.shift === shift
    );
    if (existingApproval) {
      throw new Error(
        `Laporan ${getHkShiftMeta(shift).label} tanggal ${reportDate} sudah di-Approve oleh ${existingApproval.approvedByName}. Minta HK Leader membuka kembali jika perlu revisi.`
      );
    }

    const cutoffInfo = getHkShiftCutoffInfo(
      reportDate,
      shift,
      new Date(),
      this.getShiftSchedule()
    );
    if (cutoffInfo.isPastCutoff && !opts?.canBypassCutoff) {
      throw new Error(
        `Shift ${getHkShiftMeta(shift).shortLabel} tanggal ${reportDate} sudah terkunci otomatis sejak ${cutoffInfo.cutoffTimeWita} (1 jam setelah jam berakhir shift ${cutoffInfo.endTimeWita}). Hanya pemilik akses HK Approver yang dapat mengubah data.`
      );
    }

    const submissionId = `${reportDate}__${shift}__${area.id}`;
    const existingSubmission = this.state.submissions.find(
      (s) => s.id === submissionId
    );

    const rawAnswers =
      payload.answers && typeof payload.answers === 'object'
        ? payload.answers
        : {};
    const normalizedAnswers: Record<string, HkPaAnswerEntry> = {};
    const photosToSave: HkPendingPhotoUpload[] = [];
    const keptPhotoIds = new Set<string>();

    for (const q of shiftQuestions) {
      const incoming = rawAnswers[q.id];
      const qType = normalizeHkPaQuestionType(q.type);
      let yesNoValue: 'yes' | 'no' | null = null;
      let textValue = '';

      if (qType === 'text') {
        textValue = sanitizeShortText(incoming?.textValue, 1000);
        if (q.required !== false && !textValue) {
          throw new Error(
            `Pertanyaan "${q.label}" pada area "${area.title}" wajib diisi.`
          );
        }
      } else {
        const yesNoRaw = incoming?.yesNo;
        if (yesNoRaw !== 'yes' && yesNoRaw !== 'no') {
          throw new Error(
            `Pertanyaan "${q.label}" pada area "${area.title}" wajib dipilih Yes atau No.`
          );
        }
        yesNoValue = yesNoRaw;
      }

      const remark = sanitizeShortText(incoming?.remark, 500);
      const fileName = sanitizeShortText(incoming?.photoFileName, 140);
      const photoDataUrl =
        typeof incoming?.photoDataUrl === 'string'
          ? incoming.photoDataUrl.trim()
          : '';
      const incomingPhotoId =
        typeof incoming?.photoId === 'string' ? incoming.photoId.trim() : '';

      const photoRule = resolveHkPhotoRequirement(
        q,
        qType === 'yes_no' ? yesNoValue : null
      );
      let finalPhotoId = '';
      if (!photoRule.disabled) {
        if (photoDataUrl) {
          const decoded = decodeBase64HkPhotoDataUrl(photoDataUrl);
          finalPhotoId = randomId('hkimg');
          photosToSave.push({
            photoId: finalPhotoId,
            bytes: decoded.bytes,
            base64: decoded.base64,
            mimeType: decoded.mimeType,
          });
        } else if (
          incomingPhotoId &&
          isSafePhotoId(incomingPhotoId) &&
          existingSubmission?.answers?.[q.id]?.photoId === incomingPhotoId
        ) {
          finalPhotoId = incomingPhotoId;
          keptPhotoIds.add(finalPhotoId);
        }
      }

      if (!photoRule.disabled && photoRule.required && !finalPhotoId) {
        throw new Error(
          `Foto bukti wajib diunggah untuk pertanyaan "${q.label}" (${area.title}).`
        );
      }

      const existingAnswer = existingSubmission?.answers?.[q.id];
      const keptDriveMeta =
        !photoRule.disabled &&
        !photoDataUrl &&
        finalPhotoId &&
        existingAnswer?.photoId === finalPhotoId
          ? {
              ...(existingAnswer.driveFileId
                ? { driveFileId: existingAnswer.driveFileId }
                : {}),
              ...(existingAnswer.driveUrl
                ? { driveUrl: existingAnswer.driveUrl }
                : {}),
            }
          : {};

      normalizedAnswers[q.id] = {
        questionId: q.id,
        questionLabelSnapshot: q.label,
        questionTypeSnapshot: qType,
        yesNo: qType === 'yes_no' ? yesNoValue : null,
        ...(qType === 'text' && textValue ? { textValue } : {}),
        ...(remark ? { remark } : {}),
        photoId: finalPhotoId,
        ...(finalPhotoId && fileName ? { photoFileName: fileName } : {}),
        ...keptDriveMeta,
      };
    }

    // Write new photos to disk immediately in Node mode
    if (!this.skipDisk && photosToSave.length > 0) {
      fs.mkdirSync(HK_PHOTOS_DIR, { recursive: true });
      for (const p of photosToSave) {
        const dest = this.resolveDiskPhotoPath(p.photoId);
        if (dest) {
          fs.writeFileSync(dest, p.bytes);
        }
      }
    }

    // Identify replaced photos from existing submission for cleanup
    const obsoletePhotoIds: string[] = [];
    if (existingSubmission) {
      for (const oldAns of Object.values(existingSubmission.answers || {})) {
        if (
          oldAns?.photoId &&
          !keptPhotoIds.has(oldAns.photoId) &&
          !this.isPhotoReferencedElsewhere(oldAns.photoId, existingSubmission.id)
        ) {
          obsoletePhotoIds.push(oldAns.photoId);
          if (!this.skipDisk) {
            this.deleteDiskPhoto(oldAns.photoId);
          }
        }
      }
    }

    const submission: HkPaAreaSubmission = {
      id: submissionId,
      reportDate,
      shift,
      areaId: area.id,
      areaNoSnapshot: area.no,
      areaTitleSnapshot: area.title,
      staffKey: actor.userKey,
      staffName: actor.displayName,
      staffDepartment: actor.department || 'Housekeeping',
      submittedAt: now.iso,
      submittedTimeWita: now.hkTimeShort,
      submittedAtLabelWita: now.hkLabel,
      answers: normalizedAnswers,
    };

    const existingIdx = this.state.submissions.findIndex(
      (s) => s.id === submissionId
    );
    if (existingIdx !== -1) {
      this.state.submissions.splice(existingIdx, 1);
    }
    this.state.submissions.unshift(submission);

    const shiftSummary = this.computeShiftSummary(reportDate, shift);

    this.pushHistory({
      category: 'pa_submit',
      action: `${existingSubmission ? 'Update' : 'Submit'} PA · ${shiftSummary.shiftShortLabel} · ${area.title}`,
      summary: `${actor.displayName} (${actor.department || 'HK'}) mengisi ${area.title} (${shiftSummary.submittedCount}/${shiftSummary.totalAreas} area · ${now.hkTimeShort})`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: submissionId,
    });

    this.commit();
    return {
      submission,
      shiftSummary,
      photosToSave,
      obsoletePhotoIds,
    };
  }

  deleteAreaSubmission(
    submissionId: string,
    opts: { actor: HkActorInfo; canOverride: boolean; reason?: string }
  ): {
    removed: HkPaAreaSubmission;
    deletedPhotoIds: string[];
  } {
    const idx = this.state.submissions.findIndex((s) => s.id === submissionId);
    if (idx === -1) {
      throw new Error('Data submission PA tidak ditemukan.');
    }
    const existing = this.state.submissions[idx];
    const approval = this.state.approvals.find(
      (a) => a.reportDate === existing.reportDate && a.shift === existing.shift
    );
    if (approval && !opts.canOverride) {
      throw new Error(
        'Shift ini sudah di-Approve oleh HK Leader dan tidak dapat dihapus staf.'
      );
    }
    if (approval && opts.canOverride) {
      throw new Error(
        'Batalkan approval shift terlebih dahulu sebelum menghapus item area ini.'
      );
    }
    const cutoffInfo = getHkShiftCutoffInfo(
      existing.reportDate,
      existing.shift,
      new Date(),
      this.getShiftSchedule()
    );
    if (cutoffInfo.isPastCutoff && !opts.canOverride) {
      throw new Error(
        `Shift ${getHkShiftMeta(existing.shift).shortLabel} tanggal ${existing.reportDate} sudah terkunci otomatis sejak ${cutoffInfo.cutoffTimeWita}. Hanya pemilik akses HK Approver yang dapat menghapus data.`
      );
    }
    const isCreator =
      existing.staffKey.toLowerCase() === opts.actor.userKey.toLowerCase();
    if (!opts.canOverride && !isCreator) {
      throw new Error(
        'Anda hanya dapat menghapus laporan area yang Anda buat sendiri.'
      );
    }

    const [removed] = this.state.submissions.splice(idx, 1);
    const deletedPhotoIds: string[] = [];
    for (const ans of Object.values(removed.answers || {})) {
      if (
        ans?.photoId &&
        !this.isPhotoReferencedElsewhere(ans.photoId, removed.id)
      ) {
        deletedPhotoIds.push(ans.photoId);
        if (!this.skipDisk) {
          this.deleteDiskPhoto(ans.photoId);
        }
      }
    }

    this.pushHistory({
      category: 'pa_delete',
      action: `Hapus PA · ${getHkShiftMeta(removed.shift).shortLabel} · ${removed.areaTitleSnapshot}`,
      summary: `${opts.actor.displayName} menghapus submission ${removed.areaTitleSnapshot} (${removed.reportDate})`,
      ...(opts.reason ? { reason: sanitizeShortText(opts.reason, 300) } : {}),
      actorKey: opts.actor.userKey,
      actorName: opts.actor.displayName,
      actorDepartment: opts.actor.department || 'Housekeeping',
      relatedId: removed.id,
    });

    this.commit();
    return { removed, deletedPhotoIds };
  }

  private moveSubmissionsBetweenDates(opts: {
    sourceDate: string;
    sourceShift: HkShiftKey;
    targetDate: string;
    targetShift: HkShiftKey;
    submissionIds?: string[];
  }): {
    movedCount: number;
    skippedCount: number;
    deletedOldIds: string[];
  } {
    const idFilter =
      opts.submissionIds && opts.submissionIds.length > 0
        ? new Set(opts.submissionIds.map((id) => String(id).trim()).filter(Boolean))
        : null;

    const existingIds = new Set(this.state.submissions.map((s) => s.id));
    let movedCount = 0;
    let skippedCount = 0;
    const deletedOldIds: string[] = [];

    for (const sub of this.state.submissions) {
      if (sub.reportDate !== opts.sourceDate || sub.shift !== opts.sourceShift) {
        continue;
      }
      if (idFilter && !idFilter.has(sub.id)) {
        continue;
      }
      const oldId = sub.id;
      const newId = `${opts.targetDate}__${opts.targetShift}__${sub.areaId}`;
      if (newId === oldId) {
        continue;
      }
      if (existingIds.has(newId)) {
        skippedCount += 1;
        continue;
      }
      existingIds.delete(oldId);
      existingIds.add(newId);
      sub.id = newId;
      sub.reportDate = opts.targetDate;
      sub.shift = opts.targetShift;
      deletedOldIds.push(oldId);
      movedCount += 1;
    }

    return { movedCount, skippedCount, deletedOldIds };
  }

  private refreshApprovalCounts(reportDate: string, shift: HkShiftKey): void {
    const approvalId = `${reportDate}__${shift}`;
    const approval = this.state.approvals.find((a) => a.id === approvalId);
    if (!approval) return;
    const summary = this.computeShiftSummary(reportDate, shift);
    approval.submittedAreaCount = summary.submittedCount;
    approval.totalAreaCount = summary.totalAreas;
  }

  moveShiftDate(payload: {
    sourceDate: string;
    targetDate: string;
    shift: unknown;
    targetShift?: unknown;
    submissionIds?: string[];
    actor: HkActorInfo;
    reason?: string;
  }): {
    movedCount: number;
    skippedCount: number;
    movedApproval: boolean;
    deletedOldIds: string[];
    sourceSummary: HkShiftSummary;
    targetSummary: HkShiftSummary;
  } {
    const sourceShift = sanitizeHkShift(payload.shift);
    if (!sourceShift) {
      throw new Error('Section shift asal tidak valid (Pagi, Sore, atau Malam).');
    }
    const targetShift =
      payload.targetShift !== undefined && payload.targetShift !== null && payload.targetShift !== ''
        ? sanitizeHkShift(payload.targetShift)
        : sourceShift;
    if (!targetShift) {
      throw new Error('Section shift tujuan tidak valid (Pagi, Sore, atau Malam).');
    }
    const sourceDate = sanitizeDateString(payload.sourceDate, '');
    const targetDate = sanitizeDateString(payload.targetDate, '');
    if (!sourceDate || !/^\d{4}-\d{2}-\d{2}$/.test(sourceDate)) {
      throw new Error('Tanggal section asal tidak valid (format YYYY-MM-DD).');
    }
    if (!targetDate || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      throw new Error('Tanggal section tujuan tidak valid (format YYYY-MM-DD).');
    }
    if (sourceDate === targetDate && sourceShift === targetShift) {
      throw new Error('Tanggal dan shift tujuan sama dengan asal.');
    }

    const isWholeShift =
      !Array.isArray(payload.submissionIds) || payload.submissionIds.length === 0;

    const { movedCount, skippedCount, deletedOldIds } =
      this.moveSubmissionsBetweenDates({
        sourceDate,
        sourceShift,
        targetDate,
        targetShift,
        submissionIds: isWholeShift ? undefined : payload.submissionIds,
      });

    let movedApproval = false;
    const sourceApprovalId = `${sourceDate}__${sourceShift}`;
    const targetApprovalId = `${targetDate}__${targetShift}`;
    const sourceApprovalIdx = this.state.approvals.findIndex(
      (a) => a.id === sourceApprovalId
    );

    if (isWholeShift && sourceApprovalIdx !== -1) {
      const [sourceApproval] = this.state.approvals.splice(sourceApprovalIdx, 1);
      const targetApprovalIdx = this.state.approvals.findIndex(
        (a) => a.id === targetApprovalId
      );
      const targetSummaryAfter = this.computeShiftSummary(targetDate, targetShift);
      if (targetApprovalIdx === -1) {
        this.state.approvals.unshift({
          ...sourceApproval,
          id: targetApprovalId,
          reportDate: targetDate,
          shift: targetShift,
          submittedAreaCount: targetSummaryAfter.submittedCount,
          totalAreaCount: targetSummaryAfter.totalAreas,
        });
      } else {
        this.state.approvals[targetApprovalIdx] = {
          ...this.state.approvals[targetApprovalIdx],
          submittedAreaCount: targetSummaryAfter.submittedCount,
          totalAreaCount: targetSummaryAfter.totalAreas,
        };
      }
      movedApproval = true;
    } else {
      this.refreshApprovalCounts(sourceDate, sourceShift);
      this.refreshApprovalCounts(targetDate, targetShift);
    }

    if (movedCount === 0 && !movedApproval) {
      if (skippedCount > 0) {
        throw new Error(
          `Tidak ada data yang dipindahkan karena ${skippedCount} area sudah ada di tanggal ${targetDate}.`
        );
      }
      throw new Error('Tidak ada data submission atau approval yang bisa dipindahkan.');
    }

    const sourceSummary = this.computeShiftSummary(sourceDate, sourceShift);
    const targetSummary = this.computeShiftSummary(targetDate, targetShift);
    const skippedSuffix =
      skippedCount > 0 ? ` (${skippedCount} area dilewati karena sudah ada di tujuan)` : '';
    const approvalSuffix = movedApproval ? ' beserta status Approval' : '';

    this.pushHistory({
      category: 'pa_reopen',
      action: `Pindah Tanggal PA · ${getHkShiftMeta(sourceShift).shortLabel}`,
      summary: `${payload.actor.displayName} memindahkan ${movedCount} submission${approvalSuffix} dari ${sourceDate} (${getHkShiftMeta(sourceShift).shortLabel}) ke ${targetDate} (${getHkShiftMeta(targetShift).shortLabel})${skippedSuffix}`,
      ...(payload.reason ? { reason: sanitizeShortText(payload.reason, 300) } : {}),
      actorKey: payload.actor.userKey,
      actorName: payload.actor.displayName,
      actorDepartment: payload.actor.department || 'Housekeeping',
      relatedId: targetApprovalId,
    });

    this.commit();
    return {
      movedCount,
      skippedCount,
      movedApproval,
      deletedOldIds,
      sourceSummary,
      targetSummary,
    };
  }

  approveShift(
    reportDateParam: string,
    shiftRaw: unknown,
    actor: HkActorInfo,
    leaderNote?: string,
    targetDateParam?: string
  ): {
    approval: HkPaShiftApproval;
    shiftSummary: HkShiftSummary;
    movedCount: number;
    skippedCount: number;
    deletedOldIds: string[];
  } {
    const shift = sanitizeHkShift(shiftRaw);
    if (!shift) {
      throw new Error('Section shift tidak valid (Pagi, Sore, atau Malam).');
    }
    const now = getHkWitaDateAndTime();
    const sourceDate = sanitizeDateString(reportDateParam, now.hkDate);
    let reportDate = sourceDate;
    let movedCount = 0;
    let skippedCount = 0;
    let deletedOldIds: string[] = [];

    if (typeof targetDateParam === 'string' && targetDateParam.trim() !== '') {
      const cleanedTarget = targetDateParam.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanedTarget)) {
        throw new Error('Tanggal section tujuan tidak valid (format YYYY-MM-DD).');
      }
      if (cleanedTarget !== sourceDate) {
        const moved = this.moveSubmissionsBetweenDates({
          sourceDate,
          sourceShift: shift,
          targetDate: cleanedTarget,
          targetShift: shift,
        });
        movedCount = moved.movedCount;
        skippedCount = moved.skippedCount;
        deletedOldIds = moved.deletedOldIds;
        this.refreshApprovalCounts(sourceDate, shift);
        reportDate = cleanedTarget;
      }
    }

    const summaryBefore = this.computeShiftSummary(reportDate, shift);
    const pendingAreaCount = Math.max(
      0,
      summaryBefore.totalAreas - summaryBefore.submittedCount
    );

    const approvalId = `${reportDate}__${shift}`;
    const cleanNote = sanitizeShortText(leaderNote, 400);
    const approval: HkPaShiftApproval = {
      id: approvalId,
      reportDate,
      shift,
      status: 'approved',
      submittedAreaCount: summaryBefore.submittedCount,
      totalAreaCount: summaryBefore.totalAreas,
      approvedByKey: actor.userKey,
      approvedByName: actor.displayName,
      approvedByDepartment: actor.department || 'Housekeeping',
      approvedAt: now.iso,
      approvedTimeWita: now.hkTimeShort,
      approvedAtLabelWita: now.hkLabel,
      ...(cleanNote ? { leaderNote: cleanNote } : {}),
    };

    const idx = this.state.approvals.findIndex((a) => a.id === approvalId);
    if (idx !== -1) {
      this.state.approvals.splice(idx, 1);
    }
    this.state.approvals.unshift(approval);

    const shiftSummary = this.computeShiftSummary(reportDate, shift);
    const pendingSuffix =
      pendingAreaCount > 0
        ? ` · ${pendingAreaCount} area Pending / Tidak Tuntas`
        : '';
    const moveSuffix =
      reportDate !== sourceDate
        ? ` · dipindahkan dari ${sourceDate} (${movedCount} area${
            skippedCount > 0 ? `, ${skippedCount} dilewati karena sudah ada` : ''
          })`
        : '';

    this.pushHistory({
      category: 'pa_approve',
      action: `Approve ${summaryBefore.shiftLabel}`,
      summary: `${actor.displayName} menyetujui laporan PA ${summaryBefore.shiftShortLabel} tanggal ${reportDate} (${summaryBefore.submittedCount}/${summaryBefore.totalAreas} area${pendingSuffix}${moveSuffix} · ${now.hkTimeShort})`,
      ...(cleanNote ? { reason: cleanNote } : {}),
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: approvalId,
    });

    this.commit();
    return { approval, shiftSummary, movedCount, skippedCount, deletedOldIds };
  }

  reopenShift(
    reportDateParam: string,
    shiftRaw: unknown,
    actor: HkActorInfo,
    reason?: string
  ): { shiftSummary: HkShiftSummary } {
    const shift = sanitizeHkShift(shiftRaw);
    if (!shift) {
      throw new Error('Section shift tidak valid.');
    }
    const now = getHkWitaDateAndTime();
    const reportDate = sanitizeDateString(reportDateParam, now.hkDate);
    const approvalId = `${reportDate}__${shift}`;
    const idx = this.state.approvals.findIndex((a) => a.id === approvalId);
    if (idx === -1) {
      throw new Error('Shift ini belum berstatus Approved.');
    }
    this.state.approvals.splice(idx, 1);
    const shiftSummary = this.computeShiftSummary(reportDate, shift);

    this.pushHistory({
      category: 'pa_reopen',
      action: `Buka Kembali ${shiftSummary.shiftLabel}`,
      summary: `${actor.displayName} membuka kembali approval PA ${shiftSummary.shiftShortLabel} tanggal ${reportDate} ke status Pending Approval`,
      ...(reason ? { reason: sanitizeShortText(reason, 300) } : {}),
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: approvalId,
    });

    this.commit();
    return { shiftSummary };
  }

  // ============================================================================
  // Settings CRUD (Areas & Questions — shared identically across Pagi/Sore/Malam)
  // ============================================================================
  createArea(
    payload: { title?: unknown; initialQuestionLabel?: unknown; photoRequired?: unknown },
    actor: HkActorInfo
  ): HkPaAreaTemplate {
    const title = sanitizeShortText(payload.title, 120);
    if (!title) {
      throw new Error('Nama area PA wajib diisi.');
    }
    const areaId = randomId('pa-area');
    const qLabel =
      sanitizeShortText(payload.initialQuestionLabel, 220) || title;
    const area: HkPaAreaTemplate = {
      id: areaId,
      no: this.state.areas.length + 1,
      title,
      questions: [
        {
          id: randomId(`${areaId}-q`),
          label: qLabel,
          photoRequired:
            typeof payload.photoRequired === 'boolean'
              ? payload.photoRequired
              : true,
        },
      ],
    };
    this.state.areas.push(area);
    this.state.areas = this.state.areas.map((a, idx) => ({ ...a, no: idx + 1 }));

    this.pushHistory({
      category: 'pa_settings',
      action: 'Tambah Area PA',
      summary: `${actor.displayName} menambahkan area "${title}"`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: areaId,
    });

    this.commit();
    return this.state.areas.find((a) => a.id === areaId) || area;
  }

  updateArea(
    areaId: string,
    patch: { title?: unknown; direction?: unknown },
    actor: HkActorInfo
  ): HkPaAreaTemplate {
    const idx = this.state.areas.findIndex((a) => a.id === areaId);
    if (idx === -1) {
      throw new Error('Area PA tidak ditemukan.');
    }
    if (patch.direction === 'up' && idx > 0) {
      const [moved] = this.state.areas.splice(idx, 1);
      this.state.areas.splice(idx - 1, 0, moved);
    } else if (
      patch.direction === 'down' &&
      idx < this.state.areas.length - 1
    ) {
      const [moved] = this.state.areas.splice(idx, 1);
      this.state.areas.splice(idx + 1, 0, moved);
    }
    if (typeof patch.title === 'string') {
      const cleanTitle = sanitizeShortText(patch.title, 120);
      if (!cleanTitle) {
        throw new Error('Nama area PA tidak boleh kosong.');
      }
      const target = this.state.areas.find((a) => a.id === areaId);
      if (target) target.title = cleanTitle;
    }
    this.state.areas = this.state.areas.map((a, i) => ({ ...a, no: i + 1 }));
    const updated = this.state.areas.find((a) => a.id === areaId)!;

    this.pushHistory({
      category: 'pa_settings',
      action: 'Ubah Area PA',
      summary: `${actor.displayName} memperbarui area "${updated.title}"`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: areaId,
    });

    this.commit();
    return updated;
  }

  deleteArea(areaId: string, actor: HkActorInfo): void {
    const idx = this.state.areas.findIndex((a) => a.id === areaId);
    if (idx === -1) {
      throw new Error('Area PA tidak ditemukan.');
    }
    if (this.state.areas.length <= 1) {
      throw new Error('Minimal harus tersisa satu area PA.');
    }
    const [removed] = this.state.areas.splice(idx, 1);
    this.state.areas = this.state.areas.map((a, i) => ({ ...a, no: i + 1 }));

    this.pushHistory({
      category: 'pa_settings',
      action: 'Hapus Area PA',
      summary: `${actor.displayName} menghapus area "${removed.title}"`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: areaId,
    });

    this.commit();
  }

  createQuestion(
    areaId: string,
    payload: {
      label?: unknown;
      type?: unknown;
      required?: unknown;
      photoRequired?: unknown;
      photoMode?: unknown;
      shifts?: unknown;
    },
    actor: HkActorInfo
  ): HkPaQuestionTemplate {
    const area = this.state.areas.find((a) => a.id === areaId);
    if (!area) {
      throw new Error('Area PA tidak ditemukan.');
    }
    const label = sanitizeShortText(payload.label, 220);
    if (!label) {
      throw new Error('Teks pertanyaan wajib diisi.');
    }
    const qType = normalizeHkPaQuestionType(payload.type);
    const fallbackReq =
      typeof payload.photoRequired === 'boolean' ? payload.photoRequired : true;
    const rawPhotoMode = normalizeHkPaPhotoMode(payload.photoMode, fallbackReq);
    const photoMode =
      qType === 'text'
        ? isHkPhotoModeRequiredFlag(rawPhotoMode)
          ? 'required'
          : 'optional'
        : rawPhotoMode;
    let normalizedShifts: HkShiftKey[] = [...HK_SHIFT_KEYS];
    if (payload.shifts !== undefined) {
      if (!Array.isArray(payload.shifts)) {
        throw new Error('Format section shift tidak valid.');
      }
      const valid = payload.shifts.filter(
        (s): s is HkShiftKey => s === 'pagi' || s === 'sore' || s === 'malam'
      );
      if (valid.length === 0) {
        throw new Error(
          'Pilih minimal 1 section shift (Pagi, Sore, atau Malam).'
        );
      }
      normalizedShifts = normalizeHkPaQuestionShifts(valid);
    }
    const question: HkPaQuestionTemplate = {
      id: randomId(`${area.id}-q`),
      label,
      ...(qType === 'text'
        ? {
            type: 'text' as const,
            required:
              typeof payload.required === 'boolean' ? payload.required : true,
          }
        : {}),
      photoRequired: isHkPhotoModeRequiredFlag(photoMode),
      photoMode,
      ...(!isHkAllShiftsSelected(normalizedShifts)
        ? { shifts: normalizedShifts }
        : {}),
    };
    area.questions.push(question);

    this.pushHistory({
      category: 'pa_settings',
      action: `Tambah Pertanyaan · ${area.title}`,
      summary: `${actor.displayName} menambah pertanyaan "${label}" (${qType === 'text' ? 'Isian Teks' : 'Yes/No'} · ${formatHkQuestionShiftsLabel(question.shifts)}) pada ${area.title}`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: question.id,
    });

    this.commit();
    return question;
  }

  updateQuestion(
    areaId: string,
    questionId: string,
    patch: {
      label?: unknown;
      type?: unknown;
      required?: unknown;
      photoRequired?: unknown;
      photoMode?: unknown;
      shifts?: unknown;
    },
    actor: HkActorInfo
  ): HkPaQuestionTemplate {
    const area = this.state.areas.find((a) => a.id === areaId);
    if (!area) {
      throw new Error('Area PA tidak ditemukan.');
    }
    const q = area.questions.find((item) => item.id === questionId);
    if (!q) {
      throw new Error('Pertanyaan PA tidak ditemukan.');
    }
    if (typeof patch.label === 'string') {
      const clean = sanitizeShortText(patch.label, 220);
      if (!clean) {
        throw new Error('Teks pertanyaan tidak boleh kosong.');
      }
      q.label = clean;
    }
    const nextType =
      patch.type !== undefined
        ? normalizeHkPaQuestionType(patch.type)
        : normalizeHkPaQuestionType(q.type);
    if (nextType === 'text') {
      q.type = 'text';
      q.required =
        typeof patch.required === 'boolean'
          ? patch.required
          : q.required !== false;
    } else {
      delete q.type;
      delete q.required;
    }
    if (patch.photoMode !== undefined) {
      const rawMode = normalizeHkPaPhotoMode(patch.photoMode, q.photoRequired);
      const nextMode =
        nextType === 'text'
          ? isHkPhotoModeRequiredFlag(rawMode)
            ? 'required'
            : 'optional'
          : rawMode;
      q.photoMode = nextMode;
      q.photoRequired = isHkPhotoModeRequiredFlag(nextMode);
    } else if (typeof patch.photoRequired === 'boolean') {
      const nextMode = patch.photoRequired ? 'required' : 'optional';
      q.photoMode = nextMode;
      q.photoRequired = patch.photoRequired;
    } else if (nextType === 'text') {
      const normalized = normalizeHkPaPhotoMode(q.photoMode, q.photoRequired);
      const collapsed = isHkPhotoModeRequiredFlag(normalized)
        ? 'required'
        : 'optional';
      q.photoMode = collapsed;
      q.photoRequired = collapsed === 'required';
    }
    if (patch.shifts !== undefined) {
      if (!Array.isArray(patch.shifts)) {
        throw new Error('Format section shift tidak valid.');
      }
      const valid = patch.shifts.filter(
        (s): s is HkShiftKey => s === 'pagi' || s === 'sore' || s === 'malam'
      );
      if (valid.length === 0) {
        throw new Error(
          'Pilih minimal 1 section shift (Pagi, Sore, atau Malam).'
        );
      }
      const normalizedShifts = normalizeHkPaQuestionShifts(valid);
      if (isHkAllShiftsSelected(normalizedShifts)) {
        delete q.shifts;
      } else {
        q.shifts = normalizedShifts;
      }
    }

    this.pushHistory({
      category: 'pa_settings',
      action: `Ubah Pertanyaan · ${area.title}`,
      summary: `${actor.displayName} mengubah pertanyaan "${q.label}" (${formatHkQuestionShiftsLabel(q.shifts)}) pada ${area.title}`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: q.id,
    });

    this.commit();
    return q;
  }

  moveQuestion(
    areaId: string,
    questionId: string,
    direction: 'up' | 'down',
    actor: HkActorInfo
  ): HkPaQuestionTemplate[] {
    const area = this.state.areas.find((a) => a.id === areaId);
    if (!area) {
      throw new Error('Area PA tidak ditemukan.');
    }
    const idx = area.questions.findIndex((q) => q.id === questionId);
    if (idx === -1) {
      throw new Error('Pertanyaan PA tidak ditemukan.');
    }
    if (direction === 'up' && idx > 0) {
      const [moved] = area.questions.splice(idx, 1);
      area.questions.splice(idx - 1, 0, moved);
    } else if (direction === 'down' && idx < area.questions.length - 1) {
      const [moved] = area.questions.splice(idx, 1);
      area.questions.splice(idx + 1, 0, moved);
    }

    this.pushHistory({
      category: 'pa_settings',
      action: `Urutkan Pertanyaan · ${area.title}`,
      summary: `${actor.displayName} mengatur urutan pertanyaan di ${area.title}`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: areaId,
    });

    this.commit();
    return area.questions;
  }

  deleteQuestion(
    areaId: string,
    questionId: string,
    actor: HkActorInfo
  ): void {
    const area = this.state.areas.find((a) => a.id === areaId);
    if (!area) {
      throw new Error('Area PA tidak ditemukan.');
    }
    const idx = area.questions.findIndex((q) => q.id === questionId);
    if (idx === -1) {
      throw new Error('Pertanyaan PA tidak ditemukan.');
    }
    if (area.questions.length <= 1) {
      throw new Error(
        'Setiap area minimal harus memiliki 1 pertanyaan. Hapus area jika tidak lagi digunakan.'
      );
    }
    const [removed] = area.questions.splice(idx, 1);

    this.pushHistory({
      category: 'pa_settings',
      action: `Hapus Pertanyaan · ${area.title}`,
      summary: `${actor.displayName} menghapus pertanyaan "${removed.label}" pada ${area.title}`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: areaId,
    });

    this.commit();
  }

  // ==========================================================================
  // Room Inspection (Checklist, Approval, Delete & Settings CRUD)
  // ==========================================================================

  private ensureRoomSections(): HkRoomSectionTemplate[] {
    if (
      !Array.isArray(this.state.roomSections) ||
      this.state.roomSections.length === 0
    ) {
      this.state.roomSections = cloneDefaultHkRoomSections();
    }
    return this.state.roomSections;
  }

  private ensureRoomInspections(): HkRoomInspectionSubmission[] {
    if (!Array.isArray(this.state.roomInspections)) {
      this.state.roomInspections = [];
    }
    return this.state.roomInspections;
  }

  submitRoomInspection(
    payload: {
      roomNumber?: unknown;
      answers?: Record<
        string,
        {
          status?: unknown;
          remark?: unknown;
          photos?: unknown;
        }
      >;
      photoDataUrl?: unknown;
      photoFileName?: unknown;
    },
    actor: HkActorInfo
  ): {
    inspection: HkRoomInspectionSubmission;
    photosToSave: HkPendingPhotoUpload[];
  } {
    const MAX_PHOTOS_PER_ITEM = 3;
    const sections = this.ensureRoomSections();
    const activeSections = sections.filter((s) => s.questions.length > 0);
    if (activeSections.length === 0) {
      throw new Error('Template pertanyaan Room Inspection masih kosong.');
    }

    const roomNumber = sanitizeShortText(payload.roomNumber, 30);
    if (!roomNumber) {
      throw new Error('Nomor kamar wajib diisi.');
    }

    const rawAnswers =
      payload.answers && typeof payload.answers === 'object'
        ? payload.answers
        : {};
    const answers: Record<string, HkRoomItemAnswer> = {};
    const orderedItems: HkRoomItemAnswer[] = [];
    const photosToSave: HkPendingPhotoUpload[] = [];
    let totalItemPhotos = 0;
    let yesCount = 0;
    let noCount = 0;

    for (const sec of activeSections) {
      for (const q of sec.questions) {
        const inc = rawAnswers[q.id];
        const statusRaw = inc?.status;
        if (statusRaw !== 'yes' && statusRaw !== 'no') {
          throw new Error(
            `Item "${q.label}" (${sec.title}) wajib dipilih Centang (✓) atau No (-).`
          );
        }
        const remark = sanitizeShortText(inc?.remark, 400);
        if (statusRaw === 'no' && !remark) {
          throw new Error(
            `Remark wajib diisi untuk item "${q.label}" (${sec.title}) karena status No / tidak centang.`
          );
        }

        const rawPhotos = Array.isArray(inc?.photos) ? inc.photos : [];
        if (rawPhotos.length > MAX_PHOTOS_PER_ITEM) {
          throw new Error(
            `Maksimal ${MAX_PHOTOS_PER_ITEM} foto untuk item "${q.label}" (${sec.title}).`
          );
        }

        const itemPhotos: HkRoomItemPhoto[] = [];
        for (const ph of rawPhotos) {
          if (!ph || typeof ph !== 'object') continue;
          const phObj = ph as { dataUrl?: unknown; fileName?: unknown };
          const dataUrl =
            typeof phObj.dataUrl === 'string' ? phObj.dataUrl.trim() : '';
          if (!dataUrl) continue;
          const decoded = decodeBase64HkPhotoDataUrl(dataUrl);
          const itemPhotoId = randomId('hkriimg');
          const fileName = sanitizeShortText(phObj.fileName, 140);
          photosToSave.push({
            photoId: itemPhotoId,
            bytes: decoded.bytes,
            base64: decoded.base64,
            mimeType: decoded.mimeType,
          });
          itemPhotos.push({
            photoId: itemPhotoId,
            ...(fileName ? { fileName } : {}),
          });
          totalItemPhotos += 1;
        }

        if (statusRaw === 'no' && itemPhotos.length === 0) {
          throw new Error(
            `Foto wajib diunggah (minimal 1, maks. ${MAX_PHOTOS_PER_ITEM}) untuk item "${q.label}" (${sec.title}) karena status No.`
          );
        }

        if (statusRaw === 'yes') yesCount += 1;
        else noCount += 1;
        const entry: HkRoomItemAnswer = {
          questionId: q.id,
          sectionId: sec.id,
          sectionNoSnapshot: sec.no,
          sectionTitleSnapshot: sec.title,
          questionLabelSnapshot: q.label,
          status: statusRaw,
          ...(remark ? { remark } : {}),
          ...(itemPhotos.length > 0 ? { photos: itemPhotos } : {}),
        };
        answers[q.id] = entry;
        orderedItems.push(entry);
      }
    }

    let photoId = '';
    const photoFileName = sanitizeShortText(payload.photoFileName, 140);
    const photoDataUrl =
      typeof payload.photoDataUrl === 'string'
        ? payload.photoDataUrl.trim()
        : '';
    if (photoDataUrl) {
      const decoded = decodeBase64HkPhotoDataUrl(photoDataUrl);
      photoId = randomId('hkriimg');
      photosToSave.push({
        photoId,
        bytes: decoded.bytes,
        base64: decoded.base64,
        mimeType: decoded.mimeType,
      });
    }

    if (!this.skipDisk && photosToSave.length > 0) {
      fs.mkdirSync(HK_PHOTOS_DIR, { recursive: true });
      for (const p of photosToSave) {
        const dest = this.resolveDiskPhotoPath(p.photoId);
        if (dest) fs.writeFileSync(dest, p.bytes);
      }
    }

    const now = getHkWitaDateAndTime();
    const id = randomId('hkri');
    const inspection: HkRoomInspectionSubmission = {
      id,
      reportDate: now.hkDate,
      roomNumber,
      checkedByKey: actor.userKey,
      checkedByName: actor.displayName,
      checkedByDepartment: actor.department || 'Housekeeping',
      submittedAt: now.iso,
      submittedTimeWita: now.hkTimeShort,
      submittedAtLabelWita: now.hkLabel,
      status: 'pending_approval',
      answers,
      orderedItems,
      yesCount,
      noCount,
      ...(photoId ? { photoId } : {}),
      ...(photoId && photoFileName ? { photoFileName } : {}),
    };

    const list = this.ensureRoomInspections();
    list.unshift(inspection);
    const totalPhotosAll = totalItemPhotos + (photoId ? 1 : 0);

    this.pushHistory({
      category: 'room_submit',
      action: `Submit Room Inspection · Kamar ${roomNumber}`,
      summary: `${actor.displayName} mengisi Room Inspection kamar ${roomNumber} (✓ ${yesCount} · No ${noCount}${totalPhotosAll > 0 ? ` · ${totalPhotosAll} Foto` : ''} · ${now.hkTimeShort})`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: id,
    });

    this.commit();
    return { inspection, photosToSave };
  }

  approveRoomInspection(
    inspectionId: string,
    actor: HkActorInfo,
    leaderNote?: string
  ): HkRoomInspectionSubmission {
    const list = this.ensureRoomInspections();
    const target = list.find((r) => r.id === inspectionId);
    if (!target) {
      throw new Error('Data Room Inspection tidak ditemukan.');
    }
    if (target.status === 'approved') {
      throw new Error(
        `Room Inspection kamar ${target.roomNumber} sudah di-Approve oleh ${target.approvedByName || 'HK Leader'}.`
      );
    }
    const now = getHkWitaDateAndTime();
    const cleanNote = sanitizeShortText(leaderNote, 400);
    target.status = 'approved';
    target.approvedAt = now.iso;
    target.approvedDate = now.hkDate;
    target.approvedTimeWita = now.hkTimeShort;
    target.approvedAtLabelWita = now.hkLabel;
    target.approvedByKey = actor.userKey;
    target.approvedByName = actor.displayName;
    target.approvedByDepartment = actor.department || 'Housekeeping';
    if (cleanNote) {
      target.leaderNote = cleanNote;
    } else {
      delete target.leaderNote;
    }

    this.pushHistory({
      category: 'room_approve',
      action: `Approve Room Inspection · Kamar ${target.roomNumber}`,
      summary: `${actor.displayName} menyetujui Room Inspection kamar ${target.roomNumber} (${target.reportDate} · ${now.hkTimeShort})`,
      ...(cleanNote ? { reason: cleanNote } : {}),
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: target.id,
    });

    this.commit();
    return target;
  }

  reopenRoomInspection(
    inspectionId: string,
    actor: HkActorInfo,
    reason?: string
  ): HkRoomInspectionSubmission {
    const list = this.ensureRoomInspections();
    const target = list.find((r) => r.id === inspectionId);
    if (!target) {
      throw new Error('Data Room Inspection tidak ditemukan.');
    }
    if (target.status !== 'approved') {
      throw new Error('Room Inspection ini belum berstatus Approved.');
    }
    target.status = 'pending_approval';
    delete target.approvedAt;
    delete target.approvedDate;
    delete target.approvedTimeWita;
    delete target.approvedAtLabelWita;
    delete target.approvedByKey;
    delete target.approvedByName;
    delete target.approvedByDepartment;

    this.pushHistory({
      category: 'room_reopen',
      action: `Buka Kembali Room Inspection · Kamar ${target.roomNumber}`,
      summary: `${actor.displayName} mengembalikan Room Inspection kamar ${target.roomNumber} ke status Pending Approval`,
      ...(reason ? { reason: sanitizeShortText(reason, 300) } : {}),
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: target.id,
    });

    this.commit();
    return target;
  }

  deleteRoomInspection(
    inspectionId: string,
    opts: { actor: HkActorInfo; canOverride: boolean; reason?: string }
  ): {
    removed: HkRoomInspectionSubmission;
    deletedPhotoIds: string[];
  } {
    const list = this.ensureRoomInspections();
    const idx = list.findIndex((r) => r.id === inspectionId);
    if (idx === -1) {
      throw new Error('Data Room Inspection tidak ditemukan.');
    }
    const existing = list[idx];
    if (existing.status === 'approved' && !opts.canOverride) {
      throw new Error(
        'Room Inspection sudah di-Approve oleh HK Leader dan tidak dapat dihapus.'
      );
    }
    const isCreator =
      existing.checkedByKey.toLowerCase() === opts.actor.userKey.toLowerCase();
    if (!opts.canOverride && !isCreator) {
      throw new Error(
        'Anda hanya dapat menghapus Room Inspection yang Anda buat sendiri.'
      );
    }

    const [removed] = list.splice(idx, 1);
    const deletedPhotoIds: string[] = [];
    for (const pid of this.collectRoomPhotoIds(removed)) {
      if (!this.isPhotoReferencedElsewhere(pid, removed.id)) {
        deletedPhotoIds.push(pid);
        if (!this.skipDisk) {
          this.deleteDiskPhoto(pid);
        }
      }
    }

    this.pushHistory({
      category: 'room_delete',
      action: `Hapus Room Inspection · Kamar ${removed.roomNumber}`,
      summary: `${opts.actor.displayName} menghapus Room Inspection kamar ${removed.roomNumber} (${removed.reportDate})`,
      ...(opts.reason ? { reason: sanitizeShortText(opts.reason, 300) } : {}),
      actorKey: opts.actor.userKey,
      actorName: opts.actor.displayName,
      actorDepartment: opts.actor.department || 'Housekeeping',
      relatedId: removed.id,
    });

    this.commit();
    return { removed, deletedPhotoIds };
  }

  createRoomSection(
    payload: { title?: unknown; initialQuestionLabel?: unknown },
    actor: HkActorInfo
  ): HkRoomSectionTemplate {
    const sections = this.ensureRoomSections();
    const title = sanitizeShortText(payload.title, 120);
    if (!title) {
      throw new Error('Nama kategori/section Room Inspection wajib diisi.');
    }
    const sectionId = randomId('room-sec');
    const qLabel =
      sanitizeShortText(payload.initialQuestionLabel, 240) || title;
    const section: HkRoomSectionTemplate = {
      id: sectionId,
      no: sections.length + 1,
      title,
      questions: [{ id: randomId(`${sectionId}-q`), label: qLabel }],
    };
    sections.push(section);
    this.state.roomSections = sections.map((s, idx) => ({ ...s, no: idx + 1 }));

    this.pushHistory({
      category: 'room_settings',
      action: 'Tambah Kategori Room Inspection',
      summary: `${actor.displayName} menambahkan kategori "${title}"`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: sectionId,
    });

    this.commit();
    return this.state.roomSections.find((s) => s.id === sectionId) || section;
  }

  updateRoomSection(
    sectionId: string,
    patch: { title?: unknown; direction?: unknown },
    actor: HkActorInfo
  ): HkRoomSectionTemplate {
    const sections = this.ensureRoomSections();
    const idx = sections.findIndex((s) => s.id === sectionId);
    if (idx === -1) {
      throw new Error('Kategori Room Inspection tidak ditemukan.');
    }
    if (patch.direction === 'up' && idx > 0) {
      const [moved] = sections.splice(idx, 1);
      sections.splice(idx - 1, 0, moved);
    } else if (patch.direction === 'down' && idx < sections.length - 1) {
      const [moved] = sections.splice(idx, 1);
      sections.splice(idx + 1, 0, moved);
    }
    if (typeof patch.title === 'string') {
      const cleanTitle = sanitizeShortText(patch.title, 120);
      if (!cleanTitle) {
        throw new Error('Nama kategori Room Inspection tidak boleh kosong.');
      }
      const target = sections.find((s) => s.id === sectionId);
      if (target) target.title = cleanTitle;
    }
    this.state.roomSections = sections.map((s, i) => ({ ...s, no: i + 1 }));
    const updated = this.state.roomSections.find((s) => s.id === sectionId)!;

    this.pushHistory({
      category: 'room_settings',
      action: 'Ubah Kategori Room Inspection',
      summary: `${actor.displayName} memperbarui kategori "${updated.title}"`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: sectionId,
    });

    this.commit();
    return updated;
  }

  deleteRoomSection(sectionId: string, actor: HkActorInfo): void {
    const sections = this.ensureRoomSections();
    const idx = sections.findIndex((s) => s.id === sectionId);
    if (idx === -1) {
      throw new Error('Kategori Room Inspection tidak ditemukan.');
    }
    if (sections.length <= 1) {
      throw new Error('Minimal harus tersisa satu kategori Room Inspection.');
    }
    const [removed] = sections.splice(idx, 1);
    this.state.roomSections = sections.map((s, i) => ({ ...s, no: i + 1 }));

    this.pushHistory({
      category: 'room_settings',
      action: 'Hapus Kategori Room Inspection',
      summary: `${actor.displayName} menghapus kategori "${removed.title}"`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: sectionId,
    });

    this.commit();
  }

  createRoomQuestion(
    sectionId: string,
    payload: { label?: unknown },
    actor: HkActorInfo
  ): HkRoomQuestionTemplate {
    const sections = this.ensureRoomSections();
    const sec = sections.find((s) => s.id === sectionId);
    if (!sec) {
      throw new Error('Kategori Room Inspection tidak ditemukan.');
    }
    const label = sanitizeShortText(payload.label, 240);
    if (!label) {
      throw new Error('Teks pertanyaan Room Inspection wajib diisi.');
    }
    const question: HkRoomQuestionTemplate = {
      id: randomId(`${sec.id}-q`),
      label,
    };
    sec.questions.push(question);

    this.pushHistory({
      category: 'room_settings',
      action: `Tambah Pertanyaan Room · ${sec.title}`,
      summary: `${actor.displayName} menambah pertanyaan "${label}" pada ${sec.title}`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: question.id,
    });

    this.commit();
    return question;
  }

  updateRoomQuestion(
    sectionId: string,
    questionId: string,
    patch: { label?: unknown },
    actor: HkActorInfo
  ): HkRoomQuestionTemplate {
    const sections = this.ensureRoomSections();
    const sec = sections.find((s) => s.id === sectionId);
    if (!sec) {
      throw new Error('Kategori Room Inspection tidak ditemukan.');
    }
    const q = sec.questions.find((item) => item.id === questionId);
    if (!q) {
      throw new Error('Pertanyaan Room Inspection tidak ditemukan.');
    }
    if (typeof patch.label === 'string') {
      const clean = sanitizeShortText(patch.label, 240);
      if (!clean) {
        throw new Error('Teks pertanyaan tidak boleh kosong.');
      }
      q.label = clean;
    }

    this.pushHistory({
      category: 'room_settings',
      action: `Ubah Pertanyaan Room · ${sec.title}`,
      summary: `${actor.displayName} mengubah pertanyaan "${q.label}" pada ${sec.title}`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: q.id,
    });

    this.commit();
    return q;
  }

  moveRoomQuestion(
    sectionId: string,
    questionId: string,
    direction: 'up' | 'down',
    actor: HkActorInfo
  ): HkRoomQuestionTemplate[] {
    const sections = this.ensureRoomSections();
    const sec = sections.find((s) => s.id === sectionId);
    if (!sec) {
      throw new Error('Kategori Room Inspection tidak ditemukan.');
    }
    const idx = sec.questions.findIndex((q) => q.id === questionId);
    if (idx === -1) {
      throw new Error('Pertanyaan Room Inspection tidak ditemukan.');
    }
    if (direction === 'up' && idx > 0) {
      const [moved] = sec.questions.splice(idx, 1);
      sec.questions.splice(idx - 1, 0, moved);
    } else if (direction === 'down' && idx < sec.questions.length - 1) {
      const [moved] = sec.questions.splice(idx, 1);
      sec.questions.splice(idx + 1, 0, moved);
    }

    this.pushHistory({
      category: 'room_settings',
      action: `Urutkan Pertanyaan Room · ${sec.title}`,
      summary: `${actor.displayName} mengatur urutan pertanyaan di ${sec.title}`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: sectionId,
    });

    this.commit();
    return sec.questions;
  }

  deleteRoomQuestion(
    sectionId: string,
    questionId: string,
    actor: HkActorInfo
  ): void {
    const sections = this.ensureRoomSections();
    const sec = sections.find((s) => s.id === sectionId);
    if (!sec) {
      throw new Error('Kategori Room Inspection tidak ditemukan.');
    }
    const idx = sec.questions.findIndex((q) => q.id === questionId);
    if (idx === -1) {
      throw new Error('Pertanyaan Room Inspection tidak ditemukan.');
    }
    if (sec.questions.length <= 1) {
      throw new Error(
        'Setiap kategori minimal harus memiliki 1 pertanyaan. Hapus kategori jika tidak lagi digunakan.'
      );
    }
    const [removed] = sec.questions.splice(idx, 1);

    this.pushHistory({
      category: 'room_settings',
      action: `Hapus Pertanyaan Room · ${sec.title}`,
      summary: `${actor.displayName} menghapus pertanyaan "${removed.label}" pada ${sec.title}`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
      relatedId: sectionId,
    });

    this.commit();
  }

  // ==========================================================================
  // Dedicated HK Google Spreadsheet & Drive Photo Sync
  // ==========================================================================

  private recordSyncOutcome(
    status: 'ok' | 'error',
    message: string,
    spreadsheetName?: string
  ): void {
    const current = sanitizeStoredSheetsSync(this.state.sheetsSync);
    this.state.sheetsSync = {
      ...current,
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: status,
      lastSyncMessage: message.slice(0, 300),
      lastSyncedSpreadsheetName:
        spreadsheetName || current.lastSyncedSpreadsheetName,
    };
    this.commit();
  }

  updateSheetsSyncConfig(
    input: {
      enabled?: boolean;
      scriptUrl?: string;
      scriptSecret?: string;
      clearSecret?: boolean;
    },
    actor: HkActorInfo
  ): SheetsSyncPublicConfig {
    const current = sanitizeStoredSheetsSync(this.state.sheetsSync);
    const nextUrl =
      input.scriptUrl !== undefined
        ? input.scriptUrl.trim()
          ? validateGoogleAppsScriptUrl(input.scriptUrl).toString()
          : ''
        : current.scriptUrl;
    const nextEnabled =
      typeof input.enabled === 'boolean'
        ? input.enabled && Boolean(nextUrl)
        : current.enabled && Boolean(nextUrl);

    if (input.enabled === true && !nextUrl) {
      throw new Error(
        'Isi URL Web App Google Apps Script (/exec) terlebih dahulu sebelum mengaktifkan Auto-Sync.'
      );
    }

    let nextSecret = current.scriptSecret;
    if (input.clearSecret) {
      nextSecret = '';
    } else if (
      typeof input.scriptSecret === 'string' &&
      input.scriptSecret.trim()
    ) {
      nextSecret = input.scriptSecret.trim().slice(0, 120);
    }

    this.state.sheetsSync = {
      ...current,
      enabled: nextEnabled,
      scriptUrl: nextUrl,
      scriptSecret: nextSecret,
    };

    this.pushHistory({
      category: 'sheets_sync',
      action: 'Update Pengaturan Spreadsheet HK',
      summary: `${actor.displayName} memperbarui konfigurasi Google Spreadsheet HK (${nextEnabled ? 'Auto-Sync Aktif' : 'Manual'}).`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'Housekeeping',
    });

    this.commit();
    return toPublicSheetsSync(this.state.sheetsSync);
  }

  async testGoogleSheetsConnection(override?: {
    scriptUrl?: string;
    scriptSecret?: string;
  }): Promise<{ message: string; spreadsheetName?: string }> {
    const current = sanitizeStoredSheetsSync(this.state.sheetsSync);
    const scriptUrl =
      override?.scriptUrl !== undefined && override.scriptUrl.trim()
        ? validateGoogleAppsScriptUrl(override.scriptUrl).toString()
        : current.scriptUrl;
    const scriptSecret =
      override?.scriptSecret !== undefined && override.scriptSecret.trim()
        ? override.scriptSecret.trim()
        : current.scriptSecret;

    if (!scriptUrl) {
      throw new Error('URL Web App Google Apps Script HK belum diisi.');
    }

    try {
      const resp = await callGoogleAppsScript({
        scriptUrl,
        scriptSecret,
        action: 'ping',
        payload: {},
      });
      const sheetName =
        typeof resp.spreadsheetName === 'string'
          ? resp.spreadsheetName
          : 'Spreadsheet HK';
      const msg = `Terhubung ke ${sheetName}.`;
      this.recordSyncOutcome('ok', msg, sheetName);
      return { message: msg, spreadsheetName: sheetName };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menghubungi Google Apps Script HK.';
      this.recordSyncOutcome('error', msg);
      throw new Error(msg);
    }
  }

  private async buildSyncPayload(
    photoLoader?: (photoId: string) => Promise<string | null>
  ): Promise<Record<string, unknown>> {
    const areasList = this.state.areas.map((a) => ({
      ...a,
      questions: a.questions.map((q) => ({ ...q })),
    }));
    const submissionsList = this.state.submissions.slice(0, 400);
    const photosById: Record<string, string> = {};

    const resolvePhotoBase64 = async (photoId: string): Promise<string | null> => {
      if (photoLoader) {
        return photoLoader(photoId);
      }
      if (!this.skipDisk) {
        const bytes = this.readDiskPhoto(photoId);
        if (bytes) {
          return encodeBytesToBase64(bytes);
        }
      }
      return null;
    };

    // Upload up to 12 photos that have not been uploaded to Google Drive yet per sync cycle
    const MAX_PHOTOS_PER_SYNC = 12;
    let queuedCount = 0;
    for (const sub of submissionsList) {
      if (queuedCount >= MAX_PHOTOS_PER_SYNC) break;
      for (const ans of Object.values(sub.answers || {})) {
        if (queuedCount >= MAX_PHOTOS_PER_SYNC) break;
        if (
          ans?.photoId &&
          !ans.driveFileId &&
          !photosById[ans.photoId]
        ) {
          const b64 = await resolvePhotoBase64(ans.photoId);
          if (b64) {
            photosById[ans.photoId] = b64;
            queuedCount += 1;
          }
        }
      }
    }

    const roomSectionsList = this.ensureRoomSections().map((sec) => ({
      ...sec,
      questions: sec.questions.map((q) => ({ ...q })),
    }));
    const roomInspectionsList = this.ensureRoomInspections().slice(0, 400);
    for (const ri of roomInspectionsList) {
      if (queuedCount >= MAX_PHOTOS_PER_SYNC) break;
      if (ri.photoId && !ri.driveFileId && !photosById[ri.photoId]) {
        const b64 = await resolvePhotoBase64(ri.photoId);
        if (b64) {
          photosById[ri.photoId] = b64;
          queuedCount += 1;
        }
      }
      const items = Array.isArray(ri.orderedItems) && ri.orderedItems.length > 0
        ? ri.orderedItems
        : Object.values(ri.answers || {});
      for (const it of items) {
        if (queuedCount >= MAX_PHOTOS_PER_SYNC) break;
        if (!Array.isArray(it?.photos)) continue;
        for (const ph of it.photos) {
          if (queuedCount >= MAX_PHOTOS_PER_SYNC) break;
          if (ph?.photoId && !ph.driveFileId && !photosById[ph.photoId]) {
            const b64 = await resolvePhotoBase64(ph.photoId);
            if (b64) {
              photosById[ph.photoId] = b64;
              queuedCount += 1;
            }
          }
        }
      }
    }

    return {
      app: 'HK',
      exportedAt: new Date().toISOString(),
      areas: areasList,
      submissions: submissionsList,
      approvals: this.state.approvals.slice(0, 300),
      roomSections: roomSectionsList,
      roomInspections: roomInspectionsList,
      history: this.state.history.slice(0, 150),
      photosById,
      meta: {
        id: 'hk-meta-active',
        updatedAt: new Date().toISOString(),
        totalSubmissions: this.state.submissions.length,
        totalApprovals: this.state.approvals.length,
        totalAreas: areasList.length,
        totalRoomInspections: this.ensureRoomInspections().length,
        totalRoomSections: roomSectionsList.length,
        areas: areasList,
        roomSections: roomSectionsList,
      },
    };
  }

  private applyUploadedDrivePhotos(rawPayload: unknown): void {
    if (!rawPayload || typeof rawPayload !== 'object') return;
    const uploaded = (
      rawPayload as {
        uploadedDrivePhotos?: Record<
          string,
          { driveFileId?: string; driveUrl?: string }
        >;
      }
    ).uploadedDrivePhotos;
    if (!uploaded || typeof uploaded !== 'object') return;

    let mutated = false;
    for (const sub of this.state.submissions) {
      for (const ans of Object.values(sub.answers || {})) {
        if (!ans?.photoId) continue;
        const meta = uploaded[ans.photoId];
        if (meta?.driveFileId && ans.driveFileId !== meta.driveFileId) {
          ans.driveFileId = String(meta.driveFileId);
          if (meta.driveUrl) {
            ans.driveUrl = String(meta.driveUrl);
          }
          mutated = true;
        }
      }
    }
    for (const ri of this.ensureRoomInspections()) {
      if (ri.photoId) {
        const meta = uploaded[ri.photoId];
        if (meta?.driveFileId && ri.driveFileId !== meta.driveFileId) {
          ri.driveFileId = String(meta.driveFileId);
          if (meta.driveUrl) {
            ri.driveUrl = String(meta.driveUrl);
          }
          mutated = true;
        }
      }
      const applyItemPhotos = (it?: HkRoomItemAnswer) => {
        if (!it || !Array.isArray(it.photos)) return;
        for (const ph of it.photos) {
          if (!ph?.photoId) continue;
          const meta = uploaded[ph.photoId];
          if (meta?.driveFileId && ph.driveFileId !== meta.driveFileId) {
            ph.driveFileId = String(meta.driveFileId);
            if (meta.driveUrl) {
              ph.driveUrl = String(meta.driveUrl);
            }
            mutated = true;
          }
        }
      };
      for (const it of Object.values(ri.answers || {})) {
        applyItemPhotos(it);
      }
      for (const it of ri.orderedItems || []) {
        applyItemPhotos(it);
      }
    }
    if (mutated) {
      this.commit();
    }
  }

  async syncToGoogleSheetsNow(
    actor: HkActorInfo,
    photoLoader?: (photoId: string) => Promise<string | null>
  ): Promise<{
    message: string;
    spreadsheetName?: string;
  }> {
    const cfg = sanitizeStoredSheetsSync(this.state.sheetsSync);
    if (!cfg.scriptUrl) {
      throw new Error(
        'URL Web App Google Apps Script HK belum dikonfigurasi.'
      );
    }

    try {
      const syncPayload = await this.buildSyncPayload(photoLoader);
      const resp = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_all',
        payload: syncPayload,
        timeoutMs: 35000,
      });

      this.applyUploadedDrivePhotos(resp.payload);

      const sheetName =
        typeof resp.spreadsheetName === 'string'
          ? resp.spreadsheetName
          : cfg.lastSyncedSpreadsheetName || 'Spreadsheet HK';
      const syncedSubCount =
        typeof resp.syncedCounts?.HkPaSubmissions === 'number'
          ? resp.syncedCounts.HkPaSubmissions
          : this.state.submissions.length;
      const msg = `Data HK PA berhasil disinkronkan (${syncedSubCount} entri checklist) ke ${sheetName}.`;

      this.pushHistory({
        category: 'sheets_sync',
        action: 'Sinkronisasi Manual ke Spreadsheet HK',
        summary: `${actor.displayName} menyinkronkan ${this.state.submissions.length} entri HK PA ke ${sheetName}.`,
        actorKey: actor.userKey,
        actorName: actor.displayName,
        actorDepartment: actor.department || 'Housekeeping',
      });

      this.recordSyncOutcome('ok', msg, sheetName);
      return { message: msg, spreadsheetName: sheetName };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal sinkronisasi ke Spreadsheet HK.';
      this.recordSyncOutcome('error', msg);
      throw new Error(msg);
    }
  }

  async autoSyncToGoogleSheetsIfEnabled(
    photoLoader?: (photoId: string) => Promise<string | null>
  ): Promise<void> {
    const cfg = sanitizeStoredSheetsSync(this.state.sheetsSync);
    if (!cfg.enabled || !cfg.scriptUrl) return;
    try {
      const syncPayload = await this.buildSyncPayload(photoLoader);
      const resp = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_all',
        payload: syncPayload,
        timeoutMs: 30000,
      });
      this.applyUploadedDrivePhotos(resp.payload);
      const sheetName =
        typeof resp.spreadsheetName === 'string'
          ? resp.spreadsheetName
          : cfg.lastSyncedSpreadsheetName;
      this.recordSyncOutcome('ok', 'Auto-sync HK PA berhasil.', sheetName);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Auto-sync HK PA gagal.';
      this.recordSyncOutcome('error', msg);
    }
  }

  async syncDeletionToSheetsIfEnabled(submissionId: string): Promise<void> {
    const cfg = sanitizeStoredSheetsSync(this.state.sheetsSync);
    if (!cfg.enabled || !cfg.scriptUrl || !submissionId) return;
    try {
      await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'delete_submission',
        payload: { id: submissionId },
      });
    } catch {
      // Non-fatal
    }
  }

  async syncRoomDeletionToSheetsIfEnabled(inspectionId: string): Promise<void> {
    const cfg = sanitizeStoredSheetsSync(this.state.sheetsSync);
    if (!cfg.enabled || !cfg.scriptUrl || !inspectionId) return;
    try {
      await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'delete_room_inspection',
        payload: { id: inspectionId },
      });
    } catch {
      // Non-fatal
    }
  }

  async pullFromGoogleSheets(actor: HkActorInfo): Promise<{
    message: string;
    spreadsheetName?: string;
  }> {
    const cfg = sanitizeStoredSheetsSync(this.state.sheetsSync);
    if (!cfg.scriptUrl) {
      throw new Error(
        'URL Web App Google Apps Script HK belum dikonfigurasi.'
      );
    }

    try {
      const resp = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'fetch_all',
        payload: {},
      });
      const remoteData = (
        resp.payload && typeof resp.payload === 'object' ? resp.payload : resp
      ) as {
        areas?: HkPaAreaTemplate[];
        submissions?: HkPaAreaSubmission[];
        approvals?: HkPaShiftApproval[];
        roomSections?: HkRoomSectionTemplate[];
        roomInspections?: HkRoomInspectionSubmission[];
        history?: HkHistoryEntry[];
      };

      const nextAreas =
        Array.isArray(remoteData.areas) && remoteData.areas.length > 0
          ? normalizeAreas(remoteData.areas)
          : this.state.areas;

      const remoteSubs = Array.isArray(remoteData.submissions)
        ? remoteData.submissions.filter(
            (s): s is HkPaAreaSubmission =>
              Boolean(
                s &&
                  typeof s === 'object' &&
                  typeof s.id === 'string' &&
                  typeof s.reportDate === 'string' &&
                  sanitizeHkShift(s.shift)
              )
          )
        : this.state.submissions;

      const remoteApprovals = Array.isArray(remoteData.approvals)
        ? remoteData.approvals.filter(
            (a): a is HkPaShiftApproval =>
              Boolean(
                a &&
                  typeof a === 'object' &&
                  typeof a.id === 'string' &&
                  typeof a.reportDate === 'string' &&
                  sanitizeHkShift(a.shift)
              )
          )
        : this.state.approvals;

      const nextRoomSections =
        Array.isArray(remoteData.roomSections) &&
        remoteData.roomSections.length > 0
          ? normalizeRoomSections(remoteData.roomSections)
          : this.ensureRoomSections();

      const nextRoomInspections = Array.isArray(remoteData.roomInspections)
        ? normalizeRoomInspections(remoteData.roomInspections)
        : this.ensureRoomInspections();

      const remoteHistory = Array.isArray(remoteData.history)
        ? remoteData.history.filter(
            (h): h is HkHistoryEntry =>
              Boolean(h && typeof h === 'object' && typeof h.id === 'string')
          )
        : this.state.history;

      this.state.areas = nextAreas;
      this.state.submissions = remoteSubs
        .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''))
        .slice(0, MAX_SUBMISSIONS);
      this.state.approvals = remoteApprovals
        .sort((a, b) => (b.approvedAt || '').localeCompare(a.approvedAt || ''))
        .slice(0, MAX_APPROVALS);
      this.state.roomSections = nextRoomSections;
      this.state.roomInspections = nextRoomInspections;
      this.state.history = remoteHistory.slice(0, MAX_HISTORY_ENTRIES);

      const sheetName =
        typeof resp.spreadsheetName === 'string'
          ? resp.spreadsheetName
          : cfg.lastSyncedSpreadsheetName || 'Spreadsheet HK';
      const msg = `Data HK (PA: ${this.state.submissions.length}, Room: ${this.state.roomInspections.length}) berhasil dipulihkan dari ${sheetName}.`;

      this.pushHistory({
        category: 'sheets_sync',
        action: 'Pulihkan Data dari Spreadsheet HK',
        summary: `${actor.displayName} memulihkan data HK PA dari ${sheetName}.`,
        actorKey: actor.userKey,
        actorName: actor.displayName,
        actorDepartment: actor.department || 'Housekeeping',
      });

      this.recordSyncOutcome('ok', msg, sheetName);
      return { message: msg, spreadsheetName: sheetName };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal memulihkan data dari Spreadsheet HK.';
      this.recordSyncOutcome('error', msg);
      throw new Error(msg);
    }
  }
}

export const hkStore = IS_CLOUDFLARE_RUNTIME
  ? (undefined as unknown as HkStore)
  : new HkStore();
