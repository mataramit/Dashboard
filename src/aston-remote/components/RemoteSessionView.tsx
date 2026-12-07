import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Clipboard,
  Cpu,
  Download,
  FolderLock,
  Gauge,
  Keyboard,
  Lock,
  Maximize2,
  Minimize2,
  MousePointer2,
  PhoneOff,
  Send,
  ShieldCheck,
  Unlock,
  Volume2,
  VolumeX,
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
  onDisconnect: () => void;
  onStopHosting: () => void;
}

const IT_SHORTCUTS: Array<{ label: string; keys: string[] }> = [
  { label: 'Start', keys: ['Meta'] },
  { label: 'Alt+Tab', keys: ['Alt', 'Tab'] },
  { label: 'Win+R', keys: ['Meta', 'r'] },
  { label: 'Task Mgr', keys: ['Control', 'Shift', 'Escape'] },
  { label: 'Ctrl+C', keys: ['Control', 'c'] },
  { label: 'Ctrl+V', keys: ['Control', 'v'] },
  { label: 'Esc', keys: ['Escape'] },
];

export const RemoteSessionView: React.FC<RemoteSessionViewProps> = ({
  role,
  phase,
  isHosting,
  remoteHostAgentReady,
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
  onDisconnect,
  onStopHosting,
}) => {
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const mobileKeyInputRef = useRef<HTMLInputElement | null>(null);
  const lastMoveSentRef = useRef<number>(0);
  const touchMovedRef = useRef<boolean>(false);

  const [showFilesDrawer, setShowFilesDrawer] = useState(false);
  const [showMobileKeyboard, setShowMobileKeyboard] = useState(false);
  const [touchButtonMode, setTouchButtonMode] = useState<0 | 2>(0);
  const [mobileKeyBuffer, setMobileKeyBuffer] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [clipboardDraft, setClipboardDraft] = useState('');
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const video = remoteVideoRef.current;
    if (!video) return;
    if (remoteStream) {
      video.srcObject = remoteStream;
      video.muted = isAudioMuted;
      video.volume = audioVolume;
      void video.play().catch(() => {});
    } else {
      video.srcObject = null;
    }
  }, [remoteStream, isAudioMuted, audioVolume]);

  useEffect(() => {
    const video = localVideoRef.current;
    if (!video) return;
    if (localStream) {
      video.srcObject = localStream;
      video.muted = true;
      void video.play().catch(() => {});
    } else {
      video.srcObject = null;
    }
  }, [localStream]);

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
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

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

  const toggleFullscreen = async () => {
    if (!viewportRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await viewportRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore
    }
  };

  // Compute coordinates mapped precisely to the actual rendered video area inside object-contain
  const computeVideoRatio = (clientX: number, clientY: number, fallbackEl: HTMLDivElement) => {
    const video = remoteVideoRef.current;
    const rect = video ? video.getBoundingClientRect() : fallbackEl.getBoundingClientRect();

    let renderLeft = rect.left;
    let renderTop = rect.top;
    let renderWidth = Math.max(1, rect.width);
    let renderHeight = Math.max(1, rect.height);

    if (video && video.videoWidth > 0 && video.videoHeight > 0) {
      const videoAspect = video.videoWidth / video.videoHeight;
      const boxAspect = rect.width / Math.max(1, rect.height);
      if (boxAspect > videoAspect) {
        renderHeight = rect.height;
        renderWidth = renderHeight * videoAspect;
        renderLeft = rect.left + (rect.width - renderWidth) / 2;
      } else {
        renderWidth = rect.width;
        renderHeight = renderWidth / videoAspect;
        renderTop = rect.top + (rect.height - renderHeight) / 2;
      }
    }

    const xRatio = Math.max(0, Math.min(1, (clientX - renderLeft) / Math.max(1, renderWidth)));
    const yRatio = Math.max(0, Math.min(1, (clientY - renderTop) / Math.max(1, renderHeight)));
    return { xRatio, yRatio };
  };

  const handlePointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || phase !== 'connected') return;
    const now = performance.now();
    if (now - lastMoveSentRef.current < 32) return;
    lastMoveSentRef.current = now;
    const { xRatio, yRatio } = computeVideoRatio(e.clientX, e.clientY, e.currentTarget);
    onSendInputEvent({ type: 'move', xRatio, yRatio });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || phase !== 'connected') return;
    e.currentTarget.focus();
    const { xRatio, yRatio } = computeVideoRatio(e.clientX, e.clientY, e.currentTarget);
    onSendInputEvent({ type: 'mousedown', xRatio, yRatio, button: e.button });
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || phase !== 'connected') return;
    const { xRatio, yRatio } = computeVideoRatio(e.clientX, e.clientY, e.currentTarget);
    onSendInputEvent({ type: 'mouseup', xRatio, yRatio, button: e.button });
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || phase !== 'connected') return;
    const { xRatio, yRatio } = computeVideoRatio(e.clientX, e.clientY, e.currentTarget);
    onSendInputEvent({ type: 'dblclick', xRatio, yRatio, button: 0 });
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || phase !== 'connected') return;
    touchMovedRef.current = false;
    const touch = e.touches[0];
    if (touch) {
      const { xRatio, yRatio } = computeVideoRatio(touch.clientX, touch.clientY, e.currentTarget);
      onSendInputEvent({ type: 'move', xRatio, yRatio });
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || phase !== 'connected') return;
    touchMovedRef.current = true;
    const now = performance.now();
    if (now - lastMoveSentRef.current < 40) return;
    lastMoveSentRef.current = now;
    const touch = e.touches[0];
    if (touch) {
      const { xRatio, yRatio } = computeVideoRatio(touch.clientX, touch.clientY, e.currentTarget);
      onSendInputEvent({ type: 'move', xRatio, yRatio });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || phase !== 'connected') return;
    if (!touchMovedRef.current) {
      const touch = e.changedTouches[0];
      if (touch) {
        const { xRatio, yRatio } = computeVideoRatio(touch.clientX, touch.clientY, e.currentTarget);
        onSendInputEvent({ type: 'click', xRatio, yRatio, button: touchButtonMode });
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || phase !== 'connected') return;
    e.preventDefault();
    onSendInputEvent({ type: 'scroll', deltaY: e.deltaY, deltaX: e.deltaX });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (role !== 'viewer' || !isRemoteControlActive || phase !== 'connected') return;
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

  const isConnected = phase === 'connected';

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
                onClick={() => setTouchButtonMode((m) => (m === 0 ? 2 : 0))}
                className={`sm:hidden inline-flex items-center px-3 min-h-[40px] rounded-xl text-xs font-medium border whitespace-nowrap shrink-0 ${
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
              onClick={toggleFullscreen}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl text-xs font-medium border border-[#254578] bg-[#132B52] text-slate-200 hover:bg-[#193768] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              {isFullscreen ? 'Normal' : 'Penuh'}
            </button>
          )}

          <button
            type="button"
            onClick={isConnected ? onDisconnect : onStopHosting}
            className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            {isConnected ? 'Putuskan' : 'Stop'}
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
            value={mobileKeyBuffer}
            onChange={(e) => {
              const val = e.target.value;
              const lastChar = val.slice(-1);
              if (lastChar) {
                onSendInputEvent({ type: 'keydown', key: lastChar });
              }
              setMobileKeyBuffer('');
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
            className="px-3 min-h-[42px] rounded-xl text-xs font-bold bg-[#D4A853] text-[#081428] whitespace-nowrap"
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
          <div
            ref={viewportRef}
            tabIndex={0}
            onMouseMove={handlePointerMove}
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
            onWheel={handleWheel}
            onKeyDown={handleKeyDown}
            className="relative bg-[#071122] border border-[#1E3A63] rounded-2xl overflow-hidden aspect-video w-full flex items-center justify-center touch-none focus:outline-none focus:border-[#D4A853]"
          >
            {role === 'viewer' ? (
              remoteStream ? (
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className={`w-full h-full object-contain ${
                    isRemoteControlActive && isConnected ? 'cursor-crosshair' : 'cursor-default'
                  }`}
                />
              ) : (
                <p className="text-xs text-slate-400 px-4 text-center">Menghubungkan layar…</p>
              )
            ) : (
              <>
                {localStream ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-contain opacity-90"
                  />
                ) : (
                  <p className="text-xs text-slate-400">Pratinjau tidak tersedia</p>
                )}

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

            {bandwidthMode === 'data-saver' && (
              <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-amber-600/90 text-white text-[11px] font-medium inline-flex items-center gap-1">
                <Gauge className="w-3 h-3" />
                Hemat Data
              </div>
            )}
          </div>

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
