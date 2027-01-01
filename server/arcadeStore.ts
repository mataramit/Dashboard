import fs from 'fs';
import path from 'path';
import {
  DEFAULT_ARCADE_GEOFENCE,
  DEFAULT_MEAL_WINDOWS,
  buildLeaderboardSnapshot,
  checkArcadeAccess,
  createArcadeRoom,
  createInitialArcadeState,
  evaluateArcadeGeoStatus,
  finalizeMonthlyChampion,
  findArcadeGuessSvg,
  handleGuessAttempt,
  handleTriviaAnswer,
  handleUnoAction,
  joinArcadeRoom,
  leaveArcadeRoom,
  listLobbyRooms,
  markPlayerIpAndCheckDrift,
  parseAllowlistEnv,
  projectRoomForViewer,
  rotatePackEvery48h,
  startArcadeMatch,
  tickArcadeRooms,
  toggleArcadeOptIn,
  type ArcadeAccessCheckResult,
  type ArcadeDatabaseState,
  type ArcadeGameType,
  type ArcadeGeoFenceConfig,
  type ArcadeGeoSampleInput,
  type ArcadeGeoVerification,
  type ArcadeMealWindow,
  type ArcadePlayerRef,
  type ArcadeRoom,
} from './arcadeCore';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const ARCADE_DB_FILE = path.join(DATA_DIR, 'arcade-db.json');

