import { GoogleGenAI } from '@google/genai';
import {
  SEED_GUESS_ITEMS,
  SEED_TRIVIA_QUESTIONS,
  sanitizeSvgIllustration,
  type GuessItemSeed,
  type TriviaQuestionSeed,
} from './arcadeSeedPacks';

export type ArcadeGameType = 'uno' | 'trivia' | 'guess';
export type ArcadeRoomStatus = 'lobby' | 'playing' | 'finished';

export interface ArcadePlayerRef {
  userId: string;
  name: string;
  department: string;
  ip?: string;
}

export interface ArcadeMealWindow {
  label: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm (supports overnight e.g. 17:00-07:00)
}

export const DEFAULT_MEAL_WINDOWS: ArcadeMealWindow[] = [
  { label: 'Meal Time Siang', startTime: '12:00', endTime: '14:00' },
  { label: 'Meal Time Sore / Malam', startTime: '17:00', endTime: '07:00' },
];

export const PACK_ROTATION_MS = 48 * 60 * 60 * 1000; // 48 hours
export const TRIVIA_QUESTION_DURATION_MS = 15_000;
export const TRIVIA_REVEAL_DURATION_MS = 3_500;
export const GUESS_ROUND_DURATION_MS = 30_000;
export const GUESS_REVEAL_DURATION_MS = 4_000;
export const GUESS_RATE_LIMIT_MS = 1_000;
export const UNO_POINTS_TABLE = [120, 70, 40, 20];
export const ANTI_FARM_DAILY_LIMIT = 2;

export interface ArcadePack {
  packKey: string;
  createdAt: string;
  expiresAt: string;
  source: 'seed' | 'ai' | 'fallback';
  trivia: TriviaQuestionSeed[];
  guess: GuessItemSeed[];
}

export interface ArcadeRoomPlayer {
  userId: string;
  name: string;
  department: string;
  optedIn: boolean;
  connected: boolean;
  joinedAt: string;
  lastSeenAt: string;
  initialIp: string;
  currentIp: string;
  score: number;
  lastGuessAt?: number;
}

// ===== UNO Types =====
export type UnoColor = 'red' | 'yellow' | 'green' | 'blue' | 'wild';
export type UnoValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'wild'
  | 'wild4';

export interface UnoCard {
  id: string;
  color: UnoColor;
  value: UnoValue;
}

export interface UnoGameState {
  deck: UnoCard[];
  discard: UnoCard[];
  hands: Record<string, UnoCard[]>;
  turnOrder: string[];
  currentTurnIdx: number;
  direction: 1 | -1;
  activeColor: Exclude<UnoColor, 'wild'>;
  pendingDrawCount: number;
  hasDrawnThisTurn: boolean;
  drawnCardId?: string;
  unoCalledBy: string[];
  lastActionText: string;
  winnerUserId?: string;
  placements: string[];
  turnStartedAt: number;
}

// ===== Trivia Types =====
export interface TriviaAnswerRecord {
  optionIndex: number;
  answeredAt: number;
  elapsedMs: number;
  correct: boolean;
  pointsEarned: number;
}

export interface TriviaGameState {
  packKey: string;
  questions: TriviaQuestionSeed[];
  currentIndex: number; // 0..questions.length-1
  phase: 'question' | 'reveal';
  roundStartedAt: number;
  roundEndsAt: number;
  revealEndsAt: number;
  answers: Record<string, TriviaAnswerRecord>; // current round
  totals: Record<string, { score: number; correctCount: number }>;
  winnerUserId?: string;
}

// ===== Guess Picture Types =====
export interface GuessFeedEntry {
  id: string;
  userId: string;
  name: string;
  department: string;
  text: string;
  correct: boolean;
  at: number;
}

export interface GuessGameState {
  packKey: string;
  items: GuessItemSeed[];
  currentIndex: number;
  phase: 'guessing' | 'reveal';
  roundStartedAt: number;
  roundEndsAt: number;
  revealEndsAt: number;
  roundWinnerUserId?: string;
  roundWinnerName?: string;
  roundWinnerDept?: string;
  roundWinnerElapsedMs?: number;
  roundWinnerPoints?: number;
  feed: GuessFeedEntry[];
  totals: Record<string, { score: number; wins: number }>;
  winnerUserId?: string;
}

export interface ArcadeRoom {
  code: string;
  game: ArcadeGameType;
  hostUserId: string;
  status: ArcadeRoomStatus;
  maxPlayers: number;
  minPlayers: number;
  players: ArcadeRoomPlayer[];
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  finishedAt?: string;
  invalidForLeaderboard: boolean;
  invalidReason?: string;
  antiFarmBlocked?: boolean;
  leaderboardAwarded?: boolean;
  matchSignature?: string;
  awardedPoints?: Record<string, number>;
  uno?: UnoGameState;
  trivia?: TriviaGameState;
  guess?: GuessGameState;
}

export interface MonthlyScoreEntry {
  userId: string;
  name: string;
  department: string;
  points: number;
  wins: number;
  matchesPlayed: number;
  updatedAt: string;
}

export interface ArcadeMonthlyChampion {
  period: string; // YYYY-MM
  year: number;
  month: number; // 1..12
  userId: string;
  name: string;
  department: string;
  points: number;
  wins: number;
  matchesPlayed: number;
  finalizedAt: string;
}

export interface ArcadeGeoFenceConfig {
  enabled: boolean;
  hotelLat: number;
  hotelLng: number;
  radiusMeters: number; // radius (jari-jari), default 20m
  maxAgeMs?: number; // default 2 minutes
}

export const DEFAULT_ARCADE_GEOFENCE: ArcadeGeoFenceConfig = {
  enabled: true,
  hotelLat: -8.5892, // Aston Inn Mataram
  hotelLng: 116.1225,
  radiusMeters: 20,
  maxAgeMs: 120_000,
};

export type ArcadeGeoCheckStatus =
  | 'inside_20m'
  | 'outside'
  | 'stale'
  | 'unavailable'
  | 'disabled'
  | 'override';

export interface ArcadeGeoSampleInput {
  lat?: number;
  lng?: number;
  accuracyMeters?: number;
  timestampMs?: number;
  override?: boolean;
}

