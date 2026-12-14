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
  SalesStore,
  decodeBase64ToBytes,
  encodeBytesToBase64,
  reverseGeocodeCoordinates,
  type SalesDatabaseState,
} from '../server/salesStore';
import { verifyModCaptureWithGemini } from '../server/modVisionVerifier';
import type {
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
  FIREBASE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  hashPasscodeWeb,
  isHttpsRequest,
  parseCookieHeader,
  passesCsrfCheck,
  randomHex,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  signSessionToken,
  verifyFirebaseIdToken,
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
import {
  buildWifiCrossPlatformAgentMjs,
  buildWifiWindowsAgentBat,
  sanitizeWifiSnapshotPayload,
  type WifiScanSnapshot,
} from '../server/wifiAgentTemplates';
import type {
  Env,
  MenuPermissionKey,
  ResolvedSessionUser,
  SessionTokenPayload,
  UserAuthType,
} from './types';

export const OWNER_ADMIN_EMAIL = 'mataramit@astonhotelsinternational.com';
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
  'sales-call',
  'sales-admin',
  'it-speedtest',
  'it-wifi',
  'remote',
  'users',
];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-z0-9._-]{3,40}$/;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const OAUTH_EXCHANGE_TTL_MS = 2 * 60 * 1000;

type AccessRequestStatus = 'pending' | 'approved' | 'rejected';

interface UserAccessRecord {
  id: string;
  authType?: UserAuthType;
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
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

type PublicUserAccessRecord = Omit<
  UserAccessRecord,
  'passwordHash' | 'passwordSalt'
>;

interface AccessRequestRecord {
  id: string;
  status: AccessRequestStatus;
  authType: UserAuthType;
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

interface OAuthStateEntry {
  createdAt: number;
  redirectUri: string;
}

interface OAuthExchangeEntry {
  createdAt: number;
  token: string;
  email: string;
  name: string;
  picture?: string;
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
  authType?: UserAuthType;
  email?: string;
  username?: string;
  id?: string;
}): string {
  const isStaff = user.authType === 'staff' || Boolean(user.username);
  if (isStaff && user.username) {
    return `staff:${normalizeUsername(user.username)}`;
  }
  if (user.email) {
    return `google:${normalizeEmail(user.email)}`;
  }
  return `id:${String(user.id || '').toLowerCase()}`;
}

function toPublicUserRecord(user: UserAccessRecord): PublicUserAccessRecord {
  const { passwordHash: _h, passwordSalt: _s, ...pub } = user;
  return {
    ...pub,
    authType: pub.authType ?? (pub.username ? 'staff' : 'google'),
  };
}

function toPublicAccessRequest(
  reqItem: AccessRequestRecord
): PublicAccessRequestRecord {
  const { passwordHash: _h, passwordSalt: _s, ...pub } = reqItem;
  return pub;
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
        authType: 'google',
        email: OWNER_ADMIN_EMAIL,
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

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

const KNOWN_CLOUD_RUN_CALLBACKS = [
  'https://ais-dev-cb4fcvtl6blaf5kzpqn76d-272287348708.asia-east1.run.app/auth/callback',
  'https://ais-pre-cb4fcvtl6blaf5kzpqn76d-272287348708.asia-east1.run.app/auth/callback',
];

export class AstonHubDO implements DurableObject {
  private ctx: DurableObjectState;
  private env: Env;
  private initialized = false;
  private textEncoder = new TextEncoder();

  private fallbackSessionSecret = '';
  private usersDb: UsersDatabase = createUsersSeed();
  private signageDb: SignageDatabase = createSignageSeed();
  private fleetStore!: FleetStore;
  private foStore!: FoStore;
  private mealStore!: MealStore;
  private modStore!: ModStore;
  private salesStore!: SalesStore;
  private persistedHosts = new Map<string, PersistedHostRecord>();
  private adminRemoteConfig: AdminRemoteConfig | null = null;
  private remoteSessions = new Map<string, ActiveRemoteSession>();
  private oauthStates = new Map<string, OAuthStateEntry>();
  private oauthExchangeCodes = new Map<string, OAuthExchangeEntry>();
  private wifiRelays = new Map<
    string,
    {
      code: string;
      secret: string;
      ownerKey: string;
      createdAt: number;
      updatedAt: number;
      snapshot: WifiScanSnapshot | null;
    }
  >();

  private fleetSseClients = new Set<WritableStreamDefaultWriter<Uint8Array>>();
  private signageSseClients = new Map<
    string,
    Set<WritableStreamDefaultWriter<Uint8Array>>
  >();
  private dispatchedTvAlertIds = new Set<string>();

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }

  private async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    await this.ctx.blockConcurrencyWhile(async () => {
      if (this.initialized) return;

      let secret = await this.ctx.storage.get<string>('fallbackSessionSecret');
      if (!secret) {
        secret = randomHex(32);
        await this.ctx.storage.put('fallbackSessionSecret', secret);
      }
      this.fallbackSessionSecret = secret;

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

      const storedFo =
        await this.ctx.storage.get<FoDatabaseState>('foState');
      this.foStore = new FoStore({
        skipDisk: true,
        initialState: storedFo ?? undefined,
        onChange: (state) => {
          void this.ctx.storage.put('foState', state);
        },
      });

      const storedMeal =
        await this.ctx.storage.get<MealDatabaseState>('mealState');
      this.mealStore = new MealStore({
        skipDisk: true,
        initialState: storedMeal ?? undefined,
        onChange: (state) => {
          void this.ctx.storage.put('mealState', state);
        },
      });

      const storedMod =
        await this.ctx.storage.get<ModDatabaseState>('modState');
      this.modStore = new ModStore({
        skipDisk: true,
        initialState: storedMod ?? undefined,
        onChange: (state) => {
          void this.ctx.storage.put('modState', state);
        },
      });

      const storedSales =
        await this.ctx.storage.get<SalesDatabaseState>('salesState');
      this.salesStore = new SalesStore({
        skipDisk: true,
        initialState: storedSales ?? undefined,
        onChange: (state) => {
          void this.ctx.storage.put('salesState', state);
        },
      });

      this.initialized = true;
    });
  }

  private getSessionSecret(): string {
    return (this.env.SESSION_SECRET || '').trim() || this.fallbackSessionSecret;
  }

