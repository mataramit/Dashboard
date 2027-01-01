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
  type WaNotificationCategory,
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
  buildHkRoomCaptureBlock,
  getHkWitaDateAndTime,
  type HkActorInfo,
  type HkDatabaseState,
} from '../server/hkStore';
import {
  FinanceStore,
  type FbActorInfo,
  type FinanceDatabaseState,
} from '../server/financeStore';
import {
  KitchenStore,
  buildKitchenExpiryWaMessage,
  getKitchenWitaHour,
  getKitchenWitaNow,
  isKitchenReminderLeader,
  type KitchenStoreDatabaseState,
} from '../server/kitchenStore';
import {
  HrStore,
  buildPermitCaptureBlock,
  hrStageLabel,
  type HrPermitActorInfo,
  type HrPermitDatabaseState,
  type HrPermitRecord,
  type HrPermitStage,
} from '../server/hrStore';
import { readKitchenLabelWithGemini } from '../server/kitchenLabelReader';
import {
  GStoreStore,
  buildGStoreOutNoticeHtml,
  buildGStoreOutNoticeMessage,
  isGStoreDefaultNoticeUser,
  type GStoreActor,
  type GStoreBatchEntry,
  type GStoreDatabaseState,
} from '../server/gstoreStore';
import { readGStoreDocumentWithGemini } from '../server/gstoreDocReader';
import {
  ArcadeStore,
  type ArcadeDatabaseState,
  type ArcadeGameType,
  type ArcadePlayerRef,
} from '../server/arcadeStore';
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
import {
  dispatchWorkOrderWhatsApp,
  sendDirectWhatsAppText,
  testWhatsAppGateway,
} from '../server/waNotifier';
import {
  hashPasswordPbkdf2,
  verifyPasswordPbkdf2,
} from '../server/passwordHash';
import {
  isSignageEventCurrentlyActive,
  normalizeSignageDate,
  normalizeSignageHHMM,
} from '../src/utils/signageScheduleUtils';
import {
  buildAndroidKioskProjectZip,
  buildLgWebOsPackageZip,
  buildSignageManifestJson,
} from '../server/signagePackageBuilder';
import { proxyGoogleDriveMedia } from '../server/gdriveMediaProxy';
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
import { APP_UPDATES } from '../src/shared/appUpdates';
import { getDailyGoldPrices } from '../server/goldPriceService';
import { getDailyExchangeRates } from '../server/exchangeRateService';
import { getMataramWeather } from '../server/weatherService';
import { PresenceTracker, type OnlinePresenceStatus } from '../server/presenceCore';
import { ArcadeInviteStore, type ArcadeRoomInvite } from '../server/arcadeInvites';
import {
  buildApprovalEmailHtml,
  buildApprovalWaMessage,
  isValidAppsScriptUrl,
  parseEmailList,
  renderApprovalResultPage,
  renderKitchenUsedConfirmPage,
  resolveDefaultApprovalEmailConfig,
  sanitizeApprovalEmailConfig,
  sendViaApprovalAppsScript,
  signApprovalToken,
  toPublicApprovalEmailConfig,
  verifyApprovalToken,
  type ApprovalEmailPublicConfig,
  type ApprovalEmailStoredConfig,
  type ApprovalEmailTargetType,
} from '../server/approvalEmailService';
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
  'fo-card',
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
  'finance-gstore-in',
  'finance-gstore-out',
  'finance-gstore-adjust',
  'it-speedtest',
  'it-wifi',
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
  seenAppUpdateIds?: Record<string, string[]>;
  vapidKeys?: VapidKeyPairStored;
  pushSubscriptions?: PushSubscriptionRecord[];
  approvalEmailConfig?: ApprovalEmailStoredConfig;
  approvalEmailUsedNonces?: string[];
  approvalGroupResults?: Record<
    string,
    { by: string; decision: 'approve' | 'reject'; at: string }
  >;
}

interface SignageDatabase {
  screens: SignageScreen[];
  events: SignageEvent[];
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
  private readonly presenceTracker = new PresenceTracker();
  private readonly arcadeInviteStore = new ArcadeInviteStore();
  private signageDb: SignageDatabase = createSignageSeed();
  private fleetStore!: FleetStore;
  private foStore!: FoStore;
  private mealStore!: MealStore;
  private modStore!: ModStore;
  private hkStore!: HkStore;
  private financeStore!: FinanceStore;
  private kitchenStore!: KitchenStore;
  private gstoreStore!: GStoreStore;
  private arcadeStore!: ArcadeStore;
  private arcadeWsClients = new Set<{
    ws: WebSocket;
    userId: string;
    roomCode?: string;
  }>();
  private arcadeTickTimer: ReturnType<typeof setInterval> | null = null;
  private hrStore!: HrStore;
  private salesStore!: SalesStore;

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
          seenAppUpdateIds:
            storedUsers.seenAppUpdateIds &&
            typeof storedUsers.seenAppUpdateIds === 'object'
              ? storedUsers.seenAppUpdateIds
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
                a.id.startsWith('alt-offline-7d-') &&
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
                  severity: 'warning',
                  title: `TV Offline > 7 Hari: ${alt.deviceName}`,
                  body: alt.message,
                  tag: `tv-offline-7d-${alt.deviceId}`,
                  targetTab: 'it',
                  targetSubTab: 'dashboard-tv',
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

      this.initPhase = 'kitchenStore';
      const storedKitchen =
        await this.ctx.storage.get<KitchenStoreDatabaseState>('kitchenState');
      this.kitchenStore = new KitchenStore({
        skipDisk: true,
        initialState: storedKitchen ?? null,
        onChange: (state) => {
          void this.ctx.storage.put('kitchenState', state);
        },
      });

      this.initPhase = 'gstoreStore';
      const storedGStore =
        await this.ctx.storage.get<GStoreDatabaseState>('gstoreState');
      this.gstoreStore = new GStoreStore({
        skipDisk: true,
        initialState: storedGStore ?? null,
        onChange: (state) => {
          void this.ctx.storage.put('gstoreState', state);
        },
      });

      this.initPhase = 'arcadeStore';
      const storedArcade =
        await this.ctx.storage.get<ArcadeDatabaseState>('arcadeState');
      this.arcadeStore = new ArcadeStore({
        skipDisk: true,
        initialState: storedArcade ?? null,
        hotelIpAllowlistEnv: this.env.HOTEL_IP_ALLOWLIST || '',
        onChange: (state) => {
          void this.ctx.storage.put('arcadeState', state);
        },
      });

