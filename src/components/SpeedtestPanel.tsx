import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Check,
  Loader2,
  MapPin,
  Play,
  RefreshCw,
  Search,
  Server,
  Square,
  X,
} from 'lucide-react';
import type { SupportedLocale } from '../types/fleet';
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
  embedded?: boolean;
}

const GAUGE_STOPS = [0, 10, 50, 100, 250, 500, 1000];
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
      return (i + (mbps - low) / (high - low)) / (GAUGE_STOPS.length - 1);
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
  return val >= 100 ? val.toFixed(1) : val.toFixed(2);
}

function formatMs(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return val < 10 ? val.toFixed(1) : Math.round(val).toString();
}

function formatBytesSummary(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb >= 10 ? `${mb.toFixed(1)} MB` : `${mb.toFixed(2)} MB`;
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

export const SpeedtestPanel: React.FC<SpeedtestPanelProps> = ({
  locale = 'id',
  embedded = false,
}) => {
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
  const [lastResult, setLastResult] = useState<SpeedtestFinalResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [noticeMessage, setNoticeMessage] = useState<string>('');

  const userManuallyPickedRef = useRef<boolean>(false);
  const probeAbortRef = useRef<AbortController | null>(null);
  const testAbortRef = useRef<AbortController | null>(null);

  const runServerProbe = useCallback(async (forceMain = false) => {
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

      if (forceMain || !userManuallyPickedRef.current) {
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

  const sgServer = useMemo(
    () => servers.find((s) => s.id === 'sg-mlab'),
    [servers]
  );

  const sgNodeOptions = useMemo(
    () =>
      servers
        .filter((s) => s.isSingaporeOption && s.id !== 'sg-mlab')
        .sort((a, b) => {
          const pa = a.pingMs ?? Number.POSITIVE_INFINITY;
          const pb = b.pingMs ?? Number.POSITIVE_INFINITY;
          return pa - pb;
        }),
    [servers]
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
    setPhase('ping');

    try {
      const result = await executeSpeedtest(selectedServer, controller.signal, (update) => {
        if (controller.signal.aborted) return;
        setPhase(update.phase);
        setLiveMbps(update.currentMbps);
        setPhaseProgress(update.progressRatio);
        if (update.pingMs !== null) setPingMs(update.pingMs);
        if (update.jitterMs !== null) setJitterMs(update.jitterMs);
        if (update.downloadMbps !== null) setDownloadMbps(update.downloadMbps);
        if (update.uploadMbps !== null) setUploadMbps(update.uploadMbps);
        if (update.downloadSamples.length > 0) setDownloadSamples(update.downloadSamples);
        if (update.uploadSamples.length > 0) setUploadSamples(update.uploadSamples);
        if (update.activeServerName) setActiveServerLabel(update.activeServerName);
        if (update.fallbackNotice) setNoticeMessage(update.fallbackNotice);
      });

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
            ? 'Gagal menjalankan tes kecepatan.'
            : 'Failed to run speed test.'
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

  // Sort order: Singapore (Main) -> Recommended (Closest) -> remaining by lowest ping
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
      if (a.isMain && !b.isMain) return -1;
      if (b.isMain && !a.isMain) return 1;
      if (a.isSingaporeOption && !b.isSingaporeOption) return -1;
      if (b.isSingaporeOption && !a.isSingaporeOption) return 1;
      if (a.isClosest && !b.isClosest) return -1;
      if (b.isClosest && !a.isClosest) return 1;
      const pa = a.pingMs ?? Number.POSITIVE_INFINITY;
      const pb = b.pingMs ?? Number.POSITIVE_INFINITY;
      return pa - pb;
    });
  }, [servers, serverQuery]);

  // Compact gauge geometry
  const gaugeSize = 200;
  const cx = gaugeSize / 2;
  const cy = gaugeSize / 2;
  const radius = 76;
  const displayedMbps =
    phase === 'download' || phase === 'upload'
      ? liveMbps
      : phase === 'done'
        ? downloadMbps ?? 0
        : 0;
  const gaugeRatio = mbpsToGaugeRatio(displayedMbps);
  const activeSweep = Math.max(0, Math.min(GAUGE_SWEEP_DEG, gaugeRatio * GAUGE_SWEEP_DEG));
  const needleAngle = GAUGE_START_DEG + activeSweep;
  const needleTip = polarToCartesian(cx, cy, radius - 12, needleAngle);
  const needleBase = polarToCartesian(cx, cy, 14, needleAngle + 180);

  const gaugeStrokeColor =
    phase === 'upload'
      ? '#A78BFA'
      : phase === 'download'
        ? '#22D3EE'
        : phase === 'done'
          ? '#D4A853'
          : '#38BDF8';

  const phaseText = (() => {
    if (phase === 'ping') return isId ? 'Ping' : 'Ping';
    if (phase === 'download') return 'Download';
    if (phase === 'upload') return 'Upload';
    if (phase === 'done') return isId ? 'Selesai' : 'Done';
    if (phase === 'cancelled') return isId ? 'Batal' : 'Cancelled';
    if (phase === 'error') return isId ? 'Gangguan' : 'Error';
    return isId ? 'Siap' : 'Ready';
  })();

  const dlSpark = useMemo(() => buildSparklinePath(downloadSamples, 72, 18), [downloadSamples]);
  const ulSpark = useMemo(() => buildSparklinePath(uploadSamples, 72, 18), [uploadSamples]);

  const wrapperClass = embedded
    ? 'p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0 h-full'
    : 'bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0';

  return (
    <div aria-label="Speed Test" className={wrapperClass}>
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="w-4 h-4 text-[#E7C675] shrink-0" aria-hidden="true" />
          <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
            Speed Test
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void runServerProbe(false)}
            disabled={probingServers || isRunning}
            aria-label={isId ? 'Scan ping server' : 'Scan server ping'}
            className="min-h-[34px] min-w-[34px] px-2 rounded-lg bg-[#132B52] hover:bg-[#193768] disabled:opacity-50 text-slate-200 inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            {probingServers ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E7C675]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-[#E7C675]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setServerModalOpen(true)}
            disabled={isRunning}
            className="min-h-[34px] px-2.5 rounded-lg bg-[#132B52] hover:bg-[#193768] disabled:opacity-50 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Server className="w-3.5 h-3.5 text-[#E7C675] shrink-0" />
            <span>{isId ? 'Server' : 'Server'}</span>
          </button>
        </div>
      </div>

      {/* 4-Metric Flat Strip */}
      <div className="grid grid-cols-4 gap-2 pb-3 border-b border-[#1E3A63]/80 min-w-0">
        <div className="min-w-0">
          <p className="text-[11px] text-slate-400">Ping</p>
          <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-white mt-0.5 truncate">
            {formatMs(pingMs)}
            <span className="text-[10px] font-normal text-slate-400 ml-0.5">ms</span>
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] text-slate-400">Jitter</p>
          <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-white mt-0.5 truncate">
            {formatMs(jitterMs)}
            <span className="text-[10px] font-normal text-slate-400 ml-0.5">ms</span>
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] text-cyan-300 inline-flex items-center gap-0.5">
            <ArrowDown className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>Down</span>
          </p>
          <div className="flex items-end justify-between gap-1 mt-0.5">
            <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-white truncate">
              {formatMbps(downloadMbps)}
            </p>
            {dlSpark && (
              <svg viewBox="0 0 72 18" className="w-10 h-4 shrink-0 hidden sm:block" aria-hidden="true">
                <path
                  d={dlSpark}
                  fill="none"
                  stroke="#22D3EE"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] text-violet-300 inline-flex items-center gap-0.5">
            <ArrowUp className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>Up</span>
          </p>
          <div className="flex items-end justify-between gap-1 mt-0.5">
            <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-white truncate">
              {formatMbps(uploadMbps)}
            </p>
            {ulSpark && (
              <svg viewBox="0 0 72 18" className="w-10 h-4 shrink-0 hidden sm:block" aria-hidden="true">
                <path
                  d={ulSpark}
                  fill="none"
                  stroke="#A78BFA"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </div>
        </div>
      </div>

      {/* Compact Gauge + Action */}
      <div className="flex flex-col items-center justify-center flex-1 py-1">
        <div className="relative w-[196px] h-[196px] flex items-center justify-center">
          <svg
            viewBox={`0 0 ${gaugeSize} ${gaugeSize}`}
            className="w-full h-full overflow-visible"
            role="img"
            aria-label={`Speedometer ${formatMbps(displayedMbps)} Mbps`}
          >
            <defs>
              <linearGradient id={gradientId} x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#0EA5E9" />
                <stop offset="55%" stopColor="#22D3EE" />
                <stop offset="100%" stopColor={phase === 'upload' ? '#A78BFA' : '#D4A853'} />
              </linearGradient>
            </defs>

            <path
              d={describeArc(cx, cy, radius, GAUGE_START_DEG, GAUGE_START_DEG + GAUGE_SWEEP_DEG)}
              fill="none"
              stroke="#132B52"
              strokeWidth="12"
              strokeLinecap="round"
            />
            {activeSweep > 0.5 && (
              <path
                d={describeArc(cx, cy, radius, GAUGE_START_DEG, GAUGE_START_DEG + activeSweep)}
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth="12"
                strokeLinecap="round"
              />
            )}

            {GAUGE_STOPS.map((stop, idx) => {
              const frac = idx / (GAUGE_STOPS.length - 1);
              const deg = GAUGE_START_DEG + frac * GAUGE_SWEEP_DEG;
              const inner = polarToCartesian(cx, cy, radius - 9, deg);
              const outer = polarToCartesian(cx, cy, radius - 3, deg);
              const labelPos = polarToCartesian(cx, cy, radius + 16, deg);
              return (
                <g key={stop}>
                  <line
                    x1={inner.x}
                    y1={inner.y}
                    x2={outer.x}
                    y2={outer.y}
                    stroke="#385B94"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#94A3B8"
                    fontSize="8.5"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {stop}
                  </text>
                </g>
              );
            })}

            <line
              x1={needleBase.x}
              y1={needleBase.y}
              x2={needleTip.x}
              y2={needleTip.y}
              stroke={gaugeStrokeColor}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle cx={cx} cy={cy} r="5" fill={gaugeStrokeColor} />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center pt-14 pointer-events-none select-none text-center">
            <span className="text-[11px] font-medium text-slate-400">{phaseText}</span>
            <span className="font-mono tabular-nums text-3xl font-extrabold text-white leading-none mt-0.5">
              {phase === 'idle' ? '0.00' : formatMbps(displayedMbps)}
            </span>
            <span className="text-[11px] text-slate-400 mt-0.5">Mbps</span>
          </div>
        </div>

        {isRunning && (
          <div className="w-44 h-1 rounded-full bg-[#132B52] overflow-hidden -mt-2 mb-2.5">
            <div
              className={`h-full transition-transform duration-150 origin-left ${
                phase === 'upload'
                  ? 'bg-violet-400'
                  : phase === 'download'
                    ? 'bg-cyan-400'
                    : 'bg-amber-400'
              }`}
              style={{ transform: `scaleX(${Math.max(0.08, Math.min(1, phaseProgress))})` }}
            />
          </div>
        )}

        {!isRunning ? (
          <button
            type="button"
            onClick={() => void handleStartTest()}
            className="min-h-[42px] px-6 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current shrink-0" />
            <span>
              {phase === 'done'
                ? isId
                  ? 'Uji Lagi'
                  : 'Test Again'
                : isId
                  ? 'Mulai Tes'
                  : 'Start Test'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleStopTest}
            className="min-h-[42px] px-6 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current shrink-0" />
            <span>{isId ? 'Hentikan' : 'Stop'}</span>
          </button>
        )}

        {lastResult && phase === 'done' && (
          <p className="mt-2 text-[11px] text-slate-400 tabular-nums text-center">
            ↓ {formatBytesSummary(lastResult.downloadBytes)} · ↑{' '}
            {formatBytesSummary(lastResult.uploadBytes)} · {lastResult.serverName}
          </p>
        )}
      </div>

      {/* Clean Server Switcher (Singapore Main + named SG nodes -> Nearest Recommended) */}
      <div className="pt-3 border-t border-[#1E3A63]/80 space-y-2.5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs min-w-0">
          <div className="min-w-0 truncate text-slate-300">
            <span className="font-semibold text-white">
              {isRunning && activeServerLabel ? activeServerLabel : selectedServer?.name}
            </span>
            {selectedServer?.isMain && (
              <span className="text-[#E7C675]"> · {isId ? 'Utama' : 'Main'}</span>
            )}
            {selectedServer?.isClosest && (
              <span className="text-emerald-300">
                {' '}
                · {isId ? 'Rekomendasi Terdekat' : 'Recommended Nearest'}
              </span>
            )}
            {selectedServer?.pingMs !== null && selectedServer?.pingMs !== undefined && (
              <span className="font-mono tabular-nums text-slate-400">
                {' '}
                · {formatMs(selectedServer.pingMs)} ms
              </span>
            )}
          </div>
          {clientInfo?.ip && (
            <span className="font-mono tabular-nums text-[11px] text-slate-400 truncate max-w-full">
              {clientInfo.ip}
            </span>
          )}
        </div>

        {selectedServer?.resolvedLocation && (
          <p className="text-[11px] text-slate-400 truncate -mt-1.5">
            {selectedServer.resolvedLocation}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={isRunning}
            onClick={() => handleSelectServer('sg-mlab')}
            className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedServerId === 'sg-mlab'
                ? 'bg-[#D4A853] text-[#081428] font-semibold'
                : 'bg-[#132B52] text-slate-200 hover:bg-[#193768]'
            }`}
          >
            <span>SG Auto</span>
            <span className="opacity-80 text-[11px] font-mono tabular-nums">
              {sgServer?.status === 'pending'
                ? '...'
                : sgServer?.pingMs !== null && sgServer?.pingMs !== undefined
                  ? `${formatMs(sgServer.pingMs)}ms`
                  : isId
                    ? 'Utama'
                    : 'Main'}
            </span>
          </button>

          {sgNodeOptions.map((node) => {
            const active = selectedServerId === node.id;
            return (
              <button
                key={node.id}
                type="button"
                disabled={isRunning}
                onClick={() => handleSelectServer(node.id)}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#D4A853] text-[#081428] font-semibold'
                    : node.status === 'unreachable'
                      ? 'bg-[#132B52]/60 text-slate-400 hover:bg-[#193768]'
                      : 'bg-[#132B52] text-slate-200 hover:bg-[#193768]'
                }`}
              >
                <span>{node.shortName || node.name}</span>
                <span className="opacity-80 text-[11px] font-mono tabular-nums">
                  {node.status === 'pending'
                    ? '...'
                    : node.pingMs !== null
                      ? `${formatMs(node.pingMs)}ms`
                      : 'N/A'}
                </span>
              </button>
            );
          })}

          {closestServer &&
            closestServer.id !== 'sg-mlab' &&
            !sgNodeOptions.some((n) => n.id === closestServer.id) && (
              <button
                type="button"
                disabled={isRunning}
                onClick={() => handleSelectServer(closestServer.id)}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedServerId === closestServer.id
                    ? 'bg-emerald-500 text-[#081428] font-semibold'
                    : 'bg-[#132B52] text-emerald-200 hover:bg-[#193768]'
                }`}
              >
                <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>
                  {closestServer.name}
                  {closestServer.pingMs !== null
                    ? ` · ${formatMs(closestServer.pingMs)}ms`
                    : ''}
                </span>
              </button>
            )}
        </div>
      </div>

      {(noticeMessage || errorMessage) && (
        <div
          role={errorMessage ? 'alert' : 'status'}
          className={`text-xs px-3 py-2 rounded-lg break-words ${
            errorMessage
              ? 'bg-red-500/15 text-red-200 border border-red-400/35'
              : 'bg-amber-500/10 text-amber-200 border border-amber-400/30'
          }`}
        >
          {errorMessage || noticeMessage}
        </div>
      )}

      {/* Server Selector Modal */}
      {serverModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isId ? 'Pilih Server' : 'Select Server'}
        >
          <div className="w-full max-w-md max-h-[82vh] bg-[#0E2242] border border-[#254578] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E3A63] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-white truncate">
                  {isId ? 'Pilih Server' : 'Select Server'}
                </h3>
                <p className="text-[11px] text-slate-400 truncate">
                  {isId
                    ? 'Utama: Singapore · Rekomendasi: ping terdekat'
                    : 'Main: Singapore · Recommended: lowest ping'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setServerModalOpen(false)}
                aria-label={isId ? 'Tutup' : 'Close'}
                className="min-h-[34px] min-w-[34px] rounded-lg bg-[#132B52] text-slate-200 hover:text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4 py-2.5 border-b border-[#1E3A63] flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={serverQuery}
                  onChange={(e) => setServerQuery(e.target.value)}
                  placeholder={isId ? 'Cari kota...' : 'Search city...'}
                  className="w-full min-h-[36px] pl-8 pr-3 rounded-lg border border-[#254578] bg-[#071122] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
                />
              </div>
              <button
                type="button"
                onClick={() => void runServerProbe(false)}
                disabled={probingServers}
                className="min-h-[36px] px-3 rounded-lg bg-[#132B52] hover:bg-[#193768] disabled:opacity-50 text-xs font-medium text-[#E7C675] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {probingServers ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Scan</span>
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
                    className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#132B52]' : 'hover:bg-[#132B52]/60'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 text-xs">
                        <span className="font-semibold text-white">{srv.name}</span>
                        {srv.isMain && (
                          <span className="text-[#E7C675]">· {isId ? 'Utama' : 'Main'}</span>
                        )}
                        {srv.isClosest && (
                          <span className="text-emerald-300">
                            · {isId ? 'Rekomendasi Terdekat' : 'Recommended'}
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
    </div>
  );
};
