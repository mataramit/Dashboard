import fs from 'fs';
import path from 'path';
import {
  MOD_SECTIONS_TEMPLATE,
  normalizeModPhotoConditionMode,
  resolveModPhotoRequirement,
  type ModPhotoConditionMode,
  type ModQuestionTemplate,
  type ModQuestionType,
  type ModSectionTemplate,
  type ModSubSectionTemplate,
  type ModVerificationType,
} from '../src/data/modTemplate.ts';
import {
  evaluateModActiveWindow,
  normalizeModDayOffset,
  normalizeModHHMM,
  type ModScheduleEntry,
} from '../src/utils/modScheduleUtils.ts';
import {
  callGoogleAppsScript,
  sanitizeStoredSheetsSync,
  toPublicSheetsSync,
  validateGoogleAppsScriptUrl,
  type SheetsSyncPublicConfig,
  type SheetsSyncStoredConfig,
} from './appsScriptSync.ts';

export type { ModScheduleEntry };

export const DEFAULT_MOD_SHEETS_URL =
  'https://script.google.com/macros/s/AKfycby2hfJVhPnNcDwIj2ic_FegI56hMHcYZQom_n-Hb7UyqghaaPbbs_bRTYvEW_RhvjKN/exec';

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
  qrToken?: string;
  qrVersion: number;
  referenceImageUrl?: string;
  referenceImageFileId?: string;
  referenceImageFileName?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ModPublicTargetConfig {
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

export interface ModAnswerEntry {
  yesNo?: 'yes' | 'no' | null;
  remark?: string;
  textValue?: string;
  photoUrl?: string;
  photoFileName?: string;
  photoDriveFileId?: string;
}

export interface ModSubSectionSubmission {
  id: string; // `${reportDate}__${subSectionId}`
  reportDate: string; // YYYY-MM-DD WITA
  sectionId: string;
  subSectionId: string;
  subNo: number;
  status: 'done';
  staffKey: string;
  staffName: string;
  staffDepartment: string;
  submittedAt: string; // ISO UTC
  submittedTimeWita: string; // HH:mm WITA
  verifiedAt: string; // ISO UTC
  verificationMethod: ModVerificationType;
  verificationSummary: string;
  answers: Record<string, ModAnswerEntry>;
}

export interface ModPendingVerification {
  token: string;
  actorKey: string;
  subSectionId: string;
  method: ModVerificationType;
  verifiedAt: string;
  expiresAt: number;
  summary: string;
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

export interface ModDatabaseState {
  sections?: ModSectionTemplate[];
  targets: Record<string, ModTargetConfig>;
  schedules?: ModScheduleEntry[];
  submissions: ModSubSectionSubmission[];
  history: ModHistoryEntry[];
  pendingVerifications?: ModPendingVerification[];
  sheetsSync?: SheetsSyncStoredConfig;
}

export interface ModActorInfo {
  userKey: string;
  displayName: string;
  department: string;
}

export interface ModSnapshot {
  todayDate: string;
  selectedDate: string;
  currentTimeWita: string;
  sections: ModSectionTemplate[];
  targets: Record<string, ModPublicTargetConfig>;
  schedules: ModScheduleEntry[];
  scheduleForSelectedDate: ModScheduleEntry | null;
  submissions: ModSubSectionSubmission[];
  reportSubmissions: ModSubSectionSubmission[];
  history: ModHistoryEntry[];
  sheetsSync: SheetsSyncPublicConfig | null;
}

interface ModStoreOptions {
  skipDisk?: boolean;
  initialState?: ModDatabaseState | null;
  onChange?: (state: ModDatabaseState) => void;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const MOD_DB_FILE = path.join(DATA_DIR, 'mod-db.json');
const MAX_SUBMISSIONS = 4000;
const MAX_HISTORY_ENTRIES = 1500;
const MAX_PENDING_VERIFICATIONS = 150;
const VERIFICATION_TTL_MS = 45 * 60 * 1000;

function randomId(prefix: string): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${raw}`;
}

export function generateModQrToken(subNo: number): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.toUpperCase();
  return `ASTON-MOD-${String(subNo).padStart(2, '0')}-${raw}`;
}

export function getWitaDateAndTime(date: Date = new Date()): {
  modDate: string;
  modTimeFull: string;
  modTimeShort: string;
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
  return {
    modDate: `${year}-${month}-${day}`,
    modTimeFull: `${hh}:${mm}:${ss}`,
    modTimeShort: `${hh}:${mm}`,
    iso: date.toISOString(),
  };
}

function sanitizeDateString(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return fallback;
  return trimmed;
}

function sanitizeVerificationType(raw: unknown, fallback: ModVerificationType): ModVerificationType {
  if (raw === 'photo' || raw === 'code' || raw === 'qr' || raw === 'none') return raw;
  return fallback;
}

function sanitizeQuestionType(raw: unknown, fallback: ModQuestionType = 'yes_no'): ModQuestionType {
  if (raw === 'yes_no' || raw === 'text' || raw === 'photo') return raw;
  return fallback;
}

function sanitizeShortText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

const MAX_INLINE_IMAGE_URL_LEN = 180_000;
const INLINE_IMAGE_PLACEHOLDER = '[Foto Tersimpan di Dashboard]';

function sanitizeMediaUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed.length <= MAX_INLINE_IMAGE_URL_LEN ? trimmed : '';
  }
  const bounded = trimmed.slice(0, 600);
  if (
    bounded.startsWith('/uploads/') ||
    bounded.startsWith('/api/signage/gdrive/')
  ) {
    return bounded;
  }
  try {
    const parsed = new URL(bounded);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return bounded;
    }
  } catch {
    return '';
  }
  return '';
}

function cloneDefaultSections(): ModSectionTemplate[] {
  return MOD_SECTIONS_TEMPLATE.map((sec) => ({
    ...sec,
    subSections: sec.subSections.map((sub) => ({
      ...sub,
      questions: sub.questions.map((q) => ({ ...q })),
    })),
  }));
}

function normalizeSections(rawSections: unknown): ModSectionTemplate[] {
  if (!Array.isArray(rawSections) || rawSections.length === 0) {
    return cloneDefaultSections();
  }

  const normalized: ModSectionTemplate[] = [];
  const usedSectionIds = new Set<string>();
  const usedSubIds = new Set<string>();

  for (let i = 0; i < rawSections.length; i += 1) {
    const rawSec = rawSections[i] as Partial<ModSectionTemplate> | null;
    if (!rawSec || typeof rawSec !== 'object') continue;
    const title = sanitizeShortText(rawSec.title, 160);
    if (!title) continue;
    let secId = sanitizeShortText(rawSec.id, 80) || randomId('sec');
    if (usedSectionIds.has(secId)) {
      secId = randomId('sec');
    }
    usedSectionIds.add(secId);

    const rawSubs = Array.isArray(rawSec.subSections) ? rawSec.subSections : [];
    const subSections: ModSubSectionTemplate[] = [];

    for (let j = 0; j < rawSubs.length; j += 1) {
      const rawSub = rawSubs[j] as Partial<ModSubSectionTemplate> | null;
      if (!rawSub || typeof rawSub !== 'object') continue;
      const subTitle = sanitizeShortText(rawSub.title, 200);
      if (!subTitle) continue;
      let subId = sanitizeShortText(rawSub.id, 80) || randomId('sub');
      if (usedSubIds.has(subId)) {
        subId = randomId('sub');
      }
      usedSubIds.add(subId);

      const subNo =
        Number.isFinite(Number(rawSub.no)) && Number(rawSub.no) >= 1
          ? Math.floor(Number(rawSub.no))
          : subSections.length + 1;
      const pdfHeaderNo =
        rawSub.pdfHeaderNo !== undefined &&
        Number.isFinite(Number(rawSub.pdfHeaderNo)) &&
        Number(rawSub.pdfHeaderNo) >= 1
          ? Math.floor(Number(rawSub.pdfHeaderNo))
          : undefined;

      const rawQuestions = Array.isArray(rawSub.questions) ? rawSub.questions : [];
      const usedQIds = new Set<string>();
      const questions: ModQuestionTemplate[] = [];
      for (const rawQ of rawQuestions) {
        if (!rawQ || typeof rawQ !== 'object') continue;
        const label = sanitizeShortText((rawQ as Partial<ModQuestionTemplate>).label, 400);
        if (!label) continue;
        let qId = sanitizeShortText((rawQ as Partial<ModQuestionTemplate>).id, 90) || randomId('q');
        if (usedQIds.has(qId)) {
          qId = randomId('q');
        }
        usedQIds.add(qId);
        const type = sanitizeQuestionType((rawQ as Partial<ModQuestionTemplate>).type, 'yes_no');
        const maxSizeRaw = Number((rawQ as Partial<ModQuestionTemplate>).maxSizeMb);
        const maxSizeMb =
          type === 'photo'
            ? Number.isFinite(maxSizeRaw) && maxSizeRaw >= 1 && maxSizeRaw <= 50
              ? Math.floor(maxSizeRaw)
              : 10
            : undefined;
        const rawObj = rawQ as Partial<ModQuestionTemplate>;
        const photoConditionMode =
          type === 'photo'
            ? normalizeModPhotoConditionMode(rawObj.photoConditionMode, Boolean(rawObj.required))
            : undefined;
        const photoDependsOnQuestionId =
          type === 'photo' &&
          photoConditionMode &&
          photoConditionMode !== 'always_optional' &&
          photoConditionMode !== 'always_required'
            ? sanitizeShortText(rawObj.photoDependsOnQuestionId, 90) || undefined
            : undefined;
        const resolvedRequired =
          type === 'photo'
            ? photoConditionMode === 'always_required'
            : Boolean(rawObj.required);
        questions.push({
          id: qId,
          label,
          type,
          ...(maxSizeMb ? { maxSizeMb } : {}),
          required: resolvedRequired,
          ...(photoConditionMode ? { photoConditionMode } : {}),
          ...(photoDependsOnQuestionId ? { photoDependsOnQuestionId } : {}),
        });
      }

      subSections.push({
        id: subId,
        no: subNo,
        ...(pdfHeaderNo ? { pdfHeaderNo } : {}),
        sectionId: secId,
        title: subTitle,
        pdfTitle: sanitizeShortText(rawSub.pdfTitle, 200) || subTitle,
        instruction: sanitizeShortText(rawSub.instruction, 600),
        defaultVerificationType: sanitizeVerificationType(
          rawSub.defaultVerificationType,
          'photo'
        ),
        defaultTargetLabel:
          sanitizeShortText(rawSub.defaultTargetLabel, 140) || subTitle,
        defaultTargetDescription:
          sanitizeShortText(rawSub.defaultTargetDescription, 500) ||
          `Arahkan kamera belakang ke area ${subTitle}.`,
        ...(sanitizeShortText(rawSub.defaultExpectedCode, 80)
          ? { defaultExpectedCode: sanitizeShortText(rawSub.defaultExpectedCode, 80) }
          : {}),
        ...(rawSub.defaultActiveDayOffset === 1 ? { defaultActiveDayOffset: 1 as const } : {}),
        ...(normalizeModHHMM(rawSub.defaultActiveStartTime)
          ? { defaultActiveStartTime: normalizeModHHMM(rawSub.defaultActiveStartTime) }
          : {}),
        ...(normalizeModHHMM(rawSub.defaultActiveEndTime)
          ? { defaultActiveEndTime: normalizeModHHMM(rawSub.defaultActiveEndTime) }
          : {}),
        questions,
      });
    }

    normalized.push({
      id: secId,
      order:
        Number.isFinite(Number(rawSec.order)) && Number(rawSec.order) >= 1
          ? Math.floor(Number(rawSec.order))
          : normalized.length + 1,
      title,
      subSections,
    });
  }

  if (normalized.length === 0) {
    return cloneDefaultSections();
  }

  normalized.sort((a, b) => a.order - b.order);
  normalized.forEach((sec, idx) => {
    sec.order = idx + 1;
  });

  return normalized;
}

function buildDefaultTargetForSub(
  sub: ModSubSectionTemplate,
  now: string
): ModTargetConfig {
  return {
    subSectionId: sub.id,
    subNo: sub.no,
    sectionId: sub.sectionId,
    verificationType: sub.defaultVerificationType,
    targetLabel: sub.defaultTargetLabel,
    targetDescription: sub.defaultTargetDescription,
    expectedCode: sub.defaultExpectedCode || '',
    activeDayOffset: normalizeModDayOffset(sub.defaultActiveDayOffset),
    activeStartTime: normalizeModHHMM(sub.defaultActiveStartTime),
    activeEndTime: normalizeModHHMM(sub.defaultActiveEndTime),
    qrToken:
      sub.defaultVerificationType === 'qr'
        ? generateModQrToken(sub.no)
        : undefined,
    qrVersion: 1,
    referenceImageUrl: '',
    updatedAt: now,
    updatedBy: 'Sistem',
  };
}

function createDefaultTargets(
  now: string,
  sections: ModSectionTemplate[]
): Record<string, ModTargetConfig> {
  const targets: Record<string, ModTargetConfig> = {};
  for (const sec of sections) {
    for (const sub of sec.subSections) {
      targets[sub.id] = buildDefaultTargetForSub(sub, now);
    }
  }
  return targets;
}

function normalizeSchedules(rawSchedules: unknown): ModScheduleEntry[] {
  if (!Array.isArray(rawSchedules)) return [];
  const byDate = new Map<string, ModScheduleEntry>();
  for (const item of rawSchedules) {
    if (!item || typeof item !== 'object') continue;
    const date = sanitizeDateString((item as Partial<ModScheduleEntry>).date, '');
    const assignedUserKey = sanitizeShortText(
      (item as Partial<ModScheduleEntry>).assignedUserKey,
      160
    );
    const assignedUserName = sanitizeShortText(
      (item as Partial<ModScheduleEntry>).assignedUserName,
      120
    );
    if (!date || !assignedUserKey || !assignedUserName) continue;
    byDate.set(date, {
      date,
      assignedUserKey,
      assignedUserName,
      assignedDepartment:
        sanitizeShortText((item as Partial<ModScheduleEntry>).assignedDepartment, 100) ||
        '-',
      updatedAt:
        typeof (item as Partial<ModScheduleEntry>).updatedAt === 'string' &&
        (item as Partial<ModScheduleEntry>).updatedAt
          ? String((item as Partial<ModScheduleEntry>).updatedAt)
          : new Date().toISOString(),
      updatedBy:
        sanitizeShortText((item as Partial<ModScheduleEntry>).updatedBy, 100) || 'Admin',
    });
  }
  return Array.from(byDate.values())
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 400);
}

function createSeedState(): ModDatabaseState {
  const now = new Date().toISOString();
  const sections = cloneDefaultSections();
  return {
    sections,
    targets: createDefaultTargets(now, sections),
    schedules: [],
    submissions: [],
    history: [],
    pendingVerifications: [],
    sheetsSync: {
      enabled: true,
      scriptUrl: DEFAULT_MOD_SHEETS_URL,
      scriptSecret: '',
    },
  };
}

const IS_CLOUDFLARE_RUNTIME =
  typeof (globalThis as Record<string, unknown>).WebSocketPair !== 'undefined' ||
  (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers');

export class ModStore {
  private state: ModDatabaseState;
  private skipDisk: boolean;
  private onChange?: (state: ModDatabaseState) => void;

  constructor(options: ModStoreOptions = {}) {
    this.skipDisk = Boolean(options.skipDisk) || IS_CLOUDFLARE_RUNTIME;
    this.onChange = options.onChange;
    this.state = options.initialState
      ? this.normalizeState(options.initialState)
      : this.loadFromDisk();
  }

  private normalizeState(raw: ModDatabaseState): ModDatabaseState {
    const now = new Date().toISOString();
    const sections = normalizeSections(raw?.sections);
    const defaults = createDefaultTargets(now, sections);
    const mergedTargets: Record<string, ModTargetConfig> = {};
    const rawTargets = raw?.targets && typeof raw.targets === 'object' ? raw.targets : {};

    for (const [subId, def] of Object.entries(defaults)) {
      const existing = rawTargets[subId];
      if (existing && typeof existing === 'object') {
        const verificationType = sanitizeVerificationType(
          existing.verificationType,
          def.verificationType
        );
        mergedTargets[subId] = {
          subSectionId: subId,
          subNo: def.subNo,
          sectionId: def.sectionId,
          verificationType,
          targetLabel:
            sanitizeShortText(existing.targetLabel, 140) || def.targetLabel,
          targetDescription:
            sanitizeShortText(existing.targetDescription, 500) ||
            def.targetDescription,
          expectedCode: sanitizeShortText(
            existing.expectedCode ?? def.expectedCode,
            80
          ),
          activeDayOffset:
            existing.activeDayOffset !== undefined
              ? normalizeModDayOffset(existing.activeDayOffset)
              : normalizeModDayOffset(def.activeDayOffset),
          activeStartTime: normalizeModHHMM(
            existing.activeStartTime ?? def.activeStartTime
          ),
          activeEndTime: normalizeModHHMM(
            existing.activeEndTime ?? def.activeEndTime
          ),
          qrToken:
            sanitizeShortText(existing.qrToken, 120) ||
            (verificationType === 'qr' ? generateModQrToken(def.subNo) : undefined),
          qrVersion:
            Number.isFinite(Number(existing.qrVersion)) &&
            Number(existing.qrVersion) >= 1
              ? Number(existing.qrVersion)
              : 1,
          referenceImageUrl: sanitizeMediaUrl(existing.referenceImageUrl),
          referenceImageFileId: sanitizeShortText(existing.referenceImageFileId, 160),
          referenceImageFileName: sanitizeShortText(
            existing.referenceImageFileName,
            160
          ),
          updatedAt:
            typeof existing.updatedAt === 'string' && existing.updatedAt
              ? existing.updatedAt
              : now,
          updatedBy:
            sanitizeShortText(existing.updatedBy, 100) || 'Admin',
        };
      } else {
        mergedTargets[subId] = def;
      }
    }

    const nowMs = Date.now();
    const pending = Array.isArray(raw?.pendingVerifications)
      ? raw.pendingVerifications
          .filter(
            (p) =>
              p &&
              typeof p.token === 'string' &&
              typeof p.actorKey === 'string' &&
              typeof p.subSectionId === 'string' &&
              Number(p.expiresAt) > nowMs
          )
          .slice(0, MAX_PENDING_VERIFICATIONS)
      : [];

    return {
      sections,
      targets: mergedTargets,
      schedules: normalizeSchedules(raw?.schedules),
      submissions: Array.isArray(raw?.submissions)
        ? raw.submissions.slice(0, MAX_SUBMISSIONS)
        : [],
      history: Array.isArray(raw?.history)
        ? raw.history.slice(0, MAX_HISTORY_ENTRIES)
        : [],
      pendingVerifications: pending,
      sheetsSync: (() => {
        const cleaned = sanitizeStoredSheetsSync(raw?.sheetsSync);
        return cleaned.scriptUrl
          ? cleaned
          : {
              ...cleaned,
              enabled: true,
              scriptUrl: DEFAULT_MOD_SHEETS_URL,
            };
      })(),
    };
  }

  private loadFromDisk(): ModDatabaseState {
    if (this.skipDisk) {
      return createSeedState();
    }
    try {
      if (!fs.existsSync(MOD_DB_FILE)) {
        const seed = createSeedState();
        this.writeToDisk(seed);
        return seed;
      }
      const raw = JSON.parse(fs.readFileSync(MOD_DB_FILE, 'utf-8')) as ModDatabaseState;
      const normalized = this.normalizeState(raw);
      return normalized;
    } catch {
      const seed = createSeedState();
      this.writeToDisk(seed);
      return seed;
    }
  }

  private writeToDisk(state: ModDatabaseState): void {
    if (this.skipDisk) return;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${MOD_DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf-8');
      fs.renameSync(tmp, MOD_DB_FILE);
    } catch (err) {
      console.error('Failed to persist mod-db.json:', err);
    }
  }

  private persist(): void {
    this.writeToDisk(this.state);
    this.onChange?.(this.state);
  }

  private pushHistory(entry: Omit<ModHistoryEntry, 'id' | 'timestamp'>): void {
    this.state.history.unshift({
      ...entry,
      id: randomId('modh'),
      timestamp: new Date().toISOString(),
    });
    if (this.state.history.length > MAX_HISTORY_ENTRIES) {
      this.state.history = this.state.history.slice(0, MAX_HISTORY_ENTRIES);
    }
  }

  private prunePendingVerifications(): void {
    const nowMs = Date.now();
    const list = (this.state.pendingVerifications || []).filter(
      (p) => p && Number(p.expiresAt) > nowMs
    );
    this.state.pendingVerifications = list.slice(0, MAX_PENDING_VERIFICATIONS);
  }

  private ensureSectionsList(): ModSectionTemplate[] {
    if (!Array.isArray(this.state.sections) || this.state.sections.length === 0) {
      this.state.sections = cloneDefaultSections();
    }
    return this.state.sections;
  }

  getSections(): ModSectionTemplate[] {
    return this.ensureSectionsList();
  }

  getSection(sectionId: string): ModSectionTemplate | null {
    return this.ensureSectionsList().find((s) => s.id === sectionId) ?? null;
  }

  getSubSection(subSectionId: string): ModSubSectionTemplate | null {
    for (const sec of this.ensureSectionsList()) {
      const found = sec.subSections.find((sub) => sub.id === subSectionId);
      if (found) return found;
    }
    return null;
  }

  getTarget(subSectionId: string): ModTargetConfig | null {
    return this.state.targets[subSectionId] ?? null;
  }

  issuePendingVerification(
    actor: ModActorInfo,
    subSectionId: string,
    method: ModVerificationType,
    summary: string
  ): {
    verificationToken: string;
    verifiedAt: string;
    method: ModVerificationType;
    summary: string;
  } {
    if (!this.getSubSection(subSectionId)) {
      throw new Error('Sub-section MOD tidak ditemukan.');
    }
    this.prunePendingVerifications();
    const verifiedAt = new Date().toISOString();
    const verificationToken = randomId('MODVRF');
    const cleanSummary = sanitizeShortText(summary, 280) || 'Terverifikasi';

    const list = this.state.pendingVerifications || [];
    const filtered = list.filter(
      (p) => !(p.actorKey === actor.userKey && p.subSectionId === subSectionId)
    );
    filtered.unshift({
      token: verificationToken,
      actorKey: actor.userKey,
      subSectionId,
      method,
      verifiedAt,
      expiresAt: Date.now() + VERIFICATION_TTL_MS,
      summary: cleanSummary,
    });
    this.state.pendingVerifications = filtered.slice(0, MAX_PENDING_VERIFICATIONS);
    this.persist();
    return {
      verificationToken,
      verifiedAt,
      method,
      summary: cleanSummary,
    };
  }

  getScheduleForDate(dateRaw?: string): ModScheduleEntry | null {
    const nowInfo = getWitaDateAndTime();
    const targetDate = sanitizeDateString(dateRaw, nowInfo.modDate);
    const list = this.state.schedules || [];
    return list.find((s) => s.date === targetDate) ?? null;
  }

  assertChecklistExecutionAllowed(
    subSectionId: string,
    reportDateRaw: string | undefined,
    actor: ModActorInfo
  ): string {
    const nowInfo = getWitaDateAndTime();
    const reportDate = sanitizeDateString(reportDateRaw, nowInfo.modDate);

    const schedule = this.getScheduleForDate(reportDate);
    if (
      schedule &&
      schedule.assignedUserKey.toLowerCase() !== actor.userKey.toLowerCase()
    ) {
      throw new Error(
        `Checklist MOD tanggal ${reportDate} tidak dapat diproses karena yang memiliki jadwal adalah ${schedule.assignedUserName}.`
      );
    }

    const target = this.state.targets[subSectionId];
    const subTpl = this.getSubSection(subSectionId);
    if (!target || !subTpl) {
      throw new Error('Sub-section MOD tidak ditemukan.');
    }

    const windowEval = evaluateModActiveWindow({
      activeStartTime: target.activeStartTime,
      activeEndTime: target.activeEndTime,
      activeDayOffset: target.activeDayOffset,
      reportDate,
      todayWita: nowInfo.modDate,
      currentTimeShortWita: nowInfo.modTimeShort,
    });
    if (!windowEval.allowed) {
      throw new Error(`No. ${subTpl.no} (${subTpl.title}): ${windowEval.reason}`);
    }

    return reportDate;
  }

  verifyQrCode(
    subSectionId: string,
    scannedCode: string,
    actor: ModActorInfo,
    reportDateRaw?: string
  ): {
    verified: boolean;
    verificationToken: string;
    verifiedAt: string;
    detectedSummary: string;
    reason: string;
  } {
    this.assertChecklistExecutionAllowed(subSectionId, reportDateRaw, actor);
    const target = this.state.targets[subSectionId];
    const subTpl = this.getSubSection(subSectionId);
    if (!target || !subTpl) {
      throw new Error('Sub-section MOD tidak ditemukan.');
    }
    if (target.verificationType !== 'qr') {
      throw new Error('Sub-section ini tidak menggunakan mode QR Code.');
    }
    if (!target.qrToken) {
      throw new Error(
        'Admin belum membuat QR Code untuk sub-section ini di Pengaturan MOD.'
      );
    }

    const normalizedScan = scannedCode.trim().toUpperCase();
    const normalizedExpected = target.qrToken.trim().toUpperCase();
    if (!normalizedScan || normalizedScan !== normalizedExpected) {
      throw new Error(
        `QR Code tidak cocok dengan titik lokasi "${target.targetLabel}". Pindai QR fisik yang terpasang di area ini.`
      );
    }

    const issued = this.issuePendingVerification(
      actor,
      subSectionId,
      'qr',
      `QR fisik tervalidasi (${target.targetLabel})`
    );

    return {
      verified: true,
      verificationToken: issued.verificationToken,
      verifiedAt: issued.verifiedAt,
      detectedSummary: issued.summary,
      reason: `QR Code cocok untuk ${subTpl.title}.`,
    };
  }

  getSnapshot(
    selectedDateRaw: string | undefined,
    canManageSettings: boolean
  ): ModSnapshot {
    const nowInfo = getWitaDateAndTime();
    const selectedDate = sanitizeDateString(selectedDateRaw, nowInfo.modDate);
    const sections = this.ensureSectionsList();
    const schedules = this.state.schedules || [];
    const scheduleForSelectedDate =
      schedules.find((s) => s.date === selectedDate) ?? null;

    const targets: Record<string, ModPublicTargetConfig> = {};
    for (const [subId, t] of Object.entries(this.state.targets)) {
      targets[subId] = {
        subSectionId: t.subSectionId,
        subNo: t.subNo,
        sectionId: t.sectionId,
        verificationType: t.verificationType,
        targetLabel: t.targetLabel,
        targetDescription: t.targetDescription,
        expectedCode: canManageSettings ? t.expectedCode : t.expectedCode ? t.expectedCode : '',
        activeDayOffset: normalizeModDayOffset(t.activeDayOffset),
        activeStartTime: normalizeModHHMM(t.activeStartTime),
        activeEndTime: normalizeModHHMM(t.activeEndTime),
        qrConfigured: Boolean(t.qrToken),
        qrToken: canManageSettings ? t.qrToken : undefined,
        qrVersion: t.qrVersion,
        referenceImageUrl: t.referenceImageUrl,
        referenceImageFileId: t.referenceImageFileId,
        referenceImageFileName: t.referenceImageFileName,
        updatedAt: t.updatedAt,
        updatedBy: t.updatedBy,
      };
    }

    const reportSubmissions = this.state.submissions
      .filter((s) => s.reportDate === selectedDate)
      .sort((a, b) => a.subNo - b.subNo);

    return {
      todayDate: nowInfo.modDate,
      selectedDate,
      currentTimeWita: nowInfo.modTimeFull,
      sections,
      targets,
      schedules,
      scheduleForSelectedDate,
      submissions: this.state.submissions,
      reportSubmissions,
      // History is strictly visible to Admin (mod-settings) only
      history: canManageSettings ? this.state.history : [],
      sheetsSync: canManageSettings
        ? toPublicSheetsSync(this.state.sheetsSync)
        : null,
    };
  }

  submitSubSection(
    subSectionId: string,
    payload: {
      reportDate?: string;
      verificationToken?: string;
      answers?: Record<string, ModAnswerEntry>;
    },
    actor: ModActorInfo
  ): ModSubSectionSubmission {
    const subTpl = this.getSubSection(subSectionId);
    const target = this.state.targets[subSectionId];
    if (!subTpl || !target) {
      throw new Error('Sub-section MOD tidak ditemukan.');
    }

    this.prunePendingVerifications();
    const nowInfo = getWitaDateAndTime();
    const reportDate = this.assertChecklistExecutionAllowed(
      subSectionId,
      payload.reportDate,
      actor
    );

    let verifiedAt = nowInfo.iso;
    let verificationMethod: ModVerificationType = target.verificationType;
    let verificationSummary = 'Tanpa Verifikasi (Dinonaktifkan Admin)';
    let consumedVerificationIndex = -1;

    if (target.verificationType !== 'none') {
      const token =
        typeof payload.verificationToken === 'string'
          ? payload.verificationToken.trim()
          : '';
      consumedVerificationIndex = (this.state.pendingVerifications || []).findIndex(
        (p) =>
          p.token === token &&
          p.actorKey === actor.userKey &&
          p.subSectionId === subSectionId &&
          Number(p.expiresAt) > Date.now()
      );

      if (consumedVerificationIndex === -1) {
        throw new Error(
          'Verifikasi kamera belum diselesaikan atau kedaluwarsa. Silakan ulangi verifikasi.'
        );
      }

      const pending = this.state.pendingVerifications![consumedVerificationIndex];
      verifiedAt = pending.verifiedAt;
      verificationMethod = pending.method;
      verificationSummary = pending.summary;
    }

    const rawAnswers =
      payload.answers && typeof payload.answers === 'object' ? payload.answers : {};
    const cleanAnswers: Record<string, ModAnswerEntry> = {};
    let meaningfulCount = 0;

    for (const q of subTpl.questions) {
      const raw = rawAnswers[q.id];
      const entry: ModAnswerEntry = {};

      if (raw && typeof raw === 'object') {
        if (q.type === 'yes_no') {
          if (raw.yesNo === 'yes' || raw.yesNo === 'no') {
            entry.yesNo = raw.yesNo;
            meaningfulCount += 1;
          }
          const remark = sanitizeShortText(raw.remark, 600);
          if (remark) {
            entry.remark = remark;
            meaningfulCount += 1;
          }
        } else if (q.type === 'text') {
          const textValue = sanitizeShortText(raw.textValue, 1000);
          if (textValue) {
            entry.textValue = textValue;
            meaningfulCount += 1;
          }
        } else if (q.type === 'photo') {
          const photoRule = resolveModPhotoRequirement(subTpl.questions, q, rawAnswers);
          if (!photoRule.disabled) {
            const photoUrl = sanitizeMediaUrl(raw.photoUrl);
            if (photoUrl) {
              entry.photoUrl = photoUrl;
              entry.photoFileName = sanitizeShortText(raw.photoFileName, 160);
              entry.photoDriveFileId = sanitizeShortText(raw.photoDriveFileId, 160);
              meaningfulCount += 1;
            }
          }
          const remark = sanitizeShortText(raw.remark, 400);
          if (remark) {
            entry.remark = remark;
          }
        }
      }

      if (q.type === 'photo') {
        const photoRule = resolveModPhotoRequirement(subTpl.questions, q, rawAnswers);
        if (photoRule.disabled) {
          delete entry.photoUrl;
          delete entry.photoFileName;
          delete entry.photoDriveFileId;
        } else if (photoRule.required && !entry.photoUrl) {
          throw new Error(`Foto wajib "${q.label}" belum diunggah (${photoRule.hint})`);
        }
      } else if (q.required) {
        if (q.type === 'yes_no' && !entry.yesNo) {
          throw new Error(`Pertanyaan wajib "${q.label}" belum dijawab (Yes/No).`);
        }
        if (q.type === 'text' && !entry.textValue) {
          throw new Error(`Pertanyaan wajib "${q.label}" belum diisi.`);
        }
      }

      cleanAnswers[q.id] = entry;
    }

    if (
      meaningfulCount === 0 &&
      subTpl.questions.length > 0 &&
      subTpl.questions.some((q) => Boolean(q.required) || q.type !== 'photo')
    ) {
      throw new Error(
        'Mohon isi minimal satu jawaban atau lampiran sebelum melakukan submit sub-section ini.'
      );
    }

    if (consumedVerificationIndex >= 0) {
      this.state.pendingVerifications!.splice(consumedVerificationIndex, 1);
    }

    const submissionId = `${reportDate}__${subSectionId}`;
    const nextSubmission: ModSubSectionSubmission = {
      id: submissionId,
      reportDate,
      sectionId: subTpl.sectionId,
      subSectionId: subTpl.id,
      subNo: subTpl.no,
      status: 'done',
      staffKey: actor.userKey,
      staffName: actor.displayName,
      staffDepartment: actor.department,
      submittedAt: nowInfo.iso,
      submittedTimeWita: `${nowInfo.modTimeShort} WITA`,
      verifiedAt,
      verificationMethod,
      verificationSummary,
      answers: cleanAnswers,
    };

    const existingIdx = this.state.submissions.findIndex((s) => s.id === submissionId);
    if (existingIdx >= 0) {
      this.state.submissions[existingIdx] = nextSubmission;
    } else {
      this.state.submissions.unshift(nextSubmission);
    }

    if (this.state.submissions.length > MAX_SUBMISSIONS) {
      this.state.submissions = this.state.submissions.slice(0, MAX_SUBMISSIONS);
    }

    this.pushHistory({
      category: 'mod_submit',
      action: `Submit MOD No ${subTpl.no} (${subTpl.title})`,
      summary: `${actor.displayName} menyelesaikan "${subTpl.title}" tgl ${reportDate} pukul ${nowInfo.modTimeShort} WITA (${verificationMethod.toUpperCase()}).`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: submissionId,
    });

    this.persist();
    return nextSubmission;
  }

  deleteSubmission(
    submissionId: string,
    reason: string,
    actor: ModActorInfo
  ): void {
    const cleanReason = sanitizeShortText(reason, 300);
    if (!cleanReason) {
      throw new Error('Alasan penghapusan data MOD wajib diisi.');
    }
    const idx = this.state.submissions.findIndex((s) => s.id === submissionId);
    if (idx === -1) {
      throw new Error('Data submission MOD tidak ditemukan.');
    }
    const removed = this.state.submissions[idx];
    this.state.submissions.splice(idx, 1);

    this.pushHistory({
      category: 'mod_submission_delete',
      action: `Hapus Data MOD No ${removed.subNo}`,
      summary: `Data MOD tgl ${removed.reportDate} (${removed.subSectionId}) oleh ${removed.staffName} dihapus oleh ${actor.displayName}.`,
      reason: cleanReason,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: submissionId,
    });

    this.persist();
  }

  // ==========================================================================
  // Admin Dynamic Template Editor (Sections, Sub-Sections, Questions)
  // ==========================================================================

  private resequenceSections(sections: ModSectionTemplate[]): void {
    sections.forEach((sec, idx) => {
      sec.order = idx + 1;
    });
  }

  createSection(
    input: { title: string },
    actor: ModActorInfo
  ): ModSectionTemplate {
    const title = sanitizeShortText(input.title, 160);
    if (!title) {
      throw new Error('Judul Section MOD wajib diisi.');
    }
    const sections = this.ensureSectionsList();
    const nextOrder =
      sections.reduce((max, s) => Math.max(max, s.order), 0) + 1;
    const section: ModSectionTemplate = {
      id: randomId('sec'),
      order: nextOrder,
      title,
      subSections: [],
    };
    sections.push(section);
    this.resequenceSections(sections);

    this.pushHistory({
      category: 'mod_template_update',
      action: 'Tambah Section MOD Baru',
      summary: `${actor.displayName} menambahkan Section #${section.order} "${title}".`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: section.id,
    });

    this.persist();
    return section;
  }

  updateSection(
    sectionId: string,
    patch: { title?: string; direction?: 'up' | 'down' },
    actor: ModActorInfo
  ): ModSectionTemplate {
    const sections = this.ensureSectionsList();
    const idx = sections.findIndex((s) => s.id === sectionId);
    if (idx === -1) {
      throw new Error('Section MOD tidak ditemukan.');
    }
    const target = sections[idx];
    const prevTitle = target.title;
    let movedMsg = '';

    if (patch.title !== undefined) {
      const nextTitle = sanitizeShortText(patch.title, 160);
      if (!nextTitle) {
        throw new Error('Judul Section MOD tidak boleh kosong.');
      }
      target.title = nextTitle;
    }

    if (patch.direction === 'up' && idx > 0) {
      sections[idx] = sections[idx - 1];
      sections[idx - 1] = target;
      this.resequenceSections(sections);
      movedMsg = ` (dipindah ke urutan #${target.order})`;
    } else if (patch.direction === 'down' && idx < sections.length - 1) {
      sections[idx] = sections[idx + 1];
      sections[idx + 1] = target;
      this.resequenceSections(sections);
      movedMsg = ` (dipindah ke urutan #${target.order})`;
    }

    this.pushHistory({
      category: 'mod_template_update',
      action: `Update Section "${target.title}"`,
      summary:
        prevTitle !== target.title
          ? `${actor.displayName} mengubah Section "${prevTitle}" menjadi "${target.title}"${movedMsg}.`
          : `${actor.displayName} memperbarui urutan Section "${target.title}"${movedMsg}.`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: sectionId,
    });

    this.persist();
    return target;
  }

  deleteSection(
    sectionId: string,
    reason: string,
    actor: ModActorInfo
  ): void {
    const cleanReason = sanitizeShortText(reason, 300);
    if (!cleanReason) {
      throw new Error('Alasan penghapusan Section wajib diisi.');
    }
    const sections = this.ensureSectionsList();
    if (sections.length <= 1) {
      throw new Error('Minimal harus tersisa 1 Section pada checklist MOD.');
    }
    const idx = sections.findIndex((s) => s.id === sectionId);
    if (idx === -1) {
      throw new Error('Section MOD tidak ditemukan.');
    }
    const removed = sections[idx];
    const remainingSubCount = sections
      .filter((s) => s.id !== sectionId)
      .reduce((sum, s) => sum + s.subSections.length, 0);
    if (remainingSubCount === 0) {
      throw new Error('Tidak dapat menghapus section karena tidak ada sub-section tersisa di section lain.');
    }

    for (const sub of removed.subSections) {
      delete this.state.targets[sub.id];
    }
    sections.splice(idx, 1);
    this.resequenceSections(sections);

    this.pushHistory({
      category: 'mod_template_update',
      action: `Hapus Section "${removed.title}"`,
      summary: `${actor.displayName} menghapus Section "${removed.title}" (${removed.subSections.length} sub-section).`,
      reason: cleanReason,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: sectionId,
    });

    this.persist();
  }

  createSubSection(
    sectionId: string,
    input: {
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
    },
    actor: ModActorInfo
  ): ModSubSectionTemplate {
    const sections = this.ensureSectionsList();
    const sec = sections.find((s) => s.id === sectionId);
    if (!sec) {
      throw new Error('Section tujuan tidak ditemukan.');
    }
    const title = sanitizeShortText(input.title, 200);
    if (!title) {
      throw new Error('Judul Sub-Section wajib diisi.');
    }

    const maxExistingNo = sections
      .flatMap((s) => s.subSections)
      .reduce((max, s) => Math.max(max, s.no), 0);
    const subNo =
      input.no !== undefined && Number.isFinite(Number(input.no)) && Number(input.no) >= 1
        ? Math.floor(Number(input.no))
        : maxExistingNo + 1;

    const verifType = sanitizeVerificationType(input.verificationType, 'photo');
    const subId = randomId('sub');
    const pdfTitle = sanitizeShortText(input.pdfTitle, 200) || title;
    const instruction = sanitizeShortText(input.instruction, 600);
    const targetLabel = sanitizeShortText(input.targetLabel, 140) || title;
    const targetDescription =
      sanitizeShortText(input.targetDescription, 500) ||
      `Arahkan kamera belakang ke area ${title}.`;
    const expectedCode = sanitizeShortText(input.expectedCode, 80);

    const questions: ModQuestionTemplate[] = [];
    const initQLabel = sanitizeShortText(input.initialQuestionLabel, 400);
    if (initQLabel) {
      const qType = sanitizeQuestionType(input.initialQuestionType, 'yes_no');
      const qRequired =
        input.initialQuestionRequired !== undefined
          ? Boolean(input.initialQuestionRequired)
          : qType !== 'photo';
      questions.push({
        id: randomId('q'),
        label: initQLabel,
        type: qType,
        ...(qType === 'photo' ? { maxSizeMb: 10 } : {}),
        required: qRequired,
      });
    }

    const created: ModSubSectionTemplate = {
      id: subId,
      no: subNo,
      sectionId: sec.id,
      title,
      pdfTitle,
      instruction,
      defaultVerificationType: verifType,
      defaultTargetLabel: targetLabel,
      defaultTargetDescription: targetDescription,
      ...(expectedCode ? { defaultExpectedCode: expectedCode } : {}),
      questions,
    };

    sec.subSections.push(created);

    const now = new Date().toISOString();
    this.state.targets[subId] = {
      subSectionId: subId,
      subNo,
      sectionId: sec.id,
      verificationType: verifType,
      targetLabel,
      targetDescription,
      expectedCode,
      activeDayOffset: 0,
      activeStartTime: '',
      activeEndTime: '',
      qrToken: verifType === 'qr' ? generateModQrToken(subNo) : undefined,
      qrVersion: 1,
      referenceImageUrl: '',
      updatedAt: now,
      updatedBy: actor.displayName,
    };

    this.pushHistory({
      category: 'mod_template_update',
      action: `Tambah Sub-Section No ${subNo}`,
      summary: `${actor.displayName} menambahkan Sub-Section No. ${subNo} "${title}" ke Section "${sec.title}".`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: subId,
    });

    this.persist();
    return created;
  }

  updateSubSection(
    subSectionId: string,
    patch: {
      sectionId?: string;
      no?: number;
      title?: string;
      pdfTitle?: string;
      instruction?: string;
    },
    actor: ModActorInfo
  ): ModSubSectionTemplate {
    const sections = this.ensureSectionsList();
    let currentSecIdx = -1;
    let currentSubIdx = -1;

    for (let i = 0; i < sections.length; i += 1) {
      const idx = sections[i].subSections.findIndex((s) => s.id === subSectionId);
      if (idx !== -1) {
        currentSecIdx = i;
        currentSubIdx = idx;
        break;
      }
    }

    if (currentSecIdx === -1 || currentSubIdx === -1) {
      throw new Error('Sub-Section MOD tidak ditemukan.');
    }

    const sub = sections[currentSecIdx].subSections[currentSubIdx];
    const oldTitle = sub.title;

    if (patch.title !== undefined) {
      const nextTitle = sanitizeShortText(patch.title, 200);
      if (!nextTitle) {
        throw new Error('Judul Sub-Section tidak boleh kosong.');
      }
      sub.title = nextTitle;
      if (patch.pdfTitle === undefined && sub.pdfTitle === oldTitle) {
        sub.pdfTitle = nextTitle;
      }
    }

    if (patch.pdfTitle !== undefined) {
      sub.pdfTitle = sanitizeShortText(patch.pdfTitle, 200) || sub.title;
    }

    if (patch.instruction !== undefined) {
      sub.instruction = sanitizeShortText(patch.instruction, 600);
    }

    if (patch.no !== undefined && Number.isFinite(Number(patch.no)) && Number(patch.no) >= 1) {
      sub.no = Math.floor(Number(patch.no));
    }

    if (patch.sectionId && patch.sectionId !== sub.sectionId) {
      const nextSec = sections.find((s) => s.id === patch.sectionId);
      if (!nextSec) {
        throw new Error('Section tujuan tidak ditemukan.');
      }
      sections[currentSecIdx].subSections.splice(currentSubIdx, 1);
      sub.sectionId = nextSec.id;
      nextSec.subSections.push(sub);
    }

    const target = this.state.targets[subSectionId];
    if (target) {
      target.subNo = sub.no;
      target.sectionId = sub.sectionId;
      target.updatedAt = new Date().toISOString();
      target.updatedBy = actor.displayName;
    }

    this.pushHistory({
      category: 'mod_template_update',
      action: `Update Sub-Section No ${sub.no}`,
      summary: `${actor.displayName} memperbarui Sub-Section No. ${sub.no} "${sub.title}".`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: subSectionId,
    });

    this.persist();
    return sub;
  }

  deleteSubSection(
    subSectionId: string,
    reason: string,
    actor: ModActorInfo
  ): void {
    const cleanReason = sanitizeShortText(reason, 300);
    if (!cleanReason) {
      throw new Error('Alasan penghapusan Sub-Section wajib diisi.');
    }
    const sections = this.ensureSectionsList();
    const totalSubs = sections.reduce((sum, s) => sum + s.subSections.length, 0);
    if (totalSubs <= 1) {
      throw new Error('Minimal harus tersisa 1 Sub-Section pada checklist MOD.');
    }

    for (const sec of sections) {
      const idx = sec.subSections.findIndex((s) => s.id === subSectionId);
      if (idx !== -1) {
        const [removed] = sec.subSections.splice(idx, 1);
        delete this.state.targets[subSectionId];
        this.pushHistory({
          category: 'mod_template_update',
          action: `Hapus Sub-Section No ${removed.no}`,
          summary: `${actor.displayName} menghapus Sub-Section No. ${removed.no} "${removed.title}" dari Section "${sec.title}".`,
          reason: cleanReason,
          actorKey: actor.userKey,
          actorName: actor.displayName,
          actorDepartment: actor.department,
          relatedId: subSectionId,
        });
        this.persist();
        return;
      }
    }

    throw new Error('Sub-Section MOD tidak ditemukan.');
  }

  createQuestion(
    subSectionId: string,
    input: {
      label: string;
      type?: ModQuestionType;
      maxSizeMb?: number;
      required?: boolean;
      photoConditionMode?: ModPhotoConditionMode;
      photoDependsOnQuestionId?: string;
    },
    actor: ModActorInfo
  ): ModQuestionTemplate {
    const sub = this.getSubSection(subSectionId);
    if (!sub) {
      throw new Error('Sub-Section MOD tidak ditemukan.');
    }
    const label = sanitizeShortText(input.label, 400);
    if (!label) {
      throw new Error('Teks pertanyaan wajib diisi.');
    }
    const type = sanitizeQuestionType(input.type, 'yes_no');
    const maxRaw = Number(input.maxSizeMb);
    const maxSizeMb =
      type === 'photo'
        ? Number.isFinite(maxRaw) && maxRaw >= 1 && maxRaw <= 50
          ? Math.floor(maxRaw)
          : 10
        : undefined;
    const photoConditionMode =
      type === 'photo'
        ? normalizeModPhotoConditionMode(input.photoConditionMode, Boolean(input.required))
        : undefined;
    const photoDependsOnQuestionId =
      type === 'photo' &&
      photoConditionMode &&
      photoConditionMode !== 'always_optional' &&
      photoConditionMode !== 'always_required'
        ? sanitizeShortText(input.photoDependsOnQuestionId, 90) || undefined
        : undefined;
    const required =
      type === 'photo'
        ? photoConditionMode === 'always_required'
        : input.required !== undefined
          ? Boolean(input.required)
          : true;

    const question: ModQuestionTemplate = {
      id: randomId('q'),
      label,
      type,
      ...(maxSizeMb ? { maxSizeMb } : {}),
      required,
      ...(photoConditionMode ? { photoConditionMode } : {}),
      ...(photoDependsOnQuestionId ? { photoDependsOnQuestionId } : {}),
    };
    sub.questions.push(question);

    this.pushHistory({
      category: 'mod_template_update',
      action: `Tambah Pertanyaan Sub No ${sub.no}`,
      summary: `${actor.displayName} menambahkan pertanyaan (${type}, ${photoConditionMode || (required ? 'Wajib' : 'Opsional')}) ke "${sub.title}": "${label}".`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: subSectionId,
    });

    this.persist();
    return question;
  }

  updateQuestion(
    subSectionId: string,
    questionId: string,
    patch: {
      label?: string;
      type?: ModQuestionType;
      maxSizeMb?: number;
      required?: boolean;
      photoConditionMode?: ModPhotoConditionMode;
      photoDependsOnQuestionId?: string;
    },
    actor: ModActorInfo
  ): ModQuestionTemplate {
    const sub = this.getSubSection(subSectionId);
    if (!sub) {
      throw new Error('Sub-Section MOD tidak ditemukan.');
    }
    const q = sub.questions.find((item) => item.id === questionId);
    if (!q) {
      throw new Error('Pertanyaan MOD tidak ditemukan.');
    }

    const oldLabel = q.label;
    if (patch.label !== undefined) {
      const nextLabel = sanitizeShortText(patch.label, 400);
      if (!nextLabel) {
        throw new Error('Teks pertanyaan tidak boleh kosong.');
      }
      q.label = nextLabel;
    }

    if (patch.type !== undefined) {
      q.type = sanitizeQuestionType(patch.type, q.type);
    }

    if (q.type === 'photo') {
      const maxRaw = Number(patch.maxSizeMb ?? q.maxSizeMb ?? 10);
      q.maxSizeMb =
        Number.isFinite(maxRaw) && maxRaw >= 1 && maxRaw <= 50
          ? Math.floor(maxRaw)
          : 10;

      if (patch.photoConditionMode !== undefined) {
        q.photoConditionMode = normalizeModPhotoConditionMode(
          patch.photoConditionMode,
          Boolean(patch.required ?? q.required)
        );
      } else if (patch.required !== undefined) {
        q.photoConditionMode = patch.required
          ? 'always_required'
          : 'always_optional';
      } else if (!q.photoConditionMode) {
        q.photoConditionMode = q.required ? 'always_required' : 'always_optional';
      }

      if (
        q.photoConditionMode === 'always_optional' ||
        q.photoConditionMode === 'always_required'
      ) {
        delete q.photoDependsOnQuestionId;
      } else if (patch.photoDependsOnQuestionId !== undefined) {
        const cleanRef = sanitizeShortText(patch.photoDependsOnQuestionId, 90);
        if (cleanRef && cleanRef !== q.id) {
          q.photoDependsOnQuestionId = cleanRef;
        } else {
          delete q.photoDependsOnQuestionId;
        }
      }

      q.required = q.photoConditionMode === 'always_required';
    } else {
      delete q.maxSizeMb;
      delete q.photoConditionMode;
      delete q.photoDependsOnQuestionId;
      if (patch.required !== undefined) {
        q.required = Boolean(patch.required);
      }
    }

    this.pushHistory({
      category: 'mod_template_update',
      action: `Update Pertanyaan Sub No ${sub.no}`,
      summary: `${actor.displayName} memperbarui pertanyaan di "${sub.title}" ("${oldLabel}" -> "${q.label}", tipe ${q.type}, ${q.photoConditionMode || (q.required ? 'Wajib' : 'Opsional')}).`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: questionId,
    });

    this.persist();
    return q;
  }

  moveQuestion(
    subSectionId: string,
    questionId: string,
    direction: 'up' | 'down',
    actor: ModActorInfo
  ): ModQuestionTemplate[] {
    const sub = this.getSubSection(subSectionId);
    if (!sub) {
      throw new Error('Sub-Section MOD tidak ditemukan.');
    }
    const idx = sub.questions.findIndex((item) => item.id === questionId);
    if (idx === -1) {
      throw new Error('Pertanyaan MOD tidak ditemukan.');
    }
    const q = sub.questions[idx];
    if (direction === 'up' && idx > 0) {
      sub.questions[idx] = sub.questions[idx - 1];
      sub.questions[idx - 1] = q;
    } else if (direction === 'down' && idx < sub.questions.length - 1) {
      sub.questions[idx] = sub.questions[idx + 1];
      sub.questions[idx + 1] = q;
    } else {
      return sub.questions;
    }

    this.pushHistory({
      category: 'mod_template_update',
      action: `Ubah Urutan Pertanyaan Sub No ${sub.no}`,
      summary: `${actor.displayName} memindahkan urutan pertanyaan "${q.label}" (${direction === 'up' ? 'ke atas' : 'ke bawah'}).`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: questionId,
    });

    this.persist();
    return sub.questions;
  }

  deleteQuestion(
    subSectionId: string,
    questionId: string,
    reason: string | undefined,
    actor: ModActorInfo
  ): void {
    const sub = this.getSubSection(subSectionId);
    if (!sub) {
      throw new Error('Sub-Section MOD tidak ditemukan.');
    }
    const idx = sub.questions.findIndex((item) => item.id === questionId);
    if (idx === -1) {
      throw new Error('Pertanyaan MOD tidak ditemukan.');
    }
    const [removed] = sub.questions.splice(idx, 1);
    const cleanReason = sanitizeShortText(reason, 300) || 'Dihapus Admin melalui Pengaturan MOD';

    this.pushHistory({
      category: 'mod_template_update',
      action: `Hapus Pertanyaan Sub No ${sub.no}`,
      summary: `${actor.displayName} menghapus pertanyaan "${removed.label}" dari "${sub.title}".`,
      reason: cleanReason,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: questionId,
    });

    this.persist();
  }

  updateTargetConfig(
    subSectionId: string,
    patch: {
      verificationType?: ModVerificationType;
      targetLabel?: string;
      targetDescription?: string;
      expectedCode?: string;
      activeDayOffset?: number;
      activeStartTime?: string;
      activeEndTime?: string;
      referenceImageUrl?: string;
      referenceImageFileId?: string;
      referenceImageFileName?: string;
      clearReferenceImage?: boolean;
    },
    actor: ModActorInfo
  ): ModTargetConfig {
    const current = this.state.targets[subSectionId];
    const subTpl = this.getSubSection(subSectionId);
    if (!current || !subTpl) {
      throw new Error('Sub-section MOD tidak ditemukan.');
    }

    const nextType = sanitizeVerificationType(
      patch.verificationType,
      current.verificationType
    );
    const nextLabel =
      sanitizeShortText(patch.targetLabel, 140) || current.targetLabel;
    const nextDesc =
      sanitizeShortText(patch.targetDescription, 500) ||
      current.targetDescription;

    const nextExpectedCode =
      patch.expectedCode !== undefined
        ? sanitizeShortText(patch.expectedCode, 80)
        : current.expectedCode || '';

    const nextActiveDayOffset =
      patch.activeDayOffset !== undefined
        ? normalizeModDayOffset(patch.activeDayOffset)
        : normalizeModDayOffset(current.activeDayOffset);
    const nextActiveStartTime =
      patch.activeStartTime !== undefined
        ? normalizeModHHMM(patch.activeStartTime)
        : normalizeModHHMM(current.activeStartTime);
    const nextActiveEndTime =
      patch.activeEndTime !== undefined
        ? normalizeModHHMM(patch.activeEndTime)
        : normalizeModHHMM(current.activeEndTime);

    let nextQrToken = current.qrToken;
    if (nextType === 'qr' && !nextQrToken) {
      nextQrToken = generateModQrToken(current.subNo);
    }

    let nextRefUrl = current.referenceImageUrl || '';
    let nextRefId = current.referenceImageFileId || '';
    let nextRefName = current.referenceImageFileName || '';

    if (patch.clearReferenceImage) {
      nextRefUrl = '';
      nextRefId = '';
      nextRefName = '';
    } else if (patch.referenceImageUrl !== undefined) {
      nextRefUrl = sanitizeMediaUrl(patch.referenceImageUrl);
      nextRefId = sanitizeShortText(patch.referenceImageFileId, 160);
      nextRefName = sanitizeShortText(patch.referenceImageFileName, 160);
    }

    const updated: ModTargetConfig = {
      ...current,
      verificationType: nextType,
      targetLabel: nextLabel,
      targetDescription: nextDesc,
      expectedCode: nextExpectedCode,
      activeDayOffset: nextActiveDayOffset,
      activeStartTime: nextActiveStartTime,
      activeEndTime: nextActiveEndTime,
      qrToken: nextQrToken,
      referenceImageUrl: nextRefUrl,
      referenceImageFileId: nextRefId,
      referenceImageFileName: nextRefName,
      updatedAt: new Date().toISOString(),
      updatedBy: actor.displayName,
    };

    this.state.targets[subSectionId] = updated;

    const hoursNote =
      nextActiveDayOffset === 1 || nextActiveStartTime || nextActiveEndTime
        ? ` [Jadwal: ${nextActiveDayOffset === 1 ? 'H+1 · ' : ''}${
            nextActiveStartTime || nextActiveEndTime
              ? `${nextActiveStartTime || '00:00'} - ${nextActiveEndTime || '23:59'} WITA`
              : '24 Jam'
          }]`
        : '';

    this.pushHistory({
      category: 'mod_target_update',
      action: `Update Target Verifikasi No ${subTpl.no}`,
      summary:
        nextType === 'none'
          ? `${actor.displayName} mengatur "${subTpl.title}" mode Tanpa Verifikasi${hoursNote}.`
          : `${actor.displayName} mengatur verifikasi "${subTpl.title}" menjadi mode ${nextType.toUpperCase()} (${nextLabel})${hoursNote}.`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: subSectionId,
    });

    this.persist();
    return updated;
  }

  upsertSchedule(
    input: {
      date: string;
      assignedUserKey: string;
      assignedUserName: string;
      assignedDepartment?: string;
    },
    actor: ModActorInfo
  ): ModScheduleEntry {
    const date = sanitizeDateString(input.date, '');
    if (!date) {
      throw new Error('Tanggal jadwal MOD tidak valid (format YYYY-MM-DD).');
    }
    const assignedUserKey = sanitizeShortText(input.assignedUserKey, 160);
    const assignedUserName = sanitizeShortText(input.assignedUserName, 120);
    if (!assignedUserKey || !assignedUserName) {
      throw new Error('Pilih petugas MOD yang dijadwalkan terlebih dahulu.');
    }
    const entry: ModScheduleEntry = {
      date,
      assignedUserKey,
      assignedUserName,
      assignedDepartment: sanitizeShortText(input.assignedDepartment, 100) || '-',
      updatedAt: new Date().toISOString(),
      updatedBy: actor.displayName,
    };

    const existingList = (this.state.schedules || []).filter((s) => s.date !== date);
    existingList.push(entry);
    existingList.sort((a, b) => b.date.localeCompare(a.date));
    this.state.schedules = existingList.slice(0, 400);

    this.pushHistory({
      category: 'mod_schedule_update',
      action: `Tetapkan Jadwal MOD ${date}`,
      summary: `${actor.displayName} menugaskan ${assignedUserName} sebagai MOD pada tanggal ${date}.`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: date,
    });

    this.persist();
    return entry;
  }

  deleteSchedule(dateRaw: string, actor: ModActorInfo): void {
    const date = sanitizeDateString(dateRaw, '');
    if (!date) {
      throw new Error('Tanggal jadwal MOD tidak valid.');
    }
    const list = this.state.schedules || [];
    const target = list.find((s) => s.date === date);
    if (!target) {
      throw new Error(`Tidak ada jadwal MOD untuk tanggal ${date}.`);
    }
    this.state.schedules = list.filter((s) => s.date !== date);

    this.pushHistory({
      category: 'mod_schedule_update',
      action: `Hapus Jadwal MOD ${date}`,
      summary: `${actor.displayName} menghapus penjadwalan MOD ${target.assignedUserName} untuk tanggal ${date}.`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: date,
    });

    this.persist();
  }

  regenerateTargetQr(subSectionId: string, actor: ModActorInfo): ModTargetConfig {
    const current = this.state.targets[subSectionId];
    const subTpl = this.getSubSection(subSectionId);
    if (!current || !subTpl) {
      throw new Error('Sub-section MOD tidak ditemukan.');
    }

    const next: ModTargetConfig = {
      ...current,
      verificationType: 'qr',
      qrToken: generateModQrToken(current.subNo),
      qrVersion: (current.qrVersion || 1) + 1,
      updatedAt: new Date().toISOString(),
      updatedBy: actor.displayName,
    };

    this.state.targets[subSectionId] = next;

    this.pushHistory({
      category: 'mod_qr_regenerate',
      action: `Perbarui QR Acak No ${subTpl.no}`,
      summary: `${actor.displayName} memperbarui QR Code verifikasi "${subTpl.title}" ke versi #${next.qrVersion}.`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
      relatedId: subSectionId,
    });

    this.persist();
    return next;
  }

  // ==========================================================================
  // Dedicated MOD Google Spreadsheet & Apps Script Sync
  // ==========================================================================

  private recordSyncOutcome(status: 'ok' | 'error', message: string, spreadsheetName?: string): void {
    const current = sanitizeStoredSheetsSync(this.state.sheetsSync);
    this.state.sheetsSync = {
      ...current,
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: status,
      lastSyncMessage: message.slice(0, 400),
      lastSyncedSpreadsheetName: spreadsheetName || current.lastSyncedSpreadsheetName,
    };
    this.persist();
  }

  updateSheetsSyncConfig(
    input: {
      enabled?: boolean;
      scriptUrl?: string;
      scriptSecret?: string;
      clearSecret?: boolean;
    },
    actor: ModActorInfo
  ): SheetsSyncPublicConfig {
    const current = sanitizeStoredSheetsSync(this.state.sheetsSync);
    const nextUrl =
      input.scriptUrl !== undefined
        ? validateGoogleAppsScriptUrl(input.scriptUrl).toString()
        : current.scriptUrl;
    const nextEnabled =
      typeof input.enabled === 'boolean' ? input.enabled : current.enabled;
    let nextSecret = current.scriptSecret;
    if (input.clearSecret) {
      nextSecret = '';
    } else if (typeof input.scriptSecret === 'string' && input.scriptSecret.trim()) {
      nextSecret = input.scriptSecret.trim().slice(0, 120);
    }

    if (nextEnabled && !nextUrl) {
      throw new Error('Isi URL Web App Google Apps Script (/exec) terlebih dahulu sebelum mengaktifkan Auto-Sync.');
    }

    this.state.sheetsSync = {
      ...current,
      enabled: nextEnabled,
      scriptUrl: nextUrl,
      scriptSecret: nextSecret,
    };

    this.pushHistory({
      category: 'sheets_sync',
      action: 'Update Pengaturan Spreadsheet MOD',
      summary: `${actor.displayName} memperbarui konfigurasi Google Spreadsheet MOD (${nextEnabled ? 'Auto-Sync Aktif' : 'Manual'}).`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department,
    });

    this.persist();
    return toPublicSheetsSync(this.state.sheetsSync);
  }

  async testGoogleSheetsConnection(override?: {
    scriptUrl?: string;
    scriptSecret?: string;
  }): Promise<{ message: string; spreadsheetName?: string }> {
    const current = sanitizeStoredSheetsSync(this.state.sheetsSync);
    const scriptUrl =
      override?.scriptUrl !== undefined
        ? validateGoogleAppsScriptUrl(override.scriptUrl).toString()
        : current.scriptUrl;
    const scriptSecret =
      override?.scriptSecret !== undefined && override.scriptSecret.trim()
        ? override.scriptSecret.trim()
        : current.scriptSecret;

    if (!scriptUrl) {
      throw new Error('URL Web App Google Apps Script MOD belum diisi.');
    }

    try {
      const resp = await callGoogleAppsScript({
        scriptUrl,
        scriptSecret,
        action: 'ping',
        payload: {},
      });
      const sheetName =
        typeof resp.spreadsheetName === 'string' ? resp.spreadsheetName : 'Spreadsheet MOD';
      const msg = `Terhubung ke ${sheetName}.`;
      this.recordSyncOutcome('ok', msg, sheetName);
      return { message: msg, spreadsheetName: sheetName };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menghubungi Google Apps Script MOD.';
      this.recordSyncOutcome('error', msg);
      throw new Error(msg);
    }
  }

  private buildSyncPayload(): Record<string, unknown> {
    const sections = this.ensureSectionsList();
    // Compact section representation for Sheets ModMeta so JSON never exceeds Google Sheets' 50,000-char cell limit
    const compactSections = sections.map((sec) => ({
      id: sec.id,
      order: sec.order,
      title: sec.title,
      subSections: sec.subSections.map((sub) => ({
        id: sub.id,
        no: sub.no,
        ...(sub.pdfHeaderNo ? { pdfHeaderNo: sub.pdfHeaderNo } : {}),
        sectionId: sub.sectionId,
        title: sub.title,
        ...(sub.pdfTitle && sub.pdfTitle !== sub.title ? { pdfTitle: sub.pdfTitle } : {}),
        ...(sub.instruction ? { instruction: sub.instruction } : {}),
        defaultVerificationType: sub.defaultVerificationType,
        questions: sub.questions,
      })),
    }));

    const targetsList = Object.values(this.state.targets)
      .sort((a, b) => a.subNo - b.subNo)
      .map((t) => ({
        ...t,
        referenceImageUrl: t.referenceImageUrl?.startsWith('data:image/')
          ? INLINE_IMAGE_PLACEHOLDER
          : t.referenceImageUrl || '',
      }));

    const submissionsList = this.state.submissions.slice(0, 400).map((sub) => {
      const tpl = this.getSubSection(sub.subSectionId);
      const sec = this.getSection(sub.sectionId);
      const safeAnswers: Record<string, ModAnswerEntry> = {};
      for (const [qId, ans] of Object.entries(sub.answers || {})) {
        safeAnswers[qId] = ans.photoUrl?.startsWith('data:image/')
          ? { ...ans, photoUrl: INLINE_IMAGE_PLACEHOLDER }
          : ans;
      }
      return {
        ...sub,
        answers: safeAnswers,
        sectionTitle: sec?.title || sub.sectionId,
        subTitle: tpl?.title || sub.subSectionId,
      };
    });

    return {
      app: 'MOD',
      exportedAt: new Date().toISOString(),
      sections: compactSections,
      submissions: submissionsList,
      targets: targetsList,
      schedules: (this.state.schedules || []).slice(0, 300),
      history: this.state.history.slice(0, 120),
      meta: {
        id: 'mod-meta-active',
        updatedAt: new Date().toISOString(),
        totalSubmissions: this.state.submissions.length,
        totalTargets: targetsList.length,
        sections: compactSections,
        schedules: (this.state.schedules || []).slice(0, 300),
      },
    };
  }

  async syncToGoogleSheetsNow(actor: ModActorInfo): Promise<{
    message: string;
    spreadsheetName?: string;
  }> {
    const cfg = sanitizeStoredSheetsSync(this.state.sheetsSync);
    if (!cfg.scriptUrl) {
      throw new Error('URL Web App Google Apps Script MOD belum dikonfigurasi.');
    }

    try {
      const resp = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_all',
        payload: this.buildSyncPayload(),
      });
      const sheetName =
        typeof resp.spreadsheetName === 'string'
          ? resp.spreadsheetName
          : cfg.lastSyncedSpreadsheetName || 'Spreadsheet MOD';
      const syncedSubCount =
        typeof resp.syncedCounts?.ModSubmissions === 'number'
          ? resp.syncedCounts.ModSubmissions
          : this.state.submissions.length;
      const msg = `Data MOD berhasil disinkronkan (${syncedSubCount} entri laporan) ke ${sheetName}.`;

      this.pushHistory({
        category: 'sheets_sync',
        action: 'Sinkronisasi Manual ke Spreadsheet MOD',
        summary: `${actor.displayName} menyinkronkan ${this.state.submissions.length} entri MOD ke ${sheetName}.`,
        actorKey: actor.userKey,
        actorName: actor.displayName,
        actorDepartment: actor.department,
      });

      this.recordSyncOutcome('ok', msg, sheetName);
      return { message: msg, spreadsheetName: sheetName };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal sinkronisasi ke Spreadsheet MOD.';
      this.recordSyncOutcome('error', msg);
      throw new Error(msg);
    }
  }

  async autoSyncToGoogleSheetsIfEnabled(): Promise<void> {
    const cfg = sanitizeStoredSheetsSync(this.state.sheetsSync);
    if (!cfg.enabled || !cfg.scriptUrl) return;
    try {
      const resp = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_all',
        payload: this.buildSyncPayload(),
      });
      const sheetName =
        typeof resp.spreadsheetName === 'string'
          ? resp.spreadsheetName
          : cfg.lastSyncedSpreadsheetName;
      this.recordSyncOutcome(
        'ok',
        'Auto-sync MOD berhasil.',
        sheetName
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Auto-sync MOD gagal.';
      this.recordSyncOutcome('error', msg);
    }
  }

  async pullFromGoogleSheets(actor: ModActorInfo): Promise<{
    message: string;
    spreadsheetName?: string;
  }> {
    const cfg = sanitizeStoredSheetsSync(this.state.sheetsSync);
    if (!cfg.scriptUrl) {
      throw new Error('URL Web App Google Apps Script MOD belum dikonfigurasi.');
    }

    try {
      const resp = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'fetch_all',
        payload: {},
      });
      const remoteData = (resp.payload && typeof resp.payload === 'object'
        ? resp.payload
        : resp) as {
        sections?: ModSectionTemplate[];
        submissions?: ModSubSectionSubmission[];
        targets?: ModTargetConfig[];
        schedules?: ModScheduleEntry[];
        history?: ModHistoryEntry[];
      };

      const nextSections = Array.isArray(remoteData.sections) && remoteData.sections.length > 0
        ? normalizeSections(remoteData.sections)
        : this.ensureSectionsList();
      const validSubIds = new Set(
        nextSections.flatMap((s) => s.subSections.map((sub) => sub.id))
      );

      const targetMap: Record<string, ModTargetConfig> = { ...this.state.targets };
      if (Array.isArray(remoteData.targets)) {
        for (const t of remoteData.targets) {
          if (t && typeof t.subSectionId === 'string' && validSubIds.has(t.subSectionId)) {
            const existingRef = targetMap[t.subSectionId]?.referenceImageUrl || '';
            const incomingRef =
              t.referenceImageUrl === INLINE_IMAGE_PLACEHOLDER
                ? existingRef
                : t.referenceImageUrl;
            targetMap[t.subSectionId] = {
              ...t,
              referenceImageUrl: incomingRef,
            };
          }
        }
      }

      const existingSubMap = new Map(this.state.submissions.map((s) => [s.id, s]));
      const mergedRemoteSubmissions = Array.isArray(remoteData.submissions)
        ? remoteData.submissions.map((sub) => {
            const localSub = existingSubMap.get(sub.id);
            if (!localSub || !sub.answers) return sub;
            const restoredAnswers: Record<string, ModAnswerEntry> = { ...sub.answers };
            for (const [qId, ans] of Object.entries(restoredAnswers)) {
              if (
                ans?.photoUrl === INLINE_IMAGE_PLACEHOLDER &&
                localSub.answers?.[qId]?.photoUrl
              ) {
                restoredAnswers[qId] = {
                  ...ans,
                  photoUrl: localSub.answers[qId].photoUrl,
                };
              }
            }
            return { ...sub, answers: restoredAnswers };
          })
        : this.state.submissions;

      const remoteSchedules = Array.isArray(remoteData.schedules)
        ? remoteData.schedules
        : Array.isArray((remoteData as { meta?: { schedules?: ModScheduleEntry[] } }).meta?.schedules)
        ? (remoteData as { meta?: { schedules?: ModScheduleEntry[] } }).meta!.schedules
        : this.state.schedules;

      const nextState = this.normalizeState({
        ...this.state,
        sections: nextSections,
        targets: targetMap,
        schedules: remoteSchedules,
        submissions: mergedRemoteSubmissions,
        history: Array.isArray(remoteData.history)
          ? remoteData.history
          : this.state.history,
        sheetsSync: this.state.sheetsSync,
      });
      this.state = nextState;

      const sheetName =
        typeof resp.spreadsheetName === 'string'
          ? resp.spreadsheetName
          : cfg.lastSyncedSpreadsheetName || 'Spreadsheet MOD';
      const msg = `Berhasil memulihkan ${nextState.submissions.length} entri MOD dari ${sheetName}.`;

      this.pushHistory({
        category: 'sheets_sync',
        action: 'Pulihkan Data dari Spreadsheet MOD',
        summary: `${actor.displayName} memulihkan data MOD dari Google Spreadsheet (${nextState.submissions.length} entri).`,
        actorKey: actor.userKey,
        actorName: actor.displayName,
        actorDepartment: actor.department,
      });

      this.recordSyncOutcome('ok', msg, sheetName);
      return { message: msg, spreadsheetName: sheetName };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memulihkan data dari Spreadsheet MOD.';
      this.recordSyncOutcome('error', msg);
      throw new Error(msg);
    }
  }
}

export const modStore = IS_CLOUDFLARE_RUNTIME
  ? (undefined as unknown as ModStore)
  : new ModStore();
