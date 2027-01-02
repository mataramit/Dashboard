import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Camera,
  Car,
  Check,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  CloudSun,
  Database,
  Download,
  Edit3,
  FileSpreadsheet,
  Fuel,
  Gamepad2,
  Globe,
  History,
  KeyRound,
  Languages,
  LayoutDashboard,
  LogIn,
  MessageSquare,
  MessageSquarePlus,
  Monitor,
  Package,
  QrCode,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tv,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
  Wifi,
  Wrench,
} from 'lucide-react';
import { AstonAssistantWidget } from './components/aston/AstonAssistantWidget';
import { DashboardOverview, type DashboardToolTab } from './components/DashboardOverview';
import { LocaleProvider } from './i18n/LocaleContext';
import { TvKioskClient } from './components/displaygrid/TvKioskClient';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FeatureManualButton } from './components/FeatureManualButton';
import { FinanceWorkspace } from './components/finance/FinanceWorkspace';
import { GStorePanel } from './components/finance/GStorePanel';
import { KitchenStorePanel } from './components/finance/KitchenStorePanel';
import { FoWorkspace, type FoSubTab } from './components/fo/FoWorkspace';
import { HkWorkspace, type HkSubTab } from './components/hk/HkWorkspace';
import { HrWorkspace, type HrSubTab } from './components/hr/HrWorkspace';
import { ItWorkspace, type ItSubTab } from './components/it/ItWorkspace';
import { BreakArcadeWorkspace } from './components/arcade/BreakArcadeWorkspace';
import { ArcadeInviteToast } from './components/arcade/ArcadeInviteToast';
import type { ArcadeRoomDto } from './services/arcadeClient';
import { LoginModal } from './components/LoginModal';
import { MealWorkspace, type MealSubTab } from './components/meal/MealWorkspace';
import { ModWorkspace, type ModTabKey } from './components/mod/ModWorkspace';
import { NotificationBell } from './components/NotificationBell';
import { AppUpdatesModal } from './components/AppUpdatesModal';
import { PmsStatusBar } from './components/PmsStatusBar';
import {
  OfflineIndicator,
  PWAInstallButton,
} from './components/PWAInstallButton';
import { RequestAccessPanel } from './components/RequestAccessPanel';
import { SalesWorkspace, type SalesSubTab } from './components/sales/SalesWorkspace';
import { TvSignagePlayer } from './components/TvSignagePlayer';
import {
  WorkOrderWorkspace,
  type WorkOrderSubTab,
} from './components/workorder/WorkOrderWorkspace';
import { usePmsMonitor } from './hooks/usePmsMonitor';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useSignageAdmin } from './hooks/useSignageAdmin';
import { appTranslations } from './i18n/appTranslations';
import { SUPPORTED_LOCALES } from './i18n/translations';
import {
  authFetch,
  fetchAuthSession,
  getInMemoryAuthToken,
  type MenuPermissionKey,
  type NotificationTargetSubTab,
  type NotificationTargetTab,
  type SessionStatusResponse,
} from './services/authClient';
import type { AstonNavTarget } from './services/astonClient';
import type { SupportedLocale } from './types/fleet';

type TabKey =
  | 'dashboard'
  | 'fo'
  | 'workorder'
  | 'meal'
  | 'mod'
  | 'hk'
  | 'sales'
  | 'finance'
  | 'finance-dept'
  | 'hr'
  | 'it'
  | 'arcade'
  | 'request-access';

const LOCALE_STORAGE_KEY = 'aston_ui_locale_v1';
const ACTIVE_TAB_SESSION_KEY = 'aston_active_tab_v1';
const FB_SUBMENU_SESSION_KEY = 'aston_fb_submenu_v1';
const ASTON_AUTO_OPEN_SESSION_KEY = 'aston_ai_auto_opened_v1';
const PENDING_QR_GSTORE_SESSION_KEY = 'aston_pending_qr_gstore_v1';

