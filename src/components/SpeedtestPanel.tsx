import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Globe,
  Loader2,
  MapPin,
  Play,
  RefreshCw,
  Search,
  Server,
  Sparkles,
  Square,
  Wifi,
  X,
} from 'lucide-react';
import type { SupportedLocale } from '../types/fleet';
import { FeatureManualButton } from './FeatureManualButton';
import {
  executeSpeedtest,
  fetchClientNetworkInfo,
  probeAllSpeedtestServers,
  SPEEDTEST_SERVER_PRESETS,
  type ClientNetworkInfo,
  type ProbedServer,
  type SpeedtestFinalResult,
  type SpeedtestPhase,
} from '../utils/speedtestEngine';

interface SpeedtestPanelProps {
  locale?: SupportedLocale;
}

const GAUGE_STOPS = [0, 5, 10, 25, 50, 100, 250, 500, 1000];
const GAUGE_START_DEG = 135;
const GAUGE_SWEEP_DEG = 270;

function mbpsToGaugeRatio(mbps: number): number {
  if (!Number.isFinite(mbps) || mbps <= 0) return 0;
  const maxStop = GAUGE_STOPS[GAUGE_STOPS.length - 1];
  if (mbps >= maxStop) return 1;

  for (let i = 0; i < GAUGE_STOPS.length - 1; i++) {
    const low = GAUGE_STOPS[i];
    const high = GAUGE_STOPS[i + 1];
    if (mbps <= high) {
      const segFraction = (mbps - low) / (high - low);
      return (i + segFraction) / (GAUGE_STOPS.length - 1);
    }
  }
  return 1;
}

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number
): string {
  const clampedDelta = Math.max(0.01, Math.min(359.99, endDeg - startDeg));
  const start = polarToCartesian(cx, cy, radius, startDeg);
  const end = polarToCartesian(cx, cy, radius, startDeg + clampedDelta);
  const largeArcFlag = clampedDelta > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function formatMbps(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  if (val >= 100) return val.toFixed(1);
  return val.toFixed(2);
}

function formatMs(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return val < 10 ? val.toFixed(1) : Math.round(val).toString();
}

function formatBytesSummary(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 10) return `${mb.toFixed(1)} MB`;
  return `${mb.toFixed(2)} MB`;
}

