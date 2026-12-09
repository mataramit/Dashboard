import fs from 'fs';
import path from 'path';
import {
  callGoogleAppsScript,
  sanitizeStoredSheetsSync,
  toPublicSheetsSync,
  validateGoogleAppsScriptUrl,
  type SheetsSyncPublicConfig,
  type SheetsSyncStoredConfig,
} from './appsScriptSync.ts';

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
  startTime: string; // HH:mm
  endTime: string; // HH:mm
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
  mealDate: string; // YYYY-MM-DD (WITA)
  mealTime: string; // HH:mm:ss (WITA)
  scannedAt: string; // ISO UTC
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
  ratingValue?: number; // 1..5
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

export interface MealDeletedAttendanceMarker {
  id: string;
  deletedAt: string;
  deletedBy: string;
  reason: string;
}

export interface MealDatabaseState {
  sections: MealSection[];
  qrConfig: MealQrConfig;
  attendances: MealAttendanceRecord[];
  deletedAttendances?: MealDeletedAttendanceMarker[];
  feedbackQuestions: MealFeedbackQuestion[];
  feedbackCampaigns: MealFeedbackCampaign[];
  feedbackSubmissions: MealFeedbackSubmission[];
  history: MealHistoryEntry[];
  sheetsSync?: SheetsSyncStoredConfig;
}

export interface MealActorInfo {
  userKey: string;
  displayName: string;
  department: string;
}

export interface MealFeedbackQuestionStat {
  questionId: string;
  prompt: string;
  type: MealFeedbackQuestionType;
  responseCount: number;
  averageRating: number | null;
  scorePoints: number | null; // 0..100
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
  sheetsSync: SheetsSyncPublicConfig | null;
}