const IS_CLOUDFLARE_RUNTIME =
  typeof (globalThis as Record<string, unknown>).WebSocketPair !== 'undefined' ||
  (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers');

export interface ArcadeStoreOptions {
  skipDisk?: boolean;
  initialState?: ArcadeDatabaseState | null;
  onChange?: (state: ArcadeDatabaseState) => void;
  hotelIpAllowlistEnv?: string;
}

export class ArcadeStore {
  private readonly skipDisk: boolean;
  private readonly onChange?: (state: ArcadeDatabaseState) => void;
  private state: ArcadeDatabaseState;

  constructor(options: ArcadeStoreOptions = {}) {
    this.skipDisk = Boolean(options.skipDisk) || IS_CLOUDFLARE_RUNTIME;
    this.onChange = options.onChange;
    const envAllowlist = parseAllowlistEnv(
      options.hotelIpAllowlistEnv ??
        (typeof process !== 'undefined' ? process.env?.HOTEL_IP_ALLOWLIST : '')
    );

    if (options.initialState) {
      this.state = this.hydrate(options.initialState, envAllowlist);
    } else if (!this.skipDisk) {
      this.state = this.loadFromDisk(envAllowlist);
    } else {
      this.state = createInitialArcadeState(envAllowlist);
    }
  }

  private hydrate(
    raw: Partial<ArcadeDatabaseState>,
    envAllowlist: string[]
  ): ArcadeDatabaseState {
    const base = createInitialArcadeState(envAllowlist);
    if (!raw || typeof raw !== 'object') return base;
    const savedAllowlist = Array.isArray(raw.config?.hotelIpAllowlist)
      ? raw.config!.hotelIpAllowlist.filter((s) => typeof s === 'string' && s.trim())
      : [];
    const mergedAllowlist = envAllowlist.length > 0 ? envAllowlist : savedAllowlist;
    const savedWindows =
      Array.isArray(raw.config?.mealWindows) && raw.config!.mealWindows.length > 0
        ? raw.config!.mealWindows
        : DEFAULT_MEAL_WINDOWS.map((w) => ({ ...w }));

    return {
      activeMonth:
        typeof raw.activeMonth === 'string' && /^\d{4}-\d{2}$/.test(raw.activeMonth)
          ? raw.activeMonth
          : base.activeMonth,
      config: {
        hotelIpAllowlist: mergedAllowlist,
        mealWindows: savedWindows,
        geoFence: {
          ...DEFAULT_ARCADE_GEOFENCE,
          ...(raw.config?.geoFence || {}),
        },
      },
      currentPack:
        raw.currentPack && raw.currentPack.packKey
          ? raw.currentPack
          : base.currentPack,
      previousPack: raw.previousPack ?? base.previousPack,
      rooms: raw.rooms && typeof raw.rooms === 'object' ? raw.rooms : {},
      monthly_scores:
        raw.monthly_scores && typeof raw.monthly_scores === 'object'
          ? raw.monthly_scores
          : base.monthly_scores,
      monthly_champions: Array.isArray(raw.monthly_champions)
        ? raw.monthly_champions
        : [],
      dailySignatureCounts:
        raw.dailySignatureCounts && typeof raw.dailySignatureCounts === 'object'
          ? raw.dailySignatureCounts
          : {},
      geoStatuses:
        raw.geoStatuses && typeof raw.geoStatuses === 'object'
          ? raw.geoStatuses
          : {},
    };
  }

  private loadFromDisk(envAllowlist: string[]): ArcadeDatabaseState {
    try {
      if (fs.existsSync(ARCADE_DB_FILE)) {
        const raw = fs.readFileSync(ARCADE_DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<ArcadeDatabaseState>;
        return this.hydrate(parsed, envAllowlist);
      }
    } catch {
      // Fallback to fresh state
    }
    const seeded = createInitialArcadeState(envAllowlist);
    this.save(seeded);
    return seeded;
  }

  public persist(): void {
    this.save();
  }

  private save(nextState?: ArcadeDatabaseState): void {
    if (nextState) {
      this.state = nextState;
    }
    if (!this.skipDisk) {
      try {
        if (!fs.existsSync(DATA_DIR)) {
          fs.mkdirSync(DATA_DIR, { recursive: true });
        }
        const tmpFile = `${ARCADE_DB_FILE}.tmp`;
        fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
        fs.renameSync(tmpFile, ARCADE_DB_FILE);
      } catch {
        // Non-fatal in constrained filesystems
      }
    }
    if (this.onChange) {
      this.onChange(this.state);
    }
  }

  public applyEnvAllowlist(rawEnv?: string | null): void {
    const parsed = parseAllowlistEnv(rawEnv);
    if (parsed.length > 0) {
      this.state.config.hotelIpAllowlist = parsed;
    }
  }

  public checkAccess(
    clientIp: string,
    mealWindows?: ArcadeMealWindow[]
  ): ArcadeAccessCheckResult {
    return checkArcadeAccess({
      clientIp,
      hotelIpAllowlist: this.state.config.hotelIpAllowlist,
      mealWindows: mealWindows && mealWindows.length > 0
        ? mealWindows
        : this.state.config.mealWindows,
    });
  }

  public updateConfig(patch: {
    hotelIpAllowlist?: string[];
    mealWindows?: ArcadeMealWindow[];
    geoFence?: Partial<ArcadeGeoFenceConfig>;
  }) {
    if (Array.isArray(patch.hotelIpAllowlist)) {
      this.state.config.hotelIpAllowlist = patch.hotelIpAllowlist
        .map((s) => String(s).trim())
        .filter(Boolean);
    }
    if (Array.isArray(patch.mealWindows) && patch.mealWindows.length > 0) {
      this.state.config.mealWindows = patch.mealWindows
        .filter((w) => w && w.startTime && w.endTime)
        .map((w) => ({
          label: String(w.label || 'Meal Time').trim().slice(0, 60),
          startTime: String(w.startTime).trim(),
          endTime: String(w.endTime).trim(),
        }));
    }
    if (patch.geoFence && typeof patch.geoFence === 'object') {
      const prev = this.state.config.geoFence ?? { ...DEFAULT_ARCADE_GEOFENCE };
      const lat = Number(patch.geoFence.hotelLat);
      const lng = Number(patch.geoFence.hotelLng);
      const rad = Number(patch.geoFence.radiusMeters);
      this.state.config.geoFence = {
        enabled:
          typeof patch.geoFence.enabled === 'boolean'
            ? patch.geoFence.enabled
            : prev.enabled,
        hotelLat: Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : prev.hotelLat,
        hotelLng: Number.isFinite(lng) && lng >= -180 && lng <= 180 ? lng : prev.hotelLng,
        radiusMeters:
          Number.isFinite(rad) && rad >= 5 && rad <= 500
            ? Math.round(rad)
            : prev.radiusMeters,
        maxAgeMs: prev.maxAgeMs ?? 120_000,
      };
    }
    this.save();
    return { ...this.state.config };
  }

  public getConfig() {
    return {
      ...this.state.config,
      geoFence: this.state.config.geoFence ?? { ...DEFAULT_ARCADE_GEOFENCE },
    };
  }

  public recordGeoCheck(
    userId: string,
    sample: ArcadeGeoSampleInput,
    options: { allowAdminOverride?: boolean } = {}
  ): ArcadeGeoVerification {
    const result = evaluateArcadeGeoStatus(
      this.state.config.geoFence,
      sample,
      options
    );
    if (!this.state.geoStatuses) this.state.geoStatuses = {};
    this.state.geoStatuses[userId] = result;
    this.save();
    return result;
  }

  public getGeoStatus(userId: string): ArcadeGeoVerification | null {
    return this.state.geoStatuses?.[userId] ?? null;
  }

  public ensureMonthlyRollover(): boolean {
    const res = finalizeMonthlyChampion(this.state);
    if (res.finalized) {
      this.save();
    }
    return res.finalized;
  }

  public async ensurePackFresh(options: {
    apiKey?: string;
    force?: boolean;
  } = {}) {
    const res = await rotatePackEvery48h(this.state, options);
    if (res.rotated) {
      this.save();
    }
    return res;
  }

  public tick(): string[] {
    const changed = tickArcadeRooms(this.state);
    if (changed.length > 0) {
      this.save();
    }
    return changed;
  }

  public getOverviewForUser(userId: string) {
    this.ensureMonthlyRollover();
    const myActiveRoom = Object.values(this.state.rooms).find(
      (r) =>
        (r.status === 'lobby' || r.status === 'playing') &&
        r.players.some((p) => p.userId === userId)
    );
    return {
      lobbyRooms: listLobbyRooms(this.state),
      activeRoom: myActiveRoom ? projectRoomForViewer(myActiveRoom, userId) : null,
      leaderboard: buildLeaderboardSnapshot(this.state, userId),
      config: {
        mealWindows: this.state.config.mealWindows,
        hotelIpConfigured: this.state.config.hotelIpAllowlist.length > 0,
        geoFence: this.state.config.geoFence ?? { ...DEFAULT_ARCADE_GEOFENCE },
      },
      myGeoStatus: this.getGeoStatus(userId),
    };
  }

  public getRoomProjected(code: string, viewerUserId: string) {
    const room = this.state.rooms[String(code || '').trim().toUpperCase()];
    if (!room) return null;
    return projectRoomForViewer(room, viewerUserId);
  }

  public getRawRoom(code: string): ArcadeRoom | null {
    return this.state.rooms[String(code || '').trim().toUpperCase()] ?? null;
  }

  public getRoomMemberIds(code: string): string[] {
    const room = this.getRawRoom(code);
    return room ? room.players.map((p) => p.userId) : [];
  }

  public hasActivePlayingRooms(): boolean {
    return Object.values(this.state.rooms).some((r) => r.status === 'playing');
  }

  public getUserRoomStatus(userId: string): {
    arcadeState: 'available' | 'in_lobby' | 'in_game';
    currentRoomCode?: string;
    currentGame?: ArcadeGameType;
  } {
    const active = Object.values(this.state.rooms).find(
      (r) =>
        (r.status === 'playing' || r.status === 'lobby') &&
        r.players.some((p) => p.userId === userId)
    );
    if (!active) return { arcadeState: 'available' };
    return {
      arcadeState: active.status === 'playing' ? 'in_game' : 'in_lobby',
      currentRoomCode: active.code,
      currentGame: active.game,
    };
  }

  public createRoom(host: ArcadePlayerRef, game: ArcadeGameType) {
    const room = createArcadeRoom(this.state, host, game);
    this.save();
    return projectRoomForViewer(room, host.userId);
  }

  public joinRoom(code: string, player: ArcadePlayerRef) {
    const room = joinArcadeRoom(this.state, code, player);
    this.save();
    return projectRoomForViewer(room, player.userId);
  }

  public toggleOptIn(code: string, userId: string, optedIn?: boolean) {
    const room = toggleArcadeOptIn(this.state, code, userId, optedIn);
    this.save();
    return projectRoomForViewer(room, userId);
  }

  public leaveRoom(code: string, userId: string) {
    const room = leaveArcadeRoom(this.state, code, userId);
    this.save();
    return room ? projectRoomForViewer(room, userId) : null;
  }

  public startMatch(code: string, userId: string) {
    const room = startArcadeMatch(this.state, code, userId);
    this.save();
    return projectRoomForViewer(room, userId);
  }

  public unoAction(
    code: string,
    userId: string,
    action: {
      type: 'play' | 'draw' | 'pass' | 'call_uno';
      cardId?: string;
      chosenColor?: string;
    },
    ip?: string
  ) {
    const room = this.getRawRoom(code);
    if (!room) throw new Error('Room tidak ditemukan.');
    handleUnoAction(this.state, room, userId, action, ip);
    this.save();
    return projectRoomForViewer(room, userId);
  }

  public triviaAnswer(code: string, userId: string, optionIndex: number, ip?: string) {
    const room = this.getRawRoom(code);
    if (!room) throw new Error('Room tidak ditemukan.');
    handleTriviaAnswer(this.state, room, userId, optionIndex, ip);
    this.save();
    return projectRoomForViewer(room, userId);
  }

  public guessAttempt(code: string, userId: string, text: string, ip?: string) {
    const room = this.getRawRoom(code);
    if (!room) throw new Error('Room tidak ditemukan.');
    const res = handleGuessAttempt(this.state, room, userId, text, ip);
    this.save();
    return {
      room: projectRoomForViewer(res.room, userId),
      correct: res.correct,
      rateLimited: Boolean(res.rateLimited),
    };
  }

  public pingIp(code: string, userId: string, ip?: string) {
    const room = this.getRawRoom(code);
    if (!room) return null;
    markPlayerIpAndCheckDrift(this.state, room, userId, ip);
    this.save();
    return projectRoomForViewer(room, userId);
  }

  public getLeaderboard(viewerUserId: string) {
    return buildLeaderboardSnapshot(this.state, viewerUserId);
  }

  public getAssetSvg(packKey: string, itemId: string): string | null {
    return findArcadeGuessSvg(this.state, packKey, itemId);
  }
}

export const arcadeStore = new ArcadeStore();
export type {
  ArcadeAccessCheckResult,
  ArcadeDatabaseState,
  ArcadeGameType,
  ArcadeMealWindow,
  ArcadePlayerRef,
  ArcadeRoom,
};
