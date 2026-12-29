import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Briefcase,
  CheckCheck,
  ClipboardCheck,
  ClipboardList,
  Loader2,
  Monitor,
  RefreshCw,
  Smartphone,
  Sparkles,
  UserPlus,
  Utensils,
  Volume2,
  Wrench,
} from 'lucide-react';
import {
  fetchUserNotifications,
  fetchVapidPublicKey,
  markUserNotificationsRead,
  registerPushSubscription,
  sendTestPushNotification,
  uint8ArrayToBase64Url,
  unregisterPushSubscription,
  urlBase64ToUint8Array,
  verifyPushEndpoint,
  type NotificationCategory,
  type NotificationSeverity,
  type NotificationTargetSubTab,
  type NotificationTargetTab,
  type UserNotificationItem,
} from '../services/authClient';

interface NotificationBellProps {
  userKey: string;
  onNavigate: (
    targetTab: NotificationTargetTab,
    targetSubTab?: NotificationTargetSubTab
  ) => void;
  onUnreadByTabChange?: (
    counts: Partial<Record<NotificationTargetTab, number>>
  ) => void;
}

type FilterMode = 'all' | 'unread';

interface AndroidNotificationBridge {
  isNotificationSupported?: () => boolean;
  hasNotificationPermission?: () => boolean;
  isNotificationsEnabled?: () => boolean;
  isBatteryOptimizationIgnored?: () => boolean;
  requestNotificationPermission?: () => void;
  openNotificationSettings?: () => void;
  requestBatteryOptimizationExemption?: () => void;
  setNotificationsEnabled?: (enabled: boolean) => void;
  syncSeenNotificationIds?: (idsJson: string) => void;
  showNativeNotification?: (
    id: string,
    title: string,
    message: string,
    targetTab: string,
    targetSubTab: string,
    severity: string
  ) => boolean;
}

function getAndroidBridge(): AndroidNotificationBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (
    window as Window & { AstonAndroidWifi?: AndroidNotificationBridge }
  ).AstonAndroidWifi;
  return bridge ?? null;
}

function playNotificationChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    const now = ctx.currentTime;
    const notes = [880, 1174.66]; // A5 -> D6 chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.25);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 900);
  } catch {
    // Browser autoplay or audio restriction
  }
}

async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing?.active) return existing;

    return await new Promise<ServiceWorkerRegistration | null>((resolve) => {
      const timer = window.setTimeout(() => resolve(existing ?? null), 4500);
      navigator.serviceWorker.ready
        .then((reg) => {
          window.clearTimeout(timer);
          resolve(reg);
        })
        .catch(() => {
          window.clearTimeout(timer);
          resolve(existing ?? null);
        });
    });
  } catch {
    return null;
  }
}

function subscriptionKeyMatchesServer(
  sub: PushSubscription,
  serverVapidPublicKey: string
): boolean {
  if (!serverVapidPublicKey) return true;
  const appServerKey = sub.options?.applicationServerKey;
  if (!appServerKey) return true;
  try {
    const currentKey = uint8ArrayToBase64Url(new Uint8Array(appServerKey));
    return currentKey === serverVapidPublicKey;
  } catch {
    return true;
  }
}

function detectIosNonStandalone(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const isIOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIOS) return false;
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return !standalone;
}

function formatNotificationTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  try {
    return new Date(ms).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function getCategoryIcon(category: NotificationCategory) {
  switch (category) {
    case 'access_request':
      return UserPlus;
    case 'work_order':
      return Wrench;
    case 'fo_offer':
      return ClipboardList;
    case 'meal_feedback':
      return Utensils;
    case 'mod_report':
      return ClipboardCheck;
    case 'hk_pa':
      return Sparkles;
    case 'sales_call':
      return Briefcase;
    case 'tv_alert':
      return Monitor;
  }
}

function getCategoryStyle(
  category: NotificationCategory,
  severity: NotificationSeverity
): string {
  if (severity === 'urgent') {
    return 'bg-red-500/15 text-red-300 border-red-400/35';
  }
  if (severity === 'warning') {
    return 'bg-amber-500/15 text-amber-300 border-amber-400/35';
  }
  switch (category) {
    case 'meal_feedback':
    case 'mod_report':
    case 'hk_pa':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35';
    default:
      return 'bg-[#132B52] text-[#E7C675] border-[#254578]';
  }
}

function getCategoryLabel(category: NotificationCategory): string {
  switch (category) {
    case 'access_request':
      return 'Akses Pengguna';
    case 'work_order':
      return 'WO';
    case 'fo_offer':
      return 'FO Offer Handle';
    case 'meal_feedback':
      return 'Meal & Kantin';
    case 'mod_report':
      return 'Inspeksi MOD';
    case 'hk_pa':
      return 'HK · Public Area';
    case 'sales_call':
      return 'Sales · Sales Call';
    case 'tv_alert':
      return 'TV Armada';
  }
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  userKey,
  onNavigate,
  onUnreadByTabChange,
}) => {
  const [open, setOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [items, setItems] = useState<UserNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busyMarkAll, setBusyMarkAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hasLoadedOnceRef = useRef(false);
  const prevUnreadRef = useRef(0);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const itemsLengthRef = useRef(0);
  const onNavigateRef = useRef(onNavigate);
  const onUnreadByTabChangeRef = useRef(onUnreadByTabChange);
  const lastPublishedCountsKeyRef = useRef('');
  const lastFocusCheckRef = useRef(0);
  const lastPushVerifyRef = useRef(0);

  onNavigateRef.current = onNavigate;
  onUnreadByTabChangeRef.current = onUnreadByTabChange;
  itemsLengthRef.current = items.length;

  // Native Android APK bridge vs Web Push support
  const androidBridge = useMemo(() => getAndroidBridge(), []);
  const isNativeApk = Boolean(androidBridge);
  const hasNativeNotifSupport = Boolean(
    androidBridge &&
      typeof androidBridge.isNotificationSupported === 'function' &&
      androidBridge.isNotificationSupported()
  );

  // Mobile Push state
  const isPushSupported =
    !hasNativeNotifSupport &&
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;
  const iosNeedsInstall = useMemo(
    () => !isNativeApk && detectIosNonStandalone(),
    [isNativeApk]
  );
  const [nativePermissionOk, setNativePermissionOk] = useState(false);
  const [nativeEnabled, setNativeEnabled] = useState(false);
  const [nativeBatteryOk, setNativeBatteryOk] = useState(true);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission>(
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'default'
  );
  const [pushBusy, setPushBusy] = useState(false);
  const [pushTesting, setPushTesting] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const publishUnreadCounts = useCallback(
    (list: UserNotificationItem[]) => {
      const cb = onUnreadByTabChangeRef.current;
      if (!cb) return;
      const counts: Partial<Record<NotificationTargetTab, number>> = {};
      for (const item of list) {
        if (item.isRead) continue;
        counts[item.targetTab] = (counts[item.targetTab] ?? 0) + 1;
      }
      const key = Object.keys(counts)
        .sort()
        .map((k) => `${k}:${counts[k as NotificationTargetTab] ?? 0}`)
        .join('|');
      if (key === lastPublishedCountsKeyRef.current) return;
      lastPublishedCountsKeyRef.current = key;
      cb(counts);
    },
    []
  );

  const syncNativeStatus = useCallback(() => {
    if (!hasNativeNotifSupport || !androidBridge) return;
    try {
      const permOk = Boolean(androidBridge.hasNotificationPermission?.());
      const enabled = Boolean(androidBridge.isNotificationsEnabled?.());
      const batteryOk =
        typeof androidBridge.isBatteryOptimizationIgnored === 'function'
          ? Boolean(androidBridge.isBatteryOptimizationIgnored())
          : true;
      setNativePermissionOk(permOk);
      setNativeEnabled(enabled);
      setNativeBatteryOk(batteryOk);
      setPushSubscribed(permOk && enabled);
    } catch {
      setNativePermissionOk(false);
      setNativeEnabled(false);
      setPushSubscribed(false);
    }
  }, [androidBridge, hasNativeNotifSupport]);

  const loadNotifications = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setLoading(true);
      try {
        const data = await fetchUserNotifications();
        setItems(data.notifications);
        setUnreadCount(data.unreadCount);
        publishUnreadCounts(data.notifications);

        if (hasLoadedOnceRef.current) {
          if (data.unreadCount > prevUnreadRef.current) {
            playNotificationChime();
          }
          if (
            hasNativeNotifSupport &&
            androidBridge &&
            androidBridge.hasNotificationPermission?.() &&
            androidBridge.isNotificationsEnabled?.()
          ) {
            const newlyUnread = data.notifications.filter(
              (item) => !item.isRead && !seenIdsRef.current.has(item.id)
            );
            newlyUnread
              .slice(0, 3)
              .reverse()
              .forEach((item) => {
                try {
                  androidBridge.showNativeNotification?.(
                    item.id,
                    item.title,
                    item.message,
                    item.targetTab,
                    item.targetSubTab || '',
                    item.severity
                  );
                } catch {
                  // Ignore single notification error
                }
              });
          }
        }

        const nextSeen = new Set(seenIdsRef.current);
        for (const item of data.notifications) {
          nextSeen.add(item.id);
        }
        seenIdsRef.current = nextSeen;
        if (hasNativeNotifSupport && androidBridge?.syncSeenNotificationIds) {
          try {
            androidBridge.syncSeenNotificationIds(
              JSON.stringify(data.notifications.map((n) => n.id))
            );
          } catch {
            // Ignore bridge sync error
          }
        }

        prevUnreadRef.current = data.unreadCount;
        hasLoadedOnceRef.current = true;
        setError(null);
      } catch (err) {
        if (showSpinner) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat notifikasi.'
          );
        }
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [androidBridge, hasNativeNotifSupport, publishUnreadCounts]
  );

  const syncPushStatus = useCallback(async () => {
    if (hasNativeNotifSupport) {
      syncNativeStatus();
      return;
    }
    if (!isPushSupported) return;
    setPushPermission(Notification.permission);
    try {
      const reg = await getActiveServiceWorkerRegistration();
      if (!reg) {
        setPushSubscribed(false);
        return;
      }
      let sub = await reg.pushManager.getSubscription();
      if (!sub || Notification.permission !== 'granted') {
        setPushSubscribed(false);
        return;
      }

      const verifyRes = await verifyPushEndpoint(sub.endpoint);
      if (
        verifyRes.vapidPublicKey &&
        !subscriptionKeyMatchesServer(sub, verifyRes.vapidPublicKey)
      ) {
        await sub.unsubscribe().catch(() => undefined);
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(verifyRes.vapidPublicKey),
        });
        await registerPushSubscription(sub.toJSON());
        setPushSubscribed(true);
        return;
      }

      if (!verifyRes.registered) {
        await registerPushSubscription(sub.toJSON());
      }
      setPushSubscribed(true);
    } catch {
      setPushSubscribed(false);
    }
  }, [hasNativeNotifSupport, isPushSupported, syncNativeStatus]);

  useEffect(() => {
    hasLoadedOnceRef.current = false;
    prevUnreadRef.current = 0;
    seenIdsRef.current = new Set();
    lastPublishedCountsKeyRef.current = '';
    setItems([]);
    setUnreadCount(0);
    onUnreadByTabChangeRef.current?.({});
    setError(null);
    setPushFeedback(null);
    const nowInit = Date.now();
    lastFocusCheckRef.current = nowInit;
    lastPushVerifyRef.current = nowInit;
    void loadNotifications(false);
    void syncPushStatus();

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        lastFocusCheckRef.current = Date.now();
        void loadNotifications(false);
      }
    }, 300_000);

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastFocusCheckRef.current < 60_000) return;
      lastFocusCheckRef.current = now;
      void loadNotifications(false);
      if (now - lastPushVerifyRef.current >= 30 * 60_000) {
        lastPushVerifyRef.current = now;
        void syncPushStatus();
      }
    };
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    const handleNativePermissionEvent = () => {
      syncNativeStatus();
    };
    window.addEventListener(
      'aston-notification-permission',
      handleNativePermissionEvent
    );

    const handleNativeNotifOpen = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          targetTab?: NotificationTargetTab;
          targetSubTab?: NotificationTargetSubTab;
        }>
      ).detail;
      if (detail?.targetTab) {
        onNavigateRef.current(detail.targetTab, detail.targetSubTab);
      }
    };
    window.addEventListener('aston-notification-open', handleNativeNotifOpen);

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'ASTON_PUSH_RECEIVED') {
        void loadNotifications(false);
        playNotificationChime();
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
      window.removeEventListener(
        'aston-notification-permission',
        handleNativePermissionEvent
      );
      window.removeEventListener(
        'aston-notification-open',
        handleNativeNotifOpen
      );
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [
    loadNotifications,
    syncNativeStatus,
    syncPushStatus,
    userKey,
  ]);

  useEffect(() => {
    if (!open) return;
    const now = Date.now();
    if (itemsLengthRef.current === 0 || now - lastFocusCheckRef.current >= 30_000) {
      lastFocusCheckRef.current = now;
      void loadNotifications(itemsLengthRef.current === 0);
    }
    if (now - lastPushVerifyRef.current >= 5 * 60_000) {
      lastPushVerifyRef.current = now;
      void syncPushStatus();
    }

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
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
  }, [loadNotifications, open, syncPushStatus]);

  const filteredItems = useMemo(() => {
    if (filterMode === 'unread') {
      return items.filter((item) => !item.isRead);
    }
    return items;
  }, [filterMode, items]);

  const handleEnableMobilePush = async () => {
    if (pushBusy) return;
    if (hasNativeNotifSupport && androidBridge) {
      setPushBusy(true);
      setPushFeedback(null);
      try {
        androidBridge.setNotificationsEnabled?.(true);
        androidBridge.requestNotificationPermission?.();
        window.setTimeout(() => {
          syncNativeStatus();
          const permNow = Boolean(androidBridge.hasNotificationPermission?.());
          if (permNow) {
            setPushFeedback({
              type: 'ok',
              text: 'Notifikasi HP native aktif! Notifikasi baru akan muncul dengan banner, suara & getar.',
            });
          } else {
            setPushFeedback({
              type: 'err',
              text: 'Izinkan notifikasi Aston Inn Mataram di popup atau pengaturan Android.',
            });
          }
          setPushBusy(false);
        }, 400);
      } catch (err) {
        setPushBusy(false);
        setPushFeedback({
          type: 'err',
          text:
            err instanceof Error
              ? err.message
              : 'Gagal mengaktifkan notifikasi HP.',
        });
      }
      return;
    }
    if (!isPushSupported) return;
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const perm = await Notification.requestPermission();
      setPushPermission(perm);
      if (perm !== 'granted') {
        setPushSubscribed(false);
        setPushFeedback({
          type: 'err',
          text:
            perm === 'denied'
              ? 'Izin notifikasi diblokir. Aktifkan di Pengaturan Situs browser HP.'
              : 'Izin notifikasi belum disetujui.',
        });
        return;
      }

      const reg = await getActiveServiceWorkerRegistration();
      if (!reg) {
        throw new Error(
          'Service worker belum aktif di halaman ini (pastikan akses via HTTPS produksi / muat ulang aplikasi).'
        );
      }

      const vapidPublicKey = await fetchVapidPublicKey();
      let sub = await reg.pushManager.getSubscription();
      if (sub && !subscriptionKeyMatchesServer(sub, vapidPublicKey)) {
        await sub.unsubscribe().catch(() => undefined);
        sub = null;
      }
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      await registerPushSubscription(sub.toJSON());
      setPushSubscribed(true);
      playNotificationChime();
      setPushFeedback({
        type: 'ok',
        text: 'Notifikasi layar kunci & suara HP aktif di perangkat ini.',
      });
    } catch (err) {
      setPushSubscribed(false);
      setPushFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mengaktifkan notifikasi HP.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisableMobilePush = async () => {
    if (pushBusy) return;
    if (hasNativeNotifSupport && androidBridge) {
      androidBridge.setNotificationsEnabled?.(false);
      syncNativeStatus();
      setPushFeedback({
        type: 'ok',
        text: 'Notifikasi HP native untuk perangkat ini dimatikan.',
      });
      return;
    }
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      const endpoint = sub?.endpoint;
      if (sub) {
        await sub.unsubscribe().catch(() => undefined);
      }
      await unregisterPushSubscription(endpoint);
      setPushSubscribed(false);
      setPushFeedback({
        type: 'ok',
        text: 'Notifikasi HP untuk perangkat ini dimatikan.',
      });
    } catch (err) {
      setPushFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mematikan notifikasi perangkat.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestMobilePush = async () => {
    if (pushTesting || !pushSubscribed) return;
    if (hasNativeNotifSupport && androidBridge) {
      setPushTesting(true);
      setPushFeedback(null);
      try {
        const ok = Boolean(
          androidBridge.showNativeNotification?.(
            `test_${Date.now()}`,
            'Tes Notifikasi Aston Inn Mataram',
            'Notifikasi HP native berhasil aktif dengan banner, suara, dan getar.',
            'dashboard',
            '',
            'info'
          )
        );
        setPushFeedback(
          ok
            ? {
                type: 'ok',
                text: 'Tes notifikasi dikirim! Periksa bilah atas / layar kunci HP Anda.',
              }
            : {
                type: 'err',
                text: 'Izin notifikasi Android belum aktif. Ketuk Pengaturan untuk mengizinkan.',
              }
        );
      } finally {
        setPushTesting(false);
      }
      return;
    }
    setPushTesting(true);
    setPushFeedback(null);
    try {
      playNotificationChime();
      await sendTestPushNotification();
      setPushFeedback({
        type: 'ok',
        text: 'Tes notifikasi dikirim ke HP. Periksa panel notifikasi perangkat Anda.',
      });
    } catch (err) {
      setPushFeedback({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Gagal mengirim tes notifikasi.',
      });
    } finally {
      setPushTesting(false);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || busyMarkAll) return;
    setBusyMarkAll(true);
    try {
      const updated = await markUserNotificationsRead({ markAll: true });
      setItems(updated.notifications);
      setUnreadCount(updated.unreadCount);
      publishUnreadCounts(updated.notifications);
      prevUnreadRef.current = updated.unreadCount;
    } catch {
      // Keep UI responsive
    } finally {
      setBusyMarkAll(false);
    }
  };

  const handleClickItem = async (item: UserNotificationItem) => {
    setOpen(false);
    if (!item.isRead) {
      const nextList = items.map((n) =>
        n.id === item.id ? { ...n, isRead: true } : n
      );
      setItems(nextList);
      setUnreadCount((prev) => Math.max(0, prev - 1));
      publishUnreadCounts(nextList);
      void markUserNotificationsRead({ id: item.id })
        .then((res) => {
          setItems(res.notifications);
          setUnreadCount(res.unreadCount);
          publishUnreadCounts(res.notifications);
          prevUnreadRef.current = res.unreadCount;
        })
        .catch(() => undefined);
    }
    onNavigate(item.targetTab, item.targetSubTab);
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={
          unreadCount > 0
            ? `Notifikasi (${unreadCount} belum dibaca)`
            : 'Notifikasi'
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative inline-flex items-center justify-center min-h-[34px] min-w-[34px] sm:min-h-[40px] sm:min-w-[40px] px-1.5 sm:px-2 rounded-lg border border-[#254578] bg-[#132B52] text-slate-100 hover:bg-[#193768] transition-colors shrink-0"
      >
        <Bell
          className={`w-4 h-4 shrink-0 ${
            unreadCount > 0 ? 'text-[#E7C675]' : 'text-slate-300'
          }`}
          aria-hidden="true"
        />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#D4A853] text-[#081428] text-[10px] font-bold tabular-nums inline-flex items-center justify-center leading-none border border-[#0B1B36]">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Pusat Notifikasi"
          className="fixed sm:absolute right-2 sm:right-0 top-14 sm:top-full sm:mt-2 w-[min(24rem,calc(100vw-1rem))] max-h-[calc(100dvh-5rem)] bg-[#0E2242] border border-[#254578] rounded-2xl shadow-2xl z-50 flex flex-col overflow-hidden text-slate-100"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-[#1E3A63] flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0 flex items-center gap-2">
              <h3 className="text-sm font-bold text-white truncate">
                Notifikasi
              </h3>
              {unreadCount > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#D4A853] text-[#081428] text-[11px] font-bold tabular-nums inline-flex items-center justify-center leading-none">
                  {unreadCount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={unreadCount === 0 || busyMarkAll}
                className="inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[#E7C675] hover:bg-[#132B52] disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Tandai dibaca</span>
              </button>
              <button
                type="button"
                onClick={() => void loadNotifications(true)}
                disabled={loading}
                aria-label="Segarkan notifikasi"
                className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-lg text-slate-300 hover:bg-[#132B52] hover:text-white disabled:opacity-50 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                />
              </button>
            </div>
          </div>

          {/* Mobile Push Bar */}
          <div className="px-4 py-2.5 border-b border-[#1E3A63] bg-[#0B1B36]/80 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2">
                <span
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                    pushSubscribed
                      ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                      : 'bg-[#132B52] border-[#254578] text-[#E7C675]'
                  }`}
                >
                  {pushSubscribed ? (
                    <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-white truncate">
                    {hasNativeNotifSupport
                      ? 'Notifikasi HP Native (APK)'
                      : 'Notifikasi Layar Kunci HP'}
                  </p>
                  <p className="text-[10px] text-slate-400 leading-snug">
                    {hasNativeNotifSupport
                      ? pushSubscribed
                        ? nativeBatteryOk
                          ? 'Aktif · Muncul banner, suara & getar'
                          : 'Aktif · Izinkan latar belakang agar lebih cepat'
                        : !nativePermissionOk
                          ? 'Ketuk Aktifkan untuk izin notifikasi Android'
                          : !nativeEnabled
                            ? 'Dimatikan di perangkat ini'
                            : 'Ketuk Aktifkan untuk menyalakan notifikasi'
                      : isNativeApk
                        ? 'Update APK ke v1.1.0 agar notifikasi muncul di HP'
                        : iosNeedsInstall
                          ? 'iPhone: buka di Safari → Add to Home Screen'
                          : !isPushSupported
                            ? 'Browser ini belum mendukung push'
                            : pushSubscribed
                              ? 'Aktif · Muncul & berbunyi saat terkunci'
                              : pushPermission === 'denied'
                                ? 'Diblokir di pengaturan browser HP'
                                : 'Ketuk aktifkan agar masuk walau HP terkunci'}
                  </p>
                </div>
              </div>

              {(hasNativeNotifSupport || (isPushSupported && !iosNeedsInstall)) && (
                <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                  {pushSubscribed ? (
                    <>
                      {hasNativeNotifSupport && !nativeBatteryOk && (
                        <button
                          type="button"
                          onClick={() =>
                            androidBridge?.requestBatteryOptimizationExemption?.()
                          }
                          className="inline-flex items-center min-h-[28px] px-2 rounded-lg border border-amber-400/35 bg-amber-500/15 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 transition-colors whitespace-nowrap"
                        >
                          Baterai
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleTestMobilePush()}
                        disabled={pushTesting || pushBusy}
                        className="inline-flex items-center gap-1 min-h-[28px] px-2.5 rounded-lg border border-[#254578] bg-[#132B52] text-[11px] font-semibold text-[#E7C675] hover:bg-[#193768] disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        {pushTesting ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Volume2 className="w-3 h-3" />
                        )}
                        <span>Tes HP</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDisableMobilePush()}
                        disabled={pushBusy || pushTesting}
                        className="inline-flex items-center min-h-[28px] px-2 rounded-lg border border-red-400/30 bg-red-500/10 text-[11px] font-semibold text-red-200 hover:bg-red-500/20 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        Matikan
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleEnableMobilePush()}
                      disabled={pushBusy}
                      className="inline-flex items-center gap-1 min-h-[28px] px-2.5 rounded-lg bg-[#D4A853] text-[#081428] text-[11px] font-bold hover:bg-[#E7C675] disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {pushBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>Aktifkan</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {pushFeedback && (
              <p
                className={`text-[10px] leading-snug ${
                  pushFeedback.type === 'ok'
                    ? 'text-emerald-300'
                    : 'text-amber-300'
                }`}
              >
                {pushFeedback.text}
              </p>
            )}
          </div>

          {/* Filter Tabs */}
          <div className="px-4 py-2 border-b border-[#1E3A63] flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`min-h-[30px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                filterMode === 'all'
                  ? 'bg-[#D4A853] text-[#081428]'
                  : 'bg-[#132B52] text-slate-300 hover:text-white'
              }`}
            >
              Semua ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('unread')}
              className={`min-h-[30px] px-3 rounded-lg text-xs font-semibold transition-colors tabular-nums ${
                filterMode === 'unread'
                  ? 'bg-[#D4A853] text-[#081428]'
                  : 'bg-[#132B52] text-slate-300 hover:text-white'
              }`}
            >
              Belum dibaca ({unreadCount})
            </button>
          </div>

          {/* List Body */}
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#1E3A63]">
            {loading && items.length === 0 ? (
              <div className="py-10 px-4 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin text-[#E7C675]" />
                <span>Memuat notifikasi...</span>
              </div>
            ) : error ? (
              <div className="py-8 px-4 text-center text-xs text-red-300">
                {error}
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1">
                <Bell className="w-6 h-6 text-slate-500 mx-auto" />
                <p className="text-xs font-semibold text-slate-200">
                  {filterMode === 'unread'
                    ? 'Semua notifikasi sudah dibaca'
                    : 'Belum ada notifikasi baru'}
                </p>
                <p className="text-[11px] text-slate-400">
                  Aktivitas Work Order, Offer Handle, dan akses sesuai peran Anda
                  akan muncul di sini.
                </p>
              </div>
            ) : (
              filteredItems.map((item) => {
                const Icon = getCategoryIcon(item.category);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleClickItem(item)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors hover:bg-[#132B52]/90 ${
                      item.isRead ? 'opacity-75' : 'bg-[#132B52]/45'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${getCategoryStyle(
                        item.category,
                        item.severity
                      )}`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-[#E7C675] truncate">
                          {getCategoryLabel(item.category)}
                        </span>
                        <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                          {formatNotificationTime(item.timestamp)}
                        </span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        {!item.isRead && (
                          <span
                            className="w-2 h-2 rounded-full bg-[#D4A853] shrink-0 mt-1.5"
                            aria-hidden="true"
                          />
                        )}
                        <p className="text-xs font-semibold text-white leading-snug line-clamp-2">
                          {item.title}
                        </p>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed line-clamp-2">
                        {item.message}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
