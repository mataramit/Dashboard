import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Check,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Globe,
  LayoutDashboard,
  LogIn,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  Utensils,
  Wrench,
} from 'lucide-react';
import { RemoteDeskProvider } from './aston-remote/context/RemoteDeskContext';
import { AstonAssistantWidget } from './components/aston/AstonAssistantWidget';
import { DashboardOverview } from './components/DashboardOverview';
import { TvKioskClient } from './components/displaygrid/TvKioskClient';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FeatureManualButton } from './components/FeatureManualButton';
import { FoWorkspace, type FoSubTab } from './components/fo/FoWorkspace';
import { HkWorkspace, type HkSubTab } from './components/hk/HkWorkspace';
import { ItWorkspace, type ItSubTab } from './components/it/ItWorkspace';
import { LoginModal } from './components/LoginModal';
import { MealWorkspace } from './components/meal/MealWorkspace';
import { ModWorkspace, type ModTabKey } from './components/mod/ModWorkspace';
import { NotificationBell } from './components/NotificationBell';
import { PmsStatusBar } from './components/PmsStatusBar';
import {
  OfflineIndicator,
  PWAInstallButton,
} from './components/PWAInstallButton';
import { RequestAccessPanel } from './components/RequestAccessPanel';
import { SalesWorkspace } from './components/sales/SalesWorkspace';
import { TvSignagePlayer } from './components/TvSignagePlayer';
import { WorkOrderWorkspace } from './components/workorder/WorkOrderWorkspace';
import { usePmsMonitor } from './hooks/usePmsMonitor';
import { useSignageAdmin } from './hooks/useSignageAdmin';
import { appTranslations } from './i18n/appTranslations';
import { SUPPORTED_LOCALES } from './i18n/translations';
import {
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
  | 'it'
  | 'request-access';

const LOCALE_STORAGE_KEY = 'aston_ui_locale_v1';
const ACTIVE_TAB_SESSION_KEY = 'aston_active_tab_v1';

const ALL_TAB_KEYS: readonly TabKey[] = [
  'dashboard',
  'fo',
  'workorder',
  'meal',
  'mod',
  'hk',
  'sales',
  'it',
  'request-access',
];

function loadSavedTab(): TabKey {
  try {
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
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [authSession, setAuthSession] = useState<SessionStatusResponse | null>(
    null
  );
  const [authInitialized, setAuthInitialized] = useState(false);
  const [wsAuthToken, setWsAuthToken] = useState<string | null>(() =>
    getInMemoryAuthToken()
  );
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
  const [unreadByTab, setUnreadByTab] = useState<
    Partial<Record<NotificationTargetTab, number>>
  >({});
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const tabHistoryRef = useRef<TabKey[]>([activeTab]);
  const activeTabRef = useRef<TabKey>(activeTab);
  activeTabRef.current = activeTab;
  const loginModalOpenRef = useRef<boolean>(loginModalOpen);
  loginModalOpenRef.current = loginModalOpen;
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
      setWsAuthToken(getInMemoryAuthToken());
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
        setWsAuthToken(getInMemoryAuthToken());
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
  const canFo =
    hasMenuAccess('fo') ||
    hasMenuAccess('fo-fuel') ||
    hasMenuAccess('fo-car-log') ||
    hasMenuAccess('fo-car-checklist') ||
    hasMenuAccess('fo-offer-handle') ||
    hasMenuAccess('fo-settings');
  const canWorkOrder = hasMenuAccess('workorder');
  const canMeal =
    hasMenuAccess('meal') ||
    hasMenuAccess('meal-canteen') ||
    hasMenuAccess('meal-hr');
  const canMod =
    hasMenuAccess('mod') || hasMenuAccess('mod-settings');
  const canHk =
    hasMenuAccess('hk-pa') ||
    hasMenuAccess('hk-leader') ||
    hasMenuAccess('hk-settings');
  const canSales =
    hasMenuAccess('sales-call') || hasMenuAccess('sales-admin');
  const canItSpeedtest = hasMenuAccess('it-speedtest');
  const canItWifi = hasMenuAccess('it-wifi');
  const canRemote = hasMenuAccess('remote');
  const canUsers = hasMenuAccess('users');
  const canIt =
    canSignage ||
    canDashboardTv ||
    canItSpeedtest ||
    canItWifi ||
    canRemote ||
    canUsers;
  const signedInUser = authSession?.authenticated ? authSession.user : null;
  const isRegisteredActiveUser = Boolean(
    signedInUser?.isRegistered && signedInUser?.isActive
  );
  const canRequestAccess =
    !signedInUser || !signedInUser.isRegistered || !signedInUser.isActive;
  const pendingAccessCount = authSession?.pendingAccessRequestsCount ?? 0;

  useEffect(() => {
    if (!isRegisteredActiveUser) {
      setUnreadByTab({});
    }
  }, [isRegisteredActiveUser]);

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
        label: appT.nav.dashboard,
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
    appT.nav.fo,
    appT.nav.hk,
    appT.nav.it,
    appT.nav.meal,
    appT.nav.mod,
    appT.nav.requestAccess,
    appT.nav.sales,
    appT.nav.workorder,
    canFo,
    canHk,
    canIt,
    canMeal,
    canMod,
    canRequestAccess,
    canSales,
    canUsers,
    canWorkOrder,
    pendingAccessCount,
    unreadByTab,
  ]);

  const visibleNavTabsRef = useRef(visibleNavTabs);
  visibleNavTabsRef.current = visibleNavTabs;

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

  const handleNotificationNavigate = useCallback(
    (
      targetTab: NotificationTargetTab,
      targetSubTab?: NotificationTargetSubTab
    ) => {
      if (visibleNavTabs.some((t) => t.id === targetTab)) {
        navigateToTab(targetTab);
      }
      if (
        targetTab === 'it' &&
        targetSubTab &&
        (targetSubTab === 'signage' ||
          targetSubTab === 'dashboard-tv' ||
          targetSubTab === 'remote' ||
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
          targetSubTab === 'leader' ||
          targetSubTab === 'report' ||
          targetSubTab === 'settings')
      ) {
        setHkRequestedSubTab({ tab: targetSubTab, nonce: Date.now() });
      }
    },
    [navigateToTab, visibleNavTabs]
  );

  const handleAstonNavigate = useCallback(
    (target: AstonNavTarget) => {
      if (!visibleNavTabs.some((t) => t.id === target.tab)) {
        return;
      }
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
          'reports',
          'history',
          'settings',
          'manual',
        ];
        if (allowedFo.includes(target.subTab as FoSubTab)) {
          setFoRequestedSubTab({ tab: target.subTab as FoSubTab, nonce });
        }
      } else if (target.tab === 'hk' && target.subTab) {
        const allowedHk: HkSubTab[] = ['pa', 'leader', 'report', 'settings'];
        if (allowedHk.includes(target.subTab as HkSubTab)) {
          setHkRequestedSubTab({ tab: target.subTab as HkSubTab, nonce });
        }
      } else if (target.tab === 'it' && target.subTab) {
        const allowedIt: ItSubTab[] = [
          'signage',
          'dashboard-tv',
          'it-speedtest',
          'it-wifi',
          'remote',
          'users',
        ];
        if (allowedIt.includes(target.subTab as ItSubTab)) {
          setItRequestedSubTab({ tab: target.subTab as ItSubTab, nonce });
        }
      }
    },
    [navigateToTab, visibleNavTabs]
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

  const signage = useSignageAdmin(canSignage);

  useEffect(() => {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
      document.documentElement.lang = locale;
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

  if (previewSlug && canSignage) {
    return (
      <TvSignagePlayer
        slug={previewSlug}
        onExitPreview={() => setPreviewSlug(null)}
      />
    );
  }

  const isRemoteAdmin = Boolean(
    signedInUser?.isRegistered &&
      signedInUser?.isActive &&
      (signedInUser.isOwner ||
        (signedInUser.permissions.includes('users') &&
          signedInUser.permissions.includes('remote')))
  );
  const showLoginInNav = authInitialized && !signedInUser && canRequestAccess;
  const mobileNavCount = visibleNavTabs.length + (showLoginInNav ? 1 : 0);
  const showMobileNav = mobileNavCount > 1;
  const mobileGridClass =
    mobileNavCount === 2
      ? 'grid-cols-2'
      : mobileNavCount === 3
        ? 'grid-cols-3'
        : mobileNavCount === 4
          ? 'grid-cols-4'
          : mobileNavCount === 5
            ? 'grid-cols-5'
            : mobileNavCount === 6
              ? 'grid-cols-6'
              : 'grid-cols-7';

  const showTopManual =
    activeTab === 'dashboard' || activeTab === 'request-access';

  return (
    <RemoteDeskProvider
      authToken={wsAuthToken}
      isRemoteAuthorized={canRemote}
      isRemoteAdmin={isRemoteAdmin}
    >
      <div
        className={`min-h-screen flex flex-col bg-[#081428] text-slate-100 overflow-x-clip print:bg-white print:text-slate-900 print:pb-0 ${
          showMobileNav ? 'pb-24 md:pb-10' : 'pb-6 md:pb-10'
        }`}
      >
        {/* Top Bar: Aston Logo + Permission-Filtered Desktop Nav + Controls (Mobile-Safe Width) */}
        <header className="print:hidden sticky top-0 z-30 h-14 md:h-16 bg-[#0B1B36]/95 backdrop-blur-md border-b border-[#1E3A63] w-full">
          <div className="max-w-6xl mx-auto h-full px-2 sm:px-6 flex items-center justify-between gap-1.5 sm:gap-4 min-w-0">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                navigateToTab('dashboard');
              }}
              aria-label="Aston Inn Mataram - Dashboard"
              className="h-8 sm:h-9 w-[66px] min-[390px]:w-[88px] sm:w-[126px] rounded-lg bg-white overflow-hidden flex items-center justify-center shrink-0 border border-white/15"
            >
              <img
                src="/assets/aistudio/images_fb1ab1e8.jpeg"
                alt="Aston Inn Mataram"
                className="w-full h-full object-cover object-center scale-[1.16]"
              />
            </a>

          <nav
            aria-label={appT.nav.mainAria}
            className="hidden md:flex items-center gap-2.5 lg:gap-3.5 text-xs lg:text-sm font-medium overflow-x-auto max-w-[54vw] [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
          >
            {visibleNavTabs.map((item) => (
              <Fragment key={item.id}>
                {showLoginInNav && item.id === 'request-access' && (
                  <button
                    type="button"
                    onClick={() => setLoginModalOpen(true)}
                    className="py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 border-transparent text-[#E7C675] hover:text-white inline-flex items-center gap-1.5"
                  >
                    <LogIn className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{appT.nav.login}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigateToTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 inline-flex items-center gap-1.5 ${
                    activeTab === item.id
                      ? 'border-[#D4A853] text-white'
                      : 'border-transparent text-slate-300 hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#D4A853] text-[#081428] text-[10px] font-bold tabular-nums inline-flex items-center justify-center leading-none">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </button>
              </Fragment>
            ))}
          </nav>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Global Dashboard Language Menu */}
            <div className="relative" ref={langMenuRef}>
              <button
                type="button"
                onClick={() => setLangMenuOpen((v) => !v)}
                aria-expanded={langMenuOpen}
                aria-haspopup="listbox"
                aria-label={appT.nav.selectLanguage}
                className="inline-flex items-center gap-1 sm:gap-1.5 min-h-[34px] sm:min-h-[40px] px-1.5 sm:px-3 py-1 sm:py-2 rounded-lg border border-[#254578] bg-[#132B52] text-xs font-medium text-slate-100 hover:bg-[#193768] transition-colors whitespace-nowrap shrink-0"
              >
                <Globe className="w-3.5 h-3.5 text-[#E7C675] shrink-0" aria-hidden="true" />
                <span className="font-mono uppercase">{currentLocaleMeta.code}</span>
                <span className="hidden lg:inline text-slate-300">
                  · {currentLocaleMeta.label.split(' ')[0]}
                </span>
                <ChevronDown
                  className={`hidden min-[390px]:inline w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400 transition-transform shrink-0 ${
                    langMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {langMenuOpen && (
                <div
                  role="listbox"
                  aria-label={appT.nav.languageLabel}
                  className="absolute right-0 top-full mt-2 w-56 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto bg-[#0E2242] border border-[#254578] rounded-2xl shadow-2xl py-1.5 z-50"
                >
                  <div className="px-3.5 py-2 border-b border-[#1E3A63] text-[11px] font-semibold text-slate-400">
                    {appT.nav.languageLabel}
                  </div>
                  {SUPPORTED_LOCALES.map((loc) => {
                    const active = loc.code === locale;
                    return (
                      <button
                        key={loc.code}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setLocale(loc.code);
                          setLangMenuOpen(false);
                        }}
                        className={`w-full min-h-[42px] px-3.5 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors ${
                          active
                            ? 'bg-[#132B52] font-semibold text-white'
                            : 'text-slate-300 hover:bg-[#132B52]/70 hover:text-white'
                        }`}
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-mono text-[11px] uppercase text-[#E7C675] mr-2">
                            {loc.code}
                          </span>
                          <span>{loc.label}</span>
                        </div>
                        {active && (
                          <Check className="w-4 h-4 text-[#D4A853] shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <PWAInstallButton labels={appT.pwa} />

            {/* Sentec PMS Signal Icon Only */}
            <PmsStatusBar
              iconOnly
              current={pmsCurrent}
              isChecking={pmsChecking}
              onRefresh={checkPmsNow}
              t={appT.pms}
            />

            {/* Manual Button in Top Header (Dashboard / Request Access view) */}
            {showTopManual && (
              <FeatureManualButton
                feature="dashboard"
                locale={locale}
                compactMobile
                className="!min-h-[34px] !min-w-[34px] sm:!min-h-[40px] !px-1.5 sm:!px-3 !rounded-lg"
              />
            )}

            {isRegisteredActiveUser && signedInUser && (
              <NotificationBell
                userKey={
                  signedInUser.username
                    ? `staff:${signedInUser.username.toLowerCase()}`
                    : `staff:${(signedInUser.email || '').toLowerCase()}`
                }
                onNavigate={handleNotificationNavigate}
                onUnreadByTabChange={setUnreadByTab}
              />
            )}

            {/* Signed-In Profile Button (Logged-out Login moved to bottom bar between Dashboard & Request Access) */}
            {signedInUser && (
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                aria-label={signedInUser.name || signedInUser.username || 'Akun'}
                className="inline-flex items-center justify-center gap-1.5 min-h-[34px] min-w-[34px] sm:min-h-[40px] px-1.5 sm:px-3 py-1 sm:py-2 rounded-lg border border-[#254578] bg-[#132B52] text-xs font-semibold text-white hover:bg-[#193768] transition-colors whitespace-nowrap shrink-0"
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
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 pt-4 sm:pt-7 space-y-5 sm:space-y-6">
        {activeTab === 'dashboard' && (
          <DashboardOverview t={appT} locale={locale} />
        )}

        {activeTab === 'request-access' && canRequestAccess && (
          <RequestAccessPanel
            onBackToLogin={() => setLoginModalOpen(true)}
          />
        )}

        {activeTab === 'fo' && canFo && (
          <FoWorkspace
            user={signedInUser}
            locale={locale}
            requestedSubTab={foRequestedSubTab}
          />
        )}

        {activeTab === 'workorder' && canWorkOrder && (
          <WorkOrderWorkspace
            user={signedInUser}
            locale={locale}
          />
        )}

        {activeTab === 'meal' && canMeal && (
          <MealWorkspace
            user={signedInUser}
            locale={locale}
          />
        )}

        {activeTab === 'mod' && canMod && (
          <ModWorkspace
            user={signedInUser}
            locale={locale}
            requestedReport={modRequestedReport}
          />
        )}

        {activeTab === 'hk' && canHk && (
          <HkWorkspace
            user={signedInUser}
            locale={locale}
            requestedSubTab={hkRequestedSubTab}
          />
        )}

        {activeTab === 'sales' && canSales && (
          <SalesWorkspace
            user={signedInUser}
            locale={locale}
          />
        )}

        {activeTab === 'it' && canIt && (
          <ItWorkspace
            canSignage={canSignage}
            canDashboardTv={canDashboardTv}
            canItSpeedtest={canItSpeedtest}
            canItWifi={canItWifi}
            canRemote={canRemote}
            canUsers={canUsers}
            signage={signage}
            onPreviewScreen={(slug) => setPreviewSlug(slug)}
            appT={appT}
            locale={locale}
            onChangeLocale={setLocale}
            onNavigateDashboard={() => navigateToTab('dashboard')}
            currentUserEmail={signedInUser?.email}
            onUsersChanged={() => void refreshAuthSession()}
            pendingAccessCount={pendingAccessCount}
            requestedSubTab={itRequestedSubTab}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      {showMobileNav && (
        <nav
          aria-label={appT.nav.mobileAria}
          className="print:hidden md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0B1B36]/95 backdrop-blur-md border-t border-[#1E3A63] pb-safe"
        >
          <div
            className={
              mobileNavCount > 6
                ? 'flex items-center overflow-x-auto h-14 px-1'
                : `grid ${mobileGridClass} h-14 items-center`
            }
          >
            {visibleNavTabs.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <Fragment key={item.id}>
                  {showLoginInNav && item.id === 'request-access' && (
                    <button
                      type="button"
                      onClick={() => setLoginModalOpen(true)}
                      className="relative flex flex-col items-center justify-center h-full transition-colors text-[#E7C675] hover:text-white"
                    >
                      <LogIn className="w-5 h-5" aria-hidden="true" />
                      <span className="text-[10px] mt-0.5 leading-none truncate max-w-full px-1 font-semibold">
                        {appT.nav.login}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigateToTab(item.id)}
                    className={`relative flex flex-col items-center justify-center h-full min-w-0 py-0.5 transition-colors ${
                      mobileNavCount > 6 ? 'min-w-[60px] flex-1 shrink-0 px-1' : 'px-0.5'
                    } ${
                      isActive ? 'text-[#E7C675] font-semibold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="relative overflow-visible">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#D4A853] text-[#081428] text-[9px] font-bold tabular-nums inline-flex items-center justify-center leading-none border border-[#0B1B36]">
                          {item.badge > 99 ? '99+' : item.badge}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] mt-0.5 leading-none truncate max-w-full px-0.5">
                      {item.label}
                    </span>
                  </button>
                </Fragment>
              );
            })}
          </div>
        </nav>
      )}

      <LoginModal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        session={authSession}
        onSessionChange={(next) => {
          setWsAuthToken(getInMemoryAuthToken());
          setAuthSession(next);
          setAuthInitialized(true);
        }}
        onLoginSuccess={() => {
          navigateToTab('dashboard', { resetHistory: true });
        }}
        onOpenRequestAccess={() => navigateToTab('request-access')}
      />

      <AstonAssistantWidget
        user={signedInUser}
        isAuthenticated={Boolean(authSession?.authenticated)}
        onNavigate={handleAstonNavigate}
        onOpenLogin={() => setLoginModalOpen(true)}
      />

      <OfflineIndicator message={appT.pwa.offlineNotice} />
      </div>
    </RemoteDeskProvider>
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