export interface ArcadeGeoVerification {
  status: ArcadeGeoCheckStatus;
  distanceMeters: number | null;
  radiusMeters: number;
  accuracyMeters: number | null;
  checkedAt: string;
  ageMs: number | null;
  inChargeIndicator: boolean;
  adminOverride: boolean;
  message: string;
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function evaluateArcadeGeoStatus(
  geoFence: ArcadeGeoFenceConfig | undefined,
  sample: ArcadeGeoSampleInput,
  options: { nowMs?: number; allowAdminOverride?: boolean } = {}
): ArcadeGeoVerification {
  const cfg: ArcadeGeoFenceConfig = {
    ...DEFAULT_ARCADE_GEOFENCE,
    ...(geoFence || {}),
  };
  const radius =
    Number.isFinite(cfg.radiusMeters) && cfg.radiusMeters > 0
      ? Math.min(500, Math.max(5, Number(cfg.radiusMeters)))
      : 20;
  const maxAgeMs =
    Number.isFinite(cfg.maxAgeMs) && (cfg.maxAgeMs ?? 0) > 0
      ? Number(cfg.maxAgeMs)
      : 120_000;
  const nowMs = options.nowMs ?? Date.now();
  const checkedAt = new Date(nowMs).toISOString();

  if (options.allowAdminOverride && sample.override) {
    return {
      status: 'override',
      distanceMeters: null,
      radiusMeters: radius,
      accuracyMeters: null,
      checkedAt,
      ageMs: 0,
      inChargeIndicator: true,
      adminOverride: true,
      message: 'Admin override aktif (indikator area hotel).',
    };
  }

  if (!cfg.enabled) {
    return {
      status: 'disabled',
      distanceMeters: null,
      radiusMeters: radius,
      accuracyMeters: null,
      checkedAt,
      ageMs: null,
      inChargeIndicator: false,
      adminOverride: false,
      message: 'Geo-tagging sedang dinonaktifkan oleh admin.',
    };
  }

  if (
    typeof sample.lat !== 'number' ||
    typeof sample.lng !== 'number' ||
    !Number.isFinite(sample.lat) ||
    !Number.isFinite(sample.lng) ||
    sample.lat < -90 ||
    sample.lat > 90 ||
    sample.lng < -180 ||
    sample.lng > 180
  ) {
    return {
      status: 'unavailable',
      distanceMeters: null,
      radiusMeters: radius,
      accuracyMeters: null,
      checkedAt,
      ageMs: null,
      inChargeIndicator: false,
      adminOverride: false,
      message: 'Koordinat lokasi belum tersedia (hanya indikator pendukung).',
    };
  }

  const ts =
    typeof sample.timestampMs === 'number' && Number.isFinite(sample.timestampMs)
      ? sample.timestampMs
      : nowMs;
  const ageMs = Math.max(0, nowMs - ts);
  const accuracyMeters =
    typeof sample.accuracyMeters === 'number' && Number.isFinite(sample.accuracyMeters)
      ? Math.max(0, Math.round(sample.accuracyMeters * 10) / 10)
      : null;

  const distanceMeters = haversineDistanceMeters(
    sample.lat,
    sample.lng,
    cfg.hotelLat,
    cfg.hotelLng
  );

  if (ageMs > maxAgeMs) {
    return {
      status: 'stale',
      distanceMeters,
      radiusMeters: radius,
      accuracyMeters,
      checkedAt,
      ageMs,
      inChargeIndicator: false,
      adminOverride: false,
      message: `Data lokasi kedaluwarsa (${Math.round(ageMs / 1000)} dtk). Silakan segarkan GPS.`,
    };
  }

  const inside = distanceMeters <= radius;
  return {
    status: inside ? 'inside_20m' : 'outside',
    distanceMeters,
    radiusMeters: radius,
    accuracyMeters,
    checkedAt,
    ageMs,
    inChargeIndicator: inside,
    adminOverride: false,
    message: inside
      ? `Terdeteksi dalam radius ${radius}m Aston Inn Mataram (${distanceMeters}m).`
      : `Di luar radius ${radius}m Aston Inn Mataram (${distanceMeters}m) — tidak memblokir keras.`,
  };
}

export interface ArcadeConfig {
  hotelIpAllowlist: string[];
  mealWindows: ArcadeMealWindow[];
  geoFence?: ArcadeGeoFenceConfig;
}

export interface ArcadeDatabaseState {
  activeMonth: string; // YYYY-MM (WITA)
  config: ArcadeConfig;
  currentPack: ArcadePack;
  previousPack: ArcadePack | null;
  rooms: Record<string, ArcadeRoom>;
  monthly_scores: Record<string, Record<string, MonthlyScoreEntry>>;
  monthly_champions: ArcadeMonthlyChampion[];
  /** Anti-farm ledger: YYYY-MM-DD (WITA) -> matchSignature -> count */
  dailySignatureCounts: Record<string, Record<string, number>>;
  /** Supporting geo-tag indicator per userId (never hard-blocks alone) */
  geoStatuses?: Record<string, ArcadeGeoVerification>;
}

export interface ArcadeAccessCheckResult {
  allowed: boolean;
  reason?: string;
  isHotelNetwork: boolean;
  clientIp: string;
  currentTimeWita: string;
  currentDateWita: string;
  activeWindow?: string;
  windows: ArcadeMealWindow[];
}

// ===== Time & Date Helpers (Asia/Makassar WITA, UTC+8) =====
export function getWitaParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  minutesOfDay: number;
  dateStr: string; // YYYY-MM-DD
  monthStr: string; // YYYY-MM
  timeStr: string; // HH:mm:ss
} {
  const wita = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const year = wita.getUTCFullYear();
  const month = wita.getUTCMonth() + 1;
  const day = wita.getUTCDate();
  const hour = wita.getUTCHours();
  const minute = wita.getUTCMinutes();
  const second = wita.getUTCSeconds();
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const hh = String(hour).padStart(2, '0');
  const min = String(minute).padStart(2, '0');
  const ss = String(second).padStart(2, '0');
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    minutesOfDay: hour * 60 + minute,
    dateStr: `${year}-${mm}-${dd}`,
    monthStr: `${year}-${mm}`,
    timeStr: `${hh}:${min}:${ss}`,
  };
}

