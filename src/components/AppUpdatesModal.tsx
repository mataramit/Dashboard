import { useEffect, useRef, useState } from 'react';
import { Check, History, Sparkles, X } from 'lucide-react';
import { fetchAppUpdates, markAppUpdatesSeen } from '../services/authClient';
import {
  APP_UPDATE_CATEGORY_LABEL,
  type AppUpdateCategory,
  type AppUpdateRelease,
} from '../shared/appUpdates';

interface AppUpdatesModalProps {
  /** Unique user identifier (e.g. staff:username or staff:email). */
  userKey: string;
}

const CATEGORY_CLASS: Record<AppUpdateCategory, string> = {
  feature: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  report: 'bg-[#D4A853]/15 text-[#E7C675] border-[#D4A853]/40',
  improvement: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  fix: 'bg-amber-500/15 text-amber-200 border-amber-500/35',
};

export function AppUpdatesModal({ userKey }: AppUpdatesModalProps) {
  const [open, setOpen] = useState(false);
  const [unreadUpdates, setUnreadUpdates] = useState<AppUpdateRelease[]>([]);
  const [allUpdates, setAllUpdates] = useState<AppUpdateRelease[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const checkedUserKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userKey) return;
    if (checkedUserKeyRef.current === userKey) return;
    checkedUserKeyRef.current = userKey;

    let cancelled = false;
    fetchAppUpdates()
      .then((res) => {
        if (cancelled) return;
        setUnreadUpdates(res.unreadUpdates);
        setAllUpdates(res.allUpdates);
        if (res.unreadUpdates.length > 0) {
          setShowAll(false);
          setOpen(true);
        }
      })
      .catch(() => {
        // Silent fail so login flow is never blocked
      });

    return () => {
      cancelled = true;
    };
  }, [userKey]);

  const handleClose = async () => {
    if (saving) return;
    const idsToMark = unreadUpdates.map((u) => u.id);
    setSaving(true);
    setOpen(false);
    try {
      if (idsToMark.length > 0) {
        await markAppUpdatesSeen({ ids: idsToMark });
        setUnreadUpdates([]);
      }
    } catch {
      // Keep UI closed; server will retry next session if network was offline
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const displayedUpdates = showAll ? allUpdates : unreadUpdates;
  const unreadIdSet = new Set(unreadUpdates.map((u) => u.id));
  const totalItemsCount = unreadUpdates.reduce(
    (sum, rel) => sum + rel.items.length,
    0
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-updates-modal-title"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#040B18]/80 backdrop-blur-sm"
      onClick={() => void handleClose()}
    >
      <div
        className="w-full max-w-xl max-h-[86vh] flex flex-col bg-[#0E2242] border border-[#2A4C82] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#1E3A63] bg-gradient-to-r from-[#132B52] via-[#0E2242] to-[#132B52] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/40 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#E7C675]" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="app-updates-modal-title"
                  className="text-base font-bold text-white"
                >
                  Info Update Terbaru
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#D4A853]/20 text-[#E7C675] border border-[#D4A853]/40 tabular-nums">
                  {unreadUpdates.length} rilis · {totalItemsCount} poin baru
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Perubahan yang terjadi sejak terakhir kali Anda login. Popup ini hanya tampil 1× dan tidak muncul lagi setelah ditutup.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleClose()}
            aria-label="Tutup popup update"
            className="w-8 h-8 rounded-lg bg-[#132B52] border border-[#254578] text-slate-300 hover:text-white hover:bg-[#193768] inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {displayedUpdates.map((rel) => {
            const isUnread = unreadIdSet.has(rel.id);
            return (
              <section
                key={rel.id}
                className={`rounded-xl border p-4 space-y-2.5 ${
                  isUnread
                    ? 'bg-[#0B1B36] border-[#D4A853]/45'
                    : 'bg-[#0B1B36]/60 border-[#1E3A63] opacity-85'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold text-[#E7C675] tabular-nums">
                      {rel.date}
                    </span>
                    {isUnread && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 text-[10px] font-bold uppercase tracking-wide">
                        Baru
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-white">{rel.title}</h3>
                  <p className="text-xs text-slate-300 mt-0.5">{rel.summary}</p>
                </div>

                <ul className="space-y-2 pt-1">
                  {rel.items.map((item, idx) => (
                    <li
                      key={`${rel.id}-${idx}`}
                      className="flex items-start gap-2.5 text-xs text-slate-200 leading-relaxed"
                    >
                      <span
                        className={`mt-0.5 px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${
                          CATEGORY_CLASS[item.category]
                        }`}
                      >
                        {APP_UPDATE_CATEGORY_LABEL[item.category]}
                      </span>
                      <span>{item.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#1E3A63] bg-[#0B1B36]/90 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {allUpdates.length > unreadUpdates.length ? (
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer transition-colors"
            >
              <History className="w-3.5 h-3.5" />
              <span>
                {showAll
                  ? 'Tampilkan yang baru saja'
                  : `Lihat riwayat sebelumnya (${allUpdates.length - unreadUpdates.length})`}
              </span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">
              Status terbaca tersimpan otomatis per akun
            </span>
          )}

          <button
            type="button"
            onClick={() => void handleClose()}
            disabled={saving}
            className="min-h-[40px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E7C675] text-[#081428] text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors shadow-lg disabled:opacity-60"
          >
            <Check className="w-4 h-4" />
            <span>Mengerti &amp; Tutup</span>
          </button>
        </div>
      </div>
    </div>
  );
}
