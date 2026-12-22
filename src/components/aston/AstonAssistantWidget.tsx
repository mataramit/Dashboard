import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  ExternalLink,
  GripVertical,
  Image as ImageIcon,
  Loader2,
  LogIn,
  Mic,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AuthUserSession } from '../../services/authClient';
import {
  compressAstonPhotoToDataUrl,
  executeAstonAction,
  fetchAstonIntro,
  sendAstonChat,
  transcribeAstonAudio,
  type AstonNavTarget,
  type AstonPendingAction,
  type AstonReportCard,
} from '../../services/astonClient';
import {
  AstonPmsStatusCardView,
  AstonSignalQualityCardView,
  AstonSpeedtestCardView,
} from './AstonLiveCards';

interface AstonAssistantWidgetProps {
  user: AuthUserSession | null;
  isAuthenticated: boolean;
  onNavigate: (target: AstonNavTarget) => void;
  onOpenLogin: () => void;
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  floatingBubbleVisible?: boolean;
  onFloatingBubbleVisibleChange?: (visible: boolean) => void;
}

interface FloatPos {
  x: number;
  y: number;
}

const FLOAT_BUBBLE_POS_KEY = 'aston_ai_float_pos_v1';

function clampPosition(
  pos: FloatPos,
  elWidth: number,
  elHeight: number,
  bottomSafe = 72
): FloatPos {
  if (typeof window === 'undefined') return pos;
  const minX = 8;
  const minY = 64;
  const maxX = Math.max(minX, window.innerWidth - elWidth - 8);
  const maxY = Math.max(minY, window.innerHeight - elHeight - bottomSafe);
  return {
    x: Math.min(maxX, Math.max(minX, Math.round(pos.x))),
    y: Math.min(maxY, Math.max(minY, Math.round(pos.y))),
  };
}

function loadSavedBubblePos(): FloatPos | null {
  try {
    const raw = localStorage.getItem(FLOAT_BUBBLE_POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FloatPos>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number' && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function saveBubblePos(pos: FloatPos): void {
  try {
    localStorage.setItem(FLOAT_BUBBLE_POS_KEY, JSON.stringify(pos));
  } catch {
    // Ignore storage errors
  }
}

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  photoPreview?: string;
  photoFileName?: string;
  cards?: AstonReportCard[];
  pendingActions?: Array<
    AstonPendingAction & {
      photoDataUrl?: string;
      photoFileName?: string;
      executedStatus?: 'idle' | 'saving' | 'saved' | 'cancelled';
      executedMessage?: string;
      executedCard?: AstonReportCard;
    }
  >;
  isError?: boolean;
  timestamp: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function getToneClasses(tone?: 'default' | 'emerald' | 'amber' | 'rose' | 'sky'): string {
  switch (tone) {
    case 'emerald':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30';
    case 'amber':
      return 'bg-amber-500/15 text-amber-200 border-amber-400/30';
    case 'rose':
      return 'bg-rose-500/15 text-rose-200 border-rose-400/30';
    case 'sky':
      return 'bg-sky-500/15 text-sky-200 border-sky-400/30';
    default:
      return 'bg-slate-500/15 text-slate-200 border-slate-400/25';
  }
}

function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (const t of list) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return '';
}

function formatTimeShort(): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    return '';
  }
}

function getUserAccessibleSummary(user: AuthUserSession | null): string[] {
  if (!user) return [];
  const p = user.permissions || [];
  const has = (k: AuthUserSession['permissions'][number]) => user.isOwner || p.includes(k);
  const out: string[] = ['Dashboard & PMS'];
  if (has('mod') || has('mod-settings')) out.push('Laporan MOD');
  if (has('hk-pa') || has('hk-leader') || has('hk-settings')) out.push('HK Public Area');
  if (has('hk-room') || has('hk-room-leader') || has('hk-settings')) out.push('HK Room Inspection');
  if (has('fo') || has('fo-fuel')) out.push('BBM Kendaraan');
  if (has('fo') || has('fo-car-log')) out.push('Car Log');
  if (has('fo') || has('fo-car-checklist')) out.push('Car Checklist');
  if (has('fo') || has('fo-offer-handle')) out.push('Offer Handle');
  if (has('workorder')) out.push('Work Order');
  if (has('meal-hr')) out.push('Rekap Meal HR');
  else if (has('meal') || has('meal-canteen')) out.push('Meal');
  if (has('sales-call') || has('sales-admin')) out.push('Sales Call');
  if (has('dashboard-tv')) out.push('Dashboard TV');
  if (has('signage')) out.push('Digital Signage');
  if (has('it-speedtest')) out.push('Speed Test');
  if (has('it-wifi')) out.push('Cek Sinyal WiFi');
  if (has('remote')) out.push('Remote Desk');
  if (has('users')) out.push('Manajemen User');
  return out;
}

/**
 * Safe inline markdown-lite renderer (bold **text**, `code`, and bullet lines)
 * using pure React JSX without dangerouslySetInnerHTML.
 */