function parseHhMm(raw: string): number | null {
  const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

/**
 * Checks whether current time in Asia/Makassar (WITA) is within any meal window.
 * Supports overnight windows such as `17:00-07:00`.
 */
export function isWithinMealTimeWita(
  date: Date = new Date(),
  windows: ArcadeMealWindow[] = DEFAULT_MEAL_WINDOWS
): {
  allowed: boolean;
  currentTimeWita: string;
  currentDateWita: string;
  activeWindow?: string;
  windows: ArcadeMealWindow[];
} {
  const parts = getWitaParts(date);
  const validWindows =
    Array.isArray(windows) && windows.length > 0 ? windows : DEFAULT_MEAL_WINDOWS;

  for (const w of validWindows) {
    const start = parseHhMm(w.startTime);
    const end = parseHhMm(w.endTime);
    if (start === null || end === null) continue;
    const match =
      start <= end
        ? parts.minutesOfDay >= start && parts.minutesOfDay <= end
        : parts.minutesOfDay >= start || parts.minutesOfDay <= end;
    if (match) {
      return {
        allowed: true,
        currentTimeWita: `${parts.timeStr} WITA`,
        currentDateWita: parts.dateStr,
        activeWindow: `${w.label} (${w.startTime}–${w.endTime} WITA)`,
        windows: validWindows,
      };
    }
  }

  return {
    allowed: false,
    currentTimeWita: `${parts.timeStr} WITA`,
    currentDateWita: parts.dateStr,
    windows: validWindows,
  };
}

// ===== IP Helpers =====
export function normalizeClientIp(raw?: string | null): string {
  if (!raw) return '0.0.0.0';
  let ip = String(raw).split(',')[0].trim();
  if (ip.toLowerCase().startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  // Remove bracketed IPv6 port if present
  if (ip.startsWith('[') && ip.includes(']')) {
    ip = ip.slice(1, ip.indexOf(']'));
  }
  return ip || '0.0.0.0';
}

function parseIpv4ToInt(ip: string): number | null {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    num = (num << 8) | n;
  }
  return num >>> 0;
}

export function parseAllowlistEnv(raw?: string | null): string[] {
  if (!raw) return [];
  return String(raw)
    .split(/[,\n;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Checks whether an IP belongs to the hotel Wi-Fi IP/CIDR allowlist.
 * Supports exact IPv4, IPv4 CIDR (e.g. 192.168.50.0/24), IPv4 prefix (e.g. 10.10.),
 * and exact/prefix IPv6.
 */
export function isHotelIp(ipRaw: string, allowlist: string[] = []): boolean {
  const ip = normalizeClientIp(ipRaw);
  const cleanList = allowlist
    .map((item) => normalizeClientIp(item))
    .filter(Boolean);
  if (cleanList.length === 0) return false;

  const ipInt = parseIpv4ToInt(ip);

  for (const entry of cleanList) {
    if (entry.includes('/')) {
      const [baseRaw, bitsRaw] = entry.split('/');
      const bits = Number.parseInt(bitsRaw, 10);
      const baseInt = parseIpv4ToInt(baseRaw);
      if (ipInt !== null && baseInt !== null && Number.isFinite(bits) && bits >= 0 && bits <= 32) {
        const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
        if ((ipInt & mask) === (baseInt & mask)) return true;
      }
      continue;
    }
    if (entry.endsWith('.') && ip.startsWith(entry)) return true;
    if (entry.toLowerCase() === ip.toLowerCase()) return true;
  }
  return false;
}

export function checkArcadeAccess(params: {
  clientIp: string;
  hotelIpAllowlist: string[];
  mealWindows?: ArcadeMealWindow[];
  now?: Date;
}): ArcadeAccessCheckResult {
  const clientIp = normalizeClientIp(params.clientIp);
  const isHotelNetwork = isHotelIp(clientIp, params.hotelIpAllowlist);
  const mealCheck = isWithinMealTimeWita(
    params.now ?? new Date(),
    params.mealWindows ?? DEFAULT_MEAL_WINDOWS
  );

  if (!isHotelNetwork) {
    return {
      allowed: true,
      isHotelNetwork: false,
      clientIp,
      currentTimeWita: mealCheck.currentTimeWita,
      currentDateWita: mealCheck.currentDateWita,
      activeWindow: mealCheck.activeWindow,
      windows: mealCheck.windows,
    };
  }

  if (mealCheck.allowed) {
    return {
      allowed: true,
      isHotelNetwork: true,
      clientIp,
      currentTimeWita: mealCheck.currentTimeWita,
      currentDateWita: mealCheck.currentDateWita,
      activeWindow: mealCheck.activeWindow,
      windows: mealCheck.windows,
    };
  }

  const label = mealCheck.windows
    .map((w) => `${w.startTime}–${w.endTime}`)
    .join(', ');
  return {
    allowed: false,
    reason: `Anda terdeteksi di Wi-Fi hotel (${clientIp}). Break Arcade hanya dapat diakses saat meal time (${label} WITA) atau gunakan paket data di luar properti.`,
    isHotelNetwork: true,
    clientIp,
    currentTimeWita: mealCheck.currentTimeWita,
    currentDateWita: mealCheck.currentDateWita,
    windows: mealCheck.windows,
  };
}

/**
 * Detects drastic IP drift mid-match (e.g., switching Wi-Fi hotel <-> cellular,
 * or jumping to a completely different IPv4 /16 subnet).
 */
export function isDrasticIpChange(
  initialIpRaw: string,
  nextIpRaw: string,
  hotelIpAllowlist: string[]
): boolean {
  const a = normalizeClientIp(initialIpRaw);
  const b = normalizeClientIp(nextIpRaw);
  if (!a || !b || a === '0.0.0.0' || b === '0.0.0.0' || a === b) return false;
  // Hotel <-> external switch is always drastic
  if (isHotelIp(a, hotelIpAllowlist) !== isHotelIp(b, hotelIpAllowlist)) {
    return true;
  }
  const intA = parseIpv4ToInt(a);
  const intB = parseIpv4ToInt(b);
  if (intA !== null && intB !== null) {
    // Same /16 is tolerated for minor carrier CGNAT churn; beyond /16 = drastic
    const mask16 = 0xffff0000 >>> 0;
    return (intA & mask16) !== (intB & mask16);
  }
  return a !== b;
}

// ===== Utility helpers =====
function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function makeRoomCode(existing: Record<string, ArcadeRoom>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 30; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!existing[code]) return code;
  }
  return `R${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

function computeMatchSignature(players: ArcadeRoomPlayer[]): string {
  return players
    .map((p) => p.userId.toLowerCase())
    .sort()
    .join('|');
}

export function normalizeGuessAnswer(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSeedPack(now: Date = new Date()): ArcadePack {
  const parts = getWitaParts(now);
  const bucket = Math.floor(now.getTime() / PACK_ROTATION_MS);
  const trivia = shuffle(SEED_TRIVIA_QUESTIONS).slice(0, 10);
  const guess = shuffle(SEED_GUESS_ITEMS).slice(0, 8);
  return {
    packKey: `seed-${parts.dateStr}-${bucket}`,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + PACK_ROTATION_MS).toISOString(),
    source: 'seed',
    trivia,
    guess,
  };
}

export function createInitialArcadeState(
  envAllowlist: string[] = []
): ArcadeDatabaseState {
  const now = new Date();
  const { monthStr } = getWitaParts(now);
  const seedPack = buildSeedPack(now);
  return {
    activeMonth: monthStr,
    config: {
      hotelIpAllowlist: envAllowlist,
      mealWindows: DEFAULT_MEAL_WINDOWS.map((w) => ({ ...w })),
      geoFence: { ...DEFAULT_ARCADE_GEOFENCE },
    },
    currentPack: seedPack,
    previousPack: seedPack,
    rooms: {},
    monthly_scores: { [monthStr]: {} },
    monthly_champions: [],
    dailySignatureCounts: {},
    geoStatuses: {},
  };
}

// ===== 48-hour Pack Auto-Rotation (Trivia JSON + Self-Hosted SVG Assets) =====
export async function rotatePackEvery48h(
  state: ArcadeDatabaseState,
  options: {
    apiKey?: string;
    now?: Date;
    force?: boolean;
  } = {}
): Promise<{ rotated: boolean; packKey: string; source: ArcadePack['source'] }> {
  const now = options.now ?? new Date();
  const expiresMs = Date.parse(state.currentPack?.expiresAt || '');
  const isExpired = !Number.isFinite(expiresMs) || now.getTime() >= expiresMs;

  if (!options.force && !isExpired) {
    return {
      rotated: false,
      packKey: state.currentPack.packKey,
      source: state.currentPack.source,
    };
  }

  const prevPack = state.currentPack;
  const parts = getWitaParts(now);
  const uniqueSuffix = now.getTime().toString(36).slice(-5);
  const packKey = `pk-${parts.dateStr}-${uniqueSuffix}`;
  const apiKey = (options.apiKey || '').trim();

  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    // Rotate cleanly using shuffled curated seed pack
    const nextPack: ArcadePack = {
      packKey,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + PACK_ROTATION_MS).toISOString(),
      source: 'fallback',
      trivia: shuffle(SEED_TRIVIA_QUESTIONS).slice(0, 10),
      guess: shuffle(SEED_GUESS_ITEMS).slice(0, 8),
    };
    state.previousPack = prevPack;
    state.currentPack = nextPack;
    return { rotated: true, packKey, source: nextPack.source };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    // 1. Generate 10 fresh Trivia questions in Bahasa Indonesia
    const triviaRes = await ai.interactions.create({
      model: 'gemini-helium',
      input:
        'Buatkan tepat 10 soal kuis Trivia santai dalam Bahasa Indonesia untuk game istirahat karyawan hotel di Mataram, Lombok (campur kategori Hospitality, Lombok & NTB, Kuliner, Pengetahuan Umum, Budaya Indonesia). Setiap soal wajib punya 4 opsi singkat yang jelas dan tepat 1 correctIndex (0..3). Kembalikan hanya JSON sesuai schema.',
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  category: { type: 'string' },
                  question: { type: 'string' },
                  options: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  correctIndex: { type: 'integer' },
                },
                required: ['category', 'question', 'options', 'correctIndex'],
              },
            },
          },
          required: ['questions'],
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
      store: false,
    });

    let validTrivia: TriviaQuestionSeed[] = [];
    const rawTrivia = (triviaRes.output_text || '').trim();
    if (rawTrivia) {
      const parsed = JSON.parse(
        rawTrivia.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim()
      ) as { questions?: unknown[] };
      if (Array.isArray(parsed.questions)) {
        validTrivia = parsed.questions
          .map((q, idx): TriviaQuestionSeed | null => {
            if (!q || typeof q !== 'object') return null;
            const o = q as {
              category?: unknown;
              question?: unknown;
              options?: unknown;
              correctIndex?: unknown;
            };
            const question = String(o.question || '').trim().slice(0, 220);
            const category = String(o.category || 'Umum').trim().slice(0, 32);
            const opts = Array.isArray(o.options)
              ? o.options.map((v) => String(v || '').trim().slice(0, 90)).filter(Boolean)
              : [];
            const ci = Number(o.correctIndex);
            if (!question || opts.length !== 4 || !Number.isInteger(ci) || ci < 0 || ci > 3) {
              return null;
            }
            return {
              id: `${packKey}-t${idx + 1}`,
              category,
              question,
              options: [opts[0], opts[1], opts[2], opts[3]],
              correctIndex: ci as 0 | 1 | 2 | 3,
            };
          })
          .filter((x): x is TriviaQuestionSeed => x !== null)
          .slice(0, 10);
      }
    }

    // 2. Generate 8 self-hosted vector SVG illustrations for Tebak Gambar
    const guessRes = await ai.interactions.create({
      model: 'gemini-helium',
      input:
        'Buatkan tepat 8 item game "Tebak Gambar" dalam Bahasa Indonesia berupa objek konkret sehari-hari/hotel/makanan/buah/alam yang mudah dikenali dari ilustrasi SVG sederhana (misal: Sendok, Handuk, Semangka, Koper, Topi, Teh, Sikat Gigi, Perahu, dll). Untuk tiap item berikan: category, hint (1 kalimat tanpa menyebut jawaban), answer (1-2 kata), acceptedAnswers (sinonim huruf kecil), dan svg (markup <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 240" width="360" height="240">...</svg> yang berwarna cerah, bersih, tanpa teks huruf/angka agar tidak membocorkan jawaban, tanpa <script>, tanpa <image>, tanpa link eksternal). Kembalikan hanya JSON sesuai schema.',
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  category: { type: 'string' },
                  hint: { type: 'string' },
                  answer: { type: 'string' },
                  acceptedAnswers: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  svg: { type: 'string' },
                },
                required: ['category', 'hint', 'answer', 'acceptedAnswers', 'svg'],
              },
            },
          },
          required: ['items'],
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
      store: false,
    });

    let validGuess: GuessItemSeed[] = [];
    const rawGuess = (guessRes.output_text || '').trim();
    if (rawGuess) {
      const parsed = JSON.parse(
        rawGuess.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim()
      ) as { items?: unknown[] };
      if (Array.isArray(parsed.items)) {
        validGuess = parsed.items
          .map((item, idx): GuessItemSeed | null => {
            if (!item || typeof item !== 'object') return null;
            const o = item as {
              category?: unknown;
              hint?: unknown;
              answer?: unknown;
              acceptedAnswers?: unknown;
              svg?: unknown;
            };
            const answer = String(o.answer || '').trim().slice(0, 60);
            const hint = String(o.hint || '').trim().slice(0, 140);
            const category = String(o.category || 'Umum').trim().slice(0, 32);
            const svg = sanitizeSvgIllustration(String(o.svg || ''));
            if (!answer || !hint || !svg) return null;
            const accepted = Array.isArray(o.acceptedAnswers)
              ? o.acceptedAnswers
                  .map((a) => normalizeGuessAnswer(String(a)))
                  .filter(Boolean)
              : [];
            const normMain = normalizeGuessAnswer(answer);
            if (normMain && !accepted.includes(normMain)) accepted.unshift(normMain);
            return {
              id: `${packKey}-g${idx + 1}`,
              category,
              hint,
              answer,
              acceptedAnswers: Array.from(new Set(accepted)).slice(0, 8),
              svg,
            };
          })
          .filter((x): x is GuessItemSeed => x !== null)
          .slice(0, 8);
      }
    }

    const triviaFinal =
      validTrivia.length >= 8
        ? validTrivia
        : [...validTrivia, ...shuffle(SEED_TRIVIA_QUESTIONS)].slice(0, 10);
    const guessFinal =
      validGuess.length >= 4
        ? [...validGuess, ...shuffle(SEED_GUESS_ITEMS)].slice(0, 8)
        : prevPack?.guess?.length
          ? shuffle(prevPack.guess).slice(0, 8)
          : shuffle(SEED_GUESS_ITEMS).slice(0, 8);

    const source: ArcadePack['source'] =
      validTrivia.length >= 8 || validGuess.length >= 4 ? 'ai' : 'fallback';

    state.previousPack = prevPack;
    state.currentPack = {
      packKey,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + PACK_ROTATION_MS).toISOString(),
      source,
      trivia: triviaFinal,
      guess: guessFinal,
    };
    return { rotated: true, packKey, source };
  } catch {
    // Graceful fallback to previous pack or curated seed pack
    const nextPack: ArcadePack = {
      packKey,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + PACK_ROTATION_MS).toISOString(),
      source: 'fallback',
      trivia:
        prevPack?.trivia?.length >= 8
          ? shuffle(prevPack.trivia).slice(0, 10)
          : shuffle(SEED_TRIVIA_QUESTIONS).slice(0, 10),
      guess:
        prevPack?.guess?.length >= 4
          ? shuffle(prevPack.guess).slice(0, 8)
          : shuffle(SEED_GUESS_ITEMS).slice(0, 8),
    };
    state.previousPack = prevPack;
    state.currentPack = nextPack;
    return { rotated: true, packKey, source: 'fallback' };
  }
}

// ===== Monthly Leaderboard Reset & Champion Archiving =====
export function finalizeMonthlyChampion(
  state: ArcadeDatabaseState,
  now: Date = new Date()
): { finalized: boolean; champion?: ArcadeMonthlyChampion; activeMonth: string } {
  const { monthStr: currentMonth } = getWitaParts(now);
  const recordedMonth = state.activeMonth || currentMonth;

  if (recordedMonth === currentMonth) {
    if (!state.monthly_scores[currentMonth]) {
      state.monthly_scores[currentMonth] = {};
    }
    return { finalized: false, activeMonth: currentMonth };
  }

  let archivedChampion: ArcadeMonthlyChampion | undefined;

  const prevScoresMap = state.monthly_scores[recordedMonth] || {};
  const sorted = Object.values(prevScoresMap)
    .filter((e) => e.points > 0)
    .sort((a, b) => b.points - a.points || b.wins - a.wins || a.updatedAt.localeCompare(b.updatedAt));

  if (sorted.length > 0 && !state.monthly_champions.some((c) => c.period === recordedMonth)) {
    const top = sorted[0];
    const [yrStr, moStr] = recordedMonth.split('-');
    archivedChampion = {
      period: recordedMonth,
      year: Number.parseInt(yrStr, 10) || getWitaParts(now).year,
      month: Number.parseInt(moStr, 10) || 1,
      userId: top.userId,
      name: top.name,
      department: top.department,
      points: top.points,
      wins: top.wins,
      matchesPlayed: top.matchesPlayed,
      finalizedAt: now.toISOString(),
    };
    state.monthly_champions.push(archivedChampion);
    state.monthly_champions.sort((a, b) => b.period.localeCompare(a.period));
  }

  // Start fresh month at 0
  state.activeMonth = currentMonth;
  if (!state.monthly_scores[currentMonth]) {
    state.monthly_scores[currentMonth] = {};
  }

  // Prune old daily anti-farm signature records older than 7 days
  const keys = Object.keys(state.dailySignatureCounts || {}).sort();
  while (keys.length > 7) {
    const oldest = keys.shift();
    if (oldest) delete state.dailySignatureCounts[oldest];
  }

  return {
    finalized: Boolean(archivedChampion),
    champion: archivedChampion,
    activeMonth: currentMonth,
  };
}

// ===== Room Lifecycle & Anti-Cheat Helpers =====
export function markPlayerIpAndCheckDrift(
  state: ArcadeDatabaseState,
  room: ArcadeRoom,
  userId: string,
  ipRaw?: string
): void {
  const player = room.players.find((p) => p.userId === userId);
  if (!player) return;
  const ip = normalizeClientIp(ipRaw);
  player.lastSeenAt = new Date().toISOString();
  player.connected = true;
  if (ip && ip !== '0.0.0.0') {
    if (!player.initialIp || player.initialIp === '0.0.0.0') {
      player.initialIp = ip;
    }
    if (
      room.status === 'playing' &&
      !room.invalidForLeaderboard &&
      isDrasticIpChange(player.initialIp, ip, state.config.hotelIpAllowlist)
    ) {
      room.invalidForLeaderboard = true;
      room.invalidReason = `IP ${player.name} berubah drastis di tengah match (terdeteksi pergantian jaringan / disconnect-dodge).`;
    }
    player.currentIp = ip;
  }
}

function awardMatchPoints(
  state: ArcadeDatabaseState,
  room: ArcadeRoom,
  pointMap: Record<string, number>,
  winnerUserId?: string
): void {
  if (room.leaderboardAwarded) return;
  room.leaderboardAwarded = true;
  room.awardedPoints = { ...pointMap };

  if (room.invalidForLeaderboard) return;

  finalizeMonthlyChampion(state);
  const { dateStr, monthStr } = getWitaParts();
  const signature = room.matchSignature || computeMatchSignature(room.players);

  // Anti-farm check: max 2 scored matches/day for identical player composition
  if (!state.dailySignatureCounts[dateStr]) {
    state.dailySignatureCounts[dateStr] = {};
  }
  const prevCount = state.dailySignatureCounts[dateStr][signature] || 0;
  if (prevCount >= ANTI_FARM_DAILY_LIMIT) {
    room.antiFarmBlocked = true;
    room.invalidReason =
      'Komposisi pemain yang sama sudah bermain 2x hari ini (poin dihentikan sementara untuk mencegah farming).';
    return;
  }
  state.dailySignatureCounts[dateStr][signature] = prevCount + 1;

  if (!state.monthly_scores[monthStr]) {
    state.monthly_scores[monthStr] = {};
  }
  const board = state.monthly_scores[monthStr];
  const nowIso = new Date().toISOString();

  for (const player of room.players) {
    const pts = Math.max(0, Math.round(pointMap[player.userId] || 0));
    const existing = board[player.userId];
    board[player.userId] = {
      userId: player.userId,
      name: player.name,
      department: player.department,
      points: (existing?.points || 0) + pts,
      wins: (existing?.wins || 0) + (player.userId === winnerUserId ? 1 : 0),
      matchesPlayed: (existing?.matchesPlayed || 0) + 1,
      updatedAt: nowIso,
    };
  }
}

export function createArcadeRoom(
  state: ArcadeDatabaseState,
  host: ArcadePlayerRef,
  game: ArcadeGameType
): ArcadeRoom {
  finalizeMonthlyChampion(state);
  // Clean up very old finished rooms (older than 45 min)
  const cutoff = Date.now() - 45 * 60 * 1000;
  for (const [k, r] of Object.entries(state.rooms)) {
    if (Date.parse(r.updatedAt) < cutoff) {
      delete state.rooms[k];
    }
  }

  const code = makeRoomCode(state.rooms);
  const now = new Date().toISOString();
  const ip = normalizeClientIp(host.ip);
  const minPlayers = 2;
  const maxPlayers = game === 'uno' ? 4 : 12;

  const room: ArcadeRoom = {
    code,
    game,
    hostUserId: host.userId,
    status: 'lobby',
    minPlayers,
    maxPlayers,
    players: [
      {
        userId: host.userId,
        name: host.name,
        department: host.department,
        optedIn: true,
        connected: true,
        joinedAt: now,
        lastSeenAt: now,
        initialIp: ip,
        currentIp: ip,
        score: 0,
      },
    ],
    createdAt: now,
    updatedAt: now,
    invalidForLeaderboard: false,
  };
  state.rooms[code] = room;
  return room;
}

export function joinArcadeRoom(
  state: ArcadeDatabaseState,
  codeRaw: string,
  playerRef: ArcadePlayerRef
): ArcadeRoom {
  const code = String(codeRaw || '').trim().toUpperCase();
  const room = state.rooms[code];
  if (!room) {
    throw new Error(`Room "${code}" tidak ditemukan.`);
  }
  const existing = room.players.find((p) => p.userId === playerRef.userId);
  if (existing) {
    existing.name = playerRef.name;
    existing.department = playerRef.department;
    markPlayerIpAndCheckDrift(state, room, playerRef.userId, playerRef.ip);
    room.updatedAt = new Date().toISOString();
    return room;
  }
  if (room.status !== 'lobby') {
    throw new Error('Match sudah berjalan. Tunggu ronde berikutnya atau buat room baru.');
  }
  if (room.players.length >= room.maxPlayers) {
    throw new Error(`Room sudah penuh (maks. ${room.maxPlayers} pemain).`);
  }
  const now = new Date().toISOString();
  const ip = normalizeClientIp(playerRef.ip);
  room.players.push({
    userId: playerRef.userId,
    name: playerRef.name,
    department: playerRef.department,
    optedIn: true,
    connected: true,
    joinedAt: now,
    lastSeenAt: now,
    initialIp: ip,
    currentIp: ip,
    score: 0,
  });
  room.updatedAt = now;
  return room;
}

export function toggleArcadeOptIn(
  state: ArcadeDatabaseState,
  codeRaw: string,
  userId: string,
  optedIn?: boolean
): ArcadeRoom {
  const code = String(codeRaw || '').trim().toUpperCase();
  const room = state.rooms[code];
  if (!room) throw new Error('Room tidak ditemukan.');
  const player = room.players.find((p) => p.userId === userId);
  if (!player) throw new Error('Anda belum bergabung di room ini.');
  if (room.status !== 'lobby') return room;
  player.optedIn = typeof optedIn === 'boolean' ? optedIn : !player.optedIn;
  player.lastSeenAt = new Date().toISOString();
  room.updatedAt = new Date().toISOString();
  return room;
}

export function leaveArcadeRoom(
  state: ArcadeDatabaseState,
  codeRaw: string,
  userId: string
): ArcadeRoom | null {
  const code = String(codeRaw || '').trim().toUpperCase();
  const room = state.rooms[code];
  if (!room) return null;

  if (room.status === 'lobby') {
    room.players = room.players.filter((p) => p.userId !== userId);
    if (room.players.length === 0) {
      delete state.rooms[code];
      return null;
    }
    if (room.hostUserId === userId) {
      room.hostUserId = room.players[0].userId;
    }
  } else if (room.status === 'playing') {
    const p = room.players.find((pl) => pl.userId === userId);
    if (p) p.connected = false;
    const stillConnected = room.players.filter((pl) => pl.connected).length;
    if (stillConnected === 0) {
      room.status = 'finished';
      room.finishedAt = new Date().toISOString();
      room.invalidForLeaderboard = true;
      room.invalidReason = 'Semua pemain keluar sebelum match selesai.';
    }
  }
  room.updatedAt = new Date().toISOString();
  return room;
}

// ===== UNO Engine =====
function buildUnoDeck(): UnoCard[] {
  const colors: Array<Exclude<UnoColor, 'wild'>> = ['red', 'yellow', 'green', 'blue'];
  const deck: UnoCard[] = [];
  let seq = 0;
  const push = (color: UnoColor, value: UnoValue) => {
    seq += 1;
    deck.push({ id: `c${seq}_${color}_${value}`, color, value });
  };

  for (const color of colors) {
    push(color, '0');
    for (let i = 1; i <= 9; i++) {
      push(color, String(i) as UnoValue);
      push(color, String(i) as UnoValue);
    }
    for (let k = 0; k < 2; k++) {
      push(color, 'skip');
      push(color, 'reverse');
      push(color, 'draw2');
    }
  }
  for (let w = 0; w < 4; w++) {
    push('wild', 'wild');
    push('wild', 'wild4');
  }
  return shuffle(deck);
}

export function isUnoCardPlayable(
  card: UnoCard,
  topCard: UnoCard,
  activeColor: Exclude<UnoColor, 'wild'>,
  pendingDrawCount: number
): boolean {
  if (pendingDrawCount > 0) {
    if (topCard.value === 'draw2') {
      return card.value === 'draw2' || card.value === 'wild4';
    }
    if (topCard.value === 'wild4') {
      return card.value === 'wild4';
    }
  }
  if (card.color === 'wild') return true;
  if (card.color === activeColor) return true;
  if (card.value === topCard.value) return true;
  return false;
}

function drawCardsFromUnoDeck(uno: UnoGameState, count: number): UnoCard[] {
  const drawn: UnoCard[] = [];
  for (let i = 0; i < count; i++) {
    if (uno.deck.length === 0) {
      if (uno.discard.length <= 1) break;
      const top = uno.discard.pop()!;
      uno.deck = shuffle(uno.discard);
      uno.discard = [top];
    }
    const card = uno.deck.pop();
    if (card) drawn.push(card);
  }
  return drawn;
}

function advanceUnoTurn(uno: UnoGameState, steps: number = 1): void {
  const n = uno.turnOrder.length;
  uno.currentTurnIdx = ((uno.currentTurnIdx + uno.direction * steps) % n + n) % n;
  uno.hasDrawnThisTurn = false;
  uno.drawnCardId = undefined;
  uno.turnStartedAt = Date.now();
}

export function startArcadeMatch(
  state: ArcadeDatabaseState,
  codeRaw: string,
  requesterUserId: string
): ArcadeRoom {
  const code = String(codeRaw || '').trim().toUpperCase();
  const room = state.rooms[code];
  if (!room) throw new Error('Room tidak ditemukan.');
  if (room.hostUserId !== requesterUserId) {
    throw new Error('Hanya host room yang bisa memulai match.');
  }
  if (room.status !== 'lobby') {
    throw new Error('Match sudah dimulai.');
  }

  const readyPlayers = room.players.filter((p) => p.optedIn);
  if (readyPlayers.length < room.minPlayers) {
    throw new Error(
      `Minimal ${room.minPlayers} pemain siap (opt-in) untuk memulai (${readyPlayers.length}/${room.minPlayers}).`
    );
  }

  // Only keep opted-in players in the active match
  room.players = readyPlayers.map((p) => ({
    ...p,
    score: 0,
    initialIp: p.currentIp || p.initialIp,
    lastGuessAt: 0,
  }));
  room.status = 'playing';
  room.startedAt = new Date().toISOString();
  room.updatedAt = room.startedAt;
  room.invalidForLeaderboard = false;
  room.invalidReason = undefined;
  room.leaderboardAwarded = false;
  room.antiFarmBlocked = false;
  room.matchSignature = computeMatchSignature(room.players);

  const nowMs = Date.now();

  if (room.game === 'uno') {
    const deck = buildUnoDeck();
    const hands: Record<string, UnoCard[]> = {};
    for (const p of room.players) {
      hands[p.userId] = [];
    }
    for (let round = 0; round < 7; round++) {
      for (const p of room.players) {
        const card = deck.pop();
        if (card) hands[p.userId].push(card);
      }
    }
    // Flip first non-wild card to discard
    let topCard = deck.pop()!;
    let safety = 0;
    while (topCard.color === 'wild' && safety < 20) {
      deck.unshift(topCard);
      topCard = deck.pop()!;
      safety += 1;
    }
    const activeColor: Exclude<UnoColor, 'wild'> =
      topCard.color === 'wild' ? 'red' : topCard.color;
    room.uno = {
      deck,
      discard: [topCard],
      hands,
      turnOrder: shuffle(room.players.map((p) => p.userId)),
      currentTurnIdx: 0,
      direction: 1,
      activeColor,
      pendingDrawCount: 0,
      hasDrawnThisTurn: false,
      unoCalledBy: [],
      lastActionText: `Kartu awal dibuka: ${topCard.color.toUpperCase()} ${topCard.value.toUpperCase()}`,
      placements: [],
      turnStartedAt: nowMs,
    };
  } else if (room.game === 'trivia') {
    const questions = shuffle(state.currentPack.trivia).slice(0, 10);
    const totals: Record<string, { score: number; correctCount: number }> = {};
    for (const p of room.players) {
      totals[p.userId] = { score: 0, correctCount: 0 };
    }
    room.trivia = {
      packKey: state.currentPack.packKey,
      questions,
      currentIndex: 0,
      phase: 'question',
      roundStartedAt: nowMs,
      roundEndsAt: nowMs + TRIVIA_QUESTION_DURATION_MS,
      revealEndsAt: 0,
      answers: {},
      totals,
    };
  } else {
    const items = shuffle(state.currentPack.guess).slice(0, 8);
    const totals: Record<string, { score: number; wins: number }> = {};
    for (const p of room.players) {
      totals[p.userId] = { score: 0, wins: 0 };
    }
    room.guess = {
      packKey: state.currentPack.packKey,
      items,
      currentIndex: 0,
      phase: 'guessing',
      roundStartedAt: nowMs,
      roundEndsAt: nowMs + GUESS_ROUND_DURATION_MS,
      revealEndsAt: 0,
      feed: [],
      totals,
    };
  }

  return room;
}

export function handleUnoAction(
  state: ArcadeDatabaseState,
  room: ArcadeRoom,
  userId: string,
  action: {
    type: 'play' | 'draw' | 'pass' | 'call_uno';
    cardId?: string;
    chosenColor?: string;
  },
  ip?: string
): ArcadeRoom {
  if (room.game !== 'uno' || room.status !== 'playing' || !room.uno) {
    throw new Error('Match UNO tidak sedang berlangsung.');
  }
  markPlayerIpAndCheckDrift(state, room, userId, ip);
  const uno = room.uno;
  const currentPlayerId = uno.turnOrder[uno.currentTurnIdx];
  const actor = room.players.find((p) => p.userId === userId);
  if (!actor) throw new Error('Anda bukan peserta room ini.');
  const hand = uno.hands[userId] || [];

  if (action.type === 'call_uno') {
    if (hand.length <= 2 && !uno.unoCalledBy.includes(userId)) {
      uno.unoCalledBy.push(userId);
      uno.lastActionText = `${actor.name} berteriak UNO!`;
    }
    room.updatedAt = new Date().toISOString();
    return room;
  }

  if (currentPlayerId !== userId) {
    throw new Error('Belum giliran Anda.');
  }

  const topCard = uno.discard[uno.discard.length - 1];

  if (action.type === 'draw') {
    if (uno.pendingDrawCount > 0) {
      const drawn = drawCardsFromUnoDeck(uno, uno.pendingDrawCount);
      hand.push(...drawn);
      uno.unoCalledBy = uno.unoCalledBy.filter((id) => id !== userId);
      uno.lastActionText = `${actor.name} mengambil +${drawn.length} kartu hukuman.`;
      uno.pendingDrawCount = 0;
      advanceUnoTurn(uno, 1);
      room.updatedAt = new Date().toISOString();
      return room;
    }
    if (uno.hasDrawnThisTurn) {
      throw new Error('Anda sudah mengambil 1 kartu giliran ini.');
    }
    const [drawnCard] = drawCardsFromUnoDeck(uno, 1);
    if (!drawnCard) {
      advanceUnoTurn(uno, 1);
      room.updatedAt = new Date().toISOString();
      return room;
    }
    hand.push(drawnCard);
    uno.unoCalledBy = uno.unoCalledBy.filter((id) => id !== userId);
    uno.hasDrawnThisTurn = true;
    uno.drawnCardId = drawnCard.id;
    const canPlayDrawn = isUnoCardPlayable(drawnCard, topCard, uno.activeColor, 0);
    if (!canPlayDrawn) {
      uno.lastActionText = `${actor.name} ambil 1 kartu & lewat giliran.`;
      advanceUnoTurn(uno, 1);
    } else {
      uno.lastActionText = `${actor.name} mengambil 1 kartu (bisa langsung dimainkan atau Lewat).`;
    }
    room.updatedAt = new Date().toISOString();
    return room;
  }

  if (action.type === 'pass') {
    if (!uno.hasDrawnThisTurn) {
      throw new Error('Ambil 1 kartu terlebih dahulu jika tidak ada kartu yang valid.');
    }
    uno.lastActionText = `${actor.name} melewatkan giliran.`;
    advanceUnoTurn(uno, 1);
    room.updatedAt = new Date().toISOString();
    return room;
  }

  // action.type === 'play'
  const cardIdx = hand.findIndex((c) => c.id === action.cardId);
  if (cardIdx === -1) {
    throw new Error('Kartu tidak ditemukan di tangan Anda.');
  }
  const card = hand[cardIdx];
  if (!isUnoCardPlayable(card, topCard, uno.activeColor, uno.pendingDrawCount)) {
    throw new Error('Kartu tidak cocok dengan warna/angka kartu di meja.');
  }

  hand.splice(cardIdx, 1);
  uno.discard.push(card);

  if (card.color === 'wild') {
    const validColors: Array<Exclude<UnoColor, 'wild'>> = ['red', 'yellow', 'green', 'blue'];
    const rawCol = String(action.chosenColor || '').toLowerCase() as Exclude<UnoColor, 'wild'>;
    uno.activeColor = validColors.includes(rawCol) ? rawCol : 'red';
  } else {
    uno.activeColor = card.color;
  }

  if (card.value === 'draw2') {
    uno.pendingDrawCount += 2;
  } else if (card.value === 'wild4') {
    uno.pendingDrawCount += 4;
  }

  const label =
    card.color === 'wild'
      ? `${card.value === 'wild4' ? 'WILD +4' : 'WILD'} (warna ${uno.activeColor.toUpperCase()})`
      : `${card.color.toUpperCase()} ${card.value.toUpperCase()}`;
  uno.lastActionText = `${actor.name} memainkan ${label}.`;

  // Check if player hit 0 cards -> Win!
  if (hand.length === 0) {
    uno.winnerUserId = userId;
    room.status = 'finished';
    room.finishedAt = new Date().toISOString();
    const ranked = [userId, ...room.players
      .filter((p) => p.userId !== userId)
      .sort((a, b) => (uno.hands[a.userId]?.length || 0) - (uno.hands[b.userId]?.length || 0))
      .map((p) => p.userId)];
    uno.placements = ranked;
    const pts: Record<string, number> = {};
    ranked.forEach((pid, idx) => {
      pts[pid] = UNO_POINTS_TABLE[idx] ?? 20;
      const pl = room.players.find((x) => x.userId === pid);
      if (pl) pl.score = pts[pid];
    });
    awardMatchPoints(state, room, pts, userId);
    uno.lastActionText = `${actor.name} MENANG permainan UNO!`;
    room.updatedAt = new Date().toISOString();
    return room;
  }

  // Apply UNO call reminder penalty if forgot when dropping to 1 card
  if (hand.length === 1 && !uno.unoCalledBy.includes(userId)) {
    const [pen] = drawCardsFromUnoDeck(uno, 1);
    if (pen) {
      hand.push(pen);
      uno.lastActionText = `${actor.name} lupa tekan UNO! (+1 kartu).`;
    }
  } else if (hand.length > 1) {
    uno.unoCalledBy = uno.unoCalledBy.filter((id) => id !== userId);
  }

  if (card.value === 'reverse') {
    if (uno.turnOrder.length === 2) {
      advanceUnoTurn(uno, 2);
    } else {
      uno.direction = uno.direction === 1 ? -1 : 1;
      advanceUnoTurn(uno, 1);
    }
  } else if (card.value === 'skip') {
    advanceUnoTurn(uno, 2);
  } else {
    advanceUnoTurn(uno, 1);
  }

  room.updatedAt = new Date().toISOString();
  return room;
}

// ===== Trivia Engine =====
export function handleTriviaAnswer(
  state: ArcadeDatabaseState,
  room: ArcadeRoom,
  userId: string,
  optionIndex: number,
  ip?: string
): ArcadeRoom {
  if (room.game !== 'trivia' || room.status !== 'playing' || !room.trivia) {
    throw new Error('Match Trivia tidak sedang berlangsung.');
  }
  markPlayerIpAndCheckDrift(state, room, userId, ip);
  const tr = room.trivia;
  if (tr.phase !== 'question') {
    throw new Error('Ronde sudah selesai, tunggu soal berikutnya.');
  }
  if (tr.answers[userId]) {
    throw new Error('Anda sudah menjawab soal ini.');
  }
  const idx = Number(optionIndex);
  if (!Number.isInteger(idx) || idx < 0 || idx > 3) {
    throw new Error('Pilihan jawaban tidak valid.');
  }

  const now = Date.now();
  const q = tr.questions[tr.currentIndex];
  const elapsedMs = Math.max(0, Math.min(TRIVIA_QUESTION_DURATION_MS, now - tr.roundStartedAt));
  const correct = idx === q.correctIndex;
  const speedRatio = Math.max(0, 1 - elapsedMs / TRIVIA_QUESTION_DURATION_MS);
  const pointsEarned = correct ? 100 + Math.round(speedRatio * 50) : 0;

  tr.answers[userId] = {
    optionIndex: idx,
    answeredAt: now,
    elapsedMs,
    correct,
    pointsEarned,
  };

  if (!tr.totals[userId]) {
    tr.totals[userId] = { score: 0, correctCount: 0 };
  }
  tr.totals[userId].score += pointsEarned;
  if (correct) tr.totals[userId].correctCount += 1;

  const p = room.players.find((pl) => pl.userId === userId);
  if (p) p.score = tr.totals[userId].score;

  // Auto reveal early if everyone answered
  if (Object.keys(tr.answers).length >= room.players.length) {
    tr.phase = 'reveal';
    tr.revealEndsAt = now + TRIVIA_REVEAL_DURATION_MS;
  }

  room.updatedAt = new Date().toISOString();
  return room;
}

// ===== Tebak Gambar Engine =====
export function handleGuessAttempt(
  state: ArcadeDatabaseState,
  room: ArcadeRoom,
  userId: string,
  textRaw: string,
  ip?: string
): { room: ArcadeRoom; correct: boolean; rateLimited?: boolean } {
  if (room.game !== 'guess' || room.status !== 'playing' || !room.guess) {
    throw new Error('Match Tebak Gambar tidak sedang berlangsung.');
  }
  markPlayerIpAndCheckDrift(state, room, userId, ip);
  const gs = room.guess;
  if (gs.phase !== 'guessing') {
    throw new Error('Ronde sudah selesai, tunggu gambar berikutnya.');
  }
  const player = room.players.find((p) => p.userId === userId);
  if (!player) throw new Error('Anda bukan peserta room ini.');

  const now = Date.now();
  if (player.lastGuessAt && now - player.lastGuessAt < GUESS_RATE_LIMIT_MS) {
    return { room, correct: false, rateLimited: true };
  }
  player.lastGuessAt = now;

  const cleanText = String(textRaw || '').trim().slice(0, 60);
  if (!cleanText) {
    throw new Error('Masukkan tebakan terlebih dahulu.');
  }
  const normalized = normalizeGuessAnswer(cleanText);
  const item = gs.items[gs.currentIndex];
  const acceptedSet = new Set([
    normalizeGuessAnswer(item.answer),
    ...item.acceptedAnswers.map(normalizeGuessAnswer),
  ]);
  const isCorrect = Boolean(normalized) && acceptedSet.has(normalized);

  if (isCorrect) {
    const elapsedMs = Math.max(0, Math.min(GUESS_ROUND_DURATION_MS, now - gs.roundStartedAt));
    const speedRatio = Math.max(0, 1 - elapsedMs / GUESS_ROUND_DURATION_MS);
    const pts = 150 + Math.round(speedRatio * 50);

    gs.phase = 'reveal';
    gs.revealEndsAt = now + GUESS_REVEAL_DURATION_MS;
    gs.roundWinnerUserId = userId;
    gs.roundWinnerName = player.name;
    gs.roundWinnerDept = player.department;
    gs.roundWinnerElapsedMs = elapsedMs;
    gs.roundWinnerPoints = pts;

    if (!gs.totals[userId]) gs.totals[userId] = { score: 0, wins: 0 };
    gs.totals[userId].score += pts;
    gs.totals[userId].wins += 1;
    player.score = gs.totals[userId].score;

    gs.feed.unshift({
      id: `gf_${now}_${Math.random().toString(36).slice(2, 6)}`,
      userId,
      name: player.name,
      department: player.department,
      text: `${player.name} menebak BENAR! (+${pts} poin)`,
      correct: true,
      at: now,
    });
    gs.feed = gs.feed.slice(0, 20);
  } else {
    gs.feed.unshift({
      id: `gf_${now}_${Math.random().toString(36).slice(2, 6)}`,
      userId,
      name: player.name,
      department: player.department,
      text: cleanText,
      correct: false,
      at: now,
    });
    gs.feed = gs.feed.slice(0, 20);
  }

  room.updatedAt = new Date().toISOString();
  return { room, correct: isCorrect };
}

/**
 * Advances server-authoritative timers for all playing Trivia & Tebak Gambar rooms.
 * Returns array of room codes that changed.
 */
export function tickArcadeRooms(
  state: ArcadeDatabaseState,
  nowMs: number = Date.now()
): string[] {
  const changed: string[] = [];

  for (const room of Object.values(state.rooms)) {
    if (room.status !== 'playing') continue;

    if (room.game === 'trivia' && room.trivia) {
      const tr = room.trivia;
      if (tr.phase === 'question' && nowMs >= tr.roundEndsAt) {
        tr.phase = 'reveal';
        tr.revealEndsAt = nowMs + TRIVIA_REVEAL_DURATION_MS;
        room.updatedAt = new Date(nowMs).toISOString();
        changed.push(room.code);
      } else if (tr.phase === 'reveal' && nowMs >= tr.revealEndsAt) {
        if (tr.currentIndex + 1 >= tr.questions.length) {
          room.status = 'finished';
          room.finishedAt = new Date(nowMs).toISOString();
          const ranked = Object.entries(tr.totals).sort(
            (a, b) => b[1].score - a[1].score || b[1].correctCount - a[1].correctCount
          );
          const winnerId = ranked[0]?.[0];
          tr.winnerUserId = winnerId;
          const pts: Record<string, number> = {};
          for (const [uid, t] of Object.entries(tr.totals)) {
            pts[uid] = Math.round(t.score / 5) + (uid === winnerId ? 40 : 10);
          }
          awardMatchPoints(state, room, pts, winnerId);
        } else {
          tr.currentIndex += 1;
          tr.phase = 'question';
          tr.answers = {};
          tr.roundStartedAt = nowMs;
          tr.roundEndsAt = nowMs + TRIVIA_QUESTION_DURATION_MS;
        }
        room.updatedAt = new Date(nowMs).toISOString();
        changed.push(room.code);
      }
    }

    if (room.game === 'guess' && room.guess) {
      const gs = room.guess;
      if (gs.phase === 'guessing' && nowMs >= gs.roundEndsAt) {
        gs.phase = 'reveal';
        gs.revealEndsAt = nowMs + GUESS_REVEAL_DURATION_MS;
        room.updatedAt = new Date(nowMs).toISOString();
        changed.push(room.code);
      } else if (gs.phase === 'reveal' && nowMs >= gs.revealEndsAt) {
        if (gs.currentIndex + 1 >= gs.items.length) {
          room.status = 'finished';
          room.finishedAt = new Date(nowMs).toISOString();
          const ranked = Object.entries(gs.totals).sort(
            (a, b) => b[1].score - a[1].score || b[1].wins - a[1].wins
          );
          const winnerId = ranked[0]?.[0];
          gs.winnerUserId = winnerId;
          const pts: Record<string, number> = {};
          for (const [uid, t] of Object.entries(gs.totals)) {
            pts[uid] = Math.round(t.score / 5) + (uid === winnerId ? 40 : 10);
          }
          awardMatchPoints(state, room, pts, winnerId);
        } else {
          gs.currentIndex += 1;
          gs.phase = 'guessing';
          gs.roundStartedAt = nowMs;
          gs.roundEndsAt = nowMs + GUESS_ROUND_DURATION_MS;
          gs.roundWinnerUserId = undefined;
          gs.roundWinnerName = undefined;
          gs.roundWinnerDept = undefined;
          gs.roundWinnerElapsedMs = undefined;
          gs.roundWinnerPoints = undefined;
          gs.feed = [];
        }
        room.updatedAt = new Date(nowMs).toISOString();
        changed.push(room.code);
      }
    }
  }

  return changed;
}

// ===== Safe Client Projection (NEVER leaks opponent cards or active answers!) =====
export function projectRoomForViewer(room: ArcadeRoom, viewerUserId: string) {
  const base = {
    code: room.code,
    game: room.game,
    hostUserId: room.hostUserId,
    status: room.status,
    minPlayers: room.minPlayers,
    maxPlayers: room.maxPlayers,
    optedInCount: room.players.filter((p) => p.optedIn).length,
    players: room.players.map((p) => ({
      userId: p.userId,
      name: p.name,
      department: p.department,
      optedIn: p.optedIn,
      connected: p.connected,
      score: p.score,
      cardCount: room.uno?.hands[p.userId]?.length ?? 0,
      awardedPoints: room.awardedPoints?.[p.userId] ?? 0,
    })),
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    invalidForLeaderboard: room.invalidForLeaderboard,
    invalidReason: room.invalidReason,
    antiFarmBlocked: Boolean(room.antiFarmBlocked),
    serverNow: Date.now(),
  };

  if (room.game === 'uno' && room.uno) {
    const uno = room.uno;
    const topCard = uno.discard[uno.discard.length - 1];
    const myHand = uno.hands[viewerUserId] || [];
    const currentTurnUserId = uno.turnOrder[uno.currentTurnIdx];
    const validCardIds =
      currentTurnUserId === viewerUserId && room.status === 'playing'
        ? myHand
            .filter((c) =>
              isUnoCardPlayable(c, topCard, uno.activeColor, uno.pendingDrawCount)
            )
            .map((c) => c.id)
        : [];
    return {
      ...base,
      uno: {
        topCard,
        activeColor: uno.activeColor,
        direction: uno.direction,
        turnOrder: uno.turnOrder,
        currentTurnUserId,
        pendingDrawCount: uno.pendingDrawCount,
        hasDrawnThisTurn: uno.hasDrawnThisTurn,
        drawnCardId: currentTurnUserId === viewerUserId ? uno.drawnCardId : undefined,
        unoCalledBy: uno.unoCalledBy,
        deckCount: uno.deck.length,
        lastActionText: uno.lastActionText,
        winnerUserId: uno.winnerUserId,
        placements: uno.placements,
        myHand,
        validCardIds,
      },
    };
  }

  if (room.game === 'trivia' && room.trivia) {
    const tr = room.trivia;
    const q = tr.questions[tr.currentIndex];
    const isReveal = tr.phase === 'reveal' || room.status === 'finished';
    return {
      ...base,
      trivia: {
        packKey: tr.packKey,
        currentIndex: tr.currentIndex,
        totalQuestions: tr.questions.length,
        phase: tr.phase,
        roundStartedAt: tr.roundStartedAt,
        roundEndsAt: tr.roundEndsAt,
        revealEndsAt: tr.revealEndsAt,
        question: q
          ? {
              id: q.id,
              category: q.category,
              question: q.question,
              options: q.options,
              // NEVER leak correctIndex before reveal!
              ...(isReveal ? { correctIndex: q.correctIndex } : {}),
            }
          : null,
        myAnswer: tr.answers[viewerUserId] ?? null,
        answeredCount: Object.keys(tr.answers).length,
        answeredUserIds: Object.keys(tr.answers),
        totals: tr.totals,
        winnerUserId: tr.winnerUserId,
      },
    };
  }

  if (room.game === 'guess' && room.guess) {
    const gs = room.guess;
    const item = gs.items[gs.currentIndex];
    const isReveal = gs.phase === 'reveal' || room.status === 'finished';
    return {
      ...base,
      guess: {
        packKey: gs.packKey,
        currentIndex: gs.currentIndex,
        totalRounds: gs.items.length,
        phase: gs.phase,
        roundStartedAt: gs.roundStartedAt,
        roundEndsAt: gs.roundEndsAt,
        revealEndsAt: gs.revealEndsAt,
        item: item
          ? {
              id: item.id,
              category: item.category,
              hint: item.hint,
              imageUrl: `/api/arcade/assets/${encodeURIComponent(gs.packKey)}/${encodeURIComponent(item.id)}`,
              // NEVER leak answer before reveal!
              ...(isReveal ? { answer: item.answer } : {}),
            }
          : null,
        roundWinnerUserId: gs.roundWinnerUserId,
        roundWinnerName: gs.roundWinnerName,
        roundWinnerDept: gs.roundWinnerDept,
        roundWinnerElapsedMs: gs.roundWinnerElapsedMs,
        roundWinnerPoints: gs.roundWinnerPoints,
        feed: gs.feed,
        totals: gs.totals,
        winnerUserId: gs.winnerUserId,
      },
    };
  }

  return base;
}

export function buildLeaderboardSnapshot(
  state: ArcadeDatabaseState,
  viewerUserId: string
) {
  finalizeMonthlyChampion(state);
  const activeMonth = state.activeMonth;
  const { year } = getWitaParts();
  const board = state.monthly_scores[activeMonth] || {};
  const ranked = Object.values(board).sort(
    (a, b) => b.points - a.points || b.wins - a.wins || a.updatedAt.localeCompare(b.updatedAt)
  );
  const top10 = ranked.slice(0, 10).map((entry, idx) => ({
    rank: idx + 1,
    ...entry,
    isMe: entry.userId === viewerUserId,
  }));
  const myIdx = ranked.findIndex((e) => e.userId === viewerUserId);
  const myEntry =
    myIdx >= 0
      ? {
          rank: myIdx + 1,
          ...ranked[myIdx],
          isMe: true,
        }
      : null;

  // Build Jan–Dec summary for current year
  const champions12 = Array.from({ length: 12 }, (_, idx) => {
    const month = idx + 1;
    const period = `${year}-${String(month).padStart(2, '0')}`;
    const archived = state.monthly_champions.find((c) => c.period === period) || null;
    const isCurrentMonth = period === activeMonth;
    return {
      period,
      year,
      month,
      isCurrentMonth,
      champion: archived,
    };
  });

  return {
    activeMonth,
    year,
    top10,
    myEntry,
    champions12,
    packInfo: {
      packKey: state.currentPack.packKey,
      source: state.currentPack.source,
      createdAt: state.currentPack.createdAt,
      expiresAt: state.currentPack.expiresAt,
      triviaCount: state.currentPack.trivia.length,
      guessCount: state.currentPack.guess.length,
    },
  };
}

export function findArcadeGuessSvg(
  state: ArcadeDatabaseState,
  packKey: string,
  itemId: string
): string | null {
  const packs = [state.currentPack, state.previousPack].filter(
    (p): p is ArcadePack => Boolean(p)
  );
  for (const p of packs) {
    if (p.packKey === packKey) {
      const found = p.guess.find((g) => g.id === itemId);
      if (found?.svg) return found.svg;
    }
  }
  // Final fallback search across any room or seed
  for (const room of Object.values(state.rooms)) {
    const found = room.guess?.items.find((g) => g.id === itemId);
    if (found?.svg) return found.svg;
  }
  const seed = SEED_GUESS_ITEMS.find((g) => g.id === itemId);
  return seed?.svg ?? null;
}

export function listLobbyRooms(state: ArcadeDatabaseState) {
  return Object.values(state.rooms)
    .filter((r) => r.status === 'lobby' || r.status === 'playing')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 30)
    .map((r) => ({
      code: r.code,
      game: r.game,
      status: r.status,
      hostName:
        r.players.find((p) => p.userId === r.hostUserId)?.name || 'Host',
      playerCount: r.players.length,
      optedInCount: r.players.filter((p) => p.optedIn).length,
      minPlayers: r.minPlayers,
      maxPlayers: r.maxPlayers,
      createdAt: r.createdAt,
    }));
}
