import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clipboard,
  Cpu,
  Download,
  FolderLock,
  Gauge,
  Hand,
  Keyboard,
  Lock,
  Maximize2,
  Minimize2,
  MonitorUp,
  MousePointer2,
  PhoneOff,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Unlock,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  BANDWIDTH_PRESETS,
  BandwidthMode,
  ConnectionPhase,
  FileTransferItem,
  RemoteInputEvent,
  RemoteInputLog,
  RemotePointerState,
  SessionRole,
  WebRtcTelemetry,
} from '../types/remote';
import { formatDeskId, formatDuration } from '../utils/format';
import { EncryptedFilePanel } from './EncryptedFilePanel';

interface RemoteSessionViewProps {
  role: SessionRole;
  phase: ConnectionPhase;
  isHosting: boolean;
  remoteHostAgentReady: boolean;
  remoteHostSharing: boolean | null;
  supportsScreenShare: boolean;
  remotePeerName: string;
  remotePeerDeskId: string;
  safetyFingerprint: string;
  sessionStartedAt: number | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  hostHasAudio: boolean;
  remoteHasAudio: boolean;
  isInputLocked: boolean;
  isAudioMuted: boolean;
  audioVolume: number;
  bandwidthMode: BandwidthMode;
  isRemoteControlActive: boolean;
  telemetry: WebRtcTelemetry;
  remotePointer: RemotePointerState;
  inputLogs: RemoteInputLog[];
  fileTransfers: FileTransferItem[];
  onToggleInputLock: () => void;
  onToggleAudioMuted: () => void;
  onChangeAudioVolume: (v: number) => void;
  onChangeBandwidthMode: (m: BandwidthMode) => void;
  onToggleRemoteControl: () => void;
  onSendInputEvent: (evt: RemoteInputEvent) => void;
  onSendShortcut: (keys: string[]) => void;
  onSendClipboard: (text: string) => void;
  onSendFiles: (files: FileList | File[]) => void;
  onStartHosting: () => void;
  onDisconnect: () => void;
  onStopHosting: () => void;
}

type PointerControlMode = 'direct' | 'trackpad';

const IT_SHORTCUTS: Array<{ label: string; keys: string[] }> = [
  { label: 'Start', keys: ['Meta'] },
  { label: 'Alt+Tab', keys: ['Alt', 'Tab'] },
  { label: 'Win+R', keys: ['Meta', 'r'] },
  { label: 'Task Mgr', keys: ['Control', 'Shift', 'Escape'] },
  { label: 'Ctrl+C', keys: ['Control', 'c'] },
  { label: 'Ctrl+V', keys: ['Control', 'v'] },
  { label: 'Esc', keys: ['Escape'] },
];