function renderSafeRichText(text: string): React.ReactNode {
  const lines = text.split('\n');
  const renderInline = (line: string, keyPrefix: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={`${keyPrefix}-${idx}`} className="font-semibold text-white">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <code
            key={`${keyPrefix}-${idx}`}
            className="px-1 py-0.5 rounded bg-[#081428] text-[#E7C675] text-[11px]"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <div key={i} className="flex items-start gap-1.5 pl-1">
              <span className="text-[#E7C675] mt-0.5">•</span>
              <span className="flex-1">{renderInline(trimmed.replace(/^[-*•]\s+/, ''), `l${i}`)}</span>
            </div>
          );
        }
        return <p key={i}>{renderInline(trimmed, `p${i}`)}</p>;
      })}
    </div>
  );
}

const AstonReportCardView: React.FC<{
  card: AstonReportCard;
  onNavigate: (target: AstonNavTarget) => void;
}> = ({ card, onNavigate }) => (
  <div className="mt-2.5 rounded-xl border border-[#254578] bg-[#081428] overflow-hidden">
    <div className="px-3 py-2.5 bg-[#0E2242] border-b border-[#1E3A63] flex items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="text-xs font-bold text-white leading-snug">{card.title}</p>
        <p className="text-[11px] text-slate-300 truncate">{card.subtitle}</p>
      </div>
      {card.navTarget && (
        <button
          type="button"
          onClick={() => onNavigate(card.navTarget!)}
          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#D4A853]/15 border border-[#D4A853]/40 text-[#E7C675] hover:bg-[#D4A853]/25 text-[10px] font-semibold cursor-pointer transition-colors"
        >
          <span>{card.navTarget.label}</span>
          <ArrowUpRight className="w-3 h-3" />
        </button>
      )}
    </div>

    {card.kpis.length > 0 && (
      <div
        className={`grid gap-1.5 p-2.5 border-b border-[#1E3A63]/80 ${
          card.kpis.length >= 3 ? 'grid-cols-3' : card.kpis.length === 2 ? 'grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {card.kpis.map((kpi, idx) => (
          <div
            key={idx}
            className={`rounded-lg border px-2 py-1.5 ${getToneClasses(kpi.tone)}`}
          >
            <p className="text-[9px] uppercase tracking-wide opacity-80 truncate">
              {kpi.label}
            </p>
            <p className="text-xs font-bold tabular-nums leading-tight mt-0.5 truncate">
              {kpi.value}
            </p>
          </div>
        ))}
      </div>
    )}

    {!(card.kind === 'menu_link' && card.rows.length === 0) && (
    <div className="divide-y divide-[#1E3A63]/70 max-h-56 overflow-y-auto">
      {card.rows.length === 0 ? (
        <p className="px-3 py-3 text-[11px] text-slate-400 italic text-center">
          {card.emptyMessage || 'Belum ada data.'}
        </p>
      ) : (
        card.rows.map((row, idx) => (
          <div key={idx} className="px-3 py-2 flex items-start justify-between gap-2 text-[11px]">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-100 leading-snug break-words">
                {row.primary}
              </p>
              {row.secondary && (
                <p className="text-[10px] text-slate-400 leading-snug mt-0.5 break-words">
                  {row.secondary}
                </p>
              )}
              {row.linkUrl && (
                <a
                  href={row.linkUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 mt-1 text-[10px] text-[#E7C675] hover:underline"
                >
                  <span>{row.linkLabel || 'Lihat'}</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
            </div>
            <div className="shrink-0 text-right space-y-0.5">
              {row.badge && (
                <span
                  className={`inline-block px-1.5 py-0.5 rounded-md border text-[9px] font-bold uppercase ${getToneClasses(
                    row.badgeTone
                  )}`}
                >
                  {row.badge}
                </span>
              )}
              {row.meta && (
                <p className="text-[10px] text-slate-300 tabular-nums">{row.meta}</p>
              )}
            </div>
          </div>
        ))
      )}
    </div>
    )}
  </div>
);

const AstonActionConfirmCard: React.FC<{
  action: NonNullable<ChatMessageItem['pendingActions']>[number];
  onUpdateField: (key: string, value: string) => void;
  onAttachPhoto: (fileList: FileList | null) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onNavigate: (target: AstonNavTarget) => void;
}> = ({ action, onUpdateField, onAttachPhoto, onConfirm, onCancel, onNavigate }) => {
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (action.executedStatus === 'saved' && action.executedCard) {
    return (
      <div className="mt-2.5 space-y-1.5">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-semibold">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Data berhasil disimpan!</span>
        </div>
        <AstonReportCardView card={action.executedCard} onNavigate={onNavigate} />
      </div>
    );
  }

  if (action.executedStatus === 'cancelled') {
    return (
      <div className="mt-2 rounded-lg border border-slate-600/50 bg-[#081428] px-3 py-2 text-[11px] text-slate-400">
        Draf input dibatalkan.
      </div>
    );
  }

  const canAttachFuelPhoto = action.actionType === 'fo_fuel_log';

  return (
    <div className="mt-2.5 rounded-xl border border-[#D4A853]/50 bg-[#081428] overflow-hidden">
      <div className="px-3 py-2.5 bg-[#132B52] border-b border-[#254578]">
        <p className="text-xs font-bold text-[#E7C675]">{action.title}</p>
        <p className="text-[11px] text-slate-300">{action.subtitle}</p>
      </div>

      <div className="p-3 space-y-2.5">
        {action.warnings.length > 0 && (
          <div className="rounded-lg bg-amber-500/15 border border-amber-400/30 px-2.5 py-2 text-[11px] text-amber-200 space-y-1">
            {action.warnings.map((w, i) => (
              <p key={i} className="flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
                <span>{w}</span>
              </p>
            ))}
          </div>
        )}

        {action.fields.map((field) => (
          <label key={field.key} className="block space-y-1 text-[11px]">
            <span className="font-semibold text-slate-300">
              {field.label}
              {field.required && <span className="text-rose-300 ml-0.5">*</span>}
            </span>
            {field.inputType === 'select' && field.options ? (
              <select
                value={String(action.payload[field.key] ?? field.value ?? '')}
                onChange={(e) => onUpdateField(field.key, e.target.value)}
                disabled={action.executedStatus === 'saving'}
                className="w-full min-h-[34px] px-2.5 py-1.5 rounded-lg bg-[#0E2242] border border-[#254578] text-white text-xs focus:outline-none focus:border-[#D4A853]"
              >
                {field.options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type={field.inputType === 'number' ? 'number' : 'text'}
                value={String(action.payload[field.key] ?? field.value ?? '')}
                onChange={(e) => onUpdateField(field.key, e.target.value)}
                disabled={action.executedStatus === 'saving'}
                placeholder={`Isi ${field.label}`}
                className="w-full min-h-[34px] px-2.5 py-1.5 rounded-lg bg-[#0E2242] border border-[#254578] text-white text-xs tabular-nums focus:outline-none focus:border-[#D4A853]"
              />
            )}
          </label>
        ))}

        {action.summaryLine && (
          <p className="text-[11px] font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 rounded-lg px-2.5 py-1.5">
            {action.summaryLine}
          </p>
        )}

        {canAttachFuelPhoto && (
          <div className="space-y-1.5">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                onAttachPhoto(e.target.files);
                e.target.value = '';
              }}
            />
            {action.photoDataUrl ? (
              <div className="flex items-center gap-2.5 p-2 rounded-lg bg-[#0E2242] border border-[#254578]">
                <img
                  src={action.photoDataUrl}
                  alt="Foto bukti BBM"
                  className="w-12 h-12 rounded-md object-cover border border-white/15 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-emerald-300 truncate">
                    Foto siap dilampirkan
                  </p>
                  <p className="text-[10px] text-slate-400 truncate">
                    {action.photoFileName || 'Foto struk/odometer'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="px-2 py-1 rounded-md bg-[#132B52] text-[10px] font-semibold text-slate-200 hover:text-white cursor-pointer"
                >
                  Ganti
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full min-h-[34px] px-3 py-1.5 rounded-lg border border-dashed border-[#254578] hover:border-[#D4A853] bg-[#0E2242] text-[11px] font-semibold text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Camera className="w-3.5 h-3.5 text-[#E7C675]" />
                <span>Lampirkan Foto Struk / Odometer (opsional)</span>
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onConfirm}
            disabled={action.executedStatus === 'saving'}
            className="flex-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#E7C675] text-[#081428] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
          >
            {action.executedStatus === 'saving' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            <span>
              {action.executedStatus === 'saving' ? 'Menyimpan...' : 'Simpan Sekarang'}
            </span>
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={action.executedStatus === 'saving'}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-xs font-semibold text-slate-200 cursor-pointer transition-colors disabled:opacity-60"
          >
            Batal
          </button>
        </div>
      </div>
    </div>
  );
};

export const AstonAssistantWidget: React.FC<AstonAssistantWidgetProps> = ({
  user,
  isAuthenticated,
  onNavigate,
  onOpenLogin,
  open: controlledOpen,
  onOpenChange,
  floatingBubbleVisible: controlledBubbleVisible,
  onFloatingBubbleVisibleChange,
}) => {
  const isRegisteredActive = Boolean(
    isAuthenticated && user?.isRegistered && user?.isActive
  );

  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === 'function' ? next(open) : next;
      if (controlledOpen === undefined) {
        setInternalOpen(resolved);
      }
      onOpenChange?.(resolved);
    },
    [controlledOpen, onOpenChange, open]
  );

  const [internalBubbleVisible, setInternalBubbleVisible] = useState(true);
  const floatingBubbleVisible =
    controlledBubbleVisible !== undefined
      ? controlledBubbleVisible
      : internalBubbleVisible;
  const setFloatingBubbleVisible = useCallback(
    (visible: boolean) => {
      if (controlledBubbleVisible === undefined) {
        setInternalBubbleVisible(visible);
      }
      onFloatingBubbleVisibleChange?.(visible);
    },
    [controlledBubbleVisible, onFloatingBubbleVisibleChange]
  );

  // Draggable floating bubble state
  const [bubblePos, setBubblePos] = useState<FloatPos | null>(() => loadSavedBubblePos());
  const [isDraggingBubble, setIsDraggingBubble] = useState(false);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const bubbleDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  // Draggable open chat window state
  const [panelPos, setPanelPos] = useState<FloatPos | null>(null);
  const [isDraggingPanel, setIsDraggingPanel] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const panelDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  // Keep draggable positions safely inside viewport on resize / rotation
  useEffect(() => {
    const handleResize = () => {
      setBubblePos((prev) => {
        if (!prev) return null;
        const rect = bubbleRef.current?.getBoundingClientRect();
        const w = rect?.width ?? 142;
        const h = rect?.height ?? 48;
        const bottomSafe = window.innerWidth < 768 ? 72 : 84;
        return clampPosition(prev, w, h, bottomSafe);
      });
      setPanelPos((prev) => {
        if (!prev) return null;
        const rect = panelRef.current?.getBoundingClientRect();
        const w = rect?.width ?? Math.min(430, window.innerWidth - 24);
        const h = rect?.height ?? Math.min(window.innerHeight * 0.78, 680);
        const bottomSafe = window.innerWidth < 768 ? 64 : 12;
        return clampPosition(prev, w, h, bottomSafe);
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Clamp saved bubble position once mounted
  useEffect(() => {
    if (!bubblePos || open || !floatingBubbleVisible) return;
    const rect = bubbleRef.current?.getBoundingClientRect();
    if (!rect) return;
    const bottomSafe = window.innerWidth < 768 ? 72 : 84;
    const clamped = clampPosition(bubblePos, rect.width, rect.height, bottomSafe);
    if (clamped.x !== bubblePos.x || clamped.y !== bubblePos.y) {
      setBubblePos(clamped);
    }
  }, [bubblePos, floatingBubbleVisible, open]);

  const handleBubblePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button[data-close-float="true"]')) {
      return;
    }
    const rect = bubbleRef.current?.getBoundingClientRect();
    if (!rect) return;
    bubbleDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingBubble(true);
  };

  const handleBubblePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = bubbleDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    const rect = bubbleRef.current?.getBoundingClientRect();
    const w = rect?.width ?? 142;
    const h = rect?.height ?? 48;
    const bottomSafe = window.innerWidth < 768 ? 72 : 84;
    const next = clampPosition(
      { x: drag.originX + dx, y: drag.originY + dy },
      w,
      h,
      bottomSafe
    );
    setBubblePos(next);
  };

  const handleBubblePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = bubbleDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    bubbleDragRef.current = null;
    setIsDraggingBubble(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
    if (!drag.moved) {
      setOpen(true);
    } else {
      const rect = bubbleRef.current?.getBoundingClientRect();
      if (rect) {
        const bottomSafe = window.innerWidth < 768 ? 72 : 84;
        const clamped = clampPosition(
          { x: rect.left, y: rect.top },
          rect.width,
          rect.height,
          bottomSafe
        );
        setBubblePos(clamped);
        saveBubblePos(clamped);
      }
    }
  };

  const handlePanelHeaderPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    panelDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingPanel(true);
  };

  const handlePanelHeaderPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = panelDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const rect = panelRef.current?.getBoundingClientRect();
    const w = rect?.width ?? Math.min(430, window.innerWidth - 24);
    const h = rect?.height ?? Math.min(window.innerHeight * 0.78, 680);
    const bottomSafe = window.innerWidth < 768 ? 64 : 12;
    setPanelPos(
      clampPosition({ x: drag.originX + dx, y: drag.originY + dy }, w, h, bottomSafe)
    );
  };

  const handlePanelHeaderPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const drag = panelDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    panelDragRef.current = null;
    setIsDraggingPanel(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
  };

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(false);

  // Attached photo in composer
  const [attachedPhoto, setAttachedPhoto] = useState<{
    dataUrl: string;
    fileName: string;
  } | null>(null);

  // Voice recording state (Web Speech + MediaRecorder fallback)
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const endOfMessagesRef = useRef<HTMLDivElement | null>(null);
  const prevUserKeyRef = useRef<string>('');

  const accessibleModules = useMemo(() => getUserAccessibleSummary(user), [user]);

  const buildWelcomeMessage = useCallback((): ChatMessageItem => {
    const firstName = (user?.name || user?.username || 'Rekan').split(' ')[0];
    const modText =
      accessibleModules.length > 0
        ? accessibleModules.join(', ')
        : 'akses dasar dashboard';
    return {
      id: 'aston-welcome',
      role: 'assistant',
      text: `Halo **${firstName}**! Saya **Aston**, Asisten AI **Aston Inn Mataram**.\n\nSaya bekerja sesuai hak akses akun Anda (**${modText}**). Anda bisa mengetik, memakai **suara**, atau **mengirim foto** untuk:\n- Menampilkan laporan semua menu (MOD, HK PA, FO, Car Checklist, WO, Meal, Sales, TV/Signage, Remote Desk, User)\n- Menjalankan **Speed Test**, **Cek Kualitas Sinyal WiFi**, dan **Status PMS** langsung di chat\n- Mencatat data seperti **isi BBM sambil upload foto struk**, Car Log, Offer Handle, atau Work Order.`,
      timestamp: formatTimeShort(),
    };
  }, [accessibleModules, user?.name, user?.username]);

  // Reset conversation neatly when user changes or signs out
  useEffect(() => {
    const key = isRegisteredActive ? user?.username || user?.email || 'active' : 'guest';
    if (prevUserKeyRef.current !== key) {
      prevUserKeyRef.current = key;
      if (isRegisteredActive) {
        setMessages([buildWelcomeMessage()]);
      } else {
        setMessages([]);
        setSuggestions([]);
      }
    }
  }, [buildWelcomeMessage, isRegisteredActive, user?.email, user?.username]);

  // Fetch personalized prompt chips when opened
  useEffect(() => {
    if (!open || !isRegisteredActive) return;
    if (messages.length === 0) {
      setMessages([buildWelcomeMessage()]);
    }
    void fetchAstonIntro().then((list) => {
      if (list.length > 0) setSuggestions(list);
    });
  }, [buildWelcomeMessage, isRegisteredActive, messages.length, open]);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open, sending]);

  // Clean up speech/recording streams on unmount
  useEffect(() => {
    return () => {
      speechRecRef.current?.abort();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakReply = useCallback(
    (rawText: string) => {
      if (!voiceReplyEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const plain = rawText.replace(/\*\*/g, '').replace(/`/g, '').slice(0, 500);
        const utter = new SpeechSynthesisUtterance(plain);
        utter.lang = 'id-ID';
        utter.rate = 1.02;
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore browser TTS restriction errors
      }
    },
    [voiceReplyEnabled]
  );

  const handleResetChat = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setMessages([buildWelcomeMessage()]);
    setAttachedPhoto(null);
    setInputText('');
  };

  const handleAttachPhoto = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressAstonPhotoToDataUrl(file);
      setAttachedPhoto({ dataUrl, fileName: file.name });
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Gagal memproses foto.',
          isError: true,
          timestamp: formatTimeShort(),
        },
      ]);
    }
  };

  const handleSendMessage = useCallback(
    async (textOverride?: string) => {
      if (!isRegisteredActive || sending) return;
      const cleanText = (textOverride ?? inputText).trim();
      const photoToSend = attachedPhoto;
      if (!cleanText && !photoToSend) return;

      const userMsg: ChatMessageItem = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: cleanText || 'Tolong bantu baca foto ini untuk pencatatan data.',
        photoPreview: photoToSend?.dataUrl,
        photoFileName: photoToSend?.fileName,
        timestamp: formatTimeShort(),
      };

      const historyForApi = [...messages.filter((m) => m.id !== 'aston-welcome' && !m.isError), userMsg]
        .slice(-12)
        .map((m) => ({ role: m.role, text: m.text }));

      setMessages((prev) => [...prev, userMsg]);
      setInputText('');
      setAttachedPhoto(null);
      setSending(true);

      try {
        const res = await sendAstonChat({
          messages: historyForApi,
          photoDataUrl: photoToSend?.dataUrl,
          photoFileName: photoToSend?.fileName,
        });

        const assistantMsg: ChatMessageItem = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          cards: res.cards,
          pendingActions: res.pendingActions.map((act) => ({
            ...act,
            // Carry user's uploaded photo right into fuel log confirmation card automatically
            photoDataUrl: act.actionType === 'fo_fuel_log' ? photoToSend?.dataUrl : undefined,
            photoFileName: act.actionType === 'fo_fuel_log' ? photoToSend?.fileName : undefined,
            executedStatus: 'idle',
          })),
          timestamp: formatTimeShort(),
        };

        setMessages((prev) => [...prev, assistantMsg]);
        if (res.suggestions.length > 0) {
          setSuggestions(res.suggestions);
        }
        speakReply(res.reply);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text:
              err instanceof Error
                ? err.message
                : 'Maaf, Aston sedang kesulitan memproses permintaan Anda.',
            isError: true,
            timestamp: formatTimeShort(),
          },
        ]);
      } finally {
        setSending(false);
      }
    },
    [attachedPhoto, inputText, isRegisteredActive, messages, sending, speakReply]
  );

  const stopVoiceRecording = useCallback(() => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  const startMediaRecorderFallback = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: 'Browser Anda tidak mendukung mikrofon. Silakan ketik pesan langsung.',
          isError: true,
          timestamp: formatTimeShort(),
        },
      ]);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mimeType = pickAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        setIsRecording(false);
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) return;
        setIsTranscribing(true);
        try {
          const text = await transcribeAstonAudio(blob);
          if (text) {
            setInputText((prev) => (prev ? `${prev} ${text}` : text));
          }
        } catch (err) {
          setMessages((prev) => [
            ...prev,
            {
              id: `err-${Date.now()}`,
              role: 'assistant',
              text: err instanceof Error ? err.message : 'Transkripsi suara gagal.',
              isError: true,
              timestamp: formatTimeShort(),
            },
          ]);
        } finally {
          setIsTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: 'Izin mikrofon ditolak. Aktifkan izin mikrofon di browser Anda untuk mode suara.',
          isError: true,
          timestamp: formatTimeShort(),
        },
      ]);
    }
  }, []);

  const toggleVoiceRecording = useCallback(() => {
    if (isRecording) {
      stopVoiceRecording();
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.lang = 'id-ID';
        rec.continuous = false;
        rec.interimResults = true;
        let finalTranscript = '';

        rec.onresult = (e) => {
          let interim = '';
          for (let i = e.resultIndex; i < e.results.length; i += 1) {
            const res = e.results[i];
            const t = res[0]?.transcript || '';
            if (res.isFinal) finalTranscript += `${t} `;
            else interim += t;
          }
          const combined = (finalTranscript + interim).trim();
          if (combined) setInputText(combined);
        };
        rec.onerror = (ev) => {
          speechRecRef.current = null;
          setIsRecording(false);
          if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
            void startMediaRecorderFallback();
          }
        };
        rec.onend = () => {
          speechRecRef.current = null;
          setIsRecording(false);
        };
        speechRecRef.current = rec;
        setIsRecording(true);
        rec.start();
        return;
      } catch {
        // Fallback to MediaRecorder
      }
    }

    void startMediaRecorderFallback();
  }, [isRecording, startMediaRecorderFallback, stopVoiceRecording]);

  const updateActionField = (msgId: string, actId: string, key: string, value: string) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.pendingActions) return m;
        return {
          ...m,
          pendingActions: m.pendingActions.map((a) =>
            a.id === actId ? { ...a, payload: { ...a.payload, [key]: value } } : a
          ),
        };
      })
    );
  };

  const attachPhotoToAction = async (msgId: string, actId: string, files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressAstonPhotoToDataUrl(file);
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== msgId || !m.pendingActions) return m;
          return {
            ...m,
            pendingActions: m.pendingActions.map((a) =>
              a.id === actId ? { ...a, photoDataUrl: dataUrl, photoFileName: file.name } : a
            ),
          };
        })
      );
    } catch {
      // Ignore invalid image selection
    }
  };

  const cancelAction = (msgId: string, actId: string) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.pendingActions) return m;
        return {
          ...m,
          pendingActions: m.pendingActions.map((a) =>
            a.id === actId ? { ...a, executedStatus: 'cancelled' } : a
          ),
        };
      })
    );
  };

  const confirmAction = async (msgId: string, actId: string) => {
    const msg = messages.find((m) => m.id === msgId);
    const act = msg?.pendingActions?.find((a) => a.id === actId);
    if (!act) return;

    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.pendingActions) return m;
        return {
          ...m,
          pendingActions: m.pendingActions.map((a) =>
            a.id === actId ? { ...a, executedStatus: 'saving' } : a
          ),
        };
      })
    );

    try {
      const res = await executeAstonAction({
        actionType: act.actionType,
        payload: act.payload,
        photoDataUrl: act.photoDataUrl,
        photoFileName: act.photoFileName,
      });

      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== msgId || !m.pendingActions) return m;
          return {
            ...m,
            pendingActions: m.pendingActions.map((a) =>
              a.id === actId
                ? {
                    ...a,
                    executedStatus: 'saved',
                    executedMessage: res.message,
                    executedCard: res.card,
                  }
                : a
            ),
          };
        })
      );
      speakReply(res.message);
    } catch (err) {
      setMessages((prev) => [
        ...prev.map((m) => {
          if (m.id !== msgId || !m.pendingActions) return m;
          return {
            ...m,
            pendingActions: m.pendingActions.map((a) =>
              a.id === actId ? { ...a, executedStatus: 'idle' as const } : a
            ),
          };
        }),
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Gagal menyimpan data.',
          isError: true,
          timestamp: formatTimeShort(),
        },
      ]);
    }
  };

  const handleNavigate = (target: AstonNavTarget) => {
    onNavigate(target);
    setOpen(false);
  };

  return (
    <div className="print:hidden">
      {/* Closable & Draggable Floating Quick Bubble */}
      {!open && floatingBubbleVisible && (
        <div
          ref={bubbleRef}
          onPointerDown={handleBubblePointerDown}
          onPointerMove={handleBubblePointerMove}
          onPointerUp={handleBubblePointerUp}
          onPointerCancel={handleBubblePointerUp}
          role="button"
          tabIndex={0}
          aria-label="Buka atau pindahkan Asisten AI Aston"
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setOpen(true);
            }
          }}
          style={
            bubblePos
              ? { left: `${bubblePos.x}px`, top: `${bubblePos.y}px` }
              : undefined
          }
          className={`fixed z-40 touch-none select-none flex items-center gap-1.5 pl-1.5 pr-1.5 py-1.5 rounded-full bg-[#0E2242]/95 backdrop-blur-md border border-[#D4A853]/80 shadow-2xl shadow-black/50 ${
            bubblePos ? '' : 'right-3 bottom-4 md:right-6 md:bottom-6'
          } ${isDraggingBubble ? 'cursor-grabbing scale-[1.03]' : 'cursor-grab hover:border-[#E7C675] transition-colors'}`}
        >
          <GripVertical
            className="w-3.5 h-3.5 text-slate-400/80 shrink-0"
            aria-hidden="true"
          />
          <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#E7C675] to-[#B88934] text-[#081428] shrink-0 shadow-inner">
            <Sparkles className="w-4 h-4" />
            <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400 border border-[#081428]" />
            </span>
          </span>
          <span className="text-left leading-tight pr-1">
            <span className="block text-[11px] font-extrabold text-white tracking-wide">
              Aston AI
            </span>
            <span className="block text-[9px] font-medium text-[#E7C675]">
              Geser / Tap
            </span>
          </span>
          <button
            type="button"
            data-close-float="true"
            onClick={(e) => {
              e.stopPropagation();
              setFloatingBubbleVisible(false);
            }}
            title="Sembunyikan shortcut floating"
            aria-label="Tutup tombol floating Aston AI"
            className="w-6 h-6 rounded-full bg-[#132B52] hover:bg-rose-500/80 text-slate-300 hover:text-white inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Floating Assistant Window (Draggable by Header) */}
      {open && (
        <section
          ref={panelRef}
          role="dialog"
          aria-label="Aston Asisten AI Aston Inn Mataram"
          style={
            panelPos
              ? { left: `${panelPos.x}px`, top: `${panelPos.y}px` }
              : undefined
          }
          className={`fixed z-50 w-[calc(100vw-1.5rem)] sm:w-[430px] h-[min(74vh,640px)] sm:h-[min(78vh,680px)] rounded-2xl border border-[#254578] bg-[#0B1B36] shadow-2xl shadow-black/60 flex flex-col overflow-hidden ${
            panelPos
              ? ''
              : 'right-3 left-3 sm:left-auto sm:right-6 bottom-[4.5rem] md:bottom-6'
          }`}
        >
          {/* Draggable Header */}
          <header
            onPointerDown={handlePanelHeaderPointerDown}
            onPointerMove={handlePanelHeaderPointerMove}
            onPointerUp={handlePanelHeaderPointerUp}
            onPointerCancel={handlePanelHeaderPointerUp}
            className={`px-3 sm:px-4 py-3 bg-[#0E2242] border-b border-[#1E3A63] flex items-center justify-between gap-2 shrink-0 touch-none select-none ${
              isDraggingPanel ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <GripVertical
                className="w-4 h-4 text-slate-400/70 shrink-0"
                aria-hidden="true"
              />
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#E7C675] to-[#B88934] text-[#081428] flex items-center justify-center shrink-0 shadow">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-white leading-tight flex items-center gap-1.5">
                  <span>Aston</span>
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" />
                </h2>
                <p className="text-[11px] text-[#E7C675] truncate">
                  Asisten AI · Geser untuk pindah
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {isRegisteredActive && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setVoiceReplyEnabled((v) => {
                        if (v && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                          window.speechSynthesis.cancel();
                        }
                        return !v;
                      });
                    }}
                    title={voiceReplyEnabled ? 'Matikan suara jawaban Aston' : 'Aktifkan suara jawaban Aston'}
                    aria-label="Toggle suara jawaban"
                    className={`w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors ${
                      voiceReplyEnabled
                        ? 'bg-[#D4A853] text-[#081428]'
                        : 'bg-[#132B52] text-slate-300 hover:text-white'
                    }`}
                  >
                    {voiceReplyEnabled ? (
                      <Volume2 className="w-4 h-4" />
                    ) : (
                      <VolumeX className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetChat}
                    title="Percakapan baru"
                    aria-label="Mulai ulang chat Aston"
                    className="w-8 h-8 rounded-lg bg-[#132B52] text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Tutup Aston"
                className="w-8 h-8 rounded-lg bg-[#132B52] text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Body: Unauthenticated Intro vs Full Chat */}
          {!isRegisteredActive ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#E7C675] to-[#B88934] text-[#081428] flex items-center justify-center shadow-lg">
                <Sparkles className="w-8 h-8" />
              </div>
              <div className="space-y-1.5 max-w-xs">
                <h3 className="text-base font-bold text-white">
                  Halo, saya Aston!
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Saya asisten AI resmi <strong className="text-[#E7C675]">Aston Inn Mataram</strong>.
                  Silakan masuk ke akun Anda terlebih dahulu agar saya dapat menampilkan laporan dan
                  membantu input data sesuai hak akses Anda.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenLogin();
                }}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E7C675] text-[#081428] text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <LogIn className="w-4 h-4" />
                <span>Masuk Akun</span>
              </button>
            </div>
          ) : (
            <>
              {/* Message List */}
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-[#D4A853] text-[#081428] font-medium rounded-br-sm'
                          : msg.isError
                            ? 'bg-rose-500/15 border border-rose-400/35 text-rose-200 rounded-bl-sm'
                            : 'bg-[#132B52] border border-[#254578] text-slate-100 rounded-bl-sm'
                      }`}
                    >
                      {msg.photoPreview && (
                        <div className="mb-2">
                          <img
                            src={msg.photoPreview}
                            alt={msg.photoFileName || 'Foto lampiran'}
                            className="max-h-40 rounded-lg border border-black/20 object-cover"
                          />
                        </div>
                      )}
                      {msg.role === 'user' ? (
                        <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                      ) : (
                        renderSafeRichText(msg.text)
                      )}
                    </div>

                    {/* Inline Rich & Live Interactive Cards */}
                    {msg.cards && msg.cards.length > 0 && (
                      <div className="w-full max-w-[96%]">
                        {msg.cards.map((card) => {
                          if (card.kind === 'speedtest_live') {
                            return (
                              <AstonSpeedtestCardView
                                key={card.id}
                                card={card}
                                onNavigate={handleNavigate}
                              />
                            );
                          }
                          if (card.kind === 'signal_live') {
                            return (
                              <AstonSignalQualityCardView
                                key={card.id}
                                card={card}
                                onNavigate={handleNavigate}
                              />
                            );
                          }
                          if (card.kind === 'pms_status') {
                            return (
                              <AstonPmsStatusCardView
                                key={card.id}
                                card={card}
                                onNavigate={handleNavigate}
                              />
                            );
                          }
                          return (
                            <AstonReportCardView
                              key={card.id}
                              card={card}
                              onNavigate={handleNavigate}
                            />
                          );
                        })}
                      </div>
                    )}

                    {/* Inline Draft Action Confirmation Cards */}
                    {msg.pendingActions && msg.pendingActions.length > 0 && (
                      <div className="w-full max-w-[96%]">
                        {msg.pendingActions.map((act) => (
                          <AstonActionConfirmCard
                            key={act.id}
                            action={act}
                            onUpdateField={(key, val) =>
                              updateActionField(msg.id, act.id, key, val)
                            }
                            onAttachPhoto={(files) =>
                              void attachPhotoToAction(msg.id, act.id, files)
                            }
                            onConfirm={() => void confirmAction(msg.id, act.id)}
                            onCancel={() => cancelAction(msg.id, act.id)}
                            onNavigate={handleNavigate}
                          />
                        ))}
                      </div>
                    )}

                    <span className="mt-1 px-1 text-[10px] text-slate-500 tabular-nums">
                      {msg.role === 'assistant' ? 'Aston · ' : ''}
                      {msg.timestamp}
                    </span>
                  </div>
                ))}

                {sending && (
                  <div className="flex items-start">
                    <div className="rounded-2xl rounded-bl-sm bg-[#132B52] border border-[#254578] px-3.5 py-2.5 text-xs text-slate-300 inline-flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E7C675]" />
                      <span>Aston sedang menyiapkan jawaban...</span>
                    </div>
                  </div>
                )}

                <div ref={endOfMessagesRef} />
              </div>

              {/* Dynamic Quick Prompt Chips */}
              {suggestions.length > 0 && messages.length <= 2 && !sending && (
                <div className="px-3 pb-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
                  {suggestions.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => void handleSendMessage(chip)}
                      className="shrink-0 px-2.5 py-1.5 rounded-full bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-[11px] font-medium text-[#E7C675] cursor-pointer transition-colors"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}

              {/* Attached Photo Preview Bar */}
              {attachedPhoto && (
                <div className="mx-3 mb-2 px-2.5 py-2 rounded-xl bg-[#0E2242] border border-[#254578] flex items-center gap-2.5 shrink-0">
                  <img
                    src={attachedPhoto.dataUrl}
                    alt="Foto terlampir"
                    className="w-10 h-10 rounded-lg object-cover border border-white/15 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-white truncate">
                      {attachedPhoto.fileName || 'Foto siap dikirim'}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Aston akan membaca & melampirkan foto ini
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachedPhoto(null)}
                    aria-label="Hapus foto lampiran"
                    className="w-6 h-6 rounded-md bg-[#132B52] text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Composer */}
              <footer className="p-3 bg-[#0E2242] border-t border-[#1E3A63] shrink-0">
                {(isRecording || isTranscribing) && (
                  <div className="mb-2 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-400/30 text-[11px] text-rose-200 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      {isTranscribing ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Mengubah suara menjadi teks...</span>
                        </>
                      ) : (
                        <>
                          <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse" />
                          <span>Mendengarkan... Bicara sekarang</span>
                        </>
                      )}
                    </span>
                    {isRecording && (
                      <button
                        type="button"
                        onClick={stopVoiceRecording}
                        className="text-[10px] font-bold underline cursor-pointer"
                      >
                        Selesai
                      </button>
                    )}
                  </div>
                )}

                <div className="flex items-end gap-1.5">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void handleAttachPhoto(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    disabled={sending}
                    title="Upload foto (struk BBM / odometer / bukti)"
                    aria-label="Upload foto ke Aston"
                    className="w-10 h-10 rounded-xl bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-slate-200 inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <ImageIcon className="w-4 h-4 text-[#E7C675]" />
                  </button>

                  <button
                    type="button"
                    onClick={toggleVoiceRecording}
                    disabled={sending || isTranscribing}
                    title={isRecording ? 'Hentikan rekaman suara' : 'Bicara ke Aston'}
                    aria-label="Mode suara Aston"
                    className={`w-10 h-10 rounded-xl border inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors disabled:opacity-50 ${
                      isRecording
                        ? 'bg-rose-600 border-rose-400 text-white animate-pulse'
                        : 'bg-[#132B52] hover:bg-[#193768] border-[#254578] text-slate-200'
                    }`}
                  >
                    {isRecording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>

                  <textarea
                    rows={1}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendMessage();
                      }
                    }}
                    placeholder="Ketik atau bicara ke Aston..."
                    className="flex-1 min-h-[40px] max-h-24 resize-none px-3 py-2.5 rounded-xl bg-[#0B1B36] border border-[#254578] text-white placeholder-slate-400 text-xs focus:outline-none focus:border-[#D4A853]"
                  />

                  <button
                    type="button"
                    onClick={() => void handleSendMessage()}
                    disabled={sending || (!inputText.trim() && !attachedPhoto)}
                    aria-label="Kirim pesan ke Aston"
                    className="w-10 h-10 rounded-xl bg-[#D4A853] hover:bg-[#E7C675] text-[#081428] inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors disabled:opacity-45"
                  >
                    {sending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </footer>
            </>
          )}
        </section>
      )}
    </div>
  );
};
