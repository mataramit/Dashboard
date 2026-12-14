import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Gauge,
  ListFilter,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import type { SupportedLocale } from '../../types/fleet';
import { FeatureManualButton } from '../FeatureManualButton';

interface BrowserNetInfo {
  supported: boolean;
  online: boolean;
  type?: string;
  effectiveType?: string;
  downlinkMbps?: number;
  rttMs?: number;
}

interface AutoProbeTelemetry {
  active: boolean;
  online: boolean;
  rttMs: number | null;
  jitterMs: number | null;
  packetLossPct: number;
  stabilityPct: number;
  estimatedDbm: number | null;
  signalPercent: number | null;
  clientIp: string | null;
  edgeColo: string | null;
  edgeCity: string | null;
  lastSampledAt: number | null;
}

type AnalyzerMode = 'meter' | 'quality' | 'graph' | 'detail';

interface HistorySample {
  t: number;
  rssi: number;
  rttMs: number | null;
}

const METER_MIN_DBM = -100;
const METER_MAX_DBM = -10;
const METER_START_DEG = 205;
const METER_SWEEP_DEG = 130;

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
  const start = polarToCartesian(cx, cy, radius, startDeg);
  const end = polarToCartesian(cx, cy, radius, endDeg);
  const delta = Math.max(0.01, Math.min(359.99, endDeg - startDeg));
  const largeArc = delta > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function rssiToMeterDeg(rssi: number): number {
  const clamped = Math.max(METER_MIN_DBM, Math.min(METER_MAX_DBM, rssi));
  const ratio = (clamped - METER_MIN_DBM) / (METER_MAX_DBM - METER_MIN_DBM);
  return METER_START_DEG + ratio * METER_SWEEP_DEG;
}

function rssiQualityColor(rssi: number | null): string {
  if (rssi === null) return 'text-slate-400';
  if (rssi >= -60) return 'text-emerald-300';
  if (rssi >= -72) return 'text-[#E7C675]';
  return 'text-rose-300';
}

function dbmToSignalPercent(dbm: number): number {
  if (dbm >= -50) return 100;
  if (dbm <= -100) return 0;
  return Math.round(Math.max(0, Math.min(100, 2 * (dbm + 100))));
}

function readBrowserNetInfo(): BrowserNetInfo {
  if (typeof navigator === 'undefined') {
    return { supported: false, online: true };
  }
  const nav = navigator as Navigator & {
    connection?: {
      type?: string;
      effectiveType?: string;
      downlink?: number;
      rtt?: number;
    };
  };
  const conn = nav.connection;
  const online = navigator.onLine;
  if (!conn) return { supported: false, online };
  return {
    supported: true,
    online,
    type: conn.type,
    effectiveType: conn.effectiveType,
    downlinkMbps: typeof conn.downlink === 'number' ? conn.downlink : undefined,
    rttMs: typeof conn.rtt === 'number' ? conn.rtt : undefined,
  };
}

function estimateDbmFromLiveTelemetry(params: {
  rttMs: number;
  jitterMs: number;
  packetLossPct: number;
  downlinkMbps?: number;
}): number {
  const { rttMs, jitterMs, packetLossPct, downlinkMbps } = params;
  let dbm: number;
  if (rttMs <= 12) {
    dbm = -41;
  } else if (rttMs <= 35) {
    dbm = -41 - ((rttMs - 12) / 23) * 14;
  } else if (rttMs <= 90) {
    dbm = -55 - ((rttMs - 35) / 55) * 15;
  } else if (rttMs <= 220) {
    dbm = -70 - ((rttMs - 90) / 130) * 17;
  } else {
    dbm = -87 - Math.min(9, (rttMs - 220) / 60);
  }

  dbm -= Math.min(11, jitterMs * 0.25);
  dbm -= Math.min(18, packetLossPct * 0.35);

  if (typeof downlinkMbps === 'number' && downlinkMbps > 0 && downlinkMbps < 2) {
    dbm = Math.min(dbm, -73);
  }

  return Math.round(Math.max(-96, Math.min(-36, dbm)));
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timerId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timerId);
  }
}