function buildSparklinePath(samples: number[], width: number, height: number): string {
  if (samples.length < 2) return '';
  const maxVal = Math.max(10, ...samples);
  const stepX = width / Math.max(1, samples.length - 1);
  return samples
    .map((val, idx) => {
      const x = idx * stepX;
      const y = height - Math.max(0.08, Math.min(1, val / maxVal)) * (height - 4) - 2;
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

export const SpeedtestPanel: React.FC<SpeedtestPanelProps> = ({ locale = 'id' }) => {
  const isId = locale === 'id';
  const gradientId = useId();

  const [servers, setServers] = useState<ProbedServer[]>(() =>
    SPEEDTEST_SERVER_PRESETS.map((p) => ({
      ...p,
      pingMs: null,
      status: 'pending',
    }))
  );
  const [selectedServerId, setSelectedServerId] = useState<string>('sg-mlab');
  const [closestServerId, setClosestServerId] = useState<string>('sg-mlab');
  const [probingServers, setProbingServers] = useState<boolean>(true);
  const [clientInfo, setClientInfo] = useState<ClientNetworkInfo | null>(null);

  const [serverModalOpen, setServerModalOpen] = useState<boolean>(false);
  const [serverQuery, setServerQuery] = useState<string>('');

  const [phase, setPhase] = useState<SpeedtestPhase>('idle');
  const [liveMbps, setLiveMbps] = useState<number>(0);
  const [phaseProgress, setPhaseProgress] = useState<number>(0);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [jitterMs, setJitterMs] = useState<number | null>(null);
  const [downloadMbps, setDownloadMbps] = useState<number | null>(null);
  const [uploadMbps, setUploadMbps] = useState<number | null>(null);
  const [downloadSamples, setDownloadSamples] = useState<number[]>([]);
  const [uploadSamples, setUploadSamples] = useState<number[]>([]);
  const [activeServerLabel, setActiveServerLabel] = useState<string>('');
  const [activeLocationLabel, setActiveLocationLabel] = useState<string>('');
  const [lastResult, setLastResult] = useState<SpeedtestFinalResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [noticeMessage, setNoticeMessage] = useState<string>('');

  const userManuallyPickedRef = useRef<boolean>(false);
  const probeAbortRef = useRef<AbortController | null>(null);
  const testAbortRef = useRef<AbortController | null>(null);

  const runServerProbe = useCallback(async (forceAutoSelect = false) => {
    probeAbortRef.current?.abort();
    const controller = new AbortController();
    probeAbortRef.current = controller;
    setProbingServers(true);

    try {
      const [probeResult, netInfo] = await Promise.all([
        probeAllSpeedtestServers(controller.signal, (partial) => {
          setServers(partial);
        }),
        fetchClientNetworkInfo(controller.signal),
      ]);

      if (controller.signal.aborted) return;
      setServers(probeResult.servers);
      setClosestServerId(probeResult.closestId);
      setClientInfo(netInfo);

      if (forceAutoSelect || !userManuallyPickedRef.current) {
        setSelectedServerId(probeResult.defaultServerId);
      }
    } catch {
      // Ignore abort errors on unmount/rescan
    } finally {
      if (!controller.signal.aborted) {
        setProbingServers(false);
      }
    }
  }, []);

  useEffect(() => {
    void runServerProbe(false);
    return () => {
      probeAbortRef.current?.abort();
      testAbortRef.current?.abort();
    };
  }, [runServerProbe]);

  const selectedServer = useMemo(
    () =>
      servers.find((s) => s.id === selectedServerId) ||
      servers.find((s) => s.id === 'sg-mlab') ||
      servers[0],
    [servers, selectedServerId]
  );

  const closestServer = useMemo(
    () => servers.find((s) => s.id === closestServerId),
    [servers, closestServerId]
  );

  const isRunning = phase === 'ping' || phase === 'download' || phase === 'upload';

  const handleStopTest = useCallback(() => {
    testAbortRef.current?.abort();
    testAbortRef.current = null;
    setPhase('cancelled');
    setLiveMbps(0);
    setPhaseProgress(0);
  }, []);

  const handleStartTest = useCallback(async () => {
    if (!selectedServer || isRunning) return;
    testAbortRef.current?.abort();
    const controller = new AbortController();
    testAbortRef.current = controller;

    setErrorMessage('');
    setNoticeMessage('');
    setLastResult(null);
    setPingMs(null);
    setJitterMs(null);
    setDownloadMbps(null);
    setUploadMbps(null);
    setDownloadSamples([]);
    setUploadSamples([]);
    setLiveMbps(0);
    setPhaseProgress(0);
    setActiveServerLabel(selectedServer.name);
    setActiveLocationLabel(
      selectedServer.resolvedLocation ||
        [selectedServer.city, selectedServer.country].filter(Boolean).join(', ')
    );
    setPhase('ping');

    try {
      const result = await executeSpeedtest(
        selectedServer,
        controller.signal,
        (update) => {
          if (controller.signal.aborted) return;
          setPhase(update.phase);
          setLiveMbps(update.currentMbps);
          setPhaseProgress(update.progressRatio);
          if (update.pingMs !== null) setPingMs(update.pingMs);
          if (update.jitterMs !== null) setJitterMs(update.jitterMs);
          if (update.downloadMbps !== null) setDownloadMbps(update.downloadMbps);
          if (update.uploadMbps !== null) setUploadMbps(update.uploadMbps);
          if (update.downloadSamples.length > 0) {
            setDownloadSamples(update.downloadSamples);
          }
          if (update.uploadSamples.length > 0) {
            setUploadSamples(update.uploadSamples);
          }
          if (update.activeServerName) setActiveServerLabel(update.activeServerName);
          if (update.activeServerLocation) {
            setActiveLocationLabel(update.activeServerLocation);
          }
          if (update.fallbackNotice) {
            setNoticeMessage(update.fallbackNotice);
          }
        }
      );

      if (!controller.signal.aborted) {
        setLastResult(result);
        setPhase('done');
        setLiveMbps(result.downloadMbps ?? 0);
        setPhaseProgress(1);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setPhase('error');
      setLiveMbps(0);
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : isId
            ? 'Gagal menjalankan speedtest. Periksa koneksi internet Anda.'
            : 'Failed to run speedtest. Check your internet connection.'
      );
    } finally {
      if (testAbortRef.current === controller) {
        testAbortRef.current = null;
      }
    }
  }, [selectedServer, isRunning, isId]);

  const handleSelectServer = (id: string) => {
    userManuallyPickedRef.current = true;
    setSelectedServerId(id);
    setServerModalOpen(false);
    setServerQuery('');
  };

  const handleSelectClosest = () => {
    if (!closestServer) return;
    userManuallyPickedRef.current = true;
    setSelectedServerId(closestServer.id);
  };

  const handleSelectSingapore = () => {
    userManuallyPickedRef.current = true;
    setSelectedServerId('sg-mlab');
  };

  const filteredServers = useMemo(() => {
    const q = serverQuery.trim().toLowerCase();
    const list = q
      ? servers.filter(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            s.city.toLowerCase().includes(q) ||
            s.provider.toLowerCase().includes(q) ||
            (s.resolvedLocation || '').toLowerCase().includes(q)
        )
      : servers;

    return [...list].sort((a, b) => {
      if (a.id === selectedServerId && b.id !== selectedServerId) return -1;
      if (b.id === selectedServerId && a.id !== selectedServerId) return 1;
      if (a.recommended && !b.recommended) return -1;
      if (b.recommended && !a.recommended) return 1;
      if (a.isClosest && !b.isClosest) return -1;
      if (b.isClosest && !a.isClosest) return 1;
      const pa = a.pingMs ?? Number.POSITIVE_INFINITY;
      const pb = b.pingMs ?? Number.POSITIVE_INFINITY;
      return pa - pb;
    });
  }, [servers, serverQuery, selectedServerId]);

  // Gauge geometry
  const gaugeSize = 260;
  const cx = gaugeSize / 2;
  const cy = gaugeSize / 2;
  const radius = 98;
  const displayedMbps =
    phase === 'download' || phase === 'upload'
      ? liveMbps
      : phase === 'done'
        ? downloadMbps ?? 0
        : 0;
  const gaugeRatio = mbpsToGaugeRatio(displayedMbps);
  const activeSweep = Math.max(0, Math.min(GAUGE_SWEEP_DEG, gaugeRatio * GAUGE_SWEEP_DEG));
  const needleAngle = GAUGE_START_DEG + activeSweep;
  const needleTip = polarToCartesian(cx, cy, radius - 14, needleAngle);
  const needleBase = polarToCartesian(cx, cy, 18, needleAngle + 180);

  const gaugeStrokeColor =
    phase === 'upload'
      ? '#A78BFA'
      : phase === 'download'
        ? '#22D3EE'
        : phase === 'done'
          ? '#D4A853'
          : '#38BDF8';

  const phaseText = (() => {
    if (phase === 'ping') return isId ? 'MENGUKUR PING' : 'TESTING PING';
    if (phase === 'download') return isId ? 'UJI DOWNLOAD' : 'DOWNLOAD TEST';
    if (phase === 'upload') return isId ? 'UJI UPLOAD' : 'UPLOAD TEST';
    if (phase === 'done') return isId ? 'SELESAI (DOWNLOAD)' : 'COMPLETE (DOWNLOAD)';
    if (phase === 'cancelled') return isId ? 'DIBATALKAN' : 'CANCELLED';
    if (phase === 'error') return isId ? 'TERGANGGU' : 'ERROR';
    return isId ? 'SIAP DIUJI' : 'READY TO TEST';
  })();

  const dlSpark = useMemo(
    () => buildSparklinePath(downloadSamples, 110, 26),
    [downloadSamples]
  );
  const ulSpark = useMemo(
    () => buildSparklinePath(uploadSamples, 110, 26),
    [uploadSamples]
  );

  return (
    <section
      aria-label={isId ? 'Speedtest Internet' : 'Internet Speedtest'}
      className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-3.5 sm:p-5 space-y-4 text-slate-100 overflow-hidden min-w-0 max-w-full"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 sm:w-5 sm:h-5 text-[#E7C675] shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-bold text-white">
              {isId ? 'Speedtest Internet' : 'Internet Speedtest'}
            </h2>
          </div>
          <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
            {isId
              ? 'Ukur Ping, Download, dan Upload langsung ke server pilihan — hasil tidak disimpan.'
              : 'Measure live Ping, Download, and Upload to your chosen server — no results saved.'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setServerModalOpen(true)}
            disabled={isRunning}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Server className="w-3.5 h-3.5 text-[#E7C675] shrink-0" />
            <span>{isId ? 'Pilih Server' : 'Change Server'}</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          <FeatureManualButton
            feature="it-speedtest"
            locale={locale}
            compactMobile
            className="!min-h-[38px] !min-w-[38px] !px-2.5"
          />
        </div>
      </div>

      {/* Top 4-Metric Telemetry Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 min-w-0">
        <div className="rounded-xl border border-[#1E3A63] bg-[#071122] px-3 py-2.5 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-400">
            <span>PING</span>
            <Wifi className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="font-mono tabular-nums text-lg sm:text-xl font-bold text-white">
              {formatMs(pingMs)}
            </span>
            <span className="text-[11px] text-slate-400">ms</span>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E3A63] bg-[#071122] px-3 py-2.5 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-400">
            <span>JITTER</span>
            <Activity className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="font-mono tabular-nums text-lg sm:text-xl font-bold text-white">
              {formatMs(jitterMs)}
            </span>
            <span className="text-[11px] text-slate-400">ms</span>
          </div>
        </div>

        <div className="rounded-xl border border-[#1E3A63] bg-[#071122] px-3 py-2.5 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-cyan-300">
            <span>DOWNLOAD</span>
            <ArrowDown className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-1">
            <div className="flex items-baseline gap-1 min-w-0">
              <span className="font-mono tabular-nums text-lg sm:text-xl font-bold text-white">
                {formatMbps(downloadMbps)}
              </span>
              <span className="text-[11px] text-slate-400">Mbps</span>
            </div>
            {dlSpark && (
              <svg
                viewBox="0 0 110 26"
                className="w-14 h-5 shrink-0 hidden xs:block sm:block"
                aria-hidden="true"
              >
                <path
                  d={dlSpark}
                  fill="none"
                  stroke="#22D3EE"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#1E3A63] bg-[#071122] px-3 py-2.5 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-violet-300">
            <span>UPLOAD</span>
            <ArrowUp className="w-3.5 h-3.5 text-violet-300 shrink-0" />
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-1">
            <div className="flex items-baseline gap-1 min-w-0">
              <span className="font-mono tabular-nums text-lg sm:text-xl font-bold text-white">
                {formatMbps(uploadMbps)}
              </span>
              <span className="text-[11px] text-slate-400">Mbps</span>
            </div>
            {ulSpark && (
              <svg
                viewBox="0 0 110 26"
                className="w-14 h-5 shrink-0 hidden xs:block sm:block"
                aria-hidden="true"
              >
                <path
                  d={ulSpark}
                  fill="none"
                  stroke="#A78BFA"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </div>
        </div>
      </div>

      {/* Main Gauge + Controls */}
      <div className="rounded-xl border border-[#1E3A63] bg-[#071122] p-3.5 sm:p-5 flex flex-col items-center">
        <div className="relative w-full max-w-[270px] sm:max-w-[300px] aspect-square flex items-center justify-center">
          <svg
            viewBox={`0 0 ${gaugeSize} ${gaugeSize}`}
            className="w-full h-full overflow-visible"
            role="img"
            aria-label={`Speedometer ${formatMbps(displayedMbps)} Mbps`}
          >
            <defs>
              <linearGradient id={gradientId} x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#0EA5E9" />
                <stop offset="50%" stopColor="#22D3EE" />
                <stop offset="100%" stopColor={phase === 'upload' ? '#A78BFA' : '#D4A853'} />
              </linearGradient>
            </defs>

            {/* Background Track Arc */}
            <path
              d={describeArc(cx, cy, radius, GAUGE_START_DEG, GAUGE_START_DEG + GAUGE_SWEEP_DEG)}
              fill="none"
              stroke="#132B52"
              strokeWidth="16"
              strokeLinecap="round"
            />

            {/* Active Speed Arc */}
            {activeSweep > 0.5 && (
              <path
                d={describeArc(cx, cy, radius, GAUGE_START_DEG, GAUGE_START_DEG + activeSweep)}
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth="16"
                strokeLinecap="round"
              />
            )}

            {/* Scale Ticks & Labels */}
            {GAUGE_STOPS.map((stop, idx) => {
              const frac = idx / (GAUGE_STOPS.length - 1);
              const deg = GAUGE_START_DEG + frac * GAUGE_SWEEP_DEG;
              const inner = polarToCartesian(cx, cy, radius - 12, deg);
              const outer = polarToCartesian(cx, cy, radius - 4, deg);
              const labelPos = polarToCartesian(cx, cy, radius + 19, deg);
              return (
                <g key={stop}>
                  <line
                    x1={inner.x}
                    y1={inner.y}
                    x2={outer.x}
                    y2={outer.y}
                    stroke="#385B94"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#94A3B8"
                    fontSize="10"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {stop}
                  </text>
                </g>
              );
            })}

            {/* Needle */}
            <line
              x1={needleBase.x}
              y1={needleBase.y}
              x2={needleTip.x}
              y2={needleTip.y}
              stroke={gaugeStrokeColor}
              strokeWidth="3"
              strokeLinecap="round"
            />
            <circle cx={cx} cy={cy} r="6" fill={gaugeStrokeColor} />
          </svg>

          {/* Center Readout Overlay */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pt-10 pointer-events-none select-none text-center">
            <span className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              {phaseText}
            </span>
            <span className="font-mono tabular-nums text-3xl sm:text-4xl font-extrabold text-white mt-0.5 leading-none">
              {phase === 'idle' ? '0.00' : formatMbps(displayedMbps)}
            </span>
            <span className="text-xs font-medium text-slate-400 mt-1">Mbps</span>
          </div>
        </div>

        {/* Phase progress bar (when running) */}
        {isRunning && (
          <div className="w-full max-w-xs -mt-2 mb-3">
            <div className="h-1.5 w-full rounded-full bg-[#132B52] overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  phase === 'upload'
                    ? 'bg-violet-400'
                    : phase === 'download'
                      ? 'bg-cyan-400'
                      : 'bg-amber-400'
                }`}
                style={{ width: `${Math.max(8, Math.round(phaseProgress * 100))}%` }}
              />
            </div>
          </div>
        )}

        {/* Primary GO / STOP Button */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 w-full max-w-sm">
          {!isRunning ? (
            <button
              type="button"
              onClick={() => void handleStartTest()}
              className="flex-1 min-w-[180px] min-h-[46px] px-5 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current shrink-0" />
              <span>
                {phase === 'done'
                  ? isId
                    ? 'Uji Lagi (GO)'
                    : 'Test Again (GO)'
                  : isId
                    ? 'Mulai Speedtest (GO)'
                    : 'Start Speedtest (GO)'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStopTest}
              className="flex-1 min-w-[180px] min-h-[46px] px-5 py-2.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-400/50 text-red-100 text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Square className="w-4 h-4 fill-current shrink-0" />
              <span>{isId ? 'Hentikan Tes' : 'Stop Test'}</span>
            </button>
          )}
        </div>

        {/* Completed Transfer Note */}
        {lastResult && phase === 'done' && (
          <p className="mt-3 text-[11px] text-slate-400 text-center tabular-nums">
            {isId ? 'Data teruji:' : 'Transferred:'}{' '}
            <span className="text-slate-200 font-medium">
              ↓ {formatBytesSummary(lastResult.downloadBytes)}
            </span>{' '}
            ·{' '}
            <span className="text-slate-200 font-medium">
              ↑ {formatBytesSummary(lastResult.uploadBytes)}
            </span>{' '}
            · {lastResult.serverName}
            {lastResult.serverLocation ? ` (${lastResult.serverLocation})` : ''}
          </p>
        )}
      </div>

      {/* Selected Server & Quick Switcher Strip */}
      <div className="rounded-xl border border-[#1E3A63] bg-[#071122] px-3.5 py-3 space-y-2.5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <Globe className="w-4 h-4 text-[#E7C675] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-semibold text-white">
                <span className="truncate">
                  {activeServerLabel && isRunning
                    ? activeServerLabel
                    : selectedServer?.name}
                </span>
                {selectedServer?.recommended && (
                  <span className="text-[11px] font-semibold text-[#E7C675]">
                    · {isId ? 'Rekomendasi' : 'Recommended'}
                  </span>
                )}
                {selectedServer?.isClosest && (
                  <span className="text-[11px] font-semibold text-emerald-300">
                    · {isId ? 'Terdekat' : 'Closest'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {(isRunning && activeLocationLabel) ||
                  selectedServer?.resolvedLocation ||
                  selectedServer?.city}{' '}
                · {selectedServer?.provider}
                {selectedServer?.pingMs !== null &&
                  selectedServer?.pingMs !== undefined && (
                    <span className="font-mono tabular-nums text-slate-300">
                      {' '}
                      · {formatMs(selectedServer.pingMs)} ms
                    </span>
                  )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void runServerProbe(false)}
            disabled={probingServers || isRunning}
            aria-label={isId ? 'Pindai ulang ping server' : 'Rescan server ping'}
            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-50 text-[11px] font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
          >
            {probingServers ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E7C675]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-[#E7C675]" />
            )}
            <span>{isId ? 'Scan Ping' : 'Scan Ping'}</span>
          </button>
        </div>

        {/* Quick Server Shortcuts & Client Connection Summary */}
        <div className="pt-2 border-t border-[#1E3A63] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {closestServer && closestServer.id !== selectedServerId && (
              <button
                type="button"
                onClick={handleSelectClosest}
                disabled={isRunning}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-emerald-400/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <MapPin className="w-3 h-3 shrink-0" />
                <span>
                  {isId ? 'Terdekat:' : 'Closest:'} {closestServer.name}
                </span>
              </button>
            )}

            {selectedServerId !== 'sg-mlab' && (
              <button
                type="button"
                onClick={handleSelectSingapore}
                disabled={isRunning}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#D4A853]/45 bg-[#D4A853]/10 hover:bg-[#D4A853]/20 text-[#E7C675] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>{isId ? 'Rekomendasi: Singapore' : 'Recommended: Singapore'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setServerModalOpen(true)}
              disabled={isRunning}
              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-slate-200 font-medium transition-colors cursor-pointer"
            >
              {isId
                ? `Lihat Semua Server (${servers.length})`
                : `All Servers (${servers.length})`}
            </button>
          </div>

          {clientInfo && (clientInfo.ip || clientInfo.city || clientInfo.colo) && (
            <span className="text-slate-400 font-mono tabular-nums truncate max-w-full">
              {[
                clientInfo.isp || clientInfo.asn,
                [clientInfo.city, clientInfo.country].filter(Boolean).join(', '),
                clientInfo.ip,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
        </div>
      </div>

      {/* Fallback or Error Notices */}
      {noticeMessage && (
        <div
          role="status"
          className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 break-words"
        >
          {noticeMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/40 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-200 break-words"
        >
          {errorMessage}
        </div>
      )}

      {/* Server Selector Modal */}
      {serverModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isId ? 'Pilih Server Speedtest' : 'Select Speedtest Server'}
        >
          <div className="w-full max-w-lg max-h-[85vh] bg-[#0E2242] border border-[#254578] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E3A63] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display text-sm sm:text-base font-bold text-white truncate">
                  {isId ? 'Pilih Server Speedtest' : 'Select Speedtest Server'}
                </h3>
                <p className="text-[11px] text-slate-400 truncate">
                  {isId
                    ? 'Default mencari ping terdekat, dengan Singapore sebagai rekomendasi.'
                    : 'Auto-detects closest server, with Singapore recommended.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setServerModalOpen(false)}
                aria-label={isId ? 'Tutup' : 'Close'}
                className="min-h-[36px] min-w-[36px] rounded-lg border border-[#254578] bg-[#132B52] text-slate-200 hover:text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4 py-2.5 border-b border-[#1E3A63] flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={serverQuery}
                  onChange={(e) => setServerQuery(e.target.value)}
                  placeholder={isId ? 'Cari kota atau server...' : 'Search city or server...'}
                  className="w-full min-w-0 min-h-[38px] pl-9 pr-3 rounded-xl border border-[#254578] bg-[#071122] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
                />
              </div>

              <button
                type="button"
                onClick={() => void runServerProbe(false)}
                disabled={probingServers}
                className="min-h-[38px] px-3 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-50 text-xs font-medium text-[#E7C675] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {probingServers ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>{isId ? 'Pindai' : 'Scan'}</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#1E3A63]">
              {filteredServers.map((srv) => {
                const isSelected = srv.id === selectedServerId;
                const pingTone =
                  srv.pingMs === null
                    ? 'text-slate-500'
                    : srv.pingMs < 45
                      ? 'text-emerald-300'
                      : srv.pingMs < 110
                        ? 'text-amber-300'
                        : 'text-slate-300';

                return (
                  <button
                    key={srv.id}
                    type="button"
                    onClick={() => handleSelectServer(srv.id)}
                    className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#132B52]' : 'hover:bg-[#132B52]/60'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="text-xs sm:text-sm font-semibold text-white">
                          {srv.name}
                        </span>
                        {srv.recommended && (
                          <span className="text-[11px] font-semibold text-[#E7C675]">
                            · {isId ? 'Rekomendasi' : 'Recommended'}
                          </span>
                        )}
                        {srv.isClosest && (
                          <span className="text-[11px] font-semibold text-emerald-300">
                            · {isId ? 'Terdekat' : 'Closest'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        {srv.provider}
                        {srv.resolvedLocation ? ` · ${srv.resolvedLocation}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`font-mono tabular-nums text-xs font-semibold ${pingTone}`}>
                        {srv.status === 'pending'
                          ? '...'
                          : srv.pingMs !== null
                            ? `${formatMs(srv.pingMs)} ms`
                            : isId
                              ? 'N/A'
                              : 'N/A'}
                      </span>
                      {isSelected && <Check className="w-4 h-4 text-[#E7C675]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
