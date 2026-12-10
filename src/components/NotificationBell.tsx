import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CheckCheck,
  ClipboardCheck,
  ClipboardList,
  Loader2,
  Monitor,
  RefreshCw,
  UserPlus,
  Utensils,
  Wrench,
} from 'lucide-react';
import {
  fetchUserNotifications,
  markUserNotificationsRead,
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
}

type FilterMode = 'all' | 'unread';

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
      return 'Work Order';
    case 'fo_offer':
      return 'FO Offer Handle';
    case 'meal_feedback':
      return 'Meal & Kantin';
    case 'mod_report':
      return 'Inspeksi MOD';
    case 'tv_alert':
      return 'TV Armada';
  }
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  userKey,
  onNavigate,
}) => {
  const [open, setOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [items, setItems] = useState<UserNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busyMarkAll, setBusyMarkAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadNotifications = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const data = await fetchUserNotifications();
      setItems(data.notifications);
      setUnreadCount(data.unreadCount);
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
  }, []);

  useEffect(() => {
    setItems([]);
    setUnreadCount(0);
    setError(null);
    void loadNotifications(false);

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadNotifications(false);
      }
    }, 45_000);

    const handleFocus = () => {
      void loadNotifications(false);
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [loadNotifications, userKey]);

  useEffect(() => {
    if (!open) return;
    void loadNotifications(items.length === 0);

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
  }, [items.length, loadNotifications, open]);

  const filteredItems = useMemo(() => {
    if (filterMode === 'unread') {
      return items.filter((item) => !item.isRead);
    }
    return items;
  }, [filterMode, items]);

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || busyMarkAll) return;
    setBusyMarkAll(true);
    try {
      const updated = await markUserNotificationsRead({ markAll: true });
      setItems(updated.notifications);
      setUnreadCount(updated.unreadCount);
    } catch {
      // Keep UI responsive
    } finally {
      setBusyMarkAll(false);
    }
  };

  const handleClickItem = async (item: UserNotificationItem) => {
    setOpen(false);
    if (!item.isRead) {
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      void markUserNotificationsRead({ id: item.id })
        .then((res) => {
          setItems(res.notifications);
          setUnreadCount(res.unreadCount);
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
        className="relative inline-flex items-center justify-center min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] px-2 rounded-lg border border-[#254578] bg-[#132B52] text-slate-100 hover:bg-[#193768] transition-colors shrink-0"
      >
        <Bell
          className={`w-4 h-4 shrink-0 ${
            unreadCount > 0 ? 'text-[#E7C675]' : 'text-slate-300'
          }`}
          aria-hidden="true"
        />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D4A853] text-[#081428] text-[10px] font-bold tabular-nums inline-flex items-center justify-center leading-none border border-[#0B1B36]">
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