  // ============================================================================
  // Users & Firebase Sync Helpers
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
      const authType: UserAuthType =
        raw.authType ?? (raw.username ? 'staff' : 'google');
      const normalized: UserAccessRecord = {
        ...raw,
        authType,
        email: raw.email ? normalizeEmail(raw.email) : '',
        username: raw.username ? normalizeUsername(raw.username) : undefined,
        contactEmail: raw.contactEmail
          ? normalizeEmail(raw.contactEmail)
          : undefined,
        permissions: sanitizePermissions(raw.permissions),
      };
      const key = getCanonicalUserIdentityKey(normalized);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, normalized);
        continue;
      }

      changed = true;
      const preferIncoming =
        normalized.id === 'usr-owner-aston-it' ||
        (normalized.updatedAt || '') > (existing.updatedAt || '');
      const primary = preferIncoming ? normalized : existing;
      const secondary = preferIncoming ? existing : normalized;

      map.set(key, {
        ...secondary,
        ...primary,
        id:
          existing.id === 'usr-owner-aston-it'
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

    const idx = db.users.findIndex(
      (u) =>
        (u.authType ?? 'google') === 'google' &&
        normalizeEmail(u.email) === OWNER_ADMIN_EMAIL
    );
    if (idx === -1) {
      db.users.unshift({
        id: 'usr-owner-aston-it',
        authType: 'google',
        email: OWNER_ADMIN_EMAIL,
        displayName: 'Aston Inn Mataram IT',
        department: 'IT',
        isActive: true,
        isOwner: true,
        permissions: [...ALL_MENU_PERMISSIONS],
        createdAt: now,
        updatedAt: now,
      });
      changed = true;
    } else {
      const owner = db.users[idx];
      const perms = new Set<MenuPermissionKey>(owner.permissions);
      for (const p of ALL_MENU_PERMISSIONS) {
        if (!perms.has(p)) {
          perms.add(p);
          changed = true;
        }
      }
      if (!owner.isOwner || !owner.isActive || owner.authType !== 'google') {
        changed = true;
      }
      if (changed) {
        db.users[idx] = {
          ...owner,
          authType: 'google',
          email: OWNER_ADMIN_EMAIL,
          department: owner.department || 'IT',
          isOwner: true,
          isActive: true,
          permissions: ALL_MENU_PERMISSIONS.filter((p) => perms.has(p)),
        };
      }
    }
    if (changed) {
      void this.ctx.storage.put('usersDb', db);
    }
    return db;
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

  private findUserByEmail(email: string): UserAccessRecord | null {
    const target = normalizeEmail(email);
    if (!target) return null;
    return (
      this.usersDb.users.find(
        (u) =>
          (u.authType ?? (u.username ? 'staff' : 'google')) === 'google' &&
          normalizeEmail(u.email) === target
      ) ?? null
    );
  }

  private findUserByUsername(username: string): UserAccessRecord | null {
    const target = normalizeUsername(username);
    if (!target) return null;
    return (
      this.usersDb.users.find(
        (u) =>
          (u.authType === 'staff' || Boolean(u.username)) &&
          normalizeUsername(u.username || '') === target
      ) ?? null
    );
  }

  private findUserByIdentity(identity: {
    authType?: UserAuthType;
    email?: string;
    username?: string;
  }): UserAccessRecord | null {
    if (identity.authType === 'staff' || identity.username) {
      const byUsername = this.findUserByUsername(identity.username || '');
      if (byUsername) return byUsername;
    }
    if (identity.email) {
      return this.findUserByEmail(identity.email);
    }
    return null;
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

  private upsertUser(input: {
    email: string;
    displayName: string;
    department?: string;
    whatsappNumber?: string;
    isDepartmentAdmin?: boolean;
    permissions: MenuPermissionKey[];
    isActive: boolean;
  }): PublicUserAccessRecord {
    const email = normalizeEmail(input.email);
    if (!isValidEmailFormat(email)) {
      throw new Error('Format alamat email Google tidak valid.');
    }
    const now = new Date().toISOString();
    const isOwner = email === OWNER_ADMIN_EMAIL;
    const cleanPerms = sanitizePermissions(input.permissions);
    if (isOwner && !cleanPerms.includes('users')) {
      cleanPerms.push('users');
    }
    const cleanDept = sanitizeDepartment(input.department);
    const cleanWa =
      input.whatsappNumber !== undefined
        ? normalizeWhatsAppNumber(input.whatsappNumber)
        : undefined;
    if (cleanWa !== undefined && cleanWa !== '' && !isValidWhatsAppNumber(cleanWa)) {
      throw new Error('Format nomor WhatsApp tidak valid (contoh: 081234567890).');
    }

    const existingIdx = this.usersDb.users.findIndex(
      (u) =>
        normalizeEmail(u.email) === email &&
        (u.authType ?? 'google') === 'google'
    );
    if (existingIdx !== -1) {
      const existing = this.usersDb.users[existingIdx];
      const updated: UserAccessRecord = {
        ...existing,
        authType: 'google',
        email,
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
        isOwner,
        isActive: isOwner ? true : Boolean(input.isActive),
        permissions: cleanPerms,
        updatedAt: now,
      };
      this.usersDb.users[existingIdx] = updated;
      this.saveUsersDb();
      return toPublicUserRecord(updated);
    }

    const created: UserAccessRecord = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      authType: 'google',
      email,
      displayName: input.displayName.trim().slice(0, 100) || email.split('@')[0],
      department: cleanDept,
      whatsappNumber: cleanWa || undefined,
      isDepartmentAdmin: Boolean(input.isDepartmentAdmin),
      isActive: isOwner ? true : Boolean(input.isActive),
      isOwner,
      permissions: cleanPerms,
      createdAt: now,
      updatedAt: now,
    };
    this.usersDb.users.push(created);
    this.saveUsersDb();
    return toPublicUserRecord(created);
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
        ((u.authType ?? 'google') === 'google' &&
          normalizeEmail(u.email) === targetEmail) ||
        (u.username && normalizeUsername(u.username) === targetUsername)
    );
    if (idx === -1) return null;

    const existing = this.usersDb.users[idx];
    const isOwner =
      existing.isOwner || normalizeEmail(existing.email) === OWNER_ADMIN_EMAIL;
    const isStaff = existing.authType === 'staff' || Boolean(existing.username);

    const nextPermissions =
      patch.permissions !== undefined
        ? sanitizePermissions(patch.permissions)
        : existing.permissions;
    if (isOwner && !nextPermissions.includes('users')) {
      nextPermissions.push('users');
    }

    let nextPasswordHash = existing.passwordHash;
    let nextPasswordSalt = existing.passwordSalt;
    if (patch.password !== undefined && patch.password.trim() && isStaff) {
      if (patch.password.trim().length < 4) {
        throw new Error('Password karyawan minimal 4 karakter.');
      }
      const hashed = await hashPasswordPbkdf2(patch.password.trim());
      nextPasswordHash = hashed.hashHex;
      nextPasswordSalt = hashed.saltHex;
    }

    let nextUsername = existing.username;
    let nextEmail = existing.email;
    if (patch.username !== undefined && isStaff) {
      const cleanU = normalizeUsername(patch.username);
      if (!isValidUsernameFormat(cleanU)) {
        throw new Error(
          'Username karyawan harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).'
        );
      }
      const duplicate = this.usersDb.users.some(
        (u, i) => i !== idx && normalizeUsername(u.username || '') === cleanU
      );
      if (duplicate) {
        throw new Error(`Username "${cleanU}" sudah digunakan karyawan lain.`);
      }
      nextUsername = cleanU;
      if (!existing.email || existing.email.endsWith('@staff.astonmataram.local')) {
        nextEmail = `${cleanU}@staff.astonmataram.local`;
      }
    }

    if (patch.email !== undefined && !isStaff) {
      const cleanE = normalizeEmail(patch.email);
      if (!isValidEmailFormat(cleanE)) {
        throw new Error('Format alamat email Google tidak valid.');
      }
      if (isOwner && cleanE !== OWNER_ADMIN_EMAIL) {
        throw new Error('Email Admin Utama tidak dapat diubah.');
      }
      const dupGoogle = this.usersDb.users.some(
        (u, i) =>
          i !== idx &&
          (u.authType ?? 'google') === 'google' &&
          normalizeEmail(u.email) === cleanE
      );
      if (dupGoogle) {
        throw new Error(`Email Google "${cleanE}" sudah terdaftar.`);
      }
      nextEmail = cleanE;
    }

    let nextContactEmail = existing.contactEmail;
    if (patch.contactEmail !== undefined && isStaff) {
      const cleanContact = normalizeEmail(patch.contactEmail);
      if (!cleanContact) {
        nextContactEmail = undefined;
      } else {
        if (!isValidEmailFormat(cleanContact)) {
          throw new Error('Format alamat email karyawan tidak valid.');
        }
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
    authType: UserAuthType;
    email?: string;
    contactEmail?: string;
    username?: string;
    password?: string;
    displayName: string;
    department: string;
    whatsappNumber: string;
  }): Promise<PublicAccessRequestRecord> {
    const authType: UserAuthType = input.authType === 'google' ? 'google' : 'staff';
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

    if (authType === 'google') {
      const cleanEmail = normalizeEmail(input.email || '');
      if (!isValidEmailFormat(cleanEmail)) {
        throw new Error('Masukkan alamat Gmail / Google yang valid.');
      }
      const existsActive = this.usersDb.users.some(
        (u) =>
          (u.authType ?? 'google') === 'google' &&
          normalizeEmail(u.email) === cleanEmail
      );
      if (existsActive) {
        throw new Error(
          `Akun Google "${cleanEmail}" sudah terdaftar. Silakan langsung Login atau hubungi Admin.`
        );
      }
      const pendingDup = this.usersDb.accessRequests.some(
        (r) =>
          r.status === 'pending' &&
          r.authType === 'google' &&
          normalizeEmail(r.email || '') === cleanEmail
      );
      if (pendingDup) {
        throw new Error(
          `Permintaan akses untuk "${cleanEmail}" sudah terkirim dan sedang menunggu persetujuan Admin.`
        );
      }

      const created: AccessRequestRecord = {
        id: `req-${crypto.randomUUID().slice(0, 8)}`,
        status: 'pending',
        authType: 'google',
        email: cleanEmail,
        displayName,
        department,
        whatsappNumber,
        createdAt: now,
      };
      this.usersDb.accessRequests.unshift(created);
      this.saveUsersDb();
      return toPublicAccessRequest(created);
    }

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
    if (input.contactEmail !== undefined) {
      const trimmed = normalizeEmail(input.contactEmail);
      if (trimmed) {
        if (!isValidEmailFormat(trimmed)) {
          throw new Error('Format alamat email tidak valid.');
        }
        cleanContactEmail = trimmed;
      }
    }

    const existsStaff = this.usersDb.users.some(
      (u) =>
        (u.authType === 'staff' || Boolean(u.username)) &&
        normalizeUsername(u.username || '') === username
    );
    if (existsStaff) {
      throw new Error(
        `Username "${username}" sudah terdaftar. Silakan langsung Login atau pilih username lain.`
      );
    }
    const pendingStaffDup = this.usersDb.accessRequests.some(
      (r) =>
        r.status === 'pending' &&
        r.authType === 'staff' &&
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

    if (reqItem.authType === 'google') {
      const cleanEmail = normalizeEmail(reqItem.email || '');
      if (!isValidEmailFormat(cleanEmail)) {
        throw new Error('Email permintaan akses tidak valid.');
      }
      const dupIdx = this.usersDb.users.findIndex(
        (u) =>
          (u.authType ?? 'google') === 'google' &&
          normalizeEmail(u.email) === cleanEmail
      );
      if (dupIdx !== -1) {
        createdUser = {
          ...this.usersDb.users[dupIdx],
          displayName: reqItem.displayName || this.usersDb.users[dupIdx].displayName,
          department: reqItem.department || this.usersDb.users[dupIdx].department,
          whatsappNumber:
            reqItem.whatsappNumber || this.usersDb.users[dupIdx].whatsappNumber,
          isActive: true,
          updatedAt: now,
        };
        this.usersDb.users[dupIdx] = createdUser;
      } else {
        createdUser = {
          id: `usr-${crypto.randomUUID().slice(0, 8)}`,
          authType: 'google',
          email: cleanEmail,
          displayName: reqItem.displayName,
          department: reqItem.department,
          whatsappNumber: reqItem.whatsappNumber,
          isDepartmentAdmin: false,
          isActive: true,
          isOwner: cleanEmail === OWNER_ADMIN_EMAIL,
          permissions:
            cleanEmail === OWNER_ADMIN_EMAIL ? [...ALL_MENU_PERMISSIONS] : [],
          createdAt: now,
          updatedAt: now,
        };
        this.usersDb.users.push(createdUser);
      }
    } else {
      const cleanUsername = normalizeUsername(reqItem.username || '');
      if (!isValidUsernameFormat(cleanUsername)) {
        throw new Error('Username permintaan akses tidak valid.');
      }
      if (!reqItem.passwordHash || !reqItem.passwordSalt) {
        throw new Error('Data kredensial permintaan akses tidak lengkap.');
      }
      const dupIdx = this.usersDb.users.findIndex(
        (u) => normalizeUsername(u.username || '') === cleanUsername
      );
      if (dupIdx !== -1) {
        createdUser = {
          ...this.usersDb.users[dupIdx],
          displayName: reqItem.displayName || this.usersDb.users[dupIdx].displayName,
          contactEmail: reqItem.contactEmail || this.usersDb.users[dupIdx].contactEmail,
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
          ...(reqItem.contactEmail ? { contactEmail: reqItem.contactEmail } : {}),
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
      users: this.usersDb.users.map(toPublicUserRecord),
      accessRequests: this.usersDb.accessRequests.map(toPublicAccessRequest),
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

  private async pullDashboardFromGoogleSheets(): Promise<{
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
      timeoutMs: 25000,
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
        const authType: UserAuthType =
          raw.authType === 'staff' || raw.username ? 'staff' : 'google';
        const key = getCanonicalUserIdentityKey({
          authType,
          email: raw.email,
          username: raw.username,
          id: raw.id,
        });
        const localMatch =
          (raw.id ? existingById.get(raw.id) : undefined) ||
          existingByIdentity.get(key);
        const now = new Date().toISOString();
        nextUsers.push({
          id:
            typeof raw.id === 'string' && raw.id
              ? raw.id
              : localMatch?.id || `usr-${crypto.randomUUID().slice(0, 8)}`,
          authType,
          email: raw.email ? normalizeEmail(raw.email) : localMatch?.email || '',
          ...(raw.contactEmail
            ? { contactEmail: normalizeEmail(raw.contactEmail) }
            : localMatch?.contactEmail
              ? { contactEmail: localMatch.contactEmail }
              : {}),
          ...(raw.username
            ? { username: normalizeUsername(raw.username) }
            : localMatch?.username
              ? { username: localMatch.username }
              : {}),
          passwordHash: localMatch?.passwordHash,
          passwordSalt: localMatch?.passwordSalt,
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
          isOwner:
            Boolean(raw.isOwner) ||
            (authType === 'google' &&
              normalizeEmail(raw.email || '') === OWNER_ADMIN_EMAIL),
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
          authType: raw.authType === 'google' ? 'google' : 'staff',
          ...(raw.email ? { email: normalizeEmail(raw.email) } : {}),
          ...(raw.contactEmail
            ? { contactEmail: normalizeEmail(raw.contactEmail) }
            : {}),
          ...(raw.username
            ? { username: normalizeUsername(raw.username) }
            : {}),
          passwordHash: prevReq?.passwordHash,
          passwordSalt: prevReq?.passwordSalt,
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
      (u) =>
        (u.authType === 'staff' || Boolean(u.username)) &&
        normalizeUsername(u.username || '') === cleanU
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

  private recordUserLogin(
    email: string,
    profile: { name?: string; picture?: string }
  ): UserAccessRecord | null {
    const cleanEmail = normalizeEmail(email);
    const idx = this.usersDb.users.findIndex(
      (u) =>
        (u.authType ?? (u.username ? 'staff' : 'google')) === 'google' &&
        normalizeEmail(u.email) === cleanEmail
    );
    if (idx === -1) return null;

    const existing = this.usersDb.users[idx];
    const now = new Date().toISOString();
    const updated: UserAccessRecord = {
      ...existing,
      avatarUrl: existing.profileUpdatedAt
        ? existing.avatarUrl
        : existing.avatarUrl || profile.picture,
      displayName:
        !existing.profileUpdatedAt &&
        existing.displayName === existing.email.split('@')[0] &&
        profile.name
          ? profile.name.slice(0, 100)
          : existing.displayName,
      lastLoginAt: now,
      updatedAt: now,
    };
    this.usersDb.users[idx] = updated;
    this.saveUsersDb();
    return updated;
  }

  private updateSelfProfile(
    identity: { authType?: UserAuthType; email?: string; username?: string },
    input: {
      displayName?: string;
      department?: string;
      whatsappNumber?: string;
      contactEmail?: string;
      avatarUrl?: string;
    }
  ): PublicUserAccessRecord {
    const isStaffMode =
      identity.authType === 'staff' || Boolean(identity.username);
    const idx = this.usersDb.users.findIndex((u) => {
      if (isStaffMode && identity.username) {
        return (
          (u.authType === 'staff' || Boolean(u.username)) &&
          normalizeUsername(u.username || '') ===
            normalizeUsername(identity.username)
        );
      }
      if (identity.email) {
        return (
          (u.authType ?? 'google') === 'google' &&
          normalizeEmail(u.email) === normalizeEmail(identity.email)
        );
      }
      return false;
    });

    if (idx === -1) {
      throw new Error('Akun pengguna tidak ditemukan.');
    }

    const existing = this.usersDb.users[idx];
    const isStaff = existing.authType === 'staff' || Boolean(existing.username);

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
    if (input.contactEmail !== undefined && isStaff) {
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
    identity: { authType?: UserAuthType; email?: string; username?: string },
    currentPassword: string,
    newPassword: string
  ): Promise<PublicUserAccessRecord> {
    const isStaffMode =
      identity.authType === 'staff' || Boolean(identity.username);
    if (!isStaffMode || !identity.username) {
      throw new Error(
        'Akun Google menggunakan kata sandi Akun Google Anda dan tidak diubah dari sini.'
      );
    }

    const idx = this.usersDb.users.findIndex(
      (u) =>
        (u.authType === 'staff' || Boolean(u.username)) &&
        normalizeUsername(u.username || '') ===
          normalizeUsername(identity.username || '')
    );
    if (idx === -1) {
      throw new Error('Akun karyawan tidak ditemukan.');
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
    const actorKey =
      authUser.authType === 'staff' && authUser.username
        ? `staff:${authUser.username}`
        : `google:${authUser.email}`;
    const canMeal =
      authUser.permissions.includes('meal') ||
      authUser.permissions.includes('meal-canteen') ||
      authUser.permissions.includes('meal-hr');
    const canMod =
      authUser.isOwner ||
      authUser.permissions.includes('mod') ||
      authUser.permissions.includes('mod-settings');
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
    const idx = this.usersDb.users.findIndex(
      (u) =>
        u.id === id ||
        ((u.authType ?? 'google') === 'google' &&
          normalizeEmail(u.email) === targetEmail)
    );
    if (idx === -1) return false;
    const target = this.usersDb.users[idx];
    if (
      target.isOwner ||
      ((target.authType ?? 'google') === 'google' &&
        normalizeEmail(target.email) === OWNER_ADMIN_EMAIL)
    ) {
      throw new Error('Akun admin utama tidak dapat dihapus.');
    }
    this.usersDb.users.splice(idx, 1);
    this.saveUsersDb();
    return true;
  }

  private deleteUserByEmail(email: string): boolean {
    const target = normalizeEmail(email);
    if (!target || target === OWNER_ADMIN_EMAIL) return false;
    const idx = this.usersDb.users.findIndex(
      (u) =>
        normalizeEmail(u.email) === target && (u.authType ?? 'google') === 'google'
    );
    if (idx === -1) return false;
    if (this.usersDb.users[idx].isOwner) return false;
    this.usersDb.users.splice(idx, 1);
    this.saveUsersDb();
    return true;
  }

  private async syncUserAccessFromFirestore(
    email: string,
    idToken: string,
    profile: { name?: string; picture?: string }
  ): Promise<void> {
    const cleanEmail = normalizeEmail(email);
    if (
      !cleanEmail ||
      !FIREBASE_PROJECT_ID ||
      FIREBASE_PROJECT_ID === 'remixed-project-id' ||
      !idToken
    ) {
      return;
    }

    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_PROJECT_ID
    )}/databases/${encodeURIComponent(
      FIREBASE_DATABASE_ID
    )}/documents/userAccess/${encodeURIComponent(cleanEmail)}`;

    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${idToken}` },
        signal: AbortSignal.timeout(6000),
      });
      if (res.status === 404) {
        if (cleanEmail === OWNER_ADMIN_EMAIL) {
          this.recordUserLogin(cleanEmail, profile);
        } else {
          this.deleteUserByEmail(cleanEmail);
        }
        return;
      }
      if (!res.ok) return;

      const docJson = (await res.json()) as {
        fields?: Record<
          string,
          {
            stringValue?: string;
            booleanValue?: boolean;
            arrayValue?: { values?: Array<{ stringValue?: string }> };
          }
        >;
      };
      const fields = docJson.fields ?? {};
      const existingLocal = this.findUserByEmail(cleanEmail);
      const hasCustomProfile = Boolean(existingLocal?.profileUpdatedAt);

      const firestoreDisplayName =
        typeof fields.displayName?.stringValue === 'string' &&
        fields.displayName.stringValue.trim()
          ? fields.displayName.stringValue.trim()
          : profile.name || cleanEmail.split('@')[0];
      const displayName = hasCustomProfile
        ? existingLocal?.displayName || firestoreDisplayName
        : firestoreDisplayName;
      const isActive = Boolean(fields.isActive?.booleanValue);
      const rawPerms =
        fields.permissions?.arrayValue?.values
          ?.map((v) => v.stringValue)
          .filter((v): v is string => typeof v === 'string') ?? [];
      const permissions = sanitizePermissions(rawPerms);
      const firestoreDept =
        typeof fields.department?.stringValue === 'string' &&
        fields.department.stringValue.trim()
          ? fields.department.stringValue.trim().slice(0, 80)
          : undefined;
      const department = hasCustomProfile
        ? existingLocal?.department
        : firestoreDept;
      const whatsappRaw =
        typeof fields.whatsappNumber?.stringValue === 'string'
          ? normalizeWhatsAppNumber(fields.whatsappNumber.stringValue)
          : '';
      const firestoreWa = isValidWhatsAppNumber(whatsappRaw)
        ? whatsappRaw
        : undefined;
      const whatsappNumber = hasCustomProfile
        ? existingLocal?.whatsappNumber
        : firestoreWa;
      const hasDeptAdminField = fields.isDepartmentAdmin?.booleanValue !== undefined;
      const isDepartmentAdmin = Boolean(fields.isDepartmentAdmin?.booleanValue);

      this.upsertUser({
        email: cleanEmail,
        displayName,
        ...(department !== undefined ? { department } : {}),
        ...(whatsappNumber !== undefined ? { whatsappNumber } : {}),
        ...(hasDeptAdminField ? { isDepartmentAdmin } : {}),
        permissions,
        isActive,
      });
      this.recordUserLogin(cleanEmail, {
        name: profile.name || displayName,
        picture: hasCustomProfile
          ? undefined
          : typeof fields.avatarUrl?.stringValue === 'string' &&
              fields.avatarUrl.stringValue
            ? fields.avatarUrl.stringValue
            : profile.picture,
      });
    } catch {
      // Fall back gracefully to DO-cached user permissions
    }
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
        authType: payload.authType === 'staff' ? 'staff' : 'google',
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
      authType: dbUser.authType ?? (dbUser.username ? 'staff' : 'google'),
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

  private toFoActor(user: ResolvedSessionUser): FoActorInfo {
    return {
      key:
        user.authType === 'staff' && user.username
          ? `staff:${user.username}`
          : `google:${user.email}`,
      name: user.name,
      department: user.department || '-',
      whatsappNumber: user.whatsappNumber,
      isOwner: user.isOwner,
    };
  }

  private toMealActor(user: ResolvedSessionUser): MealActorInfo {
    return {
      userKey:
        user.authType === 'staff' && user.username
          ? `staff:${user.username}`
          : `google:${user.email}`,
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
      if (token.split('.').length === 3) {
        const claims = await verifyFirebaseIdToken(token);
        if (claims && claims.emailVerified) {
          const displayName =
            claims.name?.trim() || claims.email.split('@')[0];
          await this.syncUserAccessFromFirestore(claims.email, token, {
            name: displayName,
            picture: claims.picture,
          });
          return {
            payload: {
              email: claims.email,
              name: displayName,
              picture: claims.picture,
              exp: Date.now() + SESSION_TTL_MS,
            },
            viaCookie: false,
          };
        }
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
          { error: 'Silakan login dengan Google terlebih dahulu.' },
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
              'Akun Google Anda belum terdaftar atau sedang dinonaktifkan oleh admin.',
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
          { error: 'Silakan login dengan Google terlebih dahulu.' },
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

  private isGoogleOAuthConfigured(): boolean {
    const clientId = (this.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (this.env.GOOGLE_CLIENT_SECRET || '').trim();
    return Boolean(
      clientId &&
        clientSecret &&
        clientId !== 'MY_GOOGLE_CLIENT_ID' &&
        clientSecret !== 'MY_GOOGLE_CLIENT_SECRET'
    );
  }

  private resolveRequestOrigin(request: Request): string {
    const envUrl = (this.env.APP_URL || '').trim();
    if (envUrl && envUrl !== 'MY_APP_URL') {
      try {
        const parsed = new URL(envUrl);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          return parsed.origin;
        }
      } catch {
        // Fall through
      }
    }
    const reqUrl = new URL(request.url);
    const host =
      request.headers.get('x-forwarded-host')?.split(',')[0].trim() ||
      request.headers.get('host') ||
      reqUrl.host;
    const proto =
      host.startsWith('localhost') || host.startsWith('127.0.0.1')
        ? reqUrl.protocol.replace(':', '')
        : 'https';
    return `${proto}://${host}`;
  }

  private getCallbackUrls(request: Request): string[] {
    const current = `${this.resolveRequestOrigin(request)}/auth/callback`;
    return Array.from(new Set([current, ...KNOWN_CLOUD_RUN_CALLBACKS]));
  }

  private cleanupOAuthMaps(): void {
    const now = Date.now();
    for (const [k, v] of this.oauthStates.entries()) {
      if (now - v.createdAt > OAUTH_STATE_TTL_MS) this.oauthStates.delete(k);
    }
    for (const [k, v] of this.oauthExchangeCodes.entries()) {
      if (now - v.createdAt > OAUTH_EXCHANGE_TTL_MS) {
        this.oauthExchangeCodes.delete(k);
      }
    }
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
    if (hmac) {
      const user = this.resolveSessionUser(hmac);
      return Boolean(
        user.isRegistered && user.isActive && user.permissions.includes('remote')
      );
    }
    if (rawToken.split('.').length === 3) {
      const claims = await verifyFirebaseIdToken(rawToken);
      if (claims && claims.emailVerified) {
        await this.syncUserAccessFromFirestore(claims.email, rawToken, {
          name: claims.name,
          picture: claims.picture,
        });
        const user = this.resolveSessionUser({
          email: claims.email,
          name: claims.name || claims.email,
          exp: Date.now() + SESSION_TTL_MS,
        });
        return Boolean(
          user.isRegistered &&
            user.isActive &&
            user.permissions.includes('remote')
        );
      }
    }
    return false;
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
    await this.ensureInitialized();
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
          firebaseAuthEnabled:
            Boolean(FIREBASE_PROJECT_ID) &&
            FIREBASE_PROJECT_ID !== 'remixed-project-id',
          googleOAuthConfigured:
            (Boolean(FIREBASE_PROJECT_ID) &&
              FIREBASE_PROJECT_ID !== 'remixed-project-id') ||
            this.isGoogleOAuthConfigured(),
          callbackUrls: this.getCallbackUrls(request),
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

    if (pathname === '/api/auth/firebase-session' && method === 'POST') {
      if (!FIREBASE_PROJECT_ID || FIREBASE_PROJECT_ID === 'remixed-project-id') {
        return jsonResponse(
          { error: 'Firebase Authentication belum dikonfigurasi di server.' },
          503
        );
      }
      const body = (await request.json().catch(() => ({}))) as {
        idToken?: string;
      };
      const authHeader = request.headers.get('authorization') || '';
      const headerToken = authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
      const bodyToken =
        typeof body?.idToken === 'string' ? body.idToken.trim() : '';
      const idToken = bodyToken || headerToken;
      if (!idToken) {
        return jsonResponse({ error: 'Token Firebase tidak ditemukan.' }, 400);
      }

      const decoded = await verifyFirebaseIdToken(idToken);
      if (!decoded) {
        return jsonResponse(
          {
            error:
              'Sesi Google Firebase tidak valid atau sudah kedaluwarsa. Silakan login ulang.',
          },
          401
        );
      }
      if (!decoded.emailVerified) {
        return jsonResponse(
          { error: 'Akun Google Anda belum memiliki email terverifikasi.' },
          403
        );
      }

      const cleanEmail = normalizeEmail(decoded.email);
      const displayName = (
        decoded.name?.trim() || cleanEmail.split('@')[0]
      ).slice(0, 120);

      await this.syncUserAccessFromFirestore(cleanEmail, idToken, {
        name: displayName,
        picture: decoded.picture,
      });

      const sessionToken = await signSessionToken(
        {
          email: cleanEmail,
          name: displayName,
          picture: decoded.picture,
          exp: Date.now() + SESSION_TTL_MS,
        },
        this.getSessionSecret()
      );

      const user = this.resolveSessionUser({
        email: cleanEmail,
        name: displayName,
        picture: decoded.picture,
        exp: Date.now() + SESSION_TTL_MS,
      });

      return jsonResponse(
        {
          authenticated: true,
          firebaseAuthEnabled: true,
          googleOAuthConfigured: true,
          callbackUrls: this.getCallbackUrls(request),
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

    if (pathname === '/api/auth/google/url' && method === 'GET') {
      this.cleanupOAuthMaps();
      const callbackUrls = this.getCallbackUrls(request);
      if (!this.isGoogleOAuthConfigured()) {
        return jsonResponse(
          {
            missingConfig: true,
            callbackUrls,
            error:
              'Google Sign-In OAuth langsung belum dikonfigurasi di Cloudflare Secrets.',
          },
          503
        );
      }
      const clientId = (this.env.GOOGLE_CLIENT_ID || '').trim();
      const redirectUri = `${this.resolveRequestOrigin(request)}/auth/callback`;
      const state = randomHex(24);
      this.oauthStates.set(state, { createdAt: Date.now(), redirectUri });
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        access_type: 'online',
        prompt: 'select_account',
        state,
      });
      return jsonResponse({
        url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
        callbackUrls,
      });
    }

    if (
      (pathname === '/auth/callback' || pathname === '/auth/callback/') &&
      method === 'GET'
    ) {
      this.cleanupOAuthMaps();
      const renderPopup = (
        html: string,
        status = 200,
        setCookieHeader?: string
      ) => {
        const headers: Record<string, string> = {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        };
        if (setCookieHeader) headers['Set-Cookie'] = setCookieHeader;
        return new Response(html, { status, headers });
      };

      const rawError = url.searchParams.get('error') || '';
      if (rawError) {
        return renderPopup(
          `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Login Dibatalkan</title></head><body style="font-family:system-ui,sans-serif;padding:24px;color:#0f172a;background:#faf8f4;"><h2 style="margin:0 0 8px">Login Google Dibatalkan</h2><p style="margin:0 0 16px;color:#475569;">${escapeHtmlText(
            rawError
          )}</p><script>if(window.opener){window.opener.postMessage({type:'GOOGLE_OAUTH_ERROR',error:${JSON.stringify(
            rawError
          ).replace(/</g, '\\u003c')}},'*');}setTimeout(function(){window.close();},1200);</script></body></html>`,
          400
        );
      }

      const code = url.searchParams.get('code') || '';
      const state = url.searchParams.get('state') || '';
      const storedState = state ? this.oauthStates.get(state) : undefined;
      if (state) this.oauthStates.delete(state);

      if (
        !code ||
        !storedState ||
        Date.now() - storedState.createdAt > OAUTH_STATE_TTL_MS
      ) {
        return renderPopup(
          `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Sesi OAuth Kedaluwarsa</title></head><body style="font-family:system-ui,sans-serif;padding:24px;color:#0f172a;background:#faf8f4;"><h2 style="margin:0 0 8px">Sesi Login Tidak Valid</h2><p style="margin:0;color:#475569;">Silakan tutup jendela ini dan ulangi proses Login dengan Google.</p></body></html>`,
          400
        );
      }

      if (!this.isGoogleOAuthConfigured()) {
        return renderPopup(
          `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Konfigurasi Belum Lengkap</title></head><body style="font-family:system-ui,sans-serif;padding:24px;color:#0f172a;background:#faf8f4;"><h2 style="margin:0 0 8px">Konfigurasi Google OAuth Belum Tersedia</h2><p style="margin:0;color:#475569;">GOOGLE_CLIENT_ID atau GOOGLE_CLIENT_SECRET belum diatur.</p></body></html>`,
          503
        );
      }

      try {
        const tokenParams = new URLSearchParams({
          code,
          client_id: (this.env.GOOGLE_CLIENT_ID || '').trim(),
          client_secret: (this.env.GOOGLE_CLIENT_SECRET || '').trim(),
          redirect_uri: storedState.redirectUri,
          grant_type: 'authorization_code',
        });
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: tokenParams.toString(),
          signal: AbortSignal.timeout(10000),
        });
        const tokenJson = (await tokenRes.json()) as {
          access_token?: string;
          error_description?: string;
          error?: string;
        };
        if (!tokenRes.ok || !tokenJson.access_token) {
          throw new Error(
            tokenJson.error_description ||
              tokenJson.error ||
              'Gagal menukar kode otorisasi Google.'
          );
        }

        const profileRes = await fetch(
          'https://www.googleapis.com/oauth2/v3/userinfo',
          {
            headers: { Authorization: `Bearer ${tokenJson.access_token}` },
            signal: AbortSignal.timeout(8000),
          }
        );
        const profile = (await profileRes.json()) as {
          email?: string;
          email_verified?: boolean;
          name?: string;
          picture?: string;
        };
        if (
          !profileRes.ok ||
          !profile.email ||
          profile.email_verified !== true
        ) {
          throw new Error('Akun Google tidak memiliki email terverifikasi.');
        }

        const cleanEmail = normalizeEmail(profile.email);
        const displayName = (profile.name || cleanEmail.split('@')[0]).slice(
          0,
          120
        );
        const picture =
          typeof profile.picture === 'string' ? profile.picture : undefined;

        this.recordUserLogin(cleanEmail, { name: displayName, picture });

        const sessionToken = await signSessionToken(
          {
            email: cleanEmail,
            name: displayName,
            picture,
            exp: Date.now() + SESSION_TTL_MS,
          },
          this.getSessionSecret()
        );

        const exchangeCode = randomHex(24);
        this.oauthExchangeCodes.set(exchangeCode, {
          createdAt: Date.now(),
          token: sessionToken,
          email: cleanEmail,
          name: displayName,
          picture,
        });

        const payloadScript = JSON.stringify({
          type: 'GOOGLE_OAUTH_SUCCESS',
          exchangeCode,
        }).replace(/</g, '\\u003c');

        return renderPopup(
          `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Login Berhasil — Aston Inn Mataram - Dashboard</title></head><body style="font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#faf8f4;color:#14213d;text-align:center;padding:24px;"><div style="background:#fff;border:1px solid #e8e3d9;border-radius:16px;padding:24px 28px;max-width:360px;box-shadow:0 10px 25px rgba(15,23,42,.08);"><h2 style="margin:0 0 8px;font-size:18px;">Login Google Berhasil</h2><p style="margin:0;font-size:13px;color:#475569;">Jendela ini akan tertutup otomatis...</p></div><script>(function(){var msg=${payloadScript};try{if(window.opener&&!window.opener.closed){window.opener.postMessage(msg,'*');}}catch(e){}setTimeout(function(){window.close();},350);})();</script></body></html>`,
          200,
          buildSessionSetCookieHeader(sessionToken, isHttpsRequest(request))
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Autentikasi Google gagal.';
        return renderPopup(
          `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Login Gagal</title></head><body style="font-family:system-ui,sans-serif;padding:24px;color:#0f172a;background:#faf8f4;"><h2 style="margin:0 0 8px">Login Google Gagal</h2><p style="margin:0;color:#b91c1c;">${escapeHtmlText(
            message
          )}</p><script>if(window.opener){window.opener.postMessage({type:'GOOGLE_OAUTH_ERROR',error:${JSON.stringify(
            message
          ).replace(/</g, '\\u003c')}},'*');}</script></body></html>`,
          400
        );
      }
    }

    if (pathname === '/api/auth/exchange' && method === 'POST') {
      this.cleanupOAuthMaps();
      const body = (await request.json().catch(() => ({}))) as {
        exchangeCode?: string;
      };
      const exchangeCode =
        typeof body?.exchangeCode === 'string' ? body.exchangeCode.trim() : '';
      if (!exchangeCode) {
        return jsonResponse(
          { error: 'Kode pertukaran sesi tidak valid.' },
          400
        );
      }
      const entry = this.oauthExchangeCodes.get(exchangeCode);
      this.oauthExchangeCodes.delete(exchangeCode);
      if (!entry || Date.now() - entry.createdAt > OAUTH_EXCHANGE_TTL_MS) {
        return jsonResponse(
          {
            error: 'Kode sesi Google sudah kedaluwarsa. Silakan login ulang.',
          },
          401
        );
      }
      const payload = await verifySessionToken(
        entry.token,
        this.getSessionSecret()
      );
      if (!payload) {
        return jsonResponse({ error: 'Token sesi tidak valid.' }, 401);
      }
      const user = this.resolveSessionUser(payload);
      return jsonResponse(
        {
          authenticated: true,
          googleOAuthConfigured: this.isGoogleOAuthConfigured(),
          callbackUrls: this.getCallbackUrls(request),
          token: entry.token,
          user,
        },
        200,
        {
          'Set-Cookie': buildSessionSetCookieHeader(
            entry.token,
            isHttpsRequest(request)
          ),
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
      const verifiedUser = await this.verifyStaffCredentials(
        username,
        password
      );
      if (!verifiedUser) {
        return jsonResponse(
          { error: 'Username atau password karyawan salah.' },
          401
        );
      }
      if (!verifiedUser.isActive) {
        return jsonResponse(
          { error: 'Akun karyawan Anda sedang dinonaktifkan oleh admin.' },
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
          firebaseAuthEnabled:
            Boolean(FIREBASE_PROJECT_ID) &&
            FIREBASE_PROJECT_ID !== 'remixed-project-id',
          googleOAuthConfigured:
            (Boolean(FIREBASE_PROJECT_ID) &&
              FIREBASE_PROJECT_ID !== 'remixed-project-id') ||
            this.isGoogleOAuthConfigured(),
          callbackUrls: this.getCallbackUrls(request),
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
          authType: updatedRecord.authType ?? authUser.authType,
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
      const actorKey =
        authUser.authType === 'staff' && authUser.username
          ? `staff:${authUser.username}`
          : `google:${authUser.email}`;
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
        ownerEmail: OWNER_ADMIN_EMAIL,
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
        const authType: UserAuthType =
          body.authType === 'staff' ? 'staff' : 'google';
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

        if (authType === 'staff') {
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
        }

        const user = this.upsertUser({
          email: typeof body.email === 'string' ? body.email : '',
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
        ((existing.authType === 'staff' &&
          authUser.authType === 'staff' &&
          existing.username === authUser.username) ||
          ((existing.authType ?? 'google') === 'google' &&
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
        const authType: UserAuthType =
          body.authType === 'google' ? 'google' : 'staff';
        const requestItem = await this.createAccessRequest({
          authType,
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
        const identityLabel =
          requestItem.authType === 'staff'
            ? `@${requestItem.username || '-'}`
            : requestItem.email || '-';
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
          authUser?.name || authUser?.email || 'Admin'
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
          authUser?.name || authUser?.email || 'Admin',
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
    // IT Wi-Fi Signal & Channel Scanner + Live Relay Agent API
    // ------------------------------------------------------------------------
    if (pathname === '/api/it/wifi-scan' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'it-wifi'
      );
      if (errorResponse) return errorResponse;
      return jsonResponse({
        ok: true,
        available: false,
        source: 'host-os',
        osPlatform: 'Cloudflare Worker',
        scannedAt: new Date().toISOString(),
        reason:
          'Cloudflare Edge tidak memiliki adaptor Wi-Fi fisik. Jalankan Agen Wi-Fi Scanner pada laptop Windows/Mac/Linux atau HP Termux untuk memantau kekuatan sinyal dBm & channel real-time.',
        connected: null,
        accessPoints: [],
      });
    }

    if (pathname === '/api/it/wifi-relay/session' && method === 'POST') {
      const { user: authUser, errorResponse } = await this.requireMenuPermission(
        request,
        'it-wifi'
      );
      if (errorResponse || !authUser) return errorResponse!;
      const relay = this.getOrCreateWifiRelay(authUser);
      const origin = this.resolveRequestOrigin(request);
      return jsonResponse({
        ok: true,
        code: relay.code,
        secret: relay.secret,
        pushUrl: `${origin}/api/it/wifi-relay/push`,
        updatedAt: relay.updatedAt,
      });
    }

    if (
      pathname.startsWith('/api/it/wifi-relay/agent/') &&
      method === 'GET'
    ) {
      const { user: authUser, errorResponse } = await this.requireMenuPermission(
        request,
        'it-wifi'
      );
      if (errorResponse || !authUser) return errorResponse!;
      const relay = this.getOrCreateWifiRelay(authUser);
      const origin = this.resolveRequestOrigin(request);
      const pushUrl = `${origin}/api/it/wifi-relay/push`;
      const platform = pathname
        .slice('/api/it/wifi-relay/agent/'.length)
        .toLowerCase();

      if (platform === 'windows') {
        const bat = buildWifiWindowsAgentBat({
          relayPushUrl: pushUrl,
          relayCode: relay.code,
          relaySecret: relay.secret,
        });
        return new Response(bat, {
          status: 200,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Disposition':
              'attachment; filename="Aston-WiFi-Scanner.bat"',
            'Cache-Control': 'no-store',
          },
        });
      }

      const mjs = buildWifiCrossPlatformAgentMjs({
        relayPushUrl: pushUrl,
        relayCode: relay.code,
        relaySecret: relay.secret,
      });
      return new Response(mjs, {
        status: 200,
        headers: {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Content-Disposition':
            'attachment; filename="aston-wifi-scanner.mjs"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (pathname === '/api/it/wifi-relay/push' && method === 'POST') {
      const body = (await request.json().catch(() => null)) as
        | { code?: unknown; secret?: unknown; snapshot?: unknown }
        | null;
      const code = String(body?.code || '').trim().toUpperCase();
      const secret = String(body?.secret || '').trim();
      const relay = code ? this.wifiRelays.get(code) : undefined;
      if (!relay || !secret || relay.secret !== secret) {
        return jsonResponse(
          { error: 'Kode atau secret relay tidak valid.' },
          401
        );
      }
      const sanitized = sanitizeWifiSnapshotPayload(
        body?.snapshot,
        'agent-push'
      );
      if (!sanitized) {
        return jsonResponse(
          { error: 'Format data Wi-Fi tidak valid.' },
          400
        );
      }
      relay.snapshot = sanitized;
      relay.updatedAt = Date.now();
      return jsonResponse({ ok: true, updatedAt: relay.updatedAt });
    }

    if (pathname === '/api/it/wifi-relay/latest' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'it-wifi'
      );
      if (errorResponse) return errorResponse;
      const code = (url.searchParams.get('code') || '').trim().toUpperCase();
      const relay = code ? this.wifiRelays.get(code) : undefined;
      if (!relay) {
        return jsonResponse(
          { error: 'Sesi relay Wi-Fi tidak ditemukan.' },
          404
        );
      }
      return jsonResponse({
        ok: true,
        code: relay.code,
        updatedAt: relay.updatedAt,
        snapshot: relay.snapshot,
      });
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
          userKey:
            u.authType === 'staff' && u.username
              ? `staff:${u.username}`
              : `google:${u.email}`,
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
        userKey:
          authUser.authType === 'staff' && authUser.username
            ? `staff:${authUser.username}`
            : `google:${authUser.email}`,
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
        userKey:
          authUser.authType === 'staff' && authUser.username
            ? `staff:${authUser.username}`
            : `google:${authUser.email}`,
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
        userKey:
          authUser.authType === 'staff' && authUser.username
            ? `staff:${authUser.username}`
            : `google:${authUser.email}`,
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
        userKey:
          authUser.authType === 'staff' && authUser.username
            ? `staff:${authUser.username}`
            : `google:${authUser.email}`,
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
        userKey:
          authUser.authType === 'staff' && authUser.username
            ? `staff:${authUser.username}`
            : `google:${authUser.email}`,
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
        userKey:
          authUser.authType === 'staff' && authUser.username
            ? `staff:${authUser.username}`
            : `google:${authUser.email}`,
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
        userKey:
          authUser.authType === 'staff' && authUser.username
            ? `staff:${authUser.username}`
            : `google:${authUser.email}`,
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
        userKey:
          authUser.authType === 'staff' && authUser.username
            ? `staff:${authUser.username}`
            : `google:${authUser.email}`,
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
        userKey:
          authUser.authType === 'staff' && authUser.username
            ? `staff:${authUser.username}`
            : `google:${authUser.email}`,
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
          userKey:
            authUser.authType === 'staff' && authUser.username
              ? `staff:${authUser.username}`
              : `google:${authUser.email}`,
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
          userKey:
            authUser.authType === 'staff' && authUser.username
              ? `staff:${authUser.username}`
              : `google:${authUser.email}`,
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
          userKey:
            authUser.authType === 'staff' && authUser.username
              ? `staff:${authUser.username}`
              : `google:${authUser.email}`,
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
          userKey:
            authUser.authType === 'staff' && authUser.username
              ? `staff:${authUser.username}`
              : `google:${authUser.email}`,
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
          userKey:
            authUser.authType === 'staff' && authUser.username
              ? `staff:${authUser.username}`
              : `google:${authUser.email}`,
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
          userKey:
            authUser.authType === 'staff' && authUser.username
              ? `staff:${authUser.username}`
              : `google:${authUser.email}`,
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
        userKey:
          authUser.authType === 'staff' && authUser.username
            ? `staff:${authUser.username}`
            : `google:${authUser.email}`,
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
        userKey:
          authUser.authType === 'staff' && authUser.username
            ? `staff:${authUser.username}`
            : `google:${authUser.email}`,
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
        userKey:
          authUser.authType === 'staff' && authUser.username
            ? `staff:${authUser.username}`
            : `google:${authUser.email}`,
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
      return jsonResponse({ ok: true, removed });
    }

    if (pathname === '/api/devices/seed-demo' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'dashboard-tv'
      );
      if (errorResponse) return errorResponse;
      const added = this.fleetStore.restoreDemo130();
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
      if (!body.name) {
        return jsonResponse({ error: 'Group name is required' }, 400);
      }
      const grp = this.fleetStore.createGroup({
        name: body.name,
        floorZone: body.floorZone || 'Building Main',
        description: body.description || '',
        defaultSsid: body.defaultSsid || 'Smart',
        defaultDashboardTitle: body.defaultDashboardTitle || 'Daily KPI Board',
        enforceSettingsLock: Boolean(body.enforceSettingsLock),
      });
      return jsonResponse({ ok: true, group: grp });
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

  private getOrCreateWifiRelay(user: ResolvedSessionUser) {
    const cutoff = Date.now() - 4 * 60 * 60 * 1000;
    for (const [k, v] of this.wifiRelays.entries()) {
      if (v.updatedAt < cutoff) this.wifiRelays.delete(k);
    }
    while (this.wifiRelays.size > 60) {
      const oldest = this.wifiRelays.keys().next().value;
      if (!oldest) break;
      this.wifiRelays.delete(oldest);
    }
    const ownerKey = (user.email || user.username || 'it').toLowerCase();
    for (const entry of this.wifiRelays.values()) {
      if (entry.ownerKey === ownerKey) {
        entry.updatedAt = Date.now();
        return entry;
      }
    }
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    const secret = randomHex(18);
    const created = {
      code,
      secret,
      ownerKey,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      snapshot: null,
    };
    this.wifiRelays.set(code, created);
    return created;
  }
}