interface MealStoreOptions {
  skipDisk?: boolean;
  initialState?: MealDatabaseState | null;
  onChange?: (state: MealDatabaseState) => void;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const MEAL_DB_FILE = path.join(DATA_DIR, 'meal-db.json');
const MAX_ATTENDANCE_RECORDS = 5000;
const MAX_HISTORY_ENTRIES = 1500;
const MAX_SUBMISSIONS = 4000;

function randomId(prefix: string): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${raw}`;
}

export function generateMealQrToken(): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.toUpperCase();
  return `ASTON-MEAL-${raw}`;
}

/**
 * Returns current or given instant in Asia/Makassar (WITA, UTC+8)
 */
export function getWitaDateAndTime(date: Date = new Date()): {
  mealDate: string;
  mealTime: string;
  minutesOfDay: number;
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
    mealDate: `${year}-${month}-${day}`,
    mealTime: `${hh}:${mm}:${ss}`,
    minutesOfDay: wita.getUTCHours() * 60 + wita.getUTCMinutes(),
    iso: date.toISOString(),
  };
}

function parseHhMmToMinutes(hhmm: string): number | null {
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

function isMinutesWithinWindow(
  currentMin: number,
  startStr: string,
  endStr: string
): boolean {
  const start = parseHhMmToMinutes(startStr);
  const end = parseHhMmToMinutes(endStr);
  if (start === null || end === null) return false;
  if (start <= end) {
    return currentMin >= start && currentMin <= end;
  }
  // Overnight shift (e.g. 20:00 - 03:00)
  return currentMin >= start || currentMin <= end;
}

export function resolveActiveSection(
  sections: MealSection[],
  now: Date = new Date()
): MealSection | null {
  const active = [...sections]
    .filter((s) => s.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  if (active.length === 0) return null;
  const { minutesOfDay } = getWitaDateAndTime(now);
  const matched = active.find((s) =>
    isMinutesWithinWindow(minutesOfDay, s.startTime, s.endTime)
  );
  return matched ?? active[0];
}

function createDefaultSections(): MealSection[] {
  return [
    {
      id: 'sec-siang',
      name: 'Siang',
      startTime: '11:00',
      endTime: '15:00',
      isActive: true,
      sortOrder: 1,
    },
    {
      id: 'sec-sore',
      name: 'Sore',
      startTime: '16:00',
      endTime: '19:30',
      isActive: true,
      sortOrder: 2,
    },
    {
      id: 'sec-malam',
      name: 'Malam',
      startTime: '20:00',
      endTime: '03:00',
      isActive: true,
      sortOrder: 3,
    },
  ];
}

function createSeedState(): MealDatabaseState {
  const now = new Date().toISOString();
  return {
    sections: createDefaultSections(),
    qrConfig: {
      token: generateMealQrToken(),
      version: 1,
      updatedAt: now,
      updatedBy: 'Sistem',
    },
    attendances: [],
    deletedAttendances: [],
    feedbackQuestions: [],
    feedbackCampaigns: [],
    feedbackSubmissions: [],
    history: [],
    sheetsSync: {
      enabled: true,
      scriptUrl:
        'https://script.google.com/macros/s/AKfycbyBXc8HZEeFW67qZ5F4q0iATYOjODz6yCbvbSpJ3k8NoQAIdMfB1TmItsacODVieazPbg/exec',
      scriptSecret: '',
    },
  };
}

function sanitizeTimeStr(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function computeFeedbackAnalytics(
  campaign: MealFeedbackCampaign,
  allSubmissions: MealFeedbackSubmission[]
): MealFeedbackAnalytics {
  const submissions = allSubmissions.filter((s) => s.campaignId === campaign.id);
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  let ratingSum = 0;
  let ratingCount = 0;
  let yesNoTotal = 0;
  let yesTotal = 0;

  const questionStats: MealFeedbackQuestionStat[] = campaign.questions.map((q) => {
    const qRatingCounts: Record<1 | 2 | 3 | 4 | 5, number> = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
    };
    let qSum = 0;
    let qCount = 0;
    let qYes = 0;
    let qNo = 0;
    let qResponses = 0;
    const textResponses: MealFeedbackQuestionStat['textResponses'] = [];

    for (const sub of submissions) {
      const ans = sub.answers.find((a) => a.questionId === q.id);
      if (!ans) continue;
      qResponses += 1;

      if (q.type === 'rating' && typeof ans.ratingValue === 'number') {
        const val = Math.min(5, Math.max(1, Math.round(ans.ratingValue))) as
          | 1
          | 2
          | 3
          | 4
          | 5;
        qRatingCounts[val] += 1;
        distribution[val] += 1;
        qSum += val;
        qCount += 1;
        ratingSum += val;
        ratingCount += 1;
      } else if (q.type === 'yes_no' && ans.yesNoValue) {
        yesNoTotal += 1;
        if (ans.yesNoValue === 'ya') {
          qYes += 1;
          yesTotal += 1;
        } else {
          qNo += 1;
        }
      } else if (q.type === 'text' && ans.textValue?.trim()) {
        textResponses.push({
          userName: sub.userName,
          department: sub.department,
          submittedAt: sub.submittedAt,
          text: ans.textValue.trim(),
        });
      }
    }

    let avgRating: number | null = null;
    let scorePoints: number | null = null;
    if (q.type === 'rating' && qCount > 0) {
      avgRating = Math.round((qSum / qCount) * 100) / 100;
      scorePoints = Math.round(((qSum / qCount) / 5) * 1000) / 10;
    } else if (q.type === 'yes_no' && qYes + qNo > 0) {
      scorePoints = Math.round((qYes / (qYes + qNo)) * 1000) / 10;
      avgRating = Math.round(((qYes / (qYes + qNo)) * 4 + 1) * 100) / 100;
    }

    return {
      questionId: q.id,
      prompt: q.prompt,
      type: q.type,
      responseCount: qResponses,
      averageRating: avgRating,
      scorePoints,
      ratingCounts: qRatingCounts,
      yesCount: qYes,
      noCount: qNo,
      textResponses,
    };
  });

  let overallAvgRating = 0;
  let overallScorePoints = 0;

  if (ratingCount > 0) {
    overallAvgRating = Math.round((ratingSum / ratingCount) * 100) / 100;
    overallScorePoints = Math.round(((ratingSum / ratingCount) / 5) * 1000) / 10;
  } else if (yesNoTotal > 0) {
    const ratio = yesTotal / yesNoTotal;
    overallScorePoints = Math.round(ratio * 1000) / 10;
    overallAvgRating = Math.round((ratio * 4 + 1) * 100) / 100;
  }

  let decision: MealFeedbackAnalytics['decision'];
  if (submissions.length === 0 || (ratingCount === 0 && yesNoTotal === 0)) {
    decision = {
      code: 'no_data',
      label: 'Belum Ada Penilaian',
      recommendation:
        'Belum ada data penilaian terukur untuk periode ini. Kumpulkan jawaban feedback dari karyawan terlebih dahulu.',
    };
  } else if (overallScorePoints >= 80) {
    decision = {
      code: 'retain',
      label: 'Kantin Dipertahankan',
      recommendation:
        'Skor kepuasan karyawan mencapai >= 80 poin. Pengelola kantin layak dipertahankan dengan menjaga kualitas rasa, kebersihan, dan porsi.',
    };
  } else if (overallScorePoints >= 60) {
    decision = {
      code: 'improve',
      label: 'Kualitas Makanan Harus Ditingkatkan',
      recommendation:
        'Skor kepuasan berada di rentang 60–79 poin. Perlu perbaikan kualitas makanan, variasi menu, dan kebersihan kantin pada poin penilaian terendah.',
    };
  } else {
    decision = {
      code: 'replace',
      label: 'Sebaiknya Kantin Diganti',
      recommendation:
        'Skor kepuasan karyawan di bawah 60 poin. Disarankan evaluasi ketat atau mengganti vendor/pengelola kantin.',
    };
  }

  return {
    campaignId: campaign.id,
    campaignTitle: campaign.title,
    totalResponses: submissions.length,
    totalRatingsCount: ratingCount,
    overallAvgRating,
    overallScorePoints,
    ratingDistribution: distribution,
    decision,
    questionStats,
  };
}

const IS_CLOUDFLARE_RUNTIME =
  typeof (globalThis as Record<string, unknown>).WebSocketPair !== 'undefined' ||
  (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers');

export class MealStore {
  private readonly skipDisk: boolean;
  private readonly onChange?: (state: MealDatabaseState) => void;
  private state: MealDatabaseState;

  constructor(options: MealStoreOptions = {}) {
    this.skipDisk = Boolean(options.skipDisk) || IS_CLOUDFLARE_RUNTIME;
    this.onChange = options.onChange;
    if (options.initialState) {
      this.state = this.hydrateState(options.initialState);
    } else if (!this.skipDisk) {
      this.state = this.loadFromDisk();
    } else {
      this.state = createSeedState();
    }
  }

  private hydrateState(raw: Partial<MealDatabaseState> | null): MealDatabaseState {
    const seed = createSeedState();
    if (!raw || typeof raw !== 'object') return seed;

    const sections =
      Array.isArray(raw.sections) && raw.sections.length > 0
        ? raw.sections
            .filter((s) => s && typeof s.name === 'string' && s.name.trim())
            .map((s, idx) => ({
              id: String(s.id || `sec-${idx + 1}`),
              name: String(s.name).trim().slice(0, 50),
              startTime: sanitizeTimeStr(s.startTime, '11:00'),
              endTime: sanitizeTimeStr(s.endTime, '15:00'),
              isActive: s.isActive !== false,
              sortOrder:
                typeof s.sortOrder === 'number' && Number.isFinite(s.sortOrder)
                  ? s.sortOrder
                  : idx + 1,
            }))
        : seed.sections;

    const qrConfig: MealQrConfig =
      raw.qrConfig &&
      typeof raw.qrConfig.token === 'string' &&
      raw.qrConfig.token.trim()
        ? {
            token: raw.qrConfig.token.trim(),
            version:
              typeof raw.qrConfig.version === 'number' && raw.qrConfig.version >= 1
                ? raw.qrConfig.version
                : 1,
            updatedAt: String(raw.qrConfig.updatedAt || seed.qrConfig.updatedAt),
            updatedBy: String(raw.qrConfig.updatedBy || 'HR'),
          }
        : seed.qrConfig;

    const attendances = Array.isArray(raw.attendances)
      ? raw.attendances.slice(0, MAX_ATTENDANCE_RECORDS)
      : [];

    const deletedAttendances = Array.isArray(raw.deletedAttendances)
      ? raw.deletedAttendances.slice(0, 250)
      : [];

    const feedbackQuestions = Array.isArray(raw.feedbackQuestions)
      ? raw.feedbackQuestions
      : [];

    const feedbackCampaigns = Array.isArray(raw.feedbackCampaigns)
      ? raw.feedbackCampaigns
      : [];

    const feedbackSubmissions = Array.isArray(raw.feedbackSubmissions)
      ? raw.feedbackSubmissions.slice(0, MAX_SUBMISSIONS)
      : [];

    const history = Array.isArray(raw.history)
      ? raw.history.slice(0, MAX_HISTORY_ENTRIES)
      : [];

    return {
      sections,
      qrConfig,
      attendances,
      deletedAttendances,
      feedbackQuestions,
      feedbackCampaigns,
      feedbackSubmissions,
      history,
      sheetsSync:
        raw.sheetsSync !== undefined
          ? sanitizeStoredSheetsSync(raw.sheetsSync)
          : seed.sheetsSync,
    };
  }

  private loadFromDisk(): MealDatabaseState {
    if (this.skipDisk) {
      return createSeedState();
    }
    try {
      if (fs.existsSync(MEAL_DB_FILE)) {
        const raw = fs.readFileSync(MEAL_DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<MealDatabaseState>;
        return this.hydrateState(parsed);
      }
    } catch {
      // Fallback to fresh seed if unreadable
    }
    const seeded = createSeedState();
    this.save(seeded);
    return seeded;
  }

  private save(nextState?: MealDatabaseState): void {
    if (nextState) {
      this.state = nextState;
    }
    if (!this.skipDisk) {
      try {
        if (!fs.existsSync(DATA_DIR)) {
          fs.mkdirSync(DATA_DIR, { recursive: true });
        }
        const tmpFile = `${MEAL_DB_FILE}.tmp`;
        fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
        fs.renameSync(tmpFile, MEAL_DB_FILE);
      } catch {
        // Non-fatal in constrained filesystems
      }
    }
    if (this.onChange) {
      this.onChange(this.state);
    }
  }

  private pushHistory(entry: Omit<MealHistoryEntry, 'id' | 'timestamp'>): void {
    const record: MealHistoryEntry = {
      ...entry,
      id: randomId('mhist'),
      timestamp: new Date().toISOString(),
    };
    this.state.history.unshift(record);
    if (this.state.history.length > MAX_HISTORY_ENTRIES) {
      this.state.history = this.state.history.slice(0, MAX_HISTORY_ENTRIES);
    }
  }

  private getActiveCampaign(): MealFeedbackCampaign | null {
    return this.state.feedbackCampaigns.find((c) => c.isActive) ?? null;
  }

  public hasUserSubmittedCampaign(campaignId: string, userKey: string): boolean {
    const cleanKey = userKey.trim().toLowerCase();
    return this.state.feedbackSubmissions.some(
      (s) => s.campaignId === campaignId && s.userKey.toLowerCase() === cleanKey
    );
  }

  public getSnapshotForActor(
    actor: MealActorInfo,
    roles: {
      isStaff: boolean;
      isCanteen: boolean;
      isHr: boolean;
    }
  ): MealRoleSnapshot {
    const now = new Date();
    const { mealDate, mealTime } = getWitaDateAndTime(now);
    const currentSec = resolveActiveSection(this.state.sections, now);
    const activeCampaign = this.getActiveCampaign();
    const hasSubmittedActive = activeCampaign
      ? this.hasUserSubmittedCampaign(activeCampaign.id, actor.userKey)
      : false;

    const sortedAttendances = [...this.state.attendances].sort((a, b) =>
      b.scannedAt.localeCompare(a.scannedAt)
    );
    const todayAttendances = sortedAttendances.filter(
      (a) => a.mealDate === mealDate
    );
    const myAttendances = sortedAttendances.filter(
      (a) => a.staffKey.toLowerCase() === actor.userKey.toLowerCase()
    );

    if (roles.isHr) {
      const sortedCampaigns = [...this.state.feedbackCampaigns].sort((a, b) =>
        b.deployedAt.localeCompare(a.deployedAt)
      );
      const targetCampaign = activeCampaign ?? sortedCampaigns[0] ?? null;
      const allCampaignAnalytics = sortedCampaigns.map((c) =>
        computeFeedbackAnalytics(c, this.state.feedbackSubmissions)
      );
      const analytics = targetCampaign
        ? computeFeedbackAnalytics(targetCampaign, this.state.feedbackSubmissions)
        : null;

      return {
        todayDate: mealDate,
        currentTimeWita: mealTime,
        activeSectionId: currentSec?.id ?? null,
        sections: [...this.state.sections].sort((a, b) => a.sortOrder - b.sortOrder),
        qrConfig: { ...this.state.qrConfig },
        todayAttendances,
        attendances: sortedAttendances,
        myAttendances,
        feedbackQuestions: [...this.state.feedbackQuestions],
        activeCampaign,
        hasSubmittedActiveCampaign: hasSubmittedActive,
        campaigns: sortedCampaigns,
        submissions: [...this.state.feedbackSubmissions].sort((a, b) =>
          b.submittedAt.localeCompare(a.submittedAt)
        ),
        analytics,
        allCampaignAnalytics,
        history: [...this.state.history],
        sheetsSync: toPublicSheetsSync(this.state.sheetsSync),
      };
    }

    if (roles.isCanteen && !roles.isStaff) {
      // Ibu Kantin view: ONLY today's attendance sorted newest-first with submit time
      return {
        todayDate: mealDate,
        currentTimeWita: mealTime,
        activeSectionId: currentSec?.id ?? null,
        sections: [...this.state.sections]
          .filter((s) => s.isActive)
          .sort((a, b) => a.sortOrder - b.sortOrder),
        qrConfig: null,
        todayAttendances,
        attendances: [],
        myAttendances: [],
        feedbackQuestions: [],
        activeCampaign: null,
        hasSubmittedActiveCampaign: true,
        campaigns: [],
        submissions: [],
        analytics: null,
        allCampaignAnalytics: [],
        history: [],
        sheetsSync: null,
      };
    }

    // Staff / Karyawan (or mixed Staff + Canteen without HR):
    return {
      todayDate: mealDate,
      currentTimeWita: mealTime,
      activeSectionId: currentSec?.id ?? null,
      sections: [...this.state.sections]
        .filter((s) => s.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
      qrConfig: null, // Never expose secret QR token to staff API response!
      todayAttendances: roles.isCanteen ? todayAttendances : [],
      attendances: [],
      myAttendances: myAttendances.slice(0, 60),
      feedbackQuestions: [],
      activeCampaign,
      hasSubmittedActiveCampaign: hasSubmittedActive,
      campaigns: [],
      submissions: [],
      analytics: null,
      allCampaignAnalytics: [],
      history: [],
      sheetsSync: null,
    };
  }

  public recordQrScan(
    input: { qrCode: string; sectionId?: string },
    actor: MealActorInfo
  ): MealAttendanceRecord {
    const activeCampaign = this.getActiveCampaign();
    if (
      activeCampaign &&
      activeCampaign.questions.length > 0 &&
      !this.hasUserSubmittedCampaign(activeCampaign.id, actor.userKey)
    ) {
      const err = new Error(
        `Survei Feedback Kantin "${activeCampaign.title}" sedang berlangsung. Selesaikan pengisian feedback terlebih dahulu sebelum absen makan.`
      ) as Error & { code?: string; statusCode?: number };
      err.code = 'FEEDBACK_REQUIRED';
      err.statusCode = 403;
      throw err;
    }

    const scannedToken = String(input.qrCode || '').trim();
    if (!scannedToken) {
      throw new Error('Kode QR tidak terbaca. Silakan arahkan kamera ke QR Code kantin.');
    }

    if (scannedToken !== this.state.qrConfig.token) {
      throw new Error(
        'QR Code tidak valid atau sudah diganti HR. Pastikan memindai QR Code terbaru.'
      );
    }

    const now = new Date();
    const { mealDate, mealTime, iso } = getWitaDateAndTime(now);
    const activeSections = [...this.state.sections]
      .filter((s) => s.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    if (activeSections.length === 0) {
      throw new Error('Belum ada sesi makan aktif yang diatur HR.');
    }

    const requestedSection = input.sectionId
      ? activeSections.find((s) => s.id === String(input.sectionId).trim())
      : undefined;
    const section = requestedSection ?? resolveActiveSection(this.state.sections, now) ?? activeSections[0];

    const duplicate = this.state.attendances.find(
      (a) =>
        a.staffKey.toLowerCase() === actor.userKey.toLowerCase() &&
        a.mealDate === mealDate &&
        a.sectionId === section.id
    );
    if (duplicate) {
      throw new Error(
        `Anda sudah absen makan sesi ${section.name} hari ini pada jam ${duplicate.mealTime} WITA.`
      );
    }

    const record: MealAttendanceRecord = {
      id: randomId('meal'),
      staffKey: actor.userKey,
      staffName: actor.displayName,
      department: actor.department || '-',
      sectionId: section.id,
      sectionName: section.name,
      mealDate,
      mealTime,
      scannedAt: iso,
      qrVersion: this.state.qrConfig.version,
    };

    this.state.attendances.unshift(record);
    if (this.state.attendances.length > MAX_ATTENDANCE_RECORDS) {
      this.state.attendances = this.state.attendances.slice(0, MAX_ATTENDANCE_RECORDS);
    }

    this.pushHistory({
      category: 'meal_scan',
      action: 'Absen Makan (QR)',
      summary: `${record.staffName} (${record.department}) absen makan sesi ${record.sectionName} pada ${record.mealDate} ${record.mealTime} WITA.`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || '-',
      relatedId: record.id,
    });

    this.save();
    return record;
  }

  public regenerateQr(actor: MealActorInfo): MealQrConfig {
    const now = new Date().toISOString();
    const nextVersion = (this.state.qrConfig?.version || 0) + 1;
    this.state.qrConfig = {
      token: generateMealQrToken(),
      version: nextVersion,
      updatedAt: now,
      updatedBy: actor.displayName,
    };

    this.pushHistory({
      category: 'qr_regenerate',
      action: 'Perbarui QR Code Kantin',
      summary: `HR (${actor.displayName}) memperbarui QR Code absensi makan ke versi v${nextVersion}. QR lama otomatis dinonaktifkan.`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'HR',
      relatedId: `qr-v${nextVersion}`,
    });

    this.save();
    return { ...this.state.qrConfig };
  }

  public saveSections(
    sectionsInput: Array<{
      id?: string;
      name: string;
      startTime: string;
      endTime: string;
      isActive?: boolean;
    }>,
    actor: MealActorInfo
  ): MealSection[] {
    if (!Array.isArray(sectionsInput) || sectionsInput.length === 0) {
      throw new Error('Minimal harus ada 1 section waktu makan (misal Siang, Sore, Malam).');
    }

    const cleaned: MealSection[] = [];
    const seenNames = new Set<string>();

    for (let i = 0; i < sectionsInput.length; i++) {
      const item = sectionsInput[i];
      const name = String(item?.name || '').trim().slice(0, 50);
      if (!name) {
        throw new Error(`Nama section baris ke-${i + 1} wajib diisi.`);
      }
      const lower = name.toLowerCase();
      if (seenNames.has(lower)) {
        throw new Error(`Nama section "${name}" duplikat.`);
      }
      seenNames.add(lower);

      const id =
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 60)
          : randomId('sec');

      cleaned.push({
        id,
        name,
        startTime: sanitizeTimeStr(item.startTime, '11:00'),
        endTime: sanitizeTimeStr(item.endTime, '15:00'),
        isActive: item.isActive !== false,
        sortOrder: i + 1,
      });
    }

    this.state.sections = cleaned;
    this.pushHistory({
      category: 'section_update',
      action: 'Simpan Pengaturan Section Makan',
      summary: `HR (${actor.displayName}) memperbarui ${cleaned.length} section makan: ${cleaned.map((s) => `${s.name} (${s.startTime}-${s.endTime})`).join(', ')}.`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'HR',
    });

    this.save();
    return [...this.state.sections];
  }

  public updateAttendance(
    id: string,
    patch: {
      sectionId?: string;
      mealDate?: string;
      mealTime?: string;
      staffName?: string;
      department?: string;
      reason: string;
    },
    actor: MealActorInfo
  ): MealAttendanceRecord | null {
    const reason = String(patch.reason || '').trim().slice(0, 300);
    if (reason.length < 3) {
      throw new Error('Alasan (reason) wajib diisi minimal 3 karakter saat mengubah data absensi.');
    }

    const idx = this.state.attendances.findIndex((a) => a.id === id);
    if (idx === -1) return null;

    const current = this.state.attendances[idx];
    let nextSectionId = current.sectionId;
    let nextSectionName = current.sectionName;

    if (patch.sectionId && patch.sectionId.trim()) {
      const sec = this.state.sections.find((s) => s.id === patch.sectionId!.trim());
      if (!sec) {
        throw new Error('Section waktu makan yang dipilih tidak ditemukan.');
      }
      nextSectionId = sec.id;
      nextSectionName = sec.name;
    }

    let nextDate = current.mealDate;
    if (typeof patch.mealDate === 'string' && patch.mealDate.trim()) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(patch.mealDate.trim())) {
        throw new Error('Format tanggal harus YYYY-MM-DD.');
      }
      nextDate = patch.mealDate.trim();
    }

    let nextTime = current.mealTime;
    if (typeof patch.mealTime === 'string' && patch.mealTime.trim()) {
      const t = patch.mealTime.trim();
      if (/^\d{2}:\d{2}$/.test(t)) {
        nextTime = `${t}:00`;
      } else if (/^\d{2}:\d{2}:\d{2}$/.test(t)) {
        nextTime = t;
      } else {
        throw new Error('Format jam harus HH:mm atau HH:mm:ss.');
      }
    }

    const nextStaffName =
      typeof patch.staffName === 'string' && patch.staffName.trim()
        ? patch.staffName.trim().slice(0, 100)
        : current.staffName;
    const nextDepartment =
      typeof patch.department === 'string' && patch.department.trim()
        ? patch.department.trim().slice(0, 80)
        : current.department;

    const now = new Date().toISOString();
    const updated: MealAttendanceRecord = {
      ...current,
      staffName: nextStaffName,
      department: nextDepartment,
      sectionId: nextSectionId,
      sectionName: nextSectionName,
      mealDate: nextDate,
      mealTime: nextTime,
      editedAt: now,
      editedBy: actor.displayName,
      editReason: reason,
    };

    this.state.attendances[idx] = updated;
    this.pushHistory({
      category: 'attendance_edit',
      action: 'Edit Absensi Makan (HR)',
      summary: `${current.staffName} [${current.sectionName} ${current.mealDate} ${current.mealTime}] -> [${updated.staffName} · ${updated.sectionName} ${updated.mealDate} ${updated.mealTime}].`,
      reason,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'HR',
      relatedId: updated.id,
    });

    this.save();
    return updated;
  }

  public deleteAttendance(
    id: string,
    reasonRaw: string,
    actor: MealActorInfo
  ): boolean {
    const reason = String(reasonRaw || '').trim().slice(0, 300);
    if (reason.length < 3) {
      throw new Error('Alasan (reason) wajib diisi minimal 3 karakter sebelum menghapus data absensi.');
    }

    const idx = this.state.attendances.findIndex((a) => a.id === id);
    if (idx === -1) return false;

    const removed = this.state.attendances[idx];
    this.state.attendances.splice(idx, 1);

    const markers = Array.isArray(this.state.deletedAttendances)
      ? this.state.deletedAttendances
      : [];
    markers.unshift({
      id: removed.id,
      deletedAt: new Date().toISOString(),
      deletedBy: actor.displayName,
      reason,
    });
    this.state.deletedAttendances = markers.slice(0, 250);

    this.pushHistory({
      category: 'attendance_delete',
      action: 'Hapus Absensi Makan (HR)',
      summary: `Menghapus absensi ${removed.staffName} (${removed.department}) sesi ${removed.sectionName} tanggal ${removed.mealDate} jam ${removed.mealTime} WITA.`,
      reason,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'HR',
      relatedId: removed.id,
    });

    this.save();
    return true;
  }

  public createFeedbackQuestion(
    input: { prompt: string; type?: MealFeedbackQuestionType; required?: boolean },
    actor: MealActorInfo
  ): MealFeedbackQuestion {
    const prompt = String(input.prompt || '').trim().slice(0, 280);
    if (prompt.length < 3) {
      throw new Error('Teks pertanyaan feedback wajib diisi minimal 3 karakter.');
    }
    const type: MealFeedbackQuestionType =
      input.type === 'yes_no' || input.type === 'text' ? input.type : 'rating';
    const now = new Date().toISOString();
    const question: MealFeedbackQuestion = {
      id: randomId('mfbq'),
      prompt,
      type,
      required: input.required !== false,
      createdAt: now,
      updatedAt: now,
    };
    this.state.feedbackQuestions.push(question);

    this.pushHistory({
      category: 'feedback_question_update',
      action: 'Tambah Pertanyaan Feedback Kantin',
      summary: `HR (${actor.displayName}) menambahkan pertanyaan (${type}): "${prompt}".`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'HR',
      relatedId: question.id,
    });

    this.save();
    return question;
  }

  public updateFeedbackQuestion(
    id: string,
    patch: { prompt?: string; type?: MealFeedbackQuestionType; required?: boolean },
    actor: MealActorInfo
  ): MealFeedbackQuestion | null {
    const idx = this.state.feedbackQuestions.findIndex((q) => q.id === id);
    if (idx === -1) return null;
    const current = this.state.feedbackQuestions[idx];
    const prompt =
      patch.prompt !== undefined
        ? String(patch.prompt).trim().slice(0, 280)
        : current.prompt;
    if (prompt.length < 3) {
      throw new Error('Teks pertanyaan feedback minimal 3 karakter.');
    }
    const type: MealFeedbackQuestionType =
      patch.type === 'rating' || patch.type === 'yes_no' || patch.type === 'text'
        ? patch.type
        : current.type;
    const updated: MealFeedbackQuestion = {
      ...current,
      prompt,
      type,
      required: patch.required !== undefined ? Boolean(patch.required) : current.required,
      updatedAt: new Date().toISOString(),
    };
    this.state.feedbackQuestions[idx] = updated;

    this.pushHistory({
      category: 'feedback_question_update',
      action: 'Ubah Pertanyaan Feedback Kantin',
      summary: `HR (${actor.displayName}) memperbarui pertanyaan: "${updated.prompt}".`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'HR',
      relatedId: updated.id,
    });

    this.save();
    return updated;
  }

  public deleteFeedbackQuestion(id: string, actor: MealActorInfo): boolean {
    const idx = this.state.feedbackQuestions.findIndex((q) => q.id === id);
    if (idx === -1) return false;
    const removed = this.state.feedbackQuestions[idx];
    this.state.feedbackQuestions.splice(idx, 1);

    this.pushHistory({
      category: 'feedback_question_update',
      action: 'Hapus Pertanyaan Feedback Kantin',
      summary: `HR (${actor.displayName}) menghapus pertanyaan: "${removed.prompt}".`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'HR',
      relatedId: removed.id,
    });

    this.save();
    return true;
  }

  public deployFeedbackCampaign(
    titleRaw: string | undefined,
    actor: MealActorInfo
  ): MealFeedbackCampaign {
    if (this.state.feedbackQuestions.length === 0) {
      throw new Error('Tambahkan minimal 1 pertanyaan feedback sebelum melakukan Deploy.');
    }

    const now = new Date();
    const { mealDate, iso } = getWitaDateAndTime(now);
    const cleanTitle =
      (titleRaw && titleRaw.trim().slice(0, 120)) ||
      `Survei Feedback Kantin (${mealDate})`;

    // Close any currently active campaign
    for (const c of this.state.feedbackCampaigns) {
      if (c.isActive) {
        c.isActive = false;
        c.closedAt = iso;
        c.closedBy = actor.displayName;
      }
    }

    const campaign: MealFeedbackCampaign = {
      id: randomId('cmp'),
      title: cleanTitle,
      isActive: true,
      deployedAt: iso,
      deployedBy: actor.displayName,
      questions: this.state.feedbackQuestions.map((q) => ({ ...q })),
    };

    this.state.feedbackCampaigns.unshift(campaign);

    this.pushHistory({
      category: 'feedback_deploy',
      action: 'Deploy Feedback Kantin',
      summary: `HR (${actor.displayName}) men-deploy "${campaign.title}" (${campaign.questions.length} pertanyaan). Karyawan wajib isi sebelum scan absen makan.`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'HR',
      relatedId: campaign.id,
    });

    this.save();
    return campaign;
  }

  public closeFeedbackCampaign(
    campaignId: string,
    actor: MealActorInfo
  ): MealFeedbackCampaign | null {
    const target = this.state.feedbackCampaigns.find((c) => c.id === campaignId);
    if (!target) return null;
    if (!target.isActive) return target;

    target.isActive = false;
    target.closedAt = new Date().toISOString();
    target.closedBy = actor.displayName;

    this.pushHistory({
      category: 'feedback_deploy',
      action: 'Tutup Periode Feedback Kantin',
      summary: `HR (${actor.displayName}) menutup survei "${target.title}".`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'HR',
      relatedId: target.id,
    });

    this.save();
    return target;
  }

  public submitFeedback(
    input: {
      campaignId?: string;
      answers: Array<{
        questionId: string;
        ratingValue?: number;
        yesNoValue?: string;
        textValue?: string;
      }>;
    },
    actor: MealActorInfo
  ): MealFeedbackSubmission {
    const active = this.getActiveCampaign();
    const campaign = input.campaignId
      ? this.state.feedbackCampaigns.find((c) => c.id === input.campaignId)
      : active;

    if (!campaign || !campaign.isActive) {
      throw new Error('Tidak ada periode feedback kantin yang sedang aktif saat ini.');
    }

    if (this.hasUserSubmittedCampaign(campaign.id, actor.userKey)) {
      const err = new Error(
        'Anda sudah mengisi feedback untuk periode deploy ini (maksimal 1 kali per user).'
      ) as Error & { statusCode?: number };
      err.statusCode = 409;
      throw err;
    }

    const inputAnswers = Array.isArray(input.answers) ? input.answers : [];
    const answers: MealFeedbackAnswer[] = [];

    for (const q of campaign.questions) {
      const found = inputAnswers.find((a) => a && a.questionId === q.id);
      if (q.type === 'rating') {
        const rawNum = Number(found?.ratingValue);
        const hasValid = Number.isFinite(rawNum) && rawNum >= 1 && rawNum <= 5;
        if (q.required && !hasValid) {
          throw new Error(`Pertanyaan "${q.prompt}" wajib diberi nilai 1 s/d 5.`);
        }
        if (hasValid) {
          answers.push({
            questionId: q.id,
            questionPrompt: q.prompt,
            type: 'rating',
            ratingValue: Math.round(rawNum),
          });
        }
      } else if (q.type === 'yes_no') {
        const yn = String(found?.yesNoValue || '').trim().toLowerCase();
        const validYn = yn === 'ya' || yn === 'tidak';
        if (q.required && !validYn) {
          throw new Error(`Pertanyaan "${q.prompt}" wajib memilih Ya atau Tidak.`);
        }
        if (validYn) {
          answers.push({
            questionId: q.id,
            questionPrompt: q.prompt,
            type: 'yes_no',
            yesNoValue: yn as 'ya' | 'tidak',
          });
        }
      } else {
        const text = String(found?.textValue || '').trim().slice(0, 600);
        if (q.required && !text) {
          throw new Error(`Pertanyaan "${q.prompt}" wajib diisi.`);
        }
        if (text) {
          answers.push({
            questionId: q.id,
            questionPrompt: q.prompt,
            type: 'text',
            textValue: text,
          });
        }
      }
    }

    const submission: MealFeedbackSubmission = {
      id: randomId('mfb'),
      campaignId: campaign.id,
      userKey: actor.userKey,
      userName: actor.displayName,
      department: actor.department || '-',
      submittedAt: new Date().toISOString(),
      answers,
    };

    this.state.feedbackSubmissions.unshift(submission);
    if (this.state.feedbackSubmissions.length > MAX_SUBMISSIONS) {
      this.state.feedbackSubmissions = this.state.feedbackSubmissions.slice(0, MAX_SUBMISSIONS);
    }

    this.pushHistory({
      category: 'feedback_submit',
      action: 'Isi Feedback Kantin',
      summary: `${actor.displayName} (${actor.department || '-'}) mengirim feedback untuk "${campaign.title}".`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || '-',
      relatedId: submission.id,
    });

    this.save();
    return submission;
  }

  public getSheetsSyncConfig(): SheetsSyncStoredConfig {
    return sanitizeStoredSheetsSync(this.state.sheetsSync);
  }

  public updateSheetsSyncConfig(
    input: {
      enabled?: boolean;
      scriptUrl?: string;
      scriptSecret?: string;
      clearSecret?: boolean;
    },
    actor: MealActorInfo
  ): SheetsSyncPublicConfig {
    const prev = sanitizeStoredSheetsSync(this.state.sheetsSync);
    const nextUrl =
      input.scriptUrl !== undefined
        ? String(input.scriptUrl || '').trim().slice(0, 400)
        : prev.scriptUrl;
    if (nextUrl) {
      validateGoogleAppsScriptUrl(nextUrl);
    }
    const nextSecret = input.clearSecret
      ? ''
      : typeof input.scriptSecret === 'string' && input.scriptSecret.trim()
        ? input.scriptSecret.trim().slice(0, 200)
        : prev.scriptSecret;

    this.state.sheetsSync = {
      ...prev,
      enabled:
        input.enabled !== undefined
          ? Boolean(input.enabled) && Boolean(nextUrl)
          : prev.enabled && Boolean(nextUrl),
      scriptUrl: nextUrl,
      scriptSecret: nextSecret,
    };

    this.pushHistory({
      category: 'sheets_sync',
      action: 'Simpan Konfigurasi Spreadsheet Meal',
      summary: `HR (${actor.displayName}) memperbarui koneksi Google Apps Script Spreadsheet Meal (${this.state.sheetsSync.enabled ? 'Auto-Sync Aktif' : 'Manual'}).`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'HR',
    });

    this.save();
    return toPublicSheetsSync(this.state.sheetsSync);
  }

  private recordSheetsSyncStatus(
    status: 'ok' | 'error',
    message: string,
    spreadsheetName?: string
  ): void {
    const prev = sanitizeStoredSheetsSync(this.state.sheetsSync);
    this.state.sheetsSync = {
      ...prev,
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: status,
      lastSyncMessage: message.slice(0, 300),
      lastSyncedSpreadsheetName:
        spreadsheetName || prev.lastSyncedSpreadsheetName,
    };
    this.save();
  }

  private buildSheetsSyncPayload(): Record<string, unknown> {
    return {
      sections: this.state.sections,
      qrVersion: this.state.qrConfig.version,
      attendances: this.state.attendances,
      deletedAttendances: this.state.deletedAttendances || [],
      feedbackQuestions: this.state.feedbackQuestions,
      feedbackCampaigns: this.state.feedbackCampaigns,
      feedbackSubmissions: this.state.feedbackSubmissions,
      history: this.state.history,
    };
  }

  public async testGoogleSheetsConnection(override?: {
    scriptUrl?: string;
    scriptSecret?: string;
  }): Promise<{ spreadsheetName: string; sheetsSync: SheetsSyncPublicConfig }> {
    const saved = this.getSheetsSyncConfig();
    const scriptUrl = (override?.scriptUrl ?? saved.scriptUrl).trim();
    const scriptSecret =
      override?.scriptSecret && override.scriptSecret.trim()
        ? override.scriptSecret.trim()
        : saved.scriptSecret;

    const result = await callGoogleAppsScript({
      scriptUrl,
      scriptSecret,
      action: 'ping',
    });
    if (result.app && result.app !== 'MEAL') {
      throw new Error(
        `Script yang terpasang adalah untuk menu ${result.app}, bukan Google Script khusus Meal.`
      );
    }
    const ssName = result.spreadsheetName || 'Spreadsheet Meal';
    if (saved.scriptUrl === scriptUrl && scriptUrl) {
      this.recordSheetsSyncStatus('ok', `Terhubung ke "${ssName}".`, ssName);
    }
    return {
      spreadsheetName: ssName,
      sheetsSync: toPublicSheetsSync(this.state.sheetsSync),
    };
  }

  public async syncToGoogleSheetsNow(actor?: MealActorInfo): Promise<{
    spreadsheetName: string;
    syncedCounts: Record<string, number>;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.scriptUrl) {
      throw new Error(
        'URL Web App Google Apps Script Meal belum diisi di Pengaturan HR.'
      );
    }
    try {
      const result = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_all',
        payload: this.buildSheetsSyncPayload(),
        timeoutMs: 20000,
      });
      if (result.app && result.app !== 'MEAL') {
        throw new Error(
          `Script tujuan adalah milik menu ${result.app}, bukan Meal.`
        );
      }
      const ssName = result.spreadsheetName || 'Spreadsheet Meal';
      if (actor) {
        this.pushHistory({
          category: 'sheets_sync',
          action: 'Sinkronisasi ke Spreadsheet Meal',
          summary: `HR (${actor.displayName}) menyinkronkan data Meal & Feedback ke Google Spreadsheet "${ssName}".`,
          actorKey: actor.userKey,
          actorName: actor.displayName,
          actorDepartment: actor.department || 'HR',
        });
      }
      this.recordSheetsSyncStatus('ok', `Tersinkron ke "${ssName}".`, ssName);
      return {
        spreadsheetName: ssName,
        syncedCounts: result.syncedCounts || {},
        sheetsSync: toPublicSheetsSync(this.state.sheetsSync),
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal sinkronisasi Spreadsheet Meal.';
      this.recordSheetsSyncStatus('error', msg);
      throw err;
    }
  }

  public async autoSyncToGoogleSheetsIfEnabled(): Promise<void> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return;
    try {
      await this.syncToGoogleSheetsNow();
    } catch {
      // Captured in sheetsSync.lastSyncMessage
    }
  }

  public async pullFromGoogleSheets(actor: MealActorInfo): Promise<{
    spreadsheetName: string;
    restoredCounts: Record<string, number>;
  }> {
    const cfg = this.getSheetsSyncConfig();
    if (!cfg.scriptUrl) {
      throw new Error(
        'URL Web App Google Apps Script Meal belum diisi di Pengaturan HR.'
      );
    }

    const result = await callGoogleAppsScript({
      scriptUrl: cfg.scriptUrl,
      scriptSecret: cfg.scriptSecret,
      action: 'fetch_all',
      timeoutMs: 20000,
    });
    if (result.app && result.app !== 'MEAL') {
      throw new Error(
        `Script tujuan adalah milik menu ${result.app}, bukan Meal.`
      );
    }

    const payload = (result.payload || {}) as Partial<MealDatabaseState>;
    const mergeById = <T extends { id: string }>(
      existing: T[],
      incoming: unknown,
      sortFn: (a: T, b: T) => number,
      limit: number
    ): { merged: T[]; added: number } => {
      const list = Array.isArray(incoming) ? (incoming as T[]) : [];
      const map = new Map<string, T>();
      for (const item of existing) {
        if (item && item.id) map.set(item.id, item);
      }
      let added = 0;
      for (const item of list) {
        if (item && typeof item.id === 'string' && item.id) {
          if (!map.has(item.id)) added += 1;
          map.set(item.id, item);
        }
      }
      return {
        merged: Array.from(map.values()).sort(sortFn).slice(0, limit),
        added,
      };
    };

    const attRes = mergeById(
      this.state.attendances,
      payload.attendances,
      (a, b) => b.scannedAt.localeCompare(a.scannedAt),
      MAX_ATTENDANCE_RECORDS
    );
    const cmpRes = mergeById(
      this.state.feedbackCampaigns,
      payload.feedbackCampaigns,
      (a, b) => b.deployedAt.localeCompare(a.deployedAt),
      200
    );
    const subRes = mergeById(
      this.state.feedbackSubmissions,
      payload.feedbackSubmissions,
      (a, b) => b.submittedAt.localeCompare(a.submittedAt),
      MAX_SUBMISSIONS
    );
    const histRes = mergeById(
      this.state.history,
      payload.history,
      (a, b) => b.timestamp.localeCompare(a.timestamp),
      MAX_HISTORY_ENTRIES
    );

    this.state.attendances = attRes.merged;
    this.state.feedbackCampaigns = cmpRes.merged;
    this.state.feedbackSubmissions = subRes.merged;
    this.state.history = histRes.merged;

    if (
      Array.isArray(payload.sections) &&
      payload.sections.length > 0 &&
      this.state.sections.length === 0
    ) {
      this.state.sections = payload.sections;
    }
    if (
      Array.isArray(payload.feedbackQuestions) &&
      payload.feedbackQuestions.length > 0
    ) {
      const qRes = mergeById(
        this.state.feedbackQuestions,
        payload.feedbackQuestions,
        (a, b) => a.createdAt.localeCompare(b.createdAt),
        200
      );
      this.state.feedbackQuestions = qRes.merged;
    }

    const ssName = result.spreadsheetName || 'Spreadsheet Meal';
    this.pushHistory({
      category: 'sheets_sync',
      action: 'Pulihkan Data dari Spreadsheet Meal',
      summary: `HR (${actor.displayName}) memulihkan data Meal dari Google Spreadsheet "${ssName}" (+${attRes.added} absensi, +${subRes.added} feedback).`,
      actorKey: actor.userKey,
      actorName: actor.displayName,
      actorDepartment: actor.department || 'HR',
    });
    this.recordSheetsSyncStatus(
      'ok',
      `Data dipulihkan dari "${ssName}".`,
      ssName
    );

    return {
      spreadsheetName: ssName,
      restoredCounts: {
        attendances: attRes.merged.length,
        feedbackCampaigns: cmpRes.merged.length,
        feedbackSubmissions: subRes.merged.length,
        history: histRes.merged.length,
      },
    };
  }
}

export const mealStore = IS_CLOUDFLARE_RUNTIME
  ? (undefined as unknown as MealStore)
  : new MealStore();