      this.initPhase = 'hrStore';
      const storedHr =
        await this.ctx.storage.get<HrPermitDatabaseState>('hrState');
      this.hrStore = new HrStore({
        skipDisk: true,
        initialState: storedHr ?? undefined,
        onChange: (state) => {
          void this.ctx.storage.put('hrState', state);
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

    const rawContactSource = input.contactEmail ?? input.email;
    const cleanContactEmail = normalizeEmail(rawContactSource || '');
    if (!cleanContactEmail || !isValidEmailFormat(cleanContactEmail)) {
      throw new Error(
        'Email Kontak wajib diisi dengan format alamat email yang valid.'
      );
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

  private updateAccessRequest(
    requestId: string,
    patch: {
      displayName?: string;
      username?: string;
      department?: string;
      whatsappNumber?: string;
      contactEmail?: string;
    }
  ): PublicAccessRequestRecord {
    const idx = this.usersDb.accessRequests.findIndex((r) => r.id === requestId);
    if (idx === -1) {
      throw new Error('Permintaan akses tidak ditemukan.');
    }
    const reqItem = this.usersDb.accessRequests[idx];
    if (reqItem.status !== 'pending') {
      throw new Error('Hanya permintaan berstatus pending yang dapat diedit.');
    }

    const displayName = (
      patch.displayName !== undefined ? patch.displayName : reqItem.displayName
    )
      .trim()
      .slice(0, 100);
    if (!displayName) {
      throw new Error('Nama lengkap wajib diisi.');
    }

    const department = sanitizeDepartment(
      patch.department !== undefined ? patch.department : reqItem.department
    );
    if (!department) {
      throw new Error('Departemen wajib dipilih atau diisi.');
    }

    const whatsappNumber = normalizeWhatsAppNumber(
      patch.whatsappNumber !== undefined
        ? patch.whatsappNumber
        : reqItem.whatsappNumber
    );
    if (!isValidWhatsAppNumber(whatsappNumber)) {
      throw new Error(
        'Nomor WhatsApp wajib diisi dan valid (8–16 digit, contoh: 081234567890).'
      );
    }

    const username = normalizeUsername(
      patch.username !== undefined ? patch.username : reqItem.username || ''
    );
    if (!isValidUsernameFormat(username)) {
      throw new Error(
        'Username minimal 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau hubung).'
      );
    }

    const contactEmail = normalizeEmail(
      patch.contactEmail !== undefined
        ? patch.contactEmail
        : reqItem.contactEmail || reqItem.email || ''
    );
    if (!contactEmail || !isValidEmailFormat(contactEmail)) {
      throw new Error(
        'Email Kontak wajib diisi dengan format alamat email yang valid.'
      );
    }

    const existsStaff = this.usersDb.users.some(
      (u) => normalizeUsername(u.username || '') === username
    );
    if (existsStaff) {
      throw new Error(`Username "${username}" sudah digunakan oleh akun lain.`);
    }
    const dupPending = this.usersDb.accessRequests.some(
      (r) =>
        r.id !== requestId &&
        r.status === 'pending' &&
        normalizeUsername(r.username || '') === username
    );
    if (dupPending) {
      throw new Error(
        `Username "${username}" sudah dipakai permintaan pending lainnya.`
      );
    }

    const updated: AccessRequestRecord = {
      ...reqItem,
      displayName,
      username,
      department,
      whatsappNumber,
      contactEmail,
    };
    this.usersDb.accessRequests[idx] = updated;
    this.saveUsersDb();
    return toPublicAccessRequest(updated);
  }

  private getApprovalEmailConfig(): ApprovalEmailStoredConfig {
    return resolveDefaultApprovalEmailConfig(this.usersDb.approvalEmailConfig);
  }

  private getApprovalEmailPublicConfig(): ApprovalEmailPublicConfig {
    return toPublicApprovalEmailConfig(this.getApprovalEmailConfig());
  }

  private saveApprovalEmailConfig(
    patch: Partial<ApprovalEmailStoredConfig> & { clearSecret?: boolean }
  ): ApprovalEmailPublicConfig {
    const prev = resolveDefaultApprovalEmailConfig(this.usersDb.approvalEmailConfig);
    const nextSecret = patch.clearSecret
      ? ''
      : typeof patch.secretToken === 'string' && patch.secretToken.trim()
        ? patch.secretToken.trim()
        : prev.secretToken || '';
    const next = sanitizeApprovalEmailConfig({
      enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : prev.enabled,
      scriptUrl:
        patch.scriptUrl !== undefined ? patch.scriptUrl : prev.scriptUrl,
      secretToken: nextSecret,
      appBaseUrl:
        patch.appBaseUrl !== undefined ? patch.appBaseUrl : prev.appBaseUrl,
      extraLeaderEmails:
        patch.extraLeaderEmails !== undefined
          ? patch.extraLeaderEmails
          : prev.extraLeaderEmails,
    });
    this.usersDb.approvalEmailConfig = next;
    this.saveUsersDb();
    return toPublicApprovalEmailConfig(next);
  }

  private isApprovalNonceUsed(jti: string): boolean {
    return Boolean(this.usersDb.approvalEmailUsedNonces?.includes(jti));
  }

  private markApprovalNonceUsed(jti: string): void {
    const list = Array.isArray(this.usersDb.approvalEmailUsedNonces)
      ? [...this.usersDb.approvalEmailUsedNonces]
      : [];
    if (!list.includes(jti)) {
      list.unshift(jti);
    }
    this.usersDb.approvalEmailUsedNonces = list.slice(0, 500);
    this.saveUsersDb();
  }

  private getApprovalGroupResult(
    groupId: string
  ): { by: string; decision: 'approve' | 'reject'; at: string } | null {
    if (!groupId) return null;
    return this.usersDb.approvalGroupResults?.[groupId] ?? null;
  }

  private markApprovalGroupResult(
    groupId: string,
    info: { by: string; decision: 'approve' | 'reject'; at: string }
  ): void {
    if (!groupId) return;
    const map: Record<
      string,
      { by: string; decision: 'approve' | 'reject'; at: string }
    > = {
      ...(this.usersDb.approvalGroupResults ?? {}),
      [groupId]: info,
    };
    const entries = Object.entries(map)
      .sort((a, b) => String(b[1]?.at || '').localeCompare(String(a[1]?.at || '')))
      .slice(0, 300);
    this.usersDb.approvalGroupResults = Object.fromEntries(entries);
    this.saveUsersDb();
  }

  private findApprovalLeaderEmails(
    matcher: (user: PublicUserAccessRecord) => boolean
  ): Array<{ email: string; name: string }> {
    const results: Array<{ email: string; name: string }> = [];
    const seen = new Set<string>();
    for (const raw of this.usersDb.users) {
      if (!raw.isActive) continue;
      const pub = toPublicUserRecord(raw);
      if (!matcher(pub)) continue;
      const candidate = normalizeEmail(raw.contactEmail || '');
      const fallback = normalizeEmail(raw.email || '');
      const validEmail =
        candidate && isValidEmailFormat(candidate)
          ? candidate
          : fallback &&
              isValidEmailFormat(fallback) &&
              !fallback.endsWith('.local')
            ? fallback
            : '';
      if (validEmail && !seen.has(validEmail)) {
        seen.add(validEmail);
        results.push({
          email: validEmail,
          name: raw.displayName || raw.username || 'Leader',
        });
      }
    }
    return results;
  }

  private findApprovalLeaderPhones(
    matcher: (user: PublicUserAccessRecord) => boolean
  ): Array<{ phone: string; name: string; email: string }> {
    const results: Array<{ phone: string; name: string; email: string }> = [];
    const seen = new Set<string>();
    for (const raw of this.usersDb.users) {
      if (!raw.isActive) continue;
      const pub = toPublicUserRecord(raw);
      if (!matcher(pub)) continue;
      const digits = String(raw.whatsappNumber || '').replace(/\D/g, '');
      const normalized = digits.startsWith('0')
        ? `62${digits.slice(1)}`
        : digits;
      if (normalized.length < 8 || normalized.length > 16) continue;
      if (!seen.has(normalized)) {
        seen.add(normalized);
        results.push({
          phone: normalized,
          name: raw.displayName || raw.username || 'Leader',
          email: raw.contactEmail || raw.email || '',
        });
      }
    }
    return results;
  }

  private matchesWaRuleRecipient(
    category: WaNotificationCategory,
    fallbackMatcher: (user: PublicUserAccessRecord) => boolean
  ): (user: PublicUserAccessRecord) => boolean {
    const selected =
      this.foStore.getWaNotificationRules().recipients[category] || [];
    if (selected.length === 0) return fallbackMatcher;
    const selectedSet = new Set(selected.map((k) => k.trim().toLowerCase()));
    return (u) => {
      if (!u.isActive) return false;
      const emailKey = String(u.email || '').trim().toLowerCase();
      const userKey = String(u.username || '').trim().toLowerCase();
      const contactKey = String(u.contactEmail || '').trim().toLowerCase();
      return Boolean(
        (emailKey && selectedSet.has(emailKey)) ||
        (userKey && selectedSet.has(userKey)) ||
        (contactKey && selectedSet.has(contactKey))
      );
    };
  }

  private async sendApprovalEmailForTarget(params: {
    type: ApprovalEmailTargetType;
    targetId: string;
    meta?: string;
    badge: string;
    title: string;
    summary: string;
    subject: string;
    rows: Array<{ label: string; value: string }>;
    note?: string;
    captureBlock?: string;
    matcher: (user: PublicUserAccessRecord) => boolean;
  }): Promise<void> {
    try {
      const cfg = this.getApprovalEmailConfig();
      const signingSecret = cfg.secretToken || this.getSessionSecret();
      const baseUrl = (cfg.appBaseUrl || 'https://astonim.my.id').replace(/\/+$/, '');
      const waGateway = this.foStore.getWaGatewayConfig();
      const envFallback = {
        fonnteToken: this.env.FONNTE_TOKEN,
        webhookUrl: this.env.WA_GATEWAY_URL,
        webhookToken: this.env.WA_GATEWAY_TOKEN,
      };
      // Shared groupId across ALL matching leaders so first approver wins
      const sharedGroupId = randomHex(8);

      // 1) PRIMARY: WhatsApp Approval (Approve + Unapprove/Tolak)
      const waLeaders = this.findApprovalLeaderPhones(params.matcher);
      if (waLeaders.length > 0) {
        await Promise.allSettled(
          waLeaders.map((leader) => {
            const approveToken = signApprovalToken(
              {
                groupId: sharedGroupId,
                decision: 'approve',
                channel: 'wa',
                type: params.type,
                targetId: params.targetId,
                ...(params.meta ? { meta: params.meta } : {}),
                approverName: leader.name,
                approverEmail: leader.email || `wa:${leader.phone}`,
                summary: params.summary,
              },
              signingSecret
            );
            const rejectToken = signApprovalToken(
              {
                groupId: sharedGroupId,
                decision: 'reject',
                channel: 'wa',
                type: params.type,
                targetId: params.targetId,
                ...(params.meta ? { meta: params.meta } : {}),
                approverName: leader.name,
                approverEmail: leader.email || `wa:${leader.phone}`,
                summary: params.summary,
              },
              signingSecret
            );
            const approveUrl = `${baseUrl}/api/approval-link/confirm?token=${encodeURIComponent(approveToken)}`;
            const rejectUrl = `${baseUrl}/api/approval-link/confirm?token=${encodeURIComponent(rejectToken)}`;
            const message = buildApprovalWaMessage({
              badge: params.badge,
              title: params.title,
              rows: params.rows,
              approveUrl,
              rejectUrl,
              openAppUrl: baseUrl,
              note: params.note,
              captureBlock: params.captureBlock,
            });
            return sendDirectWhatsAppText({
              targetPhone: leader.phone,
              message,
              gateway: waGateway,
              envFallback,
              metadata: { approvalType: params.type, targetId: params.targetId },
            });
          })
        );
      }

      // 2) OPTIONAL BACKUP: Email Approval
      if (!cfg.enabled || !cfg.scriptUrl || !isValidAppsScriptUrl(cfg.scriptUrl)) {
        return;
      }
      const matched = this.findApprovalLeaderEmails(params.matcher);
      const recipients: Array<{ email: string; name: string }> = [...matched];
      const seen = new Set(recipients.map((r) => r.email));
      for (const extraEmail of parseEmailList(cfg.extraLeaderEmails)) {
        if (!seen.has(extraEmail)) {
          seen.add(extraEmail);
          recipients.push({ email: extraEmail, name: 'Leader (Email)' });
        }
      }
      if (recipients.length === 0) return;
      await Promise.allSettled(
        recipients.map((recipient) => {
          const token = signApprovalToken(
            {
              groupId: sharedGroupId,
              decision: 'approve',
              channel: 'email',
              type: params.type,
              targetId: params.targetId,
              ...(params.meta ? { meta: params.meta } : {}),
              approverName: recipient.name,
              approverEmail: recipient.email,
              summary: params.summary,
            },
            signingSecret
          );
          const approveUrl = `${baseUrl}/api/approval-link/confirm?token=${encodeURIComponent(token)}`;
          const { htmlBody, textBody } = buildApprovalEmailHtml({
            badge: params.badge,
            title: params.title,
            rows: params.rows,
            approveUrl,
            openAppUrl: baseUrl,
            note: params.note,
            captureBlock: params.captureBlock,
          });
          return sendViaApprovalAppsScript({
            config: cfg,
            to: [recipient.email],
            subject: params.subject,
            htmlBody,
            textBody,
          });
        })
      );
    } catch {
      // Non-blocking
    }
  }

  private async notifyAccessRequestApprovedWa(
    user: { displayName: string; username?: string; department?: string; whatsappNumber?: string },
    requestPhone: string | undefined,
    approvedBy: string,
    fallbackOrigin?: string
  ): Promise<void> {
    try {
      const targetPhone = (user.whatsappNumber || requestPhone || '').trim();
      if (!targetPhone) return;
      const cfg = this.getApprovalEmailConfig();
      const loginUrl = (
        cfg.appBaseUrl ||
        fallbackOrigin ||
        'https://astonim.my.id'
      ).replace(/\/+$/, '');
      const lines = [
        '*✅ Request Access Dashboard Disetujui*',
        `Halo ${user.displayName || 'Rekan Aston Inn'},`,
        '',
        `Permintaan akses Anda ke *Aston Inn Mataram Dashboard* telah disetujui oleh *${approvedBy}*.`,
        ...(user.username ? [`Username: *${user.username}*`] : []),
        ...(user.department ? [`Departemen: ${user.department}`] : []),
        '',
        'Silakan login ke dashboard menggunakan akun yang sudah Anda daftarkan:',
        loginUrl,
      ];
      await sendDirectWhatsAppText({
        targetPhone,
        message: lines.join('\n'),
        gateway: this.foStore.getWaGatewayConfig(),
        envFallback: {
          fonnteToken: this.env.FONNTE_TOKEN,
          webhookUrl: this.env.WA_GATEWAY_URL,
          webhookToken: this.env.WA_GATEWAY_TOKEN,
        },
        metadata: { event: 'access_request_approved', username: user.username },
      });
    } catch {
      // Non-blocking
    }
  }

  private async runHkPaAutoApprovalSweep(): Promise<void> {
    try {
      const now = new Date();
      const todayWita = getHkWitaDateAndTime(now).hkDate;
      const yesterdayWita = getHkWitaDateAndTime(
        new Date(now.getTime() - 24 * 60 * 60 * 1000)
      ).hkDate;
      const dates = [yesterdayWita, todayWita];
      const shifts: Array<'pagi' | 'sore' | 'malam'> = ['pagi', 'sore', 'malam'];
      for (const reportDate of dates) {
        for (const shift of shifts) {
          const sentKey = `${reportDate}__${shift}`;
          if (this.hkStore.hasAutoApprovalBeenSent(sentKey)) continue;
          const cutoff = this.hkStore.getShiftCutoffInfo(reportDate, shift, now);
          if (!cutoff.isPastCutoff) continue;
          const summary = this.hkStore.computeShiftSummary(reportDate, shift);
          if (summary.approval) continue;

          if (summary.submittedCount < 1) {
            const matcher = this.matchesWaRuleRecipient(
              'hk_pa',
              (u) => u.isOwner || u.permissions.includes('hk-leader')
            );
            const waLeaders = this.findApprovalLeaderPhones(matcher);
            if (waLeaders.length === 0) {
              this.hkStore.markAutoApprovalSent(sentKey);
              continue;
            }
            const cfg = this.getApprovalEmailConfig();
            const waGateway = this.foStore.getWaGatewayConfig();
            const baseUrl = (cfg.appBaseUrl || 'https://astonim.my.id').replace(
              /\/+$/,
              ''
            );
            const envFallback = {
              fonnteToken: this.env.FONNTE_TOKEN,
              webhookUrl: this.env.WA_GATEWAY_URL,
              webhookToken: this.env.WA_GATEWAY_TOKEN,
            };
            const message = [
              '*⚠️ Info: Workflow HK PA Tidak Berjalan*',
              `Tanggal Laporan: ${reportDate}`,
              `Shift: ${summary.shiftLabel} (${cutoff.windowLabel})`,
              `Progress: 0 / ${summary.totalAreas} area (0%)`,
              `Batas Edit: ${cutoff.cutoffTimeWita} (Otomatis Terkunci)`,
              '',
              'Tidak ada checklist HK Public Area yang dikerjakan pada shift ini, sehingga *tidak ada permintaan approval* yang dikirim.',
              'Mohon tindak lanjut tim Housekeeping.',
              '',
              `Buka Dashboard: ${baseUrl}`,
            ].join('\n');
            const results = await Promise.allSettled(
              waLeaders.map((leader) =>
                sendDirectWhatsAppText({
                  targetPhone: leader.phone,
                  message,
                  gateway: waGateway,
                  envFallback,
                })
              )
            );
            const anySent = results.some(
              (r) => r.status === 'fulfilled' && r.value.ok
            );
            if (anySent) {
              this.hkStore.markAutoApprovalSent(sentKey);
            }
            continue;
          }

          this.hkStore.markAutoApprovalSent(sentKey);
          const captureBlock = this.hkStore.buildShiftCaptureBlock(reportDate, shift);
          await this.sendApprovalEmailForTarget({
            type: 'hk_pa',
            targetId: sentKey,
            meta: sentKey,
            badge: 'HK Public Area Approval',
            title: `Siap Approve HK PA · ${summary.shiftLabel}`,
            summary: `HK PA ${summary.shiftLabel} tanggal ${reportDate} (${summary.submittedCount}/${summary.totalAreas} area)`,
            subject: `[Aston Inn] Approval HK PA ${summary.shiftLabel} · ${reportDate}`,
            rows: [
              { label: 'Tanggal Laporan', value: reportDate },
              { label: 'Shift', value: `${summary.shiftLabel} (${cutoff.windowLabel})` },
              { label: 'Area Terisi', value: `${summary.submittedCount} / ${summary.totalAreas} area` },
              { label: 'Jam Berakhir + 1 Jam', value: `${cutoff.cutoffTimeWita} (Terkunci)` },
            ],
            captureBlock,
            note: `Section berakhir pukul ${cutoff.endTimeWita} dan otomatis terkunci 1 jam kemudian (${cutoff.cutoffTimeWita}). Hanya pemilik akses HK Approver yang dapat mengubah/approve.`,
            matcher: this.matchesWaRuleRecipient(
              'hk_pa',
              (u) => u.isOwner || u.permissions.includes('hk-leader')
            ),
          });
        }
      }
    } catch {
      // Non-blocking
    }
  }

  private kitchenWaLastFailAt = 0;

  private async runKitchenExpiryWaReminderSweep(): Promise<void> {
    if (Date.now() - this.kitchenWaLastFailAt < 15 * 60 * 1000) return;
    try {
      const now = new Date();
      if (getKitchenWitaHour(now) < 7) return;
      const waRules = this.foStore.getWaNotificationRules();
      const targetDays = waRules.kitchenExpiryDays;
      const snap = this.kitchenStore.getSnapshot();
      const expiring = snap.items.filter(
        (it) =>
          it.status === 'active' &&
          it.qty > 0 &&
          it.daysLeft !== null &&
          (it.daysLeft < 0 || targetDays.includes(it.daysLeft))
      );
      if (expiring.length === 0) return;

      const sentKeyFor = (it: (typeof expiring)[number]) =>
        `${snap.todayDate}__${it.id}__${it.expiryDate || 'na'}__d${it.daysLeft}`;
      const unsent = expiring.filter(
        (it) => !this.kitchenStore.hasWaReminderBeenSent(sentKeyFor(it))
      );
      if (unsent.length === 0) return;

      const waGateway = this.foStore.getWaGatewayConfig();
      const leaders = this.findApprovalLeaderPhones(
        this.matchesWaRuleRecipient('kitchen_expiry', isKitchenReminderLeader)
      );
      if (leaders.length === 0) return;

      const cfg = this.getApprovalEmailConfig();
      const signingSecret = cfg.secretToken || this.getSessionSecret();
      const baseUrl = (cfg.appBaseUrl || 'https://astonim.my.id').replace(
        /\/+$/,
        ''
      );
      const envFallback = {
        fonnteToken: this.env.FONNTE_TOKEN,
        webhookUrl: this.env.WA_GATEWAY_URL,
        webhookToken: this.env.WA_GATEWAY_TOKEN,
      };
      const results = await Promise.allSettled(
        leaders.map((leader) => {
          const markUsedLinks: Record<string, string> = {};
          for (const it of unsent) {
            const token = signApprovalToken(
              {
                type: 'kitchen_used',
                targetId: it.id,
                meta: it.expiryDate || undefined,
                approverName: leader.name,
                approverEmail: leader.email || `wa:${leader.phone}`,
                summary: `${it.itemName}${it.expiryDate ? ` (Exp: ${it.expiryDate})` : ''}`,
              },
              signingSecret
            );
            markUsedLinks[it.id] =
              `${baseUrl}/api/kitchen/mark-used?token=${encodeURIComponent(token)}`;
          }
          const message = buildKitchenExpiryWaMessage(
            unsent,
            snap.todayDate,
            baseUrl,
            { markUsedLinks, daysBeforeList: targetDays }
          );
          return sendDirectWhatsAppText({
            targetPhone: leader.phone,
            message,
            gateway: waGateway,
            envFallback,
          });
        })
      );
      const anySent = results.some(
        (r) => r.status === 'fulfilled' && r.value.ok
      );
      if (anySent) {
        this.kitchenStore.markWaRemindersSent(unsent.map(sentKeyFor));
        this.kitchenWaLastFailAt = 0;
      } else {
        this.kitchenWaLastFailAt = Date.now();
      }
    } catch {
      this.kitchenWaLastFailAt = Date.now();
    }
  }

  private hrDeptMatches(userDept?: string, permitDept?: string): boolean {
    return this.hrStore.leaderDeptMatches(userDept, permitDept);
  }

  private canUserApproveHrStage(
    user: { department?: string; isOwner?: boolean; isDepartmentAdmin?: boolean; permissions: string[] },
    stage: HrPermitStage,
    permitDept: string
  ): boolean {
    if (user.isOwner) return true;
    if (stage === 'dept') {
      if (user.permissions.includes('hr-dept-head')) {
        return !user.department || this.hrDeptMatches(user.department, permitDept);
      }
      return Boolean(user.isDepartmentAdmin) && this.hrDeptMatches(user.department, permitDept);
    }
    if (stage === 'hr') return user.permissions.includes('hr-approver');
    return user.permissions.includes('hr-security');
  }

  private async sendHrPermitRequesterWa(
    permit: HrPermitRecord,
    outcome: 'approved' | 'rejected'
  ): Promise<void> {
    const phone = (permit.requesterWhatsapp || '').trim();
    if (!phone) return;
    try {
      const waGateway = this.foStore.getWaGatewayConfig();
      const envFallback = {
        fonnteToken: this.env.FONNTE_TOKEN,
        webhookUrl: this.env.WA_GATEWAY_URL,
        webhookToken: this.env.WA_GATEWAY_TOKEN,
      };
      const message =
        outcome === 'approved'
          ? [
              '*ASTON INN MATARAM — EOP PERMIT DISETUJUI*',
              `✅ Permit *${permit.permitNumber}* telah *DISETUJUI LENGKAP* oleh Dept Head, HR, dan Security.`,
              '',
              `• Nama: ${permit.employeeName}`,
              `• Posisi / Dept: ${permit.position} / ${permit.department}`,
              `• Tanggal: ${permit.date}`,
              `• Time Out: ${permit.timeOut} WITA`,
              `• Durasi: ${permit.durationAllowed}`,
              `• Alasan: ${permit.reason}`,
              '',
              `✓ Dept Head: ${permit.deptApproval.decidedByName || '-'}`,
              `✓ HR Dept: ${permit.hrApproval.decidedByName || '-'}`,
              `✓ Security: ${permit.securityApproval.decidedByName || '-'}`,
              '',
              'Silakan tunjukkan pesan ini di Pos Security saat keluar hotel.',
            ].join('\n')
          : [
              '*ASTON INN MATARAM — EOP PERMIT DITOLAK*',
              `❌ Mohon maaf, permit *${permit.permitNumber}* *DITOLAK*.`,
              '',
              `• Nama: ${permit.employeeName}`,
              `• Posisi / Dept: ${permit.position} / ${permit.department}`,
              `• Tanggal / Jam: ${permit.date} (${permit.timeOut} WITA)`,
              `• Ditolak pada tahap: ${permit.rejectedStage ? hrStageLabel(permit.rejectedStage) : '-'}`,
              `• Oleh: ${permit.rejectedByName || '-'}`,
              ...(permit.rejectNote ? [`• Catatan: ${permit.rejectNote}`] : []),
              '',
              'Silakan hubungi leader/HR terkait atau ajukan ulang bila diperlukan.',
            ].join('\n');
      await sendDirectWhatsAppText({
        targetPhone: phone,
        message,
        gateway: waGateway,
        envFallback,
        metadata: { approvalType: `hr_permit_${outcome}`, targetId: permit.id },
      });
    } catch {
      // Ignore WA send errors so approval response succeeds
    }
  }

  private async dispatchHrPermitStageWa(
    permit: HrPermitRecord,
    stage: HrPermitStage
  ): Promise<void> {
    const approvalType: ApprovalEmailTargetType =
      stage === 'dept'
        ? 'hr_permit_dept'
        : stage === 'hr'
          ? 'hr_permit_hr'
          : 'hr_permit_security';

    const primaryMatcher = (u: PublicUserAccessRecord) => {
      if (!u.isActive) return false;
      if (u.isOwner) return true;
      if (stage === 'dept') {
        if (u.permissions.includes('hr-dept-head')) {
          return !u.department || this.hrDeptMatches(u.department, permit.department);
        }
        return Boolean(u.isDepartmentAdmin) && this.hrDeptMatches(u.department, permit.department);
      }
      if (stage === 'hr') return u.permissions.includes('hr-approver');
      return u.permissions.includes('hr-security');
    };

    const configuredRuleMatcher =
      stage === 'hr'
        ? this.matchesWaRuleRecipient('hr_permit_hr', primaryMatcher)
        : stage === 'security'
          ? this.matchesWaRuleRecipient('hr_permit_security', primaryMatcher)
          : primaryMatcher;

    const hasMatchedPhone = this.findApprovalLeaderPhones(configuredRuleMatcher).length > 0;
    const matcher =
      stage === 'dept' && !hasMatchedPhone
        ? (u: PublicUserAccessRecord) =>
            Boolean(u.isActive && (u.isOwner || u.permissions.includes('hr-approver')))
        : configuredRuleMatcher;

    const stageNumber = stage === 'dept' ? '1/3' : stage === 'hr' ? '2/3' : '3/3';
    const stageTitle = hrStageLabel(stage);

    await this.sendApprovalEmailForTarget({
      type: approvalType,
      targetId: permit.id,
      badge: `HR Permit (EOP) · Tahap ${stageNumber}`,
      title: `Approval ${stageTitle} — ${permit.employeeName}`,
      summary: `${permit.permitNumber} · ${permit.employeeName} (${permit.department})`,
      subject: `[EOP ${permit.permitNumber}] Approval ${stageTitle} — ${permit.employeeName}`,
      rows: [
        { label: 'No. Permit', value: permit.permitNumber },
        { label: 'Nama', value: permit.employeeName },
        { label: 'Position / Dept', value: `${permit.position} / ${permit.department}` },
        { label: 'Tanggal & Time Out', value: `${permit.date} · ${permit.timeOut} WITA` },
        { label: 'Durasi', value: permit.durationAllowed },
        { label: 'Alasan', value: permit.reason },
      ],
      note:
        stage === 'dept'
          ? 'Tahap 1/3: Jika disetujui, otomatis diteruskan ke HR Department.'
          : stage === 'hr'
            ? 'Tahap 2/3: Department Head telah menyetujui. Jika disetujui, otomatis diteruskan ke Security.'
            : 'Tahap 3/3 (Final): Dept Head & HR telah menyetujui. Jika disetujui, pemohon otomatis menerima konfirmasi WA.',
      captureBlock: buildPermitCaptureBlock(permit),
      matcher,
    });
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

  private getSeenAppUpdateIds(actorKey: string): string[] {
    const list = this.usersDb.seenAppUpdateIds?.[actorKey];
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : [];
  }

  private markAppUpdatesSeen(actorKey: string, ids: string[]): string[] {
    if (
      !this.usersDb.seenAppUpdateIds ||
      typeof this.usersDb.seenAppUpdateIds !== 'object'
    ) {
      this.usersDb.seenAppUpdateIds = {};
    }
    const prev = Array.isArray(this.usersDb.seenAppUpdateIds[actorKey])
      ? [...this.usersDb.seenAppUpdateIds[actorKey]]
      : [];
    for (const raw of ids) {
      if (typeof raw !== 'string') continue;
      const clean = raw.trim().slice(0, 120);
      if (clean && !prev.includes(clean)) {
        prev.unshift(clean);
      }
    }
    const next = prev.slice(0, 200);
    this.usersDb.seenAppUpdateIds[actorKey] = next;
    this.saveUsersDb();
    return next;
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
      kitchenSnapshot: this.kitchenStore.getSnapshot(),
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
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const hasStaleReal = snap.devices.some((d) => {
      if (d.connectionMode !== 'real') return false;
      const lastHbMs = Date.parse(d.lastHeartbeat);
      if (!Number.isFinite(lastHbMs)) return false;
      if (d.network.connected && now - lastHbMs > 35_000) return true;
      if (!d.network.connected && now - lastHbMs > sevenDaysMs) {
        const expectedId = `alt-offline-7d-${d.id}-${d.lastHeartbeat}`;
        return !snap.alerts.some((a) => a.id === expectedId);
      }
      return false;
    });
    if (hasStaleReal) {
      this.fleetStore.tickTelemetry();
    }
  }

  private broadcastFleetSse(event: string, payload: unknown): void {
    if (this.fleetSseClients.size === 0) return;
    this.writeSseToSet(this.fleetSseClients, event, payload);
  }

  // ============================================================================
  // Main Durable Object HTTP / SSE Router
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
      if (user?.isRegistered && user?.isActive) {
        this.presenceTracker.touch({
          userKey: this.getActorKeyForUser(user),
          displayName: user.name || user.username || 'Staff',
          department: user.department,
          isOwner: user.isOwner,
          isDepartmentAdmin: user.isDepartmentAdmin,
          state: 'active',
        });
      }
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
      const { payload } = await this.extractSessionAuth(request);
      const user = payload ? this.resolveSessionUser(payload) : null;
      if (user) {
        this.presenceTracker.remove(this.getActorKeyForUser(user));
      }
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

    if (pathname === '/api/app-updates' && method === 'GET') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const actorKey = this.getActorKeyForUser(authUser);
      const seenIds = this.getSeenAppUpdateIds(actorKey);
      const seenSet = new Set(seenIds);
      const unreadUpdates = APP_UPDATES.filter((u) => !seenSet.has(u.id));
      return jsonResponse({
        ok: true,
        unreadUpdates,
        allUpdates: APP_UPDATES,
        seenIds,
      });
    }

    if (pathname === '/api/gold-prices' && method === 'GET') {
      try {
        const prices = await getDailyGoldPrices();
        return jsonResponse({ ok: true, ...prices });
      } catch {
        return jsonResponse({
          ok: false,
          date: '',
          antam: null,
          ubs: null,
          galeri24: null,
          source: 'galeri24.co.id',
        });
      }
    }

    if (pathname === '/api/exchange-rates' && method === 'GET') {
      try {
        const rates = await getDailyExchangeRates();
        return jsonResponse({ ok: true, ...rates });
      } catch {
        return jsonResponse({
          ok: false,
          date: '',
          usd: null,
          myr: null,
          cny: null,
          sar: null,
          eur: null,
          aud: null,
          sgd: null,
          gbp: null,
          jpy: null,
          krw: null,
          source: 'open.er-api.com',
        });
      }
    }

    if (pathname === '/api/weather' && method === 'GET') {
      try {
        const weather = await getMataramWeather();
        return jsonResponse({ ok: true, ...weather }, 200, {
          'Cache-Control': 'no-store',
        });
      } catch {
        return jsonResponse({ ok: false, error: 'Gagal memuat data cuaca.' }, 500);
      }
    }

    if (pathname === '/api/presence/heartbeat' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const body = (await request.json().catch(() => ({}))) as { state?: string };
      const state: OnlinePresenceStatus =
        String(body.state || 'active').toLowerCase() === 'idle' ? 'idle' : 'active';
      this.presenceTracker.touch({
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name || authUser.username || 'Staff',
        department: authUser.department,
        isOwner: authUser.isOwner,
        isDepartmentAdmin: authUser.isDepartmentAdmin,
        state,
      });
      return jsonResponse({ ok: true, status: state });
    }

    if (pathname === '/api/presence/online' && method === 'GET') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'users');
      if (errorResponse || !authUser) return errorResponse!;
      this.presenceTracker.touch({
        userKey: this.getActorKeyForUser(authUser),
        displayName: authUser.name || authUser.username || 'Staff',
        department: authUser.department,
        isOwner: authUser.isOwner,
        isDepartmentAdmin: authUser.isDepartmentAdmin,
        state: 'active',
      });
      return jsonResponse(this.presenceTracker.getSnapshot({ includeDetails: true }), 200, {
        'Cache-Control': 'no-store',
      });
    }

    if (pathname === '/api/app-updates/seen' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireRegisteredUser(request);
      if (errorResponse || !authUser) return errorResponse!;
      const body = (await request.json().catch(() => ({}))) as {
        ids?: unknown;
        markAll?: boolean;
      };
      const actorKey = this.getActorKeyForUser(authUser);
      const requestedIds: string[] = body.markAll
        ? APP_UPDATES.map((u) => u.id)
        : Array.isArray(body.ids)
          ? body.ids.filter((id): id is string => typeof id === 'string')
          : [];
      const seenIds = this.markAppUpdatesSeen(actorKey, requestedIds);
      const seenSet = new Set(seenIds);
      const unreadUpdates = APP_UPDATES.filter((u) => !seenSet.has(u.id));
      return jsonResponse({
        ok: true,
        unreadUpdates,
        allUpdates: APP_UPDATES,
        seenIds,
      });
    }

    if (pathname === '/api/gold-prices' && method === 'GET') {
      try {
        const prices = await getDailyGoldPrices();
        return jsonResponse({ ok: true, ...prices });
      } catch {
        return jsonResponse({
          ok: false,
          date: '',
          antam: null,
          ubs: null,
          galeri24: null,
          source: 'galeri24.co.id',
        });
      }
    }

    if (pathname === '/api/gold-prices' && method === 'GET') {
      try {
        const prices = await getDailyGoldPrices();
        return jsonResponse({ ok: true, ...prices });
      } catch {
        return jsonResponse({
          ok: false,
          date: '',
          antam: null,
          ubs: null,
          galeri24: null,
          source: 'galeri24.co.id',
        });
      }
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
        const reqTimeLabel = new Date(requestItem.createdAt).toLocaleString('id-ID');
        this.ctx.waitUntil(
          this.sendApprovalEmailForTarget({
            type: 'access_request',
            targetId: requestItem.id,
            badge: 'Request Access',
            title: `Permintaan Akses: ${requestItem.displayName}`,
            summary: `Request Access ${requestItem.displayName} (${requestItem.department} · ${identityLabel})`,
            subject: `[Aston Inn] Approval Request Access: ${requestItem.displayName} (${requestItem.department})`,
            rows: [
              { label: 'Nama Lengkap', value: requestItem.displayName },
              { label: 'Username', value: identityLabel },
              { label: 'Departemen', value: requestItem.department },
              { label: 'WhatsApp', value: `+${requestItem.whatsappNumber}` },
              { label: 'Email Kontak', value: requestItem.contactEmail || '-' },
              { label: 'Waktu Pengajuan', value: reqTimeLabel },
            ],
            captureBlock: [
              '*📋 Capture Request Access:*',
              `Pemohon: ${requestItem.displayName} (${identityLabel})`,
              `Departemen: ${requestItem.department}`,
              `Kontak WA: +${requestItem.whatsappNumber}`,
              `Email: ${requestItem.contactEmail || '-'}`,
              `Diajukan: ${reqTimeLabel}`,
            ].join('\n'),
            note: 'Setelah disetujui, akun akan aktif otomatis. Atur hak akses menu di IT → Users.',
            matcher: (u) => u.isOwner || u.permissions.includes('users'),
          })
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
      !pathname.endsWith('/approve') &&
      !pathname.endsWith('/reject') &&
      pathname !== '/api/access-requests/departments' &&
      method === 'PATCH'
    ) {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      const reqId = decodeURIComponent(
        pathname.slice('/api/access-requests/'.length)
      ).trim();
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      try {
        const updated = this.updateAccessRequest(reqId, {
          displayName:
            typeof body.displayName === 'string' ? body.displayName : undefined,
          username:
            typeof body.username === 'string' ? body.username : undefined,
          department:
            typeof body.department === 'string' ? body.department : undefined,
          whatsappNumber:
            typeof body.whatsappNumber === 'string'
              ? body.whatsappNumber
              : undefined,
          contactEmail:
            typeof body.contactEmail === 'string'
              ? body.contactEmail
              : undefined,
        });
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
                : 'Gagal memperbarui permintaan akses.',
          },
          400
        );
      }
    }

    if (pathname === '/api/it/approval-email/config' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      return jsonResponse({ config: this.getApprovalEmailPublicConfig() });
    }

    if (pathname === '/api/it/approval-email/config' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const enabled =
        typeof body.enabled === 'boolean' ? body.enabled : undefined;
      const scriptUrl =
        typeof body.scriptUrl === 'string' ? body.scriptUrl.trim() : undefined;
      if (scriptUrl && !isValidAppsScriptUrl(scriptUrl)) {
        return jsonResponse(
          {
            error:
              'URL Google Apps Script tidak valid. Harus diawali https://script.google.com/...',
          },
          400
        );
      }
      if (enabled) {
        const effectiveUrl =
          scriptUrl !== undefined
            ? scriptUrl
            : this.getApprovalEmailConfig().scriptUrl;
        if (!effectiveUrl || !isValidAppsScriptUrl(effectiveUrl)) {
          return jsonResponse(
            {
              error:
                'Masukkan URL Web App Google Apps Script yang valid sebelum mengaktifkan Email Approval.',
            },
            400
          );
        }
      }
      const saved = this.saveApprovalEmailConfig({
        enabled,
        scriptUrl,
        secretToken:
          typeof body.secretToken === 'string'
            ? body.secretToken.trim()
            : undefined,
        clearSecret: Boolean(body.clearSecret),
        appBaseUrl:
          typeof body.appBaseUrl === 'string'
            ? body.appBaseUrl.trim()
            : undefined,
        extraLeaderEmails:
          typeof body.extraLeaderEmails === 'string'
            ? body.extraLeaderEmails.trim()
            : undefined,
      });
      return jsonResponse({ ok: true, config: saved });
    }

    if (pathname === '/api/it/approval-email/test' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const recipients = parseEmailList(
        typeof body.to === 'string' ? body.to : ''
      );
      if (recipients.length === 0) {
        return jsonResponse(
          { error: 'Masukkan alamat email tujuan tes yang valid.' },
          400
        );
      }
      const cfg = this.getApprovalEmailConfig();
      const baseUrl = (cfg.appBaseUrl || 'https://astonim.my.id').replace(/\/+$/, '');
      const { htmlBody, textBody } = buildApprovalEmailHtml({
        badge: 'Tes Email Approval',
        title: 'Koneksi Google Apps Script Berhasil',
        rows: [
          { label: 'Status', value: 'Terhubung' },
          { label: 'Aplikasi', value: baseUrl },
          { label: 'Tujuan Tes', value: recipients.join(', ') },
          { label: 'Waktu Tes', value: new Date().toLocaleString('id-ID') },
        ],
        approveUrl: baseUrl,
        openAppUrl: baseUrl,
        note: 'Ini adalah email uji coba. Tidak ada persetujuan nyata yang diubah.',
      });
      const result = await sendViaApprovalAppsScript({
        config: { ...cfg, enabled: true },
        to: recipients,
        subject: '[Aston Inn] Tes Koneksi Email Approval',
        htmlBody,
        textBody,
      });
      if (!result.ok) {
        return jsonResponse(
          { error: result.error || 'Gagal mengirim email tes.' },
          400
        );
      }
      return jsonResponse({
        ok: true,
        sentCount: result.sentCount ?? recipients.length,
        message: `Email tes berhasil dikirim ke ${recipients.join(', ')}.`,
      });
    }

    if (
      (pathname === '/api/approval-email/confirm' ||
        pathname === '/api/approval-link/confirm') &&
      method === 'GET'
    ) {
      const token = (url.searchParams.get('token') || '').trim();
      const cfg = this.getApprovalEmailConfig();
      const baseUrl = cfg.appBaseUrl || 'https://astonim.my.id';
      const signingSecret = cfg.secretToken || this.getSessionSecret();
      const verified = verifyApprovalToken(token, signingSecret);
      if (!verified.ok) {
        return new Response(
          renderApprovalResultPage({
            ok: false,
            title: 'Tautan Tidak Valid',
            message: verified.error,
            appUrl: baseUrl,
          }),
          { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      const alreadyUsed =
        this.isApprovalNonceUsed(verified.payload.jti) ||
        (verified.payload.groupId
          ? this.isApprovalNonceUsed(`grp:${verified.payload.groupId}`)
          : false);
      if (alreadyUsed) {
        const grpResult = verified.payload.groupId
          ? this.getApprovalGroupResult(verified.payload.groupId)
          : null;
        return new Response(
          renderApprovalResultPage({
            ok: true,
            title: 'Sudah Diproses',
            message: grpResult
              ? `Request ini sudah lebih dulu di-${grpResult.decision === 'reject' ? 'unapprove/tolak' : 'approve'} oleh ${grpResult.by}.`
              : 'Tautan approval ini (atau pasangannya) sudah pernah digunakan sebelumnya.',
            appUrl: baseUrl,
          }),
          { status: 409, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      const decision = verified.payload.decision === 'reject' ? 'reject' : 'approve';
      return new Response(
        renderApprovalResultPage({
          ok: true,
          title:
            decision === 'reject'
              ? 'Konfirmasi Unapprove / Tolak'
              : 'Konfirmasi Persetujuan',
          message:
            decision === 'reject'
              ? 'Klik tombol merah di bawah untuk menolak / membatalkan persetujuan (unapprove) item ini.'
              : 'Klik tombol di bawah untuk menyelesaikan persetujuan. Langkah ini mencegah pratinjau tautan otomatis menyetujui tanpa sengaja.',
          appUrl: baseUrl,
          actionToken: token,
          decision,
          summary: verified.payload.summary,
          approverName: verified.payload.approverName,
        }),
        { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    }

    if (
      (pathname === '/api/approval-email/execute' ||
        pathname === '/api/approval-link/execute') &&
      method === 'POST'
    ) {
      const contentType = request.headers.get('content-type') || '';
      let token = '';
      if (contentType.includes('application/x-www-form-urlencoded')) {
        const rawForm = await request.text();
        token = (new URLSearchParams(rawForm).get('token') || '').trim();
      } else {
        const body = (await request.json().catch(() => ({}))) as {
          token?: string;
        };
        token = typeof body.token === 'string' ? body.token.trim() : '';
      }
      const cfg = this.getApprovalEmailConfig();
      const baseUrl = cfg.appBaseUrl || 'https://astonim.my.id';
      const signingSecret = cfg.secretToken || this.getSessionSecret();
      const verified = verifyApprovalToken(token, signingSecret);
      if (!verified.ok) {
        return new Response(
          renderApprovalResultPage({
            ok: false,
            title: 'Tautan Tidak Valid',
            message: verified.error,
            appUrl: baseUrl,
          }),
          { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      const { payload } = verified;
      const alreadyUsed =
        this.isApprovalNonceUsed(payload.jti) ||
        (payload.groupId
          ? this.isApprovalNonceUsed(`grp:${payload.groupId}`)
          : false);
      if (alreadyUsed) {
        const grpResult = payload.groupId
          ? this.getApprovalGroupResult(payload.groupId)
          : null;
        return new Response(
          renderApprovalResultPage({
            ok: true,
            title: 'Sudah Diproses',
            message: grpResult
              ? `Request ini sudah lebih dulu di-${grpResult.decision === 'reject' ? 'unapprove/tolak' : 'approve'} oleh ${grpResult.by}.`
              : 'Tautan approval ini sudah pernah digunakan sebelumnya.',
            appUrl: baseUrl,
          }),
          { status: 409, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      const channelLabel = payload.channel === 'wa' ? 'WhatsApp' : 'Email';
      const isReject = payload.decision === 'reject';
      const approverLabel = `${payload.approverName || 'Leader'} (${channelLabel})`;
      const markPairUsed = () => {
        this.markApprovalNonceUsed(payload.jti);
        if (payload.groupId) {
          this.markApprovalNonceUsed(`grp:${payload.groupId}`);
          this.markApprovalGroupResult(payload.groupId, {
            by: approverLabel,
            decision: isReject ? 'reject' : 'approve',
            at: new Date().toISOString(),
          });
        }
      };
      try {
        if (payload.type === 'access_request') {
          if (isReject) {
            const updated = this.rejectAccessRequest(
              payload.targetId,
              approverLabel,
              `Ditolak melalui ${channelLabel} Approval`
            );
            markPairUsed();
            this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
            return new Response(
              renderApprovalResultPage({
                ok: true,
                title: 'Request Access Ditolak',
                message: `Permintaan akses atas nama ${updated.displayName} telah ditolak melalui ${channelLabel}.`,
                appUrl: baseUrl,
              }),
              { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
            );
          }
          const result = this.approveAccessRequest(
            payload.targetId,
            approverLabel
          );
          markPairUsed();
          this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
          this.ctx.waitUntil(
            this.notifyAccessRequestApprovedWa(
              result.user,
              result.request.whatsappNumber,
              approverLabel,
              baseUrl
            )
          );
          return new Response(
            renderApprovalResultPage({
              ok: true,
              title: 'Request Access Disetujui',
              message: `Akun ${result.user.displayName} berhasil diaktifkan. Atur hak akses menu di IT → Users.`,
              appUrl: baseUrl,
            }),
            { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
        const actor: HkActorInfo = {
          userKey: `${channelLabel.toLowerCase()}:${(payload.approverEmail || 'leader').toLowerCase()}`,
          displayName: approverLabel,
          department: 'Housekeeping',
        };
        const emailHkPhotoLoader = async (photoId: string): Promise<string | null> => {
          const stored = await this.ctx.storage.get<string>(`hkPhoto:${photoId}`);
          return typeof stored === 'string' && stored ? stored : null;
        };
        if (payload.type === 'hk_pa') {
          const [reportDate = '', shift = ''] = String(payload.meta || '').split('__');
          if (!reportDate || !shift) {
            throw new Error('Data shift HK PA pada tautan tidak lengkap.');
          }
          if (isReject) {
            const result = this.hkStore.reopenShift(
              reportDate,
              shift as Parameters<HkStore['reopenShift']>[1],
              actor,
              `Unapprove melalui ${channelLabel} Approval`
            );
            markPairUsed();
            this.ctx.waitUntil(
              this.hkStore.autoSyncToGoogleSheetsIfEnabled(emailHkPhotoLoader)
            );
            return new Response(
              renderApprovalResultPage({
                ok: true,
                title: 'HK PA Di-Unapprove / Dibuka Kembali',
                message: `Laporan HK PA ${result.shiftSummary.shiftLabel} tanggal ${result.shiftSummary.reportDate} telah dibuka kembali.`,
                appUrl: baseUrl,
              }),
              { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
            );
          }
          const result = this.hkStore.approveShift(
            reportDate,
            shift as Parameters<HkStore['approveShift']>[1],
            actor,
            `Disetujui melalui ${channelLabel} Approval`
          );
          markPairUsed();
          this.ctx.waitUntil(
            this.hkStore.autoSyncToGoogleSheetsIfEnabled(emailHkPhotoLoader)
          );
          return new Response(
            renderApprovalResultPage({
              ok: true,
              title: 'HK PA Berhasil Disetujui',
              message: `Laporan HK PA ${result.shiftSummary.shiftLabel} tanggal ${result.approval.reportDate} telah di-Approve.`,
              appUrl: baseUrl,
            }),
            { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
        if (payload.type === 'hk_room') {
          if (isReject) {
            const inspection = this.hkStore.reopenRoomInspection(
              payload.targetId,
              actor,
              `Unapprove melalui ${channelLabel} Approval`
            );
            markPairUsed();
            this.ctx.waitUntil(
              this.hkStore.autoSyncToGoogleSheetsIfEnabled(emailHkPhotoLoader)
            );
            return new Response(
              renderApprovalResultPage({
                ok: true,
                title: 'Room Inspection Di-Unapprove / Dibuka Kembali',
                message: `Inspeksi kamar ${inspection.roomNumber} tanggal ${inspection.reportDate} telah dibuka kembali.`,
                appUrl: baseUrl,
              }),
              { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
            );
          }
          const inspection = this.hkStore.approveRoomInspection(
            payload.targetId,
            actor,
            `Disetujui melalui ${channelLabel} Approval`
          );
          markPairUsed();
          this.ctx.waitUntil(
            this.hkStore.autoSyncToGoogleSheetsIfEnabled(emailHkPhotoLoader)
          );
          return new Response(
            renderApprovalResultPage({
              ok: true,
              title: 'Room Inspection Disetujui',
              message: `Inspeksi kamar ${inspection.roomNumber} tanggal ${inspection.reportDate} telah di-Approve.`,
              appUrl: baseUrl,
            }),
            { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
        if (
          payload.type === 'hr_permit_dept' ||
          payload.type === 'hr_permit_hr' ||
          payload.type === 'hr_permit_security'
        ) {
          const stage: HrPermitStage =
            payload.type === 'hr_permit_dept'
              ? 'dept'
              : payload.type === 'hr_permit_hr'
                ? 'hr'
                : 'security';
          const hrActor: HrPermitActorInfo = {
            userKey: `${channelLabel.toLowerCase()}:${(payload.approverEmail || 'leader').toLowerCase()}`,
            displayName: approverLabel,
            department: hrStageLabel(stage),
          };
          const decisionResult = this.hrStore.decideStage(
            payload.targetId,
            stage,
            isReject ? 'reject' : 'approve',
            hrActor,
            isReject
              ? `Ditolak melalui ${channelLabel} Approval`
              : `Disetujui melalui ${channelLabel} Approval`
          );
          markPairUsed();
          this.ctx.waitUntil(this.hrStore.autoSyncToGoogleSheetsIfEnabled());
          if (decisionResult.nextStage) {
            this.ctx.waitUntil(
              this.dispatchHrPermitStageWa(decisionResult.permit, decisionResult.nextStage)
            );
          } else if (decisionResult.finalOutcome) {
            this.ctx.waitUntil(
              this.sendHrPermitRequesterWa(decisionResult.permit, decisionResult.finalOutcome)
            );
          }
          const stageName = hrStageLabel(stage);
          const nextLabel = decisionResult.nextStage
            ? ` Diteruskan ke tahap ${hrStageLabel(decisionResult.nextStage)} via WhatsApp.`
            : decisionResult.finalOutcome === 'approved'
              ? ' Seluruh tahap selesai — konfirmasi persetujuan telah dikirim ke WhatsApp pemohon.'
              : ' Notifikasi penolakan telah dikirim ke WhatsApp pemohon.';
          return new Response(
            renderApprovalResultPage({
              ok: true,
              title: isReject
                ? `Permit Ditolak (${stageName})`
                : `Permit Disetujui (${stageName})`,
              message: `EOP ${decisionResult.permit.permitNumber} atas nama ${decisionResult.permit.employeeName} berhasil di-${isReject ? 'tolak' : 'approve'} oleh ${stageName}.${nextLabel}`,
              appUrl: baseUrl,
            }),
            { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
        throw new Error('Jenis approval tidak dikenali.');
      } catch (err) {
        return new Response(
          renderApprovalResultPage({
            ok: false,
            title: isReject ? 'Unapprove / Tolak Gagal' : 'Approval Gagal',
            message:
              err instanceof Error
                ? err.message
                : 'Gagal memproses tindakan.',
            appUrl: baseUrl,
          }),
          { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
    }

    if (pathname === '/api/kitchen/mark-used' && method === 'GET') {
      const token = (url.searchParams.get('token') || '').trim();
      const cfg = this.getApprovalEmailConfig();
      const baseUrl = (cfg.appBaseUrl || 'https://astonim.my.id').replace(/\/+$/, '');
      const signingSecret = cfg.secretToken || this.getSessionSecret();
      const verified = verifyApprovalToken(token, signingSecret);
      if (!verified.ok || verified.payload.type !== 'kitchen_used') {
        return new Response(
          renderApprovalResultPage({
            ok: false,
            title: 'Tautan Tidak Valid',
            message: verified.ok ? 'Jenis tautan tidak sesuai.' : verified.error,
            appUrl: baseUrl,
          }),
          { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      if (this.isApprovalNonceUsed(verified.payload.jti)) {
        return new Response(
          renderApprovalResultPage({
            ok: true,
            title: 'Sudah Ditandai Digunakan',
            message: `Item "${verified.payload.summary}" sudah ditandai habis/digunakan sebelumnya.`,
            appUrl: baseUrl,
          }),
          { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      const existingItem = this.kitchenStore
        .getSnapshot()
        .items.find((it) => it.id === verified.payload.targetId);
      if (existingItem && (existingItem.status === 'used' || existingItem.qty <= 0)) {
        return new Response(
          renderApprovalResultPage({
            ok: true,
            title: 'Item Sudah Habis',
            message: `Item "${existingItem.itemName}" sudah berstatus digunakan/habis di Kitchen Store.`,
            appUrl: baseUrl,
          }),
          { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      return new Response(
        renderKitchenUsedConfirmPage({
          itemName: existingItem?.itemName || verified.payload.summary,
          expiryDate: existingItem?.expiryDate ?? verified.payload.meta ?? null,
          actionToken: token,
          appUrl: baseUrl,
        }),
        { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    }

    if (pathname === '/api/kitchen/mark-used/execute' && method === 'POST') {
      const formText = await request.text().catch(() => '');
      const params = new URLSearchParams(formText);
      const token = (params.get('token') || '').trim();
      const cfg = this.getApprovalEmailConfig();
      const baseUrl = (cfg.appBaseUrl || 'https://astonim.my.id').replace(/\/+$/, '');
      const signingSecret = cfg.secretToken || this.getSessionSecret();
      const verified = verifyApprovalToken(token, signingSecret);
      if (!verified.ok || verified.payload.type !== 'kitchen_used') {
        return new Response(
          renderApprovalResultPage({
            ok: false,
            title: 'Tautan Tidak Valid',
            message: verified.ok ? 'Jenis tautan tidak sesuai.' : verified.error,
            appUrl: baseUrl,
          }),
          { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      if (this.isApprovalNonceUsed(verified.payload.jti)) {
        return new Response(
          renderApprovalResultPage({
            ok: true,
            title: 'Sudah Diproses',
            message: `Item "${verified.payload.summary}" sudah ditandai habis/digunakan sebelumnya.`,
            appUrl: baseUrl,
          }),
          { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      try {
        const updated = this.kitchenStore.markItemUsedById(verified.payload.targetId, {
          userKey: 'wa:kitchen-used',
          displayName: verified.payload.approverName || 'Leader (WhatsApp)',
          department: 'Kitchen',
        });
        this.markApprovalNonceUsed(verified.payload.jti);
        return new Response(
          renderApprovalResultPage({
            ok: true,
            title: 'Berhasil Ditandai Sudah Digunakan',
            message: `Item "${updated.itemName}" telah ditandai sudah digunakan (stok = 0) dan tidak akan memicu pengingat expired lagi.`,
            appUrl: baseUrl,
          }),
          { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      } catch (err) {
        return new Response(
          renderApprovalResultPage({
            ok: false,
            title: 'Gagal Memperbarui Item',
            message:
              err instanceof Error
                ? err.message
                : 'Item tidak ditemukan atau sudah dihapus.',
            appUrl: baseUrl,
          }),
          { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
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
        const approverName = authUser?.name || authUser?.username || 'Admin';
        const result = this.approveAccessRequest(reqId, approverName);
        this.ctx.waitUntil(this.autoSyncDashboardSheetsIfEnabled());
        this.ctx.waitUntil(
          this.notifyAccessRequestApprovedWa(
            result.user,
            result.request.whatsappNumber,
            approverName,
            url.origin
          )
        );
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
        'fo-card',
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

    if (pathname === '/api/fo/wa/test' && method === 'POST') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'fo',
        'fo-settings',
      ]);
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const toPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
      const stored = this.foStore.getWaGatewayConfig();
      const overrideProvider =
        typeof body.provider === 'string' ? body.provider : undefined;
      const overrideUrl =
        typeof body.apiUrl === 'string' ? body.apiUrl.trim() : undefined;
      const overrideToken =
        typeof body.apiToken === 'string' ? body.apiToken.trim() : undefined;
      const overridePhoneId =
        typeof body.phoneNumberId === 'string'
          ? body.phoneNumberId.trim()
          : undefined;
      const effectiveGateway = {
        enabled: true,
        provider:
          overrideProvider === 'fonnte' ||
          overrideProvider === 'webhook' ||
          overrideProvider === 'meta_cloud'
            ? overrideProvider
            : stored.provider,
        apiUrl:
          overrideUrl !== undefined && overrideUrl
            ? overrideUrl
            : stored.apiUrl,
        apiToken:
          overrideToken !== undefined && overrideToken
            ? overrideToken
            : stored.apiToken,
        phoneNumberId:
          overridePhoneId !== undefined && overridePhoneId
            ? overridePhoneId
            : stored.phoneNumberId,
      };
      const result = await testWhatsAppGateway({
        targetPhone: toPhone,
        gateway: effectiveGateway,
        envFallback: {
          fonnteToken: this.env.FONNTE_TOKEN,
          webhookUrl: this.env.WA_GATEWAY_URL,
          webhookToken: this.env.WA_GATEWAY_TOKEN,
        },
      });
      if (!result.ok) {
        return jsonResponse(
          { error: result.error || 'Gagal mengirim pesan WhatsApp tes.' },
          400
        );
      }
      return jsonResponse({
        ok: true,
        provider: result.provider,
        targetPhone: result.targetPhone,
        message: `Pesan WhatsApp tes berhasil dikirim ke +${result.targetPhone} via ${result.provider}.`,
      });
    }

    if (pathname === '/api/it/wa-gateway/config' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(request, 'users');
      if (errorResponse) return errorResponse;
      return jsonResponse({
        ok: true,
        config: this.foStore.getPublicWaGatewayConfig(),
      });
    }

    if (pathname === '/api/it/wa-gateway/config' && method === 'POST') {
      const { user, errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const saved = this.foStore.updateWaGatewayConfig(
          {
            enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
            provider:
              body.provider === 'none' ||
              body.provider === 'fonnte' ||
              body.provider === 'webhook' ||
              body.provider === 'meta_cloud'
                ? body.provider
                : undefined,
            apiUrl: typeof body.apiUrl === 'string' ? body.apiUrl : undefined,
            apiToken:
              typeof body.apiToken === 'string' ? body.apiToken : undefined,
            phoneNumberId:
              typeof body.phoneNumberId === 'string'
                ? body.phoneNumberId
                : undefined,
            clearToken: Boolean(body.clearToken),
          },
          user ? this.toFoActor(user) : undefined
        );
        return jsonResponse({ ok: true, config: saved });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan konfigurasi Gateway WhatsApp.',
          },
          400
        );
      }
    }

    if (pathname === '/api/it/wa-gateway/notification-rules' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(request, 'users');
      if (errorResponse) return errorResponse;
      const rules = this.foStore.getWaNotificationRules();
      const users = this.usersDb.users
        .filter((u) => u.isActive)
        .map((u) => {
          const pub = toPublicUserRecord(u);
          const key = String(pub.email || pub.username || '').trim().toLowerCase();
          return {
            key,
            name: pub.displayName || pub.username || pub.email || 'User',
            department: pub.department || '-',
            whatsappNumber: pub.whatsappNumber || '',
            hasWhatsapp: Boolean(
              String(pub.whatsappNumber || '').replace(/\D/g, '').length >= 8
            ),
          };
        })
        .filter((u) => u.key)
        .sort((a, b) => a.name.localeCompare(b.name));
      return jsonResponse({ ok: true, rules, users });
    }

    if (pathname === '/api/it/wa-gateway/notification-rules' && method === 'POST') {
      const { user, errorResponse } = await this.requireMenuPermission(
        request,
        'users'
      );
      if (errorResponse) return errorResponse;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const saved = this.foStore.updateWaNotificationRules(
          {
            recipients:
              body.recipients && typeof body.recipients === 'object'
                ? (body.recipients as Partial<
                    Record<WaNotificationCategory, string[]>
                  >)
                : undefined,
            kitchenExpiryDays: Array.isArray(body.kitchenExpiryDays)
              ? body.kitchenExpiryDays.map((n: unknown) => Number(n))
              : undefined,
          },
          user ? this.toFoActor(user) : undefined
        );
        return jsonResponse({ ok: true, rules: saved });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan aturan notifikasi WhatsApp.',
          },
          400
        );
      }
    }

    if (pathname === '/api/it/wa-gateway/health' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(request, 'users');
      if (errorResponse) return errorResponse;
      const stored = this.foStore.getWaGatewayConfig();
      return jsonResponse({
        ok: true,
        reachable: false,
        localBot: stored.provider === 'webhook',
        localOnly: true,
        message:
          stored.provider === 'webhook'
            ? 'Status live Bot WA lokal hanya dapat dicek langsung dari server lokal (127.0.0.1:3010/health).'
            : 'Provider saat ini bukan Bot WA Lokal (wa-bot).',
      });
    }

    if (pathname === '/api/it/wa-gateway/reset-auth' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(request, 'users');
      if (errorResponse) return errorResponse;
      return jsonResponse(
        {
          error:
            'Reset sesi Bot WA lokal hanya dapat dijalankan dari server lokal (astonim-wa-bot).',
        },
        400
      );
    }

    if (pathname === '/api/it/wa-gateway/test' && method === 'POST') {
      const { errorResponse } = await this.requireMenuPermission(request, 'users');
      if (errorResponse) return errorResponse;
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const toPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
      const stored = this.foStore.getWaGatewayConfig();
      const overrideProvider =
        typeof body.provider === 'string' ? body.provider : undefined;
      const overrideUrl =
        typeof body.apiUrl === 'string' ? body.apiUrl.trim() : undefined;
      const overrideToken =
        typeof body.apiToken === 'string' ? body.apiToken.trim() : undefined;
      const overridePhoneId =
        typeof body.phoneNumberId === 'string'
          ? body.phoneNumberId.trim()
          : undefined;
      const effectiveGateway = {
        enabled: true,
        provider:
          overrideProvider === 'fonnte' ||
          overrideProvider === 'webhook' ||
          overrideProvider === 'meta_cloud'
            ? overrideProvider
            : stored.provider,
        apiUrl:
          overrideUrl !== undefined && overrideUrl
            ? overrideUrl
            : stored.apiUrl,
        apiToken:
          overrideToken !== undefined && overrideToken
            ? overrideToken
            : stored.apiToken,
        phoneNumberId:
          overridePhoneId !== undefined && overridePhoneId
            ? overridePhoneId
            : stored.phoneNumberId,
      };
      const effectiveUrl = (effectiveGateway.apiUrl || '').trim();
      if (
        effectiveGateway.provider === 'webhook' &&
        (effectiveUrl.includes('127.0.0.1') ||
          effectiveUrl.includes('localhost') ||
          effectiveUrl.includes('[::1]'))
      ) {
        return jsonResponse(
          {
            error: `Endpoint Bot WA lokal (${effectiveUrl}) tidak dapat dijangkau dari Cloudflare Worker. Gunakan dashboard server lokal (https://astonim.my.id) untuk Bot WA 127.0.0.1:3010, atau gunakan URL publik HTTPS (tunnel/Fonnte API) jika ingin kirim WA dari versi Cloudflare.`,
          },
          400
        );
      }
      const result = await testWhatsAppGateway({
        targetPhone: toPhone,
        gateway: effectiveGateway,
        envFallback: {
          fonnteToken: this.env.FONNTE_TOKEN,
          webhookUrl: this.env.WA_GATEWAY_URL,
          webhookToken: this.env.WA_GATEWAY_TOKEN,
        },
      });
      if (!result.ok) {
        return jsonResponse(
          { error: result.error || 'Gagal mengirim pesan WhatsApp tes.' },
          400
        );
      }
      return jsonResponse({
        ok: true,
        provider: result.provider,
        targetPhone: result.targetPhone,
        message: `Pesan WhatsApp tes berhasil dikirim ke +${result.targetPhone} via ${result.provider}.`,
      });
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

    if (pathname === '/api/fo/card-logs' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-card', 'fo-settings']);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const log = this.foStore.addCardInventoryLog(
          body as Parameters<FoStore['addCardInventoryLog']>[0],
          this.toFoActor(authUser)
        );
        this.ctx.waitUntil(this.foStore.autoSyncCardSheetsIfEnabled());
        return jsonResponse(
          { ok: true, log, state: this.foStore.getSnapshot() },
          201
        );
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal menyimpan data kartu kamar.' },
          400
        );
      }
    }

    if (pathname.startsWith('/api/fo/card-logs/') && method === 'DELETE') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-card', 'fo-settings']);
      if (errorResponse || !authUser) return errorResponse!;
      const id = decodeURIComponent(
        pathname.slice('/api/fo/card-logs/'.length)
      ).trim();
      const removed = this.foStore.deleteCardInventoryLog(
        id,
        this.toFoActor(authUser)
      );
      if (!removed) {
        return jsonResponse({ error: 'Data inventaris kartu tidak ditemukan.' }, 404);
      }
      this.ctx.waitUntil(this.foStore.autoSyncCardSheetsIfEnabled());
      return jsonResponse({ ok: true, state: this.foStore.getSnapshot() });
    }

    if (pathname === '/api/fo/card-config' && method === 'PUT') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-settings']);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const cardConfig = this.foStore.updateCardConfig(
          body as Parameters<FoStore['updateCardConfig']>[0],
          this.toFoActor(authUser)
        );
        this.ctx.waitUntil(this.foStore.autoSyncCardSheetsIfEnabled());
        return jsonResponse({ ok: true, cardConfig, state: this.foStore.getSnapshot() });
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan FO Card.' },
          400
        );
      }
    }

    if (pathname === '/api/fo/card-sheets/test' && method === 'POST') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'fo',
        'fo-settings',
      ]);
      if (errorResponse) return errorResponse;
      try {
        const result = await this.foStore.testCardSheetsConnection();
        return jsonResponse({ ok: true, ...result, state: this.foStore.getSnapshot() });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menguji koneksi Spreadsheet FO Card.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fo/card-sheets/sync' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-settings']);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const result = await this.foStore.syncCardSheetsNow(this.toFoActor(authUser));
        return jsonResponse({ ok: true, ...result, state: this.foStore.getSnapshot() });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyinkronkan Spreadsheet FO Card.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fo/card-sheets/pull' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo', 'fo-settings']);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const result = await this.foStore.pullCardSheetsFromGoogle(this.toFoActor(authUser));
        return jsonResponse({ ok: true, ...result, state: this.foStore.getSnapshot() });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memulihkan data Spreadsheet FO Card.',
          },
          400
        );
      }
    }

    if (pathname === '/api/database/sheets-overview' && method === 'GET') {
      const { errorResponse } = await this.requireMenuPermission(request, 'users');
      if (errorResponse) return errorResponse;
      try {
        const foSettings = this.foStore.getPublicSettings();
        const foCard = this.foStore.getPublicCardConfig();
        const hkSnap = this.hkStore.getSnapshot(undefined, true);
        const modSnap = this.modStore.getSnapshot(undefined, true);
        const financeSnap = this.financeStore.getSnapshot(true);
        const fleetSnap = this.fleetStore.getSnapshot();
        return jsonResponse({
          ok: true,
          configs: {
            dashboard: this.getDashboardSheetsPublicConfig(),
            fo: foSettings.sheetsSync,
            'fo-card': foCard.sheetsSync,
            wo: foSettings.woSheetsSync,
            hk: hkSnap.sheetsSync ?? null,
            meal: toPublicSheetsSync(this.mealStore.getSheetsSyncConfig()),
            mod: modSnap.sheetsSync ?? null,
            sales: this.salesStore.getPublicSheetsSyncConfig(),
            finance: financeSnap.sheetsSync ?? null,
            'finance-gstore': this.gstoreStore.getPublicSheetsSyncConfig(),
            'hr-permit': this.hrStore.getPublicSheetsSyncConfig(),
            tv: fleetSnap.sheetsSync ?? null,
          },
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memuat ringkasan konfigurasi Google Spreadsheet.',
          },
          500
        );
      }
    }

    if (pathname === '/api/fo/wo-sheets-config' && method === 'PUT') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo-settings', 'workorder', 'users']);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const sheetsSync = this.foStore.updateWoSheetsConfig(
          body as Parameters<FoStore['updateWoSheetsConfig']>[0],
          this.toFoActor(authUser)
        );
        return jsonResponse({ ok: true, sheetsSync, state: this.foStore.getSnapshot() });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan konfigurasi Spreadsheet Work Order.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fo/wo-sheets/test' && method === 'POST') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'fo-settings',
        'workorder',
        'users',
      ]);
      if (errorResponse) return errorResponse;
      try {
        const result = await this.foStore.testWoSheetsConnection();
        return jsonResponse({ ok: true, ...result, state: this.foStore.getSnapshot() });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menguji koneksi Spreadsheet Work Order.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fo/wo-sheets/sync' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo-settings', 'workorder', 'users']);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const result = await this.foStore.syncWoSheetsNow(this.toFoActor(authUser));
        return jsonResponse({ ok: true, ...result, state: this.foStore.getSnapshot() });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyinkronkan Work Order ke Spreadsheet.',
          },
          400
        );
      }
    }

    if (pathname === '/api/fo/wo-sheets/pull' && method === 'POST') {
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, ['fo-settings', 'workorder', 'users']);
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const result = await this.foStore.pullWoSheetsFromGoogle(this.toFoActor(authUser));
        return jsonResponse({ ok: true, ...result, state: this.foStore.getSnapshot() });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memulihkan Work Order dari Spreadsheet.',
          },
          400
        );
      }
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
        const salesCfg = this.salesStore.getSheetsSyncConfig();
        const driveRes =
          salesCfg.enabled && salesCfg.scriptUrl
            ? await this.salesStore.syncSingleCallToDedicatedSheets(
                record,
                photoBase64,
                photoMimeType
              )
            : await this.syncSalesCallToDashboardSheets(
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
        const salesCfg = this.salesStore.getSheetsSyncConfig();
        if (salesCfg.enabled && salesCfg.scriptUrl) {
          this.ctx.waitUntil(
            this.salesStore.deleteCallFromDedicatedSheets(removed.id, removed.driveFileId)
          );
        } else {
          this.ctx.waitUntil(this.deleteSalesCallFromDashboardSheets(removed));
        }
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

    if (pathname === '/api/sales/sheets-config' && method === 'GET') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'sales-admin',
        'users',
      ]);
      if (errorResponse) return errorResponse;
      return jsonResponse({
        ok: true,
        sheetsSync: this.salesStore.getPublicSheetsSyncConfig(),
      });
    }

    if (pathname === '/api/sales/sheets-config' && method === 'PUT') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'sales-admin',
        'users',
      ]);
      if (errorResponse) return errorResponse;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const sheetsSync = this.salesStore.updateSheetsConfig(
          body as Parameters<SalesStore['updateSheetsConfig']>[0]
        );
        return jsonResponse({ ok: true, sheetsSync });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan konfigurasi Spreadsheet Sales.',
          },
          400
        );
      }
    }

    if (pathname === '/api/sales/sheets/test' && method === 'POST') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'sales-admin',
        'users',
      ]);
      if (errorResponse) return errorResponse;
      try {
        const result = await this.salesStore.testSheetsConnection();
        return jsonResponse({ ok: true, ...result });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menguji koneksi Spreadsheet Sales.',
          },
          400
        );
      }
    }

    if (pathname === '/api/sales/sheets/sync' && method === 'POST') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'sales-admin',
        'users',
      ]);
      if (errorResponse) return errorResponse;
      try {
        const result = await this.salesStore.syncAllToSheetsNow(async (photoId) => {
          const val = await this.ctx.storage.get<string>(`salesPhoto:${photoId}`);
          return typeof val === 'string' ? val : null;
        });
        return jsonResponse({ ok: true, ...result });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyinkronkan Sales Call ke Spreadsheet.',
          },
          400
        );
      }
    }

    if (pathname === '/api/sales/sheets/pull' && method === 'POST') {
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'sales-admin',
        'users',
      ]);
      if (errorResponse) return errorResponse;
      try {
        const result = await this.salesStore.pullFromGoogleSheets();
        return jsonResponse({ ok: true, ...result });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal memulihkan Sales Call dari Spreadsheet.',
          },
          400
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
        this.ctx.waitUntil(this.foStore.autoSyncWoSheetsIfEnabled());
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
        photoDataUrl?: string;
      };
      try {
        const updated = this.foStore.updateWorkOrderStatus(
          id,
          String(body.status || '').trim() as WorkOrderStatus,
          typeof body.note === 'string' ? body.note : undefined,
          this.toFoActor(authUser),
          typeof body.photoDataUrl === 'string' ? body.photoDataUrl : undefined
        );
        if (!updated) {
          return jsonResponse({ error: 'Work Order tidak ditemukan.' }, 404);
        }
        this.ctx.waitUntil(this.foStore.autoSyncToGoogleSheetsIfEnabled());
        this.ctx.waitUntil(this.foStore.autoSyncWoSheetsIfEnabled());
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
        this.ctx.waitUntil(this.foStore.autoSyncWoSheetsIfEnabled());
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
        await this.requireAnyMenuPermission(request, ['meal-hr', 'users']);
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
        await this.requireAnyMenuPermission(request, ['meal-hr', 'users']);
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
        await this.requireAnyMenuPermission(request, ['meal-hr', 'users']);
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
        await this.requireAnyMenuPermission(request, ['meal-hr', 'users']);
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
        await this.requireAnyMenuPermission(request, ['mod-settings', 'users']);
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
      const { errorResponse } = await this.requireAnyMenuPermission(
        request,
        ['mod-settings', 'users']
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
        await this.requireAnyMenuPermission(request, ['mod-settings', 'users']);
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
        await this.requireAnyMenuPermission(request, ['mod-settings', 'users']);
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
      this.ctx.waitUntil(this.runHkPaAutoApprovalSweep());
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
        const canBypassCutoff =
          authUser.isOwner || authUser.permissions.includes('hk-leader');
        const result = this.hkStore.submitAreaChecklist(areaId, body, actor, {
          canBypassCutoff,
        });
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
                ? `HK PA Lengkap · ${result.shiftSummary.shiftLabel}`
                : `HK PA ${result.shiftSummary.shiftShortLabel}: ${result.submission.areaTitleSnapshot}`,
              body: isPendingApproval
                ? `Semua area (${result.shiftSummary.submittedCount}/${result.shiftSummary.totalAreas}) tanggal ${result.submission.reportDate} telah disubmit. WA Approval dikirim otomatis pukul ${result.shiftSummary.cutoffTimeWita}.`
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
        // Schedule DO alarm for shift end + 1 hour so WA approval fires even with zero traffic
        const cutoffMs = result.shiftSummary.cutoffIso
          ? Date.parse(result.shiftSummary.cutoffIso)
          : NaN;
        if (Number.isFinite(cutoffMs) && cutoffMs > Date.now()) {
          void this.ctx.storage.getAlarm().then((existing) => {
            if (!existing || cutoffMs < existing) {
              return this.ctx.storage.setAlarm(cutoffMs + 5000);
            }
          });
        }
        this.ctx.waitUntil(this.runHkPaAutoApprovalSweep());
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
      if (storedBase64) {
        const bytes = decodeBase64ToBytes(storedBase64);
        return new Response(bytes as unknown as BodyInit, {
          status: 200,
          headers: {
            'Content-Type': 'image/jpeg',
            'Cache-Control': 'private, max-age=86400',
          },
        });
      }
      const meta = this.hkStore.findPhotoMeta(photoId);
      const driveId = meta?.driveFileId
        ? meta.driveFileId
        : meta?.driveUrl
          ? (meta.driveUrl.match(/\/d\/([a-zA-Z0-9_-]{10,120})|[?&]id=([a-zA-Z0-9_-]{10,120})/)?.[1] ||
             meta.driveUrl.match(/\/d\/([a-zA-Z0-9_-]{10,120})|[?&]id=([a-zA-Z0-9_-]{10,120})/)?.[2] ||
             '')
          : '';
      if (driveId) {
        const proxyRes = await proxyGoogleDriveMedia(
          new Request(
            `https://local.invalid/api/signage/gdrive-media/${encodeURIComponent(driveId)}?type=image`,
            { method: 'GET' }
          ),
          driveId
        );
        if (proxyRes.ok) return proxyRes;
      }
      return jsonResponse(
        { error: 'Berkas foto bukti tidak ditemukan.' },
        404
      );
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
        this.ctx.waitUntil(
          this.sendApprovalEmailForTarget({
            type: 'hk_room',
            targetId: result.inspection.id,
            badge: 'HK Room Inspection Approval',
            title: `Room Inspection · Kamar ${result.inspection.roomNumber}`,
            summary: `Room Inspection Kamar ${result.inspection.roomNumber} (${result.inspection.reportDate} · Yes ${result.inspection.yesCount} · No ${result.inspection.noCount})`,
            subject: `[Aston Inn] Approval Room Inspection Kamar ${result.inspection.roomNumber} · ${result.inspection.reportDate}`,
            rows: [
              { label: 'Nomor Kamar', value: String(result.inspection.roomNumber) },
              { label: 'Tanggal', value: result.inspection.reportDate },
              { label: 'Diperiksa Oleh', value: `${result.inspection.checkedByName} (${result.inspection.submittedTimeWita})` },
              { label: 'Ringkasan', value: `Yes ${result.inspection.yesCount} · No ${result.inspection.noCount}` },
            ],
            captureBlock: buildHkRoomCaptureBlock(result.inspection),
            note: 'Silakan tinjau ringkasan di atas lalu pilih Approve atau Unapprove.',
            matcher: this.matchesWaRuleRecipient(
              'hk_room',
              (u) => u.isOwner || u.permissions.includes('hk-room-leader')
            ),
          })
        );
        // Auto-create Engineering Work Order for every item with status "no"
        const noItems = (result.inspection.orderedItems || []).filter(
          (it) => it.status === 'no'
        );
        let createdWorkOrdersCount = 0;
        if (noItems.length > 0) {
          const photoDataUrlById = new Map<string, string>();
          for (const ph of result.photosToSave) {
            const url = `data:${ph.mimeType};base64,${ph.base64}`;
            if (url.length <= 360_000) {
              photoDataUrlById.set(ph.photoId, url);
            }
          }
          const depts = this.foStore.getPublicSettings().departments || [];
          const engDept =
            depts.find((d) => /\b(eng|engineering|maintenance)\b/i.test(d)) ||
            'Engineering';
          const woActor = this.toFoActor(authUser);
          const engAdmins = this.findDepartmentAdmins(engDept)
            .filter((a) => Boolean(a.whatsappNumber))
            .map((a) => ({
              displayName: a.displayName,
              whatsappNumber: a.whatsappNumber!,
            }));
          const portalUrl = this.resolveRequestOrigin(request);
          const envFallback = {
            fonnteToken: this.env.FONNTE_TOKEN,
            webhookUrl: this.env.WA_GATEWAY_URL,
            webhookToken: this.env.WA_GATEWAY_TOKEN,
          };
          const waGateway = this.foStore.getWaGatewayConfig();

          for (const item of noItems) {
            try {
              const firstPhotoId = item.photos?.[0]?.photoId;
              const photoDataUrl = firstPhotoId
                ? photoDataUrlById.get(firstPhotoId)
                : undefined;
              const createdWo = this.foStore.createWorkOrder(
                {
                  roomNumber: result.inspection.roomNumber,
                  title: `[HK Room ${result.inspection.roomNumber}] ${item.questionLabelSnapshot}`.slice(0, 120),
                  detail: `${item.sectionTitleSnapshot} — ${item.questionLabelSnapshot}: ${item.remark || 'Perlu pengecekan Engineering'}`,
                  category: engDept,
                  department: engDept,
                  priority: 'High',
                  photoDataUrl,
                },
                woActor
              );
              createdWorkOrdersCount += 1;
              this.ctx.waitUntil(
                dispatchWorkOrderWhatsApp({
                  workOrder: createdWo,
                  admins: engAdmins,
                  gateway: waGateway,
                  envFallback,
                  portalUrl,
                })
                  .then((waDispatch) => {
                    this.foStore.attachWorkOrderWaDispatch(
                      createdWo.id,
                      waDispatch,
                      woActor
                    );
                  })
                  .catch(() => {})
              );
              this.ctx.waitUntil(
                this.dispatchPushToUsers(
                  (u) =>
                    u.permissions.includes('workorder') &&
                    (u.isOwner ||
                      doesDepartmentMatch(u.department, createdWo.department)),
                  {
                    id: `wo:${createdWo.id}:${createdWo.status}:${createdWo.updatedAt}`,
                    category: 'work_order',
                    severity: 'urgent',
                    title: `WO Otomatis HK Kamar ${createdWo.roomNumber}`,
                    body: `${item.questionLabelSnapshot} — ${item.remark || 'Status NO'}`,
                    tag: `workorder-${createdWo.id}`,
                    targetTab: 'workorder',
                    requireInteraction: true,
                  },
                  actor.userKey
                )
              );
            } catch (woErr) {
              console.error('[HK Room -> Auto WO] Gagal membuat WO:', woErr);
            }
          }
          if (createdWorkOrdersCount > 0) {
            this.ctx.waitUntil(this.foStore.autoSyncWoSheetsIfEnabled());
          }
        }

        return jsonResponse(
          {
            ok: true,
            inspection: result.inspection,
            createdWorkOrdersCount,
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

    if (pathname === '/api/hk/settings/shifts' && method === 'PUT') {
      const { user: authUser, errorResponse } =
        await this.requireMenuPermission(request, 'hk-settings');
      if (errorResponse || !authUser) return errorResponse!;
      try {
        const body = (await request.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        const shiftSchedule = this.hkStore.updateShiftSchedule(
          body,
          toHkActor(authUser)
        );
        return jsonResponse({
          ok: true,
          shiftSchedule,
          state: this.hkStore.getSnapshot(undefined, true),
        });
      } catch (err) {
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan jam shift HK PA.',
          },
          400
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
        await this.requireAnyMenuPermission(request, ['hk-settings', 'users']);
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
      const { errorResponse } = await this.requireAnyMenuPermission(
        request,
        ['hk-settings', 'users']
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
        await this.requireAnyMenuPermission(request, ['hk-settings', 'users']);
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
        await this.requireAnyMenuPermission(request, ['hk-settings', 'users']);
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
    if (pathname.startsWith('/api/finance/kitchen/')) {
      const KITCHEN_PERMS: MenuPermissionKey[] = [
        'finance-fb-in',
        'finance-fb-out',
        'finance-fb-adjust',
        'finance-fb-settings',
      ];
      const toKitchenActor = (user: ResolvedSessionUser): FbActorInfo => ({
        userKey: user.username?.trim()
          ? `staff:${user.username.trim().toLowerCase()}`
          : `staff:${(user.email || '').trim().toLowerCase()}`,
        displayName: user.name || user.username || user.email || 'Staff',
        department: user.department || 'Finance',
      });
      const { user: authUser, errorResponse } =
        await this.requireAnyMenuPermission(request, KITCHEN_PERMS);
      if (errorResponse || !authUser) return errorResponse!;

      if (pathname === '/api/finance/kitchen/state' && method === 'GET') {
        return jsonResponse({ ok: true, snapshot: this.kitchenStore.getSnapshot() });
      }
      if (pathname === '/api/finance/kitchen/scan-in' && method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as {
          photoDataUrl?: string;
          previewOnly?: boolean;
        };
        const photoDataUrl = typeof body.photoDataUrl === 'string' ? body.photoDataUrl.trim() : '';
        const previewOnly = body.previewOnly === true;
        if (!photoDataUrl) {
          return jsonResponse({ error: 'Foto label wajib disertakan.' }, 400);
        }
        try {
          const scan = await readKitchenLabelWithGemini({
            apiKey: this.env.GEMINI_API_KEY || '',
            photoDataUrl,
            todayDateWita: getKitchenWitaNow().dateStr,
          });
          if (previewOnly) {
            return jsonResponse({ ok: true, previewOnly: true, scan });
          }
          const result = this.kitchenStore.processPhotoIn({
            photoDataUrl,
            scan,
            actor: toKitchenActor(authUser),
          });
          return jsonResponse({
            ok: true,
            mode: result.mode,
            item: result.item,
            scan,
            snapshot: result.snapshot,
          }, 201);
        } catch (err) {
          return jsonResponse(
            { error: err instanceof Error ? err.message : 'Gagal membaca foto label barang masuk.' },
            400
          );
        }
      }
      if (pathname === '/api/finance/kitchen/scan-out' && method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as {
          photoDataUrl?: string;
          previewOnly?: boolean;
        };
        const photoDataUrl = typeof body.photoDataUrl === 'string' ? body.photoDataUrl.trim() : '';
        const previewOnly = body.previewOnly === true;
        if (!photoDataUrl) {
          return jsonResponse({ error: 'Foto label wajib disertakan.' }, 400);
        }
        try {
          const scan = await readKitchenLabelWithGemini({
            apiKey: this.env.GEMINI_API_KEY || '',
            photoDataUrl,
            todayDateWita: getKitchenWitaNow().dateStr,
          });
          if (previewOnly) {
            return jsonResponse({ ok: true, previewOnly: true, scan });
          }
          const result = this.kitchenStore.processPhotoOut({
            scan,
            actor: toKitchenActor(authUser),
          });
          return jsonResponse({
            ok: true,
            item: result.item,
            scan,
            snapshot: result.snapshot,
          });
        } catch (err) {
          return jsonResponse(
            { error: err instanceof Error ? err.message : 'Gagal membaca foto label barang keluar.' },
            400
          );
        }
      }
      if (pathname === '/api/finance/kitchen/manual-in' && method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        try {
          const itemName = typeof body.itemName === 'string' ? body.itemName.trim() : '';
          if (!itemName) {
            return jsonResponse({ error: 'Nama barang wajib diisi.' }, 400);
          }
          const rawExp = typeof body.expiryDate === 'string' ? body.expiryDate.trim() : '';
          const expiryDate = /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? rawExp : null;
          const rawPrep = typeof body.prepDate === 'string' ? body.prepDate.trim() : '';
          const prepDate = /^\d{4}-\d{2}-\d{2}$/.test(rawPrep) ? rawPrep : null;
          const qtyRaw = Number(body.qty);
          const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw) : 1;
          const source = body.source === 'scan' ? 'scan' : 'manual';
          const photoDataUrl = typeof body.photoDataUrl === 'string' ? body.photoDataUrl.trim() : '';
          const result = this.kitchenStore.processPhotoIn({
            photoDataUrl,
            qty,
            notePrefix:
              source === 'scan'
                ? 'Scan label masuk (terverifikasi)'
                : 'Input manual masuk',
            scan: {
              itemName,
              prepDate,
              prepTime: typeof body.prepTime === 'string' ? body.prepTime.trim() : '',
              rawPrepText: typeof body.rawPrepText === 'string' ? body.rawPrepText.trim() : '',
              expiryDate,
              rawExpiryText:
                typeof body.rawExpiryText === 'string' ? body.rawExpiryText.trim() : '',
              notes: typeof body.notes === 'string' ? body.notes.trim() : '',
              confidence:
                body.confidence === 'high' ||
                body.confidence === 'medium' ||
                body.confidence === 'low'
                  ? body.confidence
                  : 'high',
            },
            actor: toKitchenActor(authUser),
          });
          return jsonResponse(
            { ok: true, mode: result.mode, item: result.item, snapshot: result.snapshot },
            201
          );
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menyimpan barang masuk Kitchen Store.',
            },
            400
          );
        }
      }
      if (pathname === '/api/finance/kitchen/manual-out' && method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        try {
          const itemName = typeof body.itemName === 'string' ? body.itemName.trim() : '';
          if (!itemName) {
            return jsonResponse({ error: 'Nama barang wajib diisi.' }, 400);
          }
          const rawExp = typeof body.expiryDate === 'string' ? body.expiryDate.trim() : '';
          const expiryDate = /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? rawExp : null;
          const qtyRaw = Number(body.qty);
          const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw) : 1;
          const source = body.source === 'scan' ? 'scan' : 'manual';
          const result = this.kitchenStore.processPhotoOut({
            qty,
            notePrefix:
              source === 'scan'
                ? 'Scan label keluar (terverifikasi)'
                : 'Input manual keluar',
            scan: {
              itemName,
              prepDate: null,
              prepTime: '',
              rawPrepText: '',
              expiryDate,
              rawExpiryText: '',
              notes: '',
              confidence: 'high',
            },
            actor: toKitchenActor(authUser),
          });
          return jsonResponse({ ok: true, item: result.item, snapshot: result.snapshot });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menyimpan barang keluar Kitchen Store.',
            },
            400
          );
        }
      }
      if (pathname.startsWith('/api/finance/kitchen/items/') && method === 'PATCH') {
        const id = decodeURIComponent(pathname.slice('/api/finance/kitchen/items/'.length)).trim();
        const body = (await request.json().catch(() => ({}))) as {
          itemName?: string;
          prepDate?: string | null;
          expiryDate?: string | null;
          qty?: number;
          notes?: string;
        };
        try {
          const snapshot = this.kitchenStore.updateItem(id, body, toKitchenActor(authUser));
          return jsonResponse({ ok: true, snapshot });
        } catch (err) {
          return jsonResponse(
            { error: err instanceof Error ? err.message : 'Gagal memperbarui item.' },
            400
          );
        }
      }
      if (pathname.startsWith('/api/finance/kitchen/items/') && method === 'DELETE') {
        const id = decodeURIComponent(pathname.slice('/api/finance/kitchen/items/'.length)).trim();
        try {
          const snapshot = this.kitchenStore.deleteItem(id, toKitchenActor(authUser));
          return jsonResponse({ ok: true, snapshot });
        } catch (err) {
          return jsonResponse(
            { error: err instanceof Error ? err.message : 'Gagal menghapus item.' },
            400
          );
        }
      }
      return jsonResponse({ error: 'Endpoint Kitchen Store tidak ditemukan.' }, 404);
    }

    // ------------------------------------------------------------------------
    // Finance -> GStore (General Store) Routes
    // ------------------------------------------------------------------------
    if (pathname.startsWith('/api/finance/gstore/')) {
      const GSTORE_ANY_PERMS: MenuPermissionKey[] = [
        'finance-gstore-in',
        'finance-gstore-out',
        'finance-gstore-adjust',
      ];
      const GSTORE_IN_PERMS: MenuPermissionKey[] = [
        'finance-gstore-in',
        'finance-gstore-adjust',
      ];
      const GSTORE_OUT_PERMS: MenuPermissionKey[] = [
        'finance-gstore-out',
        'finance-gstore-adjust',
      ];
      const toGStoreActor = (user: ResolvedSessionUser): GStoreActor => ({
        userKey: (user.email || user.username || '').trim().toLowerCase(),
        displayName: (user.name || user.username || user.email || '').trim(),
        department: (user.department || '-').trim() || '-',
      });

      const dispatchGStoreOutNotice = async (params: {
        entries: GStoreBatchEntry[];
        actor: GStoreActor;
        timeWita: string;
        transactionDate?: string;
        viaQr: boolean;
        afterHours: boolean;
        note?: string;
        portalUrl: string;
      }): Promise<{ waSent: number; emailSent: boolean }> => {
        const matcher = this.matchesWaRuleRecipient(
          'gstore_notice',
          isGStoreDefaultNoticeUser
        );
        const waGateway = this.foStore.getWaGatewayConfig();
        const envFallback = {
          fonnteToken: this.env.FONNTE_TOKEN,
          webhookUrl: this.env.WA_GATEWAY_URL,
          webhookToken: this.env.WA_GATEWAY_TOKEN,
        };
        const message = buildGStoreOutNoticeMessage({
          items: params.entries,
          actorName: params.actor.displayName,
          actorDepartment: params.actor.department,
          timeWita: params.timeWita,
          transactionDate: params.transactionDate,
          viaQr: params.viaQr,
          afterHours: params.afterHours,
          note: params.note,
        });
        const leaders = this.findApprovalLeaderPhones(matcher);
        let waSent = 0;
        if (leaders.length > 0) {
          const results = await Promise.allSettled(
            leaders.map((leader) =>
              sendDirectWhatsAppText({
                targetPhone: leader.phone,
                message,
                gateway: waGateway,
                envFallback,
              })
            )
          );
          waSent = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
        }

        let emailSent = false;
        const cfg = this.getApprovalEmailConfig();
        if (cfg.enabled && cfg.scriptUrl && isValidAppsScriptUrl(cfg.scriptUrl)) {
          const emailTargets = this.findApprovalLeaderEmails(matcher).map(
            (e) => e.email
          );
          if (emailTargets.length > 0) {
            const subject = `[GStore Notice] Barang Keluar oleh ${params.actor.displayName} (${params.afterHours ? '19:00–08:00' : 'Scan QR'})`;
            const htmlBody = buildGStoreOutNoticeHtml({
              items: params.entries,
              actorName: params.actor.displayName,
              actorDepartment: params.actor.department,
              timeWita: params.timeWita,
              transactionDate: params.transactionDate,
              viaQr: params.viaQr,
              afterHours: params.afterHours,
              note: params.note,
              portalUrl: params.portalUrl,
            });
            const emRes = await sendViaApprovalAppsScript({
              config: cfg,
              to: emailTargets,
              subject,
              htmlBody,
              textBody: message,
            });
            emailSent = Boolean(emRes.ok);
          }
        }
        return { waSent, emailSent };
      };

      const dispatchGStoreLowStockAlerts = async (
        itemIds?: string[]
      ): Promise<{ sentCount: number; waSent: number }> => {
        const pending = this.gstoreStore.collectPendingLowStockAlerts(itemIds);
        if (!pending.length) return { sentCount: 0, waSent: 0 };
        const matcher = this.matchesWaRuleRecipient(
          'gstore_notice',
          isGStoreDefaultNoticeUser
        );
        const waGateway = this.foStore.getWaGatewayConfig();
        const envFallback = {
          fonnteToken: this.env.FONNTE_TOKEN,
          webhookUrl: this.env.WA_GATEWAY_URL,
          webhookToken: this.env.WA_GATEWAY_TOKEN,
        };
        const lines = pending.map(
          (a) =>
            `• ${a.itemName}: sisa ${a.qty} (min_limit ${a.minLimit}) [${
              a.stockStatus === 'out' ? 'HABIS' : 'MENIPIS'
            }]`
        );
        const message = [
          '⚠️ *PERINGATAN STOK GENERAL STORE*',
          'Item berikut menyentuh / di bawah batas minimum:',
          ...lines,
          '',
          'Notifikasi menggunakan cooldown 6 jam agar tidak spam.',
        ].join('\n');
        const leaders = this.findApprovalLeaderPhones(matcher);
        let waSent = 0;
        if (leaders.length > 0) {
          const results = await Promise.allSettled(
            leaders.map((leader) =>
              sendDirectWhatsAppText({
                targetPhone: leader.phone,
                message,
                gateway: waGateway,
                envFallback,
              })
            )
          );
          waSent = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
        }
        this.gstoreStore.markLowStockAlertsSent(pending.map((p) => p.itemId));
        return { sentCount: pending.length, waSent };
      };

      const dispatchGStoreRestockNotice = async (params: {
        itemName: string;
        qty: number;
        minLimit: number | null;
        requestedQty: number;
        actor: GStoreActor;
        timeWita: string;
        note?: string;
      }): Promise<{ waSent: number; emailSent: boolean }> => {
        const matcher = this.matchesWaRuleRecipient(
          'gstore_notice',
          isGStoreDefaultNoticeUser
        );
        const waGateway = this.foStore.getWaGatewayConfig();
        const envFallback = {
          fonnteToken: this.env.FONNTE_TOKEN,
          webhookUrl: this.env.WA_GATEWAY_URL,
          webhookToken: this.env.WA_GATEWAY_TOKEN,
        };
        const message = [
          '📦 *PENGAJUAN RESTOCK GENERAL STORE*',
          `Item: ${params.itemName}`,
          `Sisa Stok: ${params.qty}`,
          `Min Limit: ${params.minLimit ?? '-'}`,
          `Qty Diajukan: ${params.requestedQty}`,
          `Pemohon: ${params.actor.displayName} (${params.actor.department})`,
          `Waktu: ${params.timeWita} WITA`,
          params.note ? `Catatan: ${params.note}` : '',
        ]
          .filter(Boolean)
          .join('\n');
        const leaders = this.findApprovalLeaderPhones(matcher);
        let waSent = 0;
        if (leaders.length > 0) {
          const results = await Promise.allSettled(
            leaders.map((leader) =>
              sendDirectWhatsAppText({
                targetPhone: leader.phone,
                message,
                gateway: waGateway,
                envFallback,
              })
            )
          );
          waSent = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
        }
        let emailSent = false;
        const cfg = this.getApprovalEmailConfig();
        if (cfg.enabled && cfg.scriptUrl && isValidAppsScriptUrl(cfg.scriptUrl)) {
          const emailTargets = this.findApprovalLeaderEmails(matcher).map(
            (e) => e.email
          );
          if (emailTargets.length > 0) {
            const emRes = await sendViaApprovalAppsScript({
              config: cfg,
              to: emailTargets,
              subject: `[GStore Restock] ${params.itemName} — oleh ${params.actor.displayName}`,
              htmlBody: `<pre style="font-family:sans-serif;white-space:pre-wrap">${message
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')}</pre>`,
              textBody: message,
            });
            emailSent = Boolean(emRes.ok);
          }
        }
        return { waSent, emailSent };
      };

      if (pathname === '/api/finance/gstore/state' && method === 'GET') {
        const { user: authUser, errorResponse } =
          await this.requireAnyMenuPermission(request, GSTORE_ANY_PERMS);
        if (errorResponse || !authUser) return errorResponse!;
        return jsonResponse({ ok: true, snapshot: this.gstoreStore.getSnapshot() });
      }

      if (pathname === '/api/finance/gstore/scan-doc' && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireRegisteredUser(request);
        if (errorResponse || !authUser) return errorResponse!;
        const body = (await request.json().catch(() => ({}))) as {
          kind?: string;
          dataUrl?: string;
        };
        const kind = body.kind === 'in' ? 'in' : 'out';
        if (
          kind === 'in' &&
          !authUser.isOwner &&
          !authUser.permissions.includes('finance-gstore-in') &&
          !authUser.permissions.includes('finance-gstore-adjust')
        ) {
          return jsonResponse(
            { error: 'Anda tidak memiliki akses barang masuk GStore.' },
            403
          );
        }
        const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
        try {
          const parsed = await readGStoreDocumentWithGemini({
            apiKey: (this.env.GEMINI_API_KEY || '').trim(),
            dataUrl,
            expectedKind: kind,
          });
          return jsonResponse({ ok: true, ...parsed });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal membaca dokumen PR/PO/SR.',
            },
            400
          );
        }
      }

      if (pathname === '/api/finance/gstore/in' && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireAnyMenuPermission(request, GSTORE_IN_PERMS);
        if (errorResponse || !authUser) return errorResponse!;
        const body = (await request.json().catch(() => ({}))) as {
          source?: string;
          transactionDate?: string;
          note?: string;
          items?: GStoreBatchEntry[];
        };
        try {
          const source = body.source === 'doc_pr_po' ? 'doc_pr_po' : 'manual';
          const result = this.gstoreStore.recordBatchIn({
            entries: Array.isArray(body.items) ? body.items : [],
            source,
            transactionDate:
              typeof body.transactionDate === 'string'
                ? body.transactionDate
                : undefined,
            note: typeof body.note === 'string' ? body.note : undefined,
            actor: toGStoreActor(authUser),
          });
          this.ctx.waitUntil(this.gstoreStore.autoSyncToGoogleSheetsIfEnabled());
          return jsonResponse({ ok: true, ...result }, 201);
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menyimpan barang masuk GStore.',
            },
            400
          );
        }
      }

      if (pathname === '/api/finance/gstore/out' && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireAnyMenuPermission(request, GSTORE_OUT_PERMS);
        if (errorResponse || !authUser) return errorResponse!;
        const body = (await request.json().catch(() => ({}))) as {
          source?: string;
          transactionDate?: string;
          note?: string;
          items?: GStoreBatchEntry[];
        };
        try {
          const source = body.source === 'doc_sr' ? 'doc_sr' : 'manual';
          const note = typeof body.note === 'string' ? body.note : undefined;
          const actor = toGStoreActor(authUser);
          const result = this.gstoreStore.recordBatchOut({
            entries: Array.isArray(body.items) ? body.items : [],
            source,
            transactionDate:
              typeof body.transactionDate === 'string'
                ? body.transactionDate
                : undefined,
            note,
            actor,
          });
          this.ctx.waitUntil(this.gstoreStore.autoSyncToGoogleSheetsIfEnabled());
          let noticeStatus = { waSent: 0, emailSent: false };
          if (result.isAfterHours) {
            noticeStatus = await dispatchGStoreOutNotice({
              entries: result.applied,
              actor,
              timeWita: result.timeWita,
              transactionDate: result.transactionDate,
              viaQr: false,
              afterHours: true,
              note,
              portalUrl: this.resolveRequestOrigin(request),
            });
          }
          const lowStockRes = await dispatchGStoreLowStockAlerts(
            result.affectedItemIds
          );
          if (lowStockRes.waSent > 0) noticeStatus.waSent += lowStockRes.waSent;
          return jsonResponse(
            {
              ok: true,
              ...result,
              snapshot: this.gstoreStore.getSnapshot(),
              noticeStatus,
            },
            201
          );
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menyimpan barang keluar GStore.',
            },
            400
          );
        }
      }

      if (pathname === '/api/finance/gstore/qr-checkout' && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireRegisteredUser(request);
        if (errorResponse || !authUser) return errorResponse!;
        const body = (await request.json().catch(() => ({}))) as {
          transactionDate?: string;
          note?: string;
          items?: GStoreBatchEntry[];
        };
        try {
          const note = typeof body.note === 'string' ? body.note : undefined;
          const actor = toGStoreActor(authUser);
          const result = this.gstoreStore.recordBatchOut({
            entries: Array.isArray(body.items) ? body.items : [],
            source: 'qr',
            transactionDate:
              typeof body.transactionDate === 'string'
                ? body.transactionDate
                : undefined,
            note,
            actor,
          });
          this.ctx.waitUntil(this.gstoreStore.autoSyncToGoogleSheetsIfEnabled());
          const noticeStatus = await dispatchGStoreOutNotice({
            entries: result.applied,
            actor,
            timeWita: result.timeWita,
            transactionDate: result.transactionDate,
            viaQr: true,
            afterHours: result.isAfterHours,
            note,
            portalUrl: this.resolveRequestOrigin(request),
          });
          const lowStockRes = await dispatchGStoreLowStockAlerts(
            result.affectedItemIds
          );
          if (lowStockRes.waSent > 0) noticeStatus.waSent += lowStockRes.waSent;
          return jsonResponse(
            {
              ok: true,
              ...result,
              snapshot: this.gstoreStore.getSnapshot(),
              noticeStatus,
            },
            201
          );
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal mencatat pengambilan barang GStore.',
            },
            400
          );
        }
      }

      if (pathname.startsWith('/api/finance/gstore/items/') && method === 'PATCH') {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'finance-gstore-adjust');
        if (errorResponse || !authUser) return errorResponse!;
        const id = decodeURIComponent(
          pathname.slice('/api/finance/gstore/items/'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as {
          name?: string;
          qty?: number;
          minLimit?: number | null | string;
          min_limit?: number | null | string;
        };
        try {
          const hasMinLimit =
            Object.prototype.hasOwnProperty.call(body, 'minLimit') ||
            Object.prototype.hasOwnProperty.call(body, 'min_limit');
          const rawMinLimit = Object.prototype.hasOwnProperty.call(body, 'minLimit')
            ? body.minLimit
            : body.min_limit;
          this.gstoreStore.updateItem(
            id,
            {
              name: typeof body.name === 'string' ? body.name : undefined,
              qty: typeof body.qty === 'number' ? body.qty : undefined,
              ...(hasMinLimit
                ? {
                    minLimit:
                      rawMinLimit === null || rawMinLimit === ''
                        ? null
                        : Number(rawMinLimit),
                  }
                : {}),
            },
            toGStoreActor(authUser)
          );
          await dispatchGStoreLowStockAlerts([id]);
          const snapshot = this.gstoreStore.getSnapshot();
          this.ctx.waitUntil(this.gstoreStore.autoSyncToGoogleSheetsIfEnabled());
          return jsonResponse({ ok: true, snapshot });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal memperbarui item GStore.',
            },
            400
          );
        }
      }

      if (
        pathname === '/api/finance/gstore/restock-request' &&
        method === 'POST'
      ) {
        const { user: authUser, errorResponse } =
          await this.requireAnyMenuPermission(request, GSTORE_ANY_PERMS);
        if (errorResponse || !authUser) return errorResponse!;
        const body = (await request.json().catch(() => ({}))) as {
          itemId?: string;
          requestedQty?: number;
          note?: string;
        };
        try {
          const itemId = String(body.itemId || '').trim();
          if (!itemId) {
            return jsonResponse({ error: 'Item tidak valid.' }, 400);
          }
          const requestedQtyRaw = Number(body.requestedQty);
          const requestedQty =
            Number.isFinite(requestedQtyRaw) && requestedQtyRaw > 0
              ? requestedQtyRaw
              : undefined;
          const actor = toGStoreActor(authUser);
          const result = this.gstoreStore.recordRestockRequest({
            itemId,
            requestedQty,
            note: typeof body.note === 'string' ? body.note : undefined,
            actor,
          });
          const noticeStatus = await dispatchGStoreRestockNotice({
            itemName: result.item.name,
            qty: result.item.qty,
            minLimit: result.item.minLimit,
            requestedQty: result.log.delta,
            actor,
            timeWita: result.log.timeWita,
            note: result.log.note,
          });
          this.ctx.waitUntil(this.gstoreStore.autoSyncToGoogleSheetsIfEnabled());
          return jsonResponse({ ok: true, ...result, noticeStatus }, 201);
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal mengajukan restock GStore.',
            },
            400
          );
        }
      }

      if (pathname.startsWith('/api/finance/gstore/items/') && method === 'DELETE') {
        const { user: authUser, errorResponse } =
          await this.requireMenuPermission(request, 'finance-gstore-adjust');
        if (errorResponse || !authUser) return errorResponse!;
        const id = decodeURIComponent(
          pathname.slice('/api/finance/gstore/items/'.length)
        ).trim();
        try {
          const snapshot = this.gstoreStore.deleteItem(id, toGStoreActor(authUser));
          this.ctx.waitUntil(this.gstoreStore.autoSyncToGoogleSheetsIfEnabled());
          return jsonResponse({ ok: true, snapshot });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menghapus item GStore.',
            },
            400
          );
        }
      }

      if (pathname === '/api/finance/gstore/sheets/config' && method === 'PUT') {
        const { errorResponse } = await this.requireMenuPermission(request, 'users');
        if (errorResponse) return errorResponse;
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        try {
          const sheetsSync = this.gstoreStore.updateSheetsSyncConfig({
            enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
            scriptUrl: typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
            webAppUrl: typeof body.webAppUrl === 'string' ? body.webAppUrl : undefined,
            scriptSecret:
              typeof body.scriptSecret === 'string' ? body.scriptSecret : undefined,
            secretKey: typeof body.secretKey === 'string' ? body.secretKey : undefined,
            clearSecret: Boolean(body.clearSecret),
          });
          return jsonResponse({ ok: true, sheetsSync });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menyimpan konfigurasi Spreadsheet GStore.',
            },
            400
          );
        }
      }

      if (pathname === '/api/finance/gstore/sheets/test' && method === 'POST') {
        const { errorResponse } = await this.requireMenuPermission(request, 'users');
        if (errorResponse) return errorResponse;
        const body = (await request.json().catch(() => ({}))) as {
          scriptUrl?: string;
          scriptSecret?: string;
        };
        const result = await this.gstoreStore.testGoogleSheetsConnection({
          scriptUrl: typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
          scriptSecret:
            typeof body.scriptSecret === 'string' ? body.scriptSecret : undefined,
        });
        return jsonResponse(result, result.ok ? 200 : 400);
      }

      if (pathname === '/api/finance/gstore/sheets/sync' && method === 'POST') {
        const { errorResponse } = await this.requireMenuPermission(request, 'users');
        if (errorResponse) return errorResponse;
        const result = await this.gstoreStore.syncToGoogleSheetsNow();
        return jsonResponse(result, result.ok ? 200 : 400);
      }

      if (pathname === '/api/finance/gstore/sheets/pull' && method === 'POST') {
        const { errorResponse } = await this.requireMenuPermission(request, 'users');
        if (errorResponse) return errorResponse;
        const result = await this.gstoreStore.pullFromGoogleSheets();
        return jsonResponse(result, result.ok ? 200 : 400);
      }

      return jsonResponse({ error: 'Endpoint GStore tidak ditemukan.' }, 404);
    }

    // =========================================================================
    // BREAK ARCADE (Multiplayer Employees Only: UNO, Trivia, Tebak Gambar)
    // =========================================================================
    if (pathname.startsWith('/api/arcade/')) {
      const getClientIp = (): string =>
        request.headers.get('cf-connecting-ip')?.split(',')[0].trim() ||
        request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
        '0.0.0.0';

      const getUserId = (user: ResolvedSessionUser): string =>
        user.username?.trim()
          ? `staff:${user.username.trim().toLowerCase()}`
          : `staff:${(user.email || 'user').trim().toLowerCase()}`;

      const toPlayer = (user: ResolvedSessionUser, ip: string): ArcadePlayerRef => ({
        userId: getUserId(user),
        name: user.name || user.username || user.email || 'Karyawan',
        department: user.department || '-',
        ip,
      });

      const broadcastArcadeRoom = (roomCode?: string) => {
        const lobby = this.arcadeStore.getOverviewForUser('__broadcast__').lobbyRooms;
        const upperCode = roomCode ? roomCode.toUpperCase() : undefined;
        for (const client of this.arcadeWsClients) {
          try {
            if (upperCode && client.roomCode === upperCode) {
              const room = this.arcadeStore.getRoomProjected(upperCode, client.userId);
              client.ws.send(
                JSON.stringify({
                  type: 'arcade:update',
                  room,
                  lobbyRooms: lobby,
                })
              );
            } else {
              client.ws.send(
                JSON.stringify({
                  type: 'arcade:lobby',
                  lobbyRooms: lobby,
                })
              );
            }
          } catch {
            this.arcadeWsClients.delete(client);
          }
        }
      };

      const sendArcadeInvitePush = (targetUserId: string, invite: ArcadeRoomInvite) => {
        const payload = JSON.stringify({
          type: 'arcade:invite',
          invite,
          serverNow: Date.now(),
        });
        for (const client of this.arcadeWsClients) {
          if (client.userId === targetUserId) {
            try {
              client.ws.send(payload);
            } catch {
              this.arcadeWsClients.delete(client);
            }
          }
        }
      };

      const broadcastArcadeInviteStatus = (roomCode: string) => {
        const upperCode = roomCode.trim().toUpperCase();
        const outgoing = this.arcadeInviteStore.listOutgoingForRoom(upperCode);
        const memberIds = new Set(this.arcadeStore.getRoomMemberIds(upperCode));
        const payload = JSON.stringify({
          type: 'arcade:invite_status',
          roomCode: upperCode,
          outgoing,
          serverNow: Date.now(),
        });
        for (const client of this.arcadeWsClients) {
          if (client.roomCode === upperCode || memberIds.has(client.userId)) {
            try {
              client.ws.send(payload);
            } catch {
              this.arcadeWsClients.delete(client);
            }
          }
        }
      };

      const getOnlineArcadeUsers = (viewerUserId: string, roomCode?: string) => {
        const snap = this.presenceTracker.getSnapshot({ includeDetails: true });
        const outgoing = roomCode
          ? this.arcadeInviteStore.listOutgoingForRoom(roomCode)
          : [];
        const latestInviteByUser = new Map<string, ArcadeRoomInvite>();
        for (const inv of outgoing) {
          if (!latestInviteByUser.has(inv.inviteeUserId)) {
            latestInviteByUser.set(inv.inviteeUserId, inv);
          }
        }
        return snap.users.map((u) => {
          const rm = this.arcadeStore.getUserRoomStatus(u.id);
          const inv = latestInviteByUser.get(u.id);
          return {
            userId: u.id,
            displayName: u.displayName,
            department: u.department,
            roleLabel: u.roleLabel,
            status: u.status,
            lastActivityWita: u.lastActivityWita,
            arcadeState: rm.arcadeState,
            currentRoomCode: rm.currentRoomCode,
            currentGame: rm.currentGame,
            isMe: u.id === viewerUserId,
            inviteStatus: inv?.status,
          };
        });
      };

      const createAndPushInvites = (params: {
        roomCode: string;
        inviter: ResolvedSessionUser;
        targetUserIds: string[];
      }) => {
        const rawRoom = this.arcadeStore.getRawRoom(params.roomCode);
        if (!rawRoom) throw new Error('Room tidak ditemukan.');
        if (rawRoom.status !== 'lobby') {
          throw new Error('Undangan hanya bisa dikirim saat room masih di lobby.');
        }
        const inviterId = getUserId(params.inviter);
        if (!rawRoom.players.some((p) => p.userId === inviterId)) {
          throw new Error('Hanya anggota room yang dapat mengirim undangan.');
        }
        if (rawRoom.players.length >= rawRoom.maxPlayers) {
          throw new Error(`Room sudah penuh (maks. ${rawRoom.maxPlayers} pemain).`);
        }
        const onlineSnap = this.presenceTracker.getSnapshot({ includeDetails: true });
        const onlineById = new Map(onlineSnap.users.map((u) => [u.id, u]));
        const memberIds = rawRoom.players.map((p) => p.userId);

        const created: ArcadeRoomInvite[] = [];
        const errors: string[] = [];
        const uniqueTargets = Array.from(
          new Set(
            params.targetUserIds
              .map((id) => String(id || '').trim().toLowerCase())
              .filter(Boolean)
          )
        ).slice(0, 12);

        for (const targetId of uniqueTargets) {
          const targetUser = onlineById.get(targetId);
          if (!targetUser) {
            errors.push('Karyawan yang dipilih sedang offline.');
            continue;
          }
          try {
            const inv = this.arcadeInviteStore.createInvite({
              roomCode: rawRoom.code,
              game: rawRoom.game,
              inviter: {
                userId: inviterId,
                name: params.inviter.name || params.inviter.username || 'Karyawan',
                department: params.inviter.department || '-',
              },
              invitee: {
                userId: targetUser.id,
                name: targetUser.displayName,
                department: targetUser.department || '-',
              },
              roomMemberIds: memberIds,
            });
            created.push(inv);
            sendArcadeInvitePush(targetUser.id, inv);
          } catch (err) {
            errors.push(
              err instanceof Error ? err.message : 'Gagal membuat undangan.'
            );
          }
        }
        broadcastArcadeInviteStatus(rawRoom.code);
        return {
          invites: created,
          outgoing: this.arcadeInviteStore.listOutgoingForRoom(rawRoom.code),
          errors,
        };
      };

      const ensureArcadeTicker = () => {
        if (this.arcadeTickTimer) return;
        this.arcadeTickTimer = setInterval(() => {
          if (!this.arcadeStore.hasActivePlayingRooms()) {
            if (this.arcadeTickTimer) {
              clearInterval(this.arcadeTickTimer);
              this.arcadeTickTimer = null;
            }
            return;
          }
          const changed = this.arcadeStore.tick();
          for (const c of changed) {
            broadcastArcadeRoom(c);
          }
        }, 500);
      };

      // Self-hosted SVG assets
      if (pathname.startsWith('/api/arcade/assets/') && method === 'GET') {
        const parts = pathname.slice('/api/arcade/assets/'.length).split('/');
        const packKey = decodeURIComponent(parts[0] || '').slice(0, 80);
        const itemId = decodeURIComponent(parts[1] || '').slice(0, 80);
        const svg = this.arcadeStore.getAssetSvg(packKey, itemId);
        if (!svg) {
          return new Response('Asset not found', { status: 404 });
        }
        return new Response(svg, {
          status: 200,
          headers: {
            'Content-Type': 'image/svg+xml; charset=utf-8',
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
            'Cache-Control': 'public, max-age=86400',
          },
        });
      }

      // Real-time WebSocket upgrade via WebSocketPair
      if (pathname === '/api/arcade/ws') {
        const upgrade = request.headers.get('Upgrade') || '';
        if (upgrade.toLowerCase() !== 'websocket') {
          return jsonResponse({ error: 'Expected WebSocket upgrade.' }, 426);
        }
        const tokenParam = url.searchParams.get('token') || '';
        const cookies = parseCookieHeader(request.headers.get('cookie'));
        const rawToken = tokenParam || cookies[SESSION_COOKIE_NAME] || '';
        const payload = rawToken
          ? await verifySessionToken(rawToken, this.getSessionSecret())
          : null;
        if (!payload) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }
        const authUser = this.resolveSessionUser(payload);
        if (!authUser.isRegistered || !authUser.isActive) {
          return jsonResponse({ error: 'Forbidden' }, 403);
        }

        const pair = new WebSocketPair();
        const [clientSocket, serverSocket] = Object.values(pair);
        serverSocket.accept();

        const clientEntry: { ws: WebSocket; userId: string; roomCode?: string } = {
          ws: serverSocket,
          userId: getUserId(authUser),
          roomCode: url.searchParams.get('room')?.toUpperCase() || undefined,
        };
        this.arcadeWsClients.add(clientEntry);

        const sendSync = () => {
          try {
            const room = clientEntry.roomCode
              ? this.arcadeStore.getRoomProjected(
                  clientEntry.roomCode,
                  clientEntry.userId
                )
              : null;
            serverSocket.send(
              JSON.stringify({
                type: 'arcade:update',
                room,
                lobbyRooms: this.arcadeStore.getOverviewForUser(clientEntry.userId)
                  .lobbyRooms,
              })
            );
          } catch {
            this.arcadeWsClients.delete(clientEntry);
          }
        };
        sendSync();
        if (this.arcadeStore.hasActivePlayingRooms()) ensureArcadeTicker();

        let lastPttSpeakingAt = 0;
        serverSocket.addEventListener('message', (evt) => {
          try {
            const msg = JSON.parse(String(evt.data || '{}')) as {
              type?: string;
              roomCode?: string;
              speaking?: boolean;
              targetUserId?: string;
              signal?: unknown;
            };
            if (msg.type === 'subscribe') {
              clientEntry.roomCode = msg.roomCode
                ? String(msg.roomCode).trim().toUpperCase()
                : undefined;
              sendSync();
            } else if (msg.type === 'ping') {
              const changed = this.arcadeStore.tick();
              for (const c of changed) broadcastArcadeRoom(c);
              serverSocket.send(JSON.stringify({ type: 'pong', now: Date.now() }));
            } else if (msg.type === 'ptt:speaking') {
              const now = Date.now();
              if (now - lastPttSpeakingAt < 120) return;
              lastPttSpeakingAt = now;
              const targetRoom =
                clientEntry.roomCode ||
                (msg.roomCode ? String(msg.roomCode).trim().toUpperCase() : '');
              if (!targetRoom) return;
              const payload = JSON.stringify({
                type: 'ptt:speaking',
                roomCode: targetRoom,
                userId: clientEntry.userId,
                displayName: authUser.name,
                speaking: Boolean(msg.speaking),
                at: now,
              });
              for (const peer of this.arcadeWsClients) {
                if (peer.roomCode === targetRoom) {
                  try {
                    peer.ws.send(payload);
                  } catch {
                    this.arcadeWsClients.delete(peer);
                  }
                }
              }
            } else if (msg.type === 'ptt:signal') {
              const targetRoom =
                clientEntry.roomCode ||
                (msg.roomCode ? String(msg.roomCode).trim().toUpperCase() : '');
              if (!targetRoom || !msg.targetUserId) return;
              const payload = JSON.stringify({
                type: 'ptt:signal',
                roomCode: targetRoom,
                fromUserId: clientEntry.userId,
                fromName: authUser.name,
                signal: msg.signal,
              });
              for (const peer of this.arcadeWsClients) {
                if (
                  peer.roomCode === targetRoom &&
                  peer.userId === msg.targetUserId
                ) {
                  try {
                    peer.ws.send(payload);
                  } catch {
                    this.arcadeWsClients.delete(peer);
                  }
                }
              }
            }
          } catch {
            // Ignore malformed message
          }
        });
        serverSocket.addEventListener('close', () => {
          this.arcadeWsClients.delete(clientEntry);
        });
        serverSocket.addEventListener('error', () => {
          this.arcadeWsClients.delete(clientEntry);
        });

        return new Response(null, { status: 101, webSocket: clientSocket });
      }

      // Tick on REST traffic too so timers stay accurate even after hibernation
      const ticked = this.arcadeStore.tick();
      if (ticked.length > 0) {
        for (const c of ticked) broadcastArcadeRoom(c);
      }

      if (pathname === '/api/arcade/state' && method === 'GET') {
        const { user: authUser, errorResponse } =
          await this.requireRegisteredUser(request);
        if (errorResponse || !authUser) return errorResponse!;
        this.arcadeStore.ensureMonthlyRollover();
        this.ctx.waitUntil(
          this.arcadeStore.ensurePackFresh({ apiKey: this.env.GEMINI_API_KEY })
        );
        const access = this.arcadeStore.checkAccess(getClientIp());
        const userId = getUserId(authUser);
        const overview = this.arcadeStore.getOverviewForUser(userId);
        return jsonResponse({
          ok: true,
          access,
          me: {
            userId,
            name: authUser.name,
            department: authUser.department || '-',
          },
          ...overview,
        });
      }

      if (pathname === '/api/arcade/leaderboard' && method === 'GET') {
        const { user: authUser, errorResponse } =
          await this.requireRegisteredUser(request);
        if (errorResponse || !authUser) return errorResponse!;
        return jsonResponse({
          ok: true,
          leaderboard: this.arcadeStore.getLeaderboard(getUserId(authUser)),
        });
      }

      if (pathname === '/api/arcade/rooms' && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireRegisteredUser(request);
        if (errorResponse || !authUser) return errorResponse!;
        const access = this.arcadeStore.checkAccess(getClientIp());
        if (!access.allowed) {
          return jsonResponse({ error: access.reason, access }, 403);
        }
        const body = (await request.json().catch(() => ({}))) as {
          game?: string;
          inviteUserIds?: unknown;
        };
        const rawGame = String(body.game || '').toLowerCase();
        const game: ArcadeGameType =
          rawGame === 'trivia' || rawGame === 'guess' ? rawGame : 'uno';
        const room = this.arcadeStore.createRoom(
          toPlayer(authUser, access.clientIp),
          game
        );
        broadcastArcadeRoom(room.code);
        const inviteIds: string[] = Array.isArray(body.inviteUserIds)
          ? body.inviteUserIds.filter((id): id is string => typeof id === 'string')
          : [];
        let invites: ArcadeRoomInvite[] = [];
        if (inviteIds.length > 0) {
          const resInv = createAndPushInvites({
            roomCode: room.code,
            inviter: authUser,
            targetUserIds: inviteIds,
          });
          invites = resInv.invites;
        }
        return jsonResponse({ ok: true, room, invites });
      }

      if (pathname === '/api/arcade/online-users' && method === 'GET') {
        const { user: authUser, errorResponse } =
          await this.requireRegisteredUser(request);
        if (errorResponse || !authUser) return errorResponse!;
        const userId = getUserId(authUser);
        this.presenceTracker.touch({
          userKey: userId,
          displayName: authUser.name || authUser.username || 'Staff',
          department: authUser.department,
          isOwner: authUser.isOwner,
          isDepartmentAdmin: authUser.isDepartmentAdmin,
          state: 'active',
        });
        const roomCode =
          url.searchParams.get('roomCode')?.trim().toUpperCase() || undefined;
        return jsonResponse({
          ok: true,
          users: getOnlineArcadeUsers(userId, roomCode),
          serverNow: Date.now(),
        });
      }

      if (pathname === '/api/arcade/invites' && method === 'GET') {
        const { user: authUser, errorResponse } =
          await this.requireRegisteredUser(request);
        if (errorResponse || !authUser) return errorResponse!;
        const userId = getUserId(authUser);
        const expired = this.arcadeInviteStore.prune();
        for (const roomCode of new Set(expired.map((e) => e.roomCode))) {
          broadcastArcadeInviteStatus(roomCode);
        }
        const roomCode =
          url.searchParams.get('roomCode')?.trim().toUpperCase() || undefined;
        return jsonResponse({
          ok: true,
          incoming: this.arcadeInviteStore.listIncomingForUser(userId),
          outgoing: roomCode
            ? this.arcadeInviteStore.listOutgoingForRoom(roomCode)
            : [],
          serverNow: Date.now(),
        });
      }

      if (pathname === '/api/arcade/invites' && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireRegisteredUser(request);
        if (errorResponse || !authUser) return errorResponse!;
        const access = this.arcadeStore.checkAccess(getClientIp());
        if (!access.allowed) {
          return jsonResponse({ error: access.reason, access }, 403);
        }
        const body = (await request.json().catch(() => ({}))) as {
          roomCode?: string;
          targetUserId?: string;
          targetUserIds?: unknown;
        };
        const roomCode = String(body.roomCode || '').trim().toUpperCase();
        const targetUserIds: string[] = Array.isArray(body.targetUserIds)
          ? body.targetUserIds.filter((id): id is string => typeof id === 'string')
          : typeof body.targetUserId === 'string' && body.targetUserId.trim()
            ? [body.targetUserId.trim()]
            : [];
        if (!roomCode || targetUserIds.length === 0) {
          return jsonResponse(
            { error: 'Kode room dan target karyawan wajib dipilih.' },
            400
          );
        }
        try {
          const result = createAndPushInvites({
            roomCode,
            inviter: authUser,
            targetUserIds,
          });
          return jsonResponse({ ok: true, ...result, serverNow: Date.now() });
        } catch (err) {
          return jsonResponse(
            { error: err instanceof Error ? err.message : 'Gagal mengirim undangan.' },
            400
          );
        }
      }

      if (
        pathname.startsWith('/api/arcade/invites/') &&
        pathname.endsWith('/respond') &&
        method === 'POST'
      ) {
        const { user: authUser, errorResponse } =
          await this.requireRegisteredUser(request);
        if (errorResponse || !authUser) return errorResponse!;
        const userId = getUserId(authUser);
        const inviteId = decodeURIComponent(
          pathname.slice('/api/arcade/invites/'.length, -'/respond'.length)
        ).trim();
        const body = (await request.json().catch(() => ({}))) as {
          decision?: string;
        };
        const decision = String(body.decision || '').toLowerCase();
        if (decision !== 'accept' && decision !== 'decline') {
          return jsonResponse({ error: 'Keputusan undangan tidak valid.' }, 400);
        }
        try {
          const existing = this.arcadeInviteStore.getInvite(inviteId);
          if (!existing) {
            return jsonResponse(
              { error: 'Undangan tidak ditemukan atau sudah kedaluwarsa.' },
              404
            );
          }
          if (existing.inviteeUserId !== userId) {
            return jsonResponse(
              { error: 'Undangan ini bukan untuk akun Anda.' },
              403
            );
          }
          if (existing.status !== 'pending') {
            return jsonResponse(
              {
                error:
                  existing.status === 'expired'
                    ? 'Undangan sudah kedaluwarsa.'
                    : 'Undangan sudah direspons sebelumnya.',
              },
              400
            );
          }
          if (decision === 'accept') {
            const access = this.arcadeStore.checkAccess(getClientIp());
            if (!access.allowed) {
              return jsonResponse({ error: access.reason, access }, 403);
            }
            const room = this.arcadeStore.joinRoom(
              existing.roomCode,
              toPlayer(authUser, access.clientIp)
            );
            const invite = this.arcadeInviteStore.markResponse({
              inviteId,
              responderUserId: userId,
              decision: 'accept',
            });
            broadcastArcadeRoom(room.code);
            broadcastArcadeInviteStatus(room.code);
            return jsonResponse({ ok: true, invite, room, serverNow: Date.now() });
          }
          const invite = this.arcadeInviteStore.markResponse({
            inviteId,
            responderUserId: userId,
            decision: 'decline',
          });
          broadcastArcadeInviteStatus(invite.roomCode);
          return jsonResponse({ ok: true, invite, serverNow: Date.now() });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error ? err.message : 'Gagal merespons undangan.',
            },
            400
          );
        }
      }

      if (pathname === '/api/arcade/rooms/join' && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireRegisteredUser(request);
        if (errorResponse || !authUser) return errorResponse!;
        const access = this.arcadeStore.checkAccess(getClientIp());
        if (!access.allowed) {
          return jsonResponse({ error: access.reason, access }, 403);
        }
        const body = (await request.json().catch(() => ({}))) as { code?: string };
        const code = String(body.code || '').trim().toUpperCase();
        if (!code) return jsonResponse({ error: 'Kode room wajib diisi.' }, 400);
        try {
          const room = this.arcadeStore.joinRoom(
            code,
            toPlayer(authUser, access.clientIp)
          );
          broadcastArcadeRoom(room.code);
          return jsonResponse({ ok: true, room });
        } catch (err) {
          return jsonResponse(
            { error: err instanceof Error ? err.message : 'Gagal bergabung ke room.' },
            400
          );
        }
      }

      if (pathname === '/api/arcade/config' && method === 'GET') {
        const { errorResponse } = await this.requireMenuPermission(request, 'users');
        if (errorResponse) return errorResponse;
        return jsonResponse({ ok: true, config: this.arcadeStore.getConfig() });
      }

      if (pathname === '/api/arcade/config' && method === 'PUT') {
        const { errorResponse } = await this.requireMenuPermission(request, 'users');
        if (errorResponse) return errorResponse;
        const body = (await request.json().catch(() => ({}))) as {
          hotelIpAllowlist?: string[];
          mealWindows?: Array<{ label: string; startTime: string; endTime: string }>;
          geoFence?: {
            enabled?: boolean;
            hotelLat?: number;
            hotelLng?: number;
            radiusMeters?: number;
          };
        };
        const config = this.arcadeStore.updateConfig({
          hotelIpAllowlist: body.hotelIpAllowlist,
          mealWindows: body.mealWindows,
          geoFence: body.geoFence,
        });
        return jsonResponse({ ok: true, config });
      }

      if (pathname === '/api/arcade/geo' && method === 'POST') {
        const { user: authUser, errorResponse } =
          await this.requireRegisteredUser(request);
        if (errorResponse || !authUser) return errorResponse!;
        const body = (await request.json().catch(() => ({}))) as {
          lat?: number;
          lng?: number;
          accuracyMeters?: number;
          timestampMs?: number;
          override?: boolean;
        };
        const isAdmin =
          authUser.isOwner ||
          (Array.isArray(authUser.permissions) &&
            authUser.permissions.includes('users'));
        const lat = Number(body.lat);
        const lng = Number(body.lng);
        const accuracyMeters = Number(body.accuracyMeters);
        const timestampMs = Number(body.timestampMs);
        const geoStatus = this.arcadeStore.recordGeoCheck(
          getUserId(authUser),
          {
            lat: Number.isFinite(lat) ? lat : undefined,
            lng: Number.isFinite(lng) ? lng : undefined,
            accuracyMeters: Number.isFinite(accuracyMeters)
              ? accuracyMeters
              : undefined,
            timestampMs: Number.isFinite(timestampMs) ? timestampMs : undefined,
            override: Boolean(body.override),
          },
          { allowAdminOverride: isAdmin }
        );
        return jsonResponse({ ok: true, geoStatus });
      }

      if (pathname === '/api/arcade/packs/rotate' && method === 'POST') {
        const { errorResponse } = await this.requireMenuPermission(request, 'users');
        if (errorResponse) return errorResponse;
        const result = await this.arcadeStore.ensurePackFresh({
          apiKey: this.env.GEMINI_API_KEY,
          force: true,
        });
        return jsonResponse({ ok: true, ...result });
      }

      if (pathname.startsWith('/api/arcade/rooms/')) {
        const rest = pathname.slice('/api/arcade/rooms/'.length);
        const segs = rest.split('/');
        const code = decodeURIComponent(segs[0] || '').toUpperCase();
        const sub = segs[1] || '';

        const { user: authUser, errorResponse } =
          await this.requireRegisteredUser(request);
        if (errorResponse || !authUser) return errorResponse!;
        const userId = getUserId(authUser);

        if (!sub && method === 'GET') {
          const room = this.arcadeStore.pingIp(code, userId, getClientIp());
          if (!room) return jsonResponse({ error: 'Room tidak ditemukan.' }, 404);
          return jsonResponse({ ok: true, room });
        }

        if (sub === 'leave' && method === 'POST') {
          const remaining = this.arcadeStore.leaveRoom(code, userId);
          if (!remaining) {
            this.arcadeInviteStore.expireRoomInvites(code);
          }
          broadcastArcadeRoom(code);
          broadcastArcadeInviteStatus(code);
          return jsonResponse({ ok: true });
        }

        const access = this.arcadeStore.checkAccess(getClientIp());
        if (!access.allowed) {
          return jsonResponse({ error: access.reason, access }, 403);
        }

        try {
          if (sub === 'opt-in' && method === 'POST') {
            const body = (await request.json().catch(() => ({}))) as {
              optedIn?: boolean;
            };
            const room = this.arcadeStore.toggleOptIn(
              code,
              userId,
              typeof body.optedIn === 'boolean' ? body.optedIn : undefined
            );
            broadcastArcadeRoom(room.code);
            return jsonResponse({ ok: true, room });
          }

          if (sub === 'start' && method === 'POST') {
            const room = this.arcadeStore.startMatch(code, userId);
            this.arcadeInviteStore.expireRoomInvites(room.code);
            ensureArcadeTicker();
            broadcastArcadeRoom(room.code);
            broadcastArcadeInviteStatus(room.code);
            return jsonResponse({ ok: true, room });
          }

          if (sub === 'uno' && method === 'POST') {
            const body = (await request.json().catch(() => ({}))) as {
              type?: string;
              cardId?: string;
              chosenColor?: string;
            };
            const rawType = String(body.type || '');
            if (!['play', 'draw', 'pass', 'call_uno'].includes(rawType)) {
              return jsonResponse({ error: 'Aksi UNO tidak valid.' }, 400);
            }
            const room = this.arcadeStore.unoAction(
              code,
              userId,
              {
                type: rawType as 'play' | 'draw' | 'pass' | 'call_uno',
                cardId: typeof body.cardId === 'string' ? body.cardId : undefined,
                chosenColor:
                  typeof body.chosenColor === 'string' ? body.chosenColor : undefined,
              },
              access.clientIp
            );
            broadcastArcadeRoom(room.code);
            return jsonResponse({ ok: true, room });
          }

          if (sub === 'trivia' && method === 'POST') {
            const body = (await request.json().catch(() => ({}))) as {
              optionIndex?: number;
            };
            const room = this.arcadeStore.triviaAnswer(
              code,
              userId,
              Number(body.optionIndex),
              access.clientIp
            );
            broadcastArcadeRoom(room.code);
            return jsonResponse({ ok: true, room });
          }

          if (sub === 'guess' && method === 'POST') {
            const body = (await request.json().catch(() => ({}))) as { text?: string };
            const result = this.arcadeStore.guessAttempt(
              code,
              userId,
              String(body.text || ''),
              access.clientIp
            );
            if (!result.rateLimited) broadcastArcadeRoom(result.room.code);
            return jsonResponse({ ok: true, ...result });
          }
        } catch (err) {
          return jsonResponse(
            { error: err instanceof Error ? err.message : 'Aksi gagal.' },
            400
          );
        }
      }

      return jsonResponse({ error: 'Endpoint Break Arcade tidak ditemukan.' }, 404);
    }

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
        const { errorResponse } = await this.requireAnyMenuPermission(
          request,
          ['finance-fb-settings', 'users']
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
        const { errorResponse } = await this.requireAnyMenuPermission(
          request,
          ['finance-fb-settings', 'users']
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
        const { errorResponse } = await this.requireAnyMenuPermission(
          request,
          ['finance-fb-settings', 'users']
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
        const { errorResponse } = await this.requireAnyMenuPermission(
          request,
          ['finance-fb-settings', 'users']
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
    // HR — Employee Official Permit (EOP) + Sequential 3-Stage WA Approval
    // ------------------------------------------------------------------------
    if (pathname.startsWith('/api/hr/permits')) {
      const HR_ALL_PERMS: MenuPermissionKey[] = [
        'hr-permit',
        'hr-dept-head',
        'hr-approver',
        'hr-security',
      ];
      if (pathname === '/api/hr/permits' && method === 'GET') {
        const { user: authUser, errorResponse } = await this.requireAnyMenuPermission(
          request,
          HR_ALL_PERMS
        );
        if (errorResponse || !authUser) return errorResponse!;
        const canManageSheets = Boolean(
          authUser.isOwner || authUser.permissions.includes('users')
        );
        return jsonResponse({
          ok: true,
          ...this.hrStore.getSnapshot(canManageSheets),
        });
      }

      if (pathname === '/api/hr/permits' && method === 'POST') {
        const { user: authUser, errorResponse } = await this.requireAnyMenuPermission(
          request,
          HR_ALL_PERMS
        );
        if (errorResponse || !authUser) return errorResponse!;
        try {
          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          const permit = this.hrStore.createPermit(
            {
              date: typeof body.date === 'string' ? body.date : undefined,
              employeeName: String(body.employeeName || ''),
              position: String(body.position || ''),
              department: String(body.department || authUser.department || ''),
              timeOut: String(body.timeOut || ''),
              reason: String(body.reason || ''),
              durationAllowed: String(body.durationAllowed || ''),
              requesterWhatsapp:
                typeof body.requesterWhatsapp === 'string' && body.requesterWhatsapp.trim()
                  ? body.requesterWhatsapp
                  : authUser.whatsappNumber || '',
            },
            {
              userKey: authUser.username || authUser.email,
              displayName: authUser.name,
              department: authUser.department || '-',
            }
          );
          this.ctx.waitUntil(this.dispatchHrPermitStageWa(permit, 'dept'));
          this.ctx.waitUntil(this.hrStore.autoSyncToGoogleSheetsIfEnabled());
          return jsonResponse(
            {
              ok: true,
              permit,
              snapshot: this.hrStore.getSnapshot(false),
            },
            201
          );
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal membuat pengajuan Permit (EOP).',
            },
            400
          );
        }
      }

      if (pathname === '/api/hr/permits/sheets/config' && method === 'POST') {
        const { errorResponse } = await this.requireAnyMenuPermission(
          request,
          ['hr-approver', 'users']
        );
        if (errorResponse) return errorResponse;
        try {
          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          const config = this.hrStore.updateSheetsSyncConfig({
            enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
            scriptUrl: typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
            webAppUrl: typeof body.webAppUrl === 'string' ? body.webAppUrl : undefined,
            scriptSecret: typeof body.scriptSecret === 'string' ? body.scriptSecret : undefined,
            secretKey: typeof body.secretKey === 'string' ? body.secretKey : undefined,
            clearSecret: Boolean(body.clearSecret),
          });
          return jsonResponse({ ok: true, sheetsSync: config });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menyimpan konfigurasi Spreadsheet HR Permit.',
            },
            400
          );
        }
      }

      if (pathname === '/api/hr/permits/sheets/test' && method === 'POST') {
        const { errorResponse } = await this.requireAnyMenuPermission(
          request,
          ['hr-approver', 'users']
        );
        if (errorResponse) return errorResponse;
        const result = await this.hrStore.testGoogleSheetsConnection();
        return jsonResponse(result, result.ok ? 200 : 400);
      }

      if (pathname === '/api/hr/permits/sheets/sync' && method === 'POST') {
        const { errorResponse } = await this.requireAnyMenuPermission(
          request,
          ['hr-approver', 'users']
        );
        if (errorResponse) return errorResponse;
        const result = await this.hrStore.syncToGoogleSheetsNow();
        return jsonResponse(
          {
            ...result,
            sheetsSync: this.hrStore.getPublicSheetsSyncConfig(),
          },
          result.ok ? 200 : 400
        );
      }

      if (pathname === '/api/hr/permits/dept-rules' && method === 'PUT') {
        const { user: authUser, errorResponse } = await this.requireAnyMenuPermission(
          request,
          ['hr-approver', 'users']
        );
        if (errorResponse || !authUser) return errorResponse!;
        try {
          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          const rawRules = Array.isArray(body.rules) ? body.rules : [];
          const saved = this.hrStore.updateDeptApproverRules(
            rawRules as Array<{ employeeDepartment: string; leaderDepartment: string }>,
            {
              userKey: authUser.username || authUser.email,
              displayName: authUser.name,
              department: authUser.department || '-',
            }
          );
          return jsonResponse({ ok: true, deptApproverRules: saved });
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Gagal menyimpan aturan leader lintas departemen.',
            },
            400
          );
        }
      }

      if (pathname === '/api/hr/permits/sheets/pull' && method === 'POST') {
        const { errorResponse } = await this.requireAnyMenuPermission(
          request,
          ['hr-approver', 'users']
        );
        if (errorResponse) return errorResponse;
        const result = await this.hrStore.pullFromGoogleSheets();
        return jsonResponse(
          {
            ...result,
            state: this.hrStore.getSnapshot(true),
          },
          result.ok ? 200 : 400
        );
      }

      if (pathname.endsWith('/decide') && method === 'POST') {
        const { user: authUser, errorResponse } = await this.requireAnyMenuPermission(
          request,
          HR_ALL_PERMS
        );
        if (errorResponse || !authUser) return errorResponse!;
        try {
          const id = decodeURIComponent(
            pathname.slice('/api/hr/permits/'.length, pathname.length - '/decide'.length)
          ).trim();
          const permit = this.hrStore.getPermitById(id);
          if (!permit) {
            return jsonResponse({ error: 'Data Permit (EOP) tidak ditemukan.' }, 404);
          }
          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          const rawStage = String(body.stage || '').trim();
          const stage: HrPermitStage | null =
            rawStage === 'dept' || rawStage === 'hr' || rawStage === 'security'
              ? rawStage
              : null;
          if (!stage) {
            return jsonResponse({ error: 'Tahap approval tidak valid.' }, 400);
          }
          const rawDecision = String(body.decision || '').trim();
          if (rawDecision !== 'approve' && rawDecision !== 'reject') {
            return jsonResponse({ error: 'Keputusan harus approve atau reject.' }, 400);
          }
          if (!this.canUserApproveHrStage(authUser, stage, permit.department)) {
            return jsonResponse(
              {
                error: `Anda tidak memiliki izin untuk memproses tahap ${hrStageLabel(stage)} pada departemen ${permit.department}.`,
              },
              403
            );
          }
          const note = typeof body.note === 'string' ? body.note : undefined;
          const result = this.hrStore.decideStage(
            id,
            stage,
            rawDecision,
            {
              userKey: authUser.username || authUser.email,
              displayName: authUser.name,
              department: authUser.department || '-',
            },
            note
          );
          if (result.nextStage) {
            this.ctx.waitUntil(this.dispatchHrPermitStageWa(result.permit, result.nextStage));
          } else if (result.finalOutcome) {
            this.ctx.waitUntil(this.sendHrPermitRequesterWa(result.permit, result.finalOutcome));
          }
          this.ctx.waitUntil(this.hrStore.autoSyncToGoogleSheetsIfEnabled());
          return jsonResponse({
            ok: true,
            permit: result.permit,
            nextStage: result.nextStage,
            finalOutcome: result.finalOutcome,
            snapshot: this.hrStore.getSnapshot(false),
          });
        } catch (err) {
          return jsonResponse(
            {
              error: err instanceof Error ? err.message : 'Gagal memproses keputusan Permit.',
            },
            400
          );
        }
      }

      if (method === 'DELETE' && pathname.startsWith('/api/hr/permits/')) {
        const { user: authUser, errorResponse } = await this.requireAnyMenuPermission(
          request,
          HR_ALL_PERMS
        );
        if (errorResponse || !authUser) return errorResponse!;
        try {
          const id = decodeURIComponent(pathname.slice('/api/hr/permits/'.length)).trim();
          const existing = this.hrStore.getPermitById(id);
          if (!existing) {
            return jsonResponse({ error: 'Data Permit (EOP) tidak ditemukan.' }, 404);
          }
          const actorKey = authUser.username || authUser.email;
          const canDelete =
            authUser.isOwner ||
            authUser.permissions.includes('hr-approver') ||
            (existing.createdByKey === actorKey && existing.status === 'pending_dept');
          if (!canDelete) {
            return jsonResponse(
              {
                error:
                  'Hanya HR Approver, Owner, atau pembuat (sebelum diproses) yang dapat menghapus permit ini.',
              },
              403
            );
          }
          const removed = this.hrStore.deletePermit(id, {
            userKey: actorKey,
            displayName: authUser.name,
            department: authUser.department || '-',
          });
          this.ctx.waitUntil(this.hrStore.autoSyncToGoogleSheetsIfEnabled());
          return jsonResponse({
            ok: true,
            deletedId: removed.id,
            snapshot: this.hrStore.getSnapshot(false),
          });
        } catch (err) {
          return jsonResponse(
            { error: err instanceof Error ? err.message : 'Gagal menghapus data Permit.' },
            400
          );
        }
      }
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

    if (
      pathname.startsWith('/api/signage/screens/') &&
      pathname.endsWith('/manifest.webmanifest') &&
      method === 'GET'
    ) {
      const id = decodeURIComponent(
        pathname.slice(
          '/api/signage/screens/'.length,
          pathname.length - '/manifest.webmanifest'.length
        )
      ).trim();
      const scr = this.signageDb.screens.find((s) => s.id === id || s.slug === id);
      if (!scr) return jsonResponse({ error: 'Screen tidak ditemukan.' }, 404);
      const baseUrl = this.getApprovalEmailConfig().appBaseUrl || url.origin;
      return new Response(JSON.stringify(buildSignageManifestJson(scr, baseUrl)), {
        status: 200,
        headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' },
      });
    }

    if (
      pathname.startsWith('/api/signage/screens/') &&
      pathname.endsWith('/download/lg-webos') &&
      method === 'GET'
    ) {
      const { errorResponse } = await this.requireMenuPermission(request, 'signage');
      if (errorResponse) return errorResponse;
      const id = decodeURIComponent(
        pathname.slice(
          '/api/signage/screens/'.length,
          pathname.length - '/download/lg-webos'.length
        )
      ).trim();
      const scr = this.signageDb.screens.find((s) => s.id === id || s.slug === id);
      if (!scr) return jsonResponse({ error: 'Screen tidak ditemukan.' }, 404);
      const baseUrl = this.getApprovalEmailConfig().appBaseUrl || url.origin;
      const pkg = buildLgWebOsPackageZip(scr, baseUrl);
      return new Response(pkg.bytes as unknown as BodyInit, {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="${pkg.filename}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    if (
      pathname.startsWith('/api/signage/screens/') &&
      pathname.endsWith('/download/android-project') &&
      method === 'GET'
    ) {
      const { errorResponse } = await this.requireMenuPermission(request, 'signage');
      if (errorResponse) return errorResponse;
      const id = decodeURIComponent(
        pathname.slice(
          '/api/signage/screens/'.length,
          pathname.length - '/download/android-project'.length
        )
      ).trim();
      const scr = this.signageDb.screens.find((s) => s.id === id || s.slug === id);
      if (!scr) return jsonResponse({ error: 'Screen tidak ditemukan.' }, 404);
      const baseUrl = this.getApprovalEmailConfig().appBaseUrl || url.origin;
      const pkg = buildAndroidKioskProjectZip(scr, baseUrl);
      return new Response(pkg.bytes as unknown as BodyInit, {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="${pkg.filename}"`,
          'Cache-Control': 'no-store',
        },
      });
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
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'dashboard-tv',
        'users',
      ]);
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
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'dashboard-tv',
        'users',
      ]);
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
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'dashboard-tv',
        'users',
      ]);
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
      const { errorResponse } = await this.requireAnyMenuPermission(request, [
        'dashboard-tv',
        'users',
      ]);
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

  async alarm(): Promise<void> {
    await this.ensureInitialized();
    await this.runHkPaAutoApprovalSweep();
    await this.runKitchenExpiryWaReminderSweep();
    this.arcadeStore.ensureMonthlyRollover();
    await this.arcadeStore.ensurePackFresh({ apiKey: this.env.GEMINI_API_KEY });
  }
}
