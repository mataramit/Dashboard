import {
  FleetStore,
  isForceLogoutExcludedPackage,
  type PersistedFleetState,
} from '../server/fleetStore';
import {
  FoStore,
  type CarLogDirection,
  type FoActorInfo,
  type FoDatabaseState,
  type OfferHandleStatus,
  type WorkOrderStatus,
} from '../server/foStore';
import {
  MealStore,
  type MealActorInfo,
  type MealDatabaseState,
  type MealFeedbackQuestionType,
} from '../server/mealStore';
import {
  ModStore,
  type ModActorInfo,
  type ModAnswerEntry,
  type ModDatabaseState,
} from '../server/modStore';
import {
  HkStore,
  type HkActorInfo,
  type HkDatabaseState,
} from '../server/hkStore';
import {
  FinanceStore,
  type FbActorInfo,
  type FinanceDatabaseState,
} from '../server/financeStore';
import {
  SalesStore,
  decodeBase64ToBytes,
  encodeBytesToBase64,
  reverseGeocodeCoordinates,
  type SalesDatabaseState,
} from '../server/salesStore';
import {
  BiometricChallengeStore,
  MAX_BIOMETRIC_CREDENTIALS_PER_USER,
  deriveWebAuthnRpInfo,
  toPublicBiometricCredential,
  verifyAndroidNativeAssertion,
  verifyAndroidNativeRegistration,
  verifyWebAuthnAssertion,
  verifyWebAuthnRegistration,
  type BiometricCredentialRecord,
  type PublicBiometricCredential,
} from '../server/biometricUtils';
import { verifyModCaptureWithGemini } from '../server/modVisionVerifier';
import {
  buildPersonalizedSuggestions,
  decodeAstonPhotoDataUrl,
  isValidAstonPhotoId,
  runAstonChat,
  type AstonActionType,
  type AstonChatMessageInput,
  type AstonReportCard,
} from '../server/astonAssistant';
import type {
  ModPhotoConditionMode,
  ModQuestionType,
  ModVerificationType,
} from '../src/data/modTemplate';
import { dispatchWorkOrderWhatsApp } from '../server/waNotifier';
import {
  hashPasswordPbkdf2,
  verifyPasswordPbkdf2,
} from '../server/passwordHash';
import {
  isSignageEventCurrentlyActive,
  normalizeSignageDate,
  normalizeSignageHHMM,
} from '../src/utils/signageScheduleUtils';
import type {
  ActivePlaylistSlide,
  PublicScreenPayload,
  SignageEvent,
  SignageMediaItem,
  SignageScreen,
  SignageStatePayload,
  SignageTransitionType,
} from '../src/types';
import type {
  ApiDataSource,
  ContentSchedule,
  InstalledApp,
  NetworkTelemetry,
} from '../src/types/fleet';
import {
  buildSessionClearCookieHeader,
  buildSessionSetCookieHeader,
  hashPasscodeWeb,
  isHttpsRequest,
  parseCookieHeader,
  passesCsrfCheck,
  randomHex,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  signSessionToken,
  verifySessionToken,
} from './auth';
import {
  callGoogleAppsScript,
  sanitizeStoredSheetsSync,
  toPublicSheetsSync,
  validateGoogleAppsScriptUrl,
  type SheetsSyncPublicConfig,
  type SheetsSyncStoredConfig,
} from '../server/appsScriptSync';
import {
  buildUserNotifications,
  type UserNotificationReadState,
} from '../server/notificationsBuilder';
import {
  doesDepartmentMatch,
  generateVapidKeyPair,
  getPushActorKey,
  isValidStoredVapidKeys,
  selectMatchingPushSubscriptions,
  sendWebPushBroadcast,
  validatePushSubscriptionInput,
  type PushSubscriptionRecord,
  type VapidKeyPairStored,
  type WebPushMessagePayload,
  type WebPushSendResult,
} from '../server/webPush';
import type {
  Env,
  MenuPermissionKey,
  ResolvedSessionUser,
  SessionTokenPayload,
  UserAuthType,
} from './types';

export const OWNER_ADMIN_EMAIL = 'mataramit@astonhotelsinternational.com';
const DEFAULT_OWNER_USERNAME = 'admin';
const DEFAULT_DASHBOARD_SHEETS_URL =
  'https://script.google.com/macros/s/AKfycbw6DrITPYbQW3rGknzUlhC1h7yAkfyydah3TFoI5aH9GO6bjQ6CC-zt4ps8ix0NwCPvrA/exec';

const ALL_MENU_PERMISSIONS: MenuPermissionKey[] = [
  'signage',
  'dashboard-tv',
  'fo',
  'fo-fuel',
  'fo-car-log',
  'fo-car-checklist',
  'fo-offer-handle',
  'fo-settings',
  'workorder',
  'meal',
  'meal-canteen',
  'meal-hr',
  'mod',
  'mod-settings',
  'hk-pa',
  'hk-leader',
  'hk-room',
  'hk-room-leader',
  'hk-settings',
  'sales-call',
  'sales-admin',
  'finance-fb-in',
  'finance-fb-out',
  'finance-fb-adjust',
  'finance-fb-settings',
  'it-speedtest',
  'it-wifi',
  'remote',
  'users',
];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-z0-9._-]{3,40}$/;

type AccessRequestStatus = 'pending' | 'approved' | 'rejected';

interface UserAccessRecord {
  id: string;
  authType?: UserAuthType | string;
  email: string;
  contactEmail?: string;
  username?: string;
  passwordHash?: string;
  passwordSalt?: string;
  displayName: string;
  department?: string;
  whatsappNumber?: string;
  isDepartmentAdmin?: boolean;
  avatarUrl?: string;
  profileUpdatedAt?: string;
  isActive: boolean;
  isOwner: boolean;
  permissions: MenuPermissionKey[];
  biometricCredentials?: BiometricCredentialRecord[];
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

type PublicUserAccessRecord = Omit<
  UserAccessRecord,
  'passwordHash' | 'passwordSalt' | 'biometricCredentials'
> & {
  hasPassword: boolean;
  biometricCount?: number;
};

interface AccessRequestRecord {
  id: string;
  status: AccessRequestStatus;
  authType: UserAuthType | string;
  email?: string;
  contactEmail?: string;
  username?: string;
  passwordHash?: string;
  passwordSalt?: string;
  displayName: string;
  department: string;
  whatsappNumber: string;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectReason?: string;
}

type PublicAccessRequestRecord = Omit<
  AccessRequestRecord,
  'passwordHash' | 'passwordSalt'
>;

interface UsersDatabase {
  users: UserAccessRecord[];
  accessRequests: AccessRequestRecord[];
  sheetsSync?: SheetsSyncStoredConfig;
  notificationReads?: Record<string, UserNotificationReadState>;
  vapidKeys?: VapidKeyPairStored;
  pushSubscriptions?: PushSubscriptionRecord[];
}

interface SignageDatabase {
  screens: SignageScreen[];
  events: SignageEvent[];
}

interface PersistedHostRecord {
  deskId: string;
  deviceName: string;
  osName: string;
  passcodeSalt: string;
  passcodeHashHex: string;
  autoAccept: boolean;
  listedInDirectory: boolean;
  updatedAt: number;
}

interface AdminRemoteConfig {
  passcodeSalt: string;
  passcodeHashHex: string;
  updatedAt: number;
}

interface ActiveRemoteSession {
  sessionId: string;
  hostDeskId: string;
  viewerDeskId: string;
  status: 'pending' | 'active';
  createdAt: number;
}

interface WsAttachment {
  deskId: string | null;
  remoteAuthorized: boolean;
  deviceName: string;
  osName: string;
  passcodeSalt: string;
  passcodeHashHex: string;
  autoAccept: boolean;
  isHosting: boolean;
  useFixedProfile: boolean;
  listedInDirectory: boolean;
  failedAttempts: number;
  lockedUntil: number;
  lastSeen: number;
}

const VALID_TRANSITIONS = new Set<SignageTransitionType>([
  'fade',
  'slide-left',
  'slide-up',
  'zoom',
  'none',
]);

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().slice(0, 40);
}

function isValidEmailFormat(email: string): boolean {
  return email.length <= 200 && EMAIL_REGEX.test(email);
}

function isValidUsernameFormat(username: string): boolean {
  return USERNAME_REGEX.test(username);
}

function sanitizeDepartment(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim().slice(0, 80);
  return clean || undefined;
}

function normalizeWhatsAppNumber(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let digits = raw.replace(/\D/g, '').slice(0, 20);
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  return digits.slice(0, 18);
}

function isValidWhatsAppNumber(normalized: string): boolean {
  return /^[1-9][0-9]{7,16}$/.test(normalized);
}

function sanitizeAvatarUrlInput(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') {
    throw new Error('Format foto profil tidak valid.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    if (trimmed.length > 160_000) {
      throw new Error('Ukuran foto profil terlalu besar. Pilih foto yang lebih kecil.');
    }
    return trimmed;
  }
  if (
    (trimmed.startsWith('https://') || trimmed.startsWith('/uploads/')) &&
    trimmed.length <= 600
  ) {
    return trimmed;
  }
  throw new Error('Format foto profil harus berupa gambar JPG, PNG, WEBP, atau GIF.');
}

function getCanonicalUserIdentityKey(user: {
  authType?: UserAuthType | string;
  email?: string;
  username?: string;
  id?: string;
}): string {
  if (user.username) {
    return `staff:${normalizeUsername(user.username)}`;
  }
  if (user.email) {
    return `email:${normalizeEmail(user.email)}`;
  }
  return `id:${String(user.id || '').toLowerCase()}`;
}

function toPublicUserRecord(user: UserAccessRecord): PublicUserAccessRecord {
  const { passwordHash, passwordSalt, biometricCredentials, ...pub } = user;
  return {
    ...pub,
    authType: 'staff',
    hasPassword: Boolean(passwordHash && passwordSalt),
    biometricCount: Array.isArray(biometricCredentials)
      ? biometricCredentials.length
      : 0,
  };
}

function toPublicAccessRequest(
  reqItem: AccessRequestRecord
): PublicAccessRequestRecord {
  const { passwordHash: _h, passwordSalt: _s, ...pub } = reqItem;
  return {
    ...pub,
    authType: 'staff',
  };
}

function deriveUniqueUsername(
  seedSource: string,
  usedUsernames: Set<string>,
  fallbackPrefix = 'user'
): string {
  let base = seedSource
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
  if (base.length < 3) {
    base = `${fallbackPrefix}${base}`.replace(/[^a-z0-9._-]/g, '');
  }
  if (base.length < 3) {
    base = `${fallbackPrefix}01`;
  }
  base = base.slice(0, 34);
  let candidate = base;
  let counter = 2;
  while (usedUsernames.has(candidate) || !isValidUsernameFormat(candidate)) {
    const suffix = String(counter++);
    candidate = `${base.slice(0, 40 - suffix.length)}${suffix}`;
  }
  usedUsernames.add(candidate);
  return candidate;
}

function isOwnerRecord(user: Partial<UserAccessRecord>): boolean {
  return Boolean(
    user.id === 'usr-owner-aston-it' ||
      Boolean(user.isOwner) ||
      normalizeEmail(user.email || '') === OWNER_ADMIN_EMAIL
  );
}

function defaultDashboardSheetsConfig(): SheetsSyncStoredConfig {
  return {
    enabled: true,
    scriptUrl: DEFAULT_DASHBOARD_SHEETS_URL,
    scriptSecret: '',
  };
}

function sanitizePermissions(raw: unknown): MenuPermissionKey[] {
  if (!Array.isArray(raw)) return [];
  const validSet = new Set<MenuPermissionKey>();
  for (const item of raw) {
    if (
      typeof item === 'string' &&
      (ALL_MENU_PERMISSIONS as string[]).includes(item)
    ) {
      validSet.add(item as MenuPermissionKey);
    }
  }
  return ALL_MENU_PERMISSIONS.filter((p) => validSet.has(p));
}

function createUsersSeed(): UsersDatabase {
  const now = new Date().toISOString();
  return {
    users: [
      {
        id: 'usr-owner-aston-it',
        authType: 'staff',
        username: DEFAULT_OWNER_USERNAME,
        email: `${DEFAULT_OWNER_USERNAME}@staff.astonmataram.local`,
        contactEmail: OWNER_ADMIN_EMAIL,
        displayName: 'Aston Inn Mataram IT',
        department: 'IT',
        isActive: true,
        isOwner: true,
        permissions: [...ALL_MENU_PERMISSIONS],
        createdAt: now,
        updatedAt: now,
      },
    ],
    accessRequests: [],
    sheetsSync: defaultDashboardSheetsConfig(),
  };
}

function createSignageSeed(): SignageDatabase {
  const now = new Date().toISOString();
  return {
    screens: [
      {
        id: 'scr-lobi-1',
        slug: 'lobi-utama-tv-1',
        propertyName: 'Aston Inn Mataram',
        location: 'Lobi Utama',
        screenName: 'TV Lobi Utama 1',
        isEnabled: true,
        orientation: 'landscape',
        fitMode: 'cover',
        muteVideo: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'scr-lobi-2',
        slug: 'lobi-utama-tv-2',
        propertyName: 'Aston Inn Mataram',
        location: 'Lobi Utama',
        screenName: 'TV Lobi Utama 2',
        isEnabled: true,
        orientation: 'landscape',
        fitMode: 'cover',
        muteVideo: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    events: [],
  };
}

function sanitizeTransition(val?: string): SignageTransitionType {
  if (val && VALID_TRANSITIONS.has(val as SignageTransitionType)) {
    return val as SignageTransitionType;
  }
  return 'fade';
}

function isEventCurrentlyActive(event: SignageEvent, nowMs: number): boolean {
  return isSignageEventCurrentlyActive(event, nowMs);
}

function normalizeDeskId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\D/g, '').slice(0, 9);
}

function randomIntBetween(min: number, max: number): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return min + (arr[0] % (max - min + 1));
}


function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