export const WifiAnalyzerPanel: React.FC<{ locale?: SupportedLocale }> = ({
  locale = 'id',
}) => {
  const isId = locale === 'id';
  const [mode, setMode] = useState<AnalyzerMode>('meter');
  const [paused, setPaused] = useState<boolean>(false);

  const [history, setHistory] = useState<HistorySample[]>([]);
  const [browserNet, setBrowserNet] = useState<BrowserNetInfo>(() =>
    readBrowserNetInfo()
  );
  const [autoTelemetry, setAutoTelemetry] = useState<AutoProbeTelemetry>({
    active: false,
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    rttMs: null,
    jitterMs: null,
    packetLossPct: 0,
    stabilityPct: 100,
    estimatedDbm: null,
    signalPercent: null,
    clientIp: null,
    edgeColo: null,
    edgeCity: null,
    lastSampledAt: null,
  });

  const prevRttRef = useRef<number | null>(null);
  const smoothedJitterRef = useRef<number>(0);
  const probeWindowRef = useRef<boolean[]>([]);
  const pollingInFlightRef = useRef<boolean>(false);

  const clearStats = useCallback(() => {
    setHistory([]);
    prevRttRef.current = null;
    smoothedJitterRef.current = 0;
    probeWindowRef.current = [];
  }, []);

  const pollOnce = useCallback(async () => {
    if (pollingInFlightRef.current) return;
    pollingInFlightRef.current = true;

    try {
      const netNow = readBrowserNetInfo();
      setBrowserNet(netNow);

      let measuredRtt: number | null = null;
      let probeOk = false;
      let pingMeta: {
        clientIp?: string | null;
        colo?: string | null;
        city?: string | null;
      } = {};

      const t0 = performance.now();
      try {
        const pingRes = await fetchWithTimeout(
          `/api/speedtest/ping?t=${Date.now()}`,
          3500
        );
        const elapsed = performance.now() - t0;
        if (pingRes.ok) {
          probeOk = true;
          measuredRtt = Math.max(1, Math.round(elapsed * 10) / 10);
          pingMeta = (await pingRes.json().catch(() => ({}))) as typeof pingMeta;
        }
      } catch {
        probeOk = false;
      }

      const recentWindow = [...probeWindowRef.current, probeOk].slice(-20);
      probeWindowRef.current = recentWindow;
      const failedCount = recentWindow.filter((ok) => !ok).length;
      const packetLossPct = Math.round((failedCount / recentWindow.length) * 100);

      let jitterMs = smoothedJitterRef.current;
      if (measuredRtt !== null) {
        if (prevRttRef.current !== null) {
          const delta = Math.abs(measuredRtt - prevRttRef.current);
          jitterMs =
            Math.round(
              (smoothedJitterRef.current * 0.65 + delta * 0.35) * 10
            ) / 10;
        } else {
          jitterMs = 0;
        }
        prevRttRef.current = measuredRtt;
        smoothedJitterRef.current = jitterMs;
      }

      const effectiveRtt = measuredRtt ?? netNow.rttMs ?? 280;
      const estimatedDbm = probeOk
        ? estimateDbmFromLiveTelemetry({
            rttMs: effectiveRtt,
            jitterMs,
            packetLossPct,
            downlinkMbps: netNow.downlinkMbps,
          })
        : -94;
      const stabilityPct = Math.max(
        0,
        Math.min(
          100,
          Math.round(100 - packetLossPct - Math.min(40, jitterMs * 0.7))
        )
      );

      setAutoTelemetry((prev) => ({
        active: true,
        online: netNow.online,
        rttMs: measuredRtt ?? prev.rttMs,
        jitterMs,
        packetLossPct,
        stabilityPct,
        estimatedDbm,
        signalPercent: dbmToSignalPercent(estimatedDbm),
        clientIp: pingMeta.clientIp ?? prev.clientIp,
        edgeColo: pingMeta.colo ?? prev.edgeColo,
        edgeCity: pingMeta.city ?? prev.edgeCity,
        lastSampledAt: Date.now(),
      }));

      setHistory((prev) => {
        const next = [
          ...prev,
          {
            t: Date.now(),
            rssi: estimatedDbm,
            rttMs: measuredRtt,
          },
        ];
        return next.length > 60 ? next.slice(next.length - 60) : next;
      });
    } finally {
      pollingInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    void pollOnce();
    if (paused) return undefined;
    const timer = window.setInterval(() => {
      void pollOnce();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [paused, pollOnce]);

  const rssiStats = useMemo(() => {
    if (history.length === 0) {
      const val = autoTelemetry.estimatedDbm ?? null;
      return {
        current: val,
        max: val,
        min: val,
        avg: val,
        durationSec: 0,
        avgRtt: autoTelemetry.rttMs,
        minRtt: autoTelemetry.rttMs,
        maxRtt: autoTelemetry.rttMs,
      };
    }
    const vals = history.map((h) => h.rssi);
    const rttVals = history
      .map((h) => h.rttMs)
      .filter((v): v is number => typeof v === 'number');
    const sum = vals.reduce((acc, v) => acc + v, 0);
    const spanSec = Math.max(
      0.5,
      (history[history.length - 1].t - history[0].t) / 1000
    );
    return {
      current: vals[vals.length - 1],
      max: Math.max(...vals),
      min: Math.min(...vals),
      avg: Math.round((sum / vals.length) * 10) / 10,
      durationSec: Math.round(spanSec * 10) / 10,
      avgRtt:
        rttVals.length > 0
          ? Math.round(
              (rttVals.reduce((a, b) => a + b, 0) / rttVals.length) * 10
            ) / 10
          : autoTelemetry.rttMs,
      minRtt: rttVals.length > 0 ? Math.min(...rttVals) : autoTelemetry.rttMs,
      maxRtt: rttVals.length > 0 ? Math.max(...rttVals) : autoTelemetry.rttMs,
    };
  }, [history, autoTelemetry.estimatedDbm, autoTelemetry.rttMs]);

  // Analog meter geometry
  const dialW = 300;
  const dialH = 148;
  const dialCx = dialW / 2;
  const dialCy = 136;
  const dialR = 112;
  const currentRssi = rssiStats.current;
  const needleDeg =
    currentRssi !== null ? rssiToMeterDeg(currentRssi) : METER_START_DEG;
  const needleTip = polarToCartesian(dialCx, dialCy, dialR - 8, needleDeg);
  const needleBase = polarToCartesian(dialCx, dialCy, 14, needleDeg + 180);

  // Time graph coordinates (-100 bottom to -20 top)
  const graphW = 320;
  const graphH = 128;
  const graphLeft = 30;
  const graphRight = graphW - 8;
  const graphTop = 10;
  const graphBottom = graphH - 18;
  const dbmToGraphY = (dbm: number) => {
    const clamped = Math.max(-100, Math.min(-20, dbm));
    const ratio = (clamped - -100) / (-20 - -100);
    return graphBottom - ratio * (graphBottom - graphTop);
  };

  const mainGraphPath = useMemo(() => {
    if (history.length < 2) return '';
    const plotW = graphRight - graphLeft;
    return history
      .map((pt, i) => {
        const x =
          graphLeft + (i / Math.max(1, history.length - 1)) * plotW;
        const y = dbmToGraphY(pt.rssi);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [history, graphLeft, graphRight]);

  const interferenceLevelLabel = useMemo(() => {
    const jitter = autoTelemetry.jitterMs ?? 0;
    const loss = autoTelemetry.packetLossPct;
    if (!autoTelemetry.online || loss > 10 || jitter >= 30) {
      return {
        label: isId
          ? 'Tinggi (Koneksi / Sinyal Padat)'
          : 'High Congestion / Weak Link',
        color: 'text-rose-300 border-rose-400/35 bg-rose-500/10',
      };
    }
    if (jitter >= 12 || loss > 0) {
      return {
        label: isId
          ? 'Sedang (Ada Fluktuasi Ringan)'
          : 'Moderate Fluctuation',
        color: 'text-[#E7C675] border-[#D4A853]/35 bg-[#D4A853]/10',
      };
    }
    return {
      label: isId
        ? 'Rendah (Koneksi Stabil & Bersih)'
        : 'Low (Clean & Stable Link)',
      color: 'text-emerald-300 border-emerald-400/35 bg-emerald-500/10',
    };
  }, [
    autoTelemetry.jitterMs,
    autoTelemetry.online,
    autoTelemetry.packetLossPct,
    isId,
  ]);

  const connectionLabel = useMemo(() => {
    if (browserNet.type === 'wifi') return 'Wi-Fi';
    if (browserNet.type === 'ethernet') return 'Ethernet / LAN';
    if (browserNet.type === 'cellular') return isId ? 'Data Seluler' : 'Cellular';
    return browserNet.online ? 'Wi-Fi / Online' : 'Offline';
  }, [browserNet.online, browserNet.type, isId]);

  const signalQualityLabel = useMemo(() => {
    if (currentRssi === null) return isId ? 'Mengukur...' : 'Measuring...';
    if (currentRssi >= -55) return isId ? 'Sangat Kuat' : 'Excellent';
    if (currentRssi >= -67) return isId ? 'Baik' : 'Good';
    if (currentRssi >= -75) return isId ? 'Cukup' : 'Fair';
    return isId ? 'Lemah' : 'Weak';
  }, [currentRssi, isId]);

  return (
    <section
      aria-label="WiFi Signal Analyzer"
      className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-3.5 sm:p-5 space-y-3.5 text-slate-100 overflow-hidden min-w-0 max-w-full"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Wifi className="w-4 h-4 sm:w-5 sm:h-5 text-[#E7C675] shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
              WiFi Signal Analyzer
            </h2>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 truncate">
            {paused
              ? isId
                ? 'Otomatis Browser · Dijeda'
                : 'Auto Browser · Paused'
              : isId
                ? 'Otomatis Live · Tanpa Install Agen'
                : 'Auto Live · No Install Required'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Lanjutkan scan' : 'Jeda scan'}
            className="min-h-[36px] min-w-[36px] px-2.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {paused ? (
              <Play className="w-3.5 h-3.5 text-emerald-300" />
            ) : (
              <Pause className="w-3.5 h-3.5 text-[#E7C675]" />
            )}
            <span className="hidden sm:inline">
              {paused ? (isId ? 'Lanjut' : 'Resume') : isId ? 'Jeda' : 'Pause'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void pollOnce()}
            aria-label={isId ? 'Scan sekarang' : 'Scan now'}
            className="min-h-[36px] min-w-[36px] px-2.5 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#E7C675]" />
            <span className="hidden sm:inline">Scan</span>
          </button>

          <FeatureManualButton
            feature="it-wifi"
            locale={locale}
            compactMobile
            className="!min-h-[36px] !min-w-[36px] !px-2.5"
          />
        </div>
      </div>

      {/* Mode Content */}
      {mode === 'meter' && (
        <div className="space-y-3 min-w-0">
          {/* Analog Signal dBm Dial */}
          <div className="rounded-xl border border-[#1E3A63] bg-[#071122] p-3 sm:p-4 flex flex-col items-center">
            <div className="w-full max-w-[310px]">
              <svg
                viewBox={`0 0 ${dialW} ${dialH}`}
                className="w-full h-auto overflow-visible"
                role="img"
                aria-label={`Signal ${currentRssi ?? 'mengukur'} dBm`}
              >
                <path
                  d={describeArc(
                    dialCx,
                    dialCy,
                    dialR,
                    METER_START_DEG,
                    METER_START_DEG + METER_SWEEP_DEG
                  )}
                  fill="none"
                  stroke="#132B52"
                  strokeWidth="18"
                  strokeLinecap="round"
                />

                <path
                  d={describeArc(
                    dialCx,
                    dialCy,
                    dialR - 18,
                    METER_START_DEG,
                    rssiToMeterDeg(-70)
                  )}
                  fill="none"
                  stroke="#F59E0B"
                  strokeOpacity="0.65"
                  strokeWidth="5"
                />
                <path
                  d={describeArc(
                    dialCx,
                    dialCy,
                    dialR - 18,
                    rssiToMeterDeg(-70),
                    METER_START_DEG + METER_SWEEP_DEG
                  )}
                  fill="none"
                  stroke="#34D399"
                  strokeOpacity="0.75"
                  strokeWidth="5"
                />

                {Array.from({ length: 46 }, (_, idx) => {
                  const dbm = -100 + idx * 2;
                  const deg = rssiToMeterDeg(dbm);
                  const isMajor = dbm % 10 === 0;
                  const p1 = polarToCartesian(
                    dialCx,
                    dialCy,
                    isMajor ? dialR - 13 : dialR - 8,
                    deg
                  );
                  const p2 = polarToCartesian(dialCx, dialCy, dialR + 2, deg);
                  const lblPos = polarToCartesian(
                    dialCx,
                    dialCy,
                    dialR + 14,
                    deg
                  );

                  return (
                    <g key={dbm}>
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={isMajor ? '#E2E8F0' : '#475569'}
                        strokeWidth={isMajor ? '1.8' : '1'}
                      />
                      {isMajor && dbm >= -90 && (
                        <text
                          x={lblPos.x}
                          y={lblPos.y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#CBD5E1"
                          fontSize="9.5"
                          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                        >
                          {dbm}
                        </text>
                      )}
                    </g>
                  );
                })}

                <text
                  x={dialCx}
                  y={dialCy - 28}
                  textAnchor="middle"
                  fill="#94A3B8"
                  fontSize="11"
                  fontWeight="600"
                >
                  dBm (Est.)
                </text>

                <line
                  x1={needleBase.x}
                  y1={needleBase.y}
                  x2={needleTip.x}
                  y2={needleTip.y}
                  stroke={currentRssi !== null ? '#EF4444' : '#475569'}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  className="transition-all duration-300"
                />
                <circle
                  cx={dialCx}
                  cy={dialCy}
                  r="5.5"
                  fill={currentRssi !== null ? '#EF4444' : '#475569'}
                />
              </svg>
            </div>

            {/* Readout Row */}
            <div className="w-full text-center space-y-1 pt-1">
              <p
                className={`font-mono tabular-nums text-2xl sm:text-3xl font-extrabold ${rssiQualityColor(
                  currentRssi
                )}`}
              >
                Signal ≈ {currentRssi !== null ? `${currentRssi} dBm` : '— dBm'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-300 font-mono tabular-nums">
                <span>
                  Max = {rssiStats.max !== null ? `${rssiStats.max} dBm` : '—'}
                </span>
                <span>
                  Min = {rssiStats.min !== null ? `${rssiStats.min} dBm` : '—'}
                </span>
                <span className="text-[#E7C675] font-sans font-semibold">
                  {signalQualityLabel}
                </span>
              </div>
              <div className="flex items-center justify-center gap-2.5 text-xs text-slate-300 font-mono tabular-nums pt-0.5">
                <span>
                  Av. ={' '}
                  {rssiStats.avg !== null
                    ? `${rssiStats.avg.toFixed(1)} dBm (${rssiStats.durationSec.toFixed(1)} s)`
                    : '—'}
                </span>
                <button
                  type="button"
                  onClick={clearStats}
                  className="px-2.5 py-1 rounded-lg border border-[#254578] bg-[#132B52] hover:bg-[#193768] text-[11px] font-sans font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              </div>
            </div>
          </div>

          {/* Live Link Telemetry Box */}
          <div className="rounded-xl border border-[#1E3A63] bg-[#071122] px-3.5 py-3 font-mono text-xs space-y-1 min-w-0">
            <p className="text-white font-semibold truncate">
              Koneksi Aktif = {connectionLabel}
            </p>
            <p className="text-slate-300 tabular-nums">
              Ping (RTT) ={' '}
              {autoTelemetry.rttMs !== null
                ? `${autoTelemetry.rttMs.toFixed(1)} ms`
                : isId
                  ? 'mengukur...'
                  : 'measuring...'}{' '}
              · Jitter ={' '}
              {autoTelemetry.jitterMs !== null
                ? `${autoTelemetry.jitterMs.toFixed(1)} ms`
                : '0.0 ms'}
            </p>
            <p className="text-slate-300 tabular-nums">
              Downlink ={' '}
              {browserNet.downlinkMbps !== undefined
                ? `~${browserNet.downlinkMbps} Mbps`
                : '—'}
              {browserNet.effectiveType
                ? ` (${browserNet.effectiveType.toUpperCase()})`
                : ''}
              {' · '}
              {isId ? 'Stabilitas' : 'Stability'} = {autoTelemetry.stabilityPct}%
            </p>
            <p className="text-slate-300 tabular-nums truncate">
              IP = {autoTelemetry.clientIp || '—'}
              {autoTelemetry.edgeColo ? ` · POP ${autoTelemetry.edgeColo}` : ''}
              {autoTelemetry.edgeCity ? ` (${autoTelemetry.edgeCity})` : ''}
            </p>
          </div>

          {/* Mini Time-Series Signal Graph */}
          <div className="rounded-xl border border-[#1E3A63] bg-[#071122] p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
              <span>Signal &amp; Link Stability (dBm eq.)</span>
              <span className="font-mono">Time →</span>
            </div>
            <svg
              viewBox={`0 0 ${graphW} ${graphH}`}
              className="w-full h-28 sm:h-32 overflow-visible"
              role="img"
              aria-label="Grafik riwayat sinyal"
            >
              {[-20, -40, -60, -80, -100].map((lvl) => {
                const y = dbmToGraphY(lvl);
                return (
                  <g key={lvl}>
                    <line
                      x1={graphLeft}
                      y1={y}
                      x2={graphRight}
                      y2={y}
                      stroke="#1E3A63"
                      strokeDasharray={lvl === -60 ? undefined : '2 3'}
                      strokeWidth="1"
                    />
                    <text
                      x={graphLeft - 4}
                      y={y}
                      textAnchor="end"
                      dominantBaseline="central"
                      fill="#64748B"
                      fontSize="9"
                      fontFamily="ui-monospace, monospace"
                    >
                      {lvl}
                    </text>
                  </g>
                );
              })}

              {mainGraphPath ? (
                <path
                  d={mainGraphPath}
                  fill="none"
                  stroke="#22D3EE"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : (
                <text
                  x={(graphLeft + graphRight) / 2}
                  y={(graphTop + graphBottom) / 2}
                  textAnchor="middle"
                  fill="#475569"
                  fontSize="10"
                >
                  {isId ? 'Mengumpulkan sampel...' : 'Collecting samples...'}
                </text>
              )}
            </svg>
          </div>
        </div>
      )}

      {/* Link Quality & Interference Mode */}
      {mode === 'quality' && (
        <div className="space-y-3 min-w-0">
          <div className="rounded-xl border border-[#1E3A63] bg-[#071122] p-3.5 sm:p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-white">
                {isId
                  ? 'Analisis Kualitas & Kepadatan Link'
                  : 'Link Quality & Congestion Check'}
              </span>
              <span className="font-mono tabular-nums text-[#E7C675] font-bold">
                {autoTelemetry.stabilityPct}% {isId ? 'Stabil' : 'Stable'}
              </span>
            </div>

            <div
              className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${interferenceLevelLabel.color}`}
            >
              {interferenceLevelLabel.label}
            </div>

            <div className="grid grid-cols-3 gap-2 font-mono text-center">
              <div className="rounded-lg border border-[#1E3A63] bg-[#0E2242] p-2.5">
                <p className="text-[10px] text-slate-400">Ping (RTT)</p>
                <p className="text-xs sm:text-sm font-bold text-white tabular-nums mt-0.5">
                  {autoTelemetry.rttMs !== null
                    ? `${autoTelemetry.rttMs.toFixed(1)} ms`
                    : '—'}
                </p>
              </div>
              <div className="rounded-lg border border-[#1E3A63] bg-[#0E2242] p-2.5">
                <p className="text-[10px] text-slate-400">Jitter</p>
                <p className="text-xs sm:text-sm font-bold text-cyan-300 tabular-nums mt-0.5">
                  {autoTelemetry.jitterMs !== null
                    ? `${autoTelemetry.jitterMs.toFixed(1)} ms`
                    : '—'}
                </p>
              </div>
              <div className="rounded-lg border border-[#1E3A63] bg-[#0E2242] p-2.5">
                <p className="text-[10px] text-slate-400">Packet Drop</p>
                <p className="text-xs sm:text-sm font-bold text-emerald-300 tabular-nums mt-0.5">
                  {autoTelemetry.packetLossPct}%
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[#1E3A63] bg-[#0E2242] p-3 space-y-1.5 text-[11px] text-slate-300">
              <p className="font-semibold text-white">
                {isId ? 'Panduan Cepat Membaca Sinyal' : 'Quick Signal Guide'}
              </p>
              <p>
                <span className="text-emerald-300 font-mono">-30 s/d -60 dBm</span> :{' '}
                {isId
                  ? 'Sinyal sangat bagus untuk video call, IPTV & PMS.'
                  : 'Strong signal for video calls, IPTV & PMS.'}
              </p>
              <p>
                <span className="text-[#E7C675] font-mono">-61 s/d -72 dBm</span> :{' '}
                {isId
                  ? 'Sinyal cukup baik untuk browsing & operasional.'
                  : 'Good coverage for browsing and operations.'}
              </p>
              <p>
                <span className="text-rose-300 font-mono">&lt; -72 dBm</span> :{' '}
                {isId
                  ? 'Sinyal lemah / padat — cek jarak ke Access Point terdekat.'
                  : 'Weak / congested link — check distance to nearest AP.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Time-Series Graph Mode */}
      {mode === 'graph' && (
        <div className="space-y-3 min-w-0">
          <div className="rounded-xl border border-[#1E3A63] bg-[#071122] p-3">
            <div className="flex items-center justify-between text-xs text-slate-300 mb-2">
              <span className="font-semibold">
                {isId
                  ? 'Grafik Stabilitas Sinyal & Link Real-Time'
                  : 'Real-Time Link & Signal Graph'}
              </span>
              <button
                type="button"
                onClick={clearStats}
                className="text-[11px] text-[#E7C675] hover:underline cursor-pointer"
              >
                {isId ? 'Reset Grafik' : 'Reset Graph'}
              </button>
            </div>
            <svg
              viewBox={`0 0 ${graphW} ${graphH + 22}`}
              className="w-full h-44 sm:h-52 overflow-visible"
              role="img"
              aria-label="Grafik sinyal real-time"
            >
              {[-20, -40, -60, -80, -100].map((lvl) => {
                const y = dbmToGraphY(lvl);
                return (
                  <g key={lvl}>
                    <line
                      x1={graphLeft}
                      y1={y}
                      x2={graphRight}
                      y2={y}
                      stroke="#1E3A63"
                      strokeWidth="1"
                    />
                    <text
                      x={graphLeft - 4}
                      y={y}
                      textAnchor="end"
                      dominantBaseline="central"
                      fill="#64748B"
                      fontSize="9"
                      fontFamily="ui-monospace, monospace"
                    >
                      {lvl}
                    </text>
                  </g>
                );
              })}

              {mainGraphPath ? (
                <path
                  d={mainGraphPath}
                  fill="none"
                  stroke="#22D3EE"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : (
                <text
                  x={(graphLeft + graphRight) / 2}
                  y={(graphTop + graphBottom) / 2}
                  textAnchor="middle"
                  fill="#475569"
                  fontSize="10"
                >
                  {isId ? 'Mengumpulkan sampel...' : 'Collecting samples...'}
                </text>
              )}
            </svg>
          </div>

          <div className="rounded-lg border border-[#1E3A63] bg-[#071122] px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-white truncate">
              <span className="inline-block w-2 h-2 rounded-full mr-1.5 bg-cyan-400" />
              {connectionLabel}
            </span>
            <span className="font-mono tabular-nums text-slate-300 shrink-0">
              {currentRssi !== null ? `~${currentRssi} dBm` : '—'} ·{' '}
              {autoTelemetry.rttMs !== null
                ? `${autoTelemetry.rttMs.toFixed(1)} ms`
                : '—'}
            </span>
          </div>
        </div>
      )}

      {/* Telemetry Details Mode */}
      {mode === 'detail' && (
        <div className="rounded-xl border border-[#1E3A63] bg-[#071122] divide-y divide-[#1E3A63] text-xs overflow-hidden">
          {[
            {
              label: isId ? 'Jenis Koneksi' : 'Connection Type',
              value: connectionLabel,
            },
            {
              label: isId ? 'Kekuatan Sinyal (Est.)' : 'Estimated Signal',
              value:
                currentRssi !== null
                  ? `${currentRssi} dBm (${autoTelemetry.signalPercent ?? 0}%) · ${signalQualityLabel}`
                  : '—',
            },
            {
              label: isId ? 'Ping Terakhir / Rata-rata' : 'Current / Avg RTT',
              value: `${
                autoTelemetry.rttMs !== null
                  ? `${autoTelemetry.rttMs.toFixed(1)} ms`
                  : '—'
              } / ${
                rssiStats.avgRtt !== null
                  ? `${rssiStats.avgRtt.toFixed(1)} ms`
                  : '—'
              }`,
            },
            {
              label: 'Jitter & Packet Drop',
              value: `${
                autoTelemetry.jitterMs !== null
                  ? `${autoTelemetry.jitterMs.toFixed(1)} ms`
                  : '0.0 ms'
              } · ${autoTelemetry.packetLossPct}% drop`,
            },
            {
              label: 'Downlink Browser',
              value:
                browserNet.downlinkMbps !== undefined
                  ? `~${browserNet.downlinkMbps} Mbps${
                      browserNet.effectiveType
                        ? ` (${browserNet.effectiveType.toUpperCase()})`
                        : ''
                    }`
                  : isId
                    ? 'Tidak dilaporkan browser'
                    : 'Not exposed by browser',
            },
            {
              label: 'IP & Edge Server',
              value: `${autoTelemetry.clientIp || '—'}${
                autoTelemetry.edgeColo ? ` · ${autoTelemetry.edgeColo}` : ''
              }${autoTelemetry.edgeCity ? ` (${autoTelemetry.edgeCity})` : ''}`,
            },
          ].map((row) => (
            <div
              key={row.label}
              className="px-3.5 py-2.5 flex items-center justify-between gap-3 min-w-0"
            >
              <span className="text-slate-400 shrink-0">{row.label}</span>
              <span className="font-mono tabular-nums text-white text-right truncate">
                {row.value}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Bottom Mode Switcher */}
      <div
        role="tablist"
        aria-label="Mode WiFi Analyzer"
        className="grid grid-cols-4 gap-1.5 rounded-xl border border-[#1E3A63] bg-[#071122] p-1"
      >
        {(
          [
            { id: 'meter', label: 'Meter', icon: Gauge },
            {
              id: 'quality',
              label: isId ? 'Kualitas' : 'Quality',
              icon: ShieldCheck,
            },
            { id: 'graph', label: isId ? 'Grafik' : 'Graph', icon: Activity },
            { id: 'detail', label: 'Detail', icon: ListFilter },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMode(tab.id)}
              className={`min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold flex flex-col sm:flex-row items-center justify-center gap-1 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#D4A853] text-[#081428]'
                  : 'text-slate-300 hover:text-white hover:bg-[#132B52]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