const ZOOM_STEPS = [1, 1.8, 2.5] as const;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export const RemoteSessionView: React.FC<RemoteSessionViewProps> = ({
  role,
  phase,
  isHosting,
  remoteHostAgentReady,
  remoteHostSharing,
  supportsScreenShare,
  remotePeerName,
  remotePeerDeskId,
  safetyFingerprint,
  sessionStartedAt,
  localStream,
  remoteStream,
  hostHasAudio,
  remoteHasAudio,
  isInputLocked,
  isAudioMuted,
  audioVolume,
  bandwidthMode,
  isRemoteControlActive,
  telemetry,
  remotePointer,
  inputLogs,
  fileTransfers,
  onToggleInputLock,
  onToggleAudioMuted,
  onChangeAudioVolume,
  onChangeBandwidthMode,
  onToggleRemoteControl,
  onSendInputEvent,
  onSendShortcut,
  onSendClipboard,
  onSendFiles,
  onStartHosting,
  onDisconnect,
  onStopHosting,
}) => {
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const immersiveRootRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const mobileKeyInputRef = useRef<HTMLInputElement | null>(null);

  // Coalesced high-frequency move scheduler so cursor follows finger at 60fps without dropping final position
  const cursorRatioRef = useRef<{ xRatio: number; yRatio: number }>({ xRatio: 0.5, yRatio: 0.5 });
  const pendingMoveRef = useRef<{ xRatio: number; yRatio: number } | null>(null);
  const lastMoveSentAtRef = useRef<number>(0);
  const moveFlushTimerRef = useRef<number | null>(null);
  const lastTouchTimestampRef = useRef<number>(0);

  // Touch state machine refs
  const touchStateRef = useRef<{
    active: boolean;
    fingerCount: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    midX: number;
    midY: number;
    startTime: number;
    movedBeyondTap: boolean;
    twoFingerMoved: boolean;
    isDragging: boolean;
    longPressTimer: number | null;
    lastTapAt: number;
    lastTapX: number;
    lastTapY: number;
  }>({
    active: false,
    fingerCount: 0,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    midX: 0,
    midY: 0,
    startTime: 0,
    movedBeyondTap: false,
    twoFingerMoved: false,
    isDragging: false,
    longPressTimer: null,
    lastTapAt: 0,
    lastTapX: 0,
    lastTapY: 0,
  });

  const isComposingRef = useRef<boolean>(false);

  const [showFilesDrawer, setShowFilesDrawer] = useState(false);
  const [showMobileKeyboard, setShowMobileKeyboard] = useState(false);
  const [showHudMenu, setShowHudMenu] = useState(false);
  const [hudCollapsed, setHudCollapsed] = useState(false);

  // Default to "Ikuti Jari" (direct) on touch/all devices; user can switch to "Trackpad HP" anytime
  const [pointerMode, setPointerMode] = useState<PointerControlMode>('direct');
  const [touchButtonMode, setTouchButtonMode] = useState<0 | 2>(0);
  const [dragLockMode, setDragLockMode] = useState<boolean>(false);
  const [zoomIndex, setZoomIndex] = useState<number>(0);

  const [mobileKeyBuffer, setMobileKeyBuffer] = useState('');
  const [isImmersive, setIsImmersive] = useState<boolean>(
    () => role === 'viewer' && phase === 'connected'
  );
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [clipboardDraft, setClipboardDraft] = useState('');
  const [elapsedMs, setElapsedMs] = useState(0);

  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 720,
  });
  const [videoNativeSize, setVideoNativeSize] = useState<{ width: number; height: number }>({
    width: 16,
    height: 9,
  });

  const [viewerCursor, setViewerCursor] = useState<{
    xRatio: number;
    yRatio: number;
    visible: boolean;
    dragging: boolean;
    clickPulse: number;
  }>({
    xRatio: 0.5,
    yRatio: 0.5,
    visible: false,
    dragging: false,
    clickPulse: 0,
  });

  const isConnected = phase === 'connected';
  const zoomScale = ZOOM_STEPS[zoomIndex] ?? 1;

  // Automatically enter immersive fullscreen when viewer connects
  useEffect(() => {
    if (role === 'viewer' && phase === 'connected') {
      setIsImmersive(true);
      setShowHudMenu(false);
      setHudCollapsed(false);
    } else if (phase !== 'connected') {
      setIsImmersive(false);
      setZoomIndex(0);
      setShowHudMenu(false);
      setShowMobileKeyboard(false);
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    }
  }, [role, phase]);

  // Try native browser Fullscreen when entering immersive mode (Android Chrome / Desktop)
  useEffect(() => {
    if (!isImmersive) return;
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';

    const rootEl = immersiveRootRef.current;
    if (rootEl && typeof rootEl.requestFullscreen === 'function' && !document.fullscreenElement) {
      void rootEl.requestFullscreen().catch(() => {
        // iOS Safari or non-gesture call: CSS 100dvh portal still provides full-screen seamlessly
      });
    }

    return () => {
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overscrollBehavior = prevOverscroll;
    };
  }, [isImmersive]);

  useEffect(() => {
    const onFsChange = () => setIsNativeFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Re-attach remote/local stream whenever video element mounts/remounts (e.g. normal <-> portal switch)
  useEffect(() => {
    const video = remoteVideoRef.current;
    if (!video) return;
    if (remoteStream) {
      if (video.srcObject !== remoteStream) {
        video.srcObject = remoteStream;
      }
      video.muted = isAudioMuted;
      video.volume = audioVolume;
      void video.play().catch(() => {});
    } else {
      video.srcObject = null;
    }
  }, [remoteStream, isAudioMuted, audioVolume, isImmersive]);

  useEffect(() => {
    const video = localVideoRef.current;
    if (!video) return;
    if (localStream) {
      if (video.srcObject !== localStream) {
        video.srcObject = localStream;
      }
      video.muted = true;
      void video.play().catch(() => {});
    } else {
      video.srcObject = null;
    }
  }, [localStream, isImmersive]);

  useEffect(() => {
    if (!sessionStartedAt || phase !== 'connected') {
      setElapsedMs(0);
      return;
    }
    setElapsedMs(Date.now() - sessionStartedAt);
    const timer = setInterval(() => {
      setElapsedMs(Date.now() - sessionStartedAt);
    }, 1000);
    return () => clearInterval(timer);
  }, [sessionStartedAt, phase]);

  useEffect(() => {
    if (role !== 'host' || !isInputLocked) return;
    const blockEvent = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', blockEvent, { capture: true });
    return () => window.removeEventListener('keydown', blockEvent, { capture: true });
  }, [role, isInputLocked]);

  // Track exact viewport dimensions for sub-pixel video fit & zoom math
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [isImmersive]);

  // Sync native video aspect ratio once metadata/frames arrive
  useEffect(() => {
    if (telemetry.width > 0 && telemetry.height > 0) {
      setVideoNativeSize({ width: telemetry.width, height: telemetry.height });
    }
  }, [telemetry.width, telemetry.height]);

  useEffect(() => {
    return () => {
      if (moveFlushTimerRef.current !== null) {
        window.clearTimeout(moveFlushTimerRef.current);
      }
      if (touchStateRef.current.longPressTimer !== null) {
        window.clearTimeout(touchStateRef.current.longPressTimer);
      }
    };
  }, []);

  // Compute exact fitted video box inside stage (zero letterbox mismatch)
  const fittedVideoBox = useMemo(() => {
    const sw = Math.max(1, stageSize.width);
    const sh = Math.max(1, stageSize.height);
    const vw = Math.max(1, videoNativeSize.width);
    const vh = Math.max(1, videoNativeSize.height);
    const videoAspect = vw / vh;
    const stageAspect = sw / sh;

    let boxWidth = sw;
    let boxHeight = sh;
    if (stageAspect > videoAspect) {
      boxHeight = sh;
      boxWidth = boxHeight * videoAspect;
    } else {
      boxWidth = sw;
      boxHeight = boxWidth / videoAspect;
    }

    const scaledW = boxWidth * zoomScale;
    const scaledH = boxHeight * zoomScale;

    let offsetX = (sw - scaledW) / 2;
    let offsetY = (sh - scaledH) / 2;

    if (zoomScale > 1) {
      if (scaledW > sw) {
        const desiredX = sw / 2 - viewerCursor.xRatio * scaledW;
        offsetX = clamp(desiredX, sw - scaledW, 0);
      }
      if (scaledH > sh) {
        const desiredY = sh / 2 - viewerCursor.yRatio * scaledH;
        offsetY = clamp(desiredY, sh - scaledH, 0);
      }
    }

    return {
      boxWidth,
      boxHeight,
      scaledW,
      scaledH,
      offsetX,
      offsetY,
    };
  }, [stageSize, videoNativeSize, zoomScale, viewerCursor.xRatio, viewerCursor.yRatio]);

  // Flush queued pointer position immediately (before clicks/drag end or after throttle window)
  const flushPendingMove = useCallback(() => {
    if (moveFlushTimerRef.current !== null) {
      window.clearTimeout(moveFlushTimerRef.current);
      moveFlushTimerRef.current = null;
    }
    const pending = pendingMoveRef.current;
    if (!pending) return;
    pendingMoveRef.current = null;
    lastMoveSentAtRef.current = performance.now();
    onSendInputEvent({ type: 'move', xRatio: pending.xRatio, yRatio: pending.yRatio });
  }, [onSendInputEvent]);

  const queuePointerMove = useCallback(
    (xRatio: number, yRatio: number, options?: { dragging?: boolean; immediate?: boolean }) => {
      const xr = clamp01(xRatio);
      const yr = clamp01(yRatio);
      cursorRatioRef.current = { xRatio: xr, yRatio: yr };

      setViewerCursor((prev) => ({
        ...prev,
        xRatio: xr,
        yRatio: yr,
        visible: true,
        dragging: options?.dragging ?? prev.dragging,
      }));

      if (options?.immediate) {
        pendingMoveRef.current = null;
        if (moveFlushTimerRef.current !== null) {
          window.clearTimeout(moveFlushTimerRef.current);
          moveFlushTimerRef.current = null;
        }
        lastMoveSentAtRef.current = performance.now();
        onSendInputEvent({ type: 'move', xRatio: xr, yRatio: yr });
        return;
      }

      pendingMoveRef.current = { xRatio: xr, yRatio: yr };
      const now = performance.now();
      const elapsed = now - lastMoveSentAtRef.current;
      const MIN_INTERVAL_MS = 22;

      if (elapsed >= MIN_INTERVAL_MS) {
        flushPendingMove();
      } else if (moveFlushTimerRef.current === null) {
        moveFlushTimerRef.current = window.setTimeout(() => {
          flushPendingMove();
        }, MIN_INTERVAL_MS - elapsed);
      }
    },
    [flushPendingMove, onSendInputEvent]
  );

  // Convert client (screen) coordinates into exact [0..1] ratio on the fitted/zoomed video box
  const clientToVideoRatio = useCallback(
    (clientX: number, clientY: number, stageEl: HTMLDivElement) => {
      const stageRect = stageEl.getBoundingClientRect();
      const localX = clientX - stageRect.left;
      const localY = clientY - stageRect.top;

      const xRatio = clamp01((localX - fittedVideoBox.offsetX) / Math.max(1, fittedVideoBox.scaledW));
      const yRatio = clamp01((localY - fittedVideoBox.offsetY) / Math.max(1, fittedVideoBox.scaledH));
      return { xRatio, yRatio };
    },
    [fittedVideoBox]
  );

  const toggleFullscreen = async () => {
    if (!isImmersive) {
      setIsImmersive(true);
      const targetEl = immersiveRootRef.current || viewportRef.current;
      try {
        if (targetEl && !document.fullscreenElement && targetEl.requestFullscreen) {
          await targetEl.requestFullscreen();
        }
      } catch {
        // Portal 100dvh still fills screen
      }
      return;
    }

    setIsImmersive(false);
    setZoomIndex(0);
    setShowHudMenu(false);
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // ignore
    }
  };

  const ensureNativeFullscreenOnGesture = () => {
    if (!isImmersive || document.fullscreenElement) return;
    const rootEl = immersiveRootRef.current;
    if (rootEl && typeof rootEl.requestFullscreen === 'function') {
      void rootEl.requestFullscreen().catch(() => {});
    }
  };

  // Desktop Mouse Handlers (suppressed shortly after touch to prevent synthetic double-click)
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || !isConnected) return;
    if (Date.now() - lastTouchTimestampRef.current < 750) return;
    const { xRatio, yRatio } = clientToVideoRatio(e.clientX, e.clientY, e.currentTarget);
    queuePointerMove(xRatio, yRatio);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || !isConnected) return;
    if (Date.now() - lastTouchTimestampRef.current < 750) return;
    e.currentTarget.focus();
    const { xRatio, yRatio } = clientToVideoRatio(e.clientX, e.clientY, e.currentTarget);
    cursorRatioRef.current = { xRatio, yRatio };
    pendingMoveRef.current = null;
    setViewerCursor((p) => ({
      ...p,
      xRatio,
      yRatio,
      visible: true,
      clickPulse: p.clickPulse + 1,
    }));
    onSendInputEvent({ type: 'mousedown', xRatio, yRatio, button: e.button });
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || !isConnected) return;
    if (Date.now() - lastTouchTimestampRef.current < 750) return;
    const { xRatio, yRatio } = clientToVideoRatio(e.clientX, e.clientY, e.currentTarget);
    cursorRatioRef.current = { xRatio, yRatio };
    pendingMoveRef.current = null;
    onSendInputEvent({ type: 'mouseup', xRatio, yRatio, button: e.button });
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || !isConnected) return;
    if (Date.now() - lastTouchTimestampRef.current < 750) return;
    const { xRatio, yRatio } = clientToVideoRatio(e.clientX, e.clientY, e.currentTarget);
    onSendInputEvent({ type: 'dblclick', xRatio, yRatio, button: 0 });
  };

  // Mobile Touch Engine: "Ikuti Jari" (Direct) & "Trackpad HP" (Relative) + Multi-touch Scroll & Right-Click
  const clearLongPressTimer = () => {
    if (touchStateRef.current.longPressTimer !== null) {
      window.clearTimeout(touchStateRef.current.longPressTimer);
      touchStateRef.current.longPressTimer = null;
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || !isConnected) return;
    lastTouchTimestampRef.current = Date.now();
    ensureNativeFullscreenOnGesture();

    const ts = touchStateRef.current;
    clearLongPressTimer();

    if (e.touches.length >= 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      if (ts.isDragging) {
        flushPendingMove();
        onSendInputEvent({
          type: 'mouseup',
          xRatio: cursorRatioRef.current.xRatio,
          yRatio: cursorRatioRef.current.yRatio,
          button: touchButtonMode,
        });
        ts.isDragging = false;
        setViewerCursor((p) => ({ ...p, dragging: false }));
      }
      ts.active = true;
      ts.fingerCount = 2;
      ts.midX = midX;
      ts.midY = midY;
      ts.startTime = performance.now();
      ts.twoFingerMoved = false;
      ts.movedBeyondTap = true;
      return;
    }

    const touch = e.touches[0];
    if (!touch) return;

    ts.active = true;
    ts.fingerCount = 1;
    ts.startX = touch.clientX;
    ts.startY = touch.clientY;
    ts.lastX = touch.clientX;
    ts.lastY = touch.clientY;
    ts.startTime = performance.now();
    ts.movedBeyondTap = false;
    ts.twoFingerMoved = false;
    ts.isDragging = false;

    let targetRatio = cursorRatioRef.current;
    if (pointerMode === 'direct') {
      targetRatio = clientToVideoRatio(touch.clientX, touch.clientY, e.currentTarget);
      queuePointerMove(targetRatio.xRatio, targetRatio.yRatio, { immediate: true });
    } else {
      setViewerCursor((p) => ({ ...p, visible: true }));
    }

    if (dragLockMode) {
      ts.isDragging = true;
      setViewerCursor((p) => ({ ...p, dragging: true }));
      onSendInputEvent({
        type: 'mousedown',
        xRatio: targetRatio.xRatio,
        yRatio: targetRatio.yRatio,
        button: touchButtonMode,
      });
    } else {
      ts.longPressTimer = window.setTimeout(() => {
        if (!ts.active || ts.fingerCount !== 1 || ts.movedBeyondTap) return;
        ts.isDragging = true;
        setViewerCursor((p) => ({
          ...p,
          dragging: true,
          clickPulse: p.clickPulse + 1,
        }));
        flushPendingMove();
        onSendInputEvent({
          type: 'mousedown',
          xRatio: cursorRatioRef.current.xRatio,
          yRatio: cursorRatioRef.current.yRatio,
          button: touchButtonMode,
        });
      }, 380);
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || !isConnected) return;
    lastTouchTimestampRef.current = Date.now();
    const ts = touchStateRef.current;
    if (!ts.active) return;

    if (e.touches.length >= 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      const dMidX = midX - ts.midX;
      const dMidY = midY - ts.midY;
      ts.midX = midX;
      ts.midY = midY;
      if (Math.hypot(dMidX, dMidY) > 2) {
        ts.twoFingerMoved = true;
        onSendInputEvent({
          type: 'scroll',
          deltaY: -dMidY * 2.2,
          deltaX: -dMidX * 2.2,
        });
      }
      return;
    }

    const touch = e.touches[0];
    if (!touch || ts.fingerCount !== 1) return;

    const totalDist = Math.hypot(touch.clientX - ts.startX, touch.clientY - ts.startY);
    if (totalDist > 10) {
      ts.movedBeyondTap = true;
      if (!ts.isDragging) {
        clearLongPressTimer();
      }
    }

    if (pointerMode === 'direct') {
      const { xRatio, yRatio } = clientToVideoRatio(touch.clientX, touch.clientY, e.currentTarget);
      queuePointerMove(xRatio, yRatio, { dragging: ts.isDragging });
    } else {
      const dx = touch.clientX - ts.lastX;
      const dy = touch.clientY - ts.lastY;
      // Trackpad acceleration scales smoothly with finger speed while staying steady on slow precision moves
      const speed = Math.hypot(dx, dy);
      const gain = speed > 18 ? 1.8 : speed > 6 ? 1.35 : 1.05;
      const dRatioX = (dx * gain) / Math.max(220, fittedVideoBox.boxWidth);
      const dRatioY = (dy * gain) / Math.max(150, fittedVideoBox.boxHeight);
      const nextX = clamp01(cursorRatioRef.current.xRatio + dRatioX);
      const nextY = clamp01(cursorRatioRef.current.yRatio + dRatioY);
      queuePointerMove(nextX, nextY, { dragging: ts.isDragging });
    }

    ts.lastX = touch.clientX;
    ts.lastY = touch.clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || !isConnected) return;
    lastTouchTimestampRef.current = Date.now();
    const ts = touchStateRef.current;
    clearLongPressTimer();

    if (ts.fingerCount >= 2) {
      if (e.touches.length === 0) {
        if (!ts.twoFingerMoved && performance.now() - ts.startTime < 380) {
          flushPendingMove();
          setViewerCursor((p) => ({ ...p, clickPulse: p.clickPulse + 1 }));
          onSendInputEvent({
            type: 'click',
            xRatio: cursorRatioRef.current.xRatio,
            yRatio: cursorRatioRef.current.yRatio,
            button: 2,
          });
        }
        ts.active = false;
        ts.fingerCount = 0;
      }
      return;
    }

    const touch = e.changedTouches[0];
    if (pointerMode === 'direct' && touch && ts.movedBeyondTap) {
      const finalRatio = clientToVideoRatio(touch.clientX, touch.clientY, e.currentTarget);
      queuePointerMove(finalRatio.xRatio, finalRatio.yRatio, { immediate: true, dragging: false });
    } else {
      flushPendingMove();
    }

    const finalPos = cursorRatioRef.current;

    if (ts.isDragging) {
      ts.isDragging = false;
      setViewerCursor((p) => ({ ...p, dragging: false }));
      onSendInputEvent({
        type: 'mouseup',
        xRatio: finalPos.xRatio,
        yRatio: finalPos.yRatio,
        button: touchButtonMode,
      });
      ts.active = false;
      return;
    }

    if (!ts.movedBeyondTap) {
      const now = performance.now();
      const tapX = touch ? touch.clientX : ts.startX;
      const tapY = touch ? touch.clientY : ts.startY;
      const isDoubleTap =
        touchButtonMode === 0 &&
        now - ts.lastTapAt < 320 &&
        Math.hypot(tapX - ts.lastTapX, tapY - ts.lastTapY) < 28;

      setViewerCursor((p) => ({ ...p, visible: true, clickPulse: p.clickPulse + 1 }));

      if (isDoubleTap) {
        ts.lastTapAt = 0;
        onSendInputEvent({
          type: 'dblclick',
          xRatio: finalPos.xRatio,
          yRatio: finalPos.yRatio,
          button: 0,
        });
      } else {
        ts.lastTapAt = now;
        ts.lastTapX = tapX;
        ts.lastTapY = tapY;
        onSendInputEvent({
          type: 'click',
          xRatio: finalPos.xRatio,
          yRatio: finalPos.yRatio,
          button: touchButtonMode,
        });
      }
    }

    ts.active = false;
  };

  const handleTouchCancel = () => {
    clearLongPressTimer();
    const ts = touchStateRef.current;
    if (ts.isDragging) {
      ts.isDragging = false;
      setViewerCursor((p) => ({ ...p, dragging: false }));
      onSendInputEvent({
        type: 'mouseup',
        xRatio: cursorRatioRef.current.xRatio,
        yRatio: cursorRatioRef.current.yRatio,
        button: touchButtonMode,
      });
    }
    ts.active = false;
    ts.fingerCount = 0;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || !isConnected) return;
    e.preventDefault();
    onSendInputEvent({ type: 'scroll', deltaY: e.deltaY, deltaX: e.deltaX });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || !isConnected) return;
    e.preventDefault();
    if (e.key === 'Control' || e.key === 'Shift' || e.key === 'Alt' || e.key === 'Meta') {
      return;
    }
    onSendInputEvent({
      type: 'keydown',
      key: e.key,
      code: e.code,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      shiftKey: e.shiftKey,
      metaKey: e.metaKey,
    });
  };

  const sendMobileTypedText = useCallback(
    (text: string) => {
      if (!text) return;
      if (text.length === 1) {
        onSendInputEvent({ type: 'keydown', key: text });
      } else {
        onSendInputEvent({ type: 'text', text });
      }
    },
    [onSendInputEvent]
  );

  // Interactive Stage Renderer (shared cleanly between Normal card layout and Immersive Fullscreen Portal)
  const renderViewportStage = (fullscreenLayout: boolean) => (
    <div
      ref={viewportRef}
      tabIndex={0}
      onMouseMove={handleMouseMove}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onDoubleClick={handleDoubleClick}
      onContextMenu={(e) => {
        if (role === 'viewer' && isRemoteControlActive && isConnected) {
          e.preventDefault();
        }
      }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      onWheel={handleWheel}
      onKeyDown={handleKeyDown}
      className={
        fullscreenLayout
          ? 'relative w-full h-full bg-black overflow-hidden touch-none select-none focus:outline-none'
          : 'relative bg-[#071122] border border-[#1E3A63] rounded-2xl overflow-hidden aspect-video w-full flex items-center justify-center touch-none select-none focus:outline-none focus:border-[#D4A853]'
      }
    >
      {role === 'viewer' ? (
        remoteStream ? (
          <div
            style={{
              width: `${fittedVideoBox.boxWidth}px`,
              height: `${fittedVideoBox.boxHeight}px`,
              transform: `translate3d(${fittedVideoBox.offsetX}px, ${fittedVideoBox.offsetY}px, 0) scale(${zoomScale})`,
              transformOrigin: '0 0',
            }}
            className={`absolute top-0 left-0 will-change-transform ${
              isRemoteControlActive && isConnected ? 'cursor-crosshair' : 'cursor-default'
            }`}
          >
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) {
                  setVideoNativeSize({ width: v.videoWidth, height: v.videoHeight });
                }
              }}
              onResize={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) {
                  setVideoNativeSize({ width: v.videoWidth, height: v.videoHeight });
                }
              }}
              className="w-full h-full block object-fill pointer-events-none"
            />

            {/* Crisp on-screen remote mouse cursor feedback */}
            {viewerCursor.visible && isRemoteControlActive && isConnected && (
              <div
                style={{
                  left: `${viewerCursor.xRatio * 100}%`,
                  top: `${viewerCursor.yRatio * 100}%`,
                  transform: `translate(-2px, -2px) scale(${1 / zoomScale})`,
                }}
                className="pointer-events-none absolute z-10 origin-top-left"
              >
                <div
                  className={`w-6 h-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-transform duration-75 flex items-center justify-center ${
                    viewerCursor.dragging
                      ? 'border-amber-300 bg-amber-400/25 scale-125 shadow-[0_0_0_2px_rgba(0,0,0,0.65)]'
                      : 'border-[#E7C675] bg-[#D4A853]/20 shadow-[0_0_0_2px_rgba(0,0,0,0.65)]'
                  }`}
                >
                  <div className="w-1.5 h-1.5 rounded-full bg-white shadow" />
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 px-4 text-center">
            <p className="text-xs sm:text-sm font-medium text-slate-200">
              {remoteHostSharing === false
                ? 'PC tujuan sudah terhubung, tetapi belum membagikan layar.'
                : isConnected
                  ? 'Tersambung — menunggu frame layar dari PC tujuan…'
                  : 'Menghubungkan layar…'}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-400 max-w-md">
              {remoteHostSharing === false
                ? 'Minta pengguna di PC tujuan klik tombol "Bagikan Layar Sekarang" lalu pilih Entire Screen.'
                : 'Pastikan PC tujuan sudah klik Bagikan Layar. Jika berbeda jaringan/hotspot, koneksi mungkin terhambat firewall.'}
            </p>
          </div>
        )
      ) : (
        <>
          {localStream ? (
            <div
              style={{
                width: `${fittedVideoBox.boxWidth}px`,
                height: `${fittedVideoBox.boxHeight}px`,
                transform: `translate3d(${fittedVideoBox.offsetX}px, ${fittedVideoBox.offsetY}px, 0)`,
                transformOrigin: '0 0',
              }}
              className="absolute top-0 left-0"
            >
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (v.videoWidth > 0 && v.videoHeight > 0) {
                    setVideoNativeSize({ width: v.videoWidth, height: v.videoHeight });
                  }
                }}
                className="w-full h-full block object-fill opacity-90 pointer-events-none"
              />

              {remotePointer.visible && isConnected && (
                <div
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
                  style={{
                    left: `${remotePointer.xRatio * 100}%`,
                    top: `${remotePointer.yRatio * 100}%`,
                  }}
                >
                  <div className="w-4 h-4 rounded-full border-2 border-[#E7C675] bg-[#D4A853]/30" />
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 px-4 text-center">
              <p className="text-xs sm:text-sm text-slate-300">
                {supportsScreenShare
                  ? 'Layar PC ini belum dibagikan ke sesi.'
                  : 'Berbagi layar hanya tersedia di browser desktop HTTPS atau localhost.'}
              </p>
              {supportsScreenShare && (
                <button
                  type="button"
                  onClick={onStartHosting}
                  className="inline-flex items-center gap-2 px-4 min-h-[42px] rounded-xl text-xs font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] cursor-pointer"
                >
                  <MonitorUp className="w-4 h-4" />
                  Bagikan Layar Sekarang
                </button>
              )}
            </div>
          )}

          {isInputLocked && (
            <div
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="absolute inset-0 bg-[#040B17]/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 text-center z-20 select-none"
            >
              <Lock className="w-8 h-8 text-red-400 mb-3" />
              <p className="text-base font-semibold text-white">Input Lokal Dikunci</p>
              <p className="text-xs text-slate-400 mt-1">Shift + Esc untuk buka darurat</p>
            </div>
          )}
        </>
      )}

      {!fullscreenLayout && bandwidthMode === 'data-saver' && (
        <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-amber-600/90 text-white text-[11px] font-medium inline-flex items-center gap-1 pointer-events-none">
          <Gauge className="w-3 h-3" />
          Hemat Data
        </div>
      )}
    </div>
  );

  // Immersive Fullscreen Portal (Auto-activated on Mobile & Desktop Viewer Connect)
  if (isImmersive && role === 'viewer' && isConnected && typeof document !== 'undefined') {
    return createPortal(
      <div
        ref={immersiveRootRef}
        className="fixed inset-0 z-[120] w-screen h-[100dvh] bg-black overflow-hidden select-none overscroll-none"
      >
        {/* Edge-to-Edge Remote Screen & Touch Mouse Surface */}
        {renderViewportStage(true)}

        {/* Top Floating Translucent HUD Bar (Safe-Area Aware & Collapsible) */}
        <div className="fixed top-[max(0.5rem,env(safe-area-inset-top))] left-2 right-2 z-30 flex flex-col items-center pointer-events-none gap-2">
          {hudCollapsed ? (
            <div className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#081428]/80 backdrop-blur-md border border-white/15 shadow-lg">
              <button
                type="button"
                onClick={() => setHudCollapsed(false)}
                className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold text-white whitespace-nowrap cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5 text-[#E7C675]" />
                <span>{pointerMode === 'direct' ? 'Ikuti Jari' : 'Trackpad'}</span>
              </button>
              <button
                type="button"
                onClick={onDisconnect}
                aria-label="Putuskan sesi"
                className="w-7 h-7 rounded-full bg-red-600 text-white flex items-center justify-center cursor-pointer"
              >
                <PhoneOff className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="pointer-events-auto max-w-full flex items-center gap-1.5 px-2 py-1.5 rounded-2xl bg-[#081428]/85 backdrop-blur-md border border-white/15 shadow-2xl overflow-x-auto no-scrollbar">
              {/* Collapse HUD */}
              <button
                type="button"
                onClick={() => {
                  setHudCollapsed(true);
                  setShowHudMenu(false);
                }}
                aria-label="Perkecil bar kontrol"
                className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-xl bg-[#132B52] text-slate-300 hover:text-white shrink-0 cursor-pointer"
              >
                <ChevronUp className="w-4 h-4" />
              </button>

              {/* Mouse Mode Toggle: Ikuti Jari vs Trackpad HP */}
              <button
                type="button"
                onClick={() => setPointerMode((m) => (m === 'direct' ? 'trackpad' : 'direct'))}
                className={`inline-flex items-center gap-1.5 px-2.5 min-h-[36px] rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  pointerMode === 'direct'
                    ? 'bg-[#D4A853] text-[#081428] border-[#D4A853]'
                    : 'bg-[#132B52] text-[#E7C675] border-[#254578]'
                }`}
              >
                {pointerMode === 'direct' ? (
                  <Hand className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <MousePointer2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{pointerMode === 'direct' ? 'Ikuti Jari' : 'Trackpad'}</span>
              </button>

              {/* Left / Right Tap Click Mode */}
              <button
                type="button"
                onClick={() => setTouchButtonMode((m) => (m === 0 ? 2 : 0))}
                className={`inline-flex items-center px-2.5 min-h-[36px] rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                  touchButtonMode === 2
                    ? 'bg-amber-500 text-[#081428] border-amber-400'
                    : 'bg-[#132B52] text-slate-200 border-[#254578]'
                }`}
              >
                {touchButtonMode === 2 ? 'Klik Kanan' : 'Klik Kiri'}
              </button>

              {/* Drag / Select Lock */}
              <button
                type="button"
                onClick={() => setDragLockMode((d) => !d)}
                className={`inline-flex items-center px-2.5 min-h-[36px] rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                  dragLockMode
                    ? 'bg-emerald-500 text-[#04140d] border-emerald-400'
                    : 'bg-[#132B52] text-slate-200 border-[#254578]'
                }`}
              >
                Drag
              </button>

              {/* Mobile Virtual Keyboard Toggle */}
              <button
                type="button"
                onClick={() => {
                  setShowMobileKeyboard((v) => !v);
                  setShowHudMenu(false);
                  setTimeout(() => mobileKeyInputRef.current?.focus(), 60);
                }}
                className={`inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                  showMobileKeyboard
                    ? 'bg-[#D4A853] text-[#081428] border-[#D4A853]'
                    : 'bg-[#132B52] text-slate-200 border-[#254578]'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5 shrink-0" />
                <span>Ketik</span>
              </button>

              {/* Zoom Toggle (Auto-follows cursor in Trackpad mode) */}
              <button
                type="button"
                onClick={() => setZoomIndex((idx) => (idx + 1) % ZOOM_STEPS.length)}
                className={`inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                  zoomScale > 1
                    ? 'bg-[#D4A853] text-[#081428] border-[#D4A853]'
                    : 'bg-[#132B52] text-slate-200 border-[#254578]'
                }`}
              >
                <ZoomIn className="w-3.5 h-3.5 shrink-0" />
                <span>{zoomScale}×</span>
              </button>

              {/* More Controls Drawer Toggle */}
              <button
                type="button"
                onClick={() => {
                  setShowHudMenu((v) => !v);
                  setShowMobileKeyboard(false);
                }}
                className={`inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                  showHudMenu
                    ? 'bg-[#D4A853] text-[#081428] border-[#D4A853]'
                    : 'bg-[#132B52] text-slate-200 border-[#254578]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span>Menu</span>
              </button>

              {/* Exit Fullscreen to Normal Card View */}
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label="Keluar dari layar penuh"
                className="inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl text-xs font-medium bg-[#132B52] border border-[#254578] text-slate-200 hover:bg-[#193768] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Normal</span>
              </button>

              {/* Disconnect */}
              <button
                type="button"
                onClick={onDisconnect}
                aria-label="Putuskan koneksi"
                className="inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl text-xs font-semibold bg-red-600 text-white hover:bg-red-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PhoneOff className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Putus</span>
              </button>
            </div>
          )}

          {/* Warning badge if OS Control Agent isn't running on Host */}
          {!remoteHostAgentReady && !hudCollapsed && (
            <div className="pointer-events-auto max-w-md px-3 py-1.5 rounded-xl bg-amber-950/90 border border-amber-400/40 text-amber-100 text-[11px] flex items-center gap-2 shadow-lg">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="truncate">Agent OS belum aktif di PC tujuan (hanya lihat).</span>
              <a
                href="/api/remote-agent/windows"
                download="Aston-Remote-Control-Agent.bat"
                className="px-2 py-0.5 rounded bg-[#D4A853] text-[#081428] font-bold whitespace-nowrap shrink-0"
              >
                Unduh
              </a>
            </div>
          )}

          {/* Floating Mobile Keyboard Bar inside Fullscreen */}
          {showMobileKeyboard && (
            <div className="pointer-events-auto w-full max-w-lg bg-[#0B1B36]/95 backdrop-blur-md border border-[#254578] rounded-2xl p-2.5 shadow-2xl space-y-2">
              <div className="flex items-center gap-2">
                <input
                  ref={mobileKeyInputRef}
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  value={mobileKeyBuffer}
                  onCompositionStart={() => {
                    isComposingRef.current = true;
                  }}
                  onCompositionEnd={(e) => {
                    isComposingRef.current = false;
                    const text = e.currentTarget.value;
                    if (text) {
                      sendMobileTypedText(text);
                    }
                    setMobileKeyBuffer('');
                  }}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMobileKeyBuffer(val);
                    if (!isComposingRef.current && val) {
                      sendMobileTypedText(val);
                      setMobileKeyBuffer('');
                    }
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' ||
                      e.key === 'Backspace' ||
                      e.key === 'Tab' ||
                      e.key === 'Escape'
                    ) {
                      e.preventDefault();
                      onSendInputEvent({ type: 'keydown', key: e.key });
                    }
                  }}
                  placeholder="Ketik teks di HP untuk dikirim ke PC…"
                  className="flex-1 px-3 min-h-[40px] text-sm bg-[#132B52] border border-[#254578] rounded-xl text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
                <button
                  type="button"
                  onClick={() => onSendInputEvent({ type: 'keydown', key: 'Enter' })}
                  className="px-3 min-h-[40px] rounded-xl text-xs font-bold bg-[#D4A853] text-[#081428] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Enter
                </button>
                <button
                  type="button"
                  onClick={() => setShowMobileKeyboard(false)}
                  aria-label="Tutup keyboard"
                  className="w-9 h-9 rounded-xl bg-[#132B52] text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {[
                  { label: 'Backspace', action: () => onSendInputEvent({ type: 'keydown', key: 'Backspace' }) },
                  { label: 'Esc', action: () => onSendInputEvent({ type: 'keydown', key: 'Escape' }) },
                  { label: 'Tab', action: () => onSendInputEvent({ type: 'keydown', key: 'Tab' }) },
                  { label: 'Start', action: () => onSendShortcut(['Meta']) },
                  { label: 'Alt+Tab', action: () => onSendShortcut(['Alt', 'Tab']) },
                  { label: 'Ctrl+C', action: () => onSendShortcut(['Control', 'c']) },
                  { label: 'Ctrl+V', action: () => onSendShortcut(['Control', 'v']) },
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={btn.action}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold bg-[#132B52] border border-[#254578] text-[#E7C675] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Collapsible Fullscreen Menu Sheet (Shortcuts, Bandwidth, Audio, Lock, Clipboard, Files) */}
          {showHudMenu && (
            <div className="pointer-events-auto w-full max-w-lg max-h-[75dvh] overflow-y-auto bg-[#0B1B36]/95 backdrop-blur-md border border-[#254578] rounded-2xl p-3.5 shadow-2xl space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1E3A63]">
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">
                    {remotePeerName || 'Komputer Tujuan'}
                  </p>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    {remotePeerDeskId ? `${formatDeskId(remotePeerDeskId)} · ` : ''}
                    {formatDuration(elapsedMs)}
                    {telemetry.width && telemetry.height ? ` · ${telemetry.width}×${telemetry.height}` : ''}
                    {telemetry.rttMs !== null ? ` · ${telemetry.rttMs} ms` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowHudMenu(false)}
                  aria-label="Tutup menu"
                  className="w-8 h-8 rounded-lg bg-[#132B52] text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-[11px] text-slate-300 leading-relaxed bg-[#132B52]/70 border border-[#254578] rounded-xl px-3 py-2">
                <strong>Ikuti Jari:</strong> sentuh &amp; geser jari di layar untuk arahkan mouse langsung, tap untuk klik, tap 2× klik ganda, tahan 0,4 dtk untuk drag, tap 2 jari klik kanan, geser 2 jari untuk scroll.{' '}
                <strong>Trackpad:</strong> geser jari di mana saja seperti touchpad laptop.
              </p>

              {/* Quick IT Shortcuts */}
              <div>
                <p className="text-[11px] font-semibold text-slate-400 mb-1.5">Pintasan IT</p>
                <div className="flex flex-wrap gap-1.5">
                  {IT_SHORTCUTS.map((sc) => (
                    <button
                      key={sc.label}
                      type="button"
                      onClick={() => onSendShortcut(sc.keys)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold bg-[#132B52] border border-[#254578] text-[#E7C675] hover:bg-[#193768] whitespace-nowrap cursor-pointer"
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Controls: Quality, Audio, Lock, Remote Control Toggle, Files */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-1 rounded-xl bg-[#071122] border border-[#1E3A63]">
                  {(Object.keys(BANDWIDTH_PRESETS) as BandwidthMode[]).map((modeKey) => {
                    const active = bandwidthMode === modeKey;
                    const shortLabel =
                      modeKey === 'hd' ? 'HD' : modeKey === 'balanced' ? 'Normal' : 'Hemat';
                    return (
                      <button
                        key={modeKey}
                        type="button"
                        onClick={() => onChangeBandwidthMode(modeKey)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                          active
                            ? modeKey === 'data-saver'
                              ? 'bg-amber-600 text-white font-semibold'
                              : 'bg-[#D4A853] text-[#081428] font-semibold'
                            : 'text-slate-300'
                        }`}
                      >
                        {shortLabel}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={onToggleRemoteControl}
                  className={`inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl font-medium border whitespace-nowrap cursor-pointer ${
                    isRemoteControlActive
                      ? 'bg-[#D4A853]/15 text-[#E7C675] border-[#D4A853]/50'
                      : 'bg-[#132B52] text-slate-300 border-[#254578]'
                  }`}
                >
                  <MousePointer2 className="w-3.5 h-3.5" />
                  {isRemoteControlActive ? 'Kendali Aktif' : 'Mode Lihat'}
                </button>

                <button
                  type="button"
                  onClick={onToggleInputLock}
                  className={`inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl font-medium border whitespace-nowrap cursor-pointer ${
                    isInputLocked
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-[#132B52] text-slate-200 border-[#254578]'
                  }`}
                >
                  {isInputLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  {isInputLocked ? 'Terkunci' : 'Kunci PC'}
                </button>

                <button
                  type="button"
                  onClick={onToggleAudioMuted}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl font-medium border border-[#254578] bg-[#132B52] text-slate-200 whitespace-nowrap cursor-pointer"
                >
                  {isAudioMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-[#E7C675]" />}
                  {isAudioMuted ? 'Bisukan' : 'Suara'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowFilesDrawer((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl font-medium border border-[#254578] bg-[#132B52] text-slate-200 whitespace-nowrap cursor-pointer"
                >
                  <FolderLock className="w-3.5 h-3.5" />
                  File ({fileTransfers.length})
                </button>
              </div>

              {/* Clipboard Sync */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!clipboardDraft.trim()) return;
                  onSendClipboard(clipboardDraft);
                  setClipboardDraft('');
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <Clipboard className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={clipboardDraft}
                    onChange={(e) => setClipboardDraft(e.target.value)}
                    placeholder="Kirim teks clipboard ke PC…"
                    className="w-full pl-8 pr-3 min-h-[38px] text-xs bg-[#132B52] border border-[#254578] rounded-xl text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 min-h-[38px] rounded-xl font-bold bg-[#D4A853] text-[#081428] whitespace-nowrap cursor-pointer"
                >
                  <Send className="w-3 h-3" />
                  Kirim
                </button>
              </form>

              {showFilesDrawer && (
                <div className="pt-2 border-t border-[#1E3A63]">
                  <EncryptedFilePanel
                    compact
                    isConnected={isConnected}
                    safetyFingerprint={safetyFingerprint}
                    remotePeerName={remotePeerName}
                    transfers={fileTransfers}
                    onSendFiles={onSendFiles}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>,
      document.body
    );
  }

  return (
    <div className="max-w-7xl mx-auto w-full space-y-3">
      {/* Compact Session Toolbar */}
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-3 sm:p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-white truncate">
              {role === 'viewer'
                ? remotePeerName || 'Komputer Tujuan'
                : isConnected
                  ? `Diremote: ${remotePeerName || 'Pengendali'}`
                  : 'Siaga (Menunggu Koneksi)'}
            </span>

            {role === 'viewer' && isConnected && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                  remoteHostAgentReady
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                }`}
              >
                <Cpu className="w-3 h-3" aria-hidden="true" />
                {remoteHostAgentReady ? 'Kendali OS Aktif' : 'Hanya Lihat (Agent Belum Jalan)'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5 tabular-nums">
            {remotePeerDeskId && (
              <span className="font-mono text-[#E7C675]">{formatDeskId(remotePeerDeskId)}</span>
            )}
            {isConnected && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-slate-300">{formatDuration(elapsedMs)}</span>
              </>
            )}
            {safetyFingerprint && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {safetyFingerprint}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {role === 'viewer' && isConnected && (
            <button
              type="button"
              onClick={onToggleInputLock}
              className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isInputLocked
                  ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
                  : 'bg-[#132B52] text-slate-200 border-[#254578] hover:bg-[#193768]'
              }`}
            >
              {isInputLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              {isInputLocked ? 'Input Terkunci' : 'Kunci Input'}
            </button>
          )}

          {role === 'viewer' && (
            <div className="inline-flex items-center gap-2 px-2.5 min-h-[40px] rounded-xl border border-[#254578] bg-[#132B52]">
              <button
                type="button"
                onClick={onToggleAudioMuted}
                className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                  isAudioMuted ? 'text-slate-400' : 'text-[#E7C675]'
                }`}
              >
                {isAudioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                {isAudioMuted ? 'Bisukan' : 'Suara'}
              </button>
              {!isAudioMuted && (
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={audioVolume}
                  onChange={(e) => onChangeAudioVolume(Number(e.target.value))}
                  aria-label="Volume suara"
                  className="w-14 accent-[#D4A853] cursor-pointer"
                />
              )}
              {!remoteHasAudio && isConnected && (
                <span className="text-[11px] text-slate-400">(Mati)</span>
              )}
            </div>
          )}

          {/* Bandwidth Mode */}
          <div className="inline-flex items-center p-1 rounded-xl bg-[#071122] border border-[#1E3A63]">
            {(Object.keys(BANDWIDTH_PRESETS) as BandwidthMode[]).map((modeKey) => {
              const active = bandwidthMode === modeKey;
              const shortLabel =
                modeKey === 'hd' ? 'HD' : modeKey === 'balanced' ? 'Normal' : 'Hemat';
              return (
                <button
                  key={modeKey}
                  type="button"
                  onClick={() => onChangeBandwidthMode(modeKey)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? modeKey === 'data-saver'
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'bg-[#D4A853] text-[#081428] font-semibold shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>

          {role === 'viewer' && (
            <>
              <button
                type="button"
                onClick={onToggleRemoteControl}
                className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isRemoteControlActive
                    ? 'bg-[#D4A853]/15 text-[#E7C675] border-[#D4A853]/50'
                    : 'bg-[#132B52] text-slate-300 border-[#254578] hover:bg-[#193768]'
                }`}
              >
                <MousePointer2 className="w-3.5 h-3.5" />
                {isRemoteControlActive ? 'Kendali' : 'Lihat'}
              </button>

              <button
                type="button"
                onClick={() => setPointerMode((m) => (m === 'direct' ? 'trackpad' : 'direct'))}
                className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  pointerMode === 'direct'
                    ? 'bg-[#D4A853]/15 text-[#E7C675] border-[#D4A853]/50'
                    : 'bg-[#132B52] text-slate-200 border-[#254578]'
                }`}
              >
                <Hand className="w-3.5 h-3.5" />
                {pointerMode === 'direct' ? 'Ikuti Jari' : 'Trackpad'}
              </button>

              <button
                type="button"
                onClick={() => setTouchButtonMode((m) => (m === 0 ? 2 : 0))}
                className={`inline-flex items-center px-3 min-h-[40px] rounded-xl text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer ${
                  touchButtonMode === 2
                    ? 'bg-[#D4A853] text-[#081428] border-[#D4A853]'
                    : 'bg-[#132B52] text-slate-200 border-[#254578]'
                }`}
              >
                {touchButtonMode === 2 ? 'Tap: Kanan' : 'Tap: Kiri'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowMobileKeyboard((v) => !v);
                  setTimeout(() => mobileKeyInputRef.current?.focus(), 60);
                }}
                className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showMobileKeyboard
                    ? 'bg-[#D4A853] text-[#081428] border-[#D4A853]'
                    : 'bg-[#132B52] text-slate-200 border-[#254578] hover:bg-[#193768]'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
                Ketik
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowFilesDrawer((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showFilesDrawer
                ? 'bg-[#D4A853] text-[#081428] border-[#D4A853]'
                : 'bg-[#132B52] text-slate-200 border-[#254578] hover:bg-[#193768]'
            }`}
          >
            <FolderLock className="w-3.5 h-3.5" />
            File ({fileTransfers.length})
          </button>

          {role === 'viewer' && (
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isImmersive || isNativeFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              {isImmersive || isNativeFullscreen ? 'Normal' : 'Layar Penuh'}
            </button>
          )}

          <button
            type="button"
            onClick={role === 'viewer' || isConnected ? onDisconnect : onStopHosting}
            className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            {role === 'viewer' || isConnected ? 'Putuskan' : 'Stop'}
          </button>
        </div>
      </div>

      {/* Warning if host OS agent isn't running yet */}
      {role === 'viewer' && isConnected && !remoteHostAgentReady && (
        <div className="bg-[#0E2242] border border-amber-400/35 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 min-w-0 text-amber-100">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <p className="leading-snug">
              PC tujuan sedang berbagi layar lewat browser tanpa <strong>Agent Kendali OS</strong>.
              Untuk menggerakkan mouse &amp; mengetik nyata di Windows/Mac/Linux tujuan, jalankan{' '}
              <span className="font-mono text-[#E7C675]">Aston-Remote-Control-Agent.bat</span> di PC tujuan.
            </p>
          </div>
          <a
            href="/api/remote-agent/windows"
            download="Aston-Remote-Control-Agent.bat"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] text-[#081428] font-bold hover:bg-[#E2BA6A] whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Agent Windows
          </a>
        </div>
      )}

      {/* IT Quick Shortcuts Row */}
      {role === 'viewer' && isConnected && isRemoteControlActive && (
        <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400 mr-1.5">Pintasan IT:</span>
          {IT_SHORTCUTS.map((sc) => (
            <button
              key={sc.label}
              type="button"
              onClick={() => onSendShortcut(sc.keys)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold bg-[#132B52] border border-[#254578] text-[#E7C675] hover:bg-[#193768] transition-colors whitespace-nowrap cursor-pointer"
            >
              {sc.label}
            </button>
          ))}
        </div>
      )}

      {/* Mobile Virtual Keyboard Input Bar */}
      {role === 'viewer' && showMobileKeyboard && isConnected && (
        <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-3 flex items-center gap-2">
          <input
            ref={mobileKeyInputRef}
            type="text"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            value={mobileKeyBuffer}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              const text = e.currentTarget.value;
              if (text) {
                sendMobileTypedText(text);
              }
              setMobileKeyBuffer('');
            }}
            onChange={(e) => {
              const val = e.target.value;
              setMobileKeyBuffer(val);
              if (!isComposingRef.current && val) {
                sendMobileTypedText(val);
                setMobileKeyBuffer('');
              }
            }}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' ||
                e.key === 'Backspace' ||
                e.key === 'Tab' ||
                e.key === 'Escape'
              ) {
                e.preventDefault();
                onSendInputEvent({ type: 'keydown', key: e.key });
              }
            }}
            placeholder="Ketik teks untuk dikirim ke PC…"
            className="flex-1 px-3 min-h-[42px] text-sm bg-[#132B52] border border-[#254578] rounded-xl text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853]"
          />
          <button
            type="button"
            onClick={() => onSendInputEvent({ type: 'keydown', key: 'Enter' })}
            className="px-3 min-h-[42px] rounded-xl text-xs font-bold bg-[#D4A853] text-[#081428] whitespace-nowrap cursor-pointer"
          >
            Enter
          </button>
        </div>
      )}

      {/* Viewport + File Drawer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        <div
          className={
            showFilesDrawer ? 'lg:col-span-8 flex flex-col gap-3' : 'lg:col-span-12 flex flex-col gap-3'
          }
        >
          {renderViewportStage(false)}

          {/* Stats & Clipboard */}
          <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300 tabular-nums">
              <span>
                <strong className="font-mono text-white">
                  {telemetry.width && telemetry.height ? `${telemetry.width}×${telemetry.height}` : '—'}
                </strong>
              </span>
              <span>
                <strong className="font-mono text-white">{telemetry.fps || 0}</strong> fps
              </span>
              <span>
                <strong className="font-mono text-white">{telemetry.bitrateKbps || 0}</strong> kbps
              </span>
              <span>
                <strong className="font-mono text-white">
                  {telemetry.rttMs !== null ? `${telemetry.rttMs} ms` : '—'}
                </strong>
              </span>
              {role === 'host' && isHosting && (
                <span>Audio: {hostHasAudio ? 'Aktif' : 'Mati'}</span>
              )}
            </div>

            {isConnected && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!clipboardDraft.trim()) return;
                  onSendClipboard(clipboardDraft);
                  setClipboardDraft('');
                }}
                className="flex items-center gap-2 shrink-0"
              >
                <div className="relative flex-1 sm:flex-initial">
                  <Clipboard className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={clipboardDraft}
                    onChange={(e) => setClipboardDraft(e.target.value)}
                    placeholder="Kirim teks clipboard…"
                    className="pl-8 pr-3 min-h-[36px] text-xs bg-[#132B52] border border-[#254578] rounded-lg text-white placeholder:text-slate-400 focus:outline-none focus:border-[#D4A853] w-full sm:w-48"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 min-h-[36px] rounded-lg text-xs font-bold bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A] whitespace-nowrap cursor-pointer"
                >
                  <Send className="w-3 h-3" />
                  Kirim
                </button>
              </form>
            )}
          </div>

          {/* Host Input Activity */}
          {role === 'host' && inputLogs.length > 0 && (
            <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl px-4 py-3 text-xs text-slate-300 space-y-1 max-h-24 overflow-y-auto">
              {inputLogs.slice(0, 4).map((log) => (
                <div key={log.id} className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="truncate">{log.detail}</span>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                    {new Date(log.timestamp).toLocaleTimeString('id-ID')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {showFilesDrawer && (
          <div className="lg:col-span-4">
            <EncryptedFilePanel
              compact
              isConnected={isConnected}
              safetyFingerprint={safetyFingerprint}
              remotePeerName={remotePeerName}
              transfers={fileTransfers}
              onSendFiles={onSendFiles}
            />
          </div>
        )}
      </div>
    </div>
  );
};