function parseValidIpv4Target(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?$/);
  if (!match) return null;
  for (let i = 1; i <= 4; i++) {
    const octet = Number(match[i]);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
  }
  const port = match[5] ? Number(match[5]) : 5555;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}.${Number(match[4])}:${port}`;
}

export class AstonHubDO implements DurableObject {
  private ctx: DurableObjectState;
  private env: Env;
  private initialized = false;
  private initPhase = 'constructor';
  private textEncoder = new TextEncoder();

  private fallbackSessionSecret = '';
  private usersDb: UsersDatabase = createUsersSeed();
  private readonly biometricChallengeStore = new BiometricChallengeStore();
  private signageDb: SignageDatabase = createSignageSeed();
  private fleetStore!: FleetStore;
  private foStore!: FoStore;
  private mealStore!: MealStore;
  private modStore!: ModStore;
  private hkStore!: HkStore;
  private financeStore!: FinanceStore;
  private salesStore!: SalesStore;
  private persistedHosts = new Map<string, PersistedHostRecord>();
  private adminRemoteConfig: AdminRemoteConfig | null = null;
  private remoteSessions = new Map<string, ActiveRemoteSession>();

  private fleetSseClients = new Set<WritableStreamDefaultWriter<Uint8Array>>();
  private signageSseClients = new Map<
    string,
    Set<WritableStreamDefaultWriter<Uint8Array>>
  >();
  private dispatchedTvAlertIds = new Set<string>();
  private lastFallbackSheetsPullAt = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }

  private async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    await this.ctx.blockConcurrencyWhile(async () => {
      if (this.initialized) return;

      this.initPhase = 'fallbackSessionSecret';
      let secret = await this.ctx.storage.get<string>('fallbackSessionSecret');
      if (!secret) {
        secret = randomHex(32);
        await this.ctx.storage.put('fallbackSessionSecret', secret);
      }
      this.fallbackSessionSecret = secret;

      this.initPhase = 'usersDb';
      const storedUsers = await this.ctx.storage.get<Partial<UsersDatabase>>('usersDb');
      if (storedUsers && Array.isArray(storedUsers.users)) {
        this.usersDb = this.ensureOwnerInvariant({
          users: storedUsers.users,
          accessRequests: Array.isArray(storedUsers.accessRequests)
            ? storedUsers.accessRequests
            : [],
          sheetsSync: (() => {
            const cleaned = sanitizeStoredSheetsSync(storedUsers.sheetsSync);
            return cleaned.scriptUrl
              ? cleaned
              : { ...cleaned, ...defaultDashboardSheetsConfig() };
          })(),
          notificationReads:
            storedUsers.notificationReads &&
            typeof storedUsers.notificationReads === 'object'
              ? storedUsers.notificationReads
              : {},
          vapidKeys: isValidStoredVapidKeys(storedUsers.vapidKeys)
            ? storedUsers.vapidKeys
            : undefined,
          pushSubscriptions: Array.isArray(storedUsers.pushSubscriptions)
            ? storedUsers.pushSubscriptions.filter(
                (s): s is PushSubscriptionRecord =>
                  Boolean(
                    s &&
                      typeof s.actorKey === 'string' &&
                      typeof s.endpoint === 'string' &&
                      s.keys &&
                      typeof s.keys.p256dh === 'string' &&
                      typeof s.keys.auth === 'string'
                  )
              )
            : [],
        });
      } else {
        this.usersDb = createUsersSeed();
        await this.ctx.storage.put('usersDb', this.usersDb);
      }

      this.initPhase = 'signageDb';
      const storedSignage =
        await this.ctx.storage.get<SignageDatabase>('signageDb');
      if (storedSignage && Array.isArray(storedSignage.screens)) {
        this.signageDb = {
          screens: storedSignage.screens,
          events: Array.isArray(storedSignage.events) ? storedSignage.events : [],
        };
      } else {
        this.signageDb = createSignageSeed();
        await this.ctx.storage.put('signageDb', this.signageDb);
      }

      const storedHosts =
        await this.ctx.storage.get<PersistedHostRecord[]>('persistedHosts');
      if (Array.isArray(storedHosts)) {
        for (const rec of storedHosts) {
          if (rec && typeof rec.deskId === 'string' && rec.deskId.length === 9) {
            this.persistedHosts.set(rec.deskId, rec);
          }
        }
      }

      const storedAdminRemote =
        await this.ctx.storage.get<AdminRemoteConfig>('adminRemoteConfig');
      if (
        storedAdminRemote &&
        typeof storedAdminRemote.passcodeSalt === 'string' &&
        typeof storedAdminRemote.passcodeHashHex === 'string' &&
        storedAdminRemote.passcodeHashHex.length > 0
      ) {
        this.adminRemoteConfig = storedAdminRemote;
      }

      const storedSessions =
        await this.ctx.storage.get<ActiveRemoteSession[]>('remoteSessions');
      if (Array.isArray(storedSessions)) {
        const cutoff = Date.now() - 12 * 60 * 60 * 1000;
        for (const s of storedSessions) {
          if (s && s.createdAt > cutoff) {
            this.remoteSessions.set(s.sessionId, s);
          }
        }
      }

      this.initPhase = 'fleetStore';
      const storedFleet =
        await this.ctx.storage.get<PersistedFleetState>('fleetState');
      this.fleetStore = new FleetStore({
        skipDisk: true,
        initialState: storedFleet ?? null,
        onSave: (state) => {
          void this.ctx.storage.put('fleetState', state);
        },
      });
      for (const existingAlert of this.fleetStore.getSnapshot().alerts) {
        this.dispatchedTvAlertIds.add(existingAlert.id);
      }
      this.fleetStore.subscribe((event, payload) => {
        this.broadcastFleetSse(event, payload);
        if (event === 'snapshot' && payload && typeof payload === 'object') {
          const snap = payload as {
            alerts?: Array<{
              id: string;
              deviceId: string;
              deviceName: string;
              severity: string;
              message: string;
              acknowledged: boolean;
            }>;
          };
          const fresh = (snap.alerts ?? [])
            .slice(0, 5)
            .filter(
              (a) =>
                !a.acknowledged &&
                a.severity === 'critical' &&
                !this.dispatchedTvAlertIds.has(a.id)
            );
          for (const alt of fresh) {
            this.dispatchedTvAlertIds.add(alt.id);
            if (this.dispatchedTvAlertIds.size > 500) {
              const oldest = this.dispatchedTvAlertIds.values().next().value;
              if (oldest) this.dispatchedTvAlertIds.delete(oldest);
            }
            this.ctx.waitUntil(
              this.dispatchPushToUsers(
                (u) => u.isOwner || u.permissions.includes('dashboard-tv'),
                {
                  id: `tv-alert:${alt.id}`,
                  category: 'tv_alert',
                  severity: 'urgent',
                  title: `Peringatan TV: ${alt.deviceName}`,
                  body: alt.message,
                  tag: `tv-alert-${alt.deviceId}`,
                  targetTab: 'it',
                  targetSubTab: 'dashboard-tv',
                  requireInteraction: true,
                }
              )
            );
          }
        }
      });

      this.initPhase = 'foStore';
      const storedFo =
        await this.ctx.storage.get<FoDatabaseState>('foState');
      this.foStore = new FoStore({
        skipDisk: true,
        initialState: storedFo ?? undefined,
        onChange: (state) => {
          void this.ctx.storage.put('foState', state);
        },
      });

      this.initPhase = 'mealStore';
      const storedMeal =
        await this.ctx.storage.get<MealDatabaseState>('mealState');
      this.mealStore = new MealStore({
        skipDisk: true,
        initialState: storedMeal ?? undefined,
        onChange: (state) => {
          void this.ctx.storage.put('mealState', state);
        },
      });

      this.initPhase = 'modStore';
      const storedMod =
        await this.ctx.storage.get<ModDatabaseState>('modState');
      this.modStore = new ModStore({
        skipDisk: true,
        initialState: storedMod ?? undefined,
        onChange: (state) => {
          void this.ctx.storage.put('modState', state);
        },
      });

      this.initPhase = 'hkStore';
      const storedHk =
        await this.ctx.storage.get<HkDatabaseState>('hkState');
      this.hkStore = new HkStore({
        skipDisk: true,
        initialState: storedHk ?? undefined,
        onChange: (state) => {
          void this.ctx.storage.put('hkState', state);
        },
      });

      this.initPhase = 'financeStore';
      const storedFinance =
        await this.ctx.storage.get<FinanceDatabaseState>('financeState');
      this.financeStore = new FinanceStore({
        skipDisk: true,
        initialState: storedFinance ?? undefined,
        onChange: (state) => {
          void this.ctx.storage.put('financeState', state);
        },
      });

      this.initPhase = 'salesStore';
      const storedSales =
        await this.ctx.storage.get<SalesDatabaseState>('salesState');
      this.salesStore = new SalesStore({
        skipDisk: true,
        initialState: storedSales ?? undefined,
        onChange: (state) => {
          void this.ctx.storage.put('salesState', state);
        },
      });

      this.initPhase = 'autoPullSheets';
      if (!this.hasAnyUserPassword()) {
        await this.tryAutoPullDashboardFromSheetsOnBoot();
      }
      this.initPhase = 'applyDefaultAdmin';
      await this.applyEnvDefaultAdminPasswordIfNeeded();

      this.initPhase = 'ready';
      this.initialized = true;
    });
  }

  private getSessionSecret(): string {
    return (this.env.SESSION_SECRET || '').trim() || this.fallbackSessionSecret;
  }

  // ============================================================================
  // Users & Password Authentication Helpers
  // ============================================================================
  private saveUsersDb(): void {
    void this.ctx.storage.put('usersDb', this.usersDb);
  }

  private deduplicateUsersList(users: UserAccessRecord[]): {
    deduped: UserAccessRecord[];
    changed: boolean;
  } {
    const map = new Map<string, UserAccessRecord>();
    let changed = false;

    for (const raw of users) {
      if (!raw || typeof raw !== 'object') {
        changed = true;
        continue;
      }
      const normalized: UserAccessRecord = {
        ...raw,
        authType: 'staff',
        email: raw.email ? normalizeEmail(raw.email) : '',
        username: raw.username ? normalizeUsername(raw.username) : undefined,
        contactEmail: raw.contactEmail
          ? normalizeEmail(raw.contactEmail)
          : undefined,
        permissions: sanitizePermissions(raw.permissions),
      };
      if (raw.authType !== 'staff') {
        changed = true;
      }
      const key = getCanonicalUserIdentityKey(normalized);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, normalized);
        continue;
      }

      changed = true;
      const preferIncoming =
        isOwnerRecord(normalized) ||
        (normalized.updatedAt || '') > (existing.updatedAt || '');
      const primary = preferIncoming ? normalized : existing;
      const secondary = preferIncoming ? existing : normalized;

      map.set(key, {
        ...secondary,
        ...primary,
        authType: 'staff',
        id:
          isOwnerRecord(existing) || isOwnerRecord(primary)
            ? 'usr-owner-aston-it'
            : primary.id || secondary.id,
        department: primary.department || secondary.department,
        whatsappNumber: primary.whatsappNumber || secondary.whatsappNumber,
        contactEmail: primary.contactEmail || secondary.contactEmail,
        isDepartmentAdmin:
          primary.isDepartmentAdmin !== undefined
            ? primary.isDepartmentAdmin
            : secondary.isDepartmentAdmin,
        avatarUrl: primary.avatarUrl || secondary.avatarUrl,
        passwordHash: primary.passwordHash || secondary.passwordHash,
        passwordSalt: primary.passwordSalt || secondary.passwordSalt,
        lastLoginAt:
          (primary.lastLoginAt || '') >= (secondary.lastLoginAt || '')
            ? primary.lastLoginAt || secondary.lastLoginAt
            : secondary.lastLoginAt,
        permissions:
          primary.permissions.length > 0
            ? primary.permissions
            : secondary.permissions,
      });
    }

    const deduped = Array.from(map.values());
    if (deduped.length !== users.length) {
      changed = true;
    }
    return { deduped, changed };
  }

  private ensureOwnerInvariant(db: UsersDatabase): UsersDatabase {
    const now = new Date().toISOString();
    const { deduped, changed: dedupChanged } = this.deduplicateUsersList(db.users);
    db.users = deduped;
    let changed = dedupChanged;

    if (!Array.isArray(db.accessRequests)) {
      db.accessRequests = [];
      changed = true;
    }
    if (db.sheetsSync === undefined) {
      db.sheetsSync = defaultDashboardSheetsConfig();
      changed = true;
    }

    let ownerIdx = db.users.findIndex((u) => u.id === 'usr-owner-aston-it');
    if (ownerIdx === -1) {
      ownerIdx = db.users.findIndex((u) => isOwnerRecord(u));
    }
    if (ownerIdx === -1) {
      db.users.unshift({
        id: 'usr-owner-aston-it',
        authType: 'staff',
        username: DEFAULT_OWNER_USERNAME,
        email: `${DEFAULT_OWNER_USERNAME}@staff.astonmataram.local`,
        contactEmail: OWNER_ADMIN_EMAIL,
        displayName: 'Aston Inn Mataram IT',
        department: 'IT',
        isActive: true,
        isOwner: true,
        permissions: [...ALL_MENU_PERMISSIONS],
        createdAt: now,
        updatedAt: now,
      });
      ownerIdx = 0;
      changed = true;
    }

    const usedUsernames = new Set<string>();
    const owner = db.users[ownerIdx];
    const ownerPerms = new Set<MenuPermissionKey>(owner.permissions);
    for (const p of ALL_MENU_PERMISSIONS) {
      if (!ownerPerms.has(p)) {
        ownerPerms.add(p);
        changed = true;
      }
    }
    const cleanOwnerUsername =
      owner.username && isValidUsernameFormat(normalizeUsername(owner.username))
        ? normalizeUsername(owner.username)
        : DEFAULT_OWNER_USERNAME;
    usedUsernames.add(cleanOwnerUsername);

    const ownerContactEmail =
      owner.contactEmail ||
      (owner.email && !owner.email.endsWith('@staff.astonmataram.local')
        ? normalizeEmail(owner.email)
        : OWNER_ADMIN_EMAIL);

    if (
      owner.id !== 'usr-owner-aston-it' ||
      !owner.isOwner ||
      !owner.isActive ||
      owner.authType !== 'staff' ||
      owner.username !== cleanOwnerUsername ||
      owner.contactEmail !== ownerContactEmail
    ) {
      changed = true;
    }

    db.users[ownerIdx] = {
      ...owner,
      id: 'usr-owner-aston-it',
      authType: 'staff',
      username: cleanOwnerUsername,
      email: `${cleanOwnerUsername}@staff.astonmataram.local`,
      ...(ownerContactEmail ? { contactEmail: ownerContactEmail } : {}),
      department: owner.department || 'IT',
      isOwner: true,
      isActive: true,
      permissions: ALL_MENU_PERMISSIONS.filter((p) => ownerPerms.has(p)),
    };

    for (let i = 0; i < db.users.length; i++) {
      if (i === ownerIdx) continue;
      const u = db.users[i];
      const currentU =
        u.username && isValidUsernameFormat(normalizeUsername(u.username))
          ? normalizeUsername(u.username)
          : '';
      const nextUsername =
        currentU && !usedUsernames.has(currentU)
          ? (() => {
              usedUsernames.add(currentU);
              return currentU;
            })()
          : deriveUniqueUsername(
              u.username || u.email?.split('@')[0] || u.displayName || u.id,
              usedUsernames
            );
      const nextContactEmail =
        u.contactEmail ||
        (u.email &&
        isValidEmailFormat(normalizeEmail(u.email)) &&
        !normalizeEmail(u.email).endsWith('@staff.astonmataram.local')
          ? normalizeEmail(u.email)
          : undefined);
      const nextEmail = `${nextUsername}@staff.astonmataram.local`;
      if (
        u.authType !== 'staff' ||
        u.username !== nextUsername ||
        u.isOwner !== false ||
        u.contactEmail !== nextContactEmail ||
        u.email !== nextEmail
      ) {
        changed = true;
        db.users[i] = {
          ...u,
          authType: 'staff',
          username: nextUsername,
          email: nextEmail,
          ...(nextContactEmail ? { contactEmail: nextContactEmail } : {}),
          isOwner: false,
        };
      }
    }

    if (changed) {
      void this.ctx.storage.put('usersDb', db);
    }
    return db;
  }

  private hasAnyUserPassword(): boolean {
    return this.usersDb.users.some((u) =>
      Boolean(u.passwordHash && u.passwordSalt)
    );
  }

  private needsOwnerPasswordSetup(): boolean {
    const owner =
      this.usersDb.users.find((u) => u.id === 'usr-owner-aston-it') ||
      this.usersDb.users.find((u) => isOwnerRecord(u));
    return Boolean(!owner || !owner.passwordHash || !owner.passwordSalt);
  }

  private async applyEnvDefaultAdminPasswordIfNeeded(): Promise<void> {
    const cleanPassword = (this.env.ADMIN_DEFAULT_PASSWORD || '').trim();
    if (cleanPassword.length < 4) return;
    let idx = this.usersDb.users.findIndex((u) => u.id === 'usr-owner-aston-it');
    if (idx === -1) {
      idx = this.usersDb.users.findIndex((u) => isOwnerRecord(u));
    }
    if (idx === -1) return;
    const owner = this.usersDb.users[idx];
    if (owner.passwordHash && owner.passwordSalt) return;

    let nextUsername = owner.username || DEFAULT_OWNER_USERNAME;
    const envUsername = (this.env.ADMIN_DEFAULT_USERNAME || '').trim();
    if (envUsername && isValidUsernameFormat(normalizeUsername(envUsername))) {
      const candidate = normalizeUsername(envUsername);
      const conflict = this.usersDb.users.some(
        (u, i) => i !== idx && normalizeUsername(u.username || '') === candidate
      );
      if (!conflict) {
        nextUsername = candidate;
      }
    }
    const hashed = await hashPasswordPbkdf2(cleanPassword);
    this.usersDb.users[idx] = {
      ...owner,
      username: nextUsername,
      email: `${nextUsername}@staff.astonmataram.local`,
      passwordHash: hashed.hashHex,
      passwordSalt: hashed.saltHex,
      updatedAt: new Date().toISOString(),
    };
    await this.ctx.storage.put('usersDb', this.usersDb);
  }

  private listAccessRequestsSorted(): PublicAccessRequestRecord[] {
    return [...this.usersDb.accessRequests]
      .sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      })
      .map(toPublicAccessRequest);
  }

  private getPendingAccessRequestsCount(): number {
    return this.usersDb.accessRequests.filter((r) => r.status === 'pending')
      .length;
  }

  private findUserById(id: string): UserAccessRecord | null {
    const targetId = String(id || '').trim();
    if (!targetId) return null;
    return this.usersDb.users.find((u) => u.id === targetId) ?? null;
  }

  private findUserByUsername(username: string): UserAccessRecord | null {
    const target = normalizeUsername(username);
    if (!target) return null;
    return (
      this.usersDb.users.find(
        (u) => normalizeUsername(u.username || '') === target
      ) ?? null
    );
  }

  private findUserByIdentity(identity: {
    authType?: UserAuthType | string;
    email?: string;
    username?: string;
    id?: string;
  }): UserAccessRecord | null {
    if (identity.username) {
      const byUsername = this.findUserByUsername(identity.username);
      if (byUsername) return byUsername;
    }
    if (identity.id) {
      const byId = this.findUserById(identity.id);
      if (byId) return byId;
    }
    if (identity.email) {
      const targetEmail = normalizeEmail(identity.email);
      return (
        this.usersDb.users.find(
          (u) =>
            normalizeEmail(u.email) === targetEmail ||
            normalizeEmail(u.contactEmail || '') === targetEmail
        ) ?? null
      );
    }
    return null;
  }

  private listUserBiometrics(identity: {
    authType?: UserAuthType | string;
    email?: string;
    username?: string;
  }): PublicBiometricCredential[] {
    const user = this.findUserByIdentity(identity);
    if (!user || !Array.isArray(user.biometricCredentials)) return [];
    return user.biometricCredentials.map(toPublicBiometricCredential);
  }

  private addUserBiometric(
    identity: { authType?: UserAuthType | string; email?: string; username?: string },
    credential: BiometricCredentialRecord
  ): PublicBiometricCredential[] {
    const user = this.findUserByIdentity(identity);
    if (!user) {
      throw new Error('Akun pengguna tidak ditemukan.');
    }
    const idx = this.usersDb.users.findIndex((u) => u.id === user.id);
    if (idx === -1) {
      throw new Error('Akun pengguna tidak ditemukan.');
    }
    const existing = Array.isArray(this.usersDb.users[idx].biometricCredentials)
      ? this.usersDb.users[idx].biometricCredentials!.filter(
          (c) => c.id !== credential.id
        )
      : [];
    for (let i = 0; i < this.usersDb.users.length; i += 1) {
      if (i === idx || !Array.isArray(this.usersDb.users[i].biometricCredentials)) {
        continue;
      }
      const filtered = this.usersDb.users[i].biometricCredentials!.filter(
        (c) => c.id !== credential.id
      );
      if (filtered.length !== this.usersDb.users[i].biometricCredentials!.length) {
        this.usersDb.users[i] = {
          ...this.usersDb.users[i],
          biometricCredentials: filtered,
        };
      }
    }
    const nextList = [credential, ...existing].slice(
      0,
      MAX_BIOMETRIC_CREDENTIALS_PER_USER
    );
    this.usersDb.users[idx] = {
      ...this.usersDb.users[idx],
      biometricCredentials: nextList,
      updatedAt: new Date().toISOString(),
    };
    this.saveUsersDb();
    return nextList.map(toPublicBiometricCredential);
  }

  private removeUserBiometric(
    identity: { authType?: UserAuthType | string; email?: string; username?: string },
    credentialId: string
  ): PublicBiometricCredential[] {
    const cleanId = (credentialId || '').trim();
    if (!cleanId) {
      throw new Error('ID kredensial biometrik wajib diisi.');
    }
    const user = this.findUserByIdentity(identity);
    if (!user) {
      throw new Error('Akun pengguna tidak ditemukan.');
    }
    const idx = this.usersDb.users.findIndex((u) => u.id === user.id);
    if (idx === -1) {
      throw new Error('Akun pengguna tidak ditemukan.');
    }
    const current = Array.isArray(this.usersDb.users[idx].biometricCredentials)
      ? this.usersDb.users[idx].biometricCredentials!
      : [];
    const nextList = current.filter((c) => c.id !== cleanId);
    if (nextList.length !== current.length) {
      this.usersDb.users[idx] = {
        ...this.usersDb.users[idx],
        biometricCredentials: nextList,
        updatedAt: new Date().toISOString(),
      };
      this.saveUsersDb();
    }
    return nextList.map(toPublicBiometricCredential);
  }

  private findUserByBiometricCredentialId(credentialId: string): {
    user: UserAccessRecord;
    credential: BiometricCredentialRecord;
  } | null {
    const cleanId = (credentialId || '').trim();
    if (!cleanId) return null;
    for (const user of this.usersDb.users) {
      if (!Array.isArray(user.biometricCredentials)) continue;
      const found = user.biometricCredentials.find((c) => c.id === cleanId);
      if (found) {
        return { user, credential: found };
      }
    }
    return null;
  }

  private recordBiometricLoginSuccess(
    userId: string,
    credentialId: string,
    nextSignCount?: number
  ): void {
    const idx = this.usersDb.users.findIndex((u) => u.id === userId);
    if (idx === -1) return;
    const now = new Date().toISOString();
    const user = this.usersDb.users[idx];
    const nextCreds = Array.isArray(user.biometricCredentials)
      ? user.biometricCredentials.map((c) =>
          c.id === credentialId
            ? {
                ...c,
                lastUsedAt: now,
                ...(typeof nextSignCount === 'number'
                  ? { signCount: Math.max(c.signCount, nextSignCount) }
                  : {}),
              }
            : c
        )
      : [];
    this.usersDb.users[idx] = {
      ...user,
      biometricCredentials: nextCreds,
      lastLoginAt: now,
      updatedAt: now,
    };
    this.saveUsersDb();
  }

  private findDepartmentAdmins(department: string): PublicUserAccessRecord[] {
    const cleanTarget = (department || '').trim().toLowerCase();
    if (!cleanTarget) return [];
    return this.usersDb.users
      .filter((u) => {
        if (!u.isActive || !u.isDepartmentAdmin) return false;
        if ((u.department || '').trim().toLowerCase() !== cleanTarget) return false;
        const wa = normalizeWhatsAppNumber(u.whatsappNumber || '');
        return isValidWhatsAppNumber(wa);
      })
      .map(toPublicUserRecord);
  }

  private async upsertStaffUser(input: {
    username: string;
    password?: string;
    contactEmail?: string;
    displayName: string;
    department?: string;
    whatsappNumber?: string;
    isDepartmentAdmin?: boolean;
    permissions: MenuPermissionKey[];
    isActive: boolean;
  }): Promise<PublicUserAccessRecord> {
    const username = normalizeUsername(input.username);
    if (!isValidUsernameFormat(username)) {
      throw new Error(
        'Username karyawan harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).'
      );
    }

    let cleanContactEmail: string | undefined;
    if (input.contactEmail !== undefined) {
      const trimmedEmail = normalizeEmail(input.contactEmail);
      if (trimmedEmail) {
        if (!isValidEmailFormat(trimmedEmail)) {
          throw new Error('Format alamat email karyawan tidak valid.');
        }
        cleanContactEmail = trimmedEmail;
      }
    }

    const now = new Date().toISOString();
    const cleanPerms = sanitizePermissions(input.permissions);
    const cleanDept = sanitizeDepartment(input.department);
    const cleanWa =
      input.whatsappNumber !== undefined
        ? normalizeWhatsAppNumber(input.whatsappNumber)
        : undefined;
    if (cleanWa !== undefined && cleanWa !== '' && !isValidWhatsAppNumber(cleanWa)) {
      throw new Error('Format nomor WhatsApp tidak valid (contoh: 081234567890).');
    }
    const syntheticEmail = `${username}@staff.astonmataram.local`;

    const existingIdx = this.usersDb.users.findIndex(
      (u) => normalizeUsername(u.username || '') === username
    );
    if (existingIdx !== -1) {
      const existing = this.usersDb.users[existingIdx];
      let passwordHash = existing.passwordHash;
      let passwordSalt = existing.passwordSalt;
      if (input.password !== undefined && input.password.trim()) {
        if (input.password.trim().length < 4) {
          throw new Error('Password karyawan minimal 4 karakter.');
        }
        const hashed = await hashPasswordPbkdf2(input.password.trim());
        passwordHash = hashed.hashHex;
        passwordSalt = hashed.saltHex;
      }
      const updated: UserAccessRecord = {
        ...existing,
        authType: 'staff',
        username,
        email: existing.email || syntheticEmail,
        contactEmail:
          input.contactEmail !== undefined
            ? cleanContactEmail
            : existing.contactEmail,
        passwordHash,
        passwordSalt,
        displayName:
          input.displayName.trim().slice(0, 100) || existing.displayName,
        department:
          input.department !== undefined ? cleanDept : existing.department,
        whatsappNumber:
          cleanWa !== undefined ? cleanWa || undefined : existing.whatsappNumber,
        isDepartmentAdmin:
          input.isDepartmentAdmin !== undefined
            ? Boolean(input.isDepartmentAdmin)
            : Boolean(existing.isDepartmentAdmin),
        isOwner: false,
        isActive: Boolean(input.isActive),
        permissions: cleanPerms,
        updatedAt: now,
      };
      this.usersDb.users[existingIdx] = updated;
      this.saveUsersDb();
      return toPublicUserRecord(updated);
    }

    const rawPassword = (input.password ?? '').trim();
    if (rawPassword.length < 4) {
      throw new Error('Password karyawan baru wajib diisi (minimal 4 karakter).');
    }
    const hashed = await hashPasswordPbkdf2(rawPassword);
    const created: UserAccessRecord = {
      id: `stf-${crypto.randomUUID().slice(0, 8)}`,
      authType: 'staff',
      username,
      email: syntheticEmail,
      ...(cleanContactEmail ? { contactEmail: cleanContactEmail } : {}),
      passwordHash: hashed.hashHex,
      passwordSalt: hashed.saltHex,
      displayName: input.displayName.trim().slice(0, 100) || username,
      department: cleanDept,
      whatsappNumber: cleanWa || undefined,
      isDepartmentAdmin: Boolean(input.isDepartmentAdmin),
      isActive: Boolean(input.isActive),
      isOwner: false,
      permissions: cleanPerms,
      createdAt: now,
      updatedAt: now,
    };
    this.usersDb.users.push(created);
    this.saveUsersDb();
    return toPublicUserRecord(created);
  }

  private async updateUser(
    id: string,
    patch: {
      displayName?: string;
      department?: string;
      whatsappNumber?: string;
      isDepartmentAdmin?: boolean;
      permissions?: MenuPermissionKey[];
      isActive?: boolean;
      username?: string;
      password?: string;
      email?: string;
      contactEmail?: string;
    }
  ): Promise<PublicUserAccessRecord | null> {
    const targetEmail = normalizeEmail(id);
    const targetUsername = normalizeUsername(id);
    const idx = this.usersDb.users.findIndex(
      (u) =>
        u.id === id ||
        (u.username && normalizeUsername(u.username) === targetUsername) ||
        (targetEmail && normalizeEmail(u.email) === targetEmail)
    );
    if (idx === -1) return null;

    const existing = this.usersDb.users[idx];
    const isOwner = isOwnerRecord(existing);

    const nextPermissions =
      patch.permissions !== undefined
        ? sanitizePermissions(patch.permissions)
        : existing.permissions;
    if (isOwner && !nextPermissions.includes('users')) {
      nextPermissions.push('users');
    }

    let nextPasswordHash = existing.passwordHash;
    let nextPasswordSalt = existing.passwordSalt;
    if (patch.password !== undefined && patch.password.trim()) {
      if (patch.password.trim().length < 4) {
        throw new Error('Password karyawan minimal 4 karakter.');
      }
      const hashed = await hashPasswordPbkdf2(patch.password.trim());
      nextPasswordHash = hashed.hashHex;
      nextPasswordSalt = hashed.saltHex;
    }

    let nextUsername = existing.username;
    let nextEmail = existing.email;
    if (patch.username !== undefined) {
      const cleanU = normalizeUsername(patch.username);
      if (!isValidUsernameFormat(cleanU)) {
        throw new Error(
          'Username harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).'
        );
      }
      const duplicate = this.usersDb.users.some(
        (u, i) => i !== idx && normalizeUsername(u.username || '') === cleanU
      );
      if (duplicate) {
        throw new Error(`Username "${cleanU}" sudah digunakan karyawan lain.`);
      }
      nextUsername = cleanU;
      nextEmail = `${cleanU}@staff.astonmataram.local`;
    }

    let nextContactEmail = existing.contactEmail;
    if (patch.contactEmail !== undefined) {
      const cleanContact = normalizeEmail(patch.contactEmail);
      if (!cleanContact) {
        nextContactEmail = undefined;
      } else {
        if (!isValidEmailFormat(cleanContact)) {
          throw new Error('Format alamat email tidak valid.');
        }
        nextContactEmail = cleanContact;
      }
    } else if (patch.email !== undefined) {
      const cleanContact = normalizeEmail(patch.email);
      if (cleanContact && isValidEmailFormat(cleanContact) && !cleanContact.endsWith('@staff.astonmataram.local')) {
        nextContactEmail = cleanContact;
      }
    }

    let nextWa = existing.whatsappNumber;
    if (patch.whatsappNumber !== undefined) {
      const normalizedWa = normalizeWhatsAppNumber(patch.whatsappNumber);
      if (!isValidWhatsAppNumber(normalizedWa)) {
        throw new Error(
          'Nomor WhatsApp wajib valid (8–16 digit, contoh: 081234567890).'
        );
      }
      nextWa = normalizedWa;
    }

    const updated: UserAccessRecord = {
      ...existing,
      authType: 'staff',
      email: nextEmail,
      contactEmail: nextContactEmail,
      username: nextUsername,
      passwordHash: nextPasswordHash,
      passwordSalt: nextPasswordSalt,
      displayName:
        patch.displayName !== undefined
          ? patch.displayName.trim().slice(0, 100) || existing.displayName
          : existing.displayName,
      department:
        patch.department !== undefined
          ? sanitizeDepartment(patch.department)
          : existing.department,
      whatsappNumber: nextWa,
      isDepartmentAdmin:
        patch.isDepartmentAdmin !== undefined
          ? Boolean(patch.isDepartmentAdmin)
          : Boolean(existing.isDepartmentAdmin),
      permissions: nextPermissions,
      isOwner,
      isActive: isOwner
        ? true
        : patch.isActive !== undefined
          ? Boolean(patch.isActive)
          : existing.isActive,
      updatedAt: new Date().toISOString(),
    };
    this.usersDb.users[idx] = updated;
    this.saveUsersDb();
    return toPublicUserRecord(updated);
  }

  private async createAccessRequest(input: {
    authType?: UserAuthType | string;
    email?: string;
    contactEmail?: string;
    username?: string;
    password?: string;
    displayName: string;
    department: string;
    whatsappNumber: string;
  }): Promise<PublicAccessRequestRecord> {
    const displayName = (input.displayName || '').trim().slice(0, 100);
    if (!displayName) {
      throw new Error('Nama lengkap wajib diisi.');
    }
    const department = sanitizeDepartment(input.department);
    if (!department) {
      throw new Error('Departemen wajib dipilih atau diisi.');
    }
    const whatsappNumber = normalizeWhatsAppNumber(input.whatsappNumber);
    if (!isValidWhatsAppNumber(whatsappNumber)) {
      throw new Error(
        'Nomor WhatsApp wajib diisi dan valid (8–16 digit, contoh: 081234567890).'
      );
    }

    const now = new Date().toISOString();
    const username = normalizeUsername(input.username || '');
    if (!isValidUsernameFormat(username)) {
      throw new Error(
        'Username minimal 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau hubung).'
      );
    }
    const rawPassword = (input.password || '').trim();
    if (rawPassword.length < 4) {
      throw new Error('Kata sandi minimal 4 karakter.');
    }

    let cleanContactEmail: string | undefined;
    const rawContactSource = input.contactEmail ?? input.email;
    if (rawContactSource !== undefined) {
      const trimmed = normalizeEmail(rawContactSource);
      if (trimmed) {
        if (!isValidEmailFormat(trimmed)) {
          throw new Error('Format alamat email tidak valid.');
        }
        cleanContactEmail = trimmed;
      }
    }

    const existsStaff = this.usersDb.users.some(
      (u) => normalizeUsername(u.username || '') === username
    );
    if (existsStaff) {
      throw new Error(
        `Username "${username}" sudah terdaftar. Silakan langsung Login atau pilih username lain.`
      );
    }
    const pendingStaffDup = this.usersDb.accessRequests.some(
      (r) =>
        r.status === 'pending' &&
        normalizeUsername(r.username || '') === username
    );
    if (pendingStaffDup) {
      throw new Error(
        `Permintaan akses untuk username "${username}" sedang menunggu persetujuan Admin.`
      );
    }

    const hashed = await hashPasswordPbkdf2(rawPassword);
    const created: AccessRequestRecord = {
      id: `req-${crypto.randomUUID().slice(0, 8)}`,
      status: 'pending',
      authType: 'staff',
      username,
      ...(cleanContactEmail ? { contactEmail: cleanContactEmail } : {}),
      passwordHash: hashed.hashHex,
      passwordSalt: hashed.saltHex,
      displayName,
      department,
      whatsappNumber,
      createdAt: now,
    };
    this.usersDb.accessRequests.unshift(created);
    this.saveUsersDb();
    return toPublicAccessRequest(created);
  }

  private approveAccessRequest(
    requestId: string,
    reviewerName: string
  ): { request: PublicAccessRequestRecord; user: PublicUserAccessRecord } {
    const idx = this.usersDb.accessRequests.findIndex((r) => r.id === requestId);
    if (idx === -1) {
      throw new Error('Permintaan akses tidak ditemukan.');
    }
    const reqItem = this.usersDb.accessRequests[idx];
    if (reqItem.status !== 'pending') {
      throw new Error('Permintaan akses ini sudah diproses sebelumnya.');
    }

    const now = new Date().toISOString();
    let createdUser: UserAccessRecord;
    const cleanUsername = normalizeUsername(
      reqItem.username || (reqItem.email ? reqItem.email.split('@')[0] : '')
    );
    if (!isValidUsernameFormat(cleanUsername)) {
      throw new Error('Username permintaan akses tidak valid.');
    }
    if (!reqItem.passwordHash || !reqItem.passwordSalt) {
      throw new Error(
        'Data kredensial permintaan akses tidak lengkap. Silakan ajukan ulang dengan username & password.'
      );
    }
    const dupIdx = this.usersDb.users.findIndex(
      (u) => normalizeUsername(u.username || '') === cleanUsername
    );
    const reqContactEmail =
      reqItem.contactEmail ||
      (reqItem.email && !reqItem.email.endsWith('@staff.astonmataram.local')
        ? normalizeEmail(reqItem.email)
        : undefined);
    if (dupIdx !== -1) {
      createdUser = {
        ...this.usersDb.users[dupIdx],
        authType: 'staff',
        displayName: reqItem.displayName || this.usersDb.users[dupIdx].displayName,
        contactEmail: reqContactEmail || this.usersDb.users[dupIdx].contactEmail,
        department: reqItem.department || this.usersDb.users[dupIdx].department,
        whatsappNumber:
          reqItem.whatsappNumber || this.usersDb.users[dupIdx].whatsappNumber,
        passwordHash: reqItem.passwordHash,
        passwordSalt: reqItem.passwordSalt,
        isActive: true,
        updatedAt: now,
      };
      this.usersDb.users[dupIdx] = createdUser;
    } else {
      createdUser = {
        id: `stf-${crypto.randomUUID().slice(0, 8)}`,
        authType: 'staff',
        username: cleanUsername,
        email: `${cleanUsername}@staff.astonmataram.local`,
        ...(reqContactEmail ? { contactEmail: reqContactEmail } : {}),
        passwordHash: reqItem.passwordHash,
        passwordSalt: reqItem.passwordSalt,
        displayName: reqItem.displayName,
        department: reqItem.department,
        whatsappNumber: reqItem.whatsappNumber,
        isDepartmentAdmin: false,
        isActive: true,
        isOwner: false,
        permissions: [],
        createdAt: now,
        updatedAt: now,
      };
      this.usersDb.users.push(createdUser);
    }

    const updatedReq: AccessRequestRecord = {
      ...reqItem,
      status: 'approved',
      reviewedAt: now,
      reviewedBy: reviewerName || 'Admin',
      passwordHash: undefined,
      passwordSalt: undefined,
    };
    this.usersDb.accessRequests[idx] = updatedReq;
    this.saveUsersDb();

    return {
      request: toPublicAccessRequest(updatedReq),
      user: toPublicUserRecord(createdUser),
    };
  }

  private rejectAccessRequest(
    requestId: string,
    reviewerName: string,
    reason?: string
  ): PublicAccessRequestRecord {
    const idx = this.usersDb.accessRequests.findIndex((r) => r.id === requestId);
    if (idx === -1) {
      throw new Error('Permintaan akses tidak ditemukan.');
    }
    const reqItem = this.usersDb.accessRequests[idx];
    if (reqItem.status !== 'pending') {
      throw new Error('Permintaan akses ini sudah diproses sebelumnya.');
    }
    const updatedReq: AccessRequestRecord = {
      ...reqItem,
      status: 'rejected',
      reviewedAt: new Date().toISOString(),
      reviewedBy: reviewerName || 'Admin',
      rejectReason:
        typeof reason === 'string' && reason.trim()
          ? reason.trim().slice(0, 200)
          : undefined,
      passwordHash: undefined,
      passwordSalt: undefined,
    };
    this.usersDb.accessRequests[idx] = updatedReq;
    this.saveUsersDb();
    return toPublicAccessRequest(updatedReq);
  }

  private getDashboardSheetsStoredConfig(): SheetsSyncStoredConfig {
    return sanitizeStoredSheetsSync(this.usersDb.sheetsSync);
  }

  private getDashboardSheetsPublicConfig(): SheetsSyncPublicConfig {
    return toPublicSheetsSync(this.usersDb.sheetsSync);
  }

  private updateDashboardSheetsConfig(input: {
    enabled?: boolean;
    scriptUrl?: string;
    scriptSecret?: string;
    clearSecret?: boolean;
  }): SheetsSyncPublicConfig {
    const prev = sanitizeStoredSheetsSync(this.usersDb.sheetsSync);
    const nextUrl =
      input.scriptUrl !== undefined
        ? String(input.scriptUrl || '').trim().slice(0, 400)
        : prev.scriptUrl;
    if (nextUrl) {
      validateGoogleAppsScriptUrl(nextUrl);
    }
    const nextSecret = input.clearSecret
      ? ''
      : input.scriptSecret !== undefined && input.scriptSecret.trim()
        ? input.scriptSecret.trim().slice(0, 200)
        : prev.scriptSecret;

    this.usersDb.sheetsSync = {
      ...prev,
      enabled:
        (input.enabled !== undefined ? Boolean(input.enabled) : prev.enabled) &&
        Boolean(nextUrl),
      scriptUrl: nextUrl,
      scriptSecret: nextSecret,
    };
    this.saveUsersDb();
    return toPublicSheetsSync(this.usersDb.sheetsSync);
  }

  private recordDashboardSheetsStatus(
    status: 'ok' | 'error',
    message: string,
    spreadsheetName?: string
  ): void {
    const prev = sanitizeStoredSheetsSync(this.usersDb.sheetsSync);
    this.usersDb.sheetsSync = {
      ...prev,
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: status,
      lastSyncMessage: message.slice(0, 300),
      lastSyncedSpreadsheetName:
        spreadsheetName || prev.lastSyncedSpreadsheetName,
    };
    this.saveUsersDb();
  }

  private async testDashboardGoogleSheetsConnection(override?: {
    scriptUrl?: string;
    scriptSecret?: string;
  }): Promise<{ spreadsheetName: string; sheetsSync: SheetsSyncPublicConfig }> {
    const saved = this.getDashboardSheetsStoredConfig();
    const scriptUrl = (override?.scriptUrl ?? saved.scriptUrl).trim();
    const scriptSecret =
      override?.scriptSecret && override.scriptSecret.trim()
        ? override.scriptSecret.trim()
        : saved.scriptSecret;

    const result = await callGoogleAppsScript({
      scriptUrl,
      scriptSecret,
      action: 'ping',
      timeoutMs: 15000,
    });
    const ssName = result.spreadsheetName || 'Google Spreadsheet Dashboard';
    if (saved.scriptUrl === scriptUrl && scriptUrl) {
      this.recordDashboardSheetsStatus('ok', `Terhubung ke "${ssName}".`, ssName);
    }
    return {
      spreadsheetName: ssName,
      sheetsSync: this.getDashboardSheetsPublicConfig(),
    };
  }

  private async syncDashboardToGoogleSheetsNow(): Promise<{
    spreadsheetName: string;
    syncedCounts: Record<string, number>;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const cfg = this.getDashboardSheetsStoredConfig();
    if (!cfg.scriptUrl) {
      throw new Error(
        'URL Web App Google Apps Script Dashboard belum diisi.'
      );
    }

    const salesCalls = this.salesStore.getRawState().calls;
    const salesPhotosById: Record<string, string> = {};
    let attached = 0;
    for (const sc of salesCalls) {
      if (attached >= 5) break;
      if (sc.driveFileId || !sc.photoId) continue;
      const b64 = await this.ctx.storage.get<string>(`salesPhoto:${sc.photoId}`);
      if (b64) {
        salesPhotosById[sc.id] = b64;
        attached += 1;
      }
    }

    const payload = {
      users: this.usersDb.users.map((u) => ({
        ...u,
        authType: 'staff',
      })),
      accessRequests: this.usersDb.accessRequests.map((r) => ({
        ...r,
        authType: 'staff',
      })),
      salesCalls,
      salesPhotosById,
      signageScreens: this.signageDb.screens,
      signageEvents: this.signageDb.events,
      meta: {
        id: 'dashboard-meta-active',
        updatedAt: new Date().toISOString(),
        totalUsers: this.usersDb.users.length,
        pendingRequests: this.getPendingAccessRequestsCount(),
        totalScreens: this.signageDb.screens.length,
        totalEvents: this.signageDb.events.length,
      },
    };

    try {
      const result = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_all',
        payload,
        timeoutMs: 25000,
      });

      const uploadedMap =
        result.payload?.uploadedDrivePhotos &&
        typeof result.payload.uploadedDrivePhotos === 'object'
          ? (result.payload.uploadedDrivePhotos as Record<
              string,
              { driveFileId?: string; driveUrl?: string }
            >)
          : null;
      if (uploadedMap) {
        for (const [callId, info] of Object.entries(uploadedMap)) {
          if (info?.driveFileId) {
            this.salesStore.setDriveFileInfo(
              callId,
              String(info.driveFileId),
              String(info.driveUrl || '')
            );
          }
        }
      }

      const ssName = result.spreadsheetName || 'Google Spreadsheet Dashboard';
      this.recordDashboardSheetsStatus(
        'ok',
        `Sinkronisasi Dashboard ke "${ssName}" berhasil.`,
        ssName
      );
      return {
        spreadsheetName: ssName,
        syncedCounts: result.syncedCounts || {},
        sheetsSync: this.getDashboardSheetsPublicConfig(),
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal sinkronisasi Spreadsheet Dashboard.';
      this.recordDashboardSheetsStatus('error', msg);
      throw new Error(msg);
    }
  }

  private async autoSyncDashboardSheetsIfEnabled(): Promise<void> {
    const cfg = this.getDashboardSheetsStoredConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return;
    try {
      await this.syncDashboardToGoogleSheetsNow();
    } catch {
      // Status captured on sheetsSync
    }
  }

  private async syncSalesCallToDashboardSheets(
    call: ReturnType<SalesStore['getCallById']> & object,
    photoBase64?: string,
    photoMimeType = 'image/jpeg'
  ): Promise<{ driveFileId?: string; driveUrl?: string } | null> {
    const cfg = this.getDashboardSheetsStoredConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return null;
    try {
      const result = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'sync_sales_call',
        payload: {
          call,
          ...(photoBase64 ? { photoBase64, photoMimeType } : {}),
        },
        timeoutMs: 20000,
      });
      const ssName = result.spreadsheetName || 'Google Spreadsheet Dashboard';
      this.recordDashboardSheetsStatus(
        'ok',
        `Sales Call "${call.clientLocation}" tersinkron ke "${ssName}".`,
        ssName
      );
      if (result.driveFileId) {
        return {
          driveFileId: String(result.driveFileId),
          driveUrl: String(result.driveUrl || ''),
        };
      }
      return {};
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal sinkronisasi Sales Call ke Google Sheet / Drive.';
      this.recordDashboardSheetsStatus('error', msg);
      return null;
    }
  }

  private async deleteSalesCallFromDashboardSheets(
    call: ReturnType<SalesStore['getCallById']> & object
  ): Promise<void> {
    const cfg = this.getDashboardSheetsStoredConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return;
    try {
      const result = await callGoogleAppsScript({
        scriptUrl: cfg.scriptUrl,
        scriptSecret: cfg.scriptSecret,
        action: 'delete_sales_call',
        payload: {
          id: call.id,
          driveFileId: call.driveFileId || '',
        },
        timeoutMs: 15000,
      });
      const ssName = result.spreadsheetName || 'Google Spreadsheet Dashboard';
      this.recordDashboardSheetsStatus(
        'ok',
        `Penghapusan Sales Call tersinkron ke "${ssName}".`,
        ssName
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menghapus Sales Call di Google Sheet.';
      this.recordDashboardSheetsStatus('error', msg);
    }
  }

  private async tryAutoPullDashboardFromSheetsOnBoot(): Promise<void> {
    const cfg = this.getDashboardSheetsStoredConfig();
    if (!cfg.enabled || !cfg.scriptUrl) return;
    try {
      await this.pullDashboardFromGoogleSheets(8000);
    } catch {
      // Non-fatal on cold boot (e.g., offline or Apps Script timeout)
    }
  }

  private async pullDashboardFromGoogleSheets(timeoutMs = 25000): Promise<{
    spreadsheetName: string;
    restoredCounts: Record<string, number>;
    sheetsSync: SheetsSyncPublicConfig;
  }> {
    const cfg = this.getDashboardSheetsStoredConfig();
    if (!cfg.scriptUrl) {
      throw new Error(
        'URL Web App Google Apps Script Dashboard belum diisi.'
      );
    }

    const result = await callGoogleAppsScript({
      scriptUrl: cfg.scriptUrl,
      scriptSecret: cfg.scriptSecret,
      action: 'fetch_all',
      timeoutMs,
    });
    const remote = (result.payload || {}) as Record<string, unknown>;
    const existingById = new Map<string, UserAccessRecord>(
      this.usersDb.users.map((u) => [u.id, u])
    );
    const existingByIdentity = new Map<string, UserAccessRecord>(
      this.usersDb.users.map((u) => [getCanonicalUserIdentityKey(u), u])
    );

    let restoredUsers = 0;
    if (Array.isArray(remote.users) && remote.users.length > 0) {
      const nextUsers: UserAccessRecord[] = [];
      for (const item of remote.users) {
        if (!item || typeof item !== 'object') continue;
        const raw = item as Partial<UserAccessRecord>;
        const key = getCanonicalUserIdentityKey({
          authType: 'staff',
          email: raw.email,
          username: raw.username,
          id: raw.id,
        });
        const localMatch =
          (raw.id ? existingById.get(raw.id) : undefined) ||
          existingByIdentity.get(key) ||
          (raw.contactEmail
            ? this.usersDb.users.find(
                (u) =>
                  normalizeEmail(u.contactEmail || '') ===
                  normalizeEmail(raw.contactEmail || '')
              )
            : undefined);
        const now = new Date().toISOString();
        const rawContact =
          typeof raw.contactEmail === 'string' && raw.contactEmail
            ? normalizeEmail(raw.contactEmail)
            : raw.email &&
                !normalizeEmail(raw.email).endsWith('@staff.astonmataram.local')
              ? normalizeEmail(raw.email)
              : localMatch?.contactEmail;
        let incomingHash =
          typeof raw.passwordHash === 'string' && raw.passwordHash
            ? raw.passwordHash
            : undefined;
        let incomingSalt =
          typeof raw.passwordSalt === 'string' && raw.passwordSalt
            ? raw.passwordSalt
            : undefined;
        if (!incomingHash || !incomingSalt) {
          const sheetPwdRaw =
            typeof (raw as { sheetPassword?: unknown }).sheetPassword === 'string'
              ? (raw as { sheetPassword: string }).sheetPassword.trim()
              : typeof (raw as { password?: unknown }).password === 'string'
                ? (raw as { password: string }).password.trim()
                : '';
          if (sheetPwdRaw.length >= 4) {
            const hashed = await hashPasswordPbkdf2(sheetPwdRaw);
            incomingHash = hashed.hashHex;
            incomingSalt = hashed.saltHex;
          }
        }
        const preferIncomingAuth =
          Boolean(incomingHash && incomingSalt) &&
          (!localMatch?.passwordHash ||
            !localMatch?.passwordSalt ||
            String(raw.updatedAt || '') >= String(localMatch.updatedAt || ''));

        nextUsers.push({
          id:
            typeof raw.id === 'string' && raw.id
              ? raw.id
              : localMatch?.id || `stf-${crypto.randomUUID().slice(0, 8)}`,
          authType: 'staff',
          email: raw.email ? normalizeEmail(raw.email) : localMatch?.email || '',
          ...(rawContact ? { contactEmail: rawContact } : {}),
          ...(raw.username
            ? { username: normalizeUsername(raw.username) }
            : localMatch?.username
              ? { username: localMatch.username }
              : {}),
          passwordHash: preferIncomingAuth
            ? incomingHash
            : localMatch?.passwordHash || incomingHash,
          passwordSalt: preferIncomingAuth
            ? incomingSalt
            : localMatch?.passwordSalt || incomingSalt,
          displayName:
            typeof raw.displayName === 'string' && raw.displayName.trim()
              ? raw.displayName.trim().slice(0, 100)
              : localMatch?.displayName || 'User',
          department:
            typeof raw.department === 'string'
              ? sanitizeDepartment(raw.department)
              : localMatch?.department,
          whatsappNumber:
            typeof raw.whatsappNumber === 'string' && raw.whatsappNumber
              ? normalizeWhatsAppNumber(raw.whatsappNumber)
              : localMatch?.whatsappNumber,
          isDepartmentAdmin:
            raw.isDepartmentAdmin !== undefined
              ? Boolean(raw.isDepartmentAdmin)
              : Boolean(localMatch?.isDepartmentAdmin),
          avatarUrl:
            typeof raw.avatarUrl === 'string'
              ? raw.avatarUrl
              : localMatch?.avatarUrl,
          profileUpdatedAt:
            typeof raw.profileUpdatedAt === 'string'
              ? raw.profileUpdatedAt
              : localMatch?.profileUpdatedAt,
          isActive:
            raw.isActive !== undefined
              ? Boolean(raw.isActive)
              : localMatch?.isActive ?? true,
          isOwner: Boolean(raw.isOwner) || isOwnerRecord(raw),
          permissions: sanitizePermissions(raw.permissions),
          createdAt:
            typeof raw.createdAt === 'string'
              ? raw.createdAt
              : localMatch?.createdAt || now,
          updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
          lastLoginAt:
            typeof raw.lastLoginAt === 'string'
              ? raw.lastLoginAt
              : localMatch?.lastLoginAt,
        });
      }
      this.usersDb.users = nextUsers;
      restoredUsers = nextUsers.length;
    }

    let restoredRequests = 0;
    if (Array.isArray(remote.accessRequests)) {
      const existingReqMap = new Map<string, AccessRequestRecord>(
        this.usersDb.accessRequests.map((r) => [r.id, r])
      );
      const nextReqs: AccessRequestRecord[] = [];
      for (const item of remote.accessRequests) {
        if (!item || typeof item !== 'object') continue;
        const raw = item as Partial<AccessRequestRecord>;
        if (!raw.id || !raw.displayName) continue;
        const prevReq = existingReqMap.get(raw.id);
        nextReqs.push({
          id: String(raw.id),
          status:
            raw.status === 'approved' || raw.status === 'rejected'
              ? raw.status
              : 'pending',
          authType: 'staff',
          ...(raw.email ? { email: normalizeEmail(raw.email) } : {}),
          ...(raw.contactEmail
            ? { contactEmail: normalizeEmail(raw.contactEmail) }
            : {}),
          ...(raw.username
            ? { username: normalizeUsername(raw.username) }
            : {}),
          passwordHash:
            typeof raw.passwordHash === 'string' && raw.passwordHash
              ? raw.passwordHash
              : prevReq?.passwordHash,
          passwordSalt:
            typeof raw.passwordSalt === 'string' && raw.passwordSalt
              ? raw.passwordSalt
              : prevReq?.passwordSalt,
          displayName: String(raw.displayName).slice(0, 100),
          department: sanitizeDepartment(raw.department) || 'Front Office',
          whatsappNumber: normalizeWhatsAppNumber(raw.whatsappNumber),
          createdAt:
            typeof raw.createdAt === 'string'
              ? raw.createdAt
              : prevReq?.createdAt || new Date().toISOString(),
          reviewedAt:
            typeof raw.reviewedAt === 'string' ? raw.reviewedAt : undefined,
          reviewedBy:
            typeof raw.reviewedBy === 'string' ? raw.reviewedBy : undefined,
          rejectReason:
            typeof raw.rejectReason === 'string' ? raw.rejectReason : undefined,
        });
      }
      this.usersDb.accessRequests = nextReqs;
      restoredRequests = nextReqs.length;
    }

    this.ensureOwnerInvariant(this.usersDb);
    this.saveUsersDb();

    let restoredScreens = 0;
    let restoredEvents = 0;
    if (
      Array.isArray(remote.signageScreens) ||
      Array.isArray(remote.signageEvents)
    ) {
      if (Array.isArray(remote.signageScreens)) {
        this.signageDb.screens = (
          remote.signageScreens as SignageScreen[]
        ).filter((s) => s && typeof s.id === 'string' && typeof s.slug === 'string');
        restoredScreens = this.signageDb.screens.length;
      }
      if (Array.isArray(remote.signageEvents)) {
        this.signageDb.events = (
          remote.signageEvents as SignageEvent[]
        ).filter((e) => e && typeof e.id === 'string' && typeof e.title === 'string');
        restoredEvents = this.signageDb.events.length;
      }
      this.saveSignageDb();
      this.broadcastSignageUpdates();
    }

    let restoredSalesCalls = 0;
    if (Array.isArray(remote.salesCalls)) {
      restoredSalesCalls = this.salesStore.restoreCalls(
        remote.salesCalls as Parameters<SalesStore['restoreCalls']>[0]
      );
    }

    const ssName = result.spreadsheetName || 'Google Spreadsheet Dashboard';
    this.recordDashboardSheetsStatus(
      'ok',
      `Data Dashboard berhasil dipulihkan dari "${ssName}".`,
      ssName
    );
    return {
      spreadsheetName: ssName,
      restoredCounts: {
        Users: restoredUsers,
        AccessRequests: restoredRequests,
        SalesCalls: restoredSalesCalls,
        SignageScreens: restoredScreens,
        SignageEvents: restoredEvents,
      },
      sheetsSync: this.getDashboardSheetsPublicConfig(),
    };
  }

  private async verifyStaffCredentials(
    username: string,
    password: string
  ): Promise<PublicUserAccessRecord | null> {
    const cleanU = normalizeUsername(username);
    if (!cleanU || !password) return null;
    const idx = this.usersDb.users.findIndex(
      (u) => normalizeUsername(u.username || '') === cleanU
    );
    if (idx === -1) return null;
    const user = this.usersDb.users[idx];
    if (!user.passwordHash || !user.passwordSalt) return null;
    const valid = await verifyPasswordPbkdf2(
      password,
      user.passwordSalt,
      user.passwordHash
    );
    if (!valid) return null;
    const now = new Date().toISOString();
    this.usersDb.users[idx] = { ...user, lastLoginAt: now, updatedAt: now };
    this.saveUsersDb();
    return toPublicUserRecord(this.usersDb.users[idx]);
  }

  private updateSelfProfile(
    identity: { authType?: UserAuthType | string; email?: string; username?: string },
    input: {
      displayName?: string;
      department?: string;
      whatsappNumber?: string;
      contactEmail?: string;
      avatarUrl?: string;
    }
  ): PublicUserAccessRecord {
    const targetUsername = identity.username
      ? normalizeUsername(identity.username)
      : '';
    const targetEmail = identity.email ? normalizeEmail(identity.email) : '';
    const idx = this.usersDb.users.findIndex((u) => {
      if (targetUsername && normalizeUsername(u.username || '') === targetUsername) {
        return true;
      }
      if (
        targetEmail &&
        (normalizeEmail(u.email) === targetEmail ||
          normalizeEmail(u.contactEmail || '') === targetEmail)
      ) {
        return true;
      }
      return false;
    });

    if (idx === -1) {
      throw new Error('Akun pengguna tidak ditemukan.');
    }

    const existing = this.usersDb.users[idx];

    let nextDisplayName = existing.displayName;
    if (input.displayName !== undefined) {
      const cleanName = input.displayName.trim().slice(0, 100);
      if (!cleanName) {
        throw new Error('Nama tampilan tidak boleh kosong.');
      }
      nextDisplayName = cleanName;
    }

    let nextDepartment = existing.department;
    if (input.department !== undefined) {
      nextDepartment = sanitizeDepartment(input.department);
    }

    let nextWa = existing.whatsappNumber;
    if (input.whatsappNumber !== undefined) {
      const normalizedWa = normalizeWhatsAppNumber(input.whatsappNumber);
      if (normalizedWa === '') {
        nextWa = undefined;
      } else if (!isValidWhatsAppNumber(normalizedWa)) {
        throw new Error(
          'Format nomor WhatsApp tidak valid (8–16 digit, contoh: 081234567890).'
        );
      } else {
        nextWa = normalizedWa;
      }
    }

    let nextContactEmail = existing.contactEmail;
    if (input.contactEmail !== undefined) {
      const trimmedEmail = normalizeEmail(input.contactEmail);
      if (!trimmedEmail) {
        nextContactEmail = undefined;
      } else if (!isValidEmailFormat(trimmedEmail)) {
        throw new Error('Format alamat email tidak valid.');
      } else {
        nextContactEmail = trimmedEmail;
      }
    }

    let nextAvatarUrl = existing.avatarUrl;
    if (input.avatarUrl !== undefined) {
      const sanitizedAvatar = sanitizeAvatarUrlInput(input.avatarUrl);
      nextAvatarUrl = sanitizedAvatar ? sanitizedAvatar : undefined;
    }

    const now = new Date().toISOString();
    const updated: UserAccessRecord = {
      ...existing,
      displayName: nextDisplayName,
      department: nextDepartment,
      whatsappNumber: nextWa,
      contactEmail: nextContactEmail,
      avatarUrl: nextAvatarUrl,
      profileUpdatedAt: now,
      updatedAt: now,
    };

    this.usersDb.users[idx] = updated;
    this.saveUsersDb();
    return toPublicUserRecord(updated);
  }

  private async changeSelfPassword(
    identity: { authType?: UserAuthType | string; email?: string; username?: string },
    currentPassword: string,
    newPassword: string
  ): Promise<PublicUserAccessRecord> {
    const targetUsername = identity.username
      ? normalizeUsername(identity.username)
      : '';
    const targetEmail = identity.email ? normalizeEmail(identity.email) : '';
    const idx = this.usersDb.users.findIndex((u) => {
      if (targetUsername && normalizeUsername(u.username || '') === targetUsername) {
        return true;
      }
      if (
        targetEmail &&
        (normalizeEmail(u.email) === targetEmail ||
          normalizeEmail(u.contactEmail || '') === targetEmail)
      ) {
        return true;
      }
      return false;
    });
    if (idx === -1) {
      throw new Error('Akun pengguna tidak ditemukan.');
    }

    const existing = this.usersDb.users[idx];
    if (!existing.passwordHash || !existing.passwordSalt) {
      throw new Error('Kredensial kata sandi akun belum diatur.');
    }

    const currentValid = await verifyPasswordPbkdf2(
      currentPassword,
      existing.passwordSalt,
      existing.passwordHash
    );
    if (!currentValid) {
      throw new Error('Kata sandi saat ini tidak sesuai.');
    }

    const trimmedNew = (newPassword || '').trim();
    if (trimmedNew.length < 4 || trimmedNew.length > 128) {
      throw new Error('Kata sandi baru harus 4–128 karakter.');
    }

    const hashed = await hashPasswordPbkdf2(trimmedNew);
    const now = new Date().toISOString();
    const updated: UserAccessRecord = {
      ...existing,
      passwordHash: hashed.hashHex,
      passwordSalt: hashed.saltHex,
      updatedAt: now,
    };
    this.usersDb.users[idx] = updated;
    this.saveUsersDb();
    return toPublicUserRecord(updated);
  }

  private getNotificationReadState(actorKey: string): UserNotificationReadState {
    const entry = this.usersDb.notificationReads?.[actorKey];
    if (!entry) return { readIds: [] };
    return {
      readIds: Array.isArray(entry.readIds) ? entry.readIds : [],
      readAllBefore:
        typeof entry.readAllBefore === 'string' ? entry.readAllBefore : undefined,
    };
  }

  private markNotificationsRead(
    actorKey: string,
    opts: { id?: string; markAll?: boolean }
  ): UserNotificationReadState {
    if (
      !this.usersDb.notificationReads ||
      typeof this.usersDb.notificationReads !== 'object'
    ) {
      this.usersDb.notificationReads = {};
    }
    const prev = this.usersDb.notificationReads[actorKey] ?? { readIds: [] };
    const nextIds = Array.isArray(prev.readIds) ? [...prev.readIds] : [];
    let readAllBefore = prev.readAllBefore;

    if (opts.markAll) {
      readAllBefore = new Date().toISOString();
    }
    if (typeof opts.id === 'string' && opts.id.trim()) {
      const cleanId = opts.id.trim().slice(0, 180);
      if (!nextIds.includes(cleanId)) {
        nextIds.unshift(cleanId);
      }
    }

    const nextEntry: UserNotificationReadState = {
      readIds: nextIds.slice(0, 250),
      ...(readAllBefore ? { readAllBefore } : {}),
    };
    this.usersDb.notificationReads[actorKey] = nextEntry;
    this.saveUsersDb();
    return nextEntry;
  }

  private buildNotificationsForUser(authUser: ResolvedSessionUser) {
    const actorKey = this.getActorKeyForUser(authUser);
    const canMeal =
      authUser.permissions.includes('meal') ||
      authUser.permissions.includes('meal-canteen') ||
      authUser.permissions.includes('meal-hr');
    const canMod =
      authUser.isOwner ||
      authUser.permissions.includes('mod') ||
      authUser.permissions.includes('mod-settings');
    const canHk =
      authUser.isOwner ||
      authUser.permissions.includes('hk-pa') ||
      authUser.permissions.includes('hk-leader') ||
      authUser.permissions.includes('hk-room') ||
      authUser.permissions.includes('hk-room-leader') ||
      authUser.permissions.includes('hk-settings');
    const canSalesAdmin =
      authUser.isOwner || authUser.permissions.includes('sales-admin');
    const canTv =
      authUser.isOwner || authUser.permissions.includes('dashboard-tv');

    return buildUserNotifications({
      actor: {
        actorKey,
        department: authUser.department,
        isDepartmentAdmin: authUser.isDepartmentAdmin,
        isOwner: authUser.isOwner,
        permissions: authUser.permissions,
      },
      accessRequests: this.usersDb.accessRequests,
      foState: this.foStore.getRawState(),
      mealSnapshot: canMeal
        ? this.mealStore.getSnapshotForActor(
            this.toMealActor(authUser),
            this.getMealRoles(authUser)
          )
        : null,
      modSnapshot: canMod
        ? this.modStore.getSnapshot(
            undefined,
            authUser.isOwner || authUser.permissions.includes('mod-settings')
          )
        : null,
      hkSnapshot: canHk ? this.hkStore.getSnapshot() : null,
      salesCalls: canSalesAdmin ? this.salesStore.getRawState().calls : null,
      fleetSnapshot: canTv ? this.fleetStore.getSnapshot() : null,
      readState: this.getNotificationReadState(actorKey),
    });
  }

  private async getOrCreateVapidKeys(): Promise<VapidKeyPairStored> {
    if (isValidStoredVapidKeys(this.usersDb.vapidKeys)) {
      return this.usersDb.vapidKeys;
    }
    const keys = await generateVapidKeyPair();
    this.usersDb.vapidKeys = keys;
    this.saveUsersDb();
    return keys;
  }

  private upsertPushSubscription(
    actorKey: string,
    subInput: unknown,
    userAgent?: string
  ): PushSubscriptionRecord {
    const check = validatePushSubscriptionInput(subInput);
    if (!check.valid || !check.endpoint || !check.keys) {
      throw new Error(check.error || 'Data langganan push tidak valid.');
    }
    const normalizedActorKey = actorKey.trim().toLowerCase();
    const existing = Array.isArray(this.usersDb.pushSubscriptions)
      ? [...this.usersDb.pushSubscriptions]
      : [];
    const now = new Date().toISOString();
    const prev = existing.find(
      (s) => s.endpoint === check.endpoint && s.actorKey === normalizedActorKey
    );
    const cleaned = existing.filter(
      (s) =>
        s.endpoint !== check.endpoint || s.actorKey === normalizedActorKey
    );
    const record: PushSubscriptionRecord = {
      id: prev?.id || `push-${randomHex(6)}`,
      actorKey: normalizedActorKey,
      endpoint: check.endpoint,
      keys: check.keys,
      ...(userAgent
        ? { userAgent: userAgent.slice(0, 220) }
        : prev?.userAgent
          ? { userAgent: prev.userAgent }
          : {}),
      createdAt: prev?.createdAt || now,
      updatedAt: now,
    };
    const withoutSelf = cleaned.filter(
      (s) => !(s.endpoint === check.endpoint && s.actorKey === normalizedActorKey)
    );
    const actorSubs = withoutSelf.filter((s) => s.actorKey === normalizedActorKey);
    const otherSubs = withoutSelf.filter((s) => s.actorKey !== normalizedActorKey);
    const cappedActorSubs = [record, ...actorSubs].slice(0, 8);
    this.usersDb.pushSubscriptions = [...cappedActorSubs, ...otherSubs].slice(
      0,
      400
    );
    this.saveUsersDb();
    return record;
  }

  private removePushSubscription(actorKey: string, endpoint?: string): number {
    const normalizedActorKey = actorKey.trim().toLowerCase();
    const existing = Array.isArray(this.usersDb.pushSubscriptions)
      ? this.usersDb.pushSubscriptions
      : [];
    const next = existing.filter((s) => {
      if (s.actorKey !== normalizedActorKey) return true;
      if (!endpoint) return false;
      return s.endpoint !== endpoint.trim();
    });
    const removed = existing.length - next.length;
    if (removed > 0) {
      this.usersDb.pushSubscriptions = next;
      this.saveUsersDb();
    }
    return removed;
  }

  private prunePushSubscriptionsByEndpoints(endpoints: string[]): void {
    if (!endpoints.length || !this.usersDb.pushSubscriptions?.length) return;
    const stale = new Set(endpoints.map((e) => e.trim()));
    const next = this.usersDb.pushSubscriptions.filter(
      (s) => !stale.has(s.endpoint)
    );
    if (next.length !== this.usersDb.pushSubscriptions.length) {
      this.usersDb.pushSubscriptions = next;
      this.saveUsersDb();
    }
  }

  private async dispatchPushToSubscriptions(
    subscriptions: PushSubscriptionRecord[],
    payload: WebPushMessagePayload
  ): Promise<{
    sentCount: number;
    failedCount: number;
    results: WebPushSendResult[];
  }> {
    if (!subscriptions.length) {
      return { sentCount: 0, failedCount: 0, results: [] };
    }
    const vapidKeys = await this.getOrCreateVapidKeys();
    const result = await sendWebPushBroadcast({
      vapidKeys,
      subscriptions,
      payload,
    });
    if (result.expiredEndpoints.length > 0) {
      this.prunePushSubscriptionsByEndpoints(result.expiredEndpoints);
    }
    return {
      sentCount: result.sentCount,
      failedCount: result.failedCount,
      results: result.results,
    };
  }

  private async dispatchPushToUsers(
    predicate: (user: UserAccessRecord, actorKey: string) => boolean,
    payload: WebPushMessagePayload,
    excludeActorKey?: string
  ): Promise<void> {
    try {
      const targets = selectMatchingPushSubscriptions(
        this.usersDb.users,
        this.usersDb.pushSubscriptions ?? [],
        predicate,
        excludeActorKey
      );
      if (!targets.length) return;
      await this.dispatchPushToSubscriptions(targets, payload);
    } catch {
      // Non-fatal background notification
    }
  }

  private deleteUser(id: string): boolean {
    const targetEmail = normalizeEmail(id);
    const targetUsername = normalizeUsername(id);
    const idx = this.usersDb.users.findIndex(
      (u) =>
        u.id === id ||
        (u.username && normalizeUsername(u.username) === targetUsername) ||
        (targetEmail && normalizeEmail(u.email) === targetEmail)
    );
    if (idx === -1) return false;
    const target = this.usersDb.users[idx];
    if (isOwnerRecord(target)) {
      throw new Error('Akun admin utama tidak dapat dihapus.');
    }
    this.usersDb.users.splice(idx, 1);
    this.saveUsersDb();
    return true;
  }

  private resolveSessionUser(payload: SessionTokenPayload): ResolvedSessionUser {
    const dbUser = this.findUserByIdentity({
      authType: payload.authType,
      email: payload.email,
      username: payload.username,
    });
    if (!dbUser) {
      return {
        email: payload.email,
        name: payload.name,
        picture: payload.picture,
        authType: 'staff',
        username: payload.username,
        isRegistered: false,
        isActive: false,
        isOwner: false,
        permissions: [],
      };
    }
    return {
      email: dbUser.email,
      contactEmail: dbUser.contactEmail,
      name: dbUser.displayName || payload.name,
      picture: dbUser.profileUpdatedAt
        ? dbUser.avatarUrl
        : dbUser.avatarUrl || payload.picture,
      authType: 'staff',
      username: dbUser.username,
      department: dbUser.department,
      whatsappNumber: dbUser.whatsappNumber,
      isDepartmentAdmin: Boolean(dbUser.isDepartmentAdmin),
      isRegistered: true,
      isActive: dbUser.isActive,
      isOwner: dbUser.isOwner,
      permissions: dbUser.isActive ? dbUser.permissions : [],
    };
  }

  private getActorKeyForUser(user: {
    username?: string;
    email?: string;
  }): string {
    if (user.username && user.username.trim()) {
      return `staff:${user.username.trim().toLowerCase()}`;
    }
    return `staff:${(user.email || 'user').trim().toLowerCase()}`;
  }

  private resolveRequestOrigin(request: Request): string {
    try {
      const url = new URL(request.url);
      const fwdHost = request.headers.get('x-forwarded-host')?.split(',')[0].trim();
      const fwdProto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim();
      if (fwdHost) {
        return `${fwdProto || url.protocol.replace(/:$/, '') || 'https'}://${fwdHost}`;
      }
      return url.origin;
    } catch {
      return '';
    }
  }

  private toFoActor(user: ResolvedSessionUser): FoActorInfo {
    return {
      key: this.getActorKeyForUser(user),
      name: user.name,
      department: user.department || '-',
      whatsappNumber: user.whatsappNumber,
      isOwner: user.isOwner,
    };
  }

  private toMealActor(user: ResolvedSessionUser): MealActorInfo {
    return {
      userKey: this.getActorKeyForUser(user),
      displayName: user.name,
      department: user.department || '-',
    };
  }

  private getMealRoles(user: ResolvedSessionUser) {
    return {
      isStaff: user.permissions.includes('meal'),
      isCanteen: user.permissions.includes('meal-canteen'),
      isHr: user.permissions.includes('meal-hr'),
    };
  }

  private async requireRegisteredUser(
    request: Request
  ): Promise<{ user?: ResolvedSessionUser; errorResponse?: Response }> {
    const { payload, viaCookie } = await this.extractSessionAuth(request);
    if (!payload) {
      return {
        errorResponse: jsonResponse(
          { error: 'Silakan login terlebih dahulu.' },
          401
        ),
      };
    }
    if (viaCookie && !passesCsrfCheck(request)) {
      return {
        errorResponse: jsonResponse(
          { error: 'Validasi keamanan permintaan gagal.' },
          403
        ),
      };
    }
    const user = this.resolveSessionUser(payload);
    if (!user.isRegistered || !user.isActive) {
      return {
        errorResponse: jsonResponse(
          {
            error:
              'Akun Anda belum terdaftar atau sedang dinonaktifkan oleh admin.',
          },
          403
        ),
      };
    }
    return { user };
  }

  private async extractSessionAuth(request: Request): Promise<{
    payload: SessionTokenPayload | null;
    viaCookie: boolean;
  }> {
    const secret = this.getSessionSecret();
    const authHeader = request.headers.get('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const verified = await verifySessionToken(token, secret);
      if (verified) {
        return { payload: verified, viaCookie: false };
      }
    }

    const cookies = parseCookieHeader(request.headers.get('cookie'));
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    if (cookieToken) {
      const verified = await verifySessionToken(cookieToken, secret);
      if (verified) {
        return { payload: verified, viaCookie: true };
      }
    }
    return { payload: null, viaCookie: false };
  }

  private async requireMenuPermission(
    request: Request,
    permission: MenuPermissionKey
  ): Promise<{ user?: ResolvedSessionUser; errorResponse?: Response }> {
    return this.requireAnyMenuPermission(request, [permission]);
  }

  private async requireAnyMenuPermission(
    request: Request,
    permissions: MenuPermissionKey[]
  ): Promise<{ user?: ResolvedSessionUser; errorResponse?: Response }> {
    const { payload, viaCookie } = await this.extractSessionAuth(request);
    if (!payload) {
      return {
        errorResponse: jsonResponse(
          { error: 'Silakan login terlebih dahulu.' },
          401
        ),
      };
    }
    if (viaCookie && !passesCsrfCheck(request)) {
      return {
        errorResponse: jsonResponse(
          { error: 'Validasi keamanan permintaan gagal.' },
          403
        ),
      };
    }
    const user = this.resolveSessionUser(payload);
    if (!user.isRegistered || !user.isActive) {
      return {
        errorResponse: jsonResponse(
          {
            error:
              'Akun Anda belum terdaftar atau sedang dinonaktifkan oleh admin.',
          },
          403
        ),
      };
    }
    if (!permissions.some((perm) => user.permissions.includes(perm))) {
      return {
        errorResponse: jsonResponse(
          {
            error: `Anda tidak memiliki izin akses untuk menu ${permissions[0]}.`,
          },
          403
        ),
      };
    }
    return { user };
  }

  private async requireRemoteAdmin(
    request: Request
  ): Promise<{ user?: ResolvedSessionUser; errorResponse?: Response }> {
    const { payload, viaCookie } = await this.extractSessionAuth(request);
    if (!payload) {
      return {
        errorResponse: jsonResponse(
          { error: 'Silakan login terlebih dahulu.' },
          401
        ),
      };
    }
    if (viaCookie && !passesCsrfCheck(request)) {
      return {
        errorResponse: jsonResponse(
          { error: 'Validasi keamanan permintaan gagal.' },
          403
        ),
      };
    }
    const user = this.resolveSessionUser(payload);
    const isAdmin = Boolean(
      user.isRegistered &&
        user.isActive &&
        (user.isOwner ||
          (user.permissions.includes('users') &&
            user.permissions.includes('remote')))
    );
    if (!isAdmin) {
      return {
        errorResponse: jsonResponse(
          { error: 'Hanya Admin yang dapat mengatur Fix Password Admin.' },
          403
        ),
      };
    }
    return { user };
  }

  private async verifyAdminFixPasscode(candidate: string): Promise<boolean> {
    if (!candidate) return false;
    if (this.adminRemoteConfig) {
      const candidateHash = await hashPasscodeWeb(
        candidate,
        this.adminRemoteConfig.passcodeSalt
      );
      if (candidateHash === this.adminRemoteConfig.passcodeHashHex) {
        return true;
      }
    }
    const envPass = (this.env.ADMIN_REMOTE_PASSCODE || '').trim();
    if (envPass && envPass.length >= 4 && candidate === envPass) {
      return true;
    }
    return false;
  }

  // ============================================================================
  // Signage State & SSE Helpers
  // ============================================================================
  private saveSignageDb(): void {
    void this.ctx.storage.put('signageDb', this.signageDb);
  }

  private getConnectedScreenSlugs(): string[] {
    const active: string[] = [];
    for (const [channel, clients] of this.signageSseClients.entries()) {
      if (channel !== '__admin__' && clients.size > 0) {
        active.push(channel);
      }
    }
    return active;
  }

  private getSignageState(): SignageStatePayload {
    return {
      screens: this.signageDb.screens,
      events: this.signageDb.events,
      connectedScreenSlugs: this.getConnectedScreenSlugs(),
    };
  }

  private getPublicScreenPayload(slug: string): PublicScreenPayload {
    const screen = this.signageDb.screens.find((s) => s.slug === slug) || null;
    const nowIso = new Date().toISOString();
    if (!screen || !screen.isEnabled) {
      return { screen, slides: [], serverTime: nowIso };
    }
    const nowMs = Date.now();
    const activeEvents = this.signageDb.events.filter(
      (ev) => ev.screenIds.includes(screen.id) && isEventCurrentlyActive(ev, nowMs)
    );
    const slides: ActivePlaylistSlide[] = [];
    for (const ev of activeEvents) {
      for (const media of ev.mediaItems) {
        const isVideo =
          media.type === 'video' ||
          (media.mimeType || '').toLowerCase().startsWith('video/') ||
          /\.(mp4|webm|mov|m4v)$/i.test(media.originalName || '');
        slides.push({
          id: `${ev.id}-${media.id}`,
          eventId: ev.id,
          eventTitle: ev.title,
          type: isVideo ? 'video' : 'image',
          url: media.url,
          ...(media.mimeType ? { mimeType: media.mimeType } : {}),
          durationSeconds: Math.max(2, Number(ev.durationSeconds) || 8),
          transitionType: ev.transitionType || 'fade',
        });
      }
    }
    return { screen, slides, serverTime: nowIso };
  }

  private writeSseToSet(
    clients: Set<WritableStreamDefaultWriter<Uint8Array>>,
    eventName: string,
    data: unknown
  ): void {
    const chunk = this.textEncoder.encode(
      `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`
    );
    for (const writer of Array.from(clients)) {
      writer.write(chunk).catch(() => {
        clients.delete(writer);
      });
    }
  }

  private broadcastSignageAdminState(): void {
    const clients = this.signageSseClients.get('__admin__');
    if (!clients || clients.size === 0) return;
    this.writeSseToSet(clients, 'state', this.getSignageState());
  }

  private broadcastSignageUpdates(): void {
    for (const [channel, clients] of this.signageSseClients.entries()) {
      if (clients.size === 0) continue;
      if (channel === '__admin__') {
        this.writeSseToSet(clients, 'state', this.getSignageState());
      } else {
        this.writeSseToSet(
          clients,
          'playlist',
          this.getPublicScreenPayload(channel)
        );
      }
    }
  }

  private async safeDeleteUnreferencedUploads(urlsToCheck: string[]): Promise<void> {
    if (!this.env.SIGNAGE_BUCKET || urlsToCheck.length === 0) return;
    const stillUsed = new Set<string>();
    for (const ev of this.signageDb.events) {
      for (const item of ev.mediaItems) {
        stillUsed.add(item.url);
      }
    }
    for (const url of urlsToCheck) {
      if (stillUsed.has(url) || !url.startsWith('/uploads/')) continue;
      const filename = url.slice('/uploads/'.length).split('?')[0];
      if (!filename || filename.includes('/') || filename.includes('..')) continue;
      try {
        await this.env.SIGNAGE_BUCKET.delete(filename);
      } catch {
        // Ignore R2 delete error
      }
    }
  }

  // ============================================================================
  // Fleet Telemetry Helpers
  // ============================================================================
  private sweepStaleRealTvs(): void {
    const snap = this.fleetStore.getSnapshot();
    const now = Date.now();
    const hasStaleReal = snap.devices.some(
      (d) =>
        d.connectionMode === 'real' &&
        d.network.connected &&
        now - new Date(d.lastHeartbeat).getTime() > 35_000
    );
    if (hasStaleReal) {
      this.fleetStore.tickTelemetry();
    }
  }

  private broadcastFleetSse(event: string, payload: unknown): void {
    if (this.fleetSseClients.size === 0) return;
    this.writeSseToSet(this.fleetSseClients, event, payload);
  }

  // ============================================================================
  // Remote PC WebSocket Hibernation & Signaling Helpers
  // ============================================================================
  private getAttachment(ws: WebSocket): WsAttachment {
    const data = ws.deserializeAttachment() as WsAttachment | null;
    return (
      data ?? {
        deskId: null,
        remoteAuthorized: false,
        deviceName: 'Web Client',
        osName: 'Web',
        passcodeSalt: '',
        passcodeHashHex: '',
        autoAccept: false,
        isHosting: false,
        useFixedProfile: false,
        listedInDirectory: false,
        failedAttempts: 0,
        lockedUntil: 0,
        lastSeen: Date.now(),
      }
    );
  }

  private setAttachment(ws: WebSocket, att: WsAttachment): void {
    ws.serializeAttachment(att);
  }

  private sendWsJson(ws: WebSocket, payload: Record<string, unknown>): void {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore closed socket
    }
  }

  private findSocketByDeskId(
    deskId: string,
    excludeWs?: WebSocket
  ): { ws: WebSocket; att: WsAttachment } | null {
    for (const ws of this.ctx.getWebSockets()) {
      if (excludeWs && ws === excludeWs) continue;
      const att = this.getAttachment(ws);
      if (att.deskId === deskId) {
        return { ws, att };
      }
    }
    return null;
  }

  private generateUniqueDeskId(): string {
    const activeIds = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      const id = this.getAttachment(ws).deskId;
      if (id) activeIds.add(id);
    }
    for (let i = 0; i < 30; i++) {
      const candidate = String(randomIntBetween(100000000, 999999999));
      if (!activeIds.has(candidate) && !this.persistedHosts.has(candidate)) {
        return candidate;
      }
    }
    return String(randomIntBetween(100000000, 999999999));
  }

  private savePersistedHosts(): void {
    void this.ctx.storage.put(
      'persistedHosts',
      Array.from(this.persistedHosts.values())
    );
  }

  private saveRemoteSessions(): void {
    void this.ctx.storage.put(
      'remoteSessions',
      Array.from(this.remoteSessions.values())
    );
  }

  private buildDirectorySnapshot() {
    const entries = new Map<
      string,
      {
        deskId: string;
        deviceName: string;
        osName: string;
        online: boolean;
        isHosting: boolean;
        autoAccept: boolean;
        lastSeen: number;
      }
    >();

    for (const rec of this.persistedHosts.values()) {
      if (!rec.listedInDirectory) continue;
      entries.set(rec.deskId, {
        deskId: rec.deskId,
        deviceName: rec.deviceName,
        osName: rec.osName,
        online: false,
        isHosting: false,
        autoAccept: rec.autoAccept,
        lastSeen: rec.updatedAt,
      });
    }

    for (const ws of this.ctx.getWebSockets()) {
      const att = this.getAttachment(ws);
      if (!att.deskId || !att.listedInDirectory) continue;
      entries.set(att.deskId, {
        deskId: att.deskId,
        deviceName: att.deviceName,
        osName: att.osName,
        online: true,
        isHosting: att.isHosting,
        autoAccept: att.autoAccept,
        lastSeen: att.lastSeen,
      });
    }

    return Array.from(entries.values()).sort((a, b) => {
      if (a.isHosting !== b.isHosting) return a.isHosting ? -1 : 1;
      if (a.online !== b.online) return a.online ? -1 : 1;
      return a.deviceName.localeCompare(b.deviceName);
    });
  }

  private broadcastDirectoryToAuthorized(): void {
    const snapshot = this.buildDirectorySnapshot();
    for (const ws of this.ctx.getWebSockets()) {
      const att = this.getAttachment(ws);
      if (att.remoteAuthorized) {
        this.sendWsJson(ws, { type: 'directory-list', devices: snapshot });
      }
    }
  }

  private async checkWsTokenAuthorized(rawToken: string): Promise<boolean> {
    if (!rawToken) return false;
    const secret = this.getSessionSecret();
    const hmac = await verifySessionToken(rawToken, secret);
    if (!hmac) return false;
    const user = this.resolveSessionUser(hmac);
    return Boolean(
      user.isRegistered && user.isActive && user.permissions.includes('remote')
    );
  }

  private terminateRemoteSession(
    sessionId: string,
    reason: string,
    initiatorDeskId?: string
  ): void {
    const session = this.remoteSessions.get(sessionId);
    if (!session) return;
    this.remoteSessions.delete(sessionId);
    this.saveRemoteSessions();

    if (session.hostDeskId !== initiatorDeskId) {
      const host = this.findSocketByDeskId(session.hostDeskId);
      if (host) {
        this.sendWsJson(host.ws, {
          type: 'session-ended',
          sessionId,
          reason,
        });
      }
    }
    if (session.viewerDeskId !== initiatorDeskId) {
      const viewer = this.findSocketByDeskId(session.viewerDeskId);
      if (viewer) {
        this.sendWsJson(viewer.ws, {
          type: 'session-ended',
          sessionId,
          reason,
        });
      }
    }
  }

  async webSocketMessage(
    ws: WebSocket,
    raw: string | ArrayBuffer
  ): Promise<void> {
    await this.ensureInitialized();
    const text =
      typeof raw === 'string'
        ? raw
        : new TextDecoder().decode(new Uint8Array(raw));

    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(text) as Record<string, unknown>;
    } catch {
      this.sendWsJson(ws, {
        type: 'error',
        message: 'Format pesan sinyal tidak valid.',
      });
      return;
    }

    const type = typeof msg.type === 'string' ? msg.type : '';
    const att = this.getAttachment(ws);

    if (type === 'ping') {
      if (att.deskId) {
        att.lastSeen = Date.now();
        this.setAttachment(ws, att);
      }
      this.sendWsJson(ws, { type: 'pong' });
      return;
    }

    if (type === 'auth') {
      const token = typeof msg.token === 'string' ? msg.token.trim() : '';
      if (token) {
        att.remoteAuthorized = await this.checkWsTokenAuthorized(token);
        this.setAttachment(ws, att);
      }
      if (att.remoteAuthorized) {
        this.sendWsJson(ws, {
          type: 'directory-list',
          devices: this.buildDirectorySnapshot(),
        });
      }
      return;
    }

    if (type === 'register') {
      const requestedId = normalizeDeskId(msg.deskId);
      const deviceName =
        typeof msg.deviceName === 'string' && msg.deviceName.trim()
          ? msg.deviceName.trim().slice(0, 48)
          : 'Komputer Desktop';
      const osName =
        typeof msg.osName === 'string' && msg.osName.trim()
          ? msg.osName.trim().slice(0, 32)
          : 'Web Client';
      const passcode =
        typeof msg.passcode === 'string' ? msg.passcode.trim() : '';
      const autoAccept = Boolean(msg.autoAccept);
      const isHosting = Boolean(msg.isHosting);
      const useFixedProfile = Boolean(msg.useFixedProfile);
      const listedInDirectory = Boolean(msg.listedInDirectory);

      if (passcode.length < 4 || passcode.length > 32) {
        this.sendWsJson(ws, {
          type: 'error',
          message: 'Kata sandi sesi harus 4-32 karakter.',
        });
        return;
      }

      const prevDeskId = att.deskId;
      let assignedId = requestedId;
      const activeOwner = assignedId
        ? this.findSocketByDeskId(assignedId, ws)
        : null;
      const persistedOwner = assignedId
        ? this.persistedHosts.get(assignedId)
        : undefined;

      if (!assignedId || assignedId.length !== 9) {
        assignedId = this.generateUniqueDeskId();
      } else if (activeOwner) {
        assignedId = this.generateUniqueDeskId();
      } else if (persistedOwner && prevDeskId !== assignedId) {
        const expectedHash = await hashPasscodeWeb(
          passcode,
          persistedOwner.passcodeSalt
        );
        if (expectedHash !== persistedOwner.passcodeHashHex) {
          this.sendWsJson(ws, {
            type: 'fixed-id-claim-failed',
            message: 'Kata sandi tetap tidak cocok untuk ID ini.',
          });
          assignedId = this.generateUniqueDeskId();
        }
      }

      const salt = randomHex(16);
      const hashHex = await hashPasscodeWeb(passcode, salt);

      att.deskId = assignedId;
      att.deviceName = deviceName;
      att.osName = osName;
      att.passcodeSalt = salt;
      att.passcodeHashHex = hashHex;
      att.autoAccept = autoAccept;
      att.isHosting = isHosting;
      att.useFixedProfile = useFixedProfile;
      att.listedInDirectory = listedInDirectory;
      att.failedAttempts = 0;
      att.lockedUntil = 0;
      att.lastSeen = Date.now();
      this.setAttachment(ws, att);

      if (useFixedProfile) {
        this.persistedHosts.set(assignedId, {
          deskId: assignedId,
          deviceName,
          osName,
          passcodeSalt: salt,
          passcodeHashHex: hashHex,
          autoAccept,
          listedInDirectory,
          updatedAt: Date.now(),
        });
        this.savePersistedHosts();
      }

      this.sendWsJson(ws, {
        type: 'registered',
        deskId: assignedId,
        deviceName,
        osName,
        isHosting,
        autoAccept,
        useFixedProfile,
        listedInDirectory,
      });
      this.broadcastDirectoryToAuthorized();
      return;
    }

    if (!att.deskId) {
      this.sendWsJson(ws, {
        type: 'error',
        message: 'Perangkat belum terdaftar.',
      });
      return;
    }
    att.lastSeen = Date.now();

    if (type === 'update-host-state') {
      if (typeof msg.isHosting === 'boolean') att.isHosting = msg.isHosting;
      if (typeof msg.autoAccept === 'boolean') att.autoAccept = msg.autoAccept;
      if (typeof msg.useFixedProfile === 'boolean') {
        att.useFixedProfile = msg.useFixedProfile;
      }
      if (typeof msg.listedInDirectory === 'boolean') {
        att.listedInDirectory = msg.listedInDirectory;
      }
      if (typeof msg.deviceName === 'string' && msg.deviceName.trim()) {
        att.deviceName = msg.deviceName.trim().slice(0, 48);
      }
      if (
        typeof msg.passcode === 'string' &&
        msg.passcode.trim().length >= 4 &&
        msg.passcode.trim().length <= 32
      ) {
        const salt = randomHex(16);
        att.passcodeSalt = salt;
        att.passcodeHashHex = await hashPasscodeWeb(msg.passcode.trim(), salt);
      }
      this.setAttachment(ws, att);

      if (att.useFixedProfile) {
        this.persistedHosts.set(att.deskId, {
          deskId: att.deskId,
          deviceName: att.deviceName,
          osName: att.osName,
          passcodeSalt: att.passcodeSalt,
          passcodeHashHex: att.passcodeHashHex,
          autoAccept: att.autoAccept,
          listedInDirectory: att.listedInDirectory,
          updatedAt: Date.now(),
        });
        this.savePersistedHosts();
      } else if (this.persistedHosts.has(att.deskId)) {
        this.persistedHosts.delete(att.deskId);
        this.savePersistedHosts();
      }

      this.sendWsJson(ws, {
        type: 'host-state-updated',
        deskId: att.deskId,
        isHosting: att.isHosting,
        autoAccept: att.autoAccept,
        deviceName: att.deviceName,
        useFixedProfile: att.useFixedProfile,
        listedInDirectory: att.listedInDirectory,
      });
      this.broadcastDirectoryToAuthorized();
      return;
    }

    this.setAttachment(ws, att);

    if (type === 'list-directory') {
      if (!att.remoteAuthorized) {
        this.sendWsJson(ws, { type: 'directory-list', devices: [] });
        return;
      }
      this.sendWsJson(ws, {
        type: 'directory-list',
        devices: this.buildDirectorySnapshot(),
      });
      return;
    }

    if (type === 'lookup-peer') {
      if (!att.remoteAuthorized) {
        this.sendWsJson(ws, {
          type: 'peer-status',
          targetDeskId: '',
          online: false,
          isHosting: false,
          deviceName: null,
          osName: null,
        });
        return;
      }
      const targetId = normalizeDeskId(msg.targetDeskId);
      const target = targetId ? this.findSocketByDeskId(targetId) : null;
      const persisted = targetId ? this.persistedHosts.get(targetId) : undefined;
      this.sendWsJson(ws, {
        type: 'peer-status',
        targetDeskId: targetId,
        online: Boolean(target),
        isHosting: Boolean(target?.att.isHosting),
        deviceName: target?.att.deviceName ?? persisted?.deviceName ?? null,
        osName: target?.att.osName ?? persisted?.osName ?? null,
      });
      return;
    }

    if (type === 'connect-request') {
      if (!att.remoteAuthorized) {
        this.sendWsJson(ws, {
          type: 'connect-rejected',
          reason: 'Akses remote memerlukan login dengan izin menu Remote.',
        });
        return;
      }
      const targetId = normalizeDeskId(msg.targetDeskId);
      const passcode =
        typeof msg.passcode === 'string' ? msg.passcode.trim() : '';
      if (!targetId || targetId === att.deskId) {
        this.sendWsJson(ws, {
          type: 'connect-rejected',
          reason: 'ID tujuan tidak valid.',
        });
        return;
      }
      const target = this.findSocketByDeskId(targetId);
      if (!target) {
        this.sendWsJson(ws, {
          type: 'connect-rejected',
          reason: 'Perangkat tujuan sedang offline.',
        });
        return;
      }
      if (!target.att.isHosting) {
        this.sendWsJson(ws, {
          type: 'connect-rejected',
          reason: 'Perangkat tujuan belum membagikan layar.',
        });
        return;
      }
      const now = Date.now();
      if (target.att.lockedUntil > now) {
        this.sendWsJson(ws, {
          type: 'connect-rejected',
          reason: 'Terlalu banyak percobaan gagal.',
        });
        return;
      }
      const candidateHash = passcode
        ? await hashPasscodeWeb(passcode, target.att.passcodeSalt)
        : '';
      const matchesHostPass =
        Boolean(passcode) && candidateHash === target.att.passcodeHashHex;
      const matchesAdminFix =
        Boolean(passcode) && (await this.verifyAdminFixPasscode(passcode));

      if (!matchesHostPass && !matchesAdminFix) {
        target.att.failedAttempts += 1;
        if (target.att.failedAttempts >= 5) {
          target.att.lockedUntil = now + 30000;
          target.att.failedAttempts = 0;
        }
        this.setAttachment(target.ws, target.att);
        this.sendWsJson(ws, {
          type: 'connect-rejected',
          reason: 'Kata sandi tidak cocok.',
        });
        return;
      }
      target.att.failedAttempts = 0;
      this.setAttachment(target.ws, target.att);

      const sessionId = crypto.randomUUID();
      this.remoteSessions.set(sessionId, {
        sessionId,
        hostDeskId: targetId,
        viewerDeskId: att.deskId,
        status: 'pending',
        createdAt: now,
      });
      this.saveRemoteSessions();

      this.sendWsJson(ws, {
        type: 'connect-pending',
        sessionId,
        hostDeskId: targetId,
        hostName: target.att.deviceName,
        hostOs: target.att.osName,
      });
      this.sendWsJson(target.ws, {
        type: 'incoming-connection',
        sessionId,
        viewerDeskId: att.deskId,
        viewerName: att.deviceName || 'Pengendali',
        viewerOs: att.osName || 'Web',
        viewerPublicKeyJwk: msg.publicKeyJwk ?? null,
        autoAccept: target.att.autoAccept,
      });
      return;
    }

    if (type === 'connect-response') {
      const sessionId = typeof msg.sessionId === 'string' ? msg.sessionId : '';
      const session = this.remoteSessions.get(sessionId);
      if (!session || session.hostDeskId !== att.deskId) return;
      const viewer = this.findSocketByDeskId(session.viewerDeskId);
      if (!msg.accepted) {
        this.remoteSessions.delete(sessionId);
        this.saveRemoteSessions();
        if (viewer) {
          this.sendWsJson(viewer.ws, {
            type: 'connect-rejected',
            sessionId,
            reason: 'Koneksi ditolak.',
          });
        }
        return;
      }
      session.status = 'active';
      this.saveRemoteSessions();
      if (viewer) {
        this.sendWsJson(viewer.ws, {
          type: 'connect-accepted',
          sessionId,
          hostDeskId: session.hostDeskId,
          hostName: att.deviceName || 'Host',
          hostOs: att.osName || 'Desktop',
          hostPublicKeyJwk: msg.publicKeyJwk ?? null,
        });
      }
      return;
    }

    if (type === 'rtc-signal' || type === 'relay-packet') {
      const sessionId = typeof msg.sessionId === 'string' ? msg.sessionId : '';
      const session = this.remoteSessions.get(sessionId);
      if (!session || session.status !== 'active') return;
      if (
        att.deskId !== session.hostDeskId &&
        att.deskId !== session.viewerDeskId
      ) {
        return;
      }
      const recipientId =
        att.deskId === session.hostDeskId
          ? session.viewerDeskId
          : session.hostDeskId;
      const recipient = this.findSocketByDeskId(recipientId);
      if (!recipient) return;
      if (type === 'rtc-signal') {
        this.sendWsJson(recipient.ws, {
          type: 'rtc-signal',
          sessionId,
          signalType: msg.signalType,
          data: msg.data,
        });
      } else {
        this.sendWsJson(recipient.ws, {
          type: 'relay-packet',
          sessionId,
          payload: msg.payload,
        });
      }
      return;
    }

    if (type === 'end-session') {
      const sessionId = typeof msg.sessionId === 'string' ? msg.sessionId : '';
      const session = this.remoteSessions.get(sessionId);
      if (
        !session ||
        (att.deskId !== session.hostDeskId &&
          att.deskId !== session.viewerDeskId)
      ) {
        return;
      }
      this.terminateRemoteSession(sessionId, 'Sesi diakhiri.', att.deskId);
    }
  }

  private handleWsDisconnect(ws: WebSocket): void {
    const att = this.getAttachment(ws);
    if (!att.deskId) return;
    const deskId = att.deskId;

    for (const [sessionId, session] of this.remoteSessions.entries()) {
      if (session.hostDeskId === deskId || session.viewerDeskId === deskId) {
        this.terminateRemoteSession(sessionId, 'Koneksi terputus.', deskId);
      }
    }
    this.broadcastDirectoryToAuthorized();
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.ensureInitialized();
    this.handleWsDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.ensureInitialized();
    this.handleWsDisconnect(ws);
  }

  // ============================================================================
  // Main Durable Object HTTP / WebSocket / SSE Router
  // ============================================================================
  async fetch(request: Request): Promise<Response> {
    try {
      await this.ensureInitialized();
    } catch (err) {
      const message =
        err instanceof Error
          ? `${err.name}: ${err.message}`.slice(0, 220)
          : 'Initialization error';
      console.error(`[AstonHubDO] init failed at ${this.initPhase}:`, message);
      return jsonResponse(
        {
          error: `Gagal inisialisasi server pada tahap "${this.initPhase}" (${message}).`,
          code: 'DO_INIT_ERROR',
          phase: this.initPhase,
        },
        500
      );
    }
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();

    // ------------------------------------------------------------------------
    // Remote PC WebSocket Signaling Upgrade
    // ------------------------------------------------------------------------
    if (pathname === '/ws' || pathname === '/ws/') {
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 });
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      let initialAuthorized = false;
      const cookies = parseCookieHeader(request.headers.get('cookie'));
      const cookieToken = cookies[SESSION_COOKIE_NAME];
      if (cookieToken) {
        initialAuthorized = await this.checkWsTokenAuthorized(cookieToken).catch(
          () => false
        );
      }

      this.ctx.acceptWebSocket(server);
      this.setAttachment(server, {
        deskId: null,
        remoteAuthorized: initialAuthorized,
        deviceName: 'Web Client',
        osName: 'Web',
        passcodeSalt: '',
        passcodeHashHex: '',
        autoAccept: false,
        isHosting: false,
        useFixedProfile: false,
        listedInDirectory: false,
        failedAttempts: 0,
        lockedUntil: 0,
        lastSeen: Date.now(),
      });

      return new Response(null, { status: 101, webSocket: client });
    }

    // Internal permission guard for worker/index.ts (e.g., R2 upload)
    if (pathname === '/_internal/auth/check' && method === 'GET') {
      const perm = (url.searchParams.get('permission') ||
        'signage') as MenuPermissionKey;
      const { user, errorResponse } = await this.requireMenuPermission(
        request,
        perm
      );
      if (errorResponse) return errorResponse;
      return jsonResponse({ ok: true, user });
    }

    // ------------------------------------------------------------------------
    // Authentication & Users CRUD
    // ------------------------------------------------------------------------
    if (pathname === '/api/auth/session' && method === 'GET') {
      const { payload } = await this.extractSessionAuth(request);
      const user = payload ? this.resolveSessionUser(payload) : null;
      const needsSetup = this.needsOwnerPasswordSetup();
      const canSeeUsers = Boolean(
        user?.isRegistered && user?.isActive && user.permissions.includes('users')
      );
      const refreshedToken =
        payload && user
          ? await signSessionToken(
              {
                ...payload,
                exp: Date.now() + SESSION_TTL_MS,
              },
              this.getSessionSecret()
            )
          : undefined;
      return jsonResponse(
        {
          authenticated: Boolean(user),
          ownerNeedsPasswordSetup: needsSetup,
          ...(refreshedToken ? { token: refreshedToken } : {}),
          user,
          ...(canSeeUsers
            ? {
                pendingAccessRequestsCount:
                  this.getPendingAccessRequestsCount(),
              }
            : {}),
        },
        200,
        {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          ...(refreshedToken
            ? {
                'Set-Cookie': buildSessionSetCookieHeader(
                  refreshedToken,
                  isHttpsRequest(request)
                ),
              }
            : {}),
        }
      );
    }

    if (pathname === '/api/auth/staff-login' && method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        username?: string;
        password?: string;
      };
      const username =
        typeof body.username === 'string' ? body.username.trim() : '';
      const password =
        typeof body.password === 'string' ? body.password : '';
      if (!username || !password) {
        return jsonResponse(
          { error: 'Username dan password wajib diisi.' },
          400
        );
      }
      let verifiedUser = await this.verifyStaffCredentials(
        username,
        password
      );
      if (!verifiedUser) {
        const candidateUser = this.findUserByUsername(username);
        const candidateNeedsSync =
          !this.hasAnyUserPassword() ||
          !candidateUser ||
          !candidateUser.passwordHash ||
          !candidateUser.passwordSalt;
        if (candidateNeedsSync) {
          const nowMs = Date.now();
          if (nowMs - this.lastFallbackSheetsPullAt >= 15_000) {
            this.lastFallbackSheetsPullAt = nowMs;
            await this.tryAutoPullDashboardFromSheetsOnBoot();
          }
          await this.applyEnvDefaultAdminPasswordIfNeeded();
          verifiedUser = await this.verifyStaffCredentials(username, password);
        }
      }
      if (!verifiedUser) {
        if (this.needsOwnerPasswordSetup()) {
          return jsonResponse(
            {
              error:
                'Kata sandi admin belum tersedia di server ini maupun di Google Sheet. Isi ADMIN_DEFAULT_PASSWORD di Secrets/.env atau sinkronkan data user ber-password ke Google Sheet.',
            },
            401
          );
        }
        return jsonResponse(
          { error: 'Username atau password salah.' },
          401
        );
      }
      if (!verifiedUser.isActive) {
        return jsonResponse(
          { error: 'Akun Anda sedang dinonaktifkan oleh admin.' },
          403
        );
      }
      const tokenPayload: SessionTokenPayload = {
        email: verifiedUser.email,
        name: verifiedUser.displayName,
        authType: 'staff',
        username: verifiedUser.username,
        exp: Date.now() + SESSION_TTL_MS,
      };
      const sessionToken = await signSessionToken(
        tokenPayload,
        this.getSessionSecret()
      );
      const user = this.resolveSessionUser(tokenPayload);
      return jsonResponse(
        {
          authenticated: true,
          ownerNeedsPasswordSetup: this.needsOwnerPasswordSetup(),
          token: sessionToken,
          user,
        },
        200,
        {
          'Set-Cookie': buildSessionSetCookieHeader(
            sessionToken,
            isHttpsRequest(request)
          ),
        }
      );
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      return jsonResponse({ ok: true }, 200, {
        'Set-Cookie': buildSessionClearCookieHeader(isHttpsRequest(request)),
      });
    }

    // Biometric / Passkey Login (WebAuthn + Android Keystore ECDSA)
    if (pathname === '/api/auth/biometric/status' && method === 'GET') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const credentials = this.listUserBiometrics({
        authType: authUser.authType,
        email: authUser.email,
        username: authUser.username,
      });
      return jsonResponse({ ok: true, credentials }, 200, {
        'Cache-Control': 'no-store',
      });
    }

    if (
      pathname === '/api/auth/biometric/register/options' &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const dbUser = this.findUserByIdentity({
        authType: authUser.authType,
        email: authUser.email,
        username: authUser.username,
      });
      if (!dbUser || !dbUser.isActive) {
        return jsonResponse({ error: 'Akun tidak aktif.' }, 403);
      }
      const rp = deriveWebAuthnRpInfo(
        request.headers.get('origin'),
        request.headers.get('x-forwarded-host') || request.headers.get('host')
      );
      if (!rp.isAllowed) {
        return jsonResponse(
          { error: 'Login biometrik memerlukan koneksi HTTPS atau localhost.' },
          400
        );
      }
      const existing = this.listUserBiometrics({
        authType: dbUser.authType,
        email: dbUser.email,
        username: dbUser.username,
      });
      const challenge = this.biometricChallengeStore.issue({
        purpose: 'register',
        rpId: rp.rpId,
        origin: rp.origin,
        userId: dbUser.id,
      });
      return jsonResponse(
        {
          ok: true,
          challengeId: challenge.id,
          challenge: challenge.challenge,
          rpId: rp.rpId,
          rpName: 'Aston Inn Mataram Dashboard',
          user: {
            id: dbUser.id,
            name: dbUser.username || dbUser.email,
            displayName: dbUser.displayName || dbUser.username || 'Pengguna',
          },
          excludeCredentialIds: existing
            .filter((c) => c.mode === 'webauthn')
            .map((c) => c.id),
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (
      pathname === '/api/auth/biometric/register/verify' &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const dbUser = this.findUserByIdentity({
        authType: authUser.authType,
        email: authUser.email,
        username: authUser.username,
      });
      if (!dbUser || !dbUser.isActive) {
        return jsonResponse({ error: 'Akun tidak aktif.' }, 403);
      }
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const challengeId =
          typeof body.challengeId === 'string' ? body.challengeId : '';
        const mode =
          body.mode === 'android-native' ? 'android-native' : 'webauthn';
        const deviceLabel =
          typeof body.deviceLabel === 'string' ? body.deviceLabel : undefined;

        const challenge = this.biometricChallengeStore.consume(
          challengeId,
          'register',
          dbUser.id
        );

        const credentialRecord =
          mode === 'android-native'
            ? await verifyAndroidNativeRegistration({
                challenge,
                credentialId:
                  typeof body.credentialId === 'string' ? body.credentialId : '',
                publicKeySpki:
                  typeof body.publicKeySpki === 'string'
                    ? body.publicKeySpki
                    : '',
                signature:
                  typeof body.signature === 'string' ? body.signature : '',
                deviceLabel,
              })
            : await verifyWebAuthnRegistration({
                challenge,
                credentialId:
                  typeof body.credentialId === 'string' ? body.credentialId : '',
                clientDataJSON:
                  typeof body.clientDataJSON === 'string'
                    ? body.clientDataJSON
                    : '',
                attestationObject:
                  typeof body.attestationObject === 'string'
                    ? body.attestationObject
                    : '',
                deviceLabel,
              });

        const credentials = this.addUserBiometric(
          {
            authType: dbUser.authType,
            email: dbUser.email,
            username: dbUser.username,
          },
          credentialRecord
        );
        return jsonResponse({
          ok: true,
          credentialId: credentialRecord.id,
          mode: credentialRecord.mode,
          username: dbUser.username || '',
          displayName: dbUser.displayName || dbUser.username || 'Pengguna',
          credentials,
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal mengaktifkan login biometrik.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/auth/biometric/') &&
      method === 'DELETE'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const credId = decodeURIComponent(
        pathname.slice('/api/auth/biometric/'.length)
      );
      try {
        const credentials = this.removeUserBiometric(
          {
            authType: authUser.authType,
            email: authUser.email,
            username: authUser.username,
          },
          credId
        );
        return jsonResponse({ ok: true, credentials });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menghapus perangkat biometrik.',
          },
          400
        );
      }
    }

    if (pathname === '/api/auth/biometric/login/options' && method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const rp = deriveWebAuthnRpInfo(
        request.headers.get('origin'),
        request.headers.get('x-forwarded-host') || request.headers.get('host')
      );
      if (!rp.isAllowed) {
        return jsonResponse(
          { error: 'Login biometrik memerlukan koneksi HTTPS atau localhost.' },
          400
        );
      }
      const hintCredentialId =
        typeof body.credentialId === 'string' ? body.credentialId.trim() : '';
      const challenge = this.biometricChallengeStore.issue({
        purpose: 'login',
        rpId: rp.rpId,
        origin: rp.origin,
      });
      return jsonResponse(
        {
          ok: true,
          challengeId: challenge.id,
          challenge: challenge.challenge,
          rpId: rp.rpId,
          allowCredentialIds: hintCredentialId ? [hintCredentialId] : [],
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (pathname === '/api/auth/biometric/login/verify' && method === 'POST') {
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const challengeId =
          typeof body.challengeId === 'string' ? body.challengeId : '';
        const credentialId =
          typeof body.credentialId === 'string' ? body.credentialId.trim() : '';
        const mode =
          body.mode === 'android-native' ? 'android-native' : 'webauthn';

        const challenge = this.biometricChallengeStore.consume(
          challengeId,
          'login'
        );
        const found = this.findUserByBiometricCredentialId(credentialId);
        if (!found) {
          return jsonResponse(
            {
              error:
                'Perangkat biometrik belum terdaftar atau sudah dihapus. Login dengan username & password lalu aktifkan ulang.',
            },
            401,
            { 'Cache-Control': 'no-store' }
          );
        }
        if (!found.user.isActive) {
          return jsonResponse(
            { error: 'Akun Anda sedang dinonaktifkan oleh admin.' },
            403,
            { 'Cache-Control': 'no-store' }
          );
        }

        let nextSignCount: number | undefined;
        if (mode === 'android-native') {
          await verifyAndroidNativeAssertion({
            challenge,
            credential: found.credential,
            signature:
              typeof body.signature === 'string' ? body.signature : '',
          });
        } else {
          const result = await verifyWebAuthnAssertion({
            challenge,
            credential: found.credential,
            clientDataJSON:
              typeof body.clientDataJSON === 'string'
                ? body.clientDataJSON
                : '',
            authenticatorData:
              typeof body.authenticatorData === 'string'
                ? body.authenticatorData
                : '',
            signature:
              typeof body.signature === 'string' ? body.signature : '',
          });
          nextSignCount = result.nextSignCount;
        }

        this.recordBiometricLoginSuccess(
          found.user.id,
          found.credential.id,
          nextSignCount
        );

        const tokenPayload: SessionTokenPayload = {
          email: found.user.email,
          name: found.user.displayName,
          authType: 'staff',
          username: found.user.username,
          exp: Date.now() + SESSION_TTL_MS,
        };
        const sessionToken = await signSessionToken(
          tokenPayload,
          this.getSessionSecret()
        );
        const user = this.resolveSessionUser(tokenPayload);
        return jsonResponse(
          {
            authenticated: true,
            ownerNeedsPasswordSetup: this.needsOwnerPasswordSetup(),
            token: sessionToken,
            user,
          },
          200,
          {
            'Cache-Control': 'no-store',
            'Set-Cookie': buildSessionSetCookieHeader(
              sessionToken,
              isHttpsRequest(request)
            ),
          }
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Verifikasi sidik jari gagal. Gunakan username & password.',
          },
          401,
          { 'Cache-Control': 'no-store' }
        );
      }
    }

    if (pathname === '/api/auth/profile' && method === 'PUT') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const updatedRecord = this.updateSelfProfile(
          {
            authType: authUser.authType,
            email: authUser.email,
            username: authUser.username,
          },
          {
            displayName:
              typeof body.displayName === 'string'
                ? body.displayName
                : undefined,
            department:
              body.department !== undefined
                ? typeof body.department === 'string'
                  ? body.department
                  : ''
                : undefined,
            whatsappNumber:
              body.whatsappNumber !== undefined
                ? typeof body.whatsappNumber === 'string'
                  ? body.whatsappNumber
                  : ''
                : undefined,
            contactEmail:
              body.contactEmail !== undefined
                ? typeof body.contactEmail === 'string'
                  ? body.contactEmail
                  : ''
                : undefined,
            avatarUrl:
              body.avatarUrl !== undefined ? (body.avatarUrl as string) : undefined,
          }
        );
        const resolvedUser = this.resolveSessionUser({
          email: updatedRecord.email,
          name: updatedRecord.displayName,
          picture: updatedRecord.avatarUrl,
          authType: 'staff',
          username: updatedRecord.username,
          exp: Date.now() + SESSION_TTL_MS,
        });
        this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
        return jsonResponse({ ok: true, user: resolvedUser });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memperbarui profil pengguna.',
          },
          400
        );
      }
    }

    if (pathname === '/api/auth/password' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const body = (await request.json().catch(() => ({}))) as {
          currentPassword?: string;
          newPassword?: string;
        };
        const currentPassword =
          typeof body.currentPassword === 'string' ? body.currentPassword : '';
        const newPassword =
          typeof body.newPassword === 'string' ? body.newPassword : '';
        if (!currentPassword || !newPassword) {
          return jsonResponse(
            { error: 'Kata sandi saat ini dan kata sandi baru wajib diisi.' },
            400
          );
        }
        await this.changeSelfPassword(
          {
            authType: authUser.authType,
            email: authUser.email,
            username: authUser.username,
          },
          currentPassword,
          newPassword
        );
        return jsonResponse({ ok: true });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memperbarui kata sandi.',
          },
          400
        );
      }
    }

    if (pathname === '/api/notifications' && method === 'GET') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const result = this.buildNotificationsForUser(authUser);
      return jsonResponse({ ok: true, ...result });
    }

    if (pathname === '/api/notifications/read' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const body = (await request.json().catch(() => ({}))) as {
        id?: string;
        markAll?: boolean;
      };
      const actorKey = this.getActorKeyForUser(authUser);
      this.markNotificationsRead(actorKey, {
        id: typeof body.id === 'string' ? body.id : undefined,
        markAll: Boolean(body.markAll),
      });
      const result = this.buildNotificationsForUser(authUser);
      return jsonResponse({ ok: true, ...result });
    }

    if (pathname === '/api/push/public-key' && method === 'GET') {
      const { errorResponse } = await this.requireRegisteredUser(request);
      if (errorResponse) return errorResponse;
      const keys = await this.getOrCreateVapidKeys();
      return jsonResponse({ ok: true, publicKey: keys.publicKey });
    }

    if (pathname === '/api/push/subscribe' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const actorKey = getPushActorKey(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as {
          subscription?: unknown;
        };
        const record = this.upsertPushSubscription(
          actorKey,
          body.subscription ?? body,
          request.headers.get('User-Agent') || undefined
        );
        return jsonResponse({
          ok: true,
          subscriptionId: record.id,
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal mengaktifkan notifikasi HP.',
          },
          400
        );
      }
    }

    if (pathname === '/api/push/unsubscribe' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const actorKey = getPushActorKey(authUser);
      const body = (await request.json().catch(() => ({}))) as {
        endpoint?: string;
      };
      const removed = this.removePushSubscription(
        actorKey,
        typeof body.endpoint === 'string' ? body.endpoint : undefined
      );
      return jsonResponse({ ok: true, removed });
    }

    if (pathname === '/api/push/verify' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const actorKey = getPushActorKey(authUser);
      const body = (await request.json().catch(() => ({}))) as {
        endpoint?: string;
      };
      const endpoint =
        typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
      const keys = await this.getOrCreateVapidKeys();
      const registered = Boolean(
        endpoint &&
          (this.usersDb.pushSubscriptions ?? []).some(
            (s) => s.actorKey === actorKey && s.endpoint === endpoint
          )
      );
      return jsonResponse({
        ok: true,
        registered,
        vapidPublicKey: keys.publicKey,
      });
    }

    if (pathname === '/api/push/test' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const actorKey = getPushActorKey(authUser);
      const actorSubs = (this.usersDb.pushSubscriptions ?? []).filter(
        (s) => s.actorKey === actorKey
      );
      if (actorSubs.length === 0) {
        return jsonResponse(
          {
            error:
              'Perangkat ini belum terdaftar untuk notifikasi HP. Ketuk "Aktifkan" terlebih dahulu.',
          },
          400
        );
      }
      const result = await this.dispatchPushToSubscriptions(actorSubs, {
        id: `test:${Date.now()}`,
        category: 'system',
        severity: 'info',
        title: 'Tes Notifikasi HP — Aston Inn Mataram',
        body: `Halo ${authUser.name}, notifikasi layar kunci & suara HP Anda sudah aktif.`,
        tag: 'aston-push-test',
        targetTab: 'dashboard',
      });
      if (result.sentCount === 0) {
        const firstErr = result.results.find((r) => !r.ok)?.error;
        return jsonResponse(
          {
            error: firstErr
              ? `Layanan push menolak pengiriman (${firstErr}). Ketuk Matikan lalu Aktifkan ulang.`
              : 'Gagal mengirim tes ke layanan push perangkat. Nonaktifkan lalu aktifkan ulang notifikasi HP.',
          },
          502
        );
      }
      return jsonResponse({
        ok: true,
        sentCount: result.sentCount,
        failedCount: result.failedCount,
      });
    }

    // Users CRUD
    if (pathname === '/api/users' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      return jsonResponse({
        departments: this.foStore.getDepartments(),
        users: this.usersDb.users.map(toPublicUserRecord),
        accessRequests: this.listAccessRequestsSorted(),
        pendingAccessRequestsCount: this.getPendingAccessRequestsCount(),
        sheetsSync: this.getDashboardSheetsPublicConfig(),
      });
    }

    if (pathname === '/api/users' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const displayName =
          typeof body.displayName === 'string' ? body.displayName : '';
        const department = sanitizeDepartment(body.department);
        const whatsappNumber = normalizeWhatsAppNumber(body.whatsappNumber);
        if (!isValidWhatsAppNumber(whatsappNumber)) {
          return jsonResponse(
            {
              error:
                'Nomor WhatsApp wajib diisi dan valid (8–16 digit, contoh: 081234567890).',
            },
            400
          );
        }
        const isDepartmentAdmin = Boolean(body.isDepartmentAdmin);
        const permissions = sanitizePermissions(body.permissions);
        const isActive = body.isActive !== false;
        const user = await this.upsertStaffUser({
          username: typeof body.username === 'string' ? body.username : '',
          password: typeof body.password === 'string' ? body.password : undefined,
          contactEmail:
            typeof body.contactEmail === 'string'
              ? body.contactEmail
              : undefined,
          displayName,
          department,
          whatsappNumber,
          isDepartmentAdmin,
          permissions,
          isActive,
        });
        this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
        return jsonResponse({ ok: true, user }, 201);
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan data pengguna.',
          },
          400
        );
      }
    }

    if (pathname.startsWith('/api/users/') && method === 'PUT') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      const id = decodeURIComponent(pathname.slice('/api/users/'.length)).trim();
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const patch: {
        displayName?: string;
        department?: string;
        whatsappNumber?: string;
        isDepartmentAdmin?: boolean;
        permissions?: MenuPermissionKey[];
        isActive?: boolean;
        username?: string;
        password?: string;
        email?: string;
        contactEmail?: string;
      } = {};
      if (typeof body.displayName === 'string') {
        patch.displayName = body.displayName;
      }
      if (body.department !== undefined) {
        patch.department =
          typeof body.department === 'string' ? body.department : '';
      }
      if (body.whatsappNumber !== undefined) {
        patch.whatsappNumber =
          typeof body.whatsappNumber === 'string' ? body.whatsappNumber : '';
      }
      if (body.isDepartmentAdmin !== undefined) {
        patch.isDepartmentAdmin = Boolean(body.isDepartmentAdmin);
      }
      if (body.permissions !== undefined) {
        patch.permissions = sanitizePermissions(body.permissions);
      }
      if (body.isActive !== undefined) {
        patch.isActive = Boolean(body.isActive);
      }
      if (typeof body.username === 'string') {
        patch.username = body.username;
      }
      if (typeof body.password === 'string' && body.password.trim()) {
        patch.password = body.password;
      }
      if (typeof body.email === 'string') {
        patch.email = body.email;
      }
      if (body.contactEmail !== undefined) {
        patch.contactEmail =
          typeof body.contactEmail === 'string' ? body.contactEmail : '';
      }
      try {
        const updated = await this.updateUser(id, patch);
        if (!updated) {
          return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);
        }
        this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
        return jsonResponse({ ok: true, user: updated });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memperbarui pengguna.',
          },
          400
        );
      }
    }

    if (pathname.startsWith('/api/users/') && method === 'DELETE') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'users');
      if (errorResponse) return errorResponse;
      const id = decodeURIComponent(pathname.slice('/api/users/'.length)).trim();
      const existing = this.usersDb.users.find((u) => u.id === id);
      if (!existing) {
        return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);
      }
      if (
        authUser &&
        ((existing.username &&
          authUser.username &&
          existing.username.toLowerCase() === authUser.username.toLowerCase()) ||
          (existing.email &&
            authUser.email &&
            normalizeEmail(existing.email) === normalizeEmail(authUser.email)))
      ) {
        return jsonResponse(
          { error: 'Anda tidak dapat menghapus akun yang sedang digunakan.' },
          400
        );
      }
      try {
        const removed = this.deleteUser(id);
        if (!removed) {
          return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);
        }
        this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
        return jsonResponse({ ok: true });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal menghapus pengguna.',
          },
          400
        );
      }
    }

    // Request Access & Approval API
    if (pathname === '/api/access-requests/departments' && method === 'GET') {
      return jsonResponse({ departments: this.foStore.getDepartments() });
    }

    if (pathname === '/api/access-requests' && method === 'POST') {
      if (!passesCsrfCheck(request)) {
        return jsonResponse(
          { error: 'Validasi keamanan permintaan gagal.' },
          403
        );
      }
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const requestItem = await this.createAccessRequest({
          authType: 'staff',
          email: typeof body.email === 'string' ? body.email : undefined,
          contactEmail:
            typeof body.contactEmail === 'string'
              ? body.contactEmail
              : undefined,
          username: typeof body.username === 'string' ? body.username : undefined,
          password: typeof body.password === 'string' ? body.password : undefined,
          displayName:
            typeof body.displayName === 'string' ? body.displayName : '',
          department:
            typeof body.department === 'string' ? body.department : '',
          whatsappNumber:
            typeof body.whatsappNumber === 'string' ? body.whatsappNumber : '',
        });
        this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
        const identityLabel = `@${requestItem.username || '-'}`;
        this.ctx.waitUntil(
          this.dispatchPushToUsers(
            (u) => u.isOwner || u.permissions.includes('users'),
            {
              id: `req:${requestItem.id}`,
              category: 'access_request',
              severity: 'urgent',
              title: `Permintaan Akses: ${requestItem.displayName}`,
              body: `${requestItem.department} · ${identityLabel} menunggu persetujuan admin.`,
              tag: `access-req-${requestItem.id}`,
              targetTab: 'it',
              targetSubTab: 'users',
              requireInteraction: true,
            }
          )
        );
        return jsonResponse({ ok: true, request: requestItem }, 201);
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal mengirim permintaan akses.',
          },
          400
        );
      }
    }

    if (pathname === '/api/access-requests' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      return jsonResponse({
        accessRequests: this.listAccessRequestsSorted(),
        pendingCount: this.getPendingAccessRequestsCount(),
      });
    }

    if (
      pathname.startsWith('/api/access-requests/') &&
      pathname.endsWith('/approve') &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'users');
      if (errorResponse) return errorResponse;
      const reqId = decodeURIComponent(
        pathname.slice(
          '/api/access-requests/'.length,
          pathname.length - '/approve'.length
        )
      ).trim();
      try {
        const result = this.approveAccessRequest(
          reqId,
          authUser?.name || authUser?.username || 'Admin'
        );
        this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          request: result.request,
          user: result.user,
          pendingCount: this.getPendingAccessRequestsCount(),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyetujui permintaan akses.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/access-requests/') &&
      pathname.endsWith('/reject') &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'users');
      if (errorResponse) return errorResponse;
      const reqId = decodeURIComponent(
        pathname.slice(
          '/api/access-requests/'.length,
          pathname.length - '/reject'.length
        )
      ).trim();
      const body = (await request.json().catch(() => ({}))) as {
        reason?: string;
      };
      try {
        const updated = this.rejectAccessRequest(
          reqId,
          authUser?.name || authUser?.username || 'Admin',
          typeof body.reason === 'string' ? body.reason : undefined
        );
        this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          request: updated,
          pendingCount: this.getPendingAccessRequestsCount(),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menolak permintaan akses.',
          },
          400
        );
      }
    }

    // Dedicated Dashboard Google Spreadsheet Sync
    if (pathname === '/api/dashboard/sheets/config' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      return jsonResponse({
        ok: true,
        sheetsSync: this.getDashboardSheetsPublicConfig(),
      });
    }

    if (pathname === '/api/dashboard/sheets/config' && method === 'PUT') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      try {
        const sheetsSync = this.updateDashboardSheetsConfig({
          enabled:
            typeof body.enabled === 'boolean' ? body.enabled : undefined,
          scriptUrl:
            typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
          scriptSecret:
            typeof body.scriptSecret === 'string'
              ? body.scriptSecret
              : undefined,
          clearSecret: Boolean(body.clearSecret),
        });
        return jsonResponse({ ok: true, sheetsSync });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan konfigurasi Spreadsheet Dashboard.',
          },
          400
        );
      }
    }

    if (pathname === '/api/dashboard/sheets/test' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as {
        scriptUrl?: string;
        scriptSecret?: string;
      };
      try {
        const result = await this.testDashboardGoogleSheetsConnection({
          scriptUrl:
            typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
          scriptSecret:
            typeof body.scriptSecret === 'string'
              ? body.scriptSecret
              : undefined,
        });
        return jsonResponse({ ok: true, ...result });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menguji koneksi Spreadsheet Dashboard.',
          },
          400
        );
      }
    }

    if (pathname === '/api/dashboard/sheets/sync' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      try {
        const result = await this.syncDashboardToGoogleSheetsNow();
        return jsonResponse({ ok: true, ...result });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal sinkronisasi Spreadsheet Dashboard.',
          },
          400
        );
      }
    }

    if (pathname === '/api/dashboard/sheets/pull' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      try {
        const result = await this.pullDashboardFromGoogleSheets();
        return jsonResponse({ ok: true, ...result });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memulihkan data dari Spreadsheet Dashboard.',
          },
          400
        );
      }
    }

    // ------------------------------------------------------------------------
    // FO Operations API (Granular sub-menu guards, Offer Handle internal to FO)
    // ------------------------------------------------------------------------
    if (pathname === '/api/fo/offers' && method === 'GET') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'fo',
        'fo-offer-handle',
      ]);
      if (errorResponse) return errorResponse;
      return jsonResponse(this.foStore.getOffersSnapshot());
    }

    if (
      pathname.startsWith('/api/fo/offers/') &&
      pathname.endsWith('/acknowledge') &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-offer-handle']);
      if (errorResponse || !authUser) return errorResponse!;
      const id = decodeURIComponent(
        pathname.slice('/api/fo/offers/'.length, -'/acknowledge'.length)
      ).trim();
      try {
        const updated = this.foStore.acknowledgeOfferHandle(
          id,
          this.toFoActor(authUser)
        );
        if (!updated) {
          return jsonResponse({ error: 'Offer Handle tidak ditemukan.' }, 404);
        }
        this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          offer: updated,
          ...this.foStore.getOffersSnapshot(),
        });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal melakukan Acknowledge.';
        return jsonResponse(
          { error: msg },
          msg.startsWith('Akses terbatas:') ? 403 : 400
        );
      }
    }

    if (
      pathname.startsWith('/api/fo/offers/') &&
      pathname.endsWith('/status') &&
      method === 'PATCH'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-offer-handle']);
      if (errorResponse || !authUser) return errorResponse!;
      const id = decodeURIComponent(
        pathname.slice('/api/fo/offers/'.length, -'/status'.length)
      ).trim();
      const body = (await request.json().catch(() => ({}))) as {
        status?: string;
      };
      try {
        const updated = this.foStore.updateOfferHandleStatus(
          id,
          String(body.status || '').trim() as OfferHandleStatus,
          this.toFoActor(authUser)
        );
        if (!updated) {
          return jsonResponse({ error: 'Offer Handle tidak ditemukan.' }, 404);
        }
        this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
        const offerActor = this.toFoActor(authUser);
        if (updated.status === 'done' || updated.status === 'in_progress') {
          this.ctx.waitUntil(
            this.dispatchPushToUsers(
              (u) =>
                u.permissions.includes('fo') ||
                u.permissions.includes('fo-offer-handle'),
              {
                id: `offer:${updated.id}:${updated.status}:${updated.updatedAt}`,
                category: 'fo_offer',
                severity: updated.status === 'done' ? 'info' : 'warning',
                title:
                  updated.status === 'done'
                    ? `Offer Handle Selesai: Kamar ${updated.roomNumber || '-'}`
                    : `Offer Handle Diproses: Kamar ${updated.roomNumber || '-'}`,
                body: `${updated.guestName ? `${updated.guestName} · ` : ''}${updated.detail.slice(0, 90)} (${offerActor.name})`,
                tag: `fo-offer-${updated.id}`,
                targetTab: 'fo',
                targetSubTab: 'offer-handle',
              },
              offerActor.key
            )
          );
        }
        return jsonResponse({
          ok: true,
          offer: updated,
          ...this.foStore.getOffersSnapshot(),
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal memperbarui status Offer Handle.';
        return jsonResponse(
          { error: msg },
          msg.startsWith('Akses terbatas:') ? 403 : 400
        );
      }
    }

    if (pathname === '/api/fo/state' && method === 'GET') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'fo',
        'fo-fuel',
        'fo-car-log',
        'fo-car-checklist',
        'fo-offer-handle',
        'fo-settings',
      ]);
      if (errorResponse) return errorResponse;
      return jsonResponse(this.foStore.getSnapshot());
    }

    if (pathname === '/api/fo/settings' && method === 'PUT') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-settings']);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const settings = this.foStore.updateSettings(
          body,
          this.toFoActor(authUser)
        );
        this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          settings,
          state: this.foStore.getSnapshot(),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan pengaturan FO.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fo/sheets/test' && method === 'POST') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'fo',
        'fo-settings',
      ]);
      if (errorResponse) return errorResponse;
      try {
        const body = (await request.json().catch(() => ({}))) as {
          scriptUrl?: string;
          scriptSecret?: string;
        };
        const result = await this.foStore.testGoogleSheetsConnection({
          scriptUrl:
            typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
          scriptSecret:
            typeof body.scriptSecret === 'string'
              ? body.scriptSecret
              : undefined,
        });
        return jsonResponse({
          ok: true,
          ...result,
          state: this.foStore.getSnapshot(),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menguji koneksi Spreadsheet FO.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fo/sheets/sync' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-settings']);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const result = await this.foStore.syncToGoogleSheetsNow(
          this.toFoActor(authUser)
        );
        return jsonResponse({
          ok: true,
          ...result,
          state: this.foStore.getSnapshot(),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal sinkronisasi Spreadsheet FO.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fo/sheets/pull' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-settings']);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const result = await this.foStore.pullFromGoogleSheets(
          this.toFoActor(authUser)
        );
        return jsonResponse({
          ok: true,
          ...result,
          state: this.foStore.getSnapshot(),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memulihkan data dari Spreadsheet FO.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fo/fuel' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-fuel']);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const log = this.foStore.createFuelLog(
          body as Parameters<FoStore['createFuelLog']>[0],
          this.toFoActor(authUser)
        );
        this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse(
          { ok: true, log, state: this.foStore.getSnapshot() },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal mencatat pengisian BBM.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fo/car-logs' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-car-log']);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const log = this.foStore.createCarLog(
          {
            vehicleId: String(body.vehicleId || ''),
            currentKm: Number(body.currentKm),
            direction: (body.direction === 'IN' ? 'IN' : 'OUT') as CarLogDirection,
            department:
              typeof body.department === 'string' ? body.department : undefined,
            notes: typeof body.notes === 'string' ? body.notes : undefined,
          },
          this.toFoActor(authUser)
        );
        this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse(
          { ok: true, log, state: this.foStore.getSnapshot() },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal mencatat Car Log.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fo/car-checklists' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, [
          'fo',
          'fo-car-log',
          'fo-car-checklist',
        ]);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const checklist = this.foStore.createCarChecklist(
          body as Parameters<FoStore['createCarChecklist']>[0],
          this.toFoActor(authUser)
        );
        this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse(
          { ok: true, checklist, state: this.foStore.getSnapshot() },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan Car Checklist.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/fo/car-checklists/') &&
      method === 'DELETE'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, [
          'fo',
          'fo-car-log',
          'fo-car-checklist',
        ]);
      if (errorResponse || !authUser) return errorResponse!;
      const id = decodeURIComponent(
        pathname.slice('/api/fo/car-checklists/'.length)
      ).trim();
      const removed = this.foStore.deleteCarChecklist(
        id,
        this.toFoActor(authUser)
      );
      if (!removed) {
        return jsonResponse(
          { error: 'Car Checklist tidak ditemukan.' },
          404
        );
      }
      this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({ ok: true, state: this.foStore.getSnapshot() });
    }

    if (pathname === '/api/fo/offers' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-offer-handle']);
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toFoActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const offer = this.foStore.createOfferHandle(
          body as Parameters<FoStore['createOfferHandle']>[0],
          actor
        );
        this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
        this.ctx.waitUntil(
          this.dispatchPushToUsers(
            (u) =>
              u.permissions.includes('fo') ||
              u.permissions.includes('fo-offer-handle'),
            {
              id: `offer:${offer.id}:${offer.updatedAt}`,
              category: 'fo_offer',
              severity: 'warning',
              title: `Offer Handle Baru: Kamar ${offer.roomNumber || '-'}`,
              body: `${offer.guestName ? `${offer.guestName} · ` : ''}${offer.detail.slice(0, 90)} (${offer.department})`,
              tag: `fo-offer-${offer.id}`,
              targetTab: 'fo',
              targetSubTab: 'offer-handle',
            },
            actor.key
          )
        );
        return jsonResponse(
          {
            ok: true,
            offer,
            state: this.foStore.getSnapshot(),
          },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan Offer Handle.',
          },
          400
        );
      }
    }

    if (pathname.startsWith('/api/fo/offers/') && method === 'DELETE') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-offer-handle']);
      if (errorResponse || !authUser) return errorResponse!;
      const id = decodeURIComponent(
        pathname.slice('/api/fo/offers/'.length)
      ).trim();
      const removed = this.foStore.deleteOfferHandle(
        id,
        this.toFoActor(authUser)
      );
      if (!removed) {
        return jsonResponse({ error: 'Offer Handle tidak ditemukan.' }, 404);
      }
      this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({ ok: true, state: this.foStore.getSnapshot() });
    }

    // ------------------------------------------------------------------------
    // Sales Call API (Geotagged photo + auto sales name + reverse geocode)
    // ------------------------------------------------------------------------
    if (pathname === '/api/sales/reverse-geocode' && method === 'GET') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'sales-call',
        'sales-admin',
      ]);
      if (errorResponse) return errorResponse;
      const lat = Number(url.searchParams.get('lat'));
      const lng = Number(url.searchParams.get('lng'));
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return jsonResponse(
          { error: 'Koordinat lat dan lng tidak valid.' },
          400
        );
      }
      const result = await reverseGeocodeCoordinates(lat, lng);
      return jsonResponse({
        ok: true,
        address: result?.address ?? '',
        shortLabel: result?.shortLabel ?? '',
      });
    }

    if (pathname === '/api/sales/calls' && method === 'GET') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, [
          'sales-call',
          'sales-admin',
        ]);
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toFoActor(authUser);
      const isAdmin =
        authUser.isOwner || authUser.permissions.includes('sales-admin');
      return jsonResponse({
        ok: true,
        isAdmin,
        salesName: authUser.name,
        salesDepartment: authUser.department || 'Sales & Marketing',
        calls: this.salesStore.listCalls({ actorKey: actor.key, isAdmin }),
      });
    }

    if (pathname === '/api/sales/calls' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, [
          'sales-call',
          'sales-admin',
        ]);
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toFoActor(authUser);
      const isAdmin =
        authUser.isOwner || authUser.permissions.includes('sales-admin');
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const { record, photoBytes, photoMimeType, prunedPhotoIds } =
          this.salesStore.createCall(
            body as Parameters<SalesStore['createCall']>[0],
            {
              userKey: actor.key,
              displayName: authUser.name,
              department: authUser.department || 'Sales & Marketing',
            }
          );
        const photoBase64 = encodeBytesToBase64(photoBytes);
        await this.ctx.storage.put(`salesPhoto:${record.photoId}`, photoBase64);
        for (const oldPhotoId of prunedPhotoIds) {
          void this.ctx.storage.delete(`salesPhoto:${oldPhotoId}`);
        }
        const driveRes = await this.syncSalesCallToDashboardSheets(
          record,
          photoBase64,
          photoMimeType
        );
        const finalRecord =
          driveRes?.driveFileId
            ? this.salesStore.setDriveFileInfo(
                record.id,
                driveRes.driveFileId,
                driveRes.driveUrl || ''
              ) || record
            : record;
        this.ctx.waitUntil(
          this.dispatchPushToUsers(
            (u) => u.isOwner || u.permissions.includes('sales-admin'),
            {
              id: `sales-call:${finalRecord.id}`,
              category: 'sales_call',
              severity: 'info',
              title: `Sales Call: ${finalRecord.clientLocation}`,
              body: `${finalRecord.salesName} · ${finalRecord.capturedTimeWita}${finalRecord.gpsAddress ? ` · ${finalRecord.gpsAddress}` : ''}`,
              tag: `sales-call-${finalRecord.id}`,
              targetTab: 'sales',
            },
            actor.key
          )
        );
        return jsonResponse(
          {
            ok: true,
            call: finalRecord,
            calls: this.salesStore.listCalls({ actorKey: actor.key, isAdmin }),
          },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan catatan Sales Call.',
          },
          400
        );
      }
    }

    if (pathname.startsWith('/api/sales/photos/') && method === 'GET') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, [
          'sales-call',
          'sales-admin',
        ]);
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toFoActor(authUser);
      const isAdmin =
        authUser.isOwner || authUser.permissions.includes('sales-admin');
      const photoId = decodeURIComponent(
        pathname.slice('/api/sales/photos/'.length)
      ).trim();
      const record = this.salesStore.getCallByPhotoId(photoId);
      if (!record) {
        return jsonResponse({ error: 'Foto Sales Call tidak ditemukan.' }, 404);
      }
      if (!isAdmin && record.salesKey.toLowerCase() !== actor.key.toLowerCase()) {
        return jsonResponse({ error: 'Tidak memiliki akses ke foto ini.' }, 403);
      }
      const storedBase64 = await this.ctx.storage.get<string>(
        `salesPhoto:${photoId}`
      );
      if (!storedBase64) {
        return jsonResponse({ error: 'Berkas foto tidak ditemukan.' }, 404);
      }
      const bytes = decodeBase64ToBytes(storedBase64);
      return new Response(bytes as unknown as BodyInit, {
        status: 200,
        headers: {
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'private, max-age=86400',
        },
      });
    }

    if (pathname.startsWith('/api/sales/calls/') && method === 'DELETE') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, [
          'sales-call',
          'sales-admin',
        ]);
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toFoActor(authUser);
      const isAdmin =
        authUser.isOwner || authUser.permissions.includes('sales-admin');
      const id = decodeURIComponent(
        pathname.slice('/api/sales/calls/'.length)
      ).trim();
      try {
        const removed = this.salesStore.deleteCall(id, {
          actorKey: actor.key,
          isAdmin,
        });
        if (!removed) {
          return jsonResponse({ error: 'Data Sales Call tidak ditemukan.' }, 404);
        }
        await this.ctx.storage.delete(`salesPhoto:${removed.photoId}`);
        this.ctx.waitUntil(this.deleteSalesCallFromDashboardSheets(removed));
        return jsonResponse({
          ok: true,
          calls: this.salesStore.listCalls({ actorKey: actor.key, isAdmin }),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal menghapus Sales Call.',
          },
          403
        );
      }
    }

    // ------------------------------------------------------------------------
    // Work Orders API (Creator WA notification -> Target Dept updates status)
    // ------------------------------------------------------------------------
    if (pathname === '/api/workorders' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'workorder'
      );
      if (errorResponse) return errorResponse;
      return jsonResponse(this.foStore.getWorkOrdersSnapshot());
    }

    if (pathname === '/api/workorders' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'workorder');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toFoActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const created = this.foStore.createWorkOrder(
          body as Parameters<FoStore['createWorkOrder']>[0],
          actor
        );
        const admins = this.findDepartmentAdmins(created.department)
          .filter((a) => Boolean(a.whatsappNumber))
          .map((a) => ({
            displayName: a.displayName,
            whatsappNumber: a.whatsappNumber!,
          }));
        const waNotification = await dispatchWorkOrderWhatsApp({
          workOrder: created,
          admins,
          gateway: this.foStore.getWaGatewayConfig(),
          envFallback: {
            fonnteToken: this.env.FONNTE_TOKEN,
            webhookUrl: this.env.WA_GATEWAY_URL,
            webhookToken: this.env.WA_GATEWAY_TOKEN,
          },
          portalUrl: this.resolveRequestOrigin(request),
        });
        const workOrder =
          this.foStore.attachWorkOrderWaDispatch(
            created.id,
            waNotification,
            actor
          ) ?? created;
        this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
        const woRoomLabel = workOrder.roomNumber
          ? ` · Area ${workOrder.roomNumber}`
          : '';
        this.ctx.waitUntil(
          this.dispatchPushToUsers(
            (u) =>
              u.permissions.includes('workorder') &&
              (u.isOwner || doesDepartmentMatch(u.department, workOrder.department)),
            {
              id: `wo:${workOrder.id}:${workOrder.status}:${workOrder.updatedAt}`,
              category: 'work_order',
              severity:
                workOrder.priority === 'Urgent' || workOrder.priority === 'High'
                  ? 'urgent'
                  : 'warning',
              title: `Work Order Baru: ${workOrder.title}`,
              body: `Untuk ${workOrder.department}${woRoomLabel} · Prioritas ${workOrder.priority} (dari ${workOrder.createdByName})`,
              tag: `workorder-${workOrder.id}`,
              targetTab: 'workorder',
              requireInteraction: workOrder.priority === 'Urgent',
            },
            actor.key
          )
        );
        return jsonResponse(
          {
            ok: true,
            workOrder,
            waNotification,
            ...this.foStore.getWorkOrdersSnapshot(),
          },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal membuat Work Order.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/workorders/') &&
      pathname.endsWith('/status') &&
      method === 'PATCH'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'workorder');
      if (errorResponse || !authUser) return errorResponse!;
      const id = decodeURIComponent(
        pathname.slice('/api/workorders/'.length, -'/status'.length)
      ).trim();
      const body = (await request.json().catch(() => ({}))) as {
        status?: string;
        note?: string;
      };
      try {
        const updated = this.foStore.updateWorkOrderStatus(
          id,
          String(body.status || '').trim() as WorkOrderStatus,
          typeof body.note === 'string' ? body.note : undefined,
          this.toFoActor(authUser)
        );
        if (!updated) {
          return jsonResponse({ error: 'Work Order tidak ditemukan.' }, 404);
        }
        this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
        const woActor = this.toFoActor(authUser);
        if (
          (updated.status === 'in_progress' || updated.status === 'done') &&
          updated.createdByKey &&
          updated.createdByKey !== woActor.key
        ) {
          this.ctx.waitUntil(
            this.dispatchPushToUsers(
              (u, key) =>
                key === updated.createdByKey &&
                u.permissions.includes('workorder'),
              {
                id: `wo-mine:${updated.id}:${updated.status}:${updated.updatedAt}`,
                category: 'work_order',
                severity: updated.status === 'done' ? 'info' : 'warning',
                title:
                  updated.status === 'done'
                    ? `Work Order Selesai: ${updated.title}`
                    : `Work Order Dikerjakan: ${updated.title}`,
                body: `${updated.department} memperbarui status menjadi ${
                  updated.status === 'done' ? 'Selesai' : 'Sedang Diproses'
                }${updated.updatedByName ? ` oleh ${updated.updatedByName}` : ''}.`,
                tag: `workorder-${updated.id}`,
                targetTab: 'workorder',
              }
            )
          );
        }
        return jsonResponse({
          ok: true,
          workOrder: updated,
          ...this.foStore.getWorkOrdersSnapshot(),
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal memperbarui status Work Order.';
        return jsonResponse(
          { error: msg },
          msg.startsWith('Akses terbatas:') ? 403 : 400
        );
      }
    }

    if (pathname.startsWith('/api/workorders/') && method === 'DELETE') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'workorder');
      if (errorResponse || !authUser) return errorResponse!;
      const id = decodeURIComponent(
        pathname.slice('/api/workorders/'.length)
      ).trim();
      try {
        const removed = this.foStore.deleteWorkOrder(
          id,
          this.toFoActor(authUser)
        );
        if (!removed) {
          return jsonResponse({ error: 'Work Order tidak ditemukan.' }, 404);
        }
        this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({ ok: true, ...this.foStore.getWorkOrdersSnapshot() });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal menghapus Work Order.';
        return jsonResponse(
          { error: msg },
          msg.startsWith('Akses terbatas:') ? 403 : 400
        );
      }
    }

    // ------------------------------------------------------------------------
    // Meal Attendance, QR Code, Ibu Kantin Board & Canteen Feedback API
    // ------------------------------------------------------------------------
    if (pathname === '/api/meal/state' && method === 'GET') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, [
          'meal',
          'meal-canteen',
          'meal-hr',
        ]);
      if (errorResponse || !authUser) return errorResponse!;
      return jsonResponse(
        this.mealStore.getSnapshotForActor(
          this.toMealActor(authUser),
          this.getMealRoles(authUser)
        )
      );
    }

    if (pathname === '/api/meal/scan' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['meal', 'meal-hr']);
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as {
          qrCode?: string;
          sectionId?: string;
        };
        const attendance = this.mealStore.recordQrScan(
          {
            qrCode: String(body.qrCode || ''),
            sectionId:
              typeof body.sectionId === 'string' ? body.sectionId : undefined,
          },
          actor
        );
        this.ctx.waitUntil(this.mealStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse(
          {
            ok: true,
            attendance,
            state: this.mealStore.getSnapshotForActor(
              actor,
              this.getMealRoles(authUser)
            ),
          },
          201
        );
      } catch (err) {
        const typedErr = err as Error & { code?: string; statusCode?: number };
        return jsonResponse(
          {
            error: typedErr.message || 'Gagal mencatat absensi makan.',
            code: typedErr.code,
          },
          typedErr.statusCode || 400
        );
      }
    }

    if (pathname === '/api/meal/feedback/submit' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['meal', 'meal-hr']);
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as {
          campaignId?: string;
          answers?: Array<{
            questionId: string;
            ratingValue?: number;
            yesNoValue?: string;
            textValue?: string;
          }>;
        };
        const submission = this.mealStore.submitFeedback(
          {
            campaignId:
              typeof body.campaignId === 'string' ? body.campaignId : undefined,
            answers: Array.isArray(body.answers) ? body.answers : [],
          },
          actor
        );
        this.ctx.waitUntil(this.mealStore.autoSyncToGoogleSheetsIfEnabled());
        this.ctx.waitUntil(
          this.dispatchPushToUsers(
            (u) => u.permissions.includes('meal-hr'),
            {
              id: `meal-sub:${submission.id}`,
              category: 'meal_feedback',
              severity: 'info',
              title: `Feedback Kantin dari ${submission.userName}`,
              body: `Departemen ${submission.department} mengirimkan penilaian makan karyawan.`,
              tag: 'meal-sub',
              targetTab: 'meal',
            },
            actor.userKey
          )
        );
        return jsonResponse(
          {
            ok: true,
            submission,
            state: this.mealStore.getSnapshotForActor(
              actor,
              this.getMealRoles(authUser)
            ),
          },
          201
        );
      } catch (err) {
        const typedErr = err as Error & { statusCode?: number };
        return jsonResponse(
          {
            error: typedErr.message || 'Gagal mengirim feedback kantin.',
          },
          typedErr.statusCode || 400
        );
      }
    }

    if (pathname === '/api/meal/hr/qr/regenerate' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'meal-hr');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      const qrConfig = this.mealStore.regenerateQr(actor);
      this.ctx.waitUntil(this.mealStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({
        ok: true,
        qrConfig,
        state: this.mealStore.getSnapshotForActor(
          actor,
          this.getMealRoles(authUser)
        ),
      });
    }

    if (pathname === '/api/meal/hr/sections' && method === 'PUT') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'meal-hr');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as {
          sections?: Parameters<MealStore['saveSections']>[0];
        };
        const sections = this.mealStore.saveSections(
          Array.isArray(body.sections) ? body.sections : [],
          actor
        );
        this.ctx.waitUntil(this.mealStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          sections,
          state: this.mealStore.getSnapshotForActor(
            actor,
            this.getMealRoles(authUser)
          ),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan pengaturan section makan.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/meal/hr/attendance/') &&
      method === 'PATCH'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'meal-hr');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      const id = decodeURIComponent(
        pathname.slice('/api/meal/hr/attendance/'.length)
      ).trim();
      try {
        const body = (await request.json().catch(() => ({}))) as Parameters<
          MealStore['updateAttendance']
        >[1];
        const attendance = this.mealStore.updateAttendance(id, body, actor);
        if (!attendance) {
          return jsonResponse(
            { error: 'Data absensi makan tidak ditemukan.' },
            404
          );
        }
        this.ctx.waitUntil(this.mealStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          attendance,
          state: this.mealStore.getSnapshotForActor(
            actor,
            this.getMealRoles(authUser)
          ),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memperbarui data absensi makan.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/meal/hr/attendance/') &&
      method === 'DELETE'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'meal-hr');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      const id = decodeURIComponent(
        pathname.slice('/api/meal/hr/attendance/'.length)
      ).trim();
      const body = (await request.json().catch(() => ({}))) as {
        reason?: string;
      };
      const reason =
        typeof body.reason === 'string'
          ? body.reason
          : url.searchParams.get('reason') || '';
      try {
        const removed = this.mealStore.deleteAttendance(id, reason, actor);
        if (!removed) {
          return jsonResponse(
            { error: 'Data absensi makan tidak ditemukan.' },
            404
          );
        }
        this.ctx.waitUntil(this.mealStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          state: this.mealStore.getSnapshotForActor(
            actor,
            this.getMealRoles(authUser)
          ),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menghapus data absensi makan.',
          },
          400
        );
      }
    }

    if (
      pathname === '/api/meal/hr/feedback/questions' &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'meal-hr');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as {
          prompt?: string;
          type?: MealFeedbackQuestionType;
          required?: boolean;
        };
        const question = this.mealStore.createFeedbackQuestion(
          {
            prompt: String(body.prompt || ''),
            type: body.type,
            required: body.required !== false,
          },
          actor
        );
        this.ctx.waitUntil(this.mealStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse(
          {
            ok: true,
            question,
            state: this.mealStore.getSnapshotForActor(
              actor,
              this.getMealRoles(authUser)
            ),
          },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menambahkan pertanyaan feedback.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/meal/hr/feedback/questions/') &&
      method === 'PUT'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'meal-hr');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      const id = decodeURIComponent(
        pathname.slice('/api/meal/hr/feedback/questions/'.length)
      ).trim();
      try {
        const body = (await request.json().catch(() => ({}))) as {
          prompt?: string;
          type?: MealFeedbackQuestionType;
          required?: boolean;
        };
        const question = this.mealStore.updateFeedbackQuestion(id, body, actor);
        if (!question) {
          return jsonResponse(
            { error: 'Pertanyaan feedback tidak ditemukan.' },
            404
          );
        }
        this.ctx.waitUntil(this.mealStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          question,
          state: this.mealStore.getSnapshotForActor(
            actor,
            this.getMealRoles(authUser)
          ),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal mengubah pertanyaan feedback.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/meal/hr/feedback/questions/') &&
      method === 'DELETE'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'meal-hr');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      const id = decodeURIComponent(
        pathname.slice('/api/meal/hr/feedback/questions/'.length)
      ).trim();
      const removed = this.mealStore.deleteFeedbackQuestion(id, actor);
      if (!removed) {
        return jsonResponse(
          { error: 'Pertanyaan feedback tidak ditemukan.' },
          404
        );
      }
      this.ctx.waitUntil(this.mealStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({
        ok: true,
        state: this.mealStore.getSnapshotForActor(
          actor,
          this.getMealRoles(authUser)
        ),
      });
    }

    if (pathname === '/api/meal/hr/feedback/deploy' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'meal-hr');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as {
          title?: string;
        };
        const campaign = this.mealStore.deployFeedbackCampaign(
          typeof body.title === 'string' ? body.title : undefined,
          actor
        );
        this.ctx.waitUntil(this.mealStore.autoSyncToGoogleSheetsIfEnabled());
        this.ctx.waitUntil(
          this.dispatchPushToUsers(
            (u) => u.permissions.includes('meal'),
            {
              id: `meal-campaign:${campaign.id}`,
              category: 'meal_feedback',
              severity: 'info',
              title: `Kuesioner Makan Karyawan: ${campaign.title}`,
              body: 'HR membuka penilaian kantin aktif. Silakan isi survei Anda sekarang.',
              tag: `meal-campaign-${campaign.id}`,
              targetTab: 'meal',
            },
            actor.userKey
          )
        );
        return jsonResponse(
          {
            ok: true,
            campaign,
            state: this.mealStore.getSnapshotForActor(
              actor,
              this.getMealRoles(authUser)
            ),
          },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal men-deploy survei feedback kantin.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/meal/hr/feedback/campaigns/') &&
      pathname.endsWith('/close') &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'meal-hr');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      const id = decodeURIComponent(
        pathname.slice(
          '/api/meal/hr/feedback/campaigns/'.length,
          -'/close'.length
        )
      ).trim();
      const campaign = this.mealStore.closeFeedbackCampaign(id, actor);
      if (!campaign) {
        return jsonResponse(
          { error: 'Periode feedback tidak ditemukan.' },
          404
        );
      }
      this.ctx.waitUntil(this.mealStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({
        ok: true,
        campaign,
        state: this.mealStore.getSnapshotForActor(
          actor,
          this.getMealRoles(authUser)
        ),
      });
    }

    if (pathname === '/api/meal/hr/sheets/config' && method === 'PUT') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'meal-hr');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as {
          enabled?: boolean;
          scriptUrl?: string;
          scriptSecret?: string;
          clearSecret?: boolean;
        };
        const sheetsSync = this.mealStore.updateSheetsSyncConfig(body, actor);
        this.ctx.waitUntil(this.mealStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          sheetsSync,
          state: this.mealStore.getSnapshotForActor(
            actor,
            this.getMealRoles(authUser)
          ),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan konfigurasi Spreadsheet Meal.',
          },
          400
        );
      }
    }

    if (pathname === '/api/meal/hr/sheets/test' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'meal-hr');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as {
          scriptUrl?: string;
          scriptSecret?: string;
        };
        const result = await this.mealStore.testGoogleSheetsConnection({
          scriptUrl:
            typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
          scriptSecret:
            typeof body.scriptSecret === 'string'
              ? body.scriptSecret
              : undefined,
        });
        return jsonResponse({
          ok: true,
          ...result,
          state: this.mealStore.getSnapshotForActor(
            actor,
            this.getMealRoles(authUser)
          ),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menguji koneksi Spreadsheet Meal.',
          },
          400
        );
      }
    }

    if (pathname === '/api/meal/hr/sheets/sync' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'meal-hr');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      try {
        const result = await this.mealStore.syncToGoogleSheetsNow(actor);
        return jsonResponse({
          ok: true,
          ...result,
          state: this.mealStore.getSnapshotForActor(
            actor,
            this.getMealRoles(authUser)
          ),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal sinkronisasi ke Spreadsheet Meal.',
          },
          400
        );
      }
    }

    if (pathname === '/api/meal/hr/sheets/pull' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'meal-hr');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = this.toMealActor(authUser);
      try {
        const result = await this.mealStore.pullFromGoogleSheets(actor);
        return jsonResponse({
          ok: true,
          ...result,
          state: this.mealStore.getSnapshotForActor(
            actor,
            this.getMealRoles(authUser)
          ),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memulihkan data dari Spreadsheet Meal.',
          },
          400
        );
      }
    }

    // ------------------------------------------------------------------------
    // MOD (Manager on Duty) Checklist, Verification, Report & Sheets Sync
    // ------------------------------------------------------------------------
    const getAssignableModUsers = () =>
      this.usersDb.users
        .filter(
          (u) =>
            u.isActive &&
            (u.isOwner ||
              u.permissions.includes('mod') ||
              u.permissions.includes('mod-settings'))
        )
        .map((u) => ({
          userKey: this.getActorKeyForUser(u),
          displayName: u.displayName,
          department: u.department || '-',
        }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName));

    const buildModSnapshot = (
      dateParam: string | undefined,
      canManageSettings: boolean
    ) => ({
      ...this.modStore.getSnapshot(dateParam, canManageSettings),
      assignableUsers: canManageSettings ? getAssignableModUsers() : [],
    });

    if (pathname === '/api/mod/state' && method === 'GET') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['mod', 'mod-settings']);
      if (errorResponse || !authUser) return errorResponse!;
      const dateParam = url.searchParams.get('date') ?? undefined;
      return jsonResponse(
        buildModSnapshot(
          dateParam,
          authUser.permissions.includes('mod-settings')
        )
      );
    }

    if (pathname === '/api/mod/verify-qr' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['mod', 'mod-settings']);
      if (errorResponse || !authUser) return errorResponse!;
      const actor: ModActorInfo = {
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name,
        department: authUser.department || '-',
      };
      try {
        const body = (await request.json().catch(() => ({}))) as {
          subSectionId?: string;
          qrCode?: string;
          reportDate?: string;
        };
        const result = this.modStore.verifyQrCode(
          String(body.subSectionId || '').trim(),
          String(body.qrCode || '').trim(),
          actor,
          typeof body.reportDate === 'string' ? body.reportDate : undefined
        );
        return jsonResponse({ ok: true, ...result });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memverifikasi QR Code area MOD.',
          },
          400
        );
      }
    }

    if (pathname === '/api/mod/verify-capture' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['mod', 'mod-settings']);
      if (errorResponse || !authUser) return errorResponse!;
      const actor: ModActorInfo = {
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name,
        department: authUser.department || '-',
      };
      try {
        const body = (await request.json().catch(() => ({}))) as {
          subSectionId?: string;
          reportDate?: string;
          imageBase64?: string;
          mimeType?: string;
        };
        const subSectionId = String(body.subSectionId || '').trim();
        const reportDate =
          typeof body.reportDate === 'string' ? body.reportDate : undefined;
        const target = this.modStore.getTarget(subSectionId);
        const subTpl = this.modStore.getSubSection(subSectionId);
        if (!target || !subTpl) {
          return jsonResponse(
            { error: 'Sub-section MOD tidak ditemukan.' },
            404
          );
        }
        if (target.verificationType === 'qr') {
          return jsonResponse(
            { error: 'Sub-section ini menggunakan verifikasi scan QR Code.' },
            400
          );
        }
        if (target.verificationType === 'none') {
          return jsonResponse(
            { error: 'Sub-section ini tidak memerlukan verifikasi kamera.' },
            400
          );
        }

        this.modStore.assertChecklistExecutionAllowed(
          subSectionId,
          reportDate,
          actor
        );

        const check = await verifyModCaptureWithGemini({
          apiKey: (this.env.GEMINI_API_KEY || '').trim(),
          imageBase64:
            typeof body.imageBase64 === 'string' ? body.imageBase64 : '',
          mimeType:
            typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg',
          verificationType: target.verificationType,
          subSectionTitle: `${subTpl.no}. ${subTpl.title}`,
          targetLabel: target.targetLabel,
          targetDescription: target.targetDescription,
          expectedCode: target.expectedCode,
          referenceImageUrl: target.referenceImageUrl,
        });

        if (!check.verified) {
          return jsonResponse({
            ok: false,
            verified: false,
            confidence: check.confidence,
            detectedSummary: check.detectedSummary,
            reason: check.reason,
            model: check.model,
          });
        }

        const receipt = this.modStore.issuePendingVerification(
          actor,
          subSectionId,
          target.verificationType,
          `${check.detectedSummary} (${check.confidence}%)`
        );

        return jsonResponse({
          ok: true,
          verified: true,
          confidence: check.confidence,
          detectedSummary: check.detectedSummary,
          reason: check.reason,
          model: check.model,
          verificationToken: receipt.verificationToken,
          verifiedAt: receipt.verifiedAt,
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal memverifikasi objek kamera MOD.';
        return jsonResponse({ error: msg }, 400);
      }
    }

    if (
      pathname.startsWith('/api/mod/subsections/') &&
      pathname.endsWith('/submit') &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['mod', 'mod-settings']);
      if (errorResponse || !authUser) return errorResponse!;
      const actor: ModActorInfo = {
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name,
        department: authUser.department || '-',
      };
      try {
        const subId = decodeURIComponent(
          pathname.slice('/api/mod/subsections/'.length, -'/submit'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as {
          reportDate?: string;
          verificationToken?: string;
          answers?: Record<string, ModAnswerEntry>;
        };
        const submission = this.modStore.submitSubSection(
          subId,
          {
            reportDate:
              typeof body.reportDate === 'string' ? body.reportDate : undefined,
            verificationToken:
              typeof body.verificationToken === 'string'
                ? body.verificationToken
                : '',
            answers: body.answers || {},
          },
          actor
        );
        this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
        this.ctx.waitUntil(
          this.dispatchPushToUsers(
            (u) => u.isOwner || u.permissions.includes('mod-settings'),
            {
              id: `mod-sub:${submission.id}:${submission.submittedAt}`,
              category: 'mod_report',
              severity: 'info',
              title: `Laporan MOD #${submission.subNo} Dikirim`,
              body: `${submission.staffName} (${submission.staffDepartment}) menyelesaikan inspeksi pukul ${submission.submittedTimeWita} WITA.`,
              tag: 'mod-report',
              targetTab: 'mod',
            },
            actor.userKey
          )
        );
        return jsonResponse(
          {
            ok: true,
            submission,
            state: buildModSnapshot(
              submission.reportDate,
              authUser.permissions.includes('mod-settings')
            ),
          },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan inspeksi MOD.',
          },
          400
        );
      }
    }

    if (pathname.startsWith('/api/mod/submissions/') && method === 'DELETE') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'mod-settings');
      if (errorResponse || !authUser) return errorResponse!;
      const actor: ModActorInfo = {
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name,
        department: authUser.department || '-',
      };
      try {
        const id = decodeURIComponent(
          pathname.slice('/api/mod/submissions/'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as {
          reason?: string;
        };
        const dateParam = url.searchParams.get('date') ?? undefined;
        this.modStore.deleteSubmission(id, String(body.reason || ''), actor);
        this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          state: buildModSnapshot(dateParam, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal menghapus data MOD.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/mod/settings/targets/') &&
      pathname.endsWith('/qr') &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'mod-settings');
      if (errorResponse || !authUser) return errorResponse!;
      const actor: ModActorInfo = {
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name,
        department: authUser.department || '-',
      };
      try {
        const subId = decodeURIComponent(
          pathname.slice('/api/mod/settings/targets/'.length, -'/qr'.length)
        ).trim();
        const target = this.modStore.regenerateTargetQr(subId, actor);
        this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          target,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal membuat QR Code acak MOD.',
          },
          400
        );
      }
    }

    if (pathname === '/api/mod/settings/schedule' && method === 'PUT') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'mod-settings');
      if (errorResponse || !authUser) return errorResponse!;
      const actor: ModActorInfo = {
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name,
        department: authUser.department || '-',
      };
      try {
        const body = (await request.json().catch(() => ({}))) as {
          date?: string;
          assignedUserKey?: string;
          assignedUserName?: string;
          assignedDepartment?: string;
        };
        const date = typeof body.date === 'string' ? body.date.trim() : '';
        const assignedUserKey =
          typeof body.assignedUserKey === 'string'
            ? body.assignedUserKey.trim()
            : '';
        const assignable = getAssignableModUsers().find(
          (u) => u.userKey.toLowerCase() === assignedUserKey.toLowerCase()
        );
        const schedule = this.modStore.upsertSchedule(
          {
            date,
            assignedUserKey: assignable?.userKey || assignedUserKey,
            assignedUserName:
              assignable?.displayName ||
              (typeof body.assignedUserName === 'string'
                ? body.assignedUserName.trim()
                : ''),
            assignedDepartment:
              assignable?.department ||
              (typeof body.assignedDepartment === 'string'
                ? body.assignedDepartment.trim()
                : '-'),
          },
          actor
        );
        this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          schedule,
          state: buildModSnapshot(date, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan jadwal MOD.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/mod/settings/schedule/') &&
      method === 'DELETE'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'mod-settings');
      if (errorResponse || !authUser) return errorResponse!;
      const actor: ModActorInfo = {
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name,
        department: authUser.department || '-',
      };
      try {
        const date = decodeURIComponent(
          pathname.slice('/api/mod/settings/schedule/'.length)
        ).trim();
        const dateParam = url.searchParams.get('date') ?? undefined;
        this.modStore.deleteSchedule(date, actor);
        this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          state: buildModSnapshot(dateParam, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menghapus jadwal MOD.',
          },
          400
        );
      }
    }

    if (pathname.startsWith('/api/mod/settings/targets/') && method === 'PUT') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'mod-settings');
      if (errorResponse || !authUser) return errorResponse!;
      const actor: ModActorInfo = {
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name,
        department: authUser.department || '-',
      };
      try {
        const subId = decodeURIComponent(
          pathname.slice('/api/mod/settings/targets/'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const target = this.modStore.updateTargetConfig(
          subId,
          {
            verificationType: body.verificationType as
              | ModVerificationType
              | undefined,
            targetLabel:
              typeof body.targetLabel === 'string'
                ? body.targetLabel
                : undefined,
            targetDescription:
              typeof body.targetDescription === 'string'
                ? body.targetDescription
                : undefined,
            expectedCode:
              typeof body.expectedCode === 'string'
                ? body.expectedCode
                : undefined,
            activeDayOffset:
              body.activeDayOffset !== undefined
                ? Number(body.activeDayOffset)
                : undefined,
            activeStartTime:
              typeof body.activeStartTime === 'string'
                ? body.activeStartTime
                : undefined,
            activeEndTime:
              typeof body.activeEndTime === 'string'
                ? body.activeEndTime
                : undefined,
            referenceImageUrl:
              typeof body.referenceImageUrl === 'string'
                ? body.referenceImageUrl
                : undefined,
            referenceImageFileId:
              typeof body.referenceImageFileId === 'string'
                ? body.referenceImageFileId
                : undefined,
            referenceImageFileName:
              typeof body.referenceImageFileName === 'string'
                ? body.referenceImageFileName
                : undefined,
            clearReferenceImage: Boolean(body.clearReferenceImage),
          },
          actor
        );
        this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({
          ok: true,
          target,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memperbarui target verifikasi MOD.',
          },
          400
        );
      }
    }

    // Admin MOD Template CRUD: Sections, Sub-Sections, Questions
    if (pathname === '/api/mod/settings/sections' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'mod-settings');
      if (errorResponse || !authUser) return errorResponse!;
      const actor: ModActorInfo = {
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name,
        department: authUser.department || '-',
      };
      try {
        const body = (await request.json().catch(() => ({}))) as { title?: string };
        const section = this.modStore.createSection(
          { title: typeof body.title === 'string' ? body.title : '' },
          actor
        );
        this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse(
          {
            ok: true,
            section,
            state: buildModSnapshot(undefined, true),
          },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menambahkan Section MOD.',
          },
          400
        );
      }
    }

    {
      const createSubMatch = pathname.match(
        /^\/api\/mod\/settings\/sections\/([^/]+)\/subsections$/
      );
      if (createSubMatch && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'mod-settings');
        if (errorResponse || !authUser) return errorResponse!;
        const actor: ModActorInfo = {
          userKey: this.getActorKeyForUser(authUser),
          displayName: authUser.name,
          department: authUser.department || '-',
        };
        try {
          const sectionId = decodeURIComponent(createSubMatch[1]).trim();
          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          const subSection = this.modStore.createSubSection(
            sectionId,
            {
              no: body.no !== undefined ? Number(body.no) : undefined,
              title: typeof body.title === 'string' ? body.title : '',
              pdfTitle: typeof body.pdfTitle === 'string' ? body.pdfTitle : undefined,
              instruction:
                typeof body.instruction === 'string' ? body.instruction : undefined,
              verificationType: body.verificationType as ModVerificationType | undefined,
              targetLabel:
                typeof body.targetLabel === 'string' ? body.targetLabel : undefined,
              targetDescription:
                typeof body.targetDescription === 'string'
                  ? body.targetDescription
                  : undefined,
              expectedCode:
                typeof body.expectedCode === 'string' ? body.expectedCode : undefined,
              initialQuestionLabel:
                typeof body.initialQuestionLabel === 'string'
                  ? body.initialQuestionLabel
                  : undefined,
              initialQuestionType: body.initialQuestionType as ModQuestionType | undefined,
              initialQuestionRequired:
                typeof body.initialQuestionRequired === 'boolean'
                  ? body.initialQuestionRequired
                  : undefined,
            },
            actor
          );
          this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
          return jsonResponse(
            {
              ok: true,
              subSection,
              state: buildModSnapshot(undefined, true),
            },
            201
          );
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menambahkan Sub-Section MOD.',
            },
            400
          );
        }
      }

      const secMatch = pathname.match(/^\/api\/mod\/settings\/sections\/([^/]+)$/);
      if (secMatch && (method === 'PUT' || method === 'DELETE')) {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'mod-settings');
        if (errorResponse || !authUser) return errorResponse!;
        const actor: ModActorInfo = {
          userKey: this.getActorKeyForUser(authUser),
          displayName: authUser.name,
          department: authUser.department || '-',
        };
        const sectionId = decodeURIComponent(secMatch[1]).trim();
        try {
          if (method === 'PUT') {
            const body = (await request.json().catch(() => ({}))) as {
              title?: string;
              direction?: string;
            };
            const section = this.modStore.updateSection(
              sectionId,
              {
                title: typeof body.title === 'string' ? body.title : undefined,
                direction:
                  body.direction === 'up' || body.direction === 'down'
                    ? body.direction
                    : undefined,
              },
              actor
            );
            this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
            return jsonResponse({
              ok: true,
              section,
              state: buildModSnapshot(undefined, true),
            });
          } else {
            const body = (await request.json().catch(() => ({}))) as { reason?: string };
            this.modStore.deleteSection(
              sectionId,
              typeof body.reason === 'string' ? body.reason : '',
              actor
            );
            this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
            return jsonResponse({
              ok: true,
              state: buildModSnapshot(undefined, true),
            });
          }
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal memproses perubahan Section MOD.',
            },
            400
          );
        }
      }

      const moveQMatch = pathname.match(
        /^\/api\/mod\/settings\/subsections\/([^/]+)\/questions\/([^/]+)\/move$/
      );
      if (moveQMatch && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'mod-settings');
        if (errorResponse || !authUser) return errorResponse!;
        const actor: ModActorInfo = {
          userKey: this.getActorKeyForUser(authUser),
          displayName: authUser.name,
          department: authUser.department || '-',
        };
        try {
          const subId = decodeURIComponent(moveQMatch[1]).trim();
          const questionId = decodeURIComponent(moveQMatch[2]).trim();
          const body = (await request.json().catch(() => ({}))) as { direction?: string };
          const direction = body.direction === 'down' ? 'down' : 'up';
          const questions = this.modStore.moveQuestion(
            subId,
            questionId,
            direction,
            actor
          );
          this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
          return jsonResponse({
            ok: true,
            questions,
            state: buildModSnapshot(undefined, true),
          });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal memindahkan urutan pertanyaan MOD.',
            },
            400
          );
        }
      }

      const qItemMatch = pathname.match(
        /^\/api\/mod\/settings\/subsections\/([^/]+)\/questions\/([^/]+)$/
      );
      if (qItemMatch && (method === 'PUT' || method === 'DELETE')) {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'mod-settings');
        if (errorResponse || !authUser) return errorResponse!;
        const actor: ModActorInfo = {
          userKey: this.getActorKeyForUser(authUser),
          displayName: authUser.name,
          department: authUser.department || '-',
        };
        const subId = decodeURIComponent(qItemMatch[1]).trim();
        const questionId = decodeURIComponent(qItemMatch[2]).trim();
        try {
          if (method === 'PUT') {
            const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
            const question = this.modStore.updateQuestion(
              subId,
              questionId,
              {
                label: typeof body.label === 'string' ? body.label : undefined,
                type: body.type as ModQuestionType | undefined,
                maxSizeMb:
                  body.maxSizeMb !== undefined ? Number(body.maxSizeMb) : undefined,
                required:
                  typeof body.required === 'boolean' ? body.required : undefined,
                photoConditionMode:
                  typeof body.photoConditionMode === 'string'
                    ? (body.photoConditionMode as ModPhotoConditionMode)
                    : undefined,
                photoDependsOnQuestionId:
                  typeof body.photoDependsOnQuestionId === 'string'
                    ? body.photoDependsOnQuestionId
                    : undefined,
              },
              actor
            );
            this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
            return jsonResponse({
              ok: true,
              question,
              state: buildModSnapshot(undefined, true),
            });
          } else {
            const body = (await request.json().catch(() => ({}))) as { reason?: string };
            this.modStore.deleteQuestion(
              subId,
              questionId,
              typeof body.reason === 'string' ? body.reason : undefined,
              actor
            );
            this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
            return jsonResponse({
              ok: true,
              state: buildModSnapshot(undefined, true),
            });
          }
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal memperbarui pertanyaan MOD.',
            },
            400
          );
        }
      }

      const qCreateMatch = pathname.match(
        /^\/api\/mod\/settings\/subsections\/([^/]+)\/questions$/
      );
      if (qCreateMatch && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'mod-settings');
        if (errorResponse || !authUser) return errorResponse!;
        const actor: ModActorInfo = {
          userKey: this.getActorKeyForUser(authUser),
          displayName: authUser.name,
          department: authUser.department || '-',
        };
        try {
          const subId = decodeURIComponent(qCreateMatch[1]).trim();
          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          const question = this.modStore.createQuestion(
            subId,
            {
              label: typeof body.label === 'string' ? body.label : '',
              type: body.type as ModQuestionType | undefined,
              maxSizeMb:
                body.maxSizeMb !== undefined ? Number(body.maxSizeMb) : undefined,
              required:
                typeof body.required === 'boolean' ? body.required : undefined,
              photoConditionMode:
                typeof body.photoConditionMode === 'string'
                  ? (body.photoConditionMode as ModPhotoConditionMode)
                  : undefined,
              photoDependsOnQuestionId:
                typeof body.photoDependsOnQuestionId === 'string'
                  ? body.photoDependsOnQuestionId
                  : undefined,
            },
            actor
          );
          this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
          return jsonResponse(
            {
              ok: true,
              question,
              state: buildModSnapshot(undefined, true),
            },
            201
          );
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menambahkan pertanyaan MOD.',
            },
            400
          );
        }
      }

      const subMatch = pathname.match(/^\/api\/mod\/settings\/subsections\/([^/]+)$/);
      if (subMatch && (method === 'PUT' || method === 'DELETE')) {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'mod-settings');
        if (errorResponse || !authUser) return errorResponse!;
        const actor: ModActorInfo = {
          userKey: this.getActorKeyForUser(authUser),
          displayName: authUser.name,
          department: authUser.department || '-',
        };
        const subId = decodeURIComponent(subMatch[1]).trim();
        try {
          if (method === 'PUT') {
            const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
            const subSection = this.modStore.updateSubSection(
              subId,
              {
                sectionId:
                  typeof body.sectionId === 'string' ? body.sectionId : undefined,
                no: body.no !== undefined ? Number(body.no) : undefined,
                title: typeof body.title === 'string' ? body.title : undefined,
                pdfTitle:
                  typeof body.pdfTitle === 'string' ? body.pdfTitle : undefined,
                instruction:
                  typeof body.instruction === 'string' ? body.instruction : undefined,
              },
              actor
            );
            this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
            return jsonResponse({
              ok: true,
              subSection,
              state: buildModSnapshot(undefined, true),
            });
          } else {
            const body = (await request.json().catch(() => ({}))) as { reason?: string };
            this.modStore.deleteSubSection(
              subId,
              typeof body.reason === 'string' ? body.reason : '',
              actor
            );
            this.ctx.waitUntil(this.modStore.autoSyncToGoogleSheetsIfEnabled());
            return jsonResponse({
              ok: true,
              state: buildModSnapshot(undefined, true),
            });
          }
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal memperbarui Sub-Section MOD.',
            },
            400
          );
        }
      }
    }

    if (pathname === '/api/mod/settings/sheets/config' && method === 'PUT') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'mod-settings');
      if (errorResponse || !authUser) return errorResponse!;
      const actor: ModActorInfo = {
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name,
        department: authUser.department || '-',
      };
      try {
        const body = (await request.json().catch(() => ({}))) as {
          enabled?: boolean;
          scriptUrl?: string;
          scriptSecret?: string;
          clearSecret?: boolean;
        };
        const sheetsSync = this.modStore.updateSheetsSyncConfig(
          {
            enabled:
              typeof body.enabled === 'boolean' ? body.enabled : undefined,
            scriptUrl:
              typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
            scriptSecret:
              typeof body.scriptSecret === 'string'
                ? body.scriptSecret
                : undefined,
            clearSecret: Boolean(body.clearSecret),
          },
          actor
        );
        return jsonResponse({
          ok: true,
          sheetsSync,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan konfigurasi Spreadsheet MOD.',
          },
          400
        );
      }
    }

    if (pathname === '/api/mod/settings/sheets/test' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'mod-settings'
      );
      if (errorResponse) return errorResponse;
      try {
        const body = (await request.json().catch(() => ({}))) as {
          scriptUrl?: string;
          scriptSecret?: string;
        };
        const result = await this.modStore.testGoogleSheetsConnection({
          scriptUrl:
            typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
          scriptSecret:
            typeof body.scriptSecret === 'string'
              ? body.scriptSecret
              : undefined,
        });
        return jsonResponse({
          ok: true,
          ...result,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menguji koneksi Spreadsheet MOD.',
          },
          400
        );
      }
    }

    if (pathname === '/api/mod/settings/sheets/sync' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'mod-settings');
      if (errorResponse || !authUser) return errorResponse!;
      const actor: ModActorInfo = {
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name,
        department: authUser.department || '-',
      };
      try {
        const result = await this.modStore.syncToGoogleSheetsNow(actor);
        return jsonResponse({
          ok: true,
          ...result,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal sinkronisasi ke Spreadsheet MOD.',
          },
          400
        );
      }
    }

    if (pathname === '/api/mod/settings/sheets/pull' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'mod-settings');
      if (errorResponse || !authUser) return errorResponse!;
      const actor: ModActorInfo = {
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name,
        department: authUser.department || '-',
      };
      try {
        const result = await this.modStore.pullFromGoogleSheets(actor);
        return jsonResponse({
          ok: true,
          ...result,
          state: buildModSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memulihkan data dari Spreadsheet MOD.',
          },
          400
        );
      }
    }

    // ------------------------------------------------------------------------
    // Housekeeping Public Area (HK -> PA) Endpoints
    // ------------------------------------------------------------------------
    const toHkActor = (u: ResolvedSessionUser): HkActorInfo => ({
      userKey: this.getActorKeyForUser(u),
      displayName: u.name,
      department: u.department || 'Housekeeping',
    });

    const canManageHkSettings = (u: ResolvedSessionUser): boolean =>
      Boolean(u.isOwner || u.permissions.includes('hk-settings'));

    const canAccessHkPa = (u: ResolvedSessionUser): boolean =>
      Boolean(
        u.isOwner ||
          u.permissions.includes('hk-pa') ||
          u.permissions.includes('hk-leader') ||
          u.permissions.includes('hk-settings')
      );

    const canAccessHkRoom = (u: ResolvedSessionUser): boolean =>
      Boolean(
        u.isOwner ||
          u.permissions.includes('hk-room') ||
          u.permissions.includes('hk-room-leader') ||
          u.permissions.includes('hk-settings')
      );

    const getScopedHkSnapshot = (
      u: ResolvedSessionUser,
      dateParam?: string,
      rangeOpts?: { startDate?: string; endDate?: string }
    ) =>
      this.hkStore.getSnapshot(dateParam, canManageHkSettings(u), {
        ...rangeOpts,
        includePa: canAccessHkPa(u),
        includeRoom: canAccessHkRoom(u),
      });

    const doHkPhotoLoader = async (photoId: string): Promise<string | null> => {
      const stored = await this.ctx.storage.get<string>(`hkPhoto:${photoId}`);
      return typeof stored === 'string' && stored ? stored : null;
    };

    if (pathname === '/api/hk/state' && method === 'GET') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, [
          'hk-pa',
          'hk-leader',
          'hk-room',
          'hk-room-leader',
          'hk-settings',
        ]);
      if (errorResponse || !authUser) return errorResponse!;
      const dateParam = url.searchParams.get('date') || undefined;
      const startDateParam = url.searchParams.get('startDate') || undefined;
      const endDateParam = url.searchParams.get('endDate') || undefined;
      return jsonResponse(
        getScopedHkSnapshot(authUser, dateParam, {
          startDate: startDateParam,
          endDate: endDateParam,
        })
      );
    }

    if (
      pathname.startsWith('/api/hk/pa/areas/') &&
      pathname.endsWith('/submit') &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, [
          'hk-pa',
          'hk-leader',
          'hk-settings',
        ]);
      if (errorResponse || !authUser) return errorResponse!;
      const actor = toHkActor(authUser);
      try {
        const areaId = decodeURIComponent(
          pathname.slice('/api/hk/pa/areas/'.length, -'/submit'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as Parameters<
          HkStore['submitAreaChecklist']
        >[1];
        const result = this.hkStore.submitAreaChecklist(areaId, body, actor);
        for (const photo of result.photosToSave) {
          await this.ctx.storage.put(`hkPhoto:${photo.photoId}`, photo.base64);
        }
        for (const oldPhotoId of result.obsoletePhotoIds) {
          void this.ctx.storage.delete(`hkPhoto:${oldPhotoId}`);
        }
        const isPendingApproval =
          result.shiftSummary.status === 'pending_approval';
        this.ctx.waitUntil(
          this.dispatchPushToUsers(
            (u) => u.isOwner || u.permissions.includes('hk-leader'),
            {
              id: `hk-sub:${result.submission.id}:${result.submission.submittedAt}`,
              category: 'hk_pa',
              severity: isPendingApproval ? 'urgent' : 'info',
              title: isPendingApproval
                ? `Siap Approve HK PA · ${result.shiftSummary.shiftLabel}`
                : `HK PA ${result.shiftSummary.shiftShortLabel}: ${result.submission.areaTitleSnapshot}`,
              body: isPendingApproval
                ? `Semua area (${result.shiftSummary.submittedCount}/${result.shiftSummary.totalAreas}) tanggal ${result.submission.reportDate} telah disubmit. Terakhir oleh ${result.submission.staffName} (${result.submission.submittedTimeWita}).`
                : `${result.submission.staffName} (${result.submission.staffDepartment}) submit ${result.submission.areaTitleSnapshot} pukul ${result.submission.submittedTimeWita} (${result.shiftSummary.submittedCount}/${result.shiftSummary.totalAreas} area).`,
              tag: `hk-pa-${result.submission.reportDate}-${result.submission.shift}`,
              targetTab: 'hk',
              targetSubTab: 'leader',
              requireInteraction: isPendingApproval,
            },
            actor.userKey
          )
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse(
          {
            ok: true,
            submission: result.submission,
            shiftSummary: result.shiftSummary,
            state: getScopedHkSnapshot(authUser, result.submission.reportDate),
          },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan checklist HK PA.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/pa/submissions/') &&
      method === 'DELETE'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, [
          'hk-pa',
          'hk-leader',
          'hk-settings',
        ]);
      if (errorResponse || !authUser) return errorResponse!;
      const actor = toHkActor(authUser);
      const canOverride =
        authUser.isOwner ||
        authUser.permissions.includes('hk-leader') ||
        authUser.permissions.includes('hk-settings');
      try {
        const id = decodeURIComponent(
          pathname.slice('/api/hk/pa/submissions/'.length)
        ).trim();
        const dateParam = url.searchParams.get('date') || undefined;
        const body = (await request.json().catch(() => ({}))) as {
          reason?: string;
        };
        const { removed, deletedPhotoIds } = this.hkStore.deleteAreaSubmission(
          id,
          { actor, canOverride, reason: body?.reason }
        );
        for (const photoId of deletedPhotoIds) {
          void this.ctx.storage.delete(`hkPhoto:${photoId}`);
        }
        this.ctx.waitUntil(
          this.hkStore
            .syncDeletionToSheetsIfEnabled(removed.id)
            .then(() =>
              this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
            )
        );
        return jsonResponse({
          ok: true,
          state: getScopedHkSnapshot(authUser, dateParam || removed.reportDate),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menghapus submission HK PA.',
          },
          400
        );
      }
    }

    if (pathname === '/api/hk/pa/approve' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-leader');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = toHkActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as {
          reportDate?: string;
          targetDate?: string;
          shift?: unknown;
          leaderNote?: string;
        };
        const result = this.hkStore.approveShift(
          String(body?.reportDate || '').trim(),
          body?.shift,
          actor,
          typeof body?.leaderNote === 'string' ? body.leaderNote : undefined,
          typeof body?.targetDate === 'string' ? body.targetDate.trim() : undefined
        );
        this.ctx.waitUntil(
          this.dispatchPushToUsers(
            (u) => u.permissions.includes('hk-pa'),
            {
              id: `hk-app:${result.approval.id}:${result.approval.approvedAt}`,
              category: 'hk_pa',
              severity: 'info',
              title: `HK PA ${result.shiftSummary.shiftLabel} Approved`,
              body: `Laporan PA tanggal ${result.approval.reportDate} telah di-Approve (Done) oleh ${result.approval.approvedByName} pukul ${result.approval.approvedTimeWita}.`,
              tag: `hk-app-${result.approval.id}`,
              targetTab: 'hk',
              targetSubTab: 'report',
            },
            actor.userKey
          )
        );
        if (result.deletedOldIds.length > 0) {
          this.ctx.waitUntil(
            Promise.allSettled(
              result.deletedOldIds.map((oldId) =>
                this.hkStore.syncDeletionToSheetsIfEnabled(oldId)
              )
            ).then(() =>
              this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
            )
          );
        } else {
          this.ctx.waitUntil(
            this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
          );
        }
        return jsonResponse({
          ok: true,
          approval: result.approval,
          shiftSummary: result.shiftSummary,
          movedCount: result.movedCount,
          skippedCount: result.skippedCount,
          state: getScopedHkSnapshot(authUser, result.approval.reportDate),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal melakukan approval laporan HK PA.',
          },
          400
        );
      }
    }

    if (pathname === '/api/hk/pa/move-date' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-leader');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = toHkActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as {
          sourceDate?: string;
          targetDate?: string;
          shift?: unknown;
          targetShift?: unknown;
          submissionIds?: unknown[];
          reason?: string;
          focusDate?: string;
        };
        const submissionIds = Array.isArray(body?.submissionIds)
          ? body.submissionIds.map((id) => String(id || '').trim()).filter(Boolean)
          : undefined;
        const result = this.hkStore.moveShiftDate({
          sourceDate: String(body?.sourceDate || '').trim(),
          targetDate: String(body?.targetDate || '').trim(),
          shift: body?.shift,
          targetShift: body?.targetShift,
          submissionIds,
          actor,
          reason: typeof body?.reason === 'string' ? body.reason : undefined,
        });
        if (result.deletedOldIds.length > 0) {
          this.ctx.waitUntil(
            Promise.allSettled(
              result.deletedOldIds.map((oldId) =>
                this.hkStore.syncDeletionToSheetsIfEnabled(oldId)
              )
            ).then(() =>
              this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
            )
          );
        } else {
          this.ctx.waitUntil(
            this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
          );
        }
        const focusDate =
          typeof body?.focusDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.focusDate.trim())
            ? body.focusDate.trim()
            : result.targetSummary.reportDate;
        return jsonResponse({
          ok: true,
          movedCount: result.movedCount,
          skippedCount: result.skippedCount,
          movedApproval: result.movedApproval,
          sourceSummary: result.sourceSummary,
          targetSummary: result.targetSummary,
          state: getScopedHkSnapshot(authUser, focusDate),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memindahkan tanggal section HK PA.',
          },
          400
        );
      }
    }

    if (pathname === '/api/hk/pa/reopen' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-leader');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = toHkActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as {
          reportDate?: string;
          shift?: unknown;
          reason?: string;
        };
        const result = this.hkStore.reopenShift(
          String(body?.reportDate || '').trim(),
          body?.shift,
          actor,
          typeof body?.reason === 'string' ? body.reason : undefined
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse({
          ok: true,
          shiftSummary: result.shiftSummary,
          state: getScopedHkSnapshot(authUser, result.shiftSummary.reportDate),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal membuka kembali status approval HK PA.',
          },
          400
        );
      }
    }

    if (pathname.startsWith('/api/hk/photos/') && method === 'GET') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'hk-pa',
        'hk-leader',
        'hk-room',
        'hk-room-leader',
        'hk-settings',
      ]);
      if (errorResponse) return errorResponse;
      const photoId = decodeURIComponent(
        pathname.slice('/api/hk/photos/'.length)
      ).trim();
      if (!this.hkStore.hasPhoto(photoId)) {
        return jsonResponse(
          { error: 'Foto bukti HK PA tidak ditemukan.' },
          404
        );
      }
      const storedBase64 = await this.ctx.storage.get<string>(
        `hkPhoto:${photoId}`
      );
      if (!storedBase64) {
        return jsonResponse(
          { error: 'Berkas foto bukti tidak ditemukan.' },
          404
        );
      }
      const bytes = decodeBase64ToBytes(storedBase64);
      return new Response(bytes as unknown as BodyInit, {
        status: 200,
        headers: {
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'private, max-age=86400',
        },
      });
    }

    // ------------------------------------------------------------------------
    // HK Room Inspection Routes
    // ------------------------------------------------------------------------
    if (pathname === '/api/hk/room/submit' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, [
          'hk-room',
          'hk-room-leader',
          'hk-settings',
        ]);
      if (errorResponse || !authUser) return errorResponse!;
      const actor = toHkActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as Parameters<
          HkStore['submitRoomInspection']
        >[0];
        const result = this.hkStore.submitRoomInspection(body, actor);
        for (const photo of result.photosToSave) {
          await this.ctx.storage.put(`hkPhoto:${photo.photoId}`, photo.base64);
        }
        this.ctx.waitUntil(
          this.dispatchPushToUsers(
            (u) => u.isOwner || u.permissions.includes('hk-room-leader'),
            {
              id: `hk-ri:${result.inspection.id}:${result.inspection.submittedAt}`,
              category: 'hk_pa',
              severity: result.inspection.noCount > 0 ? 'urgent' : 'info',
              title: `Room Inspection · Kamar ${result.inspection.roomNumber}`,
              body: `${result.inspection.checkedByName} submit inspeksi kamar ${result.inspection.roomNumber} (✓ ${result.inspection.yesCount} · No ${result.inspection.noCount} · ${result.inspection.submittedTimeWita}). Menunggu approval HK Room Leader.`,
              tag: `hk-ri-${result.inspection.id}`,
              targetTab: 'hk',
              targetSubTab: 'room',
              requireInteraction: result.inspection.noCount > 0,
            },
            actor.userKey
          )
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse(
          {
            ok: true,
            inspection: result.inspection,
            state: getScopedHkSnapshot(authUser, result.inspection.reportDate),
          },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan Room Inspection.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/room/') &&
      pathname.endsWith('/approve') &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-room-leader');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = toHkActor(authUser);
      try {
        const id = decodeURIComponent(
          pathname.slice('/api/hk/room/'.length, -'/approve'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as {
          leaderNote?: string;
        };
        const inspection = this.hkStore.approveRoomInspection(
          id,
          actor,
          typeof body?.leaderNote === 'string' ? body.leaderNote : undefined
        );
        this.ctx.waitUntil(
          this.dispatchPushToUsers(
            (u) => u.permissions.includes('hk-room'),
            {
              id: `hk-ri-app:${inspection.id}:${inspection.approvedAt || ''}`,
              category: 'hk_pa',
              severity: 'info',
              title: `Room Inspection Kamar ${inspection.roomNumber} Approved`,
              body: `Inspeksi kamar ${inspection.roomNumber} telah di-Approve oleh ${inspection.approvedByName || actor.displayName} pukul ${inspection.approvedTimeWita || ''}.`,
              tag: `hk-ri-app-${inspection.id}`,
              targetTab: 'hk',
              targetSubTab: 'room',
            },
            actor.userKey
          )
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse({
          ok: true,
          inspection,
          state: getScopedHkSnapshot(authUser, inspection.reportDate),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyetujui Room Inspection.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/room/') &&
      pathname.endsWith('/reopen') &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-room-leader');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = toHkActor(authUser);
      try {
        const id = decodeURIComponent(
          pathname.slice('/api/hk/room/'.length, -'/reopen'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as {
          reason?: string;
        };
        const inspection = this.hkStore.reopenRoomInspection(
          id,
          actor,
          typeof body?.reason === 'string' ? body.reason : undefined
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse({
          ok: true,
          inspection,
          state: getScopedHkSnapshot(authUser, inspection.reportDate),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal membuka kembali Room Inspection.',
          },
          400
        );
      }
    }

    if (pathname.startsWith('/api/hk/room/') && method === 'DELETE') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, [
          'hk-room',
          'hk-room-leader',
          'hk-settings',
        ]);
      if (errorResponse || !authUser) return errorResponse!;
      const actor = toHkActor(authUser);
      const canOverride =
        authUser.isOwner ||
        authUser.permissions.includes('hk-room-leader') ||
        authUser.permissions.includes('hk-settings');
      try {
        const id = decodeURIComponent(
          pathname.slice('/api/hk/room/'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as {
          reason?: string;
        };
        const { removed, deletedPhotoIds } = this.hkStore.deleteRoomInspection(
          id,
          { actor, canOverride, reason: body?.reason }
        );
        for (const photoId of deletedPhotoIds) {
          void this.ctx.storage.delete(`hkPhoto:${photoId}`);
        }
        this.ctx.waitUntil(
          this.hkStore
            .syncRoomDeletionToSheetsIfEnabled(removed.id)
            .then(() =>
              this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
            )
        );
        return jsonResponse({
          ok: true,
          state: getScopedHkSnapshot(authUser, removed.reportDate),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menghapus Room Inspection.',
          },
          400
        );
      }
    }

    if (pathname === '/api/hk/settings/room/sections' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const body = (await request.json().catch(() => ({}))) as {
          title?: unknown;
          initialQuestionLabel?: unknown;
        };
        const section = this.hkStore.createRoomSection(
          body,
          toHkActor(authUser)
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse(
          {
            ok: true,
            section,
            state: this.hkStore.getSnapshot(undefined, true),
          },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menambah kategori Room Inspection.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/settings/room/sections/') &&
      !pathname.includes('/questions') &&
      method === 'PUT'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const sectionId = decodeURIComponent(
          pathname.slice('/api/hk/settings/room/sections/'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as {
          title?: unknown;
          direction?: unknown;
        };
        const section = this.hkStore.updateRoomSection(
          sectionId,
          body,
          toHkActor(authUser)
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse({
          ok: true,
          section,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memperbarui kategori Room Inspection.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/settings/room/sections/') &&
      !pathname.includes('/questions') &&
      method === 'DELETE'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const sectionId = decodeURIComponent(
          pathname.slice('/api/hk/settings/room/sections/'.length)
        ).trim();
        this.hkStore.deleteRoomSection(sectionId, toHkActor(authUser));
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse({
          ok: true,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menghapus kategori Room Inspection.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/settings/room/sections/') &&
      pathname.endsWith('/questions') &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const sectionId = decodeURIComponent(
          pathname.slice(
            '/api/hk/settings/room/sections/'.length,
            -'/questions'.length
          )
        ).trim();
        const body = (await request.json().catch(() => ({}))) as {
          label?: unknown;
        };
        const question = this.hkStore.createRoomQuestion(
          sectionId,
          body,
          toHkActor(authUser)
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse(
          {
            ok: true,
            question,
            state: this.hkStore.getSnapshot(undefined, true),
          },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menambah pertanyaan Room Inspection.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/settings/room/sections/') &&
      pathname.includes('/questions/') &&
      pathname.endsWith('/move') &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const rest = pathname.slice('/api/hk/settings/room/sections/'.length);
        const qMarker = '/questions/';
        const qIdx = rest.indexOf(qMarker);
        const sectionId = decodeURIComponent(rest.slice(0, qIdx)).trim();
        const questionId = decodeURIComponent(
          rest.slice(qIdx + qMarker.length, -'/move'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as {
          direction?: unknown;
        };
        const direction = body?.direction === 'up' ? 'up' : 'down';
        const questions = this.hkStore.moveRoomQuestion(
          sectionId,
          questionId,
          direction,
          toHkActor(authUser)
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse({
          ok: true,
          questions,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal mengubah urutan pertanyaan Room Inspection.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/settings/room/sections/') &&
      pathname.includes('/questions/') &&
      !pathname.endsWith('/move') &&
      method === 'PUT'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const rest = pathname.slice('/api/hk/settings/room/sections/'.length);
        const qMarker = '/questions/';
        const qIdx = rest.indexOf(qMarker);
        const sectionId = decodeURIComponent(rest.slice(0, qIdx)).trim();
        const questionId = decodeURIComponent(
          rest.slice(qIdx + qMarker.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as {
          label?: unknown;
        };
        const question = this.hkStore.updateRoomQuestion(
          sectionId,
          questionId,
          body,
          toHkActor(authUser)
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse({
          ok: true,
          question,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memperbarui pertanyaan Room Inspection.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/settings/room/sections/') &&
      pathname.includes('/questions/') &&
      !pathname.endsWith('/move') &&
      method === 'DELETE'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const rest = pathname.slice('/api/hk/settings/room/sections/'.length);
        const qMarker = '/questions/';
        const qIdx = rest.indexOf(qMarker);
        const sectionId = decodeURIComponent(rest.slice(0, qIdx)).trim();
        const questionId = decodeURIComponent(
          rest.slice(qIdx + qMarker.length)
        ).trim();
        this.hkStore.deleteRoomQuestion(
          sectionId,
          questionId,
          toHkActor(authUser)
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse({
          ok: true,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menghapus pertanyaan Room Inspection.',
          },
          400
        );
      }
    }

    // ------------------------------------------------------------------------
    // Aston AI Assistant Routes (RBAC-enforced chat, reports, voice & input)
    // ------------------------------------------------------------------------
    if (pathname === '/api/aston/intro' && method === 'GET') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      return jsonResponse({
        suggestions: buildPersonalizedSuggestions({
          userKey: this.getActorKeyForUser(authUser),
          name: authUser.name,
          username: authUser.username,
          department: authUser.department || '-',
          whatsappNumber: authUser.whatsappNumber,
          isOwner: Boolean(authUser.isOwner),
          permissions: authUser.permissions,
        }),
      });
    }

    if (pathname === '/api/aston/chat' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const body = (await request.json().catch(() => ({}))) as {
          messages?: unknown;
          photoDataUrl?: unknown;
          photoFileName?: unknown;
        };
        const rawMessages = Array.isArray(body.messages) ? body.messages : [];
        const messages: AstonChatMessageInput[] = rawMessages
          .filter(
            (m: unknown): m is { role: 'user' | 'assistant'; text: string } =>
              Boolean(
                m &&
                  typeof m === 'object' &&
                  ((m as { role?: unknown }).role === 'user' ||
                    (m as { role?: unknown }).role === 'assistant') &&
                  typeof (m as { text?: unknown }).text === 'string'
              )
          )
          .map((m) => ({ role: m.role, text: m.text.slice(0, 2000) }));

        const result = await runAstonChat({
          apiKey: (this.env.GEMINI_API_KEY || '').trim(),
          user: {
            userKey: this.getActorKeyForUser(authUser),
            name: authUser.name,
            username: authUser.username,
            department: authUser.department || '-',
            whatsappNumber: authUser.whatsappNumber,
            isOwner: Boolean(authUser.isOwner),
            permissions: authUser.permissions,
          },
          stores: {
            foStore: this.foStore,
            modStore: this.modStore,
            hkStore: this.hkStore,
            mealStore: this.mealStore,
            salesStore: this.salesStore,
            fleetStore: this.fleetStore,
            signageSnapshot:
              authUser.isOwner || authUser.permissions.includes('signage')
                ? {
                    screens: this.signageDb.screens.map((s) => ({
                      id: s.id,
                      slug: s.slug,
                      screenName: s.screenName,
                      location: s.location,
                      isEnabled: s.isEnabled,
                      orientation: s.orientation,
                    })),
                    events: this.signageDb.events.map((e) => ({
                      id: e.id,
                      title: e.title,
                      isEnabled: e.isActive,
                      startDate: e.startDate,
                      endDate: e.endDate,
                      startTime: e.startTime,
                      endTime: e.endTime,
                      screenIds: e.screenIds,
                    })),
                  }
                : undefined,
            remoteDirectory:
              authUser.isOwner || authUser.permissions.includes('remote')
                ? this.buildDirectorySnapshot()
                : undefined,
            usersSummary:
              authUser.isOwner || authUser.permissions.includes('users')
                ? {
                    users: this.usersDb.users.map((u) => ({
                      id: u.id,
                      displayName: u.displayName,
                      username: u.username,
                      department: u.department,
                      isActive: u.isActive,
                      isOwner: u.isOwner,
                      permissions: u.permissions,
                    })),
                    pendingRequests: this.usersDb.accessRequests.map((r) => ({
                      id: r.id,
                      displayName: r.displayName,
                      department: r.department,
                      status: r.status,
                      requestedAt: r.createdAt,
                    })),
                  }
                : undefined,
          },
          messages,
          photoDataUrl:
            typeof body.photoDataUrl === 'string' ? body.photoDataUrl : undefined,
          photoFileName:
            typeof body.photoFileName === 'string'
              ? body.photoFileName.slice(0, 140)
              : undefined,
        });
        return jsonResponse(result);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Asisten Aston gagal memproses pesan.';
        const status = message.includes('GEMINI_API_KEY')
          ? 503
          : message.includes('Format foto') || message.includes('Ukuran foto')
            ? 400
            : 502;
        return jsonResponse({ error: message }, status);
      }
    }

    if (pathname === '/api/aston/execute' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const body = (await request.json().catch(() => ({}))) as {
        actionType?: unknown;
        payload?: unknown;
        photoDataUrl?: unknown;
        photoFileName?: unknown;
      };
      const actionType = String(body.actionType || '') as AstonActionType;
      const payload = (
        body.payload && typeof body.payload === 'object' ? body.payload : {}
      ) as Record<string, unknown>;
      const photoDataUrl =
        typeof body.photoDataUrl === 'string' ? body.photoDataUrl.trim() : '';
      const photoFileName =
        typeof body.photoFileName === 'string'
          ? body.photoFileName.trim().slice(0, 140)
          : '';
      const hasPerm = (perms: MenuPermissionKey[]) =>
        Boolean(
          authUser.isOwner ||
            perms.some((p) => authUser.permissions.includes(p))
        );
      const actor = this.toFoActor(authUser);

      try {
        if (actionType === 'fo_fuel_log') {
          if (!hasPerm(['fo', 'fo-fuel'])) {
            return jsonResponse(
              { error: 'Akun Anda tidak memiliki izin input BBM.' },
              403
            );
          }
          let receiptDriveFileId: string | undefined;
          let receiptDriveUrl: string | undefined;
          let savedFileName: string | undefined;
          if (photoDataUrl.startsWith('data:image/')) {
            const decoded = decodeAstonPhotoDataUrl(photoDataUrl);
            const photoId = `astp-${randomHex(6)}`;
            await this.ctx.storage.put(`astonPhoto:${photoId}`, decoded.base64);
            receiptDriveFileId = photoId;
            receiptDriveUrl = `/api/aston/photos/${photoId}`;
            savedFileName = photoFileName || `${photoId}.jpg`;
          }
          const log = this.foStore.createFuelLog(
            {
              vehicleId: String(payload.vehicleId || ''),
              currentKm: Number(payload.currentKm),
              totalAmountIdr: Number(payload.totalAmountIdr),
              locationLabel:
                typeof payload.locationLabel === 'string'
                  ? payload.locationLabel
                  : undefined,
              receiptDriveFileId,
              receiptDriveUrl,
              receiptFileName: savedFileName,
            },
            actor
          );
          this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
          const card: AstonReportCard = {
            id: `card-fuel-${log.id}`,
            kind: 'fo_fuel',
            title: 'Pengisian BBM Berhasil Dicatat',
            subtitle: `${log.vehicleName} (${log.plateNumber || '-'})`,
            kpis: [
              { label: 'Odo KM', value: `${log.previousKm} → ${log.currentKm}`, tone: 'sky' },
              { label: 'Volume', value: `${log.liters} L`, tone: 'emerald' },
              { label: 'Total', value: `Rp ${log.totalAmountIdr.toLocaleString('id-ID')}`, tone: 'amber' },
            ],
            rows: [
              {
                primary: log.fuelTypeName,
                secondary: `${log.locationLabel} · oleh ${log.operatorName}`,
                badge: receiptDriveUrl ? 'Dengan Foto' : 'Tanpa Foto',
                badgeTone: receiptDriveUrl ? 'emerald' : 'default',
                ...(receiptDriveUrl
                  ? { linkUrl: receiptDriveUrl, linkLabel: 'Lihat Foto' }
                  : {}),
              },
            ],
            navTarget: { tab: 'fo', subTab: 'fuel', label: 'Buka Menu BBM' },
          };
          return jsonResponse(
            {
              ok: true,
              message: `Berhasil mencatat isi BBM ${log.vehicleName} (${log.plateNumber || '-'}) KM ${log.currentKm} sebesar Rp ${log.totalAmountIdr.toLocaleString('id-ID')}.`,
              card,
              record: log,
            },
            201
          );
        }

        if (actionType === 'fo_car_log') {
          if (!hasPerm(['fo', 'fo-car-log'])) {
            return jsonResponse(
              { error: 'Akun Anda tidak memiliki izin input Car Log.' },
              403
            );
          }
          const direction: CarLogDirection =
            String(payload.direction || '').toUpperCase() === 'IN' ? 'IN' : 'OUT';
          const log = this.foStore.createCarLog(
            {
              vehicleId: String(payload.vehicleId || ''),
              currentKm: Number(payload.currentKm),
              direction,
              notes:
                typeof payload.notes === 'string' ? payload.notes : undefined,
            },
            actor
          );
          this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
          const card: AstonReportCard = {
            id: `card-car-${log.id}`,
            kind: 'fo_car_log',
            title: `Car Log (${log.direction}) Tersimpan`,
            subtitle: `${log.vehicleName} (${log.plateNumber || '-'})`,
            kpis: [
              { label: 'Status', value: log.direction, tone: log.direction === 'OUT' ? 'amber' : 'emerald' },
              { label: 'Odo KM', value: `${log.previousKm} → ${log.currentKm}`, tone: 'sky' },
            ],
            rows: [
              {
                primary: log.driverName,
                secondary: log.notes || 'Tanpa catatan tambahan',
                badge: log.direction,
                badgeTone: log.direction === 'OUT' ? 'amber' : 'emerald',
              },
            ],
            navTarget: { tab: 'fo', subTab: 'car-log', label: 'Buka Car Log' },
          };
          return jsonResponse(
            {
              ok: true,
              message: `Berhasil mencatat Car Log ${log.direction} untuk ${log.vehicleName} pada KM ${log.currentKm}.`,
              card,
              record: log,
            },
            201
          );
        }

        if (actionType === 'fo_offer_handle') {
          if (!hasPerm(['fo', 'fo-offer-handle'])) {
            return jsonResponse(
              { error: 'Akun Anda tidak memiliki izin input Offer Handle.' },
              403
            );
          }
          const offer = this.foStore.createOfferHandle(
            {
              roomNumber:
                typeof payload.roomNumber === 'string' ? payload.roomNumber : '',
              guestName:
                typeof payload.guestName === 'string' ? payload.guestName : '',
              detail: typeof payload.detail === 'string' ? payload.detail : '',
              department:
                typeof payload.department === 'string'
                  ? payload.department
                  : undefined,
              priority:
                typeof payload.priority === 'string' ? payload.priority : undefined,
            },
            actor
          );
          this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
          const card: AstonReportCard = {
            id: `card-off-${offer.id}`,
            kind: 'fo_offers',
            title: 'Offer Handle Berhasil Dibuat',
            subtitle: `${offer.roomNumber ? `Kamar ${offer.roomNumber}` : ''}${offer.roomNumber && offer.guestName ? ' · ' : ''}${offer.guestName || ''}`,
            kpis: [
              { label: 'Departemen', value: offer.department, tone: 'sky' },
              { label: 'Prioritas', value: offer.priority, tone: 'amber' },
            ],
            rows: [{ primary: offer.detail, badge: 'PENDING', badgeTone: 'amber' }],
            navTarget: { tab: 'fo', subTab: 'offer-handle', label: 'Buka Offer Handle' },
          };
          return jsonResponse(
            {
              ok: true,
              message: `Offer Handle berhasil dibuat dan dikirim ke ${offer.department}.`,
              card,
              record: offer,
            },
            201
          );
        }

        if (actionType === 'work_order') {
          if (!hasPerm(['workorder'])) {
            return jsonResponse(
              { error: 'Akun Anda tidak memiliki izin membuat Work Order.' },
              403
            );
          }
          const created = this.foStore.createWorkOrder(
            {
              roomNumber:
                typeof payload.roomNumber === 'string' ? payload.roomNumber : '',
              title: typeof payload.title === 'string' ? payload.title : '',
              detail: typeof payload.detail === 'string' ? payload.detail : '',
              department:
                typeof payload.department === 'string' ? payload.department : '',
              priority:
                typeof payload.priority === 'string' ? payload.priority : undefined,
            },
            actor
          );
          const admins = this.findDepartmentAdmins(created.department)
            .filter((a) => Boolean(a.whatsappNumber))
            .map((a) => ({
              displayName: a.displayName,
              whatsappNumber: a.whatsappNumber!,
            }));
          const waNotification = await dispatchWorkOrderWhatsApp({
            workOrder: created,
            admins,
            gateway: this.foStore.getWaGatewayConfig(),
            envFallback: {
              fonnteToken: this.env.FONNTE_TOKEN,
              webhookUrl: this.env.WA_GATEWAY_URL,
              webhookToken: this.env.WA_GATEWAY_TOKEN,
            },
            portalUrl: url.origin,
          });
          const workOrder =
            this.foStore.attachWorkOrderWaDispatch(
              created.id,
              waNotification,
              actor
            ) ?? created;
          this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
          const card: AstonReportCard = {
            id: `card-wo-${workOrder.id}`,
            kind: 'workorder',
            title: 'Work Order Berhasil Dibuat',
            subtitle: `${workOrder.title} · ${workOrder.department}`,
            kpis: [
              { label: 'Area', value: workOrder.roomNumber || '-', tone: 'sky' },
              { label: 'Prioritas', value: workOrder.priority, tone: 'amber' },
            ],
            rows: [{ primary: workOrder.detail, badge: 'PENDING', badgeTone: 'amber' }],
            navTarget: { tab: 'workorder', label: 'Buka Work Order' },
          };
          return jsonResponse(
            {
              ok: true,
              message: `Work Order "${workOrder.title}" berhasil dibuat untuk departemen ${workOrder.department}.`,
              card,
              record: workOrder,
            },
            201
          );
        }

        return jsonResponse({ error: 'Jenis aksi Aston tidak dikenali.' }, 400);
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan data melalui Aston.',
          },
          400
        );
      }
    }

    if (pathname.startsWith('/api/aston/photos/') && method === 'GET') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'fo',
        'fo-fuel',
        'fo-settings',
      ]);
      if (errorResponse) return errorResponse;
      const photoId = decodeURIComponent(
        pathname.slice('/api/aston/photos/'.length)
      ).trim();
      if (!isValidAstonPhotoId(photoId)) {
        return jsonResponse({ error: 'ID foto tidak valid.' }, 400);
      }
      const storedBase64 = await this.ctx.storage.get<string>(
        `astonPhoto:${photoId}`
      );
      if (!storedBase64) {
        return jsonResponse({ error: 'Foto tidak ditemukan.' }, 404);
      }
      const bytes = decodeBase64ToBytes(storedBase64);
      return new Response(bytes as unknown as BodyInit, {
        status: 200,
        headers: {
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'private, max-age=86400',
        },
      });
    }

    if (pathname === '/api/transcribe' && method === 'POST') {
      const { errorResponse } = await this.requireRegisteredUser(request);
      if (errorResponse) return errorResponse;
      try {
        const body = (await request.json().catch(() => ({}))) as {
          audioBase64?: unknown;
          mimeType?: unknown;
        };
        const audioBase64 =
          typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
        const rawMime =
          typeof body.mimeType === 'string'
            ? body.mimeType.trim().toLowerCase()
            : 'audio/webm';
        if (!audioBase64 || audioBase64.length > 8 * 1024 * 1024) {
          return jsonResponse(
            { error: 'Data audio tidak valid atau terlalu besar.' },
            400
          );
        }
        const normalizedMime = rawMime.split(';')[0];
        const apiKey = (this.env.GEMINI_API_KEY || '').trim();
        if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
          return jsonResponse(
            {
              error:
                'Transkripsi server memerlukan GEMINI_API_KEY di panel Secrets.',
            },
            503
          );
        }
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-transcribe:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'User-Agent': 'aistudio-build',
            },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { inlineData: { mimeType: normalizedMime, data: audioBase64 } },
                    {
                      text: 'Transcribe this spoken audio accurately in Indonesian. Return ONLY the exact spoken words without timestamps, labels, or commentary. If silent or unintelligible, return an empty string.',
                    },
                  ],
                },
              ],
            }),
          }
        );
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          error?: { message?: string };
        };
        if (!res.ok) {
          return jsonResponse(
            { error: data.error?.message || 'Gagal mentranskripsi suara.' },
            502
          );
        }
        const text = (data.candidates?.[0]?.content?.parts ?? [])
          .map((p) => p.text || '')
          .join('')
          .trim();
        return jsonResponse({ text });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal mentranskripsi suara.',
          },
          502
        );
      }
    }

    if (pathname === '/api/hk/settings/areas' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const area = this.hkStore.createArea(body, toHkActor(authUser));
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse(
          { ok: true, area, state: this.hkStore.getSnapshot(undefined, true) },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal menambah area PA.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/settings/areas/') &&
      !pathname.includes('/questions') &&
      method === 'PUT'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const areaId = decodeURIComponent(
          pathname.slice('/api/hk/settings/areas/'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const area = this.hkStore.updateArea(areaId, body, toHkActor(authUser));
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse({
          ok: true,
          area,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal memperbarui area PA.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/settings/areas/') &&
      !pathname.includes('/questions') &&
      method === 'DELETE'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const areaId = decodeURIComponent(
          pathname.slice('/api/hk/settings/areas/'.length)
        ).trim();
        this.hkStore.deleteArea(areaId, toHkActor(authUser));
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse({
          ok: true,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal menghapus area PA.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/settings/areas/') &&
      pathname.endsWith('/questions') &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const areaId = decodeURIComponent(
          pathname.slice('/api/hk/settings/areas/'.length, -'/questions'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const question = this.hkStore.createQuestion(
          areaId,
          body,
          toHkActor(authUser)
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse(
          {
            ok: true,
            question,
            state: this.hkStore.getSnapshot(undefined, true),
          },
          201
        );
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menambah pertanyaan PA.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/settings/areas/') &&
      pathname.includes('/questions/') &&
      pathname.endsWith('/move') &&
      method === 'POST'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const rest = pathname.slice('/api/hk/settings/areas/'.length);
        const qMarker = '/questions/';
        const qIdx = rest.indexOf(qMarker);
        const areaId = decodeURIComponent(rest.slice(0, qIdx)).trim();
        const questionId = decodeURIComponent(
          rest.slice(qIdx + qMarker.length, -'/move'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as {
          direction?: string;
        };
        const direction = body?.direction === 'up' ? 'up' : 'down';
        const questions = this.hkStore.moveQuestion(
          areaId,
          questionId,
          direction,
          toHkActor(authUser)
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse({
          ok: true,
          questions,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memindahkan urutan pertanyaan PA.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/settings/areas/') &&
      pathname.includes('/questions/') &&
      !pathname.endsWith('/move') &&
      method === 'PUT'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const rest = pathname.slice('/api/hk/settings/areas/'.length);
        const qMarker = '/questions/';
        const qIdx = rest.indexOf(qMarker);
        const areaId = decodeURIComponent(rest.slice(0, qIdx)).trim();
        const questionId = decodeURIComponent(
          rest.slice(qIdx + qMarker.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const question = this.hkStore.updateQuestion(
          areaId,
          questionId,
          body,
          toHkActor(authUser)
        );
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse({
          ok: true,
          question,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memperbarui pertanyaan PA.',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/hk/settings/areas/') &&
      pathname.includes('/questions/') &&
      !pathname.endsWith('/move') &&
      method === 'DELETE'
    ) {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const rest = pathname.slice('/api/hk/settings/areas/'.length);
        const qMarker = '/questions/';
        const qIdx = rest.indexOf(qMarker);
        const areaId = decodeURIComponent(rest.slice(0, qIdx)).trim();
        const questionId = decodeURIComponent(
          rest.slice(qIdx + qMarker.length)
        ).trim();
        this.hkStore.deleteQuestion(areaId, questionId, toHkActor(authUser));
        this.ctx.waitUntil(
          this.hkStore.autoSyncToGoogleSheetsIfEnabled(doHkPhotoLoader)
        );
        return jsonResponse({
          ok: true,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menghapus pertanyaan PA.',
          },
          400
        );
      }
    }

    if (pathname === '/api/hk/settings/sheets/config' && method === 'PUT') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = toHkActor(authUser);
      try {
        const body = (await request.json().catch(() => ({}))) as {
          enabled?: boolean;
          scriptUrl?: string;
          scriptSecret?: string;
          clearSecret?: boolean;
        };
        const sheetsSync = this.hkStore.updateSheetsSyncConfig(
          {
            enabled:
              typeof body.enabled === 'boolean' ? body.enabled : undefined,
            scriptUrl:
              typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
            scriptSecret:
              typeof body.scriptSecret === 'string'
                ? body.scriptSecret
                : undefined,
            clearSecret: Boolean(body.clearSecret),
          },
          actor
        );
        return jsonResponse({
          ok: true,
          sheetsSync,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan konfigurasi Spreadsheet HK.',
          },
          400
        );
      }
    }

    if (pathname === '/api/hk/settings/sheets/test' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'hk-settings'
      );
      if (errorResponse) return errorResponse;
      try {
        const body = (await request.json().catch(() => ({}))) as {
          scriptUrl?: string;
          scriptSecret?: string;
        };
        const result = await this.hkStore.testGoogleSheetsConnection({
          scriptUrl:
            typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
          scriptSecret:
            typeof body.scriptSecret === 'string'
              ? body.scriptSecret
              : undefined,
        });
        return jsonResponse({
          ok: true,
          ...result,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menguji koneksi Spreadsheet HK.',
          },
          400
        );
      }
    }

    if (pathname === '/api/hk/settings/sheets/sync' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = toHkActor(authUser);
      try {
        const result = await this.hkStore.syncToGoogleSheetsNow(
          actor,
          doHkPhotoLoader
        );
        return jsonResponse({
          ok: true,
          ...result,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal sinkronisasi ke Spreadsheet HK.',
          },
          400
        );
      }
    }

    if (pathname === '/api/hk/settings/sheets/pull' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      const actor = toHkActor(authUser);
      try {
        const result = await this.hkStore.pullFromGoogleSheets(actor);
        return jsonResponse({
          ok: true,
          ...result,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memulihkan data dari Spreadsheet HK.',
          },
          400
        );
      }
    }

    // ------------------------------------------------------------------------
    // Finance -> FB Store Endpoints
    // ------------------------------------------------------------------------
    if (pathname.startsWith('/api/finance/fb/')) {
      const FINANCE_FB_PERMS: MenuPermissionKey[] = [
        'finance-fb-in',
        'finance-fb-out',
        'finance-fb-adjust',
        'finance-fb-settings',
      ];
      const toFbActor = (user: ResolvedSessionUser): FbActorInfo => ({
        userKey: user.username?.trim()
          ? `staff:${user.username.trim().toLowerCase()}`
          : `staff:${(user.email || '').trim().toLowerCase()}`,
        displayName: user.name || user.username || user.email || 'Staff',
        department: user.department || 'Finance',
      });
      const canFinanceSettings = (user: ResolvedSessionUser): boolean =>
        Boolean(user.isOwner || user.permissions.includes('finance-fb-settings'));

      if (pathname === '/api/finance/fb/state' && method === 'GET') {
        const { user: authUser, errorResponse } =
          await this.requireAnyMenuPermission(request, FINANCE_FB_PERMS);
        if (errorResponse || !authUser) return errorResponse!;
        return jsonResponse({
          ok: true,
          state: this.financeStore.getSnapshot(canFinanceSettings(authUser)),
        });
      }

      if (pathname === '/api/finance/fb/articles/template-csv' && method === 'GET') {
        const { errorResponse } = await this.requireAnyMenuPermission(
          request,
          FINANCE_FB_PERMS
        );
        if (errorResponse) return errorResponse;
        return new Response(this.financeStore.buildArticleCsvTemplate(), {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition':
              'attachment; filename="template-artikel-fb-store.csv"',
            'Cache-Control': 'no-store',
          },
        });
      }

      if (pathname === '/api/finance/fb/export/stock-csv' && method === 'GET') {
        const { errorResponse } = await this.requireAnyMenuPermission(
          request,
          FINANCE_FB_PERMS
        );
        if (errorResponse) return errorResponse;
        return new Response(this.financeStore.exportStockCsv(), {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="stok-fb-store.csv"',
            'Cache-Control': 'no-store',
          },
        });
      }

      if (pathname === '/api/finance/fb/export/movements-csv' && method === 'GET') {
        const { errorResponse } = await this.requireAnyMenuPermission(
          request,
          FINANCE_FB_PERMS
        );
        if (errorResponse) return errorResponse;
        const type = url.searchParams.get('type') || undefined;
        const dateFrom = url.searchParams.get('dateFrom') || undefined;
        const dateTo = url.searchParams.get('dateTo') || undefined;
        return new Response(
          this.financeStore.exportMovementsCsv({ type, dateFrom, dateTo }),
          {
            status: 200,
            headers: {
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': 'attachment; filename="mutasi-fb-store.csv"',
              'Cache-Control': 'no-store',
            },
          }
        );
      }

      if (pathname === '/api/finance/fb/articles' && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'finance-fb-settings');
        if (errorResponse || !authUser) return errorResponse!;
        try {
          const body = (await request.json().catch(() => ({}))) as Record<
            string,
            unknown
          >;
          const article = this.financeStore.createArticle(
            body,
            toFbActor(authUser)
          );
          this.ctx.waitUntil(
            this.financeStore.autoSyncToGoogleSheetsIfEnabled()
          );
          return jsonResponse({
            ok: true,
            article,
            state: this.financeStore.getSnapshot(true),
          });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menambahkan artikel F&B.',
            },
            400
          );
        }
      }

      if (
        pathname === '/api/finance/fb/articles/import-csv' &&
        method === 'POST'
      ) {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'finance-fb-settings');
        if (errorResponse || !authUser) return errorResponse!;
        try {
          const body = (await request.json().catch(() => ({}))) as {
            csvText?: string;
            updateExistingStock?: boolean;
          };
          const summary = this.financeStore.importArticlesFromCsv(
            String(body?.csvText || ''),
            toFbActor(authUser),
            { updateExistingStock: Boolean(body?.updateExistingStock) }
          );
          if (summary.createdCount > 0 || summary.updatedCount > 0) {
            this.ctx.waitUntil(
              this.financeStore.autoSyncToGoogleSheetsIfEnabled()
            );
          }
          return jsonResponse({
            ok: true,
            summary,
            state: this.financeStore.getSnapshot(true),
          });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal mengimpor file CSV artikel.',
            },
            400
          );
        }
      }

      if (
        pathname.startsWith('/api/finance/fb/articles/') &&
        method === 'PUT'
      ) {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'finance-fb-settings');
        if (errorResponse || !authUser) return errorResponse!;
        try {
          const id = decodeURIComponent(
            pathname.slice('/api/finance/fb/articles/'.length)
          ).trim();
          const body = (await request.json().catch(() => ({}))) as Record<
            string,
            unknown
          >;
          const article = this.financeStore.updateArticle(
            id,
            body,
            toFbActor(authUser)
          );
          this.ctx.waitUntil(
            this.financeStore.autoSyncToGoogleSheetsIfEnabled()
          );
          return jsonResponse({
            ok: true,
            article,
            state: this.financeStore.getSnapshot(true),
          });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal memperbarui artikel F&B.',
            },
            400
          );
        }
      }

      if (
        pathname.startsWith('/api/finance/fb/articles/') &&
        method === 'DELETE'
      ) {
        const { errorResponse } = await this.requireMenuPermission(
          request,
          'finance-fb-settings'
        );
        if (errorResponse) return errorResponse;
        try {
          const id = decodeURIComponent(
            pathname.slice('/api/finance/fb/articles/'.length)
          ).trim();
          const removed = this.financeStore.deleteArticle(id);
          this.ctx.waitUntil(
            this.financeStore
              .syncDeletionToSheetsIfEnabled('article', removed.id)
              .then(() => this.financeStore.autoSyncToGoogleSheetsIfEnabled())
          );
          return jsonResponse({
            ok: true,
            state: this.financeStore.getSnapshot(true),
          });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menghapus artikel F&B.',
            },
            400
          );
        }
      }

      if (pathname === '/api/finance/fb/stock-in' && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'finance-fb-in');
        if (errorResponse || !authUser) return errorResponse!;
        try {
          const body = (await request.json().catch(() => ({}))) as Record<
            string,
            unknown
          >;
          const result = this.financeStore.recordStockIn(
            body,
            toFbActor(authUser)
          );
          this.ctx.waitUntil(
            this.financeStore.autoSyncToGoogleSheetsIfEnabled()
          );
          return jsonResponse({
            ok: true,
            ...result,
            state: this.financeStore.getSnapshot(canFinanceSettings(authUser)),
          });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal mencatat barang masuk.',
            },
            400
          );
        }
      }

      if (pathname === '/api/finance/fb/stock-out' && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'finance-fb-out');
        if (errorResponse || !authUser) return errorResponse!;
        try {
          const body = (await request.json().catch(() => ({}))) as Record<
            string,
            unknown
          >;
          const result = this.financeStore.recordStockOut(
            body,
            toFbActor(authUser)
          );
          this.ctx.waitUntil(
            this.financeStore.autoSyncToGoogleSheetsIfEnabled()
          );
          return jsonResponse({
            ok: true,
            ...result,
            state: this.financeStore.getSnapshot(canFinanceSettings(authUser)),
          });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal mencatat barang keluar.',
            },
            400
          );
        }
      }

      if (pathname === '/api/finance/fb/adjust' && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'finance-fb-adjust');
        if (errorResponse || !authUser) return errorResponse!;
        try {
          const body = (await request.json().catch(() => ({}))) as Record<
            string,
            unknown
          >;
          const result = this.financeStore.recordAdjustment(
            body,
            toFbActor(authUser)
          );
          this.ctx.waitUntil(
            this.financeStore.autoSyncToGoogleSheetsIfEnabled()
          );
          return jsonResponse({
            ok: true,
            ...result,
            state: this.financeStore.getSnapshot(canFinanceSettings(authUser)),
          });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menyimpan adjustment stok.',
            },
            400
          );
        }
      }

      if (
        pathname.startsWith('/api/finance/fb/movements/') &&
        method === 'DELETE'
      ) {
        const { user: authUser, errorResponse } =
          await this.requireAnyMenuPermission(request, [
            'finance-fb-adjust',
            'finance-fb-settings',
          ]);
        if (errorResponse || !authUser) return errorResponse!;
        try {
          const id = decodeURIComponent(
            pathname.slice('/api/finance/fb/movements/'.length)
          ).trim();
          const { removed } = this.financeStore.deleteMovement(id);
          this.ctx.waitUntil(
            this.financeStore
              .syncDeletionToSheetsIfEnabled('movement', removed.id)
              .then(() => this.financeStore.autoSyncToGoogleSheetsIfEnabled())
          );
          return jsonResponse({
            ok: true,
            state: this.financeStore.getSnapshot(canFinanceSettings(authUser)),
          });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal membatalkan mutasi.',
            },
            400
          );
        }
      }

      if (pathname === '/api/finance/fb/sheets/config' && method === 'POST') {
        const { errorResponse } = await this.requireMenuPermission(
          request,
          'finance-fb-settings'
        );
        if (errorResponse) return errorResponse;
        try {
          const body = (await request.json().catch(() => ({}))) as Record<
            string,
            unknown
          >;
          const sheetsSync = this.financeStore.updateSheetsSyncConfig(body);
          return jsonResponse({
            ok: true,
            sheetsSync,
            state: this.financeStore.getSnapshot(true),
          });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menyimpan konfigurasi Spreadsheet Finance.',
            },
            400
          );
        }
      }

      if (pathname === '/api/finance/fb/sheets/test' && method === 'POST') {
        const { errorResponse } = await this.requireMenuPermission(
          request,
          'finance-fb-settings'
        );
        if (errorResponse) return errorResponse;
        try {
          const result = await this.financeStore.testSheetsConnection();
          return jsonResponse({
            ok: true,
            ...result,
            state: this.financeStore.getSnapshot(true),
          });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menguji koneksi Spreadsheet Finance.',
            },
            400
          );
        }
      }

      if (pathname === '/api/finance/fb/sheets/sync' && method === 'POST') {
        const { errorResponse } = await this.requireMenuPermission(
          request,
          'finance-fb-settings'
        );
        if (errorResponse) return errorResponse;
        try {
          const result = await this.financeStore.syncToGoogleSheetsNow();
          return jsonResponse({
            ok: true,
            ...result,
            state: this.financeStore.getSnapshot(true),
          });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal sinkronisasi ke Spreadsheet Finance.',
            },
            400
          );
        }
      }

      if (pathname === '/api/finance/fb/sheets/pull' && method === 'POST') {
        const { errorResponse } = await this.requireMenuPermission(
          request,
          'finance-fb-settings'
        );
        if (errorResponse) return errorResponse;
        try {
          const result = await this.financeStore.pullFromGoogleSheets();
          return jsonResponse({
            ok: true,
            ...result,
            state: this.financeStore.getSnapshot(true),
          });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal memulihkan data dari Spreadsheet Finance.',
            },
            400
          );
        }
      }
    }

    // ------------------------------------------------------------------------
    // Remote PC Directory Endpoint
    // ------------------------------------------------------------------------
    if (pathname === '/api/directory' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'remote'
      );
      if (errorResponse) return errorResponse;
      return jsonResponse({ devices: this.buildDirectorySnapshot() });
    }

    if (pathname === '/api/remote/admin-password/status' && method === 'GET') {
      const { errorResponse } = await this.requireRemoteAdmin(request);
      if (errorResponse) return errorResponse;
      const envConfigured = Boolean(
        (this.env.ADMIN_REMOTE_PASSCODE || '').trim().length >= 4
      );
      return jsonResponse({
        configured: Boolean(this.adminRemoteConfig) || envConfigured,
        updatedAt: this.adminRemoteConfig?.updatedAt ?? null,
        viaEnv: envConfigured && !this.adminRemoteConfig,
      });
    }

    if (pathname === '/api/remote/admin-password' && method === 'PUT') {
      const { errorResponse } = await this.requireRemoteAdmin(request);
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as {
        fixPassword?: unknown;
      };
      const raw =
        typeof body.fixPassword === 'string' ? body.fixPassword.trim() : '';
      if (raw.length < 4 || raw.length > 32) {
        return jsonResponse(
          { error: 'Fix Password Admin harus 4–32 karakter.' },
          400
        );
      }
      const salt = randomHex(16);
      const hashHex = await hashPasscodeWeb(raw, salt);
      const next: AdminRemoteConfig = {
        passcodeSalt: salt,
        passcodeHashHex: hashHex,
        updatedAt: Date.now(),
      };
      this.adminRemoteConfig = next;
      await this.ctx.storage.put('adminRemoteConfig', next);
      return jsonResponse({
        ok: true,
        configured: true,
        updatedAt: next.updatedAt,
      });
    }

    if (pathname === '/api/remote/admin-password' && method === 'DELETE') {
      const { errorResponse } = await this.requireRemoteAdmin(request);
      if (errorResponse) return errorResponse;
      this.adminRemoteConfig = null;
      await this.ctx.storage.delete('adminRemoteConfig');
      const envConfigured = Boolean(
        (this.env.ADMIN_REMOTE_PASSCODE || '').trim().length >= 4
      );
      return jsonResponse({
        ok: true,
        configured: envConfigured,
        updatedAt: null,
      });
    }

    // ------------------------------------------------------------------------
    // Digital Signage API & Live SSE
    // ------------------------------------------------------------------------
    if (pathname === '/api/signage/state' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'signage'
      );
      if (errorResponse) return errorResponse;
      return jsonResponse(this.getSignageState());
    }

    if (pathname.startsWith('/api/signage/screen/') && method === 'GET') {
      const slug = decodeURIComponent(
        pathname.slice('/api/signage/screen/'.length)
      ).trim();
      if (!slug) {
        return jsonResponse({ error: 'Slug screen wajib diisi.' }, 400);
      }
      return jsonResponse(this.getPublicScreenPayload(slug));
    }

    if (pathname.startsWith('/api/signage/stream/') && method === 'GET') {
      const rawChannel = decodeURIComponent(
        pathname.slice('/api/signage/stream/'.length)
      ).trim();
      if (rawChannel !== '__admin__' && !/^[a-z0-9-]{1,80}$/.test(rawChannel)) {
        return jsonResponse({ error: 'Channel signage tidak valid.' }, 400);
      }
      if (rawChannel === '__admin__') {
        const { errorResponse } = await this.requireMenuPermission(
          request,
          'signage'
        );
        if (errorResponse) return errorResponse;
      }

      const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
      const writer = writable.getWriter();

      let clients = this.signageSseClients.get(rawChannel);
      if (!clients) {
        clients = new Set();
        this.signageSseClients.set(rawChannel, clients);
      }
      clients.add(writer);

      const initialEvent = rawChannel === '__admin__' ? 'state' : 'playlist';
      const initialPayload =
        rawChannel === '__admin__'
          ? this.getSignageState()
          : this.getPublicScreenPayload(rawChannel);
      void writer
        .write(
          this.textEncoder.encode(
            `event: ${initialEvent}\ndata: ${JSON.stringify(initialPayload)}\n\n`
          )
        )
        .catch(() => {
          clients?.delete(writer);
        });

      if (rawChannel !== '__admin__') {
        this.broadcastSignageAdminState();
      }

      request.signal.addEventListener('abort', () => {
        const set = this.signageSseClients.get(rawChannel);
        if (set) {
          set.delete(writer);
          if (set.size === 0) {
            this.signageSseClients.delete(rawChannel);
          }
        }
        writer.close().catch(() => {});
        if (rawChannel !== '__admin__') {
          this.broadcastSignageAdminState();
        }
      });

      return new Response(readable, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        },
      });
    }

    if (pathname === '/api/signage/screens' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'signage'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as {
        propertyName?: string;
        location?: string;
        screenName?: string;
        isEnabled?: boolean;
        orientation?: 'landscape' | 'portrait';
        fitMode?: 'cover' | 'contain';
        muteVideo?: boolean;
      };
      const propertyName = String(body.propertyName || 'Aston Inn Mataram').trim();
      const location = String(body.location || '').trim();
      const screenName = String(body.screenName || '').trim();
      if (!location || !screenName) {
        return jsonResponse(
          { error: 'Lokasi dan Nama Screen wajib diisi.' },
          400
        );
      }

      const base =
        `${location}-${screenName}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 48) || 'screen';
      let slug = base;
      let counter = 2;
      while (this.signageDb.screens.some((s) => s.slug === slug)) {
        slug = `${base}-${counter}`;
        counter++;
      }

      const now = new Date().toISOString();
      const screen: SignageScreen = {
        id: `scr-${crypto.randomUUID().slice(0, 8)}`,
        slug,
        propertyName: propertyName.slice(0, 120) || 'Aston Inn Mataram',
        location: location.slice(0, 120),
        screenName: screenName.slice(0, 120),
        isEnabled: body.isEnabled ?? true,
        orientation: body.orientation === 'portrait' ? 'portrait' : 'landscape',
        fitMode: body.fitMode === 'contain' ? 'contain' : 'cover',
        muteVideo: body.muteVideo ?? true,
        createdAt: now,
        updatedAt: now,
      };
      this.signageDb.screens = [...this.signageDb.screens, screen];
      this.saveSignageDb();
      this.broadcastSignageUpdates();
      this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
      return jsonResponse(screen, 201);
    }

    if (pathname.startsWith('/api/signage/screens/') && method === 'PUT') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'signage'
      );
      if (errorResponse) return errorResponse;
      const id = decodeURIComponent(
        pathname.slice('/api/signage/screens/'.length)
      ).trim();
      const idx = this.signageDb.screens.findIndex((s) => s.id === id);
      if (idx === -1) {
        return jsonResponse({ error: 'Screen tidak ditemukan.' }, 404);
      }
      const body = (await request.json().catch(() => ({}))) as Partial<{
        propertyName: string;
        location: string;
        screenName: string;
        isEnabled: boolean;
        orientation: 'landscape' | 'portrait';
        fitMode: 'cover' | 'contain';
        muteVideo: boolean;
      }>;
      const existing = this.signageDb.screens[idx];
      const updated: SignageScreen = {
        ...existing,
        ...(body.propertyName !== undefined
          ? {
              propertyName:
                String(body.propertyName).trim().slice(0, 120) ||
                'Aston Inn Mataram',
            }
          : {}),
        ...(body.location !== undefined
          ? {
              location:
                String(body.location).trim().slice(0, 120) || existing.location,
            }
          : {}),
        ...(body.screenName !== undefined
          ? {
              screenName:
                String(body.screenName).trim().slice(0, 120) ||
                existing.screenName,
            }
          : {}),
        ...(body.isEnabled !== undefined
          ? { isEnabled: Boolean(body.isEnabled) }
          : {}),
        ...(body.orientation !== undefined
          ? {
              orientation:
                body.orientation === 'portrait' ? 'portrait' : 'landscape',
            }
          : {}),
        ...(body.fitMode !== undefined
          ? { fitMode: body.fitMode === 'contain' ? 'contain' : 'cover' }
          : {}),
        ...(body.muteVideo !== undefined
          ? { muteVideo: Boolean(body.muteVideo) }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      this.signageDb.screens[idx] = updated;
      this.saveSignageDb();
      this.broadcastSignageUpdates();
      this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
      return jsonResponse(updated);
    }

    if (pathname.startsWith('/api/signage/screens/') && method === 'DELETE') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'signage'
      );
      if (errorResponse) return errorResponse;
      const id = decodeURIComponent(
        pathname.slice('/api/signage/screens/'.length)
      ).trim();
      if (!this.signageDb.screens.some((s) => s.id === id)) {
        return jsonResponse({ error: 'Screen tidak ditemukan.' }, 404);
      }
      this.signageDb.screens = this.signageDb.screens.filter((s) => s.id !== id);
      this.signageDb.events = this.signageDb.events.map((ev) => ({
        ...ev,
        screenIds: ev.screenIds.filter((sid) => sid !== id),
      }));
      this.saveSignageDb();
      this.broadcastSignageUpdates();
      this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
      return jsonResponse({ ok: true });
    }

    if (pathname.startsWith('/api/signage/media/') && method === 'DELETE') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'signage'
      );
      if (errorResponse) return errorResponse;
      const rawName = decodeURIComponent(
        pathname.slice('/api/signage/media/'.length)
      );
      if (
        !rawName ||
        rawName.includes('/') ||
        rawName.includes('\\') ||
        rawName.includes('..')
      ) {
        return jsonResponse({ error: 'Nama file tidak valid.' }, 400);
      }
      await this.safeDeleteUnreferencedUploads([`/uploads/${rawName}`]);
      return jsonResponse({ ok: true });
    }

    const sanitizeMediaItems = (items: unknown): SignageMediaItem[] => {
      if (!Array.isArray(items)) return [];
      const cleaned: SignageMediaItem[] = [];
      for (const raw of items) {
        if (!raw || typeof raw !== 'object') continue;
        const item = raw as Partial<SignageMediaItem>;
        const mediaUrl = typeof item.url === 'string' ? item.url.trim() : '';
        const gdriveMatch = mediaUrl.match(
          /^\/api\/signage\/gdrive\/([a-zA-Z0-9_-]{10,120})$/
        );
        const isLocalUpload =
          mediaUrl.startsWith('/uploads/') && !mediaUrl.includes('..');
        if (!gdriveMatch && !isLocalUpload) {
          continue;
        }
        const rawDriveId =
          typeof item.driveFileId === 'string' &&
          /^[a-zA-Z0-9_-]{10,120}$/.test(item.driveFileId.trim())
            ? item.driveFileId.trim()
            : gdriveMatch?.[1];
        const origName = String(item.originalName || 'media').slice(0, 120);
        const mimeType = String(item.mimeType || 'application/octet-stream').slice(
          0,
          80
        );
        const inferredVideo =
          item.type === 'video' ||
          mimeType.toLowerCase().startsWith('video/') ||
          /\.(mp4|webm|mov|m4v)$/i.test(origName);
        cleaned.push({
          id:
            typeof item.id === 'string' && item.id.trim()
              ? item.id.trim().slice(0, 40)
              : `med-${crypto.randomUUID().slice(0, 8)}`,
          type: inferredVideo ? 'video' : 'image',
          url: mediaUrl,
          ...(rawDriveId ? { driveFileId: rawDriveId } : {}),
          originalName: origName,
          mimeType,
        });
      }
      return cleaned;
    };

    if (pathname === '/api/signage/events' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'signage'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as {
        title?: string;
        screenIds?: string[];
        durationSeconds?: number;
        transitionType?: SignageTransitionType;
        startDate?: string;
        endDate?: string;
        startTime?: string;
        endTime?: string;
        isActive?: boolean;
        mediaItems?: SignageMediaItem[];
      };
      const title = String(body.title || '').trim();
      if (!title) {
        return jsonResponse(
          { error: 'Nama event atau promo wajib diisi.' },
          400
        );
      }
      const mediaItems = sanitizeMediaItems(body.mediaItems);
      if (mediaItems.length === 0) {
        return jsonResponse(
          { error: 'Unggah minimal satu foto atau video untuk event/promo ini.' },
          400
        );
      }
      const now = new Date().toISOString();
      const created: SignageEvent = {
        id: `evt-${crypto.randomUUID().slice(0, 8)}`,
        title: title.slice(0, 140),
        screenIds: Array.isArray(body.screenIds)
          ? body.screenIds.map((s) => String(s))
          : [],
        durationSeconds: Math.min(
          300,
          Math.max(2, Number(body.durationSeconds) || 8)
        ),
        transitionType: sanitizeTransition(body.transitionType),
        startDate: normalizeSignageDate(body.startDate),
        endDate: normalizeSignageDate(body.endDate),
        startTime: normalizeSignageHHMM(body.startTime),
        endTime: normalizeSignageHHMM(body.endTime),
        isActive: body.isActive ?? true,
        mediaItems,
        createdAt: now,
        updatedAt: now,
      };
      this.signageDb.events = [created, ...this.signageDb.events];
      this.saveSignageDb();
      this.broadcastSignageUpdates();
      this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
      return jsonResponse(created, 201);
    }

    if (pathname.startsWith('/api/signage/events/') && method === 'PUT') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'signage'
      );
      if (errorResponse) return errorResponse;
      const id = decodeURIComponent(
        pathname.slice('/api/signage/events/'.length)
      ).trim();
      const idx = this.signageDb.events.findIndex((e) => e.id === id);
      if (idx === -1) {
        return jsonResponse(
          { error: 'Event atau promo tidak ditemukan.' },
          404
        );
      }
      const body = (await request.json().catch(() => ({}))) as Partial<{
        title: string;
        screenIds: string[];
        durationSeconds: number;
        transitionType: SignageTransitionType;
        startDate: string;
        endDate: string;
        startTime: string;
        endTime: string;
        isActive: boolean;
        mediaItems: SignageMediaItem[];
      }>;
      const existing = this.signageDb.events[idx];
      const oldUrls = existing.mediaItems.map((m) => m.url);

      let nextTitle = existing.title;
      if (body.title !== undefined) {
        const cleanTitle = String(body.title).trim();
        if (!cleanTitle) {
          return jsonResponse(
            { error: 'Nama event atau promo wajib diisi.' },
            400
          );
        }
        nextTitle = cleanTitle.slice(0, 140);
      }

      const nextMediaItems =
        body.mediaItems !== undefined
          ? sanitizeMediaItems(body.mediaItems)
          : existing.mediaItems;

      const updated: SignageEvent = {
        ...existing,
        title: nextTitle,
        screenIds:
          body.screenIds !== undefined
            ? Array.isArray(body.screenIds)
              ? body.screenIds.map((s) => String(s))
              : []
            : existing.screenIds,
        durationSeconds:
          body.durationSeconds !== undefined
            ? Math.min(300, Math.max(2, Number(body.durationSeconds) || 8))
            : existing.durationSeconds,
        transitionType:
          body.transitionType !== undefined
            ? sanitizeTransition(body.transitionType)
            : existing.transitionType,
        startDate:
          body.startDate !== undefined
            ? normalizeSignageDate(body.startDate)
            : existing.startDate,
        endDate:
          body.endDate !== undefined
            ? normalizeSignageDate(body.endDate)
            : existing.endDate,
        startTime:
          body.startTime !== undefined
            ? normalizeSignageHHMM(body.startTime)
            : existing.startTime || '',
        endTime:
          body.endTime !== undefined
            ? normalizeSignageHHMM(body.endTime)
            : existing.endTime || '',
        isActive:
          body.isActive !== undefined
            ? Boolean(body.isActive)
            : existing.isActive,
        mediaItems: nextMediaItems,
        updatedAt: new Date().toISOString(),
      };
      this.signageDb.events[idx] = updated;
      this.saveSignageDb();

      if (body.mediaItems !== undefined) {
        const removedUrls = oldUrls.filter(
          (u) => !updated.mediaItems.some((m) => m.url === u)
        );
        await this.safeDeleteUnreferencedUploads(removedUrls);
      }
      this.broadcastSignageUpdates();
      this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
      return jsonResponse(updated);
    }

    if (pathname.startsWith('/api/signage/events/') && method === 'DELETE') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'signage'
      );
      if (errorResponse) return errorResponse;
      const id = decodeURIComponent(
        pathname.slice('/api/signage/events/'.length)
      ).trim();
      const existing = this.signageDb.events.find((e) => e.id === id);
      if (!existing) {
        return jsonResponse(
          { error: 'Event atau promo tidak ditemukan.' },
          404
        );
      }
      const urls = existing.mediaItems.map((m) => m.url);
      this.signageDb.events = this.signageDb.events.filter((e) => e.id !== id);
      this.saveSignageDb();
      await this.safeDeleteUnreferencedUploads(urls);
      this.broadcastSignageUpdates();
      this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
      return jsonResponse({ ok: true });
    }

    // ------------------------------------------------------------------------
    // DisplayGrid Google TV Fleet API & Live SSE
    // ------------------------------------------------------------------------
    if (pathname === '/api/fleet' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      this.sweepStaleRealTvs();
      return jsonResponse(this.fleetStore.getSnapshot());
    }

    if (pathname === '/api/fleet/sheets/config' && method === 'PUT') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      try {
        const body = (await request.json().catch(() => ({}))) as {
          enabled?: boolean;
          scriptUrl?: string;
          scriptSecret?: string;
          clearSecret?: boolean;
        };
        const sheetsSync = this.fleetStore.updateSheetsSyncConfig({
          enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
          scriptUrl: typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
          scriptSecret:
            typeof body.scriptSecret === 'string' ? body.scriptSecret : undefined,
          clearSecret: Boolean(body.clearSecret),
        });
        return jsonResponse({
          ok: true,
          sheetsSync,
          state: this.fleetStore.getSnapshot(),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan konfigurasi Spreadsheet TV.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fleet/sheets/test' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      try {
        const body = (await request.json().catch(() => ({}))) as {
          scriptUrl?: string;
          scriptSecret?: string;
        };
        const result = await this.fleetStore.testGoogleSheetsConnection({
          scriptUrl: typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
          scriptSecret:
            typeof body.scriptSecret === 'string' ? body.scriptSecret : undefined,
        });
        return jsonResponse({
          ok: true,
          ...result,
          state: this.fleetStore.getSnapshot(),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menguji koneksi Spreadsheet TV.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fleet/sheets/sync' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      try {
        const result = await this.fleetStore.syncToGoogleSheetsNow();
        return jsonResponse({
          ok: true,
          ...result,
          state: this.fleetStore.getSnapshot(),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyinkronkan data TV ke Spreadsheet.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fleet/sheets/pull' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      try {
        const result = await this.fleetStore.pullFromGoogleSheets();
        return jsonResponse({
          ok: true,
          ...result,
          state: this.fleetStore.getSnapshot(),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memulihkan data TV dari Spreadsheet.',
          },
          400
        );
      }
    }

    if (pathname === '/api/stream' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      this.sweepStaleRealTvs();

      const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
      const writer = writable.getWriter();
      this.fleetSseClients.add(writer);

      const snapshot = this.fleetStore.getSnapshot();
      void writer
        .write(
          this.textEncoder.encode(
            `event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`
          )
        )
        .catch(() => {
          this.fleetSseClients.delete(writer);
        });

      request.signal.addEventListener('abort', () => {
        this.fleetSseClients.delete(writer);
        writer.close().catch(() => {});
      });

      return new Response(readable, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        },
      });
    }

    if (pathname === '/api/devices/enroll' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
        return jsonResponse({ error: 'TV name is required' }, 400);
      }
      try {
        const device = this.fleetStore.enrollRealTv({
          id:
            typeof body.id === 'string'
              ? body.id.trim().slice(0, 40)
              : undefined,
          name: body.name.trim().slice(0, 120),
          location:
            typeof body.location === 'string'
              ? body.location.trim().slice(0, 120)
              : 'Lantai 3 · Pool Access',
          floor:
            typeof body.floor === 'string' ? body.floor.trim().slice(0, 32) : 'L3',
          groupId:
            typeof body.groupId === 'string'
              ? body.groupId.slice(0, 80)
              : 'grp-l3-pool-access',
          model:
            typeof body.model === 'string'
              ? body.model.trim().slice(0, 120)
              : 'Google TV',
          adbTarget:
            typeof body.adbTarget === 'string'
              ? body.adbTarget.trim().slice(0, 64)
              : undefined,
        });
        this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({ ok: true, device });
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Failed to enroll TV' },
          400
        );
      }
    }

    if (pathname === '/api/devices/clear-demo' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const removed = this.fleetStore.clearDemoDevices();
      this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({ ok: true, removed });
    }

    if (pathname === '/api/devices/seed-demo' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const added = this.fleetStore.restoreDemo130();
      this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({ ok: true, added });
    }

    // TV Agent Endpoints (public outbound calls from Google TV APK)
    if (pathname === '/api/agent/pair' && method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!body.pairingCode || typeof body.pairingCode !== 'string') {
        return jsonResponse({ error: 'pairingCode is required' }, 400);
      }
      const clientIp =
        (typeof body.ipAddress === 'string' && body.ipAddress) ||
        request.headers.get('cf-connecting-ip') ||
        request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        '0.0.0.0';

      const device = this.fleetStore.pairRealTv({
        pairingCode: body.pairingCode,
        agentVersion:
          typeof body.agentVersion === 'string' ? body.agentVersion : undefined,
        model: typeof body.model === 'string' ? body.model : undefined,
        osVersion: typeof body.osVersion === 'string' ? body.osVersion : undefined,
        serialNumber:
          typeof body.serialNumber === 'string' ? body.serialNumber : undefined,
        ipAddress: String(clientIp),
        ssid: typeof body.ssid === 'string' ? body.ssid : undefined,
        ramTotalMb: typeof body.ramTotalMb === 'number' ? body.ramTotalMb : undefined,
        ramUsedMb: typeof body.ramUsedMb === 'number' ? body.ramUsedMb : undefined,
        storageTotalGb:
          typeof body.storageTotalGb === 'number' ? body.storageTotalGb : undefined,
        storageUsedGb:
          typeof body.storageUsedGb === 'number' ? body.storageUsedGb : undefined,
        installedApps: Array.isArray(body.installedApps)
          ? (body.installedApps as InstalledApp[])
          : undefined,
      });
      if (!device) {
        return jsonResponse(
          {
            error:
              'Invalid pairing code. Generate a pairing code in the Admin Console first.',
          },
          404
        );
      }
      return jsonResponse({ ok: true, device });
    }

    if (pathname === '/api/agent/heartbeat' && method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!body.deviceId || typeof body.deviceId !== 'string') {
        return jsonResponse({ error: 'deviceId is required' }, 400);
      }
      const clientIp =
        (typeof body.ipAddress === 'string' && body.ipAddress) ||
        request.headers.get('cf-connecting-ip') ||
        request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        undefined;

      const result = this.fleetStore.handleAgentHeartbeat({
        deviceId: body.deviceId,
        ipAddress: clientIp ? String(clientIp) : undefined,
        ssid: typeof body.ssid === 'string' ? body.ssid : undefined,
        rssiDbm: typeof body.rssiDbm === 'number' ? body.rssiDbm : undefined,
        latencyMs: typeof body.latencyMs === 'number' ? body.latencyMs : undefined,
        linkSpeedMbps:
          typeof body.linkSpeedMbps === 'number' ? body.linkSpeedMbps : undefined,
        ramUsedMb: typeof body.ramUsedMb === 'number' ? body.ramUsedMb : undefined,
        ramTotalMb: typeof body.ramTotalMb === 'number' ? body.ramTotalMb : undefined,
        storageUsedGb:
          typeof body.storageUsedGb === 'number' ? body.storageUsedGb : undefined,
        storageTotalGb:
          typeof body.storageTotalGb === 'number' ? body.storageTotalGb : undefined,
        temperatureC:
          typeof body.temperatureC === 'number' ? body.temperatureC : undefined,
        installedApps: Array.isArray(body.installedApps)
          ? (body.installedApps as InstalledApp[])
          : undefined,
      });

      if (!result) {
        return jsonResponse({ error: 'Device not found' }, 404);
      }
      return jsonResponse({
        ok: true,
        device: result.device,
        commands: result.commands,
      });
    }

    if (pathname === '/api/agent/ack' && method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!body.deviceId || !body.commandId) {
        return jsonResponse(
          { error: 'deviceId and commandId required' },
          400
        );
      }
      this.fleetStore.acknowledgeAgentCommand(
        String(body.deviceId),
        String(body.commandId),
        typeof body.resultMessage === 'string'
          ? body.resultMessage
          : 'Completed'
      );
      return jsonResponse({ ok: true });
    }

    if (pathname === '/api/adb/test' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const target = parseValidIpv4Target(body.ipAddress);
      if (!target) {
        return jsonResponse(
          { error: 'Valid IPv4 address required (e.g., 192.168.50.101)' },
          400
        );
      }
      return jsonResponse(
        {
          adbAvailable: false,
          error:
            'Server berjalan di Cloudflare Edge, bukan jaringan LAN hotel. Gunakan APK DisplayGrid Agent di Google TV untuk pairing langsung lewat internet.',
        },
        400
      );
    }

    // Device single & bulk mutations
    if (pathname === '/api/fleet/bulk-wifi' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as {
        deviceIds?: string[];
        ssid?: string;
        security?: NetworkTelemetry['security'];
        band?: '5 GHz' | '2.4 GHz';
        passphrase?: string;
      };
      const ssid = body.ssid ?? 'Smart';
      if (!Array.isArray(body.deviceIds) || !ssid) {
        return jsonResponse(
          { error: 'deviceIds and ssid are required' },
          400
        );
      }
      const updated = this.fleetStore.switchWifi(
        body.deviceIds,
        String(ssid).trim(),
        body.security || 'WPA2-PSK',
        body.band || '2.4 GHz',
        'admin@hotel.local',
        typeof body.passphrase === 'string' ? body.passphrase : 'brilliant'
      );
      return jsonResponse({ ok: true, updatedCount: updated.length });
    }

    if (pathname === '/api/fleet/bulk-lock' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!Array.isArray(body.deviceIds) || !body.policy) {
        return jsonResponse(
          { error: 'deviceIds and policy are required' },
          400
        );
      }
      const updated = this.fleetStore.updateLockPolicy(
        body.deviceIds as string[],
        body.policy as Record<string, unknown>
      );
      this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({ ok: true, updatedCount: updated.length });
    }

    if (pathname === '/api/fleet/bulk-uninstall' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as {
        deviceIds?: string[];
        packageName?: string;
      };
      if (!Array.isArray(body.deviceIds) || !body.packageName) {
        return jsonResponse(
          { error: 'deviceIds and packageName are required' },
          400
        );
      }
      const result = this.fleetStore.uninstallApp(
        body.deviceIds,
        body.packageName
      );
      return jsonResponse({ ok: true, ...result });
    }

    if (pathname === '/api/fleet/bulk-clear-data' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as {
        deviceIds?: string[];
        packageName?: string;
      };
      if (!Array.isArray(body.deviceIds) || !body.packageName) {
        return jsonResponse(
          { error: 'deviceIds and packageName are required' },
          400
        );
      }
      if (isForceLogoutExcludedPackage(String(body.packageName))) {
        return jsonResponse(
          { error: 'YouTube and Spotify are excluded from clear data / force logout' },
          400
        );
      }
      const result = this.fleetStore.clearAppData(
        body.deviceIds,
        body.packageName
      );
      return jsonResponse({ ok: true, ...result });
    }

    if (pathname === '/api/fleet/bulk-checkout-reset' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as {
        deviceIds?: string[];
      };
      if (!Array.isArray(body.deviceIds) || body.deviceIds.length === 0) {
        return jsonResponse({ error: 'deviceIds array is required' }, 400);
      }
      const result = this.fleetStore.checkoutResetDevices(body.deviceIds);
      return jsonResponse({ ok: true, ...result });
    }

    if (pathname === '/api/fleet/bulk-delete' && method === 'POST') {
      const { user: authUser, errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as {
        deviceIds?: string[];
      };
      if (!Array.isArray(body.deviceIds) || body.deviceIds.length === 0) {
        return jsonResponse({ error: 'deviceIds array is required' }, 400);
      }
      const actor = authUser?.name || authUser?.email || 'admin@hotel.local';
      const deletedCount = this.fleetStore.deleteDevices(
        body.deviceIds.map((id) => String(id || '').trim()).filter(Boolean),
        actor
      );
      this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({ ok: true, deletedCount });
    }

    if (pathname === '/api/fleet/bulk-action' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as {
        deviceIds?: string[];
        action?:
          | 'reboot'
          | 'clear_cache'
          | 'refresh_dashboard'
          | 'simulate_fault'
          | 'restore_online';
      };
      if (!Array.isArray(body.deviceIds) || !body.action) {
        return jsonResponse(
          { error: 'deviceIds and action are required' },
          400
        );
      }
      const updated = this.fleetStore.performDeviceAction(
        body.deviceIds,
        body.action
      );
      return jsonResponse({ ok: true, updatedCount: updated.length });
    }

    if (pathname === '/api/fleet/assign-group' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as {
        deviceIds?: string[];
        groupId?: string;
      };
      if (!Array.isArray(body.deviceIds) || !body.groupId) {
        return jsonResponse(
          { error: 'deviceIds and groupId are required' },
          400
        );
      }
      this.fleetStore.assignGroup(body.deviceIds, body.groupId);
      return jsonResponse({ ok: true });
    }

    // Per-device endpoints
    if (pathname.startsWith('/api/devices/')) {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;

      const rest = pathname.slice('/api/devices/'.length);
      const segments = rest.split('/').filter(Boolean);
      const id = decodeURIComponent(segments[0] || '');

      if (segments.length === 1 && method === 'PATCH') {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          string | undefined
        >;
        try {
          const device = this.fleetStore.updateDeviceDetails(id, {
            newId: body.newId,
            name: body.name,
            location: body.location,
            floor: body.floor,
            groupId: body.groupId,
            model: body.model,
            ipAddress: body.ipAddress,
            adbTarget: body.adbTarget,
          });
          if (!device) {
            return jsonResponse({ error: 'Device not found' }, 404);
          }
          this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
          return jsonResponse({ ok: true, device });
        } catch (err) {
          return jsonResponse(
            {
              error: err instanceof Error ? err.message : 'Failed to update TV',
            },
            400
          );
        }
      }

      if (segments.length === 1 && method === 'DELETE') {
        const removed = this.fleetStore.deleteDevice(id);
        if (!removed) {
          return jsonResponse({ error: 'TV tidak ditemukan.' }, 404);
        }
        this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({ ok: true, deletedId: removed.id });
      }

      if (segments.length === 2 && segments[1] === 'wifi' && method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as {
          ssid?: string;
          security?: NetworkTelemetry['security'];
          band?: '5 GHz' | '2.4 GHz';
          passphrase?: string;
        };
        const ssid = body.ssid ?? 'Smart';
        if (!ssid || typeof ssid !== 'string') {
          return jsonResponse({ error: 'ssid is required' }, 400);
        }
        try {
          const updated = this.fleetStore.switchWifi(
            [id],
            ssid.trim(),
            body.security || 'WPA2-PSK',
            body.band || '2.4 GHz',
            'admin@hotel.local',
            typeof body.passphrase === 'string' ? body.passphrase : 'brilliant'
          );
          if (updated.length === 0) {
            return jsonResponse({ error: 'Device not found' }, 404);
          }
          return jsonResponse({ ok: true, device: updated[0] });
        } catch (err) {
          return jsonResponse(
            { error: err instanceof Error ? err.message : 'Perubahan Wi-Fi dikunci.' },
            403
          );
        }
      }

      if (segments.length === 2 && segments[1] === 'lock' && method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const updated = this.fleetStore.updateLockPolicy([id], body);
        if (updated.length === 0) {
          return jsonResponse({ error: 'Device not found' }, 404);
        }
        this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({ ok: true, device: updated[0] });
      }

      if (
        segments.length === 2 &&
        segments[1] === 'checkout-reset' &&
        method === 'POST'
      ) {
        const result = this.fleetStore.checkoutResetDevices([id]);
        if (result.devicesReset === 0) {
          return jsonResponse({ error: 'Device not found' }, 404);
        }
        return jsonResponse({ ok: true, ...result });
      }

      if (
        segments.length === 2 &&
        segments[1] === 'action' &&
        method === 'POST'
      ) {
        const body = (await request.json().catch(() => ({}))) as {
          action?: string;
        };
        const allowed = [
          'reboot',
          'clear_cache',
          'refresh_dashboard',
          'simulate_fault',
          'restore_online',
        ];
        if (!body.action || !allowed.includes(body.action)) {
          return jsonResponse({ error: 'Invalid device action' }, 400);
        }
        const updated = this.fleetStore.performDeviceAction(
          [id],
          body.action as
            | 'reboot'
            | 'clear_cache'
            | 'refresh_dashboard'
            | 'simulate_fault'
            | 'restore_online'
        );
        if (updated.length === 0) {
          return jsonResponse({ error: 'Device not found' }, 404);
        }
        return jsonResponse({ ok: true, device: updated[0] });
      }

      if (
        segments.length === 3 &&
        segments[1] === 'apps' &&
        method === 'DELETE'
      ) {
        const pkg = decodeURIComponent(segments[2]);
        const result = this.fleetStore.uninstallApp([id], pkg);
        if (result.removedCount === 0) {
          return jsonResponse(
            { error: 'Removable app not found on device' },
            404
          );
        }
        return jsonResponse({ ok: true, ...result });
      }

      if (
        segments.length === 4 &&
        segments[1] === 'apps' &&
        segments[3] === 'clear-data' &&
        method === 'POST'
      ) {
        const pkg = decodeURIComponent(segments[2]);
        if (isForceLogoutExcludedPackage(pkg)) {
          return jsonResponse(
            {
              error:
                'YouTube and Spotify are excluded from clear data / force logout',
            },
            400
          );
        }
        const result = this.fleetStore.clearAppData([id], pkg);
        if (result.clearedCount === 0) {
          return jsonResponse({ error: 'App not found on device' }, 404);
        }
        return jsonResponse({ ok: true, ...result });
      }
    }

    // Groups
    if (pathname === '/api/groups' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as {
        name?: string;
        floorZone?: string;
        description?: string;
        defaultSsid?: string;
        defaultDashboardTitle?: string;
        enforceSettingsLock?: boolean;
      };
      if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
        return jsonResponse({ error: 'Group name is required' }, 400);
      }
      try {
        const grp = this.fleetStore.createGroup({
          name: body.name.trim(),
          floorZone:
            typeof body.floorZone === 'string' && body.floorZone.trim()
              ? body.floorZone.trim()
              : 'Building Main',
          description: typeof body.description === 'string' ? body.description : '',
          defaultSsid:
            typeof body.defaultSsid === 'string' && body.defaultSsid.trim()
              ? body.defaultSsid.trim()
              : 'Smart',
          defaultDashboardTitle:
            typeof body.defaultDashboardTitle === 'string' && body.defaultDashboardTitle.trim()
              ? body.defaultDashboardTitle.trim()
              : 'Daily KPI Board',
          enforceSettingsLock: Boolean(body.enforceSettingsLock),
        });
        this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({ ok: true, group: grp });
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Failed to create group' },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/groups/') &&
      !pathname.endsWith('/policy') &&
      (method === 'PATCH' || method === 'DELETE')
    ) {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const groupId = decodeURIComponent(
        pathname.slice('/api/groups/'.length)
      ).trim();
      if (method === 'PATCH') {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        try {
          const grp = this.fleetStore.updateGroup(
            groupId,
            body as Parameters<FleetStore['updateGroup']>[1]
          );
          if (!grp) {
            return jsonResponse({ error: 'Group tidak ditemukan.' }, 404);
          }
          this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
          return jsonResponse({ ok: true, group: grp });
        } catch (err) {
          return jsonResponse(
            {
              error: err instanceof Error ? err.message : 'Gagal memperbarui group',
            },
            400
          );
        }
      }
      try {
        const result = this.fleetStore.deleteGroup(groupId);
        if (!result.deleted) {
          return jsonResponse({ error: 'Group tidak ditemukan.' }, 404);
        }
        this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
        return jsonResponse({ ok: true, ...result });
      } catch (err) {
        return jsonResponse(
          {
            error: err instanceof Error ? err.message : 'Gagal menghapus group',
          },
          400
        );
      }
    }

    if (
      pathname.startsWith('/api/groups/') &&
      pathname.endsWith('/policy') &&
      method === 'POST'
    ) {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const groupId = decodeURIComponent(
        pathname.slice('/api/groups/'.length, -'/policy'.length)
      );
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      this.fleetStore.applyGroupPolicy(
        groupId,
        body as Parameters<FleetStore['applyGroupPolicy']>[1]
      );
      this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({ ok: true });
    }

    // Schedules
    if (pathname === '/api/schedules' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (
        !body.name ||
        !body.dashboardTitle ||
        !Array.isArray(body.targetIds) ||
        body.targetIds.length === 0
      ) {
        return jsonResponse(
          { error: 'name, dashboardTitle, and targetIds are required' },
          400
        );
      }
      const sch = this.fleetStore.createSchedule({
        name: String(body.name),
        dashboardTitle: String(body.dashboardTitle),
        contentUrl: String(
          body.contentUrl || 'https://bi.hotel.internal/boards/custom'
        ),
        dataSourceId: String(body.dataSourceId || 'api-erp'),
        targetType: body.targetType === 'device' ? 'device' : 'group',
        targetIds: body.targetIds.map(String),
        startTime: String(body.startTime || '08:00'),
        endTime: String(body.endTime || '18:00'),
        days:
          Array.isArray(body.days) && body.days.length > 0
            ? body.days.map(String)
            : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        refreshIntervalSec: Number(body.refreshIntervalSec) || 60,
        priority: (body.priority === 'high' || body.priority === 'override'
          ? body.priority
          : 'normal') as ContentSchedule['priority'],
        active: body.active !== false,
      });
      this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({ ok: true, schedule: sch });
    }

    if (
      pathname.startsWith('/api/schedules/') &&
      pathname.endsWith('/toggle') &&
      method === 'POST'
    ) {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const id = decodeURIComponent(
        pathname.slice('/api/schedules/'.length, -'/toggle'.length)
      );
      this.fleetStore.toggleSchedule(id);
      this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({ ok: true });
    }

    if (
      pathname.startsWith('/api/schedules/') &&
      pathname.endsWith('/push') &&
      method === 'POST'
    ) {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const id = decodeURIComponent(
        pathname.slice('/api/schedules/'.length, -'/push'.length)
      );
      const pushedCount = this.fleetStore.pushSchedule(id);
      this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({ ok: true, pushedCount });
    }

    if (pathname.startsWith('/api/schedules/') && method === 'DELETE') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const id = decodeURIComponent(pathname.slice('/api/schedules/'.length));
      this.fleetStore.deleteSchedule(id);
      this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({ ok: true });
    }

    // Alerts
    if (pathname === '/api/alerts/acknowledge-all' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      this.fleetStore.acknowledgeAllAlerts();
      return jsonResponse({ ok: true });
    }

    if (
      pathname.startsWith('/api/alerts/') &&
      pathname.endsWith('/acknowledge') &&
      method === 'POST'
    ) {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const id = decodeURIComponent(
        pathname.slice('/api/alerts/'.length, -'/acknowledge'.length)
      );
      this.fleetStore.acknowledgeAlert(id);
      return jsonResponse({ ok: true });
    }

    // Integrations & KPI Webhook
    if (pathname === '/api/integrations' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!body.name || !body.endpointUrl) {
        return jsonResponse(
          { error: 'name and endpointUrl are required' },
          400
        );
      }
      const ds = this.fleetStore.createIntegration({
        name: String(body.name),
        provider: String(body.provider || 'Custom REST API'),
        endpointUrl: String(body.endpointUrl),
        method: (body.method === 'WEBHOOK'
          ? 'WEBHOOK'
          : 'GET') as ApiDataSource['method'],
        authHeader: String(body.authHeader || 'Bearer ••••••••'),
        syncIntervalSec: Number(body.syncIntervalSec) || 60,
        mappedMetricLabel: String(body.mappedMetricLabel || 'Primary KPI'),
      });
      this.ctx.waitUntil(this.fleetStore.autoSyncToGoogleSheetsIfEnabled());
      return jsonResponse({ ok: true, integration: ds });
    }

    if (
      pathname.startsWith('/api/integrations/') &&
      pathname.endsWith('/sync') &&
      method === 'POST'
    ) {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const id = decodeURIComponent(
        pathname.slice('/api/integrations/'.length, -'/sync'.length)
      );
      const body = (await request.json().catch(() => ({}))) as {
        payload?: Record<string, string | number>;
      };
      const ds = this.fleetStore.syncIntegration(id, body.payload);
      if (!ds) {
        return jsonResponse({ error: 'Integration not found' }, 404);
      }
      return jsonResponse({ ok: true, integration: ds });
    }

    if (pathname === '/api/webhook/kpi-push' && method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        integrationId?: string;
        payload?: Record<string, string | number>;
      };
      const integrationId = body.integrationId || 'api-erp';
      const ds = this.fleetStore.syncIntegration(
        integrationId,
        body.payload,
        'External KPI Webhook'
      );
      if (!ds) {
        return jsonResponse({ error: 'Target integrationId not found' }, 404);
      }
      return jsonResponse({
        ok: true,
        message: `Synced payload to dashboards linked with ${ds.name}`,
        latestPayload: ds.latestPayload,
      });
    }

    return jsonResponse({ error: 'Endpoint tidak ditemukan.' }, 404);
  }
}