function detectInitialQrGStore(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('qr') === 'gstore-out') {
      sessionStorage.setItem(PENDING_QR_GSTORE_SESSION_KEY, '1');
      return true;
    }
    return sessionStorage.getItem(PENDING_QR_GSTORE_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

type FbSubMenuKey = 'fb-store' | 'kitchen-store';

function loadSavedFbSubMenu(): FbSubMenuKey {
  try {
    const saved = sessionStorage.getItem(FB_SUBMENU_SESSION_KEY);
    if (saved === 'kitchen-store' || saved === 'fb-store') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'fb-store';
}

function saveFbSubMenu(sub: FbSubMenuKey): void {
  try {
    sessionStorage.setItem(FB_SUBMENU_SESSION_KEY, sub);
  } catch {
    // Ignore storage access errors
  }
}

const ALL_TAB_KEYS: readonly TabKey[] = [
  'dashboard',
  'fo',
  'workorder',
  'meal',
  'mod',
  'hk',
  'sales',
  'finance',
  'finance-dept',
  'hr',
  'it',
  'arcade',
  'request-access',
];

function loadSavedTab(): TabKey {
  try {
    const pathClean = normalizeAppPathname();
    if (/^\/qr\/?$/i.test(pathClean)) {
      return 'dashboard';
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'qr') {
      return 'dashboard';
    }
    const saved = sessionStorage.getItem(ACTIVE_TAB_SESSION_KEY);
    if (saved && ALL_TAB_KEYS.includes(saved as TabKey)) {
      return saved as TabKey;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'dashboard';
}

function saveActiveTab(tab: TabKey): void {
  try {
    sessionStorage.setItem(ACTIVE_TAB_SESSION_KEY, tab);
  } catch {
    // Ignore storage access errors
  }
}

function loadSavedLocale(): SupportedLocale {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved && SUPPORTED_LOCALES.some((l) => l.code === saved)) {
      return saved as SupportedLocale;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'id';
}

function normalizeAppPathname(): string {
  const cleaned = window.location.pathname.replace(/^\/ris(?=\/|$)/, '');
  return cleaned || '/';
}

function getTvSlugFromPath(): string | null {
  const match = normalizeAppPathname().match(/^\/tv\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

function isTvKioskPath(): boolean {
  return /^\/tv\/?$/.test(normalizeAppPathname());
}

function AdminApp() {
  const [activeTab, setActiveTab] = useState<TabKey>(() => loadSavedTab());
  const [previewSlug, setPreviewSlug] = useState<string | null>(null);
  const [locale, setLocale] = useState<SupportedLocale>(() => loadSavedLocale());
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [logoMenuOpen, setLogoMenuOpen] = useState(false);
  const [authMenuOpen, setAuthMenuOpen] = useState(false);
  const [astonOpen, setAstonOpen] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const { isInstallable, isInstalled, isIOS } = usePWAInstall();
  const isNativeApk =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { AstonWifiBridge?: unknown }).AstonWifiBridge);
  const canShowInstallMenuItem = !isInstalled && !isNativeApk;
  const [floatingBubbleVisible, setFloatingBubbleVisible] = useState(true);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [authSession, setAuthSession] = useState<SessionStatusResponse | null>(
    null
  );
  const [authInitialized, setAuthInitialized] = useState(false);
  const [fbSubMenu, setFbSubMenu] = useState<FbSubMenuKey>(() => loadSavedFbSubMenu());
  const [pendingQrGStore, setPendingQrGStore] = useState<boolean>(() =>
    detectInitialQrGStore()
  );
  const [expandedMenus, setExpandedMenus] = useState<Partial<Record<TabKey, boolean>>>({});
  const [itRequestedSubTab, setItRequestedSubTab] = useState<{
    tab: ItSubTab;
    nonce: number;
  } | null>(null);
  const [foRequestedSubTab, setFoRequestedSubTab] = useState<{
    tab: FoSubTab;
    nonce: number;
  } | null>(null);
  const [hkRequestedSubTab, setHkRequestedSubTab] = useState<{
    tab: HkSubTab;
    nonce: number;
  } | null>(null);
  const [modRequestedReport, setModRequestedReport] = useState<{
    tab: ModTabKey;
    date?: string;
    nonce: number;
  } | null>(null);
  const [mealRequestedSubTab, setMealRequestedSubTab] = useState<{
    tab: MealSubTab;
    nonce: number;
  } | null>(null);
  const [woRequestedSubTab, setWoRequestedSubTab] = useState<{
    tab: WorkOrderSubTab;
    nonce: number;
  } | null>(null);
  const [hrRequestedSubTab, setHrRequestedSubTab] = useState<{
    tab: HrSubTab;
    nonce: number;
  } | null>(null);
  const [salesRequestedSubTab, setSalesRequestedSubTab] = useState<{
    tab: SalesSubTab;
    nonce: number;
  } | null>(null);
  const [dashboardRequestedTool, setDashboardRequestedTool] = useState<{
    tool: DashboardToolTab;
    nonce: number;
  } | null>(null);
  const [pendingArcadeInviteRoom, setPendingArcadeInviteRoom] =
    useState<ArcadeRoomDto | null>(null);
  const [unreadByTab, setUnreadByTab] = useState<
    Partial<Record<NotificationTargetTab, number>>
  >({});
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const logoMenuRef = useRef<HTMLDivElement | null>(null);
  const authMenuRef = useRef<HTMLDivElement | null>(null);
  const tabHistoryRef = useRef<TabKey[]>([activeTab]);
  const activeTabRef = useRef<TabKey>(activeTab);
  activeTabRef.current = activeTab;
  const loginModalOpenRef = useRef<boolean>(loginModalOpen);
  loginModalOpenRef.current = loginModalOpen;
  const logoMenuOpenRef = useRef<boolean>(logoMenuOpen);
  logoMenuOpenRef.current = logoMenuOpen;
  const authMenuOpenRef = useRef<boolean>(authMenuOpen);
  authMenuOpenRef.current = authMenuOpen;
  const astonOpenRef = useRef<boolean>(astonOpen);
  astonOpenRef.current = astonOpen;
  const langMenuOpenRef = useRef<boolean>(langMenuOpen);
  langMenuOpenRef.current = langMenuOpen;
  const previewSlugRef = useRef<string | null>(previewSlug);
  previewSlugRef.current = previewSlug;

  const appT = appTranslations[locale];
  const currentLocaleMeta =
    SUPPORTED_LOCALES.find((l) => l.code === locale) ?? SUPPORTED_LOCALES[0];

  const refreshAuthSession = useCallback(async () => {
    try {
      const next = await fetchAuthSession();
      setAuthSession(next);
      setAuthInitialized(true);
    } catch {
      // Preserve current session on transient network error while refreshing data
      setAuthInitialized(true);
    }
  }, []);

  useEffect(() => {
    let active = true;

    void fetchAuthSession()
      .then((cookieSession) => {
        if (!active) return;
        setAuthSession(cookieSession);
        setAuthInitialized(true);
      })
      .catch(() => {
        if (active) {
          setAuthInitialized(true);
        }
      });

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        void refreshAuthSession();
      }
    };
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      active = false;
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [refreshAuthSession]);

  const hasMenuAccess = useCallback(
    (menuKey: MenuPermissionKey): boolean => {
      const u = authSession?.user;
      return Boolean(
        authSession?.authenticated &&
          u?.isRegistered &&
          u?.isActive &&
          u.permissions.includes(menuKey)
      );
    },
    [authSession]
  );

  const canSignage = hasMenuAccess('signage');
  const canDashboardTv = hasMenuAccess('dashboard-tv');
  const canFoLegacy = hasMenuAccess('fo');
  const canFoFuel = canFoLegacy || hasMenuAccess('fo-fuel');
  const canFoCarLog = canFoLegacy || hasMenuAccess('fo-car-log');
  const canFoCarChecklist = canFoLegacy || hasMenuAccess('fo-car-checklist');
  const canFoOfferHandle = canFoLegacy || hasMenuAccess('fo-offer-handle');
  const canFoCard = canFoLegacy || hasMenuAccess('fo-card');
  const canFoSettings = hasMenuAccess('fo-settings');
  const canFo =
    canFoFuel ||
    canFoCarLog ||
    canFoCarChecklist ||
    canFoOfferHandle ||
    canFoCard ||
    canFoSettings;
  const canWorkOrder = hasMenuAccess('workorder');
  const canMealStaff = hasMenuAccess('meal');
  const canMealCanteen = hasMenuAccess('meal-canteen');
  const canMealHr = hasMenuAccess('meal-hr');
  const canMeal = canMealStaff || canMealCanteen || canMealHr;
  const canModSettings = hasMenuAccess('mod-settings');
  const canMod = hasMenuAccess('mod') || canModSettings;
  const canHkLeader = hasMenuAccess('hk-leader');
  const canHkSettings = hasMenuAccess('hk-settings');
  const canHkPa = hasMenuAccess('hk-pa') || canHkLeader || canHkSettings;
  const canHkRoomLeader = hasMenuAccess('hk-room-leader');
  const canHkRoom = hasMenuAccess('hk-room') || canHkRoomLeader || canHkSettings;
  const canHkApproval = canHkLeader || canHkRoomLeader;
  const canHk = canHkPa || canHkRoom || canHkApproval || canHkSettings;
  const canSales =
    hasMenuAccess('sales-call') || hasMenuAccess('sales-admin');
  const canFbStore =
    hasMenuAccess('finance-fb-in') ||
    hasMenuAccess('finance-fb-out') ||
    hasMenuAccess('finance-fb-adjust') ||
    hasMenuAccess('finance-fb-settings');
  const canKitchenStore = hasMenuAccess('kitchen-store');
  const canFinance = canFbStore || canKitchenStore;
  const canGStoreIn = hasMenuAccess('finance-gstore-in');
  const canGStoreOut = hasMenuAccess('finance-gstore-out');
  const canGStoreAdjust = hasMenuAccess('finance-gstore-adjust');
  const canFinanceDept = canGStoreIn || canGStoreOut || canGStoreAdjust;
  const canHr =
    hasMenuAccess('hr-permit') ||
    hasMenuAccess('hr-dept-head') ||
    hasMenuAccess('hr-approver') ||
    hasMenuAccess('hr-security');
  const canItSpeedtest = hasMenuAccess('it-speedtest');
  const canItWifi = hasMenuAccess('it-wifi');
  const canUsers = hasMenuAccess('users');
  const canIt =
    canSignage ||
    canDashboardTv ||
    canItSpeedtest ||
    canItWifi ||
    canUsers;
  const signedInUser = authSession?.authenticated ? authSession.user : null;
  const isRegisteredActiveUser = Boolean(
    signedInUser?.isRegistered && signedInUser?.isActive
  );
  const canRequestAccess =
    !signedInUser || !signedInUser.isRegistered || !signedInUser.isActive;
  const pendingAccessCount = authSession?.pendingAccessRequestsCount ?? 0;

  useEffect(() => {
    if (!authInitialized) return;
    if (!isRegisteredActiveUser || !signedInUser) {
      setUnreadByTab({});
      setLogoMenuOpen(false);
      setAstonOpen(false);
      try {
        sessionStorage.removeItem(ASTON_AUTO_OPEN_SESSION_KEY);
      } catch {
        // Ignore storage errors
      }
      return;
    }
    if (pendingQrGStore && !isRegisteredActiveUser) {
      setLoginModalOpen(true);
    }
    const userKey = (signedInUser.username || signedInUser.email || 'active').toLowerCase();
    setAuthMenuOpen(false);
    try {
      if (sessionStorage.getItem(ASTON_AUTO_OPEN_SESSION_KEY) !== userKey) {
        sessionStorage.setItem(ASTON_AUTO_OPEN_SESSION_KEY, userKey);
        setFloatingBubbleVisible(true);
        setAstonOpen(false);
      }
    } catch {
      // Ignore storage errors
    }
  }, [authInitialized, isRegisteredActiveUser, pendingQrGStore, signedInUser]);

  useEffect(() => {
    if (!authInitialized) return;
    if (pendingQrGStore && !isRegisteredActiveUser) {
      setLoginModalOpen(true);
    }
  }, [authInitialized, isRegisteredActiveUser, pendingQrGStore]);

  // Authenticated presence heartbeat (Node/Express & Cloudflare Worker/DO)
  useEffect(() => {
    if (!isRegisteredActiveUser || !signedInUser) return;
    let lastInteractionMs = Date.now();
    let active = true;

    const sendBeat = (state: 'active' | 'idle') => {
      if (!active) return;
      void authFetch('/api/presence/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state }),
      }).catch(() => {
        // Ignore transient network errors
      });
    };

    const markActive = () => {
      lastInteractionMs = Date.now();
    };

    const handleVisibility = () => {
      sendBeat(document.hidden ? 'idle' : 'active');
    };

    sendBeat(document.hidden ? 'idle' : 'active');
    const interval = window.setInterval(() => {
      const idleByTime = Date.now() - lastInteractionMs > 2 * 60 * 1000;
      sendBeat(document.hidden || idleByTime ? 'idle' : 'active');
    }, 60_000);

    window.addEventListener('pointerdown', markActive, { passive: true });
    window.addEventListener('keydown', markActive, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('pointerdown', markActive);
      window.removeEventListener('keydown', markActive);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isRegisteredActiveUser, signedInUser]);

  const visibleNavTabs = useMemo(() => {
    const dashboardBadge = unreadByTab.dashboard ?? 0;
    const tabs: Array<{
      id: TabKey;
      label: string;
      icon: typeof LayoutDashboard;
      badge?: number;
    }> = [
      {
        id: 'dashboard',
        label:
          locale === 'en'
            ? 'Dashboard'
            : locale === 'id'
              ? 'Halaman Utama'
              : appT.nav.dashboard,
        icon: LayoutDashboard,
        badge: dashboardBadge > 0 ? dashboardBadge : undefined,
      },
    ];

    if (canFo) {
      const foBadge = unreadByTab.fo ?? 0;
      tabs.push({
        id: 'fo',
        label: appT.nav.fo,
        icon: ClipboardList,
        badge: foBadge > 0 ? foBadge : undefined,
      });
    }
    if (canWorkOrder) {
      const woBadge = unreadByTab.workorder ?? 0;
      tabs.push({
        id: 'workorder',
        label: appT.nav.workorder,
        icon: Wrench,
        badge: woBadge > 0 ? woBadge : undefined,
      });
    }
    if (canMeal) {
      const mealBadge = unreadByTab.meal ?? 0;
      tabs.push({
        id: 'meal',
        label: appT.nav.meal,
        icon: Utensils,
        badge: mealBadge > 0 ? mealBadge : undefined,
      });
    }
    if (canMod) {
      const modBadge = unreadByTab.mod ?? 0;
      tabs.push({
        id: 'mod',
        label: appT.nav.mod,
        icon: ClipboardCheck,
        badge: modBadge > 0 ? modBadge : undefined,
      });
    }
    if (canHk) {
      const hkBadge = unreadByTab.hk ?? 0;
      tabs.push({
        id: 'hk',
        label: appT.nav.hk,
        icon: Sparkles,
        badge: hkBadge > 0 ? hkBadge : undefined,
      });
    }
    if (canSales) {
      const salesBadge = unreadByTab.sales ?? 0;
      tabs.push({
        id: 'sales',
        label: appT.nav.sales,
        icon: Briefcase,
        badge: salesBadge > 0 ? salesBadge : undefined,
      });
    }
    if (canFinance) {
      const fbBadge = unreadByTab.finance ?? 0;
      tabs.push({
        id: 'finance',
        label: appT.nav.finance,
        icon: Utensils,
        badge: fbBadge > 0 ? fbBadge : undefined,
      });
    }
    if (canFinanceDept) {
      tabs.push({
        id: 'finance-dept',
        label: 'Finance',
        icon: Package,
      });
    }
    if (canHr) {
      const hrBadge = unreadByTab.hr ?? 0;
      tabs.push({
        id: 'hr',
        label: appT.nav.hr,
        icon: UserCheck,
        badge: hrBadge > 0 ? hrBadge : undefined,
      });
    }
    if (canIt) {
      const itBadge = Math.max(
        unreadByTab.it ?? 0,
        canUsers ? pendingAccessCount : 0
      );
      tabs.push({
        id: 'it',
        label: appT.nav.it,
        icon: ShieldCheck,
        badge: itBadge > 0 ? itBadge : undefined,
      });
    }
    if (isRegisteredActiveUser) {
      tabs.push({
        id: 'arcade',
        label: 'Break Arcade',
        icon: Gamepad2,
      });
    }
    if (canRequestAccess) {
      tabs.push({
        id: 'request-access',
        label: appT.nav.requestAccess,
        icon: UserPlus,
      });
    }
    return tabs;
  }, [
    appT.nav.dashboard,
    appT.nav.finance,
    appT.nav.fo,
    appT.nav.hk,
    appT.nav.hr,
    appT.nav.it,
    appT.nav.meal,
    appT.nav.mod,
    appT.nav.requestAccess,
    appT.nav.sales,
    appT.nav.workorder,
    canFinance,
    canFinanceDept,
    canFo,
    canHk,
    canHr,
    canIt,
    canMeal,
    canMod,
    canRequestAccess,
    canSales,
    canUsers,
    canWorkOrder,
    isRegisteredActiveUser,
    locale,
    pendingAccessCount,
    unreadByTab,
  ]);

  const visibleNavTabsRef = useRef(visibleNavTabs);
  visibleNavTabsRef.current = visibleNavTabs;

  const subMenusByTab = useMemo(() => {
    type NavSubItem = {
      id: string;
      label: string;
      icon: typeof LayoutDashboard;
      badge?: number;
      active?: boolean;
      accentClass?: string;
      onSelect: () => void;
    };
    const nonce = () => Date.now();
    const map: Partial<Record<TabKey, NavSubItem[]>> = {};

    // FO sub-menus
    if (canFo) {
      const foItems: NavSubItem[] = [];
      if (canFoFuel) {
        foItems.push({
          id: 'fuel',
          label: 'BBM / Petrol',
          icon: Fuel,
          active: activeTab === 'fo' && foRequestedSubTab?.tab === 'fuel',
          onSelect: () => setFoRequestedSubTab({ tab: 'fuel', nonce: nonce() }),
        });
      }
      if (canFoCarLog) {
        foItems.push({
          id: 'car-log',
          label: 'Car Log',
          icon: Car,
          active: activeTab === 'fo' && foRequestedSubTab?.tab === 'car-log',
          onSelect: () => setFoRequestedSubTab({ tab: 'car-log', nonce: nonce() }),
        });
      }
      if (canFoCarChecklist) {
        foItems.push({
          id: 'car-checklist',
          label: 'Car Checklist',
          icon: ClipboardCheck,
          active: activeTab === 'fo' && foRequestedSubTab?.tab === 'car-checklist',
          onSelect: () => setFoRequestedSubTab({ tab: 'car-checklist', nonce: nonce() }),
        });
      }
      if (canFoCard) {
        foItems.push({
          id: 'card',
          label: 'Card',
          icon: KeyRound,
          active: activeTab === 'fo' && foRequestedSubTab?.tab === 'card',
          onSelect: () => setFoRequestedSubTab({ tab: 'card', nonce: nonce() }),
        });
      }
      if (canFoOfferHandle) {
        foItems.push({
          id: 'offer-handle',
          label: 'Offer Handle',
          icon: ClipboardList,
          active: activeTab === 'fo' && foRequestedSubTab?.tab === 'offer-handle',
          onSelect: () => setFoRequestedSubTab({ tab: 'offer-handle', nonce: nonce() }),
        });
      }
      if (
        canFoFuel ||
        canFoCarLog ||
        canFoCarChecklist ||
        canFoCard ||
        canFoOfferHandle ||
        canFoSettings
      ) {
        foItems.push({
          id: 'reports',
          label: 'Cetak Laporan',
          icon: FileSpreadsheet,
          active: activeTab === 'fo' && foRequestedSubTab?.tab === 'reports',
          onSelect: () => setFoRequestedSubTab({ tab: 'reports', nonce: nonce() }),
        });
        foItems.push({
          id: 'history',
          label: 'History',
          icon: History,
          active: activeTab === 'fo' && foRequestedSubTab?.tab === 'history',
          onSelect: () => setFoRequestedSubTab({ tab: 'history', nonce: nonce() }),
        });
      }
      if (canFoSettings) {
        foItems.push({
          id: 'settings',
          label: 'Pengaturan',
          icon: Settings,
          active: activeTab === 'fo' && foRequestedSubTab?.tab === 'settings',
          onSelect: () => setFoRequestedSubTab({ tab: 'settings', nonce: nonce() }),
        });
      }
      foItems.push({
        id: 'manual',
        label: 'Manual',
        icon: BookOpen,
        active: activeTab === 'fo' && foRequestedSubTab?.tab === 'manual',
        onSelect: () => setFoRequestedSubTab({ tab: 'manual', nonce: nonce() }),
      });
      if (foItems.length > 0) map.fo = foItems;
    }

    // Work Order sub-menus
    if (canWorkOrder) {
      map.workorder = [
        {
          id: 'orders',
          label: 'Daftar WO',
          icon: Wrench,
          active: activeTab === 'workorder' && (woRequestedSubTab?.tab ?? 'orders') === 'orders',
          onSelect: () => setWoRequestedSubTab({ tab: 'orders', nonce: nonce() }),
        },
        {
          id: 'reports',
          label: 'Report',
          icon: FileSpreadsheet,
          active: activeTab === 'workorder' && woRequestedSubTab?.tab === 'reports',
          onSelect: () => setWoRequestedSubTab({ tab: 'reports', nonce: nonce() }),
        },
      ];
    }

    // Meal sub-menus
    if (canMeal) {
      const mealItems: NavSubItem[] = [];
      const isCanteenOnly = canMealCanteen && !canMealStaff && !canMealHr;
      if (isCanteenOnly) {
        mealItems.push({
          id: 'canteen',
          label: 'Absen Hari Ini',
          icon: Utensils,
          active: activeTab === 'meal',
          onSelect: () => setMealRequestedSubTab({ tab: 'canteen', nonce: nonce() }),
        });
      } else {
        if (canMealStaff || canMealHr) {
          mealItems.push({
            id: 'scan',
            label: 'Scan QR Makan',
            icon: QrCode,
            active: activeTab === 'meal' && mealRequestedSubTab?.tab === 'scan',
            onSelect: () => setMealRequestedSubTab({ tab: 'scan', nonce: nonce() }),
          });
          mealItems.push({
            id: 'feedback',
            label: 'Feedback Kantin',
            icon: MessageSquarePlus,
            active: activeTab === 'meal' && mealRequestedSubTab?.tab === 'feedback',
            onSelect: () => setMealRequestedSubTab({ tab: 'feedback', nonce: nonce() }),
          });
        }
        if (canMealCanteen || canMealHr) {
          mealItems.push({
            id: 'canteen',
            label: 'Monitor Kantin',
            icon: Utensils,
            active: activeTab === 'meal' && mealRequestedSubTab?.tab === 'canteen',
            onSelect: () => setMealRequestedSubTab({ tab: 'canteen', nonce: nonce() }),
          });
        }
        if (canMealHr) {
          mealItems.push({
            id: 'manage',
            label: 'Edit / Hapus Data',
            icon: Edit3,
            active: activeTab === 'meal' && mealRequestedSubTab?.tab === 'manage',
            onSelect: () => setMealRequestedSubTab({ tab: 'manage', nonce: nonce() }),
          });
          mealItems.push({
            id: 'reports',
            label: 'Laporan & Grafik',
            icon: FileSpreadsheet,
            active: activeTab === 'meal' && mealRequestedSubTab?.tab === 'reports',
            onSelect: () => setMealRequestedSubTab({ tab: 'reports', nonce: nonce() }),
          });
          mealItems.push({
            id: 'settings',
            label: 'Pengaturan HR',
            icon: Settings,
            active: activeTab === 'meal' && mealRequestedSubTab?.tab === 'settings',
            onSelect: () => setMealRequestedSubTab({ tab: 'settings', nonce: nonce() }),
          });
          mealItems.push({
            id: 'history',
            label: 'History',
            icon: History,
            active: activeTab === 'meal' && mealRequestedSubTab?.tab === 'history',
            onSelect: () => setMealRequestedSubTab({ tab: 'history', nonce: nonce() }),
          });
        }
      }
      if (mealItems.length > 0) map.meal = mealItems;
    }

    // MOD sub-menus
    if (canMod) {
      const modItems: NavSubItem[] = [
        {
          id: 'checklist',
          label: 'Checklist',
          icon: ClipboardCheck,
          active: activeTab === 'mod' && (modRequestedReport?.tab ?? 'checklist') === 'checklist',
          onSelect: () => setModRequestedReport({ tab: 'checklist', nonce: nonce() }),
        },
        {
          id: 'report',
          label: 'Report',
          icon: FileSpreadsheet,
          active: activeTab === 'mod' && modRequestedReport?.tab === 'report',
          onSelect: () => setModRequestedReport({ tab: 'report', nonce: nonce() }),
        },
        {
          id: 'history',
          label: 'History',
          icon: History,
          active: activeTab === 'mod' && modRequestedReport?.tab === 'history',
          onSelect: () => setModRequestedReport({ tab: 'history', nonce: nonce() }),
        },
      ];
      if (canModSettings) {
        modItems.push({
          id: 'settings',
          label: 'Pengaturan',
          icon: Settings,
          active: activeTab === 'mod' && modRequestedReport?.tab === 'settings',
          onSelect: () => setModRequestedReport({ tab: 'settings', nonce: nonce() }),
        });
      }
      map.mod = modItems;
    }

    // HK sub-menus
    if (canHk) {
      const hkItems: NavSubItem[] = [];
      if (canHkPa) {
        hkItems.push({
          id: 'pa',
          label: 'PA · Public Area',
          icon: Sparkles,
          active: activeTab === 'hk' && hkRequestedSubTab?.tab === 'pa',
          onSelect: () => setHkRequestedSubTab({ tab: 'pa', nonce: nonce() }),
        });
      }
      if (canHkRoom) {
        hkItems.push({
          id: 'room',
          label: 'Room Inspection',
          icon: ClipboardCheck,
          active: activeTab === 'hk' && hkRequestedSubTab?.tab === 'room',
          onSelect: () => setHkRequestedSubTab({ tab: 'room', nonce: nonce() }),
        });
      }
      if (canHkPa || canHkRoom) {
        hkItems.push({
          id: 'report',
          label: 'Report',
          icon: FileSpreadsheet,
          active: activeTab === 'hk' && hkRequestedSubTab?.tab === 'report',
          onSelect: () => setHkRequestedSubTab({ tab: 'report', nonce: nonce() }),
        });
      }
      if (canHkApproval) {
        hkItems.push({
          id: 'leader',
          label: 'Approval',
          icon: UserCheck,
          active: activeTab === 'hk' && hkRequestedSubTab?.tab === 'leader',
          onSelect: () => setHkRequestedSubTab({ tab: 'leader', nonce: nonce() }),
        });
      }
      if (canHkSettings) {
        hkItems.push({
          id: 'settings',
          label: 'Pengaturan',
          icon: Settings,
          active: activeTab === 'hk' && hkRequestedSubTab?.tab === 'settings',
          onSelect: () => setHkRequestedSubTab({ tab: 'settings', nonce: nonce() }),
        });
      }
      if (hkItems.length > 0) map.hk = hkItems;
    }

    // Sales sub-menus
    if (canSales) {
      map.sales = [
        {
          id: 'capture',
          label: 'Capture Kunjungan',
          icon: Camera,
          active: activeTab === 'sales' && (salesRequestedSubTab?.tab ?? 'capture') === 'capture',
          onSelect: () => setSalesRequestedSubTab({ tab: 'capture', nonce: nonce() }),
        },
        {
          id: 'history',
          label: 'Riwayat & Laporan',
          icon: FileSpreadsheet,
          active: activeTab === 'sales' && salesRequestedSubTab?.tab === 'history',
          onSelect: () => setSalesRequestedSubTab({ tab: 'history', nonce: nonce() }),
        },
      ];
    }

    // F&B sub-menus (separated permissions: FB Store vs Kitchen Store)
    if (canFinance) {
      const fbItems: typeof map.finance = [];
      if (canFbStore) {
        fbItems.push({
          id: 'fb-store',
          label: 'FB Store',
          icon: Package,
          active: activeTab === 'finance' && fbSubMenu === 'fb-store',
          onSelect: () => {
            setFbSubMenu('fb-store');
            saveFbSubMenu('fb-store');
          },
        });
      }
      if (canKitchenStore) {
        fbItems.push({
          id: 'kitchen-store',
          label: 'Kitchen Store',
          icon: Camera,
          active: activeTab === 'finance' && fbSubMenu === 'kitchen-store',
          accentClass: 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40',
          onSelect: () => {
            setFbSubMenu('kitchen-store');
            saveFbSubMenu('kitchen-store');
          },
        });
      }
      map.finance = fbItems;
    }

    // Finance sub-menus (GStore)
    if (canFinanceDept) {
      map['finance-dept'] = [
        {
          id: 'gstore',
          label: 'GStore',
          icon: Package,
          active: activeTab === 'finance-dept',
          onSelect: () => {},
        },
      ];
    }

    // HR sub-menus
    if (canHr) {
      map.hr = [
        {
          id: 'permit',
          label: 'Permit',
          icon: UserCheck,
          active: activeTab === 'hr' && (hrRequestedSubTab?.tab ?? 'permit') === 'permit',
          onSelect: () => setHrRequestedSubTab({ tab: 'permit', nonce: nonce() }),
        },
        {
          id: 'report',
          label: 'Laporan EOP',
          icon: FileSpreadsheet,
          active: activeTab === 'hr' && hrRequestedSubTab?.tab === 'report',
          onSelect: () => setHrRequestedSubTab({ tab: 'report', nonce: nonce() }),
        },
      ];
    }

    // IT sub-menus
    if (canIt) {
      const itItems: NavSubItem[] = [];
      if (canSignage) {
        itItems.push({
          id: 'signage',
          label: appT.nav.signage,
          icon: Tv,
          active: activeTab === 'it' && itRequestedSubTab?.tab === 'signage',
          onSelect: () => setItRequestedSubTab({ tab: 'signage', nonce: nonce() }),
        });
      }
      if (canDashboardTv) {
        itItems.push({
          id: 'dashboard-tv',
          label: appT.nav.dashboardTv,
          icon: Monitor,
          active: activeTab === 'it' && itRequestedSubTab?.tab === 'dashboard-tv',
          onSelect: () => setItRequestedSubTab({ tab: 'dashboard-tv', nonce: nonce() }),
        });
      }
      if (canItWifi || canItSpeedtest) {
        itItems.push({
          id: 'it-wifi',
          label: 'Wifi',
          icon: Wifi,
          active: activeTab === 'it' && itRequestedSubTab?.tab === 'it-wifi',
          onSelect: () => setItRequestedSubTab({ tab: 'it-wifi', nonce: nonce() }),
        });
      }
      if (canUsers) {
        itItems.push({
          id: 'whatsapp',
          label: 'WhatsApp',
          icon: MessageSquare,
          active: activeTab === 'it' && itRequestedSubTab?.tab === 'whatsapp',
          onSelect: () => setItRequestedSubTab({ tab: 'whatsapp', nonce: nonce() }),
        });
        itItems.push({
          id: 'users',
          label: appT.nav.users,
          icon: Users,
          badge: pendingAccessCount > 0 ? pendingAccessCount : undefined,
          active: activeTab === 'it' && itRequestedSubTab?.tab === 'users',
          onSelect: () => setItRequestedSubTab({ tab: 'users', nonce: nonce() }),
        });
        itItems.push({
          id: 'database',
          label: 'Database',
          icon: Database,
          active: activeTab === 'it' && itRequestedSubTab?.tab === 'database',
          onSelect: () => setItRequestedSubTab({ tab: 'database', nonce: nonce() }),
        });
      }
      if (itItems.length > 0) map.it = itItems;
    }

    return map;
  }, [
    activeTab,
    appT.nav.dashboardTv,
    appT.nav.signage,
    appT.nav.users,
    canDashboardTv,
    canFbStore,
    canFinance,
    canFinanceDept,
    canKitchenStore,
    canFo,
    canFoCarChecklist,
    canFoCarLog,
    canFoCard,
    canFoFuel,
    canFoOfferHandle,
    canFoSettings,
    canHk,
    canHkApproval,
    canHkPa,
    canHkRoom,
    canHkSettings,
    canHr,
    canIt,
    canItSpeedtest,
    canItWifi,
    canMeal,
    canMealCanteen,
    canMealHr,
    canMealStaff,
    canMod,
    canModSettings,
    canSales,
    canSignage,
    canUsers,
    canWorkOrder,
    fbSubMenu,
    foRequestedSubTab?.tab,
    hkRequestedSubTab?.tab,
    hrRequestedSubTab?.tab,
    itRequestedSubTab?.tab,
    mealRequestedSubTab?.tab,
    modRequestedReport?.tab,
    pendingAccessCount,
    salesRequestedSubTab?.tab,
    woRequestedSubTab?.tab,
  ]);

  const navigateToTab = useCallback(
    (nextTab: TabKey, options?: { resetHistory?: boolean }) => {
      setActiveTab(nextTab);
      saveActiveTab(nextTab);
      const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (options?.resetHistory) {
        tabHistoryRef.current = [nextTab];
        try {
          window.history.pushState(
            { astonActive: true, tab: nextTab },
            '',
            currentUrl
          );
        } catch {
          // Ignore history push errors
        }
        return;
      }
      const stack = tabHistoryRef.current;
      if (stack[stack.length - 1] !== nextTab) {
        const nextStack = [...stack, nextTab];
        tabHistoryRef.current =
          nextStack.length > 25
            ? nextStack.slice(nextStack.length - 25)
            : nextStack;
        try {
          window.history.pushState(
            { astonActive: true, tab: nextTab },
            '',
            currentUrl
          );
        } catch {
          // Ignore history push errors
        }
      }
    },
    []
  );

  const handleAppBackNavigation = useCallback((): {
    handled: boolean;
    targetForGuard: TabKey;
  } => {
    if (loginModalOpenRef.current) {
      setLoginModalOpen(false);
      return { handled: true, targetForGuard: activeTabRef.current };
    }
    if (logoMenuOpenRef.current) {
      setLogoMenuOpen(false);
      return { handled: true, targetForGuard: activeTabRef.current };
    }
    if (authMenuOpenRef.current) {
      setAuthMenuOpen(false);
      return { handled: true, targetForGuard: activeTabRef.current };
    }
    if (astonOpenRef.current) {
      setAstonOpen(false);
      return { handled: true, targetForGuard: activeTabRef.current };
    }
    if (langMenuOpenRef.current) {
      setLangMenuOpen(false);
      return { handled: true, targetForGuard: activeTabRef.current };
    }
    if (previewSlugRef.current) {
      setPreviewSlug(null);
      return { handled: true, targetForGuard: activeTabRef.current };
    }
    if (tabHistoryRef.current.length > 1) {
      const stack = [...tabHistoryRef.current];
      stack.pop();
      let nextPrev: TabKey = 'dashboard';
      while (stack.length > 0) {
        const candidate = stack[stack.length - 1];
        if (visibleNavTabsRef.current.some((t) => t.id === candidate)) {
          nextPrev = candidate;
          break;
        }
        stack.pop();
      }
      tabHistoryRef.current = stack.length > 0 ? stack : ['dashboard'];
      setActiveTab(nextPrev);
      saveActiveTab(nextPrev);
      return { handled: true, targetForGuard: nextPrev };
    }
    if (activeTabRef.current !== 'dashboard') {
      tabHistoryRef.current = ['dashboard'];
      setActiveTab('dashboard');
      saveActiveTab('dashboard');
      return { handled: true, targetForGuard: 'dashboard' };
    }
    tabHistoryRef.current = ['dashboard'];
    return { handled: false, targetForGuard: 'dashboard' };
  }, []);

  // Trap Android/browser Back button inside the app: return to previous tab or stay on Dashboard
  useEffect(() => {
    (
      window as Window & {
        __astonHandleBack?: () => boolean;
      }
    ).__astonHandleBack = () => {
      const res = handleAppBackNavigation();
      return res.handled;
    };

    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    try {
      const state = window.history.state as {
        astonGuard?: boolean;
        astonActive?: boolean;
      } | null;
      if (!state?.astonGuard && !state?.astonActive) {
        window.history.replaceState(
          { astonGuard: true, tab: 'dashboard' },
          '',
          currentUrl
        );
        window.history.pushState(
          { astonActive: true, tab: activeTabRef.current },
          '',
          currentUrl
        );
      } else if (state?.astonGuard) {
        window.history.pushState(
          { astonActive: true, tab: activeTabRef.current },
          '',
          currentUrl
        );
      }
    } catch {
      // Ignore history API errors
    }

    const handlePopState = () => {
      const urlNow = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      const { targetForGuard } = handleAppBackNavigation();

      try {
        window.history.pushState(
          { astonActive: true, tab: targetForGuard },
          '',
          urlNow
        );
      } catch {
        // Ignore history push errors
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      delete (
        window as Window & {
          __astonHandleBack?: () => boolean;
        }
      ).__astonHandleBack;
    };
  }, [handleAppBackNavigation]);

  useEffect(() => {
    if (!authInitialized) return;
    if (!visibleNavTabs.some((t) => t.id === activeTab)) {
      setActiveTab('dashboard');
      saveActiveTab('dashboard');
      tabHistoryRef.current = ['dashboard'];
    }
  }, [activeTab, authInitialized, visibleNavTabs]);

  const closeAllMenus = useCallback(() => {
    setLogoMenuOpen(false);
    setAuthMenuOpen(false);
    setLangMenuOpen(false);
    setAstonOpen(false);
  }, []);

  const handleNotificationNavigate = useCallback(
    (
      targetTab: NotificationTargetTab,
      targetSubTab?: NotificationTargetSubTab
    ) => {
      closeAllMenus();
      if (visibleNavTabs.some((t) => t.id === targetTab)) {
        navigateToTab(targetTab);
      }
      if (
        targetTab === 'it' &&
        targetSubTab &&
        (targetSubTab === 'signage' ||
          targetSubTab === 'dashboard-tv' ||
          targetSubTab === 'users')
      ) {
        setItRequestedSubTab({ tab: targetSubTab, nonce: Date.now() });
      }
      if (targetTab === 'fo' && targetSubTab === 'offer-handle') {
        setFoRequestedSubTab({ tab: 'offer-handle', nonce: Date.now() });
      }
      if (
        targetTab === 'hk' &&
        targetSubTab &&
        (targetSubTab === 'pa' ||
          targetSubTab === 'room' ||
          targetSubTab === 'leader' ||
          targetSubTab === 'report' ||
          targetSubTab === 'settings')
      ) {
        setHkRequestedSubTab({ tab: targetSubTab, nonce: Date.now() });
      }
      if (targetTab === 'finance') {
        const nextSub: FbSubMenuKey =
          targetSubTab === 'kitchen-store'
            ? canKitchenStore
              ? 'kitchen-store'
              : 'fb-store'
            : canFbStore
              ? 'fb-store'
              : 'kitchen-store';
        setFbSubMenu(nextSub);
        saveFbSubMenu(nextSub);
      }
    },
    [canFbStore, canKitchenStore, closeAllMenus, navigateToTab, visibleNavTabs]
  );

  const handleAstonNavigate = useCallback(
    (target: AstonNavTarget) => {
      if (!visibleNavTabs.some((t) => t.id === target.tab)) {
        return;
      }
      closeAllMenus();
      navigateToTab(target.tab);
      const nonce = Date.now();
      if (target.tab === 'mod') {
        const modTab: ModTabKey =
          target.subTab === 'checklist' ||
          target.subTab === 'report' ||
          target.subTab === 'history' ||
          target.subTab === 'settings'
            ? target.subTab
            : 'report';
        setModRequestedReport({ tab: modTab, date: target.date, nonce });
      } else if (target.tab === 'fo' && target.subTab) {
        const allowedFo: FoSubTab[] = [
          'fuel',
          'car-log',
          'car-checklist',
          'offer-handle',
          'card',
          'reports',
          'history',
          'settings',
          'manual',
        ];
        if (allowedFo.includes(target.subTab as FoSubTab)) {
          setFoRequestedSubTab({ tab: target.subTab as FoSubTab, nonce });
        }
      } else if (target.tab === 'hk' && target.subTab) {
        const allowedHk: HkSubTab[] = ['pa', 'room', 'leader', 'report', 'settings'];
        if (allowedHk.includes(target.subTab as HkSubTab)) {
          setHkRequestedSubTab({ tab: target.subTab as HkSubTab, nonce });
        }
      } else if (target.tab === 'it' && target.subTab) {
        const allowedIt: ItSubTab[] = [
          'signage',
          'dashboard-tv',
          'it-speedtest',
          'it-wifi',
          'whatsapp',
          'users',
          'database',
        ];
        if (allowedIt.includes(target.subTab as ItSubTab)) {
          setItRequestedSubTab({ tab: target.subTab as ItSubTab, nonce });
        }
      }
    },
    [closeAllMenus, navigateToTab, visibleNavTabs]
  );

  useEffect(() => {
    const allowedTabs = new Set<NotificationTargetTab>([
      'dashboard',
      'fo',
      'workorder',
      'meal',
      'mod',
      'hk',
      'sales',
      'hr',
      'it',
    ]);
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab') as NotificationTargetTab | null;
    const subParam = params.get('sub') as NotificationTargetSubTab | null;
    if (
      tabParam &&
      allowedTabs.has(tabParam) &&
      visibleNavTabs.some((t) => t.id === tabParam)
    ) {
      handleNotificationNavigate(tabParam, subParam || undefined);
      params.delete('tab');
      params.delete('sub');
      const nextSearch = params.toString();
      window.history.replaceState(
        { astonActive: true, tab: tabParam },
        '',
        `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`
      );
    }
  }, [handleNotificationNavigate, visibleNavTabs]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | {
            type?: string;
            targetTab?: NotificationTargetTab;
            targetSubTab?: NotificationTargetSubTab;
          }
        | undefined;
      if (data?.type === 'ASTON_OPEN_NOTIFICATION' && data.targetTab) {
        handleNotificationNavigate(data.targetTab, data.targetSubTab);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [handleNotificationNavigate]);

  const {
    current: pmsCurrent,
    isChecking: pmsChecking,
    checkNow: checkPmsNow,
  } = usePmsMonitor(5000);

  const signage = useSignageAdmin(canSignage && activeTab === 'it');

  useEffect(() => {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
      document.documentElement.lang = locale;
      document.title =
        locale === 'en'
          ? 'Aston Inn Mataram — Dashboard & Translator'
          : 'Aston Inn Mataram — Dashboard & Penerjemah';
    } catch {
      // Ignore storage quota errors
    }
  }, [locale]);

  useEffect(() => {
    if (!langMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        langMenuRef.current &&
        !langMenuRef.current.contains(e.target as Node)
      ) {
        setLangMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLangMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [langMenuOpen]);

  useEffect(() => {
    if (!logoMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        logoMenuRef.current &&
        !logoMenuRef.current.contains(e.target as Node)
      ) {
        setLogoMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLogoMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [logoMenuOpen]);

  useEffect(() => {
    if (!authMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        authMenuRef.current &&
        !authMenuRef.current.contains(e.target as Node)
      ) {
        setAuthMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAuthMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [authMenuOpen]);

  if (previewSlug && canSignage) {
    return (
      <TvSignagePlayer
        slug={previewSlug}
        onExitPreview={() => setPreviewSlug(null)}
      />
    );
  }

  const showLoginInNav = authInitialized && !signedInUser && canRequestAccess;
  const totalUnreadBadge = visibleNavTabs.reduce(
    (sum, item) => sum + (typeof item.badge === 'number' ? item.badge : 0),
    0
  );

  const showTopManual =
    activeTab === 'dashboard' || activeTab === 'request-access';

  return (
    <LocaleProvider locale={locale} setLocale={setLocale}>
      <div className="min-h-screen flex flex-col bg-[#081428] text-slate-100 overflow-x-clip pb-6 md:pb-10 print:bg-white print:text-slate-900 print:pb-0">
        {/* Top Bar: Aston Logo (Unified Menu Trigger) + Controls */}
        <header className="print:hidden sticky top-0 z-30 h-14 md:h-16 bg-[#0B1B36]/95 backdrop-blur-md border-b border-[#1E3A63] w-full">
          <div className="max-w-6xl mx-auto h-full px-2 sm:px-6 flex items-center justify-between gap-1.5 sm:gap-4 min-w-0">
            {/* Unified Aston Logo Menu Trigger */}
            <div className="relative shrink-0" ref={logoMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setLogoMenuOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      setAuthMenuOpen(false);
                      setLangMenuOpen(false);
                      setAstonOpen(false);
                    }
                    return next;
                  });
                }}
                aria-expanded={logoMenuOpen}
                aria-haspopup="menu"
                aria-label="Menu utama Aston Inn Mataram"
                className={`relative inline-flex items-center gap-1.5 sm:gap-2 p-1 pr-2 rounded-xl border transition-colors cursor-pointer ${
                  logoMenuOpen
                    ? 'bg-[#193768] border-[#D4A853]'
                    : 'bg-[#132B52]/80 border-[#254578] hover:bg-[#193768] hover:border-[#D4A853]/70'
                }`}
              >
                <span className="h-7 sm:h-8 w-[64px] min-[390px]:w-[82px] sm:w-[116px] rounded-lg bg-white overflow-hidden flex items-center justify-center shrink-0 border border-white/15">
                  <img
                    src="/assets/aistudio/images_fb1ab1e8.jpeg"
                    alt="Aston Inn Mataram"
                    className="w-full h-full object-cover object-center scale-[1.16]"
                  />
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#E7C675] transition-transform shrink-0 ${
                    logoMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
                {!logoMenuOpen && totalUnreadBadge > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D4A853] text-[#081428] text-[10px] font-bold tabular-nums inline-flex items-center justify-center leading-none border border-[#0B1B36] shadow">
                    {totalUnreadBadge > 99 ? '99+' : totalUnreadBadge}
                  </span>
                )}
              </button>

              {logoMenuOpen && (
                <div
                  role="menu"
                  aria-label={appT.nav.mainAria}
                  className="fixed sm:absolute left-2 sm:left-0 top-14 sm:top-full mt-1 sm:mt-2 w-72 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-5.5rem)] overflow-y-auto bg-[#0E2242] border border-[#254578] rounded-2xl shadow-2xl shadow-black/60 py-2 z-50"
                >
                  <div className="px-4 pb-2.5 pt-1 border-b border-[#1E3A63] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-white truncate">
                        {signedInUser
                          ? signedInUser.name || signedInUser.username || 'Aston User'
                          : 'Aston Inn Mataram'}
                      </p>
                      <p className="text-[11px] text-[#E7C675] truncate">
                        {signedInUser
                          ? signedInUser.isOwner
                            ? 'Owner · Semua Menu'
                            : 'Menu sesuai hak akses'
                          : 'Pilih menu navigasi'}
                      </p>
                    </div>
                  </div>

                  <div className="p-1.5 space-y-1">
                    {visibleNavTabs.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      const subItems = subMenusByTab[item.id];
                      if (subItems && subItems.length > 0) {
                        const expanded = expandedMenus[item.id] ?? isActive;
                        return (
                          <div key={item.id}>
                            <button
                              type="button"
                              aria-expanded={expanded}
                              onClick={() =>
                                setExpandedMenus((prev) => ({
                                  ...prev,
                                  [item.id]: !(prev[item.id] ?? isActive),
                                }))
                              }
                              className={`w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left text-xs font-semibold transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-[#132B52] border border-[#D4A853]/60 text-white'
                                  : 'border border-transparent text-slate-200 hover:bg-[#132B52]/80 hover:text-white'
                              }`}
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <Icon
                                  className={`w-4 h-4 shrink-0 ${
                                    isActive ? 'text-[#E7C675]' : 'text-slate-400'
                                  }`}
                                  aria-hidden="true"
                                />
                                <span className="truncate">{item.label}</span>
                              </span>
                              <span className="flex items-center gap-1.5 shrink-0">
                                {typeof item.badge === 'number' && item.badge > 0 && (
                                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#D4A853] text-[#081428] text-[10px] font-bold tabular-nums inline-flex items-center justify-center leading-none">
                                    {item.badge > 99 ? '99+' : item.badge}
                                  </span>
                                )}
                                <ChevronDown
                                  className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                                    expanded ? 'rotate-180' : ''
                                  }`}
                                  aria-hidden="true"
                                />
                              </span>
                            </button>
                            {expanded && (
                              <div className="mt-1 ml-3 pl-2.5 border-l border-[#254578] space-y-0.5">
                                {subItems.map((sub) => {
                                  const SubIcon = sub.icon;
                                  const activeClass =
                                    sub.accentClass ||
                                    'bg-[#D4A853]/20 text-[#E7C675] border border-[#D4A853]/40';
                                  return (
                                    <button
                                      key={sub.id}
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        sub.onSelect();
                                        navigateToTab(item.id);
                                        closeAllMenus();
                                      }}
                                      className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                                        sub.active
                                          ? activeClass
                                          : 'border border-transparent text-slate-300 hover:bg-[#132B52]/70 hover:text-white'
                                      }`}
                                    >
                                      <span className="flex items-center gap-2 min-w-0">
                                        <SubIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                        <span className="truncate">{sub.label}</span>
                                      </span>
                                      {typeof sub.badge === 'number' && sub.badge > 0 && (
                                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#D4A853] text-[#081428] text-[10px] font-bold tabular-nums inline-flex items-center justify-center leading-none shrink-0">
                                          {sub.badge > 99 ? '99+' : sub.badge}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      }
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            navigateToTab(item.id);
                            closeAllMenus();
                          }}
                          className={`w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left text-xs font-semibold transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#132B52] border border-[#D4A853]/60 text-white'
                              : 'border border-transparent text-slate-200 hover:bg-[#132B52]/80 hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                isActive ? 'text-[#E7C675]' : 'text-slate-400'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {typeof item.badge === 'number' && item.badge > 0 && (
                            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#D4A853] text-[#081428] text-[10px] font-bold tabular-nums inline-flex items-center justify-center leading-none shrink-0">
                              {item.badge > 99 ? '99+' : item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {showLoginInNav && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          closeAllMenus();
                          setLoginModalOpen(true);
                        }}
                        className="w-full min-h-[42px] mt-1 px-3 py-2 rounded-xl flex items-center gap-2.5 text-left text-xs font-bold bg-[#D4A853]/15 border border-[#D4A853]/50 text-[#E7C675] hover:bg-[#D4A853]/25 transition-colors cursor-pointer"
                      >
                        <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{appT.nav.login}</span>
                      </button>
                    )}

                    {/* Utilities moved from crowded top header: Language, Manual, Download/Install */}
                    <div className="my-1.5 border-t border-[#1E3A63]" />

                    {/* Language selector (expandable inside Aston logo menu) */}
                    <div>
                      <button
                        type="button"
                        onClick={() => setLangMenuOpen((v) => !v)}
                        aria-expanded={langMenuOpen}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left text-xs font-semibold text-slate-200 hover:bg-[#132B52]/80 hover:text-white transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Globe className="w-4 h-4 text-[#E7C675] shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {appT.nav.languageLabel}:{' '}
                            <span className="font-mono uppercase text-[#E7C675]">
                              {currentLocaleMeta.code}
                            </span>
                          </span>
                        </span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-slate-400 transition-transform shrink-0 ${
                            langMenuOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      {langMenuOpen && (
                        <div className="mt-1 ml-2 pl-2 border-l border-[#254578] space-y-0.5">
                          {SUPPORTED_LOCALES.map((loc) => {
                            const active = loc.code === locale;
                            return (
                              <button
                                key={loc.code}
                                type="button"
                                onClick={() => {
                                  setLocale(loc.code);
                                  setLangMenuOpen(false);
                                  setLogoMenuOpen(false);
                                }}
                                className={`w-full min-h-[36px] px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#132B52] font-semibold text-white'
                                    : 'text-slate-300 hover:bg-[#132B52]/70 hover:text-white'
                                }`}
                              >
                                <span className="min-w-0 truncate">
                                  <span className="font-mono text-[11px] uppercase text-[#E7C675] mr-1.5">
                                    {loc.code}
                                  </span>
                                  <span>{loc.label}</span>
                                </span>
                                {active && (
                                  <Check className="w-3.5 h-3.5 text-[#D4A853] shrink-0" aria-hidden="true" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {showTopManual && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          closeAllMenus();
                          setManualModalOpen(true);
                        }}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-left text-xs font-semibold text-slate-200 hover:bg-[#132B52]/80 hover:text-white transition-colors cursor-pointer"
                      >
                        <BookOpen className="w-4 h-4 text-[#E7C675] shrink-0" aria-hidden="true" />
                        <span>Manual</span>
                      </button>
                    )}

                    {canShowInstallMenuItem && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          closeAllMenus();
                          setInstallModalOpen(true);
                        }}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-left text-xs font-semibold text-slate-200 hover:bg-[#132B52]/80 hover:text-white transition-colors cursor-pointer"
                      >
                        {isInstallable ? (
                          <Download className="w-4 h-4 text-[#E7C675] shrink-0" aria-hidden="true" />
                        ) : (
                          <Smartphone className="w-4 h-4 text-[#E7C675] shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">
                          {isInstallable
                            ? appT.pwa.installApp
                            : isIOS
                              ? appT.pwa.installIphone
                              : appT.pwa.installPhone}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Non-Closable Aston Chat AI Button */}
            <button
              type="button"
              onClick={() => {
                setAstonOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    setLogoMenuOpen(false);
                    setAuthMenuOpen(false);
                    setLangMenuOpen(false);
                  }
                  return next;
                });
              }}
              aria-pressed={astonOpen}
              aria-label="Buka atau tutup Chat AI Aston"
              title="Aston Chat AI"
              className={`relative inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] sm:min-h-[40px] px-2 sm:px-3 py-1 sm:py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                astonOpen
                  ? 'bg-[#D4A853] border-[#E7C675] text-[#081428]'
                  : 'bg-[#132B52] border-[#254578] text-[#E7C675] hover:bg-[#193768] hover:border-[#D4A853]/70'
              }`}
            >
              <MessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">AI</span>
              <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400 border border-[#0B1B36]" />
              </span>
            </button>

            {/* Sentec PMS Signal Icon Only */}
            <PmsStatusBar
              iconOnly
              current={pmsCurrent}
              isChecking={pmsChecking}
              onRefresh={checkPmsNow}
              t={appT.pms}
            />

            {isRegisteredActiveUser && signedInUser && (
              <NotificationBell
                userKey={
                  signedInUser.username
                    ? `staff:${signedInUser.username.toLowerCase()}`
                    : `staff:${(signedInUser.email || '').toLowerCase()}`
                }
                onNavigate={handleNotificationNavigate}
                onUnreadByTabChange={(nextCounts) => {
                  setUnreadByTab((prev) => {
                    const prevKeys = Object.keys(prev) as NotificationTargetTab[];
                    const nextKeys = Object.keys(nextCounts) as NotificationTargetTab[];
                    if (
                      prevKeys.length === nextKeys.length &&
                      nextKeys.every((k) => prev[k] === nextCounts[k])
                    ) {
                      return prev;
                    }
                    return nextCounts;
                  });
                }}
              />
            )}

            {/* Signed-In Profile Button or Signed-Out Login Menu */}
            {signedInUser ? (
              <button
                type="button"
                onClick={() => {
                  closeAllMenus();
                  setLoginModalOpen(true);
                }}
                aria-label={signedInUser.name || signedInUser.username || 'Akun'}
                className="inline-flex items-center justify-center gap-1.5 min-h-[34px] min-w-[34px] sm:min-h-[40px] px-1.5 sm:px-3 py-1 sm:py-2 rounded-lg border border-[#254578] bg-[#132B52] text-xs font-semibold text-white hover:bg-[#193768] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {signedInUser.picture ? (
                  <img
                    src={signedInUser.picture}
                    alt={signedInUser.name || signedInUser.username || 'Profil'}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover shrink-0 border border-[#254578]"
                  />
                ) : (
                  <UserCheck className="w-3.5 h-3.5 text-[#E7C675] shrink-0" aria-hidden="true" />
                )}
                <span className="hidden sm:inline max-w-[110px] truncate">
                  {(signedInUser.name || signedInUser.username || 'User').split(' ')[0]}
                </span>
              </button>
            ) : (
              authInitialized && (
                <div className="relative shrink-0" ref={authMenuRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMenuOpen((prev) => {
                        const next = !prev;
                        if (next) {
                          setLogoMenuOpen(false);
                          setLangMenuOpen(false);
                          setAstonOpen(false);
                        }
                        return next;
                      });
                    }}
                    aria-expanded={authMenuOpen}
                    aria-haspopup="menu"
                    aria-label={appT.nav.login}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] sm:min-h-[40px] px-2.5 sm:px-3 py-1 sm:py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      authMenuOpen
                        ? 'bg-[#D4A853] border-[#E7C675] text-[#081428]'
                        : 'bg-[#132B52] border-[#D4A853]/60 text-[#E7C675] hover:bg-[#193768] hover:border-[#D4A853]'
                    }`}
                  >
                    <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                    <span>{appT.nav.login}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform shrink-0 ${
                        authMenuOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {authMenuOpen && (
                    <div
                      role="menu"
                      aria-label={appT.nav.login}
                      className="absolute right-0 top-full mt-2 w-52 max-w-[calc(100vw-1rem)] bg-[#0E2242] border border-[#254578] rounded-xl shadow-2xl shadow-black/60 p-1.5 z-50 space-y-1"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          closeAllMenus();
                          setLoginModalOpen(true);
                        }}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg flex items-center gap-2.5 text-left text-xs font-bold bg-[#D4A853]/15 border border-[#D4A853]/50 text-[#E7C675] hover:bg-[#D4A853]/25 transition-colors cursor-pointer"
                      >
                        <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{appT.nav.login}</span>
                      </button>

                      {canRequestAccess && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            closeAllMenus();
                            navigateToTab('request-access');
                          }}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg flex items-center gap-2.5 text-left text-xs font-semibold border border-transparent text-slate-200 hover:bg-[#132B52] hover:text-white transition-colors cursor-pointer"
                        >
                          <UserPlus className="w-4 h-4 text-[#E7C675] shrink-0" aria-hidden="true" />
                          <span>{appT.nav.requestAccess}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 pt-4 sm:pt-7 space-y-5 sm:space-y-6">
        {!(pendingQrGStore && isRegisteredActiveUser) && activeTab === 'dashboard' && (
          <DashboardOverview
            t={appT}
            locale={locale}
            requestedTool={dashboardRequestedTool}
            onToolChange={(tool) =>
              setDashboardRequestedTool({ tool, nonce: Date.now() })
            }
          />
        )}

        {!(pendingQrGStore && isRegisteredActiveUser) && activeTab === 'request-access' && canRequestAccess && (
          <RequestAccessPanel
            onBackToLogin={() => setLoginModalOpen(true)}
          />
        )}

        {!(pendingQrGStore && isRegisteredActiveUser) && activeTab === 'fo' && canFo && (
          <FoWorkspace
            user={signedInUser}
            locale={locale}
            requestedSubTab={foRequestedSubTab}
          />
        )}

        {!(pendingQrGStore && isRegisteredActiveUser) && activeTab === 'workorder' && canWorkOrder && (
          <WorkOrderWorkspace
            user={signedInUser}
            locale={locale}
            requestedSubTab={woRequestedSubTab}
          />
        )}

        {!(pendingQrGStore && isRegisteredActiveUser) && activeTab === 'meal' && canMeal && (
          <MealWorkspace
            user={signedInUser}
            locale={locale}
            requestedSubTab={mealRequestedSubTab}
          />
        )}

        {!(pendingQrGStore && isRegisteredActiveUser) && activeTab === 'mod' && canMod && (
          <ModWorkspace
            user={signedInUser}
            locale={locale}
            requestedReport={modRequestedReport}
          />
        )}

        {!(pendingQrGStore && isRegisteredActiveUser) && activeTab === 'hk' && canHk && (
          <HkWorkspace
            user={signedInUser}
            locale={locale}
            requestedSubTab={hkRequestedSubTab}
          />
        )}

        {!(pendingQrGStore && isRegisteredActiveUser) && activeTab === 'sales' && canSales && (
          <SalesWorkspace
            user={signedInUser}
            locale={locale}
            requestedSubTab={salesRequestedSubTab}
          />
        )}

        {!(pendingQrGStore && isRegisteredActiveUser) && activeTab === 'finance' && canFinance && (
          ((fbSubMenu === 'kitchen-store' && canKitchenStore) || !canFbStore) ? (
            <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-4 pb-8">
              <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shrink-0">
                    <Camera className="w-5 h-5 text-emerald-300" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                      F&amp;B · Kitchen Store
                    </h1>
                    <p className="text-xs text-slate-300">
                      Labeling bumbu &amp; bahan makanan dengan scan foto otomatis &amp; reminder H-7 expired
                    </p>
                  </div>
                </div>
              </div>
              <KitchenStorePanel />
            </div>
          ) : (
            <FinanceWorkspace
              user={signedInUser}
              locale={locale}
            />
          )
        )}

        {pendingQrGStore && isRegisteredActiveUser && (
          <GStorePanel
            canIn={canGStoreIn}
            canOut={canGStoreOut}
            canAdjust={canGStoreAdjust}
            qrCheckoutMode
            userName={signedInUser?.name}
            userDept={signedInUser?.department}
            onExitQrMode={() => {
              setPendingQrGStore(false);
              try {
                sessionStorage.removeItem(PENDING_QR_GSTORE_SESSION_KEY);
                const url = new URL(window.location.href);
                if (url.searchParams.has('qr')) {
                  url.searchParams.delete('qr');
                  window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
                }
              } catch {
                // Ignore
              }
              navigateToTab('dashboard', { resetHistory: true });
            }}
          />
        )}

        {!(pendingQrGStore && isRegisteredActiveUser) && activeTab === 'finance-dept' && canFinanceDept && (
          <GStorePanel
            canIn={canGStoreIn}
            canOut={canGStoreOut}
            canAdjust={canGStoreAdjust}
            userName={signedInUser?.name}
            userDept={signedInUser?.department}
          />
        )}

        {!(pendingQrGStore && isRegisteredActiveUser) && activeTab === 'hr' && canHr && (
          <HrWorkspace
            user={signedInUser}
            requestedSubTab={hrRequestedSubTab}
          />
        )}

        {!(pendingQrGStore && isRegisteredActiveUser) && activeTab === 'it' && canIt && (
          <ItWorkspace
            canSignage={canSignage}
            canDashboardTv={canDashboardTv}
            canItSpeedtest={canItSpeedtest}
            canItWifi={canItWifi}
            canUsers={canUsers}
            signage={signage}
            onPreviewScreen={(slug) => setPreviewSlug(slug)}
            appT={appT}
            locale={locale}
            onChangeLocale={setLocale}
            currentUserEmail={signedInUser?.email}
            onUsersChanged={() => void refreshAuthSession()}
            pendingAccessCount={pendingAccessCount}
            requestedSubTab={itRequestedSubTab}
          />
        )}

        {!(pendingQrGStore && isRegisteredActiveUser) && activeTab === 'arcade' && isRegisteredActiveUser && (
          <BreakArcadeWorkspace
            isAdmin={canUsers}
            initialRoom={pendingArcadeInviteRoom}
            onInitialRoomConsumed={() => setPendingArcadeInviteRoom(null)}
          />
        )}
      </main>

      <LoginModal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        session={authSession}
        onSessionChange={(next) => {
          setAuthSession(next);
          setAuthInitialized(true);
        }}
        onLoginSuccess={() => {
          if (!pendingQrGStore) {
            navigateToTab('dashboard', { resetHistory: true });
          }
          setLogoMenuOpen(false);
          setLangMenuOpen(false);
          setFloatingBubbleVisible(true);
          setAstonOpen(false);
        }}
        onOpenRequestAccess={() => {
          navigateToTab('request-access');
          closeAllMenus();
        }}
      />

      <AstonAssistantWidget
        user={signedInUser}
        isAuthenticated={Boolean(authSession?.authenticated)}
        onNavigate={handleAstonNavigate}
        onOpenLogin={() => {
          closeAllMenus();
          setLoginModalOpen(true);
        }}
        open={astonOpen}
        onOpenChange={(next) => {
          setAstonOpen(next);
          if (next) {
            setLogoMenuOpen(false);
            setLangMenuOpen(false);
          }
        }}
        floatingBubbleVisible={floatingBubbleVisible}
        onFloatingBubbleVisibleChange={setFloatingBubbleVisible}
      />

      <OfflineIndicator message={appT.pwa.offlineNotice} />

      <FeatureManualButton
        feature="dashboard"
        locale={locale}
        hideTrigger
        open={manualModalOpen}
        onOpenChange={setManualModalOpen}
      />

      <PWAInstallButton
        labels={appT.pwa}
        hideTrigger
        open={installModalOpen}
        onOpenChange={setInstallModalOpen}
      />

      {isRegisteredActiveUser && signedInUser && (
        <AppUpdatesModal
          userKey={
            signedInUser.username
              ? `staff:${signedInUser.username.toLowerCase()}`
              : `staff:${(signedInUser.email || '').toLowerCase()}`
          }
        />
      )}

      <ArcadeInviteToast
        enabled={isRegisteredActiveUser}
        onAcceptRoom={(room) => {
          setPendingArcadeInviteRoom(room);
          closeAllMenus();
          navigateToTab('arcade');
        }}
      />
      </div>
    </LocaleProvider>
  );
}

export default function App() {
  const tvSlug = getTvSlugFromPath();
  if (tvSlug) {
    return (
      <ErrorBoundary>
        <TvSignagePlayer slug={tvSlug} />
      </ErrorBoundary>
    );
  }
  if (isTvKioskPath()) {
    return (
      <ErrorBoundary>
        <TvKioskClient />
      </ErrorBoundary>
    );
  }
  return (
    <ErrorBoundary>
      <AdminApp />
    </ErrorBoundary>
  );
}
